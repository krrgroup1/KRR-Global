import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  FolderOpen,
  HardDrive,
  Play,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  Video,
  Wifi,
  X,
} from 'lucide-react';
import { apiClient, getApiAuthToken, getApiBaseUrl } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { PreJoinDeviceCheck, type PreJoinSettings } from './PreJoinDeviceCheck.tsx';
import { LiveClassroomRoom } from './LiveClassroomRoom.tsx';
import { LocalDeviceRecorder } from './LocalDeviceRecorder.tsx';
import { InterrelatedClassPicker } from '../common/InterrelatedClassPicker.tsx';
import {
  VC_LABELS,
  getLevelTheme,
  type VcBandwidthMode,
  type VcEducationLevel,
  type VcLanguage,
  type VcSession,
} from './vcTypes.ts';

interface VirtualClassroomHubProps {
  mode?: 'auto' | 'teacher' | 'student' | 'parent' | 'admin';
}

export const VirtualClassroomHub: React.FC<VirtualClassroomHubProps> = ({ mode = 'auto' }) => {
  const { currentUser } = useAuth();
  const [lang, setLang] = useState<VcLanguage>('en');
  const t = VC_LABELS[lang];

  const [ctx, setCtx] = useState<any>(null);
  const [sessions, setSessions] = useState<VcSession[]>([]);
  const [parentData, setParentData] = useState<{ children: any[]; sessions: VcSession[]; attendance: any[]; assignments: any[] } | null>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [savedBoards, setSavedBoards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [tab, setTab] = useState<'live' | 'upcoming' | 'past' | 'boards' | 'policy' | 'analytics'>('live');
  const [showSchedule, setShowSchedule] = useState(false);
  const [editingSession, setEditingSession] = useState<VcSession | null>(null);

  // Pre-join & Active live classroom
  const [preJoinSession, setPreJoinSession] = useState<VcSession | null>(null);
  const [instantDraftId, setInstantDraftId] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<{ sessionId: string; preJoin: PreJoinSettings } | null>(null);

  // Attendance & Local Recorder drawers
  const [attendanceModal, setAttendanceModal] = useState<{ session: VcSession; rows: any[] } | null>(null);
  const [recordingSession, setRecordingSession] = useState<VcSession | null>(null);
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  const [editingBoardTitle, setEditingBoardTitle] = useState('');

  // Schedule / instant form state
  const [formTitle, setFormTitle] = useState('');
  const [formLevel, setFormLevel] = useState<VcEducationLevel>('secondary');
  const [formClassId, setFormClassId] = useState('');
  const [formSectionId, setFormSectionId] = useState('');
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formStart, setFormStart] = useState(() => {
    const d = new Date(Date.now() + 15 * 60_000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const [formDuration, setFormDuration] = useState(45);
  const [formRecurrence, setFormRecurrence] = useState<'none' | 'weekly'>('none');
  const [formWeeks, setFormWeeks] = useState(4);
  const [formObjectives, setFormObjectives] = useState('');
  const [formBandwidth, setFormBandwidth] = useState<VcBandwidthMode>('low');
  const [formWaiting, setFormWaiting] = useState(true);
  const [formChat, setFormChat] = useState(true);
  const [formStudentMic, setFormStudentMic] = useState(false);
  const [formStudentCam, setFormStudentCam] = useState(true);
  const [formRecording, setFormRecording] = useState(false);
  const [formMaxPart, setFormMaxPart] = useState(60);
  const [formMinAtt, setFormMinAtt] = useState(15);
  const [formLangMode, setFormLangMode] = useState<'en' | 'fr' | 'bilingual'>('bilingual');
  const [formNotifyEmail, setFormNotifyEmail] = useState(false);
  const [formInvitedStudentIds, setFormInvitedStudentIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // School Admin Policy state
  const [schoolPolicy, setSchoolPolicy] = useState<any>(null);

  const effectiveRole = useMemo(() => {
    if (mode !== 'auto') return mode;
    const r = String(currentUser?.role || '').toLowerCase();
    if (r === 'parent' || r === 'guardian') return 'parent';
    if (r === 'student') return 'student';
    if (['super_admin', 'platform_super_admin', 'admin', 'school_admin', 'principal', 'vice_principal', 'proprietor'].includes(r)) {
      return 'admin';
    }
    return 'teacher';
  }, [mode, currentUser?.role]);

  const isTeacherOrAdmin = effectiveRole === 'teacher' || effectiveRole === 'admin';
  const isStudentMode = effectiveRole === 'student';
  const canCreateRooms = isTeacherOrAdmin || isStudentMode;
  const isAdmin = effectiveRole === 'admin' || Boolean(ctx?.isAdmin);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const contextRes = await apiClient.get('/vc/context');
      setCtx(contextRes);
      if (contextRes?.settings) setSchoolPolicy(contextRes.settings);

      if (effectiveRole === 'parent') {
        const pRes = await apiClient.get('/vc/parent/overview');
        setParentData(pRes);
        setSessions(pRes.sessions || []);
      } else {
        const sessRes = await apiClient.get('/vc/sessions');
        setSessions(sessRes.sessions || []);
      }

      if (canCreateRooms) {
        apiClient.get('/vc/whiteboard/snapshots').then((r) => setSavedBoards(r.snapshots || [])).catch(() => {});
      }
      if (contextRes?.isAdmin || effectiveRole === 'admin') {
        apiClient.get('/vc/school/analytics').then((r) => setAnalytics(r)).catch(() => {});
      }
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Unable to load Virtual Classroom.' });
    } finally {
      setLoading(false);
    }
  }, [effectiveRole, canCreateRooms]);

  const refreshSessionsQuietly = useCallback(async () => {
    try {
      if (effectiveRole === 'parent') {
        const pRes = await apiClient.get('/vc/parent/overview');
        setParentData(pRes);
        setSessions(pRes.sessions || []);
      } else {
        const sessRes = await apiClient.get('/vc/sessions');
        setSessions(sessRes.sessions || []);
      }
    } catch {
      // Ignore background poll failures
    }
  }, [effectiveRole]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Keep live vs ended statuses strictly accurate across all open teacher/student/parent tabs
  useEffect(() => {
    if (activeRoom) return;
    const timer = window.setInterval(() => {
      void refreshSessionsQuietly();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activeRoom, refreshSessionsQuietly]);

  const liveSessions = useMemo(() => sessions.filter((s) => s.status === 'live' || s.status === 'paused'), [sessions]);
  const upcomingSessions = useMemo(() => sessions.filter((s) => s.status === 'scheduled'), [sessions]);
  const pastSessions = useMemo(() => sessions.filter((s) => s.status === 'ended' || s.status === 'canceled'), [sessions]);

  const filteredClasses = useMemo(
    () => (ctx?.classLevels || []).filter((c: any) => !c.education_level_code || c.education_level_code === formLevel),
    [ctx?.classLevels, formLevel]
  );
  const filteredSections = useMemo(
    () => (ctx?.sections || []).filter((s: any) => !formClassId || s.class_level_id === formClassId),
    [ctx?.sections, formClassId]
  );
  const filteredSubjects = useMemo(
    () => (ctx?.subjects || []).filter((s: any) => !s.education_level_code || s.education_level_code === formLevel),
    [ctx?.subjects, formLevel]
  );

  const handleInstantStart = async () => {
    setSubmitting(true);
    setBanner(null);
    try {
      const now = new Date();
      const end = new Date(now.getTime() + 45 * 60_000);
      const res = await apiClient.post('/vc/sessions', {
        title:
          formTitle.trim() ||
          `${isStudentMode ? 'Student Study Room' : 'Live Lesson'} (${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
        roomType: isStudentMode ? 'student_study' : 'teacher_class',
        educationLevelCode: formLevel,
        classLevelId: formClassId || undefined,
        classSectionId: formSectionId || undefined,
        subjectId: formSubjectId || undefined,
        scheduledStart: now.toISOString(),
        scheduledEnd: end.toISOString(),
        startNow: true,
        startImmediately: true,
        bandwidthMode: schoolPolicy?.defaultBandwidthMode || 'low',
        waitingRoomEnabled: isStudentMode ? false : Boolean(schoolPolicy?.defaultWaitingRoom ?? true),
        chatEnabled: true,
        studentMicAllowed: isStudentMode ? true : false,
        studentCamAllowed: true,
        studentScreenShareAllowed: isStudentMode ? true : false,
        languageMode: lang === 'fr' ? 'fr' : 'bilingual',
        invitedStudentIds: formInvitedStudentIds.length > 0 ? formInvitedStudentIds : undefined,
      });
      const created = res.sessions?.[0] || res.session;
      if (created) {
        setInstantDraftId(created.id);
        setPreJoinSession(created);
        loadAll();
      }
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Unable to start instant classroom.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      setBanner({ type: 'err', text: 'Please enter a lesson title.' });
      return;
    }
    setSubmitting(true);
    setBanner(null);
    try {
      const startDate = new Date(formStart);
      const endDate = new Date(startDate.getTime() + formDuration * 60_000);
      const payload = {
        title: formTitle.trim(),
        roomType: editingSession ? (editingSession.roomType || (isStudentMode ? 'student_study' : 'teacher_class')) : (isStudentMode ? 'student_study' : 'teacher_class'),
        educationLevelCode: formLevel,
        classLevelId: formClassId || undefined,
        classSectionId: formSectionId || undefined,
        subjectId: formSubjectId || undefined,
        scheduledStart: startDate.toISOString(),
        scheduledEnd: endDate.toISOString(),
        recurrenceRule: formRecurrence === 'weekly' ? 'weekly' : '',
        recurrenceWeeks: formRecurrence === 'weekly' ? formWeeks : 1,
        objectives: formObjectives.trim(),
        bandwidthMode: formBandwidth,
        waitingRoomEnabled: isStudentMode ? false : formWaiting,
        chatEnabled: formChat,
        studentMicAllowed: isStudentMode ? true : formStudentMic,
        studentCamAllowed: isStudentMode ? true : formStudentCam,
        studentScreenShareAllowed: isStudentMode ? true : undefined,
        recordingEnabled: formRecording,
        maxParticipants: formMaxPart,
        minAttendanceMinutes: formMinAtt,
        languageMode: formLangMode,
        sendEmailReminder: isStudentMode ? false : formNotifyEmail,
        invitedStudentIds: !isStudentMode && formInvitedStudentIds.length > 0 ? formInvitedStudentIds : undefined,
      };
      if (editingSession) {
        await apiClient.patch(`/vc/sessions/${editingSession.id}`, payload);
        setBanner({ type: 'ok', text: isStudentMode ? 'Study room updated.' : 'Class rescheduled and updated.' });
      } else {
        await apiClient.post('/vc/sessions', payload);
        setBanner({
          type: 'ok',
          text: isStudentMode
            ? 'Study room scheduled! Classmates can now see and join it.'
            : formRecurrence === 'weekly'
            ? `Scheduled ${formWeeks} weekly sessions.`
            : 'Class scheduled successfully.',
        });
      }
      setShowSchedule(false);
      setEditingSession(null);
      setFormTitle('');
      setFormObjectives('');
      setFormInvitedStudentIds([]);
      loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Unable to save class.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLifecycle = async (session: VcSession, action: 'start' | 'pause' | 'resume' | 'end' | 'cancel') => {
    try {
      await apiClient.post(`/vc/sessions/${session.id}/${action}`, {});
      if (action === 'start' || action === 'resume') {
        setPreJoinSession({ ...session, status: 'live' });
      } else {
        const nextStatus = action === 'end' ? 'ended' : action === 'cancel' ? 'canceled' : 'paused';
        setSessions((prev) =>
          prev.map((row) =>
            row.id === session.id ? { ...row, status: nextStatus, onlineCount: action === 'end' || action === 'cancel' ? 0 : row.onlineCount } : row
          )
        );
        setBanner({ type: 'ok', text: `Lesson ${action === 'end' ? 'ended' : action === 'cancel' ? 'canceled' : 'paused'}.` });
      }
      void refreshSessionsQuietly();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || `Action "${action}" failed.` });
    }
  };

  const handleDeleteBoard = async (boardId: string) => {
    try {
      await apiClient.delete(`/vc/whiteboard/snapshots/${boardId}`);
      setSavedBoards((prev) => prev.filter((b) => b.id !== boardId));
      setBanner({ type: 'ok', text: 'Saved whiteboard deleted.' });
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Could not delete whiteboard.' });
    }
  };

  const handleRenameBoard = async (boardId: string) => {
    const clean = editingBoardTitle.trim();
    if (!clean) return;
    try {
      await apiClient.patch(`/vc/whiteboard/snapshots/${boardId}`, { title: clean });
      setSavedBoards((prev) => prev.map((b) => (b.id === boardId ? { ...b, title: clean } : b)));
      setEditingBoardId(null);
      setEditingBoardTitle('');
      setBanner({ type: 'ok', text: 'Whiteboard renamed.' });
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Could not rename whiteboard.' });
    }
  };

  const handleOpenAttendance = async (session: VcSession) => {
    try {
      const res = await apiClient.get(`/vc/sessions/${session.id}/attendance`);
      setAttendanceModal({ session, rows: res.attendance || [] });
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Unable to load attendance.' });
    }
  };

  const handleCorrectAttendance = async (sessionId: string, userId: string, status: string) => {
    try {
      await apiClient.patch(`/vc/sessions/${sessionId}/attendance/correct`, { userId, attendanceStatus: status });
      setAttendanceModal((cur) =>
        cur ? { ...cur, rows: cur.rows.map((r) => (r.user_id === userId ? { ...r, attendance_status: status } : r)) } : cur
      );
      setBanner({ type: 'ok', text: 'Attendance updated.' });
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Update failed.' });
    }
  };

  const handleDownloadCsv = async (sessionId: string) => {
    try {
      const token = getApiAuthToken();
      const resp = await fetch(`${getApiBaseUrl()}/vc/sessions/${sessionId}/attendance/export.csv`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('Unable to export CSV.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vc_attendance_${sessionId.slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'CSV export failed.' });
    }
  };

  const handleParentConsent = async (sessionId: string, studentId: string) => {
    try {
      await apiClient.post('/vc/parent/consent', { sessionId, studentId });
      setBanner({ type: 'ok', text: 'Guardian recording consent confirmed.' });
      loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Could not save consent.' });
    }
  };

  const handleSaveSchoolPolicy = async () => {
    if (!schoolPolicy) return;
    try {
      const res = await apiClient.put('/vc/school/settings', schoolPolicy);
      setSchoolPolicy(res.settings);
      setBanner({ type: 'ok', text: 'School Virtual Classroom policy saved.' });
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Failed to save policy.' });
    }
  };

  const openEditSchedule = (s: VcSession) => {
    setEditingSession(s);
    setFormTitle(s.title);
    setFormLevel((s.educationLevelCode as VcEducationLevel) || 'secondary');
    setFormClassId(s.classLevelId || '');
    setFormSectionId(s.classSectionId || '');
    setFormSubjectId(s.subjectId || '');
    if (s.scheduledStart) {
      const sd = new Date(s.scheduledStart);
      if (!Number.isNaN(sd.getTime())) {
        setFormStart(new Date(sd.getTime() - sd.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
      }
    }
    if (s.scheduledStart && s.scheduledEnd) {
      const mins = Math.round((new Date(s.scheduledEnd).getTime() - new Date(s.scheduledStart).getTime()) / 60_000);
      if (Number.isFinite(mins) && mins >= 10 && mins <= 240) setFormDuration(mins);
    }
    setFormObjectives(s.objectives || '');
    setFormBandwidth(s.bandwidthMode || 'low');
    setFormWaiting(s.waitingRoomEnabled);
    setFormChat(s.chatEnabled);
    setFormStudentMic(s.studentMicAllowed);
    setFormStudentCam(s.studentCamAllowed);
    setFormRecording(s.recordingEnabled);
    setFormMaxPart(s.maxParticipants || 60);
    setFormMinAtt(s.minAttendanceMinutes || 15);
    setFormLangMode(s.languageMode || 'bilingual');
    setShowSchedule(true);
  };

  if (activeRoom) {
    return (
      <LiveClassroomRoom
        sessionId={activeRoom.sessionId}
        initialLang={lang}
        preJoin={activeRoom.preJoin}
        currentUserId={currentUser?.id || ''}
        currentUserName={currentUser?.displayName || currentUser?.email || 'User'}
        onExit={() => {
          setActiveRoom(null);
          loadAll();
        }}
      />
    );
  }

  const renderSessionCard = (s: VcSession) => {
    const theme = getLevelTheme(s.educationLevelCode);
    const isLive = s.status === 'live';
    const isPaused = s.status === 'paused';
    const isStudyRoom = s.roomType === 'student_study';
    const canHostThisSession =
      isTeacherOrAdmin || s.myRoleInRoom === 'host' || s.myRoleInRoom === 'co_teacher' || s.teacherUserId === currentUser?.id;
    return (
      <div key={s.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:shadow-md transition-shadow flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${theme.badge}`}>
                {lang === 'fr' ? theme.labelFr : theme.labelEn}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                  isStudyRoom
                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {isStudyRoom ? t.studentStudyRoom : t.officialClass}
              </span>
              <span
                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                  isLive
                    ? 'bg-rose-600 text-white'
                    : isPaused
                    ? 'bg-amber-500 text-white'
                    : s.status === 'scheduled'
                    ? 'bg-blue-100 text-blue-800'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {t[s.status] || s.status}
              </span>
              {s.bandwidthMode === 'audio_only' && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                  Eco-Data
                </span>
              )}
            </div>
            <h3 className="text-base font-bold text-slate-900 truncate">{s.title}</h3>
            <p className="text-xs text-slate-600">
              {s.subjectName ? `${s.subjectName} · ` : ''}
              {s.classLevelName || 'All Classes'} {s.classSectionName || ''} · {s.teacherName}
            </p>
          </div>
          <span className="text-[11px] font-mono bg-slate-100 border border-slate-200 px-2 py-1 rounded-lg text-slate-700 shrink-0">
            {s.joinCode}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            {new Date(s.scheduledStart).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
          </span>
          <span className="inline-flex items-center gap-1">
            <Users className="w-3.5 h-3.5" />
            {s.onlineCount || 0} online / {s.totalParticipants || 0}
          </span>
        </div>

        {s.objectives && <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg p-2">{s.objectives}</p>}

        <div className="flex flex-wrap items-center gap-2 pt-1 mt-auto">
          {(isLive || isPaused) && (
            <button
              type="button"
              onClick={() => setPreJoinSession(s)}
              className={`inline-flex items-center gap-1.5 rounded-xl text-white font-bold shadow cursor-pointer ${theme.btnSize} ${theme.accent}`}
            >
              <Play className="w-4 h-4" />
              <span>{canHostThisSession ? t.enterLiveClass : t.joinLiveNow}</span>
            </button>
          )}
          {s.status === 'scheduled' && canHostThisSession && (
            <button
              type="button"
              onClick={() => handleLifecycle(s, 'start')}
              className={`inline-flex items-center gap-1.5 rounded-xl text-white font-bold shadow cursor-pointer ${theme.btnSize} ${theme.accent}`}
            >
              <Video className="w-4 h-4" />
              <span>{isStudyRoom ? t.startStudyRoom : t.startInstant}</span>
            </button>
          )}
          {s.status === 'scheduled' && !canHostThisSession && (
            <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-2 rounded-xl">
              {isStudyRoom ? t.waitingForHost : t.waitingForTeacher}
            </span>
          )}
          {canHostThisSession && s.status === 'scheduled' && (
            <button
              type="button"
              onClick={() => openEditSchedule(s)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t.reschedule}
            </button>
          )}
          {canHostThisSession && (s.status === 'ended' || isLive || isPaused) && (
            <button
              type="button"
              onClick={() => handleOpenAttendance(s)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t.attendance}
            </button>
          )}
          {canHostThisSession && s.status !== 'canceled' && (
            <button
              type="button"
              onClick={() => setRecordingSession(s)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
              title="Record video/audio to your device and share with classmates"
            >
              <HardDrive className="w-3.5 h-3.5" /> {t.recordAndShare}
            </button>
          )}
          {canHostThisSession && (isLive || isPaused) && (
            <button
              type="button"
              onClick={() => handleLifecycle(s, 'end')}
              className="px-3 py-2 rounded-xl border border-rose-300 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              {isStudyRoom ? t.endStudyRoom : t.endClass}
            </button>
          )}
          {canHostThisSession && s.status === 'scheduled' && (
            <button
              type="button"
              onClick={() => handleLifecycle(s, 'cancel')}
              className="px-3 py-2 rounded-xl border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              {t.cancel}
            </button>
          )}
          {effectiveRole === 'parent' && parentData?.children?.map((child) => (
            <button
              key={child.id}
              type="button"
              onClick={() => handleParentConsent(s.id, child.id)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-900 text-xs font-semibold cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Confirm Consent ({child.first_name})
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Video className="w-6 h-6 text-blue-700" />
            <h1 className="text-xl font-extrabold text-slate-900">{t.virtualClassroom}</h1>
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                ctx?.platform?.livekitConfigured
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <Wifi className="w-3 h-3" />
              {ctx?.platform?.livekitConfigured ? 'LiveKit SFU Ready' : 'Direct WebRTC Mode'}
            </span>
          </div>
          <p className="text-sm text-slate-600">
            {effectiveRole === 'parent'
              ? 'View your children’s live & scheduled online classes, attendance, homework deadlines, and guardian consent.'
              : isStudentMode
              ? 'Join official teacher classes or start your own live peer study rooms with video, audio, screen sharing, and the full collaborative whiteboard.'
              : 'Live video lessons, collaborative whiteboard, polls, breakout rooms, materials, and attendance built directly into your portal.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLang((l) => (l === 'en' ? 'fr' : 'en'))}
            className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {lang === 'en' ? 'FR' : 'EN'}
          </button>
          <button
            type="button"
            onClick={loadAll}
            className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          {canCreateRooms && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditingSession(null);
                  if (isStudentMode) {
                    setFormWaiting(false);
                    setFormStudentMic(true);
                    setFormStudentCam(true);
                  }
                  setShowSchedule(true);
                }}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-bold hover:bg-slate-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isStudentMode ? 'Schedule Study Room' : t.scheduleClass}</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleInstantStart}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold shadow cursor-pointer disabled:opacity-50"
              >
                <Video className="w-4 h-4" />
                <span>{isStudentMode ? 'Start Study Room' : t.startInstant}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Prominent Live Class Started Alert Banner for Students */}
      {liveSessions.length > 0 && !isTeacherOrAdmin && (
        <div className="bg-rose-600 text-white rounded-2xl p-4 shadow-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-3 h-3 rounded-full bg-white animate-pulse shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold uppercase tracking-wide text-rose-100">{t.classStartedBanner}</div>
              <div className="text-sm font-extrabold truncate">
                {liveSessions[0].title} — {liveSessions[0].teacherName}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPreJoinSession(liveSessions[0])}
            className="min-h-[40px] px-5 rounded-xl bg-white text-rose-700 text-sm font-extrabold hover:bg-rose-50 shadow cursor-pointer shrink-0 inline-flex items-center gap-1.5"
          >
            <Play className="w-4 h-4" /> {t.joinLiveNow}
          </button>
        </div>
      )}

      {banner && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium border flex items-center justify-between ${
            banner.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="font-bold cursor-pointer">✕</button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {([
          ['live', `${t.liveNowTab} (${liveSessions.length})`],
          ['upcoming', `${t.scheduledTab} (${upcomingSessions.length})`],
          ['past', `${t.pastTab} (${pastSessions.length})`],
          ...(canCreateRooms ? ([['boards', t.savedBoardsTab]] as const) : []),
          ...(isAdmin ? ([['analytics', t.analyticsTab], ['policy', t.policyTab]] as const) : []),
        ] as Array<[typeof tab, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-bold cursor-pointer ${
              tab === id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading virtual classrooms...</div>
      ) : tab === 'boards' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {savedBoards.length === 0 ? (
            <p className="text-sm text-slate-500 col-span-full py-8 text-center">No saved whiteboard snapshots yet.</p>
          ) : (
            savedBoards.map((b) => (
              <div key={b.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                {editingBoardId === b.id ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editingBoardTitle}
                      onChange={(e) => setEditingBoardTitle(e.target.value)}
                      className="flex-1 min-w-0 border border-slate-300 rounded-lg px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleRenameBoard(b.id)}
                      className="px-2.5 py-1 rounded-lg bg-blue-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingBoardId(null)}
                      className="px-2 py-1 rounded-lg border border-slate-300 text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-slate-900 min-w-0">
                      <FolderOpen className="w-4 h-4 text-blue-700 shrink-0" />
                      <span className="truncate">{b.title}</span>
                    </div>
                  </div>
                )}
                <div className="text-xs text-slate-500">Saved {String(b.created_at || '').slice(0, 16).replace('T', ' ')}</div>
                <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBoardId(b.id);
                      setEditingBoardTitle(b.title || '');
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteBoard(b.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : tab === 'analytics' && isAdmin ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            ['Total Sessions', analytics?.summary?.totalSessions ?? analytics?.totals?.totalSessions ?? 0],
            ['Live Now', analytics?.summary?.liveSessions ?? analytics?.totals?.liveSessions ?? 0],
            ['Scheduled', analytics?.summary?.scheduledSessions ?? 0],
            ['Ended Lessons', analytics?.summary?.endedSessions ?? 0],
            ['Submissions', analytics?.summary?.totalSubmissions ?? 0],
            ['Recordings', analytics?.summary?.totalRecordings ?? 0],
          ].map(([label, value]) => (
            <div key={String(label)} className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">{label}</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">{value}</div>
            </div>
          ))}
        </div>
      ) : tab === 'policy' && isAdmin && schoolPolicy ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 max-w-2xl">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <Settings className="w-5 h-5 text-blue-700" /> School Virtual Classroom Policy
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            {[
              ['isEnabled', 'Enable Virtual Classroom for School'],
              ['nurseryEnabled', 'Enable Nursery Level'],
              ['primaryEnabled', 'Enable Primary Level'],
              ['secondaryEnabled', 'Enable Secondary Level'],
              ['recordingEnabled', 'Allow Cloud Recording'],
              ['requireGuardianConsent', 'Require Guardian Consent'],
              ['defaultWaitingRoom', 'Waiting Room ON by Default'],
              ['allowStudentCameras', 'Allow Student Cameras'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(schoolPolicy[key])}
                  onChange={(e) => setSchoolPolicy((p: any) => ({ ...p, [key]: e.target.checked }))}
                />
                <span className="text-xs font-semibold text-slate-800">{label}</span>
              </label>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <label className="font-semibold text-slate-700">
              Default Bandwidth
              <select
                value={schoolPolicy.defaultBandwidthMode || 'low'}
                onChange={(e) => setSchoolPolicy((p: any) => ({ ...p, defaultBandwidthMode: e.target.value }))}
                className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-2 bg-white"
              >
                <option value="audio_only">Audio Only</option>
                <option value="low">Low Bandwidth</option>
                <option value="standard">Standard</option>
              </select>
            </label>
            <label className="font-semibold text-slate-700">
              Min Attendance (min)
              <input
                type="number"
                value={schoolPolicy.minAttendanceMinutes || 15}
                onChange={(e) => setSchoolPolicy((p: any) => ({ ...p, minAttendanceMinutes: Number(e.target.value) }))}
                className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-2"
              />
            </label>
            <label className="font-semibold text-slate-700">
              Max Participants
              <input
                type="number"
                value={schoolPolicy.maxParticipants || 60}
                onChange={(e) => setSchoolPolicy((p: any) => ({ ...p, maxParticipants: Number(e.target.value) }))}
                className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-2"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={handleSaveSchoolPolicy}
            className="min-h-[42px] px-5 rounded-xl bg-blue-700 text-white text-sm font-bold cursor-pointer"
          >
            Save School Policy
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {(tab === 'live' ? liveSessions : tab === 'upcoming' ? upcomingSessions : pastSessions).map(renderSessionCard)}
          </div>
          {(tab === 'live' ? liveSessions : tab === 'upcoming' ? upcomingSessions : pastSessions).length === 0 && (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 py-12 text-center space-y-2">
              <Video className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-600">{t.noClassesYet}</p>
            </div>
          )}

          {effectiveRole === 'parent' && parentData && (parentData.assignments.length > 0 || parentData.attendance.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-blue-700" /> Online Homework Deadlines
                </h3>
                {parentData.assignments.length === 0 ? (
                  <p className="text-xs text-slate-500">No upcoming assignments.</p>
                ) : (
                  parentData.assignments.map((a) => (
                    <div key={a.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">{a.title}</span>
                      <span className="text-amber-700 font-bold">{a.due_date ? String(a.due_date).slice(0, 10) : 'Open'}</span>
                    </div>
                  ))
                )}
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" /> Children’s Attendance Summary
                </h3>
                {parentData.attendance.length === 0 ? (
                  <p className="text-xs text-slate-500">No online attendance recorded yet.</p>
                ) : (
                  parentData.attendance.map((att) => (
                    <div key={att.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">{att.display_name}</span>
                      <span className="uppercase font-bold text-emerald-700">{att.attendance_status} ({Math.round((att.total_duration_seconds || 0) / 60)}m)</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Schedule / Reschedule Modal */}
      {showSchedule && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveSchedule} className="bg-white rounded-2xl max-w-2xl w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">{editingSession ? 'Reschedule Lesson' : t.scheduleClass}</h2>
              <button type="button" onClick={() => setShowSchedule(false)} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="sm:col-span-2 font-semibold text-slate-700">
                Lesson Title
                <input required type="text" value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. Algebra – Linear Equations" className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm" />
              </label>
              <div className="sm:col-span-2">
                <InterrelatedClassPicker
                  classLevels={ctx?.classLevels || []}
                  sections={ctx?.sections || []}
                  selectedLevel={formLevel}
                  selectedClassId={formClassId}
                  selectedSectionId={formSectionId}
                  allowAllClassesOption={true}
                  label="Class, Stream & Level (Nursery / Primary / Secondary)"
                  onSelect={(sel) => {
                    setFormLevel(sel.educationLevelCode);
                    setFormClassId(sel.classLevelId);
                    setFormSectionId(sel.classSectionId);
                    if (sel.educationLevelCode !== formLevel) {
                      setFormSubjectId('');
                    }
                  }}
                />
              </div>
              <label className="sm:col-span-2 font-semibold text-slate-700">
                Subject
                <select value={formSubjectId} onChange={(e) => setFormSubjectId(e.target.value)} className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-2 bg-white">
                  <option value="">General</option>
                  {filteredSubjects.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="font-semibold text-slate-700">
                Start Date & Time
                <input required type="datetime-local" value={formStart} onChange={(e) => setFormStart(e.target.value)} className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-2" />
              </label>
              <label className="font-semibold text-slate-700">
                Duration (minutes)
                <input type="number" min={10} max={240} value={formDuration} onChange={(e) => setFormDuration(Number(e.target.value))} className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-2" />
              </label>
              {!editingSession && (
                <>
                  <label className="font-semibold text-slate-700">
                    Repeat
                    <select value={formRecurrence} onChange={(e) => setFormRecurrence(e.target.value as any)} className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-2 bg-white">
                      <option value="none">One-time</option>
                      <option value="weekly">Weekly Recurring</option>
                    </select>
                  </label>
                  {formRecurrence === 'weekly' && (
                    <label className="font-semibold text-slate-700">
                      Number of Weeks
                      <input type="number" min={2} max={16} value={formWeeks} onChange={(e) => setFormWeeks(Number(e.target.value))} className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-2" />
                    </label>
                  )}
                </>
              )}
              <label className="font-semibold text-slate-700">
                Bandwidth Preset
                <select value={formBandwidth} onChange={(e) => setFormBandwidth(e.target.value as VcBandwidthMode)} className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-2 bg-white">
                  <option value="audio_only">Audio Only (Low Data)</option>
                  <option value="low">Low Bandwidth</option>
                  <option value="standard">Standard Video</option>
                </select>
              </label>
              <label className="font-semibold text-slate-700">
                Language Mode
                <select value={formLangMode} onChange={(e) => setFormLangMode(e.target.value as any)} className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-2 bg-white">
                  <option value="bilingual">Bilingual EN/FR</option>
                  <option value="en">English</option>
                  <option value="fr">Français</option>
                </select>
              </label>
              <label className="sm:col-span-2 font-semibold text-slate-700">
                Lesson Objectives
                <textarea rows={2} value={formObjectives} onChange={(e) => setFormObjectives(e.target.value)} className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2" />
              </label>
              {isTeacherOrAdmin && Array.isArray(ctx?.students) && ctx.students.length > 0 && (
                <div className="sm:col-span-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700">{t.selectStudentsOptional}</span>
                    {formInvitedStudentIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setFormInvitedStudentIds([])}
                        className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                      >
                        {t.allClassStudents}
                      </button>
                    )}
                  </div>
                  <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2 bg-slate-50 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {ctx.students
                      .filter(
                        (st: any) =>
                          (!formSectionId || st.class_section_id === formSectionId) &&
                          (!formClassId || st.class_level_id === formClassId)
                      )
                      .slice(0, 120)
                      .map((st: any) => {
                        const checked = formInvitedStudentIds.includes(st.id);
                        return (
                          <label key={st.id} className="inline-flex items-center gap-1.5 text-[11px] text-slate-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setFormInvitedStudentIds((prev) =>
                                  e.target.checked
                                    ? Array.from(new Set([...prev, st.id]))
                                    : prev.filter((id) => id !== st.id)
                                );
                              }}
                            />
                            <span className="truncate">
                              {st.first_name} {st.last_name}
                              {st.admission_number ? ` (${st.admission_number})` : ''}
                            </span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-3 text-xs">
              {[
                [formWaiting, setFormWaiting, 'Waiting Room'],
                [formChat, setFormChat, 'Enable Chat'],
                [formStudentMic, setFormStudentMic, 'Allow Student Mics'],
                [formStudentCam, setFormStudentCam, 'Allow Student Cameras'],
                [formRecording, setFormRecording, 'Enable Recording'],
                [formNotifyEmail, setFormNotifyEmail, 'Send Email Reminder'],
              ].map(([val, setter, label]: any) => (
                <label key={label} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={val} onChange={(e) => setter(e.target.checked)} />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSchedule(false)} className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={submitting} className="min-h-[42px] px-6 rounded-xl bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
                {editingSession ? 'Save Changes' : 'Schedule Class'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Attendance Modal */}
      {attendanceModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Attendance — {attendanceModal.session.title}</h2>
                <p className="text-xs text-slate-500">Min threshold: {attendanceModal.session.minAttendanceMinutes} min</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadCsv(attendanceModal.session.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                <button type="button" onClick={() => setAttendanceModal(null)} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer"><X className="w-5 h-5" /></button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="p-2">Name</th>
                    <th className="p-2">Role</th>
                    <th className="p-2">Duration</th>
                    <th className="p-2">Reconnects</th>
                    <th className="p-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {attendanceModal.rows.map((r) => (
                    <tr key={r.id} className="border-t border-slate-200">
                      <td className="p-2 font-semibold">{r.display_name}</td>
                      <td className="p-2 uppercase text-slate-500">{r.role_in_room}</td>
                      <td className="p-2">{Math.round((Number(r.total_duration_seconds) || 0) / 60)} min</td>
                      <td className="p-2">{r.reconnect_count || 0}</td>
                      <td className="p-2">
                        <select
                          value={r.attendance_status}
                          onChange={(e) => handleCorrectAttendance(attendanceModal.session.id, r.user_id, e.target.value)}
                          className="border border-slate-300 rounded px-2 py-1 bg-white font-semibold"
                        >
                          <option value="present">Present</option>
                          <option value="late">Late</option>
                          <option value="partial">Partial</option>
                          <option value="absent">Absent</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Join Device Check */}
      {preJoinSession && (
        <PreJoinDeviceCheck
          session={preJoinSession}
          lang={lang}
          requireGuardianConsent={Boolean(ctx?.settings?.requireGuardianConsent && preJoinSession.recordingEnabled)}
          onCancel={() => {
            const canceledDraft = instantDraftId && instantDraftId === preJoinSession.id ? instantDraftId : null;
            setPreJoinSession(null);
            setInstantDraftId(null);
            if (canceledDraft) {
              apiClient
                .post(`/vc/sessions/${canceledDraft}/cancel`, {})
                .then(() => refreshSessionsQuietly())
                .catch(() => {});
            }
          }}
          onConfirmJoin={(settings) => {
            const targetId = preJoinSession.id;
            setPreJoinSession(null);
            setInstantDraftId(null);
            setActiveRoom({ sessionId: targetId, preJoin: settings });
          }}
        />
      )}

      {/* Teacher Local Video/Audio Recorder & Share with Absent Students */}
      {recordingSession && (
        <LocalDeviceRecorder
          sessionId={recordingSession.id}
          sessionTitle={recordingSession.title}
          lang={lang}
          onClose={() => setRecordingSession(null)}
          onUploaded={() => loadAll()}
        />
      )}
    </div>
  );
};
