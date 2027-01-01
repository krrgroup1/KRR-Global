import { Router, type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import { dbQueryAll, dbQueryOne, dbExecute } from './db.ts';
import {
  checkRateLimit,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  sanitizeUserRow,
  validatePasswordStrength,
  writeAuditLog,
} from './security.ts';
import { isPlatformSuperAdminEmail, resolveDutyPostPortal, resolveUserPermissions, serializePermissionMatrix } from './rbac.ts';
import { requireAuth, requirePasswordChanged, requirePlatformSuperAdmin } from './routes.ts';
import { getApiKeyHmacSecret, getWebhookSigningSecret } from './services/envSecretsService.ts';
import { syncAndGetSchoolSubscriptionState } from './services/subscriptionService.ts';

function hmacApiKey(rawKey: string): string {
  return crypto.createHmac('sha256', getApiKeyHmacSecret()).update(rawKey).digest('hex');
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  if (!ip) return true;
  if (ip === '::1' || ip === '0:0:0:0:0:0:0:1') return true;
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (!net.isIP(ip)) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 127) return true;
    if (parts[0] === 10) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  } else {
    const low = ip.toLowerCase();
    if (low === '::1' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80')) return true;
  }
  return false;
}

async function validateSafeWebhookUrl(rawUrl: string): Promise<{ ok: true; normalized: string } | { ok: false; reason: string }> {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'https:') {
      return { ok: false, reason: 'Webhook endpoints must use HTTPS.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return { ok: false, reason: 'Local or internal hostnames are blocked for outbound webhooks.' };
    }
    if (net.isIP(host)) {
      if (isPrivateOrLoopbackIp(host)) {
        return { ok: false, reason: 'Private or loopback IP addresses are blocked for outbound webhooks.' };
      }
      return { ok: true, normalized: parsed.toString() };
    }
    try {
      const lookups = await dns.lookup(host, { all: true });
      if (!lookups.length || lookups.some((entry) => isPrivateOrLoopbackIp(entry.address))) {
        return { ok: false, reason: 'Webhook hostname resolves to a restricted private/loopback network.' };
      }
    } catch {
      // Allow valid public hostnames in offline test environments unless visibly private
      if (host.includes('127.0.0.1') || host.includes('169.254')) {
        return { ok: false, reason: 'Restricted webhook host rejected.' };
      }
    }
    return { ok: true, normalized: parsed.toString() };
  } catch {
    return { ok: false, reason: 'Invalid webhook URL format.' };
  }
}

