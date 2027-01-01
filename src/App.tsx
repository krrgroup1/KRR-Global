import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { TenantProvider, useTenant } from './context/TenantContext.tsx';
import { EngineProvider } from './context/EngineContext.tsx';
import { apiClient, bootstrapConfiguredSiteDomain } from './services/api/apiClient.ts';
import { Header } from './components/layout/Header.tsx';
import { Navigation } from './components/layout/Navigation.tsx';
import { ConstitutionDashboard } from './components/dashboard/ConstitutionDashboard.tsx';
import { ConfigurationCenterStudio } from './components/engines/ConfigurationCenterStudio.tsx';
import { BrandingStudio } from './components/engines/BrandingStudio.tsx';
import { AcademicRulesStudio } from './components/engines/AcademicRulesStudio.tsx';
import { AcademicStructureStudio } from './components/engines/AcademicStructureStudio.tsx';
import { ModuleStudio } from './components/engines/ModuleStudio.tsx';
import { WorkflowStudio } from './components/engines/WorkflowStudio.tsx';
import { TemplateStudio } from './components/engines/TemplateStudio.tsx';
import { IntegrationStudio } from './components/engines/IntegrationStudio.tsx';
import { AuditLogStudio } from './components/engines/AuditLogStudio.tsx';
import { FirebaseFoundationStudio } from './components/engines/FirebaseFoundationStudio.tsx';
import { StudentRecords } from './components/modules/StudentRecords.tsx';
import { AcademicResults } from './components/modules/AcademicResults.tsx';
import { FinanceRecords } from './components/modules/FinanceRecords.tsx';
import { BrandedLoginScreen, type PublicPortalMeta } from './components/auth/BrandedLoginScreen.tsx';
import { ActivateAccountPage } from './components/auth/ActivateAccountPage.tsx';
import { ResetPasswordPage } from './components/auth/ResetPasswordPage.tsx';
import { ForcePasswordChangeModal } from './components/auth/ForcePasswordChangeModal.tsx';
import { SubscriptionGateScreen } from './components/auth/SubscriptionGateScreen.tsx';
import { DeveloperMarketplacePortal } from './components/marketplace/DeveloperMarketplacePortal.tsx';
import { KrrPublicSite } from './components/public/KrrPublicSite.tsx';
import { SuperAdminDashboard } from './components/superadmin/SuperAdminDashboard.tsx';
import { InfrastructureControlCenter } from './components/superadmin/InfrastructureControlCenter.tsx';
import { UserProvisioningCenter } from './components/superadmin/UserProvisioningCenter.tsx';
import { RbacManagerView } from './components/superadmin/RbacManagerView.tsx';
import { ParentServicesManager } from './components/superadmin/ParentServicesManager.tsx';
import { ReportCardStudio } from './components/superadmin/ReportCardStudio.tsx';
import { CameroonAcademicCenter } from './components/superadmin/CameroonAcademicCenter.tsx';
import { FeeReceiptCenter } from './components/superadmin/FeeReceiptCenter.tsx';
import { WhatsAppAdminCenter } from './components/superadmin/WhatsAppAdminCenter.tsx';
import { SchoolWhatsAppPortal } from './components/modules/SchoolWhatsAppPortal.tsx';
import { EducationLevelsAdminCenter } from './components/superadmin/EducationLevelsAdminCenter.tsx';
import { EducationLevelsWorkspace } from './components/modules/EducationLevelsWorkspace.tsx';
import { TeacherManagementCenter } from './components/superadmin/TeacherManagementCenter.tsx';
import { VirtualClassroomHub } from './components/virtual-classroom/VirtualClassroomHub.tsx';
import { VirtualClassroomAdminPanel } from './components/superadmin/VirtualClassroomAdminPanel.tsx';
import { PrincipalPortal, VicePrincipalPortal, AdministrationPortal } from './components/portals/ExecutivePortals.tsx';
import { BursarPortal, SecretaryPortal, DisciplinePortal, SecurityPortal } from './components/portals/OperationalPortals.tsx';
import { StaffTeacherPortal, StudentParentPortal } from './components/portals/AcademicCommunityPortals.tsx';
import {
  HodPortal,
  ExamOfficerPortal,
  AcademicCoordinatorPortal,
  StudentSupportDutyPortal,
  LibrarianPortal,
  StorekeeperPortal,
  CampusOperationsDutyPortal,
  CustomDutyPortal,
} from './components/portals/SpecialistDutyPortals.tsx';
import { OperationsModulesSuite } from './components/modules/OperationsModulesSuite.tsx';
import { GenericModuleView } from './components/modules/GenericModuleView.tsx';
import { OfflineIndicator } from './components/common/OfflineIndicator.tsx';
import { ShieldAlert, Compass, ArrowLeft, Home } from 'lucide-react';
import { getFriendlyTabLabel } from './utils/accessibilityPrefs.ts';

