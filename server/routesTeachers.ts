import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import { dbExecute, dbQueryAll, dbQueryOne, runInTransaction } from './db.ts';
import { generateTemporaryPassword, hashPassword, writeAuditLog } from './security.ts';
import { requireAuth, requirePasswordChanged } from './routes.ts';
import {
  enforceSchoolPlanLimit,
  getSchoolPlanLimitsAndUsage,
} from './services/subscriptionService.ts';
import {
  DEFAULT_PRIMARY_BANDS,
  DEFAULT_PRIMARY_WEIGHTS,
  RECOMMENDED_NURSERY_LEARNING_AREAS,
  RECOMMENDED_NURSERY_SCALES,
  RECOMMENDED_PRIMARY_SUBJECTS,
  buildTeacherEmployeeCode,
  canRoleViewMedical,
  computeAttendanceSummary,
  computeMarksProgressPct,
  computePrimarySubjectWeightedScore,
  computeSecondaryLetterAndGpa,
  deduplicateStudentTeacherIds,
  evaluateGradeFromBands,
  evaluateMultiSubjectMarksCompleteness,
  generateVerificationCode,
  maskStudentMedicalFields,
  normalizeLevelCode,
  safeJsonParse,
} from './services/educationService.ts';
import {
  getReportCardDesignPreset,
  resolveReportCardDesignVariant,
} from './services/reportCardThemeResolver.ts';
import {
  evaluateMarkAgainstScale,
  getSchoolActiveGradingScale,
} from './services/gradingService.ts';
import { getSchoolCurrencyPolicy } from './services/currencyService.ts';

function isTeacherManager(role: string, dutyPost?: string): boolean {
  const allowed = new Set([
    'super_admin',
    'school_admin',
    'school_proprietor',
    'principal',
    'vice_principal',
    'head_teacher',
    'academic_coordinator',
    'nursery_coordinator',
    'primary_coordinator',
    'exam_officer',
    'hod',
    'school_secretary',
  ]);
  return allowed.has(role) || Boolean(dutyPost && allowed.has(dutyPost));
}

function isMarksReviewer(role: string, dutyPost?: string): boolean {
  const allowed = new Set([
    'super_admin',
    'school_admin',
    'school_proprietor',
    'principal',
    'vice_principal',
    'head_teacher',
    'academic_coordinator',
    'nursery_coordinator',
    'primary_coordinator',
    'exam_officer',
    'hod',
    'school_secretary',
  ]);
  return allowed.has(role) || Boolean(dutyPost && allowed.has(dutyPost));
}

function mapTeacherRoleForLevel(levelCode: string, explicitRole?: string): string {
  const clean = String(explicitRole || '').trim();
  if (['nursery_teacher', 'primary_teacher', 'secondary_teacher', 'class_teacher', 'subject_teacher', 'teacher'].includes(clean)) {
    return clean;
  }
  if (levelCode === 'nursery') return 'nursery_teacher';
  if (levelCode === 'primary') return 'primary_teacher';
  if (levelCode === 'secondary') return 'secondary_teacher';
  return 'teacher';
}

