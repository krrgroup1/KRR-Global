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
import { storeFileUnified, getSignedOrLocalAccess } from './services/storageRouter.ts';
import { extractReportBookletWithGemini } from './services/ocrService.ts';
import { syncInstallmentStatuses } from './services/reminderScheduler.ts';
import { sendTransactionalEmail, resolveSmtpConfig } from './services/emailService.ts';
import { issueMathChallenge, verifyAndConsumeMathChallenge } from './services/mathChallengeService.ts';

const PAYMENT_EVIDENCE_ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

async function recordParentVerifHistory(params: {
  schoolId: string;
  userId: string;
  eventType: string;
  fromStatus?: string;
  toStatus: string;
  channel?: string;
  actorUserId?: string;
  actorName?: string;
  reason?: string;
  metadata?: Record<string, any>;
}) {
  try {
    await dbExecute(
      `INSERT INTO parent_verification_history (
         id, school_id, user_id, event_type, from_status, to_status, channel,
         actor_user_id, actor_name, reason, metadata_json, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        `pvh_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        params.schoolId,
        params.userId,
        params.eventType,
        params.fromStatus || '',
        params.toStatus,
        params.channel || '',
        params.actorUserId || '',
        params.actorName || '',
        params.reason || '',
        JSON.stringify(params.metadata || {}),
        new Date().toISOString(),
      ]
    );
  } catch {
    // Non-fatal if migration hasn't run yet
  }
}

