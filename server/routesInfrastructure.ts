import { Router } from 'express';
import crypto from 'crypto';
import {
  dbQueryAll,
  dbQueryOne,
  dbExecute,
  runInTransaction,
  getDatabaseDiagnostics,
  getTableCounts,
  testNeonConnection,
} from './db.ts';
import {
  encryptSecret,
  generateOpaqueToken,
  hashToken,
  hashPassword,
  verifyPassword,
  validatePasswordStrength,
  writeAuditLog,
  checkRateLimit,
} from './security.ts';
import { provisionNewSchoolDefaults } from './seed.ts';
import {
  testSupabaseConnection,
  ensureSupabaseBuckets,
  getSupabaseCredentials,
  ORGANIZED_STORAGE_BUCKETS,
} from './services/supabaseStorage.ts';
import {
  testCloudinaryConnection,
  getCloudinaryCredentials,
} from './services/cloudinaryService.ts';
import { storeFileUnified } from './services/storageRouter.ts';
import {
  resolveSmtpConfig,
  testSmtpConnection,
  sendTransactionalEmail,
  escapeEmailHtml,
} from './services/emailService.ts';
import { getRedactedSecretsAudit } from './services/envSecretsService.ts';
import {
  expireOverdueSubscriptions,
  getSubscriptionReminderConfig,
  runSubscriptionExpirationAndReminderSweep,
  syncAndGetSchoolSubscriptionState,
} from './services/subscriptionService.ts';
import {
  getPrimaryDomain,
  getResolvedDomainConfig,
  invalidateDomainConfigCache,
  normalizeDomainOrPath,
  normalizeOriginUrl,
  syncPrimaryDomainAcrossSettings,
} from './services/domainConfigService.ts';
import {
  requireAuth,
  requirePasswordChanged,
  requirePlatformSuperAdmin,
  getAuthPolicy,
  getInstitutionalGovernance,
} from './routes.ts';

import {
  getUnifiedConfigStatusSummary,
  hydratePlatformRuntimeConfigs,
  prepareAiSettingSave,
  prepareNotificationsSettingSave,
  preparePaymentsSettingSave,
  prepareStorageSettingSave,
  runAllConfigDiagnostics,
  sanitizeAiSetting,
  sanitizeNotificationsSetting,
  sanitizePaymentsSetting,
  sanitizeStorageSetting,
  testAiConfig,
  testPaymentGatewayConfig,
} from './services/platformConfigService.ts';
import { testWhatsappConnection } from './services/whatsappService.ts';
import { decryptSecretWithStatus } from './security.ts';

function sanitizeInfraValue(key: string, val: any) {
  if (!val || typeof val !== 'object') return val;
  if (key === 'smtp') {
    const { encryptedPass, pass, ...rest } = val;
    const passCheck = encryptedPass ? decryptSecretWithStatus(encryptedPass) : { value: '', status: 'empty' as const };
    return {
      ...rest,
      hasPassword: Boolean(passCheck.value || process.env.SMTP_PASS),
      passwordStatus: passCheck.value ? 'ok' : process.env.SMTP_PASS ? 'ok' : passCheck.status,
    };
  }
  if (key === 'storage') return sanitizeStorageSetting(val);
  if (key === 'payments') return sanitizePaymentsSetting(val);
  if (key === 'ai') return sanitizeAiSetting(val);
  if (key === 'notifications') return sanitizeNotificationsSetting(val);
  return val;
}

