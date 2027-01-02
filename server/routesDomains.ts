import { Router } from 'express';
import crypto from 'crypto';
import { dbQueryAll, dbQueryOne, dbExecute, runInTransaction } from './db.ts';
import { writeAuditLog } from './security.ts';
import { hasPermission } from './rbac.ts';
import { requireAuth, requirePasswordChanged, requirePerm, requireModule } from './routes.ts';
import { getSchoolActiveGradingScale, evaluateMarkAgainstScale } from './services/gradingService.ts';
import { getSchoolCurrencyPolicy } from './services/currencyService.ts';
import { enforceSchoolPlanLimit } from './services/subscriptionService.ts';

export function buildDomainsRouter(): Router {
  const router = Router();

  // Public discovery of currently enabled payment methods (MoMo, OM, + Admin extensions)
  router.get('/public/payment-methods', async (_req, res, next) => {
    try {
      const rows = await dbQueryAll<any>(
        `SELECT id, code, name, provider_type, account_name, account_number, ussd_code, instructions, currency, is_enabled, display_order
         FROM payment_methods WHERE is_enabled = 1 ORDER BY display_order ASC, name ASC`
      );
      res.json({ paymentMethods: rows });
    } catch (err) {
      next(err);
    }
  });

  router.use(requireAuth, requirePasswordChanged);

  // Authenticated school access to enabled payment methods
  router.get('/payment-methods', async (req, res, next) => {
    try {
      const enabledOnly = req.query.enabledOnly === 'true';
      const rows = await dbQueryAll<any>(
        enabledOnly
          ? `SELECT * FROM payment_methods WHERE is_enabled = 1 AND (school_id = 'global' OR school_id = ?) ORDER BY display_order ASC, name ASC`
          : `SELECT * FROM payment_methods WHERE (school_id = 'global' OR school_id = ?) ORDER BY display_order ASC, name ASC`,
        [req.auth!.schoolId]
      );
      res.json({ paymentMethods: rows });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // STAFF, HR, ATTENDANCE, LEAVE & PAYROLL
  // ============================================================================
  router.get('/staff', requirePerm('staff', 'view'), async (req, res, next) => {
    try {
      const canSeeSalary =
        hasPermission(req.auth!.permissions, 'payroll', 'view') ||
        req.auth!.user.role === 'super_admin' ||
        req.auth!.user.dutyPostCode === 'bursar';

      const rows = await dbQueryAll<any>(
        'SELECT * FROM staff WHERE school_id = ? ORDER BY full_name ASC',
        [req.auth!.schoolId]
      );

      const sanitized = rows.map((r) => {
        const base = {
          id: r.id,
          schoolId: r.school_id,
          employeeCode: r.employee_code,
          fullName: r.full_name,
          email: r.email,
          phone: r.phone,
          category: r.category,
          dutyPostCode: r.duty_post_code,
          department: r.department,
          qualification: r.qualification,
          contractType: r.contract_type,
          hireDate: r.hire_date,
          assignedClasses: JSON.parse(r.assigned_classes_json || '[]'),
          assignedSubjects: JSON.parse(r.assigned_subjects_json || '[]'),
          status: r.status,
          isArchived: Boolean(r.is_archived),
          notes: r.notes,
        };
        if (canSeeSalary || r.id === req.auth!.user.linkedStaffId) {
          return {
            ...base,
            salaryAmount: r.salary_amount,
            salaryCurrency: r.salary_currency,
            bankAccountMasked: r.bank_account_masked,
          };
        }
        return base;
      });

      res.json({ staff: sanitized, canSeeSalary });
    } catch (err) {
      next(err);
    }
  });

  router.post('/staff', requirePerm('staff', 'create'), async (req, res, next) => {
    try {
      const {
        fullName,
        email,
        phone,
        category,
        dutyPostCode,
        department,
        qualification,
        contractType,
        hireDate,
        salaryAmount,
        assignedClasses,
        assignedSubjects,
      } = req.body || {};

      if (!fullName || !email || !category || !dutyPostCode) {
        return res.status(400).json({ error: 'Full name, email, category, and duty post are required.' });
      }

      await enforceSchoolPlanLimit(req.auth!.schoolId, 'staff');

      const now = new Date().toISOString();
      const id = `stf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const empCode = `EMP-${Math.floor(1000 + Math.random() * 9000)}`;
      const curPolicy = await getSchoolCurrencyPolicy(req.auth!.schoolId);
      const salaryCurrency = req.body?.salaryCurrency || curPolicy.defaultCurrency || 'XAF';

      await dbExecute(
        `INSERT INTO staff (id, school_id, employee_code, full_name, email, phone, category, duty_post_code, department, qualification, contract_type, hire_date, salary_amount, salary_currency, assigned_classes_json, assigned_subjects_json, status, is_archived, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?)`,
        [
          id,
          req.auth!.schoolId,
          empCode,
          fullName,
          String(email).trim().toLowerCase(),
          phone || '',
          category,
          dutyPostCode,
          department || 'General',
          qualification || '',
          contractType || 'full_time',
          hireDate || now.slice(0, 10),
          Number(salaryAmount) || 0,
          salaryCurrency,
          JSON.stringify(assignedClasses || []),
          JSON.stringify(assignedSubjects || []),
          now,
          now,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'STAFF_CREATED',
        entityType: 'staff',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created staff profile ${fullName} (${empCode}, ${category}).`,
      });

      res.status(201).json({ id, employeeCode: empCode, fullName });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/staff/:id', requirePerm('staff', 'edit'), async (req, res, next) => {
    try {
      const existing = await dbQueryOne<any>('SELECT * FROM staff WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!existing) return res.status(404).json({ error: 'Staff record not found.' });

      const {
        fullName, phone, category, dutyPostCode, department, qualification,
        contractType, status, isArchived, assignedClasses, assignedSubjects, notes, salaryAmount,
      } = req.body || {};

      const now = new Date().toISOString();
      const canEditSalary =
        hasPermission(req.auth!.permissions, 'payroll', 'edit') || req.auth!.user.role === 'super_admin';

      await dbExecute(
        `UPDATE staff SET full_name = ?, phone = ?, category = ?, duty_post_code = ?, department = ?, qualification = ?, contract_type = ?, status = ?, is_archived = ?, assigned_classes_json = ?, assigned_subjects_json = ?, notes = ?, salary_amount = ?, updated_at = ? WHERE id = ?`,
        [
          fullName ?? existing.full_name,
          phone ?? existing.phone,
          category ?? existing.category,
          dutyPostCode ?? existing.duty_post_code,
          department ?? existing.department,
          qualification ?? existing.qualification,
          contractType ?? existing.contract_type,
          status ?? existing.status,
          isArchived !== undefined ? (isArchived ? 1 : 0) : existing.is_archived,
          assignedClasses ? JSON.stringify(assignedClasses) : existing.assigned_classes_json,
          assignedSubjects ? JSON.stringify(assignedSubjects) : existing.assigned_subjects_json,
          notes ?? existing.notes,
          canEditSalary && salaryAmount !== undefined ? Number(salaryAmount) : existing.salary_amount,
          now,
          existing.id,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'STAFF_UPDATED',
        entityType: 'staff',
        entityId: existing.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated staff profile ${existing.full_name} (status=${status ?? existing.status}, archived=${isArchived ?? existing.is_archived}).`,
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Never allow hard deletion of historical staff employment records
  router.delete('/staff/:id', (_req, res) => {
    res.status(405).json({ error: 'Historical employment records cannot be deleted. Archive the staff member instead.' });
  });

  // Staff Attendance
  router.get('/staff/attendance', requirePerm('attendance', 'view'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll(
        `SELECT sa.*, s.full_name, s.employee_code, s.department
         FROM staff_attendance sa JOIN staff s ON s.id = sa.staff_id
         WHERE sa.school_id = ? ORDER BY sa.attendance_date DESC, sa.created_at DESC LIMIT 100`,
        [req.auth!.schoolId]
      );
      res.json({ records: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/staff/attendance', requirePerm('attendance', 'create'), async (req, res, next) => {
    try {
      const { staffId, attendanceDate, checkInTime, checkOutTime, status, notes } = req.body || {};
      if (!staffId || !status) return res.status(400).json({ error: 'Staff ID and status are required.' });
      const id = `statt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO staff_attendance (id, school_id, staff_id, attendance_date, check_in_time, check_out_time, status, recorded_by, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.auth!.schoolId,
          staffId,
          attendanceDate || now.slice(0, 10),
          checkInTime || now.slice(11, 16),
          checkOutTime || null,
          status,
          req.auth!.user.id,
          notes || '',
          now,
        ]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  // HR Leave Requests
  router.get('/hr/leaves', requirePerm('hr_leave', 'view'), async (req, res, next) => {
    try {
      const isAdminOrExec =
        req.auth!.user.role === 'super_admin' ||
        hasPermission(req.auth!.permissions, 'hr_leave', 'approve') ||
        hasPermission(req.auth!.permissions, 'hr_leave', 'verify');
      const rows = isAdminOrExec
        ? await dbQueryAll('SELECT * FROM staff_leave_requests WHERE school_id = ? ORDER BY created_at DESC', [
            req.auth!.schoolId,
          ])
        : await dbQueryAll(
            'SELECT * FROM staff_leave_requests WHERE school_id = ? AND staff_id = ? ORDER BY created_at DESC',
            [req.auth!.schoolId, req.auth!.user.linkedStaffId || '']
          );
      res.json({ leaves: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/hr/leaves', requirePerm('hr_leave', 'create'), async (req, res, next) => {
    try {
      const { leaveType, startDate, endDate, reason, substituteStaffId } = req.body || {};
      if (!leaveType || !startDate || !endDate || !reason) {
        return res.status(400).json({ error: 'Leave type, dates, and reason are required.' });
      }
      const id = `lv_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const staffId = req.auth!.user.linkedStaffId || req.body.staffId || req.auth!.user.id;
      await dbExecute(
        `INSERT INTO staff_leave_requests (id, school_id, staff_id, staff_name, leave_type, start_date, end_date, reason, substitute_staff_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
        [id, req.auth!.schoolId, staffId, req.auth!.user.displayName, leaveType, startDate, endDate, reason, substituteStaffId || null, now, now]
      );
      res.status(201).json({ id, status: 'pending' });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/hr/leaves/:id', requirePerm('hr_leave', 'approve'), async (req, res, next) => {
    try {
      const { status, substituteStaffId, reviewNotes } = req.body || {};
      if (!['approved', 'rejected', 'pending'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status.' });
      }
      const existing = await dbQueryOne<any>(
        'SELECT * FROM staff_leave_requests WHERE id = ? AND school_id = ?',
        [req.params.id, req.auth!.schoolId]
      );
      if (!existing) return res.status(404).json({ error: 'Leave request not found.' });
      await dbExecute(
        `UPDATE staff_leave_requests SET status = ?, substitute_staff_id = ?, reviewed_by = ?, review_notes = ?, updated_at = ? WHERE id = ?`,
        [
          status,
          substituteStaffId ?? existing.substitute_staff_id,
          req.auth!.user.displayName,
          reviewNotes || '',
          new Date().toISOString(),
          existing.id,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'LEAVE_DECISION',
        entityType: 'staff_leave',
        entityId: existing.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `${status.toUpperCase()} leave request for ${existing.staff_name}.`,
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Payroll (Strict HR/Bursar/SuperAdmin access + Module check)
  router.get('/payroll', requireModule('payroll'), requirePerm('payroll', 'view'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll(
        'SELECT * FROM payroll_records WHERE school_id = ? ORDER BY pay_period DESC, staff_name ASC',
        [req.auth!.schoolId]
      );
      res.json({ records: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/payroll/run', requireModule('payroll'), requirePerm('payroll', 'create'), async (req, res, next) => {
    try {
      const { payPeriod } = req.body || {};
      if (!payPeriod) return res.status(400).json({ error: 'Pay period (e.g. 2026-12) is required.' });
      const activeStaff = await dbQueryAll<any>(
        'SELECT * FROM staff WHERE school_id = ? AND status = ? AND is_archived = 0',
        [req.auth!.schoolId, 'active']
      );
      const now = new Date().toISOString();
      let createdCount = 0;

      await runInTransaction(async (tx) => {
        for (const s of activeStaff) {
          const exists = await tx.queryOne(
            'SELECT id FROM payroll_records WHERE school_id = ? AND staff_id = ? AND pay_period = ?',
            [req.auth!.schoolId, s.id, payPeriod]
          );
          if (exists) continue;
          const gross = Number(s.salary_amount) || 4000;
          const deductions = Math.round(gross * 0.16);
          const net = gross - deductions;
          const curPolicy = await getSchoolCurrencyPolicy(req.auth!.schoolId);
          await tx.execute(
            `INSERT INTO payroll_records (id, school_id, staff_id, staff_name, pay_period, gross_amount, deductions_amount, net_amount, currency, status, approved_by, paid_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'disbursed', ?, ?, ?)`,
            [
              `prl_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
              req.auth!.schoolId,
              s.id,
              s.full_name,
              payPeriod,
              gross,
              deductions,
              net,
              s.salary_currency || curPolicy.defaultCurrency || 'XAF',
              req.auth!.user.displayName,
              now,
              now,
            ]
          );
          createdCount++;
        }
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'PAYROLL_RUN',
        entityType: 'payroll',
        entityId: payPeriod,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Generated payroll disbursements for ${createdCount} staff for period ${payPeriod}.`,
      });

      res.status(201).json({ ok: true, createdCount });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // STUDENTS, GUARDIANS & ADMISSIONS (WITH CROSS-ROLE DATA ISOLATION)
  // ============================================================================
  router.get('/students', requirePerm('students', 'view'), async (req, res, next) => {
    try {
      const u = req.auth!.user;
      const canSeeMedical =
        ['super_admin', 'principal', 'vice_principal', 'school_secretary', 'discipline_master', 'school_admin'].includes(u.dutyPostCode) ||
        u.role === 'super_admin';

      let rows: any[] = [];
      const stuSelect = `SELECT s.*,
          es.name as education_system_name, es.language as system_language,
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
        LEFT JOIN class_sections cs ON cs.id = s.current_section_id`;

      const levelFilter = req.query.level ? String(req.query.level).trim().toLowerCase() : '';
      const validLevel = ['nursery', 'primary', 'secondary'].includes(levelFilter) ? levelFilter : '';
      const levelSql = validLevel ? ` AND COALESCE(s.education_level_code, 'secondary') = ?` : '';
      const levelArgs = validLevel ? [validLevel] : [];

      if (u.role === 'student' || u.dutyPostCode === 'student') {
        rows = await dbQueryAll(`${stuSelect} WHERE s.school_id = ? AND s.id = ?${levelSql}`, [
          req.auth!.schoolId,
          u.linkedStudentId || '',
          ...levelArgs,
        ]);
      } else if (u.role === 'guardian' || u.dutyPostCode === 'guardian') {
        rows = await dbQueryAll(
          `${stuSelect}
           JOIN student_guardians sg ON sg.student_id = s.id
           WHERE s.school_id = ? AND sg.guardian_id = ?${levelSql}`,
          [req.auth!.schoolId, u.linkedGuardianId || '', ...levelArgs]
        );
      } else {
        rows = await dbQueryAll(`${stuSelect} WHERE s.school_id = ?${levelSql} ORDER BY s.last_name ASC`, [
          req.auth!.schoolId,
          ...levelArgs,
        ]);
      }

      const students = await Promise.all(
        rows.map(async (s) => {
          const guardians = await dbQueryAll(
            `SELECT g.* FROM guardians g JOIN student_guardians sg ON sg.guardian_id = g.id WHERE sg.student_id = ?`,
            [s.id]
          );
          return {
            id: s.id,
            schoolId: s.school_id,
            admissionNumber: s.admission_number,
            firstName: s.first_name,
            middleName: s.middle_name,
            lastName: s.last_name,
            gender: s.gender,
            dateOfBirth: s.date_of_birth,
            email: s.email,
            phone: s.phone,
            address: s.address,
            bloodGroup: s.blood_group,
            medicalNotes: canSeeMedical || u.role === 'guardian' || u.role === 'student' ? s.medical_notes : '[Restricted]',
            emergencyContact: s.emergency_contact,
            enrollmentDate: s.enrollment_date,
            currentClassLevelId: s.current_class_level_id,
            currentSectionId: s.current_section_id,
            currentAcademicYearId: s.current_academic_year_id,
            classLevelName: s.class_level_name || '',
            classSectionName: s.class_section_name || '',
            educationLevelCode: String(s.education_level_code || 'secondary').toLowerCase(),
            educationSystemId: s.education_system_id || null,
            educationSystemName: s.education_system_name || '',
            systemLanguage: s.system_language || 'en',
            educationTypeId: s.education_type_id || null,
            educationTypeName: s.education_type_name || '',
            programmeId: s.programme_id || null,
            programmeName: s.programme_name || '',
            sectionId: s.section_id || null,
            academicSectionName: s.academic_section_name || '',
            subsectionId: s.subsection_id || null,
            subsectionName: s.subsection_name || '',
            tradeId: s.trade_id || null,
            tradeName: s.trade_name || '',
            tradeCode: s.trade_code || '',
            studentCategory: s.student_category || 'standard',
            lifecycleStage: s.lifecycle_stage,
            status: s.status,
            photoUrl: s.photo_url,
            guardians,
          };
        })
      );

      res.json({ students });
    } catch (err) {
      next(err);
    }
  });

  router.post('/students', requirePerm('students', 'create'), async (req, res, next) => {
    try {
      const {
        firstName, middleName, lastName, gender, dateOfBirth, placeOfBirth = '', isRepeater = false, uniqueIdentifier = '', preferredReportLanguage = '',
        email, phone, address,
        currentClassLevelId, currentSectionId, currentAcademicYearId,
        educationLevelCode = '',
        educationSystemId = null, educationTypeId = null, programmeId = null, sectionId = null, subsectionId = null, tradeId = null, studentCategory = 'standard',
        guardianName, guardianEmail, guardianPhone, guardianRelationship,
      } = req.body || {};

      if (!firstName || !lastName || !currentClassLevelId || !currentSectionId) {
        return res.status(400).json({ error: 'Student name, class level, and section are required.' });
      }

      await enforceSchoolPlanLimit(req.auth!.schoolId, 'students');

      // Infer education_level_code from selected class level when not explicitly supplied
      let resolvedLevelCode = String(educationLevelCode || '').trim().toLowerCase();
      if (!['nursery', 'primary', 'secondary'].includes(resolvedLevelCode)) {
        const clsRow = await dbQueryOne<{ education_level_code: string }>(
          `SELECT education_level_code FROM class_levels WHERE id = ? AND school_id = ?`,
          [currentClassLevelId, req.auth!.schoolId]
        ).catch(() => null);
        const clsLvl = String(clsRow?.education_level_code || '').trim().toLowerCase();
        resolvedLevelCode = ['nursery', 'primary', 'secondary'].includes(clsLvl) ? clsLvl : 'secondary';
      }

      const now = new Date().toISOString();
      const studentId = `stu_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const prefix = resolvedLevelCode === 'nursery' ? 'NUR' : resolvedLevelCode === 'primary' ? 'PRI' : 'KRR';
      const admNum = `${prefix}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO students (
             id, school_id, admission_number, first_name, middle_name, last_name, gender, date_of_birth,
             place_of_birth, is_repeater, unique_identifier, preferred_report_language,
             email, phone, address, enrollment_date, current_class_level_id, current_section_id, current_academic_year_id,
             education_level_code, education_system_id, education_type_id, programme_id, section_id, subsection_id, trade_id, student_category,
             lifecycle_stage, status, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'enrolled', 'active', ?, ?)`,
          [
            studentId, req.auth!.schoolId, admNum, firstName, middleName || '', lastName,
            gender || 'other', dateOfBirth || '2010-01-01',
            placeOfBirth || '', isRepeater ? 1 : 0, uniqueIdentifier || admNum, preferredReportLanguage || '',
            email || '', phone || '', address || '',
            now.slice(0, 10), currentClassLevelId, currentSectionId, currentAcademicYearId || 'ay_2025',
            resolvedLevelCode, educationSystemId, educationTypeId, programmeId, sectionId, subsectionId, tradeId, studentCategory,
            now, now,
          ]
        );

        if (guardianName && guardianPhone) {
          const grdId = `grd_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
          await tx.execute(
            `INSERT INTO guardians (id, school_id, full_name, relationship, email, phone, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [grdId, req.auth!.schoolId, guardianName, guardianRelationship || 'legal_guardian', guardianEmail || '', guardianPhone, now]
          );
          await tx.execute(
            `INSERT INTO student_guardians (id, school_id, student_id, guardian_id, relationship, is_primary) VALUES (?, ?, ?, ?, ?, 1)`,
            [`sg_${Date.now()}`, req.auth!.schoolId, studentId, grdId, guardianRelationship || 'legal_guardian']
          );
        }
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'STUDENT_REGISTERED',
        entityType: 'student',
        entityId: studentId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Registered student ${firstName} ${lastName} (${admNum}).`,
      });

      res.status(201).json({ id: studentId, admissionNumber: admNum });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/students/:id/lifecycle', requirePerm('students', 'edit'), async (req, res, next) => {
    try {
      const {
        lifecycleStage, status, currentClassLevelId, currentSectionId,
        educationSystemId, educationTypeId, programmeId, sectionId, subsectionId, tradeId, studentCategory,
      } = req.body || {};
      const existing = await dbQueryOne<any>('SELECT * FROM students WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!existing) return res.status(404).json({ error: 'Student not found.' });

      await dbExecute(
        `UPDATE students SET
           lifecycle_stage = ?, status = ?, current_class_level_id = ?, current_section_id = ?,
           education_system_id = ?, education_type_id = ?, programme_id = ?, section_id = ?, subsection_id = ?, trade_id = ?, student_category = ?,
           updated_at = ?
         WHERE id = ?`,
        [
          lifecycleStage ?? existing.lifecycle_stage,
          status ?? existing.status,
          currentClassLevelId ?? existing.current_class_level_id,
          currentSectionId ?? existing.current_section_id,
          educationSystemId !== undefined ? educationSystemId : existing.education_system_id,
          educationTypeId !== undefined ? educationTypeId : existing.education_type_id,
          programmeId !== undefined ? programmeId : existing.programme_id,
          sectionId !== undefined ? sectionId : existing.section_id,
          subsectionId !== undefined ? subsectionId : existing.subsection_id,
          tradeId !== undefined ? tradeId : existing.trade_id,
          studentCategory !== undefined ? studentCategory : existing.student_category,
          new Date().toISOString(),
          existing.id,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'STUDENT_LIFECYCLE_UPDATED',
        entityType: 'student',
        entityId: existing.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated student ${existing.first_name} ${existing.last_name} stage=${lifecycleStage ?? existing.lifecycle_stage}, status=${status ?? existing.status}.`,
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Admissions
  router.get('/admissions', requireModule('admissions'), requirePerm('admissions', 'view'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll('SELECT * FROM admissions WHERE school_id = ? ORDER BY created_at DESC', [
        req.auth!.schoolId,
      ]);
      res.json({ admissions: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admissions', requireModule('admissions'), requirePerm('admissions', 'create'), async (req, res, next) => {
    try {
      const { applicantName, dateOfBirth, gender, targetClassLevelId, guardianName, guardianEmail, guardianPhone, notes } = req.body || {};
      if (!applicantName || !targetClassLevelId || !guardianName || !guardianPhone) {
        return res.status(400).json({ error: 'Applicant name, target class, guardian name, and phone are required.' });
      }
      const now = new Date().toISOString();
      const id = `adm_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const appNo = `APP-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;

      await dbExecute(
        `INSERT INTO admissions (id, school_id, application_number, applicant_name, date_of_birth, gender, target_class_level_id, guardian_name, guardian_email, guardian_phone, stage, notes, reviewed_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?)`,
        [
          id, req.auth!.schoolId, appNo, applicantName, dateOfBirth || '2011-01-01', gender || 'other',
          targetClassLevelId, guardianName, guardianEmail || '', guardianPhone, notes || '', req.auth!.user.displayName, now, now,
        ]
      );

      res.status(201).json({ id, applicationNumber: appNo });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admissions/:id', requireModule('admissions'), requirePerm('admissions', 'edit'), async (req, res, next) => {
    try {
      const { stage, entranceScore, notes, enrollSectionId } = req.body || {};
      const adm = await dbQueryOne<any>('SELECT * FROM admissions WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!adm) return res.status(404).json({ error: 'Application not found.' });

      const now = new Date().toISOString();
      let enrolledStudentId: string | null = null;

      await runInTransaction(async (tx) => {
        await tx.execute(
          `UPDATE admissions SET stage = ?, entrance_score = ?, notes = ?, reviewed_by = ?, updated_at = ? WHERE id = ?`,
          [stage ?? adm.stage, entranceScore ?? adm.entrance_score, notes ?? adm.notes, req.auth!.user.displayName, now, adm.id]
        );

        if (stage === 'enrolled' && adm.stage !== 'enrolled') {
          const parts = adm.applicant_name.trim().split(/\s+/);
          const firstName = parts[0] || adm.applicant_name;
          const lastName = parts.slice(1).join(' ') || 'Student';
          enrolledStudentId = `stu_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
          const admNum = `OAK-${new Date().getFullYear()}-${Math.floor(200 + Math.random() * 799)}`;
          const secRow = await tx.queryOne<any>(
            'SELECT id FROM class_sections WHERE school_id = ? AND class_level_id = ? LIMIT 1',
            [req.auth!.schoolId, adm.target_class_level_id]
          );
          const defaultSection = secRow?.id || enrollSectionId || 'sec_10a';

          await tx.execute(
            `INSERT INTO students (id, school_id, admission_number, first_name, last_name, gender, date_of_birth, enrollment_date, current_class_level_id, current_section_id, current_academic_year_id, lifecycle_stage, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ay_2025', 'enrolled', 'active', ?, ?)`,
            [
              enrolledStudentId, req.auth!.schoolId, admNum, firstName, lastName, adm.gender, adm.date_of_birth,
              now.slice(0, 10), adm.target_class_level_id, defaultSection, now, now,
            ]
          );

          const grdId = `grd_${Date.now()}`;
          await tx.execute(
            `INSERT INTO guardians (id, school_id, full_name, relationship, email, phone, created_at) VALUES (?, ?, ?, 'legal_guardian', ?, ?, ?)`,
            [grdId, req.auth!.schoolId, adm.guardian_name, adm.guardian_email, adm.guardian_phone, now]
          );
          await tx.execute(
            `INSERT INTO student_guardians (id, school_id, student_id, guardian_id, relationship, is_primary) VALUES (?, ?, ?, ?, 'legal_guardian', 1)`,
            [`sg_${Date.now()}`, req.auth!.schoolId, enrolledStudentId, grdId]
          );
        }
      });

      res.json({ ok: true, enrolledStudentId });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // ACADEMIC STRUCTURE, TIMETABLE, ATTENDANCE, LESSON PLANS, EXAMS, RESULTS
  // ============================================================================
  router.get('/academic/overview', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const [years, periods, departments, classLevels, classSections, subjects] = await Promise.all([
        dbQueryAll('SELECT * FROM academic_years WHERE school_id = ? ORDER BY start_date DESC', [sid]),
        dbQueryAll('SELECT * FROM academic_periods WHERE school_id = ? ORDER BY sequence_order ASC', [sid]),
        dbQueryAll('SELECT * FROM departments WHERE school_id = ?', [sid]),
        dbQueryAll('SELECT * FROM class_levels WHERE school_id = ? ORDER BY numeric_level ASC', [sid]),
        dbQueryAll('SELECT * FROM class_sections WHERE school_id = ?', [sid]),
        dbQueryAll('SELECT * FROM subjects WHERE school_id = ?', [sid]),
      ]);
      res.json({ years, periods, departments, classLevels, classSections, subjects });
    } catch (err) {
      next(err);
    }
  });

  const TIMETABLE_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const resolveTimetableIdentity = async (auth: { schoolId: string; user: { id: string; email?: string; role: string; dutyPostCode?: string; linkedStudentId?: string } }) => {
    const u = auth.user;
    const sid = auth.schoolId;
    let teacherStaffId = '';
    let studentClassSectionId = '';
    let studentName = '';
    let studentId = '';

    const staffRow = await dbQueryOne<any>(
      `SELECT id, full_name, employee_code FROM staff WHERE school_id = ? AND (user_id = ? OR LOWER(email) = LOWER(?)) LIMIT 1`,
      [sid, u.id, u.email || '']
    );
    if (staffRow?.id) teacherStaffId = String(staffRow.id);

    if (u.linkedStudentId) {
      const stu = await dbQueryOne<any>(
        `SELECT id, first_name, last_name, current_section_id FROM students WHERE school_id = ? AND id = ? LIMIT 1`,
        [sid, u.linkedStudentId]
      );
      if (stu) {
        studentId = String(stu.id);
        studentClassSectionId = String(stu.current_section_id || '');
        studentName = `${stu.first_name || ''} ${stu.last_name || ''}`.trim();
      }
    } else if (u.role === 'student' || u.dutyPostCode === 'student') {
      const stu = await dbQueryOne<any>(
        `SELECT id, first_name, last_name, current_section_id FROM students WHERE school_id = ? AND (user_id = ? OR LOWER(email) = LOWER(?)) LIMIT 1`,
        [sid, u.id, u.email || '']
      );
      if (stu) {
        studentId = String(stu.id);
        studentClassSectionId = String(stu.current_section_id || '');
        studentName = `${stu.first_name || ''} ${stu.last_name || ''}`.trim();
      }
    }
    return { teacherStaffId, teacherStaffRow: staffRow, studentId, studentClassSectionId, studentName };
  };

  const TIMETABLE_SELECT = `
    SELECT t.*,
           COALESCE(s.name, t.subject_id) as subject_name,
           COALESCE(s.code, '') as subject_code,
           COALESCE(cs.name, '') as section_name,
           cs.class_level_id,
           COALESCE(cl.name, '') as class_level_name,
           COALESCE(cl.education_level_code, 'secondary') as education_level_code,
           COALESCE(st.full_name, '') as teacher_name,
           COALESCE(st.employee_code, '') as employee_code,
           COALESCE(ay.name, '') as academic_year_name
    FROM timetables t
    LEFT JOIN subjects s ON s.id = t.subject_id
    LEFT JOIN class_sections cs ON cs.id = t.class_section_id
    LEFT JOIN class_levels cl ON cl.id = cs.class_level_id
    LEFT JOIN staff st ON st.id = t.teacher_staff_id
    LEFT JOIN academic_years ay ON ay.id = t.academic_year_id
  `;

  const TIMETABLE_ORDER = `
    ORDER BY CASE t.day_of_week
      WHEN 'Monday' THEN 1 WHEN 'Tuesday' THEN 2 WHEN 'Wednesday' THEN 3
      WHEN 'Thursday' THEN 4 WHEN 'Friday' THEN 5 WHEN 'Saturday' THEN 6 ELSE 7 END,
    t.period_number ASC, t.start_time ASC
  `;

  router.get('/timetables', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const identity = await resolveTimetableIdentity(req.auth!);
      const clauses: string[] = ['t.school_id = ?'];
      const args: any[] = [sid];

      const mine = req.query.mine === '1' || req.query.mine === 'true';
      const classSectionId = String(req.query.classSectionId || '').trim();
      const teacherStaffId = String(req.query.teacherStaffId || '').trim();
      const subjectId = String(req.query.subjectId || '').trim();
      const dayOfWeek = String(req.query.dayOfWeek || '').trim();
      const roomNumber = String(req.query.roomNumber || '').trim();
      const termId = String(req.query.termId || '').trim();
      const academicYearId = String(req.query.academicYearId || '').trim();
      const publishedOnly = req.query.publishedOnly === '1' || req.query.publishedOnly === 'true';
      const level = String(req.query.educationLevelCode || '').trim().toLowerCase();

      if (mine) {
        const u = req.auth!.user;
        if (u.role === 'student' || u.dutyPostCode === 'student') {
          clauses.push('t.class_section_id = ?');
          args.push(identity.studentClassSectionId || '__none__');
          clauses.push('COALESCE(t.is_published, 1) = 1');
        } else if (identity.teacherStaffId) {
          clauses.push('t.teacher_staff_id = ?');
          args.push(identity.teacherStaffId);
          clauses.push('COALESCE(t.is_published, 1) = 1');
        } else {
          clauses.push('1 = 0');
        }
      } else {
        if (classSectionId) {
          clauses.push('t.class_section_id = ?');
          args.push(classSectionId);
        }
        if (teacherStaffId) {
          clauses.push('t.teacher_staff_id = ?');
          args.push(teacherStaffId);
        }
        if (subjectId) {
          clauses.push('t.subject_id = ?');
          args.push(subjectId);
        }
        if (dayOfWeek && TIMETABLE_DAYS.includes(dayOfWeek)) {
          clauses.push('t.day_of_week = ?');
          args.push(dayOfWeek);
        }
        if (roomNumber) {
          clauses.push('LOWER(COALESCE(t.room_number, \'\')) = LOWER(?)');
          args.push(roomNumber);
        }
        if (termId) {
          clauses.push('COALESCE(t.term_id, \'\') = ?');
          args.push(termId);
        }
        if (academicYearId) {
          clauses.push('t.academic_year_id = ?');
          args.push(academicYearId);
        }
        if (publishedOnly) {
          clauses.push('COALESCE(t.is_published, 1) = 1');
        }
        if (['nursery', 'primary', 'secondary'].includes(level)) {
          clauses.push(`COALESCE(cl.education_level_code, 'secondary') = ?`);
          args.push(level);
        }
      }

      const rows = await dbQueryAll(
        `${TIMETABLE_SELECT} WHERE ${clauses.join(' AND ')} ${TIMETABLE_ORDER}`,
        args
      );
      res.json({
        timetables: rows,
        resolvedTeacherStaffId: identity.teacherStaffId || null,
        resolvedClassSectionId: identity.studentClassSectionId || null,
      });
    } catch (err) {
      next(err);
    }
  });

  // Multi-subject weekly teacher workload summary
  router.get('/timetables/workload', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const rows = await dbQueryAll<any>(
        `SELECT t.teacher_staff_id, COALESCE(st.full_name, t.teacher_staff_id) as teacher_name,
                COALESCE(st.department, '') as department,
                t.subject_id, COALESCE(sub.name, t.subject_id) as subject_name,
                t.class_section_id, COALESCE(cs.name, t.class_section_id) as section_name,
                COALESCE(cl.name, '') as level_name,
                COALESCE(t.lesson_type, 'theory') as lesson_type,
                t.start_time, t.end_time
         FROM timetables t
         LEFT JOIN staff st ON st.id = t.teacher_staff_id
         LEFT JOIN subjects sub ON sub.id = t.subject_id
         LEFT JOIN class_sections cs ON cs.id = t.class_section_id
         LEFT JOIN class_levels cl ON cl.id = cs.class_level_id
         WHERE t.school_id = ?`,
        [sid]
      );

      const map = new Map<string, {
        teacherStaffId: string;
        teacherName: string;
        department: string;
        totalPeriods: number;
        totalMinutes: number;
        subjects: Set<string>;
        classes: Set<string>;
        practicalPeriods: number;
      }>();

      const toMinutes = (hhmm: string) => {
        const [h, m] = String(hhmm || '08:00').split(':').map((n) => Number(n) || 0);
        return h * 60 + m;
      };

      for (const r of rows) {
        const tid = String(r.teacher_staff_id || '');
        if (!tid) continue;
        if (!map.has(tid)) {
          map.set(tid, {
            teacherStaffId: tid,
            teacherName: String(r.teacher_name || tid),
            department: String(r.department || ''),
            totalPeriods: 0,
            totalMinutes: 0,
            subjects: new Set(),
            classes: new Set(),
            practicalPeriods: 0,
          });
        }
        const entry = map.get(tid)!;
        const dur = Math.max(0, toMinutes(r.end_time) - toMinutes(r.start_time));
        entry.totalPeriods += 1;
        entry.totalMinutes += dur || 45;
        if (r.subject_name) entry.subjects.add(String(r.subject_name));
        const cls = [r.level_name, r.section_name].filter(Boolean).join(' ');
        if (cls) entry.classes.add(cls);
        if (['practical', 'lab', 'workshop'].includes(String(r.lesson_type || '').toLowerCase())) {
          entry.practicalPeriods += 1;
        }
      }

      const teachers = Array.from(map.values())
        .map((e) => ({
          teacherStaffId: e.teacherStaffId,
          teacherName: e.teacherName,
          department: e.department,
          totalPeriods: e.totalPeriods,
          totalHours: Math.round((e.totalMinutes / 60) * 10) / 10,
          subjectCount: e.subjects.size,
          subjects: Array.from(e.subjects),
          classCount: e.classes.size,
          classes: Array.from(e.classes),
          practicalPeriods: e.practicalPeriods,
        }))
        .sort((a, b) => b.totalPeriods - a.totalPeriods);

      res.json({ teachers });
    } catch (err) {
      next(err);
    }
  });

  // Publish draft timetable entries & notify affected teachers/students
  router.post('/timetables/publish', requirePerm('timetable', 'edit'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const { classSectionId, teacherStaffId } = req.body || {};
      const now = new Date().toISOString();
      const clauses = ['school_id = ?'];
      const args: any[] = [now, sid];
      if (classSectionId) {
        clauses.push('class_section_id = ?');
        args.push(classSectionId);
      }
      if (teacherStaffId) {
        clauses.push('teacher_staff_id = ?');
        args.push(teacherStaffId);
      }
      await dbExecute(
        `UPDATE timetables SET is_published = 1, updated_at = ? WHERE ${clauses.join(' AND ')}`,
        args
      );
      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, 'teacher', 'Timetable Published', 'Your updated weekly teaching timetable is now live.', 'timetable', 0, ?)`,
        [`ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, sid, now]
      ).catch(() => {});
      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, 'student', 'Class Timetable Updated', 'Your class weekly timetable has been updated and published.', 'timetable', 0, ?)`,
        [`ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, sid, now]
      ).catch(() => {});
      res.json({ ok: true, publishedAt: now });
    } catch (err) {
      next(err);
    }
  });

  router.get('/timetables/export.pdf', async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const u = req.auth!.user;
      const identity = await resolveTimetableIdentity(req.auth!);

      const isManager = [
        'super_admin',
        'principal',
        'vice_principal',
        'school_admin',
        'academic_coordinator',
        'exam_officer',
        'hod',
        'school_secretary',
      ].includes(u.role) || ['super_admin', 'principal', 'vice_principal', 'school_admin', 'academic_coordinator', 'exam_officer', 'hod'].includes(u.dutyPostCode || '');

      const isStudent = u.role === 'student' || u.dutyPostCode === 'student';
      const isGuardian = u.role === 'guardian' || u.dutyPostCode === 'guardian';

      const requestedMode = String(req.query.mode || '').toLowerCase();
      let mode: 'master' | 'class' | 'teacher' =
        requestedMode === 'teacher' ? 'teacher' : requestedMode === 'class' ? 'class' : 'master';

      let classSectionId = String(req.query.classSectionId || '').trim();
      let teacherStaffId = String(req.query.teacherStaffId || '').trim();
      const requestedStudentId = String(req.query.studentId || '').trim();

      if (isStudent) {
        mode = 'class';
        classSectionId = identity.studentClassSectionId;
        if (!classSectionId) {
          return res.status(404).json({ error: 'No class section is assigned to your student record yet.' });
        }
      } else if (isGuardian) {
        mode = 'class';
        const stuId = requestedStudentId || identity.studentId;
        if (!stuId) {
          return res.status(400).json({ error: 'Select a child to download their class timetable.' });
        }
        const linked = await dbQueryOne<any>(
          `SELECT s.id, s.first_name, s.last_name, s.current_section_id
           FROM students s
           JOIN student_guardians sg ON sg.student_id = s.id
           JOIN guardians g ON g.id = sg.guardian_id
           WHERE s.school_id = ? AND s.id = ? AND (g.user_id = ? OR LOWER(g.email) = LOWER(?))
           LIMIT 1`,
          [sid, stuId, u.id, u.email || '']
        );
        if (!linked?.current_section_id) {
          return res.status(403).json({ error: 'You are not authorized to download this student timetable.' });
        }
        classSectionId = String(linked.current_section_id);
      } else if (!isManager) {
        // Teacher or staff member: default to their own teaching timetable unless viewing a specific class
        if (mode === 'class' && classSectionId) {
          // Allowed to export a class schedule
        } else {
          mode = 'teacher';
          teacherStaffId = teacherStaffId && isManager ? teacherStaffId : identity.teacherStaffId;
          if (!teacherStaffId) {
            return res.status(404).json({ error: 'No staff profile is linked to your login yet. Contact the Vice Principal.' });
          }
        }
      } else {
        if (mode === 'teacher' && !teacherStaffId) {
          if (identity.teacherStaffId) teacherStaffId = identity.teacherStaffId;
          else return res.status(400).json({ error: 'Select a teacher to export their teaching timetable.' });
        }
        if (mode === 'class' && !classSectionId) {
          return res.status(400).json({ error: 'Select a class section to export its timetable.' });
        }
      }

      const clauses: string[] = ['t.school_id = ?'];
      const args: any[] = [sid];
      if (mode === 'teacher' && teacherStaffId) {
        clauses.push('t.teacher_staff_id = ?');
        args.push(teacherStaffId);
      } else if (mode === 'class' && classSectionId) {
        clauses.push('t.class_section_id = ?');
        args.push(classSectionId);
      } else {
        const level = String(req.query.educationLevelCode || '').trim().toLowerCase();
        if (['nursery', 'primary', 'secondary'].includes(level)) {
          clauses.push(`COALESCE(cl.education_level_code, 'secondary') = ?`);
          args.push(level);
        }
      }

      const [school, currentYear, rows, sectionRow, staffRow] = await Promise.all([
        dbQueryOne<any>(`SELECT name, motto FROM schools WHERE id = ?`, [sid]),
        dbQueryOne<any>(`SELECT name FROM academic_years WHERE school_id = ? AND is_current = 1 ORDER BY start_date DESC LIMIT 1`, [sid]),
        dbQueryAll<any>(`${TIMETABLE_SELECT} WHERE ${clauses.join(' AND ')} ${TIMETABLE_ORDER}`, args),
        mode === 'class' && classSectionId
          ? dbQueryOne<any>(
              `SELECT cs.name, cl.name as class_level_name, cl.education_level_code
               FROM class_sections cs
               LEFT JOIN class_levels cl ON cl.id = cs.class_level_id
               WHERE cs.school_id = ? AND cs.id = ?`,
              [sid, classSectionId]
            )
          : Promise.resolve(null),
        mode === 'teacher' && teacherStaffId
          ? dbQueryOne<any>(`SELECT full_name, employee_code, department FROM staff WHERE school_id = ? AND id = ?`, [sid, teacherStaffId])
          : Promise.resolve(null),
      ]);

      let subjectTitle = 'Master School Teaching Timetable';
      let subjectSubtitle = 'Complete weekly schedule across classes';
      let filename = 'Master-Timetable.pdf';

      if (mode === 'class') {
        const classLabel = [sectionRow?.class_level_name, sectionRow?.name].filter(Boolean).join(' - ') || 'Class Section';
        subjectTitle = classLabel;
        subjectSubtitle = `Official weekly class timetable (${sectionRow?.education_level_code ? String(sectionRow.education_level_code).toUpperCase() : 'ALL LEVELS'})`;
        filename = `Timetable-${classLabel.replace(/[^a-zA-Z0-9_-]+/g, '-')}.pdf`;
      } else if (mode === 'teacher') {
        const teacherName = staffRow?.full_name || 'Teacher';
        subjectTitle = teacherName;
        subjectSubtitle = [staffRow?.employee_code, staffRow?.department, 'Weekly Teaching Timetable'].filter(Boolean).join(' | ');
        filename = `Teacher-Timetable-${teacherName.replace(/[^a-zA-Z0-9_-]+/g, '-')}.pdf`;
      }

      const { generateTimetablePdf } = await import('./services/timetablePdfService.ts');
      const pdfBuf = await generateTimetablePdf({
        mode,
        schoolName: String(school?.name || 'School'),
        schoolMotto: String(school?.motto || ''),
        academicYearLabel: String(currentYear?.name || rows[0]?.academic_year_name || 'Current Academic Year'),
        subjectTitle,
        subjectSubtitle,
        entries: rows,
      });

      const inline = req.query.inline === '1' || req.query.inline === 'true';
      res.status(200);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Length', String(pdfBuf.length));
      res.end(pdfBuf);
    } catch (err) {
      next(err);
    }
  });

  router.post('/timetables', requirePerm('timetable', 'create'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const { classSectionId, dayOfWeek, periodNumber, startTime, endTime, subjectId, teacherStaffId, roomNumber, academicYearId } = req.body || {};
      const day = String(dayOfWeek || '').trim();
      const period = Number(periodNumber);
      const start = String(startTime || '08:00').trim();
      const end = String(endTime || '09:00').trim();
      const room = String(roomNumber || '').trim();

      if (!classSectionId || !day || !period || !subjectId || !teacherStaffId) {
        return res.status(400).json({ error: 'Class, day, period, subject, and teacher are all required.' });
      }
      if (!TIMETABLE_DAYS.includes(day)) {
        return res.status(400).json({ error: `Day must be one of: ${TIMETABLE_DAYS.join(', ')}.` });
      }
      if (!Number.isInteger(period) || period < 1 || period > 12) {
        return res.status(400).json({ error: 'Period number must be between 1 and 12.' });
      }
      if (end <= start) {
        return res.status(400).json({ error: 'End time must be after start time.' });
      }

      const [teacherClash, classClash, roomClash, yearRow] = await Promise.all([
        dbQueryOne<any>(
          `SELECT t.id, cs.name as section_name, s.name as subject_name
           FROM timetables t
           LEFT JOIN class_sections cs ON cs.id = t.class_section_id
           LEFT JOIN subjects s ON s.id = t.subject_id
           WHERE t.school_id = ? AND t.day_of_week = ? AND t.period_number = ? AND t.teacher_staff_id = ?`,
          [sid, day, period, teacherStaffId]
        ),
        dbQueryOne<any>(
          `SELECT t.id, st.full_name as teacher_name, s.name as subject_name
           FROM timetables t
           LEFT JOIN staff st ON st.id = t.teacher_staff_id
           LEFT JOIN subjects s ON s.id = t.subject_id
           WHERE t.school_id = ? AND t.day_of_week = ? AND t.period_number = ? AND t.class_section_id = ?`,
          [sid, day, period, classSectionId]
        ),
        room
          ? dbQueryOne<any>(
              `SELECT t.id, cs.name as section_name
               FROM timetables t
               LEFT JOIN class_sections cs ON cs.id = t.class_section_id
               WHERE t.school_id = ? AND t.day_of_week = ? AND t.period_number = ? AND LOWER(t.room_number) = LOWER(?)`,
              [sid, day, period, room]
            )
          : Promise.resolve(null),
        academicYearId
          ? dbQueryOne<any>(`SELECT id FROM academic_years WHERE school_id = ? AND id = ? LIMIT 1`, [sid, academicYearId])
          : dbQueryOne<any>(`SELECT id FROM academic_years WHERE school_id = ? ORDER BY is_current DESC, start_date DESC LIMIT 1`, [sid]),
      ]);

      if (teacherClash) {
        return res.status(409).json({
          error: `Teacher clash: already teaching ${teacherClash.subject_name || 'a class'} in ${teacherClash.section_name || 'another class'} on ${day} Period ${period}.`,
        });
      }
      if (classClash) {
        return res.status(409).json({
          error: `Class clash: this class already has ${classClash.subject_name || 'a lesson'} (${classClash.teacher_name || 'staff'}) on ${day} Period ${period}.`,
        });
      }
      if (roomClash) {
        return res.status(409).json({
          error: `Room clash: Room ${room} is already booked by ${roomClash.section_name || 'another class'} on ${day} Period ${period}.`,
        });
      }

      const id = `tt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const lessonType = ['theory', 'practical', 'lab', 'workshop', 'double'].includes(String(req.body?.lessonType || '').toLowerCase())
        ? String(req.body.lessonType).toLowerCase()
        : 'theory';
      const termId = String(req.body?.termId || '').trim();
      const notes = String(req.body?.notes || '').trim();
      const isPublished = req.body?.isPublished === false || req.body?.isPublished === 0 ? 0 : 1;
      await dbExecute(
        `INSERT INTO timetables (id, school_id, class_section_id, day_of_week, period_number, start_time, end_time, subject_id, teacher_staff_id, room_number, academic_year_id, term_id, lesson_type, notes, is_published, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, sid, classSectionId, day, period, start, end, subjectId, teacherStaffId, room, yearRow?.id || 'current', termId, lessonType, notes, isPublished, new Date().toISOString()]
      );
      res.status(201).json({ id, lessonType, isPublished: Boolean(isPublished) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/timetables/:id', requirePerm('timetable', 'edit'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const existing = await dbQueryOne<any>(`SELECT * FROM timetables WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Timetable slot not found.' });

      const classSectionId = String(req.body?.classSectionId ?? existing.class_section_id).trim();
      const day = String(req.body?.dayOfWeek ?? existing.day_of_week).trim();
      const period = Number(req.body?.periodNumber ?? existing.period_number);
      const start = String(req.body?.startTime ?? existing.start_time).trim();
      const end = String(req.body?.endTime ?? existing.end_time).trim();
      const subjectId = String(req.body?.subjectId ?? existing.subject_id).trim();
      const teacherStaffId = String(req.body?.teacherStaffId ?? existing.teacher_staff_id).trim();
      const room = String(req.body?.roomNumber ?? existing.room_number ?? '').trim();

      if (!TIMETABLE_DAYS.includes(day)) {
        return res.status(400).json({ error: `Day must be one of: ${TIMETABLE_DAYS.join(', ')}.` });
      }
      if (!Number.isInteger(period) || period < 1 || period > 12) {
        return res.status(400).json({ error: 'Period number must be between 1 and 12.' });
      }
      if (end <= start) {
        return res.status(400).json({ error: 'End time must be after start time.' });
      }

      const [teacherClash, classClash, roomClash] = await Promise.all([
        dbQueryOne<any>(
          `SELECT id FROM timetables WHERE school_id = ? AND id != ? AND day_of_week = ? AND period_number = ? AND teacher_staff_id = ?`,
          [sid, req.params.id, day, period, teacherStaffId]
        ),
        dbQueryOne<any>(
          `SELECT id FROM timetables WHERE school_id = ? AND id != ? AND day_of_week = ? AND period_number = ? AND class_section_id = ?`,
          [sid, req.params.id, day, period, classSectionId]
        ),
        room
          ? dbQueryOne<any>(
              `SELECT id FROM timetables WHERE school_id = ? AND id != ? AND day_of_week = ? AND period_number = ? AND LOWER(room_number) = LOWER(?)`,
              [sid, req.params.id, day, period, room]
            )
          : Promise.resolve(null),
      ]);

      if (teacherClash) return res.status(409).json({ error: 'Teacher scheduling clash detected for this day and period.' });
      if (classClash) return res.status(409).json({ error: 'Class scheduling clash detected for this day and period.' });
      if (roomClash) return res.status(409).json({ error: `Room ${room} is already booked for this day and period.` });

      await dbExecute(
        `UPDATE timetables
         SET class_section_id = ?, day_of_week = ?, period_number = ?, start_time = ?, end_time = ?, subject_id = ?, teacher_staff_id = ?, room_number = ?
         WHERE id = ? AND school_id = ?`,
        [classSectionId, day, period, start, end, subjectId, teacherStaffId, room, req.params.id, sid]
      );
      res.json({ updated: true, id: req.params.id });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/timetables/:id', requirePerm('timetable', 'edit'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const existing = await dbQueryOne<any>(`SELECT id FROM timetables WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Timetable slot not found.' });
      await dbExecute(`DELETE FROM timetables WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      res.json({ deleted: true, id: req.params.id });
    } catch (err) {
      next(err);
    }
  });

  // Student Attendance
  router.get('/attendance/students', requireModule('attendance'), requirePerm('attendance', 'view'), async (req, res, next) => {
    try {
      const u = req.auth!.user;
      let rows: any[] = [];
      if (u.role === 'student' || u.dutyPostCode === 'student') {
        rows = await dbQueryAll(
          `SELECT sa.*, s.first_name || ' ' || s.last_name as student_name, s.admission_number
           FROM student_attendance sa JOIN students s ON s.id = sa.student_id
           WHERE sa.school_id = ? AND sa.student_id = ? ORDER BY sa.attendance_date DESC`,
          [req.auth!.schoolId, u.linkedStudentId || '']
        );
      } else if (u.role === 'guardian' || u.dutyPostCode === 'guardian') {
        rows = await dbQueryAll(
          `SELECT sa.*, s.first_name || ' ' || s.last_name as student_name, s.admission_number
           FROM student_attendance sa
           JOIN students s ON s.id = sa.student_id
           JOIN student_guardians sg ON sg.student_id = s.id
           WHERE sa.school_id = ? AND sg.guardian_id = ? ORDER BY sa.attendance_date DESC`,
          [req.auth!.schoolId, u.linkedGuardianId || '']
        );
      } else {
        rows = await dbQueryAll(
          `SELECT sa.*, s.first_name || ' ' || s.last_name as student_name, s.admission_number
           FROM student_attendance sa JOIN students s ON s.id = sa.student_id
           WHERE sa.school_id = ? ORDER BY sa.attendance_date DESC, student_name ASC LIMIT 200`,
          [req.auth!.schoolId]
        );
      }
      res.json({ attendance: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/attendance/students', requireModule('attendance'), requirePerm('attendance', 'create'), async (req, res, next) => {
    try {
      const { studentId, classSectionId, attendanceDate, status, remarks } = req.body || {};
      if (!studentId || !classSectionId || !status) {
        return res.status(400).json({ error: 'Student ID, class section, and status are required.' });
      }
      const dateStr = attendanceDate || new Date().toISOString().slice(0, 10);
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO student_attendance (id, school_id, student_id, class_section_id, attendance_date, status, remarks, recorded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(school_id, student_id, attendance_date) DO UPDATE SET status = excluded.status, remarks = excluded.remarks, recorded_by = excluded.recorded_by`,
        [`satt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, req.auth!.schoolId, studentId, classSectionId, dateStr, status, remarks || '', req.auth!.user.id, now]
      );

      res.status(201).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Lesson Plans & Assignments
  router.get('/lesson-plans', requirePerm('lesson_plans', 'view'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll(
        `SELECT lp.*, sub.name as subject_name, cs.name as section_name
         FROM lesson_plans lp
         LEFT JOIN subjects sub ON sub.id = lp.subject_id
         LEFT JOIN class_sections cs ON cs.id = lp.class_section_id
         WHERE lp.school_id = ? ORDER BY lp.created_at DESC`,
        [req.auth!.schoolId]
      );
      res.json({ lessonPlans: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/lesson-plans', requirePerm('lesson_plans', 'create'), async (req, res, next) => {
    try {
      const { classSectionId, subjectId, title, weekLabel, objectives, contentSummary } = req.body || {};
      if (!classSectionId || !subjectId || !title || !objectives) {
        return res.status(400).json({ error: 'Section, subject, title, and objectives are required.' });
      }
      const id = `lp_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await dbExecute(
        `INSERT INTO lesson_plans (id, school_id, teacher_staff_id, teacher_name, class_section_id, subject_id, title, week_label, objectives, content_summary, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?)`,
        [
          id, req.auth!.schoolId, req.auth!.user.linkedStaffId || req.auth!.user.id, req.auth!.user.displayName,
          classSectionId, subjectId, title, weekLabel || 'Current Week', objectives, contentSummary || '', new Date().toISOString(),
        ]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/lesson-plans/:id', requirePerm('lesson_plans', 'approve'), async (req, res, next) => {
    try {
      const { status } = req.body || {};
      if (!['approved', 'rejected', 'submitted'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status.' });
      }
      await dbExecute('UPDATE lesson_plans SET status = ?, reviewed_by = ? WHERE id = ? AND school_id = ?', [
        status,
        req.auth!.user.displayName,
        req.params.id,
        req.auth!.schoolId,
      ]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/assignments', requireModule('assignments'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll(
        `SELECT a.*, sub.name as subject_name, cs.name as section_name
         FROM assignments a
         LEFT JOIN subjects sub ON sub.id = a.subject_id
         LEFT JOIN class_sections cs ON cs.id = a.class_section_id
         WHERE a.school_id = ? ORDER BY a.due_date ASC`,
        [req.auth!.schoolId]
      );
      res.json({ assignments: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/assignments', requireModule('assignments'), requirePerm('assignments', 'create'), async (req, res, next) => {
    try {
      const { title, subjectId, classSectionId, dueDate, maxScore, description } = req.body || {};
      if (!title || !subjectId || !classSectionId || !dueDate) {
        return res.status(400).json({ error: 'Title, subject, section, and due date are required.' });
      }
      const id = `asg_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await dbExecute(
        `INSERT INTO assignments (id, school_id, title, subject_id, class_section_id, teacher_staff_id, due_date, max_score, description, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)`,
        [
          id, req.auth!.schoolId, title, subjectId, classSectionId,
          req.auth!.user.linkedStaffId || req.auth!.user.id, dueDate, Number(maxScore) || 100, description || '', new Date().toISOString(),
        ]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  // Examinations & Results
  router.get('/examinations', requireModule('examinations'), requirePerm('examinations', 'view'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll(
        `SELECT e.*, sub.name as subject_name, cl.name as class_level_name
         FROM examinations e
         LEFT JOIN subjects sub ON sub.id = e.subject_id
         LEFT JOIN class_levels cl ON cl.id = e.class_level_id
         WHERE e.school_id = ? ORDER BY e.exam_date ASC`,
        [req.auth!.schoolId]
      );
      res.json({ examinations: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/examinations', requireModule('examinations'), requirePerm('examinations', 'create'), async (req, res, next) => {
    try {
      const { name, subjectId, classLevelId, examDate, startTime, hallName, invigilatorName } = req.body || {};
      if (!name || !subjectId || !classLevelId || !examDate || !hallName) {
        return res.status(400).json({ error: 'Exam name, subject, class level, date, and hall are required.' });
      }
      const id = `exm_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await dbExecute(
        `INSERT INTO examinations (id, school_id, name, academic_year_id, period_id, subject_id, class_level_id, exam_date, start_time, hall_name, invigilator_name, status)
         VALUES (?, ?, ?, 'ay_2025', 'term_1', ?, ?, ?, ?, ?, ?, 'scheduled')`,
        [id, req.auth!.schoolId, name, subjectId, classLevelId, examDate, startTime || '09:00', hallName, invigilatorName || '']
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.get('/results', requireModule('results'), requirePerm('results', 'view'), async (req, res, next) => {
    try {
      const u = req.auth!.user;
      const studentIdFilter = req.query.studentId ? String(req.query.studentId).trim() : '';
      const yearIdFilter = req.query.academicYearId ? String(req.query.academicYearId).trim() : '';
      const periodIdFilter = req.query.periodId ? String(req.query.periodId).trim() : '';
      const levelFilter = req.query.level ? String(req.query.level).trim().toLowerCase() : '';
      const extraClauses: string[] = [];
      const extraArgs: any[] = [];
      if (studentIdFilter) { extraClauses.push('r.student_id = ?'); extraArgs.push(studentIdFilter); }
      if (yearIdFilter) { extraClauses.push('r.academic_year_id = ?'); extraArgs.push(yearIdFilter); }
      if (periodIdFilter) { extraClauses.push('r.period_id = ?'); extraArgs.push(periodIdFilter); }
      if (['nursery', 'primary', 'secondary'].includes(levelFilter)) {
        extraClauses.push("COALESCE(s.education_level_code, 'secondary') = ?");
        extraArgs.push(levelFilter);
      }
      const extraSql = extraClauses.length ? ` AND ${extraClauses.join(' AND ')}` : '';

      let rows: any[] = [];
      const baseSql = `SELECT r.*,
            s.first_name || ' ' || s.last_name as student_name,
            s.admission_number,
            COALESCE(s.education_level_code, 'secondary') as education_level_code,
            cl.name as class_level_name,
            COALESCE(sub.name, nla.name, r.subject_id) as subject_name,
            COALESCE(sub.code, nla.code, '') as subject_code,
            ap.name as period_name,
            ay.name as academic_year_name
         FROM student_results r
         JOIN students s ON s.id = r.student_id
         LEFT JOIN class_levels cl ON cl.id = s.current_class_level_id
         LEFT JOIN subjects sub ON sub.id = r.subject_id
         LEFT JOIN nursery_learning_areas nla ON nla.id = r.subject_id
         LEFT JOIN academic_periods ap ON ap.id = r.period_id
         LEFT JOIN academic_years ay ON ay.id = r.academic_year_id`;

      if (u.role === 'student' || u.dutyPostCode === 'student') {
        rows = await dbQueryAll(
          `${baseSql} WHERE r.school_id = ? AND r.student_id = ? AND r.status = 'published'${extraSql} ORDER BY subject_name ASC`,
          [req.auth!.schoolId, u.linkedStudentId || '', ...extraArgs]
        );
      } else if (u.role === 'guardian' || u.dutyPostCode === 'guardian') {
        rows = await dbQueryAll(
          `${baseSql} JOIN student_guardians sg ON sg.student_id = s.id WHERE r.school_id = ? AND sg.guardian_id = ? AND r.status = 'published'${extraSql} ORDER BY s.first_name ASC, subject_name ASC`,
          [req.auth!.schoolId, u.linkedGuardianId || '', ...extraArgs]
        );
      } else {
        rows = await dbQueryAll(`${baseSql} WHERE r.school_id = ?${extraSql} ORDER BY r.updated_at DESC`, [
          req.auth!.schoolId,
          ...extraArgs,
        ]);
      }
      res.json({ results: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/results', requireModule('results'), requirePerm('results', 'create'), async (req, res, next) => {
    try {
      const {
        studentId, subjectId, classSectionId, academicYearId = 'ay_2025', periodId = 'term_1',
        allocationId = null, caScore, examScore, theoryScore = null, practicalScore = null,
        workshopScore = null, projectScore = null, oralScore = null, maxScore = 100,
        manualGradeOverride = '', overrideReason = '', coefficient, teacherRemarks, status,
      } = req.body || {};
      if (!studentId || !subjectId || !classSectionId) {
        return res.status(400).json({ error: 'Student, subject, and class section are required.' });
      }

      const sid = req.auth!.schoolId;
      const student = await dbQueryOne<any>(`SELECT * FROM students WHERE id = ? AND school_id = ?`, [studentId, sid]);
      const alloc = allocationId
        ? await dbQueryOne<any>(`SELECT * FROM class_subject_allocations WHERE id = ? AND school_id = ?`, [allocationId, sid])
        : await dbQueryOne<any>(
            `SELECT * FROM class_subject_allocations WHERE school_id = ? AND academic_year_id = ? AND subject_id = ? AND (class_section_id = ? OR class_level_id = ?) AND status = 'active' LIMIT 1`,
            [sid, academicYearId, subjectId, classSectionId, student?.current_class_level_id || '']
          );

      const resolvedCoeff = Number(alloc?.coefficient || coefficient || 3);
      const effectiveMaxScore = Number(maxScore) > 0 ? Number(maxScore) : 100;
      let ca = Math.max(0, Math.min(effectiveMaxScore, Number(caScore) || 0));
      let exam = Math.max(0, Math.min(effectiveMaxScore, Number(examScore) || 0));
      let total = Math.min(effectiveMaxScore, Math.round((ca + exam) * 100) / 100);

      // Support technical/practical component scoring (0..effectiveMaxScore each weighted by allocation weights)
      const hasComponentScores = theoryScore !== null || practicalScore !== null || workshopScore !== null || projectScore !== null || oralScore !== null;
      if (hasComponentScores) {
        const thW = Number(alloc?.theory_weight ?? 50);
        const prW = Number(alloc?.practical_weight ?? 50);
        const wsW = Number(alloc?.workshop_weight ?? 0);
        const pjW = Number(alloc?.project_weight ?? 0);
        const orW = Number(alloc?.oral_weight ?? 0);
        const th = Math.max(0, Math.min(effectiveMaxScore, Number(theoryScore) || 0));
        const pr = Math.max(0, Math.min(effectiveMaxScore, Number(practicalScore) || 0));
        const ws = Math.max(0, Math.min(effectiveMaxScore, Number(workshopScore) || 0));
        const pj = Math.max(0, Math.min(effectiveMaxScore, Number(projectScore) || 0));
        const orl = Math.max(0, Math.min(effectiveMaxScore, Number(oralScore) || 0));
        const wSum = thW + prW + wsW + pjW + orW;
        if (wSum > 0) {
          total = Math.round(((th * thW + pr * prW + ws * wsW + pj * pjW + orl * orW) / wSum) * 100) / 100;
        }
        ca = Math.round((total * 0.3) * 100) / 100;
        exam = Math.round((total - ca) * 100) / 100;
      }

      const activeScale = await getSchoolActiveGradingScale(
        sid,
        null,
        alloc?.education_system_id || student?.education_system_id || null
      );
      const evaluation = evaluateMarkAgainstScale(total, effectiveMaxScore, activeScale);

      const cleanOverride = String(manualGradeOverride || '').trim();
      if (cleanOverride && !String(overrideReason || '').trim()) {
        return res.status(400).json({ error: 'An audit reason is required when manually overriding a calculated grade.' });
      }

      const grade = cleanOverride || evaluation.gradeLetter;
      const gpa = evaluation.gpaPoint;
      const competencyRemark = evaluation.competencyCode ? `${evaluation.competencyCode}` : '';
      const targetStatus = ['draft', 'submitted'].includes(status) ? status : 'submitted';

      const id = `res_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO student_results (
           id, school_id, student_id, subject_id, class_section_id, academic_year_id, period_id,
           education_system_id, programme_id, trade_id, allocation_id,
           ca_score, exam_score, theory_score, practical_score, workshop_score, project_score, oral_score,
           total_score, max_score, coefficient, grade_letter, gpa_point, competency_remark,
           manual_grade_override, override_reason, override_by, override_at,
           teacher_remarks, status, submitted_by, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(school_id, student_id, subject_id, academic_year_id, period_id) DO UPDATE SET
           ca_score = excluded.ca_score, exam_score = excluded.exam_score,
           theory_score = excluded.theory_score, practical_score = excluded.practical_score,
           workshop_score = excluded.workshop_score, project_score = excluded.project_score, oral_score = excluded.oral_score,
           total_score = excluded.total_score, max_score = excluded.max_score, coefficient = excluded.coefficient,
           grade_letter = excluded.grade_letter, gpa_point = excluded.gpa_point, competency_remark = excluded.competency_remark,
           manual_grade_override = excluded.manual_grade_override, override_reason = excluded.override_reason,
           override_by = excluded.override_by, override_at = excluded.override_at,
           teacher_remarks = excluded.teacher_remarks, status = excluded.status, submitted_by = excluded.submitted_by, updated_at = excluded.updated_at`,
        [
          id, sid, studentId, subjectId, classSectionId, academicYearId, periodId,
          alloc?.education_system_id || student?.education_system_id || null,
          alloc?.programme_id || student?.programme_id || null,
          alloc?.trade_id || student?.trade_id || null,
          alloc?.id || allocationId || null,
          ca, exam,
          theoryScore !== null ? Number(theoryScore) : null,
          practicalScore !== null ? Number(practicalScore) : null,
          workshopScore !== null ? Number(workshopScore) : null,
          projectScore !== null ? Number(projectScore) : null,
          oralScore !== null ? Number(oralScore) : null,
          total, effectiveMaxScore, resolvedCoeff, grade, gpa, competencyRemark,
          cleanOverride, String(overrideReason || '').trim(), cleanOverride ? req.auth!.user.displayName : '', cleanOverride ? now : null,
          teacherRemarks || evaluation.enRemark || '', targetStatus, req.auth!.user.displayName, now,
        ]
      );

      await writeAuditLog({
        schoolId: sid,
        action: cleanOverride ? 'RESULT_MANUAL_GRADE_OVERRIDE' : 'RESULT_RECORDED',
        entityType: 'student_result',
        entityId: `${studentId}:${subjectId}`,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Entered marks (${total}/${effectiveMaxScore}, ${evaluation.percentage}%, coeff ${resolvedCoeff}, Grade ${grade}${cleanOverride ? ` OVERRIDE reason="${overrideReason}"` : ''}, status=${targetStatus}) for student ${studentId}.`,
      });

      res.status(201).json({
        ok: true,
        totalScore: total,
        maxScore: effectiveMaxScore,
        percentage: evaluation.percentage,
        gradeLetter: grade,
        competencyRemark,
        coefficient: resolvedCoeff,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/results/:id/approve', requireModule('results'), requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const { status } = req.body || {};
      if (!['approved', 'published', 'draft'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status.' });
      }
      await dbExecute('UPDATE student_results SET status = ?, approved_by = ?, updated_at = ? WHERE id = ? AND school_id = ?', [
        status, req.auth!.user.displayName, new Date().toISOString(), req.params.id, req.auth!.schoolId,
      ]);
      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'RESULT_STATUS_UPDATED',
        entityType: 'student_result',
        entityId: req.params.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated academic result ${req.params.id} status to '${status}'.`,
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // BURSAR & FINANCE (FEE CATEGORIES, STRUCTURES, RECEIPT TEMPLATES, LEDGER)
  // ============================================================================
  router.get('/finance/fee-categories', requireModule('finance'), requirePerm('finance', 'view'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll(
        `SELECT * FROM fee_categories WHERE school_id = ? ORDER BY name ASC`,
        [req.auth!.schoolId]
      );
      res.json({ feeCategories: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/finance/fee-categories', requireModule('finance'), requirePerm('finance', 'configure'), async (req, res, next) => {
    try {
      const { code, name, categoryType = 'tuition', description = '' } = req.body || {};
      if (!code || !name) return res.status(400).json({ error: 'Category code and name are required.' });
      const id = `fc_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO fee_categories (id, school_id, code, name, category_type, description, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [id, req.auth!.schoolId, String(code).trim().toUpperCase(), String(name).trim(), categoryType, description, now, now]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.get('/finance/fee-structures', requireModule('finance'), requirePerm('finance', 'view'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll<any>(
        `SELECT fs.*, cl.name as class_level_name,
                es.name as education_system_name, ap.name as programme_name,
                sec.name as section_name, tr.name as trade_name, tr.code as trade_code,
                fc.name as fee_category_name
         FROM fee_structures fs
         LEFT JOIN class_levels cl ON cl.id = fs.class_level_id
         LEFT JOIN education_systems es ON es.id = fs.education_system_id
         LEFT JOIN academic_programmes ap ON ap.id = fs.programme_id
         LEFT JOIN academic_sections sec ON sec.id = fs.section_id
         LEFT JOIN technical_trades tr ON tr.id = fs.trade_id
         LEFT JOIN fee_categories fc ON fc.id = fs.fee_category_id
         WHERE fs.school_id = ?
         ORDER BY fs.created_at DESC`,
        [req.auth!.schoolId]
      );
      res.json({
        feeStructures: rows.map((r) => ({
          ...r,
          installmentPolicy: JSON.parse(r.installment_policy_json || '[]'),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/finance/fee-structures', requireModule('finance'), requirePerm('finance', 'create'), async (req, res, next) => {
    try {
      const b = req.body || {};
      if (!b.name || !b.classLevelId || b.tuitionAmount === undefined) {
        return res.status(400).json({ error: 'Name, class level, and tuition amount are required.' });
      }
      const id = `fs_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const targetStatus = ['draft', 'published', 'archived'].includes(b.status) ? b.status : 'published';

      await dbExecute(
        `INSERT INTO fee_structures (
           id, school_id, name, class_level_id, academic_year_id,
           education_system_id, education_type_id, programme_id, section_id, subsection_id, trade_id, fee_category_id,
           registration_fee, re_registration_fee, tuition_amount, lab_fee, exam_fee, practical_fee, workshop_fee,
           development_fee, library_fee, transport_fee, other_fees, currency, installments_allowed,
           installment_policy_json, grace_period_days, late_fee_amount, due_date, student_category, status, published_at, version, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [
          id, req.auth!.schoolId, String(b.name).trim(), b.classLevelId, b.academicYearId || 'ay_2025',
          b.educationSystemId || null, b.educationTypeId || null, b.programmeId || null, b.sectionId || null, b.subsectionId || null, b.tradeId || null, b.feeCategoryId || null,
          Number(b.registrationFee) || 0, Number(b.reRegistrationFee) || 0, Number(b.tuitionAmount) || 0,
          Number(b.labFee) || 0, Number(b.examFee) || 0, Number(b.practicalFee) || 0, Number(b.workshopFee) || 0,
          Number(b.developmentFee) || 0, Number(b.libraryFee) || 0, Number(b.transportFee) || 0, Number(b.otherFees) || 0,
          b.currency || 'XAF', b.installmentsAllowed === false ? 0 : (Number(b.installmentsAllowed) || 3),
          JSON.stringify(Array.isArray(b.installmentPolicy) ? b.installmentPolicy : []),
          Number(b.gracePeriodDays ?? 7), Number(b.lateFeeAmount) || 0, b.dueDate || '', b.studentCategory || 'all',
          targetStatus, targetStatus === 'published' ? now : null, now,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'FEE_STRUCTURE_CREATED',
        entityType: 'fee_structure',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created fee structure '${b.name}' (${b.currency || 'XAF'} ${b.tuitionAmount}, status=${targetStatus}).`,
      });
      res.status(201).json({ id, status: targetStatus });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/finance/fee-structures/:id', requireModule('finance'), requirePerm('finance', 'edit'), async (req, res, next) => {
    try {
      const existing = await dbQueryOne<any>(`SELECT * FROM fee_structures WHERE id = ? AND school_id = ?`, [req.params.id, req.auth!.schoolId]);
      if (!existing) return res.status(404).json({ error: 'Fee structure not found.' });
      const b = req.body || {};
      const nextStatus = b.status ?? existing.status;
      const now = new Date().toISOString();

      await dbExecute(
        `UPDATE fee_structures SET
           name = ?, tuition_amount = ?, registration_fee = ?, re_registration_fee = ?, lab_fee = ?, exam_fee = ?,
           practical_fee = ?, workshop_fee = ?, development_fee = ?, library_fee = ?, transport_fee = ?, other_fees = ?,
           installments_allowed = ?, installment_policy_json = ?, grace_period_days = ?, late_fee_amount = ?, due_date = ?,
           status = ?, published_at = ?, version = version + 1
         WHERE id = ?`,
        [
          b.name ?? existing.name,
          b.tuitionAmount !== undefined ? Number(b.tuitionAmount) : existing.tuition_amount,
          b.registrationFee !== undefined ? Number(b.registrationFee) : existing.registration_fee,
          b.reRegistrationFee !== undefined ? Number(b.reRegistrationFee) : existing.re_registration_fee,
          b.labFee !== undefined ? Number(b.labFee) : existing.lab_fee,
          b.examFee !== undefined ? Number(b.examFee) : existing.exam_fee,
          b.practicalFee !== undefined ? Number(b.practicalFee) : existing.practical_fee,
          b.workshopFee !== undefined ? Number(b.workshopFee) : existing.workshop_fee,
          b.developmentFee !== undefined ? Number(b.developmentFee) : existing.development_fee,
          b.libraryFee !== undefined ? Number(b.libraryFee) : existing.library_fee,
          b.transportFee !== undefined ? Number(b.transportFee) : existing.transport_fee,
          b.otherFees !== undefined ? Number(b.otherFees) : existing.other_fees,
          b.installmentsAllowed !== undefined ? Number(b.installmentsAllowed) : existing.installments_allowed,
          b.installmentPolicy ? JSON.stringify(b.installmentPolicy) : existing.installment_policy_json,
          b.gracePeriodDays !== undefined ? Number(b.gracePeriodDays) : existing.grace_period_days,
          b.lateFeeAmount !== undefined ? Number(b.lateFeeAmount) : existing.late_fee_amount,
          b.dueDate !== undefined ? b.dueDate : existing.due_date,
          nextStatus,
          nextStatus === 'published' && !existing.published_at ? now : existing.published_at,
          existing.id,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/finance/receipt-templates', requireModule('finance'), requirePerm('finance', 'view'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll<any>(
        `SELECT * FROM receipt_templates WHERE school_id = ? ORDER BY language ASC, version DESC, created_at DESC`,
        [req.auth!.schoolId]
      );
      res.json({ templates: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/finance/receipt-templates', requireModule('finance'), requirePerm('finance', 'configure'), async (req, res, next) => {
    try {
      const b = req.body || {};
      if (!b.name) return res.status(400).json({ error: 'Receipt template name is required.' });
      const sid = req.auth!.schoolId;
      const lang = b.language === 'fr' ? 'fr' : 'en';
      const maxVer = await dbQueryOne<{ v: number | string }>(
        `SELECT COALESCE(MAX(version), 0) as v FROM receipt_templates WHERE school_id = ? AND language = ?`,
        [sid, lang]
      );
      const nextVer = Number(maxVer?.v || 0) + 1;
      const id = `rcpt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const activate = b.activate !== false;

      await runInTransaction(async (tx) => {
        if (activate) {
          await tx.execute(`UPDATE receipt_templates SET is_active = 0 WHERE school_id = ? AND language = ?`, [sid, lang]);
        }
        await tx.execute(
          `INSERT INTO receipt_templates (
             id, school_id, name, language, receipt_title, number_prefix, page_size, primary_color, accent_color,
             header_text, footer_text, show_logo, show_motto, show_contacts, show_qr_code, show_signature,
             is_active, version, created_by, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id, sid, String(b.name).trim(), lang,
            b.receiptTitle || (lang === 'fr' ? 'REÇU OFFICIEL DE PAIEMENT DES FRAIS SCOLAIRES' : 'OFFICIAL SCHOOL FEE PAYMENT RECEIPT'),
            b.numberPrefix || (lang === 'fr' ? 'REC' : 'RCP'),
            b.pageSize || 'A4',
            b.primaryColor || '#1e3a8a',
            b.accentColor || '#0f172a',
            b.headerText || '',
            b.footerText || '',
            b.showLogo === false ? 0 : 1,
            b.showMotto === false ? 0 : 1,
            b.showContacts === false ? 0 : 1,
            b.showQrCode === false ? 0 : 1,
            b.showSignature === false ? 0 : 1,
            activate ? 1 : 0,
            nextVer,
            req.auth!.user.id,
            now,
            now,
          ]
        );
      });

      res.status(201).json({ id, version: nextVer });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/finance/receipt-templates/:id/activate', requireModule('finance'), requirePerm('finance', 'configure'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const tpl = await dbQueryOne<any>(`SELECT * FROM receipt_templates WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!tpl) return res.status(404).json({ error: 'Receipt template not found.' });
      await runInTransaction(async (tx) => {
        await tx.execute(`UPDATE receipt_templates SET is_active = 0 WHERE school_id = ? AND language = ?`, [sid, tpl.language]);
        await tx.execute(`UPDATE receipt_templates SET is_active = 1, updated_at = ? WHERE id = ?`, [new Date().toISOString(), tpl.id]);
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/finance/bursar-signatory', requireModule('finance'), requirePerm('finance', 'approve'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const { signatoryName, officialTitle, signatureDataUrl, validFrom, validUntil } = req.body || {};
      if (!signatoryName || !officialTitle || !signatureDataUrl) {
        return res.status(400).json({ error: 'Signatory name, official title, and signature graphic are required.' });
      }
      if (!String(signatureDataUrl).startsWith('data:image/')) {
        return res.status(400).json({ error: 'Signature must be a valid PNG or SVG data URL.' });
      }
      const now = new Date().toISOString();
      const id = `sig_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await runInTransaction(async (tx) => {
        await tx.execute(
          `UPDATE signatory_authorities SET is_authorized = 0, updated_by = ?, updated_at = ? WHERE school_id = ? AND role_slot = 'bursar'`,
          [req.auth!.user.id, now, sid]
        );
        await tx.execute(
          `INSERT INTO signatory_authorities (
             id, school_id, role_slot, signatory_user_id, signatory_name, official_title,
             signature_data_url, is_authorized, valid_from, valid_until, updated_by, updated_at
           ) VALUES (?, ?, 'bursar', ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
          [id, sid, req.auth!.user.id, signatoryName.trim(), officialTitle.trim(), signatureDataUrl, validFrom || now.slice(0, 10), validUntil || null, req.auth!.user.id, now]
        );
      });
      await writeAuditLog({
        schoolId: sid,
        action: 'BURSAR_SIGNATURE_UPDATED',
        entityType: 'signatory_authority',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated active Bursar receipt signature to '${signatoryName}' (${officialTitle}). Historical receipts retain original signature snapshots.`,
      });
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.get('/finance/invoices', requireModule('finance'), requirePerm('finance', 'view'), async (req, res, next) => {
    try {
      const u = req.auth!.user;
      let rows: any[] = [];
      const baseSql = `SELECT i.*, s.first_name || ' ' || s.last_name as student_name, s.admission_number
         FROM invoices i JOIN students s ON s.id = i.student_id`;

      if (u.role === 'student' || u.dutyPostCode === 'student') {
        rows = await dbQueryAll(`${baseSql} WHERE i.school_id = ? AND i.student_id = ? ORDER BY i.created_at DESC`, [
          req.auth!.schoolId,
          u.linkedStudentId || '',
        ]);
      } else if (u.role === 'guardian' || u.dutyPostCode === 'guardian') {
        rows = await dbQueryAll(
          `${baseSql} JOIN student_guardians sg ON sg.student_id = s.id WHERE i.school_id = ? AND sg.guardian_id = ? ORDER BY i.created_at DESC`,
          [req.auth!.schoolId, u.linkedGuardianId || '']
        );
      } else {
        rows = await dbQueryAll(`${baseSql} WHERE i.school_id = ? ORDER BY i.created_at DESC`, [req.auth!.schoolId]);
      }

      res.json({
        invoices: rows.map((r) => ({ ...r, items: JSON.parse(r.items_json || '[]') })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/finance/invoices', requireModule('finance'), requirePerm('finance', 'create'), async (req, res, next) => {
    try {
      const { studentId, description, subtotal, discountTotal, dueDate, currency } = req.body || {};
      if (!studentId || !description || !subtotal) {
        return res.status(400).json({ error: 'Student, description, and subtotal are required.' });
      }
      const curPolicy = await getSchoolCurrencyPolicy(req.auth!.schoolId);
      const requestedCurrency = currency ? String(currency).toUpperCase() : curPolicy.defaultCurrency;
      const finalCurrency =
        curPolicy.multiCurrencyEnabled && curPolicy.allowedCurrencies.includes(requestedCurrency)
          ? requestedCurrency
          : curPolicy.defaultCurrency;

      const sub = Number(subtotal);
      const disc = Math.max(0, Number(discountTotal) || 0);
      const total = Math.max(0, sub - disc);
      const id = `inv_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const invNum = `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO invoices (id, school_id, invoice_number, student_id, academic_year_id, period_id, description, items_json, subtotal, discount_total, total_amount, paid_amount, balance_amount, currency, due_date, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'ay_2025', 'term_1', ?, ?, ?, ?, ?, 0, ?, ?, ?, 'issued', ?, ?)`,
        [
          id, req.auth!.schoolId, invNum, studentId, description,
          JSON.stringify([{ name: description, amount: sub, discount: disc, netAmount: total }]),
          sub, disc, total, total, finalCurrency, dueDate || now.slice(0, 10), now, now,
        ]
      );

      res.status(201).json({ id, invoiceNumber: invNum, currency: finalCurrency });
    } catch (err) {
      next(err);
    }
  });

  // Grant scholarship, exemption, or discount adjustment on an issued invoice
  router.patch('/finance/invoices/:id/adjustment', requireModule('finance'), requirePerm('finance', 'approve'), async (req, res, next) => {
    try {
      const { adjustmentType, amount, reason } = req.body || {};
      const adjAmount = Math.max(0, Number(amount) || 0);
      if (!adjAmount || !reason || String(reason).trim().length < 4) {
        return res.status(400).json({ error: 'Positive adjustment amount and detailed reason (min 4 chars) are required.' });
      }
      const inv = await dbQueryOne<any>('SELECT * FROM invoices WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!inv) return res.status(404).json({ error: 'Invoice not found.' });

      const newDiscount = Math.round((Number(inv.discount_total || 0) + adjAmount) * 100) / 100;
      const newTotal = Math.max(0, Math.round((Number(inv.subtotal) - newDiscount) * 100) / 100);
      if (newTotal < Number(inv.paid_amount || 0) - 0.01) {
        return res.status(400).json({
          error: `Adjustment reduces net total (${newTotal}) below already collected payments (${inv.paid_amount}). Issue an authorized refund first.`,
        });
      }
      const newBalance = Math.max(0, Math.round((newTotal - Number(inv.paid_amount || 0)) * 100) / 100);
      const newStatus = newBalance <= 0 ? 'paid' : Number(inv.paid_amount || 0) > 0 ? 'partially_paid' : 'issued';
      const items = JSON.parse(inv.items_json || '[]');
      items.push({
        name: `${adjustmentType || 'Scholarship / Exemption'}: ${String(reason).trim()}`,
        amount: -adjAmount,
        discount: adjAmount,
        netAmount: -adjAmount,
        approvedBy: req.auth!.user.displayName,
        appliedAt: new Date().toISOString(),
      });
      const now = new Date().toISOString();

      await dbExecute(
        `UPDATE invoices SET items_json = ?, discount_total = ?, total_amount = ?, balance_amount = ?, status = ?, updated_at = ? WHERE id = ?`,
        [JSON.stringify(items), newDiscount, newTotal, newBalance, newStatus, now, inv.id]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'INVOICE_DISCOUNT_ADJUSTMENT',
        entityType: 'invoice',
        entityId: inv.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Applied ${adjustmentType || 'Scholarship/Exemption'} of ${inv.currency} ${adjAmount} to ${inv.invoice_number}. Reason: ${reason}`,
      });

      res.json({ invoice: await dbQueryOne('SELECT * FROM invoices WHERE id = ?', [inv.id]) });
    } catch (err) {
      next(err);
    }
  });

  // Daily, Weekly, Monthly & Channel Financial Summary Report (School Fees Only)
  router.get('/finance/reports/summary', requireModule('finance'), requirePerm('finance', 'view'), async (req, res, next) => {
    try {
      const sid = req.auth!.schoolId;
      const rows = await dbQueryAll<any>(
        `SELECT entry_type, amount, payment_method, approval_status, created_at FROM payments WHERE school_id = ?`,
        [sid]
      );
      const nowMs = Date.now();
      const todayKey = new Date(nowMs).toISOString().slice(0, 10);
      const weekAgoMs = nowMs - 7 * 86_400_000;
      const monthKey = todayKey.slice(0, 7);

      let dailyCollected = 0;
      let weeklyCollected = 0;
      let monthlyCollected = 0;
      let totalRefundsAndReversals = 0;
      const byChannel: Record<string, number> = {};

      for (const r of rows) {
        if ((r.approval_status || 'approved') !== 'approved') continue;
        const amt = Number(r.amount || 0);
        const tsMs = new Date(r.created_at).getTime();
        if (r.entry_type === 'payment') {
          if (String(r.created_at).startsWith(todayKey)) dailyCollected += amt;
          if (tsMs >= weekAgoMs) weeklyCollected += amt;
          if (String(r.created_at).startsWith(monthKey)) monthlyCollected += amt;
          const ch = String(r.payment_method || 'other').toUpperCase();
          byChannel[ch] = Math.round(((byChannel[ch] || 0) + amt) * 100) / 100;
        } else if (r.entry_type === 'reversal' || r.entry_type === 'refund') {
          totalRefundsAndReversals += Math.abs(amt);
        }
      }

      res.json({
        dailyCollected: Math.round(dailyCollected * 100) / 100,
        weeklyCollected: Math.round(weeklyCollected * 100) / 100,
        monthlyCollected: Math.round(monthlyCollected * 100) / 100,
        totalRefundsAndReversals: Math.round(totalRefundsAndReversals * 100) / 100,
        byChannel,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/finance/payments', requireModule('finance'), requirePerm('finance', 'view'), async (req, res, next) => {
    try {
      const u = req.auth!.user;
      let rows: any[] = [];
      const baseSql = `SELECT p.*,
          s.first_name || ' ' || s.last_name as student_name, s.admission_number,
          cl.name as class_level_name, cs.name as class_section_name,
          es.name as education_system_name, es.language as system_language,
          ap.name as programme_name, asec.name as academic_section_name,
          tr.name as trade_name, tr.code as trade_code,
          i.invoice_number, i.description as invoice_description, i.total_amount as invoice_total_amount
         FROM payments p
         JOIN students s ON s.id = p.student_id
         JOIN invoices i ON i.id = p.invoice_id
         LEFT JOIN class_levels cl ON cl.id = s.current_class_level_id
         LEFT JOIN class_sections cs ON cs.id = s.current_section_id
         LEFT JOIN education_systems es ON es.id = s.education_system_id
         LEFT JOIN academic_programmes ap ON ap.id = s.programme_id
         LEFT JOIN academic_sections asec ON asec.id = s.section_id
         LEFT JOIN technical_trades tr ON tr.id = s.trade_id`;

      if (u.role === 'student' || u.dutyPostCode === 'student') {
        rows = await dbQueryAll(`${baseSql} WHERE p.school_id = ? AND p.student_id = ? ORDER BY p.created_at DESC`, [
          req.auth!.schoolId,
          u.linkedStudentId || '',
        ]);
        rows = rows.map(({ internal_review_notes, under_review_by, ...pub }) => pub);
      } else if (u.role === 'guardian' || u.dutyPostCode === 'guardian') {
        rows = await dbQueryAll(
          `${baseSql} JOIN student_guardians sg ON sg.student_id = s.id WHERE p.school_id = ? AND sg.guardian_id = ? ORDER BY p.created_at DESC`,
          [req.auth!.schoolId, u.linkedGuardianId || '']
        );
        rows = rows.map(({ internal_review_notes, under_review_by, ...pub }) => pub);
      } else {
        rows = await dbQueryAll(`${baseSql} WHERE p.school_id = ? ORDER BY p.created_at DESC`, [req.auth!.schoolId]);
      }
      res.json({ payments: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/finance/payments', requireModule('finance'), requirePerm('finance', 'create'), async (req, res, next) => {
    try {
      const { invoiceId, amount, paymentMethod, referenceCode, notes, feeCategoryLabel } = req.body || {};
      const payAmount = Number(amount);
      if (!invoiceId || !payAmount || payAmount <= 0 || !paymentMethod) {
        return res.status(400).json({ error: 'Valid invoice ID, positive amount, and payment method are required.' });
      }

      // Dynamically verify payment method against active platform/school payment_methods table (MoMo, OM, or Super Admin added)
      const normalizedMethod = String(paymentMethod).trim().toLowerCase();
      const methodRow = await dbQueryOne<any>(
        `SELECT * FROM payment_methods WHERE LOWER(code) = ? AND is_enabled = 1 AND (school_id = 'global' OR school_id = ?) LIMIT 1`,
        [normalizedMethod, req.auth!.schoolId]
      );
      if (!methodRow) {
        return res.status(400).json({
          error: `Payment method '${paymentMethod}' is not enabled. Active payment channels are managed by Super Admin (e.g., MoMo, OM).`,
          code: 'PAYMENT_METHOD_DISABLED',
        });
      }

      const cleanRef = String(referenceCode || '').trim();
      if (cleanRef) {
        const dupRef = await dbQueryOne<any>(
          `SELECT id, receipt_number, approval_status FROM payments WHERE school_id = ? AND LOWER(reference_code) = LOWER(?) AND entry_type = 'payment' AND approval_status != 'rejected'`,
          [req.auth!.schoolId, cleanRef]
        );
        if (dupRef) {
          return res.status(409).json({
            error: `Transaction reference '${cleanRef}' has already been used on ${dupRef.receipt_number} (${dupRef.approval_status}). Duplicate receipts are blocked.`,
            code: 'DUPLICATE_TRANSACTION_REF',
          });
        }
      }

      const invoice = await dbQueryOne<any>('SELECT * FROM invoices WHERE id = ? AND school_id = ?', [
        invoiceId,
        req.auth!.schoolId,
      ]);
      if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });
      if (payAmount > Number(invoice.balance_amount) + 0.01) {
        return res.status(400).json({ error: `Payment exceeds remaining balance (${invoice.balance_amount}).` });
      }

      const now = new Date().toISOString();
      const today = now.slice(0, 10);
      const stu = await dbQueryOne<any>(
        `SELECT s.*, es.language as system_language FROM students s LEFT JOIN education_systems es ON es.id = s.education_system_id WHERE s.id = ?`,
        [invoice.student_id]
      );
      const lang = stu?.system_language === 'fr' ? 'fr' : 'en';
      const activeTpl = await dbQueryOne<any>(
        `SELECT * FROM receipt_templates WHERE school_id = ? AND is_active = 1 AND language = ? ORDER BY version DESC LIMIT 1`,
        [req.auth!.schoolId, lang]
      ) || await dbQueryOne<any>(
        `SELECT * FROM receipt_templates WHERE school_id = ? AND is_active = 1 ORDER BY version DESC LIMIT 1`,
        [req.auth!.schoolId]
      );
      const activeBursarSig = await dbQueryOne<any>(
        `SELECT * FROM signatory_authorities WHERE school_id = ? AND role_slot = 'bursar' AND is_authorized = 1 AND valid_from <= ? AND (valid_until IS NULL OR valid_until >= ?) ORDER BY updated_at DESC LIMIT 1`,
        [req.auth!.schoolId, today, today]
      );

      const prefix = activeTpl?.number_prefix || 'RCP';
      const paymentId = `pay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const receiptNumber = `${prefix}-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
      const verifyCode = `VRF-${receiptNumber}`;
      const prevBal = Number(invoice.balance_amount || 0);
      const nextBal = Math.max(0, Math.round((prevBal - payAmount) * 100) / 100);

      const updatedInvoice = await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO payments (
             id, school_id, receipt_number, invoice_id, student_id, entry_type, parent_payment_id,
             amount, currency, payment_method, reference_code, notes, recorded_by_user_id, recorded_by_name,
             verified_by_user_id, approval_status, provider_status, verification_code,
             bursar_signatory_name, bursar_signatory_title, bursar_signature_data_url,
             fee_category_label, previous_balance, remaining_balance, receipt_template_snapshot_json,
             approved_at, created_at
           ) VALUES (?, ?, ?, ?, ?, 'payment', NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', 'confirmed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            paymentId, req.auth!.schoolId, receiptNumber, invoice.id, invoice.student_id,
            payAmount, invoice.currency, methodRow.code, referenceCode || '', notes || '',
            req.auth!.user.id, req.auth!.user.displayName, req.auth!.user.id, verifyCode,
            activeBursarSig?.signatory_name || req.auth!.user.displayName,
            activeBursarSig?.official_title || 'School Bursar',
            activeBursarSig?.signature_data_url || '',
            feeCategoryLabel || invoice.description || 'School Tuition & Fees',
            prevBal,
            nextBal,
            JSON.stringify(activeTpl || {}),
            now, now,
          ]
        );

        const newPaid = Math.round((Number(invoice.paid_amount) + payAmount) * 100) / 100;
        const newBal = Math.max(0, Math.round((Number(invoice.total_amount) - newPaid) * 100) / 100);
        const newStatus = newBal <= 0 ? 'paid' : newPaid > 0 ? 'partially_paid' : 'issued';

        await tx.execute('UPDATE invoices SET paid_amount = ?, balance_amount = ?, status = ?, updated_at = ? WHERE id = ?', [
          newPaid, newBal, newStatus, now, invoice.id,
        ]);

        const instItems = await tx.queryAll<any>(
          `SELECT * FROM installment_items WHERE invoice_id = ? AND status != 'paid' ORDER BY sequence_number ASC`,
          [invoice.id]
        );
        let rem = payAmount;
        for (const item of instItems) {
          if (rem <= 0.009) break;
          const due = Number(item.amount_due || 0);
          const paid = Number(item.amount_paid || 0);
          const needed = Math.max(0, due - paid);
          if (needed <= 0) continue;
          const applied = Math.min(needed, rem);
          const nextPaid = Math.round((paid + applied) * 100) / 100;
          const nextSt = nextPaid >= due - 0.01 ? 'paid' : 'partially_paid';
          await tx.execute(`UPDATE installment_items SET amount_paid = ?, status = ?, updated_at = ? WHERE id = ?`, [
            nextPaid, nextSt, now, item.id,
          ]);
          rem = Math.round((rem - applied) * 100) / 100;
        }

        return tx.queryOne('SELECT * FROM invoices WHERE id = ?', [invoice.id]);
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'PAYMENT_RECORDED',
        entityType: 'payment',
        entityId: paymentId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Recorded payment ${receiptNumber} of ${invoice.currency} ${payAmount} via ${methodRow.name} (${methodRow.code}) against ${invoice.invoice_number}.`,
      });

      res.status(201).json({
        payment: await dbQueryOne('SELECT * FROM payments WHERE id = ?', [paymentId]),
        invoice: updatedInvoice,
      });
    } catch (err) {
      next(err);
    }
  });

  // Authorized immutable reversal entry (never deletes original payment!)
  router.post('/finance/payments/:id/reverse', requireModule('finance'), requirePerm('finance', 'approve'), async (req, res, next) => {
    try {
      const { reason } = req.body || {};
      if (!reason || String(reason).trim().length < 5) {
        return res.status(400).json({ error: 'A detailed reversal reason (min 5 characters) is required.' });
      }

      const orig = await dbQueryOne<any>('SELECT * FROM payments WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!orig) return res.status(404).json({ error: 'Original payment not found.' });
      if (orig.entry_type !== 'payment') {
        return res.status(400).json({ error: 'Only payment entries can be reversed.' });
      }
      const alreadyReversed = await dbQueryOne(
        'SELECT id FROM payments WHERE parent_payment_id = ? AND entry_type = ?',
        [orig.id, 'reversal']
      );
      if (alreadyReversed) {
        return res.status(409).json({ error: 'This payment has already been reversed.' });
      }

      const invoice = await dbQueryOne<any>('SELECT * FROM invoices WHERE id = ?', [orig.invoice_id]);
      const revId = `rev_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const revReceipt = `REV-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
      const now = new Date().toISOString();

      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO payments (id, school_id, receipt_number, invoice_id, student_id, entry_type, parent_payment_id, amount, currency, payment_method, reference_code, notes, recorded_by_user_id, recorded_by_name, verified_by_user_id, created_at)
           VALUES (?, ?, ?, ?, ?, 'reversal', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            revId, req.auth!.schoolId, revReceipt, orig.invoice_id, orig.student_id, orig.id,
            -Math.abs(Number(orig.amount)), orig.currency, orig.payment_method, orig.receipt_number,
            `Reversal of ${orig.receipt_number}: ${reason}`, req.auth!.user.id, req.auth!.user.displayName, req.auth!.user.id, now,
          ]
        );

        const newPaid = Math.max(0, Math.round((Number(invoice.paid_amount) - Number(orig.amount)) * 100) / 100);
        const newBal = Math.round((Number(invoice.total_amount) - newPaid) * 100) / 100;
        const newStatus = newBal <= 0 ? 'paid' : newPaid > 0 ? 'partially_paid' : 'issued';
        await tx.execute('UPDATE invoices SET paid_amount = ?, balance_amount = ?, status = ?, updated_at = ? WHERE id = ?', [
          newPaid, newBal, newStatus, now, invoice.id,
        ]);
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'PAYMENT_REVERSED',
        entityType: 'payment',
        entityId: orig.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Issued immutable reversal ${revReceipt} for ${orig.receipt_number} (${orig.currency} ${orig.amount}). Reason: ${reason}`,
      });

      res.status(201).json({ ok: true, reversalReceipt: revReceipt });
    } catch (err) {
      next(err);
    }
  });

  // Shared loader & strict authorization check for official receipts and submission acknowledgements
  const loadAuthorizedPaymentReceiptData = async (
    req: any,
    res: any,
    opts: { allowUnapproved: boolean; incrementCopyCount: boolean }
  ): Promise<{ payment: any; receiptInput: any; prevCount: number; sid: string; u: any } | null> => {
    const sid = req.auth!.schoolId;
    const u = req.auth!.user;
    const payment = await dbQueryOne<any>(
      `SELECT p.*,
              s.first_name || ' ' || s.last_name as student_name,
              s.admission_number,
              s.current_class_level_id,
              cl.name as class_level_name,
              cs.name as class_section_name,
              es.language as system_language,
              i.invoice_number,
              i.description as invoice_description,
              i.total_amount as invoice_total_amount,
              i.term_id
       FROM payments p
       JOIN students s ON s.id = p.student_id
       JOIN invoices i ON i.id = p.invoice_id
       LEFT JOIN class_levels cl ON cl.id = s.current_class_level_id
       LEFT JOIN class_sections cs ON cs.id = s.current_section_id
       LEFT JOIN education_systems es ON es.id = s.education_system_id
       WHERE p.id = ? AND p.school_id = ?`,
      [req.params.id, sid]
    );
    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
      return null;
    }

    const isStudent = u.role === 'student' || u.dutyPostCode === 'student';
    const isGuardian = u.role === 'guardian' || u.dutyPostCode === 'guardian' || u.dutyPostCode === 'parent';
    if (isStudent) {
      if (String(u.linkedStudentId || '') !== String(payment.student_id)) {
        res.status(403).json({ error: 'You may only download receipts for your own student account.' });
        return null;
      }
    } else if (isGuardian) {
      const linked = await dbQueryOne<any>(
        `SELECT sg.student_id
         FROM student_guardians sg
         JOIN guardians g ON g.id = sg.guardian_id
         WHERE sg.student_id = ? AND (g.id = ? OR g.user_id = ? OR LOWER(g.email) = LOWER(?))
         LIMIT 1`,
        [payment.student_id, u.linkedGuardianId || '', u.id, u.email || '']
      );
      if (!linked) {
        res.status(403).json({ error: 'You are not authorized to download this student receipt.' });
        return null;
      }
    } else {
      const hasFinanceView =
        req.auth?.isPlatformSuperAdmin ||
        Boolean(req.auth?.permissions && hasPermission(req.auth.permissions, 'finance', 'view')) ||
        ['principal', 'school_proprietor', 'head_teacher', 'bursar', 'accountant', 'cashier', 'fees_officer', 'vice_principal'].includes(u.dutyPostCode || u.role);
      if (!hasFinanceView) {
        res.status(403).json({ error: 'Finance authorization required to download this receipt.' });
        return null;
      }
    }

    const isApproved =
      payment.entry_type !== 'payment' || payment.approval_status === 'approved';
    if (!opts.allowUnapproved && !isApproved) {
      res.status(403).json({
        error: 'Official receipts are issued only after Bursar verification and approval.',
        code: 'RECEIPT_NOT_APPROVED',
      });
      return null;
    }

    const today = new Date().toISOString().slice(0, 10);
    const [school, termRow, yearRow, principalSig, stampAsset, logoAsset, guardianRow, siteCfg] = await Promise.all([
      dbQueryOne<any>(`SELECT * FROM schools WHERE id = ?`, [sid]),
      payment.term_id
        ? dbQueryOne<any>(`SELECT name FROM terms WHERE id = ?`, [payment.term_id])
        : Promise.resolve(null),
      dbQueryOne<any>(`SELECT name FROM academic_years WHERE school_id = ? AND is_current = 1 ORDER BY start_date DESC LIMIT 1`, [sid]),
      dbQueryOne<any>(
        `SELECT * FROM signatory_authorities WHERE school_id = ? AND role_slot IN ('principal','head_teacher') AND is_authorized = 1 AND valid_from <= ? AND (valid_until IS NULL OR valid_until >= ?) ORDER BY updated_at DESC LIMIT 1`,
        [sid, today, today]
      ),
      dbQueryOne<any>(
        `SELECT asset_url FROM school_report_assets WHERE school_id = ? AND asset_type = 'school_stamp' AND is_active = 1 ORDER BY updated_at DESC LIMIT 1`,
        [sid]
      ),
      dbQueryOne<any>(
        `SELECT asset_url FROM school_report_assets WHERE school_id = ? AND asset_type = 'logo' AND is_active = 1 ORDER BY updated_at DESC LIMIT 1`,
        [sid]
      ),
      dbQueryOne<any>(
        `SELECT g.full_name, g.phone, g.email FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? ORDER BY sg.is_primary DESC LIMIT 1`,
        [payment.student_id]
      ),
      dbQueryOne<any>(`SELECT website_url, domain FROM public_site_config WHERE id = 'default'`),
    ]);

    let tpl: any = {};
    try {
      tpl = payment.receipt_template_snapshot_json ? JSON.parse(payment.receipt_template_snapshot_json) : {};
    } catch {
      tpl = {};
    }

    const prevCount = Number(payment.duplicate_print_count || 0);
    if (opts.incrementCopyCount && isApproved) {
      await dbExecute(`UPDATE payments SET duplicate_print_count = ? WHERE id = ?`, [prevCount + 1, payment.id]);
    }

    const verifyCode = payment.verification_code || `VRF-${payment.receipt_number}`;
    const baseUrl = String(siteCfg?.website_url || siteCfg?.domain || 'https://krr-global-system.vercel.app').replace(/\/+$/, '');
    const verifyUrl = `${baseUrl}/?view=verify&code=${encodeURIComponent(verifyCode)}`;
    const lang: 'en' | 'fr' = tpl.language === 'fr' || payment.system_language === 'fr' ? 'fr' : 'en';

    let schoolAddress = '';
    if (school?.region || school?.division) {
      schoolAddress = [school.division, school.region, school.country].filter(Boolean).join(', ');
    }

    const resolvedStatus =
      payment.entry_type === 'refund'
        ? 'refunded'
        : payment.entry_type === 'reversal'
          ? 'reversed'
          : String(payment.approval_status || 'pending_bursar_approval');

    const receiptInput = {
      language: lang,
      primaryColor: tpl.primary_color || '#1e3a8a',
      accentColor: tpl.accent_color || '#b45309',
      receiptTitle: isApproved ? tpl.receipt_title || undefined : undefined,
      schoolName: String(school?.name || 'School'),
      schoolMotto: String(school?.motto || ''),
      schoolAddress,
      schoolPhone: String(school?.phone || ''),
      schoolEmail: String(school?.email || ''),
      schoolLogoUrl: String(logoAsset?.asset_url || school?.logo_url || ''),
      schoolStampUrl: isApproved ? String(stampAsset?.asset_url || '') : '',
      receiptNumber: String(payment.receipt_number),
      verificationCode: verifyCode,
      verifyUrl,
      transactionReference: String(payment.reference_code || ''),
      paymentDate: String(payment.approved_at || payment.created_at || today),
      paymentMethod: String(payment.payment_method || ''),
      paymentStatus: resolvedStatus,
      currency: String(payment.currency || school?.default_currency || 'XAF'),
      amountPaid: Number(payment.amount || 0),
      copyNumber: isApproved && prevCount >= 1 ? prevCount : 0,
      studentName: String(payment.student_name || 'Student'),
      admissionNumber: String(payment.admission_number || ''),
      classLabel: [payment.class_level_name, payment.class_section_name].filter(Boolean).join(' - '),
      academicYear: String(yearRow?.name || ''),
      termLabel: String(termRow?.name || ''),
      payerName: String(guardianRow?.full_name || payment.recorded_by_name || ''),
      invoiceNumber: String(payment.invoice_number || ''),
      feeCategory: String(payment.fee_category_label || payment.invoice_description || 'School Tuition & Fees'),
      description: String(payment.notes || payment.invoice_description || ''),
      invoiceTotal: Number(payment.invoice_total_amount || 0),
      previousBalance:
        payment.previous_balance !== null && payment.previous_balance !== undefined
          ? Number(payment.previous_balance)
          : null,
      remainingBalance:
        payment.remaining_balance !== null && payment.remaining_balance !== undefined
          ? Number(payment.remaining_balance)
          : null,
      bursarName: isApproved ? String(payment.bursar_signatory_name || '') : '',
      bursarTitle: isApproved ? String(payment.bursar_signatory_title || '') : '',
      bursarSignatureUrl: isApproved ? String(payment.bursar_signature_data_url || '') : '',
      principalName: isApproved ? String(principalSig?.signatory_name || '') : '',
      principalTitle: isApproved ? String(principalSig?.official_title || '') : '',
      principalSignatureUrl: isApproved ? String(principalSig?.signature_data_url || '') : '',
      footerNote: isApproved
        ? tpl.footer_note || undefined
        : lang === 'fr'
          ? 'Ce document est un accusé de réception de soumission uniquement et ne constitue PAS un reçu officiel. Le reçu QR officiel sera délivré après vérification de l’intendant.'
          : 'This document is a submission acknowledgement only and is NOT an official payment receipt. Official QR receipts unlock only after Bursar verification and approval.',
    };

    return { payment, receiptInput, prevCount, sid, u };
  };

  // Real Server-Generated Official Payment Receipt PDF (Bursar, linked Parent, or Student)
  router.get('/finance/payments/:id/receipt.pdf', requireModule('finance'), async (req, res, next) => {
    try {
      const loaded = await loadAuthorizedPaymentReceiptData(req, res, { allowUnapproved: false, incrementCopyCount: true });
      if (!loaded) return;
      const { payment, receiptInput, prevCount, sid, u } = loaded;
      const { generatePaymentReceiptPdf } = await import('./services/receiptPdfService.ts');
      const pdfBuf = await generatePaymentReceiptPdf(receiptInput);

      await writeAuditLog({
        schoolId: sid,
        action: 'RECEIPT_PDF_DOWNLOADED',
        entityType: 'payment',
        entityId: payment.id,
        actorUserId: u.id,
        actorEmail: u.email,
        actorName: u.displayName,
        actorRole: u.role,
        details: `Downloaded official PDF receipt ${payment.receipt_number} (copy #${prevCount}).`,
      });

      const safeFile = String(payment.receipt_number || 'receipt').replace(/[^a-zA-Z0-9._-]/g, '-');
      const inline = req.query.inline === '1' || req.query.inline === 'true';
      res.status(200);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Receipt-Copy-Number', String(prevCount));
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="Receipt-${safeFile}.pdf"`);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Length', String(pdfBuf.length));
      res.end(pdfBuf);
    } catch (err) {
      next(err);
    }
  });

  // Real Server-Generated Official Payment Receipt Word (.docx)
  router.get('/finance/payments/:id/receipt.docx', requireModule('finance'), async (req, res, next) => {
    try {
      const loaded = await loadAuthorizedPaymentReceiptData(req, res, { allowUnapproved: false, incrementCopyCount: true });
      if (!loaded) return;
      const { payment, receiptInput, prevCount, sid, u } = loaded;
      const { generatePaymentReceiptDocx } = await import('./services/receiptDocxService.ts');
      const docxBuf = await generatePaymentReceiptDocx(receiptInput);

      await writeAuditLog({
        schoolId: sid,
        action: 'RECEIPT_DOCX_DOWNLOADED',
        entityType: 'payment',
        entityId: payment.id,
        actorUserId: u.id,
        actorEmail: u.email,
        actorName: u.displayName,
        actorRole: u.role,
        details: `Downloaded official Word (.docx) receipt ${payment.receipt_number} (copy #${prevCount}).`,
      });

      const safeFile = String(payment.receipt_number || 'receipt').replace(/[^a-zA-Z0-9._-]/g, '-');
      res.status(200);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Receipt-Copy-Number', String(prevCount));
      res.setHeader('Content-Disposition', `attachment; filename="Receipt-${safeFile}.docx"`);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Length', String(docxBuf.length));
      res.end(docxBuf);
    } catch (err) {
      next(err);
    }
  });

  // Non-official Payment Submission Acknowledgement PDF (pending / under review / rejected)
  router.get('/finance/payments/:id/acknowledgement.pdf', requireModule('finance'), async (req, res, next) => {
    try {
      const loaded = await loadAuthorizedPaymentReceiptData(req, res, { allowUnapproved: true, incrementCopyCount: false });
      if (!loaded) return;
      const { payment, receiptInput } = loaded;
      const { generatePaymentReceiptPdf } = await import('./services/receiptPdfService.ts');
      const pdfBuf = await generatePaymentReceiptPdf(receiptInput);

      const safeFile = String(payment.receipt_number || 'acknowledgement').replace(/[^a-zA-Z0-9._-]/g, '-');
      res.status(200);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `attachment; filename="Acknowledgement-${safeFile}.pdf"`);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Length', String(pdfBuf.length));
      res.end(pdfBuf);
    } catch (err) {
      next(err);
    }
  });

  // Non-official Payment Submission Acknowledgement Word (.docx)
  router.get('/finance/payments/:id/acknowledgement.docx', requireModule('finance'), async (req, res, next) => {
    try {
      const loaded = await loadAuthorizedPaymentReceiptData(req, res, { allowUnapproved: true, incrementCopyCount: false });
      if (!loaded) return;
      const { payment, receiptInput } = loaded;
      const { generatePaymentReceiptDocx } = await import('./services/receiptDocxService.ts');
      const docxBuf = await generatePaymentReceiptDocx(receiptInput);

      const safeFile = String(payment.receipt_number || 'acknowledgement').replace(/[^a-zA-Z0-9._-]/g, '-');
      res.status(200);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `attachment; filename="Acknowledgement-${safeFile}.docx"`);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Length', String(docxBuf.length));
      res.end(docxBuf);
    } catch (err) {
      next(err);
    }
  });

  // Strict financial ledger immutability enforcement
  router.delete('/finance/payments/:id', (_req, res) => {
    res.status(405).json({ error: 'Financial payment records are strictly immutable and cannot be deleted. Use authorized reversal workflows.' });
  });

  return router;
}
