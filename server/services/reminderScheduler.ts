import crypto from 'crypto';
import { dbQueryAll, dbQueryOne, dbExecute } from '../db.ts';
import { processWhatsappQueueBatch } from './whatsappService.ts';
import { sendTransactionalEmail } from './emailService.ts';
import { runSubscriptionExpirationAndReminderSweep } from './subscriptionService.ts';

let schedulerStarted = false;

function dayDiff(dueDateIso: string, todayIso: string): number {
  const due = new Date(`${dueDateIso.slice(0, 10)}T00:00:00Z`).getTime();
  const today = new Date(`${todayIso.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round((due - today) / 86_400_000);
}

export async function syncInstallmentStatuses(schoolId?: string): Promise<{ updated: number }> {
  const today = new Date().toISOString().slice(0, 10);
  const items = await dbQueryAll<any>(
    schoolId
      ? `SELECT * FROM installment_items WHERE school_id = ?`
      : `SELECT * FROM installment_items`,
    schoolId ? [schoolId] : []
  );

  let updated = 0;
  const now = new Date().toISOString();

  for (const item of items) {
    const due = Number(item.amount_due || 0);
    const paid = Number(item.amount_paid || 0);
    const grace = Number(item.grace_days ?? 7);
    const diff = dayDiff(item.due_date, today);

    let nextStatus = 'pending';
    if (paid >= due - 0.01) {
      nextStatus = 'paid';
    } else if (diff < -grace) {
      nextStatus = 'overdue';
    } else if (diff <= 14) {
      nextStatus = 'due_soon';
    } else if (paid > 0) {
      nextStatus = 'partially_paid';
    }

    if (nextStatus !== item.status) {
      await dbExecute(
        `UPDATE installment_items SET status = ?, updated_at = ? WHERE id = ?`,
        [nextStatus, now, item.id]
      );
      updated++;
    }
  }

  return { updated };
}

export async function processDuePaymentReminders(params?: {
  schoolId?: string;
  forceAllUnpaid?: boolean;
}): Promise<{
  checked: number;
  created: number;
  emailsSent: number;
  inAppSent: number;
  skippedDuplicate: number;
}> {
  await syncInstallmentStatuses(params?.schoolId);

  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  const forceAll = Boolean(params?.forceAllUnpaid);

  const items = await dbQueryAll<any>(
    `SELECT ii.*, ip.plan_title, ip.currency, inv.invoice_number,
            s.first_name || ' ' || s.last_name as student_name,
            sch.name as school_name
     FROM installment_items ii
     JOIN installment_plans ip ON ip.id = ii.plan_id
     JOIN invoices inv ON inv.id = ii.invoice_id
     JOIN students s ON s.id = ii.student_id
     LEFT JOIN schools sch ON sch.id = ii.school_id
     WHERE ii.status != 'paid' ${params?.schoolId ? 'AND ii.school_id = ?' : ''}`,
    params?.schoolId ? [params.schoolId] : []
  );

  let created = 0;
  let emailsSent = 0;
  let inAppSent = 0;
  let skippedDuplicate = 0;

  for (const item of items) {
    const cfgRow = await dbQueryOne<any>(
      `SELECT * FROM parent_portal_configs WHERE school_id = ?`,
      [item.school_id]
    );
    let offsets: number[] = [30, 14, 7, 3, 0, -3];
    if (cfgRow?.reminder_offsets_json) {
      try {
        const parsed = JSON.parse(cfgRow.reminder_offsets_json);
        if (Array.isArray(parsed)) offsets = parsed.map((n) => Number(n));
      } catch {
        // fallback to defaults
      }
    }

    const diff = dayDiff(item.due_date, today);
    let ruleKey: string | null = null;
    if (offsets.includes(diff)) {
      ruleKey = diff > 0 ? `before_${diff}d` : diff === 0 ? 'due_today' : `overdue_${Math.abs(diff)}d`;
    } else if (forceAll) {
      ruleKey = diff < 0 ? `manual_overdue_${today}` : `manual_upcoming_${today}`;
    }

    if (!ruleKey) continue;

    const guardians = await dbQueryAll<any>(
      `SELECT g.*
       FROM guardians g
       JOIN student_guardians sg ON sg.guardian_id = g.id
       WHERE sg.student_id = ? AND sg.school_id = ?`,
      [item.student_id, item.school_id]
    );

    const remaining = Math.max(0, Math.round((Number(item.amount_due) - Number(item.amount_paid)) * 100) / 100);
    const schoolLabel = item.school_name || 'School Bursary';
    const messageBody =
      diff < 0
        ? `[${schoolLabel}] Overdue Installment Reminder: ${item.label} for ${item.student_name} (${item.invoice_number}) had due date ${item.due_date}. Outstanding amount: ${item.currency} ${remaining}. Please pay via MoMo or Orange Money in the Parent Portal.`
        : `[${schoolLabel}] Upcoming Installment Reminder: ${item.label} for ${item.student_name} (${item.invoice_number}) is due on ${item.due_date}. Remaining balance: ${item.currency} ${remaining}.`;

    for (const g of guardians) {
      // 1. In-app notification channel (idempotent by installment_id + channel + rule_key)
      const existingInApp = await dbQueryOne<{ id: string }>(
        `SELECT id FROM payment_reminders WHERE installment_id = ? AND channel = 'in_app' AND rule_key = ? AND guardian_id = ?`,
        [item.id, ruleKey, g.id]
      );

      if (!existingInApp) {
        const remId = `rem_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        let inAppStatus = 'sent';
        let errDetail = '';
        if (g.user_id) {
          await dbExecute(
            `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
             VALUES (?, ?, ?, 'guardian', ?, ?, 'finance_reminder', 0, ?)`,
            [
              `ntf_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
              item.school_id,
              g.user_id,
              diff < 0 ? 'Overdue Tuition Installment Notice' : 'Upcoming Tuition Installment Reminder',
              messageBody,
              now,
            ]
          );
          inAppSent++;
        } else {
          inAppStatus = 'skipped_no_portal_user';
          errDetail = 'Guardian does not yet have an active Parent Portal login.';
        }

        await dbExecute(
          `INSERT INTO payment_reminders (
             id, school_id, installment_id, invoice_id, student_id, guardian_id,
             recipient_email, recipient_phone, channel, rule_key, scheduled_date,
             status, message_body, error_details, attempt_count, sent_at, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'in_app', ?, ?, ?, ?, ?, 1, ?, ?)`,
          [
            remId,
            item.school_id,
            item.id,
            item.invoice_id,
            item.student_id,
            g.id,
            g.email || '',
            g.phone || '',
            ruleKey,
            today,
            inAppStatus,
            messageBody,
            errDetail,
            inAppStatus === 'sent' ? now : null,
            now,
          ]
        );
        created++;
      } else {
        skippedDuplicate++;
      }

      // 2. Email channel (idempotent)
      if (g.email) {
        const existingEmail = await dbQueryOne<{ id: string }>(
          `SELECT id FROM payment_reminders WHERE installment_id = ? AND channel = 'email' AND rule_key = ? AND guardian_id = ?`,
          [item.id, ruleKey, g.id]
        );
        if (!existingEmail) {
          const remId = `rem_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
          const emailRes = await sendTransactionalEmail({
            to: g.email,
            subject: `${schoolLabel}: Fee Installment Reminder (${item.student_name})`,
            text: messageBody,
          }).catch((e: any) => ({ delivered: false, reason: e?.message || 'SMTP dispatch failed' }));

          if (emailRes.delivered) emailsSent++;

          await dbExecute(
            `INSERT INTO payment_reminders (
               id, school_id, installment_id, invoice_id, student_id, guardian_id,
               recipient_email, recipient_phone, channel, rule_key, scheduled_date,
               status, message_body, error_details, attempt_count, sent_at, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'email', ?, ?, ?, ?, ?, 1, ?, ?)`,
            [
              remId,
              item.school_id,
              item.id,
              item.invoice_id,
              item.student_id,
              g.id,
              g.email,
              g.phone || '',
              ruleKey,
              today,
              emailRes.delivered ? 'sent' : 'smtp_unconfigured',
              messageBody,
              emailRes.delivered ? '' : (emailRes.reason || 'SMTP not configured'),
              emailRes.delivered ? now : null,
              now,
            ]
          );
          created++;
        } else {
          skippedDuplicate++;
        }
      }
    }

    await dbExecute(`UPDATE installment_items SET last_reminder_at = ? WHERE id = ?`, [now, item.id]);
  }

  return {
    checked: items.length,
    created,
    emailsSent,
    inAppSent,
    skippedDuplicate,
  };
}

