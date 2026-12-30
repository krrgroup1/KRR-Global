import React, { useEffect, useMemo, useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiClient } from '../../services/api/apiClient.ts';
import {
  Activity,
  Award,
  Briefcase,
  Bus,
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  CreditCard,
  DollarSign,
  Eye,
  EyeOff,
  FileText,
  Flame,
  FolderTree,
  GitFork,
  Globe,
  GraduationCap,
  History,
  Home,
  KeyRound,
  Layers,
  Library,
  Lock,
  MessageSquare,
  Package,
  Palette,
  PlugZap,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  Terminal,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';

interface NavigationProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface NavItem {
  id: string;
  label: string;
  keywords?: string;
  icon: React.FC<any>;
  enabled?: boolean;
  highlight?: boolean;
}

interface NavGroup {
  id: string;
  title: string;
  defaultOpen: boolean;
  extraHeader?: React.ReactNode;
  items: NavItem[];
}

export const Navigation: React.FC<NavigationProps> = ({
  activeTab,
  setActiveTab,
  mobileOpen = false,
  onCloseMobile,
}) => {
  const { currentConfig, hasPendingDraftChanges, completeConfig } = useTenant();
  const { currentUser, activeRole, hasPerm, portalResolution } = useAuth();
  const [showDisabledForAdmins, setShowDisabledForAdmins] = useState(false);
  const [enabledLevelCodes, setEnabledLevelCodes] = useState<string[] | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  const isTrueSuperAdmin = currentUser.role === 'super_admin' || activeRole === 'super_admin';
  const isAdmin = isTrueSuperAdmin || ['school_admin', 'principal'].includes(activeRole);
  const isDeveloperPortal =
    activeRole === 'developer' || portalResolution?.assignedPortal === 'portal_developer';

  useEffect(() => {
    let active = true;
    apiClient
      .get('/education/my-levels')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.enabledLevels)
          ? res.enabledLevels.map((l: any) => String(l.code))
          : [];
        setEnabledLevelCodes(list);
      })
      .catch(() => {
        if (active) setEnabledLevelCodes(null);
      });
    return () => {
      active = false;
    };
  }, [currentUser?.id, currentConfig?.schoolId]);

  const hasNurseryLevel =
    isTrueSuperAdmin || (enabledLevelCodes ? enabledLevelCodes.includes('nursery') : false);
  const hasPrimaryLevel =
    isTrueSuperAdmin || (enabledLevelCodes ? enabledLevelCodes.includes('primary') : false);
  const isParentOrLeader =
    isTrueSuperAdmin ||
    [
      'guardian',
      'parent',
      'school_admin',
      'principal',
      'vice_principal',
      'head_teacher',
      'school_proprietor',
    ].includes(activeRole);

  const isModuleActive = (moduleId: string) => currentConfig.modules[moduleId as any] ?? true;

  const getCustomLabel = (moduleId: string, defaultName: string) =>
    completeConfig?.modules?.customModuleLabels?.[moduleId] || defaultName;

  const canSeeOps = (moduleId: string, perm: string, isCore = false) => {
    const active = isCore || isModuleActive(moduleId);
    const permitted = isTrueSuperAdmin || hasPerm(perm, 'view');
    if (!permitted) return false;
    if (active) return true;
    return isAdmin && showDisabledForAdmins;
  };

  const assignedPortalId = portalResolution?.assignedPortal || 'portal_admin';
  const assignedPortalLabel = isTrueSuperAdmin ? 'Home Dashboard' : 'My Home Page';

  const isTeacherManager =
    isTrueSuperAdmin ||
    [
      'principal',
      'vice_principal',
      'school_admin',
      'school_proprietor',
      'head_teacher',
      'academic_coordinator',
      'nursery_coordinator',
      'primary_coordinator',
      'exam_officer',
      'hod',
      'school_secretary',
    ].includes(activeRole);

  const canEnterMarks =
    isTeacherManager ||
    [
      'teacher',
      'nursery_teacher',
      'primary_teacher',
      'secondary_teacher',
      'class_teacher',
      'subject_teacher',
    ].includes(activeRole);

  const canExportReports =
    isTrueSuperAdmin ||
    [
      'principal',
      'vice_principal',
      'school_secretary',
      'school_admin',
      'exam_officer',
      'hod',
      'academic_coordinator',
    ].includes(activeRole) ||
    hasPerm('results', 'approve') ||
    hasPerm('results', 'export');

  const groups: NavGroup[] = useMemo(() => {
    if (!isTrueSuperAdmin && isDeveloperPortal) {
      return [
        {
          id: 'developer',
          title: 'Developer Tools',
          defaultOpen: true,
          items: [
            {
              id: 'portal_developer',
              label: 'API Keys & Access',
              icon: Terminal,
              highlight: true,
            },
          ],
        },
      ];
    }

    const result: NavGroup[] = [
      {
        id: 'home',
        title: 'Start Here',
        defaultOpen: true,
        items: [
          {
            id: isTrueSuperAdmin ? 'portal_super_admin' : assignedPortalId,
            label: assignedPortalLabel,
            keywords: 'home start dashboard main overview',
            icon: Home,
            highlight: true,
          },
        ],
      },
    ];

    // Group: Students & Classes
    const studentItems: NavItem[] = [];
    if (canSeeOps('students', 'students', true)) {
      studentItems.push({
        id: 'mod_students',
        label: getCustomLabel('students', 'Students List'),
        keywords: 'pupils learners register enrollment',
        icon: GraduationCap,
        enabled: true,
      });
    }
    if (canSeeOps('admissions', 'admissions', false)) {
      studentItems.push({
        id: 'mod_admissions',
        label: getCustomLabel('admissions', 'New Admissions'),
        keywords: 'register apply enroll new student',
        icon: UserPlus,
        enabled: isModuleActive('admissions'),
      });
    }
    if (hasNurseryLevel) {
      studentItems.push({
        id: 'mod_nursery',
        label: 'Nursery School',
        keywords: 'kindergarten preschool kids baby',
        icon: GraduationCap,
      });
    }
    if (hasPrimaryLevel) {
      studentItems.push({
        id: 'mod_primary',
        label: 'Primary School',
        keywords: 'class 1 2 3 4 5 6 elementary',
        icon: Layers,
      });
    }
    if (isParentOrLeader) {
      studentItems.push({
        id: 'mod_unified_parent',
        label: 'My Children',
        keywords: 'parent family kids report',
        icon: Users,
      });
    }
    if (canSeeOps('attendance', 'attendance', false)) {
      studentItems.push({
        id: 'ops_attendance',
        label: getCustomLabel('attendance', 'Daily Attendance'),
        keywords: 'present absent roll call',
        icon: ClipboardCheck,
        enabled: isModuleActive('attendance'),
      });
    }
    if (canSeeOps('classes', 'timetable', true)) {
      studentItems.push({
        id: 'ops_timetable',
        label: 'Timetables & Rooms',
        keywords: 'schedule calendar lessons',
        icon: Clock,
        enabled: true,
      });
    }
    studentItems.push({
      id: 'mod_virtual_classroom',
      label: 'Virtual Classroom',
      keywords: 'online live class video whiteboard zoom lesson meeting',
      icon: Video,
      enabled: true,
    });
    if (studentItems.length > 0) {
      result.push({
        id: 'students_classes',
        title: 'Students & Classes',
        defaultOpen: true,
        items: studentItems,
      });
    }

    // Group: Teachers, Marks & Report Cards
    const academicItems: NavItem[] = [];
    if (canEnterMarks) {
      academicItems.push({
        id: 'mod_marks_entry',
        label: 'Enter All Marks',
        keywords: 'grades scores fill submit vp secretary',
        icon: ClipboardCheck,
      });
    }
    if (canExportReports) {
      academicItems.push({
        id: 'super_report_cards',
        label: 'Report Cards',
        keywords: 'print pdf word bulletins results qr',
        icon: Award,
      });
    }
    if (isTeacherManager) {
      academicItems.push({
        id: isTrueSuperAdmin ? 'super_teacher_management' : 'mod_teacher_management',
        label: 'Teachers & Classes',
        keywords: 'faculty staff allocate workload approve',
        icon: Users,
      });
    }
    if (isTrueSuperAdmin) {
      academicItems.push(
        {
          id: 'mod_assign_students',
          label: 'Assign Students',
          keywords: 'link student teacher roster',
          icon: GraduationCap,
        },
        {
          id: 'mod_curriculum_presets',
          label: 'Subjects & Courses',
          keywords: 'nursery primary secondary syllabus',
          icon: Layers,
        }
      );
    }
    if (
      [
        'teacher',
        'nursery_teacher',
        'primary_teacher',
        'secondary_teacher',
        'class_teacher',
        'subject_teacher',
      ].includes(activeRole)
    ) {
      academicItems.push({
        id: 'mod_my_students',
        label: 'My Assigned Students',
        keywords: 'my class pupils list',
        icon: GraduationCap,
      });
    }
    if (canSeeOps('examinations', 'examinations', false)) {
      academicItems.push({
        id: 'ops_examinations',
        label: getCustomLabel('examinations', 'Exams & Halls'),
        keywords: 'test schedule exam',
        icon: CalendarCheck,
        enabled: isModuleActive('examinations'),
      });
    }
    if (canSeeOps('results', 'results', false)) {
      academicItems.push({
        id: 'mod_results',
        label: getCustomLabel('results', 'Grades & Transcripts'),
        keywords: 'marks scores averages transcript',
        icon: Award,
        enabled: isModuleActive('results'),
      });
    }
    if (academicItems.length > 0) {
      result.push({
        id: 'academics',
        title: 'Marks & Report Cards',
        defaultOpen: true,
        items: academicItems,
      });
    }

    // Group: Fees & Money
    const moneyItems: NavItem[] = [];
    if (canSeeOps('finance', 'finance', false)) {
      moneyItems.push({
        id: 'mod_finance',
        label: getCustomLabel('finance', 'Fees & Invoices'),
        keywords: 'tuition payment money balance',
        icon: DollarSign,
        enabled: isModuleActive('finance'),
      });
    }
    if (
      isTrueSuperAdmin ||
      ['bursar', 'school_admin', 'principal'].includes(activeRole) ||
      hasPerm('finance', 'configure')
    ) {
      moneyItems.push({
        id: 'super_fee_receipts',
        label: 'Receipts & Fee Setup',
        keywords: 'receipt tuition schedule paid',
        icon: CreditCard,
      });
    }
    if (hasNurseryLevel || hasPrimaryLevel) {
      moneyItems.push({
        id: 'mod_education_fees',
        label: 'Fees by School Level',
        keywords: 'nursery primary secondary tuition',
        icon: DollarSign,
      });
    }
    if (canSeeOps('payroll', 'payroll', false)) {
      moneyItems.push({
        id: 'ops_payroll',
        label: getCustomLabel('payroll', 'Staff Salaries'),
        keywords: 'payroll wages pay',
        icon: CreditCard,
        enabled: isModuleActive('payroll'),
      });
    }
    if (isTrueSuperAdmin) {
      moneyItems.push({
        id: 'super_saas_billing',
        label: 'Plans & Payments',
        keywords: 'momo orange money subscription billing',
        icon: CreditCard,
      });
    }
    if (moneyItems.length > 0) {
      result.push({
        id: 'money',
        title: 'Fees & Payments',
        defaultOpen: false,
        items: moneyItems,
      });
    }

    // Group: Messages & Families
    const msgItems: NavItem[] = [];
    if (canSeeOps('communication', 'communication', false)) {
      msgItems.push(
        {
          id: 'mod_whatsapp',
          label: 'WhatsApp Messages',
          keywords: 'chat sms send parent message',
          icon: MessageSquare,
          enabled: isModuleActive('communication'),
        },
        {
          id: 'ops_comms',
          label: getCustomLabel('communication', 'Notices & Alerts'),
          keywords: 'announcement broadcast news',
          icon: MessageSquare,
          enabled: isModuleActive('communication'),
        }
      );
    }
    if (
      isTrueSuperAdmin ||
      ['school_admin', 'principal'].includes(activeRole) ||
      hasPerm('administration', 'manage')
    ) {
      msgItems.push({
        id: 'super_parent_services',
        label: 'Parent Portal Settings',
        keywords: 'parents guardians accounts',
        icon: Users,
      });
    }
    if (isTrueSuperAdmin) {
      msgItems.push({
        id: 'super_whatsapp',
        label: 'WhatsApp Auto-Reply',
        keywords: 'bot ai meta whatsapp setup',
        icon: MessageSquare,
      });
    }
    if (msgItems.length > 0) {
      result.push({
        id: 'messages',
        title: 'Messages & Families',
        defaultOpen: false,
        items: msgItems,
      });
    }

    // Group: School Operations
    const opsItems: NavItem[] = [];
    if (canSeeOps('teachers', 'staff', true)) {
      opsItems.push({
        id: 'ops_staff_hr',
        label: 'Staff Directory',
        keywords: 'employees teachers hr contacts',
        icon: Briefcase,
        enabled: true,
      });
    }
    if (canSeeOps('school', 'documents', true)) {
      opsItems.push({
        id: 'ops_documents',
        label: 'Documents & Certificates',
        keywords: 'files letters attestation pdf',
        icon: FileText,
        enabled: true,
      });
    }
    if (canSeeOps('library', 'library', false)) {
      opsItems.push({
        id: 'ops_library',
        label: getCustomLabel('library', 'Library Books'),
        keywords: 'books borrow reading',
        icon: Library,
        enabled: isModuleActive('library'),
      });
    }
    if (canSeeOps('inventory', 'inventory', false)) {
      opsItems.push({
        id: 'ops_inventory',
        label: getCustomLabel('inventory', 'Supplies & Stock'),
        keywords: 'assets storekeeper desks',
        icon: Package,
        enabled: isModuleActive('inventory'),
      });
    }
    if (canSeeOps('transport', 'transport', false)) {
      opsItems.push({
        id: 'ops_transport',
        label: getCustomLabel('transport', 'School Buses'),
        keywords: 'transport fleet driver route',
        icon: Bus,
        enabled: isModuleActive('transport'),
      });
    }
    if (opsItems.length > 0) {
      result.push({
        id: 'operations',
        title: 'Daily Operations',
        defaultOpen: false,
        extraHeader: isAdmin ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowDisabledForAdmins((v) => !v);
            }}
            title={showDisabledForAdmins ? 'Hide turned-off features' : 'Show turned-off features'}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 px-1.5 py-0.5 rounded"
          >
            {showDisabledForAdmins ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showDisabledForAdmins ? 'Hide Off' : 'Show All'}</span>
          </button>
        ) : undefined,
        items: opsItems,
      });
    }

    // Group: School Setup & Website (Admins only, collapsed by default for simplicity)
    if (isTrueSuperAdmin || activeRole === 'school_admin') {
      const setupItems: NavItem[] = [];
      if (isTrueSuperAdmin) {
        setupItems.push(
          { id: 'super_user_provisioning', label: 'Add & Manage Users', keywords: 'login password staff account', icon: Users },
          { id: 'super_rbac_manager', label: 'Roles & Permissions', keywords: 'access rbac duty post', icon: KeyRound },
          { id: 'super_education_levels', label: 'School Levels Setup', keywords: 'nursery primary secondary enable', icon: Layers },
          { id: 'super_virtual_classroom', label: 'Virtual Classroom Setup', keywords: 'livekit video online classroom turn webrtc', icon: Video },
          { id: 'super_cameroon_academic', label: 'Tracks & Trades', keywords: 'anglophone francophone technical', icon: FolderTree },
          { id: 'super_cms_seo', label: 'Public Website & Articles', keywords: 'seo adsense blog home page', icon: Globe },
          { id: 'super_infrastructure', label: 'Cloud & Storage', keywords: 'database neon supabase backup', icon: Server },
          { id: 'super_developer_marketplace', label: 'Developer API', keywords: 'keys openapi webhook', icon: Terminal },
          { id: 'ops_audit_db', label: 'Activity History', keywords: 'audit log who changed', icon: History },
          { id: 'ops_system_health', label: 'System Health & Backups', keywords: 'backup export recovery', icon: Activity }
        );
      } else if (hasPerm('academic', 'configure')) {
        setupItems.push({ id: 'super_cameroon_academic', label: 'Tracks & Trades', icon: FolderTree });
      }
      setupItems.push(
        {
          id: 'settings_config_center',
          label: hasPendingDraftChanges ? 'School Settings (Unsaved)' : 'School Settings',
          keywords: 'configuration preferences',
          icon: SlidersHorizontal,
        },
        { id: 'engine_config_branding', label: 'Logo & Colors', keywords: 'theme crest brand', icon: Palette },
        { id: 'engine_academic_structure', label: 'Classes & Years', keywords: 'terms sequences sections', icon: FolderTree },
        { id: 'engine_config_academic', label: 'Grading Rules', keywords: 'bands coefficients pass mark', icon: Sliders },
        { id: 'engine_config_modules', label: 'Turn Features On / Off', keywords: 'modules enable disable', icon: Layers },
        { id: 'engine_workflows', label: 'Approval Steps', keywords: 'workflow fsm', icon: GitFork },
        { id: 'engine_templates', label: 'Document Layouts', keywords: 'templates print pdf', icon: FileText },
        { id: 'engine_integrations', label: 'Connected Services', keywords: 'email sms api adapter', icon: PlugZap },
        { id: 'engine_firebase', label: 'Cloud Connection', keywords: 'firebase foundation', icon: Flame },
        { id: 'engine_audit', label: 'Settings Change Log', keywords: 'history log', icon: History },
        { id: 'constitution', label: 'Platform Guide', keywords: 'help rules overview', icon: ShieldCheck }
      );
      result.push({
        id: 'settings',
        title: 'Settings & Website',
        defaultOpen: false,
        items: setupItems,
      });
    }

    // Group: Switch Staff View (Super Admin only, neatly collapsed by default)
    if (isTrueSuperAdmin) {
      result.push({
        id: 'portals',
        title: 'Open Another Staff View',
        defaultOpen: false,
        items: [
          { id: 'portal_principal', label: 'Principal View', icon: ShieldCheck },
          { id: 'portal_vice_principal', label: 'Vice Principal View', icon: ClipboardCheck },
          { id: 'portal_bursar', label: 'Bursar & Fees View', icon: DollarSign },
          { id: 'portal_secretary', label: 'School Secretary View', icon: FileText },
          { id: 'portal_discipline', label: 'Discipline Master View', icon: ShieldAlert },
          { id: 'portal_security', label: 'Security View', icon: Lock },
          { id: 'portal_hod', label: 'Head of Department View', icon: FolderTree },
          { id: 'portal_exam_officer', label: 'Exam Officer View', icon: Award },
          { id: 'portal_academic_coordinator', label: 'Academic Coordinator View', icon: CalendarCheck },
          { id: 'portal_welfare', label: 'Student Welfare View', icon: Users },
          { id: 'portal_librarian', label: 'Librarian View', icon: Library },
          { id: 'portal_clinic', label: 'School Nurse View', icon: Activity },
          { id: 'portal_counselor', label: 'Guidance Counselor View', icon: MessageSquare },
          { id: 'portal_storekeeper', label: 'Storekeeper View', icon: Package },
          { id: 'portal_lab_technician', label: 'Lab Technician View', icon: Activity },
          { id: 'portal_boarding_master', label: 'Boarding Master View', icon: Home },
          { id: 'portal_sports_master', label: 'Sports Coordinator View', icon: Award },
          { id: 'portal_transport_officer', label: 'Transport Officer View', icon: Bus },
          { id: 'portal_cafeteria_manager', label: 'Cafeteria View', icon: Package },
          { id: 'portal_ict_admin', label: 'IT Officer View', icon: Terminal },
          { id: 'portal_teacher', label: 'Teacher View', icon: GraduationCap },
          { id: 'portal_student', label: 'Student View', icon: GraduationCap },
          { id: 'portal_parent', label: 'Parent View', icon: Users },
        ],
      });
    }

    return result;
  }, [
    isTrueSuperAdmin,
    isDeveloperPortal,
    assignedPortalId,
    assignedPortalLabel,
    activeRole,
    hasNurseryLevel,
    hasPrimaryLevel,
    isParentOrLeader,
    showDisabledForAdmins,
    hasPendingDraftChanges,
    currentConfig.modules,
    completeConfig?.modules?.customModuleLabels,
  ]);

  // Automatically expand whichever group contains the currently selected page
  useEffect(() => {
    const owner = groups.find((g) => g.items.some((it) => it.id === activeTab));
    if (owner) {
      setOpenGroups((prev) => (prev[owner.id] ? prev : { ...prev, [owner.id]: true }));
    }
  }, [activeTab, groups]);

  const query = searchQuery.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    if (!query) return groups;
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (it) =>
            it.label.toLowerCase().includes(query) ||
            (it.keywords || '').toLowerCase().includes(query) ||
            g.title.toLowerCase().includes(query)
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [groups, query]);

  const isGroupOpen = (group: NavGroup) => {
    if (query) return true;
    if (openGroups[group.id] !== undefined) return openGroups[group.id];
    return group.defaultOpen;
  };

  const toggleGroup = (group: NavGroup) => {
    setOpenGroups((prev) => ({
      ...prev,
      [group.id]: !(prev[group.id] !== undefined ? prev[group.id] : group.defaultOpen),
    }));
  };

  const handleSelectItem = (id: string) => {
    setActiveTab(id);
    onCloseMobile?.();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white text-slate-900">
      {/* Mobile drawer close header */}
      <div className="flex lg:hidden items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
        <span className="text-base font-bold text-slate-900">Menu</span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
          <span>Close</span>
        </button>
      </div>

      {/* Big Friendly Search Box */}
      <div className="p-3.5 border-b border-slate-200">
        <label htmlFor="nav-quick-search" className="sr-only">
          Find a page
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="nav-quick-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Find a page... (e.g. fees)"
            className="w-full min-h-[42px] pl-9 pr-9 py-2 rounded-lg border border-slate-300 bg-slate-50 text-sm text-slate-900 placeholder:text-slate-500 focus:bg-white focus:border-blue-600"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Simple Collapsible Groups */}
      <nav aria-label="Main menu" className="flex-1 overflow-y-auto p-3 space-y-2">
        {filteredGroups.length === 0 ? (
          <div className="px-3 py-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">No page matched &ldquo;{searchQuery}&rdquo;.</p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-sm font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Show full menu
            </button>
          </div>
        ) : (
          filteredGroups.map((group) => {
            const expanded = isGroupOpen(group);
            const showHeader = group.id !== 'home' || filteredGroups.length > 1;
            return (
              <div key={group.id} className="pb-1 border-b border-slate-100 last:border-b-0">
                {showHeader && group.id !== 'home' ? (
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => toggleGroup(group)}
                    className="w-full flex items-center justify-between px-3 py-2.5 min-h-[42px] rounded-lg text-left hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <span className="text-sm font-bold text-slate-800">{group.title}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      {group.extraHeader}
                      {expanded ? (
                        <ChevronDown className="w-4 h-4 text-slate-600" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-600" />
                      )}
                    </div>
                  </button>
                ) : null}

                {(expanded || group.id === 'home') && (
                  <div className="mt-0.5 space-y-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      const isItemDisabled = item.enabled === false;

                      return (
                        <button
                          key={item.id}
                          id={`nav-item-${item.id}`}
                          type="button"
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => handleSelectItem(item.id)}
                          className={`w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 text-[15px] rounded-lg transition-colors text-left cursor-pointer ${
                            isActive
                              ? 'bg-blue-700 text-white font-semibold shadow-sm'
                              : isItemDisabled
                              ? 'text-slate-400 hover:bg-slate-50'
                              : 'text-slate-800 font-medium hover:bg-slate-100 hover:text-slate-950'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Icon
                              className={`w-5 h-5 shrink-0 ${
                                isActive ? 'text-white' : isItemDisabled ? 'text-slate-400' : 'text-slate-600'
                              }`}
                            />
                            <span className="truncate">{item.label}</span>
                          </div>
                          {isItemDisabled && (
                            <span className="text-xs font-medium text-slate-500 shrink-0 pl-2">
                              Off
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </nav>

      {/* Calm, reassuring footer action */}
      <div className="p-3 border-t border-slate-200 bg-slate-50">
        <button
          type="button"
          onClick={() => handleSelectItem(isTrueSuperAdmin ? 'portal_super_admin' : assignedPortalId)}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-semibold text-slate-900 cursor-pointer"
        >
          <Home className="w-4 h-4" />
          <span>Back to Home</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        id="app-navigation-sidebar"
        className="hidden lg:flex w-72 shrink-0 flex-col border-r border-slate-200 bg-white min-h-[calc(100vh-4.5rem)] print:hidden"
      >
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet slide-over drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-80 max-w-[88vw] h-full shadow-2xl border-r border-slate-200 flex flex-col">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};
