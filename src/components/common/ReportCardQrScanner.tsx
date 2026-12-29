import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  FileCheck2,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';

type VerifyMode = 'auto' | 'report_card' | 'receipt';

interface VerificationResponse {
  valid: boolean;
  type?: 'report_card' | 'receipt';
  code?: string;
  workflowStatus?: string;
  approvalStatus?: string;
  error?: string;
  reportCard?: {
    verificationCode: string;
    schoolName?: string;
    studentName: string;
    admissionNumber?: string;
    classLevelName?: string;
    sectionName?: string;
    academicYearName?: string;
    periodName?: string;
    weightedAverage?: number | string;
    classPositionLabel?: string;
    promotionDecision?: string;
    approvedByName?: string;
    approvedAt?: string;
    signaturesApplied?: Array<{ role?: string; name?: string; signedAt?: string }>;
  };
  receipt?: {
    schoolName?: string;
    receiptNumber: string;
    verificationCode?: string;
    invoiceNumber?: string;
    studentName: string;
    admissionNumber?: string;
    amount: number | string;
    currency?: string;
    paymentMethod?: string;
    referenceCode?: string;
    approvedAt?: string;
    verifiedByName?: string;
    duplicatePrintCount?: number;
  };
}

export function extractVerificationCodeClient(rawInput: string): string {
  let value = String(rawInput || '').trim();
  if (!value) return '';
  try {
    value = decodeURIComponent(value).trim();
  } catch {
    // keep raw value
  }
  if (/^https?:\/\//i.test(value) || value.includes('/verify/') || value.includes('code=')) {
    try {
      const parsed = new URL(
        value.startsWith('http') ? value : `https://krrglobal.online${value.startsWith('/') ? '' : '/'}${value}`
      );
      const qCode =
        parsed.searchParams.get('code') ||
        parsed.searchParams.get('verificationCode') ||
        parsed.searchParams.get('receipt');
      if (qCode && qCode.trim()) return qCode.trim().toUpperCase();
      const pathMatch = parsed.pathname.match(/\/verify(?:\/public)?\/([^/?#]+)/i);
      if (pathMatch && pathMatch[1]) return decodeURIComponent(pathMatch[1]).trim().toUpperCase();
    } catch {
      const m = value.match(/(?:code=|\/verify\/)([A-Za-z0-9._-]+)/i);
      if (m && m[1]) return m[1].trim().toUpperCase();
    }
  }
  const embedded = value.match(/\b((?:RPT|RC|REC|VRF|INV)-[A-Za-z0-9-]+)\b/i);
  if (embedded && embedded[1]) return embedded[1].trim().toUpperCase();
  return value.replace(/\s+/g, '').toUpperCase();
}

interface ReportCardQrScannerProps {
  defaultMode?: VerifyMode;
  initialCode?: string;
  compact?: boolean;
  title?: string;
  subtitle?: string;
}

export const ReportCardQrScanner: React.FC<ReportCardQrScannerProps> = ({
  defaultMode = 'auto',
  initialCode = '',
  compact = false,
  title = 'Report Card & Receipt QR Verification Scanner',
  subtitle = 'Scan a live QR code with your phone or webcam, upload a screenshot/photo, or paste a verification code or URL.',
}) => {
  const [mode, setMode] = useState<VerifyMode>(defaultMode);
  const [codeInput, setCodeInput] = useState<string>(initialCode);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [result, setResult] = useState<VerificationResponse | null>(null);
  const [scanError, setScanError] = useState<string>('');
  const [lastScannedRaw, setLastScannedRaw] = useState<string>('');

  // Camera state
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraCaptureInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const runVerification = useCallback(
    async (rawValue: string) => {
      const cleaned = extractVerificationCodeClient(rawValue);
      if (!cleaned) {
        setResult({ valid: false, error: 'Please scan a QR code or enter a valid verification code.' });
        return;
      }
      setVerifying(true);
      setScanError('');
      setCodeInput(cleaned);

      // Determine lookup target(s)
      const looksLikeReceipt =
        mode === 'receipt' ||
        (mode === 'auto' &&
          (/receipt|rec-|vrf-|inv-/i.test(rawValue) || /^(REC|VRF|INV)-/i.test(cleaned)));
      const endpoints: Array<{ kind: 'report_card' | 'receipt'; url: string }> =
        mode === 'report_card'
          ? [{ kind: 'report_card', url: `/report-cards/verify-public?code=${encodeURIComponent(cleaned)}` }]
          : mode === 'receipt'
          ? [{ kind: 'receipt', url: `/finance/receipts/verify-public?code=${encodeURIComponent(cleaned)}` }]
          : looksLikeReceipt
          ? [
              { kind: 'receipt', url: `/finance/receipts/verify-public?code=${encodeURIComponent(cleaned)}` },
              { kind: 'report_card', url: `/report-cards/verify-public?code=${encodeURIComponent(cleaned)}` },
            ]
          : [
              { kind: 'report_card', url: `/report-cards/verify-public?code=${encodeURIComponent(cleaned)}` },
              { kind: 'receipt', url: `/finance/receipts/verify-public?code=${encodeURIComponent(cleaned)}` },
            ];

      try {
        let lastErrorMsg = '';
        let lastStatusRes: VerificationResponse | null = null;
        for (const ep of endpoints) {
          try {
            const res = await apiClient.get<VerificationResponse>(ep.url);
            if (res?.valid) {
              setResult({ ...res, type: ep.kind, code: cleaned });
              return;
            }
            lastStatusRes = { ...res, type: ep.kind, code: cleaned };
          } catch (err: any) {
            const status = err?.status;
            const msg = err?.data?.error || err?.message || 'Verification lookup failed.';
            if (status === 409) {
              // Document exists in DB but not approved/released yet — surface immediately!
              setResult({
                valid: false,
                type: ep.kind,
                code: cleaned,
                workflowStatus: err?.data?.workflowStatus,
                approvalStatus: err?.data?.approvalStatus,
                error: msg,
              });
              return;
            }
            lastErrorMsg = msg;
            if (status === 503 || status === 500) {
              break;
            }
          }
        }
        setResult(
          lastStatusRes || {
            valid: false,
            code: cleaned,
            error:
              lastErrorMsg ||
              `No approved official report card or receipt found matching "${cleaned}".`,
          }
        );
      } finally {
        setVerifying(false);
      }
    },
    [mode]
  );

  // Auto-verify initialCode passed via URL query string (?code=...)
  useEffect(() => {
    if (initialCode && initialCode.trim()) {
      void runVerification(initialCode);
    }
  }, [initialCode]); // eslint-disable-line react-hooks/exhaustive-deps

  const startCamera = useCallback(
    async (requestedFacing: 'environment' | 'user' = facingMode) => {
      stopCamera();
      setScanError('');
      setLastScannedRaw('');
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setScanError(
          'Live camera scanning is not available in this browser context. Use "Upload QR Photo" or paste the code below.'
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        setCameraActive(true);
        setFacingMode(requestedFacing);

        const attachAndScan = () => {
          const video = videoRef.current;
          if (!video) {
            rafRef.current = requestAnimationFrame(attachAndScan);
            return;
          }
          video.srcObject = stream;
          video.setAttribute('playsinline', 'true');
          video.muted = true;
          video.play().catch(() => {});

          const tick = () => {
            if (!streamRef.current || !videoRef.current) return;
            const v = videoRef.current;
            if (v.readyState >= v.HAVE_ENOUGH_DATA && v.videoWidth > 0 && v.videoHeight > 0) {
              const canvas = canvasRef.current || document.createElement('canvas');
              if (!canvasRef.current) canvasRef.current = canvas;
              const targetW = Math.min(v.videoWidth, 800);
              const scale = targetW / v.videoWidth;
              canvas.width = targetW;
              canvas.height = Math.round(v.videoHeight * scale);
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: 'attemptBoth',
                });
                if (decoded && decoded.data && decoded.data.trim()) {
                  const found = decoded.data.trim();
                  setLastScannedRaw(found);
                  stopCamera();
                  void runVerification(found);
                  return;
                }
              }
            }
            rafRef.current = requestAnimationFrame(tick);
          };
          rafRef.current = requestAnimationFrame(tick);
        };
        attachAndScan();
      } catch (err: any) {
        stopCamera();
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setScanError(
            'Camera access is blocked by your browser or embedded frame permissions. Allow camera permission in your browser site settings and tap Scan again — or use "Take QR Photo" / "Upload QR Photo" below.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setScanError('No camera was detected on this device. Upload a QR photo/screenshot or enter the code manually.');
        } else {
          setScanError(
            `Could not start camera (${err?.message || 'unknown error'}). You can upload a QR image or type the code directly.`
          );
        }
      }
    },
    [facingMode, runVerification, stopCamera]
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError('');
    setLastScannedRaw('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Unsupported image format. Use PNG, JPG, or WEBP.'));
        el.src = dataUrl;
      });
      const canvas = document.createElement('canvas');
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas decoding unavailable in this browser.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
        inversionAttempts: 'attemptBoth',
      });
      if (!decoded || !decoded.data) {
        setScanError(
          'No QR code could be read from this image. Try cropping closer to the QR square with good lighting and contrast.'
        );
        return;
      }
      setLastScannedRaw(decoded.data.trim());
      await runVerification(decoded.data.trim());
    } catch (err: any) {
      setScanError(err?.message || 'Unable to decode QR code from the uploaded image.');
    }
  };

  return (
    <div className={`rounded-2xl border border-slate-200 bg-white ${compact ? 'p-4 sm:p-5' : 'p-5 sm:p-7'} space-y-5`}>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-base sm:text-lg font-bold text-slate-950 flex items-center gap-2">
            <QrCode className="w-5 h-5 text-blue-700 shrink-0" />
            <span>{title}</span>
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-2xl">{subtitle}</p>
        </div>
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 self-start shrink-0">
          {(
            [
              { id: 'auto', label: 'Auto' },
              { id: 'report_card', label: 'Report Card' },
              { id: 'receipt', label: 'Fee Receipt' },
            ] as Array<{ id: VerifyMode; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                mode === item.id ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Action buttons: Live Camera + Take QR Photo + Upload QR Photo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {!cameraActive ? (
          <button
            type="button"
            onClick={() => void startCamera(facingMode)}
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white px-4 py-3 text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Camera className="w-4 h-4 shrink-0" />
            Live Camera Scan
          </button>
        ) : (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={stopCamera}
              className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-3 text-xs sm:text-sm font-bold cursor-pointer"
            >
              <CameraOff className="w-4 h-4 shrink-0" />
              Stop Camera
            </button>
            <button
              type="button"
              onClick={() => void startCamera(facingMode === 'environment' ? 'user' : 'environment')}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-3 text-xs font-semibold text-slate-800 cursor-pointer"
              title="Switch front/rear camera"
            >
              <RefreshCw className="w-4 h-4" />
              Flip
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => cameraCaptureInputRef.current?.click()}
          className="flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-900 px-4 py-3 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
        >
          <Camera className="w-4 h-4 text-blue-700 shrink-0" />
          Take QR Photo
        </button>
        <input
          ref={cameraCaptureInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => void handleFileUpload(e)}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-900 px-4 py-3 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
        >
          <Upload className="w-4 h-4 text-blue-700 shrink-0" />
          Upload QR Photo
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/*"
          className="hidden"
          onChange={(e) => void handleFileUpload(e)}
        />
      </div>

      {/* Live Camera Viewport */}
      {cameraActive && (
        <div className="relative overflow-hidden rounded-2xl bg-slate-950 border border-slate-800 aspect-[4/3] max-h-96 w-full flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="w-full h-full object-cover"
          />
          <canvas ref={canvasRef} className="hidden" />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-52 h-52 sm:w-64 sm:h-64 rounded-2xl border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] relative">
              <span className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold text-white bg-slate-900/80 px-2.5 py-1 rounded-full">
                Align QR code inside frame
              </span>
            </div>
          </div>
        </div>
      )}

      {scanError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{scanError}</span>
          </div>
          <button
            type="button"
            onClick={() => void startCamera(facingMode)}
            className="shrink-0 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 px-3 py-1.5 text-[11px] font-bold text-amber-900 cursor-pointer"
          >
            Retry Camera
          </button>
        </div>
      )}

      {/* Manual Code / URL Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runVerification(codeInput);
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="Paste verification code (e.g. RPT-2026-...) or scanned QR link"
            className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <button
          type="submit"
          disabled={verifying}
          className="rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 px-5 py-2.5 text-xs sm:text-sm font-bold text-white flex items-center justify-center gap-2 cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4" />
          {verifying ? 'Checking…' : 'Verify Document'}
        </button>
      </form>

      {lastScannedRaw && (
        <p className="text-[11px] text-slate-500 font-mono truncate">
          Scanned payload: {lastScannedRaw}
        </p>
      )}

      {/* Verification Result Display */}
      {result && (
        <div
          className={`rounded-2xl border p-4 sm:p-5 text-xs sm:text-sm space-y-3 ${
            result.valid
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : result.workflowStatus || result.approvalStatus
              ? 'border-amber-200 bg-amber-50 text-amber-950'
              : 'border-rose-200 bg-rose-50 text-rose-950'
          }`}
        >
          {result.valid && result.reportCard && (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-sm sm:text-base flex items-center gap-2">
                    Authentic Approved Official Report Card
                  </p>
                  <p className="text-xs text-emerald-800 font-mono mt-0.5">
                    Code: {result.reportCard.verificationCode}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white/80 rounded-xl p-3.5 border border-emerald-200 text-xs">
                <div>
                  <span className="text-slate-500 block">Student</span>
                  <strong className="text-slate-950">{result.reportCard.studentName}</strong>
                  {result.reportCard.admissionNumber && (
                    <span className="text-slate-500 ml-1">({result.reportCard.admissionNumber})</span>
                  )}
                </div>
                <div>
                  <span className="text-slate-500 block">School</span>
                  <strong className="text-slate-950">{result.reportCard.schoolName || 'Registered School'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Class & Period</span>
                  <strong className="text-slate-950">
                    {[result.reportCard.classLevelName, result.reportCard.sectionName, result.reportCard.periodName]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Academic Year</span>
                  <strong className="text-slate-950">{result.reportCard.academicYearName || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Weighted Average</span>
                  <strong className="text-slate-950 tabular-nums">
                    {result.reportCard.weightedAverage ?? '—'}
                    {result.reportCard.classPositionLabel ? ` · Rank ${result.reportCard.classPositionLabel}` : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Promotion Decision</span>
                  <strong className="text-slate-950">{result.reportCard.promotionDecision || 'Standard Release'}</strong>
                </div>
                <div className="sm:col-span-2 pt-2 border-t border-emerald-100 flex items-center gap-2 text-slate-700">
                  <FileCheck2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Approved by <strong>{result.reportCard.approvedByName || 'Authorized School Official'}</strong>
                    {result.reportCard.approvedAt ? ` on ${String(result.reportCard.approvedAt).slice(0, 10)}` : ''}
                  </span>
                </div>
              </div>
            </div>
          )}

          {result.valid && result.receipt && (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-sm sm:text-base flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-emerald-700" />
                    Authentic Approved Official Fee Receipt
                  </p>
                  <p className="text-xs text-emerald-800 font-mono mt-0.5">
                    Receipt #{result.receipt.receiptNumber}
                    {result.receipt.verificationCode ? ` · Code: ${result.receipt.verificationCode}` : ''}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white/80 rounded-xl p-3.5 border border-emerald-200 text-xs">
                <div>
                  <span className="text-slate-500 block">Student</span>
                  <strong className="text-slate-950">{result.receipt.studentName}</strong>
                  {result.receipt.admissionNumber && (
                    <span className="text-slate-500 ml-1">({result.receipt.admissionNumber})</span>
                  )}
                </div>
                <div>
                  <span className="text-slate-500 block">School</span>
                  <strong className="text-slate-950">{result.receipt.schoolName || 'Registered School'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Amount Paid</span>
                  <strong className="text-slate-950 tabular-nums">
                    {Number(result.receipt.amount || 0).toLocaleString()} {result.receipt.currency || 'XAF'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Payment Method</span>
                  <strong className="text-slate-950 uppercase">{result.receipt.paymentMethod || 'Official Payment'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Invoice / Reference</span>
                  <strong className="text-slate-950 font-mono">
                    {result.receipt.invoiceNumber || '—'}
                    {result.receipt.referenceCode ? ` / ${result.receipt.referenceCode}` : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Verified By</span>
                  <strong className="text-slate-950">
                    {result.receipt.verifiedByName || 'Bursary Office'}
                    {result.receipt.approvedAt ? ` (${String(result.receipt.approvedAt).slice(0, 10)})` : ''}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {!result.valid && (
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  result.workflowStatus || result.approvalStatus ? 'text-amber-600' : 'text-rose-600'
                }`}
              />
              <div className="space-y-1">
                <p className="font-bold">
                  {result.workflowStatus || result.approvalStatus
                    ? 'Document Found — Pending Official Approval'
                    : 'Verification Not Confirmed'}
                </p>
                <p className="text-xs leading-relaxed">{result.error}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
