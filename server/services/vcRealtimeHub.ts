import type { Server as HttpServer, IncomingMessage } from 'http';
import type { Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { dbExecute, dbQueryOne } from '../db.ts';
import { hashToken } from '../security.ts';
import { isPlatformSuperAdminEmail } from '../rbac.ts';
import {
  getSessionAuthorizedRole,
  computeAttendanceStatus,
} from './virtualClassroomService.ts';

interface ConnectedClient {
  ws?: WebSocket;
  sseRes?: Response;
  sessionId: string;
  schoolId: string;
  userId: string;
  displayName: string;
  roleInRoom: 'host' | 'co_teacher' | 'student' | 'observer';
  admissionStatus: 'waiting' | 'admitted' | 'removed' | 'banned';
  breakoutId: string;
  connectedAt: number;
}

const roomClients = new Map<string, Set<ConnectedClient>>();
let wssInstance: WebSocketServer | null = null;

function addClient(client: ConnectedClient) {
  let set = roomClients.get(client.sessionId);
  if (!set) {
    set = new Set();
    roomClients.set(client.sessionId, set);
  }
  set.add(client);
}

function removeClient(client: ConnectedClient) {
  const set = roomClients.get(client.sessionId);
  if (!set) return;
  set.delete(client);
  if (set.size === 0) roomClients.delete(client.sessionId);
}

export function markUsersAdmittedInSession(sessionId: string, userIds: string[]): void {
  const set = roomClients.get(sessionId);
  if (!set || userIds.length === 0) return;
  const targets = new Set(userIds);
  for (const c of set) {
    if (targets.has(c.userId)) {
      c.admissionStatus = 'admitted';
    }
  }
}

export function markUserRemovedInSession(sessionId: string, userId: string, status: 'removed' | 'banned'): void {
  const set = roomClients.get(sessionId);
  if (!set) return;
  for (const c of set) {
    if (c.userId === userId) {
      c.admissionStatus = status;
    }
  }
}

export function getOnlineUsersInSession(sessionId: string): Array<{
  userId: string;
  displayName: string;
  roleInRoom: string;
  admissionStatus: string;
  breakoutId: string;
}> {
  const set = roomClients.get(sessionId);
  if (!set) return [];
  const seen = new Map<string, { userId: string; displayName: string; roleInRoom: string; admissionStatus: string; breakoutId: string }>();
  for (const c of set) {
    seen.set(c.userId, {
      userId: c.userId,
      displayName: c.displayName,
      roleInRoom: c.roleInRoom,
      admissionStatus: c.admissionStatus,
      breakoutId: c.breakoutId,
    });
  }
  return Array.from(seen.values());
}

const WAITING_ROOM_ALLOWED_EVENTS = new Set([
  'user:updated',
  'control:updated',
  'presence:sync',
]);

export function broadcastToSession(
  sessionId: string,
  event: string,
  payload: any,
  opts?: {
    excludeUserId?: string;
    onlyUserId?: string;
    onlyBreakoutId?: string;
    hostsAndUserId?: string;
    hostsOnly?: boolean;
    includeWaiting?: boolean;
  }
) {
  const set = roomClients.get(sessionId);
  if (!set || set.size === 0) return;

  const message = JSON.stringify({
    event,
    payload,
    serverTs: new Date().toISOString(),
  });
  const sseChunk = `event: vc\ndata: ${message}\n\n`;

  for (const client of set) {
    const isHost = client.roleInRoom === 'host' || client.roleInRoom === 'co_teacher';
    if (opts?.excludeUserId && client.userId === opts.excludeUserId) continue;
    if (opts?.onlyUserId && client.userId !== opts.onlyUserId) continue;
    if (opts?.onlyBreakoutId !== undefined && client.breakoutId !== opts.onlyBreakoutId) continue;
    if (opts?.hostsOnly && !isHost) continue;
    if (opts?.hostsAndUserId && !isHost && client.userId !== opts.hostsAndUserId) continue;

    // Waiting-room isolation: non-admitted students cannot receive classroom video signaling, chat, or whiteboard ops
    if (
      !isHost &&
      client.admissionStatus !== 'admitted' &&
      !opts?.includeWaiting &&
      !(opts?.onlyUserId === client.userId && WAITING_ROOM_ALLOWED_EVENTS.has(event)) &&
      !WAITING_ROOM_ALLOWED_EVENTS.has(event)
    ) {
      continue;
    }

    if (client.ws && client.ws.readyState === WebSocket.OPEN) {
      try {
        client.ws.send(message);
      } catch {
        // ignore closed socket race
      }
    } else if (client.sseRes) {
      try {
        client.sseRes.write(sseChunk);
      } catch {
        // ignore broken SSE stream
      }
    }
  }
}

export function registerSseClient(opts: {
  res: Response;
  sessionId: string;
  schoolId: string;
  userId: string;
  displayName: string;
  roleInRoom: 'host' | 'co_teacher' | 'student' | 'observer';
  admissionStatus?: 'waiting' | 'admitted' | 'removed' | 'banned';
  breakoutId?: string;
}): () => void {
  const client: ConnectedClient = {
    sseRes: opts.res,
    sessionId: opts.sessionId,
    schoolId: opts.schoolId,
    userId: opts.userId,
    displayName: opts.displayName,
    roleInRoom: opts.roleInRoom,
    admissionStatus: opts.admissionStatus || (opts.roleInRoom === 'host' || opts.roleInRoom === 'co_teacher' ? 'admitted' : 'waiting'),
    breakoutId: opts.breakoutId || '',
    connectedAt: Date.now(),
  };
  addClient(client);

  broadcastToSession(opts.sessionId, 'presence:sync', {
    onlineUsers: getOnlineUsersInSession(opts.sessionId),
  });

  const keepAlive = setInterval(() => {
    try {
      opts.res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      clearInterval(keepAlive);
    }
  }, 20_000);

  return () => {
    clearInterval(keepAlive);
    removeClient(client);
    broadcastToSession(opts.sessionId, 'presence:sync', {
      onlineUsers: getOnlineUsersInSession(opts.sessionId),
    });
  };
}

async function authenticateWsUpgrade(req: IncomingMessage): Promise<{
  sessionId: string;
  schoolId: string;
  userId: string;
  displayName: string;
  roleInRoom: 'host' | 'co_teacher' | 'student' | 'observer';
  admissionStatus: 'waiting' | 'admitted';
  breakoutId: string;
} | null> {
  try {
    const rawUrl = req.url || '/';
    const parsed = new URL(rawUrl, 'http://localhost');
    const token = String(parsed.searchParams.get('token') || '').trim();
    const sessionId = String(parsed.searchParams.get('sessionId') || '').trim();
    if (!token || !sessionId) return null;

    const tokenHash = hashToken(token);
    const authSess = await dbQueryOne<any>(
      `SELECT * FROM sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?`,
      [tokenHash, new Date().toISOString()]
    );
    if (!authSess) return null;

    const userRow = await dbQueryOne<any>(`SELECT * FROM users WHERE id = ?`, [authSess.user_id]);
    if (!userRow || userRow.status !== 'active') return null;

    const isSuper = await isPlatformSuperAdminEmail(userRow.email).catch(() => false);
    const vcSession = await dbQueryOne<any>(`SELECT * FROM vc_sessions WHERE id = ?`, [sessionId]);
    if (!vcSession) return null;

    const roleInRoom = await getSessionAuthorizedRole(
      vcSession,
      userRow,
      userRow.school_id,
      isSuper
    );
    if (!roleInRoom) return null;

    const pRow = await dbQueryOne<any>(
      `SELECT admission_status, current_breakout_id FROM vc_participants WHERE session_id = ? AND user_id = ?`,
      [sessionId, userRow.id]
    ).catch(() => null);
    if (pRow && (pRow.admission_status === 'removed' || pRow.admission_status === 'banned')) {
      return null;
    }

    const isHost = roleInRoom === 'host' || roleInRoom === 'co_teacher';
    const admissionStatus: 'waiting' | 'admitted' =
      isHost || pRow?.admission_status === 'admitted' || !vcSession.waiting_room_enabled
        ? 'admitted'
        : 'waiting';

    return {
      sessionId,
      schoolId: vcSession.school_id,
      userId: userRow.id,
      displayName: userRow.display_name || userRow.email || 'Participant',
      roleInRoom,
      admissionStatus,
      breakoutId: String(pRow?.current_breakout_id || ''),
    };
  } catch {
    return null;
  }
}

async function handleSocketMessage(client: ConnectedClient, rawData: string) {
  let parsed: any = null;
  try {
    parsed = JSON.parse(rawData);
  } catch {
    return;
  }
  const event = String(parsed?.event || '');
  const payload = parsed?.payload || {};

  // Scoped peer-to-peer WebRTC signaling (strictly within the same room, admitted peers only!)
  if (event === 'webrtc:signal') {
    const isHost = client.roleInRoom === 'host' || client.roleInRoom === 'co_teacher';
    if (!isHost && client.admissionStatus !== 'admitted') return;
    const targetUserId = String(payload.targetUserId || '').trim();
    if (!targetUserId || !payload.signal) return;
    broadcastToSession(
      client.sessionId,
      'webrtc:signal',
      {
        fromUserId: client.userId,
        fromName: client.displayName,
        fromDisplayName: client.displayName,
        fromRole: client.roleInRoom,
        signal: payload.signal,
      },
      {
        onlyUserId: targetUserId,
      }
    );
    return;
  }

  // Admitted peer announces its WebRTC stack is ready (triggers reliable peer negotiation after admission or device init)
  if (event === 'webrtc:ready') {
    const isHost = client.roleInRoom === 'host' || client.roleInRoom === 'co_teacher';
    if (!isHost && client.admissionStatus !== 'admitted') return;
    broadcastToSession(
      client.sessionId,
      'webrtc:ready',
      {
        userId: client.userId,
        displayName: client.displayName,
        roleInRoom: client.roleInRoom,
        hasVideo: Boolean(payload.hasVideo),
        hasAudio: Boolean(payload.hasAudio),
      },
      { excludeUserId: client.userId }
    );
    return;
  }

  // Request fresh presence snapshot
  if (event === 'presence:request') {
    const msg = JSON.stringify({
      event: 'presence:sync',
      payload: { onlineUsers: getOnlineUsersInSession(client.sessionId) },
      serverTs: new Date().toISOString(),
    });
    if (client.ws && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(msg);
    }
    return;
  }

  // Lightweight live pointer/cursor OR live stroke preview on whiteboard (ephemeral, strictly respects board_mode)
  if (event === 'wb:cursor' || event === 'wb:stroke_preview') {
    const isHost = client.roleInRoom === 'host' || client.roleInRoom === 'co_teacher';
    if (!isHost && client.admissionStatus !== 'admitted') return;
    let allowed = isHost;
    if (!allowed) {
      const sessRow = await dbQueryOne<any>(
        `SELECT board_mode FROM vc_sessions WHERE id = ?`,
        [client.sessionId]
      ).catch(() => null);
      const boardMode = String(sessRow?.board_mode || 'teacher_only');
      if (boardMode === 'read_only') {
        allowed = false;
      } else if (boardMode === 'collaborative') {
        allowed = true;
      } else {
        const pRow = await dbQueryOne<any>(
          `SELECT can_draw FROM vc_participants WHERE session_id = ? AND user_id = ?`,
          [client.sessionId, client.userId]
        ).catch(() => null);
        allowed = Boolean(pRow?.can_draw);
      }
    }
    if (!allowed) return;
    if (event === 'wb:cursor') {
      broadcastToSession(
        client.sessionId,
        'wb:cursor',
        {
          userId: client.userId,
          displayName: client.displayName,
          x: Number(payload.x) || 0,
          y: Number(payload.y) || 0,
          pageId: String(payload.pageId || ''),
        },
        { excludeUserId: client.userId }
      );
    } else {
      // Ephemeral live stroke preview so students see the teacher's pen/shape move in real time!
      const rawObj = payload.object;
      if (rawObj && typeof rawObj === 'object' && rawObj.id && rawObj.type) {
        broadcastToSession(
          client.sessionId,
          'wb:stroke_preview',
          {
            userId: client.userId,
            displayName: client.displayName,
            pageId: String(payload.pageId || ''),
            object: {
              ...rawObj,
              points: Array.isArray(rawObj.points) ? rawObj.points.slice(-600) : undefined,
            },
            done: Boolean(payload.done),
          },
          { excludeUserId: client.userId }
        );
      } else if (payload.done) {
        broadcastToSession(
          client.sessionId,
          'wb:stroke_preview',
          {
            userId: client.userId,
            pageId: String(payload.pageId || ''),
            done: true,
          },
          { excludeUserId: client.userId }
        );
      }
    }
    return;
  }

  // Breakout room switching sync
  if (event === 'breakout:join') {
    const nextBreakout = String(payload.breakoutId || '');
    client.breakoutId = nextBreakout;
    await dbExecute(
      `UPDATE vc_participants SET current_breakout_id = ?, updated_at = ? WHERE session_id = ? AND user_id = ?`,
      [nextBreakout, new Date().toISOString(), client.sessionId, client.userId]
    ).catch(() => {});
    broadcastToSession(client.sessionId, 'presence:sync', {
      onlineUsers: getOnlineUsersInSession(client.sessionId),
    });
    return;
  }

  // Ping / connection quality update
  if (event === 'quality:update') {
    const quality = ['good', 'fair', 'poor', 'audio_only'].includes(String(payload.quality))
      ? String(payload.quality)
      : 'good';
    await dbExecute(
      `UPDATE vc_participants SET connection_quality = ?, updated_at = ? WHERE session_id = ? AND user_id = ?`,
      [quality, new Date().toISOString(), client.sessionId, client.userId]
    ).catch(() => {});
    broadcastToSession(client.sessionId, 'user:quality', {
      userId: client.userId,
      quality,
    });
  }
}

export function attachVcWebSocketServer(server: HttpServer): void {
  if (wssInstance) return;
  const wss = new WebSocketServer({ noServer: true });
  wssInstance = wss;

  server.on('upgrade', async (req, socket, head) => {
    const rawUrl = req.url || '';
    if (!rawUrl.startsWith('/api/vc-ws') && !rawUrl.startsWith('/api/v1/vc-ws')) {
      return;
    }
    const auth = await authenticateWsUpgrade(req);
    if (!auth) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const client: ConnectedClient = {
        ws,
        sessionId: auth.sessionId,
        schoolId: auth.schoolId,
        userId: auth.userId,
        displayName: auth.displayName,
        roleInRoom: auth.roleInRoom,
        admissionStatus: auth.admissionStatus,
        breakoutId: auth.breakoutId,
        connectedAt: Date.now(),
      };
      addClient(client);

      const nowIso = new Date().toISOString();
      if (auth.admissionStatus === 'admitted') {
        dbExecute(
          `UPDATE vc_participants
           SET is_online = 1, last_joined_at = COALESCE(last_joined_at, ?), updated_at = ?
           WHERE session_id = ? AND user_id = ?`,
          [nowIso, nowIso, auth.sessionId, auth.userId]
        ).catch(() => {});

        broadcastToSession(auth.sessionId, 'user:joined', {
          userId: auth.userId,
          displayName: auth.displayName,
          roleInRoom: auth.roleInRoom,
          admissionStatus: 'admitted',
          onlineUsers: getOnlineUsersInSession(auth.sessionId),
        });
      } else {
        // Student entered waiting room: alert host immediately with Admit button
        broadcastToSession(
          auth.sessionId,
          'waiting:joined',
          {
            userId: auth.userId,
            displayName: auth.displayName,
            roleInRoom: auth.roleInRoom,
            admissionStatus: 'waiting',
            onlineUsers: getOnlineUsersInSession(auth.sessionId),
          },
          { hostsOnly: true }
        );
      }

      // Notify existing peers immediately with full active list
      try {
        ws.send(
          JSON.stringify({
            event: 'presence:sync',
            payload: {
              onlineUsers: getOnlineUsersInSession(auth.sessionId),
              self: { userId: auth.userId, roleInRoom: auth.roleInRoom },
            },
            serverTs: nowIso,
          })
        );
      } catch {
        // ignore
      }

      ws.on('message', (data) => {
        handleSocketMessage(client, String(data || ''));
      });

      ws.on('close', async () => {
        removeClient(client);
        const stillOnline = getOnlineUsersInSession(auth.sessionId).some((u) => u.userId === auth.userId);
        const deltaSeconds = Math.max(0, Math.round((Date.now() - client.connectedAt) / 1000));
        const leaveIso = new Date().toISOString();

        if (!stillOnline) {
          try {
            const pRow = await dbQueryOne<any>(
              `SELECT total_duration_seconds, late_join FROM vc_participants WHERE session_id = ? AND user_id = ?`,
              [auth.sessionId, auth.userId]
            );
            const sessRow = await dbQueryOne<any>(
              `SELECT min_attendance_minutes FROM vc_sessions WHERE id = ?`,
              [auth.sessionId]
            );
            const total = (Number(pRow?.total_duration_seconds) || 0) + deltaSeconds;
            const status = computeAttendanceStatus({
              totalDurationSeconds: total,
              minAttendanceMinutes: Number(sessRow?.min_attendance_minutes) || 15,
              lateJoin: Boolean(pRow?.late_join),
            });
            await dbExecute(
              `UPDATE vc_participants
               SET is_online = 0, last_left_at = ?, total_duration_seconds = ?, attendance_status = ?, updated_at = ?
               WHERE session_id = ? AND user_id = ?`,
              [leaveIso, total, status, leaveIso, auth.sessionId, auth.userId]
            );
          } catch {
            // ignore disconnect update race
          }
          broadcastToSession(auth.sessionId, 'user:left', {
            userId: auth.userId,
            displayName: auth.displayName,
            onlineUsers: getOnlineUsersInSession(auth.sessionId),
          });
        }
      });
    });
  });
}
