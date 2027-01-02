import { Router, type Request } from 'express';
import crypto from 'crypto';
import { dbQueryAll, dbQueryOne, dbExecute, runInTransaction } from './db.ts';
import { writeAuditLog } from './security.ts';
import { requireAuth, requirePasswordChanged, requirePerm, requireModule } from './routes.ts';
import { hasPermission } from './rbac.ts';
import { processDuePaymentReminders, syncInstallmentStatuses } from './services/reminderScheduler.ts';
import { storeFileUnified } from './services/storageRouter.ts';
import { getSchoolCurrencyPolicy } from './services/currencyService.ts';
import { auditMissingTranslations, resolveSchoolTranslations } from './i18n.ts';
import {
  evaluateMarkAgainstScale,
  getSchoolActiveGradingScale,
  validateBandsNoOverlapOrGaps,
} from './services/gradingService.ts';
import { generateReportCardPdfBuffer, type ReportCardPdfPayload } from './services/reportCardPdfService.ts';
import { generateReportCardDocxBuffer } from './services/reportCardDocxService.ts';
import { getReportCardDesignPreset, resolveReportCardDesignVariant } from './services/reportCardThemeResolver.ts';

function getScopeSchoolId(req: Request): string {
  if (req.auth?.isPlatformSuperAdmin && req.query.schoolId) {
    return String(req.query.schoolId);
  }
  return req.auth!.schoolId;
}

async function applyPaymentToInstallments(tx: any, invoiceId: string, paidDelta: number, now: string) {
  if (paidDelta <= 0) return;
  const items = await tx.queryAll(
    `SELECT * FROM installment_items WHERE invoice_id = ? AND status != 'paid' ORDER BY sequence_number ASC`,
    [invoiceId]
  );
  let remaining = paidDelta;
  for (const item of items) {
    if (remaining <= 0.009) break;
    const due = Number(item.amount_due || 0);
    const alreadyPaid = Number(item.amount_paid || 0);
    const needed = Math.max(0, due - alreadyPaid);
    if (needed <= 0) continue;

    const applied = Math.min(needed, remaining);
    const nextPaid = Math.round((alreadyPaid + applied) * 100) / 100;
    const nextStatus = nextPaid >= due - 0.01 ? 'paid' : 'partially_paid';

    await tx.execute(
      `UPDATE installment_items SET amount_paid = ?, status = ?, updated_at = ? WHERE id = ?`,
      [nextPaid, nextStatus, now, item.id]
    );
    remaining = Math.round((remaining - applied) * 100) / 100;
  }
}

