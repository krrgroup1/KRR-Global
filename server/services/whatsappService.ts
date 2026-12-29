import crypto from 'crypto';
import { dbExecute, dbQueryAll, dbQueryOne } from '../db.ts';
import { decryptSecret, encryptSecret } from '../security.ts';

export type CredentialSource = 'database' | 'env' | 'none';

export interface EffectiveWhatsappConfig {
  id: string;
  isEnabled: boolean;
  phoneNumberId: string;
  wabaId: string;
  metaAppId: string;
  accessToken: string;
  appSecret: string;
  webhookVerifyToken: string;
  apiVersion: string;
  defaultSenderName: string;
  businessDisplayName: string;
  defaultCountryCode: string;
  connectionStatus: string;
  verifiedPhoneDisplay: string;
  verifiedBusinessName: string;
  qualityRating: string;
  lastVerifiedAt: string | null;
  lastError: string;
  maxRetries: number;
  retryIntervalSeconds: number;
  dailySendLimit: number;
  updatedBy: string;
  updatedAt: string;
  sources: {
    phoneNumberId: CredentialSource;
    wabaId: CredentialSource;
    metaAppId: CredentialSource;
    accessToken: CredentialSource;
    appSecret: CredentialSource;
    webhookVerifyToken: CredentialSource;
  };
  isConfigured: boolean;
}

export interface MetaSendResult {
  ok: boolean;
  metaMessageId?: string;
  errorCode?: string;
  errorMessage?: string;
  retryable: boolean;
  httpStatus: number;
}

export interface RecipientCandidate {
  key: string;
  userId: string | null;
  role: string;
  name: string;
  email: string;
  rawPhone: string;
  phoneE164: string | null;
  department: string;
  classLevelId: string | null;
  classLevelName: string;
  consentStatus: 'opted_in' | 'opted_out' | 'unknown';
  skipReason: '' | 'invalid_phone' | 'opted_out' | 'duplicate';
}

export interface RecipientFilter {
  mode:
    | 'all_parents'
    | 'all_students'
    | 'all_staff'
    | 'all_eligible'
    | 'roles'
    | 'classes'
    | 'departments'
    | 'group'
    | 'individuals';
  roles?: string[];
  classIds?: string[];
  departmentIds?: string[];
  groupId?: string;
  userIds?: string[];
  manualPhones?: Array<{ phone: string; name?: string; role?: string }>;
}

const OPT_OUT_KEYWORDS = new Set([
  'stop',
  'unsubscribe',
  'optout',
  'opt out',
  'arret',
  'arrêt',
  'desabonner',
  'désabonner',
  'cancel',
]);

const OPT_IN_KEYWORDS = new Set(['start', 'resume', 'subscribe', 'optin', 'opt in', 'reprendre']);

function safeJsonArr<T = string>(raw: unknown): T[] {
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

function maskSecret(val: string): string {
  if (!val) return '';
  if (val.length <= 6) return '••••••';
  return `••••${val.slice(-4)}`;
}

function sanitizeApiVersion(v?: string): string {
  const clean = String(v || 'v22.0').trim();
  return /^v\d+\.\d+$/.test(clean) ? clean : 'v22.0';
}

export function normalizePhoneToE164(raw: string | null | undefined, defaultCountryCode = '+237'): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  // Strip common formatting characters
  let cleaned = trimmed.replace(/[\s\-().]/g, '');
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  const ccDigits = String(defaultCountryCode || '+237').replace(/\D/g, '') || '237';

  if (!cleaned.startsWith('+')) {
    const digitsOnly = cleaned.replace(/\D/g, '');
    if (!digitsOnly) return null;
    if (digitsOnly.startsWith(ccDigits) && digitsOnly.length >= ccDigits.length + 7) {
      cleaned = `+${digitsOnly}`;
    } else if (digitsOnly.startsWith('0') && digitsOnly.length >= 8) {
      cleaned = `+${ccDigits}${digitsOnly.slice(1)}`;
    } else if (digitsOnly.length >= 8 && digitsOnly.length <= 10) {
      cleaned = `+${ccDigits}${digitsOnly}`;
    } else if (digitsOnly.length >= 11 && digitsOnly.length <= 15) {
      cleaned = `+${digitsOnly}`;
    } else {
      return null;
    }
  } else {
    cleaned = `+${cleaned.slice(1).replace(/\D/g, '')}`;
  }

  // Strict E.164: + followed by 8–15 digits, first digit non-zero
  if (!/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function isSafeDocumentUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && process.env.NODE_ENV !== 'production') return true;
    return false;
  } catch {
    return false;
  }
}

export function isEncryptionKeyPersistent(): boolean {
  const key = process.env.MASTER_SECRET_KEY || '';
  return key.trim().length >= 16;
}

