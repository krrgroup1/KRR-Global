import React, { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import {
  AlertCircle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Eye,
  FileText,
  History,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';

type SchoolTab = 'compose' | 'campaigns' | 'history' | 'groups' | 'consents' | 'preferences';

const MESSAGE_CATEGORIES = [
  { value: 'announcement', label: 'Academic Announcement' },
  { value: 'fee_reminder', label: 'School Fee Reminder' },
  { value: 'receipt', label: 'Payment Receipt Notice' },
  { value: 'examination', label: 'Examination Announcement' },
  { value: 'meeting', label: 'School Meeting Reminder' },
  { value: 'emergency', label: 'Emergency Announcement' },
  { value: 'registration', label: 'Registration Confirmation' },
  { value: 'subscription', label: 'Subscription Reminder' },
];

export const SchoolWhatsAppPortal: React.FC = () => {
  const [tab, setTab] = useState<SchoolTab>('compose');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const [statusData, setStatusData] = useState<any>(null);
  const [meta, setMeta] = useState<{
    classes: any[];
    departments: any[];
    roles: any[];
    groups: any[];
    templates: any[];
  }>({ classes: [], departments: [], roles: [], groups: [], templates: [] });

  // Compose state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('announcement');
  const [mode, setMode] = useState<
    'all_parents' | 'all_students' | 'all_staff' | 'all_eligible' | 'roles' | 'classes' | 'departments' | 'group' | 'individuals'
  >('all_parents');
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [selectedDepts, setSelectedDepts] = useState<string[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [manualPhoneText, setManualPhoneText] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [messageBody, setMessageBody] = useState('Dear {{recipient_name}}, official update from {{school_name}}: ');
  const [documentUrl, setDocumentUrl] = useState('');
  const [documentName, setDocumentName] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [preview, setPreview] = useState<any>(null);

  // Lists
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [consents, setConsents] = useState<any[]>([]);
  const [prefs, setPrefs] = useState<any[]>([]);
  const [groupDraft, setGroupDraft] = useState({ name: '', description: '', filterRoles: [] as string[], filterClassIds: [] as string[] });
  const [consentDraft, setConsentDraft] = useState({ phone: '', displayName: '', consentStatus: 'opted_out' as 'opted_in' | 'opted_out', optOutReason: '' });

  const flash = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 6500);
  };

  const loadHeader = useCallback(async () => {
    try {
      const [sRes, mRes] = await Promise.all([
        apiClient.get('/whatsapp/status'),
        apiClient.get('/whatsapp/metadata'),
      ]);
      setStatusData(sRes);
      setMeta({
        classes: mRes.classes || [],
        departments: mRes.departments || [],
        roles: mRes.roles || [],
        groups: mRes.groups || [],
        templates: mRes.templates || [],
      });
    } catch (err: any) {
      flash('err', err?.message || 'Unable to load school WhatsApp status.');
    }
  }, []);

  const loadTabData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'campaigns') {
        const res = await apiClient.get('/whatsapp/campaigns');
        setCampaigns(res.campaigns || []);
      } else if (tab === 'history') {
        const res = await apiClient.get('/whatsapp/messages');
        setMessages(res.messages || []);
      } else if (tab === 'groups') {
        const res = await apiClient.get('/whatsapp/groups');
        setMeta((prev) => ({ ...prev, groups: res.groups || [] }));
      } else if (tab === 'consents') {
        const res = await apiClient.get('/whatsapp/consents');
        setConsents(res.consents || []);
      } else if (tab === 'preferences') {
        const res = await apiClient.get('/whatsapp/notification-preferences');
        setPrefs(res.rules || []);
      }
    } catch (err: any) {
      flash('err', err?.message || 'Failed to load data.');
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    loadHeader();
  }, [loadHeader]);

  useEffect(() => {
    loadTabData();
  }, [loadTabData]);

  const buildFilterPayload = () => {
    const manualPhones =
      mode === 'individuals'
        ? manualPhoneText
            .split(/[\n,;]+/)
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => {
              const parts = line.split(':').map((p) => p.trim());
              return parts.length >= 2 ? { phone: parts[0], name: parts.slice(1).join(': ') } : { phone: parts[0] };
            })
        : undefined;

    return {
      mode,
      roles: mode === 'roles' ? selectedRoles : undefined,
      classIds: mode === 'classes' ? selectedClasses : undefined,
      departmentIds: mode === 'departments' ? selectedDepts : undefined,
      groupId: mode === 'group' ? selectedGroupId : undefined,
      manualPhones,
    };
  };

  const handlePreviewRecipients = async () => {
    try {
      const res = await apiClient.post('/whatsapp/recipients/preview', buildFilterPayload());
      setPreview(res);
    } catch (err: any) {
      flash('err', err?.message || 'Failed to preview recipients.');
    }
  };

  const handleSendCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/whatsapp/campaigns', {
        title,
        category,
        filter: buildFilterPayload(),
        templateId: selectedTemplateId || undefined,
        messageBody,
        documentUrl: documentUrl.trim() || undefined,
        documentName: documentName.trim() || undefined,
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
      });
      const baseMsg = scheduledAt
        ? `Campaign scheduled for ${res.recipientSummary.validCount} recipient(s).`
        : res.platformReady
          ? `Campaign queued and dispatched for ${res.recipientSummary.validCount} recipient(s) (${res.recipientSummary.invalidPhoneCount} invalid, ${res.recipientSummary.optedOutCount} opted out).`
          : `Campaign saved to queue for ${res.recipientSummary.validCount} recipient(s). Delivery awaits Super Admin enabling Meta WhatsApp Cloud API credentials.`;
      flash('ok', baseMsg);
      setTitle('');
      setPreview(null);
      setScheduledAt('');
      loadHeader();
      setTab('campaigns');
    } catch (err: any) {
      flash('err', err?.message || 'Failed to submit WhatsApp campaign.');
    }
  };

  const toggleArr = (arr: string[], setArr: (v: string[]) => void, val: string) => {
    setArr(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
  };

  const statusPill = (s: string) => {
    const low = String(s || '').toLowerCase();
    const cls: Record<string, string> = {
      completed: 'bg-emerald-100 text-emerald-800',
      delivered: 'bg-emerald-100 text-emerald-800',
      read: 'bg-blue-100 text-blue-800',
      accepted: 'bg-sky-100 text-sky-800',
      sent: 'bg-sky-100 text-sky-800',
      queued: 'bg-amber-100 text-amber-800',
      scheduled: 'bg-indigo-100 text-indigo-800',
      partial: 'bg-amber-100 text-amber-800',
      failed: 'bg-rose-100 text-rose-800',
      cancelled: 'bg-slate-200 text-slate-600',
      opted_out: 'bg-rose-100 text-rose-800',
      opted_in: 'bg-emerald-100 text-emerald-800',
    };
    return <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${cls[low] || 'bg-slate-100 text-slate-700'}`}>{low.replace(/_/g, ' ')}</span>;
  };

  const tabs: Array<{ id: SchoolTab; label: string; icon: React.ComponentType<any> }> = [
    { id: 'compose', label: 'Compose & Schedule', icon: Send },
    { id: 'campaigns', label: 'Campaigns', icon: CalendarClock },
    { id: 'history', label: 'Delivery History', icon: History },
    { id: 'groups', label: 'Recipient Groups', icon: Users },
    { id: 'consents', label: 'Consents', icon: UserCheck },
    { id: 'preferences', label: 'Alerts', icon: Bell },
  ];

  const perms = statusData?.permissions;
  const ready = statusData?.platformConfigured && statusData?.platformEnabled;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="bg-slate-900 text-white rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-300 text-xs font-semibold uppercase tracking-wider mb-1">
            <MessageSquare className="w-4 h-4" />
            School WhatsApp Workspace
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Official WhatsApp Messaging Center</h1>
          <p className="text-slate-300 text-sm mt-1">
            Send personalized announcements, fee reminders, exam schedules, meeting notices, and PDF documents to verified school contacts.
          </p>
        </div>
        <div className="text-right text-xs space-y-1">
          <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border ${ready ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200' : 'bg-amber-500/20 border-amber-400/40 text-amber-200'}`}>
            {ready ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
            {ready ? 'Meta Cloud API Active' : 'Awaiting Platform WhatsApp Setup'}
          </div>
          {perms && (
            <div className="text-slate-300">
              Daily quota: <strong>{perms.sentTodayCount} / {perms.dailyLimit}</strong>
            </div>
          )}
        </div>
      </div>

      {notice && (
        <div className={`flex items-start gap-2.5 p-3.5 rounded-lg border text-sm ${notice.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {!ready && statusData && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-3.5 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Meta WhatsApp Cloud API is not yet configured or enabled by the Platform Super Administrator. Campaigns you create will be stored honestly in the database queue (<code>queued</code> / <code>scheduled</code>) and dispatched once real Meta credentials are active.
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition ${tab === t.id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => { loadHeader(); loadTabData(); }}
          className="ml-auto inline-flex items-center gap-1 px-2.5 py-2 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* COMPOSE & SCHEDULE */}
      {tab === 'compose' && (
        <form onSubmit={handleSendCampaign} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Campaign Title</label>
                <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. First Term PTA Meeting Reminder" className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Message Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm">
                  {MESSAGE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Target Audience</label>
              <select value={mode} onChange={(e) => { setMode(e.target.value as any); setPreview(null); }} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm">
                <option value="all_parents">All Parents & Guardians</option>
                <option value="all_students">All Students</option>
                <option value="all_staff">All Staff Members</option>
                <option value="all_eligible">All Eligible Registered Members</option>
                <option value="roles">Selected Roles (Multiple)</option>
                <option value="classes">Selected Classes</option>
                <option value="departments">Selected Departments</option>
                <option value="group">Custom Saved Recipient Group</option>
                <option value="individuals">Individual WhatsApp Numbers</option>
              </select>
            </div>

            {mode === 'roles' && (
              <div className="flex flex-wrap gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                {(meta.roles.length ? meta.roles : [
                  { code: 'guardian', name: 'Parent / Guardian' },
                  { code: 'student', name: 'Student' },
                  { code: 'teacher', name: 'Teacher' },
                  { code: 'principal', name: 'Principal' },
                  { code: 'vice_principal', name: 'Vice Principal' },
                  { code: 'bursar', name: 'Bursar' },
                  { code: 'school_secretary', name: 'Secretary' },
                  { code: 'discipline_master', name: 'Discipline Master' },
                  { code: 'security_supervisor', name: 'Security' },
                  { code: 'exam_officer', name: 'Exam Officer' },
                ]).map((r) => (
                  <button
                    key={r.code}
                    type="button"
                    onClick={() => toggleArr(selectedRoles, setSelectedRoles, r.code)}
                    className={`px-2.5 py-1 rounded text-xs font-medium border ${selectedRoles.includes(r.code) ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'}`}
                  >
                    {r.name}
                  </button>
                ))}
              </div>
            )}

            {mode === 'classes' && (
              <div className="flex flex-wrap gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                {meta.classes.length === 0 ? (
                  <span className="text-xs text-slate-500">No class levels found for this school.</span>
                ) : (
                  meta.classes.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleArr(selectedClasses, setSelectedClasses, c.id)}
                      className={`px-2.5 py-1 rounded text-xs font-medium border ${selectedClasses.includes(c.id) ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'}`}
                    >
                      {c.name}
                    </button>
                  ))
                )}
              </div>
            )}

            {mode === 'departments' && (
              <div className="flex flex-wrap gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                {meta.departments.length === 0 ? (
                  <span className="text-xs text-slate-500">No departments found for this school.</span>
                ) : (
                  meta.departments.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => toggleArr(selectedDepts, setSelectedDepts, d.name)}
                      className={`px-2.5 py-1 rounded text-xs font-medium border ${selectedDepts.includes(d.name) ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'}`}
                    >
                      {d.name}
                    </button>
                  ))
                )}
              </div>
            )}

            {mode === 'group' && (
              <select value={selectedGroupId} onChange={(e) => setSelectedGroupId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm">
                <option value="">Choose saved group...</option>
                {meta.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            )}

            {mode === 'individuals' && (
              <textarea
                rows={3}
                value={manualPhoneText}
                onChange={(e) => setManualPhoneText(e.target.value)}
                placeholder={'Enter one per line: +237670000100: Parent Name\n+237699000200'}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono text-xs"
              />
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Optional Template</label>
              <select
                value={selectedTemplateId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedTemplateId(id);
                  const tpl = meta.templates.find((t) => t.id === id);
                  if (tpl) setMessageBody(tpl.bodyText);
                }}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              >
                <option value="">Custom message (24h window / standard)</option>
                {meta.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.language.toUpperCase()}) — {t.source === 'meta' ? `Meta ${t.metaStatus}` : 'Local Draft'}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Message Body <span className="text-slate-400">(supports {'{{recipient_name}}'}, {'{{school_name}}'}, {'{{class_name}}'}, {'{{department}}'}, {'{{date}}'})</span>
              </label>
              <textarea
                required
                rows={5}
                value={messageBody}
                onChange={(e) => setMessageBody(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  <FileText className="w-3.5 h-3.5 inline mr-1" />PDF / Document HTTPS URL (optional)
                </label>
                <input value={documentUrl} onChange={(e) => setDocumentUrl(e.target.value)} placeholder="https://..." className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Document Filename</label>
                <input value={documentName} onChange={(e) => setDocumentName(e.target.value)} placeholder="exam-timetable.pdf" className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Schedule For Later (leave blank to send immediately)</label>
              <input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button type="button" onClick={handlePreviewRecipients} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-slate-800 text-sm font-medium hover:bg-slate-50">
                <Eye className="w-4 h-4" /> Preview Eligible Recipients
              </button>
              <button type="submit" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">
                <Send className="w-4 h-4" /> {scheduledAt ? 'Schedule Campaign' : 'Queue & Send'}
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit">
            <h3 className="font-semibold text-slate-900">Audience Verification</h3>
            {!preview ? (
              <p className="text-xs text-slate-500">Click <strong>Preview Eligible Recipients</strong> to validate E.164 phone numbers, deduplicate contacts, and exclude opted-out users before sending.</p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                    <div className="text-emerald-700 font-semibold text-lg">{preview.summary.validCount}</div>
                    <div className="text-emerald-800">Eligible</div>
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="text-slate-700 font-semibold text-lg">{preview.summary.totalMatched}</div>
                    <div className="text-slate-600">Matched</div>
                  </div>
                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg">
                    <div className="text-amber-700 font-semibold text-lg">{preview.summary.invalidPhoneCount}</div>
                    <div className="text-amber-800">Invalid Phone</div>
                  </div>
                  <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg">
                    <div className="text-rose-700 font-semibold text-lg">{preview.summary.optedOutCount}</div>
                    <div className="text-rose-800">Opted Out</div>
                  </div>
                </div>
                <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                  {preview.sample.map((r: any, idx: number) => (
                    <div key={idx} className="py-1.5 flex items-center justify-between gap-2">
                      <div className="truncate">
                        <div className="font-medium text-slate-800 truncate">{r.name}</div>
                        <div className="text-slate-500">{r.phoneE164 || r.rawPhone || 'No phone'}</div>
                      </div>
                      {r.skipReason ? <span className="text-rose-600 text-[10px]">{r.skipReason}</span> : <span className="text-emerald-600 text-[10px]">ready</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </form>
      )}

      {/* CAMPAIGNS */}
      {tab === 'campaigns' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2 pr-3">Campaign</th>
                  <th className="py-2 pr-3">Audience</th>
                  <th className="py-2 pr-3">Delivery</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.length === 0 ? (
                  <tr><td colSpan={5} className="py-8 text-center text-slate-500">No WhatsApp campaigns created yet.</td></tr>
                ) : (
                  campaigns.map((c) => (
                    <tr key={c.id} className="border-b border-slate-100">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-slate-900">{c.title}</div>
                        <div className="text-xs text-slate-500">{c.category}{c.scheduled_at ? ` · Due ${new Date(c.scheduled_at).toLocaleString()}` : ''}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600">{c.target_mode.replace(/_/g, ' ')} ({c.total_recipients})</td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600">
                        {c.accepted_count} acc · {c.delivered_count} del · {c.read_count} read · {c.failed_count} fail
                      </td>
                      <td className="py-2.5 pr-3">{statusPill(c.status)}</td>
                      <td className="py-2.5 pr-3">
                        {['scheduled', 'queued'].includes(c.status) && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiClient.post(`/whatsapp/campaigns/${c.id}/cancel`);
                              flash('ok', 'Campaign cancelled.');
                              loadTabData();
                            }}
                            className="text-xs text-rose-600 hover:underline font-medium"
                          >
                            Cancel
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
      )}

      {/* DELIVERY HISTORY */}
      {tab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2 pr-3">Recipient</th>
                  <th className="py-2 pr-3">Message</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Details</th>
                </tr>
              </thead>
              <tbody>
                {messages.length === 0 ? (
                  <tr><td colSpan={4} className="py-8 text-center text-slate-500">No messages recorded for this school yet.</td></tr>
                ) : (
                  messages.map((m) => (
                    <tr key={m.id} className="border-b border-slate-100 align-top">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-slate-900">{m.recipient_name}</div>
                        <div className="text-xs text-slate-500">{m.recipient_phone}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-700 max-w-sm line-clamp-2">{m.body_text}</td>
                      <td className="py-2.5 pr-3">{statusPill(m.status)}</td>
                      <td className="py-2.5 pr-3 text-xs text-slate-500">
                        {m.failure_reason ? <span className="text-rose-600">{m.failure_code}: {m.failure_reason}</span> : m.meta_message_id ? `Meta ID: ${m.meta_message_id.slice(0, 18)}...` : 'Queued'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* GROUPS */}
      {tab === 'groups' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiClient.post('/whatsapp/groups', groupDraft);
              flash('ok', 'Custom recipient group saved.');
              setGroupDraft({ name: '', description: '', filterRoles: [], filterClassIds: [] });
              loadTabData();
            }}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-fit"
          >
            <h3 className="font-semibold text-slate-900">Create Recipient Group</h3>
            <input required placeholder="Group Name (e.g. Form 5 Parents)" value={groupDraft.name} onChange={(e) => setGroupDraft({ ...groupDraft, name: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Description" value={groupDraft.description} onChange={(e) => setGroupDraft({ ...groupDraft, description: e.target.value })} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            <div className="text-xs font-medium text-slate-600">Roles</div>
            <div className="flex flex-wrap gap-1.5">
              {['guardian', 'student', 'teacher', 'bursar', 'principal', 'hod'].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => toggleArr(groupDraft.filterRoles, (v) => setGroupDraft({ ...groupDraft, filterRoles: v }), r)}
                  className={`px-2 py-0.5 rounded text-xs border ${groupDraft.filterRoles.includes(r) ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300 text-slate-700'}`}
                >
                  {r}
                </button>
              ))}
            </div>
            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium">
              <Plus className="w-4 h-4" /> Save Group
            </button>
          </form>
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-semibold text-slate-900">Saved Groups ({meta.groups.length})</h3>
            {meta.groups.length === 0 ? (
              <p className="text-xs text-slate-500">No custom recipient groups yet.</p>
            ) : (
              meta.groups.map((g) => (
                <div key={g.id} className="p-3 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-sm">
                  <div>
                    <div className="font-medium text-slate-900">{g.name}</div>
                    <div className="text-xs text-slate-500">{g.description || '—'} · Roles: {(g.filterRoles || []).join(', ') || 'All'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.delete(`/whatsapp/groups/${g.id}`);
                      loadTabData();
                    }}
                    className="text-rose-500 hover:text-rose-700"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* CONSENTS */}
      {tab === 'consents' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiClient.post('/whatsapp/consents', consentDraft);
                flash('ok', 'Recipient consent updated.');
                setConsentDraft({ phone: '', displayName: '', consentStatus: 'opted_out', optOutReason: '' });
                loadTabData();
              } catch (err: any) {
                flash('err', err?.message || 'Failed to update consent.');
              }
            }}
            className="grid grid-cols-1 md:grid-cols-4 gap-2"
          >
            <input required placeholder="+2376XXXXXXXX" value={consentDraft.phone} onChange={(e) => setConsentDraft({ ...consentDraft, phone: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Recipient Name" value={consentDraft.displayName} onChange={(e) => setConsentDraft({ ...consentDraft, displayName: e.target.value })} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            <select value={consentDraft.consentStatus} onChange={(e) => setConsentDraft({ ...consentDraft, consentStatus: e.target.value as any })} className="border border-slate-300 rounded-lg px-3 py-2 text-sm">
              <option value="opted_out">Opted Out</option>
              <option value="opted_in">Opted In</option>
            </select>
            <button type="submit" className="bg-blue-600 text-white rounded-lg text-sm font-medium px-3 py-2">Save Consent</button>
          </form>
          <div className="divide-y divide-slate-100 text-xs">
            {consents.length === 0 ? (
              <p className="py-4 text-slate-500">No school-level consent overrides recorded.</p>
            ) : (
              consents.map((c) => (
                <div key={c.id} className="py-2 flex items-center justify-between">
                  <div>
                    <span className="font-mono font-medium">{c.phone_e164}</span> · {c.display_name || '—'} ({c.source})
                  </div>
                  {statusPill(c.consent_status)}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* NOTIFICATION PREFERENCES */}
      {tab === 'preferences' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="font-semibold text-slate-900">Automated WhatsApp Alerts for This School</h3>
          <div className="divide-y divide-slate-100">
            {prefs.map((p) => (
              <div key={p.eventKey} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-900">{p.eventLabel}</div>
                  <div className="text-xs text-slate-500">{p.description}</div>
                  {!p.platformEnabled && <div className="text-[11px] text-amber-600 mt-0.5">Currently disabled globally by Platform Super Admin</div>}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const nextMap: Record<string, boolean> = {};
                    for (const item of prefs) {
                      nextMap[item.eventKey] = item.eventKey === p.eventKey ? !p.schoolEnabled : item.schoolEnabled;
                    }
                    await apiClient.put('/whatsapp/notification-preferences', { preferences: nextMap });
                    flash('ok', `${p.eventLabel} preference saved.`);
                    loadTabData();
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${p.schoolEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'}`}
                >
                  {p.schoolEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
