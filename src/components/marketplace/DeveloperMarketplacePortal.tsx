import React, { useEffect, useState } from 'react';
import {
  Terminal,
  KeyRound,
  Layers,
  Activity,
  Webhook,
  BookOpen,
  Plus,
  Copy,
  Check,
  RotateCw,
  Trash2,
  Send,
  Play,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  ArrowLeft,
  Lock,
  Download,
  CreditCard,
  X,
  Archive,
  PauseCircle,
  PlayCircle,
} from 'lucide-react';
import { apiClient, getApiBaseUrl } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';

interface DeveloperMarketplacePortalProps {
  standalone?: boolean;
  onBackToSite?: () => void;
  onOpenSchoolLogin?: () => void;
}

type DevTab = 'catalog' | 'apps' | 'keys' | 'usage' | 'webhooks';

export const DeveloperMarketplacePortal: React.FC<DeveloperMarketplacePortalProps> = ({
  standalone = false,
  onBackToSite,
  onOpenSchoolLogin,
}) => {
  const { isAuthenticated, currentUser, establishSession, loginWithCredentials } = useAuth();
  const isDeveloperSession = isAuthenticated && (currentUser.role === 'developer' || currentUser.role === 'super_admin');

  const [tab, setTab] = useState<DevTab>('catalog');
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Public catalog data
  const [products, setProducts] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [openApiJson, setOpenApiJson] = useState<any>(null);

  // Authenticated developer overview data
  const [devAccount, setDevAccount] = useState<any>(null);
  const [apps, setApps] = useState<any[]>([]);
  const [licenses, setLicenses] = useState<any[]>([]);
  const [keys, setKeys] = useState<any[]>([]);
  const [usageLogs, setUsageLogs] = useState<any[]>([]);
  const [usageSummary, setUsageSummary] = useState<{ totalRequests: number; successfulRequests: number; avgLatencyMs: number }>({
    totalRequests: 0,
    successfulRequests: 0,
    avgLatencyMs: 0,
  });
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [webhookDeliveries, setWebhookDeliveries] = useState<any[]>([]);

  // Auth Forms (when browsing standalone unauthenticated)
  const [authMode, setAuthMode] = useState<'none' | 'register' | 'login'>('none');
  const [regForm, setRegForm] = useState({
    fullName: '',
    email: '',
    password: '',
    companyName: '',
    websiteUrl: '',
    country: 'CM',
  });
  const [loginForm, setLoginForm] = useState({ identifier: '', password: '' });
  const [authBusy, setAuthBusy] = useState(false);

  // App creation
  const [appForm, setAppForm] = useState({
    appName: '',
    description: '',
    callbackUrl: '',
    environment: 'sandbox',
    ipAllowlistCsv: '',
  });
  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [editingIpCsv, setEditingIpCsv] = useState<string>('');

  // License subscription
  const [licenseModalPlan, setLicenseModalPlan] = useState<any>(null);
  const [licenseForm, setLicenseForm] = useState({
    appId: '',
    billingCycle: 'monthly' as 'monthly' | 'annual',
    paymentMethodCode: 'momo',
    payerPhone: '',
    transactionRef: '',
  });

  // Key creation
  const [keyForm, setKeyForm] = useState({
    appId: '',
    licenseId: '',
    environment: 'test' as 'test' | 'live',
    label: 'Primary Integration Key',
  });

  // One-time secret reveal modal (API Key or Webhook Signing Secret)
  const [revealedSecret, setRevealedSecret] = useState<{
    title: string;
    subtitle: string;
    secretValue: string;
    warning: string;
  } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Webhook creation
  const [webhookForm, setWebhookForm] = useState({
    appId: '',
    endpointUrl: '',
    events: ['admission.created', 'report_card.verified', 'receipt.verified'],
  });

  // Interactive Gateway Tester
  const [testerApiKey, setTesterApiKey] = useState('');
  const [testerEndpoint, setTesterEndpoint] = useState('/gateway/v1/schools/{schoolId}/structure');
  const [testerMethod, setTesterMethod] = useState<'GET' | 'POST'>('GET');
  const [testerBody, setTesterBody] = useState(
    '{\n  "applicantName": "Amina Bello",\n  "targetClassLevelId": "cl_form3",\n  "guardianName": "Moussa Bello",\n  "guardianPhone": "+237677001122"\n}'
  );
  const [testerResult, setTesterResult] = useState<{ status: number; latencyMs: number; body: any } | null>(null);
  const [testerBusy, setTesterBusy] = useState(false);

  const loadCatalogAndPortal = async () => {
    setLoading(true);
    try {
      const cat = await apiClient.get('/marketplace/catalog');
      setProducts(cat.products || []);
      setPlans(cat.plans || []);
      setPaymentMethods(cat.paymentMethods || []);
      if (cat.paymentMethods?.length && !licenseForm.paymentMethodCode) {
        setLicenseForm((p) => ({ ...p, paymentMethodCode: cat.paymentMethods[0].code }));
      }

      if (isDeveloperSession) {
        const ov = await apiClient.get('/developer/overview');
        setDevAccount(ov.developerAccount || null);
        const nextApps = ov.apps || [];
        const nextLicenses = ov.licenses || [];
        setApps(nextApps);
        setLicenses(nextLicenses);
        setKeys(ov.keys || []);
        setUsageLogs(ov.usageLogs || []);
        setUsageSummary(ov.usageSummary || { totalRequests: 0, successfulRequests: 0, avgLatencyMs: 0 });
        setWebhooks(ov.webhooks || []);
        setWebhookDeliveries(ov.webhookDeliveries || []);
        if (nextApps.length > 0) {
          setKeyForm((prev) => ({
            ...prev,
            appId: prev.appId || nextApps[0].id,
            licenseId:
              prev.licenseId ||
              nextLicenses.find((l: any) => l.status === 'active' && l.app_id === (prev.appId || nextApps[0].id))?.id ||
              nextLicenses.find((l: any) => l.status === 'active')?.id ||
              '',
          }));
          setWebhookForm((prev) => ({ ...prev, appId: prev.appId || nextApps[0].id }));
          setLicenseForm((prev) => ({ ...prev, appId: prev.appId || nextApps[0].id }));
        }
      }
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message || 'Unable to load Developer API Marketplace.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalogAndPortal();
  }, [isDeveloperSession]);

  const handleLoadOpenApi = async () => {
    try {
      const spec = await apiClient.get('/marketplace/openapi.json');
      setOpenApiJson(spec);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('openapi') || msg.toLowerCase().includes('403') || msg.toLowerCase().includes('plan')) {
        setBanner({
          type: 'err',
          text: msg || 'OpenAPI 3.1 schema access requires an active Enterprise API plan (or Super Admin session).',
        });
      } else {
        setBanner({ type: 'err', text: msg || 'Unable to load OpenAPI 3.1 specification.' });
      }
    }
  };

  const handleDownloadOpenApi = () => {
    if (!openApiJson) return;
    const blob = new Blob([JSON.stringify(openApiJson, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'krr-global-openapi-3.1.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyText = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRegisterDeveloper = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setBanner(null);
    try {
      const res = await apiClient.post('/developer/register', regForm);
      establishSession({
        token: res.token,
        user: res.user,
        permissions: res.permissions,
        portalResolution: res.portalResolution,
      });
      setAuthMode('none');
      setTab('apps');
      setBanner({ type: 'ok', text: 'Developer account activated! Register an app and subscribe a license to issue API keys.' });
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message || 'Developer registration failed.' });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDeveloperLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setBanner(null);
    try {
      await loginWithCredentials(loginForm.identifier, loginForm.password);
      setAuthMode('none');
      setTab('apps');
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message || 'Developer login failed.' });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCreateApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      const ipAllowlist = appForm.ipAllowlistCsv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiClient.post('/developer/apps', {
        appName: appForm.appName,
        description: appForm.description,
        callbackUrl: appForm.callbackUrl,
        environment: appForm.environment,
        ipAllowlist,
      });
      setAppForm({ appName: '', description: '', callbackUrl: '', environment: 'sandbox', ipAllowlistCsv: '' });
      setBanner({ type: 'ok', text: 'Developer application registered cleanly.' });
      await loadCatalogAndPortal();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleSaveAppIpAllowlist = async (appId: string) => {
    setBanner(null);
    try {
      const ipAllowlist = editingIpCsv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiClient.patch(`/developer/apps/${appId}`, { ipAllowlist });
      setEditingAppId(null);
      setEditingIpCsv('');
      setBanner({ type: 'ok', text: 'Application IP allowlist updated on server.' });
      await loadCatalogAndPortal();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message || 'Unable to update IP allowlist (requires IP allowlisting plan).' });
    }
  };

  const handleSubscribePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseModalPlan) return;
    const chosenAppId = licenseForm.appId || apps[0]?.id;
    if (!chosenAppId) {
      setBanner({ type: 'err', text: 'Register a developer application first before activating an API license.' });
      return;
    }
    setBanner(null);
    try {
      const res = await apiClient.post('/developer/licenses', {
        planId: licenseModalPlan.id,
        appId: chosenAppId,
        billingCycle: licenseForm.billingCycle,
        paymentMethodCode: licenseForm.paymentMethodCode,
        payerPhone: licenseForm.payerPhone,
        transactionRef: licenseForm.transactionRef,
      });
      setLicenseModalPlan(null);
      setBanner({
        type: 'ok',
        text:
          res.license?.status === 'active'
            ? 'Sandbox API license activated immediately! You can now issue API keys.'
            : 'Paid API license submitted for Super Admin MoMo/OM verification.',
      });
      await loadCatalogAndPortal();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleIssueKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await apiClient.post('/developer/keys', keyForm);
      setRevealedSecret({
        title: 'API Key Issued Successfully',
        subtitle: `${(res.keyRecord?.environment || keyForm.environment).toUpperCase()} Key · Prefix ${res.keyRecord?.key_prefix || ''}`,
        secretValue: res.apiKey,
        warning:
          res.revealOnceWarning ||
          'Copy this cryptographic key now. Only its HMAC-SHA256 hash is stored on the server — it cannot be retrieved again.',
      });
      await loadCatalogAndPortal();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleRotateKey = async (id: string) => {
    setBanner(null);
    try {
      const res = await apiClient.post(`/developer/keys/${id}/rotate`, {});
      setRevealedSecret({
        title: 'API Key Rotated (Previous Key Revoked)',
        subtitle: `New Key Prefix ${res.keyRecord?.key_prefix || ''}`,
        secretValue: res.apiKey,
        warning: res.revealOnceWarning || 'Store this rotated key securely right away. Your previous key was revoked immediately.',
      });
      await loadCatalogAndPortal();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleRevokeKey = async (id: string) => {
    try {
      await apiClient.delete(`/developer/keys/${id}`);
      setBanner({ type: 'ok', text: 'API key revoked permanently.' });
      await loadCatalogAndPortal();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await apiClient.post('/developer/webhooks', webhookForm);
      setRevealedSecret({
        title: 'Signed Outbound Webhook Registered',
        subtitle: `Endpoint: ${res.webhook?.endpoint_url || webhookForm.endpointUrl}`,
        secretValue: res.signingSecret,
        warning:
          'Save this HMAC-SHA256 signing secret to verify X-Krr-Signature headers on incoming webhook deliveries.',
      });
      setWebhookForm((p) => ({ ...p, endpointUrl: '' }));
      await loadCatalogAndPortal();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleTestWebhook = async (id: string) => {
    setBanner(null);
    try {
      const res = await apiClient.post(`/developer/webhooks/${id}/test`, {});
      const first = res.results?.[0];
      setBanner({
        type: first?.status === 'delivered' ? 'ok' : 'err',
        text:
          first?.status === 'delivered'
            ? `Test event delivered cleanly (HTTP ${first.responseStatus}).`
            : `Test webhook status (${first?.status || 'failed'}): ${first?.error || 'Endpoint unreachable or blocked'}.`,
      });
      await loadCatalogAndPortal();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleDeleteWebhook = async (id: string) => {
    try {
      await apiClient.delete(`/developer/webhooks/${id}`);
      setBanner({ type: 'ok', text: 'Webhook endpoint removed.' });
      await loadCatalogAndPortal();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleToggleWebhook = async (id: string, currentActive: boolean) => {
    setBanner(null);
    try {
      await apiClient.patch(`/developer/webhooks/${id}`, { isActive: !currentActive });
      setBanner({
        type: 'ok',
        text: !currentActive ? 'Webhook endpoint resumed.' : 'Webhook endpoint paused.',
      });
      await loadCatalogAndPortal();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleRotateWebhookSecret = async (id: string, endpointUrl: string) => {
    setBanner(null);
    try {
      const res = await apiClient.post(`/developer/webhooks/${id}/rotate-secret`, {});
      setRevealedSecret({
        title: 'Webhook Signing Secret Rotated',
        subtitle: `Endpoint: ${endpointUrl}`,
        secretValue: res.signingSecret,
        warning:
          'Your previous HMAC-SHA256 secret is now invalid. Update your server to verify X-Krr-Signature with this new secret.',
      });
      await loadCatalogAndPortal();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleArchiveApp = async (id: string, appName: string) => {
    setBanner(null);
    try {
      await apiClient.delete(`/developer/apps/${id}`);
      setBanner({
        type: 'ok',
        text: `Application "${appName}" archived. Associated API keys were revoked and webhooks paused.`,
      });
      await loadCatalogAndPortal();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const handleRunGatewayTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testerApiKey.trim()) {
      setBanner({ type: 'err', text: 'Enter an active krr_test_... or krr_live_... API key to execute a gateway call.' });
      return;
    }
    setTesterBusy(true);
    setTesterResult(null);
    const start = performance.now();
    try {
      const cleanPath = testerEndpoint.startsWith('/') ? testerEndpoint : `/${testerEndpoint}`;
      const res = await fetch(`${getApiBaseUrl()}${cleanPath}`, {
        method: testerMethod,
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': testerApiKey.trim(),
        },
        body: testerMethod === 'POST' ? testerBody : undefined,
      });
      const text = await res.text();
      let parsed: any = text;
      try {
        parsed = JSON.parse(text);
      } catch {
        // leave text
      }
      setTesterResult({
        status: res.status,
        latencyMs: Math.round(performance.now() - start),
        body: parsed,
      });
      if (isDeveloperSession) await loadCatalogAndPortal();
    } catch (err: any) {
      setTesterResult({
        status: 0,
        latencyMs: Math.round(performance.now() - start),
        body: { error: err.message || 'Network request failed' },
      });
    } finally {
      setTesterBusy(false);
    }
  };

  const activeLicenses = licenses.filter((l) => l.status === 'active');

  return (
    <div className={standalone ? 'min-h-screen bg-slate-50 text-slate-900 flex flex-col' : 'p-6 max-w-7xl mx-auto space-y-6'}>
      {standalone && (
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {onBackToSite && (
                <button
                  type="button"
                  onClick={onBackToSite}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Public Site
                </button>
              )}
              <div>
                <span className="font-bold text-slate-950 text-base block leading-none">
                  KRR Global Developer Marketplace
                </span>
                <span className="text-[11px] text-slate-500 font-mono">/api/gateway/v1 · OpenAPI 3.1</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {onOpenSchoolLogin && (
                <button
                  type="button"
                  onClick={onOpenSchoolLogin}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-950"
                >
                  School Portal Login
                </button>
              )}
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-800"
              >
                Developer Sign In
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('register')}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Create Developer Account
              </button>
            </div>
          </div>
        </header>
      )}

      <div className={standalone ? 'max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1' : 'space-y-6'}>
        {/* Header Hero Banner */}
        <div className="bg-slate-950 text-white rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-slate-800">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-400">
              <Terminal className="w-3.5 h-3.5" />
              <span>KRR Global · REST API Gateway & Signed Webhook Platform</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              Developer API Marketplace & Integration Console
            </h1>
            <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
              Build Cameroon bilingual school portals, admissions bridges, fee verification integrations, and report-card authenticity verifiers backed by HMAC-SHA256 API keys and metered quotas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isDeveloperSession ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-xs">
                <div className="text-slate-400">Developer Account</div>
                <div className="font-bold text-white">{devAccount?.company_name || currentUser.displayName}</div>
                <div className="text-[11px] text-emerald-400 font-semibold mt-0.5 flex items-center gap-1 tabular-nums">
                  <ShieldCheck className="w-3 h-3" />
                  <span>{usageSummary.totalRequests.toLocaleString()} metered calls logged</span>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthMode('register')}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
              >
                Get Free Sandbox API Key →
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {[
            { id: 'catalog' as DevTab, label: 'API Catalog & OpenAPI Docs', icon: BookOpen, publicOk: true },
            { id: 'apps' as DevTab, label: 'Applications & Plans', icon: Layers, publicOk: true },
            { id: 'keys' as DevTab, label: 'API Keys & Secrets', icon: KeyRound, publicOk: false },
            { id: 'usage' as DevTab, label: 'Usage & Quota Analytics', icon: Activity, publicOk: false },
            { id: 'webhooks' as DevTab, label: 'Signed Webhooks', icon: Webhook, publicOk: false },
          ].map((t) => {
            const Icon = t.icon;
            const locked = !t.publicOk && !isDeveloperSession;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (locked) {
                    setAuthMode('register');
                    return;
                  }
                  setTab(t.id);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  tab === t.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {locked && <Lock className="w-3 h-3 text-slate-400" />}
              </button>
            );
          })}
        </div>

        {banner && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
              banner.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
            <button type="button" onClick={() => setBanner(null)} className="font-bold ml-2">
              ✕
            </button>
          </div>
        )}

        {/* TAB 1: CATALOG, OPENAPI 3.1 & LIVE TESTER */}
        {tab === 'catalog' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {loading && products.length === 0 && (
                <div className="col-span-full py-12 text-center text-xs text-slate-500">Loading API catalog...</div>
              )}
              {products.map((prod) => {
                const ep = prod.endpointPattern || prod.endpoint_pattern || '';
                const httpMethod = prod.httpMethod || prod.http_method || (String(ep).includes('/admissions') ? 'POST' : 'GET');
                const scopeLabel = Array.isArray(prod.requiredScopes) ? prod.requiredScopes.join(', ') : (prod.required_scope || 'structure:read');
                return (
                <div key={prod.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wide px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                        {httpMethod} · {prod.category}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">{scopeLabel}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{prod.name}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{prod.description}</p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <code className="text-[11px] font-mono text-slate-800 truncate">{ep}</code>
                    <button
                      type="button"
                      onClick={() => {
                        const demoPath = String(ep)
                          .replace(/^\/api/, '')
                          .replace(':schoolId', '{schoolId}')
                          .replace(':code', 'KRR-RC-DEMO');
                        setTesterMethod(httpMethod === 'POST' ? 'POST' : 'GET');
                        setTesterEndpoint(demoPath);
                      }}
                      className="text-[11px] font-semibold text-blue-700 hover:underline shrink-0"
                    >
                      Try →
                    </button>
                  </div>
                </div>
                );
              })}
            </div>

            {/* Interactive Live Gateway Tester & OpenAPI 3.1 Viewer */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={handleRunGatewayTest} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Live API Gateway Sandbox Tester</h2>
                    <p className="text-xs text-slate-500">Executes real authenticated requests against /api/gateway/v1/*</p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">Header: X-API-Key</span>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">X-API-Key</label>
                  <input
                    type="password"
                    value={testerApiKey}
                    onChange={(e) => setTesterApiKey(e.target.value)}
                    placeholder="krr_test_... or krr_live_..."
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <select
                    value={testerMethod}
                    onChange={(e) => setTesterMethod(e.target.value as 'GET' | 'POST')}
                    className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                  </select>
                  <input
                    type="text"
                    value={testerEndpoint}
                    onChange={(e) => setTesterEndpoint(e.target.value)}
                    className="col-span-3 px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                {testerMethod === 'POST' && (
                  <textarea
                    rows={4}
                    value={testerBody}
                    onChange={(e) => setTesterBody(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                )}
                <button
                  type="submit"
                  disabled={testerBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg disabled:opacity-60"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{testerBusy ? 'Sending Request...' : 'Execute Live Gateway Request'}</span>
                </button>
                {testerResult && (
                  <div className="rounded-xl border border-slate-200 bg-slate-950 text-slate-100 p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span>
                        HTTP Status:{' '}
                        <strong className={testerResult.status >= 200 && testerResult.status < 300 ? 'text-emerald-400' : 'text-amber-400'}>
                          {testerResult.status}
                        </strong>
                      </span>
                      <span className="tabular-nums text-slate-400">{testerResult.latencyMs} ms</span>
                    </div>
                    <pre className="overflow-x-auto max-h-56 text-[11px] font-mono text-slate-200">
                      {JSON.stringify(testerResult.body, null, 2)}
                    </pre>
                  </div>
                )}
              </form>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">OpenAPI 3.1 Machine Specification</h2>
                    <p className="text-xs text-slate-500">Live schema served at /api/marketplace/openapi.json</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleLoadOpenApi}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                    >
                      Load Spec
                    </button>
                    {openApiJson && (
                      <button
                        type="button"
                        onClick={handleDownloadOpenApi}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-bold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        JSON
                      </button>
                    )}
                  </div>
                </div>
                <pre className="rounded-xl bg-slate-950 text-slate-200 p-4 text-[11px] font-mono overflow-auto max-h-80">
                  {openApiJson
                    ? JSON.stringify(openApiJson, null, 2)
                    : '// Click "Load Spec" to inspect and export the live OpenAPI 3.1 document.'}
                </pre>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: APPS & API PLANS */}
        {tab === 'apps' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plans.map((pl) => {
                const monthlyPrice = Number(pl.monthlyPrice ?? pl.monthly_price ?? 0);
                const annualPrice = Number(pl.annualPrice ?? pl.annual_price ?? 0);
                const monthlyQuota = Number(pl.monthlyQuota ?? pl.monthly_quota ?? 0);
                const rateLimitPerMin = Number(pl.rateLimitPerMin ?? pl.rate_limit_per_min ?? 0);
                const burstLimit = Number(pl.burstLimit ?? pl.burst_limit ?? rateLimitPerMin);
                const maxApiKeys = Number(pl.maxApiKeys ?? pl.max_api_keys ?? 2);
                const ipAllowlistEnabled = Boolean(pl.ipAllowlistEnabled ?? pl.ip_allowlist_enabled);
                const openapiAccess = Boolean(pl.openapiAccess ?? pl.openapi_access);
                const multiTenantAccess = Boolean(pl.multiTenantAccess ?? pl.multi_tenant_access);
                const prioritySupport = Boolean(pl.prioritySupport ?? pl.priority_support);
                return (
                <div key={pl.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-extrabold text-slate-950">{pl.name}</span>
                      <span className="text-[11px] font-mono text-slate-500">{pl.code}</span>
                    </div>
                    <p className="text-xs text-slate-600">{pl.description}</p>
                    <div className="text-lg font-extrabold text-blue-700 tabular-nums">
                      {monthlyPrice === 0
                        ? 'Free Sandbox'
                        : `${pl.currency} ${monthlyPrice.toLocaleString()} / mo`}
                    </div>
                    <div className="text-[11px] text-slate-700 tabular-nums space-y-1 pt-1 border-t border-slate-100">
                      <div>{monthlyQuota.toLocaleString()} API requests / month</div>
                      <div>{rateLimitPerMin.toLocaleString()} req/min rate · {burstLimit.toLocaleString()} req/min burst</div>
                      <div>Up to {maxApiKeys} scoped live API keys{ipAllowlistEnabled ? ' + IP allowlisting' : ''}</div>
                      {openapiAccess && <div>OpenAPI 3.1 schema access</div>}
                      {multiTenantAccess && <div>Multi-school tenant access</div>}
                      {prioritySupport && <div>Priority engineering support</div>}
                      {annualPrice > 0 && (
                        <div className="text-slate-500 pt-0.5">Annual: {pl.currency} {annualPrice.toLocaleString()}</div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isDeveloperSession) {
                        setAuthMode('register');
                        return;
                      }
                      if (apps.length === 0) {
                        setBanner({ type: 'err', text: 'Register a developer application below first, then activate an API plan license.' });
                        return;
                      }
                      setLicenseModalPlan(pl);
                    }}
                    className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                  >
                    {monthlyPrice === 0 ? 'Activate Starter License' : 'Subscribe via MoMo / OM'}
                  </button>
                </div>
                );
              })}
            </div>

            {isDeveloperSession && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <h2 className="text-sm font-bold text-slate-900">Your Developer Applications ({apps.length})</h2>
                    {apps.length === 0 ? (
                      <div className="text-xs text-slate-500 py-4">Register your first app on the right to begin issuing API keys.</div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {apps.map((a) => {
                          let allowlistArr: string[] = [];
                          try {
                            const parsed = Array.isArray(a.ip_allowlist)
                              ? a.ip_allowlist
                              : a.ip_allowlist_json
                              ? JSON.parse(a.ip_allowlist_json)
                              : [];
                            if (Array.isArray(parsed)) allowlistArr = parsed;
                          } catch {
                            allowlistArr = [];
                          }
                          return (
                            <div key={a.id} className="py-3 space-y-2 text-xs">
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <div className="font-bold text-slate-900">{a.app_name}</div>
                                  <div className="text-[11px] text-slate-500">{a.description || a.callback_url || 'KRR Integration App'}</div>
                                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">{a.id}</div>
                                  <div className="text-[11px] text-slate-600 mt-1">
                                    IP Allowlist: <span className="font-mono">{allowlistArr.length ? allowlistArr.join(', ') : 'Any IP'}</span>
                                  </div>
                                </div>
                                <div className="flex flex-col items-end gap-1.5">
                                  <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                    {a.environment} · {a.status}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingAppId(editingAppId === a.id ? null : a.id);
                                        setEditingIpCsv(allowlistArr.join(', '));
                                      }}
                                      className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                                    >
                                      {editingAppId === a.id ? 'Close' : 'Edit IP Allowlist'}
                                    </button>
                                    {a.status !== 'archived' && (
                                      <button
                                        type="button"
                                        onClick={() => handleArchiveApp(a.id, a.app_name)}
                                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
                                      >
                                        <Archive className="w-3 h-3" />
                                        Archive
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                              {editingAppId === a.id && (
                                <div className="flex items-center gap-2 pt-1">
                                  <input
                                    type="text"
                                    value={editingIpCsv}
                                    onChange={(e) => setEditingIpCsv(e.target.value)}
                                    placeholder="e.g. 203.0.113.10, 10.0.0.0/24"
                                    className="flex-1 px-2.5 py-1 text-xs font-mono border border-slate-300 rounded"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveAppIpAllowlist(a.id)}
                                    className="px-3 py-1 bg-slate-900 text-white text-xs font-semibold rounded"
                                  >
                                    Save IPs
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <h2 className="text-sm font-bold text-slate-900">API Licenses ({licenses.length})</h2>
                    {licenses.length === 0 ? (
                      <div className="text-xs text-slate-500 py-3">No API licenses active yet. Choose a plan above.</div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {licenses.map((l) => {
                          const activeKeyCount = keys.filter((k) => k.license_id === l.id && k.status === 'active').length;
                          const maxKeys = Number(l.max_api_keys || 2);
                          return (
                            <div key={l.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                              <div>
                                <div className="font-bold text-slate-900">
                                  {l.plan_name} <span className="font-mono text-slate-500">({l.billing_cycle})</span>
                                </div>
                                <div className="text-[11px] text-slate-600 tabular-nums">
                                  Used: {Number(l.quota_used || 0).toLocaleString()} / {Number(l.monthly_quota).toLocaleString()} calls · Rate: {l.rate_limit_per_min}/min · Burst: {l.burst_limit || l.rate_limit_per_min}/min
                                </div>
                                <div className="text-[11px] text-slate-500 tabular-nums">
                                  Active Keys: {activeKeyCount} / {maxKeys}
                                  {Number(l.ip_allowlist_enabled) === 1 ? ' · IP Allowlist' : ''}
                                  {Number(l.openapi_access) === 1 ? ' · OpenAPI 3.1' : ''}
                                  {Number(l.multi_tenant_access) === 1 ? ' · Multi-Tenant' : ''}
                                  {Number(l.priority_support) === 1 ? ' · Priority Support' : ''}
                                  {l.expires_at ? ` · Expires ${String(l.expires_at).slice(0, 10)}` : ''}
                                </div>
                              </div>
                              <span
                                className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded border ${
                                  l.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : l.status === 'pending_approval'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                }`}
                              >
                                {String(l.status).replace(/_/g, ' ')}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <form onSubmit={handleCreateApp} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-blue-700" />
                    Register New Developer Application
                  </h2>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Application Name *</label>
                    <input
                      type="text"
                      required
                      value={appForm.appName}
                      onChange={(e) => setAppForm({ ...appForm, appName: e.target.value })}
                      placeholder="e.g. CampusConnect Parent Mobile App"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Environment</label>
                    <select
                      value={appForm.environment}
                      onChange={(e) => setAppForm({ ...appForm, environment: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="sandbox">Sandbox</option>
                      <option value="production">Production</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">HTTPS Callback URL (Optional)</label>
                    <input
                      type="url"
                      value={appForm.callbackUrl}
                      onChange={(e) => setAppForm({ ...appForm, callbackUrl: e.target.value })}
                      placeholder="https://example.cm/callback"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">IP Allowlist (comma-separated, Growth/Enterprise)</label>
                    <input
                      type="text"
                      value={appForm.ipAllowlistCsv}
                      onChange={(e) => setAppForm({ ...appForm, ipAllowlistCsv: e.target.value })}
                      placeholder="e.g. 203.0.113.10, 10.0.0.0/24"
                      className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                    <textarea
                      rows={3}
                      value={appForm.description}
                      onChange={(e) => setAppForm({ ...appForm, description: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button type="submit" className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg">
                    Create Application
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: CRYPTOGRAPHIC API KEYS */}
        {tab === 'keys' && isDeveloperSession && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h2 className="text-sm font-bold text-slate-900">Issued Cryptographic API Keys ({keys.length})</h2>
                <p className="text-xs text-slate-500">
                  Full tokens are revealed once upon issuance or rotation and stored solely as HMAC-SHA256 hashes.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4">Label & Prefix</th>
                      <th className="py-2.5 px-4">Env</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Last Used</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {keys.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500">
                          No API keys generated yet.
                        </td>
                      </tr>
                    )}
                    {keys.map((k) => (
                      <tr key={k.id}>
                        <td className="py-2.5 px-4">
                          <div className="font-bold text-slate-900">{k.label}</div>
                          <div className="font-mono text-[11px] text-slate-500">{k.key_prefix}••••••••</div>
                        </td>
                        <td className="py-2.5 px-4 uppercase font-mono text-[11px]">{k.environment}</td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded border ${
                              k.status === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {k.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-slate-500 tabular-nums">
                          {k.last_used_at ? String(k.last_used_at).slice(0, 16).replace('T', ' ') : 'Never'}
                        </td>
                        <td className="py-2.5 px-4 text-right space-x-2">
                          {k.status === 'active' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleRotateKey(k.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50 font-semibold"
                              >
                                <RotateCw className="w-3 h-3" />
                                Rotate
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRevokeKey(k.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 border border-rose-200 bg-rose-50 text-rose-700 rounded font-semibold"
                              >
                                Revoke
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

            <form onSubmit={handleIssueKey} className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit">
              <h2 className="text-sm font-bold text-slate-900">Issue New API Key</h2>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Application *</label>
                <select
                  required
                  value={keyForm.appId}
                  onChange={(e) => {
                    const nextApp = e.target.value;
                    const matchLic = activeLicenses.find((l) => l.app_id === nextApp)?.id || activeLicenses[0]?.id || '';
                    setKeyForm({ ...keyForm, appId: nextApp, licenseId: matchLic });
                  }}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {apps.length === 0 && <option value="">Create an application first</option>}
                  {apps.map((a) => (
                    <option key={a.id} value={a.id}>{a.app_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Active API License *</label>
                <select
                  required
                  value={keyForm.licenseId}
                  onChange={(e) => setKeyForm({ ...keyForm, licenseId: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {activeLicenses.length === 0 && <option value="">Activate an API license first</option>}
                  {activeLicenses.map((l) => {
                    const activeCount = keys.filter((k) => k.license_id === l.id && k.status === 'active').length;
                    return (
                      <option key={l.id} value={l.id}>
                        {l.plan_name} — {activeCount}/{Number(l.max_api_keys || 2)} active keys
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Environment</label>
                <select
                  value={keyForm.environment}
                  onChange={(e) => setKeyForm({ ...keyForm, environment: e.target.value as 'test' | 'live' })}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="test">Sandbox (krr_test_...)</option>
                  <option value="live">Production (krr_live_...)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Key Label *</label>
                <input
                  type="text"
                  required
                  value={keyForm.label}
                  onChange={(e) => setKeyForm({ ...keyForm, label: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={apps.length === 0 || activeLicenses.length === 0}
                className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg disabled:opacity-50"
              >
                Generate API Key
              </button>
            </form>
          </div>
        )}

        {/* TAB 4: USAGE & QUOTA ANALYTICS */}
        {tab === 'usage' && isDeveloperSession && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Total Gateway Requests</div>
                <div className="text-2xl font-extrabold text-slate-950 tabular-nums mt-1">
                  {usageSummary.totalRequests.toLocaleString()}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">2xx Responses</div>
                <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">
                  {usageSummary.successfulRequests.toLocaleString()}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Average Latency</div>
                <div className="text-2xl font-extrabold text-blue-700 tabular-nums mt-1">
                  {usageSummary.avgLatencyMs} ms
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h2 className="text-sm font-bold text-slate-900">Recent Metered Gateway Requests</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4">Method & Endpoint</th>
                      <th className="py-2.5 px-4">HTTP Status</th>
                      <th className="py-2.5 px-4 text-right">Latency</th>
                      <th className="py-2.5 px-4">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usageLogs.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-500">
                          No gateway calls recorded yet. Use the Sandbox Tester to execute a call.
                        </td>
                      </tr>
                    )}
                    {usageLogs.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2 px-4 font-mono">
                          <span className="font-bold text-slate-900 mr-2">{u.method || u.http_method}</span>
                          <span className="text-slate-700">{u.endpoint}</span>
                        </td>
                        <td className="py-2 px-4 font-mono tabular-nums">{u.status_code}</td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums">{u.latency_ms} ms</td>
                        <td className="py-2 px-4 text-slate-500 tabular-nums">
                          {String(u.created_at || '').slice(0, 19).replace('T', ' ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: SIGNED WEBHOOKS */}
        {tab === 'webhooks' && isDeveloperSession && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Registered Webhook Endpoints ({webhooks.length})</h2>
                <p className="text-xs text-slate-500">
                  Every event is signed using HMAC-SHA256 in the <code className="font-mono">X-Krr-Signature</code> header and protected against internal/SSRF destinations.
                </p>
                <div className="divide-y divide-slate-100">
                  {webhooks.length === 0 && (
                    <div className="py-6 text-xs text-slate-500">No webhook endpoints registered yet.</div>
                  )}
                  {webhooks.map((w) => (
                    <div key={w.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-slate-900 truncate">{w.endpoint_url}</div>
                        <div className="text-[11px] text-slate-500">
                          Status: {w.is_active ? 'active' : 'inactive'} · Secret: {w.secret_preview}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleWebhook(w.id, Boolean(w.is_active))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50 font-semibold cursor-pointer"
                        >
                          {w.is_active ? <PauseCircle className="w-3 h-3 text-amber-600" /> : <PlayCircle className="w-3 h-3 text-emerald-600" />}
                          {w.is_active ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRotateWebhookSecret(w.id, w.endpoint_url)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50 font-semibold cursor-pointer"
                        >
                          <RotateCw className="w-3 h-3 text-blue-600" />
                          Rotate Secret
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTestWebhook(w.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50 font-semibold cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          Send Test Event
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteWebhook(w.id)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          title="Delete webhook"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <form onSubmit={handleCreateWebhook} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit">
                <h2 className="text-sm font-bold text-slate-900">Register Outbound Webhook</h2>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Application *</label>
                  <select
                    required
                    value={webhookForm.appId}
                    onChange={(e) => setWebhookForm({ ...webhookForm, appId: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {apps.map((a) => (
                      <option key={a.id} value={a.id}>{a.app_name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">HTTPS Endpoint URL *</label>
                  <input
                    type="url"
                    required
                    value={webhookForm.endpointUrl}
                    onChange={(e) => setWebhookForm({ ...webhookForm, endpointUrl: e.target.value })}
                    placeholder="https://hooks.partner-app.com/krr"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={apps.length === 0}
                  className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg disabled:opacity-50"
                >
                  Save & Generate Signing Secret
                </button>
              </form>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-bold text-slate-900">Webhook Delivery Log ({webhookDeliveries.length})</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4">Event Type</th>
                      <th className="py-2.5 px-4">HTTP Status</th>
                      <th className="py-2.5 px-4">Outcome</th>
                      <th className="py-2.5 px-4">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {webhookDeliveries.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-500">
                          No webhook deliveries dispatched yet.
                        </td>
                      </tr>
                    )}
                    {webhookDeliveries.map((d) => (
                      <tr key={d.id}>
                        <td className="py-2 px-4 font-mono font-semibold text-slate-900">{d.event_type}</td>
                        <td className="py-2 px-4 font-mono tabular-nums">{d.response_status || '—'}</td>
                        <td className="py-2 px-4 uppercase text-[11px] font-semibold">{d.status}</td>
                        <td className="py-2 px-4 text-slate-500 tabular-nums">{String(d.created_at || '').slice(0, 19).replace('T', ' ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* License Checkout Modal */}
      {licenseModalPlan && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <form onSubmit={handleSubscribePlan} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">API Marketplace License</div>
                <h3 className="text-lg font-extrabold text-slate-950">{licenseModalPlan.name}</h3>
              </div>
              <button type="button" onClick={() => setLicenseModalPlan(null)} className="p-1 text-slate-500 hover:text-slate-900">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Link Application *</label>
                <select
                  required
                  value={licenseForm.appId || apps[0]?.id || ''}
                  onChange={(e) => setLicenseForm({ ...licenseForm, appId: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  {apps.map((a) => (
                    <option key={a.id} value={a.id}>{a.app_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Billing Cycle</label>
                <select
                  value={licenseForm.billingCycle}
                  onChange={(e) => setLicenseForm({ ...licenseForm, billingCycle: e.target.value as 'monthly' | 'annual' })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="monthly">Monthly ({licenseModalPlan.currency} {Number(licenseModalPlan.monthlyPrice ?? licenseModalPlan.monthly_price ?? 0).toLocaleString()})</option>
                  <option value="annual">Annual ({licenseModalPlan.currency} {Number(licenseModalPlan.annualPrice ?? licenseModalPlan.annual_price ?? 0).toLocaleString()})</option>
                </select>
              </div>
            </div>
            {Number(licenseModalPlan.monthlyPrice ?? licenseModalPlan.monthly_price ?? 0) > 0 && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payment Channel</label>
                  <select
                    value={licenseForm.paymentMethodCode}
                    onChange={(e) => setLicenseForm({ ...licenseForm, paymentMethodCode: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {paymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.code}>{pm.name} ({pm.accountNumber || pm.account_number})</option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Payer Phone (+237...)"
                  value={licenseForm.payerPhone}
                  onChange={(e) => setLicenseForm({ ...licenseForm, payerPhone: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="MoMo / OM Transaction Reference"
                  value={licenseForm.transactionRef}
                  onChange={(e) => setLicenseForm({ ...licenseForm, transactionRef: e.target.value })}
                  className="w-full px-3 py-1.5 font-mono border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <button type="submit" className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5">
              <CreditCard className="w-4 h-4" />
              <span>{Number(licenseModalPlan.monthlyPrice ?? licenseModalPlan.monthly_price ?? 0) === 0 ? 'Activate Sandbox License' : 'Submit License Payment'}</span>
            </button>
          </form>
        </div>
      )}

      {/* One-Time Secret Reveal Modal */}
      {revealedSecret && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">One-Time Cryptographic Secret</div>
                <h3 className="text-lg font-extrabold text-slate-950">{revealedSecret.title}</h3>
                <p className="text-xs text-slate-500">{revealedSecret.subtitle}</p>
              </div>
              <button type="button" onClick={() => setRevealedSecret(null)} className="p-1 text-slate-500 hover:text-slate-900">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3.5 bg-slate-950 text-emerald-300 rounded-xl font-mono text-xs break-all flex items-center justify-between gap-2">
              <span>{revealedSecret.secretValue}</span>
              <button
                type="button"
                onClick={() => handleCopyText(revealedSecret.secretValue)}
                className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-sans font-semibold shrink-0 inline-flex items-center gap-1"
              >
                {copiedSecret ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedSecret ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{revealedSecret.warning}</span>
            </div>
            <button
              type="button"
              onClick={() => setRevealedSecret(null)}
              className="w-full py-2 bg-slate-900 text-white text-xs font-bold rounded-lg"
            >
              I Have Stored This Key Securely
            </button>
          </div>
        </div>
      )}

      {/* Developer Sign Up / Sign In Modal */}
      {authMode !== 'none' && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">KRR Global Developer Portal</div>
                <h3 className="text-lg font-extrabold text-slate-950">
                  {authMode === 'register' ? 'Create Developer Account' : 'Developer Sign In'}
                </h3>
              </div>
              <button type="button" onClick={() => setAuthMode('none')} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            {authMode === 'register' ? (
              <form onSubmit={handleRegisterDeveloper} className="space-y-3 text-xs">
                <input
                  type="text"
                  required
                  placeholder="Full Name *"
                  value={regForm.fullName}
                  onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="email"
                  required
                  placeholder="Developer Email *"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Password (min 8 chars) *"
                  value={regForm.password}
                  onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Company / Organization Name"
                  value={regForm.companyName}
                  onChange={(e) => setRegForm({ ...regForm, companyName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="url"
                  placeholder="Website URL (https://...)"
                  value={regForm.websiteUrl}
                  onChange={(e) => setRegForm({ ...regForm, websiteUrl: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded-lg disabled:opacity-60"
                >
                  {authBusy ? 'Creating Account...' : 'Create Account & Enter Developer Portal'}
                </button>
                <div className="text-center pt-1">
                  <button type="button" onClick={() => setAuthMode('login')} className="text-blue-700 font-semibold hover:underline">
                    Already registered? Sign in here
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleDeveloperLogin} className="space-y-3 text-xs">
                <input
                  type="text"
                  required
                  placeholder="Developer Email or Username *"
                  value={loginForm.identifier}
                  onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="password"
                  required
                  placeholder="Password *"
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 bg-slate-900 text-white font-bold rounded-lg disabled:opacity-60"
                >
                  {authBusy ? 'Signing In...' : 'Sign In'}
                </button>
                <div className="text-center pt-1">
                  <button type="button" onClick={() => setAuthMode('register')} className="text-blue-700 font-semibold hover:underline">
                    Need a developer account? Register free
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
