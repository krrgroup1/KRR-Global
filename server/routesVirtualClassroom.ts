import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import PDFDocument from 'pdfkit';
import { dbExecute, dbQueryAll, dbQueryOne } from './db.ts';
import { requireAuth, requirePasswordChanged, requirePlatformSuperAdmin } from './routes.ts';
import { storeFileUnified, getSignedOrLocalAccess } from './services/storageRouter.ts';
import { sendTransactionalEmail } from './services/emailService.ts';
import {
  computeAttendanceStatus,
  generateJoinCode,
  generateOpaqueRoomName,
  getIceServersConfig,
  getSessionAuthorizedRole,
  getVcSchoolSettings,
  livekitDeleteRoom,
  livekitMuteParticipant,
  livekitRemoveParticipant,
  livekitStartRecording,
  livekitStopRecording,
  loadVcPlatformConfig,
  logVcAudit,
  mintLivekitParticipantToken,
  resolveUserStudentIds,
  sanitizeVcPlatformConfigForClient,
  saveVcPlatformConfig,
  syncEnvLivekitToDbIfPresent,
  testVcProviderConnection,
  upsertVcSchoolSettings,
  VC_ADMIN_ROLES,
  VC_TEACHER_ROLES,
} from './services/virtualClassroomService.ts';
import {
  broadcastToSession,
  getOnlineUsersInSession,
  markUserRemovedInSession,
  markUsersAdmittedInSession,
  registerSseClient,
} from './services/vcRealtimeHub.ts';

function safeJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getUserRole(req: Request): string {
  return String(req.auth?.user?.duty_post_code || req.auth?.user?.role || '').toLowerCase();
}

function isSchoolAdmin(req: Request): boolean {
  return Boolean(req.auth?.isPlatformSuperAdmin || VC_ADMIN_ROLES.has(getUserRole(req)));
}

function isTeacherOrAdmin(req: Request): boolean {
  return Boolean(req.auth?.isPlatformSuperAdmin || VC_TEACHER_ROLES.has(getUserRole(req)));
}

function isHostRole(role: string | null): boolean {
  return role === 'host' || role === 'co_teacher';
}

