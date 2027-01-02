import React, { useEffect, useState } from 'react';
import {
  Users,
  ShieldCheck,
  Sliders,
  CheckCircle2,
  XCircle,
  Ban,
  RefreshCw,
  AlertTriangle,
  FileText,
  CreditCard,
  ScanText,
} from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';

export const ParentServicesManager: React.FC = () => {
  const [tab, setTab] = useState<'links' | 'parents' | 'policy'>('links');
  const [overview, setOverview] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [policyForm, setPolicyForm] = useState({
    isEnabled: true,
    allowSelfRegistration: true,
    requireManualLinkApproval: true,
    allowPartialInstallments: true,
    allowReportCardDownload: true,
    requireFeeClearanceForReports: false,
    allowDocumentRequests: true,
    allowBookletScan: true,
    gracePeriodDays: 7,
    reminderOffsetsText: '30, 14, 7, 3, 0, -3',
    termsText: '',
    privacyText: '',
  });

  const loadOverview = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/admin/parent-portal/overview');
      setOverview(res);
      const cfg = res.config || {};
      const offsets = Array.isArray(cfg.reminderOffsets) ? cfg.reminderOffsets : [30, 14, 7, 3, 0, -3];
      setPolicyForm({
        isEnabled: cfg.is_enabled !== 0,
        allowSelfRegistration: cfg.allow_self_registration !== 0,
        requireManualLinkApproval: cfg.require_manual_link_approval !== 0,
        allowPartialInstallments: cfg.allow_partial_installments !== 0,
        allowReportCardDownload: cfg.allow_report_card_download !== 0,
        requireFeeClearanceForReports: cfg.require_fee_clearance_for_reports === 1,
        allowDocumentRequests: cfg.allow_document_requests !== 0,
        allowBookletScan: cfg.allow_booklet_scan !== 0,
        gracePeriodDays: Number(cfg.grace_period_days ?? 7),
        reminderOffsetsText: offsets.join(', '),
        termsText: cfg.terms_text || '',
        privacyText: cfg.privacy_text || '',
      });
    } catch (err: any) {
      setError(err.message || 'Unable to load Parent Portal management overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const reminderOffsets = policyForm.reminderOffsetsText
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => !Number.isNaN(n));

      await apiClient.put('/admin/parent-portal/config', {
        isEnabled: policyForm.isEnabled,
        allowSelfRegistration: policyForm.allowSelfRegistration,
        requireManualLinkApproval: policyForm.requireManualLinkApproval,
        allowPartialInstallments: policyForm.allowPartialInstallments,
        allowReportCardDownload: policyForm.allowReportCardDownload,
        requireFeeClearanceForReports: policyForm.requireFeeClearanceForReports,
        allowDocumentRequests: policyForm.allowDocumentRequests,
        allowBookletScan: policyForm.allowBookletScan,
        gracePeriodDays: Number(policyForm.gracePeriodDays),
        reminderOffsets,
        termsText: policyForm.termsText,
        privacyText: policyForm.privacyText,
      });
      setNotice('Parent Portal policies, fee clearance rules, and reminder schedule updated.');
      await loadOverview();
    } catch (err: any) {
      setError(err.message || 'Failed to save policy settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleLinkAction = async (id: string, action: 'approve' | 'reject' | 'revoke') => {
    setError('');
    setNotice('');
    try {
      await apiClient.patch(`/admin/parent-links/${id}`, {
        action,
        reviewNotes: `${action} by Super Admin`,
      });
      setNotice(`Parent-child link request ${action}d.`);
      await loadOverview();
    } catch (err: any) {
      setError(err.message || `Unable to ${action} link request.`);
    }
  };

  const [parentActionModal, setParentActionModal] = useState<{
    parent: any;
    status: 'rejected' | 'suspended' | 'disabled';
  } | null>(null);
  const [parentActionReason, setParentActionReason] = useState('');

  const handleParentStatus = async (
    userId: string,
    status: 'approved' | 'active' | 'rejected' | 'suspended' | 'disabled',
    reason?: string
  ) => {
    setError('');
    setNotice('');
    try {
      await apiClient.patch(`/admin/parents/${userId}/status`, { status, reason });
      setNotice(`Parent portal account updated to ${status}.`);
      setParentActionModal(null);
      setParentActionReason('');
      await loadOverview();
    } catch (err: any) {
      setError(err.message || 'Failed to update parent account status.');
    }
  };

  const analytics = overview?.analytics || {};
  const linkRequests = overview?.linkRequests || [];
  const parents = overview?.parents || [];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-slate-500">Super Administration · Digital Family Services</div>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">
            Parent Services & Self-Service Portal Management
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'links', label: `Child Link Approvals (${analytics.pendingLinkRequests ?? 0})` },
              { id: 'parents', label: `Parent Accounts (${analytics.registeredParents ?? 0})` },
              { id: 'policy', label: 'Portal Policy & Clearance Rules' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                tab === t.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="font-bold">✕</button>
        </div>
      )}
      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="font-bold">✕</button>
        </div>
      )}

      {/* Analytics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>Registered Parents</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {analytics.activeParents ?? 0} / {analytics.registeredParents ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Active guardian accounts</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>Pending Link Verifications</span>
            <ShieldCheck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {analytics.pendingLinkRequests ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">{analytics.approvedLinks ?? 0} approved links</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>Remote Fee Submissions</span>
            <CreditCard className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">
            {analytics.pendingRemotePayments ?? 0} pending
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {analytics.approvedRemotePayments ?? 0} approved by Bursar
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>Docs & Booklet OCR</span>
            <ScanText className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {analytics.documentRequests ?? 0} / {analytics.scannedBooklets ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Doc requests / Booklet scans</div>
        </div>
      </div>

      {loading && !overview ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
          Loading Parent Portal governance console...
        </div>
      ) : (
        <>
          {/* TAB 1: LINK VERIFICATION QUEUE */}
          {tab === 'links' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Parent-Child Identity Verification Queue (Admission # + DOB)
                </h2>
                <button
                  type="button"
                  onClick={loadOverview}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Parent / Guardian</th>
                      <th className="py-2.5 px-3">Admission # Provided</th>
                      <th className="py-2.5 px-3">DOB Match Check</th>
                      <th className="py-2.5 px-3">Match Score</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Governance Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {linkRequests.map((lr: any) => (
                      <tr key={lr.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900">{lr.guardian_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {lr.guardian_email} · {lr.guardian_phone} · {lr.relationship}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-bold text-slate-900">{lr.admission_number}</div>
                          <div className="text-[11px] text-slate-500">
                            {lr.matched_student_name || 'No matching admission #'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 tabular-nums">
                          <div>Submitted: {lr.date_of_birth_provided || '—'}</div>
                          <div className="text-[11px] text-slate-500">Record: {lr.student_dob || '—'}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`font-bold tabular-nums ${
                              Number(lr.verification_score) >= 100
                                ? 'text-emerald-700'
                                : Number(lr.verification_score) >= 50
                                  ? 'text-amber-700'
                                  : 'text-rose-700'
                            }`}
                          >
                            {lr.verification_score}%
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                              lr.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : lr.status === 'rejected' || lr.status === 'revoked'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {String(lr.status).replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                          {lr.status !== 'approved' && lr.student_id && (
                            <button
                              type="button"
                              onClick={() => handleLinkAction(lr.id, 'approve')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold rounded"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Approve
                            </button>
                          )}
                          {lr.status === 'pending_approval' && (
                            <button
                              type="button"
                              onClick={() => handleLinkAction(lr.id, 'reject')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold rounded"
                            >
                              <XCircle className="w-3 h-3" /> Reject
                            </button>
                          )}
                          {lr.status === 'approved' && (
                            <button
                              type="button"
                              onClick={() => handleLinkAction(lr.id, 'revoke')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-rose-300 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold rounded"
                            >
                              <Ban className="w-3 h-3" /> Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {linkRequests.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          No parent-child link requests recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: REGISTERED PARENT ACCOUNTS */}
          {tab === 'parents' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Registered Parent & Guardian Accounts</h2>
                  <p className="text-[11px] text-slate-500">
                    Parents must verify their email before their account can be approved by school administration.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadOverview}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Guardian Name</th>
                      <th className="py-2.5 px-3">Email & Phone</th>
                      <th className="py-2.5 px-3 text-center">Linked Children</th>
                      <th className="py-2.5 px-3">Verification</th>
                      <th className="py-2.5 px-3">Approval</th>
                      <th className="py-2.5 px-3">Last Login</th>
                      <th className="py-2.5 px-3 text-right">Access Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parents.map((p: any) => {
                      const isEmailVerified = Number(p.email_verified) === 1;
                      const approvalLabel =
                        p.approval_status ||
                        (p.status === 'active'
                          ? 'approved'
                          : p.status === 'deactivated'
                            ? 'disabled'
                            : p.status || 'pending_approval');
                      return (
                        <tr key={p.id}>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{p.display_name}</div>
                            {p.approval_reason && (
                              <div className="text-[11px] text-slate-500 max-w-[200px] truncate" title={p.approval_reason}>
                                Note: {p.approval_reason}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            <div>{p.email}</div>
                            <div className="text-[11px] text-slate-400">{p.phone || '—'}</div>
                          </td>
                          <td className="py-2.5 px-3 text-center tabular-nums font-semibold">
                            {p.linked_children_count ?? 0}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                isEmailVerified
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {isEmailVerified ? 'Email Verified' : 'Unverified'}
                            </span>
                            {Number(p.phone_verified) === 1 && (
                              <div className="text-[10px] text-emerald-700 mt-0.5 font-semibold">Phone Verified</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                p.status === 'active'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : approvalLabel === 'rejected' || approvalLabel === 'disabled'
                                    ? 'bg-rose-100 text-rose-800'
                                    : approvalLabel === 'suspended'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-blue-100 text-blue-800'
                              }`}
                            >
                              {String(approvalLabel).replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 tabular-nums text-slate-500">
                            {p.last_login_at ? String(p.last_login_at).slice(0, 10) : 'Never'}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {p.status !== 'active' && (
                                <button
                                  type="button"
                                  disabled={!isEmailVerified}
                                  title={
                                    isEmailVerified
                                      ? 'Approve parent portal access'
                                      : 'Parent must verify their email before approval'
                                  }
                                  onClick={() => handleParentStatus(p.id, 'approved')}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  {isEmailVerified ? 'Approve' : 'Verify First'}
                                </button>
                              )}
                              {p.status !== 'active' && approvalLabel !== 'rejected' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setParentActionModal({ parent: p, status: 'rejected' });
                                    setParentActionReason('');
                                  }}
                                  className="px-2.5 py-1 border border-rose-300 text-rose-700 hover:bg-rose-50 rounded text-[11px] font-semibold"
                                >
                                  Reject
                                </button>
                              )}
                              {p.status === 'active' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setParentActionModal({ parent: p, status: 'suspended' });
                                    setParentActionReason('');
                                  }}
                                  className="px-2.5 py-1 border border-amber-300 text-amber-800 hover:bg-amber-50 rounded text-[11px] font-semibold"
                                >
                                  Suspend
                                </button>
                              )}
                              {p.status !== 'deactivated' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setParentActionModal({ parent: p, status: 'disabled' });
                                    setParentActionReason('');
                                  }}
                                  className="px-2.5 py-1 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded text-[11px] font-semibold"
                                >
                                  Disable
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {parents.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          No guardian accounts registered yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: PORTAL POLICY & CLEARANCE RULES */}
          {tab === 'policy' && (
            <form onSubmit={handleSavePolicy} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Sliders className="w-4 h-4 text-blue-700" />
                <h2 className="text-sm font-bold text-slate-900">
                  Parent Self-Service Governance, Fee Clearance & Reminder Policy
                </h2>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                {[
                  { key: 'isEnabled', label: 'Enable Parent Portal Globally' },
                  { key: 'allowSelfRegistration', label: 'Allow Public Parent Self-Registration' },
                  { key: 'requireManualLinkApproval', label: 'Require Admin Approval for Child Links' },
                  { key: 'allowPartialInstallments', label: 'Allow Partial / Installment Fee Payments' },
                  { key: 'allowReportCardDownload', label: 'Allow Parent Report Card Downloads' },
                  { key: 'requireFeeClearanceForReports', label: 'Lock Report Cards Until Fee Clearance' },
                  { key: 'allowDocumentRequests', label: 'Allow Online Document Requests' },
                  { key: 'allowBookletScan', label: 'Allow Report Booklet OCR Scanning' },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer hover:bg-slate-100/70"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean((policyForm as any)[opt.key])}
                      onChange={(e) => setPolicyForm({ ...policyForm, [opt.key]: e.target.checked })}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <span className="font-semibold text-slate-800">{opt.label}</span>
                  </label>
                ))}
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Installment Grace Period (Days)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={policyForm.gracePeriodDays}
                    onChange={(e) => setPolicyForm({ ...policyForm, gracePeriodDays: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Automated Reminder Schedule (Days relative to due date; negative = overdue)
                  </label>
                  <input
                    type="text"
                    value={policyForm.reminderOffsetsText}
                    onChange={(e) => setPolicyForm({ ...policyForm, reminderOffsetsText: e.target.value })}
                    placeholder="30, 14, 7, 3, 0, -3"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Registration Terms Notice</label>
                  <textarea
                    rows={3}
                    value={policyForm.termsText}
                    onChange={(e) => setPolicyForm({ ...policyForm, termsText: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Student Privacy Notice</label>
                  <textarea
                    rows={3}
                    value={policyForm.privacyText}
                    onChange={(e) => setPolicyForm({ ...policyForm, privacyText: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg disabled:opacity-60"
                >
                  {saving ? 'Saving Policy...' : 'Save Parent Portal Policies'}
                </button>
              </div>
            </form>
          )}
        </>
      )}

      {parentActionModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900 capitalize">
              {parentActionModal.status} Parent Account
            </h3>
            <p className="text-xs text-slate-600">
              Updating <strong>{parentActionModal.parent.display_name}</strong> ({parentActionModal.parent.email}) to{' '}
              <strong className="uppercase">{parentActionModal.status}</strong>. Active sessions will be revoked immediately.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason {parentActionModal.status === 'rejected' ? '*' : '(Optional)'}
              </label>
              <textarea
                rows={3}
                value={parentActionReason}
                onChange={(e) => setParentActionReason(e.target.value)}
                placeholder="Provide an audit reason for this account action..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setParentActionModal(null)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={parentActionModal.status === 'rejected' && parentActionReason.trim().length < 3}
                onClick={() =>
                  handleParentStatus(
                    parentActionModal.parent.id,
                    parentActionModal.status,
                    parentActionReason.trim()
                  )
                }
                className="px-4 py-1.5 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-lg disabled:opacity-50"
              >
                Confirm {parentActionModal.status}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
