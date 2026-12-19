import fs from 'fs';
import path from 'path';
import { getSignedOrLocalAccess } from './storageRouter.ts';
import { getSupabaseCredentials } from './supabaseStorage.ts';

export interface ResolvedRasterAsset {
  buffer: Buffer;
  format: 'png' | 'jpg';
}

function detectImageFormat(buf: Buffer): 'png' | 'jpg' | null {
  if (buf.length < 8) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'png';
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }
  return null;
}

function isAllowedRemoteAssetUrl(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'res.cloudinary.com' || host.endsWith('.cloudinary.com')) {
      return true;
    }
    const supa = getSupabaseCredentials();
    if (supa.url) {
      try {
        const supaHost = new URL(supa.url).hostname.toLowerCase();
        if (host === supaHost) return true;
      } catch {
        // ignore invalid env url
      }
    }
    return false;
  } catch {
    return false;
  }
}

async function fetchAllowedHttpsBuffer(urlString: string): Promise<ResolvedRasterAsset | null> {
  if (!isAllowedRemoteAssetUrl(urlString)) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(urlString, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const ab = await res.arrayBuffer();
    if (ab.byteLength > 8 * 1024 * 1024) return null;
    const buf = Buffer.from(ab);
    const fmt = detectImageFormat(buf);
    if (!fmt) return null;
    return { buffer: buf, format: fmt };
  } catch {
    return null;
  }
}

export async function resolveRasterAssetBuffer(
  src?: string | null,
  schoolId?: string
): Promise<ResolvedRasterAsset | null> {
  if (!src || typeof src !== 'string') return null;
  const trimmed = src.trim();
  if (!trimmed) return null;

  // 1. Base64 data URL (PNG/JPG)
  const dataMatch = trimmed.match(/^data:image\/(png|jpe?g);base64,(.+)$/i);
  if (dataMatch) {
    try {
      const buf = Buffer.from(dataMatch[2], 'base64');
      const fmt = detectImageFormat(buf) || (dataMatch[1].toLowerCase() === 'png' ? 'png' : 'jpg');
      return buf.length > 0 ? { buffer: buf, format: fmt } : null;
    } catch {
      return null;
    }
  }

  // 2. Local static asset under /assets/... or public/assets/...
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('assets/')) {
    const rel = trimmed.replace(/^\/+/, '');
    const candidateRoots = [
      path.resolve(process.cwd(), 'public'),
      path.resolve(process.cwd()),
      path.resolve(process.cwd(), 'dist'),
    ];
    for (const root of candidateRoots) {
      const resolved = path.resolve(root, rel);
      if (!resolved.startsWith(root + path.sep)) continue;
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        try {
          const buf = fs.readFileSync(resolved);
          const fmt = detectImageFormat(buf);
          if (fmt) return { buffer: buf, format: fmt };
        } catch {
          // continue
        }
      }
    }
    return null;
  }

  // 3. Protected internal file reference (/api/files/:id/access or /api/v1/files/:id/access)
  const fileApiMatch = trimmed.match(/\/api(?:\/v1)?\/files\/([^/]+)\/access/i);
  if (fileApiMatch && schoolId) {
    const fileId = decodeURIComponent(fileApiMatch[1]);
    try {
      const access = await getSignedOrLocalAccess(fileId, schoolId, 120);
      if (access.mode === 'local_file') {
        const buf = fs.readFileSync(access.absolutePath);
        const fmt = detectImageFormat(buf);
        return fmt ? { buffer: buf, format: fmt } : null;
      }
      if (access.mode === 'redirect') {
        return await fetchAllowedHttpsBuffer(access.url);
      }
    } catch {
      return null;
    }
  }

  // 4. SSRF-safe allowlisted cloud CDN HTTPS URL (Supabase / Cloudinary only)
  if (trimmed.startsWith('https://')) {
    return await fetchAllowedHttpsBuffer(trimmed);
  }

  return null;
}

export function safeHexColor(color: string | undefined | null, fallback = '#1e3a8a'): string {
  if (!color || typeof color !== 'string') return fallback;
  const clean = color.trim();
  return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
}

export function resolveCoverThemeColors(coverCfg: any, fallbackPrimary: string, fallbackAccent: string) {
  const preset = String(coverCfg?.themePreset || 'white');
  if (preset === 'dark_green') {
    return {
      bg: safeHexColor(coverCfg?.backgroundColor, '#064e3b'),
      isDark: true,
      text: safeHexColor(coverCfg?.textColor, '#ffffff'),
      mutedText: '#d1fae5',
      border: safeHexColor(coverCfg?.borderColor, '#10b981'),
      panelBg: '#065f46',
      panelBorder: '#34d399',
      accentPanelText: '#ecfdf5',
    };
  }
  if (preset === 'charcoal') {
    return {
      bg: safeHexColor(coverCfg?.backgroundColor, '#1e293b'),
      isDark: true,
      text: safeHexColor(coverCfg?.textColor, '#f8fafc'),
      mutedText: '#cbd5e1',
      border: safeHexColor(coverCfg?.borderColor, '#64748b'),
      panelBg: '#0f172a',
      panelBorder: '#475569',
      accentPanelText: '#f1f5f9',
    };
  }
  if (preset === 'navy') {
    return {
      bg: safeHexColor(coverCfg?.backgroundColor, '#0f172a'),
      isDark: true,
      text: safeHexColor(coverCfg?.textColor, '#ffffff'),
      mutedText: '#cbd5e1',
      border: safeHexColor(coverCfg?.borderColor, '#3b82f6'),
      panelBg: '#1e293b',
      panelBorder: '#60a5fa',
      accentPanelText: '#eff6ff',
    };
  }
  const customBg = safeHexColor(coverCfg?.backgroundColor, '#ffffff');
  const isCustomDark = preset === 'custom' && customBg.toLowerCase() !== '#ffffff';
  return {
    bg: customBg,
    isDark: isCustomDark,
    text: safeHexColor(coverCfg?.textColor, isCustomDark ? '#ffffff' : fallbackAccent),
    mutedText: isCustomDark ? '#cbd5e1' : '#475569',
    border: safeHexColor(coverCfg?.borderColor, fallbackPrimary),
    panelBg: isCustomDark ? '#1e293b' : '#f8fafc',
    panelBorder: isCustomDark ? '#475569' : '#cbd5e1',
    accentPanelText: isCustomDark ? '#ffffff' : fallbackAccent,
  };
}