export function buildReportCardsRouter(): Router {
  const router = Router();

  // ==========================================================================
  // 1. PUBLIC VERIFICATION ENDPOINTS (QR & CODE CHECK)
  // ==========================================================================
  const extractVerificationCode = (rawInput: unknown): string => {
    let value = String(rawInput ?? '').trim();
    if (!value) return '';
    try {
      value = decodeURIComponent(value).trim();
    } catch {
      // Keep original string if percent decoding fails
    }
    if (/^https?:\/\//i.test(value) || value.includes('/verify/') || value.includes('code=')) {
      try {
        const parsed = new URL(value.startsWith('http') ? value : `https://krrglobal.online${value.startsWith('/') ? '' : '/'}${value}`);
        const qCode = parsed.searchParams.get('code') || parsed.searchParams.get('verificationCode') || parsed.searchParams.get('receipt');
        if (qCode && qCode.trim()) {
          return qCode.trim().toUpperCase();
        }
        const pathMatch = parsed.pathname.match(/\/verify(?:\/public)?\/([^/?#]+)/i);
        if (pathMatch && pathMatch[1]) {
          return decodeURIComponent(pathMatch[1]).trim().toUpperCase();
        }
      } catch {
        const fallbackMatch = value.match(/(?:code=|\/verify\/)([A-Za-z0-9._-]+)/i);
        if (fallbackMatch && fallbackMatch[1]) {
          return fallbackMatch[1].trim().toUpperCase();
        }
      }
    }
    // Extract standard KRR codes if embedded in pasted text (e.g., "Code: RPT-2026-AB12CD")
    const embedded = value.match(/\b((?:RPT|RC|REC|VRF|INV)-[A-Za-z0-9-]+)\b/i);
    if (embedded && embedded[1]) {
      return embedded[1].trim().toUpperCase();
    }
    return value.replace(/\s+/g, '').toUpperCase();
  };

  const handleReceiptVerify = async (rawCode: unknown, res: any, next: any) => {
    try {
      const code = extractVerificationCode(rawCode);
      if (!code) {
        return res.status(400).json({ valid: false, error: 'Please scan a QR code or enter a receipt verification code.' });
      }
      const row = await dbQueryOne<any>(
        `SELECT p.*, s.first_name || ' ' || s.last_name as student_name, s.admission_number,
                i.invoice_number, sch.name as school_name, ver.display_name as verified_by_name
         FROM payments p
         JOIN students s ON s.id = p.student_id
         JOIN invoices i ON i.id = p.invoice_id
         LEFT JOIN schools sch ON sch.id = p.school_id
         LEFT JOIN users ver ON ver.id = p.verified_by_user_id
         WHERE (UPPER(COALESCE(p.verification_code, '')) = ? OR UPPER(COALESCE(p.receipt_number, '')) = ?)
           AND p.entry_type = 'payment'
         ORDER BY p.created_at DESC
         LIMIT 1`,
        [code, code]
      );
      if (!row) {
        return res.status(404).json({
          valid: false,
          code,
          error: `No official fee receipt found matching "${code}". Confirm the QR code or receipt number and try again.`,
        });
      }
      if (row.approval_status !== 'approved') {
        return res.status(409).json({
          valid: false,
          code,
          approvalStatus: row.approval_status,
          error: `Receipt "${code}" exists in the ledger with status "${String(row.approval_status).replace(/_/g, ' ')}" and is not yet officially approved.`,
        });
      }
      res.json({
        valid: true,
        type: 'receipt',
        receipt: {
          schoolName: row.school_name,
          receiptNumber: row.receipt_number,
          verificationCode: row.verification_code,
          invoiceNumber: row.invoice_number,
          studentName: row.student_name,
          admissionNumber: row.admission_number,
          amount: row.amount,
          currency: row.currency,
          paymentMethod: row.payment_method,
          referenceCode: row.reference_code,
          approvedAt: row.approved_at || row.created_at,
          verifiedByName: row.verified_by_name || row.recorded_by_name,
          duplicatePrintCount: row.duplicate_print_count || 0,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  const handleReportCardVerify = async (rawCode: unknown, res: any, next: any) => {
    try {
      const code = extractVerificationCode(rawCode);
      if (!code) {
        return res.status(400).json({ valid: false, error: 'Please scan a QR code or enter a report card verification code.' });
      }
      const row = await dbQueryOne<any>(
        `SELECT irc.*, sch.name as school_name, ap.name as period_name, ay.name as academic_year_name
         FROM issued_report_cards irc
         LEFT JOIN schools sch ON sch.id = irc.school_id
         LEFT JOIN academic_periods ap ON ap.id = irc.period_id
         LEFT JOIN academic_years ay ON ay.id = irc.academic_year_id
         WHERE UPPER(COALESCE(irc.verification_code, '')) = ?
         ORDER BY irc.updated_at DESC
         LIMIT 1`,
        [code]
      );
      if (!row) {
        return res.status(404).json({
          valid: false,
          code,
          error: `No official report card found matching "${code}". Check that you scanned the complete QR code from an approved report card.`,
        });
      }
      if (row.workflow_status !== 'approved') {
        return res.status(409).json({
          valid: false,
          code,
          workflowStatus: row.workflow_status,
          error: `Report card "${code}" is currently "${String(row.workflow_status).replace(/_/g, ' ')}" and has not been officially released yet.`,
        });
      }
      let signaturesApplied: any[] = [];
      try {
        signaturesApplied = JSON.parse(row.signatures_applied_json || '[]');
      } catch {
        signaturesApplied = [];
      }
      res.json({
        valid: true,
        type: 'report_card',
        reportCard: {
          verificationCode: row.verification_code,
          schoolName: row.school_name,
          studentName: row.student_name,
          admissionNumber: row.admission_number,
          classLevelName: row.class_level_name,
          sectionName: row.section_name,
          academicYearName: row.academic_year_name || row.academic_year_id,
          periodName: row.period_name || row.period_id,
          weightedAverage: row.weighted_average,
          classPositionLabel: row.class_position_label,
          promotionDecision: row.promotion_decision,
          approvedByName: row.approved_by_name,
          approvedAt: row.approved_at,
          signaturesApplied,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  router.get('/finance/receipts/verify-public', (req, res, next) => handleReceiptVerify(req.query.code, res, next));
  router.get('/finance/receipts/verify/:code', (req, res, next) => handleReceiptVerify(req.params.code, res, next));
  router.get('/report-cards/verify-public', (req, res, next) => handleReportCardVerify(req.query.code, res, next));
  router.get('/report-cards/verify/:verificationCode', (req, res, next) => handleReportCardVerify(req.params.verificationCode, res, next));

  // ==========================================================================
  // 2. PAYMENT WEBHOOKS, BURSAR VERIFICATION, REFUNDS, PRINT TRACKING
  // ==========================================================================
  router.post('/finance/payments/webhook/:provider', async (req, res, next) => {
    try {
      const provider = String(req.params.provider || '').toLowerCase();
      const secret = (process.env.PAYMENT_WEBHOOK_SECRET || '').trim();
      const sigHeader = String(req.headers['x-krr-signature'] || req.headers['x-webhook-signature'] || '').trim();

      if (!secret) {
        return res.status(503).json({ error: 'PAYMENT_WEBHOOK_SECRET is not configured on the server.' });
      }
      const canonical = JSON.stringify(req.body || {});
      const expectedSig = crypto.createHmac('sha256', secret).update(canonical).digest('hex');
      const sigMatches =
        sigHeader.length === expectedSig.length &&
        crypto.timingSafeEqual(Buffer.from(sigHeader), Buffer.from(expectedSig));

      if (!sigMatches) {
        return res.status(401).json({ error: 'Invalid webhook HMAC signature.' });
      }

      const { eventId, transactionRef, providerTxId, status = 'confirmed' } = req.body || {};
      if (!eventId || !transactionRef) {
        return res.status(400).json({ error: 'eventId and transactionRef are required in webhook payload.' });
      }

      const duplicate = await dbQueryOne<{ id: string }>(
        `SELECT id FROM payment_webhook_events WHERE event_id = ?`,
        [String(eventId)]
      );
      if (duplicate) {
        return res.status(409).json({ error: 'Duplicate webhook event ignored.', idempotent: true });
      }

      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO payment_webhook_events (id, provider, event_id, transaction_ref, signature_valid, payload_json, processed_at)
         VALUES (?, ?, ?, ?, 1, ?, ?)`,
        [`wh_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, provider, String(eventId), String(transactionRef), canonical, now]
      );

      // Update provider_status ONLY; Bursar final approval remains mandatory!
      const nextProviderStatus = status === 'failed' ? 'failed' : 'provider_confirmed';
      const matchingPayment = await dbQueryOne<any>(
        `SELECT * FROM payments WHERE LOWER(reference_code) = LOWER(?) LIMIT 1`,
        [String(transactionRef)]
      );
      if (matchingPayment) {
        await dbExecute(
          `UPDATE payments SET provider_status = ?, provider_tx_id = ? WHERE id = ?`,
          [nextProviderStatus, String(providerTxId || transactionRef), matchingPayment.id]
        );
      }

      res.json({
        ok: true,
        matchedPaymentId: matchingPayment?.id || null,
        providerStatus: nextProviderStatus,
        bursarApprovalStillRequired: true,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/finance/payments/:id/verify', requireAuth, requireModule('finance'), requirePerm('finance', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { action, rejectionReason, internalNotes } = req.body || {};
      if (!['approve', 'reject'].includes(action)) {
        return res.status(400).json({ error: 'Action must be approve or reject.' });
      }
      const cleanInternalNotes = internalNotes !== undefined ? String(internalNotes || '').trim().slice(0, 1000) : undefined;

      const payment = await dbQueryOne<any>(`SELECT * FROM payments WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!payment) return res.status(404).json({ error: 'Payment record not found.' });
      if (payment.approval_status === 'approved' && action === 'approve') {
        return res.status(409).json({ error: 'This payment has already been verified and approved.' });
      }

      const now = new Date().toISOString();
      const invoice = await dbQueryOne<any>(`SELECT * FROM invoices WHERE id = ? AND school_id = ?`, [payment.invoice_id, sid]);
      if (!invoice) return res.status(404).json({ error: 'Linked invoice not found.' });

      if (action === 'approve') {
        if (Number(payment.amount) > Number(invoice.balance_amount) + 0.01) {
          return res.status(400).json({
            error: `Cannot approve: payment (${payment.amount}) exceeds current remaining invoice balance (${invoice.balance_amount}).`,
          });
        }

        const today = now.slice(0, 10);
        const stu = await dbQueryOne<any>(
          `SELECT s.*, es.language as system_language FROM students s LEFT JOIN education_systems es ON es.id = s.education_system_id WHERE s.id = ?`,
          [payment.student_id]
        );
        const lang = stu?.system_language === 'fr' ? 'fr' : 'en';
        const activeTpl =
          (await dbQueryOne<any>(
            `SELECT * FROM receipt_templates WHERE school_id = ? AND is_active = 1 AND language = ? ORDER BY version DESC LIMIT 1`,
            [sid, lang]
          )) ||
          (await dbQueryOne<any>(
            `SELECT * FROM receipt_templates WHERE school_id = ? AND is_active = 1 ORDER BY version DESC LIMIT 1`,
            [sid]
          ));
        const activeBursarSig = await dbQueryOne<any>(
          `SELECT * FROM signatory_authorities WHERE school_id = ? AND role_slot = 'bursar' AND is_authorized = 1 AND valid_from <= ? AND (valid_until IS NULL OR valid_until >= ?) ORDER BY updated_at DESC LIMIT 1`,
          [sid, today, today]
        );

        const prefix = activeTpl?.number_prefix || 'RCP';
        const officialReceipt = payment.receipt_number.startsWith('ACK-')
          ? `${prefix}-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`
          : payment.receipt_number;
        const verifyCode = payment.verification_code || `VRF-${officialReceipt}`;
        const prevBal = Number(invoice.balance_amount || 0);
        const nextBal = Math.max(0, Math.round((prevBal - Number(payment.amount)) * 100) / 100);
        const nextInternalNotes = cleanInternalNotes !== undefined ? cleanInternalNotes : (payment.internal_review_notes || '');

        await runInTransaction(async (tx) => {
          await tx.execute(
            `UPDATE payments
             SET receipt_number = ?, approval_status = 'approved', provider_status = 'confirmed',
                 verification_code = ?, verified_by_user_id = ?,
                 bursar_signatory_name = ?, bursar_signatory_title = ?, bursar_signature_data_url = ?,
                 fee_category_label = ?, previous_balance = ?, remaining_balance = ?, receipt_template_snapshot_json = ?,
                 internal_review_notes = ?,
                 approved_at = ?
             WHERE id = ?`,
            [
              officialReceipt,
              verifyCode,
              req.auth!.user.id,
              activeBursarSig?.signatory_name || req.auth!.user.displayName,
              activeBursarSig?.official_title || 'School Bursar',
              activeBursarSig?.signature_data_url || '',
              payment.fee_category_label || invoice.description || 'School Tuition & Fees',
              prevBal,
              nextBal,
              JSON.stringify(activeTpl || {}),
              nextInternalNotes,
              now,
              payment.id,
            ]
          );

          await tx.execute(
            `INSERT INTO payment_status_history (
               id, school_id, payment_id, from_status, to_status,
               actor_user_id, actor_name, actor_role, reason, internal_notes, created_at
             ) VALUES (?, ?, ?, ?, 'approved', ?, ?, ?, ?, ?, ?)`,
            [
              `psh_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
              sid,
              payment.id,
              String(payment.approval_status || ''),
              req.auth!.user.id,
              req.auth!.user.displayName,
              req.auth!.user.role,
              `Verified and approved by Bursar. Official receipt ${officialReceipt} issued.`,
              nextInternalNotes,
              now,
            ]
          );

          const newPaid = Math.round((Number(invoice.paid_amount) + Number(payment.amount)) * 100) / 100;
          const newBal = Math.max(0, Math.round((Number(invoice.total_amount) - newPaid) * 100) / 100);
          const newStatus = newBal <= 0 ? 'paid' : newPaid > 0 ? 'partially_paid' : 'issued';

          await tx.execute(
            `UPDATE invoices SET paid_amount = ?, balance_amount = ?, status = ?, updated_at = ? WHERE id = ?`,
            [newPaid, newBal, newStatus, now, invoice.id]
          );

          await applyPaymentToInstallments(tx, invoice.id, Number(payment.amount), now);
        });

        if (payment.submitted_by_user_id) {
          await dbExecute(
            `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
             VALUES (?, ?, ?, 'guardian', 'Official Fee Receipt Issued', ?, 'finance', 0, ?)`,
            [
              `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
              sid,
              payment.submitted_by_user_id,
              `Your payment of ${payment.currency} ${payment.amount} (${payment.reference_code}) has been verified by the Bursar. Official Receipt: ${officialReceipt}.`,
              now,
            ]
          );
        }

        await writeAuditLog({
          schoolId: sid,
          action: 'PAYMENT_VERIFIED_APPROVED',
          entityType: 'payment',
          entityId: payment.id,
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          actorName: req.auth!.user.displayName,
          actorRole: req.auth!.user.role,
          details: `Verified and approved payment ${officialReceipt} (${payment.currency} ${payment.amount}, code ${verifyCode}). Invoice ${invoice.invoice_number} updated.`,
        });

        // Best-effort transactional email notification to parent/payer when SMTP is configured
        try {
          const payerUser = payment.submitted_by_user_id
            ? await dbQueryOne<any>(`SELECT email, display_name FROM users WHERE id = ?`, [payment.submitted_by_user_id])
            : await dbQueryOne<any>(
                `SELECT g.email, g.full_name as display_name FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? AND g.email != '' ORDER BY sg.is_primary DESC LIMIT 1`,
                [payment.student_id]
              );
          if (payerUser?.email) {
            const { sendTransactionalEmail } = await import('./services/emailService.ts');
            await sendTransactionalEmail({
              to: String(payerUser.email),
              subject: `Official Fee Receipt Issued: ${officialReceipt}`,
              html: `<p>Dear ${String(payerUser.display_name || 'Parent / Guardian')},</p><p>Your payment of <strong>${payment.currency} ${Number(payment.amount).toLocaleString()}</strong> (Ref: ${payment.reference_code || '-'}) has been verified and approved by the School Bursar.</p><p><strong>Official Receipt Number:</strong> ${officialReceipt}<br/><strong>Verification Code:</strong> ${verifyCode}<br/><strong>Remaining Balance:</strong> ${payment.currency} ${nextBal.toLocaleString()}</p><p>Sign in to your Parent Portal to download your official QR-verified PDF receipt.</p>`,
              text: `Official Fee Receipt Issued: ${officialReceipt}. Amount: ${payment.currency} ${payment.amount}. Verification Code: ${verifyCode}. Remaining Balance: ${payment.currency} ${nextBal}. Sign in to your Parent Portal to download your PDF receipt.`,
            }).catch(() => {});
          }
        } catch {
          // Email delivery is strictly non-fatal when SMTP is not yet configured
        }
      } else {
        const reason = String(rejectionReason || '').trim();
        if (reason.length < 3) {
          return res.status(400).json({
            error: 'A clear rejection reason (minimum 3 characters) is required when rejecting a payment submission.',
            code: 'REJECTION_REASON_REQUIRED',
          });
        }
        const nextInternalNotes = cleanInternalNotes !== undefined ? cleanInternalNotes : (payment.internal_review_notes || '');

        await runInTransaction(async (tx) => {
          await tx.execute(
            `UPDATE payments
             SET approval_status = 'rejected',
                 rejection_reason = ?,
                 internal_review_notes = ?,
                 verified_by_user_id = ?
             WHERE id = ?`,
            [reason, nextInternalNotes, req.auth!.user.id, payment.id]
          );
          await tx.execute(
            `INSERT INTO payment_status_history (
               id, school_id, payment_id, from_status, to_status,
               actor_user_id, actor_name, actor_role, reason, internal_notes, created_at
             ) VALUES (?, ?, ?, ?, 'rejected', ?, ?, ?, ?, ?, ?)`,
            [
              `psh_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
              sid,
              payment.id,
              String(payment.approval_status || ''),
              req.auth!.user.id,
              req.auth!.user.displayName,
              req.auth!.user.role,
              reason,
              nextInternalNotes,
              now,
            ]
          );
        });

        if (payment.submitted_by_user_id) {
          await dbExecute(
            `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
             VALUES (?, ?, ?, 'guardian', 'Fee Payment Submission Rejected', ?, 'finance', 0, ?)`,
            [
              `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
              sid,
              payment.submitted_by_user_id,
              `Your submission (${payment.reference_code}) was rejected by the Bursar: ${reason}`,
              now,
            ]
          );
        }

        // Best-effort transactional email notification on rejection when SMTP is configured
        try {
          if (payment.submitted_by_user_id) {
            const payerUser = await dbQueryOne<any>(`SELECT email, display_name FROM users WHERE id = ?`, [payment.submitted_by_user_id]);
            if (payerUser?.email) {
              const escHtml = (v: string) =>
                v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
              const { sendTransactionalEmail } = await import('./services/emailService.ts');
              await sendTransactionalEmail({
                to: String(payerUser.email),
                subject: `Payment Submission Rejected: ${payment.reference_code || payment.receipt_number}`,
                html: `<p>Dear ${escHtml(String(payerUser.display_name || 'Parent / Guardian'))},</p><p>Your payment submission of <strong>${escHtml(String(payment.currency))} ${Number(payment.amount).toLocaleString()}</strong> (Ref: ${escHtml(String(payment.reference_code || '-'))}) was rejected by the School Bursar.</p><p><strong>Reason:</strong> ${escHtml(reason)}</p><p>Please sign in to your Parent Portal to review and submit corrected payment proof if needed.</p>`,
                text: `Your payment submission (${payment.reference_code || payment.receipt_number}) was rejected by the Bursar. Reason: ${reason}.`,
              }).catch(() => {});
            }
          }
        } catch {
          // Non-fatal when SMTP is not configured
        }

        await writeAuditLog({
          schoolId: sid,
          action: 'PAYMENT_VERIFIED_REJECTED',
          entityType: 'payment',
          entityId: payment.id,
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          actorName: req.auth!.user.displayName,
          actorRole: req.auth!.user.role,
          details: `Rejected pending payment ${payment.receipt_number} (${payment.reference_code}). Reason: ${reason}`,
        });
      }

      res.json({ ok: true, payment: await dbQueryOne(`SELECT * FROM payments WHERE id = ?`, [payment.id]) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/finance/payments/:id/refund', requireAuth, requireModule('finance'), requirePerm('finance', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { amount, reason } = req.body || {};
      if (!reason || String(reason).trim().length < 5) {
        return res.status(400).json({ error: 'A detailed refund justification (min 5 characters) is required.' });
      }
      const orig = await dbQueryOne<any>(`SELECT * FROM payments WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!orig) return res.status(404).json({ error: 'Original payment not found.' });
      if (orig.entry_type !== 'payment' || orig.approval_status !== 'approved') {
        return res.status(400).json({ error: 'Only approved payment entries can be refunded.' });
      }
      const refundAmt = Math.min(Number(orig.amount), Number(amount || orig.amount));
      if (refundAmt <= 0) return res.status(400).json({ error: 'Refund amount must be positive.' });

      const invoice = await dbQueryOne<any>(`SELECT * FROM invoices WHERE id = ?`, [orig.invoice_id]);
      const refId = `rfd_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const refReceipt = `RFD-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
      const now = new Date().toISOString();

      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO payments (
             id, school_id, receipt_number, invoice_id, student_id, entry_type, parent_payment_id,
             amount, currency, payment_method, reference_code, notes, recorded_by_user_id, recorded_by_name,
             verified_by_user_id, approval_status, provider_status, verification_code, approved_at, created_at
           ) VALUES (?, ?, ?, ?, ?, 'refund', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'refunded', 'confirmed', ?, ?, ?)`,
          [
            refId, sid, refReceipt, orig.invoice_id, orig.student_id, orig.id,
            -Math.abs(refundAmt), orig.currency, orig.payment_method, orig.receipt_number,
            `Authorized Refund of ${orig.receipt_number}: ${reason}`, req.auth!.user.id, req.auth!.user.displayName,
            req.auth!.user.id, `VRF-${refReceipt}`, now, now,
          ]
        );
        if (invoice) {
          const newPaid = Math.max(0, Math.round((Number(invoice.paid_amount) - refundAmt) * 100) / 100);
          const newBal = Math.round((Number(invoice.total_amount) - newPaid) * 100) / 100;
          const newStatus = newBal <= 0 ? 'paid' : newPaid > 0 ? 'partially_paid' : 'issued';
          await tx.execute(`UPDATE invoices SET paid_amount = ?, balance_amount = ?, status = ?, updated_at = ? WHERE id = ?`, [
            newPaid, newBal, newStatus, now, invoice.id,
          ]);
        }
      });

      await writeAuditLog({
        schoolId: sid,
        action: 'PAYMENT_REFUNDED',
        entityType: 'payment',
        entityId: orig.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Issued immutable refund ${refReceipt} (-${orig.currency} ${refundAmt}) for ${orig.receipt_number}. Reason: ${reason}`,
      });

      res.status(201).json({ ok: true, refundReceipt: refReceipt });
    } catch (err) {
      next(err);
    }
  });

  router.post('/finance/payments/:id/mark-printed', requireAuth, requireModule('finance'), requirePerm('finance', 'view'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const payment = await dbQueryOne<any>(`SELECT * FROM payments WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!payment) return res.status(404).json({ error: 'Payment not found.' });
      if (payment.approval_status !== 'approved') {
        return res.status(403).json({
          error: 'Official receipts can only be issued for Bursar-approved payments. Pending payments carry a Payment Acknowledgement only.',
        });
      }

      const nextCount = Number(payment.duplicate_print_count || 0) + 1;
      await dbExecute(`UPDATE payments SET duplicate_print_count = ? WHERE id = ?`, [nextCount, payment.id]);

      await writeAuditLog({
        schoolId: sid,
        action: 'RECEIPT_PRINTED',
        entityType: 'payment',
        entityId: payment.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Printed receipt ${payment.receipt_number} (copy #${nextCount}).`,
      });

      res.json({
        duplicatePrintCount: nextCount,
        isDuplicateCopy: nextCount > 1,
        copyLabel: nextCount <= 1 ? 'ORIGINAL RECEIPT' : `DUPLICATE COPY #${nextCount - 1}`,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // 3. INSTALLMENT PLANS & REMINDER SCHEDULER ENDPOINTS
  // ==========================================================================
  router.get('/finance/installments', requireAuth, requireModule('finance'), requirePerm('finance', 'view'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      await syncInstallmentStatuses(sid);
      const u = req.auth!.user;

      let plans: any[] = [];
      let items: any[] = [];
      if (u.role === 'guardian' || u.dutyPostCode === 'guardian') {
        plans = await dbQueryAll(
          `SELECT ip.* FROM installment_plans ip
           JOIN student_guardians sg ON sg.student_id = ip.student_id
           WHERE ip.school_id = ? AND sg.guardian_id = ? ORDER BY ip.created_at DESC`,
          [sid, u.linkedGuardianId || '']
        );
        items = await dbQueryAll(
          `SELECT ii.*, inv.invoice_number, ip.plan_title, ip.currency
           FROM installment_items ii
           JOIN installment_plans ip ON ip.id = ii.plan_id
           JOIN invoices inv ON inv.id = ii.invoice_id
           JOIN student_guardians sg ON sg.student_id = ii.student_id
           WHERE ii.school_id = ? AND sg.guardian_id = ? ORDER BY ii.due_date ASC`,
          [sid, u.linkedGuardianId || '']
        );
      } else {
        plans = await dbQueryAll(`SELECT * FROM installment_plans WHERE school_id = ? ORDER BY created_at DESC`, [sid]);
        items = await dbQueryAll(
          `SELECT ii.*, inv.invoice_number, ip.plan_title, ip.currency, s.first_name || ' ' || s.last_name as student_name
           FROM installment_items ii
           JOIN installment_plans ip ON ip.id = ii.plan_id
           JOIN invoices inv ON inv.id = ii.invoice_id
           JOIN students s ON s.id = ii.student_id
           WHERE ii.school_id = ? ORDER BY ii.due_date ASC`,
          [sid]
        );
      }

      res.json({ plans, items });
    } catch (err) {
      next(err);
    }
  });

  router.post('/finance/installments', requireAuth, requireModule('finance'), requirePerm('finance', 'create'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { invoiceId, planTitle, installments } = req.body || {};
      if (!invoiceId || !Array.isArray(installments) || installments.length === 0) {
        return res.status(400).json({ error: 'Invoice ID and at least one installment schedule item are required.' });
      }

      const invoice = await dbQueryOne<any>(
        `SELECT i.*, s.first_name || ' ' || s.last_name as student_name FROM invoices i JOIN students s ON s.id = i.student_id WHERE i.id = ? AND i.school_id = ?`,
        [invoiceId, sid]
      );
      if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });

      const planId = `iplan_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();

      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO installment_plans (id, school_id, invoice_id, student_id, student_name, plan_title, total_amount, currency, installment_count, status, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
          [planId, sid, invoice.id, invoice.student_id, invoice.student_name, planTitle || `${invoice.invoice_number} Schedule`, invoice.total_amount, invoice.currency, installments.length, req.auth!.user.id, now, now]
        );

        let idx = 1;
        for (const item of installments) {
          await tx.execute(
            `INSERT INTO installment_items (id, school_id, plan_id, invoice_id, student_id, sequence_number, label, amount_due, amount_paid, due_date, grace_days, status, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'pending', ?)`,
            [
              `inst_${Date.now()}_${idx}_${crypto.randomBytes(2).toString('hex')}`,
              sid,
              planId,
              invoice.id,
              invoice.student_id,
              idx,
              item.label || `Installment #${idx}`,
              Number(item.amountDue),
              item.dueDate,
              Number(item.graceDays ?? 7),
              now,
            ]
          );
          idx++;
        }
      });

      await syncInstallmentStatuses(sid);
      res.status(201).json({ id: planId });
    } catch (err) {
      next(err);
    }
  });

  router.get('/finance/reminders', requireAuth, requireModule('finance'), requirePerm('finance', 'view'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const rows = await dbQueryAll<any>(
        `SELECT pr.*, s.first_name || ' ' || s.last_name as student_name, inv.invoice_number
         FROM payment_reminders pr
         LEFT JOIN students s ON s.id = pr.student_id
         LEFT JOIN invoices inv ON inv.id = pr.invoice_id
         WHERE pr.school_id = ?
         ORDER BY pr.created_at DESC LIMIT 120`,
        [sid]
      );
      res.json({ reminders: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/finance/reminders/dispatch', requireAuth, requireModule('finance'), requirePerm('finance', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { forceAllUnpaid = false } = req.body || {};
      const result = await processDuePaymentReminders({ schoolId: sid, forceAllUnpaid: Boolean(forceAllUnpaid) });

      await writeAuditLog({
        schoolId: sid,
        action: 'PAYMENT_REMINDERS_DISPATCHED',
        entityType: 'payment_reminders',
        entityId: sid,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Checked ${result.checked} unpaid installments; created ${result.created} reminder logs (${result.inAppSent} in-app, ${result.emailsSent} email, ${result.skippedDuplicate} deduplicated).`,
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // 4. REPORT CARD GOVERNANCE: LANGUAGE, TRANSLATIONS, CURRENCY & MINISTRY LABELS
  // ==========================================================================
  router.get('/report-cards/governance/config', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const school = await dbQueryOne<any>(`SELECT * FROM schools WHERE id = ?`, [sid]);
      const currencyPolicy = await getSchoolCurrencyPolicy(sid);
      const translations = await resolveSchoolTranslations(sid);
      const languages = await dbQueryAll<any>(`SELECT * FROM supported_languages WHERE is_active = 1 ORDER BY is_default DESC, code ASC`);
      const currencies = await dbQueryAll<any>(`SELECT * FROM supported_currencies WHERE is_active = 1 ORDER BY sort_order ASC`);

      res.json({
        school: school
          ? {
              id: school.id,
              name: school.name,
              shortName: school.short_name,
              motto: school.motto,
              country: school.country || 'CM',
              region: school.region || '',
              division: school.division || '',
              ministryLabels: JSON.parse(school.ministry_labels_json || '{}'),
              defaultLanguage: school.default_language || 'en',
              allowedLanguages: JSON.parse(school.allowed_languages_json || '["en","fr"]'),
              reportCardLanguageMode: school.report_card_language_mode || 'bilingual',
              defaultCurrency: currencyPolicy.defaultCurrency,
              currencyDisplayFormat: currencyPolicy.displayFormat,
              allowedCurrencies: currencyPolicy.allowedCurrencies,
              multiCurrencyEnabled: currencyPolicy.multiCurrencyEnabled,
              decimalPrecision: currencyPolicy.decimalPrecision,
              locale: currencyPolicy.locale,
            }
          : null,
        languages,
        currencies,
        translations,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/report-cards/governance/config', requireAuth, requirePerm('administration', 'manage'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const b = req.body || {};
      const now = new Date().toISOString();
      const allowedLangs = Array.isArray(b.allowedLanguages) && b.allowedLanguages.length > 0 ? b.allowedLanguages : ['en', 'fr'];
      const allowedCur = Array.isArray(b.allowedCurrencies) && b.allowedCurrencies.length > 0 ? b.allowedCurrencies : ['XAF'];

      await dbExecute(
        `UPDATE schools SET
           country = COALESCE(?, country),
           region = COALESCE(?, region),
           division = COALESCE(?, division),
           ministry_labels_json = COALESCE(?, ministry_labels_json),
           default_language = COALESCE(?, default_language),
           allowed_languages_json = ?,
           report_card_language_mode = COALESCE(?, report_card_language_mode),
           default_currency = COALESCE(?, default_currency),
           currency_display_format = COALESCE(?, currency_display_format),
           allowed_currencies_json = ?,
           multi_currency_enabled = COALESCE(?, multi_currency_enabled),
           decimal_precision = COALESCE(?, decimal_precision),
           locale = COALESCE(?, locale),
           updated_at = ?
         WHERE id = ?`,
        [
          b.country ? String(b.country).toUpperCase() : null,
          b.region !== undefined ? String(b.region) : null,
          b.division !== undefined ? String(b.division) : null,
          b.ministryLabels ? JSON.stringify(b.ministryLabels) : null,
          b.defaultLanguage || null,
          JSON.stringify(allowedLangs),
          b.reportCardLanguageMode || null,
          b.defaultCurrency ? String(b.defaultCurrency).toUpperCase() : null,
          b.currencyDisplayFormat || null,
          JSON.stringify(allowedCur),
          b.multiCurrencyEnabled === undefined ? null : b.multiCurrencyEnabled ? 1 : 0,
          b.decimalPrecision === undefined ? null : Number(b.decimalPrecision),
          b.locale || null,
          now,
          sid,
        ]
      );

      await writeAuditLog({
        schoolId: sid,
        action: 'REPORT_CARD_GOVERNANCE_UPDATED',
        entityType: 'school',
        entityId: sid,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated school language mode (${b.reportCardLanguageMode || 'unchanged'}), ministry header labels, and currency defaults (${b.defaultCurrency || 'unchanged'}).`,
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/report-cards/translations', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const keys = await dbQueryAll<any>(`SELECT * FROM translation_keys ORDER BY namespace ASC, key_name ASC`);
      const overrides = await dbQueryAll<any>(`SELECT * FROM school_translations WHERE school_id = ?`, [sid]);
      const resolved = await resolveSchoolTranslations(sid);
      const audit = await auditMissingTranslations(sid);
      res.json({ keys, overrides, resolved, audit });
    } catch (err) {
      next(err);
    }
  });

  router.put('/report-cards/translations', requireAuth, requirePerm('administration', 'manage'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { entries } = req.body || {};
      if (!Array.isArray(entries)) {
        return res.status(400).json({ error: 'entries array is required.' });
      }
      const now = new Date().toISOString();
      await runInTransaction(async (tx) => {
        for (const item of entries) {
          if (!item?.keyName || !item?.languageCode || !['en', 'fr'].includes(item.languageCode)) continue;
          const id = `st_${sid}_${item.languageCode}_${String(item.keyName).replace(/[^a-z0-9_]/gi, '_')}`;
          await tx.execute(
            `INSERT INTO school_translations (id, school_id, language_code, key_name, translated_text, updated_by, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (school_id, language_code, key_name) DO UPDATE SET
               translated_text = excluded.translated_text,
               updated_by = excluded.updated_by,
               updated_at = excluded.updated_at`,
            [id, sid, item.languageCode, String(item.keyName), String(item.translatedText || ''), req.auth!.user.email, now]
          );
        }
      });
      res.json({ ok: true, resolved: await resolveSchoolTranslations(sid), audit: await auditMissingTranslations(sid) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/report-cards/translations/audit', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      res.json(await auditMissingTranslations(sid));
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // 5. GRADING SCALES, NON-OVERLAPPING BANDS, COMPETENCY & PERFORMANCE LEVELS
  // ==========================================================================
  router.get('/report-cards/grading-scales', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const scales = await dbQueryAll<any>(`SELECT * FROM school_grading_scales WHERE school_id = ? ORDER BY is_default DESC, created_at ASC`, [sid]);
      const fullScales = await Promise.all(
        scales.map(async (s) => getSchoolActiveGradingScale(sid, s.id))
      );
      res.json({ scales: fullScales.filter(Boolean) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/report-cards/grading-scales', requireAuth, requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const b = req.body || {};
      if (!b.name) return res.status(400).json({ error: 'Scale name is required.' });
      const id = `scale_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      await runInTransaction(async (tx) => {
        if (b.isDefault) {
          await tx.execute(`UPDATE school_grading_scales SET is_default = 0 WHERE school_id = ?`, [sid]);
        }
        await tx.execute(
          `INSERT INTO school_grading_scales (id, school_id, name, education_system_id, max_mark, pass_mark, rounding_precision, is_default, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          [id, sid, String(b.name).trim(), b.educationSystemId || null, Number(b.maxMark || 20), Number(b.passMark || 10), Number(b.roundingPrecision ?? 2), b.isDefault ? 1 : 0, now, now]
        );
      });
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.put('/report-cards/grading-scales/:id/bands', requireAuth, requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const scale = await dbQueryOne<any>(`SELECT * FROM school_grading_scales WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!scale) return res.status(404).json({ error: 'Grading scale not found.' });

      const { bands, competencyRemarks, performanceLevels, maxMark, passMark, roundingPrecision, name } = req.body || {};
      const targetMaxMark = Number(maxMark ?? scale.max_mark ?? 20);

      if (Array.isArray(bands)) {
        const validation = validateBandsNoOverlapOrGaps(bands, targetMaxMark);
        if (!validation.valid) {
          return res.status(400).json({
            error: 'Grading bands failed boundary validation (overlaps or gaps detected).',
            validationErrors: validation.errors,
          });
        }
      }

      const now = new Date().toISOString();
      await runInTransaction(async (tx) => {
        await tx.execute(
          `UPDATE school_grading_scales SET name = COALESCE(?, name), max_mark = ?, pass_mark = ?, rounding_precision = ?, updated_at = ? WHERE id = ?`,
          [name ? String(name).trim() : null, targetMaxMark, Number(passMark ?? scale.pass_mark ?? 10), Number(roundingPrecision ?? scale.rounding_precision ?? 2), now, scale.id]
        );

        if (Array.isArray(bands)) {
          await tx.execute(`DELETE FROM grading_bands WHERE scale_id = ? AND school_id = ?`, [scale.id, sid]);
          let idx = 1;
          for (const b of bands) {
            await tx.execute(
              `INSERT INTO grading_bands (id, school_id, scale_id, min_mark, max_mark, min_inclusive, max_inclusive, grade_letter, gpa_point, en_remark, fr_remark, performance_level, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                b.id || `gb_${Date.now()}_${idx}`,
                sid,
                scale.id,
                Number(b.minMark),
                Number(b.maxMark),
                b.minInclusive ? 1 : 0,
                b.maxInclusive ? 1 : 0,
                String(b.gradeLetter).trim(),
                Number(b.gpaPoint || 0),
                String(b.enRemark || ''),
                String(b.frRemark || ''),
                String(b.performanceLevel || 'LEVEL II'),
                idx++,
              ]
            );
          }
        }

        if (Array.isArray(competencyRemarks)) {
          await tx.execute(`DELETE FROM competency_remarks WHERE scale_id = ? AND school_id = ?`, [scale.id, sid]);
          let idx = 1;
          for (const c of competencyRemarks) {
            await tx.execute(
              `INSERT INTO competency_remarks (id, school_id, scale_id, code, en_label, fr_label, min_mark, max_mark, min_inclusive, max_inclusive, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                c.id || `cr_${Date.now()}_${idx}`,
                sid,
                scale.id,
                String(c.code).trim(),
                String(c.enLabel || ''),
                String(c.frLabel || ''),
                Number(c.minMark),
                Number(c.maxMark),
                c.minInclusive === false ? 0 : 1,
                c.maxInclusive ? 1 : 0,
                idx++,
              ]
            );
          }
        }

        if (Array.isArray(performanceLevels)) {
          await tx.execute(`DELETE FROM performance_level_descriptions WHERE scale_id = ? AND school_id = ?`, [scale.id, sid]);
          let idx = 1;
          for (const p of performanceLevels) {
            await tx.execute(
              `INSERT INTO performance_level_descriptions (id, school_id, scale_id, level_code, en_title, fr_title, min_mark, max_mark, en_description, fr_description, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                p.id || `pld_${Date.now()}_${idx}`,
                sid,
                scale.id,
                String(p.levelCode).trim(),
                String(p.enTitle || ''),
                String(p.frTitle || ''),
                Number(p.minMark),
                Number(p.maxMark),
                String(p.enDescription || ''),
                String(p.frDescription || ''),
                idx++,
              ]
            );
          }
        }
      });

      await writeAuditLog({
        schoolId: sid,
        action: 'GRADING_SCALE_BANDS_UPDATED',
        entityType: 'school_grading_scale',
        entityId: scale.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated grading scale '${scale.name}' (maxMark=${targetMaxMark}) with non-overlapping intervals.`,
      });

      res.json({ ok: true, scale: await getSchoolActiveGradingScale(sid, scale.id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/report-cards/grading-scales/evaluate', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { mark, maxMark = 20, scaleId, educationSystemId } = req.body || {};
      const scale = await getSchoolActiveGradingScale(sid, scaleId, educationSystemId);
      const evaluation = evaluateMarkAgainstScale(Number(mark || 0), Number(maxMark || 20), scale);
      res.json({ evaluation, scaleId: scale?.id || null });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // 6. BILINGUAL TEACHER COMMENT BANK & CONDUCT EVALUATION CRITERIA
  // ==========================================================================
  router.get('/report-cards/comment-bank', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const categories = await dbQueryAll<any>(
        `SELECT * FROM teacher_comment_categories WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`,
        [sid]
      );
      const comments = await dbQueryAll<any>(
        `SELECT * FROM teacher_comments WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC, code ASC`,
        [sid]
      );
      res.json({ categories, comments });
    } catch (err) {
      next(err);
    }
  });

  router.post('/report-cards/comment-bank', requireAuth, requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { categoryId, code, enText, frText, severityTag = 'neutral', sortOrder = 10 } = req.body || {};
      if (!categoryId || !code || !enText || !frText) {
        return res.status(400).json({ error: 'Category, code, English text, and French text are all required.' });
      }
      const id = `tc_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO teacher_comments (id, school_id, category_id, code, en_text, fr_text, severity_tag, sort_order, is_active, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [id, sid, categoryId, String(code).trim(), String(enText).trim(), String(frText).trim(), severityTag, Number(sortOrder || 10), req.auth!.user.email, now]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.put('/report-cards/comment-bank/:id', requireAuth, requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { code, enText, frText, severityTag, isActive } = req.body || {};
      await dbExecute(
        `UPDATE teacher_comments SET
           code = COALESCE(?, code),
           en_text = COALESCE(?, en_text),
           fr_text = COALESCE(?, fr_text),
           severity_tag = COALESCE(?, severity_tag),
           is_active = COALESCE(?, is_active)
         WHERE id = ? AND school_id = ?`,
        [
          code ? String(code).trim() : null,
          enText ? String(enText).trim() : null,
          frText ? String(frText).trim() : null,
          severityTag || null,
          isActive === undefined ? null : isActive ? 1 : 0,
          req.params.id,
          sid,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/report-cards/comment-bank/:id', requireAuth, requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      await dbExecute(`UPDATE teacher_comments SET is_active = 0 WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/report-cards/conduct-criteria', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const criteria = await dbQueryAll<any>(
        `SELECT * FROM report_card_conduct_criteria WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`,
        [sid]
      );
      res.json({ criteria });
    } catch (err) {
      next(err);
    }
  });

  router.post('/report-cards/conduct-criteria', requireAuth, requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { code, enLabel, frLabel, maxRating = 5, weight = 1, sortOrder = 10 } = req.body || {};
      if (!code || !enLabel || !frLabel) {
        return res.status(400).json({ error: 'Code, English label, and French label are required.' });
      }
      const id = `rcc_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      await dbExecute(
        `INSERT INTO report_card_conduct_criteria (id, school_id, code, en_label, fr_label, max_rating, weight, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [id, sid, String(code).trim().toUpperCase(), String(enLabel).trim(), String(frLabel).trim(), Number(maxRating || 5), Number(weight || 1), Number(sortOrder || 10)]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // 7. REPORT CARD ASSETS (UPLOADS) & BACK-COVER PROGRAMME CARDS
  // ==========================================================================
  router.get('/report-cards/assets', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const assets = await dbQueryAll<any>(
        `SELECT * FROM school_report_assets WHERE school_id = ? AND is_active = 1 ORDER BY updated_at DESC`,
        [sid]
      );
      res.json({ assets });
    } catch (err) {
      next(err);
    }
  });

  router.post('/report-cards/assets', requireAuth, requirePerm('administration', 'manage'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { assetType, label, fileName, mimeType, base64Content } = req.body || {};
      if (!assetType || !label || !fileName || !mimeType || !base64Content) {
        return res.status(400).json({ error: 'assetType, label, fileName, mimeType, and base64Content are required.' });
      }
      if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(mimeType)) {
        return res.status(400).json({ error: 'Report card media assets must be PNG, JPEG, or WEBP images (max 5 MB).' });
      }
      const assetId = `sra_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const stored = await storeFileUnified({
        schoolId: sid,
        originalName: String(fileName),
        mimeType: String(mimeType),
        base64Content: String(base64Content),
        entityType: `report_asset_${assetType}`,
        entityId: assetId,
        accessLevel: 'public',
        ownerUserId: req.auth!.user.id,
        maxBytes: 5 * 1024 * 1024,
      });

      if (!stored.publicUrl) {
        return res.status(502).json({
          error: 'Cloud media provider did not return a public URL for the uploaded asset. Check Cloudinary or Supabase school-media bucket configuration.',
          code: 'CLOUD_PUBLIC_URL_MISSING',
        });
      }
      const resolvedUrl = stored.publicUrl;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO school_report_assets (id, school_id, asset_type, label, file_id, asset_url, mime_type, is_active, uploaded_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [assetId, sid, String(assetType), String(label).trim(), stored.id, resolvedUrl, mimeType, req.auth!.user.email, now, now]
      );

      res.status(201).json({ id: assetId, fileId: stored.id, assetUrl: resolvedUrl });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/report-cards/assets/:id', requireAuth, requirePerm('administration', 'manage'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      await dbExecute(`UPDATE school_report_assets SET is_active = 0, updated_at = ? WHERE id = ? AND school_id = ?`, [
        new Date().toISOString(),
        req.params.id,
        sid,
      ]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/report-cards/programme-cards', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const cards = await dbQueryAll<any>(
        `SELECT * FROM report_card_programme_cards WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`,
        [sid]
      );
      res.json({ cards });
    } catch (err) {
      next(err);
    }
  });

  router.post('/report-cards/programme-cards', requireAuth, requirePerm('administration', 'manage'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const b = req.body || {};
      if (!b.code || !b.enTitle || !b.frTitle) {
        return res.status(400).json({ error: 'Code, English title, and French title are required.' });
      }
      const id = `rpc_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO report_card_programme_cards (
           id, school_id, code, en_title, fr_title, en_subtitle, fr_subtitle, en_description, fr_description,
           linked_trade_id, linked_programme_id, image_asset_id, image_url, sort_order, is_active, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          id, sid, String(b.code).trim(), String(b.enTitle).trim(), String(b.frTitle).trim(),
          String(b.enSubtitle || ''), String(b.frSubtitle || ''),
          String(b.enDescription || ''), String(b.frDescription || ''),
          b.linkedTradeId || null, b.linkedProgrammeId || null, b.imageAssetId || null, b.imageUrl || '',
          Number(b.sortOrder || 10), now, now,
        ]
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/report-cards/programme-cards/:id', requireAuth, requirePerm('administration', 'manage'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      await dbExecute(`UPDATE report_card_programme_cards SET is_active = 0, updated_at = ? WHERE id = ? AND school_id = ?`, [
        new Date().toISOString(),
        req.params.id,
        sid,
      ]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // 8. REPORT CARD TEMPLATES, DIGITAL SIGNATORIES & ISSUANCE WORKFLOW
  // ==========================================================================
  router.get('/report-cards/templates', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const rows = await dbQueryAll<any>(
        `SELECT * FROM report_card_templates WHERE school_id = ? ORDER BY version DESC, created_at DESC`,
        [sid]
      );
      res.json({
        templates: rows.map((t) => ({
          ...t,
          columns: JSON.parse(t.columns_json || '[]'),
          signatureSlots: JSON.parse(t.signature_slots_json || '[]'),
          coverConfig: JSON.parse(t.cover_config_json || '{}'),
          backCoverConfig: JSON.parse(t.back_cover_config_json || '{}'),
          pageOrder: JSON.parse(t.page_order_json || '["front_cover","academic_evaluation","grading_reference","teacher_comments_bank","conduct_and_signatures","back_cover"]'),
          includedPages: JSON.parse(t.included_pages_json || '["front_cover","academic_evaluation","grading_reference","teacher_comments_bank","conduct_and_signatures","back_cover"]'),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/report-cards/templates', requireAuth, requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const b = req.body || {};
      if (!b.name) return res.status(400).json({ error: 'Template name is required.' });

      const maxVer = await dbQueryOne<{ v: number | string }>(
        `SELECT COALESCE(MAX(version), 0) as v FROM report_card_templates WHERE school_id = ?`,
        [sid]
      );
      const nextVersion = Number(maxVer?.v || 0) + 1;
      const id = `rct_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const activate = b.activate !== false;
      const defaultPages = ['front_cover', 'academic_evaluation', 'grading_reference', 'teacher_comments_bank', 'conduct_and_signatures', 'back_cover'];

      await runInTransaction(async (tx) => {
        if (activate) {
          await tx.execute(`UPDATE report_card_templates SET is_active = 0 WHERE school_id = ?`, [sid]);
        }
        await tx.execute(
          `INSERT INTO report_card_templates (
             id, school_id, version, name, page_size, orientation, primary_color, accent_color,
             header_text, footer_text, watermark_text, show_logo, show_motto, show_photo, show_qr_code,
             show_conduct, show_class_position, columns_json, signature_slots_json,
             cover_config_json, back_cover_config_json, page_order_json, included_pages_json,
             language_mode, max_mark_scale, rounding_precision,
             is_active, created_by, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id, sid, nextVersion, String(b.name).trim(), b.pageSize || 'A4', b.orientation || 'portrait',
            b.primaryColor || '#1e3a8a', b.accentColor || '#0f172a',
            b.headerText || '', b.footerText || '', b.watermarkText || 'OFFICIAL RECORD',
            b.showLogo === false ? 0 : 1,
            b.showMotto === false ? 0 : 1,
            b.showPhoto === false ? 0 : 1,
            b.showQrCode === false ? 0 : 1,
            b.showConduct === false ? 0 : 1,
            b.showClassPosition === false ? 0 : 1,
            JSON.stringify(Array.isArray(b.columns) ? b.columns : ['subject', 'coefficient', 'ca', 'exam', 'total', 'grade', 'remarks']),
            JSON.stringify(Array.isArray(b.signatureSlots) ? b.signatureSlots : ['class_teacher', 'exam_officer', 'vice_principal', 'principal']),
            JSON.stringify(b.coverConfig || {}),
            JSON.stringify(b.backCoverConfig || {}),
            JSON.stringify(Array.isArray(b.pageOrder) ? b.pageOrder : defaultPages),
            JSON.stringify(Array.isArray(b.includedPages) ? b.includedPages : defaultPages),
            b.languageMode || 'bilingual',
            Number(b.maxMarkScale || 20),
            Number(b.roundingPrecision ?? 2),
            activate ? 1 : 0,
            req.auth!.user.id,
            now,
          ]
        );
      });

      res.status(201).json({ id, version: nextVersion });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/report-cards/templates/:id', requireAuth, requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const existing = await dbQueryOne<any>(`SELECT * FROM report_card_templates WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!existing) return res.status(404).json({ error: 'Report card template not found.' });

      const b = req.body || {};
      const nextPrimary = b.primaryColor ?? existing.primary_color;
      const nextAccent = b.accentColor ?? existing.accent_color;
      const nextCover = b.coverConfig !== undefined ? JSON.stringify(b.coverConfig || {}) : existing.cover_config_json;
      const nextBackCover = b.backCoverConfig !== undefined ? JSON.stringify(b.backCoverConfig || {}) : existing.back_cover_config_json;
      const nextOrder = Array.isArray(b.pageOrder) ? JSON.stringify(b.pageOrder) : existing.page_order_json;
      const nextIncluded = Array.isArray(b.includedPages) ? JSON.stringify(b.includedPages) : existing.included_pages_json;

      await dbExecute(
        `UPDATE report_card_templates SET
           name = ?, primary_color = ?, accent_color = ?, header_text = ?, footer_text = ?, watermark_text = ?,
           show_logo = ?, show_motto = ?, show_photo = ?, show_qr_code = ?, show_conduct = ?, show_class_position = ?,
           columns_json = ?, signature_slots_json = ?, cover_config_json = ?, back_cover_config_json = ?,
           page_order_json = ?, included_pages_json = ?, language_mode = ?, max_mark_scale = ?, rounding_precision = ?
         WHERE id = ? AND school_id = ?`,
        [
          b.name ? String(b.name).trim() : existing.name,
          nextPrimary,
          nextAccent,
          b.headerText ?? existing.header_text,
          b.footerText ?? existing.footer_text,
          b.watermarkText ?? existing.watermark_text,
          b.showLogo !== undefined ? (b.showLogo ? 1 : 0) : existing.show_logo,
          b.showMotto !== undefined ? (b.showMotto ? 1 : 0) : existing.show_motto,
          b.showPhoto !== undefined ? (b.showPhoto ? 1 : 0) : existing.show_photo,
          b.showQrCode !== undefined ? (b.showQrCode ? 1 : 0) : existing.show_qr_code,
          b.showConduct !== undefined ? (b.showConduct ? 1 : 0) : existing.show_conduct,
          b.showClassPosition !== undefined ? (b.showClassPosition ? 1 : 0) : existing.show_class_position,
          Array.isArray(b.columns) ? JSON.stringify(b.columns) : existing.columns_json,
          Array.isArray(b.signatureSlots) ? JSON.stringify(b.signatureSlots) : existing.signature_slots_json,
          nextCover,
          nextBackCover,
          nextOrder,
          nextIncluded,
          b.languageMode ?? existing.language_mode,
          b.maxMarkScale !== undefined ? Number(b.maxMarkScale) : existing.max_mark_scale,
          b.roundingPrecision !== undefined ? Number(b.roundingPrecision) : existing.rounding_precision,
          existing.id,
          sid,
        ]
      );

      await writeAuditLog({
        schoolId: sid,
        action: 'REPORT_CARD_TEMPLATE_UPDATED',
        entityType: 'report_card_template',
        entityId: existing.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated report card layout & cover designer configuration for template '${b.name || existing.name}' (v${existing.version}).`,
      });

      res.json({ ok: true, template: await dbQueryOne(`SELECT * FROM report_card_templates WHERE id = ?`, [existing.id]) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/report-cards/templates/:id/activate', requireAuth, requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      await runInTransaction(async (tx) => {
        await tx.execute(`UPDATE report_card_templates SET is_active = 0 WHERE school_id = ?`, [sid]);
        await tx.execute(`UPDATE report_card_templates SET is_active = 1 WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/report-cards/signatories', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const rows = await dbQueryAll<any>(`SELECT * FROM signatory_authorities WHERE school_id = ? ORDER BY updated_at DESC`, [sid]);
      res.json({ signatories: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/report-cards/signatories', requireAuth, requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { roleSlot, signatoryName, officialTitle, signatureDataUrl, signatoryUserId, validFrom, validUntil, isAuthorized = true } = req.body || {};
      if (!roleSlot || !signatoryName || !officialTitle || !signatureDataUrl) {
        return res.status(400).json({ error: 'Role slot, signatory name, official title, and signature graphic are required.' });
      }
      if (!String(signatureDataUrl).startsWith('data:image/')) {
        return res.status(400).json({ error: 'Signature must be a valid image data URL (PNG or SVG).' });
      }

      const id = `sig_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO signatory_authorities (
           id, school_id, role_slot, signatory_user_id, signatory_name, official_title,
           signature_data_url, is_authorized, valid_from, valid_until, updated_by, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, sid, roleSlot, signatoryUserId || null, signatoryName.trim(), officialTitle.trim(),
          signatureDataUrl, isAuthorized ? 1 : 0, validFrom || now.slice(0, 10), validUntil || null, req.auth!.user.id, now,
        ]
      );

      await writeAuditLog({
        schoolId: sid,
        action: 'SIGNATORY_AUTHORITY_SAVED',
        entityType: 'signatory_authority',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Registered signatory '${signatoryName}' for slot '${roleSlot}' (authorized=${Boolean(isAuthorized)}).`,
      });

      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/report-cards/signatories/:id', requireAuth, requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { isAuthorized } = req.body || {};
      await dbExecute(
        `UPDATE signatory_authorities SET is_authorized = ?, updated_by = ?, updated_at = ? WHERE id = ? AND school_id = ?`,
        [isAuthorized ? 1 : 0, req.auth!.user.id, new Date().toISOString(), req.params.id, sid]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/report-cards', requireAuth, requireModule('results'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const u = req.auth!.user;
      let rows: any[] = [];
      const baseSelect = `SELECT irc.*, ap.name as period_name, ay.name as academic_year_name,
                                 stu.date_of_birth as student_dob, stu.place_of_birth as student_pob,
                                 stu.gender as student_gender, stu.is_repeater as student_repeater,
                                 stu.unique_identifier as student_unique_id,
                                 COALESCE(stu.education_level_code, 'secondary') as education_level_code,
                                 COALESCE((SELECT g.full_name FROM guardians g JOIN student_guardians sgu ON sgu.guardian_id = g.id WHERE sgu.student_id = stu.id ORDER BY sgu.is_primary DESC LIMIT 1), stu.emergency_contact, '') as guardian_name,
                                 COALESCE((SELECT g.phone FROM guardians g JOIN student_guardians sgu ON sgu.guardian_id = g.id WHERE sgu.student_id = stu.id ORDER BY sgu.is_primary DESC LIMIT 1), stu.phone, '') as guardian_phone
                          FROM issued_report_cards irc
                          LEFT JOIN academic_periods ap ON ap.id = irc.period_id
                          LEFT JOIN academic_years ay ON ay.id = irc.academic_year_id
                          LEFT JOIN students stu ON stu.id = irc.student_id`;

      if (u.role === 'guardian' || u.dutyPostCode === 'guardian') {
        rows = await dbQueryAll(
          `${baseSelect} JOIN student_guardians sg ON sg.student_id = irc.student_id
           WHERE irc.school_id = ? AND sg.guardian_id = ? AND irc.workflow_status = 'approved' AND irc.is_superseded = 0
           ORDER BY irc.updated_at DESC`,
          [sid, u.linkedGuardianId || '']
        );
      } else if (u.role === 'student' || u.dutyPostCode === 'student') {
        rows = await dbQueryAll(
          `${baseSelect} WHERE irc.school_id = ? AND irc.student_id = ? AND irc.workflow_status = 'approved' AND irc.is_superseded = 0 ORDER BY irc.updated_at DESC`,
          [sid, u.linkedStudentId || '']
        );
      } else {
        const canReadCards =
          req.auth!.isPlatformSuperAdmin ||
          hasPermission(req.auth!.permissions, 'results', 'view') ||
          hasPermission(req.auth!.permissions, 'results', 'export') ||
          hasPermission(req.auth!.permissions, 'results', 'approve') ||
          hasPermission(req.auth!.permissions, 'documents', 'export');
        if (!canReadCards) {
          return res.status(403).json({ error: 'Report card view or export permission is required.' });
        }
        rows = await dbQueryAll(`${baseSelect} WHERE irc.school_id = ? ORDER BY irc.updated_at DESC`, [sid]);
      }

      res.json({
        reportCards: rows.map((r) => ({
          ...r,
          templateSnapshot: JSON.parse(r.template_snapshot_json || '{}'),
          resultsSnapshot: JSON.parse(r.results_snapshot_json || '[]'),
          attendanceSnapshot: JSON.parse(r.attendance_snapshot_json || '{}'),
          gradingScaleSnapshot: JSON.parse(r.grading_scale_snapshot_json || '{}'),
          competencyRemarksSnapshot: JSON.parse(r.competency_remarks_snapshot_json || '[]'),
          commentBankSnapshot: JSON.parse(r.comment_bank_snapshot_json || '{}'),
          conductEvaluations: JSON.parse(r.conduct_evaluations_json || '[]'),
          selectedCommentIds: JSON.parse(r.selected_comment_ids_json || '[]'),
          currencySnapshot: JSON.parse(r.currency_snapshot_json || '{}'),
          assetsSnapshot: JSON.parse(r.assets_snapshot_json || '{}'),
          signaturesApplied: JSON.parse(r.signatures_applied_json || '[]'),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/report-cards/generate-draft', requireAuth, requireModule('results'), requirePerm('results', 'view'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const {
        studentId,
        academicYearId = 'ay_2025',
        periodId = 'term_1',
        language,
        conductRemark = 'Exemplary conduct and active participation.',
        promotionDecision = 'Promoted',
        nextClassName = '',
        classTeacherComment = '',
        principalRemark = '',
        selectedCommentIds = [],
        conductEvaluations,
      } = req.body || {};

      if (!studentId) return res.status(400).json({ error: 'Student ID is required.' });

      const student = await dbQueryOne<any>(
        `SELECT s.*, cl.name as class_level_name, cs.name as section_name,
                es.name as education_system_name, es.language as system_language,
                ap.name as programme_name, asec.name as academic_section_name,
                tr.name as trade_name, tr.code as trade_code
         FROM students s
         LEFT JOIN class_levels cl ON cl.id = s.current_class_level_id
         LEFT JOIN class_sections cs ON cs.id = s.current_section_id
         LEFT JOIN education_systems es ON es.id = s.education_system_id
         LEFT JOIN academic_programmes ap ON ap.id = s.programme_id
         LEFT JOIN academic_sections asec ON asec.id = s.section_id
         LEFT JOIN technical_trades tr ON tr.id = s.trade_id
         WHERE s.id = ? AND s.school_id = ?`,
        [studentId, sid]
      );
      if (!student) return res.status(404).json({ error: 'Student not found.' });

      const school = await dbQueryOne<any>(`SELECT * FROM schools WHERE id = ?`, [sid]);
      const tpl = await dbQueryOne<any>(
        `SELECT * FROM report_card_templates WHERE school_id = ? AND is_active = 1 ORDER BY version DESC LIMIT 1`,
        [sid]
      );
      if (!tpl) return res.status(400).json({ error: 'No active report card template found. Create or activate one first.' });

      const gradingScale = await getSchoolActiveGradingScale(sid, null, student.education_system_id);
      const scaleMax = gradingScale?.maxMark || Number(tpl.max_mark_scale || 20);

      // Resolve report language based on school mode & section/student preference
      const schoolLangMode = school?.report_card_language_mode || tpl.language_mode || 'bilingual';
      const resolvedLang =
        language ||
        (schoolLangMode === 'section_based'
          ? student.preferred_report_language || student.system_language || 'en'
          : schoolLangMode);

      const educationLevelCode = String(student.education_level_code || 'secondary').toLowerCase();
      const designVariant = resolveReportCardDesignVariant({
        educationLevelCode,
        tradeName: student.trade_name,
        programmeName: student.programme_name,
        academicSectionName: student.academic_section_name,
        sectionName: student.section_name,
        classLevelName: student.class_level_name,
        educationSystemName: student.education_system_name,
      });
      const designPreset = getReportCardDesignPreset(designVariant);

      let totalWeighted = 0;
      let totalCoeff = 0;
      let resultsSnapshot: any[] = [];

      // Always use the full Secondary student_results engine FIRST for Nursery, Primary, and Secondary
      const marks = await dbQueryAll<any>(
        `SELECT r.*,
                COALESCE(sub.code, nla.code, 'SUB') as subject_code,
                COALESCE(sub.name, nla.name, r.subject_id) as subject_name,
                COALESCE(sub.name_fr, nla.name_fr, '') as subject_name_fr
         FROM student_results r
         LEFT JOIN subjects sub ON sub.id = r.subject_id
         LEFT JOIN nursery_learning_areas nla ON nla.id = r.subject_id
         WHERE r.school_id = ? AND r.student_id = ? AND r.academic_year_id = ? AND r.period_id = ?
         ORDER BY subject_name ASC`,
        [sid, studentId, academicYearId, periodId]
      );

      if (marks.length > 0) {
        resultsSnapshot = marks.map((m) => {
          const coeff = Math.max(1, Number(m.coefficient || 1));
          const rawMax = Number(m.max_score || 100);
          const total = Number(m.total_score || 0);
          const evaluated = evaluateMarkAgainstScale(total, rawMax, gradingScale);
          totalWeighted += evaluated.normalizedMark * coeff;
          totalCoeff += coeff;
          return {
            subjectCode: m.subject_code,
            subjectName: resolvedLang === 'fr' ? (m.subject_name_fr || m.subject_name) : m.subject_name,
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
      } else if (educationLevelCode === 'nursery') {
        const nurRows = await dbQueryAll<any>(
          `SELECT na.*, nla.name as area_name, nla.name_fr as area_name_fr, nla.code as area_code
           FROM nursery_assessments na
           LEFT JOIN nursery_learning_areas nla ON nla.id = na.learning_area_id
           WHERE na.school_id = ? AND na.student_id = ? AND na.academic_year_id = ? AND na.period_id = ?
           ORDER BY nla.sort_order ASC, nla.name ASC`,
          [sid, studentId, academicYearId, periodId]
        ).catch(() => []);
        resultsSnapshot = nurRows.map((m) => ({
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
          remarks: m.teacher_comment || m.observation || '',
          isQualitative: true,
          scaleCode: m.scale_code || 'DV',
          scaleLabel: m.scale_label || m.scale_code || 'Developing',
        }));
      } else if (educationLevelCode === 'primary') {
        const priRows = await dbQueryAll<any>(
          `SELECT pa.*, sub.code as subject_code, sub.name as subject_name, sub.name_fr as subject_name_fr, sub.default_coefficient as coeff
           FROM primary_assessments pa
           LEFT JOIN subjects sub ON sub.id = pa.subject_id
           WHERE pa.school_id = ? AND pa.student_id = ? AND pa.academic_year_id = ? AND pa.period_id = ?
           ORDER BY sub.name ASC`,
          [sid, studentId, academicYearId, periodId]
        ).catch(() => []);

        if (priRows.length > 0) {
          const bySub = new Map<string, any[]>();
          for (const it of priRows) {
            const arr = bySub.get(it.subject_id) || [];
            arr.push(it);
            bySub.set(it.subject_id, arr);
          }
          resultsSnapshot = Array.from(bySub.entries()).map(([subId, sItems]) => {
            const coeff = Number(sItems[0]?.coeff || 1);
            const caItems = sItems.filter((x) => String(x.assessment_type || '').toLowerCase().includes('ca') || String(x.assessment_type || '').toLowerCase().includes('test'));
            const examItems = sItems.filter((x) => !caItems.includes(x));
            const avgOf = (list: any[]) => {
              if (!list.length) return 0;
              const sum = list.reduce((acc, item) => acc + (Number(item.max_score || 20) > 0 ? (Number(item.score || 0) / Number(item.max_score || 20)) * 20 : Number(item.score || 0)), 0);
              return Math.round((sum / list.length) * 100) / 100;
            };
            const caAvg = caItems.length ? avgOf(caItems) : avgOf(sItems);
            const examAvg = examItems.length ? avgOf(examItems) : avgOf(sItems);
            const total20 = caItems.length && examItems.length ? Math.round((caAvg * 0.4 + examAvg * 0.6) * 100) / 100 : avgOf(sItems);
            const evaluated = evaluateMarkAgainstScale(total20, 20, gradingScale);
            totalWeighted += evaluated.normalizedMark * coeff;
            totalCoeff += coeff;
            return {
              subjectCode: sItems[0]?.subject_code || 'PRI',
              subjectName: resolvedLang === 'fr' ? (sItems[0]?.subject_name_fr || sItems[0]?.subject_name || subId) : (sItems[0]?.subject_name || subId),
              subjectNameFr: sItems[0]?.subject_name_fr || '',
              coefficient: coeff,
              maxScore: 20,
              caScore: caAvg,
              examScore: examAvg,
              totalScore: total20,
              normalizedMark: evaluated.normalizedMark,
              percentage: evaluated.percentage,
              gradeLetter: evaluated.gradeLetter,
              competencyRemark: evaluated.competencyCode,
              remarks: resolvedLang === 'fr' ? evaluated.frRemark : evaluated.enRemark,
            };
          });
        }
      }
      const weightedAverage = totalCoeff > 0 ? Math.round((totalWeighted / totalCoeff) * 100) / 100 : 0;

      const attRows = await dbQueryAll<any>(
        `SELECT status FROM student_attendance WHERE school_id = ? AND student_id = ?`,
        [sid, studentId]
      );
      const present = attRows.filter((a) => a.status === 'present').length;
      const late = attRows.filter((a) => a.status === 'late').length;
      const absent = attRows.filter((a) => a.status === 'absent').length;
      const attendanceRate = attRows.length > 0 ? Math.round(((present + late) / attRows.length) * 1000) / 10 : 100;

      // Snapshot comment bank, conduct criteria, assets, programme cards, and currency policy
      const [categories, comments, criteria, assets, programmeCards, currencyPolicy] = await Promise.all([
        dbQueryAll<any>(`SELECT * FROM teacher_comment_categories WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM teacher_comments WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM report_card_conduct_criteria WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM school_report_assets WHERE school_id = ? AND is_active = 1 ORDER BY updated_at DESC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM report_card_programme_cards WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [sid]),
        getSchoolCurrencyPolicy(sid),
      ]);

      const resolvedConduct =
        Array.isArray(conductEvaluations) && conductEvaluations.length > 0
          ? conductEvaluations
          : criteria.map((cr) => ({
              code: cr.code,
              enLabel: cr.en_label,
              frLabel: cr.fr_label,
              maxRating: cr.max_rating || 5,
              rating: Math.max(1, Math.min(cr.max_rating || 5, Math.round((attendanceRate / 100) * (cr.max_rating || 5)))),
            }));

      const pickAsset = (type: string) => assets.find((a) => a.asset_type === type)?.asset_url || '';
      const assetsSnapshot = {
        logo: pickAsset('logo') || school?.logo_url || '',
        ministryEmblem: pickAsset('ministry_emblem'),
        schoolStamp: pickAsset('school_stamp'),
        campusPhoto: pickAsset('campus_photo'),
        labPhoto: pickAsset('lab_photo'),
        programmeCards,
      };

      const tplSnapshot = {
        id: tpl.id,
        version: tpl.version,
        name: tpl.name,
        designVariant,
        educationLevelCode,
        sectionTrack: student.trade_name || student.programme_name || student.academic_section_name || student.section_name || '',
        primaryColor: designPreset.primaryColor,
        accentColor: designPreset.accentColor,
        secondaryAccent: designPreset.secondaryAccent,
        surfaceBg: designPreset.surfaceBg,
        panelBg: designPreset.panelBg,
        borderColor: designPreset.borderColor,
        badgeEn: designPreset.badgeEn,
        badgeFr: designPreset.badgeFr,
        ministryEn: designPreset.ministryEn,
        ministryFr: designPreset.ministryFr,
        isGoldenTheme: designPreset.isGoldenTheme,
        headerText: tpl.header_text,
        footerText: tpl.footer_text,
        watermarkText: tpl.watermark_text,
        showLogo: Boolean(tpl.show_logo),
        showMotto: Boolean(tpl.show_motto),
        showPhoto: Boolean(tpl.show_photo),
        showQrCode: Boolean(tpl.show_qr_code),
        showConduct: Boolean(tpl.show_conduct),
        showClassPosition: Boolean(tpl.show_class_position),
        columns: JSON.parse(tpl.columns_json || '[]'),
        signatureSlots: JSON.parse(tpl.signature_slots_json || '[]'),
        coverConfig: JSON.parse(tpl.cover_config_json || '{}'),
        backCoverConfig: JSON.parse(tpl.back_cover_config_json || '{}'),
        pageOrder: JSON.parse(tpl.page_order_json || '["front_cover","academic_evaluation","grading_reference","teacher_comments_bank","conduct_and_signatures","back_cover"]'),
        includedPages: JSON.parse(tpl.included_pages_json || '["front_cover","academic_evaluation","grading_reference","teacher_comments_bank","conduct_and_signatures","back_cover"]'),
        languageMode: resolvedLang,
        maxMarkScale: scaleMax,
      };

      const id = `irc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const verifyCode = `RPT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();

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
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Final Rank', ?, ?, '[]', 'draft', 1, 0, ?, ?)`,
        [
          id, sid, verifyCode, student.id, `${student.first_name} ${student.last_name}`, student.admission_number,
          student.class_level_name || 'Standard', student.section_name || 'Main', academicYearId, periodId, tpl.id, resolvedLang,
          JSON.stringify(tplSnapshot), JSON.stringify(resultsSnapshot), JSON.stringify({ present, late, absent, attendanceRate }),
          JSON.stringify(gradingScale || {}), JSON.stringify(gradingScale?.competencyRemarks || []), JSON.stringify({ categories, comments }),
          JSON.stringify(resolvedConduct), JSON.stringify(Array.isArray(selectedCommentIds) ? selectedCommentIds : []),
          JSON.stringify(currencyPolicy), JSON.stringify(assetsSnapshot),
          conductRemark, promotionDecision, nextClassName, weightedAverage, classTeacherComment, principalRemark, now, now,
        ]
      );

      res.status(201).json({
        id,
        verificationCode: verifyCode,
        weightedAverage,
        scaleMax,
        language: resolvedLang,
        workflowStatus: 'draft',
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/report-cards/:id/workflow', requireAuth, requireModule('results'), requirePerm('results', 'verify'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { step, principalRemark, classPositionLabel, promotionDecision, classTeacherComment, selectedCommentIds, conductEvaluations } = req.body || {};
      if (!['verify_exam_officer', 'review_vp', 'approve_principal', 'reject'].includes(step)) {
        return res.status(400).json({ error: 'Invalid workflow step.' });
      }

      const card = await dbQueryOne<any>(`SELECT * FROM issued_report_cards WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!card) return res.status(404).json({ error: 'Report card not found.' });
      if (card.workflow_status === 'approved') {
        return res.status(409).json({ error: 'Approved official report cards are immutable. Use Amend to create a new version.' });
      }

      const now = new Date().toISOString();
      const today = now.slice(0, 10);

      if (step === 'approve_principal') {
        if (!hasPermission(req.auth!.permissions, 'results', 'approve')) {
          return res.status(403).json({ error: 'Principal or Super Admin results:approve authority is required to issue official signed report cards.' });
        }

        const tplSnapshot = JSON.parse(card.template_snapshot_json || '{}');
        const requestedSlots: string[] = Array.isArray(tplSnapshot.signatureSlots)
          ? tplSnapshot.signatureSlots
          : ['class_teacher', 'exam_officer', 'vice_principal', 'principal'];

        const allSignatories = await dbQueryAll<any>(
          `SELECT * FROM signatory_authorities WHERE school_id = ? AND is_authorized = 1 ORDER BY updated_at DESC`,
          [sid]
        );

        const appliedSigs: any[] = [];
        for (const slot of requestedSlots) {
          const sig = allSignatories.find(
            (s) =>
              s.role_slot === slot &&
              s.valid_from <= today &&
              (!s.valid_until || s.valid_until >= today)
          );
          if (sig) {
            appliedSigs.push({
              roleSlot: sig.role_slot,
              signatoryName: sig.signatory_name,
              officialTitle: sig.official_title,
              signatureDataUrl: sig.signature_data_url,
              signedAt: now,
            });
          }
        }

        await runInTransaction(async (tx) => {
          await tx.execute(
            `UPDATE issued_report_cards
             SET workflow_status = 'approved',
                 principal_remark = COALESCE(NULLIF(?, ''), principal_remark),
                 class_position_label = COALESCE(NULLIF(?, ''), class_position_label),
                 promotion_decision = COALESCE(NULLIF(?, ''), promotion_decision),
                 class_teacher_comment = COALESCE(NULLIF(?, ''), class_teacher_comment),
                 selected_comment_ids_json = COALESCE(?, selected_comment_ids_json),
                 conduct_evaluations_json = COALESCE(?, conduct_evaluations_json),
                 signatures_applied_json = ?,
                 approved_by_user_id = ?,
                 approved_by_name = ?,
                 approved_at = ?,
                 updated_at = ?
             WHERE id = ?`,
            [
              principalRemark || '',
              classPositionLabel || '',
              promotionDecision || '',
              classTeacherComment || '',
              Array.isArray(selectedCommentIds) ? JSON.stringify(selectedCommentIds) : null,
              Array.isArray(conductEvaluations) ? JSON.stringify(conductEvaluations) : null,
              JSON.stringify(appliedSigs),
              req.auth!.user.id,
              req.auth!.user.displayName,
              now,
              now,
              card.id,
            ]
          );

          const updatedCard = await tx.queryOne<any>(`SELECT * FROM issued_report_cards WHERE id = ?`, [card.id]);
          await tx.execute(
            `INSERT INTO report_card_versions (id, report_card_id, school_id, version, snapshot_json, pdf_file_id, status, amendment_reason, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, NULL, 'approved', ?, ?, ?)`,
            [
              `rcv_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
              card.id,
              sid,
              Number(card.version || 1),
              JSON.stringify(updatedCard || {}),
              card.amendment_reason || 'Initial Official Approval',
              req.auth!.user.email,
              now,
            ]
          );
        });

        const guardianUsers = await dbQueryAll<any>(
          `SELECT g.user_id FROM guardians g JOIN student_guardians sg ON sg.guardian_id = g.id WHERE sg.student_id = ? AND g.user_id IS NOT NULL`,
          [card.student_id]
        );
        for (const gu of guardianUsers) {
          await dbExecute(
            `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
             VALUES (?, ?, ?, 'guardian', 'Official Report Card Published', ?, 'academics', 0, ?)`,
            [
              `ntf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
              sid,
              gu.user_id,
              `Approved digital report card for ${card.student_name} (${card.verification_code}) is now ready in the Parent Portal.`,
              now,
            ]
          );
        }

        await writeAuditLog({
          schoolId: sid,
          action: 'REPORT_CARD_AUTHORIZED_PUBLISHED',
          entityType: 'issued_report_card',
          entityId: card.id,
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          actorName: req.auth!.user.displayName,
          actorRole: req.auth!.user.role,
          details: `Authorized official report card ${card.verification_code} v${card.version || 1} for ${card.student_name} with ${appliedSigs.length} digital signatures.`,
        });
      } else {
        const nextStatus =
          step === 'verify_exam_officer'
            ? 'verified_by_exam_officer'
            : step === 'review_vp'
              ? 'reviewed_by_vp'
              : 'rejected';
        await dbExecute(
          `UPDATE issued_report_cards SET workflow_status = ?, updated_at = ? WHERE id = ?`,
          [nextStatus, now, card.id]
        );
      }

      res.json({ ok: true, reportCard: await dbQueryOne(`SELECT * FROM issued_report_cards WHERE id = ?`, [card.id]) });
    } catch (err) {
      next(err);
    }
  });

  // Controlled Immutable Amendment: Preserves v1 and opens v2+ draft
  router.post('/report-cards/:id/amend', requireAuth, requireModule('results'), requirePerm('results', 'approve'), async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const { reason, classTeacherComment, principalRemark, promotionDecision, selectedCommentIds, conductEvaluations } = req.body || {};
      if (!reason || String(reason).trim().length < 5) {
        return res.status(400).json({ error: 'An amendment justification (minimum 5 characters) is required for audit trail integrity.' });
      }

      const prev = await dbQueryOne<any>(`SELECT * FROM issued_report_cards WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!prev) return res.status(404).json({ error: 'Original report card not found.' });

      const nextVer = Number(prev.version || 1) + 1;
      const newId = `irc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const newCode = `RPT-${new Date().getFullYear()}-V${nextVer}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();

      await runInTransaction(async (tx) => {
        await tx.execute(`UPDATE issued_report_cards SET is_superseded = 1, updated_at = ? WHERE id = ?`, [now, prev.id]);
        await tx.execute(
          `INSERT INTO issued_report_cards (
             id, school_id, verification_code, student_id, student_name, admission_number,
             class_level_name, section_name, academic_year_id, period_id, template_id, language,
             template_snapshot_json, results_snapshot_json, attendance_snapshot_json,
             grading_scale_snapshot_json, competency_remarks_snapshot_json, comment_bank_snapshot_json,
             conduct_evaluations_json, selected_comment_ids_json, currency_snapshot_json, assets_snapshot_json,
             conduct_remark, promotion_decision, next_class_name, weighted_average,
             class_position_label, class_teacher_comment, principal_remark,
             signatures_applied_json, parent_version_id, amendment_reason, is_superseded,
             workflow_status, version, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, 0, 'draft', ?, ?, ?)`,
          [
            newId, sid, newCode, prev.student_id, prev.student_name, prev.admission_number,
            prev.class_level_name, prev.section_name, prev.academic_year_id, prev.period_id, prev.template_id, prev.language || 'bilingual',
            prev.template_snapshot_json, prev.results_snapshot_json, prev.attendance_snapshot_json,
            prev.grading_scale_snapshot_json, prev.competency_remarks_snapshot_json, prev.comment_bank_snapshot_json,
            Array.isArray(conductEvaluations) ? JSON.stringify(conductEvaluations) : prev.conduct_evaluations_json,
            Array.isArray(selectedCommentIds) ? JSON.stringify(selectedCommentIds) : prev.selected_comment_ids_json,
            prev.currency_snapshot_json, prev.assets_snapshot_json,
            prev.conduct_remark,
            promotionDecision ? String(promotionDecision) : prev.promotion_decision,
            prev.next_class_name,
            prev.weighted_average,
            prev.class_position_label,
            classTeacherComment !== undefined ? String(classTeacherComment) : prev.class_teacher_comment,
            principalRemark !== undefined ? String(principalRemark) : prev.principal_remark,
            prev.id,
            String(reason).trim(),
            nextVer,
            now,
            now,
          ]
        );
      });

      await writeAuditLog({
        schoolId: sid,
        action: 'REPORT_CARD_AMENDED_NEW_VERSION',
        entityType: 'issued_report_card',
        entityId: newId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created amended draft v${nextVer} (${newCode}) superseding ${prev.verification_code}. Reason: ${reason}`,
      });

      res.status(201).json({ id: newId, verificationCode: newCode, version: nextVer, parentVersionId: prev.id });
    } catch (err) {
      next(err);
    }
  });

  router.get('/report-cards/:id/versions', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const card = await dbQueryOne<any>(`SELECT * FROM issued_report_cards WHERE id = ? AND school_id = ?`, [req.params.id, sid]);
      if (!card) return res.status(404).json({ error: 'Report card not found.' });
      const versions = await dbQueryAll<any>(
        `SELECT * FROM issued_report_cards WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND period_id = ? ORDER BY version DESC`,
        [sid, card.student_id, card.academic_year_id, card.period_id]
      );
      const archiveSnapshots = await dbQueryAll<any>(
        `SELECT id, report_card_id, version, status, amendment_reason, created_by, created_at FROM report_card_versions WHERE school_id = ? AND report_card_id IN (${versions.map(() => '?').join(',') || "''"}) ORDER BY version DESC`,
        [sid, ...versions.map((v) => v.id)]
      );
      res.json({ versions, archiveSnapshots });
    } catch (err) {
      next(err);
    }
  });

  // Authorized Pre-Download Editing on Non-Approved Drafts
  router.patch('/report-cards/:id/draft', requireAuth, requireModule('results'), requirePerm('results', 'view'), async (req, res, next) => {
    try {
      const u = req.auth!.user;
      if (u.role === 'student' || u.role === 'guardian' || u.dutyPostCode === 'student' || u.dutyPostCode === 'guardian') {
        return res.status(403).json({ error: 'Students and guardians cannot modify report card content.' });
      }
      if (!req.auth!.isPlatformSuperAdmin && !hasPermission(req.auth!.permissions, 'results', 'edit') && !hasPermission(req.auth!.permissions, 'results', 'verify') && !hasPermission(req.auth!.permissions, 'results', 'approve')) {
        return res.status(403).json({ error: 'Results edit, verify, or approve permission required to modify report card drafts.' });
      }

      const sid = getScopeSchoolId(req);
      const card = req.auth!.isPlatformSuperAdmin && !req.query.schoolId
        ? await dbQueryOne<any>(`SELECT * FROM issued_report_cards WHERE id = ?`, [req.params.id])
        : await dbQueryOne<any>(`SELECT * FROM issued_report_cards WHERE id = ? AND school_id = ?`, [req.params.id, sid]);

      if (!card) return res.status(404).json({ error: 'Report card not found.' });
      if (card.workflow_status === 'approved') {
        return res.status(409).json({ error: 'Approved official report cards are immutable. Use Amend to create a new editable version.' });
      }

      const b = req.body || {};
      const now = new Date().toISOString();
      const currentTplSnap = JSON.parse(card.template_snapshot_json || '{}');
      const nextTplSnap = b.templateOverrides
        ? {
            ...currentTplSnap,
            ...(b.templateOverrides.headerText !== undefined ? { headerText: b.templateOverrides.headerText } : {}),
            ...(b.templateOverrides.footerText !== undefined ? { footerText: b.templateOverrides.footerText } : {}),
            ...(b.templateOverrides.coverConfig ? { coverConfig: { ...(currentTplSnap.coverConfig || {}), ...b.templateOverrides.coverConfig } } : {}),
            ...(b.templateOverrides.backCoverConfig ? { backCoverConfig: { ...(currentTplSnap.backCoverConfig || {}), ...b.templateOverrides.backCoverConfig } } : {}),
            ...(Array.isArray(b.templateOverrides.includedPages) ? { includedPages: b.templateOverrides.includedPages } : {}),
            ...(Array.isArray(b.templateOverrides.pageOrder) ? { pageOrder: b.templateOverrides.pageOrder } : {}),
          }
        : currentTplSnap;

      const currentResults = JSON.parse(card.results_snapshot_json || '[]');
      let nextResults = currentResults;
      let nextWeightedAverage = Number(card.weighted_average || 0);
      if (Array.isArray(b.resultsOverrides) && b.resultsOverrides.length > 0) {
        const scaleSnap = JSON.parse(card.grading_scale_snapshot_json || '{}');
        const scaleMax = Number(scaleSnap?.maxMark || 20);
        let totalWeighted = 0;
        let totalCoeff = 0;
        nextResults = currentResults.map((row: any, idx: number) => {
          const ov = b.resultsOverrides.find((o: any) => o.subjectCode === row.subjectCode || o.index === idx);
          const merged = ov
            ? {
                ...row,
                caScore: ov.caScore !== undefined ? Number(ov.caScore) : row.caScore,
                examScore: ov.examScore !== undefined ? Number(ov.examScore) : row.examScore,
                totalScore: ov.totalScore !== undefined ? Number(ov.totalScore) : row.totalScore,
                remarks: ov.remarks !== undefined ? String(ov.remarks) : row.remarks,
                gradeLetter: ov.gradeLetter !== undefined ? String(ov.gradeLetter) : row.gradeLetter,
                competencyRemark: ov.competencyRemark !== undefined ? String(ov.competencyRemark) : row.competencyRemark,
              }
            : row;
          const coeff = Number(merged.coefficient || 1);
          const rawMax = Number(merged.maxScore || 100);
          const norm = rawMax > 0 ? (Number(merged.totalScore || 0) / rawMax) * scaleMax : Number(merged.totalScore || 0);
          totalWeighted += norm * coeff;
          totalCoeff += coeff;
          return { ...merged, normalizedMark: Math.round(norm * 100) / 100 };
        });
        if (totalCoeff > 0) {
          nextWeightedAverage = Math.round((totalWeighted / totalCoeff) * 100) / 100;
        }
      }

      const nextLang = b.language === 'en' || b.language === 'fr' || b.language === 'bilingual' ? b.language : card.language;

      await dbExecute(
        `UPDATE issued_report_cards
         SET language = ?,
             conduct_remark = ?,
             promotion_decision = ?,
             next_class_name = ?,
             class_position_label = ?,
             class_teacher_comment = ?,
             principal_remark = ?,
             selected_comment_ids_json = ?,
             conduct_evaluations_json = ?,
             template_snapshot_json = ?,
             results_snapshot_json = ?,
             weighted_average = ?,
             updated_at = ?
         WHERE id = ?`,
        [
          nextLang,
          b.conductRemark !== undefined ? String(b.conductRemark) : card.conduct_remark,
          b.promotionDecision !== undefined ? String(b.promotionDecision) : card.promotion_decision,
          b.nextClassName !== undefined ? String(b.nextClassName) : card.next_class_name,
          b.classPositionLabel !== undefined ? String(b.classPositionLabel) : card.class_position_label,
          b.classTeacherComment !== undefined ? String(b.classTeacherComment) : card.class_teacher_comment,
          b.principalRemark !== undefined ? String(b.principalRemark) : card.principal_remark,
          Array.isArray(b.selectedCommentIds) ? JSON.stringify(b.selectedCommentIds) : card.selected_comment_ids_json,
          Array.isArray(b.conductEvaluations) ? JSON.stringify(b.conductEvaluations) : card.conduct_evaluations_json,
          JSON.stringify(nextTplSnap),
          JSON.stringify(nextResults),
          nextWeightedAverage,
          now,
          card.id,
        ]
      );

      await writeAuditLog({
        schoolId: card.school_id,
        action: 'REPORT_CARD_DRAFT_EDITED',
        entityType: 'issued_report_card',
        entityId: card.id,
        actorUserId: u.id,
        actorEmail: u.email,
        actorName: u.displayName,
        actorRole: u.role,
        details: `Updated report card draft ${card.verification_code} prior to export/approval.`,
      });

      const refreshed = await dbQueryOne<any>(`SELECT * FROM issued_report_cards WHERE id = ?`, [card.id]);
      res.json({
        ok: true,
        reportCard: {
          ...refreshed,
          templateSnapshot: JSON.parse(refreshed.template_snapshot_json || '{}'),
          resultsSnapshot: JSON.parse(refreshed.results_snapshot_json || '[]'),
          attendanceSnapshot: JSON.parse(refreshed.attendance_snapshot_json || '{}'),
          gradingScaleSnapshot: JSON.parse(refreshed.grading_scale_snapshot_json || '{}'),
          competencyRemarksSnapshot: JSON.parse(refreshed.competency_remarks_snapshot_json || '[]'),
          commentBankSnapshot: JSON.parse(refreshed.comment_bank_snapshot_json || '{}'),
          conductEvaluations: JSON.parse(refreshed.conduct_evaluations_json || '[]'),
          selectedCommentIds: JSON.parse(refreshed.selected_comment_ids_json || '[]'),
          currencySnapshot: JSON.parse(refreshed.currency_snapshot_json || '{}'),
          assetsSnapshot: JSON.parse(refreshed.assets_snapshot_json || '{}'),
          signaturesApplied: JSON.parse(refreshed.signatures_applied_json || '[]'),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  const DEFAULT_EXPORT_POLICY = {
    allowPdf: true,
    allowDocx: true,
    allowDraftExport: true,
    requireAuditLog: true,
    allowedRoles: ['super_admin', 'principal', 'vice_principal', 'school_secretary', 'exam_officer', 'academic_coordinator', 'hod'],
  };

  async function loadReportCardExportPolicy() {
    const row = await dbQueryOne<{ value_json: string }>(
      `SELECT value_json FROM infrastructure_settings WHERE key = 'report_card_export_policy'`
    );
    if (!row?.value_json) return { ...DEFAULT_EXPORT_POLICY };
    try {
      const parsed = JSON.parse(row.value_json);
      return {
        allowPdf: parsed.allowPdf !== false,
        allowDocx: parsed.allowDocx !== false,
        allowDraftExport: parsed.allowDraftExport !== false,
        requireAuditLog: parsed.requireAuditLog !== false,
        allowedRoles: Array.isArray(parsed.allowedRoles) ? parsed.allowedRoles : DEFAULT_EXPORT_POLICY.allowedRoles,
      };
    } catch {
      return { ...DEFAULT_EXPORT_POLICY };
    }
  }

  router.get('/report-cards/export-policy', requireAuth, async (req, res, next) => {
    try {
      const sid = getScopeSchoolId(req);
      const policy = await loadReportCardExportPolicy();
      const perms = req.auth!.permissions;
      const canCurrentUserExport =
        req.auth!.isPlatformSuperAdmin ||
        hasPermission(perms, 'results', 'export') ||
        hasPermission(perms, 'results', 'approve');

      const rolesRows = await dbQueryAll<any>(
        `SELECT id, code, name, duty_post_code FROM roles WHERE school_id = ? AND status = 'active' ORDER BY hierarchy_level DESC, name ASC`,
        [sid]
      );
      const rpRows = await dbQueryAll<any>(
        `SELECT role_id, module_key, actions_json FROM role_permissions WHERE school_id = ? AND module_key IN ('results', 'documents')`,
        [sid]
      );

      const roleExportMatrix = rolesRows.map((r) => {
        const resPerm = rpRows.find((rp) => rp.role_id === r.id && rp.module_key === 'results');
        const docPerm = rpRows.find((rp) => rp.role_id === r.id && rp.module_key === 'documents');
        const resActs: string[] = resPerm ? JSON.parse(resPerm.actions_json || '[]') : [];
        const docActs: string[] = docPerm ? JSON.parse(docPerm.actions_json || '[]') : [];
        const isSuper = r.code === 'super_admin';
        return {
          id: r.id,
          code: r.code,
          name: r.name,
          dutyPostCode: r.duty_post_code,
          canExport: isSuper || resActs.includes('export') || resActs.includes('approve'),
          hasExplicitExport: isSuper || resActs.includes('export'),
          canApprove: isSuper || resActs.includes('approve'),
          isLocked: isSuper,
        };
      });

      res.json({ policy, canCurrentUserExport, roles: roleExportMatrix });
    } catch (err) {
      next(err);
    }
  });

  router.put('/report-cards/export-policy', requireAuth, async (req, res, next) => {
    try {
      if (!req.auth!.isPlatformSuperAdmin) {
        return res.status(403).json({ error: 'Only Platform Super Admins may update report card export governance.' });
      }
      const sid = getScopeSchoolId(req);
      const b = req.body || {};
      const nextAllowedRoles: string[] = Array.isArray(b.allowedRoles)
        ? Array.from(new Set(['super_admin', ...b.allowedRoles.map((r: any) => String(r).trim().toLowerCase()).filter(Boolean)]))
        : DEFAULT_EXPORT_POLICY.allowedRoles;

      const nextPolicy = {
        allowPdf: b.allowPdf !== false,
        allowDocx: b.allowDocx !== false,
        allowDraftExport: b.allowDraftExport !== false,
        requireAuditLog: b.requireAuditLog !== false,
        allowedRoles: nextAllowedRoles,
      };
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO infrastructure_settings (key, value_json, updated_by, updated_at)
         VALUES ('report_card_export_policy', ?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        [JSON.stringify(nextPolicy), req.auth!.user.email, now]
      );

      // Synchronize results:export (+ results:view) in role_permissions for all non-super-admin roles in the school
      if (b.syncRolePermissions !== false) {
        const schoolRoles = await dbQueryAll<any>(
          `SELECT id, code FROM roles WHERE school_id = ? AND code != 'super_admin'`,
          [sid]
        );
        for (const r of schoolRoles) {
          const shouldAllow = nextAllowedRoles.includes(String(r.code).toLowerCase());
          const existing = await dbQueryOne<any>(
            `SELECT id, actions_json FROM role_permissions WHERE school_id = ? AND role_id = ? AND module_key = 'results'`,
            [sid, r.id]
          );
          const acts = new Set<string>(existing ? JSON.parse(existing.actions_json || '[]') : []);
          if (shouldAllow) {
            acts.add('view');
            acts.add('export');
            acts.add('print');
          } else {
            acts.delete('export');
          }
          if (existing) {
            await dbExecute(
              `UPDATE role_permissions SET actions_json = ? WHERE id = ?`,
              [JSON.stringify(Array.from(acts)), existing.id]
            );
          } else if (shouldAllow) {
            await dbExecute(
              `INSERT INTO role_permissions (id, school_id, role_id, module_key, actions_json) VALUES (?, ?, ?, 'results', ?)`,
              [`rp_${r.id}_results`, sid, r.id, JSON.stringify(Array.from(acts))]
            );
          }
        }
      }

      await writeAuditLog({
        schoolId: sid,
        action: 'REPORT_CARD_EXPORT_POLICY_UPDATED',
        entityType: 'infrastructure_setting',
        entityId: 'report_card_export_policy',
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated export policy: PDF=${nextPolicy.allowPdf}, DOCX=${nextPolicy.allowDocx}, Drafts=${nextPolicy.allowDraftExport}, Roles=[${nextPolicy.allowedRoles.join(', ')}]`,
      });

      res.json({ ok: true, policy: nextPolicy });
    } catch (err) {
      next(err);
    }
  });

  // Shared Export Access & Payload Builder (for both A4 PDF and A4 DOCX)
  async function resolveReportCardExportPayload(req: Request, format: 'pdf' | 'docx'): Promise<
    | { status: number; error: string }
    | { payload: ReportCardPdfPayload; card: any; schoolId: string; safeBaseName: string; requireAuditLog: boolean }
  > {
    const u = req.auth!.user;
    const requestedSid = getScopeSchoolId(req);
    const exportPolicy = await loadReportCardExportPolicy();

    if (!req.auth!.isPlatformSuperAdmin) {
      if (format === 'pdf' && !exportPolicy.allowPdf) {
        return { status: 403, error: 'PDF report card exports are currently disabled by Super Admin policy.' };
      }
      if (format === 'docx' && !exportPolicy.allowDocx) {
        return { status: 403, error: 'Word (.docx) report card exports are currently disabled by Super Admin policy.' };
      }
    }

    // Fix cross-school download bug: allow Platform Super Admin to resolve card cleanly even if schoolId query param was omitted
    const card =
      req.auth!.isPlatformSuperAdmin && !req.query.schoolId
        ? await dbQueryOne<any>(
            `SELECT irc.*, ap.name as period_name, ay.name as academic_year_name
             FROM issued_report_cards irc
             LEFT JOIN academic_periods ap ON ap.id = irc.period_id
             LEFT JOIN academic_years ay ON ay.id = irc.academic_year_id
             WHERE irc.id = ?`,
            [req.params.id]
          )
        : await dbQueryOne<any>(
            `SELECT irc.*, ap.name as period_name, ay.name as academic_year_name
             FROM issued_report_cards irc
             LEFT JOIN academic_periods ap ON ap.id = irc.period_id
             LEFT JOIN academic_years ay ON ay.id = irc.academic_year_id
             WHERE irc.id = ? AND irc.school_id = ?`,
            [req.params.id, requestedSid]
          );

    if (!card) return { status: 404, error: 'Report card not found.' };
    const sid = card.school_id;

    // Strict Guardian / Student Access & Fee Clearance Enforcement
    if (u.role === 'guardian' || u.dutyPostCode === 'guardian') {
      if (card.workflow_status !== 'approved') {
        return { status: 403, error: 'Only approved official report cards may be exported by guardians.' };
      }
      const linked = await dbQueryOne<any>(
        `SELECT id FROM student_guardians WHERE student_id = ? AND guardian_id = ?`,
        [card.student_id, u.linkedGuardianId || '']
      );
      if (!linked) {
        return { status: 403, error: 'Access denied: student is not linked to your guardian profile.' };
      }
      const portalCfg = await dbQueryOne<any>(`SELECT * FROM parent_portal_configs WHERE school_id = ?`, [sid]);
      if (portalCfg && !portalCfg.allow_report_card_download) {
        return { status: 403, error: 'Report card downloads are disabled by school policy.' };
      }
      if (portalCfg?.require_fee_clearance_for_reports) {
        const unpaid = await dbQueryOne<any>(
          `SELECT id FROM invoices WHERE school_id = ? AND student_id = ? AND balance_amount > 0.01 LIMIT 1`,
          [sid, card.student_id]
        );
        if (unpaid) {
          return { status: 403, error: 'Fee clearance is required before downloading this official report card.' };
        }
      }
    } else if (u.role === 'student' || u.dutyPostCode === 'student') {
      if (card.workflow_status !== 'approved' || card.student_id !== u.linkedStudentId) {
        return { status: 403, error: 'Access denied to this report card.' };
      }
    } else if (!req.auth!.isPlatformSuperAdmin) {
      // Server-side RBAC export enforcement strictly governed by results:export/approve and Super Admin exportPolicy
      const perms = req.auth!.permissions;
      const roleCode = String(req.auth!.user.role || '').toLowerCase();
      const allowedByPolicy =
        Array.isArray(exportPolicy.allowedRoles) &&
        exportPolicy.allowedRoles.map((r) => String(r).toLowerCase()).includes(roleCode);
      const canExport =
        hasPermission(perms, 'results', 'export') ||
        (hasPermission(perms, 'results', 'approve') && allowedByPolicy);
      if (!canExport) {
        return {
          status: 403,
          error: 'Report card export permission (results:export) is required. Ask your Super Admin to enable export access for your role.',
        };
      }
      if (
        card.workflow_status !== 'approved' &&
        !exportPolicy.allowDraftExport &&
        !hasPermission(perms, 'results', 'approve')
      ) {
        return {
          status: 403,
          error: 'Only approved official report cards may be exported under current Super Admin policy.',
        };
      }
    }

    const [school, student, dict] = await Promise.all([
      dbQueryOne<any>(`SELECT * FROM schools WHERE id = ?`, [sid]),
      dbQueryOne<any>(
        `SELECT s.*, ap.name as programme_name, tr.name as trade_name,
                COALESCE((SELECT g.full_name FROM guardians g JOIN student_guardians sgu ON sgu.guardian_id = g.id WHERE sgu.student_id = s.id ORDER BY sgu.is_primary DESC LIMIT 1), s.emergency_contact, '') as guardian_name,
                COALESCE((SELECT g.phone FROM guardians g JOIN student_guardians sgu ON sgu.guardian_id = g.id WHERE sgu.student_id = s.id ORDER BY sgu.is_primary DESC LIMIT 1), s.phone, '') as guardian_phone,
                COALESCE((SELECT g.email FROM guardians g JOIN student_guardians sgu ON sgu.guardian_id = g.id WHERE sgu.student_id = s.id ORDER BY sgu.is_primary DESC LIMIT 1), s.email, '') as guardian_email
         FROM students s
         LEFT JOIN academic_programmes ap ON ap.id = s.programme_id
         LEFT JOIN technical_trades tr ON tr.id = s.trade_id
         WHERE s.id = ? AND s.school_id = ?`,
        [card.student_id, sid]
      ),
      resolveSchoolTranslations(sid),
    ]);

    const requestedLang = String(req.query.lang || card.language || 'bilingual');
    const validLang = requestedLang === 'en' || requestedLang === 'fr' ? requestedLang : 'bilingual';

    const payload: ReportCardPdfPayload = {
      reportCard: {
        ...card,
        schoolId: sid,
        studentName: card.student_name,
        admissionNumber: card.admission_number,
        classLevelName: card.class_level_name,
        sectionName: card.section_name,
        verificationCode: card.verification_code,
        weightedAverage: card.weighted_average,
        classPositionLabel: card.class_position_label,
        promotionDecision: card.promotion_decision,
        nextClassName: card.next_class_name,
        conductRemark: card.conduct_remark,
        classTeacherComment: card.class_teacher_comment,
        principalRemark: card.principal_remark,
        workflowStatus: card.workflow_status,
        version: card.version || 1,
      },
      school,
      student,
      academicYearName: card.academic_year_name || card.academic_year_id,
      periodName: card.period_name || card.period_id,
      language: validLang,
      dict,
      ministryLabels: JSON.parse(school?.ministry_labels_json || '{}'),
      templateSnapshot: JSON.parse(card.template_snapshot_json || '{}'),
      resultsSnapshot: JSON.parse(card.results_snapshot_json || '[]'),
      attendanceSnapshot: JSON.parse(card.attendance_snapshot_json || '{}'),
      gradingScaleSnapshot: JSON.parse(card.grading_scale_snapshot_json || '{}'),
      competencyRemarksSnapshot: JSON.parse(card.competency_remarks_snapshot_json || '[]'),
      commentBankSnapshot: JSON.parse(card.comment_bank_snapshot_json || '{}'),
      conductEvaluations: JSON.parse(card.conduct_evaluations_json || '[]'),
      selectedCommentIds: JSON.parse(card.selected_comment_ids_json || '[]'),
      signaturesApplied: JSON.parse(card.signatures_applied_json || '[]'),
      assetsSnapshot: JSON.parse(card.assets_snapshot_json || '{}'),
    };

    const safeBaseName = `${String(card.student_name || 'report_card').replace(/[^a-z0-9]/gi, '_')}_${card.verification_code}`;
    return { payload, card, schoolId: sid, safeBaseName, requireAuditLog: exportPolicy.requireAuditLog };
  }

  // Binary A4 Portrait UTF-8 PDF Export
  router.get('/report-cards/:id/pdf', requireAuth, async (req, res, next) => {
    try {
      const resolved = await resolveReportCardExportPayload(req, 'pdf');
      if ('error' in resolved) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const { payload, card, schoolId, safeBaseName, requireAuditLog } = resolved;
      const pdfBuffer = await generateReportCardPdfBuffer(payload);

      if (requireAuditLog) {
        await writeAuditLog({
          schoolId,
          action: 'REPORT_CARD_EXPORTED_PDF',
          entityType: 'issued_report_card',
          entityId: card.id,
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          actorName: req.auth!.user.displayName,
          actorRole: req.auth!.user.role,
          details: `Exported PDF report card ${card.verification_code} (${payload.language}) for ${card.student_name}.`,
        }).catch(() => {});
      }

      if (card.workflow_status === 'approved' && (!card.pdf_file_id || req.query.store === '1')) {
        try {
          const stored = await storeFileUnified({
            schoolId,
            originalName: `${safeBaseName}.pdf`,
            mimeType: 'application/pdf',
            base64Content: pdfBuffer.toString('base64'),
            bucket: 'generated-pdfs',
            entityType: 'report_card',
            entityId: card.id,
            accessLevel: 'private',
            ownerUserId: req.auth!.user.id,
          });
          await dbExecute(`UPDATE issued_report_cards SET pdf_file_id = ?, updated_at = ? WHERE id = ?`, [
            stored.id,
            new Date().toISOString(),
            card.id,
          ]);
          await dbExecute(`UPDATE report_card_versions SET pdf_file_id = ? WHERE report_card_id = ? AND version = ?`, [
            stored.id,
            card.id,
            Number(card.version || 1),
          ]);
        } catch {
          // Non-fatal archive failure; still serve binary download
        }
      }

      const safeFile = `${safeBaseName}.pdf`;
      const disposition = req.query.download === '1' ? 'attachment' : 'inline';
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `${disposition}; filename="${safeFile}"`);
      res.setHeader('Content-Length', String(pdfBuffer.length));
      res.send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  });

  // Binary A4 Portrait Microsoft Word (.docx) Export
  router.get('/report-cards/:id/docx', requireAuth, async (req, res, next) => {
    try {
      const resolved = await resolveReportCardExportPayload(req, 'docx');
      if ('error' in resolved) {
        return res.status(resolved.status).json({ error: resolved.error });
      }
      const { payload, card, schoolId, safeBaseName, requireAuditLog } = resolved;
      const docxBuffer = await generateReportCardDocxBuffer(payload);

      if (requireAuditLog) {
        await writeAuditLog({
          schoolId,
          action: 'REPORT_CARD_EXPORTED_DOCX',
          entityType: 'issued_report_card',
          entityId: card.id,
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          actorName: req.auth!.user.displayName,
          actorRole: req.auth!.user.role,
          details: `Exported Word (.docx) report card ${card.verification_code} (${payload.language}) for ${card.student_name}.`,
        }).catch(() => {});
      }

      if (card.workflow_status === 'approved' && (!card.docx_file_id || req.query.store === '1')) {
        try {
          const stored = await storeFileUnified({
            schoolId,
            originalName: `${safeBaseName}.docx`,
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            base64Content: docxBuffer.toString('base64'),
            bucket: 'generated-pdfs',
            entityType: 'report_card_docx',
            entityId: card.id,
            accessLevel: 'private',
            ownerUserId: req.auth!.user.id,
          });
          await dbExecute(`UPDATE issued_report_cards SET docx_file_id = ?, updated_at = ? WHERE id = ?`, [
            stored.id,
            new Date().toISOString(),
            card.id,
          ]);
          await dbExecute(`UPDATE report_card_versions SET docx_file_id = ? WHERE report_card_id = ? AND version = ?`, [
            stored.id,
            card.id,
            Number(card.version || 1),
          ]);
        } catch {
          // Non-fatal archive failure
        }
      }

      const safeFile = `${safeBaseName}.docx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFile}"`);
      res.setHeader('Content-Length', String(docxBuffer.length));
      res.send(docxBuffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