function safeParseJsonObj<T = Record<string, any>>(raw: unknown, fallback: T = {} as T): T {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as T;
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeParseJsonArr<T = any>(raw: unknown, fallback: T[] = []): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export function buildInfrastructureRouter(): Router {
  const router = Router();

  // ============================================================================
  // PUBLIC WEBSITE, SEO, ADSENSE & SAAS ONBOARDING ENDPOINTS (UNAUTHENTICATED)
  // ============================================================================
  const safeParseFeatures = (raw: unknown): string[] => {
    if (Array.isArray(raw)) {
      return raw.map((item) => String(item ?? '').trim()).filter(Boolean);
    }
    if (typeof raw !== 'string') return [];
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item ?? '').trim()).filter(Boolean);
      }
      if (typeof parsed === 'string') {
        return parsed.split(',').map((s) => s.trim()).filter(Boolean);
      }
      return [];
    } catch {
      return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    }
  };

  const mapPublicPlan = (pl: any) => ({
    id: pl.id,
    code: pl.code,
    name: pl.name,
    tagline: pl.tagline || '',
    targetAudience: pl.target_audience || '',
    monthlyPrice: Number(pl.monthly_price || 0),
    quarterlyPrice: Number(pl.quarterly_price || Number(pl.monthly_price || 0) * 3),
    annualPrice: Number(pl.annual_price || 0),
    currency: pl.currency || 'XAF',
    trialDays: Number(pl.trial_days ?? 14),
    annualDurationDays: Number(pl.annual_duration_days ?? 365),
    maxStudents: Number(pl.max_students || 0),
    maxStaff: Number(pl.max_staff || 0),
    storageLimitGb: Number(pl.storage_limit_gb || 0),
    features: safeParseFeatures(pl.features_json),
    isFeatured: Boolean(pl.is_featured),
  });

  const mapPublicPaymentMethod = (pm: any) => ({
    id: pm.id,
    code: pm.code,
    name: pm.name,
    providerType: pm.provider_type,
    accountName: pm.account_name,
    accountNumber: pm.account_number,
    ussdCode: pm.ussd_code,
    instructions: pm.instructions,
    currency: pm.currency,
  });

  router.get('/public/site', async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      let primaryErr: any = null;
      const captureErr = <T,>(label: string, fallback: T) => (err: any): T => {
        console.error(`[GET /public/site] ${label} query failed:`, err?.message || err);
        if (!primaryErr) primaryErr = err;
        return fallback;
      };

      const [siteConfig, pages, articles, plans, paymentMethods] = await Promise.all([
        dbQueryOne<any>(`SELECT * FROM public_site_config WHERE id = 'default'`).catch(captureErr('public_site_config', null)),
        dbQueryAll<any>(`SELECT slug, title, meta_description, category, body_markdown, is_published, updated_at FROM public_pages WHERE is_published = 1 ORDER BY category ASC, slug ASC`).catch(captureErr('public_pages', [])),
        dbQueryAll<any>(`SELECT id, slug, title, category, summary, content_body, author_name, read_minutes, cover_image_url, published_at, updated_at FROM public_articles WHERE is_published = 1 ORDER BY published_at DESC`).catch(captureErr('public_articles', [])),
        dbQueryAll<any>(`SELECT * FROM saas_plans WHERE COALESCE(is_active, 1) = 1 ORDER BY sort_order ASC, monthly_price ASC`).catch(captureErr('saas_plans', [])),
        dbQueryAll<any>(`SELECT id, code, name, provider_type, account_name, account_number, ussd_code, instructions, currency, display_order FROM payment_methods WHERE is_enabled = 1 ORDER BY display_order ASC, name ASC`).catch(captureErr('payment_methods', [])),
      ]);

      // If database itself is unreachable across all core tables, bubble the real error (e.g. 503 DATABASE_URL_REQUIRED)
      if (!siteConfig && plans.length === 0 && pages.length === 0 && articles.length === 0 && primaryErr) {
        return next(primaryErr);
      }

      const [smtpCfg, domainCfg] = await Promise.all([
        resolveSmtpConfig().catch(() => null),
        getResolvedDomainConfig(true).catch(() => null),
      ]);
      res.json({
        siteConfig: siteConfig
          ? {
              brandName: siteConfig.brand_name,
              tagline: siteConfig.tagline,
              domain: domainCfg?.primaryDomain || siteConfig.domain,
              apiBaseUrl: domainCfg?.effectiveApiBaseUrl || domainCfg?.apiBaseUrl || '/api',
              effectiveApiBaseUrl: domainCfg?.effectiveApiBaseUrl || `${domainCfg?.primaryDomain || siteConfig.domain}/api`,
              allowedDomains: domainCfg?.allowedOrigins || [],
              maintenanceMode: Boolean(domainCfg?.maintenanceMode),
              maintenanceBanner: domainCfg?.maintenanceBanner || '',
              supportEmail: siteConfig.support_email,
              supportPhone: siteConfig.support_phone,
              headquartersAddress: siteConfig.headquarters_address,
              seoTitle: siteConfig.seo_title,
              seoDescription: siteConfig.seo_description,
              seoKeywords: siteConfig.seo_keywords,
              adsenseEnabled: Boolean(siteConfig.adsense_enabled),
              adsensePublisherId: siteConfig.adsense_publisher_id || '',
              heroTitle: siteConfig.hero_title,
              heroSubtitle: siteConfig.hero_subtitle,
              heroCtaLabel: siteConfig.hero_cta_label,
              websiteUrl: siteConfig.website_url || domainCfg?.primaryDomain || siteConfig.domain,
              footerText: siteConfig.footer_text || '',
              loginFooterText: siteConfig.login_footer_text || '',
              footerLinks: (() => {
                try {
                  const parsed = JSON.parse(siteConfig.footer_links_json || '[]');
                  return Array.isArray(parsed)
                    ? parsed
                        .map((item: any) => ({ label: String(item?.label || '').trim(), url: String(item?.url || '').trim() }))
                        .filter((item) => item.label && /^(https?:\/\/|\/)/i.test(item.url))
                        .slice(0, 12)
                    : [];
                } catch {
                  return [];
                }
              })(),
              contactFormSmtpReady: Boolean(smtpCfg?.configured && smtpCfg?.contactFormEnabled && (smtpCfg?.contactRecipientEmail || siteConfig.support_email)),
              pwaAppName: siteConfig.pwa_app_name || siteConfig.brand_name || 'KRR Global',
              pwaShortName: siteConfig.pwa_short_name || 'KRR Global',
              pwaDescription: siteConfig.pwa_description || siteConfig.seo_description || '',
              pwaThemeColor: siteConfig.pwa_theme_color || '#0f172a',
              pwaBackgroundColor: siteConfig.pwa_background_color || '#0f172a',
              pwaInstallBannerEnabled: siteConfig.pwa_install_banner_enabled !== 0,
              pwaDownloadTagline: siteConfig.pwa_download_tagline || 'Install KRR Global on Android, iPhone, iPad, Windows, Mac, or Chromebook for fast one-tap access.',
              updatedAt: siteConfig.updated_at,
            }
          : null,
        pages: pages.map((p) => ({
          slug: p.slug,
          title: p.title,
          metaDescription: p.meta_description,
          category: p.category,
          bodyMarkdown: p.body_markdown,
          updatedAt: p.updated_at,
        })),
        articles: articles.map((a) => ({
          id: a.id,
          slug: a.slug,
          title: a.title,
          category: a.category,
          summary: a.summary,
          contentBody: a.content_body,
          authorName: a.author_name,
          readMinutes: a.read_minutes,
          coverImageUrl: a.cover_image_url,
          publishedAt: a.published_at,
        })),
        plans: plans.map(mapPublicPlan),
        paymentMethods: paymentMethods.map(mapPublicPaymentMethod),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/public/plans', async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const [plans, paymentMethods] = await Promise.all([
        dbQueryAll<any>(`SELECT * FROM saas_plans WHERE COALESCE(is_active, 1) = 1 ORDER BY sort_order ASC, monthly_price ASC`),
        dbQueryAll<any>(`SELECT id, code, name, provider_type, account_name, account_number, ussd_code, instructions, currency, display_order FROM payment_methods WHERE is_enabled = 1 ORDER BY display_order ASC, name ASC`).catch((err) => {
          console.error('[GET /public/plans] payment_methods query failed:', err?.message || err);
          return [];
        }),
      ]);
      res.json({
        plans: plans.map(mapPublicPlan),
        paymentMethods: paymentMethods.map(mapPublicPaymentMethod),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/public/system-guide/status', (_req, res) => {
    import('./services/systemGuidePdfService.ts')
      .then(({ getGuideStatus }) => {
        res.json(getGuideStatus('navigation'));
      })
      .catch((err) => {
        res.status(500).json({ error: err?.message || 'Unable to inspect guide status.' });
      });
  });

  router.get('/public/system-guide.pdf', async (req, res, next) => {
    try {
      const { getVerifiedGuidePdf } = await import('./services/systemGuidePdfService.ts');
      const { buffer: pdfBuf, status, cacheState } = await getVerifiedGuidePdf('navigation');
      const inline = req.query.inline === '1' || req.query.inline === 'true';
      res.status(200);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Guide-Version', status.version);
      res.setHeader('X-Guide-Revision', status.currentRevisionHash);
      res.setHeader('X-Guide-Pages', String(status.pageCount || status.expectedPages));
      res.setHeader('X-Guide-Generated-At', status.lastGeneratedAt || '');
      res.setHeader('X-Guide-Cache', cacheState);
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="KRR-Global-Navigation-Guide.pdf"`
      );
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Length', String(pdfBuf.length));
      res.end(pdfBuf);
    } catch (err) {
      next(err);
    }
  });

  router.post('/public/contact', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      if (!checkRateLimit(`public_contact:${ip}`, 8, 60_000)) {
        return res.status(429).json({ error: 'Too many inquiries submitted. Please wait a minute and try again.' });
      }
      const { fullName, email, schoolName, subject, message, mathChallengeId, mathChallengeAnswer } = req.body || {};
      const cleanName = String(fullName || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanSchool = String(schoolName || '').trim();
      const cleanSubject = String(subject || '').trim();
      const cleanMessage = String(message || '').trim();

      if (!cleanName || !cleanEmail || !cleanSubject || !cleanMessage) {
        return res.status(400).json({ error: 'Full name, email, subject, and message are required.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
      }
      if (cleanMessage.length > 5000 || cleanSubject.length > 200) {
        return res.status(400).json({ error: 'Subject or message exceeds maximum allowed length.' });
      }
      if (mathChallengeId !== undefined && mathChallengeId !== null && String(mathChallengeId).trim() !== '') {
        const { verifyAndConsumeMathChallenge } = await import('./services/mathChallengeService.ts');
        const check = await verifyAndConsumeMathChallenge({
          challengeId: String(mathChallengeId),
          answer: String(mathChallengeAnswer ?? ''),
          purpose: 'public_contact',
        });
        if (!check.ok) {
          return res.status(400).json({ error: check.error || 'Incorrect security math answer.', code: check.code });
        }
      }

      // Strictly enforce SMTP-only delivery configured in Super Admin dashboard
      const smtpCfg = await resolveSmtpConfig();
      if (!smtpCfg.contactFormEnabled) {
        return res.status(503).json({
          error: 'The contact form is temporarily disabled by the site administrator.',
        });
      }
      if (!smtpCfg.configured) {
        return res.status(503).json({
          error: 'Contact form email delivery is not configured yet. Please configure SMTP settings in the Super Admin dashboard.',
        });
      }

      const site = await dbQueryOne<any>(`SELECT brand_name, support_email FROM public_site_config WHERE id = 'default'`);
      const recipientEmail = (smtpCfg.contactRecipientEmail || site?.support_email || '').trim();
      if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
        return res.status(503).json({
          error: 'No valid contact recipient email is configured. Set a Support Email or Contact Recipient Email in Super Admin settings.',
        });
      }

      const brandName = String(site?.brand_name || 'KRR Global').trim();
      const textBody = [
        `New contact form inquiry via ${brandName}`,
        `Name: ${cleanName}`,
        `Email: ${cleanEmail}`,
        `School / Organization: ${cleanSchool || 'N/A'}`,
        `Subject: ${cleanSubject}`,
        '',
        cleanMessage,
      ].join('\n');

      const htmlBody = `
        <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;color:#0f172a;line-height:1.6">
          <h2 style="margin:0 0 12px;font-size:18px;border-bottom:1px solid #e2e8f0;padding-bottom:8px;">
            New Contact Inquiry — ${escapeEmailHtml(brandName)}
          </h2>
          <p style="margin:4px 0"><strong>From:</strong> ${escapeEmailHtml(cleanName)} (&lt;${escapeEmailHtml(cleanEmail)}&gt;)</p>
          <p style="margin:4px 0"><strong>School / Organization:</strong> ${escapeEmailHtml(cleanSchool || 'N/A')}</p>
          <p style="margin:4px 0"><strong>Subject:</strong> ${escapeEmailHtml(cleanSubject)}</p>
          <div style="margin-top:16px;padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;white-space:pre-line">${escapeEmailHtml(cleanMessage)}</div>
        </div>
      `;

      let sendResult;
      try {
        sendResult = await sendTransactionalEmail({
          to: recipientEmail,
          replyTo: cleanEmail,
          subject: `[${brandName} Contact] ${cleanSubject}`,
          text: textBody,
          html: htmlBody,
        });
      } catch (smtpErr: any) {
        return res.status(502).json({
          error: 'Unable to send your message via SMTP right now. Please verify SMTP server settings or try again later.',
          detail: process.env.NODE_ENV !== 'production' ? smtpErr?.message : undefined,
        });
      }

      if (!sendResult.delivered) {
        return res.status(503).json({
          error: sendResult.reason || 'SMTP delivery failed. Contact form requires active SMTP configuration.',
        });
      }

      const id = `inq_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO contact_inquiries (id, full_name, email, school_name, subject, message, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'sent_smtp', ?)`,
        [id, cleanName, cleanEmail, cleanSchool, cleanSubject, cleanMessage, now]
      );

      // Optional SMTP auto-reply confirmation to sender (non-blocking if secondary auto-reply fails)
      if (smtpCfg.sendAutoReply) {
        await sendTransactionalEmail({
          to: cleanEmail,
          subject: smtpCfg.autoReplySubject || `We received your message — ${brandName}`,
          text: `Hello ${cleanName},\n\nThank you for contacting ${brandName}. Your message ("${cleanSubject}") was received via email and our support desk will reply directly.\n\nBest regards,\n${brandName} Support`,
        }).catch(() => {});
      }

      res.status(201).json({
        ok: true,
        inquiryId: id,
        deliveredVia: 'smtp',
        messageId: sendResult.messageId,
        message: 'Your message has been sent via email. Our support team will reply directly to your address.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/public/saas/subscribe', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      if (!checkRateLimit(`saas_sub:${ip}`, 10, 60_000)) {
        return res.status(429).json({ error: 'Too many subscription attempts. Please wait a moment.' });
      }
      const {
        schoolId,
        schoolName,
        contactEmail,
        contactPhone,
        planId,
        billingCycle,
        paymentMethodCode,
        transactionRef,
        payerPhone,
        payerName,
        proofNotes,
      } = req.body || {};

      if (!schoolName || !contactEmail || !planId || !paymentMethodCode || !transactionRef || !payerPhone) {
        return res.status(400).json({
          error: 'School name, contact email, plan, payment method (MoMo/OM), transaction reference, and payer phone are required.',
        });
      }

      const plan = await dbQueryOne<any>(`SELECT * FROM saas_plans WHERE id = ? AND is_active = 1`, [planId]);
      if (!plan) {
        return res.status(404).json({ error: 'Selected SaaS subscription plan is not available.' });
      }

      const method = await dbQueryOne<any>(
        `SELECT * FROM payment_methods WHERE LOWER(code) = ? AND is_enabled = 1 LIMIT 1`,
        [String(paymentMethodCode).trim().toLowerCase()]
      );
      if (!method) {
        return res.status(400).json({
          error: `Payment channel '${paymentMethodCode}' is currently disabled. Please select an active MoMo, OM, or Admin-enabled method.`,
        });
      }

      const allowedCycles = ['monthly', 'quarterly', 'annual', 'trial', 'custom'];
      const cycle = allowedCycles.includes(String(billingCycle)) ? String(billingCycle) : 'monthly';
      const customDays = req.body?.customDurationDays ? Math.max(1, Number(req.body.customDurationDays)) : null;
      const amount =
        cycle === 'trial'
          ? 0
          : cycle === 'annual'
          ? Number(plan.annual_price)
          : cycle === 'quarterly'
          ? Number(plan.quarterly_price || Number(plan.monthly_price) * 3)
          : Number(plan.monthly_price);
      const id = `sub_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const invoiceNumber = `KRR-INV-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO saas_subscriptions (
          id, school_id, school_name, contact_email, contact_phone,
          plan_id, plan_name, billing_cycle, custom_duration_days, amount, currency,
          invoice_number, receipt_number, verification_code,
          payment_method_code, payment_method_name, transaction_ref, payer_phone, payer_name, proof_notes,
          status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, 'pending_verification', ?, ?)`,
        [
          id,
          schoolId || null,
          String(schoolName).trim(),
          String(contactEmail).trim().toLowerCase(),
          String(contactPhone || payerPhone).trim(),
          plan.id,
          plan.name,
          cycle,
          customDays,
          amount,
          plan.currency,
          invoiceNumber,
          method.code,
          method.name,
          String(transactionRef).trim(),
          String(payerPhone).trim(),
          String(payerName || schoolName).trim(),
          String(proofNotes || '').trim(),
          now,
          now,
        ]
      );

      // Notify Super Admin in primary workspace
      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, 'platform', NULL, 'super_admin', ?, ?, 'saas_billing', 0, ?)`,
        [
          `ntf_sub_${Date.now()}`,
          `New SaaS Payment Submitted: ${schoolName}`,
          `${schoolName} submitted ${plan.name} (${cycle}) invoice ${invoiceNumber} for ${plan.currency} ${amount.toLocaleString()} via ${method.name}. Ref: ${transactionRef}.`,
          now,
        ]
      );

      res.status(201).json({
        ok: true,
        subscriptionId: id,
        invoiceNumber,
        status: 'pending_verification',
        amount,
        currency: plan.currency,
        paymentMethod: method.name,
        message: 'Subscription payment submitted for manual Super Admin verification.',
      });
    } catch (err) {
      next(err);
    }
  });

  // Public verification for KRR Global Platform Subscription Receipts
  router.get('/public/saas/receipts/verify/:code', async (req, res, next) => {
    try {
      const code = String(req.params.code || '').trim();
      const sub = await dbQueryOne<any>(
        `SELECT id, school_id, school_name, plan_name, billing_cycle, amount, currency, invoice_number, receipt_number, verification_code, payment_method_name, status, verified_by, verified_at, starts_at, expires_at
         FROM saas_subscriptions WHERE verification_code = ? OR receipt_number = ? LIMIT 1`,
        [code, code]
      );
      if (!sub) {
        return res.status(404).json({ valid: false, error: 'Platform subscription receipt not found.' });
      }
      res.json({
        valid: sub.status === 'active' && Boolean(sub.receipt_number),
        receiptType: 'KRR_GLOBAL_PLATFORM_SUBSCRIPTION',
        subscription: sub,
      });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // AUTHENTICATED SCHOOL SAAS SUBSCRIPTION CHECKS & RENEWALS
  // ============================================================================
  router.get('/saas/my-subscription', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const { getSchoolPlanLimitsAndUsage } = await import('./services/subscriptionService.ts');
      const [subscriptionState, planUsage, subs, plans, methods] = await Promise.all([
        syncAndGetSchoolSubscriptionState(req.auth!.schoolId),
        getSchoolPlanLimitsAndUsage(req.auth!.schoolId),
        dbQueryAll(`SELECT * FROM saas_subscriptions WHERE school_id = ? ORDER BY created_at DESC`, [req.auth!.schoolId]),
        dbQueryAll(`SELECT * FROM saas_plans WHERE is_active = 1 ORDER BY sort_order ASC`),
        dbQueryAll(`SELECT * FROM payment_methods WHERE is_enabled = 1 ORDER BY display_order ASC`),
      ]);
      res.json({
        subscriptionState,
        planUsage,
        subscriptions: subs,
        plans: plans.map((p: any) => ({ ...p, features: safeParseFeatures(p.features_json) })),
        paymentMethods: methods,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/saas/my-subscription/renew', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const u = req.auth!.user;
      if (!['super_admin', 'principal', 'school_admin', 'bursar'].includes(u.dutyPostCode) && u.role !== 'super_admin') {
        return res.status(403).json({ error: 'Only School Leadership may submit platform subscription renewals.' });
      }
      const { planId, billingCycle, paymentMethodCode, transactionRef, payerPhone, payerName, proofNotes } = req.body || {};
      if (!planId || !paymentMethodCode || !transactionRef || !payerPhone) {
        return res.status(400).json({ error: 'Plan, payment method, transaction reference, and payer phone are required.' });
      }
      const [school, plan, method] = await Promise.all([
        dbQueryOne<any>(`SELECT id, name, email, phone FROM schools WHERE id = ?`, [req.auth!.schoolId]),
        dbQueryOne<any>(`SELECT * FROM saas_plans WHERE id = ? AND is_active = 1`, [planId]),
        dbQueryOne<any>(`SELECT * FROM payment_methods WHERE LOWER(code) = ? AND is_enabled = 1 LIMIT 1`, [
          String(paymentMethodCode).trim().toLowerCase(),
        ]),
      ]);
      if (!school || !plan) return res.status(404).json({ error: 'School or subscription plan not found.' });
      if (!method) return res.status(400).json({ error: `Payment channel '${paymentMethodCode}' is currently disabled.` });

      const cycle = ['monthly', 'quarterly', 'annual', 'trial', 'custom'].includes(String(billingCycle)) ? String(billingCycle) : 'monthly';
      const amount =
        cycle === 'trial'
          ? 0
          : cycle === 'annual'
          ? Number(plan.annual_price)
          : cycle === 'quarterly'
          ? Number(plan.quarterly_price || Number(plan.monthly_price) * 3)
          : Number(plan.monthly_price);
      const id = `sub_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const invoiceNumber = `KRR-INV-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO saas_subscriptions (
          id, school_id, school_name, contact_email, contact_phone,
          plan_id, plan_name, billing_cycle, custom_duration_days, amount, currency,
          invoice_number, receipt_number, verification_code,
          payment_method_code, payment_method_name, transaction_ref, payer_phone, payer_name, proof_notes,
          status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, 'pending_verification', ?, ?)`,
        [
          id,
          school.id,
          school.name,
          school.email || u.email,
          school.phone || payerPhone,
          plan.id,
          plan.name,
          cycle,
          amount,
          plan.currency,
          invoiceNumber,
          method.code,
          method.name,
          String(transactionRef).trim(),
          String(payerPhone).trim(),
          String(payerName || u.displayName).trim(),
          String(proofNotes || 'School renewal request').trim(),
          now,
          now,
        ]
      );

      res.status(201).json({
        ok: true,
        subscription: await dbQueryOne(`SELECT * FROM saas_subscriptions WHERE id = ?`, [id]),
      });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // PLATFORM SUPER ADMIN INFRASTRUCTURE, MIGRATION, SAAS & CMS CONTROLS
  // ============================================================================
  router.use('/infrastructure', requireAuth, requirePasswordChanged, requirePlatformSuperAdmin);
  router.use('/super-admins', requireAuth, requirePasswordChanged, requirePlatformSuperAdmin);
  router.use('/admin', requireAuth, requirePasswordChanged, requirePlatformSuperAdmin);

  router.get('/admin/presentation-guide/status', async (_req, res, next) => {
    try {
      const { getGuideStatus } = await import('./services/systemGuidePdfService.ts');
      res.json(getGuideStatus('presentation'));
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/presentation-guide.pdf', async (req, res, next) => {
    try {
      const { getVerifiedGuidePdf } = await import('./services/systemGuidePdfService.ts');
      const { buffer: pdfBuf, status, cacheState } = await getVerifiedGuidePdf('presentation');
      const inline = req.query.inline === '1' || req.query.inline === 'true';
      res.status(200);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Guide-Version', status.version);
      res.setHeader('X-Guide-Revision', status.currentRevisionHash);
      res.setHeader('X-Guide-Pages', String(status.pageCount || status.expectedPages));
      res.setHeader('X-Guide-Generated-At', status.lastGeneratedAt || '');
      res.setHeader('X-Guide-Cache', cacheState);
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="KRR-Global-Presentation-Guide.pdf"`
      );
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Length', String(pdfBuf.length));
      res.end(pdfBuf);
    } catch (err) {
      next(err);
    }
  });

  router.get('/infrastructure/status', async (_req, res, next) => {
    try {
      const [dbDiag, tableCounts, supaStatus, cloudStatus, smtpStatus, settingsRows, migrationRuns, cloudBackups, filesStats] =
        await Promise.all([
          getDatabaseDiagnostics(),
          getTableCounts(),
          testSupabaseConnection(),
          testCloudinaryConnection(),
          testSmtpConnection(),
          dbQueryAll<any>(`SELECT * FROM infrastructure_settings`),
          dbQueryAll<any>(`SELECT * FROM migration_runs ORDER BY started_at DESC LIMIT 15`),
          dbQueryAll<any>(`SELECT * FROM cloud_backups ORDER BY created_at DESC LIMIT 15`),
          dbQueryAll<any>(
            `SELECT storage_provider, CAST(COUNT(*) AS INTEGER) as file_count, COALESCE(SUM(file_size),0) as total_bytes
             FROM files WHERE retention_status = 'active' GROUP BY storage_provider`
          ),
        ]);

      const settings: Record<string, any> = {};
      for (const r of settingsRows) {
        const parsed = safeParseJsonObj(r.value_json, {});
        settings[r.key] = sanitizeInfraValue(r.key, parsed);
      }

      const liveDomainCfg = await getResolvedDomainConfig(true);
      settings.api = {
        ...(settings.api || {}),
        publicDomain: liveDomainCfg.publicDomain,
        apiBaseUrl: liveDomainCfg.effectiveApiBaseUrl,
        effectiveApiBaseUrl: liveDomainCfg.effectiveApiBaseUrl,
        vercelDomains: liveDomainCfg.vercelDomains,
        netlifyDomains: liveDomainCfg.netlifyDomains,
        githubPagesDomains: liveDomainCfg.githubPagesDomains,
        customDomains: liveDomainCfg.customDomains,
        corsOrigins: liveDomainCfg.corsOrigins,
        allowVercelPreviews: liveDomainCfg.allowVercelPreviews,
        allowNetlifyPreviews: liveDomainCfg.allowNetlifyPreviews,
        allowGithubPages: liveDomainCfg.allowGithubPages,
        maintenanceMode: liveDomainCfg.maintenanceMode,
        maintenanceBanner: liveDomainCfg.maintenanceBanner,
        rateLimitPerMinute: liveDomainCfg.rateLimitPerMinute,
      };

      res.json({
        database: {
          ...dbDiag,
          tableCounts,
        },
        supabase: {
          ...supaStatus,
          configuredBuckets: ORGANIZED_STORAGE_BUCKETS,
        },
        cloudinary: cloudStatus,
        smtp: smtpStatus,
        settings,
        migrationRuns: migrationRuns.map((m) => ({
          ...m,
          reconciliation: safeParseJsonArr(m.reconciliation_json, []),
        })),
        cloudBackups,
        filesStats,
        environment: {
          domain: liveDomainCfg.primaryDomain,
          apiBase: liveDomainCfg.effectiveApiBaseUrl,
          effectiveApiBaseUrl: liveDomainCfg.effectiveApiBaseUrl,
          allowedOrigins: liveDomainCfg.allowedOrigins,
          nodeVersion: process.version,
          uptimeSeconds: Math.round(process.uptime()),
          hasSupabaseEnv: getSupabaseCredentials().configured,
          hasCloudinaryEnv: getCloudinaryCredentials().configured,
          hasNeonEnv: dbDiag.neonConfigured,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/infrastructure/database/test', async (req, res, next) => {
    try {
      const { connectionString } = req.body || {};
      const result = await testNeonConnection(connectionString);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/infrastructure/database/migrate', async (_req, res) => {
    res.status(410).json({
      error: 'Legacy file-database migration has been removed. This platform operates exclusively on Neon PostgreSQL.',
      code: 'LEGACY_MIGRATION_REMOVED',
    });
  });

  router.post('/infrastructure/storage/test', async (_req, res, next) => {
    try {
      const [supabase, cloudinary] = await Promise.all([testSupabaseConnection(), testCloudinaryConnection()]);
      res.json({ supabase, cloudinary });
    } catch (err) {
      next(err);
    }
  });

  router.post('/infrastructure/storage/buckets/init', async (req, res, next) => {
    try {
      const result = await ensureSupabaseBuckets();
      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'SUPABASE_BUCKETS_PROVISIONED',
        entityType: 'storage',
        entityId: 'supabase',
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Supabase bucket initialization: created=${result.created.length}, existing=${result.existing.length}, errors=${result.errors.length}.`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Unable to provision Supabase buckets.' });
    }
  });

  router.get('/infrastructure/storage/files', async (_req, res, next) => {
    try {
      const files = await dbQueryAll(
        `SELECT * FROM files WHERE retention_status = 'active' ORDER BY created_at DESC LIMIT 250`
      );
      res.json({ files });
    } catch (err) {
      next(err);
    }
  });

  router.post('/infrastructure/smtp/test', async (req, res, next) => {
    try {
      const override = req.body && Object.keys(req.body).length > 0 ? req.body : undefined;
      const result = await testSmtpConnection(override);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/infrastructure/smtp/send-test', async (req, res, next) => {
    try {
      const to = String(req.body?.to || req.auth!.user.email).trim();
      const override = req.body?.smtp && typeof req.body.smtp === 'object' ? req.body.smtp : undefined;
      const primaryDomain = await getPrimaryDomain();
      const result = await sendTransactionalEmail(
        {
          to,
          subject: 'KRR Global Platform – SMTP Health Verification',
          text: `This is an automated verification email from KRR Global (${primaryDomain}) triggered by ${req.auth!.user.email} at ${new Date().toISOString()}.\n\nYour contact form and transactional email delivery are connected via SMTP.`,
        },
        override
      );
      if (!result.delivered) {
        return res.status(400).json({ error: result.reason || 'SMTP not configured.' });
      }
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to dispatch test email.' });
    }
  });

  router.get('/infrastructure/secrets-audit', async (_req, res, next) => {
    try {
      const audit = await getRedactedSecretsAudit();
      res.json(audit);
    } catch (err) {
      next(err);
    }
  });

  router.get('/infrastructure/configs/summary', async (_req, res, next) => {
    try {
      res.json(await getUnifiedConfigStatusSummary());
    } catch (err) {
      next(err);
    }
  });

  router.post('/infrastructure/configs/validate-all', async (_req, res, next) => {
    try {
      res.json(await runAllConfigDiagnostics());
    } catch (err) {
      next(err);
    }
  });

  router.post('/infrastructure/payments/test', async (_req, res, next) => {
    try {
      res.json(await testPaymentGatewayConfig());
    } catch (err) {
      next(err);
    }
  });

  router.post('/infrastructure/ai/test', async (_req, res, next) => {
    try {
      res.json(await testAiConfig());
    } catch (err) {
      next(err);
    }
  });

  router.post('/infrastructure/whatsapp/test', async (_req, res, next) => {
    try {
      res.json(await testWhatsappConnection());
    } catch (err) {
      next(err);
    }
  });

  router.put('/infrastructure/settings/:key', async (req, res, next) => {
    try {
      const { key } = req.params;
      if (
        ![
          'database',
          'storage',
          'auth_policy',
          'smtp',
          'api',
          'payments',
          'ai',
          'notifications',
          'subscription_reminders',
          'institutional_governance',
        ].includes(key)
      ) {
        return res.status(400).json({ error: 'Unknown infrastructure settings key.' });
      }
      const existingRow = await dbQueryOne<any>(`SELECT value_json FROM infrastructure_settings WHERE key = ?`, [key]);
      const existingVal = existingRow ? safeParseJsonObj<Record<string, any>>(existingRow.value_json, {}) : {};
      let payload: Record<string, any> = { ...(req.body || {}) };
      let preparedMerged: Record<string, any> | null = null;

      if (key === 'storage') {
        const resSave = prepareStorageSettingSave(payload, existingVal);
        if (resSave.error) return res.status(400).json({ error: resSave.error });
        preparedMerged = resSave.merged;
      } else if (key === 'payments') {
        const resSave = preparePaymentsSettingSave(payload, existingVal);
        if (resSave.error) return res.status(400).json({ error: resSave.error });
        preparedMerged = resSave.merged;
      } else if (key === 'ai') {
        const resSave = prepareAiSettingSave(payload, existingVal);
        if (resSave.error) return res.status(400).json({ error: resSave.error });
        preparedMerged = resSave.merged;
      } else if (key === 'notifications') {
        const resSave = prepareNotificationsSettingSave(payload, existingVal);
        if (resSave.error) return res.status(400).json({ error: resSave.error });
        preparedMerged = resSave.merged;
      }

      if (key === 'smtp') {
        const emailFields: Array<[string, string]> = [
          ['fromEmail', 'From Email'],
          ['contactRecipientEmail', 'Contact Recipient Email'],
          ['replyToDefault', 'Default Reply-To Email'],
        ];
        for (const [field, label] of emailFields) {
          const val = String(payload[field] ?? '').trim();
          if (val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
            return res.status(400).json({ error: `${label} must be a valid email address.` });
          }
          if (payload[field] !== undefined) payload[field] = val;
        }
        if (payload.port !== undefined) {
          const p = Number(payload.port);
          if (!Number.isFinite(p) || p < 1 || p > 65535) {
            return res.status(400).json({ error: 'SMTP Port must be between 1 and 65535.' });
          }
          payload.port = p;
        }
        if (payload.clearPassword === true) {
          delete payload.encryptedPass;
          delete existingVal.encryptedPass;
        } else if (payload.pass && String(payload.pass).trim().length > 0) {
          payload.encryptedPass = encryptSecret(String(payload.pass).trim());
        } else if (existingVal.encryptedPass) {
          payload.encryptedPass = existingVal.encryptedPass;
        }
        delete payload.pass;
        delete payload.clearPassword;
      }

      if (key === 'api') {
        if (payload.publicDomain !== undefined) {
          const rawDomain = String(payload.publicDomain || '').trim();
          if (rawDomain) {
            const normDomain = normalizeOriginUrl(rawDomain);
            if (!normDomain) {
              return res.status(400).json({ error: 'Primary Live Domain must be a valid URL (e.g. https://krrglobal.online).' });
            }
            payload.publicDomain = normDomain;
          } else {
            payload.publicDomain = '';
          }
        }
        if (payload.apiBaseUrl !== undefined) {
          const rawApi = String(payload.apiBaseUrl || '').trim();
          if (rawApi) {
            const normApi = normalizeDomainOrPath(rawApi, '');
            if (!normApi) {
              return res.status(400).json({ error: 'API Base URL must be a relative path like /api or a valid URL like https://krrglobal.online/api.' });
            }
            payload.apiBaseUrl = normApi;
            payload.apiBasePath = normApi;
          } else {
            payload.apiBaseUrl = '/api';
            payload.apiBasePath = '/api';
          }
        }
        if (payload.rateLimitPerMinute !== undefined) {
          const rl = Number(payload.rateLimitPerMinute);
          if (!Number.isFinite(rl) || rl < 10 || rl > 10000) {
            return res.status(400).json({ error: 'Rate limit per minute must be between 10 and 10000.' });
          }
          payload.rateLimitPerMinute = Math.round(rl);
        }
        for (const listField of ['vercelDomains', 'netlifyDomains', 'githubPagesDomains', 'customDomains', 'corsOrigins']) {
          if (payload[listField] !== undefined) {
            payload[listField] = String(payload[listField] || '').trim();
          }
        }
        if (payload.allowVercelPreviews !== undefined) payload.allowVercelPreviews = Boolean(payload.allowVercelPreviews);
        if (payload.allowNetlifyPreviews !== undefined) payload.allowNetlifyPreviews = Boolean(payload.allowNetlifyPreviews);
        if (payload.allowGithubPages !== undefined) payload.allowGithubPages = Boolean(payload.allowGithubPages);
      }

      const merged = preparedMerged || { ...existingVal, ...payload };
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO infrastructure_settings (key, value_json, updated_by, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        [key, JSON.stringify(merged), req.auth!.user.email, now]
      );

      if (key === 'storage' || key === 'ai') {
        await hydratePlatformRuntimeConfigs();
      }
      if (key === 'api') {
        if (merged.publicDomain) {
          await syncPrimaryDomainAcrossSettings(merged.publicDomain, req.auth!.user.email);
        } else {
          invalidateDomainConfigCache();
        }
      }

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'INFRASTRUCTURE_SETTING_UPDATED',
        entityType: 'infrastructure_setting',
        entityId: key,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated platform infrastructure configuration section '${key}'.`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      const resolvedOut =
        key === 'api'
          ? {
              ...sanitizeInfraValue(key, merged),
              allowedOrigins: (await getResolvedDomainConfig(true)).allowedOrigins,
            }
          : sanitizeInfraValue(key, merged);
      res.json({ ok: true, key, value: resolvedOut });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // PLATFORM SUPER ADMIN DEVELOPER EMAILS ALLOWLIST CRUD
  // ============================================================================
  router.get('/super-admins', async (_req, res, next) => {
    try {
      const rows = await dbQueryAll<any>(
        `SELECT psa.*, u.id as user_id, u.status as user_status, u.must_change_password,
                u.email_verified as user_email_verified, u.last_login_at as user_last_login_at
         FROM platform_super_admins psa
         LEFT JOIN users u ON LOWER(u.email) = LOWER(psa.email)
         ORDER BY psa.created_at ASC`
      );
      res.json({
        superAdmins: rows.map((r) => ({
          ...r,
          has_user_account: Boolean(r.user_id),
          email_verified: Number(r.email_verified ?? r.user_email_verified ?? 0),
          last_login_at: r.last_login_at || r.user_last_login_at || null,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/super-admins', async (req, res, next) => {
    try {
      const { email, fullName, designation } = req.body || {};
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@') || !fullName) {
        return res.status(400).json({ error: 'Valid email and full name are required.' });
      }
      const existing = await dbQueryOne(`SELECT id FROM platform_super_admins WHERE LOWER(email) = ?`, [cleanEmail]);
      if (existing) {
        return res.status(409).json({ error: 'This email is already registered in Platform Super Admins.' });
      }

      const id = `psa_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      let rawActivationToken: string | null = null;
      let createdUserId: string | null = null;

      await runInTransaction(async (tx) => {
        const existingUser = await tx.queryOne<any>(`SELECT id, email_verified, must_change_password FROM users WHERE LOWER(email) = ?`, [cleanEmail]);
        const isAlreadyVerified = Boolean(existingUser && Number(existingUser.email_verified) === 1 && Number(existingUser.must_change_password) === 0);

        await tx.execute(
          `INSERT INTO platform_super_admins (id, email, full_name, designation, status, email_verified, is_initialized, activated_at, added_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`,
          [
            id,
            cleanEmail,
            String(fullName).trim(),
            String(designation || 'Platform Super Admin').trim(),
            isAlreadyVerified ? 1 : 0,
            isAlreadyVerified ? 1 : 0,
            isAlreadyVerified ? now : null,
            req.auth!.user.email,
            now,
            now,
          ]
        );

        if (existingUser) {
          await tx.execute(
            `UPDATE users SET role = 'super_admin', duty_post_code = 'super_admin', status = 'active', updated_at = ? WHERE id = ?`,
            [now, existingUser.id]
          );
        } else {
          createdUserId = `usr_${id}`;
          const unguessableSecret = crypto.randomBytes(24).toString('base64url');
          rawActivationToken = generateOpaqueToken(24);
          await tx.execute(
            `INSERT INTO users (id, school_id, email, username, display_name, password_hash, role, duty_post_code, status, must_change_password, email_verified, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'super_admin', 'super_admin', 'active', 1, 0, ?, ?)`,
            [
              createdUserId,
              req.auth!.schoolId,
              cleanEmail,
              cleanEmail.split('@')[0],
              String(fullName).trim(),
              hashPassword(unguessableSecret),
              now,
              now,
            ]
          );
          await tx.execute(
            `INSERT INTO password_reset_tokens (id, user_id, school_id, token_hash, expires_at, requested_by, purpose, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 'account_activation', ?)`,
            [`act_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, createdUserId, req.auth!.schoolId, hashToken(rawActivationToken), expiresAt, req.auth!.user.email, now]
          );
        }
      });

      let emailDelivered = false;
      if (rawActivationToken) {
        const baseDomain = await getPrimaryDomain();
        const activationUrl = `${baseDomain}/activate?token=${encodeURIComponent(rawActivationToken)}`;
        const mailRes = await sendTransactionalEmail({
          to: cleanEmail,
          subject: 'KRR Global Platform Super Admin Activation',
          text: `Hello ${String(fullName).trim()},\n\nYou have been authorized as a Platform Super Admin on KRR Global.\nActivate your account and set your password via this single-use link (valid 24 hours):\n${activationUrl}`,
        }).catch(() => ({ delivered: false }));
        emailDelivered = Boolean((mailRes as any)?.delivered);
      }

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'PLATFORM_SUPER_ADMIN_ADDED',
        entityType: 'platform_super_admin',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Added ${cleanEmail} to Platform Super Admin developer allowlist.`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.status(201).json({
        superAdmin: await dbQueryOne(`SELECT * FROM platform_super_admins WHERE id = ?`, [id]),
        activationSent: Boolean(rawActivationToken),
        emailDelivered,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/super-admins/:id', async (req, res, next) => {
    try {
      const { status, designation, fullName, email, confirmPassword } = req.body || {};
      const row = await dbQueryOne<any>(`SELECT * FROM platform_super_admins WHERE id = ?`, [req.params.id]);
      if (!row) return res.status(404).json({ error: 'Super Admin record not found.' });

      const nextEmail = email ? String(email).trim().toLowerCase() : row.email.toLowerCase();
      if (email && (!nextEmail || !nextEmail.includes('@'))) {
        return res.status(400).json({ error: 'Valid email address is required.' });
      }
      const isStatusChangingToInactive = status && status !== 'active' && row.status === 'active';
      const isEmailChanging = nextEmail !== row.email.toLowerCase();

      if (isStatusChangingToInactive || isEmailChanging) {
        if (!confirmPassword) {
          return res.status(400).json({ error: 'Current Super Admin password confirmation is required for this security action.' });
        }
        const actorRow = await dbQueryOne<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = ?`, [req.auth!.user.id]);
        if (!actorRow || !verifyPassword(String(confirmPassword), actorRow.password_hash)) {
          return res.status(403).json({ error: 'Password confirmation failed. Super Admin allowlist not modified.' });
        }
      }

      if (status && status !== 'active') {
        if (row.email.toLowerCase() === req.auth!.user.email.toLowerCase()) {
          return res.status(400).json({ error: 'Cannot deactivate your own active Super Admin email.' });
        }
        const activeCountRow = await dbQueryOne<{ c: any }>(
          `SELECT CAST(COUNT(*) AS INTEGER) as c FROM platform_super_admins WHERE status = 'active'`
        );
        if (Number(activeCountRow?.c || 0) <= 1) {
          return res.status(400).json({ error: 'At least one active Platform Super Admin email must remain.' });
        }
      }

      if (isEmailChanging) {
        const dup = await dbQueryOne(`SELECT id FROM platform_super_admins WHERE LOWER(email) = ? AND id != ?`, [nextEmail, row.id]);
        if (dup) {
          return res.status(409).json({ error: 'Another Super Admin record already uses this email.' });
        }
      }

      const now = new Date().toISOString();
      await runInTransaction(async (tx) => {
        await tx.execute(
          `UPDATE platform_super_admins SET email = ?, status = ?, designation = ?, full_name = ?, updated_at = ? WHERE id = ?`,
          [nextEmail, status ?? row.status, designation ?? row.designation, fullName ?? row.full_name, now, row.id]
        );

        const linkedUser = await tx.queryOne<any>(`SELECT id FROM users WHERE LOWER(email) = ?`, [row.email.toLowerCase()]);
        if (linkedUser) {
          if (isEmailChanging) {
            await tx.execute(`UPDATE users SET email = ?, username = ?, updated_at = ? WHERE id = ?`, [
              nextEmail,
              nextEmail.split('@')[0],
              now,
              linkedUser.id,
            ]);
          }
          if (status === 'active') {
            await tx.execute(
              `UPDATE users SET status = 'active', role = 'super_admin', duty_post_code = 'super_admin', email_verified = 1, failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
              [now, linkedUser.id]
            );
          } else if (status && status !== 'active') {
            await tx.execute(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`, [now, linkedUser.id]);
          }
        }
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'PLATFORM_SUPER_ADMIN_UPDATED',
        entityType: 'platform_super_admin',
        entityId: row.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated Platform Super Admin ${row.email} -> ${nextEmail} (status=${status ?? row.status}).`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.json({ superAdmin: await dbQueryOne(`SELECT * FROM platform_super_admins WHERE id = ?`, [row.id]) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/super-admins/:id', async (req, res, next) => {
    try {
      const confirmPassword = String(req.body?.confirmPassword || '');
      const row = await dbQueryOne<any>(`SELECT * FROM platform_super_admins WHERE id = ?`, [req.params.id]);
      if (!row) return res.status(404).json({ error: 'Super Admin record not found.' });

      if (row.email.toLowerCase() === req.auth!.user.email.toLowerCase()) {
        return res.status(400).json({ error: 'You cannot remove your own active Super Admin allowlist entry.' });
      }
      if (row.status === 'active') {
        const activeCountRow = await dbQueryOne<{ c: any }>(
          `SELECT CAST(COUNT(*) AS INTEGER) as c FROM platform_super_admins WHERE status = 'active'`
        );
        if (Number(activeCountRow?.c || 0) <= 1) {
          return res.status(400).json({ error: 'Cannot remove the final active Platform Super Admin.' });
        }
      }

      if (!confirmPassword) {
        return res.status(400).json({ error: 'Password confirmation is required to delete a Super Admin email.' });
      }
      const actorRow = await dbQueryOne<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = ?`, [req.auth!.user.id]);
      if (!actorRow || !verifyPassword(confirmPassword, actorRow.password_hash)) {
        return res.status(403).json({ error: 'Password confirmation failed.' });
      }

      const now = new Date().toISOString();
      await runInTransaction(async (tx) => {
        await tx.execute(`DELETE FROM platform_super_admins WHERE id = ?`, [row.id]);
        const linkedUser = await tx.queryOne<any>(`SELECT id, role FROM users WHERE LOWER(email) = ?`, [row.email.toLowerCase()]);
        if (linkedUser) {
          await tx.execute(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`, [now, linkedUser.id]);
          if (linkedUser.role === 'super_admin') {
            await tx.execute(
              `UPDATE users SET role = 'staff', duty_post_code = 'staff', status = 'suspended', updated_at = ? WHERE id = ?`,
              [now, linkedUser.id]
            );
          }
        }
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'PLATFORM_SUPER_ADMIN_DELETED',
        entityType: 'platform_super_admin',
        entityId: row.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Removed ${row.email} from Platform Super Admin allowlist and revoked active sessions.`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // INSTITUTIONAL AUTH GOVERNANCE, PORTAL INITIALIZATION & SECURITY AUDIT LOGS
  // ============================================================================
  router.get('/admin/institution/governance', async (req, res, next) => {
    try {
      const schoolId = String(req.query.schoolId || req.auth!.schoolId || 'platform');
      const [gov, authPolicy, parentCfg, schools] = await Promise.all([
        getInstitutionalGovernance(schoolId),
        getAuthPolicy(),
        dbQueryOne<any>(`SELECT * FROM parent_portal_configs WHERE school_id = ?`, [schoolId]),
        dbQueryAll<any>(`SELECT id, tenant_code, name, short_name, is_initialized, status FROM schools ORDER BY name ASC`),
      ]);
      res.json({
        governance: gov,
        authPolicy,
        parentPortalConfig: parentCfg,
        schools,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/admin/institution/governance', async (req, res, next) => {
    try {
      const schoolId = String(req.body?.schoolId || req.auth!.schoolId || 'platform');
      const now = new Date().toISOString();
      const b = req.body || {};

      const existingGovRow = await dbQueryOne<{ value_json: string }>(
        `SELECT value_json FROM infrastructure_settings WHERE key = 'institutional_governance'`
      );
      const existingGov = existingGovRow ? safeParseJsonObj<Record<string, any>>(existingGovRow.value_json, {}) : {};
      const mergedTemplates = b.emailTemplates
        ? { ...(existingGov.emailTemplates || {}) }
        : undefined;
      if (mergedTemplates && b.emailTemplates) {
        for (const [k, v] of Object.entries<any>(b.emailTemplates)) {
          if (v && typeof v === 'object') {
            mergedTemplates[k] = {
              en: {
                subject: v.en?.subject ?? v.enSubject ?? mergedTemplates[k]?.en?.subject ?? '',
                body: v.en?.body ?? v.enBody ?? mergedTemplates[k]?.en?.body ?? '',
              },
              fr: {
                subject: v.fr?.subject ?? v.frSubject ?? mergedTemplates[k]?.fr?.subject ?? '',
                body: v.fr?.body ?? v.frBody ?? mergedTemplates[k]?.fr?.body ?? '',
              },
            };
          }
        }
      }
      const nextGov: Record<string, any> = {
        ...existingGov,
        ...(b.isInitialized !== undefined ? { isInitialized: Boolean(b.isInitialized) } : {}),
        ...(b.portalAccessMode !== undefined ? { portalAccessMode: b.portalAccessMode } : {}),
        ...(b.welcomeTitle !== undefined ? { welcomeTitle: String(b.welcomeTitle) } : {}),
        ...(b.welcomeSubtitle !== undefined ? { welcomeSubtitle: String(b.welcomeSubtitle) } : {}),
        ...(b.admissionContactEmail !== undefined ? { admissionContactEmail: String(b.admissionContactEmail) } : {}),
        ...(b.admissionContactPhone !== undefined ? { admissionContactPhone: String(b.admissionContactPhone) } : {}),
        ...(mergedTemplates ? { emailTemplates: mergedTemplates } : {}),
      };

      if (b.isInitialized === true && !nextGov.initializedAt) {
        nextGov.initializedAt = now;
        nextGov.initializedBy = req.auth!.user.email;
      }

      await dbExecute(
        `INSERT INTO infrastructure_settings (key, value_json, updated_by, updated_at)
         VALUES ('institutional_governance', ?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        [JSON.stringify(nextGov), req.auth!.user.email, now]
      );

      if (b.isSchoolInitialized !== undefined || b.isInitialized !== undefined) {
        const schoolInit = b.isSchoolInitialized !== undefined ? Boolean(b.isSchoolInitialized) : Boolean(b.isInitialized);
        await dbExecute(`UPDATE schools SET is_initialized = ?, updated_at = ? WHERE id = ?`, [
          schoolInit ? 1 : 0,
          now,
          schoolId,
        ]);
      }

      if (b.authPolicy && typeof b.authPolicy === 'object') {
        const existingAuthRow = await dbQueryOne<{ value_json: string }>(
          `SELECT value_json FROM infrastructure_settings WHERE key = 'auth_policy'`
        );
        const existingAuth = existingAuthRow ? safeParseJsonObj<Record<string, any>>(existingAuthRow.value_json, {}) : {};
        const mergedAuth = { ...existingAuth, ...b.authPolicy };
        await dbExecute(
          `INSERT INTO infrastructure_settings (key, value_json, updated_by, updated_at)
           VALUES ('auth_policy', ?, ?, ?)
           ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
          [JSON.stringify(mergedAuth), req.auth!.user.email, now]
        );
        if (b.authPolicy.allowSelfRegistration !== undefined || b.authPolicy.requireManualParentApproval !== undefined) {
          await dbExecute(
            `UPDATE parent_portal_configs
             SET allow_self_registration = COALESCE(?, allow_self_registration),
                 require_manual_link_approval = COALESCE(?, require_manual_link_approval),
                 updated_by = ?, updated_at = ?
             WHERE school_id = ?`,
            [
              b.authPolicy.allowSelfRegistration !== undefined ? (b.authPolicy.allowSelfRegistration ? 1 : 0) : null,
              b.authPolicy.requireManualParentApproval !== undefined ? (b.authPolicy.requireManualParentApproval ? 1 : 0) : null,
              req.auth!.user.email,
              now,
              schoolId,
            ]
          );
        }
      }

      await writeAuditLog({
        schoolId,
        action: 'INSTITUTION_GOVERNANCE_UPDATED',
        entityType: 'institutional_governance',
        entityId: schoolId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated institutional governance / auth policy (isInitialized=${nextGov.isInitialized}).`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.json({
        governance: await getInstitutionalGovernance(schoolId),
        authPolicy: await getAuthPolicy(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/institution/initialize', async (req, res, next) => {
    try {
      const schoolId = String(req.body?.schoolId || req.auth!.schoolId || 'platform');
      const enablePortals = Boolean(req.body?.enableStandardPortals);
      const now = new Date().toISOString();

      const existingGovRow = await dbQueryOne<{ value_json: string }>(
        `SELECT value_json FROM infrastructure_settings WHERE key = 'institutional_governance'`
      );
      const existingGov = existingGovRow ? safeParseJsonObj<Record<string, any>>(existingGovRow.value_json, {}) : {};
      const nextGov = {
        ...existingGov,
        isInitialized: true,
        initializedAt: now,
        initializedBy: req.auth!.user.email,
      };

      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO infrastructure_settings (key, value_json, updated_by, updated_at)
           VALUES ('institutional_governance', ?, ?, ?)
           ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
          [JSON.stringify(nextGov), req.auth!.user.email, now]
        );
        await tx.execute(`UPDATE schools SET is_initialized = 1, updated_at = ? WHERE id = ?`, [now, schoolId]);
        if (enablePortals) {
          await tx.execute(`UPDATE duty_posts SET is_portal_enabled = 1, status = 'active', updated_at = ? WHERE school_id = ?`, [now, schoolId]);
        }
      });

      await writeAuditLog({
        schoolId,
        action: 'INSTITUTION_INITIALIZED',
        entityType: 'school',
        entityId: schoolId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Institution ${schoolId} formally initialized for institutional portal access.`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.json({ ok: true, governance: await getInstitutionalGovernance(schoolId) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/security/audit-logs', async (req, res, next) => {
    try {
      const limit = Math.min(200, Math.max(10, Number(req.query.limit || 80)));
      const [auditLogs, loginHistory] = await Promise.all([
        dbQueryAll<any>(`SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT ?`, [limit]),
        dbQueryAll<any>(`SELECT * FROM login_history ORDER BY created_at DESC LIMIT ?`, [limit]),
      ]);
      res.json({ auditLogs, loginHistory });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // CONFIGURABLE PAYMENT METHODS CRUD (MOMO, OM & FUTURE GATEWAYS)
  // ============================================================================
  router.get('/admin/payment-methods', async (_req, res, next) => {
    try {
      const rows = await dbQueryAll(`SELECT * FROM payment_methods ORDER BY display_order ASC, name ASC`);
      res.json({ paymentMethods: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/payment-methods', async (req, res, next) => {
    try {
      const { code, name, providerType, accountName, accountNumber, ussdCode, instructions, currency, displayOrder } = req.body || {};
      if (!code || !name) return res.status(400).json({ error: 'Code and name are required.' });

      const cleanCode = String(code).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
      const existing = await dbQueryOne(`SELECT id FROM payment_methods WHERE LOWER(code) = ?`, [cleanCode]);
      if (existing) return res.status(409).json({ error: 'Payment method code already exists.' });

      const id = `pm_${cleanCode}_${Date.now().toString(36)}`;
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO payment_methods (id, school_id, code, name, provider_type, account_name, account_number, ussd_code, instructions, currency, is_enabled, is_system, display_order, created_at, updated_at)
         VALUES (?, 'global', ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)`,
        [
          id, cleanCode, String(name).trim(), providerType || 'custom_gateway',
          accountName || '', accountNumber || '', ussdCode || '', instructions || '',
          currency || 'XAF', Number(displayOrder) || 10, now, now,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'PAYMENT_METHOD_ADDED',
        entityType: 'payment_method',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Added configurable payment method '${name}' (${cleanCode}).`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.status(201).json({ paymentMethod: await dbQueryOne(`SELECT * FROM payment_methods WHERE id = ?`, [id]) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/payment-methods/:id', async (req, res, next) => {
    try {
      const row = await dbQueryOne<any>(`SELECT * FROM payment_methods WHERE id = ?`, [req.params.id]);
      if (!row) return res.status(404).json({ error: 'Payment method not found.' });

      const { name, providerType, accountName, accountNumber, ussdCode, instructions, currency, isEnabled, displayOrder } = req.body || {};
      const now = new Date().toISOString();

      await dbExecute(
        `UPDATE payment_methods SET name = ?, provider_type = ?, account_name = ?, account_number = ?, ussd_code = ?, instructions = ?, currency = ?, is_enabled = ?, display_order = ?, updated_at = ? WHERE id = ?`,
        [
          name ?? row.name,
          providerType ?? row.provider_type,
          accountName ?? row.account_name,
          accountNumber ?? row.account_number,
          ussdCode ?? row.ussd_code,
          instructions ?? row.instructions,
          currency ?? row.currency,
          isEnabled !== undefined ? (isEnabled ? 1 : 0) : row.is_enabled,
          displayOrder !== undefined ? Number(displayOrder) : row.display_order,
          now,
          row.id,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'PAYMENT_METHOD_UPDATED',
        entityType: 'payment_method',
        entityId: row.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated payment method '${name ?? row.name}' (enabled=${isEnabled ?? row.is_enabled}).`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.json({ paymentMethod: await dbQueryOne(`SELECT * FROM payment_methods WHERE id = ?`, [row.id]) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/admin/payment-methods/:id', async (req, res, next) => {
    try {
      const row = await dbQueryOne<any>(`SELECT * FROM payment_methods WHERE id = ?`, [req.params.id]);
      if (!row) return res.status(404).json({ error: 'Payment method not found.' });
      if (row.is_system) {
        return res.status(400).json({ error: 'Core system payment methods (MoMo, OM) cannot be deleted; toggle isEnabled instead.' });
      }
      await dbExecute(`DELETE FROM payment_methods WHERE id = ?`, [row.id]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // SAAS SUBSCRIPTION PLANS & MANUAL PAYMENT VERIFICATION WORKFLOWS
  // ============================================================================
  router.get('/admin/saas/plans', async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const rows = await dbQueryAll<any>(`SELECT * FROM saas_plans ORDER BY sort_order ASC, monthly_price ASC`);
      res.json({
        plans: rows.map((p) => ({ ...p, features: safeParseFeatures(p.features_json) })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/saas/plans', async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const { code, name, tagline, targetAudience, monthlyPrice, quarterlyPrice, annualPrice, currency, trialDays, annualDurationDays, maxStudents, maxStaff, storageLimitGb, features, isFeatured, isActive } = req.body || {};
      if (!code || !name) return res.status(400).json({ error: 'Plan code and name are required.' });

      const cleanCode = String(code).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
      const id = `plan_${cleanCode}_${Date.now().toString(36)}`;
      const now = new Date().toISOString();
      const monthlyNum = Number(monthlyPrice) || 0;
      const normalizedFeatures = safeParseFeatures(features);
      await dbExecute(
        `INSERT INTO saas_plans (id, code, name, tagline, target_audience, monthly_price, quarterly_price, annual_price, currency, trial_days, annual_duration_days, max_students, max_staff, storage_limit_gb, features_json, is_featured, is_active, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 10, ?, ?)`,
        [
          id, cleanCode, String(name).trim(), tagline || '', targetAudience || 'All campuses',
          monthlyNum, Number(quarterlyPrice) || monthlyNum * 3, Number(annualPrice) || 0, currency || 'XAF',
          trialDays !== undefined ? Math.max(0, Number(trialDays)) : 14,
          annualDurationDays !== undefined ? Math.max(1, Number(annualDurationDays)) : 365,
          Math.max(1, Number(maxStudents) || 350), Math.max(1, Number(maxStaff) || 35), Math.max(1, Number(storageLimitGb) || 15),
          JSON.stringify(normalizedFeatures), isFeatured ? 1 : 0, isActive === false ? 0 : 1, now, now,
        ]
      );
      await writeAuditLog({
        schoolId: req.auth!.schoolId || 'system',
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        action: 'saas.plan.create',
        entityType: 'saas_plan',
        entityId: id,
        details: `Created SaaS plan '${String(name).trim()}' (${cleanCode})`,
        newState: { code: cleanCode, name: String(name).trim(), isActive: isActive !== false },
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));
      const created = await dbQueryOne<any>(`SELECT * FROM saas_plans WHERE id = ?`, [id]);
      res.status(201).json({ plan: created ? { ...created, features: safeParseFeatures(created.features_json) } : null });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/saas/plans/:id', async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const row = await dbQueryOne<any>(`SELECT * FROM saas_plans WHERE id = ?`, [req.params.id]);
      if (!row) return res.status(404).json({ error: 'Plan not found.' });
      const b = req.body || {};
      const now = new Date().toISOString();
      const featuresJson = b.features !== undefined ? JSON.stringify(safeParseFeatures(b.features)) : row.features_json;
      await dbExecute(
        `UPDATE saas_plans SET name = ?, tagline = ?, target_audience = ?, monthly_price = ?, quarterly_price = ?, annual_price = ?, currency = ?, trial_days = ?, annual_duration_days = ?, max_students = ?, max_staff = ?, storage_limit_gb = ?, features_json = ?, is_featured = ?, is_active = ?, updated_at = ? WHERE id = ?`,
        [
          b.name ?? row.name,
          b.tagline ?? row.tagline,
          b.targetAudience ?? row.target_audience,
          b.monthlyPrice !== undefined ? Number(b.monthlyPrice) : row.monthly_price,
          b.quarterlyPrice !== undefined ? Number(b.quarterlyPrice) : row.quarterly_price,
          b.annualPrice !== undefined ? Number(b.annualPrice) : row.annual_price,
          b.currency ?? row.currency,
          b.trialDays !== undefined ? Math.max(0, Number(b.trialDays)) : (row.trial_days ?? 14),
          b.annualDurationDays !== undefined ? Math.max(1, Number(b.annualDurationDays)) : (row.annual_duration_days ?? 365),
          b.maxStudents !== undefined ? Math.max(1, Number(b.maxStudents)) : row.max_students,
          b.maxStaff !== undefined ? Math.max(1, Number(b.maxStaff)) : row.max_staff,
          b.storageLimitGb !== undefined ? Math.max(1, Number(b.storageLimitGb)) : row.storage_limit_gb,
          featuresJson,
          b.isFeatured !== undefined ? (b.isFeatured ? 1 : 0) : row.is_featured,
          b.isActive !== undefined ? (b.isActive ? 1 : 0) : row.is_active,
          now,
          row.id,
        ]
      );
      await writeAuditLog({
        schoolId: req.auth!.schoolId || 'system',
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        action: 'saas.plan.update',
        entityType: 'saas_plan',
        entityId: row.id,
        details: `Updated SaaS plan '${b.name ?? row.name}'`,
        newState: {
          name: b.name ?? row.name,
          isActive: b.isActive !== undefined ? Boolean(b.isActive) : Boolean(row.is_active),
          isFeatured: b.isFeatured !== undefined ? Boolean(b.isFeatured) : Boolean(row.is_featured),
        },
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));
      const updated = await dbQueryOne<any>(`SELECT * FROM saas_plans WHERE id = ?`, [row.id]);
      res.json({ plan: updated ? { ...updated, features: safeParseFeatures(updated.features_json) } : null });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/saas/subscriptions', async (_req, res, next) => {
    try {
      await expireOverdueSubscriptions();
      const rows = await dbQueryAll(
        `SELECT ss.*,
                sch.is_initialized AS school_is_initialized,
                u.id AS principal_user_id,
                u.email AS principal_email,
                u.role AS principal_role,
                u.must_change_password AS principal_must_change_password,
                u.email_verified AS principal_email_verified,
                u.last_login_at AS principal_last_login_at
         FROM saas_subscriptions ss
         LEFT JOIN schools sch ON sch.id = ss.school_id
         LEFT JOIN users u ON LOWER(u.email) = LOWER(ss.contact_email)
         ORDER BY ss.created_at DESC`
      );
      res.json({ subscriptions: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/saas/reminder-config', async (_req, res, next) => {
    try {
      const config = await getSubscriptionReminderConfig();
      res.json({ config });
    } catch (err) {
      next(err);
    }
  });

  router.put('/admin/saas/reminder-config', async (req, res, next) => {
    try {
      const current = await getSubscriptionReminderConfig();
      const b = req.body || {};
      const nextCfg = {
        offsetsDays: Array.isArray(b.offsetsDays)
          ? b.offsetsDays.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n))
          : current.offsetsDays,
        emailEnabled: b.emailEnabled !== undefined ? Boolean(b.emailEnabled) : current.emailEnabled,
        inAppEnabled: b.inAppEnabled !== undefined ? Boolean(b.inAppEnabled) : current.inAppEnabled,
        maxRetryAttempts: b.maxRetryAttempts !== undefined ? Math.max(1, Number(b.maxRetryAttempts)) : current.maxRetryAttempts,
        enSubjectTemplate: b.enSubjectTemplate ?? current.enSubjectTemplate,
        frSubjectTemplate: b.frSubjectTemplate ?? current.frSubjectTemplate,
        enBodyTemplate: b.enBodyTemplate ?? current.enBodyTemplate,
        frBodyTemplate: b.frBodyTemplate ?? current.frBodyTemplate,
      };
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO infrastructure_settings (key, value_json, updated_by, updated_at)
         VALUES ('subscription_reminders', ?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        [JSON.stringify(nextCfg), req.auth!.user.email, now]
      );
      res.json({ config: nextCfg });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/saas/run-expiration-sweep', async (req, res, next) => {
    try {
      const summary = await runSubscriptionExpirationAndReminderSweep({
        schoolId: req.body?.schoolId ? String(req.body.schoolId) : undefined,
        actorEmail: req.auth!.user.email,
      });
      res.json({ ok: true, summary });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/saas/notifications', async (req, res, next) => {
    try {
      const limit = Math.min(200, Math.max(10, Number(req.query.limit || 100)));
      const rows = await dbQueryAll(
        `SELECT sn.*, sch.name as school_name
         FROM subscription_notifications sn
         LEFT JOIN schools sch ON sch.id = sn.school_id
         ORDER BY sn.created_at DESC LIMIT ?`,
        [limit]
      );
      res.json({ notifications: rows });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/saas/subscriptions/:id/verify', async (req, res, next) => {
    try {
      const { decision, notes, customDurationDays, tempPassword, sendEmail } = req.body || {};
      if (!['approve', 'reject', 'suspend', 'expire'].includes(decision)) {
        return res.status(400).json({ error: 'Decision must be approve, reject, suspend, or expire.' });
      }
      const sub = await dbQueryOne<any>(`SELECT * FROM saas_subscriptions WHERE id = ?`, [req.params.id]);
      if (!sub) return res.status(404).json({ error: 'Subscription request not found.' });

      const cleanTempPassword = decision === 'approve' ? String(tempPassword || '') : '';
      if (cleanTempPassword) {
        const policy = await getAuthPolicy();
        const strengthErr = validatePasswordStrength(cleanTempPassword, {
          minLength: policy.minPasswordLength,
          requireMixedCaseAndDigit: policy.requireMixedCaseAndDigit,
          requireSpecialChar: policy.requireSpecialChar,
        });
        if (strengthErr) {
          return res.status(400).json({ error: strengthErr });
        }
      }

      const plan = await dbQueryOne<any>(`SELECT trial_days, annual_duration_days FROM saas_plans WHERE id = ?`, [sub.plan_id]);
      const now = new Date().toISOString();
      const targetStatus =
        decision === 'approve'
          ? 'active'
          : decision === 'suspend'
          ? 'suspended'
          : decision === 'expire'
          ? 'expired'
          : 'rejected';
      const durationDays =
        customDurationDays
          ? Math.max(1, Number(customDurationDays))
          : sub.custom_duration_days
          ? Number(sub.custom_duration_days)
          : sub.billing_cycle === 'annual'
          ? Math.max(1, Number(plan?.annual_duration_days || 365))
          : sub.billing_cycle === 'quarterly'
          ? 90
          : sub.billing_cycle === 'trial'
          ? Number(plan?.trial_days || 14)
          : 30;
      const expiresAt =
        decision === 'approve'
          ? new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString()
          : decision === 'expire'
          ? new Date(Date.now() - 60_000).toISOString()
          : sub.expires_at;
      const invoiceNumber =
        sub.invoice_number || `KRR-INV-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
      const receiptNumber =
        decision === 'approve'
          ? sub.receipt_number || `KRR-SUB-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`
          : sub.receipt_number || '';
      const verificationCode =
        decision === 'approve'
          ? sub.verification_code || `KRR-VRF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
          : sub.verification_code || '';

      let provisionedSchoolId = sub.school_id;
      let rawActivationToken: string | null = null;
      const expiresActivationAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
      let newlyCreatedSchool = false;

      await runInTransaction(async (tx) => {
        if (decision === 'approve' && !provisionedSchoolId) {
          newlyCreatedSchool = true;
          provisionedSchoolId = `sch_${Date.now().toString(36)}`;
          const tenantCode = `${sub.school_name.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'KRR'}-${Math.floor(100 + Math.random() * 899)}`;
          const schoolObj = {
            id: provisionedSchoolId,
            schoolId: provisionedSchoolId,
            tenantCode,
            name: sub.school_name,
            shortName: sub.school_name.split(' ').slice(0, 2).join(' '),
            motto: 'Powered by KRR Global School Management Platform',
            email: sub.contact_email,
            phone: sub.contact_phone,
            website: 'https://krrglobal.online',
            country: 'CM',
            defaultCurrency: 'XAF',
            currencyDisplayFormat: 'FCFA',
            defaultLanguage: 'en',
            reportCardLanguageMode: 'bilingual',
            status: 'active',
            createdAt: now,
            updatedAt: now,
          };
          await tx.execute(
            `INSERT INTO schools (id, tenant_code, name, short_name, motto, email, phone, website, country, default_language, allowed_languages_json, report_card_language_mode, default_currency, currency_display_format, allowed_currencies_json, multi_currency_enabled, decimal_precision, locale, is_initialized, status, payload_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'https://krrglobal.online', 'CM', 'en', '["en","fr"]', 'bilingual', 'XAF', 'FCFA', '["XAF"]', 0, 0, 'fr-CM', 1, 'active', ?, ?, ?)`,
            [
              provisionedSchoolId, tenantCode, schoolObj.name, schoolObj.shortName, schoolObj.motto,
              sub.contact_email, sub.contact_phone, JSON.stringify(schoolObj), now, now,
            ]
          );
          await tx.execute(
            `INSERT INTO school_configs (school_id, version, modules_json, complete_config_json, updated_at)
             VALUES (?, 1, ?, ?, ?)`,
            [
              provisionedSchoolId,
              JSON.stringify({ authentication: true, school: true, users: true, students: true, finance: true, results: true, settings: true, audit: true }),
              JSON.stringify({ schoolId: provisionedSchoolId, version: 1 }),
              now,
            ]
          );

          const existingContactUser = await tx.queryOne<any>(`SELECT id, role, school_id FROM users WHERE LOWER(email) = ?`, [
            sub.contact_email.toLowerCase(),
          ]);
          if (!existingContactUser) {
            const adminUserId = `usr_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
            const initialSecret = cleanTempPassword || crypto.randomBytes(24).toString('base64url');
            if (!cleanTempPassword) {
              rawActivationToken = generateOpaqueToken(24);
            }
            await tx.execute(
              `INSERT INTO users (id, school_id, email, username, display_name, password_hash, role, duty_post_code, status, must_change_password, email_verified, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, 'principal', 'principal', 'active', 1, ?, ?, ?)`,
              [
                adminUserId,
                provisionedSchoolId,
                sub.contact_email.toLowerCase(),
                sub.contact_email.split('@')[0],
                `${sub.payer_name || sub.school_name} Admin`,
                hashPassword(initialSecret),
                cleanTempPassword ? 1 : 0,
                now,
                now,
              ]
            );
            if (rawActivationToken) {
              await tx.execute(
                `INSERT INTO password_reset_tokens (id, user_id, school_id, token_hash, expires_at, requested_by, purpose, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, 'account_activation', ?)`,
                [`act_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, adminUserId, provisionedSchoolId, hashToken(rawActivationToken), expiresActivationAt, req.auth!.user.email, now]
              );
            }
          }
        }

        if (decision === 'approve' && cleanTempPassword && !newlyCreatedSchool && provisionedSchoolId) {
          const existingContact = await tx.queryOne<any>(
            `SELECT id, email, role, school_id FROM users WHERE LOWER(email) = ?`,
            [sub.contact_email.toLowerCase()]
          );
          if (existingContact) {
            const isAllowlistedSA = await tx.queryOne(
              `SELECT id FROM platform_super_admins WHERE LOWER(email) = LOWER(?) AND status = 'active'`,
              [existingContact.email]
            );
            if (existingContact.role !== 'super_admin' && !isAllowlistedSA && existingContact.school_id === provisionedSchoolId) {
              await tx.execute(
                `UPDATE users SET password_hash = ?, must_change_password = 1, email_verified = 1, status = 'active', failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
                [hashPassword(cleanTempPassword), now, existingContact.id]
              );
              await tx.execute(
                `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`,
                [now, existingContact.id]
              );
              await tx.execute(
                `UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL`,
                [now, existingContact.id]
              );
            }
          }
        }

        await tx.execute(
          `UPDATE saas_subscriptions SET school_id = ?, invoice_number = ?, receipt_number = ?, verification_code = ?, status = ?, verified_by = ?, verified_at = ?, starts_at = ?, expires_at = ?, proof_notes = ?, updated_at = ? WHERE id = ?`,
          [
            provisionedSchoolId,
            invoiceNumber,
            receiptNumber,
            verificationCode,
            targetStatus,
            req.auth!.user.email,
            now,
            decision === 'approve' ? now : sub.starts_at,
            expiresAt,
            notes ? `${sub.proof_notes ? sub.proof_notes + ' | ' : ''}[${req.auth!.user.email}]: ${notes}` : sub.proof_notes,
            now,
            sub.id,
          ]
        );

        if (provisionedSchoolId) {
          if (decision === 'approve') {
            await tx.execute(`UPDATE schools SET status = 'active', is_initialized = 1, updated_at = ? WHERE id = ?`, [now, provisionedSchoolId]);
          } else if (decision === 'suspend') {
            await tx.execute(`UPDATE schools SET status = 'suspended', updated_at = ? WHERE id = ?`, [now, provisionedSchoolId]);
          }
        }
      });

      if (newlyCreatedSchool && provisionedSchoolId) {
        await provisionNewSchoolDefaults(provisionedSchoolId, now).catch(() => {});
      }

      let emailDelivered = false;
      if (rawActivationToken) {
        const baseDomain = await getPrimaryDomain();
        const activationUrl = `${baseDomain}/activate?token=${encodeURIComponent(rawActivationToken)}`;
        const mailRes = await sendTransactionalEmail({
          to: sub.contact_email.toLowerCase(),
          subject: `Activate ${sub.school_name} on KRR Global`,
          text: `Congratulations! Your institutional subscription (${sub.plan_name}) for ${sub.school_name} is active.\n\nSet your Principal administrator password using this single-use link (valid 48 hours):\n${activationUrl}`,
        }).catch(() => ({ delivered: false }));
        emailDelivered = Boolean((mailRes as any)?.delivered);
      } else if (decision === 'approve' && cleanTempPassword && Boolean(sendEmail)) {
        const baseDomain = await getPrimaryDomain();
        const mailRes = await sendTransactionalEmail({
          to: sub.contact_email.toLowerCase(),
          subject: `Your Temporary Login Password for ${sub.school_name} on KRR Global`,
          text: `Congratulations! Your subscription (${sub.plan_name}) for ${sub.school_name} is active.\n\nSign in at: ${baseDomain}/login\nEmail: ${sub.contact_email.toLowerCase()}\nTemporary Password: ${cleanTempPassword}\n\nYou will be asked to choose a new personal password immediately after signing in.`,
        }).catch(() => ({ delivered: false }));
        emailDelivered = Boolean((mailRes as any)?.delivered);
      }

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: `SAAS_SUBSCRIPTION_${targetStatus.toUpperCase()}`,
        entityType: 'saas_subscription',
        entityId: sub.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `${targetStatus.toUpperCase()} SaaS subscription ${sub.id} for '${sub.school_name}' (${sub.plan_name}, ref=${sub.transaction_ref}${cleanTempPassword ? ', tempPasswordSet=true' : ''}).`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.json({
        subscription: await dbQueryOne(`SELECT * FROM saas_subscriptions WHERE id = ?`, [sub.id]),
        provisionedSchoolId,
        activationSent: Boolean(rawActivationToken),
        tempPasswordSet: Boolean(cleanTempPassword),
        emailDelivered,
      });
    } catch (err) {
      next(err);
    }
  });

  // Set or reset a temporary login password for a school subscription's Principal/Admin account.
  // The user is forced to replace it with their own password immediately upon next login.
  router.post('/admin/saas/subscriptions/:id/set-temp-password', async (req, res, next) => {
    try {
      const { tempPassword, sendEmail } = req.body || {};
      const cleanTempPassword = String(tempPassword || '');
      const policy = await getAuthPolicy();
      const strengthErr = validatePasswordStrength(cleanTempPassword, {
        minLength: policy.minPasswordLength,
        requireMixedCaseAndDigit: policy.requireMixedCaseAndDigit,
        requireSpecialChar: policy.requireSpecialChar,
      });
      if (strengthErr) {
        return res.status(400).json({ error: strengthErr });
      }

      const sub = await dbQueryOne<any>(`SELECT * FROM saas_subscriptions WHERE id = ?`, [req.params.id]);
      if (!sub) return res.status(404).json({ error: 'Subscription not found.' });
      if (sub.status === 'rejected') {
        return res.status(400).json({ error: 'Cannot issue a login password for a rejected subscription.' });
      }

      const contactEmail = String(sub.contact_email || '').trim().toLowerCase();
      if (!contactEmail || !contactEmail.includes('@')) {
        return res.status(400).json({ error: 'Subscription does not have a valid contact email.' });
      }

      // Guard: never allow modifying a Platform Super Admin password via a tenant subscription route
      const allowlistedSA = await dbQueryOne(
        `SELECT id FROM platform_super_admins WHERE LOWER(email) = LOWER(?) AND status = 'active'`,
        [contactEmail]
      );
      if (allowlistedSA) {
        return res.status(403).json({
          error: 'This email belongs to a Platform Super Admin and cannot be reset from the subscriptions table.',
        });
      }

      const existingUser = await dbQueryOne<any>(`SELECT * FROM users WHERE LOWER(email) = ?`, [contactEmail]);
      if (existingUser) {
        if (existingUser.role === 'super_admin' || existingUser.duty_post_code === 'super_admin') {
          return res.status(403).json({
            error: 'Cannot reset a Super Admin account password from the subscriptions table.',
          });
        }
        if (sub.school_id && existingUser.school_id && existingUser.school_id !== sub.school_id) {
          return res.status(409).json({
            error: 'This email is already linked to a different school tenant.',
          });
        }
      }

      const now = new Date().toISOString();
      const targetSchoolId = sub.school_id || existingUser?.school_id || null;
      if (!targetSchoolId) {
        return res.status(400).json({
          error: 'No school tenant is linked to this subscription yet. Please approve & provision it first.',
        });
      }

      const newPasswordHash = hashPassword(cleanTempPassword);
      let targetUserId = existingUser?.id || '';

      await runInTransaction(async (tx) => {
        if (existingUser) {
          await tx.execute(
            `UPDATE users
             SET password_hash = ?, must_change_password = 1, email_verified = 1, status = 'active',
                 failed_attempts = 0, locked_until = NULL, updated_at = ?
             WHERE id = ?`,
            [newPasswordHash, now, existingUser.id]
          );
          await tx.execute(
            `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`,
            [now, existingUser.id]
          );
          await tx.execute(
            `UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL`,
            [now, existingUser.id]
          );
        } else {
          targetUserId = `usr_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
          await tx.execute(
            `INSERT INTO users (id, school_id, email, username, display_name, password_hash, role, duty_post_code, status, must_change_password, email_verified, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'principal', 'principal', 'active', 1, 1, ?, ?)`,
            [
              targetUserId,
              targetSchoolId,
              contactEmail,
              contactEmail.split('@')[0],
              `${sub.payer_name || sub.school_name} Admin`,
              newPasswordHash,
              now,
              now,
            ]
          );
        }
        // Ensure active school tenant is marked initialized so login works immediately
        if (sub.status === 'active') {
          await tx.execute(
            `UPDATE schools SET status = 'active', is_initialized = 1, updated_at = ? WHERE id = ?`,
            [now, targetSchoolId]
          );
        } else {
          await tx.execute(
            `UPDATE schools SET is_initialized = 1, updated_at = ? WHERE id = ?`,
            [now, targetSchoolId]
          );
        }
      });

      let emailDelivered = false;
      let emailReason = '';
      if (Boolean(sendEmail)) {
        const baseDomain = await getPrimaryDomain();
        const mailRes = await sendTransactionalEmail({
          to: contactEmail,
          subject: `Temporary Login Password for ${sub.school_name} on KRR Global`,
          text: `Hello ${sub.payer_name || sub.school_name},\n\nA Super Administrator has set a temporary login password for your school portal account.\n\nSign in at: ${baseDomain}/login\nEmail: ${contactEmail}\nTemporary Password: ${cleanTempPassword}\n\nYou will be required to enter your own new password right after signing in. Previous sessions have been signed out.`,
        }).catch((e: any) => ({ delivered: false, reason: e?.message || 'email_dispatch_error' }));
        emailDelivered = Boolean((mailRes as any)?.delivered);
        emailReason = String((mailRes as any)?.reason || '');
      }

      await writeAuditLog({
        schoolId: targetSchoolId,
        action: 'SAAS_TENANT_TEMP_PASSWORD_SET',
        entityType: 'user',
        entityId: targetUserId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Issued temporary Principal login password for '${sub.school_name}' (${contactEmail}, subscription=${sub.id}). must_change_password=1 enforced; prior sessions revoked. emailDelivered=${emailDelivered}.`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.json({
        ok: true,
        schoolId: targetSchoolId,
        schoolName: sub.school_name,
        userEmail: contactEmail,
        mustChangePassword: true,
        emailDelivered,
        emailReason,
      });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // PUBLIC WEBSITE CMS, SEO, ADSENSE & CONTACT INQUIRIES
  // ============================================================================
  const parseFooterLinks = (raw: any): Array<{ label: string; url: string }> => {
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw || '[]') : Array.isArray(raw) ? raw : [];
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((item: any) => ({
          label: String(item?.label || '').trim(),
          url: String(item?.url || '').trim(),
        }))
        .filter((item) => item.label && /^(https?:\/\/|\/)/i.test(item.url))
        .slice(0, 12);
    } catch {
      return [];
    }
  };

  const mapPublicSiteRow = (row: any) =>
    row
      ? {
          brandName: row.brand_name,
          tagline: row.tagline,
          domain: row.domain,
          websiteUrl: row.website_url || row.domain || '',
          footerText: row.footer_text || '',
          loginFooterText: row.login_footer_text || '',
          footerLinks: parseFooterLinks(row.footer_links_json),
          supportEmail: row.support_email,
          supportPhone: row.support_phone,
          headquartersAddress: row.headquarters_address,
          seoTitle: row.seo_title,
          seoDescription: row.seo_description,
          seoKeywords: row.seo_keywords,
          adsenseEnabled: Boolean(row.adsense_enabled),
          adsensePublisherId: row.adsense_publisher_id || '',
          adsTxtContent: row.ads_txt_content || '',
          heroTitle: row.hero_title,
          heroSubtitle: row.hero_subtitle,
          heroCtaLabel: row.hero_cta_label,
          pwaAppName: row.pwa_app_name || row.brand_name || 'KRR Global',
          pwaShortName: row.pwa_short_name || 'KRR Global',
          pwaDescription: row.pwa_description || row.seo_description || '',
          pwaThemeColor: row.pwa_theme_color || '#0f172a',
          pwaBackgroundColor: row.pwa_background_color || '#0f172a',
          pwaInstallBannerEnabled: row.pwa_install_banner_enabled !== 0,
          pwaDownloadTagline: row.pwa_download_tagline || 'Install KRR Global on Android, iPhone, iPad, Windows, Mac, or Chromebook for fast one-tap access.',
          updatedAt: row.updated_at,
        }
      : null;

  const normalizeAdsenseId = (raw: string): { caPub: string; pub: string; valid: boolean } => {
    const cleaned = String(raw || '').trim().replace(/\s+/g, '');
    if (!cleaned) return { caPub: '', pub: '', valid: true };
    const match = cleaned.match(/^(?:ca-)?pub-(\d{10,20})$/i);
    if (!match) return { caPub: cleaned, pub: cleaned.replace(/^ca-/i, ''), valid: false };
    return { caPub: `ca-pub-${match[1]}`, pub: `pub-${match[1]}`, valid: true };
  };

  router.get('/admin/cms/site', async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const existing = await dbQueryOne<any>(`SELECT * FROM public_site_config WHERE id = 'default'`);
      res.json({ siteConfig: mapPublicSiteRow(existing) });
    } catch (err) {
      next(err);
    }
  });

  // Upload public CMS media (article covers, site banners, brand graphics) exclusively to Cloudinary / Supabase
  router.post('/admin/cms/media/upload', async (req, res, next) => {
    try {
      const { originalName, mimeType, base64Content, entityType } = req.body || {};
      if (!originalName || !mimeType || !base64Content) {
        return res.status(400).json({ error: 'originalName, mimeType, and base64Content are required.' });
      }
      if (!String(mimeType).startsWith('image/')) {
        return res.status(400).json({ error: 'Only image files (PNG, JPEG, WEBP) are allowed for public CMS media.' });
      }
      const stored = await storeFileUnified({
        schoolId: req.auth!.schoolId,
        originalName: String(originalName),
        mimeType: String(mimeType),
        base64Content: String(base64Content),
        bucket: 'school-media',
        entityType: String(entityType || 'cms_media'),
        accessLevel: 'public',
        ownerUserId: req.auth!.user.id,
        maxBytes: 10 * 1024 * 1024,
      });
      if (!stored.publicUrl) {
        return res.status(502).json({
          error: 'Cloud media provider did not return a public HTTPS URL. Check Cloudinary or Supabase school-media bucket permissions.',
          code: 'CLOUD_PUBLIC_URL_MISSING',
        });
      }
      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'CMS_MEDIA_UPLOADED',
        entityType: 'file',
        entityId: stored.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Uploaded CMS media '${stored.originalFilename}' via live ${stored.storageProvider} (${stored.storageBucket}).`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));
      res.status(201).json({ file: stored, url: stored.publicUrl });
    } catch (err: any) {
      return res.status(err?.status || 400).json({
        error: err?.message || 'CMS media upload failed.',
        ...(err?.code ? { code: err.code } : {}),
      });
    }
  });

  router.put('/admin/cms/site', async (req, res, next) => {
    try {
      const b = req.body || {};
      const existingRow = await dbQueryOne<any>(`SELECT * FROM public_site_config WHERE id = 'default'`);
      const existing = existingRow || {
        brand_name: 'KRR Global',
        tagline: 'Unified Multi-School Management Platform',
        domain: 'https://krrglobal.online',
        website_url: 'https://krrglobal.online',
        support_email: '',
        support_phone: '',
        headquarters_address: '',
        seo_title: 'KRR Global — School Management Platform',
        seo_description: 'Unified multi-school academic, finance, attendance, and institutional governance platform.',
        seo_keywords: '',
        adsense_enabled: 0,
        adsense_publisher_id: '',
        ads_txt_content: '',
        hero_title: 'Transform Every Campus with KRR Global',
        hero_subtitle: 'One connected platform for academics, bursary, attendance, and governance.',
        hero_cta_label: 'Onboard a School',
        footer_text: '',
        login_footer_text: '',
        footer_links_json: '[]',
        pwa_app_name: 'KRR Global',
        pwa_short_name: 'KRR Global',
        pwa_description: 'Unified multi-school academic administration, bursary ledger, QR report card verification, and institutional governance platform.',
        pwa_theme_color: '#0f172a',
        pwa_background_color: '#0f172a',
        pwa_install_banner_enabled: 1,
        pwa_download_tagline: 'Install KRR Global on Android, iPhone, iPad, Windows, Mac, or Chromebook for fast one-tap access.',
      };

      const emailToSave = b.supportEmail !== undefined ? String(b.supportEmail).trim() : existing.support_email;
      if (emailToSave && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailToSave)) {
        return res.status(400).json({ error: 'Please enter a valid support email address.' });
      }

      const rawPub = b.adsensePublisherId !== undefined ? String(b.adsensePublisherId).trim() : existing.adsense_publisher_id || '';
      const norm = normalizeAdsenseId(rawPub);
      if (rawPub && !norm.valid) {
        return res.status(400).json({
          error: 'AdSense Publisher ID must follow the format ca-pub-XXXXXXXXXXXXXXXX (10 to 20 digits).',
        });
      }

      const nextEnabled = b.adsenseEnabled !== undefined ? Boolean(b.adsenseEnabled) : Boolean(existing.adsense_enabled);
      if (nextEnabled && !norm.caPub) {
        return res.status(400).json({
          error: 'Enter your Google AdSense Publisher ID (ca-pub-...) before enabling AdSense placements.',
        });
      }

      // Auto-normalize ads.txt line so it ALWAYS uses pub-... (without ca- prefix) as required by Google
      let nextAdsTxt = b.adsTxtContent !== undefined ? String(b.adsTxtContent) : existing.ads_txt_content || '';
      if (nextAdsTxt.includes('google.com,')) {
        nextAdsTxt = nextAdsTxt.replace(/google\.com,\s*ca-(pub-\d+)/gi, 'google.com, $1');
      }
      if (
        norm.pub &&
        (!nextAdsTxt.trim() ||
          nextAdsTxt.startsWith('# Configure') ||
          !nextAdsTxt.includes(norm.pub))
      ) {
        nextAdsTxt = `google.com, ${norm.pub}, DIRECT, f08c47fec0942fa0\n`;
      }

      let domainVal = existing.domain;
      if (b.domain !== undefined && String(b.domain).trim()) {
        const normDomain = normalizeOriginUrl(String(b.domain));
        if (!normDomain) {
          return res.status(400).json({ error: 'Canonical Public Domain must be a valid URL (e.g. https://krrglobal.online).' });
        }
        domainVal = normDomain;
      }
      let websiteUrlVal = existing.website_url || '';
      if (b.websiteUrl !== undefined) {
        const rawWeb = String(b.websiteUrl || '').trim();
        if (!rawWeb) {
          websiteUrlVal = '';
        } else {
          try {
            const parsedUrl = new URL(rawWeb);
            if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
              return res.status(400).json({ error: 'Website URL must start with http:// or https://.' });
            }
            websiteUrlVal = rawWeb.replace(/\/+$/, '');
          } catch {
            return res.status(400).json({ error: 'Website URL must be a valid URL (e.g. https://krrglobal.online).' });
          }
        }
      }

      const nextFooterText = b.footerText !== undefined ? String(b.footerText).trim() : existing.footer_text || '';
      const nextLoginFooterText =
        b.loginFooterText !== undefined ? String(b.loginFooterText).trim() : existing.login_footer_text || '';
      const nextFooterLinks =
        b.footerLinks !== undefined ? parseFooterLinks(b.footerLinks) : parseFooterLinks(existing.footer_links_json);

      const sanitizeHexColor = (val: unknown, fallback: string) => {
        const clean = String(val || '').trim();
        return /^#[0-9a-f]{6}$/i.test(clean) ? clean : fallback;
      };
      const nextPwaAppName =
        b.pwaAppName !== undefined ? String(b.pwaAppName).trim().slice(0, 60) || 'KRR Global' : existing.pwa_app_name || 'KRR Global';
      const nextPwaShortName =
        b.pwaShortName !== undefined ? String(b.pwaShortName).trim().slice(0, 12) || 'KRR Global' : existing.pwa_short_name || 'KRR Global';
      const nextPwaDescription =
        b.pwaDescription !== undefined ? String(b.pwaDescription).trim().slice(0, 300) : existing.pwa_description || '';
      const nextPwaThemeColor = sanitizeHexColor(b.pwaThemeColor, existing.pwa_theme_color || '#0f172a');
      const nextPwaBackgroundColor = sanitizeHexColor(b.pwaBackgroundColor, existing.pwa_background_color || '#0f172a');
      const nextPwaInstallBannerEnabled =
        b.pwaInstallBannerEnabled !== undefined
          ? Boolean(b.pwaInstallBannerEnabled)
          : existing.pwa_install_banner_enabled !== 0;
      const nextPwaDownloadTagline =
        b.pwaDownloadTagline !== undefined ? String(b.pwaDownloadTagline).trim().slice(0, 200) : existing.pwa_download_tagline || '';

      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO public_site_config (
          id, brand_name, tagline, domain, website_url, support_email, support_phone,
          headquarters_address, seo_title, seo_description, seo_keywords,
          adsense_enabled, adsense_publisher_id, ads_txt_content,
          hero_title, hero_subtitle, hero_cta_label,
          footer_text, login_footer_text, footer_links_json,
          pwa_app_name, pwa_short_name, pwa_description, pwa_theme_color, pwa_background_color,
          pwa_install_banner_enabled, pwa_download_tagline, updated_at
        ) VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET
          brand_name = excluded.brand_name, tagline = excluded.tagline, domain = excluded.domain, website_url = excluded.website_url,
          support_email = excluded.support_email, support_phone = excluded.support_phone, headquarters_address = excluded.headquarters_address,
          seo_title = excluded.seo_title, seo_description = excluded.seo_description, seo_keywords = excluded.seo_keywords,
          adsense_enabled = excluded.adsense_enabled, adsense_publisher_id = excluded.adsense_publisher_id, ads_txt_content = excluded.ads_txt_content,
          hero_title = excluded.hero_title, hero_subtitle = excluded.hero_subtitle, hero_cta_label = excluded.hero_cta_label,
          footer_text = excluded.footer_text, login_footer_text = excluded.login_footer_text, footer_links_json = excluded.footer_links_json,
          pwa_app_name = excluded.pwa_app_name, pwa_short_name = excluded.pwa_short_name, pwa_description = excluded.pwa_description,
          pwa_theme_color = excluded.pwa_theme_color, pwa_background_color = excluded.pwa_background_color,
          pwa_install_banner_enabled = excluded.pwa_install_banner_enabled, pwa_download_tagline = excluded.pwa_download_tagline,
          updated_at = excluded.updated_at`,
        [
          b.brandName !== undefined ? String(b.brandName).trim() : existing.brand_name,
          b.tagline !== undefined ? String(b.tagline).trim() : existing.tagline,
          domainVal || existing.domain,
          websiteUrlVal,
          emailToSave,
          b.supportPhone !== undefined ? String(b.supportPhone).trim() : existing.support_phone,
          b.headquartersAddress !== undefined ? String(b.headquartersAddress).trim() : existing.headquarters_address,
          b.seoTitle !== undefined ? String(b.seoTitle).trim() : existing.seo_title,
          b.seoDescription !== undefined ? String(b.seoDescription).trim() : existing.seo_description,
          b.seoKeywords !== undefined ? String(b.seoKeywords).trim() : existing.seo_keywords,
          nextEnabled ? 1 : 0,
          norm.caPub,
          nextAdsTxt,
          b.heroTitle !== undefined ? String(b.heroTitle).trim() : existing.hero_title,
          b.heroSubtitle !== undefined ? String(b.heroSubtitle).trim() : existing.hero_subtitle,
          b.heroCtaLabel !== undefined ? String(b.heroCtaLabel).trim() : existing.hero_cta_label,
          nextFooterText,
          nextLoginFooterText,
          JSON.stringify(nextFooterLinks),
          nextPwaAppName,
          nextPwaShortName,
          nextPwaDescription,
          nextPwaThemeColor,
          nextPwaBackgroundColor,
          nextPwaInstallBannerEnabled ? 1 : 0,
          nextPwaDownloadTagline,
          now,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'PUBLIC_CMS_CONFIG_UPDATED',
        entityType: 'public_site_config',
        entityId: 'default',
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated KRR Global public site SEO/AdSense/Contact configuration (adsenseEnabled=${nextEnabled}, publisher=${norm.caPub || 'none'}).`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      if (domainVal) {
        await syncPrimaryDomainAcrossSettings(domainVal, req.auth!.user.email);
      } else {
        invalidateDomainConfigCache();
      }

      const updated = await dbQueryOne<any>(`SELECT * FROM public_site_config WHERE id = 'default'`);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.json({ ok: true, siteConfig: mapPublicSiteRow(updated) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/cms/pages', async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.json({ pages: await dbQueryAll(`SELECT * FROM public_pages ORDER BY category ASC, slug ASC`) });
    } catch (err) {
      next(err);
    }
  });

  router.put('/admin/cms/pages/:slug', async (req, res, next) => {
    try {
      const slug = String(req.params.slug).trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
      const { title, metaDescription, category, bodyMarkdown, isPublished } = req.body || {};
      if (!title || !bodyMarkdown) return res.status(400).json({ error: 'Title and body content are required.' });
      const now = new Date().toISOString();
      const publishedFlag = isPublished !== false ? 1 : 0;

      await dbExecute(
        `INSERT INTO public_pages (slug, title, meta_description, category, body_markdown, is_published, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (slug) DO UPDATE SET
           title = excluded.title, meta_description = excluded.meta_description, category = excluded.category,
           body_markdown = excluded.body_markdown, is_published = excluded.is_published,
           updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        [
          slug, String(title).trim(), String(metaDescription || title).trim(), String(category || 'editorial').trim(),
          String(bodyMarkdown), publishedFlag, req.auth!.user.email, now,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: publishedFlag ? 'CMS_PAGE_PUBLISHED' : 'CMS_PAGE_SAVED_DRAFT',
        entityType: 'public_page',
        entityId: slug,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Saved public page '/${slug}' (published=${Boolean(publishedFlag)}).`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.json({ page: await dbQueryOne(`SELECT * FROM public_pages WHERE slug = ?`, [slug]) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/cms/articles', async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.json({ articles: await dbQueryAll(`SELECT * FROM public_articles ORDER BY published_at DESC`) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/cms/articles', async (req, res, next) => {
    try {
      const { slug, title, category, summary, contentBody, authorName, readMinutes, coverImageUrl, isPublished } = req.body || {};
      if (!title || !summary || !contentBody) {
        return res.status(400).json({ error: 'Title, summary, and article content are required.' });
      }
      const cleanSlug = String(slug || title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 80);
      const id = `art_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const publishedFlag = isPublished !== false ? 1 : 0;

      await dbExecute(
        `INSERT INTO public_articles (id, slug, title, category, summary, content_body, author_name, read_minutes, cover_image_url, is_published, published_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, cleanSlug, String(title).trim(), String(category || 'Education Governance').trim(), String(summary).trim(), String(contentBody),
          String(authorName || req.auth!.user.displayName).trim(), Number(readMinutes) || 5,
          coverImageUrl ? String(coverImageUrl).trim() : '/assets/images/krr_classroom_analytics_1797348961372.jpg',
          publishedFlag, now, now,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: publishedFlag ? 'CMS_ARTICLE_PUBLISHED' : 'CMS_ARTICLE_SAVED_DRAFT',
        entityType: 'public_article',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created article '${cleanSlug}' (published=${Boolean(publishedFlag)}).`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.status(201).json({ article: await dbQueryOne(`SELECT * FROM public_articles WHERE id = ?`, [id]) });
    } catch (err) {
      next(err);
    }
  });

  router.put('/admin/cms/articles/:id', async (req, res, next) => {
    try {
      const row = await dbQueryOne<any>(`SELECT * FROM public_articles WHERE id = ?`, [req.params.id]);
      if (!row) return res.status(404).json({ error: 'Article not found.' });
      const b = req.body || {};
      const nextPublished = b.isPublished !== undefined ? (b.isPublished ? 1 : 0) : Number(row.is_published);
      const now = new Date().toISOString();
      const nextPublishedAt =
        nextPublished === 1 && (Number(row.is_published) === 0 || b.republish === true) ? now : row.published_at;
      const nextSlug = b.slug
        ? String(b.slug)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 80)
        : row.slug;

      await dbExecute(
        `UPDATE public_articles SET slug = ?, title = ?, category = ?, summary = ?, content_body = ?, author_name = ?, read_minutes = ?, cover_image_url = ?, is_published = ?, published_at = ?, updated_at = ? WHERE id = ?`,
        [
          nextSlug || row.slug,
          b.title !== undefined ? String(b.title).trim() : row.title,
          b.category !== undefined ? String(b.category).trim() : row.category,
          b.summary !== undefined ? String(b.summary).trim() : row.summary,
          b.contentBody !== undefined ? String(b.contentBody) : row.content_body,
          b.authorName !== undefined ? String(b.authorName).trim() : row.author_name,
          b.readMinutes !== undefined ? Number(b.readMinutes) : row.read_minutes,
          b.coverImageUrl !== undefined ? String(b.coverImageUrl).trim() : row.cover_image_url,
          nextPublished,
          nextPublishedAt,
          now,
          row.id,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: nextPublished === 1 ? 'CMS_ARTICLE_REPUBLISHED' : 'CMS_ARTICLE_UNPUBLISHED',
        entityType: 'public_article',
        entityId: row.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated article '${nextSlug || row.slug}' (published=${Boolean(nextPublished)}, republish=${Boolean(b.republish)}).`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.json({ article: await dbQueryOne(`SELECT * FROM public_articles WHERE id = ?`, [row.id]) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/admin/cms/articles/:id', async (req, res, next) => {
    try {
      const existing = await dbQueryOne<any>(`SELECT id, slug, title FROM public_articles WHERE id = ?`, [req.params.id]);
      await dbExecute(`DELETE FROM public_articles WHERE id = ?`, [req.params.id]);
      if (existing) {
        await writeAuditLog({
          schoolId: req.auth!.schoolId,
          action: 'CMS_ARTICLE_DELETED',
          entityType: 'public_article',
          entityId: existing.id,
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          actorName: req.auth!.user.displayName,
          actorRole: req.auth!.user.role,
          details: `Deleted public article '${existing.slug}' (${existing.title}).`,
        }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/cms/inquiries', async (_req, res, next) => {
    try {
      res.json({ inquiries: await dbQueryAll(`SELECT * FROM contact_inquiries ORDER BY created_at DESC LIMIT 100`) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/cms/inquiries/:id', async (req, res, next) => {
    try {
      const { status } = req.body || {};
      if (!['new', 'reviewed', 'resolved'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status.' });
      }
      await dbExecute(`UPDATE contact_inquiries SET status = ? WHERE id = ?`, [status, req.params.id]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // GLOBAL CURRENCY, EXCHANGE RATE & MULTI-TENANT LANGUAGE GOVERNANCE
  // ============================================================================
  router.get('/admin/governance/currencies', async (_req, res, next) => {
    try {
      const currencies = await dbQueryAll(`SELECT * FROM supported_currencies ORDER BY sort_order ASC`);
      const exchangeRates = await dbQueryAll(`SELECT * FROM exchange_rates ORDER BY base_currency ASC, target_currency ASC`);
      const languages = await dbQueryAll(`SELECT * FROM supported_languages ORDER BY is_default DESC, code ASC`);
      res.json({ currencies, exchangeRates, languages });
    } catch (err) {
      next(err);
    }
  });

  router.put('/admin/governance/currencies/:code', async (req, res, next) => {
    try {
      const code = String(req.params.code || '').toUpperCase();
      const row = await dbQueryOne<any>(`SELECT * FROM supported_currencies WHERE code = ?`, [code]);
      if (!row) return res.status(404).json({ error: 'Currency not found.' });
      const { displayFormat, decimalPrecision, isActive, symbol, name } = req.body || {};
      await dbExecute(
        `UPDATE supported_currencies SET name = ?, symbol = ?, display_format = ?, decimal_precision = ?, is_active = ? WHERE code = ?`,
        [
          name ?? row.name,
          symbol ?? row.symbol,
          displayFormat ?? row.display_format,
          decimalPrecision !== undefined ? Number(decimalPrecision) : row.decimal_precision,
          isActive !== undefined ? (isActive ? 1 : 0) : row.is_active,
          code,
        ]
      );
      res.json({ currency: await dbQueryOne(`SELECT * FROM supported_currencies WHERE code = ?`, [code]) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/governance/exchange-rates', async (req, res, next) => {
    try {
      const { baseCurrency, targetCurrency, rate, effectiveDate } = req.body || {};
      const base = String(baseCurrency || '').toUpperCase();
      const target = String(targetCurrency || '').toUpperCase();
      const numRate = Number(rate);
      if (!base || !target || !Number.isFinite(numRate) || numRate <= 0) {
        return res.status(400).json({ error: 'Valid baseCurrency, targetCurrency, and positive rate are required.' });
      }
      const now = new Date().toISOString();
      const id = `fx_${base}_${target}`;
      await dbExecute(
        `INSERT INTO exchange_rates (id, base_currency, target_currency, rate, effective_date, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (base_currency, target_currency) DO UPDATE SET rate = excluded.rate, effective_date = excluded.effective_date, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        [id, base, target, numRate, effectiveDate || now.slice(0, 10), req.auth!.user.email, now]
      );
      res.json({ exchangeRate: await dbQueryOne(`SELECT * FROM exchange_rates WHERE base_currency = ? AND target_currency = ?`, [base, target]) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/governance/schools', async (_req, res, next) => {
    try {
      const rows = await dbQueryAll(`SELECT id, tenant_code, name, short_name, country, region, division, default_language, allowed_languages_json, report_card_language_mode, default_currency, currency_display_format, allowed_currencies_json, multi_currency_enabled, decimal_precision, locale, status FROM schools ORDER BY name ASC`);
      res.json({ schools: rows });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/governance/schools/:id/policy', async (req, res, next) => {
    try {
      const row = await dbQueryOne<any>(`SELECT * FROM schools WHERE id = ?`, [req.params.id]);
      if (!row) return res.status(404).json({ error: 'School not found.' });
      const b = req.body || {};
      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE schools SET
           country = ?, region = ?, division = ?, default_language = ?, allowed_languages_json = ?,
           report_card_language_mode = ?, default_currency = ?, currency_display_format = ?,
           allowed_currencies_json = ?, multi_currency_enabled = ?, decimal_precision = ?, locale = ?, updated_at = ?
         WHERE id = ?`,
        [
          b.country ?? row.country,
          b.region ?? row.region,
          b.division ?? row.division,
          b.defaultLanguage ?? row.default_language,
          b.allowedLanguages ? JSON.stringify(b.allowedLanguages) : row.allowed_languages_json,
          b.reportCardLanguageMode ?? row.report_card_language_mode,
          b.defaultCurrency ?? row.default_currency,
          b.currencyDisplayFormat ?? row.currency_display_format,
          b.allowedCurrencies ? JSON.stringify(b.allowedCurrencies) : row.allowed_currencies_json,
          b.multiCurrencyEnabled !== undefined ? (b.multiCurrencyEnabled ? 1 : 0) : row.multi_currency_enabled,
          b.decimalPrecision !== undefined ? Number(b.decimalPrecision) : row.decimal_precision,
          b.locale ?? row.locale,
          now,
          row.id,
        ]
      );
      await writeAuditLog({
        schoolId: row.id,
        action: 'SCHOOL_CURRENCY_LANGUAGE_POLICY_UPDATED',
        entityType: 'school',
        entityId: row.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated currency (${b.defaultCurrency ?? row.default_currency}, multi=${b.multiCurrencyEnabled ?? row.multi_currency_enabled}) and language (${b.defaultLanguage ?? row.default_language}, rcMode=${b.reportCardLanguageMode ?? row.report_card_language_mode}) policy.`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));
      res.json({ school: await dbQueryOne(`SELECT * FROM schools WHERE id = ?`, [row.id]) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
