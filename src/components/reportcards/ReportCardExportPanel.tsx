import React, { useEffect, useState } from 'react';
import { Download, Eye, FileText, Search, ShieldCheck, AlertCircle, RefreshCw } from 'lucide-react';
import { apiClient, downloadReportCardDocx, downloadReportCardPdf } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import { OfficialReportCardModal } from '../common/OfficialPrintModals.tsx';

interface ExportPolicy {
  allowPdf: boolean;
  allowDocx: boolean;
  allowDraftExport: boolean;
  requireAuditLog: boolean;
  allowedRoles: string[];
  canCurrentUserExport: boolean;
}

interface ReportCardExportPanelProps {
  title?: string;
  subtitle?: string;
}

export const ReportCardExportPanel: React.FC<ReportCardExportPanelProps> = ({
  title = 'Report Card Export Center (PDF & Word)',
  subtitle = 'Preview, verify, and download official A4 bilingual PDF and editable Microsoft Word (.docx) report cards according to Super Admin export permissions.',
}) => {
  const { currentUser } = useAuth();
  const { currentSchool } = useTenant();

  const [cards, setCards] = useState<any[]>([]);
  const [policy, setPolicy] = useState<ExportPolicy>({
    allowPdf: true,
    allowDocx: true,
    allowDraftExport: true,
    requireAuditLog: true,
    allowedRoles: [],
    canCurrentUserExport: true,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'approved' | 'draft'>('all');
  const [lang, setLang] = useState<'bilingual' | 'en' | 'fr'>('bilingual');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [previewCard, setPreviewCard] = useState<any | null>(null);

  const load = async () => {
    setLoading(true);
    setNotice(null);
    try {
      const [cardsRes, polRes] = await Promise.all([
        apiClient.get('/report-cards'),
        apiClient.get('/report-cards/export-policy').catch(() => null),
      ]);
      setCards(cardsRes?.reportCards || []);
      if (polRes?.policy) {
        setPolicy({
          allowPdf: polRes.policy.allowPdf !== false,
          allowDocx: polRes.policy.allowDocx !== false,
          allowDraftExport: polRes.policy.allowDraftExport !== false,
          requireAuditLog: polRes.policy.requireAuditLog !== false,
          allowedRoles: Array.isArray(polRes.policy.allowedRoles) ? polRes.policy.allowedRoles : [],
          canCurrentUserExport: Boolean(polRes.canCurrentUserExport ?? true),
        });
      }
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Unable to load report cards for export.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [currentSchool.id]);

  const handleExport = async (card: any, format: 'pdf' | 'docx') => {
    setBusyId(`${card.id}_${format}`);
    setNotice(null);
    try {
      const safeName = `${String(card.student_name || 'student').replace(/[^a-z0-9]/gi, '_')}_${card.verification_code}.${format}`;
      if (format === 'docx') {
        await downloadReportCardDocx(card.id, lang, safeName, currentSchool.id);
      } else {
        await downloadReportCardPdf(card.id, lang, safeName, currentSchool.id);
      }
      setNotice({
        type: 'ok',
        text: `Downloaded ${format.toUpperCase()} report card for ${card.student_name} (${card.verification_code}).`,
      });
    } catch (err: any) {
      setNotice({
        type: 'err',
        text: err?.message || `Export failed. Verify your role has report card export permission.`,
      });
    } finally {
      setBusyId(null);
    }
  };

  const filtered = cards.filter((c) => {
    if (statusFilter === 'approved' && c.workflow_status !== 'approved') return false;
    if (statusFilter === 'draft' && c.workflow_status === 'approved') return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${c.student_name || ''} ${c.admission_number || ''} ${c.class_level_name || ''} ${c.verification_code || ''}`
      .toLowerCase()
      .includes(q);
  });

  const canRoleApproveOrBypassDraft = ['super_admin', 'principal'].includes(currentUser.role) || ['super_admin', 'principal'].includes(currentUser.dutyPostCode || '');

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/70">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            <span>{title}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Export language"
            value={lang}
            onChange={(e) => setLang(e.target.value as 'bilingual' | 'en' | 'fr')}
            className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
          >
            <option value="bilingual">Bilingual (EN / FR)</option>
            <option value="en">English Only</option>
            <option value="fr">French Only</option>
          </select>
          <select
            aria-label="Filter report card status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'approved' | 'draft')}
            className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="approved">Approved Only</option>
            <option value="draft">Draft / In Review</option>
          </select>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              placeholder="Search student or code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-48"
            />
          </div>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {!policy.canCurrentUserExport && (
        <div className="mx-5 mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>
            Report card export permission is currently disabled for your role. Contact your Super Administrator to enable <strong className="font-mono">results:export</strong> in RBAC &amp; Export Governance.
          </span>
        </div>
      )}

      {notice && (
        <div
          className={`mx-5 mt-4 p-3 rounded-lg border text-xs flex items-center justify-between ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-bold">
            ×
          </button>
        </div>
      )}

      <div className="px-5 py-2.5 border-b border-slate-100 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
        <span>PDF Export: <strong className={policy.allowPdf ? 'text-emerald-700' : 'text-rose-700'}>{policy.allowPdf ? 'Enabled' : 'Disabled'}</strong></span>
        <span>Word (.docx) Export: <strong className={policy.allowDocx ? 'text-emerald-700' : 'text-rose-700'}>{policy.allowDocx ? 'Enabled' : 'Disabled'}</strong></span>
        <span>Draft Exports: <strong className="text-slate-800">{policy.allowDraftExport ? 'Allowed' : 'Approved Cards Only'}</strong></span>
        <span>Audit Logging: <strong className="text-slate-800">{policy.requireAuditLog ? 'Active' : 'Off'}</strong></span>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500">Loading issued report cards...</div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500">No report cards match your filter.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2.5 px-4">Student &amp; Class</th>
                <th className="py-2.5 px-4">Verification Code</th>
                <th className="py-2.5 px-4">Period</th>
                <th className="py-2.5 px-4 text-right">Weighted Avg</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((card) => {
                const isApproved = card.workflow_status === 'approved';
                const draftBlocked = !isApproved && !policy.allowDraftExport && !canRoleApproveOrBypassDraft;
                const canPdf = policy.canCurrentUserExport && policy.allowPdf && !draftBlocked;
                const canDocx = policy.canCurrentUserExport && policy.allowDocx && !draftBlocked;

                return (
                  <tr key={card.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{card.student_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {card.admission_number} · {card.class_level_name} ({card.section_name})
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">{card.verification_code}</td>
                    <td className="py-2.5 px-4 text-slate-600">{card.period_name || card.period_id}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                      {Number(card.weighted_average || 0).toFixed(2)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                          isApproved
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {String(card.workflow_status || 'draft').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewCard(card)}
                        className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 rounded text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Eye className="w-3 h-3" />
                        Preview
                      </button>
                      <button
                        type="button"
                        disabled={!canPdf || busyId === `${card.id}_pdf`}
                        onClick={() => handleExport(card, 'pdf')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-700 text-white rounded text-[11px] font-semibold hover:bg-blue-800 disabled:opacity-40"
                      >
                        <Download className="w-3 h-3" />
                        {busyId === `${card.id}_pdf` ? 'PDF...' : 'PDF'}
                      </button>
                      <button
                        type="button"
                        disabled={!canDocx || busyId === `${card.id}_docx`}
                        onClick={() => handleExport(card, 'docx')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-blue-700 bg-white text-blue-800 rounded text-[11px] font-semibold hover:bg-blue-50 disabled:opacity-40"
                      >
                        <FileText className="w-3 h-3" />
                        {busyId === `${card.id}_docx` ? 'DOCX...' : 'Word'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {previewCard && (
        <OfficialReportCardModal
          reportCard={previewCard}
          schoolName={currentSchool.name}
          schoolMotto={currentSchool.motto}
          onClose={() => setPreviewCard(null)}
        />
      )}
    </div>
  );
};
