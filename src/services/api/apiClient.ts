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

const API_BASE = ((import.meta as any).env?.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

export function getApiBaseUrl(): string {
  return API_BASE;
}

export async function downloadProtectedFile(fileId: string, fallbackName = 'document'): Promise<void> {
  const headers: Record<string, string> = {};
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  const res = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/access`, { headers });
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
  const urlPath = `${API_BASE}/report-cards/${encodeURIComponent(reportCardId)}/pdf?download=1&lang=${encodeURIComponent(lang)}${schoolParam}`;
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
  const urlPath = `${API_BASE}/report-cards/${encodeURIComponent(reportCardId)}/docx?download=1&lang=${encodeURIComponent(lang)}${schoolParam}`;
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

async function request<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    if (res.status === 401 && onUnauthorizedHandler && !path.startsWith('/auth/login')) {
      onUnauthorizedHandler();
    }
    const errMsg = typeof data === 'object' && data?.error ? data.error : `Request failed (${res.status})`;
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