async function ensureDeveloperAccountForUser(user: any): Promise<any> {
  const existing = await dbQueryOne<any>(`SELECT * FROM developer_accounts WHERE user_id = ?`, [user.id]);
  if (existing) return existing;

  const id = `dev_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  await dbExecute(
    `INSERT INTO developer_accounts (id, user_id, school_id, full_name, email, company_name, website_url, verification_status, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, '', 'verified', 'active', ?, ?)`,
    [id, user.id, user.schoolId || null, user.displayName || user.email, user.email.toLowerCase(), 'Independent Integration Partner', now, now]
  );
  return dbQueryOne<any>(`SELECT * FROM developer_accounts WHERE id = ?`, [id]);
}

async function dispatchSignedWebhookEvent(params: {
  schoolId: string;
  eventType: string;
  payload: Record<string, any>;
  onlyWebhookId?: string;
}): Promise<Array<{ webhookId: string; status: string; responseStatus: number | null; error?: string }>> {
  const hooks = params.onlyWebhookId
    ? await dbQueryAll<any>(`SELECT * FROM api_webhooks WHERE id = ? AND is_active = 1`, [params.onlyWebhookId])
    : await dbQueryAll<any>(
        `SELECT w.* FROM api_webhooks w
         JOIN developer_apps a ON a.id = w.app_id
         WHERE w.is_active = 1 AND a.status = 'active' AND (a.target_school_id IS NULL OR a.target_school_id = '' OR a.target_school_id = ?)`,
        [params.schoolId]
      );

  const results: Array<{ webhookId: string; status: string; responseStatus: number | null; error?: string }> = [];
  const now = new Date().toISOString();

  for (const hook of hooks) {
    let subscribed: string[] = [];
    try {
      subscribed = JSON.parse(hook.events_json || '[]');
    } catch {
      subscribed = [];
    }
    if (!params.onlyWebhookId && subscribed.length > 0 && !subscribed.includes(params.eventType) && !subscribed.includes('*')) {
      continue;
    }

    const deliveryId = `whd_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const bodyObj = {
      id: deliveryId,
      event: params.eventType,
      schoolId: params.schoolId,
      timestamp: now,
      data: params.payload,
    };
    const bodyJson = JSON.stringify(bodyObj);
    const ts = Math.floor(Date.now() / 1000).toString();
    const sigSecret = hook.secret_preview ? `${getWebhookSigningSecret()}:${hook.id}` : getWebhookSigningSecret();
    const signature = crypto.createHmac('sha256', sigSecret).update(`${ts}.${bodyJson}`).digest('hex');

    const safeCheck = await validateSafeWebhookUrl(hook.endpoint_url);
    if (safeCheck.ok === false) {
      await dbExecute(
        `INSERT INTO api_webhook_deliveries (id, webhook_id, event_type, payload_json, signature_header, response_status, response_body, attempt_count, status, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, 1, 'blocked_ssrf', ?)`,
        [deliveryId, hook.id, params.eventType, bodyJson, `sha256=${signature}`, safeCheck.reason, now]
      );
      results.push({ webhookId: hook.id, status: 'blocked_ssrf', responseStatus: null, error: safeCheck.reason });
      continue;
    }

    let responseStatus: number | null = null;
    let responseBody = '';
    let status = 'failed';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(safeCheck.normalized, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'KRR-Global-Webhooks/1.0',
          'X-Krr-Event': params.eventType,
          'X-Krr-Timestamp': ts,
          'X-Krr-Signature': `sha256=${signature}`,
        },
        body: bodyJson,
        signal: controller.signal,
      });
      clearTimeout(timer);
      responseStatus = resp.status;
      responseBody = (await resp.text()).slice(0, 1000);
      status = resp.ok ? 'delivered' : 'failed';
    } catch (e: any) {
      responseBody = e?.message || 'Network delivery timeout';
      status = 'failed';
    }

    await dbExecute(
      `INSERT INTO api_webhook_deliveries (id, webhook_id, event_type, payload_json, signature_header, response_status, response_body, attempt_count, status, delivered_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      [deliveryId, hook.id, params.eventType, bodyJson, `sha256=${signature}`, responseStatus, responseBody, status, status === 'delivered' ? now : null, now]
    );

    results.push({ webhookId: hook.id, status, responseStatus });
  }

  return results;
}

interface GatewayRequestContext {
  keyId: string;
  developerId: string;
  appId: string;
  licenseId: string;
  targetSchoolId: string | null;
  scopes: string[];
  allowedProducts: string[];
}

declare global {
  namespace Express {
    interface Request {
      gatewayAuth?: GatewayRequestContext;
    }
  }
}

export function buildDeveloperMarketplaceRouter(): Router {
  const router = Router();

  // ============================================================================
  // 1. PUBLIC MARKETPLACE CATALOG & OPENAPI 3.1 SPECIFICATION
  // ============================================================================
  router.get('/marketplace/catalog', async (_req, res, next) => {
    try {
      const [products, plans, methods, schools] = await Promise.all([
        dbQueryAll<any>(`SELECT * FROM api_products WHERE is_active = 1 ORDER BY sort_order ASC`),
        dbQueryAll<any>(`SELECT * FROM api_plans WHERE is_active = 1 ORDER BY sort_order ASC`),
        dbQueryAll<any>(`SELECT id, code, name, provider_type, account_name, account_number, ussd_code, instructions, currency FROM payment_methods WHERE is_enabled = 1 ORDER BY display_order ASC`),
        dbQueryAll<any>(`SELECT id, tenant_code, name, short_name, country, default_language, default_currency, status FROM schools WHERE status = 'active' ORDER BY name ASC`),
      ]);

      res.json({
        products: products.map((p) => ({
          id: p.id,
          code: p.code,
          name: p.name,
          frName: p.fr_name,
          description: p.description,
          frDescription: p.fr_description,
          httpMethod: String(p.endpoint_pattern || '').includes('/admissions') ? 'POST' : 'GET',
          endpointPattern: p.endpoint_pattern,
          requiredScopes: JSON.parse(p.required_scopes_json || '[]'),
          category: p.category,
        })),
        plans: plans.map((pl) => ({
          id: pl.id,
          code: pl.code,
          name: pl.name,
          frName: pl.fr_name,
          description: pl.description,
          frDescription: pl.fr_description,
          monthlyPrice: Number(pl.monthly_price),
          annualPrice: Number(pl.annual_price),
          currency: pl.currency,
          monthlyQuota: Number(pl.monthly_quota),
          rateLimitPerMin: Number(pl.rate_limit_per_min),
          burstLimit: Number(pl.burst_limit),
          maxApiKeys: Number(pl.max_api_keys ?? 2),
          ipAllowlistEnabled: Boolean(pl.ip_allowlist_enabled),
          openapiAccess: Boolean(pl.openapi_access),
          multiTenantAccess: Boolean(pl.multi_tenant_access),
          prioritySupport: Boolean(pl.priority_support),
          includedProducts: JSON.parse(pl.included_products_json || '[]'),
          includedScopes: JSON.parse(pl.included_scopes_json || '[]'),
          requiresApproval: Boolean(pl.requires_approval),
        })),
        paymentMethods: methods.map((pm) => ({
          id: pm.id,
          code: pm.code,
          name: pm.name,
          providerType: pm.provider_type,
          accountName: pm.account_name,
          accountNumber: pm.account_number,
          ussdCode: pm.ussd_code,
          instructions: pm.instructions,
          currency: pm.currency,
        })),
        schoolsDirectory: schools,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/marketplace/openapi.json', async (req, res) => {
    // Enforce OpenAPI 3.1 schema access duty: Platform Super Admins always allowed,
    // otherwise require an authenticated developer or valid API key on a plan with openapi_access = 1.
    const rawApiKey = String(req.headers['x-api-key'] || '').trim() ||
      (String(req.headers.authorization || '').startsWith('Bearer krr_')
        ? String(req.headers.authorization).slice(7).trim()
        : '');
    const authHeader = String(req.headers.authorization || '');
    const bearerToken = authHeader.startsWith('Bearer ') && !authHeader.startsWith('Bearer krr_')
      ? authHeader.slice(7).trim()
      : '';
    const nowIso = new Date().toISOString();
    let openapiAllowed = false;

    if (rawApiKey) {
      const keyRow = await dbQueryOne<any>(
        `SELECT k.status as key_status, k.expires_at as key_exp, l.status as lic_status, l.expires_at as lic_exp, l.openapi_access
         FROM api_keys k JOIN api_licenses l ON l.id = k.license_id
         WHERE k.key_hash = ?`,
        [hmacApiKey(rawApiKey)]
      ).catch(() => null);
      if (
        keyRow &&
        keyRow.key_status === 'active' &&
        (!keyRow.key_exp || keyRow.key_exp > nowIso) &&
        keyRow.lic_status === 'active' &&
        (!keyRow.lic_exp || keyRow.lic_exp > nowIso) &&
        Number(keyRow.openapi_access || 0) === 1
      ) {
        openapiAllowed = true;
      }
    } else if (bearerToken) {
      const ses = await dbQueryOne<any>(
        `SELECT user_id FROM sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?`,
        [hashToken(bearerToken), nowIso]
      ).catch(() => null);
      if (ses) {
        const usr = await dbQueryOne<any>(`SELECT id, email, role FROM users WHERE id = ?`, [ses.user_id]).catch(() => null);
        if (usr && (usr.role === 'super_admin' || (await isPlatformSuperAdminEmail(usr.email).catch(() => false)))) {
          openapiAllowed = true;
        } else if (usr) {
          const dev = await dbQueryOne<any>(`SELECT id FROM developer_accounts WHERE user_id = ?`, [usr.id]).catch(() => null);
          if (dev) {
            const lic = await dbQueryOne<any>(
              `SELECT id FROM api_licenses
               WHERE developer_id = ? AND status = 'active'
                 AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)
                 AND COALESCE(openapi_access, 0) = 1
               LIMIT 1`,
              [dev.id, nowIso]
            ).catch(() => null);
            if (lic) openapiAllowed = true;
          }
        }
      }
    }

    if (!openapiAllowed) {
      return res.status(403).json({
        error: 'OpenAPI 3.1 schema access requires an active API plan with OpenAPI 3.1 access enabled (e.g. Enterprise Multi-Tenant Gateway).',
        code: 'OPENAPI_PLAN_REQUIRED',
      });
    }

    const { getResolvedDomainConfig } = await import('./services/domainConfigService.ts');
    const domainCfg = await getResolvedDomainConfig().catch(() => null);
    const primaryDomain = domainCfg?.primaryDomain || 'https://krrglobal.online';
    const contactEmail = domainCfg?.supportEmail || 'kreboya603@gmail.com';
    res.json({
      openapi: '3.1.0',
      info: {
        title: 'KRR Global Developer API Marketplace Gateway',
        version: '1.0.0',
        description: 'Official bilingual EN/FR School Management, Academic Structure, Admissions, and Cryptographic Verification APIs for KRR Global.',
        contact: { email: contactEmail, url: primaryDomain },
      },
      servers: [{ url: `${primaryDomain}/api/gateway/v1`, description: 'Production Gateway' }],
      components: {
        securitySchemes: {
          ApiKeyAuth: {
            type: 'apiKey',
            in: 'header',
            name: 'X-API-Key',
            description: 'Cryptographic API Key issued once upon creation in the Developer Portal (krr_live_... or krr_test_...).',
          },
        },
      },
      security: [{ ApiKeyAuth: [] }],
      paths: {
        '/schools/{schoolId}/structure': {
          get: {
            summary: 'Retrieve bilingual education systems, programmes, sections, technical trades, class levels, and academic periods',
            parameters: [{ name: 'schoolId', in: 'path', required: true, schema: { type: 'string' } }],
            responses: { '200': { description: 'Active academic structure for authorized school tenant' }, '401': { description: 'Invalid or revoked key' }, '402': { description: 'School subscription expired' }, '429': { description: 'Quota or rate limit exceeded' } },
          },
        },
        '/schools/{schoolId}/grading-scales': {
          get: {
            summary: 'Retrieve configured /20 or custom grading intervals and competency remarks',
            parameters: [{ name: 'schoolId', in: 'path', required: true, schema: { type: 'string' } }],
            responses: { '200': { description: 'Active grading scales & competency legend' } },
          },
        },
        '/schools/{schoolId}/fee-schedules': {
          get: {
            summary: 'Retrieve published tuition fee schedules, categories, and currency policies (XAF/USD/EUR)',
            parameters: [{ name: 'schoolId', in: 'path', required: true, schema: { type: 'string' } }],
            responses: { '200': { description: 'Published fee categories and class fee schedules' } },
          },
        },
        '/health': {
          get: {
            summary: 'Live API gateway and database health check',
            security: [],
            responses: { '200': { description: 'Gateway healthy with live DB latency' } },
          },
        },
        '/schools/{schoolId}/students': {
          get: {
            summary: 'Retrieve paginated enrolled students across Nursery, Primary, and Secondary (safe projection)',
            parameters: [
              { name: 'schoolId', in: 'path', required: true, schema: { type: 'string' } },
              { name: 'level', in: 'query', schema: { type: 'string', enum: ['nursery', 'primary', 'secondary'] } },
              { name: 'limit', in: 'query', schema: { type: 'integer', default: 50, maximum: 200 } },
              { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 } },
            ],
            responses: { '200': { description: 'Paginated enrolled students list' } },
          },
        },
        '/schools/{schoolId}/results': {
          get: {
            summary: 'Retrieve published academic results across Nursery, Primary, and Secondary',
            parameters: [
              { name: 'schoolId', in: 'path', required: true, schema: { type: 'string' } },
              { name: 'studentId', in: 'query', schema: { type: 'string' } },
              { name: 'academicYearId', in: 'query', schema: { type: 'string' } },
              { name: 'periodId', in: 'query', schema: { type: 'string' } },
              { name: 'level', in: 'query', schema: { type: 'string', enum: ['nursery', 'primary', 'secondary'] } },
            ],
            responses: { '200': { description: 'Published academic results' } },
          },
        },
        '/schools/{schoolId}/attendance': {
          get: {
            summary: 'Retrieve daily student attendance records',
            parameters: [
              { name: 'schoolId', in: 'path', required: true, schema: { type: 'string' } },
              { name: 'date', in: 'query', schema: { type: 'string', example: '2026-10-15' } },
              { name: 'studentId', in: 'query', schema: { type: 'string' } },
            ],
            responses: { '200': { description: 'Daily attendance records' } },
          },
        },
        '/schools/{schoolId}/admissions': {
          get: {
            summary: 'List prospective student admissions applications and stages',
            parameters: [
              { name: 'schoolId', in: 'path', required: true, schema: { type: 'string' } },
              { name: 'stage', in: 'query', schema: { type: 'string' } },
            ],
            responses: { '200': { description: 'Admissions applications list' } },
          },
          post: {
            summary: 'Submit a prospective student admission application and trigger admission.created signed webhooks',
            parameters: [{ name: 'schoolId', in: 'path', required: true, schema: { type: 'string' } }],
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['applicantName', 'targetClassLevelId', 'guardianName', 'guardianPhone'],
                    properties: {
                      applicantName: { type: 'string' },
                      dateOfBirth: { type: 'string' },
                      gender: { type: 'string' },
                      targetClassLevelId: { type: 'string' },
                      guardianName: { type: 'string' },
                      guardianEmail: { type: 'string' },
                      guardianPhone: { type: 'string' },
                      notes: { type: 'string' },
                    },
                  },
                },
              },
            },
            responses: { '201': { description: 'Admission application persisted and webhook queued' } },
          },
        },
        '/verify/receipt/{code}': {
          get: {
            summary: 'Verify an official fee payment receipt and retrieve its cryptographic SHA-256 verification digest',
            parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string' } }],
            responses: { '200': { description: 'Receipt verification result & cryptographic hash' }, '404': { description: 'Receipt code not found' } },
          },
        },
        '/verify/report-card/{code}': {
          get: {
            summary: 'Verify an official digital report card authenticity and retrieve its SHA-256 digest',
            parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string' } }],
            responses: { '200': { description: 'Official report card authenticity confirmation' }, '404': { description: 'Report card code not found' } },
          },
        },
      },
    });
  });

  // ============================================================================
  // 2. DEVELOPER ONBOARDING & AUTHENTICATED DEVELOPER PORTAL
  // ============================================================================
  router.post('/developer/register', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      if (!checkRateLimit(`dev_reg:${ip}`, 8, 60_000)) {
        return res.status(429).json({ error: 'Too many developer registration attempts. Please wait a minute.' });
      }
      const { fullName, email, password, companyName, websiteUrl, schoolId } = req.body || {};
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!fullName || !cleanEmail || !cleanEmail.includes('@') || !password) {
        return res.status(400).json({ error: 'Full name, valid email, and password are required.' });
      }
      const strengthErr = validatePasswordStrength(String(password), 8);
      if (strengthErr) return res.status(400).json({ error: strengthErr });

      const existing = await dbQueryOne(`SELECT id FROM users WHERE LOWER(email) = ?`, [cleanEmail]);
      if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      }

      const targetSchoolId = schoolId ? String(schoolId) : 'platform';
      const userId = `usr_dev_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const devId = `dev_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO users (id, school_id, email, username, display_name, password_hash, role, duty_post_code, additional_roles_json, status, must_change_password, email_verified, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'developer', 'developer', '[]', 'active', 0, 1, ?, ?)`,
        [userId, targetSchoolId, cleanEmail, cleanEmail.split('@')[0], String(fullName).trim(), hashPassword(String(password)), now, now]
      );

      await dbExecute(
        `INSERT INTO developer_accounts (id, user_id, school_id, full_name, email, company_name, website_url, verification_status, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'verified', 'active', ?, ?)`,
        [devId, userId, targetSchoolId, String(fullName).trim(), cleanEmail, String(companyName || 'Independent Developer').trim(), String(websiteUrl || '').trim(), now, now]
      );

      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashToken(rawToken);
      const sessionId = `ses_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
      await dbExecute(
        `INSERT INTO sessions (id, user_id, school_id, token_hash, ip_address, user_agent, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [sessionId, userId, targetSchoolId, tokenHash, ip, String(req.headers['user-agent'] || '').slice(0, 200), expiresAt, now]
      );

      const userRow = await dbQueryOne<any>(`SELECT * FROM users WHERE id = ?`, [userId]);
      const safeUser = { ...sanitizeUserRow(userRow)!, isPlatformSuperAdmin: false };
      const perms = await resolveUserPermissions(targetSchoolId, safeUser);
      const portalResolution = await resolveDutyPostPortal(targetSchoolId, 'developer', safeUser);

      await writeAuditLog({
        schoolId: targetSchoolId,
        action: 'DEVELOPER_ACCOUNT_REGISTERED',
        entityType: 'developer_account',
        entityId: devId,
        actorUserId: userId,
        actorEmail: cleanEmail,
        actorName: String(fullName).trim(),
        actorRole: 'developer',
        details: `Registered new Developer API Marketplace partner account (${companyName || 'Independent'}).`,
        ipAddress: ip,
      });

      res.status(201).json({
        token: rawToken,
        user: safeUser,
        permissions: serializePermissionMatrix(perms),
        portalResolution,
        developerAccount: await dbQueryOne(`SELECT * FROM developer_accounts WHERE id = ?`, [devId]),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/developer/profile', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const [apps, licenses, keys, webhooks] = await Promise.all([
        dbQueryAll<any>(`SELECT * FROM developer_apps WHERE developer_id = ? ORDER BY created_at DESC`, [dev.id]),
        dbQueryAll<any>(
          `SELECT l.*, p.name as plan_name, p.code as plan_code, p.monthly_quota as plan_quota, p.rate_limit_per_min as plan_rate
           FROM api_licenses l LEFT JOIN api_plans p ON p.id = l.plan_id
           WHERE l.developer_id = ? ORDER BY l.created_at DESC`,
          [dev.id]
        ),
        dbQueryAll<any>(
          `SELECT id, app_id, license_id, developer_id, environment, label, key_prefix, scopes_json, status, last_used_at, expires_at, revoked_at, created_at
           FROM api_keys WHERE developer_id = ? ORDER BY created_at DESC`,
          [dev.id]
        ),
        dbQueryAll<any>(
          `SELECT w.id, w.app_id, w.endpoint_url, w.events_json, w.secret_preview, w.is_active, w.created_at, w.updated_at
           FROM api_webhooks w JOIN developer_apps a ON a.id = w.app_id
           WHERE a.developer_id = ? ORDER BY w.created_at DESC`,
          [dev.id]
        ),
      ]);

      res.json({
        developerAccount: dev,
        apps,
        licenses: licenses.map((l) => ({
          ...l,
          allowedProducts: JSON.parse(l.allowed_products_json || '[]'),
          allowedScopes: JSON.parse(l.allowed_scopes_json || '[]'),
        })),
        keys: keys.map((k) => ({ ...k, scopes: JSON.parse(k.scopes_json || '[]') })),
        webhooks: webhooks.map((w) => ({ ...w, events: JSON.parse(w.events_json || '[]') })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/developer/overview', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const [apps, licenses, keys, webhooks, usageLogs, summaryRow, webhookDeliveries] = await Promise.all([
        dbQueryAll<any>(`SELECT * FROM developer_apps WHERE developer_id = ? ORDER BY created_at DESC`, [dev.id]),
        dbQueryAll<any>(
          `SELECT l.*, p.name as plan_name, p.code as plan_code
           FROM api_licenses l LEFT JOIN api_plans p ON p.id = l.plan_id
           WHERE l.developer_id = ? ORDER BY l.created_at DESC`,
          [dev.id]
        ),
        dbQueryAll<any>(
          `SELECT id, app_id, license_id, developer_id, environment, label, key_prefix, scopes_json, status, last_used_at, expires_at, revoked_at, created_at
           FROM api_keys WHERE developer_id = ? ORDER BY created_at DESC`,
          [dev.id]
        ),
        dbQueryAll<any>(
          `SELECT w.id, w.app_id, w.endpoint_url, w.events_json, w.secret_preview, w.is_active, w.created_at, w.updated_at
           FROM api_webhooks w JOIN developer_apps a ON a.id = w.app_id
           WHERE a.developer_id = ? ORDER BY w.created_at DESC`,
          [dev.id]
        ),
        dbQueryAll<any>(`SELECT * FROM api_usage_logs WHERE developer_id = ? ORDER BY created_at DESC LIMIT 120`, [dev.id]),
        dbQueryOne<any>(
          `SELECT CAST(COUNT(*) AS INTEGER) as total_calls,
                  CAST(SUM(CASE WHEN status_code >= 200 AND status_code < 400 THEN 1 ELSE 0 END) AS INTEGER) as success_calls,
                  CAST(AVG(latency_ms) AS INTEGER) as avg_latency_ms
           FROM api_usage_logs WHERE developer_id = ?`,
          [dev.id]
        ),
        dbQueryAll<any>(
          `SELECT d.* FROM api_webhook_deliveries d
           JOIN api_webhooks w ON w.id = d.webhook_id
           JOIN developer_apps a ON a.id = w.app_id
           WHERE a.developer_id = ? ORDER BY d.created_at DESC LIMIT 60`,
          [dev.id]
        ),
      ]);

      res.json({
        developerAccount: dev,
        apps,
        licenses: licenses.map((l) => ({
          ...l,
          allowedProducts: JSON.parse(l.allowed_products_json || '[]'),
          allowedScopes: JSON.parse(l.allowed_scopes_json || '[]'),
        })),
        keys: keys.map((k) => ({ ...k, scopes: JSON.parse(k.scopes_json || '[]') })),
        webhooks: webhooks.map((w) => ({ ...w, events: JSON.parse(w.events_json || '[]') })),
        usageLogs,
        usageSummary: {
          totalRequests: Number(summaryRow?.total_calls || 0),
          successfulRequests: Number(summaryRow?.success_calls || 0),
          avgLatencyMs: Number(summaryRow?.avg_latency_ms || 0),
        },
        webhookDeliveries,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/developer/profile', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const b = req.body || {};
      await dbExecute(
        `UPDATE developer_accounts SET full_name = ?, company_name = ?, website_url = ?, updated_at = ? WHERE id = ?`,
        [b.fullName ?? dev.full_name, b.companyName ?? dev.company_name, b.websiteUrl ?? dev.website_url, new Date().toISOString(), dev.id]
      );
      res.json({ developerAccount: await dbQueryOne(`SELECT * FROM developer_accounts WHERE id = ?`, [dev.id]) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/developer/apps', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const { appName, name, description, environment, targetSchoolId, callbackUrl, ipAllowlist } = req.body || {};
      const resolvedAppName = String(appName || name || '').trim();
      if (resolvedAppName.length < 2) {
        return res.status(400).json({ error: 'Application name is required.' });
      }
      if (callbackUrl) {
        const safe = await validateSafeWebhookUrl(callbackUrl);
        if (safe.ok === false) return res.status(400).json({ error: safe.reason });
      }
      const parsedIps = Array.isArray(ipAllowlist)
        ? ipAllowlist.map((s) => String(s || '').trim()).filter(Boolean)
        : typeof ipAllowlist === 'string'
        ? ipAllowlist.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
        : [];
      for (const ipEntry of parsedIps) {
        const ipBase = ipEntry.split('/')[0];
        if (net.isIP(ipBase) === 0) {
          return res.status(400).json({ error: `Invalid IP allowlist entry '${ipEntry}'. Use valid IPv4/IPv6 or CIDR notation.` });
        }
      }

      const id = `app_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO developer_apps (id, developer_id, app_name, description, environment, target_school_id, callback_url, ip_allowlist_json, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        [
          id,
          dev.id,
          resolvedAppName,
          String(description || '').trim(),
          environment === 'production' ? 'production' : 'sandbox',
          targetSchoolId ? String(targetSchoolId).trim() : null,
          String(callbackUrl || '').trim(),
          JSON.stringify(parsedIps),
          now,
          now,
        ]
      );

      res.status(201).json({ app: await dbQueryOne(`SELECT * FROM developer_apps WHERE id = ?`, [id]) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/developer/apps/:id', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const app = await dbQueryOne<any>(`SELECT * FROM developer_apps WHERE id = ? AND developer_id = ?`, [req.params.id, dev.id]);
      if (!app) return res.status(404).json({ error: 'Developer application not found.' });

      const b = req.body || {};
      const nowIso = new Date().toISOString();
      const appLicenses = await dbQueryAll<any>(
        `SELECT * FROM api_licenses WHERE app_id = ? AND developer_id = ? AND status = 'active' AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)`,
        [app.id, dev.id, nowIso]
      );

      let nextAllowlistJson = app.ip_allowlist_json || '[]';
      if (b.ipAllowlist !== undefined) {
        const parsedIps = Array.isArray(b.ipAllowlist)
          ? b.ipAllowlist.map((s: any) => String(s || '').trim()).filter(Boolean)
          : typeof b.ipAllowlist === 'string'
          ? b.ipAllowlist.split(/[\n,;]+/).map((s: string) => s.trim()).filter(Boolean)
          : [];
        if (parsedIps.length > 0 && !appLicenses.some((l) => Number(l.ip_allowlist_enabled || 0) === 1)) {
          return res.status(403).json({
            error: 'IP allowlisting requires an active API plan with IP allowlisting enabled.',
            code: 'IP_ALLOWLIST_PLAN_REQUIRED',
          });
        }
        for (const ipEntry of parsedIps) {
          const ipBase = ipEntry.split('/')[0];
          if (net.isIP(ipBase) === 0) {
            return res.status(400).json({ error: `Invalid IP allowlist entry '${ipEntry}'.` });
          }
        }
        nextAllowlistJson = JSON.stringify(parsedIps);
      }

      let nextSchoolId = app.target_school_id;
      if (b.targetSchoolId !== undefined) {
        const cleaned = b.targetSchoolId ? String(b.targetSchoolId).trim() : null;
        if (!cleaned && !appLicenses.some((l) => Number(l.multi_tenant_access || 0) === 1)) {
          return res.status(403).json({
            error: 'Multi-school tenant access (unscoped app) requires an active Enterprise Multi-Tenant API plan.',
            code: 'MULTI_TENANT_REQUIRED',
          });
        }
        nextSchoolId = cleaned;
      }

      let nextCallbackUrl = app.callback_url || '';
      if (b.callbackUrl !== undefined) {
        const rawCb = String(b.callbackUrl || '').trim();
        if (rawCb) {
          const safe = await validateSafeWebhookUrl(rawCb);
          if (safe.ok === false) return res.status(400).json({ error: safe.reason });
          nextCallbackUrl = safe.normalized;
        } else {
          nextCallbackUrl = '';
        }
      }

      await dbExecute(
        `UPDATE developer_apps
         SET app_name = ?, description = ?, target_school_id = ?, callback_url = ?, ip_allowlist_json = ?, updated_at = ?
         WHERE id = ?`,
        [
          b.appName !== undefined ? String(b.appName).trim() : app.app_name,
          b.description !== undefined ? String(b.description).trim() : app.description,
          nextSchoolId,
          nextCallbackUrl,
          nextAllowlistJson,
          nowIso,
          app.id,
        ]
      );
      res.json({ app: await dbQueryOne(`SELECT * FROM developer_apps WHERE id = ?`, [app.id]) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/developer/apps/:id', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const app = await dbQueryOne<any>(`SELECT * FROM developer_apps WHERE id = ? AND developer_id = ?`, [req.params.id, dev.id]);
      if (!app) return res.status(404).json({ error: 'Developer application not found.' });
      const now = new Date().toISOString();
      await dbExecute(`UPDATE developer_apps SET status = 'archived', updated_at = ? WHERE id = ?`, [now, app.id]);
      await dbExecute(`UPDATE api_keys SET status = 'revoked', revoked_at = ? WHERE app_id = ? AND status = 'active'`, [now, app.id]);
      await dbExecute(`UPDATE api_webhooks SET is_active = 0, updated_at = ? WHERE app_id = ?`, [now, app.id]);
      await writeAuditLog({
        schoolId: app.target_school_id || 'platform',
        action: 'DEVELOPER_APP_ARCHIVED',
        entityType: 'developer_app',
        entityId: app.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Archived developer app '${app.app_name}' and revoked its active keys/webhooks.`,
      }).catch(() => {});
      res.json({ ok: true, id: app.id, status: 'archived' });
    } catch (err) {
      next(err);
    }
  });

  router.post('/developer/licenses', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const { appId, planId, billingCycle, paymentMethodCode, transactionRef, payerPhone } = req.body || {};
      if (!appId || !planId) return res.status(400).json({ error: 'Application ID and API Plan ID are required.' });

      const [app, plan] = await Promise.all([
        dbQueryOne<any>(`SELECT * FROM developer_apps WHERE id = ? AND developer_id = ?`, [appId, dev.id]),
        dbQueryOne<any>(`SELECT * FROM api_plans WHERE id = ? AND is_active = 1`, [planId]),
      ]);
      if (!app) return res.status(404).json({ error: 'Developer application not found.' });
      if (!plan) return res.status(404).json({ error: 'Selected API plan not found.' });

      const cycle = billingCycle === 'annual' ? 'annual' : 'monthly';
      const amount = cycle === 'annual' ? Number(plan.annual_price) : Number(plan.monthly_price);
      const autoApprove = amount === 0 || !plan.requires_approval;

      if (!autoApprove && (!paymentMethodCode || !transactionRef || !payerPhone)) {
        return res.status(400).json({ error: 'MoMo or Orange Money payment method, transaction reference, and payer phone are required for paid API plans.' });
      }

      const id = `lic_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const currentMonth = now.slice(0, 7);
      const days = cycle === 'annual' ? 365 : 30;
      const expiresAt = autoApprove ? new Date(Date.now() + days * 86_400_000).toISOString() : null;
      const status = autoApprove ? 'active' : 'pending_approval';

      await dbExecute(
        `INSERT INTO api_licenses (
           id, developer_id, app_id, plan_id, billing_cycle, amount, currency,
           payment_method_code, transaction_ref, payer_phone, status,
           monthly_quota, quota_used, quota_reset_month, rate_limit_per_min, burst_limit,
           max_api_keys, ip_allowlist_enabled, openapi_access, multi_tenant_access, priority_support,
           allowed_products_json, allowed_scopes_json, verified_by, starts_at, expires_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, dev.id, app.id, plan.id, cycle, amount, plan.currency || 'XAF',
          String(paymentMethodCode || 'free_sandbox'), String(transactionRef || 'SANDBOX-AUTO'), String(payerPhone || ''), status,
          Number(plan.monthly_quota), currentMonth, Number(plan.rate_limit_per_min), Number(plan.burst_limit),
          Math.max(1, Number(plan.max_api_keys ?? 2)),
          Number(plan.ip_allowlist_enabled || 0),
          Number(plan.openapi_access || 0),
          Number(plan.multi_tenant_access || 0),
          Number(plan.priority_support || 0),
          plan.included_products_json, plan.included_scopes_json,
          autoApprove ? 'system_auto' : null, autoApprove ? now : null, expiresAt, now, now,
        ]
      );

      if (!autoApprove) {
        await dbExecute(
          `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
           VALUES (?, 'platform', NULL, 'super_admin', ?, ?, 'api_marketplace', 0, ?)`,
          [
            `ntf_apilic_${Date.now()}`,
            `New API Plan License Pending: ${app.app_name}`,
            `${dev.full_name} requested ${plan.name} (${cycle}) for ${plan.currency} ${amount.toLocaleString()}. Ref: ${transactionRef}.`,
            now,
          ]
        ).catch(() => {});
      }

      res.status(201).json({ license: await dbQueryOne(`SELECT * FROM api_licenses WHERE id = ?`, [id]) });
    } catch (err) {
      next(err);
    }
  });

  // Cryptographic API Key Creation (Secret shown STRICTLY ONCE, stored one-way HMAC-SHA256)
  router.post('/developer/keys', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const { appId, licenseId, label, environment, scopes, expiresInDays } = req.body || {};
      if (!appId || !licenseId) return res.status(400).json({ error: 'Application ID and License ID are required.' });

      const [app, lic] = await Promise.all([
        dbQueryOne<any>(`SELECT * FROM developer_apps WHERE id = ? AND developer_id = ?`, [appId, dev.id]),
        dbQueryOne<any>(`SELECT * FROM api_licenses WHERE id = ? AND developer_id = ? AND app_id = ?`, [licenseId, dev.id, appId]),
      ]);
      if (!app) return res.status(404).json({ error: 'Developer app not found.' });
      if (!lic) return res.status(404).json({ error: 'License not found for this application.' });
      if (lic.status !== 'active') {
        return res.status(403).json({ error: `License status is '${lic.status}'. Active approval is required before issuing API keys.` });
      }
      if (lic.expires_at && lic.expires_at <= new Date().toISOString()) {
        return res.status(403).json({ error: 'This API license has expired. Renew before issuing new API keys.', code: 'API_LICENSE_EXPIRED' });
      }

      // Enforce per-license max_api_keys limit strictly against active keys in Neon PostgreSQL
      const maxKeys = Math.max(1, Number(lic.max_api_keys ?? 2));
      const activeKeyCountRow = await dbQueryOne<{ c: number | string }>(
        `SELECT CAST(COUNT(*) AS INTEGER) as c FROM api_keys WHERE license_id = ? AND status = 'active' AND revoked_at IS NULL`,
        [lic.id]
      );
      const activeKeyCount = Number(activeKeyCountRow?.c || 0);
      if (activeKeyCount >= maxKeys) {
        return res.status(403).json({
          error: `API key limit reached: your active plan allows up to ${maxKeys} active API key(s) (${activeKeyCount}/${maxKeys} used). Revoke an existing key or upgrade your plan.`,
          code: 'API_KEY_LIMIT_REACHED',
        });
      }

      const licScopes: string[] = JSON.parse(lic.allowed_scopes_json || '[]');
      const requestedScopes: string[] = Array.isArray(scopes) && scopes.length > 0 ? scopes : licScopes;
      const grantedScopes = requestedScopes.filter((s) => licScopes.includes(s));
      if (grantedScopes.length === 0) {
        return res.status(400).json({ error: 'Requested scopes are not covered by the active API license.' });
      }

      const envMode = environment === 'live' ? 'live' : 'test';
      const rawApiKey = `krr_${envMode}_${crypto.randomBytes(24).toString('base64url')}`;
      const keyPrefix = rawApiKey.slice(0, 16);
      const keyHash = hmacApiKey(rawApiKey);
      const keyId = `key_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const expiresAt = expiresInDays ? new Date(Date.now() + Math.max(1, Number(expiresInDays)) * 86_400_000).toISOString() : null;

      await dbExecute(
        `INSERT INTO api_keys (id, app_id, license_id, developer_id, environment, label, key_prefix, key_hash, scopes_json, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        [keyId, app.id, lic.id, dev.id, envMode, String(label || `${app.app_name} ${envMode} key`).trim(), keyPrefix, keyHash, JSON.stringify(grantedScopes), expiresAt, now]
      );

      await writeAuditLog({
        schoolId: app.target_school_id || '',
        action: 'API_KEY_CREATED',
        entityType: 'api_key',
        entityId: keyId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created ${envMode} API key ${keyPrefix}... for app '${app.app_name}'.`,
      });

      const record = await dbQueryOne<any>(
        `SELECT id, app_id, license_id, developer_id, environment, label, key_prefix, scopes_json, status, expires_at, created_at FROM api_keys WHERE id = ?`,
        [keyId]
      );

      res.status(201).json({
        keyRecord: { ...record, scopes: grantedScopes },
        apiKey: rawApiKey,
        revealOnceWarning: 'Copy and store this API key securely now. It will never be displayed again.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/developer/keys/:id/rotate', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const oldKey = await dbQueryOne<any>(`SELECT * FROM api_keys WHERE id = ? AND developer_id = ?`, [req.params.id, dev.id]);
      if (!oldKey) return res.status(404).json({ error: 'API key not found.' });

      const now = new Date().toISOString();
      await dbExecute(`UPDATE api_keys SET status = 'revoked', revoked_at = ? WHERE id = ?`, [now, oldKey.id]);

      const rawApiKey = `krr_${oldKey.environment === 'live' ? 'live' : 'test'}_${crypto.randomBytes(24).toString('base64url')}`;
      const keyPrefix = rawApiKey.slice(0, 16);
      const keyHash = hmacApiKey(rawApiKey);
      const newKeyId = `key_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;

      await dbExecute(
        `INSERT INTO api_keys (id, app_id, license_id, developer_id, environment, label, key_prefix, key_hash, scopes_json, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        [newKeyId, oldKey.app_id, oldKey.license_id, dev.id, oldKey.environment, `${oldKey.label} (Rotated)`, keyPrefix, keyHash, oldKey.scopes_json, oldKey.expires_at, now]
      );

      const record = await dbQueryOne<any>(
        `SELECT id, app_id, license_id, developer_id, environment, label, key_prefix, scopes_json, status, expires_at, created_at FROM api_keys WHERE id = ?`,
        [newKeyId]
      );

      res.json({
        revokedKeyId: oldKey.id,
        keyRecord: { ...record, scopes: JSON.parse(record.scopes_json || '[]') },
        apiKey: rawApiKey,
        revealOnceWarning: 'Previous key has been revoked. Copy your new API key now; it cannot be recovered later.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/developer/keys/:id', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const key = await dbQueryOne<any>(`SELECT * FROM api_keys WHERE id = ? AND developer_id = ?`, [req.params.id, dev.id]);
      if (!key) return res.status(404).json({ error: 'API key not found.' });
      await dbExecute(`UPDATE api_keys SET status = 'revoked', revoked_at = ? WHERE id = ?`, [new Date().toISOString(), key.id]);
      res.json({ ok: true, id: key.id, status: 'revoked' });
    } catch (err) {
      next(err);
    }
  });

  router.get('/developer/usage', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const logs = await dbQueryAll<any>(
        `SELECT * FROM api_usage_logs WHERE developer_id = ? ORDER BY created_at DESC LIMIT 120`,
        [dev.id]
      );
      const summary = await dbQueryOne<any>(
        `SELECT CAST(COUNT(*) AS INTEGER) as total_calls,
                CAST(SUM(CASE WHEN status_code >= 200 AND status_code < 400 THEN 1 ELSE 0 END) AS INTEGER) as success_calls,
                CAST(SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) AS INTEGER) as error_calls
         FROM api_usage_logs WHERE developer_id = ?`,
        [dev.id]
      );
      res.json({ summary, logs });
    } catch (err) {
      next(err);
    }
  });

  router.post('/developer/webhooks', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const { appId, endpointUrl, events } = req.body || {};
      if (!appId || !endpointUrl) return res.status(400).json({ error: 'Application ID and HTTPS endpoint URL are required.' });
      const app = await dbQueryOne<any>(`SELECT * FROM developer_apps WHERE id = ? AND developer_id = ?`, [appId, dev.id]);
      if (!app) return res.status(404).json({ error: 'Developer app not found.' });

      const safe = await validateSafeWebhookUrl(endpointUrl);
      if (safe.ok === false) return res.status(400).json({ error: safe.reason });

      const id = `wh_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const rawSecret = `whsec_${crypto.randomBytes(24).toString('base64url')}`;
      const secretPreview = `${rawSecret.slice(0, 10)}••••${rawSecret.slice(-4)}`;
      const now = new Date().toISOString();
      const evList = Array.isArray(events) && events.length > 0 ? events : ['admission.created', 'report_card.verified', 'receipt.verified'];

      await dbExecute(
        `INSERT INTO api_webhooks (id, app_id, endpoint_url, events_json, secret_hash, secret_preview, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [id, app.id, safe.normalized, JSON.stringify(evList), hmacApiKey(rawSecret), secretPreview, now, now]
      );

      res.status(201).json({
        webhook: await dbQueryOne(`SELECT id, app_id, endpoint_url, events_json, secret_preview, is_active, created_at FROM api_webhooks WHERE id = ?`, [id]),
        signingSecret: rawSecret,
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/developer/webhooks/:id', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const hook = await dbQueryOne<any>(
        `SELECT w.id FROM api_webhooks w JOIN developer_apps a ON a.id = w.app_id WHERE w.id = ? AND a.developer_id = ?`,
        [req.params.id, dev.id]
      );
      if (!hook) return res.status(404).json({ error: 'Webhook not found.' });
      await dbExecute(`UPDATE api_webhooks SET is_active = 0, updated_at = ? WHERE id = ?`, [new Date().toISOString(), hook.id]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/developer/webhooks/:id', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const hook = await dbQueryOne<any>(
        `SELECT w.* FROM api_webhooks w JOIN developer_apps a ON a.id = w.app_id WHERE w.id = ? AND a.developer_id = ?`,
        [req.params.id, dev.id]
      );
      if (!hook) return res.status(404).json({ error: 'Webhook not found.' });
      const b = req.body || {};
      let nextUrl = hook.endpoint_url;
      if (b.endpointUrl !== undefined) {
        const safe = await validateSafeWebhookUrl(String(b.endpointUrl));
        if (safe.ok === false) return res.status(400).json({ error: safe.reason });
        nextUrl = safe.normalized;
      }
      const nextEvents = Array.isArray(b.events) && b.events.length > 0 ? JSON.stringify(b.events) : hook.events_json;
      const nextActive = b.isActive !== undefined ? (b.isActive ? 1 : 0) : hook.is_active;
      await dbExecute(
        `UPDATE api_webhooks SET endpoint_url = ?, events_json = ?, is_active = ?, updated_at = ? WHERE id = ?`,
        [nextUrl, nextEvents, nextActive, new Date().toISOString(), hook.id]
      );
      res.json({
        webhook: await dbQueryOne(
          `SELECT id, app_id, endpoint_url, events_json, secret_preview, is_active, created_at, updated_at FROM api_webhooks WHERE id = ?`,
          [hook.id]
        ),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/developer/webhooks/:id/rotate-secret', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const hook = await dbQueryOne<any>(
        `SELECT w.id, w.endpoint_url FROM api_webhooks w JOIN developer_apps a ON a.id = w.app_id WHERE w.id = ? AND a.developer_id = ?`,
        [req.params.id, dev.id]
      );
      if (!hook) return res.status(404).json({ error: 'Webhook not found.' });
      const rawSecret = `whsec_${crypto.randomBytes(24).toString('base64url')}`;
      const secretPreview = `${rawSecret.slice(0, 10)}••••${rawSecret.slice(-4)}`;
      await dbExecute(
        `UPDATE api_webhooks SET secret_hash = ?, secret_preview = ?, updated_at = ? WHERE id = ?`,
        [hmacApiKey(rawSecret), secretPreview, new Date().toISOString(), hook.id]
      );
      res.json({
        webhookId: hook.id,
        endpointUrl: hook.endpoint_url,
        secretPreview,
        signingSecret: rawSecret,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/developer/webhooks/:id/deliveries', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const hook = await dbQueryOne<any>(
        `SELECT w.id FROM api_webhooks w JOIN developer_apps a ON a.id = w.app_id WHERE w.id = ? AND a.developer_id = ?`,
        [req.params.id, dev.id]
      );
      if (!hook) return res.status(404).json({ error: 'Webhook not found.' });
      const deliveries = await dbQueryAll(`SELECT * FROM api_webhook_deliveries WHERE webhook_id = ? ORDER BY created_at DESC LIMIT 50`, [hook.id]);
      res.json({ deliveries });
    } catch (err) {
      next(err);
    }
  });

  router.post('/developer/webhooks/:id/test', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const dev = await ensureDeveloperAccountForUser(req.auth!.user);
      const hook = await dbQueryOne<any>(
        `SELECT w.*, a.target_school_id FROM api_webhooks w JOIN developer_apps a ON a.id = w.app_id WHERE w.id = ? AND a.developer_id = ?`,
        [req.params.id, dev.id]
      );
      if (!hook) return res.status(404).json({ error: 'Webhook not found.' });
      const results = await dispatchSignedWebhookEvent({
        schoolId: hook.target_school_id || '',
        eventType: 'webhook.ping',
        payload: { message: 'KRR Global signed webhook verification ping', developerId: dev.id },
        onlyWebhookId: hook.id,
      });
      res.json({ ok: true, results });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 3. METERED API GATEWAY (/gateway/v1/*)
  // ============================================================================
  function requireGatewayApiKey(requiredScope: string, requiredProduct?: string) {
    return async (req: Request, res: Response, next: NextFunction) => {
      const startMs = Date.now();
      const rawKey = String(req.headers['x-api-key'] || '').trim() ||
        (String(req.headers.authorization || '').startsWith('Bearer krr_')
          ? String(req.headers.authorization).slice(7).trim()
          : '');

      if (!rawKey || !rawKey.startsWith('krr_')) {
        return res.status(401).json({ error: 'Missing or malformed X-API-Key credential.', code: 'API_KEY_REQUIRED' });
      }

      const keyHash = hmacApiKey(rawKey);
      const row = await dbQueryOne<any>(
        `SELECT k.*, a.status as app_status, a.target_school_id, a.ip_allowlist_json,
                l.id as lic_id, l.status as lic_status, l.monthly_quota, l.quota_used, l.quota_reset_month,
                l.rate_limit_per_min, l.burst_limit, l.max_api_keys, l.ip_allowlist_enabled,
                l.openapi_access, l.multi_tenant_access, l.priority_support,
                l.allowed_products_json, l.allowed_scopes_json, l.expires_at as lic_expires_at
         FROM api_keys k
         JOIN developer_apps a ON a.id = k.app_id
         JOIN api_licenses l ON l.id = k.license_id
         WHERE k.key_hash = ?`,
        [keyHash]
      );

      if (!row) {
        return res.status(401).json({ error: 'Invalid API key credential.', code: 'API_KEY_INVALID' });
      }

      const logAndReject = async (status: number, code: string, message: string) => {
        await dbExecute(
          `INSERT INTO api_usage_logs (id, api_key_id, license_id, developer_id, app_id, school_id, endpoint, method, status_code, latency_ms, request_ip, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            `ulog_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            row.id,
            row.lic_id,
            row.developer_id,
            row.app_id,
            req.params.schoolId || row.target_school_id || null,
            req.path,
            req.method,
            status,
            Date.now() - startMs,
            req.ip || '',
            new Date().toISOString(),
          ]
        ).catch(() => {});
        return res.status(status).json({ error: message, code });
      };

      const now = new Date().toISOString();
      if (row.status !== 'active' || row.revoked_at) {
        return logAndReject(401, 'API_KEY_REVOKED', 'This API key has been revoked.');
      }
      if (row.expires_at && row.expires_at <= now) {
        return logAndReject(401, 'API_KEY_EXPIRED', 'This API key has expired.');
      }
      if (row.app_status !== 'active') {
        return logAndReject(403, 'APP_INACTIVE', 'Developer application is suspended or inactive.');
      }
      if (row.lic_status !== 'active' || (row.lic_expires_at && row.lic_expires_at <= now)) {
        return logAndReject(403, 'API_LICENSE_INACTIVE', 'API license is not active or has expired.');
      }

      // Enforce IP Allowlisting when enabled on plan & configured on developer app
      if (Number(row.ip_allowlist_enabled || 0) === 1) {
        let allowlist: string[] = [];
        try {
          const parsed = JSON.parse(row.ip_allowlist_json || '[]');
          if (Array.isArray(parsed)) allowlist = parsed.map((s) => String(s).trim()).filter(Boolean);
        } catch {
          allowlist = [];
        }
        if (allowlist.length > 0) {
          const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
          const clientIp = (xff || req.ip || req.socket.remoteAddress || '').replace(/^::ffff:/, '').trim();
          const ipMatched = allowlist.some((entry) => {
            const clean = entry.replace(/^::ffff:/, '').trim();
            if (!clean.includes('/')) return clean === clientIp;
            const [subnet, bitsStr] = clean.split('/');
            const bits = Number(bitsStr);
            if (!Number.isFinite(bits) || net.isIPv4(subnet) === false || net.isIPv4(clientIp) === false) return false;
            const toInt = (ip: string) => ip.split('.').reduce((acc, oct) => (acc << 8) + Number(oct), 0) >>> 0;
            const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
            return (toInt(subnet) & mask) === (toInt(clientIp) & mask);
          });
          if (!ipMatched) {
            return logAndReject(403, 'IP_NOT_ALLOWLISTED', `Client IP '${clientIp || 'unknown'}' is not on this application's IP allowlist.`);
          }
        }
      }

      // Enforce Tenant Isolation & Multi-School Tenant Access Duty
      const isMultiTenant = Number(row.multi_tenant_access || 0) === 1;
      if (req.params.schoolId) {
        if (!isMultiTenant) {
          if (!row.target_school_id) {
            return logAndReject(403, 'MULTI_TENANT_REQUIRED', 'Bind this app to a single target school or upgrade to a Multi-Tenant Enterprise API plan.');
          }
          if (row.target_school_id !== req.params.schoolId) {
            return logAndReject(403, 'TENANT_SCOPE_VIOLATION', 'API key is not authorized for the requested school tenant. Upgrade to a Multi-Tenant Enterprise plan for cross-school access.');
          }
        }
      }

      // Enforce School Subscription Lifecycle on tenant gateway endpoints
      if (req.params.schoolId) {
        const subState = await syncAndGetSchoolSubscriptionState(req.params.schoolId);
        if (subState.isBlocked) {
          return logAndReject(402, 'SUBSCRIPTION_EXPIRED', subState.messageEn);
        }
      }

      const keyScopes: string[] = JSON.parse(row.scopes_json || '[]');
      const allowedProducts: string[] = JSON.parse(row.allowed_products_json || '[]');
      if (!keyScopes.includes(requiredScope)) {
        return logAndReject(403, 'INSUFFICIENT_SCOPE', `API key lacks required scope '${requiredScope}'.`);
      }
      if (requiredProduct && allowedProducts.length > 0 && !allowedProducts.includes(requiredProduct)) {
        return logAndReject(403, 'PRODUCT_NOT_LICENSED', `Licensed API plan does not include product '${requiredProduct}'.`);
      }

      // Monthly quota rollover check (real calendar-month reset in Neon PostgreSQL)
      const currentMonth = now.slice(0, 7);
      let currentQuotaUsed = Number(row.quota_used || 0);
      if (row.quota_reset_month !== currentMonth) {
        currentQuotaUsed = 0;
        await dbExecute(
          `UPDATE api_licenses SET quota_used = 0, quota_reset_month = ?, updated_at = ? WHERE id = ?`,
          [currentMonth, now, row.lic_id]
        ).catch(() => {});
      }

      // Burst + Per-Minute Rate Limiting
      if (!checkRateLimit(`gw_burst:${row.lic_id}`, Math.max(5, Number(row.burst_limit || 60)), 5_000)) {
        return logAndReject(429, 'BURST_RATE_LIMITED', 'API burst rate limit exceeded.');
      }
      if (!checkRateLimit(`gw_min:${row.lic_id}`, Math.max(10, Number(row.rate_limit_per_min || 60)), 60_000)) {
        return logAndReject(429, 'RATE_LIMIT_EXCEEDED', 'Per-minute API rate limit exceeded.');
      }
      if (currentQuotaUsed >= Number(row.monthly_quota || 0)) {
        return logAndReject(429, 'MONTHLY_QUOTA_EXCEEDED', 'Monthly API call quota exhausted. Upgrade your API Marketplace plan.');
      }

      req.gatewayAuth = {
        keyId: row.id,
        developerId: row.developer_id,
        appId: row.app_id,
        licenseId: row.lic_id,
        targetSchoolId: isMultiTenant ? (req.params.schoolId || row.target_school_id || null) : (row.target_school_id || null),
        scopes: keyScopes,
        allowedProducts,
      };

      res.on('finish', () => {
        const ts = new Date().toISOString();
        dbExecute(`UPDATE api_licenses SET quota_used = quota_used + 1, quota_reset_month = ?, updated_at = ? WHERE id = ?`, [currentMonth, ts, row.lic_id]).catch(() => {});
        dbExecute(`UPDATE api_keys SET last_used_at = ? WHERE id = ?`, [ts, row.id]).catch(() => {});
        dbExecute(
          `INSERT INTO api_usage_logs (id, api_key_id, license_id, developer_id, app_id, school_id, endpoint, method, status_code, latency_ms, request_ip, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            `ulog_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            row.id,
            row.lic_id,
            row.developer_id,
            row.app_id,
            req.params.schoolId || row.target_school_id || null,
            req.path,
            req.method,
            res.statusCode,
            Date.now() - startMs,
            req.ip || '',
            ts,
          ]
        ).catch(() => {});
      });

      next();
    };
  }

  router.get('/gateway/v1/health', async (_req, res) => {
    const start = Date.now();
    try {
      await dbQueryOne(`SELECT 1 as ok`);
      res.json({
        status: 'ok',
        gateway: 'KRR Global Developer API Gateway v1',
        database: 'connected',
        latencyMs: Date.now() - start,
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      res.status(503).json({
        status: 'degraded',
        gateway: 'KRR Global Developer API Gateway v1',
        database: 'error',
        error: err?.message || 'Database check failed',
      });
    }
  });

  router.get('/gateway/v1/schools/:schoolId/students', requireGatewayApiKey('students:read', 'students_directory'), async (req, res, next) => {
    try {
      const sid = req.params.schoolId;
      const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
      const offset = Math.max(0, Number(req.query.offset || 0));
      const level = String(req.query.level || '').trim().toLowerCase();
      const whereLevel = ['nursery', 'primary', 'secondary'].includes(level) ? `AND COALESCE(s.education_level_code, 'secondary') = ?` : '';
      const args: any[] = whereLevel ? [sid, level] : [sid];

      const [rows, countRow] = await Promise.all([
        dbQueryAll<any>(
          `SELECT s.id, s.admission_number, s.first_name, s.last_name, s.gender, s.date_of_birth,
                  COALESCE(s.education_level_code, 'secondary') as education_level_code,
                  s.current_class_level_id, cl.name as class_level_name,
                  s.current_section_id, cs.name as class_section_name,
                  s.status, s.enrollment_date
           FROM students s
           LEFT JOIN class_levels cl ON cl.id = s.current_class_level_id
           LEFT JOIN class_sections cs ON cs.id = s.current_section_id
           WHERE s.school_id = ? ${whereLevel}
           ORDER BY s.last_name ASC, s.first_name ASC
           LIMIT ? OFFSET ?`,
          [...args, limit, offset]
        ),
        dbQueryOne<{ total: number | string }>(
          `SELECT CAST(COUNT(*) AS INTEGER) as total FROM students s WHERE s.school_id = ? ${whereLevel}`,
          args
        ),
      ]);

      res.json({
        schoolId: sid,
        total: Number(countRow?.total || 0),
        limit,
        offset,
        students: rows,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/gateway/v1/schools/:schoolId/results', requireGatewayApiKey('results:read', 'academic_results'), async (req, res, next) => {
    try {
      const sid = req.params.schoolId;
      const clauses = [`r.school_id = ?`, `r.status = 'published'`];
      const args: any[] = [sid];
      if (req.query.studentId) { clauses.push('r.student_id = ?'); args.push(String(req.query.studentId)); }
      if (req.query.academicYearId) { clauses.push('r.academic_year_id = ?'); args.push(String(req.query.academicYearId)); }
      if (req.query.periodId) { clauses.push('r.period_id = ?'); args.push(String(req.query.periodId)); }
      const level = String(req.query.level || '').trim().toLowerCase();
      if (['nursery', 'primary', 'secondary'].includes(level)) {
        clauses.push(`COALESCE(s.education_level_code, 'secondary') = ?`);
        args.push(level);
      }
      const limit = Math.min(500, Math.max(1, Number(req.query.limit || 200)));

      const rows = await dbQueryAll<any>(
        `SELECT r.id, r.student_id, s.admission_number, s.first_name || ' ' || s.last_name as student_name,
                COALESCE(s.education_level_code, 'secondary') as education_level_code,
                r.subject_id, COALESCE(sub.name, nla.name, r.subject_id) as subject_name,
                r.academic_year_id, r.period_id, r.ca_score, r.exam_score, r.total_score,
                r.max_score, r.coefficient, r.grade_letter, r.gpa_point, r.competency_remark, r.updated_at
         FROM student_results r
         JOIN students s ON s.id = r.student_id
         LEFT JOIN subjects sub ON sub.id = r.subject_id
         LEFT JOIN nursery_learning_areas nla ON nla.id = r.subject_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY r.updated_at DESC
         LIMIT ?`,
        [...args, limit]
      );
      res.json({ schoolId: sid, count: rows.length, results: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get('/gateway/v1/schools/:schoolId/attendance', requireGatewayApiKey('attendance:read', 'attendance_records'), async (req, res, next) => {
    try {
      const sid = req.params.schoolId;
      const clauses = [`a.school_id = ?`];
      const args: any[] = [sid];
      if (req.query.date) { clauses.push('a.attendance_date = ?'); args.push(String(req.query.date)); }
      if (req.query.studentId) { clauses.push('a.student_id = ?'); args.push(String(req.query.studentId)); }
      const limit = Math.min(500, Math.max(1, Number(req.query.limit || 200)));
      const rows = await dbQueryAll<any>(
        `SELECT a.id, a.student_id, s.admission_number, s.first_name || ' ' || s.last_name as student_name,
                COALESCE(s.education_level_code, 'secondary') as education_level_code,
                a.attendance_date, a.status, a.remarks, a.created_at
         FROM student_attendance a
         LEFT JOIN students s ON s.id = a.student_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY a.attendance_date DESC
         LIMIT ?`,
        [...args, limit]
      );
      res.json({ schoolId: sid, count: rows.length, attendance: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get('/gateway/v1/schools/:schoolId/admissions', requireGatewayApiKey('admissions:read', 'admissions_sync'), async (req, res, next) => {
    try {
      const sid = req.params.schoolId;
      const clauses = [`school_id = ?`];
      const args: any[] = [sid];
      if (req.query.stage) { clauses.push('stage = ?'); args.push(String(req.query.stage)); }
      const rows = await dbQueryAll<any>(
        `SELECT id, application_number, applicant_name, date_of_birth, gender, target_class_level_id, stage, created_at, updated_at
         FROM admissions
         WHERE ${clauses.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT 200`,
        args
      );
      res.json({ schoolId: sid, count: rows.length, admissions: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get('/gateway/v1/schools/:schoolId/structure', requireGatewayApiKey('structure:read', 'bilingual_structures'), async (req, res, next) => {
    try {
      const sid = req.params.schoolId;
      const [school, systems, programmes, sections, trades, classLevels, academicYears, academicPeriods] = await Promise.all([
        dbQueryOne<any>(`SELECT id, tenant_code, name, short_name, country, default_language, report_card_language_mode, default_currency, currency_display_format FROM schools WHERE id = ?`, [sid]),
        dbQueryAll<any>(`SELECT id, code, name, language, description FROM education_systems WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [sid]),
        dbQueryAll<any>(`SELECT id, education_system_id, code, name, language, report_format FROM academic_programmes WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [sid]),
        dbQueryAll<any>(`SELECT id, programme_id, code, name, description FROM academic_sections WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`, [sid]),
        dbQueryAll<any>(`SELECT id, programme_id, code, name, language, description FROM technical_trades WHERE school_id = ? AND status = 'active' ORDER BY sort_order ASC`, [sid]),
        dbQueryAll<any>(`SELECT id, name, code, numeric_level, education_system_id, programme_id FROM class_levels WHERE school_id = ? AND status = 'active' ORDER BY numeric_level ASC`, [sid]),
        dbQueryAll<any>(`SELECT id, name, start_date, end_date, is_current, status FROM academic_years WHERE school_id = ? ORDER BY start_date DESC`, [sid]),
        dbQueryAll<any>(`SELECT id, academic_year_id, name, period_type, sequence_order, start_date, end_date, is_current, status FROM academic_periods WHERE school_id = ? ORDER BY sequence_order ASC`, [sid]),
      ]);

      if (!school) return res.status(404).json({ error: 'School not found.' });
      res.json({ school, educationSystems: systems, programmes, sections, technicalTrades: trades, classLevels, academicYears, academicPeriods });
    } catch (err) {
      next(err);
    }
  });

  router.get('/gateway/v1/schools/:schoolId/grading-scales', requireGatewayApiKey('grading:read', 'grading_scales'), async (req, res, next) => {
    try {
      const sid = req.params.schoolId;
      const [scales, bands, competencyRemarks] = await Promise.all([
        dbQueryAll<any>(`SELECT * FROM school_grading_scales WHERE school_id = ? AND is_active = 1`, [sid]),
        dbQueryAll<any>(`SELECT * FROM grading_bands WHERE school_id = ? ORDER BY sort_order ASC`, [sid]),
        dbQueryAll<any>(`SELECT * FROM competency_remarks WHERE school_id = ? ORDER BY sort_order ASC`, [sid]),
      ]);
      res.json({ scales, bands, competencyRemarks });
    } catch (err) {
      next(err);
    }
  });

  router.get('/gateway/v1/schools/:schoolId/fee-schedules', requireGatewayApiKey('fees:read', 'fee_schedules'), async (req, res, next) => {
    try {
      const sid = req.params.schoolId;
      const [schoolPolicy, categories, feeStructures] = await Promise.all([
        dbQueryOne<any>(`SELECT id, name, default_currency, currency_display_format, multi_currency_enabled FROM schools WHERE id = ?`, [sid]),
        dbQueryAll<any>(`SELECT id, code, name, category_type, description FROM fee_categories WHERE school_id = ? AND is_active = 1`, [sid]),
        dbQueryAll<any>(`SELECT id, name, class_level_id, academic_year_id, tuition_amount, registration_fee, exam_fee, lab_fee, workshop_fee, currency, installments_allowed, due_date, status FROM fee_structures WHERE school_id = ?`, [sid]),
      ]);
      if (!schoolPolicy) return res.status(404).json({ error: 'School not found.' });
      res.json({ schoolPolicy, categories, feeStructures });
    } catch (err) {
      next(err);
    }
  });

  router.post('/gateway/v1/schools/:schoolId/admissions', requireGatewayApiKey('admissions:write', 'student_admissions'), async (req, res, next) => {
    try {
      const sid = req.params.schoolId;
      const b = req.body || {};
      if (!b.applicantName || !b.targetClassLevelId || !b.guardianName || !b.guardianPhone) {
        return res.status(400).json({ error: 'applicantName, targetClassLevelId, guardianName, and guardianPhone are required.' });
      }
      const id = `adm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const applicationNumber = `APP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const now = new Date().toISOString();

      await dbExecute(
        `INSERT INTO admissions (id, school_id, application_number, applicant_name, date_of_birth, gender, target_class_level_id, guardian_name, guardian_email, guardian_phone, stage, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?)`,
        [
          id, sid, applicationNumber, String(b.applicantName).trim(),
          String(b.dateOfBirth || ''), String(b.gender || ''), String(b.targetClassLevelId),
          String(b.guardianName).trim(), String(b.guardianEmail || '').trim(), String(b.guardianPhone).trim(),
          `[API Gateway App ${req.gatewayAuth!.appId}] ${String(b.notes || '')}`.trim(), now, now,
        ]
      );

      dispatchSignedWebhookEvent({
        schoolId: sid,
        eventType: 'admission.created',
        payload: { admissionId: id, applicationNumber, applicantName: String(b.applicantName).trim(), targetClassLevelId: b.targetClassLevelId },
      }).catch(() => {});

      res.status(201).json({ admissionId: id, applicationNumber, stage: 'submitted', createdAt: now });
    } catch (err) {
      next(err);
    }
  });

  router.get('/gateway/v1/verify/receipt/:code', requireGatewayApiKey('verify:read', 'receipt_verification'), async (req, res, next) => {
    try {
      const code = String(req.params.code || '').trim();
      const row = await dbQueryOne<any>(
        `SELECT p.id, p.school_id, p.receipt_number, p.verification_code, p.amount, p.currency, p.payment_method, p.approval_status, p.approved_at, p.created_at, s.name as school_name
         FROM payments p LEFT JOIN schools s ON s.id = p.school_id
         WHERE p.verification_code = ? OR p.receipt_number = ? LIMIT 1`,
        [code, code]
      );
      if (!row) return res.status(404).json({ valid: false, error: 'Payment receipt not found.' });
      if (req.gatewayAuth?.targetSchoolId && row.school_id !== req.gatewayAuth.targetSchoolId) {
        return res.status(403).json({ valid: false, error: 'Receipt belongs to another tenant school.' });
      }
      const digest = crypto
        .createHash('sha256')
        .update(`${row.school_id}|${row.receipt_number}|${row.amount}|${row.currency}|${row.approval_status}|${row.created_at}`)
        .digest('hex');
      res.json({
        valid: row.approval_status === 'approved',
        receiptNumber: row.receipt_number,
        verificationCode: row.verification_code,
        schoolId: row.school_id,
        schoolName: row.school_name,
        amount: Number(row.amount),
        currency: row.currency,
        paymentMethod: row.payment_method,
        approvalStatus: row.approval_status,
        issuedAt: row.approved_at || row.created_at,
        cryptographicDigestSha256: digest,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/gateway/v1/verify/report-card/:code', requireGatewayApiKey('verify:read', 'report_card_verification'), async (req, res, next) => {
    try {
      const code = String(req.params.code || '').trim();
      const card = await dbQueryOne<any>(
        `SELECT irc.id, irc.school_id, irc.verification_code, irc.class_level_name, irc.section_name, irc.weighted_average, irc.promotion_decision, irc.workflow_status, irc.version, irc.approved_at, irc.approved_by_name, s.name as school_name
         FROM issued_report_cards irc LEFT JOIN schools s ON s.id = irc.school_id
         WHERE irc.verification_code = ? LIMIT 1`,
        [code]
      );
      if (!card) return res.status(404).json({ valid: false, error: 'Report card not found.' });
      if (req.gatewayAuth?.targetSchoolId && card.school_id !== req.gatewayAuth.targetSchoolId) {
        return res.status(403).json({ valid: false, error: 'Report card belongs to another tenant school.' });
      }
      const digest = crypto
        .createHash('sha256')
        .update(`${card.school_id}|${card.verification_code}|${card.weighted_average}|${card.workflow_status}|${card.version}|${card.approved_at || ''}`)
        .digest('hex');
      res.json({
        valid: card.workflow_status === 'approved',
        verificationCode: card.verification_code,
        schoolId: card.school_id,
        schoolName: card.school_name,
        classLevelName: card.class_level_name,
        sectionName: card.section_name,
        weightedAverage: Number(card.weighted_average),
        promotionDecision: card.promotion_decision,
        workflowStatus: card.workflow_status,
        version: Number(card.version || 1),
        approvedByName: card.approved_by_name || null,
        approvedAt: card.approved_at || null,
        cryptographicDigestSha256: digest,
      });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 4. SUPER ADMIN API MARKETPLACE GOVERNANCE (/admin/marketplace/*)
  // ============================================================================
  router.use('/admin/marketplace', requireAuth, requirePasswordChanged, requirePlatformSuperAdmin);

  router.get('/admin/marketplace/overview', async (_req, res, next) => {
    try {
      const [products, plans, developers, apps, licenses, keys, usageLogs, webhookDeliveries] = await Promise.all([
        dbQueryAll(`SELECT * FROM api_products ORDER BY sort_order ASC`),
        dbQueryAll(`SELECT * FROM api_plans ORDER BY sort_order ASC`),
        dbQueryAll(`SELECT * FROM developer_accounts ORDER BY created_at DESC`),
        dbQueryAll(`SELECT a.*, d.email as developer_email, d.company_name FROM developer_apps a LEFT JOIN developer_accounts d ON d.id = a.developer_id ORDER BY a.created_at DESC`),
        dbQueryAll(`SELECT l.*, a.app_name, d.email as developer_email, p.name as plan_name FROM api_licenses l LEFT JOIN developer_apps a ON a.id = l.app_id LEFT JOIN developer_accounts d ON d.id = l.developer_id LEFT JOIN api_plans p ON p.id = l.plan_id ORDER BY l.created_at DESC`),
        dbQueryAll(`SELECT k.id, k.app_id, k.license_id, k.developer_id, k.environment, k.label, k.key_prefix, k.scopes_json, k.status, k.last_used_at, k.expires_at, k.revoked_at, k.created_at, a.app_name, d.email as developer_email FROM api_keys k LEFT JOIN developer_apps a ON a.id = k.app_id LEFT JOIN developer_accounts d ON d.id = k.developer_id ORDER BY k.created_at DESC`),
        dbQueryAll(`SELECT * FROM api_usage_logs ORDER BY created_at DESC LIMIT 150`),
        dbQueryAll(`SELECT * FROM api_webhook_deliveries ORDER BY created_at DESC LIMIT 80`),
      ]);
      res.json({ products, plans, developers, apps, licenses, keys, usageLogs, webhookDeliveries });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/marketplace/licenses/:id', async (req, res, next) => {
    try {
      const {
        decision,
        monthlyQuota,
        rateLimitPerMin,
        burstLimit,
        maxApiKeys,
        ipAllowlistEnabled,
        openapiAccess,
        multiTenantAccess,
        prioritySupport,
        allowedProducts,
        allowedScopes,
        expiresAt,
      } = req.body || {};
      const lic = await dbQueryOne<any>(`SELECT * FROM api_licenses WHERE id = ?`, [req.params.id]);
      if (!lic) return res.status(404).json({ error: 'API license not found.' });

      const now = new Date().toISOString();
      const targetStatus =
        decision === 'approve'
          ? 'active'
          : decision === 'suspend'
          ? 'suspended'
          : decision === 'revoke'
          ? 'revoked'
          : lic.status;
      const defaultExp = new Date(Date.now() + (lic.billing_cycle === 'annual' ? 365 : 30) * 86_400_000).toISOString();

      await dbExecute(
        `UPDATE api_licenses SET
           status = ?, monthly_quota = ?, rate_limit_per_min = ?, burst_limit = ?,
           max_api_keys = ?, ip_allowlist_enabled = ?, openapi_access = ?, multi_tenant_access = ?, priority_support = ?,
           allowed_products_json = ?, allowed_scopes_json = ?,
           verified_by = ?, starts_at = COALESCE(starts_at, ?), expires_at = ?, updated_at = ?
         WHERE id = ?`,
        [
          targetStatus,
          monthlyQuota !== undefined ? Math.max(0, Number(monthlyQuota)) : lic.monthly_quota,
          rateLimitPerMin !== undefined ? Math.max(1, Number(rateLimitPerMin)) : lic.rate_limit_per_min,
          burstLimit !== undefined ? Math.max(1, Number(burstLimit)) : lic.burst_limit,
          maxApiKeys !== undefined ? Math.max(1, Number(maxApiKeys)) : (lic.max_api_keys ?? 2),
          ipAllowlistEnabled !== undefined ? (ipAllowlistEnabled ? 1 : 0) : (lic.ip_allowlist_enabled ?? 0),
          openapiAccess !== undefined ? (openapiAccess ? 1 : 0) : (lic.openapi_access ?? 0),
          multiTenantAccess !== undefined ? (multiTenantAccess ? 1 : 0) : (lic.multi_tenant_access ?? 0),
          prioritySupport !== undefined ? (prioritySupport ? 1 : 0) : (lic.priority_support ?? 0),
          Array.isArray(allowedProducts) ? JSON.stringify(allowedProducts) : lic.allowed_products_json,
          Array.isArray(allowedScopes) ? JSON.stringify(allowedScopes) : lic.allowed_scopes_json,
          req.auth!.user.email,
          now,
          expiresAt || lic.expires_at || defaultExp,
          now,
          lic.id,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: `API_LICENSE_${String(targetStatus).toUpperCase()}`,
        entityType: 'api_license',
        entityId: lic.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated API license ${lic.id} status to ${targetStatus}.`,
      }).catch(() => {});

      res.json({ license: await dbQueryOne(`SELECT * FROM api_licenses WHERE id = ?`, [lic.id]) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/marketplace/keys/:id/revoke', async (req, res, next) => {
    try {
      const key = await dbQueryOne<any>(`SELECT * FROM api_keys WHERE id = ?`, [req.params.id]);
      if (!key) return res.status(404).json({ error: 'API key not found.' });
      await dbExecute(`UPDATE api_keys SET status = 'revoked', revoked_at = ? WHERE id = ?`, [new Date().toISOString(), key.id]);
      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'ADMIN_API_KEY_REVOKED',
        entityType: 'api_key',
        entityId: key.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Super Admin force-revoked API key ${key.key_prefix}...`,
      }).catch(() => {});
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/marketplace/plans', async (req, res, next) => {
    try {
      const b = req.body || {};
      if (!b.code || !b.name) return res.status(400).json({ error: 'Plan code and name are required.' });
      const id = `api_plan_${Date.now()}`;
      const parseList = (v: any, fallback: string[]) =>
        Array.isArray(v)
          ? v.map((s) => String(s).trim()).filter(Boolean)
          : typeof v === 'string'
          ? v.split(',').map((s) => s.trim()).filter(Boolean)
          : fallback;
      await dbExecute(
        `INSERT INTO api_plans (
           id, code, name, fr_name, description, fr_description,
           monthly_price, annual_price, currency,
           monthly_quota, rate_limit_per_min, burst_limit,
           max_api_keys, ip_allowlist_enabled, openapi_access, multi_tenant_access, priority_support,
           included_products_json, included_scopes_json, requires_approval, is_active, sort_order, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 99, ?)`,
        [
          id, String(b.code).trim(), String(b.name).trim(), String(b.frName || b.name).trim(),
          String(b.description || ''), String(b.frDescription || ''),
          Number(b.monthlyPrice || 0), Number(b.annualPrice || 0), b.currency || 'XAF',
          Math.max(0, Number(b.monthlyQuota ?? 25000)),
          Math.max(1, Number(b.rateLimitPerMin ?? 60)),
          Math.max(1, Number(b.burstLimit ?? 60)),
          Math.max(1, Number(b.maxApiKeys ?? 2)),
          b.ipAllowlistEnabled ? 1 : 0,
          b.openapiAccess ? 1 : 0,
          b.multiTenantAccess ? 1 : 0,
          b.prioritySupport ? 1 : 0,
          JSON.stringify(parseList(b.includedProducts, ['bilingual_structures', 'receipt_verification', 'report_card_verification'])),
          JSON.stringify(parseList(b.includedScopes, ['structure:read', 'verify:read'])),
          b.requiresApproval ? 1 : 0,
          b.isActive === false ? 0 : 1,
          new Date().toISOString(),
        ]
      );
      res.status(201).json({ plan: await dbQueryOne(`SELECT * FROM api_plans WHERE id = ?`, [id]) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/marketplace/plans/:id', async (req, res, next) => {
    try {
      const row = await dbQueryOne<any>(`SELECT * FROM api_plans WHERE id = ?`, [req.params.id]);
      if (!row) return res.status(404).json({ error: 'API plan not found.' });
      const b = req.body || {};
      const parseList = (v: any, existingJson: string) =>
        Array.isArray(v)
          ? JSON.stringify(v.map((s) => String(s).trim()).filter(Boolean))
          : typeof v === 'string'
          ? JSON.stringify(v.split(',').map((s) => s.trim()).filter(Boolean))
          : existingJson;

      await dbExecute(
        `UPDATE api_plans SET
           name = ?, fr_name = ?, description = ?, fr_description = ?,
           monthly_price = ?, annual_price = ?, currency = ?,
           monthly_quota = ?, rate_limit_per_min = ?, burst_limit = ?,
           max_api_keys = ?, ip_allowlist_enabled = ?, openapi_access = ?, multi_tenant_access = ?, priority_support = ?,
           included_products_json = ?, included_scopes_json = ?,
           requires_approval = ?, is_active = ?
         WHERE id = ?`,
        [
          b.name ?? row.name,
          b.frName ?? row.fr_name,
          b.description ?? row.description,
          b.frDescription ?? row.fr_description,
          b.monthlyPrice !== undefined ? Number(b.monthlyPrice) : row.monthly_price,
          b.annualPrice !== undefined ? Number(b.annualPrice) : row.annual_price,
          b.currency ?? row.currency,
          b.monthlyQuota !== undefined ? Math.max(0, Number(b.monthlyQuota)) : row.monthly_quota,
          b.rateLimitPerMin !== undefined ? Math.max(1, Number(b.rateLimitPerMin)) : row.rate_limit_per_min,
          b.burstLimit !== undefined ? Math.max(1, Number(b.burstLimit)) : row.burst_limit,
          b.maxApiKeys !== undefined ? Math.max(1, Number(b.maxApiKeys)) : (row.max_api_keys ?? 2),
          b.ipAllowlistEnabled !== undefined ? (b.ipAllowlistEnabled ? 1 : 0) : (row.ip_allowlist_enabled ?? 0),
          b.openapiAccess !== undefined ? (b.openapiAccess ? 1 : 0) : (row.openapi_access ?? 0),
          b.multiTenantAccess !== undefined ? (b.multiTenantAccess ? 1 : 0) : (row.multi_tenant_access ?? 0),
          b.prioritySupport !== undefined ? (b.prioritySupport ? 1 : 0) : (row.priority_support ?? 0),
          b.includedProducts !== undefined ? parseList(b.includedProducts, row.included_products_json) : row.included_products_json,
          b.includedScopes !== undefined ? parseList(b.includedScopes, row.included_scopes_json) : row.included_scopes_json,
          b.requiresApproval !== undefined ? (b.requiresApproval ? 1 : 0) : row.requires_approval,
          b.isActive !== undefined ? (b.isActive ? 1 : 0) : row.is_active,
          row.id,
        ]
      );
      res.json({ plan: await dbQueryOne(`SELECT * FROM api_plans WHERE id = ?`, [row.id]) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
