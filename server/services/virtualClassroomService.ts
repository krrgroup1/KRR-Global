import crypto from 'crypto';
import { AccessToken, RoomServiceClient, EgressClient } from 'livekit-server-sdk';
import { dbExecute, dbQueryAll, dbQueryOne } from '../db.ts';
import {
  decryptSecretWithStatus,
  encryptSecret,
  maskSecretValue,
} from '../security.ts';

export type VcProviderMode = 'livekit' | 'direct_webrtc';
export type VcBandwidthMode = 'standard' | 'low' | 'audio_only';

export interface VcPlatformConfig {
  globalEnabled: boolean;
  provider: VcProviderMode;
  livekitUrl: string;
  livekitApiKey: string;
  livekitApiSecret: string;
  livekitApiSecretStatus: 'ok' | 'empty' | 'invalid';
  stunUrls: string[];
  turnUrl: string;
  turnUsername: string;
  turnCredential: string;
  turnCredentialStatus: 'ok' | 'empty' | 'invalid';
  defaultMaxParticipants: number;
  defaultMaxDurationMinutes: number;
  defaultMaxConcurrentRooms: number;
  defaultRecordingEnabled: boolean;
  defaultRetentionDays: number;
  defaultRequireGuardianConsent: boolean;
  defaultWaitingRoom: boolean;
  defaultBandwidthMode: VcBandwidthMode;
  defaultLanguage: 'en' | 'fr' | 'bilingual';
  nurseryEnabledGlobal: boolean;
  primaryEnabledGlobal: boolean;
  secondaryEnabledGlobal: boolean;
  chatEnabledGlobal: boolean;
  whiteboardEnabledGlobal: boolean;
  breakoutEnabledGlobal: boolean;
  source: 'database' | 'environment' | 'mixed' | 'none';
}

export interface VcSchoolSettings {
  schoolId: string;
  isEnabled: boolean;
  planAllowsVc: boolean;
  nurseryEnabled: boolean;
  primaryEnabled: boolean;
  secondaryEnabled: boolean;
  maxParticipants: number;
  maxDurationMinutes: number;
  maxConcurrentRooms: number;
  recordingEnabled: boolean;
  recordingRetentionDays: number;
  requireGuardianConsent: boolean;
  defaultWaitingRoom: boolean;
  defaultChatEnabled: boolean;
  defaultBandwidthMode: VcBandwidthMode;
  defaultLanguage: 'en' | 'fr' | 'bilingual';
  minAttendanceMinutes: number;
  minAttendancePercent: number;
  allowStudentCameras: boolean;
  allowStudentScreenShare: boolean;
  allowParentAssistedJoin: boolean;
}

