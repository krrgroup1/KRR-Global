import { ApiError, getApiAuthToken, getApiBaseUrl } from '../services/api/apiClient';

function parseFilenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const utf8 = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8?.[1]) {
    try {
      return decodeURIComponent(utf8[1].trim());
    } catch {
      return fallback;
    }
  }
  const quoted = header.match(/filename="([^"]+)"/i);
  if (quoted?.[1]) return quoted[1].trim();
  const bare = header.match(/filename=([^;\s]+)/i);
  if (bare?.[1]) return bare[1].trim();
  return fallback;
}

export async function fetchApiBlob(
  path: string,
  options?: { method?: 'GET' | 'POST'; body?: any; fallbackFilename?: string }
): Promise<{ blob: Blob; filename: string; text?: () => Promise<string> }> {
  const method = options?.method || (options?.body ? 'POST' : 'GET');
  const headers: Record<string, string> = {};
  const token = getApiAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (method === 'POST' && options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const res = await fetch(`${getApiBaseUrl()}${normalizedPath}`, {
    method,
    headers,
    body: method === 'POST' && options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!res.ok) {
    let msg = `Download failed (HTTP ${res.status}).`;
    let code: string | undefined;
    try {
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const err = await res.json();
        if (err?.error) msg = String(err.error);
        if (err?.code) code = String(err.code);
      } else {
        const txt = await res.text();
        if (txt && txt.length < 300) msg = txt;
      }
    } catch {
      // keep default msg
    }
    throw new ApiError(msg, res.status, code);
  }

  const blob = await res.blob();
  const filename = parseFilenameFromDisposition(
    res.headers.get('content-disposition'),
    options?.fallbackFilename || 'document'
  );
  return { blob, filename };
}

export async function downloadApiBlob(
  path: string,
  options?: { method?: 'GET' | 'POST'; body?: any; fallbackFilename?: string }
): Promise<string> {
  const { blob, filename } = await fetchApiBlob(path, options);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
  return filename;
}

/**
 * Safely prints a self-contained HTML document via a hidden iframe (no window.open / pop-up blockers).
 */
export function printHtmlInHiddenIframe(htmlContent: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.setAttribute('aria-hidden', 'true');

  const cleanup = () => {
    window.setTimeout(() => {
      try {
        iframe.remove();
      } catch {
        // ignore
      }
    }, 1500);
  };

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (win) {
        win.focus();
        win.print();
      }
    } catch {
      // Fallback: ignore if browser blocks iframe printing
    } finally {
      cleanup();
    }
  };

  // Safe sandbox allows print styling while blocking any script execution
  iframe.setAttribute('sandbox', 'allow-modals allow-same-origin');
  iframe.srcdoc = htmlContent;
  document.body.appendChild(iframe);
}
