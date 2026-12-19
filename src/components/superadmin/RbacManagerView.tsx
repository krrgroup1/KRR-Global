import React, { useEffect, useState } from 'react';
import { apiClient } from '../../services/api/apiClient.ts';
import { ShieldCheck, Plus, Save, Layers, Globe, Power } from 'lucide-react';

const MODULES_LIST = [
  'executive', 'administration', 'staff', 'teachers', 'students', 'guardians',
  'academic', 'timetable', 'attendance', 'lesson_plans', 'assignments',
  'examinations', 'results', 'admissions', 'finance', 'bursary', 'payroll',
  'discipline', 'security', 'library', 'inventory', 'transport',
  'documents', 'certificates', 'communication', 'meetings', 'hr_leave', 'reports', 'audit',
];

const PORTAL_TEMPLATES = [
  { value: 'portal_super_admin', label: 'Super Admin Governance Portal' },
  { value: 'portal_principal', label: 'Principal Executive Portal' },
  { value: 'portal_vice_principal', label: 'Vice Principal Portal' },
  { value: 'portal_admin', label: 'Administration Portal' },
  { value: 'portal_bursar', label: 'Bursar / Finance Portal' },
  { value: 'portal_secretary', label: 'Secretary / Registry Portal' },
  { value: 'portal_discipline', label: 'Discipline Portal' },
  { value: 'portal_security', label: 'Security Portal' },
  { value: 'portal_hod', label: 'Head of Department (HOD) Portal' },
  { value: 'portal_exam_officer', label: 'Examination Officer Portal' },
  { value: 'portal_academic_coordinator', label: 'Academic Coordinator Portal' },
  { value: 'portal_welfare', label: 'Student Welfare Portal' },
  { value: 'portal_librarian', label: 'Librarian Portal' },
  { value: 'portal_clinic', label: 'School Health & Clinic Portal' },
  { value: 'portal_counselor', label: 'Guidance & Counseling Portal' },
  { value: 'portal_storekeeper', label: 'Storekeeper & Inventory Portal' },
  { value: 'portal_lab_technician', label: 'Lab Technician Portal' },
  { value: 'portal_boarding_master', label: 'Boarding & Hostel Master Portal' },
  { value: 'portal_sports_master', label: 'Sports & Activities Portal' },
  { value: 'portal_transport_officer', label: 'Transport & Fleet Portal' },
  { value: 'portal_cafeteria_manager', label: 'Cafeteria & Refectory Portal' },
  { value: 'portal_ict_admin', label: 'Campus ICT & Systems Portal' },
  { value: 'portal_teacher', label: 'Teacher Faculty Portal' },
  { value: 'portal_staff', label: 'Staff Portal' },
  { value: 'portal_student', label: 'Student Portal' },
  { value: 'portal_parent', label: 'Parent / Guardian Portal' },
  { value: 'portal_developer', label: 'Developer API Portal' },
  { value: 'portal_fallback', label: 'Custom Duty Post Portal' },
];

