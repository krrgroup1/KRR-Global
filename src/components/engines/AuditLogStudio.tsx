import React, { useState } from 'react';
import { useEngine } from '../../context/EngineContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import { History, ShieldCheck, Filter, Search, Clock, User, ArrowRight, CheckCircle2 } from 'lucide-react';
import { AuditAction } from '../../types/index.ts';

export const AuditLogStudio: React.FC = () => {
  const { currentSchool } = useTenant();
  const { auditLogs } = useEngine();

  const [filterAction, setFilterAction] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const filteredLogs = auditLogs.filter((log) => {
    const matchesAction = filterAction === 'ALL' || log.action === filterAction;
    const matchesQuery =
      !searchQuery ||
      log.performedByName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.details.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.entityType.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesAction && matchesQuery;
  });

  const actionCategories: { value: string; label: string }[] = [
    { value: 'ALL', label: 'All Audit Actions' },
    { value: 'AUTH_LOGIN', label: 'Auth & Logins' },
    { value: 'CONFIG_UPDATE', label: 'Configuration & Branding' },
    { value: 'WORKFLOW_TRANSITION', label: 'Workflow State Changes' },
    { value: 'GRADE_SUBMIT', label: 'Grade & Assessment Submissions' },
    { value: 'PAYMENT_RECEIVED', label: 'Fee Payments & Billing' },
  ];

  return (
    <div className="space-y-6 p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-blue-600 mb-1">
            <History className="w-4 h-4" />
            <span>Audit Engine • Compliance Trail</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Immutable Multi-Tenant Audit Trail</h2>
          <p className="text-xs text-slate-500">
            Cryptographically sealed and tamper-evident audit trail recording all structural changes and transactions.
          </p>
        </div>

        <div className="flex items-center space-x-2 bg-emerald-50 text-emerald-800 text-xs px-3 py-1.5 rounded-lg border border-emerald-200 font-semibold">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Tenant Isolated: {currentSchool.name}</span>
        </div>
      </div>

      {/* Filter and Search Toolbar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
        <div className="flex items-center space-x-2 w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search actor, entity or details..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-1.5 focus:outline-hidden"
          />
        </div>

        <div className="flex items-center space-x-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={filterAction}
            onChange={(e) => setFilterAction(e.target.value)}
            className="w-full sm:w-64 text-xs font-semibold px-3 py-1.5 border border-slate-300 rounded-lg bg-white focus:outline-hidden cursor-pointer"
          >
            {actionCategories.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold">
              <tr>
                <th className="py-3 px-4">Timestamp (UTC)</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Entity</th>
                <th className="py-3 px-4">Event Details & State Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No audit records match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-bold text-slate-900">{log.performedByName}</div>
                      <div className="text-[10px] text-slate-400">{log.performedByRole}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-semibold text-slate-700">{log.entityType}</span>
                      <div className="text-[10px] font-mono text-slate-400">{log.entityId}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 leading-relaxed max-w-md">
                      <div>{log.details}</div>
                      {log.stateBefore && log.stateAfter && (
                        <div className="mt-1 font-mono text-[10px] bg-slate-100 p-1.5 rounded border border-slate-200 flex items-center space-x-1.5 text-slate-700">
                          <span>{JSON.stringify(log.stateBefore)}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <span className="text-blue-700 font-bold">{JSON.stringify(log.stateAfter)}</span>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
