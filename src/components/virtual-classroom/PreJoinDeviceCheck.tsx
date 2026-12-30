import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Volume2,
  Wifi,
  AlertTriangle,
  ShieldCheck,
  X,
} from 'lucide-react';
import { VC_LABELS, getLevelTheme, type VcBandwidthMode, type VcLanguage, type VcSession } from './vcTypes.ts';

export interface PreJoinSettings {
  audioEnabled: boolean;
  videoEnabled: boolean;
  audioDeviceId: string;
  videoDeviceId: string;
  speakerDeviceId: string;
  noiseSuppression: boolean;
  bandwidthMode: VcBandwidthMode;
  guardianConsentConfirmed: boolean;
}

interface PreJoinDeviceCheckProps {
  session: VcSession;
  lang: VcLanguage;
  requireGuardianConsent: boolean;
  onCancel: () => void;
  onConfirmJoin: (settings: PreJoinSettings) => void;
}

export const PreJoinDeviceCheck: React.FC<PreJoinDeviceCheckProps> = ({
  session,
  lang,
  requireGuardianConsent,
  onCancel,
  onConfirmJoin,
}) => {
  const t = VC_LABELS[lang];
  const levelTheme = getLevelTheme(session.educationLevelCode);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(session.bandwidthMode !== 'audio_only');
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [bandwidthMode, setBandwidthMode] = useState<VcBandwidthMode>(session.bandwidthMode || 'low');
  const [guardianConsent, setGuardianConsent] = useState(!requireGuardianConsent);
  const [audioLevel, setAudioLevel] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [videoInputs, setVideoInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [audioDeviceId, setAudioDeviceId] = useState('');
  const [videoDeviceId, setVideoDeviceId] = useState('');
  const [speakerDeviceId, setSpeakerDeviceId] = useState('');

  const stopTracks = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let mounted = true;
    const startPreview = async () => {
      stopTracks();
      setMediaError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError(
          lang === 'fr'
            ? "Votre navigateur ne supporte pas l'accès direct caméra/micro. Vous pouvez toujours rejoindre en mode écoute/chat."
            : 'Browser media access is unavailable. You can still join to listen, view the whiteboard, and chat.'
        );
        return;
      }

      if (!audioEnabled && !videoEnabled) return;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: audioEnabled
            ? {
                deviceId: audioDeviceId ? { exact: audioDeviceId } : undefined,
                noiseSuppression,
                echoCancellation: true,
              }
            : false,
          video:
            videoEnabled && bandwidthMode !== 'audio_only'
              ? {
                  deviceId: videoDeviceId ? { exact: videoDeviceId } : undefined,
                  width: { ideal: bandwidthMode === 'low' ? 426 : 960 },
                  height: { ideal: bandwidthMode === 'low' ? 240 : 540 },
                  frameRate: { max: bandwidthMode === 'low' ? 15 : 24 },
                }
              : false,
        });
        if (!mounted) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        // Refresh device labels after permission granted
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (mounted) {
          setAudioInputs(devices.filter((d) => d.kind === 'audioinput'));
          setVideoInputs(devices.filter((d) => d.kind === 'videoinput'));
          setAudioOutputs(devices.filter((d) => d.kind === 'audiooutput'));
        }

        // Real live audio level meter
        if (audioEnabled && stream.getAudioTracks().length > 0) {
          const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            const src = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            src.connect(analyser);
            const data = new Uint8Array(analyser.frequencyBinCount);
            const tick = () => {
              if (!mounted || !streamRef.current) {
                ctx.close().catch(() => {});
                return;
              }
              analyser.getByteFrequencyData(data);
              const avg = data.reduce((a, b) => a + b, 0) / data.length;
              setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
              rafRef.current = requestAnimationFrame(tick);
            };
            tick();
          }
        }
      } catch (err: any) {
        if (mounted) {
          setMediaError(
            err?.name === 'NotAllowedError'
              ? lang === 'fr'
                ? "Autorisation caméra/micro refusée. Autorisez l'accès dans votre navigateur ou rejoignez en mode audio seul."
                : 'Camera or microphone permission was denied. Allow access in browser settings or join as listener.'
              : err?.message || 'Unable to preview camera/microphone.'
          );
        }
      }
    };

    startPreview();
    return () => {
      mounted = false;
      stopTracks();
    };
  }, [audioEnabled, videoEnabled, audioDeviceId, videoDeviceId, noiseSuppression, bandwidthMode]);

  const handleJoin = () => {
    stopTracks();
    onConfirmJoin({
      audioEnabled,
      videoEnabled: videoEnabled && bandwidthMode !== 'audio_only',
      audioDeviceId,
      videoDeviceId,
      speakerDeviceId,
      noiseSuppression,
      bandwidthMode,
      guardianConsentConfirmed: guardianConsent,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${levelTheme.badge}`}>
                {lang === 'fr' ? levelTheme.labelFr : levelTheme.labelEn}
              </span>
              <span className="text-xs text-slate-500">{session.subjectName || 'Online Lesson'}</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-1">{t.preJoinTitle}</h2>
            <p className="text-xs text-slate-600">{session.title} · {session.teacherName}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopTracks();
              onCancel();
            }}
            className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Real camera preview */}
          <div className="relative rounded-xl bg-slate-900 aspect-video overflow-hidden flex items-center justify-center">
            {videoEnabled && bandwidthMode !== 'audio_only' ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover scale-x-[-1]"
              />
            ) : (
              <div className="text-center text-slate-300 space-y-2 p-4">
                <CameraOff className="w-10 h-10 mx-auto text-slate-500" />
                <div className="text-sm font-semibold">
                  {bandwidthMode === 'audio_only' ? t.audioOnly : t.camOff}
                </div>
              </div>
            )}

            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAudioEnabled((v) => !v)}
                className={`inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full text-xs font-bold shadow cursor-pointer ${
                  audioEnabled ? 'bg-slate-900/90 text-white border border-slate-600' : 'bg-rose-600 text-white'
                }`}
              >
                {audioEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                <span>{audioEnabled ? t.micOn : t.micOff}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (bandwidthMode === 'audio_only') setBandwidthMode('low');
                  setVideoEnabled((v) => !v);
                }}
                className={`inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full text-xs font-bold shadow cursor-pointer ${
                  videoEnabled && bandwidthMode !== 'audio_only'
                    ? 'bg-slate-900/90 text-white border border-slate-600'
                    : 'bg-rose-600 text-white'
                }`}
              >
                {videoEnabled && bandwidthMode !== 'audio_only' ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                <span>{videoEnabled && bandwidthMode !== 'audio_only' ? t.camOn : t.camOff}</span>
              </button>
            </div>
          </div>

          {mediaError && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{mediaError}</span>
            </div>
          )}

          {/* Live mic level */}
          <div className="flex items-center gap-3 text-xs text-slate-700">
            <Volume2 className="w-4 h-4 text-blue-700 shrink-0" />
            <div className="flex-1 h-2.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-75"
                style={{ width: `${audioEnabled ? audioLevel : 0}%` }}
              />
            </div>
            <label className="inline-flex items-center gap-1.5 shrink-0 cursor-pointer">
              <input
                type="checkbox"
                checked={noiseSuppression}
                onChange={(e) => setNoiseSuppression(e.target.checked)}
              />
              <span>{lang === 'fr' ? 'Réduction bruit' : 'Noise suppression'}</span>
            </label>
          </div>

          {/* Device selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Microphone</label>
              <select
                value={audioDeviceId}
                onChange={(e) => setAudioDeviceId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Default Mic</option>
                {audioInputs.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone'}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Camera</label>
              <select
                value={videoDeviceId}
                onChange={(e) => setVideoDeviceId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Default Camera</option>
                {videoInputs.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>{d.label || 'Camera'}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Speakers</label>
              <select
                value={speakerDeviceId}
                onChange={(e) => setSpeakerDeviceId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Default Output</option>
                {audioOutputs.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>{d.label || 'Speaker'}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Bandwidth mode (Cameroon optimization) */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Wifi className="w-4 h-4 text-blue-700" />
              <span>{lang === 'fr' ? 'Qualité vidéo / Mode données Cameroun' : 'Network & Data Mode (Low-Bandwidth Ready)'}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {([
                ['audio_only', t.audioOnly],
                ['low', t.lowBandwidth],
                ['standard', t.standardVideo],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setBandwidthMode(mode);
                    if (mode === 'audio_only') setVideoEnabled(false);
                  }}
                  className={`min-h-[38px] px-2 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                    bandwidthMode === mode
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {requireGuardianConsent && (
            <label className="flex items-start gap-2.5 p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-950 cursor-pointer">
              <input
                type="checkbox"
                checked={guardianConsent}
                onChange={(e) => setGuardianConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <ShieldCheck className="w-3.5 h-3.5 inline mr-1 text-blue-700" />
                {lang === 'fr'
                  ? "Je confirme le consentement du participant ou du parent/tuteur pour ce cours potentiellement enregistré."
                  : 'I confirm participant or parent/guardian consent to participate in this session (recording may be active if authorized).'}
              </span>
            </label>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                stopTracks();
                onCancel();
              }}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={requireGuardianConsent && !guardianConsent}
              onClick={handleJoin}
              className={`min-h-[44px] px-6 rounded-xl text-sm font-bold text-white shadow cursor-pointer disabled:opacity-50 ${levelTheme.accent}`}
            >
              {t.joinNowBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