export const RbacManagerView: React.FC = () => {
  const [roles, setRoles] = useState<any[]>([]);
  const [dutyPosts, setDutyPosts] = useState<any[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [editingPerms, setEditingPerms] = useState<Record<string, string[]>>({});
  const [newRoleForm, setNewRoleForm] = useState({ code: '', name: '', description: '', cloneFromRoleId: '' });
  const [newDutyPostForm, setNewDutyPostForm] = useState({
    code: '',
    name: '',
    routeSlug: '',
    targetPortal: 'portal_admin',
    fallbackPortal: 'portal_admin',
    isPortalEnabled: true,
    allowDirectLogin: true,
    sortOrder: 20,
  });
  const [editingPost, setEditingPost] = useState<any | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadRbac = async () => {
    const [rRes, dpRes] = await Promise.all([apiClient.get('/rbac/roles'), apiClient.get('/rbac/duty-posts')]);
    const list = rRes.roles || [];
    setRoles(list);
    setActions(rRes.availableActions || []);
    setDutyPosts(dpRes.dutyPosts || []);
    if (!selectedRoleId && list.length > 0) {
      const first = list.find((r: any) => r.code !== 'super_admin') || list[0];
      setSelectedRoleId(first.id);
      setEditingPerms(first.permissions || {});
    }
  };

  useEffect(() => {
    loadRbac();
  }, []);

  const selectedRole = roles.find((r) => r.id === selectedRoleId);

  const togglePerm = (mod: string, act: string) => {
    setEditingPerms((prev) => {
      const cur = prev[mod] || [];
      const next = cur.includes(act) ? cur.filter((a) => a !== act) : [...cur, act];
      return { ...prev, [mod]: next };
    });
  };

  const handleSavePermissions = async () => {
    if (!selectedRoleId) return;
    setErrorMsg(null);
    try {
      await apiClient.put(`/rbac/roles/${selectedRoleId}/permissions`, { permissions: editingPerms });
      setStatusMsg(`Saved granular permissions for '${selectedRole?.name}'.`);
      await loadRbac();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiClient.post('/rbac/roles', newRoleForm);
      setNewRoleForm({ code: '', name: '', description: '', cloneFromRoleId: '' });
      setStatusMsg('Created new RBAC role template.');
      await loadRbac();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleCreateDutyPost = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiClient.post('/rbac/duty-posts', newDutyPostForm);
      setNewDutyPostForm({
        code: '',
        name: '',
        routeSlug: '',
        targetPortal: 'portal_admin',
        fallbackPortal: 'portal_admin',
        isPortalEnabled: true,
        allowDirectLogin: true,
        sortOrder: 20,
      });
      setStatusMsg('Registered new duty post and direct portal URL.');
      await loadRbac();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleSaveDutyPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPost) return;
    setErrorMsg(null);
    try {
      await apiClient.put(`/rbac/duty-posts/${editingPost.id}`, {
        name: editingPost.name,
        description: editingPost.description,
        targetPortal: editingPost.target_portal,
        fallbackPortal: editingPost.fallback_portal,
        routeSlug: editingPost.route_slug,
        isPortalEnabled: Boolean(editingPost.is_portal_enabled),
        allowDirectLogin: Boolean(editingPost.allow_direct_login),
        sortOrder: Number(editingPost.sort_order ?? 10),
        status: editingPost.status,
      });
      setStatusMsg(`Updated portal governance for '${editingPost.name}' (${editingPost.route_slug}).`);
      setEditingPost(null);
      await loadRbac();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleTogglePortalEnabled = async (dp: any) => {
    setErrorMsg(null);
    try {
      await apiClient.put(`/rbac/duty-posts/${dp.id}`, {
        isPortalEnabled: !dp.is_portal_enabled,
      });
      setStatusMsg(`${dp.name} portal ${!dp.is_portal_enabled ? 'enabled' : 'disabled'}.`);
      await loadRbac();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500 font-medium">Super Admin · Portal Governance & RBAC</div>
          <h1 className="text-2xl font-bold text-slate-900">Portal Routes, Duty Posts & Permissions</h1>
        </div>
        {selectedRole && selectedRole.code !== 'super_admin' && (
          <button
            type="button"
            onClick={handleSavePermissions}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Save Matrix for {selectedRole.name}
          </button>
        )}
      </div>

      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{statusMsg}</div>
      )}
      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">{errorMsg}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left: Roles list & creation */}
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Role Templates</div>
            {roles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setSelectedRoleId(r.id);
                  setEditingPerms(r.permissions || {});
                }}
                className={`w-full px-3 py-2 rounded-lg text-left text-xs border transition-colors ${
                  selectedRoleId === r.id
                    ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="truncate">{r.name}</div>
                <div className="text-[10px] opacity-70 font-mono">{r.code}</div>
              </button>
            ))}
          </div>

          <form onSubmit={handleCreateRole} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-blue-600" />
              Create / Clone Role
            </div>
            <input
              type="text"
              required
              placeholder="Role Name (e.g. Lab Coordinator)"
              value={newRoleForm.name}
              onChange={(e) => setNewRoleForm({ ...newRoleForm, name: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
            />
            <input
              type="text"
              required
              placeholder="code (e.g. lab_coordinator)"
              value={newRoleForm.code}
              onChange={(e) => setNewRoleForm({ ...newRoleForm, code: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono"
            />
            <select
              value={newRoleForm.cloneFromRoleId}
              onChange={(e) => setNewRoleForm({ ...newRoleForm, cloneFromRoleId: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
            >
              <option value="">Start blank (or clone from...)</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  Clone {r.name}
                </option>
              ))}
            </select>
            <button type="submit" className="w-full py-1.5 bg-slate-900 text-white text-xs font-semibold rounded">
              Create Role
            </button>
          </form>
        </div>

        {/* Right: Permission Matrix + Duty Posts / Portal Management */}
        <div className="lg:col-span-3 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                <span>Granular Action Permissions: {selectedRole?.name}</span>
              </div>
              {selectedRole?.code === 'super_admin' && (
                <span className="text-xs text-slate-500">Super Admin holds unrestricted wildcard authority</span>
              )}
            </div>

            {selectedRole?.code !== 'super_admin' && (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3 font-semibold sticky left-0 bg-slate-50">Module</th>
                      {actions.map((a) => (
                        <th key={a} className="py-2 px-1.5 font-semibold text-center capitalize">
                          {a}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {MODULES_LIST.map((mod) => {
                      const modPerms = editingPerms[mod] || [];
                      return (
                        <tr key={mod} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-mono font-semibold text-slate-800 sticky left-0 bg-white">
                            {mod}
                          </td>
                          {actions.map((act) => (
                            <td key={act} className="py-2 px-1.5 text-center">
                              <input
                                type="checkbox"
                                checked={modPerms.includes(act)}
                                onChange={() => togglePerm(mod, act)}
                                className="cursor-pointer"
                              />
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Section C: Portal Management & Duty Posts Route Registry */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Layers className="w-4 h-4 text-blue-600" />
                  <span>Portal Management & Custom Duty-Post URL Slugs</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Configure direct URL routes (e.g. /bursar, /principal, custom routes), portal availability, and direct-login settings.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-2 px-3">Duty Post</th>
                    <th className="py-2 px-3">Route URL</th>
                    <th className="py-2 px-3">Target Workspace</th>
                    <th className="py-2 px-3">Portal State</th>
                    <th className="py-2 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dutyPosts.map((dp) => (
                    <tr key={dp.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3">
                        <div className="font-semibold text-slate-900">{dp.name}</div>
                        <div className="text-[10px] font-mono text-slate-500">{dp.code}</div>
                      </td>
                      <td className="py-2 px-3 font-mono text-blue-700">
                        {dp.route_slug || `/${String(dp.code).replace(/_/g, '-')}`}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-700">{dp.target_portal}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded ${
                            dp.is_portal_enabled && dp.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {dp.is_portal_enabled && dp.status === 'active' ? 'Enabled' : 'Disabled'}
                        </span>
                        {dp.allow_direct_login === 0 && (
                          <span className="ml-1.5 text-[10px] text-amber-700 font-medium">Direct URL Off</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setEditingPost({ ...dp })}
                          className="px-2 py-1 border border-slate-200 rounded text-[11px] font-semibold hover:bg-slate-100"
                        >
                          Configure
                        </button>
                        {dp.code !== 'super_admin' && (
                          <button
                            type="button"
                            onClick={() => handleTogglePortalEnabled(dp)}
                            className="px-2 py-1 border border-slate-200 rounded text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-slate-100"
                          >
                            <Power className="w-3 h-3" />
                            {dp.is_portal_enabled ? 'Disable' : 'Enable'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {editingPost && (
              <form
                onSubmit={handleSaveDutyPost}
                className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">
                    Configure Portal: <span className="font-mono">{editingPost.code}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingPost(null)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Portal Display Name</label>
                    <input
                      type="text"
                      required
                      value={editingPost.name}
                      onChange={(e) => setEditingPost({ ...editingPost, name: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Direct Route Slug</label>
                    <input
                      type="text"
                      required
                      value={editingPost.route_slug || ''}
                      onChange={(e) => setEditingPost({ ...editingPost, route_slug: e.target.value })}
                      placeholder="/custom-portal"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Portal Workspace Template</label>
                    <select
                      value={editingPost.target_portal}
                      onChange={(e) => setEditingPost({ ...editingPost, target_portal: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      {PORTAL_TEMPLATES.map((tpl) => (
                        <option key={tpl.value} value={tpl.value}>
                          {tpl.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-5 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingPost.is_portal_enabled)}
                      onChange={(e) => setEditingPost({ ...editingPost, is_portal_enabled: e.target.checked })}
                    />
                    Portal Enabled
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingPost.allow_direct_login)}
                      onChange={(e) => setEditingPost({ ...editingPost, allow_direct_login: e.target.checked })}
                    />
                    Allow Direct URL Login
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-700">Order:</span>
                    <input
                      type="number"
                      value={editingPost.sort_order ?? 10}
                      onChange={(e) => setEditingPost({ ...editingPost, sort_order: Number(e.target.value) })}
                      className="w-16 px-2 py-1 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="ml-auto px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded"
                  >
                    Save Portal Configuration
                  </button>
                </div>
              </form>
            )}

            <form
              onSubmit={handleCreateDutyPost}
              className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-3 border-t border-slate-200 items-center"
            >
              <input
                type="text"
                required
                placeholder="New Post Name"
                value={newDutyPostForm.name}
                onChange={(e) => setNewDutyPostForm({ ...newDutyPostForm, name: e.target.value })}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              />
              <input
                type="text"
                required
                placeholder="code_key"
                value={newDutyPostForm.code}
                onChange={(e) => {
                  const nextCode = e.target.value;
                  setNewDutyPostForm({
                    ...newDutyPostForm,
                    code: nextCode,
                    routeSlug:
                      newDutyPostForm.routeSlug || !nextCode
                        ? newDutyPostForm.routeSlug
                        : `/${nextCode.trim().toLowerCase().replace(/_/g, '-')}`,
                  });
                }}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono"
              />
              <div className="relative">
                <Globe className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="/route-slug"
                  value={newDutyPostForm.routeSlug}
                  onChange={(e) => setNewDutyPostForm({ ...newDutyPostForm, routeSlug: e.target.value })}
                  className="w-full pl-6 pr-2 py-1.5 text-xs border border-slate-300 rounded font-mono"
                />
              </div>
              <select
                value={newDutyPostForm.targetPortal}
                onChange={(e) => setNewDutyPostForm({ ...newDutyPostForm, targetPortal: e.target.value })}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              >
                {PORTAL_TEMPLATES.map((tpl) => (
                  <option key={tpl.value} value={tpl.value}>
                    {tpl.label}
                  </option>
                ))}
              </select>
              <button type="submit" className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded">
                Add Custom Portal
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