function resolveSchoolId(req: Request): string {
  const requested = String(req.query.schoolId || req.body?.schoolId || '').trim();
  if (req.auth?.isPlatformSuperAdmin && requested) return requested;
  return req.auth!.schoolId;
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * Resolves all invited student IDs (both students.id and students.user_id) plus
 * active students enrolled in the target class/section, and writes targeted
 * in-app notifications using the real `notifications` table columns.
 */
async function notifyInvitedStudents(
  sess: any,
  actorName: string,
  kind: 'scheduled' | 'started' | 'resumed'
): Promise<number> {
  if (!sess?.school_id) return 0;
  try {
    const invitedIds = safeJson<string[]>(sess.invited_student_ids_json, []).filter(Boolean);
    const targetUserIds = new Set<string>();
    const studentRowIds = new Set<string>();

    // 1. Resolve explicitly selected/invited student IDs (could be students.id OR users.id)
    if (invitedIds.length > 0) {
      const slice = invitedIds.slice(0, 400);
      const ph = slice.map(() => '?').join(', ');
      const matchedStudents = await dbQueryAll<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM students WHERE school_id = ? AND (id IN (${ph}) OR user_id IN (${ph}))`,
        [sess.school_id, ...slice, ...slice]
      ).catch(() => []);
      for (const s of matchedStudents) {
        if (s.id) studentRowIds.add(s.id);
        if (s.user_id) targetUserIds.add(s.user_id);
      }
      const matchedUsers = await dbQueryAll<{ id: string }>(
        `SELECT id FROM users WHERE school_id = ? AND status = 'active' AND id IN (${ph})`,
        [sess.school_id, ...slice]
      ).catch(() => []);
      for (const u of matchedUsers) {
        if (u.id) targetUserIds.add(u.id);
      }
    }

    // 2. Also include active students enrolled in the selected class/section (for official classes)
    if (sess.room_type !== 'student_study' && (sess.class_section_id || sess.class_level_id)) {
      const enrolled = await dbQueryAll<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM students
         WHERE school_id = ? AND status = 'active'
           AND ((? != '' AND class_section_id = ?) OR (? = '' AND ? != '' AND class_level_id = ?))
         LIMIT 500`,
        [
          sess.school_id,
          sess.class_section_id || '',
          sess.class_section_id || '',
          sess.class_section_id || '',
          sess.class_level_id || '',
          sess.class_level_id || '',
        ]
      ).catch(() => []);
      for (const s of enrolled) {
        if (s.id) studentRowIds.add(s.id);
        if (s.user_id) targetUserIds.add(s.user_id);
      }
    }

    // Don't notify the teacher who triggered it
    if (sess.teacher_user_id) targetUserIds.delete(sess.teacher_user_id);

    const nowIso = new Date().toISOString();
    const classLabel = [sess.subject_name, sess.class_level_name, sess.class_section_name]
      .filter(Boolean)
      .join(' · ');
    const isLive = kind === 'started' || kind === 'resumed';
    const title = isLive
      ? `LIVE NOW: ${sess.title} / EN DIRECT : ${sess.title}`
      : `Class Scheduled: ${sess.title} / Cours planifié : ${sess.title}`;
    const message = isLive
      ? `${actorName} has started "${sess.title}"${classLabel ? ` (${classLabel})` : ''}. Open Virtual Classroom now to join! / ${actorName} a démarré le cours. Ouvrez la Classe Virtuelle pour rejoindre.`
      : `${actorName} scheduled "${sess.title}"${classLabel ? ` (${classLabel})` : ''}. Join code: ${sess.join_code || ''}`;

    let sentCount = 0;
    const targetList = Array.from(targetUserIds).slice(0, 500);
    for (const uid of targetList) {
      const notifId = `ntf_vc_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, ?, 'student', ?, ?, 'virtual_classroom', 0, ?)`,
        [notifId, sess.school_id, uid, title, message, nowIso]
      ).catch(() => {});
      sentCount++;
    }

    // Also notify a broad student role fallback when a school-wide room has no explicit students
    if (sentCount === 0 && sess.room_type !== 'student_study') {
      const notifId = `ntf_vc_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, NULL, 'student', ?, ?, 'virtual_classroom', 0, ?)`,
        [notifId, sess.school_id, title, message, nowIso]
      ).catch(() => {});
      sentCount++;
    }

    // When a class starts live, also insert a lightweight alert for parents/guardians of invited students
    if (isLive && studentRowIds.size > 0) {
      const sIds = Array.from(studentRowIds).slice(0, 300);
      const ph = sIds.map(() => '?').join(', ');
      const guardianLinks = await dbQueryAll<{ guardian_user_id: string }>(
        `SELECT DISTINCT guardian_user_id FROM student_guardians WHERE school_id = ? AND student_id IN (${ph}) AND guardian_user_id IS NOT NULL`,
        [sess.school_id, ...sIds]
      ).catch(() => []);
      for (const g of guardianLinks) {
        if (!g.guardian_user_id) continue;
        const notifId = `ntf_vcg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        await dbExecute(
          `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
           VALUES (?, ?, ?, 'guardian', ?, ?, 'virtual_classroom', 0, ?)`,
          [notifId, sess.school_id, g.guardian_user_id, title, message, nowIso]
        ).catch(() => {});
      }
    }

    return sentCount;
  } catch {
    return 0;
  }
}

function mapSessionRow(row: any) {
  return {
    id: row.id,
    schoolId: row.school_id,
    academicYearId: row.academic_year_id || '',
    periodId: row.period_id || '',
    educationLevelCode: row.education_level_code || 'secondary',
    classLevelId: row.class_level_id || '',
    classLevelName: row.class_level_name || '',
    classSectionId: row.class_section_id || '',
    classSectionName: row.class_section_name || '',
    subjectId: row.subject_id || '',
    subjectName: row.subject_name || '',
    learningAreaId: row.learning_area_id || '',
    teacherUserId: row.teacher_user_id,
    teacherStaffId: row.teacher_staff_id || '',
    teacherName: row.teacher_name || '',
    coTeacherUserIds: safeJson<string[]>(row.co_teacher_user_ids_json, []),
    invitedStudentIds: safeJson<string[]>(row.invited_student_ids_json, []),
    title: row.title,
    description: row.description || '',
    objectives: row.objectives || '',
    requiredMaterials: row.required_materials || '',
    roomName: row.room_name,
    joinCode: row.join_code,
    scheduledStart: row.scheduled_start,
    scheduledEnd: row.scheduled_end,
    actualStartedAt: row.actual_started_at || null,
    actualEndedAt: row.actual_ended_at || null,
    timezone: row.timezone || 'Africa/Douala',
    recurrenceRule: row.recurrence_rule || 'none',
    maxParticipants: Number(row.max_participants) || 100,
    waitingRoomEnabled: Boolean(row.waiting_room_enabled),
    chatEnabled: Boolean(row.chat_enabled),
    studentMicAllowed: Boolean(row.student_mic_allowed),
    studentCamAllowed: Boolean(row.student_cam_allowed),
    studentScreenShareAllowed: Boolean(row.student_screen_share_allowed),
    recordingEnabled: Boolean(row.recording_enabled),
    isLocked: Boolean(row.is_locked),
    bandwidthMode: row.bandwidth_mode || 'low',
    languageMode: row.language_mode || 'bilingual',
    minAttendanceMinutes: Number(row.min_attendance_minutes) || 15,
    reminderMinutesBefore: Number(row.reminder_minutes_before) || 15,
    status: row.status,
    activeStage: row.active_stage || 'video',
    activeBoardPageId: row.active_board_page_id || '',
    whiteboardEditors: safeJson<string[]>(row.whiteboard_editors_json, []),
    boardMode: (['teacher_only', 'collaborative', 'read_only'].includes(String(row.board_mode))
      ? String(row.board_mode)
      : 'teacher_only') as 'teacher_only' | 'collaborative' | 'read_only',
    timerEndAt: row.timer_end_at || null,
    timerLabel: row.timer_label || '',
    pinnedUserId: row.pinned_user_id || '',
    livekitEgressId: row.livekit_egress_id || '',
    roomType: (row.room_type === 'student_study' ? 'student_study' : 'teacher_class') as 'teacher_class' | 'student_study',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const ALLOWED_BG_TYPES = [
  'blank',
  'black',
  'grid',
  'dotted',
  'lined',
  'graph',
  'axis',
  'isometric',
  'tracing',
  'blueprint',
];
const ALLOWED_BOARD_MODES = ['teacher_only', 'collaborative', 'read_only'];

function isSafeHexColor(raw: unknown, fallback: string): string {
  const s = String(raw || '').trim();
  return /^#[0-9a-f]{3,8}$/i.test(s) ? s : fallback;
}

function isSafeAssetUrl(raw: unknown): boolean {
  const s = String(raw || '').trim();
  if (!s) return true;
  if (s.startsWith('data:image/png;base64,') || s.startsWith('data:image/jpeg;base64,') || s.startsWith('data:image/webp;base64,')) {
    return s.length <= 6 * 1024 * 1024;
  }
  if (s.startsWith('/api/')) return true;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function mapPageRow(pg: any) {
  return {
    id: pg.id,
    sessionId: pg.session_id,
    pageIndex: Number(pg.page_index),
    title: pg.title || `Page ${Number(pg.page_index) + 1}`,
    backgroundType: ALLOWED_BG_TYPES.includes(String(pg.background_type)) ? String(pg.background_type) : 'blank',
    backgroundColor: isSafeHexColor(pg.background_color, pg.background_type === 'black' ? '#0f172a' : pg.background_type === 'blueprint' ? '#0f294a' : '#ffffff'),
    gridColor: isSafeHexColor(pg.grid_color, pg.background_type === 'black' ? '#334155' : pg.background_type === 'blueprint' ? '#1e4b85' : '#cbd5e1'),
    backgroundImageUrl: pg.background_image_url || '',
    objects: safeJson<any[]>(pg.objects_json, []),
    version: Number(pg.version) || 1,
    updatedBy: pg.updated_by || '',
    updatedAt: pg.updated_at || '',
  };
}

function isSafeExternalUrl(raw: string): boolean {
  const s = String(raw || '').trim();
  if (!s) return true;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildVirtualClassroomRouter(): Router {
  const router = Router();

  // Persist LiveKit/TURN env credentials into live Neon PostgreSQL once on boot if present
  void syncEnvLivekitToDbIfPresent().catch(() => {});

  // All Virtual Classroom routes require authenticated active account with changed password
  router.use('/vc', requireAuth, requirePasswordChanged);

  // =========================================================================
  // 1. SUPER ADMIN CONFIGURATION & PLATFORM ANALYTICS
  // =========================================================================
  router.get('/vc/admin/config', requirePlatformSuperAdmin, async (_req: Request, res: Response) => {
    const cfg = await loadVcPlatformConfig(true);
    const schools = await dbQueryAll<any>(
      `SELECT id, name, code, city, country FROM schools ORDER BY name ASC`
    ).catch(() => []);
    const schoolSettingsRows = await dbQueryAll<any>(`SELECT * FROM vc_school_settings`).catch(() => []);
    const settingsBySchool = new Map(schoolSettingsRows.map((r) => [r.school_id, r]));

    res.json({
      config: sanitizeVcPlatformConfigForClient(cfg),
      schools: schools.map((s) => {
        const st = settingsBySchool.get(s.id);
        return {
          schoolId: s.id,
          name: s.name,
          code: s.code,
          city: s.city || '',
          isEnabled: st ? Boolean(st.is_enabled) : cfg.globalEnabled,
          planAllowsVc: st ? Boolean(st.plan_allows_vc) : true,
          nurseryEnabled: st ? Boolean(st.nursery_enabled) : cfg.nurseryEnabledGlobal,
          primaryEnabled: st ? Boolean(st.primary_enabled) : cfg.primaryEnabledGlobal,
          secondaryEnabled: st ? Boolean(st.secondary_enabled) : cfg.secondaryEnabledGlobal,
          maxParticipants: st ? Number(st.max_participants) : cfg.defaultMaxParticipants,
          maxDurationMinutes: st ? Number(st.max_duration_minutes) : cfg.defaultMaxDurationMinutes,
          maxConcurrentRooms: st ? Number(st.max_concurrent_rooms) : cfg.defaultMaxConcurrentRooms,
          recordingEnabled: st ? Boolean(st.recording_enabled) : cfg.defaultRecordingEnabled,
          defaultBandwidthMode: st?.default_bandwidth_mode || cfg.defaultBandwidthMode,
        };
      }),
    });
  });

  router.put('/vc/admin/config', requirePlatformSuperAdmin, async (req: Request, res: Response) => {
    try {
      const saved = await saveVcPlatformConfig(req.body || {}, req.auth!.user.email);
      await logVcAudit({
        schoolId: req.auth!.schoolId,
        actorUserId: req.auth!.user.id,
        actorName: req.auth!.user.display_name || req.auth!.user.email,
        action: 'vc_platform_config_updated',
        details: { provider: saved.provider, globalEnabled: saved.globalEnabled },
      });
      res.json({ ok: true, config: sanitizeVcPlatformConfigForClient(saved) });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Unable to save virtual classroom configuration.' });
    }
  });

  router.post('/vc/admin/config/test', requirePlatformSuperAdmin, async (_req: Request, res: Response) => {
    const result = await testVcProviderConnection();
    res.json(result);
  });

  router.post('/vc/admin/config/sync-env', requirePlatformSuperAdmin, async (req: Request, res: Response) => {
    try {
      const syncResult = await syncEnvLivekitToDbIfPresent({
        force: true,
        actorEmail: req.auth!.user.email,
      });
      const testResult = await testVcProviderConnection();
      await logVcAudit({
        schoolId: req.auth!.schoolId,
        actorUserId: req.auth!.user.id,
        actorName: req.auth!.user.display_name || req.auth!.user.email,
        action: 'vc_platform_config_env_synced',
        details: { synced: syncResult.synced, provider: syncResult.config.provider, testOk: testResult.ok },
      });
      res.json({
        ok: syncResult.synced || testResult.ok,
        synced: syncResult.synced,
        message: syncResult.reason,
        config: sanitizeVcPlatformConfigForClient(syncResult.config),
        testResult,
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Failed to sync environment credentials to Neon DB.' });
    }
  });

  router.put('/vc/admin/schools/:schoolId/settings', requirePlatformSuperAdmin, async (req: Request, res: Response) => {
    try {
      const targetSchoolId = String(req.params.schoolId || '').trim();
      const updated = await upsertVcSchoolSettings(
        targetSchoolId,
        req.body || {},
        req.auth!.user.email,
        true
      );
      await logVcAudit({
        schoolId: targetSchoolId,
        actorUserId: req.auth!.user.id,
        actorName: req.auth!.user.display_name || req.auth!.user.email,
        action: 'vc_school_entitlement_updated',
        details: {
          isEnabled: updated.isEnabled,
          planAllowsVc: updated.planAllowsVc,
          maxParticipants: updated.maxParticipants,
        },
      });
      res.json({ ok: true, settings: updated });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to update school virtual classroom settings.' });
    }
  });

  router.get('/vc/admin/analytics', requirePlatformSuperAdmin, async (_req: Request, res: Response) => {
    const [totals, byStatus, byLevel, recTotals, auditLogs] = await Promise.all([
      dbQueryOne<any>(
        `SELECT COUNT(*) AS total_sessions,
                SUM(CASE WHEN status = 'live' THEN 1 ELSE 0 END) AS live_sessions,
                SUM(CASE WHEN status = 'scheduled' THEN 1 ELSE 0 END) AS scheduled_sessions,
                SUM(CASE WHEN status = 'ended' THEN 1 ELSE 0 END) AS ended_sessions,
                SUM(CASE WHEN status = 'canceled' THEN 1 ELSE 0 END) AS canceled_sessions
         FROM vc_sessions`
      ).catch(() => ({})),
      dbQueryAll<any>(`SELECT school_id, status, COUNT(*) AS cnt FROM vc_sessions GROUP BY school_id, status`).catch(() => []),
      dbQueryAll<any>(`SELECT education_level_code, COUNT(*) AS cnt FROM vc_sessions GROUP BY education_level_code`).catch(() => []),
      dbQueryOne<any>(
        `SELECT COUNT(*) AS total_recordings,
                SUM(CASE WHEN status = 'ready' THEN 1 ELSE 0 END) AS ready_recordings,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_recordings
         FROM vc_recordings`
      ).catch(() => ({})),
      dbQueryAll<any>(`SELECT * FROM vc_audit_logs ORDER BY created_at DESC LIMIT 40`).catch(() => []),
    ]);

    res.json({
      totals: {
        totalSessions: Number(totals?.total_sessions || 0),
        liveSessions: Number(totals?.live_sessions || 0),
        scheduledSessions: Number(totals?.scheduled_sessions || 0),
        endedSessions: Number(totals?.ended_sessions || 0),
        canceledSessions: Number(totals?.canceled_sessions || 0),
        totalRecordings: Number(recTotals?.total_recordings || 0),
        readyRecordings: Number(recTotals?.ready_recordings || 0),
        failedRecordings: Number(recTotals?.failed_recordings || 0),
      },
      bySchool: byStatus,
      byLevel,
      auditLogs,
    });
  });

  // =========================================================================
  // 2. SCHOOL ADMIN SETTINGS & ANALYTICS
  // =========================================================================
  router.get('/vc/school/settings', async (req: Request, res: Response) => {
    const schoolId = resolveSchoolId(req);
    const settings = await getVcSchoolSettings(schoolId);
    const platform = await loadVcPlatformConfig();
    res.json({
      settings,
      globalEnabled: platform.globalEnabled,
      provider: platform.provider,
      livekitConfigured: Boolean(platform.livekitUrl && platform.livekitApiKey && platform.livekitApiSecret),
    });
  });

  router.put('/vc/school/settings', async (req: Request, res: Response) => {
    if (!isSchoolAdmin(req)) {
      return res.status(403).json({ error: 'Only school administrators can update virtual classroom policy.' });
    }
    const schoolId = resolveSchoolId(req);
    const updated = await upsertVcSchoolSettings(
      schoolId,
      req.body || {},
      req.auth!.user.email,
      Boolean(req.auth?.isPlatformSuperAdmin)
    );
    await logVcAudit({
      schoolId,
      actorUserId: req.auth!.user.id,
      actorName: req.auth!.user.display_name || req.auth!.user.email,
      action: 'vc_school_settings_updated',
      details: updated,
    });
    res.json({ ok: true, settings: updated });
  });

  router.get('/vc/school/analytics', async (req: Request, res: Response) => {
    if (!isTeacherOrAdmin(req)) {
      return res.status(403).json({ error: 'Unauthorized.' });
    }
    const schoolId = resolveSchoolId(req);
    const [summary, attendanceStats, teacherUsage, submissionsStats, failedRecs] = await Promise.all([
      dbQueryOne<any>(
        `SELECT COUNT(*) AS total_sessions,
                SUM(CASE WHEN status = 'live' THEN 1 ELSE 0 END) AS live_sessions,
                SUM(CASE WHEN status = 'scheduled' THEN 1 ELSE 0 END) AS scheduled_sessions,
                SUM(CASE WHEN status = 'ended' THEN 1 ELSE 0 END) AS ended_sessions,
                SUM(CASE WHEN status = 'canceled' THEN 1 ELSE 0 END) AS canceled_sessions
         FROM vc_sessions WHERE school_id = ?`,
        [schoolId]
      ).catch(() => ({})),
      dbQueryAll<any>(
        `SELECT attendance_status, COUNT(*) AS cnt FROM vc_participants WHERE school_id = ? AND role_in_room = 'student' GROUP BY attendance_status`,
        [schoolId]
      ).catch(() => []),
      dbQueryAll<any>(
        `SELECT teacher_user_id, teacher_name, COUNT(*) AS sessions_count,
                SUM(CASE WHEN status = 'live' THEN 1 ELSE 0 END) AS live_count,
                SUM(CASE WHEN status = 'ended' THEN 1 ELSE 0 END) AS completed_count
         FROM vc_sessions WHERE school_id = ? GROUP BY teacher_user_id, teacher_name ORDER BY sessions_count DESC LIMIT 30`,
        [schoolId]
      ).catch(() => []),
      dbQueryOne<any>(
        `SELECT COUNT(*) AS total_submissions,
                SUM(CASE WHEN status = 'graded' OR status = 'returned' THEN 1 ELSE 0 END) AS graded_submissions
         FROM vc_assignment_submissions WHERE school_id = ?`,
        [schoolId]
      ).catch(() => ({})),
      dbQueryOne<any>(
        `SELECT COUNT(*) AS total_recordings,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_recordings
         FROM vc_recordings WHERE school_id = ?`,
        [schoolId]
      ).catch(() => ({})),
    ]);

    res.json({
      summary: {
        totalSessions: Number(summary?.total_sessions || 0),
        liveSessions: Number(summary?.live_sessions || 0),
        scheduledSessions: Number(summary?.scheduled_sessions || 0),
        endedSessions: Number(summary?.ended_sessions || 0),
        canceledSessions: Number(summary?.canceled_sessions || 0),
        totalSubmissions: Number(submissionsStats?.total_submissions || 0),
        gradedSubmissions: Number(submissionsStats?.graded_submissions || 0),
        totalRecordings: Number(failedRecs?.total_recordings || 0),
        failedRecordings: Number(failedRecs?.failed_recordings || 0),
      },
      attendanceBreakdown: attendanceStats,
      teacherUsage,
    });
  });

  // =========================================================================
  // 3. USER CONTEXT (CLASSES, SUBJECTS, LEVELS, PROVIDER STATUS)
  // =========================================================================
  router.get('/vc/context', async (req: Request, res: Response) => {
    const schoolId = resolveSchoolId(req);
    const [platform, settings, schoolRow, classLevels, sections, subjects, academicYears, periods] =
      await Promise.all([
        loadVcPlatformConfig(),
        getVcSchoolSettings(schoolId),
        dbQueryOne<any>(`SELECT id, name, code FROM schools WHERE id = ?`, [schoolId]).catch(() => null),
        dbQueryAll<any>(
          `SELECT id, name, education_level_code FROM class_levels WHERE school_id = ? ORDER BY sort_order ASC, name ASC`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT id, class_level_id, name FROM class_sections WHERE school_id = ? ORDER BY name ASC`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT id, name, code, education_level_code FROM subjects WHERE school_id = ? ORDER BY name ASC`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT id, name, is_current FROM academic_years WHERE school_id = ? ORDER BY is_current DESC, start_date DESC`,
          [schoolId]
        ).catch(() => []),
        dbQueryAll<any>(
          `SELECT id, academic_year_id, name, is_current FROM academic_periods WHERE school_id = ? ORDER BY sequence_order ASC, name ASC`,
          [schoolId]
        ).catch(() => []),
      ]);

    const role = getUserRole(req);
    let myStudents: any[] = [];
    let staffList: any[] = [];
    if (isTeacherOrAdmin(req)) {
      myStudents = await dbQueryAll<any>(
        `SELECT id, first_name, last_name, admission_number, class_level_id, class_section_id, education_level_code
         FROM students WHERE school_id = ? AND status = 'active' ORDER BY first_name ASC LIMIT 300`,
        [schoolId]
      ).catch(() => []);
      staffList = await dbQueryAll<any>(
        `SELECT u.id AS user_id, u.display_name, u.email, u.role
         FROM users u WHERE u.school_id = ? AND u.status = 'active' AND u.role IN ('teacher','nursery_teacher','primary_teacher','secondary_teacher','class_teacher','subject_teacher','hod','vice_principal','principal','academic_coordinator')
         ORDER BY u.display_name ASC`,
        [schoolId]
      ).catch(() => []);
    }

    res.json({
      school: schoolRow || { id: schoolId, name: 'School' },
      role,
      isAdmin: isSchoolAdmin(req),
      isTeacher: isTeacherOrAdmin(req),
      platform: {
        globalEnabled: platform.globalEnabled,
        provider: platform.provider,
        livekitConfigured: Boolean(platform.livekitUrl && platform.livekitApiKey && platform.livekitApiSecret),
        turnConfigured: Boolean(platform.turnUrl),
        chatEnabledGlobal: platform.chatEnabledGlobal,
        whiteboardEnabledGlobal: platform.whiteboardEnabledGlobal,
        breakoutEnabledGlobal: platform.breakoutEnabledGlobal,
      },
      settings,
      classLevels,
      sections,
      subjects,
      academicYears,
      periods,
      students: myStudents,
      coTeacherCandidates: staffList,
    });
  });

  // =========================================================================
  // 4. VIRTUAL CLASSROOM SESSIONS CRUD & LIFECYCLE
  // =========================================================================
  router.get('/vc/sessions', async (req: Request, res: Response) => {
    const schoolId = resolveSchoolId(req);
    const statusFilter = String(req.query.status || '').trim();
    const levelFilter = String(req.query.level || '').trim();

    const params: any[] = [schoolId];
    let sql = `SELECT * FROM vc_sessions WHERE school_id = ?`;
    if (statusFilter) {
      sql += ` AND status = ?`;
      params.push(statusFilter);
    }
    if (levelFilter) {
      sql += ` AND education_level_code = ?`;
      params.push(levelFilter);
    }
    sql += ` ORDER BY CASE status WHEN 'live' THEN 0 WHEN 'paused' THEN 1 WHEN 'scheduled' THEN 2 WHEN 'ended' THEN 3 ELSE 4 END, scheduled_start DESC LIMIT 200`;

    const rows = await dbQueryAll<any>(sql, params).catch(() => []);
    const result: any[] = [];

    for (const row of rows) {
      const roleInRoom = await getSessionAuthorizedRole(
        row,
        req.auth!.user,
        schoolId,
        Boolean(req.auth?.isPlatformSuperAdmin)
      );
      if (!roleInRoom) continue;

      const counts = await dbQueryOne<any>(
        `SELECT COUNT(*) AS total_participants,
                SUM(CASE WHEN is_online = 1 THEN 1 ELSE 0 END) AS online_count,
                SUM(CASE WHEN admission_status = 'waiting' THEN 1 ELSE 0 END) AS waiting_count
         FROM vc_participants WHERE session_id = ?`,
        [row.id]
      ).catch(() => ({}));

      result.push({
        ...mapSessionRow(row),
        myRoleInRoom: roleInRoom,
        totalParticipants: Number(counts?.total_participants || 0),
        onlineCount: Number(counts?.online_count || 0),
        waitingCount: Number(counts?.waiting_count || 0),
      });
    }

    res.json({ sessions: result });
  });

  router.post('/vc/sessions', async (req: Request, res: Response) => {
    const body = req.body || {};
    const requestedRoomType: 'teacher_class' | 'student_study' =
      String(body.roomType || '').trim() === 'student_study' ? 'student_study' : 'teacher_class';
    const userRole = getUserRole(req);
    const isStudentUser = userRole === 'student';

    if (!isTeacherOrAdmin(req)) {
      if (!(isStudentUser && requestedRoomType === 'student_study')) {
        return res.status(403).json({ error: 'Only authorized teachers or administrators can create official classes. Students may start peer study rooms.' });
      }
    }
    const effectiveRoomType: 'teacher_class' | 'student_study' =
      isStudentUser && !isTeacherOrAdmin(req) ? 'student_study' : requestedRoomType;
    const isStudentStudyRoom = effectiveRoomType === 'student_study';

    const schoolId = resolveSchoolId(req);
    const platform = await loadVcPlatformConfig();
    const settings = await getVcSchoolSettings(schoolId);

    if (!platform.globalEnabled && !req.auth?.isPlatformSuperAdmin) {
      return res.status(403).json({ error: 'Virtual Classroom is currently disabled globally by the Platform Super Administrator.' });
    }
    if (!settings.planAllowsVc && !req.auth?.isPlatformSuperAdmin) {
      return res.status(403).json({ error: 'Your school subscription plan does not currently include Virtual Classroom access.' });
    }
    if (!settings.isEnabled && !req.auth?.isPlatformSuperAdmin) {
      return res.status(403).json({ error: 'Virtual Classroom is disabled for your school. Contact your school administrator.' });
    }

    const title = String(body.title || '').trim();
    if (!title) return res.status(400).json({ error: isStudentStudyRoom ? 'Study room title is required.' : 'Lesson title is required.' });

    const levelCode = ['nursery', 'primary', 'secondary'].includes(String(body.educationLevelCode))
      ? String(body.educationLevelCode)
      : 'secondary';
    if (
      (levelCode === 'nursery' && (!settings.nurseryEnabled || !platform.nurseryEnabledGlobal)) ||
      (levelCode === 'primary' && (!settings.primaryEnabled || !platform.primaryEnabledGlobal)) ||
      (levelCode === 'secondary' && (!settings.secondaryEnabled || !platform.secondaryEnabledGlobal))
    ) {
      return res.status(403).json({ error: `Virtual Classroom is currently disabled for the ${levelCode} education level.` });
    }

    const startNow = Boolean(body.startNow || body.startImmediately);
    const now = new Date();
    const scheduledStart = startNow
      ? now.toISOString()
      : new Date(body.scheduledStart || now.toISOString()).toISOString();
    const scheduledEnd = startNow
      ? new Date(now.getTime() + Math.min(settings.maxDurationMinutes, Number(body.durationMinutes) || 60) * 60_000).toISOString()
      : new Date(body.scheduledEnd || new Date(scheduledStart).getTime() + 60 * 60_000).toISOString();

    if (startNow) {
      const activeCountRow = await dbQueryOne<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM vc_sessions WHERE school_id = ? AND status IN ('live', 'paused')`,
        [schoolId]
      ).catch(() => ({ cnt: 0 }));
      if (Number(activeCountRow?.cnt || 0) >= settings.maxConcurrentRooms) {
        return res.status(403).json({
          error: `Maximum simultaneous virtual classrooms (${settings.maxConcurrentRooms}) reached for your school.`,
        });
      }
    }

    // Look up class/subject names cleanly if IDs supplied
    let classLevelName = String(body.classLevelName || '').trim();
    if (body.classLevelId && !classLevelName) {
      const cl = await dbQueryOne<{ name: string }>(`SELECT name FROM class_levels WHERE id = ? AND school_id = ?`, [body.classLevelId, schoolId]).catch(() => null);
      if (cl) classLevelName = cl.name;
    }
    let classSectionName = String(body.classSectionName || '').trim();
    if (body.classSectionId && !classSectionName) {
      const cs = await dbQueryOne<{ name: string }>(`SELECT name FROM class_sections WHERE id = ? AND school_id = ?`, [body.classSectionId, schoolId]).catch(() => null);
      if (cs) classSectionName = cs.name;
    }
    let subjectName = String(body.subjectName || '').trim();
    if (body.subjectId && !subjectName) {
      const sb = await dbQueryOne<{ name: string }>(`SELECT name FROM subjects WHERE id = ? AND school_id = ?`, [body.subjectId, schoolId]).catch(() => null);
      if (sb) subjectName = sb.name;
    }

    // Auto-resolve teacher staff record
    const staffRec = await dbQueryOne<{ id: string }>(
      `SELECT id FROM staff WHERE school_id = ? AND (user_id = ? OR LOWER(email) = LOWER(?)) LIMIT 1`,
      [schoolId, req.auth!.user.id, req.auth!.user.email || '']
    ).catch(() => null);

    // Auto-invite students in the assigned class/section for official teacher classes
    // Student peer study rooms stay open to classmates in the school by default
    let invitedStudentIds: string[] = Array.isArray(body.invitedStudentIds)
      ? body.invitedStudentIds.map((id: any) => String(id).trim()).filter(Boolean)
      : [];
    if (!isStudentStudyRoom && invitedStudentIds.length === 0 && (body.classSectionId || body.classLevelId)) {
      const stuRows = await dbQueryAll<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM students WHERE school_id = ? AND status = 'active'
           AND ((? != '' AND class_section_id = ?) OR (? = '' AND ? != '' AND class_level_id = ?))
         LIMIT 500`,
        [
          schoolId,
          body.classSectionId || '',
          body.classSectionId || '',
          body.classSectionId || '',
          body.classLevelId || '',
          body.classLevelId || '',
        ]
      ).catch(() => []);
      invitedStudentIds = stuRows.map((s) => s.user_id || s.id).filter(Boolean);
    }

    const recurrenceRule = ['none', 'weekly'].includes(String(body.recurrenceRule))
      ? String(body.recurrenceRule)
      : 'none';
    const occurrences = recurrenceRule === 'weekly' && !startNow
      ? Math.max(1, Math.min(12, Number(body.recurrenceWeeks) || 4))
      : 1;

    const createdSessions: any[] = [];
    const baseStartMs = new Date(scheduledStart).getTime();
    const baseDurationMs = Math.max(15 * 60_000, new Date(scheduledEnd).getTime() - baseStartMs);
    const maxParticipants = Math.min(
      settings.maxParticipants,
      Math.max(2, Number(body.maxParticipants) || settings.maxParticipants)
    );

    for (let i = 0; i < occurrences; i++) {
      const id = `vcs_${Date.now()}_${i}_${crypto.randomBytes(4).toString('hex')}`;
      const occStart = new Date(baseStartMs + i * 7 * 86_400_000).toISOString();
      const occEnd = new Date(baseStartMs + i * 7 * 86_400_000 + baseDurationMs).toISOString();
      const roomName = generateOpaqueRoomName(schoolId);
      const joinCode = generateJoinCode();
      const nowIso = new Date().toISOString();
      const initialStatus = i === 0 && startNow ? 'live' : 'scheduled';

      await dbExecute(
        `INSERT INTO vc_sessions (
          id, school_id, academic_year_id, period_id, education_level_code,
          class_level_id, class_level_name, class_section_id, class_section_name,
          subject_id, subject_name, learning_area_id,
          teacher_user_id, teacher_staff_id, teacher_name,
          co_teacher_user_ids_json, invited_student_ids_json,
          title, description, objectives, required_materials,
          room_name, join_code, scheduled_start, scheduled_end,
          actual_started_at, timezone, recurrence_rule, max_participants,
          waiting_room_enabled, chat_enabled, student_mic_allowed, student_cam_allowed,
          student_screen_share_allowed, recording_enabled, is_locked,
          bandwidth_mode, language_mode, min_attendance_minutes, reminder_minutes_before,
          status, active_stage, board_mode, room_type, created_at, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'video', ?, ?, ?, ?
        )`,
        [
          id,
          schoolId,
          String(body.academicYearId || ''),
          String(body.periodId || ''),
          levelCode,
          String(body.classLevelId || ''),
          classLevelName,
          String(body.classSectionId || ''),
          classSectionName,
          String(body.subjectId || ''),
          subjectName,
          String(body.learningAreaId || ''),
          req.auth!.user.id,
          staffRec?.id || '',
          req.auth!.user.display_name || req.auth!.user.email,
          JSON.stringify(Array.isArray(body.coTeacherUserIds) ? body.coTeacherUserIds : []),
          JSON.stringify(invitedStudentIds),
          occurrences > 1 ? `${title} (Week ${i + 1})` : title,
          String(body.description || ''),
          String(body.objectives || ''),
          String(body.requiredMaterials || ''),
          roomName,
          joinCode,
          occStart,
          occEnd,
          initialStatus === 'live' ? nowIso : null,
          String(body.timezone || 'Africa/Douala'),
          recurrenceRule,
          maxParticipants,
          isStudentStudyRoom
            ? (body.waitingRoomEnabled === true ? 1 : 0)
            : (body.waitingRoomEnabled !== undefined ? (body.waitingRoomEnabled ? 1 : 0) : (settings.defaultWaitingRoom ? 1 : 0)),
          body.chatEnabled !== undefined ? (body.chatEnabled ? 1 : 0) : (settings.defaultChatEnabled ? 1 : 0),
          isStudentStudyRoom ? 1 : (body.studentMicAllowed !== undefined ? (body.studentMicAllowed ? 1 : 0) : 1),
          isStudentStudyRoom
            ? (body.studentCamAllowed !== false ? 1 : 0)
            : (body.studentCamAllowed !== undefined
                ? (body.studentCamAllowed && settings.allowStudentCameras ? 1 : 0)
                : (settings.allowStudentCameras ? 1 : 0)),
          isStudentStudyRoom
            ? (body.studentScreenShareAllowed !== false ? 1 : 0)
            : (body.studentScreenShareAllowed && settings.allowStudentScreenShare ? 1 : 0),
          body.recordingEnabled && settings.recordingEnabled ? 1 : 0,
          ['standard', 'low', 'audio_only'].includes(String(body.bandwidthMode))
            ? String(body.bandwidthMode)
            : settings.defaultBandwidthMode,
          ['en', 'fr', 'bilingual'].includes(String(body.languageMode))
            ? String(body.languageMode)
            : settings.defaultLanguage,
          Math.max(1, Number(body.minAttendanceMinutes) || settings.minAttendanceMinutes),
          Math.max(0, Number(body.reminderMinutesBefore ?? 15)),
          initialStatus,
          isStudentStudyRoom ? 'collaborative' : 'teacher_only',
          effectiveRoomType,
          nowIso,
          nowIso,
        ]
      );

      // Seed default whiteboard Page 1 in DB immediately
      const pageId = `vcwb_${Date.now()}_${i}_${crypto.randomBytes(3).toString('hex')}`;
      await dbExecute(
        `INSERT INTO vc_whiteboard_pages (id, session_id, school_id, page_index, title, background_type, objects_json, version, updated_by, updated_at)
         VALUES (?, ?, ?, 0, 'Page 1', ?, '[]', 1, ?, ?)`,
        [pageId, id, schoolId, levelCode === 'primary' ? 'lined' : 'blank', req.auth!.user.id, nowIso]
      );
      await dbExecute(`UPDATE vc_sessions SET active_board_page_id = ? WHERE id = ?`, [pageId, id]);

      // Create host participant entry
      await dbExecute(
        `INSERT INTO vc_participants (id, session_id, school_id, user_id, display_name, role_in_room, admission_status, can_draw, can_share_screen, attendance_status, updated_at)
         VALUES (?, ?, ?, ?, ?, 'host', 'admitted', 1, 1, ?, ?)
         ON CONFLICT (session_id, user_id) DO NOTHING`,
        [
          `vcp_${Date.now()}_${i}_${crypto.randomBytes(3).toString('hex')}`,
          id,
          schoolId,
          req.auth!.user.id,
          req.auth!.user.display_name || req.auth!.user.email,
          initialStatus === 'live' ? 'present' : 'absent',
          nowIso,
        ]
      );

      const savedRow = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [id]);
      if (savedRow) createdSessions.push(mapSessionRow(savedRow));
    }

    // Create targeted in-app notifications for all selected/enrolled students (using real schema columns!)
    if (createdSessions[0]) {
      const firstRow = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [createdSessions[0].id]);
      if (firstRow) {
        await notifyInvitedStudents(
          firstRow,
          req.auth!.user.display_name || req.auth!.user.email || 'Teacher',
          startNow ? 'started' : 'scheduled'
        );
      }
    }

    // Optional email notice if SMTP is configured and requested
    if (body.sendEmailReminder && invitedStudentIds.length > 0) {
      const ids = invitedStudentIds.slice(0, 50);
      const ph = ids.map(() => '?').join(', ');
      const recipients = await dbQueryAll<{ email: string }>(
        `SELECT DISTINCT email FROM users WHERE school_id = ? AND email != '' AND id IN (${ph}) LIMIT 50`,
        [schoolId, ...ids]
      ).catch(() => []);
      for (const r of recipients) {
        sendTransactionalEmail({
          to: r.email,
          subject: startNow ? `Live Class Now: ${title}` : `Upcoming Online Class: ${title}`,
          text: `${title}\nTeacher: ${req.auth!.user.display_name}\nStart: ${scheduledStart}\nJoin via your KRR GLOBAL Student Portal.`,
        }).catch(() => {});
      }
    }

    await logVcAudit({
      schoolId,
      sessionId: createdSessions[0]?.id,
      actorUserId: req.auth!.user.id,
      actorName: req.auth!.user.display_name || req.auth!.user.email,
      action: startNow ? 'vc_instant_class_started' : 'vc_session_scheduled',
      details: { count: createdSessions.length, levelCode, title },
    });

    res.status(201).json({
      session: createdSessions[0],
      sessions: createdSessions,
    });
  });

  router.get('/vc/sessions/:id', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Virtual classroom session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'You are not authorized to access this virtual classroom.' });

    const [participants, pages, chat, polls, breakouts, materials, recordings, settings, platform] =
      await Promise.all([
        dbQueryAll<any>(`SELECT * FROM vc_participants WHERE session_id = ? ORDER BY role_in_room ASC, display_name ASC`, [sess.id]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM vc_whiteboard_pages WHERE session_id = ? ORDER BY page_index ASC`, [sess.id]).catch(() => []),
        dbQueryAll<any>(
          `SELECT * FROM vc_chat_messages WHERE session_id = ? AND is_deleted = 0
             AND (recipient_user_id = '' OR recipient_user_id = ? OR sender_user_id = ? OR ? = 1)
           ORDER BY created_at ASC LIMIT 200`,
          [sess.id, req.auth!.user.id, req.auth!.user.id, isHostRole(myRole) ? 1 : 0]
        ).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM vc_polls WHERE session_id = ? ORDER BY created_at DESC`, [sess.id]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM vc_breakout_rooms WHERE session_id = ? AND status != 'closed' ORDER BY created_at ASC`, [sess.id]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM vc_materials WHERE session_id = ? ORDER BY created_at DESC`, [sess.id]).catch(() => []),
        dbQueryAll<any>(`SELECT * FROM vc_recordings WHERE session_id = ? AND status != 'deleted' ORDER BY started_at DESC`, [sess.id]).catch(() => []),
        getVcSchoolSettings(sess.school_id),
        loadVcPlatformConfig(),
      ]);

    const pollResponses = await dbQueryAll<any>(
      `SELECT * FROM vc_poll_responses WHERE session_id = ?`,
      [sess.id]
    ).catch(() => []);

    const enrichedPolls = polls.map((p) => {
      const respForPoll = pollResponses.filter((r) => r.poll_id === p.id);
      const myResp = respForPoll.find((r) => r.user_id === req.auth!.user.id) || null;
      const tally: Record<string, number> = {};
      for (const r of respForPoll) {
        const key = String(r.answer_text || '').trim();
        if (key) tally[key] = (tally[key] || 0) + 1;
      }
      return {
        ...p,
        options: safeJson<string[]>(p.options_json, []),
        correct_option: isHostRole(myRole) || p.status === 'closed' ? p.correct_option : undefined,
        totalResponses: respForPoll.length,
        tally,
        myResponse: myResp,
        responses: isHostRole(myRole) ? respForPoll : [],
      };
    });

    res.json({
      session: mapSessionRow(sess),
      myRoleInRoom: myRole,
      onlineUsers: getOnlineUsersInSession(sess.id),
      participants: participants.map((p) => ({
        ...p,
        isOnline: Boolean(p.is_online),
        isMutedByHost: Boolean(p.is_muted_by_host),
        isCamBlockedByHost: Boolean(p.is_cam_blocked_by_host),
        canDraw: Boolean(p.can_draw),
        canShareScreen: Boolean(p.can_share_screen),
        handRaised: Boolean(p.hand_raised),
        lateJoin: Boolean(p.late_join),
      })),
      whiteboardPages: pages.map(mapPageRow),
      chat: chat.map((m) => ({
        ...m,
        reactions: safeJson<Record<string, string[]>>(m.reactions_json, {}),
        isQuestion: Boolean(m.is_question),
        isAnswered: Boolean(m.is_answered),
      })),
      polls: enrichedPolls,
      breakoutRooms: breakouts.map((b) => ({
        ...b,
        assignedUserIds: safeJson<string[]>(b.assigned_user_ids_json, []),
      })),
      materials,
      recordings,
      settings,
      mediaStatus: {
        provider: platform.provider,
        livekitConfigured: Boolean(platform.livekitUrl && platform.livekitApiKey && platform.livekitApiSecret),
        iceServers: getIceServersConfig(platform),
      },
    });
  });

  router.patch('/vc/sessions/:id', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only the host teacher or admin can reschedule or edit this class.' });

    const b = req.body || {};
    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE vc_sessions
       SET title = COALESCE(?, title),
           description = COALESCE(?, description),
           objectives = COALESCE(?, objectives),
           required_materials = COALESCE(?, required_materials),
           scheduled_start = COALESCE(?, scheduled_start),
           scheduled_end = COALESCE(?, scheduled_end),
           updated_at = ?
       WHERE id = ?`,
      [
        b.title ? String(b.title).trim() : null,
        b.description !== undefined ? String(b.description) : null,
        b.objectives !== undefined ? String(b.objectives) : null,
        b.requiredMaterials !== undefined ? String(b.requiredMaterials) : null,
        b.scheduledStart ? new Date(b.scheduledStart).toISOString() : null,
        b.scheduledEnd ? new Date(b.scheduledEnd).toISOString() : null,
        nowIso,
        sess.id,
      ]
    );
    const updated = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [sess.id]);
    broadcastToSession(sess.id, 'control:updated', { session: mapSessionRow(updated) });
    res.json({ session: mapSessionRow(updated) });
  });

  // Start / Pause / Resume / End / Cancel lifecycle endpoints
  for (const action of ['start', 'pause', 'resume', 'end', 'cancel'] as const) {
    router.post(`/vc/sessions/:id/${action}`, async (req: Request, res: Response) => {
      const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
      if (!sess) return res.status(404).json({ error: 'Session not found.' });
      const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
      if (!isHostRole(myRole)) return res.status(403).json({ error: `Only the host can ${action} this classroom.` });

      const nowIso = new Date().toISOString();
      const statusMap = {
        start: 'live',
        pause: 'paused',
        resume: 'live',
        end: 'ended',
        cancel: 'canceled',
      };
      const nextStatus = statusMap[action];

      if (action === 'start') {
        const settings = await getVcSchoolSettings(sess.school_id);
        const activeCountRow = await dbQueryOne<{ cnt: number }>(
          `SELECT COUNT(*) AS cnt FROM vc_sessions WHERE school_id = ? AND status IN ('live', 'paused') AND id != ?`,
          [sess.school_id, sess.id]
        ).catch(() => ({ cnt: 0 }));
        if (Number(activeCountRow?.cnt || 0) >= settings.maxConcurrentRooms) {
          return res.status(403).json({ error: `Maximum simultaneous rooms (${settings.maxConcurrentRooms}) reached.` });
        }
        await dbExecute(
          `UPDATE vc_sessions SET status = 'live', actual_started_at = COALESCE(actual_started_at, ?), updated_at = ? WHERE id = ?`,
          [nowIso, nowIso, sess.id]
        );
      } else if (action === 'end') {
        // Stop any active recording cleanly
        if (sess.livekit_egress_id) {
          await livekitStopRecording(sess.livekit_egress_id).catch(() => {});
          await dbExecute(
            `UPDATE vc_recordings SET status = 'processing', ended_at = ? WHERE session_id = ? AND status = 'recording'`,
            [nowIso, sess.id]
          );
        }
        // Close the LiveKit SFU room cleanly so no ghost stream remains
        if (sess.room_name) {
          await livekitDeleteRoom(sess.room_name).catch(() => {});
        }
        await dbExecute(
          `UPDATE vc_sessions SET status = 'ended', actual_ended_at = ?, livekit_egress_id = '', updated_at = ? WHERE id = ?`,
          [nowIso, nowIso, sess.id]
        );
        // Finalize online participants and clear online flags for every participant in this ended room
        const onlineParts = await dbQueryAll<any>(
          `SELECT id, total_duration_seconds, late_join, last_joined_at FROM vc_participants WHERE session_id = ? AND is_online = 1`,
          [sess.id]
        ).catch(() => []);
        for (const p of onlineParts) {
          const delta = p.last_joined_at
            ? Math.max(0, Math.round((Date.now() - new Date(p.last_joined_at).getTime()) / 1000))
            : 0;
          const total = Math.min(8 * 3600, (Number(p.total_duration_seconds) || 0) + Math.min(delta, 3600));
          const att = computeAttendanceStatus({
            totalDurationSeconds: total,
            minAttendanceMinutes: Number(sess.min_attendance_minutes) || 15,
            lateJoin: Boolean(p.late_join),
          });
          await dbExecute(
            `UPDATE vc_participants SET is_online = 0, last_left_at = ?, total_duration_seconds = ?, attendance_status = ?, hand_raised = 0, updated_at = ? WHERE id = ?`,
            [nowIso, total, att, nowIso, p.id]
          );
        }
        await dbExecute(
          `UPDATE vc_participants SET is_online = 0, hand_raised = 0, updated_at = ? WHERE session_id = ?`,
          [nowIso, sess.id]
        ).catch(() => {});
      } else {
        if (action === 'cancel' && sess.room_name) {
          await livekitDeleteRoom(sess.room_name).catch(() => {});
          await dbExecute(
            `UPDATE vc_participants SET is_online = 0, hand_raised = 0, updated_at = ? WHERE session_id = ?`,
            [nowIso, sess.id]
          ).catch(() => {});
        }
        await dbExecute(`UPDATE vc_sessions SET status = ?, updated_at = ? WHERE id = ?`, [nextStatus, nowIso, sess.id]);
      }

      const updated = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [sess.id]);
      if (updated && (action === 'start' || action === 'resume')) {
        const notifiedCount = await notifyInvitedStudents(
          updated,
          req.auth!.user.display_name || req.auth!.user.email || 'Teacher',
          action === 'start' ? 'started' : 'resumed'
        );
        broadcastToSession(sess.id, 'session:started', {
          action,
          notifiedCount,
          session: mapSessionRow(updated),
        });
      }
      broadcastToSession(sess.id, 'control:updated', {
        action,
        status: nextStatus,
        session: mapSessionRow(updated),
      });
      await logVcAudit({
        schoolId: sess.school_id,
        sessionId: sess.id,
        actorUserId: req.auth!.user.id,
        actorName: req.auth!.user.display_name || req.auth!.user.email,
        action: `vc_session_${action}`,
      });
      res.json({ session: mapSessionRow(updated) });
    });
  }

  // =========================================================================
  // 5. JOIN, LEAVE, HEARTBEAT, SHORT-LIVED TOKENS & SSE STREAM
  // =========================================================================
  router.post('/vc/sessions/:id/join', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Virtual classroom not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'You are not authorized to join this classroom.' });

    const settings = await getVcSchoolSettings(sess.school_id);
    if (!isHostRole(myRole)) {
      if (sess.status === 'canceled' || sess.status === 'ended') {
        return res.status(403).json({ error: `This lesson has already ${sess.status}.` });
      }
      if (sess.is_locked) {
        return res.status(403).json({ error: 'The teacher has locked this classroom.' });
      }
      const existingPart = await dbQueryOne<any>(
        `SELECT * FROM vc_participants WHERE session_id = ? AND user_id = ?`,
        [sess.id, req.auth!.user.id]
      );
      if (existingPart?.admission_status === 'banned' || existingPart?.admission_status === 'removed') {
        return res.status(403).json({ error: 'You were removed from this classroom by the teacher.' });
      }
      // Enforce capacity
      const admittedCount = await dbQueryOne<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM vc_participants WHERE session_id = ? AND is_online = 1`,
        [sess.id]
      ).catch(() => ({ cnt: 0 }));
      if (Number(admittedCount?.cnt || 0) >= Number(sess.max_participants || 100)) {
        return res.status(403).json({ error: 'Classroom has reached maximum participant capacity.' });
      }
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const existing = await dbQueryOne<any>(
      `SELECT * FROM vc_participants WHERE session_id = ? AND user_id = ?`,
      [sess.id, req.auth!.user.id]
    );
    const lateJoin =
      !isHostRole(myRole) &&
      sess.actual_started_at &&
      now.getTime() - new Date(sess.actual_started_at).getTime() > 10 * 60_000;

    const admissionStatus = isHostRole(myRole)
      ? 'admitted'
      : existing?.admission_status === 'admitted'
      ? 'admitted'
      : sess.waiting_room_enabled
      ? 'waiting'
      : 'admitted';

    const guardianConsentAt = req.body?.guardianConsentConfirmed
      ? nowIso
      : existing?.guardian_consent_at || null;

    if (existing) {
      await dbExecute(
        `UPDATE vc_participants
         SET role_in_room = ?,
             admission_status = ?,
             is_online = ?,
             last_joined_at = ?,
             reconnect_count = reconnect_count + CASE WHEN first_joined_at IS NOT NULL THEN 1 ELSE 0 END,
             guardian_consent_at = COALESCE(?, guardian_consent_at),
             updated_at = ?
         WHERE id = ?`,
        [
          myRole,
          admissionStatus,
          admissionStatus === 'admitted' ? 1 : 0,
          nowIso,
          guardianConsentAt,
          nowIso,
          existing.id,
        ]
      );
    } else {
      const stuIds = await resolveUserStudentIds(sess.school_id, req.auth!.user);
      const isStudyPeer = sess.room_type === 'student_study';
      await dbExecute(
        `INSERT INTO vc_participants (
          id, session_id, school_id, user_id, student_id, display_name, role_in_room,
          admission_status, is_online, can_draw, can_share_screen, first_joined_at, last_joined_at,
          late_join, attendance_status, guardian_consent_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `vcp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
          sess.id,
          sess.school_id,
          req.auth!.user.id,
          stuIds[0] || '',
          req.auth!.user.display_name || req.auth!.user.email,
          myRole,
          admissionStatus,
          admissionStatus === 'admitted' ? 1 : 0,
          isHostRole(myRole) || isStudyPeer ? 1 : 0,
          isHostRole(myRole) || isStudyPeer ? 1 : 0,
          nowIso,
          nowIso,
          lateJoin ? 1 : 0,
          admissionStatus === 'admitted' ? (lateJoin ? 'late' : 'partial') : 'absent',
          guardianConsentAt,
          nowIso,
        ]
      );
    }

    const updatedPart = await dbQueryOne<any>(
      `SELECT * FROM vc_participants WHERE session_id = ? AND user_id = ?`,
      [sess.id, req.auth!.user.id]
    );

    const platform = await loadVcPlatformConfig();
    let mediaToken: { token: string; serverUrl: string; expiresAt: string } | null = null;
    if (admissionStatus === 'admitted') {
      mediaToken = await mintLivekitParticipantToken({
        roomName: sess.room_name,
        identity: req.auth!.user.id,
        name: req.auth!.user.display_name || req.auth!.user.email,
        metadata: { roleInRoom: myRole, schoolId: sess.school_id },
        isHostOrModerator: isHostRole(myRole),
        canPublishAudio: isHostRole(myRole) || (Boolean(sess.student_mic_allowed) && !updatedPart?.is_muted_by_host),
        canPublishVideo: isHostRole(myRole) || (Boolean(sess.student_cam_allowed) && settings.allowStudentCameras && !updatedPart?.is_cam_blocked_by_host),
        canPublishScreen: isHostRole(myRole) || Boolean(updatedPart?.can_share_screen) || Boolean(sess.student_screen_share_allowed),
      });
    }

    broadcastToSession(sess.id, 'user:updated', {
      userId: req.auth!.user.id,
      displayName: req.auth!.user.display_name || req.auth!.user.email,
      admissionStatus,
      roleInRoom: myRole,
    });

    res.json({
      session: mapSessionRow(sess),
      myRoleInRoom: myRole,
      admissionStatus,
      participant: updatedPart,
      media: {
        provider: platform.provider,
        livekitConfigured: Boolean(platform.livekitUrl && platform.livekitApiKey && platform.livekitApiSecret),
        token: mediaToken?.token || null,
        serverUrl: mediaToken?.serverUrl || null,
        expiresAt: mediaToken?.expiresAt || null,
        iceServers: getIceServersConfig(platform),
      },
      requireGuardianConsent: settings.requireGuardianConsent && Boolean(sess.recording_enabled),
    });
  });

  router.post('/vc/sessions/:id/token', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });

    const part = await dbQueryOne<any>(
      `SELECT * FROM vc_participants WHERE session_id = ? AND user_id = ?`,
      [sess.id, req.auth!.user.id]
    );
    if (!isHostRole(myRole) && part?.admission_status !== 'admitted') {
      return res.status(403).json({ error: 'Awaiting teacher admission from waiting room.' });
    }

    // Optional breakout room token
    let roomName = sess.room_name;
    const breakoutId = String(req.body?.breakoutId || '').trim();
    if (breakoutId) {
      const br = await dbQueryOne<any>(
        `SELECT * FROM vc_breakout_rooms WHERE id = ? AND session_id = ? AND status != 'closed'`,
        [breakoutId, sess.id]
      );
      if (!br) return res.status(404).json({ error: 'Breakout room not found.' });
      const assigned = safeJson<string[]>(br.assigned_user_ids_json, []);
      if (!isHostRole(myRole) && !assigned.includes(req.auth!.user.id)) {
        return res.status(403).json({ error: 'You are not assigned to this breakout room.' });
      }
      roomName = br.livekit_room_name;
    }

    const platform = await loadVcPlatformConfig();
    const settings = await getVcSchoolSettings(sess.school_id);
    const tok = await mintLivekitParticipantToken({
      roomName,
      identity: req.auth!.user.id,
      name: req.auth!.user.display_name || req.auth!.user.email,
      metadata: { roleInRoom: myRole, breakoutId },
      isHostOrModerator: isHostRole(myRole),
      canPublishAudio: isHostRole(myRole) || (Boolean(sess.student_mic_allowed) && !part?.is_muted_by_host),
      canPublishVideo: isHostRole(myRole) || (Boolean(sess.student_cam_allowed) && settings.allowStudentCameras && !part?.is_cam_blocked_by_host),
      canPublishScreen: isHostRole(myRole) || Boolean(part?.can_share_screen) || Boolean(sess.student_screen_share_allowed),
    });

    res.json({
      provider: platform.provider,
      livekitConfigured: Boolean(platform.livekitUrl && platform.livekitApiKey && platform.livekitApiSecret),
      roomName,
      token: tok?.token || null,
      serverUrl: tok?.serverUrl || null,
      expiresAt: tok?.expiresAt || null,
      iceServers: getIceServersConfig(platform),
    });
  });

  router.post('/vc/sessions/:id/heartbeat', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const part = await dbQueryOne<any>(
      `SELECT * FROM vc_participants WHERE session_id = ? AND user_id = ?`,
      [sess.id, req.auth!.user.id]
    );
    if (!part) return res.json({ ok: true });
    const addSec = Math.max(0, Math.min(60, Number(req.body?.elapsedSeconds) || 30));
    const total = (Number(part.total_duration_seconds) || 0) + addSec;
    const att = computeAttendanceStatus({
      totalDurationSeconds: total,
      minAttendanceMinutes: Number(sess.min_attendance_minutes) || 15,
      lateJoin: Boolean(part.late_join),
    });
    await dbExecute(
      `UPDATE vc_participants SET total_duration_seconds = ?, attendance_status = ?, is_online = 1, connection_quality = ?, updated_at = ? WHERE id = ?`,
      [
        total,
        att,
        ['good', 'fair', 'poor', 'audio_only'].includes(String(req.body?.quality)) ? String(req.body.quality) : part.connection_quality,
        new Date().toISOString(),
        part.id,
      ]
    );
    res.json({ ok: true, totalDurationSeconds: total, attendanceStatus: att });
  });

  router.post('/vc/sessions/:id/leave', async (req: Request, res: Response) => {
    const nowIso = new Date().toISOString();
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (sess) {
      const part = await dbQueryOne<any>(
        `SELECT * FROM vc_participants WHERE session_id = ? AND user_id = ?`,
        [sess.id, req.auth!.user.id]
      );
      if (part) {
        const delta = part.last_joined_at
          ? Math.min(3600, Math.max(0, Math.round((Date.now() - new Date(part.last_joined_at).getTime()) / 1000)))
          : 0;
        const total = Math.max(Number(part.total_duration_seconds) || 0, delta);
        const att = computeAttendanceStatus({
          totalDurationSeconds: total,
          minAttendanceMinutes: Number(sess.min_attendance_minutes) || 15,
          lateJoin: Boolean(part.late_join),
        });
        await dbExecute(
          `UPDATE vc_participants SET is_online = 0, last_left_at = ?, total_duration_seconds = ?, attendance_status = ?, hand_raised = 0, updated_at = ? WHERE id = ?`,
          [nowIso, total, att, nowIso, part.id]
        );
      }
      broadcastToSession(sess.id, 'user:left', {
        userId: req.auth!.user.id,
        onlineUsers: getOnlineUsersInSession(sess.id),
      });
    }
    res.json({ ok: true });
  });

  // Server-Sent Events fallback stream for proxy/serverless deployments
  router.get('/vc/sessions/:id/stream', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).end();
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).end();

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: vc\ndata: ${JSON.stringify({ event: 'presence:sync', payload: { onlineUsers: getOnlineUsersInSession(sess.id) } })}\n\n`);

    const pRow = await dbQueryOne<any>(
      `SELECT admission_status, current_breakout_id FROM vc_participants WHERE session_id = ? AND user_id = ?`,
      [sess.id, req.auth!.user.id]
    ).catch(() => null);
    const sseAdmissionStatus: 'waiting' | 'admitted' =
      isHostRole(myRole) || pRow?.admission_status === 'admitted' || !sess.waiting_room_enabled
        ? 'admitted'
        : 'waiting';

    const detach = registerSseClient({
      res,
      sessionId: sess.id,
      schoolId: sess.school_id,
      userId: req.auth!.user.id,
      displayName: req.auth!.user.display_name || req.auth!.user.email,
      roleInRoom: myRole,
      admissionStatus: sseAdmissionStatus,
      breakoutId: String(pRow?.current_breakout_id || ''),
    });
    req.on('close', detach);
  });

  // =========================================================================
  // 6. HOST CLASSROOM CONTROLS & MODERATION (STRICT SERVER AUTHORIZATION)
  // =========================================================================
  router.patch('/vc/sessions/:id/controls', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Moderator permissions required.' });

    const b = req.body || {};
    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE vc_sessions
       SET chat_enabled = COALESCE(?, chat_enabled),
           student_mic_allowed = COALESCE(?, student_mic_allowed),
           student_cam_allowed = COALESCE(?, student_cam_allowed),
           student_screen_share_allowed = COALESCE(?, student_screen_share_allowed),
           waiting_room_enabled = COALESCE(?, waiting_room_enabled),
           is_locked = COALESCE(?, is_locked),
           bandwidth_mode = COALESCE(?, bandwidth_mode),
           active_stage = COALESCE(?, active_stage),
           active_board_page_id = COALESCE(?, active_board_page_id),
           board_mode = COALESCE(?, board_mode),
           timer_end_at = CASE WHEN ? = 1 THEN ? ELSE timer_end_at END,
           timer_label = COALESCE(?, timer_label),
           pinned_user_id = COALESCE(?, pinned_user_id),
           updated_at = ?
       WHERE id = ?`,
      [
        b.chatEnabled !== undefined ? (b.chatEnabled ? 1 : 0) : null,
        b.studentMicAllowed !== undefined ? (b.studentMicAllowed ? 1 : 0) : null,
        b.studentCamAllowed !== undefined ? (b.studentCamAllowed ? 1 : 0) : null,
        b.studentScreenShareAllowed !== undefined ? (b.studentScreenShareAllowed ? 1 : 0) : null,
        b.waitingRoomEnabled !== undefined ? (b.waitingRoomEnabled ? 1 : 0) : null,
        b.isLocked !== undefined ? (b.isLocked ? 1 : 0) : null,
        ['standard', 'low', 'audio_only'].includes(String(b.bandwidthMode)) ? String(b.bandwidthMode) : null,
        ['video', 'screen', 'whiteboard', 'materials'].includes(String(b.activeStage)) ? String(b.activeStage) : null,
        b.activeBoardPageId ? String(b.activeBoardPageId) : null,
        ALLOWED_BOARD_MODES.includes(String(b.boardMode)) ? String(b.boardMode) : null,
        b.timerEndAt !== undefined ? 1 : 0,
        b.timerEndAt ? String(b.timerEndAt) : null,
        b.timerLabel !== undefined ? String(b.timerLabel).slice(0, 120) : null,
        b.pinnedUserId !== undefined ? String(b.pinnedUserId).slice(0, 100) : null,
        nowIso,
        sess.id,
      ]
    );
    const updated = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [sess.id]);
    broadcastToSession(sess.id, 'control:updated', { session: mapSessionRow(updated) });
    res.json({ session: mapSessionRow(updated) });
  });

  router.post('/vc/sessions/:id/lower-all-hands', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Moderator permissions required.' });

    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE vc_participants SET hand_raised = 0, hand_raised_at = NULL, updated_at = ? WHERE session_id = ?`,
      [nowIso, sess.id]
    );
    broadcastToSession(sess.id, 'hand:updated', { loweredAll: true, by: req.auth!.user.display_name || req.auth!.user.email });
    await logVcAudit({
      schoolId: sess.school_id,
      sessionId: sess.id,
      actorUserId: req.auth!.user.id,
      actorName: req.auth!.user.display_name || req.auth!.user.email,
      action: 'vc_lower_all_hands',
    });
    res.json({ ok: true });
  });

  router.post('/vc/sessions/:id/participants/:userId/request-unmute', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Moderator permissions required.' });

    const targetId = String(req.params.userId || '').trim();
    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE vc_participants SET is_muted_by_host = 0, updated_at = ? WHERE session_id = ? AND user_id = ?`,
      [nowIso, sess.id, targetId]
    );
    broadcastToSession(
      sess.id,
      'control:request_unmute',
      { fromName: req.auth!.user.display_name || req.auth!.user.email, targetUserId: targetId },
      { onlyUserId: targetId }
    );
    res.json({ ok: true, targetUserId: targetId });
  });

  router.post('/vc/sessions/:id/timer', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Moderator permissions required.' });

    const durationSeconds = Math.max(0, Math.min(3600 * 4, Number(req.body?.durationSeconds) || 0));
    const label = String(req.body?.label || '').trim().slice(0, 120);
    const isClear = Boolean(req.body?.clear) || durationSeconds <= 0;
    const endAt = isClear ? null : new Date(Date.now() + durationSeconds * 1000).toISOString();
    const nowIso = new Date().toISOString();

    await dbExecute(
      `UPDATE vc_sessions SET timer_end_at = ?, timer_label = ?, updated_at = ? WHERE id = ?`,
      [endAt, isClear ? '' : label || 'Lesson Timer', nowIso, sess.id]
    );
    broadcastToSession(sess.id, 'timer:updated', {
      timerEndAt: endAt,
      timerLabel: isClear ? '' : label || 'Lesson Timer',
      isBreak: Boolean(req.body?.isBreak),
      by: req.auth!.user.display_name || req.auth!.user.email,
    });
    res.json({ ok: true, timerEndAt: endAt, timerLabel: isClear ? '' : label || 'Lesson Timer' });
  });

  router.post('/vc/sessions/:id/mute-all', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Moderator permissions required.' });

    const students = await dbQueryAll<any>(
      `SELECT user_id FROM vc_participants WHERE session_id = ? AND role_in_room IN ('student', 'observer')`,
      [sess.id]
    );
    await dbExecute(
      `UPDATE vc_participants SET is_muted_by_host = 1, updated_at = ? WHERE session_id = ? AND role_in_room IN ('student', 'observer')`,
      [new Date().toISOString(), sess.id]
    );
    await Promise.all(students.map((s) => livekitMuteParticipant(sess.room_name, s.user_id, true)));
    broadcastToSession(sess.id, 'control:mute_all', { by: req.auth!.user.display_name });
    res.json({ ok: true, mutedCount: students.length });
  });

  router.post('/vc/sessions/:id/participants/:userId/moderate', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Moderator permissions required.' });

    const targetId = String(req.params.userId || '').trim();
    const action = String(req.body?.action || '').trim();
    const nowIso = new Date().toISOString();

    if (action === 'mute') {
      await dbExecute(`UPDATE vc_participants SET is_muted_by_host = 1, updated_at = ? WHERE session_id = ? AND user_id = ?`, [nowIso, sess.id, targetId]);
      await livekitMuteParticipant(sess.room_name, targetId, true);
    } else if (action === 'unmute') {
      await dbExecute(`UPDATE vc_participants SET is_muted_by_host = 0, hand_raised = 0, updated_at = ? WHERE session_id = ? AND user_id = ?`, [nowIso, sess.id, targetId]);
      await livekitMuteParticipant(sess.room_name, targetId, false);
    } else if (action === 'block_cam') {
      await dbExecute(`UPDATE vc_participants SET is_cam_blocked_by_host = 1, updated_at = ? WHERE session_id = ? AND user_id = ?`, [nowIso, sess.id, targetId]);
    } else if (action === 'allow_cam') {
      await dbExecute(`UPDATE vc_participants SET is_cam_blocked_by_host = 0, updated_at = ? WHERE session_id = ? AND user_id = ?`, [nowIso, sess.id, targetId]);
    } else if (action === 'grant_draw' || action === 'revoke_draw') {
      const canDraw = action === 'grant_draw' ? 1 : 0;
      await dbExecute(`UPDATE vc_participants SET can_draw = ?, updated_at = ? WHERE session_id = ? AND user_id = ?`, [canDraw, nowIso, sess.id, targetId]);
      const editors = await dbQueryAll<{ user_id: string }>(
        `SELECT user_id FROM vc_participants WHERE session_id = ? AND can_draw = 1`,
        [sess.id]
      );
      await dbExecute(`UPDATE vc_sessions SET whiteboard_editors_json = ?, updated_at = ? WHERE id = ?`, [
        JSON.stringify(editors.map((e) => e.user_id)),
        nowIso,
        sess.id,
      ]);
      broadcastToSession(sess.id, 'wb:permission', { userId: targetId, canDraw: Boolean(canDraw) });
    } else if (action === 'grant_screen' || action === 'revoke_screen') {
      await dbExecute(`UPDATE vc_participants SET can_share_screen = ?, updated_at = ? WHERE session_id = ? AND user_id = ?`, [
        action === 'grant_screen' ? 1 : 0,
        nowIso,
        sess.id,
        targetId,
      ]);
    } else if (action === 'admit') {
      await dbExecute(`UPDATE vc_participants SET admission_status = 'admitted', is_online = 1, updated_at = ? WHERE session_id = ? AND user_id = ?`, [nowIso, sess.id, targetId]);
      markUsersAdmittedInSession(sess.id, [targetId]);
    } else if (action === 'remove' || action === 'ban') {
      const nextAdm: 'banned' | 'removed' = action === 'ban' ? 'banned' : 'removed';
      await dbExecute(`UPDATE vc_participants SET admission_status = ?, is_online = 0, can_draw = 0, updated_at = ? WHERE session_id = ? AND user_id = ?`, [
        nextAdm,
        nowIso,
        sess.id,
        targetId,
      ]);
      markUserRemovedInSession(sess.id, targetId, nextAdm);
      await livekitRemoveParticipant(sess.room_name, targetId);
    } else if (action === 'promote_co_teacher') {
      const co = new Set(safeJson<string[]>(sess.co_teacher_user_ids_json, []));
      co.add(targetId);
      await dbExecute(`UPDATE vc_sessions SET co_teacher_user_ids_json = ?, updated_at = ? WHERE id = ?`, [JSON.stringify(Array.from(co)), nowIso, sess.id]);
      await dbExecute(`UPDATE vc_participants SET role_in_room = 'co_teacher', can_draw = 1, can_share_screen = 1, updated_at = ? WHERE session_id = ? AND user_id = ?`, [nowIso, sess.id, targetId]);
    } else {
      return res.status(400).json({ error: 'Unknown moderation action.' });
    }

    await logVcAudit({
      schoolId: sess.school_id,
      sessionId: sess.id,
      actorUserId: req.auth!.user.id,
      actorName: req.auth!.user.display_name || req.auth!.user.email,
      action: `vc_moderate_${action}`,
      targetUserId: targetId,
    });
    broadcastToSession(sess.id, 'user:updated', {
      userId: targetId,
      action,
      admissionStatus: action === 'admit' ? 'admitted' : action === 'remove' ? 'removed' : action === 'ban' ? 'banned' : undefined,
      onlineUsers: getOnlineUsersInSession(sess.id),
    });
    res.json({ ok: true, action, userId: targetId });
  });

  // One-click Admit All waiting students
  router.post('/vc/sessions/:id/admit-all', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Moderator permissions required.' });

    const waitingRows = await dbQueryAll<{ user_id: string }>(
      `SELECT user_id FROM vc_participants WHERE session_id = ? AND admission_status = 'waiting'`,
      [sess.id]
    ).catch(() => []);
    const waitingIds = waitingRows.map((r) => r.user_id).filter(Boolean);
    if (waitingIds.length === 0) {
      return res.json({ ok: true, admittedCount: 0, userIds: [] });
    }
    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE vc_participants SET admission_status = 'admitted', is_online = 1, updated_at = ? WHERE session_id = ? AND admission_status = 'waiting'`,
      [nowIso, sess.id]
    );
    markUsersAdmittedInSession(sess.id, waitingIds);
    for (const uid of waitingIds) {
      broadcastToSession(sess.id, 'user:updated', {
        userId: uid,
        action: 'admit',
        admissionStatus: 'admitted',
        onlineUsers: getOnlineUsersInSession(sess.id),
      });
    }
    await logVcAudit({
      schoolId: sess.school_id,
      sessionId: sess.id,
      actorUserId: req.auth!.user.id,
      actorName: req.auth!.user.display_name || req.auth!.user.email,
      action: 'vc_admit_all',
      details: { admittedCount: waitingIds.length },
    });
    res.json({ ok: true, admittedCount: waitingIds.length, userIds: waitingIds });
  });

  router.post('/vc/sessions/:id/report-abuse', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });

    await logVcAudit({
      schoolId: sess.school_id,
      sessionId: sess.id,
      actorUserId: req.auth!.user.id,
      actorName: req.auth!.user.display_name || req.auth!.user.email,
      action: 'vc_abuse_report',
      targetUserId: String(req.body?.targetUserId || ''),
      details: { reason: String(req.body?.reason || '').slice(0, 500) },
    });
    res.json({ ok: true });
  });

  // =========================================================================
  // 7. COLLABORATIVE WHITEBOARD (PERSISTENT + REAL-TIME + PDF EXPORT)
  // =========================================================================
  router.get('/vc/sessions/:id/whiteboard', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });

    const pages = await dbQueryAll<any>(
      `SELECT * FROM vc_whiteboard_pages WHERE session_id = ? ORDER BY page_index ASC`,
      [sess.id]
    );
    res.json({
      pages: pages.map(mapPageRow),
      boardMode: ALLOWED_BOARD_MODES.includes(String(sess.board_mode)) ? String(sess.board_mode) : 'teacher_only',
    });
  });

  router.post('/vc/sessions/:id/whiteboard/pages', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can add whiteboard pages.' });

    const cntRow = await dbQueryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM vc_whiteboard_pages WHERE session_id = ?`, [sess.id]).catch(() => ({ cnt: 0 }));
    const idx = Number(cntRow?.cnt || 0);
    const id = `vcwb_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const nowIso = new Date().toISOString();
    const bgType = ALLOWED_BG_TYPES.includes(String(req.body?.backgroundType)) ? String(req.body.backgroundType) : 'blank';
    const bgColor = isSafeHexColor(req.body?.backgroundColor, bgType === 'black' ? '#0f172a' : bgType === 'blueprint' ? '#0f294a' : '#ffffff');
    const gridColor = isSafeHexColor(req.body?.gridColor, bgType === 'black' ? '#334155' : bgType === 'blueprint' ? '#1e4b85' : '#cbd5e1');
    const bgImg = String(req.body?.backgroundImageUrl || '');
    if (bgImg && !isSafeAssetUrl(bgImg)) {
      return res.status(400).json({ error: 'Invalid or oversized background image URL.' });
    }
    const title = String(req.body?.title || `Page ${idx + 1}`).trim().slice(0, 80) || `Page ${idx + 1}`;
    const initialObjects = Array.isArray(req.body?.objects) ? req.body.objects.slice(0, 500) : [];

    await dbExecute(
      `INSERT INTO vc_whiteboard_pages (id, session_id, school_id, page_index, title, background_type, background_color, grid_color, background_image_url, objects_json, version, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id, sess.id, sess.school_id, idx, title, bgType, bgColor, gridColor, bgImg, JSON.stringify(initialObjects), req.auth!.user.id, nowIso]
    );
    await dbExecute(`UPDATE vc_sessions SET active_board_page_id = ?, updated_at = ? WHERE id = ?`, [id, nowIso, sess.id]);
    const page = {
      id,
      sessionId: sess.id,
      pageIndex: idx,
      title,
      backgroundType: bgType,
      backgroundColor: bgColor,
      gridColor,
      backgroundImageUrl: bgImg,
      objects: initialObjects,
      version: 1,
      updatedBy: req.auth!.user.id,
      updatedAt: nowIso,
    };
    broadcastToSession(sess.id, 'wb:page_added', { page, activeBoardPageId: id });
    res.status(201).json({ page });
  });

  router.patch('/vc/sessions/:id/whiteboard/pages/:pageId', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can update whiteboard pages.' });

    const pg = await dbQueryOne<any>(`SELECT * FROM vc_whiteboard_pages WHERE id = ? AND session_id = ?`, [req.params.pageId, sess.id]);
    if (!pg) return res.status(404).json({ error: 'Whiteboard page not found.' });

    const title = req.body?.title !== undefined ? String(req.body.title).trim().slice(0, 80) || pg.title : pg.title;
    const bgType = req.body?.backgroundType && ALLOWED_BG_TYPES.includes(String(req.body.backgroundType))
      ? String(req.body.backgroundType)
      : pg.background_type;
    const bgColor = req.body?.backgroundColor !== undefined ? isSafeHexColor(req.body.backgroundColor, pg.background_color || '#ffffff') : (pg.background_color || '#ffffff');
    const gridColor = req.body?.gridColor !== undefined ? isSafeHexColor(req.body.gridColor, pg.grid_color || '#cbd5e1') : (pg.grid_color || '#cbd5e1');
    const bgImg = req.body?.backgroundImageUrl !== undefined ? String(req.body.backgroundImageUrl) : (pg.background_image_url || '');
    if (bgImg && !isSafeAssetUrl(bgImg)) {
      return res.status(400).json({ error: 'Invalid or oversized background image URL.' });
    }

    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE vc_whiteboard_pages
       SET title = ?, background_type = ?, background_color = ?, grid_color = ?, background_image_url = ?, version = version + 1, updated_by = ?, updated_at = ?
       WHERE id = ?`,
      [title, bgType, bgColor, gridColor, bgImg, req.auth!.user.id, nowIso, pg.id]
    );
    const updated = await dbQueryOne<any>(`SELECT * FROM vc_whiteboard_pages WHERE id = ?`, [pg.id]);
    const page = mapPageRow(updated);
    broadcastToSession(sess.id, 'wb:page_updated', { page });
    res.json({ page });
  });

  router.post('/vc/sessions/:id/whiteboard/pages/:pageId/duplicate', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can duplicate whiteboard pages.' });

    const pg = await dbQueryOne<any>(`SELECT * FROM vc_whiteboard_pages WHERE id = ? AND session_id = ?`, [req.params.pageId, sess.id]);
    if (!pg) return res.status(404).json({ error: 'Whiteboard page not found.' });

    const cntRow = await dbQueryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM vc_whiteboard_pages WHERE session_id = ?`, [sess.id]).catch(() => ({ cnt: 0 }));
    const idx = Number(cntRow?.cnt || 0);
    const id = `vcwb_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const nowIso = new Date().toISOString();
    const title = `${pg.title} (Copy)`.slice(0, 80);

    await dbExecute(
      `INSERT INTO vc_whiteboard_pages (id, session_id, school_id, page_index, title, background_type, background_color, grid_color, background_image_url, objects_json, version, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id, sess.id, sess.school_id, idx, title, pg.background_type, pg.background_color || '#ffffff', pg.grid_color || '#cbd5e1', pg.background_image_url || '', pg.objects_json || '[]', req.auth!.user.id, nowIso]
    );
    await dbExecute(`UPDATE vc_sessions SET active_board_page_id = ?, updated_at = ? WHERE id = ?`, [id, nowIso, sess.id]);
    const inserted = await dbQueryOne<any>(`SELECT * FROM vc_whiteboard_pages WHERE id = ?`, [id]);
    const page = mapPageRow(inserted);
    broadcastToSession(sess.id, 'wb:page_added', { page, activeBoardPageId: id });
    res.status(201).json({ page });
  });

  router.post('/vc/sessions/:id/whiteboard/pages/reorder', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can reorder pages.' });

    const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(String) : [];
    if (orderedIds.length === 0) return res.status(400).json({ error: 'orderedIds array is required.' });

    const nowIso = new Date().toISOString();
    for (let i = 0; i < orderedIds.length; i++) {
      await dbExecute(
        `UPDATE vc_whiteboard_pages SET page_index = ?, updated_at = ? WHERE id = ? AND session_id = ?`,
        [i, nowIso, orderedIds[i], sess.id]
      );
    }
    const pages = await dbQueryAll<any>(`SELECT * FROM vc_whiteboard_pages WHERE session_id = ? ORDER BY page_index ASC`, [sess.id]);
    const mapped = pages.map(mapPageRow);
    broadcastToSession(sess.id, 'wb:pages_reordered', { pages: mapped });
    res.json({ pages: mapped });
  });

  router.delete('/vc/sessions/:id/whiteboard/pages/:pageId', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can delete whiteboard pages.' });

    const cntRow = await dbQueryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM vc_whiteboard_pages WHERE session_id = ?`, [sess.id]).catch(() => ({ cnt: 0 }));
    if (Number(cntRow?.cnt || 0) <= 1) {
      return res.status(400).json({ error: 'Cannot delete the last remaining whiteboard page.' });
    }
    await dbExecute(`DELETE FROM vc_whiteboard_pages WHERE id = ? AND session_id = ?`, [req.params.pageId, sess.id]);
    const remaining = await dbQueryAll<any>(`SELECT * FROM vc_whiteboard_pages WHERE session_id = ? ORDER BY page_index ASC`, [sess.id]);
    const nowIso = new Date().toISOString();
    for (let i = 0; i < remaining.length; i++) {
      await dbExecute(`UPDATE vc_whiteboard_pages SET page_index = ? WHERE id = ?`, [i, remaining[i].id]);
      remaining[i].page_index = i;
    }
    const nextActiveId = remaining[0]?.id || '';
    if (sess.active_board_page_id === req.params.pageId && nextActiveId) {
      await dbExecute(`UPDATE vc_sessions SET active_board_page_id = ?, updated_at = ? WHERE id = ?`, [nextActiveId, nowIso, sess.id]);
    }
    broadcastToSession(sess.id, 'wb:page_deleted', { pageId: req.params.pageId, activeBoardPageId: nextActiveId });
    res.json({ ok: true, pages: remaining.map(mapPageRow), activeBoardPageId: nextActiveId });
  });

  router.post('/vc/sessions/:id/whiteboard/grant-all-draw', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can manage board permissions.' });

    const nowIso = new Date().toISOString();
    await dbExecute(`UPDATE vc_participants SET can_draw = 1, updated_at = ? WHERE session_id = ? AND admission_status = 'admitted'`, [nowIso, sess.id]);
    await dbExecute(`UPDATE vc_sessions SET board_mode = 'collaborative', updated_at = ? WHERE id = ?`, [nowIso, sess.id]);
    const updated = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [sess.id]);
    broadcastToSession(sess.id, 'control:updated', { session: mapSessionRow(updated) });
    broadcastToSession(sess.id, 'wb:permission_bulk', { canDraw: true, boardMode: 'collaborative' });
    res.json({ ok: true, session: mapSessionRow(updated) });
  });

  router.post('/vc/sessions/:id/whiteboard/revoke-all-draw', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can manage board permissions.' });

    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE vc_participants SET can_draw = 0, updated_at = ? WHERE session_id = ? AND role_in_room IN ('student', 'observer')`,
      [nowIso, sess.id]
    );
    await dbExecute(`UPDATE vc_sessions SET board_mode = 'teacher_only', whiteboard_editors_json = '[]', updated_at = ? WHERE id = ?`, [nowIso, sess.id]);
    const updated = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [sess.id]);
    broadcastToSession(sess.id, 'control:updated', { session: mapSessionRow(updated) });
    broadcastToSession(sess.id, 'wb:permission_bulk', { canDraw: false, boardMode: 'teacher_only' });
    res.json({ ok: true, session: mapSessionRow(updated) });
  });

  router.post('/vc/sessions/:id/whiteboard/import-asset', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can import documents onto the whiteboard.' });

    const rawMime = String(req.body?.mimeType || '').split(';')[0].trim().toLowerCase();
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(rawMime)) {
      return res.status(400).json({ error: 'Only PNG, JPEG, or WebP images are supported for whiteboard background import.' });
    }
    const base64 = String(req.body?.base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!base64) return res.status(400).json({ error: 'Image content is empty.' });

    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length > 4 * 1024 * 1024) {
      return res.status(413).json({ error: 'Image exceeds 4 MB whiteboard import limit.' });
    }
    // Check magic bytes (PNG / JPEG / WEBP)
    const isPng = buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    const isJpeg = buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isWebp = buffer.length > 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    if (!isPng && !isJpeg && !isWebp) {
      return res.status(400).json({ error: 'Uploaded file does not match a valid PNG, JPEG, or WebP image.' });
    }

    const fileName = String(req.body?.fileName || 'board-asset.png').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    try {
      const stored = await storeFileUnified({
        schoolId: sess.school_id,
        originalName: fileName,
        mimeType: rawMime === 'image/jpg' ? 'image/jpeg' : rawMime,
        base64Content: buffer.toString('base64'),
        bucket: 'school-media',
        entityType: 'whiteboard_asset',
        entityId: sess.id,
        ownerUserId: req.auth!.user.id,
        maxBytes: 4 * 1024 * 1024,
      });
      const signed = await getSignedOrLocalAccess(stored.id, req.auth!.schoolId, 3600).catch(() => null);
      if (signed?.url) {
        return res.status(201).json({ ok: true, fileId: stored.id, url: signed.url, storage: 'cloud' });
      }
    } catch {
      // Fallback to inline validated data URL when cloud bucket is unconfigured
    }
    const safeMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    res.status(201).json({
      ok: true,
      url: `data:${safeMime};base64,${buffer.toString('base64')}`,
      storage: 'inline',
    });
  });

  router.post('/vc/sessions/:id/whiteboard/pages/:pageId/ops', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });

    const boardMode = ALLOWED_BOARD_MODES.includes(String(sess.board_mode)) ? String(sess.board_mode) : 'teacher_only';
    let allowed = isHostRole(myRole);
    if (!allowed) {
      if (boardMode === 'read_only') {
        allowed = false;
      } else if (boardMode === 'collaborative') {
        allowed = true;
      } else {
        const part = await dbQueryOne<any>(
          `SELECT can_draw FROM vc_participants WHERE session_id = ? AND user_id = ?`,
          [sess.id, req.auth!.user.id]
        );
        allowed = Boolean(part?.can_draw);
      }
    }
    if (!allowed) {
      return res.status(403).json({
        error:
          boardMode === 'read_only'
            ? 'Whiteboard is in read-only mode.'
            : 'Whiteboard editing is locked. Ask the teacher for drawing permission.',
      });
    }

    const pg = await dbQueryOne<any>(
      `SELECT * FROM vc_whiteboard_pages WHERE id = ? AND session_id = ?`,
      [req.params.pageId, sess.id]
    );
    if (!pg) return res.status(404).json({ error: 'Whiteboard page not found.' });

    const op = String(req.body?.op || '');
    const obj = req.body?.object;
    const objects = safeJson<any[]>(pg.objects_json, []);
    let nextObjects = objects;

    if (op === 'create' && obj?.id) {
      if (!objects.some((o) => o.id === obj.id)) {
        nextObjects = [...objects, obj].slice(-1200);
      }
    } else if (op === 'update' && obj?.id) {
      nextObjects = objects.map((o) => (o.id === obj.id ? { ...o, ...obj } : o));
    } else if (op === 'delete' && req.body?.objectId) {
      nextObjects = objects.filter((o) => o.id !== req.body.objectId);
    } else if (op === 'clear') {
      if (!isHostRole(myRole)) {
        return res.status(403).json({ error: 'Only teachers can clear the entire whiteboard page.' });
      }
      nextObjects = [];
    } else if (op === 'replace' && Array.isArray(req.body?.objects)) {
      nextObjects = req.body.objects.slice(-1200);
    } else if (op === 'background' && req.body?.backgroundType) {
      if (!isHostRole(myRole)) {
        return res.status(403).json({ error: 'Only teachers can change the whiteboard background.' });
      }
      const bg = ALLOWED_BG_TYPES.includes(String(req.body.backgroundType))
        ? String(req.body.backgroundType)
        : pg.background_type;
      const bgColor = req.body?.backgroundColor !== undefined ? isSafeHexColor(req.body.backgroundColor, pg.background_color || '#ffffff') : (pg.background_color || '#ffffff');
      const gridColor = req.body?.gridColor !== undefined ? isSafeHexColor(req.body.gridColor, pg.grid_color || '#cbd5e1') : (pg.grid_color || '#cbd5e1');
      const nextImg = req.body?.backgroundImageUrl !== undefined ? String(req.body.backgroundImageUrl) : null;
      if (nextImg && !isSafeAssetUrl(nextImg)) {
        return res.status(400).json({ error: 'Invalid background image URL.' });
      }
      await dbExecute(
        `UPDATE vc_whiteboard_pages SET background_type = ?, background_color = ?, grid_color = ?, background_image_url = COALESCE(?, background_image_url), version = version + 1, updated_by = ?, updated_at = ? WHERE id = ?`,
        [bg, bgColor, gridColor, nextImg, req.auth!.user.id, new Date().toISOString(), pg.id]
      );
      broadcastToSession(sess.id, 'wb:op', {
        pageId: pg.id,
        op: 'background',
        backgroundType: bg,
        backgroundColor: bgColor,
        gridColor,
        backgroundImageUrl: req.body?.backgroundImageUrl,
        byUserId: req.auth!.user.id,
      });
      return res.json({ ok: true });
    }

    const nextVersion = (Number(pg.version) || 1) + 1;
    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE vc_whiteboard_pages SET objects_json = ?, version = ?, updated_by = ?, updated_at = ? WHERE id = ?`,
      [JSON.stringify(nextObjects), nextVersion, req.auth!.user.id, nowIso, pg.id]
    );
    await dbExecute(
      `UPDATE vc_participants SET engagement_events_count = engagement_events_count + 1, updated_at = ? WHERE session_id = ? AND user_id = ?`,
      [nowIso, sess.id, req.auth!.user.id]
    ).catch(() => {});

    broadcastToSession(sess.id, 'wb:op', {
      pageId: pg.id,
      op,
      object: obj,
      objectId: req.body?.objectId,
      objects: op === 'replace' ? nextObjects : undefined,
      version: nextVersion,
      byUserId: req.auth!.user.id,
    });
    res.json({ ok: true, version: nextVersion });
  });

  router.post('/vc/sessions/:id/whiteboard/snapshots', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can save whiteboard snapshots.' });

    const pages = await dbQueryAll<any>(`SELECT * FROM vc_whiteboard_pages WHERE session_id = ? ORDER BY page_index ASC`, [sess.id]);
    const id = `vcsn_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const nowIso = new Date().toISOString();
    const title = String(req.body?.title || `${sess.title} — Board`).trim().slice(0, 120);
    const description = String(req.body?.description || '').trim().slice(0, 500);
    const lessonTerm = String(req.body?.lessonTerm || '').trim().slice(0, 60);
    await dbExecute(
      `INSERT INTO vc_whiteboard_snapshots (id, school_id, session_id, teacher_user_id, title, description, lesson_term, subject_name, class_level_name, is_archived, pages_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      [id, sess.school_id, sess.id, req.auth!.user.id, title, description, lessonTerm, sess.subject_name || '', sess.class_level_name || '', JSON.stringify(pages.map(mapPageRow)), nowIso, nowIso]
    );
    res.status(201).json({ ok: true, snapshot: { id, title, description, lessonTerm, isArchived: false, pageCount: pages.length, createdAt: nowIso } });
  });

  router.get('/vc/whiteboard/snapshots', async (req: Request, res: Response) => {
    const schoolId = resolveSchoolId(req);
    const includeArchived = String(req.query.includeArchived || '1') === '1';
    const search = String(req.query.search || '').trim().toLowerCase();
    const rows = await dbQueryAll<any>(
      `SELECT id, session_id, title, description, lesson_term, subject_name, class_level_name, is_archived, pages_json, created_at, updated_at
       FROM vc_whiteboard_snapshots
       WHERE school_id = ? AND (teacher_user_id = ? OR ? = 1)
       ORDER BY created_at DESC LIMIT 100`,
      [schoolId, req.auth!.user.id, isSchoolAdmin(req) ? 1 : 0]
    ).catch(() => []);
    const filtered = rows
      .filter((r) => includeArchived || !r.is_archived)
      .filter((r) => !search || `${r.title} ${r.subject_name} ${r.class_level_name} ${r.description || ''}`.toLowerCase().includes(search))
      .map((r) => {
        const parsedPages = safeJson<any[]>(r.pages_json, []);
        return {
          id: r.id,
          sessionId: r.session_id || '',
          title: r.title,
          description: r.description || '',
          lessonTerm: r.lesson_term || '',
          subjectName: r.subject_name || '',
          classLevelName: r.class_level_name || '',
          isArchived: Boolean(r.is_archived),
          pageCount: parsedPages.length,
          pages: parsedPages,
          createdAt: r.created_at,
          updatedAt: r.updated_at || r.created_at,
        };
      });
    res.json({ snapshots: filtered });
  });

  router.patch('/vc/whiteboard/snapshots/:snapId', async (req: Request, res: Response) => {
    const row = await dbQueryOne<any>(`SELECT * FROM vc_whiteboard_snapshots WHERE id = ?`, [req.params.snapId]);
    if (!row) return res.status(404).json({ error: 'Snapshot not found.' });
    if (row.school_id !== req.auth!.schoolId && !req.auth?.isPlatformSuperAdmin) {
      return res.status(403).json({ error: 'Cross-school access denied.' });
    }
    if (row.teacher_user_id !== req.auth!.user.id && !isSchoolAdmin(req)) {
      return res.status(403).json({ error: 'Only the owner or admin can modify this whiteboard snapshot.' });
    }
    const nowIso = new Date().toISOString();
    const title = req.body?.title !== undefined ? String(req.body.title).trim().slice(0, 120) || row.title : row.title;
    const description = req.body?.description !== undefined ? String(req.body.description).trim().slice(0, 500) : (row.description || '');
    const isArchived = req.body?.isArchived !== undefined ? (req.body.isArchived ? 1 : 0) : Number(row.is_archived || 0);
    await dbExecute(
      `UPDATE vc_whiteboard_snapshots SET title = ?, description = ?, is_archived = ?, updated_at = ? WHERE id = ?`,
      [title, description, isArchived, nowIso, row.id]
    );
    res.json({ ok: true, snapshot: { id: row.id, title, description, isArchived: Boolean(isArchived), updatedAt: nowIso } });
  });

  router.post('/vc/whiteboard/snapshots/:snapId/duplicate', async (req: Request, res: Response) => {
    const row = await dbQueryOne<any>(`SELECT * FROM vc_whiteboard_snapshots WHERE id = ?`, [req.params.snapId]);
    if (!row) return res.status(404).json({ error: 'Snapshot not found.' });
    if (row.school_id !== req.auth!.schoolId && !req.auth?.isPlatformSuperAdmin) {
      return res.status(403).json({ error: 'Cross-school access denied.' });
    }
    const id = `vcsn_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const nowIso = new Date().toISOString();
    const title = `${row.title} (Copy)`.slice(0, 120);
    await dbExecute(
      `INSERT INTO vc_whiteboard_snapshots (id, school_id, session_id, teacher_user_id, title, description, lesson_term, subject_name, class_level_name, is_archived, pages_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      [id, row.school_id, row.session_id || '', req.auth!.user.id, title, row.description || '', row.lesson_term || '', row.subject_name || '', row.class_level_name || '', row.pages_json || '[]', nowIso, nowIso]
    );
    res.status(201).json({ ok: true, snapshot: { id, title, createdAt: nowIso } });
  });

  router.delete('/vc/whiteboard/snapshots/:snapId', async (req: Request, res: Response) => {
    const row = await dbQueryOne<any>(`SELECT * FROM vc_whiteboard_snapshots WHERE id = ?`, [req.params.snapId]);
    if (!row) return res.status(404).json({ error: 'Snapshot not found.' });
    if (row.school_id !== req.auth!.schoolId && !req.auth?.isPlatformSuperAdmin) {
      return res.status(403).json({ error: 'Cross-school access denied.' });
    }
    if (row.teacher_user_id !== req.auth!.user.id && !isSchoolAdmin(req)) {
      return res.status(403).json({ error: 'Only the owner or admin can delete this snapshot.' });
    }
    await dbExecute(`DELETE FROM vc_whiteboard_snapshots WHERE id = ?`, [row.id]);
    res.json({ ok: true });
  });

  router.post('/vc/sessions/:id/whiteboard/snapshots/:snapId/restore', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can restore whiteboard snapshots.' });

    const snap = await dbQueryOne<any>(`SELECT * FROM vc_whiteboard_snapshots WHERE id = ? AND school_id = ?`, [req.params.snapId, sess.school_id]);
    if (!snap) return res.status(404).json({ error: 'Snapshot not found.' });

    const savedPages = safeJson<any[]>(snap.pages_json, []);
    if (savedPages.length === 0) return res.status(400).json({ error: 'Snapshot has no saved pages.' });

    const nowIso = new Date().toISOString();
    await dbExecute(`DELETE FROM vc_whiteboard_pages WHERE session_id = ?`, [sess.id]);
    const restoredPages: any[] = [];
    for (let i = 0; i < savedPages.length; i++) {
      const sp = savedPages[i];
      const pid = `vcwb_${Date.now()}_${i}_${crypto.randomBytes(2).toString('hex')}`;
      const bgType = ALLOWED_BG_TYPES.includes(String(sp.backgroundType || sp.background_type))
        ? String(sp.backgroundType || sp.background_type)
        : 'blank';
      const bgColor = isSafeHexColor(sp.backgroundColor || sp.background_color, bgType === 'black' ? '#0f172a' : '#ffffff');
      const gridColor = isSafeHexColor(sp.gridColor || sp.grid_color, bgType === 'black' ? '#334155' : '#cbd5e1');
      const bgImg = String(sp.backgroundImageUrl || sp.background_image_url || '');
      const objects = Array.isArray(sp.objects) ? sp.objects : safeJson<any[]>(sp.objects_json, []);
      const title = String(sp.title || `Page ${i + 1}`).slice(0, 80);

      await dbExecute(
        `INSERT INTO vc_whiteboard_pages (id, session_id, school_id, page_index, title, background_type, background_color, grid_color, background_image_url, objects_json, version, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [pid, sess.id, sess.school_id, i, title, bgType, bgColor, gridColor, bgImg, JSON.stringify(objects), req.auth!.user.id, nowIso]
      );
      restoredPages.push({
        id: pid,
        sessionId: sess.id,
        pageIndex: i,
        title,
        backgroundType: bgType,
        backgroundColor: bgColor,
        gridColor,
        backgroundImageUrl: bgImg,
        objects,
        version: 1,
      });
    }
    const firstId = restoredPages[0]?.id || '';
    await dbExecute(`UPDATE vc_sessions SET active_board_page_id = ?, updated_at = ? WHERE id = ?`, [firstId, nowIso, sess.id]);
    broadcastToSession(sess.id, 'wb:restored', { pages: restoredPages, activeBoardPageId: firstId, title: snap.title });
    res.json({ ok: true, pages: restoredPages, activeBoardPageId: firstId });
  });

  router.get('/vc/sessions/:id/whiteboard/export-pdf', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });

    const pages = await dbQueryAll<any>(`SELECT * FROM vc_whiteboard_pages WHERE session_id = ? ORDER BY page_index ASC`, [sess.id]);
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 24 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="whiteboard_${sess.id.slice(0, 12)}.pdf"`);
    doc.pipe(res);

    if (pages.length === 0) {
      doc.fontSize(18).text(`${sess.title} — Empty Whiteboard`);
    } else {
      pages.forEach((pg, idx) => {
        if (idx > 0) doc.addPage();
        doc.fontSize(13).fillColor('#0f172a').text(`${sess.title} — ${pg.title}`, 24, 16);
        doc.fontSize(8.5).fillColor('#64748b').text(`Subject: ${sess.subject_name || 'General'} · Teacher: ${sess.teacher_name} · Page ${idx + 1}/${pages.length}`, 24, 33);

        const ox = 24;
        const oy = 48;
        const pw = 794;
        const ph = 496;
        const bgColor = isSafeHexColor(pg.background_color, pg.background_type === 'black' ? '#0f172a' : pg.background_type === 'blueprint' ? '#0f294a' : '#ffffff');
        const gColor = isSafeHexColor(pg.grid_color, pg.background_type === 'black' ? '#334155' : pg.background_type === 'blueprint' ? '#1e4b85' : '#cbd5e1');

        doc.save();
        doc.rect(ox, oy, pw, ph).fill(bgColor);
        doc.rect(ox, oy, pw, ph).stroke('#94a3b8');

        // Draw background guides
        const bgType = String(pg.background_type || 'blank');
        if (bgType === 'grid' || bgType === 'graph' || bgType === 'blueprint') {
          const step = bgType === 'graph' ? 14 : 20;
          doc.strokeColor(gColor).lineWidth(0.35);
          for (let x = ox + step; x < ox + pw; x += step) {
            doc.moveTo(x, oy).lineTo(x, oy + ph).stroke();
          }
          for (let y = oy + step; y < oy + ph; y += step) {
            doc.moveTo(ox, y).lineTo(ox + pw, y).stroke();
          }
        } else if (bgType === 'lined' || bgType === 'tracing') {
          doc.strokeColor(gColor).lineWidth(0.5);
          for (let y = oy + 24; y < oy + ph; y += 22) {
            doc.moveTo(ox, y).lineTo(ox + pw, y).stroke();
          }
        } else if (bgType === 'axis') {
          doc.strokeColor('#64748b').lineWidth(0.8);
          doc.moveTo(ox, oy + ph / 2).lineTo(ox + pw, oy + ph / 2).stroke();
          doc.moveTo(ox + pw / 2, oy).lineTo(ox + pw / 2, oy + ph).stroke();
        }

        const objects = safeJson<any[]>(pg.objects_json, []);
        // Heuristic: support both new 2400x1500 logical canvas and legacy 1000x600 objects
        const isHighRes = objects.some(
          (o) =>
            (o.x1 || 0) > 1020 ||
            (o.x2 || 0) > 1020 ||
            (o.y1 || 0) > 620 ||
            (o.y2 || 0) > 620 ||
            (Array.isArray(o.points) && o.points.some((p: any) => p.x > 1020 || p.y > 620))
        );
        const sx = pw / (isHighRes ? 2400 : 1000);
        const sy = ph / (isHighRes ? 1500 : 600);

        for (const o of objects) {
          const color = isSafeHexColor(o.color, '#0f172a');
          const fill = o.fillColor && /^#[0-9a-f]{3,8}$/i.test(String(o.fillColor)) ? String(o.fillColor) : null;
          const lw = Math.max(0.6, Math.min(10, (Number(o.width) || 2) * (isHighRes ? 0.5 : 0.85)));
          const alpha = typeof o.opacity === 'number' ? Math.max(0.15, Math.min(1, o.opacity)) : o.type === 'highlighter' ? 0.35 : 1;

          doc.save();
          doc.strokeOpacity(alpha).fillOpacity(alpha);
          doc.strokeColor(color).fillColor(fill || color).lineWidth(o.type === 'highlighter' ? lw * 3 : lw);
          if (o.dashed) doc.dash(5, { space: 3 });

          const x1 = ox + (Number(o.x1) || 0) * sx;
          const y1 = oy + (Number(o.y1) || 0) * sy;
          const x2 = ox + (Number(o.x2) || 0) * sx;
          const y2 = oy + (Number(o.y2) || 0) * sy;

          if (['pen', 'pencil', 'highlighter', 'marker', 'calligraphy', 'graph_plot'].includes(o.type) && Array.isArray(o.points) && o.points.length > 1) {
            doc.moveTo(ox + o.points[0].x * sx, oy + o.points[0].y * sy);
            for (let i = 1; i < o.points.length; i++) {
              doc.lineTo(ox + o.points[i].x * sx, oy + o.points[i].y * sy);
            }
            doc.stroke();
          } else if (o.type === 'line' || o.type === 'arrow' || o.type === 'dimension') {
            doc.moveTo(x1, y1).lineTo(x2, y2).stroke();
            if (o.type === 'dimension' && o.dimLabel) {
              doc.fillOpacity(1).fillColor(color).fontSize(8).text(String(o.dimLabel), (x1 + x2) / 2 - 18, (y1 + y2) / 2 - 10);
            }
          } else if (o.type === 'rect') {
            const rx = Math.min(x1, x2);
            const ry = Math.min(y1, y2);
            const rw = Math.abs(x2 - x1);
            const rh = Math.abs(y2 - y1);
            if (fill) {
              doc.rect(rx, ry, rw, rh).fillAndStroke(fill, color);
            } else {
              doc.rect(rx, ry, rw, rh).stroke();
            }
          } else if (o.type === 'circle') {
            const rx = Math.max(1.5, Math.abs(x2 - x1) / 2);
            const ry = Math.max(1.5, Math.abs(y2 - y1) / 2);
            if (fill) {
              doc.ellipse((x1 + x2) / 2, (y1 + y2) / 2, rx, ry).fillAndStroke(fill, color);
            } else {
              doc.ellipse((x1 + x2) / 2, (y1 + y2) / 2, rx, ry).stroke();
            }
          } else if (o.type === 'triangle') {
            const tx = (x1 + x2) / 2;
            doc.moveTo(tx, Math.min(y1, y2)).lineTo(Math.max(x1, x2), Math.max(y1, y2)).lineTo(Math.min(x1, x2), Math.max(y1, y2)).closePath();
            if (fill) doc.fillAndStroke(fill, color);
            else doc.stroke();
          } else if (o.type === 'polygon' && Array.isArray(o.points) && o.points.length >= 3) {
            doc.moveTo(ox + o.points[0].x * sx, oy + o.points[0].y * sy);
            for (let i = 1; i < o.points.length; i++) {
              doc.lineTo(ox + o.points[i].x * sx, oy + o.points[i].y * sy);
            }
            doc.closePath();
            if (fill) doc.fillAndStroke(fill, color);
            else doc.stroke();
          } else if (o.type === 'angle' && Array.isArray(o.points) && o.points.length >= 3) {
            const [a, v, b] = o.points;
            doc.moveTo(ox + a.x * sx, oy + a.y * sy).lineTo(ox + v.x * sx, oy + v.y * sy).lineTo(ox + b.x * sx, oy + b.y * sy).stroke();
            if (o.angleDeg !== undefined) {
              doc.fontSize(8).fillColor(color).text(`${Math.round(Number(o.angleDeg))}°`, ox + v.x * sx + 8, oy + v.y * sy - 10);
            }
          } else if (o.type === 'sticky') {
            const rx = Math.min(x1, x2);
            const ry = Math.min(y1, y2);
            const rw = Math.max(60, Math.abs(x2 - x1));
            const rh = Math.max(36, Math.abs(y2 - y1));
            doc.rect(rx, ry, rw, rh).fillAndStroke(fill || '#fef08a', '#ca8a04');
            doc.fillColor('#1e293b').fontSize(8.5).text(String(o.text || ''), rx + 5, ry + 5, { width: rw - 10 });
          } else if (o.type === 'table' && o.rows && o.cols) {
            const rx = Math.min(x1, x2);
            const ry = Math.min(y1, y2);
            const rw = Math.max(60, Math.abs(x2 - x1));
            const rh = Math.max(40, Math.abs(y2 - y1));
            const cw = rw / o.cols;
            const ch = rh / o.rows;
            doc.rect(rx, ry, rw, rh).stroke();
            for (let r = 1; r < o.rows; r++) doc.moveTo(rx, ry + r * ch).lineTo(rx + rw, ry + r * ch).stroke();
            for (let c = 1; c < o.cols; c++) doc.moveTo(rx + c * cw, ry).lineTo(rx + c * cw, ry + rh).stroke();
          } else if (o.type === 'text' || o.type === 'formula') {
            doc.fontSize(o.type === 'formula' ? 12 : 10).fillColor(color).text(String(o.text || ''), x1 || ox + 16, y1 || oy + 16);
          }
          doc.undash();
          doc.restore();
        }
        doc.restore();
      });
    }
    doc.end();
  });

  // =========================================================================
  // 8. LIVE CHAT, Q&A, EMOJI REACTIONS & HAND RAISING
  // =========================================================================
  router.post('/vc/sessions/:id/chat', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });
    if (!sess.chat_enabled && !isHostRole(myRole)) {
      return res.status(403).json({ error: 'Classroom chat is currently paused by the teacher.' });
    }

    const content = String(req.body?.content || '').trim().slice(0, 2000);
    if (!content) return res.status(400).json({ error: 'Message content cannot be empty.' });

    const id = `vcm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const nowIso = new Date().toISOString();
    const recipientUserId = String(req.body?.recipientUserId || '').trim();
    const isQuestion = Boolean(req.body?.isQuestion);

    await dbExecute(
      `INSERT INTO vc_chat_messages (
        id, session_id, school_id, breakout_id, sender_user_id, sender_name, sender_role,
        recipient_user_id, message_type, content, attachment_file_id, attachment_name,
        reactions_json, is_question, is_answered, is_deleted, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, 0, 0, ?)`,
      [
        id,
        sess.id,
        sess.school_id,
        String(req.body?.breakoutId || ''),
        req.auth!.user.id,
        req.auth!.user.display_name || req.auth!.user.email,
        myRole,
        recipientUserId,
        String(req.body?.messageType || 'text'),
        content,
        String(req.body?.attachmentFileId || ''),
        String(req.body?.attachmentName || ''),
        isQuestion ? 1 : 0,
        nowIso,
      ]
    );
    await dbExecute(
      `UPDATE vc_participants SET engagement_events_count = engagement_events_count + 1, updated_at = ? WHERE session_id = ? AND user_id = ?`,
      [nowIso, sess.id, req.auth!.user.id]
    ).catch(() => {});

    const message = {
      id,
      session_id: sess.id,
      breakout_id: String(req.body?.breakoutId || ''),
      sender_user_id: req.auth!.user.id,
      sender_name: req.auth!.user.display_name || req.auth!.user.email,
      sender_role: myRole,
      recipient_user_id: recipientUserId,
      message_type: String(req.body?.messageType || 'text'),
      content,
      attachment_file_id: String(req.body?.attachmentFileId || ''),
      attachment_name: String(req.body?.attachmentName || ''),
      reactions: {},
      isQuestion,
      isAnswered: false,
      created_at: nowIso,
    };

    if (recipientUserId) {
      broadcastToSession(sess.id, 'chat:message', message, { hostsAndUserId: recipientUserId });
    } else {
      broadcastToSession(sess.id, 'chat:message', message);
    }
    res.status(201).json({ message });
  });

  router.post('/vc/sessions/:id/chat/:msgId/react', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const msg = await dbQueryOne<any>(`SELECT * FROM vc_chat_messages WHERE id = ? AND session_id = ?`, [req.params.msgId, sess.id]);
    if (!msg) return res.status(404).json({ error: 'Message not found.' });

    const emoji = String(req.body?.emoji || '').slice(0, 8);
    if (!emoji) return res.status(400).json({ error: 'Emoji required.' });
    const reactions = safeJson<Record<string, string[]>>(msg.reactions_json, {});
    const arr = new Set(reactions[emoji] || []);
    if (arr.has(req.auth!.user.id)) arr.delete(req.auth!.user.id);
    else arr.add(req.auth!.user.id);
    reactions[emoji] = Array.from(arr);

    await dbExecute(`UPDATE vc_chat_messages SET reactions_json = ? WHERE id = ?`, [JSON.stringify(reactions), msg.id]);
    broadcastToSession(sess.id, 'chat:react', { msgId: msg.id, reactions });
    res.json({ ok: true, reactions });
  });

  router.delete('/vc/sessions/:id/chat/:msgId', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only the host can delete classroom messages.' });

    await dbExecute(`UPDATE vc_chat_messages SET is_deleted = 1 WHERE id = ? AND session_id = ?`, [req.params.msgId, sess.id]);
    broadcastToSession(sess.id, 'chat:delete', { msgId: req.params.msgId });
    res.json({ ok: true });
  });

  router.post('/vc/sessions/:id/hand', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });

    const raised = Boolean(req.body?.raised);
    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE vc_participants
       SET hand_raised = ?, hand_raised_at = ?, engagement_events_count = engagement_events_count + ?, updated_at = ?
       WHERE session_id = ? AND user_id = ?`,
      [raised ? 1 : 0, raised ? nowIso : null, raised ? 1 : 0, nowIso, sess.id, req.auth!.user.id]
    );
    const queue = await dbQueryAll<any>(
      `SELECT user_id, display_name, hand_raised_at FROM vc_participants WHERE session_id = ? AND hand_raised = 1 ORDER BY hand_raised_at ASC`,
      [sess.id]
    );
    broadcastToSession(sess.id, 'hand:updated', {
      userId: req.auth!.user.id,
      displayName: req.auth!.user.display_name || req.auth!.user.email,
      raised,
      queue,
    });
    res.json({ ok: true, raised, queue });
  });

  // =========================================================================
  // 9. LIVE POLLS & QUIZZES
  // =========================================================================
  router.post('/vc/sessions/:id/polls', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can launch live polls or quizzes.' });

    const b = req.body || {};
    const question = String(b.question || '').trim();
    if (!question) return res.status(400).json({ error: 'Poll question is required.' });
    const pollType = ['mcq', 'true_false', 'short_answer'].includes(String(b.pollType)) ? String(b.pollType) : 'mcq';
    const options =
      pollType === 'true_false'
        ? ['True / Vrai', 'False / Faux']
        : pollType === 'short_answer'
        ? []
        : Array.isArray(b.options)
        ? b.options.map((o: any) => String(o || '').trim()).filter(Boolean)
        : [];
    const durationSec = Math.max(0, Math.min(3600, Number(b.durationSeconds) || 0));
    const closesAt = durationSec > 0 ? new Date(Date.now() + durationSec * 1000).toISOString() : null;
    const id = `vcpl_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const nowIso = new Date().toISOString();

    await dbExecute(
      `INSERT INTO vc_polls (id, session_id, school_id, created_by, question, poll_type, options_json, correct_option, duration_seconds, status, closes_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
      [id, sess.id, sess.school_id, req.auth!.user.id, question, pollType, JSON.stringify(options), String(b.correctOption || '').trim(), durationSec, closesAt, nowIso]
    );

    const poll = {
      id,
      session_id: sess.id,
      question,
      poll_type: pollType,
      options,
      duration_seconds: durationSec,
      status: 'open',
      closes_at: closesAt,
      created_at: nowIso,
      totalResponses: 0,
      tally: {},
      responses: [],
    };
    broadcastToSession(sess.id, 'poll:opened', { poll });
    res.status(201).json({ poll });
  });

  router.post('/vc/sessions/:id/polls/:pollId/respond', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });

    const poll = await dbQueryOne<any>(`SELECT * FROM vc_polls WHERE id = ? AND session_id = ?`, [req.params.pollId, sess.id]);
    if (!poll || poll.status !== 'open') return res.status(400).json({ error: 'This poll is closed.' });

    const answer = String(req.body?.answer || '').trim().slice(0, 1000);
    if (!answer) return res.status(400).json({ error: 'Answer cannot be empty.' });

    const hasCorrect = Boolean(poll.correct_option && String(poll.correct_option).trim());
    const isCorrect =
      poll.poll_type !== 'short_answer' && hasCorrect
        ? answer.toLowerCase() === String(poll.correct_option).trim().toLowerCase()
          ? 1
          : 0
        : null;
    const autoScore = isCorrect === 1 ? 1 : isCorrect === 0 ? 0 : null;
    const nowIso = new Date().toISOString();

    await dbExecute(
      `INSERT INTO vc_poll_responses (id, poll_id, session_id, school_id, user_id, user_name, answer_text, is_correct, score, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (poll_id, user_id) DO UPDATE SET answer_text = excluded.answer_text, is_correct = excluded.is_correct, score = excluded.score, submitted_at = excluded.submitted_at`,
      [
        `vcpr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        poll.id,
        sess.id,
        sess.school_id,
        req.auth!.user.id,
        req.auth!.user.display_name || req.auth!.user.email,
        answer,
        isCorrect,
        autoScore,
        nowIso,
      ]
    );
    await dbExecute(
      `UPDATE vc_participants SET engagement_events_count = engagement_events_count + 1, updated_at = ? WHERE session_id = ? AND user_id = ?`,
      [nowIso, sess.id, req.auth!.user.id]
    ).catch(() => {});

    const allResps = await dbQueryAll<any>(`SELECT answer_text FROM vc_poll_responses WHERE poll_id = ?`, [poll.id]);
    const tally: Record<string, number> = {};
    for (const r of allResps) tally[r.answer_text] = (tally[r.answer_text] || 0) + 1;
    broadcastToSession(sess.id, 'poll:response_count', { pollId: poll.id, totalResponses: allResps.length, tally });
    res.json({ ok: true, isCorrect: isCorrect === null ? null : Boolean(isCorrect), totalResponses: allResps.length, tally });
  });

  router.post('/vc/sessions/:id/polls/:pollId/close', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Moderator permissions required.' });
    await dbExecute(`UPDATE vc_polls SET status = 'closed' WHERE id = ? AND session_id = ?`, [req.params.pollId, sess.id]);
    broadcastToSession(sess.id, 'poll:closed', { pollId: req.params.pollId });
    res.json({ ok: true });
  });

  router.patch('/vc/sessions/:id/polls/:pollId/grade', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Moderator permissions required.' });

    const { responseId, score, feedback } = req.body || {};
    await dbExecute(
      `UPDATE vc_poll_responses SET score = ?, teacher_feedback = ? WHERE id = ? AND poll_id = ?`,
      [Number(score ?? 0), String(feedback || ''), String(responseId || ''), req.params.pollId]
    );
    res.json({ ok: true });
  });

  // =========================================================================
  // 10. BREAKOUT ROOMS
  // =========================================================================
  router.post('/vc/sessions/:id/breakouts', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only the teacher can manage breakout rooms.' });

    const count = Math.max(1, Math.min(12, Number(req.body?.count) || 2));
    const durationMin = Math.max(5, Math.min(90, Number(req.body?.durationMinutes) || 15));
    const autoAssign = Boolean(req.body?.autoAssign);
    const endsAt = new Date(Date.now() + durationMin * 60_000).toISOString();
    const nowIso = new Date().toISOString();

    await dbExecute(`UPDATE vc_breakout_rooms SET status = 'closed' WHERE session_id = ?`, [sess.id]);

    const students = autoAssign
      ? await dbQueryAll<{ user_id: string }>(
          `SELECT user_id FROM vc_participants WHERE session_id = ? AND role_in_room = 'student' AND admission_status = 'admitted'`,
          [sess.id]
        )
      : [];

    const created: any[] = [];
    for (let i = 0; i < count; i++) {
      const id = `vcbr_${Date.now()}_${i}_${crypto.randomBytes(2).toString('hex')}`;
      const assigned = students.filter((_s, idx) => idx % count === i).map((s) => s.user_id);
      const label = String(req.body?.labels?.[i] || `Group ${i + 1}`);
      const lkRoom = `${sess.room_name}_grp${i + 1}`;
      await dbExecute(
        `INSERT INTO vc_breakout_rooms (id, session_id, school_id, room_label, livekit_room_name, assigned_user_ids_json, duration_minutes, ends_at, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
        [id, sess.id, sess.school_id, label, lkRoom, JSON.stringify(assigned), durationMin, endsAt, nowIso]
      );
      created.push({
        id,
        session_id: sess.id,
        room_label: label,
        livekit_room_name: lkRoom,
        assignedUserIds: assigned,
        duration_minutes: durationMin,
        ends_at: endsAt,
        status: 'active',
      });
    }
    broadcastToSession(sess.id, 'breakout:sync', { breakoutRooms: created });
    res.status(201).json({ breakoutRooms: created });
  });

  router.post('/vc/sessions/:id/breakouts/broadcast', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can broadcast to all rooms.' });
    const message = String(req.body?.message || '').trim().slice(0, 500);
    if (!message) return res.status(400).json({ error: 'Announcement text required.' });
    broadcastToSession(sess.id, 'breakout:broadcast', { message, from: req.auth!.user.display_name });
    res.json({ ok: true });
  });

  router.post('/vc/sessions/:id/breakouts/recall', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can close breakout rooms.' });
    await dbExecute(`UPDATE vc_breakout_rooms SET status = 'closed' WHERE session_id = ?`, [sess.id]);
    await dbExecute(`UPDATE vc_participants SET current_breakout_id = '' WHERE session_id = ?`, [sess.id]);
    broadcastToSession(sess.id, 'breakout:recall', {});
    res.json({ ok: true });
  });

  // =========================================================================
  // 11. MATERIALS & ASSIGNMENTS
  // =========================================================================
  router.post('/vc/sessions/:id/materials', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can share materials or assignments.' });

    const b = req.body || {};
    const title = String(b.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Title is required.' });
    if (b.externalUrl && !isSafeExternalUrl(String(b.externalUrl))) {
      return res.status(400).json({ error: 'External URL must use http:// or https://.' });
    }

    let fileId = '';
    let fileName = '';
    let mimeType = '';
    if (b.base64Content && b.originalFileName) {
      try {
        const stored = await storeFileUnified({
          schoolId: sess.school_id,
          originalName: String(b.originalFileName),
          mimeType: String(b.mimeType || 'application/octet-stream'),
          base64Content: String(b.base64Content),
          entityType: 'vc_material',
          entityId: sess.id,
          accessLevel: 'private',
          ownerUserId: req.auth!.user.id,
        });
        fileId = stored.id;
        fileName = stored.originalFilename;
        mimeType = stored.mimeType;
      } catch (err: any) {
        return res.status(err?.status || 400).json({ error: err?.message || 'Cloud upload failed.' });
      }
    }

    const id = `vcmat_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const nowIso = new Date().toISOString();
    await dbExecute(
      `INSERT INTO vc_materials (id, session_id, school_id, uploaded_by, uploaded_by_name, material_type, title, description, file_id, file_name, mime_type, external_url, due_date, max_marks, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        sess.id,
        sess.school_id,
        req.auth!.user.id,
        req.auth!.user.display_name || req.auth!.user.email,
        ['notes', 'pdf', 'slides', 'image', 'video', 'assignment'].includes(String(b.materialType)) ? String(b.materialType) : 'notes',
        title,
        String(b.description || ''),
        fileId,
        fileName,
        mimeType,
        String(b.externalUrl || ''),
        b.dueDate ? String(b.dueDate) : null,
        b.maxMarks ? Number(b.maxMarks) : null,
        nowIso,
      ]
    );
    const saved = await dbQueryOne<any>(`SELECT * FROM vc_materials WHERE id = ?`, [id]);
    broadcastToSession(sess.id, 'material:added', { material: saved });
    res.status(201).json({ material: saved });
  });

  router.get('/vc/sessions/:id/materials/:matId/access', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });

    const mat = await dbQueryOne<any>(
      `SELECT * FROM vc_materials WHERE id = ? AND session_id = ?`,
      [req.params.matId, sess.id]
    );
    if (!mat) return res.status(404).json({ error: 'Material not found.' });

    if (mat.file_id) {
      try {
        const access = await getSignedOrLocalAccess(mat.file_id, sess.school_id, 900);
        return res.json({ url: access.url, fileName: mat.file_name || 'download', mimeType: mat.mime_type || 'application/octet-stream' });
      } catch (err: any) {
        return res.status(404).json({ error: err?.message || 'File unavailable.' });
      }
    }
    if (mat.external_url && isSafeExternalUrl(String(mat.external_url))) {
      return res.json({ url: mat.external_url, fileName: mat.title || 'link' });
    }
    return res.status(404).json({ error: 'No downloadable file attached to this material.' });
  });

  router.post('/vc/sessions/:id/materials/:matId/submissions', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });

    const b = req.body || {};
    let fileId = '';
    let fileName = '';
    if (b.base64Content && b.originalFileName) {
      const stored = await storeFileUnified({
        schoolId: sess.school_id,
        originalName: String(b.originalFileName),
        mimeType: String(b.mimeType || 'application/octet-stream'),
        base64Content: String(b.base64Content),
        entityType: 'vc_submission',
        entityId: req.params.matId,
        accessLevel: 'private',
        ownerUserId: req.auth!.user.id,
      });
      fileId = stored.id;
      fileName = stored.originalFilename;
    }

    const stuIds = await resolveUserStudentIds(sess.school_id, req.auth!.user);
    const id = `vcsub_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const nowIso = new Date().toISOString();
    await dbExecute(
      `INSERT INTO vc_assignment_submissions (id, material_id, session_id, school_id, student_user_id, student_id, student_name, submission_text, file_id, file_name, status, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?)
       ON CONFLICT (material_id, student_user_id) DO UPDATE SET submission_text = excluded.submission_text, file_id = COALESCE(NULLIF(excluded.file_id, ''), vc_assignment_submissions.file_id), file_name = COALESCE(NULLIF(excluded.file_name, ''), vc_assignment_submissions.file_name), status = 'submitted', submitted_at = excluded.submitted_at`,
      [id, req.params.matId, sess.id, sess.school_id, req.auth!.user.id, stuIds[0] || '', req.auth!.user.display_name || req.auth!.user.email, String(b.submissionText || ''), fileId, fileName, nowIso]
    );
    res.status(201).json({ ok: true });
  });

  router.get('/vc/sessions/:id/materials/:matId/submissions', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });

    const rows = isHostRole(myRole)
      ? await dbQueryAll<any>(`SELECT * FROM vc_assignment_submissions WHERE material_id = ? ORDER BY submitted_at DESC`, [req.params.matId])
      : await dbQueryAll<any>(`SELECT * FROM vc_assignment_submissions WHERE material_id = ? AND student_user_id = ?`, [req.params.matId, req.auth!.user.id]);
    res.json({ submissions: rows });
  });

  router.patch('/vc/sessions/:id/materials/:matId/submissions/:subId/grade', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers can grade submissions.' });

    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE vc_assignment_submissions SET score = ?, feedback = ?, status = ?, graded_at = ?, graded_by = ? WHERE id = ? AND material_id = ?`,
      [
        Number(req.body?.score ?? 0),
        String(req.body?.feedback || ''),
        req.body?.status === 'returned' ? 'returned' : 'graded',
        nowIso,
        req.auth!.user.display_name || req.auth!.user.email,
        req.params.subId,
        req.params.matId,
      ]
    );
    res.json({ ok: true });
  });

  // =========================================================================
  // 12. RECORDING (HONEST LIVEKIT EGRESS — NEVER FAKES RECORDINGS)
  // =========================================================================
  router.post('/vc/sessions/:id/recording/start', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only the host can start recording.' });

    const settings = await getVcSchoolSettings(sess.school_id);
    if (!settings.recordingEnabled) {
      return res.status(403).json({ error: 'Recording is disabled by school policy.' });
    }
    if (settings.requireGuardianConsent && !req.body?.consentConfirmed) {
      return res.status(400).json({ error: 'Please confirm participant/guardian recording consent before starting.' });
    }

    const egressRes = await livekitStartRecording(sess.room_name);
    const id = `vcrec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + settings.recordingRetentionDays * 86_400_000).toISOString();

    if (egressRes.error || !egressRes.egressId) {
      await dbExecute(
        `INSERT INTO vc_recordings (id, session_id, school_id, title, started_by, status, consent_confirmed, error_message, expires_at, started_at, ended_at)
         VALUES (?, ?, ?, ?, ?, 'failed', 1, ?, ?, ?, ?)`,
        [id, sess.id, sess.school_id, `${sess.title} Recording`, req.auth!.user.id, egressRes.error || 'Egress unavailable', expiresAt, nowIso, nowIso]
      );
      return res.status(503).json({ error: egressRes.error || 'Recording provider is not configured.' });
    }

    await dbExecute(
      `INSERT INTO vc_recordings (id, session_id, school_id, title, started_by, livekit_egress_id, status, consent_confirmed, expires_at, started_at)
       VALUES (?, ?, ?, ?, ?, ?, 'recording', 1, ?, ?)`,
      [id, sess.id, sess.school_id, `${sess.title} Recording`, req.auth!.user.id, egressRes.egressId, expiresAt, nowIso]
    );
    await dbExecute(`UPDATE vc_sessions SET livekit_egress_id = ?, updated_at = ? WHERE id = ?`, [egressRes.egressId, nowIso, sess.id]);
    broadcastToSession(sess.id, 'recording:status', { status: 'recording', recordingId: id });
    res.status(201).json({ ok: true, recordingId: id, egressId: egressRes.egressId });
  });

  router.post('/vc/sessions/:id/recording/stop', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only the host can stop recording.' });

    const nowIso = new Date().toISOString();
    if (sess.livekit_egress_id) {
      await livekitStopRecording(sess.livekit_egress_id);
    }
    await dbExecute(`UPDATE vc_recordings SET status = 'processing', ended_at = ? WHERE session_id = ? AND status = 'recording'`, [nowIso, sess.id]);
    await dbExecute(`UPDATE vc_sessions SET livekit_egress_id = '', updated_at = ? WHERE id = ?`, [nowIso, sess.id]);
    broadcastToSession(sess.id, 'recording:status', { status: 'processing' });
    res.json({ ok: true });
  });

  router.get('/vc/recordings/:recId/access', async (req: Request, res: Response) => {
    const rec = await dbQueryOne<any>(`SELECT * FROM vc_recordings WHERE id = ?`, [req.params.recId]);
    if (!rec || rec.status === 'deleted') return res.status(404).json({ error: 'Recording not found.' });
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [rec.session_id]);
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });
    if (!rec.file_id) {
      return res.status(404).json({ error: rec.error_message || 'Recording file is still processing or unavailable in cloud storage.' });
    }
    const access = await getSignedOrLocalAccess(rec.file_id, rec.school_id, 900);
    res.json({ url: access.url });
  });

  router.delete('/vc/recordings/:recId', async (req: Request, res: Response) => {
    const rec = await dbQueryOne<any>(`SELECT * FROM vc_recordings WHERE id = ?`, [req.params.recId]);
    if (!rec) return res.status(404).json({ error: 'Recording not found.' });
    if (!isSchoolAdmin(req) && rec.started_by !== req.auth!.user.id) {
      return res.status(403).json({ error: 'Unauthorized to delete this recording.' });
    }
    await dbExecute(`UPDATE vc_recordings SET status = 'deleted' WHERE id = ?`, [rec.id]);
    res.json({ ok: true });
  });

  router.get('/vc/sessions/:id/absent-students', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers or admins can view absent students.' });

    const participants = await dbQueryAll<any>(
      `SELECT user_id, student_id, display_name, attendance_status, total_duration_seconds FROM vc_participants WHERE session_id = ?`,
      [sess.id]
    ).catch(() => []);
    const partByStuId = new Map(participants.filter((p) => p.student_id).map((p) => [p.student_id, p]));
    const invitedIds = safeJson<string[]>(sess.invited_student_ids_json, []);

    // Pull class roster so students who never clicked Join are also listed as absent
    const roster = sess.class_level_id
      ? await dbQueryAll<any>(
          `SELECT id, first_name, last_name, admission_number, guardian_phone, guardian_email
           FROM students
           WHERE school_id = ? AND status = 'active' AND class_level_id = ?
             ${sess.class_section_id ? 'AND class_section_id = ?' : ''}
           ORDER BY first_name ASC LIMIT 300`,
          sess.class_section_id ? [sess.school_id, sess.class_level_id, sess.class_section_id] : [sess.school_id, sess.class_level_id]
        ).catch(() => [])
      : [];

    const absentList: any[] = [];
    const seen = new Set<string>();
    for (const st of roster) {
      const p = partByStuId.get(st.id);
      if (!p || p.attendance_status === 'absent' || p.attendance_status === 'partial') {
        seen.add(st.id);
        absentList.push({
          studentId: st.id,
          userId: p?.user_id || '',
          name: `${st.first_name || ''} ${st.last_name || ''}`.trim() || st.admission_number,
          admissionNumber: st.admission_number || '',
          status: p?.attendance_status || 'absent',
          guardianPhone: st.guardian_phone || '',
          guardianEmail: st.guardian_email || '',
        });
      }
    }
    for (const p of participants) {
      if ((p.attendance_status === 'absent' || p.attendance_status === 'partial') && !seen.has(p.student_id)) {
        absentList.push({
          studentId: p.student_id || '',
          userId: p.user_id || '',
          name: p.display_name,
          admissionNumber: '',
          status: p.attendance_status,
          guardianPhone: '',
          guardianEmail: '',
        });
      }
    }
    // Also include explicitly invited IDs if class_level_id wasn't set
    if (roster.length === 0 && invitedIds.length > 0) {
      const ph = invitedIds.map(() => '?').join(', ');
      const invitedRows = await dbQueryAll<any>(
        `SELECT id, first_name, last_name, admission_number, guardian_phone, guardian_email FROM students WHERE school_id = ? AND id IN (${ph})`,
        [sess.school_id, ...invitedIds]
      ).catch(() => []);
      for (const st of invitedRows) {
        const p = partByStuId.get(st.id);
        if (!seen.has(st.id) && (!p || p.attendance_status === 'absent' || p.attendance_status === 'partial')) {
          absentList.push({
            studentId: st.id,
            userId: p?.user_id || '',
            name: `${st.first_name || ''} ${st.last_name || ''}`.trim(),
            admissionNumber: st.admission_number || '',
            status: p?.attendance_status || 'absent',
            guardianPhone: st.guardian_phone || '',
            guardianEmail: st.guardian_email || '',
          });
        }
      }
    }

    res.json({ sessionTitle: sess.title, absentStudents: absentList });
  });

  router.post('/vc/sessions/:id/recordings/upload-local', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers or admins can upload lesson recordings.' });

    const b = req.body || {};
    const title = String(b.title || `${sess.title} (Catch-up Recording)`).trim().slice(0, 180);
    const mimeType = String(b.mimeType || 'video/webm').split(';')[0].trim().toLowerCase();
    if (!['video/webm', 'video/mp4', 'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav'].includes(mimeType)) {
      return res.status(400).json({ error: 'Unsupported recording format. Please use WebM, MP4, M4A, OGG, MP3, or WAV.' });
    }
    if (!b.base64Content || !b.originalFileName) {
      return res.status(400).json({ error: 'Recording file data is required.' });
    }

    const settings = await getVcSchoolSettings(sess.school_id);
    let stored;
    try {
      stored = await storeFileUnified({
        schoolId: sess.school_id,
        originalName: String(b.originalFileName),
        mimeType,
        base64Content: String(b.base64Content),
        entityType: 'vc_recording',
        entityId: sess.id,
        accessLevel: 'private',
        ownerUserId: req.auth!.user.id,
        maxBytes: 12 * 1024 * 1024,
      });
    } catch (err: any) {
      return res.status(err?.status || 400).json({
        error: err?.message || 'Unable to store recording in cloud storage. You can still keep the downloaded copy on your device.',
      });
    }

    const id = `vcrec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + settings.recordingRetentionDays * 86_400_000).toISOString();
    const durationSec = Math.max(0, Math.round(Number(b.durationSeconds) || 0));

    await dbExecute(
      `INSERT INTO vc_recordings (
        id, session_id, school_id, title, started_by, livekit_egress_id, storage_provider,
        storage_bucket, object_key, file_id, mime_type, duration_seconds, file_size,
        status, consent_confirmed, error_message, expires_at, started_at, ended_at
      ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, 'ready', ?, '', ?, ?, ?)`,
      [
        id,
        sess.id,
        sess.school_id,
        title,
        req.auth!.user.id,
        stored.storageProvider,
        stored.storageBucket,
        stored.objectKey,
        stored.id,
        mimeType,
        durationSec,
        stored.fileSize,
        b.consentConfirmed ? 1 : 0,
        expiresAt,
        nowIso,
        nowIso,
      ]
    );

    // Optionally also publish into lesson materials so absent students see it right away
    if (b.shareAsMaterial !== false) {
      const matId = `vcmat_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      await dbExecute(
        `INSERT INTO vc_materials (id, session_id, school_id, uploaded_by, uploaded_by_name, material_type, title, description, file_id, file_name, mime_type, external_url, created_at)
         VALUES (?, ?, ?, ?, ?, 'video', ?, ?, ?, ?, ?, '', ?)`,
        [
          matId,
          sess.id,
          sess.school_id,
          req.auth!.user.id,
          req.auth!.user.display_name || req.auth!.user.email,
          title,
          String(b.noteForStudents || 'Recorded lesson shared for students who missed class.').slice(0, 500),
          stored.id,
          stored.originalFilename,
          mimeType,
          nowIso,
        ]
      ).catch(() => {});
      const mat = await dbQueryOne<any>(`SELECT * FROM vc_materials WHERE id = ?`, [matId]).catch(() => null);
      if (mat) broadcastToSession(sess.id, 'material:added', { material: mat });
    }

    await logVcAudit({
      schoolId: sess.school_id,
      sessionId: sess.id,
      actorUserId: req.auth!.user.id,
      actorName: req.auth!.user.display_name || req.auth!.user.email,
      action: 'vc_local_recording_uploaded',
      details: { recordingId: id, fileSize: stored.fileSize, mimeType, durationSeconds: durationSec },
    });

    broadcastToSession(sess.id, 'recording:status', { status: 'ready', recordingId: id });
    res.status(201).json({
      ok: true,
      recording: await dbQueryOne<any>(`SELECT * FROM vc_recordings WHERE id = ?`, [id]),
    });
  });

  router.post('/vc/sessions/:id/recordings/:recId/notify-absent', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers or admins can notify absent students.' });

    const rec = await dbQueryOne<any>(`SELECT * FROM vc_recordings WHERE id = ? AND session_id = ?`, [req.params.recId, sess.id]);
    if (!rec) return res.status(404).json({ error: 'Recording not found.' });

    const note = String(req.body?.message || '').trim().slice(0, 800);
    const targetUserIds: string[] = Array.isArray(req.body?.recipientUserIds)
      ? req.body.recipientUserIds.map((x: any) => String(x || '').trim()).filter(Boolean)
      : [];

    const nowIso = new Date().toISOString();
    let notifiedCount = 0;

    // Post in-app message into classroom chat feed so absent students see it when opening the class
    const chatId = `vcm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const bodyText = note || `📹 Catch-up recording available: "${rec.title}". Open the Recordings or Materials tab to watch/listen.`;
    await dbExecute(
      `INSERT INTO vc_chat_messages (
        id, session_id, school_id, breakout_id, sender_user_id, sender_name, sender_role,
        recipient_user_id, message_type, content, attachment_file_id, attachment_name,
        reactions_json, is_question, is_answered, is_deleted, created_at
      ) VALUES (?, ?, ?, '', ?, ?, ?, '', 'announcement', ?, ?, ?, '{}', 0, 0, 0, ?)`,
      [
        chatId,
        sess.id,
        sess.school_id,
        req.auth!.user.id,
        req.auth!.user.display_name || req.auth!.user.email,
        myRole,
        bodyText,
        rec.file_id || '',
        rec.title,
        nowIso,
      ]
    ).catch(() => {});

    // Also log into internal messages table for each absent student with a linked portal account
    const recipientIds = targetUserIds.length > 0
      ? targetUserIds
      : (
          await dbQueryAll<{ user_id: string }>(
            `SELECT user_id FROM vc_participants WHERE session_id = ? AND attendance_status IN ('absent', 'partial') AND user_id != ''`,
            [sess.id]
          ).catch(() => [])
        ).map((r) => r.user_id);

    for (const uid of recipientIds) {
      await dbExecute(
        `INSERT INTO messages (id, school_id, sender_user_id, sender_name, sender_role, recipient_role_or_id, subject, body, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        [
          `msg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
          sess.school_id,
          req.auth!.user.id,
          req.auth!.user.display_name || req.auth!.user.email,
          myRole,
          uid,
          `Missed Class Recording: ${sess.title}`,
          bodyText,
          nowIso,
        ]
      ).catch(() => {});
      notifiedCount += 1;
    }

    await logVcAudit({
      schoolId: sess.school_id,
      sessionId: sess.id,
      actorUserId: req.auth!.user.id,
      actorName: req.auth!.user.display_name || req.auth!.user.email,
      action: 'vc_recording_shared_with_absent',
      details: { recordingId: rec.id, notifiedCount },
    });

    broadcastToSession(sess.id, 'chat:message', {
      id: chatId,
      session_id: sess.id,
      sender_user_id: req.auth!.user.id,
      sender_name: req.auth!.user.display_name || req.auth!.user.email,
      sender_role: myRole,
      recipient_user_id: '',
      message_type: 'announcement',
      content: bodyText,
      reactions: {},
      created_at: nowIso,
    });

    res.json({ ok: true, notifiedCount, announcementPosted: true });
  });

  // =========================================================================
  // 13. ATTENDANCE REPORT, CORRECTION & CSV EXPORT
  // =========================================================================
  router.get('/vc/sessions/:id/attendance', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!myRole) return res.status(403).json({ error: 'Unauthorized.' });

    const rows = isHostRole(myRole)
      ? await dbQueryAll<any>(`SELECT * FROM vc_participants WHERE session_id = ? ORDER BY role_in_room ASC, display_name ASC`, [sess.id])
      : await dbQueryAll<any>(`SELECT * FROM vc_participants WHERE session_id = ? AND user_id = ?`, [sess.id, req.auth!.user.id]);
    res.json({ session: mapSessionRow(sess), attendance: rows });
  });

  router.patch('/vc/sessions/:id/attendance/correct', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Only teachers or admins can adjust attendance.' });

    const { userId, attendanceStatus, notes } = req.body || {};
    if (!['present', 'late', 'partial', 'absent'].includes(String(attendanceStatus))) {
      return res.status(400).json({ error: 'Invalid attendance status.' });
    }
    await dbExecute(
      `UPDATE vc_participants SET attendance_status = ?, notes = ?, updated_at = ? WHERE session_id = ? AND user_id = ?`,
      [String(attendanceStatus), String(notes || '').slice(0, 300), new Date().toISOString(), sess.id, String(userId)]
    );
    res.json({ ok: true });
  });

  router.get('/vc/sessions/:id/attendance/export.csv', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [req.params.id]);
    if (!sess) return res.status(404).json({ error: 'Session not found.' });
    const myRole = await getSessionAuthorizedRole(sess, req.auth!.user, req.auth!.schoolId, Boolean(req.auth?.isPlatformSuperAdmin));
    if (!isHostRole(myRole)) return res.status(403).json({ error: 'Unauthorized.' });

    const rows = await dbQueryAll<any>(`SELECT * FROM vc_participants WHERE session_id = ? ORDER BY display_name ASC`, [sess.id]);
    const header = ['Student/User', 'Role', 'Attendance Status', 'First Joined', 'Last Left', 'Duration (min)', 'Reconnects', 'Engagement Events', 'Connection Quality', 'Notes']
      .map(csvCell)
      .join(',');
    const lines = rows.map((r) =>
      [
        r.display_name,
        r.role_in_room,
        r.attendance_status,
        r.first_joined_at || '',
        r.last_left_at || '',
        Math.round((Number(r.total_duration_seconds) || 0) / 60),
        r.reconnect_count || 0,
        r.engagement_events_count || 0,
        r.connection_quality || 'unknown',
        r.notes || '',
      ]
        .map(csvCell)
        .join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="attendance_${sess.id.slice(0, 12)}.csv"`);
    res.send([header, ...lines].join('\n'));
  });

  // =========================================================================
  // 14. PARENT PORTAL INTEGRATION
  // =========================================================================
  router.get('/vc/parent/overview', async (req: Request, res: Response) => {
    const schoolId = req.auth!.schoolId;
    const studentIds = await resolveUserStudentIds(schoolId, req.auth!.user);
    if (studentIds.length === 0) {
      return res.json({ children: [], sessions: [], attendance: [], assignments: [] });
    }
    const stuPh = studentIds.map(() => '?').join(', ');
    const children = await dbQueryAll<any>(
      `SELECT id, first_name, last_name, class_level_id, class_section_id, education_level_code FROM students WHERE school_id = ? AND id IN (${stuPh})`,
      [schoolId, ...studentIds]
    ).catch(() => []);
    const classLevelIds = children.map((c) => c.class_level_id).filter(Boolean);
    const sessions = await dbQueryAll<any>(
      `SELECT * FROM vc_sessions WHERE school_id = ? ORDER BY scheduled_start DESC LIMIT 80`,
      [schoolId]
    ).catch(() => []);
    const relevantSessions = sessions.filter((s) => {
      const invited = safeJson<string[]>(s.invited_student_ids_json, []);
      return (
        invited.some((id) => studentIds.includes(id)) ||
        classLevelIds.includes(s.class_level_id) ||
        s.education_level_code === 'nursery'
      );
    });
    const sessionIds = relevantSessions.map((s) => s.id);
    const sessPh = sessionIds.map(() => '?').join(', ');
    const attendance = sessionIds.length
      ? await dbQueryAll<any>(
          `SELECT * FROM vc_participants WHERE session_id IN (${sessPh}) AND student_id IN (${stuPh})`,
          [...sessionIds, ...studentIds]
        ).catch(() => [])
      : [];
    const assignments = sessionIds.length
      ? await dbQueryAll<any>(
          `SELECT * FROM vc_materials WHERE session_id IN (${sessPh}) AND material_type = 'assignment' ORDER BY due_date ASC`,
          sessionIds
        ).catch(() => [])
      : [];

    res.json({
      children,
      sessions: relevantSessions.map(mapSessionRow),
      attendance,
      assignments,
    });
  });

  router.post('/vc/parent/consent', async (req: Request, res: Response) => {
    const { sessionId, studentId } = req.body || {};
    if (!sessionId || !studentId) return res.status(400).json({ error: 'Session and student required.' });
    const myStudents = await resolveUserStudentIds(req.auth!.schoolId, req.auth!.user);
    if (!myStudents.includes(String(studentId))) {
      return res.status(403).json({ error: 'Not authorized for this student.' });
    }
    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE vc_participants SET guardian_consent_at = ?, guardian_consent_by = ?, updated_at = ? WHERE session_id = ? AND student_id = ?`,
      [nowIso, req.auth!.user.display_name || req.auth!.user.email, nowIso, String(sessionId), String(studentId)]
    );
    res.json({ ok: true, consentedAt: nowIso });
  });

  return router;
}
