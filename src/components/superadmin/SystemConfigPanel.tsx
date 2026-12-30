import React, { useEffect, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  HardDrive,
  CreditCard,
  Sparkles,
  Bell,
  Mail,
  MessageSquare,
  Save,
  Send,
  Lock,
  Activity,
} from 'lucide-react';

type StatusState = 'active' | 'saved' | 'invalid' | 'unavailable';

interface ConfigSummaryItem {
  key: string;
  label: string;
  category: string;
  status: StatusState;
  source: string;
  summary: string;
  detail: string;
  hasEncryptedSecrets: boolean;
  encryptionInvalid: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

const STATUS_BADGE: Record<StatusState, { label: string; cls: string; icon: React.ComponentType<any> }> = {
  active: { label: 'Active', cls: 'text-emerald-800 bg-emerald-50 border-emerald-300', icon: CheckCircle2 },
  saved: { label: 'Saved', cls: 'text-blue-800 bg-blue-50 border-blue-300', icon: ShieldCheck },
  invalid: { label: 'Invalid', cls: 'text-rose-800 bg-rose-50 border-rose-300', icon: XCircle },
  unavailable: { label: 'Not Set', cls: 'text-slate-700 bg-slate-100 border-slate-300', icon: AlertTriangle },
};

export const SystemConfigPanel: React.FC = () => {
  const [summary, setSummary] = useState<{ checkedAt: string; encryptionKeyPersistent: boolean; items: ConfigSummaryItem[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [diagnostics, setDiagnostics] = useState<any>(null);
  const [testEmailTo, setTestEmailTo] = useState('');

  // Storage Form (blank secret keeps existing encrypted secret in DB)
  const [storageForm, setStorageForm] = useState({
    supabaseUrl: '',
    supabaseServiceRoleKey: '',
    cloudinaryCloudName: '',
    cloudinaryApiKey: '',
    cloudinaryApiSecret: '',
    maxUploadMb: 25,
    signedUrlTtlSeconds: 300,
    hasSupabaseKey: false,
    supabaseKeyMasked: '',
    supabaseKeyStatus: 'empty',
    hasCloudinarySecret: false,
    cloudinarySecretMasked: '',
    cloudinarySecretStatus: 'empty',
  });

  // Payments Form
  const [payForm, setPayForm] = useState({
    mode: 'sandbox' as 'sandbox' | 'live',
    activeGateway: 'manual_momo_om',
    defaultCurrency: 'XAF',
    momoBaseUrl: 'https://sandbox.momodeveloper.mtn.com',
    momoApiUser: '',
    momoApiKey: '',
    momoSubscriptionKey: '',
    orangeClientId: '',
    orangeMerchantKey: '',
    orangeClientSecret: '',
    flutterwaveSecretKey: '',
    stripeSecretKey: '',
    paystackSecretKey: '',
    webhookSigningSecret: '',
    masked: {} as Record<string, string>,
    has: {} as Record<string, boolean>,
  });

  // AI Form
  const [aiForm, setAiForm] = useState({
    enabled: true,
    whatsappAiEnabled: true,
    ocrEnabled: true,
    model: 'gemini-helium',
    geminiApiKey: '',
    hasKey: false,
    keyMasked: '',
    source: 'none',
  });

  // Notification Defaults Form
  const [notifForm, setNotifForm] = useState({
    emailEnabled: true,
    whatsappEnabled: true,
    inAppEnabled: true,
    defaultLanguage: 'bilingual' as 'en' | 'fr' | 'bilingual',
    escalationEmail: '',
    quietHoursEnabled: false,
    quietHoursStart: '21:00',
    quietHoursEnd: '06:30',
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [sumRes, statusRes] = await Promise.all([
        apiClient.get('/infrastructure/configs/summary'),
        apiClient.get('/infrastructure/status'),
      ]);
      setSummary(sumRes);
      const settings = statusRes?.settings || {};

      if (settings.storage) {
        const s = settings.storage;
        setStorageForm((prev) => ({
          ...prev,
          supabaseUrl: s.supabaseUrl || '',
          supabaseServiceRoleKey: '',
          cloudinaryCloudName: s.cloudinaryCloudName || '',
          cloudinaryApiKey: s.cloudinaryApiKey || '',
          cloudinaryApiSecret: '',
          maxUploadMb: Number(s.maxUploadMb || 25),
          signedUrlTtlSeconds: Number(s.signedUrlTtlSeconds || 300),
          hasSupabaseKey: Boolean(s.hasSupabaseServiceRoleKey),
          supabaseKeyMasked: s.supabaseServiceRoleKeyMasked || '',
          supabaseKeyStatus: s.supabaseServiceRoleKeyStatus || 'empty',
          hasCloudinarySecret: Boolean(s.hasCloudinaryApiSecret),
          cloudinarySecretMasked: s.cloudinaryApiSecretMasked || '',
          cloudinarySecretStatus: s.cloudinaryApiSecretStatus || 'empty',
        }));
      }

      if (settings.payments) {
        const p = settings.payments;
        setPayForm((prev) => ({
          ...prev,
          mode: p.mode === 'live' ? 'live' : 'sandbox',
          activeGateway: p.activeGateway || 'manual_momo_om',
          defaultCurrency: p.defaultCurrency || 'XAF',
          momoBaseUrl: p.momoBaseUrl || 'https://sandbox.momodeveloper.mtn.com',
          momoApiUser: p.momoApiUser || '',
          orangeClientId: p.orangeClientId || '',
          orangeMerchantKey: p.orangeMerchantKey || '',
          momoApiKey: '',
          momoSubscriptionKey: '',
          orangeClientSecret: '',
          flutterwaveSecretKey: '',
          stripeSecretKey: '',
          paystackSecretKey: '',
          webhookSigningSecret: '',
          masked: {
            momoApiKey: p.momoApiKeyMasked || '',
            momoSubscriptionKey: p.momoSubscriptionKeyMasked || '',
            orangeClientSecret: p.orangeClientSecretMasked || '',
            flutterwaveSecretKey: p.flutterwaveSecretKeyMasked || '',
            stripeSecretKey: p.stripeSecretKeyMasked || '',
            paystackSecretKey: p.paystackSecretKeyMasked || '',
            webhookSigningSecret: p.webhookSigningSecretMasked || '',
          },
          has: {
            momoApiKey: Boolean(p.hasMomoApiKey),
            momoSubscriptionKey: Boolean(p.hasMomoSubscriptionKey),
            orangeClientSecret: Boolean(p.hasOrangeClientSecret),
            flutterwaveSecretKey: Boolean(p.hasFlutterwaveSecretKey),
            stripeSecretKey: Boolean(p.hasStripeSecretKey),
            paystackSecretKey: Boolean(p.hasPaystackSecretKey),
            webhookSigningSecret: Boolean(p.hasWebhookSigningSecret),
          },
        }));
      }

      if (settings.ai) {
        const a = settings.ai;
        setAiForm((prev) => ({
          ...prev,
          enabled: a.enabled !== false,
          whatsappAiEnabled: a.whatsappAiEnabled !== false,
          ocrEnabled: a.ocrEnabled !== false,
          model: a.model || 'gemini-helium',
          geminiApiKey: '',
          hasKey: Boolean(a.hasGeminiApiKey),
          keyMasked: a.geminiApiKeyMasked || '',
          source: a.source || 'none',
        }));
      }

      if (settings.notifications) {
        const n = settings.notifications;
        setNotifForm({
          emailEnabled: n.emailEnabled !== false,
          whatsappEnabled: n.whatsappEnabled !== false,
          inAppEnabled: n.inAppEnabled !== false,
          defaultLanguage: ['en', 'fr', 'bilingual'].includes(n.defaultLanguage) ? n.defaultLanguage : 'bilingual',
          escalationEmail: n.escalationEmail || '',
          quietHoursEnabled: Boolean(n.quietHoursEnabled),
          quietHoursStart: n.quietHoursStart || '21:00',
          quietHoursEnd: n.quietHoursEnd || '06:30',
        });
      }
    } catch (err: any) {
      setNotice({ ok: false, text: err?.message || 'Unable to load system configuration status.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const saveSection = async (key: string, payload: Record<string, any>, label: string) => {
    setBusy(`save:${key}`);
    setNotice(null);
    try {
      await apiClient.put(`/infrastructure/settings/${key}`, payload);
      setNotice({ ok: true, text: `${label} saved permanently and applied immediately.` });
      await loadAll();
    } catch (err: any) {
      setNotice({ ok: false, text: `Could not save ${label}: ${err?.message || 'Request failed'}` });
    } finally {
      setBusy(null);
    }
  };

  const runTest = async (actionKey: string, label: string, fn: () => Promise<any>) => {
    setBusy(actionKey);
    setNotice(null);
    try {
      const res = await fn();
      if (actionKey === 'validate_all') {
        setDiagnostics(res);
        setNotice({ ok: true, text: 'Completed live checks across database, email, storage, WhatsApp, payments, and AI.' });
      } else if (actionKey === 'smtp_send') {
        setNotice({ ok: true, text: `Test email sent successfully (Message ID: ${res.messageId || 'delivered'}).` });
      } else if (actionKey === 'smtp_test') {
        setNotice({
          ok: Boolean(res.connected),
          text: res.connected ? `SMTP connected to ${res.host}:${res.port}.` : `SMTP check failed: ${res.error || 'Not configured'}`,
        });
      } else if (actionKey === 'storage_test') {
        const sOk = res.supabase?.connected;
        const cOk = res.cloudinary?.connected;
        setNotice({
          ok: Boolean(sOk || cOk),
          text: `Supabase: ${sOk ? 'Connected' : res.supabase?.error || 'Not set'} · Cloudinary: ${cOk ? 'Connected' : res.cloudinary?.error || 'Not set'}`,
        });
      } else if (actionKey === 'wa_test') {
        setNotice({
          ok: Boolean(res.ok),
          text: res.ok ? `WhatsApp API connected (${res.verifiedPhoneDisplay || res.verifiedBusinessName || 'verified'}).` : `WhatsApp check failed: ${res.error || res.status}`,
        });
      } else if (actionKey === 'pay_test') {
        setDiagnostics((prev: any) => ({ ...(prev || {}), payments: res }));
        setNotice({
          ok: Boolean(res.ok),
          text: `Payment gateway check (${res.mode.toUpperCase()}): ${res.checks?.map((c: any) => `${c.gateway}: ${c.status}`).join(' · ')}`,
        });
      } else if (actionKey === 'ai_test') {
        setNotice({
          ok: Boolean(res.ok),
          text: res.ok ? `Gemini AI key verified for model ${res.model} (${res.source}).` : `AI check failed: ${res.error || res.status}`,
        });
      } else {
        setNotice({ ok: true, text: `${label} completed.` });
      }
      await loadAll();
    } catch (err: any) {
      setNotice({ ok: false, text: `${label} failed: ${err?.message || 'Error'}` });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Global Live Diagnostics */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Lock className="w-5 h-5 text-blue-700" />
            Permanent System Configuration &amp; Live Testing
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            All saved credentials are encrypted before entering PostgreSQL, never exposed to browsers, and apply immediately without restarting.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || busy !== null}
            onClick={loadAll}
            className="min-h-[42px] px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => runTest('validate_all', 'Validate All', () => apiClient.post('/infrastructure/configs/validate-all', {}))}
            className="min-h-[42px] px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Activity className="w-4 h-4" />
            {busy === 'validate_all' ? 'Testing All...' : 'Validate All Credentials'}
          </button>
        </div>
      </div>

      {summary && !summary.encryptionKeyPersistent && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 text-sm text-amber-950 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <strong>Production Key Notice:</strong> Set <code className="font-mono font-semibold">MASTER_SECRET_KEY</code> in your hosting environment variables so encrypted credentials remain decryptable across server restarts and redeployments.
          </div>
        </div>
      )}

      {notice && (
        <div
          className={`p-4 rounded-xl border text-sm font-medium flex items-start gap-2.5 ${
            notice.ok ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          {notice.ok ? <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" /> : <XCircle className="w-5 h-5 shrink-0 mt-0.5" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Unified Status Matrix */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {(summary?.items || []).map((item) => {
          const meta = STATUS_BADGE[item.status] || STATUS_BADGE.unavailable;
          const Icon = meta.icon;
          return (
            <div key={item.key} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm font-bold text-slate-900">{item.label}</div>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold border rounded shrink-0 ${meta.cls}`}>
                  <Icon className="w-3.5 h-3.5" />
                  {meta.label}
                </span>
              </div>
              <div className="text-sm text-slate-700 font-medium">{item.summary}</div>
              <div className="text-xs text-slate-500">
                Source: <span className="capitalize font-medium text-slate-700">{item.source}</span>
                {item.updatedBy ? ` · Updated by ${item.updatedBy}` : ''}
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Live Connection Test Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h3 className="text-base font-bold text-slate-900">One-Click Live Diagnostic Tests</h3>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => runTest('smtp_test', 'SMTP Test', () => apiClient.post('/infrastructure/smtp/test', {}))}
            className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer"
          >
            <Mail className="w-4 h-4 text-blue-700" />
            {busy === 'smtp_test' ? 'Testing...' : 'Test SMTP'}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => runTest('storage_test', 'Cloud Storage Test', () => apiClient.post('/infrastructure/storage/test', {}))}
            className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer"
          >
            <HardDrive className="w-4 h-4 text-blue-700" />
            {busy === 'storage_test' ? 'Testing...' : 'Test Cloud Storage'}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => runTest('wa_test', 'WhatsApp Test', () => apiClient.post('/infrastructure/whatsapp/test', {}))}
            className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4 text-emerald-700" />
            {busy === 'wa_test' ? 'Testing...' : 'Test WhatsApp API'}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => runTest('pay_test', 'Payment Gateway Test', () => apiClient.post('/infrastructure/payments/test', {}))}
            className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer"
          >
            <CreditCard className="w-4 h-4 text-blue-700" />
            {busy === 'pay_test' ? 'Testing...' : 'Test Payment Gateways'}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => runTest('ai_test', 'Gemini AI Test', () => apiClient.post('/infrastructure/ai/test', {}))}
            className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-blue-700" />
            {busy === 'ai_test' ? 'Testing...' : 'Test Gemini AI Key'}
          </button>
        </div>

        <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row gap-2.5">
          <input
            type="email"
            placeholder="Recipient email address for test email..."
            value={testEmailTo}
            onChange={(e) => setTestEmailTo(e.target.value)}
            className="flex-1 min-h-[42px] px-3.5 border border-slate-300 rounded-lg text-sm"
          />
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              runTest('smtp_send', 'Send Test Email', () =>
                apiClient.post('/infrastructure/smtp/send-test', { to: testEmailTo.trim() || undefined })
              )
            }
            className="min-h-[42px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            Send Test Email
          </button>
        </div>

        {diagnostics && (
          <div className="pt-3 border-t border-slate-200 text-xs text-slate-700 space-y-1.5">
            <div className="font-bold text-slate-900">Latest Diagnostic Snapshot ({String(diagnostics.checkedAt || new Date().toISOString()).slice(0, 19).replace('T', ' ')})</div>
            {diagnostics.database && (
              <div>• Database: <strong>{diagnostics.database.neonConnected ? 'Connected' : diagnostics.database.error || 'Disconnected'}</strong></div>
            )}
            {diagnostics.smtp && (
              <div>• SMTP: <strong>{diagnostics.smtp.connected ? 'Connected' : diagnostics.smtp.error || 'Not configured'}</strong></div>
            )}
            {diagnostics.supabase && (
              <div>• Supabase Storage: <strong>{diagnostics.supabase.connected ? `Connected (${diagnostics.supabase.bucketsFound?.length || 0} buckets)` : diagnostics.supabase.error || 'Not configured'}</strong></div>
            )}
            {diagnostics.cloudinary && (
              <div>• Cloudinary: <strong>{diagnostics.cloudinary.connected ? 'Connected' : diagnostics.cloudinary.error || 'Not configured'}</strong></div>
            )}
            {diagnostics.whatsapp && (
              <div>• WhatsApp API: <strong>{diagnostics.whatsapp.ok ? 'Connected' : diagnostics.whatsapp.error || diagnostics.whatsapp.status}</strong></div>
            )}
            {diagnostics.payments?.checks?.map((c: any) => (
              <div key={c.gateway}>• {c.gateway}: <strong>{c.status}</strong> — {c.message}</div>
            ))}
            {diagnostics.ai && (
              <div>• Gemini AI: <strong>{diagnostics.ai.ok ? `Active (${diagnostics.ai.model})` : diagnostics.ai.error || diagnostics.ai.status}</strong></div>
            )}
          </div>
        )}
      </div>

      {/* Encrypted Cloud Storage Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-blue-700" />
            Cloud Storage Credentials (Supabase &amp; Cloudinary)
          </h3>
          <span className="text-xs text-slate-500">Leave secret fields blank to keep existing saved keys</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">Supabase Project URL</span>
            <input
              type="url"
              placeholder="https://your-project.supabase.co"
              value={storageForm.supabaseUrl}
              onChange={(e) => setStorageForm({ ...storageForm, supabaseUrl: e.target.value })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">
              Supabase Service Role Key {storageForm.hasSupabaseKey ? `(${storageForm.supabaseKeyMasked})` : ''}
            </span>
            <input
              type="password"
              autoComplete="new-password"
              placeholder={storageForm.hasSupabaseKey ? 'Leave blank to keep saved key' : 'Enter service role key'}
              value={storageForm.supabaseServiceRoleKey}
              onChange={(e) => setStorageForm({ ...storageForm, supabaseServiceRoleKey: e.target.value })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">Cloudinary Cloud Name</span>
            <input
              type="text"
              placeholder="your-cloud-name"
              value={storageForm.cloudinaryCloudName}
              onChange={(e) => setStorageForm({ ...storageForm, cloudinaryCloudName: e.target.value })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">Cloudinary API Key</span>
            <input
              type="text"
              placeholder="API key"
              value={storageForm.cloudinaryApiKey}
              onChange={(e) => setStorageForm({ ...storageForm, cloudinaryApiKey: e.target.value })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">
              Cloudinary API Secret {storageForm.hasCloudinarySecret ? `(${storageForm.cloudinarySecretMasked})` : ''}
            </span>
            <input
              type="password"
              autoComplete="new-password"
              placeholder={storageForm.hasCloudinarySecret ? 'Leave blank to keep saved secret' : 'Enter API secret'}
              value={storageForm.cloudinaryApiSecret}
              onChange={(e) => setStorageForm({ ...storageForm, cloudinaryApiSecret: e.target.value })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-sm">
              <span className="font-semibold text-slate-800">Max Upload (MB)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={storageForm.maxUploadMb}
                onChange={(e) => setStorageForm({ ...storageForm, maxUploadMb: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg tabular-nums"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-semibold text-slate-800">Link Expiry (s)</span>
              <input
                type="number"
                min={30}
                max={86400}
                value={storageForm.signedUrlTtlSeconds}
                onChange={(e) => setStorageForm({ ...storageForm, signedUrlTtlSeconds: Number(e.target.value) })}
                className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg tabular-nums"
              />
            </label>
          </div>
        </div>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() =>
            saveSection(
              'storage',
              {
                supabaseUrl: storageForm.supabaseUrl,
                supabaseServiceRoleKey: storageForm.supabaseServiceRoleKey,
                cloudinaryCloudName: storageForm.cloudinaryCloudName,
                cloudinaryApiKey: storageForm.cloudinaryApiKey,
                cloudinaryApiSecret: storageForm.cloudinaryApiSecret,
                maxUploadMb: storageForm.maxUploadMb,
                signedUrlTtlSeconds: storageForm.signedUrlTtlSeconds,
              },
              'Cloud Storage Settings'
            )
          }
          className="min-h-[42px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          Save Storage Settings
        </button>
      </section>

      {/* Encrypted Payment Gateways Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-blue-700" />
          Payment Gateway API Credentials &amp; Webhook Secret
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">Environment Mode</span>
            <select
              value={payForm.mode}
              onChange={(e) => setPayForm({ ...payForm, mode: e.target.value === 'live' ? 'live' : 'sandbox' })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg bg-white"
            >
              <option value="sandbox">Sandbox / Testing</option>
              <option value="live">Live Production</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">Active Gateway</span>
            <select
              value={payForm.activeGateway}
              onChange={(e) => setPayForm({ ...payForm, activeGateway: e.target.value })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg bg-white"
            >
              <option value="manual_momo_om">Manual MTN MoMo &amp; Orange Money</option>
              <option value="mtn_momo_api">MTN MoMo API</option>
              <option value="orange_money_api">Orange Money API</option>
              <option value="flutterwave">Flutterwave</option>
              <option value="paystack">Paystack</option>
              <option value="stripe">Stripe</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">Default Currency</span>
            <input
              type="text"
              value={payForm.defaultCurrency}
              onChange={(e) => setPayForm({ ...payForm, defaultCurrency: e.target.value.toUpperCase() })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">MTN MoMo API Base URL</span>
            <input
              type="url"
              value={payForm.momoBaseUrl}
              onChange={(e) => setPayForm({ ...payForm, momoBaseUrl: e.target.value })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">
              Flutterwave Secret Key {payForm.has.flutterwaveSecretKey ? `(${payForm.masked.flutterwaveSecretKey})` : ''}
            </span>
            <input
              type="password"
              autoComplete="new-password"
              placeholder={payForm.has.flutterwaveSecretKey ? 'Leave blank to keep saved key' : 'FLWSECK-...'}
              value={payForm.flutterwaveSecretKey}
              onChange={(e) => setPayForm({ ...payForm, flutterwaveSecretKey: e.target.value })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">
              Paystack Secret Key {payForm.has.paystackSecretKey ? `(${payForm.masked.paystackSecretKey})` : ''}
            </span>
            <input
              type="password"
              autoComplete="new-password"
              placeholder={payForm.has.paystackSecretKey ? 'Leave blank to keep saved key' : 'sk_live_...'}
              value={payForm.paystackSecretKey}
              onChange={(e) => setPayForm({ ...payForm, paystackSecretKey: e.target.value })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">
              Stripe Secret Key {payForm.has.stripeSecretKey ? `(${payForm.masked.stripeSecretKey})` : ''}
            </span>
            <input
              type="password"
              autoComplete="new-password"
              placeholder={payForm.has.stripeSecretKey ? 'Leave blank to keep saved key' : 'sk_live_...'}
              value={payForm.stripeSecretKey}
              onChange={(e) => setPayForm({ ...payForm, stripeSecretKey: e.target.value })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">
              MTN MoMo API Key {payForm.has.momoApiKey ? `(${payForm.masked.momoApiKey})` : ''}
            </span>
            <input
              type="password"
              autoComplete="new-password"
              placeholder={payForm.has.momoApiKey ? 'Leave blank to keep saved key' : 'Enter MoMo API key'}
              value={payForm.momoApiKey}
              onChange={(e) => setPayForm({ ...payForm, momoApiKey: e.target.value })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-semibold text-slate-800">
              Webhook Signing Secret {payForm.has.webhookSigningSecret ? `(${payForm.masked.webhookSigningSecret})` : ''}
            </span>
            <input
              type="password"
              autoComplete="new-password"
              placeholder={payForm.has.webhookSigningSecret ? 'Leave blank to keep saved secret' : 'Enter webhook secret'}
              value={payForm.webhookSigningSecret}
              onChange={(e) => setPayForm({ ...payForm, webhookSigningSecret: e.target.value })}
              className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
            />
          </label>
        </div>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() =>
            saveSection(
              'payments',
              {
                mode: payForm.mode,
                activeGateway: payForm.activeGateway,
                defaultCurrency: payForm.defaultCurrency,
                momoBaseUrl: payForm.momoBaseUrl,
                momoApiUser: payForm.momoApiUser,
                momoApiKey: payForm.momoApiKey,
                momoSubscriptionKey: payForm.momoSubscriptionKey,
                orangeClientId: payForm.orangeClientId,
                orangeMerchantKey: payForm.orangeMerchantKey,
                orangeClientSecret: payForm.orangeClientSecret,
                flutterwaveSecretKey: payForm.flutterwaveSecretKey,
                stripeSecretKey: payForm.stripeSecretKey,
                paystackSecretKey: payForm.paystackSecretKey,
                webhookSigningSecret: payForm.webhookSigningSecret,
              },
              'Payment Gateway Settings'
            )
          }
          className="min-h-[42px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          Save Payment Settings
        </button>
      </section>

      {/* AI & Notifications Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-700" />
            Gemini AI Integration
          </h3>
          <div className="space-y-3 text-sm">
            <label className="space-y-1 block">
              <span className="font-semibold text-slate-800">
                Gemini API Key {aiForm.hasKey ? `(${aiForm.keyMasked} · ${aiForm.source})` : ''}
              </span>
              <input
                type="password"
                autoComplete="new-password"
                placeholder={aiForm.hasKey ? 'Leave blank to keep saved key' : 'Enter server-side Gemini API key'}
                value={aiForm.geminiApiKey}
                onChange={(e) => setAiForm({ ...aiForm, geminiApiKey: e.target.value })}
                className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
              />
            </label>
            <label className="space-y-1 block">
              <span className="font-semibold text-slate-800">Default Model</span>
              <input
                type="text"
                value={aiForm.model}
                onChange={(e) => setAiForm({ ...aiForm, model: e.target.value })}
                className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
              />
            </label>
            <div className="flex flex-wrap gap-4 pt-1">
              <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                <input type="checkbox" checked={aiForm.enabled} onChange={(e) => setAiForm({ ...aiForm, enabled: e.target.checked })} className="w-4 h-4" />
                Enable AI Features
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                <input type="checkbox" checked={aiForm.whatsappAiEnabled} onChange={(e) => setAiForm({ ...aiForm, whatsappAiEnabled: e.target.checked })} className="w-4 h-4" />
                WhatsApp Assistant
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                <input type="checkbox" checked={aiForm.ocrEnabled} onChange={(e) => setAiForm({ ...aiForm, ocrEnabled: e.target.checked })} className="w-4 h-4" />
                Report Booklet OCR
              </label>
            </div>
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              saveSection(
                'ai',
                {
                  enabled: aiForm.enabled,
                  whatsappAiEnabled: aiForm.whatsappAiEnabled,
                  ocrEnabled: aiForm.ocrEnabled,
                  model: aiForm.model,
                  geminiApiKey: aiForm.geminiApiKey,
                },
                'AI Settings'
              )
            }
            className="min-h-[42px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save AI Settings
          </button>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Bell className="w-5 h-5 text-blue-700" />
            Global Notification Preferences
          </h3>
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                <input type="checkbox" checked={notifForm.emailEnabled} onChange={(e) => setNotifForm({ ...notifForm, emailEnabled: e.target.checked })} className="w-4 h-4" />
                Email Alerts
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                <input type="checkbox" checked={notifForm.whatsappEnabled} onChange={(e) => setNotifForm({ ...notifForm, whatsappEnabled: e.target.checked })} className="w-4 h-4" />
                WhatsApp Alerts
              </label>
              <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                <input type="checkbox" checked={notifForm.inAppEnabled} onChange={(e) => setNotifForm({ ...notifForm, inAppEnabled: e.target.checked })} className="w-4 h-4" />
                In-App Alerts
              </label>
            </div>
            <label className="space-y-1 block">
              <span className="font-semibold text-slate-800">Default Notification Language</span>
              <select
                value={notifForm.defaultLanguage}
                onChange={(e) => setNotifForm({ ...notifForm, defaultLanguage: e.target.value as any })}
                className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg bg-white"
              >
                <option value="bilingual">Bilingual (English + Français)</option>
                <option value="en">English Only</option>
                <option value="fr">Français Only</option>
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="font-semibold text-slate-800">Escalation / Support Email</span>
              <input
                type="email"
                placeholder="alerts@krrglobal.online"
                value={notifForm.escalationEmail}
                onChange={(e) => setNotifForm({ ...notifForm, escalationEmail: e.target.value })}
                className="w-full min-h-[42px] px-3 border border-slate-300 rounded-lg"
              />
            </label>
            <div className="grid grid-cols-3 gap-2 items-end">
              <label className="inline-flex items-center gap-2 font-medium text-slate-800 min-h-[42px]">
                <input type="checkbox" checked={notifForm.quietHoursEnabled} onChange={(e) => setNotifForm({ ...notifForm, quietHoursEnabled: e.target.checked })} className="w-4 h-4" />
                Quiet Hours
              </label>
              <input
                type="time"
                value={notifForm.quietHoursStart}
                onChange={(e) => setNotifForm({ ...notifForm, quietHoursStart: e.target.value })}
                className="min-h-[42px] px-2.5 border border-slate-300 rounded-lg"
              />
              <input
                type="time"
                value={notifForm.quietHoursEnd}
                onChange={(e) => setNotifForm({ ...notifForm, quietHoursEnd: e.target.value })}
                className="min-h-[42px] px-2.5 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => saveSection('notifications', notifForm, 'Notification Preferences')}
            className="min-h-[42px] px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save Notification Preferences
          </button>
        </section>
      </div>
    </div>
  );
};
