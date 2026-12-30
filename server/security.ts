import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { dbExecute, getUploadRoot } from './db.ts';

// Password hashing using Node crypto.scryptSync with per-password random salt
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!password || !storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex || !/^[0-9a-f]+$/i.test(keyHex)) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// In-memory runtime fallback secret for symmetric encryption when MASTER_SECRET_KEY isn't set in preview
const RUNTIME_ENC_KEY = crypto.randomBytes(32);
function getEncryptionKey(): Buffer {
  const envKey = process.env.MASTER_SECRET_KEY || process.env.SESSION_SECRET;
  if (envKey && envKey.length >= 16) {
    return crypto.createHash('sha256').update(envKey).digest();
  }
  return RUNTIME_ENC_KEY;
}

export function isEncryptionKeyPersistent(): boolean {
  const envKey = process.env.MASTER_SECRET_KEY || process.env.SESSION_SECRET || '';
  return envKey.trim().length >= 16;
}

export function maskSecretValue(val: string | null | undefined): string {
  const trimmed = String(val || '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 6) return '••••••';
  if (trimmed.length <= 10) return `•••${trimmed.slice(-3)}`;
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function decryptSecretWithStatus(encryptedPayload: string | null | undefined): {
  value: string;
  status: 'ok' | 'empty' | 'invalid';
} {
  if (!encryptedPayload || !String(encryptedPayload).trim()) {
    return { value: '', status: 'empty' };
  }
  const parts = String(encryptedPayload).split(':');
  if (parts.length !== 3) {
    return { value: '', status: 'invalid' };
  }
  try {
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const enc = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const value = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
    return { value, status: value ? 'ok' : 'empty' };
  } catch {
    return { value: '', status: 'invalid' };
  }
}

export function decryptSecret(encryptedPayload: string): string {
  return decryptSecretWithStatus(encryptedPayload).value;
}

export function generateTemporaryPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$';
  const all = upper + lower + digits + symbols;

  const chars: string[] = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];
  for (let i = 0; i < 10; i++) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export interface PasswordPolicyOptions {
  minLength?: number;
  requireMixedCaseAndDigit?: boolean;
  requireSpecialChar?: boolean;
}

export function validatePasswordStrength(
  password: string,
  optsOrMinLength: number | PasswordPolicyOptions = 8
): string | null {
  const opts: PasswordPolicyOptions =
    typeof optsOrMinLength === 'number'
      ? { minLength: optsOrMinLength, requireMixedCaseAndDigit: true, requireSpecialChar: false }
      : optsOrMinLength || {};

  const minLength = Math.max(6, Number(opts.minLength ?? 8));
  if (!password || password.length < minLength) {
    return `Password must be at least ${minLength} characters long.`;
  }
  if (opts.requireMixedCaseAndDigit !== false) {
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      return 'Password must include uppercase, lowercase, and numeric characters.';
    }
  }
  if (opts.requireSpecialChar) {
    if (!/[^A-Za-z0-9]/.test(password)) {
      return 'Password must include at least one special character (e.g. !@#$%).';
    }
  }
  return null;
}

// Sliding-window rate limiter for auth & reset endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests = 15, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

// Comprehensive cloud-approved MIME and extension map (never trust extension alone)
export const ALLOWED_MIME_EXTENSIONS: Record<string, string> = {
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'text/csv': '.csv',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'text/plain': '.txt',
  'application/rtf': '.rtf',
  'text/rtf': '.rtf',
  'application/zip': '.zip',
  'application/x-zip-compressed': '.zip',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'video/webm': '.webm',
  'video/mp4': '.mp4',
  'audio/webm': '.webm',
  'audio/mp4': '.m4a',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
};