const STATIC_PORTAL_ROUTE_MAP: Record<string, { portalId: string; label: string }> = {
  '/super-admin': { portalId: 'portal_super_admin', label: 'Super Admin Governance Portal' },
  '/principal': { portalId: 'portal_principal', label: 'Principal Executive Portal' },
  '/vice-principal': { portalId: 'portal_vice_principal', label: 'Vice Principal Portal' },
  '/bursar': { portalId: 'portal_bursar', label: 'Bursar & Finance Portal' },
  '/secretary': { portalId: 'portal_secretary', label: 'School Secretary Portal' },
  '/discipline-master': { portalId: 'portal_discipline', label: 'Discipline Master Portal' },
  '/security': { portalId: 'portal_security', label: 'Security Lead Portal' },
  '/teacher': { portalId: 'portal_teacher', label: 'Teacher Faculty Portal' },
  '/hod': { portalId: 'portal_hod', label: 'Head of Department Portal' },
  '/exam-officer': { portalId: 'portal_exam_officer', label: 'Exam Officer Portal' },
  '/academic-coordinator': { portalId: 'portal_academic_coordinator', label: 'Academic Coordinator Portal' },
  '/admin': { portalId: 'portal_admin', label: 'School Administration Portal' },
  '/staff': { portalId: 'portal_staff', label: 'General Staff Portal' },
  '/student': { portalId: 'portal_student', label: 'Student Portal' },
  '/parent': { portalId: 'portal_parent', label: 'Parent / Guardian Portal' },
  '/welfare': { portalId: 'portal_welfare', label: 'Student Welfare Portal' },
  '/librarian': { portalId: 'portal_librarian', label: 'Librarian Portal' },
  '/clinic': { portalId: 'portal_clinic', label: 'School Clinic & Nurse Portal' },
  '/counselor': { portalId: 'portal_counselor', label: 'Guidance & Counseling Portal' },
  '/storekeeper': { portalId: 'portal_storekeeper', label: 'Storekeeper & Inventory Portal' },
  '/lab-technician': { portalId: 'portal_lab_technician', label: 'Lab Technician Portal' },
  '/boarding': { portalId: 'portal_boarding_master', label: 'Boarding & Hostel Master Portal' },
  '/sports': { portalId: 'portal_sports_master', label: 'Sports Coordinator Portal' },
  '/transport': { portalId: 'portal_transport_officer', label: 'Transport & Fleet Portal' },
  '/cafeteria': { portalId: 'portal_cafeteria_manager', label: 'Cafeteria Manager Portal' },
  '/ict-admin': { portalId: 'portal_ict_admin', label: 'Campus ICT & Systems Portal' },
  '/developer': { portalId: 'portal_developer', label: 'Developer Marketplace Portal' },
  '/developers': { portalId: 'portal_developer', label: 'Developer Marketplace Portal' },
  '/marketplace': { portalId: 'portal_developer', label: 'Developer Marketplace Portal' },
  '/proprietor': { portalId: 'portal_principal', label: 'School Proprietor Portal' },
  '/head-teacher': { portalId: 'portal_principal', label: 'Head Teacher Portal' },
  '/nursery-coordinator': { portalId: 'portal_academic_coordinator', label: 'Nursery Coordinator Portal' },
  '/primary-coordinator': { portalId: 'portal_academic_coordinator', label: 'Primary Coordinator Portal' },
  '/nursery-teacher': { portalId: 'portal_teacher', label: 'Nursery Teacher Portal' },
  '/primary-teacher': { portalId: 'portal_teacher', label: 'Primary Teacher Portal' },
  '/secondary-teacher': { portalId: 'portal_teacher', label: 'Secondary Teacher Portal' },
  '/class-teacher': { portalId: 'portal_teacher', label: 'Class Teacher Portal' },
  '/subject-teacher': { portalId: 'portal_teacher', label: 'Subject Teacher Portal' },
  '/vp-academics': { portalId: 'portal_vice_principal', label: 'VP Academics Portal' },
  '/vp-discipline': { portalId: 'portal_discipline', label: 'VP Discipline Portal' },
  '/senior-discipline': { portalId: 'portal_discipline', label: 'Senior Discipline Master Portal' },
  '/dean-of-studies': { portalId: 'portal_academic_coordinator', label: 'Dean of Studies Portal' },
  '/dean-of-students': { portalId: 'portal_welfare', label: 'Dean of Students Portal' },
  '/cashier': { portalId: 'portal_bursar', label: 'Cashier & Accounts Clerk Portal' },
  '/fees-officer': { portalId: 'portal_bursar', label: 'Fees & Billing Officer Portal' },
  '/admissions-officer': { portalId: 'portal_secretary', label: 'Admissions Officer Portal' },
  '/records-officer': { portalId: 'portal_secretary', label: 'Records & Archives Officer Portal' },
  '/workshop-instructor': { portalId: 'portal_lab_technician', label: 'Technical Workshop Instructor Portal' },
  '/boarding-matron': { portalId: 'portal_boarding_master', label: 'Boarding Matron Portal' },
  '/nursery-assistant': { portalId: 'portal_teacher', label: 'Nursery Teaching Assistant Portal' },
  '/pta-coordinator': { portalId: 'portal_welfare', label: 'PTA & Community Liaison Portal' },
  '/chaplain': { portalId: 'portal_counselor', label: 'Chaplain & Pastoral Portal' },
  '/maintenance': { portalId: 'portal_storekeeper', label: 'Maintenance & Facilities Portal' },
};

