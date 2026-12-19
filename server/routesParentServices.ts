import { Router, type Request, type Response } from 'express';
import crypto from 'crypto';
import { dbQueryAll, dbQueryOne, dbExecute, runInTransaction } from './db.ts';
import {
  hashPassword,
  generateOpaqueToken,
  hashToken,
  validatePasswordStrength,
  checkRateLimit,
  writeAuditLog,
  sanitizeUserRow,
} from './security.ts';
import { resolveUserPermissions, serializePermissionMatrix, resolveDutyPostPortal } from './rbac.ts';
import {
  requireAuth,
  requirePasswordChanged,
  requirePerm,
  requireModule,
  getAuthPolicy,
  getInstitutionalGovernance,
  renderAuthTemplate,
} from './routes.ts';
import { storeFileUnified } from './services/storageRouter.ts';
import { extractReportBookletWithGemini } from './services/ocrService.ts';
import { syncInstallmentStatuses } from './services/reminderScheduler.ts';
import { sendTransactionalEmail } from './services/emailService.ts';

function getScopeSchoolId(req: Request): string {
  if (req.auth?.isPlatformSuperAdmin && req.query.schoolId) {
    return String(req.query.schoolId);
  }
  return req.auth!.schoolId;
}

async function getOrCreatePortalConfig(schoolId: string) {
  let row = await dbQueryOne<any>(`SELECT * FROM parent_portal_configs WHERE school_id = ?`, [schoolId]);
  if (!row) {
    const now = new Date().toISOString();
    await dbExecute(
      `INSERT INTO parent_portal_configs (
         school_id, is_enabled, allow_self_registration, require_manual_link_approval,
         allow_partial_installments, allow_report_card_download, require_fee_clearance_for_reports,
         allow_document_requests, allow_booklet_scan, grace_period_days, reminder_offsets_json,
         terms_text, privacy_text, updated_by, updated_at
       ) VALUES (?, 1, 1, 1, 1, 1, 0, 1, 1, 7, ?, ?, ?, 'system', ?)
       ON CONFLICT (school_id) DO NOTHING`,
      [
        schoolId,
        JSON.stringify([30, 14, 7, 3, 0, -3]),
        'Parents agree to provide authentic transaction references for bursary verification.',
        'Student records are private to verified guardians.',
        now,
      ]
    );
    row = await dbQueryOne<any>(`SELECT * FROM parent_portal_configs WHERE school_id = ?`, [schoolId]);
  }
  let reminderOffsets = [30, 14, 7, 3, 0, -3];
  try {
    reminderOffsets = JSON.parse(row.reminder_offsets_json || '[30,14,7,3,0,-3]');
  } catch {
    // keep default
  }
  return { ...row, reminderOffsets };
}

