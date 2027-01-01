import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { PortalResolution, SubscriptionState, UserProfile, UserRole } from '../types/index.ts';
import {
  apiClient,
  registerSubscriptionBlockedHandler,
  registerUnauthorizedHandler,
  setApiAuthToken,
} from '../services/api/apiClient.ts';

interface AuthContextType {
  currentUser: UserProfile;
  activeRole: UserRole;
  permissions: Record<string, string[]>;
  portalResolution: PortalResolution | null;
  activePortal: string;
  setActivePortal: (portal: string) => void;
  mustChangePassword: boolean;
  isAuthenticated: boolean;
  isLoadingAuth: boolean;
  authError: string | null;
  subscriptionState: SubscriptionState | null;
  refreshSubscriptionState: () => Promise<SubscriptionState | null>;
  loginWithCredentials: (identifier: string, password: string, schoolId?: string, loginRoute?: string) => Promise<{
    user: UserProfile;
    portalResolution: PortalResolution;
    mustChangePassword: boolean;
    subscriptionState?: SubscriptionState | null;
  }>;
  completePasswordChange: (currentPassword: string, newPassword: string) => Promise<void>;
  switchRole: (role: UserRole) => void;
  switchUser: (user: UserProfile) => void;
  login: (email?: string, role?: UserRole) => void;
  logout: () => Promise<void>;
  hasPerm: (moduleKey: string, action: string) => boolean;
  refreshSession: () => Promise<void>;
  establishSession: (payload: {
    token: string;
    user: any;
    permissions?: Record<string, string[]>;
    portalResolution?: PortalResolution;
    mustChangePassword?: boolean;
    subscriptionState?: SubscriptionState | null;
  }) => void;
}

