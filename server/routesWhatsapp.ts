import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import { dbExecute, dbQueryAll, dbQueryOne } from './db.ts';
import { checkRateLimit } from './security.ts';
import {
  requireAuth,
  requirePasswordChanged,
  requirePerm,
  requirePlatformSuperAdmin,
} from './routes.ts';
import {
  cancelScheduledCampaign,
  enqueueWhatsappCampaign,
  getEffectiveWhatsappConfig,
  getMaskedWhatsappConfig,
  getOrCreateSchoolPermissions,
  isSafeDocumentUrl,
  normalizePhoneToE164,
  processIncomingWebhook,
  processWhatsappQueueBatch,
  resolveSchoolRecipients,
  retrySingleWhatsappMessage,
  saveWhatsappConfig,
  sendMetaCloudMessage,
  syncMetaTemplates,
  testWhatsappConnection,
  upsertConsent,
  verifyMetaWebhookSignature,
  writeWhatsappAuditLog,
  type RecipientFilter,
} from './services/whatsappService.ts';
import {
  ALLOWED_GEMINI_MODELS,
  DEFAULT_AI_INSTRUCTIONS,
  getWhatsappAiConfig,
  handleInboundAiReply,
  isGeminiConfigured,
  previewAiResponse,
  saveWhatsappAiConfig,
  sendAndRecordConversationReply,
  testGeminiConnection,
} from './services/whatsappAiService.ts';

function safeJsonArr<T = any>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function safeJsonObj(raw: unknown): Record<string, any> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, any>;
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function actorFromReq(req: Request) {
  return {
    id: req.auth!.user.id,
    email: req.auth!.user.email,
    name: req.auth!.user.displayName || req.auth!.user.email,
    role: req.auth!.user.role,
  };
}