async function resolveGuardianForUser(user: any, schoolId: string) {
  if (user.linkedGuardianId) {
    const g = await dbQueryOne<any>(`SELECT * FROM guardians WHERE id = ? AND school_id = ?`, [
      user.linkedGuardianId,
      schoolId,
    ]);
    if (g) return g;
  }
  let g = await dbQueryOne<any>(`SELECT * FROM guardians WHERE user_id = ? AND school_id = ?`, [
    user.id,
    schoolId,
  ]);
  if (!g && user.email) {
    g = await dbQueryOne<any>(`SELECT * FROM guardians WHERE LOWER(email) = LOWER(?) AND school_id = ?`, [
      user.email,
      schoolId,
    ]);
    if (g && !g.user_id) {
      await dbExecute(`UPDATE guardians SET user_id = ? WHERE id = ?`, [user.id, g.id]);
      await dbExecute(`UPDATE users SET linked_guardian_id = ? WHERE id = ?`, [g.id, user.id]);
    }
  }
  if (!g) {
    const grdId = `grd_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const now = new Date().toISOString();
    await dbExecute(
      `INSERT INTO guardians (id, school_id, full_name, relationship, email, phone, user_id, created_at)
       VALUES (?, ?, ?, 'guardian', ?, ?, ?, ?)`,
      [grdId, schoolId, user.displayName || user.email, user.email, '', user.id, now]
    );
    await dbExecute(`UPDATE users SET linked_guardian_id = ? WHERE id = ?`, [grdId, user.id]);
    g = await dbQueryOne<any>(`SELECT * FROM guardians WHERE id = ?`, [grdId]);
  }
  return g;
}

export function buildParentServicesRouter(): Router {
  const router = Router();

  // ==========================================================================
  // 1. PUBLIC PARENT SELF-REGISTRATION
  // ==========================================================================
  router.get('/public/parent-portal/policy', async (req, res, next) => {
    try {
      const schoolId = String(req.query.schoolId || 'sch_oakridge');
      const [cfg, policy, gov, school, guardianPost] = await Promise.all([
        getOrCreatePortalConfig(schoolId),
        getAuthPolicy(),
        getInstitutionalGovernance(schoolId),
        dbQueryOne<any>(`SELECT name, short_name, motto, email, phone FROM schools WHERE id = ?`, [schoolId]),
        dbQueryOne<any>(`SELECT is_portal_enabled, status FROM duty_posts WHERE school_id = ? AND code = 'guardian'`, [schoolId]),
      ]);
      const guardianPortalEnabled = !guardianPost || (guardianPost.status === 'active' && Boolean(guardianPost.is_portal_enabled));
      res.json({
        schoolId,
        schoolName: school?.name || 'School Campus',
        isEnabled: Boolean(cfg.is_enabled) && guardianPortalEnabled,
        isInstitutionInitialized: gov.isEffectiveInitialized,
        allowSelfRegistration: Boolean(cfg.allow_self_registration) || Boolean(policy.allowSelfRegistration),
        requireEmailVerification: Boolean(policy.requireEmailVerification),
        requireManualParentApproval: Boolean(policy.requireManualParentApproval),
        requireManualLinkApproval: Boolean(cfg.require_manual_link_approval),
        parentRequiredFields: policy.parentRequiredFields,
        passwordPolicy: {
          minPasswordLength: policy.minPasswordLength,
          requireMixedCaseAndDigit: policy.requireMixedCaseAndDigit,
          requireSpecialChar: policy.requireSpecialChar,
        },
        allowPartialInstallments: Boolean(cfg.allow_partial_installments),
        termsText: cfg.terms_text || '',
        privacyText: cfg.privacy_text || '',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/public/parent/register', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      const {
        schoolId = 'sch_oakridge',
        fullName,
        email,
        phone,
        password,
        relationship = 'guardian',
        occupation = '',
        address = '',
        admissionNumber = '',
        dateOfBirth = '',
        language = 'en',
      } = req.body || {};

      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!fullName || !cleanEmail || !password) {
        return res.status(400).json({ error: 'Full name, email, and password are required.' });
      }
      if (!checkRateLimit(`parent_reg:${ip}:${cleanEmail}`, 6, 60_000)) {
        return res.status(429).json({ error: 'Too many registration requests. Please wait a minute.' });
      }

      const school = await dbQueryOne<any>(`SELECT id, name FROM schools WHERE id = ?`, [schoolId]);
      if (!school) return res.status(404).json({ error: 'Selected school not found.' });

      const [cfg, policy, gov, guardianPost] = await Promise.all([
        getOrCreatePortalConfig(schoolId),
        getAuthPolicy(),
        getInstitutionalGovernance(schoolId),
        dbQueryOne<any>(`SELECT is_portal_enabled, status FROM duty_posts WHERE school_id = ? AND code = 'guardian'`, [schoolId]),
      ]);

      if (!gov.isEffectiveInitialized) {
        return res.status(403).json({
          error: 'Institution portal setup has not been initialized yet by Super Admin.',
          code: 'PORTAL_NOT_INITIALIZED',
        });
      }
      if (guardianPost && (guardianPost.status !== 'active' || !guardianPost.is_portal_enabled)) {
        return res.status(403).json({
          error: 'The Parent/Guardian Portal is currently disabled.',
          code: 'PORTAL_DISABLED',
        });
      }
      if (!cfg.is_enabled || (!cfg.allow_self_registration && !policy.allowSelfRegistration)) {
        return res.status(403).json({
          error: 'Parent self-registration is currently disabled by school administration.',
          code: 'PARENT_REGISTRATION_DISABLED',
        });
      }

      // Enforce configurable required fields
      const reqFields = new Set(policy.parentRequiredFields || ['fullName', 'email', 'phone']);
      if (reqFields.has('phone') && !String(phone || '').trim()) {
        return res.status(400).json({ error: 'Phone number is required by institutional registration policy.' });
      }
      if (reqFields.has('occupation') && !String(occupation || '').trim()) {
        return res.status(400).json({ error: 'Occupation is required by institutional registration policy.' });
      }
      if (reqFields.has('address') && !String(address || '').trim()) {
        return res.status(400).json({ error: 'Residential address is required by institutional registration policy.' });
      }
      if (reqFields.has('admissionNumber') && !String(admissionNumber || '').trim()) {
        return res.status(400).json({ error: 'Student admission number is required for guardian registration.' });
      }
      if (reqFields.has('dateOfBirth') && !String(dateOfBirth || '').trim()) {
        return res.status(400).json({ error: 'Student date of birth is required for guardian verification.' });
      }

      const pwdErr = validatePasswordStrength(String(password), policy);
      if (pwdErr) return res.status(400).json({ error: pwdErr });

      const existing = await dbQueryOne<any>(`SELECT id FROM users WHERE LOWER(email) = ?`, [cleanEmail]);
      if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
      }

      const now = new Date().toISOString();
      const userId = `usr_par_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const guardianId = `grd_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const passwordHash = hashPassword(String(password));

      const requireEmailVerif = Boolean(policy.requireEmailVerification);
      const requireManualApproval = Boolean(policy.requireManualParentApproval);
      const initialStatus = requireEmailVerif
        ? 'pending_verification'
        : requireManualApproval
        ? 'pending_approval'
        : 'active';
      const initialEmailVerified = requireEmailVerif ? 0 : 1;

      const rawVerificationToken = requireEmailVerif ? generateOpaqueToken(24) : null;
      const verifExpiresAt = new Date(Date.now() + policy.activationTokenExpiryHours * 60 * 60 * 1000).toISOString();

      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO guardians (id, school_id, full_name, relationship, email, phone, occupation, address, user_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [guardianId, schoolId, String(fullName).trim(), relationship, cleanEmail, String(phone || '').trim(), occupation, address, userId, now]
        );

        await tx.execute(
          `INSERT INTO users (
             id, school_id, email, username, display_name, password_hash, role, duty_post_code,
             additional_roles_json, status, must_change_password, email_verified, linked_guardian_id, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, 'guardian', 'guardian', '[]', ?, 0, ?, ?, ?, ?)`,
          [
            userId,
            schoolId,
            cleanEmail,
            cleanEmail.split('@')[0],
            String(fullName).trim(),
            passwordHash,
            initialStatus,
            initialEmailVerified,
            guardianId,
            now,
            now,
          ]
        );

        if (rawVerificationToken) {
          await tx.execute(
            `INSERT INTO password_reset_tokens (id, user_id, school_id, token_hash, expires_at, requested_by, purpose, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 'email_verification', ?)`,
            [`ver_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, userId, schoolId, hashToken(rawVerificationToken), verifExpiresAt, cleanEmail, now]
          );
        }
      });

      // Strict initial child link attempt using admission_number + date_of_birth (never exposes student PII to caller)
      let linkRequestResult: any = null;
      if (admissionNumber && String(admissionNumber).trim()) {
        const admClean = String(admissionNumber).trim();
        const dobClean = String(dateOfBirth || '').trim();
        const matchedStudent = await dbQueryOne<any>(
          `SELECT id, date_of_birth FROM students WHERE school_id = ? AND LOWER(admission_number) = LOWER(?)`,
          [schoolId, admClean]
        );
        const dobMatched = Boolean(matchedStudent && dobClean && matchedStudent.date_of_birth === dobClean);
        const score = matchedStudent ? (dobMatched ? 100 : 50) : 0;
        const autoApprove = Boolean(
          initialStatus === 'active' &&
          matchedStudent &&
          dobMatched &&
          !cfg.require_manual_link_approval
        );
        const linkStatus = autoApprove ? 'approved' : 'pending_approval';
        const linkId = `plr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

        await dbExecute(
          `INSERT INTO parent_link_requests (
             id, school_id, guardian_user_id, guardian_id, guardian_name, guardian_email, guardian_phone,
             student_id, admission_number, date_of_birth_provided, relationship, verification_method,
             verification_score, status, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admission_and_dob', ?, ?, ?, ?)`,
          [
            linkId,
            schoolId,
            userId,
            guardianId,
            String(fullName).trim(),
            cleanEmail,
            String(phone || '').trim(),
            matchedStudent?.id || null,
            admClean,
            dobClean,
            relationship,
            score,
            linkStatus,
            now,
            now,
          ]
        );

        if (autoApprove && matchedStudent) {
          await dbExecute(
            `INSERT INTO student_guardians (id, school_id, student_id, guardian_id, relationship, is_primary)
             VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING`,
            [`sg_${Date.now()}`, schoolId, matchedStudent.id, guardianId, relationship]
          );
        } else {
          await dbExecute(
            `INSERT INTO notifications (id, school_id, target_role, title, message, category, is_read, created_at)
             VALUES (?, ?, 'super_admin', 'New Parent Link Verification Request', ?, 'parent_portal', 0, ?)`,
            [
              `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
              schoolId,
              `${fullName} registered and requested linking to admission #${admClean} (verification score ${score}%).`,
              now,
            ]
          );
        }
        linkRequestResult = { id: linkId, status: linkStatus, verificationScore: score };
      }

      if (rawVerificationToken) {
        const siteCfg = await dbQueryOne<{ domain: string }>(`SELECT domain FROM public_site_config WHERE id = 'default'`).catch(() => null);
        const baseDomain = (siteCfg?.domain || 'https://krrglobal.online').replace(/\/$/, '');
        const verificationUrl = `${baseDomain}/activate?verifyEmail=${encodeURIComponent(rawVerificationToken)}`;
        const langKey = language === 'fr' ? 'fr' : 'en';
        const tpl = gov.emailTemplates?.parent_verification?.[langKey];
        const subject = tpl?.subject
          ? renderAuthTemplate(tpl.subject, { schoolName: school.name, displayName: String(fullName).trim() })
          : `Verify Your Email — ${school.name}`;
        const text = tpl?.body
          ? renderAuthTemplate(tpl.body, {
              schoolName: school.name,
              displayName: String(fullName).trim(),
              verificationUrl,
              token: rawVerificationToken,
            })
          : `Hello ${String(fullName).trim()},\n\nThank you for registering with ${school.name}.\nPlease verify your email address using this link:\n${verificationUrl}\n\nVerification Token: ${rawVerificationToken}`;

        const mailResult = await sendTransactionalEmail({ to: cleanEmail, subject, text }).catch(() => ({ delivered: false }));

        await writeAuditLog({
          schoolId,
          action: 'PARENT_SELF_REGISTERED_PENDING_VERIFICATION',
          entityType: 'guardian',
          entityId: guardianId,
          actorUserId: userId,
          actorEmail: cleanEmail,
          actorName: String(fullName).trim(),
          actorRole: 'guardian',
          details: `Parent self-registered on ${school.name}; email verification required before portal access.`,
          ipAddress: ip,
        });

        return res.status(201).json({
          requiresEmailVerification: true,
          requiresManualApproval: requireManualApproval,
          status: initialStatus,
          emailDelivered: Boolean((mailResult as any)?.delivered),
          message: 'Registration received. Please check your email to verify your address before signing in.',
          linkRequest: linkRequestResult,
        });
      }

      if (initialStatus === 'pending_approval') {
        await dbExecute(
          `INSERT INTO notifications (id, school_id, target_role, title, message, category, is_read, created_at)
           VALUES (?, ?, 'super_admin', 'New Parent Account Pending Approval', ?, 'parent_portal', 0, ?)`,
          [
            `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            schoolId,
            `${fullName} (${cleanEmail}) registered as a parent/guardian and awaits manual approval.`,
            now,
          ]
        );

        await writeAuditLog({
          schoolId,
          action: 'PARENT_SELF_REGISTERED_PENDING_APPROVAL',
          entityType: 'guardian',
          entityId: guardianId,
          actorUserId: userId,
          actorEmail: cleanEmail,
          actorName: String(fullName).trim(),
          actorRole: 'guardian',
          details: `Parent self-registered on ${school.name}; awaiting manual administrator approval.`,
          ipAddress: ip,
        });

        return res.status(201).json({
          requiresEmailVerification: false,
          requiresManualApproval: true,
          status: initialStatus,
          message: 'Registration submitted and awaiting administrator approval before sign-in.',
          linkRequest: linkRequestResult,
        });
      }

      // Active immediately — issue authenticated session
      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashToken(rawToken);
      const sessionId = `ses_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const expiresAt = new Date(Date.now() + policy.sessionExpiryHours * 60 * 60 * 1000).toISOString();

      await dbExecute(
        `INSERT INTO sessions (id, user_id, school_id, token_hash, ip_address, user_agent, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [sessionId, userId, schoolId, tokenHash, ip, String(req.headers['user-agent'] || '').slice(0, 200), expiresAt, now]
      );

      const userRow = await dbQueryOne<any>(`SELECT * FROM users WHERE id = ?`, [userId]);
      const safeUser = sanitizeUserRow(userRow)!;
      const perms = await resolveUserPermissions(schoolId, safeUser);
      const portalResolution = await resolveDutyPostPortal(schoolId, 'guardian', safeUser);

      await writeAuditLog({
        schoolId,
        action: 'PARENT_SELF_REGISTERED',
        entityType: 'guardian',
        entityId: guardianId,
        actorUserId: userId,
        actorEmail: cleanEmail,
        actorName: String(fullName).trim(),
        actorRole: 'guardian',
        details: `Parent self-registered on ${school.name}${linkRequestResult ? ` with initial child link (${linkRequestResult.status})` : ''}.`,
        ipAddress: ip,
      });

      res.status(201).json({
        token: rawToken,
        user: safeUser,
        permissions: serializePermissionMatrix(perms),
        portalResolution,
        linkRequest: linkRequestResult,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // 2. PARENT SELF-SERVICE DASHBOARD & OPERATIONS
  // ==========================================================================
  router.get('/parent/dashboard', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const u = req.auth!.user;
      const cfg = await getOrCreatePortalConfig(sid);
      if (!cfg.is_enabled && u.role !== 'super_admin' && !req.auth!.isPlatformSuperAdmin) {
        return res.status(403).json({ error: 'Parent Self-Service Portal is currently disabled by school administration.' });
      }

      await syncInstallmentStatuses(sid);
      const guardian = await resolveGuardianForUser(u, sid);

      const children = await dbQueryAll<any>(
        `SELECT s.*, cl.name as class_level_name, cs.name as section_name, cs.class_teacher_name, ay.name as academic_year_name, sg.relationship,
                es.name as education_system_name, es.language as system_language,
                et.name as education_type_name, ap.name as programme_name,
                asec.name as academic_section_name, subsec.name as subsection_name,
                tr.name as trade_name, tr.code as trade_code
         FROM students s
         JOIN student_guardians sg ON sg.student_id = s.id
         LEFT JOIN class_levels cl ON cl.id = s.current_class_level_id
         LEFT JOIN class_sections cs ON cs.id = s.current_section_id
         LEFT JOIN academic_years ay ON ay.id = s.current_academic_year_id
         LEFT JOIN education_systems es ON es.id = s.education_system_id
         LEFT JOIN education_types et ON et.id = s.education_type_id
         LEFT JOIN academic_programmes ap ON ap.id = s.programme_id
         LEFT JOIN academic_sections asec ON asec.id = s.section_id
         LEFT JOIN academic_subsections subsec ON subsec.id = s.subsection_id
         LEFT JOIN technical_trades tr ON tr.id = s.trade_id
         WHERE s.school_id = ? AND sg.guardian_id = ?
         ORDER BY s.first_name ASC`,
        [sid, guardian.id]
      );

      const childIds = children.map((c) => c.id);
      const placeholders = childIds.length > 0 ? childIds.map(() => '?').join(',') : "''";

      const invoices =
        childIds.length > 0
          ? await dbQueryAll<any>(
              `SELECT i.*, s.first_name || ' ' || s.last_name as student_name, s.admission_number
               FROM invoices i JOIN students s ON s.id = i.student_id
               WHERE i.school_id = ? AND i.student_id IN (${placeholders})
               ORDER BY i.created_at DESC`,
              [sid, ...childIds]
            )
          : [];

      const payments =
        childIds.length > 0
          ? await dbQueryAll<any>(
              `SELECT p.*, s.first_name || ' ' || s.last_name as student_name, s.admission_number,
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
               LEFT JOIN technical_trades tr ON tr.id = s.trade_id
               WHERE p.school_id = ? AND p.student_id IN (${placeholders})
               ORDER BY p.created_at DESC`,
              [sid, ...childIds]
            )
          : [];

      const installments =
        childIds.length > 0
          ? await dbQueryAll<any>(
              `SELECT ii.*, ip.plan_title, ip.currency, inv.invoice_number, s.first_name || ' ' || s.last_name as student_name
               FROM installment_items ii
               JOIN installment_plans ip ON ip.id = ii.plan_id
               JOIN invoices inv ON inv.id = ii.invoice_id
               JOIN students s ON s.id = ii.student_id
               WHERE ii.school_id = ? AND ii.student_id IN (${placeholders})
               ORDER BY ii.due_date ASC`,
              [sid, ...childIds]
            )
          : [];

      const results =
        childIds.length > 0
          ? await dbQueryAll<any>(
              `SELECT r.*, s.first_name || ' ' || s.last_name as student_name, sub.name as subject_name, sub.code as subject_code
               FROM student_results r
               JOIN students s ON s.id = r.student_id
               JOIN subjects sub ON sub.id = r.subject_id
               WHERE r.school_id = ? AND r.student_id IN (${placeholders}) AND r.status = 'published'
               ORDER BY sub.name ASC`,
              [sid, ...childIds]
            )
          : [];

      const rawReportCards =
        childIds.length > 0
          ? await dbQueryAll<any>(
              `SELECT irc.*, ap.name as period_name, ay.name as academic_year_name
               FROM issued_report_cards irc
               LEFT JOIN academic_periods ap ON ap.id = irc.period_id
               LEFT JOIN academic_years ay ON ay.id = irc.academic_year_id
               WHERE irc.school_id = ? AND irc.student_id IN (${placeholders}) AND irc.workflow_status = 'approved'
               ORDER BY irc.approved_at DESC`,
              [sid, ...childIds]
            )
          : [];

      const reportCards = rawReportCards.map((rc) => {
        const studentOverdue = installments.some(
          (ins) => ins.student_id === rc.student_id && ins.status === 'overdue'
        );
        const studentHasBalance = invoices.some(
          (inv) => inv.student_id === rc.student_id && Number(inv.balance_amount) > 0.01
        );
        const blockedByFeePolicy = Boolean(cfg.require_fee_clearance_for_reports && (studentOverdue || studentHasBalance));
        return {
          id: rc.id,
          verificationCode: rc.verification_code,
          studentId: rc.student_id,
          studentName: rc.student_name,
          admissionNumber: rc.admission_number,
          classLevelName: rc.class_level_name,
          sectionName: rc.section_name,
          academicYearName: rc.academic_year_name || rc.academic_year_id,
          periodName: rc.period_name || rc.period_id,
          weightedAverage: rc.weighted_average,
          classPositionLabel: rc.class_position_label,
          conductRemark: rc.conduct_remark,
          promotionDecision: rc.promotion_decision,
          nextClassName: rc.next_class_name,
          classTeacherComment: rc.class_teacher_comment,
          principalRemark: rc.principal_remark,
          approvedByName: rc.approved_by_name,
          approvedAt: rc.approved_at,
          blockedByFeePolicy,
          downloadAllowed: Boolean(cfg.allow_report_card_download && !blockedByFeePolicy),
          templateSnapshot: blockedByFeePolicy ? null : JSON.parse(rc.template_snapshot_json || '{}'),
          resultsSnapshot: blockedByFeePolicy ? [] : JSON.parse(rc.results_snapshot_json || '[]'),
          attendanceSnapshot: blockedByFeePolicy ? null : JSON.parse(rc.attendance_snapshot_json || '{}'),
          signaturesApplied: blockedByFeePolicy ? [] : JSON.parse(rc.signatures_applied_json || '[]'),
        };
      });

      const [linkRequests, docRequests, bookletScans, paymentMethods, announcements, notifications, admissions, classLevels, publishedFeeStructures] =
        await Promise.all([
          dbQueryAll(`SELECT * FROM parent_link_requests WHERE school_id = ? AND guardian_user_id = ? ORDER BY created_at DESC`, [sid, u.id]),
          dbQueryAll(`SELECT * FROM document_requests WHERE school_id = ? AND guardian_user_id = ? ORDER BY created_at DESC`, [sid, u.id]),
          dbQueryAll(`SELECT * FROM report_booklet_scans WHERE school_id = ? AND uploaded_by_user_id = ? ORDER BY created_at DESC`, [sid, u.id]),
          dbQueryAll(`SELECT * FROM payment_methods WHERE is_enabled = 1 AND (school_id = 'global' OR school_id = ?) ORDER BY display_order ASC`, [sid]),
          dbQueryAll(`SELECT * FROM announcements WHERE school_id = ? AND audience IN ('all','guardian') ORDER BY created_at DESC LIMIT 20`, [sid]),
          dbQueryAll(`SELECT * FROM notifications WHERE school_id = ? AND (target_user_id = ? OR target_role = 'guardian') ORDER BY created_at DESC LIMIT 30`, [sid, u.id]),
          dbQueryAll(`SELECT * FROM admissions WHERE school_id = ? AND LOWER(guardian_email) = LOWER(?) ORDER BY created_at DESC`, [sid, u.email]),
          dbQueryAll(`SELECT * FROM class_levels WHERE school_id = ? AND status = 'active' ORDER BY numeric_level ASC`, [sid]),
          dbQueryAll<any>(
            `SELECT fs.*, cl.name as class_level_name, es.name as education_system_name, ap.name as programme_name,
                    tr.name as trade_name, tr.code as trade_code, fc.name as fee_category_name
             FROM fee_structures fs
             LEFT JOIN class_levels cl ON cl.id = fs.class_level_id
             LEFT JOIN education_systems es ON es.id = fs.education_system_id
             LEFT JOIN academic_programmes ap ON ap.id = fs.programme_id
             LEFT JOIN technical_trades tr ON tr.id = fs.trade_id
             LEFT JOIN fee_categories fc ON fc.id = fs.fee_category_id
             WHERE fs.school_id = ? AND fs.status = 'published'
             ORDER BY fs.created_at DESC`,
            [sid]
          ),
        ]);

      res.json({
        config: cfg,
        guardian,
        children,
        invoices: invoices.map((inv) => ({ ...inv, items: JSON.parse(inv.items_json || '[]') })),
        payments,
        installments,
        results,
        reportCards,
        linkRequests,
        documentRequests: docRequests,
        bookletScans: bookletScans.map((b: any) => ({
          ...b,
          extracted: JSON.parse(b.extracted_json || '{}'),
          preliminaryAssessment: JSON.parse(b.preliminary_assessment_json || '{}'),
          flags: JSON.parse(b.flags_json || '[]'),
        })),
        paymentMethods,
        announcements,
        notifications,
        admissions,
        classLevels,
        publishedFeeStructures: publishedFeeStructures.map((f) => ({
          ...f,
          installmentPolicy: JSON.parse(f.installment_policy_json || '[]'),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // Strict multi-factor child linking request (never by student name alone!)
  router.post('/parent/link-requests', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const u = req.auth!.user;
      const cfg = await getOrCreatePortalConfig(sid);
      const guardian = await resolveGuardianForUser(u, sid);

      const { admissionNumber, dateOfBirth, relationship = 'guardian' } = req.body || {};
      const admClean = String(admissionNumber || '').trim();
      const dobClean = String(dateOfBirth || '').trim();

      if (!admClean || !dobClean) {
        return res.status(400).json({
          error: 'Both Student Admission Number and Date of Birth are required for multi-factor identity verification.',
        });
      }

      const student = await dbQueryOne<any>(
        `SELECT * FROM students WHERE school_id = ? AND LOWER(admission_number) = LOWER(?)`,
        [sid, admClean]
      );

      if (student) {
        const existingLink = await dbQueryOne<any>(
          `SELECT id FROM student_guardians WHERE student_id = ? AND guardian_id = ?`,
          [student.id, guardian.id]
        );
        if (existingLink) {
          return res.status(409).json({ error: 'This student is already linked to your guardian profile.' });
        }
      }

      const dobMatch = Boolean(student && student.date_of_birth === dobClean);
      const score = student ? (dobMatch ? 100 : 50) : 0;
      const autoApprove = Boolean(student && dobMatch && !cfg.require_manual_link_approval);
      const status = autoApprove ? 'approved' : 'pending_approval';
      const now = new Date().toISOString();
      const id = `plr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

      await dbExecute(
        `INSERT INTO parent_link_requests (
           id, school_id, guardian_user_id, guardian_id, guardian_name, guardian_email, guardian_phone,
           student_id, admission_number, date_of_birth_provided, relationship, verification_method,
           verification_score, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admission_and_dob', ?, ?, ?, ?)`,
        [
          id, sid, u.id, guardian.id, guardian.full_name, guardian.email, guardian.phone || '',
          student?.id || null, admClean, dobClean, relationship, score, status, now, now,
        ]
      );

      if (autoApprove && student) {
        await dbExecute(
          `INSERT INTO student_guardians (id, school_id, student_id, guardian_id, relationship, is_primary)
           VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING`,
          [`sg_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, sid, student.id, guardian.id, relationship]
        );
      } else {
        await dbExecute(
          `INSERT INTO notifications (id, school_id, target_role, title, message, category, is_read, created_at)
           VALUES (?, ?, 'super_admin', 'Parent-Child Link Pending Approval', ?, 'parent_portal', 0, ?)`,
          [
            `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            sid,
            `${guardian.full_name} requested linking to admission #${admClean} (match score: ${score}%).`,
            now,
          ]
        );
      }

      await writeAuditLog({
        schoolId: sid,
        action: 'PARENT_LINK_REQUESTED',
        entityType: 'parent_link_request',
        entityId: id,
        actorUserId: u.id,
        actorEmail: u.email,
        actorName: u.displayName,
        actorRole: u.role,
        details: `Requested child link for admission #${admClean}; status=${status}, score=${score}.`,
      });

      res.status(201).json({ id, status, verificationScore: score });
    } catch (err) {
      next(err);
    }
  });

  // Parent Remote Payment Submission -> enters 'pending_bursar_approval' (NEVER updates invoice paid balance until Bursar approves!)
  router.post('/parent/payments/submit', requireAuth, requireModule('finance'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const u = req.auth!.user;
      const cfg = await getOrCreatePortalConfig(sid);
      const guardian = await resolveGuardianForUser(u, sid);

      const { invoiceId, amount, paymentMethod, referenceCode, payerPhone, notes } = req.body || {};
      const payAmount = Number(amount);
      const cleanRef = String(referenceCode || '').trim();

      if (!invoiceId || !payAmount || payAmount <= 0 || !paymentMethod || !cleanRef) {
        return res.status(400).json({
          error: 'Invoice, positive payment amount, active payment channel (MoMo/OM), and transaction reference are required.',
        });
      }

      const invoice = await dbQueryOne<any>(
        `SELECT i.*
         FROM invoices i
         JOIN student_guardians sg ON sg.student_id = i.student_id
         WHERE i.id = ? AND i.school_id = ? AND sg.guardian_id = ?`,
        [invoiceId, sid, guardian.id]
      );
      if (!invoice) {
        return res.status(404).json({ error: 'Invoice not found for your linked students.' });
      }
      if (payAmount > Number(invoice.balance_amount) + 0.01) {
        return res.status(400).json({ error: `Submitted amount exceeds remaining invoice balance (${invoice.balance_amount}).` });
      }
      if (!cfg.allow_partial_installments && payAmount < Number(invoice.balance_amount) - 0.01) {
        return res.status(400).json({
          error: 'Partial installment payments are currently disabled by school finance policy. Please settle full invoice balance.',
        });
      }

      const methodRow = await dbQueryOne<any>(
        `SELECT * FROM payment_methods WHERE LOWER(code) = LOWER(?) AND is_enabled = 1 AND (school_id = 'global' OR school_id = ?) LIMIT 1`,
        [String(paymentMethod).trim(), sid]
      );
      if (!methodRow) {
        return res.status(400).json({ error: `Payment channel '${paymentMethod}' is not enabled.` });
      }

      const dupRef = await dbQueryOne<any>(
        `SELECT id, approval_status FROM payments WHERE school_id = ? AND LOWER(reference_code) = LOWER(?) AND approval_status != 'rejected'`,
        [sid, cleanRef]
      );
      if (dupRef) {
        return res.status(409).json({
          error: `Transaction reference '${cleanRef}' has already been submitted (${dupRef.approval_status}). Duplicate references are blocked.`,
        });
      }

      const paymentId = `pay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const ackRef = `ACK-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
      const now = new Date().toISOString();
      const noteText = [
        notes ? String(notes).trim() : '',
        payerPhone ? `Payer Phone: ${String(payerPhone).trim()}` : '',
        'Submitted via Parent Portal — awaiting Bursar verification',
      ]
        .filter(Boolean)
        .join(' | ');

      await dbExecute(
        `INSERT INTO payments (
           id, school_id, receipt_number, invoice_id, student_id, entry_type, parent_payment_id,
           amount, currency, payment_method, reference_code, notes, recorded_by_user_id, recorded_by_name,
           verified_by_user_id, approval_status, provider_status, provider_tx_id, verification_code,
           duplicate_print_count, submitted_by_user_id, created_at
         ) VALUES (?, ?, ?, ?, ?, 'payment', NULL, ?, ?, ?, ?, ?, ?, ?, NULL, 'pending_bursar_approval', 'pending_provider_confirmation', ?, '', 0, ?, ?)`,
        [
          paymentId,
          sid,
          ackRef,
          invoice.id,
          invoice.student_id,
          payAmount,
          invoice.currency,
          methodRow.code,
          cleanRef,
          noteText,
          u.id,
          u.displayName,
          cleanRef,
          u.id,
          now,
        ]
      );

      // Notify Bursar for manual/webhook reconciliation
      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, 'bursar', 'Remote Parent Fee Payment Pending Verification', ?, 'finance_verification', 0, ?)`,
        [
          `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          sid,
          `${u.displayName} submitted ${invoice.currency} ${payAmount} via ${methodRow.name} (Ref: ${cleanRef}) for ${invoice.invoice_number}.`,
          now,
        ]
      );

      await writeAuditLog({
        schoolId: sid,
        action: 'PARENT_PAYMENT_SUBMITTED',
        entityType: 'payment',
        entityId: paymentId,
        actorUserId: u.id,
        actorEmail: u.email,
        actorName: u.displayName,
        actorRole: u.role,
        details: `Submitted pending fee payment ${ackRef} (${invoice.currency} ${payAmount}, ${methodRow.code}, ref ${cleanRef}). Awaiting Bursar approval.`,
      });

      const created = await dbQueryOne<any>(`SELECT * FROM payments WHERE id = ?`, [paymentId]);
      res.status(201).json({
        payment: created,
        acknowledgementOnly: true,
        message: 'Payment Acknowledgement recorded. Official QR receipt will be issued once verified by the School Bursar.',
      });
    } catch (err) {
      next(err);
    }
  });

  // Remote Admission Application from Parent Portal
  router.post('/parent/admissions', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const u = req.auth!.user;
      const guardian = await resolveGuardianForUser(u, sid);
      const { applicantName, dateOfBirth, gender, targetClassLevelId, notes, bookletScanId } = req.body || {};

      if (!applicantName || !dateOfBirth || !gender || !targetClassLevelId) {
        return res.status(400).json({ error: 'Applicant name, date of birth, gender, and target class level are required.' });
      }

      const id = `adm_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const appNum = `APP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO admissions (id, school_id, application_number, applicant_name, date_of_birth, gender, target_class_level_id, guardian_name, guardian_email, guardian_phone, stage, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?)`,
        [
          id,
          sid,
          appNum,
          String(applicantName).trim(),
          dateOfBirth,
          gender,
          targetClassLevelId,
          guardian.full_name,
          guardian.email,
          guardian.phone || '',
          notes || 'Submitted remotely via Parent Portal',
          now,
          now,
        ]
      );

      if (bookletScanId) {
        await dbExecute(
          `UPDATE report_booklet_scans SET admission_id = ?, updated_at = ? WHERE id = ? AND uploaded_by_user_id = ?`,
          [id, now, bookletScanId, u.id]
        );
      }

      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, 'school_secretary', 'New Remote Admission Application', ?, 'admissions', 0, ?)`,
        [
          `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          sid,
          `Parent ${guardian.full_name} submitted application ${appNum} for ${applicantName}.`,
          now,
        ]
      );

      res.status(201).json({ id, applicationNumber: appNum, stage: 'submitted' });
    } catch (err) {
      next(err);
    }
  });

  // Parent Document Requests
  router.post('/parent/document-requests', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const u = req.auth!.user;
      const cfg = await getOrCreatePortalConfig(sid);
      if (!cfg.allow_document_requests) {
        return res.status(403).json({ error: 'Parent document requests are disabled by school policy.' });
      }

      const guardian = await resolveGuardianForUser(u, sid);
      const { studentId, documentType, purpose, notes } = req.body || {};
      if (!studentId || !documentType || !purpose) {
        return res.status(400).json({ error: 'Linked student, document type, and purpose are required.' });
      }

      const child = await dbQueryOne<any>(
        `SELECT s.* FROM students s JOIN student_guardians sg ON sg.student_id = s.id
         WHERE s.id = ? AND s.school_id = ? AND sg.guardian_id = ?`,
        [studentId, sid, guardian.id]
      );
      if (!child) return res.status(403).json({ error: 'You may only request documents for your linked children.' });

      const id = `drq_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const requestNumber = `DRQ-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO document_requests (
           id, school_id, request_number, student_id, student_name, guardian_user_id,
           guardian_name, document_type, purpose, notes, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?)`,
        [
          id, sid, requestNumber, child.id, `${child.first_name} ${child.last_name}`,
          u.id, guardian.full_name, String(documentType).trim(), String(purpose).trim(), notes || '', now, now,
        ]
      );

      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, 'school_secretary', 'New Parent Document Request', ?, 'documents', 0, ?)`,
        [
          `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          sid,
          `${guardian.full_name} requested '${documentType}' for ${child.first_name} ${child.last_name} (${requestNumber}).`,
          now,
        ]
      );

      res.status(201).json({ id, requestNumber, status: 'submitted' });
    } catch (err) {
      next(err);
    }
  });

  // Report Booklet OCR Upload & Scan (Parent or Officer)
  router.post('/parent/report-booklets/scan', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const u = req.auth!.user;
      const cfg = await getOrCreatePortalConfig(sid);
      if ((u.role === 'guardian' || u.dutyPostCode === 'guardian') && !cfg.allow_booklet_scan) {
        return res.status(403).json({ error: 'Report booklet scanning is currently disabled by school administration.' });
      }

      const { studentId, admissionId, fileName, mimeType, base64Content } = req.body || {};
      if (!fileName || !mimeType || !base64Content) {
        return res.status(400).json({ error: 'Booklet fileName, mimeType, and base64Content are required.' });
      }
      if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
        return res.status(400).json({ error: 'Only PDF, JPEG, PNG, and WEBP report booklet files are supported.' });
      }

      const scanId = `rbk_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const stored = await storeFileUnified({
        schoolId: sid,
        originalName: fileName,
        mimeType,
        base64Content,
        entityType: 'report_booklet',
        entityId: scanId,
        accessLevel: 'private',
        ownerUserId: u.id,
      });

      const ocr = await extractReportBookletWithGemini({
        base64Content,
        mimeType,
        fileName,
      });

      // Strict identity matching: NEVER match by name alone! Require explicit admissionNumber + DOB OR explicit linked studentId
      let matchedStudentId: string | null = studentId || null;
      const flags = [...ocr.flags];
      if (!matchedStudentId && ocr.extracted.admissionNumber && ocr.extracted.dateOfBirth) {
        const stu = await dbQueryOne<any>(
          `SELECT id FROM students WHERE school_id = ? AND LOWER(admission_number) = LOWER(?) AND date_of_birth = ?`,
          [sid, ocr.extracted.admissionNumber.trim(), ocr.extracted.dateOfBirth.trim()]
        );
        if (stu) matchedStudentId = stu.id;
      }
      if (!matchedStudentId && ocr.extracted.studentName) {
        flags.push('Student name detected by OCR was NOT auto-linked; requires admission number + DOB or officer review.');
      }

      // Preliminary assessment (clearly marked as unverified preliminary metrics)
      const numericTotals = ocr.extracted.subjects
        .map((s) => s.totalScore)
        .filter((n): n is number => typeof n === 'number');
      const computedAvg =
        ocr.extracted.overallAverage ??
        (numericTotals.length > 0
          ? Math.round((numericTotals.reduce((a, b) => a + b, 0) / numericTotals.length) * 10) / 10
          : null);

      const assessment = {
        verifiedByOfficer: false,
        subjectCountDetected: ocr.extracted.subjects.length,
        preliminaryAverage: computedAvg,
        recommendedStanding:
          computedAvg === null
            ? 'Pending manual transcription & academic officer evaluation'
            : computedAvg >= 80
              ? 'Strong Academic Standing (Preliminary — Unverified)'
              : computedAvg >= 50
                ? 'Standard Passing Standing (Preliminary — Unverified)'
                : 'Academic Assessment / Placement Review Recommended',
        aiAvailable: ocr.aiAvailable,
        modelUsed: ocr.modelUsed,
      };

      const scanStatus = 'awaiting_verification';
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO report_booklet_scans (
           id, school_id, student_id, admission_id, uploaded_by_user_id, uploaded_by_name,
           file_id, file_name, mime_type, extracted_json, ocr_confidence, matched_student_id,
           preliminary_assessment_json, flags_json, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          scanId,
          sid,
          matchedStudentId,
          admissionId || null,
          u.id,
          u.displayName,
          stored.id,
          stored.originalFilename,
          mimeType,
          JSON.stringify(ocr.extracted),
          ocr.confidence,
          matchedStudentId,
          JSON.stringify(assessment),
          JSON.stringify(Array.from(new Set(flags))),
          scanStatus,
          now,
          now,
        ]
      );

      await writeAuditLog({
        schoolId: sid,
        action: 'REPORT_BOOKLET_SCANNED',
        entityType: 'report_booklet_scan',
        entityId: scanId,
        actorUserId: u.id,
        actorEmail: u.email,
        actorName: u.displayName,
        actorRole: u.role,
        details: `Uploaded report booklet '${stored.originalFilename}' (OCR confidence ${Math.round(ocr.confidence * 100)}%). Status: ${scanStatus}.`,
      });

      res.status(201).json({
        id: scanId,
        fileId: stored.id,
        status: scanStatus,
        ocrConfidence: ocr.confidence,
        extracted: ocr.extracted,
        preliminaryAssessment: assessment,
        flags: Array.from(new Set(flags)),
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // 3. SUPER ADMIN & OFFICER MANAGEMENT ENDPOINTS
  // ==========================================================================
  router.get('/admin/parent-portal/config', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const cfg = await getOrCreatePortalConfig(sid);
      res.json({ config: cfg });
    } catch (err) {
      next(err);
    }
  });

  router.put('/admin/parent-portal/config', requireAuth, requirePerm('administration', 'manage'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const b = req.body || {};
      const offsets = Array.isArray(b.reminderOffsets)
        ? b.reminderOffsets.map((n: any) => Number(n)).filter((n: number) => !Number.isNaN(n))
        : [30, 14, 7, 3, 0, -3];
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO parent_portal_configs (
           school_id, is_enabled, allow_self_registration, require_manual_link_approval,
           allow_partial_installments, allow_report_card_download, require_fee_clearance_for_reports,
           allow_document_requests, allow_booklet_scan, grace_period_days, reminder_offsets_json,
           terms_text, privacy_text, updated_by, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (school_id) DO UPDATE SET
           is_enabled = excluded.is_enabled,
           allow_self_registration = excluded.allow_self_registration,
           require_manual_link_approval = excluded.require_manual_link_approval,
           allow_partial_installments = excluded.allow_partial_installments,
           allow_report_card_download = excluded.allow_report_card_download,
           require_fee_clearance_for_reports = excluded.require_fee_clearance_for_reports,
           allow_document_requests = excluded.allow_document_requests,
           allow_booklet_scan = excluded.allow_booklet_scan,
           grace_period_days = excluded.grace_period_days,
           reminder_offsets_json = excluded.reminder_offsets_json,
           terms_text = excluded.terms_text,
           privacy_text = excluded.privacy_text,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`,
        [
          sid,
          b.isEnabled === false || b.is_enabled === 0 ? 0 : 1,
          b.allowSelfRegistration === false || b.allow_self_registration === 0 ? 0 : 1,
          b.requireManualLinkApproval === false || b.require_manual_link_approval === 0 ? 0 : 1,
          b.allowPartialInstallments === false || b.allow_partial_installments === 0 ? 0 : 1,
          b.allowReportCardDownload === false || b.allow_report_card_download === 0 ? 0 : 1,
          b.requireFeeClearanceForReports === true || b.require_fee_clearance_for_reports === 1 ? 1 : 0,
          b.allowDocumentRequests === false || b.allow_document_requests === 0 ? 0 : 1,
          b.allowBookletScan === false || b.allow_booklet_scan === 0 ? 0 : 1,
          Math.max(0, Number(b.gracePeriodDays ?? b.grace_period_days ?? 7)),
          JSON.stringify(offsets),
          String(b.termsText ?? b.terms_text ?? ''),
          String(b.privacyText ?? b.privacy_text ?? ''),
          req.auth!.user.email,
          now,
        ]
      );

      await writeAuditLog({
        schoolId: sid,
        action: 'PARENT_PORTAL_POLICY_UPDATED',
        entityType: 'parent_portal_config',
        entityId: sid,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: 'Updated Parent Self-Service Portal rules, reminder offsets, and clearance policy.',
      });

      res.json({ ok: true, config: await getOrCreatePortalConfig(sid) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/parent-portal/overview', requireAuth, requirePerm('administration', 'view'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const cfg = await getOrCreatePortalConfig(sid);
      const [parents, linkRequests, pendingPayments, approvedRemotePayments, docRequests, booklets] = await Promise.all([
        dbQueryAll<any>(
          `SELECT u.id, u.email, u.display_name, u.status, u.last_login_at, u.created_at, g.id as guardian_id, g.phone,
                  (SELECT CAST(COUNT(*) AS INTEGER) FROM student_guardians sg WHERE sg.guardian_id = g.id) as linked_children_count
           FROM users u
           LEFT JOIN guardians g ON g.id = u.linked_guardian_id
           WHERE u.school_id = ? AND (u.role = 'guardian' OR u.duty_post_code = 'guardian')
           ORDER BY u.created_at DESC`,
          [sid]
        ),
        dbQueryAll<any>(
          `SELECT plr.*, s.first_name || ' ' || s.last_name as matched_student_name, s.date_of_birth as student_dob
           FROM parent_link_requests plr
           LEFT JOIN students s ON s.id = plr.student_id
           WHERE plr.school_id = ?
           ORDER BY plr.created_at DESC`,
          [sid]
        ),
        dbQueryOne<{ c: number | string }>(
          `SELECT CAST(COUNT(*) AS INTEGER) as c FROM payments WHERE school_id = ? AND approval_status = 'pending_bursar_approval'`,
          [sid]
        ),
        dbQueryOne<{ c: number | string }>(
          `SELECT CAST(COUNT(*) AS INTEGER) as c FROM payments WHERE school_id = ? AND submitted_by_user_id IS NOT NULL AND approval_status = 'approved'`,
          [sid]
        ),
        dbQueryOne<{ c: number | string }>(
          `SELECT CAST(COUNT(*) AS INTEGER) as c FROM document_requests WHERE school_id = ?`,
          [sid]
        ),
        dbQueryOne<{ c: number | string }>(
          `SELECT CAST(COUNT(*) AS INTEGER) as c FROM report_booklet_scans WHERE school_id = ?`,
          [sid]
        ),
      ]);

      res.json({
        config: cfg,
        parents,
        linkRequests,
        analytics: {
          registeredParents: parents.length,
          activeParents: parents.filter((p) => p.status === 'active').length,
          pendingLinkRequests: linkRequests.filter((l) => l.status === 'pending_approval').length,
          approvedLinks: linkRequests.filter((l) => l.status === 'approved').length,
          pendingRemotePayments: Number(pendingPayments?.c || 0),
          approvedRemotePayments: Number(approvedRemotePayments?.c || 0),
          documentRequests: Number(docRequests?.c || 0),
          scannedBooklets: Number(booklets?.c || 0),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/parent-links/:id', requireAuth, requirePerm('administration', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { action, studentId, reviewNotes } = req.body || {};
      if (!['approve', 'reject', 'revoke'].includes(action)) {
        return res.status(400).json({ error: 'Action must be approve, reject, or revoke.' });
      }

      const linkReq = await dbQueryOne<any>(
        `SELECT * FROM parent_link_requests WHERE id = ? AND school_id = ?`,
        [req.params.id, sid]
      );
      if (!linkReq) return res.status(404).json({ error: 'Link request not found.' });

      const targetStudentId = studentId || linkReq.student_id;
      const now = new Date().toISOString();

      if (action === 'approve') {
        if (!targetStudentId) {
          return res.status(400).json({ error: 'Valid studentId must be resolved before approving link.' });
        }
        await dbExecute(
          `INSERT INTO student_guardians (id, school_id, student_id, guardian_id, relationship, is_primary)
           VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING`,
          [`sg_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, sid, targetStudentId, linkReq.guardian_id, linkReq.relationship || 'guardian']
        );
        await dbExecute(
          `UPDATE parent_link_requests SET status = 'approved', student_id = ?, reviewed_by = ?, review_notes = ?, updated_at = ? WHERE id = ?`,
          [targetStudentId, req.auth!.user.displayName, reviewNotes || 'Verified & Approved', now, linkReq.id]
        );
        await dbExecute(
          `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
           VALUES (?, ?, ?, 'guardian', 'Child Link Approved', ?, 'parent_portal', 0, ?)`,
          [
            `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            sid,
            linkReq.guardian_user_id,
            `Your link request for admission #${linkReq.admission_number} has been approved.`,
            now,
          ]
        );
      } else {
        if (action === 'revoke' && targetStudentId) {
          await dbExecute(`DELETE FROM student_guardians WHERE student_id = ? AND guardian_id = ?`, [
            targetStudentId,
            linkReq.guardian_id,
          ]);
        }
        const nextStatus = action === 'revoke' ? 'revoked' : 'rejected';
        await dbExecute(
          `UPDATE parent_link_requests SET status = ?, reviewed_by = ?, review_notes = ?, updated_at = ? WHERE id = ?`,
          [nextStatus, req.auth!.user.displayName, reviewNotes || '', now, linkReq.id]
        );
      }

      await writeAuditLog({
        schoolId: sid,
        action: `PARENT_LINK_${action.toUpperCase()}`,
        entityType: 'parent_link_request',
        entityId: linkReq.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `${action} parent link for ${linkReq.guardian_name} -> admission #${linkReq.admission_number}.`,
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/parents/:userId/status', requireAuth, requirePerm('administration', 'manage'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { status } = req.body || {};
      if (!['active', 'suspended'].includes(status)) {
        return res.status(400).json({ error: 'Status must be active or suspended.' });
      }
      await dbExecute(
        `UPDATE users SET status = ?, updated_at = ? WHERE id = ? AND school_id = ? AND (role = 'guardian' OR duty_post_code = 'guardian')`,
        [status, new Date().toISOString(), req.params.userId, sid]
      );
      if (status === 'suspended') {
        await dbExecute(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`, [
          new Date().toISOString(),
          req.params.userId,
        ]);
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Document Requests Queue (Secretary / Admin)
  router.get('/document-requests', requireAuth, requirePerm('documents', 'view'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const rows = await dbQueryAll<any>(
        `SELECT dr.*, f.original_filename as fulfilled_file_name
         FROM document_requests dr
         LEFT JOIN files f ON f.id = dr.fulfilled_file_id
         WHERE dr.school_id = ?
         ORDER BY dr.created_at DESC`,
        [sid]
      );
      res.json({ requests: rows });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/document-requests/:id', requireAuth, requirePerm('documents', 'manage'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { status, resolutionNotes, fileName, mimeType, base64Content, existingFileId } = req.body || {};
      if (!['in_review', 'fulfilled', 'rejected'].includes(status)) {
        return res.status(400).json({ error: 'Status must be in_review, fulfilled, or rejected.' });
      }

      const row = await dbQueryOne<any>(`SELECT * FROM document_requests WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!row) return res.status(404).json({ error: 'Document request not found.' });

      let fulfilledFileId: string | null = existingFileId || row.fulfilled_file_id || null;
      if (base64Content && fileName && mimeType) {
        const stored = await storeFileUnified({
          schoolId: sid,
          originalName: fileName,
          mimeType,
          base64Content,
          entityType: 'document_request_fulfillment',
          entityId: row.id,
          accessLevel: 'private',
          ownerUserId: req.auth!.user.id,
        });
        fulfilledFileId = stored.id;
      }

      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE document_requests SET status = ?, fulfilled_file_id = ?, handled_by = ?, resolution_notes = ?, updated_at = ?
         WHERE id = ? AND school_id = ?`,
        [status, fulfilledFileId, req.auth!.user.displayName, resolutionNotes || '', now, row.id, sid]
      );

      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, ?, 'guardian', ?, ?, 'documents', 0, ?)`,
        [
          `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          sid,
          row.guardian_user_id,
          `Document Request ${row.request_number} Updated`,
          `Your request for '${row.document_type}' (${row.student_name}) is now ${status}. ${resolutionNotes || ''}`,
          now,
        ]
      );

      res.json({ ok: true, fulfilledFileId });
    } catch (err) {
      next(err);
    }
  });

  // Booklet OCR Officer Verification Queue (Secretary / Principal / Admissions)
  router.get('/admissions/booklets', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const rows = await dbQueryAll<any>(
        `SELECT * FROM report_booklet_scans WHERE school_id = ? ORDER BY created_at DESC`,
        [sid]
      );
      res.json({
        booklets: rows.map((b) => ({
          ...b,
          extracted: JSON.parse(b.extracted_json || '{}'),
          preliminaryAssessment: JSON.parse(b.preliminary_assessment_json || '{}'),
          flags: JSON.parse(b.flags_json || '[]'),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admissions/booklets/:id/verify', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { status, matchedStudentId, correctedExtracted, reviewNotes } = req.body || {};
      if (!['verified', 'rejected', 'academic_assessment_pending', 'placement_approved'].includes(status)) {
        return res.status(400).json({ error: 'Invalid verification status.' });
      }
      const row = await dbQueryOne<any>(`SELECT * FROM report_booklet_scans WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!row) return res.status(404).json({ error: 'Booklet scan not found.' });

      const now = new Date().toISOString();
      const nextExtracted = correctedExtracted ? JSON.stringify(correctedExtracted) : row.extracted_json;
      const existingAssess = JSON.parse(row.preliminary_assessment_json || '{}');
      existingAssess.verifiedByOfficer = status === 'verified' || status === 'placement_approved';

      await dbExecute(
        `UPDATE report_booklet_scans
         SET status = ?, matched_student_id = ?, extracted_json = ?, preliminary_assessment_json = ?,
             reviewed_by = ?, review_notes = ?, updated_at = ?
         WHERE id = ?`,
        [
          status,
          matchedStudentId ?? row.matched_student_id,
          nextExtracted,
          JSON.stringify(existingAssess),
          req.auth!.user.displayName,
          reviewNotes || '',
          now,
          row.id,
        ]
      );

      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, ?, 'guardian', 'Report Booklet Verification Updated', ?, 'admissions', 0, ?)`,
        [
          `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          sid,
          row.uploaded_by_user_id,
          `Uploaded booklet '${row.file_name}' review status: ${status}. ${reviewNotes || ''}`,
          now,
        ]
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