export async function writeWhatsappAuditLog(entry: {
  schoolId?: string;
  action: string;
  entityType: string;
  entityId: string;
  actorUserId: string;
  actorEmail: string;
  actorRole: string;
  details: string;
  metadata?: Record<string, any>;
}): Promise<void> {
  const now = new Date().toISOString();
  await dbExecute(
    `INSERT INTO whatsapp_audit_logs (
      id, school_id, action, entity_type, entity_id,
      actor_user_id, actor_email, actor_role, details, metadata_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      `waa_${crypto.randomUUID().slice(0, 12)}`,
      entry.schoolId || 'global',
      entry.action,
      entry.entityType,
      entry.entityId,
      entry.actorUserId,
      entry.actorEmail,
      entry.actorRole,
      entry.details,
      JSON.stringify(entry.metadata || {}),
      now,
    ]
  ).catch((err) => {
    console.warn('[WA AUDIT WARN]', err?.message || err);
  });
}

export async function getEffectiveWhatsappConfig(): Promise<EffectiveWhatsappConfig> {
  const row = await dbQueryOne<any>(`SELECT * FROM whatsapp_config WHERE id = 'default'`).catch(() => null);

  const decryptSafe = (enc: string | null | undefined): string => {
    if (!enc) return '';
    try {
      return decryptSecret(enc);
    } catch {
      return '';
    }
  };

  const dbPhoneId = String(row?.phone_number_id || '').trim();
  const dbWabaId = String(row?.waba_id || '').trim();
  const dbAppId = String(row?.meta_app_id || '').trim();
  const dbToken = decryptSafe(row?.encrypted_access_token);
  const dbAppSecret = decryptSafe(row?.encrypted_app_secret);
  const dbVerify = decryptSafe(row?.encrypted_webhook_verify_token);

  const envPhoneId = String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const envWabaId = String(process.env.WHATSAPP_WABA_ID || '').trim();
  const envAppId = String(process.env.WHATSAPP_APP_ID || '').trim();
  const envToken = String(process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const envAppSecret = String(process.env.WHATSAPP_APP_SECRET || '').trim();
  const envVerify = String(process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();

  const pick = (dbVal: string, envVal: string): { value: string; source: CredentialSource } => {
    if (dbVal) return { value: dbVal, source: 'database' };
    if (envVal) return { value: envVal, source: 'env' };
    return { value: '', source: 'none' };
  };

  const phoneNumberId = pick(dbPhoneId, envPhoneId);
  const wabaId = pick(dbWabaId, envWabaId);
  const metaAppId = pick(dbAppId, envAppId);
  const accessToken = pick(dbToken, envToken);
  const appSecret = pick(dbAppSecret, envAppSecret);
  const webhookVerifyToken = pick(dbVerify, envVerify);

  return {
    id: 'default',
    isEnabled: Number(row?.is_enabled || 0) === 1,
    phoneNumberId: phoneNumberId.value,
    wabaId: wabaId.value,
    metaAppId: metaAppId.value,
    accessToken: accessToken.value,
    appSecret: appSecret.value,
    webhookVerifyToken: webhookVerifyToken.value,
    apiVersion: sanitizeApiVersion(row?.api_version || process.env.WHATSAPP_API_VERSION || 'v22.0'),
    defaultSenderName: String(row?.default_sender_name || 'KRR Global'),
    businessDisplayName: String(row?.business_display_name || 'KRR Global School Management'),
    defaultCountryCode: String(row?.default_country_code || '+237'),
    connectionStatus: String(row?.connection_status || 'not_configured'),
    verifiedPhoneDisplay: String(row?.verified_phone_display || ''),
    verifiedBusinessName: String(row?.verified_business_name || ''),
    qualityRating: String(row?.quality_rating || ''),
    lastVerifiedAt: row?.last_verified_at || null,
    lastError: String(row?.last_error || ''),
    maxRetries: Math.max(1, Math.min(8, Number(row?.max_retries || 3))),
    retryIntervalSeconds: Math.max(30, Math.min(3600, Number(row?.retry_interval_seconds || 120))),
    dailySendLimit: Math.max(10, Math.min(100000, Number(row?.daily_send_limit || 2000))),
    updatedBy: String(row?.updated_by || 'system'),
    updatedAt: String(row?.updated_at || ''),
    sources: {
      phoneNumberId: phoneNumberId.source,
      wabaId: wabaId.source,
      metaAppId: metaAppId.source,
      accessToken: accessToken.source,
      appSecret: appSecret.source,
      webhookVerifyToken: webhookVerifyToken.source,
    },
    isConfigured: Boolean(phoneNumberId.value && accessToken.value),
  };
}

export async function getMaskedWhatsappConfig() {
  const cfg = await getEffectiveWhatsappConfig();
  return {
    isEnabled: cfg.isEnabled,
    isConfigured: cfg.isConfigured,
    phoneNumberId: cfg.phoneNumberId,
    wabaId: cfg.wabaId,
    metaAppId: cfg.metaAppId,
    hasAccessToken: Boolean(cfg.accessToken),
    accessTokenMasked: maskSecret(cfg.accessToken),
    hasAppSecret: Boolean(cfg.appSecret),
    appSecretMasked: maskSecret(cfg.appSecret),
    hasWebhookVerifyToken: Boolean(cfg.webhookVerifyToken),
    webhookVerifyTokenMasked: maskSecret(cfg.webhookVerifyToken),
    apiVersion: cfg.apiVersion,
    defaultSenderName: cfg.defaultSenderName,
    businessDisplayName: cfg.businessDisplayName,
    defaultCountryCode: cfg.defaultCountryCode,
    connectionStatus: cfg.connectionStatus,
    verifiedPhoneDisplay: cfg.verifiedPhoneDisplay,
    verifiedBusinessName: cfg.verifiedBusinessName,
    qualityRating: cfg.qualityRating,
    lastVerifiedAt: cfg.lastVerifiedAt,
    lastError: cfg.lastError,
    maxRetries: cfg.maxRetries,
    retryIntervalSeconds: cfg.retryIntervalSeconds,
    dailySendLimit: cfg.dailySendLimit,
    updatedBy: cfg.updatedBy,
    updatedAt: cfg.updatedAt,
    sources: cfg.sources,
    encryptionKeyPersistent: isEncryptionKeyPersistent(),
  };
}

export async function saveWhatsappConfig(
  input: Record<string, any>,
  actor: { id: string; email: string; role: string }
) {
  const now = new Date().toISOString();
  const existing = await dbQueryOne<any>(`SELECT * FROM whatsapp_config WHERE id = 'default'`);

  const encToken =
    typeof input.accessToken === 'string' && input.accessToken.trim()
      ? encryptSecret(input.accessToken.trim())
      : input.clearAccessToken
        ? ''
        : existing?.encrypted_access_token || '';
  const encAppSecret =
    typeof input.appSecret === 'string' && input.appSecret.trim()
      ? encryptSecret(input.appSecret.trim())
      : input.clearAppSecret
        ? ''
        : existing?.encrypted_app_secret || '';
  const encVerify =
    typeof input.webhookVerifyToken === 'string' && input.webhookVerifyToken.trim()
      ? encryptSecret(input.webhookVerifyToken.trim())
      : input.clearWebhookVerifyToken
        ? ''
        : existing?.encrypted_webhook_verify_token || '';

  const phoneNumberId = input.phoneNumberId !== undefined ? String(input.phoneNumberId).trim() : existing?.phone_number_id || '';
  const wabaId = input.wabaId !== undefined ? String(input.wabaId).trim() : existing?.waba_id || '';
  const metaAppId = input.metaAppId !== undefined ? String(input.metaAppId).trim() : existing?.meta_app_id || '';
  const apiVersion = sanitizeApiVersion(input.apiVersion || existing?.api_version || 'v22.0');
  const isEnabled = input.isEnabled !== undefined ? (input.isEnabled ? 1 : 0) : Number(existing?.is_enabled || 0);
  const defaultSenderName = String(input.defaultSenderName ?? existing?.default_sender_name ?? 'KRR Global').trim().slice(0, 80);
  const businessDisplayName = String(input.businessDisplayName ?? existing?.business_display_name ?? 'KRR Global School Management').trim().slice(0, 120);
  const defaultCountryCode = String(input.defaultCountryCode ?? existing?.default_country_code ?? '+237').trim().slice(0, 6) || '+237';
  const maxRetries = Math.max(1, Math.min(8, Number(input.maxRetries ?? existing?.max_retries ?? 3)));
  const retryIntervalSeconds = Math.max(30, Math.min(3600, Number(input.retryIntervalSeconds ?? existing?.retry_interval_seconds ?? 120)));
  const dailySendLimit = Math.max(10, Math.min(100000, Number(input.dailySendLimit ?? existing?.daily_send_limit ?? 2000)));

  const hasMinCreds = Boolean(phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID) && Boolean(encToken || process.env.WHATSAPP_ACCESS_TOKEN);
  const nextStatus = hasMinCreds ? existing?.connection_status || 'pending_verification' : 'not_configured';

  if (existing) {
    await dbExecute(
      `UPDATE whatsapp_config SET
        is_enabled = ?, phone_number_id = ?, waba_id = ?, meta_app_id = ?,
        encrypted_access_token = ?, encrypted_app_secret = ?, encrypted_webhook_verify_token = ?,
        api_version = ?, default_sender_name = ?, business_display_name = ?, default_country_code = ?,
        connection_status = ?, max_retries = ?, retry_interval_seconds = ?, daily_send_limit = ?,
        updated_by = ?, updated_at = ?
       WHERE id = 'default'`,
      [
        isEnabled,
        phoneNumberId,
        wabaId,
        metaAppId,
        encToken,
        encAppSecret,
        encVerify,
        apiVersion,
        defaultSenderName,
        businessDisplayName,
        defaultCountryCode,
        nextStatus,
        maxRetries,
        retryIntervalSeconds,
        dailySendLimit,
        actor.email,
        now,
      ]
    );
  } else {
    await dbExecute(
      `INSERT INTO whatsapp_config (
        id, is_enabled, phone_number_id, waba_id, meta_app_id,
        encrypted_access_token, encrypted_app_secret, encrypted_webhook_verify_token,
        api_version, default_sender_name, business_display_name, default_country_code,
        connection_status, max_retries, retry_interval_seconds, daily_send_limit,
        updated_by, updated_at
      ) VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        isEnabled,
        phoneNumberId,
        wabaId,
        metaAppId,
        encToken,
        encAppSecret,
        encVerify,
        apiVersion,
        defaultSenderName,
        businessDisplayName,
        defaultCountryCode,
        nextStatus,
        maxRetries,
        retryIntervalSeconds,
        dailySendLimit,
        actor.email,
        now,
      ]
    );
  }

  await writeWhatsappAuditLog({
    schoolId: 'global',
    action: 'config_updated',
    entityType: 'whatsapp_config',
    entityId: 'default',
    actorUserId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    details: `Updated WhatsApp Cloud API config (enabled=${isEnabled === 1}, apiVersion=${apiVersion}, tokenUpdated=${Boolean(input.accessToken)})`,
  });

  return getMaskedWhatsappConfig();
}

export function verifyMetaWebhookSignature(
  rawBody: Buffer | string | undefined,
  signatureHeader: string | undefined,
  appSecret: string
): boolean {
  if (!appSecret || !signatureHeader || !rawBody) return false;
  if (!signatureHeader.startsWith('sha256=')) return false;
  const providedHex = signatureHeader.slice(7).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) return false;
  const expectedHex = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex')
    .toLowerCase();
  const a = Buffer.from(providedHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function testWhatsappConnection(): Promise<{
  ok: boolean;
  status: string;
  verifiedPhoneDisplay?: string;
  verifiedBusinessName?: string;
  qualityRating?: string;
  error?: string;
}> {
  const cfg = await getEffectiveWhatsappConfig();
  const now = new Date().toISOString();
  if (!cfg.phoneNumberId || !cfg.accessToken) {
    await dbExecute(
      `UPDATE whatsapp_config SET connection_status = 'not_configured', last_error = ?, updated_at = ? WHERE id = 'default'`,
      ['Missing Phone Number ID or Access Token.', now]
    ).catch(() => {});
    return {
      ok: false,
      status: 'not_configured',
      error: 'Meta WhatsApp Phone Number ID and permanent Access Token are required before testing.',
    };
  }

  try {
    const url = `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}?fields=id,display_phone_number,verified_name,quality_rating,code_verification_status`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15_000),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = data?.error?.message || `Meta Graph API returned HTTP ${res.status}.`;
      await dbExecute(
        `UPDATE whatsapp_config SET connection_status = 'error', last_error = ?, last_verified_at = ?, updated_at = ? WHERE id = 'default'`,
        [errMsg, now, now]
      ).catch(() => {});
      return { ok: false, status: 'error', error: errMsg };
    }

    const phoneDisplay = String(data?.display_phone_number || '');
    const businessName = String(data?.verified_name || '');
    const quality = String(data?.quality_rating || '');
    await dbExecute(
      `UPDATE whatsapp_config SET
        connection_status = 'connected',
        verified_phone_display = ?,
        verified_business_name = ?,
        quality_rating = ?,
        last_error = '',
        last_verified_at = ?,
        updated_at = ?
       WHERE id = 'default'`,
      [phoneDisplay, businessName, quality, now, now]
    ).catch(() => {});

    return {
      ok: true,
      status: 'connected',
      verifiedPhoneDisplay: phoneDisplay,
      verifiedBusinessName: businessName,
      qualityRating: quality,
    };
  } catch (err: any) {
    const msg = err?.message || 'Network error reaching Meta Graph API.';
    await dbExecute(
      `UPDATE whatsapp_config SET connection_status = 'error', last_error = ?, updated_at = ? WHERE id = 'default'`,
      [msg, now]
    ).catch(() => {});
    return { ok: false, status: 'error', error: msg };
  }
}

