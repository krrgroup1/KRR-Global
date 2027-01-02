import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  CreditCard,
  Award,
  ScanText,
  FileText,
  MessageSquare,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Download,
  Lock,
  Upload,
  Plus,
  Send,
  ShieldCheck,
  Receipt,
  Calendar,
  Video,
  Eye,
  X,
  Paperclip,
} from 'lucide-react';
import { apiClient, downloadProtectedFile } from '../../services/api/apiClient.ts';
import { downloadApiBlob } from '../../utils/documentExport.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import { OfficialReceiptModal, OfficialReportCardModal } from '../common/OfficialPrintModals.tsx';
import { VirtualClassroomHub } from '../virtual-classroom/VirtualClassroomHub.tsx';

type ParentTab = 'overview' | 'online_classes' | 'finance' | 'reports' | 'ocr' | 'services' | 'messages';

export const ParentSelfServicePortal: React.FC = () => {
  const { currentUser } = useAuth();
  const { currentSchool, governancePolicy, formatSchoolMoney } = useTenant();

  const [tab, setTab] = useState<ParentTab>('overview');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [error, setError] = useState<string>('');

  // Modals & receipt filters
  const [receiptModal, setReceiptModal] = useState<any | null>(null);
  const [reportModal, setReportModal] = useState<any | null>(null);
  const [receiptFilter, setReceiptFilter] = useState<'all' | 'registration' | 'fees' | 'verified'>('all');
  const [downloadingReceiptKey, setDownloadingReceiptKey] = useState<string | null>(null);

  // Forms
  const [linkForm, setLinkForm] = useState({
    admissionNumber: '',
    dateOfBirth: '',
    relationship: 'guardian',
  });

  const [payForm, setPayForm] = useState({
    invoiceId: '',
    paymentMethod: 'momo',
    amount: '',
    referenceCode: '',
    payerPhone: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    merchantAccount: '',
    paymentProvider: '',
    notes: '',
  });
  const [evidenceFile, setEvidenceFile] = useState<{
    fileName: string;
    mimeType: string;
    base64Content: string;
    fileSize: number;
    previewUrl: string | null;
  } | null>(null);
  const [parentEvidenceModal, setParentEvidenceModal] = useState<{
    url: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
  } | null>(null);
  const [paying, setPaying] = useState(false);

  const [scanFile, setScanFile] = useState<{ name: string; mimeType: string; base64: string } | null>(null);
  const [scanStudentId, setScanStudentId] = useState('');
  const [scanning, setScanning] = useState(false);

  const [admForm, setAdmForm] = useState({
    applicantName: '',
    dateOfBirth: '',
    gender: 'Female',
    targetClassLevelId: '',
    bookletScanId: '',
    notes: '',
  });

  const [docForm, setDocForm] = useState({
    studentId: '',
    documentType: 'Official Academic Transcript',
    purpose: '',
    notes: '',
  });

  const [msgForm, setMsgForm] = useState({
    recipientRoleOrId: 'bursar',
    subject: '',
    body: '',
  });

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/parent/dashboard');
      setData(res);
      const kids = res.children || [];
      if (kids.length > 0 && !kids.some((k: any) => k.id === selectedChildId)) {
        setSelectedChildId(kids[0].id);
      }
      if (kids.length > 0 && !docForm.studentId) {
        setDocForm((prev) => ({ ...prev, studentId: kids[0].id }));
      }
      const openInvoices = (res.invoices || []).filter((i: any) => Number(i.balance_amount) > 0);
      if (openInvoices.length > 0 && !payForm.invoiceId) {
        setPayForm((prev) => ({
          ...prev,
          invoiceId: openInvoices[0].id,
          amount: String(openInvoices[0].balance_amount),
          paymentMethod: res.paymentMethods?.[0]?.code || 'momo',
        }));
      }
      if ((res.classLevels || []).length > 0 && !admForm.targetClassLevelId) {
        setAdmForm((prev) => ({ ...prev, targetClassLevelId: res.classLevels[0].id }));
      }
    } catch (err: any) {
      setError(err.message || 'Unable to load Parent Self-Service Portal.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const children = data?.children || [];
  const invoices = data?.invoices || [];
  const payments = data?.payments || [];
  const installments = data?.installments || [];
  const reportCards = data?.reportCards || [];
  const results = data?.results || [];
  const linkRequests = data?.linkRequests || [];
  const docRequests = data?.documentRequests || [];
  const bookletScans = data?.bookletScans || [];
  const paymentMethods = data?.paymentMethods || [];
  const announcements = data?.announcements || [];
  const notifications = data?.notifications || [];
  const admissions = data?.admissions || [];
  const classLevels = data?.classLevels || [];
  const publishedFeeStructures = data?.publishedFeeStructures || [];
  const config = data?.config || {};

  const activeChild = useMemo(
    () => children.find((c: any) => c.id === selectedChildId) || children[0] || null,
    [children, selectedChildId]
  );

  const openInvoices = useMemo(
    () => invoices.filter((i: any) => Number(i.balance_amount) > 0.01),
    [invoices]
  );

  const totalFamilyBalance = invoices.reduce((sum: number, i: any) => sum + Number(i.balance_amount || 0), 0);
  const overdueInstallmentsCount = installments.filter((ins: any) => ins.status === 'overdue').length;
  const pendingApprovalPayments = payments.filter(
    (p: any) => p.approval_status === 'pending_bursar_approval' || p.approval_status === 'under_review'
  ).length;

  const selectedInvoice = invoices.find((i: any) => i.id === payForm.invoiceId) || openInvoices[0];
  const selectedChannel = paymentMethods.find((pm: any) => pm.code === payForm.paymentMethod) || paymentMethods[0];
  const isMobileMoneyChannel = /momo|orange|\bom\b/i.test(String(payForm.paymentMethod || ''));

  const handleRequestLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiClient.post('/parent/link-requests', linkForm);
      setNotice(
        res.status === 'approved'
          ? 'Child profile verified and linked to your family portal.'
          : `Link request submitted (${res.verificationScore}% automated match score) for School Administration review.`
      );
      setLinkForm({ admissionNumber: '', dateOfBirth: '', relationship: 'guardian' });
      await loadDashboard();
    } catch (err: any) {
      setError(err.message || 'Unable to submit child link request.');
    }
  };

  const handleEvidenceFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setError('Proof of payment must be JPG, JPEG, PNG, WEBP, or PDF.');
      e.target.value = '';
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Proof of payment file must be 8 MB or smaller.');
      e.target.value = '';
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      const resultStr = String(reader.result || '');
      const base64Content = resultStr.includes(',') ? resultStr.split(',')[1] : resultStr;
      setEvidenceFile({
        fileName: file.name,
        mimeType: file.type,
        base64Content,
        fileSize: file.size,
        previewUrl: file.type.startsWith('image/') ? resultStr : null,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleViewEvidence = async (paymentId: string) => {
    setError('');
    try {
      const res = await apiClient.get(`/finance/payments/${paymentId}/evidence`);
      setParentEvidenceModal({
        url: res.url,
        fileName: res.fileName,
        mimeType: res.mimeType,
        fileSize: Number(res.fileSize || 0),
      });
    } catch (err: any) {
      setError(err.message || 'Unable to load payment evidence.');
    }
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payForm.invoiceId) {
      setError('Select an open fee invoice first.');
      return;
    }
    if (isMobileMoneyChannel && !payForm.payerPhone.trim()) {
      setError('Payer mobile money phone number is required for MTN MoMo / Orange Money submissions.');
      return;
    }
    if (!evidenceFile) {
      setError('Please attach a proof-of-payment screenshot or PDF receipt before submitting.');
      return;
    }
    setPaying(true);
    setError('');
    setNotice('');
    try {
      const res = await apiClient.post('/parent/payments/submit', {
        invoiceId: payForm.invoiceId,
        amount: Number(payForm.amount),
        paymentMethod: payForm.paymentMethod,
        referenceCode: payForm.referenceCode.trim(),
        payerPhone: payForm.payerPhone.trim(),
        paymentDate: payForm.paymentDate,
        merchantAccount: payForm.merchantAccount.trim() || selectedChannel?.accountNumber || '',
        paymentProvider: payForm.paymentProvider.trim() || selectedChannel?.name || '',
        notes: payForm.notes.trim(),
        evidence: {
          fileName: evidenceFile.fileName,
          mimeType: evidenceFile.mimeType,
          base64Content: evidenceFile.base64Content,
        },
      });
      setNotice(
        res.message ||
          'Payment submitted with proof of payment. Your official QR receipt unlocks only after Bursar verification.'
      );
      setPayForm((prev) => ({
        ...prev,
        referenceCode: '',
        notes: '',
        paymentDate: new Date().toISOString().slice(0, 10),
      }));
      setEvidenceFile(null);
      await loadDashboard();
    } catch (err: any) {
      setError(err.message || 'Payment submission failed.');
    } finally {
      setPaying(false);
    }
  };

  const handleBookletFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const resultStr = String(reader.result || '');
      const base64 = resultStr.includes(',') ? resultStr.split(',')[1] : resultStr;
      setScanFile({
        name: file.name,
        mimeType: file.type || 'image/jpeg',
        base64,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleUploadScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanFile) {
      setError('Choose or capture a PDF/image report booklet first.');
      return;
    }
    setScanning(true);
    setError('');
    setNotice('');
    try {
      const res = await apiClient.post('/parent/report-booklets/scan', {
        studentId: scanStudentId || undefined,
        fileName: scanFile.name,
        mimeType: scanFile.mimeType,
        base64Content: scanFile.base64,
      });
      setNotice(
        `Report booklet scanned (Status: ${res.status}). Preliminary data awaits School Secretary / Academic Officer verification.`
      );
      setScanFile(null);
      await loadDashboard();
    } catch (err: any) {
      setError(err.message || 'Booklet scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleAdmissionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiClient.post('/parent/admissions', admForm);
      setNotice(`Admission application ${res.applicationNumber} submitted to School Secretary.`);
      setAdmForm((prev) => ({ ...prev, applicantName: '', dateOfBirth: '', notes: '', bookletScanId: '' }));
      await loadDashboard();
    } catch (err: any) {
      setError(err.message || 'Admission submission failed.');
    }
  };

  const handleDocRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiClient.post('/parent/document-requests', docForm);
      setNotice(`Document request ${res.requestNumber} sent to School Secretary.`);
      setDocForm((prev) => ({ ...prev, purpose: '', notes: '' }));
      await loadDashboard();
    } catch (err: any) {
      setError(err.message || 'Document request failed.');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiClient.post('/comms/messages', {
        ...msgForm,
        subject: `[Parent: ${currentUser.displayName}] ${msgForm.subject}`,
      });
      setNotice('Message delivered to school staff.');
      setMsgForm({ recipientRoleOrId: 'bursar', subject: '', body: '' });
      await loadDashboard();
    } catch (err: any) {
      setError(err.message || 'Unable to send message.');
    }
  };

  const childResults = activeChild ? results.filter((r: any) => r.student_id === activeChild.id) : [];

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header & Child Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-slate-500">
            Parent & Guardian Self-Service Portal · {currentSchool.name} · {currentUser.displayName}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
            {activeChild
              ? `${activeChild.first_name} ${activeChild.last_name} (${activeChild.admission_number})`
              : 'Family Dashboard & Admissions'}
          </h1>
          {activeChild && (
            <div className="text-xs text-slate-600 mt-0.5">
              {[
                activeChild.education_system_name,
                activeChild.programme_name,
                activeChild.trade_code ? `${activeChild.trade_code} — ${activeChild.trade_name}` : activeChild.academic_section_name,
                activeChild.class_level_name,
                activeChild.section_name,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {children.length > 0 && (
            <select
              value={selectedChildId}
              onChange={(e) => setSelectedChildId(e.target.value)}
              className="px-3 py-2 text-xs font-bold border border-blue-300 bg-blue-50 text-blue-950 rounded-lg"
            >
              {children.map((c: any) => (
                <option key={c.id} value={c.id}>
                  Child: {c.first_name} {c.last_name} ({c.admission_number})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Mobile-friendly Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'overview', label: 'Children & Linking', icon: Users },
            { id: 'online_classes', label: 'Online Classes', icon: Video },
            { id: 'finance', label: 'Pay Fees & Installments', icon: CreditCard },
            { id: 'reports', label: 'Report Cards', icon: Award },
            { id: 'ocr', label: 'Booklet OCR Scanner', icon: ScanText },
            { id: 'services', label: 'Admissions & Documents', icon: FileText },
            { id: 'messages', label: 'Notices & Messages', icon: MessageSquare },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                tab === item.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice('')} className="font-bold text-emerald-700">
            ✕
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError('')} className="font-bold text-rose-700">
            ✕
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Linked Children</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{children.length}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            {activeChild ? `${activeChild.class_level_name || ''} ${activeChild.section_name || ''}`.trim() || 'Verified student' : 'Link a child below'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Family Fee Balance</div>
          <div className={`text-2xl font-bold mt-1 tabular-nums ${totalFamilyBalance > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
            {formatSchoolMoney(totalFamilyBalance, invoices[0]?.currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {overdueInstallmentsCount > 0 ? `${overdueInstallmentsCount} overdue installment(s)` : `${pendingApprovalPayments} awaiting Bursar review`}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Official Report Cards</div>
          <div className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">{reportCards.length}</div>
          <div className="text-[11px] text-slate-500 mt-1">Principal-approved digital records</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Requests & Scans</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {docRequests.length + bookletScans.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {docRequests.length} document · {bookletScans.length} booklet scans
          </div>
        </div>
      </div>

      {loading && !data ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
          Loading family records...
        </div>
      ) : (
        <>
          {/* TAB 1: OVERVIEW & STRICT CHILD LINKING */}
          {tab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">Linked Children & Class Placement</h2>
                    <span className="text-[11px] text-slate-500">Verified Guardian Links</span>
                  </div>

                  {children.length === 0 ? (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      No children are linked to your guardian profile yet. Submit a strict multi-factor link request using your child's Admission Number and Date of Birth, or apply for a new student admission under <strong>Admissions & Documents</strong>.
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-3">
                      {children.map((kid: any) => (
                        <button
                          key={kid.id}
                          type="button"
                          onClick={() => setSelectedChildId(kid.id)}
                          className={`p-4 rounded-xl border text-left transition-colors ${
                            activeChild?.id === kid.id
                              ? 'border-blue-600 bg-blue-50/50'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-slate-900">
                              {kid.first_name} {kid.last_name}
                            </span>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {kid.admission_number}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 mt-1">
                            {kid.class_level_name || 'Assigned Level'} · {kid.section_name || 'Section'}
                          </div>
                          {(kid.education_system_name || kid.programme_name || kid.trade_code) && (
                            <div className="text-[11px] font-medium text-blue-700 mt-0.5">
                              {[kid.education_system_name, kid.programme_name, kid.trade_code || kid.academic_section_name]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-500 mt-1">
                            Class Teacher: {kid.class_teacher_name || 'Assigned'} · {kid.academic_year_name || ''}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {activeChild && (
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Published Subject Marks — {activeChild.first_name} {activeChild.last_name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setTab('reports')}
                        className="text-xs font-semibold text-blue-700 hover:underline"
                      >
                        Official Report Cards →
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="py-2.5 px-3">Subject</th>
                            <th className="py-2.5 px-3 text-right">CA (40)</th>
                            <th className="py-2.5 px-3 text-right">Exam (60)</th>
                            <th className="py-2.5 px-3 text-right">Total</th>
                            <th className="py-2.5 px-3">Grade</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {childResults.map((r: any) => (
                            <tr key={r.id}>
                              <td className="py-2.5 px-3 font-semibold text-slate-900">
                                {r.subject_name} <span className="text-slate-400 font-mono">({r.subject_code})</span>
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums">{r.ca_score}</td>
                              <td className="py-2.5 px-3 text-right tabular-nums">{r.exam_score}</td>
                              <td className="py-2.5 px-3 text-right tabular-nums font-bold">{r.total_score}%</td>
                              <td className="py-2.5 px-3 font-bold text-blue-700">{r.grade_letter}</td>
                            </tr>
                          ))}
                          {childResults.length === 0 && (
                            <tr>
                              <td colSpan={5} className="py-6 text-center text-slate-500">
                                No published subject marks available yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Strict Multi-Factor Child Linking Card */}
              <div className="space-y-6">
                <form onSubmit={handleRequestLink} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-blue-700" />
                    <h3 className="text-sm font-bold text-slate-900">Link Child to Your Profile</h3>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    To protect student privacy, child linking never matches by student name alone. Enter both the official Admission Number and Date of Birth.
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Admission Number *</label>
                    <input
                      type="text"
                      required
                      value={linkForm.admissionNumber}
                      onChange={(e) => setLinkForm({ ...linkForm, admissionNumber: e.target.value })}
                      placeholder="e.g. OAK-2026-002"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Student Date of Birth *</label>
                    <input
                      type="date"
                      required
                      value={linkForm.dateOfBirth}
                      onChange={(e) => setLinkForm({ ...linkForm, dateOfBirth: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Relationship</label>
                    <select
                      value={linkForm.relationship}
                      onChange={(e) => setLinkForm({ ...linkForm, relationship: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="guardian">Legal Guardian</option>
                      <option value="mother">Mother</option>
                      <option value="father">Father</option>
                      <option value="sponsor">Sponsor</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Submit Child Verification Request
                  </button>

                  {linkRequests.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Submitted Link Requests
                      </div>
                      {linkRequests.map((lr: any) => (
                        <div key={lr.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                          <div>
                            <div className="font-mono font-bold text-slate-900">{lr.admission_number}</div>
                            <div className="text-[10px] text-slate-500">Score {lr.verification_score}%</div>
                          </div>
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                              lr.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : lr.status === 'rejected' || lr.status === 'revoked'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {lr.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </form>
              </div>
            </div>
          )}

          {/* TAB 2: REMOTE FEE PAYMENTS, INSTALLMENTS & RECEIPTS */}
          {tab === 'finance' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Invoices + Installment Schedules */}
                <div className="lg:col-span-2 space-y-6">
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-900">Student Fee Invoices</h2>
                      <span className="text-[11px] text-slate-500">Balances update only after Bursar approval</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {invoices.map((inv: any) => (
                        <div key={inv.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          <div>
                            <div className="font-bold text-slate-900">
                              <span className="font-mono">{inv.invoice_number}</span> · {inv.student_name}
                            </div>
                            <div className="text-slate-600 mt-0.5">{inv.description}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              Due {inv.due_date} · Paid {inv.currency} {Number(inv.paid_amount).toLocaleString()} of {inv.currency}{' '}
                              {Number(inv.total_amount).toLocaleString()}
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right">
                              <div className="text-sm font-bold text-slate-900 tabular-nums">
                                {inv.currency} {Number(inv.balance_amount).toLocaleString()}
                              </div>
                              <div className="text-[10px] font-bold uppercase text-slate-500">
                                {inv.status.replace(/_/g, ' ')}
                              </div>
                            </div>
                            {Number(inv.balance_amount) > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPayForm((prev) => ({
                                    ...prev,
                                    invoiceId: inv.id,
                                    amount: String(inv.balance_amount),
                                  }))
                                }
                                className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
                              >
                                Pay Now
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                      {invoices.length === 0 && (
                        <div className="p-6 text-center text-xs text-slate-500">No invoices found for linked children.</div>
                      )}
                    </div>
                  </div>

                  {/* Installment Progress */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">Installment Payment Schedule & Deadlines</h3>
                      <Calendar className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="py-2.5 px-3">Student & Installment</th>
                            <th className="py-2.5 px-3">Due Date</th>
                            <th className="py-2.5 px-3 text-right">Due</th>
                            <th className="py-2.5 px-3 text-right">Paid</th>
                            <th className="py-2.5 px-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {installments.map((ins: any) => (
                            <tr key={ins.id}>
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-slate-900">{ins.installment_label}</div>
                                <div className="text-[11px] text-slate-500">
                                  {ins.student_name} · {ins.invoice_number}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 tabular-nums text-slate-700">{ins.due_date}</td>
                              <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                                {ins.currency} {Number(ins.amount_due).toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700">
                                {ins.currency} {Number(ins.amount_paid).toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3">
                                <span
                                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                    ins.status === 'paid'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : ins.status === 'overdue'
                                        ? 'bg-rose-100 text-rose-800'
                                        : ins.status === 'due_soon'
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {ins.status.replace(/_/g, ' ')}
                                </span>
                              </td>
                            </tr>
                          ))}
                          {installments.length === 0 && (
                            <tr>
                              <td colSpan={5} className="py-6 text-center text-slate-500">
                                No installment schedules configured for current invoices.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Published Fee Schedules for Linked Children's Classes & Trades */}
                  {publishedFeeStructures.length > 0 && (
                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">Published Class &amp; Trade Fee Schedules</h3>
                        <span className="text-[11px] text-slate-500">Official School Tariff</span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                            <tr>
                              <th className="py-2 px-3">Schedule</th>
                              <th className="py-2 px-3">Programme / Class / Trade</th>
                              <th className="py-2 px-3 text-right">Tuition</th>
                              <th className="py-2 px-3 text-right">Reg &amp; Exam</th>
                              <th className="py-2 px-3 text-right">Practical / Lab</th>
                              <th className="py-2 px-3 text-right">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {publishedFeeStructures.map((fs: any) => {
                              const curr = fs.currency || 'XAF';
                              const regExam = Number(fs.registration_fee || 0) + Number(fs.exam_fee || 0);
                              const practLab = Number(fs.lab_fee || 0) + Number(fs.practical_fee || 0) + Number(fs.workshop_fee || 0) + Number(fs.other_fees || 0);
                              const total = Number(fs.tuition_amount || 0) + regExam + practLab;
                              return (
                                <tr key={fs.id}>
                                  <td className="py-2 px-3 font-semibold text-slate-900">{fs.name}</td>
                                  <td className="py-2 px-3 text-slate-600">
                                    {[fs.programme_name, fs.class_level_name, fs.trade_code].filter(Boolean).join(' · ') || 'General'}
                                  </td>
                                  <td className="py-2 px-3 text-right tabular-nums">{curr} {Number(fs.tuition_amount || 0).toLocaleString()}</td>
                                  <td className="py-2 px-3 text-right tabular-nums">{curr} {regExam.toLocaleString()}</td>
                                  <td className="py-2 px-3 text-right tabular-nums">{curr} {practLab.toLocaleString()}</td>
                                  <td className="py-2 px-3 text-right tabular-nums font-bold text-slate-900">{curr} {total.toLocaleString()}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>

                {/* Submit MoMo / OM Payment Form */}
                <form onSubmit={handlePaymentSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 h-fit">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-blue-700" />
                    <h3 className="text-sm font-bold text-slate-900">Submit Fee Payment</h3>
                  </div>
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                    Submitting generates a <strong>Payment Acknowledgement</strong>. Your official QR receipt unlocks after Bursar verification.
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice *</label>
                    <select
                      required
                      value={payForm.invoiceId}
                      onChange={(e) => {
                        const inv = invoices.find((i: any) => i.id === e.target.value);
                        setPayForm({
                          ...payForm,
                          invoiceId: e.target.value,
                          amount: inv ? String(inv.balance_amount) : payForm.amount,
                        });
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Select open invoice...</option>
                      {openInvoices.map((inv: any) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoice_number} — {inv.student_name} (Bal: {inv.currency} {Number(inv.balance_amount).toLocaleString()})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Channel *</label>
                    <div className="grid grid-cols-2 gap-2">
                      {paymentMethods.map((pm: any) => (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() =>
                            setPayForm({
                              ...payForm,
                              paymentMethod: pm.code,
                              merchantAccount: pm.accountNumber || '',
                              paymentProvider: pm.name || '',
                            })
                          }
                          className={`p-2.5 rounded-lg border text-left text-xs transition-colors ${
                            payForm.paymentMethod === pm.code
                              ? 'border-blue-600 bg-blue-50 text-blue-950 font-semibold'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="truncate">{pm.name}</div>
                          <div className="text-[10px] text-slate-500 font-mono truncate">{pm.accountNumber}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {selectedChannel && (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 space-y-1">
                      <div>
                        Merchant: <strong>{selectedChannel.accountName}</strong> ({selectedChannel.accountNumber})
                      </div>
                      {selectedChannel.ussdCode && (
                        <div>
                          USSD: <strong className="font-mono text-blue-700">{selectedChannel.ussdCode}</strong>
                        </div>
                      )}
                      <div className="text-slate-500">{selectedChannel.instructions}</div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Amount ({selectedInvoice?.currency || 'XAF'}) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        required
                        readOnly={config.allow_partial_installments === 0}
                        value={payForm.amount}
                        onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Date *</label>
                      <input
                        type="date"
                        required
                        max={new Date().toISOString().slice(0, 10)}
                        value={payForm.paymentDate}
                        onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Payer Phone {isMobileMoneyChannel ? '*' : '(Optional)'}
                      </label>
                      <input
                        type="text"
                        required={isMobileMoneyChannel}
                        value={payForm.payerPhone}
                        onChange={(e) => setPayForm({ ...payForm, payerPhone: e.target.value })}
                        placeholder="677XXXXXX"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Merchant Account / #
                      </label>
                      <input
                        type="text"
                        value={payForm.merchantAccount || selectedChannel?.accountNumber || ''}
                        onChange={(e) => setPayForm({ ...payForm, merchantAccount: e.target.value })}
                        placeholder="Recipient account"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Transaction / Deposit Reference *
                    </label>
                    <input
                      type="text"
                      required
                      value={payForm.referenceCode}
                      onChange={(e) => setPayForm({ ...payForm, referenceCode: e.target.value })}
                      placeholder="e.g. MP260412.1422.B9910"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                    />
                  </div>

                  {/* Mandatory Proof-of-Payment Upload */}
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Proof of Payment (Screenshot or PDF Receipt) *
                    </label>
                    {evidenceFile ? (
                      <div className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 flex items-center gap-1.5">
                            <Paperclip className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span className="font-semibold text-emerald-950 truncate">{evidenceFile.fileName}</span>
                            <span className="text-[10px] text-emerald-800 shrink-0">
                              ({(evidenceFile.fileSize / 1024).toFixed(1)} KB)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setEvidenceFile(null)}
                            className="p-1 text-emerald-900 hover:bg-emerald-100 rounded"
                            aria-label="Remove proof of payment"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {evidenceFile.previewUrl && (
                          <img
                            src={evidenceFile.previewUrl}
                            alt="Proof of payment preview"
                            className="max-h-36 w-auto rounded border border-emerald-200 object-contain bg-white"
                          />
                        )}
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-lg bg-slate-50 cursor-pointer text-center transition-colors">
                        <Upload className="w-5 h-5 text-slate-500 mb-1" />
                        <span className="text-xs font-semibold text-slate-700">Upload Receipt / Screenshot</span>
                        <span className="text-[10px] text-slate-500 mt-0.5">JPG, PNG, WEBP, or PDF (max 8 MB)</span>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                          onChange={handleEvidenceFileChange}
                          className="sr-only"
                        />
                      </label>
                    )}
                    <p className="text-[10px] text-slate-500">
                      Uploading a screenshot never auto-approves payment. The School Bursar must inspect and verify it first.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Notes (Optional)</label>
                    <input
                      type="text"
                      value={payForm.notes}
                      onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                      placeholder="Installment note or sender details"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={paying || openInvoices.length === 0 || !evidenceFile}
                    className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg disabled:opacity-50"
                  >
                    {paying ? 'Uploading Evidence & Submitting...' : 'Submit Payment for Bursar Verification'}
                  </button>
                </form>
              </div>

              {/* Payments & Acknowledgements / Official Receipts Table */}
              {(() => {
                const isRegistrationPayment = (p: any): boolean => {
                  const hay = [p.fee_category_label, p.invoice_description, p.notes]
                    .filter(Boolean)
                    .join(' ');
                  return /registr|admission|inscription|enrol/i.test(hay);
                };
                const filteredReceipts = payments.filter((p: any) => {
                  if (receiptFilter === 'registration') return isRegistrationPayment(p);
                  if (receiptFilter === 'fees') return !isRegistrationPayment(p);
                  if (receiptFilter === 'verified') return String(p.approval_status) === 'approved';
                  return true;
                });
                const handleDirectReceiptDownload = async (p: any, fmt: 'pdf' | 'docx') => {
                  const isApproved =
                    String(p.approval_status) === 'approved' ||
                    p.entry_type === 'refund' ||
                    p.entry_type === 'reversal';
                  const safeNum = String(p.receipt_number || 'receipt').replace(/[^a-zA-Z0-9._-]/g, '-');
                  const endpoint = isApproved
                    ? `/finance/payments/${p.id}/receipt.${fmt}`
                    : `/finance/payments/${p.id}/acknowledgement.${fmt}`;
                  const fallbackName = isApproved
                    ? `Receipt-${safeNum}.${fmt}`
                    : `Acknowledgement-${safeNum}.${fmt}`;
                  const key = `${p.id}-${fmt}`;
                  setError('');
                  setDownloadingReceiptKey(key);
                  try {
                    await downloadApiBlob(endpoint, { method: 'GET', fallbackFilename: fallbackName });
                    if (isApproved) void loadDashboard();
                  } catch (err: any) {
                    setError(err?.message || `Unable to download ${fmt.toUpperCase()} document.`);
                  } finally {
                    setDownloadingReceiptKey(null);
                  }
                };
                const regCount = payments.filter(isRegistrationPayment).length;
                const feeCount = payments.length - regCount;
                const verifiedCount = payments.filter((p: any) => String(p.approval_status) === 'approved').length;

                return (
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">Registration &amp; School Fee Receipts</h3>
                          <p className="text-[11px] text-slate-500">
                            Download verified official receipts in PDF or Word (.docx). Pending submissions export as marked acknowledgements until Bursar approval.
                          </p>
                        </div>
                        <Receipt className="w-4 h-4 text-slate-400 shrink-0" />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            ['all', `All Receipts (${payments.length})`],
                            ['registration', `Registration Fees (${regCount})`],
                            ['fees', `Tuition & School Fees (${feeCount})`],
                            ['verified', `Verified Official (${verifiedCount})`],
                          ] as Array<['all' | 'registration' | 'fees' | 'verified', string]>
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setReceiptFilter(id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                              receiptFilter === id
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="py-2.5 px-3">Receipt / Ack #</th>
                            <th className="py-2.5 px-3">Student &amp; Fee Type</th>
                            <th className="py-2.5 px-3">Channel &amp; Ref</th>
                            <th className="py-2.5 px-3 text-right">Amount</th>
                            <th className="py-2.5 px-3">Verification Status</th>
                            <th className="py-2.5 px-3 text-right">Download / Proof</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredReceipts.map((p: any) => {
                            const rawSt = String(p.approval_status || 'pending_bursar_approval');
                            const isReg = isRegistrationPayment(p);
                            const isOfficial =
                              rawSt === 'approved' || p.entry_type === 'refund' || p.entry_type === 'reversal';
                            const statusLabel =
                              rawSt === 'approved'
                                ? 'Verified'
                                : rawSt === 'under_review'
                                  ? 'Under Review'
                                  : rawSt === 'rejected'
                                    ? 'Rejected'
                                    : rawSt === 'refunded'
                                      ? 'Refunded'
                                      : 'Submitted';
                            return (
                              <tr key={p.id}>
                                <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                                  <div>{p.receipt_number}</div>
                                  {p.payment_date && (
                                    <div className="text-[10px] font-normal text-slate-500">{p.payment_date}</div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-semibold text-slate-900">{p.student_name}</div>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                    <span className="text-[11px] text-slate-500 font-mono">{p.invoice_number}</span>
                                    <span
                                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                        isReg
                                          ? 'bg-indigo-50 text-indigo-700 border border-indigo-100'
                                          : 'bg-slate-100 text-slate-700'
                                      }`}
                                    >
                                      {isReg ? 'Registration Fee' : 'School Fee'}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <span className="uppercase font-semibold">{p.payment_method}</span>
                                  {p.reference_code && (
                                    <div className="text-[11px] font-mono text-slate-500">{p.reference_code}</div>
                                  )}
                                  {p.evidence_file_name && (
                                    <div className="text-[10px] text-blue-700 truncate max-w-[160px]" title={p.evidence_file_name}>
                                      Proof: {p.evidence_file_name}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums font-bold">
                                  {p.currency} {Number(p.amount).toLocaleString()}
                                </td>
                                <td className="py-2.5 px-3">
                                  <span
                                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                      rawSt === 'approved'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : rawSt === 'rejected'
                                          ? 'bg-rose-100 text-rose-800'
                                          : rawSt === 'under_review'
                                            ? 'bg-blue-100 text-blue-800'
                                            : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {statusLabel}
                                  </span>
                                  {rawSt === 'rejected' && p.rejection_reason && (
                                    <div className="text-[11px] text-rose-700 mt-1 max-w-[200px] leading-snug">
                                      Reason: {p.rejection_reason}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1">
                                    {p.evidence_file_id && (
                                      <button
                                        type="button"
                                        onClick={() => handleViewEvidence(p.id)}
                                        className="inline-flex items-center gap-1 px-2 py-1 border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 rounded-lg text-[11px] font-semibold cursor-pointer"
                                        title="View uploaded payment proof"
                                      >
                                        <Eye className="w-3 h-3" /> Proof
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={downloadingReceiptKey !== null}
                                      onClick={() => void handleDirectReceiptDownload(p, 'pdf')}
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                                        isOfficial
                                          ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                          : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-200'
                                      }`}
                                      title={isOfficial ? 'Download Official PDF Receipt' : 'Download Pending Acknowledgement PDF (non-official)'}
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>{downloadingReceiptKey === `${p.id}-pdf` ? '...' : 'PDF'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={downloadingReceiptKey !== null}
                                      onClick={() => void handleDirectReceiptDownload(p, 'docx')}
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                                        isOfficial
                                          ? 'bg-sky-700 hover:bg-sky-800 text-white'
                                          : 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-300'
                                      }`}
                                      title={isOfficial ? 'Download Official Word (.docx) Receipt' : 'Download Pending Acknowledgement Word (.docx)'}
                                    >
                                      <FileText className="w-3 h-3" />
                                      <span>{downloadingReceiptKey === `${p.id}-docx` ? '...' : 'Word'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setReceiptModal(p)}
                                      className="px-2 py-1 border border-slate-300 hover:bg-slate-50 rounded-lg text-[11px] font-semibold cursor-pointer"
                                    >
                                      View
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                          {filteredReceipts.length === 0 && (
                            <tr>
                              <td colSpan={6} className="py-6 text-center text-slate-500">
                                {payments.length === 0
                                  ? 'No payments recorded yet.'
                                  : 'No receipts match the selected category filter.'}
                              </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
                );
              })()}

              {parentEvidenceModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
                  <div className="bg-white rounded-xl max-w-xl w-full p-5 space-y-3 shadow-2xl border border-slate-200">
                    <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2.5">
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-slate-900 truncate">{parentEvidenceModal.fileName}</h4>
                        <p className="text-[11px] text-slate-500">
                          {parentEvidenceModal.mimeType} · {(parentEvidenceModal.fileSize / 1024).toFixed(1)} KB
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setParentEvidenceModal(null)}
                        className="p-1 rounded hover:bg-slate-100"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    {parentEvidenceModal.mimeType.startsWith('image/') ? (
                      <img
                        src={parentEvidenceModal.url}
                        alt={parentEvidenceModal.fileName}
                        className="max-h-[60vh] w-auto mx-auto rounded-lg border border-slate-200 object-contain"
                      />
                    ) : (
                      <div className="p-6 text-center bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                        <FileText className="w-8 h-8 text-blue-700 mx-auto" />
                        <p className="text-xs text-slate-700">PDF proof of payment document ready to open or download.</p>
                      </div>
                    )}
                    <div className="flex justify-end gap-2 pt-1">
                      <a
                        href={parentEvidenceModal.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3.5 py-1.5 bg-blue-700 text-white rounded-lg text-xs font-semibold hover:bg-blue-800"
                      >
                        Open / Download File
                      </a>
                      <button
                        type="button"
                        onClick={() => setParentEvidenceModal(null)}
                        className="px-3.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: DIGITAL REPORT CARDS */}
          {tab === 'reports' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Approved Digital Report Cards</h2>
                  <p className="text-xs text-slate-500">
                    Digitally signed by authorized school leadership and verifiable via institutional QR code.
                  </p>
                </div>
              </div>

              {reportCards.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                  No approved digital report cards published yet for your linked children.
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  {reportCards.map((rc: any) => (
                    <div key={rc.id} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-bold text-slate-900">{rc.studentName}</div>
                          <div className="text-xs text-slate-600">
                            {rc.classLevelName} · {rc.sectionName} · {rc.periodName} ({rc.academicYearName})
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">Code: {rc.verificationCode}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-lg font-extrabold text-blue-700 tabular-nums">
                            {Number(rc.weightedAverage || 0).toFixed(1)}%
                          </div>
                          <div className="text-[11px] font-semibold text-slate-600">{rc.classPositionLabel}</div>
                        </div>
                      </div>

                      <div className="text-xs text-slate-600">
                        Decision: <strong>{rc.promotionDecision}</strong> · Approved by {rc.approvedByName}
                      </div>

                      {rc.blockedByFeePolicy ? (
                        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
                          <span>
                            Fee clearance required: clear overdue installments or remaining tuition balance to unlock report card printing.
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setReportModal(rc)}
                            disabled={!rc.downloadAllowed}
                            className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg disabled:opacity-50"
                          >
                            {rc.downloadAllowed ? 'Preview & Download A4 (PDF / Word)' : 'Disabled by Policy'}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: REPORT BOOKLET OCR SCANNER */}
          {tab === 'ocr' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form onSubmit={handleUploadScan} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 h-fit">
                <div className="flex items-center gap-2">
                  <ScanText className="w-4 h-4 text-blue-700" />
                  <h2 className="text-sm font-bold text-slate-900">Scan Prior Report Booklet</h2>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Upload a PDF or capture a clear photo of an existing physical report booklet for transfer placement or archival verification. Extracted marks remain <strong>unverified</strong> until reviewed by a School Officer.
                </p>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Linked Child (Leave blank for new admission transfer)
                  </label>
                  <select
                    value={scanStudentId}
                    onChange={(e) => setScanStudentId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">New / External Admission Applicant</option>
                    {children.map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.first_name} {c.last_name} ({c.admission_number})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Report Booklet File (PDF, JPG, PNG, WEBP) *
                  </label>
                  <label className="flex flex-col items-center justify-center gap-2 p-4 border-2 border-dashed border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer text-center">
                    <Upload className="w-5 h-5 text-blue-700" />
                    <span className="text-xs font-semibold text-slate-700">
                      {scanFile ? scanFile.name : 'Choose PDF or Capture Photo'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      capture="environment"
                      onChange={handleBookletFileChange}
                      className="hidden"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={scanning || !scanFile || config.allow_booklet_scan === 0}
                  className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg disabled:opacity-50"
                >
                  {scanning ? 'Uploading & Running OCR Extraction...' : 'Upload & Extract Booklet Data'}
                </button>
              </form>

              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">Uploaded Booklets & Verification Status</h3>
                {bookletScans.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No report booklets uploaded yet.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {bookletScans.map((b: any) => (
                      <div key={b.id} className="border border-slate-200 rounded-xl p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-slate-900">{b.file_name}</div>
                            <div className="text-[11px] text-slate-500">
                              Uploaded {String(b.created_at || '').slice(0, 10)} · OCR Confidence{' '}
                              {Math.round(Number(b.ocr_confidence || 0) * 100)}%
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                              b.status === 'verified' || b.status === 'placement_approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : b.status === 'rejected'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {String(b.status).replace(/_/g, ' ')}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-slate-50 rounded-lg p-3 border border-slate-200">
                          <div>
                            <span className="text-[10px] text-slate-500 block">Detected Student</span>
                            <strong>{b.extracted?.studentName || 'Manual review'}</strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">School / Class</span>
                            <strong>{b.extracted?.schoolName || b.extracted?.classLevel || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">Prelim. Average</span>
                            <strong>
                              {b.preliminaryAssessment?.preliminaryAverage !== null &&
                              b.preliminaryAssessment?.preliminaryAverage !== undefined
                                ? `${b.preliminaryAssessment.preliminaryAverage}%`
                                : 'Manual entry'}
                            </strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block">Officer Status</span>
                            <strong>{b.preliminaryAssessment?.verifiedByOfficer ? 'Verified' : 'Unverified'}</strong>
                          </div>
                        </div>

                        {(b.extracted?.subjects || []).length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-[11px] text-left border border-slate-200 rounded">
                              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <tr>
                                  <th className="py-1.5 px-2.5">Detected Subject</th>
                                  <th className="py-1.5 px-2.5 text-right">Score</th>
                                  <th className="py-1.5 px-2.5">Grade</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {b.extracted.subjects.map((sub: any, idx: number) => (
                                  <tr key={idx}>
                                    <td className="py-1.5 px-2.5 font-medium">{sub.subjectName}</td>
                                    <td className="py-1.5 px-2.5 text-right tabular-nums">{sub.totalScore ?? '—'}</td>
                                    <td className="py-1.5 px-2.5">{sub.grade || '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {(b.flags || []).length > 0 && (
                          <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5 space-y-0.5">
                            {b.flags.map((f: string, idx: number) => (
                              <div key={idx}>• {f}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: REMOTE ADMISSIONS & DOCUMENT REQUEST CENTER */}
          {tab === 'services' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Remote Admissions */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-900">Remote Child Admission Application</h2>
                <form onSubmit={handleAdmissionSubmit} className="space-y-3">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Applicant Full Name *</label>
                      <input
                        type="text"
                        required
                        value={admForm.applicantName}
                        onChange={(e) => setAdmForm({ ...admForm, applicantName: e.target.value })}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Date of Birth *</label>
                      <input
                        type="date"
                        required
                        value={admForm.dateOfBirth}
                        onChange={(e) => setAdmForm({ ...admForm, dateOfBirth: e.target.value })}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Gender *</label>
                      <select
                        value={admForm.gender}
                        onChange={(e) => setAdmForm({ ...admForm, gender: e.target.value })}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="Female">Female</option>
                        <option value="Male">Male</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Target Class Level *</label>
                      <select
                        required
                        value={admForm.targetClassLevelId}
                        onChange={(e) => setAdmForm({ ...admForm, targetClassLevelId: e.target.value })}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {classLevels.map((cl: any) => (
                          <option key={cl.id} value={cl.id}>
                            {cl.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {bookletScans.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Attach Scanned Prior Report Booklet (Optional)
                      </label>
                      <select
                        value={admForm.bookletScanId}
                        onChange={(e) => setAdmForm({ ...admForm, bookletScanId: e.target.value })}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">None attached</option>
                        {bookletScans.map((b: any) => (
                          <option key={b.id} value={b.id}>
                            {b.file_name} ({b.status})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <textarea
                    rows={2}
                    placeholder="Transfer notes or academic preferences (optional)"
                    value={admForm.notes}
                    onChange={(e) => setAdmForm({ ...admForm, notes: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg"
                  >
                    Submit Admission Application
                  </button>
                </form>

                {admissions.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Submitted Applications
                    </div>
                    {admissions.map((a: any) => (
                      <div key={a.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                        <div>
                          <div className="font-bold text-slate-900">{a.applicant_name}</div>
                          <div className="text-[11px] font-mono text-slate-500">{a.application_number}</div>
                        </div>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                          {a.stage.replace(/_/g, ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Document Request Center */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-900">Document & Certificate Request Center</h2>
                <form onSubmit={handleDocRequestSubmit} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Linked Student *</label>
                    <select
                      required
                      value={docForm.studentId}
                      onChange={(e) => setDocForm({ ...docForm, studentId: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Select linked child...</option>
                      {children.map((c: any) => (
                        <option key={c.id} value={c.id}>
                          {c.first_name} {c.last_name} ({c.admission_number})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Document Type *</label>
                    <select
                      value={docForm.documentType}
                      onChange={(e) => setDocForm({ ...docForm, documentType: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Official Academic Transcript">Official Academic Transcript</option>
                      <option value="Enrollment Verification Letter">Enrollment Verification Letter</option>
                      <option value="Fee Clearance Certificate">Fee Clearance Certificate</option>
                      <option value="Transfer Certificate">Transfer Certificate</option>
                      <option value="Attestation of Conduct">Attestation of Conduct</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Purpose *</label>
                    <input
                      type="text"
                      required
                      value={docForm.purpose}
                      onChange={(e) => setDocForm({ ...docForm, purpose: e.target.value })}
                      placeholder="e.g. Scholarship board or visa dossier"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={children.length === 0 || config.allow_document_requests === 0}
                    className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg disabled:opacity-50"
                  >
                    Submit Document Request to Secretary
                  </button>
                </form>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    My Document Requests
                  </div>
                  {docRequests.map((dr: any) => (
                    <div key={dr.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-slate-900">{dr.request_number}</span> ·{' '}
                          <span className="font-semibold">{dr.document_type}</span>
                        </div>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                            dr.status === 'fulfilled'
                              ? 'bg-emerald-100 text-emerald-800'
                              : dr.status === 'rejected'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {dr.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {dr.student_name} · Purpose: {dr.purpose}
                      </div>
                      {dr.resolution_notes && <div className="text-[11px] text-slate-500">{dr.resolution_notes}</div>}
                      {dr.fulfilled_file_id && (
                        <button
                          type="button"
                          onClick={() => downloadProtectedFile(dr.fulfilled_file_id, `${dr.request_number}.pdf`)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold rounded"
                        >
                          <Download className="w-3 h-3" />
                          Download Official Document
                        </button>
                      )}
                    </div>
                  ))}
                  {docRequests.length === 0 && (
                    <div className="text-xs text-slate-500">No document requests submitted yet.</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: NOTICES & COMMUNICATIONS */}
          {tab === 'messages' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={handleSendMessage} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Contact School Offices</h2>
                <select
                  value={msgForm.recipientRoleOrId}
                  onChange={(e) => setMsgForm({ ...msgForm, recipientRoleOrId: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="bursar">School Bursar (Fees & Receipts)</option>
                  <option value="school_secretary">School Secretary (Admissions & Documents)</option>
                  <option value="teacher">Class Teacher / Faculty</option>
                  <option value="principal">Principal's Office</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Subject *"
                  value={msgForm.subject}
                  onChange={(e) => setMsgForm({ ...msgForm, subject: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <textarea
                  required
                  rows={4}
                  placeholder="Message details *"
                  value={msgForm.body}
                  onChange={(e) => setMsgForm({ ...msgForm, body: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send Message
                </button>
              </form>

              <div className="space-y-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Personal Notifications & Reminders</h3>
                  <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                    {notifications.map((n: any) => (
                      <div key={n.id} className="py-2.5 text-xs">
                        <div className="font-bold text-slate-900">{n.title}</div>
                        <p className="text-slate-600 mt-0.5">{n.message}</p>
                        <div className="text-[10px] text-slate-400 mt-0.5">{String(n.created_at || '').slice(0, 16)}</div>
                      </div>
                    ))}
                    {notifications.length === 0 && (
                      <div className="py-4 text-xs text-slate-500">No alerts yet.</div>
                    )}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">School Announcements</h3>
                  <div className="divide-y divide-slate-100">
                    {announcements.map((a: any) => (
                      <div key={a.id} className="py-2.5 text-xs">
                        <div className="font-bold text-slate-900">{a.title}</div>
                        <p className="text-slate-600 mt-0.5">{a.content}</p>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {a.published_by} · {String(a.created_at || '').slice(0, 10)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'online_classes' && (
        <VirtualClassroomHub mode="parent" />
      )}

      {receiptModal && (
        <OfficialReceiptModal
          payment={receiptModal}
          schoolName={currentSchool.name}
          schoolMotto={currentSchool.motto}
          schoolLogoUrl={currentSchool.logoUrl}
          schoolContact={[currentSchool.email, currentSchool.phone].filter(Boolean).join(' · ')}
          onClose={() => setReceiptModal(null)}
          onPrintedCountUpdated={() => loadDashboard()}
        />
      )}

      {reportModal && (
        <OfficialReportCardModal
          reportCard={reportModal}
          schoolName={currentSchool.name}
          schoolMotto={currentSchool.motto}
          schoolAddress={
            typeof currentSchool.address === 'string'
              ? currentSchool.address
              : [
                  (currentSchool.address as any)?.street,
                  (currentSchool.address as any)?.city,
                  (currentSchool.address as any)?.region,
                  (currentSchool.address as any)?.country,
                ]
                  .filter(Boolean)
                  .join(', ')
          }
          schoolContact={[currentSchool.phone, currentSchool.email].filter(Boolean).join(' · ')}
          ministryLabels={governancePolicy?.ministryLabels}
          onClose={() => setReportModal(null)}
        />
      )}
    </div>
  );
};