const PORTAL_TO_DEFAULT_SLUG: Record<string, string> = {
  portal_super_admin: '/super-admin',
  super_admin_home: '/super-admin',
  portal_principal: '/principal',
  portal_vice_principal: '/vice-principal',
  portal_bursar: '/bursar',
  portal_secretary: '/secretary',
  portal_discipline: '/discipline-master',
  portal_security: '/security',
  portal_hod: '/hod',
  portal_exam_officer: '/exam-officer',
  portal_academic_coordinator: '/academic-coordinator',
  portal_welfare: '/welfare',
  portal_librarian: '/librarian',
  portal_clinic: '/clinic',
  portal_counselor: '/counselor',
  portal_storekeeper: '/storekeeper',
  portal_lab_technician: '/lab-technician',
  portal_boarding_master: '/boarding',
  portal_sports_master: '/sports',
  portal_transport_officer: '/transport',
  portal_cafeteria_manager: '/cafeteria',
  portal_ict_admin: '/ict-admin',
  portal_teacher: '/teacher',
  portal_admin: '/admin',
  portal_staff: '/staff',
  portal_student: '/student',
  portal_parent: '/parent',
  portal_fallback: '/welfare',
  portal_developer: '/developers',
};

const PUBLIC_SITE_PATHS = new Set([
  '/',
  '/features',
  '/pricing',
  '/resources',
  '/verify',
  '/about',
  '/contact',
  '/privacy-policy',
  '/terms-of-service',
  '/cookie-policy',
  '/disclaimer',
  '/editorial-policy',
]);

function normalizePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed || '/';
}

function isPublicSitePath(path: string): boolean {
  return PUBLIC_SITE_PATHS.has(path) || path.startsWith('/resources/');
}

