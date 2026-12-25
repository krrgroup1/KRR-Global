import React, { useEffect, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  ShieldCheck,
  Users,
  GraduationCap,
  DollarSign,
  Layers,
  Database,
  Download,
  RefreshCw,
  ArrowUpRight,
  AlertTriangle,
  Activity,
} from 'lucide-react';

interface SuperAdminDashboardProps {
  onNavigate: (tabId: string) => void;
}

interface AdminModuleCard {
  num: number;
  title: string;
  category: string;
  targetTab: string;
  moduleKey?: string;
}

const ALL_35_MODULES: AdminModuleCard[] = [
  { num: 1, title: 'Executive Dashboard', category: 'Command', targetTab: 'super_admin_home' },
  { num: 2, title: 'School Configuration', category: 'Settings', targetTab: 'settings_config_center' },
  { num: 3, title: 'Administration & Management', category: 'Governance', targetTab: 'portal_admin' },
  { num: 4, title: 'User & Account Management', category: 'Security', targetTab: 'super_user_provisioning' },
  { num: 5, title: 'Roles & Permissions (RBAC)', category: 'Security', targetTab: 'super_rbac_manager' },
  { num: 6, title: 'Staff Management (HR)', category: 'Personnel', targetTab: 'ops_staff_hr' },
  { num: 7, title: 'Teacher Management', category: 'Academic', targetTab: 'portal_teacher' },
  { num: 8, title: 'Student Management', category: 'Students', targetTab: 'mod_students' },
  { num: 9, title: 'Parent Services & Self-Service Portal', category: 'Community', targetTab: 'super_parent_services' },
  { num: 10, title: 'Academic Management', category: 'Academic', targetTab: 'engine_academic_structure' },
  { num: 11, title: 'Classes & Departments', category: 'Academic', targetTab: 'engine_academic_structure' },
  { num: 12, title: 'Subjects & Curriculum', category: 'Academic', targetTab: 'engine_config_academic' },
  { num: 13, title: 'Timetable Management', category: 'Operations', targetTab: 'ops_timetable' },
  { num: 14, title: 'Attendance Management', category: 'Academic', targetTab: 'ops_attendance', moduleKey: 'attendance' },
  { num: 15, title: 'Examination & Assessment', category: 'Academic', targetTab: 'ops_examinations', moduleKey: 'examinations' },
  { num: 16, title: 'Report Cards & Digital Signatures', category: 'Academic', targetTab: 'super_report_cards', moduleKey: 'results' },
  { num: 17, title: 'Admissions & Registration', category: 'Registry', targetTab: 'ops_admissions', moduleKey: 'admissions' },
  { num: 18, title: 'Fees & Financial Management', category: 'Finance', targetTab: 'mod_finance', moduleKey: 'finance' },
  { num: 19, title: 'Bursary Management', category: 'Finance', targetTab: 'portal_bursar', moduleKey: 'finance' },
  { num: 20, title: 'Accounting & Financial Reports', category: 'Finance', targetTab: 'portal_bursar', moduleKey: 'finance' },
  { num: 21, title: 'Discipline & Behaviour', category: 'Welfare', targetTab: 'portal_discipline', moduleKey: 'discipline' },
  { num: 22, title: 'Security & Visitor Management', category: 'Campus', targetTab: 'portal_security' },
  { num: 23, title: 'Library Management', category: 'Facilities', targetTab: 'ops_library', moduleKey: 'library' },
  { num: 24, title: 'Inventory & Asset Management', category: 'Operations', targetTab: 'ops_inventory', moduleKey: 'inventory' },
  { num: 25, title: 'Transport Management', category: 'Operations', targetTab: 'ops_transport', moduleKey: 'transport' },
  { num: 26, title: 'Communication & Notifications', category: 'Community', targetTab: 'ops_comms', moduleKey: 'communication' },
  { num: 27, title: 'Document Management', category: 'Registry', targetTab: 'ops_documents' },
  { num: 28, title: 'Certificate Management', category: 'Registry', targetTab: 'ops_documents' },
  { num: 29, title: 'School Events & Activities', category: 'Community', targetTab: 'ops_comms' },
  { num: 30, title: 'Reports & Analytics', category: 'Intelligence', targetTab: 'portal_principal' },
  { num: 31, title: 'Audit Logs & Activity', category: 'Compliance', targetTab: 'ops_audit_db' },
  { num: 32, title: 'System Integrations', category: 'Platform', targetTab: 'engine_integrations' },
  { num: 33, title: 'Backup & Data Recovery', category: 'Platform', targetTab: 'ops_system_health' },
  { num: 34, title: 'Deployment & System Health', category: 'Platform', targetTab: 'ops_system_health' },
  { num: 35, title: 'Advanced Settings & Branding', category: 'Settings', targetTab: 'engine_config_branding' },
];

