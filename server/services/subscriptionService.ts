import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { dbQueryAll, dbQueryOne, dbExecute } from '../db.ts';
import { hashToken, sanitizeUserRow, writeAuditLog } from '../security.ts';
import { isPlatformSuperAdminEmail } from '../rbac.ts';
import { sendTransactionalEmail } from './emailService.ts';

export interface SubscriptionState {
  schoolId: string;
  status: 'active' | 'trial' | 'approaching_expiration' | 'expired' | 'suspended' | 'none';
  isBlocked: boolean;
  daysRemaining: number | null;
  subscription: {
    id: string;
    planId: string;
    planName: string;
    billingCycle: string;
    amount: number;
    currency: string;
    status: string;
    startsAt: string | null;
    expiresAt: string | null;
    paymentMethodName: string;
  } | null;
  messageEn: string;
  messageFr: string;
}

export interface SubscriptionReminderConfig {
  offsetsDays: number[];
  emailEnabled: boolean;
  inAppEnabled: boolean;
  maxRetryAttempts: number;
  enSubjectTemplate: string;
  frSubjectTemplate: string;
  enBodyTemplate: string;
  frBodyTemplate: string;
}

const DEFAULT_REMINDER_CONFIG: SubscriptionReminderConfig = {
  offsetsDays: [14, 7, 3, 1, 0, -3],
  emailEnabled: true,
  inAppEnabled: true,
  maxRetryAttempts: 3,
  enSubjectTemplate: '[KRR Global] Subscription Notice for {{schoolName}} ({{daysLabel}})',
  frSubjectTemplate: "[KRR Global] Rappel d'abonnement pour {{schoolName}} ({{daysLabel}})",
  enBodyTemplate:
    'Dear {{schoolName}} Administration, your {{planName}} subscription ({{billingCycle}}) expires on {{expiresAt}}. Amount: {{amount}} {{currency}}. Renew via MTN MoMo or Orange Money inside your Subscription Billing panel to prevent interruption.',
  frBodyTemplate:
    "Chère Administration de {{schoolName}}, votre abonnement {{planName}} ({{billingCycle}}) arrive à échéance le {{expiresAt}}. Montant : {{amount}} {{currency}}. Veuillez renouveler via MTN MoMo ou Orange Money dans votre espace Abonnement afin d'éviter toute interruption.",
};

