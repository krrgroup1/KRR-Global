import React, { useEffect, useRef, useState } from 'react';
import {
  apiClient,
  getApiAuthToken,
  getApiBaseUrl,
  getConfiguredApiBaseUrl,
  normalizeDomainOrigin,
  setConfiguredSiteDomain,
} from '../../services/api/apiClient.ts';
import {
  Database,
  HardDrive,
  Cloud,
  Mail,
  ShieldCheck,
  CreditCard,
  Layers,
  Globe,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Upload,
  Trash2,
  ExternalLink,
  Plus,
  Send,
  Download,
  KeyRound,
  FileText,
  Sparkles,
  Server,
  Printer,
  Receipt,
  Coins,
  Terminal,
  Lock,
  Clock,
  Eye,
  EyeOff,
  Copy,
  Check,
} from 'lucide-react';
import { QrCodeSvg } from '../common/QrCodeSvg.tsx';
import { SystemConfigPanel } from './SystemConfigPanel.tsx';

export type InfraTab =
  | 'overview'
  | 'integrations'
  | 'database'
  | 'storage'
  | 'auth'
  | 'smtp'
  | 'payments'
  | 'saas'
  | 'marketplace'
  | 'governance'
  | 'cms';

interface InfrastructureControlCenterProps {
  initialTab?: InfraTab;
}

const TABS: { id: InfraTab; label: string; icon: any }[] = [
  { id: 'overview', label: 'Infrastructure & Secrets', icon: Server },
  { id: 'integrations', label: 'Integrations & Tests', icon: Lock },
  { id: 'database', label: 'Neon DB & Migration', icon: Database },
  { id: 'storage', label: 'Cloud Storage & Files', icon: HardDrive },
  { id: 'auth', label: 'Auth & Super Admins', icon: ShieldCheck },
  { id: 'smtp', label: 'SMTP, Domains & API', icon: Mail },
  { id: 'payments', label: 'Payment Channels', icon: CreditCard },
  { id: 'saas', label: 'SaaS Plans & Billing', icon: Layers },
  { id: 'marketplace', label: 'Developer API Marketplace', icon: Terminal },
  { id: 'governance', label: 'Currencies, FX & Policies', icon: Coins },
  { id: 'cms', label: 'Public Site, SEO & AdSense', icon: Globe },
];