export function validateUploadPayload(
  originalName: string,
  mimeType: string,
  base64Content: string,
  maxBytes = 15 * 1024 * 1024
): { buffer: Buffer; safeFileName: string; expectedExt: string; sha256: string } {
  const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  const expectedExt = ALLOWED_MIME_EXTENSIONS[cleanMime];
  if (!expectedExt) {
    throw new Error(
      'Unsupported file MIME type. Allowed: PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT, RTF, ZIP, JPG, JPEG, PNG, WEBP, WEBM, MP4, OGG, M4A, MP3, WAV.'
    );
  }

  const cleanBase64 = base64Content.includes(',') ? base64Content.split(',')[1] : base64Content;
  const rawBuffer = Buffer.from(cleanBase64, 'base64');
  if (rawBuffer.length === 0 || rawBuffer.length > maxBytes) {
    throw new Error(`File must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }

  // Reject Windows/ELF/Mach-O executables disguised with safe extensions
  if (rawBuffer.length >= 2) {
    const sig2 = rawBuffer.subarray(0, 2).toString('ascii');
    if (sig2 === 'MZ') throw new Error('Executable content is strictly forbidden.');
  }
  if (rawBuffer.length >= 4 && rawBuffer[0] === 0x7f && rawBuffer.subarray(1, 4).toString('ascii') === 'ELF') {
    throw new Error('Executable binary content is strictly forbidden.');
  }
  // Magic-byte sanity check for PDF, PNG, WebM
  if (cleanMime === 'application/pdf' && rawBuffer.subarray(0, 4).toString('ascii') !== '%PDF') {
    throw new Error('File content does not match PDF signature.');
  }
  if (cleanMime === 'image/png' && (rawBuffer[0] !== 0x89 || rawBuffer.subarray(1, 4).toString('ascii') !== 'PNG')) {
    throw new Error('File content does not match PNG signature.');
  }
  if (
    (cleanMime === 'video/webm' || cleanMime === 'audio/webm') &&
    (rawBuffer.length < 4 || rawBuffer[0] !== 0x1a || rawBuffer[1] !== 0x45 || rawBuffer[2] !== 0xdf || rawBuffer[3] !== 0xa3)
  ) {
    throw new Error('File content does not match WebM signature.');
  }

  const baseName =
    path
      .basename(originalName, path.extname(originalName))
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || 'document';

  const safeFileName = `${baseName}${expectedExt}`;
  const sha256 = crypto.createHash('sha256').update(rawBuffer).digest('hex');

  return { buffer: rawBuffer, safeFileName, expectedExt, sha256 };
}

export function resolveSafeUploadPath(relativeStoragePath: string): string {
  const root = getUploadRoot();
  const resolved = path.resolve(root, relativeStoragePath);
  if (!resolved.startsWith(root + path.sep)) {
    throw new Error('Invalid download path.');
  }
  return resolved;
}

function safeJsonSerialize(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

function safeJsonArray(raw: unknown): any[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// Append-only audit logger
export async function writeAuditLog(params: {
  schoolId: string;
  action: string;
  entityType: string;
  entityId: string;
  actorUserId: string;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  details: string;
  previousState?: unknown;
  newState?: unknown;
  ipAddress?: string;
}): Promise<string> {
  const id = `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  try {
    await dbExecute(
      `INSERT INTO audit_logs (
        id, school_id, action, entity_type, entity_id,
        actor_user_id, actor_email, actor_name, actor_role,
        details, previous_state_json, new_state_json, ip_address, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.schoolId || 'system',
        params.action,
        params.entityType,
        params.entityId,
        params.actorUserId || '',
        params.actorEmail || '',
        params.actorName || params.actorEmail || 'System',
        params.actorRole || 'system',
        params.details || '',
        safeJsonSerialize(params.previousState),
        safeJsonSerialize(params.newState),
        params.ipAddress || '',
        new Date().toISOString(),
      ]
    );
  } catch (err: any) {
    console.warn(`[AUDIT LOG WARN] Failed to persist ${params.action}:`, err?.message || err);
  }
  return id;
}

// Strip sensitive fields before returning user rows
export function sanitizeUserRow(row: any) {
  if (!row) return null;
  const { password_hash, verification_token_hash, ...safe } = row;
  return {
    id: safe.id,
    schoolId: safe.school_id,
    email: safe.email,
    username: safe.username,
    displayName: safe.display_name || safe.email || 'User',
    role: safe.role,
    dutyPostCode: safe.duty_post_code,
    additionalRoles: safeJsonArray(safe.additional_roles_json),
    customPermissions: safeJsonArray(safe.custom_permissions_json),
    deniedPermissions: safeJsonArray(safe.denied_permissions_json),
    status: safe.status,
    mustChangePassword: Boolean(safe.must_change_password),
    emailVerified: safe.email_verified === undefined ? true : Boolean(safe.email_verified),
    linkedStaffId: safe.linked_staff_id,
    linkedStudentId: safe.linked_student_id,
    linkedGuardianId: safe.linked_guardian_id,
    avatarUrl: safe.avatar_url,
    lastLoginAt: safe.last_login_at,
    failedAttempts: Number(safe.failed_attempts || 0),
    createdAt: safe.created_at,
    updatedAt: safe.updated_at,
  };
}