export function buildTeachersRouter(): Router {
  const router = Router();
  const authGuard = [requireAuth, requirePasswordChanged];

  const requireManager = (req: Request, res: Response, next: any) => {
    if (!isTeacherManager(req.auth!.user.role, req.auth!.user.dutyPostCode)) {
      return res.status(403).json({ error: 'Only school leadership, coordinators, or exam officers may manage teachers and assignments.' });
    }
    next();
  };

  const requireReviewer = (req: Request, res: Response, next: any) => {
    if (!isMarksReviewer(req.auth!.user.role, req.auth!.user.dutyPostCode)) {
      return res.status(403).json({ error: 'Only authorized reviewers may approve or return marks submissions.' });
    }
    next();
  };

  // =========================================================================
  // 1. TEACHER DIRECTORY, WORKLOADS & STAFF QUOTA
  // =========================================================================

  router.get('/teachers/overview', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const [
        quota,
        staffRows,
        userRows,
        allocRows,
        assignRows,
        reviewRows,
        classRows,
        sectionRows,
        subjectRows,
        areaRows,
        yearRows,
        periodRows,
      ] = await Promise.all([
        getSchoolPlanLimitsAndUsage(schoolId).catch(() => ({
          planId: null,
          planCode: null,
          planName: 'Starter Campus',
          annualDurationDays: 365,
          maxStudents: 350,
          maxStaff: 35,
          storageLimitGb: 15,
          currentStudents: 0,
          currentStaff: 0,
          storageUsedBytes: 0,
          enforced: false,
        })),
        dbQueryAll<any>(
          `SELECT * FROM staff
           WHERE school_id = ? AND COALESCE(is_archived, 0) = 0
             AND (category = 'teaching' OR duty_post_code LIKE '%teacher%' OR duty_post_code IN ('hod', 'academic_coordinator', 'nursery_coordinator', 'primary_coordinator', 'exam_officer'))
           ORDER BY employee_code ASC, full_name ASC`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT id, email, role, duty_post_code, status, linked_staff_id, last_login_at FROM users WHERE school_id = ?`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT ta.*, cl.name as class_level_name, cs.name as section_name,
                  sub.name as subject_name, sub.name_fr as subject_name_fr,
                  nla.name as learning_area_name, nla.name_fr as learning_area_name_fr,
                  ay.name as academic_year_name, ap.name as period_name
           FROM teacher_allocations ta
           LEFT JOIN class_levels cl ON cl.id = ta.class_level_id
           LEFT JOIN class_sections cs ON cs.id = ta.class_section_id
           LEFT JOIN subjects sub ON sub.id = ta.subject_id
           LEFT JOIN nursery_learning_areas nla ON nla.id = ta.learning_area_id
           LEFT JOIN academic_years ay ON ay.id = ta.academic_year_id
           LEFT JOIN academic_periods ap ON ap.id = ta.period_id
           WHERE ta.school_id = ? AND ta.status = 'active'
           ORDER BY ta.education_level_code ASC, cl.sort_order ASC, cl.name ASC`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT staff_id, COUNT(DISTINCT student_id) as student_count
           FROM teacher_student_assignments
           WHERE school_id = ? AND status = 'active'
           GROUP BY staff_id`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT staff_id, expected_students, graded_students, status
           FROM marks_review_submissions
           WHERE school_id = ?`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT * FROM class_levels WHERE school_id = ? AND COALESCE(is_archived, 0) = 0 ORDER BY education_level_code ASC, sort_order ASC, name ASC`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT * FROM class_sections WHERE school_id = ? AND status = 'active' ORDER BY name ASC`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT * FROM subjects WHERE school_id = ? AND COALESCE(is_archived, 0) = 0 ORDER BY education_level_code ASC, subject_group ASC, name ASC`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT * FROM nursery_learning_areas WHERE school_id IN (?, 'global') AND is_active = 1
           ORDER BY CASE WHEN school_id = ? THEN 0 ELSE 1 END, sort_order ASC, name ASC`,
          [schoolId, schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT id, name, is_current, status FROM academic_years WHERE school_id = ? ORDER BY is_current DESC, name DESC`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT id, academic_year_id, name, sequence_number, is_current, status FROM academic_periods WHERE school_id = ? ORDER BY sequence_number ASC`,
          [schoolId]
        ).catch(() => []),
      ]);

      // Deduplicate school override learning areas over global defaults
      const areaMap = new Map<string, any>();
      for (const a of areaRows) {
        if (!areaMap.has(a.code)) areaMap.set(a.code, a);
      }

      const userByStaff = new Map<string, any>();
      const userByEmail = new Map<string, any>();
      for (const u of userRows) {
        if (u.linked_staff_id) userByStaff.set(String(u.linked_staff_id), u);
        if (u.email) userByEmail.set(String(u.email).toLowerCase(), u);
      }

      const stuCountByStaff = new Map<string, number>();
      for (const r of assignRows) {
        stuCountByStaff.set(String(r.staff_id), Number(r.student_count || 0));
      }

      const teachers = staffRows.map((st) => {
        const myAllocs = allocRows.filter((a) => a.staff_id === st.id);
        const myReviews = reviewRows.filter((r) => r.staff_id === st.id);
        const linkedUser = userByStaff.get(st.id) || userByEmail.get(String(st.email || '').toLowerCase()) || null;
        const totalExpected = myReviews.reduce((sum, r) => sum + Number(r.expected_students || 0), 0);
        const totalGraded = myReviews.reduce((sum, r) => sum + Number(r.graded_students || 0), 0);
        const weeklyHours = myAllocs.reduce((sum, a) => sum + Number(a.weekly_hours || 0), 0);
        const approvedCount = myReviews.filter((r) => r.status === 'approved').length;
        const pendingCount = myReviews.filter((r) => r.status === 'submitted').length;

        return {
          staffId: st.id,
          userId: linkedUser?.id || '',
          employeeCode: st.employee_code,
          fullName: st.full_name,
          email: st.email,
          phone: st.phone || '',
          dutyPostCode: st.duty_post_code,
          department: st.department || 'General',
          qualification: st.qualification || '',
          status: st.status || 'active',
          lastLoginAt: linkedUser?.last_login_at || null,
          allocations: myAllocs,
          allocationsCount: myAllocs.length,
          assignedStudentsCount: stuCountByStaff.get(st.id) || 0,
          weeklyHours: Math.round(weeklyHours * 10) / 10,
          marksProgressPct: computeMarksProgressPct(totalGraded, totalExpected),
          approvedSubmissions: approvedCount,
          pendingSubmissions: pendingCount,
          totalSubmissions: myReviews.length,
        };
      });

      res.json({
        quota,
        teachers,
        classes: classRows,
        sections: sectionRows,
        subjects: subjectRows,
        learningAreas: Array.from(areaMap.values()).sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0)),
        academicYears: yearRows,
        academicPeriods: periodRows,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load teacher overview.' });
    }
  });

  router.post('/teachers/provision', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const b = req.body || {};
      const fullName = String(b.fullName || '').trim();
      const email = String(b.email || '').trim().toLowerCase();
      if (!fullName || !email || !email.includes('@')) {
        return res.status(400).json({ error: 'Valid full name and institutional email are required.' });
      }

      // Enforce school subscription staff quota strictly on backend
      await enforceSchoolPlanLimit(schoolId, 'staff');

      const existingEmail = await dbQueryOne<{ id: string }>(`SELECT id FROM users WHERE LOWER(email) = ?`, [email]);
      if (existingEmail) {
        return res.status(409).json({ error: `An account with email '${email}' already exists.` });
      }

      const levelCode = normalizeLevelCode(b.educationLevelCode || 'secondary');
      const roleCode = mapTeacherRoleForLevel(levelCode, b.roleCode);
      const countRow = await dbQueryOne<{ c: number | string }>(
        `SELECT CAST(COUNT(*) AS INTEGER) as c FROM staff WHERE school_id = ?`,
        [schoolId]
      );
      const employeeCode = String(b.employeeCode || '').trim() || buildTeacherEmployeeCode(Number(countRow?.c || 0));
      const staffId = `stf_${crypto.randomUUID().slice(0, 8)}`;
      const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
      const tempPassword = generateTemporaryPassword();
      const passwordHash = hashPassword(tempPassword);
      const now = new Date().toISOString();
      const username = email.split('@')[0].replace(/[^a-z0-9._-]/gi, '').slice(0, 32);

      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO staff (
            id, school_id, employee_code, full_name, email, phone, category, duty_post_code,
            department, qualification, contract_type, hire_date, status, is_archived, notes,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'teaching', ?, ?, ?, ?, ?, 'active', 0, ?, ?, ?)`,
          [
            staffId,
            schoolId,
            employeeCode,
            fullName,
            email,
            String(b.phone || '').trim(),
            roleCode,
            String(b.department || (levelCode === 'nursery' ? 'Nursery' : levelCode === 'primary' ? 'Primary' : 'General')).trim(),
            String(b.qualification || '').trim(),
            String(b.contractType || 'full_time'),
            String(b.hireDate || now.slice(0, 10)),
            String(b.notes || '').trim(),
            now,
            now,
          ]
        );

        await tx.execute(
          `INSERT INTO users (
            id, school_id, email, username, display_name, password_hash, role, duty_post_code,
            status, must_change_password, email_verified, linked_staff_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, 1, ?, ?, ?)`,
          [userId, schoolId, email, username, fullName, passwordHash, roleCode, roleCode, staffId, now, now]
        );

        // Lock new teacher strictly to their assigned education level by default (unless school-wide '*')
        await tx.execute(
          `INSERT INTO education_level_role_scopes (
            id, school_id, role_code, user_id, education_level_code,
            allowed_class_ids_json, allowed_department_ids_json, can_view_medical,
            updated_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, '[]', '[]', 0, ?, ?, ?)`,
          [
            `elrs_${crypto.randomUUID().slice(0, 10)}`,
            schoolId,
            roleCode,
            userId,
            b.allowAllLevels ? '*' : levelCode,
            req.auth!.user.email,
            now,
            now,
          ]
        );
      });

      await writeAuditLog({
        schoolId,
        action: 'TEACHER_PROVISIONED',
        entityType: 'staff',
        entityId: staffId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        details: `Provisioned teacher ${fullName} (${employeeCode}, role=${roleCode}, level=${levelCode}).`,
      }).catch(() => {});

      res.status(201).json({
        staffId,
        userId,
        employeeCode,
        email,
        fullName,
        roleCode,
        educationLevelCode: levelCode,
        temporaryPassword: tempPassword,
        message: 'Teacher provisioned. Share the temporary password securely; they must change it on first sign-in.',
      });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Failed to provision teacher.' });
    }
  });

  router.patch('/teachers/:staffId/status', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const nextStatus = ['active', 'suspended', 'archived'].includes(String(req.body?.status))
        ? String(req.body.status)
        : 'active';
      const now = new Date().toISOString();
      const existing = await dbQueryOne<any>(`SELECT * FROM staff WHERE id = ? AND school_id = ?`, [req.params.staffId, schoolId]);
      if (!existing) return res.status(404).json({ error: 'Teacher not found.' });

      await dbExecute(
        `UPDATE staff SET status = ?, is_archived = ?, updated_at = ? WHERE id = ? AND school_id = ?`,
        [nextStatus, nextStatus === 'archived' ? 1 : 0, now, req.params.staffId, schoolId]
      );
      await dbExecute(
        `UPDATE users SET status = ?, updated_at = ? WHERE linked_staff_id = ? AND school_id = ?`,
        [nextStatus === 'active' ? 'active' : 'suspended', now, req.params.staffId, schoolId]
      ).catch(() => {});

      await writeAuditLog({
        schoolId,
        action: 'TEACHER_STATUS_UPDATED',
        entityType: 'staff',
        entityId: req.params.staffId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        details: `Updated teacher ${existing.employee_code} status to '${nextStatus}'.`,
      }).catch(() => {});

      res.json({ ok: true, status: nextStatus });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update teacher status.' });
    }
  });

  // =========================================================================
  // 2. TEACHER ALLOCATIONS (CLASSES / SUBJECTS / LEARNING AREAS / TERMS)
  // =========================================================================

  router.get('/teachers/allocations', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const clauses = ['ta.school_id = ?', "ta.status = 'active'"];
      const args: any[] = [schoolId];
      if (req.query.staffId) { clauses.push('ta.staff_id = ?'); args.push(String(req.query.staffId)); }
      if (req.query.level) { clauses.push('ta.education_level_code = ?'); args.push(normalizeLevelCode(String(req.query.level))); }
      if (req.query.classLevelId) { clauses.push('ta.class_level_id = ?'); args.push(String(req.query.classLevelId)); }
      if (req.query.academicYearId) { clauses.push('ta.academic_year_id = ?'); args.push(String(req.query.academicYearId)); }

      const rows = await dbQueryAll<any>(
        `SELECT ta.*, st.full_name as teacher_name, st.employee_code as teacher_code,
                cl.name as class_level_name, cs.name as section_name,
                sub.name as subject_name, sub.name_fr as subject_name_fr,
                nla.name as learning_area_name, nla.name_fr as learning_area_name_fr,
                ay.name as academic_year_name, ap.name as period_name
         FROM teacher_allocations ta
         LEFT JOIN staff st ON st.id = ta.staff_id
         LEFT JOIN class_levels cl ON cl.id = ta.class_level_id
         LEFT JOIN class_sections cs ON cs.id = ta.class_section_id
         LEFT JOIN subjects sub ON sub.id = ta.subject_id
         LEFT JOIN nursery_learning_areas nla ON nla.id = ta.learning_area_id
         LEFT JOIN academic_years ay ON ay.id = ta.academic_year_id
         LEFT JOIN academic_periods ap ON ap.id = ta.period_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY ta.education_level_code ASC, cl.sort_order ASC, st.full_name ASC`,
        args
      );
      res.json({ allocations: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load teacher allocations.' });
    }
  });

  router.post('/teachers/allocations', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const b = req.body || {};
      if (!b.staffId || !b.classLevelId || !b.academicYearId) {
        return res.status(400).json({ error: 'Teacher (staffId), classLevelId, and academicYearId are required.' });
      }
      const staff = await dbQueryOne<any>(`SELECT id, full_name FROM staff WHERE id = ? AND school_id = ?`, [b.staffId, schoolId]);
      if (!staff) return res.status(404).json({ error: 'Teacher not found in this school.' });
      const user = await dbQueryOne<{ id: string }>(
        `SELECT id FROM users WHERE linked_staff_id = ? AND school_id = ? LIMIT 1`,
        [staff.id, schoolId]
      ).catch(() => null);

      const levelCode = normalizeLevelCode(b.educationLevelCode || 'secondary');
      const now = new Date().toISOString();
      const id = `ta_${crypto.randomUUID().slice(0, 10)}`;

      await dbExecute(
        `INSERT INTO teacher_allocations (
          id, school_id, staff_id, user_id, education_level_code, academic_year_id, period_id,
          class_level_id, class_section_id, subject_id, learning_area_id,
          is_class_teacher, weekly_hours, status, assigned_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
        [
          id,
          schoolId,
          staff.id,
          user?.id || '',
          levelCode,
          String(b.academicYearId),
          String(b.periodId || 'ALL'),
          String(b.classLevelId),
          String(b.classSectionId || ''),
          String(b.subjectId || ''),
          String(b.learningAreaId || ''),
          b.isClassTeacher ? 1 : 0,
          Number(b.weeklyHours ?? 0),
          req.auth!.user.email,
          now,
          now,
        ]
      );

      // Keep class_sections.class_teacher_id in sync when designated as class teacher
      if (b.isClassTeacher && b.classSectionId) {
        await dbExecute(
          `UPDATE class_sections SET class_teacher_id = ?, class_teacher_name = ? WHERE id = ? AND school_id = ?`,
          [staff.id, staff.full_name, String(b.classSectionId), schoolId]
        ).catch(() => {});
      }

      await writeAuditLog({
        schoolId,
        action: 'TEACHER_ALLOCATED',
        entityType: 'teacher_allocation',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        details: `Allocated ${staff.full_name} to class ${b.classLevelId} (${levelCode}, period=${b.periodId || 'ALL'}).`,
      }).catch(() => {});

      res.status(201).json({ id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to allocate teacher.' });
    }
  });

  router.delete('/teachers/allocations/:id', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      await dbExecute(
        `UPDATE teacher_allocations SET status = 'archived', updated_at = ? WHERE id = ? AND school_id = ?`,
        [new Date().toISOString(), req.params.id, req.auth!.schoolId]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to archive allocation.' });
    }
  });

  // =========================================================================
  // 3. ASSIGN REGISTERED STUDENTS TO TEACHERS (INDIVIDUAL, BULK, AUTO-SYNC)
  // =========================================================================

  router.get('/teachers/student-assignments', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const level = req.query.level ? normalizeLevelCode(String(req.query.level)) : '';
      const classLevelId = req.query.classLevelId ? String(req.query.classLevelId) : '';
      const staffId = req.query.staffId ? String(req.query.staffId) : '';
      const academicYearId = req.query.academicYearId ? String(req.query.academicYearId) : '';

      const clauses = ['tsa.school_id = ?', "tsa.status = 'active'"];
      const args: any[] = [schoolId];
      if (staffId) { clauses.push('tsa.staff_id = ?'); args.push(staffId); }
      if (level) { clauses.push('tsa.education_level_code = ?'); args.push(level); }
      if (classLevelId) { clauses.push('tsa.class_level_id = ?'); args.push(classLevelId); }
      if (academicYearId) { clauses.push('tsa.academic_year_id = ?'); args.push(academicYearId); }

      const assignments = await dbQueryAll<any>(
        `SELECT tsa.*, st.full_name as teacher_name, st.employee_code as teacher_code,
                stu.first_name, stu.last_name, stu.admission_number,
                cl.name as class_level_name, cs.name as section_name,
                sub.name as subject_name, nla.name as learning_area_name
         FROM teacher_student_assignments tsa
         LEFT JOIN staff st ON st.id = tsa.staff_id
         LEFT JOIN students stu ON stu.id = tsa.student_id
         LEFT JOIN class_levels cl ON cl.id = tsa.class_level_id
         LEFT JOIN class_sections cs ON cs.id = tsa.class_section_id
         LEFT JOIN subjects sub ON sub.id = tsa.subject_id
         LEFT JOIN nursery_learning_areas nla ON nla.id = tsa.learning_area_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY stu.last_name ASC, stu.first_name ASC`,
        args
      );

      // Registered students matching filter (so UI clearly highlights assigned vs unassigned!)
      const stuClauses = ['stu.school_id = ?', "COALESCE(stu.status, 'active') = 'active'"];
      const stuArgs: any[] = [schoolId];
      if (level) { stuClauses.push('stu.education_level_code = ?'); stuArgs.push(level); }
      if (classLevelId) { stuClauses.push('stu.current_class_level_id = ?'); stuArgs.push(classLevelId); }

      const allStudents = await dbQueryAll<any>(
        `SELECT stu.id, stu.admission_number, stu.first_name, stu.last_name, stu.gender,
                stu.education_level_code, stu.current_class_level_id, stu.current_section_id,
                stu.current_academic_year_id, cl.name as class_level_name, cs.name as section_name
         FROM students stu
         LEFT JOIN class_levels cl ON cl.id = stu.current_class_level_id
         LEFT JOIN class_sections cs ON cs.id = stu.current_section_id
         WHERE ${stuClauses.join(' AND ')}
         ORDER BY cl.sort_order ASC, stu.last_name ASC, stu.first_name ASC`,
        stuArgs
      );

      const assignedIdsForContext = new Set(assignments.map((a) => String(a.student_id)));
      const unassignedStudents = allStudents.filter((s) => !assignedIdsForContext.has(String(s.id)));

      res.json({
        assignments,
        students: allStudents,
        unassignedStudents,
        summary: {
          totalRegistered: allStudents.length,
          assignedCount: assignedIdsForContext.size,
          unassignedCount: unassignedStudents.length,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load student-teacher assignments.' });
    }
  });

  router.post('/teachers/student-assignments/assign', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const b = req.body || {};
      const studentIds = deduplicateStudentTeacherIds(Array.isArray(b.studentIds) ? b.studentIds : b.studentId ? [b.studentId] : []);
      if (!b.staffId || studentIds.length === 0) {
        return res.status(400).json({ error: 'Select a teacher and at least one registered student.' });
      }

      const staff = await dbQueryOne<any>(`SELECT id, full_name FROM staff WHERE id = ? AND school_id = ?`, [b.staffId, schoolId]);
      if (!staff) return res.status(404).json({ error: 'Teacher not found.' });
      const user = await dbQueryOne<{ id: string }>(
        `SELECT id FROM users WHERE linked_staff_id = ? AND school_id = ? LIMIT 1`,
        [staff.id, schoolId]
      ).catch(() => null);

      const curYear = await dbQueryOne<{ id: string }>(
        `SELECT id FROM academic_years WHERE school_id = ? ORDER BY is_current DESC, name DESC LIMIT 1`,
        [schoolId]
      ).catch(() => null);
      const academicYearId = String(b.academicYearId || curYear?.id || 'ay_default');
      const now = new Date().toISOString();
      let assigned = 0;

      for (const sid of studentIds) {
        const stu = await dbQueryOne<any>(
          `SELECT id, education_level_code, current_class_level_id, current_section_id FROM students WHERE id = ? AND school_id = ?`,
          [sid, schoolId]
        );
        if (!stu) continue;
        await dbExecute(
          `INSERT INTO teacher_student_assignments (
            id, school_id, staff_id, user_id, student_id, allocation_id, education_level_code,
            academic_year_id, period_id, class_level_id, class_section_id, subject_id,
            learning_area_id, assignment_role, status, notes, assigned_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)
          ON CONFLICT (school_id, staff_id, student_id, academic_year_id, subject_id, learning_area_id) DO UPDATE SET
            status = 'active',
            allocation_id = excluded.allocation_id,
            class_level_id = excluded.class_level_id,
            class_section_id = excluded.class_section_id,
            period_id = excluded.period_id,
            assignment_role = excluded.assignment_role,
            notes = excluded.notes,
            updated_at = excluded.updated_at`,
          [
            `tsa_${crypto.randomUUID().slice(0, 10)}`,
            schoolId,
            staff.id,
            user?.id || '',
            stu.id,
            String(b.allocationId || ''),
            normalizeLevelCode(b.educationLevelCode || stu.education_level_code),
            academicYearId,
            String(b.periodId || 'ALL'),
            String(b.classLevelId || stu.current_class_level_id || ''),
            String(b.classSectionId || stu.current_section_id || ''),
            String(b.subjectId || ''),
            String(b.learningAreaId || ''),
            String(b.assignmentRole || 'subject_teacher'),
            String(b.notes || ''),
            req.auth!.user.email,
            now,
            now,
          ]
        );
        assigned++;
      }

      await writeAuditLog({
        schoolId,
        action: 'STUDENTS_ASSIGNED_TO_TEACHER',
        entityType: 'teacher_student_assignment',
        entityId: staff.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        details: `Assigned ${assigned} registered student(s) to ${staff.full_name}.`,
      }).catch(() => {});

      res.status(201).json({ assigned, teacherName: staff.full_name });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to assign students to teacher.' });
    }
  });

  router.post('/teachers/student-assignments/auto-sync-class', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const b = req.body || {};
      if (!b.staffId || !b.classLevelId) {
        return res.status(400).json({ error: 'staffId and classLevelId are required.' });
      }
      const staff = await dbQueryOne<any>(`SELECT id, full_name FROM staff WHERE id = ? AND school_id = ?`, [b.staffId, schoolId]);
      if (!staff) return res.status(404).json({ error: 'Teacher not found.' });
      const user = await dbQueryOne<{ id: string }>(
        `SELECT id FROM users WHERE linked_staff_id = ? AND school_id = ? LIMIT 1`,
        [staff.id, schoolId]
      ).catch(() => null);

      const clauses = ['school_id = ?', 'current_class_level_id = ?', "COALESCE(status, 'active') = 'active'"];
      const args: any[] = [schoolId, String(b.classLevelId)];
      if (b.classSectionId) {
        clauses.push('current_section_id = ?');
        args.push(String(b.classSectionId));
      }
      const students = await dbQueryAll<any>(`SELECT id, education_level_code, current_class_level_id, current_section_id FROM students WHERE ${clauses.join(' AND ')}`, args);
      if (!students.length) {
        return res.json({ synced: 0, message: 'No active registered students found in that class/stream.' });
      }

      const curYear = await dbQueryOne<{ id: string }>(
        `SELECT id FROM academic_years WHERE school_id = ? ORDER BY is_current DESC, name DESC LIMIT 1`,
        [schoolId]
      ).catch(() => null);
      const academicYearId = String(b.academicYearId || curYear?.id || 'ay_default');
      const now = new Date().toISOString();

      let synced = 0;
      for (const stu of students) {
        await dbExecute(
          `INSERT INTO teacher_student_assignments (
            id, school_id, staff_id, user_id, student_id, allocation_id, education_level_code,
            academic_year_id, period_id, class_level_id, class_section_id, subject_id,
            learning_area_id, assignment_role, status, notes, assigned_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'Auto-synced from class roster', ?, ?, ?)
          ON CONFLICT (school_id, staff_id, student_id, academic_year_id, subject_id, learning_area_id) DO UPDATE SET
            status = 'active', updated_at = excluded.updated_at`,
          [
            `tsa_${crypto.randomUUID().slice(0, 10)}`,
            schoolId,
            staff.id,
            user?.id || '',
            stu.id,
            String(b.allocationId || ''),
            normalizeLevelCode(b.educationLevelCode || stu.education_level_code),
            academicYearId,
            String(b.periodId || 'ALL'),
            stu.current_class_level_id,
            stu.current_section_id || '',
            String(b.subjectId || ''),
            String(b.learningAreaId || ''),
            String(b.assignmentRole || 'class_teacher'),
            req.auth!.user.email,
            now,
            now,
          ]
        );
        synced++;
      }

      res.json({ synced, teacherName: staff.full_name });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to auto-sync class roster.' });
    }
  });

  router.post('/teachers/student-assignments/transfer', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const { assignmentIds, toStaffId } = req.body || {};
      const ids = deduplicateStudentTeacherIds(Array.isArray(assignmentIds) ? assignmentIds : []);
      if (!ids.length || !toStaffId) {
        return res.status(400).json({ error: 'Select assignmentIds[] and destination teacher (toStaffId).' });
      }
      const targetStaff = await dbQueryOne<any>(`SELECT id, full_name FROM staff WHERE id = ? AND school_id = ?`, [toStaffId, schoolId]);
      if (!targetStaff) return res.status(404).json({ error: 'Destination teacher not found.' });
      const targetUser = await dbQueryOne<{ id: string }>(
        `SELECT id FROM users WHERE linked_staff_id = ? AND school_id = ? LIMIT 1`,
        [targetStaff.id, schoolId]
      ).catch(() => null);

      const now = new Date().toISOString();
      let transferred = 0;
      await runInTransaction(async (tx) => {
        for (const aid of ids) {
          const old = await tx.queryOne<any>(`SELECT * FROM teacher_student_assignments WHERE id = ? AND school_id = ?`, [aid, schoolId]);
          if (!old) continue;
          await tx.execute(`UPDATE teacher_student_assignments SET status = 'transferred', updated_at = ? WHERE id = ?`, [now, aid]);
          await tx.execute(
            `INSERT INTO teacher_student_assignments (
              id, school_id, staff_id, user_id, student_id, allocation_id, education_level_code,
              academic_year_id, period_id, class_level_id, class_section_id, subject_id,
              learning_area_id, assignment_role, status, notes, assigned_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)
            ON CONFLICT (school_id, staff_id, student_id, academic_year_id, subject_id, learning_area_id) DO UPDATE SET
              status = 'active', notes = excluded.notes, updated_at = excluded.updated_at`,
            [
              `tsa_${crypto.randomUUID().slice(0, 10)}`,
              schoolId,
              targetStaff.id,
              targetUser?.id || '',
              old.student_id,
              old.education_level_code,
              old.academic_year_id,
              old.period_id,
              old.class_level_id,
              old.class_section_id || '',
              old.subject_id || '',
              old.learning_area_id || '',
              old.assignment_role,
              `Transferred from staff ${old.staff_id}`,
              req.auth!.user.email,
              now,
              now,
            ]
          );
          transferred++;
        }
      });

      res.json({ transferred, toTeacherName: targetStaff.full_name });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to transfer students.' });
    }
  });

  router.delete('/teachers/student-assignments/:id', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      await dbExecute(
        `UPDATE teacher_student_assignments SET status = 'removed', updated_at = ? WHERE id = ? AND school_id = ?`,
        [new Date().toISOString(), req.params.id, req.auth!.schoolId]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to remove assignment.' });
    }
  });

  router.get('/teachers/my-students', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const userId = req.auth!.user.id;
      const staffRow = await dbQueryOne<{ id: string }>(
        `SELECT id FROM staff WHERE school_id = ? AND (LOWER(email) = ? OR id = (SELECT linked_staff_id FROM users WHERE id = ? LIMIT 1)) LIMIT 1`,
        [schoolId, req.auth!.user.email.toLowerCase(), userId]
      ).catch(() => null);
      if (!staffRow) return res.json({ students: [], teacherLinked: false });

      const rows = await dbQueryAll<any>(
        `SELECT DISTINCT stu.*, tsa.education_level_code as assigned_level, tsa.assignment_role,
                cl.name as class_level_name, cs.name as section_name,
                sub.name as subject_name, nla.name as learning_area_name
         FROM teacher_student_assignments tsa
         JOIN students stu ON stu.id = tsa.student_id
         LEFT JOIN class_levels cl ON cl.id = stu.current_class_level_id
         LEFT JOIN class_sections cs ON cs.id = stu.current_section_id
         LEFT JOIN subjects sub ON sub.id = tsa.subject_id
         LEFT JOIN nursery_learning_areas nla ON nla.id = tsa.learning_area_id
         WHERE tsa.school_id = ? AND tsa.staff_id = ? AND tsa.status = 'active'
         ORDER BY cl.sort_order ASC, stu.last_name ASC`,
        [schoolId, staffRow.id]
      );

      const allowMedical = canRoleViewMedical(req.auth!.user.role, req.auth!.user.dutyPostCode);
      res.json({
        teacherLinked: true,
        staffId: staffRow.id,
        students: rows.map((r) => maskStudentMedicalFields(r, allowMedical)),
        canViewMedical: allowMedical,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load assigned students.' });
    }
  });

  // =========================================================================
  // 4. MARKS PROGRESS, REVIEW & APPROVAL QUEUE
  // =========================================================================

  router.get('/teachers/marks-review', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const allocs = await dbQueryAll<any>(
        `SELECT ta.*, st.full_name as teacher_name, st.employee_code as teacher_code,
                cl.name as class_level_name, cs.name as section_name,
                sub.name as subject_name, nla.name as learning_area_name,
                ay.name as academic_year_name, ap.name as period_name
         FROM teacher_allocations ta
         LEFT JOIN staff st ON st.id = ta.staff_id
         LEFT JOIN class_levels cl ON cl.id = ta.class_level_id
         LEFT JOIN class_sections cs ON cs.id = ta.class_section_id
         LEFT JOIN subjects sub ON sub.id = ta.subject_id
         LEFT JOIN nursery_learning_areas nla ON nla.id = ta.learning_area_id
         LEFT JOIN academic_years ay ON ay.id = ta.academic_year_id
         LEFT JOIN academic_periods ap ON ap.id = ta.period_id
         WHERE ta.school_id = ? AND ta.status = 'active'`,
        [schoolId]
      ).catch(() => []);

      const submissions = await dbQueryAll<any>(
        `SELECT * FROM marks_review_submissions WHERE school_id = ? ORDER BY updated_at DESC`,
        [schoolId]
      ).catch(() => []);

      const rows = await Promise.all(
        allocs.map(async (a) => {
          const expRow = await dbQueryOne<{ c: number | string }>(
            `SELECT CAST(COUNT(DISTINCT student_id) AS INTEGER) as c
             FROM teacher_student_assignments
             WHERE school_id = ? AND staff_id = ? AND class_level_id = ? AND status = 'active'`,
            [schoolId, a.staff_id, a.class_level_id]
          ).catch(() => ({ c: 0 }));

          const rosterFallback = Number(expRow?.c || 0) === 0
            ? await dbQueryOne<{ c: number | string }>(
                `SELECT CAST(COUNT(*) AS INTEGER) as c FROM students WHERE school_id = ? AND current_class_level_id = ? AND COALESCE(status, 'active') = 'active'`,
                [schoolId, a.class_level_id]
              ).catch(() => ({ c: 0 }))
            : null;
          const expected = Number(expRow?.c || 0) || Number(rosterFallback?.c || 0);

          let graded = 0;
          if (a.education_level_code === 'nursery') {
            const gRow = await dbQueryOne<{ c: number | string }>(
              `SELECT CAST(COUNT(DISTINCT student_id) AS INTEGER) as c
               FROM nursery_assessments
               WHERE school_id = ? AND class_level_id = ? ${a.learning_area_id ? 'AND learning_area_id = ?' : ''}`,
              a.learning_area_id ? [schoolId, a.class_level_id, a.learning_area_id] : [schoolId, a.class_level_id]
            ).catch(() => ({ c: 0 }));
            graded = Number(gRow?.c || 0);
          } else if (a.education_level_code === 'primary') {
            const gRow = await dbQueryOne<{ c: number | string }>(
              `SELECT CAST(COUNT(DISTINCT student_id) AS INTEGER) as c
               FROM primary_assessments
               WHERE school_id = ? AND class_level_id = ? ${a.subject_id ? 'AND subject_id = ?' : ''}`,
              a.subject_id ? [schoolId, a.class_level_id, a.subject_id] : [schoolId, a.class_level_id]
            ).catch(() => ({ c: 0 }));
            graded = Number(gRow?.c || 0);
          } else {
            const gRow = await dbQueryOne<{ c: number | string }>(
              `SELECT CAST(COUNT(DISTINCT sr.student_id) AS INTEGER) as c
               FROM student_results sr
               JOIN students st ON st.id = sr.student_id
               WHERE sr.school_id = ? AND st.current_class_level_id = ? ${a.subject_id ? 'AND sr.subject_id = ?' : ''}`,
              a.subject_id ? [schoolId, a.class_level_id, a.subject_id] : [schoolId, a.class_level_id]
            ).catch(() => ({ c: 0 }));
            graded = Number(gRow?.c || 0);
          }

          const latestSub =
            submissions.find((s) => s.allocation_id === a.id) ||
            submissions.find(
              (s) =>
                s.staff_id === a.staff_id &&
                s.class_level_id === a.class_level_id &&
                s.education_level_code === a.education_level_code &&
                (s.period_id === a.period_id || s.period_id === 'ALL' || !a.period_id)
            ) ||
            null;
          const totalCells = Number(latestSub?.total_cells || 0);
          const filledCells = Number(latestSub?.filled_cells || 0);
          const missingSummary = safeJsonParse<any[]>(latestSub?.missing_summary_json, []);
          const forwardedToRoles = safeJsonParse<string[]>(latestSub?.forwarded_to_roles_json, [
            'vice_principal',
            'school_secretary',
            'principal',
            'exam_officer',
            'head_teacher',
          ]);

          return {
            allocationId: a.id,
            staffId: a.staff_id,
            teacherName: a.teacher_name,
            teacherCode: a.teacher_code,
            educationLevelCode: a.education_level_code,
            classLevelId: a.class_level_id,
            classLevelName: a.class_level_name,
            sectionName: a.section_name,
            subjectId: a.subject_id,
            subjectName: a.subject_name || a.learning_area_name || 'All Subjects / Areas',
            learningAreaId: a.learning_area_id,
            academicYearId: a.academic_year_id,
            academicYearName: a.academic_year_name,
            periodId: a.period_id,
            periodName: a.period_name || a.period_id,
            expectedStudents: expected,
            gradedStudents: graded,
            totalCells,
            filledCells,
            missingCount: Math.max(0, totalCells - filledCells),
            missingSummary,
            progressPct: totalCells > 0 ? computeMarksProgressPct(filledCells, totalCells) : computeMarksProgressPct(graded, expected),
            submissionId: latestSub?.id || null,
            submissionStatus: latestSub?.status || 'draft',
            forwardedToRoles,
            reportCardsGeneratedAt: latestSub?.report_cards_generated_at || null,
            reportCardsCount: Number(latestSub?.report_cards_count || 0),
            teacherNotes: latestSub?.teacher_notes || '',
            reviewerNotes: latestSub?.reviewer_notes || '',
            reviewedBy: latestSub?.reviewed_by || null,
            submittedAt: latestSub?.submitted_at || null,
          };
        })
      );

      // Also include any multi-subject class submissions not matched to a single allocation row
      const matchedSubIds = new Set(rows.map((r) => r.submissionId).filter(Boolean));
      const extraSubs = submissions.filter((s) => !matchedSubIds.has(s.id));
      for (const s of extraSubs) {
        const [stRow, clRow, ayRow, apRow] = await Promise.all([
          dbQueryOne<{ full_name: string; employee_code: string }>(`SELECT full_name, employee_code FROM staff WHERE id = ?`, [s.staff_id]).catch(() => null),
          dbQueryOne<{ name: string }>(`SELECT name FROM class_levels WHERE id = ?`, [s.class_level_id]).catch(() => null),
          dbQueryOne<{ name: string }>(`SELECT name FROM academic_years WHERE id = ?`, [s.academic_year_id]).catch(() => null),
          dbQueryOne<{ name: string }>(`SELECT name FROM academic_periods WHERE id = ?`, [s.period_id]).catch(() => null),
        ]);
        const totalCells = Number(s.total_cells || 0);
        const filledCells = Number(s.filled_cells || 0);
        rows.unshift({
          allocationId: s.allocation_id || '',
          staffId: s.staff_id,
          teacherName: stRow?.full_name || 'Assigned Teacher',
          teacherCode: stRow?.employee_code || '',
          educationLevelCode: s.education_level_code,
          classLevelId: s.class_level_id,
          classLevelName: clRow?.name || s.class_level_id,
          sectionName: '',
          subjectId: s.subject_id || '',
          subjectName: s.education_level_code === 'nursery' ? 'All Nursery Learning Areas' : 'All Class Subjects',
          learningAreaId: s.learning_area_id || '',
          academicYearId: s.academic_year_id,
          academicYearName: ayRow?.name || s.academic_year_id,
          periodId: s.period_id,
          periodName: apRow?.name || s.period_id,
          expectedStudents: Number(s.expected_students || 0),
          gradedStudents: Number(s.graded_students || 0),
          totalCells,
          filledCells,
          missingCount: Math.max(0, totalCells - filledCells),
          missingSummary: safeJsonParse<any[]>(s.missing_summary_json, []),
          progressPct: totalCells > 0 ? computeMarksProgressPct(filledCells, totalCells) : computeMarksProgressPct(Number(s.graded_students || 0), Number(s.expected_students || 0)),
          submissionId: s.id,
          submissionStatus: s.status || 'draft',
          forwardedToRoles: safeJsonParse<string[]>(s.forwarded_to_roles_json, [
            'vice_principal',
            'school_secretary',
            'principal',
            'exam_officer',
            'head_teacher',
          ]),
          reportCardsGeneratedAt: s.report_cards_generated_at || null,
          reportCardsCount: Number(s.report_cards_count || 0),
          teacherNotes: s.teacher_notes || '',
          reviewerNotes: s.reviewer_notes || '',
          reviewedBy: s.reviewed_by || null,
          submittedAt: s.submitted_at || null,
        });
      }

      res.json({ items: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load marks review progress.' });
    }
  });

  // =========================================================================
  // 4B. MULTI-SUBJECT MARKS ENTRY MATRIX (COMPLETENESS-GATED SUBMISSION)
  // =========================================================================

  const FORWARD_LEADERSHIP_ROLES = [
    'vice_principal',
    'school_secretary',
    'principal',
    'exam_officer',
    'head_teacher',
  ];

  async function resolveMarksSheetContext(params: {
    schoolId: string;
    level: string;
    classLevelId: string;
    academicYearId: string;
    periodId: string;
    staffId?: string;
    userRole: string;
    userDutyPost?: string;
  }) {
    const { schoolId, classLevelId, academicYearId, periodId } = params;
    const levelCode = normalizeLevelCode(params.level);

    // 1. Students: use assigned roster for a specific teacher if any exist, else active class roster
    let students: any[] = [];
    if (params.staffId) {
      students = await dbQueryAll<any>(
        `SELECT DISTINCT stu.id, stu.admission_number, stu.first_name, stu.last_name,
                stu.current_section_id, cs.name as section_name
         FROM teacher_student_assignments tsa
         JOIN students stu ON stu.id = tsa.student_id
         LEFT JOIN class_sections cs ON cs.id = stu.current_section_id
         WHERE tsa.school_id = ? AND tsa.staff_id = ? AND tsa.class_level_id = ?
           AND tsa.status = 'active' AND COALESCE(stu.status, 'active') = 'active'
         ORDER BY stu.last_name ASC, stu.first_name ASC`,
        [schoolId, params.staffId, classLevelId]
      ).catch(() => []);
    }
    if (students.length === 0) {
      students = await dbQueryAll<any>(
        `SELECT stu.id, stu.admission_number, stu.first_name, stu.last_name,
                stu.current_section_id, cs.name as section_name
         FROM students stu
         LEFT JOIN class_sections cs ON cs.id = stu.current_section_id
         WHERE stu.school_id = ? AND stu.current_class_level_id = ?
           AND COALESCE(stu.status, 'active') = 'active'
         ORDER BY stu.last_name ASC, stu.first_name ASC`,
        [schoolId, classLevelId]
      ).catch(() => []);
    }

    const formattedStudents = students.map((s) => ({
      id: s.id,
      admissionNumber: s.admission_number || '',
      firstName: s.first_name || '',
      lastName: s.last_name || '',
      fullName: `${s.last_name || ''} ${s.first_name || ''}`.trim() || s.admission_number || s.id,
      sectionId: s.current_section_id || '',
      sectionName: s.section_name || '',
    }));

    // 2. Columns: unified subject resolution across Nursery, Primary & Secondary
    let columns: Array<{ id: string; code: string; name: string; nameFr: string; coefficient: number; maxScore: number }> = [];
    let scales: any[] = [];

    const allocSubjects = await dbQueryAll<any>(
      `SELECT DISTINCT sub.id, sub.code, sub.name, sub.name_fr,
              COALESCE(csa.coefficient, sub.default_coefficient, 1) as coefficient
       FROM class_subject_allocations csa
       JOIN subjects sub ON sub.id = csa.subject_id
       WHERE csa.school_id = ? AND csa.class_level_id = ? AND csa.status = 'active'
         AND COALESCE(sub.is_archived, 0) = 0
       ORDER BY sub.name ASC`,
      [schoolId, classLevelId]
    ).catch(() => []);

    let subjectList = allocSubjects;
    if (subjectList.length === 0) {
      subjectList = await dbQueryAll<any>(
        `SELECT id, code, name, name_fr, COALESCE(default_coefficient, 1) as coefficient
         FROM subjects
         WHERE school_id = ? AND education_level_code = ? AND COALESCE(is_archived, 0) = 0
         ORDER BY subject_group ASC, name ASC`,
        [schoolId, levelCode]
      ).catch(() => []);
    }
    if (subjectList.length === 0 && levelCode === 'secondary') {
      subjectList = await dbQueryAll<any>(
        `SELECT id, code, name, name_fr, COALESCE(default_coefficient, 1) as coefficient
         FROM subjects
         WHERE school_id = ? AND COALESCE(is_archived, 0) = 0
           AND (education_level_code IS NULL OR education_level_code = '' OR education_level_code = 'secondary')
         ORDER BY name ASC`,
        [schoolId]
      ).catch(() => []);
    }
    if (subjectList.length === 0 && levelCode === 'nursery') {
      const areaRows = await dbQueryAll<any>(
        `SELECT * FROM nursery_learning_areas
         WHERE school_id IN (?, 'global') AND is_active = 1
         ORDER BY CASE WHEN school_id = ? THEN 0 ELSE 1 END, sort_order ASC, name ASC`,
        [schoolId, schoolId]
      ).catch(() => []);
      const areaMap = new Map<string, any>();
      for (const a of areaRows) if (!areaMap.has(a.code)) areaMap.set(a.code, a);
      subjectList = Array.from(areaMap.values())
        .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
        .map((a) => ({
          id: a.id,
          code: a.code,
          name: a.name,
          name_fr: a.name_fr || '',
          coefficient: 1,
        }));
    }

    columns = subjectList.map((s) => ({
      id: s.id,
      code: s.code || '',
      name: s.name,
      nameFr: s.name_fr || '',
      coefficient: Number(s.coefficient || 1),
      maxScore: 100,
    }));

    if (levelCode === 'nursery') {
      const scaleRows = await dbQueryAll<any>(
        `SELECT * FROM nursery_assessment_scales
         WHERE school_id IN (?, 'global') AND is_active = 1
         ORDER BY CASE WHEN school_id = ? THEN 0 ELSE 1 END, rank_order DESC`,
        [schoolId, schoolId]
      ).catch(() => []);
      const scaleMap = new Map<string, any>();
      for (const sc of scaleRows) if (!scaleMap.has(sc.code)) scaleMap.set(sc.code, sc);
      scales = Array.from(scaleMap.values()).sort((a, b) => Number(b.rank_order || 0) - Number(a.rank_order || 0));
    }

    // 3. Load existing cells from student_results FIRST for ALL levels (exact Secondary engine)
    const cells: Record<string, any> = {};
    const studentIdSet = new Set(formattedStudents.map((s) => s.id));
    const colIdSet = new Set(columns.map((c) => c.id));

    const unifiedRows = await dbQueryAll<any>(
      `SELECT sr.* FROM student_results sr
       JOIN students st ON st.id = sr.student_id
       WHERE sr.school_id = ? AND st.current_class_level_id = ?
         AND sr.academic_year_id = ? AND sr.period_id = ?`,
      [schoolId, classLevelId, academicYearId, periodId]
    ).catch(() => []);
    for (const r of unifiedRows) {
      if (!studentIdSet.has(r.student_id) || !colIdSet.has(r.subject_id)) continue;
      cells[`${r.student_id}::${r.subject_id}`] = {
        caScore: r.ca_score,
        examScore: r.exam_score,
        totalScore: r.total_score,
        gradeLetter: r.grade_letter,
        gpaPoint: r.gpa_point,
        comment: r.teacher_remarks || '',
        status: r.status || 'draft',
      };
    }

    // Preserve visibility of any legacy primary_assessments / nursery_assessments rows not yet in student_results
    if (levelCode === 'primary') {
      const legacyRows = await dbQueryAll<any>(
        `SELECT * FROM primary_assessments
         WHERE school_id = ? AND class_level_id = ? AND academic_year_id = ? AND period_id = ?`,
        [schoolId, classLevelId, academicYearId, periodId]
      ).catch(() => []);
      for (const r of legacyRows) {
        if (!studentIdSet.has(r.student_id) || !colIdSet.has(r.subject_id)) continue;
        const key = `${r.student_id}::${r.subject_id}`;
        if (cells[key] && !cells[key]._legacy) continue;
        const existing = cells[key] || { caScore: '', examScore: '', maxScore: 100, status: r.status || 'draft', comment: '', _legacy: true };
        const scaleFactor = Number(r.max_score || 20) > 0 ? 100 / Number(r.max_score || 20) : 5;
        if (r.assessment_type === 'ca') {
          existing.caScore = Math.round(Number(r.score || 0) * Math.min(40 / Number(r.max_score || 20), scaleFactor * 0.4) * 10) / 10;
        } else {
          existing.examScore = Math.round(Number(r.score || 0) * Math.min(60 / Number(r.max_score || 20), scaleFactor * 0.6) * 10) / 10;
        }
        if (r.teacher_remarks) existing.comment = r.teacher_remarks;
        if (r.status) existing.status = r.status;
        cells[key] = existing;
      }
    } else if (levelCode === 'nursery') {
      const legacyRows = await dbQueryAll<any>(
        `SELECT * FROM nursery_assessments
         WHERE school_id = ? AND class_level_id = ? AND academic_year_id = ? AND period_id = ?`,
        [schoolId, classLevelId, academicYearId, periodId]
      ).catch(() => []);
      for (const r of legacyRows) {
        if (!studentIdSet.has(r.student_id) || !colIdSet.has(r.learning_area_id)) continue;
        const key = `${r.student_id}::${r.learning_area_id}`;
        if (cells[key]) continue;
        cells[key] = {
          scaleCode: r.scale_code || '',
          scaleLabel: r.scale_label || '',
          comment: r.teacher_comment || '',
          status: r.status || 'draft',
          _legacy: true,
        };
      }
    }

    const isCellFilled = (studentId: string, colId: string): boolean => {
      const c = cells[`${studentId}::${colId}`];
      if (!c) return false;
      const hasExam = c.examScore !== '' && c.examScore !== null && c.examScore !== undefined && Number.isFinite(Number(c.examScore));
      const hasCa = c.caScore !== '' && c.caScore !== null && c.caScore !== undefined && Number.isFinite(Number(c.caScore));
      const hasTotal = c.totalScore !== '' && c.totalScore !== null && c.totalScore !== undefined && Number.isFinite(Number(c.totalScore));
      if (hasExam || hasCa || hasTotal) return true;
      return Boolean(String(c.scaleCode || '').trim());
    };

    const completeness = evaluateMultiSubjectMarksCompleteness({
      students: formattedStudents.map((s) => ({ id: s.id, fullName: s.fullName })),
      columns: columns.map((c) => ({ id: c.id, name: c.name })),
      isCellFilled,
    });

    const submission = await dbQueryOne<any>(
      `SELECT * FROM marks_review_submissions
       WHERE school_id = ? AND education_level_code = ? AND class_level_id = ?
         AND academic_year_id = ? AND period_id = ?
       ORDER BY updated_at DESC LIMIT 1`,
      [schoolId, levelCode, classLevelId, academicYearId, periodId]
    ).catch(() => null);

    return {
      levelCode,
      students: formattedStudents,
      columns,
      scales,
      cells,
      completeness,
      submission: submission
        ? {
            id: submission.id,
            status: submission.status,
            staffId: submission.staff_id,
            totalCells: Number(submission.total_cells || 0),
            filledCells: Number(submission.filled_cells || 0),
            forwardedToRoles: safeJsonParse<string[]>(submission.forwarded_to_roles_json, FORWARD_LEADERSHIP_ROLES),
            teacherNotes: submission.teacher_notes || '',
            reviewerNotes: submission.reviewer_notes || '',
            reviewedBy: submission.reviewed_by || null,
            submittedAt: submission.submitted_at || null,
            reportCardsGeneratedAt: submission.report_cards_generated_at || null,
            reportCardsCount: Number(submission.report_cards_count || 0),
          }
        : null,
    };
  }

  router.get('/teachers/marks-sheet', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const level = String(req.query.level || 'secondary');
      const classLevelId = String(req.query.classLevelId || '').trim();
      const academicYearId = String(req.query.academicYearId || '').trim();
      const periodId = String(req.query.periodId || '').trim();
      if (!classLevelId || !academicYearId || !periodId) {
        return res.status(400).json({ error: 'classLevelId, academicYearId, and periodId are required.' });
      }

      let staffId = String(req.query.staffId || '').trim();
      if (!staffId) {
        const staffRow = await dbQueryOne<{ id: string }>(
          `SELECT id FROM staff WHERE school_id = ? AND (LOWER(email) = ? OR id = (SELECT linked_staff_id FROM users WHERE id = ? LIMIT 1)) LIMIT 1`,
          [schoolId, req.auth!.user.email.toLowerCase(), req.auth!.user.id]
        ).catch(() => null);
        staffId = staffRow?.id || '';
      }

      const sheet = await resolveMarksSheetContext({
        schoolId,
        level,
        classLevelId,
        academicYearId,
        periodId,
        staffId: staffId || undefined,
        userRole: req.auth!.user.role,
        userDutyPost: req.auth!.user.dutyPostCode,
      });

      res.json(sheet);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load multi-subject marks sheet.' });
    }
  });

  router.post('/teachers/marks-sheet/save', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const b = req.body || {};
      const levelCode = normalizeLevelCode(b.level || 'secondary');
      const classLevelId = String(b.classLevelId || '').trim();
      const academicYearId = String(b.academicYearId || '').trim();
      const periodId = String(b.periodId || '').trim();
      const entries = Array.isArray(b.entries) ? b.entries : [];

      if (!classLevelId || !academicYearId || !periodId) {
        return res.status(400).json({ error: 'classLevelId, academicYearId, and periodId are required.' });
      }
      if (!entries.length) {
        return res.status(400).json({ error: 'No mark entries provided to save.' });
      }

      const now = new Date().toISOString();
      const recordedBy = req.auth!.user.email;
      let savedCount = 0;

      const scaleLabelMap = new Map<string, string>();
      if (levelCode === 'nursery') {
        const scaleRows = await dbQueryAll<any>(
          `SELECT code, label FROM nursery_assessment_scales WHERE school_id IN (?, 'global') AND is_active = 1
           ORDER BY CASE WHEN school_id = ? THEN 0 ELSE 1 END`,
          [schoolId, schoolId]
        ).catch(() => []);
        for (const sc of scaleRows) {
          if (!scaleLabelMap.has(sc.code)) scaleLabelMap.set(sc.code, sc.label);
        }
      }

      await runInTransaction(async (tx) => {
        for (const item of entries) {
          const studentId = String(item.studentId || '').trim();
          const columnId = String(item.columnId || '').trim();
          if (!studentId || !columnId) continue;

          const stu = await tx.queryOne<{ current_section_id: string }>(
            `SELECT current_section_id FROM students WHERE id = ? AND school_id = ?`,
            [studentId, schoolId]
          );
          if (!stu) continue;
          const sectionId = String(stu.current_section_id || 'sec_default');

          // Ensure Nursery learning-area columns also have a mirrored subjects record so all joins succeed cleanly
          if (levelCode === 'nursery' && columnId.startsWith('nla_')) {
            const subExists = await tx.queryOne<{ id: string }>(
              `SELECT id FROM subjects WHERE id = ? AND school_id = ?`,
              [columnId, schoolId]
            );
            if (!subExists) {
              const area = await tx.queryOne<any>(
                `SELECT * FROM nursery_learning_areas WHERE id = ?`,
                [columnId]
              );
              if (area) {
                await tx.execute(
                  `INSERT INTO subjects (
                    id, school_id, code, name, name_fr, description, department, category, subject_group,
                    is_compulsory, is_exam_subject, default_coefficient, pass_mark_percentage,
                    weekly_hours, education_level_code, language, theory_practical_type, is_archived, status
                  ) VALUES (?, ?, ?, ?, ?, ?, 'Nursery', 'core', 'Development', 1, 1, 1, 50, ?, 'nursery', 'bilingual', 'theory', 0, 'active')
                  ON CONFLICT (id) DO NOTHING`,
                  [
                    columnId,
                    schoolId,
                    String(area.code || 'NUR').toUpperCase().slice(0, 16),
                    String(area.name || columnId),
                    String(area.name_fr || ''),
                    String(area.description || ''),
                    Number(area.weekly_hours || 2),
                  ]
                );
              }
            }
          }

          // Save numeric CA + Exam + Total + Coefficient + Grade + GPA directly into student_results for ALL levels
          const hasCa = item.caScore !== '' && item.caScore !== null && item.caScore !== undefined;
          const hasExam = item.examScore !== '' && item.examScore !== null && item.examScore !== undefined;
          if (hasCa || hasExam) {
            const caScore = hasCa ? Number(item.caScore) : 0;
            const examScore = hasExam ? Number(item.examScore) : 0;
            if (!Number.isFinite(caScore) || caScore < 0 || caScore > 40) {
              throw Object.assign(new Error('CA score must be between 0 and 40.'), { status: 400 });
            }
            if (!Number.isFinite(examScore) || examScore < 0 || examScore > 100) {
              throw Object.assign(new Error('Exam score must be between 0 and 100.'), { status: 400 });
            }
            const totalScore = Math.round(Math.min(100, caScore + examScore) * 100) / 100;
            const { gradeLetter, gpaPoint, competencyRemark } = computeSecondaryLetterAndGpa(totalScore);
            const coefficient = Math.max(1, Number(item.coefficient || 1));
            const comment = String(item.comment || '').trim();

            await tx.execute(
              `INSERT INTO student_results (
                id, school_id, student_id, subject_id, class_section_id, academic_year_id, period_id,
                ca_score, exam_score, total_score, max_score, coefficient,
                grade_letter, gpa_point, competency_remark, teacher_remarks, status, submitted_by, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 100, ?, ?, ?, ?, ?, 'draft', ?, ?)
              ON CONFLICT (school_id, student_id, subject_id, academic_year_id, period_id) DO UPDATE SET
                ca_score = excluded.ca_score,
                exam_score = excluded.exam_score,
                total_score = excluded.total_score,
                coefficient = excluded.coefficient,
                grade_letter = excluded.grade_letter,
                gpa_point = excluded.gpa_point,
                competency_remark = excluded.competency_remark,
                teacher_remarks = excluded.teacher_remarks,
                status = CASE WHEN student_results.status = 'approved' THEN 'approved' ELSE 'draft' END,
                submitted_by = excluded.submitted_by,
                updated_at = excluded.updated_at`,
              [
                `sr_${crypto.randomUUID().slice(0, 10)}`,
                schoolId,
                studentId,
                columnId,
                sectionId,
                academicYearId,
                periodId,
                caScore,
                examScore,
                totalScore,
                coefficient,
                gradeLetter,
                gpaPoint,
                competencyRemark,
                comment,
                recordedBy,
                now,
              ]
            );
            savedCount++;
            continue;
          }

          // Optional backward-compatible qualitative save if a Nursery qualitative indicator was explicitly sent
          if (levelCode === 'nursery' && String(item.scaleCode || '').trim()) {
            const scaleCode = String(item.scaleCode).trim();
            const scaleLabel = scaleLabelMap.get(scaleCode) || String(item.scaleLabel || scaleCode).trim();
            const comment = String(item.comment || '').trim();
            await tx.execute(
              `INSERT INTO nursery_assessments (
                id, school_id, student_id, class_level_id, class_section_id,
                academic_year_id, period_id, learning_area_id, scale_code, scale_label,
                teacher_comment, status, recorded_by, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)
              ON CONFLICT (school_id, student_id, learning_area_id, academic_year_id, period_id) DO UPDATE SET
                scale_code = excluded.scale_code,
                scale_label = excluded.scale_label,
                teacher_comment = excluded.teacher_comment,
                status = CASE WHEN nursery_assessments.status = 'approved' THEN 'approved' ELSE 'draft' END,
                recorded_by = excluded.recorded_by,
                updated_at = excluded.updated_at`,
              [
                `na_${crypto.randomUUID().slice(0, 10)}`,
                schoolId,
                studentId,
                classLevelId,
                stu.current_section_id || '',
                academicYearId,
                periodId,
                columnId,
                scaleCode,
                scaleLabel,
                comment,
                recordedBy,
                now,
              ]
            );
            savedCount++;
          }
        }
      });

      const refreshed = await resolveMarksSheetContext({
        schoolId,
        level: levelCode,
        classLevelId,
        academicYearId,
        periodId,
        userRole: req.auth!.user.role,
        userDutyPost: req.auth!.user.dutyPostCode,
      });

      res.json({
        ok: true,
        savedCount,
        completeness: refreshed.completeness,
        cells: refreshed.cells,
      });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Failed to save marks sheet.' });
    }
  });

  router.post('/teachers/marks-sheet/submit', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const b = req.body || {};
      const levelCode = normalizeLevelCode(b.level || 'secondary');
      const classLevelId = String(b.classLevelId || '').trim();
      const academicYearId = String(b.academicYearId || '').trim();
      const periodId = String(b.periodId || '').trim();
      const teacherNotes = String(b.teacherNotes || '').trim();

      if (!classLevelId || !academicYearId || !periodId) {
        return res.status(400).json({ error: 'classLevelId, academicYearId, and periodId are required.' });
      }

      const sheet = await resolveMarksSheetContext({
        schoolId,
        level: levelCode,
        classLevelId,
        academicYearId,
        periodId,
        userRole: req.auth!.user.role,
        userDutyPost: req.auth!.user.dutyPostCode,
      });

      if (sheet.students.length === 0) {
        return res.status(400).json({
          error: 'No active registered students found in this class. Enroll students before submitting marks.',
          code: 'NO_STUDENTS',
        });
      }
      if (sheet.columns.length === 0) {
        return res.status(400).json({
          error: 'No offered subjects or learning areas configured for this class. Configure subjects first.',
          code: 'NO_SUBJECTS',
        });
      }
      if (!sheet.completeness.isComplete) {
        return res.status(400).json({
          error: `Incomplete marks sheet: ${sheet.completeness.filledCells}/${sheet.completeness.totalCells} entries filled (${sheet.completeness.missingCount} missing). You must fill ALL offered subjects for EVERY student before submitting to the Vice Principal & Secretary.`,
          code: 'INCOMPLETE_MARKS_SHEET',
          completeness: sheet.completeness,
        });
      }

      const staffRow = await dbQueryOne<{ id: string }>(
        `SELECT id FROM staff WHERE school_id = ? AND (LOWER(email) = ? OR id = (SELECT linked_staff_id FROM users WHERE id = ? LIMIT 1)) LIMIT 1`,
        [schoolId, req.auth!.user.email.toLowerCase(), req.auth!.user.id]
      ).catch(() => null);
      const staffId = String(b.staffId || staffRow?.id || req.auth!.user.id);
      const now = new Date().toISOString();

      const existingSub = await dbQueryOne<{ id: string }>(
        `SELECT id FROM marks_review_submissions
         WHERE school_id = ? AND education_level_code = ? AND class_level_id = ?
           AND academic_year_id = ? AND period_id = ?
         ORDER BY updated_at DESC LIMIT 1`,
        [schoolId, levelCode, classLevelId, academicYearId, periodId]
      ).catch(() => null);

      const submissionId = existingSub?.id || `mrs_${crypto.randomUUID().slice(0, 10)}`;

      await runInTransaction(async (tx) => {
        await tx.execute(
          `UPDATE student_results SET status = 'submitted', updated_at = ?
           WHERE school_id = ? AND academic_year_id = ? AND period_id = ? AND status = 'draft'
             AND student_id IN (SELECT id FROM students WHERE school_id = ? AND current_class_level_id = ?)`,
          [now, schoolId, academicYearId, periodId, schoolId, classLevelId]
        );
        if (levelCode === 'nursery') {
          await tx.execute(
            `UPDATE nursery_assessments SET status = 'submitted', updated_at = ?
             WHERE school_id = ? AND class_level_id = ? AND academic_year_id = ? AND period_id = ? AND status = 'draft'`,
            [now, schoolId, classLevelId, academicYearId, periodId]
          );
        } else if (levelCode === 'primary') {
          await tx.execute(
            `UPDATE primary_assessments SET status = 'submitted', updated_at = ?
             WHERE school_id = ? AND class_level_id = ? AND academic_year_id = ? AND period_id = ? AND status = 'draft'`,
            [now, schoolId, classLevelId, academicYearId, periodId]
          );
        }

        if (existingSub) {
          await tx.execute(
            `UPDATE marks_review_submissions SET
              staff_id = ?, expected_students = ?, graded_students = ?,
              total_cells = ?, filled_cells = ?, missing_summary_json = '[]',
              forwarded_to_roles_json = ?, status = 'submitted',
              teacher_notes = ?, submitted_at = ?, updated_at = ?
             WHERE id = ? AND school_id = ?`,
            [
              staffId,
              sheet.students.length,
              sheet.students.length,
              sheet.completeness.totalCells,
              sheet.completeness.filledCells,
              JSON.stringify(FORWARD_LEADERSHIP_ROLES),
              teacherNotes,
              now,
              now,
              submissionId,
              schoolId,
            ]
          );
        } else {
          await tx.execute(
            `INSERT INTO marks_review_submissions (
              id, school_id, allocation_id, staff_id, education_level_code, academic_year_id,
              period_id, class_level_id, class_section_id, subject_id, learning_area_id,
              expected_students, graded_students, total_cells, filled_cells, missing_summary_json,
              forwarded_to_roles_json, status, teacher_notes, submitted_at, created_at, updated_at
            ) VALUES (?, ?, '', ?, ?, ?, ?, ?, '', '', '', ?, ?, ?, ?, '[]', ?, 'submitted', ?, ?, ?, ?)`,
            [
              submissionId,
              schoolId,
              staffId,
              levelCode,
              academicYearId,
              periodId,
              classLevelId,
              sheet.students.length,
              sheet.students.length,
              sheet.completeness.totalCells,
              sheet.completeness.filledCells,
              JSON.stringify(FORWARD_LEADERSHIP_ROLES),
              teacherNotes,
              now,
              now,
              now,
            ]
          );
        }
      });

      await writeAuditLog({
        schoolId,
        action: 'MARKS_SHEET_SUBMITTED_TO_LEADERSHIP',
        entityType: 'marks_review_submission',
        entityId: submissionId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        details: `Submitted 100% complete ${levelCode} marks sheet (${sheet.completeness.filledCells}/${sheet.completeness.totalCells} entries) for class ${classLevelId} to VP, Secretary, Principal, Exam Officer & Head Teacher.`,
      }).catch(() => {});

      res.status(201).json({
        ok: true,
        submissionId,
        status: 'submitted',
        forwardedToRoles: FORWARD_LEADERSHIP_ROLES,
        completeness: sheet.completeness,
        message: 'Complete marks sheet submitted to Vice Principal, School Secretary, Principal, Head Teacher, and Exam Officer for approval and report card generation.',
      });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Failed to submit complete marks sheet.' });
    }
  });

  router.post('/teachers/marks-review/submit', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const b = req.body || {};
      if (!b.allocationId) return res.status(400).json({ error: 'allocationId is required.' });
      const alloc = await dbQueryOne<any>(`SELECT * FROM teacher_allocations WHERE id = ? AND school_id = ?`, [b.allocationId, schoolId]);
      if (!alloc) return res.status(404).json({ error: 'Teacher allocation not found.' });

      const now = new Date().toISOString();
      const id = `mrs_${crypto.randomUUID().slice(0, 10)}`;
      await dbExecute(
        `INSERT INTO marks_review_submissions (
          id, school_id, allocation_id, staff_id, education_level_code, academic_year_id,
          period_id, class_level_id, class_section_id, subject_id, learning_area_id,
          expected_students, graded_students, forwarded_to_roles_json, status, teacher_notes, submitted_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?)`,
        [
          id,
          schoolId,
          alloc.id,
          alloc.staff_id,
          alloc.education_level_code,
          alloc.academic_year_id,
          alloc.period_id || 'ALL',
          alloc.class_level_id,
          alloc.class_section_id || '',
          alloc.subject_id || '',
          alloc.learning_area_id || '',
          Number(b.expectedStudents ?? 0),
          Number(b.gradedStudents ?? 0),
          JSON.stringify(FORWARD_LEADERSHIP_ROLES),
          String(b.teacherNotes || '').trim(),
          now,
          now,
          now,
        ]
      );
      res.status(201).json({ id, status: 'submitted', forwardedToRoles: FORWARD_LEADERSHIP_ROLES });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to submit marks for review.' });
    }
  });

  router.post('/teachers/marks-review/:id/decide', ...authGuard, requireReviewer, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const decision = ['approved', 'returned', 'rejected'].includes(String(req.body?.status))
        ? String(req.body.status)
        : 'approved';
      const now = new Date().toISOString();
      const sub = await dbQueryOne<any>(`SELECT * FROM marks_review_submissions WHERE id = ? AND school_id = ?`, [req.params.id, schoolId]);
      if (!sub) return res.status(404).json({ error: 'Submission not found.' });

      await runInTransaction(async (tx) => {
        await tx.execute(
          `UPDATE marks_review_submissions SET status = ?, reviewer_notes = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ? AND school_id = ?`,
          [decision, String(req.body?.reviewerNotes || '').trim(), req.auth!.user.email, now, now, req.params.id, schoolId]
        );
        const rowStatus = decision === 'approved' ? 'approved' : 'draft';
        if (sub.education_level_code === 'nursery') {
          await tx.execute(
            `UPDATE nursery_assessments SET status = ?, approved_by = ?, approved_at = ?, updated_at = ?
             WHERE school_id = ? AND class_level_id = ? AND academic_year_id = ? AND period_id = ?`,
            [rowStatus, decision === 'approved' ? req.auth!.user.email : null, decision === 'approved' ? now : null, now, schoolId, sub.class_level_id, sub.academic_year_id, sub.period_id]
          );
        } else if (sub.education_level_code === 'primary') {
          await tx.execute(
            `UPDATE primary_assessments SET status = ?, approved_by = ?, updated_at = ?
             WHERE school_id = ? AND class_level_id = ? AND academic_year_id = ? AND period_id = ?`,
            [rowStatus, decision === 'approved' ? req.auth!.user.email : null, now, schoolId, sub.class_level_id, sub.academic_year_id, sub.period_id]
          );
        } else {
          await tx.execute(
            `UPDATE student_results SET status = ?, approved_by = ?, updated_at = ?
             WHERE school_id = ? AND academic_year_id = ? AND period_id = ?
               AND student_id IN (SELECT id FROM students WHERE school_id = ? AND current_class_level_id = ?)`,
            [rowStatus, decision === 'approved' ? req.auth!.user.email : null, now, schoolId, sub.academic_year_id, sub.period_id, schoolId, sub.class_level_id]
          );
        }
      });

      await writeAuditLog({
        schoolId,
        action: `MARKS_SUBMISSION_${decision.toUpperCase()}`,
        entityType: 'marks_review_submission',
        entityId: req.params.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        details: `Set marks submission ${req.params.id} to '${decision}'.`,
      }).catch(() => {});
      res.json({ ok: true, status: decision });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to finalize marks review.' });
    }
  });

  // =========================================================================
  // 5. UNIFIED DIGITAL REPORT CARDS HUB & BATCH GENERATION
  // =========================================================================

  router.post('/teachers/report-cards/generate-batch', ...authGuard, requireReviewer, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const submissionId = String(req.body?.submissionId || '').trim();
      if (!submissionId) {
        return res.status(400).json({ error: 'submissionId is required to generate class report cards.' });
      }
      const sub = await dbQueryOne<any>(
        `SELECT * FROM marks_review_submissions WHERE id = ? AND school_id = ?`,
        [submissionId, schoolId]
      );
      if (!sub) return res.status(404).json({ error: 'Marks submission not found.' });
      if (sub.status !== 'approved') {
        return res.status(400).json({
          error: `Only approved marks submissions can generate official report cards (current status: '${sub.status}').`,
          code: 'SUBMISSION_NOT_APPROVED',
        });
      }

      const levelCode = normalizeLevelCode(sub.education_level_code);
      const classLevel = await dbQueryOne<any>(`SELECT * FROM class_levels WHERE id = ? AND school_id = ?`, [sub.class_level_id, schoolId]).catch(() => null);
      const students = await dbQueryAll<any>(
        `SELECT stu.*, cs.name as section_name,
                es.name as education_system_name, es.language as system_language,
                ap.name as programme_name, asec.name as academic_section_name,
                tr.name as trade_name
         FROM students stu
         LEFT JOIN class_sections cs ON cs.id = stu.current_section_id
         LEFT JOIN education_systems es ON es.id = stu.education_system_id
         LEFT JOIN academic_programmes ap ON ap.id = stu.programme_id
         LEFT JOIN academic_sections asec ON asec.id = stu.section_id
         LEFT JOIN technical_trades tr ON tr.id = stu.trade_id
         WHERE stu.school_id = ? AND stu.current_class_level_id = ? AND COALESCE(stu.status, 'active') = 'active'
         ORDER BY stu.last_name ASC, stu.first_name ASC`,
        [schoolId, sub.class_level_id]
      );
      if (!students.length) {
        return res.status(400).json({ error: 'No active students found in this class.' });
      }

      const [school, tpl, categories, comments, criteria, assets, programmeCards, currencyPolicy] = await Promise.all([
        dbQueryOne<any>(`SELECT * FROM schools WHERE id = ?`, [schoolId]).catch(() => null),
        dbQueryOne<any>(`SELECT * FROM report_card_templates WHERE school_id = ? AND is_active = 1 ORDER BY version DESC LIMIT 1`, [schoolId]).catch(() => null),
        dbQueryAll<any>(`SELECT * FROM teacher_comment_categories WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM teacher_comments WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM report_card_conduct_criteria WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM school_report_assets WHERE school_id = ? AND is_active = 1 ORDER BY updated_at DESC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM report_card_programme_cards WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [schoolId]).catch(() => []),
        getSchoolCurrencyPolicy(schoolId).catch(() => ({})),
      ]);
      const pickAsset = (type: string) => assets.find((a) => a.asset_type === type)?.asset_url || '';
      const assetsSnapshot = {
        logo: pickAsset('logo') || school?.logo_url || '',
        ministryEmblem: pickAsset('ministry_emblem'),
        schoolStamp: pickAsset('school_stamp'),
        campusPhoto: pickAsset('campus_photo'),
        labPhoto: pickAsset('lab_photo'),
        programmeCards,
      };
      const resolvedLang = school?.report_card_language_mode || tpl?.language_mode || 'bilingual';
      const now = new Date().toISOString();
      const approverName = req.auth!.user.displayName || req.auth!.user.email;
      const generated: any[] = [];

      // Compute full Secondary-grade results for EVERY student in Nursery, Primary & Secondary
      const computedRows: Array<{
        stu: any;
        resultsSnapshot: any[];
        weightedAvg: number;
        scaleMax: number;
        gradingScale: any;
        attSummary: any;
        designVariant: string;
        designPreset: any;
        isLegacyQual: boolean;
      }> = [];

      for (const stu of students) {
        const gradingScale = await getSchoolActiveGradingScale(schoolId, null, stu.education_system_id).catch(() => null);
        const scaleMax = gradingScale?.maxMark || Number(tpl?.max_mark_scale || 20);
        const designVariant = resolveReportCardDesignVariant({
          educationLevelCode: levelCode,
          tradeName: stu.trade_name,
          programmeName: stu.programme_name,
          academicSectionName: stu.academic_section_name,
          sectionName: stu.section_name,
          classLevelName: classLevel?.name,
          educationSystemName: stu.education_system_name,
        });
        const designPreset = getReportCardDesignPreset(designVariant);

        const srRows = await dbQueryAll<any>(
          `SELECT sr.*, COALESCE(sub.name, nla.name, sr.subject_id) as subject_name,
                  COALESCE(sub.name_fr, nla.name_fr, '') as subject_name_fr,
                  COALESCE(sub.code, nla.code, '') as subject_code
           FROM student_results sr
           LEFT JOIN subjects sub ON sub.id = sr.subject_id
           LEFT JOIN nursery_learning_areas nla ON nla.id = sr.subject_id
           WHERE sr.school_id = ? AND sr.student_id = ? AND sr.academic_year_id = ? AND sr.period_id = ?
           ORDER BY subject_name ASC`,
          [schoolId, stu.id, sub.academic_year_id, sub.period_id]
        ).catch(() => []);

        let totalWeighted = 0;
        let totalCoeff = 0;
        let resultsSnapshot: any[] = [];
        let isLegacyQual = false;

        if (srRows.length > 0) {
          resultsSnapshot = srRows.map((m) => {
            const coeff = Math.max(1, Number(m.coefficient || 1));
            const rawMax = Number(m.max_score || 100);
            const total = Number(m.total_score || 0);
            const evaluated = evaluateMarkAgainstScale(total, rawMax, gradingScale);
            totalWeighted += evaluated.normalizedMark * coeff;
            totalCoeff += coeff;
            return {
              subjectCode: m.subject_code || 'SUB',
              subjectName: resolvedLang === 'fr' ? (m.subject_name_fr || m.subject_name || m.subject_id) : (m.subject_name || m.subject_id),
              subjectNameFr: m.subject_name_fr || '',
              coefficient: coeff,
              maxScore: rawMax,
              caScore: Number(m.ca_score || 0),
              examScore: Number(m.exam_score || 0),
              theoryScore: m.theory_score ?? null,
              practicalScore: m.practical_score ?? null,
              workshopScore: m.workshop_score ?? null,
              totalScore: total,
              normalizedMark: evaluated.normalizedMark,
              percentage: evaluated.percentage,
              gradeLetter: m.manual_grade_override ? m.grade_letter : evaluated.gradeLetter,
              competencyRemark: m.competency_remark || evaluated.competencyCode,
              remarks: m.teacher_remarks || (resolvedLang === 'fr' ? evaluated.frRemark : evaluated.enRemark),
            };
          });
        } else if (levelCode === 'primary') {
          const paRows = await dbQueryAll<any>(
            `SELECT pa.*, sub.code as subject_code, sub.name as subject_name, sub.name_fr as subject_name_fr, sub.default_coefficient as coeff
             FROM primary_assessments pa
             LEFT JOIN subjects sub ON sub.id = pa.subject_id
             WHERE pa.school_id = ? AND pa.student_id = ? AND pa.academic_year_id = ? AND pa.period_id = ?`,
            [schoolId, stu.id, sub.academic_year_id, sub.period_id]
          ).catch(() => []);
          const bySub = new Map<string, any[]>();
          for (const r of paRows) {
            const arr = bySub.get(r.subject_id) || [];
            arr.push(r);
            bySub.set(r.subject_id, arr);
          }
          resultsSnapshot = Array.from(bySub.entries()).map(([sid, sItems]) => {
            const coeff = Math.max(1, Number(sItems[0]?.coeff || 1));
            const calc = computePrimarySubjectWeightedScore(
              sItems.map((x) => ({ assessmentType: x.assessment_type, score: Number(x.score), maxScore: Number(x.max_score || 20), weightPct: Number(x.weight_pct || 10) })),
              DEFAULT_PRIMARY_WEIGHTS,
              20
            );
            const evaluated = evaluateMarkAgainstScale(calc.weightedScore, 20, gradingScale);
            totalWeighted += evaluated.normalizedMark * coeff;
            totalCoeff += coeff;
            return {
              subjectCode: sItems[0]?.subject_code || 'PRI',
              subjectName: resolvedLang === 'fr' ? (sItems[0]?.subject_name_fr || sItems[0]?.subject_name || sid) : (sItems[0]?.subject_name || sid),
              subjectNameFr: sItems[0]?.subject_name_fr || '',
              coefficient: coeff,
              maxScore: 20,
              caScore: calc.caAverage,
              examScore: calc.examAverage,
              totalScore: calc.weightedScore,
              normalizedMark: evaluated.normalizedMark,
              percentage: evaluated.percentage,
              gradeLetter: evaluated.gradeLetter,
              competencyRemark: evaluated.competencyCode,
              remarks: resolvedLang === 'fr' ? evaluated.frRemark : evaluated.enRemark,
            };
          });
        } else if (levelCode === 'nursery') {
          const naRows = await dbQueryAll<any>(
            `SELECT na.*, nla.name as area_name, nla.name_fr as area_name_fr, nla.code as area_code
             FROM nursery_assessments na
             LEFT JOIN nursery_learning_areas nla ON nla.id = na.learning_area_id
             WHERE na.school_id = ? AND na.student_id = ? AND na.academic_year_id = ? AND na.period_id = ?`,
            [schoolId, stu.id, sub.academic_year_id, sub.period_id]
          ).catch(() => []);
          isLegacyQual = naRows.length > 0;
          resultsSnapshot = naRows.map((m) => ({
            subjectCode: m.area_code || 'DEV',
            subjectName: resolvedLang === 'fr' ? (m.area_name_fr || m.area_name || m.learning_area_id) : (m.area_name || m.learning_area_id),
            subjectNameFr: m.area_name_fr || '',
            coefficient: 1,
            maxScore: 100,
            caScore: null,
            examScore: null,
            totalScore: null,
            normalizedMark: null,
            percentage: null,
            gradeLetter: m.scale_code || 'DV',
            competencyRemark: m.scale_label || m.scale_code || 'Developing',
            remarks: m.teacher_comment || '',
            isQualitative: true,
            scaleCode: m.scale_code || 'DV',
            scaleLabel: m.scale_label || m.scale_code || 'Developing',
          }));
        }

        const weightedAvg = totalCoeff > 0 ? Math.round((totalWeighted / totalCoeff) * 100) / 100 : 0;
        const attRows = await dbQueryAll<{ status: string }>(
          `SELECT status FROM student_attendance WHERE school_id = ? AND student_id = ?`,
          [schoolId, stu.id]
        ).catch(() => []);
        computedRows.push({
          stu,
          resultsSnapshot,
          weightedAvg,
          scaleMax,
          gradingScale,
          attSummary: computeAttendanceSummary(attRows),
          designVariant,
          designPreset,
          isLegacyQual,
        });
      }

      const ranked = [...computedRows].sort((a, b) => b.weightedAvg - a.weightedAvg);
      const codePrefix = levelCode === 'nursery' ? 'NUR' : levelCode === 'primary' ? 'PRI' : 'SEC';

      for (let idx = 0; idx < ranked.length; idx++) {
        const item = ranked[idx];
        const id = `irc_${crypto.randomUUID().slice(0, 10)}`;
        const verificationCode = `${codePrefix}-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const studentName = `${item.stu.last_name || ''} ${item.stu.first_name || ''}`.trim() || item.stu.admission_number || item.stu.id;
        const posLabel = item.isLegacyQual ? 'Qualitative' : `${idx + 1} / ${ranked.length}`;
        const attendanceRate = item.attSummary.ratePct ?? 100;
        const resolvedConduct = criteria.map((cr) => ({
          code: cr.code,
          enLabel: cr.en_label,
          frLabel: cr.fr_label,
          maxRating: cr.max_rating || 5,
          rating: Math.max(1, Math.min(cr.max_rating || 5, Math.round((attendanceRate / 100) * (cr.max_rating || 5)))),
        }));
        const tplSnapshot = {
          id: tpl?.id || `tpl_${codePrefix.toLowerCase()}_${schoolId}`,
          version: tpl?.version || 1,
          name: tpl?.name || `Official ${levelCode.charAt(0).toUpperCase() + levelCode.slice(1)} Terminal Report Card`,
          designVariant: item.designVariant,
          educationLevelCode: levelCode,
          sectionTrack: item.stu.trade_name || item.stu.programme_name || item.stu.academic_section_name || item.stu.section_name || '',
          primaryColor: item.designPreset.primaryColor,
          accentColor: item.designPreset.accentColor,
          secondaryAccent: item.designPreset.secondaryAccent,
          surfaceBg: item.designPreset.surfaceBg,
          panelBg: item.designPreset.panelBg,
          borderColor: item.designPreset.borderColor,
          badgeEn: item.designPreset.badgeEn,
          badgeFr: item.designPreset.badgeFr,
          ministryEn: item.designPreset.ministryEn,
          ministryFr: item.designPreset.ministryFr,
          isGoldenTheme: item.designPreset.isGoldenTheme,
          headerText: tpl?.header_text || 'OFFICIAL INSTITUTIONAL ACADEMIC REPORT CARD',
          footerText: tpl?.footer_text || 'Verify authenticity electronically via QR code or verification code.',
          watermarkText: tpl?.watermark_text || 'OFFICIAL ACADEMIC RECORD',
          showLogo: tpl ? Boolean(tpl.show_logo) : true,
          showMotto: tpl ? Boolean(tpl.show_motto) : true,
          showPhoto: tpl ? Boolean(tpl.show_photo) : true,
          showQrCode: tpl ? Boolean(tpl.show_qr_code) : true,
          showConduct: tpl ? Boolean(tpl.show_conduct) : true,
          showClassPosition: tpl ? Boolean(tpl.show_class_position) : true,
          columns: tpl ? safeJsonParse(tpl.columns_json, []) : [],
          signatureSlots: tpl ? safeJsonParse(tpl.signature_slots_json, ['class_teacher', 'vice_principal', 'principal']) : ['class_teacher', 'vice_principal', 'principal'],
          coverConfig: tpl ? safeJsonParse(tpl.cover_config_json, {}) : {},
          backCoverConfig: tpl ? safeJsonParse(tpl.back_cover_config_json, {}) : {},
          pageOrder: tpl ? safeJsonParse(tpl.page_order_json, ['front_cover', 'academic_evaluation', 'grading_reference', 'teacher_comments_bank', 'conduct_and_signatures', 'back_cover']) : ['front_cover', 'academic_evaluation', 'grading_reference', 'teacher_comments_bank', 'conduct_and_signatures', 'back_cover'],
          includedPages: tpl ? safeJsonParse(tpl.included_pages_json, ['front_cover', 'academic_evaluation', 'grading_reference', 'teacher_comments_bank', 'conduct_and_signatures', 'back_cover']) : ['front_cover', 'academic_evaluation', 'grading_reference', 'teacher_comments_bank', 'conduct_and_signatures', 'back_cover'],
          languageMode: resolvedLang,
          maxMarkScale: item.scaleMax,
        };
        const passThreshold = item.scaleMax / 2;
        const promoDecision = item.isLegacyQual
          ? 'Progressing Well'
          : item.weightedAvg >= passThreshold
            ? 'Promoted'
            : 'Review';

        await dbExecute(
          `INSERT INTO issued_report_cards (
            id, school_id, verification_code, student_id, student_name, admission_number,
            class_level_name, section_name, academic_year_id, period_id, template_id,
            language, template_snapshot_json, results_snapshot_json, attendance_snapshot_json,
            grading_scale_snapshot_json, competency_remarks_snapshot_json, comment_bank_snapshot_json,
            conduct_evaluations_json, selected_comment_ids_json, currency_snapshot_json, assets_snapshot_json,
            conduct_remark, weighted_average, class_position_label, class_teacher_comment, principal_remark,
            promotion_decision, signatures_applied_json, workflow_status, approved_by_user_id, approved_by_name, approved_at,
            version, is_superseded, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, 'Exemplary conduct and active participation.', ?, ?, ?, ?, ?, '[]', 'approved', ?, ?, ?, 1, 0, ?, ?)`,
          [
            id,
            schoolId,
            verificationCode,
            item.stu.id,
            studentName,
            item.stu.admission_number || '',
            classLevel?.name || sub.class_level_id,
            item.stu.section_name || '',
            sub.academic_year_id,
            sub.period_id,
            tplSnapshot.id,
            resolvedLang,
            JSON.stringify(tplSnapshot),
            JSON.stringify(item.resultsSnapshot),
            JSON.stringify({ ...item.attSummary, attendanceRate }),
            JSON.stringify(item.gradingScale || {}),
            JSON.stringify(item.gradingScale?.competencyRemarks || []),
            JSON.stringify({ categories, comments }),
            JSON.stringify(resolvedConduct),
            JSON.stringify(currencyPolicy || {}),
            JSON.stringify(assetsSnapshot),
            item.weightedAvg,
            posLabel,
            sub.teacher_notes || '',
            sub.reviewer_notes || 'Approved and published by school leadership.',
            promoDecision,
            req.auth!.user.id,
            approverName,
            now,
            now,
            now,
          ]
        );
        generated.push({ id, studentId: item.stu.id, studentName, reportNumber: verificationCode, verificationCode, average: item.weightedAvg, position: idx + 1, scaleMax: item.scaleMax });
      }

      await dbExecute(
        `UPDATE marks_review_submissions SET report_cards_generated_at = ?, report_cards_count = ?, updated_at = ?
         WHERE id = ? AND school_id = ?`,
        [now, generated.length, now, submissionId, schoolId]
      );

      await writeAuditLog({
        schoolId,
        action: 'BATCH_REPORT_CARDS_GENERATED',
        entityType: 'marks_review_submission',
        entityId: submissionId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: approverName,
        actorRole: req.auth!.user.role,
        details: `Generated ${generated.length} official ${levelCode} report cards for class ${sub.class_level_id} (${sub.academic_year_id} / ${sub.period_id}).`,
      }).catch(() => {});

      res.status(201).json({
        ok: true,
        level: levelCode,
        generated: generated.length,
        reportCards: generated,
        message: `Generated ${generated.length} official digital report card(s) with unique QR verification codes.`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to generate batch report cards.' });
    }
  });

  router.get('/teachers/report-cards', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const [issued, nurseryLegacy, primaryLegacy] = await Promise.all([
        dbQueryAll<any>(
          `SELECT irc.id, irc.verification_code as report_number, irc.verification_code, irc.student_id,
                  irc.student_name, irc.class_level_name, irc.weighted_average, irc.class_position_label,
                  irc.workflow_status as status, irc.created_at as issued_at, irc.approved_by_name as approved_by,
                  irc.template_snapshot_json, st.first_name, st.last_name,
                  COALESCE(st.education_level_code, 'secondary') as education_level_code
           FROM issued_report_cards irc
           LEFT JOIN students st ON st.id = irc.student_id
           WHERE irc.school_id = ? AND COALESCE(irc.is_superseded, 0) = 0
           ORDER BY irc.created_at DESC LIMIT 180`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT nrc.id, nrc.report_number, nrc.verification_code, nrc.student_id, nrc.language_mode,
                  nrc.status, nrc.issued_at, nrc.approved_by, st.first_name, st.last_name, cl.name as class_level_name
           FROM nursery_report_cards nrc
           LEFT JOIN students st ON st.id = nrc.student_id
           LEFT JOIN class_levels cl ON cl.id = nrc.class_level_id
           WHERE nrc.school_id = ? ORDER BY nrc.issued_at DESC LIMIT 60`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT prc.id, prc.report_number, prc.verification_code, prc.student_id, prc.average_score,
                  prc.grade_label, prc.language_mode, prc.status, prc.issued_at, prc.approved_by,
                  st.first_name, st.last_name, cl.name as class_level_name
           FROM primary_report_cards prc
           LEFT JOIN students st ON st.id = prc.student_id
           LEFT JOIN class_levels cl ON cl.id = prc.class_level_id
           WHERE prc.school_id = ? ORDER BY prc.issued_at DESC LIMIT 60`,
          [schoolId]
        ).catch(() => []),
      ]);

      const seenCodes = new Set<string>();
      const reportCards: any[] = [];
      for (const r of issued) {
        if (r.verification_code) seenCodes.add(String(r.verification_code));
        const tplSnap = safeJsonParse<any>(r.template_snapshot_json, {});
        const lvl = String(r.education_level_code || tplSnap.educationLevelCode || 'secondary').toLowerCase();
        const scaleMax = Number(tplSnap.maxMarkScale || 20);
        reportCards.push({
          ...r,
          first_name: r.first_name || r.student_name || '',
          last_name: r.last_name || '',
          educationLevelCode: lvl,
          scoreLabel: r.class_position_label === 'Qualitative' ? 'Qualitative' : `${r.weighted_average ?? 0}/${scaleMax}`,
        });
      }
      for (const r of nurseryLegacy) {
        if (r.verification_code && seenCodes.has(String(r.verification_code))) continue;
        reportCards.push({ ...r, educationLevelCode: 'nursery', scoreLabel: 'Qualitative' });
      }
      for (const r of primaryLegacy) {
        if (r.verification_code && seenCodes.has(String(r.verification_code))) continue;
        reportCards.push({ ...r, educationLevelCode: 'primary', scoreLabel: `${r.average_score ?? 0}/20` });
      }

      res.json({ reportCards });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load digital report cards.' });
    }
  });

  router.post('/teachers/report-cards/:level/:id/publish', ...authGuard, requireReviewer, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const lvl = normalizeLevelCode(req.params.level);
      const now = new Date().toISOString();
      const issuedHit = await dbQueryOne<any>(
        `SELECT id, verification_code FROM issued_report_cards WHERE id = ? AND school_id = ?`,
        [req.params.id, schoolId]
      ).catch(() => null);
      if (issuedHit) {
        await dbExecute(
          `UPDATE issued_report_cards
           SET workflow_status = 'approved', approved_by_user_id = ?, approved_by_name = ?, approved_at = ?, updated_at = ?
           WHERE id = ? AND school_id = ?`,
          [req.auth!.user.id, req.auth!.user.displayName || req.auth!.user.email, now, now, issuedHit.id, schoolId]
        );
        if (lvl === 'nursery' || lvl === 'primary') {
          const table = lvl === 'nursery' ? 'nursery_report_cards' : 'primary_report_cards';
          await dbExecute(`UPDATE ${table} SET status = 'published', approved_by = ? WHERE verification_code = ? AND school_id = ?`, [
            req.auth!.user.email,
            issuedHit.verification_code,
            schoolId,
          ]).catch(() => {});
        }
      } else if (lvl === 'nursery' || lvl === 'primary') {
        const table = lvl === 'nursery' ? 'nursery_report_cards' : 'primary_report_cards';
        await dbExecute(`UPDATE ${table} SET status = 'published', approved_by = ? WHERE id = ? AND school_id = ?`, [
          req.auth!.user.email,
          req.params.id,
          schoolId,
        ]);
      }
      res.json({ ok: true, status: 'approved' });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to publish report card.' });
    }
  });

  // =========================================================================
  // 6. CONFIGURABLE NURSERY & PRIMARY SUBJECTS + ONE-CLICK PRESETS
  // =========================================================================

  router.get('/education/curriculum/presets', ...authGuard, async (_req: Request, res: Response) => {
    res.json({
      nurseryLearningAreas: RECOMMENDED_NURSERY_LEARNING_AREAS,
      nurseryScales: RECOMMENDED_NURSERY_SCALES,
      primarySubjects: RECOMMENDED_PRIMARY_SUBJECTS,
    });
  });

  router.post('/education/curriculum/seed-presets', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const target = String(req.body?.target || 'all').toLowerCase();
      const now = new Date().toISOString();
      let seededNurseryAreas = 0;
      let seededNurseryScales = 0;
      let seededPrimarySubjects = 0;

      if (target === 'nursery' || target === 'all') {
        for (const la of RECOMMENDED_NURSERY_LEARNING_AREAS) {
          await dbExecute(
            `INSERT INTO nursery_learning_areas (
              id, school_id, code, name, name_fr, category, description, weekly_hours,
              is_compulsory, target_age_group, is_active, sort_order, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?, ?)
            ON CONFLICT (school_id, code) DO NOTHING`,
            [
              `nla_${schoolId}_${la.code}`,
              schoolId,
              la.code,
              la.name,
              la.nameFr,
              la.category,
              la.description,
              la.weeklyHours,
              la.targetAgeGroup,
              la.sortOrder,
              now,
              now,
            ]
          );
          await dbExecute(
            `INSERT INTO subjects (
              id, school_id, code, name, name_fr, description, department, category, subject_group,
              is_compulsory, is_exam_subject, default_coefficient, pass_mark_percentage,
              weekly_hours, education_level_code, language, theory_practical_type, is_archived, status
            ) VALUES (?, ?, ?, ?, ?, ?, 'Nursery', 'core', ?, 1, 1, 1, 50, ?, 'nursery', 'bilingual', 'theory', 0, 'active')
            ON CONFLICT (id) DO NOTHING`,
            [
              `nla_${schoolId}_${la.code}`,
              schoolId,
              `NUR-${la.code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)}`,
              la.name,
              la.nameFr,
              la.description,
              la.category || 'Development',
              la.weeklyHours,
            ]
          );
          seededNurseryAreas++;
        }
        for (const sc of RECOMMENDED_NURSERY_SCALES) {
          await dbExecute(
            `INSERT INTO nursery_assessment_scales (
              id, school_id, code, label, label_fr, description, color_hex, rank_order, is_active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            ON CONFLICT (school_id, code) DO NOTHING`,
            [
              `nas_${schoolId}_${sc.code}`,
              schoolId,
              sc.code,
              sc.label,
              sc.labelFr,
              sc.description,
              sc.colorHex,
              sc.rankOrder,
              now,
              now,
            ]
          );
          seededNurseryScales++;
        }
      }

      if (target === 'primary' || target === 'all') {
        for (const s of RECOMMENDED_PRIMARY_SUBJECTS) {
          await dbExecute(
            `INSERT INTO subjects (
              id, school_id, code, name, name_fr, description, department, category, subject_group,
              is_compulsory, is_exam_subject, default_coefficient, pass_mark_percentage,
              weekly_hours, education_level_code, language, theory_practical_type, is_archived, status
            ) VALUES (?, ?, ?, ?, ?, ?, 'Primary', ?, ?, ?, ?, ?, ?, ?, 'primary', 'bilingual', 'theory', 0, 'active')
            ON CONFLICT (id) DO NOTHING`,
            [
              `sub_${schoolId}_${s.code.toLowerCase()}`,
              schoolId,
              s.code,
              s.name,
              s.nameFr,
              s.description,
              s.isCompulsory ? 'core' : 'elective',
              s.subjectGroup,
              s.isCompulsory ? 1 : 0,
              s.isExamSubject ? 1 : 0,
              s.defaultCoefficient,
              s.passMarkPercentage,
              s.weeklyHours,
            ]
          );
          seededPrimarySubjects++;
        }
      }

      await writeAuditLog({
        schoolId,
        action: 'CURRICULUM_PRESETS_INSTALLED',
        entityType: 'curriculum',
        entityId: schoolId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        details: `Installed curriculum presets (target=${target}, nurseryAreas=${seededNurseryAreas}, scales=${seededNurseryScales}, primarySubjects=${seededPrimarySubjects}).`,
      }).catch(() => {});

      res.json({
        ok: true,
        seededNurseryAreas,
        seededNurseryScales,
        seededPrimarySubjects,
        message: 'Recommended Cameroon Nursery & Primary curriculum installed cleanly without overwriting existing items.',
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to install curriculum presets.' });
    }
  });

  router.patch('/education/subjects/:id', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const existing = await dbQueryOne<any>(`SELECT * FROM subjects WHERE id = ? AND school_id = ?`, [req.params.id, schoolId]);
      if (!existing) return res.status(404).json({ error: 'Subject not found.' });
      const b = req.body || {};
      await dbExecute(
        `UPDATE subjects SET
          name = ?, name_fr = ?, code = ?, description = ?, subject_group = ?, category = ?,
          default_coefficient = ?, pass_mark_percentage = ?, weekly_hours = ?,
          is_compulsory = ?, is_exam_subject = ?, language = ?, education_level_code = ?, is_archived = ?, status = ?
         WHERE id = ? AND school_id = ?`,
        [
          String(b.name ?? existing.name).trim(),
          String(b.nameFr ?? existing.name_fr ?? '').trim(),
          String(b.code ?? existing.code ?? '').trim(),
          String(b.description ?? existing.description ?? '').trim(),
          String(b.subjectGroup ?? existing.subject_group ?? 'Core').trim(),
          b.isCompulsory === false ? 'elective' : existing.category || 'core',
          Number(b.defaultCoefficient ?? existing.default_coefficient ?? 1),
          Number(b.passMarkPercentage ?? existing.pass_mark_percentage ?? 50),
          b.weeklyHours !== undefined ? Number(b.weeklyHours) : existing.weekly_hours,
          b.isCompulsory !== undefined ? (b.isCompulsory ? 1 : 0) : existing.is_compulsory,
          b.isExamSubject !== undefined ? (b.isExamSubject ? 1 : 0) : existing.is_exam_subject ?? 1,
          ['en', 'fr', 'bilingual'].includes(b.language) ? b.language : existing.language || 'bilingual',
          b.educationLevelCode ? normalizeLevelCode(b.educationLevelCode) : existing.education_level_code || 'primary',
          b.isArchived !== undefined ? (b.isArchived ? 1 : 0) : existing.is_archived,
          b.status || existing.status || 'active',
          req.params.id,
          schoolId,
        ]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update subject.' });
    }
  });

  router.delete('/education/subjects/:id', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      await dbExecute(
        `UPDATE subjects SET is_archived = 1, status = 'archived' WHERE id = ? AND school_id = ?`,
        [req.params.id, req.auth!.schoolId]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to archive subject.' });
    }
  });

  router.patch('/education/nursery/learning-areas/:id', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const existing = await dbQueryOne<any>(`SELECT * FROM nursery_learning_areas WHERE id = ? AND school_id = ?`, [req.params.id, schoolId]);
      if (!existing) return res.status(404).json({ error: 'Only school-owned learning areas may be edited directly. Create an override with the same code to customize a global default.' });
      const b = req.body || {};
      await dbExecute(
        `UPDATE nursery_learning_areas SET
          name = ?, name_fr = ?, category = ?, description = ?, weekly_hours = ?,
          is_compulsory = ?, target_age_group = ?, sort_order = ?, is_active = ?, updated_at = ?
         WHERE id = ? AND school_id = ?`,
        [
          String(b.name ?? existing.name).trim(),
          String(b.nameFr ?? existing.name_fr ?? '').trim(),
          String(b.category ?? existing.category ?? 'development').trim(),
          String(b.description ?? existing.description ?? '').trim(),
          Number(b.weeklyHours ?? existing.weekly_hours ?? 2),
          b.isCompulsory !== undefined ? (b.isCompulsory ? 1 : 0) : existing.is_compulsory ?? 1,
          String(b.targetAgeGroup ?? existing.target_age_group ?? '3-6 yrs').trim(),
          Number(b.sortOrder ?? existing.sort_order ?? 10),
          b.isActive !== undefined ? (b.isActive ? 1 : 0) : existing.is_active ?? 1,
          new Date().toISOString(),
          req.params.id,
          schoolId,
        ]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update learning area.' });
    }
  });

  router.patch('/education/nursery/scales/:id', ...authGuard, requireManager, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const existing = await dbQueryOne<any>(`SELECT * FROM nursery_assessment_scales WHERE id = ? AND school_id = ?`, [req.params.id, schoolId]);
      if (!existing) return res.status(404).json({ error: 'Only school-owned indicators may be edited directly. Save an override with the same code to customize a global indicator.' });
      const b = req.body || {};
      await dbExecute(
        `UPDATE nursery_assessment_scales SET
          label = ?, label_fr = ?, description = ?, color_hex = ?, rank_order = ?, is_active = ?, updated_at = ?
         WHERE id = ? AND school_id = ?`,
        [
          String(b.label ?? existing.label).trim(),
          String(b.labelFr ?? existing.label_fr ?? '').trim(),
          String(b.description ?? existing.description ?? '').trim(),
          String(b.colorHex ?? existing.color_hex ?? '#2563eb').trim(),
          Number(b.rankOrder ?? existing.rank_order ?? 3),
          b.isActive !== undefined ? (b.isActive ? 1 : 0) : existing.is_active ?? 1,
          new Date().toISOString(),
          req.params.id,
          schoolId,
        ]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update qualitative indicator.' });
    }
  });

  return router;
}