export const InfrastructureControlCenter: React.FC<InfrastructureControlCenterProps> = ({
  initialTab = 'overview',
}) => {
  const [tab, setTab] = useState<InfraTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Core status payload
  const [statusData, setStatusData] = useState<any>(null);
  const [files, setFiles] = useState<any[]>([]);
  const [superAdmins, setSuperAdmins] = useState<any[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [saasPlans, setSaasPlans] = useState<any[]>([]);
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [siteConfig, setSiteConfig] = useState<any>(null);
  const [pmDrafts, setPmDrafts] = useState<Record<string, any>>({});
  const [cmsPages, setCmsPages] = useState<any[]>([]);
  const [cmsArticles, setCmsArticles] = useState<any[]>([]);
  const [inquiries, setInquiries] = useState<any[]>([]);

  // Database & migration forms
  const [customNeonUrl, setCustomNeonUrl] = useState('');
  const [neonTestResult, setNeonTestResult] = useState<any>(null);

  // Storage forms
  const [storagePolicy, setStoragePolicy] = useState({ maxUploadMb: 25, signedUrlTtlSeconds: 300 });

  // Auth, Institutional Governance & Super Admin forms
  const [newSuperAdmin, setNewSuperAdmin] = useState({ email: '', fullName: '', designation: 'Platform Super Admin' });
  const [activationNotice, setActivationNotice] = useState<{ title: string; email: string; detail: string } | null>(null);
  const [authPolicy, setAuthPolicy] = useState({
    allowSelfRegistration: false,
    requireEmailVerification: true,
    requireManualParentApproval: false,
    parentRequiredFields: ['fullName', 'email', 'phone'] as string[],
    minPasswordLength: 8,
    requireMixedCaseAndDigit: true,
    requireSpecialChar: false,
    maxLoginAttempts: 10,
    lockoutMinutes: 15,
    sessionExpiryHours: 12,
    resetTokenExpiryMinutes: 15,
    activationTokenExpiryHours: 24,
  });
  const [instGov, setInstGov] = useState({
    isInitialized: true,
    portalAccessMode: 'centralized_rbac',
    welcomeTitle: 'Welcome to the Official Academic Portal',
    welcomeSubtitle:
      'Please sign in with your verified institutional credentials to access your authorized academic dashboard.',
    admissionContactEmail: 'admissions@oakridge.edu',
    admissionContactPhone: '+237 670 349 880',
    emailTemplates: {
      activation: {
        en: { subject: '', body: '' },
        fr: { subject: '', body: '' },
      },
      password_reset: {
        en: { subject: '', body: '' },
        fr: { subject: '', body: '' },
      },
      parent_verification: {
        en: { subject: '', body: '' },
        fr: { subject: '', body: '' },
      },
    } as Record<string, Record<'en' | 'fr', { subject: string; body: string }>>,
  });
  const [templateLangTab, setTemplateLangTab] = useState<'en' | 'fr'>('en');
  const [securityLogs, setSecurityLogs] = useState<{ auditLogs: any[]; loginHistory: any[] }>({
    auditLogs: [],
    loginHistory: [],
  });
  const [editingSa, setEditingSa] = useState<any | null>(null);
  const [saConfirmModal, setSaConfirmModal] = useState<{
    action: 'deactivate' | 'delete' | 'update';
    sa: any;
    payload?: any;
  } | null>(null);
  const [saConfirmPassword, setSaConfirmPassword] = useState('');

  // Global Currency, FX & School Policy state
  const [govCurrencies, setGovCurrencies] = useState<any[]>([]);
  const [govRates, setGovRates] = useState<any[]>([]);
  const [govLanguages, setGovLanguages] = useState<any[]>([]);
  const [govSchools, setGovSchools] = useState<any[]>([]);
  const [fxForm, setFxForm] = useState({
    baseCurrency: 'XAF',
    targetCurrency: 'USD',
    rate: '0.00165',
    effectiveDate: new Date().toISOString().slice(0, 10),
  });
  const [editingSchoolPolicy, setEditingSchoolPolicy] = useState<any>(null);

  // SMTP & API forms
  const [smtpForm, setSmtpForm] = useState({
    host: '',
    port: 587,
    secure: false,
    requireTls: true,
    rejectUnauthorized: true,
    user: '',
    pass: '',
    clearPassword: false,
    fromEmail: 'noreply@krrglobal.online',
    fromName: 'KRR Global Platform',
    contactFormEnabled: true,
    contactRecipientEmail: '',
    replyToDefault: '',
    sendAutoReply: true,
    autoReplySubject: 'We received your message — KRR Global Support',
  });
  const [testEmailTo, setTestEmailTo] = useState('');
  const [apiPolicy, setApiPolicy] = useState({
    publicDomain: 'https://krrglobal.online',
    apiBaseUrl: '/api',
    vercelDomains: '',
    netlifyDomains: '',
    githubPagesDomains: '',
    customDomains: '',
    corsOrigins: '',
    allowVercelPreviews: true,
    allowNetlifyPreviews: true,
    allowGithubPages: true,
    rateLimitPerMinute: 60,
    maintenanceMode: false,
    maintenanceBanner: '',
  });

  // Payment method forms
  const [editingPm, setEditingPm] = useState<any>(null);
  const [newPm, setNewPm] = useState({
    code: '',
    name: '',
    providerType: 'custom_gateway',
    accountName: '',
    accountNumber: '',
    ussdCode: '',
    instructions: '',
    currency: 'XAF',
    displayOrder: 10,
  });

  // SaaS Plan forms
  const [newPlan, setNewPlan] = useState({
    code: '',
    name: '',
    tagline: '',
    targetAudience: '',
    monthlyPrice: '50000',
    quarterlyPrice: '135000',
    annualPrice: '500000',
    annualDurationDays: '365',
    trialDays: '14',
    currency: 'XAF',
    maxStudents: '500',
    maxStaff: '60',
    storageLimitGb: '25',
    featuresCsv: 'Neon Cloud DB, Role-Based Access, Academic Structure Engine',
    isFeatured: false,
    isActive: true,
  });
  const [editingPlan, setEditingPlan] = useState<any>(null);
  const [saasReceiptPreview, setSaasReceiptPreview] = useState<any>(null);
  const [tempPasswordModal, setTempPasswordModal] = useState<{
    mode: 'set' | 'approve';
    sub: any;
  } | null>(null);
  const [tempPasswordInput, setTempPasswordInput] = useState('');
  const [tempPasswordShow, setTempPasswordShow] = useState(true);
  const [tempPasswordSendEmail, setTempPasswordSendEmail] = useState(false);
  const [tempPasswordCopied, setTempPasswordCopied] = useState(false);
  const [tempPasswordError, setTempPasswordError] = useState<string | null>(null);
  const [tempPasswordSuccess, setTempPasswordSuccess] = useState<{
    email: string;
    password: string;
    emailDelivered: boolean;
    message: string;
  } | null>(null);

  // Secrets Audit, Subscription Reminders & Developer Marketplace governance state
  const [secretsAudit, setSecretsAudit] = useState<{ secrets: any[]; summary: any }>({ secrets: [], summary: null });
  const [reminderConfig, setReminderConfig] = useState({
    enabled: true,
    offsetsCsv: '14, 7, 3, 1, 0, -3',
    maxAttempts: 3,
    graceDays: 3,
  });
  const [subNotifications, setSubNotifications] = useState<any[]>([]);
  const [mktData, setMktData] = useState<any>({
    developers: [],
    apps: [],
    licenses: [],
    keys: [],
    plans: [],
    products: [],
    recentUsage: [],
    webhookDeliveries: [],
  });
  const defaultApiPlanForm = {
    code: '',
    name: '',
    frName: '',
    description: '',
    monthlyPrice: '25000',
    annualPrice: '250000',
    currency: 'XAF',
    monthlyQuota: '250000',
    rateLimitPerMin: '300',
    burstLimit: '300',
    maxApiKeys: '5',
    ipAllowlistEnabled: false,
    openapiAccess: false,
    multiTenantAccess: false,
    prioritySupport: false,
    includedProductsCsv: 'bilingual_structures, classes_levels, receipt_verification, report_card_verification',
    includedScopesCsv: 'structure:read, verify:read',
    requiresApproval: true,
    isActive: true,
  };
  const [editingApiPlanId, setEditingApiPlanId] = useState<string | null>(null);
  const [apiPlanForm, setApiPlanForm] = useState(defaultApiPlanForm);

  // CMS Forms
  const [selectedPageSlug, setSelectedPageSlug] = useState<string>('about');
  const selectedPageSlugRef = useRef<string>('about');
  useEffect(() => {
    selectedPageSlugRef.current = selectedPageSlug;
  }, [selectedPageSlug]);
  const [pageForm, setPageForm] = useState({ title: '', metaDescription: '', category: 'editorial', bodyMarkdown: '', isPublished: true });
  const [editingArticleId, setEditingArticleId] = useState<string | null>(null);
  const [articleUploadingCover, setArticleUploadingCover] = useState(false);
  const [newArticle, setNewArticle] = useState({
    title: '',
    category: 'School Governance',
    summary: '',
    contentBody: '',
    readMinutes: '5',
    coverImageUrl: '',
    isPublished: true,
  });

  const notifyPublicSiteUpdated = () => {
    try {
      window.dispatchEvent(new CustomEvent('krr-public-site-updated'));
      window.localStorage.setItem('krr_cms_updated_at', String(Date.now()));
    } catch {
      // ignore storage errors in restricted contexts
    }
  };

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadAll = async () => {
    setLoading(true);
    const failedReads: string[] = [];
    const safeGet = async <T,>(label: string, path: string): Promise<T | null> => {
      try {
        return await apiClient.get(path);
      } catch {
        failedReads.push(label);
        return null;
      }
    };

    try {
      const [
        statusRes,
        filesRes,
        saRes,
        pmRes,
        plansRes,
        subsRes,
        pubRes,
        pagesRes,
        artRes,
        inqRes,
        curRes,
        govSchRes,
        secRes,
        remCfgRes,
        notifRes,
        mktRes,
        instGovRes,
        auditLogsRes,
      ] = await Promise.all([
        apiClient.get('/infrastructure/status'),
        safeGet<any>('files', '/infrastructure/storage/files'),
        safeGet<any>('super-admins', '/super-admins'),
        safeGet<any>('payment-methods', '/admin/payment-methods'),
        safeGet<any>('saas-plans', '/admin/saas/plans'),
        safeGet<any>('subscriptions', '/admin/saas/subscriptions'),
        safeGet<any>('site-config', '/admin/cms/site'),
        safeGet<any>('cms-pages', '/admin/cms/pages'),
        safeGet<any>('cms-articles', '/admin/cms/articles'),
        safeGet<any>('inquiries', '/admin/cms/inquiries'),
        safeGet<any>('currencies', '/admin/governance/currencies'),
        safeGet<any>('governance-schools', '/admin/governance/schools'),
        safeGet<any>('secrets-audit', '/infrastructure/secrets-audit'),
        safeGet<any>('reminder-config', '/admin/saas/reminder-config'),
        safeGet<any>('notifications', '/admin/saas/notifications'),
        safeGet<any>('marketplace', '/admin/marketplace/overview'),
        safeGet<any>('institution-governance', '/admin/institution/governance'),
        safeGet<any>('audit-logs', '/admin/security/audit-logs?limit=40'),
      ]);

      setStatusData(statusRes);
      if (instGovRes?.governance) {
        setInstGov((prev) => ({
          ...prev,
          ...instGovRes.governance,
          emailTemplates: {
            ...prev.emailTemplates,
            ...(instGovRes.governance.emailTemplates || {}),
          },
        }));
      }
      if (instGovRes?.authPolicy) {
        setAuthPolicy((prev) => ({ ...prev, ...instGovRes.authPolicy }));
      }
      if (auditLogsRes) {
        setSecurityLogs({
          auditLogs: auditLogsRes.auditLogs || [],
          loginHistory: auditLogsRes.loginHistory || [],
        });
      }
      if (filesRes) setFiles(filesRes.files || []);
      if (saRes) setSuperAdmins(saRes.superAdmins || []);
      if (pmRes) {
        const loadedPms = pmRes.paymentMethods || [];
        setPaymentMethods(loadedPms);
        const nextDrafts: Record<string, any> = {};
        for (const pm of loadedPms) {
          nextDrafts[pm.id] = {
            name: pm.name || '',
            accountName: pm.account_name || '',
            accountNumber: pm.account_number || '',
            ussdCode: pm.ussd_code || '',
            instructions: pm.instructions || '',
            currency: pm.currency || 'XAF',
            isEnabled: Boolean(pm.is_enabled),
          };
        }
        setPmDrafts(nextDrafts);
      }
      if (plansRes) setSaasPlans(plansRes.plans || []);
      if (subsRes) setSubscriptions(subsRes.subscriptions || []);
      if (pagesRes) setCmsPages(pagesRes.pages || []);
      if (artRes) setCmsArticles(artRes.articles || []);
      if (inqRes) setInquiries(inqRes.inquiries || []);
      if (curRes) {
        setGovCurrencies(curRes.currencies || []);
        setGovRates(curRes.exchangeRates || []);
        setGovLanguages(curRes.languages || []);
      }
      if (govSchRes) setGovSchools(govSchRes.schools || []);
      if (secRes) {
        const secItems = Array.isArray(secRes?.items) ? secRes.items : Array.isArray(secRes?.secrets) ? secRes.secrets : [];
        setSecretsAudit({
          secrets: secItems,
          summary: {
            configured: secItems.filter((s: any) => s.status === 'configured').length,
            previewFallback: secItems.filter((s: any) => s.status === 'preview_fallback').length,
            missing: secItems.filter((s: any) => s.status === 'missing').length,
          },
        });
      }
      if (remCfgRes?.config) {
        setReminderConfig({
          enabled: remCfgRes.config.emailEnabled !== false,
          offsetsCsv: Array.isArray(remCfgRes.config.offsetsDays)
            ? remCfgRes.config.offsetsDays.join(', ')
            : '14, 7, 3, 1, 0, -3',
          maxAttempts: Number(remCfgRes.config.maxRetryAttempts ?? 3),
          graceDays: 3,
        });
      }
      if (notifRes) setSubNotifications(notifRes.notifications || []);
      if (mktRes) setMktData(mktRes);

      if (pubRes?.siteConfig) {
        const cleanPub = String(pubRes.siteConfig.adsensePublisherId || '').trim().replace(/^ca-/i, '');
        setSiteConfig({
          ...pubRes.siteConfig,
          footerLinksDraft: Array.isArray(pubRes.siteConfig.footerLinks)
            ? pubRes.siteConfig.footerLinks.map((l: any) => `${l.label} | ${l.url}`).join('\n')
            : '',
          adsTxtContent:
            pubRes.siteConfig.adsTxtContent ||
            (cleanPub
              ? `google.com, ${cleanPub}, DIRECT, f08c47fec0942fa0`
              : ''),
        });
      }

      if (pagesRes?.pages?.length) {
        const activeSlug = selectedPageSlugRef.current;
        const target = pagesRes.pages.find((p: any) => p.slug === activeSlug) || pagesRes.pages[0];
        if (target) {
          setSelectedPageSlug(target.slug);
          setPageForm({
            title: target.title,
            metaDescription: target.meta_description || '',
            category: target.category || 'editorial',
            bodyMarkdown: target.body_markdown || '',
            isPublished: Boolean(target.is_published),
          });
        }
      }

      if (failedReads.length > 0) {
        setBanner((prev) =>
          prev?.type === 'ok'
            ? prev
            : {
                type: 'err',
                text: `Some live data sections failed to refresh (${failedReads.join(', ')}). Previous loaded values were preserved.`,
              }
        );
      }

      const st = statusRes.settings || {};
      if (st.storage) {
        setStoragePolicy({
          maxUploadMb: st.storage.maxUploadMb ?? 25,
          signedUrlTtlSeconds: st.storage.signedUrlTtlSeconds ?? 300,
        });
      }
      if (st.auth_policy) {
        setAuthPolicy((prev) => ({ ...prev, ...st.auth_policy }));
      }
      if (st.smtp) {
        setSmtpForm((prev) => ({
          ...prev,
          host: st.smtp.host || '',
          port: st.smtp.port || 587,
          secure: Boolean(st.smtp.secure),
          requireTls: st.smtp.requireTls !== undefined ? Boolean(st.smtp.requireTls) : !Boolean(st.smtp.secure) && (st.smtp.port || 587) === 587,
          rejectUnauthorized: st.smtp.rejectUnauthorized !== undefined ? Boolean(st.smtp.rejectUnauthorized) : true,
          user: st.smtp.user || '',
          fromEmail: st.smtp.fromEmail || 'noreply@krrglobal.online',
          fromName: st.smtp.fromName || 'KRR Global Platform',
          contactFormEnabled: st.smtp.contactFormEnabled !== undefined ? Boolean(st.smtp.contactFormEnabled) : true,
          contactRecipientEmail: st.smtp.contactRecipientEmail || '',
          replyToDefault: st.smtp.replyToDefault || '',
          sendAutoReply: st.smtp.sendAutoReply !== undefined ? Boolean(st.smtp.sendAutoReply) : true,
          autoReplySubject: st.smtp.autoReplySubject || 'We received your message — KRR Global Support',
          pass: '',
          clearPassword: false,
        }));
      }
      if (st.api) {
        setApiPolicy((prev) => ({
          ...prev,
          publicDomain: st.api.publicDomain || statusRes?.environment?.domain || prev.publicDomain,
          apiBaseUrl: st.api.apiBaseUrl || st.api.apiBasePath || statusRes?.environment?.apiBase || '/api',
          vercelDomains: st.api.vercelDomains || '',
          netlifyDomains: st.api.netlifyDomains || '',
          githubPagesDomains: st.api.githubPagesDomains || '',
          customDomains: st.api.customDomains || '',
          corsOrigins: st.api.corsOrigins || '',
          allowVercelPreviews: st.api.allowVercelPreviews !== undefined ? Boolean(st.api.allowVercelPreviews) : true,
          allowNetlifyPreviews: st.api.allowNetlifyPreviews !== undefined ? Boolean(st.api.allowNetlifyPreviews) : true,
          allowGithubPages: st.api.allowGithubPages !== undefined ? Boolean(st.api.allowGithubPages) : true,
          rateLimitPerMinute: Number(st.api.rateLimitPerMinute || 60),
          maintenanceMode: Boolean(st.api.maintenanceMode),
          maintenanceBanner: st.api.maintenanceBanner || '',
        }));
        setConfiguredSiteDomain(
          st.api.publicDomain || statusRes?.environment?.domain,
          st.api.effectiveApiBaseUrl || st.api.apiBaseUrl || statusRes?.environment?.apiBase
        );
      } else if (statusRes?.environment?.domain) {
        setConfiguredSiteDomain(statusRes.environment.domain, statusRes.environment.apiBase);
      }
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message || 'Unable to load platform infrastructure status.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleTestNeon = async () => {
    setBusyAction('test_neon');
    setBanner(null);
    try {
      const res = await apiClient.post('/infrastructure/database/test', {
        connectionString: customNeonUrl.trim() || undefined,
      });
      setNeonTestResult(res);
      setBanner({
        type: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `Neon PostgreSQL connection verified (${res.version || 'Connected'}) in ${res.latencyMs}ms.`
          : `Neon test failed: ${res.error}`,
      });
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadBackup = async () => {
    setBusyAction('backup');
    setBanner(null);
    try {
      const data = await apiClient.get('/system/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `krr_global_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBanner({
        type: 'ok',
        text: `Backup ${data.backupRecord?.id || ''} stored in live ${String(data.backupRecord?.storageProvider || 'supabase').toUpperCase()} cloud bucket (system-backups).`,
      });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleInitBuckets = async () => {
    setBusyAction('buckets');
    setBanner(null);
    try {
      const res = await apiClient.post('/infrastructure/storage/buckets/init');
      setBanner({
        type: res.errors?.length ? 'err' : 'ok',
        text: `Supabase buckets checked: ${res.created?.length || 0} created, ${res.existing?.length || 0} existing${
          res.errors?.length ? `, errors: ${res.errors.join('; ')}` : '.'
        }`,
      });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestStorage = async () => {
    setBusyAction('test_storage');
    setBanner(null);
    try {
      const res = await apiClient.post('/infrastructure/storage/test');
      setBanner({
        type: 'ok',
        text: `Supabase: ${res.supabase?.connected ? 'Connected' : res.supabase?.error || 'Not configured'} · Cloudinary: ${
          res.cloudinary?.connected ? 'Connected' : res.cloudinary?.error || 'Not configured'
        }`,
      });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadFileTest = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyAction('upload_file');
    setBanner(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('File read failed.'));
        reader.readAsDataURL(file);
      });
      const res = await apiClient.post('/files/upload', {
        originalName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Content: base64,
        entityType: 'infrastructure_upload',
        accessLevel: 'private',
      });
      setBanner({
        type: 'ok',
        text: `File '${res.file.originalFilename}' stored via ${res.file.storageProvider.toUpperCase()} (${res.file.storageBucket}).`,
      });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message || 'Upload rejected by security policy.' });
    } finally {
      setBusyAction(null);
      e.target.value = '';
    }
  };

  const handleAccessFile = async (fileId: string, originalName: string) => {
    try {
      const token = getApiAuthToken();
      const apiBase = getApiBaseUrl();
      const resp = await fetch(`${apiBase}/files/${fileId}/access`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const ctype = resp.headers.get('content-type') || '';
      if (ctype.includes('application/json')) {
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Access denied.');
        if (data.url) {
          window.open(data.url, '_blank', 'noopener,noreferrer');
          return;
        }
      }
      if (!resp.ok) throw new Error('Unable to download file.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = originalName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    try {
      await apiClient.delete(`/files/${fileId}`);
      setBanner({ type: 'ok', text: 'File removed from storage registry.' });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const saveInfraSetting = async (key: string, payload: any, msg: string) => {
    setBusyAction(`save_${key}`);
    setBanner(null);
    try {
      await apiClient.put(`/infrastructure/settings/${key}`, payload);
      if (key === 'api') notifyPublicSiteUpdated();
      setBanner({ type: 'ok', text: msg });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('add_sa');
    setBanner(null);
    try {
      const res = await apiClient.post('/super-admins', newSuperAdmin);
      if (res.activationSent) {
        setActivationNotice({
          title: 'New Platform Super Admin Account Provisioned',
          email: newSuperAdmin.email.trim().toLowerCase(),
          detail: res.emailDelivered
            ? 'Single-use 24-hour activation link sent via SMTP.'
            : 'Single-use 24-hour activation link recorded securely (configure SMTP to deliver email automatically).',
        });
      }
      setNewSuperAdmin({ email: '', fullName: '', designation: 'Platform Super Admin' });
      setBanner({ type: 'ok', text: `Added ${res.superAdmin?.email} to Platform Super Admins.` });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleSuperAdmin = async (sa: any) => {
    const nextStatus = sa.status === 'active' ? 'inactive' : 'active';
    if (nextStatus !== 'active') {
      setSaConfirmPassword('');
      setSaConfirmModal({ action: 'deactivate', sa, payload: { status: nextStatus } });
      return;
    }
    try {
      await apiClient.patch(`/super-admins/${sa.id}`, { status: nextStatus });
      setBanner({ type: 'ok', text: `Super Admin ${sa.email} set to ${nextStatus}.` });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleConfirmSaSecurityAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saConfirmModal) return;
    setBusyAction('sa_security_confirm');
    setBanner(null);
    try {
      if (saConfirmModal.action === 'delete') {
        await apiClient.delete(`/super-admins/${saConfirmModal.sa.id}`, {
          confirmPassword: saConfirmPassword,
        });
        setBanner({ type: 'ok', text: `Removed ${saConfirmModal.sa.email} from Platform Super Admins.` });
      } else if (saConfirmModal.action === 'deactivate') {
        await apiClient.patch(`/super-admins/${saConfirmModal.sa.id}`, {
          status: 'inactive',
          confirmPassword: saConfirmPassword,
        });
        setBanner({ type: 'ok', text: `Deactivated Super Admin ${saConfirmModal.sa.email} and revoked active sessions.` });
      } else if (saConfirmModal.action === 'update') {
        await apiClient.patch(`/super-admins/${saConfirmModal.sa.id}`, {
          ...saConfirmModal.payload,
          confirmPassword: saConfirmPassword,
        });
        setEditingSa(null);
        setBanner({ type: 'ok', text: `Updated Super Admin allowlist record.` });
      }
      setSaConfirmModal(null);
      setSaConfirmPassword('');
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveEditedSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSa) return;
    const emailChanged =
      String(editingSa.email || '').trim().toLowerCase() !==
      String(editingSa.originalEmail || '').trim().toLowerCase();
    if (emailChanged || editingSa.status !== 'active') {
      setSaConfirmPassword('');
      setSaConfirmModal({
        action: 'update',
        sa: editingSa,
        payload: {
          email: editingSa.email,
          fullName: editingSa.full_name,
          designation: editingSa.designation,
          status: editingSa.status,
        },
      });
      return;
    }
    try {
      await apiClient.patch(`/super-admins/${editingSa.id}`, {
        fullName: editingSa.full_name,
        designation: editingSa.designation,
        status: editingSa.status,
      });
      setEditingSa(null);
      setBanner({ type: 'ok', text: `Updated Super Admin ${editingSa.email}.` });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleInitializeInstitution = async (enableStandardPortals = true) => {
    setBusyAction('init_institution');
    setBanner(null);
    try {
      await apiClient.post('/admin/institution/initialize', { enableStandardPortals });
      setBanner({ type: 'ok', text: 'Institution formally initialized for authorized duty-post portal login.' });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveInstitutionalGovernance = async (msg = 'Institutional governance & auth policies updated.') => {
    setBusyAction('save_inst_gov');
    setBanner(null);
    try {
      await apiClient.put('/admin/institution/governance', {
        ...instGov,
        authPolicy,
      });
      setBanner({ type: 'ok', text: msg });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSavePaymentMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('save_pm');
    setBanner(null);
    try {
      if (editingPm) {
        await apiClient.patch(`/admin/payment-methods/${editingPm.id}`, {
          name: editingPm.name,
          providerType: editingPm.provider_type,
          accountName: editingPm.account_name,
          accountNumber: editingPm.account_number,
          ussdCode: editingPm.ussd_code,
          instructions: editingPm.instructions,
          currency: editingPm.currency,
          isEnabled: Boolean(editingPm.is_enabled),
          displayOrder: Number(editingPm.display_order) || 1,
        });
        setEditingPm(null);
        setBanner({ type: 'ok', text: 'Payment method updated across public & school billing.' });
      } else {
        await apiClient.post('/admin/payment-methods', newPm);
        setNewPm({
          code: '',
          name: '',
          providerType: 'custom_gateway',
          accountName: '',
          accountNumber: '',
          ussdCode: '',
          instructions: '',
          currency: 'XAF',
          displayOrder: 10,
        });
        setBanner({ type: 'ok', text: 'New payment channel added and enabled.' });
      }
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleTogglePaymentMethod = async (pm: any) => {
    try {
      await apiClient.patch(`/admin/payment-methods/${pm.id}`, { isEnabled: !pm.is_enabled });
      setBanner({ type: 'ok', text: `${pm.name} ${!pm.is_enabled ? 'enabled' : 'disabled'}.` });
      notifyPublicSiteUpdated();
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleDeletePaymentMethod = async (pm: any) => {
    try {
      await apiClient.delete(`/admin/payment-methods/${pm.id}`);
      setBanner({ type: 'ok', text: `Deleted custom payment method '${pm.name}'.` });
      notifyPublicSiteUpdated();
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleTogglePlanActive = async (pl: any) => {
    try {
      const nextActive = !Boolean(pl.is_active);
      await apiClient.patch(`/admin/saas/plans/${pl.id}`, { isActive: nextActive });
      setBanner({
        type: 'ok',
        text: `${pl.name} is now ${nextActive ? 'LIVE on the public website' : 'hidden from the public website'}.`,
      });
      notifyPublicSiteUpdated();
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleCreateOrUpdatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('save_plan');
    setBanner(null);
    try {
      if (editingPlan) {
        await apiClient.patch(`/admin/saas/plans/${editingPlan.id}`, {
          name: editingPlan.name,
          tagline: editingPlan.tagline,
          targetAudience: editingPlan.target_audience,
          monthlyPrice: Number(editingPlan.monthly_price),
          quarterlyPrice: Number(editingPlan.quarterly_price || Number(editingPlan.monthly_price) * 3),
          annualPrice: Number(editingPlan.annual_price),
          annualDurationDays: Number(editingPlan.annual_duration_days ?? 365),
          trialDays: Number(editingPlan.trial_days ?? 14),
          currency: editingPlan.currency,
          maxStudents: Number(editingPlan.max_students),
          maxStaff: Number(editingPlan.max_staff),
          storageLimitGb: Number(editingPlan.storage_limit_gb),
          features: editingPlan.featuresCsv.split(',').map((s: string) => s.trim()).filter(Boolean),
          isFeatured: Boolean(editingPlan.is_featured),
          isActive: Boolean(editingPlan.is_active),
        });
        setEditingPlan(null);
        setBanner({ type: 'ok', text: 'SaaS subscription plan updated and synced to the live website.' });
      } else {
        await apiClient.post('/admin/saas/plans', {
          code: newPlan.code,
          name: newPlan.name,
          tagline: newPlan.tagline,
          targetAudience: newPlan.targetAudience,
          monthlyPrice: Number(newPlan.monthlyPrice),
          quarterlyPrice: Number(newPlan.quarterlyPrice),
          annualPrice: Number(newPlan.annualPrice),
          annualDurationDays: Number(newPlan.annualDurationDays || 365),
          trialDays: Number(newPlan.trialDays),
          currency: newPlan.currency,
          maxStudents: Number(newPlan.maxStudents),
          maxStaff: Number(newPlan.maxStaff),
          storageLimitGb: Number(newPlan.storageLimitGb),
          features: newPlan.featuresCsv.split(',').map((s) => s.trim()).filter(Boolean),
          isFeatured: newPlan.isFeatured,
          isActive: newPlan.isActive,
        });
        setNewPlan({
          code: '',
          name: '',
          tagline: '',
          targetAudience: '',
          monthlyPrice: '50000',
          quarterlyPrice: '135000',
          annualPrice: '500000',
          annualDurationDays: '365',
          trialDays: '14',
          currency: 'XAF',
          maxStudents: '500',
          maxStaff: '60',
          storageLimitGb: '25',
          featuresCsv: 'Neon Cloud DB, Role-Based Access, Academic Structure Engine',
          isFeatured: false,
          isActive: true,
        });
        setBanner({ type: 'ok', text: 'New SaaS subscription plan published and synced to the live website.' });
      }
      notifyPublicSiteUpdated();
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const generateStrongTempPassword = () => {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const symbols = '!@#$%*';
    const all = upper + lower + digits + symbols;
    const pick = (pool: string) => {
      const arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      return pool[arr[0] % pool.length];
    };
    const chars = [pick(upper), pick(lower), pick(digits), pick(symbols), pick(upper)];
    while (chars.length < 12) chars.push(pick(all));
    // Fisher-Yates shuffle using crypto RNG
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      const j = arr[0] % (i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  };

  const closeTempPasswordModal = () => {
    setTempPasswordModal(null);
    setTempPasswordInput('');
    setTempPasswordSuccess(null);
    setTempPasswordError(null);
    setTempPasswordSendEmail(false);
    setTempPasswordCopied(false);
  };

  const openTempPasswordModal = (sub: any, mode: 'set' | 'approve') => {
    setTempPasswordModal({ mode, sub });
    setTempPasswordInput(mode === 'set' ? generateStrongTempPassword() : '');
    setTempPasswordShow(true);
    setTempPasswordSendEmail(false);
    setTempPasswordCopied(false);
    setTempPasswordError(null);
    setTempPasswordSuccess(null);
  };

  const handleCopyTempPassword = async (value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setTempPasswordCopied(true);
      setTimeout(() => setTempPasswordCopied(false), 2000);
    } catch {
      setTempPasswordCopied(false);
    }
  };

  const handleVerifySubscription = async (
    subId: string,
    decision: 'approve' | 'reject' | 'suspend' | 'expire',
    options?: { tempPassword?: string; sendEmail?: boolean }
  ) => {
    setBusyAction(`sub_${subId}`);
    setBanner(null);
    try {
      const payload: Record<string, any> = {
        decision,
        notes: `${decision.toUpperCase()} verified in Super Admin Control Center.`,
      };
      if (decision === 'approve' && options?.tempPassword) {
        payload.tempPassword = options.tempPassword;
        payload.sendEmail = Boolean(options.sendEmail);
      }
      const res = await apiClient.patch(`/admin/saas/subscriptions/${subId}/verify`, payload);
      if (res.activationSent) {
        setActivationNotice({
          title: `School Tenant Provisioned (${res.provisionedSchoolId})`,
          email: res.subscription?.contact_email || 'school-admin',
          detail: 'Single-use Principal account activation link dispatched securely (no plaintext password exposed).',
        });
      }
      setBanner({
        type: 'ok',
        text: res.tempPasswordSet
          ? `Subscription ${subId} approved and temporary login password set. The school admin must create a new password on first login.`
          : `Subscription ${subId} marked ${res.subscription?.status?.toUpperCase()}.`,
      });
      await loadAll();
      return res;
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
      throw err;
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitTempPasswordModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tempPasswordModal) return;
    setTempPasswordError(null);
    const { mode, sub } = tempPasswordModal;
    const trimmed = tempPasswordInput;

    if (mode === 'set' && trimmed.length < 8) {
      setTempPasswordError('Temporary password must be at least 8 characters with uppercase, lowercase, and numbers.');
      return;
    }
    if (mode === 'approve' && trimmed && trimmed.length < 8) {
      setTempPasswordError('Leave the temporary password blank to send an email activation link, or enter at least 8 characters.');
      return;
    }

    setBusyAction(`temp_pw_${sub.id}`);
    try {
      if (mode === 'approve') {
        const res = await handleVerifySubscription(sub.id, 'approve', {
          tempPassword: trimmed || undefined,
          sendEmail: tempPasswordSendEmail,
        });
        if (trimmed) {
          setTempPasswordSuccess({
            email: sub.contact_email,
            password: trimmed,
            emailDelivered: Boolean(res?.emailDelivered),
            message: `${sub.school_name} is active. Share this temporary password with ${sub.contact_email} — they will be required to enter a new password right after logging in.`,
          });
        } else {
          closeTempPasswordModal();
        }
      } else {
        const res = await apiClient.post(`/admin/saas/subscriptions/${sub.id}/set-temp-password`, {
          tempPassword: trimmed,
          sendEmail: tempPasswordSendEmail,
        });
        setTempPasswordSuccess({
          email: res.userEmail || sub.contact_email,
          password: trimmed,
          emailDelivered: Boolean(res.emailDelivered),
          message: `Temporary password saved for ${sub.school_name}. Previous sessions were signed out, and the user must enter a new personal password immediately after logging in.`,
        });
        setBanner({
          type: 'ok',
          text: `Temporary login password issued for ${sub.school_name} (${res.userEmail || sub.contact_email}).`,
        });
        await loadAll();
      }
    } catch (err: any) {
      setTempPasswordError(err.message || 'Unable to update temporary password.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveReminderConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('save_reminders');
    setBanner(null);
    try {
      const offsetsDays = reminderConfig.offsetsCsv
        .split(',')
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isFinite(n));
      await apiClient.put('/admin/saas/reminder-config', {
        emailEnabled: reminderConfig.enabled,
        offsetsDays,
        maxRetryAttempts: Number(reminderConfig.maxAttempts) || 3,
      });
      setBanner({ type: 'ok', text: 'Subscription reminder schedule saved.' });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunExpirationSweep = async () => {
    setBusyAction('sweep_subs');
    setBanner(null);
    try {
      const res = await apiClient.post('/admin/saas/run-expiration-sweep', {});
      const s = res.summary || res;
      setBanner({
        type: 'ok',
        text: `Expiration sweep completed: ${s.expiredCount || 0} expired, ${s.remindersDispatched || s.remindersSent || 0} reminders dispatched.`,
      });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyApiLicense = async (licenseId: string, decision: 'approve' | 'revoke' | 'suspend') => {
    setBusyAction(`lic_${licenseId}`);
    setBanner(null);
    try {
      await apiClient.patch(`/admin/marketplace/licenses/${licenseId}`, { decision });
      setBanner({ type: 'ok', text: `API license ${licenseId} updated (${decision}).` });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAdminRevokeApiKey = async (keyId: string) => {
    try {
      await apiClient.post(`/admin/marketplace/keys/${keyId}/revoke`, {});
      setBanner({ type: 'ok', text: 'Developer API key revoked immediately.' });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleToggleApiPlanActive = async (plan: any) => {
    try {
      await apiClient.patch(`/admin/marketplace/plans/${plan.id}`, {
        isActive: !plan.is_active,
      });
      setBanner({ type: 'ok', text: `API plan '${plan.name}' ${!plan.is_active ? 'enabled' : 'paused'}.` });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleEditApiPlan = (pl: any) => {
    const parseArr = (raw: any) => {
      if (Array.isArray(raw)) return raw;
      try {
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    };
    setEditingApiPlanId(pl.id);
    setApiPlanForm({
      code: pl.code || '',
      name: pl.name || '',
      frName: pl.fr_name || '',
      description: pl.description || '',
      monthlyPrice: String(pl.monthly_price ?? 0),
      annualPrice: String(pl.annual_price ?? 0),
      currency: pl.currency || 'XAF',
      monthlyQuota: String(pl.monthly_quota ?? 25000),
      rateLimitPerMin: String(pl.rate_limit_per_min ?? 60),
      burstLimit: String(pl.burst_limit ?? pl.rate_limit_per_min ?? 60),
      maxApiKeys: String(pl.max_api_keys ?? 2),
      ipAllowlistEnabled: Boolean(pl.ip_allowlist_enabled),
      openapiAccess: Boolean(pl.openapi_access),
      multiTenantAccess: Boolean(pl.multi_tenant_access),
      prioritySupport: Boolean(pl.priority_support),
      includedProductsCsv: parseArr(pl.included_products_json || pl.includedProducts).join(', '),
      includedScopesCsv: parseArr(pl.included_scopes_json || pl.includedScopes).join(', '),
      requiresApproval: Boolean(pl.requires_approval),
      isActive: Boolean(pl.is_active),
    });
  };

  const handleSaveApiPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('save_api_plan');
    setBanner(null);
    try {
      const payload = {
        code: apiPlanForm.code.trim(),
        name: apiPlanForm.name.trim(),
        frName: apiPlanForm.frName.trim(),
        description: apiPlanForm.description.trim(),
        monthlyPrice: Number(apiPlanForm.monthlyPrice || 0),
        annualPrice: Number(apiPlanForm.annualPrice || 0),
        currency: apiPlanForm.currency || 'XAF',
        monthlyQuota: Number(apiPlanForm.monthlyQuota || 25000),
        rateLimitPerMin: Number(apiPlanForm.rateLimitPerMin || 60),
        burstLimit: Number(apiPlanForm.burstLimit || apiPlanForm.rateLimitPerMin || 60),
        maxApiKeys: Number(apiPlanForm.maxApiKeys || 2),
        ipAllowlistEnabled: apiPlanForm.ipAllowlistEnabled,
        openapiAccess: apiPlanForm.openapiAccess,
        multiTenantAccess: apiPlanForm.multiTenantAccess,
        prioritySupport: apiPlanForm.prioritySupport,
        includedProducts: apiPlanForm.includedProductsCsv.split(',').map((s) => s.trim()).filter(Boolean),
        includedScopes: apiPlanForm.includedScopesCsv.split(',').map((s) => s.trim()).filter(Boolean),
        requiresApproval: apiPlanForm.requiresApproval,
        isActive: apiPlanForm.isActive,
      };
      if (editingApiPlanId) {
        await apiClient.patch(`/admin/marketplace/plans/${editingApiPlanId}`, payload);
        setBanner({ type: 'ok', text: `API plan '${payload.name}' updated in Neon PostgreSQL.` });
      } else {
        await apiClient.post('/admin/marketplace/plans', payload);
        setBanner({ type: 'ok', text: `New API plan '${payload.name}' created and published live.` });
      }
      setEditingApiPlanId(null);
      setApiPlanForm(defaultApiPlanForm);
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleCurrency = async (cur: any) => {
    try {
      await apiClient.put(`/admin/governance/currencies/${cur.code}`, {
        isActive: !cur.is_active,
      });
      setBanner({ type: 'ok', text: `Currency ${cur.code} ${!cur.is_active ? 'enabled' : 'disabled'}.` });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleSaveExchangeRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('save_fx');
    try {
      await apiClient.post('/admin/governance/exchange-rates', fxForm);
      setBanner({ type: 'ok', text: `Saved FX rate: 1 ${fxForm.baseCurrency} = ${fxForm.rate} ${fxForm.targetCurrency}.` });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSchoolPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSchoolPolicy) return;
    setBusyAction('save_school_policy');
    try {
      await apiClient.patch(`/admin/governance/schools/${editingSchoolPolicy.id}/policy`, {
        country: editingSchoolPolicy.country,
        region: editingSchoolPolicy.region,
        division: editingSchoolPolicy.division,
        defaultLanguage: editingSchoolPolicy.default_language,
        reportCardLanguageMode: editingSchoolPolicy.report_card_language_mode,
        defaultCurrency: editingSchoolPolicy.default_currency,
        currencyDisplayFormat: editingSchoolPolicy.currency_display_format,
        decimalPrecision: Number(editingSchoolPolicy.decimal_precision ?? 0),
        multiCurrencyEnabled: Boolean(editingSchoolPolicy.multi_currency_enabled),
        locale: editingSchoolPolicy.locale,
      });
      setBanner({ type: 'ok', text: `Updated language & currency policy for ${editingSchoolPolicy.name}. Historical invoices remain untouched.` });
      setEditingSchoolPolicy(null);
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSiteConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteConfig) return;
    setBusyAction('save_cms_site');
    setBanner(null);
    try {
      const parsedLinks =
        typeof siteConfig.footerLinksDraft === 'string'
          ? siteConfig.footerLinksDraft
              .split('\n')
              .map((line: string) => {
                const idx = line.indexOf('|');
                if (idx === -1) return { label: line.trim(), url: '' };
                return { label: line.slice(0, idx).trim(), url: line.slice(idx + 1).trim() };
              })
              .filter((l: { label: string; url: string }) => l.label && l.url)
          : siteConfig.footerLinks;
      const { footerLinksDraft: _unusedDraft, ...sitePayload } = siteConfig;
      const res = await apiClient.put('/admin/cms/site', { ...sitePayload, footerLinks: parsedLinks });
      if (res?.siteConfig) {
        setSiteConfig({
          ...res.siteConfig,
          footerLinksDraft: Array.isArray(res.siteConfig.footerLinks)
            ? res.siteConfig.footerLinks.map((l: any) => `${l.label} | ${l.url}`).join('\n')
            : '',
        });
      }
      notifyPublicSiteUpdated();
      setBanner({ type: 'ok', text: 'Public site branding, live contact details, SEO meta & AdSense settings saved to Neon PostgreSQL and published live.' });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveQuickPaymentMethod = async (pmId: string, label: string) => {
    const draft = pmDrafts[pmId];
    if (!draft) return;
    setBusyAction(`save_pm_${pmId}`);
    setBanner(null);
    try {
      await apiClient.patch(`/admin/payment-methods/${pmId}`, draft);
      notifyPublicSiteUpdated();
      setBanner({ type: 'ok', text: `Updated ${label} merchant contact details in Neon PostgreSQL across Pricing, Parent Portal & Subscriptions.` });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('save_page');
    setBanner(null);
    try {
      await apiClient.put(`/admin/cms/pages/${selectedPageSlug}`, pageForm);
      notifyPublicSiteUpdated();
      setBanner({
        type: 'ok',
        text: pageForm.isPublished
          ? `Public page '/${selectedPageSlug}' saved to Neon PostgreSQL and published live.`
          : `Public page '/${selectedPageSlug}' saved as draft (hidden from public site).`,
      });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadArticleCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setArticleUploadingCover(true);
    setBanner(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('Cover image read failed.'));
        reader.readAsDataURL(file);
      });
      const res = await apiClient.post('/admin/cms/media/upload', {
        originalName: file.name,
        mimeType: file.type || 'image/jpeg',
        base64Content: base64,
        entityType: 'cms_article_cover',
      });
      setNewArticle((prev) => ({ ...prev, coverImageUrl: res.url }));
      setBanner({
        type: 'ok',
        text: `Cover image uploaded to live ${String(res.file?.storageProvider || 'cloud').toUpperCase()} (${res.file?.storageBucket || 'school-media'}).`,
      });
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message || 'Cloud cover image upload failed.' });
    } finally {
      setArticleUploadingCover(false);
      e.target.value = '';
    }
  };

  const resetArticleForm = () => {
    setEditingArticleId(null);
    setNewArticle({
      title: '',
      category: 'School Governance',
      summary: '',
      contentBody: '',
      readMinutes: '5',
      coverImageUrl: '',
      isPublished: true,
    });
  };

  const handleEditArticle = (art: any) => {
    setEditingArticleId(art.id);
    setNewArticle({
      title: art.title || '',
      category: art.category || 'School Governance',
      summary: art.summary || '',
      contentBody: art.content_body || '',
      readMinutes: String(art.read_minutes || 5),
      coverImageUrl: art.cover_image_url || '',
      isPublished: Boolean(art.is_published),
    });
  };

  const handleToggleArticlePublish = async (art: any) => {
    setBusyAction(`toggle_art_${art.id}`);
    setBanner(null);
    try {
      const nextPublished = !Boolean(art.is_published);
      await apiClient.put(`/admin/cms/articles/${art.id}`, {
        isPublished: nextPublished,
        republish: nextPublished,
      });
      notifyPublicSiteUpdated();
      setBanner({
        type: 'ok',
        text: nextPublished
          ? `Article '${art.title}' republished live to Public Site & Sitemap.`
          : `Article '${art.title}' unpublished and saved as draft in Neon PostgreSQL.`,
      });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublishArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('save_article');
    setBanner(null);
    try {
      const payload = {
        title: newArticle.title,
        category: newArticle.category,
        summary: newArticle.summary,
        contentBody: newArticle.contentBody,
        readMinutes: Number(newArticle.readMinutes) || 5,
        coverImageUrl: newArticle.coverImageUrl || undefined,
        isPublished: newArticle.isPublished,
        ...(editingArticleId ? { republish: newArticle.isPublished } : {}),
      };
      if (editingArticleId) {
        await apiClient.put(`/admin/cms/articles/${editingArticleId}`, payload);
      } else {
        await apiClient.post('/admin/cms/articles', payload);
      }
      resetArticleForm();
      notifyPublicSiteUpdated();
      setBanner({
        type: 'ok',
        text: editingArticleId
          ? newArticle.isPublished
            ? 'Article updated and republished live to Neon PostgreSQL, Public Site & Sitemap.'
            : 'Article updated and saved as draft in Neon PostgreSQL.'
          : newArticle.isPublished
            ? 'New editorial resource article published live to Neon PostgreSQL, Public Site & Sitemap.'
            : 'New editorial resource article saved as draft in Neon PostgreSQL.',
      });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteArticle = async (id: string) => {
    try {
      await apiClient.delete(`/admin/cms/articles/${id}`);
      if (editingArticleId === id) resetArticleForm();
      notifyPublicSiteUpdated();
      setBanner({ type: 'ok', text: 'Article deleted from Neon PostgreSQL and removed from live site.' });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleUpdateInquiryStatus = async (id: string, status: 'new' | 'reviewed' | 'resolved') => {
    try {
      await apiClient.patch(`/admin/cms/inquiries/${id}`, { status });
      await loadAll();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const dbDiag = statusData?.database || {};
  const supaDiag = statusData?.supabase || {};
  const cloudDiag = statusData?.cloudinary || {};
  const smtpDiag = statusData?.smtp || {};

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-blue-700">
            KRR Global Platform · Production Infrastructure & SaaS Governance
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">
            Cloud, Neon DB, Payment Channels & Public CMS
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live Domain:{' '}
            <span className="font-mono text-slate-700">
              {statusData?.environment?.domain || siteConfig?.domain || apiPolicy.publicDomain || 'https://krrglobal.online'}
            </span>{' '}
            · API:{' '}
            <span className="font-mono text-slate-700">
              {statusData?.environment?.apiBase || apiPolicy.apiBaseUrl || '/api'}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Live Status</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadBackup}
            disabled={busyAction === 'backup'}
            className="px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{busyAction === 'backup' ? 'Exporting...' : 'Create Cloud Backup'}</span>
          </button>
        </div>
      </div>

      {/* Tab Strip */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Single-use activation dispatch banner (zero plaintext credentials) */}
      {activationNotice && (
        <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-xl space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
              <KeyRound className="w-4 h-4 text-emerald-700" />
              <span>{activationNotice.title} — Single-Use Activation Link</span>
            </div>
            <button type="button" onClick={() => setActivationNotice(null)} className="text-xs font-bold text-emerald-800">
              Dismiss
            </button>
          </div>
          <p className="text-xs text-emerald-900">
            Account: <strong className="font-mono">{activationNotice.email}</strong> · {activationNotice.detail}
          </p>
        </div>
      )}

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'ok' ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="font-bold ml-3">
            ✕
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB: PERMANENT ENCRYPTED INTEGRATIONS & LIVE DIAGNOSTICS */}
      {/* ===================================================================== */}
      {tab === 'integrations' && <SystemConfigPanel />}

      {/* ===================================================================== */}
      {/* TAB 1: INFRASTRUCTURE OVERVIEW */}
      {/* ===================================================================== */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Neon DB */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">Primary Database</span>
                <Database className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-sm font-bold text-slate-900">
                Neon PostgreSQL
              </div>
              <div className="text-[11px] text-slate-500">
                {dbDiag.neonConnected
                  ? dbDiag.postgresVersion || 'Connected via SSL Pool'
                  : dbDiag.neonConfigured
                  ? 'Neon URL configured — check connection'
                  : 'Set DATABASE_URL=postgresql://... on Vercel/Server for Neon'}
              </div>
              <button
                type="button"
                onClick={handleTestNeon}
                className="text-[11px] font-semibold text-blue-700 hover:underline pt-1"
              >
                Test Neon Connection →
              </button>
            </div>

            {/* Supabase Storage */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">Supabase Storage</span>
                <HardDrive className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-sm font-bold text-slate-900">
                {supaDiag.connected
                  ? `${supaDiag.bucketsFound?.length || 0} Buckets Active`
                  : supaDiag.configured
                  ? 'Configured (Check Auth)'
                  : 'Local Preview Fallback'}
              </div>
              <div className="text-[11px] text-slate-500">
                {supaDiag.configured
                  ? `${supaDiag.projectHost} (${supaDiag.missingBuckets?.length || 0} missing)`
                  : 'Set SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY for 13 cloud buckets'}
              </div>
              <button
                type="button"
                onClick={handleTestStorage}
                className="text-[11px] font-semibold text-blue-700 hover:underline pt-1"
              >
                Verify Storage Providers →
              </button>
            </div>

            {/* Cloudinary */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">Cloudinary Media CDN</span>
                <Cloud className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-sm font-bold text-slate-900">
                {cloudDiag.connected ? 'Connected' : cloudDiag.configured ? 'Configured' : 'Fallback Mode'}
              </div>
              <div className="text-[11px] text-slate-500">
                {cloudDiag.configured ? `Cloud: ${cloudDiag.cloudName}` : 'Set CLOUDINARY_CLOUD_NAME, API_KEY & API_SECRET'}
              </div>
            </div>

            {/* SMTP */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">Transactional SMTP</span>
                <Mail className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-sm font-bold text-slate-900">
                {smtpDiag.connected ? 'SMTP Verified' : smtpDiag.configured ? 'Configured' : 'Not Configured'}
              </div>
              <div className="text-[11px] text-slate-500">
                {smtpDiag.configured ? `${smtpDiag.host}:${smtpDiag.port}` : 'Configure in SMTP tab or env vars'}
              </div>
              <button
                type="button"
                onClick={() => setTab('smtp')}
                className="text-[11px] font-semibold text-blue-700 hover:underline pt-1"
              >
                Configure SMTP →
              </button>
            </div>
          </div>

          {/* Environment Summary & Active Payment/SuperAdmin snapshot */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Active Platform Summary</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="text-slate-500">Production Domain</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5 truncate" title={statusData?.environment?.domain || siteConfig?.domain || apiPolicy.publicDomain || 'https://krrglobal.online'}>
                    {statusData?.environment?.domain || siteConfig?.domain || apiPolicy.publicDomain || 'https://krrglobal.online'}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="text-slate-500">Active Super Admins</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {superAdmins.filter((s) => s.status === 'active').length} Developer Emails
                  </div>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="text-slate-500">Payment Channels</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {paymentMethods.filter((p) => p.is_enabled).map((p) => p.code.toUpperCase()).join(', ') || 'None'}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="text-slate-500">SaaS Pending Review</div>
                  <div className="font-bold text-amber-700 mt-0.5">
                    {subscriptions.filter((s) => s.status === 'pending_verification').length} Pending MoMo/OM
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Production Readiness Summary</h2>
              <p className="text-xs text-slate-600">
                Real-time verification of environment secrets without exposing plaintext keys.
              </p>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                  <div className="text-emerald-700 font-semibold">Configured</div>
                  <div className="text-lg font-extrabold text-emerald-900 tabular-nums">
                    {secretsAudit.summary?.configured ?? 0}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                  <div className="text-amber-700 font-semibold">Preview Fallback</div>
                  <div className="text-lg font-extrabold text-amber-900 tabular-nums">
                    {secretsAudit.summary?.previewFallback ?? 0}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200">
                  <div className="text-rose-700 font-semibold">Missing</div>
                  <div className="text-lg font-extrabold text-rose-900 tabular-nums">
                    {secretsAudit.summary?.missing ?? 0}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Real-Life Environment Variables & Secrets Audit Console */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-blue-700" />
                  <span>Runtime Environment Variables & Secrets Audit Console</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Masked fingerprint & production enforcement check for Vercel / Node / Neon / Supabase / Cloudinary / SMTP / API Marketplace keys.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4">Environment Variable</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Masked Preview</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {secretsAudit.secrets.map((sec) => (
                    <tr key={sec.envVar}>
                      <td className="py-2.5 px-4">
                        <div className="font-mono font-bold text-slate-900">{sec.envVar}</div>
                        <div className="text-[11px] text-slate-500">{sec.serviceName || sec.label}</div>
                      </td>
                      <td className="py-2.5 px-4 uppercase text-[11px] text-slate-600">{sec.category}</td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700">{sec.maskedPreview || '—'}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded border ${
                            sec.status === 'configured'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : sec.status === 'preview_fallback'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {String(sec.status).replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 max-w-xs">{sec.rotationHint || sec.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: NEON POSTGRESQL DATABASE */}
      {/* ===================================================================== */}
      {tab === 'database' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Neon Serverless PostgreSQL Connection</h2>
              <p className="text-xs text-slate-600">
                This platform operates exclusively on Neon PostgreSQL with Supabase Storage, Cloudinary media delivery, and SMTP email. Test live connectivity below against your server <span className="font-mono">DATABASE_URL</span> or a custom Neon connection string.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Neon Connection String (optional — defaults to server DATABASE_URL)
                </label>
                <input
                  type="password"
                  value={customNeonUrl}
                  onChange={(e) => setCustomNeonUrl(e.target.value)}
                  placeholder="postgresql://neondb_owner:...@ep-xxx.neon.tech/neondb?sslmode=require"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleTestNeon}
                  disabled={busyAction === 'test_neon'}
                  className="px-4 py-2 text-xs font-bold bg-blue-700 hover:bg-blue-800 text-white rounded-lg"
                >
                  {busyAction === 'test_neon' ? 'Testing...' : 'Test Neon Connection'}
                </button>
              </div>
              {neonTestResult && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  Status: <strong>{neonTestResult.ok || neonTestResult.connected ? 'Connected' : 'Failed'}</strong> · Latency: {neonTestResult.latencyMs}ms
                  {neonTestResult.error && <div className="text-rose-700 mt-1">{neonTestResult.error}</div>}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Live Schema Table Row Counts</h2>
              <div className="max-h-72 overflow-y-auto grid grid-cols-2 gap-1.5 text-xs">
                {Object.entries(dbDiag.tableCounts || {}).map(([tbl, count]) => (
                  <div key={tbl} className="flex items-center justify-between px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded">
                    <span className="font-mono text-slate-700 truncate">{tbl}</span>
                    <span className="font-bold text-slate-900 tabular-nums">{String(count)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Cloud Backups */}
          <div className="grid grid-cols-1 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Verified Cloud Backups</h3>
              <div className="space-y-2 text-xs">
                {(statusData?.cloudBackups || []).length === 0 && (
                  <p className="text-slate-500">Click "Create Cloud Backup" above to generate a SHA-256 verified snapshot.</p>
                )}
                {(statusData?.cloudBackups || []).map((b: any) => (
                  <div key={b.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                    <div className="min-w-0 pr-2">
                      <div className="font-semibold text-slate-900 truncate">{b.id} ({b.storage_provider})</div>
                      <div className="text-[11px] text-slate-500 font-mono truncate">SHA256: {String(b.checksum_sha256).slice(0, 16)}...</div>
                    </div>
                    <span className="text-[11px] tabular-nums text-slate-600 shrink-0">{Math.round((b.size_bytes || 0) / 1024)} KB</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: CLOUD STORAGE & FILE REGISTRY */}
      {/* ===================================================================== */}
      {tab === 'storage' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Organized Supabase Storage Buckets (13)</h2>
                  <p className="text-xs text-slate-500">Private documents use signed time-limited URLs; media images optimize through Cloudinary.</p>
                </div>
                <button
                  type="button"
                  onClick={handleInitBuckets}
                  disabled={busyAction === 'buckets'}
                  className="px-3 py-1.5 text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg"
                >
                  {busyAction === 'buckets' ? 'Provisioning...' : 'Provision Missing Buckets'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {(supaDiag.configuredBuckets || []).map((b: any) => {
                  const isMissing = (supaDiag.missingBuckets || []).includes(b.name);
                  return (
                    <div key={b.name} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between">
                      <div className="min-w-0 pr-2">
                        <div className="font-mono font-bold text-slate-900 truncate">{b.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">{b.purpose}</div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                          !supaDiag.connected
                            ? 'bg-slate-200 text-slate-700'
                            : isMissing
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {!supaDiag.connected ? (b.public ? 'Public' : 'Private') : isMissing ? 'Missing' : 'Ready'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Test Unified Cloud Upload</h3>
                <p className="text-xs text-slate-500">
                  Images automatically route to Cloudinary; PDFs, Word, Excel, PowerPoint, and scans route to Supabase buckets. Executable binaries are blocked.
                </p>
                <label className="w-full py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-2 cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span>{busyAction === 'upload_file' ? 'Uploading...' : 'Select File to Upload'}</span>
                  <input type="file" onChange={handleUploadFileTest} className="hidden" />
                </label>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Storage Security Policy</h3>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Max Upload Size (MB)</label>
                  <input
                    type="number"
                    value={storagePolicy.maxUploadMb}
                    onChange={(e) => setStoragePolicy({ ...storagePolicy, maxUploadMb: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Signed URL TTL (Seconds)</label>
                  <input
                    type="number"
                    value={storagePolicy.signedUrlTtlSeconds}
                    onChange={(e) => setStoragePolicy({ ...storagePolicy, signedUrlTtlSeconds: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => saveInfraSetting('storage', storagePolicy, 'Storage retention & signed URL policy saved.')}
                  className="w-full py-2 bg-blue-700 text-white text-xs font-bold rounded-lg"
                >
                  Save Storage Policy
                </button>
              </div>
            </div>
          </div>

          {/* Files Registry */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Active Cloud File Registry ({files.length})</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3">File Name</th>
                    <th className="py-2.5 px-3">Provider / Bucket</th>
                    <th className="py-2.5 px-3">MIME</th>
                    <th className="py-2.5 px-3 text-right">Size</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {files.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500">
                        No files stored in registry yet.
                      </td>
                    </tr>
                  )}
                  {files.map((f) => (
                    <tr key={f.id}>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{f.original_filename}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">
                        {f.storage_provider} / {f.storage_bucket}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500">{f.mime_type}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{Math.round((f.file_size || 0) / 1024)} KB</td>
                      <td className="py-2.5 px-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => handleAccessFile(f.id, f.original_filename)}
                          className="inline-flex items-center gap-1 px-2 py-1 border border-slate-200 rounded text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Open</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteFile(f.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 border border-rose-200 rounded text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: INSTITUTIONAL GOVERNANCE, AUTH POLICIES & SUPER ADMIN ALLOWLIST */}
      {/* ===================================================================== */}
      {tab === 'auth' && (
        <div className="space-y-6">
          {/* Section A: Institutional Initialization & Portal Branding Control */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  A. Institutional Governance & Portal Initialization Control
                </h2>
                <p className="text-xs text-slate-500">
                  Control institutional readiness state, welcome portal copy, portal access mode, and admission support contacts.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded ${
                    instGov.isInitialized
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {instGov.isInitialized ? 'Institution Initialized' : 'Setup Pending (Locked)'}
                </span>
                {!instGov.isInitialized && (
                  <button
                    type="button"
                    disabled={busyAction === 'init_institution'}
                    onClick={() => handleInitializeInstitution(true)}
                    className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg"
                  >
                    Initialize Institution Now
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Portal Welcome Heading</label>
                <input
                  type="text"
                  value={instGov.welcomeTitle}
                  onChange={(e) => setInstGov({ ...instGov, welcomeTitle: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Admission Contact Email</label>
                <input
                  type="email"
                  value={instGov.admissionContactEmail}
                  onChange={(e) => setInstGov({ ...instGov, admissionContactEmail: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Admission Contact Phone</label>
                <input
                  type="text"
                  value={instGov.admissionContactPhone}
                  onChange={(e) => setInstGov({ ...instGov, admissionContactPhone: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Portal Subtitle / Instruction Copy</label>
                <input
                  type="text"
                  value={instGov.welcomeSubtitle}
                  onChange={(e) => setInstGov({ ...instGov, welcomeSubtitle: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Portal Access Mode</label>
                <select
                  value={instGov.portalAccessMode}
                  onChange={(e) => setInstGov({ ...instGov, portalAccessMode: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="centralized_rbac">Centralized + Direct URL Routing</option>
                  <option value="centralized_only">Centralized /login Entry Only</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={instGov.isInitialized}
                  onChange={(e) => setInstGov({ ...instGov, isInitialized: e.target.checked })}
                />
                Allow ordinary duty-post logins (Institution Initialized)
              </label>
              <button
                type="button"
                disabled={busyAction === 'save_inst_gov'}
                onClick={() => handleSaveInstitutionalGovernance('Institutional portal & governance settings saved.')}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg"
              >
                Save Institutional Governance
              </button>
            </div>
          </div>

          {/* Section B: Platform Super Admin Access Control */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200">
                <h2 className="text-sm font-bold text-slate-900">B. Super Admin Access Control Allowlist</h2>
                <p className="text-xs text-slate-500">
                  Restricted developer emails permitted to authenticate as Platform Super Admin. Sensitive mutations require password confirmation and protect the final active Super Admin.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Email & Verification</th>
                      <th className="py-2.5 px-3">Name & Designation</th>
                      <th className="py-2.5 px-3">Last Login</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {superAdmins.map((sa) => (
                      <tr key={sa.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-semibold text-slate-900">{sa.email}</div>
                          <div className="text-[10px] text-slate-500">
                            {sa.email_verified ? 'Verified' : 'Unverified'} ·{' '}
                            {sa.has_user_account ? 'Account Ready' : 'Pending Claim'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-800">{sa.full_name}</div>
                          <div className="text-[11px] text-slate-500">{sa.designation}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 tabular-nums">
                          {sa.last_login_at ? sa.last_login_at.slice(0, 16).replace('T', ' ') : 'Never'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded ${
                              sa.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {sa.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setEditingSa({ ...sa, originalEmail: sa.email })}
                            className="px-2 py-1 text-[11px] font-semibold border border-slate-200 rounded hover:bg-slate-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleSuperAdmin(sa)}
                            className="px-2 py-1 text-[11px] font-semibold border border-slate-200 rounded hover:bg-slate-50"
                          >
                            {sa.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSaConfirmPassword('');
                              setSaConfirmModal({ action: 'delete', sa });
                            }}
                            className="px-2 py-1 text-[11px] font-semibold border border-rose-200 text-rose-700 rounded hover:bg-rose-50"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {editingSa && (
                <form
                  onSubmit={handleSaveEditedSuperAdmin}
                  className="p-4 bg-slate-50 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end text-xs"
                >
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      required
                      value={editingSa.email}
                      onChange={(e) => setEditingSa({ ...editingSa, email: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={editingSa.full_name}
                      onChange={(e) => setEditingSa({ ...editingSa, full_name: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Designation</label>
                    <input
                      type="text"
                      value={editingSa.designation || ''}
                      onChange={(e) => setEditingSa({ ...editingSa, designation: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div className="flex gap-1.5">
                    <button type="submit" className="px-3 py-1.5 bg-blue-700 text-white font-semibold rounded">
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingSa(null)}
                      className="px-3 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="space-y-5">
              <form onSubmit={handleAddSuperAdmin} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Authorize New Super Admin Email</h3>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={newSuperAdmin.email}
                    onChange={(e) => setNewSuperAdmin({ ...newSuperAdmin, email: e.target.value })}
                    placeholder="developer@krrglobal.online"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={newSuperAdmin.fullName}
                    onChange={(e) => setNewSuperAdmin({ ...newSuperAdmin, fullName: e.target.value })}
                    placeholder="Platform Lead"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Designation</label>
                  <input
                    type="text"
                    value={newSuperAdmin.designation}
                    onChange={(e) => setNewSuperAdmin({ ...newSuperAdmin, designation: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busyAction === 'add_sa'}
                  className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg"
                >
                  {busyAction === 'add_sa' ? 'Provisioning...' : 'Add Super Admin'}
                </button>
              </form>
            </div>
          </div>

          {/* Section E & F: Parent Registration Governance & Security Policies */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">E. Parent & Guardian Registration Settings</h3>
              <label className="flex items-center justify-between text-slate-700">
                <span>Allow Public Parent Self-Registration</span>
                <input
                  type="checkbox"
                  checked={authPolicy.allowSelfRegistration}
                  onChange={(e) => setAuthPolicy({ ...authPolicy, allowSelfRegistration: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-slate-700">
                <span>Require Email Verification Before Sign-In</span>
                <input
                  type="checkbox"
                  checked={authPolicy.requireEmailVerification}
                  onChange={(e) => setAuthPolicy({ ...authPolicy, requireEmailVerification: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-slate-700">
                <span>Require Manual Admin Approval for Registered Parents</span>
                <input
                  type="checkbox"
                  checked={authPolicy.requireManualParentApproval}
                  onChange={(e) => setAuthPolicy({ ...authPolicy, requireManualParentApproval: e.target.checked })}
                />
              </label>

              <div className="pt-2 border-t border-slate-100">
                <div className="font-semibold text-slate-700 mb-2">Mandatory Parent Registration Fields</div>
                <div className="flex flex-wrap gap-3">
                  {[
                    { key: 'fullName', label: 'Full Name' },
                    { key: 'email', label: 'Email' },
                    { key: 'phone', label: 'Phone' },
                    { key: 'occupation', label: 'Occupation' },
                    { key: 'address', label: 'Address' },
                    { key: 'admissionNumber', label: 'Child Admission #' },
                    { key: 'dateOfBirth', label: 'Child DOB' },
                  ].map((fld) => {
                    const checked = authPolicy.parentRequiredFields.includes(fld.key);
                    const locked = fld.key === 'fullName' || fld.key === 'email';
                    return (
                      <label key={fld.key} className="inline-flex items-center gap-1.5 text-slate-700">
                        <input
                          type="checkbox"
                          disabled={locked}
                          checked={locked || checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? Array.from(new Set([...authPolicy.parentRequiredFields, fld.key]))
                              : authPolicy.parentRequiredFields.filter((f) => f !== fld.key);
                            setAuthPolicy({ ...authPolicy, parentRequiredFields: next });
                          }}
                        />
                        {fld.label}
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">F. Authentication & Security Policy</h3>
              <label className="flex items-center justify-between text-slate-700">
                <span>Require Uppercase, Lowercase & Numeric Digit</span>
                <input
                  type="checkbox"
                  checked={authPolicy.requireMixedCaseAndDigit}
                  onChange={(e) => setAuthPolicy({ ...authPolicy, requireMixedCaseAndDigit: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between text-slate-700">
                <span>Require Special Character in Passwords</span>
                <input
                  type="checkbox"
                  checked={authPolicy.requireSpecialChar}
                  onChange={(e) => setAuthPolicy({ ...authPolicy, requireSpecialChar: e.target.checked })}
                />
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Min Password Len</label>
                  <input
                    type="number"
                    min={6}
                    value={authPolicy.minPasswordLength}
                    onChange={(e) => setAuthPolicy({ ...authPolicy, minPasswordLength: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Max Failed Logins</label>
                  <input
                    type="number"
                    min={3}
                    value={authPolicy.maxLoginAttempts}
                    onChange={(e) => setAuthPolicy({ ...authPolicy, maxLoginAttempts: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Lockout (Mins)</label>
                  <input
                    type="number"
                    min={1}
                    value={authPolicy.lockoutMinutes}
                    onChange={(e) => setAuthPolicy({ ...authPolicy, lockoutMinutes: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Session TTL (Hrs)</label>
                  <input
                    type="number"
                    min={1}
                    value={authPolicy.sessionExpiryHours}
                    onChange={(e) => setAuthPolicy({ ...authPolicy, sessionExpiryHours: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Reset TTL (Mins)</label>
                  <input
                    type="number"
                    min={5}
                    value={authPolicy.resetTokenExpiryMinutes}
                    onChange={(e) => setAuthPolicy({ ...authPolicy, resetTokenExpiryMinutes: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Activation TTL (Hrs)</label>
                  <input
                    type="number"
                    min={1}
                    value={authPolicy.activationTokenExpiryHours}
                    onChange={(e) => setAuthPolicy({ ...authPolicy, activationTokenExpiryHours: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded"
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={busyAction === 'save_inst_gov'}
                onClick={() => handleSaveInstitutionalGovernance('Parent registration & authentication security policy saved.')}
                className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg"
              >
                Save Registration & Security Policies
              </button>
            </div>
          </div>

          {/* Section G: Bilingual Notification Templates (EN & FR) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">G. Email & Authentication Notification Templates</h3>
                <p className="text-xs text-slate-500">
                  Configure English & French email subjects and bodies. Available variables:{' '}
                  <span className="font-mono text-slate-700">{'{{schoolName}} {{displayName}} {{activationUrl}} {{resetUrl}} {{verificationUrl}}'}</span>
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(['en', 'fr'] as const).map((lng) => (
                  <button
                    key={lng}
                    type="button"
                    onClick={() => setTemplateLangTab(lng)}
                    className={`px-3 py-1 rounded border font-semibold uppercase ${
                      templateLangTab === lng
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {lng === 'en' ? 'English (EN)' : 'Français (FR)'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { key: 'activation', title: 'Account Activation Template' },
                { key: 'password_reset', title: 'Password Recovery Template' },
                { key: 'parent_verification', title: 'Parent Email Verification Template' },
              ].map((tplMeta) => {
                const tplVal = instGov.emailTemplates?.[tplMeta.key]?.[templateLangTab] || { subject: '', body: '' };
                return (
                  <div key={tplMeta.key} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <div className="font-bold text-slate-900">{tplMeta.title}</div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Subject ({templateLangTab.toUpperCase()})</label>
                      <input
                        type="text"
                        value={tplVal.subject || ''}
                        onChange={(e) =>
                          setInstGov((prev) => ({
                            ...prev,
                            emailTemplates: {
                              ...prev.emailTemplates,
                              [tplMeta.key]: {
                                ...(prev.emailTemplates?.[tplMeta.key] || { en: { subject: '', body: '' }, fr: { subject: '', body: '' } }),
                                [templateLangTab]: { ...tplVal, subject: e.target.value },
                              },
                            },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Body ({templateLangTab.toUpperCase()})</label>
                      <textarea
                        rows={4}
                        value={tplVal.body || ''}
                        onChange={(e) =>
                          setInstGov((prev) => ({
                            ...prev,
                            emailTemplates: {
                              ...prev.emailTemplates,
                              [tplMeta.key]: {
                                ...(prev.emailTemplates?.[tplMeta.key] || { en: { subject: '', body: '' }, fr: { subject: '', body: '' } }),
                                [templateLangTab]: { ...tplVal, body: e.target.value },
                              },
                            },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono text-[11px]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTab('smtp')}
                className="px-3.5 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold hover:bg-slate-50"
              >
                Open SMTP Delivery Settings →
              </button>
              <button
                type="button"
                disabled={busyAction === 'save_inst_gov'}
                onClick={() => handleSaveInstitutionalGovernance('Bilingual email notification templates saved.')}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-lg"
              >
                Save Notification Templates
              </button>
            </div>
          </div>

          {/* Security Audit Logs & Failed Auth Telemetry */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Security & Privilege Audit Log</h3>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {securityLogs.auditLogs.length} Governance Events · {securityLogs.loginHistory.length} Auth Attempts
              </span>
            </div>
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Timestamp</th>
                    <th className="py-2 px-3">Action</th>
                    <th className="py-2 px-3">Actor</th>
                    <th className="py-2 px-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {securityLogs.auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                        {log.timestamp?.slice(0, 19).replace('T', ' ')}
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-slate-800">{log.action}</td>
                      <td className="py-2 px-3 text-slate-700">{log.actor_email || log.actor_name}</td>
                      <td className="py-2 px-3 text-slate-600">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Password Confirmation Modal for Sensitive Super Admin Allowlist Changes */}
          {saConfirmModal && (
            <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
              <form
                onSubmit={handleConfirmSaSecurityAction}
                className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <h3 className="text-sm font-bold text-slate-900">Confirm Super Admin Security Action</h3>
                  <button
                    type="button"
                    onClick={() => setSaConfirmModal(null)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Cancel
                  </button>
                </div>
                <p className="text-xs text-slate-600">
                  {saConfirmModal.action === 'delete'
                    ? `You are permanently removing ${saConfirmModal.sa.email} from the Super Admin allowlist and revoking all active sessions.`
                    : saConfirmModal.action === 'deactivate'
                    ? `You are deactivating ${saConfirmModal.sa.email} and revoking active sessions.`
                    : `You are modifying protected allowlist fields for ${saConfirmModal.sa.email}.`}{' '}
                  Enter your current password to confirm.
                </p>
                <input
                  type="password"
                  required
                  value={saConfirmPassword}
                  onChange={(e) => setSaConfirmPassword(e.target.value)}
                  placeholder="Enter your Super Admin password"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSaConfirmModal(null)}
                    className="px-3.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyAction === 'sa_security_confirm'}
                    className="px-4 py-1.5 text-xs font-semibold bg-rose-700 hover:bg-rose-800 text-white rounded-lg"
                  >
                    {busyAction === 'sa_security_confirm' ? 'Verifying...' : 'Confirm Security Action'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: SMTP & API CONFIG */}
      {/* ===================================================================== */}
      {tab === 'smtp' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">SMTP Mail &amp; Contact Form Configuration</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  The public contact form uses <strong>SMTP only</strong>. Password is AES-256-GCM encrypted at rest and never returned in API responses.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  statusData?.smtp?.configured
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {statusData?.smtp?.configured ? `SMTP READY (${statusData.smtp.source || 'active'})` : 'NOT CONFIGURED'}
              </span>
            </div>

            {/* Quick Provider Presets */}
            <div className="space-y-1.5">
              <span className="block text-[11px] font-semibold text-slate-600">Quick SMTP Presets (auto-fills host, port &amp; TLS)</span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Gmail App Password', host: 'smtp.gmail.com', port: 465, secure: true, requireTls: false },
                  { label: 'Hostinger / cPanel', host: 'smtp.hostinger.com', port: 465, secure: true, requireTls: false },
                  { label: 'Zoho Mail', host: 'smtp.zoho.com', port: 465, secure: true, requireTls: false },
                  { label: 'Brevo SMTP', host: 'smtp-relay.brevo.com', port: 587, secure: false, requireTls: true },
                  { label: 'Resend SMTP', host: 'smtp.resend.com', port: 465, secure: true, requireTls: false },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setSmtpForm((prev) => ({
                        ...prev,
                        host: preset.host,
                        port: preset.port,
                        secure: preset.secure,
                        requireTls: preset.requireTls,
                      }))
                    }
                    className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">SMTP Host *</label>
                <input
                  type="text"
                  value={smtpForm.host}
                  onChange={(e) => setSmtpForm({ ...smtpForm, host: e.target.value })}
                  placeholder="smtp.gmail.com / mail.yourdomain.com"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Port *</label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={smtpForm.port}
                  onChange={(e) => {
                    const p = Number(e.target.value) || 587;
                    setSmtpForm({
                      ...smtpForm,
                      port: p,
                      secure: p === 465 ? true : p === 587 ? false : smtpForm.secure,
                      requireTls: p === 587 ? true : p === 465 ? false : smtpForm.requireTls,
                    });
                  }}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-700">
              <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(smtpForm.secure)}
                  onChange={(e) =>
                    setSmtpForm({
                      ...smtpForm,
                      secure: e.target.checked,
                      requireTls: e.target.checked ? false : smtpForm.requireTls,
                    })
                  }
                />
                <span>SSL/TLS (465)</span>
              </label>
              <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(smtpForm.requireTls)}
                  onChange={(e) => setSmtpForm({ ...smtpForm, requireTls: e.target.checked })}
                />
                <span>Require STARTTLS</span>
              </label>
              <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(smtpForm.rejectUnauthorized)}
                  onChange={(e) => setSmtpForm({ ...smtpForm, rejectUnauthorized: e.target.checked })}
                />
                <span>Verify TLS Cert</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">SMTP Username *</label>
                <input
                  type="text"
                  value={smtpForm.user}
                  onChange={(e) => setSmtpForm({ ...smtpForm, user: e.target.value })}
                  placeholder="you@yourdomain.com"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  SMTP Password {statusData?.settings?.smtp?.hasPassword ? '(Stored — blank keeps it)' : '*'}
                </label>
                <input
                  type="password"
                  value={smtpForm.pass}
                  onChange={(e) => setSmtpForm({ ...smtpForm, pass: e.target.value, clearPassword: false })}
                  placeholder="App password or SMTP secret"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                {statusData?.settings?.smtp?.hasPassword && (
                  <label className="flex items-center gap-1.5 text-[11px] text-rose-700 mt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(smtpForm.clearPassword)}
                      onChange={(e) => setSmtpForm({ ...smtpForm, clearPassword: e.target.checked, pass: '' })}
                    />
                    <span>Clear stored SMTP password on save</span>
                  </label>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">From Email *</label>
                <input
                  type="email"
                  value={smtpForm.fromEmail}
                  onChange={(e) => setSmtpForm({ ...smtpForm, fromEmail: e.target.value })}
                  placeholder="noreply@yourdomain.com"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">From Display Name</label>
                <input
                  type="text"
                  value={smtpForm.fromName}
                  onChange={(e) => setSmtpForm({ ...smtpForm, fromName: e.target.value })}
                  placeholder="KRR Global Support"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {/* Dedicated Contact Form SMTP Routing */}
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">Contact Form SMTP Delivery</h3>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(smtpForm.contactFormEnabled)}
                    onChange={(e) => setSmtpForm({ ...smtpForm, contactFormEnabled: e.target.checked })}
                  />
                  <span>Enable Contact Form</span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Form Recipient Email</label>
                  <input
                    type="email"
                    value={smtpForm.contactRecipientEmail}
                    onChange={(e) => setSmtpForm({ ...smtpForm, contactRecipientEmail: e.target.value })}
                    placeholder={siteConfig?.supportEmail || 'Defaults to Support Email'}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Leave blank to deliver to Public Support Email ({siteConfig?.supportEmail || 'not set'}).
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Default Reply-To Email (Optional)</label>
                  <input
                    type="email"
                    value={smtpForm.replyToDefault}
                    onChange={(e) => setSmtpForm({ ...smtpForm, replyToDefault: e.target.value })}
                    placeholder="support@yourdomain.com"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Contact inquiries automatically set Reply-To to the sender&apos;s email.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(smtpForm.sendAutoReply)}
                    onChange={(e) => setSmtpForm({ ...smtpForm, sendAutoReply: e.target.checked })}
                  />
                  <span>Send SMTP Auto-Reply Confirmation</span>
                </label>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Auto-Reply Subject</label>
                  <input
                    type="text"
                    value={smtpForm.autoReplySubject}
                    onChange={(e) => setSmtpForm({ ...smtpForm, autoReplySubject: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => saveInfraSetting('smtp', smtpForm, 'Encrypted SMTP & contact form delivery settings saved.')}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                Save SMTP &amp; Contact Settings
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await apiClient.post('/infrastructure/smtp/test', smtpForm);
                    setBanner({
                      type: res.connected ? 'ok' : 'err',
                      text: res.connected
                        ? `SMTP handshake succeeded (${res.host}:${res.port}).`
                        : res.error || 'SMTP connection failed.',
                    });
                  } catch (e: any) {
                    setBanner({ type: 'err', text: e.message });
                  }
                }}
                className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Verify Connection
              </button>
            </div>
            <div className="pt-3 border-t border-slate-200 flex gap-2">
              <input
                type="email"
                value={testEmailTo}
                onChange={(e) => setTestEmailTo(e.target.value)}
                placeholder="recipient@domain.com"
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiClient.post('/infrastructure/smtp/send-test', {
                      to: testEmailTo,
                      smtp: smtpForm,
                    });
                    setBanner({ type: 'ok', text: `Verification email dispatched via SMTP to ${testEmailTo || 'your account'}.` });
                  } catch (e: any) {
                    setBanner({ type: 'err', text: e.message });
                  }
                }}
                className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Test Email</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Live Domains, Multi-Host CORS &amp; API Gateway</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure your primary live domain and every deployed frontend origin (Vercel, Netlify, GitHub Pages, custom domains). Changes sync automatically with Public Site CMS, <span className="font-mono">/sitemap.xml</span>, <span className="font-mono">/robots.txt</span>, CORS headers, and email activation links.
                </p>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono">
                Active Origin: {typeof window !== 'undefined' ? window.location.origin : '—'}
              </span>
            </div>

            {typeof window !== 'undefined' && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px]">
                <span className="text-slate-700">
                  Current browser URL:{' '}
                  <span className="font-mono font-semibold text-slate-900">{window.location.origin}</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const origin = window.location.origin;
                      setApiPolicy((prev) => ({
                        ...prev,
                        publicDomain: origin,
                        apiBaseUrl: `${origin}/api`,
                      }));
                    }}
                    className="px-2 py-1 text-[11px] font-semibold bg-white border border-slate-300 hover:bg-slate-100 rounded text-slate-700 cursor-pointer"
                  >
                    Use as Primary Domain
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const origin = window.location.origin;
                      setApiPolicy((prev) => {
                        const existing = prev.customDomains
                          .split(/[\n,;]+/)
                          .map((s) => s.trim())
                          .filter(Boolean);
                        if (existing.includes(origin)) return prev;
                        return { ...prev, customDomains: [...existing, origin].join('\n') };
                      });
                    }}
                    className="px-2 py-1 text-[11px] font-semibold bg-white border border-slate-300 hover:bg-slate-100 rounded text-slate-700 cursor-pointer"
                  >
                    Add to Allowed Domains
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Primary Canonical Live Domain *
                </label>
                <input
                  type="url"
                  value={apiPolicy.publicDomain}
                  onChange={(e) => setApiPolicy({ ...apiPolicy, publicDomain: e.target.value })}
                  placeholder="https://krrglobal.online"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Effective API Base URL (<span className="font-mono">VITE_API_BASE_URL</span>)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const norm = normalizeDomainOrigin(apiPolicy.publicDomain);
                      if (norm) {
                        setApiPolicy((prev) => ({ ...prev, apiBaseUrl: `${norm}/api` }));
                      }
                    }}
                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Sync to Primary Domain
                  </button>
                </div>
                <input
                  type="text"
                  value={apiPolicy.apiBaseUrl}
                  onChange={(e) => setApiPolicy({ ...apiPolicy, apiBaseUrl: e.target.value })}
                  placeholder={(() => {
                    const norm = normalizeDomainOrigin(apiPolicy.publicDomain);
                    return norm ? `${norm}/api` : 'https://krrglobal.online/api';
                  })()}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Derived automatically from Primary Domain:{' '}
                  <span className="font-mono text-slate-700">
                    {(() => {
                      const norm = normalizeDomainOrigin(apiPolicy.publicDomain);
                      return norm ? `${norm}/api` : '—';
                    })()}
                  </span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Live Vercel Domains (one per line or comma-separated)
                </label>
                <textarea
                  rows={2}
                  value={apiPolicy.vercelDomains}
                  onChange={(e) => setApiPolicy({ ...apiPolicy, vercelDomains: e.target.value })}
                  placeholder={'https://krr-global.vercel.app\nhttps://krr-gb.vercel.app'}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Live Netlify Domains (one per line or comma-separated)
                </label>
                <textarea
                  rows={2}
                  value={apiPolicy.netlifyDomains}
                  onChange={(e) => setApiPolicy({ ...apiPolicy, netlifyDomains: e.target.value })}
                  placeholder="https://krr-global.netlify.app"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Live GitHub Pages Domains (one per line or comma-separated)
                </label>
                <textarea
                  rows={2}
                  value={apiPolicy.githubPagesDomains}
                  onChange={(e) => setApiPolicy({ ...apiPolicy, githubPagesDomains: e.target.value })}
                  placeholder="https://username.github.io"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Custom / Additional Allowed CORS Origins
                </label>
                <textarea
                  rows={2}
                  value={apiPolicy.customDomains}
                  onChange={(e) => setApiPolicy({ ...apiPolicy, customDomains: e.target.value })}
                  placeholder="https://portal.myschool.edu"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={apiPolicy.allowVercelPreviews}
                  onChange={(e) => setApiPolicy({ ...apiPolicy, allowVercelPreviews: e.target.checked })}
                />
                <span>Allow <span className="font-mono">*.vercel.app</span></span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={apiPolicy.allowNetlifyPreviews}
                  onChange={(e) => setApiPolicy({ ...apiPolicy, allowNetlifyPreviews: e.target.checked })}
                />
                <span>Allow <span className="font-mono">*.netlify.app</span></span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={apiPolicy.allowGithubPages}
                  onChange={(e) => setApiPolicy({ ...apiPolicy, allowGithubPages: e.target.checked })}
                />
                <span>Allow <span className="font-mono">*.github.io</span></span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">API Rate Limit (req / min)</label>
                <input
                  type="number"
                  min={10}
                  max={10000}
                  value={apiPolicy.rateLimitPerMinute}
                  onChange={(e) => setApiPolicy({ ...apiPolicy, rateLimitPerMinute: Number(e.target.value || 60) })}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <label className="flex items-center justify-between text-xs text-slate-700 pt-5 cursor-pointer">
                <span>Maintenance Notice Flag</span>
                <input
                  type="checkbox"
                  checked={apiPolicy.maintenanceMode}
                  onChange={(e) => setApiPolicy({ ...apiPolicy, maintenanceMode: e.target.checked })}
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Maintenance Banner Text</label>
              <input
                type="text"
                value={apiPolicy.maintenanceBanner}
                onChange={(e) => setApiPolicy({ ...apiPolicy, maintenanceBanner: e.target.value })}
                placeholder="Optional platform announcement..."
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-[11px] text-blue-900 leading-relaxed">
              <strong className="font-bold">Multi-host deployment parity:</strong> For all Vercel, Netlify, and GitHub Pages deployments to show identical live data, configure every backend deployment with the exact same Neon PostgreSQL <span className="font-mono">DATABASE_URL</span> and push/sync the latest code to your connected repository before redeploying.
            </div>

            <button
              type="button"
              onClick={async () => {
                const normPrimary = normalizeDomainOrigin(apiPolicy.publicDomain);
                const nextApiBase =
                  apiPolicy.apiBaseUrl && apiPolicy.apiBaseUrl.trim() && apiPolicy.apiBaseUrl.trim() !== '/api'
                    ? apiPolicy.apiBaseUrl.trim()
                    : normPrimary
                      ? `${normPrimary}/api`
                      : '/api';
                const payloadToSave = {
                  ...apiPolicy,
                  publicDomain: normPrimary || apiPolicy.publicDomain.trim(),
                  apiBaseUrl: nextApiBase,
                };
                setApiPolicy(payloadToSave);
                await saveInfraSetting(
                  'api',
                  payloadToSave,
                  'Live domains, CORS, and API base URL saved and synced across the platform.'
                );
                setConfiguredSiteDomain(payloadToSave.publicDomain, payloadToSave.apiBaseUrl);
                if (payloadToSave.publicDomain) {
                  setSiteConfig((prev: any) =>
                    prev ? { ...prev, domain: payloadToSave.publicDomain, apiBaseUrl: payloadToSave.apiBaseUrl } : prev
                  );
                }
              }}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg cursor-pointer"
            >
              Save Live Domains &amp; API Policy
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 6: CONFIGURABLE PAYMENT CHANNELS (MOMO, OM & FUTURE GATEWAYS) */}
      {/* ===================================================================== */}
      {tab === 'payments' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h2 className="text-sm font-bold text-slate-900">Active & Configurable Payment Channels</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Only MTN Mobile Money (MoMo) and Orange Money (OM) are active by default. Add, customize, or toggle channels dynamically for both SaaS subscriptions and school bursary collection.
              </p>
            </div>
            {paymentMethods.map((pm) => (
              <div key={pm.id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{pm.name}</span>
                    <span className="text-[11px] font-mono bg-slate-100 px-2 py-0.5 rounded text-slate-700">{pm.code}</span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                        pm.is_enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {pm.is_enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    Merchant: <strong>{pm.account_name || 'N/A'}</strong> · Account/Number: <strong className="font-mono">{pm.account_number || 'N/A'}</strong> · USSD: <strong className="font-mono">{pm.ussd_code || 'N/A'}</strong> ({pm.currency})
                  </div>
                  <div className="text-[11px] text-slate-500">{pm.instructions}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingPm({ ...pm })}
                    className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTogglePaymentMethod(pm)}
                    className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    {pm.is_enabled ? 'Disable' : 'Enable'}
                  </button>
                  {!pm.is_system && (
                    <button
                      type="button"
                      onClick={() => handleDeletePaymentMethod(pm)}
                      className="px-2.5 py-1.5 text-xs font-semibold border border-rose-200 text-rose-700 rounded-lg hover:bg-rose-50"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleSavePaymentMethod} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingPm ? `Edit Channel: ${editingPm.code}` : 'Add New Payment Method'}
              </h3>
              {editingPm && (
                <button type="button" onClick={() => setEditingPm(null)} className="text-xs text-slate-500">
                  Cancel
                </button>
              )}
            </div>
            {!editingPm && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Channel Code *</label>
                <input
                  type="text"
                  required
                  value={newPm.code}
                  onChange={(e) => setNewPm({ ...newPm, code: e.target.value })}
                  placeholder="e.g. bank_wire, stripe_card"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Display Name *</label>
              <input
                type="text"
                required
                value={editingPm ? editingPm.name : newPm.name}
                onChange={(e) =>
                  editingPm ? setEditingPm({ ...editingPm, name: e.target.value }) : setNewPm({ ...newPm, name: e.target.value })
                }
                placeholder="e.g. MTN Mobile Money (MoMo)"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Account / Merchant Name</label>
                <input
                  type="text"
                  value={editingPm ? editingPm.account_name : newPm.accountName}
                  onChange={(e) =>
                    editingPm
                      ? setEditingPm({ ...editingPm, account_name: e.target.value })
                      : setNewPm({ ...newPm, accountName: e.target.value })
                  }
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Number / Account ID</label>
                <input
                  type="text"
                  value={editingPm ? editingPm.account_number : newPm.accountNumber}
                  onChange={(e) =>
                    editingPm
                      ? setEditingPm({ ...editingPm, account_number: e.target.value })
                      : setNewPm({ ...newPm, accountNumber: e.target.value })
                  }
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">USSD Code</label>
                <input
                  type="text"
                  value={editingPm ? editingPm.ussd_code : newPm.ussdCode}
                  onChange={(e) =>
                    editingPm
                      ? setEditingPm({ ...editingPm, ussd_code: e.target.value })
                      : setNewPm({ ...newPm, ussdCode: e.target.value })
                  }
                  placeholder="*126# / #150#"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Currency</label>
                <input
                  type="text"
                  value={editingPm ? editingPm.currency : newPm.currency}
                  onChange={(e) =>
                    editingPm
                      ? setEditingPm({ ...editingPm, currency: e.target.value })
                      : setNewPm({ ...newPm, currency: e.target.value })
                  }
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Instructions</label>
              <textarea
                rows={3}
                value={editingPm ? editingPm.instructions : newPm.instructions}
                onChange={(e) =>
                  editingPm
                    ? setEditingPm({ ...editingPm, instructions: e.target.value })
                    : setNewPm({ ...newPm, instructions: e.target.value })
                }
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <button type="submit" className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg">
              {editingPm ? 'Save Channel Changes' : '+ Add Payment Channel'}
            </button>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 7: SAAS PLANS & MANUAL MOMO/OM VERIFICATION */}
      {/* ===================================================================== */}
      {tab === 'saas' && (
        <div className="space-y-6">
          {/* Platform SaaS Revenue Summary (Strictly separated from School Bursary Ledgers) */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">KRR Platform SaaS Revenue</div>
              <div className="text-xl font-extrabold text-emerald-700 tabular-nums mt-1">
                XAF {subscriptions.filter((s) => s.status === 'active').reduce((sum, s) => sum + Number(s.amount || 0), 0).toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Verified platform receipts only</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Active School Tenants</div>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                {subscriptions.filter((s) => s.status === 'active').length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Authorized subscriptions</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Pending MoMo/OM Reviews</div>
              <div className="text-xl font-extrabold text-amber-700 tabular-nums mt-1">
                {subscriptions.filter((s) => s.status === 'pending_verification').length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Awaiting Super Admin approval</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Published SaaS Plans</div>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                {saasPlans.filter((p) => p.is_active).length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Monthly · Quarterly · Annual · Trial</div>
            </div>
          </div>

          {/* Subscription Verification Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">School SaaS Subscriptions & Manual MoMo/OM Verification</h2>
                <p className="text-xs text-slate-500">
                  Approving a pending subscription provisions the school tenant, generates an official KRR Global Platform Subscription Receipt, and lets you issue a temporary Principal login password (they must create a new password on first login) or send a single-use activation link.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3">School & Invoice</th>
                    <th className="py-2.5 px-3">Plan & Validity</th>
                    <th className="py-2.5 px-3">MoMo / OM Proof</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Verification & Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {subscriptions.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-500">
                        No school SaaS subscription requests yet.
                      </td>
                    </tr>
                  )}
                  {subscriptions.map((sub) => (
                    <tr key={sub.id}>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{sub.school_name}</div>
                        <div className="text-[11px] text-slate-500">{sub.contact_email} · {sub.contact_phone}</div>
                        {sub.invoice_number && (
                          <div className="text-[10px] font-mono text-blue-700 mt-0.5">Invoice: {sub.invoice_number}</div>
                        )}
                        {sub.school_id && (
                          <div className="text-[10px] mt-0.5 font-medium">
                            {sub.principal_last_login_at ? (
                              <span className="text-emerald-700">Last login: {String(sub.principal_last_login_at).slice(0, 10)}</span>
                            ) : sub.principal_user_id ? (
                              <span className="text-amber-700">First login pending (temp password / reset needed)</span>
                            ) : (
                              <span className="text-amber-700">No Principal login yet — click Temp Password</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-800">{sub.plan_name}</div>
                        <div className="text-[11px] text-slate-500 capitalize">
                          {sub.billing_cycle} {sub.expires_at ? `· Expires ${sub.expires_at.slice(0, 10)}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-800">{sub.payment_method_name}</div>
                        <div className="text-[11px] font-mono text-slate-600">
                          Ref: {sub.transaction_ref} · Payer: {sub.payer_phone}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                        {sub.currency} {Number(sub.amount).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded ${
                            sub.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : sub.status === 'pending_verification'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {sub.status.replace('_', ' ')}
                        </span>
                        {sub.receipt_number && (
                          <div className="text-[10px] font-mono text-emerald-700 mt-1">{sub.receipt_number}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {sub.receipt_number && (
                          <button
                            type="button"
                            onClick={() => setSaasReceiptPreview(sub)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[11px] font-semibold rounded"
                          >
                            <Receipt className="w-3 h-3" />
                            KRR Receipt
                          </button>
                        )}
                        {sub.school_id && sub.status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => openTempPasswordModal(sub, 'set')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold rounded"
                          >
                            <KeyRound className="w-3 h-3" />
                            Temp Password
                          </button>
                        )}
                        {sub.status !== 'active' && (
                          <button
                            type="button"
                            onClick={() => openTempPasswordModal(sub, 'approve')}
                            disabled={busyAction === `sub_${sub.id}`}
                            className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold rounded"
                          >
                            Approve & Provision
                          </button>
                        )}
                        {sub.status === 'pending_verification' && (
                          <button
                            type="button"
                            onClick={() => handleVerifySubscription(sub.id, 'reject')}
                            className="px-2.5 py-1 bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold rounded"
                          >
                            Reject
                          </button>
                        )}
                        {sub.status === 'active' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleVerifySubscription(sub.id, 'suspend')}
                              className="px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold rounded"
                            >
                              Suspend
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVerifySubscription(sub.id, 'expire')}
                              className="px-2.5 py-1 bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold rounded"
                            >
                              Expire Now
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Subscription Lifecycle, Expiration Sweep & Bilingual Reminders */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleSaveReminderConfig} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-blue-700" />
                    <span>Bilingual Expiration Reminders & Grace Window</span>
                  </h3>
                  <p className="text-xs text-slate-500">Automated EN/FR notification offsets (days before/after expiry).</p>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={reminderConfig.enabled}
                  onChange={(e) => setReminderConfig({ ...reminderConfig, enabled: e.target.checked })}
                />
                Enable automated scheduled expiration reminders
              </label>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reminder Day Offsets (e.g. 14, 7, 3, 1, 0, -3)
                </label>
                <input
                  type="text"
                  value={reminderConfig.offsetsCsv}
                  onChange={(e) => setReminderConfig({ ...reminderConfig, offsetsCsv: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Grace Days</label>
                  <input
                    type="number"
                    min="0"
                    value={reminderConfig.graceDays}
                    onChange={(e) => setReminderConfig({ ...reminderConfig, graceDays: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Max Retry Attempts</label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={reminderConfig.maxAttempts}
                    onChange={(e) => setReminderConfig({ ...reminderConfig, maxAttempts: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busyAction === 'save_reminders'}
                  className="px-3.5 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg"
                >
                  Save Schedule
                </button>
                <button
                  type="button"
                  onClick={handleRunExpirationSweep}
                  disabled={busyAction === 'sweep_subs'}
                  className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg"
                >
                  {busyAction === 'sweep_subs' ? 'Running Sweep...' : 'Run Expiration & Reminder Sweep'}
                </button>
              </div>
            </form>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200">
                <h3 className="text-sm font-bold text-slate-900">Recent Subscription Notification Log ({subNotifications.length})</h3>
              </div>
              <div className="overflow-x-auto max-h-72">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Recipient</th>
                      <th className="py-2 px-3">Stage</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {subNotifications.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-500">
                          No reminder emails logged yet. Run a sweep to dispatch scheduled reminders.
                        </td>
                      </tr>
                    )}
                    {subNotifications.map((n) => (
                      <tr key={n.id}>
                        <td className="py-2 px-3 font-mono">{n.recipient_email}</td>
                        <td className="py-2 px-3 font-mono text-[11px]">{n.offset_label || n.reminder_stage}</td>
                        <td className="py-2 px-3 uppercase text-[11px] font-bold">{n.status || n.delivery_status}</td>
                        <td className="py-2 px-3 text-slate-500 tabular-nums">{String(n.created_at || '').slice(0, 16).replace('T', ' ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* SaaS Plans Grid + Creator */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 h-fit">
              {saasPlans.map((pl) => {
                const isLive = pl.is_active === undefined || pl.is_active === null ? true : Boolean(pl.is_active);
                return (
                <div key={pl.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{pl.name}</span>
                        {Boolean(pl.is_featured) && (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                            Popular
                          </span>
                        )}
                        <span className="text-[11px] font-mono text-slate-500">{pl.code}</span>
                        <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${isLive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500 border border-slate-200'}`}>
                          {isLive ? 'Live' : 'Hidden'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleTogglePlanActive(pl)}
                        className="text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                      >
                        {isLive ? 'Hide' : 'Show'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingPlan({
                            ...pl,
                            is_active: isLive,
                            annual_duration_days: pl.annual_duration_days ?? 365,
                            featuresCsv: Array.isArray(pl.features) ? pl.features.join(', ') : '',
                          })
                        }
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                  <div className="text-xs text-slate-500">{pl.tagline}</div>
                  <div className="text-sm font-bold text-slate-900 tabular-nums">
                    {pl.currency} {Number(pl.monthly_price).toLocaleString()}/mo · {Number(pl.quarterly_price || Number(pl.monthly_price) * 3).toLocaleString()}/qtr · {Number(pl.annual_price).toLocaleString()}/{pl.annual_duration_days ?? 365}d
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Up to {pl.max_students} students · {pl.max_staff} staff · {pl.storage_limit_gb} GB · {pl.trial_days ?? 14}-day trial
                  </div>
                </div>
                );
              })}
            </div>

            <form onSubmit={handleCreateOrUpdatePlan} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  {editingPlan ? `Edit Plan: ${editingPlan.name}` : 'Create New SaaS Plan'}
                </h3>
                {editingPlan && (
                  <button type="button" onClick={() => setEditingPlan(null)} className="text-xs text-slate-500">
                    Cancel
                  </button>
                )}
              </div>
              {!editingPlan && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Plan Code *</label>
                  <input
                    type="text"
                    required
                    value={newPlan.code}
                    onChange={(e) => setNewPlan({ ...newPlan, code: e.target.value })}
                    placeholder="e.g. enterprise_network"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Plan Name *</label>
                <input
                  type="text"
                  required
                  value={editingPlan ? editingPlan.name : newPlan.name}
                  onChange={(e) =>
                    editingPlan ? setEditingPlan({ ...editingPlan, name: e.target.value }) : setNewPlan({ ...newPlan, name: e.target.value })
                  }
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Monthly Price</label>
                  <input
                    type="number"
                    value={editingPlan ? editingPlan.monthly_price : newPlan.monthlyPrice}
                    onChange={(e) =>
                      editingPlan
                        ? setEditingPlan({ ...editingPlan, monthly_price: e.target.value })
                        : setNewPlan({ ...newPlan, monthlyPrice: e.target.value })
                    }
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Quarterly Price</label>
                  <input
                    type="number"
                    value={editingPlan ? (editingPlan.quarterly_price ?? Number(editingPlan.monthly_price) * 3) : newPlan.quarterlyPrice}
                    onChange={(e) =>
                      editingPlan
                        ? setEditingPlan({ ...editingPlan, quarterly_price: e.target.value })
                        : setNewPlan({ ...newPlan, quarterlyPrice: e.target.value })
                    }
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Annual Price</label>
                  <input
                    type="number"
                    value={editingPlan ? editingPlan.annual_price : newPlan.annualPrice}
                    onChange={(e) =>
                      editingPlan
                        ? setEditingPlan({ ...editingPlan, annual_price: e.target.value })
                        : setNewPlan({ ...newPlan, annualPrice: e.target.value })
                    }
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Annual Days</label>
                  <input
                    type="number"
                    min="1"
                    value={editingPlan ? (editingPlan.annual_duration_days ?? 365) : newPlan.annualDurationDays}
                    onChange={(e) =>
                      editingPlan
                        ? setEditingPlan({ ...editingPlan, annual_duration_days: e.target.value })
                        : setNewPlan({ ...newPlan, annualDurationDays: e.target.value })
                    }
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Trial Days</label>
                  <input
                    type="number"
                    min="0"
                    value={editingPlan ? (editingPlan.trial_days ?? 14) : newPlan.trialDays}
                    onChange={(e) =>
                      editingPlan
                        ? setEditingPlan({ ...editingPlan, trial_days: e.target.value })
                        : setNewPlan({ ...newPlan, trialDays: e.target.value })
                    }
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Students</label>
                  <input
                    type="number"
                    value={editingPlan ? editingPlan.max_students : newPlan.maxStudents}
                    onChange={(e) =>
                      editingPlan
                        ? setEditingPlan({ ...editingPlan, max_students: e.target.value })
                        : setNewPlan({ ...newPlan, maxStudents: e.target.value })
                    }
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Staff</label>
                  <input
                    type="number"
                    value={editingPlan ? editingPlan.max_staff : newPlan.maxStaff}
                    onChange={(e) =>
                      editingPlan
                        ? setEditingPlan({ ...editingPlan, max_staff: e.target.value })
                        : setNewPlan({ ...newPlan, maxStaff: e.target.value })
                    }
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">GB Storage</label>
                  <input
                    type="number"
                    value={editingPlan ? editingPlan.storage_limit_gb : newPlan.storageLimitGb}
                    onChange={(e) =>
                      editingPlan
                        ? setEditingPlan({ ...editingPlan, storage_limit_gb: e.target.value })
                        : setNewPlan({ ...newPlan, storageLimitGb: e.target.value })
                    }
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Features (Comma-separated)</label>
                <textarea
                  rows={2}
                  value={editingPlan ? editingPlan.featuresCsv : newPlan.featuresCsv}
                  onChange={(e) =>
                    editingPlan
                      ? setEditingPlan({ ...editingPlan, featuresCsv: e.target.value })
                      : setNewPlan({ ...newPlan, featuresCsv: e.target.value })
                  }
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingPlan ? Boolean(editingPlan.is_active) : Boolean(newPlan.isActive)}
                    onChange={(e) =>
                      editingPlan
                        ? setEditingPlan({ ...editingPlan, is_active: e.target.checked })
                        : setNewPlan({ ...newPlan, isActive: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  Visible on Live Site
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingPlan ? Boolean(editingPlan.is_featured) : Boolean(newPlan.isFeatured)}
                    onChange={(e) =>
                      editingPlan
                        ? setEditingPlan({ ...editingPlan, is_featured: e.target.checked })
                        : setNewPlan({ ...newPlan, isFeatured: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  Featured / Recommended
                </label>
              </div>
              <button type="submit" disabled={busyAction === 'save_plan'} className="w-full py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold rounded-lg cursor-pointer">
                {editingPlan ? 'Save Plan Updates' : '+ Publish SaaS Plan'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 7A: DEVELOPER API MARKETPLACE GOVERNANCE */}
      {/* ===================================================================== */}
      {tab === 'marketplace' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Registered Developers</div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">{(mktData.developers || []).length}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Developer Apps</div>
              <div className="text-2xl font-extrabold text-blue-700 tabular-nums mt-1">{(mktData.apps || []).length}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Pending API Licenses</div>
              <div className="text-2xl font-extrabold text-amber-700 tabular-nums mt-1">
                {(mktData.licenses || []).filter((l: any) => l.status === 'pending_approval').length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Gateway Calls Logged</div>
              <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">{(mktData.usageLogs || []).length}</div>
            </div>
          </div>

          {/* License Approvals Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">Developer API Licenses & MoMo/OM Payment Verification</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3">Developer / Plan</th>
                    <th className="py-2.5 px-3">Payment Proof</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Governance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(mktData.licenses || []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500">
                        No developer API licenses subscribed yet.
                      </td>
                    </tr>
                  )}
                  {(mktData.licenses || []).map((lic: any) => (
                    <tr key={lic.id}>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{lic.plan_name} · {lic.app_name}</div>
                        <div className="text-[11px] text-slate-500">{lic.developer_email}</div>
                        <div className="text-[10px] text-slate-600 tabular-nums mt-0.5">
                          {Number(lic.monthly_quota || 0).toLocaleString()} req/mo · {lic.rate_limit_per_min}/min · burst {lic.burst_limit || lic.rate_limit_per_min}/min · {lic.max_api_keys || 2} keys
                          {Number(lic.ip_allowlist_enabled) === 1 ? ' · IP Allowlist' : ''}
                          {Number(lic.openapi_access) === 1 ? ' · OpenAPI 3.1' : ''}
                          {Number(lic.multi_tenant_access) === 1 ? ' · Multi-Tenant' : ''}
                          {Number(lic.priority_support) === 1 ? ' · Priority Support' : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        {lic.payment_method_code || 'sandbox'} · {lic.transaction_ref || 'FREE'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                        {lic.currency} {Number(lic.amount || 0).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 uppercase font-bold text-[11px]">{lic.status}</td>
                      <td className="py-2.5 px-3 text-right space-x-1.5">
                        {lic.status !== 'active' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyApiLicense(lic.id, 'approve')}
                            disabled={busyAction === `lic_${lic.id}`}
                            className="px-2.5 py-1 bg-emerald-700 text-white text-[11px] font-bold rounded"
                          >
                            Approve
                          </button>
                        )}
                        {lic.status === 'pending_approval' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyApiLicense(lic.id, 'revoke')}
                            className="px-2.5 py-1 bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold rounded"
                          >
                            Revoke
                          </button>
                        )}
                        {lic.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyApiLicense(lic.id, 'suspend')}
                            className="px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold rounded"
                          >
                            Suspend
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Issued API Keys Governance */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200">
                <h3 className="text-sm font-bold text-slate-900">Active & Revoked API Keys</h3>
              </div>
              <div className="overflow-x-auto max-h-72">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3">App / Key Prefix</th>
                      <th className="py-2 px-3">Env / Status</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(mktData.keys || []).map((k: any) => (
                      <tr key={k.id}>
                        <td className="py-2 px-3">
                          <div className="font-bold text-slate-900">{k.app_name || k.label}</div>
                          <div className="font-mono text-[11px] text-slate-500">{k.key_prefix}••••••••</div>
                        </td>
                        <td className="py-2 px-3 uppercase font-mono text-[11px]">
                          {k.environment} · {k.status}
                        </td>
                        <td className="py-2 px-3 text-right">
                          {k.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => handleAdminRevokeApiKey(k.id)}
                              className="px-2 py-1 border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-semibold rounded"
                            >
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* API Plan Catalog Controls & Full Editor */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">API Licensing Plans ({(mktData.plans || []).length})</h3>
                {editingApiPlanId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingApiPlanId(null);
                      setApiPlanForm(defaultApiPlanForm);
                    }}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-100">
                {(mktData.plans || []).map((pl: any) => (
                  <div key={pl.id} className="p-3.5 flex items-start justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-bold text-slate-900">{pl.name} <span className="font-mono text-slate-500">({pl.code})</span></div>
                      <div className="text-[11px] text-slate-600 tabular-nums">
                        {pl.currency} {Number(pl.monthly_price).toLocaleString()}/mo · {Number(pl.monthly_quota).toLocaleString()} req/mo · {pl.rate_limit_per_min} req/min (burst {pl.burst_limit || pl.rate_limit_per_min}) · {pl.max_api_keys || 2} keys
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {Number(pl.ip_allowlist_enabled) === 1 ? 'IP Allowlist · ' : ''}
                        {Number(pl.openapi_access) === 1 ? 'OpenAPI 3.1 · ' : ''}
                        {Number(pl.multi_tenant_access) === 1 ? 'Multi-Tenant · ' : ''}
                        {Number(pl.priority_support) === 1 ? 'Priority Support' : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEditApiPlan(pl)}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleApiPlanActive(pl)}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded border ${
                          pl.is_active ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        {pl.is_active ? 'Active' : 'Paused'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Full Create / Edit Developer API Plan Form */}
          <form onSubmit={handleSaveApiPlan} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingApiPlanId ? `Edit API Plan: ${apiPlanForm.name}` : 'Create New Developer API Plan'}
              </h3>
              {editingApiPlanId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingApiPlanId(null);
                    setApiPlanForm(defaultApiPlanForm);
                  }}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Cancel
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Plan Code *</label>
                <input
                  type="text"
                  required
                  value={apiPlanForm.code}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, code: e.target.value })}
                  placeholder="starter_api"
                  className="w-full px-3 py-1.5 font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={apiPlanForm.name}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, name: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">French Name</label>
                <input
                  type="text"
                  value={apiPlanForm.frName}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, frName: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Currency</label>
                <input
                  type="text"
                  value={apiPlanForm.currency}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, currency: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-1.5 font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Monthly Price</label>
                <input
                  type="number"
                  min="0"
                  value={apiPlanForm.monthlyPrice}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, monthlyPrice: e.target.value })}
                  className="w-full px-3 py-1.5 tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Annual Price</label>
                <input
                  type="number"
                  min="0"
                  value={apiPlanForm.annualPrice}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, annualPrice: e.target.value })}
                  className="w-full px-3 py-1.5 tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Monthly Quota (reqs)</label>
                <input
                  type="number"
                  min="1"
                  value={apiPlanForm.monthlyQuota}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, monthlyQuota: e.target.value })}
                  className="w-full px-3 py-1.5 tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rate Limit (/min)</label>
                <input
                  type="number"
                  min="1"
                  value={apiPlanForm.rateLimitPerMin}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, rateLimitPerMin: e.target.value })}
                  className="w-full px-3 py-1.5 tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Burst Limit (/min)</label>
                <input
                  type="number"
                  min="1"
                  value={apiPlanForm.burstLimit}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, burstLimit: e.target.value })}
                  className="w-full px-3 py-1.5 tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Max Active API Keys</label>
                <input
                  type="number"
                  min="1"
                  value={apiPlanForm.maxApiKeys}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, maxApiKeys: e.target.value })}
                  className="w-full px-3 py-1.5 tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Included Scopes (CSV)</label>
                <input
                  type="text"
                  value={apiPlanForm.includedScopesCsv}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, includedScopesCsv: e.target.value })}
                  className="w-full px-3 py-1.5 font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Included Products (CSV)</label>
                <input
                  type="text"
                  value={apiPlanForm.includedProductsCsv}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, includedProductsCsv: e.target.value })}
                  className="w-full px-3 py-1.5 font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  value={apiPlanForm.description}
                  onChange={(e) => setApiPlanForm({ ...apiPlanForm, description: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={apiPlanForm.ipAllowlistEnabled} onChange={(e) => setApiPlanForm({ ...apiPlanForm, ipAllowlistEnabled: e.target.checked })} className="rounded border-slate-300" />
                IP Allowlisting
              </label>
              <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={apiPlanForm.openapiAccess} onChange={(e) => setApiPlanForm({ ...apiPlanForm, openapiAccess: e.target.checked })} className="rounded border-slate-300" />
                OpenAPI 3.1 Schema Access
              </label>
              <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={apiPlanForm.multiTenantAccess} onChange={(e) => setApiPlanForm({ ...apiPlanForm, multiTenantAccess: e.target.checked })} className="rounded border-slate-300" />
                Multi-School Tenant Access
              </label>
              <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={apiPlanForm.prioritySupport} onChange={(e) => setApiPlanForm({ ...apiPlanForm, prioritySupport: e.target.checked })} className="rounded border-slate-300" />
                Priority Engineering Support
              </label>
              <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={apiPlanForm.requiresApproval} onChange={(e) => setApiPlanForm({ ...apiPlanForm, requiresApproval: e.target.checked })} className="rounded border-slate-300" />
                Requires Manual Approval
              </label>
              <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={apiPlanForm.isActive} onChange={(e) => setApiPlanForm({ ...apiPlanForm, isActive: e.target.checked })} className="rounded border-slate-300" />
                Active on Marketplace
              </label>
            </div>
            <button
              type="submit"
              disabled={busyAction === 'save_api_plan'}
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold rounded-lg cursor-pointer"
            >
              {editingApiPlanId ? 'Save API Plan Changes' : '+ Publish API Plan'}
            </button>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 7B: GLOBAL CURRENCY, EXCHANGE RATES & TENANT POLICY GOVERNANCE */}
      {/* ===================================================================== */}
      {tab === 'governance' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Supported Currencies */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Platform Currency Registry</h2>
                <p className="text-xs text-slate-500">
                  Cameroon institutions default to XAF (FCFA, 0 decimals). Historical ledger amounts remain in their original transaction currency.
                </p>
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {govCurrencies.map((c) => (
                  <div key={c.code} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">
                        {c.code} · {c.name} <span className="font-mono text-slate-500">({c.symbol})</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Decimals: {c.decimal_precision} · Format: {c.display_format}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleCurrency(c)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded border ${
                        c.is_active
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-slate-50 border-slate-200 text-slate-500'
                      }`}
                    >
                      {c.is_active ? 'Active' : 'Disabled'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Exchange Rate Management */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Platform Exchange Rates (FX Governance)</h2>
                <p className="text-xs text-slate-500">
                  Published conversion rates used when multi-currency tenants view consolidated summaries.
                </p>
              </div>
              <form onSubmit={handleSaveExchangeRate} className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Base</label>
                  <select
                    value={fxForm.baseCurrency}
                    onChange={(e) => setFxForm({ ...fxForm, baseCurrency: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  >
                    {govCurrencies.map((c) => (
                      <option key={c.code} value={c.code}>{c.code}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Target</label>
                  <select
                    value={fxForm.targetCurrency}
                    onChange={(e) => setFxForm({ ...fxForm, targetCurrency: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  >
                    {govCurrencies.map((c) => (
                      <option key={c.code} value={c.code}>{c.code}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Rate</label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={fxForm.rate}
                    onChange={(e) => setFxForm({ ...fxForm, rate: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busyAction === 'save_fx'}
                  className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                >
                  Save Rate
                </button>
              </form>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Pair</th>
                      <th className="py-2 px-3 text-right">Rate</th>
                      <th className="py-2 px-3">Effective</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {govRates.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                          1 {r.base_currency} → {r.target_currency}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800">{r.rate}</td>
                        <td className="py-2 px-3 text-slate-500">{r.effective_date}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Multi-Tenant School Country / Language / Currency Policy */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">School Language, Region & Currency Defaults</h2>
                <p className="text-xs text-slate-500">
                  Supported languages active: {govLanguages.map((l) => `${l.code.toUpperCase()} (${l.native_name})`).join(' · ') || 'EN · FR'}
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4">School</th>
                    <th className="py-2.5 px-4">Country / Region</th>
                    <th className="py-2.5 px-4">Language & Report Mode</th>
                    <th className="py-2.5 px-4">Default Currency</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {govSchools.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 px-4">
                        <div className="font-bold text-slate-900">{s.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{s.id} · {s.tenant_code}</div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {s.country || 'CM'} {s.region ? `· ${s.region}` : ''}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        Default: <strong className="uppercase">{s.default_language || 'en'}</strong> · Mode:{' '}
                        <span className="font-mono">{s.report_card_language_mode || 'bilingual'}</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-800">
                        {s.default_currency || 'XAF'} ({s.currency_display_format || 'FCFA'}) · {s.decimal_precision ?? 0}dp
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setEditingSchoolPolicy({ ...s })}
                          className="px-2.5 py-1 text-[11px] font-semibold border border-slate-300 rounded hover:bg-slate-50"
                        >
                          Configure Policy
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {editingSchoolPolicy && (
              <form onSubmit={handleSaveSchoolPolicy} className="p-5 bg-slate-50 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900">
                    Edit Regional Policy: {editingSchoolPolicy.name} ({editingSchoolPolicy.id})
                  </h3>
                  <button type="button" onClick={() => setEditingSchoolPolicy(null)} className="text-xs text-slate-500">
                    Cancel
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Country Code</label>
                    <input
                      type="text"
                      value={editingSchoolPolicy.country || 'CM'}
                      onChange={(e) => setEditingSchoolPolicy({ ...editingSchoolPolicy, country: e.target.value.toUpperCase() })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Default Language</label>
                    <select
                      value={editingSchoolPolicy.default_language || 'en'}
                      onChange={(e) => setEditingSchoolPolicy({ ...editingSchoolPolicy, default_language: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="en">English (en)</option>
                      <option value="fr">Français (fr)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Report Card Language</label>
                    <select
                      value={editingSchoolPolicy.report_card_language_mode || 'bilingual'}
                      onChange={(e) => setEditingSchoolPolicy({ ...editingSchoolPolicy, report_card_language_mode: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="bilingual">Bilingual (EN / FR)</option>
                      <option value="section_based">Section Based</option>
                      <option value="en">English Only</option>
                      <option value="fr">French Only</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Default Currency</label>
                    <select
                      value={editingSchoolPolicy.default_currency || 'XAF'}
                      onChange={(e) => {
                        const code = e.target.value;
                        const match = govCurrencies.find((c) => c.code === code);
                        setEditingSchoolPolicy({
                          ...editingSchoolPolicy,
                          default_currency: code,
                          currency_display_format: match?.display_format || code,
                          decimal_precision: match?.decimal_precision ?? (code === 'XAF' ? 0 : 2),
                        });
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                    >
                      {govCurrencies.map((c) => (
                        <option key={c.code} value={c.code}>{c.code} ({c.display_format})</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(editingSchoolPolicy.multi_currency_enabled)}
                      onChange={(e) => setEditingSchoolPolicy({ ...editingSchoolPolicy, multi_currency_enabled: e.target.checked })}
                    />
                    Allow multi-currency display conversion
                  </label>
                  <button
                    type="submit"
                    disabled={busyAction === 'save_school_policy'}
                    className="px-4 py-1.5 bg-blue-700 text-white text-xs font-semibold rounded-lg"
                  >
                    Save School Policy
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 8: PUBLIC SITE CMS, SEO, ADSENSE & CONTACT INQUIRIES */}
      {/* ===================================================================== */}
      {tab === 'cms' && (
        <div className="space-y-6">
          {/* AdSense & Live Contact Readiness Audit */}
          {siteConfig && (() => {
            const isPlaceholderVal = (val: string) => {
              const s = String(val || '').trim();
              if (!s) return true;
              return /000\s*000|000\s*100|000\s*200|6XX|example\.com|placeholder/i.test(s);
            };
            const validPub = /^(?:ca-)?pub-\d{10,20}$/i.test(String(siteConfig.adsensePublisherId || '').trim());
            const mobileChannels = paymentMethods.filter((pm) => pm.provider_type === 'mobile_money' || pm.code === 'momo' || pm.code === 'om');
            const liveMobileReady = mobileChannels.length > 0 && mobileChannels.every((pm) => !pm.is_enabled || !isPlaceholderVal(pm.account_number));
            const checks = [
              { label: 'AdSense Publisher ID (ca-pub-...)', ok: validPub, detail: validPub ? siteConfig.adsensePublisherId : 'Add your real ca-pub- ID below' },
              { label: 'Authorized sellers (/ads.txt)', ok: Boolean(siteConfig.adsTxtContent?.includes('google.com, pub-')), detail: siteConfig.adsTxtContent?.includes('google.com, pub-') ? 'Ready (pub- format)' : 'Auto-fills when Publisher ID is saved' },
              { label: 'Live Support Email', ok: Boolean(siteConfig.supportEmail && !isPlaceholderVal(siteConfig.supportEmail)), detail: siteConfig.supportEmail || 'Missing' },
              { label: 'Live Support Phone', ok: !isPlaceholderVal(siteConfig.supportPhone), detail: isPlaceholderVal(siteConfig.supportPhone) ? 'Placeholder hidden on public site until updated' : siteConfig.supportPhone },
              { label: 'Mobile Money Merchant Numbers', ok: liveMobileReady, detail: liveMobileReady ? 'Live numbers configured' : 'Update MoMo / OM numbers below' },
              { label: 'Published SEO Guides', ok: cmsArticles.length >= 15, detail: `${cmsArticles.length} published guides · ${cmsPages.length} pages` },
              { label: 'Contact Form SMTP Delivery', ok: Boolean(statusData?.smtp?.configured), detail: statusData?.smtp?.configured ? 'SMTP configured for contact form' : 'Open SMTP tab to enable form' },
            ];
            return (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">AdSense &amp; Live Contact Readiness Check</h2>
                    <p className="text-xs text-slate-500">Placeholder phone or Mobile Money numbers are automatically hidden from public pages until replaced with live details.</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setTab('smtp')}
                      className="text-blue-700 hover:underline cursor-pointer"
                    >
                      Configure SMTP →
                    </button>
                    <a href="/ads.txt" target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">Open /ads.txt ↗</a>
                    <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">Open /sitemap.xml ↗</a>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {checks.map((c) => (
                    <div
                      key={c.label}
                      className={`rounded-lg border px-3 py-2 text-xs ${
                        c.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}
                    >
                      <div className="font-bold flex items-center justify-between gap-2">
                        <span>{c.label}</span>
                        <span>{c.ok ? 'READY' : 'ACTION'}</span>
                      </div>
                      <p className="text-[11px] opacity-85 mt-0.5 truncate">{c.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Site Branding, Live Contact, SEO & AdSense Settings */}
          {siteConfig && (
            <form onSubmit={handleSaveSiteConfig} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Public Website, Live Contact, SEO Meta &amp; Google AdSense</h2>
                  <p className="text-xs text-slate-500">
                    Updates <span className="font-mono">{siteConfig.domain || 'https://krrglobal.online'}</span>, Contact page, footer, <span className="font-mono">/ads.txt</span>, and AdSense script loading instantly.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={busyAction === 'save_cms_site'}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  {busyAction === 'save_cms_site' ? 'Publishing…' : 'Publish Site, Contact & AdSense Settings'}
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Platform Brand Name</label>
                  <input
                    type="text"
                    value={siteConfig.brandName || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, brandName: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Live Support Email *</label>
                  <input
                    type="email"
                    required
                    value={siteConfig.supportEmail || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, supportEmail: e.target.value })}
                    placeholder="support@yourdomain.com"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Live Support Phone</label>
                  <input
                    type="text"
                    value={siteConfig.supportPhone || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, supportPhone: e.target.value })}
                    placeholder="e.g. +237 671 234 567"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Office / Headquarters Address</label>
                  <input
                    type="text"
                    value={siteConfig.headquartersAddress || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, headquartersAddress: e.target.value })}
                    placeholder="City, Quarter / Street, Country"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Canonical Public Domain</label>
                  <input
                    type="url"
                    value={siteConfig.domain || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, domain: e.target.value })}
                    placeholder="https://krrglobal.online"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">SEO Meta Title</label>
                  <input
                    type="text"
                    value={siteConfig.seoTitle || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, seoTitle: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Google AdSense Publisher ID (ca-pub-...)</label>
                  <input
                    type="text"
                    value={siteConfig.adsensePublisherId || ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const pubOnly = raw.trim().replace(/^ca-/i, '');
                      setSiteConfig({
                        ...siteConfig,
                        adsensePublisherId: raw,
                        adsTxtContent: /^pub-\d{10,20}$/i.test(pubOnly)
                          ? `google.com, ${pubOnly}, DIRECT, f08c47fec0942fa0`
                          : siteConfig.adsTxtContent,
                      });
                    }}
                    placeholder="ca-pub-XXXXXXXXXXXXXXXX"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">SEO Meta Description</label>
                  <textarea
                    rows={2}
                    value={siteConfig.seoDescription || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, seoDescription: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 mt-1">
                    <input
                      type="checkbox"
                      checked={Boolean(siteConfig.adsenseEnabled)}
                      onChange={(e) => setSiteConfig({ ...siteConfig, adsenseEnabled: e.target.checked })}
                    />
                    <span>Load AdSense on Public Editorial Pages</span>
                  </label>
                  <textarea
                    rows={2}
                    value={siteConfig.adsTxtContent || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, adsTxtContent: e.target.value })}
                    className="w-full px-2 py-1 text-[11px] font-mono border border-slate-300 rounded"
                    placeholder="google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Homepage Headline</label>
                  <input
                    type="text"
                    value={siteConfig.heroTitle || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, heroTitle: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">SEO Keywords</label>
                  <input
                    type="text"
                    value={siteConfig.seoKeywords || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, seoKeywords: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Homepage Subtitle</label>
                  <textarea
                    rows={2}
                    value={siteConfig.heroSubtitle || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, heroSubtitle: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Primary CTA Button Label</label>
                  <input
                    type="text"
                    value={siteConfig.heroCtaLabel || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, heroCtaLabel: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Website Link URL (Footer &ldquo;Website&rdquo; Link)</label>
                  <input
                    type="url"
                    value={siteConfig.websiteUrl || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, websiteUrl: e.target.value })}
                    placeholder={siteConfig.domain || 'https://krrglobal.online'}
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Public Website Footer Text / Copyright</label>
                  <input
                    type="text"
                    value={siteConfig.footerText || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, footerText: e.target.value })}
                    placeholder={`© ${new Date().getFullYear()} ${siteConfig.brandName || 'KRR Global'}. All rights reserved.`}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Login &amp; Portal Footer Text</label>
                  <input
                    type="text"
                    value={siteConfig.loginFooterText || ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, loginFooterText: e.target.value })}
                    placeholder="Shown at the bottom of the school sign-in portal (defaults to Public Website Footer Text if empty)"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Custom Footer Links (one per line: Label | https://example.com)</label>
                  <textarea
                    rows={3}
                    value={siteConfig.footerLinksDraft ?? ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, footerLinksDraft: e.target.value })}
                    placeholder={'Admissions | https://krrglobal.online\nPrivacy Policy | /privacy-policy'}
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-3 pt-4 border-t border-slate-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-blue-700">
                    Progressive Web App (PWA) &amp; Cross-Device Download Settings
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Saved directly to Neon PostgreSQL and served dynamically in <span className="font-mono">/manifest.webmanifest</span>, browser theme bar, and the homepage Download App banner.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">PWA App Name</label>
                  <input
                    type="text"
                    value={siteConfig.pwaAppName ?? siteConfig.brandName ?? 'KRR Global'}
                    onChange={(e) => setSiteConfig({ ...siteConfig, pwaAppName: e.target.value })}
                    placeholder="KRR Global"
                    maxLength={60}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">PWA Short Name (max 12 chars)</label>
                  <input
                    type="text"
                    value={siteConfig.pwaShortName ?? 'KRR Global'}
                    onChange={(e) => setSiteConfig({ ...siteConfig, pwaShortName: e.target.value })}
                    placeholder="KRR Global"
                    maxLength={12}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={siteConfig.pwaInstallBannerEnabled !== false}
                      onChange={(e) => setSiteConfig({ ...siteConfig, pwaInstallBannerEnabled: e.target.checked })}
                      className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    Show Cross-Device App Download Section on Homepage
                  </label>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">PWA Theme Color (Hex)</label>
                  <input
                    type="text"
                    value={siteConfig.pwaThemeColor ?? '#0f172a'}
                    onChange={(e) => setSiteConfig({ ...siteConfig, pwaThemeColor: e.target.value })}
                    placeholder="#0f172a"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">PWA Splash Background (Hex)</label>
                  <input
                    type="text"
                    value={siteConfig.pwaBackgroundColor ?? '#0f172a'}
                    onChange={(e) => setSiteConfig({ ...siteConfig, pwaBackgroundColor: e.target.value })}
                    placeholder="#0f172a"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">PWA App Description</label>
                  <input
                    type="text"
                    value={siteConfig.pwaDescription ?? ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, pwaDescription: e.target.value })}
                    placeholder="Unified multi-school academic administration, bursary ledger, QR report card verification, and institutional governance platform."
                    maxLength={300}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Homepage Download Banner Tagline</label>
                  <input
                    type="text"
                    value={siteConfig.pwaDownloadTagline ?? ''}
                    onChange={(e) => setSiteConfig({ ...siteConfig, pwaDownloadTagline: e.target.value })}
                    placeholder="Install KRR Global on Android, iPhone, iPad, Windows, Mac, or Chromebook for fast one-tap access."
                    maxLength={200}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Note: Changes to Website URL, Public Footer, Login Footer, Custom Footer Links, and PWA Install settings apply immediately across the public website and all portal login screens. Google AdSense scripts never load on login screens, password-reset screens, error pages, or authenticated school portals; when you save a <span className="font-mono">ca-pub-</span> ID above, <span className="font-mono">/ads.txt</span> automatically uses the required <span className="font-mono">pub-</span> format.
              </p>
            </form>
          )}

          {/* Inline Mobile Money & Payment Contact Details Editor */}
          {paymentMethods.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Mobile Money &amp; Payment Contact Details</h2>
                <p className="text-xs text-slate-500">
                  Update live MTN MoMo, Orange Money, or bank merchant numbers shown on Pricing, School Subscription Checkout, and the Parent Portal.
                </p>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {paymentMethods.map((pm) => {
                  const d = pmDrafts[pm.id] || {
                    name: pm.name || '',
                    accountName: pm.account_name || '',
                    accountNumber: pm.account_number || '',
                    ussdCode: pm.ussd_code || '',
                    instructions: pm.instructions || '',
                    currency: pm.currency || 'XAF',
                    isEnabled: Boolean(pm.is_enabled),
                  };
                  const updateField = (field: string, value: any) =>
                    setPmDrafts((prev) => ({ ...prev, [pm.id]: { ...d, [field]: value } }));
                  return (
                    <div key={pm.id} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-slate-900">{pm.name}</div>
                          <div className="text-[11px] font-mono text-slate-500 uppercase">{pm.code} · {d.currency}</div>
                        </div>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={Boolean(d.isEnabled)}
                            onChange={(e) => updateField('isEnabled', e.target.checked)}
                          />
                          <span>Active</span>
                        </label>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Registered Merchant / Account Name</label>
                          <input
                            type="text"
                            value={d.accountName}
                            onChange={(e) => updateField('accountName', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Live Mobile Money Number / Account</label>
                          <input
                            type="text"
                            value={d.accountNumber}
                            onChange={(e) => updateField('accountNumber', e.target.value)}
                            placeholder="e.g. +237 671 234 567"
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">USSD Code</label>
                          <input
                            type="text"
                            value={d.ussdCode}
                            onChange={(e) => updateField('ussdCode', e.target.value)}
                            placeholder="*126# / #150#"
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Currency</label>
                          <input
                            type="text"
                            value={d.currency}
                            onChange={(e) => updateField('currency', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Payment Instructions</label>
                        <textarea
                          rows={2}
                          value={d.instructions}
                          onChange={(e) => updateField('instructions', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={busyAction === `save_pm_${pm.id}`}
                        onClick={() => handleSaveQuickPaymentMethod(pm.id, pm.name)}
                        className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-bold rounded-lg cursor-pointer"
                      >
                        {busyAction === `save_pm_${pm.id}` ? 'Saving…' : `Save ${pm.code.toUpperCase()} Details`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Legal & Editorial Pages + Resource Articles */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSavePage} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">Edit &amp; Publish Public Pages</h3>
                <select
                  value={selectedPageSlug}
                  onChange={(e) => {
                    const slug = e.target.value;
                    setSelectedPageSlug(slug);
                    const found = cmsPages.find((p) => p.slug === slug);
                    if (found) {
                      setPageForm({
                        title: found.title,
                        metaDescription: found.meta_description || '',
                        category: found.category || 'editorial',
                        bodyMarkdown: found.body_markdown || '',
                        isPublished: Boolean(found.is_published),
                      });
                    }
                  }}
                  className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg"
                >
                  {cmsPages.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      /{p.slug} — {p.title} ({p.is_published ? 'Live' : 'Draft'})
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                required
                value={pageForm.title}
                onChange={(e) => setPageForm({ ...pageForm, title: e.target.value })}
                placeholder="Page Title"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={pageForm.metaDescription}
                onChange={(e) => setPageForm({ ...pageForm, metaDescription: e.target.value })}
                placeholder="SEO Meta Description (120-160 characters)"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <select
                  value={pageForm.category}
                  onChange={(e) => setPageForm({ ...pageForm, category: e.target.value })}
                  className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg"
                >
                  <option value="editorial">Editorial</option>
                  <option value="legal">Legal / Compliance</option>
                  <option value="product">Product</option>
                </select>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageForm.isPublished}
                    onChange={(e) => setPageForm({ ...pageForm, isPublished: e.target.checked })}
                  />
                  <span>Published on Live Site &amp; Sitemap</span>
                </label>
              </div>
              <textarea
                rows={7}
                required
                value={pageForm.bodyMarkdown}
                onChange={(e) => setPageForm({ ...pageForm, bodyMarkdown: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={busyAction === 'save_page'}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                {busyAction === 'save_page'
                  ? 'Saving to Neon…'
                  : pageForm.isPublished
                    ? 'Save & Publish Page Live'
                    : 'Save Page as Draft'}
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Editorial Resource Articles ({cmsArticles.length})</h3>
                {editingArticleId && (
                  <button
                    type="button"
                    onClick={resetArticleForm}
                    className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                  >
                    + New Article
                  </button>
                )}
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {cmsArticles.map((art) => (
                  <div key={art.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate flex items-center gap-1.5">
                        <span className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${art.is_published ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                        <span className="truncate">{art.title}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {art.is_published ? 'Published' : 'Draft'} · {art.category} · {art.read_minutes} min read
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEditArticle(art)}
                        className="text-blue-700 hover:underline text-[11px] font-semibold cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === `toggle_art_${art.id}`}
                        onClick={() => handleToggleArticlePublish(art)}
                        className="text-emerald-700 hover:underline text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {art.is_published ? 'Unpublish' : 'Republish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteArticle(art.id)}
                        className="text-rose-700 hover:underline text-[11px] font-semibold cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <form onSubmit={handlePublishArticle} className="space-y-2 pt-3 border-t border-slate-200">
                <div className="text-xs font-bold text-slate-800">
                  {editingArticleId ? 'Edit & Republish Resource Article' : 'Publish New SEO Resource Article'}
                </div>
                <input
                  type="text"
                  required
                  value={newArticle.title}
                  onChange={(e) => setNewArticle({ ...newArticle, title: e.target.value })}
                  placeholder="Article Headline"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newArticle.category}
                    onChange={(e) => setNewArticle({ ...newArticle, category: e.target.value })}
                    placeholder="Category"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={newArticle.readMinutes}
                    onChange={(e) => setNewArticle({ ...newArticle, readMinutes: e.target.value })}
                    placeholder="Read mins"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={newArticle.summary}
                  onChange={(e) => setNewArticle({ ...newArticle, summary: e.target.value })}
                  placeholder="Concise summary for search snippets"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="url"
                    value={newArticle.coverImageUrl}
                    onChange={(e) => setNewArticle({ ...newArticle, coverImageUrl: e.target.value })}
                    placeholder="Cover Image URL (upload to Cloudinary / Supabase below)"
                    className="flex-1 min-w-[180px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                  />
                  <label className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-[11px] font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{articleUploadingCover ? 'Uploading…' : 'Upload Cover'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleUploadArticleCover}
                      className="hidden"
                      disabled={articleUploadingCover}
                    />
                  </label>
                </div>
                <textarea
                  rows={4}
                  required
                  value={newArticle.contentBody}
                  onChange={(e) => setNewArticle({ ...newArticle, contentBody: e.target.value })}
                  placeholder="Original educational governance content..."
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newArticle.isPublished}
                      onChange={(e) => setNewArticle({ ...newArticle, isPublished: e.target.checked })}
                    />
                    <span>Publish Live immediately</span>
                  </label>
                  <button
                    type="submit"
                    disabled={busyAction === 'save_article'}
                    className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-bold rounded-lg cursor-pointer"
                  >
                    {busyAction === 'save_article'
                      ? 'Saving…'
                      : editingArticleId
                        ? newArticle.isPublished
                          ? 'Save & Republish Live'
                          : 'Update Draft'
                        : newArticle.isPublished
                          ? 'Publish Article Live'
                          : 'Save Draft'}
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Public Contact Inquiries */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">Public Contact Form Inquiries ({inquiries.length})</h3>
            </div>
            <div className="divide-y divide-slate-100">
              {inquiries.length === 0 && (
                <div className="p-5 text-xs text-center text-slate-500">No inquiries submitted from the public contact page yet.</div>
              )}
              {inquiries.map((inq) => (
                <div key={inq.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="font-bold text-slate-900">
                      {inq.subject} — <span className="font-normal text-slate-600">{inq.full_name} ({inq.email})</span>
                    </div>
                    <div className="text-slate-600">{inq.message}</div>
                    <div className="text-[11px] text-slate-400">School: {inq.school_name || 'N/A'} · {inq.created_at}</div>
                  </div>
                  <select
                    value={inq.status}
                    onChange={(e) => handleUpdateInquiryStatus(inq.id, e.target.value as any)}
                    className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg shrink-0"
                  >
                    <option value="new">New</option>
                    <option value="reviewed">Reviewed</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Official KRR Global Platform Subscription Receipt Modal */}
      {saasReceiptPreview && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                  KRR Global Platform Subscription Receipt
                </div>
                <h3 className="text-lg font-extrabold text-slate-900 mt-0.5">{saasReceiptPreview.receipt_number}</h3>
                <div className="text-xs text-slate-500">
                  Invoice: <span className="font-mono">{saasReceiptPreview.invoice_number || 'N/A'}</span> · Status:{' '}
                  <strong className="uppercase text-emerald-700">{saasReceiptPreview.status}</strong>
                </div>
              </div>
              <QrCodeSvg
                value={`${getConfiguredApiBaseUrl()}/public/saas/receipts/verify/${encodeURIComponent(saasReceiptPreview.verification_code || saasReceiptPreview.receipt_number)}`}
                size={84}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div>
                <div className="text-slate-500">Subscribing School</div>
                <div className="font-bold text-slate-900">{saasReceiptPreview.school_name}</div>
                <div className="text-[11px] text-slate-500">{saasReceiptPreview.contact_email}</div>
              </div>
              <div>
                <div className="text-slate-500">Subscription Plan</div>
                <div className="font-bold text-slate-900">{saasReceiptPreview.plan_name}</div>
                <div className="text-[11px] text-slate-500 capitalize">Cycle: {saasReceiptPreview.billing_cycle}</div>
              </div>
              <div>
                <div className="text-slate-500">Amount Paid</div>
                <div className="font-extrabold text-emerald-700 tabular-nums">
                  {saasReceiptPreview.currency} {Number(saasReceiptPreview.amount).toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-500">{saasReceiptPreview.payment_method_name}</div>
              </div>
              <div>
                <div className="text-slate-500">Validity Window</div>
                <div className="font-mono text-slate-900">
                  {(saasReceiptPreview.starts_at || '').slice(0, 10) || 'Pending'} → {(saasReceiptPreview.expires_at || '').slice(0, 10) || '—'}
                </div>
                <div className="text-[11px] text-slate-500">Verified by: {saasReceiptPreview.verified_by || 'Super Admin'}</div>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 flex items-center justify-between">
              <span>Verification Code: <strong className="font-mono text-slate-800">{saasReceiptPreview.verification_code}</strong></span>
              <span>Channel Ref: <strong className="font-mono text-slate-800">{saasReceiptPreview.transaction_ref}</strong></span>
            </div>

            <div className="flex justify-end gap-2 pt-2 print:hidden">
              <button
                type="button"
                onClick={() => setSaasReceiptPreview(null)}
                className="px-3.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-slate-900 text-white rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Official KRR Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {tempPasswordModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-blue-700">
                  {tempPasswordModal.mode === 'approve' ? 'Approve School Subscription' : 'School Admin Access'}
                </p>
                <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
                  {tempPasswordModal.mode === 'approve'
                    ? `Approve ${tempPasswordModal.sub.school_name}`
                    : `Set Temporary Password for ${tempPasswordModal.sub.school_name}`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Login email: <strong className="font-mono text-slate-800">{tempPasswordModal.sub.contact_email}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={closeTempPasswordModal}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Close"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {tempPasswordSuccess ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Temporary Password Ready</span>
                  </div>
                  <p>{tempPasswordSuccess.message}</p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Login Email</span>
                    <span className="font-mono font-bold text-slate-900">{tempPasswordSuccess.email}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Temporary Password</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-blue-800">{tempPasswordSuccess.password}</span>
                      <button
                        type="button"
                        onClick={() => handleCopyTempPassword(tempPasswordSuccess.password)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 border border-slate-300 bg-white rounded text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {tempPasswordCopied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        {tempPasswordCopied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-600 pt-1 border-t border-slate-200">
                    Copy this password now before closing — it is stored securely as a hash and will not be shown again.
                    {tempPasswordSuccess.emailDelivered && ' A copy was also emailed to the school admin.'}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={closeTempPasswordModal}
                    className="px-4 py-2 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitTempPasswordModal} className="space-y-4">
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                  {tempPasswordModal.mode === 'approve'
                    ? 'Enter a temporary password below so the school admin can log in right away (they will be required to choose their own password immediately after signing in). Leave it blank to email a single-use activation link instead.'
                    : 'Set a one-time temporary password for this school Principal account. They must sign in at /login with this password and immediately enter their own new password.'}
                </div>

                {tempPasswordError && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
                    {tempPasswordError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      Temporary Login Password {tempPasswordModal.mode === 'approve' && '(optional)'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setTempPasswordInput(generateStrongTempPassword());
                        setTempPasswordCopied(false);
                      }}
                      className="text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      Generate strong password
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={tempPasswordShow ? 'text' : 'password'}
                      value={tempPasswordInput}
                      onChange={(e) => setTempPasswordInput(e.target.value)}
                      required={tempPasswordModal.mode === 'set'}
                      minLength={tempPasswordModal.mode === 'set' ? 8 : undefined}
                      placeholder={
                        tempPasswordModal.mode === 'approve'
                          ? 'Leave blank to email activation link'
                          : 'Min. 8 chars (A-Z, a-z, 0-9)'
                      }
                      className="w-full px-3 pr-20 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      {tempPasswordInput && (
                        <button
                          type="button"
                          onClick={() => handleCopyTempPassword(tempPasswordInput)}
                          className="p-1 text-slate-500 hover:text-slate-800"
                          title="Copy password"
                        >
                          {tempPasswordCopied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setTempPasswordShow((s) => !s)}
                        className="p-1 text-slate-500 hover:text-slate-800"
                        title={tempPasswordShow ? 'Hide password' : 'Show password'}
                      >
                        {tempPasswordShow ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Must include uppercase, lowercase, and numbers.
                  </p>
                </div>

                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tempPasswordSendEmail}
                    onChange={(e) => setTempPasswordSendEmail(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Also email this temporary password to <strong>{tempPasswordModal.sub.contact_email}</strong> (requires configured SMTP)
                  </span>
                </label>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeTempPasswordModal}
                    className="px-3.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyAction === `temp_pw_${tempPasswordModal.sub.id}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {busyAction === `temp_pw_${tempPasswordModal.sub.id}`
                      ? 'Saving...'
                      : tempPasswordModal.mode === 'approve'
                      ? 'Approve & Provision'
                      : 'Save Temporary Password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
