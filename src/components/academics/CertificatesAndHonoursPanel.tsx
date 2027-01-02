import React, { useEffect, useState, useCallback } from 'react';
import { apiClient, downloadPdfFromApi } from '../../services/api/apiClient.ts';
import { Award, CheckCircle2, Download, Eye, FileCheck, RefreshCw, ShieldAlert, Trophy, XCircle } from 'lucide-react';

interface CertificatesAndHonoursPanelProps {
  mode: 'staff' | 'student' | 'parent';
}

export const CertificatesAndHonoursPanel: React.FC<CertificatesAndHonoursPanelProps> = ({ mode }) => {
  const [tab, setTab] = useState<'certificates' | 'honours'>('certificates');
  const [certs, setCerts] = useState<any[]>([]);
  const [awards, setAwards] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [divisionFilter, setDivisionFilter] = useState<string>('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [draftForm, setDraftForm] = useState({
    studentId: '',
    certificateType: 'enrollment',
    academicYear: `${new Date().getFullYear()}/${new Date().getFullYear() + 1}`,
    signatoryName: '',
    signatoryTitle: 'Principal / Vice Principal',
    bodyText: '',
    remarks: '',
  });

  const flash = (type: 'ok' | 'err', msg: string) => {
    setNotice({ type, msg });
    setTimeout(() => setNotice(null), 5000);
  };

  const loadAll = useCallback(async () => {
    try {
      const [cRes, hRes] = await Promise.all([
        apiClient.get('/certificates/list'),
        apiClient.get(`/honour-rolls${divisionFilter ? `?division=${divisionFilter}` : ''}`),
      ]);
      setCerts(cRes?.certificates || []);
      setAwards(hRes?.awards || []);
      if (mode === 'staff') {
        const sRes = await apiClient.get('/students').catch(() => ({ students: [] }));
        setStudents(sRes?.students || []);
      }
    } catch (err: any) {
      flash('err', err?.message || 'Failed to load certificates and honour rolls.');
    }
  }, [mode, divisionFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftForm.studentId) return flash('err', 'Please select a student.');
    setBusy(true);
    try {
      const res = await apiClient.post('/certificates/draft', draftForm);
      flash('ok', `Draft ${res.certificateNumber} created. Preview PDF before approving & issuing.`);
      setDraftForm({ ...draftForm, bodyText: '', remarks: '' });
      loadAll();
    } catch (err: any) {
      flash('err', err?.message || 'Failed to create draft.');
    } finally {
      setBusy(false);
    }
  };

  const certAction = async (id: string, action: 'approve' | 'issue' | 'revoke' | 'reissue') => {
    try {
      if (action === 'revoke') {
        const reason = prompt('Enter mandatory revocation reason:');
        if (!reason?.trim()) return;
        await apiClient.post(`/certificates/${id}/revoke`, { reason });
      } else {
        await apiClient.post(`/certificates/${id}/${action}`, {});
      }
      flash('ok', `Certificate ${action} completed.`);
      loadAll();
    } catch (err: any) {
      flash('err', err?.message || `Action ${action} failed.`);
    }
  };

  const handleComputeHonours = async () => {
    setBusy(true);
    try {
      const res = await apiClient.post('/honour-rolls/compute', {
        rankingPolicy: 'competition_113',
        scaleMax: 20,
      });
      flash(
        'ok',
        `Ranked ${res.studentCount} students (Nursery: ${res.divisions?.nursery || 0}, Primary: ${res.divisions?.primary || 0}, Secondary: ${res.divisions?.secondary || 0}). Created ${res.honourAwardsCreated} new Honour Roll draft(s).`
      );
      setTab('honours');
      loadAll();
    } catch (err: any) {
      flash('err', err?.message || 'Could not compute honour roll rankings.');
    } finally {
      setBusy(false);
    }
  };

  const handleHonourStatus = async (id: string, status: 'approved' | 'issued' | 'revoked') => {
    try {
      let reason = '';
      if (status === 'revoked') {
        reason = prompt('Enter revocation reason:') || '';
        if (!reason.trim()) return;
      }
      await apiClient.patch(`/honour-rolls/${id}/status`, { status, reason });
      flash('ok', `Honour Roll award marked ${status}.`);
      loadAll();
    } catch (err: any) {
      flash('err', err?.message || 'Status update failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('certificates')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border ${
              tab === 'certificates' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            <FileCheck className="w-3.5 h-3.5" /> Certificates & Attestations ({certs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('honours')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border ${
              tab === 'honours' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 text-amber-500" /> Academic Honour Rolls ({awards.length})
          </button>
        </div>

        {mode === 'staff' && (
          <button
            type="button"
            disabled={busy}
            onClick={handleComputeHonours}
            className="px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-amber-700 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> Compute Rankings & Honour Rolls
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
            notice.type === 'ok' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
          <span>{notice.msg}</span>
        </div>
      )}

      {tab === 'certificates' && (
        <div className="space-y-4">
          {mode === 'staff' && (
            <form onSubmit={handleCreateDraft} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="text-xs font-bold text-slate-800">
                Create Certificate / Attestation Draft (Draft → Preview → Approve → Issue)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs">
                <select
                  required
                  value={draftForm.studentId}
                  onChange={(e) => setDraftForm({ ...draftForm, studentId: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select Student...</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.first_name} {s.last_name} ({s.admission_number || s.id})
                    </option>
                  ))}
                </select>
                <select
                  value={draftForm.certificateType}
                  onChange={(e) => setDraftForm({ ...draftForm, certificateType: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="enrollment">Enrollment Certificate</option>
                  <option value="attendance">Attendance Attestation</option>
                  <option value="academic">Academic Standing</option>
                  <option value="completion">Completion / Leaving</option>
                  <option value="conduct">Good Conduct</option>
                  <option value="custom">Custom Attestation</option>
                </select>
                <input
                  placeholder="Signatory Name"
                  value={draftForm.signatoryName}
                  onChange={(e) => setDraftForm({ ...draftForm, signatoryName: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  placeholder="Academic Year"
                  value={draftForm.academicYear}
                  onChange={(e) => setDraftForm({ ...draftForm, academicYear: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Optional custom attestation wording (leave blank for standard official wording)"
                value={draftForm.bodyText}
                onChange={(e) => setDraftForm({ ...draftForm, bodyText: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                >
                  Save Draft Certificate
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2.5">
            {certs.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center text-xs text-slate-500">
                No certificates available yet.
              </div>
            ) : (
              certs.map((c) => (
                <div
                  key={c.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{c.student_name}</span>
                      <span className="font-mono text-[11px] text-slate-500">{c.certificate_number}</span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          c.status === 'issued'
                            ? 'bg-emerald-100 text-emerald-800'
                            : c.status === 'revoked'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {c.certificate_type} · {c.issue_date} · Code:{' '}
                      <span className="font-mono">{c.verification_code || c.certificate_number}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => downloadPdfFromApi(`/certificates/${c.id}/pdf?inline=1`, `${c.certificate_number}.pdf`, { inline: true })}
                      className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" /> Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadPdfFromApi(`/certificates/${c.id}/pdf`, `${c.certificate_number}.pdf`, { inline: false })}
                      className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> PDF
                    </button>
                    {mode === 'staff' && c.status === 'draft' && (
                      <button
                        type="button"
                        onClick={() => certAction(c.id, 'approve')}
                        className="px-2.5 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                      >
                        Approve
                      </button>
                    )}
                    {mode === 'staff' && (c.status === 'approved' || c.status === 'draft') && (
                      <button
                        type="button"
                        onClick={() => certAction(c.id, 'issue')}
                        className="px-2.5 py-1.5 text-xs font-bold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                      >
                        Issue
                      </button>
                    )}
                    {mode === 'staff' && c.status === 'issued' && (
                      <button
                        type="button"
                        onClick={() => certAction(c.id, 'revoke')}
                        className="px-2.5 py-1.5 text-xs font-bold bg-red-600 text-white rounded-lg hover:bg-red-700 inline-flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Revoke
                      </button>
                    )}
                    {mode === 'staff' && (c.status === 'issued' || c.status === 'revoked') && (
                      <button
                        type="button"
                        onClick={() => certAction(c.id, 'reissue')}
                        className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        Reissue
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'honours' && (
        <div className="space-y-3">
          {mode === 'staff' && (
            <div className="flex flex-wrap gap-2 text-xs">
              {['', 'nursery', 'primary', 'secondary'].map((div) => (
                <button
                  key={div || 'all'}
                  type="button"
                  onClick={() => setDivisionFilter(div)}
                  className={`px-3 py-1.5 rounded-lg font-semibold border capitalize ${
                    divisionFilter === div ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {div || 'All Divisions'}
                </button>
              ))}
            </div>
          )}

          {awards.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center text-xs text-slate-500">
              <Award className="w-7 h-7 mx-auto mb-2 text-slate-400" />
              No honour roll awards generated yet. Divisions (Nursery, Primary, Secondary) are ranked independently.
            </div>
          ) : (
            awards.map((a) => (
              <div
                key={a.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                        a.award_tier === 'gold_honour'
                          ? 'bg-amber-200 text-amber-950'
                          : a.award_tier === 'silver_honour'
                          ? 'bg-slate-200 text-slate-900'
                          : 'bg-blue-100 text-blue-900'
                      }`}
                    >
                      {a.award_tier.replace('_', ' ')}
                    </span>
                    <span className="text-sm font-bold text-slate-900">{a.student_name}</span>
                    <span className="text-[11px] font-semibold uppercase text-slate-500">{a.education_level_code}</span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {a.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    {a.award_title} · {a.class_label} · Avg:{' '}
                    <strong>
                      {Number(a.average_score).toFixed(2)}/{a.scale_max}
                    </strong>{' '}
                    · Class #{a.class_rank}/{a.class_size} · Division #{a.division_rank}/{a.division_size}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => downloadPdfFromApi(`/honour-rolls/${a.id}/pdf?inline=1`, `${a.certificate_number}.pdf`, { inline: true })}
                    className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" /> Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadPdfFromApi(`/honour-rolls/${a.id}/pdf`, `${a.certificate_number}.pdf`, { inline: false })}
                    className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> PDF
                  </button>
                  {mode === 'staff' && a.status === 'draft' && (
                    <button
                      type="button"
                      onClick={() => handleHonourStatus(a.id, 'approved')}
                      className="px-2.5 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-lg"
                    >
                      Approve
                    </button>
                  )}
                  {mode === 'staff' && (a.status === 'draft' || a.status === 'approved') && (
                    <button
                      type="button"
                      onClick={() => handleHonourStatus(a.id, 'issued')}
                      className="px-2.5 py-1.5 text-xs font-bold bg-emerald-600 text-white rounded-lg"
                    >
                      Issue
                    </button>
                  )}
                  {mode === 'staff' && a.status === 'issued' && (
                    <button
                      type="button"
                      onClick={() => handleHonourStatus(a.id, 'revoked')}
                      className="px-2.5 py-1.5 text-xs font-bold bg-red-600 text-white rounded-lg"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