export function startReminderScheduler() {
  if (schedulerStarted || process.env.START_SCHEDULER === 'false' || process.env.VERCEL === '1') return;
  schedulerStarted = true;

  // Initial pass 10 seconds after boot, then every 15 minutes
  setTimeout(() => {
    processDuePaymentReminders().catch((err) => {
      console.error('Reminder scheduler initial pass error:', err?.message || err);
    });
    runSubscriptionExpirationAndReminderSweep().catch((err) => {
      console.error('Subscription reminder scheduler initial pass error:', err?.message || err);
    });
  }, 10_000).unref();

  setInterval(() => {
    processDuePaymentReminders().catch((err) => {
      console.error('Reminder scheduler interval error:', err?.message || err);
    });
    runSubscriptionExpirationAndReminderSweep().catch((err) => {
      console.error('Subscription reminder scheduler interval error:', err?.message || err);
    });
  }, 15 * 60_000).unref();

  // Persistent WhatsApp queue dispatcher (runs every 60s on long-lived servers)
  setTimeout(() => {
    processWhatsappQueueBatch(25).catch((err) => {
      console.error('WhatsApp queue initial pass error:', err?.message || err);
    });
  }, 15_000).unref();

  setInterval(() => {
    processWhatsappQueueBatch(25).catch((err) => {
      console.error('WhatsApp queue interval error:', err?.message || err);
    });
  }, 60_000).unref();
}
