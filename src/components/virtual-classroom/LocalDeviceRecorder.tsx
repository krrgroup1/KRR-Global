import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  HardDrive,
  Mic,
  Monitor,
  Pause,
  Play,
  Send,
  Square,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';
import type { VcLanguage } from './vcTypes.ts';

type CaptureMode = 'camera_mic' | 'screen_mic' | 'audio_only';

interface AbsentStudent {
  studentId: string;
  userId: string;
  name: string;
  admissionNumber: string;
  status: string;
  guardianPhone: string;
  guardianEmail: string;
}

interface LocalDeviceRecorderProps {
  sessionId: string;
  sessionTitle: string;
  lang: VcLanguage;
  onClose: () => void;
  onUploaded?: () => void;
}

const MAX_CLOUD_UPLOAD_BYTES = 12 * 1024 * 1024; // 12 MB safe inline API limit

function pickSupportedMime(audioOnly: boolean): { mimeType: string; ext: string } {
  const candidates = audioOnly
    ? [
        { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
        { mimeType: 'audio/webm', ext: 'webm' },
        { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
        { mimeType: 'audio/mp4', ext: 'm4a' },
      ]
    : [
        { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
        { mimeType: 'video/webm', ext: 'webm' },
        { mimeType: 'video/mp4', ext: 'mp4' },
      ];
  if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    }
  }
  return audioOnly ? { mimeType: 'audio/webm', ext: 'webm' } : { mimeType: 'video/webm', ext: 'webm' };
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const LocalDeviceRecorder: React.FC<LocalDeviceRecorderProps> = ({
  sessionId,
  sessionTitle,
  lang,
  onClose,
  onUploaded,
}) => {
  const [captureMode, setCaptureMode] = useState<CaptureMode>('screen_mic');
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused' | 'ready'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedBytes, setRecordedBytes] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileExt, setFileExt] = useState('webm');
  const [mimeBase, setMimeBase] = useState('video/webm');
  const [recordingTitle, setRecordingTitle] = useState(`${sessionTitle} - Catch-up Lesson`);
  const [noteForStudents, setNoteForStudents] = useState(
    lang === 'fr'
      ? "Voici l'enregistrement du cours pour les élèves absents. Merci de regarder/écouter et de faire les exercices demandés."
      : 'Here is the recorded lesson for students who missed class. Please watch/listen carefully and complete the assigned exercises.'
  );
  const [shareAsMaterial, setShareAsMaterial] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [downloadedOnce, setDownloadedOnce] = useState(false);

  const [absentStudents, setAbsentStudents] = useState<AbsentStudent[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamsToStopRef = useRef<MediaStream[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const cleanupStreams = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamsToStopRef.current.forEach((s) => s.getTracks().forEach((tr) => tr.stop()));
    streamsToStopRef.current = [];
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (liveVideoRef.current) liveVideoRef.current.srcObject = null;
  };

  useEffect(() => {
    apiClient
      .get(`/vc/sessions/${sessionId}/absent-students`)
      .then((res) => {
        const list: AbsentStudent[] = res?.absentStudents || [];
        setAbsentStudents(list);
        setSelectedUserIds(new Set(list.filter((s) => s.userId).map((s) => s.userId)));
      })
      .catch(() => {});

    return () => {
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      cleanupStreams();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [sessionId]);

  // Revoke previous object URL when replaced
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const startRecording = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setDownloadedOnce(false);

    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        lang === 'fr'
          ? "Votre navigateur ne supporte pas l'enregistrement direct sur l'appareil. Essayez Chrome, Edge ou Firefox."
          : 'Direct device recording is not supported in this browser. Please use Chrome, Edge, or Firefox.'
      );
      return;
    }

    try {
      const mixedTracks: MediaStreamTrack[] = [];
      let previewStream: MediaStream | null = null;
      const audioStreamsToMix: MediaStream[] = [];

      if (captureMode === 'screen_mic') {
        if (!navigator.mediaDevices.getDisplayMedia) {
          throw new Error(
            lang === 'fr'
              ? "Le partage d'écran n'est pas disponible sur cet appareil. Choisissez Caméra + Micro ou Audio seul."
              : 'Screen capture is unavailable on this device/browser. Choose Camera + Mic or Audio Only.'
          );
        }
        const screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { max: 20 } },
          audio: true,
        });
        streamsToStopRef.current.push(screenStream);
        screenStream.getVideoTracks().forEach((tr) => mixedTracks.push(tr));
        if (screenStream.getAudioTracks().length > 0) audioStreamsToMix.push(screenStream);
        previewStream = screenStream;

        // Also capture teacher microphone narration
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: false,
          });
          streamsToStopRef.current.push(micStream);
          audioStreamsToMix.push(micStream);
        } catch {
          // Proceed with screen audio only if mic permission declined
        }
      } else if (captureMode === 'camera_mic') {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { max: 24 } },
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        streamsToStopRef.current.push(camStream);
        camStream.getVideoTracks().forEach((tr) => mixedTracks.push(tr));
        audioStreamsToMix.push(camStream);
        previewStream = camStream;
      } else {
        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: false,
        });
        streamsToStopRef.current.push(micStream);
        audioStreamsToMix.push(micStream);
      }

      // Mix multiple audio sources cleanly (e.g. tab audio + teacher mic)
      if (audioStreamsToMix.length > 1) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const dest = ctx.createMediaStreamDestination();
          audioStreamsToMix.forEach((st) => {
            if (st.getAudioTracks().length > 0) {
              ctx.createMediaStreamSource(st).connect(dest);
            }
          });
          dest.stream.getAudioTracks().forEach((tr) => mixedTracks.push(tr));
        } else {
          audioStreamsToMix[0].getAudioTracks().forEach((tr) => mixedTracks.push(tr));
        }
      } else if (audioStreamsToMix.length === 1) {
        audioStreamsToMix[0].getAudioTracks().forEach((tr) => mixedTracks.push(tr));
      }

      const finalStream = new MediaStream(mixedTracks);
      if (liveVideoRef.current && previewStream) {
        liveVideoRef.current.srcObject = previewStream;
      }

      const picked = pickSupportedMime(captureMode === 'audio_only');
      setFileExt(picked.ext);
      setMimeBase(picked.mimeType.split(';')[0]);

      const recorder = new MediaRecorder(finalStream, {
        mimeType: picked.mimeType,
        videoBitsPerSecond: captureMode === 'audio_only' ? undefined : 900_000,
        audioBitsPerSecond: 96_000,
      });
      recorderRef.current = recorder;
      chunksRef.current = [];
      setRecordedBytes(0);
      setElapsedSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
          setRecordedBytes((prev) => prev + ev.data.size);
        }
      };

      recorder.onstop = () => {
        const baseType = picked.mimeType.split(';')[0];
        const finalBlob = new Blob(chunksRef.current, { type: baseType });
        setBlob(finalBlob);
        setRecordedBytes(finalBlob.size);
        const url = URL.createObjectURL(finalBlob);
        setPreviewUrl(url);
        cleanupStreams();
        setRecState('ready');
      };

      // If teacher stops screen share using browser chrome bar, finish cleanly
      finalStream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      });

      recorder.start(1000);
      setRecState('recording');
      timerRef.current = window.setInterval(() => {
        setElapsedSec((s) => s + 1);
      }, 1000);
    } catch (err: any) {
      cleanupStreams();
      setRecState('idle');
      setErrorMsg(
        err?.name === 'NotAllowedError'
          ? lang === 'fr'
            ? "Permission refusée. Autorisez la caméra/micro ou le partage d'écran dans le navigateur."
            : 'Permission denied. Please allow camera, microphone, or screen sharing in your browser.'
          : err?.message || 'Unable to start local recording.'
      );
    }
  };

  const handlePauseResume = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecState('paused');
    } else if (rec.state === 'paused') {
      rec.resume();
      timerRef.current = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
      setRecState('recording');
    }
  };

  const handleStop = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
  };

  const buildFilename = () => {
    const slug =
      recordingTitle
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 60) || 'lesson_recording';
    const day = new Date().toISOString().slice(0, 10);
    return `${slug}_${day}.${fileExt}`;
  };

  const handleDownloadToDevice = () => {
    if (!blob || !previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = buildFilename();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setDownloadedOnce(true);
    setSuccessMsg(
      lang === 'fr'
        ? `Fichier téléchargé sur votre appareil (${buildFilename()}). Vous pouvez aussi le partager par WhatsApp aux élèves absents !`
        : `Saved directly to your device (${buildFilename()}). You can now send it to absent students on WhatsApp or share it below!`
    );
  };

  const handleDiscard = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setBlob(null);
    setRecordedBytes(0);
    setElapsedSec(0);
    setRecState('idle');
    setSuccessMsg(null);
    setErrorMsg(null);
  };

  const handleUploadAndShare = async () => {
    if (!blob) return;
    if (blob.size > MAX_CLOUD_UPLOAD_BYTES) {
      setErrorMsg(
        lang === 'fr'
          ? `Le fichier (${formatBytes(blob.size)}) dépasse la limite de téléversement direct (12 Mo). Cliquez d'abord sur « Télécharger sur mon appareil », puis partagez-le sur WhatsApp ou Google Drive.`
          : `Recording size (${formatBytes(blob.size)}) exceeds the 12 MB direct portal upload limit. Download it to your device first, then send it via WhatsApp or Google Drive link.`
      );
      return;
    }

    setUploading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const base64Content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const raw = String(reader.result || '');
          resolve(raw.includes(',') ? raw.split(',')[1] : raw);
        };
        reader.onerror = () => reject(new Error('Failed to read recorded file.'));
        reader.readAsDataURL(blob);
      });

      const uploadRes = await apiClient.post(`/vc/sessions/${sessionId}/recordings/upload-local`, {
        title: recordingTitle.trim() || `${sessionTitle} Recording`,
        originalFileName: buildFilename(),
        mimeType: mimeBase,
        base64Content,
        durationSeconds: elapsedSec,
        consentConfirmed: true,
        shareAsMaterial,
        noteForStudents: noteForStudents.trim(),
      });

      const recId = uploadRes?.recording?.id;
      let notifiedCount = 0;
      if (recId) {
        const notifyRes = await apiClient
          .post(`/vc/sessions/${sessionId}/recordings/${recId}/notify-absent`, {
            message: `📹 ${recordingTitle.trim()}: ${noteForStudents.trim()}`,
            recipientUserIds: Array.from(selectedUserIds),
          })
          .catch(() => null);
        notifiedCount = Number(notifyRes?.notifiedCount || 0);
      }

      setSuccessMsg(
        lang === 'fr'
          ? `Enregistrement publié dans le portail et annoncé aux élèves absents (${notifiedCount} notification(s) envoyée(s)).`
          : `Recording uploaded to the lesson portal and shared with absent students (${notifiedCount} portal notification(s) sent).`
      );
      onUploaded?.();
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          'Cloud upload unavailable right now. Please click "Save to My Device" to keep the recording safely on your phone or computer.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleCopyShareMessage = () => {
    const names = absentStudents.slice(0, 15).map((s) => s.name).join(', ');
    const txt = [
      `📹 *${recordingTitle.trim() || sessionTitle}*`,
      noteForStudents.trim(),
      names ? `\nFor absent students: ${names}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    navigator.clipboard?.writeText(txt).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }).catch(() => {});
  };

  const toggleUser = (uid: string) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-[80] bg-slate-950/80 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <HardDrive className="w-5 h-5 text-blue-700" />
              {lang === 'fr' ? 'Enregistrer sur mon appareil' : 'Record Lesson to My Device'}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {sessionTitle} — {lang === 'fr'
                ? 'Sauvegardez la vidéo/audio directement sur votre appareil et envoyez-la aux élèves absents.'
                : 'Save video & audio straight to your phone/laptop and share with students who missed class.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (recState === 'recording' || recState === 'paused') handleStop();
              cleanupStreams();
              onClose();
            }}
            className="p-2 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Mode selector (when idle) */}
          {recState === 'idle' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {([
                ['screen_mic', Monitor, lang === 'fr' ? 'Écran + Micro' : 'Screen + Mic', lang === 'fr' ? 'Diapos, tableau, PDF' : 'Slides, whiteboard, PDF'],
                ['camera_mic', Camera, lang === 'fr' ? 'Caméra + Micro' : 'Camera + Mic', lang === 'fr' ? 'Explication face caméra' : 'Teacher face-to-camera'],
                ['audio_only', Mic, lang === 'fr' ? 'Audio seul' : 'Audio Only', lang === 'fr' ? 'Petit fichier (WhatsApp)' : 'Smallest file (WhatsApp)'],
              ] as const).map(([id, Icon, label, hint]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCaptureMode(id)}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    captureMode === id
                      ? 'bg-blue-50 border-blue-600 ring-2 ring-blue-100'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Icon className={`w-5 h-5 mb-1.5 ${captureMode === id ? 'text-blue-700' : 'text-slate-600'}`} />
                  <div className="text-xs font-bold text-slate-900">{label}</div>
                  <div className="text-[11px] text-slate-500">{hint}</div>
                </button>
              ))}
            </div>
          )}

          {/* Live Capture Viewport */}
          {(recState === 'recording' || recState === 'paused') && (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-slate-900 aspect-video flex items-center justify-center">
                {captureMode !== 'audio_only' ? (
                  <video ref={liveVideoRef} autoPlay playsInline muted className="w-full h-full object-contain" />
                ) : (
                  <div className="text-center text-white space-y-2 p-6">
                    <Mic className={`w-12 h-12 mx-auto ${recState === 'recording' ? 'text-rose-400 animate-pulse' : 'text-amber-400'}`} />
                    <div className="text-sm font-bold">
                      {recState === 'recording' ? 'Recording Voice Lesson...' : 'Recording Paused'}
                    </div>
                  </div>
                )}
                <div className="absolute top-3 left-3 flex items-center gap-2 bg-slate-950/80 text-white px-3 py-1 rounded-full text-xs font-bold">
                  <span className={`w-2.5 h-2.5 rounded-full ${recState === 'recording' ? 'bg-rose-500 animate-pulse' : 'bg-amber-400'}`} />
                  <span>{formatTimer(elapsedSec)}</span>
                  <span className="text-slate-300 font-normal">· {formatBytes(recordedBytes)}</span>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handlePauseResume}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-bold cursor-pointer"
                >
                  {recState === 'recording' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{recState === 'recording' ? 'Pause' : 'Resume'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleStop}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-6 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold shadow cursor-pointer"
                >
                  <Square className="w-4 h-4" />
                  <span>{lang === 'fr' ? 'Arrêter et prévisualiser' : 'Stop & Preview'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Start button */}
          {recState === 'idle' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-500">
                {lang === 'fr'
                  ? "100% local : aucune configuration LiveKit requise pour enregistrer et télécharger sur votre appareil."
                  : 'Works even without LiveKit cloud recording — records directly in your browser and saves to your device.'}
              </p>
              <button
                type="button"
                onClick={startRecording}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 px-6 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold shadow cursor-pointer shrink-0"
              >
                <span className="w-3 h-3 rounded-full bg-white" />
                <span>{lang === 'fr' ? 'Démarrer l’enregistrement' : 'Start Recording'}</span>
              </button>
            </div>
          )}

          {/* Review, Download & Send to Absent Students */}
          {recState === 'ready' && previewUrl && blob && (
            <div className="space-y-4">
              <div className="rounded-xl overflow-hidden bg-slate-900 p-2">
                {captureMode === 'audio_only' ? (
                  <audio src={previewUrl} controls className="w-full" />
                ) : (
                  <video src={previewUrl} controls playsInline className="w-full max-h-64 rounded-lg mx-auto" />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                <span className="font-semibold text-slate-700">
                  Duration: <strong>{formatTimer(elapsedSec)}</strong> · Size: <strong>{formatBytes(blob.size)}</strong> · Format: <strong>.{fileExt}</strong>
                </span>
                <button
                  type="button"
                  onClick={handleDiscard}
                  className="inline-flex items-center gap-1 text-rose-700 font-semibold hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Record Again
                </button>
              </div>

              {/* Primary action: Save directly to teacher's device */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadToDevice}
                  className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold shadow cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{downloadedOnce ? 'Download Again' : lang === 'fr' ? 'Télécharger sur mon appareil' : 'Save to My Device'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyShareMessage}
                  className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-bold cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Copied!' : 'Copy WhatsApp Note'}</span>
                </button>
              </div>

              {/* Send to Absent Students via Portal */}
              <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-blue-950 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-blue-700" />
                    Send to Absent Students ({absentStudents.length})
                  </div>
                  <span className="text-[10px] font-semibold text-blue-800">Direct upload limit: 12 MB</span>
                </div>

                <label className="block text-xs font-semibold text-slate-700">
                  Recording Title
                  <input
                    type="text"
                    value={recordingTitle}
                    onChange={(e) => setRecordingTitle(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Note for Absent Students
                  <textarea
                    rows={2}
                    value={noteForStudents}
                    onChange={(e) => setNoteForStudents(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  />
                </label>

                {absentStudents.length > 0 ? (
                  <div className="max-h-32 overflow-y-auto bg-white border border-blue-100 rounded-lg p-2 space-y-1 text-xs">
                    {absentStudents.map((s) => (
                      <label key={`${s.studentId}_${s.userId}_${s.name}`} className="flex items-center justify-between gap-2 px-1.5 py-1 hover:bg-slate-50 rounded cursor-pointer">
                        <span className="flex items-center gap-2 min-w-0">
                          {s.userId ? (
                            <input
                              type="checkbox"
                              checked={selectedUserIds.has(s.userId)}
                              onChange={() => toggleUser(s.userId)}
                            />
                          ) : (
                            <span className="w-3.5 h-3.5 inline-block rounded bg-slate-200" title="No linked login account; share via WhatsApp" />
                          )}
                          <span className="font-semibold text-slate-800 truncate">{s.name}</span>
                        </span>
                        <span className="text-[10px] uppercase font-bold text-amber-700 shrink-0">
                          {s.status} {s.guardianPhone ? `· ${s.guardianPhone}` : ''}
                        </span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-600">
                    All students on the roster are present or no class roster is linked yet. Uploading will still publish the recording inside this lesson’s Recordings & Materials tabs.
                  </p>
                )}

                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={shareAsMaterial} onChange={(e) => setShareAsMaterial(e.target.checked)} />
                  <span>Also attach in Lesson Materials for easy student replay</span>
                </label>

                <button
                  type="button"
                  disabled={uploading || blob.size > MAX_CLOUD_UPLOAD_BYTES}
                  onClick={handleUploadAndShare}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                >
                  {uploading ? <Upload className="w-4 h-4 animate-bounce" /> : <Send className="w-4 h-4" />}
                  <span>
                    {uploading
                      ? 'Uploading & Notifying...'
                      : blob.size > MAX_CLOUD_UPLOAD_BYTES
                      ? 'File > 12 MB — Save to Device & Share'
                      : 'Upload & Notify Absent Students'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
