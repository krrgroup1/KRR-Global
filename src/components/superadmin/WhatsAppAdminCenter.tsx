import React, { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import {
  Activity,
  AlertCircle,
  BookOpen,
  Bot,
  CheckCircle2,
  Copy,
  FileText,
  Inbox,
  KeyRound,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';

type AdminTab =
  | 'analytics'
  | 'api'
  | 'ai'
  | 'kb'
  | 'templates'
  | 'rules'
  | 'inbox'
  | 'consents';

const KB_CATEGORIES = [
  'About KRR GLOBAL',
  'School registration',
  'Subscription plans',
  'Subscription activation',
  'MTN Mobile Money',
  'Orange Money',
  'Account management',
  'School dashboard usage',
  'Academic management',
  'Report cards',
  'Technical support',
  'Contact and assistance',
];

const ALL_ROLES = [
  'super_admin',
  'school_admin',
  'principal',
  'vice_principal',
  'bursar',
  'school_secretary',
  'hod',
  'exam_officer',
  'academic_coordinator',
  'teacher',
  'discipline_master',
  'security_supervisor',
  'student_welfare_officer',
  'staff',
  'guardian',
  'student',
];

export const WhatsAppAdminCenter: React.FC = () => {
  const [tab, setTab] = useState<AdminTab>('analytics');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  // Config state
  const [waConfig, setWaConfig] = useState<any>(null);
  const [waForm, setWaForm] = useState<any>({});
  const [testPhone, setTestPhone] = useState('');
  const [testMsg, setTestMsg] = useState('Hello! This is a live connection test from KRR Global WhatsApp Cloud API.');

  // AI state
  const [aiConfig, setAiConfig] = useState<any>(null);
  const [aiForm, setAiForm] = useState<any>({});
  const [allowedModels, setAllowedModels] = useState<string[]>([
    'gemini-helium',
    'gemini-3.5-flash-lite',
    'gemini-4-hydrogen',
  ]);
  const [geminiEnvConfigured, setGeminiEnvConfigured] = useState(false);
  const [previewPrompt, setPreviewPrompt] = useState('How much is the Standard Bilingual plan and how do I pay with MTN MoMo?');
  const [previewResult, setPreviewResult] = useState<any>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Analytics & messages
  const [analytics, setAnalytics] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [msgStatusFilter, setMsgStatusFilter] = useState('');

  // Knowledge base
  const [kbItems, setKbItems] = useState<any[]>([]);
  const [kbDraft, setKbDraft] = useState<any>({
    id: '',
    category: KB_CATEGORIES[0],
    title: '',
    content: '',
    keywords: '',
    language: 'both',
    priority: 80,
    isPublished: true,
  });

  // Templates
  const [templates, setTemplates] = useState<any[]>([]);
  const [tplDraft, setTplDraft] = useState<any>({
    name: '',
    language: 'en',
    category: 'UTILITY',
    headerText: '',
    bodyText: '',
    footerText: 'KRR Global',
    variables: 'recipient_name,school_name,summary',
    eventKey: '',
  });

  // Rules & school permissions
  const [rules, setRules] = useState<any[]>([]);
  const [schoolsPerms, setSchoolsPerms] = useState<any[]>([]);

  // Inbox & tickets
  const [conversations, setConversations] = useState<any[]>([]);
  const [selectedConv, setSelectedConv] = useState<any>(null);
  const [convMessages, setConvMessages] = useState<any[]>([]);
  const [replyText, setReplyText] = useState('');
  const [tickets, setTickets] = useState<any[]>([]);

  // Consents & audit logs
  const [consents, setConsents] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [aiLogs, setAiLogs] = useState<any[]>([]);
  const [consentDraft, setConsentDraft] = useState({
    schoolId: 'global',
    phone: '',
    displayName: '',
    consentStatus: 'opted_out' as 'opted_in' | 'opted_out',
    optOutReason: '',
  });

  const flash = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 6500);
  };

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/webhooks/whatsapp`
      : 'https://krrglobal.online/api/webhooks/whatsapp';

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const qs = msgStatusFilter ? `?status=${encodeURIComponent(msgStatusFilter)}` : '';
      const [aRes, mRes] = await Promise.all([
        apiClient.get('/admin/whatsapp/analytics'),
        apiClient.get(`/admin/whatsapp/messages${qs}`),
      ]);
      setAnalytics(aRes.summary);
      setMessages(mRes.messages || []);
    } catch (err: any) {
      flash('err', err?.message || 'Unable to load WhatsApp analytics.');
    } finally {
      setLoading(false);
    }
  }, [msgStatusFilter]);

  const loadApiConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/admin/whatsapp/config');
      setWaConfig(res.config);
      setWaForm({
        isEnabled: res.config.isEnabled,
        phoneNumberId: res.config.phoneNumberId || '',
        wabaId: res.config.wabaId || '',
        metaAppId: res.config.metaAppId || '',
        accessToken: '',
        appSecret: '',
        webhookVerifyToken: '',
        apiVersion: res.config.apiVersion || 'v22.0',
        defaultSenderName: res.config.defaultSenderName || 'KRR Global',
        businessDisplayName: res.config.businessDisplayName || '',
        defaultCountryCode: res.config.defaultCountryCode || '+237',
        maxRetries: res.config.maxRetries ?? 3,
        retryIntervalSeconds: res.config.retryIntervalSeconds ?? 120,
        dailySendLimit: res.config.dailySendLimit ?? 2000,
      });
    } catch (err: any) {
      flash('err', err?.message || 'Failed to load Meta WhatsApp configuration.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAiConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/admin/whatsapp/ai-config');
      setAiConfig(res.config);
      setAllowedModels(res.allowedModels || ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen']);
      setGeminiEnvConfigured(Boolean(res.geminiEnvConfigured));
      setAiForm({
        ...res.config,
        escalationKeywordsText: (res.config.escalationKeywords || []).join(', '),
      });
    } catch (err: any) {
      flash('err', err?.message || 'Failed to load Gemini AI configuration.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadKb = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/admin/whatsapp/knowledge-base');
      setKbItems(res.items || []);
    } catch (err: any) {
      flash('err', err?.message || 'Failed to load knowledge base.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/admin/whatsapp/templates');
      setTemplates(res.templates || []);
    } catch (err: any) {
      flash('err', err?.message || 'Failed to load templates.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRulesAndPerms = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, sRes] = await Promise.all([
        apiClient.get('/admin/whatsapp/notification-rules'),
        apiClient.get('/admin/whatsapp/school-permissions'),
      ]);
      setRules(rRes.rules || []);
      setSchoolsPerms(sRes.schools || []);
    } catch (err: any) {
      flash('err', err?.message || 'Failed to load rules and school permissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadInbox = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, tRes] = await Promise.all([
        apiClient.get('/admin/whatsapp/conversations'),
        apiClient.get('/admin/whatsapp/tickets'),
      ]);
      setConversations(cRes.conversations || []);
      setTickets(tRes.tickets || []);
    } catch (err: any) {
      flash('err', err?.message || 'Failed to load inbox.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadConsentsAndLogs = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, aRes, aiRes] = await Promise.all([
        apiClient.get('/admin/whatsapp/consents'),
        apiClient.get('/admin/whatsapp/audit-logs'),
        apiClient.get('/admin/whatsapp/ai-logs'),
      ]);
      setConsents(cRes.consents || []);
      setAuditLogs(aRes.logs || []);
      setAiLogs(aiRes.logs || []);
    } catch (err: any) {
      flash('err', err?.message || 'Failed to load consents and logs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'analytics') loadAnalytics();
    else if (tab === 'api') loadApiConfig();
    else if (tab === 'ai') loadAiConfig();
    else if (tab === 'kb') loadKb();
    else if (tab === 'templates') loadTemplates();
    else if (tab === 'rules') loadRulesAndPerms();
    else if (tab === 'inbox') loadInbox();
    else if (tab === 'consents') loadConsentsAndLogs();
  }, [tab, loadAnalytics, loadApiConfig, loadAiConfig, loadKb, loadTemplates, loadRulesAndPerms, loadInbox, loadConsentsAndLogs]);

  const openConversation = async (id: string) => {
    try {
      const res = await apiClient.get(`/admin/whatsapp/conversations/${id}`);
      setSelectedConv(res.conversation);
      setConvMessages(res.messages || []);
    } catch (err: any) {
      flash('err', err?.message || 'Failed to open conversation.');
    }
  };

  const handleSaveWaConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiClient.put('/admin/whatsapp/config', waForm);
      setWaConfig(res.config);
      setWaForm((prev: any) => ({ ...prev, accessToken: '', appSecret: '', webhookVerifyToken: '' }));
      flash('ok', 'Meta WhatsApp configuration saved to database (secrets encrypted).');
    } catch (err: any) {
      flash('err', err?.message || 'Failed to save configuration.');
    }
  };

  const handleTestWaConnection = async () => {
    try {
      const res = await apiClient.post('/admin/whatsapp/config/test');
      flash('ok', `Connected to Meta Cloud API: ${res.verifiedBusinessName || ''} ${res.verifiedPhoneDisplay || ''}`);
      await loadApiConfig();
    } catch (err: any) {
      flash('err', err?.message || 'Meta connection test failed.');
      await loadApiConfig();
    }
  };

  const handleTestSend = async () => {
    try {
      const res = await apiClient.post('/admin/whatsapp/config/test-send', { to: testPhone, message: testMsg });
      flash('ok', `Message accepted by Meta Cloud API (ID: ${res.metaMessageId || 'queued'}).`);
    } catch (err: any) {
      flash('err', err?.message || 'Test send failed.');
    }
  };

  const handleSaveAiConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...aiForm,
        escalationKeywords: String(aiForm.escalationKeywordsText || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      const res = await apiClient.put('/admin/whatsapp/ai-config', payload);
      setAiConfig(res.config);
      flash('ok', 'Gemini AI assistant settings saved to database.');
    } catch (err: any) {
      flash('err', err?.message || 'Failed to save AI configuration.');
    }
  };

  const handleTestGemini = async () => {
    try {
      const res = await apiClient.post('/admin/whatsapp/ai-config/test', {
        model: aiForm.model,
        thinkingLevel: aiForm.thinkingLevel,
      });
      flash('ok', `Gemini verified (${res.model}, ${res.latencyMs}ms): "${res.reply}"`);
      await loadAiConfig();
    } catch (err: any) {
      flash('err', err?.message || 'Gemini test failed.');
    }
  };

  const handlePreviewAi = async () => {
    setPreviewResult(null);
    try {
      const res = await apiClient.post('/admin/whatsapp/ai-config/preview', {
        message: previewPrompt,
        language: aiForm.responseLanguage || 'auto',
        overrideConfig: {
          assistantName: aiForm.assistantName,
          systemInstructions: aiForm.systemInstructions,
          model: aiForm.model,
          thinkingLevel: aiForm.thinkingLevel,
          responseStyle: aiForm.responseStyle,
          responseLength: aiForm.responseLength,
        },
      });
      setPreviewResult(res);
    } catch (err: any) {
      flash('err', err?.message || 'AI preview failed.');
    }
  };

  const handleSaveKb = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (kbDraft.id) {
        await apiClient.put(`/admin/whatsapp/knowledge-base/${kbDraft.id}`, kbDraft);
        flash('ok', 'Knowledge base entry updated.');
      } else {
        await apiClient.post('/admin/whatsapp/knowledge-base', kbDraft);
        flash('ok', 'Knowledge base entry created.');
      }
      setKbDraft({
        id: '',
        category: KB_CATEGORIES[0],
        title: '',
        content: '',
        keywords: '',
        language: 'both',
        priority: 80,
        isPublished: true,
      });
      await loadKb();
    } catch (err: any) {
      flash('err', err?.message || 'Failed to save knowledge base entry.');
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/admin/whatsapp/templates', tplDraft);
      flash('ok', 'Local template saved (marked Local Only until approved and synced from Meta).');
      setTplDraft({
        name: '',
        language: 'en',
        category: 'UTILITY',
        headerText: '',
        bodyText: '',
        footerText: 'KRR Global',
        variables: 'recipient_name,school_name,summary',
        eventKey: '',
      });
      await loadTemplates();
    } catch (err: any) {
      flash('err', err?.message || 'Failed to save template.');
    }
  };

  const handleSyncMetaTemplates = async () => {
    try {
      const res = await apiClient.post('/admin/whatsapp/templates/sync-meta');
      flash('ok', `Synced ${res.syncedCount} template(s) directly from Meta WABA.`);
      await loadTemplates();
    } catch (err: any) {
      flash('err', err?.message || 'Meta template sync failed.');
    }
  };

  const statusBadge = (status: string) => {
    const s = String(status || '').toLowerCase();
    const map: Record<string, string> = {
      connected: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      approved: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      delivered: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      read: 'bg-blue-100 text-blue-800 border-blue-200',
      accepted: 'bg-sky-100 text-sky-800 border-sky-200',
      sent: 'bg-sky-100 text-sky-800 border-sky-200',
      queued: 'bg-amber-100 text-amber-800 border-amber-200',
      scheduled: 'bg-indigo-100 text-indigo-800 border-indigo-200',
      local_only: 'bg-slate-100 text-slate-700 border-slate-200',
      pending: 'bg-amber-100 text-amber-800 border-amber-200',
      failed: 'bg-rose-100 text-rose-800 border-rose-200',
      error: 'bg-rose-100 text-rose-800 border-rose-200',
      not_configured: 'bg-slate-100 text-slate-600 border-slate-200',
      pending_human: 'bg-amber-100 text-amber-800 border-amber-200',
      human_takeover: 'bg-blue-100 text-blue-800 border-blue-200',
      ai_active: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      opted_out: 'bg-rose-100 text-rose-800 border-rose-200',
      opted_in: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    };
    return (
      <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded border ${map[s] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
        {s.replace(/_/g, ' ') || 'unknown'}
      </span>
    );
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<any> }> = [
    { id: 'analytics', label: 'Analytics & Queue', icon: Activity },
    { id: 'api', label: 'Meta Cloud API', icon: KeyRound },
    { id: 'ai', label: 'Gemini AI Assistant', icon: Bot },
    { id: 'kb', label: 'Knowledge Base', icon: BookOpen },
    { id: 'templates', label: 'Templates', icon: FileText },
    { id: 'rules', label: 'Rules & Schools', icon: ShieldCheck },
    { id: 'inbox', label: 'Inbox & Tickets', icon: Inbox },
    { id: 'consents', label: 'Consents & Logs', icon: UserCheck },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="bg-slate-900 text-white rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-300 text-xs font-semibold uppercase tracking-wider mb-1">
            <MessageSquare className="w-4 h-4" />
            Super Admin Communication Hub
          </div>
          <h1 className="text-2xl font-bold tracking-tight">WhatsApp Cloud API & Gemini AI Control Center</h1>
          <p className="text-slate-300 text-sm mt-1">
            Database-driven Meta WhatsApp messaging, bilingual Gemini AI support, delivery analytics, school permissions, and human escalation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (tab === 'analytics') loadAnalytics();
            else if (tab === 'api') loadApiConfig();
            else if (tab === 'ai') loadAiConfig();
            else if (tab === 'kb') loadKb();
            else if (tab === 'templates') loadTemplates();
            else if (tab === 'rules') loadRulesAndPerms();
            else if (tab === 'inbox') loadInbox();
            else loadConsentsAndLogs();
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium border border-slate-700 transition"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {notice && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-lg border text-sm ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition ${
                active ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ANALYTICS & QUEUE */}
      {tab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Total Messages', val: analytics?.totalMessages ?? 0, sub: `${analytics?.outboundCount ?? 0} out / ${analytics?.inboundCount ?? 0} in` },
              { label: 'Delivered / Read', val: `${analytics?.deliveredCount ?? 0} / ${analytics?.readCount ?? 0}`, sub: analytics?.deliveryRatePct != null ? `${analytics.deliveryRatePct}% delivery rate` : 'No outbound data yet' },
              { label: 'Failed / Queued', val: `${analytics?.failedCount ?? 0} / ${analytics?.queuedCount ?? 0}`, sub: `${analytics?.scheduledCampaigns ?? 0} scheduled campaigns` },
              { label: 'AI Interactions / Tickets', val: `${analytics?.aiInteractions ?? 0} / ${analytics?.openTickets ?? 0}`, sub: `${analytics?.aiEscalations ?? 0} escalations · ${analytics?.optedOutCount ?? 0} opted out` },
            ].map((card) => (
              <div key={card.label} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">{card.label}</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">{card.val}</div>
                <div className="text-xs text-slate-500 mt-1">{card.sub}</div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold text-slate-900">Message Log & Delivery Queue</h2>
              <div className="flex items-center gap-2">
                <select
                  value={msgStatusFilter}
                  onChange={(e) => setMsgStatusFilter(e.target.value)}
                  className="text-sm border border-slate-300 rounded-lg px-2.5 py-1.5"
                >
                  <option value="">All Statuses</option>
                  <option value="queued">Queued</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="accepted">Accepted by Meta</option>
                  <option value="sent">Sent</option>
                  <option value="delivered">Delivered</option>
                  <option value="read">Read</option>
                  <option value="failed">Failed</option>
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const r = await apiClient.post('/admin/whatsapp/queue/process');
                      flash(
                        'ok',
                        r.skippedReason
                          ? `Queue paused: ${r.skippedReason}.`
                          : `Processed ${r.processed}: ${r.accepted} accepted, ${r.retrying} retrying, ${r.failed} failed.`
                      );
                      loadAnalytics();
                    } catch (err: any) {
                      flash('err', err?.message || 'Queue dispatch failed.');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
                >
                  <Send className="w-3.5 h-3.5" />
                  Process Queue Now
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2 pr-3">Dir</th>
                    <th className="py-2 pr-3">Recipient</th>
                    <th className="py-2 pr-3">School / Category</th>
                    <th className="py-2 pr-3">Message</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {messages.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No WhatsApp messages recorded in the database yet.
                      </td>
                    </tr>
                  ) : (
                    messages.map((m) => (
                      <tr key={m.id} className="border-b border-slate-100 hover:bg-slate-50 align-top">
                        <td className="py-2.5 pr-3 font-medium text-xs uppercase">{m.direction}</td>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">{m.recipient_name || '—'}</div>
                          <div className="text-xs text-slate-500">{m.recipient_phone}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-600">
                          <div>{m.school_id}</div>
                          <div className="text-slate-400">{m.category}{m.ai_generated ? ' · AI' : ''}</div>
                        </td>
                        <td className="py-2.5 pr-3 max-w-xs">
                          <div className="line-clamp-2 text-slate-700">{m.body_text}</div>
                          {m.failure_reason && <div className="text-xs text-rose-600 mt-1">{m.failure_code}: {m.failure_reason}</div>}
                        </td>
                        <td className="py-2.5 pr-3">{statusBadge(m.status)}</td>
                        <td className="py-2.5 pr-3">
                          {m.status === 'failed' && m.direction === 'outbound' && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await apiClient.post(`/admin/whatsapp/messages/${m.id}/retry`);
                                  flash('ok', 'Message requeued for delivery.');
                                  loadAnalytics();
                                } catch (err: any) {
                                  flash('err', err?.message || 'Retry failed.');
                                }
                              }}
                              className="text-xs text-blue-600 hover:underline font-medium"
                            >
                              Retry
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* META CLOUD API CONFIG */}
      {tab === 'api' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleSaveWaConfig} className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Meta WhatsApp Cloud API Credentials</h2>
                <p className="text-xs text-slate-500">Secrets are encrypted at rest with AES-256-GCM and masked on every read.</p>
              </div>
              {statusBadge(waConfig?.connectionStatus || 'not_configured')}
            </div>

            {waConfig && !waConfig.encryptionKeyPersistent && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  <code>MASTER_SECRET_KEY</code> is not set in the server environment. Configure a persistent 32+ character key in production so encrypted Meta tokens survive restarts and serverless cold starts.
                </span>
              </div>
            )}

            <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
              <input
                type="checkbox"
                checked={Boolean(waForm.isEnabled)}
                onChange={(e) => setWaForm({ ...waForm, isEnabled: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-600"
              />
              Enable Meta WhatsApp Cloud API dispatching across platform
            </label>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Phone Number ID</label>
                <input
                  value={waForm.phoneNumberId || ''}
                  onChange={(e) => setWaForm({ ...waForm, phoneNumberId: e.target.value })}
                  placeholder="From Meta Developer App > WhatsApp > API Setup"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">WhatsApp Business Account ID (WABA)</label>
                <input
                  value={waForm.wabaId || ''}
                  onChange={(e) => setWaForm({ ...waForm, wabaId: e.target.value })}
                  placeholder="Required for Meta template sync"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Meta App ID</label>
                <input
                  value={waForm.metaAppId || ''}
                  onChange={(e) => setWaForm({ ...waForm, metaAppId: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Graph API Version</label>
                <input
                  value={waForm.apiVersion || 'v22.0'}
                  onChange={(e) => setWaForm({ ...waForm, apiVersion: e.target.value })}
                  placeholder="v22.0"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Permanent Access Token {waConfig?.hasAccessToken ? `(Stored: ${waConfig.accessTokenMasked} via ${waConfig.sources?.accessToken})` : '(Not set)'}
                </label>
                <input
                  type="password"
                  value={waForm.accessToken || ''}
                  onChange={(e) => setWaForm({ ...waForm, accessToken: e.target.value })}
                  placeholder="Leave blank to keep existing encrypted token"
                  autoComplete="new-password"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Meta App Secret (HMAC webhook) {waConfig?.hasAppSecret ? `(${waConfig.appSecretMasked})` : '(Not set)'}
                </label>
                <input
                  type="password"
                  value={waForm.appSecret || ''}
                  onChange={(e) => setWaForm({ ...waForm, appSecret: e.target.value })}
                  placeholder="Leave blank to keep existing secret"
                  autoComplete="new-password"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Webhook Verify Token {waConfig?.hasWebhookVerifyToken ? `(${waConfig.webhookVerifyTokenMasked})` : '(Not set)'}
                </label>
                <input
                  type="password"
                  value={waForm.webhookVerifyToken || ''}
                  onChange={(e) => setWaForm({ ...waForm, webhookVerifyToken: e.target.value })}
                  placeholder="Leave blank to keep existing verify token"
                  autoComplete="new-password"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Default Sender Display Name</label>
                <input
                  value={waForm.defaultSenderName || ''}
                  onChange={(e) => setWaForm({ ...waForm, defaultSenderName: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Default Country Code</label>
                <input
                  value={waForm.defaultCountryCode || '+237'}
                  onChange={(e) => setWaForm({ ...waForm, defaultCountryCode: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Max Retries</label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={waForm.maxRetries ?? 3}
                  onChange={(e) => setWaForm({ ...waForm, maxRetries: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Base Retry Interval (seconds)</label>
                <input
                  type="number"
                  min={30}
                  max={3600}
                  value={waForm.retryIntervalSeconds ?? 120}
                  onChange={(e) => setWaForm({ ...waForm, retryIntervalSeconds: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button type="submit" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">
                <Save className="w-4 h-4" />
                Save Configuration
              </button>
              <button
                type="button"
                onClick={handleTestWaConnection}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-slate-800 text-sm font-medium hover:bg-slate-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                Test Meta Connection
              </button>
            </div>
            {waConfig?.lastError && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                Last Meta API error: {waConfig.lastError}
              </div>
            )}
          </form>

          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="font-semibold text-slate-900">Webhook Callback URL</h3>
              <p className="text-xs text-slate-500">Register this URL inside your Meta App WhatsApp Webhook configuration and subscribe to <code>messages</code>.</p>
              <div className="flex items-center gap-2">
                <input readOnly value={webhookUrl} className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 font-mono" />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(webhookUrl);
                    flash('ok', 'Webhook URL copied.');
                  }}
                  className="p-2 rounded-lg border border-slate-300 hover:bg-slate-50"
                  title="Copy Webhook URL"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
              {waConfig?.verifiedPhoneDisplay && (
                <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                  Verified: <strong>{waConfig.verifiedBusinessName}</strong> ({waConfig.verifiedPhoneDisplay}) · Quality: {waConfig.qualityRating || 'N/A'}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="font-semibold text-slate-900">Send Real Test Message</h3>
              <input
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="+2376XXXXXXXX"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
              <textarea
                rows={3}
                value={testMsg}
                onChange={(e) => setTestMsg(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={handleTestSend}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
              >
                <Send className="w-4 h-4" />
                Send Test via Meta API
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GEMINI AI ASSISTANT */}
      {tab === 'ai' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleSaveAiConfig} className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Gemini WhatsApp AI Assistant</h2>
                <p className="text-xs text-slate-500">All prompts, rules, language preferences, and operating hours persist in PostgreSQL.</p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border ${
                  geminiEnvConfigured
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {geminiEnvConfigured ? 'Server GEMINI_API_KEY configured' : 'GEMINI_API_KEY not set in server env'}
              </span>
            </div>

            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
              For security, the Gemini API key is managed exclusively through your server environment variable (<code>GEMINI_API_KEY</code> in Settings &gt; Secrets or Vercel/Netlify env vars) and is never entered or exposed in the browser.
            </p>

            <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
              <input
                type="checkbox"
                checked={Boolean(aiForm.isEnabled)}
                onChange={(e) => setAiForm({ ...aiForm, isEnabled: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-600"
              />
              Enable automatic AI replies for inbound WhatsApp messages
            </label>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Assistant Name</label>
                <input
                  value={aiForm.assistantName || ''}
                  onChange={(e) => setAiForm({ ...aiForm, assistantName: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Gemini Model</label>
                <select
                  value={aiForm.model || 'gemini-helium'}
                  onChange={(e) => setAiForm({ ...aiForm, model: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                >
                  {allowedModels.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Thinking Level</label>
                <select
                  value={aiForm.thinkingLevel || 'low'}
                  onChange={(e) => setAiForm({ ...aiForm, thinkingLevel: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="minimal">Minimal (Fastest)</option>
                  <option value="low">Low (Recommended)</option>
                  <option value="medium">Medium</option>
                  <option value="high">High (Deep Reasoning)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Response Language</label>
                <select
                  value={aiForm.responseLanguage || 'auto'}
                  onChange={(e) => setAiForm({ ...aiForm, responseLanguage: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="auto">Auto-detect (English & French)</option>
                  <option value="en">English Only</option>
                  <option value="fr">French Only</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Tone / Style</label>
                <select
                  value={aiForm.responseStyle || 'professional'}
                  onChange={(e) => setAiForm({ ...aiForm, responseStyle: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="professional">Professional</option>
                  <option value="friendly">Friendly</option>
                  <option value="formal">Formal</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Response Length</label>
                <select
                  value={aiForm.responseLength || 'concise'}
                  onChange={(e) => setAiForm({ ...aiForm, responseLength: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="concise">Concise (WhatsApp-friendly)</option>
                  <option value="balanced">Balanced</option>
                  <option value="detailed">Detailed</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-600">System Instructions & Safety Guardrails</label>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Reset to Default
                </button>
              </div>
              <textarea
                rows={7}
                value={aiForm.systemInstructions || ''}
                onChange={(e) => setAiForm({ ...aiForm, systemInstructions: e.target.value })}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono text-xs"
              />
            </div>

            {confirmResetOpen && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>Reset system instructions back to the official KRR Global default?</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiClient.post('/admin/whatsapp/ai-config/reset-instructions');
                      setAiForm((prev: any) => ({ ...prev, systemInstructions: res.config.systemInstructions }));
                      setConfirmResetOpen(false);
                      flash('ok', 'Instructions reset to official defaults.');
                    }}
                    className="px-2.5 py-1 bg-amber-600 text-white rounded font-medium"
                  >
                    Confirm Reset
                  </button>
                  <button type="button" onClick={() => setConfirmResetOpen(false)} className="px-2.5 py-1 border border-slate-300 rounded bg-white">
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Welcome Message (EN)</label>
                <textarea rows={2} value={aiForm.welcomeMessageEn || ''} onChange={(e) => setAiForm({ ...aiForm, welcomeMessageEn: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Welcome Message (FR)</label>
                <textarea rows={2} value={aiForm.welcomeMessageFr || ''} onChange={(e) => setAiForm({ ...aiForm, welcomeMessageFr: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Escalation Keywords (comma-separated)</label>
                <input value={aiForm.escalationKeywordsText || ''} onChange={(e) => setAiForm({ ...aiForm, escalationKeywordsText: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Human Support Email</label>
                <input value={aiForm.escalationContactEmail || ''} onChange={(e) => setAiForm({ ...aiForm, escalationContactEmail: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(aiForm.operatingHoursEnabled)}
                  onChange={(e) => setAiForm({ ...aiForm, operatingHoursEnabled: e.target.checked })}
                />
                Enforce Operating Hours ({aiForm.timezone || 'Africa/Douala'})
              </label>
              <input type="number" min={0} max={23} value={aiForm.operatingStartHour ?? 7} onChange={(e) => setAiForm({ ...aiForm, operatingStartHour: Number(e.target.value) })} className="w-16 border border-slate-300 rounded px-2 py-1 text-xs" />
              <span className="text-xs text-slate-500">to</span>
              <input type="number" min={1} max={24} value={aiForm.operatingEndHour ?? 20} onChange={(e) => setAiForm({ ...aiForm, operatingEndHour: Number(e.target.value) })} className="w-16 border border-slate-300 rounded px-2 py-1 text-xs" />
            </div>

            <div className="flex flex-wrap gap-3">
              <button type="submit" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">
                <Save className="w-4 h-4" />
                Save AI Settings
              </button>
              <button
                type="button"
                onClick={handleTestGemini}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-slate-800 text-sm font-medium hover:bg-slate-50"
              >
                <Sparkles className="w-4 h-4" />
                Test Gemini Connection
              </button>
            </div>
            {aiConfig?.lastTestedAt && (
              <div className="text-xs text-slate-500">
                Last tested: {new Date(aiConfig.lastTestedAt).toLocaleString()} · Status: <strong>{aiConfig.lastTestStatus}</strong>
                {aiConfig.lastTestError ? ` (${aiConfig.lastTestError})` : ''}
              </div>
            )}
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="font-semibold text-slate-900">Live Response Preview</h3>
            <p className="text-xs text-slate-500">Tests your real knowledge base matching and live Gemini response with current settings.</p>
            <textarea
              rows={3}
              value={previewPrompt}
              onChange={(e) => setPreviewPrompt(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={handlePreviewAi}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              <Bot className="w-4 h-4" />
              Generate Live Preview
            </button>
            {previewResult && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2">
                <div className="flex justify-between text-slate-500">
                  <span>{previewResult.model} · {previewResult.language.toUpperCase()}</span>
                  <span>{previewResult.latencyMs}ms</span>
                </div>
                <div className="text-slate-900 whitespace-pre-wrap">{previewResult.reply}</div>
                {previewResult.matchedKbTitles?.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 text-slate-500">
                    Matched KB: {previewResult.matchedKbTitles.join(', ')}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* KNOWLEDGE BASE */}
      {tab === 'kb' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleSaveKb} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit">
            <h3 className="font-semibold text-slate-900">{kbDraft.id ? 'Edit Knowledge Entry' : 'Add Knowledge Entry'}</h3>
            <select value={kbDraft.category} onChange={(e) => setKbDraft({ ...kbDraft, category: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm">
              {KB_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input required placeholder="Title" value={kbDraft.title} onChange={(e) => setKbDraft({ ...kbDraft, title: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            <textarea required rows={5} placeholder="Official verified answer content..." value={kbDraft.content} onChange={(e) => setKbDraft({ ...kbDraft, content: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Keywords (comma-separated)" value={kbDraft.keywords} onChange={(e) => setKbDraft({ ...kbDraft, keywords: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <select value={kbDraft.language} onChange={(e) => setKbDraft({ ...kbDraft, language: e.target.value })} className="border border-slate-300 rounded-lg px-2 py-2 text-sm">
                <option value="both">EN & FR</option>
                <option value="en">EN only</option>
                <option value="fr">FR only</option>
              </select>
              <input type="number" min={0} max={100} value={kbDraft.priority} onChange={(e) => setKbDraft({ ...kbDraft, priority: Number(e.target.value) })} className="border border-slate-300 rounded-lg px-2 py-2 text-sm" placeholder="Priority" />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={kbDraft.isPublished} onChange={(e) => setKbDraft({ ...kbDraft, isPublished: e.target.checked })} />
              Published (used by Gemini AI Assistant)
            </label>
            <div className="flex gap-2">
              <button type="submit" className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
                <Save className="w-4 h-4" /> Save
              </button>
              {kbDraft.id && (
                <button type="button" onClick={() => setKbDraft({ id: '', category: KB_CATEGORIES[0], title: '', content: '', keywords: '', language: 'both', priority: 80, isPublished: true })} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-semibold text-slate-900">Published & Draft Knowledge Base ({kbItems.length})</h3>
            <div className="divide-y divide-slate-100">
              {kbItems.map((item) => (
                <div key={item.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-blue-700 bg-blue-50 px-2 py-0.5 rounded">{item.category}</span>
                      <span className="text-[11px] text-slate-500">{item.language.toUpperCase()} · P{item.priority}</span>
                      {!item.isPublished && <span className="text-[11px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">Draft</span>}
                    </div>
                    <div className="font-medium text-slate-900 text-sm">{item.title}</div>
                    <p className="text-xs text-slate-600">{item.content}</p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setKbDraft({
                          id: item.id,
                          category: item.category,
                          title: item.title,
                          content: item.content,
                          keywords: (item.keywords || []).join(', '),
                          language: item.language,
                          priority: item.priority,
                          isPublished: item.isPublished,
                        })
                      }
                      className="text-xs text-blue-600 hover:underline font-medium"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClient.delete(`/admin/whatsapp/knowledge-base/${item.id}`);
                        flash('ok', 'Entry deleted.');
                        loadKb();
                      }}
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TEMPLATES */}
      {tab === 'templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreateTemplate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit">
            <h3 className="font-semibold text-slate-900">Create Local Template Draft</h3>
            <p className="text-xs text-slate-500">Local templates are clearly labeled <strong>Local Only</strong> and are never treated as Meta-approved until synced from your WABA.</p>
            <input required placeholder="template_name (lowercase_underscores)" value={tplDraft.name} onChange={(e) => setTplDraft({ ...tplDraft, name: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <select value={tplDraft.language} onChange={(e) => setTplDraft({ ...tplDraft, language: e.target.value })} className="border border-slate-300 rounded-lg px-2 py-2 text-sm">
                <option value="en">English</option>
                <option value="fr">French</option>
              </select>
              <select value={tplDraft.category} onChange={(e) => setTplDraft({ ...tplDraft, category: e.target.value })} className="border border-slate-300 rounded-lg px-2 py-2 text-sm">
                <option value="UTILITY">UTILITY</option>
                <option value="MARKETING">MARKETING</option>
                <option value="AUTHENTICATION">AUTHENTICATION</option>
              </select>
            </div>
            <textarea required rows={4} placeholder="Hello {{1}}, official update from {{2}}: {{3}}" value={tplDraft.bodyText} onChange={(e) => setTplDraft({ ...tplDraft, bodyText: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Variables (comma-separated)" value={tplDraft.variables} onChange={(e) => setTplDraft({ ...tplDraft, variables: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
              <Plus className="w-4 h-4" /> Save Local Draft
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-900">Templates ({templates.length})</h3>
              <button
                type="button"
                onClick={handleSyncMetaTemplates}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Sync Approved Templates from Meta
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {templates.map((t) => (
                <div key={t.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900">{t.name}</span>
                      <span className="text-[11px] uppercase bg-slate-100 px-1.5 py-0.5 rounded">{t.language}</span>
                      <span className="text-[11px] text-slate-500">{t.category} · {t.source === 'meta' ? 'Meta WABA' : 'Local'}</span>
                      {statusBadge(t.metaStatus)}
                    </div>
                    <p className="text-xs text-slate-600">{t.bodyText}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.delete(`/admin/whatsapp/templates/${t.id}`);
                      loadTemplates();
                    }}
                    className="text-rose-500 hover:text-rose-700 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* RULES & SCHOOL PERMISSIONS */}
      {tab === 'rules' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="font-semibold text-slate-900">Automated Notification Event Rules</h2>
            <div className="divide-y divide-slate-100">
              {rules.map((r) => (
                <div key={r.eventKey} className="py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div>
                    <div className="font-medium text-sm text-slate-900">{r.eventLabel}</div>
                    <div className="text-xs text-slate-500">{r.description}</div>
                    <div className="text-[11px] text-slate-400 mt-1">Roles: {(r.recipientRoles || []).join(', ')}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.put(`/admin/whatsapp/notification-rules/${r.eventKey}`, { isEnabled: !r.isEnabled });
                      flash('ok', `${r.eventLabel} ${!r.isEnabled ? 'enabled' : 'disabled'}.`);
                      loadRulesAndPerms();
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 ${
                      r.isEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {r.isEnabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="font-semibold text-slate-900">School WhatsApp Permissions & Daily Limits</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2 pr-3">School</th>
                    <th className="py-2 pr-3">Enabled</th>
                    <th className="py-2 pr-3">Bulk</th>
                    <th className="py-2 pr-3">Scheduled</th>
                    <th className="py-2 pr-3">Docs</th>
                    <th className="py-2 pr-3">Daily Limit</th>
                    <th className="py-2 pr-3">Used Today</th>
                  </tr>
                </thead>
                <tbody>
                  {schoolsPerms.map((s) => {
                    const saveSchool = async (patch: any) => {
                      await apiClient.put(`/admin/whatsapp/school-permissions/${s.schoolId}`, { ...s, ...patch });
                      flash('ok', `Updated permissions for ${s.schoolName}.`);
                      loadRulesAndPerms();
                    };
                    return (
                      <tr key={s.schoolId} className="border-b border-slate-100">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">{s.schoolName}</div>
                          <div className="text-xs text-slate-400">{s.tenantCode}</div>
                        </td>
                        <td className="py-2.5 pr-3"><input type="checkbox" checked={s.isEnabled} onChange={(e) => saveSchool({ isEnabled: e.target.checked })} /></td>
                        <td className="py-2.5 pr-3"><input type="checkbox" checked={s.allowBulk} onChange={(e) => saveSchool({ allowBulk: e.target.checked })} /></td>
                        <td className="py-2.5 pr-3"><input type="checkbox" checked={s.allowScheduled} onChange={(e) => saveSchool({ allowScheduled: e.target.checked })} /></td>
                        <td className="py-2.5 pr-3"><input type="checkbox" checked={s.allowDocuments} onChange={(e) => saveSchool({ allowDocuments: e.target.checked })} /></td>
                        <td className="py-2.5 pr-3">
                          <input
                            type="number"
                            defaultValue={s.dailyLimit}
                            onBlur={(e) => {
                              const v = Number(e.target.value);
                              if (v && v !== s.dailyLimit) saveSchool({ dailyLimit: v });
                            }}
                            className="w-24 border border-slate-300 rounded px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-600">{s.sentTodayCount} / {s.dailyLimit}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-slate-500">Default authorized sender roles per school include: {ALL_ROLES.slice(0, 6).join(', ')}.</p>
          </div>
        </div>
      )}

      {/* INBOX & TICKETS */}
      {tab === 'inbox' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 max-h-[540px] overflow-y-auto">
            <h3 className="font-semibold text-slate-900 text-sm mb-2">Conversations ({conversations.length})</h3>
            {conversations.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No inbound WhatsApp conversations yet.</p>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openConversation(c.id)}
                  className={`w-full text-left p-3 rounded-lg border transition ${
                    selectedConv?.id === c.id ? 'bg-blue-50 border-blue-300' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm text-slate-900 truncate">{c.contact_name || c.contact_phone}</span>
                    {statusBadge(c.status)}
                  </div>
                  <div className="text-xs text-slate-500 truncate mt-1">{c.last_message_preview}</div>
                </button>
              ))
            )}
          </div>

          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              {!selectedConv ? (
                <div className="py-12 text-center text-sm text-slate-500">Select a conversation to view messages, take over from AI, or reply manually.</div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <div className="font-semibold text-slate-900">{selectedConv.contact_name} ({selectedConv.contact_phone})</div>
                      <div className="text-xs text-slate-500">Language: {selectedConv.language} {selectedConv.assigned_user_name ? `· Assigned: ${selectedConv.assigned_user_name}` : ''}</div>
                    </div>
                    <div className="flex gap-2">
                      {selectedConv.status !== 'human_takeover' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiClient.post(`/admin/whatsapp/conversations/${selectedConv.id}/takeover`);
                            openConversation(selectedConv.id);
                            loadInbox();
                          }}
                          className="px-2.5 py-1 rounded bg-blue-600 text-white text-xs font-medium"
                        >
                          Take Over from AI
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiClient.post(`/admin/whatsapp/conversations/${selectedConv.id}/release`);
                            openConversation(selectedConv.id);
                            loadInbox();
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-medium"
                        >
                          Return to AI
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {convMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-2.5 rounded-lg text-xs max-w-[85%] ${
                          m.direction === 'inbound' ? 'bg-slate-100 text-slate-900' : 'bg-blue-600 text-white ml-auto'
                        }`}
                      >
                        <div>{m.body_text}</div>
                        <div className="text-[10px] opacity-75 mt-1">{m.ai_generated ? `AI (${m.model_used})` : m.direction} · {m.status}</div>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a human reply via WhatsApp Cloud API..."
                      className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!replyText.trim()) return;
                        try {
                          await apiClient.post(`/admin/whatsapp/conversations/${selectedConv.id}/reply`, { text: replyText });
                          setReplyText('');
                          openConversation(selectedConv.id);
                        } catch (err: any) {
                          flash('err', err?.message || 'Failed to send reply.');
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium"
                    >
                      Send
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="font-semibold text-slate-900 text-sm">Escalated Support Tickets ({tickets.length})</h3>
              {tickets.length === 0 ? (
                <p className="text-xs text-slate-500">No escalated support tickets yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {tickets.map((tk) => (
                    <div key={tk.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">{tk.ticket_number} — {tk.subject}</div>
                        <div className="text-slate-600">{tk.contact_name} ({tk.contact_phone}): {tk.summary}</div>
                      </div>
                      <select
                        value={tk.status}
                        onChange={async (e) => {
                          await apiClient.patch(`/admin/whatsapp/tickets/${tk.id}`, { status: e.target.value });
                          loadInbox();
                        }}
                        className="border border-slate-300 rounded px-2 py-1 text-xs"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                        <option value="closed">Closed</option>
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CONSENTS & AUDIT LOGS */}
      {tab === 'consents' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="font-semibold text-slate-900">Recipient Consent & Opt-Out Registry ({consents.length})</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiClient.post('/admin/whatsapp/consents', consentDraft);
                  flash('ok', 'Consent record saved.');
                  setConsentDraft({ schoolId: 'global', phone: '', displayName: '', consentStatus: 'opted_out', optOutReason: '' });
                  loadConsentsAndLogs();
                } catch (err: any) {
                  flash('err', err?.message || 'Failed to save consent.');
                }
              }}
              className="grid grid-cols-1 md:grid-cols-5 gap-2"
            >
              <input required placeholder="+2376XXXXXXXX" value={consentDraft.phone} onChange={(e) => setConsentDraft({ ...consentDraft, phone: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
              <input placeholder="Name (optional)" value={consentDraft.displayName} onChange={(e) => setConsentDraft({ ...consentDraft, displayName: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
              <select value={consentDraft.consentStatus} onChange={(e) => setConsentDraft({ ...consentDraft, consentStatus: e.target.value as any })} className="border border-slate-300 rounded-lg px-3 py-2 text-sm">
                <option value="opted_out">Opted Out (Block)</option>
                <option value="opted_in">Opted In (Allow)</option>
              </select>
              <input placeholder="Reason" value={consentDraft.optOutReason} onChange={(e) => setConsentDraft({ ...consentDraft, optOutReason: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
              <button type="submit" className="bg-blue-600 text-white rounded-lg text-sm font-medium px-3 py-2">Save Consent</button>
            </form>
            <div className="divide-y divide-slate-100 text-xs">
              {consents.map((c) => (
                <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-medium">{c.phone_e164}</span> · {c.display_name || '—'} · <span className="text-slate-500">{c.school_id} ({c.source})</span>
                  </div>
                  {statusBadge(c.consent_status)}
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 max-h-96 overflow-y-auto">
              <h3 className="font-semibold text-slate-900 text-sm">Immutable Audit Logs ({auditLogs.length})</h3>
              {auditLogs.map((l) => (
                <div key={l.id} className="py-2 border-b border-slate-100 text-xs">
                  <div className="font-medium text-slate-800">{l.action} · {l.actor_email}</div>
                  <div className="text-slate-600">{l.details}</div>
                </div>
              ))}
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 max-h-96 overflow-y-auto">
              <h3 className="font-semibold text-slate-900 text-sm">AI Interaction Logs ({aiLogs.length})</h3>
              {aiLogs.map((l) => (
                <div key={l.id} className="py-2 border-b border-slate-100 text-xs">
                  <div className="flex justify-between font-medium">
                    <span>{l.contact_phone} · {l.model_used}</span>
                    <span>{l.status} {l.latency_ms ? `(${l.latency_ms}ms)` : ''}</span>
                  </div>
                  <div className="text-slate-600 truncate">In: {l.inbound_text}</div>
                  {l.error_message && <div className="text-rose-600">{l.error_message}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