export const SuperAdminDashboard: React.FC<SuperAdminDashboardProps> = ({ onNavigate }) => {
  const { currentSchool, currentConfig } = useTenant();
  const { currentUser } = useAuth();
  const [metrics, setMetrics] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [filterCat, setFilterCat] = useState<string>('All');
  const [loading, setLoading] = useState(true);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [m, h, comms] = await Promise.all([
        apiClient.get('/analytics/executive'),
        apiClient.get('/system/health'),
        apiClient.get('/comms/overview'),
      ]);
      setMetrics(m);
      setHealth(h);
      setNotifications((comms.notifications || []).filter((n: any) => !n.is_read));
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentSchool.id]);

  const handleDownloadBackup = async () => {
    try {
      const data = await apiClient.get('/system/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${currentSchool.tenantCode || 'school'}_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setExportMessage(
        `Full tenant JSON backup ${data.backupRecord?.id || ''} stored in ${String(data.backupRecord?.storageProvider || 'supabase').toUpperCase()} and recorded in the audit trail.`
      );
    } catch (err: any) {
      setExportMessage(`Backup failed: ${err.message}`);
    }
  };

  const categories = ['All', ...Array.from(new Set(ALL_35_MODULES.map((m) => m.category)))];
  const filteredModules = ALL_35_MODULES.filter((m) => filterCat === 'All' || m.category === filterCat);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-slate-500">
            Super Administration · {currentSchool.name} · {currentUser.displayName}
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
            Enterprise Control Center
          </h1>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Metrics
          </button>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="px-3.5 py-2 text-xs font-semibold text-white rounded-lg flex items-center gap-1.5"
            style={{ backgroundColor: currentSchool.theme?.primaryColor || '#1e3a8a' }}
          >
            <Download className="w-3.5 h-3.5" />
            Export Tenant Backup
          </button>
        </div>
      </div>

      {exportMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
          {exportMessage}
        </div>
      )}

      {/* Unconfigured Duty Post / System Notifications */}
      {notifications.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>Administrative System Alerts ({notifications.length})</span>
          </div>
          {notifications.map((n) => (
            <div key={n.id} className="flex items-center justify-between gap-4 text-xs text-amber-900 border-t border-amber-200/60 pt-2">
              <div>
                <span className="font-semibold">{n.title}:</span> {n.message}
              </div>
              <button
                type="button"
                onClick={async () => {
                  await apiClient.patch(`/notifications/${n.id}/read`);
                  loadData();
                }}
                className="text-xs font-semibold text-amber-800 hover:underline shrink-0"
              >
                Acknowledge
              </button>
            </div>
          ))}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>Active Students</span>
            <GraduationCap className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {loading ? '—' : metrics?.studentsCount ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>Staff & Faculty</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {loading ? '—' : `${metrics?.staffCount ?? 0} (${metrics?.teacherCount ?? 0} teachers)`}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>Tuition Collected</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {loading ? '—' : `$${(metrics?.collectedTotal ?? 0).toLocaleString()}`}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>Pending Approvals</span>
            <ShieldCheck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {loading ? '—' : metrics?.pendingApprovals ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 flex items-center justify-between">
            <span>Database Health</span>
            <Database className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-sm font-bold text-slate-900 mt-2 flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-emerald-600" />
            <span>
              {health?.neonConnected || health?.status === 'healthy'
                ? 'Neon PostgreSQL'
                : health
                ? 'Neon Disconnected'
                : 'Checking'}
            </span>
          </div>
        </div>
      </div>

      {/* Quick Portal Launchers */}
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
          Duty-Post Portals & Governance Shortcuts
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
          {[
            { label: 'Parent Portal Admin', tab: 'super_parent_services' },
            { label: 'Bilingual Systems & Trades', tab: 'super_cameroon_academic' },
            { label: 'Fee & Receipt Engine', tab: 'super_fee_receipts' },
            { label: 'Report Card Studio', tab: 'super_report_cards' },
            { label: 'Neon & Cloud Infra', tab: 'super_infrastructure' },
            { label: 'MoMo / OM & SaaS', tab: 'super_saas_billing' },
            { label: 'Public CMS & AdSense', tab: 'super_cms_seo' },
            { label: 'User Provisioning', tab: 'super_user_provisioning' },
            { label: 'Roles & RBAC', tab: 'super_rbac_manager' },
            { label: 'Principal Portal', tab: 'portal_principal' },
            { label: 'Vice Principal', tab: 'portal_vice_principal' },
            { label: 'Bursar & Ledger', tab: 'portal_bursar' },
            { label: 'School Secretary', tab: 'portal_secretary' },
            { label: 'Discipline Master', tab: 'portal_discipline' },
            { label: 'Security Portal', tab: 'portal_security' },
            { label: 'Staff & Teachers', tab: 'portal_teacher' },
          ].map((p) => (
            <button
              key={p.tab}
              type="button"
              onClick={() => onNavigate(p.tab)}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-left flex items-center justify-between"
            >
              <span className="truncate">{p.label}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          ))}
        </div>
      </div>

      {/* All 35 Administration Modules Directory */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-slate-600" />
            <h2 className="text-sm font-bold text-slate-900">
              35 Enterprise Administration Modules
            </h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCat(cat)}
                className={`px-2.5 py-1 text-xs rounded border ${
                  filterCat === cat
                    ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:gap-px bg-slate-200">
          {filteredModules.map((mod) => {
            const isDisabled = mod.moduleKey && currentConfig.modules?.[mod.moduleKey as any] === false;
            return (
              <button
                key={mod.num}
                type="button"
                onClick={() => onNavigate(mod.targetTab)}
                className="bg-white hover:bg-slate-50 p-3.5 text-left flex items-center justify-between transition-colors"
              >
                <div className="min-w-0 pr-3">
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {String(mod.num).padStart(2, '0')} · {mod.category}
                  </div>
                  <div className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                    {mod.title}
                  </div>
                </div>
                <span
                  className={`text-[11px] font-semibold shrink-0 ${
                    isDisabled ? 'text-amber-600' : 'text-emerald-700'
                  }`}
                >
                  {isDisabled ? 'Disabled' : 'Open →'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