const GUEST_PLACEHOLDER: UserProfile = {
  id: 'guest',
  uid: 'guest',
  schoolId: 'platform',
  email: '',
  displayName: 'Guest',
  role: 'student',
  dutyPostCode: 'student',
  isActive: false,
  createdAt: new Date().toISOString(),
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<UserProfile>(GUEST_PLACEHOLDER);
  const [activeRole, setActiveRole] = useState<UserRole>('student');
  const [permissions, setPermissions] = useState<Record<string, string[]>>({});
  const [portalResolution, setPortalResolution] = useState<PortalResolution | null>(null);
  const [activePortal, setActivePortal] = useState<string>('portal_super_admin');
  const [mustChangePassword, setMustChangePassword] = useState<boolean>(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [subscriptionState, setSubscriptionState] = useState<SubscriptionState | null>(null);

  const handleClearSession = useCallback(() => {
    setApiAuthToken(null);
    setIsAuthenticated(false);
    setCurrentUser(GUEST_PLACEHOLDER);
    setPermissions({});
    setPortalResolution(null);
    setMustChangePassword(false);
    setSubscriptionState(null);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      handleClearSession();
    });
    registerSubscriptionBlockedHandler((payload) => {
      if (payload?.subscriptionState) {
        setSubscriptionState(payload.subscriptionState);
      } else {
        setSubscriptionState((prev) => ({
          hasSubscription: prev?.hasSubscription ?? true,
          status: (payload?.status as any) || 'expired',
          isBlocked: true,
          isExpired: true,
          isSuspended: payload?.status === 'suspended',
          isTrial: false,
          daysRemaining: 0,
          planName: prev?.planName ?? null,
          planCode: prev?.planCode ?? null,
          expiresAt: payload?.expiresAt ?? prev?.expiresAt ?? null,
          graceDays: prev?.graceDays ?? 3,
          messageEn: payload?.error || 'Your school subscription has expired.',
          messageFr: payload?.messageFr || "L'abonnement de votre etablissement a expire.",
          subscription: prev?.subscription ?? null,
        }));
      }
    });
    return () => {
      registerUnauthorizedHandler(null);
      registerSubscriptionBlockedHandler(null);
    };
  }, [handleClearSession]);

  const mapServerUser = (u: any): UserProfile => ({
    id: u.id,
    uid: u.id,
    schoolId: u.schoolId,
    email: u.email,
    username: u.username,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    role: (u.role || 'staff') as UserRole,
    dutyPostCode: u.dutyPostCode || u.role,
    additionalRoles: u.additionalRoles || [],
    mustChangePassword: Boolean(u.mustChangePassword),
    linkedStaffId: u.linkedStaffId,
    linkedStudentId: u.linkedStudentId,
    linkedGuardianId: u.linkedGuardianId,
    status: u.status,
    isActive: u.status === 'active',
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt || new Date().toISOString(),
  });

  const loginWithCredentials = async (identifier: string, password: string, schoolId?: string, loginRoute?: string) => {
    setIsLoadingAuth(true);
    setAuthError(null);
    try {
      const res = await apiClient.post('/auth/login', { identifier, password, schoolId, loginRoute });
      setApiAuthToken(res.token);
      const mapped = mapServerUser(res.user);
      setCurrentUser(mapped);
      setActiveRole(mapped.role);
      setPermissions(res.permissions || {});
      setPortalResolution(res.portalResolution);
      setActivePortal(res.portalResolution?.assignedPortal || 'portal_admin');
      setMustChangePassword(Boolean(res.mustChangePassword));
      setSubscriptionState(res.subscriptionState || null);
      setIsAuthenticated(true);
      return {
        user: mapped,
        portalResolution: res.portalResolution as PortalResolution,
        mustChangePassword: Boolean(res.mustChangePassword),
        subscriptionState: (res.subscriptionState || null) as SubscriptionState | null,
      };
    } catch (err: any) {
      setAuthError(err.message || 'Authentication failed.');
      throw err;
    } finally {
      setIsLoadingAuth(false);
    }
  };

  const completePasswordChange = async (currentPassword: string, newPassword: string) => {
    const res = await apiClient.post('/auth/change-password', { currentPassword, newPassword });
    const mapped = mapServerUser(res.user);
    setCurrentUser(mapped);
    setActiveRole(mapped.role);
    if (res.permissions) setPermissions(res.permissions);
    if (res.portalResolution) {
      setPortalResolution(res.portalResolution);
      setActivePortal(res.portalResolution.assignedPortal || 'portal_admin');
    }
    if (res.subscriptionState !== undefined) {
      setSubscriptionState(res.subscriptionState);
    }
    setMustChangePassword(false);
  };

  const refreshSession = async () => {
    const res = await apiClient.get('/auth/me');
    const mapped = mapServerUser(res.user);
    setCurrentUser(mapped);
    setActiveRole(mapped.role);
    setPermissions(res.permissions || {});
    setPortalResolution(res.portalResolution);
    if (res.subscriptionState !== undefined) {
      setSubscriptionState(res.subscriptionState);
    }
  };

  const refreshSubscriptionState = async (): Promise<SubscriptionState | null> => {
    try {
      const res = await apiClient.get('/saas/my-subscription');
      const next = (res?.subscriptionState || null) as SubscriptionState | null;
      setSubscriptionState(next);
      return next;
    } catch {
      return subscriptionState;
    }
  };

  const establishSession = useCallback(
    (payload: {
      token: string;
      user: any;
      permissions?: Record<string, string[]>;
      portalResolution?: PortalResolution;
      mustChangePassword?: boolean;
      subscriptionState?: SubscriptionState | null;
    }) => {
      setApiAuthToken(payload.token);
      const mapped = mapServerUser(payload.user);
      setCurrentUser(mapped);
      setActiveRole(mapped.role);
      setPermissions(payload.permissions || {});
      setPortalResolution(payload.portalResolution || null);
      setActivePortal(payload.portalResolution?.assignedPortal || 'portal_parent');
      setMustChangePassword(Boolean(payload.mustChangePassword));
      setSubscriptionState(payload.subscriptionState || null);
      setIsAuthenticated(true);
      setAuthError(null);
    },
    []
  );

  // Super Admin portal/role preview helper (UI only; backend continues enforcing actual authenticated permissions)
  const switchRole = (role: UserRole) => {
    setActiveRole(role);
    if (role === 'super_admin') setActivePortal('portal_super_admin');
    else if (role === 'principal') setActivePortal('portal_principal');
    else if (role === 'vice_principal') setActivePortal('portal_vice_principal');
    else if (role === 'bursar' || role === 'accountant') setActivePortal('portal_bursar');
    else if (role === 'school_secretary' || role === 'registrar') setActivePortal('portal_secretary');
    else if (role === 'discipline_master') setActivePortal('portal_discipline');
    else if (role === 'security_supervisor') setActivePortal('portal_security');
    else if (role === 'hod') setActivePortal('portal_hod');
    else if (role === 'exam_officer') setActivePortal('portal_exam_officer');
    else if (role === 'academic_coordinator') setActivePortal('portal_academic_coordinator');
    else if (role === 'student_welfare_officer') setActivePortal('portal_welfare');
    else if (role === 'librarian') setActivePortal('portal_librarian');
    else if (role === 'school_nurse') setActivePortal('portal_clinic');
    else if (role === 'guidance_counselor') setActivePortal('portal_counselor');
    else if (role === 'storekeeper') setActivePortal('portal_storekeeper');
    else if (role === 'lab_technician') setActivePortal('portal_lab_technician');
    else if (role === 'boarding_master') setActivePortal('portal_boarding_master');
    else if (role === 'sports_master') setActivePortal('portal_sports_master');
    else if (role === 'transport_officer') setActivePortal('portal_transport_officer');
    else if (role === 'cafeteria_manager') setActivePortal('portal_cafeteria_manager');
    else if (role === 'ict_admin') setActivePortal('portal_ict_admin');
    else if (role === 'teacher') setActivePortal('portal_teacher');
    else if (role === 'student') setActivePortal('portal_student');
    else if (role === 'guardian') setActivePortal('portal_parent');
    else if (role === 'developer') setActivePortal('portal_developer');
    else setActivePortal('portal_admin');
  };

  const switchUser = (user: UserProfile) => {
    setCurrentUser(user);
    setActiveRole(user.role);
  };

  const login = (_email?: string, role: UserRole = 'school_admin') => {
    setIsAuthenticated(true);
    switchRole(role);
  };

  const logout = async () => {
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // Ignore network errors on logout
    } finally {
      handleClearSession();
    }
  };

  const hasPerm = (moduleKey: string, action: string): boolean => {
    if (permissions['*']?.includes('*')) return true;
    const modPerms = permissions[moduleKey] || [];
    if (modPerms.includes('*') || (modPerms.includes('manage') && action !== 'delete' && action !== 'audit')) {
      return true;
    }
    return modPerms.includes(action);
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        activeRole,
        permissions,
        portalResolution,
        activePortal,
        setActivePortal,
        mustChangePassword,
        isAuthenticated,
        isLoadingAuth,
        authError,
        subscriptionState,
        refreshSubscriptionState,
        loginWithCredentials,
        completePasswordChange,
        switchRole,
        switchUser,
        login,
        logout,
        hasPerm,
        refreshSession,
        establishSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
