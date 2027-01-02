import { Router, type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import { dbQueryAll, dbQueryOne, dbExecute, runInTransaction } from './db.ts';
import {
  hashPassword,
  verifyPassword,
  generateOpaqueToken,
  hashToken,
  validatePasswordStrength,
  checkRateLimit,
  writeAuditLog,
  sanitizeUserRow,
} from './security.ts';
import {
  resolveUserPermissions,
  hasPermission,
  serializePermissionMatrix,
  resolveDutyPostPortal,
  ensureSchoolDutyPostAndRole,
  ensureAllFunctionalDutyPostsForSchool,
  isModuleEnabledForSchool,
  isPlatformSuperAdminEmail,
  ALL_RBAC_ACTIONS,
} from './rbac.ts';
import { sendTransactionalEmail } from './services/emailService.ts';
import { syncAndGetSchoolSubscriptionState } from './services/subscriptionService.ts';

export interface AuthContextData {
  user: any;
  sessionId: string;
  schoolId: string;
  isPlatformSuperAdmin: boolean;
  permissions: Record<string, Set<string>>;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContextData;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const tokenHash = hashToken(token);
    const session = await dbQueryOne<any>(
      `SELECT * FROM sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?`,
      [tokenHash, new Date().toISOString()]
    );

    if (!session) {
      return res.status(401).json({ error: 'Invalid or expired session token.' });
    }

    const userRow = await dbQueryOne<any>('SELECT * FROM users WHERE id = ?', [session.user_id]);
    if (!userRow) {
      return res.status(401).json({ error: 'User account not found.' });
    }

    if (userRow.status !== 'active') {
      return res.status(403).json({
        error: `Account is ${userRow.status}. Access denied.`,
        code: 'ACCOUNT_INACTIVE',
      });
    }

    const user = sanitizeUserRow(userRow)!;
    const isPlatformSA = await isPlatformSuperAdminEmail(user.email);

    // Block privilege claims if user row holds super_admin without active allowlist membership
    if ((user.role === 'super_admin' || user.dutyPostCode === 'super_admin') && !isPlatformSA) {
      return res.status(403).json({
        error: 'Super Admin access is restricted to active allowlisted emails.',
        code: 'SUPER_ADMIN_NOT_ALLOWLISTED',
      });
    }

    const effectiveRole = isPlatformSA ? 'super_admin' : user.role;
    const effectiveDutyPost = isPlatformSA ? 'super_admin' : user.dutyPostCode;

    // Enforce institutional initialization, mandatory password change & portal enabled gates across ALL protected endpoints
    const isAuthUtilityPath =
      req.path === '/auth/logout' ||
      req.path === '/auth/me' ||
      req.path === '/auth/change-password';

    if (user.mustChangePassword && !isAuthUtilityPath) {
      return res.status(403).json({
        error: 'You must change your temporary password before accessing the platform.',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }

    if (!isPlatformSA && !isAuthUtilityPath) {
      const gov = await getInstitutionalGovernance(user.schoolId);
      if (!gov.isEffectiveInitialized) {
        return res.status(403).json({
          error: 'Institution setup is not initialized yet. Contact your Platform Super Administrator.',
          code: 'PORTAL_NOT_INITIALIZED',
        });
      }
      const post = await dbQueryOne<{ is_portal_enabled: number; status: string }>(
        `SELECT is_portal_enabled, status FROM duty_posts WHERE school_id = ? AND code = ?`,
        [user.schoolId, effectiveDutyPost]
      );
      if (post && (post.status !== 'active' || post.is_portal_enabled === 0)) {
        return res.status(403).json({
          error: 'Your assigned duty-post portal is currently disabled by your Super Administrator.',
          code: 'PORTAL_DISABLED',
        });
      }
    }

    const permissions = await resolveUserPermissions(user.schoolId, {
      email: user.email,
      role: effectiveRole,
      dutyPostCode: effectiveDutyPost,
      additionalRoles: user.additionalRoles,
      customPermissions: user.customPermissions,
      deniedPermissions: user.deniedPermissions,
    });

    req.auth = {
      user: isPlatformSA
        ? { ...user, role: 'super_admin', dutyPostCode: 'super_admin', isPlatformSuperAdmin: true }
        : user,
      sessionId: session.id,
      schoolId: user.schoolId,
      isPlatformSuperAdmin: isPlatformSA,
      permissions,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requirePasswordChanged(req: Request, res: Response, next: NextFunction) {
  if (req.auth?.user.mustChangePassword) {
    return res.status(403).json({
      error: 'You must change your temporary password before accessing the platform.',
      code: 'PASSWORD_CHANGE_REQUIRED',
    });
  }
  next();
}

export function requirePerm(moduleKey: string, action: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!hasPermission(req.auth.permissions, moduleKey, action)) {
      return res.status(403).json({
        error: `Permission denied: requires '${moduleKey}:${action}'.`,
        code: 'FORBIDDEN',
      });
    }
    next();
  };
}

export function requireModule(moduleId: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const schoolId = req.auth?.schoolId;
      if (!schoolId) return res.status(401).json({ error: 'Authentication required.' });
      const enabled = await isModuleEnabledForSchool(schoolId, moduleId);
      if (!enabled) {
        return res.status(403).json({
          error: `Module '${moduleId}' is currently disabled by school administration.`,
          code: 'MODULE_DISABLED',
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export async function requirePlatformSuperAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.auth) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const allowlisted = await isPlatformSuperAdminEmail(req.auth.user.email);
    if (!allowlisted) {
      return res.status(403).json({
        error: 'Platform Super Admin authorization is strictly restricted to active allowlisted emails.',
        code: 'PLATFORM_SUPER_ADMIN_REQUIRED',
      });
    }
    next();
  } catch (err) {
    next(err);
  }
}

function safeParseJsonObj(raw: unknown): Record<string, any> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, any>;
  if (typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function safeParseJsonArr(raw: unknown): any[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function getAuthPolicy() {
  const row = await dbQueryOne<{ value_json: string }>(
    `SELECT value_json FROM infrastructure_settings WHERE key = 'auth_policy'`
  ).catch(() => undefined);
  const parsed = row ? safeParseJsonObj(row.value_json) : {};
  return {
    allowSelfRegistration: Boolean(parsed.allowSelfRegistration),
    requireEmailVerification: parsed.requireEmailVerification !== false,
    requireManualParentApproval: Boolean(parsed.requireManualParentApproval),
    parentRequiredFields: Array.isArray(parsed.parentRequiredFields)
      ? parsed.parentRequiredFields
      : ['fullName', 'email', 'phone'],
    minPasswordLength: Math.max(6, Number(parsed.minPasswordLength || 8)),
    requireMixedCaseAndDigit: parsed.requireMixedCaseAndDigit !== false,
    requireSpecialChar: Boolean(parsed.requireSpecialChar),
    sessionExpiryHours: Math.max(1, Number(parsed.sessionExpiryHours || 12)),
    resetTokenExpiryMinutes: Math.max(5, Number(parsed.resetTokenExpiryMinutes || 15)),
    activationTokenExpiryHours: Math.max(1, Number(parsed.activationTokenExpiryHours || 24)),
    maxLoginAttempts: Math.max(3, Number(parsed.maxLoginAttempts || 10)),
    lockoutMinutes: Math.max(1, Number(parsed.lockoutMinutes || 15)),
  };
}

function normalizeEmailTemplates(raw: any): Record<string, { en: { subject: string; body: string }; fr: { subject: string; body: string } }> {
  const src = raw && typeof raw === 'object' ? raw : {};
  const keys = Array.from(new Set(['activation', 'password_reset', 'parent_verification', ...Object.keys(src)]));
  const out: Record<string, { en: { subject: string; body: string }; fr: { subject: string; body: string } }> = {};
  for (const k of keys) {
    const v = src[k] || {};
    out[k] = {
      en: {
        subject: String(v.en?.subject ?? v.enSubject ?? ''),
        body: String(v.en?.body ?? v.enBody ?? ''),
      },
      fr: {
        subject: String(v.fr?.subject ?? v.frSubject ?? ''),
        body: String(v.fr?.body ?? v.frBody ?? ''),
      },
    };
  }
  return out;
}

export async function getInstitutionalGovernance(schoolId?: string) {
  const row = await dbQueryOne<{ value_json: string }>(
    `SELECT value_json FROM infrastructure_settings WHERE key = 'institutional_governance'`
  ).catch(() => undefined);
  const parsed = row ? safeParseJsonObj(row.value_json) : {};
  const isGlobalInitialized = parsed.isInitialized !== false;
  let isSchoolInitialized = true;
  if (schoolId) {
    const sch = await dbQueryOne<{ is_initialized: number }>(
      `SELECT is_initialized FROM schools WHERE id = ?`,
      [schoolId]
    ).catch(() => undefined);
    if (sch && sch.is_initialized === 0) {
      isSchoolInitialized = false;
    }
  }
  return {
    isInitialized: isGlobalInitialized,
    isSchoolInitialized,
    isEffectiveInitialized: isGlobalInitialized && isSchoolInitialized,
    initializedAt: parsed.initializedAt || null,
    initializedBy: parsed.initializedBy || null,
    portalAccessMode: parsed.portalAccessMode || 'centralized_rbac',
    welcomeTitle: parsed.welcomeTitle || 'Welcome to the Official Academic Portal',
    welcomeSubtitle:
      parsed.welcomeSubtitle ||
      'Please sign in with your verified institutional credentials to access your authorized academic dashboard.',
    admissionContactEmail: parsed.admissionContactEmail || '',
    admissionContactPhone: parsed.admissionContactPhone || '',
    emailTemplates: normalizeEmailTemplates(parsed.emailTemplates),
  };
}

export function renderAuthTemplate(tpl: string, vars: Record<string, string | number>): string {
  return String(tpl || '').replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ''));
}

export async function getSuperAdminBootstrapState() {
  const activeAllowlisted = await dbQueryAll<any>(
    `SELECT id, email, email_verified, is_initialized FROM platform_super_admins WHERE status = 'active'`
  );
  const activeInitializedUsers = await dbQueryOne<{ c: number | string }>(
    `SELECT CAST(COUNT(*) AS INTEGER) as c
     FROM users u
     JOIN platform_super_admins psa ON LOWER(psa.email) = LOWER(u.email)
     WHERE psa.status = 'active'
       AND u.status = 'active'
       AND u.email_verified = 1
       AND u.must_change_password = 0`
  );
  const initializedCount = Number(activeInitializedUsers?.c || 0);
  const unactivatedCount = activeAllowlisted.filter((r) => Number(r.email_verified || 0) === 0 || Number(r.is_initialized || 0) === 0).length;
  return {
    bootstrapRequired: initializedCount === 0,
    hasActiveSuperAdmin: initializedCount > 0,
    allowlistedCount: activeAllowlisted.length,
    unactivatedAllowlistedCount: unactivatedCount,
  };
}

export function buildCoreRouter(): Router {
  const router = Router();

  // ============================================================================
  // PUBLIC SCHOOL BRANDING DISCOVERY (Login screen)
  // ============================================================================
  router.get('/schools/public', async (_req, res, next) => {
    try {
      const rows = await dbQueryAll<any>('SELECT * FROM schools');
      res.json({
        schools: rows.map((r) => {
          let payload: any = {};
          try {
            payload = JSON.parse(r.payload_json || '{}');
          } catch {
            payload = {};
          }
          let ministryLabels: any = {};
          try {
            ministryLabels = JSON.parse(r.ministry_labels_json || '{}');
          } catch {
            ministryLabels = {};
          }
          let allowedLanguages: string[] = ['en', 'fr'];
          try {
            allowedLanguages = JSON.parse(r.allowed_languages_json || '["en","fr"]');
          } catch {
            allowedLanguages = ['en', 'fr'];
          }
          let allowedCurrencies: string[] = ['XAF'];
          try {
            allowedCurrencies = JSON.parse(r.allowed_currencies_json || '["XAF"]');
          } catch {
            allowedCurrencies = ['XAF'];
          }
          return {
            ...payload,
            id: r.id,
            schoolId: r.id,
            tenantCode: r.tenant_code,
            name: r.name,
            shortName: r.short_name,
            motto: r.motto || payload.motto || '',
            email: r.email || payload.email || '',
            phone: r.phone || payload.phone || '',
            website: r.website || payload.website || '',
            country: r.country || 'CM',
            region: r.region || '',
            division: r.division || '',
            ministryLabels,
            defaultLanguage: r.default_language || 'en',
            allowedLanguages,
            reportCardLanguageMode: r.report_card_language_mode || 'bilingual',
            defaultCurrency: r.default_currency || 'XAF',
            currencyDisplayFormat: r.currency_display_format || 'FCFA',
            allowedCurrencies,
            multiCurrencyEnabled: Boolean(r.multi_currency_enabled),
            decimalPrecision: Number.isFinite(Number(r.decimal_precision)) ? Number(r.decimal_precision) : 0,
            locale: r.locale || 'fr-CM',
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // PUBLIC PORTAL METADATA & CONTROLLED SUPER ADMIN BOOTSTRAP
  // ============================================================================
  router.get('/public/portal-context', async (req, res, next) => {
    try {
      const requestedSchoolId = String(req.query.schoolId || '').trim();
      const requestedRoute = String(req.query.route || '').trim().toLowerCase().replace(/\/+$/, '');
      const school = requestedSchoolId
        ? await dbQueryOne<any>(`SELECT * FROM schools WHERE id = ?`, [requestedSchoolId])
        : await dbQueryOne<any>(`SELECT * FROM schools ORDER BY created_at ASC LIMIT 1`);
      const targetSchoolId = school?.id || 'platform';

      if (targetSchoolId !== 'platform') {
        await ensureAllFunctionalDutyPostsForSchool(targetSchoolId).catch(() => {});
      }

      const [policy, gov, bootstrapState, parentCfg, posts, siteCfg] = await Promise.all([
        getAuthPolicy(),
        getInstitutionalGovernance(targetSchoolId),
        getSuperAdminBootstrapState(),
        dbQueryOne<any>(`SELECT is_enabled, allow_self_registration, require_manual_link_approval FROM parent_portal_configs WHERE school_id = ?`, [targetSchoolId]),
        dbQueryAll<any>(
          `SELECT code, name, description, department_scope, target_portal, route_slug, is_portal_enabled, allow_direct_login, sort_order, status
           FROM duty_posts WHERE school_id = ? ORDER BY sort_order ASC, name ASC`,
          [targetSchoolId]
        ),
        dbQueryOne<any>(
          `SELECT brand_name, domain, website_url, support_email, support_phone, footer_text, login_footer_text, footer_links_json
           FROM public_site_config WHERE id = 'default'`
        ),
      ]);

      let parsedFooterLinks: Array<{ label: string; url: string }> = [];
      try {
        const rawLinks = JSON.parse(siteCfg?.footer_links_json || '[]');
        if (Array.isArray(rawLinks)) {
          parsedFooterLinks = rawLinks
            .map((l: any) => ({ label: String(l?.label || '').trim(), url: String(l?.url || '').trim() }))
            .filter((l) => l.label && /^(https?:\/\/|\/)/i.test(l.url))
            .slice(0, 12);
        }
      } catch {
        parsedFooterLinks = [];
      }

      const formattedPortals = posts.map((p) => {
        const slug = p.route_slug || `/${p.code.replace(/_/g, '-')}`;
        return {
          code: p.code,
          name: p.name,
          description: p.description || '',
          departmentScope: p.department_scope || 'all',
          targetPortal: p.target_portal,
          routeSlug: slug.startsWith('/') ? slug : `/${slug}`,
          isEnabled: p.status === 'active' && Boolean(p.is_portal_enabled),
          allowDirectLogin: p.allow_direct_login === undefined ? true : Boolean(p.allow_direct_login),
          sortOrder: Number(p.sort_order ?? 10),
        };
      });

      const matchedPortal = requestedRoute
        ? formattedPortals.find((p) => p.routeSlug.toLowerCase() === requestedRoute) || null
        : null;

      const allowSelfRegistration =
        (Boolean(parentCfg?.is_enabled ?? 1) && Boolean(parentCfg?.allow_self_registration ?? 1)) ||
        Boolean(policy.allowSelfRegistration);

      res.json({
        brandName: siteCfg?.brand_name || 'KRR Global',
        domain: siteCfg?.domain || 'https://krrglobal.online',
        websiteUrl: siteCfg?.website_url || siteCfg?.domain || '',
        footerText: siteCfg?.footer_text || '',
        loginFooterText: siteCfg?.login_footer_text || siteCfg?.footer_text || '',
        footerLinks: parsedFooterLinks,
        schoolId: targetSchoolId,
        schoolName: school?.name || 'KRR Global Academy',
        schoolShortName: school?.short_name || 'Academy',
        schoolMotto: school?.motto || '',
        welcomeTitle: gov.welcomeTitle,
        welcomeSubtitle: gov.welcomeSubtitle,
        admissionContactEmail: gov.admissionContactEmail || siteCfg?.support_email || '',
        admissionContactPhone: gov.admissionContactPhone || siteCfg?.support_phone || '',
        isInitialized: gov.isEffectiveInitialized,
        isInstitutionInitialized: gov.isEffectiveInitialized,
        portalAccessMode: gov.portalAccessMode,
        bootstrapState,
        bootstrapRequired: bootstrapState.bootstrapRequired,
        unactivatedAllowlistedCount: bootstrapState.unactivatedAllowlistedCount,
        allowSelfRegistration,
        allowParentRegistration: allowSelfRegistration,
        requireEmailVerification: policy.requireEmailVerification,
        requireManualParentApproval: policy.requireManualParentApproval,
        parentRequiredFields: policy.parentRequiredFields,
        passwordPolicy: {
          minLength: policy.minPasswordLength,
          requireMixedCaseAndDigit: policy.requireMixedCaseAndDigit,
          requireSpecialChar: policy.requireSpecialChar,
        },
        portals: formattedPortals,
        matchedPortal,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/public/auth-bootstrap-status', async (_req, res, next) => {
    try {
      const [bootstrapState, gov] = await Promise.all([
        getSuperAdminBootstrapState(),
        getInstitutionalGovernance(),
      ]);
      res.json({
        ...bootstrapState,
        isInstitutionInitialized: gov.isInitialized,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/super-admin/bootstrap/request', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        return res.status(400).json({ error: 'Valid authorized Super Admin email is required.' });
      }
      if (!checkRateLimit(`sa_bootstrap:${ip}:${cleanEmail}`, 5, 60_000)) {
        return res.status(429).json({ error: 'Too many bootstrap attempts. Please wait a minute.' });
      }

      const allowlisted = await dbQueryOne<any>(
        `SELECT * FROM platform_super_admins WHERE LOWER(email) = ? AND status = 'active'`,
        [cleanEmail]
      );
      if (!allowlisted) {
        return res.status(403).json({
          error: 'Unauthorized email. Only approved Super Admin allowlist emails may initialize platform governance.',
          code: 'SUPER_ADMIN_EMAIL_NOT_ALLOWLISTED',
        });
      }

      const bootstrapState = await getSuperAdminBootstrapState();
      const existingUser = await dbQueryOne<any>(`SELECT * FROM users WHERE LOWER(email) = ?`, [cleanEmail]);
      const alreadyClaimedByUser = Boolean(
        existingUser && existingUser.status === 'active' && existingUser.email_verified === 1 && existingUser.must_change_password === 0
      );

      if (!bootstrapState.bootstrapRequired && alreadyClaimedByUser) {
        return res.status(409).json({
          error: 'Super Admin bootstrap is already completed and locked for this account. Please sign in normally or use Forgot Password.',
          code: 'BOOTSTRAP_ALREADY_COMPLETED',
        });
      }

      const defaultSchool = await dbQueryOne<{ id: string }>(`SELECT id FROM schools ORDER BY created_at ASC LIMIT 1`);
      const targetSchoolId = req.body?.schoolId || existingUser?.school_id || defaultSchool?.id || 'platform';
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      const rawToken = generateOpaqueToken(24);
      const tokenHash = hashToken(rawToken);
      let targetUserId = existingUser?.id;

      await runInTransaction(async (tx) => {
        if (!targetUserId) {
          targetUserId = `usr_${allowlisted.id || Date.now().toString(36)}`;
          await tx.execute(
            `INSERT INTO users (id, school_id, email, username, display_name, password_hash, role, duty_post_code, additional_roles_json, status, must_change_password, email_verified, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'super_admin', 'super_admin', '[]', 'active', 1, 0, ?, ?)`,
            [
              targetUserId,
              targetSchoolId,
              cleanEmail,
              cleanEmail.split('@')[0],
              String(req.body?.fullName || allowlisted.full_name || 'Platform Super Admin').trim(),
              hashPassword(crypto.randomBytes(24).toString('base64url')),
              now,
              now,
            ]
          );
        }
        await tx.execute(
          `INSERT INTO password_reset_tokens (id, user_id, school_id, token_hash, expires_at, requested_by, purpose, metadata_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'super_admin_bootstrap', ?, ?)`,
          [
            `bs_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            targetUserId,
            targetSchoolId,
            tokenHash,
            expiresAt,
            cleanEmail,
            JSON.stringify({ allowlistId: allowlisted.id }),
            now,
          ]
        );
      });

      const { getPrimaryDomain } = await import('./services/domainConfigService.ts');
      const baseDomain = await getPrimaryDomain();
      const bootstrapUrl = `${baseDomain}/activate?token=${encodeURIComponent(rawToken)}`;

      const mailRes = await sendTransactionalEmail({
        to: cleanEmail,
        subject: 'KRR Global Super Admin Verification & Bootstrap Link',
        text: `Hello ${allowlisted.full_name},\n\nUse this single-use verification link (valid 2 hours) to verify your Super Admin email and set your credential:\n${bootstrapUrl}\n\nVerification Token: ${rawToken}`,
      }).catch(() => ({ delivered: false }));

      await writeAuditLog({
        schoolId: targetSchoolId,
        action: 'SUPER_ADMIN_BOOTSTRAP_REQUESTED',
        entityType: 'platform_super_admin',
        entityId: allowlisted.id,
        actorUserId: targetUserId!,
        actorEmail: cleanEmail,
        actorName: allowlisted.full_name,
        actorRole: 'super_admin',
        details: `Dispatched Super Admin bootstrap verification token (emailDelivered=${Boolean((mailRes as any)?.delivered)}).`,
        ipAddress: ip,
      });

      res.json({
        ok: true,
        emailDelivered: Boolean((mailRes as any)?.delivered),
        expiresAt,
        message: 'If authorized for setup, a single-use Super Admin verification link has been sent to your allowlisted email.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/super-admin/bootstrap/confirm', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      if (!checkRateLimit(`sa_bootstrap_confirm:${ip}`, 8, 60_000)) {
        return res.status(429).json({ error: 'Too many confirmation attempts.' });
      }
      const { token, newPassword, fullName } = req.body || {};
      if (!token || !newPassword) {
        return res.status(400).json({ error: 'Verification token and password are required.' });
      }
      const policy = await getAuthPolicy();
      const strengthErr = validatePasswordStrength(String(newPassword), {
        minLength: policy.minPasswordLength,
        requireMixedCaseAndDigit: policy.requireMixedCaseAndDigit,
        requireSpecialChar: policy.requireSpecialChar,
      });
      if (strengthErr) return res.status(400).json({ error: strengthErr });

      const tokenHash = hashToken(String(token).trim());
      const now = new Date().toISOString();
      const prt = await dbQueryOne<any>(
        `SELECT prt.*, u.email, u.display_name
         FROM password_reset_tokens prt
         JOIN users u ON u.id = prt.user_id
         WHERE prt.token_hash = ? AND prt.purpose IN ('super_admin_bootstrap', 'account_activation') AND prt.used_at IS NULL AND prt.expires_at > ?`,
        [tokenHash, now]
      );
      if (!prt) {
        return res.status(400).json({ error: 'Invalid, used, or expired bootstrap verification token.' });
      }
      const isAllowlisted = await isPlatformSuperAdminEmail(prt.email);
      if (!isAllowlisted) {
        return res.status(403).json({
          error: 'This email is not active on the Super Admin allowlist.',
          code: 'SUPER_ADMIN_EMAIL_NOT_ALLOWLISTED',
        });
      }

      await runInTransaction(async (tx) => {
        await tx.execute(`UPDATE password_reset_tokens SET used_at = ? WHERE id = ?`, [now, prt.id]);
        await tx.execute(
          `UPDATE users SET password_hash = ?, display_name = COALESCE(NULLIF(?, ''), display_name), role = 'super_admin', duty_post_code = 'super_admin', must_change_password = 0, email_verified = 1, status = 'active', failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
          [hashPassword(String(newPassword)), String(fullName || '').trim(), now, prt.user_id]
        );
        await tx.execute(
          `UPDATE platform_super_admins SET email_verified = 1, is_initialized = 1, activated_at = COALESCE(activated_at, ?), updated_at = ? WHERE LOWER(email) = LOWER(?)`,
          [now, now, prt.email]
        );
        await tx.execute(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`, [now, prt.user_id]);
      });

      await writeAuditLog({
        schoolId: prt.school_id,
        action: 'SUPER_ADMIN_BOOTSTRAPPED',
        entityType: 'user',
        entityId: prt.user_id,
        actorUserId: prt.user_id,
        actorEmail: prt.email,
        actorName: String(fullName || prt.display_name || prt.email).trim(),
        actorRole: 'super_admin',
        details: `Super Admin completed verified credential bootstrap.`,
        ipAddress: ip,
      });

      res.json({ ok: true, message: 'Super Admin account verified and initialized. You may now sign in.' });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // AUTHENTICATION, REGISTRATION, SESSIONS & PASSWORD RESET
  // ============================================================================
  router.post('/auth/login', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      const { identifier, email, password, schoolId } = req.body || {};
      const loginId = String(identifier || email || '').trim().toLowerCase();
      const policy = await getAuthPolicy();

      if (!checkRateLimit(`login:${ip}:${loginId}`, Math.max(5, policy.maxLoginAttempts + 2), 60_000)) {
        return res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
      }

      if (!loginId || !password) {
        return res.status(400).json({ error: 'Email/username and password are required.' });
      }

      let userRow = await dbQueryOne<any>(
        `SELECT * FROM users WHERE (LOWER(email) = ? OR LOWER(username) = ?) ${
          schoolId ? 'AND school_id = ?' : ''
        } LIMIT 1`,
        schoolId ? [loginId, loginId, schoolId] : [loginId, loginId]
      );

      // Allow active Platform Super Admins to authenticate regardless of which campus branding card was selected
      if (!userRow && schoolId) {
        const maybeSA = await isPlatformSuperAdminEmail(loginId).catch(() => false);
        if (maybeSA) {
          userRow = await dbQueryOne<any>(
            `SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1`,
            [loginId, loginId]
          );
        }
      }

      const recordAttempt = async (uid: string | null, schId: string, success: boolean, reason: string) => {
        try {
          await dbExecute(
            `INSERT INTO login_history (id, school_id, user_id, email, success, reason, ip_address, user_agent, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              `lgh_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
              schId || 'platform',
              uid,
              loginId,
              success ? 1 : 0,
              reason,
              ip,
              String(req.headers['user-agent'] || '').slice(0, 200),
              new Date().toISOString(),
            ]
          );
        } catch (logErr: any) {
          console.warn('[LOGIN HISTORY WARN]', logErr?.message || logErr);
        }
      };

      if (!userRow) {
        await recordAttempt(null, schoolId || 'platform', false, 'Invalid credentials');
        return res.status(401).json({ error: 'Invalid credentials.' });
      }

      if (userRow.locked_until && new Date(userRow.locked_until).getTime() > Date.now()) {
        await recordAttempt(userRow.id, userRow.school_id, false, 'Account temporarily locked');
        return res.status(423).json({
          error: `Account temporarily locked due to failed login attempts. Try again after ${new Date(userRow.locked_until).toLocaleTimeString()} or reset your password.`,
          code: 'ACCOUNT_LOCKED',
          lockedUntil: userRow.locked_until,
        });
      }

      if (userRow.status !== 'active') {
        await recordAttempt(userRow.id, userRow.school_id, false, `Account status: ${userRow.status}`);
        return res.status(403).json({
          error:
            userRow.status === 'pending_verification'
              ? 'Please verify your email address before signing in.'
              : userRow.status === 'pending_approval'
              ? 'Your account is awaiting administrator approval.'
              : `Account is ${userRow.status}. Please contact your Super Administrator.`,
          code: 'ACCOUNT_INACTIVE',
        });
      }

      if (!verifyPassword(String(password), userRow.password_hash)) {
        const nextFailed = Number(userRow.failed_attempts || 0) + 1;
        let lockedUntil: string | null = null;
        if (nextFailed >= policy.maxLoginAttempts) {
          lockedUntil = new Date(Date.now() + policy.lockoutMinutes * 60_000).toISOString();
        }
        await dbExecute(
          'UPDATE users SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?',
          [nextFailed, lockedUntil, new Date().toISOString(), userRow.id]
        );
        await recordAttempt(
          userRow.id,
          userRow.school_id,
          false,
          lockedUntil ? `Account locked after ${nextFailed} failed attempts` : 'Incorrect password'
        );
        if (lockedUntil) {
          await writeAuditLog({
            schoolId: userRow.school_id,
            action: 'ACCOUNT_LOCKED',
            entityType: 'user',
            entityId: userRow.id,
            actorUserId: userRow.id,
            actorEmail: userRow.email,
            actorName: userRow.display_name,
            actorRole: userRow.role,
            details: `Account locked for ${policy.lockoutMinutes} minutes after ${nextFailed} failed password attempts.`,
            ipAddress: ip,
          });
          return res.status(423).json({
            error: `Too many failed login attempts. Account locked for ${policy.lockoutMinutes} minutes.`,
            code: 'ACCOUNT_LOCKED',
            lockedUntil,
          });
        }
        return res.status(401).json({ error: 'Invalid credentials.' });
      }

      // Check platform super admin allowlist dynamically (strictly required for super_admin)
      const isPlatformSA = await isPlatformSuperAdminEmail(userRow.email);
      if ((userRow.role === 'super_admin' || userRow.duty_post_code === 'super_admin') && !isPlatformSA) {
        await recordAttempt(userRow.id, userRow.school_id, false, 'Super Admin email not allowlisted');
        return res.status(403).json({
          error: 'Super Admin authentication is strictly restricted to active allowlisted emails.',
          code: 'SUPER_ADMIN_NOT_ALLOWLISTED',
        });
      }

      // Mandatory Institutional Initialization & Portal Enabled Gate for ordinary accounts
      if (!isPlatformSA) {
        const gov = await getInstitutionalGovernance(userRow.school_id);
        if (!gov.isEffectiveInitialized) {
          await recordAttempt(userRow.id, userRow.school_id, false, 'Institution portal not initialized');
          return res.status(403).json({
            error: 'This institution portal has not been initialized yet by a Platform Super Administrator.',
            code: 'PORTAL_NOT_INITIALIZED',
          });
        }
        // Ensure the user's functional duty post, role, and baseline permissions exist
        // before portal-status checks and permission resolution (never overrides disabled status).
        await ensureSchoolDutyPostAndRole(userRow.school_id, userRow.duty_post_code).catch(() => {});
        const post = await dbQueryOne<{ is_portal_enabled: number; allow_direct_login: number; route_slug: string; status: string }>(
          `SELECT is_portal_enabled, allow_direct_login, route_slug, status FROM duty_posts WHERE school_id = ? AND LOWER(code) = LOWER(?)`,
          [userRow.school_id, userRow.duty_post_code]
        );
        if (post && (post.status !== 'active' || post.is_portal_enabled === 0)) {
          await recordAttempt(userRow.id, userRow.school_id, false, `Portal ${userRow.duty_post_code} disabled`);
          return res.status(403).json({
            error: 'Your assigned portal is currently disabled by your Super Administrator.',
            code: 'PORTAL_DISABLED',
          });
        }
        const attemptedRoute = String(req.body?.loginRoute || '').trim().toLowerCase().replace(/\/+$/, '');
        if (
          post &&
          post.allow_direct_login === 0 &&
          attemptedRoute &&
          attemptedRoute !== '/login' &&
          post.route_slug &&
          attemptedRoute === post.route_slug.toLowerCase().replace(/\/+$/, '')
        ) {
          await recordAttempt(userRow.id, userRow.school_id, false, `Direct login disabled for ${userRow.duty_post_code}`);
          return res.status(403).json({
            error: 'Direct URL sign-in for this portal is restricted. Please sign in via /login.',
            code: 'DIRECT_LOGIN_DISABLED',
          });
        }
      }

      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashToken(rawToken);
      const sessionId = `ses_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + policy.sessionExpiryHours * 60 * 60 * 1000).toISOString();

      await dbExecute(
        `INSERT INTO sessions (id, user_id, school_id, token_hash, ip_address, user_agent, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sessionId,
          userRow.id,
          userRow.school_id,
          tokenHash,
          ip,
          String(req.headers['user-agent'] || '').slice(0, 200),
          expiresAt,
          now,
        ]
      );

      await dbExecute(
        'UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?',
        [now, now, userRow.id]
      ).catch((e: any) => console.warn('[LOGIN USER UPDATE WARN]', e?.message || e));
      if (isPlatformSA) {
        await dbExecute(
          `UPDATE platform_super_admins SET last_login_at = ?, email_verified = 1, is_initialized = 1, activated_at = COALESCE(activated_at, ?), updated_at = ? WHERE LOWER(email) = LOWER(?)`,
          [now, now, now, userRow.email]
        ).catch((e: any) => console.warn('[LOGIN PSA UPDATE WARN]', e?.message || e));
      }
      await recordAttempt(userRow.id, userRow.school_id, true, 'Login successful');

      const safeUser = {
        ...sanitizeUserRow(userRow)!,
        isPlatformSuperAdmin: isPlatformSA,
      };
      if (isPlatformSA) {
        safeUser.role = 'super_admin';
        safeUser.dutyPostCode = 'super_admin';
      }
      const perms = await resolveUserPermissions(safeUser.schoolId, safeUser);
      const portalResolution = await resolveDutyPostPortal(
        safeUser.schoolId,
        isPlatformSA ? 'super_admin' : safeUser.dutyPostCode,
        safeUser
      );

      await writeAuditLog({
        schoolId: safeUser.schoolId,
        action: 'LOGIN',
        entityType: 'user',
        entityId: safeUser.id,
        actorUserId: safeUser.id,
        actorEmail: safeUser.email,
        actorName: safeUser.displayName,
        actorRole: safeUser.role,
        details: `Authenticated into ${portalResolution.assignedPortal} (duty post: ${safeUser.dutyPostCode})`,
        ipAddress: ip,
      }).catch((e: any) => console.warn('[LOGIN AUDIT WARN]', e?.message || e));

      let rawSubState: any = {
        schoolId: safeUser.schoolId,
        status: 'none',
        isBlocked: false,
        daysRemaining: null,
        subscription: null,
        messageEn: '',
        messageFr: '',
      };
      try {
        rawSubState = await syncAndGetSchoolSubscriptionState(safeUser.schoolId);
      } catch (subErr: any) {
        console.warn('[LOGIN SUBSCRIPTION SYNC WARN]', subErr?.message || subErr);
      }
      const subscriptionState = isPlatformSA || safeUser.role === 'developer' ? { ...rawSubState, isBlocked: false } : rawSubState;

      res.json({
        token: rawToken,
        user: safeUser,
        permissions: serializePermissionMatrix(perms),
        portalResolution,
        subscriptionState,
        mustChangePassword: safeUser.mustChangePassword,
      });
    } catch (err: any) {
      console.error('[LOGIN ERROR]', err?.stack || err?.message || err);
      next(err);
    }
  });

  // Optional Self-Registration controlled by Super Admin auth_policy
  router.post('/auth/register', async (req, res, next) => {
    try {
      const policy = await getAuthPolicy();
      if (!policy.allowSelfRegistration) {
        return res.status(403).json({
          error: 'Public self-registration is currently disabled. Institutional accounts are provisioned by your Super Administrator or via SaaS School Subscription.',
          code: 'REGISTRATION_DISABLED',
        });
      }
      const ip = req.ip || req.socket.remoteAddress || '';
      const { email, fullName, password, schoolId } = req.body || {};
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail || !fullName || !password) {
        return res.status(400).json({ error: 'Email, full name, and password are required.' });
      }
      if (!checkRateLimit(`register:${ip}:${cleanEmail}`, 5, 60_000)) {
        return res.status(429).json({ error: 'Too many registration requests.' });
      }
      const strengthErr = validatePasswordStrength(String(password), {
        minLength: policy.minPasswordLength,
        requireMixedCaseAndDigit: policy.requireMixedCaseAndDigit,
        requireSpecialChar: policy.requireSpecialChar,
      });
      if (strengthErr) return res.status(400).json({ error: strengthErr });

      const existing = await dbQueryOne('SELECT id FROM users WHERE LOWER(email) = ?', [cleanEmail]);
      if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }

      const verifyToken = generateOpaqueToken(24);
      const verifyHash = hashToken(verifyToken);
      const now = new Date().toISOString();
      const targetSchoolId = schoolId || 'platform';
      const userId = `usr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const status = policy.requireEmailVerification
        ? 'pending_verification'
        : policy.requireManualParentApproval
        ? 'pending_approval'
        : 'active';

      await dbExecute(
        `INSERT INTO users (id, school_id, email, username, display_name, password_hash, role, duty_post_code, status, must_change_password, email_verified, verification_token_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'guardian', 'guardian', ?, 0, ?, ?, ?, ?)`,
        [
          userId,
          targetSchoolId,
          cleanEmail,
          cleanEmail.split('@')[0],
          String(fullName).trim(),
          hashPassword(String(password)),
          status,
          policy.requireEmailVerification ? 0 : 1,
          policy.requireEmailVerification ? verifyHash : null,
          now,
          now,
        ]
      );

      if (policy.requireEmailVerification) {
        await sendTransactionalEmail({
          to: cleanEmail,
          subject: 'Verify your KRR Global account',
          text: `Hello ${fullName}, confirm your account with verification code: ${verifyToken}`,
        }).catch(() => {});
      }

      res.status(201).json({
        ok: true,
        requiresEmailVerification: policy.requireEmailVerification,
        requiresApproval: policy.requireManualParentApproval,
        message: policy.requireEmailVerification
          ? 'Account created. Please check your email for verification instructions.'
          : policy.requireManualParentApproval
          ? 'Account created and awaiting administrator approval.'
          : 'Account registered and ready for sign-in.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/verify-email', async (req, res, next) => {
    try {
      const { token } = req.body || {};
      if (!token) return res.status(400).json({ error: 'Verification token is required.' });
      const tokenHash = hashToken(String(token).trim());
      const now = new Date().toISOString();

      let tokenRow: { id: string; user_id: string } | undefined = await dbQueryOne<any>(
        `SELECT id, user_id FROM password_reset_tokens
         WHERE token_hash = ? AND purpose = 'email_verification' AND used_at IS NULL AND expires_at > ?`,
        [tokenHash, now]
      );

      let user = tokenRow
        ? await dbQueryOne<any>(
            `SELECT id, email, role, school_id, display_name FROM users WHERE id = ?`,
            [tokenRow.user_id]
          )
        : await dbQueryOne<any>(
            `SELECT id, email, role, school_id, display_name FROM users WHERE verification_token_hash = ?`,
            [tokenHash]
          );

      if (!user) return res.status(400).json({ error: 'Invalid, already used, or expired verification token.' });

      const policy = await getAuthPolicy();
      const nextStatus =
        user.role === 'guardian' && policy.requireManualParentApproval ? 'pending_approval' : 'active';

      await runInTransaction(async (tx) => {
        if (tokenRow) {
          await tx.execute(`UPDATE password_reset_tokens SET used_at = ? WHERE id = ?`, [now, tokenRow.id]);
        }
        await tx.execute(
          `UPDATE users SET email_verified = 1, status = ?, verification_token_hash = NULL, updated_at = ? WHERE id = ?`,
          [nextStatus, now, user.id]
        );
      });

      await writeAuditLog({
        schoolId: user.school_id,
        action: 'EMAIL_VERIFIED',
        entityType: 'user',
        entityId: user.id,
        actorUserId: user.id,
        actorEmail: user.email,
        actorName: user.display_name,
        actorRole: user.role,
        details: `Verified email address (status -> ${nextStatus}).`,
      });

      res.json({
        ok: true,
        status: nextStatus,
        requiresApproval: nextStatus === 'pending_approval',
        message:
          nextStatus === 'pending_approval'
            ? 'Email verified. Your account is now awaiting administrator approval before sign-in.'
            : 'Email verified successfully. You may now sign in.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/logout', requireAuth, async (req, res, next) => {
    try {
      await dbExecute('UPDATE sessions SET revoked_at = ? WHERE id = ?', [
        new Date().toISOString(),
        req.auth!.sessionId,
      ]);
      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'LOGOUT',
        entityType: 'session',
        entityId: req.auth!.sessionId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: 'Signed out and revoked session token.',
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/me', requireAuth, async (req, res, next) => {
    try {
      const { user, permissions, schoolId } = req.auth!;
      if (!req.auth!.isPlatformSuperAdmin) {
        await ensureSchoolDutyPostAndRole(schoolId, user.dutyPostCode).catch(() => {});
      }
      const portalResolution = await resolveDutyPostPortal(schoolId, user.dutyPostCode, user);
      const countRow = await dbQueryOne<{ cnt: number | string }>(
        `SELECT CAST(COUNT(*) AS INTEGER) as cnt FROM notifications WHERE school_id = ? AND is_read = 0 AND (target_user_id = ? OR target_role = ?)`,
        [schoolId, user.id, user.role]
      );

      const rawSubState = await syncAndGetSchoolSubscriptionState(schoolId);
      const subscriptionState = req.auth!.isPlatformSuperAdmin || user.role === 'developer' ? { ...rawSubState, isBlocked: false } : rawSubState;

      res.json({
        user,
        permissions: serializePermissionMatrix(permissions),
        portalResolution,
        subscriptionState,
        unreadNotifications: Number(countRow?.cnt || 0),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/change-password', requireAuth, async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body || {};
      const row = await dbQueryOne<any>('SELECT * FROM users WHERE id = ?', [req.auth!.user.id]);
      if (!row) return res.status(404).json({ error: 'User not found.' });

      if (!verifyPassword(String(currentPassword || ''), row.password_hash)) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }

      const policy = await getAuthPolicy();
      const strengthErr = validatePasswordStrength(String(newPassword || ''), {
        minLength: policy.minPasswordLength,
        requireMixedCaseAndDigit: policy.requireMixedCaseAndDigit,
        requireSpecialChar: policy.requireSpecialChar,
      });
      if (strengthErr) {
        return res.status(400).json({ error: strengthErr });
      }

      const newHash = hashPassword(String(newPassword));
      const now = new Date().toISOString();
      await dbExecute(
        'UPDATE users SET password_hash = ?, must_change_password = 0, email_verified = 1, updated_at = ? WHERE id = ?',
        [newHash, now, row.id]
      );
      await dbExecute(
        'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL',
        [now, row.id, req.auth!.sessionId]
      );

      await writeAuditLog({
        schoolId: row.school_id,
        action: 'PASSWORD_CHANGED',
        entityType: 'user',
        entityId: row.id,
        actorUserId: row.id,
        actorEmail: row.email,
        actorName: row.display_name,
        actorRole: row.role,
        details: 'User completed password change and invalidated prior sessions.',
      });

      const updatedUser = sanitizeUserRow(await dbQueryOne('SELECT * FROM users WHERE id = ?', [row.id]))!;
      const isPlatformSA = await isPlatformSuperAdminEmail(updatedUser.email);
      const safeUpdatedUser = {
        ...updatedUser,
        isPlatformSuperAdmin: isPlatformSA,
      };
      if (isPlatformSA) {
        safeUpdatedUser.role = 'super_admin';
        safeUpdatedUser.dutyPostCode = 'super_admin';
      }
      if (!isPlatformSA) {
        await ensureSchoolDutyPostAndRole(safeUpdatedUser.schoolId, safeUpdatedUser.dutyPostCode).catch(() => {});
      }
      const [perms, portalResolution] = await Promise.all([
        resolveUserPermissions(safeUpdatedUser.schoolId, safeUpdatedUser),
        resolveDutyPostPortal(
          safeUpdatedUser.schoolId,
          isPlatformSA ? 'super_admin' : safeUpdatedUser.dutyPostCode,
          safeUpdatedUser
        ),
      ]);
      let rawSubState: any = null;
      try {
        rawSubState = await syncAndGetSchoolSubscriptionState(safeUpdatedUser.schoolId);
      } catch {
        rawSubState = null;
      }
      const subscriptionState =
        rawSubState && (isPlatformSA || safeUpdatedUser.role === 'developer')
          ? { ...rawSubState, isBlocked: false }
          : rawSubState;
      res.json({
        ok: true,
        user: safeUpdatedUser,
        permissions: serializePermissionMatrix(perms),
        portalResolution,
        ...(subscriptionState ? { subscriptionState } : {}),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/password-reset/request', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!checkRateLimit(`pwreset:${ip}:${email}`, 5, 60_000)) {
        return res.status(429).json({ error: 'Too many password reset requests. Please try again later.' });
      }

      const policy = await getAuthPolicy();
      const user = email
        ? await dbQueryOne<any>('SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1', [email])
        : undefined;

      if (user && user.status === 'active') {
        const rawResetToken = generateOpaqueToken(24);
        const tokenHash = hashToken(rawResetToken);
        const now = new Date().toISOString();
        const expiresAt = new Date(Date.now() + policy.resetTokenExpiryMinutes * 60 * 1000).toISOString();
        await dbExecute(
          `INSERT INTO password_reset_tokens (id, user_id, school_id, token_hash, expires_at, requested_by, purpose, created_at)
           VALUES (?, ?, ?, ?, ?, 'self_service', 'password_reset', ?)`,
          [`prt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, user.id, user.school_id, tokenHash, expiresAt, now]
        );

        const { getPrimaryDomain } = await import('./services/domainConfigService.ts');
        const baseDomain = await getPrimaryDomain();
        const actionUrl = `${baseDomain}/reset-password?token=${encodeURIComponent(rawResetToken)}`;
        const gov = await getInstitutionalGovernance(user.school_id);
        const tpl = gov.emailTemplates?.password_reset;
        const subject = tpl?.en?.subject || 'KRR Global Password Reset Instructions';
        const body = tpl?.en?.body
          ? renderAuthTemplate(tpl.en.body, {
              displayName: user.display_name,
              expiryMinutes: policy.resetTokenExpiryMinutes,
              actionUrl,
              resetUrl: actionUrl,
              token: rawResetToken,
            })
          : `Hello ${user.display_name},\n\nUse this single-use reset link within ${policy.resetTokenExpiryMinutes} minutes:\n${actionUrl}\n\nReset token: ${rawResetToken}`;

        await sendTransactionalEmail({
          to: user.email,
          subject,
          text: body,
        }).catch(() => {});

        await writeAuditLog({
          schoolId: user.school_id,
          action: 'PASSWORD_RESET_REQUESTED',
          entityType: 'user',
          entityId: user.id,
          actorUserId: user.id,
          actorEmail: user.email,
          actorName: user.display_name,
          actorRole: user.role,
          details: `Single-use password reset token generated (expires in ${policy.resetTokenExpiryMinutes} minutes).`,
          ipAddress: ip,
        });
      }

      // Security invariant: never disclose account existence and never return reset tokens in HTTP response
      res.json({
        ok: true,
        message: 'If a matching active institutional account exists, reset instructions have been dispatched.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/password-reset/validate', async (req, res, next) => {
    try {
      const { token } = req.body || {};
      if (!token || String(token).length < 16) {
        return res.status(400).json({ valid: false, error: 'Reset token is required.' });
      }
      const tokenHash = hashToken(String(token).trim());
      const now = new Date().toISOString();
      const row = await dbQueryOne<any>(
        `SELECT prt.id, prt.expires_at, u.email, u.display_name, s.name as school_name
         FROM password_reset_tokens prt
         JOIN users u ON u.id = prt.user_id
         LEFT JOIN schools s ON s.id = u.school_id
         WHERE prt.token_hash = ? AND prt.used_at IS NULL AND prt.expires_at > ?`,
        [tokenHash, now]
      );
      if (!row) {
        return res.status(400).json({ valid: false, error: 'This password reset link is invalid, already used, or expired.' });
      }
      res.json({
        valid: true,
        email: row.email,
        displayName: row.display_name,
        schoolName: row.school_name || 'KRR Global Campus',
        expiresAt: row.expires_at,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/password-reset/confirm', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      if (!checkRateLimit(`pwreset_confirm:${ip}`, 10, 60_000)) {
        return res.status(429).json({ error: 'Rate limit exceeded.' });
      }
      const { token, newPassword } = req.body || {};
      if (!token || !newPassword) {
        return res.status(400).json({ error: 'Reset token and new password are required.' });
      }
      const policy = await getAuthPolicy();
      const strengthErr = validatePasswordStrength(String(newPassword), {
        minLength: policy.minPasswordLength,
        requireMixedCaseAndDigit: policy.requireMixedCaseAndDigit,
        requireSpecialChar: policy.requireSpecialChar,
      });
      if (strengthErr) return res.status(400).json({ error: strengthErr });

      const tokenHash = hashToken(String(token).trim());
      const now = new Date().toISOString();
      const prt = await dbQueryOne<any>(
        'SELECT prt.*, u.email, u.display_name, u.role FROM password_reset_tokens prt JOIN users u ON u.id = prt.user_id WHERE prt.token_hash = ? AND prt.used_at IS NULL AND prt.expires_at > ?',
        [tokenHash, now]
      );

      if (!prt) {
        return res.status(400).json({ error: 'Invalid, used, or expired reset token.' });
      }

      await runInTransaction(async (tx) => {
        await tx.execute('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?', [now, prt.id]);
        await tx.execute(
          'UPDATE users SET password_hash = ?, must_change_password = 0, failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?',
          [hashPassword(String(newPassword)), now, prt.user_id]
        );
        await tx.execute('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [
          now,
          prt.user_id,
        ]);
      });

      await writeAuditLog({
        schoolId: prt.school_id,
        action: 'PASSWORD_RESET_COMPLETED',
        entityType: 'user',
        entityId: prt.user_id,
        actorUserId: prt.user_id,
        actorEmail: prt.email,
        actorName: prt.display_name,
        actorRole: prt.role,
        details: 'Completed password reset via single-use token and revoked all active sessions.',
        ipAddress: ip,
      });

      res.json({ ok: true, message: 'Password updated successfully. Please sign in.' });
    } catch (err) {
      next(err);
    }
  });

  // Single-Use Account Activation (Set initial password securely without plaintext password leaks)
  router.post('/auth/activation/validate', async (req, res, next) => {
    try {
      const { token } = req.body || {};
      if (!token || String(token).length < 16) {
        return res.status(400).json({ valid: false, error: 'Activation token is required.' });
      }
      const tokenHash = hashToken(String(token).trim());
      const now = new Date().toISOString();
      const row = await dbQueryOne<any>(
        `SELECT prt.id, prt.purpose, prt.expires_at, u.email, u.display_name, u.school_id, s.name as school_name
         FROM password_reset_tokens prt
         JOIN users u ON u.id = prt.user_id
         LEFT JOIN schools s ON s.id = u.school_id
         WHERE prt.token_hash = ? AND prt.used_at IS NULL AND prt.expires_at > ?`,
        [tokenHash, now]
      );
      if (!row) {
        return res.status(400).json({ valid: false, error: 'Activation link is invalid, already used, or expired.' });
      }
      res.json({
        valid: true,
        purpose: row.purpose || 'account_activation',
        email: row.email,
        displayName: row.display_name,
        schoolName: row.school_name || 'KRR Global Campus',
        expiresAt: row.expires_at,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/activation/confirm', async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || '';
      if (!checkRateLimit(`activate_confirm:${ip}`, 10, 60_000)) {
        return res.status(429).json({ error: 'Rate limit exceeded.' });
      }
      const { token, newPassword } = req.body || {};
      if (!token || !newPassword) {
        return res.status(400).json({ error: 'Activation token and new password are required.' });
      }
      const policy = await getAuthPolicy();
      const strengthErr = validatePasswordStrength(String(newPassword), {
        minLength: policy.minPasswordLength,
        requireMixedCaseAndDigit: policy.requireMixedCaseAndDigit,
        requireSpecialChar: policy.requireSpecialChar,
      });
      if (strengthErr) return res.status(400).json({ error: strengthErr });

      const tokenHash = hashToken(String(token).trim());
      const now = new Date().toISOString();
      const prt = await dbQueryOne<any>(
        `SELECT prt.*, u.email, u.display_name, u.role
         FROM password_reset_tokens prt
         JOIN users u ON u.id = prt.user_id
         WHERE prt.token_hash = ? AND prt.used_at IS NULL AND prt.expires_at > ?`,
        [tokenHash, now]
      );
      if (!prt) {
        return res.status(400).json({ error: 'Activation link is invalid, already used, or expired.' });
      }

      const isAllowlistedSA = await isPlatformSuperAdminEmail(prt.email);

      await runInTransaction(async (tx) => {
        await tx.execute('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?', [now, prt.id]);
        await tx.execute(
          `UPDATE users SET password_hash = ?, must_change_password = 0, email_verified = 1, status = 'active', failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
          [hashPassword(String(newPassword)), now, prt.user_id]
        );
        if (isAllowlistedSA) {
          await tx.execute(
            `UPDATE platform_super_admins SET email_verified = 1, is_initialized = 1, activated_at = COALESCE(activated_at, ?), updated_at = ? WHERE LOWER(email) = LOWER(?)`,
            [now, now, prt.email]
          );
        }
        await tx.execute('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [
          now,
          prt.user_id,
        ]);
      });

      await writeAuditLog({
        schoolId: prt.school_id,
        action: prt.purpose === 'super_admin_bootstrap' ? 'SUPER_ADMIN_BOOTSTRAPPED' : 'ACCOUNT_ACTIVATED',
        entityType: 'user',
        entityId: prt.user_id,
        actorUserId: prt.user_id,
        actorEmail: prt.email,
        actorName: prt.display_name,
        actorRole: prt.role,
        details: `User completed single-use account activation (${prt.purpose || 'account_activation'}).`,
        ipAddress: ip,
      });

      res.json({ ok: true, message: 'Account activated and password set. You may now sign in.' });
    } catch (err) {
      next(err);
    }
  });

  // Session management & login history
  router.get('/auth/sessions', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const isSuper = req.auth!.user.role === 'super_admin' || req.auth!.isPlatformSuperAdmin;
      const rows = isSuper
        ? await dbQueryAll(
            `SELECT s.id, s.user_id, u.display_name, u.email, u.duty_post_code, s.ip_address, s.user_agent, s.expires_at, s.revoked_at, s.created_at
             FROM sessions s JOIN users u ON u.id = s.user_id
             WHERE s.school_id = ? ORDER BY s.created_at DESC LIMIT 100`,
            [req.auth!.schoolId]
          )
        : await dbQueryAll(
            `SELECT id, user_id, ip_address, user_agent, expires_at, revoked_at, created_at
             FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
            [req.auth!.user.id]
          );
      res.json({ sessions: rows });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/auth/sessions/:id', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const target = await dbQueryOne<any>(
        'SELECT * FROM sessions WHERE id = ? AND school_id = ?',
        [req.params.id, req.auth!.schoolId]
      );
      if (!target) return res.status(404).json({ error: 'Session not found.' });
      if (target.user_id !== req.auth!.user.id && req.auth!.user.role !== 'super_admin') {
        return res.status(403).json({ error: 'Forbidden.' });
      }
      await dbExecute('UPDATE sessions SET revoked_at = ? WHERE id = ?', [new Date().toISOString(), target.id]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/login-history', requireAuth, requirePasswordChanged, requirePerm('audit', 'view'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll(
        'SELECT * FROM login_history WHERE school_id = ? ORDER BY created_at DESC LIMIT 150',
        [req.auth!.schoolId]
      );
      res.json({ history: rows });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // SUPER ADMIN USER PROVISIONING CENTER
  // ============================================================================
  const generateReadableTempPassword = () => {
    const part = crypto.randomBytes(4).toString('hex').toUpperCase();
    return `Krr@${part}!`;
  };

  const isTenantLeadership = (auth: any) => {
    if (!auth?.user) return false;
    if (auth.isPlatformSuperAdmin) return true;
    const role = String(auth.user.role || '').toLowerCase();
    const dp = String(auth.user.dutyPostCode || '').toLowerCase();
    const leadershipCodes = [
      'super_admin',
      'school_proprietor',
      'principal',
      'vice_principal',
    ];
    return leadershipCodes.includes(role) || leadershipCodes.includes(dp);
  };

  const requireTenantUserManager = (_action: 'view' | 'create' | 'edit' | 'assign' | 'manage') => {
    return (req: any, res: any, next: any) => {
      if (isTenantLeadership(req.auth)) return next();
      return res.status(403).json({
        error: 'User provisioning and account management are restricted to the School Proprietor, Principal, or Vice Principal.',
        code: 'PROVISIONING_LEADERSHIP_ONLY',
      });
    };
  };

  const isTargetSuperAdmin = (target: any) =>
    Boolean(target && (target.role === 'super_admin' || target.duty_post_code === 'super_admin'));

  router.get('/users', requireAuth, requirePasswordChanged, requireTenantUserManager('view'), async (req, res, next) => {
    try {
      const rows = await dbQueryAll('SELECT * FROM users WHERE school_id = ? ORDER BY created_at DESC', [
        req.auth!.schoolId,
      ]);
      const visible = req.auth!.isPlatformSuperAdmin
        ? rows
        : rows.filter((r: any) => !isTargetSuperAdmin(r));
      res.json({ users: visible.map(sanitizeUserRow) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/users/provision', requireAuth, requirePasswordChanged, requireTenantUserManager('create'), async (req, res, next) => {
    try {
      const {
        staffId,
        studentId,
        guardianId,
        fullName,
        email,
        username,
        phone,
        category,
        department,
        role,
        dutyPostCode,
        customDutyPostName,
        customTargetPortal,
        additionalRoles,
        customPermissions,
        assignedClasses,
        assignedSubjects,
        provisioningMode = 'activation_link',
        temporaryPassword,
      } = req.body || {};

      if (!email || (!fullName && !staffId && !studentId && !guardianId) || !dutyPostCode) {
        return res.status(400).json({ error: 'Email, full name (or linked record), and duty post are required.' });
      }

      const cleanEmail = String(email).trim().toLowerCase();
      const normalizedDutyPost = String(dutyPostCode)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_');
      if (!normalizedDutyPost) {
        return res.status(400).json({ error: 'A valid duty post code is required.' });
      }
      const effectiveRole = String(role || normalizedDutyPost)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_') || normalizedDutyPost;
      const extraRolesList = Array.isArray(additionalRoles) ? additionalRoles : [];

      // CRITICAL PRIVILEGE GUARD: prevent privilege escalation to super_admin
      const requestsSuperAdmin =
        effectiveRole === 'super_admin' ||
        dutyPostCode === 'super_admin' ||
        extraRolesList.includes('super_admin');
      if (requestsSuperAdmin) {
        if (!req.auth!.isPlatformSuperAdmin) {
          return res.status(403).json({
            error: 'Only an active Platform Super Admin may provision a Super Admin account.',
            code: 'SUPER_ADMIN_ESCALATION_BLOCKED',
          });
        }
        const allowlisted = await isPlatformSuperAdminEmail(cleanEmail);
        if (!allowlisted) {
          return res.status(403).json({
            error: 'Super Admin accounts can only be provisioned for active allowlisted Super Admin emails.',
            code: 'SUPER_ADMIN_EMAIL_NOT_ALLOWLISTED',
          });
        }
      }

      const existingUser = await dbQueryOne('SELECT id FROM users WHERE LOWER(email) = ?', [cleanEmail]);
      if (existingUser) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }

      const policy = await getAuthPolicy();
      const isTempMode = provisioningMode === 'temporary_password';
      let tempPwdToHash: string;
      if (isTempMode && temporaryPassword && String(temporaryPassword).trim()) {
        const pwdErr = validatePasswordStrength(String(temporaryPassword), {
          minLength: policy.minPasswordLength,
          requireMixedCaseAndDigit: policy.requireMixedCaseAndDigit,
          requireSpecialChar: policy.requireSpecialChar,
        });
        if (pwdErr) return res.status(400).json({ error: pwdErr });
        tempPwdToHash = String(temporaryPassword).trim();
      } else if (isTempMode) {
        tempPwdToHash = generateReadableTempPassword();
      } else {
        tempPwdToHash = crypto.randomBytes(24).toString('base64url');
      }

      const rawActivationToken = generateOpaqueToken(24);
      const activationTokenHash = hashToken(rawActivationToken);
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + policy.activationTokenExpiryHours * 60 * 60 * 1000).toISOString();
      const schoolId = req.auth!.schoolId;
      // Guarantee the target functional duty post, role, and baseline permissions exist
      // in this school tenant immediately before assigning the user to it.
      const requestedCustomPortal = String(customTargetPortal || '').trim();
      if (requestedCustomPortal === 'portal_super_admin' && !req.auth!.isPlatformSuperAdmin) {
        return res.status(403).json({
          error: 'Only a Platform Super Admin may create a duty post targeting the Super Admin portal.',
          code: 'SUPER_ADMIN_ESCALATION_BLOCKED',
        });
      }
      const ensuredDuty = await ensureSchoolDutyPostAndRole(schoolId, normalizedDutyPost, {
        customName: customDutyPostName ? String(customDutyPostName).trim() : undefined,
        targetPortal: requestedCustomPortal ? (requestedCustomPortal as any) : undefined,
      });
      if (effectiveRole !== normalizedDutyPost) {
        await ensureSchoolDutyPostAndRole(schoolId, effectiveRole).catch(() => {});
      }
      const isStudentPost = normalizedDutyPost === 'student';
      const isGuardianPost = normalizedDutyPost === 'guardian' || normalizedDutyPost === 'parent';
      let resolvedStaffId = staffId || null;
      let resolvedStudentId = studentId || null;
      let resolvedGuardianId = guardianId || null;
      let resolvedName = String(fullName || '').trim();

      const createdUser = await runInTransaction(async (tx) => {
        if (resolvedStaffId) {
          const stf = await tx.queryOne<any>('SELECT * FROM staff WHERE id = ? AND school_id = ?', [
            resolvedStaffId,
            schoolId,
          ]);
          if (!stf) throw new Error('Referenced staff record not found in school.');
          if (!resolvedName) resolvedName = stf.full_name;
        } else if (resolvedStudentId) {
          const stu = await tx.queryOne<any>('SELECT * FROM students WHERE id = ? AND school_id = ?', [
            resolvedStudentId,
            schoolId,
          ]);
          if (!stu) throw new Error('Referenced student record not found in school.');
          if (!resolvedName) resolvedName = `${stu.first_name} ${stu.last_name}`.trim();
        } else if (resolvedGuardianId) {
          const grd = await tx.queryOne<any>('SELECT * FROM guardians WHERE id = ? AND school_id = ?', [
            resolvedGuardianId,
            schoolId,
          ]);
          if (!grd) throw new Error('Referenced guardian record not found in school.');
          if (!resolvedName) resolvedName = grd.full_name;
        } else if (category !== 'student' && category !== 'guardian' && !isStudentPost && !isGuardianPost) {
          resolvedStaffId = `stf_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
          const empCode = `EMP-${Math.floor(1000 + Math.random() * 9000)}`;
          await tx.execute(
            `INSERT INTO staff (id, school_id, employee_code, full_name, email, phone, category, duty_post_code, department, contract_type, hire_date, assigned_classes_json, assigned_subjects_json, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'full_time', ?, ?, ?, 'active', ?, ?)`,
            [
              resolvedStaffId,
              schoolId,
              empCode,
              resolvedName,
              cleanEmail,
              phone || '',
              category || 'administrative',
              normalizedDutyPost,
              department || 'Administration',
              now.slice(0, 10),
              JSON.stringify(Array.isArray(assignedClasses) ? assignedClasses : []),
              JSON.stringify(Array.isArray(assignedSubjects) ? assignedSubjects : []),
              now,
              now,
            ]
          );
        }

        const userId = `usr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        await tx.execute(
          `INSERT INTO users (id, school_id, email, username, display_name, password_hash, role, duty_post_code, additional_roles_json, custom_permissions_json, status, must_change_password, email_verified, linked_staff_id, linked_student_id, linked_guardian_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, ?, ?, ?, ?, ?)`,
          [
            userId,
            schoolId,
            cleanEmail,
            username || cleanEmail.split('@')[0],
            resolvedName,
            hashPassword(tempPwdToHash),
            effectiveRole,
            normalizedDutyPost,
            JSON.stringify(extraRolesList),
            JSON.stringify(customPermissions || []),
            isTempMode ? 1 : 0,
            resolvedStaffId,
            resolvedStudentId,
            resolvedGuardianId,
            now,
            now,
          ]
        );

        await tx.execute(
          `INSERT INTO password_reset_tokens (id, user_id, school_id, token_hash, expires_at, requested_by, purpose, metadata_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'account_activation', ?, ?)`,
          [
            `act_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            userId,
            schoolId,
            activationTokenHash,
            expiresAt,
            req.auth!.user.email,
            JSON.stringify({ dutyPostCode, role: effectiveRole, provisioningMode }),
            now,
          ]
        );

        return tx.queryOne('SELECT * FROM users WHERE id = ?', [userId]);
      });

      const { getPrimaryDomain } = await import('./services/domainConfigService.ts');
      const [baseDomain, schoolRow, gov] = await Promise.all([
        getPrimaryDomain(),
        dbQueryOne<{ name: string }>(`SELECT name FROM schools WHERE id = ?`, [schoolId]).catch(() => null),
        getInstitutionalGovernance(schoolId),
      ]);
      const activationUrl = `${baseDomain}/activate?token=${encodeURIComponent(rawActivationToken)}`;
      const tpl = gov.emailTemplates?.activation;
      const subject = tpl?.en?.subject || 'Activate Your KRR Global Institutional Account';
      const emailText = tpl?.en?.body
        ? renderAuthTemplate(tpl.en.body, {
            displayName: resolvedName,
            dutyPost: dutyPostCode,
            schoolName: schoolRow?.name || 'KRR Global Campus',
            expiryHours: policy.activationTokenExpiryHours,
            actionUrl: activationUrl,
            activationUrl,
          })
        : `Hello ${resolvedName},\n\nAn institutional account (${dutyPostCode}) has been provisioned for you on KRR Global.\n\nPlease set your password using this single-use activation link (valid for ${policy.activationTokenExpiryHours} hours):\n${activationUrl}`;

      const emailResult = await sendTransactionalEmail({
        to: cleanEmail,
        subject,
        text: emailText,
      }).catch((e) => ({ delivered: false, reason: e?.message || 'email_dispatch_error' }));

      await writeAuditLog({
        schoolId,
        action: 'USER_PROVISIONED',
        entityType: 'user',
        entityId: (createdUser as any).id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Provisioned user ${cleanEmail} with duty post '${dutyPostCode}' (mode=${provisioningMode}, emailDelivered=${Boolean((emailResult as any)?.delivered)}).`,
      });

      const portalResolution = await resolveDutyPostPortal(schoolId, normalizedDutyPost);
      res.status(201).json({
        user: sanitizeUserRow(createdUser),
        activationSent: true,
        provisioningMode,
        emailDelivered: Boolean((emailResult as any)?.delivered),
        expiresAt,
        portalResolution,
        dutyPostCreated: ensuredDuty.dutyPostCreated,
        ...(isTempMode ? { temporaryPassword: tempPwdToHash } : {}),
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/users/:id/status', requireAuth, requirePasswordChanged, requireTenantUserManager('edit'), async (req, res, next) => {
    try {
      const { status } = req.body || {};
      if (!['active', 'suspended', 'deactivated'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status.' });
      }
      if (req.params.id === req.auth!.user.id && status !== 'active') {
        return res.status(400).json({ error: 'Cannot suspend or deactivate your own active account.' });
      }
      const target = await dbQueryOne<any>('SELECT * FROM users WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!target) return res.status(404).json({ error: 'User not found.' });
      if (isTargetSuperAdmin(target) && !req.auth!.isPlatformSuperAdmin) {
        return res.status(403).json({ error: 'Only a Platform Super Admin may modify a Super Admin account.' });
      }

      const now = new Date().toISOString();
      await runInTransaction(async (tx) => {
        await tx.execute('UPDATE users SET status = ?, updated_at = ? WHERE id = ?', [status, now, target.id]);
        if (status !== 'active') {
          await tx.execute('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [
            now,
            target.id,
          ]);
        }
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'USER_STATUS_CHANGED',
        entityType: 'user',
        entityId: target.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Changed account status for ${target.email} from '${target.status}' to '${status}'.`,
      });

      const updated = await dbQueryOne('SELECT * FROM users WHERE id = ?', [target.id]);
      res.json({ user: sanitizeUserRow(updated) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/users/:id/reset-password', requireAuth, requirePasswordChanged, requireTenantUserManager('edit'), async (req, res, next) => {
    try {
      const target = await dbQueryOne<any>('SELECT * FROM users WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!target) return res.status(404).json({ error: 'User not found.' });
      if (isTargetSuperAdmin(target) && !req.auth!.isPlatformSuperAdmin) {
        return res.status(403).json({ error: 'Only a Platform Super Admin may reset a Super Admin password.' });
      }

      const mode = String(req.body?.mode || 'activation_link');
      const isTempMode = mode === 'temporary_password';
      const suppliedTemp = String(req.body?.temporaryPassword || '').trim();
      const policy = await getAuthPolicy();
      let issuedTempPassword: string | undefined;
      let secretToHash: string;

      if (isTempMode) {
        if (suppliedTemp) {
          const pwdErr = validatePasswordStrength(suppliedTemp, {
            minLength: policy.minPasswordLength,
            requireMixedCaseAndDigit: policy.requireMixedCaseAndDigit,
            requireSpecialChar: policy.requireSpecialChar,
          });
          if (pwdErr) return res.status(400).json({ error: pwdErr });
          issuedTempPassword = suppliedTemp;
        } else {
          issuedTempPassword = generateReadableTempPassword();
        }
        secretToHash = issuedTempPassword;
      } else {
        secretToHash = crypto.randomBytes(24).toString('base64url');
      }

      const rawToken = generateOpaqueToken(24);
      const tokenHash = hashToken(rawToken);
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      await runInTransaction(async (tx) => {
        await tx.execute(
          `UPDATE users SET password_hash = ?, must_change_password = 1, email_verified = CASE WHEN ? = 1 THEN 1 ELSE email_verified END, failed_attempts = 0, locked_until = NULL, status = 'active', updated_at = ? WHERE id = ?`,
          [hashPassword(secretToHash), isTempMode ? 1 : 0, now, target.id]
        );
        await tx.execute('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [
          now,
          target.id,
        ]);
        await tx.execute(
          `INSERT INTO password_reset_tokens (id, user_id, school_id, token_hash, expires_at, requested_by, purpose, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'password_reset', ?)`,
          [`rst_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, target.id, req.auth!.schoolId, tokenHash, expiresAt, req.auth!.user.email, now]
        );
      });

      const { getPrimaryDomain } = await import('./services/domainConfigService.ts');
      const baseDomain = await getPrimaryDomain();
      const resetUrl = `${baseDomain}/reset-password?token=${encodeURIComponent(rawToken)}`;

      const emailResult = await sendTransactionalEmail({
        to: target.email,
        subject: isTempMode ? 'Your Temporary KRR Global Login Password' : 'KRR Global Password Reset & Reactivation Link',
        text: isTempMode
          ? `Hello ${target.display_name},\n\nYour school administrator issued a temporary login password for your account:\n\nEmail: ${target.email}\nTemporary Password: ${issuedTempPassword}\n\nYou will be required to set your own new password immediately after signing in at ${baseDomain}/login.`
          : `Hello ${target.display_name},\n\nAn administrator triggered a security reset for your KRR Global account. Use this single-use link (valid 24 hours) to set your new password:\n${resetUrl}\n\nAll prior sessions have been revoked.`,
      }).catch((e) => ({ delivered: false, reason: e?.message || 'email_dispatch_error' }));

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: isTempMode ? 'ADMIN_TEMP_PASSWORD_ISSUED' : 'ADMIN_PASSWORD_RESET',
        entityType: 'user',
        entityId: target.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: isTempMode
          ? `Issued temporary login password for ${target.email}; must_change_password=1 enforced and prior sessions revoked (emailDelivered=${Boolean((emailResult as any)?.delivered)}).`
          : `Issued single-use reset link for ${target.email}, revoked active sessions (emailDelivered=${Boolean((emailResult as any)?.delivered)}).`,
      });

      res.json({
        ok: true,
        mode,
        resetLinkSent: !isTempMode,
        emailDelivered: Boolean((emailResult as any)?.delivered),
        expiresAt,
        ...(isTempMode ? { temporaryPassword: issuedTempPassword } : {}),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/users/:id/send-activation', requireAuth, requirePasswordChanged, requireTenantUserManager('edit'), async (req, res, next) => {
    try {
      const target = await dbQueryOne<any>('SELECT * FROM users WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!target) return res.status(404).json({ error: 'User not found.' });
      if (isTargetSuperAdmin(target) && !req.auth!.isPlatformSuperAdmin) {
        return res.status(403).json({ error: 'Only a Platform Super Admin may send an activation link for a Super Admin account.' });
      }

      const rawToken = generateOpaqueToken(24);
      const tokenHash = hashToken(rawToken);
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      await dbExecute(
        `INSERT INTO password_reset_tokens (id, user_id, school_id, token_hash, expires_at, requested_by, purpose, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'account_activation', ?)`,
        [`act_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, target.id, req.auth!.schoolId, tokenHash, expiresAt, req.auth!.user.email, now]
      );

      const { getPrimaryDomain } = await import('./services/domainConfigService.ts');
      const baseDomain = await getPrimaryDomain();
      const activationUrl = `${baseDomain}/activate?token=${encodeURIComponent(rawToken)}`;

      const emailResult = await sendTransactionalEmail({
        to: target.email,
        subject: 'Your KRR Global Single-Use Activation Link',
        text: `Hello ${target.display_name},\n\nUse this single-use link to set or update your KRR Global account password (valid 24 hours):\n${activationUrl}`,
      }).catch((e) => ({ delivered: false, reason: e?.message || 'email_dispatch_error' }));

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'ACTIVATION_LINK_SENT',
        entityType: 'user',
        entityId: target.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Dispatched single-use activation link to ${target.email}.`,
      });

      res.json({ ok: true, activationSent: true, emailDelivered: Boolean((emailResult as any)?.delivered), expiresAt });
    } catch (err) {
      next(err);
    }
  });

  router.put('/users/:id', requireAuth, requirePasswordChanged, requireTenantUserManager('edit'), async (req, res, next) => {
    try {
      const target = await dbQueryOne<any>('SELECT * FROM users WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!target) return res.status(404).json({ error: 'User not found.' });
      if (isTargetSuperAdmin(target) && !req.auth!.isPlatformSuperAdmin) {
        return res.status(403).json({ error: 'Only a Platform Super Admin may modify a Super Admin account.' });
      }

      const { displayName, username, email, mustChangePassword, status, dutyPostCode, role } = req.body || {};
      const nextEmail = email ? String(email).trim().toLowerCase() : target.email;
      if (nextEmail !== target.email) {
        const dup = await dbQueryOne('SELECT id FROM users WHERE LOWER(email) = ? AND id != ?', [nextEmail, target.id]);
        if (dup) return res.status(409).json({ error: 'Email already used by another account.' });
      }

      const validStatuses = new Set(['active', 'suspended', 'deactivated', 'pending_verification', 'pending_approval']);
      const nextStatus = status && validStatuses.has(String(status)) ? String(status) : target.status;
      if (target.id === req.auth!.user.id && nextStatus !== 'active') {
        return res.status(400).json({ error: 'Cannot suspend or deactivate your own active account.' });
      }

      const nextDuty = dutyPostCode
        ? String(dutyPostCode).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_') || target.duty_post_code
        : target.duty_post_code;
      const nextRole = role
        ? String(role).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_') || nextDuty
        : dutyPostCode
        ? nextDuty
        : target.role;
      const requestsSuperAdmin = nextRole === 'super_admin' || nextDuty === 'super_admin';
      if (requestsSuperAdmin) {
        if (!req.auth!.isPlatformSuperAdmin) {
          return res.status(403).json({
            error: 'Only an active Platform Super Admin may assign Super Admin privileges.',
            code: 'SUPER_ADMIN_ESCALATION_BLOCKED',
          });
        }
        const allowlisted = await isPlatformSuperAdminEmail(nextEmail);
        if (!allowlisted) {
          return res.status(403).json({
            error: 'Super Admin privileges require an active allowlisted email.',
            code: 'SUPER_ADMIN_EMAIL_NOT_ALLOWLISTED',
          });
        }
      }

      if (nextDuty && nextDuty !== 'super_admin') {
        await ensureSchoolDutyPostAndRole(req.auth!.schoolId, nextDuty).catch(() => {});
      }

      const now = new Date().toISOString();
      await runInTransaction(async (tx) => {
        await tx.execute(
          `UPDATE users SET display_name = ?, username = ?, email = ?, role = ?, duty_post_code = ?, status = ?, must_change_password = ?, updated_at = ? WHERE id = ?`,
          [
            displayName ?? target.display_name,
            username ?? target.username,
            nextEmail,
            nextRole,
            nextDuty,
            nextStatus,
            mustChangePassword !== undefined ? (mustChangePassword ? 1 : 0) : target.must_change_password,
            now,
            target.id,
          ]
        );
        if (target.linked_staff_id && nextDuty !== target.duty_post_code) {
          await tx.execute('UPDATE staff SET duty_post_code = ?, updated_at = ? WHERE id = ? AND school_id = ?', [
            nextDuty,
            now,
            target.linked_staff_id,
            req.auth!.schoolId,
          ]);
        }
        if (nextStatus !== 'active') {
          await tx.execute('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [
            now,
            target.id,
          ]);
        }
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'USER_UPDATED',
        entityType: 'user',
        entityId: target.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated user account details for ${nextEmail} (dutyPost=${nextDuty}, status=${nextStatus}).`,
      });
      res.json({ user: sanitizeUserRow(await dbQueryOne('SELECT * FROM users WHERE id = ?', [target.id])) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/users/:id/revoke-sessions', requireAuth, requirePasswordChanged, requireTenantUserManager('edit'), async (req, res, next) => {
    try {
      const target = await dbQueryOne<any>('SELECT * FROM users WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!target) return res.status(404).json({ error: 'User not found.' });
      if (isTargetSuperAdmin(target) && !req.auth!.isPlatformSuperAdmin) {
        return res.status(403).json({ error: 'Only a Platform Super Admin may revoke Super Admin sessions.' });
      }
      const now = new Date().toISOString();
      await dbExecute('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [now, target.id]);
      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'USER_SESSIONS_REVOKED',
        entityType: 'user',
        entityId: target.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Revoked all active sessions for ${target.email}.`,
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/users/:id/roles', requireAuth, requirePasswordChanged, requireTenantUserManager('assign'), async (req, res, next) => {
    try {
      const { role, dutyPostCode, additionalRoles, customPermissions, deniedPermissions } = req.body || {};
      const target = await dbQueryOne<any>('SELECT * FROM users WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!target) return res.status(404).json({ error: 'User not found.' });
      if (isTargetSuperAdmin(target) && !req.auth!.isPlatformSuperAdmin) {
        return res.status(403).json({ error: 'Only a Platform Super Admin may change Super Admin roles.' });
      }

      const nextRole = role || target.role;
      const nextDuty = dutyPostCode || target.duty_post_code;
      const nextAdditional = additionalRoles ?? safeParseJsonArr(target.additional_roles_json);
      const requestsSuperAdmin =
        nextRole === 'super_admin' || nextDuty === 'super_admin' || (Array.isArray(nextAdditional) && nextAdditional.includes('super_admin'));

      if (requestsSuperAdmin) {
        if (!req.auth!.isPlatformSuperAdmin) {
          return res.status(403).json({
            error: 'Only an active Platform Super Admin may assign Super Admin privileges.',
            code: 'SUPER_ADMIN_ESCALATION_BLOCKED',
          });
        }
        const allowlisted = await isPlatformSuperAdminEmail(target.email);
        if (!allowlisted) {
          return res.status(403).json({
            error: 'Cannot assign super_admin role to an email not active in Platform Super Admins allowlist.',
            code: 'SUPER_ADMIN_EMAIL_NOT_ALLOWLISTED',
          });
        }
      }

      if (nextDuty && nextDuty !== 'super_admin') {
        await ensureSchoolDutyPostAndRole(req.auth!.schoolId, nextDuty).catch(() => {});
      }

      const now = new Date().toISOString();
      await dbExecute(
        `UPDATE users SET role = ?, duty_post_code = ?, additional_roles_json = ?, custom_permissions_json = ?, denied_permissions_json = ?, updated_at = ? WHERE id = ?`,
        [
          nextRole,
          nextDuty,
          JSON.stringify(nextAdditional),
          JSON.stringify(customPermissions ?? safeParseJsonArr(target.custom_permissions_json)),
          JSON.stringify(deniedPermissions ?? safeParseJsonArr(target.denied_permissions_json)),
          now,
          target.id,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'USER_ROLES_UPDATED',
        entityType: 'user',
        entityId: target.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated duty post/roles for ${target.email} -> ${nextDuty}`,
      }).catch(() => {});

      res.json({ user: sanitizeUserRow(await dbQueryOne('SELECT * FROM users WHERE id = ?', [target.id])) });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // RBAC: ROLES, DUTY POSTS & GRANULAR PERMISSIONS
  // ============================================================================
  router.get('/rbac/roles', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      const roles = await dbQueryAll<any>(
        'SELECT * FROM roles WHERE school_id = ? ORDER BY hierarchy_level DESC, name ASC',
        [req.auth!.schoolId]
      );
      const perms = await dbQueryAll<any>('SELECT * FROM role_permissions WHERE school_id = ?', [req.auth!.schoolId]);
      const enriched = roles.map((r) => ({
        ...r,
        permissions: perms
          .filter((p) => p.role_id === r.id)
          .reduce((acc, p) => {
            acc[p.module_key] = safeParseJsonArr(p.actions_json);
            return acc;
          }, {} as Record<string, string[]>),
      }));
      res.json({ roles: enriched, availableActions: ALL_RBAC_ACTIONS });
    } catch (err) {
      next(err);
    }
  });

  router.post('/rbac/roles', requireAuth, requirePasswordChanged, requirePerm('permissions', 'create'), async (req, res, next) => {
    try {
      const { code, name, description, dutyPostCode, hierarchyLevel, cloneFromRoleId } = req.body || {};
      if (!code || !name) return res.status(400).json({ error: 'Role code and name are required.' });

      const cleanCode = String(code).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
      const now = new Date().toISOString();
      const id = `role_${req.auth!.schoolId}_${cleanCode}_${Date.now().toString(36)}`;

      await runInTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO roles (id, school_id, code, name, description, duty_post_code, hierarchy_level, is_system, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'active', ?, ?)`,
          [
            id,
            req.auth!.schoolId,
            cleanCode,
            name,
            description || '',
            dutyPostCode || cleanCode,
            Number(hierarchyLevel) || 50,
            now,
            now,
          ]
        );

        if (cloneFromRoleId) {
          const srcPerms = await tx.queryAll<any>(
            'SELECT module_key, actions_json FROM role_permissions WHERE role_id = ? AND school_id = ?',
            [cloneFromRoleId, req.auth!.schoolId]
          );
          for (const p of srcPerms) {
            await tx.execute(
              `INSERT INTO role_permissions (id, school_id, role_id, module_key, actions_json) VALUES (?, ?, ?, ?, ?)`,
              [`rp_${id}_${p.module_key}`, req.auth!.schoolId, id, p.module_key, p.actions_json]
            );
          }
        }
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'ROLE_CREATED',
        entityType: 'role',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created RBAC role '${name}' (${cleanCode}).`,
      });

      res.status(201).json({ id, code: cleanCode, name });
    } catch (err) {
      next(err);
    }
  });

  router.put('/rbac/roles/:id/permissions', requireAuth, requirePasswordChanged, requirePerm('permissions', 'configure'), async (req, res, next) => {
    try {
      const { permissions } = req.body || {};
      if (!permissions || typeof permissions !== 'object') {
        return res.status(400).json({ error: 'Permissions object is required.' });
      }
      const roleRow = await dbQueryOne<any>('SELECT * FROM roles WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!roleRow) return res.status(404).json({ error: 'Role not found.' });

      await runInTransaction(async (tx) => {
        await tx.execute('DELETE FROM role_permissions WHERE role_id = ? AND school_id = ?', [
          roleRow.id,
          req.auth!.schoolId,
        ]);
        for (const [modKey, actions] of Object.entries(permissions)) {
          if (Array.isArray(actions) && actions.length > 0) {
            await tx.execute(
              `INSERT INTO role_permissions (id, school_id, role_id, module_key, actions_json) VALUES (?, ?, ?, ?, ?)`,
              [`rp_${roleRow.id}_${modKey}`, req.auth!.schoolId, roleRow.id, modKey, JSON.stringify(actions)]
            );
          }
        }
      });

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'ROLE_PERMISSIONS_UPDATED',
        entityType: 'role',
        entityId: roleRow.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated granular permissions matrix for role '${roleRow.name}'.`,
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/rbac/duty-posts', requireAuth, requirePasswordChanged, async (req, res, next) => {
    try {
      await ensureAllFunctionalDutyPostsForSchool(req.auth!.schoolId).catch(() => {});
      const posts = await dbQueryAll(
        'SELECT * FROM duty_posts WHERE school_id = ? ORDER BY sort_order ASC, is_system DESC, name ASC',
        [req.auth!.schoolId]
      );
      res.json({ dutyPosts: posts });
    } catch (err) {
      next(err);
    }
  });

  router.post('/rbac/duty-posts', requireAuth, requirePasswordChanged, requirePerm('permissions', 'create'), async (req, res, next) => {
    try {
      const { code, name, description, departmentScope, targetPortal, fallbackPortal, routeSlug, isPortalEnabled, allowDirectLogin, brandingOverride, sortOrder } = req.body || {};
      if (!code || !name || !targetPortal) {
        return res.status(400).json({ error: 'Code, name, and targetPortal are required.' });
      }
      const cleanCode = String(code).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
      const cleanSlug = routeSlug
        ? `/${String(routeSlug).trim().toLowerCase().replace(/^\/+/, '').replace(/[^a-z0-9-]/g, '-')}`
        : `/${cleanCode.replace(/_/g, '-')}`;
      const now = new Date().toISOString();
      const id = `dp_${req.auth!.schoolId}_${cleanCode}`;
      await dbExecute(
        `INSERT INTO duty_posts (id, school_id, code, name, description, department_scope, target_portal, fallback_portal, route_slug, is_portal_enabled, allow_direct_login, branding_override_json, sort_order, is_system, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active', ?, ?)`,
        [
          id,
          req.auth!.schoolId,
          cleanCode,
          name,
          description || '',
          departmentScope || 'all',
          targetPortal,
          fallbackPortal || 'portal_admin',
          cleanSlug,
          isPortalEnabled === false ? 0 : 1,
          allowDirectLogin === false ? 0 : 1,
          JSON.stringify(brandingOverride || {}),
          Number(sortOrder ?? 20),
          now,
          now,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'PORTAL_CREATED',
        entityType: 'duty_post',
        entityId: id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Created custom duty-post portal '${name}' (${cleanCode}) at route '${cleanSlug}'.`,
      });

      res.status(201).json(await dbQueryOne('SELECT * FROM duty_posts WHERE id = ?', [id]));
    } catch (err) {
      next(err);
    }
  });

  router.put('/rbac/duty-posts/:id', requireAuth, requirePasswordChanged, requirePerm('permissions', 'configure'), async (req, res, next) => {
    try {
      const { name, description, departmentScope, targetPortal, fallbackPortal, status, routeSlug, isPortalEnabled, allowDirectLogin, brandingOverride, sortOrder } = req.body || {};
      const existing = await dbQueryOne<any>('SELECT * FROM duty_posts WHERE id = ? AND school_id = ?', [
        req.params.id,
        req.auth!.schoolId,
      ]);
      if (!existing) return res.status(404).json({ error: 'Duty post not found.' });
      const cleanSlug =
        routeSlug !== undefined
          ? `/${String(routeSlug).trim().toLowerCase().replace(/^\/+/, '').replace(/[^a-z0-9-]/g, '-')}`
          : existing.route_slug;

      await dbExecute(
        `UPDATE duty_posts SET name = ?, description = ?, department_scope = ?, target_portal = ?, fallback_portal = ?, status = ?, route_slug = ?, is_portal_enabled = ?, allow_direct_login = ?, branding_override_json = ?, sort_order = ?, updated_at = ? WHERE id = ?`,
        [
          name ?? existing.name,
          description ?? existing.description,
          departmentScope ?? existing.department_scope,
          targetPortal ?? existing.target_portal,
          fallbackPortal ?? existing.fallback_portal,
          status ?? existing.status,
          cleanSlug,
          isPortalEnabled !== undefined ? (isPortalEnabled ? 1 : 0) : existing.is_portal_enabled,
          allowDirectLogin !== undefined ? (allowDirectLogin ? 1 : 0) : existing.allow_direct_login,
          brandingOverride !== undefined ? JSON.stringify(brandingOverride) : existing.branding_override_json,
          sortOrder !== undefined ? Number(sortOrder) : existing.sort_order,
          new Date().toISOString(),
          existing.id,
        ]
      );

      await writeAuditLog({
        schoolId: req.auth!.schoolId,
        action: 'PORTAL_UPDATED',
        entityType: 'duty_post',
        entityId: existing.id,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated portal configuration '${name ?? existing.name}' (route=${cleanSlug}, enabled=${isPortalEnabled ?? existing.is_portal_enabled}).`,
      });

      res.json(await dbQueryOne('SELECT * FROM duty_posts WHERE id = ?', [existing.id]));
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // SCHOOL MODULE & CONFIGURATION PERSISTENCE (REAL NEON POSTGRESQL)
  // ============================================================================
  const resolveConfigSchoolId = (req: Request, rawSchoolId?: unknown): string => {
    const requested = typeof rawSchoolId === 'string' && rawSchoolId.trim() ? rawSchoolId.trim() : '';
    if (requested && (req.auth!.isPlatformSuperAdmin || req.auth!.user.role === 'super_admin' || requested === req.auth!.schoolId)) {
      return requested;
    }
    return req.auth!.schoolId;
  };

  router.get('/config/current', requireAuth, async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const targetSchoolId = resolveConfigSchoolId(req, req.query.schoolId);
      const [row, schoolRow] = await Promise.all([
        dbQueryOne<any>('SELECT * FROM school_configs WHERE school_id = ?', [targetSchoolId]),
        dbQueryOne<any>('SELECT * FROM schools WHERE id = ?', [targetSchoolId]),
      ]);
      if (!row && !schoolRow) return res.status(404).json({ error: 'Configuration not found.' });
      const completeConfig = row?.complete_config_json ? safeParseJsonObj(row.complete_config_json) : null;
      const draftConfig = row?.draft_config_json ? safeParseJsonObj(row.draft_config_json) : null;
      const versionHistory = row?.version_history_json
        ? (() => {
            try {
              const arr = JSON.parse(row.version_history_json);
              return Array.isArray(arr) ? arr : [];
            } catch {
              return [];
            }
          })()
        : [];
      res.json({
        schoolId: targetSchoolId,
        school: schoolRow ? { ...schoolRow, payload: safeParseJsonObj(schoolRow.payload_json) } : null,
        version: Number(row?.version || 1),
        modules: row?.modules_json ? safeParseJsonObj(row.modules_json) : {},
        completeConfig: completeConfig && Object.keys(completeConfig).length > 0 ? completeConfig : null,
        draftConfig: draftConfig && Object.keys(draftConfig).length > 0 ? draftConfig : null,
        versionHistory,
        updatedAt: row?.updated_at || schoolRow?.updated_at || new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  const stripConfigSecrets = (obj: any): any => {
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(stripConfigSecrets);
    const out: Record<string, any> = {};
    const sensitiveKey = /(password|secret|private.?key|api.?key|access.?token|service.?role|webhook.?secret)/i;
    for (const [k, v] of Object.entries(obj)) {
      if (sensitiveKey.test(k) && typeof v === 'string' && v.trim() && v !== '********') {
        out[k] = '********';
      } else {
        out[k] = stripConfigSecrets(v);
      }
    }
    return out;
  };

  router.put('/config/draft', requireAuth, requirePasswordChanged, requirePerm('settings', 'configure'), async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const { draftConfig, schoolId, expectedVersion } = req.body || {};
      if (!draftConfig || typeof draftConfig !== 'object') {
        return res.status(400).json({ error: 'draftConfig payload is required.' });
      }
      const targetSchoolId = resolveConfigSchoolId(req, schoolId);
      const now = new Date().toISOString();
      const sanitizedDraft = stripConfigSecrets(draftConfig);
      const existing = await dbQueryOne<any>('SELECT * FROM school_configs WHERE school_id = ?', [targetSchoolId]);
      if (existing && expectedVersion !== undefined && Number(expectedVersion) !== Number(existing.version || 1)) {
        return res.status(409).json({
          error: `Configuration changed on the server (expected v${expectedVersion}, current v${existing.version}). Reload before saving.`,
          code: 'CONFIG_VERSION_CONFLICT',
          currentVersion: Number(existing.version || 1),
        });
      }
      if (!existing) {
        await dbExecute(
          `INSERT INTO school_configs (school_id, version, modules_json, complete_config_json, draft_config_json, version_history_json, updated_at)
           VALUES (?, 1, '{}', '{}', ?, '[]', ?)`,
          [targetSchoolId, JSON.stringify(sanitizedDraft), now]
        );
      } else {
        await dbExecute(
          'UPDATE school_configs SET draft_config_json = ?, updated_at = ? WHERE school_id = ?',
          [JSON.stringify(sanitizedDraft), now, targetSchoolId]
        );
      }
      res.json({ ok: true, schoolId: targetSchoolId, updatedAt: now, version: Number(existing?.version || 1) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/config/export', requireAuth, requirePasswordChanged, requirePerm('settings', 'view'), async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const targetSchoolId = resolveConfigSchoolId(req, req.query.schoolId);
      const row = await dbQueryOne<any>('SELECT * FROM school_configs WHERE school_id = ?', [targetSchoolId]);
      const completeConfig = row?.complete_config_json ? stripConfigSecrets(safeParseJsonObj(row.complete_config_json)) : {};
      const draftConfig = row?.draft_config_json ? stripConfigSecrets(safeParseJsonObj(row.draft_config_json)) : {};
      res.json({
        exportedAt: new Date().toISOString(),
        schoolId: targetSchoolId,
        version: Number(row?.version || 1),
        completeConfig,
        draftConfig,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/config/import', requireAuth, requirePasswordChanged, requirePerm('settings', 'configure'), async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const { schoolId, config: imported } = req.body || {};
      if (!imported || typeof imported !== 'object') {
        return res.status(400).json({ error: 'Valid JSON configuration object required.' });
      }
      const targetSchoolId = resolveConfigSchoolId(req, schoolId);
      const sanitized = stripConfigSecrets(imported);
      sanitized.schoolId = targetSchoolId;
      sanitized.status = 'draft';
      const now = new Date().toISOString();
      const existing = await dbQueryOne<any>('SELECT * FROM school_configs WHERE school_id = ?', [targetSchoolId]);
      if (!existing) {
        await dbExecute(
          `INSERT INTO school_configs (school_id, version, modules_json, complete_config_json, draft_config_json, version_history_json, updated_at)
           VALUES (?, 1, '{}', '{}', ?, '[]', ?)`,
          [targetSchoolId, JSON.stringify(sanitized), now]
        );
      } else {
        await dbExecute('UPDATE school_configs SET draft_config_json = ?, updated_at = ? WHERE school_id = ?', [
          JSON.stringify(sanitized),
          now,
          targetSchoolId,
        ]);
      }
      await writeAuditLog({
        schoolId: targetSchoolId,
        action: 'SCHOOL_CONFIG_IMPORTED',
        entityType: 'school_config',
        entityId: targetSchoolId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName || req.auth!.user.email,
        actorRole: req.auth!.user.role,
        details: 'Imported configuration JSON into working draft.',
      }).catch(() => {});
      res.json({ ok: true, schoolId: targetSchoolId, updatedAt: now });
    } catch (err) {
      next(err);
    }
  });

  router.post('/config/publish', requireAuth, requirePasswordChanged, requirePerm('settings', 'configure'), async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const { config: incomingConfig, changeSummary, schoolId, expectedVersion } = req.body || {};
      if (!incomingConfig || typeof incomingConfig !== 'object') {
        return res.status(400).json({ error: 'Configuration payload is required.' });
      }
      const targetSchoolId = resolveConfigSchoolId(req, schoolId);
      const now = new Date().toISOString();
      const existing = await dbQueryOne<any>('SELECT * FROM school_configs WHERE school_id = ?', [targetSchoolId]);
      if (existing && expectedVersion !== undefined && Number(expectedVersion) !== Number(existing.version || 1)) {
        return res.status(409).json({
          error: `Configuration version conflict (expected v${expectedVersion}, current v${existing.version}). Reload and retry.`,
          code: 'CONFIG_VERSION_CONFLICT',
          currentVersion: Number(existing.version || 1),
        });
      }
      const sanitizedIncoming = stripConfigSecrets(incomingConfig);
      if (sanitizedIncoming.profile?.name && String(sanitizedIncoming.profile.name).trim().length < 2) {
        return res.status(400).json({ error: 'School name must be at least 2 characters long.' });
      }
      if (sanitizedIncoming.branding?.primaryColor && !/^#[0-9A-Fa-f]{6}$/.test(String(sanitizedIncoming.branding.primaryColor))) {
        return res.status(400).json({ error: 'Primary color must be a valid 6-digit hex code.' });
      }
      if (sanitizedIncoming.fees?.currency && String(sanitizedIncoming.fees.currency).trim().length !== 3) {
        return res.status(400).json({ error: 'Currency must be a valid 3-letter ISO code.' });
      }
      const nextVersion = Number(existing?.version || 1) + 1;
      const actorName = req.auth!.user.displayName || req.auth!.user.email;
      const summaryText = String(changeSummary || `Published configuration version ${nextVersion}`).trim();

      const publishedPayload: any = {
        ...sanitizedIncoming,
        schoolId: targetSchoolId,
        version: nextVersion,
        status: 'published',
        publishedAt: now,
        updatedAt: now,
        publishedBy: actorName,
        changeSummary: summaryText,
      };

      let history: any[] = [];
      try {
        const parsed = existing?.version_history_json ? JSON.parse(existing.version_history_json) : [];
        if (Array.isArray(parsed)) history = parsed;
      } catch {
        history = [];
      }
      history.unshift({
        id: `snap_${targetSchoolId}_v${nextVersion}`,
        schoolId: targetSchoolId,
        version: nextVersion,
        publishedAt: now,
        publishedBy: actorName,
        changeSummary: summaryText,
        config: publishedPayload,
      });
      // Keep latest 25 immutable snapshots inside Neon PostgreSQL
      const trimmedHistory = history.slice(0, 25);
      const modulesObj =
        publishedPayload?.modules?.enabledModules && typeof publishedPayload.modules.enabledModules === 'object'
          ? publishedPayload.modules.enabledModules
          : existing?.modules_json
          ? safeParseJsonObj(existing.modules_json)
          : {};

      if (!existing) {
        await dbExecute(
          `INSERT INTO school_configs (school_id, version, modules_json, complete_config_json, draft_config_json, version_history_json, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            targetSchoolId,
            nextVersion,
            JSON.stringify(modulesObj),
            JSON.stringify(publishedPayload),
            JSON.stringify(publishedPayload),
            JSON.stringify(trimmedHistory),
            now,
          ]
        );
      } else {
        await dbExecute(
          `UPDATE school_configs
           SET version = ?, modules_json = ?, complete_config_json = ?, draft_config_json = ?, version_history_json = ?, updated_at = ?
           WHERE school_id = ?`,
          [
            nextVersion,
            JSON.stringify(modulesObj),
            JSON.stringify(publishedPayload),
            JSON.stringify(publishedPayload),
            JSON.stringify(trimmedHistory),
            now,
            targetSchoolId,
          ]
        );
      }

      // Sync core school profile & theme fields onto schools table so refreshes always reflect live branding
      const schoolRow = await dbQueryOne<any>('SELECT * FROM schools WHERE id = ?', [targetSchoolId]);
      if (schoolRow) {
        const currentPayload = safeParseJsonObj(schoolRow.payload_json);
        const prof = publishedPayload.profile || {};
        const brand = publishedPayload.branding || {};
        const nextSchoolPayload = {
          ...currentPayload,
          ...(prof.name ? { name: prof.name } : {}),
          ...(prof.shortName ? { shortName: prof.shortName } : {}),
          ...(prof.motto !== undefined ? { motto: prof.motto } : {}),
          ...(prof.email !== undefined ? { email: prof.email } : {}),
          ...(prof.phone !== undefined ? { phone: prof.phone } : {}),
          ...(prof.website !== undefined ? { website: prof.website } : {}),
          ...(prof.address ? { address: prof.address } : {}),
          ...(brand.logoUrl ? { logoUrl: brand.logoUrl } : {}),
          ...(brand.faviconUrl ? { faviconUrl: brand.faviconUrl } : {}),
          ...(brand.schoolSealUrl ? { schoolSealUrl: brand.schoolSealUrl } : {}),
          theme: {
            ...(currentPayload.theme || {}),
            ...(brand.primaryColor ? { primaryColor: brand.primaryColor } : {}),
            ...(brand.secondaryColor ? { secondaryColor: brand.secondaryColor } : {}),
            ...(brand.accentColor ? { accentColor: brand.accentColor } : {}),
            ...(brand.backgroundColor ? { backgroundColor: brand.backgroundColor } : {}),
            ...(brand.surfaceColor ? { surfaceColor: brand.surfaceColor } : {}),
            ...(brand.textColor ? { textColor: brand.textColor } : {}),
            ...(brand.fontBody ? { fontFamily: brand.fontBody } : {}),
            ...(brand.borderRadius ? { borderRadius: brand.borderRadius } : {}),
          },
          ...(brand.loginScreen ? { loginScreen: { ...(currentPayload.loginScreen || {}), ...brand.loginScreen } } : publishedPayload.theme ? { loginScreen: { ...(currentPayload.loginScreen || {}), ...publishedPayload.theme } } : {}),
        };
        await dbExecute(
          `UPDATE schools
           SET name = ?, short_name = ?, motto = ?, email = ?, phone = ?, website = ?, payload_json = ?, updated_at = ?
           WHERE id = ?`,
          [
            prof.name || schoolRow.name,
            prof.shortName || schoolRow.short_name,
            prof.motto ?? schoolRow.motto,
            prof.email ?? schoolRow.email,
            prof.phone ?? schoolRow.phone,
            prof.website ?? schoolRow.website,
            JSON.stringify(nextSchoolPayload),
            now,
            targetSchoolId,
          ]
        );
      }

      await writeAuditLog({
        schoolId: targetSchoolId,
        action: 'SCHOOL_CONFIG_PUBLISHED',
        entityType: 'school_config',
        entityId: targetSchoolId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName,
        actorRole: req.auth!.user.role,
        details: `Published school configuration v${nextVersion}: ${summaryText}`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.json({
        ok: true,
        schoolId: targetSchoolId,
        version: nextVersion,
        publishedConfig: publishedPayload,
        versionHistory: trimmedHistory,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/config/revert', requireAuth, requirePasswordChanged, requirePerm('settings', 'configure'), async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const targetSchoolId = resolveConfigSchoolId(req, req.body?.schoolId);
      const existing = await dbQueryOne<any>('SELECT * FROM school_configs WHERE school_id = ?', [targetSchoolId]);
      if (!existing) return res.status(404).json({ error: 'Configuration not found.' });
      const now = new Date().toISOString();
      await dbExecute(
        'UPDATE school_configs SET draft_config_json = complete_config_json, updated_at = ? WHERE school_id = ?',
        [now, targetSchoolId]
      );
      res.json({
        ok: true,
        publishedConfig: safeParseJsonObj(existing.complete_config_json),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/config/rollback', requireAuth, requirePasswordChanged, requirePerm('settings', 'configure'), async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const targetSchoolId = resolveConfigSchoolId(req, req.body?.schoolId);
      const versionNumber = Number(req.body?.versionNumber);
      if (!Number.isFinite(versionNumber)) return res.status(400).json({ error: 'Valid versionNumber is required.' });
      const existing = await dbQueryOne<any>('SELECT * FROM school_configs WHERE school_id = ?', [targetSchoolId]);
      if (!existing) return res.status(404).json({ error: 'Configuration not found.' });
      let history: any[] = [];
      try {
        history = JSON.parse(existing.version_history_json || '[]');
      } catch {
        history = [];
      }
      const targetSnapshot = history.find((s) => Number(s?.version) === versionNumber);
      if (!targetSnapshot || !targetSnapshot.config) {
        return res.status(404).json({ error: `Configuration version ${versionNumber} not found in database history.` });
      }
      const nextVersion = Number(existing.version || 1) + 1;
      const now = new Date().toISOString();
      const actorName = req.auth!.user.displayName || req.auth!.user.email;
      const rolledBack = {
        ...targetSnapshot.config,
        schoolId: targetSchoolId,
        version: nextVersion,
        status: 'published',
        publishedAt: now,
        updatedAt: now,
        publishedBy: actorName,
        changeSummary: `Rolled back to settings from v${versionNumber}`,
      };
      history.unshift({
        id: `snap_${targetSchoolId}_v${nextVersion}`,
        schoolId: targetSchoolId,
        version: nextVersion,
        publishedAt: now,
        publishedBy: actorName,
        changeSummary: rolledBack.changeSummary,
        config: rolledBack,
      });
      const trimmedHistory = history.slice(0, 25);
      const modulesObj =
        rolledBack?.modules?.enabledModules && typeof rolledBack.modules.enabledModules === 'object'
          ? rolledBack.modules.enabledModules
          : safeParseJsonObj(existing.modules_json);
      await dbExecute(
        `UPDATE school_configs
         SET version = ?, modules_json = ?, complete_config_json = ?, draft_config_json = ?, version_history_json = ?, updated_at = ?
         WHERE school_id = ?`,
        [nextVersion, JSON.stringify(modulesObj), JSON.stringify(rolledBack), JSON.stringify(rolledBack), JSON.stringify(trimmedHistory), now, targetSchoolId]
      );
      res.json({ ok: true, version: nextVersion, publishedConfig: rolledBack, versionHistory: trimmedHistory });
    } catch (err) {
      next(err);
    }
  });

  router.put('/config/modules', requireAuth, requirePasswordChanged, requirePerm('settings', 'configure'), async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const { modules, schoolId } = req.body || {};
      if (!modules || typeof modules !== 'object') {
        return res.status(400).json({ error: 'Modules map required.' });
      }
      const targetSchoolId = resolveConfigSchoolId(req, schoolId);
      const row = await dbQueryOne<any>('SELECT * FROM school_configs WHERE school_id = ?', [targetSchoolId]);
      if (!row) return res.status(404).json({ error: 'Config not found.' });

      const complete = safeParseJsonObj(row.complete_config_json);
      complete.modules = { ...(complete.modules || {}), enabledModules: modules };
      const draft = row.draft_config_json ? safeParseJsonObj(row.draft_config_json) : complete;
      draft.modules = { ...(draft.modules || {}), enabledModules: modules };
      const nextVersion = (row.version || 1) + 1;
      const now = new Date().toISOString();

      await dbExecute(
        'UPDATE school_configs SET version = ?, modules_json = ?, complete_config_json = ?, draft_config_json = ?, updated_at = ? WHERE school_id = ?',
        [nextVersion, JSON.stringify(modules), JSON.stringify(complete), JSON.stringify(draft), now, targetSchoolId]
      );

      await writeAuditLog({
        schoolId: targetSchoolId,
        action: 'MODULE_CONFIG_UPDATED',
        entityType: 'school_config',
        entityId: targetSchoolId,
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        actorName: req.auth!.user.displayName,
        actorRole: req.auth!.user.role,
        details: `Updated dynamic module entitlement configuration (v${nextVersion}).`,
      }).catch((e: any) => console.warn('[AUDIT WARN]', e?.message || e));

      res.json({ ok: true, version: nextVersion, modules });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
