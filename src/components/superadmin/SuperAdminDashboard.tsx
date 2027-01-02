import React, { useEffect, useState } from 'react';
import { apiClient, downloadPdfFromApi } from '../../services/api/apiClient.ts';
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
  ChevronDown,
  ClipboardCheck,
  FileText,
  Lock,
  MessageSquare,
  UserPlus,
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

const COMMON_TASKS = [
  {
    title: 'Students & Classes',
    desc: 'View student lists, admissions, and class groups.',
    tab: 'mod_students',
    icon: GraduationCap,
  },
  {
    title: 'Enter All Marks',
    desc: 'Assign teachers and record student marks for every subject.',
    tab: 'portal_teacher',
    icon: ClipboardCheck,
  },
  {
    title: 'Report Cards',
    desc: 'Approve marks and create printable report cards.',
    tab: 'super_report_cards',
    icon: FileText,
  },
  {
    title: 'Fees & Payments',
    desc: 'Track school fees, payments, and receipts.',
    tab: 'super_fee_receipts',
    icon: DollarSign,
  },
  {
    title: 'WhatsApp Messages',
    desc: 'Send announcements and reminders to parents and staff.',
    tab: 'ops_comms',
    icon: MessageSquare,
  },
  {
    title: 'Teachers & Staff',
    desc: 'Add staff accounts, emails, and passwords.',
    tab: 'super_user_provisioning',
    icon: UserPlus,
  },
];

const ALL_35_MODULES: AdminModuleCard[] = [
  { num: 1, title: 'Home Dashboard', category: 'Overview', targetTab: 'super_admin_home' },
  { num: 2, title: 'School Settings', category: 'Settings', targetTab: 'settings_config_center' },
  { num: 3, title: 'Administration Office', category: 'Management', targetTab: 'portal_admin' },
  { num: 4, title: 'Users & Logins', category: 'Accounts', targetTab: 'super_user_provisioning' },
  { num: 5, title: 'Roles & Permissions', category: 'Accounts', targetTab: 'super_rbac_manager' },
  { num: 6, title: 'Staff Directory (HR)', category: 'Staff', targetTab: 'ops_staff_hr' },
  { num: 7, title: 'Teacher Management', category: 'Classes & Marks', targetTab: 'portal_teacher' },
  { num: 8, title: 'Students', category: 'Students', targetTab: 'mod_students' },
  { num: 9, title: 'Parent Services', category: 'Families', targetTab: 'super_parent_services' },
  { num: 10, title: 'School Levels & Terms', category: 'Classes & Marks', targetTab: 'engine_academic_structure' },
  { num: 11, title: 'Classes & Departments', category: 'Classes & Marks', targetTab: 'engine_academic_structure' },
  { num: 12, title: 'Subjects & Grading', category: 'Classes & Marks', targetTab: 'engine_config_academic' },
  { num: 13, title: 'Timetables', category: 'Daily Work', targetTab: 'ops_timetable' },
  { num: 14, title: 'Attendance', category: 'Classes & Marks', targetTab: 'ops_attendance', moduleKey: 'attendance' },
  { num: 15, title: 'Exams & Tests', category: 'Classes & Marks', targetTab: 'ops_examinations', moduleKey: 'examinations' },
  { num: 16, title: 'Report Cards & Signatures', category: 'Classes & Marks', targetTab: 'super_report_cards', moduleKey: 'results' },
  { num: 17, title: 'New Admissions', category: 'Students', targetTab: 'ops_admissions', moduleKey: 'admissions' },
  { num: 18, title: 'Fees & Finance', category: 'Fees', targetTab: 'mod_finance', moduleKey: 'finance' },
  { num: 19, title: 'Bursar Office', category: 'Fees', targetTab: 'portal_bursar', moduleKey: 'finance' },
  { num: 20, title: 'Accounting & Ledgers', category: 'Fees', targetTab: 'portal_bursar', moduleKey: 'finance' },
  { num: 21, title: 'Student Discipline', category: 'Student Care', targetTab: 'portal_discipline', moduleKey: 'discipline' },
  { num: 22, title: 'Security & Visitors', category: 'Campus', targetTab: 'portal_security' },
  { num: 23, title: 'Library', category: 'Facilities', targetTab: 'ops_library', moduleKey: 'library' },
  { num: 24, title: 'Store & Inventory', category: 'Daily Work', targetTab: 'ops_inventory', moduleKey: 'inventory' },
  { num: 25, title: 'School Transport', category: 'Daily Work', targetTab: 'ops_transport', moduleKey: 'transport' },
  { num: 26, title: 'Messages & Alerts', category: 'Families', targetTab: 'ops_comms', moduleKey: 'communication' },
  { num: 27, title: 'School Documents', category: 'Records', targetTab: 'ops_documents' },
  { num: 28, title: 'Certificates', category: 'Records', targetTab: 'ops_documents' },
  { num: 29, title: 'School Events', category: 'Families', targetTab: 'ops_comms' },
  { num: 30, title: 'Summary Reports', category: 'Overview', targetTab: 'portal_principal' },
  { num: 31, title: 'Activity History', category: 'Records', targetTab: 'ops_audit_db' },
  { num: 32, title: 'Connected Services', category: 'Settings', targetTab: 'engine_integrations' },
  { num: 33, title: 'Backups & Recovery', category: 'Settings', targetTab: 'ops_system_health' },
  { num: 34, title: 'System Status', category: 'Settings', targetTab: 'ops_system_health' },
  { num: 35, title: 'Logo & Colors', category: 'Settings', targetTab: 'engine_config_branding' },
];