export async function syncMetaTemplates(actor: { id: string; email: string; role: string }): Promise<{
  ok: boolean;
  syncedCount: number;
  error?: string;
}> {
  const cfg = await getEffectiveWhatsappConfig();
  if (!cfg.wabaId || !cfg.accessToken) {
    return {
      ok: false,
      syncedCount: 0,
      error: 'WhatsApp Business Account ID (WABA ID) and Access Token are required to sync templates from Meta.',
    };
  }

  try {
    const url = `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.wabaId)}/message_templates?fields=id,name,language,category,status,components&limit=100`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(20_000),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        syncedCount: 0,
        error: data?.error?.message || `Meta template sync failed (HTTP ${res.status}).`,
      };
    }

    const items = Array.isArray(data?.data) ? data.data : [];
    const now = new Date().toISOString();
    let synced = 0;

    for (const tpl of items) {
      const metaId = String(tpl.id || '');
      const name = String(tpl.name || '').trim();
      const lang = String(tpl.language || 'en').trim().toLowerCase().slice(0, 10);
      if (!name) continue;
      const category = String(tpl.category || 'UTILITY').toUpperCase();
      const metaStatus = String(tpl.status || 'UNKNOWN').toLowerCase();
      const comps = Array.isArray(tpl.components) ? tpl.components : [];
      const headerComp = comps.find((c: any) => c.type === 'HEADER' && c.format === 'TEXT');
      const bodyComp = comps.find((c: any) => c.type === 'BODY');
      const footerComp = comps.find((c: any) => c.type === 'FOOTER');
      const bodyText = String(bodyComp?.text || '');
      const varMatches = Array.from(bodyText.matchAll(/\{\{(\d+)\}\}/g)).map((m) => `var_${m[1]}`);
      const uniqueVars = Array.from(new Set(varMatches));

      const existing = await dbQueryOne<{ id: string }>(
        `SELECT id FROM whatsapp_templates WHERE meta_template_id = ? OR (source = 'meta' AND name = ? AND language = ?) LIMIT 1`,
        [metaId, name, lang]
      );

      if (existing) {
        await dbExecute(
          `UPDATE whatsapp_templates SET
            category = ?, source = 'meta', meta_template_id = ?, meta_status = ?,
            header_text = ?, body_text = ?, footer_text = ?, variables_json = ?,
            last_synced_at = ?, updated_at = ?
           WHERE id = ?`,
          [
            category,
            metaId,
            metaStatus,
            String(headerComp?.text || ''),
            bodyText,
            String(footerComp?.text || ''),
            JSON.stringify(uniqueVars),
            now,
            now,
            existing.id,
          ]
        );
      } else {
        await dbExecute(
          `INSERT INTO whatsapp_templates (
            id, school_id, name, language, category, source, meta_template_id, meta_status,
            header_text, body_text, footer_text, variables_json, event_key, is_enabled,
            last_synced_at, created_by, created_at, updated_at
          ) VALUES (?, 'global', ?, ?, ?, 'meta', ?, ?, ?, ?, ?, ?, '', 1, ?, ?, ?, ?)`,
          [
            `watpl_meta_${crypto.randomUUID().slice(0, 10)}`,
            name,
            lang,
            category,
            metaId,
            metaStatus,
            String(headerComp?.text || ''),
            bodyText,
            String(footerComp?.text || ''),
            JSON.stringify(uniqueVars),
            now,
            actor.email,
            now,
            now,
          ]
        );
      }
      synced++;
    }

    await writeWhatsappAuditLog({
      schoolId: 'global',
      action: 'templates_synced_from_meta',
      entityType: 'whatsapp_templates',
      entityId: cfg.wabaId,
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      details: `Synced ${synced} templates from Meta WABA ${cfg.wabaId}.`,
    });

    return { ok: true, syncedCount: synced };
  } catch (err: any) {
    return { ok: false, syncedCount: 0, error: err?.message || 'Network error syncing Meta templates.' };
  }
}

