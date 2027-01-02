import React, { useEffect, useState } from 'react';
import { X, Printer, Download, ShieldCheck, Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { QrCodeSvg } from './QrCodeSvg';
import { apiClient, downloadPdfFromApi, getConfiguredApiBaseUrl } from '../../services/api/apiClient';
import { downloadApiBlob } from '../../utils/documentExport';
import { useTenant } from '../../context/TenantContext';
import { formatMoney } from '../../utils/currency';
import {
  ReportCardDocument,
  ReportCardPrintLayout,
  ReportCardPDFGenerator,
  type ReportCardDisplayLang,
} from '../reportcards';

interface ReceiptModalProps {
  payment: any;
  schoolName?: string;
  schoolMotto?: string;
  schoolLogoUrl?: string;
  schoolContact?: string;
  onClose: () => void;
  onPrintedCountUpdated?: (paymentId: string, nextCount: number) => void;
}

export const OfficialReceiptModal: React.FC<ReceiptModalProps> = ({
  payment,
  schoolName = 'Official School',
  schoolMotto = 'Excellence in Leadership & Discovery',
  schoolLogoUrl,
  schoolContact,
  onClose,
  onPrintedCountUpdated,
}) => {
  const [printCount, setPrintCount] = useState<number>(Number(payment?.duplicate_print_count || 0));
  const [printing, setPrinting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingDocx, setDownloadingDocx] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  if (!payment) return null;
  const isApproved = payment.approval_status === 'approved';
  const isRejected = payment.approval_status === 'rejected';
  const isReversalOrRefund = payment.entry_type === 'reversal' || payment.entry_type === 'refund';

  let tpl: any = {};
  try {
    tpl = payment.receipt_template_snapshot_json
      ? typeof payment.receipt_template_snapshot_json === 'string'
        ? JSON.parse(payment.receipt_template_snapshot_json)
        : payment.receipt_template_snapshot_json
      : {};
  } catch {
    tpl = {};
  }

  const primaryColor = tpl.primary_color || '#1e3a8a';
  const isFr = tpl.language === 'fr' || payment.system_language === 'fr';
  const verifyUrl = `${getConfiguredApiBaseUrl()}/finance/receipts/verify/${encodeURIComponent(
    payment.verification_code || payment.receipt_number
  )}`;
  const safeNum = String(payment.receipt_number || 'receipt').replace(/[^a-zA-Z0-9._-]/g, '-');

  const handleDownloadPdf = async () => {
    setDownloadError(null);
    setDownloadingPdf(true);
    try {
      if (isApproved || isReversalOrRefund) {
        await downloadPdfFromApi(`/finance/payments/${payment.id}/receipt.pdf`, `Receipt-${safeNum}.pdf`, {
          requiresAuth: true,
        });
        const next = printCount + 1;
        setPrintCount(next);
        if (onPrintedCountUpdated) onPrintedCountUpdated(payment.id, next);
      } else {
        await downloadApiBlob(`/finance/payments/${payment.id}/acknowledgement.pdf`, {
          method: 'GET',
          fallbackFilename: `Acknowledgement-${safeNum}.pdf`,
        });
      }
    } catch (err: any) {
      setDownloadError(err?.message || 'Unable to download PDF right now.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleDownloadDocx = async () => {
    setDownloadError(null);
    setDownloadingDocx(true);
    try {
      if (isApproved || isReversalOrRefund) {
        await downloadApiBlob(`/finance/payments/${payment.id}/receipt.docx`, {
          method: 'GET',
          fallbackFilename: `Receipt-${safeNum}.docx`,
        });
        const next = printCount + 1;
        setPrintCount(next);
        if (onPrintedCountUpdated) onPrintedCountUpdated(payment.id, next);
      } else {
        await downloadApiBlob(`/finance/payments/${payment.id}/acknowledgement.docx`, {
          method: 'GET',
          fallbackFilename: `Acknowledgement-${safeNum}.docx`,
        });
      }
    } catch (err: any) {
      setDownloadError(err?.message || 'Unable to download Word document right now.');
    } finally {
      setDownloadingDocx(false);
    }
  };

  const handlePrint = async () => {
    if (!isApproved) return;
    setPrinting(true);
    try {
      const res = await apiClient.post(`/finance/payments/${payment.id}/mark-printed`);
      const next = Number(res.duplicatePrintCount || printCount + 1);
      setPrintCount(next);
      if (onPrintedCountUpdated) onPrintedCountUpdated(payment.id, next);
      setTimeout(() => window.print(), 150);
    } catch {
      window.print();
    } finally {
      setPrinting(false);
    }
  };

  const copyBadge =
    printCount === 0
      ? isFr
        ? 'ORIGINAL OFFICIEL'
        : 'OFFICIAL ORIGINAL RECEIPT'
      : printCount === 1
        ? isFr
          ? 'ORIGINAL ÉMIS (1 IMPRESSION)'
          : 'ISSUED ORIGINAL (1 PRINT)'
        : isFr
          ? `DUPLICATA #${printCount - 1}`
          : `DUPLICATE COPY #${printCount - 1}`;

  const hasPrevBal = payment.previous_balance !== null && payment.previous_balance !== undefined;
  const hasRemBal = payment.remaining_balance !== null && payment.remaining_balance !== undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50 print:hidden">
          <div className="flex items-center gap-2.5">
            {isApproved ? (
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
            ) : isRejected ? (
              <AlertTriangle className="h-5 w-5 text-rose-600" />
            ) : (
              <Clock className="h-5 w-5 text-amber-600" />
            )}
            <h3 className="text-base font-bold text-slate-900">
              {isApproved
                ? isFr
                  ? 'Reçu Officiel Sécurisé des Frais Scolaires'
                  : 'Official Tamper-Evident Fee Receipt'
                : 'Payment Acknowledgement (Pending Bursar Verification)'}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer ${
                isApproved || isReversalOrRefund ? 'bg-blue-700 hover:bg-blue-800' : 'bg-amber-700 hover:bg-amber-800'
              }`}
            >
              <Download className="h-3.5 w-3.5" />
              {downloadingPdf
                ? 'Generating...'
                : isApproved || isReversalOrRefund
                  ? 'PDF Receipt'
                  : 'Ack PDF'}
            </button>
            <button
              onClick={handleDownloadDocx}
              disabled={downloadingDocx}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer ${
                isApproved || isReversalOrRefund ? 'bg-sky-700 hover:bg-sky-800' : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              <Download className="h-3.5 w-3.5" />
              {downloadingDocx
                ? 'Generating...'
                : isApproved || isReversalOrRefund
                  ? 'Word (.docx)'
                  : 'Ack Word'}
            </button>
            {(isApproved || isReversalOrRefund) && (
              <button
                onClick={handlePrint}
                disabled={printing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                {printing ? 'Logging...' : 'Print'}
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-6 space-y-5">
          {downloadError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
              {downloadError}
            </div>
          )}
          {!isApproved && (
            <div
              className={`rounded-xl border p-4 text-xs ${
                isRejected
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <p className="font-bold uppercase tracking-wide">
                {isRejected ? 'Submission Rejected by Bursar' : 'Awaiting Bursar Verification — Not an Official Receipt'}
              </p>
              <p className="mt-1">
                {isRejected
                  ? `Reason: ${payment.rejection_reason || 'Reference could not be verified.'}`
                  : 'Your Mobile Money / payment reference has been logged for Bursar confirmation. Your invoice balance and official QR receipt will unlock automatically once verified.'}
              </p>
            </div>
          )}

          <div className="relative rounded-xl border-2 p-6 bg-white" style={{ borderColor: primaryColor }}>
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-start gap-3">
                {tpl.show_logo !== 0 && schoolLogoUrl && (
                  <img src={schoolLogoUrl} alt={schoolName} className="w-12 h-12 rounded-lg object-contain border border-slate-200 p-0.5" />
                )}
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest" style={{ color: primaryColor }}>
                    {schoolName}
                  </p>
                  {tpl.show_motto !== 0 && <p className="text-xs text-slate-500 mt-0.5">{schoolMotto}</p>}
                  {tpl.show_contacts !== 0 && schoolContact && (
                    <p className="text-[11px] text-slate-500">{schoolContact}</p>
                  )}
                  <h4 className="text-base font-extrabold text-slate-900 mt-2">
                    {isReversalOrRefund
                      ? `OFFICIAL ${String(payment.entry_type).toUpperCase()} VOUCHER`
                      : isApproved
                        ? tpl.receipt_title || (isFr ? 'REÇU OFFICIEL DE PAIEMENT DES FRAIS SCOLAIRES' : 'OFFICIAL SCHOOL FEE PAYMENT RECEIPT')
                        : 'PAYMENT ACKNOWLEDGEMENT SLIP'}
                  </h4>
                  {tpl.header_text && <p className="text-[11px] text-slate-500">{tpl.header_text}</p>}
                </div>
              </div>
              <div className="text-right shrink-0">
                <span
                  className={`inline-block rounded px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                    isApproved
                      ? printCount > 1
                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                        : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                      : 'bg-slate-100 text-slate-700 border border-slate-300'
                  }`}
                >
                  {isApproved ? copyBadge : 'UNVERIFIED ACKNOWLEDGEMENT'}
                </span>
                <p className="text-xs font-mono font-bold text-slate-800 mt-2">
                  No: {payment.receipt_number}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Date: {String(payment.approved_at || payment.created_at || '').slice(0, 10)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 py-4 text-xs border-b border-slate-200">
              <div>
                <p className="text-slate-500 uppercase font-semibold text-[10px]">
                  {isFr ? 'Élève / Étudiant' : 'Student Details'}
                </p>
                <p className="font-bold text-slate-900 text-sm mt-0.5">{payment.student_name || payment.student_id}</p>
                {payment.admission_number && (
                  <p className="text-slate-500 font-mono text-[11px]">Adm #: {payment.admission_number}</p>
                )}
                <p className="text-slate-600 text-[11px] mt-0.5">
                  {payment.class_level_name || ''} {payment.class_section_name ? `(${payment.class_section_name})` : ''}
                </p>
                {(payment.education_system_name || payment.programme_name || payment.trade_name) && (
                  <p className="text-slate-500 text-[11px]">
                    {[payment.education_system_name, payment.programme_name, payment.trade_code ? `${payment.trade_code} — ${payment.trade_name}` : payment.academic_section_name]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
              <div>
                <p className="text-slate-500 uppercase font-semibold text-[10px]">
                  {isFr ? 'Catégorie & Canal de Paiement' : 'Fee Category & Payment Channel'}
                </p>
                <p className="font-bold text-slate-900 mt-0.5">
                  {payment.fee_category_label || payment.invoice_description || 'School Tuition & Fees'}
                </p>
                <p className="text-slate-600 text-[11px] font-mono">
                  Invoice: {payment.invoice_number || payment.invoice_id}
                </p>
                <p className="text-slate-600 uppercase text-[11px]">
                  {payment.payment_method} {payment.reference_code ? `• Ref: ${payment.reference_code}` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between py-4 border-b border-slate-200 gap-4">
              <div className="space-y-1.5 flex-1">
                <p className="text-[10px] font-semibold uppercase text-slate-500">
                  {isFr ? 'Montant Payé' : 'Amount Paid'}
                </p>
                <p className="text-2xl font-black text-slate-900 tabular-nums">
                  {formatMoney(payment.amount, { currencyCode: payment.currency })}
                </p>
                {(hasPrevBal || hasRemBal) && (
                  <div className="flex flex-wrap gap-4 text-[11px] text-slate-600 tabular-nums pt-1">
                    {hasPrevBal && (
                      <span>
                        Previous Balance: <strong>{formatMoney(payment.previous_balance, { currencyCode: payment.currency })}</strong>
                      </span>
                    )}
                    {hasRemBal && (
                      <span>
                        Remaining Balance: <strong className={Number(payment.remaining_balance) > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                          {formatMoney(payment.remaining_balance, { currencyCode: payment.currency })}
                        </strong>
                      </span>
                    )}
                  </div>
                )}
                {payment.notes && <p className="text-xs text-slate-600 max-w-md">{payment.notes}</p>}
              </div>
              {isApproved && tpl.show_qr_code !== 0 && (
                <QrCodeSvg
                  value={verifyUrl}
                  size={84}
                  label={payment.verification_code || payment.receipt_number}
                />
              )}
            </div>

            {/* Immutable Snapshotted Bursar Signature */}
            {isApproved && tpl.show_signature !== 0 && (
              <div className="py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
                <div className="text-[11px] text-slate-600 space-y-0.5">
                  <div>Recorded by: <strong>{payment.recorded_by_name}</strong></div>
                  <div>
                    Approved:{' '}
                    <strong className="tabular-nums">
                      {String(payment.approved_at || payment.created_at || '').slice(0, 16).replace('T', ' ')}
                    </strong>
                  </div>
                </div>
                <div className="text-right">
                  {payment.bursar_signature_data_url ? (
                    <img
                      src={payment.bursar_signature_data_url}
                      alt={payment.bursar_signatory_name || 'Bursar Signature'}
                      className="h-11 ml-auto object-contain"
                    />
                  ) : (
                    <div className="h-8 flex items-end justify-end font-serif italic text-sm text-blue-900">
                      {payment.bursar_signatory_name || payment.recorded_by_name}
                    </div>
                  )}
                  <div className="border-t border-slate-300 pt-1 text-[11px] font-bold text-slate-900">
                    {payment.bursar_signatory_name || payment.recorded_by_name}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {payment.bursar_signatory_title || 'School Bursar & Authorized Signatory'}
                  </div>
                </div>
              </div>
            )}

            <div className="pt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
              <span>{tpl.footer_text || 'Official institutional receipt verified with tamper-evident snapshot.'}</span>
              <span>
                Status:{' '}
                <strong className={isApproved ? 'text-emerald-700' : 'text-amber-700'}>
                  {String(payment.approval_status || 'approved').replace(/_/g, ' ').toUpperCase()}
                </strong>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ReportCardModalProps {
  reportCard: any;
  schoolName?: string;
  schoolMotto?: string;
  schoolAddress?: string;
  schoolContact?: string;
  ministryLabels?: Record<string, string>;
  onClose: () => void;
  onReportCardUpdated?: (updated: any) => void;
}

export const OfficialReportCardModal: React.FC<ReportCardModalProps> = ({
  reportCard,
  schoolName,
  schoolMotto,
  schoolAddress,
  schoolContact,
  ministryLabels,
  onClose,
  onReportCardUpdated,
}) => {
  const { currentSchool, governancePolicy } = useTenant();
  const [liveCard, setLiveCard] = useState<any>(reportCard);
  const initialLang: ReportCardDisplayLang =
    reportCard?.language === 'en' || reportCard?.language === 'fr' ? reportCard.language : 'bilingual';
  const [displayLang, setDisplayLang] = useState<ReportCardDisplayLang>(initialLang);
  const [zoom, setZoom] = useState<number>(100);
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftMsg, setDraftMsg] = useState('');
  const [draftErr, setDraftErr] = useState('');
  const [customDict, setCustomDict] = useState<{ en?: Record<string, string>; fr?: Record<string, string> } | undefined>(undefined);

  // Check if current logged-in user is authorized staff (never student/guardian)
  let canEditDraft = false;
  try {
    const rawUser = localStorage.getItem('krr_user');
    const parsed = rawUser ? JSON.parse(rawUser) : null;
    const role = String(parsed?.role || '').toLowerCase();
    const duty = String(parsed?.dutyPostCode || '').toLowerCase();
    const isEndUser = role === 'student' || role === 'guardian' || duty === 'student' || duty === 'guardian';
    canEditDraft = Boolean(parsed) && !isEndUser;
  } catch {
    canEditDraft = false;
  }

  const [editFields, setEditFields] = useState({
    classTeacherComment: reportCard?.classTeacherComment || reportCard?.class_teacher_comment || '',
    principalRemark: reportCard?.principalRemark || reportCard?.principal_remark || '',
    conductRemark: reportCard?.conductRemark || reportCard?.conduct_remark || '',
    promotionDecision: reportCard?.promotionDecision || reportCard?.promotion_decision || '',
    nextClassName: reportCard?.nextClassName || reportCard?.next_class_name || '',
    classPositionLabel: reportCard?.classPositionLabel || reportCard?.class_position_label || '',
    coverHeadlineEn: reportCard?.templateSnapshot?.coverConfig?.headlineEn || '',
    footerText: reportCard?.templateSnapshot?.footerText || '',
  });

  useEffect(() => {
    setLiveCard(reportCard);
    setEditFields({
      classTeacherComment: reportCard?.classTeacherComment || reportCard?.class_teacher_comment || '',
      principalRemark: reportCard?.principalRemark || reportCard?.principal_remark || '',
      conductRemark: reportCard?.conductRemark || reportCard?.conduct_remark || '',
      promotionDecision: reportCard?.promotionDecision || reportCard?.promotion_decision || '',
      nextClassName: reportCard?.nextClassName || reportCard?.next_class_name || '',
      classPositionLabel: reportCard?.classPositionLabel || reportCard?.class_position_label || '',
      coverHeadlineEn: reportCard?.templateSnapshot?.coverConfig?.headlineEn || '',
      footerText: reportCard?.templateSnapshot?.footerText || '',
    });
  }, [reportCard]);

  useEffect(() => {
    let mounted = true;
    const sid = reportCard?.school_id || reportCard?.schoolId;
    const query = sid ? `?schoolId=${encodeURIComponent(sid)}` : '';
    apiClient
      .get(`/report-cards/translations${query}`)
      .then((res) => {
        if (mounted && res?.resolved) {
          setCustomDict(res.resolved);
        }
      })
      .catch(() => {
        // fallback cleanly to built-in bilingual dictionary
      });
    return () => {
      mounted = false;
    };
  }, [reportCard?.id]);

  if (!liveCard) return null;

  const verifyCode = liveCard.verificationCode || liveCard.verification_code || '';
  const studentName = liveCard.studentName || liveCard.student_name || '';
  const targetSchoolId = liveCard.school_id || liveCard.schoolId || currentSchool?.id;
  const isApproved = liveCard.workflow_status === 'approved' || liveCard.workflowStatus === 'approved';
  const resolvedSchoolName = schoolName || currentSchool?.name || '';
  const resolvedMotto = schoolMotto || currentSchool?.motto || '';
  const resolvedAddress = schoolAddress || currentSchool?.address || '';
  const resolvedContact = schoolContact || [currentSchool?.phone, currentSchool?.email].filter(Boolean).join(' · ');
  const resolvedMinistry = ministryLabels || governancePolicy?.ministryLabels || {};

  const handleSaveDraftEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveCard.id || isApproved) return;
    setSavingDraft(true);
    setDraftMsg('');
    setDraftErr('');
    try {
      const qs = targetSchoolId ? `?schoolId=${encodeURIComponent(targetSchoolId)}` : '';
      const res = await apiClient.patch(`/report-cards/${liveCard.id}/draft${qs}`, {
        language: displayLang,
        classTeacherComment: editFields.classTeacherComment,
        principalRemark: editFields.principalRemark,
        conductRemark: editFields.conductRemark,
        promotionDecision: editFields.promotionDecision,
        nextClassName: editFields.nextClassName,
        classPositionLabel: editFields.classPositionLabel,
        templateOverrides: {
          footerText: editFields.footerText,
          coverConfig: {
            ...(editFields.coverHeadlineEn ? { headlineEn: editFields.coverHeadlineEn } : {}),
          },
        },
      });
      if (res?.reportCard) {
        setLiveCard(res.reportCard);
        if (onReportCardUpdated) onReportCardUpdated(res.reportCard);
      }
      setDraftMsg('Draft edits saved and applied to A4 Preview, PDF & Word exports.');
    } catch (err: any) {
      setDraftErr(err?.message || 'Unable to save draft edits.');
    } finally {
      setSavingDraft(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-4 backdrop-blur-xs report-card-print-shell">
      <div className="w-full max-w-6xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[95vh] flex flex-col report-card-print-shell">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 bg-slate-50 print:hidden no-print">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                A4 Report Card Preview &amp; Export Workspace · v{liveCard.version || 1}
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                {studentName} · Code: {verifyCode} · Status: {String(liveCard.workflow_status || liveCard.workflowStatus || 'draft').toUpperCase()}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
              {[75, 100, 125].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoom(z)}
                  className={`px-2 py-1 rounded font-mono text-[11px] font-semibold ${
                    zoom === z ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {z}%
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
              {(
                [
                  ['bilingual', 'Bilingual'],
                  ['en', 'EN'],
                  ['fr', 'FR'],
                ] as const
              ).map(([code, lbl]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setDisplayLang(code)}
                  className={`px-2.5 py-1 rounded font-semibold transition ${
                    displayLang === code ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {canEditDraft && liveCard.id && !String(liveCard.id).startsWith('preview_') && (
              <button
                type="button"
                onClick={() => setEditDrawerOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  editDrawerOpen ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {editDrawerOpen ? 'Hide Editor' : isApproved ? 'Inspect Notes (Locked)' : 'Edit Before Download'}
              </button>
            )}

            {liveCard.id && !String(liveCard.id).startsWith('preview_') && (
              <>
                <ReportCardPDFGenerator
                  reportCardId={liveCard.id}
                  schoolId={targetSchoolId}
                  verificationCode={verifyCode}
                  studentName={studentName}
                  language={displayLang}
                  format="pdf"
                  label="Download A4 PDF"
                  disabled={liveCard.blockedByFeePolicy || liveCard.downloadAllowed === false}
                />
                <ReportCardPDFGenerator
                  reportCardId={liveCard.id}
                  schoolId={targetSchoolId}
                  verificationCode={verifyCode}
                  studentName={studentName}
                  language={displayLang}
                  format="docx"
                  label="Download Word (.docx)"
                  disabled={liveCard.blockedByFeePolicy || liveCard.downloadAllowed === false}
                />
              </>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print A4
            </button>
            <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {editDrawerOpen && canEditDraft && (
            <form
              onSubmit={handleSaveDraftEdits}
              className="w-80 sm:w-96 shrink-0 border-r border-slate-200 bg-white overflow-y-auto p-4 space-y-3 print:hidden no-print"
            >
              <div className="border-b border-slate-200 pb-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Authorized Pre-Download Editor
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isApproved
                    ? 'This report card is Principal-approved and locked. Use Amend in Report Card Studio to issue an editable new version.'
                    : 'Update draft remarks, council decisions, or cover wording and refresh preview before downloading PDF or Word.'}
                </p>
              </div>

              {draftMsg && (
                <div className="rounded border border-emerald-200 bg-emerald-50 p-2 text-[11px] text-emerald-900">{draftMsg}</div>
              )}
              {draftErr && (
                <div className="rounded border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-900">{draftErr}</div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Council / Promotion Decision</label>
                <input
                  disabled={isApproved}
                  value={editFields.promotionDecision}
                  onChange={(e) => setEditFields({ ...editFields, promotionDecision: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Class Standing</label>
                  <input
                    disabled={isApproved}
                    value={editFields.classPositionLabel}
                    onChange={(e) => setEditFields({ ...editFields, classPositionLabel: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Next Class</label>
                  <input
                    disabled={isApproved}
                    value={editFields.nextClassName}
                    onChange={(e) => setEditFields({ ...editFields, nextClassName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Class Teacher Observation</label>
                <textarea
                  rows={3}
                  disabled={isApproved}
                  value={editFields.classTeacherComment}
                  onChange={(e) => setEditFields({ ...editFields, classTeacherComment: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Principal / Council Remark</label>
                <textarea
                  rows={2}
                  disabled={isApproved}
                  value={editFields.principalRemark}
                  onChange={(e) => setEditFields({ ...editFields, principalRemark: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Conduct Remark</label>
                <input
                  disabled={isApproved}
                  value={editFields.conductRemark}
                  onChange={(e) => setEditFields({ ...editFields, conductRemark: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Cover Title Override</label>
                <input
                  disabled={isApproved}
                  value={editFields.coverHeadlineEn}
                  onChange={(e) => setEditFields({ ...editFields, coverHeadlineEn: e.target.value })}
                  placeholder="Optional custom cover banner"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Cover Footer Note</label>
                <input
                  disabled={isApproved}
                  value={editFields.footerText}
                  onChange={(e) => setEditFields({ ...editFields, footerText: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100"
                />
              </div>
              {!isApproved && (
                <button
                  type="submit"
                  disabled={savingDraft}
                  className="w-full rounded-lg bg-blue-700 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {savingDraft ? 'Saving & Updating Preview...' : 'Save Changes & Refresh Preview'}
                </button>
              )}
            </form>
          )}

          <div className="flex-1 overflow-y-auto p-6 bg-slate-100 report-card-print-shell">
            <div style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'top center' }}>
              <ReportCardPrintLayout>
                <ReportCardDocument
                  reportCard={liveCard}
                  schoolName={resolvedSchoolName}
                  schoolMotto={resolvedMotto}
                  schoolAddress={resolvedAddress}
                  schoolContact={resolvedContact}
                  ministryLabels={resolvedMinistry}
                  language={displayLang}
                  customDict={customDict}
                />
              </ReportCardPrintLayout>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