const DEFAULT_STUN_URLS = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
];

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function isValidLivekitUrl(raw: string): boolean {
  const s = String(raw || '').trim();
  if (!s) return true;
  try {
    const u = new URL(s);
    if (!['wss:', 'https:', 'ws:', 'http:'].includes(u.protocol)) return false;
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === 'metadata.google.internal' ||
      host.startsWith('127.') ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.internal') ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function toHttpUrlFromWs(rawUrl: string): string {
  const s = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (s.startsWith('wss://')) return `https://${s.slice(6)}`;
  if (s.startsWith('ws://')) return `http://${s.slice(5)}`;
  return s;
}

let envSyncAttempted = false;

/**
 * If LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET are configured in process.env,
 * permanently persist them (with secret encrypted via AES-256-GCM) into the live
 * Neon PostgreSQL infrastructure_settings table so settings survive restarts and
 * work identically across both environment and admin UI.
 */
export async function syncEnvLivekitToDbIfPresent(opts?: {
  force?: boolean;
  actorEmail?: string;
}): Promise<{ synced: boolean; reason: string; config: VcPlatformConfig }> {
  const envUrl = String(process.env.LIVEKIT_URL || '').trim().replace(/\/+$/, '');
  const envKey = String(process.env.LIVEKIT_API_KEY || '').trim();
  const envSecret = String(process.env.LIVEKIT_API_SECRET || '').trim();
  const envTurnUrl = String(process.env.TURN_URL || '').trim();
  const envTurnUser = String(process.env.TURN_USERNAME || '').trim();
  const envTurnCred = String(process.env.TURN_CREDENTIAL || '').trim();

  if (!envUrl && !envKey && !envSecret && !envTurnUrl) {
    const cfg = await loadVcPlatformConfig(true);
    return {
      synced: false,
      reason: 'No LiveKit or TURN environment variables were found on the server.',
      config: cfg,
    };
  }

  try {
    const row = await dbQueryOne<{ value_json: string }>(
      `SELECT value_json FROM infrastructure_settings WHERE key = 'virtual_classroom'`
    ).catch(() => null);
    const base = safeJsonParse<Record<string, any>>(row?.value_json, {});
    const decSecret = decryptSecretWithStatus(base.encryptedLivekitApiSecret);
    const decTurn = decryptSecretWithStatus(base.encryptedTurnCredential);

    const needsUrl = Boolean(envUrl && (opts?.force || !String(base.livekitUrl || '').trim()));
    const needsKey = Boolean(envKey && (opts?.force || !String(base.livekitApiKey || '').trim()));
    const needsSecret = Boolean(envSecret && (opts?.force || !decSecret.value));
    const needsTurnUrl = Boolean(envTurnUrl && (opts?.force || !String(base.turnUrl || '').trim()));
    const needsTurnUser = Boolean(envTurnUser && (opts?.force || !String(base.turnUsername || '').trim()));
    const needsTurnCred = Boolean(envTurnCred && (opts?.force || !decTurn.value));
    const willHaveCompleteLivekit = Boolean(
      (envUrl || base.livekitUrl) && (envKey || base.livekitApiKey) && (envSecret || decSecret.value)
    );
    const needsProviderSwitch = willHaveCompleteLivekit && base.provider !== 'livekit' && !base.forceDirectWebrtc;

    if (
      !needsUrl &&
      !needsKey &&
      !needsSecret &&
      !needsTurnUrl &&
      !needsTurnUser &&
      !needsTurnCred &&
      !needsProviderSwitch
    ) {
      const cfg = await loadVcPlatformConfig(true);
      return {
        synced: false,
        reason: 'LiveKit settings are already saved in the database.',
        config: cfg,
      };
    }

    const next: Record<string, any> = { ...base };
    if (needsUrl) {
      if (!isValidLivekitUrl(envUrl)) {
        const cfg = await loadVcPlatformConfig(true);
        return {
          synced: false,
          reason: 'LIVEKIT_URL in environment variables is not a valid wss:// or https:// public URL.',
          config: cfg,
        };
      }
      next.livekitUrl = envUrl;
    }
    if (needsKey) next.livekitApiKey = envKey;
    if (needsSecret) next.encryptedLivekitApiSecret = encryptSecret(envSecret);
    if (needsTurnUrl) next.turnUrl = envTurnUrl;
    if (needsTurnUser) next.turnUsername = envTurnUser;
    if (needsTurnCred) next.encryptedTurnCredential = encryptSecret(envTurnCred);
    if (needsProviderSwitch) next.provider = 'livekit';

    const now = new Date().toISOString();
    await dbExecute(
      `INSERT INTO infrastructure_settings (key, value_json, updated_at, updated_by)
       VALUES ('virtual_classroom', ?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
      [JSON.stringify(next), now, opts?.actorEmail || 'env-auto-sync']
    );
    cachedVcPlatformRaw = next;
    const cfg = await loadVcPlatformConfig(true);
    return {
      synced: true,
      reason: 'LiveKit credentials from environment variables are now encrypted and permanently saved to Neon PostgreSQL.',
      config: cfg,
    };
  } catch (err: any) {
    const cfg = await loadVcPlatformConfig(false);
    return {
      synced: false,
      reason: err?.message || 'Unable to persist environment credentials to the database.',
      config: cfg,
    };
  }
}

let cachedVcPlatformRaw: Record<string, any> | null = null;

export async function loadVcPlatformConfig(forceRefresh = false): Promise<VcPlatformConfig> {
  if (!cachedVcPlatformRaw || forceRefresh) {
    const row = await dbQueryOne<{ value_json: string }>(
      `SELECT value_json FROM infrastructure_settings WHERE key = 'virtual_classroom'`
    ).catch(() => null);
    cachedVcPlatformRaw = safeJsonParse<Record<string, any>>(row?.value_json, {});
  }
  const dbVal = cachedVcPlatformRaw || {};

  const dbUrl = String(dbVal.livekitUrl || '').trim().replace(/\/+$/, '');
  const envUrl = String(process.env.LIVEKIT_URL || '').trim().replace(/\/+$/, '');
  const livekitUrl = dbUrl || envUrl;

  const dbKey = String(dbVal.livekitApiKey || '').trim();
  const envKey = String(process.env.LIVEKIT_API_KEY || '').trim();
  const livekitApiKey = dbKey || envKey;

  const decSecret = decryptSecretWithStatus(dbVal.encryptedLivekitApiSecret);
  const envSecret = String(process.env.LIVEKIT_API_SECRET || '').trim();
  const livekitApiSecret = decSecret.value || envSecret;

  const decTurnCred = decryptSecretWithStatus(dbVal.encryptedTurnCredential);
  const envTurnCred = String(process.env.TURN_CREDENTIAL || '').trim();
  const turnCredential = decTurnCred.value || envTurnCred;

  const hasDb = Boolean(dbUrl || dbKey || decSecret.value);
  const hasEnv = Boolean(envUrl || envKey || envSecret);
  const source: VcPlatformConfig['source'] =
    hasDb && hasEnv ? 'mixed' : hasDb ? 'database' : hasEnv ? 'environment' : 'none';

  // Auto-persist env LiveKit credentials once into Neon DB so they remain permanently saved
  if (!envSyncAttempted && envUrl && envKey && envSecret && (!dbUrl || !dbKey || !decSecret.value)) {
    envSyncAttempted = true;
    void syncEnvLivekitToDbIfPresent({ actorEmail: 'env-auto-sync' }).catch(() => {});
  }

  const hasLivekitReady = Boolean(livekitUrl && livekitApiKey && livekitApiSecret);
  const requestedProvider: VcProviderMode =
    hasLivekitReady && !dbVal.forceDirectWebrtc
      ? 'livekit'
      : dbVal.provider === 'direct_webrtc'
      ? 'direct_webrtc'
      : hasLivekitReady
      ? 'livekit'
      : 'direct_webrtc';

  const parsedStuns = Array.isArray(dbVal.stunUrls)
    ? dbVal.stunUrls.map((s: any) => String(s || '').trim()).filter(Boolean)
    : DEFAULT_STUN_URLS;

  return {
    globalEnabled: dbVal.globalEnabled !== false,
    provider: requestedProvider,
    livekitUrl,
    livekitApiKey,
    livekitApiSecret,
    livekitApiSecretStatus: decSecret.value ? 'ok' : envSecret ? 'ok' : decSecret.status,
    stunUrls: parsedStuns.length > 0 ? parsedStuns : DEFAULT_STUN_URLS,
    turnUrl: String(dbVal.turnUrl || process.env.TURN_URL || '').trim(),
    turnUsername: String(dbVal.turnUsername || process.env.TURN_USERNAME || '').trim(),
    turnCredential,
    turnCredentialStatus: decTurnCred.value ? 'ok' : envTurnCred ? 'ok' : decTurnCred.status,
    defaultMaxParticipants: Math.max(2, Math.min(500, Number(dbVal.defaultMaxParticipants) || 100)),
    defaultMaxDurationMinutes: Math.max(15, Math.min(480, Number(dbVal.defaultMaxDurationMinutes) || 120)),
    defaultMaxConcurrentRooms: Math.max(1, Math.min(200, Number(dbVal.defaultMaxConcurrentRooms) || 15)),
    defaultRecordingEnabled: dbVal.defaultRecordingEnabled !== false,
    defaultRetentionDays: Math.max(7, Math.min(3650, Number(dbVal.defaultRetentionDays) || 90)),
    defaultRequireGuardianConsent: dbVal.defaultRequireGuardianConsent !== false,
    defaultWaitingRoom: dbVal.defaultWaitingRoom !== false,
    defaultBandwidthMode: (['standard', 'low', 'audio_only'].includes(dbVal.defaultBandwidthMode)
      ? dbVal.defaultBandwidthMode
      : 'low') as VcBandwidthMode,
    defaultLanguage: (['en', 'fr', 'bilingual'].includes(dbVal.defaultLanguage)
      ? dbVal.defaultLanguage
      : 'bilingual') as 'en' | 'fr' | 'bilingual',
    nurseryEnabledGlobal: dbVal.nurseryEnabledGlobal !== false,
    primaryEnabledGlobal: dbVal.primaryEnabledGlobal !== false,
    secondaryEnabledGlobal: dbVal.secondaryEnabledGlobal !== false,
    chatEnabledGlobal: dbVal.chatEnabledGlobal !== false,
    whiteboardEnabledGlobal: dbVal.whiteboardEnabledGlobal !== false,
    breakoutEnabledGlobal: dbVal.breakoutEnabledGlobal !== false,
    source,
  };
}

export function sanitizeVcPlatformConfigForClient(cfg: VcPlatformConfig) {
  return {
    globalEnabled: cfg.globalEnabled,
    provider: cfg.provider,
    livekitConfigured: Boolean(cfg.livekitUrl && cfg.livekitApiKey && cfg.livekitApiSecret),
    livekitUrl: cfg.livekitUrl,
    livekitApiKey: cfg.livekitApiKey,
    hasLivekitApiSecret: Boolean(cfg.livekitApiSecret),
    livekitApiSecretMasked: maskSecretValue(cfg.livekitApiSecret),
    livekitApiSecretStatus: cfg.livekitApiSecretStatus,
    stunUrls: cfg.stunUrls,
    turnUrl: cfg.turnUrl,
    turnUsername: cfg.turnUsername,
    hasTurnCredential: Boolean(cfg.turnCredential),
    turnCredentialMasked: maskSecretValue(cfg.turnCredential),
    turnCredentialStatus: cfg.turnCredentialStatus,
    defaultMaxParticipants: cfg.defaultMaxParticipants,
    defaultMaxDurationMinutes: cfg.defaultMaxDurationMinutes,
    defaultMaxConcurrentRooms: cfg.defaultMaxConcurrentRooms,
    defaultRecordingEnabled: cfg.defaultRecordingEnabled,
    defaultRetentionDays: cfg.defaultRetentionDays,
    defaultRequireGuardianConsent: cfg.defaultRequireGuardianConsent,
    defaultWaitingRoom: cfg.defaultWaitingRoom,
    defaultBandwidthMode: cfg.defaultBandwidthMode,
    defaultLanguage: cfg.defaultLanguage,
    nurseryEnabledGlobal: cfg.nurseryEnabledGlobal,
    primaryEnabledGlobal: cfg.primaryEnabledGlobal,
    secondaryEnabledGlobal: cfg.secondaryEnabledGlobal,
    chatEnabledGlobal: cfg.chatEnabledGlobal,
    whiteboardEnabledGlobal: cfg.whiteboardEnabledGlobal,
    breakoutEnabledGlobal: cfg.breakoutEnabledGlobal,
    source: cfg.source,
    envLivekitDetected: Boolean(
      String(process.env.LIVEKIT_URL || '').trim() &&
        String(process.env.LIVEKIT_API_KEY || '').trim() &&
        String(process.env.LIVEKIT_API_SECRET || '').trim()
    ),
  };
}

export async function saveVcPlatformConfig(
  payload: Record<string, any>,
  actorEmail: string
): Promise<VcPlatformConfig> {
  const row = await dbQueryOne<{ value_json: string }>(
    `SELECT value_json FROM infrastructure_settings WHERE key = 'virtual_classroom'`
  ).catch(() => null);
  const base = safeJsonParse<Record<string, any>>(row?.value_json, {});
  const next: Record<string, any> = { ...base };

  if (payload.livekitUrl !== undefined) {
    const cleanUrl = String(payload.livekitUrl || '').trim();
    if (cleanUrl && !isValidLivekitUrl(cleanUrl)) {
      throw new Error('LiveKit URL must be a valid wss:// or https:// endpoint.');
    }
    next.livekitUrl = cleanUrl;
  }
  if (payload.livekitApiKey !== undefined) {
    next.livekitApiKey = String(payload.livekitApiKey || '').trim();
  }
  if (payload.clearLivekitApiSecret === true) {
    delete next.encryptedLivekitApiSecret;
  } else if (typeof payload.livekitApiSecret === 'string' && payload.livekitApiSecret.trim()) {
    next.encryptedLivekitApiSecret = encryptSecret(payload.livekitApiSecret.trim());
  }

  if (payload.turnUrl !== undefined) next.turnUrl = String(payload.turnUrl || '').trim();
  if (payload.turnUsername !== undefined) next.turnUsername = String(payload.turnUsername || '').trim();
  if (payload.clearTurnCredential === true) {
    delete next.encryptedTurnCredential;
  } else if (typeof payload.turnCredential === 'string' && payload.turnCredential.trim()) {
    next.encryptedTurnCredential = encryptSecret(payload.turnCredential.trim());
  }

  if (payload.stunUrls !== undefined) {
    const list = Array.isArray(payload.stunUrls)
      ? payload.stunUrls
      : String(payload.stunUrls || '').split(/[\n,]/);
    next.stunUrls = list.map((s: any) => String(s || '').trim()).filter((s: string) => s.startsWith('stun:') || s.startsWith('stuns:'));
  }

  const boolKeys = [
    'globalEnabled',
    'defaultRecordingEnabled',
    'defaultRequireGuardianConsent',
    'defaultWaitingRoom',
    'nurseryEnabledGlobal',
    'primaryEnabledGlobal',
    'secondaryEnabledGlobal',
    'chatEnabledGlobal',
    'whiteboardEnabledGlobal',
    'breakoutEnabledGlobal',
  ];
  for (const k of boolKeys) {
    if (payload[k] !== undefined) next[k] = Boolean(payload[k]);
  }
  if (payload.provider === 'livekit' || payload.provider === 'direct_webrtc') {
    next.provider = payload.provider;
    next.forceDirectWebrtc = payload.provider === 'direct_webrtc';
  }
  if (payload.defaultMaxParticipants !== undefined) {
    next.defaultMaxParticipants = Math.max(2, Math.min(500, Number(payload.defaultMaxParticipants) || 100));
  }
  if (payload.defaultMaxDurationMinutes !== undefined) {
    next.defaultMaxDurationMinutes = Math.max(15, Math.min(480, Number(payload.defaultMaxDurationMinutes) || 120));
  }
  if (payload.defaultMaxConcurrentRooms !== undefined) {
    next.defaultMaxConcurrentRooms = Math.max(1, Math.min(200, Number(payload.defaultMaxConcurrentRooms) || 15));
  }
  if (payload.defaultRetentionDays !== undefined) {
    next.defaultRetentionDays = Math.max(7, Math.min(3650, Number(payload.defaultRetentionDays) || 90));
  }
  if (payload.defaultBandwidthMode && ['standard', 'low', 'audio_only'].includes(payload.defaultBandwidthMode)) {
    next.defaultBandwidthMode = payload.defaultBandwidthMode;
  }
  if (payload.defaultLanguage && ['en', 'fr', 'bilingual'].includes(payload.defaultLanguage)) {
    next.defaultLanguage = payload.defaultLanguage;
  }

  const now = new Date().toISOString();
  await dbExecute(
    `INSERT INTO infrastructure_settings (key, value_json, updated_at, updated_by)
     VALUES ('virtual_classroom', ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    [JSON.stringify(next), now, actorEmail]
  );
  cachedVcPlatformRaw = next;
  return loadVcPlatformConfig(true);
}

export async function testVcProviderConnection(): Promise<{
  ok: boolean;
  provider: VcProviderMode;
  status: 'active' | 'saved' | 'invalid' | 'unavailable';
  message: string;
  roomsCount?: number;
  livekitConfigured: boolean;
  turnConfigured: boolean;
}> {
  const cfg = await loadVcPlatformConfig(true);
  const livekitConfigured = Boolean(cfg.livekitUrl && cfg.livekitApiKey && cfg.livekitApiSecret);
  const turnConfigured = Boolean(cfg.turnUrl);

  if (!livekitConfigured) {
    return {
      ok: true,
      provider: 'direct_webrtc',
      status: 'saved',
      livekitConfigured: false,
      turnConfigured,
      message: turnConfigured
        ? 'Direct WebRTC signaling active with custom TURN relay configured. Add LiveKit SFU credentials for large-class (15+) scaling and cloud recording.'
        : 'Direct WebRTC signaling active (STUN only). Add LiveKit SFU credentials for large-class scaling, simulcast, and server-side recording.',
    };
  }

  try {
    const client = new RoomServiceClient(
      toHttpUrlFromWs(cfg.livekitUrl),
      cfg.livekitApiKey,
      cfg.livekitApiSecret
    );
    const rooms = await client.listRooms();
    return {
      ok: true,
      provider: 'livekit',
      status: 'active',
      livekitConfigured: true,
      turnConfigured,
      roomsCount: rooms.length,
      message: `LiveKit SFU connected successfully. ${rooms.length} active room(s) reported.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      provider: 'livekit',
      status: 'invalid',
      livekitConfigured: true,
      turnConfigured,
      message: err?.message || 'Unable to connect to LiveKit SFU endpoint. Check URL, API Key, and API Secret.',
    };
  }
}

export async function getVcSchoolSettings(schoolId: string): Promise<VcSchoolSettings> {
  const platform = await loadVcPlatformConfig();
  const row = await dbQueryOne<any>(
    `SELECT * FROM vc_school_settings WHERE school_id = ?`,
    [schoolId]
  ).catch(() => null);

  if (!row) {
    return {
      schoolId,
      isEnabled: platform.globalEnabled,
      planAllowsVc: true,
      nurseryEnabled: platform.nurseryEnabledGlobal,
      primaryEnabled: platform.primaryEnabledGlobal,
      secondaryEnabled: platform.secondaryEnabledGlobal,
      maxParticipants: platform.defaultMaxParticipants,
      maxDurationMinutes: platform.defaultMaxDurationMinutes,
      maxConcurrentRooms: platform.defaultMaxConcurrentRooms,
      recordingEnabled: platform.defaultRecordingEnabled,
      recordingRetentionDays: platform.defaultRetentionDays,
      requireGuardianConsent: platform.defaultRequireGuardianConsent,
      defaultWaitingRoom: platform.defaultWaitingRoom,
      defaultChatEnabled: platform.chatEnabledGlobal,
      defaultBandwidthMode: platform.defaultBandwidthMode,
      defaultLanguage: platform.defaultLanguage,
      minAttendanceMinutes: 15,
      minAttendancePercent: 50,
      allowStudentCameras: true,
      allowStudentScreenShare: false,
      allowParentAssistedJoin: true,
    };
  }

  return {
    schoolId,
    isEnabled: Boolean(row.is_enabled),
    planAllowsVc: Boolean(row.plan_allows_vc),
    nurseryEnabled: Boolean(row.nursery_enabled),
    primaryEnabled: Boolean(row.primary_enabled),
    secondaryEnabled: Boolean(row.secondary_enabled),
    maxParticipants: Math.max(2, Number(row.max_participants) || platform.defaultMaxParticipants),
    maxDurationMinutes: Math.max(15, Number(row.max_duration_minutes) || platform.defaultMaxDurationMinutes),
    maxConcurrentRooms: Math.max(1, Number(row.max_concurrent_rooms) || platform.defaultMaxConcurrentRooms),
    recordingEnabled: Boolean(row.recording_enabled),
    recordingRetentionDays: Math.max(7, Number(row.recording_retention_days) || platform.defaultRetentionDays),
    requireGuardianConsent: Boolean(row.require_guardian_consent),
    defaultWaitingRoom: Boolean(row.default_waiting_room),
    defaultChatEnabled: Boolean(row.default_chat_enabled),
    defaultBandwidthMode: (['standard', 'low', 'audio_only'].includes(row.default_bandwidth_mode)
      ? row.default_bandwidth_mode
      : 'low') as VcBandwidthMode,
    defaultLanguage: (['en', 'fr', 'bilingual'].includes(row.default_language)
      ? row.default_language
      : 'bilingual') as 'en' | 'fr' | 'bilingual',
    minAttendanceMinutes: Math.max(1, Number(row.min_attendance_minutes) || 15),
    minAttendancePercent: Math.max(5, Math.min(100, Number(row.min_attendance_percent) || 50)),
    allowStudentCameras: Boolean(row.allow_student_cameras),
    allowStudentScreenShare: Boolean(row.allow_student_screen_share),
    allowParentAssistedJoin: Boolean(row.allow_parent_assisted_join),
  };
}

export async function upsertVcSchoolSettings(
  schoolId: string,
  payload: Partial<VcSchoolSettings>,
  actor: string,
  isPlatformSuperAdmin: boolean
): Promise<VcSchoolSettings> {
  const cur = await getVcSchoolSettings(schoolId);
  const platform = await loadVcPlatformConfig();
  const next: VcSchoolSettings = {
    schoolId,
    isEnabled: payload.isEnabled !== undefined ? Boolean(payload.isEnabled) : cur.isEnabled,
    // Only Platform Super Admin may grant/revoke plan-level subscription entitlement
    planAllowsVc:
      isPlatformSuperAdmin && payload.planAllowsVc !== undefined
        ? Boolean(payload.planAllowsVc)
        : cur.planAllowsVc,
    nurseryEnabled: payload.nurseryEnabled !== undefined ? Boolean(payload.nurseryEnabled) : cur.nurseryEnabled,
    primaryEnabled: payload.primaryEnabled !== undefined ? Boolean(payload.primaryEnabled) : cur.primaryEnabled,
    secondaryEnabled: payload.secondaryEnabled !== undefined ? Boolean(payload.secondaryEnabled) : cur.secondaryEnabled,
    maxParticipants: Math.min(
      platform.defaultMaxParticipants,
      Math.max(2, Number(payload.maxParticipants ?? cur.maxParticipants) || cur.maxParticipants)
    ),
    maxDurationMinutes: Math.min(
      platform.defaultMaxDurationMinutes,
      Math.max(15, Number(payload.maxDurationMinutes ?? cur.maxDurationMinutes) || cur.maxDurationMinutes)
    ),
    maxConcurrentRooms: isPlatformSuperAdmin
      ? Math.max(1, Math.min(200, Number(payload.maxConcurrentRooms ?? cur.maxConcurrentRooms) || cur.maxConcurrentRooms))
      : Math.min(
          cur.maxConcurrentRooms,
          Math.max(1, Number(payload.maxConcurrentRooms ?? cur.maxConcurrentRooms) || cur.maxConcurrentRooms)
        ),
    recordingEnabled: payload.recordingEnabled !== undefined ? Boolean(payload.recordingEnabled) : cur.recordingEnabled,
    recordingRetentionDays: Math.max(7, Math.min(3650, Number(payload.recordingRetentionDays ?? cur.recordingRetentionDays) || 90)),
    requireGuardianConsent:
      payload.requireGuardianConsent !== undefined ? Boolean(payload.requireGuardianConsent) : cur.requireGuardianConsent,
    defaultWaitingRoom: payload.defaultWaitingRoom !== undefined ? Boolean(payload.defaultWaitingRoom) : cur.defaultWaitingRoom,
    defaultChatEnabled: payload.defaultChatEnabled !== undefined ? Boolean(payload.defaultChatEnabled) : cur.defaultChatEnabled,
    defaultBandwidthMode:
      payload.defaultBandwidthMode && ['standard', 'low', 'audio_only'].includes(payload.defaultBandwidthMode)
        ? payload.defaultBandwidthMode
        : cur.defaultBandwidthMode,
    defaultLanguage:
      payload.defaultLanguage && ['en', 'fr', 'bilingual'].includes(payload.defaultLanguage)
        ? payload.defaultLanguage
        : cur.defaultLanguage,
    minAttendanceMinutes: Math.max(1, Number(payload.minAttendanceMinutes ?? cur.minAttendanceMinutes) || 15),
    minAttendancePercent: Math.max(5, Math.min(100, Number(payload.minAttendancePercent ?? cur.minAttendancePercent) || 50)),
    allowStudentCameras:
      payload.allowStudentCameras !== undefined ? Boolean(payload.allowStudentCameras) : cur.allowStudentCameras,
    allowStudentScreenShare:
      payload.allowStudentScreenShare !== undefined ? Boolean(payload.allowStudentScreenShare) : cur.allowStudentScreenShare,
    allowParentAssistedJoin:
      payload.allowParentAssistedJoin !== undefined ? Boolean(payload.allowParentAssistedJoin) : cur.allowParentAssistedJoin,
  };

  const now = new Date().toISOString();
  await dbExecute(
    `INSERT INTO vc_school_settings (
      school_id, is_enabled, plan_allows_vc, nursery_enabled, primary_enabled, secondary_enabled,
      max_participants, max_duration_minutes, max_concurrent_rooms, recording_enabled, recording_retention_days,
      require_guardian_consent, default_waiting_room, default_chat_enabled, default_bandwidth_mode, default_language,
      min_attendance_minutes, min_attendance_percent, allow_student_cameras, allow_student_screen_share,
      allow_parent_assisted_join, updated_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (school_id) DO UPDATE SET
      is_enabled = excluded.is_enabled,
      plan_allows_vc = excluded.plan_allows_vc,
      nursery_enabled = excluded.nursery_enabled,
      primary_enabled = excluded.primary_enabled,
      secondary_enabled = excluded.secondary_enabled,
      max_participants = excluded.max_participants,
      max_duration_minutes = excluded.max_duration_minutes,
      max_concurrent_rooms = excluded.max_concurrent_rooms,
      recording_enabled = excluded.recording_enabled,
      recording_retention_days = excluded.recording_retention_days,
      require_guardian_consent = excluded.require_guardian_consent,
      default_waiting_room = excluded.default_waiting_room,
      default_chat_enabled = excluded.default_chat_enabled,
      default_bandwidth_mode = excluded.default_bandwidth_mode,
      default_language = excluded.default_language,
      min_attendance_minutes = excluded.min_attendance_minutes,
      min_attendance_percent = excluded.min_attendance_percent,
      allow_student_cameras = excluded.allow_student_cameras,
      allow_student_screen_share = excluded.allow_student_screen_share,
      allow_parent_assisted_join = excluded.allow_parent_assisted_join,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at`,
    [
      next.schoolId,
      next.isEnabled ? 1 : 0,
      next.planAllowsVc ? 1 : 0,
      next.nurseryEnabled ? 1 : 0,
      next.primaryEnabled ? 1 : 0,
      next.secondaryEnabled ? 1 : 0,
      next.maxParticipants,
      next.maxDurationMinutes,
      next.maxConcurrentRooms,
      next.recordingEnabled ? 1 : 0,
      next.recordingRetentionDays,
      next.requireGuardianConsent ? 1 : 0,
      next.defaultWaitingRoom ? 1 : 0,
      next.defaultChatEnabled ? 1 : 0,
      next.defaultBandwidthMode,
      next.defaultLanguage,
      next.minAttendanceMinutes,
      next.minAttendancePercent,
      next.allowStudentCameras ? 1 : 0,
      next.allowStudentScreenShare ? 1 : 0,
      next.allowParentAssistedJoin ? 1 : 0,
      actor,
      now,
    ]
  );
  return next;
}

export async function mintLivekitParticipantToken(opts: {
  roomName: string;
  identity: string;
  name: string;
  metadata?: Record<string, any>;
  isHostOrModerator: boolean;
  canPublishAudio: boolean;
  canPublishVideo: boolean;
  canPublishScreen: boolean;
  ttlSeconds?: number;
}): Promise<{ token: string; serverUrl: string; expiresAt: string } | null> {
  const cfg = await loadVcPlatformConfig();
  if (!cfg.livekitUrl || !cfg.livekitApiKey || !cfg.livekitApiSecret || cfg.provider !== 'livekit') {
    return null;
  }
  const ttl = Math.max(300, Math.min(14400, opts.ttlSeconds || 3600));
  const at = new AccessToken(cfg.livekitApiKey, cfg.livekitApiSecret, {
    identity: opts.identity,
    name: opts.name,
    ttl,
    metadata: opts.metadata ? JSON.stringify(opts.metadata) : undefined,
  });
  at.addGrant({
    roomJoin: true,
    room: opts.roomName,
    canSubscribe: true,
    canPublish: opts.canPublishAudio || opts.canPublishVideo || opts.canPublishScreen,
    canPublishData: true,
    roomAdmin: opts.isHostOrModerator,
    roomRecord: opts.isHostOrModerator,
  });
  const token = await at.toJwt();
  return {
    token,
    serverUrl: cfg.livekitUrl,
    expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
  };
}

export async function livekitMuteParticipant(
  roomName: string,
  identity: string,
  muted: boolean
): Promise<boolean> {
  const cfg = await loadVcPlatformConfig();
  if (!cfg.livekitUrl || !cfg.livekitApiKey || !cfg.livekitApiSecret || cfg.provider !== 'livekit') {
    return false;
  }
  try {
    const client = new RoomServiceClient(
      toHttpUrlFromWs(cfg.livekitUrl),
      cfg.livekitApiKey,
      cfg.livekitApiSecret
    );
    const info = await client.getParticipant(roomName, identity).catch(() => null);
    if (!info) return false;
    for (const track of info.tracks || []) {
      if (track.source === 2 || String(track.type).toLowerCase().includes('audio')) {
        await client.mutePublishedTrack(roomName, identity, track.sid, muted);
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function livekitRemoveParticipant(roomName: string, identity: string): Promise<boolean> {
  const cfg = await loadVcPlatformConfig();
  if (!cfg.livekitUrl || !cfg.livekitApiKey || !cfg.livekitApiSecret || cfg.provider !== 'livekit') {
    return false;
  }
  try {
    const client = new RoomServiceClient(
      toHttpUrlFromWs(cfg.livekitUrl),
      cfg.livekitApiKey,
      cfg.livekitApiSecret
    );
    await client.removeParticipant(roomName, identity);
    return true;
  } catch {
    return false;
  }
}

export async function livekitDeleteRoom(roomName: string): Promise<boolean> {
  const cfg = await loadVcPlatformConfig();
  if (!cfg.livekitUrl || !cfg.livekitApiKey || !cfg.livekitApiSecret || !roomName) {
    return false;
  }
  try {
    const client = new RoomServiceClient(
      toHttpUrlFromWs(cfg.livekitUrl),
      cfg.livekitApiKey,
      cfg.livekitApiSecret
    );
    await client.deleteRoom(roomName);
    return true;
  } catch {
    return false;
  }
}

export async function livekitStartRecording(roomName: string): Promise<{ egressId?: string; error?: string }> {
  const cfg = await loadVcPlatformConfig();
  if (!cfg.livekitUrl || !cfg.livekitApiKey || !cfg.livekitApiSecret || cfg.provider !== 'livekit') {
    return {
      error:
        'LiveKit SFU cloud recording is not configured yet. Configure LiveKit URL, API Key, and API Secret in Super Admin Virtual Classroom Settings to record lessons to cloud storage.',
    };
  }
  try {
    const egress = new EgressClient(
      toHttpUrlFromWs(cfg.livekitUrl),
      cfg.livekitApiKey,
      cfg.livekitApiSecret
    );
    const info = await egress.startRoomCompositeEgress(roomName, {
      file: {
        filepath: `virtual-classroom/${roomName}_${Date.now()}.mp4`,
      } as any,
    });
    return { egressId: info.egressId };
  } catch (err: any) {
    return { error: err?.message || 'LiveKit Egress service unavailable or rejected recording request.' };
  }
}

export async function livekitStopRecording(egressId: string): Promise<{ ok: boolean; error?: string }> {
  const cfg = await loadVcPlatformConfig();
  if (!cfg.livekitUrl || !cfg.livekitApiKey || !cfg.livekitApiSecret || !egressId) {
    return { ok: false, error: 'No active LiveKit recording egress found.' };
  }
  try {
    const egress = new EgressClient(
      toHttpUrlFromWs(cfg.livekitUrl),
      cfg.livekitApiKey,
      cfg.livekitApiSecret
    );
    await egress.stopEgress(egressId);
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to stop recording egress.' };
  }
}

export function getIceServersConfig(cfg: VcPlatformConfig): Array<{ urls: string | string[]; username?: string; credential?: string }> {
  const list: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: cfg.stunUrls.length > 0 ? cfg.stunUrls : DEFAULT_STUN_URLS },
  ];
  if (cfg.turnUrl) {
    list.push({
      urls: cfg.turnUrl,
      username: cfg.turnUsername || undefined,
      credential: cfg.turnCredential || undefined,
    });
  }
  return list;
}

export function generateOpaqueRoomName(schoolId: string): string {
  const clean = String(schoolId || 'sch').replace(/[^a-zA-Z0-9]/g, '').slice(0, 10);
  return `krrvc_${clean}_${crypto.randomBytes(10).toString('hex')}`;
}

export function generateJoinCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

export function computeAttendanceStatus(opts: {
  totalDurationSeconds: number;
  minAttendanceMinutes: number;
  lateJoin: boolean;
}): 'present' | 'late' | 'partial' | 'absent' {
  const mins = opts.totalDurationSeconds / 60;
  if (opts.totalDurationSeconds <= 0) return 'absent';
  if (mins >= opts.minAttendanceMinutes) {
    return opts.lateJoin ? 'late' : 'present';
  }
  return 'partial';
}

export async function logVcAudit(opts: {
  schoolId: string;
  sessionId?: string;
  actorUserId?: string;
  actorName?: string;
  action: string;
  targetUserId?: string;
  details?: Record<string, any>;
}): Promise<void> {
  const id = `vca_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  await dbExecute(
    `INSERT INTO vc_audit_logs (id, school_id, session_id, actor_user_id, actor_name, action, target_user_id, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      opts.schoolId,
      opts.sessionId || '',
      opts.actorUserId || '',
      opts.actorName || '',
      opts.action,
      opts.targetUserId || '',
      JSON.stringify(opts.details || {}),
      new Date().toISOString(),
    ]
  ).catch(() => {});
}

export const VC_ADMIN_ROLES = new Set([
  'super_admin',
  'school_admin',
  'school_proprietor',
  'principal',
  'vice_principal',
  'head_teacher',
  'academic_coordinator',
  'nursery_coordinator',
  'primary_coordinator',
]);

export const VC_TEACHER_ROLES = new Set([
  'teacher',
  'nursery_teacher',
  'primary_teacher',
  'secondary_teacher',
  'class_teacher',
  'subject_teacher',
  'hod',
  ...VC_ADMIN_ROLES,
]);

export async function resolveUserStudentIds(schoolId: string, user: any): Promise<string[]> {
  const role = String(user?.role || user?.duty_post_code || '').toLowerCase();
  const ids = new Set<string>();
  if (role === 'student') {
    const byUser = await dbQueryAll<{ id: string }>(
      `SELECT id FROM students WHERE school_id = ? AND (user_id = ? OR LOWER(email) = LOWER(?))`,
      [schoolId, user.id, user.email || '']
    ).catch(() => []);
    for (const r of byUser) ids.add(r.id);
    if (user.linked_student_id) ids.add(String(user.linked_student_id));
  }
  if (role === 'parent' || role === 'guardian') {
    const byGuardian = await dbQueryAll<{ student_id: string }>(
      `SELECT DISTINCT sg.student_id
       FROM student_guardians sg
       JOIN guardians g ON g.id = sg.guardian_id
       WHERE g.school_id = ? AND (g.user_id = ? OR LOWER(g.email) = LOWER(?))`,
      [schoolId, user.id, user.email || '']
    ).catch(() => []);
    for (const r of byGuardian) ids.add(r.student_id);
    if (user.linked_student_id) ids.add(String(user.linked_student_id));
  }
  return Array.from(ids);
}

export async function getSessionAuthorizedRole(
  session: any,
  user: any,
  schoolId: string,
  isPlatformSuperAdmin: boolean
): Promise<'host' | 'co_teacher' | 'student' | 'observer' | null> {
  if (!session) return null;
  if (isPlatformSuperAdmin) return 'host';
  if (session.school_id !== schoolId) return null;

  const role = String(user?.duty_post_code || user?.role || '').toLowerCase();
  if (session.teacher_user_id === user.id) return 'host';

  const coTeachers = safeJsonParse<string[]>(session.co_teacher_user_ids_json, []);
  if (coTeachers.includes(user.id)) return 'co_teacher';

  if (VC_ADMIN_ROLES.has(role)) return 'host';

  const invitedStudents = safeJsonParse<string[]>(session.invited_student_ids_json, []);
  const myStudentIds = await resolveUserStudentIds(schoolId, user);

  if (role === 'student') {
    if (session.room_type === 'student_study') return 'student';
    if (invitedStudents.length === 0) return 'student';
    if (invitedStudents.includes(user.id) || myStudentIds.some((id) => invitedStudents.includes(id))) {
      return 'student';
    }
    // Check if enrolled in the session's class/section
    if (session.class_level_id || session.class_section_id) {
      const stu = await dbQueryOne<{ id: string }>(
        `SELECT s.id FROM students s
         LEFT JOIN enrollments e ON e.student_id = s.id AND e.status = 'active'
         WHERE s.school_id = ? AND (s.user_id = ? OR LOWER(s.email) = LOWER(?))
           AND (
             (? != '' AND (e.class_section_id = ? OR s.class_section_id = ?))
             OR (? = '' AND ? != '' AND (e.class_level_id = ? OR s.class_level_id = ?))
           )
         LIMIT 1`,
        [
          schoolId,
          user.id,
          user.email || '',
          session.class_section_id || '',
          session.class_section_id || '',
          session.class_section_id || '',
          session.class_section_id || '',
          session.class_level_id || '',
          session.class_level_id || '',
          session.class_level_id || '',
        ]
      ).catch(() => null);
      if (stu) return 'student';
    }
    return null;
  }

  if (role === 'parent' || role === 'guardian') {
    const settings = await getVcSchoolSettings(schoolId);
    if (!settings.allowParentAssistedJoin) return null;
    if (myStudentIds.length === 0) return null;
    if (session.education_level_code === 'nursery' || invitedStudents.some((id) => myStudentIds.includes(id))) {
      return 'observer';
    }
    return null;
  }

  // Other teachers at the same school only if co-teacher (already checked)
  return null;
}
