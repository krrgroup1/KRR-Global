import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import { dbExecute, dbQueryAll, dbQueryOne, runInTransaction } from './db.ts';
import { writeAuditLog } from './security.ts';
import {
  requireAuth,
  requirePasswordChanged,
  requirePerm,
  requirePlatformSuperAdmin,
} from './routes.ts';
import {
  DEFAULT_PRIMARY_BANDS,
  DEFAULT_PRIMARY_WEIGHTS,
  buildAdmissionNumber,
  checkUserEducationScope,
  computeAttendanceSummary,
  computePrimarySubjectWeightedScore,
  evaluateGradeFromBands,
  evaluatePromotionEligibility,
  generateVerificationCode,
  getSchoolEnabledLevels,
  maskStudentMedicalFields,
  normalizeLevelCode,
  safeJsonParse,
  type GradingBand,
  type PrimaryWeightConfig,
} from './services/educationService.ts';
import { seedEducationLevelDefaults } from './seed.ts';
import { getReportCardDesignPreset } from './services/reportCardThemeResolver.ts';

function isSchoolLeadership(role: string): boolean {
  return ['super_admin', 'school_admin', 'school_proprietor', 'principal', 'vice_principal', 'head_teacher'].includes(role);
}

export function buildEducationRouter(): Router {
  const router = Router();
  const authGuard = [requireAuth, requirePasswordChanged];
  const adminGuard = [requireAuth, requirePasswordChanged, requirePlatformSuperAdmin];

  // =========================================================================
  // 1. SUPER ADMIN — EDUCATION LEVELS & ACADEMIC CONFIGURATION
  // =========================================================================

  router.get('/admin/education/levels', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const rows = await dbQueryAll<any>(`SELECT * FROM education_levels ORDER BY sort_order ASC, name ASC`);
      res.json({
        levels: rows.map((r) => ({
          id: r.id,
          code: r.code,
          name: r.name,
          nameFr: r.name_fr,
          description: r.description,
          assessmentMode: r.assessment_mode,
          defaultNamingConvention: r.default_naming_convention,
          ageRangeMin: r.age_range_min,
          ageRangeMax: r.age_range_max,
          admissionRequirements: safeJsonParse<string[]>(r.admission_requirements_json, []),
          gradingPolicy: safeJsonParse(r.grading_policy_json, {}),
          attendancePolicy: safeJsonParse(r.attendance_policy_json, {}),
          timetablePolicy: safeJsonParse(r.timetable_policy_json, {}),
          promotionPolicy: safeJsonParse(r.promotion_policy_json, {}),
          reportCardPolicy: safeJsonParse(r.report_card_policy_json, {}),
          languagePolicy: safeJsonParse(r.language_policy_json, {}),
          isActive: Number(r.is_active || 0) === 1,
          isSystem: Number(r.is_system || 0) === 1,
          sortOrder: Number(r.sort_order || 1),
          updatedAt: r.updated_at,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load education levels.' });
    }
  });

  router.post('/admin/education/levels', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const {
        code,
        name,
        nameFr,
        description,
        assessmentMode,
        defaultNamingConvention,
        ageRangeMin,
        ageRangeMax,
        admissionRequirements,
        gradingPolicy,
        attendancePolicy,
        timetablePolicy,
        promotionPolicy,
        reportCardPolicy,
        languagePolicy,
        sortOrder,
      } = req.body || {};

      const cleanCode = normalizeLevelCode(code);
      if (!name || !cleanCode) {
        return res.status(400).json({ error: 'Education level code and name are required.' });
      }
      const now = new Date().toISOString();
      const id = `edlvl_${cleanCode}_${crypto.randomBytes(3).toString('hex')}`;
      await dbExecute(
        `INSERT INTO education_levels (
          id, code, name, name_fr, description, assessment_mode, default_naming_convention,
          age_range_min, age_range_max, admission_requirements_json, grading_policy_json,
          attendance_policy_json, timetable_policy_json, promotion_policy_json,
          report_card_policy_json, language_policy_json, is_active, is_system, sort_order,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)`,
        [
          id,
          cleanCode,
          String(name).trim(),
          String(nameFr || '').trim(),
          String(description || '').trim(),
          ['qualitative', 'continuous_and_exam', 'secondary_minesec'].includes(assessmentMode)
            ? assessmentMode
            : 'continuous_and_exam',
          String(defaultNamingConvention || '').trim(),
          Number(ageRangeMin ?? 3),
          Number(ageRangeMax ?? 18),
          JSON.stringify(Array.isArray(admissionRequirements) ? admissionRequirements : []),
          JSON.stringify(gradingPolicy || {}),
          JSON.stringify(attendancePolicy || {}),
          JSON.stringify(timetablePolicy || {}),
          JSON.stringify(promotionPolicy || {}),
          JSON.stringify(reportCardPolicy || {}),
          JSON.stringify(languagePolicy || { supported: ['en', 'fr', 'bilingual'], defaultMode: 'bilingual' }),
          Number(sortOrder ?? 10),
          now,
          now,
        ]
      );
      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'EDUCATION_LEVEL_CREATED',
        entityType: 'education_level',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        details: `Created education level '${name}' (${cleanCode}).`,
      }).catch(() => {});
      res.status(201).json({ id, code: cleanCode });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to create education level.' });
    }
  });

  router.put('/admin/education/levels/:code', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const code = normalizeLevelCode(req.params.code);
      const existing = await dbQueryOne<any>(`SELECT * FROM education_levels WHERE code = ?`, [code]);
      if (!existing) return res.status(404).json({ error: 'Education level not found.' });
      const b = req.body || {};
      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE education_levels SET
          name = ?, name_fr = ?, description = ?, assessment_mode = ?, default_naming_convention = ?,
          age_range_min = ?, age_range_max = ?, admission_requirements_json = ?, grading_policy_json = ?,
          attendance_policy_json = ?, timetable_policy_json = ?, promotion_policy_json = ?,
          report_card_policy_json = ?, language_policy_json = ?, is_active = ?, sort_order = ?, updated_at = ?
         WHERE code = ?`,
        [
          String(b.name ?? existing.name).trim(),
          String(b.nameFr ?? existing.name_fr).trim(),
          String(b.description ?? existing.description).trim(),
          b.assessmentMode || existing.assessment_mode,
          String(b.defaultNamingConvention ?? existing.default_naming_convention).trim(),
          Number(b.ageRangeMin ?? existing.age_range_min),
          Number(b.ageRangeMax ?? existing.age_range_max),
          b.admissionRequirements !== undefined ? JSON.stringify(b.admissionRequirements) : existing.admission_requirements_json,
          b.gradingPolicy !== undefined ? JSON.stringify(b.gradingPolicy) : existing.grading_policy_json,
          b.attendancePolicy !== undefined ? JSON.stringify(b.attendancePolicy) : existing.attendance_policy_json,
          b.timetablePolicy !== undefined ? JSON.stringify(b.timetablePolicy) : existing.timetable_policy_json,
          b.promotionPolicy !== undefined ? JSON.stringify(b.promotionPolicy) : existing.promotion_policy_json,
          b.reportCardPolicy !== undefined ? JSON.stringify(b.reportCardPolicy) : existing.report_card_policy_json,
          b.languagePolicy !== undefined ? JSON.stringify(b.languagePolicy) : existing.language_policy_json,
          b.isActive !== undefined ? (b.isActive ? 1 : 0) : existing.is_active,
          Number(b.sortOrder ?? existing.sort_order),
          now,
          code,
        ]
      );
      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'EDUCATION_LEVEL_UPDATED',
        entityType: 'education_level',
        entityId: code,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        details: `Updated education level '${code}' (active=${b.isActive !== undefined ? Boolean(b.isActive) : Boolean(existing.is_active)}).`,
      }).catch(() => {});
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update education level.' });
    }
  });

  router.post('/admin/education/restore-defaults', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      await seedEducationLevelDefaults();
      res.json({ ok: true, message: 'Approved default education levels, learning areas, scales, and role templates restored without overwriting existing records.' });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to restore defaults.' });
    }
  });

  router.get('/admin/education/schools', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const schools = await dbQueryAll<any>(`SELECT id, name, tenant_code, status FROM schools ORDER BY name ASC`);
      const results = await Promise.all(
        schools.map(async (s) => ({
          schoolId: s.id,
          schoolName: s.name,
          tenantCode: s.tenant_code,
          status: s.status,
          levels: await getSchoolEnabledLevels(s.id),
        }))
      );
      res.json({ schools: results });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load school education level assignments.' });
    }
  });

  router.put('/admin/education/schools/:schoolId/:levelCode', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.params.schoolId;
      const levelCode = normalizeLevelCode(req.params.levelCode);
      const lvl = await dbQueryOne<any>(`SELECT * FROM education_levels WHERE code = ?`, [levelCode]);
      if (!lvl) return res.status(404).json({ error: `Education level '${levelCode}' does not exist.` });

      const b = req.body || {};
      const now = new Date().toISOString();
      const existing = await dbQueryOne<any>(
        `SELECT * FROM school_education_levels WHERE school_id = ? AND education_level_code = ?`,
        [schoolId, levelCode]
      );

      await dbExecute(
        `INSERT INTO school_education_levels (
          id, school_id, education_level_id, education_level_code, is_enabled,
          naming_convention, report_language_mode, assessment_config_json,
          grading_config_json, promotion_config_json, admission_requirements_json,
          attendance_config_json, timetable_config_json, fee_policy_json,
          student_portal_enabled, parent_portal_enabled, module_flags_json,
          updated_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (school_id, education_level_code) DO UPDATE SET
          is_enabled = excluded.is_enabled,
          naming_convention = excluded.naming_convention,
          report_language_mode = excluded.report_language_mode,
          assessment_config_json = excluded.assessment_config_json,
          grading_config_json = excluded.grading_config_json,
          promotion_config_json = excluded.promotion_config_json,
          admission_requirements_json = excluded.admission_requirements_json,
          attendance_config_json = excluded.attendance_config_json,
          timetable_config_json = excluded.timetable_config_json,
          fee_policy_json = excluded.fee_policy_json,
          student_portal_enabled = excluded.student_portal_enabled,
          parent_portal_enabled = excluded.parent_portal_enabled,
          module_flags_json = excluded.module_flags_json,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at`,
        [
          existing?.id || `sel_${schoolId}_${levelCode}`,
          schoolId,
          lvl.id,
          levelCode,
          b.isEnabled !== undefined ? (b.isEnabled ? 1 : 0) : existing?.is_enabled ?? 1,
          String(b.namingConvention ?? existing?.naming_convention ?? lvl.default_naming_convention),
          ['en', 'fr', 'bilingual'].includes(b.reportLanguageMode)
            ? b.reportLanguageMode
            : existing?.report_language_mode || 'bilingual',
          b.assessmentConfig !== undefined ? JSON.stringify(b.assessmentConfig) : existing?.assessment_config_json || '{}',
          b.gradingConfig !== undefined ? JSON.stringify(b.gradingConfig) : existing?.grading_config_json || lvl.grading_policy_json,
          b.promotionConfig !== undefined ? JSON.stringify(b.promotionConfig) : existing?.promotion_config_json || lvl.promotion_policy_json,
          b.admissionRequirements !== undefined ? JSON.stringify(b.admissionRequirements) : existing?.admission_requirements_json || lvl.admission_requirements_json,
          b.attendanceConfig !== undefined ? JSON.stringify(b.attendanceConfig) : existing?.attendance_config_json || lvl.attendance_policy_json,
          b.timetableConfig !== undefined ? JSON.stringify(b.timetableConfig) : existing?.timetable_config_json || lvl.timetable_policy_json,
          b.feePolicy !== undefined ? JSON.stringify(b.feePolicy) : existing?.fee_policy_json || '{}',
          b.studentPortalEnabled !== undefined ? (b.studentPortalEnabled ? 1 : 0) : existing?.student_portal_enabled ?? 1,
          b.parentPortalEnabled !== undefined ? (b.parentPortalEnabled ? 1 : 0) : existing?.parent_portal_enabled ?? 1,
          b.moduleFlags !== undefined ? JSON.stringify(b.moduleFlags) : existing?.module_flags_json || '{}',
          req.auth!.user.email,
          existing?.created_at || now,
          now,
        ]
      );

      await writeAuditLog({
        schoolId,
        action: 'SCHOOL_EDUCATION_LEVEL_UPDATED',
        entityType: 'school_education_level',
        entityId: `${schoolId}:${levelCode}`,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        details: `Updated school '${schoolId}' assignment for '${levelCode}' (enabled=${b.isEnabled !== false}).`,
      }).catch(() => {});

      res.json({ ok: true, levels: await getSchoolEnabledLevels(schoolId) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update school education level.' });
    }
  });

  // Super Admin role scopes management
  router.get('/admin/education/role-scopes', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.query.schoolId ? String(req.query.schoolId) : '';
      const rows = schoolId
        ? await dbQueryAll<any>(`SELECT * FROM education_level_role_scopes WHERE school_id = ? ORDER BY updated_at DESC`, [schoolId])
        : await dbQueryAll<any>(`SELECT * FROM education_level_role_scopes ORDER BY school_id ASC, role_code ASC`);
      res.json({
        scopes: rows.map((r) => ({
          id: r.id,
          schoolId: r.school_id,
          roleCode: r.role_code,
          userId: r.user_id || '',
          educationLevelCode: r.education_level_code,
          allowedClassIds: safeJsonParse<string[]>(r.allowed_class_ids_json, []),
          allowedDepartmentIds: safeJsonParse<string[]>(r.allowed_department_ids_json, []),
          canViewMedical: Number(r.can_view_medical || 0) === 1,
          updatedBy: r.updated_by,
          updatedAt: r.updated_at,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load role scopes.' });
    }
  });

  router.post('/admin/education/role-scopes', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const { schoolId, roleCode, userId, educationLevelCode, allowedClassIds, allowedDepartmentIds, canViewMedical } = req.body || {};
      if (!schoolId || !roleCode || !educationLevelCode) {
        return res.status(400).json({ error: 'schoolId, roleCode, and educationLevelCode are required.' });
      }
      const now = new Date().toISOString();
      const id = `elrs_${crypto.randomUUID().slice(0, 12)}`;
      await dbExecute(
        `INSERT INTO education_level_role_scopes (
          id, school_id, role_code, user_id, education_level_code,
          allowed_class_ids_json, allowed_department_ids_json, can_view_medical,
          updated_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          String(schoolId),
          String(roleCode).trim(),
          String(userId || '').trim(),
          educationLevelCode === '*' ? '*' : normalizeLevelCode(educationLevelCode),
          JSON.stringify(Array.isArray(allowedClassIds) ? allowedClassIds : []),
          JSON.stringify(Array.isArray(allowedDepartmentIds) ? allowedDepartmentIds : []),
          canViewMedical ? 1 : 0,
          req.auth!.user.email,
          now,
          now,
        ]
      );
      res.status(201).json({ id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to create role scope.' });
    }
  });

  router.delete('/admin/education/role-scopes/:id', ...adminGuard, async (req: Request, res: Response) => {
    try {
      await dbExecute(`DELETE FROM education_level_role_scopes WHERE id = ?`, [req.params.id]);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to delete role scope.' });
    }
  });

  // =========================================================================
  // 2. SCHOOL-SCOPED EDUCATION LEVELS, CLASSES, SUBJECTS & STUDENTS
  // =========================================================================

  router.get('/education/my-levels', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const levels = await getSchoolEnabledLevels(schoolId);
      const accessible = [];
      for (const lvl of levels) {
        if (!lvl.isEnabled) continue;
        const scope = await checkUserEducationScope({
          schoolId,
          userId: req.auth!.user.id,
          role: req.auth!.user.role,
          dutyPostCode: req.auth!.user.dutyPostCode,
          levelCode: lvl.code,
        });
        if (scope.allowed) {
          accessible.push({ ...lvl, canViewMedical: scope.canViewMedical });
        }
      }
      res.json({
        schoolId,
        allAssignedLevels: levels,
        enabledLevels: accessible,
        academicYears: await dbQueryAll<any>(
          `SELECT id, name, is_current, status FROM academic_years WHERE school_id = ? ORDER BY is_current DESC, name DESC`,
          [schoolId]
        ).catch(() => []),
        academicPeriods: await dbQueryAll<any>(
          `SELECT id, academic_year_id, name, sequence_number, is_current, status FROM academic_periods WHERE school_id = ? ORDER BY sequence_number ASC`,
          [schoolId]
        ).catch(() => []),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load education levels.' });
    }
  });

  router.get('/education/classes', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const levelFilter = req.query.level ? normalizeLevelCode(String(req.query.level)) : '';
      if (levelFilter) {
        const sc = await checkUserEducationScope({
          schoolId,
          userId: req.auth!.user.id,
          role: req.auth!.user.role,
          dutyPostCode: req.auth!.user.dutyPostCode,
          levelCode: levelFilter,
        });
        if (!sc.allowed) return res.status(403).json({ error: sc.reason || 'Access denied to this education level.' });
      }
      const classes = levelFilter
        ? await dbQueryAll<any>(
            `SELECT * FROM class_levels WHERE school_id = ? AND education_level_code = ? AND is_archived = 0 ORDER BY sort_order ASC, numeric_level ASC, name ASC`,
            [schoolId, levelFilter]
          )
        : await dbQueryAll<any>(
            `SELECT * FROM class_levels WHERE school_id = ? AND is_archived = 0 ORDER BY education_level_code ASC, sort_order ASC, numeric_level ASC, name ASC`,
            [schoolId]
          );
      const sections = await dbQueryAll<any>(
        `SELECT * FROM class_sections WHERE school_id = ? AND status = 'active' ORDER BY name ASC`,
        [schoolId]
      ).catch(() => []);
      const secByClass = new Map<string, any[]>();
      for (const s of sections) {
        const list = secByClass.get(s.class_level_id) || [];
        list.push(s);
        secByClass.set(s.class_level_id, list);
      }
      res.json({
        classes: classes.map((c) => ({ ...c, streams: secByClass.get(c.id) || [] })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load classes.' });
    }
  });

  router.post('/education/classes', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const { name, code, educationLevelCode, numericLevel, ageMin, ageMax, namingConvention, streamNames } = req.body || {};
      const levelCode = normalizeLevelCode(educationLevelCode);
      const sc = await checkUserEducationScope({
        schoolId,
        userId: req.auth!.user.id,
        role: req.auth!.user.role,
        dutyPostCode: req.auth!.user.dutyPostCode,
        levelCode,
      });
      if (!sc.allowed) return res.status(403).json({ error: sc.reason || 'Not authorized for this education level.' });
      if (!isSchoolLeadership(req.auth!.user.role) && !req.auth!.user.role.includes('coordinator')) {
        return res.status(403).json({ error: 'Only school leadership or level coordinators may create classes.' });
      }
      if (!name || !String(name).trim()) return res.status(400).json({ error: 'Class name is required.' });

      const id = `cl_${levelCode.slice(0, 3)}_${crypto.randomUUID().slice(0, 8)}`;
      const cleanCode = String(code || name).trim().toUpperCase().replace(/[^A-Z0-9-]/g, '-').slice(0, 16);
      await dbExecute(
        `INSERT INTO class_levels (id, school_id, name, code, numeric_level, education_level_code, age_min, age_max, naming_convention, sort_order, is_archived, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active')`,
        [
          id,
          schoolId,
          String(name).trim(),
          cleanCode,
          Number(numericLevel ?? 1),
          levelCode,
          ageMin !== undefined && ageMin !== '' ? Number(ageMin) : null,
          ageMax !== undefined && ageMax !== '' ? Number(ageMax) : null,
          String(namingConvention || ''),
          Number(numericLevel ?? 1),
        ]
      );
      const streams = Array.isArray(streamNames) && streamNames.length ? streamNames : ['A'];
      for (const st of streams) {
        const cleanSt = String(st).trim();
        if (!cleanSt) continue;
        await dbExecute(
          `INSERT INTO class_sections (id, school_id, class_level_id, name, stream_name, capacity, max_enrollment, status)
           VALUES (?, ?, ?, ?, ?, 35, 45, 'active')`,
          [`sec_${id}_${cleanSt.toLowerCase().replace(/[^a-z0-9]/g, '')}`, schoolId, id, `${String(name).trim()} ${cleanSt}`, cleanSt]
        ).catch(() => {});
      }
      res.status(201).json({ id, code: cleanCode, educationLevelCode: levelCode });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to create class.' });
    }
  });

  router.patch('/education/classes/:id', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const existing = await dbQueryOne<any>(`SELECT * FROM class_levels WHERE id = ? AND school_id = ?`, [req.params.id, schoolId]);
      if (!existing) return res.status(404).json({ error: 'Class not found.' });
      if (!isSchoolLeadership(req.auth!.user.role) && !req.auth!.user.role.includes('coordinator')) {
        return res.status(403).json({ error: 'Only leadership or coordinators may edit classes.' });
      }
      const b = req.body || {};
      await dbExecute(
        `UPDATE class_levels SET name = ?, sort_order = ?, numeric_level = ?, age_min = ?, age_max = ?, status = ?, is_archived = ? WHERE id = ? AND school_id = ?`,
        [
          String(b.name ?? existing.name).trim(),
          Number(b.sortOrder ?? existing.sort_order ?? 1),
          Number(b.numericLevel ?? existing.numeric_level ?? 1),
          b.ageMin !== undefined ? (b.ageMin === '' || b.ageMin === null ? null : Number(b.ageMin)) : existing.age_min,
          b.ageMax !== undefined ? (b.ageMax === '' || b.ageMax === null ? null : Number(b.ageMax)) : existing.age_max,
          b.status || existing.status,
          b.isArchived !== undefined ? (b.isArchived ? 1 : 0) : existing.is_archived,
          req.params.id,
          schoolId,
        ]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update class.' });
    }
  });

  router.post('/education/classes/:id/streams', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const cls = await dbQueryOne<any>(`SELECT * FROM class_levels WHERE id = ? AND school_id = ?`, [req.params.id, schoolId]);
      if (!cls) return res.status(404).json({ error: 'Class not found.' });
      const { streamName, roomNumber, capacity } = req.body || {};
      if (!streamName || !String(streamName).trim()) return res.status(400).json({ error: 'Stream name is required.' });
      const id = `sec_${cls.id}_${crypto.randomUUID().slice(0, 6)}`;
      await dbExecute(
        `INSERT INTO class_sections (id, school_id, class_level_id, name, stream_name, room_number, capacity, max_enrollment, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
        [id, schoolId, cls.id, `${cls.name} ${String(streamName).trim()}`, String(streamName).trim(), String(roomNumber || ''), Number(capacity ?? 35), Number(capacity ?? 45)]
      );
      res.status(201).json({ id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to add stream.' });
    }
  });

  router.get('/education/subjects', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const level = req.query.level ? normalizeLevelCode(String(req.query.level)) : '';
      const rows = level
        ? await dbQueryAll<any>(
            `SELECT * FROM subjects WHERE school_id = ? AND education_level_code = ? AND is_archived = 0 ORDER BY subject_group ASC, name ASC`,
            [schoolId, level]
          )
        : await dbQueryAll<any>(
            `SELECT * FROM subjects WHERE school_id = ? AND is_archived = 0 ORDER BY education_level_code ASC, name ASC`,
            [schoolId]
          );
      res.json({ subjects: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load subjects.' });
    }
  });

  router.post('/education/subjects', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const { name, nameFr, code, educationLevelCode, subjectGroup, defaultCoefficient, passMarkPercentage, language } = req.body || {};
      const levelCode = normalizeLevelCode(educationLevelCode);
      const sc = await checkUserEducationScope({
        schoolId,
        userId: req.auth!.user.id,
        role: req.auth!.user.role,
        dutyPostCode: req.auth!.user.dutyPostCode,
        levelCode,
      });
      if (!sc.allowed) return res.status(403).json({ error: sc.reason || 'Not authorized for this level.' });
      if (!name || !String(name).trim()) return res.status(400).json({ error: 'Subject name is required.' });
      const id = `sub_${levelCode.slice(0, 3)}_${crypto.randomUUID().slice(0, 8)}`;
      const cleanCode = String(code || name).trim().toUpperCase().replace(/[^A-Z0-9-]/g, '-').slice(0, 16);
      await dbExecute(
        `INSERT INTO subjects (id, school_id, code, name, name_fr, department, category, subject_group, is_compulsory, default_coefficient, pass_mark_percentage, education_level_code, language, theory_practical_type, is_archived, status)
         VALUES (?, ?, ?, ?, ?, ?, 'core', ?, 1, ?, ?, ?, ?, 'theory', 0, 'active')`,
        [
          id,
          schoolId,
          cleanCode,
          String(name).trim(),
          String(nameFr || '').trim(),
          levelCode === 'primary' ? 'Primary' : 'General',
          String(subjectGroup || 'Core').trim(),
          Number(defaultCoefficient ?? 1),
          Number(passMarkPercentage ?? 50),
          levelCode,
          ['en', 'fr', 'bilingual'].includes(language) ? language : 'bilingual',
        ]
      );
      res.status(201).json({ id, code: cleanCode });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to create subject.' });
    }
  });

  // Students by education level (with medical privacy masking!)
  router.get('/education/students', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const level = req.query.level ? normalizeLevelCode(String(req.query.level)) : '';
      const classId = req.query.classLevelId ? String(req.query.classLevelId) : '';
      if (level) {
        const sc = await checkUserEducationScope({
          schoolId,
          userId: req.auth!.user.id,
          role: req.auth!.user.role,
          dutyPostCode: req.auth!.user.dutyPostCode,
          levelCode: level,
          classLevelId: classId || undefined,
        });
        if (!sc.allowed) return res.status(403).json({ error: sc.reason || 'Access denied to this education level.' });
      }

      const clauses: string[] = ['st.school_id = ?'];
      const args: any[] = [schoolId];
      if (level) {
        clauses.push('st.education_level_code = ?');
        args.push(level);
      }
      if (classId) {
        clauses.push('st.current_class_level_id = ?');
        args.push(classId);
      }
      const rows = await dbQueryAll<any>(
        `SELECT st.*, cl.name as class_level_name, cs.name as section_name
         FROM students st
         LEFT JOIN class_levels cl ON cl.id = st.current_class_level_id
         LEFT JOIN class_sections cs ON cs.id = st.current_section_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY st.last_name ASC, st.first_name ASC`,
        args
      );
      const scope = await checkUserEducationScope({
        schoolId,
        userId: req.auth!.user.id,
        role: req.auth!.user.role,
        dutyPostCode: req.auth!.user.dutyPostCode,
        levelCode: level || 'secondary',
      });
      res.json({
        students: rows.map((r) => maskStudentMedicalFields(r, scope.canViewMedical)),
        canViewMedical: scope.canViewMedical,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load students.' });
    }
  });

  router.post('/education/students', ...authGuard, requirePerm('students', 'create'), async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const b = req.body || {};
      const levelCode = normalizeLevelCode(b.educationLevelCode);
      const sc = await checkUserEducationScope({
        schoolId,
        userId: req.auth!.user.id,
        role: req.auth!.user.role,
        dutyPostCode: req.auth!.user.dutyPostCode,
        levelCode,
        classLevelId: b.classLevelId || undefined,
      });
      if (!sc.allowed) return res.status(403).json({ error: sc.reason || 'Not authorized for this education level.' });
      if (!b.firstName || !b.lastName || !b.dateOfBirth || !b.classLevelId) {
        return res.status(400).json({ error: 'First name, last name, date of birth, and class are required.' });
      }

      const now = new Date().toISOString();
      const studentId = `stu_${levelCode.slice(0, 3)}_${crypto.randomUUID().slice(0, 8)}`;
      const admissionNumber = b.admissionNumber?.trim() || buildAdmissionNumber(levelCode);

      let yearId = b.academicYearId;
      if (!yearId) {
        const curYr = await dbQueryOne<{ id: string }>(
          `SELECT id FROM academic_years WHERE school_id = ? ORDER BY is_current DESC, name DESC LIMIT 1`,
          [schoolId]
        );
        yearId = curYr?.id || 'ay_default';
      }
      let sectionId = b.sectionId;
      if (!sectionId) {
        const firstSec = await dbQueryOne<{ id: string }>(
          `SELECT id FROM class_sections WHERE school_id = ? AND class_level_id = ? LIMIT 1`,
          [schoolId, b.classLevelId]
        );
        sectionId = firstSec?.id || '';
      }

      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO students (
            id, school_id, admission_number, first_name, middle_name, last_name, gender,
            date_of_birth, nationality, previous_school, previous_academic_records,
            email, phone, address, medical_notes, allergies, emergency_contact,
            enrollment_date, current_class_level_id, current_section_id, current_academic_year_id,
            education_level_code, photo_url, status, lifecycle_stage, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'enrolled', ?, ?)`,
          [
            studentId,
            schoolId,
            admissionNumber,
            String(b.firstName).trim(),
            String(b.middleName || '').trim(),
            String(b.lastName).trim(),
            String(b.gender || 'Unspecified'),
            String(b.dateOfBirth),
            String(b.nationality || 'Cameroonian'),
            String(b.previousSchool || ''),
            String(b.previousAcademicRecords || ''),
            String(b.email || ''),
            String(b.phone || ''),
            String(b.address || ''),
            String(b.medicalNotes || ''),
            String(b.allergies || ''),
            String(b.emergencyContact || ''),
            String(b.enrollmentDate || now.slice(0, 10)),
            String(b.classLevelId),
            sectionId,
            yearId,
            levelCode,
            String(b.photoUrl || ''),
            now,
            now,
          ]
        );

        // Optional parent/guardian registration & link
        if (b.guardianName && b.guardianPhone) {
          const gid = `grd_${crypto.randomUUID().slice(0, 8)}`;
          await tx.execute(
            `INSERT INTO guardians (id, school_id, full_name, relationship, email, phone, address, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              gid,
              schoolId,
              String(b.guardianName).trim(),
              String(b.guardianRelationship || 'Parent'),
              String(b.guardianEmail || `${gid}@parent.local`),
              String(b.guardianPhone).trim(),
              String(b.address || ''),
              now,
            ]
          );
          await tx.execute(
            `INSERT INTO student_guardians (id, school_id, student_id, guardian_id, relationship, is_primary)
             VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING`,
            [`sg_${studentId}_${gid}`, schoolId, studentId, gid, String(b.guardianRelationship || 'Parent')]
          );
        }

        // Optional authorized collection persons (especially for Nursery!)
        if (Array.isArray(b.authorizedPickups)) {
          for (const p of b.authorizedPickups) {
            if (!p?.fullName || !p?.phone) continue;
            await tx.execute(
              `INSERT INTO student_authorized_pickups (
                id, school_id, student_id, full_name, relationship, phone, id_type, id_number_masked, is_active, created_by, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
              [
                `sap_${crypto.randomUUID().slice(0, 8)}`,
                schoolId,
                studentId,
                String(p.fullName).trim(),
                String(p.relationship || 'Authorized Contact'),
                String(p.phone).trim(),
                String(p.idType || 'National ID'),
                String(p.idNumber ? `••••${String(p.idNumber).slice(-4)}` : ''),
                req.auth!.user.email,
                now,
              ]
            );
          }
        }
      });

      res.status(201).json({ id: studentId, admissionNumber, educationLevelCode: levelCode });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to register student.' });
    }
  });

  router.post('/education/students/bulk-import', ...authGuard, requirePerm('students', 'create'), async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const levelCode = normalizeLevelCode(req.body?.educationLevelCode);
      const rows = Array.isArray(req.body?.students) ? req.body.students : [];
      if (!rows.length) return res.status(400).json({ error: 'No student records provided for import.' });
      const sc = await checkUserEducationScope({
        schoolId,
        userId: req.auth!.user.id,
        role: req.auth!.user.role,
        dutyPostCode: req.auth!.user.dutyPostCode,
        levelCode,
      });
      if (!sc.allowed) return res.status(403).json({ error: sc.reason || 'Access denied.' });

      const curYr = await dbQueryOne<{ id: string }>(
        `SELECT id FROM academic_years WHERE school_id = ? ORDER BY is_current DESC, name DESC LIMIT 1`,
        [schoolId]
      );
      const yearId = req.body?.academicYearId || curYr?.id || 'ay_default';
      const now = new Date().toISOString();
      let imported = 0;
      const errors: string[] = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (!r?.firstName || !r?.lastName || !r?.dateOfBirth || !r?.classLevelId) {
          errors.push(`Row ${i + 1}: missing required fields (firstName, lastName, dateOfBirth, classLevelId).`);
          continue;
        }
        try {
          const sid = `stu_${levelCode.slice(0, 3)}_${crypto.randomUUID().slice(0, 8)}`;
          const adm = r.admissionNumber?.trim() || buildAdmissionNumber(levelCode);
          const sec = await dbQueryOne<{ id: string }>(
            `SELECT id FROM class_sections WHERE school_id = ? AND class_level_id = ? LIMIT 1`,
            [schoolId, r.classLevelId]
          );
          await dbExecute(
            `INSERT INTO students (
              id, school_id, admission_number, first_name, last_name, gender, date_of_birth,
              nationality, previous_school, address, emergency_contact, enrollment_date,
              current_class_level_id, current_section_id, current_academic_year_id,
              education_level_code, status, lifecycle_stage, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'enrolled', ?, ?)`,
            [
              sid,
              schoolId,
              adm,
              String(r.firstName).trim(),
              String(r.lastName).trim(),
              String(r.gender || 'Unspecified'),
              String(r.dateOfBirth),
              String(r.nationality || 'Cameroonian'),
              String(r.previousSchool || ''),
              String(r.address || ''),
              String(r.emergencyContact || ''),
              now.slice(0, 10),
              String(r.classLevelId),
              r.sectionId || sec?.id || '',
              yearId,
              levelCode,
              now,
              now,
            ]
          );
          imported++;
        } catch (err: any) {
          errors.push(`Row ${i + 1}: ${err?.message || 'insert error'}`);
        }
      }
      res.json({ imported, failed: errors.length, errors });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Bulk import failed.' });
    }
  });

  // =========================================================================
  // 3. NURSERY LEARNING AREAS, SCALES, ASSESSMENTS, CHECK-IN/OUT & REPORTS
  // =========================================================================

  router.get('/education/nursery/learning-areas', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const rows = await dbQueryAll<any>(
        `SELECT * FROM nursery_learning_areas WHERE school_id IN (?, 'global') AND is_active = 1
         ORDER BY CASE WHEN school_id = ? THEN 0 ELSE 1 END, sort_order ASC, name ASC`,
        [schoolId, schoolId]
      );
      // School override wins over global code
      const byCode = new Map<string, any>();
      for (const r of rows) {
        if (!byCode.has(r.code)) byCode.set(r.code, r);
      }
      res.json({ learningAreas: Array.from(byCode.values()).sort((a, b) => a.sort_order - b.sort_order) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load nursery learning areas.' });
    }
  });

  router.post('/education/nursery/learning-areas', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const { code, name, nameFr, category, description, sortOrder } = req.body || {};
      if (!name) return res.status(400).json({ error: 'Learning area name is required.' });
      const cleanCode = normalizeLevelCode(code || name);
      const now = new Date().toISOString();
      const id = `nla_${schoolId}_${cleanCode}`;
      await dbExecute(
        `INSERT INTO nursery_learning_areas (
          id, school_id, code, name, name_fr, category, description, is_active, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
        ON CONFLICT (school_id, code) DO UPDATE SET
          name = excluded.name, name_fr = excluded.name_fr, category = excluded.category,
          description = excluded.description, is_active = 1, sort_order = excluded.sort_order, updated_at = excluded.updated_at`,
        [id, schoolId, cleanCode, String(name).trim(), String(nameFr || '').trim(), String(category || 'development'), String(description || ''), Number(sortOrder ?? 10), now, now]
      );
      res.status(201).json({ id, code: cleanCode });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to save learning area.' });
    }
  });

  router.delete('/education/nursery/learning-areas/:id', ...authGuard, async (req: Request, res: Response) => {
    try {
      await dbExecute(
        `UPDATE nursery_learning_areas SET is_active = 0, updated_at = ? WHERE id = ? AND school_id = ?`,
        [new Date().toISOString(), req.params.id, req.auth!.schoolId]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to remove learning area.' });
    }
  });

  router.get('/education/nursery/scales', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const rows = await dbQueryAll<any>(
        `SELECT * FROM nursery_assessment_scales WHERE school_id IN (?, 'global') AND is_active = 1
         ORDER BY CASE WHEN school_id = ? THEN 0 ELSE 1 END, rank_order DESC`,
        [schoolId, schoolId]
      );
      const byCode = new Map<string, any>();
      for (const r of rows) {
        if (!byCode.has(r.code)) byCode.set(r.code, r);
      }
      res.json({ scales: Array.from(byCode.values()).sort((a, b) => b.rank_order - a.rank_order) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load nursery assessment scales.' });
    }
  });

  router.post('/education/nursery/scales', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const { code, label, labelFr, description, colorHex, rankOrder } = req.body || {};
      if (!label) return res.status(400).json({ error: 'Scale label is required.' });
      const cleanCode = normalizeLevelCode(code || label);
      const now = new Date().toISOString();
      const id = `nas_${schoolId}_${cleanCode}`;
      await dbExecute(
        `INSERT INTO nursery_assessment_scales (
          id, school_id, code, label, label_fr, description, color_hex, rank_order, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
        ON CONFLICT (school_id, code) DO UPDATE SET
          label = excluded.label, label_fr = excluded.label_fr, description = excluded.description,
          color_hex = excluded.color_hex, rank_order = excluded.rank_order, updated_at = excluded.updated_at`,
        [id, schoolId, cleanCode, String(label).trim(), String(labelFr || '').trim(), String(description || ''), String(colorHex || '#2563eb'), Number(rankOrder ?? 3), now, now]
      );
      res.status(201).json({ id, code: cleanCode });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to save assessment scale.' });
    }
  });

  router.get('/education/nursery/assessments', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const sc = await checkUserEducationScope({
        schoolId,
        userId: req.auth!.user.id,
        role: req.auth!.user.role,
        dutyPostCode: req.auth!.user.dutyPostCode,
        levelCode: 'nursery',
      });
      if (!sc.allowed) return res.status(403).json({ error: sc.reason || 'Nursery access denied.' });
      const { studentId, academicYearId, periodId } = req.query;
      const clauses = ['na.school_id = ?'];
      const args: any[] = [schoolId];
      if (studentId) { clauses.push('na.student_id = ?'); args.push(String(studentId)); }
      if (academicYearId) { clauses.push('na.academic_year_id = ?'); args.push(String(academicYearId)); }
      if (periodId) { clauses.push('na.period_id = ?'); args.push(String(periodId)); }
      const rows = await dbQueryAll<any>(
        `SELECT na.*, nla.name as area_name, nla.name_fr as area_name_fr
         FROM nursery_assessments na
         LEFT JOIN nursery_learning_areas nla ON nla.id = na.learning_area_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY nla.sort_order ASC`,
        args
      );
      res.json({ assessments: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load nursery assessments.' });
    }
  });

  router.post('/education/nursery/assessments', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const sc = await checkUserEducationScope({
        schoolId,
        userId: req.auth!.user.id,
        role: req.auth!.user.role,
        dutyPostCode: req.auth!.user.dutyPostCode,
        levelCode: 'nursery',
      });
      if (!sc.allowed) return res.status(403).json({ error: sc.reason || 'Nursery access denied.' });

      const { studentId, classLevelId, classSectionId, academicYearId, periodId, entries } = req.body || {};
      if (!studentId || !academicYearId || !periodId || !Array.isArray(entries) || entries.length === 0) {
        return res.status(400).json({ error: 'studentId, academicYearId, periodId, and entries[] are required.' });
      }
      const now = new Date().toISOString();
      let saved = 0;
      for (const e of entries) {
        if (!e?.learningAreaId || !e?.scaleCode) continue;
        await dbExecute(
          `INSERT INTO nursery_assessments (
            id, school_id, student_id, class_level_id, class_section_id, academic_year_id,
            period_id, learning_area_id, scale_code, scale_label, teacher_comment,
            head_teacher_comment, status, recorded_by, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)
          ON CONFLICT (school_id, student_id, learning_area_id, academic_year_id, period_id) DO UPDATE SET
            scale_code = excluded.scale_code,
            scale_label = excluded.scale_label,
            teacher_comment = excluded.teacher_comment,
            head_teacher_comment = COALESCE(NULLIF(excluded.head_teacher_comment, ''), nursery_assessments.head_teacher_comment),
            updated_at = excluded.updated_at`,
          [
            `na_${crypto.randomUUID().slice(0, 10)}`,
            schoolId,
            String(studentId),
            String(classLevelId || ''),
            String(classSectionId || ''),
            String(academicYearId),
            String(periodId),
            String(e.learningAreaId),
            String(e.scaleCode),
            String(e.scaleLabel || e.scaleCode),
            String(e.teacherComment || ''),
            String(e.headTeacherComment || ''),
            req.auth!.user.email,
            now,
          ]
        );
        saved++;
      }
      res.status(201).json({ saved });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to save nursery assessments.' });
    }
  });

  router.get('/education/nursery/report-cards', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const studentId = req.query.studentId ? String(req.query.studentId) : '';
      const rows = studentId
        ? await dbQueryAll<any>(`SELECT * FROM nursery_report_cards WHERE school_id = ? AND student_id = ? ORDER BY issued_at DESC`, [schoolId, studentId])
        : await dbQueryAll<any>(`SELECT * FROM nursery_report_cards WHERE school_id = ? ORDER BY issued_at DESC LIMIT 80`, [schoolId]);
      res.json({
        reportCards: rows.map((r) => ({
          ...r,
          items: safeJsonParse<any[]>(r.items_json, []),
          attendanceSummary: safeJsonParse(r.attendance_summary_json, {}),
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load nursery report cards.' });
    }
  });

  router.post('/education/nursery/report-cards/generate', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const { studentId, academicYearId, periodId, languageMode, teacherComment, headTeacherComment, teacherName, headTeacherName } = req.body || {};
      if (!studentId || !academicYearId || !periodId) {
        return res.status(400).json({ error: 'studentId, academicYearId, and periodId are required.' });
      }
      const student = await dbQueryOne<any>(
        `SELECT * FROM students WHERE id = ? AND school_id = ? AND education_level_code = 'nursery'`,
        [studentId, schoolId]
      );
      if (!student) return res.status(404).json({ error: 'Nursery student not found.' });

      const assessments = await dbQueryAll<any>(
        `SELECT na.*, nla.name as area_name, nla.name_fr as area_name_fr
         FROM nursery_assessments na
         LEFT JOIN nursery_learning_areas nla ON nla.id = na.learning_area_id
         WHERE na.school_id = ? AND na.student_id = ? AND na.academic_year_id = ? AND na.period_id = ?
         ORDER BY nla.sort_order ASC`,
        [schoolId, studentId, academicYearId, periodId]
      );
      const attRows = await dbQueryAll<{ status: string }>(
        `SELECT status FROM student_attendance WHERE school_id = ? AND student_id = ?`,
        [schoolId, studentId]
      ).catch(() => []);
      const attSummary = computeAttendanceSummary(attRows);
      const now = new Date().toISOString();
      const id = `nrc_${crypto.randomUUID().slice(0, 10)}`;
      const reportNumber = `NR-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const verificationCode = generateVerificationCode('NUR');

      await dbExecute(
        `INSERT INTO nursery_report_cards (
          id, school_id, report_number, verification_code, student_id, class_level_id, class_section_id,
          academic_year_id, period_id, language_mode, items_json, attendance_summary_json,
          teacher_comment, head_teacher_comment, teacher_name, head_teacher_name,
          issued_at, status, created_by, approved_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'issued', ?, ?, ?)`,
        [
          id,
          schoolId,
          reportNumber,
          verificationCode,
          studentId,
          student.current_class_level_id,
          student.current_section_id || '',
          academicYearId,
          periodId,
          ['en', 'fr', 'bilingual'].includes(languageMode) ? languageMode : 'bilingual',
          JSON.stringify(assessments),
          JSON.stringify(attSummary),
          String(teacherComment || ''),
          String(headTeacherComment || ''),
          String(teacherName || req.auth!.user.displayName || ''),
          String(headTeacherName || ''),
          now,
          req.auth!.user.email,
          isSchoolLeadership(req.auth!.user.role) ? req.auth!.user.email : null,
          now,
        ]
      );
      const preset = getReportCardDesignPreset('nursery');
      const [school, tpl, categories, comments, criteria, assets, programmeCards, clsRow, secRow] = await Promise.all([
        dbQueryOne<any>(`SELECT * FROM schools WHERE id = ?`, [schoolId]).catch(() => null),
        dbQueryOne<any>(`SELECT * FROM report_card_templates WHERE school_id = ? AND is_active = 1 ORDER BY version DESC LIMIT 1`, [schoolId]).catch(() => null),
        dbQueryAll<any>(`SELECT * FROM teacher_comment_categories WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM teacher_comments WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM report_card_conduct_criteria WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM school_report_assets WHERE school_id = ? AND is_active = 1 ORDER BY updated_at DESC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM report_card_programme_cards WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [schoolId]).catch(() => []),
        dbQueryOne<any>(`SELECT name FROM class_levels WHERE id = ?`, [student.current_class_level_id]).catch(() => null),
        dbQueryOne<any>(`SELECT name FROM class_sections WHERE id = ?`, [student.current_section_id]).catch(() => null),
      ]);
      const pickAsset = (type: string) => assets.find((a) => a.asset_type === type)?.asset_url || '';
      const resolvedLang = ['en', 'fr', 'bilingual'].includes(languageMode) ? languageMode : 'bilingual';
      const tplSnapshot = {
        id: tpl?.id || `tpl_nur_${schoolId}`,
        version: tpl?.version || 1,
        name: tpl?.name || 'Official Nursery Developmental Report Card',
        designVariant: 'nursery',
        educationLevelCode: 'nursery',
        primaryColor: preset.primaryColor,
        accentColor: preset.accentColor,
        secondaryAccent: preset.secondaryAccent,
        surfaceBg: preset.surfaceBg,
        panelBg: preset.panelBg,
        borderColor: preset.borderColor,
        badgeEn: preset.badgeEn,
        badgeFr: preset.badgeFr,
        ministryEn: preset.ministryEn,
        ministryFr: preset.ministryFr,
        isGoldenTheme: false,
        headerText: 'OFFICIAL EARLY CHILDHOOD DEVELOPMENTAL REPORT',
        footerText: 'Verify authenticity electronically via QR code or institutional verification code.',
        watermarkText: 'NURSERY RECORD',
        showLogo: true,
        showMotto: true,
        showPhoto: true,
        showQrCode: true,
        showConduct: true,
        showClassPosition: false,
        signatureSlots: ['class_teacher', 'vice_principal', 'principal'],
        pageOrder: ['front_cover', 'academic_evaluation', 'grading_reference', 'teacher_comments_bank', 'conduct_and_signatures', 'back_cover'],
        includedPages: ['front_cover', 'academic_evaluation', 'grading_reference', 'teacher_comments_bank', 'conduct_and_signatures', 'back_cover'],
        languageMode: resolvedLang,
      };
      const resultsSnapshot = assessments.map((a) => ({
        subjectCode: a.area_code || 'DEV',
        subjectName: resolvedLang === 'fr' ? (a.area_name_fr || a.area_name || a.learning_area_id) : (a.area_name || a.learning_area_id),
        subjectNameFr: a.area_name_fr || '',
        coefficient: 1,
        maxScore: 100,
        gradeLetter: a.scale_code || 'DV',
        competencyRemark: a.scale_label || a.scale_code || 'Developing',
        remarks: a.teacher_comment || a.observation || '',
        isQualitative: true,
        scaleCode: a.scale_code || 'DV',
        scaleLabel: a.scale_label || a.scale_code || 'Developing',
      }));
      const issuedId = `irc_nur_${crypto.randomUUID().slice(0, 10)}`;
      const studentFullName = `${student.first_name || ''} ${student.last_name || ''}`.trim();
      await dbExecute(
        `INSERT INTO issued_report_cards (
           id, school_id, verification_code, student_id, student_name, admission_number,
           class_level_name, section_name, academic_year_id, period_id, template_id, language,
           template_snapshot_json, results_snapshot_json, attendance_snapshot_json,
           grading_scale_snapshot_json, competency_remarks_snapshot_json, comment_bank_snapshot_json,
           conduct_evaluations_json, selected_comment_ids_json, currency_snapshot_json, assets_snapshot_json,
           conduct_remark, promotion_decision, next_class_name, weighted_average,
           class_position_label, class_teacher_comment, principal_remark,
           signatures_applied_json, workflow_status, version, is_superseded, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', '[]', ?, ?, '[]', '{}', ?, 'Positive early childhood growth', 'Progressing Well', '', 0, 'Qualitative', ?, ?, '[]', 'draft', 1, 0, ?, ?)`,
        [
          issuedId, schoolId, verificationCode, studentId, studentFullName, student.admission_number || '',
          clsRow?.name || 'Nursery', secRow?.name || 'Main', academicYearId, periodId, tplSnapshot.id, resolvedLang,
          JSON.stringify(tplSnapshot), JSON.stringify(resultsSnapshot), JSON.stringify(attSummary),
          JSON.stringify({ categories, comments }),
          JSON.stringify(criteria.map((cr) => ({ code: cr.code, enLabel: cr.en_label, frLabel: cr.fr_label, maxRating: cr.max_rating || 5, rating: 4 }))),
          JSON.stringify({ logo: pickAsset('logo') || school?.logo_url || '', ministryEmblem: pickAsset('ministry_emblem'), schoolStamp: pickAsset('school_stamp'), campusPhoto: pickAsset('campus_photo'), labPhoto: pickAsset('lab_photo'), programmeCards }),
          String(teacherComment || ''), String(headTeacherComment || ''), now, now,
        ]
      );

      res.status(201).json({
        id,
        issuedReportCardId: issuedId,
        designVariant: 'nursery',
        reportNumber,
        verificationCode,
        items: assessments,
        attendanceSummary: attSummary,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to generate nursery report card.' });
    }
  });

  // Authorized collection persons & Check-In / Check-Out log
  router.get('/education/pickups/:studentId', ...authGuard, async (req: Request, res: Response) => {
    try {
      const rows = await dbQueryAll<any>(
        `SELECT * FROM student_authorized_pickups WHERE school_id = ? AND student_id = ? AND is_active = 1 ORDER BY full_name ASC`,
        [req.auth!.schoolId, req.params.studentId]
      );
      res.json({ pickups: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load authorized pickups.' });
    }
  });

  router.post('/education/pickups/:studentId', ...authGuard, async (req: Request, res: Response) => {
    try {
      const { fullName, relationship, phone, idType, idNumber } = req.body || {};
      if (!fullName || !phone) return res.status(400).json({ error: 'Name and phone are required.' });
      const id = `sap_${crypto.randomUUID().slice(0, 8)}`;
      await dbExecute(
        `INSERT INTO student_authorized_pickups (
          id, school_id, student_id, full_name, relationship, phone, id_type, id_number_masked, is_active, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          id,
          req.auth!.schoolId,
          req.params.studentId,
          String(fullName).trim(),
          String(relationship || 'Authorized Contact'),
          String(phone).trim(),
          String(idType || 'National ID'),
          idNumber ? `••••${String(idNumber).slice(-4)}` : '',
          req.auth!.user.email,
          new Date().toISOString(),
        ]
      );
      res.status(201).json({ id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to add authorized pickup.' });
    }
  });

  router.get('/education/checkins', ...authGuard, async (req: Request, res: Response) => {
    try {
      const date = req.query.date ? String(req.query.date) : new Date().toISOString().slice(0, 10);
      const rows = await dbQueryAll<any>(
        `SELECT ci.*, st.first_name, st.last_name, st.admission_number
         FROM student_checkins ci
         JOIN students st ON st.id = ci.student_id
         WHERE ci.school_id = ? AND ci.check_date = ?
         ORDER BY ci.created_at DESC`,
        [req.auth!.schoolId, date]
      );
      res.json({ checkins: rows, date });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load check-in/out records.' });
    }
  });

  router.post('/education/checkins/in', ...authGuard, async (req: Request, res: Response) => {
    try {
      const { studentId, droppedOffBy, notes, educationLevelCode } = req.body || {};
      if (!studentId) return res.status(400).json({ error: 'studentId is required.' });
      const now = new Date().toISOString();
      const id = `sci_${crypto.randomUUID().slice(0, 10)}`;
      await dbExecute(
        `INSERT INTO student_checkins (
          id, school_id, student_id, education_level_code, check_date, check_in_time, check_in_by, dropped_off_by, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, req.auth!.schoolId, studentId, normalizeLevelCode(educationLevelCode || 'nursery'), now.slice(0, 10), now.slice(11, 16), req.auth!.user.email, String(droppedOffBy || ''), String(notes || ''), now]
      );
      res.status(201).json({ id, checkInTime: now.slice(11, 16) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to record check-in.' });
    }
  });

  router.post('/education/checkins/out', ...authGuard, async (req: Request, res: Response) => {
    try {
      const { checkinId, collectedByName, collectedByRelationship, idVerified, authorizedPersonId, notes } = req.body || {};
      if (!checkinId || !collectedByName) return res.status(400).json({ error: 'checkinId and collectedByName are required.' });
      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE student_checkins SET
          check_out_time = ?, check_out_by = ?, collected_by_name = ?,
          collected_by_relationship = ?, id_verified = ?, authorized_person_id = ?, notes = ?
         WHERE id = ? AND school_id = ?`,
        [now.slice(11, 16), req.auth!.user.email, String(collectedByName).trim(), String(collectedByRelationship || ''), idVerified ? 1 : 0, authorizedPersonId || null, String(notes || ''), checkinId, req.auth!.schoolId]
      );
      res.json({ ok: true, checkOutTime: now.slice(11, 16) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to record check-out.' });
    }
  });

  // =========================================================================
  // 4. PRIMARY ASSESSMENTS, WEIGHTED CALCULATIONS & A4 REPORT CARDS
  // =========================================================================

  router.get('/education/primary/assessments', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const sc = await checkUserEducationScope({
        schoolId,
        userId: req.auth!.user.id,
        role: req.auth!.user.role,
        dutyPostCode: req.auth!.user.dutyPostCode,
        levelCode: 'primary',
      });
      if (!sc.allowed) return res.status(403).json({ error: sc.reason || 'Primary access denied.' });
      const clauses = ['pa.school_id = ?'];
      const args: any[] = [schoolId];
      if (req.query.studentId) { clauses.push('pa.student_id = ?'); args.push(String(req.query.studentId)); }
      if (req.query.classLevelId) { clauses.push('pa.class_level_id = ?'); args.push(String(req.query.classLevelId)); }
      if (req.query.academicYearId) { clauses.push('pa.academic_year_id = ?'); args.push(String(req.query.academicYearId)); }
      if (req.query.periodId) { clauses.push('pa.period_id = ?'); args.push(String(req.query.periodId)); }
      const rows = await dbQueryAll<any>(
        `SELECT pa.*, sub.name as subject_name, sub.name_fr as subject_name_fr, st.first_name, st.last_name
         FROM primary_assessments pa
         LEFT JOIN subjects sub ON sub.id = pa.subject_id
         LEFT JOIN students st ON st.id = pa.student_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY pa.updated_at DESC LIMIT 200`,
        args
      );
      res.json({ assessments: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load primary assessments.' });
    }
  });

  router.post('/education/primary/assessments', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const sc = await checkUserEducationScope({
        schoolId,
        userId: req.auth!.user.id,
        role: req.auth!.user.role,
        dutyPostCode: req.auth!.user.dutyPostCode,
        levelCode: 'primary',
      });
      if (!sc.allowed) return res.status(403).json({ error: sc.reason || 'Primary access denied.' });
      const { studentId, subjectId, classLevelId, classSectionId, academicYearId, periodId, assessmentType, title, score, maxScore, weightPct, teacherRemarks } = req.body || {};
      if (!studentId || !subjectId || !academicYearId || !periodId || !title) {
        return res.status(400).json({ error: 'studentId, subjectId, academicYearId, periodId, and title are required.' });
      }
      const numScore = Number(score ?? 0);
      const numMax = Number(maxScore ?? 20);
      if (numMax <= 0 || numScore < 0 || numScore > numMax) {
        return res.status(400).json({ error: `Score must be between 0 and maxScore (${numMax}).` });
      }
      const now = new Date().toISOString();
      const id = `pa_${crypto.randomUUID().slice(0, 10)}`;
      await dbExecute(
        `INSERT INTO primary_assessments (
          id, school_id, student_id, subject_id, class_level_id, class_section_id,
          academic_year_id, period_id, assessment_type, title, score, max_score, weight_pct,
          teacher_remarks, status, recorded_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
        [
          id,
          schoolId,
          String(studentId),
          String(subjectId),
          String(classLevelId || ''),
          String(classSectionId || ''),
          String(academicYearId),
          String(periodId),
          String(assessmentType || 'ca'),
          String(title).trim(),
          numScore,
          numMax,
          Number(weightPct ?? (DEFAULT_PRIMARY_WEIGHTS as any)[String(assessmentType || 'ca')] ?? 10),
          String(teacherRemarks || ''),
          req.auth!.user.email,
          now,
          now,
        ]
      );
      res.status(201).json({ id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to save primary assessment.' });
    }
  });

  router.get('/education/primary/results-summary', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const { classLevelId, academicYearId, periodId } = req.query;
      if (!classLevelId || !academicYearId || !periodId) {
        return res.status(400).json({ error: 'classLevelId, academicYearId, and periodId are required.' });
      }
      const levelCfg = await dbQueryOne<any>(
        `SELECT grading_config_json FROM school_education_levels WHERE school_id = ? AND education_level_code = 'primary'`,
        [schoolId]
      ).catch(() => null);
      const gradingCfg = safeJsonParse<any>(levelCfg?.grading_config_json, {});
      const weights: PrimaryWeightConfig = gradingCfg.weights || DEFAULT_PRIMARY_WEIGHTS;
      const bands: GradingBand[] = Array.isArray(gradingCfg.bands) && gradingCfg.bands.length ? gradingCfg.bands : DEFAULT_PRIMARY_BANDS;

      const students = await dbQueryAll<any>(
        `SELECT id, admission_number, first_name, last_name FROM students
         WHERE school_id = ? AND education_level_code = 'primary' AND current_class_level_id = ? AND status = 'active'`,
        [schoolId, String(classLevelId)]
      );
      const assessments = await dbQueryAll<any>(
        `SELECT pa.*, sub.name as subject_name, sub.name_fr as subject_name_fr, sub.default_coefficient as coeff
         FROM primary_assessments pa
         LEFT JOIN subjects sub ON sub.id = pa.subject_id
         WHERE pa.school_id = ? AND pa.class_level_id = ? AND pa.academic_year_id = ? AND pa.period_id = ?`,
        [schoolId, String(classLevelId), String(academicYearId), String(periodId)]
      );

      const summaries = students.map((st) => {
        const stItems = assessments.filter((a) => a.student_id === st.id);
        const bySub = new Map<string, any[]>();
        for (const it of stItems) {
          const arr = bySub.get(it.subject_id) || [];
          arr.push(it);
          bySub.set(it.subject_id, arr);
        }
        let coeffWeightedTotal = 0;
        let coeffSum = 0;
        const subjects = Array.from(bySub.entries()).map(([subId, items]) => {
          const coeff = Number(items[0]?.coeff || 1);
          const calc = computePrimarySubjectWeightedScore(
            items.map((x) => ({
              assessmentType: x.assessment_type,
              score: Number(x.score),
              maxScore: Number(x.max_score),
              weightPct: Number(x.weight_pct),
            })),
            weights,
            20
          );
          const g = evaluateGradeFromBands(calc.weightedScore, bands);
          coeffWeightedTotal += calc.weightedScore * coeff;
          coeffSum += coeff;
          return {
            subjectId: subId,
            subjectName: items[0]?.subject_name || subId,
            subjectNameFr: items[0]?.subject_name_fr || '',
            coeff,
            caAverage: calc.caAverage,
            examAverage: calc.examAverage,
            totalOutOf20: calc.weightedScore,
            grade: g.grade,
            remark: g.remark,
          };
        });
        const avg = coeffSum > 0 ? Math.round((coeffWeightedTotal / coeffSum) * 100) / 100 : 0;
        const overall = evaluateGradeFromBands(avg, bands);
        return {
          studentId: st.id,
          admissionNumber: st.admission_number,
          studentName: `${st.first_name} ${st.last_name}`.trim(),
          subjects,
          averageOutOf20: avg,
          totalWeighted: Math.round(coeffWeightedTotal * 100) / 100,
          maxPossibleWeighted: coeffSum * 20,
          grade: overall.grade,
          remark: overall.remark,
          position: 0,
        };
      });

      summaries.sort((a, b) => b.averageOutOf20 - a.averageOutOf20);
      summaries.forEach((s, idx) => { s.position = idx + 1; });

      res.json({ summaries, classSize: summaries.length, weights, bands });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to compute primary results summary.' });
    }
  });

  router.get('/education/primary/report-cards', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const studentId = req.query.studentId ? String(req.query.studentId) : '';
      const rows = studentId
        ? await dbQueryAll<any>(`SELECT * FROM primary_report_cards WHERE school_id = ? AND student_id = ? ORDER BY issued_at DESC`, [schoolId, studentId])
        : await dbQueryAll<any>(`SELECT * FROM primary_report_cards WHERE school_id = ? ORDER BY issued_at DESC LIMIT 80`, [schoolId]);
      res.json({
        reportCards: rows.map((r) => ({
          ...r,
          subjects: safeJsonParse<any[]>(r.subjects_json, []),
          attendanceSummary: safeJsonParse(r.attendance_summary_json, {}),
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load primary report cards.' });
    }
  });

  router.post('/education/primary/report-cards/generate', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const { studentId, classLevelId, academicYearId, periodId, languageMode, conduct, teacherComment, headTeacherComment, promotionDecision } = req.body || {};
      if (!studentId || !classLevelId || !academicYearId || !periodId) {
        return res.status(400).json({ error: 'studentId, classLevelId, academicYearId, and periodId are required.' });
      }
      const student = await dbQueryOne<any>(
        `SELECT * FROM students WHERE id = ? AND school_id = ? AND education_level_code = 'primary'`,
        [studentId, schoolId]
      );
      if (!student) return res.status(404).json({ error: 'Primary student not found.' });

      const levelCfg = await dbQueryOne<any>(
        `SELECT grading_config_json FROM school_education_levels WHERE school_id = ? AND education_level_code = 'primary'`,
        [schoolId]
      ).catch(() => null);
      const gradingCfg = safeJsonParse<any>(levelCfg?.grading_config_json, {});
      const weights: PrimaryWeightConfig = gradingCfg.weights || DEFAULT_PRIMARY_WEIGHTS;
      const bands: GradingBand[] = Array.isArray(gradingCfg.bands) && gradingCfg.bands.length ? gradingCfg.bands : DEFAULT_PRIMARY_BANDS;

      const items = await dbQueryAll<any>(
        `SELECT pa.*, sub.name as subject_name, sub.name_fr as subject_name_fr, sub.default_coefficient as coeff
         FROM primary_assessments pa
         LEFT JOIN subjects sub ON sub.id = pa.subject_id
         WHERE pa.school_id = ? AND pa.student_id = ? AND pa.academic_year_id = ? AND pa.period_id = ?`,
        [schoolId, studentId, academicYearId, periodId]
      );
      const bySub = new Map<string, any[]>();
      for (const it of items) {
        const arr = bySub.get(it.subject_id) || [];
        arr.push(it);
        bySub.set(it.subject_id, arr);
      }
      let coeffWeightedTotal = 0;
      let coeffSum = 0;
      const subjects = Array.from(bySub.entries()).map(([subId, sItems]) => {
        const coeff = Number(sItems[0]?.coeff || 1);
        const calc = computePrimarySubjectWeightedScore(
          sItems.map((x) => ({
            assessmentType: x.assessment_type,
            score: Number(x.score),
            maxScore: Number(x.max_score),
            weightPct: Number(x.weight_pct),
          })),
          weights,
          20
        );
        const g = evaluateGradeFromBands(calc.weightedScore, bands);
        coeffWeightedTotal += calc.weightedScore * coeff;
        coeffSum += coeff;
        return {
          subjectId: subId,
          subjectName: sItems[0]?.subject_name || subId,
          subjectNameFr: sItems[0]?.subject_name_fr || '',
          coeff,
          caAverage: calc.caAverage,
          examAverage: calc.examAverage,
          totalOutOf20: calc.weightedScore,
          grade: g.grade,
          remark: g.remark,
        };
      });
      const avg = coeffSum > 0 ? Math.round((coeffWeightedTotal / coeffSum) * 100) / 100 : 0;
      const overall = evaluateGradeFromBands(avg, bands);
      const attRows = await dbQueryAll<{ status: string }>(
        `SELECT status FROM student_attendance WHERE school_id = ? AND student_id = ?`,
        [schoolId, studentId]
      ).catch(() => []);
      const attSummary = computeAttendanceSummary(attRows);

      const now = new Date().toISOString();
      const id = `prc_${crypto.randomUUID().slice(0, 10)}`;
      const reportNumber = `PR-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const verificationCode = generateVerificationCode('PRI');

      await dbExecute(
        `INSERT INTO primary_report_cards (
          id, school_id, report_number, verification_code, student_id, class_level_id, class_section_id,
          academic_year_id, period_id, language_mode, subjects_json, total_score, max_possible_score,
          average_score, average_out_of, grade_label, conduct, attendance_summary_json,
          teacher_comment, head_teacher_comment, promotion_decision, teacher_name,
          issued_at, status, created_by, approved_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 20, ?, ?, ?, ?, ?, ?, ?, ?, 'issued', ?, ?, ?)`,
        [
          id,
          schoolId,
          reportNumber,
          verificationCode,
          studentId,
          classLevelId,
          student.current_section_id || '',
          academicYearId,
          periodId,
          ['en', 'fr', 'bilingual'].includes(languageMode) ? languageMode : 'bilingual',
          JSON.stringify(subjects),
          Math.round(coeffWeightedTotal * 100) / 100,
          coeffSum * 20,
          avg,
          `${overall.grade} (${overall.remark})`,
          String(conduct || 'Good'),
          JSON.stringify(attSummary),
          String(teacherComment || ''),
          String(headTeacherComment || ''),
          String(promotionDecision || 'pending'),
          req.auth!.user.displayName || req.auth!.user.email,
          now,
          req.auth!.user.email,
          isSchoolLeadership(req.auth!.user.role) ? req.auth!.user.email : null,
          now,
        ]
      );
      const priPreset = getReportCardDesignPreset('primary');
      const [priSchool, priTpl, priCategories, priComments, priCriteria, priAssets, priProgrammeCards, priClsRow, priSecRow] = await Promise.all([
        dbQueryOne<any>(`SELECT * FROM schools WHERE id = ?`, [schoolId]).catch(() => null),
        dbQueryOne<any>(`SELECT * FROM report_card_templates WHERE school_id = ? AND is_active = 1 ORDER BY version DESC LIMIT 1`, [schoolId]).catch(() => null),
        dbQueryAll<any>(`SELECT * FROM teacher_comment_categories WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM teacher_comments WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM report_card_conduct_criteria WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM school_report_assets WHERE school_id = ? AND is_active = 1 ORDER BY updated_at DESC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM report_card_programme_cards WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [schoolId]).catch(() => []),
        dbQueryOne<any>(`SELECT name FROM class_levels WHERE id = ?`, [classLevelId]).catch(() => null),
        dbQueryOne<any>(`SELECT name FROM class_sections WHERE id = ?`, [student.current_section_id]).catch(() => null),
      ]);
      const pickPriAsset = (type: string) => priAssets.find((a) => a.asset_type === type)?.asset_url || '';
      const priLang = ['en', 'fr', 'bilingual'].includes(languageMode) ? languageMode : 'bilingual';
      const priTplSnapshot = {
        id: priTpl?.id || `tpl_pri_${schoolId}`,
        version: priTpl?.version || 1,
        name: priTpl?.name || 'Official Primary Terminal Report Card',
        designVariant: 'primary',
        educationLevelCode: 'primary',
        primaryColor: priPreset.primaryColor,
        accentColor: priPreset.accentColor,
        secondaryAccent: priPreset.secondaryAccent,
        surfaceBg: priPreset.surfaceBg,
        panelBg: priPreset.panelBg,
        borderColor: priPreset.borderColor,
        badgeEn: priPreset.badgeEn,
        badgeFr: priPreset.badgeFr,
        ministryEn: priPreset.ministryEn,
        ministryFr: priPreset.ministryFr,
        isGoldenTheme: false,
        headerText: 'OFFICIAL PRIMARY EDUCATION ACADEMIC REPORT',
        footerText: 'Verify authenticity electronically via QR code or institutional verification code.',
        watermarkText: 'PRIMARY ACADEMIC RECORD',
        showLogo: true,
        showMotto: true,
        showPhoto: true,
        showQrCode: true,
        showConduct: true,
        showClassPosition: true,
        signatureSlots: ['class_teacher', 'exam_officer', 'vice_principal', 'principal'],
        pageOrder: ['front_cover', 'academic_evaluation', 'grading_reference', 'teacher_comments_bank', 'conduct_and_signatures', 'back_cover'],
        includedPages: ['front_cover', 'academic_evaluation', 'grading_reference', 'teacher_comments_bank', 'conduct_and_signatures', 'back_cover'],
        languageMode: priLang,
        maxMarkScale: 20,
      };
      const priResultsSnapshot = subjects.map((s) => ({
        subjectCode: 'PRI',
        subjectName: priLang === 'fr' ? (s.subjectNameFr || s.subjectName) : s.subjectName,
        subjectNameFr: s.subjectNameFr || '',
        coefficient: s.coeff,
        maxScore: 20,
        caScore: s.caAverage,
        examScore: s.examAverage,
        totalScore: s.totalOutOf20,
        normalizedMark: s.totalOutOf20,
        percentage: Math.round((s.totalOutOf20 / 20) * 1000) / 10,
        gradeLetter: s.grade,
        competencyRemark: s.remark,
        remarks: s.remark,
      }));
      const priIssuedId = `irc_pri_${crypto.randomUUID().slice(0, 10)}`;
      const priFullName = `${student.first_name || ''} ${student.last_name || ''}`.trim();
      await dbExecute(
        `INSERT INTO issued_report_cards (
           id, school_id, verification_code, student_id, student_name, admission_number,
           class_level_name, section_name, academic_year_id, period_id, template_id, language,
           template_snapshot_json, results_snapshot_json, attendance_snapshot_json,
           grading_scale_snapshot_json, competency_remarks_snapshot_json, comment_bank_snapshot_json,
           conduct_evaluations_json, selected_comment_ids_json, currency_snapshot_json, assets_snapshot_json,
           conduct_remark, promotion_decision, next_class_name, weighted_average,
           class_position_label, class_teacher_comment, principal_remark,
           signatures_applied_json, workflow_status, version, is_superseded, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, '[]', '{}', ?, ?, ?, '', ?, 'Pending Rank', ?, ?, '[]', 'draft', 1, 0, ?, ?)`,
        [
          priIssuedId, schoolId, verificationCode, studentId, priFullName, student.admission_number || '',
          priClsRow?.name || 'Primary', priSecRow?.name || 'Main', academicYearId, periodId, priTplSnapshot.id, priLang,
          JSON.stringify(priTplSnapshot), JSON.stringify(priResultsSnapshot), JSON.stringify(attSummary),
          JSON.stringify({ maxMark: 20, name: 'Primary /20 Grading Scale', bands }),
          JSON.stringify({ categories: priCategories, comments: priComments }),
          JSON.stringify(priCriteria.map((cr) => ({ code: cr.code, enLabel: cr.en_label, frLabel: cr.fr_label, maxRating: cr.max_rating || 5, rating: 4 }))),
          JSON.stringify({ logo: pickPriAsset('logo') || priSchool?.logo_url || '', ministryEmblem: pickPriAsset('ministry_emblem'), schoolStamp: pickPriAsset('school_stamp'), campusPhoto: pickPriAsset('campus_photo'), labPhoto: pickPriAsset('lab_photo'), programmeCards: priProgrammeCards }),
          String(conduct || 'Good'), String(promotionDecision || 'pending'), avg,
          String(teacherComment || ''), String(headTeacherComment || ''), now, now,
        ]
      );

      res.status(201).json({
        id,
        issuedReportCardId: priIssuedId,
        designVariant: 'primary',
        reportNumber,
        verificationCode,
        averageScore: avg,
        gradeLabel: `${overall.grade} (${overall.remark})`,
        subjects,
        attendanceSummary: attSummary,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to generate primary report card.' });
    }
  });

  // =========================================================================
  // 5. SHARED ATTENDANCE, PROMOTIONS, FEES & UNIFIED PARENT PORTAL
  // =========================================================================

  router.post('/education/attendance', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const { attendanceDate, classSectionId, entries } = req.body || {};
      if (!attendanceDate || !Array.isArray(entries) || entries.length === 0) {
        return res.status(400).json({ error: 'attendanceDate and entries[] are required.' });
      }
      const now = new Date().toISOString();
      let recorded = 0;
      for (const e of entries) {
        if (!e?.studentId || !['present', 'absent', 'late', 'excused'].includes(String(e.status).toLowerCase())) continue;
        await dbExecute(
          `INSERT INTO student_attendance (id, school_id, student_id, class_section_id, attendance_date, status, remarks, recorded_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (school_id, student_id, attendance_date) DO UPDATE SET
             status = excluded.status, remarks = excluded.remarks, recorded_by = excluded.recorded_by`,
          [
            `att_${crypto.randomUUID().slice(0, 10)}`,
            schoolId,
            String(e.studentId),
            String(classSectionId || e.classSectionId || ''),
            String(attendanceDate),
            String(e.status).toLowerCase(),
            String(e.remarks || ''),
            req.auth!.user.email,
            now,
          ]
        );
        recorded++;
      }
      res.status(201).json({ recorded });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to record attendance.' });
    }
  });

  router.get('/education/promotions', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const level = req.query.level ? normalizeLevelCode(String(req.query.level)) : '';
      const rows = level
        ? await dbQueryAll<any>(
            `SELECT sp.*, st.first_name, st.last_name, st.admission_number,
                    fc.name as from_class_name, tc.name as to_class_name
             FROM student_promotions sp
             JOIN students st ON st.id = sp.student_id
             LEFT JOIN class_levels fc ON fc.id = sp.from_class_level_id
             LEFT JOIN class_levels tc ON tc.id = sp.to_class_level_id
             WHERE sp.school_id = ? AND sp.education_level_code = ?
             ORDER BY sp.created_at DESC LIMIT 120`,
            [schoolId, level]
          )
        : await dbQueryAll<any>(
            `SELECT sp.*, st.first_name, st.last_name, st.admission_number,
                    fc.name as from_class_name, tc.name as to_class_name
             FROM student_promotions sp
             JOIN students st ON st.id = sp.student_id
             LEFT JOIN class_levels fc ON fc.id = sp.from_class_level_id
             LEFT JOIN class_levels tc ON tc.id = sp.to_class_level_id
             WHERE sp.school_id = ?
             ORDER BY sp.created_at DESC LIMIT 120`,
            [schoolId]
          );
      res.json({ promotions: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load promotion records.' });
    }
  });

  router.post('/education/promotions/request', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const { studentId, toClassLevelId, toSectionId, toAcademicYearId, decision, averageScore, attendanceRate, reason } = req.body || {};
      if (!studentId || !decision) return res.status(400).json({ error: 'studentId and decision are required.' });
      const student = await dbQueryOne<any>(`SELECT * FROM students WHERE id = ? AND school_id = ?`, [studentId, schoolId]);
      if (!student) return res.status(404).json({ error: 'Student not found.' });

      const levelCode = normalizeLevelCode(student.education_level_code);
      const lvlCfg = await dbQueryOne<any>(
        `SELECT promotion_config_json FROM school_education_levels WHERE school_id = ? AND education_level_code = ?`,
        [schoolId, levelCode]
      ).catch(() => null);
      const evalRes = evaluatePromotionEligibility({
        levelCode,
        averageScore: averageScore !== undefined && averageScore !== '' ? Number(averageScore) : null,
        attendanceRate: attendanceRate !== undefined && attendanceRate !== '' ? Number(attendanceRate) : null,
        policy: safeJsonParse(lvlCfg?.promotion_config_json, {}),
      });

      const id = `sp_${crypto.randomUUID().slice(0, 10)}`;
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO student_promotions (
          id, school_id, student_id, education_level_code, from_academic_year_id, to_academic_year_id,
          from_class_level_id, to_class_level_id, from_section_id, to_section_id,
          decision, average_score, attendance_rate, reason, status, requested_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
        [
          id,
          schoolId,
          studentId,
          levelCode,
          student.current_academic_year_id,
          String(toAcademicYearId || student.current_academic_year_id),
          student.current_class_level_id,
          String(toClassLevelId || student.current_class_level_id),
          student.current_section_id || '',
          String(toSectionId || ''),
          String(decision),
          averageScore !== undefined && averageScore !== '' ? Number(averageScore) : null,
          attendanceRate !== undefined && attendanceRate !== '' ? Number(attendanceRate) : null,
          String(reason || evalRes.reason),
          req.auth!.user.email,
          now,
        ]
      );
      res.status(201).json({ id, status: 'pending', evaluation: evalRes });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to submit promotion request.' });
    }
  });

  router.post('/education/promotions/:id/decide', ...authGuard, async (req: Request, res: Response) => {
    try {
      if (!isSchoolLeadership(req.auth!.user.role) && !req.auth!.user.role.includes('coordinator')) {
        return res.status(403).json({ error: 'Only authorized school leadership or coordinators may approve promotions.' });
      }
      const schoolId = req.auth!.schoolId;
      const decisionStatus = req.body?.status === 'rejected' ? 'rejected' : 'approved';
      const now = new Date().toISOString();

      const updated = await runInTransaction(async (tx) => {
        const promo = await tx.queryOne<any>(
          `SELECT * FROM student_promotions WHERE id = ? AND school_id = ?`,
          [req.params.id, schoolId]
        );
        if (!promo) {
          const err: any = new Error('Promotion record not found.');
          err.status = 404;
          throw err;
        }
        if (promo.status !== 'pending') {
          const err: any = new Error(`Promotion already ${promo.status}.`);
          err.status = 400;
          throw err;
        }
        await tx.execute(
          `UPDATE student_promotions SET status = ?, approved_by = ?, approved_at = ? WHERE id = ?`,
          [decisionStatus, req.auth!.user.email, now, promo.id]
        );
        if (decisionStatus === 'approved' && ['promoted', 'transferred_class'].includes(promo.decision) && promo.to_class_level_id) {
          await tx.execute(
            `UPDATE students SET current_class_level_id = ?, current_section_id = ?, current_academic_year_id = ?, updated_at = ? WHERE id = ? AND school_id = ?`,
            [
              promo.to_class_level_id,
              promo.to_section_id || promo.from_section_id || '',
              promo.to_academic_year_id || promo.from_academic_year_id,
              now,
              promo.student_id,
              schoolId,
            ]
          );
        }
        return promo;
      });

      await writeAuditLog({
        schoolId,
        action: `PROMOTION_${decisionStatus.toUpperCase()}`,
        entityType: 'student_promotion',
        entityId: updated.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        details: `${decisionStatus} ${updated.decision} for student ${updated.student_id} (${updated.education_level_code}).`,
      }).catch(() => {});

      res.json({ ok: true, status: decisionStatus });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Failed to finalize promotion.' });
    }
  });

  // Multi-level Fee Structures (extends existing fee_structures table)
  router.get('/education/fees', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const level = req.query.level ? normalizeLevelCode(String(req.query.level)) : '';
      const rows = level
        ? await dbQueryAll<any>(
            `SELECT fs.*, cl.name as class_level_name FROM fee_structures fs
             LEFT JOIN class_levels cl ON cl.id = fs.class_level_id
             WHERE fs.school_id = ? AND fs.education_level_code = ? ORDER BY fs.created_at DESC`,
            [schoolId, level]
          )
        : await dbQueryAll<any>(
            `SELECT fs.*, cl.name as class_level_name FROM fee_structures fs
             LEFT JOIN class_levels cl ON cl.id = fs.class_level_id
             WHERE fs.school_id = ? ORDER BY fs.education_level_code ASC, fs.created_at DESC`,
            [schoolId]
          );
      res.json({ feeStructures: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load fee structures.' });
    }
  });

  router.post('/education/fees', ...authGuard, requirePerm('finance', 'create'), async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const b = req.body || {};
      if (!b.name || !b.classLevelId || b.tuitionAmount === undefined) {
        return res.status(400).json({ error: 'name, classLevelId, and tuitionAmount are required.' });
      }
      const curYr = await dbQueryOne<{ id: string }>(
        `SELECT id FROM academic_years WHERE school_id = ? ORDER BY is_current DESC, name DESC LIMIT 1`,
        [schoolId]
      );
      const id = `fee_${crypto.randomUUID().slice(0, 10)}`;
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO fee_structures (
          id, school_id, name, class_level_id, academic_year_id, education_level_code,
          registration_fee, tuition_amount, exam_fee, development_fee, transport_fee,
          meals_fee, materials_fee, other_fees, currency, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)`,
        [
          id,
          schoolId,
          String(b.name).trim(),
          String(b.classLevelId),
          String(b.academicYearId || curYr?.id || 'ay_default'),
          normalizeLevelCode(b.educationLevelCode || 'primary'),
          Number(b.registrationFee ?? 0),
          Number(b.tuitionAmount ?? 0),
          Number(b.examFee ?? 0),
          Number(b.developmentFee ?? 0),
          Number(b.transportFee ?? 0),
          Number(b.mealsFee ?? 0),
          Number(b.materialsFee ?? 0),
          Number(b.otherFees ?? 0),
          String(b.currency || 'XAF'),
          now,
        ]
      );
      res.status(201).json({ id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to create fee structure.' });
    }
  });

  // Unified Parent Portal across Nursery, Primary & Secondary children
  router.get('/education/parent/children', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const userId = req.auth!.user.id;
      const userEmail = req.auth!.user.email.toLowerCase();

      const guardianRows = await dbQueryAll<{ id: string }>(
        `SELECT id FROM guardians WHERE school_id = ? AND (user_id = ? OR LOWER(email) = ?)`,
        [schoolId, userId, userEmail]
      ).catch(() => []);
      const gIds = guardianRows.map((g) => g.id);
      const isSuper = req.auth!.user.role === 'super_admin';

      let students: any[] = [];
      if (gIds.length > 0) {
        students = await dbQueryAll<any>(
          `SELECT DISTINCT st.*, cl.name as class_level_name, cs.name as section_name
           FROM students st
           JOIN student_guardians sg ON sg.student_id = st.id AND sg.school_id = st.school_id
           LEFT JOIN class_levels cl ON cl.id = st.current_class_level_id
           LEFT JOIN class_sections cs ON cs.id = st.current_section_id
           WHERE st.school_id = ? AND sg.guardian_id IN (${gIds.map(() => '?').join(',')})`,
          [schoolId, ...gIds]
        );
      } else if (isSuper) {
        students = await dbQueryAll<any>(
          `SELECT st.*, cl.name as class_level_name, cs.name as section_name
           FROM students st
           LEFT JOIN class_levels cl ON cl.id = st.current_class_level_id
           LEFT JOIN class_sections cs ON cs.id = st.current_section_id
           WHERE st.school_id = ? LIMIT 10`,
          [schoolId]
        );
      }

      const children = await Promise.all(
        students.map(async (st) => {
          const levelCode = normalizeLevelCode(st.education_level_code);
          const [attRows, invoices, receipts, nurseryReports, primaryReports, issuedReports] = await Promise.all([
            dbQueryAll<{ status: string }>(`SELECT status FROM student_attendance WHERE school_id = ? AND student_id = ?`, [schoolId, st.id]).catch(() => []),
            dbQueryAll<any>(`SELECT id, invoice_number, description, total_amount, paid_amount, balance_amount, currency, status, due_date FROM invoices WHERE school_id = ? AND student_id = ? ORDER BY created_at DESC LIMIT 10`, [schoolId, st.id]).catch(() => []),
            dbQueryAll<any>(`SELECT id, receipt_number, amount, currency, payment_method, approval_status, created_at FROM payments WHERE school_id = ? AND student_id = ? ORDER BY created_at DESC LIMIT 10`, [schoolId, st.id]).catch(() => []),
            levelCode === 'nursery'
              ? dbQueryAll<any>(`SELECT * FROM nursery_report_cards WHERE school_id = ? AND student_id = ? ORDER BY issued_at DESC LIMIT 6`, [schoolId, st.id]).catch(() => [])
              : Promise.resolve([]),
            levelCode === 'primary'
              ? dbQueryAll<any>(`SELECT * FROM primary_report_cards WHERE school_id = ? AND student_id = ? ORDER BY issued_at DESC LIMIT 6`, [schoolId, st.id]).catch(() => [])
              : Promise.resolve([]),
            dbQueryAll<any>(`SELECT id, verification_code, weighted_average, class_position_label, created_at as issued_at, workflow_status as status FROM issued_report_cards WHERE school_id = ? AND student_id = ? AND COALESCE(is_superseded, 0) = 0 ORDER BY created_at DESC LIMIT 10`, [schoolId, st.id]).catch(() => []),
          ]);
          const seenCodes = new Set<string>(issuedReports.map((r: any) => String(r.verification_code || '')).filter(Boolean));
          const mergedReports = [
            ...issuedReports.map((r: any) => ({ ...r, type: levelCode })),
            ...(levelCode === 'nursery'
              ? nurseryReports.filter((r: any) => !r.verification_code || !seenCodes.has(String(r.verification_code))).map((r: any) => ({ ...r, items: safeJsonParse(r.items_json, []), type: 'nursery' }))
              : []),
            ...(levelCode === 'primary'
              ? primaryReports.filter((r: any) => !r.verification_code || !seenCodes.has(String(r.verification_code))).map((r: any) => ({ ...r, subjects: safeJsonParse(r.subjects_json, []), type: 'primary' }))
              : []),
          ];
          return {
            id: st.id,
            admissionNumber: st.admission_number,
            fullName: `${st.first_name} ${st.last_name}`.trim(),
            educationLevelCode: levelCode,
            classLevelName: st.class_level_name || '',
            sectionName: st.section_name || '',
            photoUrl: st.photo_url || '',
            allergies: st.allergies || '',
            attendanceSummary: computeAttendanceSummary(attRows),
            invoices,
            receipts,
            reportCards: mergedReports,
          };
        })
      );

      res.json({ children });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load parent children profiles.' });
    }
  });

  return router;
}
