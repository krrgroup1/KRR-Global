import { Router, type Request } from 'express';
import crypto from 'crypto';
import { dbQueryAll, dbQueryOne, dbExecute, runInTransaction } from './db.ts';
import { writeAuditLog } from './security.ts';
import { requireAuth, requirePasswordChanged, requirePerm } from './routes.ts';

function getScopeSchoolId(req: Request): string {
  if (req.auth?.isPlatformSuperAdmin && req.query.schoolId) {
    return String(req.query.schoolId);
  }
  return req.auth!.schoolId;
}

function parseNullableNum(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function validateAssessmentWeights(body: any): string | null {
  const method = String(body.assessmentMethod || 'ca_exam');
  if (method === 'ca_exam') {
    const ca = Number(body.caWeight ?? 30);
    const ex = Number(body.examWeight ?? 70);
    if (Math.abs(ca + ex - 100) > 0.01) {
      return `CA weight (${ca}%) + Exam weight (${ex}%) must equal 100%.`;
    }
  } else {
    const th = Number(body.theoryWeight ?? 0);
    const pr = Number(body.practicalWeight ?? 0);
    const ws = Number(body.workshopWeight ?? 0);
    const pj = Number(body.projectWeight ?? 0);
    const orl = Number(body.oralWeight ?? 0);
    const sum = th + pr + ws + pj + orl;
    if (Math.abs(sum - 100) > 0.01) {
      return `Component weights (Theory ${th}% + Practical ${pr}% + Workshop ${ws}% + Project ${pj}% + Oral ${orl}%) must equal 100% (currently ${sum}%).`;
    }
  }
  return null;
}

export function buildAcademicEngineRouter(): Router {
  const router = Router();

  // ============================================================================
  // 1. FULL HIERARCHY READ (ALL AUTHENTICATED USERS)
  // ============================================================================
  router.get('/academic-engine/hierarchy', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const academicYearId = req.query.academicYearId ? String(req.query.academicYearId) : null;

      const [
        systems,
        educationTypes,
        programmes,
        sections,
        subsections,
        trades,
        years,
        periods,
        departments,
        classLevels,
        classSections,
        subjects,
        equivalencies,
        allocations,
      ] = await Promise.all([
        dbQueryAll<any>(`SELECT * FROM education_systems WHERE school_id = ? ORDER BY sort_order ASC, name ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM education_types WHERE school_id = ? ORDER BY sort_order ASC, name ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM academic_programmes WHERE school_id = ? ORDER BY sort_order ASC, name ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM academic_sections WHERE school_id = ? ORDER BY sort_order ASC, name ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM academic_subsections WHERE school_id = ? ORDER BY sort_order ASC, name ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM technical_trades WHERE school_id = ? ORDER BY sort_order ASC, name ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM academic_years WHERE school_id = ? ORDER BY start_date DESC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM academic_periods WHERE school_id = ? ORDER BY sequence_order ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM departments WHERE school_id = ? ORDER BY name ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM class_levels WHERE school_id = ? ORDER BY numeric_level ASC, name ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM class_sections WHERE school_id = ? ORDER BY name ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM subjects WHERE school_id = ? ORDER BY name ASC`, [sid]),
        dbQueryAll<any>(
          `SELECT eq.*, s1.name as subject_name, s1.code as subject_code, s1.language as subject_language,
                  s2.name as equivalent_subject_name, s2.code as equivalent_subject_code, s2.language as equivalent_language
           FROM subject_equivalencies eq
           LEFT JOIN subjects s1 ON s1.id = eq.subject_id
           LEFT JOIN subjects s2 ON s2.id = eq.equivalent_subject_id
           WHERE eq.school_id = ?`,
          [sid]
        ),
        academicYearId
          ? dbQueryAll<any>(
              `SELECT csa.*, sub.name as subject_name, sub.code as subject_code, sub.language as subject_language,
                      cl.name as class_level_name, cs.name as class_section_name,
                      sec.name as section_name, subsec.name as subsection_name, tr.name as trade_name, tr.code as trade_code
               FROM class_subject_allocations csa
               LEFT JOIN subjects sub ON sub.id = csa.subject_id
               LEFT JOIN class_levels cl ON cl.id = csa.class_level_id
               LEFT JOIN class_sections cs ON cs.id = csa.class_section_id
               LEFT JOIN academic_sections sec ON sec.id = csa.section_id
               LEFT JOIN academic_subsections subsec ON subsec.id = csa.subsection_id
               LEFT JOIN technical_trades tr ON tr.id = csa.trade_id
               WHERE csa.school_id = ? AND csa.academic_year_id = ?
               ORDER BY cl.numeric_level ASC, sub.name ASC`,
              [sid, academicYearId]
            )
          : dbQueryAll<any>(
              `SELECT csa.*, sub.name as subject_name, sub.code as subject_code, sub.language as subject_language,
                      cl.name as class_level_name, cs.name as class_section_name,
                      sec.name as section_name, subsec.name as subsection_name, tr.name as trade_name, tr.code as trade_code
               FROM class_subject_allocations csa
               LEFT JOIN subjects sub ON sub.id = csa.subject_id
               LEFT JOIN class_levels cl ON cl.id = csa.class_level_id
               LEFT JOIN class_sections cs ON cs.id = csa.class_section_id
               LEFT JOIN academic_sections sec ON sec.id = csa.section_id
               LEFT JOIN academic_subsections subsec ON subsec.id = csa.subsection_id
               LEFT JOIN technical_trades tr ON tr.id = csa.trade_id
               WHERE csa.school_id = ?
               ORDER BY csa.academic_year_id DESC, cl.numeric_level ASC, sub.name ASC`,
              [sid]
            ),
      ]);

      res.json({
        systems: systems.map((s) => ({ ...s, gradingScale: JSON.parse(s.grading_scale_json || '[]') })),
        educationTypes,
        programmes: programmes.map((p) => ({
          ...p,
          assessmentConfig: JSON.parse(p.assessment_config_json || '{}'),
          gradingScale: JSON.parse(p.grading_scale_json || '[]'),
        })),
        sections,
        subsections,
        trades: trades.map((t) => ({
          ...t,
          assessmentWeights: JSON.parse(t.assessment_weights_json || '{}'),
          gradingScale: JSON.parse(t.grading_scale_json || '[]'),
        })),
        years,
        periods,
        departments,
        classLevels,
        classSections,
        subjects,
        equivalencies,
        allocations,
      });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 2. EDUCATION SYSTEMS, TYPES & PROGRAMMES
  // ============================================================================
  router.post('/academic-engine/systems', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { code, name, language = 'en', description = '', reportLanguage = 'en', promotionPassAverage = 50, gradingScale = [], sortOrder = 10 } = req.body || {};
      if (!code || !name) return res.status(400).json({ error: 'System code and name are required.' });
      const id = `sys_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO education_systems (id, school_id, code, name, language, description, report_language, promotion_pass_average, grading_scale_json, is_active, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [id, sid, String(code).trim().toUpperCase(), String(name).trim(), language, description, reportLanguage, Number(promotionPassAverage) || 50, JSON.stringify(gradingScale), Number(sortOrder) || 10, now, now]
      );

      await writeAuditLog({
        schoolId: sid,
        action: 'EDUCATION_SYSTEM_CREATED',
        entityType: 'education_system',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created education system '${name}' (${code}).`,
      });
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/academic-engine/systems/:id', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const existing = await dbQueryOne<any>(`SELECT * FROM education_systems WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Education system not found.' });
      const b = req.body || {};
      const now = new Date().toISOString();

      await dbExecute(
        `UPDATE education_systems SET name = ?, language = ?, description = ?, report_language = ?, promotion_pass_average = ?, grading_scale_json = ?, is_active = ?, sort_order = ?, updated_at = ? WHERE id = ?`,
        [
          b.name ?? existing.name,
          b.language ?? existing.language,
          b.description ?? existing.description,
          b.reportLanguage ?? existing.report_language,
          b.promotionPassAverage !== undefined ? Number(b.promotionPassAverage) : existing.promotion_pass_average,
          b.gradingScale ? JSON.stringify(b.gradingScale) : existing.grading_scale_json,
          b.isActive !== undefined ? (b.isActive ? 1 : 0) : existing.is_active,
          b.sortOrder !== undefined ? Number(b.sortOrder) : existing.sort_order,
          now,
          existing.id,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/academic-engine/education-types', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { educationSystemId, code, name, description = '', sortOrder = 10 } = req.body || {};
      if (!educationSystemId || !code || !name) {
        return res.status(400).json({ error: 'Education system, code, and name are required.' });
      }
      const id = `et_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO education_types (id, school_id, education_system_id, code, name, description, is_active, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [id, sid, educationSystemId, String(code).trim().toUpperCase(), String(name).trim(), description, Number(sortOrder) || 10, now, now]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.post('/academic-engine/programmes', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { educationSystemId, educationTypeId, code, name, language = 'en', reportFormat = 'anglophone_general', assessmentConfig = {}, gradingScale = [], promotionPassAverage = 50, sortOrder = 10 } = req.body || {};
      if (!educationSystemId || !educationTypeId || !code || !name) {
        return res.status(400).json({ error: 'Education system, education type, code, and name are required.' });
      }
      const id = `prog_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO academic_programmes (id, school_id, education_system_id, education_type_id, code, name, language, report_format, assessment_config_json, grading_scale_json, promotion_pass_average, is_active, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [id, sid, educationSystemId, educationTypeId, String(code).trim().toUpperCase(), String(name).trim(), language, reportFormat, JSON.stringify(assessmentConfig), JSON.stringify(gradingScale), Number(promotionPassAverage) || 50, Number(sortOrder) || 10, now, now]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 3. GENERAL EDUCATION SECTIONS & SUBSECTIONS / SERIES
  // ============================================================================
  router.post('/academic-engine/sections', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { programmeId, educationSystemId, educationTypeId, code, name, description = '', sortOrder = 10 } = req.body || {};
      if (!programmeId || !educationSystemId || !educationTypeId || !name) {
        return res.status(400).json({ error: 'Programme, education system, education type, and section name are required.' });
      }
      const id = `sec_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const finalCode = String(code || name.slice(0, 6)).trim().toUpperCase();
      await dbExecute(
        `INSERT INTO academic_sections (id, school_id, programme_id, education_system_id, education_type_id, code, name, description, is_active, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [id, sid, programmeId, educationSystemId, educationTypeId, finalCode, String(name).trim(), description, Number(sortOrder) || 10, now, now]
      );
      await writeAuditLog({
        schoolId: sid,
        action: 'ACADEMIC_SECTION_CREATED',
        entityType: 'academic_section',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created section '${name}' (${finalCode}) under programme ${programmeId}.`,
      });
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/academic-engine/sections/:id', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const existing = await dbQueryOne<any>(`SELECT * FROM academic_sections WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Section not found.' });
      const b = req.body || {};
      await dbExecute(
        `UPDATE academic_sections SET name = ?, code = ?, description = ?, is_active = ?, sort_order = ?, updated_at = ? WHERE id = ?`,
        [
          b.name ?? existing.name,
          b.code ?? existing.code,
          b.description ?? existing.description,
          b.isActive !== undefined ? (b.isActive ? 1 : 0) : existing.is_active,
          b.sortOrder !== undefined ? Number(b.sortOrder) : existing.sort_order,
          new Date().toISOString(),
          existing.id,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/academic-engine/subsections', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { sectionId, code, name, description = '', sortOrder = 10 } = req.body || {};
      if (!sectionId || !name) {
        return res.status(400).json({ error: 'Parent section and subsection name are required.' });
      }
      const id = `subsec_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const finalCode = String(code || name.slice(0, 6)).trim().toUpperCase();
      await dbExecute(
        `INSERT INTO academic_subsections (id, school_id, section_id, code, name, description, is_active, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [id, sid, sectionId, finalCode, String(name).trim(), description, Number(sortOrder) || 10, now, now]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/academic-engine/subsections/:id', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const existing = await dbQueryOne<any>(`SELECT * FROM academic_subsections WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Subsection not found.' });
      const b = req.body || {};
      await dbExecute(
        `UPDATE academic_subsections SET name = ?, code = ?, description = ?, is_active = ?, sort_order = ?, updated_at = ? WHERE id = ?`,
        [
          b.name ?? existing.name,
          b.code ?? existing.code,
          b.description ?? existing.description,
          b.isActive !== undefined ? (b.isActive ? 1 : 0) : existing.is_active,
          b.sortOrder !== undefined ? Number(b.sortOrder) : existing.sort_order,
          new Date().toISOString(),
          existing.id,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 4. TECHNICAL TRADES (BC, MM, HE, EPS, BT, C, P, FRANCOPHONE & CUSTOM)
  // ============================================================================
  router.post('/academic-engine/trades', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const {
        educationSystemId,
        educationTypeId,
        programmeId,
        code,
        name,
        language = 'en',
        description = '',
        facilitiesRequired = '',
        equipmentRequired = '',
        assessmentWeights = { theory: 35, practical: 45, ca: 20 },
        sortOrder = 20,
      } = req.body || {};

      if (!educationSystemId || !educationTypeId || !programmeId || !code || !name) {
        return res.status(400).json({ error: 'Education system, type, programme, trade code, and trade name are required.' });
      }
      const sum = Number(assessmentWeights.theory || 0) + Number(assessmentWeights.practical || 0) + Number(assessmentWeights.ca || 0) + Number(assessmentWeights.workshop || 0);
      if (Math.abs(sum - 100) > 0.01) {
        return res.status(400).json({ error: `Technical trade assessment weights must sum to 100% (got ${sum}%).` });
      }

      const id = `trd_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO technical_trades (
           id, school_id, education_system_id, education_type_id, programme_id, code, name, language,
           description, facilities_required, equipment_required, assessment_weights_json, grading_scale_json,
           status, sort_order, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 'active', ?, ?, ?)`,
        [
          id, sid, educationSystemId, educationTypeId, programmeId,
          String(code).trim().toUpperCase(), String(name).trim(), language,
          description, facilitiesRequired, equipmentRequired,
          JSON.stringify(assessmentWeights), Number(sortOrder) || 20, now, now,
        ]
      );

      await writeAuditLog({
        schoolId: sid,
        action: 'TECHNICAL_TRADE_CREATED',
        entityType: 'technical_trade',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created technical trade '${name}' (${String(code).trim().toUpperCase()}).`,
      });
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/academic-engine/trades/:id', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const existing = await dbQueryOne<any>(`SELECT * FROM technical_trades WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Technical trade not found.' });
      const b = req.body || {};

      if (b.assessmentWeights) {
        const w = b.assessmentWeights;
        const sum = Number(w.theory || 0) + Number(w.practical || 0) + Number(w.ca || 0) + Number(w.workshop || 0);
        if (Math.abs(sum - 100) > 0.01) {
          return res.status(400).json({ error: `Trade assessment weights must sum to 100% (got ${sum}%).` });
        }
      }

      await dbExecute(
        `UPDATE technical_trades SET
           code = ?, name = ?, description = ?, facilities_required = ?, equipment_required = ?,
           assessment_weights_json = ?, status = ?, sort_order = ?, updated_at = ?
         WHERE id = ?`,
        [
          b.code ? String(b.code).trim().toUpperCase() : existing.code,
          b.name ?? existing.name,
          b.description ?? existing.description,
          b.facilitiesRequired ?? existing.facilities_required,
          b.equipmentRequired ?? existing.equipment_required,
          b.assessmentWeights ? JSON.stringify(b.assessmentWeights) : existing.assessment_weights_json,
          b.status ?? existing.status,
          b.sortOrder !== undefined ? Number(b.sortOrder) : existing.sort_order,
          new Date().toISOString(),
          existing.id,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 5. CLASS LEVELS & CLASS SECTIONS (STREAM / TRADE / TEACHER / CAPACITY)
  // ============================================================================
  router.post('/academic-engine/class-levels', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { name, code, numericLevel = 1, educationLevelCode = 'secondary', educationSystemId, educationTypeId, programmeId, sectionId = null, subsectionId = null, tradeId = null, promotionRule = {} } = req.body || {};
      if (!name || !code) return res.status(400).json({ error: 'Class level name and code are required.' });
      const cleanLevel = ['nursery', 'primary', 'secondary'].includes(String(educationLevelCode || '').toLowerCase())
        ? String(educationLevelCode).toLowerCase()
        : 'secondary';
      const id = `lvl_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await dbExecute(
        `INSERT INTO class_levels (id, school_id, name, code, numeric_level, education_level_code, education_system_id, education_type_id, programme_id, section_id, subsection_id, trade_id, promotion_rule_json, is_archived, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active')`,
        [id, sid, String(name).trim(), String(code).trim().toUpperCase(), Number(numericLevel) || 1, cleanLevel, educationSystemId || null, educationTypeId || null, programmeId || null, sectionId, subsectionId, tradeId, JSON.stringify(promotionRule)]
      );
      res.status(201).json({ id, educationLevelCode: cleanLevel });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/academic-engine/class-levels/:id', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const existing = await dbQueryOne<any>(`SELECT * FROM class_levels WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Class level not found.' });
      const b = req.body || {};
      const nextLevel = b.educationLevelCode && ['nursery', 'primary', 'secondary'].includes(String(b.educationLevelCode).toLowerCase())
        ? String(b.educationLevelCode).toLowerCase()
        : existing.education_level_code || 'secondary';
      await dbExecute(
        `UPDATE class_levels SET name = ?, code = ?, numeric_level = ?, education_level_code = ?, status = ?, is_archived = ?, promotion_rule_json = ? WHERE id = ?`,
        [
          b.name ?? existing.name,
          b.code ?? existing.code,
          b.numericLevel !== undefined ? Number(b.numericLevel) : existing.numeric_level,
          nextLevel,
          b.status ?? existing.status,
          b.isArchived !== undefined ? (b.isArchived ? 1 : 0) : existing.is_archived,
          b.promotionRule ? JSON.stringify(b.promotionRule) : existing.promotion_rule_json,
          existing.id,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/academic-engine/class-sections', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const {
        classLevelId, name, streamName = 'General', roomNumber = '', capacity = 35, maxEnrollment = 45,
        classTeacherId = null, classTeacherName = '', academicYearId = 'ay_2025',
        educationSystemId = null, educationTypeId = null, programmeId = null, sectionId = null, subsectionId = null, tradeId = null,
      } = req.body || {};
      if (!classLevelId || !name) return res.status(400).json({ error: 'Class level and section/class name are required.' });

      let resolvedTeacherName = classTeacherName;
      if (classTeacherId && !resolvedTeacherName) {
        const stf = await dbQueryOne<{ full_name: string }>(`SELECT full_name FROM staff WHERE id = ? AND school_id = ?`, [classTeacherId, sid]);
        if (stf) resolvedTeacherName = stf.full_name;
      }

      const id = `sec_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await dbExecute(
        `INSERT INTO class_sections (id, school_id, class_level_id, name, stream_name, room_number, capacity, max_enrollment, class_teacher_id, class_teacher_name, academic_year_id, education_system_id, education_type_id, programme_id, section_id, subsection_id, trade_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
        [id, sid, classLevelId, String(name).trim(), streamName, roomNumber, Number(capacity) || 35, Number(maxEnrollment) || 45, classTeacherId, resolvedTeacherName || '', academicYearId, educationSystemId, educationTypeId, programmeId, sectionId, subsectionId, tradeId]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/academic-engine/class-sections/:id', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const existing = await dbQueryOne<any>(`SELECT * FROM class_sections WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Class section not found.' });
      const b = req.body || {};
      let resolvedTeacherName = b.classTeacherName ?? existing.class_teacher_name;
      if (b.classTeacherId && !b.classTeacherName) {
        const stf = await dbQueryOne<{ full_name: string }>(`SELECT full_name FROM staff WHERE id = ? AND school_id = ?`, [b.classTeacherId, sid]);
        if (stf) resolvedTeacherName = stf.full_name;
      }
      await dbExecute(
        `UPDATE class_sections SET name = ?, stream_name = ?, room_number = ?, capacity = ?, max_enrollment = ?, class_teacher_id = ?, class_teacher_name = ?, section_id = ?, subsection_id = ?, trade_id = ?, status = ? WHERE id = ?`,
        [
          b.name ?? existing.name,
          b.streamName ?? existing.stream_name,
          b.roomNumber ?? existing.room_number,
          b.capacity !== undefined ? Number(b.capacity) : existing.capacity,
          b.maxEnrollment !== undefined ? Number(b.maxEnrollment) : existing.max_enrollment,
          b.classTeacherId !== undefined ? b.classTeacherId : existing.class_teacher_id,
          resolvedTeacherName,
          b.sectionId !== undefined ? b.sectionId : existing.section_id,
          b.subsectionId !== undefined ? b.subsectionId : existing.subsection_id,
          b.tradeId !== undefined ? b.tradeId : existing.trade_id,
          b.status ?? existing.status,
          existing.id,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 6. SUBJECTS (OPTIONAL CODE, OPTIONAL DURATIONS, NO MERGING ACROSS SYSTEMS)
  // ============================================================================
  router.post('/academic-engine/subjects', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const {
        code = '',
        name,
        nameFr = '',
        department = 'General',
        category = 'core',
        isCompulsory = true,
        defaultCoefficient = 2,
        passMarkPercentage = 50,
        educationLevelCode = 'secondary',
        educationSystemId = null,
        educationTypeId = null,
        language = 'en',
        theoryPracticalType = 'theory',
        weeklyHours = null,
        totalHours = null,
        courseDuration = '',
      } = req.body || {};

      if (!name || !String(name).trim()) {
        return res.status(400).json({ error: 'Subject name is required.' });
      }
      const cleanLevel = ['nursery', 'primary', 'secondary'].includes(String(educationLevelCode || '').toLowerCase())
        ? String(educationLevelCode).toLowerCase()
        : 'secondary';

      const cleanCode = String(code || '').trim().toUpperCase();
      // Enforce uniqueness ONLY when optional subject code is provided
      if (cleanCode.length > 0) {
        const dup = await dbQueryOne<{ id: string }>(
          `SELECT id FROM subjects WHERE school_id = ? AND LOWER(code) = LOWER(?) AND code != ''`,
          [sid, cleanCode]
        );
        if (dup) {
          return res.status(409).json({ error: `Subject code '${cleanCode}' is already assigned to another subject in this school.` });
        }
      }

      const id = `sub_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await dbExecute(
        `INSERT INTO subjects (
           id, school_id, code, name, name_fr, department, category, is_compulsory, default_coefficient, pass_mark_percentage,
           education_level_code, education_system_id, education_type_id, language, theory_practical_type, weekly_hours, total_hours, course_duration, is_archived, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active')`,
        [
          id, sid, cleanCode, String(name).trim(), String(nameFr || '').trim(), department, category,
          isCompulsory ? 1 : 0, Number(defaultCoefficient) || 1, Number(passMarkPercentage) || 50,
          cleanLevel, educationSystemId, educationTypeId, language, theoryPracticalType,
          parseNullableNum(weeklyHours), parseNullableNum(totalHours), String(courseDuration || '').trim(),
        ]
      );

      await writeAuditLog({
        schoolId: sid,
        action: 'SUBJECT_CREATED',
        entityType: 'subject',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created subject '${String(name).trim()}'${cleanCode ? ` (${cleanCode})` : ' (no optional code)'}, language=${language}.`,
      });
      res.status(201).json({ id, code: cleanCode });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/academic-engine/subjects/:id', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const existing = await dbQueryOne<any>(`SELECT * FROM subjects WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Subject not found.' });
      const b = req.body || {};

      const nextCode = b.code !== undefined ? String(b.code || '').trim().toUpperCase() : existing.code;
      if (nextCode && nextCode !== existing.code) {
        const dup = await dbQueryOne<{ id: string }>(
          `SELECT id FROM subjects WHERE school_id = ? AND LOWER(code) = LOWER(?) AND id != ? AND code != ''`,
          [sid, nextCode, existing.id]
        );
        if (dup) return res.status(409).json({ error: `Subject code '${nextCode}' is already in use.` });
      }

      const nextLevel = b.educationLevelCode && ['nursery', 'primary', 'secondary'].includes(String(b.educationLevelCode).toLowerCase())
        ? String(b.educationLevelCode).toLowerCase()
        : existing.education_level_code || 'secondary';

      await dbExecute(
        `UPDATE subjects SET
           code = ?, name = ?, name_fr = ?, department = ?, category = ?, is_compulsory = ?, default_coefficient = ?,
           pass_mark_percentage = ?, education_level_code = ?, language = ?, theory_practical_type = ?,
           weekly_hours = ?, total_hours = ?, course_duration = ?, is_archived = ?, status = ?
         WHERE id = ?`,
        [
          nextCode,
          b.name ?? existing.name,
          b.nameFr !== undefined ? String(b.nameFr || '').trim() : (existing.name_fr || ''),
          b.department ?? existing.department,
          b.category ?? existing.category,
          b.isCompulsory !== undefined ? (b.isCompulsory ? 1 : 0) : existing.is_compulsory,
          b.defaultCoefficient !== undefined ? Number(b.defaultCoefficient) : existing.default_coefficient,
          b.passMarkPercentage !== undefined ? Number(b.passMarkPercentage) : existing.pass_mark_percentage,
          nextLevel,
          b.language ?? existing.language,
          b.theoryPracticalType ?? existing.theory_practical_type,
          b.weeklyHours !== undefined ? parseNullableNum(b.weeklyHours) : existing.weekly_hours,
          b.totalHours !== undefined ? parseNullableNum(b.totalHours) : existing.total_hours,
          b.courseDuration !== undefined ? String(b.courseDuration || '').trim() : existing.course_duration,
          b.isArchived !== undefined ? (b.isArchived ? 1 : 0) : existing.is_archived,
          b.status ?? existing.status,
          existing.id,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/academic-engine/equivalencies', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { subjectId, equivalentSubjectId, mappingNotes = '' } = req.body || {};
      if (!subjectId || !equivalentSubjectId || subjectId === equivalentSubjectId) {
        return res.status(400).json({ error: 'Two distinct subjects are required for equivalency mapping.' });
      }
      const id = `eq_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await dbExecute(
        `INSERT INTO subject_equivalencies (id, school_id, subject_id, equivalent_subject_id, mapping_notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, sid, subjectId, equivalentSubjectId, mappingNotes, new Date().toISOString()]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 7. CLASS-SPECIFIC SUBJECT ALLOCATIONS & COEFFICIENTS (HISTORICAL PROTECTION)
  // ============================================================================
  router.post('/academic-engine/allocations', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const b = req.body || {};
      if (!b.academicYearId || !b.educationSystemId || !b.educationTypeId || !b.programmeId || !b.classLevelId || !b.subjectId) {
        return res.status(400).json({ error: 'Academic year, system, type, programme, class level, and subject are required.' });
      }
      const coeff = Number(b.coefficient);
      if (!Number.isFinite(coeff) || coeff <= 0) {
        return res.status(400).json({ error: 'Subject coefficient must be a positive number.' });
      }

      const yr = await dbQueryOne<any>(`SELECT is_closed, name FROM academic_years WHERE id = ? AND school_id = ?`, [b.academicYearId, sid]);
      if (yr?.is_closed) {
        return res.status(409).json({ error: `Academic year '${yr.name}' is closed and archived. Historical structure cannot be mutated.` });
      }

      const weightErr = validateAssessmentWeights(b);
      if (weightErr) return res.status(400).json({ error: weightErr });

      const id = `csa_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO class_subject_allocations (
           id, school_id, academic_year_id, education_system_id, education_type_id, programme_id,
           section_id, subsection_id, trade_id, class_level_id, class_section_id, subject_id,
           subject_code_override, coefficient, weekly_hours, total_hours, course_duration, theory_hours, practical_hours,
           is_compulsory, classification, category, assessment_method,
           ca_weight, exam_weight, theory_weight, practical_weight, workshop_weight, project_weight, oral_weight,
           grading_scale_json, effective_from, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        [
          id, sid, b.academicYearId, b.educationSystemId, b.educationTypeId, b.programmeId,
          b.sectionId || null, b.subsectionId || null, b.tradeId || null, b.classLevelId, b.classSectionId || null, b.subjectId,
          String(b.subjectCodeOverride || '').trim().toUpperCase(),
          coeff,
          parseNullableNum(b.weeklyHours),
          parseNullableNum(b.totalHours),
          String(b.courseDuration || '').trim(),
          parseNullableNum(b.theoryHours),
          parseNullableNum(b.practicalHours),
          b.isCompulsory === false ? 0 : 1,
          b.classification || 'theory',
          b.category || 'core',
          b.assessmentMethod || 'ca_exam',
          Number(b.caWeight ?? 30),
          Number(b.examWeight ?? 70),
          Number(b.theoryWeight ?? 100),
          Number(b.practicalWeight ?? 0),
          Number(b.workshopWeight ?? 0),
          Number(b.projectWeight ?? 0),
          Number(b.oralWeight ?? 0),
          JSON.stringify(b.gradingScale || []),
          b.effectiveFrom || now.slice(0, 10),
          now,
          now,
        ]
      );

      await writeAuditLog({
        schoolId: sid,
        action: 'CLASS_SUBJECT_ALLOCATED',
        entityType: 'class_subject_allocation',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Allocated subject ${b.subjectId} to class ${b.classLevelId} (${b.academicYearId}) with coefficient ${coeff} and method ${b.assessmentMethod || 'ca_exam'}.`,
      });
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/academic-engine/allocations/:id', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const existing = await dbQueryOne<any>(`SELECT * FROM class_subject_allocations WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Subject allocation not found.' });

      const yr = await dbQueryOne<any>(`SELECT is_closed, name FROM academic_years WHERE id = ? AND school_id = ?`, [existing.academic_year_id, sid]);
      if (yr?.is_closed) {
        return res.status(409).json({ error: `Academic year '${yr.name}' is closed. Historical subject coefficients cannot be altered.` });
      }

      const b = req.body || {};
      const merged = {
        assessmentMethod: b.assessmentMethod ?? existing.assessment_method,
        caWeight: b.caWeight !== undefined ? Number(b.caWeight) : existing.ca_weight,
        examWeight: b.examWeight !== undefined ? Number(b.examWeight) : existing.exam_weight,
        theoryWeight: b.theoryWeight !== undefined ? Number(b.theoryWeight) : existing.theory_weight,
        practicalWeight: b.practicalWeight !== undefined ? Number(b.practicalWeight) : existing.practical_weight,
        workshopWeight: b.workshopWeight !== undefined ? Number(b.workshopWeight) : existing.workshop_weight,
        projectWeight: b.projectWeight !== undefined ? Number(b.projectWeight) : existing.project_weight,
        oralWeight: b.oralWeight !== undefined ? Number(b.oralWeight) : existing.oral_weight,
      };
      const weightErr = validateAssessmentWeights(merged);
      if (weightErr) return res.status(400).json({ error: weightErr });

      await dbExecute(
        `UPDATE class_subject_allocations SET
           coefficient = ?, weekly_hours = ?, total_hours = ?, course_duration = ?, theory_hours = ?, practical_hours = ?,
           is_compulsory = ?, classification = ?, category = ?, assessment_method = ?,
           ca_weight = ?, exam_weight = ?, theory_weight = ?, practical_weight = ?, workshop_weight = ?, project_weight = ?, oral_weight = ?,
           status = ?, updated_at = ?
         WHERE id = ?`,
        [
          b.coefficient !== undefined ? Number(b.coefficient) : existing.coefficient,
          b.weeklyHours !== undefined ? parseNullableNum(b.weeklyHours) : existing.weekly_hours,
          b.totalHours !== undefined ? parseNullableNum(b.totalHours) : existing.total_hours,
          b.courseDuration !== undefined ? String(b.courseDuration || '').trim() : existing.course_duration,
          b.theoryHours !== undefined ? parseNullableNum(b.theoryHours) : existing.theory_hours,
          b.practicalHours !== undefined ? parseNullableNum(b.practicalHours) : existing.practical_hours,
          b.isCompulsory !== undefined ? (b.isCompulsory ? 1 : 0) : existing.is_compulsory,
          b.classification ?? existing.classification,
          b.category ?? existing.category,
          merged.assessmentMethod,
          merged.caWeight,
          merged.examWeight,
          merged.theoryWeight,
          merged.practicalWeight,
          merged.workshopWeight,
          merged.projectWeight,
          merged.oralWeight,
          b.status ?? existing.status,
          new Date().toISOString(),
          existing.id,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/academic-engine/allocations/:id', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const existing = await dbQueryOne<any>(`SELECT * FROM class_subject_allocations WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Allocation not found.' });
      const yr = await dbQueryOne<any>(`SELECT is_closed, name FROM academic_years WHERE id = ?`, [existing.academic_year_id]);
      if (yr?.is_closed) {
        return res.status(409).json({ error: `Cannot delete allocations from closed academic year '${yr.name}'.` });
      }
      await dbExecute(`UPDATE class_subject_allocations SET status = 'archived', updated_at = ? WHERE id = ?`, [new Date().toISOString(), existing.id]);
      res.json({ ok: true, archived: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 8. ACADEMIC YEAR CREATION, CLOSURE & STRUCTURE COPY (HISTORICAL INTEGRITY)
  // ============================================================================
  router.post('/academic-engine/years', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { name, startDate, endDate, status = 'upcoming', isCurrent = false } = req.body || {};
      if (!name || !startDate || !endDate) {
        return res.status(400).json({ error: 'Academic year name, startDate, and endDate are required.' });
      }
      const id = `ay_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await runInTransaction(async (tx) => {
        if (isCurrent) {
          await tx.execute(`UPDATE academic_years SET is_current = 0 WHERE school_id = ?`, [sid]);
        }
        await tx.execute(
          `INSERT INTO academic_years (id, school_id, name, start_date, end_date, is_current, is_closed, status)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
          [id, sid, String(name).trim(), startDate, endDate, isCurrent ? 1 : 0, status]
        );
      });
      await writeAuditLog({
        schoolId: sid,
        action: 'ACADEMIC_YEAR_CREATED',
        entityType: 'academic_year',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created academic year '${String(name).trim()}' (${startDate} to ${endDate}).`,
      });
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.post('/academic-engine/years/:id/close', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const yr = await dbQueryOne<any>(`SELECT * FROM academic_years WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!yr) return res.status(404).json({ error: 'Academic year not found.' });
      if (yr.is_closed) return res.status(409).json({ error: 'Academic year is already closed and preserved.' });

      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE academic_years SET is_closed = 1, is_current = 0, status = 'archived', closed_at = ?, archived_at = ? WHERE id = ?`,
        [now, now, yr.id]
      );
      await writeAuditLog({
        schoolId: sid,
        action: 'ACADEMIC_YEAR_CLOSED_ARCHIVED',
        entityType: 'academic_year',
        entityId: yr.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Closed and frozen historical academic year '${yr.name}'. All classes, coefficients, marks, and report cards preserved.`,
      });
      res.json({ ok: true, closedAt: now });
    } catch (err) {
      next(err);
    }
  });

  router.post('/academic-engine/years/copy-structure', requireAuth, requirePerm('academic', 'configure'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { sourceYearId, targetYearId, previewOnly = false, confirmed = false } = req.body || {};
      if (!sourceYearId || !targetYearId || sourceYearId === targetYearId) {
        return res.status(400).json({ error: 'Distinct sourceYearId and targetYearId are required.' });
      }
      const targetYr = await dbQueryOne<any>(`SELECT * FROM academic_years WHERE id = ? AND school_id = ?`, [targetYearId, sid]);
      if (!targetYr) return res.status(404).json({ error: 'Target academic year not found.' });
      if (targetYr.is_closed) {
        return res.status(409).json({ error: `Target academic year '${targetYr.name}' is closed and cannot receive copied structure.` });
      }

      const sourceAllocs = await dbQueryAll<any>(
        `SELECT * FROM class_subject_allocations WHERE school_id = ? AND academic_year_id = ? AND status = 'active'`,
        [sid, sourceYearId]
      );

      if (previewOnly || !confirmed) {
        return res.json({
          preview: true,
          sourceYearId,
          targetYearId,
          allocationsToCopy: sourceAllocs.length,
          message: 'Confirm structure copy (confirmed: true) to duplicate these subject allocations into the target academic year without modifying source records.',
        });
      }

      const now = new Date().toISOString();
      let copiedCount = 0;
      await runInTransaction(async (tx) => {
        for (const a of sourceAllocs) {
          const exists = await tx.queryOne<{ id: string }>(
            `SELECT id FROM class_subject_allocations WHERE school_id = ? AND academic_year_id = ? AND class_level_id = ? AND COALESCE(class_section_id,'') = COALESCE(?,'') AND subject_id = ?`,
            [sid, targetYearId, a.class_level_id, a.class_section_id, a.subject_id]
          );
          if (exists) continue;
          const newId = `csa_${Date.now()}_${copiedCount}_${crypto.randomBytes(2).toString('hex')}`;
          await tx.execute(
            `INSERT INTO class_subject_allocations (
               id, school_id, academic_year_id, education_system_id, education_type_id, programme_id,
               section_id, subsection_id, trade_id, class_level_id, class_section_id, subject_id,
               subject_code_override, coefficient, weekly_hours, total_hours, course_duration, theory_hours, practical_hours,
               is_compulsory, classification, category, assessment_method,
               ca_weight, exam_weight, theory_weight, practical_weight, workshop_weight, project_weight, oral_weight,
               grading_scale_json, effective_from, status, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
            [
              newId, sid, targetYearId, a.education_system_id, a.education_type_id, a.programme_id,
              a.section_id, a.subsection_id, a.trade_id, a.class_level_id, a.class_section_id, a.subject_id,
              a.subject_code_override, a.coefficient, a.weekly_hours, a.total_hours, a.course_duration, a.theory_hours, a.practical_hours,
              a.is_compulsory, a.classification, a.category, a.assessment_method,
              a.ca_weight, a.exam_weight, a.theory_weight, a.practical_weight, a.workshop_weight, a.project_weight, a.oral_weight,
              a.grading_scale_json, now.slice(0, 10), now, now,
            ]
          );
          copiedCount++;
        }
      });

      await writeAuditLog({
        schoolId: sid,
        action: 'ACADEMIC_STRUCTURE_COPIED',
        entityType: 'academic_year',
        entityId: targetYearId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Copied ${copiedCount} subject allocations from ${sourceYearId} to ${targetYearId}. Source year remains untouched.`,
      });

      res.status(201).json({ ok: true, copiedCount, targetYearId });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 9. AUTHORIZED STUDENT SUBJECT REGISTRATIONS (NO IMPLICIT TRANSFER)
  // ============================================================================
  router.get('/academic-engine/student-registrations', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const studentId = req.query.studentId ? String(req.query.studentId) : null;
      const rows = studentId
        ? await dbQueryAll<any>(
            `SELECT ssr.*, sub.name as subject_name, sub.code as subject_code, sub.language,
                    cl.name as class_level_name, csa.coefficient, csa.assessment_method
             FROM student_subject_registrations ssr
             LEFT JOIN subjects sub ON sub.id = ssr.subject_id
             LEFT JOIN class_levels cl ON cl.id = ssr.class_level_id
             LEFT JOIN class_subject_allocations csa ON csa.id = ssr.allocation_id
             WHERE ssr.school_id = ? AND ssr.student_id = ? AND ssr.status = 'registered'`,
            [sid, studentId]
          )
        : await dbQueryAll<any>(
            `SELECT ssr.*, sub.name as subject_name, sub.code as subject_code, st.first_name || ' ' || st.last_name as student_name
             FROM student_subject_registrations ssr
             LEFT JOIN subjects sub ON sub.id = ssr.subject_id
             LEFT JOIN students st ON st.id = ssr.student_id
             WHERE ssr.school_id = ? AND ssr.status = 'registered' LIMIT 200`,
            [sid]
          );
      res.json({ registrations: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/academic-engine/student-registrations', requireAuth, requirePerm('students', 'edit'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { studentId, academicYearId = 'ay_2025', classLevelId, classSectionId = null, subjectIds } = req.body || {};
      if (!studentId || !classLevelId || !Array.isArray(subjectIds) || subjectIds.length === 0) {
        return res.status(400).json({ error: 'studentId, classLevelId, and subjectIds[] are required.' });
      }

      const student = await dbQueryOne<any>(`SELECT * FROM students WHERE id = ? AND school_id = ?`, [studentId, sid]);
      if (!student) return res.status(404).json({ error: 'Student not found.' });

      const now = new Date().toISOString();
      const registered: string[] = [];

      for (const subjectId of subjectIds) {
        const sub = await dbQueryOne<any>(`SELECT * FROM subjects WHERE id = ? AND school_id = ?`, [subjectId, sid]);
        if (!sub) continue;

        // Guard against accidental cross-system subject mixing unless an explicit allocation exists for the student's programme/class
        const alloc = await dbQueryOne<any>(
          `SELECT * FROM class_subject_allocations
           WHERE school_id = ? AND academic_year_id = ? AND class_level_id = ? AND subject_id = ? AND status = 'active'
           LIMIT 1`,
          [sid, academicYearId, classLevelId, subjectId]
        );
        if (student.education_system_id && sub.education_system_id && student.education_system_id !== sub.education_system_id && !alloc) {
          return res.status(400).json({
            error: `Subject '${sub.name}' belongs to a different academic system (${sub.language}) than the student's enrolled programme. Register subjects within the student's active system or allocate explicitly first.`,
          });
        }

        const existing = await dbQueryOne<{ id: string }>(
          `SELECT id FROM student_subject_registrations WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND subject_id = ? AND status = 'registered'`,
          [sid, studentId, academicYearId, subjectId]
        );
        if (existing) {
          registered.push(existing.id);
          continue;
        }

        const id = `ssr_${Date.now()}_${registered.length}_${crypto.randomBytes(2).toString('hex')}`;
        await dbExecute(
          `INSERT INTO student_subject_registrations (id, school_id, student_id, academic_year_id, class_level_id, class_section_id, subject_id, allocation_id, registration_type, status, authorized_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'registered', ?, ?)`,
          [id, sid, studentId, academicYearId, classLevelId, classSectionId, subjectId, alloc?.id || null, alloc?.is_compulsory ? 'compulsory' : 'elective', req.auth!.user.displayName, now]
        );
        registered.push(id);
      }

      await writeAuditLog({
        schoolId: sid,
        action: 'STUDENT_SUBJECTS_REGISTERED',
        entityType: 'student',
        entityId: studentId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Explicitly registered ${registered.length} subjects for student ${student.first_name} ${student.last_name} in class ${classLevelId}.`,
      });

      res.status(201).json({ ok: true, registeredCount: registered.length });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 10. TEACHER & STUDENT PORTAL ACADEMIC SCOPE
  // ============================================================================
  router.get('/academic-engine/teacher-scope', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const u = req.auth!.user;
      const staffRow = u.linkedStaffId
        ? await dbQueryOne<any>(`SELECT * FROM staff WHERE id = ? AND school_id = ?`, [u.linkedStaffId, sid])
        : null;

      const assignedClasses: string[] = staffRow ? JSON.parse(staffRow.assigned_classes_json || '[]') : [];
      const assignedSubjects: string[] = staffRow ? JSON.parse(staffRow.assigned_subjects_json || '[]') : [];

      const allocations = await dbQueryAll<any>(
        `SELECT csa.*, sub.name as subject_name, sub.code as subject_code, sub.language as subject_language,
                cl.name as class_level_name, cs.name as class_section_name,
                es.name as education_system_name, ap.name as programme_name,
                sec.name as section_name, tr.name as trade_name, tr.code as trade_code
         FROM class_subject_allocations csa
         LEFT JOIN subjects sub ON sub.id = csa.subject_id
         LEFT JOIN class_levels cl ON cl.id = csa.class_level_id
         LEFT JOIN class_sections cs ON cs.id = csa.class_section_id
         LEFT JOIN education_systems es ON es.id = csa.education_system_id
         LEFT JOIN academic_programmes ap ON ap.id = csa.programme_id
         LEFT JOIN academic_sections sec ON sec.id = csa.section_id
         LEFT JOIN technical_trades tr ON tr.id = csa.trade_id
         WHERE csa.school_id = ? AND csa.status = 'active'
         ORDER BY cl.numeric_level ASC, sub.name ASC`,
        [sid]
      );

      res.json({ assignedClasses, assignedSubjects, allocations });
    } catch (err) {
      next(err);
    }
  });

  router.get('/academic-engine/student-scope', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const studentId = req.query.studentId ? String(req.query.studentId) : req.auth!.user.linkedStudentId || '';
      if (!studentId) return res.json({ student: null, allocations: [], registrations: [] });

      const student = await dbQueryOne<any>(
        `SELECT s.*, es.name as education_system_name, es.language as system_language,
                et.name as education_type_name, ap.name as programme_name,
                asec.name as academic_section_name, subsec.name as subsection_name,
                tr.name as trade_name, tr.code as trade_code,
                cl.name as class_level_name, cs.name as class_section_name
         FROM students s
         LEFT JOIN education_systems es ON es.id = s.education_system_id
         LEFT JOIN education_types et ON et.id = s.education_type_id
         LEFT JOIN academic_programmes ap ON ap.id = s.programme_id
         LEFT JOIN academic_sections asec ON asec.id = s.section_id
         LEFT JOIN academic_subsections subsec ON subsec.id = s.subsection_id
         LEFT JOIN technical_trades tr ON tr.id = s.trade_id
         LEFT JOIN class_levels cl ON cl.id = s.current_class_level_id
         LEFT JOIN class_sections cs ON cs.id = s.current_section_id
         WHERE s.id = ? AND s.school_id = ?`,
        [studentId, sid]
      );

      if (!student) return res.json({ student: null, allocations: [], registrations: [] });

      const [allocations, registrations] = await Promise.all([
        dbQueryAll<any>(
          `SELECT csa.*, sub.name as subject_name, sub.code as subject_code
           FROM class_subject_allocations csa
           JOIN subjects sub ON sub.id = csa.subject_id
           WHERE csa.school_id = ? AND csa.class_level_id = ? AND csa.academic_year_id = ? AND csa.status = 'active'`,
          [sid, student.current_class_level_id, student.current_academic_year_id || 'ay_2025']
        ),
        dbQueryAll<any>(
          `SELECT ssr.*, sub.name as subject_name, sub.code as subject_code
           FROM student_subject_registrations ssr
           JOIN subjects sub ON sub.id = ssr.subject_id
           WHERE ssr.school_id = ? AND ssr.student_id = ? AND ssr.status = 'registered'`,
          [sid, studentId]
        ),
      ]);

      res.json({ student, allocations, registrations });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
