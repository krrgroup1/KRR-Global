// In-memory session token container (NEVER stored in localStorage or sessionStorage)
let memoryAuthToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;
let onSubscriptionBlockedHandler: ((payload: any) => void) | null = null;

export function setApiAuthToken(token: string | null) {
  memoryAuthToken = token;
}

export function getApiAuthToken(): string | null {
  return memoryAuthToken;
}

export function registerUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorizedHandler = fn;
}

export function registerSubscriptionBlockedHandler(fn: ((payload: any) => void) | null) {
  onSubscriptionBlockedHandler = fn;
}

export class ApiError extends Error {
  public status: number;
  public code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function normalizeApiBaseUrl(raw?: string | null, fallback = '/api'): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('/')) {
    return trimmed.replace(/\/+$/, '') || '/api';
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback;
    const pathPart = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin.toLowerCase()}${pathPart && pathPart !== '/' ? pathPart : '/api'}`;
  } catch {
    return fallback;
  }
}

export function normalizeDomainOrigin(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.origin.toLowerCase();
  } catch {
    return '';
  }
}

const DEFAULT_API_BASE = normalizeApiBaseUrl((import.meta as any).env?.VITE_API_BASE_URL || '/api', '/api');

let configuredPrimaryDomain = '';
let configuredApiBaseUrl = '';
let runtimeApiBase = DEFAULT_API_BASE;
let domainBootstrapped = false;

function isLocalOrPreviewHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app')
  );
}

export function setConfiguredSiteDomain(domain?: string | null, explicitApiBase?: string | null): void {
  const origin = normalizeDomainOrigin(domain);
  if (origin) {
    configuredPrimaryDomain = origin;
  }
  const derivedFromDomain = configuredPrimaryDomain ? `${configuredPrimaryDomain}/api` : '';
  const explicitTrim = String(explicitApiBase || '').trim();
  const normalizedExplicit = explicitTrim ? normalizeApiBaseUrl(explicitTrim, '') : '';

  if (normalizedExplicit && /^https?:\/\//i.test(normalizedExplicit)) {
    configuredApiBaseUrl = normalizedExplicit;
  } else if (derivedFromDomain) {
    const relPath = normalizedExplicit && normalizedExplicit.startsWith('/') ? normalizedExplicit : '/api';
    configuredApiBaseUrl = `${configuredPrimaryDomain}${relPath}`;
  }

  // Activate the Super Admin-configured API base when running on the configured custom domain
  // or static GitHub Pages. On Vercel, Netlify, and local/preview hosts, keep same-origin /api
  // so each deployment reliably hits its own serverless function or rewrite proxy.
  if (typeof window !== 'undefined' && configuredApiBaseUrl) {
    const currentOrigin = window.location.origin.toLowerCase();
    const currentHost = window.location.hostname.toLowerCase();
    const isStaticGithubPages = currentHost.endsWith('.github.io');
    const isVercelHost = currentHost.endsWith('.vercel.app');
    const isNetlifyHost = currentHost.endsWith('.netlify.app');
    const matchesConfiguredDomain = Boolean(configuredPrimaryDomain) && currentOrigin === configuredPrimaryDomain;

    if (matchesConfiguredDomain || isStaticGithubPages) {
      runtimeApiBase = configuredApiBaseUrl;
    } else if (isVercelHost || isNetlifyHost || isLocalOrPreviewHost()) {
      runtimeApiBase = DEFAULT_API_BASE;
    } else if (/^https?:\/\//i.test(configuredApiBaseUrl)) {
      runtimeApiBase = configuredApiBaseUrl;
    } else {
      runtimeApiBase = DEFAULT_API_BASE;
    }
  }
}

export function getConfiguredDomain(): string {
  if (configuredPrimaryDomain) return configuredPrimaryDomain;
  if (typeof window !== 'undefined') return window.location.origin;
  return 'https://krrglobal.online';
}

export function getConfiguredApiBaseUrl(): string {
  if (configuredApiBaseUrl) return configuredApiBaseUrl;
  if (/^https?:\/\//i.test(DEFAULT_API_BASE)) return DEFAULT_API_BASE;
  if (typeof window !== 'undefined') return `${window.location.origin}${DEFAULT_API_BASE}`;
  return 'https://krrglobal.online/api';
}

export function getApiBaseUrl(): string {
  return runtimeApiBase;
}

export async function bootstrapConfiguredSiteDomain(): Promise<void> {
  if (domainBootstrapped || typeof window === 'undefined') return;
  domainBootstrapped = true;
  try {
    const res = await fetch(`${DEFAULT_API_BASE}/public/site`, { method: 'GET', cache: 'no-store' });
    if (!res.ok) return;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return;
    const data = await res.json();
    const sc = data?.siteConfig;
    if (sc?.domain || sc?.apiBaseUrl) {
      setConfiguredSiteDomain(sc.domain, sc.effectiveApiBaseUrl || sc.apiBaseUrl);
    }
  } catch {
    // Keep DEFAULT_API_BASE silently if bootstrap fetch fails
  }
}

export async function downloadProtectedFile(fileId: string, fallbackName = 'document'): Promise<void> {
  const headers: Record<string, string> = {};
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  const res = await fetch(`${getApiBaseUrl()}/files/${encodeURIComponent(fileId)}/access`, { headers });
  if (!res.ok) {
    throw new ApiError('Unable to download protected file.', res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadReportCardPdf(
  reportCardId: string,
  lang: 'en' | 'fr' | 'bilingual' = 'bilingual',
  fallbackName = 'report-card.pdf',
  schoolId?: string
): Promise<void> {
  const headers: Record<string, string> = {};
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  const schoolParam = schoolId ? `&schoolId=${encodeURIComponent(schoolId)}` : '';
  const urlPath = `${getApiBaseUrl()}/report-cards/${encodeURIComponent(reportCardId)}/pdf?download=1&lang=${encodeURIComponent(lang)}${schoolParam}`;
  const res = await fetch(urlPath, { headers });
  if (!res.ok) {
    let errText = 'Unable to export official report card PDF.';
    let errCode: string | undefined;
    try {
      const json = await res.json();
      if (json?.error) errText = json.error;
      if (json?.code) errCode = json.code;
    } catch {
      // ignore non-JSON error
    }
    throw new ApiError(errText, res.status, errCode);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackName.endsWith('.pdf') ? fallbackName : `${fallbackName}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadReportCardDocx(
  reportCardId: string,
  lang: 'en' | 'fr' | 'bilingual' = 'bilingual',
  fallbackName = 'report-card.docx',
  schoolId?: string
): Promise<void> {
  const headers: Record<string, string> = {};
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  const schoolParam = schoolId ? `&schoolId=${encodeURIComponent(schoolId)}` : '';
  const urlPath = `${getApiBaseUrl()}/report-cards/${encodeURIComponent(reportCardId)}/docx?download=1&lang=${encodeURIComponent(lang)}${schoolParam}`;
  const res = await fetch(urlPath, { headers });
  if (!res.ok) {
    let errText = 'Unable to export official report card Word document (.docx).';
    let errCode: string | undefined;
    try {
      const json = await res.json();
      if (json?.error) errText = json.error;
      if (json?.code) errCode = json.code;
    } catch {
      // ignore non-JSON error
    }
    throw new ApiError(errText, res.status, errCode);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackName.endsWith('.docx') ? fallbackName : `${fallbackName}.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadPdfFromApi(
  apiPath: string,
  fallbackName: string,
  options: { inline?: boolean; requiresAuth?: boolean } = {}
): Promise<void> {
  const headers: Record<string, string> = {
    Accept: 'application/pdf',
  };
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  } else if (options.requiresAuth) {
    throw new ApiError('Please sign in as Super Admin to download the Presentation Guide.', 401);
  }

  const activeBase = getApiBaseUrl();
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const query = options.inline ? (normalizedPath.includes('?') ? '&inline=1' : '?inline=1') : '';
  const isPublic = normalizedPath.startsWith('/public/');

  let res = await fetch(`${activeBase}${normalizedPath}${query}`, {
    cache: 'no-store',
    headers,
  });

  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (isPublic && activeBase !== DEFAULT_API_BASE && (!res.ok || !ct.includes('application/pdf'))) {
    res = await fetch(`${DEFAULT_API_BASE}${normalizedPath}${query}`, {
      cache: 'no-store',
      headers,
    });
  }

  if (!res.ok) {
    let errText = 'Unable to generate PDF document right now.';
    let errCode: string | undefined;
    try {
      const json = await res.json();
      if (json?.error) errText = json.error;
      if (json?.code) errCode = json.code;
    } catch {
      // ignore non-JSON body
    }
    throw new ApiError(errText, res.status, errCode);
  }

  const bytes = new Uint8Array(await res.arrayBuffer());
  const isValidPdf =
    bytes.length > 100 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46;   // F
  if (!isValidPdf) {
    throw new ApiError('The server did not return a valid PDF file. Please try again.', 502);
  }

  const blob = new Blob([bytes], { type: 'application/pdf' });
  const blobUrl = URL.createObjectURL(blob);

  if (options.inline) {
    const win = window.open(blobUrl, '_blank', 'noopener,noreferrer');
    if (!win) {
      // Fallback to direct download if popup blocked
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fallbackName.endsWith('.pdf') ? fallbackName : `${fallbackName}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return;
  }

  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fallbackName.endsWith('.pdf') ? fallbackName : `${fallbackName}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
}

async function request<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }

  const activeBase = getApiBaseUrl();
  const method = String(options.method || 'GET').toUpperCase();
  const isPublicGet = method === 'GET' && path.startsWith('/public/');
  let res: Response;
  try {
    res = await fetch(`${activeBase}${path}`, {
      cache: 'no-store',
      ...options,
      headers,
    });
    const ct = res.headers.get('content-type') || '';
    // If a cross-origin GET /public/* fails (404/5xx or non-JSON HTML error page), retry against same-origin /api
    if (
      isPublicGet &&
      activeBase !== DEFAULT_API_BASE &&
      ((!res.ok && (res.status === 404 || res.status >= 500)) || !ct.includes('application/json'))
    ) {
      res = await fetch(`${DEFAULT_API_BASE}${path}`, {
        cache: 'no-store',
        ...options,
        headers,
      });
    }
  } catch (err) {
    // Safety fallback if a newly saved cross-origin domain is not reachable yet
    if (activeBase !== DEFAULT_API_BASE) {
      res = await fetch(`${DEFAULT_API_BASE}${path}`, {
        cache: 'no-store',
        ...options,
        headers,
      });
    } else {
      throw err;
    }
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    if (res.status === 401 && onUnauthorizedHandler && !path.startsWith('/auth/login')) {
      onUnauthorizedHandler();
    }
    let errMsg = `Request failed (${res.status})`;
    if (typeof data === 'object' && data?.error) {
      errMsg = String(data.error);
    } else if (typeof data === 'string' && data.trim()) {
      const stripped = data
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (stripped) {
        const snippet = stripped.length > 180 ? `${stripped.slice(0, 177)}...` : stripped;
        errMsg = `Server error (${res.status}): ${snippet}`;
      }
    }
    const errCode = typeof data === 'object' ? data?.code : undefined;
    if (res.status === 402 && errCode === 'SUBSCRIPTION_EXPIRED' && onSubscriptionBlockedHandler) {
      onSubscriptionBlockedHandler(data);
    }
    throw new ApiError(errMsg, res.status, errCode);
  }

  return data as T;
}

export const apiClient = {
  get: <T = any>(path: string) => request<T>(path, { method: 'GET' }),
  post: <T = any>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined }),
  put: <T = any>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PUT', body: body !== undefined ? JSON.stringify(body) : undefined }),
  patch: <T = any>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T = any>(path: string, body?: unknown) =>
    request<T>(path, { method: 'DELETE', body: body !== undefined ? JSON.stringify(body) : undefined }),
};
