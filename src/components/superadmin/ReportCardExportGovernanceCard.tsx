import React, { useEffect, useState } from 'react';
import { ShieldCheck, Save, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';
import { useTenant } from '../../context/TenantContext.tsx';

interface RoleExportRow {
  id: string;
  code: string;
  name: string;
  dutyPostCode: string;
  canExport: boolean;
  hasExplicitExport: boolean;
  canApprove: boolean;
  isLocked: boolean;
}

export const ReportCardExportGovernanceCard: React.FC = () => {
  const { currentSchool } = useTenant();
  const [policy, setPolicy] = useState({
    allowPdf: true,
    allowDocx: true,
    allowDraftExport: true,
    requireAuditLog: true,
    allowedRoles: ['super_admin', 'principal', 'vice_principal', 'school_secretary', 'exam_officer', 'academic_coordinator', 'hod'],
  });
  const [roles, setRoles] = useState<RoleExportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/report-cards/export-policy');
      if (res?.policy) {
        setPolicy({
          allowPdf: res.policy.allowPdf !== false,
          allowDocx: res.policy.allowDocx !== false,
          allowDraftExport: res.policy.allowDraftExport !== false,
          requireAuditLog: res.policy.requireAuditLog !== false,
          allowedRoles: Array.isArray(res.policy.allowedRoles) ? res.policy.allowedRoles : [],
        });
      }
      setRoles(Array.isArray(res?.roles) ? res.roles : []);
    } catch (err: any) {
      setStatus({ type: 'err', text: err?.message || 'Unable to load export governance.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [currentSchool.id]);

  const toggleRole = (code: string) => {
    if (code === 'super_admin') return;
    setPolicy((prev) => {
      const set = new Set(prev.allowedRoles);
      if (set.has(code)) set.delete(code);
      else set.add(code);
      return { ...prev, allowedRoles: Array.from(set) };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setStatus(null);
    try {
      await apiClient.put('/report-cards/export-policy', {
        ...policy,
        syncRolePermissions: true,
      });
      setStatus({
        type: 'ok',
        text: 'Saved report card export policy and synced results:export permissions across all roles.',
      });
      await load();
    } catch (err: any) {
      setStatus({ type: 'err', text: err?.message || 'Failed to save export policy.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-blue-700" />
            Report Card Export Authority (PDF &amp; Word .docx)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Grant or revoke report card export authority for School Secretary, Vice Principal, Exam Officer, HOD, or any custom duty post.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Export Policy'}
          </button>
        </div>
      </div>

      {status && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
            status.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {status.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{status.text}</span>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <label className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
          <input
            type="checkbox"
            checked={policy.allowPdf}
            onChange={(e) => setPolicy({ ...policy, allowPdf: e.target.checked })}
          />
          <span className="font-semibold text-slate-800">Allow A4 PDF Export</span>
        </label>
        <label className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
          <input
            type="checkbox"
            checked={policy.allowDocx}
            onChange={(e) => setPolicy({ ...policy, allowDocx: e.target.checked })}
          />
          <span className="font-semibold text-slate-800">Allow Word (.docx) Export</span>
        </label>
        <label className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
          <input
            type="checkbox"
            checked={policy.allowDraftExport}
            onChange={(e) => setPolicy({ ...policy, allowDraftExport: e.target.checked })}
          />
          <span className="font-semibold text-slate-800">Allow Draft Previews/Exports</span>
        </label>
        <label className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
          <input
            type="checkbox"
            checked={policy.requireAuditLog}
            onChange={(e) => setPolicy({ ...policy, requireAuditLog: e.target.checked })}
          />
          <span className="font-semibold text-slate-800">Log Every Export to Audit</span>
        </label>
      </div>

      {loading ? (
        <div className="py-4 text-xs text-slate-500">Loading role export permissions...</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 text-xs">
          {roles.map((r) => {
            const checked = r.isLocked || policy.allowedRoles.includes(r.code);
            return (
              <label
                key={r.id}
                className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                  checked ? 'border-blue-300 bg-blue-50/50' : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={r.isLocked}
                  checked={checked}
                  onChange={() => toggleRole(r.code)}
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{r.name}</div>
                  <div className="text-[10px] font-mono text-slate-500">{r.code}</div>
                </div>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
};