async function recordPaymentStatusHistory(params: {
  schoolId: string;
  paymentId: string;
  fromStatus?: string;
  toStatus: string;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  reason?: string;
  internalNotes?: string;
}) {
  try {
    await dbExecute(
      `INSERT INTO payment_status_history (
         id, school_id, payment_id, from_status, to_status, actor_user_id,
         actor_name, actor_role, reason, internal_notes, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        `psh_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        params.schoolId,
        params.paymentId,
        params.fromStatus || '',
        params.toStatus,
        params.actorUserId,
        params.actorName,
        params.actorRole,
        params.reason || '',
        params.internalNotes || '',
        new Date().toISOString(),
      ]
    );
  } catch {
    // Non-fatal if migration hasn't run yet
  }
}

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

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
  // 0. PUBLIC MATHEMATICAL ANTI-BOT CHALLENGE
  // ==========================================================================
  router.get('/public/security/math-challenge', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      if (!checkRateLimit(`math_issue:${ip}`, 30, 60_000)) {
        return res.status(429).json({ error: 'Too many security questions requested. Please wait a minute.' });
      }
      const purpose = String(req.query.purpose || 'general').trim().slice(0, 48);
      const lang = req.query.lang === 'fr' ? 'fr' : 'en';
      const issued = await issueMathChallenge({ purpose, ipAddress: ip, lang });
      res.json(issued);
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // 1. PUBLIC PARENT SELF-REGISTRATION
  // ==========================================================================
  router.get('/public/parent-portal/policy', async (req, res, next) => {
    try {
      const schoolId = String(req.query.schoolId || '');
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
        schoolId = '',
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
        mathChallengeId = '',
        mathChallengeAnswer = '',
      } = req.body || {};

      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!fullName || !cleanEmail || !password) {
        return res.status(400).json({ error: 'Full name, email, and password are required.' });
      }
      if (!checkRateLimit(`parent_reg:${ip}:${cleanEmail}`, 6, 60_000)) {
        return res.status(429).json({ error: 'Too many registration requests. Please wait a minute.' });
      }

      // Mandatory server-side mathematical anti-bot verification
      const mathCheck = await verifyAndConsumeMathChallenge({
        challengeId: String(mathChallengeId || ''),
        answer: String(mathChallengeAnswer ?? ''),
        purpose: 'parent_register',
      });
      if (!mathCheck.ok) {
        return res.status(400).json({
          error: mathCheck.error || 'Mathematical anti-bot verification failed.',
          code: mathCheck.code || 'MATH_CHALLENGE_FAILED',
        });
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

      // Always require verification before school approval; NEVER auto-approve parent accounts on registration!
      const requireEmailVerif = true;
      const requireManualApproval = Boolean(policy.requireManualParentApproval !== false);
      const initialStatus = 'pending_verification';
      const initialEmailVerified = 0;

      const rawVerificationToken = generateOpaqueToken(24);
      const rawOtpCode = generateSixDigitOtp();
      const verifExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO guardians (id, school_id, full_name, relationship, email, phone, occupation, address, user_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [guardianId, schoolId, String(fullName).trim(), relationship, cleanEmail, String(phone || '').trim(), occupation, address, userId, now]
        );

        await tx.execute(
          `INSERT INTO users (
             id, school_id, email, username, display_name, password_hash, role, duty_post_code,
             additional_roles_json, status, must_change_password, email_verified, phone_verified,
             verification_status, approval_status, phone, linked_guardian_id, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, 'guardian', 'guardian', '[]', ?, 0, ?, 0, 'pending_verification', 'pending_approval', ?, ?, ?, ?)`,
          [
            userId,
            schoolId,
            cleanEmail,
            cleanEmail.split('@')[0],
            String(fullName).trim(),
            passwordHash,
            initialStatus,
            initialEmailVerified,
            String(phone || '').trim(),
            guardianId,
            now,
            now,
          ]
        );

        await tx.execute(
          `INSERT INTO password_reset_tokens (id, user_id, school_id, token_hash, expires_at, requested_by, purpose, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'email_verification', ?)`,
          [`ver_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, userId, schoolId, hashToken(rawVerificationToken), verifExpiresAt, cleanEmail, now]
        );

        await tx.execute(
          `INSERT INTO verification_otps (
             id, user_id, school_id, channel, destination, code_hash, token_hash,
             attempts, max_attempts, resend_count, last_sent_at, expires_at, used_at, created_at
           ) VALUES (?, ?, ?, 'email', ?, ?, ?, 0, 5, 0, ?, ?, NULL, ?)`,
          [
            `otp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            userId,
            schoolId,
            cleanEmail,
            hashToken(`${userId}:${rawOtpCode}`),
            hashToken(rawVerificationToken),
            now,
            otpExpiresAt,
            now,
          ]
        );
      });

      await recordParentVerifHistory({
        schoolId,
        userId,
        eventType: 'REGISTERED',
        fromStatus: '',
        toStatus: 'PENDING_VERIFICATION',
        channel: 'email',
        actorUserId: userId,
        actorName: String(fullName).trim(),
        reason: 'Parent self-registered with mathematical anti-bot verification passed.',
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
        const autoApprove = false;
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

      const { getPrimaryDomain } = await import('./services/domainConfigService.ts');
      const baseDomain = await getPrimaryDomain();
      const verificationUrl = `${baseDomain}/activate?verifyEmail=${encodeURIComponent(rawVerificationToken)}`;
      const smtpCfg = await resolveSmtpConfig().catch(() => ({ configured: false }));
      const langKey = language === 'fr' ? 'fr' : 'en';
      const subject =
        langKey === 'fr'
          ? `Code de vérification (${rawOtpCode}) — ${school.name}`
          : `Verify Your Email (${rawOtpCode}) — ${school.name}`;
      const text =
        langKey === 'fr'
          ? `Bonjour ${String(fullName).trim()},\n\nMerci pour votre inscription auprès de ${school.name}.\n\nVotre code de vérification à 6 chiffres (valide 15 min) : ${rawOtpCode}\n\nOu cliquez sur ce lien sécurisé :\n${verificationUrl}\n\nNote : La vérification de l'e-mail ne valide pas encore l'accès. Votre compte restera en attente d'approbation par l'administration de l'école.`
          : `Hello ${String(fullName).trim()},\n\nThank you for registering with ${school.name}.\n\nYour 6-digit email verification code (valid for 15 minutes): ${rawOtpCode}\n\nOr click this secure link:\n${verificationUrl}\n\nNote: Email verification confirms your contact address. After verification, your account will remain pending approval by school administration.`;

      const mailResult = await sendTransactionalEmail({ to: cleanEmail, subject, text }).catch(() => ({
        delivered: false,
      }));
      const emailDelivered = Boolean((mailResult as any)?.delivered);

      await writeAuditLog({
        schoolId,
        action: 'PARENT_SELF_REGISTERED_PENDING_VERIFICATION',
        entityType: 'guardian',
        entityId: guardianId,
        actorUserId: userId,
        actorEmail: cleanEmail,
        actorName: String(fullName).trim(),
        actorRole: 'guardian',
        details: `Parent self-registered on ${school.name}. Email OTP issued (delivered=${emailDelivered}). Separate school approval required after verification.`,
        ipAddress: ip,
      });

      return res.status(201).json({
        requiresEmailVerification: true,
        requiresManualApproval: requireManualApproval,
        status: 'PENDING_VERIFICATION',
        verificationStatus: 'PENDING_VERIFICATION',
        approvalStatus: 'PENDING_APPROVAL',
        smtpConfigured: Boolean(smtpCfg?.configured),
        emailDelivered,
        smsConfigured: false,
        smsDelivered: false,
        message: emailDelivered
          ? 'Registration received. Enter the 6-digit verification code sent to your email. After verification, your account will wait for school administrator approval.'
          : 'Registration received, but email delivery is not configured on this server (SMTP missing). Please ask the school administrator to configure SMTP or verify your address.',
        linkRequest: linkRequestResult,
      });
    } catch (err) {
      next(err);
    }
  });

  // Verify 6-digit Email OTP — transitions PENDING_VERIFICATION -> VERIFIED_PENDING_APPROVAL (NEVER auto-approves!)
  router.post('/public/parent/verify-otp', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      const email = String(req.body?.email || '').trim().toLowerCase();
      const otpCode = String(req.body?.otpCode || '').trim().replace(/\s+/g, '');

      if (!email || !/^\d{6}$/.test(otpCode)) {
        return res.status(400).json({ error: 'Please provide your registered email and 6-digit verification code.' });
      }
      if (!checkRateLimit(`parent_otp_verify:${ip}:${email}`, 10, 60_000)) {
        return res.status(429).json({ error: 'Too many verification attempts. Please wait a minute.' });
      }

      const user = await dbQueryOne<any>(
        `SELECT id, school_id, email, display_name, status, email_verified, role
         FROM users WHERE LOWER(email) = ? AND (role = 'guardian' OR duty_post_code = 'guardian') LIMIT 1`,
        [email]
      );
      if (!user) {
        return res.status(400).json({ error: 'Invalid or expired verification code.' });
      }
      if (user.email_verified === 1) {
        return res.json({
          ok: true,
          alreadyVerified: true,
          status: 'VERIFIED_PENDING_APPROVAL',
          message: 'Your email is already verified. Your account status is controlled by school administration.',
        });
      }

      const otpRow = await dbQueryOne<any>(
        `SELECT * FROM verification_otps WHERE user_id = ? AND channel = 'email' AND used_at IS NULL ORDER BY created_at DESC LIMIT 1`,
        [user.id]
      );
      if (!otpRow) {
        return res.status(400).json({ error: 'No active verification code found. Please click Resend Code.' });
      }
      const now = new Date().toISOString();
      if (otpRow.expires_at <= now) {
        return res.status(400).json({ error: 'Verification code expired. Please click Resend Code.' });
      }
      if (Number(otpRow.attempts || 0) >= Number(otpRow.max_attempts || 5)) {
        return res.status(429).json({ error: 'Too many incorrect attempts. Please request a new verification code.' });
      }

      const expectedHash = String(otpRow.code_hash || '');
      const providedHash = hashToken(`${user.id}:${otpCode}`);
      const matches =
        expectedHash.length === providedHash.length &&
        crypto.timingSafeEqual(Buffer.from(expectedHash), Buffer.from(providedHash));

      if (!matches) {
        await dbExecute(`UPDATE verification_otps SET attempts = attempts + 1 WHERE id = ?`, [otpRow.id]);
        const left = Math.max(0, Number(otpRow.max_attempts || 5) - (Number(otpRow.attempts || 0) + 1));
        return res.status(400).json({
          error: `Incorrect verification code. ${left} attempt${left === 1 ? '' : 's'} remaining.`,
        });
      }

      await runInTransaction(async (tx) => {
        await tx.execute(`UPDATE verification_otps SET used_at = ? WHERE id = ?`, [now, otpRow.id]);
        if (otpRow.token_hash) {
          await tx.execute(`UPDATE password_reset_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL`, [
            now,
            otpRow.token_hash,
          ]);
        }
        await tx.execute(
          `UPDATE users
           SET email_verified = 1,
               status = 'pending_approval',
               verification_status = 'verified',
               approval_status = 'pending_approval',
               updated_at = ?
           WHERE id = ?`,
          [now, user.id]
        );
      });

      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, 'super_admin', 'Verified Parent Awaiting Approval', ?, 'parent_portal', 0, ?)`,
        [
          `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          user.school_id,
          `${user.display_name} (${user.email}) verified their email and is now awaiting school approval.`,
          now,
        ]
      ).catch(() => {});

      await recordParentVerifHistory({
        schoolId: user.school_id,
        userId: user.id,
        eventType: 'EMAIL_VERIFIED',
        fromStatus: 'PENDING_VERIFICATION',
        toStatus: 'VERIFIED_PENDING_APPROVAL',
        channel: 'email',
        actorUserId: user.id,
        actorName: user.display_name,
        reason: '6-digit email OTP verified successfully. Account awaits school administration approval.',
      });

      await writeAuditLog({
        schoolId: user.school_id,
        action: 'PARENT_EMAIL_OTP_VERIFIED',
        entityType: 'user',
        entityId: user.id,
        actorUserId: user.id,
        actorEmail: user.email,
        actorName: user.display_name,
        actorRole: 'guardian',
        details: 'Verified email OTP; status transitioned to pending_approval (separate school approval still required).',
        ipAddress: ip,
      });

      res.json({
        ok: true,
        status: 'VERIFIED_PENDING_APPROVAL',
        verificationStatus: 'VERIFIED',
        approvalStatus: 'PENDING_APPROVAL',
        message: 'Email verified! Your account is now pending school administrator approval. You will be notified once approved.',
      });
    } catch (err) {
      next(err);
    }
  });

  // Resend 6-digit Email OTP with 60s cooldown & anti-enumeration response
  router.post('/public/parent/resend-otp', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      const email = String(req.body?.email || '').trim().toLowerCase();
      const lang = req.body?.language === 'fr' ? 'fr' : 'en';
      if (!email) {
        return res.status(400).json({ error: 'Email address is required.' });
      }
      if (!checkRateLimit(`parent_otp_resend:${ip}:${email}`, 5, 60_000)) {
        return res.status(429).json({ error: 'Please wait before requesting another verification code.' });
      }

      const neutral = {
        ok: true,
        message: 'If this email has a pending verification request, a new 6-digit code has been sent.',
      };

      const user = await dbQueryOne<any>(
        `SELECT u.id, u.school_id, u.email, u.display_name, u.email_verified, s.name as school_name
         FROM users u
         LEFT JOIN schools s ON s.id = u.school_id
         WHERE LOWER(u.email) = ? AND (u.role = 'guardian' OR u.duty_post_code = 'guardian') LIMIT 1`,
        [email]
      );
      if (!user || user.email_verified === 1) {
        return res.json(neutral);
      }

      const lastOtp = await dbQueryOne<any>(
        `SELECT * FROM verification_otps WHERE user_id = ? AND channel = 'email' ORDER BY created_at DESC LIMIT 1`,
        [user.id]
      );
      if (lastOtp && lastOtp.last_sent_at) {
        const elapsed = Date.now() - new Date(lastOtp.last_sent_at).getTime();
        if (elapsed < 60_000) {
          const waitSec = Math.ceil((60_000 - elapsed) / 1000);
          return res.status(429).json({
            error: `Please wait ${waitSec} seconds before requesting a new code.`,
            retryAfterSec: waitSec,
          });
        }
      }

      const now = new Date().toISOString();
      const rawOtpCode = generateSixDigitOtp();
      const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      await dbExecute(`UPDATE verification_otps SET used_at = ? WHERE user_id = ? AND channel = 'email' AND used_at IS NULL`, [
        now,
        user.id,
      ]);
      await dbExecute(
        `INSERT INTO verification_otps (
           id, user_id, school_id, channel, destination, code_hash, token_hash,
           attempts, max_attempts, resend_count, last_sent_at, expires_at, used_at, created_at
         ) VALUES (?, ?, ?, 'email', ?, ?, '', 0, 5, ?, ?, ?, NULL, ?)`,
        [
          `otp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
          user.id,
          user.school_id,
          user.email,
          hashToken(`${user.id}:${rawOtpCode}`),
          Number(lastOtp?.resend_count || 0) + 1,
          now,
          otpExpiresAt,
          now,
        ]
      );

      const schoolName = user.school_name || 'School';
      const mailResult = await sendTransactionalEmail({
        to: user.email,
        subject: lang === 'fr' ? `Nouveau code de vérification (${rawOtpCode}) — ${schoolName}` : `New Verification Code (${rawOtpCode}) — ${schoolName}`,
        text:
          lang === 'fr'
            ? `Bonjour ${user.display_name},\n\nVotre nouveau code de vérification à 6 chiffres (valide 15 min) : ${rawOtpCode}`
            : `Hello ${user.display_name},\n\nYour new 6-digit email verification code (valid for 15 minutes): ${rawOtpCode}`,
      }).catch(() => ({ delivered: false }));

      return res.json({
        ...neutral,
        emailDelivered: Boolean((mailResult as any)?.delivered),
        cooldownSeconds: 60,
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

      const rawPayments =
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
      const payments = rawPayments.map(({ internal_review_notes, under_review_by, ...pub }) => pub);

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

  // Parent Remote Payment Submission -> MANDATORY Proof of Payment + enters 'pending_bursar_approval' (NEVER updates invoice paid balance until Bursar verifies!)
  router.post('/parent/payments/submit', requireAuth, requireModule('finance'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const u = req.auth!.user;
      const cfg = await getOrCreatePortalConfig(sid);
      const guardian = await resolveGuardianForUser(u, sid);

      const {
        invoiceId,
        amount,
        paymentMethod,
        referenceCode,
        payerPhone,
        paymentDate,
        merchantAccount,
        paymentProvider,
        notes,
        evidence,
      } = req.body || {};

      const payAmount = Number(amount);
      const cleanRef = String(referenceCode || '').trim();
      const cleanPhone = String(payerPhone || '').trim();
      const cleanDate = String(paymentDate || new Date().toISOString().slice(0, 10)).trim();

      if (!invoiceId || !payAmount || payAmount <= 0 || !paymentMethod || !cleanRef) {
        return res.status(400).json({
          error: 'Invoice, positive payment amount, active payment channel, and transaction reference ID are required.',
        });
      }

      // Mandatory proof-of-payment attachment (filename or text alone is NEVER accepted!)
      const evName = String(evidence?.fileName || '').trim();
      const evMime = String(evidence?.mimeType || '').split(';')[0].trim().toLowerCase();
      const evBase64 = String(evidence?.base64Content || '').trim();
      if (!evName || !evBase64 || evBase64.length < 32) {
        return res.status(400).json({
          error: 'Proof of payment attachment (screenshot or PDF receipt) is mandatory before submitting.',
          code: 'PAYMENT_EVIDENCE_REQUIRED',
        });
      }
      if (!PAYMENT_EVIDENCE_ALLOWED_MIMES.has(evMime)) {
        return res.status(400).json({
          error: 'Proof of payment must be JPG, JPEG, PNG, WEBP, or PDF.',
          code: 'INVALID_EVIDENCE_FORMAT',
        });
      }

      const invoice = await dbQueryOne<any>(
        `SELECT i.*, s.first_name || ' ' || s.last_name as student_name, s.admission_number
         FROM invoices i
         JOIN students s ON s.id = i.student_id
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

      // Conditional mandatory phone for Mobile Money / Orange Money
      const methodCodeLower = String(methodRow.code || '').toLowerCase();
      if ((methodCodeLower.includes('momo') || methodCodeLower.includes('orange') || methodCodeLower === 'om') && !cleanPhone) {
        return res.status(400).json({
          error: 'Payer mobile money phone number is required for MTN MoMo / Orange Money submissions.',
          code: 'PAYER_PHONE_REQUIRED',
        });
      }

      // Duplicate transaction reference / provider ID protection across ALL students in tenant
      const dupRef = await dbQueryOne<any>(
        `SELECT id, approval_status, student_id FROM payments
         WHERE school_id = ?
           AND (LOWER(reference_code) = LOWER(?) OR LOWER(COALESCE(provider_tx_id, '')) = LOWER(?))
           AND approval_status != 'rejected'`,
        [sid, cleanRef, cleanRef]
      );
      if (dupRef) {
        return res.status(409).json({
          error: `Transaction reference '${cleanRef}' has already been submitted (${dupRef.approval_status}). Duplicate references are blocked.`,
          code: 'DUPLICATE_TRANSACTION_REF',
        });
      }

      // Store evidence securely in PRIVATE cloud storage (never public, never fake upload!)
      let storedEvidence;
      try {
        storedEvidence = await storeFileUnified({
          schoolId: sid,
          originalName: evName,
          mimeType: evMime,
          base64Content: evBase64,
          bucket: 'financial-documents',
          entityType: 'payment_evidence',
          accessLevel: 'private',
          ownerUserId: u.id,
          maxBytes: 8 * 1024 * 1024,
        });
      } catch (storageErr: any) {
        return res.status(storageErr?.status || 503).json({
          error:
            storageErr?.code === 'CLOUD_STORAGE_REQUIRED'
              ? 'Private cloud storage (Supabase Storage or Cloudinary) is not configured yet. Payment evidence cannot be safely archived until cloud storage is configured.'
              : storageErr?.message || 'Unable to store proof-of-payment file securely.',
          code: storageErr?.code || 'EVIDENCE_STORAGE_FAILED',
        });
      }

      const paymentId = `pay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const ackRef = `ACK-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
      const now = new Date().toISOString();
      const noteText = [
        notes ? String(notes).trim() : '',
        cleanPhone ? `Payer Phone: ${cleanPhone}` : '',
        'Submitted via Parent Portal with proof of payment — awaiting Bursar verification',
      ]
        .filter(Boolean)
        .join(' | ');

      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO payments (
             id, school_id, receipt_number, invoice_id, student_id, entry_type, parent_payment_id,
             amount, currency, payment_method, reference_code, notes, recorded_by_user_id, recorded_by_name,
             verified_by_user_id, approval_status, provider_status, provider_tx_id, verification_code,
             duplicate_print_count, submitted_by_user_id, payment_date, payer_phone, merchant_account,
             payment_provider, evidence_file_id, evidence_file_name, evidence_mime_type,
             payer_name, admission_number_snapshot, created_at
           ) VALUES (?, ?, ?, ?, ?, 'payment', NULL, ?, ?, ?, ?, ?, ?, ?, NULL, 'pending_bursar_approval', 'pending_provider_confirmation', ?, '', 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
            cleanDate,
            cleanPhone,
            String(merchantAccount || methodRow.account_number || '').trim(),
            String(paymentProvider || methodRow.name || '').trim(),
            storedEvidence.id,
            storedEvidence.originalFilename,
            storedEvidence.mimeType,
            guardian.full_name || u.displayName,
            invoice.admission_number || '',
            now,
          ]
        );

        await tx.execute(
          `INSERT INTO payment_evidence (
             id, school_id, payment_id, file_id, storage_provider, original_filename, mime_type,
             file_size, checksum_sha256, uploaded_by_user_id, uploaded_by_name, is_active, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
          [
            `pev_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            sid,
            paymentId,
            storedEvidence.id,
            storedEvidence.storageProvider,
            storedEvidence.originalFilename,
            storedEvidence.mimeType,
            storedEvidence.fileSize,
            storedEvidence.checksumSha256,
            u.id,
            u.displayName,
            now,
          ]
        );

        await tx.execute(`UPDATE files SET entity_id = ? WHERE id = ?`, [paymentId, storedEvidence.id]);
      });

      await recordPaymentStatusHistory({
        schoolId: sid,
        paymentId,
        fromStatus: '',
        toStatus: 'submitted',
        actorUserId: u.id,
        actorName: u.displayName,
        actorRole: u.role,
        reason: `Submitted with evidence "${storedEvidence.originalFilename}" and reference ${cleanRef}.`,
      });

      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, 'bursar', 'Remote Parent Fee Payment Pending Verification', ?, 'finance_verification', 0, ?)`,
        [
          `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          sid,
          `${u.displayName} submitted ${invoice.currency} ${payAmount} via ${methodRow.name} (Ref: ${cleanRef}) with proof of payment for ${invoice.invoice_number}.`,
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
        details: `Submitted pending fee payment ${ackRef} (${invoice.currency} ${payAmount}, ${methodRow.code}, ref ${cleanRef}, evidence ${storedEvidence.originalFilename}). Awaiting Bursar approval.`,
      });

      const created = await dbQueryOne<any>(`SELECT * FROM payments WHERE id = ?`, [paymentId]);
      res.status(201).json({
        payment: created,
        acknowledgementOnly: true,
        message: 'Payment submitted with proof of payment. An official QR receipt will only be generated after Bursar verification.',
      });
    } catch (err) {
      next(err);
    }
  });

  // Authorized Payment Evidence Preview / Download (Bursar, Admin, or owning Parent only)
  router.get('/finance/payments/:id/evidence', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const u = req.auth!.user;
      const payment = await dbQueryOne<any>(`SELECT * FROM payments WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!payment) return res.status(404).json({ error: 'Payment not found.' });

      const role = String(u.role || '').toLowerCase();
      const duty = String((u as any).dutyPostCode || '').toLowerCase();
      const isFinanceStaff =
        req.auth?.isPlatformSuperAdmin ||
        ['super_admin', 'school_admin', 'school_proprietor', 'principal', 'vice_principal', 'bursar', 'accountant'].includes(role) ||
        ['bursar', 'accountant', 'principal', 'vice_principal', 'school_proprietor'].includes(duty);

      if (!isFinanceStaff) {
        if (payment.submitted_by_user_id !== u.id) {
          return res.status(403).json({ error: 'You are not authorized to view this payment evidence.' });
        }
      }

      const evRows = await dbQueryAll<any>(
        `SELECT * FROM payment_evidence WHERE school_id = ? AND payment_id = ? ORDER BY created_at DESC`,
        [sid, payment.id]
      ).catch(() => []);

      const targetFileId = evRows[0]?.file_id || payment.evidence_file_id;
      if (!targetFileId) {
        return res.status(404).json({ error: 'No proof-of-payment file is attached to this payment.' });
      }

      const access = await getSignedOrLocalAccess(targetFileId, sid, 300);
      res.json({
        url: access.url,
        fileName: evRows[0]?.original_filename || payment.evidence_file_name || 'payment-evidence',
        mimeType: evRows[0]?.mime_type || payment.evidence_mime_type || 'application/octet-stream',
        fileSize: Number(evRows[0]?.file_size || 0),
        uploadedAt: evRows[0]?.created_at || payment.created_at,
        uploadedByName: evRows[0]?.uploaded_by_name || payment.recorded_by_name,
        history: evRows.map((r) => ({
          id: r.id,
          fileName: r.original_filename,
          mimeType: r.mime_type,
          fileSize: Number(r.file_size || 0),
          uploadedByName: r.uploaded_by_name,
          createdAt: r.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // Payment Status History (strips internal Bursar review notes for parents!)
  router.get('/finance/payments/:id/history', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const u = req.auth!.user;
      const payment = await dbQueryOne<any>(`SELECT * FROM payments WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!payment) return res.status(404).json({ error: 'Payment not found.' });

      const role = String(u.role || '').toLowerCase();
      const isFinanceStaff =
        req.auth?.isPlatformSuperAdmin ||
        ['super_admin', 'school_admin', 'school_proprietor', 'principal', 'vice_principal', 'bursar', 'accountant'].includes(role);

      if (!isFinanceStaff && payment.submitted_by_user_id !== u.id) {
        return res.status(403).json({ error: 'Access denied.' });
      }

      const rows = await dbQueryAll<any>(
        `SELECT * FROM payment_status_history WHERE school_id = ? AND payment_id = ? ORDER BY created_at DESC`,
        [sid, payment.id]
      ).catch(() => []);

      res.json({
        history: rows.map((r) => ({
          id: r.id,
          fromStatus: r.from_status,
          toStatus: r.to_status,
          actorName: r.actor_name,
          actorRole: r.actor_role,
          reason: r.reason,
          internalNotes: isFinanceStaff ? r.internal_notes : undefined,
          createdAt: r.created_at,
        })),
        internalReviewNotes: isFinanceStaff ? payment.internal_review_notes || '' : undefined,
      });
    } catch (err) {
      next(err);
    }
  });

  // Bursar marks payment Under Review & saves internal review notes
  router.patch('/finance/payments/:id/review', requireAuth, requireModule('finance'), requirePerm('finance', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const payment = await dbQueryOne<any>(`SELECT * FROM payments WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!payment) return res.status(404).json({ error: 'Payment not found.' });
      if (payment.approval_status === 'approved' || payment.approval_status === 'refunded') {
        return res.status(400).json({ error: 'Verified or refunded payments cannot be moved back to under review.' });
      }
      const internalNotes = String(req.body?.internalNotes || '').trim().slice(0, 1000);
      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE payments SET approval_status = 'under_review', internal_review_notes = ?, under_review_by = ?, under_review_at = ? WHERE id = ?`,
        [internalNotes, req.auth!.user.displayName, now, payment.id]
      );
      await recordPaymentStatusHistory({
        schoolId: sid,
        paymentId: payment.id,
        fromStatus: payment.approval_status,
        toStatus: 'under_review',
        actorUserId: req.auth!.user.id,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        reason: 'Bursar opened payment evidence for review.',
        internalNotes,
      });
      res.json({ ok: true, payment: await dbQueryOne(`SELECT * FROM payments WHERE id = ?`, [payment.id]) });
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
          `SELECT u.id, u.email, u.display_name, u.status, u.email_verified, u.phone_verified,
                  u.verification_status, u.approval_status, u.approval_reason, u.approved_at,
                  u.last_login_at, u.created_at, g.id as guardian_id, g.phone,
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
          `SELECT CAST(COUNT(*) AS INTEGER) as c FROM payments WHERE school_id = ? AND approval_status IN ('pending_bursar_approval', 'under_review', 'submitted')`,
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
      const rawStatus = String(req.body?.status || '').toLowerCase();
      const reason = String(req.body?.reason || '').trim().slice(0, 500);
      const statusMap: Record<string, string> = {
        active: 'active',
        approved: 'active',
        rejected: 'rejected',
        suspended: 'suspended',
        disabled: 'deactivated',
        deactivated: 'deactivated',
      };
      const nextStatus = statusMap[rawStatus];
      if (!nextStatus) {
        return res.status(400).json({ error: 'Status must be approved/active, rejected, suspended, or disabled.' });
      }

      const parentUser = await dbQueryOne<any>(
        `SELECT id, school_id, email, display_name, status, email_verified, phone_verified
         FROM users WHERE id = ? AND school_id = ? AND (role = 'guardian' OR duty_post_code = 'guardian')`,
        [req.params.userId, sid]
      );
      if (!parentUser) {
        return res.status(404).json({ error: 'Parent account not found in this school.' });
      }

      // CRITICAL: Unverified parents CANNOT be approved!
      if (nextStatus === 'active' && parentUser.email_verified !== 1) {
        return res.status(400).json({
          error: 'This parent must complete email verification before their account can be approved.',
          code: 'EMAIL_VERIFICATION_REQUIRED',
        });
      }

      const now = new Date().toISOString();
      const approvalCol =
        nextStatus === 'active'
          ? 'approved'
          : nextStatus === 'rejected'
          ? 'rejected'
          : nextStatus === 'suspended'
          ? 'suspended'
          : 'disabled';

      await dbExecute(
        `UPDATE users
         SET status = ?,
             approval_status = ?,
             approval_reason = ?,
             approved_by_user_id = CASE WHEN ? = 'active' THEN ? ELSE approved_by_user_id END,
             approved_at = CASE WHEN ? = 'active' THEN ? ELSE approved_at END,
             updated_at = ?
         WHERE id = ? AND school_id = ?`,
        [
          nextStatus,
          approvalCol,
          reason,
          nextStatus,
          req.auth!.user.id,
          nextStatus,
          now,
          now,
          parentUser.id,
          sid,
        ]
      );

      if (nextStatus !== 'active') {
        await dbExecute(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`, [
          now,
          parentUser.id,
        ]);
      }

      await recordParentVerifHistory({
        schoolId: sid,
        userId: parentUser.id,
        eventType: `ADMIN_${approvalCol.toUpperCase()}`,
        fromStatus: parentUser.status,
        toStatus: approvalCol.toUpperCase(),
        actorUserId: req.auth!.user.id,
        actorName: req.auth!.user.displayName,
        reason,
      });

      await writeAuditLog({
        schoolId: sid,
        action: `PARENT_ACCOUNT_${approvalCol.toUpperCase()}`,
        entityType: 'user',
        entityId: parentUser.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated parent ${parentUser.email} status to ${approvalCol}${reason ? ` (reason: ${reason})` : ''}.`,
      });

      // Notify parent via email when SMTP is configured
      let emailDelivered = false;
      if (parentUser.email && (nextStatus === 'active' || nextStatus === 'rejected')) {
        const subject =
          nextStatus === 'active'
            ? 'Your Parent Portal Account Has Been Approved'
            : 'Update on Your Parent Portal Registration';
        const text =
          nextStatus === 'active'
            ? `Hello ${parentUser.display_name},\n\nYour Parent Portal account has been approved by the school administration. You can now sign in to access your family portal.`
            : `Hello ${parentUser.display_name},\n\nYour Parent Portal registration was not approved.${reason ? ` Reason: ${reason}` : ''}\nPlease contact the school office if you need assistance.`;
        const mailRes = await sendTransactionalEmail({ to: parentUser.email, subject, text }).catch(() => ({
          delivered: false,
        }));
        emailDelivered = Boolean((mailRes as any)?.delivered);
      }

      res.json({ ok: true, status: nextStatus, approvalStatus: approvalCol, emailDelivered });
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