function dayDiffFromIso(targetIso: string, todayIso: string): number {
  const target = new Date(`${targetIso.slice(0, 10)}T00:00:00Z`).getTime();
  const today = new Date(`${todayIso.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round((target - today) / 86_400_000);
}

function renderTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '');
}

export async function getSubscriptionReminderConfig(): Promise<SubscriptionReminderConfig> {
  const row = await dbQueryOne<{ value_json: string }>(
    `SELECT value_json FROM infrastructure_settings WHERE key = 'subscription_reminders'`
  );
  if (!row?.value_json) return DEFAULT_REMINDER_CONFIG;
  try {
    const parsed = JSON.parse(row.value_json);
    return {
      offsetsDays: Array.isArray(parsed.offsetsDays)
        ? parsed.offsetsDays.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n))
        : DEFAULT_REMINDER_CONFIG.offsetsDays,
      emailEnabled: parsed.emailEnabled !== false,
      inAppEnabled: parsed.inAppEnabled !== false,
      maxRetryAttempts: Math.max(1, Number(parsed.maxRetryAttempts ?? 3)),
      enSubjectTemplate: parsed.enSubjectTemplate || DEFAULT_REMINDER_CONFIG.enSubjectTemplate,
      frSubjectTemplate: parsed.frSubjectTemplate || DEFAULT_REMINDER_CONFIG.frSubjectTemplate,
      enBodyTemplate: parsed.enBodyTemplate || DEFAULT_REMINDER_CONFIG.enBodyTemplate,
      frBodyTemplate: parsed.frBodyTemplate || DEFAULT_REMINDER_CONFIG.frBodyTemplate,
    };
  } catch {
    return DEFAULT_REMINDER_CONFIG;
  }
}

export async function expireOverdueSubscriptions(schoolId?: string): Promise<number> {
  const now = new Date().toISOString();
  const candidates = await dbQueryAll<any>(
    `SELECT id, school_id, expires_at FROM saas_subscriptions
     WHERE status IN ('active', 'trial')
       AND expires_at IS NOT NULL AND expires_at != ''
       AND expires_at <= ?
       ${schoolId ? 'AND school_id = ?' : ''}`,
    schoolId ? [now, schoolId] : [now]
  );

  for (const row of candidates) {
    await dbExecute(
      `UPDATE saas_subscriptions SET status = 'expired', updated_at = ? WHERE id = ?`,
      [now, row.id]
    );
  }
  return candidates.length;
}

export async function syncAndGetSchoolSubscriptionState(schoolId: string): Promise<SubscriptionState> {
  if (!schoolId) {
    return {
      schoolId: '',
      status: 'none',
      isBlocked: false,
      daysRemaining: null,
      subscription: null,
      messageEn: 'No school context selected.',
      messageFr: 'Aucun établissement sélectionné.',
    };
  }

  await expireOverdueSubscriptions(schoolId);

  const [school, subs] = await Promise.all([
    dbQueryOne<any>(`SELECT id, name, status FROM schools WHERE id = ?`, [schoolId]),
    dbQueryAll<any>(
      `SELECT * FROM saas_subscriptions WHERE school_id = ? ORDER BY created_at DESC`,
      [schoolId]
    ),
  ]);

  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  if (school?.status === 'suspended') {
    const latest = subs[0] || null;
    return {
      schoolId,
      status: 'suspended',
      isBlocked: true,
      daysRemaining: 0,
      subscription: latest
        ? {
            id: latest.id,
            planId: latest.plan_id,
            planName: latest.plan_name,
            billingCycle: latest.billing_cycle,
            amount: Number(latest.amount || 0),
            currency: latest.currency || 'XAF',
            status: latest.status,
            startsAt: latest.starts_at,
            expiresAt: latest.expires_at,
            paymentMethodName: latest.payment_method_name || latest.payment_method_code,
          }
        : null,
      messageEn: 'Your institution account has been suspended. Please contact KRR Global Platform Administration or submit a renewal.',
      messageFr: "Le compte de votre établissement est suspendu. Veuillez contacter l'administration KRR Global ou soumettre un renouvellement.",
    };
  }

  const activeSub = subs.find(
    (s) =>
      (s.status === 'active' || s.status === 'trial') &&
      (!s.expires_at || s.expires_at > now)
  );

  if (activeSub) {
    const daysRemaining = activeSub.expires_at ? dayDiffFromIso(activeSub.expires_at, today) : null;
    const isApproaching = daysRemaining !== null && daysRemaining <= 14;
    const computedStatus: SubscriptionState['status'] = isApproaching
      ? 'approaching_expiration'
      : activeSub.status === 'trial'
        ? 'trial'
        : 'active';

    return {
      schoolId,
      status: computedStatus,
      isBlocked: false,
      daysRemaining,
      subscription: {
        id: activeSub.id,
        planId: activeSub.plan_id,
        planName: activeSub.plan_name,
        billingCycle: activeSub.billing_cycle,
        amount: Number(activeSub.amount || 0),
        currency: activeSub.currency || 'XAF',
        status: activeSub.status,
        startsAt: activeSub.starts_at,
        expiresAt: activeSub.expires_at,
        paymentMethodName: activeSub.payment_method_name || activeSub.payment_method_code,
      },
      messageEn: isApproaching
        ? `Subscription expires in ${daysRemaining} day(s). Renew ahead of ${activeSub.expires_at?.slice(0, 10)} to prevent service interruption.`
        : 'Institutional subscription is active.',
      messageFr: isApproaching
        ? `Votre abonnement expire dans ${daysRemaining} jour(s). Renouvelez avant le ${activeSub.expires_at?.slice(0, 10)} pour éviter toute interruption.`
        : 'Abonnement institutionnel actif.',
    };
  }

  const latest = subs[0] || null;
  if (subs.length > 0 || school?.status === 'expired') {
    const isPendingRenewal = latest?.status === 'pending_verification';
    return {
      schoolId,
      status: 'expired',
      isBlocked: true,
      daysRemaining: latest?.expires_at ? dayDiffFromIso(latest.expires_at, today) : 0,
      subscription: latest
        ? {
            id: latest.id,
            planId: latest.plan_id,
            planName: latest.plan_name,
            billingCycle: latest.billing_cycle,
            amount: Number(latest.amount || 0),
            currency: latest.currency || 'XAF',
            status: latest.status,
            startsAt: latest.starts_at,
            expiresAt: latest.expires_at,
            paymentMethodName: latest.payment_method_name || latest.payment_method_code,
          }
        : null,
      messageEn: isPendingRenewal
        ? 'Your institutional subscription has expired. A renewal payment is awaiting Super Admin verification.'
        : 'Your institutional subscription has expired. Submit an MTN MoMo or Orange Money renewal to restore school operations.',
      messageFr: isPendingRenewal
        ? "L'abonnement de votre établissement a expiré. Un renouvellement est en attente de validation par le Super Administrateur."
        : "L'abonnement de votre établissement a expiré. Soumettez un renouvellement MTN MoMo ou Orange Money pour rétablir l'accès.",
    };
  }

  return {
    schoolId,
    status: 'none',
    isBlocked: false,
    daysRemaining: null,
    subscription: null,
    messageEn: 'No active SaaS subscription record linked yet.',
    messageFr: 'Aucun abonnement SaaS lié pour le moment.',
  };
}

// Paths inside /api/* that MUST bypass school-subscription blocking
const EXEMPT_PREFIXES = [
  '/health',
  '/healthz',
  '/public/',
  '/schools/public',
  '/auth/',
  '/saas/my-subscription',
  '/infrastructure',
  '/super-admins',
  '/admin',
  '/marketplace',
  '/developer',
  '/gateway',
  '/finance/receipts/verify',
  '/report-cards/verify',
  '/webhooks/whatsapp',
];

export async function enforceActiveSubscriptionMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const reqPath = req.path || '';
    if (EXEMPT_PREFIXES.some((p) => reqPath === p || reqPath.startsWith(p))) {
      return next();
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return next(); // Let route's requireAuth return 401 cleanly
    }

    const tokenHash = hashToken(token);
    const session = await dbQueryOne<any>(
      `SELECT user_id, school_id FROM sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?`,
      [tokenHash, new Date().toISOString()]
    );
    if (!session) return next();

    const userRow = await dbQueryOne<any>(`SELECT id, email, role, duty_post_code, school_id FROM users WHERE id = ?`, [
      session.user_id,
    ]);
    if (!userRow) return next();

    const safeUser = sanitizeUserRow(userRow);
    const isPlatformSA = await isPlatformSuperAdminEmail(userRow.email);
    if (isPlatformSA || safeUser?.role === 'super_admin' || safeUser?.role === 'developer' || safeUser?.dutyPostCode === 'developer') {
      return next();
    }

    const schoolId = userRow.school_id;
    const state = await syncAndGetSchoolSubscriptionState(schoolId);
    if (state.isBlocked) {
      return res.status(402).json({
        error: state.messageEn,
        messageFr: state.messageFr,
        code: 'SUBSCRIPTION_EXPIRED',
        subscription: state,
      });
    }

    next();
  } catch (err) {
    next(err);
  }
}

export async function runSubscriptionExpirationAndReminderSweep(params?: {
  schoolId?: string;
  actorEmail?: string;
}): Promise<{
  expiredMarked: number;
  checked: number;
  sent: number;
  failed: number;
  retried: number;
  skippedDuplicate: number;
}> {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const expiredMarked = await expireOverdueSubscriptions(params?.schoolId);
  const cfg = await getSubscriptionReminderConfig();

  const subs = await dbQueryAll<any>(
    `SELECT sub.*, sch.default_language as school_lang, sch.email as school_email
     FROM saas_subscriptions sub
     LEFT JOIN schools sch ON sch.id = sub.school_id
     WHERE sub.school_id IS NOT NULL
       AND sub.status IN ('active', 'trial', 'expired')
       AND sub.expires_at IS NOT NULL AND sub.expires_at != ''
       ${params?.schoolId ? 'AND sub.school_id = ?' : ''}
     ORDER BY sub.expires_at ASC`,
    params?.schoolId ? [params.schoolId] : []
  );

  let sent = 0;
  let failed = 0;
  let retried = 0;
  let skippedDuplicate = 0;

  for (const sub of subs) {
    const diff = dayDiffFromIso(sub.expires_at, today);
    if (!cfg.offsetsDays.includes(diff)) continue;

    const ruleKey = diff > 0 ? `before_${diff}d` : diff === 0 ? 'expires_today' : `expired_${Math.abs(diff)}d`;
    const recipient = String(sub.contact_email || sub.school_email || '').trim().toLowerCase();
    if (!recipient) continue;

    const existing = await dbQueryOne<any>(
      `SELECT * FROM subscription_notifications WHERE subscription_id = ? AND rule_key = ? AND scheduled_date = ?`,
      [sub.id, ruleKey, today]
    );

    if (existing && (existing.status === 'sent' || existing.status === 'delivered')) {
      skippedDuplicate++;
      continue;
    }

    const daysLabelEn = diff > 0 ? `${diff} day(s) remaining` : diff === 0 ? 'Expires Today' : `Expired ${Math.abs(diff)} day(s) ago`;
    const daysLabelFr = diff > 0 ? `${diff} jour(s) restant(s)` : diff === 0 ? "Expire aujourd'hui" : `Expiré depuis ${Math.abs(diff)} jour(s)`;

    const varsEn = {
      schoolName: sub.school_name,
      planName: sub.plan_name,
      billingCycle: sub.billing_cycle,
      expiresAt: sub.expires_at.slice(0, 10),
      amount: String(sub.amount || 0),
      currency: sub.currency || 'XAF',
      daysLabel: daysLabelEn,
    };
    const varsFr = { ...varsEn, daysLabel: daysLabelFr };

    const subject =
      sub.school_lang === 'fr'
        ? renderTemplate(cfg.frSubjectTemplate, varsFr)
        : `${renderTemplate(cfg.enSubjectTemplate, varsEn)} / ${renderTemplate(cfg.frSubjectTemplate, varsFr)}`;
    const bodyText = `${renderTemplate(cfg.enBodyTemplate, varsEn)}\n\n---\n\n${renderTemplate(cfg.frBodyTemplate, varsFr)}`;

    let mailDelivered = false;
    let errText = '';
    if (cfg.emailEnabled) {
      const mailRes = await sendTransactionalEmail({
        to: recipient,
        subject,
        text: bodyText,
      }).catch((e: any) => ({ delivered: false, reason: e?.message || 'SMTP dispatch failure' }));
      mailDelivered = Boolean(mailRes.delivered);
      if (!mailDelivered) {
        errText = mailRes.reason || 'SMTP not configured';
      }
    } else {
      errText = 'Email channel disabled by Super Admin policy';
    }

    if (cfg.inAppEnabled) {
      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, NULL, 'principal', ?, ?, 'saas_expiration', 0, ?)`,
        [
          `ntf_subexp_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          sub.school_id,
          `Subscription Reminder (${daysLabelEn})`,
          bodyText,
          now,
        ]
      ).catch(() => {});
    }

    const nextRetryAt = !mailDelivered ? new Date(Date.now() + 60 * 60_000).toISOString() : null;
    const targetStatus = mailDelivered ? 'sent' : 'failed';

    if (existing) {
      await dbExecute(
        `UPDATE subscription_notifications
         SET status = ?, error_details = ?, attempt_count = attempt_count + 1, last_attempt_at = ?, sent_at = COALESCE(?, sent_at), next_retry_at = ?
         WHERE id = ?`,
        [targetStatus, errText, now, mailDelivered ? now : null, nextRetryAt, existing.id]
      );
      retried++;
    } else {
      await dbExecute(
        `INSERT INTO subscription_notifications (
           id, subscription_id, school_id, recipient_email, language, rule_key, scheduled_date,
           subject, message_body, status, attempt_count, max_attempts, last_attempt_at, sent_at, next_retry_at, error_details, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
        [
          `sn_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
          sub.id,
          sub.school_id,
          recipient,
          sub.school_lang === 'fr' ? 'fr' : 'bilingual',
          ruleKey,
          today,
          subject,
          bodyText,
          targetStatus,
          cfg.maxRetryAttempts,
          now,
          mailDelivered ? now : null,
          nextRetryAt,
          errText,
          now,
        ]
      );
    }

    if (mailDelivered) sent++;
    else failed++;
  }

  // Retry previously failed deliveries that are due
  const dueRetries = await dbQueryAll<any>(
    `SELECT * FROM subscription_notifications
     WHERE status = 'failed'
       AND attempt_count < max_attempts
       AND (next_retry_at IS NULL OR next_retry_at <= ?)
       ${params?.schoolId ? 'AND school_id = ?' : ''}
     LIMIT 25`,
    params?.schoolId ? [now, params.schoolId] : [now]
  );

  for (const r of dueRetries) {
    // Avoid retrying ones we just created in this pass
    if (r.last_attempt_at === now) continue;
    const mailRes = await sendTransactionalEmail({
      to: r.recipient_email,
      subject: r.subject,
      text: r.message_body,
    }).catch((e: any) => ({ delivered: false, reason: e?.message || 'SMTP retry failed' }));

    const nextRetryAt = !mailRes.delivered ? new Date(Date.now() + 60 * 60_000).toISOString() : null;
    await dbExecute(
      `UPDATE subscription_notifications
       SET status = ?, error_details = ?, attempt_count = attempt_count + 1, last_attempt_at = ?, sent_at = COALESCE(?, sent_at), next_retry_at = ?
       WHERE id = ?`,
      [
        mailRes.delivered ? 'sent' : 'failed',
        mailRes.delivered ? '' : mailRes.reason || 'SMTP retry failed',
        now,
        mailRes.delivered ? now : null,
        nextRetryAt,
        r.id,
      ]
    );
    retried++;
    if (mailRes.delivered) sent++;
    else failed++;
  }

  if (expiredMarked > 0 || sent > 0) {
    await writeAuditLog({
      schoolId: params?.schoolId || 'sch_oakridge',
      action: 'SUBSCRIPTION_SWEEP_EXECUTED',
      entityType: 'saas_subscription',
      entityId: 'sweep',
      actorUserId: params?.actorEmail || 'system_scheduler',
      actorEmail: params?.actorEmail || 'system@krrglobal.online',
      actorName: 'Subscription Lifecycle Engine',
      actorRole: 'system',
      details: `Subscription sweep completed: expiredMarked=${expiredMarked}, checked=${subs.length}, sent=${sent}, failed=${failed}, retried=${retried}.`,
    }).catch(() => {});
  }

  return {
    expiredMarked,
    checked: subs.length,
    sent,
    failed,
    retried,
    skippedDuplicate,
  };
}

export interface SchoolPlanLimitsAndUsage {
  planId: string | null;
  planCode: string | null;
  planName: string | null;
  annualDurationDays: number;
  maxStudents: number;
  maxStaff: number;
  storageLimitGb: number;
  currentStudents: number;
  currentStaff: number;
  storageUsedBytes: number;
  enforced: boolean;
}

export async function getSchoolPlanLimitsAndUsage(schoolId: string): Promise<SchoolPlanLimitsAndUsage> {
  const now = new Date().toISOString();
  const [activeSub, stuCnt, staffCnt, fileBytes] = await Promise.all([
    dbQueryOne<any>(
      `SELECT sub.plan_id, sub.plan_name,
              p.code as plan_code, p.max_students, p.max_staff, p.storage_limit_gb, p.annual_duration_days
       FROM saas_subscriptions sub
       LEFT JOIN saas_plans p ON p.id = sub.plan_id
       WHERE sub.school_id = ?
         AND sub.status IN ('active', 'trial')
         AND (sub.expires_at IS NULL OR sub.expires_at = '' OR sub.expires_at > ?)
       ORDER BY sub.created_at DESC
       LIMIT 1`,
      [schoolId, now]
    ),
    dbQueryOne<{ c: number | string }>(
      `SELECT CAST(COUNT(*) AS INTEGER) as c FROM students WHERE school_id = ? AND COALESCE(status, 'active') = 'active'`,
      [schoolId]
    ),
    dbQueryOne<{ c: number | string }>(
      `SELECT CAST(COUNT(*) AS INTEGER) as c FROM staff WHERE school_id = ? AND COALESCE(is_archived, 0) = 0 AND COALESCE(status, 'active') = 'active'`,
      [schoolId]
    ),
    dbQueryOne<{ b: number | string }>(
      `SELECT COALESCE(SUM(file_size), 0) as b FROM files WHERE school_id = ? AND COALESCE(retention_status, 'active') = 'active'`,
      [schoolId]
    ),
  ]);

  let fallbackPlan: any = null;
  if (!activeSub) {
    fallbackPlan = await dbQueryOne<any>(
      `SELECT id, code, name, max_students, max_staff, storage_limit_gb, annual_duration_days
       FROM saas_plans
       WHERE COALESCE(is_active, 1) = 1
       ORDER BY sort_order ASC, annual_price ASC
       LIMIT 1`
    ).catch(() => null);
  }

  const maxStudents = Number(activeSub?.max_students ?? fallbackPlan?.max_students ?? 350);
  const maxStaff = Number(activeSub?.max_staff ?? fallbackPlan?.max_staff ?? 35);
  const storageLimitGb = Number(activeSub?.storage_limit_gb ?? fallbackPlan?.storage_limit_gb ?? 15);
  const annualDurationDays = Number(activeSub?.annual_duration_days ?? fallbackPlan?.annual_duration_days ?? 365);

  return {
    planId: activeSub?.plan_id ?? fallbackPlan?.id ?? null,
    planCode: activeSub?.plan_code ?? fallbackPlan?.code ?? null,
    planName: activeSub?.plan_name ?? fallbackPlan?.name ?? 'Starter Campus',
    annualDurationDays,
    maxStudents: Math.max(1, maxStudents),
    maxStaff: Math.max(1, maxStaff),
    storageLimitGb: Math.max(1, storageLimitGb),
    currentStudents: Number(stuCnt?.c || 0),
    currentStaff: Number(staffCnt?.c || 0),
    storageUsedBytes: Number(fileBytes?.b || 0),
    enforced: Boolean(activeSub || fallbackPlan),
  };
}

export async function enforceSchoolPlanLimit(
  schoolId: string,
  kind: 'students' | 'staff' | 'storage',
  additionalBytes = 0
): Promise<SchoolPlanLimitsAndUsage> {
  const usage = await getSchoolPlanLimitsAndUsage(schoolId);
  if (!usage.enforced) return usage;

  if (kind === 'students' && usage.currentStudents >= usage.maxStudents) {
    const err: any = new Error(
      `Plan limit reached: ${usage.planName} allows up to ${usage.maxStudents.toLocaleString()} active students (currently ${usage.currentStudents.toLocaleString()}). Upgrade your school subscription plan to enroll more students.`
    );
    err.status = 403;
    err.code = 'PLAN_STUDENT_LIMIT_REACHED';
    throw err;
  }

  if (kind === 'staff' && usage.currentStaff >= usage.maxStaff) {
    const err: any = new Error(
      `Plan limit reached: ${usage.planName} allows up to ${usage.maxStaff.toLocaleString()} active staff members (currently ${usage.currentStaff.toLocaleString()}). Upgrade your school subscription plan to add more staff.`
    );
    err.status = 403;
    err.code = 'PLAN_STAFF_LIMIT_REACHED';
    throw err;
  }

  if (kind === 'storage') {
    const limitBytes = usage.storageLimitGb * 1024 * 1024 * 1024;
    if (usage.storageUsedBytes + Math.max(0, additionalBytes) > limitBytes) {
      const usedGb = (usage.storageUsedBytes / (1024 * 1024 * 1024)).toFixed(2);
      const err: any = new Error(
        `Storage limit reached: ${usage.planName} allows up to ${usage.storageLimitGb} GB (currently ${usedGb} GB used). Upgrade your school subscription plan or remove unused files.`
      );
      err.status = 403;
      err.code = 'PLAN_STORAGE_LIMIT_REACHED';
      throw err;
    }
  }

  return usage;
}

