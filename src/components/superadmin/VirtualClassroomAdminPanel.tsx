import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  RefreshCw,
  Save,
  ShieldCheck,
  Video,
  Wifi,
  AlertTriangle,
} from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';

export const VirtualClassroomAdminPanel: React.FC = () => {
  const [config, setConfig] = useState<any>(null);
  const [schools, setSchools] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Write-only secret inputs (blank preserves existing encrypted secret)
  const [livekitApiSecret, setLivekitApiSecret] = useState('');
  const [turnCredential, setTurnCredential] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, anRes] = await Promise.all([
        apiClient.get('/vc/admin/config'),
        apiClient.get('/vc/admin/analytics'),
      ]);
      setConfig(cfgRes.config);
      setSchools(cfgRes.schools || []);
      setAnalytics(anRes);
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Unable to load Virtual Classroom configuration.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveConfig = async () => {
    if (!config) return;
    setSaving(true);
    setBanner(null);
    try {
      const payload = {
        ...config,
        livekitApiSecret: livekitApiSecret.trim(),
        turnCredential: turnCredential.trim(),
      };
      const res = await apiClient.put('/vc/admin/config', payload);
      setConfig(res.config);
      setLivekitApiSecret('');
      setTurnCredential('');
      setBanner({ type: 'ok', text: 'Virtual Classroom settings encrypted & permanently saved to Neon PostgreSQL.' });
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Failed to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiClient.post('/vc/admin/config/test', {});
      setTestResult(res);
    } catch (err: any) {
      setTestResult({ ok: false, message: err?.message || 'Connection test failed.' });
    } finally {
      setTesting(false);
    }
  };

  const handleSyncEnv = async () => {
    setSyncing(true);
    setBanner(null);
    setTestResult(null);
    try {
      const res = await apiClient.post('/vc/admin/config/sync-env', {});
      if (res.config) setConfig(res.config);
      if (res.testResult) setTestResult(res.testResult);
      setBanner({
        type: res.ok ? 'ok' : 'err',
        text: res.message || (res.synced ? 'Environment LiveKit credentials saved to Neon DB.' : 'No new environment credentials found to sync.'),
      });
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Failed to sync environment variables to Neon DB.' });
    } finally {
      setSyncing(false);
    }
  };

  const handleUpdateSchool = async (school: any, patch: Record<string, any>) => {
    try {
      const next = { ...school, ...patch };
      await apiClient.put(`/vc/admin/schools/${school.schoolId}/settings`, next);
      setSchools((prev) => prev.map((s) => (s.schoolId === school.schoolId ? next : s)));
      setBanner({ type: 'ok', text: `Updated entitlements for ${school.name}.` });
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Failed to update school entitlement.' });
    }
  };

  if (loading || !config) {
    return <div className="py-12 text-center text-sm text-slate-500">Loading Virtual Classroom Super Admin Controls...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <Video className="w-6 h-6 text-blue-700" /> Virtual Classroom Setup & Governance
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Configure LiveKit SFU & TURN media infrastructure, education-level access, recording consent, and per-school subscription entitlements.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            title="Refresh"
            className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer hover:bg-slate-50"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncEnv}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" /> {syncing ? 'Syncing...' : 'Sync Env to Neon DB'}
          </button>
          <button
            type="button"
            disabled={testing}
            onClick={handleTestConnection}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 rounded-xl border border-blue-200 bg-blue-50 text-blue-900 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Wifi className="w-4 h-4" /> {testing ? 'Testing...' : 'Test Connection'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveConfig}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Permanently'}
          </button>
        </div>
      </div>

      {banner && (
        <div className={`rounded-xl px-4 py-3 text-sm font-medium border ${banner.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
          {banner.text}
        </div>
      )}

      {testResult && (
        <div className={`rounded-xl px-4 py-3 text-sm border flex items-start gap-2 ${testResult.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-950'}`}>
          {testResult.ok ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" /> : <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />}
          <div>
            <div className="font-bold">{testResult.ok ? 'Connection Verified' : 'Action Required'}</div>
            <div className="text-xs mt-0.5">{testResult.message || JSON.stringify(testResult)}</div>
          </div>
        </div>
      )}

      {/* Platform KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          ['Total Sessions', analytics?.totals?.totalSessions ?? 0],
          ['Live Rooms Now', analytics?.totals?.liveSessions ?? 0],
          ['Ready Recordings', analytics?.totals?.readyRecordings ?? 0],
          ['Failed Recordings', analytics?.totals?.failedRecordings ?? 0],
        ].map(([label, val]) => (
          <div key={String(label)} className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs font-semibold text-slate-500">{label}</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{val}</div>
          </div>
        ))}
      </div>

      {/* Media Provider Credentials */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-700" /> Media Server & Encrypted Credentials
            </h2>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
              config.source === 'database'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : config.source === 'mixed'
                ? 'bg-blue-50 border-blue-200 text-blue-800'
                : config.source === 'environment'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-slate-100 border-slate-200 text-slate-600'
            }`}>
              {config.source === 'database'
                ? 'Saved in Neon DB'
                : config.source === 'mixed'
                ? 'Synced: Env + Neon DB'
                : config.source === 'environment'
                ? 'Loaded from Env Vars (Click Sync to save to DB)'
                : 'Not Configured'}
            </span>
            {config.envLivekitDetected && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 border border-emerald-200 text-emerald-700">
                Env Credentials Detected
              </span>
            )}
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(config.globalEnabled)}
              onChange={(e) => setConfig((c: any) => ({ ...c, globalEnabled: e.target.checked }))}
            />
            Global Virtual Classroom Enabled
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <label className="font-semibold text-slate-700">
            Active Media Provider
            <select
              value={config.provider || 'direct_webrtc'}
              onChange={(e) => setConfig((c: any) => ({ ...c, provider: e.target.value }))}
              className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
            >
              <option value="livekit">LiveKit SFU (Recommended for Large Classes & Recording)</option>
              <option value="direct_webrtc">Direct WebRTC (Small Classes Fallback)</option>
            </select>
          </label>
          <label className="font-semibold text-slate-700">
            LiveKit Server URL (wss://...)
            <input
              type="text"
              value={config.livekitUrl || ''}
              onChange={(e) => setConfig((c: any) => ({ ...c, livekitUrl: e.target.value }))}
              placeholder="wss://your-project.livekit.cloud"
              className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2"
            />
          </label>
          <label className="font-semibold text-slate-700">
            LiveKit API Key
            <input
              type="text"
              value={config.livekitApiKey || ''}
              onChange={(e) => setConfig((c: any) => ({ ...c, livekitApiKey: e.target.value }))}
              placeholder="API Key"
              className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2"
            />
          </label>
          <label className="font-semibold text-slate-700">
            LiveKit API Secret {config.hasLivekitApiSecret ? '(Configured — leave blank to keep)' : ''}
            <input
              type="password"
              value={livekitApiSecret}
              onChange={(e) => setLivekitApiSecret(e.target.value)}
              placeholder={config.hasLivekitApiSecret ? '•••••••• (preserved)' : 'Enter secret'}
              className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2"
            />
          </label>
          <label className="font-semibold text-slate-700">
            TURN Server URL (optional)
            <input
              type="text"
              value={config.turnUrl || ''}
              onChange={(e) => setConfig((c: any) => ({ ...c, turnUrl: e.target.value }))}
              placeholder="turn:turn.yourdomain.com:3478"
              className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2"
            />
          </label>
          <label className="font-semibold text-slate-700">
            TURN Username (optional)
            <input
              type="text"
              value={config.turnUsername || ''}
              onChange={(e) => setConfig((c: any) => ({ ...c, turnUsername: e.target.value }))}
              className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2"
            />
          </label>
          <label className="font-semibold text-slate-700">
            TURN Credential {config.hasTurnCredential ? '(Configured — leave blank to keep)' : ''}
            <input
              type="password"
              value={turnCredential}
              onChange={(e) => setTurnCredential(e.target.value)}
              placeholder={config.hasTurnCredential ? '•••••••• (preserved)' : 'Enter credential'}
              className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2"
            />
          </label>
          <label className="font-semibold text-slate-700">
            Default Bandwidth Mode (Cameroon Optimization)
            <select
              value={config.defaultBandwidthMode || 'low'}
              onChange={(e) => setConfig((c: any) => ({ ...c, defaultBandwidthMode: e.target.value }))}
              className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
            >
              <option value="audio_only">Audio Only (Eco-Data)</option>
              <option value="low">Low Bandwidth</option>
              <option value="standard">Standard Video</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-slate-100">
          <label className="font-semibold text-slate-700">
            Default Max Participants
            <input
              type="number"
              value={config.defaultMaxParticipants || 100}
              onChange={(e) => setConfig((c: any) => ({ ...c, defaultMaxParticipants: Number(e.target.value) }))}
              className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-1.5"
            />
          </label>
          <label className="font-semibold text-slate-700">
            Max Duration (min)
            <input
              type="number"
              value={config.defaultMaxDurationMinutes || 120}
              onChange={(e) => setConfig((c: any) => ({ ...c, defaultMaxDurationMinutes: Number(e.target.value) }))}
              className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-1.5"
            />
          </label>
          <label className="font-semibold text-slate-700">
            Max Concurrent Rooms
            <input
              type="number"
              value={config.defaultMaxConcurrentRooms || 10}
              onChange={(e) => setConfig((c: any) => ({ ...c, defaultMaxConcurrentRooms: Number(e.target.value) }))}
              className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-1.5"
            />
          </label>
          <label className="font-semibold text-slate-700">
            Recording Retention (days)
            <input
              type="number"
              value={config.defaultRetentionDays || 90}
              onChange={(e) => setConfig((c: any) => ({ ...c, defaultRetentionDays: Number(e.target.value) }))}
              className="w-full mt-1 border border-slate-300 rounded-lg px-2 py-1.5"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-3 text-xs pt-2">
          {[
            ['nurseryEnabledGlobal', 'Nursery Enabled'],
            ['primaryEnabledGlobal', 'Primary Enabled'],
            ['secondaryEnabledGlobal', 'Secondary Enabled'],
            ['chatEnabledGlobal', 'Live Chat'],
            ['whiteboardEnabledGlobal', 'Whiteboard'],
            ['breakoutEnabledGlobal', 'Breakout Rooms'],
            ['defaultRecordingEnabled', 'Default Allow Recording'],
            ['defaultRequireGuardianConsent', 'Require Guardian Consent'],
          ].map(([key, label]) => (
            <label key={key} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config[key])}
                onChange={(e) => setConfig((c: any) => ({ ...c, [key]: e.target.checked }))}
              />
              <span className="font-semibold">{label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Per-School Entitlements */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-900">Per-School Subscription Entitlements</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-700">
                <th className="p-2.5">School</th>
                <th className="p-2.5">Plan Allows VC</th>
                <th className="p-2.5">Enabled</th>
                <th className="p-2.5">Recording</th>
                <th className="p-2.5">Max Users</th>
                <th className="p-2.5">Max Rooms</th>
              </tr>
            </thead>
            <tbody>
              {schools.map((s) => (
                <tr key={s.schoolId} className="border-t border-slate-200">
                  <td className="p-2.5">
                    <div className="font-bold text-slate-900">{s.name}</div>
                    <div className="text-[11px] text-slate-500">{s.code} {s.city ? `· ${s.city}` : ''}</div>
                  </td>
                  <td className="p-2.5">
                    <input type="checkbox" checked={Boolean(s.planAllowsVc)} onChange={(e) => handleUpdateSchool(s, { planAllowsVc: e.target.checked })} />
                  </td>
                  <td className="p-2.5">
                    <input type="checkbox" checked={Boolean(s.isEnabled)} onChange={(e) => handleUpdateSchool(s, { isEnabled: e.target.checked })} />
                  </td>
                  <td className="p-2.5">
                    <input type="checkbox" checked={Boolean(s.recordingEnabled)} onChange={(e) => handleUpdateSchool(s, { recordingEnabled: e.target.checked })} />
                  </td>
                  <td className="p-2.5">
                    <input
                      type="number"
                      className="w-20 border border-slate-300 rounded px-2 py-1"
                      defaultValue={s.maxParticipants}
                      onBlur={(e) => handleUpdateSchool(s, { maxParticipants: Number(e.target.value) })}
                    />
                  </td>
                  <td className="p-2.5">
                    <input
                      type="number"
                      className="w-20 border border-slate-300 rounded px-2 py-1"
                      defaultValue={s.maxConcurrentRooms}
                      onBlur={(e) => handleUpdateSchool(s, { maxConcurrentRooms: Number(e.target.value) })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Log */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Activity className="w-4 h-4 text-blue-700" /> Recent Virtual Classroom Audit Events
        </h2>
        <div className="space-y-1.5 text-xs max-h-64 overflow-y-auto">
          {(analytics?.auditLogs || []).length === 0 ? (
            <p className="text-slate-500">No audit events recorded yet.</p>
          ) : (
            analytics.auditLogs.map((log: any) => (
              <div key={log.id} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 border border-slate-100">
                <div>
                  <span className="font-bold text-slate-800">{log.action}</span>
                  <span className="text-slate-500 ml-2">by {log.actor_name || 'system'}</span>
                </div>
                <span className="text-[11px] text-slate-400">{String(log.created_at || '').slice(0, 16).replace('T', ' ')}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