export async function sendMetaCloudMessage(params: {
  to: string;
  type: 'text' | 'template' | 'document';
  text?: string;
  templateName?: string;
  templateLanguage?: string;
  templateVars?: string[];
  documentUrl?: string;
  documentName?: string;
  caption?: string;
  configOverride?: EffectiveWhatsappConfig;
}): Promise<MetaSendResult> {
  const cfg = params.configOverride || (await getEffectiveWhatsappConfig());
  if (!cfg.isConfigured) {
    return {
      ok: false,
      errorCode: 'WHATSAPP_NOT_CONFIGURED',
      errorMessage: 'Meta WhatsApp Cloud API credentials are not configured.',
      retryable: false,
      httpStatus: 503,
    };
  }
  const normalizedTo = normalizePhoneToE164(params.to, cfg.defaultCountryCode);
  if (!normalizedTo) {
    return {
      ok: false,
      errorCode: 'INVALID_PHONE',
      errorMessage: `Invalid E.164 WhatsApp phone number: ${params.to}`,
      retryable: false,
      httpStatus: 400,
    };
  }

  // Meta expects digits without leading '+'
  const metaTo = normalizedTo.slice(1);
  let payload: Record<string, any>;

  if (params.type === 'template') {
    if (!params.templateName) {
      return { ok: false, errorCode: 'MISSING_TEMPLATE', errorMessage: 'Template name is required.', retryable: false, httpStatus: 400 };
    }
    const vars = Array.isArray(params.templateVars) ? params.templateVars : [];
    const components: any[] = [];
    if (vars.length > 0) {
      components.push({
        type: 'body',
        parameters: vars.map((v) => ({ type: 'text', text: String(v ?? '').slice(0, 1024) })),
      });
    }
    payload = {
      messaging_product: 'whatsapp',
      to: metaTo,
      type: 'template',
      template: {
        name: params.templateName,
        language: { code: params.templateLanguage || 'en' },
        ...(components.length > 0 ? { components } : {}),
      },
    };
  } else if (params.type === 'document') {
    if (!params.documentUrl || !isSafeDocumentUrl(params.documentUrl)) {
      return {
        ok: false,
        errorCode: 'INVALID_DOCUMENT_URL',
        errorMessage: 'A publicly accessible HTTPS document URL is required for WhatsApp attachments.',
        retryable: false,
        httpStatus: 400,
      };
    }
    payload = {
      messaging_product: 'whatsapp',
      to: metaTo,
      type: 'document',
      document: {
        link: params.documentUrl,
        filename: (params.documentName || 'document.pdf').slice(0, 120),
        caption: (params.caption || params.text || '').slice(0, 1024),
      },
    };
  } else {
    payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: metaTo,
      type: 'text',
      text: {
        preview_url: false,
        body: String(params.text || '').slice(0, 4096),
      },
    };
  }

  try {
    const url = `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const code = String(data?.error?.code || res.status);
      const message = String(data?.error?.message || `Meta Graph API error HTTP ${res.status}`);
      const retryable = res.status === 429 || res.status >= 500 || code === '130429' || code === '80007' || code === '131056';
      return {
        ok: false,
        errorCode: code,
        errorMessage: message,
        retryable,
        httpStatus: res.status,
      };
    }

    const metaMessageId = String(data?.messages?.[0]?.id || '');
    return {
      ok: true,
      metaMessageId,
      retryable: false,
      httpStatus: res.status,
    };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      errorMessage: err?.message || 'Network timeout contacting Meta WhatsApp Cloud API.',
      retryable: true,
      httpStatus: 503,
    };
  }
}

export async function getConsentStatus(
  schoolId: string,
  phoneE164: string
): Promise<'opted_in' | 'opted_out' | 'unknown'> {
  const row = await dbQueryOne<{ consent_status: string; school_id: string }>(
    `SELECT consent_status, school_id FROM whatsapp_consents
     WHERE phone_e164 = ? AND school_id IN (?, 'global')
     ORDER BY CASE WHEN school_id = ? THEN 0 ELSE 1 END, updated_at DESC
     LIMIT 1`,
    [phoneE164, schoolId, schoolId]
  ).catch(() => null);
  if (!row) return 'unknown';
  if (row.consent_status === 'opted_out') return 'opted_out';
  if (row.consent_status === 'opted_in') return 'opted_in';
  return 'unknown';
}

export async function upsertConsent(params: {
  schoolId: string;
  phone: string;
  consentStatus: 'opted_in' | 'opted_out';
  userId?: string | null;
  role?: string;
  displayName?: string;
  source?: string;
  optOutReason?: string;
  updatedBy?: string;
  defaultCountryCode?: string;
}) {
  const phoneE164 = normalizePhoneToE164(params.phone, params.defaultCountryCode || '+237');
  if (!phoneE164) throw new Error('Invalid phone number for WhatsApp consent record.');
  const now = new Date().toISOString();
  const id = `wac_${crypto.randomUUID().slice(0, 12)}`;
  const optedInAt = params.consentStatus === 'opted_in' ? now : null;
  const optedOutAt = params.consentStatus === 'opted_out' ? now : null;

  await dbExecute(
    `INSERT INTO whatsapp_consents (
      id, school_id, phone_e164, user_id, role, display_name,
      consent_status, source, opted_in_at, opted_out_at, opt_out_reason, updated_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (school_id, phone_e164) DO UPDATE SET
      consent_status = excluded.consent_status,
      user_id = COALESCE(excluded.user_id, whatsapp_consents.user_id),
      role = CASE WHEN excluded.role <> '' THEN excluded.role ELSE whatsapp_consents.role END,
      display_name = CASE WHEN excluded.display_name <> '' THEN excluded.display_name ELSE whatsapp_consents.display_name END,
      source = excluded.source,
      opted_in_at = COALESCE(excluded.opted_in_at, whatsapp_consents.opted_in_at),
      opted_out_at = excluded.opted_out_at,
      opt_out_reason = excluded.opt_out_reason,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at`,
    [
      id,
      params.schoolId || 'global',
      phoneE164,
      params.userId || null,
      params.role || '',
      params.displayName || '',
      params.consentStatus,
      params.source || 'admin',
      optedInAt,
      optedOutAt,
      params.optOutReason || '',
      params.updatedBy || 'system',
      now,
    ]
  );
  return { schoolId: params.schoolId || 'global', phoneE164, consentStatus: params.consentStatus };
}

export async function getOrCreateSchoolPermissions(schoolId: string) {
  const row = await dbQueryOne<any>(
    `SELECT * FROM whatsapp_school_permissions WHERE school_id = ?`,
    [schoolId]
  ).catch(() => null);
  const today = new Date().toISOString().slice(0, 10);
  if (row) {
    const sentToday = row.sent_today_date === today ? Number(row.sent_today_count || 0) : 0;
    return {
      schoolId: row.school_id,
      isEnabled: Number(row.is_enabled || 0) === 1,
      allowBulk: Number(row.allow_bulk || 0) === 1,
      allowScheduled: Number(row.allow_scheduled || 0) === 1,
      allowDocuments: Number(row.allow_documents || 0) === 1,
      allowedRoles: safeJsonArr<string>(row.allowed_roles_json),
      dailyLimit: Number(row.daily_limit || 500),
      sentTodayCount: sentToday,
      sentTodayDate: today,
      schoolNotifications: safeJsonObj(row.school_notifications_json),
      updatedBy: String(row.updated_by || 'system'),
      updatedAt: String(row.updated_at || ''),
    };
  }
  const defaults = {
    schoolId,
    isEnabled: true,
    allowBulk: true,
    allowScheduled: true,
    allowDocuments: true,
    allowedRoles: ['super_admin', 'school_admin', 'principal', 'vice_principal', 'bursar', 'school_secretary'],
    dailyLimit: 500,
    sentTodayCount: 0,
    sentTodayDate: today,
    schoolNotifications: {} as Record<string, boolean>,
    updatedBy: 'default_policy',
    updatedAt: new Date().toISOString(),
  };
  await dbExecute(
    `INSERT INTO whatsapp_school_permissions (
      school_id, is_enabled, allow_bulk, allow_scheduled, allow_documents,
      allowed_roles_json, daily_limit, sent_today_count, sent_today_date,
      school_notifications_json, updated_by, updated_at
    ) VALUES (?, 1, 1, 1, 1, ?, 500, 0, ?, '{}', 'default_policy', ?)
    ON CONFLICT (school_id) DO NOTHING`,
    [schoolId, JSON.stringify(defaults.allowedRoles), today, defaults.updatedAt]
  ).catch(() => {});
  return defaults;
}

export async function resolveSchoolRecipients(
  schoolId: string,
  filter: RecipientFilter,
  defaultCountryCode = '+237'
): Promise<{
  recipients: RecipientCandidate[];
  validRecipients: RecipientCandidate[];
  summary: {
    totalMatched: number;
    validCount: number;
    invalidPhoneCount: number;
    optedOutCount: number;
    duplicateCount: number;
  };
}> {
  const cfgCc = defaultCountryCode || '+237';
  let effectiveFilter: RecipientFilter = { ...filter };
  let groupMemberIds: string[] = [];

  if (filter.mode === 'group' && filter.groupId) {
    const grp = await dbQueryOne<any>(
      `SELECT * FROM whatsapp_recipient_groups WHERE id = ? AND school_id = ?`,
      [filter.groupId, schoolId]
    );
    if (!grp) {
      return {
        recipients: [],
        validRecipients: [],
        summary: { totalMatched: 0, validCount: 0, invalidPhoneCount: 0, optedOutCount: 0, duplicateCount: 0 },
      };
    }
    const gRoles = safeJsonArr<string>(grp.filter_roles_json);
    const gClasses = safeJsonArr<string>(grp.filter_class_ids_json);
    const gDepts = safeJsonArr<string>(grp.filter_department_ids_json);
    groupMemberIds = safeJsonArr<string>(grp.member_ids_json);
    effectiveFilter = {
      mode: 'all_eligible',
      roles: gRoles.length ? gRoles : undefined,
      classIds: gClasses.length ? gClasses : undefined,
      departmentIds: gDepts.length ? gDepts : undefined,
      userIds: groupMemberIds.length ? groupMemberIds : undefined,
    };
  }

  // Pull directory records strictly scoped to schoolId (NO users.phone — phone lives in staff, guardians, students)
  const [staffRows, guardianRows, studentRows, classLevels, departments, consents] = await Promise.all([
    dbQueryAll<any>(
      `SELECT s.id as staff_id, s.full_name, s.email, s.phone, s.duty_post_code, s.department, s.category,
              u.id as user_id, u.role as user_role, u.display_name
       FROM staff s
       LEFT JOIN users u ON u.school_id = s.school_id AND (u.linked_staff_id = s.id OR LOWER(u.email) = LOWER(s.email))
       WHERE s.school_id = ? AND s.status = 'active' AND s.is_archived = 0`,
      [schoolId]
    ).catch(() => []),
    dbQueryAll<any>(
      `SELECT g.id as guardian_id, g.full_name, g.email, g.phone, g.user_id,
              u.id as resolved_user_id,
              st.current_class_level_id as class_level_id
       FROM guardians g
       LEFT JOIN users u ON u.school_id = g.school_id AND (u.id = g.user_id OR u.linked_guardian_id = g.id OR LOWER(u.email) = LOWER(g.email))
       LEFT JOIN student_guardians sg ON sg.school_id = g.school_id AND sg.guardian_id = g.id
       LEFT JOIN students st ON st.school_id = g.school_id AND st.id = sg.student_id AND st.status = 'active'
       WHERE g.school_id = ?`,
      [schoolId]
    ).catch(() => []),
    dbQueryAll<any>(
      `SELECT st.id as student_id, st.first_name, st.last_name, st.email, st.phone,
              st.current_class_level_id as class_level_id, st.user_id,
              u.id as resolved_user_id
       FROM students st
       LEFT JOIN users u ON u.school_id = st.school_id AND (u.id = st.user_id OR u.linked_student_id = st.id)
       WHERE st.school_id = ? AND st.status = 'active'`,
      [schoolId]
    ).catch(() => []),
    dbQueryAll<{ id: string; name: string }>(
      `SELECT id, name FROM class_levels WHERE school_id = ?`,
      [schoolId]
    ).catch(() => []),
    dbQueryAll<{ id: string; name: string; code: string }>(
      `SELECT id, name, code FROM departments WHERE school_id = ?`,
      [schoolId]
    ).catch(() => []),
    dbQueryAll<{ phone_e164: string; consent_status: string; school_id: string }>(
      `SELECT phone_e164, consent_status, school_id FROM whatsapp_consents WHERE school_id IN (?, 'global')`,
      [schoolId]
    ).catch(() => []),
  ]);

  const classMap = new Map<string, string>(
    classLevels.map((c) => [String(c.id), String(c.name)] as [string, string])
  );
  const deptLookup = new Set<string>();
  if (effectiveFilter.departmentIds?.length) {
    const wanted = new Set(effectiveFilter.departmentIds.map((d) => String(d).toLowerCase()));
    for (const d of departments) {
      if (wanted.has(d.id.toLowerCase()) || wanted.has(d.name.toLowerCase()) || wanted.has(d.code.toLowerCase())) {
        deptLookup.add(d.id.toLowerCase());
        deptLookup.add(d.name.toLowerCase());
        deptLookup.add(d.code.toLowerCase());
      }
    }
    for (const w of wanted) deptLookup.add(w);
  }

  const consentMap = new Map<string, 'opted_in' | 'opted_out'>();
  // Global first, then school-specific overrides
  for (const c of consents.filter((x) => x.school_id === 'global')) {
    if (c.consent_status === 'opted_out' || c.consent_status === 'opted_in') {
      consentMap.set(c.phone_e164, c.consent_status);
    }
  }
  for (const c of consents.filter((x) => x.school_id === schoolId)) {
    if (c.consent_status === 'opted_out' || c.consent_status === 'opted_in') {
      consentMap.set(c.phone_e164, c.consent_status);
    }
  }

  const rawPool: Array<Omit<RecipientCandidate, 'phoneE164' | 'consentStatus' | 'skipReason'>> = [];

  for (const s of staffRows) {
    const role = String(s.duty_post_code || s.user_role || 'staff');
    rawPool.push({
      key: `staff:${s.staff_id}`,
      userId: s.user_id || null,
      role,
      name: String(s.full_name || s.display_name || 'Staff Member'),
      email: String(s.email || ''),
      rawPhone: String(s.phone || ''),
      department: String(s.department || ''),
      classLevelId: null,
      classLevelName: '',
    });
  }
  for (const g of guardianRows) {
    rawPool.push({
      key: `guardian:${g.guardian_id}:${g.class_level_id || ''}`,
      userId: g.resolved_user_id || g.user_id || null,
      role: 'guardian',
      name: String(g.full_name || 'Parent / Guardian'),
      email: String(g.email || ''),
      rawPhone: String(g.phone || ''),
      department: '',
      classLevelId: g.class_level_id || null,
      classLevelName: g.class_level_id ? classMap.get(g.class_level_id) || '' : '',
    });
  }
  for (const st of studentRows) {
    rawPool.push({
      key: `student:${st.student_id}`,
      userId: st.resolved_user_id || st.user_id || null,
      role: 'student',
      name: `${st.first_name || ''} ${st.last_name || ''}`.trim() || 'Student',
      email: String(st.email || ''),
      rawPhone: String(st.phone || ''),
      department: '',
      classLevelId: st.class_level_id || null,
      classLevelName: st.class_level_id ? classMap.get(st.class_level_id) || '' : '',
    });
  }

  const roleSet = new Set((effectiveFilter.roles || []).map((r) => r.toLowerCase()));
  const classSet = new Set(effectiveFilter.classIds || []);
  const userSet = new Set(effectiveFilter.userIds || []);
  const isStaffRole = (r: string) => r !== 'guardian' && r !== 'student';

  const matched = rawPool.filter((c) => {
    const mode = filter.mode === 'group' ? 'all_eligible' : filter.mode;
    if (mode === 'all_parents') return c.role === 'guardian';
    if (mode === 'all_students') return c.role === 'student';
    if (mode === 'all_staff') return isStaffRole(c.role);
    if (mode === 'roles') return roleSet.has(c.role.toLowerCase());
    if (mode === 'classes') return Boolean(c.classLevelId && classSet.has(c.classLevelId));
    if (mode === 'departments') {
      return isStaffRole(c.role) && deptLookup.has(c.department.toLowerCase());
    }
    if (mode === 'individuals') {
      return Boolean(c.userId && userSet.has(c.userId)) || userSet.has(c.key);
    }
    // Group or all_eligible with optional sub-filters
    const hasSub = roleSet.size > 0 || classSet.size > 0 || deptLookup.size > 0 || userSet.size > 0;
    if (!hasSub) return true;
    return (
      (roleSet.size > 0 && roleSet.has(c.role.toLowerCase())) ||
      (classSet.size > 0 && Boolean(c.classLevelId && classSet.has(c.classLevelId))) ||
      (deptLookup.size > 0 && isStaffRole(c.role) && deptLookup.has(c.department.toLowerCase())) ||
      (userSet.size > 0 && (Boolean(c.userId && userSet.has(c.userId)) || userSet.has(c.key)))
    );
  });

  if (Array.isArray(filter.manualPhones)) {
    for (const m of filter.manualPhones) {
      if (!m?.phone) continue;
      matched.push({
        key: `manual:${m.phone}`,
        userId: null,
        role: m.role || 'custom',
        name: m.name || 'Recipient',
        email: '',
        rawPhone: String(m.phone),
        department: '',
        classLevelId: null,
        classLevelName: '',
      });
    }
  }

  const seenPhones = new Set<string>();
  const recipients: RecipientCandidate[] = [];
  let validCount = 0;
  let invalidPhoneCount = 0;
  let optedOutCount = 0;
  let duplicateCount = 0;

  for (const cand of matched) {
    const phoneE164 = normalizePhoneToE164(cand.rawPhone, cfgCc);
    if (!phoneE164) {
      invalidPhoneCount++;
      recipients.push({ ...cand, phoneE164: null, consentStatus: 'unknown', skipReason: 'invalid_phone' });
      continue;
    }
    if (seenPhones.has(phoneE164)) {
      duplicateCount++;
      recipients.push({ ...cand, phoneE164, consentStatus: consentMap.get(phoneE164) || 'unknown', skipReason: 'duplicate' });
      continue;
    }
    seenPhones.add(phoneE164);
    const consentStatus = consentMap.get(phoneE164) || 'unknown';
    if (consentStatus === 'opted_out') {
      optedOutCount++;
      recipients.push({ ...cand, phoneE164, consentStatus, skipReason: 'opted_out' });
      continue;
    }
    validCount++;
    recipients.push({ ...cand, phoneE164, consentStatus, skipReason: '' });
  }

  return {
    recipients,
    validRecipients: recipients.filter((r) => !r.skipReason && r.phoneE164),
    summary: {
      totalMatched: matched.length,
      validCount,
      invalidPhoneCount,
      optedOutCount,
      duplicateCount,
    },
  };
}

export function renderPersonalizedText(template: string, vars: Record<string, string>): string {
  return String(template || '').replace(/\{\{(\w+)\}\}/g, (_match, key) => {
    return vars[key] !== undefined ? String(vars[key]) : '';
  });
}

export async function recomputeCampaignCounters(campaignId: string | null | undefined): Promise<void> {
  if (!campaignId) return;
  const stats = await dbQueryOne<any>(
    `SELECT
       COUNT(*) as total,
       SUM(CASE WHEN status IN ('accepted','sent','delivered','read') THEN 1 ELSE 0 END) as accepted_cnt,
       SUM(CASE WHEN status IN ('delivered','read') THEN 1 ELSE 0 END) as delivered_cnt,
       SUM(CASE WHEN status = 'read' THEN 1 ELSE 0 END) as read_cnt,
       SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_cnt,
       SUM(CASE WHEN status IN ('skipped','cancelled') THEN 1 ELSE 0 END) as skipped_cnt,
       SUM(CASE WHEN status IN ('queued','scheduled','processing') THEN 1 ELSE 0 END) as pending_cnt
     FROM whatsapp_messages WHERE campaign_id = ?`,
    [campaignId]
  ).catch(() => null);

  if (!stats) return;
  const pending = Number(stats.pending_cnt || 0);
  const failed = Number(stats.failed_cnt || 0);
  const accepted = Number(stats.accepted_cnt || 0);
  const camp = await dbQueryOne<{ status: string }>(
    `SELECT status FROM whatsapp_campaigns WHERE id = ?`,
    [campaignId]
  ).catch(() => null);
  let nextStatus = camp?.status || 'queued';
  if (nextStatus !== 'cancelled') {
    if (pending > 0) {
      nextStatus = accepted > 0 ? 'processing' : nextStatus === 'scheduled' ? 'scheduled' : 'queued';
    } else if (accepted === 0 && failed > 0) {
      nextStatus = 'failed';
    } else if (accepted > 0 && failed > 0) {
      nextStatus = 'partial';
    } else {
      nextStatus = 'completed';
    }
  }

  await dbExecute(
    `UPDATE whatsapp_campaigns SET
      accepted_count = ?, delivered_count = ?, read_count = ?,
      failed_count = ?, skipped_count = ?, status = ?, updated_at = ?
     WHERE id = ?`,
    [
      accepted,
      Number(stats.delivered_cnt || 0),
      Number(stats.read_cnt || 0),
      failed,
      Number(stats.skipped_cnt || 0),
      nextStatus,
      new Date().toISOString(),
      campaignId,
    ]
  ).catch(() => {});
}

export async function enqueueWhatsappCampaign(params: {
  schoolId: string;
  schoolName: string;
  title: string;
  category: string;
  notificationEventKey?: string;
  filter: RecipientFilter;
  templateId?: string;
  messageBody: string;
  documentUrl?: string;
  documentName?: string;
  documentMimeType?: string;
  scheduledAt?: string | null;
  actor: { id: string; email: string; name: string; role: string };
  bypassQuotaCheck?: boolean;
}) {
  const cfg = await getEffectiveWhatsappConfig();
  const perms = await getOrCreateSchoolPermissions(params.schoolId);

  if (!perms.isEnabled) {
    const err: any = new Error('WhatsApp messaging is currently disabled for this school by the Platform Super Administrator.');
    err.status = 403;
    throw err;
  }

  const isScheduled = Boolean(params.scheduledAt && new Date(params.scheduledAt).getTime() > Date.now() + 15_000);
  if (isScheduled && !perms.allowScheduled) {
    const err: any = new Error('Scheduled WhatsApp messaging is disabled for this school.');
    err.status = 403;
    throw err;
  }
  if (params.documentUrl && !perms.allowDocuments) {
    const err: any = new Error('Document/PDF attachments via WhatsApp are disabled for this school.');
    err.status = 403;
    throw err;
  }
  if (params.documentUrl && !isSafeDocumentUrl(params.documentUrl)) {
    const err: any = new Error('Document URL must be a valid public HTTPS link.');
    err.status = 400;
    throw err;
  }

  let templateRow: any = null;
  if (params.templateId) {
    templateRow = await dbQueryOne<any>(
      `SELECT * FROM whatsapp_templates WHERE id = ? AND (school_id = 'global' OR school_id = ?) AND is_enabled = 1`,
      [params.templateId, params.schoolId]
    );
    if (!templateRow) {
      const err: any = new Error('Selected WhatsApp template was not found or is disabled.');
      err.status = 400;
      throw err;
    }
  }

  const resolved = await resolveSchoolRecipients(params.schoolId, params.filter, cfg.defaultCountryCode);
  if (resolved.validRecipients.length > 1 && !perms.allowBulk) {
    const err: any = new Error('Bulk WhatsApp messaging is disabled for this school.');
    err.status = 403;
    throw err;
  }
  if (resolved.validRecipients.length === 0) {
    const err: any = new Error('No eligible recipients with valid, non-opted-out WhatsApp numbers matched your selection.');
    err.status = 400;
    throw err;
  }

  if (!params.bypassQuotaCheck && perms.sentTodayCount + resolved.validRecipients.length > perms.dailyLimit) {
    const err: any = new Error(
      `Daily WhatsApp send quota exceeded (${perms.sentTodayCount}/${perms.dailyLimit} used today; attempting ${resolved.validRecipients.length}).`
    );
    err.status = 429;
    throw err;
  }

  const now = new Date().toISOString();
  const campaignId = `wacamp_${crypto.randomUUID().slice(0, 12)}`;
  const initialStatus = isScheduled ? 'scheduled' : 'queued';
  const schedIso = isScheduled ? new Date(params.scheduledAt!).toISOString() : null;
  const skippedFromFilter = resolved.summary.invalidPhoneCount + resolved.summary.optedOutCount;

  await dbExecute(
    `INSERT INTO whatsapp_campaigns (
      id, school_id, title, category, notification_event_key, target_mode, target_filter_json,
      template_id, message_body, document_url, document_name, document_mime_type,
      status, scheduled_at, total_recipients, accepted_count, delivered_count, read_count,
      failed_count, skipped_count, created_by_user_id, created_by_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, ?, ?, ?)`,
    [
      campaignId,
      params.schoolId,
      params.title.trim().slice(0, 140),
      params.category || 'announcement',
      params.notificationEventKey || '',
      params.filter.mode,
      JSON.stringify(params.filter),
      templateRow?.id || '',
      params.messageBody.trim(),
      params.documentUrl || '',
      params.documentName || '',
      params.documentMimeType || '',
      initialStatus,
      schedIso,
      resolved.validRecipients.length,
      skippedFromFilter,
      params.actor.id,
      params.actor.name || params.actor.email,
      now,
      now,
    ]
  );

  // Only send as Meta template if template truly came from Meta and is approved!
  const useMetaTemplate = Boolean(
    templateRow && templateRow.source === 'meta' && String(templateRow.meta_status || '').toLowerCase() === 'approved'
  );

  for (const r of resolved.validRecipients) {
    const varsObj = {
      recipient_name: r.name,
      school_name: params.schoolName,
      role: r.role.replace(/_/g, ' '),
      class_name: r.classLevelName,
      department: r.department,
      date: new Date().toISOString().slice(0, 10),
    };
    const rendered = renderPersonalizedText(params.messageBody || templateRow?.body_text || '', varsObj);
    const tplVarNames = useMetaTemplate ? safeJsonArr<string>(templateRow?.variables_json) : [];
    const tplVarValues = useMetaTemplate
      ? tplVarNames.map((vn, i) => varsObj[vn as keyof typeof varsObj] || (i === 0 ? r.name : i === 1 ? params.schoolName : rendered.slice(0, 200)))
      : [];
    const messageType = useMetaTemplate ? 'template' : params.documentUrl ? 'document' : 'text';
    const idempotencyKey = crypto
      .createHash('sha256')
      .update(`${campaignId}:${r.phoneE164}:${params.schoolId}`)
      .digest('hex')
      .slice(0, 32);

    await dbExecute(
      `INSERT INTO whatsapp_messages (
        id, school_id, campaign_id, conversation_id, direction, category, notification_event_key,
        recipient_user_id, recipient_role, recipient_name, recipient_phone,
        message_type, template_name, template_language, template_vars_json,
        body_text, document_url, document_name, idempotency_key,
        status, attempt_count, max_attempts, next_retry_at, scheduled_at,
        ai_generated, created_by_user_id, created_at, updated_at
      ) VALUES (?, ?, ?, NULL, 'outbound', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 0, ?, ?, ?)
      ON CONFLICT (idempotency_key) DO NOTHING`,
      [
        `wamsg_${crypto.randomUUID().slice(0, 12)}`,
        params.schoolId,
        campaignId,
        params.category || 'announcement',
        params.notificationEventKey || '',
        r.userId,
        r.role,
        r.name,
        r.phoneE164!,
        messageType,
        useMetaTemplate ? templateRow.name : '',
        useMetaTemplate ? templateRow.language : 'en',
        JSON.stringify(tplVarValues),
        rendered,
        params.documentUrl || '',
        params.documentName || '',
        idempotencyKey,
        initialStatus,
        cfg.maxRetries,
        schedIso || now,
        schedIso,
        params.actor.id,
        now,
        now,
      ]
    );
  }

  await writeWhatsappAuditLog({
    schoolId: params.schoolId,
    action: isScheduled ? 'campaign_scheduled' : 'campaign_queued',
    entityType: 'whatsapp_campaign',
    entityId: campaignId,
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
    actorRole: params.actor.role,
    details: `${isScheduled ? 'Scheduled' : 'Queued'} "${params.title}" for ${resolved.validRecipients.length} eligible recipient(s) (${skippedFromFilter} skipped).`,
    metadata: {
      templateSource: templateRow?.source || 'none',
      templateMetaStatus: templateRow?.meta_status || 'none',
      usedMetaTemplate: useMetaTemplate,
      scheduledAt: schedIso,
    },
  });

  // If immediate and platform is configured & enabled, kick off first batch right away (honestly reporting real statuses)
  let dispatchResult = null;
  if (!isScheduled && cfg.isConfigured && cfg.isEnabled && resolved.validRecipients.length <= 20) {
    dispatchResult = await processWhatsappQueueBatch(20).catch(() => null);
  }

  const savedCampaign = await dbQueryOne<any>(`SELECT * FROM whatsapp_campaigns WHERE id = ?`, [campaignId]);
  return {
    campaign: savedCampaign,
    recipientSummary: resolved.summary,
    usedMetaTemplate: useMetaTemplate,
    platformReady: cfg.isConfigured && cfg.isEnabled,
    dispatchResult,
  };
}

export async function processWhatsappQueueBatch(limit = 25): Promise<{
  processed: number;
  accepted: number;
  failed: number;
  retrying: number;
  skippedReason?: string;
}> {
  const cfg = await getEffectiveWhatsappConfig();
  if (!cfg.isConfigured || !cfg.isEnabled) {
    return {
      processed: 0,
      accepted: 0,
      failed: 0,
      retrying: 0,
      skippedReason: !cfg.isConfigured ? 'not_configured' : 'disabled',
    };
  }

  const now = new Date().toISOString();
  const dueRows = await dbQueryAll<any>(
    `SELECT * FROM whatsapp_messages
     WHERE direction = 'outbound'
       AND status IN ('queued', 'scheduled', 'failed')
       AND attempt_count < max_attempts
       AND (next_retry_at IS NULL OR next_retry_at <= ?)
       AND (scheduled_at IS NULL OR scheduled_at <= ?)
       AND (status <> 'failed' OR failure_code IN ('NETWORK_ERROR', '429', '130429', '80007', '131056', '500', '502', '503', '504'))
     ORDER BY created_at ASC
     LIMIT ?`,
    [now, now, Math.max(1, Math.min(100, limit))]
  ).catch(() => []);

  let accepted = 0;
  let failed = 0;
  let retrying = 0;
  const touchedCampaigns = new Set<string>();
  const today = now.slice(0, 10);

  for (const row of dueRows) {
    // Re-check opt-out immediately before sending
    const consent = await getConsentStatus(row.school_id || 'global', row.recipient_phone);
    if (consent === 'opted_out') {
      await dbExecute(
        `UPDATE whatsapp_messages SET status = 'skipped', failure_code = 'OPTED_OUT', failure_reason = 'Recipient opted out before send.', updated_at = ? WHERE id = ?`,
        [new Date().toISOString(), row.id]
      );
      if (row.campaign_id) touchedCampaigns.add(row.campaign_id);
      continue;
    }

    const attempts = Number(row.attempt_count || 0) + 1;
    await dbExecute(
      `UPDATE whatsapp_messages SET status = 'processing', attempt_count = ?, updated_at = ? WHERE id = ?`,
      [attempts, new Date().toISOString(), row.id]
    );

    const res = await sendMetaCloudMessage({
      to: row.recipient_phone,
      type: row.message_type === 'template' ? 'template' : row.message_type === 'document' ? 'document' : 'text',
      text: row.body_text,
      templateName: row.template_name || undefined,
      templateLanguage: row.template_language || 'en',
      templateVars: safeJsonArr<string>(row.template_vars_json),
      documentUrl: row.document_url || undefined,
      documentName: row.document_name || undefined,
      configOverride: cfg,
    });

    const ts = new Date().toISOString();
    if (res.ok) {
      accepted++;
      await dbExecute(
        `UPDATE whatsapp_messages SET
          status = 'accepted', meta_message_id = ?, failure_code = '', failure_reason = '',
          accepted_at = ?, sent_at = ?, next_retry_at = NULL, updated_at = ?
         WHERE id = ?`,
        [res.metaMessageId || '', ts, ts, ts, row.id]
      );
      if (row.school_id && row.school_id !== 'global') {
        await dbExecute(
          `UPDATE whatsapp_school_permissions SET
            sent_today_count = CASE WHEN sent_today_date = ? THEN sent_today_count + 1 ELSE 1 END,
            sent_today_date = ?, updated_at = ?
           WHERE school_id = ?`,
          [today, today, ts, row.school_id]
        ).catch(() => {});
      }
    } else {
      const canRetry = res.retryable && attempts < Number(row.max_attempts || cfg.maxRetries);
      const backoffSec = cfg.retryIntervalSeconds * Math.pow(2, attempts - 1);
      const nextRetry = canRetry ? new Date(Date.now() + backoffSec * 1000).toISOString() : null;
      if (canRetry) retrying++;
      else failed++;

      await dbExecute(
        `UPDATE whatsapp_messages SET
          status = 'failed', failure_code = ?, failure_reason = ?,
          next_retry_at = ?, failed_at = ?, updated_at = ?
         WHERE id = ?`,
        [res.errorCode || 'META_ERROR', res.errorMessage || 'Send failed', nextRetry, ts, ts, row.id]
      );
    }

    if (row.campaign_id) touchedCampaigns.add(row.campaign_id);
  }

  for (const cid of touchedCampaigns) {
    await recomputeCampaignCounters(cid);
  }

  return {
    processed: dueRows.length,
    accepted,
    failed,
    retrying,
  };
}

export async function retrySingleWhatsappMessage(
  messageId: string,
  actor: { id: string; email: string; role: string }
) {
  const row = await dbQueryOne<any>(`SELECT * FROM whatsapp_messages WHERE id = ?`, [messageId]);
  if (!row) {
    const err: any = new Error('Message record not found.');
    err.status = 404;
    throw err;
  }
  const now = new Date().toISOString();
  await dbExecute(
    `UPDATE whatsapp_messages SET status = 'queued', attempt_count = 0, failure_code = '', failure_reason = '', next_retry_at = ?, updated_at = ? WHERE id = ?`,
    [now, now, messageId]
  );
  await writeWhatsappAuditLog({
    schoolId: row.school_id || 'global',
    action: 'message_retried',
    entityType: 'whatsapp_message',
    entityId: messageId,
    actorUserId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    details: `Manually requeued WhatsApp message to ${row.recipient_phone}.`,
  });
  return processWhatsappQueueBatch(5);
}

export async function cancelScheduledCampaign(
  schoolId: string,
  campaignId: string,
  actor: { id: string; email: string; role: string }
) {
  const camp = await dbQueryOne<any>(
    `SELECT * FROM whatsapp_campaigns WHERE id = ? AND school_id = ?`,
    [campaignId, schoolId]
  );
  if (!camp) {
    const err: any = new Error('Campaign not found for this school.');
    err.status = 404;
    throw err;
  }
  if (!['scheduled', 'queued'].includes(camp.status)) {
    const err: any = new Error(`Cannot cancel a campaign with status '${camp.status}'.`);
    err.status = 400;
    throw err;
  }
  const now = new Date().toISOString();
  await dbExecute(
    `UPDATE whatsapp_campaigns SET status = 'cancelled', updated_at = ? WHERE id = ?`,
    [now, campaignId]
  );
  await dbExecute(
    `UPDATE whatsapp_messages SET status = 'cancelled', updated_at = ? WHERE campaign_id = ? AND status IN ('scheduled', 'queued')`,
    [now, campaignId]
  );
  await recomputeCampaignCounters(campaignId);
  await writeWhatsappAuditLog({
    schoolId,
    action: 'campaign_cancelled',
    entityType: 'whatsapp_campaign',
    entityId: campaignId,
    actorUserId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    details: `Cancelled scheduled campaign "${camp.title}".`,
  });
  return dbQueryOne<any>(`SELECT * FROM whatsapp_campaigns WHERE id = ?`, [campaignId]);
}

export async function dispatchNotificationEvent(params: {
  schoolId: string;
  eventKey: string;
  variables: Record<string, string>;
  language?: 'en' | 'fr';
  manualPhones?: Array<{ phone: string; name?: string; role?: string }>;
  actor?: { id: string; email: string; name: string; role: string };
}) {
  const rule = await dbQueryOne<any>(
    `SELECT * FROM whatsapp_notification_rules WHERE event_key = ?`,
    [params.eventKey]
  ).catch(() => null);
  if (!rule || Number(rule.is_enabled || 0) !== 1) {
    return { dispatched: false, reason: 'rule_disabled' };
  }
  const perms = await getOrCreateSchoolPermissions(params.schoolId);
  if (!perms.isEnabled || perms.schoolNotifications[params.eventKey] === false) {
    return { dispatched: false, reason: 'school_disabled' };
  }
  const school = await dbQueryOne<{ name: string }>(`SELECT name FROM schools WHERE id = ?`, [params.schoolId]).catch(() => null);
  const schoolName = school?.name || 'Your School';
  const lang = params.language === 'fr' ? 'fr' : 'en';
  const bodyTemplate = lang === 'fr' ? rule.fallback_text_fr || rule.fallback_text_en : rule.fallback_text_en || rule.fallback_text_fr;
  const rendered = renderPersonalizedText(bodyTemplate, {
    school_name: schoolName,
    ...params.variables,
  });

  const roles = safeJsonArr<string>(rule.recipient_roles_json);
  const filter: RecipientFilter =
    params.manualPhones && params.manualPhones.length > 0
      ? { mode: 'individuals', manualPhones: params.manualPhones }
      : { mode: 'roles', roles };

  return enqueueWhatsappCampaign({
    schoolId: params.schoolId,
    schoolName,
    title: rule.event_label || params.eventKey,
    category: params.eventKey,
    notificationEventKey: params.eventKey,
    filter,
    templateId: rule.template_id || undefined,
    messageBody: rendered,
    actor: params.actor || { id: 'system', email: 'system@krrglobal.online', name: 'Automated Event', role: 'system' },
    bypassQuotaCheck: false,
  });
}

export async function processIncomingWebhook(
  payload: any,
  signatureValid: boolean,
  onInboundMessage?: (args: {
    conversation: any;
    inboundText: string;
    waConfig: EffectiveWhatsappConfig;
  }) => Promise<void>
): Promise<{ eventsRecorded: number; statusesUpdated: number; inboundProcessed: number }> {
  const cfg = await getEffectiveWhatsappConfig();
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  let eventsRecorded = 0;
  let statusesUpdated = 0;
  let inboundProcessed = 0;

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value || {};
      const phoneNumberId = String(value?.metadata?.phone_number_id || '');
      const contacts = Array.isArray(value?.contacts) ? value.contacts : [];

      // 1. Handle real delivery status updates (sent, delivered, read, failed)
      const statuses = Array.isArray(value?.statuses) ? value.statuses : [];
      for (const st of statuses) {
        const metaMessageId = String(st?.id || '');
        const status = String(st?.status || '').toLowerCase();
        const tsEpoch = Number(st?.timestamp || 0);
        const eventTs = tsEpoch > 0 ? new Date(tsEpoch * 1000).toISOString() : new Date().toISOString();
        const dedupKey = `st:${metaMessageId}:${status}:${st?.timestamp || ''}`;

        const inserted = await dbExecute(
          `INSERT INTO whatsapp_webhook_events (
            id, event_dedup_key, event_type, phone_number_id, signature_valid, payload_json, processed, received_at
          ) VALUES (?, ?, 'status', ?, ?, ?, 0, ?)
          ON CONFLICT (event_dedup_key) DO NOTHING`,
          [`wawe_${crypto.randomUUID().slice(0, 12)}`, dedupKey, phoneNumberId, signatureValid ? 1 : 0, JSON.stringify(st), new Date().toISOString()]
        );
        if (!inserted) continue;
        eventsRecorded++;

        const msgRow = await dbQueryOne<{ id: string; school_id: string; campaign_id: string | null; status: string }>(
          `SELECT id, school_id, campaign_id, status FROM whatsapp_messages WHERE meta_message_id = ?`,
          [metaMessageId]
        ).catch(() => null);

        const errObj = Array.isArray(st?.errors) && st.errors[0] ? st.errors[0] : null;
        await dbExecute(
          `INSERT INTO whatsapp_delivery_events (
            id, meta_event_key, meta_message_id, message_id, school_id,
            event_type, status, raw_payload_json, error_code, error_message, event_timestamp, created_at
          ) VALUES (?, ?, ?, ?, ?, 'status', ?, ?, ?, ?, ?, ?)
          ON CONFLICT (meta_event_key) DO NOTHING`,
          [
            `wade_${crypto.randomUUID().slice(0, 12)}`,
            dedupKey,
            metaMessageId,
            msgRow?.id || null,
            msgRow?.school_id || 'global',
            status,
            JSON.stringify(st),
            errObj ? String(errObj.code || '') : '',
            errObj ? String(errObj.title || errObj.message || '') : '',
            eventTs,
            new Date().toISOString(),
          ]
        ).catch(() => {});

        if (msgRow) {
          const rank: Record<string, number> = {
            queued: 0,
            scheduled: 0,
            processing: 1,
            accepted: 2,
            sent: 3,
            delivered: 4,
            read: 5,
            failed: 2,
          };
          const currentRank = rank[msgRow.status] ?? 0;
          const nextRank = rank[status] ?? 0;
          const shouldAdvance = status === 'failed' || nextRank >= currentRank;

          if (shouldAdvance) {
            const updates: string[] = [`status = ?`, `updated_at = ?`];
            const args: any[] = [status, new Date().toISOString()];
            if (status === 'sent') {
              updates.push(`sent_at = COALESCE(sent_at, ?)`);
              args.push(eventTs);
            } else if (status === 'delivered') {
              updates.push(`delivered_at = COALESCE(delivered_at, ?)`);
              args.push(eventTs);
            } else if (status === 'read') {
              updates.push(`delivered_at = COALESCE(delivered_at, ?)`, `read_at = COALESCE(read_at, ?)`);
              args.push(eventTs, eventTs);
            } else if (status === 'failed') {
              updates.push(`failed_at = ?`, `failure_code = ?`, `failure_reason = ?`, `next_retry_at = NULL`);
              args.push(
                eventTs,
                errObj ? String(errObj.code || 'META_FAILED') : 'META_FAILED',
                errObj ? String(errObj.title || errObj.message || 'Delivery failed by Meta.') : 'Delivery failed by Meta.'
              );
            }
            args.push(msgRow.id);
            await dbExecute(`UPDATE whatsapp_messages SET ${updates.join(', ')} WHERE id = ?`, args);
            if (msgRow.campaign_id) await recomputeCampaignCounters(msgRow.campaign_id);
            statusesUpdated++;
          }
        }

        await dbExecute(
          `UPDATE whatsapp_webhook_events SET processed = 1, processed_at = ? WHERE event_dedup_key = ?`,
          [new Date().toISOString(), dedupKey]
        ).catch(() => {});
      }

      // 2. Handle inbound WhatsApp messages
      const messages = Array.isArray(value?.messages) ? value.messages : [];
      for (const msg of messages) {
        const metaMsgId = String(msg?.id || '');
        const dedupKey = `in:${metaMsgId}`;
        const existingEvt = await dbQueryOne<{ id: string }>(
          `SELECT id FROM whatsapp_webhook_events WHERE event_dedup_key = ?`,
          [dedupKey]
        ).catch(() => null);
        if (existingEvt) continue;

        await dbExecute(
          `INSERT INTO whatsapp_webhook_events (
            id, event_dedup_key, event_type, phone_number_id, signature_valid, payload_json, processed, received_at
          ) VALUES (?, ?, 'inbound_message', ?, ?, ?, 0, ?)
          ON CONFLICT (event_dedup_key) DO NOTHING`,
          [`wawe_${crypto.randomUUID().slice(0, 12)}`, dedupKey, phoneNumberId, signatureValid ? 1 : 0, JSON.stringify(msg), new Date().toISOString()]
        );
        eventsRecorded++;

        const fromE164 = normalizePhoneToE164(`+${String(msg?.from || '').replace(/\D/g, '')}`, cfg.defaultCountryCode);
        if (!fromE164) continue;

        const profileName = String(
          contacts.find((c: any) => String(c?.wa_id || '') === String(msg?.from || ''))?.profile?.name || ''
        );
        const inboundText =
          msg?.type === 'text'
            ? String(msg?.text?.body || '').trim()
            : msg?.type === 'button'
              ? String(msg?.button?.text || '').trim()
              : msg?.type === 'interactive'
                ? String(msg?.interactive?.button_reply?.title || msg?.interactive?.list_reply?.title || '').trim()
                : `[${String(msg?.type || 'media')} message received]`;

        const now = new Date().toISOString();

        // Find or create conversation (do not expose private records across tenants!)
        let conv = await dbQueryOne<any>(
          `SELECT * FROM whatsapp_conversations WHERE contact_phone = ? ORDER BY updated_at DESC LIMIT 1`,
          [fromE164]
        ).catch(() => null);

        if (!conv) {
          const convId = `waconv_${crypto.randomUUID().slice(0, 12)}`;
          await dbExecute(
            `INSERT INTO whatsapp_conversations (
              id, school_id, contact_phone, contact_name, language, status,
              last_message_at, last_inbound_at, last_message_preview, unread_count, created_at, updated_at
            ) VALUES (?, NULL, ?, ?, 'en', 'ai_active', ?, ?, ?, 1, ?, ?)`,
            [convId, fromE164, profileName || fromE164, now, now, inboundText.slice(0, 140), now, now]
          );
          conv = await dbQueryOne<any>(`SELECT * FROM whatsapp_conversations WHERE id = ?`, [convId]);
        } else {
          await dbExecute(
            `UPDATE whatsapp_conversations SET
              contact_name = CASE WHEN contact_name = '' OR contact_name = contact_phone THEN ? ELSE contact_name END,
              last_message_at = ?, last_inbound_at = ?, last_message_preview = ?,
              unread_count = unread_count + 1, updated_at = ?
             WHERE id = ?`,
            [profileName || conv.contact_name, now, now, inboundText.slice(0, 140), now, conv.id]
          );
          conv = await dbQueryOne<any>(`SELECT * FROM whatsapp_conversations WHERE id = ?`, [conv.id]);
        }

        // Persist inbound message record
        await dbExecute(
          `INSERT INTO whatsapp_messages (
            id, school_id, conversation_id, direction, category,
            recipient_name, recipient_phone, message_type, body_text,
            meta_message_id, idempotency_key, status, delivered_at,
            created_by_user_id, created_at, updated_at
          ) VALUES (?, ?, ?, 'inbound', 'support', ?, ?, ?, ?, ?, ?, 'received', ?, 'inbound_contact', ?, ?)
          ON CONFLICT (idempotency_key) DO NOTHING`,
          [
            `wamsg_${crypto.randomUUID().slice(0, 12)}`,
            conv.school_id || 'global',
            conv.id,
            profileName || conv.contact_name || fromE164,
            fromE164,
            String(msg?.type || 'text'),
            inboundText,
            metaMsgId,
            dedupKey,
            now,
            now,
            now,
          ]
        );

        // Handle OPT-OUT / OPT-IN keywords immediately (honoring Meta compliance!)
        const lower = inboundText.toLowerCase().trim();
        if (OPT_OUT_KEYWORDS.has(lower)) {
          await upsertConsent({
            schoolId: conv.school_id || 'global',
            phone: fromE164,
            consentStatus: 'opted_out',
            displayName: profileName || '',
            source: 'whatsapp_keyword',
            optOutReason: `User sent "${inboundText}"`,
            updatedBy: 'webhook',
          });
          if (cfg.isConfigured) {
            await sendMetaCloudMessage({
              to: fromE164,
              type: 'text',
              text: 'You have been unsubscribed from non-essential WhatsApp notifications. Reply START anytime to opt back in.',
              configOverride: cfg,
            }).catch(() => {});
          }
        } else if (OPT_IN_KEYWORDS.has(lower)) {
          await upsertConsent({
            schoolId: conv.school_id || 'global',
            phone: fromE164,
            consentStatus: 'opted_in',
            displayName: profileName || '',
            source: 'whatsapp_keyword',
            updatedBy: 'webhook',
          });
          if (cfg.isConfigured) {
            await sendMetaCloudMessage({
              to: fromE164,
              type: 'text',
              text: 'You are now opted in to receive WhatsApp notifications. Reply STOP anytime to opt out.',
              configOverride: cfg,
            }).catch(() => {});
          }
        } else if (
          onInboundMessage &&
          !['human_takeover', 'pending_human', 'closed'].includes(String(conv.status || ''))
        ) {
          await onInboundMessage({ conversation: conv, inboundText, waConfig: cfg });
        }

        await dbExecute(
          `UPDATE whatsapp_webhook_events SET processed = 1, processed_at = ? WHERE event_dedup_key = ?`,
          [new Date().toISOString(), dedupKey]
        ).catch(() => {});
        inboundProcessed++;
      }
    }
  }

  return { eventsRecorded, statusesUpdated, inboundProcessed };
}
