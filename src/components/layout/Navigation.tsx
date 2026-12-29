import React, { useEffect, useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiClient } from '../../services/api/apiClient.ts';
import {
  ShieldCheck,
  Palette,
  Sliders,
  GitFork,
  FileText,
  PlugZap,
  History,
  GraduationCap,
  Award,
  DollarSign,
  Layers,
  SlidersHorizontal,
  CheckCircle2,
  Lock,
  Flame,
  UserPlus,
  ClipboardCheck,
  CalendarCheck,
  Library,
  Bus,
  Package,
  ShieldAlert,
  MessageSquare,
  CreditCard,
  Eye,
  EyeOff,
  FolderTree,
  Users,
  KeyRound,
  Activity,
  LayoutDashboard,
  Clock,
  Briefcase,
  Server,
  Globe,
  Terminal,
} from 'lucide-react';

interface NavigationProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const Navigation: React.FC<NavigationProps> = ({ activeTab, setActiveTab }) => {
  const { currentConfig, hasPendingDraftChanges, completeConfig } = useTenant();
  const { currentUser, activeRole, hasPerm, portalResolution } = useAuth();
  const [showDisabledForAdmins, setShowDisabledForAdmins] = useState(false);
  const [enabledLevelCodes, setEnabledLevelCodes] = useState<string[] | null>(null);

