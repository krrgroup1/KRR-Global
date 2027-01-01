import React, { useEffect, useRef, useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiClient } from '../../services/api/apiClient.ts';
import {
  ShieldCheck,
  Lock,
  Mail,
  ArrowRight,
  Eye,
  EyeOff,
  Phone,
  Globe,
  School,
  CheckCircle2,
  Layout,
  RefreshCw,
  AlertCircle,
  KeyRound,
  UserPlus,
  MailCheck,
  ShieldAlert,
  Search,
  X,
  LayoutGrid,
} from 'lucide-react';
import { ParentRegistrationModal } from './ParentRegistrationModal.tsx';
import { PWAInstallButton } from '../common/PWAInstallButton.tsx';

export interface PublicPortalMeta {
  code: string;
  name: string;
  description: string;
  departmentScope: string;
  targetPortal: string;
  routeSlug: string;
  isEnabled: boolean;
  allowDirectLogin: boolean;
  sortOrder: number;
}

interface PortalContextResponse {
  brandName: string;
  domain?: string;
  websiteUrl?: string;
  footerText?: string;
  loginFooterText?: string;
  footerLinks?: Array<{ label: string; url: string }>;
  schoolId: string;
  schoolName: string;
  schoolShortName: string;
  schoolMotto: string;
  welcomeTitle: string;
  welcomeSubtitle: string;
  admissionContactEmail: string;
  admissionContactPhone: string;
  isInstitutionInitialized: boolean;
  portalAccessMode: string;
  allowSelfRegistration: boolean;
  requireEmailVerification: boolean;
  requireManualParentApproval: boolean;
  bootstrapState: {
    bootstrapRequired: boolean;
    hasActiveSuperAdmin: boolean;
    allowlistedCount: number;
    unactivatedAllowlistedCount: number;
  };
  portals: PublicPortalMeta[];
  matchedPortal: PublicPortalMeta | null;
}

interface BrandedLoginScreenProps {
  activeRoutePath?: string;
  onSelectRoutePath?: (path: string) => void;
  onOpenActivateToken?: (mode: 'activate' | 'bootstrap' | 'verify_email', token?: string) => void;
  onOpenResetToken?: (token?: string) => void;
  onLoginSuccess?: () => void;
  onExitPreview?: () => void;
  onOpenPublicSite?: () => void;
  isPreviewMode?: boolean;
}

