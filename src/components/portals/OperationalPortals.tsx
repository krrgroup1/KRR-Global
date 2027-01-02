import React, { useEffect, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import { CertificatesAndHonoursPanel } from '../academics/CertificatesAndHonoursPanel.tsx';
import {
  DollarSign,
  Receipt,
  RotateCcw,
  Download,
  Printer,
  FilePlus2,
  UserPlus,
  GraduationCap,
  FileText,
  Award,
  Calendar,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  LogOut,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Plus,
  Search,
  Bell,
  Clock,
  XCircle,
  ScanLine,
  Upload,
  Eye,
  History,
  X,
} from 'lucide-react';
import { OfficialReceiptModal } from '../common/OfficialPrintModals.tsx';
import { ReportCardExportPanel } from '../reportcards/ReportCardExportPanel.tsx';

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ============================================================================
// 4.3 BURSAR & FINANCE PORTAL
// ============================================================================
export const BursarPortal: React.FC<{ onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const { currentUser, hasPerm } = useAuth();
  const { currentSchool, currentConfig, governancePolicy, formatSchoolMoney } = useTenant();

  const [tab, setTab] = useState<'overview' | 'verification' | 'invoices' | 'installments' | 'ledger' | 'structures'>('overview');
  const [invoices, setInvoices] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [feeStructures, setFeeStructures] = useState<any[]>([]);
  const [feeCategories, setFeeCategories] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [classLevels, setClassLevels] = useState<any[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [installmentItems, setInstallmentItems] = useState<any[]>([]);
  const [installmentPlans, setInstallmentPlans] = useState<any[]>([]);
  const [reminders, setReminders] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null);
  const [payForm, setPayForm] = useState({ amount: '', paymentMethod: 'momo', referenceCode: '', notes: '', feeCategoryLabel: '' });
  const [newInvoiceForm, setNewInvoiceForm] = useState({ studentId: '', description: '', subtotal: '', discountTotal: '0', dueDate: new Date().toISOString().slice(0, 10) });
  const [newStructureForm, setNewStructureForm] = useState({ name: '', classLevelId: '', tuitionAmount: '', labFee: '0', otherFees: '0' });
  const [instForm, setInstForm] = useState({ invoiceId: '', planTitle: '2-Installment Tuition Schedule', count: '2', firstDueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), graceDays: '7' });
  const [reversalTarget, setReversalTarget] = useState<any | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [refundTarget, setRefundTarget] = useState<any | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectInternalNotes, setRejectInternalNotes] = useState('');
  const [verifSearch, setVerifSearch] = useState('');
  const [verifStatusFilter, setVerifStatusFilter] = useState<'queue' | 'all' | 'pending_bursar_approval' | 'under_review' | 'approved' | 'rejected'>('queue');
  const [verifDateFrom, setVerifDateFrom] = useState('');
  const [verifDateTo, setVerifDateTo] = useState('');
  const [evidenceModal, setEvidenceModal] = useState<any | null>(null);
  const [reviewModal, setReviewModal] = useState<{ payment: any; internalNotes: string } | null>(null);
  const [historyModal, setHistoryModal] = useState<{ payment: any; history: any[]; internalReviewNotes: string } | null>(null);
  const [adjTarget, setAdjTarget] = useState<any | null>(null);
  const [adjForm, setAdjForm] = useState({ adjustmentType: 'Scholarship / Merit Aid', amount: '', reason: '' });
  const [summaryReport, setSummaryReport] = useState<any | null>(null);
  const [receiptModal, setReceiptModal] = useState<any | null>(null);

  const financeEnabled = currentConfig.modules.finance !== false;

  const load = async () => {
    if (!financeEnabled) return;
    try {
      const [invRes, payRes, fsRes, fcRes, stuRes, acadRes, pmRes, instRes, remRes, repRes] = await Promise.all([
        apiClient.get('/finance/invoices'),
        apiClient.get('/finance/payments'),
        apiClient.get('/finance/fee-structures'),
        apiClient.get('/finance/fee-categories').catch(() => ({ feeCategories: [] })),
        apiClient.get('/students').catch(() => ({ students: [] })),
        apiClient.get('/academic/overview').catch(() => ({ classLevels: [] })),
        apiClient.get('/payment-methods?enabledOnly=true').catch(() => ({ paymentMethods: [] })),
        apiClient.get('/finance/installments').catch(() => ({ plans: [], items: [] })),
        apiClient.get('/finance/reminders').catch(() => ({ reminders: [] })),
        apiClient.get('/finance/reports/summary').catch(() => null),
      ]);
      setInvoices(invRes.invoices || []);
      setPayments(payRes.payments || []);
      setFeeStructures(fsRes.feeStructures || []);
      setFeeCategories(fcRes.feeCategories || []);
      setStudents(stuRes.students || []);
      setClassLevels(acadRes.classLevels || []);
      setInstallmentPlans(instRes.plans || []);
      setInstallmentItems(instRes.items || []);
      setReminders(remRes.reminders || []);
      setSummaryReport(repRes);
      const methods = pmRes.paymentMethods || [];
      setPaymentMethods(methods);
      if (methods.length > 0) {
        setPayForm((p) =>
          methods.some((m: any) => m.code === p.paymentMethod) ? p : { ...p, paymentMethod: methods[0].code }
        );
      }
      if (stuRes.students?.length && !newInvoiceForm.studentId) {
        setNewInvoiceForm((p) => ({ ...p, studentId: stuRes.students[0].id }));
      }
      if (invRes.invoices?.length && !instForm.invoiceId) {
        const openInv = invRes.invoices.find((i: any) => Number(i.balance_amount) > 0) || invRes.invoices[0];
        setInstForm((p) => ({ ...p, invoiceId: openInv.id }));
      }
      if (acadRes.classLevels?.length && !newStructureForm.classLevelId) {
        setNewStructureForm((p) => ({ ...p, classLevelId: acadRes.classLevels[0].id }));
      }
    } catch (e: any) {
      setStatusMsg({ type: 'err', text: e.message || 'Unable to load financial data.' });
    }
  };

  useEffect(() => {
    load();
  }, [financeEnabled]);

  if (!financeEnabled) {
    return (
      <div className="p-8 max-w-3xl mx-auto">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <Lock className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900">Finance & Bursary Module Disabled</h2>
          <p className="text-xs text-slate-500">
            This module is currently turned off by the Super Administrator. Historical ledger records remain safely preserved.
          </p>
        </div>
      </div>
    );
  }

  const totalBilled = invoices.reduce((s, i) => s + Number(i.total_amount || 0), 0);
  const totalCollected = invoices.reduce((s, i) => s + Number(i.paid_amount || 0), 0);
  const totalOutstanding = invoices.reduce((s, i) => s + Number(i.balance_amount || 0), 0);
  const collectionRate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) return;
    setStatusMsg(null);
    try {
      const res = await apiClient.post('/finance/payments', {
        invoiceId: selectedInvoice.id,
        amount: Number(payForm.amount),
        paymentMethod: payForm.paymentMethod,
        referenceCode: payForm.referenceCode,
        notes: payForm.notes,
        feeCategoryLabel: payForm.feeCategoryLabel || undefined,
      });
      setStatusMsg({ type: 'ok', text: `Payment recorded. Receipt ${res.payment.receipt_number} issued.` });
      setSelectedInvoice(null);
      setPayForm({
        amount: '',
        paymentMethod: paymentMethods[0]?.code || 'momo',
        referenceCode: '',
        notes: '',
        feeCategoryLabel: '',
      });
      await load();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message || 'Payment failed.' });
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      const res = await apiClient.post('/finance/invoices', {
        studentId: newInvoiceForm.studentId,
        description: newInvoiceForm.description,
        subtotal: Number(newInvoiceForm.subtotal),
        discountTotal: Number(newInvoiceForm.discountTotal) || 0,
        dueDate: newInvoiceForm.dueDate,
      });
      setStatusMsg({ type: 'ok', text: `Issued invoice ${res.invoiceNumber}.` });
      setNewInvoiceForm((p) => ({ ...p, description: '', subtotal: '', discountTotal: '0' }));
      await load();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message });
    }
  };

  const handleCreateStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      await apiClient.post('/finance/fee-structures', {
        name: newStructureForm.name,
        classLevelId: newStructureForm.classLevelId,
        tuitionAmount: Number(newStructureForm.tuitionAmount),
        labFee: Number(newStructureForm.labFee) || 0,
        otherFees: Number(newStructureForm.otherFees) || 0,
      });
      setStatusMsg({ type: 'ok', text: 'Fee structure saved.' });
      setNewStructureForm((p) => ({ ...p, name: '', tuitionAmount: '' }));
      await load();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message });
    }
  };

  const handleReversePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversalTarget) return;
    setStatusMsg(null);
    try {
      const res = await apiClient.post(`/finance/payments/${reversalTarget.id}/reverse`, { reason: reversalReason });
      setStatusMsg({ type: 'ok', text: `Immutable reversal ${res.reversalReceipt} posted.` });
      setReversalTarget(null);
      setReversalReason('');
      await load();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message });
    }
  };

  const handleVerifyPayment = async (
    paymentId: string,
    action: 'approve' | 'reject',
    reason?: string,
    internalNotes?: string
  ) => {
    setStatusMsg(null);
    if (action === 'reject' && (!reason || reason.trim().length < 3)) {
      setStatusMsg({ type: 'err', text: 'A clear rejection reason (minimum 3 characters) is required.' });
      return;
    }
    try {
      const res = await apiClient.patch(`/finance/payments/${paymentId}/verify`, {
        action,
        rejectionReason: reason?.trim(),
        internalNotes: internalNotes?.trim(),
      });
      setStatusMsg({
        type: 'ok',
        text:
          action === 'approve'
            ? `Verified & approved! Official receipt ${res.payment?.receipt_number || ''} issued and invoice balance updated.`
            : 'Payment submission rejected and parent notified.',
      });
      setRejectTarget(null);
      setRejectReason('');
      setRejectInternalNotes('');
      await load();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message || 'Verification failed.' });
    }
  };

  const handleOpenEvidence = async (payment: any) => {
    setStatusMsg(null);
    try {
      const res = await apiClient.get(`/finance/payments/${payment.id}/evidence`);
      setEvidenceModal({ payment, ...res });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message || 'Unable to load proof of payment.' });
    }
  };

  const handleStartReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal) return;
    setStatusMsg(null);
    try {
      await apiClient.patch(`/finance/payments/${reviewModal.payment.id}/review`, {
        internalNotes: reviewModal.internalNotes,
      });
      setStatusMsg({ type: 'ok', text: `Payment ${reviewModal.payment.receipt_number} marked Under Review.` });
      setReviewModal(null);
      await load();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message || 'Unable to mark payment under review.' });
    }
  };

  const handleOpenHistory = async (payment: any) => {
    setStatusMsg(null);
    try {
      const res = await apiClient.get(`/finance/payments/${payment.id}/history`);
      setHistoryModal({
        payment,
        history: res.history || [],
        internalReviewNotes: res.internalReviewNotes || '',
      });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message || 'Unable to load payment history.' });
    }
  };

  const handleRefundPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setStatusMsg(null);
    try {
      const res = await apiClient.post(`/finance/payments/${refundTarget.id}/refund`, {
        amount: Number(refundAmount || refundTarget.amount),
        reason: refundReason,
      });
      setStatusMsg({ type: 'ok', text: `Authorized refund voucher ${res.refundReceipt} recorded.` });
      setRefundTarget(null);
      setRefundReason('');
      setRefundAmount('');
      await load();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message || 'Refund failed.' });
    }
  };

  const handleApplyAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjTarget) return;
    setStatusMsg(null);
    try {
      await apiClient.patch(`/finance/invoices/${adjTarget.id}/adjustment`, {
        adjustmentType: adjForm.adjustmentType,
        amount: Number(adjForm.amount),
        reason: adjForm.reason,
      });
      setStatusMsg({
        type: 'ok',
        text: `Applied ${adjForm.adjustmentType} of $${Number(adjForm.amount).toLocaleString()} to ${adjTarget.invoice_number}.`,
      });
      setAdjTarget(null);
      setAdjForm({ adjustmentType: 'Scholarship / Merit Aid', amount: '', reason: '' });
      await load();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message || 'Adjustment failed.' });
    }
  };

  const handleCreateInstallmentPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const inv = invoices.find((i) => i.id === instForm.invoiceId);
    if (!inv) return;
    const count = Math.max(1, Math.min(6, Number(instForm.count) || 2));
    const totalBal = Number(inv.balance_amount || inv.total_amount || 0);
    const perPart = Math.round((totalBal / count) * 100) / 100;
    const startMs = new Date(`${instForm.firstDueDate}T00:00:00Z`).getTime();
    const items = Array.from({ length: count }).map((_, idx) => {
      const amt = idx === count - 1 ? Math.round((totalBal - perPart * (count - 1)) * 100) / 100 : perPart;
      const due = new Date(startMs + idx * 30 * 86_400_000).toISOString().slice(0, 10);
      return {
        label: `Installment #${idx + 1}`,
        amountDue: amt,
        dueDate: due,
        graceDays: Number(instForm.graceDays) || 7,
      };
    });
    try {
      await apiClient.post('/finance/installments', {
        invoiceId: inv.id,
        planTitle: instForm.planTitle,
        installments: items,
      });
      setStatusMsg({ type: 'ok', text: `Created ${count}-installment payment plan for ${inv.invoice_number}.` });
      await load();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message || 'Failed to create installment plan.' });
    }
  };

  const handleDispatchReminders = async (forceAllUnpaid: boolean) => {
    setStatusMsg(null);
    try {
      const res = await apiClient.post('/finance/reminders/dispatch', { forceAllUnpaid });
      setStatusMsg({
        type: 'ok',
        text: `Processed ${res.checked} unpaid installments: ${res.inAppSent} in-app alerts, ${res.emailsSent} emails sent, ${res.skippedDuplicate} deduplicated.`,
      });
      await load();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message || 'Reminder dispatch failed.' });
    }
  };

  const pendingApprovals = payments.filter(
    (p) => p.approval_status === 'pending_bursar_approval' || p.approval_status === 'under_review'
  );
  const submittedOnlyCount = payments.filter((p) => p.approval_status === 'pending_bursar_approval').length;
  const underReviewCount = payments.filter((p) => p.approval_status === 'under_review').length;
  const approvedCount = payments.filter((p) => p.approval_status === 'approved').length;
  const rejectedCount = payments.filter((p) => p.approval_status === 'rejected').length;
  const totalSubmittedAmt = payments
    .filter((p) => p.entry_type === 'payment')
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalVerifiedAmt = payments
    .filter((p) => p.entry_type === 'payment' && p.approval_status === 'approved')
    .reduce((s, p) => s + Number(p.amount || 0), 0);

  const methodTotals = payments
    .filter((p) => p.entry_type === 'payment')
    .reduce<Record<string, number>>((acc, p) => {
      const key = String(p.payment_method || 'other').toUpperCase();
      acc[key] = (acc[key] || 0) + Number(p.amount || 0);
      return acc;
    }, {});

  const filteredVerificationRows = payments
    .filter((p) => p.entry_type === 'payment')
    .filter((p) => {
      if (verifStatusFilter === 'queue') {
        return p.approval_status === 'pending_bursar_approval' || p.approval_status === 'under_review';
      }
      if (verifStatusFilter !== 'all') {
        return p.approval_status === verifStatusFilter;
      }
      return true;
    })
    .filter((p) => {
      const q = verifSearch.trim().toLowerCase();
      if (!q) return true;
      return [p.student_name, p.admission_number, p.reference_code, p.receipt_number, p.invoice_number, p.payer_phone]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    })
    .filter((p) => {
      const d = String(p.payment_date || p.created_at || '').slice(0, 10);
      if (verifDateFrom && d < verifDateFrom) return false;
      if (verifDateTo && d > verifDateTo) return false;
      return true;
    });

  const exportCashbook = () => {
    downloadCsv(
      `cashbook_${currentSchool.tenantCode}_${new Date().toISOString().slice(0, 10)}.csv`,
      ['Receipt #', 'Invoice #', 'Student', 'Type', 'Status', 'Amount', 'Currency', 'Method', 'Reference', 'Recorded By', 'Date'],
      payments.map((p) => [
        p.receipt_number,
        p.invoice_number,
        p.student_name,
        p.entry_type,
        p.approval_status || 'approved',
        p.amount,
        p.currency,
        p.payment_method,
        p.reference_code,
        p.recorded_by_name,
        p.created_at,
      ])
    );
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 font-medium">
            Bursar & Treasury Portal · {currentSchool.name} · {currentUser.displayName}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Bursary, Fee Verification & Immutable Cashbook</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['overview', 'Overview'],
              ['verification', `Verification Queue (${pendingApprovals.length})`],
              ['invoices', 'Invoices'],
              ['installments', 'Installments & Reminders'],
              ['ledger', 'Ledger & Receipts'],
              ['structures', 'Fee Schedules'],
            ] as const
          ).map(([t, label]) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                tab === t
                  ? 'bg-slate-900 text-white border-slate-900'
                  : t === 'verification' && pendingApprovals.length > 0
                    ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onNavigate('super_fee_receipts')}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
          >
            <span>Fee Engine &amp; Bursar Signature</span>
          </button>
          <button
            type="button"
            onClick={exportCashbook}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Cashbook CSV</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
            statusMsg.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{statusMsg.text}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="font-bold">✕</button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Tuition Billed</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{formatSchoolMoney(totalBilled)}</div>
          <div className="text-[11px] text-slate-500 mt-1">{invoices.length} active invoices</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Collected</div>
          <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">{formatSchoolMoney(totalCollected)}</div>
          <div className="text-[11px] text-emerald-700 mt-1">{collectionRate}% collection rate</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Outstanding Receivables</div>
          <div className="text-2xl font-bold text-amber-700 tabular-nums mt-1">{formatSchoolMoney(totalOutstanding)}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            {invoices.filter((i) => Number(i.balance_amount) > 0).length} invoices with balance
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Ledger Entries</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{payments.length}</div>
          <div className="text-[11px] text-slate-500 mt-1">Append-only immutable journal</div>
        </div>
      </div>

      {tab === 'verification' && (
        <div className="space-y-4">
          {/* Verification Summary Counters */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-amber-200 rounded-xl p-3.5">
              <div className="text-[11px] font-semibold text-amber-800">Submitted (Pending)</div>
              <div className="text-2xl font-bold text-amber-900 tabular-nums mt-0.5">{submittedOnlyCount}</div>
            </div>
            <div className="bg-white border border-blue-200 rounded-xl p-3.5">
              <div className="text-[11px] font-semibold text-blue-800">Under Review</div>
              <div className="text-2xl font-bold text-blue-900 tabular-nums mt-0.5">{underReviewCount}</div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5">
              <div className="text-[11px] font-semibold text-emerald-800">Verified</div>
              <div className="text-2xl font-bold text-emerald-900 tabular-nums mt-0.5">{approvedCount}</div>
            </div>
            <div className="bg-white border border-rose-200 rounded-xl p-3.5">
              <div className="text-[11px] font-semibold text-rose-800">Rejected</div>
              <div className="text-2xl font-bold text-rose-900 tabular-nums mt-0.5">{rejectedCount}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 col-span-2 sm:col-span-1">
              <div className="text-[11px] font-semibold text-slate-600">Submitted vs Verified</div>
              <div className="text-xs font-bold text-slate-900 tabular-nums mt-1">
                {formatSchoolMoney(totalVerifiedAmt)} / {formatSchoolMoney(totalSubmittedAmt)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                {Object.entries(methodTotals)
                  .slice(0, 3)
                  .map(([m, amt]) => `${m}: ${Math.round(amt).toLocaleString()}`)
                  .join(' · ') || 'No submissions'}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-600" />
                    Bursar Payment Evidence &amp; Verification Workspace
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Inspect proof-of-payment files, record internal audit notes, approve official QR receipts, or reject with a mandatory reason.
                  </p>
                </div>
              </div>

              {/* Search & Filters */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={verifSearch}
                    onChange={(e) => setVerifSearch(e.target.value)}
                    placeholder="Search student, admission #, ref..."
                    className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <select
                  value={verifStatusFilter}
                  onChange={(e) => setVerifStatusFilter(e.target.value as any)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="queue">Active Queue ({pendingApprovals.length})</option>
                  <option value="pending_bursar_approval">Submitted Only ({submittedOnlyCount})</option>
                  <option value="under_review">Under Review ({underReviewCount})</option>
                  <option value="approved">Verified ({approvedCount})</option>
                  <option value="rejected">Rejected ({rejectedCount})</option>
                  <option value="all">All Submissions</option>
                </select>
                <input
                  type="date"
                  value={verifDateFrom}
                  onChange={(e) => setVerifDateFrom(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg"
                  title="From date"
                />
                <input
                  type="date"
                  value={verifDateTo}
                  onChange={(e) => setVerifDateTo(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg"
                  title="To date"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {filteredVerificationRows.map((p) => {
                const rawSt = String(p.approval_status || 'pending_bursar_approval');
                const badgeClass =
                  rawSt === 'approved'
                    ? 'bg-emerald-100 text-emerald-800'
                    : rawSt === 'rejected'
                      ? 'bg-rose-100 text-rose-800'
                      : rawSt === 'under_review'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-amber-100 text-amber-900';
                const badgeLabel =
                  rawSt === 'approved'
                    ? 'Verified'
                    : rawSt === 'rejected'
                      ? 'Rejected'
                      : rawSt === 'under_review'
                        ? 'Under Review'
                        : 'Submitted';
                return (
                  <div key={p.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{p.student_name}</span>
                        {p.admission_number && (
                          <span className="font-mono text-[11px] text-slate-500">({p.admission_number})</span>
                        )}
                        <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded">{p.receipt_number}</span>
                        <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${badgeClass}`}>
                          {badgeLabel}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600">
                        Invoice: <strong className="font-mono">{p.invoice_number}</strong> · Amount:{' '}
                        <strong className="text-slate-900">{p.currency} {Number(p.amount).toLocaleString()}</strong> · Channel:{' '}
                        <strong className="uppercase">{p.payment_provider || p.payment_method}</strong> · Ref:{' '}
                        <strong className="font-mono text-blue-800">{p.reference_code || '—'}</strong>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Paid: <strong>{p.payment_date || String(p.created_at || '').slice(0, 10)}</strong>
                        {p.payer_phone ? ` · Payer Phone: ${p.payer_phone}` : ''}
                        {p.merchant_account ? ` · Merchant: ${p.merchant_account}` : ''}
                        {p.evidence_file_name ? ` · Proof: ${p.evidence_file_name}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Submitted by {p.recorded_by_name} on {String(p.created_at || '').slice(0, 16).replace('T', ' ')}
                        {p.notes ? ` · ${p.notes}` : ''}
                      </div>
                      {rawSt === 'rejected' && p.rejection_reason && (
                        <div className="text-[11px] text-rose-700 font-medium">Rejection Reason: {p.rejection_reason}</div>
                      )}
                      {p.internal_review_notes && (
                        <div className="text-[11px] text-blue-800 bg-blue-50 border border-blue-100 px-2 py-1 rounded inline-block">
                          Internal Note: {p.internal_review_notes}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {p.evidence_file_id && (
                        <button
                          type="button"
                          onClick={() => handleOpenEvidence(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-xs font-semibold hover:bg-blue-100"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Evidence
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenHistory(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100"
                      >
                        <History className="w-3.5 h-3.5" />
                        History
                      </button>
                      {(rawSt === 'pending_bursar_approval' || rawSt === 'under_review') && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setReviewModal({
                                payment: p,
                                internalNotes: p.internal_review_notes || '',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100"
                          >
                            {rawSt === 'under_review' ? 'Update Notes' : 'Start Review'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVerifyPayment(p.id, 'approve')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approve &amp; Issue Receipt
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectTarget(p);
                              setRejectReason('');
                              setRejectInternalNotes(p.internal_review_notes || '');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </>
                      )}
                      {rawSt === 'approved' && (
                        <button
                          type="button"
                          onClick={() => setReceiptModal(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          QR Receipt
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {filteredVerificationRows.length === 0 && (
                <div className="p-8 text-center text-xs text-slate-500">
                  No payment submissions match the selected status and filter criteria.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'installments' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form onSubmit={handleCreateInstallmentPlan} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit">
              <h3 className="text-sm font-bold text-slate-900">Create Invoice Installment Schedule</h3>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Target Invoice</label>
                <select
                  value={instForm.invoiceId}
                  onChange={(e) => setInstForm({ ...instForm, invoiceId: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                >
                  {invoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number} — {inv.student_name} (Bal: {inv.currency} {inv.balance_amount})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Plan Title</label>
                <input
                  required
                  value={instForm.planTitle}
                  onChange={(e) => setInstForm({ ...instForm, planTitle: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Installments (1-6)</label>
                  <input
                    type="number"
                    min="1"
                    max="6"
                    value={instForm.count}
                    onChange={(e) => setInstForm({ ...instForm, count: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Grace Days</label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={instForm.graceDays}
                    onChange={(e) => setInstForm({ ...instForm, graceDays: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">First Installment Due Date</label>
                <input
                  type="date"
                  required
                  value={instForm.firstDueDate}
                  onChange={(e) => setInstForm({ ...instForm, firstDueDate: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">
                Generate Installment Schedule
              </button>
            </form>

            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Active Installment Tranches ({installmentItems.length})</h3>
                  <p className="text-xs text-slate-500">Tracked automatically against invoice balances and due dates.</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleDispatchReminders(false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    Run Scheduled Rules
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDispatchReminders(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    Send Due/Overdue Alerts Now
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Student & Invoice</th>
                      <th className="py-2 px-3">Tranche</th>
                      <th className="py-2 px-3">Due Date</th>
                      <th className="py-2 px-3 text-right">Due</th>
                      <th className="py-2 px-3 text-right">Paid</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {installmentItems.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-900">{item.student_name}</div>
                          <div className="text-[11px] font-mono text-slate-500">{item.invoice_number}</div>
                        </td>
                        <td className="py-2 px-3">{item.label}</td>
                        <td className="py-2 px-3 font-mono">{item.due_date}</td>
                        <td className="py-2 px-3 text-right tabular-nums">{formatSchoolMoney(item.amount_due, item.currency)}</td>
                        <td className="py-2 px-3 text-right tabular-nums text-emerald-700">{formatSchoolMoney(item.amount_paid, item.currency)}</td>
                        <td className="py-2 px-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              item.status === 'paid'
                                ? 'bg-emerald-100 text-emerald-800'
                                : item.status === 'overdue'
                                  ? 'bg-rose-100 text-rose-800'
                                  : item.status === 'due_soon'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {String(item.status).replace(/_/g, ' ')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pt-3 border-t border-slate-200">
                <h4 className="text-xs font-bold text-slate-800 mb-2">Automated & Manual Reminder Delivery Log ({reminders.length})</h4>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-[11px]">
                  {reminders.map((rem) => (
                    <div key={rem.id} className="py-2 flex items-center justify-between gap-3">
                      <div>
                        <span className="font-semibold text-slate-800">{rem.student_name}</span> ·{' '}
                        <span className="uppercase font-mono text-blue-700">{rem.channel}</span> ·{' '}
                        <span className="text-slate-500">{rem.rule_key}</span>
                        <div className="text-slate-500">{rem.recipient_email || rem.recipient_phone || 'In-app guardian account'}</div>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 font-semibold uppercase ${
                          rem.status === 'sent' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {rem.status}
                      </span>
                    </div>
                  ))}
                  {reminders.length === 0 && (
                    <div className="py-3 text-slate-500">No reminders logged yet. Click &quot;Send Due/Overdue Alerts Now&quot; to run a dispatch cycle.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'overview' && (
        <div className="space-y-6">
          {summaryReport && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Daily, Weekly & Monthly Bursary Financial Summary</h2>
                  <p className="text-xs text-slate-500">School tuition & fee ledger only (strictly isolated from platform SaaS revenue).</p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 print:hidden"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Financial Summary</span>
                </button>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Collected Today</div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">{formatSchoolMoney(summaryReport.dailyCollected || 0)}</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Last 7 Days</div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">{formatSchoolMoney(summaryReport.weeklyCollected || 0)}</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Current Month</div>
                  <div className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5">{formatSchoolMoney(summaryReport.monthlyCollected || 0)}</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Refunds & Reversals</div>
                  <div className="text-lg font-bold text-rose-700 tabular-nums mt-0.5">{formatSchoolMoney(summaryReport.totalRefundsAndReversals || 0)}</div>
                </div>
              </div>
              {Object.keys(summaryReport.byChannel || {}).length > 0 && (
                <div className="flex flex-wrap gap-2 text-[11px] pt-1">
                  {Object.entries(summaryReport.byChannel).map(([ch, val]) => (
                    <span key={ch} className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-mono text-slate-800">
                      {ch}: <strong>{formatSchoolMoney(Number(val))}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Outstanding Student Balances</h2>
              <button type="button" onClick={() => setTab('invoices')} className="text-xs font-semibold text-blue-700">
                Collect Payment
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {invoices
                .filter((i) => Number(i.balance_amount) > 0)
                .map((inv) => (
                  <div key={inv.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        {inv.student_name} · <span className="font-mono text-slate-500">{inv.invoice_number}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">{inv.description} · Due {inv.due_date}</div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-bold text-amber-700 tabular-nums">{formatSchoolMoney(inv.balance_amount, inv.currency)}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedInvoice(inv);
                          setPayForm((p) => ({ ...p, amount: String(inv.balance_amount) }));
                          setTab('invoices');
                        }}
                        className="px-2.5 py-1 bg-slate-900 text-white text-[11px] font-semibold rounded"
                      >
                        Pay
                      </button>
                    </div>
                  </div>
                ))}
              {invoices.filter((i) => Number(i.balance_amount) > 0).length === 0 && (
                <div className="py-6 text-center text-xs text-slate-500">All issued invoices are settled.</div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Recent Cashbook Transactions</h2>
              <button type="button" onClick={() => setTab('ledger')} className="text-xs font-semibold text-blue-700">
                Full Ledger
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {payments.slice(0, 6).map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {p.receipt_number} · {p.student_name}
                    </div>
                    <div className="text-[11px] text-slate-500 capitalize">
                      {p.entry_type} · {p.payment_method.replace('_', ' ')} · {String(p.approval_status || 'approved').replace(/_/g, ' ')}
                    </div>
                  </div>
                  <div className={`text-xs font-bold tabular-nums ${Number(p.amount) < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {Number(p.amount) < 0 ? '-' : '+'}{formatSchoolMoney(Math.abs(Number(p.amount)), p.currency)}
                  </div>
                </div>
              ))}
            </div>
          </div>
          </div>
        </div>
      )}

      {tab === 'invoices' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Student Invoices</h2>
              <span className="text-xs text-slate-500">{invoices.length} records</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3">Invoice</th>
                    <th className="py-2.5 px-3">Student</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3 text-right">Paid</th>
                    <th className="py-2.5 px-3 text-right">Balance</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">{inv.invoice_number}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{inv.student_name}</div>
                        <div className="text-[11px] text-slate-500">{inv.description}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatSchoolMoney(inv.total_amount, inv.currency)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700">{formatSchoolMoney(inv.paid_amount, inv.currency)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold text-amber-700">{formatSchoolMoney(inv.balance_amount, inv.currency)}</td>
                      <td className="py-2.5 px-3 capitalize text-slate-700">{inv.status.replace('_', ' ')}</td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {Number(inv.balance_amount) > 0 && hasPerm('finance', 'approve') && (
                          <button
                            type="button"
                            onClick={() => {
                              setAdjTarget(inv);
                              setAdjForm({ adjustmentType: 'Scholarship / Merit Aid', amount: '', reason: '' });
                            }}
                            className="px-2 py-1 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded text-[11px] font-semibold"
                          >
                            Grant Aid
                          </button>
                        )}
                        {Number(inv.balance_amount) > 0 && hasPerm('finance', 'create') ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedInvoice(inv);
                              setPayForm({
                                amount: String(inv.balance_amount),
                                paymentMethod: paymentMethods[0]?.code || 'momo',
                                referenceCode: '',
                                notes: '',
                                feeCategoryLabel: feeCategories[0]?.name || '',
                              });
                            }}
                            className="px-2.5 py-1 bg-slate-900 text-white rounded text-[11px] font-semibold"
                          >
                            Record Payment
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Settled</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-5">
            {selectedInvoice && (
              <form onSubmit={handleRecordPayment} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Record Payment · {selectedInvoice.invoice_number}</h3>
                  <button type="button" onClick={() => setSelectedInvoice(null)} className="text-xs text-slate-400">Cancel</button>
                </div>
                <div className="text-xs text-slate-600">
                  Student: <strong>{selectedInvoice.student_name}</strong> · Max balance: <strong className="tabular-nums">{formatSchoolMoney(selectedInvoice.balance_amount, selectedInvoice.currency)}</strong>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Amount ({selectedInvoice.currency || governancePolicy?.defaultCurrency || 'XAF'})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={selectedInvoice.balance_amount}
                    required
                    value={payForm.amount}
                    onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Active Payment Channel (MoMo / OM / Admin)</label>
                  <select
                    value={payForm.paymentMethod}
                    onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  >
                    {paymentMethods.length > 0 ? (
                      paymentMethods.map((pm) => (
                        <option key={pm.id} value={pm.code}>
                          {pm.name} ({pm.currency})
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="momo">MTN Mobile Money (MoMo)</option>
                        <option value="om">Orange Money (OM)</option>
                      </>
                    )}
                  </select>
                  {(() => {
                    const activeMethod = paymentMethods.find((m) => m.code === payForm.paymentMethod);
                    if (!activeMethod) return null;
                    return (
                      <div className="mt-1.5 p-2 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                        <div>
                          Merchant: <strong>{activeMethod.account_name}</strong> ·{' '}
                          <span className="font-mono">{activeMethod.account_number}</span>
                          {activeMethod.ussd_code ? ` · USSD ${activeMethod.ussd_code}` : ''}
                        </div>
                        {activeMethod.instructions && <div className="mt-0.5 text-slate-500">{activeMethod.instructions}</div>}
                      </div>
                    );
                  })()}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Bank / Transaction Reference</label>
                  <input
                    type="text"
                    value={payForm.referenceCode}
                    onChange={(e) => setPayForm({ ...payForm, referenceCode: e.target.value })}
                    placeholder="e.g. TXN-99410"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fee Category (Receipt Label)</label>
                  <select
                    value={payForm.feeCategoryLabel}
                    onChange={(e) => setPayForm({ ...payForm, feeCategoryLabel: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  >
                    <option value="">General School Fee / Installment</option>
                    {feeCategories.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}{cat.name_fr ? ` / ${cat.name_fr}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                  <input
                    type="text"
                    value={payForm.notes}
                    onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                    placeholder="Installment note"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">
                  Post Payment & Issue Receipt
                </button>
              </form>
            )}

            {hasPerm('finance', 'create') && (
              <form onSubmit={handleCreateInvoice} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Issue New Student Invoice</h3>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Student</label>
                  <select
                    required
                    value={newInvoiceForm.studentId}
                    onChange={(e) => setNewInvoiceForm({ ...newInvoiceForm, studentId: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.firstName} {s.lastName} ({s.admissionNumber})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fee Description</label>
                  <input
                    type="text"
                    required
                    value={newInvoiceForm.description}
                    onChange={(e) => setNewInvoiceForm({ ...newInvoiceForm, description: e.target.value })}
                    placeholder="e.g. Term 2 Tuition & Lab Levy"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Subtotal ({governancePolicy?.defaultCurrency || 'XAF'})</label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={newInvoiceForm.subtotal}
                      onChange={(e) => setNewInvoiceForm({ ...newInvoiceForm, subtotal: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Discount / Aid</label>
                    <input
                      type="number"
                      min="0"
                      value={newInvoiceForm.discountTotal}
                      onChange={(e) => setNewInvoiceForm({ ...newInvoiceForm, discountTotal: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    required
                    value={newInvoiceForm.dueDate}
                    onChange={(e) => setNewInvoiceForm({ ...newInvoiceForm, dueDate: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <button type="submit" className="w-full py-2 bg-blue-600 text-white text-xs font-bold rounded-lg">
                  Generate Invoice
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Immutable Payment & Reversal Ledger</h2>
              <p className="text-[11px] text-slate-500">Original payments are permanent; corrections require an authorized reversal entry with audit reason.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3">Receipt #</th>
                  <th className="py-2.5 px-3">Student & Invoice</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Method / Ref</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3">Recorded By</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => {
                  const hasReversal = payments.some((other) => other.parent_payment_id === p.id && other.entry_type === 'reversal');
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-semibold text-slate-900">{p.receipt_number}</div>
                        <span
                          className={`inline-block mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            p.approval_status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : p.approval_status === 'rejected'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {String(p.approval_status || 'approved').replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{p.student_name}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {p.invoice_number}{p.fee_category_label ? ` · ${p.fee_category_label}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 capitalize">
                        <span className={p.entry_type === 'reversal' || p.entry_type === 'refund' ? 'text-rose-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                          {p.entry_type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {p.payment_method.replace('_', ' ')} {p.reference_code ? `(${p.reference_code})` : ''}
                        {p.notes && <div className="text-[11px] text-slate-400">{p.notes}</div>}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-bold tabular-nums ${Number(p.amount) < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        <div>{Number(p.amount) < 0 ? '-' : ''}{p.currency || 'XAF'} {Math.abs(Number(p.amount)).toLocaleString()}</div>
                        {p.remaining_balance !== null && p.remaining_balance !== undefined && (
                          <div className="text-[10px] font-normal text-slate-500">
                            Bal after: {p.currency || 'XAF'} {Number(p.remaining_balance).toLocaleString()}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        <div>{p.recorded_by_name}</div>
                        <div className="text-[11px] text-slate-400 tabular-nums">{p.created_at.slice(0, 16).replace('T', ' ')}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setReceiptModal(p)}
                          className="inline-flex items-center space-x-1 px-2 py-1 border border-slate-200 rounded text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Receipt className="w-3 h-3" />
                          <span>{p.approval_status === 'approved' ? 'QR Receipt' : 'Ack'}</span>
                        </button>
                        {p.entry_type === 'payment' && p.approval_status === 'approved' && !hasReversal && hasPerm('finance', 'approve') && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setRefundTarget(p);
                                setRefundAmount(String(p.amount));
                                setRefundReason('');
                              }}
                              className="inline-flex items-center space-x-1 px-2 py-1 border border-amber-200 bg-amber-50 rounded text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              <span>Refund</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReversalTarget(p);
                                setReversalReason('');
                              }}
                              className="inline-flex items-center space-x-1 px-2 py-1 border border-rose-200 bg-rose-50 rounded text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reverse</span>
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'structures' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Configured Fee Structures</h2>
              <button
                type="button"
                onClick={() => onNavigate('super_fee_receipts')}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Manage Published Schedules &amp; Receipt Templates →
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3">Schedule &amp; Track</th>
                    <th className="py-2.5 px-3">Class / Trade</th>
                    <th className="py-2.5 px-3 text-right">Tuition</th>
                    <th className="py-2.5 px-3 text-right">Reg / Exam</th>
                    <th className="py-2.5 px-3 text-right">Lab / Pract. / Wkshop</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {feeStructures.map((f) => {
                    const regExam = Number(f.registration_fee || 0) + Number(f.exam_fee || 0);
                    const labWorkshop =
                      Number(f.lab_fee || 0) + Number(f.practical_fee || 0) + Number(f.workshop_fee || 0) + Number(f.other_fees || 0);
                    const total = Number(f.tuition_amount || 0) + regExam + labWorkshop;
                    const curr = f.currency || 'XAF';
                    return (
                      <tr key={f.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{f.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {[f.education_system_name, f.programme_name].filter(Boolean).join(' · ') || 'General School Schedule'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          <div>{f.class_level_name || 'All Levels'}</div>
                          {f.trade_code && <div className="text-[11px] font-mono text-slate-500">{f.trade_code}</div>}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{curr} {Number(f.tuition_amount || 0).toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{curr} {regExam.toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{curr} {labWorkshop.toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-900">{curr} {total.toLocaleString()}</td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            f.status === 'published'
                              ? 'bg-emerald-100 text-emerald-800'
                              : f.status === 'archived'
                                ? 'bg-slate-200 text-slate-600'
                                : 'bg-amber-100 text-amber-800'
                          }`}>
                            {f.status || 'published'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <form onSubmit={handleCreateStructure} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Define Fee Structure</h3>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Schedule Name</label>
              <input
                type="text"
                required
                value={newStructureForm.name}
                onChange={(e) => setNewStructureForm({ ...newStructureForm, name: e.target.value })}
                placeholder="e.g. Grade 11 Science Tuition"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Class Level</label>
              <select
                value={newStructureForm.classLevelId}
                onChange={(e) => setNewStructureForm({ ...newStructureForm, classLevelId: e.target.value })}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              >
                {classLevels.map((cl) => (
                  <option key={cl.id} value={cl.id}>{cl.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Tuition</label>
                <input
                  type="number"
                  required
                  value={newStructureForm.tuitionAmount}
                  onChange={(e) => setNewStructureForm({ ...newStructureForm, tuitionAmount: e.target.value })}
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Lab</label>
                <input
                  type="number"
                  value={newStructureForm.labFee}
                  onChange={(e) => setNewStructureForm({ ...newStructureForm, labFee: e.target.value })}
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Other</label>
                <input
                  type="number"
                  value={newStructureForm.otherFees}
                  onChange={(e) => setNewStructureForm({ ...newStructureForm, otherFees: e.target.value })}
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">
              Save Fee Structure
            </button>
          </form>
        </div>
      )}

      {/* Reversal Modal */}
      {reversalTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleReversePayment} className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Authorize Immutable Reversal</h3>
            <p className="text-xs text-slate-600">
              Posting a reversal for receipt <strong>{reversalTarget.receipt_number}</strong> (${Math.abs(reversalTarget.amount).toLocaleString()}) creates a compensating negative ledger entry while preserving the original payment permanently.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mandatory Audit Reason *</label>
              <textarea
                required
                minLength={5}
                rows={3}
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                placeholder="Explain bank dishonor, duplicate entry, or adjustment authorization..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end space-x-2">
              <button type="button" onClick={() => setReversalTarget(null)} className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 text-xs font-bold bg-rose-600 text-white rounded-lg">
                Post Reversal Entry
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject Pending Parent Payment Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Reject Payment Submission</h3>
            <p className="text-xs text-slate-600">
              Rejecting <strong>{rejectTarget.receipt_number}</strong> (Ref: {rejectTarget.reference_code}). The parent will see the rejection reason and invoice balance will remain unchanged.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rejection Reason (visible to parent) *
              </label>
              <textarea
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain clearly why the transaction reference or evidence could not be verified..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Internal Review Notes (staff only — never shown to parents)
              </label>
              <textarea
                rows={2}
                value={rejectInternalNotes}
                onChange={(e) => setRejectInternalNotes(e.target.value)}
                placeholder="Merchant statement check details or follow-up notes..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRejectTarget(null);
                  setRejectReason('');
                  setRejectInternalNotes('');
                }}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={rejectReason.trim().length < 3}
                onClick={() => handleVerifyPayment(rejectTarget.id, 'reject', rejectReason, rejectInternalNotes)}
                className="px-4 py-1.5 text-xs font-bold bg-rose-600 text-white rounded-lg disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Evidence Preview Modal */}
      {evidenceModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Proof of Payment — {evidenceModal.fileName}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {evidenceModal.payment.student_name} · Ref: <span className="font-mono">{evidenceModal.payment.reference_code}</span> ·{' '}
                  {(Number(evidenceModal.fileSize || 0) / 1024).toFixed(1)} KB · Uploaded by {evidenceModal.uploadedByName}
                </p>
              </div>
              <button type="button" onClick={() => setEvidenceModal(null)} className="p-1 rounded hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            {String(evidenceModal.mimeType || '').startsWith('image/') ? (
              <img
                src={evidenceModal.url}
                alt={evidenceModal.fileName}
                className="max-h-[60vh] w-auto mx-auto rounded-lg border border-slate-200 object-contain"
              />
            ) : (
              <div className="p-6 text-center bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                <FileText className="w-8 h-8 text-blue-700 mx-auto" />
                <p className="text-xs text-slate-700">PDF proof of payment document ready for review or download.</p>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <a
                href={evidenceModal.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold"
              >
                Open / Download Evidence
              </a>
              <button
                type="button"
                onClick={() => setEvidenceModal(null)}
                className="px-3.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Start Review / Internal Notes Modal */}
      {reviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleStartReview} className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Bursar Review Notes</h3>
            <p className="text-xs text-slate-600">
              Marking <strong>{reviewModal.payment.receipt_number}</strong> ({reviewModal.payment.student_name}) as{' '}
              <strong>Under Review</strong>. Internal notes are strictly hidden from parents.
            </p>
            <textarea
              rows={4}
              value={reviewModal.internalNotes}
              onChange={(e) => setReviewModal({ ...reviewModal, internalNotes: e.target.value })}
              placeholder="Record merchant reconciliation check, statement line ID, or questions..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewModal(null)} className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 text-xs font-bold bg-blue-700 text-white rounded-lg hover:bg-blue-800">
                Save &amp; Mark Under Review
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Payment Status History Modal */}
      {historyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-5 space-y-4 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Verification &amp; Status History</h3>
                <p className="text-[11px] text-slate-500">
                  {historyModal.payment.receipt_number} · {historyModal.payment.student_name}
                </p>
              </div>
              <button type="button" onClick={() => setHistoryModal(null)} className="p-1 rounded hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5">
              {historyModal.history.map((h) => (
                <div key={h.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold uppercase text-slate-900">
                      {h.fromStatus ? `${h.fromStatus} → ` : ''}{h.toStatus}
                    </span>
                    <span className="text-[10px] text-slate-500 tabular-nums">
                      {String(h.createdAt || '').slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    By <strong>{h.actorName || 'System'}</strong> ({h.actorRole || 'staff'})
                  </div>
                  {h.reason && <div className="text-slate-800">{h.reason}</div>}
                  {h.internalNotes && (
                    <div className="text-[11px] text-blue-800 bg-blue-50 border border-blue-100 rounded px-2 py-1">
                      Internal Note: {h.internalNotes}
                    </div>
                  )}
                </div>
              ))}
              {historyModal.history.length === 0 && (
                <p className="text-xs text-slate-500 text-center py-4">No status transition entries recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Refund Modal */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleRefundPayment} className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Issue Authorized Refund</h3>
            <p className="text-xs text-slate-600">
              Recording a refund against <strong>{refundTarget.receipt_number}</strong> appends a permanent refund entry to the ledger.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Refund Amount ({refundTarget.currency})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={refundTarget.amount}
                required
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Refund Justification *</label>
              <textarea
                required
                minLength={5}
                rows={3}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Overpayment credit or withdrawal refund approval..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRefundTarget(null)} className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 text-xs font-bold bg-amber-600 text-white rounded-lg">
                Post Refund Entry
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Scholarship / Exemption / Discount Modal */}
      {adjTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleApplyAdjustment} className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Grant Scholarship / Fee Exemption</h3>
            <p className="text-xs text-slate-600">
              Applying authorized reduction to <strong>{adjTarget.invoice_number}</strong> ({adjTarget.student_name}). Remaining balance: {formatSchoolMoney(adjTarget.balance_amount, adjTarget.currency)}.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Adjustment Category</label>
              <select
                value={adjForm.adjustmentType}
                onChange={(e) => setAdjForm({ ...adjForm, adjustmentType: e.target.value })}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              >
                <option value="Scholarship / Merit Aid">Scholarship / Merit Aid</option>
                <option value="Fee Exemption / Waiver">Fee Exemption / Waiver</option>
                <option value="Sibling / Staff Discount">Sibling / Staff Discount</option>
                <option value="Hardship Bursary Grant">Hardship Bursary Grant</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Discount / Exemption Amount ({adjTarget.currency || governancePolicy?.defaultCurrency || 'XAF'}) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={adjTarget.balance_amount}
                required
                value={adjForm.amount}
                onChange={(e) => setAdjForm({ ...adjForm, amount: e.target.value })}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Authorization Reason *</label>
              <textarea
                required
                minLength={4}
                rows={3}
                value={adjForm.reason}
                onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })}
                placeholder="Principal / Bursar waiver approval note..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdjTarget(null)} className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 text-xs font-bold bg-slate-900 text-white rounded-lg">
                Apply Adjustment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Official QR Receipt Modal */}
      {receiptModal && (
        <OfficialReceiptModal
          payment={receiptModal}
          schoolName={currentSchool.name}
          schoolMotto={currentSchool.motto}
          schoolLogoUrl={currentSchool.logoUrl}
          schoolContact={[currentSchool.email, currentSchool.phone].filter(Boolean).join(' · ')}
          onClose={() => setReceiptModal(null)}
          onPrintedCountUpdated={() => load()}
        />
      )}
    </div>
  );
};

// ============================================================================
// 4.4 SCHOOL SECRETARY & REGISTRAR PORTAL
// ============================================================================
export const SecretaryPortal: React.FC<{ onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const { currentUser } = useAuth();
  const { currentSchool, currentConfig } = useTenant();

  const [tab, setTab] = useState<'admissions' | 'students' | 'report_cards' | 'documents' | 'doc_requests' | 'booklet_ocr' | 'certificates' | 'correspondence'>('admissions');
  const [admissions, setAdmissions] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [classLevels, setClassLevels] = useState<any[]>([]);
  const [classSections, setClassSections] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [certificates, setCertificates] = useState<any[]>([]);
  const [docRequests, setDocRequests] = useState<any[]>([]);
  const [booklets, setBooklets] = useState<any[]>([]);
  const [comms, setComms] = useState<any>({ meetings: [], messages: [] });
  const [search, setSearch] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [certPreview, setCertPreview] = useState<any | null>(null);
  const [fulfillUpload, setFulfillUpload] = useState<Record<string, { fileName: string; mimeType: string; base64Content: string }>>({});

  const [admForm, setAdmForm] = useState({ applicantName: '', dateOfBirth: '2011-05-12', gender: 'female', targetClassLevelId: '', guardianName: '', guardianEmail: '', guardianPhone: '', notes: '' });
  const [stuForm, setStuForm] = useState({ firstName: '', lastName: '', gender: 'female', dateOfBirth: '2010-08-15', currentClassLevelId: '', currentSectionId: '', guardianName: '', guardianPhone: '', guardianEmail: '' });
  const [docForm, setDocForm] = useState({ title: '', category: 'correspondence', accessLevel: 'internal', fileName: '', mimeType: '', base64Content: '' });
  const [certForm, setCertForm] = useState({ studentId: '', certificateType: 'Enrollment Attestation', remarks: '' });
  const [msgForm, setMsgForm] = useState({ recipientRoleOrId: 'principal', subject: '', body: '' });

  const load = async () => {
    try {
      const [stuRes, acadRes, docRes, cmRes, drRes, bkRes] = await Promise.all([
        apiClient.get('/students'),
        apiClient.get('/academic/overview'),
        apiClient.get('/documents'),
        apiClient.get('/comms/overview'),
        apiClient.get('/document-requests').catch(() => ({ requests: [] })),
        apiClient.get('/admissions/booklets').catch(() => ({ booklets: [] })),
      ]);
      setStudents(stuRes.students || []);
      setClassLevels(acadRes.classLevels || []);
      setClassSections(acadRes.classSections || []);
      setDocuments(docRes.documents || []);
      setCertificates(docRes.certificates || []);
      setComms(cmRes);
      setDocRequests(drRes.requests || []);
      setBooklets(bkRes.booklets || []);

      if (currentConfig.modules.admissions !== false) {
        const admRes = await apiClient.get('/admissions').catch(() => ({ admissions: [] }));
        setAdmissions(admRes.admissions || []);
      }

      if (acadRes.classLevels?.length && !admForm.targetClassLevelId) {
        setAdmForm((p) => ({ ...p, targetClassLevelId: acadRes.classLevels[0].id }));
        setStuForm((p) => ({ ...p, currentClassLevelId: acadRes.classLevels[0].id }));
      }
      if (acadRes.classSections?.length && !stuForm.currentSectionId) {
        setStuForm((p) => ({ ...p, currentSectionId: acadRes.classSections[0].id }));
      }
      if (stuRes.students?.length && !certForm.studentId) {
        setCertForm((p) => ({ ...p, studentId: stuRes.students[0].id }));
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleFulfillDocRequest = async (id: string, status: 'in_review' | 'fulfilled' | 'rejected') => {
    const upload = fulfillUpload[id];
    await apiClient.patch(`/document-requests/${id}`, {
      status,
      resolutionNotes: status === 'fulfilled' ? 'Official document processed and attached by School Secretary.' : `Marked ${status}.`,
      ...(upload || {}),
    });
    setStatusMsg(`Document request marked ${status}.`);
    await load();
  };

  const handleVerifyBooklet = async (id: string, status: 'verified' | 'rejected' | 'academic_assessment_pending' | 'placement_approved') => {
    await apiClient.patch(`/admissions/booklets/${id}/verify`, {
      status,
      reviewNotes: `Reviewed by ${currentUser.displayName}: ${status.replace(/_/g, ' ')}.`,
    });
    setStatusMsg(`Report booklet scan marked ${status.replace(/_/g, ' ')}.`);
    await load();
  };

  const handleSubmitAdmission = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiClient.post('/admissions', admForm);
    setStatusMsg(`Created admission application ${res.applicationNumber}.`);
    setAdmForm((p) => ({ ...p, applicantName: '', guardianName: '', guardianEmail: '', guardianPhone: '', notes: '' }));
    await load();
  };

  const handleAdvanceAdmission = async (id: string, stage: string) => {
    const res = await apiClient.patch(`/admissions/${id}`, { stage });
    setStatusMsg(res.enrolledStudentId ? `Applicant enrolled and student record created (${res.enrolledStudentId}).` : `Application moved to ${stage}.`);
    await load();
  };

  const handleRegisterStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiClient.post('/students', stuForm);
    setStatusMsg(`Registered student ${res.admissionNumber}.`);
    setStuForm((p) => ({ ...p, firstName: '', lastName: '', guardianName: '', guardianPhone: '', guardianEmail: '' }));
    await load();
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setDocForm((p) => ({ ...p, fileName: file.name, mimeType: file.type || 'application/pdf', base64Content: base64 }));
    };
    reader.readAsDataURL(file);
  };

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiClient.post('/documents', docForm);
    setStatusMsg(`Registered official document ${res.registryNumber}.`);
    setDocForm({ title: '', category: 'correspondence', accessLevel: 'internal', fileName: '', mimeType: '', base64Content: '' });
    await load();
  };

  const handleIssueCert = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiClient.post('/certificates', certForm);
    setStatusMsg(`Issued certificate ${res.certificateNumber}.`);
    setCertForm((p) => ({ ...p, remarks: '' }));
    await load();
  };

  const handleSendCorrespondence = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiClient.post('/comms/messages', msgForm);
    setStatusMsg('Official correspondence dispatched.');
    setMsgForm({ recipientRoleOrId: 'principal', subject: '', body: '' });
    await load();
  };

  const filteredStudents = students.filter((s) =>
    `${s.firstName} ${s.lastName} ${s.admissionNumber}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 font-medium">
            School Secretary & Registrar Portal · {currentSchool.name} · {currentUser.displayName}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Admissions, Records & Official Registry</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['admissions', 'Admissions'],
              ['students', 'Students'],
              ['report_cards', 'Report Card Exports'],
              ['documents', 'Registry Docs'],
              ['doc_requests', `Parent Requests (${docRequests.filter((d) => d.status === 'submitted').length})`],
              ['booklet_ocr', `Booklet OCR (${booklets.filter((b) => b.status === 'awaiting_verification').length})`],
              ['certificates', 'Certificates'],
              ['correspondence', 'Correspondence'],
            ] as const
          ).map(([t, label]) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                tab === t ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="font-bold">✕</button>
        </div>
      )}

      {tab === 'admissions' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Admissions Pipeline ({admissions.length})</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {admissions.map((a) => (
                <div key={a.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {a.applicant_name} · <span className="font-mono text-slate-500">{a.application_number}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Guardian: {a.guardian_name} ({a.guardian_phone}) · Stage: <strong className="capitalize">{a.stage.replace('_', ' ')}</strong>
                    </div>
                    {a.notes && <div className="text-[11px] text-slate-600 mt-0.5">{a.notes}</div>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {a.stage !== 'admitted' && a.stage !== 'enrolled' && (
                      <button
                        type="button"
                        onClick={() => handleAdvanceAdmission(a.id, 'admitted')}
                        className="px-2.5 py-1 bg-blue-50 text-blue-800 border border-blue-200 rounded text-[11px] font-semibold"
                      >
                        Admit
                      </button>
                    )}
                    {a.stage !== 'enrolled' && (
                      <button
                        type="button"
                        onClick={() => handleAdvanceAdmission(a.id, 'enrolled')}
                        className="px-2.5 py-1 bg-slate-900 text-white rounded text-[11px] font-semibold"
                      >
                        Enroll Student
                      </button>
                    )}
                    {a.stage === 'enrolled' && (
                      <span className="text-[11px] font-semibold text-emerald-700">Enrolled in Directory</span>
                    )}
                  </div>
                </div>
              ))}
              {admissions.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-500">No applications logged or admissions module disabled.</div>
              )}
            </div>
          </div>

          <form onSubmit={handleSubmitAdmission} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Log Admission Application</h3>
            <input type="text" required placeholder="Applicant full name *" value={admForm.applicantName} onChange={(e) => setAdmForm({ ...admForm, applicantName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={admForm.dateOfBirth} onChange={(e) => setAdmForm({ ...admForm, dateOfBirth: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <select value={admForm.targetClassLevelId} onChange={(e) => setAdmForm({ ...admForm, targetClassLevelId: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg">
                {classLevels.map((cl) => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
              </select>
            </div>
            <input type="text" required placeholder="Guardian full name *" value={admForm.guardianName} onChange={(e) => setAdmForm({ ...admForm, guardianName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" required placeholder="Guardian phone *" value={admForm.guardianPhone} onChange={(e) => setAdmForm({ ...admForm, guardianPhone: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="email" placeholder="Guardian email" value={admForm.guardianEmail} onChange={(e) => setAdmForm({ ...admForm, guardianEmail: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <textarea rows={2} placeholder="Intake notes / previous school" value={admForm.notes} onChange={(e) => setAdmForm({ ...admForm, notes: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Submit Application</button>
          </form>
        </div>
      )}

      {tab === 'students' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">Student & Guardian Directory</h2>
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input type="text" placeholder="Filter students..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-8 pr-3 py-1 text-xs border border-slate-300 rounded-lg" />
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {filteredStudents.map((s) => (
                <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{s.firstName} {s.lastName} · <span className="font-mono text-slate-500">{s.admissionNumber}</span></div>
                    <div className="text-[11px] text-slate-500">
                      DOB: {s.dateOfBirth} · Stage: <span className="capitalize">{s.lifecycleStage}</span> · Guardians: {s.guardians?.map((g: any) => `${g.full_name} (${g.phone})`).join(', ') || 'None'}
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-700 capitalize">{s.status}</span>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleRegisterStudent} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Direct Student Registration</h3>
            <div className="grid grid-cols-2 gap-2">
              <input type="text" required placeholder="First name *" value={stuForm.firstName} onChange={(e) => setStuForm({ ...stuForm, firstName: e.target.value })} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <input type="text" required placeholder="Last name *" value={stuForm.lastName} onChange={(e) => setStuForm({ ...stuForm, lastName: e.target.value })} className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={stuForm.currentClassLevelId} onChange={(e) => setStuForm({ ...stuForm, currentClassLevelId: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg">
                {classLevels.map((cl) => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
              </select>
              <select value={stuForm.currentSectionId} onChange={(e) => setStuForm({ ...stuForm, currentSectionId: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg">
                {classSections.map((cs) => <option key={cs.id} value={cs.id}>{cs.name}</option>)}
              </select>
            </div>
            <input type="text" required placeholder="Primary guardian name *" value={stuForm.guardianName} onChange={(e) => setStuForm({ ...stuForm, guardianName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" required placeholder="Guardian phone *" value={stuForm.guardianPhone} onChange={(e) => setStuForm({ ...stuForm, guardianPhone: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="email" placeholder="Guardian email" value={stuForm.guardianEmail} onChange={(e) => setStuForm({ ...stuForm, guardianEmail: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Register Student</button>
          </form>
        </div>
      )}

      {tab === 'report_cards' && (
        <ReportCardExportPanel
          title="School Secretary Report Card Export Center"
          subtitle="Download and print authorized A4 bilingual PDF and Word (.docx) report cards for parents and official registry archiving."
        />
      )}

      {tab === 'documents' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Official School Document Registry ({documents.length})</h2>
            <div className="divide-y divide-slate-100">
              {documents.map((d) => (
                <div key={d.id} className="py-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{d.registry_number} · {d.title}</div>
                    <div className="text-[11px] text-slate-500 capitalize">{d.category} · {d.access_level} · {d.file_name} · Uploaded by {d.uploaded_by}</div>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-700 capitalize">{d.approval_status}</span>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleCreateDoc} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Register / Upload Document</h3>
            <input type="text" required placeholder="Document title *" value={docForm.title} onChange={(e) => setDocForm({ ...docForm, title: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <select value={docForm.category} onChange={(e) => setDocForm({ ...docForm, category: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              <option value="correspondence">Official Correspondence</option>
              <option value="policy">Policy / Regulation</option>
              <option value="minutes">Meeting Minutes</option>
              <option value="circular">Parent Circular</option>
            </select>
            <input type="file" accept=".pdf,.png,.jpg,.jpeg,.txt,.csv" onChange={handleFileSelect} className="w-full text-xs text-slate-600" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Register Document</button>
          </form>
        </div>
      )}

      {tab === 'doc_requests' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Upload className="w-4 h-4 text-blue-700" />
              Parent Document Request Fulfillment Queue ({docRequests.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Attach signed transcripts, enrollment attestations, or fee clearance letters for instant Parent Portal download.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {docRequests.map((req) => (
              <div key={req.id} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">{req.request_number}</span>
                    <span className="text-xs font-bold text-slate-900">{req.document_type}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${req.status === 'fulfilled' ? 'bg-emerald-100 text-emerald-800' : req.status === 'rejected' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                      {req.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Student: <strong>{req.student_name}</strong> · Requested by: {req.guardian_name} · Purpose: {req.purpose}
                  </p>
                  {req.notes && <p className="text-[11px] text-slate-500 mt-0.5">{req.notes}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {req.status !== 'fulfilled' && (
                    <>
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const raw = String(reader.result || '');
                            const base64 = raw.includes(',') ? raw.split(',')[1] : raw;
                            setFulfillUpload((prev) => ({
                              ...prev,
                              [req.id]: { fileName: file.name, mimeType: file.type || 'application/pdf', base64Content: base64 },
                            }));
                          };
                          reader.readAsDataURL(file);
                        }}
                        className="text-[11px] text-slate-600 max-w-48"
                      />
                      <button
                        type="button"
                        onClick={() => handleFulfillDocRequest(req.id, 'in_review')}
                        className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        In Review
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFulfillDocRequest(req.id, 'fulfilled')}
                        className="px-3 py-1.5 bg-emerald-700 text-white rounded-lg text-xs font-semibold hover:bg-emerald-800"
                      >
                        Fulfill & Deliver
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFulfillDocRequest(req.id, 'rejected')}
                        className="px-2.5 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {req.status === 'fulfilled' && (
                    <span className="text-xs font-semibold text-emerald-700">
                      Fulfilled {req.fulfilled_file_name ? `(${req.fulfilled_file_name})` : ''}
                    </span>
                  )}
                </div>
              </div>
            ))}
            {docRequests.length === 0 && (
              <div className="py-6 text-center text-xs text-slate-500">No parent document requests yet.</div>
            )}
          </div>
        </div>
      )}

      {tab === 'booklet_ocr' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ScanLine className="w-4 h-4 text-blue-700" />
              Scanned Report Booklet OCR Verification Queue ({booklets.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Automated OCR results are unverified preliminary extractions until reviewed by the Registrar or Academic Officer.
            </p>
          </div>
          <div className="space-y-3">
            {booklets.map((b) => (
              <div key={b.id} className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-sm text-slate-900">{b.file_name}</span>{' '}
                    <span className="text-xs text-slate-500">· Uploaded by {b.uploaded_by_name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono bg-slate-100 px-2 py-0.5 rounded">
                      Confidence: {Math.round((b.ocr_confidence || 0) * 100)}%
                    </span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${b.status === 'verified' || b.status === 'placement_approved' ? 'bg-emerald-100 text-emerald-800' : b.status === 'rejected' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                      {String(b.status).replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>
                <div className="text-xs text-slate-600">
                  OCR Student: <strong>{b.extracted?.studentName || 'Not detected'}</strong> · Previous School:{' '}
                  <strong>{b.extracted?.previousSchool || 'Unknown'}</strong> · Average:{' '}
                  <strong>{b.preliminaryAssessment?.preliminaryAverage ?? 'N/A'}</strong> · Subjects detected:{' '}
                  <strong>{b.extracted?.subjects?.length || 0}</strong>
                </div>
                {Array.isArray(b.flags) && b.flags.length > 0 && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
                    {b.flags.join(' • ')}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button type="button" onClick={() => handleVerifyBooklet(b.id, 'verified')} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold">
                    Mark Verified
                  </button>
                  <button type="button" onClick={() => handleVerifyBooklet(b.id, 'placement_approved')} className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold">
                    Approve Placement
                  </button>
                  <button type="button" onClick={() => handleVerifyBooklet(b.id, 'academic_assessment_pending')} className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold">
                    Require Entrance Test
                  </button>
                  <button type="button" onClick={() => handleVerifyBooklet(b.id, 'rejected')} className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">
                    Reject Unclear Scan
                  </button>
                </div>
              </div>
            ))}
            {booklets.length === 0 && (
              <div className="py-6 text-center text-xs text-slate-500">No scanned report booklets awaiting review.</div>
            )}
          </div>
        </div>
      )}

      {tab === 'certificates' && (
        <CertificatesAndHonoursPanel mode="staff" />
      )}

      {tab === 'correspondence' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleSendCorrespondence} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Dispatch Internal Correspondence</h2>
            <select value={msgForm.recipientRoleOrId} onChange={(e) => setMsgForm({ ...msgForm, recipientRoleOrId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              <option value="principal">Principal</option>
              <option value="vice_principal">Vice Principal</option>
              <option value="bursar">Bursar</option>
              <option value="discipline_master">Discipline Master</option>
              <option value="teacher">All Teachers</option>
            </select>
            <input type="text" required placeholder="Subject" value={msgForm.subject} onChange={(e) => setMsgForm({ ...msgForm, subject: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <textarea required rows={3} placeholder="Message body..." value={msgForm.body} onChange={(e) => setMsgForm({ ...msgForm, body: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Send Memo</button>
          </form>
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Correspondence & Meetings</h2>
            <div className="divide-y divide-slate-100">
              {(comms.messages || []).slice(0, 6).map((m: any) => (
                <div key={m.id} className="py-2">
                  <div className="text-xs font-bold text-slate-900">{m.subject}</div>
                  <div className="text-[11px] text-slate-500">From {m.sender_name} → {m.recipient_role_or_id} · {m.created_at.slice(0, 10)}</div>
                  <p className="text-xs text-slate-600 mt-0.5">{m.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {certPreview && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border-4 border-double border-slate-800 rounded-xl max-w-xl w-full p-8 text-center space-y-5">
            <div className="text-xs uppercase tracking-widest text-slate-500 font-semibold">{currentSchool.name}</div>
            <h2 className="text-2xl font-serif font-bold text-slate-900">{certPreview.certificate_type}</h2>
            <p className="text-xs text-slate-600">This is to certify that</p>
            <div className="text-xl font-bold text-slate-900 underline">{certPreview.student_name}</div>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              is officially recognized in good standing according to the academic registry of {currentSchool.name}. {certPreview.remarks}
            </p>
            <div className="flex justify-between pt-6 border-t border-slate-200 text-xs text-slate-600">
              <span>Ref: <strong className="font-mono">{certPreview.certificate_number}</strong></span>
              <span>Date: <strong className="tabular-nums">{certPreview.issue_date}</strong></span>
              <span>Signed: <strong>{certPreview.issued_by}</strong></span>
            </div>
            <div className="flex justify-center space-x-2 print:hidden pt-2">
              <button type="button" onClick={() => setCertPreview(null)} className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg">Close</button>
              <button type="button" onClick={() => window.print()} className="px-4 py-1.5 text-xs font-bold bg-slate-900 text-white rounded-lg">Print Official Certificate</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 4.5 DISCIPLINE MASTER PORTAL (CONFIDENTIAL)
// ============================================================================
export const DisciplinePortal: React.FC<{ onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const { currentUser } = useAuth();
  const { currentSchool, currentConfig } = useTenant();

  const [cases, setCases] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [selectedCase, setSelectedCase] = useState<any | null>(null);
  const [form, setForm] = useState({ studentId: '', category: 'Conduct', severity: 'moderate', description: '', investigationNotes: '', sanction: '', suspensionRecommended: false, parentNotified: true });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const enabled = currentConfig.modules.discipline !== false;

  const load = async () => {
    if (!enabled) return;
    try {
      const [cRes, sRes] = await Promise.all([apiClient.get('/discipline'), apiClient.get('/students')]);
      setCases(cRes.cases || []);
      setStudents(sRes.students || []);
      if (sRes.students?.length && !form.studentId) {
        setForm((p) => ({ ...p, studentId: sRes.students[0].id }));
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    load();
  }, [enabled]);

  if (!enabled) {
    return <div className="p-8 text-center text-sm text-slate-600">Discipline module is disabled. Records remain preserved.</div>;
  }

  const handleOpenCase = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiClient.post('/discipline', form);
    setStatusMsg(
      form.suspensionRecommended
        ? `Opened case ${res.caseNumber} and routed suspension recommendation to Principal Approvals.`
        : `Opened confidential case ${res.caseNumber}.`
    );
    setForm((p) => ({ ...p, description: '', investigationNotes: '', sanction: '', suspensionRecommended: false }));
    await load();
  };

  const handleUpdateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase) return;
    await apiClient.patch(`/discipline/${selectedCase.id}`, {
      investigationNotes: selectedCase.investigation_notes,
      hearingDate: selectedCase.hearing_date,
      sanction: selectedCase.sanction,
      status: selectedCase.status,
      parentNotified: Boolean(selectedCase.parent_notified),
    });
    setStatusMsg(`Updated case ${selectedCase.case_number}.`);
    setSelectedCase(null);
    await load();
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="pb-4 border-b border-slate-200">
        <div className="text-xs text-slate-500 font-medium">
          Discipline Master Confidential Workspace · {currentSchool.name} · {currentUser.displayName}
        </div>
        <h1 className="text-2xl font-bold text-slate-900">Student Conduct, Hearings & Sanctions</h1>
      </div>

      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="font-bold">✕</button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Confidential Case Registry ({cases.length})</h2>
            <span className="text-[11px] text-slate-500">Restricted to Discipline & Executive Authority</span>
          </div>
          <div className="divide-y divide-slate-100">
            {cases.map((c) => (
              <div key={c.id} className="p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-900">
                    {c.case_number} · {c.student_name} · <span className="capitalize text-amber-700">{c.severity}</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span className="text-[11px] capitalize text-slate-600">{c.status.replace('_', ' ')}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedCase({ ...c })}
                      className="px-2.5 py-1 border border-slate-200 rounded text-[11px] font-semibold hover:bg-slate-50"
                    >
                      Manage Case
                    </button>
                  </div>
                </div>
                <div className="text-xs text-slate-700">{c.description}</div>
                <div className="text-[11px] text-slate-500">
                  Notes: {c.investigation_notes || 'None'} · Sanction: {c.sanction || 'Pending'} · Parent Notified: {c.parent_notified ? 'Yes' : 'No'}
                </div>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={handleOpenCase} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Log Disciplinary Incident</h3>
          <select value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
            {students.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.admissionNumber})</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg">
              <option value="Conduct">Conduct</option>
              <option value="Attendance / Truancy">Attendance / Truancy</option>
              <option value="Academic Integrity">Academic Integrity</option>
              <option value="Safety Violation">Safety Violation</option>
            </select>
            <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg">
              <option value="minor">Minor</option>
              <option value="moderate">Moderate</option>
              <option value="major">Major</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <textarea required rows={3} placeholder="Incident summary *" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
          <textarea rows={2} placeholder="Confidential investigation notes" value={form.investigationNotes} onChange={(e) => setForm({ ...form, investigationNotes: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
          <input type="text" placeholder="Initial warning / sanction" value={form.sanction} onChange={(e) => setForm({ ...form, sanction: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
          <label className="flex items-center space-x-2 text-xs text-slate-700">
            <input type="checkbox" checked={form.suspensionRecommended} onChange={(e) => setForm({ ...form, suspensionRecommended: e.target.checked })} />
            <span>Recommend suspension (routes to Principal Approval)</span>
          </label>
          <label className="flex items-center space-x-2 text-xs text-slate-700">
            <input type="checkbox" checked={form.parentNotified} onChange={(e) => setForm({ ...form, parentNotified: e.target.checked })} />
            <span>Parent / Guardian notified</span>
          </label>
          <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Open Case</button>
        </form>
      </div>

      {selectedCase && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleUpdateCase} className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-5 space-y-3">
            <h3 className="text-base font-bold text-slate-900">Update Case · {selectedCase.case_number}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select value={selectedCase.status} onChange={(e) => setSelectedCase({ ...selectedCase, status: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg">
                  <option value="open">Open</option>
                  <option value="under_review">Under Review</option>
                  <option value="hearing_scheduled">Hearing Scheduled</option>
                  <option value="sanctioned">Sanctioned</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Hearing Date</label>
                <input type="date" value={selectedCase.hearing_date || ''} onChange={(e) => setSelectedCase({ ...selectedCase, hearing_date: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sanction / Action</label>
              <input type="text" value={selectedCase.sanction || ''} onChange={(e) => setSelectedCase({ ...selectedCase, sanction: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Confidential Notes</label>
              <textarea rows={3} value={selectedCase.investigation_notes || ''} onChange={(e) => setSelectedCase({ ...selectedCase, investigation_notes: e.target.value })} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
            </div>
            <label className="flex items-center space-x-2 text-xs text-slate-700">
              <input type="checkbox" checked={Boolean(selectedCase.parent_notified)} onChange={(e) => setSelectedCase({ ...selectedCase, parent_notified: e.target.checked })} />
              <span>Parent Notified</span>
            </label>
            <div className="flex justify-end space-x-2 pt-2">
              <button type="button" onClick={() => setSelectedCase(null)} className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-1.5 text-xs font-bold bg-slate-900 text-white rounded-lg">Save Case Update</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 4.9 CAMPUS SECURITY SUPERVISOR PORTAL
// ============================================================================
export const SecurityPortal: React.FC<{ onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const { currentUser } = useAuth();
  const { currentSchool } = useTenant();

  const [tab, setTab] = useState<'visitors' | 'pickups' | 'rosters' | 'incidents'>('visitors');
  const [data, setData] = useState<any>({ rosters: [], visitors: [], pickups: [], incidents: [] });
  const [students, setStudents] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [visForm, setVisForm] = useState({ visitorName: '', idType: 'National ID', idNumberMasked: '', phone: '', purpose: '', hostName: '', vehiclePlate: '' });
  const [pkForm, setPkForm] = useState({ studentId: '', authorizedPersonName: '', relationship: 'Mother', departureReason: '' });
  const [rostForm, setRostForm] = useState({ staffName: '', postLocation: 'Main Gate', shiftName: 'Morning Shift', startTime: '07:00', endTime: '15:00' });
  const [incForm, setIncForm] = useState({ incidentType: 'patrol', title: '', location: 'Main Campus', severity: 'low', details: '' });

  const load = async () => {
    try {
      const [secRes, stuRes] = await Promise.all([apiClient.get('/security/overview'), apiClient.get('/students').catch(() => ({ students: [] }))]);
      setData(secRes);
      setStudents(stuRes.students || []);
      if (stuRes.students?.length && !pkForm.studentId) {
        setPkForm((p) => ({ ...p, studentId: stuRes.students[0].id }));
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCheckInVisitor = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiClient.post('/security/visitors', visForm);
    setStatusMsg(`Checked in visitor. Badge ${res.badgeNumber} issued.`);
    setVisForm({ visitorName: '', idType: 'National ID', idNumberMasked: '', phone: '', purpose: '', hostName: '', vehiclePlate: '' });
    await load();
  };

  const handleCheckoutVisitor = async (id: string) => {
    await apiClient.patch(`/security/visitors/${id}/checkout`);
    setStatusMsg('Visitor signed out.');
    await load();
  };

  const handleRecordPickup = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiClient.post('/security/pickups', pkForm);
    setStatusMsg('Authorized student pickup logged.');
    setPkForm((p) => ({ ...p, authorizedPersonName: '', departureReason: '' }));
    await load();
  };

  const handleAddRoster = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiClient.post('/security/rosters', rostForm);
    setStatusMsg('Security shift assigned.');
    setRostForm((p) => ({ ...p, staffName: '' }));
    await load();
  };

  const handleLogIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiClient.post('/security/incidents', incForm);
    setStatusMsg('Security log recorded.');
    setIncForm((p) => ({ ...p, title: '', details: '' }));
    await load();
  };

  const onSiteVisitors = (data.visitors || []).filter((v: any) => v.status === 'checked_in');

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 font-medium">
            Campus Security & Gate Operations · {currentSchool.name} · {currentUser.displayName}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Gate Control, Visitors & Campus Safety</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['visitors', 'pickups', 'rosters', 'incidents'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border capitalize ${
                tab === t ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t === 'pickups' ? 'Student Pickups' : t}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="font-bold">✕</button>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Visitors Currently On-Site</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{onSiteVisitors.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active Duty Posts</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{(data.rosters || []).length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Verified Student Pickups</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{(data.pickups || []).length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Patrol & Incident Logs</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{(data.incidents || []).length}</div>
        </div>
      </div>

      {tab === 'visitors' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200"><h2 className="text-sm font-bold text-slate-900">Gate Visitor Log</h2></div>
            <div className="divide-y divide-slate-100">
              {(data.visitors || []).map((v: any) => (
                <div key={v.id} className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{v.badge_number} · {v.visitor_name}</div>
                    <div className="text-[11px] text-slate-500">
                      Purpose: {v.purpose} · Visiting: {v.host_name} {v.vehicle_plate ? `· Plate ${v.vehicle_plate}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">In: {v.check_in_at.slice(0, 16).replace('T', ' ')}</div>
                  </div>
                  {v.status === 'checked_in' ? (
                    <button type="button" onClick={() => handleCheckoutVisitor(v.id)} className="px-2.5 py-1 bg-slate-900 text-white text-[11px] font-semibold rounded">
                      Sign Out
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">Signed Out</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleCheckInVisitor} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Check In Visitor</h3>
            <input type="text" required placeholder="Visitor full name *" value={visForm.visitorName} onChange={(e) => setVisForm({ ...visForm, visitorName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <div className="grid grid-cols-2 gap-2">
              <input type="text" placeholder="ID Type (National ID)" value={visForm.idType} onChange={(e) => setVisForm({ ...visForm, idType: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
              <input type="text" placeholder="Masked ID (****421)" value={visForm.idNumberMasked} onChange={(e) => setVisForm({ ...visForm, idNumberMasked: e.target.value })} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" />
            </div>
            <input type="text" required placeholder="Purpose of visit *" value={visForm.purpose} onChange={(e) => setVisForm({ ...visForm, purpose: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" required placeholder="Host / Staff name *" value={visForm.hostName} onChange={(e) => setVisForm({ ...visForm, hostName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" placeholder="Vehicle plate (optional)" value={visForm.vehiclePlate} onChange={(e) => setVisForm({ ...visForm, vehiclePlate: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Issue Visitor Pass</button>
          </form>
        </div>
      )}

      {tab === 'pickups' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 divide-y divide-slate-100">
            {(data.pickups || []).map((pk: any) => (
              <div key={pk.id} className="py-3 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-900">{pk.student_name} · Released to {pk.authorized_person_name} ({pk.relationship})</div>
                  <div className="text-[11px] text-slate-500">Reason: {pk.departure_reason} · Gate Time: {pk.departure_time} · Verified by {pk.gate_verified_by}</div>
                </div>
                <span className="text-[11px] font-semibold text-emerald-700 capitalize">{pk.status}</span>
              </div>
            ))}
          </div>
          <form onSubmit={handleRecordPickup} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Authorize Early Student Pickup</h3>
            <select value={pkForm.studentId} onChange={(e) => setPkForm({ ...pkForm, studentId: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              {students.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.admissionNumber})</option>)}
            </select>
            <input type="text" required placeholder="Authorized pickup person *" value={pkForm.authorizedPersonName} onChange={(e) => setPkForm({ ...pkForm, authorizedPersonName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" placeholder="Relationship" value={pkForm.relationship} onChange={(e) => setPkForm({ ...pkForm, relationship: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" required placeholder="Departure reason *" value={pkForm.departureReason} onChange={(e) => setPkForm({ ...pkForm, departureReason: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Verify & Release Student</button>
          </form>
        </div>
      )}

      {tab === 'rosters' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 divide-y divide-slate-100">
            {(data.rosters || []).map((r: any) => (
              <div key={r.id} className="py-3 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-900">{r.staff_name} · {r.post_location}</div>
                  <div className="text-[11px] text-slate-500">{r.shift_name} · {r.shift_date} ({r.start_time} – {r.end_time})</div>
                </div>
                <span className="text-[11px] font-semibold text-slate-700 capitalize">{r.status}</span>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddRoster} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Assign Guard Shift</h3>
            <input type="text" required placeholder="Guard / Officer name *" value={rostForm.staffName} onChange={(e) => setRostForm({ ...rostForm, staffName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" required placeholder="Post location" value={rostForm.postLocation} onChange={(e) => setRostForm({ ...rostForm, postLocation: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" required placeholder="Shift name" value={rostForm.shiftName} onChange={(e) => setRostForm({ ...rostForm, shiftName: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Add Duty Roster</button>
          </form>
        </div>
      )}

      {tab === 'incidents' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 divide-y divide-slate-100">
            {(data.incidents || []).map((inc: any) => (
              <div key={inc.id} className="py-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">{inc.title} · <span className="capitalize">{inc.incident_type.replace('_', ' ')}</span></span>
                  <span className="text-[11px] capitalize text-slate-500">{inc.severity} · {inc.status}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{inc.details}</p>
                <div className="text-[11px] text-slate-400 mt-0.5">{inc.location} · Reported by {inc.reported_by}</div>
              </div>
            ))}
          </div>
          <form onSubmit={handleLogIncident} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Record Patrol / Safety Log</h3>
            <select value={incForm.incidentType} onChange={(e) => setIncForm({ ...incForm, incidentType: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg">
              <option value="patrol">Campus Patrol</option>
              <option value="incident">Security Incident</option>
              <option value="lost_found">Lost & Found</option>
              <option value="emergency">Emergency Alert</option>
            </select>
            <input type="text" required placeholder="Log title *" value={incForm.title} onChange={(e) => setIncForm({ ...incForm, title: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <input type="text" required placeholder="Location *" value={incForm.location} onChange={(e) => setIncForm({ ...incForm, location: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <textarea required rows={3} placeholder="Details *" value={incForm.details} onChange={(e) => setIncForm({ ...incForm, details: e.target.value })} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">Save Security Log</button>
          </form>
        </div>
      )}
    </div>
  );
};
