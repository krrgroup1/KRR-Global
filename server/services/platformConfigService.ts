import { dbQueryAll, dbQueryOne, getDatabaseDiagnostics } from '../db.ts';
import {
  decryptSecretWithStatus,
  encryptSecret,
  isEncryptionKeyPersistent,
  maskSecretValue,
} from '../security.ts';
import {
  getSupabaseCredentials,
  setRuntimeSupabaseCredentialsOverride,
  testSupabaseConnection,
} from './supabaseStorage.ts';
import {
  getCloudinaryCredentials,
  setRuntimeCloudinaryCredentialsOverride,
  testCloudinaryConnection,
} from './cloudinaryService.ts';
import { resolveSmtpConfig, testSmtpConnection } from './emailService.ts';
import { getEffectiveWhatsappConfig, testWhatsappConnection } from './whatsappService.ts';

export type ConfigHealthState = 'active' | 'saved' | 'invalid' | 'unavailable';

export interface UnifiedConfigStatusRow {
  key: string;
  label: string;
  category: 'core' | 'storage' | 'comms' | 'payments' | 'ai' | 'security';
  status: ConfigHealthState;
  source: 'database' | 'environment' | 'mixed' | 'none';
  summary: string;
  detail: string;
  hasEncryptedSecrets: boolean;
  encryptionInvalid: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

const ALLOWED_PAYMENT_HOSTS = new Set([
  'api.flutterwave.com',
  'api.stripe.com',
  'api.paystack.co',
  'sandbox.momodeveloper.mtn.com',
  'proxy.momoapi.mtn.com',
  'api.orange.com',
]);

function safeParseObj(raw: unknown): Record<string, any> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, any>;
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function isSafeHttpsUrl(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function validateAndEncryptSecretField(
  incomingVal: unknown,
  existingEncrypted: unknown,
  clearFlag: unknown
): string | undefined {
  if (clearFlag === true) return '';
  if (typeof incomingVal === 'string' && incomingVal.trim().length > 0) {
    return encryptSecret(incomingVal.trim());
  }
  if (typeof existingEncrypted === 'string' && existingEncrypted.trim().length > 0) {
    return existingEncrypted;
  }
  return undefined;
}

export async function getRawInfraSettingRow(key: string): Promise<{ value: Record<string, any>; updatedAt: string; updatedBy: string }> {
  const row = await dbQueryOne<{ value_json: string; updated_at: string; updated_by: string }>(
    `SELECT value_json, updated_at, updated_by FROM infrastructure_settings WHERE key = ?`,
    [key]
  ).catch(() => null);
  return {
    value: safeParseObj(row?.value_json),
    updatedAt: row?.updated_at || '',
    updatedBy: row?.updated_by || '',
  };
}

let runtimeAiOverride: { enabled: boolean; whatsappAiEnabled: boolean; ocrEnabled: boolean; apiKey: string; model: string } | null = null;

export function getRuntimeGeminiApiKey(): string {
  return String(runtimeAiOverride?.apiKey || process.env.GEMINI_API_KEY || '').trim();
}

export function isRuntimeAiFeatureEnabled(feature: 'whatsapp' | 'ocr'): boolean {
  if (!runtimeAiOverride) return true;
  if (!runtimeAiOverride.enabled) return false;
  return feature === 'whatsapp' ? runtimeAiOverride.whatsappAiEnabled : runtimeAiOverride.ocrEnabled;
}

/**
 * Hydrates DB-persisted encrypted credentials into live service caches.
 * Safe to invoke on startup/cold start and immediately after any Super Admin config save.
 */
export async function hydratePlatformRuntimeConfigs(): Promise<void> {
  try {
    const [{ value: storageVal }, { value: aiVal }] = await Promise.all([
      getRawInfraSettingRow('storage'),
      getRawInfraSettingRow('ai'),
    ]);
    const supaKeyRes = decryptSecretWithStatus(storageVal.encryptedSupabaseServiceRoleKey);
    const cloudSecretRes = decryptSecretWithStatus(storageVal.encryptedCloudinaryApiSecret);
    const aiKeyRes = decryptSecretWithStatus(aiVal.encryptedGeminiApiKey);

    setRuntimeSupabaseCredentialsOverride({
      url: String(storageVal.supabaseUrl || '').trim(),
      serviceRoleKey: supaKeyRes.value,
    });
    setRuntimeCloudinaryCredentialsOverride({
      cloudName: String(storageVal.cloudinaryCloudName || '').trim(),
      apiKey: String(storageVal.cloudinaryApiKey || '').trim(),
      apiSecret: cloudSecretRes.value,
    });
    runtimeAiOverride = {
      enabled: aiVal.enabled !== false,
      whatsappAiEnabled: aiVal.whatsappAiEnabled !== false,
      ocrEnabled: aiVal.ocrEnabled !== false,
      apiKey: aiKeyRes.value,
      model: String(aiVal.model || 'gemini-helium').trim(),
    };
  } catch (err: any) {
    console.warn('[CONFIG HYDRATE WARN]', err?.message || err);
  }
}

export function sanitizeStorageSetting(val: Record<string, any>) {
  const supaKey = decryptSecretWithStatus(val.encryptedSupabaseServiceRoleKey);
  const cloudSecret = decryptSecretWithStatus(val.encryptedCloudinaryApiSecret);
  const supaEnv = getSupabaseCredentials();
  const cloudEnv = getCloudinaryCredentials();

  return {
    maxUploadMb: Number(val.maxUploadMb || 25),
    signedUrlTtlSeconds: Number(val.signedUrlTtlSeconds || 300),
    supabaseUrl: String(val.supabaseUrl || ''),
    hasSupabaseServiceRoleKey: Boolean(supaKey.value || process.env.SUPABASE_SERVICE_ROLE_KEY),
    supabaseServiceRoleKeyStatus: supaKey.status === 'invalid' ? 'invalid' : supaKey.value || process.env.SUPABASE_SERVICE_ROLE_KEY ? 'ok' : 'empty',
    supabaseServiceRoleKeyMasked: maskSecretValue(supaKey.value || process.env.SUPABASE_SERVICE_ROLE_KEY),
    supabaseSource: supaEnv.source,
    cloudinaryCloudName: String(val.cloudinaryCloudName || ''),
    cloudinaryApiKey: String(val.cloudinaryApiKey || ''),
    hasCloudinaryApiSecret: Boolean(cloudSecret.value || process.env.CLOUDINARY_API_SECRET),
    cloudinaryApiSecretStatus: cloudSecret.status === 'invalid' ? 'invalid' : cloudSecret.value || process.env.CLOUDINARY_API_SECRET ? 'ok' : 'empty',
    cloudinaryApiSecretMasked: maskSecretValue(cloudSecret.value || process.env.CLOUDINARY_API_SECRET),
    cloudinarySource: cloudEnv.source,
  };
}

export function prepareStorageSettingSave(
  payload: Record<string, any>,
  existingVal: Record<string, any> | null | undefined = {}
): { merged: Record<string, any>; error?: string } {
  const base = safeParseObj(existingVal);
  const out: Record<string, any> = { ...base };

  if (payload.maxUploadMb !== undefined) {
    const n = Number(payload.maxUploadMb);
    if (!Number.isFinite(n) || n < 1 || n > 100) return { merged: out, error: 'Max upload size must be between 1 and 100 MB.' };
    out.maxUploadMb = Math.round(n);
  }
  if (payload.signedUrlTtlSeconds !== undefined) {
    const n = Number(payload.signedUrlTtlSeconds);
    if (!Number.isFinite(n) || n < 30 || n > 86400) return { merged: out, error: 'Signed URL TTL must be between 30 and 86400 seconds.' };
    out.signedUrlTtlSeconds = Math.round(n);
  }
  if (payload.supabaseUrl !== undefined) {
    const u = String(payload.supabaseUrl || '').trim();
    if (u && !isSafeHttpsUrl(u)) {
      return { merged: out, error: 'Supabase URL must be a valid public HTTPS URL (e.g. https://xyz.supabase.co).' };
    }
    out.supabaseUrl = u;
  }
  const nextSupaKey = validateAndEncryptSecretField(
    payload.supabaseServiceRoleKey,
    base.encryptedSupabaseServiceRoleKey,
    payload.clearSupabaseServiceRoleKey
  );
  if (nextSupaKey === '') delete out.encryptedSupabaseServiceRoleKey;
  else if (nextSupaKey) out.encryptedSupabaseServiceRoleKey = nextSupaKey;

  if (payload.cloudinaryCloudName !== undefined) out.cloudinaryCloudName = String(payload.cloudinaryCloudName || '').trim();
  if (payload.cloudinaryApiKey !== undefined) out.cloudinaryApiKey = String(payload.cloudinaryApiKey || '').trim();

  const nextCloudSecret = validateAndEncryptSecretField(
    payload.cloudinaryApiSecret,
    base.encryptedCloudinaryApiSecret,
    payload.clearCloudinaryApiSecret
  );
  if (nextCloudSecret === '') delete out.encryptedCloudinaryApiSecret;
  else if (nextCloudSecret) out.encryptedCloudinaryApiSecret = nextCloudSecret;

  return { merged: out };
}

export function sanitizePaymentsSetting(val: Record<string, any>) {
  const fields: Array<[string, string, string | undefined]> = [
    ['momoApiKey', 'encryptedMomoApiKey', process.env.MOMO_API_KEY],
    ['momoSubscriptionKey', 'encryptedMomoSubscriptionKey', process.env.MOMO_SUBSCRIPTION_KEY],
    ['orangeClientSecret', 'encryptedOrangeClientSecret', process.env.ORANGE_CLIENT_SECRET],
    ['flutterwaveSecretKey', 'encryptedFlutterwaveSecretKey', process.env.FLUTTERWAVE_SECRET_KEY],
    ['stripeSecretKey', 'encryptedStripeSecretKey', process.env.STRIPE_SECRET_KEY],
    ['paystackSecretKey', 'encryptedPaystackSecretKey', process.env.PAYSTACK_SECRET_KEY],
    ['webhookSigningSecret', 'encryptedWebhookSigningSecret', process.env.WEBHOOK_SIGNING_SECRET || process.env.PAYMENT_WEBHOOK_SECRET],
  ];

  const out: Record<string, any> = {
    mode: val.mode === 'live' ? 'live' : 'sandbox',
    activeGateway: String(val.activeGateway || 'manual_momo_om'),
    momoBaseUrl: String(val.momoBaseUrl || 'https://sandbox.momodeveloper.mtn.com'),
    momoApiUser: String(val.momoApiUser || ''),
    orangeClientId: String(val.orangeClientId || ''),
    orangeMerchantKey: String(val.orangeMerchantKey || ''),
    defaultCurrency: String(val.defaultCurrency || 'XAF'),
    secretStatuses: {} as Record<string, 'ok' | 'empty' | 'invalid'>,
  };

  for (const [plainKey, encKey, envFallback] of fields) {
    const res = decryptSecretWithStatus(val[encKey]);
    const effective = res.value || String(envFallback || '').trim();
    const cap = plainKey.charAt(0).toUpperCase() + plainKey.slice(1);
    out[`has${cap}`] = Boolean(effective);
    out[`${plainKey}Masked`] = maskSecretValue(effective);
    out.secretStatuses[plainKey] = res.value ? 'ok' : envFallback ? 'ok' : res.status;
  }
  return out;
}

export function preparePaymentsSettingSave(
  payload: Record<string, any>,
  existingVal: Record<string, any> | null | undefined = {}
): { merged: Record<string, any>; error?: string } {
  const base = safeParseObj(existingVal);
  const out: Record<string, any> = { ...base };
  if (payload.mode !== undefined) out.mode = payload.mode === 'live' ? 'live' : 'sandbox';
  if (payload.activeGateway !== undefined) out.activeGateway = String(payload.activeGateway || 'manual_momo_om').trim();
  if (payload.momoBaseUrl !== undefined) {
    const u = String(payload.momoBaseUrl || '').trim();
    if (u && !isSafeHttpsUrl(u)) return { merged: out, error: 'MoMo API Base URL must be a valid HTTPS URL.' };
    if (u) {
      const host = new URL(u).hostname.toLowerCase();
      if (!ALLOWED_PAYMENT_HOSTS.has(host)) {
        return { merged: out, error: `MoMo API host '${host}' is not in the approved gateway host allowlist.` };
      }
    }
    out.momoBaseUrl = u;
  }
  if (payload.momoApiUser !== undefined) out.momoApiUser = String(payload.momoApiUser || '').trim();
  if (payload.orangeClientId !== undefined) out.orangeClientId = String(payload.orangeClientId || '').trim();
  if (payload.orangeMerchantKey !== undefined) out.orangeMerchantKey = String(payload.orangeMerchantKey || '').trim();
  if (payload.defaultCurrency !== undefined) out.defaultCurrency = String(payload.defaultCurrency || 'XAF').trim().toUpperCase().slice(0, 8);

  const secretMappings: Array<[string, string, string]> = [
    ['momoApiKey', 'encryptedMomoApiKey', 'clearMomoApiKey'],
    ['momoSubscriptionKey', 'encryptedMomoSubscriptionKey', 'clearMomoSubscriptionKey'],
    ['orangeClientSecret', 'encryptedOrangeClientSecret', 'clearOrangeClientSecret'],
    ['flutterwaveSecretKey', 'encryptedFlutterwaveSecretKey', 'clearFlutterwaveSecretKey'],
    ['stripeSecretKey', 'encryptedStripeSecretKey', 'clearStripeSecretKey'],
    ['paystackSecretKey', 'encryptedPaystackSecretKey', 'clearPaystackSecretKey'],
    ['webhookSigningSecret', 'encryptedWebhookSigningSecret', 'clearWebhookSigningSecret'],
  ];

  for (const [plainKey, encKey, clearKey] of secretMappings) {
    const next = validateAndEncryptSecretField(payload[plainKey], base[encKey], payload[clearKey]);
    if (next === '') delete out[encKey];
    else if (next) out[encKey] = next;
  }
  return { merged: out };
}

export async function getEffectiveGeminiConfig(): Promise<{
  enabled: boolean;
  apiKey: string;
  model: string;
  source: 'database' | 'environment' | 'none';
  keyStatus: 'ok' | 'empty' | 'invalid';
}> {
  const { value } = await getRawInfraSettingRow('ai');
  const keyRes = decryptSecretWithStatus(value.encryptedGeminiApiKey);
  const envKey = String(process.env.GEMINI_API_KEY || '').trim();
  const effectiveKey = keyRes.value || envKey;
  return {
    enabled: value.enabled !== false,
    apiKey: effectiveKey,
    model: String(value.model || 'gemini-helium').trim(),
    source: keyRes.value ? 'database' : envKey ? 'environment' : 'none',
    keyStatus: keyRes.value ? 'ok' : envKey ? 'ok' : keyRes.status,
  };
}

export function sanitizeAiSetting(val: Record<string, any>) {
  const keyRes = decryptSecretWithStatus(val.encryptedGeminiApiKey);
  const envKey = String(process.env.GEMINI_API_KEY || '').trim();
  const effective = keyRes.value || envKey;
  return {
    enabled: val.enabled !== false,
    model: String(val.model || 'gemini-helium'),
    whatsappAiEnabled: val.whatsappAiEnabled !== false,
    ocrEnabled: val.ocrEnabled !== false,
    hasGeminiApiKey: Boolean(effective),
    geminiApiKeyMasked: maskSecretValue(effective),
    geminiApiKeyStatus: keyRes.value ? 'ok' : envKey ? 'ok' : keyRes.status,
    source: keyRes.value ? 'database' : envKey ? 'environment' : 'none',
  };
}

export function prepareAiSettingSave(
  payload: Record<string, any>,
  existingVal: Record<string, any> | null | undefined = {}
): { merged: Record<string, any>; error?: string } {
  const base = safeParseObj(existingVal);
  const out: Record<string, any> = { ...base };
  if (payload.enabled !== undefined) out.enabled = Boolean(payload.enabled);
  if (payload.whatsappAiEnabled !== undefined) out.whatsappAiEnabled = Boolean(payload.whatsappAiEnabled);
  if (payload.ocrEnabled !== undefined) out.ocrEnabled = Boolean(payload.ocrEnabled);
  if (payload.model !== undefined) {
    const m = String(payload.model || '').trim();
    if (m && !/^[a-zA-Z0-9._-]+$/.test(m)) {
      return { merged: out, error: 'Model name contains invalid characters.' };
    }
    out.model = m || 'gemini-helium';
  }
  const nextKey = validateAndEncryptSecretField(
    payload.geminiApiKey,
    base.encryptedGeminiApiKey,
    payload.clearGeminiApiKey
  );
  if (nextKey === '') delete out.encryptedGeminiApiKey;
  else if (nextKey) out.encryptedGeminiApiKey = nextKey;
  return { merged: out };
}

export function sanitizeNotificationsSetting(val: Record<string, any>) {
  return {
    emailEnabled: val.emailEnabled !== false,
    whatsappEnabled: val.whatsappEnabled !== false,
    inAppEnabled: val.inAppEnabled !== false,
    defaultLanguage: ['en', 'fr', 'bilingual'].includes(String(val.defaultLanguage))
      ? String(val.defaultLanguage)
      : 'bilingual',
    escalationEmail: String(val.escalationEmail || ''),
    quietHoursEnabled: Boolean(val.quietHoursEnabled),
    quietHoursStart: String(val.quietHoursStart || '21:00'),
    quietHoursEnd: String(val.quietHoursEnd || '06:30'),
  };
}

export function prepareNotificationsSettingSave(
  payload: Record<string, any>,
  existingVal: Record<string, any> | null | undefined = {}
): { merged: Record<string, any>; error?: string } {
  const out: Record<string, any> = { ...safeParseObj(existingVal) };
  if (payload.emailEnabled !== undefined) out.emailEnabled = Boolean(payload.emailEnabled);
  if (payload.whatsappEnabled !== undefined) out.whatsappEnabled = Boolean(payload.whatsappEnabled);
  if (payload.inAppEnabled !== undefined) out.inAppEnabled = Boolean(payload.inAppEnabled);
  if (payload.quietHoursEnabled !== undefined) out.quietHoursEnabled = Boolean(payload.quietHoursEnabled);
  if (payload.quietHoursStart !== undefined) out.quietHoursStart = String(payload.quietHoursStart || '21:00').slice(0, 5);
  if (payload.quietHoursEnd !== undefined) out.quietHoursEnd = String(payload.quietHoursEnd || '06:30').slice(0, 5);
  if (payload.defaultLanguage !== undefined) {
    out.defaultLanguage = ['en', 'fr', 'bilingual'].includes(String(payload.defaultLanguage))
      ? String(payload.defaultLanguage)
      : 'bilingual';
  }
  if (payload.escalationEmail !== undefined) {
    const email = String(payload.escalationEmail || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { merged: out, error: 'Escalation email must be a valid email address.' };
    }
    out.escalationEmail = email;
  }
  return { merged: out };
}

export async function testPaymentGatewayConfig(): Promise<{
  ok: boolean;
  status: ConfigHealthState;
  mode: string;
  activeGateway: string;
  checks: Array<{ gateway: string; status: ConfigHealthState; message: string }>;
}> {
  const { value } = await getRawInfraSettingRow('payments');
  const sanitized = sanitizePaymentsSetting(value);
  const checks: Array<{ gateway: string; status: ConfigHealthState; message: string }> = [];

  // Check manual MoMo/OM channels configured in DB
  const enabledChannels = await dbQueryAll<{ name: string; code: string }>(
    `SELECT name, code FROM payment_methods WHERE is_enabled = 1`
  ).catch(() => []);
  checks.push({
    gateway: 'Manual MoMo / OM Channels',
    status: enabledChannels.length > 0 ? 'active' : 'unavailable',
    message:
      enabledChannels.length > 0
        ? `${enabledChannels.length} enabled channel(s): ${enabledChannels.map((c) => c.name).join(', ')}.`
        : 'No payment methods are enabled yet.',
  });

  // Check Flutterwave live key if configured
  const flwKey = decryptSecretWithStatus(value.encryptedFlutterwaveSecretKey).value || process.env.FLUTTERWAVE_SECRET_KEY || '';
  if (flwKey) {
    try {
      const r = await fetch('https://api.flutterwave.com/v3/balances', {
        headers: { Authorization: `Bearer ${flwKey.trim()}` },
        signal: AbortSignal.timeout(10_000),
      });
      checks.push({
        gateway: 'Flutterwave API',
        status: r.ok ? 'active' : 'invalid',
        message: r.ok ? 'Connected and authenticated.' : `Gateway returned HTTP ${r.status}. Verify secret key.`,
      });
    } catch (err: any) {
      checks.push({ gateway: 'Flutterwave API', status: 'invalid', message: err?.message || 'Connection failed.' });
    }
  } else {
    checks.push({
      gateway: 'Flutterwave API',
      status: sanitized.secretStatuses?.flutterwaveSecretKey === 'invalid' ? 'invalid' : 'unavailable',
      message:
        sanitized.secretStatuses?.flutterwaveSecretKey === 'invalid'
          ? 'Stored key could not be decrypted. Re-save key or check MASTER_SECRET_KEY.'
          : 'No API key configured (optional).',
    });
  }

  // Check Paystack live key if configured
  const pskKey = decryptSecretWithStatus(value.encryptedPaystackSecretKey).value || process.env.PAYSTACK_SECRET_KEY || '';
  if (pskKey) {
    try {
      const r = await fetch('https://api.paystack.co/balance', {
        headers: { Authorization: `Bearer ${pskKey.trim()}` },
        signal: AbortSignal.timeout(10_000),
      });
      checks.push({
        gateway: 'Paystack API',
        status: r.ok ? 'active' : 'invalid',
        message: r.ok ? 'Connected and authenticated.' : `Gateway returned HTTP ${r.status}. Verify secret key.`,
      });
    } catch (err: any) {
      checks.push({ gateway: 'Paystack API', status: 'invalid', message: err?.message || 'Connection failed.' });
    }
  } else {
    checks.push({
      gateway: 'Paystack API',
      status: sanitized.secretStatuses?.paystackSecretKey === 'invalid' ? 'invalid' : 'unavailable',
      message:
        sanitized.secretStatuses?.paystackSecretKey === 'invalid'
          ? 'Stored key could not be decrypted. Re-save key or check MASTER_SECRET_KEY.'
          : 'No API key configured (optional).',
    });
  }

  // Check webhook secret status
  checks.push({
    gateway: 'Webhook Signing Secret',
    status:
      sanitized.secretStatuses?.webhookSigningSecret === 'ok'
        ? 'active'
        : sanitized.secretStatuses?.webhookSigningSecret === 'invalid'
          ? 'invalid'
          : 'unavailable',
    message:
      sanitized.secretStatuses?.webhookSigningSecret === 'ok'
        ? 'Configured and ready for HMAC signature verification.'
        : sanitized.secretStatuses?.webhookSigningSecret === 'invalid'
          ? 'Stored secret could not be decrypted. Re-save it.'
          : 'Not configured yet; set a secret to authenticate payment webhooks.',
  });

  const hasInvalid = checks.some((c) => c.status === 'invalid');
  const hasActive = checks.some((c) => c.status === 'active');
  return {
    ok: !hasInvalid && hasActive,
    status: hasInvalid ? 'invalid' : hasActive ? 'active' : 'unavailable',
    mode: sanitized.mode,
    activeGateway: sanitized.activeGateway,
    checks,
  };
}

export async function testAiConfig(): Promise<{
  ok: boolean;
  status: ConfigHealthState;
  model: string;
  source: 'database' | 'environment' | 'none';
  error?: string;
}> {
  const cfg = await getEffectiveGeminiConfig();
  if (!cfg.enabled) {
    return {
      ok: false,
      status: 'saved',
      model: cfg.model,
      source: cfg.source,
      error: 'AI features are currently disabled by Super Admin policy.',
    };
  }
  if (!cfg.apiKey) {
    return {
      ok: false,
      status: cfg.keyStatus === 'invalid' ? 'invalid' : 'unavailable',
      model: cfg.model,
      source: cfg.source,
      error:
        cfg.keyStatus === 'invalid'
          ? 'Stored Gemini API key could not be decrypted. Re-save it or check MASTER_SECRET_KEY.'
          : 'No Gemini API key configured in database or server environment.',
    };
  }
  try {
    // Lightweight authenticated model metadata lookup (never exposes API key)
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'x-goog-api-key': cfg.apiKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      const data: any = await res.json().catch(() => ({}));
      return {
        ok: false,
        status: 'invalid',
        model: cfg.model,
        source: cfg.source,
        error: data?.error?.message || `Gemini API returned HTTP ${res.status}.`,
      };
    }
    return { ok: true, status: 'active', model: cfg.model, source: cfg.source };
  } catch (err: any) {
    return {
      ok: false,
      status: 'invalid',
      model: cfg.model,
      source: cfg.source,
      error: err?.message || 'Network error reaching Gemini API.',
    };
  }
}

export async function getUnifiedConfigStatusSummary(): Promise<{
  checkedAt: string;
  encryptionKeyPersistent: boolean;
  items: UnifiedConfigStatusRow[];
}> {
  const checkedAt = new Date().toISOString();
  await hydratePlatformRuntimeConfigs();

  const [dbDiag, smtpCfg, waCfg, supaCreds, cloudCreds, storageRow, paymentsRow, aiCfg, aiRow, notifRow, smtpRow] =
    await Promise.all([
      getDatabaseDiagnostics().catch(() => null),
      resolveSmtpConfig().catch(() => null),
      getEffectiveWhatsappConfig().catch(() => null),
      Promise.resolve(getSupabaseCredentials()),
      Promise.resolve(getCloudinaryCredentials()),
      getRawInfraSettingRow('storage'),
      getRawInfraSettingRow('payments'),
      getEffectiveGeminiConfig().catch(() => null),
      getRawInfraSettingRow('ai'),
      getRawInfraSettingRow('notifications'),
      getRawInfraSettingRow('smtp'),
    ]);

  const encPersistent = isEncryptionKeyPersistent();
  const storageClean = sanitizeStorageSetting(storageRow.value);
  const payClean = sanitizePaymentsSetting(paymentsRow.value);

  const items: UnifiedConfigStatusRow[] = [
    {
      key: 'database',
      label: 'Neon PostgreSQL Database',
      category: 'core',
      status: dbDiag?.neonConnected ? 'active' : dbDiag?.neonConfigured ? 'invalid' : 'unavailable',
      source: dbDiag?.neonConfigured ? 'environment' : 'none',
      summary: dbDiag?.neonConnected ? 'Live PostgreSQL connected' : dbDiag?.neonConfigured ? 'Configured but unreachable' : 'DATABASE_URL missing',
      detail: 'Stores all permanent configurations, schools, staff, students, marks, receipts, and audit trails.',
      hasEncryptedSecrets: false,
      encryptionInvalid: false,
    },
    {
      key: 'encryption',
      label: 'Master Encryption Key',
      category: 'security',
      status: encPersistent ? 'active' : 'saved',
      source: encPersistent ? 'environment' : 'none',
      summary: encPersistent ? 'Persistent AES-256-GCM key active' : 'Temporary preview key (set MASTER_SECRET_KEY in hosting env)',
      detail: 'Protects SMTP passwords, WhatsApp tokens, storage keys, payment secrets, and AI keys at rest.',
      hasEncryptedSecrets: true,
      encryptionInvalid: false,
    },
    {
      key: 'smtp',
      label: 'SMTP Email Delivery',
      category: 'comms',
      status:
        smtpCfg?.passwordStatus === 'invalid'
          ? 'invalid'
          : smtpCfg?.configured
            ? 'active'
            : smtpRow.updatedAt
              ? 'saved'
              : 'unavailable',
      source: smtpCfg?.source === 'dashboard' ? 'database' : smtpCfg?.source || 'none',
      summary:
        smtpCfg?.passwordStatus === 'invalid'
          ? 'Saved SMTP password cannot be decrypted — please re-enter password'
          : smtpCfg?.configured
            ? `${smtpCfg.host}:${smtpCfg.port} (${smtpCfg.fromEmail})`
            : 'SMTP not configured yet',
      detail: 'Used for account activations, password resets, contact form inquiries, and notifications.',
      hasEncryptedSecrets: true,
      encryptionInvalid: smtpCfg?.passwordStatus === 'invalid',
      updatedAt: smtpRow.updatedAt,
      updatedBy: smtpRow.updatedBy,
    },
    {
      key: 'supabase_storage',
      label: 'Supabase Cloud Storage',
      category: 'storage',
      status:
        storageClean.supabaseServiceRoleKeyStatus === 'invalid'
          ? 'invalid'
          : supaCreds.configured
            ? 'active'
            : storageClean.supabaseUrl
              ? 'saved'
              : 'unavailable',
      source: supaCreds.source,
      summary:
        storageClean.supabaseServiceRoleKeyStatus === 'invalid'
          ? 'Saved Service Role key cannot be decrypted — re-save key'
          : supaCreds.configured
            ? `Configured (${supaCreds.source})`
            : 'Not configured yet',
      detail: 'Private cloud buckets for documents, report cards, receipts, and backups.',
      hasEncryptedSecrets: true,
      encryptionInvalid: storageClean.supabaseServiceRoleKeyStatus === 'invalid',
      updatedAt: storageRow.updatedAt,
      updatedBy: storageRow.updatedBy,
    },
    {
      key: 'cloudinary_storage',
      label: 'Cloudinary Media CDN',
      category: 'storage',
      status:
        storageClean.cloudinaryApiSecretStatus === 'invalid'
          ? 'invalid'
          : cloudCreds.configured
            ? 'active'
            : storageClean.cloudinaryCloudName
              ? 'saved'
              : 'unavailable',
      source: cloudCreds.source,
      summary:
        storageClean.cloudinaryApiSecretStatus === 'invalid'
          ? 'Saved API Secret cannot be decrypted — re-save secret'
          : cloudCreds.configured
            ? `${cloudCreds.cloudName} (${cloudCreds.source})`
            : 'Not configured yet',
      detail: 'Optimized school logos, student/staff avatars, and article covers.',
      hasEncryptedSecrets: true,
      encryptionInvalid: storageClean.cloudinaryApiSecretStatus === 'invalid',
      updatedAt: storageRow.updatedAt,
      updatedBy: storageRow.updatedBy,
    },
    {
      key: 'whatsapp',
      label: 'Meta WhatsApp Cloud API',
      category: 'comms',
      status:
        waCfg?.connectionStatus === 'error'
          ? 'invalid'
          : waCfg?.isConfigured && waCfg?.connectionStatus === 'connected'
            ? 'active'
            : waCfg?.isConfigured
              ? 'saved'
              : 'unavailable',
      source:
        waCfg?.sources.accessToken === 'database'
          ? 'database'
          : waCfg?.sources.accessToken === 'env'
            ? 'environment'
            : 'none',
      summary:
        waCfg?.isConfigured
          ? waCfg.connectionStatus === 'connected'
            ? `Connected · ${waCfg.verifiedPhoneDisplay || waCfg.phoneNumberId}`
            : `Saved (${waCfg.connectionStatus}) — click Test to verify`
          : 'Not configured yet',
      detail: 'Parent, student, and staff bulk notifications, templates, and AI assistant.',
      hasEncryptedSecrets: true,
      encryptionInvalid: false,
      updatedAt: waCfg?.updatedAt,
      updatedBy: waCfg?.updatedBy,
    },
    {
      key: 'payments',
      label: 'Payment Gateways & Webhooks',
      category: 'payments',
      status: Object.values(payClean.secretStatuses || {}).includes('invalid')
        ? 'invalid'
        : payClean.hasFlutterwaveSecretKey || payClean.hasPaystackSecretKey || payClean.hasStripeSecretKey || payClean.hasMomoApiKey || payClean.hasWebhookSigningSecret
          ? 'saved'
          : 'unavailable',
      source: paymentsRow.updatedAt ? 'database' : 'none',
      summary: Object.values(payClean.secretStatuses || {}).includes('invalid')
        ? 'One or more stored gateway secrets cannot be decrypted'
        : `Mode: ${payClean.mode.toUpperCase()} · Active: ${payClean.activeGateway}`,
      detail: 'Encrypted MoMo, Orange Money, Flutterwave, Stripe, Paystack, and webhook secrets.',
      hasEncryptedSecrets: true,
      encryptionInvalid: Object.values(payClean.secretStatuses || {}).includes('invalid'),
      updatedAt: paymentsRow.updatedAt,
      updatedBy: paymentsRow.updatedBy,
    },
    {
      key: 'ai',
      label: 'Gemini AI Integration',
      category: 'ai',
      status:
        aiCfg?.keyStatus === 'invalid'
          ? 'invalid'
          : aiCfg?.apiKey && aiCfg?.enabled
            ? 'active'
            : aiCfg?.apiKey
              ? 'saved'
              : 'unavailable',
      source: aiCfg?.source || 'none',
      summary:
        aiCfg?.keyStatus === 'invalid'
          ? 'Stored Gemini key cannot be decrypted — re-save key'
          : aiCfg?.apiKey
            ? `${aiCfg.model} (${aiCfg.enabled ? 'enabled' : 'paused'}, ${aiCfg.source})`
            : 'No Gemini API key configured',
      detail: 'Powers WhatsApp AI assistant and report booklet scanning strictly server-side.',
      hasEncryptedSecrets: true,
      encryptionInvalid: aiCfg?.keyStatus === 'invalid',
      updatedAt: aiRow.updatedAt,
      updatedBy: aiRow.updatedBy,
    },
    {
      key: 'notifications',
      label: 'Notification Preferences',
      category: 'comms',
      status: notifRow.updatedAt ? 'active' : 'saved',
      source: notifRow.updatedAt ? 'database' : 'none',
      summary: `Email ${notifRow.value.emailEnabled !== false ? 'on' : 'off'} · WhatsApp ${notifRow.value.whatsappEnabled !== false ? 'on' : 'off'} · In-app on`,
      detail: 'Global default delivery channels, bilingual language preference, and escalation email.',
      hasEncryptedSecrets: false,
      encryptionInvalid: false,
      updatedAt: notifRow.updatedAt,
      updatedBy: notifRow.updatedBy,
    },
  ];

  return { checkedAt, encryptionKeyPersistent: encPersistent, items };
}

export async function runAllConfigDiagnostics() {
  await hydratePlatformRuntimeConfigs();
  const [dbDiag, smtp, supabase, cloudinary, whatsapp, payments, ai] = await Promise.all([
    getDatabaseDiagnostics().catch((e: any) => ({ neonConnected: false, error: e?.message || 'DB error' })),
    testSmtpConnection().catch((e: any) => ({ configured: false, connected: false, error: e?.message || 'SMTP error' })),
    testSupabaseConnection().catch((e: any) => ({ configured: false, connected: false, error: e?.message || 'Supabase error' })),
    testCloudinaryConnection().catch((e: any) => ({ configured: false, connected: false, error: e?.message || 'Cloudinary error' })),
    testWhatsappConnection().catch((e: any) => ({ ok: false, status: 'error', error: e?.message || 'WhatsApp error' })),
    testPaymentGatewayConfig().catch((e: any) => ({ ok: false, status: 'invalid' as const, error: e?.message || 'Payment error' })),
    testAiConfig().catch((e: any) => ({ ok: false, status: 'invalid' as const, error: e?.message || 'AI error' })),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    database: dbDiag,
    smtp,
    supabase,
    cloudinary,
    whatsapp,
    payments,
    ai,
  };
}