function timingSafeEquals(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function buildWhatsappRouter(): Router {
  const router = Router();

  // =========================================================================
  // 1. PUBLIC META WHATSAPP CLOUD API WEBHOOKS
  // =========================================================================

  router.get('/webhooks/whatsapp', async (req: Request, res: Response) => {
    try {
      const mode = String(req.query['hub.mode'] || '');
      const token = String(req.query['hub.verify_token'] || '');
      const challenge = String(req.query['hub.challenge'] || '');
      const cfg = await getEffectiveWhatsappConfig();

      if (!cfg.webhookVerifyToken) {
        return res.status(503).send('WhatsApp webhook verify token is not configured.');
      }
      if (mode === 'subscribe' && timingSafeEquals(token, cfg.webhookVerifyToken)) {
        return res.status(200).type('text/plain').send(challenge);
      }
      return res.status(403).send('Webhook verification failed.');
    } catch {
      return res.status(500).send('Webhook error.');
    }
  });

  router.post('/webhooks/whatsapp', async (req: Request, res: Response) => {
    try {
      const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
      if (!checkRateLimit(`wa_webhook:${ip}`, 120, 60_000)) {
        return res.status(429).json({ error: 'Rate limit exceeded.' });
      }
      const cfg = await getEffectiveWhatsappConfig();
      if (!cfg.appSecret) {
        return res.status(503).json({
          error: 'Meta App Secret is not configured. Configure it in Super Admin > WhatsApp & AI Assistant to verify webhook signatures.',
        });
      }
      const sigHeader = String(req.headers['x-hub-signature-256'] || '');
      const rawBody: Buffer | string | undefined = (req as any).rawBody || (req.body ? JSON.stringify(req.body) : undefined);
      const signatureValid = verifyMetaWebhookSignature(rawBody, sigHeader, cfg.appSecret);
      if (!signatureValid) {
        return res.status(403).json({ error: 'Invalid webhook HMAC signature.' });
      }

      const result = await processIncomingWebhook(req.body, true, async (args) => {
        await handleInboundAiReply(args);
      });

      return res.status(200).json({ ok: true, ...result });
    } catch (err: any) {
      console.error('[WA WEBHOOK ERROR]', err?.message || err);
      return res.status(500).json({ error: 'Webhook processing error.' });
    }
  });

  // =========================================================================
  // 2. SUPER ADMIN WHATSAPP & AI CONTROL CENTER
  // =========================================================================

  const adminGuard = [requireAuth, requirePasswordChanged, requirePlatformSuperAdmin];

  router.get('/admin/whatsapp/config', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const cfg = await getMaskedWhatsappConfig();
      res.json({ config: cfg });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load WhatsApp configuration.' });
    }
  });

  router.put('/admin/whatsapp/config', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const saved = await saveWhatsappConfig(req.body || {}, actorFromReq(req));
      res.json({ config: saved });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Failed to save WhatsApp configuration.' });
    }
  });

  router.post('/admin/whatsapp/config/test', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const result = await testWhatsappConnection();
      const actor = actorFromReq(req);
      await writeWhatsappAuditLog({
        schoolId: 'global',
        action: 'connection_tested',
        entityType: 'whatsapp_config',
        entityId: 'default',
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        details: result.ok
          ? `Verified Meta WhatsApp connection (${result.verifiedPhoneDisplay || 'connected'}).`
          : `Connection test failed: ${result.error}`,
      });
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Connection test error.' });
    }
  });

  router.post('/admin/whatsapp/config/test-send', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const { to, message } = req.body || {};
      const cfg = await getEffectiveWhatsappConfig();
      const normalized = normalizePhoneToE164(String(to || ''), cfg.defaultCountryCode);
      if (!normalized) {
        return res.status(400).json({ ok: false, error: 'Enter a valid recipient WhatsApp number in E.164 format (e.g. +2376XXXXXXXX).' });
      }
      const bodyText = String(message || '').trim() || 'Test message from KRR Global WhatsApp Cloud API integration.';
      const result = await sendMetaCloudMessage({
        to: normalized,
        type: 'text',
        text: bodyText,
        configOverride: cfg,
      });

      const now = new Date().toISOString();
      const msgId = `wamsg_${crypto.randomUUID().slice(0, 12)}`;
      await dbExecute(
        `INSERT INTO whatsapp_messages (
          id, school_id, direction, category, recipient_name, recipient_phone,
          message_type, body_text, meta_message_id, idempotency_key, status,
          failure_code, failure_reason, accepted_at, sent_at, failed_at,
          created_by_user_id, created_at, updated_at
        ) VALUES (?, 'global', 'outbound', 'test', 'Admin Test', ?, 'text', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          msgId,
          normalized,
          bodyText,
          result.metaMessageId || '',
          `test:${msgId}`,
          result.ok ? 'accepted' : 'failed',
          result.errorCode || '',
          result.errorMessage || '',
          result.ok ? now : null,
          result.ok ? now : null,
          result.ok ? null : now,
          req.auth!.user.id,
          now,
          now,
        ]
      );

      res.status(result.ok ? 200 : result.httpStatus >= 400 ? result.httpStatus : 400).json({
        ...result,
        messageId: msgId,
        recipientPhone: normalized,
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Test send failed.' });
    }
  });

  // --- AI Assistant Configuration ---
  router.get('/admin/whatsapp/ai-config', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const config = await getWhatsappAiConfig();
      res.json({
        config,
        allowedModels: ALLOWED_GEMINI_MODELS,
        geminiEnvConfigured: isGeminiConfigured(),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load AI config.' });
    }
  });

  router.put('/admin/whatsapp/ai-config', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const saved = await saveWhatsappAiConfig(req.body || {}, req.auth!.user.email);
      const actor = actorFromReq(req);
      await writeWhatsappAuditLog({
        schoolId: 'global',
        action: 'ai_config_updated',
        entityType: 'whatsapp_ai_config',
        entityId: 'default',
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        details: `Updated WhatsApp AI config (enabled=${saved.isEnabled}, model=${saved.model}, thinking=${saved.thinkingLevel}).`,
      });
      res.json({ config: saved, allowedModels: ALLOWED_GEMINI_MODELS });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to save AI configuration.' });
    }
  });

  router.post('/admin/whatsapp/ai-config/reset-instructions', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const saved = await saveWhatsappAiConfig({ systemInstructions: DEFAULT_AI_INSTRUCTIONS }, req.auth!.user.email);
      const actor = actorFromReq(req);
      await writeWhatsappAuditLog({
        schoolId: 'global',
        action: 'ai_instructions_reset',
        entityType: 'whatsapp_ai_config',
        entityId: 'default',
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        details: 'Reset WhatsApp AI system instructions to official KRR Global defaults.',
      });
      res.json({ config: saved });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to reset instructions.' });
    }
  });

  router.post('/admin/whatsapp/ai-config/test', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const result = await testGeminiConnection(req.body?.model, req.body?.thinkingLevel);
      res.status(result.ok ? 200 : isGeminiConfigured() ? 502 : 503).json(result);
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Gemini test failed.' });
    }
  });

  router.post('/admin/whatsapp/ai-config/preview', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const message = String(req.body?.message || '').trim();
      if (!message) {
        return res.status(400).json({ ok: false, error: 'Enter a sample question to preview the AI response.' });
      }
      const result = await previewAiResponse({
        message,
        language: req.body?.language,
        overrideConfig: req.body?.overrideConfig,
      });
      res.status(result.ok ? 200 : isGeminiConfigured() ? 502 : 503).json(result);
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'AI preview failed.' });
    }
  });

  // --- Knowledge Base CRUD ---
  router.get('/admin/whatsapp/knowledge-base', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const rows = await dbQueryAll<any>(
        `SELECT * FROM whatsapp_knowledge_base ORDER BY category ASC, priority DESC, updated_at DESC`
      );
      res.json({
        items: rows.map((r) => ({
          id: r.id,
          category: r.category,
          title: r.title,
          content: r.content,
          keywords: safeJsonArr<string>(r.keywords_json),
          language: r.language,
          isPublished: Number(r.is_published || 0) === 1,
          priority: Number(r.priority || 10),
          updatedBy: r.updated_by,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load knowledge base.' });
    }
  });

  router.post('/admin/whatsapp/knowledge-base', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const { category, title, content, keywords, language, isPublished, priority } = req.body || {};
      if (!category || !title || !content) {
        return res.status(400).json({ error: 'Category, title, and content are required.' });
      }
      const now = new Date().toISOString();
      const id = `wakb_${crypto.randomUUID().slice(0, 12)}`;
      const kwArr = Array.isArray(keywords)
        ? keywords.map((k: any) => String(k).trim()).filter(Boolean)
        : String(keywords || '')
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean);
      await dbExecute(
        `INSERT INTO whatsapp_knowledge_base (
          id, category, title, content, keywords_json, language, is_published, priority, updated_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          String(category).trim(),
          String(title).trim(),
          String(content).trim(),
          JSON.stringify(kwArr),
          ['en', 'fr', 'both'].includes(language) ? language : 'both',
          isPublished === false ? 0 : 1,
          Math.max(0, Math.min(100, Number(priority ?? 50))),
          req.auth!.user.email,
          now,
          now,
        ]
      );
      const actor = actorFromReq(req);
      await writeWhatsappAuditLog({
        schoolId: 'global',
        action: 'kb_created',
        entityType: 'whatsapp_knowledge_base',
        entityId: id,
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        details: `Created KB article "${title}" (${category}).`,
      });
      res.status(201).json({ id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to create knowledge base entry.' });
    }
  });

  router.put('/admin/whatsapp/knowledge-base/:id', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const id = req.params.id;
      const existing = await dbQueryOne<any>(`SELECT * FROM whatsapp_knowledge_base WHERE id = ?`, [id]);
      if (!existing) return res.status(404).json({ error: 'Knowledge base entry not found.' });
      const { category, title, content, keywords, language, isPublished, priority } = req.body || {};
      const kwArr =
        keywords !== undefined
          ? Array.isArray(keywords)
            ? keywords.map((k: any) => String(k).trim()).filter(Boolean)
            : String(keywords)
                .split(',')
                .map((k) => k.trim())
                .filter(Boolean)
          : safeJsonArr<string>(existing.keywords_json);
      await dbExecute(
        `UPDATE whatsapp_knowledge_base SET
          category = ?, title = ?, content = ?, keywords_json = ?, language = ?,
          is_published = ?, priority = ?, updated_by = ?, updated_at = ?
         WHERE id = ?`,
        [
          String(category ?? existing.category).trim(),
          String(title ?? existing.title).trim(),
          String(content ?? existing.content).trim(),
          JSON.stringify(kwArr),
          ['en', 'fr', 'both'].includes(language) ? language : existing.language,
          isPublished !== undefined ? (isPublished ? 1 : 0) : existing.is_published,
          Math.max(0, Math.min(100, Number(priority ?? existing.priority ?? 50))),
          req.auth!.user.email,
          new Date().toISOString(),
          id,
        ]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update knowledge base entry.' });
    }
  });

  router.delete('/admin/whatsapp/knowledge-base/:id', ...adminGuard, async (req: Request, res: Response) => {
    try {
      await dbExecute(`DELETE FROM whatsapp_knowledge_base WHERE id = ?`, [req.params.id]);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to delete knowledge base entry.' });
    }
  });

  // --- Templates CRUD & Real Meta Sync ---
  router.get('/admin/whatsapp/templates', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const rows = await dbQueryAll<any>(`SELECT * FROM whatsapp_templates ORDER BY source DESC, name ASC, language ASC`);
      res.json({
        templates: rows.map((t) => ({
          id: t.id,
          schoolId: t.school_id,
          name: t.name,
          language: t.language,
          category: t.category,
          source: t.source,
          metaTemplateId: t.meta_template_id,
          metaStatus: t.meta_status,
          headerText: t.header_text,
          bodyText: t.body_text,
          footerText: t.footer_text,
          variables: safeJsonArr<string>(t.variables_json),
          eventKey: t.event_key,
          isEnabled: Number(t.is_enabled || 0) === 1,
          lastSyncedAt: t.last_synced_at,
          updatedAt: t.updated_at,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load templates.' });
    }
  });

  router.post('/admin/whatsapp/templates', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const { name, language, category, headerText, bodyText, footerText, variables, eventKey, isEnabled } = req.body || {};
      if (!name || !bodyText) return res.status(400).json({ error: 'Template name and body text are required.' });
      const cleanName = String(name).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
      const id = `watpl_${crypto.randomUUID().slice(0, 12)}`;
      const now = new Date().toISOString();
      const vars = Array.isArray(variables)
        ? variables.map((v: any) => String(v).trim()).filter(Boolean)
        : String(variables || '')
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean);
      // Local templates are ALWAYS explicitly tagged source='local', meta_status='local_only'
      await dbExecute(
        `INSERT INTO whatsapp_templates (
          id, school_id, name, language, category, source, meta_template_id, meta_status,
          header_text, body_text, footer_text, variables_json, event_key, is_enabled,
          created_by, created_at, updated_at
        ) VALUES (?, 'global', ?, ?, ?, 'local', '', 'local_only', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          cleanName,
          ['en', 'fr'].includes(language) ? language : 'en',
          ['UTILITY', 'MARKETING', 'AUTHENTICATION'].includes(String(category || '').toUpperCase())
            ? String(category).toUpperCase()
            : 'UTILITY',
          String(headerText || '').trim(),
          String(bodyText).trim(),
          String(footerText || 'KRR Global').trim(),
          JSON.stringify(vars),
          String(eventKey || '').trim(),
          isEnabled === false ? 0 : 1,
          req.auth!.user.email,
          now,
          now,
        ]
      );
      res.status(201).json({ id, source: 'local', metaStatus: 'local_only' });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to create local template.' });
    }
  });

  router.put('/admin/whatsapp/templates/:id', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const existing = await dbQueryOne<any>(`SELECT * FROM whatsapp_templates WHERE id = ?`, [req.params.id]);
      if (!existing) return res.status(404).json({ error: 'Template not found.' });
      const { headerText, bodyText, footerText, variables, eventKey, isEnabled, category, language } = req.body || {};
      const vars =
        variables !== undefined
          ? Array.isArray(variables)
            ? variables.map((v: any) => String(v).trim()).filter(Boolean)
            : String(variables)
                .split(',')
                .map((v) => v.trim())
                .filter(Boolean)
          : safeJsonArr<string>(existing.variables_json);
      await dbExecute(
        `UPDATE whatsapp_templates SET
          language = ?, category = ?, header_text = ?, body_text = ?, footer_text = ?,
          variables_json = ?, event_key = ?, is_enabled = ?, updated_at = ?
         WHERE id = ?`,
        [
          language ? String(language).slice(0, 10) : existing.language,
          category ? String(category).toUpperCase() : existing.category,
          existing.source === 'meta' ? existing.header_text : String(headerText ?? existing.header_text),
          existing.source === 'meta' ? existing.body_text : String(bodyText ?? existing.body_text),
          existing.source === 'meta' ? existing.footer_text : String(footerText ?? existing.footer_text),
          JSON.stringify(vars),
          String(eventKey ?? existing.event_key),
          isEnabled !== undefined ? (isEnabled ? 1 : 0) : existing.is_enabled,
          new Date().toISOString(),
          req.params.id,
        ]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update template.' });
    }
  });

  router.delete('/admin/whatsapp/templates/:id', ...adminGuard, async (req: Request, res: Response) => {
    try {
      await dbExecute(`DELETE FROM whatsapp_templates WHERE id = ?`, [req.params.id]);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to delete template.' });
    }
  });

  router.post('/admin/whatsapp/templates/sync-meta', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const result = await syncMetaTemplates(actorFromReq(req));
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Meta template sync failed.' });
    }
  });

  // --- Notification Rules ---
  router.get('/admin/whatsapp/notification-rules', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const rows = await dbQueryAll<any>(`SELECT * FROM whatsapp_notification_rules ORDER BY event_label ASC`);
      res.json({
        rules: rows.map((r) => ({
          id: r.id,
          eventKey: r.event_key,
          eventLabel: r.event_label,
          description: r.description,
          isEnabled: Number(r.is_enabled || 0) === 1,
          recipientRoles: safeJsonArr<string>(r.recipient_roles_json),
          templateId: r.template_id,
          fallbackTextEn: r.fallback_text_en,
          fallbackTextFr: r.fallback_text_fr,
          updatedBy: r.updated_by,
          updatedAt: r.updated_at,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load notification rules.' });
    }
  });

  router.put('/admin/whatsapp/notification-rules/:eventKey', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const { isEnabled, recipientRoles, templateId, fallbackTextEn, fallbackTextFr } = req.body || {};
      const existing = await dbQueryOne<any>(
        `SELECT * FROM whatsapp_notification_rules WHERE event_key = ?`,
        [req.params.eventKey]
      );
      if (!existing) return res.status(404).json({ error: 'Notification rule not found.' });
      await dbExecute(
        `UPDATE whatsapp_notification_rules SET
          is_enabled = ?, recipient_roles_json = ?, template_id = ?,
          fallback_text_en = ?, fallback_text_fr = ?, updated_by = ?, updated_at = ?
         WHERE event_key = ?`,
        [
          isEnabled !== undefined ? (isEnabled ? 1 : 0) : existing.is_enabled,
          JSON.stringify(Array.isArray(recipientRoles) ? recipientRoles : safeJsonArr<string>(existing.recipient_roles_json)),
          String(templateId ?? existing.template_id),
          String(fallbackTextEn ?? existing.fallback_text_en),
          String(fallbackTextFr ?? existing.fallback_text_fr),
          req.auth!.user.email,
          new Date().toISOString(),
          req.params.eventKey,
        ]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update notification rule.' });
    }
  });

  // --- School Permissions ---
  router.get('/admin/whatsapp/school-permissions', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const schools = await dbQueryAll<any>(`SELECT id, name, tenant_code, status FROM schools ORDER BY name ASC`);
      const perms = await dbQueryAll<any>(`SELECT * FROM whatsapp_school_permissions`);
      const pMap = new Map(perms.map((p) => [p.school_id, p]));
      const today = new Date().toISOString().slice(0, 10);
      res.json({
        schools: schools.map((s) => {
          const p = pMap.get(s.id);
          return {
            schoolId: s.id,
            schoolName: s.name,
            tenantCode: s.tenant_code,
            schoolStatus: s.status,
            isEnabled: p ? Number(p.is_enabled) === 1 : true,
            allowBulk: p ? Number(p.allow_bulk) === 1 : true,
            allowScheduled: p ? Number(p.allow_scheduled) === 1 : true,
            allowDocuments: p ? Number(p.allow_documents) === 1 : true,
            allowedRoles: p
              ? safeJsonArr<string>(p.allowed_roles_json)
              : ['super_admin', 'school_admin', 'principal', 'vice_principal', 'bursar', 'school_secretary'],
            dailyLimit: p ? Number(p.daily_limit) : 500,
            sentTodayCount: p && p.sent_today_date === today ? Number(p.sent_today_count) : 0,
            updatedBy: p?.updated_by || 'default_policy',
            updatedAt: p?.updated_at || null,
          };
        }),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load school permissions.' });
    }
  });

  router.put('/admin/whatsapp/school-permissions/:schoolId', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.params.schoolId;
      const { isEnabled, allowBulk, allowScheduled, allowDocuments, allowedRoles, dailyLimit } = req.body || {};
      const now = new Date().toISOString();
      const today = now.slice(0, 10);
      await dbExecute(
        `INSERT INTO whatsapp_school_permissions (
          school_id, is_enabled, allow_bulk, allow_scheduled, allow_documents,
          allowed_roles_json, daily_limit, sent_today_count, sent_today_date,
          school_notifications_json, updated_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, '{}', ?, ?)
        ON CONFLICT (school_id) DO UPDATE SET
          is_enabled = excluded.is_enabled,
          allow_bulk = excluded.allow_bulk,
          allow_scheduled = excluded.allow_scheduled,
          allow_documents = excluded.allow_documents,
          allowed_roles_json = excluded.allowed_roles_json,
          daily_limit = excluded.daily_limit,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at`,
        [
          schoolId,
          isEnabled === false ? 0 : 1,
          allowBulk === false ? 0 : 1,
          allowScheduled === false ? 0 : 1,
          allowDocuments === false ? 0 : 1,
          JSON.stringify(Array.isArray(allowedRoles) ? allowedRoles : ['super_admin', 'school_admin', 'principal', 'bursar', 'school_secretary']),
          Math.max(10, Math.min(50000, Number(dailyLimit ?? 500))),
          today,
          req.auth!.user.email,
          now,
        ]
      );
      const actor = actorFromReq(req);
      await writeWhatsappAuditLog({
        schoolId,
        action: 'school_permissions_updated',
        entityType: 'whatsapp_school_permissions',
        entityId: schoolId,
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        details: `Updated WhatsApp permissions for ${schoolId} (enabled=${isEnabled !== false}, dailyLimit=${dailyLimit ?? 500}).`,
      });
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update school permissions.' });
    }
  });

  // --- Real Database Analytics ---
  router.get('/admin/whatsapp/analytics', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const clauses: string[] = ['1=1'];
      const args: any[] = [];
      if (req.query.schoolId) {
        clauses.push('school_id = ?');
        args.push(String(req.query.schoolId));
      }
      if (req.query.role) {
        clauses.push('recipient_role = ?');
        args.push(String(req.query.role));
      }
      if (req.query.category) {
        clauses.push('category = ?');
        args.push(String(req.query.category));
      }
      if (req.query.status) {
        clauses.push('status = ?');
        args.push(String(req.query.status));
      }
      if (req.query.source === 'ai') {
        clauses.push('ai_generated = 1');
      } else if (req.query.source === 'manual') {
        clauses.push('ai_generated = 0');
      }
      if (req.query.from) {
        clauses.push('created_at >= ?');
        args.push(String(req.query.from));
      }
      if (req.query.to) {
        clauses.push('created_at <= ?');
        args.push(`${String(req.query.to).slice(0, 10)}T23:59:59.999Z`);
      }

      const where = clauses.join(' AND ');
      const [totals, aiStats, ticketStats, activeConv, optOuts, scheduledCamps] = await Promise.all([
        dbQueryOne<any>(
          `SELECT
             COUNT(*) as total_messages,
             SUM(CASE WHEN direction = 'outbound' THEN 1 ELSE 0 END) as outbound_count,
             SUM(CASE WHEN direction = 'inbound' THEN 1 ELSE 0 END) as inbound_count,
             SUM(CASE WHEN status IN ('accepted','sent','delivered','read') THEN 1 ELSE 0 END) as accepted_count,
             SUM(CASE WHEN status IN ('delivered','read') THEN 1 ELSE 0 END) as delivered_count,
             SUM(CASE WHEN status = 'read' THEN 1 ELSE 0 END) as read_count,
             SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count,
             SUM(CASE WHEN status IN ('queued','scheduled') THEN 1 ELSE 0 END) as queued_count,
             SUM(CASE WHEN ai_generated = 1 THEN 1 ELSE 0 END) as ai_messages_count
           FROM whatsapp_messages WHERE ${where}`,
          args
        ).catch(() => ({})),
        dbQueryOne<any>(
          `SELECT
             COUNT(*) as total_interactions,
             SUM(CASE WHEN escalated = 1 THEN 1 ELSE 0 END) as escalated_count,
             SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) as error_count,
             AVG(CASE WHEN latency_ms > 0 THEN latency_ms ELSE NULL END) as avg_latency_ms
           FROM whatsapp_ai_logs`
        ).catch(() => ({})),
        dbQueryOne<any>(
          `SELECT COUNT(*) as open_tickets FROM whatsapp_support_tickets WHERE status IN ('open', 'in_progress')`
        ).catch(() => ({ open_tickets: 0 })),
        dbQueryOne<any>(
          `SELECT COUNT(*) as active_conversations FROM whatsapp_conversations WHERE status IN ('ai_active', 'pending_human', 'human_takeover')`
        ).catch(() => ({ active_conversations: 0 })),
        dbQueryOne<any>(
          `SELECT COUNT(*) as opted_out_count FROM whatsapp_consents WHERE consent_status = 'opted_out'`
        ).catch(() => ({ opted_out_count: 0 })),
        dbQueryOne<any>(
          `SELECT COUNT(*) as scheduled_campaigns FROM whatsapp_campaigns WHERE status = 'scheduled'`
        ).catch(() => ({ scheduled_campaigns: 0 })),
      ]);

      const outbound = Number(totals?.outbound_count || 0);
      const delivered = Number(totals?.delivered_count || 0);
      const totalAi = Number(aiStats?.total_interactions || 0);
      const escalatedAi = Number(aiStats?.escalated_count || 0);

      res.json({
        summary: {
          totalMessages: Number(totals?.total_messages || 0),
          outboundCount: outbound,
          inboundCount: Number(totals?.inbound_count || 0),
          acceptedCount: Number(totals?.accepted_count || 0),
          deliveredCount: delivered,
          readCount: Number(totals?.read_count || 0),
          failedCount: Number(totals?.failed_count || 0),
          queuedCount: Number(totals?.queued_count || 0),
          aiMessagesCount: Number(totals?.ai_messages_count || 0),
          deliveryRatePct: outbound > 0 ? Math.round((delivered / outbound) * 1000) / 10 : null,
          aiInteractions: totalAi,
          aiEscalations: escalatedAi,
          aiErrors: Number(aiStats?.error_count || 0),
          aiAvgLatencyMs: aiStats?.avg_latency_ms ? Math.round(Number(aiStats.avg_latency_ms)) : null,
          openTickets: Number(ticketStats?.open_tickets || 0),
          activeConversations: Number(activeConv?.active_conversations || 0),
          optedOutCount: Number(optOuts?.opted_out_count || 0),
          scheduledCampaigns: Number(scheduledCamps?.scheduled_campaigns || 0),
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to compute WhatsApp analytics.' });
    }
  });

  // --- Messages & Queue Management ---
  router.get('/admin/whatsapp/messages', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const clauses: string[] = ['1=1'];
      const args: any[] = [];
      if (req.query.schoolId) {
        clauses.push('school_id = ?');
        args.push(String(req.query.schoolId));
      }
      if (req.query.status) {
        clauses.push('status = ?');
        args.push(String(req.query.status));
      }
      if (req.query.direction) {
        clauses.push('direction = ?');
        args.push(String(req.query.direction));
      }
      if (req.query.category) {
        clauses.push('category = ?');
        args.push(String(req.query.category));
      }
      if (req.query.search) {
        clauses.push('(LOWER(recipient_name) LIKE ? OR recipient_phone LIKE ? OR LOWER(body_text) LIKE ?)');
        const q = `%${String(req.query.search).toLowerCase()}%`;
        args.push(q, q, q);
      }
      const limit = Math.max(10, Math.min(200, Number(req.query.limit || 60)));
      args.push(limit);
      const rows = await dbQueryAll<any>(
        `SELECT * FROM whatsapp_messages WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
        args
      );
      res.json({ messages: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load messages.' });
    }
  });

  router.post('/admin/whatsapp/queue/process', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const result = await processWhatsappQueueBatch(50);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Queue processing error.' });
    }
  });

  router.post('/admin/whatsapp/messages/:id/retry', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const result = await retrySingleWhatsappMessage(req.params.id, actorFromReq(req));
      res.json(result);
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Retry failed.' });
    }
  });

  // --- Conversations & Human Takeover Inbox ---
  router.get('/admin/whatsapp/conversations', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const statusFilter = req.query.status ? String(req.query.status) : '';
      const rows = statusFilter
        ? await dbQueryAll<any>(
            `SELECT * FROM whatsapp_conversations WHERE status = ? ORDER BY last_message_at DESC LIMIT 100`,
            [statusFilter]
          )
        : await dbQueryAll<any>(`SELECT * FROM whatsapp_conversations ORDER BY last_message_at DESC LIMIT 100`);
      res.json({ conversations: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load conversations.' });
    }
  });

  router.get('/admin/whatsapp/conversations/:id', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const conv = await dbQueryOne<any>(`SELECT * FROM whatsapp_conversations WHERE id = ?`, [req.params.id]);
      if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
      const messages = await dbQueryAll<any>(
        `SELECT * FROM whatsapp_messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT 200`,
        [req.params.id]
      );
      await dbExecute(`UPDATE whatsapp_conversations SET unread_count = 0 WHERE id = ?`, [req.params.id]).catch(() => {});
      res.json({ conversation: conv, messages });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load conversation.' });
    }
  });

  router.post('/admin/whatsapp/conversations/:id/takeover', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const conv = await dbQueryOne<any>(`SELECT * FROM whatsapp_conversations WHERE id = ?`, [req.params.id]);
      if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
      const actor = actorFromReq(req);
      await dbExecute(
        `UPDATE whatsapp_conversations SET status = 'human_takeover', assigned_user_id = ?, assigned_user_name = ?, updated_at = ? WHERE id = ?`,
        [actor.id, actor.name, new Date().toISOString(), req.params.id]
      );
      res.json({ ok: true, status: 'human_takeover' });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Takeover failed.' });
    }
  });

  router.post('/admin/whatsapp/conversations/:id/release', ...adminGuard, async (req: Request, res: Response) => {
    try {
      await dbExecute(
        `UPDATE whatsapp_conversations SET status = 'ai_active', assigned_user_id = NULL, assigned_user_name = '', updated_at = ? WHERE id = ?`,
        [new Date().toISOString(), req.params.id]
      );
      res.json({ ok: true, status: 'ai_active' });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Release failed.' });
    }
  });

  router.post('/admin/whatsapp/conversations/:id/close', ...adminGuard, async (req: Request, res: Response) => {
    try {
      await dbExecute(
        `UPDATE whatsapp_conversations SET status = 'closed', updated_at = ? WHERE id = ?`,
        [new Date().toISOString(), req.params.id]
      );
      res.json({ ok: true, status: 'closed' });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Close failed.' });
    }
  });

  router.post('/admin/whatsapp/conversations/:id/reply', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const conv = await dbQueryOne<any>(`SELECT * FROM whatsapp_conversations WHERE id = ?`, [req.params.id]);
      if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
      const text = String(req.body?.text || '').trim();
      if (!text) return res.status(400).json({ error: 'Reply text is required.' });
      const actor = actorFromReq(req);
      const result = await sendAndRecordConversationReply({
        conversation: conv,
        text,
        aiGenerated: false,
        actorUserId: actor.id,
      });
      await dbExecute(
        `UPDATE whatsapp_conversations SET status = 'human_takeover', assigned_user_id = ?, assigned_user_name = ?, updated_at = ? WHERE id = ?`,
        [actor.id, actor.name, new Date().toISOString(), req.params.id]
      ).catch(() => {});
      res.status(result.sendResult.ok ? 200 : 400).json(result);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to send manual reply.' });
    }
  });

  // --- Support Tickets ---
  router.get('/admin/whatsapp/tickets', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const rows = await dbQueryAll<any>(`SELECT * FROM whatsapp_support_tickets ORDER BY created_at DESC LIMIT 100`);
      res.json({ tickets: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load tickets.' });
    }
  });

  router.patch('/admin/whatsapp/tickets/:id', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const existing = await dbQueryOne<any>(`SELECT * FROM whatsapp_support_tickets WHERE id = ?`, [req.params.id]);
      if (!existing) return res.status(404).json({ error: 'Support ticket not found.' });
      const status = String(req.body?.status || existing.status);
      const priority = String(req.body?.priority || existing.priority);
      const resolutionNote = String(req.body?.resolutionNote ?? existing.resolution_note);
      const now = new Date().toISOString();
      const actor = actorFromReq(req);
      await dbExecute(
        `UPDATE whatsapp_support_tickets SET
          status = ?, priority = ?, resolution_note = ?,
          assigned_user_id = COALESCE(assigned_user_id, ?),
          assigned_user_name = CASE WHEN assigned_user_name = '' THEN ? ELSE assigned_user_name END,
          resolved_at = ?, updated_at = ?
         WHERE id = ?`,
        [
          status,
          priority,
          resolutionNote,
          actor.id,
          actor.name,
          status === 'resolved' || status === 'closed' ? now : existing.resolved_at,
          now,
          req.params.id,
        ]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update ticket.' });
    }
  });

  // --- Consents & Audit Logs ---
  router.get('/admin/whatsapp/consents', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const rows = await dbQueryAll<any>(`SELECT * FROM whatsapp_consents ORDER BY updated_at DESC LIMIT 200`);
      res.json({ consents: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load consents.' });
    }
  });

  router.post('/admin/whatsapp/consents', ...adminGuard, async (req: Request, res: Response) => {
    try {
      const { schoolId, phone, consentStatus, displayName, role, optOutReason } = req.body || {};
      if (!phone || !['opted_in', 'opted_out'].includes(consentStatus)) {
        return res.status(400).json({ error: 'Valid phone and consentStatus (opted_in | opted_out) are required.' });
      }
      const cfg = await getEffectiveWhatsappConfig();
      const saved = await upsertConsent({
        schoolId: String(schoolId || 'global'),
        phone: String(phone),
        consentStatus,
        displayName: String(displayName || ''),
        role: String(role || ''),
        source: 'super_admin',
        optOutReason: String(optOutReason || ''),
        updatedBy: req.auth!.user.email,
        defaultCountryCode: cfg.defaultCountryCode,
      });
      res.status(201).json(saved);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to save consent.' });
    }
  });

  router.get('/admin/whatsapp/audit-logs', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const rows = await dbQueryAll<any>(`SELECT * FROM whatsapp_audit_logs ORDER BY created_at DESC LIMIT 150`);
      res.json({ logs: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load audit logs.' });
    }
  });

  router.get('/admin/whatsapp/ai-logs', ...adminGuard, async (_req: Request, res: Response) => {
    try {
      const rows = await dbQueryAll<any>(`SELECT * FROM whatsapp_ai_logs ORDER BY created_at DESC LIMIT 100`);
      res.json({ logs: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load AI logs.' });
    }
  });

  // =========================================================================
  // 3. SCHOOL-LEVEL TENANT-ISOLATED WHATSAPP MESSAGING
  // =========================================================================

  const schoolGuard = [requireAuth, requirePasswordChanged, requirePerm('communication', 'view')];

  router.get('/whatsapp/status', ...schoolGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const [cfg, perms, stats] = await Promise.all([
        getEffectiveWhatsappConfig(),
        getOrCreateSchoolPermissions(schoolId),
        dbQueryOne<any>(
          `SELECT
             COUNT(*) as total_messages,
             SUM(CASE WHEN status IN ('delivered','read') THEN 1 ELSE 0 END) as delivered_count,
             SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count,
             SUM(CASE WHEN status IN ('queued','scheduled') THEN 1 ELSE 0 END) as queued_count
           FROM whatsapp_messages WHERE school_id = ? AND direction = 'outbound'`,
          [schoolId]
        ).catch(() => ({})),
      ]);
      const roleAllowed =
        req.auth!.user.role === 'super_admin' ||
        perms.allowedRoles.includes(req.auth!.user.role) ||
        perms.allowedRoles.includes(req.auth!.user.dutyPostCode || '');
      res.json({
        schoolId,
        platformConfigured: cfg.isConfigured,
        platformEnabled: cfg.isEnabled,
        platformConnectionStatus: cfg.connectionStatus,
        defaultCountryCode: cfg.defaultCountryCode,
        permissions: { ...perms, currentUserRoleAllowed: roleAllowed },
        stats: {
          totalMessages: Number(stats?.total_messages || 0),
          deliveredCount: Number(stats?.delivered_count || 0),
          failedCount: Number(stats?.failed_count || 0),
          queuedCount: Number(stats?.queued_count || 0),
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load WhatsApp status.' });
    }
  });

  router.get('/whatsapp/metadata', ...schoolGuard, async (req: Request, res: Response) => {
    try {
      const schoolId = req.auth!.schoolId;
      const [classes, departments, roles, groups, templates] = await Promise.all([
        dbQueryAll<any>(`SELECT id, name, code FROM class_levels WHERE school_id = ? AND is_archived = 0 ORDER BY numeric_level ASC, name ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT id, name, code FROM departments WHERE school_id = ? AND status = 'active' ORDER BY name ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT code, name FROM roles WHERE school_id = ? AND status = 'active' ORDER BY hierarchy_level ASC, name ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM whatsapp_recipient_groups WHERE school_id = ? ORDER BY name ASC`, [schoolId]).catch(() => []),
        dbQueryAll<any>(
          `SELECT * FROM whatsapp_templates WHERE (school_id = 'global' OR school_id = ?) AND is_enabled = 1 ORDER BY source DESC, name ASC`,
          [schoolId]
        ).catch(() => []),
      ]);
      res.json({
        classes,
        departments,
        roles,
        groups: groups.map((g) => ({
          id: g.id,
          name: g.name,
          description: g.description,
          filterRoles: safeJsonArr<string>(g.filter_roles_json),
          filterClassIds: safeJsonArr<string>(g.filter_class_ids_json),
          filterDepartmentIds: safeJsonArr<string>(g.filter_department_ids_json),
          memberIds: safeJsonArr<string>(g.member_ids_json),
          updatedAt: g.updated_at,
        })),
        templates: templates.map((t) => ({
          id: t.id,
          name: t.name,
          language: t.language,
          category: t.category,
          source: t.source,
          metaStatus: t.meta_status,
          bodyText: t.body_text,
          variables: safeJsonArr<string>(t.variables_json),
          eventKey: t.event_key,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load messaging metadata.' });
    }
  });

  router.post('/whatsapp/recipients/preview', ...schoolGuard, async (req: Request, res: Response) => {
    try {
      const cfg = await getEffectiveWhatsappConfig();
      const filter = (req.body || {}) as RecipientFilter;
      if (!filter.mode) return res.status(400).json({ error: 'Recipient filter mode is required.' });
      const resolved = await resolveSchoolRecipients(req.auth!.schoolId, filter, cfg.defaultCountryCode);
      res.json({
        summary: resolved.summary,
        sample: resolved.recipients.slice(0, 40).map((r) => ({
          name: r.name,
          role: r.role,
          phoneE164: r.phoneE164,
          rawPhone: r.rawPhone,
          department: r.department,
          classLevelName: r.classLevelName,
          consentStatus: r.consentStatus,
          skipReason: r.skipReason,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Recipient preview failed.' });
    }
  });

  router.get('/whatsapp/groups', ...schoolGuard, async (req: Request, res: Response) => {
    try {
      const rows = await dbQueryAll<any>(
        `SELECT * FROM whatsapp_recipient_groups WHERE school_id = ? ORDER BY name ASC`,
        [req.auth!.schoolId]
      );
      res.json({
        groups: rows.map((g) => ({
          id: g.id,
          name: g.name,
          description: g.description,
          filterRoles: safeJsonArr<string>(g.filter_roles_json),
          filterClassIds: safeJsonArr<string>(g.filter_class_ids_json),
          filterDepartmentIds: safeJsonArr<string>(g.filter_department_ids_json),
          memberIds: safeJsonArr<string>(g.member_ids_json),
          updatedAt: g.updated_at,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load recipient groups.' });
    }
  });

  router.post('/whatsapp/groups', requireAuth, requirePasswordChanged, requirePerm('communication', 'create'), async (req: Request, res: Response) => {
    try {
      const { name, description, filterRoles, filterClassIds, filterDepartmentIds, memberIds } = req.body || {};
      if (!name || !String(name).trim()) return res.status(400).json({ error: 'Group name is required.' });
      const now = new Date().toISOString();
      const id = `wagrp_${crypto.randomUUID().slice(0, 12)}`;
      await dbExecute(
        `INSERT INTO whatsapp_recipient_groups (
          id, school_id, name, description, filter_roles_json, filter_class_ids_json,
          filter_department_ids_json, member_ids_json, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.auth!.schoolId,
          String(name).trim().slice(0, 100),
          String(description || '').trim().slice(0, 240),
          JSON.stringify(Array.isArray(filterRoles) ? filterRoles : []),
          JSON.stringify(Array.isArray(filterClassIds) ? filterClassIds : []),
          JSON.stringify(Array.isArray(filterDepartmentIds) ? filterDepartmentIds : []),
          JSON.stringify(Array.isArray(memberIds) ? memberIds : []),
          req.auth!.user.email,
          now,
          now,
        ]
      );
      res.status(201).json({ id });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to create group.' });
    }
  });

  router.delete('/whatsapp/groups/:id', requireAuth, requirePasswordChanged, requirePerm('communication', 'create'), async (req: Request, res: Response) => {
    try {
      await dbExecute(
        `DELETE FROM whatsapp_recipient_groups WHERE id = ? AND school_id = ?`,
        [req.params.id, req.auth!.schoolId]
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to delete group.' });
    }
  });

  router.get('/whatsapp/campaigns', ...schoolGuard, async (req: Request, res: Response) => {
    try {
      const rows = await dbQueryAll<any>(
        `SELECT * FROM whatsapp_campaigns WHERE school_id = ? ORDER BY created_at DESC LIMIT 80`,
        [req.auth!.schoolId]
      );
      res.json({ campaigns: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load campaigns.' });
    }
  });

  router.post(
    '/whatsapp/campaigns',
    requireAuth,
    requirePasswordChanged,
    requirePerm('communication', 'create'),
    async (req: Request, res: Response) => {
      try {
        const schoolId = req.auth!.schoolId;
        const perms = await getOrCreateSchoolPermissions(schoolId);
        const roleAllowed =
          req.auth!.user.role === 'super_admin' ||
          perms.allowedRoles.includes(req.auth!.user.role) ||
          perms.allowedRoles.includes(req.auth!.user.dutyPostCode || '');
        if (!roleAllowed) {
          return res.status(403).json({ error: 'Your role is not authorized to send WhatsApp campaigns for this school.' });
        }

        const {
          title,
          category,
          filter,
          templateId,
          messageBody,
          documentUrl,
          documentName,
          documentMimeType,
          scheduledAt,
        } = req.body || {};

        if (!title || !String(title).trim()) {
          return res.status(400).json({ error: 'Campaign title is required.' });
        }
        if (!messageBody || !String(messageBody).trim()) {
          return res.status(400).json({ error: 'Message content is required.' });
        }
        if (documentUrl && !isSafeDocumentUrl(String(documentUrl))) {
          return res.status(400).json({ error: 'Document attachment URL must be a valid public HTTPS link.' });
        }
        if (!filter || !filter.mode) {
          return res.status(400).json({ error: 'Select a target audience.' });
        }

        const schoolRow = await dbQueryOne<{ name: string }>(`SELECT name FROM schools WHERE id = ?`, [schoolId]);
        const result = await enqueueWhatsappCampaign({
          schoolId,
          schoolName: schoolRow?.name || 'Your School',
          title: String(title),
          category: String(category || 'announcement'),
          filter: filter as RecipientFilter,
          templateId: templateId ? String(templateId) : undefined,
          messageBody: String(messageBody),
          documentUrl: documentUrl ? String(documentUrl).trim() : undefined,
          documentName: documentName ? String(documentName).trim() : undefined,
          documentMimeType: documentMimeType ? String(documentMimeType).trim() : undefined,
          scheduledAt: scheduledAt ? String(scheduledAt) : null,
          actor: actorFromReq(req),
        });

        res.status(201).json(result);
      } catch (err: any) {
        res.status(err?.status || 500).json({ error: err?.message || 'Failed to create WhatsApp campaign.' });
      }
    }
  );

  router.post(
    '/whatsapp/campaigns/:id/cancel',
    requireAuth,
    requirePasswordChanged,
    requirePerm('communication', 'create'),
    async (req: Request, res: Response) => {
      try {
        const updated = await cancelScheduledCampaign(req.auth!.schoolId, req.params.id, actorFromReq(req));
        res.json({ campaign: updated });
      } catch (err: any) {
        res.status(err?.status || 500).json({ error: err?.message || 'Failed to cancel campaign.' });
      }
    }
  );

  router.get('/whatsapp/messages', ...schoolGuard, async (req: Request, res: Response) => {
    try {
      const clauses: string[] = ['school_id = ?'];
      const args: any[] = [req.auth!.schoolId];
      if (req.query.status) {
        clauses.push('status = ?');
        args.push(String(req.query.status));
      }
      if (req.query.campaignId) {
        clauses.push('campaign_id = ?');
        args.push(String(req.query.campaignId));
      }
      const limit = Math.max(10, Math.min(200, Number(req.query.limit || 80)));
      args.push(limit);
      const rows = await dbQueryAll<any>(
        `SELECT * FROM whatsapp_messages WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
        args
      );
      res.json({ messages: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load message history.' });
    }
  });

  router.get('/whatsapp/consents', ...schoolGuard, async (req: Request, res: Response) => {
    try {
      const rows = await dbQueryAll<any>(
        `SELECT * FROM whatsapp_consents WHERE school_id = ? ORDER BY updated_at DESC LIMIT 200`,
        [req.auth!.schoolId]
      );
      res.json({ consents: rows });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load school consents.' });
    }
  });

  router.post(
    '/whatsapp/consents',
    requireAuth,
    requirePasswordChanged,
    requirePerm('communication', 'create'),
    async (req: Request, res: Response) => {
      try {
        const { phone, consentStatus, displayName, role, optOutReason } = req.body || {};
        if (!phone || !['opted_in', 'opted_out'].includes(consentStatus)) {
          return res.status(400).json({ error: 'Valid phone and consentStatus are required.' });
        }
        const cfg = await getEffectiveWhatsappConfig();
        const saved = await upsertConsent({
          schoolId: req.auth!.schoolId,
          phone: String(phone),
          consentStatus,
          displayName: String(displayName || ''),
          role: String(role || ''),
          source: 'school_admin',
          optOutReason: String(optOutReason || ''),
          updatedBy: req.auth!.user.email,
          defaultCountryCode: cfg.defaultCountryCode,
        });
        res.status(201).json(saved);
      } catch (err: any) {
        res.status(400).json({ error: err?.message || 'Failed to update consent.' });
      }
    }
  );

  router.get('/whatsapp/notification-preferences', ...schoolGuard, async (req: Request, res: Response) => {
    try {
      const [rules, perms] = await Promise.all([
        dbQueryAll<any>(`SELECT event_key, event_label, description, is_enabled FROM whatsapp_notification_rules ORDER BY event_label ASC`),
        getOrCreateSchoolPermissions(req.auth!.schoolId),
      ]);
      res.json({
        rules: rules.map((r) => ({
          eventKey: r.event_key,
          eventLabel: r.event_label,
          description: r.description,
          platformEnabled: Number(r.is_enabled || 0) === 1,
          schoolEnabled: perms.schoolNotifications[r.event_key] !== false,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load notification preferences.' });
    }
  });

  router.put(
    '/whatsapp/notification-preferences',
    requireAuth,
    requirePasswordChanged,
    requirePerm('communication', 'create'),
    async (req: Request, res: Response) => {
      try {
        const prefs = safeJsonObj(req.body?.preferences);
        const now = new Date().toISOString();
        await getOrCreateSchoolPermissions(req.auth!.schoolId);
        await dbExecute(
          `UPDATE whatsapp_school_permissions SET school_notifications_json = ?, updated_by = ?, updated_at = ? WHERE school_id = ?`,
          [JSON.stringify(prefs), req.auth!.user.email, now, req.auth!.schoolId]
        );
        res.json({ ok: true, preferences: prefs });
      } catch (err: any) {
        res.status(500).json({ error: err?.message || 'Failed to save notification preferences.' });
      }
    }
  );

  return router;
}