export const BrandedLoginScreen: React.FC<BrandedLoginScreenProps> = ({
  activeRoutePath = '/login',
  onSelectRoutePath,
  onOpenActivateToken,
  onOpenResetToken,
  onLoginSuccess,
  onExitPreview,
  onOpenPublicSite,
  isPreviewMode = false,
}) => {
  const { currentSchool, completeConfig, allSchools, switchSchool } = useTenant();
  const { loginWithCredentials } = useAuth();
  const emailInputRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const [portalContext, setPortalContext] = useState<PortalContextResponse | null>(null);
  const [selectedPortalRoute, setSelectedPortalRoute] = useState<string>(activeRoutePath || '/login');

  const [showResetModal, setShowResetModal] = useState(false);
  const [showParentRegister, setShowParentRegister] = useState(false);
  const [showBootstrapModal, setShowBootstrapModal] = useState(false);
  const [bootstrapEmail, setBootstrapEmail] = useState('');
  const [bootstrapStatus, setBootstrapStatus] = useState<string | null>(null);
  const [bootstrapSubmitting, setBootstrapSubmitting] = useState(false);

  const [resetEmail, setResetEmail] = useState('');
  const [resetStatus, setResetStatus] = useState<string | null>(null);
  const [showAllPortalsModal, setShowAllPortalsModal] = useState(false);
  const [portalSearch, setPortalSearch] = useState('');

  useEffect(() => {
    setSelectedPortalRoute(activeRoutePath || '/login');
  }, [activeRoutePath]);

  useEffect(() => {
    let active = true;
    const cleanRoute = (selectedPortalRoute || '/login').replace(/\/+$/, '');
    apiClient
      .get(
        `/public/portal-context?schoolId=${encodeURIComponent(currentSchool.id)}&route=${encodeURIComponent(cleanRoute)}`
      )
      .then((res) => {
        if (active) setPortalContext(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentSchool.id, selectedPortalRoute]);

  const branding = completeConfig.branding || ({} as any);
  const profile = completeConfig.profile || (currentSchool as any);
  const loginCfg = branding.loginScreen || {
    showLogo: true,
    showSchoolName: true,
    showMotto: true,
    showSchoolSeal: true,
    backgroundType: 'image',
    backgroundImageUrl: '/assets/images/krr_hero_campus_1797348959985.jpg',
    backgroundOverlayOpacity: 0.65,
    welcomeMessage: 'Welcome to the Official Academic Portal',
    loginMessage:
      'Please sign in with your verified institutional credentials to access your authorized academic dashboard.',
    footerText: `© ${new Date().getFullYear()} ${profile.name}. All rights reserved.`,
    showContactInfo: true,
    supportEmail: profile.email || '',
    supportPhone: profile.phone || '',
    cardPosition: 'center',
    cardGlassmorphism: true,
  };

  const primaryColor = branding.primaryColor || '#1e3a8a';
  const secondaryColor = branding.secondaryColor || '#0284c7';
  const accentColor = branding.accentColor || '#f59e0b';
  const radius = branding.borderRadius || 'md';

  const fallbackPortals: PublicPortalMeta[] = [
    // Executive & Governance
    { code: 'super_admin', name: 'Super Admin', description: 'Platform and institutional master authority', departmentScope: 'all', targetPortal: 'portal_super_admin', routeSlug: '/super-admin', isEnabled: true, allowDirectLogin: true, sortOrder: 1 },
    { code: 'school_proprietor', name: 'School Proprietor', description: 'School owner and executive governance authority', departmentScope: 'all', targetPortal: 'portal_principal', routeSlug: '/proprietor', isEnabled: true, allowDirectLogin: true, sortOrder: 2 },
    { code: 'principal', name: 'Principal', description: 'Executive head of school operations and approvals', departmentScope: 'all', targetPortal: 'portal_principal', routeSlug: '/principal', isEnabled: true, allowDirectLogin: true, sortOrder: 3 },
    { code: 'head_teacher', name: 'Head Teacher', description: 'Executive head of Nursery & Primary operations', departmentScope: 'all', targetPortal: 'portal_principal', routeSlug: '/head-teacher', isEnabled: true, allowDirectLogin: true, sortOrder: 4 },
    { code: 'vice_principal', name: 'Vice Principal', description: 'Daily operations, timetables, and provisioning', departmentScope: 'academic', targetPortal: 'portal_vice_principal', routeSlug: '/vice-principal', isEnabled: true, allowDirectLogin: true, sortOrder: 5 },
    { code: 'vp_academic', name: 'VP Academics', description: 'Academic oversight, timetables, and mark reviews', departmentScope: 'academic', targetPortal: 'portal_vice_principal', routeSlug: '/vp-academics', isEnabled: true, allowDirectLogin: true, sortOrder: 6 },
    { code: 'school_admin', name: 'School Admin', description: 'General institutional administration and coordination', departmentScope: 'all', targetPortal: 'portal_admin', routeSlug: '/admin', isEnabled: true, allowDirectLogin: true, sortOrder: 7 },

    // Academics & Teaching
    { code: 'dean_of_studies', name: 'Dean of Studies', description: 'Academic planning and curriculum coordination', departmentScope: 'academic', targetPortal: 'portal_academic_coordinator', routeSlug: '/dean-of-studies', isEnabled: true, allowDirectLogin: true, sortOrder: 10 },
    { code: 'hod', name: 'Head of Department', description: 'Departmental curriculum and teacher supervision', departmentScope: 'academic', targetPortal: 'portal_hod', routeSlug: '/hod', isEnabled: true, allowDirectLogin: true, sortOrder: 11 },
    { code: 'exam_officer', name: 'Exam Officer', description: 'Exam schedules, broadsheets, and mark verification', departmentScope: 'academic', targetPortal: 'portal_exam_officer', routeSlug: '/exam-officer', isEnabled: true, allowDirectLogin: true, sortOrder: 12 },
    { code: 'academic_coordinator', name: 'Academic Coordinator', description: 'Timetable coordination and syllabus tracking', departmentScope: 'academic', targetPortal: 'portal_academic_coordinator', routeSlug: '/academic-coordinator', isEnabled: true, allowDirectLogin: true, sortOrder: 13 },
    { code: 'nursery_coordinator', name: 'Nursery Coordinator', description: 'Nursery curriculum and teaching supervision', departmentScope: 'academic', targetPortal: 'portal_academic_coordinator', routeSlug: '/nursery-coordinator', isEnabled: true, allowDirectLogin: true, sortOrder: 14 },
    { code: 'primary_coordinator', name: 'Primary Coordinator', description: 'Primary curriculum and syllabus tracking', departmentScope: 'academic', targetPortal: 'portal_academic_coordinator', routeSlug: '/primary-coordinator', isEnabled: true, allowDirectLogin: true, sortOrder: 15 },
    { code: 'teacher', name: 'Teacher / Faculty', description: 'Classroom instruction, roll call, and mark entry', departmentScope: 'academic', targetPortal: 'portal_teacher', routeSlug: '/teacher', isEnabled: true, allowDirectLogin: true, sortOrder: 16 },
    { code: 'nursery_teacher', name: 'Nursery Teacher', description: 'Nursery classroom instruction and attendance', departmentScope: 'academic', targetPortal: 'portal_teacher', routeSlug: '/nursery-teacher', isEnabled: true, allowDirectLogin: true, sortOrder: 17 },
    { code: 'primary_teacher', name: 'Primary Teacher', description: 'Primary classroom instruction and marks entry', departmentScope: 'academic', targetPortal: 'portal_teacher', routeSlug: '/primary-teacher', isEnabled: true, allowDirectLogin: true, sortOrder: 18 },
    { code: 'secondary_teacher', name: 'Secondary Teacher', description: 'Secondary & technical instruction and marks entry', departmentScope: 'academic', targetPortal: 'portal_teacher', routeSlug: '/secondary-teacher', isEnabled: true, allowDirectLogin: true, sortOrder: 19 },
    { code: 'class_teacher', name: 'Class Teacher', description: 'Homeroom leadership, roll call, and conduct remarks', departmentScope: 'academic', targetPortal: 'portal_teacher', routeSlug: '/class-teacher', isEnabled: true, allowDirectLogin: true, sortOrder: 20 },
    { code: 'subject_teacher', name: 'Subject Teacher', description: 'Subject teaching, assignments, and AI lesson prep', departmentScope: 'academic', targetPortal: 'portal_teacher', routeSlug: '/subject-teacher', isEnabled: true, allowDirectLogin: true, sortOrder: 21 },
    { code: 'nursery_assistant', name: 'Nursery Assistant', description: 'Early childhood classroom support and learner care', departmentScope: 'academic', targetPortal: 'portal_teacher', routeSlug: '/nursery-assistant', isEnabled: true, allowDirectLogin: true, sortOrder: 22 },

    // Finance & Registry
    { code: 'bursar', name: 'Bursar / Accountant', description: 'Tuition billing, receipts, cashbook, and reconciliation', departmentScope: 'finance', targetPortal: 'portal_bursar', routeSlug: '/bursar', isEnabled: true, allowDirectLogin: true, sortOrder: 30 },
    { code: 'cashier', name: 'Cashier', description: 'Tuition payments intake and daily cashbook reconciliation', departmentScope: 'finance', targetPortal: 'portal_bursar', routeSlug: '/cashier', isEnabled: true, allowDirectLogin: true, sortOrder: 31 },
    { code: 'fees_officer', name: 'Fees Officer', description: 'Fee schedules, arrears follow-up, and MoMo/OM checks', departmentScope: 'finance', targetPortal: 'portal_bursar', routeSlug: '/fees-officer', isEnabled: true, allowDirectLogin: true, sortOrder: 32 },
    { code: 'school_secretary', name: 'Secretary / Registrar', description: 'Admissions intake, registry, transcripts, and exports', departmentScope: 'registry', targetPortal: 'portal_secretary', routeSlug: '/secretary', isEnabled: true, allowDirectLogin: true, sortOrder: 33 },
    { code: 'admissions_officer', name: 'Admissions Officer', description: 'Prospective student applications and enrollment dossiers', departmentScope: 'registry', targetPortal: 'portal_secretary', routeSlug: '/admissions-officer', isEnabled: true, allowDirectLogin: true, sortOrder: 34 },
    { code: 'records_officer', name: 'Records Officer', description: 'Student academic files, certificates, and document registry', departmentScope: 'registry', targetPortal: 'portal_secretary', routeSlug: '/records-officer', isEnabled: true, allowDirectLogin: true, sortOrder: 35 },

    // Discipline, Welfare & Safety
    { code: 'discipline_master', name: 'Discipline Master', description: 'Disciplinary records, hearings, and suspension logs', departmentScope: 'welfare', targetPortal: 'portal_discipline', routeSlug: '/discipline-master', isEnabled: true, allowDirectLogin: true, sortOrder: 40 },
    { code: 'vp_discipline', name: 'VP Discipline', description: 'Student conduct oversight, hearings, and attendance', departmentScope: 'welfare', targetPortal: 'portal_discipline', routeSlug: '/vp-discipline', isEnabled: true, allowDirectLogin: true, sortOrder: 41 },
    { code: 'senior_discipline_master', name: 'Senior Discipline', description: 'Campus-wide conduct supervision and incident logs', departmentScope: 'welfare', targetPortal: 'portal_discipline', routeSlug: '/senior-discipline', isEnabled: true, allowDirectLogin: true, sortOrder: 42 },
    { code: 'dean_of_students', name: 'Dean of Students', description: 'Student life, welfare support, and parent liaison', departmentScope: 'welfare', targetPortal: 'portal_welfare', routeSlug: '/dean-of-students', isEnabled: true, allowDirectLogin: true, sortOrder: 43 },
    { code: 'student_welfare_officer', name: 'Welfare Officer', description: 'Student welfare cases and attendance follow-ups', departmentScope: 'welfare', targetPortal: 'portal_welfare', routeSlug: '/welfare', isEnabled: true, allowDirectLogin: true, sortOrder: 44 },
    { code: 'guidance_counselor', name: 'Guidance Counselor', description: 'Academic mentoring and career counseling', departmentScope: 'welfare', targetPortal: 'portal_counselor', routeSlug: '/counselor', isEnabled: true, allowDirectLogin: true, sortOrder: 45 },
    { code: 'chaplain', name: 'Chaplain / Pastoral', description: 'Pastoral mentoring and confidential counseling', departmentScope: 'welfare', targetPortal: 'portal_counselor', routeSlug: '/chaplain', isEnabled: true, allowDirectLogin: true, sortOrder: 46 },
    { code: 'school_nurse', name: 'School Nurse / Clinic', description: 'Infirmary visits, health alerts, and triage notes', departmentScope: 'health', targetPortal: 'portal_clinic', routeSlug: '/clinic', isEnabled: true, allowDirectLogin: true, sortOrder: 47 },
    { code: 'pta_coordinator', name: 'PTA Coordinator', description: 'Parent-teacher outreach and community meetings', departmentScope: 'welfare', targetPortal: 'portal_welfare', routeSlug: '/pta-coordinator', isEnabled: true, allowDirectLogin: true, sortOrder: 48 },
    { code: 'security_supervisor', name: 'Security Supervisor', description: 'Campus gates, visitor badges, and pickup checks', departmentScope: 'security', targetPortal: 'portal_security', routeSlug: '/security', isEnabled: true, allowDirectLogin: true, sortOrder: 49 },

    // Campus Operations & Technical
    { code: 'librarian', name: 'Librarian', description: 'Book catalogue, loans, and reading room stock', departmentScope: 'library', targetPortal: 'portal_librarian', routeSlug: '/librarian', isEnabled: true, allowDirectLogin: true, sortOrder: 50 },
    { code: 'storekeeper', name: 'Storekeeper', description: 'Stock register, consumables, and asset loans', departmentScope: 'operations', targetPortal: 'portal_storekeeper', routeSlug: '/storekeeper', isEnabled: true, allowDirectLogin: true, sortOrder: 51 },
    { code: 'maintenance_officer', name: 'Maintenance Officer', description: 'Campus repairs, furniture register, and requisitions', departmentScope: 'operations', targetPortal: 'portal_storekeeper', routeSlug: '/maintenance', isEnabled: true, allowDirectLogin: true, sortOrder: 52 },
    { code: 'lab_technician', name: 'Lab Technician', description: 'Science & technical workshop readiness and safety', departmentScope: 'operations', targetPortal: 'portal_lab_technician', routeSlug: '/lab-technician', isEnabled: true, allowDirectLogin: true, sortOrder: 53 },
    { code: 'workshop_instructor', name: 'Workshop Instructor', description: 'Trade practical sessions and tool readiness', departmentScope: 'operations', targetPortal: 'portal_lab_technician', routeSlug: '/workshop-instructor', isEnabled: true, allowDirectLogin: true, sortOrder: 54 },
    { code: 'boarding_master', name: 'Boarding Master', description: 'Hostel roll calls, exeat approvals, and welfare', departmentScope: 'welfare', targetPortal: 'portal_boarding_master', routeSlug: '/boarding', isEnabled: true, allowDirectLogin: true, sortOrder: 55 },
    { code: 'boarding_matron', name: 'Boarding Matron', description: 'Girls hostel roll calls, exeat passes, and care logs', departmentScope: 'welfare', targetPortal: 'portal_boarding_master', routeSlug: '/boarding-matron', isEnabled: true, allowDirectLogin: true, sortOrder: 56 },
    { code: 'sports_master', name: 'Sports Master', description: 'Inter-house athletics, fixtures, and sports gear', departmentScope: 'operations', targetPortal: 'portal_sports_master', routeSlug: '/sports', isEnabled: true, allowDirectLogin: true, sortOrder: 57 },
    { code: 'transport_officer', name: 'Transport Officer', description: 'School bus routes, riders, and inspections', departmentScope: 'operations', targetPortal: 'portal_transport_officer', routeSlug: '/transport', isEnabled: true, allowDirectLogin: true, sortOrder: 58 },
    { code: 'cafeteria_manager', name: 'Cafeteria Manager', description: 'Kitchen stock, weekly menus, and dining counts', departmentScope: 'operations', targetPortal: 'portal_cafeteria_manager', routeSlug: '/cafeteria', isEnabled: true, allowDirectLogin: true, sortOrder: 59 },
    { code: 'ict_admin', name: 'ICT Admin', description: 'Computer lab maintenance, backups, and IT support', departmentScope: 'operations', targetPortal: 'portal_ict_admin', routeSlug: '/ict-admin', isEnabled: true, allowDirectLogin: true, sortOrder: 60 },
    { code: 'staff', name: 'Support Staff', description: 'Non-teaching staff workspace, attendance, and leave', departmentScope: 'operations', targetPortal: 'portal_staff', routeSlug: '/staff', isEnabled: true, allowDirectLogin: true, sortOrder: 61 },

    // Learners, Families & Developer API
    { code: 'student', name: 'Student', description: 'Timetable PDF, past questions, AI tutor, and results', departmentScope: 'student', targetPortal: 'portal_student', routeSlug: '/student', isEnabled: true, allowDirectLogin: true, sortOrder: 70 },
    { code: 'guardian', name: 'Parent / Guardian', description: 'Multi-child grades, attendance, fees, and receipts', departmentScope: 'guardian', targetPortal: 'portal_parent', routeSlug: '/parent', isEnabled: true, allowDirectLogin: true, sortOrder: 71 },
    { code: 'developer', name: 'Developer API', description: 'API apps, scoped keys, webhooks, and OpenAPI docs', departmentScope: 'api', targetPortal: 'portal_developer', routeSlug: '/developers', isEnabled: true, allowDirectLogin: true, sortOrder: 72 },
  ];

  // Merge live server portals with complete canonical fallback so all 51+ shortcuts + custom posts work immediately
  const mergedPortalsByCode = new Map<string, PublicPortalMeta>();
  for (const p of fallbackPortals) mergedPortalsByCode.set(p.code, p);
  if (portalContext?.portals && portalContext.portals.length > 0) {
    for (const p of portalContext.portals) {
      mergedPortalsByCode.set(p.code, p);
    }
  }
  const allMergedPortals = Array.from(mergedPortalsByCode.values()).sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
  );

  // Deduplicate visual shortcut buttons by routeSlug while keeping primary entry names
  const seenSlugs = new Set<string>();
  const allShortcutCards: PublicPortalMeta[] = [];
  for (const p of allMergedPortals) {
    const slugKey = p.routeSlug.toLowerCase();
    if (seenSlugs.has(slugKey)) continue;
    seenSlugs.add(slugKey);
    allShortcutCards.push(p);
  }

  const featuredSlugs = [
    '/super-admin',
    '/proprietor',
    '/principal',
    '/head-teacher',
    '/vice-principal',
    '/bursar',
    '/secretary',
    '/teacher',
    '/discipline-master',
    '/security',
    '/student',
    '/parent',
  ];
  const portalCards = featuredSlugs
    .map((slug) => allShortcutCards.find((p) => p.routeSlug.toLowerCase() === slug))
    .filter((p): p is PublicPortalMeta => Boolean(p));

  const currentPortalMeta =
    allMergedPortals.find((p) => p.routeSlug.toLowerCase() === selectedPortalRoute.toLowerCase()) ||
    portalContext?.matchedPortal ||
    null;

  const getPortalGroupLabel = (p: PublicPortalMeta): string => {
    const slug = p.routeSlug.toLowerCase();
    if (['/super-admin', '/proprietor', '/principal', '/head-teacher', '/vice-principal', '/vp-academics', '/admin'].includes(slug)) {
      return 'Executive & Governance';
    }
    if (
      [
        '/dean-of-studies',
        '/hod',
        '/exam-officer',
        '/academic-coordinator',
        '/nursery-coordinator',
        '/primary-coordinator',
        '/teacher',
        '/nursery-teacher',
        '/primary-teacher',
        '/secondary-teacher',
        '/class-teacher',
        '/subject-teacher',
        '/nursery-assistant',
      ].includes(slug)
    ) {
      return 'Academics & Teaching';
    }
    if (['/bursar', '/cashier', '/fees-officer', '/secretary', '/admissions-officer', '/records-officer'].includes(slug)) {
      return 'Finance & Registry';
    }
    if (
      [
        '/discipline-master',
        '/vp-discipline',
        '/senior-discipline',
        '/dean-of-students',
        '/welfare',
        '/counselor',
        '/chaplain',
        '/clinic',
        '/pta-coordinator',
        '/security',
      ].includes(slug)
    ) {
      return 'Discipline, Welfare & Safety';
    }
    if (['/student', '/parent', '/developers'].includes(slug)) {
      return 'Learners, Families & API';
    }
    const isCanonicalOp = [
      '/librarian',
      '/storekeeper',
      '/maintenance',
      '/lab-technician',
      '/workshop-instructor',
      '/boarding',
      '/boarding-matron',
      '/sports',
      '/transport',
      '/cafeteria',
      '/ict-admin',
      '/staff',
    ].includes(slug);
    return isCanonicalOp ? 'Campus Operations & Technical' : 'Custom Duty Posts';
  };

  const portalGroupOrder = [
    'Executive & Governance',
    'Academics & Teaching',
    'Finance & Registry',
    'Discipline, Welfare & Safety',
    'Campus Operations & Technical',
    'Learners, Families & API',
    'Custom Duty Posts',
  ];

  const normalizedPortalQuery = portalSearch.trim().toLowerCase();
  const filteredShortcutGroups = portalGroupOrder
    .map((group) => ({
      group,
      items: allShortcutCards.filter((p) => {
        if (getPortalGroupLabel(p) !== group) return false;
        if (!normalizedPortalQuery) return true;
        return (
          p.name.toLowerCase().includes(normalizedPortalQuery) ||
          p.code.toLowerCase().includes(normalizedPortalQuery) ||
          p.routeSlug.toLowerCase().includes(normalizedPortalQuery) ||
          p.description.toLowerCase().includes(normalizedPortalQuery)
        );
      }),
    }))
    .filter((g) => g.items.length > 0);

  // Non-sensitive navigation hint ONLY — never fills passwords or demo emails
  const handleSelectPortalRoute = (portal: PublicPortalMeta) => {
    setSelectedPortalRoute(portal.routeSlug);
    setShowAllPortalsModal(false);
    setPortalSearch('');
    setErrorMsg(null);
    setErrorCode(null);
    if (onSelectRoutePath) {
      onSelectRoutePath(portal.routeSlug);
    } else if (typeof window !== 'undefined' && !isPreviewMode) {
      window.history.pushState({}, '', portal.routeSlug);
    }
    emailInputRef.current?.focus();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setErrorCode(null);

    if (isPreviewMode && onExitPreview) {
      onExitPreview();
      return;
    }

    if (currentPortalMeta && !currentPortalMeta.isEnabled && currentPortalMeta.code !== 'super_admin') {
      setErrorMsg(`${currentPortalMeta.name} portal is currently disabled by your Super Administrator.`);
      setErrorCode('PORTAL_DISABLED');
      return;
    }

    if (currentPortalMeta && !currentPortalMeta.allowDirectLogin && currentPortalMeta.code !== 'super_admin') {
      setErrorMsg(`Direct login via ${currentPortalMeta.routeSlug} is restricted. Please sign in through the central portal (/login).`);
      setErrorCode('DIRECT_LOGIN_DISABLED');
      return;
    }

    setIsSubmitting(true);
    try {
      await loginWithCredentials(email, password, currentSchool.id, selectedPortalRoute);
      if (onLoginSuccess) onLoginSuccess();
    } catch (err: any) {
      setErrorMsg(err.message || 'Authentication failed.');
      setErrorCode(err.code || null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetStatus(null);
    try {
      const res = await apiClient.post('/auth/password-reset/request', { email: resetEmail });
      setResetStatus(res.message);
    } catch (err: any) {
      setResetStatus(err.message || 'Unable to process reset request.');
    }
  };

  const handleBootstrapRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBootstrapStatus(null);
    setBootstrapSubmitting(true);
    try {
      const res = await apiClient.post('/auth/super-admin/bootstrap/request', {
        email: bootstrapEmail.trim(),
        schoolId: currentSchool.id,
      });
      setBootstrapStatus(res.message);
    } catch (err: any) {
      setBootstrapStatus(err.message || 'Unable to process Super Admin setup request.');
    } finally {
      setBootstrapSubmitting(false);
    }
  };

  const cardPositionClass =
    loginCfg.cardPosition === 'left'
      ? 'justify-start md:pl-16'
      : loginCfg.cardPosition === 'right'
      ? 'justify-end md:pr-16'
      : 'justify-center';

  const isInstitutionInitialized = portalContext?.isInstitutionInitialized !== false;
  const welcomeTitle = portalContext?.welcomeTitle || loginCfg.welcomeMessage || 'Welcome to the Official Academic Portal';
  const welcomeSubtitle =
    portalContext?.welcomeSubtitle ||
    loginCfg.loginMessage ||
    'Please sign in with your verified institutional credentials to access your authorized academic dashboard.';
  const supportEmail = portalContext?.admissionContactEmail || loginCfg.supportEmail || '';
  const supportPhone = portalContext?.admissionContactPhone || loginCfg.supportPhone || '';
  const websiteLinkUrl = portalContext?.websiteUrl || portalContext?.domain || profile.website || '';
  const loginFooterText =
    portalContext?.loginFooterText ||
    portalContext?.footerText ||
    loginCfg.footerText ||
    `© ${new Date().getFullYear()} ${portalContext?.brandName || profile.name}. All rights reserved.`;
  const customFooterLinks = Array.isArray(portalContext?.footerLinks) ? portalContext.footerLinks : [];
  const showBootstrapOption =
    Boolean(portalContext?.bootstrapState?.bootstrapRequired) ||
    Number(portalContext?.bootstrapState?.unactivatedAllowlistedCount || 0) > 0;

  return (
    <div
      id="branded-login-container"
      className="relative min-h-screen w-full flex flex-col justify-between overflow-x-hidden font-sans"
      style={{
        backgroundColor: branding.backgroundColor || '#0f172a',
        fontFamily: branding.fontBody || 'Plus Jakarta Sans, sans-serif',
      }}
    >
      {/* Dynamic Background Layer */}
      {loginCfg.backgroundType === 'video' && loginCfg.backgroundVideoUrl ? (
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
          <video
            autoPlay
            loop
            muted
            playsInline
            className="w-full h-full object-cover scale-105"
            src={loginCfg.backgroundVideoUrl}
          />
          <div
            className="absolute inset-0 backdrop-blur-[2px]"
            style={{
              backgroundColor: '#000000',
              opacity: loginCfg.backgroundOverlayOpacity ?? 0.65,
            }}
          />
        </div>
      ) : loginCfg.backgroundType === 'image' && loginCfg.backgroundImageUrl ? (
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
          <img
            src={loginCfg.backgroundImageUrl}
            alt={profile.name}
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(135deg, ${primaryColor}dd 0%, #090d16f0 100%)`,
              opacity: loginCfg.backgroundOverlayOpacity ?? 0.7,
            }}
          />
        </div>
      ) : loginCfg.backgroundType === 'gradient' ? (
        <div
          className="absolute inset-0 z-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at 20% 20%, ${primaryColor} 0%, #0f172a 60%, ${secondaryColor}33 100%)`,
          }}
        />
      ) : (
        <div
          className="absolute inset-0 z-0 pointer-events-none"
          style={{ backgroundColor: branding.backgroundColor || '#0f172a' }}
        />
      )}

      {/* Top Utility Bar */}
      <header className="relative z-10 w-full px-6 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {loginCfg.showLogo && (branding.logoUrl || profile.logoUrl) && (
            <img
              src={branding.logoUrl || profile.logoUrl}
              alt={profile.name}
              className="h-10 w-10 object-cover rounded-md shadow-md border border-white/20"
              referrerPolicy="no-referrer"
            />
          )}
          <div>
            <div className="text-white font-bold text-base tracking-tight flex items-center gap-2">
              <span>{profile.shortName || profile.name}</span>
              <span className="text-xs text-white/70 font-normal">· {profile.tenantCode || 'PORTAL'}</span>
            </div>
            {loginCfg.showMotto && profile.motto && (
              <p className="text-xs text-white/70 italic hidden sm:block">"{profile.motto}"</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden sm:flex items-center gap-2 bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/15 text-xs text-white">
            <span className="text-white/60">Campus / School:</span>
            <select
              value={currentSchool.id}
              onChange={(e) => switchSchool(e.target.value)}
              className="bg-transparent text-white font-medium focus:outline-none cursor-pointer"
            >
              {allSchools.map((s) => (
                <option key={s.id} value={s.id} className="bg-slate-900 text-white">
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <PWAInstallButton
            label="Install App"
            appName={portalContext?.brandName || profile.shortName || profile.name}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/15 hover:bg-white/25 text-white text-xs font-semibold rounded-lg backdrop-blur-md border border-white/20 transition-all shadow-sm whitespace-nowrap cursor-pointer"
          />

          {onOpenPublicSite && !isPreviewMode && (
            <button
              type="button"
              onClick={onOpenPublicSite}
              className="px-3.5 py-1.5 bg-white/15 hover:bg-white/25 text-white text-xs font-semibold rounded-lg backdrop-blur-md border border-white/20 transition-all shadow-sm flex items-center gap-1.5"
            >
              <Globe className="w-3.5 h-3.5" />
              KRR Global Site
            </button>
          )}

          {onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="px-3.5 py-1.5 bg-white/20 hover:bg-white/30 text-white text-xs font-semibold rounded-lg backdrop-blur-md border border-white/20 transition-all shadow-sm flex items-center gap-1.5"
            >
              <Layout className="w-3.5 h-3.5" />
              {isPreviewMode ? 'Close Preview' : 'Back to Dashboard'}
            </button>
          )}
        </div>
      </header>

      {/* Main Login Card Container */}
      <main className={`relative z-10 flex-1 flex items-center ${cardPositionClass} px-4 py-6`}>
        <div
          className={`w-full max-w-lg ${
            loginCfg.cardGlassmorphism
              ? 'bg-slate-900/90 backdrop-blur-xl border border-white/15 shadow-2xl'
              : 'bg-slate-900 border border-slate-800 shadow-2xl'
          } rounded-2xl p-7 text-white relative overflow-hidden`}
          style={{
            borderRadius: radius === 'none' ? '0px' : radius === 'sm' ? '8px' : radius === 'lg' ? '20px' : '14px',
          }}
        >
          <div
            className="absolute top-0 left-0 right-0 h-1.5"
            style={{
              background: `linear-gradient(90deg, ${primaryColor} 0%, ${accentColor} 50%, ${secondaryColor} 100%)`,
            }}
          />

          <div className="text-center mb-5">
            {loginCfg.showSchoolSeal && (branding.schoolSealUrl || profile.schoolSealUrl) ? (
              <div className="inline-block relative mb-2.5">
                <img
                  src={branding.schoolSealUrl || profile.schoolSealUrl}
                  alt="School Seal"
                  className="w-14 h-14 object-cover mx-auto rounded-xl border-2 border-amber-400/60 shadow-lg p-0.5 bg-slate-950"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute -bottom-1 -right-1 bg-amber-500 text-slate-950 p-1 rounded-md shadow">
                  <ShieldCheck className="w-3 h-3" />
                </div>
              </div>
            ) : (
              <div
                className="w-12 h-12 mx-auto rounded-xl flex items-center justify-center mb-2.5 shadow-lg"
                style={{ backgroundColor: primaryColor }}
              >
                <School className="w-6 h-6 text-white" />
              </div>
            )}

            <h1
              className="text-xl font-bold text-white tracking-tight"
              style={{ fontFamily: branding.fontHeadings || branding.fontFamily }}
            >
              {welcomeTitle}
            </h1>
            <p className="text-xs text-slate-300 mt-1 max-w-md mx-auto leading-relaxed">
              {welcomeSubtitle}
            </p>
          </div>

          {!isInstitutionInitialized && (
            <div className="mb-4 p-3 rounded-lg bg-amber-500/15 border border-amber-400/40 text-xs text-amber-100 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Institutional Setup Pending</div>
                <p className="text-[11px] text-amber-200/90">
                  Institutional portals are locked until a verified Platform Super Administrator initializes the institution.
                </p>
              </div>
            </div>
          )}

          {currentPortalMeta && (
            <div className="mb-4 px-3 py-2 rounded-lg bg-white/10 border border-white/15 flex items-center justify-between text-xs">
              <div>
                <span className="text-slate-300">Target Portal: </span>
                <span className="font-semibold text-white">{currentPortalMeta.name}</span>
                <span className="font-mono text-[11px] text-blue-300 ml-1.5">({currentPortalMeta.routeSlug})</span>
              </div>
              {!currentPortalMeta.isEnabled ? (
                <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[10px] font-semibold">
                  Disabled
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-semibold">
                  Active Route
                </span>
              )}
            </div>
          )}

          {/* Non-Sensitive Institutional Duty-Post Portal Directory */}
          <div className="mb-4">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Portal Login Shortcuts
              </span>
              <button
                type="button"
                onClick={() => setShowAllPortalsModal(true)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-amber-200 transition-colors cursor-pointer"
              >
                <LayoutGrid className="w-3 h-3" />
                All {allShortcutCards.length} Portals
              </button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
              {portalCards.map((p) => {
                const isSelected = currentPortalMeta?.routeSlug.toLowerCase() === p.routeSlug.toLowerCase();
                return (
                  <button
                    key={p.routeSlug}
                    type="button"
                    onClick={() => handleSelectPortalRoute(p)}
                    className={`px-2 py-1.5 text-left rounded-lg text-xs transition-all border cursor-pointer ${
                      isSelected
                        ? 'bg-white/20 text-white border-white/45 font-semibold'
                        : !p.isEnabled
                        ? 'bg-white/5 text-slate-500 border-white/5 hover:bg-white/10'
                        : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <div className="truncate text-[11px] leading-tight">{p.name}</div>
                    <div className="text-[9px] text-slate-400 truncate font-mono">{p.routeSlug}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-rose-500/20 border border-rose-400/40 text-xs text-rose-100 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-300 mt-0.5" />
              <div className="space-y-1">
                <div>{errorMsg}</div>
                {errorCode === 'EMAIL_NOT_VERIFIED' && onOpenActivateToken && (
                  <button
                    type="button"
                    onClick={() => onOpenActivateToken('verify_email')}
                    className="underline text-amber-200 hover:text-white font-semibold"
                  >
                    Verify Email Token Now
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5" autoComplete="on">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Institutional Email or Username
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  ref={emailInputRef}
                  id="login-email-input"
                  name="username"
                  type="text"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="Enter your institutional email or username"
                  className="w-full pl-9 pr-4 py-2.5 bg-slate-950/75 border border-white/15 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-300">Password</label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(email);
                      setResetStatus(null);
                      setShowResetModal(true);
                    }}
                    className="text-xs text-amber-300 hover:text-amber-200 transition-colors"
                  >
                    Forgot password?
                  </button>
                </div>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  id="login-password-input"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="Enter your password"
                  className="w-full pl-9 pr-10 py-2.5 bg-slate-950/75 border border-white/15 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-300 pt-0.5">
              <span className="text-[11px] text-slate-400">Role-Based Portal Governance Active</span>
              <span className="flex items-center gap-1 text-[11px] text-emerald-400">
                <CheckCircle2 className="w-3 h-3" /> Encrypted Session
              </span>
            </div>

            <button
              id="login-submit-btn"
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 rounded-lg font-semibold text-sm text-white shadow-lg transition-all flex items-center justify-center gap-2 hover:opacity-95 cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: primaryColor }}
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Verifying Credentials...
                </>
              ) : (
                <>
                  Sign In to Authorized Portal
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {!isPreviewMode && portalContext?.allowSelfRegistration !== false && (
              <button
                type="button"
                onClick={() => setShowParentRegister(true)}
                className="w-full py-2 px-4 rounded-lg text-xs font-semibold text-amber-200 bg-white/5 hover:bg-white/15 border border-white/15 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Parent / Guardian Self-Registration
              </button>
            )}

            {!isPreviewMode && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-300">
                {onOpenActivateToken && (
                  <button
                    type="button"
                    onClick={() => onOpenActivateToken('activate')}
                    className="hover:text-white underline"
                  >
                    Activate Account with Token
                  </button>
                )}
                {onOpenResetToken && (
                  <button
                    type="button"
                    onClick={() => onOpenResetToken()}
                    className="hover:text-white underline"
                  >
                    Have a Reset Token?
                  </button>
                )}
                {showBootstrapOption && (
                  <button
                    type="button"
                    onClick={() => {
                      setBootstrapEmail(email);
                      setBootstrapStatus(null);
                      setShowBootstrapModal(true);
                    }}
                    className="text-amber-300 hover:text-amber-200 underline font-medium"
                  >
                    Super Admin Initial Setup
                  </button>
                )}
              </div>
            )}
          </form>

          {loginCfg.showContactInfo && (
            <div className="mt-5 pt-4 border-t border-white/10 text-center text-xs text-slate-400">
              <div className="flex flex-wrap items-center justify-center gap-4 text-slate-300 font-medium">
                {supportEmail && (
                  <a href={`mailto:${supportEmail}`} className="hover:text-white flex items-center gap-1">
                    <Mail className="w-3 h-3" />
                    {supportEmail}
                  </a>
                )}
                {supportPhone && (
                  <a href={`tel:${supportPhone}`} className="hover:text-white flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    {supportPhone}
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full px-6 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-white/75 bg-black/35 backdrop-blur-md border-t border-white/10">
        <p>{loginFooterText}</p>
        <div className="flex flex-wrap items-center gap-4 text-white/80">
          {customFooterLinks.map((lnk) => (
            <a
              key={`${lnk.label}-${lnk.url}`}
              href={lnk.url}
              target={lnk.url.startsWith('/') ? undefined : '_blank'}
              rel={lnk.url.startsWith('/') ? undefined : 'noreferrer'}
              className="hover:text-white"
            >
              {lnk.label}
            </a>
          ))}
          {websiteLinkUrl && (
            <a href={websiteLinkUrl} target="_blank" rel="noreferrer" className="hover:text-white flex items-center gap-1">
              <Globe className="w-3.5 h-3.5" />
              Website
            </a>
          )}
        </div>
      </footer>

      {/* Password Reset Request Modal */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <KeyRound className="w-4 h-4 text-blue-600" />
                <span>Request Password Reset</span>
              </div>
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="text-xs text-slate-500 hover:text-slate-800 font-semibold"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Enter your institutional email. If an eligible account exists, a single-use password recovery link will be dispatched via SMTP.
            </p>
            {resetStatus && (
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 space-y-2">
                <p>{resetStatus}</p>
                {onOpenResetToken && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowResetModal(false);
                      onOpenResetToken();
                    }}
                    className="font-semibold underline text-blue-700"
                  >
                    Enter reset token manually
                  </button>
                )}
              </div>
            )}
            <form onSubmit={handlePasswordResetRequest} className="space-y-3">
              <input
                type="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="institutional.user@school.edu"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                className="w-full py-2 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
              >
                Send Password Recovery Link
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Controlled Super Admin Bootstrap / Claim Modal */}
      {showBootstrapModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <ShieldCheck className="w-4 h-4 text-blue-700" />
                <span>Super Admin Controlled Setup</span>
              </div>
              <button
                type="button"
                onClick={() => setShowBootstrapModal(false)}
                className="text-xs text-slate-500 hover:text-slate-800 font-semibold"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Enter your pre-approved Super Admin email address. A single-use credential setup link will be sent directly to that verified mailbox if authorized.
            </p>
            {bootstrapStatus && (
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 space-y-2">
                <p>{bootstrapStatus}</p>
                {onOpenActivateToken && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowBootstrapModal(false);
                      onOpenActivateToken('bootstrap');
                    }}
                    className="font-semibold underline text-blue-700"
                  >
                    Enter setup token
                  </button>
                )}
              </div>
            )}
            <form onSubmit={handleBootstrapRequest} className="space-y-3">
              <input
                type="email"
                required
                value={bootstrapEmail}
                onChange={(e) => setBootstrapEmail(e.target.value)}
                placeholder="Authorized Super Admin email"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={bootstrapSubmitting}
                className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg disabled:opacity-60 flex items-center justify-center gap-2"
              >
                <MailCheck className="w-3.5 h-3.5" />
                {bootstrapSubmitting ? 'Verifying Allowlist...' : 'Dispatch Setup Verification Link'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* All Duty-Post Login Shortcuts Modal */}
      {showAllPortalsModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAllPortalsModal(false)}
        >
          <div
            className="bg-slate-900 text-white rounded-2xl border border-white/15 shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-amber-400" />
                  All Portal Login Shortcuts ({allShortcutCards.length})
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Click any duty-post shortcut below to open its direct login route.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllPortalsModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close portal shortcuts"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-white/10 bg-slate-950/60">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={portalSearch}
                  onChange={(e) => setPortalSearch(e.target.value)}
                  placeholder="Search staff title, duty post, or shortcut (e.g. /vp-academics, nursery, cashier, bursar)..."
                  className="w-full pl-9 pr-9 py-2 bg-slate-900 border border-white/15 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {portalSearch && (
                  <button
                    type="button"
                    onClick={() => setPortalSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {filteredShortcutGroups.length === 0 ? (
                <div className="text-center py-10 text-sm text-slate-400">
                  No portal shortcut matches &ldquo;{portalSearch}&rdquo;.
                </div>
              ) : (
                filteredShortcutGroups.map(({ group, items }) => (
                  <section key={group} className="space-y-2.5">
                    <div className="flex items-center justify-between border-b border-white/10 pb-1">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                        {group}
                      </h3>
                      <span className="text-[11px] text-slate-400">{items.length}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {items.map((p) => {
                        const isSelected = currentPortalMeta?.routeSlug.toLowerCase() === p.routeSlug.toLowerCase();
                        return (
                          <button
                            key={`${p.code}-${p.routeSlug}`}
                            type="button"
                            onClick={() => handleSelectPortalRoute(p)}
                            className={`text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-blue-500/20 border-blue-400/60 text-white'
                                : !p.isEnabled
                                ? 'bg-white/5 border-white/5 text-slate-500 hover:bg-white/10'
                                : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10 hover:border-white/25'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-xs truncate">{p.name}</span>
                              <span className="font-mono text-[10px] text-blue-300 bg-blue-500/10 border border-blue-400/20 px-1.5 py-0.5 rounded shrink-0">
                                {p.routeSlug}
                              </span>
                            </div>
                            {p.description && (
                              <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">
                                {p.description}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ParentRegistrationModal
        isOpen={showParentRegister}
        onClose={() => setShowParentRegister(false)}
        initialSchoolId={currentSchool.id}
        onOpenVerifyEmail={(tok) => onOpenActivateToken?.('verify_email', tok)}
      />
    </div>
  );
};
