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
    { code: 'super_admin', name: 'Super Admin', description: 'Platform Governance', departmentScope: 'all', targetPortal: 'portal_super_admin', routeSlug: '/super-admin', isEnabled: true, allowDirectLogin: true, sortOrder: 1 },
    { code: 'principal', name: 'Principal', description: 'Executive Leadership', departmentScope: 'all', targetPortal: 'portal_principal', routeSlug: '/principal', isEnabled: true, allowDirectLogin: true, sortOrder: 2 },
    { code: 'vice_principal', name: 'Vice Principal', description: 'Academic Operations', departmentScope: 'academics', targetPortal: 'portal_vice_principal', routeSlug: '/vice-principal', isEnabled: true, allowDirectLogin: true, sortOrder: 3 },
    { code: 'bursar', name: 'Bursar', description: 'Finance & Ledger', departmentScope: 'finance', targetPortal: 'portal_bursar', routeSlug: '/bursar', isEnabled: true, allowDirectLogin: true, sortOrder: 4 },
    { code: 'school_secretary', name: 'School Secretary', description: 'Registry & Docs', departmentScope: 'registry', targetPortal: 'portal_secretary', isEnabled: true, allowDirectLogin: true, routeSlug: '/secretary', sortOrder: 5 },
    { code: 'discipline_master', name: 'Discipline Master', description: 'Conduct & Behaviour', departmentScope: 'discipline', targetPortal: 'portal_discipline', routeSlug: '/discipline-master', isEnabled: true, allowDirectLogin: true, sortOrder: 6 },
    { code: 'security_supervisor', name: 'Security Lead', description: 'Gates & Visitors', departmentScope: 'security', targetPortal: 'portal_security', routeSlug: '/security', isEnabled: true, allowDirectLogin: true, sortOrder: 7 },
    { code: 'teacher', name: 'Teacher', description: 'Faculty Workspace', departmentScope: 'academics', targetPortal: 'portal_teacher', routeSlug: '/teacher', isEnabled: true, allowDirectLogin: true, sortOrder: 8 },
    { code: 'hod', name: 'HOD', description: 'Department Head', departmentScope: 'academics', targetPortal: 'portal_teacher', routeSlug: '/hod', isEnabled: true, allowDirectLogin: true, sortOrder: 9 },
    { code: 'student', name: 'Student', description: 'Scholar Portal', departmentScope: 'student', targetPortal: 'portal_student', routeSlug: '/student', isEnabled: true, allowDirectLogin: true, sortOrder: 10 },
    { code: 'guardian', name: 'Parent / Guardian', description: 'Family Portal', departmentScope: 'guardian', targetPortal: 'portal_parent', routeSlug: '/parent', isEnabled: true, allowDirectLogin: true, sortOrder: 11 },
    { code: 'welfare_officer', name: 'Welfare', description: 'Student Support', departmentScope: 'welfare', targetPortal: 'portal_fallback', routeSlug: '/welfare', isEnabled: true, allowDirectLogin: true, sortOrder: 12 },
  ];

  const portalCards = (portalContext?.portals && portalContext.portals.length > 0 ? portalContext.portals : fallbackPortals).slice(0, 12);
  const currentPortalMeta =
    portalCards.find((p) => p.routeSlug.toLowerCase() === selectedPortalRoute.toLowerCase()) ||
    portalContext?.matchedPortal ||
    null;

  // Non-sensitive navigation hint ONLY — never fills passwords or demo emails
  const handleSelectPortalRoute = (portal: PublicPortalMeta) => {
    setSelectedPortalRoute(portal.routeSlug);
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
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Authorized Portal Routes
              </span>
              <span className="text-[11px] text-slate-400">Select destination portal</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
              {portalCards.map((p) => {
                const isSelected = currentPortalMeta?.code === p.code;
                return (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() => handleSelectPortalRoute(p)}
                    className={`px-2 py-1.5 text-left rounded-lg text-xs transition-all border ${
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

      <ParentRegistrationModal
        isOpen={showParentRegister}
        onClose={() => setShowParentRegister(false)}
        initialSchoolId={currentSchool.id}
        onOpenVerifyEmail={(tok) => onOpenActivateToken?.('verify_email', tok)}
      />
    </div>
  );
};
