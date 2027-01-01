import React, { useEffect, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import {
  UserPlus,
  KeyRound,
  CheckCircle2,
  Ban,
  Mail,
  LogOut,
  Search,
  Edit3,
  ShieldOff,
  Copy,
  Check,
} from 'lucide-react';

interface UserProvisioningCenterProps {
  portalLabel?: string;
}

export const UserProvisioningCenter: React.FC<UserProvisioningCenterProps> = ({ portalLabel }) => {
  const [users, setUsers] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [dutyPosts, setDutyPosts] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [loginHistory, setLoginHistory] = useState<any[]>([]);
  const [activeSubTab, setActiveSubTab] = useState<'directory' | 'provision' | 'sessions' | 'logins'>('directory');

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  // Provisioning form state
  const [linkMode, setLinkMode] = useState<'new_staff' | 'existing_staff' | 'existing_student' | 'standalone'>('new_staff');
  const [provisioningMode, setProvisioningMode] = useState<'activation_link' | 'temporary_password'>('activation_link');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState('administrative');
  const [department, setDepartment] = useState('Administration');
  const [dutyPostCode, setDutyPostCode] = useState('bursar');
  const [useCustomDutyPost, setUseCustomDutyPost] = useState(false);
  const [customDutyPostName, setCustomDutyPostName] = useState('');
  const [customTargetPortal, setCustomTargetPortal] = useState('portal_staff');
  const [mustChangePassword, setMustChangePassword] = useState(true);

  // User Edit Modal
  const [editingUser, setEditingUser] = useState<any | null>(null);

  const [activationNotice, setActivationNotice] = useState<{
    email: string;
    portal: string;
    emailDelivered: boolean;
    expiresAt?: string;
    modeLabel?: string;
    temporaryPassword?: string;
  } | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [uRes, sRes, stRes, dpRes, sesRes, lghRes] = await Promise.all([
        apiClient.get('/users'),
        apiClient.get('/staff').catch(() => ({ staff: [] })),
        apiClient.get('/students').catch(() => ({ students: [] })),
        apiClient.get('/rbac/duty-posts').catch(() => ({ dutyPosts: [] })),
        apiClient.get('/auth/sessions').catch(() => ({ sessions: [] })),
        apiClient.get('/auth/login-history').catch(() => ({ history: [] })),
      ]);
      setUsers(uRes.users || []);
      setStaff(sRes.staff || []);
      setStudents(stRes.students || []);
      setDutyPosts(dpRes.dutyPosts || []);
      setSessions(sesRes.sessions || []);
      setLoginHistory(lghRes.history || []);
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setActivationNotice(null);

    try {
      const effectiveDutyCode = useCustomDutyPost
        ? customDutyPostName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
        : dutyPostCode;
      if (!effectiveDutyCode) {
        setError('Please enter a name for the custom duty post.');
        return;
      }

      const payload: any = {
        fullName,
        email,
        phone,
        category,
        department,
        dutyPostCode: effectiveDutyCode,
        role: effectiveDutyCode,
        mustChangePassword: provisioningMode === 'temporary_password' ? true : mustChangePassword,
        provisioningMode,
      };
      if (useCustomDutyPost) {
        payload.customDutyPostName = customDutyPostName.trim();
        payload.customTargetPortal = customTargetPortal;
      }
      if (linkMode === 'existing_staff') payload.staffId = selectedStaffId;
      if (linkMode === 'existing_student') payload.studentId = selectedStudentId;
      if (provisioningMode === 'temporary_password') {
        payload.temporaryPassword = temporaryPassword;
      }

      const res = await apiClient.post('/users/provision', payload);
      const resolvedPortalLabel = res.portalResolution?.routeSlug
        ? `${res.portalResolution.dutyPostName || res.user.dutyPostCode} (${res.portalResolution.routeSlug})`
        : res.portalResolution?.assignedPortal || 'portal_admin';
      setActivationNotice({
        email: res.user.email,
        portal: resolvedPortalLabel,
        emailDelivered: Boolean(res.emailDelivered),
        expiresAt: res.expiresAt,
        temporaryPassword: res.temporaryPassword,
        modeLabel:
          provisioningMode === 'temporary_password'
            ? 'Temporary Password Issued (First-Login Change Enforced)'
            : 'Single-Use Activation Link Dispatched',
      });
      setCopiedPwd(false);
      setFullName('');
      setEmail('');
      setPhone('');
      setTemporaryPassword('');
      setCustomDutyPostName('');
      setUseCustomDutyPost(false);
      setFeedback(
        res.dutyPostCreated
          ? `Account provisioned for ${res.user.email}. Functional duty post '${res.user.dutyPostCode}' was automatically created and assigned — they will land directly in ${resolvedPortalLabel} on login.`
          : `Account provisioned for ${res.user.email} and assigned to ${resolvedPortalLabel}.`
      );
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Provisioning failed.');
    }
  };

  const handleStatusChange = async (userId: string, status: 'active' | 'suspended' | 'deactivated') => {
    setError(null);
    try {
      await apiClient.patch(`/users/${userId}/status`, { status });
      setFeedback(`Updated account status to ${status}.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setError(null);
    try {
      await apiClient.put(`/users/${editingUser.id}`, {
        displayName: editingUser.displayName,
        email: editingUser.email,
        status: editingUser.status,
        mustChangePassword: Boolean(editingUser.mustChangePassword),
        dutyPostCode: editingUser.dutyPostCode,
        role: editingUser.dutyPostCode,
      });
      setFeedback(`Updated institutional account for ${editingUser.email}.`);
      setEditingUser(null);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRevokeUserSessions = async (userId: string, userEmail: string) => {
    setError(null);
    try {
      await apiClient.post(`/users/${userId}/revoke-sessions`, {});
      setFeedback(`All active sessions revoked for ${userEmail}.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleIssueTempPassword = async (userId: string, userEmail: string) => {
    setError(null);
    setActivationNotice(null);
    setCopiedPwd(false);
    try {
      const res = await apiClient.post(`/users/${userId}/reset-password`, { mode: 'temporary_password' });
      setActivationNotice({
        email: userEmail,
        portal: 'Temporary Password (Must Change on First Login)',
        emailDelivered: Boolean(res.emailDelivered),
        expiresAt: res.expiresAt,
        temporaryPassword: res.temporaryPassword,
        modeLabel: 'Temporary Password Issued — Share Securely With User',
      });
      setFeedback(`Issued a new temporary password for ${userEmail}. They must set their own password on login.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleResetPassword = async (userId: string, userEmail: string) => {
    setError(null);
    setActivationNotice(null);
    try {
      const res = await apiClient.post(`/users/${userId}/reset-password`, {});
      setActivationNotice({
        email: userEmail,
        portal: 'Password Reset & Reactivation Link',
        emailDelivered: Boolean(res.emailDelivered),
        expiresAt: res.expiresAt,
      });
      setFeedback(`Single-use password reset link issued for ${userEmail}.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSendActivation = async (userId: string, userEmail: string) => {
    setError(null);
    setActivationNotice(null);
    try {
      const res = await apiClient.post(`/users/${userId}/send-activation`, {});
      setActivationNotice({
        email: userEmail,
        portal: 'Account Activation Link',
        emailDelivered: Boolean(res.emailDelivered),
        expiresAt: res.expiresAt,
      });
      setFeedback(`Single-use activation link dispatched to ${userEmail}.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    await apiClient.delete(`/auth/sessions/${sessionId}`);
    await loadAll();
  };

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      String(u.displayName || '').toLowerCase().includes(q) ||
      String(u.email || '').toLowerCase().includes(q) ||
      String(u.dutyPostCode || '').toLowerCase().includes(q);
    const matchesRole = roleFilter === 'all' || u.dutyPostCode === roleFilter || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 font-medium">{portalLabel || 'Super Admin · Security & Provisioning'}</div>
          <h1 className="text-2xl font-bold text-slate-900">User Provisioning & Session Center</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'directory', label: `Accounts (${users.length})` },
            { id: 'provision', label: 'Provision User' },
            { id: 'sessions', label: `Active Sessions (${sessions.filter((s) => !s.revoked_at).length})` },
            { id: 'logins', label: 'Login Audit' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveSubTab(t.id as any)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                activeSubTab === t.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">{error}</div>
      )}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{feedback}</div>
      )}

      {activationNotice && (
        <div className="p-4 bg-slate-900 text-white rounded-lg border border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-bold text-emerald-400 uppercase flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5" />
              {activationNotice.modeLabel || 'Single-Use Activation Link Dispatched'}
            </div>
            <div className="text-xs text-slate-200">
              Recipient: <span className="font-mono font-bold">{activationNotice.email}</span> · Target:{' '}
              <span className="font-semibold text-white">{activationNotice.portal}</span>
            </div>
            {activationNotice.temporaryPassword && (
              <div className="mt-2 inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-md bg-slate-800 border border-slate-600">
                <span className="text-[11px] text-slate-300">Temporary Password:</span>
                <code className="font-mono text-xs font-bold text-amber-300 select-all">{activationNotice.temporaryPassword}</code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(activationNotice.temporaryPassword || '');
                    setCopiedPwd(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded cursor-pointer"
                >
                  {copiedPwd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedPwd ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
            <div className="text-xs text-slate-300">
              Delivery:{' '}
              {activationNotice.emailDelivered
                ? 'Delivered via configured SMTP'
                : 'Recorded securely (configure SMTP in Infrastructure to email automatically)'}
              {activationNotice.expiresAt ? ` · Expires ${activationNotice.expiresAt.slice(0, 16).replace('T', ' ')} UTC` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActivationNotice(null)}
            className="px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded text-xs shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Provision Form */}
      {activeSubTab === 'provision' && (
        <form onSubmit={handleProvision} className="bg-white border border-slate-200 rounded-lg p-6 max-w-2xl space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <UserPlus className="w-4 h-4 text-blue-600" />
            <span>Provision Institutional User Account</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {[
              { id: 'new_staff', label: 'New Staff + User' },
              { id: 'existing_staff', label: 'Link Staff Record' },
              { id: 'existing_student', label: 'Link Student' },
              { id: 'standalone', label: 'Standalone User' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setLinkMode(m.id as any)}
                className={`px-2.5 py-2 rounded-lg border font-medium ${
                  linkMode === m.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {linkMode === 'existing_staff' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Select Staff Member *</label>
              <select
                value={selectedStaffId}
                onChange={(e) => {
                  const s = staff.find((st) => st.id === e.target.value);
                  setSelectedStaffId(e.target.value);
                  if (s) {
                    setEmail(s.email || '');
                    setFullName(s.fullName || '');
                    setDutyPostCode(s.dutyPostCode || 'staff');
                  }
                }}
                required
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              >
                <option value="">-- Choose staff member --</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.employeeCode} · {s.department})
                  </option>
                ))}
              </select>
            </div>
          ) : linkMode === 'existing_student' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Select Enrolled Student *</label>
              <select
                value={selectedStudentId}
                onChange={(e) => {
                  const st = students.find((s) => s.id === e.target.value);
                  setSelectedStudentId(e.target.value);
                  if (st) {
                    setFullName(`${st.firstName} ${st.lastName}`.trim());
                    setEmail(st.email || '');
                    setDutyPostCode('student');
                  }
                }}
                required
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              >
                <option value="">-- Choose student --</option>
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.firstName} {st.lastName} ({st.admissionNumber})
                  </option>
                ))}
              </select>
            </div>
          ) : linkMode === 'new_staff' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Staff Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                >
                  <option value="administrative">Administrative</option>
                  <option value="teaching">Teaching Faculty</option>
                  <option value="finance">Finance / Bursary</option>
                  <option value="security">Security Personnel</option>
                  <option value="technical">Technical / ICT</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="support">Support / Welfare</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Display Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Institutional Email *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">Assigned Duty Post *</label>
                <button
                  type="button"
                  onClick={() => setUseCustomDutyPost((prev) => !prev)}
                  className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                >
                  {useCustomDutyPost ? 'Choose existing post' : '+ Create custom post'}
                </button>
              </div>
              {useCustomDutyPost ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={customDutyPostName}
                    onChange={(e) => setCustomDutyPostName(e.target.value)}
                    placeholder="e.g. Choir Director"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <select
                    value={customTargetPortal}
                    onChange={(e) => setCustomTargetPortal(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="portal_teacher">Opens: Teacher Portal</option>
                    <option value="portal_academic_coordinator">Opens: Academic Coordinator</option>
                    <option value="portal_vice_principal">Opens: Vice Principal Portal</option>
                    <option value="portal_bursar">Opens: Bursar / Finance Portal</option>
                    <option value="portal_secretary">Opens: Secretary / Registry Portal</option>
                    <option value="portal_discipline">Opens: Discipline Portal</option>
                    <option value="portal_welfare">Opens: Student Welfare Portal</option>
                    <option value="portal_librarian">Opens: Librarian Portal</option>
                    <option value="portal_clinic">Opens: Clinic / Nurse Portal</option>
                    <option value="portal_counselor">Opens: Counseling Portal</option>
                    <option value="portal_storekeeper">Opens: Store / Facilities Portal</option>
                    <option value="portal_lab_technician">Opens: Lab / Workshop Portal</option>
                    <option value="portal_boarding_master">Opens: Boarding / Hostel Portal</option>
                    <option value="portal_sports_master">Opens: Sports Portal</option>
                    <option value="portal_transport_officer">Opens: Transport Portal</option>
                    <option value="portal_cafeteria_manager">Opens: Cafeteria Portal</option>
                    <option value="portal_ict_admin">Opens: ICT / Systems Portal</option>
                    <option value="portal_staff">Opens: General Staff Portal</option>
                  </select>
                </div>
              ) : (
                <select
                  value={dutyPostCode}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDutyPostCode(next);
                    if (['teacher', 'nursery_teacher', 'primary_teacher', 'secondary_teacher', 'class_teacher', 'subject_teacher', 'nursery_assistant', 'hod', 'academic_coordinator', 'nursery_coordinator', 'primary_coordinator', 'dean_of_studies'].includes(next)) {
                      setCategory('teaching');
                    } else if (['bursar', 'accountant', 'cashier', 'fees_officer'].includes(next)) {
                      setCategory('finance');
                    } else if (next === 'security_supervisor') {
                      setCategory('security');
                    } else if (['ict_admin', 'lab_technician', 'workshop_instructor'].includes(next)) {
                      setCategory('technical');
                    } else if (['student_welfare_officer', 'dean_of_students', 'librarian', 'school_nurse', 'guidance_counselor', 'chaplain', 'storekeeper', 'maintenance_officer', 'boarding_master', 'boarding_matron', 'sports_master', 'transport_officer', 'cafeteria_manager', 'pta_coordinator'].includes(next)) {
                      setCategory('support');
                    } else if (next !== 'student' && next !== 'guardian' && next !== 'parent') {
                      setCategory('administrative');
                    }
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                >
                  {dutyPosts
                    .filter((dp) => dp.code !== 'super_admin')
                    .map((dp) => (
                      <option key={dp.id} value={dp.code}>
                        {dp.name} ({dp.code}) {dp.route_slug ? `→ ${dp.route_slug}` : ''}
                      </option>
                    ))}
                </select>
              )}
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5 text-xs">
            <div className="font-semibold text-slate-800">Credential Provisioning Mode</div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={provisioningMode === 'activation_link'}
                  onChange={() => setProvisioningMode('activation_link')}
                />
                Single-Use Email Activation Link (Recommended)
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={provisioningMode === 'temporary_password'}
                  onChange={() => setProvisioningMode('temporary_password')}
                />
                Temporary Password (Forced First-Login Reset)
              </label>
            </div>
            {provisioningMode === 'temporary_password' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Temporary Password (leave blank to auto-generate)
                </label>
                <input
                  type="text"
                  value={temporaryPassword}
                  onChange={(e) => setTemporaryPassword(e.target.value)}
                  placeholder="Optional — auto-generates a strong one-time password if blank"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={provisioningMode === 'temporary_password' ? true : mustChangePassword}
              disabled={provisioningMode === 'temporary_password'}
              onChange={(e) => setMustChangePassword(e.target.checked)}
            />
            Enforce mandatory password change on first login
          </label>

          <button
            type="submit"
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
          >
            {provisioningMode === 'temporary_password'
              ? 'Provision Account with Temporary Password'
              : 'Provision Account & Email Activation Link'}
          </button>
        </form>
      )}

      {/* User Directory */}
      {activeSubTab === 'directory' && (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, email, or duty post..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Duty Posts</option>
              {dutyPosts.map((dp) => (
                <option key={dp.id} value={dp.code}>
                  {dp.name}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-2.5 px-4">User</th>
                    <th className="py-2.5 px-4">Email</th>
                    <th className="py-2.5 px-4">Duty Post / Role</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Last Login</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {u.displayName}
                        {u.mustChangePassword && (
                          <span className="ml-2 text-[10px] text-amber-700 font-medium">· Password Reset Req.</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{u.email}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-700">{u.dutyPostCode}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`font-semibold ${
                            u.status === 'active'
                              ? 'text-emerald-700'
                              : u.status === 'pending_verification' || u.status === 'pending_approval' || u.status === 'suspended'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums">
                        {u.lastLoginAt ? u.lastLoginAt.slice(0, 16).replace('T', ' ') : 'Never'}
                      </td>
                      <td className="py-2.5 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setEditingUser({ ...u })}
                          className="text-slate-700 hover:underline font-semibold inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendActivation(u.id, u.email)}
                          className="text-indigo-700 hover:underline font-semibold inline-flex items-center gap-1"
                        >
                          <Mail className="w-3 h-3" />
                          Activation
                        </button>
                        <button
                          type="button"
                          onClick={() => handleIssueTempPassword(u.id, u.email)}
                          className="text-amber-700 hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3" />
                          Temp Password
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResetPassword(u.id, u.email)}
                          className="text-blue-600 hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Mail className="w-3 h-3" />
                          Reset Link
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRevokeUserSessions(u.id, u.email)}
                          className="text-slate-600 hover:underline font-semibold inline-flex items-center gap-1"
                        >
                          <ShieldOff className="w-3 h-3" />
                          Revoke Sessions
                        </button>
                        {u.status === 'active' ? (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(u.id, 'suspended')}
                            className="text-amber-700 hover:underline font-semibold inline-flex items-center gap-1"
                          >
                            <Ban className="w-3 h-3" />
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(u.id, 'active')}
                            className="text-emerald-700 hover:underline font-semibold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Activate
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Sessions */}
      {activeSubTab === 'sessions' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2.5 px-4">User</th>
                <th className="py-2.5 px-4">Duty Post</th>
                <th className="py-2.5 px-4">Created</th>
                <th className="py-2.5 px-4">State</th>
                <th className="py-2.5 px-4 text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">
                    {s.display_name || s.user_id} <span className="text-slate-400 font-normal">· {s.email}</span>
                  </td>
                  <td className="py-2.5 px-4 font-mono">{s.duty_post_code}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                    {s.created_at?.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-2.5 px-4">
                    <span className={s.revoked_at ? 'text-slate-400' : 'text-emerald-700 font-semibold'}>
                      {s.revoked_at ? 'Revoked' : 'Active'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    {!s.revoked_at && (
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(s.id)}
                        className="text-red-600 hover:underline font-semibold inline-flex items-center gap-1"
                      >
                        <LogOut className="w-3 h-3" />
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Login History */}
      {activeSubTab === 'logins' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-4">Identifier</th>
                <th className="py-2.5 px-4">Result</th>
                <th className="py-2.5 px-4">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loginHistory.map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                    {h.created_at?.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-800">{h.email}</td>
                  <td className="py-2.5 px-4">
                    <span className={h.success ? 'text-emerald-700 font-semibold' : 'text-red-600 font-semibold'}>
                      {h.success ? 'Success' : 'Rejected'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">{h.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveUserEdit}
            className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-3.5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">Edit Institutional Account</h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Display Name</label>
              <input
                type="text"
                required
                value={editingUser.displayName || ''}
                onChange={(e) => setEditingUser({ ...editingUser, displayName: e.target.value })}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={editingUser.email || ''}
                onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Duty Post / Role</label>
                <select
                  value={editingUser.dutyPostCode || 'staff'}
                  onChange={(e) => setEditingUser({ ...editingUser, dutyPostCode: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                >
                  {dutyPosts
                    .filter((dp) => dp.code !== 'super_admin' || editingUser.dutyPostCode === 'super_admin')
                    .map((dp) => (
                      <option key={dp.id} value={dp.code}>
                        {dp.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Account Status</label>
                <select
                  value={editingUser.status || 'active'}
                  onChange={(e) => setEditingUser({ ...editingUser, status: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                >
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                  <option value="deactivated">Deactivated</option>
                  <option value="pending_verification">Pending Verification</option>
                  <option value="pending_approval">Pending Approval</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editingUser.mustChangePassword)}
                onChange={(e) => setEditingUser({ ...editingUser, mustChangePassword: e.target.checked })}
              />
              Require password change on next login
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-3.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800"
              >
                Save Account Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