  const isTrueSuperAdmin = currentUser.role === 'super_admin' || activeRole === 'super_admin';
  const isAdmin = isTrueSuperAdmin || ['school_admin', 'principal'].includes(activeRole);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/education/my-levels')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.enabledLevels) ? res.enabledLevels.map((l: any) => String(l.code)) : [];
        setEnabledLevelCodes(list);
      })
      .catch(() => {
        if (active) setEnabledLevelCodes(null);
      });
    return () => {
      active = false;
    };
  }, [currentUser?.id, currentConfig?.schoolId]);

  const hasNurseryLevel = isTrueSuperAdmin || (enabledLevelCodes ? enabledLevelCodes.includes('nursery') : false);
  const hasPrimaryLevel = isTrueSuperAdmin || (enabledLevelCodes ? enabledLevelCodes.includes('primary') : false);
  const isParentOrLeader =
    isTrueSuperAdmin ||
    ['guardian', 'parent', 'school_admin', 'principal', 'vice_principal', 'head_teacher', 'school_proprietor'].includes(
      activeRole
    );

  const isModuleActive = (moduleId: string) => {
    return currentConfig.modules[moduleId as any] ?? true;
  };

  const getCustomLabel = (moduleId: string, defaultName: string) => {
    return completeConfig?.modules?.customModuleLabels?.[moduleId] || defaultName;
  };

  const assignedPortalId = portalResolution?.assignedPortal || 'portal_admin';
  const assignedPortalLabel = portalResolution?.portalName || 'Duty Portal';

  const operationalItems = [
    { id: 'ops_staff_hr', moduleId: 'teachers', perm: 'staff', label: 'Staff & HR Directory', icon: Briefcase, isCore: true },
    { id: 'mod_students', moduleId: 'students', perm: 'students', label: getCustomLabel('students', 'Student Master'), icon: GraduationCap, isCore: true },
    { id: 'ops_timetable', moduleId: 'classes', perm: 'timetable', label: 'Timetables & Rooms', icon: Clock, isCore: true },
    { id: 'mod_admissions', moduleId: 'admissions', perm: 'admissions', label: getCustomLabel('admissions', 'Admissions Pipeline'), icon: UserPlus, isCore: false },
    { id: 'ops_attendance', moduleId: 'attendance', perm: 'attendance', label: getCustomLabel('attendance', 'Attendance Registers'), icon: ClipboardCheck, isCore: false },
    { id: 'ops_examinations', moduleId: 'examinations', perm: 'examinations', label: getCustomLabel('examinations', 'Examinations & Halls'), icon: CalendarCheck, isCore: false },
    { id: 'mod_results', moduleId: 'results', perm: 'results', label: getCustomLabel('results', 'Grades & Transcripts'), icon: Award, isCore: false },
    { id: 'mod_finance', moduleId: 'finance', perm: 'finance', label: getCustomLabel('finance', 'Fee Billing & Invoices'), icon: DollarSign, isCore: false },
    { id: 'ops_library', moduleId: 'library', perm: 'library', label: getCustomLabel('library', 'Library Catalog'), icon: Library, isCore: false },
    { id: 'ops_inventory', moduleId: 'inventory', perm: 'inventory', label: getCustomLabel('inventory', 'Inventory & Assets'), icon: Package, isCore: false },
    { id: 'ops_transport', moduleId: 'transport', perm: 'transport', label: getCustomLabel('transport', 'Transport & Fleet'), icon: Bus, isCore: false },
    { id: 'ops_documents', moduleId: 'school', perm: 'documents', label: 'Documents & Certificates', icon: FileText, isCore: true },
    { id: 'ops_comms', moduleId: 'communication', perm: 'communication', label: getCustomLabel('communication', 'Broadcasts & Messages'), icon: MessageSquare, isCore: false },
    { id: 'mod_whatsapp', moduleId: 'communication', perm: 'communication', label: 'WhatsApp Messaging', icon: MessageSquare, isCore: false },
    { id: 'ops_payroll', moduleId: 'payroll', perm: 'payroll', label: getCustomLabel('payroll', 'Staff Payroll'), icon: CreditCard, isCore: false },
  ];

  const visibleOpsItems = operationalItems.filter((item) => {
    const active = item.isCore || isModuleActive(item.moduleId);
    const permitted = isTrueSuperAdmin || hasPerm(item.perm, 'view');
    if (!permitted) return false;
    if (active) return true;
    return isAdmin && showDisabledForAdmins;
  });

  const navSections: any[] = [];
  const isDeveloperPortal = activeRole === 'developer' || assignedPortalId === 'portal_developer';

  // 1. Assigned Professional Duty Portal (Always top for non-super-admins, or quick portal list for Super Admin)
  if (!isTrueSuperAdmin && isDeveloperPortal) {
    navSections.push({
      title: 'DEVELOPER API PORTAL',
      items: [
        {
          id: 'portal_developer',
          label: 'API Marketplace & Keys',
          icon: Terminal,
          highlight: true,
        },
      ],
    });
  } else if (!isTrueSuperAdmin) {
    navSections.push({
      title: 'MY ASSIGNED WORKSPACE',
      items: [
        {
          id: assignedPortalId,
          label: assignedPortalLabel,
          icon: LayoutDashboard,
          highlight: true,
        },
        ...(['principal', 'vice_principal', 'school_secretary', 'school_admin', 'exam_officer', 'hod', 'academic_coordinator'].includes(activeRole) ||
        hasPerm('results', 'approve') ||
        hasPerm('results', 'export')
          ? [{ id: 'super_report_cards', label: 'Report Cards & Exports', icon: Award }]
          : []),
        ...(['principal', 'vice_principal', 'school_admin'].includes(activeRole) || hasPerm('academic', 'configure')
          ? [{ id: 'super_cameroon_academic', label: 'Bilingual Systems & Trades', icon: FolderTree }]
          : []),
        ...(['bursar', 'school_admin', 'principal'].includes(activeRole) || hasPerm('finance', 'configure')
          ? [{ id: 'super_fee_receipts', label: 'Fee Schedules & Receipts', icon: CreditCard }]
          : []),
        ...(['school_admin', 'principal'].includes(activeRole) || hasPerm('administration', 'manage')
          ? [{ id: 'super_parent_services', label: 'Parent Services & Portal', icon: Users }]
          : []),
        ...(hasNurseryLevel ? [{ id: 'mod_nursery', label: 'Nursery Management', icon: GraduationCap }] : []),
        ...(hasPrimaryLevel ? [{ id: 'mod_primary', label: 'Primary Management', icon: Layers }] : []),
        ...(isParentOrLeader ? [{ id: 'mod_unified_parent', label: 'My Children (All Levels)', icon: Users }] : []),
        ...(hasNurseryLevel || hasPrimaryLevel
          ? [{ id: 'mod_education_fees', label: 'Level Fee Structures', icon: DollarSign }]
          : []),
        ...(['principal', 'vice_principal', 'school_admin', 'school_proprietor', 'head_teacher', 'academic_coordinator', 'nursery_coordinator', 'primary_coordinator', 'exam_officer', 'hod', 'school_secretary'].includes(activeRole)
          ? [{ id: 'mod_teacher_management', label: 'Teachers & Assignments', icon: Users }]
          : []),
        ...(['teacher', 'nursery_teacher', 'primary_teacher', 'secondary_teacher', 'class_teacher', 'subject_teacher'].includes(activeRole)
          ? [{ id: 'mod_my_students', label: 'My Assigned Students', icon: GraduationCap }]
          : []),
      ],
    });
  } else {
    navSections.push({
      title: 'SUPER ADMIN CONTROL CENTER',
      items: [
        { id: 'portal_super_admin', label: 'Executive Control Hub', icon: LayoutDashboard, highlight: true },
        { id: 'super_teacher_management', label: 'Teachers & Assignments', icon: Users },
        { id: 'mod_assign_students', label: 'Assign Students to Teachers', icon: GraduationCap },
        { id: 'mod_curriculum_presets', label: 'Nursery & Primary Subjects', icon: Layers },
        { id: 'super_education_levels', label: 'Education Levels & Config', icon: Layers },
        { id: 'mod_nursery', label: 'Nursery Management', icon: GraduationCap },
        { id: 'mod_primary', label: 'Primary Management', icon: FolderTree },
        { id: 'mod_education_fees', label: 'Level Fee Structures', icon: DollarSign },
        { id: 'mod_unified_parent', label: 'My Children (All Levels)', icon: Users },
        { id: 'super_parent_services', label: 'Parent Services & Portal', icon: Users },
        { id: 'super_cameroon_academic', label: 'Bilingual Systems & Trades', icon: FolderTree },
        { id: 'super_fee_receipts', label: 'Fee Schedules & Receipts', icon: CreditCard },
        { id: 'super_report_cards', label: 'Report Cards & Signatures', icon: Award },
        { id: 'super_infrastructure', label: 'Cloud & Neon Infrastructure', icon: Server },
        { id: 'super_saas_billing', label: 'Payment Methods & SaaS', icon: CreditCard },
        { id: 'super_developer_marketplace', label: 'Developer API Marketplace', icon: Terminal },
        { id: 'super_whatsapp', label: 'WhatsApp & AI Assistant', icon: MessageSquare },
        { id: 'super_cms_seo', label: 'Public Site, SEO & AdSense', icon: Globe },
        { id: 'super_user_provisioning', label: 'User Provisioning Center', icon: Users },
        { id: 'super_rbac_manager', label: 'Roles & Duty Posts (RBAC)', icon: KeyRound },
        { id: 'ops_audit_db', label: 'Immutable DB Audit Log', icon: History },
        { id: 'ops_system_health', label: 'System Health & Backup', icon: Activity },
      ],
    });

    navSections.push({
      title: 'DEPARTMENTAL DUTY PORTALS',
      items: [
        { id: 'portal_principal', label: 'Principal Portal', icon: ShieldCheck },
        { id: 'portal_vice_principal', label: 'Vice Principal Portal', icon: ClipboardCheck },
        { id: 'portal_bursar', label: 'Bursar & Treasury Portal', icon: DollarSign },
        { id: 'portal_secretary', label: 'School Secretary Portal', icon: FileText },
        { id: 'portal_discipline', label: 'Discipline Master Portal', icon: ShieldAlert },
        { id: 'portal_security', label: 'Security Supervisor Portal', icon: Lock },
        { id: 'portal_hod', label: 'Head of Department (HOD)', icon: FolderTree },
        { id: 'portal_exam_officer', label: 'Exam Officer Portal', icon: Award },
        { id: 'portal_academic_coordinator', label: 'Academic Coordinator', icon: CalendarCheck },
        { id: 'portal_welfare', label: 'Student Welfare Portal', icon: Users },
        { id: 'portal_librarian', label: 'Librarian Portal', icon: Library },
        { id: 'portal_clinic', label: 'School Clinic / Nurse', icon: Activity },
        { id: 'portal_counselor', label: 'Guidance Counselor', icon: MessageSquare },
        { id: 'portal_storekeeper', label: 'Storekeeper & Inventory', icon: Package },
        { id: 'portal_lab_technician', label: 'Lab Technician Portal', icon: Activity },
        { id: 'portal_boarding_master', label: 'Boarding / Hostel Master', icon: LayoutDashboard },
        { id: 'portal_sports_master', label: 'Sports Coordinator', icon: Award },
        { id: 'portal_transport_officer', label: 'Transport Officer', icon: Bus },
        { id: 'portal_cafeteria_manager', label: 'Cafeteria Manager', icon: Package },
        { id: 'portal_ict_admin', label: 'ICT & Systems Officer', icon: Terminal },
        { id: 'portal_teacher', label: 'Teacher Workspace', icon: BookOpenIconPlaceholder },
        { id: 'portal_student', label: 'Student Self-Service', icon: GraduationCap },
        { id: 'portal_parent', label: 'Parent Family Portal', icon: Users },
      ],
    });
  }

  // 2. Operational Modules (filtered dynamically by permission AND enabled state!)
  if (visibleOpsItems.length > 0) {
    navSections.push({
      title: 'OPERATIONAL MODULES',
      extraHeader: isAdmin && (
        <button
          type="button"
          onClick={() => setShowDisabledForAdmins(!showDisabledForAdmins)}
          title={showDisabledForAdmins ? 'Hide inactive modules' : 'Show inactive modules'}
          className="text-[10px] text-slate-400 hover:text-slate-200 flex items-center space-x-1"
        >
          {showDisabledForAdmins ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
          <span>{showDisabledForAdmins ? 'Hide Off' : 'All'}</span>
        </button>
      ),
      items: visibleOpsItems.map((m) => ({
        id: m.id,
        label: m.label,
        icon: m.icon,
        enabled: m.isCore || isModuleActive(m.moduleId),
      })),
    });
  }

  // 3. White-Label Branding, Academic Engine & System Configuration (preserved intact for Super Admin / School Admin)
  if (isTrueSuperAdmin || activeRole === 'school_admin') {
    navSections.push({
      title: 'CONFIGURATION & WHITE-LABEL ENGINES',
      items: [
        {
          id: 'settings_config_center',
          label: 'Configuration Center',
          icon: SlidersHorizontal,
          badge: hasPendingDraftChanges ? 'Draft*' : '26 Categories',
        },
        { id: 'constitution', label: 'Master Constitution', icon: ShieldCheck },
        { id: 'engine_firebase', label: '0. Firebase & Foundation', icon: Flame },
        { id: 'engine_config_branding', label: '1. Branding & Theme Engine', icon: Palette },
        { id: 'engine_academic_structure', label: '2. Academic Structure Engine', icon: FolderTree },
        { id: 'engine_config_academic', label: '3. Academic Rules & Scales', icon: Sliders },
        { id: 'engine_config_modules', label: '4. Module Feature Registry', icon: Layers },
        { id: 'engine_workflows', label: '5. Workflow Engine (FSM)', icon: GitFork },
        { id: 'engine_templates', label: '6. Template Engine & Tokens', icon: FileText },
        { id: 'engine_integrations', label: '7. Integration Adapters', icon: PlugZap },
        { id: 'engine_audit', label: '8. Engine Audit Log', icon: History },
      ],
    });
  }

  return (
    <aside id="app-navigation-sidebar" className="w-68 bg-slate-900 text-slate-300 flex flex-col shrink-0 min-h-[calc(100vh-4rem)] print:hidden">
      <div className="p-3.5 space-y-5 flex-1 overflow-y-auto">
        {navSections.map((section, idx) => (
          <div key={idx} className="space-y-1.5">
            <div className="flex items-center justify-between px-2.5">
              <h4 className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                {section.title}
              </h4>
              {section.extraHeader}
            </div>
            <div className="space-y-0.5">
              {section.items.map((item: any) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                const isItemDisabled = item.enabled === false;

                return (
                  <button
                    key={item.id}
                    id={`nav-item-${item.id}`}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 text-xs font-medium rounded-lg transition-colors ${
                      isActive
                        ? 'bg-blue-600 text-white font-semibold'
                        : item.highlight
                        ? 'bg-slate-800 text-blue-300 border border-blue-500/20 hover:bg-slate-800'
                        : isItemDisabled
                        ? 'opacity-40 text-slate-500 hover:bg-slate-800/50'
                        : 'hover:bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </div>

                    {item.badge && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-blue-300 shrink-0">
                        {item.badge}
                      </span>
                    )}

                    {isItemDisabled && (
                      <span className="text-[10px] bg-slate-800 text-slate-500 px-1.5 py-0.5 rounded flex items-center space-x-1 shrink-0">
                        <Lock className="w-2.5 h-2.5" />
                        <span>Off</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="p-3.5 bg-slate-950/70 border-t border-slate-800 text-[11px] space-y-1">
        <div className="flex items-center justify-between text-slate-400">
          <span>Config Version</span>
          <span className="text-blue-400 font-mono font-bold">v{completeConfig?.version || 1}</span>
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <span>Role Isolation</span>
          <span className="text-emerald-400 font-semibold flex items-center space-x-1">
            <CheckCircle2 className="w-3 h-3" />
            <span>RBAC Active</span>
          </span>
        </div>
      </div>
    </aside>
  );
};

function BookOpenIconPlaceholder(props: any) {
  return <GraduationCap {...props} />;
}
