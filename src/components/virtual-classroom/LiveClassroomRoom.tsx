import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Download,
  ExternalLink,
  FileText,
  Hand,
  HardDrive,
  Lock,
  LogOut,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  Pause,
  Play,
  Plus,
  Radio,
  Send,
  ShieldAlert,
  Smile,
  Trash2,
  Unlock,
  Upload,
  Users,
  Video,
  VolumeX,
  Wifi,
  BarChart3,
  Layers,
  PenTool,
  X,
  AlertTriangle,
  Clock,
  Coffee,
  Columns2,
  Eye,
  Grid2x2,
  Pin,
  RefreshCw,
  Timer,
  UserCheck,
  Accessibility,
  Volume2,
  HandMetal,
} from 'lucide-react';
import {
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client';
import { apiClient, getApiAuthToken, getApiBaseUrl } from '../../services/api/apiClient.ts';
import { InteractiveWhiteboard } from './InteractiveWhiteboard.tsx';
import { LocalDeviceRecorder } from './LocalDeviceRecorder.tsx';
import type { PreJoinSettings } from './PreJoinDeviceCheck.tsx';
import {
  VC_LABELS,
  getLevelTheme,
  type VcBandwidthMode,
  type VcLanguage,
  type VcParticipant,
  type VcSession,
  type VcWhiteboardObject,
  type VcWhiteboardPage,
} from './vcTypes.ts';

interface LiveClassroomRoomProps {
  sessionId: string;
  initialLang: VcLanguage;
  preJoin: PreJoinSettings;
  currentUserId: string;
  currentUserName: string;
  onExit: () => void;
}

interface MediaBundle {
  provider: string;
  livekitConfigured: boolean;
  token: string | null;
  serverUrl: string | null;
  expiresAt: string | null;
  iceServers: RTCIceServer[];
}

interface RemoteMediaStreamItem {
  id: string;
  name: string;
  stream: MediaStream;
  isScreen?: boolean;
  isSpeaking?: boolean;
}

type SideTab = 'people' | 'chat' | 'polls' | 'breakouts' | 'materials' | 'recordings';
type LayoutMode = 'full' | 'whiteboard_fullscreen' | 'presentation' | 'speaker' | 'grid' | 'split';

const EMOJIS = ['👍', '👏', '🎉', '❓', '❤️', '✋'];

const VideoTile: React.FC<{
  stream: MediaStream | null;
  name: string;
  muted?: boolean;
  mirrored?: boolean;
  isScreen?: boolean;
  isSpeaking?: boolean;
  badge?: string;
  compact?: boolean;
}> = ({ stream, name, muted, mirrored, isScreen, isSpeaking, badge, compact }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [hasLiveVideo, setHasLiveVideo] = useState(false);

  useEffect(() => {
    const checkVideo = () => {
      if (!stream) {
        setHasLiveVideo(false);
        return;
      }
      setHasLiveVideo(stream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'));
    };
    checkVideo();
    if (!stream) return;
    const tracks = stream.getTracks();
    tracks.forEach((tr) => {
      tr.addEventListener('ended', checkVideo);
      tr.addEventListener('mute', checkVideo);
      tr.addEventListener('unmute', checkVideo);
    });
    stream.addEventListener('addtrack', checkVideo);
    stream.addEventListener('removetrack', checkVideo);
    return () => {
      tracks.forEach((tr) => {
        tr.removeEventListener('ended', checkVideo);
        tr.removeEventListener('mute', checkVideo);
        tr.removeEventListener('unmute', checkVideo);
      });
      stream.removeEventListener('addtrack', checkVideo);
      stream.removeEventListener('removetrack', checkVideo);
    };
  }, [stream]);

  useEffect(() => {
    if (videoRef.current && stream && hasLiveVideo) {
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch(() => {});
    }
    if (audioRef.current && stream && !hasLiveVideo && !muted) {
      audioRef.current.srcObject = stream;
      audioRef.current.play().catch(() => {});
    }
  }, [stream, hasLiveVideo, muted]);

  return (
    <div
      className={`relative rounded-xl overflow-hidden bg-slate-900 border ${
        isSpeaking ? 'border-emerald-400 ring-2 ring-emerald-400/50' : 'border-slate-700'
      } ${isScreen ? 'w-full h-full min-h-[320px]' : compact ? 'aspect-video min-h-[110px]' : 'aspect-video min-h-[180px]'}`}
    >
      {hasLiveVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={muted}
          className={`w-full h-full ${isScreen ? 'object-contain bg-black' : 'object-cover'} ${mirrored ? 'scale-x-[-1]' : ''}`}
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center text-slate-300 bg-gradient-to-br from-slate-800 to-slate-900">
          <div className="w-14 h-14 rounded-full bg-slate-700 flex items-center justify-center text-xl font-bold text-white mb-2">
            {(name || 'U').trim().charAt(0).toUpperCase()}
          </div>
          <span className="text-xs font-medium text-slate-300 truncate max-w-[80%]">{name}</span>
          {stream && !muted && <audio ref={audioRef} autoPlay playsInline className="hidden" />}
        </div>
      )}
      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 pointer-events-none">
        <span className="px-2 py-0.5 rounded bg-slate-950/75 text-white text-[11px] font-semibold truncate max-w-[75%]">
          {name}
        </span>
        {badge && (
          <span className="px-1.5 py-0.5 rounded bg-blue-700/90 text-white text-[10px] font-bold uppercase shrink-0">
            {badge}
          </span>
        )}
      </div>
    </div>
  );
};

export const LiveClassroomRoom: React.FC<LiveClassroomRoomProps> = ({
  sessionId,
  initialLang,
  preJoin,
  currentUserId,
  currentUserName,
  onExit,
}) => {
  const [lang, setLang] = useState<VcLanguage>(initialLang);
  const t = VC_LABELS[lang];

  const [session, setSession] = useState<VcSession | null>(null);
  const [myRole, setMyRole] = useState<'host' | 'co_teacher' | 'student' | 'observer'>('student');
  const [admissionStatus, setAdmissionStatus] = useState<'waiting' | 'admitted' | 'removed' | 'banned' | 'ended'>('waiting');
  const [participants, setParticipants] = useState<VcParticipant[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [pages, setPages] = useState<VcWhiteboardPage[]>([]);
  const [activePageId, setActivePageId] = useState('');
  const [remoteCursor, setRemoteCursor] = useState<{ userId: string; displayName: string; x: number; y: number; pageId: string } | null>(null);
  const [remoteLiveStrokes, setRemoteLiveStrokes] = useState<Record<string, { displayName: string; pageId: string; object: VcWhiteboardObject }>>({});
  const [chat, setChat] = useState<any[]>([]);
  const [polls, setPolls] = useState<any[]>([]);
  const [breakouts, setBreakouts] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [recordings, setRecordings] = useState<any[]>([]);
  const [activeBreakoutId, setActiveBreakoutId] = useState<string>('');
  const [mediaBundle, setMediaBundle] = useState<MediaBundle | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [connectionMode, setConnectionMode] = useState<'connecting' | 'livekit' | 'direct_webrtc' | 'signaling_only'>('connecting');
  const [wsState, setWsState] = useState<'connecting' | 'ws' | 'sse' | 'reconnecting'>('connecting');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [micOn, setMicOn] = useState(preJoin.audioEnabled);
  const [camOn, setCamOn] = useState(preJoin.videoEnabled);
  const [screenOn, setScreenOn] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [bandwidthMode, setBandwidthMode] = useState<VcBandwidthMode>(preJoin.bandwidthMode);
  const [activeStage, setActiveStage] = useState<'video' | 'screen' | 'whiteboard' | 'materials'>('video');
  const [sideTab, setSideTab] = useState<SideTab>('people');
  const [sideOpen, setSideOpen] = useState(true);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<RemoteMediaStreamItem[]>([]);
  const [activeSpeakerId, setActiveSpeakerId] = useState<string>('');

  // Chat compose
  const [chatInput, setChatInput] = useState('');
  const [chatRecipient, setChatRecipient] = useState('');
  const [chatIsQuestion, setChatIsQuestion] = useState(false);

  // Poll compose
  const [showPollForm, setShowPollForm] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollType, setPollType] = useState<'mcq' | 'true_false' | 'short_answer'>('mcq');
  const [pollOptionsText, setPollOptionsText] = useState('A\nB\nC\nD');
  const [pollCorrect, setPollCorrect] = useState('');
  const [pollDuration, setPollDuration] = useState(60);
  const [pollDraftAnswers, setPollDraftAnswers] = useState<Record<string, string>>({});

  // Breakout compose
  const [breakoutCount, setBreakoutCount] = useState(2);
  const [breakoutDuration, setBreakoutDuration] = useState(15);
  const [broadcastText, setBroadcastText] = useState('');

  // Material compose
  const [showMatForm, setShowMatForm] = useState(false);
  const [matTitle, setMatTitle] = useState('');
  const [matType, setMatType] = useState<'notes' | 'pdf' | 'slides' | 'image' | 'video' | 'assignment'>('notes');
  const [matDesc, setMatDesc] = useState('');
  const [matUrl, setMatUrl] = useState('');
  const [matDueDate, setMatDueDate] = useState('');
  const [matMaxMarks, setMatMaxMarks] = useState('');
  const [matFile, setMatFile] = useState<{ name: string; type: string; base64: string } | null>(null);
  const [submissionDraft, setSubmissionDraft] = useState<Record<string, string>>({});
  const [viewingSubmissions, setViewingSubmissions] = useState<Record<string, any[]>>({});

  // Modals (no window.confirm)
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [confirmRecOpen, setConfirmRecOpen] = useState(false);
  const [localRecOpen, setLocalRecOpen] = useState(false);
  const [abuseModalOpen, setAbuseModalOpen] = useState(false);
  const [abuseReason, setAbuseReason] = useState('');
  const [isRecordingActive, setIsRecordingActive] = useState(false);

  // Layouts, timer, stopwatch, break banner, request unmute, accessibility
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('full');
  const [hideVideoStrip, setHideVideoStrip] = useState(false);
  const [timerModalOpen, setTimerModalOpen] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState(5);
  const [timerLabelInput, setTimerLabelInput] = useState('Class Exercise');
  const [timerIsBreak, setTimerIsBreak] = useState(false);
  const [timerRemainingSec, setTimerRemainingSec] = useState<number | null>(null);
  const [timerBannerLabel, setTimerBannerLabel] = useState('');
  const [stopwatchOn, setStopwatchOn] = useState(false);
  const [stopwatchSec, setStopwatchSec] = useState(0);
  const [unmutePromptFrom, setUnmutePromptFrom] = useState<string | null>(null);
  const [a11yOpen, setA11yOpen] = useState(false);
  const [fontScale, setFontScale] = useState<'normal' | 'large' | 'xlarge'>('normal');
  const [highContrast, setHighContrast] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const lkRoomRef = useRef<Room | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const sseRef = useRef<EventSource | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const ignoreOfferRef = useRef<Map<string, boolean>>(new Map());
  const strokeClearTimersRef = useRef<Map<string, number>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const localScreenRef = useRef<MediaStream | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const cursorTimeoutRef = useRef<number | null>(null);

  // Stable refs so WebSocket stays open continuously without teardown/reconnect loops!
  const connectionModeRef = useRef(connectionMode);
  const langRef = useRef(lang);
  const isHostRef = useRef(false);
  const admissionStatusRef = useRef(admissionStatus);
  const onlineUsersListRef = useRef<Array<{ userId: string; displayName: string; admissionStatus?: string }>>([]);

  const isHost = myRole === 'host' || myRole === 'co_teacher';
  const levelTheme = getLevelTheme(session?.educationLevelCode || 'secondary');

  connectionModeRef.current = connectionMode;
  langRef.current = lang;
  isHostRef.current = isHost;
  admissionStatusRef.current = admissionStatus;

  const meParticipant = useMemo(
    () => participants.find((p) => p.user_id === currentUserId),
    [participants, currentUserId]
  );

  const canDraw =
    isHost ||
    session?.boardMode === 'collaborative' ||
    (session?.boardMode !== 'read_only' &&
      (Boolean(meParticipant?.canDraw) || Boolean(session?.whiteboardEditors?.includes(currentUserId))));

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  }, []);

  const loadSnapshot = useCallback(async () => {
    try {
      const data = await apiClient.get(`/vc/sessions/${sessionId}`);
      setSession(data.session);
      setMyRole(data.myRoleInRoom || 'student');
      setParticipants(data.participants || []);
      setOnlineUserIds(
        new Set(
          (data.onlineUsers || []).map((u: any) => (typeof u === 'string' ? u : u?.userId)).filter(Boolean)
        )
      );
      setPages(data.whiteboardPages || []);
      setActivePageId((cur) => cur || data.session?.activeBoardPageId || data.whiteboardPages?.[0]?.id || '');
      if (data.session?.timerEndAt) {
        const diff = Math.max(0, Math.round((new Date(data.session.timerEndAt).getTime() - Date.now()) / 1000));
        setTimerRemainingSec(diff > 0 ? diff : null);
        setTimerBannerLabel(data.session.timerLabel || 'Lesson Timer');
      }
      setChat(data.chat || []);
      setPolls(data.polls || []);
      setBreakouts(data.breakoutRooms || []);
      setMaterials(data.materials || []);
      setRecordings(data.recordings || []);
      const isMeHost = data.myRoleInRoom === 'host' || data.myRoleInRoom === 'co_teacher';
      if (data.session?.activeStage) {
        setActiveStage((cur) => (!isMeHost ? data.session.activeStage : cur === 'video' ? data.session.activeStage : cur));
      }
      if (Array.isArray(data.onlineUsers)) {
        onlineUsersListRef.current = data.onlineUsers.filter((u: any) => typeof u === 'object' && u?.userId);
      }
      const me = (data.participants || []).find((p: VcParticipant) => p.user_id === currentUserId);
      if (me) {
        setAdmissionStatus(me.admission_status);
        setHandRaised(Boolean(me.handRaised));
      }
      setIsRecordingActive(Boolean((data.recordings || []).some((r: any) => r.status === 'recording' || r.status === 'starting')));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load classroom.');
    }
  }, [sessionId, currentUserId]);

  const sendWs = useCallback((payload: Record<string, any>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  // Join classroom + acquire media bundle on mount
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const joinRes = await apiClient.post(`/vc/sessions/${sessionId}/join`, {
          guardianConsentConfirmed: preJoin.guardianConsentConfirmed,
        });
        if (!mounted) return;
        setSession(joinRes.session);
        setMyRole(joinRes.myRoleInRoom);
        setAdmissionStatus(joinRes.admissionStatus);
        if (joinRes.media) {
          setMediaBundle(joinRes.media);
          if (Array.isArray(joinRes.media.iceServers) && joinRes.media.iceServers.length > 0) {
            iceServersRef.current = joinRes.media.iceServers;
          }
        }
        await loadSnapshot();
      } catch (err: any) {
        if (mounted) setErrorMsg(err?.message || 'Unable to join virtual classroom.');
      } finally {
        if (mounted) setLoading(false);
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, [sessionId, preJoin.guardianConsentConfirmed, loadSnapshot]);

  // Helper to attach/detach direct WebRTC remote stream
  const upsertRemoteStream = useCallback((item: RemoteMediaStreamItem) => {
    setRemoteStreams((prev) => {
      const idx = prev.findIndex((x) => x.id === item.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = item;
        return copy;
      }
      return [...prev, item];
    });
  }, []);

  const removeRemoteStream = useCallback((idPrefix: string) => {
    setRemoteStreams((prev) => prev.filter((x) => !x.id.startsWith(idPrefix)));
  }, []);

  const closeAllPeers = useCallback(() => {
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
    makingOfferRef.current.clear();
    ignoreOfferRef.current.clear();
  }, []);

  const attachLocalTracksToPeer = useCallback((pc: RTCPeerConnection) => {
    const existingTrackIds = new Set(
      pc.getSenders().map((s) => s.track?.id).filter(Boolean) as string[]
    );
    let hasAudioSender = pc.getSenders().some((s) => s.track?.kind === 'audio');
    let hasVideoSender = pc.getSenders().some((s) => s.track?.kind === 'video');

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        if (!existingTrackIds.has(track.id)) {
          pc.addTrack(track, localStreamRef.current!);
          if (track.kind === 'audio') hasAudioSender = true;
          if (track.kind === 'video') hasVideoSender = true;
        }
      });
    }
    if (localScreenRef.current) {
      localScreenRef.current.getTracks().forEach((track) => {
        if (!existingTrackIds.has(track.id)) {
          pc.addTrack(track, localScreenRef.current!);
          if (track.kind === 'video') hasVideoSender = true;
        }
      });
    }
    // Ensure students without a camera/mic can still RECEIVE the teacher's video & audio!
    const existingTransceivers = pc.getTransceivers();
    if (!hasAudioSender && !existingTransceivers.some((tr) => tr.receiver.track?.kind === 'audio')) {
      try {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      } catch {
        // ignore older browsers
      }
    }
    if (!hasVideoSender && !existingTransceivers.some((tr) => tr.receiver.track?.kind === 'video')) {
      try {
        pc.addTransceiver('video', { direction: 'recvonly' });
      } catch {
        // ignore older browsers
      }
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerUserId: string, peerName: string, shouldOffer: boolean) => {
      const existing = peersRef.current.get(peerUserId);
      if (existing) {
        if (shouldOffer && existing.signalingState === 'stable') {
          attachLocalTracksToPeer(existing);
        }
        return existing;
      }

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      peersRef.current.set(peerUserId, pc);
      makingOfferRef.current.set(peerUserId, false);
      ignoreOfferRef.current.set(peerUserId, false);

      const sendOffer = async () => {
        try {
          makingOfferRef.current.set(peerUserId, true);
          await pc.setLocalDescription();
          if (pc.localDescription) {
            sendWs({
              event: 'webrtc:signal',
              payload: {
                targetUserId: peerUserId,
                signal: { type: pc.localDescription.type, sdp: pc.localDescription.sdp },
              },
            });
          }
        } catch {
          // ignore race
        } finally {
          makingOfferRef.current.set(peerUserId, false);
        }
      };

      pc.onnegotiationneeded = () => {
        void sendOffer();
      };

      attachLocalTracksToPeer(pc);

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendWs({
            event: 'webrtc:signal',
            payload: {
              targetUserId: peerUserId,
              signal: { type: 'candidate', candidate: ev.candidate },
            },
          });
        }
      };

      pc.ontrack = (ev) => {
        const track = ev.track;
        const stream = ev.streams[0] || new MediaStream([track]);
        const isScreenTrack =
          track.label.toLowerCase().includes('screen') ||
          track.label.toLowerCase().includes('window') ||
          track.label.toLowerCase().includes('monitor');
        upsertRemoteStream({
          id: `${peerUserId}_${isScreenTrack ? 'screen' : 'cam'}`,
          name: peerName || 'Participant',
          stream,
          isScreen: isScreenTrack,
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'closed' || pc.connectionState === 'failed') {
          removeRemoteStream(peerUserId);
          peersRef.current.delete(peerUserId);
          makingOfferRef.current.delete(peerUserId);
          ignoreOfferRef.current.delete(peerUserId);
        }
      };

      if (shouldOffer && pc.signalingState === 'stable') {
        void sendOffer();
      }

      return pc;
    },
    [sendWs, upsertRemoteStream, removeRemoteStream, attachLocalTracksToPeer]
  );

  const announceReadyAndNegotiate = useCallback(() => {
    if (connectionModeRef.current === 'livekit' || admissionStatusRef.current !== 'admitted') return;
    const hasVideo = Boolean(localStreamRef.current?.getVideoTracks().length);
    const hasAudio = Boolean(localStreamRef.current?.getAudioTracks().length);
    sendWs({
      event: 'webrtc:ready',
      payload: { hasVideo, hasAudio },
    });
    // Also proactively negotiate with any admitted peers already connected
    for (const u of onlineUsersListRef.current) {
      if (!u.userId || u.userId === currentUserId) continue;
      if (u.admissionStatus && u.admissionStatus !== 'admitted') continue;
      if (currentUserId < u.userId) {
        createPeerConnection(u.userId, u.displayName || 'Participant', true);
      }
    }
  }, [currentUserId, sendWs, createPeerConnection]);

  // Keep handler callbacks in refs so the WebSocket stays connected without teardown churn
  const loadSnapshotRef = useRef(loadSnapshot);
  const showToastRef = useRef(showToast);
  const createPeerRef = useRef(createPeerConnection);
  const removeRemoteRef = useRef(removeRemoteStream);
  const closeAllPeersRef = useRef(closeAllPeers);
  const announceReadyRef = useRef(announceReadyAndNegotiate);
  const sendWsRef = useRef(sendWs);

  loadSnapshotRef.current = loadSnapshot;
  showToastRef.current = showToast;
  createPeerRef.current = createPeerConnection;
  removeRemoteRef.current = removeRemoteStream;
  closeAllPeersRef.current = closeAllPeers;
  announceReadyRef.current = announceReadyAndNegotiate;
  sendWsRef.current = sendWs;

  // Realtime WebSocket (+ SSE fallback) connection — depends ONLY on sessionId & currentUserId!
  useEffect(() => {
    const token = getApiAuthToken();
    if (!token) return;
    let closed = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const handleRealtimeEvent = (evtType: string, payload: any) => {
      if (!evtType) return;
      const curLang = langRef.current;
      const curMode = connectionModeRef.current;
      const curIsHost = isHostRef.current;
      const toastFn = showToastRef.current;
      const reloadFn = loadSnapshotRef.current;

      if (evtType === 'presence:sync') {
        const list = (payload?.onlineUsers || []).filter((u: any) => u && (typeof u === 'string' || u.userId));
        onlineUsersListRef.current = list.filter((u: any) => typeof u === 'object' && u.userId);
        const ids = list.map((u: any) => (typeof u === 'string' ? u : u?.userId)).filter(Boolean);
        setOnlineUserIds(new Set(ids));
      } else if (evtType === 'waiting:joined') {
        reloadFn();
        if (curIsHost && payload?.displayName) {
          toastFn(
            curLang === 'fr'
              ? `⏳ ${payload.displayName} attend dans la salle d'attente.`
              : `⏳ ${payload.displayName} is waiting in the Waiting Room.`
          );
          setSideTab('people');
          setSideOpen(true);
        }
      } else if (evtType === 'user:joined') {
        if (payload?.userId) {
          if (Array.isArray(payload.onlineUsers)) {
            onlineUsersListRef.current = payload.onlineUsers.filter((u: any) => typeof u === 'object' && u.userId);
          }
          setOnlineUserIds((s) => new Set([...Array.from(s), payload.userId]));
          reloadFn();
          if (
            curMode !== 'livekit' &&
            admissionStatusRef.current === 'admitted' &&
            payload.userId !== currentUserId &&
            (!payload.admissionStatus || payload.admissionStatus === 'admitted') &&
            currentUserId < payload.userId
          ) {
            createPeerRef.current(payload.userId, payload.displayName || 'Participant', true);
          }
        }
      } else if (evtType === 'webrtc:ready' && payload?.userId && payload.userId !== currentUserId) {
        if (curMode !== 'livekit' && admissionStatusRef.current === 'admitted') {
          const shouldOffer = currentUserId < payload.userId;
          createPeerRef.current(payload.userId, payload.displayName || 'Participant', shouldOffer);
        }
      } else if (evtType === 'user:left') {
        if (payload?.userId) {
          onlineUsersListRef.current = onlineUsersListRef.current.filter((u) => u.userId !== payload.userId);
          setOnlineUserIds((s) => {
            const next = new Set(s);
            next.delete(payload.userId);
            return next;
          });
          const pc = peersRef.current.get(payload.userId);
          if (pc) {
            pc.close();
            peersRef.current.delete(payload.userId);
            makingOfferRef.current.delete(payload.userId);
            ignoreOfferRef.current.delete(payload.userId);
          }
          removeRemoteRef.current(payload.userId);
        }
      } else if (evtType === 'user:updated') {
        if (Array.isArray(payload?.onlineUsers)) {
          onlineUsersListRef.current = payload.onlineUsers.filter((u: any) => typeof u === 'object' && u.userId);
        }
        reloadFn();
        if (payload?.userId === currentUserId && payload?.action === 'mute') {
          setMicOn(false);
          localStreamRef.current?.getAudioTracks().forEach((tr) => (tr.enabled = false));
          toastFn(curLang === 'fr' ? 'Le professeur a coupé votre micro.' : 'Your microphone was muted by the teacher.');
        } else if (payload?.userId === currentUserId && payload?.action === 'block_cam') {
          setCamOn(false);
          localStreamRef.current?.getVideoTracks().forEach((tr) => (tr.enabled = false));
          toastFn(curLang === 'fr' ? 'Le professeur a désactivé votre caméra.' : 'Your camera was disabled by the teacher.');
        } else if (payload?.userId === currentUserId && (payload?.action === 'remove' || payload?.action === 'ban')) {
          setAdmissionStatus(payload.action === 'ban' ? 'banned' : 'removed');
          toastFn(curLang === 'fr' ? 'Vous avez été retiré de la classe.' : 'You were removed from the classroom.');
        } else if (payload?.userId === currentUserId && payload?.admissionStatus === 'admitted') {
          setAdmissionStatus('admitted');
          admissionStatusRef.current = 'admitted';
          apiClient.post(`/vc/sessions/${sessionId}/token`, {}).then((tok) => setMediaBundle(tok)).catch(() => {});
          toastFn(curLang === 'fr' ? 'Vous êtes admis en classe.' : 'You have been admitted to the classroom.');
          window.setTimeout(() => announceReadyRef.current(), 600);
        } else if (
          payload?.userId !== currentUserId &&
          payload?.admissionStatus === 'admitted' &&
          curMode !== 'livekit' &&
          admissionStatusRef.current === 'admitted' &&
          currentUserId < payload.userId
        ) {
          // A waiting student was just admitted — initiate WebRTC connection right away!
          createPeerRef.current(payload.userId, payload.displayName || 'Student', true);
        }
      } else if (evtType === 'control:updated' && payload?.session) {
        setSession(payload.session);
        if (payload.session.status === 'ended' || payload.session.status === 'canceled') {
          if (lkRoomRef.current) lkRoomRef.current.disconnect().catch(() => {});
          closeAllPeersRef.current();
          localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
          localScreenRef.current?.getTracks().forEach((tr) => tr.stop());
          setAdmissionStatus('ended');
          return;
        }
        if (payload.session.activeStage) setActiveStage(payload.session.activeStage);
        if (payload.session.activeBoardPageId) setActivePageId(payload.session.activeBoardPageId);
      } else if (evtType === 'control:request_unmute') {
        setUnmutePromptFrom(payload?.fromName || 'Teacher');
      } else if (evtType === 'timer:updated') {
        if (payload?.timerEndAt) {
          const diff = Math.max(0, Math.round((new Date(payload.timerEndAt).getTime() - Date.now()) / 1000));
          setTimerRemainingSec(diff > 0 ? diff : null);
          setTimerBannerLabel(payload.timerLabel || 'Lesson Timer');
          setTimerIsBreak(Boolean(payload.isBreak));
          toastFn(
            payload.isBreak
              ? `☕ ${payload.timerLabel || 'Short Break'}`
              : `⏱ ${payload.timerLabel || 'Timer started'}`
          );
        } else {
          setTimerRemainingSec(null);
          setTimerBannerLabel('');
          setTimerIsBreak(false);
        }
      } else if (evtType === 'control:mute_all' && !curIsHost) {
        setMicOn(false);
        localStreamRef.current?.getAudioTracks().forEach((tr) => (tr.enabled = false));
        lkRoomRef.current?.localParticipant.setMicrophoneEnabled(false).catch(() => {});
        toastFn(curLang === 'fr' ? 'Tous les micros ont été coupés par le professeur.' : 'Teacher muted all microphones.');
      } else if (evtType === 'wb:stroke_preview' && payload?.userId && payload.userId !== currentUserId) {
        const uid = String(payload.userId);
        const existingTimer = strokeClearTimersRef.current.get(uid);
        if (existingTimer) window.clearTimeout(existingTimer);
        if (payload.done || !payload.object) {
          setRemoteLiveStrokes((prev) => {
            if (!prev[uid]) return prev;
            const copy = { ...prev };
            delete copy[uid];
            return copy;
          });
        } else {
          setRemoteLiveStrokes((prev) => ({
            ...prev,
            [uid]: {
              displayName: payload.displayName || 'Teacher',
              pageId: String(payload.pageId || ''),
              object: payload.object,
            },
          }));
          // Auto-clear stale preview after 4s in case pointerUp packet was lost
          const tId = window.setTimeout(() => {
            setRemoteLiveStrokes((prev) => {
              if (!prev[uid]) return prev;
              const copy = { ...prev };
              delete copy[uid];
              return copy;
            });
          }, 4000);
          strokeClearTimersRef.current.set(uid, tId);
        }
      } else if (evtType === 'wb:op' && payload?.pageId) {
        if (payload.byUserId) {
          setRemoteLiveStrokes((prev) => {
            if (!prev[payload.byUserId]) return prev;
            const copy = { ...prev };
            delete copy[payload.byUserId];
            return copy;
          });
        }
        setPages((prev) =>
          prev.map((pg) => {
            if (pg.id !== payload.pageId) return pg;
            if (payload.op === 'create' && payload.object) {
              if (pg.objects.some((o) => o.id === payload.object.id)) return pg;
              return { ...pg, objects: [...pg.objects, payload.object] };
            }
            if (payload.op === 'update' && payload.object?.id) {
              return {
                ...pg,
                objects: pg.objects.map((o) => (o.id === payload.object.id ? { ...o, ...payload.object } : o)),
              };
            }
            if (payload.op === 'delete' && payload.objectId) {
              return { ...pg, objects: pg.objects.filter((o) => o.id !== payload.objectId) };
            }
            if (payload.op === 'clear') {
              return { ...pg, objects: [] };
            }
            if (payload.op === 'replace' && Array.isArray(payload.objects)) {
              return { ...pg, objects: payload.objects };
            }
            if (payload.op === 'background' && payload.backgroundType) {
              return {
                ...pg,
                backgroundType: payload.backgroundType,
                backgroundColor: payload.backgroundColor ?? pg.backgroundColor,
                gridColor: payload.gridColor ?? pg.gridColor,
                backgroundImageUrl:
                  payload.backgroundImageUrl !== undefined ? payload.backgroundImageUrl : pg.backgroundImageUrl,
              };
            }
            return pg;
          })
        );
      } else if (evtType === 'wb:page_added' && payload?.page) {
        setPages((prev) => (prev.some((p) => p.id === payload.page.id) ? prev : [...prev, payload.page]));
        if (payload.activeBoardPageId) setActivePageId(payload.activeBoardPageId);
      } else if (evtType === 'wb:page_updated' && payload?.page) {
        setPages((prev) => prev.map((p) => (p.id === payload.page.id ? payload.page : p)));
      } else if (evtType === 'wb:pages_reordered' && Array.isArray(payload?.pages)) {
        setPages(payload.pages);
      } else if (evtType === 'wb:page_deleted' && payload?.pageId) {
        setPages((prev) => prev.filter((p) => p.id !== payload.pageId));
        if (payload.activeBoardPageId) setActivePageId(payload.activeBoardPageId);
      } else if (evtType === 'wb:restored' && Array.isArray(payload?.pages)) {
        setPages(payload.pages);
        if (payload.activeBoardPageId) setActivePageId(payload.activeBoardPageId);
        toastFn(curLang === 'fr' ? 'Tableau restauré par le professeur.' : `Teacher loaded saved board: ${payload.title || ''}`);
      } else if (evtType === 'wb:permission_bulk') {
        setParticipants((prev) =>
          prev.map((p) => (p.role_in_room === 'student' ? { ...p, canDraw: Boolean(payload.canDraw) } : p))
        );
        toastFn(
          payload.canDraw
            ? curLang === 'fr' ? 'Tableau ouvert à toute la classe.' : 'Collaborative whiteboard enabled for all students.'
            : curLang === 'fr' ? 'Tableau verrouillé (professeur seul).' : 'Whiteboard locked to teacher only.'
        );
      } else if (evtType === 'wb:permission' && payload?.userId) {
        setParticipants((prev) =>
          prev.map((p) => (p.user_id === payload.userId ? { ...p, canDraw: Boolean(payload.canDraw) } : p))
        );
        if (payload.userId === currentUserId) {
          toastFn(
            payload.canDraw
              ? curLang === 'fr' ? 'Vous pouvez maintenant écrire au tableau.' : 'Teacher allowed you to draw on the whiteboard.'
              : curLang === 'fr' ? 'Accès au tableau retiré.' : 'Whiteboard drawing permission revoked.'
          );
        }
      } else if (evtType === 'wb:cursor' && payload?.userId && payload.userId !== currentUserId) {
        setRemoteCursor(payload);
        if (cursorTimeoutRef.current) window.clearTimeout(cursorTimeoutRef.current);
        cursorTimeoutRef.current = window.setTimeout(() => setRemoteCursor(null), 2200);
      } else if (evtType === 'chat:message' && payload?.id) {
        setChat((prev) => (prev.some((m) => m.id === payload.id) ? prev : [...prev, payload]));
      } else if (evtType === 'chat:react' && payload?.msgId) {
        setChat((prev) => prev.map((m) => (m.id === payload.msgId ? { ...m, reactions: payload.reactions || {} } : m)));
      } else if (evtType === 'chat:delete' && payload?.msgId) {
        setChat((prev) => prev.filter((m) => m.id !== payload.msgId));
      } else if (evtType === 'hand:updated') {
        reloadFn();
      } else if (evtType === 'poll:opened' && payload?.poll) {
        setPolls((prev) => (prev.some((p) => p.id === payload.poll.id) ? prev : [payload.poll, ...prev]));
        setSideTab('polls');
        toastFn(curLang === 'fr' ? 'Nouveau sondage lancé !' : 'New live poll/quiz opened!');
      } else if (evtType === 'poll:response_count' && payload?.pollId) {
        setPolls((prev) =>
          prev.map((p) =>
            p.id === payload.pollId
              ? { ...p, totalResponses: payload.totalResponses, tally: payload.tally || p.tally }
              : p
          )
        );
      } else if (evtType === 'poll:closed' && payload?.pollId) {
        setPolls((prev) => prev.map((p) => (p.id === payload.pollId ? { ...p, status: 'closed' } : p)));
      } else if (evtType === 'breakout:sync' && Array.isArray(payload?.breakoutRooms)) {
        setBreakouts(payload.breakoutRooms);
        setSideTab('breakouts');
      } else if (evtType === 'breakout:broadcast' && payload?.message) {
        toastFn(`📢 ${payload.from || 'Teacher'}: ${payload.message}`);
      } else if (evtType === 'breakout:recall') {
        setBreakouts([]);
        setActiveBreakoutId('');
        toastFn(curLang === 'fr' ? 'Retour dans la salle principale.' : 'Teacher recalled everyone to the main room.');
      } else if (evtType === 'recording:status') {
        setIsRecordingActive(payload?.status === 'recording' || payload?.status === 'starting');
        reloadFn();
      } else if (evtType === 'material:added' && payload?.material) {
        setMaterials((prev) => (prev.some((m) => m.id === payload.material.id) ? prev : [payload.material, ...prev]));
        toastFn(curLang === 'fr' ? 'Nouveau support ajouté.' : 'New lesson material shared.');
      } else if (evtType === 'webrtc:signal' && payload?.fromUserId && payload?.signal) {
        const fromId = String(payload.fromUserId);
        const sig = payload.signal;
        const polite = currentUserId < fromId;
        const pc = createPeerRef.current(fromId, payload.fromName || payload.fromDisplayName || 'Participant', false);
        (async () => {
          try {
            if (sig.type === 'offer' && sig.sdp) {
              const offerCollision = Boolean(makingOfferRef.current.get(fromId)) || pc.signalingState !== 'stable';
              const ignoring = !polite && offerCollision;
              ignoreOfferRef.current.set(fromId, ignoring);
              if (ignoring) return;
              await pc.setRemoteDescription({ type: 'offer', sdp: sig.sdp });
              await pc.setLocalDescription();
              if (pc.localDescription) {
                sendWsRef.current({
                  event: 'webrtc:signal',
                  payload: {
                    targetUserId: fromId,
                    signal: { type: pc.localDescription.type, sdp: pc.localDescription.sdp },
                  },
                });
              }
            } else if (sig.type === 'answer' && sig.sdp) {
              if (pc.signalingState === 'have-local-offer') {
                await pc.setRemoteDescription({ type: 'answer', sdp: sig.sdp });
              }
            } else if (sig.type === 'candidate' && sig.candidate) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(sig.candidate));
              } catch {
                if (!ignoreOfferRef.current.get(fromId)) {
                  // ignore benign ICE race
                }
              }
            }
          } catch {
            // ignore transient signaling race
          }
        })();
      }
    };

    const startSseFallback = () => {
      if (closed || sseRef.current) return;
      setWsState('sse');
      const es = new EventSource(`${getApiBaseUrl()}/vc/sessions/${sessionId}/stream?token=${encodeURIComponent(token)}`);
      sseRef.current = es;
      const onVcMsg = (e: MessageEvent) => {
        try {
          const parsed = JSON.parse(e.data);
          handleRealtimeEvent(parsed.event || parsed.type, parsed.payload);
        } catch {
          // ignore
        }
      };
      es.addEventListener('vc', onVcMsg as any);
      es.onmessage = onVcMsg;
    };

    const connectWs = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/api/vc-ws?token=${encodeURIComponent(token)}&sessionId=${encodeURIComponent(sessionId)}`;
      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;
        ws.onopen = () => {
          if (closed) return;
          attempt = 0;
          setWsState('ws');
          if (sseRef.current) {
            sseRef.current.close();
            sseRef.current = null;
          }
          // Re-announce media readiness on every open/reconnect so peers always see each other
          if (admissionStatusRef.current === 'admitted' && connectionModeRef.current !== 'livekit') {
            window.setTimeout(() => announceReadyRef.current(), 400);
          }
        };
        ws.onmessage = (e) => {
          try {
            const msg = JSON.parse(e.data);
            handleRealtimeEvent(msg.event || msg.type, msg.payload);
          } catch {
            // ignore
          }
        };
        ws.onerror = () => {
          ws.close();
        };
        ws.onclose = () => {
          wsRef.current = null;
          if (!closed) {
            setWsState('reconnecting');
            startSseFallback();
            const delay = Math.min(8000, 1200 * Math.pow(1.5, attempt++));
            reconnectTimer = window.setTimeout(connectWs, delay);
          }
        };
      } catch {
        startSseFallback();
      }
    };

    connectWs();

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      strokeClearTimersRef.current.forEach((tId) => window.clearTimeout(tId));
      strokeClearTimersRef.current.clear();
      if (wsRef.current) wsRef.current.close();
      if (sseRef.current) sseRef.current.close();
      wsRef.current = null;
      sseRef.current = null;
    };
  }, [sessionId, currentUserId]);

  // Connect media engine (LiveKit SFU when configured, else direct WebRTC mesh fallback)
  useEffect(() => {
    if (admissionStatus !== 'admitted' || !mediaBundle) return;
    let active = true;

    const cleanupMedia = async () => {
      if (lkRoomRef.current) {
        await lkRoomRef.current.disconnect().catch(() => {});
        lkRoomRef.current = null;
      }
      closeAllPeers();
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((tr) => tr.stop());
        localStreamRef.current = null;
      }
      if (localScreenRef.current) {
        localScreenRef.current.getTracks().forEach((tr) => tr.stop());
        localScreenRef.current = null;
      }
      if (active) {
        setLocalStream(null);
        setLocalScreenStream(null);
        setRemoteStreams([]);
      }
    };

    const startLivekit = async () => {
      if (!mediaBundle.token || !mediaBundle.serverUrl) return false;
      try {
        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
          videoCaptureDefaults: {
            resolution: bandwidthMode === 'low' ? VideoPresets.h180.resolution : VideoPresets.h540.resolution,
          },
          audioCaptureDefaults: {
            noiseSuppression: preJoin.noiseSuppression,
            echoCancellation: true,
          },
        });
        lkRoomRef.current = room;

        const syncParticipantTracks = (p: RemoteParticipant) => {
          const camStream = new MediaStream();
          const scrStream = new MediaStream();
          p.trackPublications.forEach((pub) => {
            if (pub.track?.mediaStreamTrack) {
              if (pub.source === Track.Source.ScreenShare || pub.source === Track.Source.ScreenShareAudio) {
                scrStream.addTrack(pub.track.mediaStreamTrack);
              } else {
                camStream.addTrack(pub.track.mediaStreamTrack);
              }
            }
          });
          if (camStream.getTracks().length > 0) {
            upsertRemoteStream({ id: `${p.identity}_cam`, name: p.name || p.identity, stream: camStream });
          } else {
            removeRemoteStream(`${p.identity}_cam`);
          }
          if (scrStream.getTracks().length > 0) {
            upsertRemoteStream({ id: `${p.identity}_screen`, name: `${p.name || p.identity} (Screen)`, stream: scrStream, isScreen: true });
          } else {
            removeRemoteStream(`${p.identity}_screen`);
          }
        };

        room.on(RoomEvent.TrackSubscribed, (_t: RemoteTrack, _pub: RemoteTrackPublication, p: RemoteParticipant) => {
          syncParticipantTracks(p);
        });
        room.on(RoomEvent.TrackUnsubscribed, (_t: RemoteTrack, _pub: RemoteTrackPublication, p: RemoteParticipant) => {
          syncParticipantTracks(p);
        });
        room.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
          removeRemoteStream(p.identity);
        });
        room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          setActiveSpeakerId(speakers[0]?.identity || '');
        });

        await room.connect(mediaBundle.serverUrl, mediaBundle.token);
        if (!active) {
          await room.disconnect();
          return true;
        }
        setConnectionMode('livekit');

        if (preJoin.audioEnabled) {
          await room.localParticipant.setMicrophoneEnabled(true).catch(() => setMicOn(false));
        }
        if (preJoin.videoEnabled && bandwidthMode !== 'audio_only') {
          await room.localParticipant.setCameraEnabled(true).catch(() => setCamOn(false));
        }

        const local = new MediaStream();
        room.localParticipant.trackPublications.forEach((pub) => {
          if (pub.track?.mediaStreamTrack && pub.source !== Track.Source.ScreenShare) {
            local.addTrack(pub.track.mediaStreamTrack);
          }
        });
        localStreamRef.current = local;
        setLocalStream(local);
        return true;
      } catch {
        lkRoomRef.current = null;
        return false;
      }
    };

    const startDirectWebRtc = async () => {
      // Always enter direct_webrtc mode even if user has no webcam or denies permissions,
      // so students can STILL see and hear the teacher via receive-only PeerConnection!
      let stream: MediaStream | null = null;
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              deviceId: preJoin.audioDeviceId ? { exact: preJoin.audioDeviceId } : undefined,
              noiseSuppression: preJoin.noiseSuppression,
              echoCancellation: true,
            },
            video:
              preJoin.videoEnabled && bandwidthMode !== 'audio_only'
                ? {
                    deviceId: preJoin.videoDeviceId ? { exact: preJoin.videoDeviceId } : undefined,
                    width: { ideal: bandwidthMode === 'low' ? 426 : 640 },
                    height: { ideal: bandwidthMode === 'low' ? 240 : 360 },
                    frameRate: { max: bandwidthMode === 'low' ? 15 : 24 },
                  }
                : false,
          });
        } catch {
          // Audio-only fallback when camera is busy/missing/denied
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                noiseSuppression: preJoin.noiseSuppression,
                echoCancellation: true,
              },
              video: false,
            });
            setCamOn(false);
          } catch {
            // Receive-only viewer fallback (still receives teacher's live video/audio!)
            stream = new MediaStream();
            setMicOn(false);
            setCamOn(false);
          }
        }
      } else {
        stream = new MediaStream();
        setMicOn(false);
        setCamOn(false);
      }

      if (!active) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      stream.getAudioTracks().forEach((tr) => (tr.enabled = preJoin.audioEnabled));
      localStreamRef.current = stream;
      setLocalStream(stream);
      setConnectionMode('direct_webrtc');
      connectionModeRef.current = 'direct_webrtc';
      // Immediately announce readiness & connect to all already-admitted peers!
      window.setTimeout(() => announceReadyRef.current(), 250);
    };

    (async () => {
      const usedLk = await startLivekit();
      if (!usedLk && active) {
        await startDirectWebRtc();
      }
    })();

    return () => {
      active = false;
      cleanupMedia();
    };
  }, [admissionStatus, mediaBundle, activeBreakoutId]);

  // 30-second heartbeat for accurate duration & attendance tracking
  useEffect(() => {
    const iv = window.setInterval(() => {
      apiClient
        .post(`/vc/sessions/${sessionId}/heartbeat`, {
          quality: connectionMode === 'livekit' ? 'good' : connectionMode === 'direct_webrtc' ? 'fair' : 'low',
        })
        .catch(() => {});
    }, 30_000);
    return () => window.clearInterval(iv);
  }, [sessionId, connectionMode]);

  // Countdown timer tick (synced from server timerEndAt)
  useEffect(() => {
    if (timerRemainingSec === null) return;
    if (timerRemainingSec <= 0) {
      showToast(timerIsBreak ? '☕ Break time is over!' : `⏱ ${timerBannerLabel || 'Timer'} finished!`);
      setTimerRemainingSec(null);
      return;
    }
    const id = window.setTimeout(() => setTimerRemainingSec((s) => (s === null ? null : s - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [timerRemainingSec, timerIsBreak, timerBannerLabel, showToast]);

  // Local lesson stopwatch tick
  useEffect(() => {
    if (!stopwatchOn) return;
    const id = window.setInterval(() => setStopwatchSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [stopwatchOn]);

  const formatMmSs = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleLayoutChange = (next: LayoutMode) => {
    setLayoutMode(next);
    if (next === 'whiteboard_fullscreen') {
      setActiveStage('whiteboard');
      setSideOpen(false);
    } else if (next === 'split') {
      setActiveStage('whiteboard');
      setSideOpen(true);
    } else if (next === 'presentation') {
      setActiveStage('screen');
    } else if (next === 'grid' || next === 'speaker') {
      setActiveStage('video');
      setSideOpen(true);
    }
  };

  const handleStartSharedTimer = async (clear = false) => {
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/timer`, {
        clear,
        durationSeconds: clear ? 0 : Math.max(10, timerMinutes * 60),
        label: timerIsBreak ? timerLabelInput || 'Short Break' : timerLabelInput || 'Lesson Timer',
        isBreak: timerIsBreak,
      });
      setTimerModalOpen(false);
    } catch (err: any) {
      showToast(err?.message || 'Unable to update classroom timer.');
    }
  };

  const handleReconnect = async () => {
    showToast(lang === 'fr' ? 'Reconnexion en cours...' : 'Reconnecting classroom...');
    await loadSnapshot();
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
    }
  };

  const handleLowerAllHands = async () => {
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/lower-all-hands`, {});
      setParticipants((prev) => prev.map((p) => ({ ...p, handRaised: false })));
      showToast(lang === 'fr' ? 'Toutes les mains abaissées.' : 'All raised hands lowered.');
    } catch (err: any) {
      showToast(err?.message || 'Could not lower hands.');
    }
  };

  const handleRequestUnmute = async (userId: string) => {
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/participants/${userId}/request-unmute`, {});
      showToast(lang === 'fr' ? 'Demande envoyée à l\'élève.' : 'Sent polite unmute request to student.');
    } catch (err: any) {
      showToast(err?.message || 'Could not request unmute.');
    }
  };

  const handleBoardModeChange = async (mode: 'teacher_only' | 'collaborative' | 'read_only') => {
    await handleToggleSessionControl({ boardMode: mode });
    if (mode === 'collaborative') {
      await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/grant-all-draw`, {}).catch(() => {});
    } else if (mode === 'teacher_only') {
      await apiClient.post(`/vc/sessions/${sessionId}/whiteboard/revoke-all-draw`, {}).catch(() => {});
    }
  };

  const handleToggleMic = async () => {
    const next = !micOn;
    if (next && !isHost && (meParticipant?.isMutedByHost || !session?.studentMicAllowed)) {
      showToast(lang === 'fr' ? 'Le micro est actuellement bloqué par le professeur.' : 'Microphones are currently locked by the teacher.');
      return;
    }
    setMicOn(next);
    if (lkRoomRef.current) {
      await lkRoomRef.current.localParticipant.setMicrophoneEnabled(next).catch(() => {});
    }
    localStreamRef.current?.getAudioTracks().forEach((tr) => (tr.enabled = next));
  };

  const handleToggleCam = async () => {
    const next = !camOn;
    if (next && !isHost && (meParticipant?.isCamBlockedByHost || !session?.studentCamAllowed)) {
      showToast(lang === 'fr' ? 'La caméra est actuellement bloquée par le professeur.' : 'Cameras are currently locked by the teacher.');
      return;
    }
    setCamOn(next);
    if (lkRoomRef.current) {
      await lkRoomRef.current.localParticipant.setCameraEnabled(next).catch(() => {});
    } else if (localStreamRef.current && localStreamRef.current.getVideoTracks().length > 0) {
      localStreamRef.current.getVideoTracks().forEach((tr) => (tr.enabled = next));
    } else if (next && navigator.mediaDevices?.getUserMedia) {
      try {
        const vid = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: bandwidthMode === 'low' ? 426 : 640 }, height: { ideal: bandwidthMode === 'low' ? 240 : 360 } },
        });
        const vt = vid.getVideoTracks()[0];
        if (vt) {
          if (!localStreamRef.current) {
            localStreamRef.current = new MediaStream([vt]);
          } else {
            localStreamRef.current.addTrack(vt);
          }
          setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
          peersRef.current.forEach((pc) => pc.addTrack(vt, localStreamRef.current!));
        }
      } catch {
        setCamOn(false);
        showToast('Could not enable camera.');
      }
    }
  };

  const handleToggleScreenShare = async () => {
    if (!isHost && !meParticipant?.canShareScreen && !session?.studentScreenShareAllowed) {
      showToast(lang === 'fr' ? "Le partage d'écran est réservé au professeur." : 'Ask the teacher to allow screen sharing.');
      return;
    }
    if (screenOn) {
      setScreenOn(false);
      if (lkRoomRef.current) {
        await lkRoomRef.current.localParticipant.setScreenShareEnabled(false).catch(() => {});
      }
      localScreenRef.current?.getTracks().forEach((tr) => tr.stop());
      localScreenRef.current = null;
      setLocalScreenStream(null);
      return;
    }
    if (lkRoomRef.current) {
      try {
        await lkRoomRef.current.localParticipant.setScreenShareEnabled(true, { audio: true });
        setScreenOn(true);
        setActiveStage('screen');
        if (isHost) {
          apiClient.patch(`/vc/sessions/${sessionId}/controls`, { activeStage: 'screen' }).catch(() => {});
        }
      } catch {
        showToast('Screen share canceled or unavailable in this browser.');
      }
    } else if (navigator.mediaDevices?.getDisplayMedia) {
      try {
        const scr = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        localScreenRef.current = scr;
        setLocalScreenStream(scr);
        setScreenOn(true);
        setActiveStage('screen');
        scr.getVideoTracks()[0]?.addEventListener('ended', () => {
          setScreenOn(false);
          setLocalScreenStream(null);
          localScreenRef.current = null;
        });
        peersRef.current.forEach((pc) => {
          scr.getTracks().forEach((tr) => pc.addTrack(tr, scr));
        });
        if (isHost) {
          apiClient.patch(`/vc/sessions/${sessionId}/controls`, { activeStage: 'screen' }).catch(() => {});
        }
        showToast(
          lang === 'fr'
            ? "Partage d'écran démarré (l'audio d'onglet dépend du navigateur)."
            : 'Screen sharing started (tab audio sharing depends on browser support).'
        );
      } catch {
        showToast('Screen sharing was canceled.');
      }
    } else {
      showToast('Screen sharing is not supported on this mobile browser.');
    }
  };

  const handleSwitchStage = (stage: 'video' | 'screen' | 'whiteboard' | 'materials') => {
    setActiveStage(stage);
    if (isHost) {
      apiClient.patch(`/vc/sessions/${sessionId}/controls`, { activeStage: stage }).catch(() => {});
    }
  };

  const handleToggleHand = async () => {
    const next = !handRaised;
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/hand`, { raised: next });
      setHandRaised(next);
    } catch (err: any) {
      showToast(err?.message || 'Could not update raised hand.');
    }
  };

  const handleBandwidthChange = async (mode: VcBandwidthMode) => {
    setBandwidthMode(mode);
    if (mode === 'audio_only') {
      setCamOn(false);
      lkRoomRef.current?.localParticipant.setCameraEnabled(false).catch(() => {});
      localStreamRef.current?.getVideoTracks().forEach((tr) => (tr.enabled = false));
    }
    sendWs({ event: 'quality:update', payload: { quality: mode } });
  };

  const handleLeave = async () => {
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/leave`, {});
    } catch {
      // ignore
    }
    if (lkRoomRef.current) await lkRoomRef.current.disconnect().catch(() => {});
    closeAllPeers();
    localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    localScreenRef.current?.getTracks().forEach((tr) => tr.stop());
    onExit();
  };

  const handleHostAction = async (path: string, body: any = {}) => {
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/${path}`, body);
      loadSnapshot();
    } catch (err: any) {
      showToast(err?.message || 'Action failed.');
    }
  };

  const handleAdmitAll = async () => {
    try {
      const res = await apiClient.post(`/vc/sessions/${sessionId}/admit-all`, {});
      const count = Number(res?.admittedCount || 0);
      showToast(
        lang === 'fr'
          ? `${count} élève(s) admis en classe.`
          : `Admitted ${count} waiting student(s).`
      );
      loadSnapshot();
    } catch (err: any) {
      showToast(err?.message || 'Unable to admit waiting students.');
    }
  };

  const handleModerate = async (userId: string, action: string) => {
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/participants/${userId}/moderate`, { action });
      loadSnapshot();
    } catch (err: any) {
      showToast(err?.message || 'Moderation action failed.');
    }
  };

  const handleToggleSessionControl = async (patch: Record<string, any>) => {
    try {
      const res = await apiClient.patch(`/vc/sessions/${sessionId}/controls`, patch);
      if (res?.session) setSession(res.session);
    } catch (err: any) {
      showToast(err?.message || 'Unable to update room control.');
    }
  };

  const handleSendChat = async () => {
    const content = chatInput.trim();
    if (!content) return;
    setChatInput('');
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/chat`, {
        content,
        recipientUserId: chatRecipient || '',
        isQuestion: chatIsQuestion,
        breakoutId: activeBreakoutId,
      });
      setChatIsQuestion(false);
    } catch (err: any) {
      showToast(err?.message || 'Message could not be sent.');
    }
  };

  const handleReactChat = async (msgId: string, emoji: string) => {
    apiClient.post(`/vc/sessions/${sessionId}/chat/${msgId}/react`, { emoji }).catch(() => {});
  };

  const handleDeleteChat = async (msgId: string) => {
    apiClient.delete(`/vc/sessions/${sessionId}/chat/${msgId}`).catch(() => {});
  };

  const handleCreatePoll = async () => {
    if (!pollQuestion.trim()) return;
    const options =
      pollType === 'mcq'
        ? pollOptionsText
            .split('\n')
            .map((x) => x.trim())
            .filter(Boolean)
        : undefined;
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/polls`, {
        question: pollQuestion.trim(),
        pollType,
        options,
        correctOption: pollCorrect.trim(),
        durationSeconds: pollDuration,
      });
      setPollQuestion('');
      setPollCorrect('');
      setShowPollForm(false);
    } catch (err: any) {
      showToast(err?.message || 'Could not launch poll.');
    }
  };

  const handleVotePoll = async (pollId: string, answer: string) => {
    try {
      const res = await apiClient.post(`/vc/sessions/${sessionId}/polls/${pollId}/respond`, { answer });
      showToast(
        res.isCorrect === true
          ? 'Correct answer recorded!'
          : res.isCorrect === false
          ? 'Answer recorded.'
          : 'Response submitted!'
      );
      loadSnapshot();
    } catch (err: any) {
      showToast(err?.message || 'Unable to submit response.');
    }
  };

  const handleCreateBreakouts = async () => {
    try {
      const res = await apiClient.post(`/vc/sessions/${sessionId}/breakouts`, {
        count: breakoutCount,
        durationMinutes: breakoutDuration,
        autoAssign: true,
      });
      setBreakouts(res.breakoutRooms || []);
      showToast('Breakout rooms launched.');
    } catch (err: any) {
      showToast(err?.message || 'Unable to create breakout rooms.');
    }
  };

  const handleJoinBreakout = async (breakoutId: string) => {
    try {
      const tok = await apiClient.post(`/vc/sessions/${sessionId}/token`, { breakoutId: breakoutId || undefined });
      setActiveBreakoutId(breakoutId);
      setMediaBundle((prev: any) => ({ ...(prev || {}), ...tok, livekitConfigured: tok?.livekitConfigured ?? prev?.livekitConfigured }));
      sendWs({ event: 'breakout:join', payload: { breakoutId } });
      showToast(breakoutId ? 'Entered breakout group.' : 'Returned to main room.');
    } catch (err: any) {
      showToast(err?.message || 'Could not switch room.');
    }
  };

  const handleUploadMaterial = async () => {
    if (!matTitle.trim()) return;
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/materials`, {
        title: matTitle.trim(),
        materialType: matType,
        description: matDesc.trim(),
        externalUrl: matUrl.trim() || undefined,
        dueDate: matDueDate || undefined,
        maxMarks: matMaxMarks ? Number(matMaxMarks) : undefined,
        originalFileName: matFile?.name,
        mimeType: matFile?.type,
        base64Content: matFile?.base64,
      });
      setMatTitle('');
      setMatDesc('');
      setMatUrl('');
      setMatDueDate('');
      setMatMaxMarks('');
      setMatFile(null);
      setShowMatForm(false);
    } catch (err: any) {
      showToast(err?.message || 'Upload failed.');
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const base64 = raw.includes(',') ? raw.split(',')[1] : raw;
      setMatFile({ name: f.name, type: f.type || 'application/octet-stream', base64 });
    };
    reader.readAsDataURL(f);
  };

  const isSafeHttpUrl = (raw: string): boolean => /^https?:\/\//i.test(String(raw || '').trim());

  const handleOpenMaterialFile = async (mat: any) => {
    try {
      const res = await apiClient.get(`/vc/sessions/${sessionId}/materials/${mat.id}/access`);
      if (res?.url && isSafeHttpUrl(res.url)) {
        const a = document.createElement('a');
        a.href = res.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.click();
      } else {
        showToast('Download link is unavailable.');
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to open attached file.');
    }
  };

  const handleSubmitAssignment = async (matId: string) => {
    const text = (submissionDraft[matId] || '').trim();
    if (!text) return;
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/materials/${matId}/submissions`, { submissionText: text });
      setSubmissionDraft((d) => ({ ...d, [matId]: '' }));
      showToast('Homework submitted!');
    } catch (err: any) {
      showToast(err?.message || 'Submission failed.');
    }
  };

  const handleLoadSubmissions = async (matId: string) => {
    try {
      const res = await apiClient.get(`/vc/sessions/${sessionId}/materials/${matId}/submissions`);
      setViewingSubmissions((s) => ({ ...s, [matId]: res.submissions || [] }));
    } catch {
      showToast('Could not load submissions.');
    }
  };

  const handleStartRecording = async () => {
    setConfirmRecOpen(false);
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/recording/start`, { consentConfirmed: true });
      setIsRecordingActive(true);
      showToast('Cloud recording started.');
      loadSnapshot();
    } catch (err: any) {
      showToast(err?.message || 'Recording service not configured.');
      loadSnapshot();
    }
  };

  const handleStopRecording = async () => {
    try {
      await apiClient.post(`/vc/sessions/${sessionId}/recording/stop`, {});
      setIsRecordingActive(false);
      loadSnapshot();
    } catch (err: any) {
      showToast(err?.message || 'Unable to stop recording.');
    }
  };

  const handleOpenRecording = async (recId: string) => {
    try {
      const res = await apiClient.get(`/vc/recordings/${recId}/access`);
      if (res?.url) {
        const a = document.createElement('a');
        a.href = res.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.click();
      } else {
        showToast('Recording URL unavailable.');
      }
    } catch (err: any) {
      showToast(err?.message || 'Cannot open recording.');
    }
  };

  const handleFullscreen = () => {
    if (!rootRef.current) return;
    if (!document.fullscreenElement) {
      rootRef.current.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const raisedHandParticipants = useMemo(
    () =>
      participants
        .filter((p) => p.handRaised)
        .sort((a, b) => String(a.hand_raised_at || '').localeCompare(String(b.hand_raised_at || ''))),
    [participants]
  );

  const screenStreamItem = useMemo(
    () => remoteStreams.find((r) => r.isScreen) || null,
    [remoteStreams]
  );

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950 text-white flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-blue-400 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold">{lang === 'fr' ? 'Connexion à la classe virtuelle...' : 'Connecting to virtual classroom...'}</p>
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/95 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl max-w-md w-full p-6 text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-rose-600 mx-auto" />
          <h3 className="text-lg font-bold text-slate-900">Unable to enter classroom</h3>
          <p className="text-sm text-slate-600">{errorMsg}</p>
          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] px-6 rounded-xl bg-slate-900 text-white font-semibold cursor-pointer"
          >
            Return to Portal
          </button>
        </div>
      </div>
    );
  }

  if (admissionStatus === 'waiting') {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-amber-500/20 text-amber-300 flex items-center justify-center mx-auto">
            <Users className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold">{t.waitingRoom}</h2>
          <p className="text-sm text-slate-300">
            {lang === 'fr'
              ? `En attente de l'admission par ${session?.teacherName || 'le professeur'} pour « ${session?.title} ».`
              : `Waiting for ${session?.teacherName || 'the teacher'} to admit you to "${session?.title}".`}
          </p>
          <button
            type="button"
            onClick={handleLeave}
            className="min-h-[42px] px-5 rounded-xl bg-slate-800 border border-slate-600 text-sm font-semibold cursor-pointer hover:bg-slate-700"
          >
            {t.leaveClass}
          </button>
        </div>
      </div>
    );
  }

  if (admissionStatus === 'ended') {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 text-center space-y-4">
          <Check className="w-10 h-10 text-emerald-400 mx-auto" />
          <h2 className="text-xl font-bold">{t.classEndedTitle}</h2>
          <p className="text-sm text-slate-300">{t.classEndedDesc}</p>
          <button type="button" onClick={onExit} className="min-h-[42px] px-6 rounded-xl bg-white text-slate-900 font-bold cursor-pointer">
            {t.backToPortal}
          </button>
        </div>
      </div>
    );
  }

  if (admissionStatus === 'removed' || admissionStatus === 'banned') {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="bg-slate-900 border border-rose-700 rounded-2xl max-w-md w-full p-6 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
          <h2 className="text-xl font-bold">{t.removedTitle}</h2>
          <p className="text-sm text-slate-300">{t.removedDesc}</p>
          <button type="button" onClick={onExit} className="min-h-[42px] px-6 rounded-xl bg-white text-slate-900 font-bold cursor-pointer">
            {t.backToPortal}
          </button>
        </div>
      </div>
    );
  }

  const fontScaleCls = fontScale === 'xlarge' ? 'text-[17px]' : fontScale === 'large' ? 'text-[15px]' : '';

  return (
    <div
      ref={rootRef}
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden ${
        highContrast ? 'bg-black text-white contrast-125' : 'bg-slate-950 text-white'
      } ${reducedMotion ? 'motion-reduce' : ''} ${fontScaleCls}`}
    >
      {/* Top Bar */}
      <header className="h-14 px-2.5 sm:px-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`hidden sm:inline-flex text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 ${levelTheme.badge}`}>
            {lang === 'fr' ? levelTheme.labelFr : levelTheme.labelEn}
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold truncate flex items-center gap-2">
              <span className="truncate">{session?.title}</span>
              {session?.status === 'paused' && (
                <span className="text-[10px] bg-amber-500 text-slate-950 px-1.5 py-0.5 rounded font-bold uppercase">
                  {t.paused}
                </span>
              )}
              {isRecordingActive && (
                <span className="inline-flex items-center gap-1 text-[10px] bg-rose-600 text-white px-2 py-0.5 rounded font-bold">
                  <Radio className="w-3 h-3 animate-pulse" /> REC
                </span>
              )}
              {activeBreakoutId && (
                <span className="text-[10px] bg-purple-600 text-white px-2 py-0.5 rounded font-bold">
                  Breakout Group
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {session?.subjectName ? `${session.subjectName} · ` : ''}
              {session?.classLevelName || ''} {session?.classSectionName || ''} · Code: {session?.joinCode}
            </div>
          </div>
        </div>

        {/* Stage Switcher */}
        <div className="hidden md:flex items-center gap-1 bg-slate-800 p-1 rounded-xl border border-slate-700">
          {([
            ['video', Video, t.videoView],
            ['screen', Monitor, t.screenShare],
            ['whiteboard', PenTool, t.whiteboard],
            ['materials', FileText, t.materials],
          ] as const).map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => handleSwitchStage(id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                activeStage === id ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Right Controls: Layout, Timer, Stopwatch, Reconnect, A11y, Connection */}
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            value={layoutMode}
            onChange={(e) => handleLayoutChange(e.target.value as LayoutMode)}
            className="hidden xl:block bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-semibold text-white cursor-pointer"
            title="Classroom Layout Mode"
          >
            <option value="full">Full Classroom</option>
            <option value="whiteboard_fullscreen">Max Whiteboard</option>
            <option value="presentation">Presentation</option>
            <option value="speaker">Speaker Focus</option>
            <option value="grid">Video Grid</option>
            <option value="split">Split View</option>
          </select>

          <button
            type="button"
            onClick={() => setStopwatchOn((v) => !v)}
            className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-mono cursor-pointer ${
              stopwatchOn ? 'bg-blue-900/60 border-blue-500 text-blue-200' : 'bg-slate-800 border-slate-700 text-slate-300'
            }`}
            title="Lesson Stopwatch (Click to start/pause)"
          >
            <Clock className="w-3 h-3" />
            {formatMmSs(stopwatchSec)}
          </button>

          {isHost && (
            <button
              type="button"
              onClick={() => setTimerModalOpen(true)}
              className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 cursor-pointer"
              title="Shared Countdown Timer / Break Banner"
            >
              <Timer className="w-3.5 h-3.5 text-amber-300" />
            </button>
          )}

          <button
            type="button"
            onClick={handleReconnect}
            className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 cursor-pointer"
            title={t.refreshSync}
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-300 ${wsState === 'reconnecting' ? 'animate-spin text-amber-300' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setA11yOpen(true)}
            className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 cursor-pointer"
            title="Accessibility Settings (Font Size, High Contrast)"
          >
            <Accessibility className="w-3.5 h-3.5 text-sky-300" />
          </button>

          <span
            title={
              wsState === 'reconnecting'
                ? t.reconnecting
                : connectionMode === 'livekit'
                ? t.livekitHdMode
                : connectionMode === 'direct_webrtc'
                ? t.directVideoMode
                : t.boardChatMode
            }
            className={`hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-lg border ${
              wsState === 'reconnecting'
                ? 'border-amber-500 text-amber-200 bg-amber-950/60'
                : connectionMode === 'livekit'
                ? 'border-emerald-600 text-emerald-300 bg-emerald-950/50'
                : connectionMode === 'direct_webrtc'
                ? 'border-emerald-500/70 text-emerald-200 bg-emerald-950/40'
                : 'border-slate-600 text-slate-300 bg-slate-800'
            }`}
          >
            <Wifi className="w-3 h-3" />
            {wsState === 'reconnecting'
              ? t.reconnecting
              : connectionMode === 'livekit'
              ? t.livekitHdMode
              : connectionMode === 'direct_webrtc'
              ? t.directVideoMode
              : t.boardChatMode}
            {wsState === 'sse' ? ' (SSE)' : ''}
          </span>
          <button
            type="button"
            onClick={() => setLang((l) => (l === 'en' ? 'fr' : 'en'))}
            className="px-2 py-1 rounded border border-slate-700 text-[11px] font-bold hover:bg-slate-800 cursor-pointer"
          >
            {lang.toUpperCase()}
          </button>
          <button type="button" onClick={handleFullscreen} className="p-1.5 rounded hover:bg-slate-800 cursor-pointer" title="Fullscreen">
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setSideOpen((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold cursor-pointer"
          >
            {sideOpen ? t.hidePanel : t.showPanel}
          </button>
        </div>
      </header>

      {/* Unmissable Waiting Room Alert Banner for Hosts */}
      {isHost && participants.some((p) => p.admission_status === 'waiting') && (
        <div className="bg-amber-500 text-slate-950 px-4 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-2 shrink-0 shadow">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 shrink-0" />
            <span>
              {participants.filter((p) => p.admission_status === 'waiting').length} {t.waitingNoticeHost}:{' '}
              {participants
                .filter((p) => p.admission_status === 'waiting')
                .slice(0, 3)
                .map((p) => p.display_name)
                .join(', ')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSideTab('people');
                setSideOpen(true);
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-950/15 hover:bg-slate-950/25 cursor-pointer"
            >
              {t.waitingRoom}
            </button>
            <button
              type="button"
              onClick={handleAdmitAll}
              className="px-3 py-1 rounded-lg bg-slate-950 text-white hover:bg-slate-800 cursor-pointer"
            >
              {t.admitAll}
            </button>
          </div>
        </div>
      )}

      {/* Synced Shared Timer / Break Banner */}
      {timerRemainingSec !== null && (
        <div
          className={`px-4 py-1.5 text-xs font-bold flex items-center justify-center gap-3 shrink-0 ${
            timerIsBreak ? 'bg-amber-500 text-slate-950' : 'bg-indigo-700 text-white'
          }`}
        >
          {timerIsBreak ? <Coffee className="w-4 h-4" /> : <Timer className="w-4 h-4" />}
          <span>{timerBannerLabel || 'Lesson Timer'}</span>
          <span className="font-mono text-sm px-2 py-0.5 rounded bg-black/20">{formatMmSs(timerRemainingSec)}</span>
          {isHost && (
            <button
              type="button"
              onClick={() => handleStartSharedTimer(true)}
              className="text-[10px] underline ml-2 cursor-pointer"
            >
              Stop
            </button>
          )}
        </div>
      )}

      {/* Privacy-respecting Teacher Request Unmute Banner */}
      {unmutePromptFrom && (
        <div className="bg-emerald-700 text-white px-4 py-2 text-xs font-bold flex items-center justify-center gap-3 shrink-0">
          <Volume2 className="w-4 h-4" />
          <span>{unmutePromptFrom} is inviting you to unmute your microphone.</span>
          <button
            type="button"
            onClick={() => {
              setUnmutePromptFrom(null);
              if (!micOn) handleToggleMic();
            }}
            className="px-3 py-1 rounded bg-white text-emerald-800 font-bold cursor-pointer"
          >
            Unmute My Mic
          </button>
          <button
            type="button"
            onClick={() => setUnmutePromptFrom(null)}
            className="text-emerald-100 underline cursor-pointer"
          >
            Keep Muted
          </button>
        </div>
      )}

      {/* Honest direct WebRTC notice if LiveKit SFU not configured */}
      {connectionMode === 'direct_webrtc' && (
        <div className="bg-amber-950/80 border-b border-amber-700/60 px-4 py-1 text-[11px] text-amber-200 text-center shrink-0">
          {lang === 'fr'
            ? "Mode WebRTC direct actif (petites classes). Pour les grandes classes et l'enregistrement cloud, configurez LiveKit SFU dans Super Admin."
            : 'Direct WebRTC mode active (best for small classes). Add LiveKit SFU credentials in Super Admin for large classes & cloud recording.'}
        </div>
      )}

      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] bg-blue-700 text-white px-4 py-2 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer">✕</button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Stage */}
        <main className="flex-1 flex flex-col min-w-0 bg-slate-950 p-2 sm:p-3 overflow-y-auto">
          {/* Mobile stage tabs */}
          <div className="flex md:hidden items-center gap-1 mb-2 overflow-x-auto pb-1">
            {([
              ['video', t.videoView],
              ['screen', t.screenShare],
              ['whiteboard', t.whiteboard],
              ['materials', t.materials],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => handleSwitchStage(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                  activeStage === id ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeStage === 'whiteboard' ? (
            <div className="flex-1 min-h-[480px] text-slate-900">
              <InteractiveWhiteboard
                sessionId={sessionId}
                pages={pages}
                activePageId={activePageId}
                canDraw={canDraw}
                isHost={isHost}
                boardMode={session?.boardMode || 'teacher_only'}
                lang={lang}
                userId={currentUserId}
                onPagesChange={setPages}
                onActivePageChange={(pid) => {
                  setActivePageId(pid);
                  if (isHost) handleToggleSessionControl({ activeBoardPageId: pid });
                }}
                onBoardModeChange={handleBoardModeChange}
                remoteCursor={remoteCursor}
                remoteLiveStrokes={remoteLiveStrokes}
                onSendCursor={(x, y, pageId) => sendWs({ event: 'wb:cursor', payload: { x, y, pageId } })}
                onSendStrokePreview={(pageId, object, done) =>
                  sendWs({ event: 'wb:stroke_preview', payload: { pageId, object, done: Boolean(done) } })
                }
              />
            </div>
          ) : activeStage === 'screen' ? (
            <div className="flex-1 flex flex-col gap-2 min-h-0">
              <div className="flex-1 bg-black rounded-xl overflow-hidden flex items-center justify-center relative">
                <button
                  type="button"
                  onClick={() => setHideVideoStrip((v) => !v)}
                  className="absolute top-2 right-2 z-10 px-2.5 py-1 rounded bg-slate-900/80 border border-slate-700 text-[10px] font-semibold cursor-pointer"
                >
                  {hideVideoStrip ? t.showCameras : t.hideCameras}
                </button>
                {localScreenStream ? (
                  <VideoTile stream={localScreenStream} name="Your Screen" muted isScreen badge="Sharing" />
                ) : screenStreamItem ? (
                  <VideoTile stream={screenStreamItem.stream} name={screenStreamItem.name} isScreen badge="Screen" />
                ) : (
                  <div className="text-center text-slate-400 space-y-2 p-6">
                    <Monitor className="w-12 h-12 mx-auto text-slate-600" />
                    <p className="text-sm font-semibold">{t.noScreenShared}</p>
                    <p className="text-xs text-slate-500">{t.screenShareHint}</p>
                  </div>
                )}
              </div>
              {!hideVideoStrip && (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 shrink-0">
                  <VideoTile stream={localStream} name={`${currentUserName} (You)`} muted mirrored compact badge={isHost ? 'Host' : undefined} />
                  {remoteStreams
                    .filter((r) => !r.isScreen)
                    .slice(0, 5)
                    .map((r) => (
                      <VideoTile key={r.id} stream={r.stream} name={r.name} compact isSpeaking={r.id.startsWith(activeSpeakerId || '___')} />
                    ))}
                </div>
              )}
            </div>
          ) : activeStage === 'materials' ? (
            <div className="flex-1 bg-white text-slate-900 rounded-xl p-4 overflow-y-auto space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">{t.materials} & Assignments</h3>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMatForm(true);
                      setSideTab('materials');
                      setSideOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Material
                  </button>
                )}
              </div>
              {materials.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">No materials shared in this lesson yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {materials.map((m) => (
                    <div key={m.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-100 text-blue-800">{m.material_type}</span>
                        {m.due_date && <span className="text-[11px] text-amber-700 font-semibold">Due: {String(m.due_date).slice(0, 10)}</span>}
                      </div>
                      <h4 className="font-bold text-sm text-slate-900">{m.title}</h4>
                      {m.description && <p className="text-xs text-slate-600">{m.description}</p>}
                      {m.external_url && isSafeHttpUrl(m.external_url) && (
                        <a href={m.external_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">
                          <ExternalLink className="w-3.5 h-3.5" /> Open Link
                        </a>
                      )}
                      {m.file_id && (
                        <button
                          type="button"
                          onClick={() => handleOpenMaterialFile(m)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" /> Download {m.file_name || 'File'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className={`flex-1 ${layoutMode === 'speaker' ? 'flex flex-col gap-3' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 content-start'}`}>
              <div className={layoutMode === 'speaker' && (!session?.pinnedUserId || session.pinnedUserId === currentUserId) ? 'flex-1 min-h-[280px]' : ''}>
                <VideoTile
                  stream={localStream}
                  name={`${currentUserName} (You)`}
                  muted
                  mirrored
                  isSpeaking={activeSpeakerId === currentUserId}
                  badge={session?.pinnedUserId === currentUserId ? 'Spotlight' : isHost ? 'Host' : handRaised ? 'Hand' : undefined}
                />
              </div>
              {remoteStreams
                .filter((r) => !r.isScreen)
                .map((r) => {
                  const isPinned = Boolean(session?.pinnedUserId && r.id.startsWith(session.pinnedUserId));
                  return (
                    <div key={r.id} className={layoutMode === 'speaker' && isPinned ? 'order-first min-h-[280px]' : ''}>
                      <VideoTile
                        stream={r.stream}
                        name={r.name}
                        badge={isPinned ? 'Spotlight' : undefined}
                        isSpeaking={Boolean(activeSpeakerId && r.id.startsWith(activeSpeakerId))}
                      />
                    </div>
                  );
                })}
              {remoteStreams.filter((r) => !r.isScreen).length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/50 flex flex-col items-center justify-center p-6 text-center min-h-[180px] text-slate-400">
                  <Users className="w-8 h-8 mb-2 text-slate-600" />
                  <p className="text-xs font-semibold">
                    {onlineUserIds.size > 1
                      ? `${onlineUserIds.size} ${t.connected.toLowerCase()} (${t.boardChatMode}).`
                      : t.waitingForOthers}
                  </p>
                </div>
              )}
            </div>
          )}
        </main>

        {/* Right Side Panel */}
        {sideOpen && (
          <aside className="w-full sm:w-80 lg:w-96 bg-slate-900 border-l border-slate-800 flex flex-col shrink-0 absolute sm:relative inset-y-14 sm:inset-auto right-0 z-30">
            <div className="flex border-b border-slate-800 overflow-x-auto">
              {([
                [
                  'people',
                  Users,
                  t.people,
                  (isHost ? participants.filter((p) => p.admission_status === 'waiting').length : 0) +
                    raisedHandParticipants.length || undefined,
                ],
                ['chat', MessageSquare, t.chat, undefined],
                ['polls', BarChart3, t.polls, undefined],
                ['breakouts', Layers, t.breakouts, undefined],
                ['materials', FileText, t.materials, undefined],
                ['recordings', Radio, t.recordings, undefined],
              ] as const).map(([id, Icon, label, badge]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSideTab(id)}
                  className={`flex-1 min-w-[54px] py-2.5 px-1.5 flex flex-col items-center gap-0.5 text-[10px] font-semibold border-b-2 cursor-pointer ${
                    sideTab === id ? 'border-blue-500 text-white bg-slate-800/60' : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="relative">
                    <Icon className="w-4 h-4" />
                    {badge ? (
                      <span className="absolute -top-1.5 -right-2 bg-amber-500 text-slate-950 rounded-full w-4 h-4 text-[9px] font-bold flex items-center justify-center">
                        {badge}
                      </span>
                    ) : null}
                  </div>
                  <span className="truncate max-w-full">{label}</span>
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
              {/* PEOPLE */}
              {sideTab === 'people' && (
                <>
                  {isHost && (
                    <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-2.5 space-y-2">
                      <div className="font-bold text-slate-200">{t.hostPermissions}</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleSessionControl({ chatEnabled: !session?.chatEnabled })}
                          className={`px-2 py-1.5 rounded border text-[11px] font-semibold cursor-pointer ${
                            session?.chatEnabled ? 'bg-emerald-900/50 border-emerald-700 text-emerald-200' : 'bg-slate-900 border-slate-700 text-slate-400'
                          }`}
                        >
                          Chat: {session?.chatEnabled ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleSessionControl({ studentMicAllowed: !session?.studentMicAllowed })}
                          className={`px-2 py-1.5 rounded border text-[11px] font-semibold cursor-pointer ${
                            session?.studentMicAllowed ? 'bg-emerald-900/50 border-emerald-700 text-emerald-200' : 'bg-slate-900 border-slate-700 text-slate-400'
                          }`}
                        >
                          Student Mic: {session?.studentMicAllowed ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleSessionControl({ studentCamAllowed: !session?.studentCamAllowed })}
                          className={`px-2 py-1.5 rounded border text-[11px] font-semibold cursor-pointer ${
                            session?.studentCamAllowed ? 'bg-emerald-900/50 border-emerald-700 text-emerald-200' : 'bg-slate-900 border-slate-700 text-slate-400'
                          }`}
                        >
                          Student Cam: {session?.studentCamAllowed ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleSessionControl({ isLocked: !session?.isLocked })}
                          className={`px-2 py-1.5 rounded border text-[11px] font-semibold cursor-pointer ${
                            session?.isLocked ? 'bg-rose-900/60 border-rose-700 text-rose-200' : 'bg-slate-900 border-slate-700 text-slate-300'
                          }`}
                        >
                          {session?.isLocked ? t.unlockRoom : t.lockRoom}
                        </button>
                      </div>
                      <div className="pt-1.5 border-t border-slate-700 space-y-1.5">
                        <div className="text-[10px] uppercase tracking-wide text-slate-400 font-bold">Whiteboard Mode</div>
                        <div className="grid grid-cols-3 gap-1">
                          {([
                            ['teacher_only', 'Prof'],
                            ['collaborative', 'Collab'],
                            ['read_only', 'View'],
                          ] as const).map(([m, lbl]) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => handleBoardModeChange(m)}
                              className={`px-1.5 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                                (session?.boardMode || 'teacher_only') === m
                                  ? 'bg-blue-600 border-blue-400 text-white'
                                  : 'bg-slate-900 border-slate-700 text-slate-300'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {raisedHandParticipants.length > 0 && (
                    <div className="bg-amber-950/50 border border-amber-700/70 rounded-xl p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-amber-300 flex items-center gap-1.5">
                          <Hand className="w-3.5 h-3.5" /> {t.handQueue} ({raisedHandParticipants.length})
                        </div>
                        {isHost && (
                          <button
                            type="button"
                            onClick={handleLowerAllHands}
                            className="px-2 py-0.5 rounded bg-slate-800 border border-amber-600 text-amber-200 text-[10px] font-bold cursor-pointer"
                          >
                            {t.lowerAllHands}
                          </button>
                        )}
                      </div>
                      {raisedHandParticipants.map((p, idx) => (
                        <div key={p.user_id} className="flex items-center justify-between gap-2 bg-slate-900/70 px-2 py-1 rounded">
                          <span>#{idx + 1} {p.display_name}</span>
                          {isHost && (
                            <button
                              type="button"
                              onClick={() => handleModerate(p.user_id, 'unmute')}
                              className="px-2 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                            >
                              {t.allowSpeak}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {isHost && participants.some((p) => p.admission_status === 'waiting') && (
                    <div className="bg-blue-950/50 border border-blue-700 rounded-xl p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-blue-300">
                          {t.waitingRoom} ({participants.filter((p) => p.admission_status === 'waiting').length})
                        </div>
                        <button
                          type="button"
                          onClick={handleAdmitAll}
                          className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                        >
                          {t.admitAll}
                        </button>
                      </div>
                      {participants
                        .filter((p) => p.admission_status === 'waiting')
                        .map((p) => (
                          <div key={p.user_id} className="flex items-center justify-between gap-2 bg-slate-900 px-2 py-1.5 rounded">
                            <span className="truncate">{p.display_name}</span>
                            <div className="flex gap-1">
                              <button type="button" onClick={() => handleModerate(p.user_id, 'admit')} className="px-2 py-0.5 rounded bg-emerald-600 text-white font-bold cursor-pointer">
                                {t.admit}
                              </button>
                              <button type="button" onClick={() => handleModerate(p.user_id, 'remove')} className="px-2 py-0.5 rounded bg-rose-700 text-white font-bold cursor-pointer">
                                {t.deny}
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {participants
                      .filter((p) => p.admission_status === 'admitted')
                      .map((p) => {
                        const online = p.isOnline || onlineUserIds.has(p.user_id);
                        return (
                          <div key={p.user_id} className="bg-slate-800/70 border border-slate-700/80 rounded-lg p-2 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${online ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                                <span className="font-semibold truncate">{p.display_name}</span>
                              </div>
                              <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 shrink-0">
                                {p.role_in_room}
                              </span>
                            </div>
                            {isHost && p.user_id !== currentUserId && (
                              <div className="flex flex-wrap gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleModerate(p.user_id, p.isMutedByHost ? 'unmute' : 'mute')}
                                  className="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-[10px] cursor-pointer"
                                >
                                  {p.isMutedByHost ? 'Unmute' : 'Mute'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleModerate(p.user_id, p.isCamBlockedByHost ? 'allow_cam' : 'block_cam')}
                                  className="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-[10px] cursor-pointer"
                                >
                                  {p.isCamBlockedByHost ? 'Allow Cam' : 'Block Cam'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleModerate(p.user_id, p.canDraw ? 'revoke_draw' : 'grant_draw')}
                                  className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                                    p.canDraw ? 'bg-blue-700 text-white' : 'bg-slate-700 hover:bg-slate-600'
                                  }`}
                                >
                                  {p.canDraw ? t.revokeDraw : t.allowDraw}
                                </button>
                                {p.role_in_room === 'student' && (
                                  <button
                                    type="button"
                                    onClick={() => handleModerate(p.user_id, 'promote_co_teacher')}
                                    className="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-[10px] cursor-pointer"
                                  >
                                    Co-Teacher
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRequestUnmute(p.user_id)}
                                  className="px-1.5 py-0.5 rounded bg-emerald-800/80 hover:bg-emerald-700 text-[10px] cursor-pointer"
                                  title="Send polite unmute request"
                                >
                                  {t.requestUnmute}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleSessionControl({
                                      pinnedUserId: session?.pinnedUserId === p.user_id ? '' : p.user_id,
                                    })
                                  }
                                  className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                                    session?.pinnedUserId === p.user_id
                                      ? 'bg-amber-500 text-slate-950 font-bold'
                                      : 'bg-slate-700 hover:bg-slate-600'
                                  }`}
                                >
                                  {session?.pinnedUserId === p.user_id ? 'Unpin' : t.pinSpeaker}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleModerate(p.user_id, 'remove')}
                                  className="px-1.5 py-0.5 rounded bg-rose-800/80 hover:bg-rose-700 text-[10px] cursor-pointer"
                                >
                                  {t.remove}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </>
              )}

              {/* CHAT */}
              {sideTab === 'chat' && (
                <div className="flex flex-col h-full gap-2">
                  <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                    {chat.length === 0 && <p className="text-slate-500 text-center py-6">{t.noMessagesYet}</p>}
                    {chat.map((m) => (
                      <div key={m.id} className={`rounded-xl p-2 border ${m.recipient_user_id ? 'bg-purple-950/40 border-purple-700' : m.isQuestion ? 'bg-amber-950/30 border-amber-700/70' : 'bg-slate-800/80 border-slate-700'}`}>
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                          <span className="font-bold text-slate-200">{m.sender_name}</span>
                          <div className="flex items-center gap-1">
                            {m.recipient_user_id && <span className="px-1 rounded bg-purple-700 text-white">DM</span>}
                            {m.isQuestion && <span className="px-1 rounded bg-amber-600 text-white">Q&A</span>}
                            {(isHost || m.sender_user_id === currentUserId) && (
                              <button type="button" onClick={() => handleDeleteChat(m.id)} className="text-rose-400 cursor-pointer">
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-slate-100 mt-1 whitespace-pre-wrap break-words">{m.content}</p>
                        <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                          {Object.entries(m.reactions || {}).map(([emoji, users]: any) =>
                            Array.isArray(users) && users.length > 0 ? (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => handleReactChat(m.id, emoji)}
                                className="px-1.5 py-0.5 rounded bg-slate-700 text-[10px] cursor-pointer"
                              >
                                {emoji} {users.length}
                              </button>
                            ) : null
                          )}
                          <button type="button" onClick={() => handleReactChat(m.id, '👍')} className="text-slate-500 hover:text-slate-200 text-[11px] cursor-pointer" title="React">
                            <Smile className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-slate-800 pt-2 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      {EMOJIS.map((em) => (
                        <button key={em} type="button" onClick={() => setChatInput((v) => `${v}${em}`)} className="text-sm hover:scale-110 cursor-pointer">
                          {em}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <select
                        value={chatRecipient}
                        onChange={(e) => setChatRecipient(e.target.value)}
                        className="bg-slate-800 border border-slate-700 rounded px-1.5 py-1 text-slate-200 flex-1"
                      >
                        <option value="">{t.everyone}</option>
                        {participants
                          .filter((p) => p.user_id !== currentUserId)
                          .map((p) => (
                            <option key={p.user_id} value={p.user_id}>
                              DM: {p.display_name}
                            </option>
                          ))}
                      </select>
                      <label className="inline-flex items-center gap-1 cursor-pointer shrink-0">
                        <input type="checkbox" checked={chatIsQuestion} onChange={(e) => setChatIsQuestion(e.target.checked)} />
                        Q&A
                      </label>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                        disabled={!isHost && !session?.chatEnabled}
                        placeholder={!isHost && !session?.chatEnabled ? t.chatPaused : t.typeMessage}
                        className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white"
                      />
                      <button type="button" onClick={handleSendChat} className="px-3 rounded-lg bg-blue-600 text-white cursor-pointer">
                        <Send className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* POLLS & QUIZZES */}
              {sideTab === 'polls' && (
                <div className="space-y-3">
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => setShowPollForm((v) => !v)}
                      className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-700 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" /> Launch Poll / Quiz
                    </button>
                  )}
                  {showPollForm && isHost && (
                    <div className="bg-slate-800 border border-slate-700 rounded-xl p-2.5 space-y-2">
                      <input
                        type="text"
                        value={pollQuestion}
                        onChange={(e) => setPollQuestion(e.target.value)}
                        placeholder="Question..."
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-white"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <select value={pollType} onChange={(e) => setPollType(e.target.value as any)} className="bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-white">
                          <option value="mcq">Multiple Choice</option>
                          <option value="true_false">True / False</option>
                          <option value="short_answer">Short Answer</option>
                        </select>
                        <input
                          type="number"
                          min={0}
                          max={3600}
                          value={pollDuration}
                          onChange={(e) => setPollDuration(Number(e.target.value))}
                          className="bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-white"
                          placeholder="Timer (sec)"
                        />
                      </div>
                      {pollType === 'mcq' && (
                        <textarea
                          rows={3}
                          value={pollOptionsText}
                          onChange={(e) => setPollOptionsText(e.target.value)}
                          placeholder="One option per line"
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                        />
                      )}
                      {pollType !== 'short_answer' && (
                        <input
                          type="text"
                          value={pollCorrect}
                          onChange={(e) => setPollCorrect(e.target.value)}
                          placeholder="Correct answer (optional, for auto-grade)"
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-white"
                        />
                      )}
                      <button type="button" onClick={handleCreatePoll} className="w-full py-1.5 rounded bg-emerald-600 text-white font-bold cursor-pointer">
                        Open Now
                      </button>
                    </div>
                  )}

                  {polls.map((poll) => (
                    <div key={poll.id} className="bg-slate-800/80 border border-slate-700 rounded-xl p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-slate-100">{poll.question}</div>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded uppercase font-bold ${poll.status === 'open' ? 'bg-emerald-700 text-white' : 'bg-slate-700 text-slate-300'}`}>
                          {poll.status}
                        </span>
                      </div>
                      {poll.poll_type === 'short_answer' ? (
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={pollDraftAnswers[poll.id] || ''}
                            onChange={(e) => setPollDraftAnswers((d) => ({ ...d, [poll.id]: e.target.value }))}
                            disabled={poll.status !== 'open'}
                            placeholder="Write answer..."
                            className="flex-1 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                          />
                          {poll.status === 'open' && (
                            <button
                              type="button"
                              onClick={() => handleVotePoll(poll.id, pollDraftAnswers[poll.id] || '')}
                              className="px-2.5 rounded bg-blue-600 text-white font-bold cursor-pointer"
                            >
                              Send
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {(poll.options || []).map((opt: string) => {
                            const count = Number(poll.tally?.[opt] || 0);
                            const pct = poll.totalResponses ? Math.round((count / poll.totalResponses) * 100) : 0;
                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={poll.status !== 'open'}
                                onClick={() => handleVotePoll(poll.id, opt)}
                                className="w-full text-left px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 hover:border-blue-500 relative overflow-hidden cursor-pointer disabled:opacity-75"
                              >
                                <div className="absolute inset-y-0 left-0 bg-blue-600/25" style={{ width: `${pct}%` }} />
                                <div className="relative flex justify-between text-xs">
                                  <span>{opt}</span>
                                  <span className="text-slate-400">{count} ({pct}%)</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1">
                        <span>{poll.totalResponses || 0} responses</span>
                        {isHost && poll.status === 'open' && (
                          <button
                            type="button"
                            onClick={() => handleHostAction(`polls/${poll.id}/close`)}
                            className="text-amber-300 font-bold hover:underline cursor-pointer"
                          >
                            Close Poll
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* BREAKOUTS */}
              {sideTab === 'breakouts' && (
                <div className="space-y-3">
                  {isHost && (
                    <div className="bg-slate-800 border border-slate-700 rounded-xl p-2.5 space-y-2">
                      <div className="font-bold">Create Breakout Groups</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="text-[10px] text-slate-400">
                          Groups
                          <input
                            type="number"
                            min={1}
                            max={12}
                            value={breakoutCount}
                            onChange={(e) => setBreakoutCount(Number(e.target.value))}
                            className="w-full mt-0.5 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                          />
                        </label>
                        <label className="text-[10px] text-slate-400">
                          Minutes
                          <input
                            type="number"
                            min={5}
                            max={90}
                            value={breakoutDuration}
                            onChange={(e) => setBreakoutDuration(Number(e.target.value))}
                            className="w-full mt-0.5 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                          />
                        </label>
                      </div>
                      <button type="button" onClick={handleCreateBreakouts} className="w-full py-1.5 rounded bg-blue-600 font-bold cursor-pointer">
                        Launch & Auto-Assign
                      </button>
                      {breakouts.length > 0 && (
                        <>
                          <div className="flex gap-1">
                            <input
                              type="text"
                              value={broadcastText}
                              onChange={(e) => setBroadcastText(e.target.value)}
                              placeholder="Broadcast message to all groups..."
                              className="flex-1 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!broadcastText.trim()) return;
                                handleHostAction('breakouts/broadcast', { message: broadcastText.trim() });
                                setBroadcastText('');
                              }}
                              className="px-2 rounded bg-emerald-700 font-bold cursor-pointer"
                            >
                              Send
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleHostAction('breakouts/recall')}
                            className="w-full py-1.5 rounded bg-rose-700 font-bold cursor-pointer"
                          >
                            Recall Everyone to Main Room
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {activeBreakoutId && (
                    <button
                      type="button"
                      onClick={() => handleJoinBreakout('')}
                      className="w-full py-2 rounded-lg bg-emerald-700 font-bold cursor-pointer"
                    >
                      Return to Main Classroom
                    </button>
                  )}

                  {breakouts.length === 0 ? (
                    <p className="text-slate-500 text-center py-4">No active breakout rooms.</p>
                  ) : (
                    breakouts.map((br) => {
                      const canEnter = isHost || (br.assignedUserIds || []).includes(currentUserId);
                      return (
                        <div key={br.id} className="bg-slate-800 border border-slate-700 rounded-xl p-2.5 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold">{br.room_label}</div>
                            <div className="text-[10px] text-slate-400">
                              {(br.assignedUserIds || []).length} students · {br.duration_minutes}m
                            </div>
                          </div>
                          {canEnter && (
                            <button
                              type="button"
                              onClick={() => handleJoinBreakout(br.id)}
                              className="px-2.5 py-1 rounded bg-blue-600 text-white font-bold cursor-pointer"
                            >
                              {activeBreakoutId === br.id ? 'Inside' : 'Join'}
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* MATERIALS & ASSIGNMENTS */}
              {sideTab === 'materials' && (
                <div className="space-y-3">
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => setShowMatForm((v) => !v)}
                      className="w-full py-2 rounded-lg bg-blue-600 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" /> Share Material / Homework
                    </button>
                  )}
                  {showMatForm && isHost && (
                    <div className="bg-slate-800 border border-slate-700 rounded-xl p-2.5 space-y-2">
                      <input type="text" value={matTitle} onChange={(e) => setMatTitle(e.target.value)} placeholder="Title" className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white" />
                      <select value={matType} onChange={(e) => setMatType(e.target.value as any)} className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white">
                        <option value="notes">Lesson Notes</option>
                        <option value="pdf">PDF Handout</option>
                        <option value="slides">Slides</option>
                        <option value="video">Video Link</option>
                        <option value="assignment">Homework Assignment</option>
                      </select>
                      <textarea rows={2} value={matDesc} onChange={(e) => setMatDesc(e.target.value)} placeholder="Instructions or summary..." className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white" />
                      <input type="url" value={matUrl} onChange={(e) => setMatUrl(e.target.value)} placeholder="https:// link (optional)" className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white" />
                      <input type="file" onChange={handleFilePick} className="text-[10px] w-full text-slate-300" />
                      {matType === 'assignment' && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <input type="date" value={matDueDate} onChange={(e) => setMatDueDate(e.target.value)} className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white" />
                          <input type="number" value={matMaxMarks} onChange={(e) => setMatMaxMarks(e.target.value)} placeholder="Max marks" className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white" />
                        </div>
                      )}
                      <button type="button" onClick={handleUploadMaterial} className="w-full py-1.5 rounded bg-emerald-600 font-bold cursor-pointer">
                        Publish
                      </button>
                    </div>
                  )}

                  {materials.map((m) => (
                    <div key={m.id} className="bg-slate-800/80 border border-slate-700 rounded-xl p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase font-bold text-blue-300">{m.material_type}</span>
                        {m.due_date && <span className="text-[10px] text-amber-300">Due {String(m.due_date).slice(0, 10)}</span>}
                      </div>
                      <div className="font-bold text-slate-100">{m.title}</div>
                      {m.description && <p className="text-[11px] text-slate-300">{m.description}</p>}
                      {m.external_url && isSafeHttpUrl(m.external_url) && (
                        <a href={m.external_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-400 hover:underline">
                          <ExternalLink className="w-3 h-3" /> Open Resource
                        </a>
                      )}
                      {m.file_id && (
                        <button
                          type="button"
                          onClick={() => handleOpenMaterialFile(m)}
                          className="text-[10px] text-emerald-300 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3 h-3" /> Download: {m.file_name || 'File'}
                        </button>
                      )}
                      {m.material_type === 'assignment' && !isHost && (
                        <div className="pt-1 space-y-1">
                          <input
                            type="text"
                            value={submissionDraft[m.id] || ''}
                            onChange={(e) => setSubmissionDraft((d) => ({ ...d, [m.id]: e.target.value }))}
                            placeholder="Write your homework answer..."
                            className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white"
                          />
                          <button type="button" onClick={() => handleSubmitAssignment(m.id)} className="px-2.5 py-1 rounded bg-emerald-600 font-bold cursor-pointer">
                            Submit Work
                          </button>
                        </div>
                      )}
                      {m.material_type === 'assignment' && isHost && (
                        <div className="pt-1 space-y-1">
                          <button type="button" onClick={() => handleLoadSubmissions(m.id)} className="text-blue-400 font-semibold hover:underline cursor-pointer">
                            View Submissions
                          </button>
                          {(viewingSubmissions[m.id] || []).map((sub) => (
                            <div key={sub.id} className="bg-slate-900 rounded p-1.5 text-[10px]">
                              <div className="font-bold">{sub.student_name}</div>
                              <div className="text-slate-300">{sub.submission_text}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* RECORDINGS */}
              {sideTab === 'recordings' && (
                <div className="space-y-3">
                  {isHost && (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setLocalRecOpen(true)}
                        className="w-full py-2.5 rounded-lg font-bold flex items-center justify-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                      >
                        <HardDrive className="w-4 h-4" />
                        Record to My Device
                      </button>
                      <button
                        type="button"
                        onClick={() => (isRecordingActive ? handleStopRecording() : setConfirmRecOpen(true))}
                        className={`w-full py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          isRecordingActive ? 'bg-rose-700 hover:bg-rose-800' : 'bg-blue-600 hover:bg-blue-700'
                        }`}
                      >
                        <Radio className="w-4 h-4" />
                        {isRecordingActive ? 'Stop Cloud Recording' : 'Start Cloud Recording'}
                      </button>
                    </div>
                  )}
                  <p className="text-[10px] text-slate-400">
                    Use <strong>Record to My Device</strong> anytime to save video/audio directly on your phone or laptop and share with absent students. Cloud recording requires LiveKit Egress.
                  </p>
                  {recordings.length === 0 ? (
                    <p className="text-slate-500 text-center py-4">No recordings for this session yet.</p>
                  ) : (
                    recordings.map((rec) => (
                      <div key={rec.id} className="bg-slate-800 border border-slate-700 rounded-xl p-2.5 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className={`text-[10px] uppercase font-bold px-1.5 py-0.5 rounded ${
                            rec.status === 'ready' ? 'bg-emerald-700' : rec.status === 'failed' ? 'bg-rose-800' : 'bg-amber-700'
                          }`}>
                            {rec.status}
                          </span>
                          <span className="text-[10px] text-slate-400">{String(rec.started_at || '').slice(0, 16).replace('T', ' ')}</span>
                        </div>
                        {rec.failure_reason && <p className="text-[10px] text-rose-300">{rec.failure_reason}</p>}
                        {rec.status === 'ready' && (
                          <button type="button" onClick={() => handleOpenRecording(rec.id)} className="text-blue-400 font-semibold hover:underline cursor-pointer">
                            Open Recording
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Controls */}
      <footer className="bg-slate-900 border-t border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleToggleMic}
            className={`inline-flex items-center gap-1.5 rounded-xl font-bold cursor-pointer ${levelTheme.btnSize} ${
              micOn ? 'bg-slate-800 border border-slate-600 text-white hover:bg-slate-700' : 'bg-rose-600 text-white hover:bg-rose-700'
            }`}
          >
            {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            <span className="hidden sm:inline">{micOn ? t.micOn : t.micOff}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleCam}
            className={`inline-flex items-center gap-1.5 rounded-xl font-bold cursor-pointer ${levelTheme.btnSize} ${
              camOn ? 'bg-slate-800 border border-slate-600 text-white hover:bg-slate-700' : 'bg-rose-600 text-white hover:bg-rose-700'
            }`}
          >
            {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
            <span className="hidden sm:inline">{camOn ? t.camOn : t.camOff}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleScreenShare}
            className={`inline-flex items-center gap-1.5 rounded-xl font-bold cursor-pointer ${levelTheme.btnSize} ${
              screenOn ? 'bg-blue-600 text-white' : 'bg-slate-800 border border-slate-600 text-white hover:bg-slate-700'
            }`}
          >
            {screenOn ? <MonitorOff className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
            <span className="hidden md:inline">{t.screenShare}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleHand}
            className={`inline-flex items-center gap-1.5 rounded-xl font-bold cursor-pointer ${levelTheme.btnSize} ${
              handRaised ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 border border-slate-600 text-white hover:bg-slate-700'
            }`}
          >
            <Hand className="w-4 h-4" />
            <span className="hidden md:inline">{handRaised ? t.lowerHand : t.raiseHand}</span>
          </button>

          <select
            value={bandwidthMode}
            onChange={(e) => handleBandwidthChange(e.target.value as VcBandwidthMode)}
            className="bg-slate-800 border border-slate-600 rounded-xl px-2 py-2 text-xs font-semibold text-white"
            title="Bandwidth Mode"
          >
            <option value="audio_only">{t.audioOnly}</option>
            <option value="low">{t.lowBandwidth}</option>
            <option value="standard">{t.standardVideo}</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {isHost && (
            <>
              <button
                type="button"
                onClick={() => handleHostAction('mute-all')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 border border-slate-600 text-xs font-bold hover:bg-slate-700 cursor-pointer"
                title={t.muteAll}
              >
                <VolumeX className="w-4 h-4" />
                <span className="hidden lg:inline">{t.muteAll}</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleSessionControl({ isLocked: !session?.isLocked })}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 border border-slate-600 text-xs font-bold hover:bg-slate-700 cursor-pointer"
              >
                {session?.isLocked ? <Lock className="w-4 h-4 text-rose-400" /> : <Unlock className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => handleHostAction(session?.status === 'paused' ? 'resume' : 'pause')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 border border-slate-600 text-xs font-bold hover:bg-slate-700 cursor-pointer"
              >
                {session?.status === 'paused' ? <Play className="w-4 h-4 text-emerald-400" /> : <Pause className="w-4 h-4 text-amber-300" />}
              </button>
              <button
                type="button"
                onClick={() => setLocalRecOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white cursor-pointer"
                title="Record video/audio to your device for absent students"
              >
                <HardDrive className="w-4 h-4" />
                <span className="hidden lg:inline">Record</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmEndOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-xs font-bold text-white cursor-pointer"
              >
                {t.endForAll}
              </button>
            </>
          )}

          {!isHost && (
            <button
              type="button"
              onClick={() => setAbuseModalOpen(true)}
              className="p-2 rounded-xl bg-slate-800 border border-slate-600 text-amber-300 cursor-pointer"
              title="Report an issue"
            >
              <ShieldAlert className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={handleLeave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.leaveClass}</span>
          </button>
        </div>
      </footer>

      {/* Local Device Video & Audio Recorder Modal */}
      {localRecOpen && (
        <LocalDeviceRecorder
          sessionId={sessionId}
          sessionTitle={session?.title || 'Online Lesson'}
          lang={lang}
          onClose={() => setLocalRecOpen(false)}
          onUploaded={() => loadSnapshot()}
        />
      )}

      {/* Confirm Recording Modal */}
      {confirmRecOpen && (
        <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <Radio className="w-5 h-5 text-rose-600" /> Confirm Recording Consent
            </h3>
            <p className="text-xs text-slate-600">
              Starting a recording notifies all participants. Ensure required student/guardian consent is confirmed before recording Nursery, Primary, or Secondary lessons.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmRecOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="button" onClick={handleStartRecording} className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer">
                <Check className="w-3.5 h-3.5 inline mr-1" /> Confirm & Start
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm End for All Modal */}
      {confirmEndOpen && (
        <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-lg font-bold">End Lesson for Everyone?</h3>
            <p className="text-xs text-slate-600">Attendance durations will be finalized for all participants and the room will close.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmEndOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  setConfirmEndOpen(false);
                  try {
                    await apiClient.post(`/vc/sessions/${sessionId}/end`, {});
                  } catch (err: any) {
                    showToast(err?.message || 'Could not end lesson cleanly.');
                  }
                  if (lkRoomRef.current) await lkRoomRef.current.disconnect().catch(() => {});
                  closeAllPeers();
                  localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
                  localScreenRef.current?.getTracks().forEach((tr) => tr.stop());
                  onExit();
                }}
                className="px-4 py-2 rounded-lg bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                End Lesson
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Issue Modal */}
      {abuseModalOpen && (
        <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl max-w-md w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Report Classroom Issue</h3>
              <button type="button" onClick={() => setAbuseModalOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <textarea
              rows={3}
              value={abuseReason}
              onChange={(e) => setAbuseReason(e.target.value)}
              placeholder="Describe the issue for school administrators..."
              className="w-full border border-slate-300 rounded-lg p-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAbuseModalOpen(false)} className="px-3 py-1.5 rounded border border-slate-300 text-xs cursor-pointer">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  if (!abuseReason.trim()) return;
                  await apiClient.post(`/vc/sessions/${sessionId}/report-abuse`, { reason: abuseReason.trim() }).catch(() => {});
                  setAbuseReason('');
                  setAbuseModalOpen(false);
                  showToast('Report submitted to school leadership.');
                }}
                className="px-3 py-1.5 rounded bg-amber-600 text-white text-xs font-bold cursor-pointer"
              >
                Submit Report
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shared Countdown Timer / Break Banner Modal */}
      {timerModalOpen && (
        <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl max-w-sm w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Timer className="w-4 h-4 text-indigo-700" /> Shared Classroom Timer
              </h3>
              <button type="button" onClick={() => setTimerModalOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <label className="block text-xs space-y-1">
              <span className="font-semibold">Label</span>
              <input
                type="text"
                value={timerLabelInput}
                onChange={(e) => setTimerLabelInput(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </label>
            <label className="block text-xs space-y-1">
              <span className="font-semibold">Duration (minutes)</span>
              <input
                type="number"
                min={1}
                max={120}
                value={timerMinutes}
                onChange={(e) => setTimerMinutes(Number(e.target.value) || 1)}
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </label>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={timerIsBreak}
                onChange={(e) => {
                  setTimerIsBreak(e.target.checked);
                  if (e.target.checked) setTimerLabelInput('Short Break — Be Right Back');
                }}
              />
              Show as Break Banner Notification
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleStartSharedTimer(true)}
                className="px-3 py-1.5 rounded border border-slate-300 text-xs cursor-pointer"
              >
                Clear Timer
              </button>
              <button
                type="button"
                onClick={() => handleStartSharedTimer(false)}
                className="px-4 py-1.5 rounded bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                Start for Everyone
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Accessibility Modal */}
      {a11yOpen && (
        <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl max-w-sm w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Accessibility className="w-4 h-4 text-blue-700" /> Accessibility Display
              </h3>
              <button type="button" onClick={() => setA11yOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="font-semibold">Text Size</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['normal', 'large', 'xlarge'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setFontScale(sz)}
                    className={`py-1.5 rounded-lg border font-bold cursor-pointer ${
                      fontScale === sz ? 'bg-blue-700 text-white border-blue-700' : 'bg-slate-50 border-slate-300'
                    }`}
                  >
                    {sz === 'normal' ? 'Normal' : sz === 'large' ? 'Large' : 'XL'}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={highContrast} onChange={(e) => setHighContrast(e.target.checked)} />
              High Contrast Mode
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={reducedMotion} onChange={(e) => setReducedMotion(e.target.checked)} />
              Reduce Motion Effects
            </label>
            <div className="flex justify-end pt-1">
              <button type="button" onClick={() => setA11yOpen(false)} className="px-4 py-1.5 rounded bg-slate-900 text-white text-xs font-bold cursor-pointer">Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