function MainApp() {
  const [activeTab, setActiveTab] = useState<string>('portal_super_admin');
  const [currentPath, setCurrentPath] = useState<string>(() =>
    typeof window !== 'undefined' ? normalizePath(window.location.pathname) : '/'
  );
  const [dynamicPortals, setDynamicPortals] = useState<PublicPortalMeta[]>([]);

  const [authUtilityState, setAuthUtilityState] = useState<{
    kind: 'activate' | 'reset';
    token: string;
    mode: 'activate' | 'bootstrap' | 'verify_email';
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = normalizePath(window.location.pathname);
    const params = new URLSearchParams(window.location.search);
    if (p === '/reset-password') {
      return { kind: 'reset', token: params.get('token') || '', mode: 'activate' };
    }
    if (p === '/activate') {
      if (params.get('verifyEmail')) {
        return { kind: 'activate', token: params.get('verifyEmail') || '', mode: 'verify_email' };
      }
      const modeParam = params.get('mode') === 'bootstrap' ? 'bootstrap' : 'activate';
      return { kind: 'activate', token: params.get('token') || '', mode: modeParam };
    }
    if (params.get('activate')) {
      return { kind: 'activate', token: params.get('activate') || '', mode: 'activate' };
    }
    if (params.get('verifyEmail')) {
      return { kind: 'activate', token: params.get('verifyEmail') || '', mode: 'verify_email' };
    }
    return null;
  });

  const [warningDismissed, setWarningDismissed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const {
    isAuthenticated,
    currentUser,
    portalResolution,
    mustChangePassword,
    setActivePortal,
    subscriptionState,
    hasPerm,
  } = useAuth();
  const { currentSchool } = useTenant();
  const prevAuthRef = useRef<boolean>(isAuthenticated);

  const navigatePath = (nextPath: string) => {
    const clean = normalizePath(nextPath);
    setCurrentPath(clean);
    if (typeof window !== 'undefined' && normalizePath(window.location.pathname) !== clean) {
      window.history.pushState({}, '', clean);
    }
  };

  // Sync browser Back / Forward navigation
  useEffect(() => {
    const onPopState = () => {
      const p = normalizePath(window.location.pathname);
      const params = new URLSearchParams(window.location.search);
      setCurrentPath(p);
      if (p === '/reset-password') {
        setAuthUtilityState({ kind: 'reset', token: params.get('token') || '', mode: 'activate' });
      } else if (p === '/activate') {
        const modeParam = params.get('verifyEmail')
          ? 'verify_email'
          : params.get('mode') === 'bootstrap'
          ? 'bootstrap'
          : 'activate';
        setAuthUtilityState({
          kind: 'activate',
          token: params.get('verifyEmail') || params.get('token') || '',
          mode: modeParam,
        });
      } else {
        setAuthUtilityState(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Load dynamic configured portal route slugs for the active authenticated school (or selected tenant)
  const activePortalSchoolId =
    isAuthenticated && currentUser?.schoolId && currentUser.schoolId !== 'platform'
      ? currentUser.schoolId
      : currentSchool.id;

  useEffect(() => {
    let active = true;
    apiClient
      .get(`/public/portal-context?schoolId=${encodeURIComponent(activePortalSchoolId)}`)
      .then((res) => {
        if (active && Array.isArray(res?.portals)) {
          setDynamicPortals(res.portals);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activePortalSchoolId]);

  // Combined route lookup for static + Super Admin custom duty-post portals
  const portalRouteIndex = useMemo(() => {
    const map = new Map<string, { portalId: string; label: string; isEnabled: boolean }>();
    Object.entries(STATIC_PORTAL_ROUTE_MAP).forEach(([slug, meta]) => {
      map.set(slug.toLowerCase(), { ...meta, isEnabled: true });
    });
    dynamicPortals.forEach((dp) => {
      const slug = (dp.routeSlug || `/${dp.code.replace(/_/g, '-')}`).toLowerCase();
      map.set(slug, {
        portalId: dp.targetPortal || 'portal_fallback',
        label: dp.name,
        isEnabled: dp.isEnabled,
      });
    });
    return map;
  }, [dynamicPortals]);

  // Automatic Duty-Post Portal Redirection upon login, after temp password change, and logout reset to /login
  useEffect(() => {
    const wasAuth = prevAuthRef.current;
    prevAuthRef.current = isAuthenticated;

    if (isAuthenticated && portalResolution?.assignedPortal) {
      const assigned = portalResolution.assignedPortal;
      setActiveTab(assigned);
      setActivePortal(assigned);
      setAuthUtilityState(null);

      // Update browser path immediately to match assigned duty post unless already on a matching portal route
      const currentEntry = portalRouteIndex.get(currentPath.toLowerCase());
      const alreadyMatchesAssigned = currentEntry?.portalId === assigned;
      if (!alreadyMatchesAssigned) {
        const rawSlug = portalResolution.routeSlug || PORTAL_TO_DEFAULT_SLUG[assigned] || '/admin';
        const targetSlug = rawSlug.startsWith('/') ? rawSlug : `/${rawSlug}`;
        navigatePath(targetSlug);
      }
    } else if (wasAuth && !isAuthenticated) {
      // Returned to signed-out state: cleanly navigate to /login
      navigatePath('/login');
    }
  }, [isAuthenticated, currentUser?.id, mustChangePassword, portalResolution?.assignedPortal, portalResolution?.routeSlug]);

  // Keep authenticated users who hit / or /login cleanly inside their exclusive portal route
  useEffect(() => {
    if (!isAuthenticated || mustChangePassword || !portalResolution?.assignedPortal) return;
    if (currentPath === '/' || currentPath === '/login') {
      const assigned = portalResolution.assignedPortal;
      const rawSlug = portalResolution.routeSlug || PORTAL_TO_DEFAULT_SLUG[assigned] || '/admin';
      const targetSlug = rawSlug.startsWith('/') ? rawSlug : `/${rawSlug}`;
      setActiveTab(assigned);
      setActivePortal(assigned);
      if (targetSlug !== currentPath) {
        navigatePath(targetSlug);
      }
    }
  }, [isAuthenticated, mustChangePassword, currentPath, portalResolution?.assignedPortal, portalResolution?.routeSlug]);

  // Sync URL cleanly when switching top-level portals inside authenticated shell
  const handleNavigateTab = (nextTab: string) => {
    setActiveTab(nextTab);
    if (nextTab === 'portal_super_admin' || nextTab === 'super_admin_home') {
      navigatePath('/super-admin');
    } else if (PORTAL_TO_DEFAULT_SLUG[nextTab]) {
      navigatePath(PORTAL_TO_DEFAULT_SLUG[nextTab]);
    }
  };

  if (authUtilityState) {
    if (authUtilityState.kind === 'reset') {
      return (
        <ResetPasswordPage
          token={authUtilityState.token}
          onProceedToLogin={() => {
            setAuthUtilityState(null);
            navigatePath('/login');
          }}
        />
      );
    }
    return (
      <ActivateAccountPage
        token={authUtilityState.token}
        mode={authUtilityState.mode}
        onProceedToLogin={() => {
          setAuthUtilityState(null);
          navigatePath('/login');
        }}
      />
    );
  }

  if (!isAuthenticated) {
    if (['/developer', '/developers', '/marketplace'].includes(currentPath.toLowerCase())) {
      return (
        <DeveloperMarketplacePortal
          standalone={true}
          onBackToSite={() => navigatePath('/')}
          onOpenSchoolLogin={() => navigatePath('/login')}
        />
      );
    }

    const matchedPortalRoute = portalRouteIndex.get(currentPath.toLowerCase());
    if (currentPath === '/login' || matchedPortalRoute) {
      return (
        <BrandedLoginScreen
          activeRoutePath={currentPath}
          onSelectRoutePath={(nextRoute) => navigatePath(nextRoute)}
          onOpenActivateToken={(mode, tok) => {
            const nextToken = tok || '';
            setAuthUtilityState({ kind: 'activate', token: nextToken, mode });
            const url =
              mode === 'verify_email'
                ? `/activate?verifyEmail=${encodeURIComponent(nextToken)}`
                : mode === 'bootstrap'
                ? `/activate?mode=bootstrap${nextToken ? `&token=${encodeURIComponent(nextToken)}` : ''}`
                : `/activate${nextToken ? `?token=${encodeURIComponent(nextToken)}` : ''}`;
            setCurrentPath('/activate');
            if (typeof window !== 'undefined') window.history.pushState({}, '', url);
          }}
          onOpenResetToken={(tok) => {
            const nextToken = tok || '';
            setAuthUtilityState({ kind: 'reset', token: nextToken, mode: 'activate' });
            const url = `/reset-password${nextToken ? `?token=${encodeURIComponent(nextToken)}` : ''}`;
            setCurrentPath('/reset-password');
            if (typeof window !== 'undefined') window.history.pushState({}, '', url);
          }}
          onOpenPublicSite={() => navigatePath('/')}
        />
      );
    }

    if (isPublicSitePath(currentPath)) {
      return (
        <KrrPublicSite
          onOpenLogin={() => navigatePath('/login')}
          onOpenMarketplace={() => navigatePath('/developers')}
          onOpenPortalRoute={(routeSlug) => navigatePath(routeSlug)}
        />
      );
    }

    // Unrecognized unauthenticated route -> clean 404 screen
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4 text-center shadow-2xl">
          <div className="w-12 h-12 mx-auto rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300">
            <Compass className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-mono uppercase tracking-wider text-slate-400">404 · Route Not Found</p>
            <h1 className="text-lg font-bold text-white">Portal or Page Not Recognized</h1>
            <p className="text-xs text-slate-400">
              No institutional portal or public page is registered at <span className="font-mono text-slate-200">{currentPath}</span>.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigatePath('/')}
              className="px-4 py-2 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-slate-200"
            >
              Public Home
            </button>
            <button
              type="button"
              onClick={() => navigatePath('/login')}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white"
            >
              Sign In Portal
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (mustChangePassword) {
    return <ForcePasswordChangeModal />;
  }

  const isPlatformSuperAdmin = currentUser.role === 'super_admin' || currentUser.dutyPostCode === 'super_admin';
  const isDeveloperUser =
    currentUser.role === 'developer' || portalResolution?.assignedPortal === 'portal_developer';
  if (!isPlatformSuperAdmin && !isDeveloperUser && subscriptionState?.isBlocked) {
    return <SubscriptionGateScreen />;
  }

  // URL-level RBAC Guard when authenticated
  const matchedAuthenticatedPortal = portalRouteIndex.get(currentPath.toLowerCase());
  const assignedPortalId = portalResolution?.assignedPortal || 'portal_admin';
  const homeSlug = portalResolution?.routeSlug || PORTAL_TO_DEFAULT_SLUG[assignedPortalId] || '/admin';

  if (matchedAuthenticatedPortal && !isPlatformSuperAdmin) {
    if (!matchedAuthenticatedPortal.isEnabled) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-center shadow-lg">
            <div className="w-12 h-12 mx-auto rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">403 · Portal Unavailable</p>
              <h1 className="text-lg font-bold text-slate-900">{matchedAuthenticatedPortal.label} is Disabled</h1>
              <p className="text-xs text-slate-600">
                Access to this duty-post portal has been temporarily disabled by your Super Administrator.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTab(assignedPortalId);
                navigatePath(homeSlug);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to My Assigned Portal
            </button>
          </div>
        </div>
      );
    }

    const portalMatchesRole =
      matchedAuthenticatedPortal.portalId === assignedPortalId ||
      (matchedAuthenticatedPortal.portalId === 'portal_fallback' && assignedPortalId === 'portal_admin');
    if (!portalMatchesRole) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-center shadow-lg">
            <div className="w-12 h-12 mx-auto rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-700">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-rose-700">403 · Access Restricted</p>
              <h1 className="text-lg font-bold text-slate-900">Unauthorized Portal Access</h1>
              <p className="text-xs text-slate-600">
                Your signed-in role (<span className="font-semibold">{(currentUser.dutyPostCode || currentUser.role).replace(/_/g, ' ')}</span>) is not permitted to open <span className="font-mono font-semibold text-slate-900">{currentPath}</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTab(assignedPortalId);
                navigatePath(homeSlug);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Go to My Authorized Portal
            </button>
          </div>
        </div>
      );
    }
  } else if (
    currentPath !== '/' &&
    currentPath !== '/login' &&
    !matchedAuthenticatedPortal &&
    !isPublicSitePath(currentPath) &&
    currentPath.toLowerCase() !== homeSlug.toLowerCase()
  ) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-center shadow-lg">
          <div className="w-12 h-12 mx-auto rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600">
            <Compass className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-mono uppercase tracking-wider text-slate-500">404 · Unknown Portal Path</p>
            <h1 className="text-lg font-bold text-slate-900">Route Not Found</h1>
            <p className="text-xs text-slate-600">
              No portal workspace is mapped to <span className="font-mono text-slate-900">{currentPath}</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveTab(assignedPortalId);
              navigatePath(homeSlug);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to Assigned Portal
          </button>
        </div>
      </div>
    );
  }

  if (activeTab === 'login_portal_preview') {
    return (
      <BrandedLoginScreen
        isPreviewMode={true}
        onExitPreview={() => handleNavigateTab('engine_config_branding')}
      />
    );
  }

  const canRenderSuperAdminTab = isPlatformSuperAdmin;
  const effectiveTab =
    !canRenderSuperAdminTab && activeTab.startsWith('super_') ? assignedPortalId : activeTab;

  const renderActiveView = () => {
    switch (effectiveTab) {
      // Super Admin Control Center & Security
      case 'portal_super_admin':
      case 'super_admin_home':
        return canRenderSuperAdminTab ? (
          <SuperAdminDashboard onNavigate={handleNavigateTab} />
        ) : (
          <AdministrationPortal onNavigate={handleNavigateTab} />
        );
      case 'super_infrastructure':
        return <InfrastructureControlCenter initialTab="overview" />;
      case 'super_saas_billing':
        return <InfrastructureControlCenter initialTab="saas" />;
      case 'super_developer_marketplace':
        return <InfrastructureControlCenter initialTab="marketplace" />;
      case 'super_cms_seo':
        return <InfrastructureControlCenter initialTab="cms" />;
      case 'super_user_provisioning':
        return <UserProvisioningCenter />;
      case 'super_rbac_manager':
        return <RbacManagerView />;
      case 'super_parent_services':
        return <ParentServicesManager />;
      case 'super_report_cards':
        return <ReportCardStudio />;
      case 'super_cameroon_academic':
        return <CameroonAcademicCenter />;
      case 'super_fee_receipts':
        return <FeeReceiptCenter />;
      case 'super_whatsapp':
        return <WhatsAppAdminCenter />;
      case 'super_education_levels':
        return <EducationLevelsAdminCenter />;
      case 'super_teacher_management':
        return <TeacherManagementCenter initialTab="directory" onNavigate={handleNavigateTab} />;
      case 'super_virtual_classroom':
        return canRenderSuperAdminTab ? <VirtualClassroomAdminPanel /> : <VirtualClassroomHub />;

      // Individual Professional Duty Portals
      case 'portal_principal':
        return <PrincipalPortal onNavigate={handleNavigateTab} />;
      case 'portal_vice_principal':
        return <VicePrincipalPortal onNavigate={handleNavigateTab} />;
      case 'portal_admin':
        return <AdministrationPortal onNavigate={handleNavigateTab} />;
      case 'portal_fallback':
        return <CustomDutyPortal onNavigate={handleNavigateTab} />;
      case 'portal_bursar':
        return <BursarPortal onNavigate={handleNavigateTab} />;
      case 'portal_secretary':
        return <SecretaryPortal onNavigate={handleNavigateTab} />;
      case 'portal_discipline':
        return <DisciplinePortal onNavigate={handleNavigateTab} />;
      case 'portal_security':
        return <SecurityPortal onNavigate={handleNavigateTab} />;
      case 'portal_hod':
        return <HodPortal onNavigate={handleNavigateTab} />;
      case 'portal_exam_officer':
        return <ExamOfficerPortal onNavigate={handleNavigateTab} />;
      case 'portal_academic_coordinator':
        return <AcademicCoordinatorPortal onNavigate={handleNavigateTab} />;
      case 'portal_welfare':
        return <StudentSupportDutyPortal mode="welfare" onNavigate={handleNavigateTab} />;
      case 'portal_clinic':
        return <StudentSupportDutyPortal mode="clinic" onNavigate={handleNavigateTab} />;
      case 'portal_counselor':
        return <StudentSupportDutyPortal mode="counselor" onNavigate={handleNavigateTab} />;
      case 'portal_librarian':
        return <LibrarianPortal />;
      case 'portal_storekeeper':
        return <StorekeeperPortal />;
      case 'portal_lab_technician':
        return <CampusOperationsDutyPortal mode="lab_technician" onNavigate={handleNavigateTab} />;
      case 'portal_boarding_master':
        return <CampusOperationsDutyPortal mode="boarding_master" onNavigate={handleNavigateTab} />;
      case 'portal_sports_master':
        return <CampusOperationsDutyPortal mode="sports_master" onNavigate={handleNavigateTab} />;
      case 'portal_transport_officer':
        return <CampusOperationsDutyPortal mode="transport_officer" onNavigate={handleNavigateTab} />;
      case 'portal_cafeteria_manager':
        return <CampusOperationsDutyPortal mode="cafeteria_manager" onNavigate={handleNavigateTab} />;
      case 'portal_ict_admin':
        return <CampusOperationsDutyPortal mode="ict_admin" onNavigate={handleNavigateTab} />;
      case 'portal_teacher':
        return <StaffTeacherPortal mode="teacher" onNavigate={handleNavigateTab} />;
      case 'portal_staff':
        return <StaffTeacherPortal mode="staff" onNavigate={handleNavigateTab} />;
      case 'portal_student':
        return <StudentParentPortal mode="student" />;
      case 'portal_parent':
        return <StudentParentPortal mode="parent" />;
      case 'portal_developer':
        return <DeveloperMarketplacePortal />;

      // Database-Backed Operational Modules
      case 'ops_staff_hr':
      case 'ops_timetable':
      case 'ops_attendance':
      case 'ops_examinations':
      case 'ops_library':
      case 'ops_inventory':
      case 'ops_transport':
      case 'ops_documents':
      case 'ops_comms':
      case 'ops_payroll':
      case 'ops_audit_db':
      case 'ops_system_health':
      case 'mod_attendance':
      case 'mod_examinations':
      case 'mod_library':
      case 'mod_inventory':
      case 'mod_transport':
      case 'mod_communication':
      case 'mod_payroll':
        return <OperationsModulesSuite viewKey={effectiveTab} />;

      case 'mod_admissions':
        return <SecretaryPortal onNavigate={handleNavigateTab} />;
      case 'mod_discipline':
        return <DisciplinePortal onNavigate={handleNavigateTab} />;
      case 'mod_assignments':
        return <StaffTeacherPortal mode="teacher" onNavigate={handleNavigateTab} />;
      case 'mod_whatsapp':
        return <SchoolWhatsAppPortal />;
      case 'mod_nursery':
        return <EducationLevelsWorkspace initialMode="nursery" onNavigate={handleNavigateTab} />;
      case 'mod_primary':
        return <EducationLevelsWorkspace initialMode="primary" onNavigate={handleNavigateTab} />;
      case 'mod_education_fees':
        return <EducationLevelsWorkspace initialMode="fees" onNavigate={handleNavigateTab} />;
      case 'mod_unified_parent':
        return <EducationLevelsWorkspace initialMode="parent" onNavigate={handleNavigateTab} />;
      case 'mod_education_levels':
        return <EducationLevelsWorkspace initialMode="secondary" onNavigate={handleNavigateTab} />;
      case 'mod_teacher_management':
        return <TeacherManagementCenter initialTab="directory" onNavigate={handleNavigateTab} />;
      case 'mod_assign_students':
        return <TeacherManagementCenter initialTab="assign_students" onNavigate={handleNavigateTab} />;
      case 'mod_curriculum_presets':
        return <TeacherManagementCenter initialTab="curriculum" onNavigate={handleNavigateTab} />;
      case 'mod_marks_entry':
        return <TeacherManagementCenter initialTab="marks_entry" onNavigate={handleNavigateTab} />;
      case 'mod_my_students':
        return <TeacherManagementCenter initialTab="my_students" onNavigate={handleNavigateTab} />;
      case 'mod_virtual_classroom':
        return <VirtualClassroomHub />;
      case 'mod_hostel':
        return <GenericModuleView moduleId="hostel" onNavigate={handleNavigateTab} />;

      // Existing Preserved Phase 01-06 Engines & Studios
      case 'settings_config_center':
      case 'engine_config_center':
        return <ConfigurationCenterStudio />;
      case 'constitution':
        return <ConstitutionDashboard onNavigate={handleNavigateTab} />;
      case 'engine_firebase':
        return <FirebaseFoundationStudio />;
      case 'engine_config_branding':
        return <BrandingStudio onOpenLoginPreview={() => handleNavigateTab('login_portal_preview')} />;
      case 'engine_academic_structure':
        return <AcademicStructureStudio school={currentSchool} currentUser={currentUser} />;
      case 'engine_config_academic':
        return <AcademicRulesStudio />;
      case 'engine_config_modules':
        return <ModuleStudio />;
      case 'engine_workflows':
        return <WorkflowStudio />;
      case 'engine_templates':
        return <TemplateStudio />;
      case 'engine_integrations':
        return <IntegrationStudio />;
      case 'engine_audit':
        return <AuditLogStudio />;
      case 'mod_students':
        return hasPerm('students', 'view') ? (
          <StudentRecords />
        ) : (
          <AdministrationPortal onNavigate={handleNavigateTab} />
        );
      case 'mod_results':
        return <AcademicResults />;
      case 'mod_finance':
        return <FinanceRecords />;
      default:
        return <AdministrationPortal onNavigate={handleNavigateTab} />;
    }
  };

  const homeTabId = isPlatformSuperAdmin ? 'portal_super_admin' : assignedPortalId;
  const isOnHomeTab =
    effectiveTab === homeTabId ||
    (isPlatformSuperAdmin && (effectiveTab === 'super_admin_home' || effectiveTab === 'portal_super_admin'));

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900 antialiased selection:bg-blue-600 selection:text-white">
      <Header
        activeTab={effectiveTab}
        setActiveTab={handleNavigateTab}
        onOpenMobileMenu={() => setMobileNavOpen(true)}
      />
      {!isPlatformSuperAdmin &&
        !isDeveloperUser &&
        !warningDismissed &&
        subscriptionState?.status === 'approaching_expiration' && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2 print:hidden">
            <div>
              <strong>Subscription Reminder:</strong>{' '}
              {subscriptionState.messageEn} ({subscriptionState.daysRemaining ?? 0} days remaining) ·{' '}
              <span className="text-amber-800">{subscriptionState.messageFr}</span>
            </div>
            <button
              type="button"
              onClick={() => setWarningDismissed(true)}
              className="text-sm font-bold text-amber-900 hover:underline px-2 py-1 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      <div className="flex-1 flex">
        <Navigation
          activeTab={effectiveTab}
          setActiveTab={handleNavigateTab}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />
        <main className="flex-1 overflow-y-auto min-w-0 pb-12">
          {!isOnHomeTab && (
            <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div className="flex items-center gap-2 text-sm text-slate-700 min-w-0">
                <button
                  type="button"
                  onClick={() => handleNavigateTab(homeTabId)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-900 shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <Home className="w-4 h-4 hidden sm:block" />
                  <span>Back to Home</span>
                </button>
                <span className="text-slate-400" aria-hidden="true">/</span>
                <span className="font-bold text-slate-950 truncate">
                  {getFriendlyTabLabel(effectiveTab, 'Current Page')}
                </span>
              </div>
            </div>
          )}
          {renderActiveView()}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  useEffect(() => {
    bootstrapConfiguredSiteDomain();
  }, []);
  return (
    <AuthProvider>
      <TenantProvider>
        <EngineProvider>
          <MainApp />
          <OfflineIndicator />
        </EngineProvider>
      </TenantProvider>
    </AuthProvider>
  );
}