const STAFF_VIEWS = [
  { label: 'Parent Services', tab: 'super_parent_services' },
  { label: 'School Levels & Trades', tab: 'super_cameroon_academic' },
  { label: 'Fees & Receipts', tab: 'super_fee_receipts' },
  { label: 'Report Cards', tab: 'super_report_cards' },
  { label: 'Database & Storage', tab: 'super_infrastructure' },
  { label: 'Plans & Billing', tab: 'super_saas_billing' },
  { label: 'Website & SEO', tab: 'super_cms_seo' },
  { label: 'Users & Logins', tab: 'super_user_provisioning' },
  { label: 'Roles & Permissions', tab: 'super_rbac_manager' },
  { label: 'Principal View', tab: 'portal_principal' },
  { label: 'Vice Principal View', tab: 'portal_vice_principal' },
  { label: 'Bursar View', tab: 'portal_bursar' },
  { label: 'Secretary View', tab: 'portal_secretary' },
  { label: 'Discipline View', tab: 'portal_discipline' },
  { label: 'Security View', tab: 'portal_security' },
  { label: 'Teacher View', tab: 'portal_teacher' },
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
  const [showAllTools, setShowAllTools] = useState(false);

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
        `Backup ${data.backupRecord?.id || ''} saved safely and recorded in the activity history.`
      );
    } catch (err: any) {
      setExportMessage(`Backup failed: ${err.message}`);
    }
  };

  const handleDownloadPdf = async (kind: 'presentation' | 'navigation') => {
    setExportMessage(null);
    try {
      if (kind === 'presentation') {
        await downloadPdfFromApi('/admin/presentation-guide.pdf', 'KRR-Global-Presentation-Guide.pdf', {
          requiresAuth: true,
        });
        const status = await apiClient.get('/admin/presentation-guide/status').catch(() => null);
        setExportMessage(
          status
            ? `Presentation Guide v${status.version} (${status.pageCount || 10} pages, rev ${status.revisionHash || status.currentRevisionHash}, ${status.lastGeneratedAt ? status.lastGeneratedAt.slice(0, 10) : 'fresh'}) downloaded.`
            : 'Official 10-page Presentation Guide (PDF) downloaded successfully.'
        );
      } else {
        await downloadPdfFromApi('/public/system-guide.pdf', 'KRR-Global-Navigation-Guide.pdf');
        const status = await apiClient.get('/public/system-guide/status').catch(() => null);
        setExportMessage(
          status
            ? `Navigation Guide v${status.version} (${status.pageCount || 8} pages, rev ${status.revisionHash || status.currentRevisionHash}) downloaded.`
            : 'User & Navigation Guide (8-page PDF) downloaded successfully.'
        );
      }
    } catch (err: any) {
      setExportMessage(`PDF export failed: ${err?.message || 'Unable to generate PDF.'}`);
    }
  };

  const categories = ['All', ...Array.from(new Set(ALL_35_MODULES.map((m) => m.category)))];
  const filteredModules = ALL_35_MODULES.filter((m) => filterCat === 'All' || m.category === filterCat);

  return (
    <div className="p-5 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Calm Top Greeting */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-sm font-medium text-slate-600">
            {currentSchool.name} · Signed in as {currentUser.displayName}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-0.5">
            Welcome Home
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadData}
            className="min-h-[44px] px-4 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Refresh Numbers</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadPdf('presentation')}
            className="min-h-[44px] px-4 text-sm font-semibold text-amber-950 bg-amber-100 border border-amber-300 hover:bg-amber-200 rounded-lg inline-flex items-center gap-2 cursor-pointer"
            title="Exclusive to Super Admin"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Presentation Guide (PDF)</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadPdf('navigation')}
            className="min-h-[44px] px-4 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Navigation Guide (PDF)</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="min-h-[44px] px-4 text-sm font-semibold text-white rounded-lg inline-flex items-center gap-2 cursor-pointer"
            style={{ backgroundColor: currentSchool.theme?.primaryColor || '#1d4ed8' }}
          >
            <Download className="w-4 h-4" />
            <span>Download Backup</span>
          </button>
        </div>
      </div>

      {exportMessage && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-sm font-medium text-emerald-900">
          {exportMessage}
        </div>
      )}

      {/* Alerts Requiring Attention */}
      {notifications.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-base font-bold text-amber-950">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
            <span>Needs Your Attention ({notifications.length})</span>
          </div>
          {notifications.map((n) => (
            <div
              key={n.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-950 border-t border-amber-200 pt-3"
            >
              <div>
                <span className="font-semibold">{n.title}:</span> {n.message}
              </div>
              <button
                type="button"
                onClick={async () => {
                  await apiClient.patch(`/notifications/${n.id}/read`);
                  loadData();
                }}
                className="min-h-[40px] px-3.5 rounded-lg bg-white border border-amber-300 text-sm font-semibold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer"
              >
                Mark as Read
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Big Plain-English Common Tasks */}
      <section aria-labelledby="common-tasks-heading" className="space-y-3">
        <h2 id="common-tasks-heading" className="text-lg font-bold text-slate-900">
          What would you like to do today?
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {COMMON_TASKS.map((task) => {
            const Icon = task.icon;
            return (
              <button
                key={task.tab}
                type="button"
                onClick={() => onNavigate(task.tab)}
                className="min-h-[96px] bg-white border border-slate-200 hover:border-blue-600 hover:bg-blue-50/40 rounded-xl p-5 text-left flex items-start gap-4 transition-colors shadow-xs cursor-pointer group"
              >
                <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 group-hover:bg-blue-700 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                  <Icon className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-base font-bold text-slate-900 flex items-center justify-between gap-2">
                    <span>{task.title}</span>
                    <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-700 shrink-0" />
                  </div>
                  <p className="text-sm text-slate-600 mt-1 leading-snug">{task.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Simple Numbers Summary */}
      <section aria-label="School summary numbers" className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-sm font-medium text-slate-600 flex items-center justify-between gap-2">
            <span>Students</span>
            <GraduationCap className="w-4 h-4 text-slate-500 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {loading ? '—' : metrics?.studentsCount ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-sm font-medium text-slate-600 flex items-center justify-between gap-2">
            <span>Staff</span>
            <Users className="w-4 h-4 text-slate-500 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {loading ? '—' : metrics?.staffCount ?? 0}
          </div>
          {!loading && (
            <div className="text-xs font-medium text-slate-500 mt-0.5 tabular-nums">
              {metrics?.teacherCount ?? 0} teachers
            </div>
          )}
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-sm font-medium text-slate-600 flex items-center justify-between gap-2">
            <span>Fees Collected</span>
            <DollarSign className="w-4 h-4 text-emerald-700 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1.5 tabular-nums">
            {loading ? '—' : `$${(metrics?.collectedTotal ?? 0).toLocaleString()}`}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-sm font-medium text-slate-600 flex items-center justify-between gap-2">
            <span>Waiting Approval</span>
            <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1.5 tabular-nums">
            {loading ? '—' : metrics?.pendingApprovals ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-sm font-medium text-slate-600 flex items-center justify-between gap-2">
            <span>Database</span>
            <Database className="w-4 h-4 text-blue-700 shrink-0" />
          </div>
          <div className="text-base font-bold text-slate-900 mt-2 flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              {health?.neonConnected || health?.status === 'healthy'
                ? 'Connected'
                : health
                ? 'Offline'
                : 'Checking'}
            </span>
          </div>
        </div>
      </section>

      {/* Collapsible Full Directory for Advanced Users */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          aria-expanded={showAllTools}
          onClick={() => setShowAllTools((prev) => !prev)}
          className="w-full min-h-[56px] px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Layers className="w-5 h-5 text-slate-700 shrink-0" />
            <div>
              <div className="text-base font-bold text-slate-900">
                Show All Tools & Staff Views ({ALL_35_MODULES.length})
              </div>
              <div className="text-sm text-slate-600">
                {showAllTools
                  ? 'Click to hide the full list of tools.'
                  : 'Open if you need a specific staff view, setting, or school tool.'}
              </div>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-slate-600 shrink-0 transition-transform ${showAllTools ? 'rotate-180' : ''}`}
          />
        </button>

        {showAllTools && (
          <div className="border-t border-slate-200 p-5 space-y-6">
            <div>
              <h3 className="text-sm font-bold text-slate-800 mb-3">Staff Views & Settings Shortcuts</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {STAFF_VIEWS.map((p) => (
                  <button
                    key={p.tab}
                    type="button"
                    onClick={() => onNavigate(p.tab)}
                    className="min-h-[44px] px-3.5 py-2 text-sm font-semibold text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate">{p.label}</span>
                    <ArrowUpRight className="w-4 h-4 text-slate-500 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-200 pt-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-800">All School Tools</h3>
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFilterCat(cat)}
                      className={`min-h-[36px] px-3 text-sm rounded-lg border cursor-pointer ${
                        filterCat === cat
                          ? 'bg-blue-700 text-white border-blue-700 font-semibold'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {filteredModules.map((mod) => {
                  const isDisabled = mod.moduleKey && currentConfig.modules?.[mod.moduleKey as any] === false;
                  return (
                    <button
                      key={mod.num}
                      type="button"
                      onClick={() => onNavigate(mod.targetTab)}
                      className="min-h-[56px] bg-white hover:bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-500 tabular-nums">
                          {mod.category}
                        </div>
                        <div className="text-[15px] font-semibold text-slate-900 truncate mt-0.5">
                          {mod.title}
                        </div>
                      </div>
                      <span
                        className={`text-sm font-semibold shrink-0 ${
                          isDisabled ? 'text-amber-700' : 'text-blue-700'
                        }`}
                      >
                        {isDisabled ? 'Off' : 'Open →'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

