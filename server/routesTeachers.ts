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
  RECOMMENDED_NURSERY_LEARNING_AREAS,
  RECOMMENDED_NURSERY_SCALES,
  RECOMMENDED_PRIMARY_SUBJECTS,
  buildTeacherEmployeeCode,
  canRoleViewMedical,
  computeMarksProgressPct,
  deduplicateStudentTeacherIds,
  maskStudentMedicalFields,
  normalizeLevelCode,
} from './services/educationService.ts';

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
              `SELECT CAST(COUNT(DISTINCT student_id) AS INTEGER) as c
               FROM results WHERE school_id = ? AND class_level_id = ? ${a.subject_id ? 'AND subject_id = ?' : ''}`,
              a.subject_id ? [schoolId, a.class_level_id, a.subject_id] : [schoolId, a.class_level_id]
            ).catch(() => ({ c: 0 }));
            graded = Number(gRow?.c || 0);
          }

          const latestSub = submissions.find((s) => s.allocation_id === a.id) || null;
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
            progressPct: computeMarksProgressPct(graded, expected),
            submissionId: latestSub?.id || null,
            submissionStatus: latestSub?.status || 'draft',
            teacherNotes: latestSub?.teacher_notes || '',
            reviewerNotes: latestSub?.reviewer_notes || '',
            reviewedBy: latestSub?.reviewed_by || null,
            submittedAt: latestSub?.submitted_at || null,
          };
        })
      );

      res.json({ items: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load marks review progress.' });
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
          expected_students, graded_students, status, teacher_notes, submitted_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?)`,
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
          String(b.teacherNotes || '').trim(),
          now,
          now,
          now,
        ]
      );
      res.status(201).json({ id, status: 'submitted' });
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
      await dbExecute(
        `UPDATE marks_review_submissions SET status = ?, reviewer_notes = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ? AND school_id = ?`,
        [decision, String(req.body?.reviewerNotes || '').trim(), req.auth!.user.email, now, now, req.params.id, schoolId]
      );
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
  // 5. UNIFIED DIGITAL REPORT CARDS HUB
  // =========================================================================

  router.get('/teachers/report-cards', ...authGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const [nursery, primary, secondary] = await Promise.all([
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
        dbQueryAll<any>(
          `SELECT irc.id, irc.report_number, irc.verification_code, irc.student_id,
                  irc.status, irc.issued_at, st.first_name, st.last_name, cl.name as class_level_name
           FROM issued_report_cards irc
           LEFT JOIN students st ON st.id = irc.student_id
           LEFT JOIN class_levels cl ON cl.id = irc.class_level_id
           WHERE irc.school_id = ? ORDER BY irc.issued_at DESC LIMIT 60`,
          [schoolId]
        ).catch(() => []),
      ]);

      const reportCards = [
        ...nursery.map((r) => ({ ...r, educationLevelCode: 'nursery', scoreLabel: 'Qualitative' })),
        ...primary.map((r) => ({ ...r, educationLevelCode: 'primary', scoreLabel: `${r.average_score ?? 0}/20` })),
        ...secondary.map((r) => ({ ...r, educationLevelCode: 'secondary', scoreLabel: 'MINESEC' })),
      ];

      res.json({ reportCards });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load digital report cards.' });
    }
  });

  router.post('/teachers/report-cards/:level/:id/publish', ...authGuard, requireReviewer, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const lvl = normalizeLevelCode(req.params.level);
      const table =
        lvl === 'nursery'
          ? 'nursery_report_cards'
          : lvl === 'primary'
            ? 'primary_report_cards'
            : 'issued_report_cards';
      if (lvl === 'secondary') {
        await dbExecute(`UPDATE ${table} SET status = 'published' WHERE id = ? AND school_id = ?`, [req.params.id, schoolId]);
      } else {
        await dbExecute(`UPDATE ${table} SET status = 'published', approved_by = ? WHERE id = ? AND school_id = ?`, [
          req.auth!.user.email,
          req.params.id,
          schoolId,
        ]);
      }
      res.json({ ok: true, status: 'published' });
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
