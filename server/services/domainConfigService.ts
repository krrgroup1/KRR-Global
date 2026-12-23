import { dbExecute, dbQueryOne } from '../db.ts';

export interface LiveDomainConfig {
  publicDomain: string;
  apiBaseUrl: string;
  vercelDomains: string;
  netlifyDomains: string;
  githubPagesDomains: string;
  customDomains: string;
  corsOrigins: string;
  allowVercelPreviews: boolean;
  allowNetlifyPreviews: boolean;
  allowGithubPages: boolean;
  maintenanceMode: boolean;
  maintenanceBanner: string;
  rateLimitPerMinute: number;
}

export interface ResolvedDomainSnapshot extends LiveDomainConfig {
  primaryDomain: string;
  effectiveApiBaseUrl: string;
  supportEmail: string;
  allowedOrigins: string[];
  updatedAt: string;
}

const DEFAULT_PRIMARY_DOMAIN = 'https://krrglobal.online';
const CACHE_TTL_MS = 10_000;

let cachedSnapshot: { data: ResolvedDomainSnapshot; expiresAt: number } | null = null;

export function invalidateDomainConfigCache(): void {
  cachedSnapshot = null;
}

export function normalizeOriginUrl(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function normalizeDomainOrPath(raw: string, fallback = ''): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('/')) {
    return trimmed.replace(/\/+$/, '') || '/';
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback;
    const pathPart = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin.toLowerCase()}${pathPart}`;
  } catch {
    return fallback;
  }
}

export function parseDomainList(input?: string | string[] | null): string[] {
  if (!input) return [];
  const rawItems = Array.isArray(input) ? input : String(input).split(/[\n,;]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawItems) {
    const norm = normalizeOriginUrl(item);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

export async function getResolvedDomainConfig(forceFresh = false): Promise<ResolvedDomainSnapshot> {
  const now = Date.now();
  if (!forceFresh && cachedSnapshot && cachedSnapshot.expiresAt > now) {
    return cachedSnapshot.data;
  }

  const [siteRow, apiSettingRow] = await Promise.all([
    dbQueryOne<{ domain: string; support_email: string; updated_at: string }>(
      `SELECT domain, support_email, updated_at FROM public_site_config WHERE id = 'default'`
    ).catch(() => null),
    dbQueryOne<{ value_json: string; updated_at: string }>(
      `SELECT value_json, updated_at FROM infrastructure_settings WHERE key = 'api'`
    ).catch(() => null),
  ]);

  let parsedApi: Record<string, any> = {};
  try {
    parsedApi = apiSettingRow?.value_json ? JSON.parse(apiSettingRow.value_json) : {};
  } catch {
    parsedApi = {};
  }

  const envAppUrl = normalizeOriginUrl(process.env.APP_URL || '') || '';
  const primaryDomain =
    normalizeOriginUrl(parsedApi.publicDomain || '') ||
    normalizeOriginUrl(siteRow?.domain || '') ||
    envAppUrl ||
    DEFAULT_PRIMARY_DOMAIN;

  const apiBaseUrl = normalizeDomainOrPath(parsedApi.apiBaseUrl || parsedApi.apiBasePath || '/api', '/api');
  const effectiveApiBaseUrl = /^https?:\/\//i.test(apiBaseUrl)
    ? apiBaseUrl
    : `${primaryDomain}${apiBaseUrl.startsWith('/') ? apiBaseUrl : `/${apiBaseUrl}`}`;

  const vercelDomains = String(parsedApi.vercelDomains ?? '').trim();
  const netlifyDomains = String(parsedApi.netlifyDomains ?? '').trim();
  const githubPagesDomains = String(parsedApi.githubPagesDomains ?? '').trim();
  const customDomains = String(parsedApi.customDomains ?? '').trim();
  const corsOrigins = String(parsedApi.corsOrigins ?? '').trim();

  const allowVercelPreviews =
    parsedApi.allowVercelPreviews !== undefined ? Boolean(parsedApi.allowVercelPreviews) : true;
  const allowNetlifyPreviews =
    parsedApi.allowNetlifyPreviews !== undefined ? Boolean(parsedApi.allowNetlifyPreviews) : true;
  const allowGithubPages =
    parsedApi.allowGithubPages !== undefined ? Boolean(parsedApi.allowGithubPages) : true;

  const envCorsList = parseDomainList(process.env.CORS_ORIGINS || '');
  const allowedSet = new Set<string>([
    primaryDomain,
    ...parseDomainList(primaryDomain.startsWith('https://www.') ? primaryDomain.replace('https://www.', 'https://') : primaryDomain.replace('https://', 'https://www.')),
    ...parseDomainList(vercelDomains),
    ...parseDomainList(netlifyDomains),
    ...parseDomainList(githubPagesDomains),
    ...parseDomainList(customDomains),
    ...parseDomainList(corsOrigins),
    ...envCorsList,
  ]);
  if (envAppUrl) allowedSet.add(envAppUrl);

  const data: ResolvedDomainSnapshot = {
    publicDomain: primaryDomain,
    primaryDomain,
    apiBaseUrl,
    effectiveApiBaseUrl,
    vercelDomains,
    netlifyDomains,
    githubPagesDomains,
    customDomains,
    corsOrigins,
    allowVercelPreviews,
    allowNetlifyPreviews,
    allowGithubPages,
    maintenanceMode: Boolean(parsedApi.maintenanceMode),
    maintenanceBanner: String(parsedApi.maintenanceBanner || parsedApi.systemBanner || '').trim(),
    rateLimitPerMinute: Number(parsedApi.rateLimitPerMinute || 60),
    supportEmail: String(siteRow?.support_email || '').trim(),
    allowedOrigins: Array.from(allowedSet),
    updatedAt: apiSettingRow?.updated_at || siteRow?.updated_at || new Date().toISOString(),
  };

  cachedSnapshot = { data, expiresAt: now + CACHE_TTL_MS };
  return data;
}

export async function getPrimaryDomain(): Promise<string> {
  const cfg = await getResolvedDomainConfig();
  return cfg.primaryDomain;
}

export function isOriginAllowedByConfig(origin: string | undefined, cfg: ResolvedDomainSnapshot): boolean {
  if (!origin) return false;
  const normalized = normalizeOriginUrl(origin);
  if (!normalized) return false;

  if (cfg.allowedOrigins.includes(normalized)) return true;
  if (normalized.startsWith('http://localhost:') || normalized.startsWith('http://127.0.0.1:')) return true;
  if (cfg.allowVercelPreviews && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(normalized)) return true;
  if (cfg.allowNetlifyPreviews && /^https:\/\/[a-z0-9-]+\.netlify\.app$/i.test(normalized)) return true;
  if (cfg.allowGithubPages && /^https:\/\/[a-z0-9-]+\.github\.io$/i.test(normalized)) return true;

  return false;
}

export async function syncPrimaryDomainAcrossSettings(
  nextPrimaryDomain: string,
  updatedBy: string
): Promise<string | null> {
  const normalized = normalizeOriginUrl(nextPrimaryDomain);
  if (!normalized) return null;
  const now = new Date().toISOString();

  await dbExecute(`UPDATE public_site_config SET domain = ?, updated_at = ? WHERE id = 'default'`, [
    normalized,
    now,
  ]).catch(() => {});

  const apiRow = await dbQueryOne<{ value_json: string }>(
    `SELECT value_json FROM infrastructure_settings WHERE key = 'api'`
  ).catch(() => null);
  let apiObj: Record<string, any> = {};
  try {
    apiObj = apiRow?.value_json ? JSON.parse(apiRow.value_json) : {};
  } catch {
    apiObj = {};
  }
  const previousDomain = normalizeOriginUrl(apiObj.publicDomain || '') || '';
  apiObj.publicDomain = normalized;
  const currentApiBase = String(apiObj.apiBaseUrl || '').trim();
  if (
    !currentApiBase ||
    currentApiBase === '/api' ||
    (previousDomain && currentApiBase.toLowerCase().startsWith(previousDomain.toLowerCase()))
  ) {
    apiObj.apiBaseUrl = `${normalized}/api`;
    apiObj.apiBasePath = `${normalized}/api`;
  }

  await dbExecute(
    `INSERT INTO infrastructure_settings (key, value_json, updated_by, updated_at)
     VALUES ('api', ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    [JSON.stringify(apiObj), updatedBy, now]
  ).catch(() => {});

  invalidateDomainConfigCache();
  return normalized;
}
