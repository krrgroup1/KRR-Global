import React, { useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { UserRole } from '../../types/index.ts';
import { PWAInstallButton } from '../common/PWAInstallButton.tsx';
import {
  Building2,
  ShieldCheck,
  UserCheck,
  Palette,
  PlusCircle,
  School,
  Lock,
  Sliders,
  LogOut,
  LayoutDashboard,
} from 'lucide-react';

interface HeaderProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const Header: React.FC<HeaderProps> = ({ activeTab, setActiveTab }) => {
  const { currentSchool, allSchools, switchSchool, createNewSchool } = useTenant();
  const { currentUser, activeRole, switchRole, logout, portalResolution, activePortal } = useAuth();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newSchoolForm, setNewSchoolForm] = useState({
    name: '',
    shortName: '',
    motto: '',
    primaryColor: '#047857',
    secondaryColor: '#0284c7',
    accentColor: '#f59e0b',
    email: '',
    phone: '',
    country: 'United States',
  });

  const isTrueSuperAdmin = currentUser.role === 'super_admin' || currentUser.dutyPostCode === 'super_admin';
  const myHomePortal = portalResolution?.assignedPortal || activePortal || 'super_admin_home';

  const rolesList: { role: UserRole; label: string }[] = [
    { role: 'super_admin', label: 'Platform Super Admin' },
    { role: 'school_admin', label: 'School Admin / Director' },
    { role: 'principal', label: 'Principal' },
    { role: 'vice_principal', label: 'Vice Principal' },
    { role: 'bursar', label: 'Bursar / Finance' },
    { role: 'school_secretary', label: 'School Secretary' },
    { role: 'discipline_master', label: 'Discipline Master' },
    { role: 'security_supervisor', label: 'Security Supervisor' },
    { role: 'hod', label: 'Head of Department (HOD)' },
    { role: 'exam_officer', label: 'Examination Officer' },
    { role: 'academic_coordinator', label: 'Academic Coordinator' },
    { role: 'student_welfare_officer', label: 'Student Welfare Officer' },
    { role: 'librarian', label: 'Librarian' },
    { role: 'school_nurse', label: 'School Nurse / Clinic' },
    { role: 'guidance_counselor', label: 'Guidance Counselor' },
    { role: 'storekeeper', label: 'Storekeeper / Assets' },
    { role: 'lab_technician', label: 'Lab Technician' },
    { role: 'boarding_master', label: 'Boarding / Hostel Master' },
    { role: 'sports_master', label: 'Sports Coordinator' },
    { role: 'transport_officer', label: 'Transport Officer' },
    { role: 'cafeteria_manager', label: 'Cafeteria Manager' },
    { role: 'ict_admin', label: 'ICT / Systems Officer' },
    { role: 'teacher', label: 'Teacher / Faculty' },
    { role: 'staff', label: 'General Staff' },
    { role: 'student', label: 'Student' },
    { role: 'guardian', label: 'Parent / Guardian' },
  ];

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSchoolForm.name) return;

    const newId = `sch_${newSchoolForm.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString(36)}`;
    createNewSchool({
      id: newId,
      schoolId: newId,
      tenantCode: newSchoolForm.name.substring(0, 4).toUpperCase(),
      name: newSchoolForm.name,
      shortName: newSchoolForm.shortName || newSchoolForm.name,
      motto: newSchoolForm.motto || 'Empowering Minds, Shaping Futures',
      logoUrl: '/assets/images/krr_platform_crest_1797348958579.jpg',
      email: newSchoolForm.email || `contact@${newSchoolForm.name.toLowerCase().replace(/\s+/g, '')}.edu`,
      phone: newSchoolForm.phone || '+1 (555) 123-4567',
      establishedYear: new Date().getFullYear(),
      status: 'active',
      address: {
        street: '100 Academy Boulevard',
        city: 'Metropolis',
        stateProvince: 'Region',
        postalCode: '10001',
        country: newSchoolForm.country,
      },
      theme: {
        primaryColor: newSchoolForm.primaryColor,
        secondaryColor: newSchoolForm.secondaryColor,
        accentColor: newSchoolForm.accentColor,
        backgroundColor: '#f8fafc',
        surfaceColor: '#ffffff',
        textColor: '#0f172a',
        fontFamily: 'Inter, system-ui, sans-serif',
        borderRadius: 'md',
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    setShowCreateModal(false);
  };

  return (
    <header
      id="app-header"
      className="sticky top-0 z-40 bg-white border-b border-slate-200 transition-colors print:hidden"
      style={{ borderTop: '4px solid var(--school-primary, #1e3a8a)' }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-3">
          {/* School Brand identity */}
          <div className="flex items-center space-x-3 min-w-0">
            <div
              className="w-10 h-10 rounded-lg overflow-hidden flex items-center justify-center p-1 border shrink-0"
              style={{ borderColor: 'var(--school-primary, #1e3a8a)', backgroundColor: 'var(--school-bg, #f8fafc)' }}
            >
              {currentSchool.logoUrl ? (
                <img
                  src={currentSchool.logoUrl}
                  alt={currentSchool.name}
                  className="w-full h-full object-cover rounded"
                />
              ) : (
                <School className="w-5 h-5" style={{ color: 'var(--school-primary, #1e3a8a)' }} />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <span className="font-bold text-base text-slate-900 tracking-tight truncate">
                  {currentSchool.name}
                </span>
                <span className="text-[11px] font-mono text-slate-500 border border-slate-200 px-1.5 py-0.5 rounded bg-slate-50 shrink-0">
                  {currentSchool.tenantCode}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate max-w-sm">
                {currentUser.displayName} · <span className="capitalize">{(currentUser.dutyPostCode || currentUser.role).replace(/_/g, ' ')}</span>
              </p>
            </div>
          </div>

          {/* Right controls */}
          <div className="flex items-center space-x-2 shrink-0">
            {/* Return to Assigned Portal */}
            <button
              type="button"
              onClick={() => setActiveTab(myHomePortal)}
              className={`inline-flex items-center space-x-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border ${
                activeTab === myHomePortal
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>My Portal</span>
            </button>

            <PWAInstallButton />

            {isTrueSuperAdmin && (
              <>
                <div className="hidden xl:flex items-center space-x-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                  <Building2 className="w-3.5 h-3.5 text-slate-500 ml-1" />
                  <select
                    id="school-tenant-select"
                    value={currentSchool.id}
                    onChange={(e) => switchSchool(e.target.value)}
                    className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-hidden pr-1 cursor-pointer"
                  >
                    {allSchools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shortName || s.name} ({s.tenantCode})
                      </option>
                    ))}
                  </select>
                  <button
                    id="create-school-tenant-btn"
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    title="Create New White-Label School"
                    className="p-0.5 hover:bg-slate-200 rounded text-slate-600"
                  >
                    <PlusCircle className="w-3.5 h-3.5 text-emerald-600" />
                  </button>
                </div>

                <div className="hidden lg:flex items-center space-x-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                  <UserCheck className="w-3.5 h-3.5 text-indigo-600 ml-1" />
                  <select
                    id="user-role-select"
                    value={activeRole}
                    onChange={(e) => switchRole(e.target.value as UserRole)}
                    className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-hidden pr-1 cursor-pointer"
                  >
                    {rolesList.map((r) => (
                      <option key={r.role} value={r.role}>
                        View: {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  id="header-brand-studio-btn"
                  type="button"
                  onClick={() => setActiveTab('engine_config_branding')}
                  className={`hidden md:inline-flex items-center space-x-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border ${
                    activeTab === 'engine_config_branding'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Branding</span>
                </button>

                <button
                  id="settings-config-center-btn"
                  type="button"
                  onClick={() => setActiveTab('settings_config_center')}
                  className={`hidden md:inline-flex items-center space-x-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border ${
                    activeTab === 'settings_config_center'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Config</span>
                </button>

                <button
                  id="header-login-portal-btn"
                  type="button"
                  onClick={() => setActiveTab('login_portal_preview')}
                  title="Preview School Login Portal"
                  className="hidden xl:inline-flex items-center space-x-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Login Preview</span>
                </button>
              </>
            )}

            <button
              id="header-logout-btn"
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center space-x-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>

      {/* New School Creation Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <Building2 className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-slate-900 text-base">Provision New School Tenant</h3>
              </div>
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full School Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Cambridge International Lyceum"
                  value={newSchoolForm.name}
                  onChange={(e) => setNewSchoolForm({ ...newSchoolForm, name: e.target.value })}
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Short Name</label>
                  <input
                    type="text"
                    value={newSchoolForm.shortName}
                    onChange={(e) => setNewSchoolForm({ ...newSchoolForm, shortName: e.target.value })}
                    className="w-full text-sm px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Country</label>
                  <input
                    type="text"
                    value={newSchoolForm.country}
                    onChange={(e) => setNewSchoolForm({ ...newSchoolForm, country: e.target.value })}
                    className="w-full text-sm px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">School Motto</label>
                <input
                  type="text"
                  value={newSchoolForm.motto}
                  onChange={(e) => setNewSchoolForm({ ...newSchoolForm, motto: e.target.value })}
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end space-x-2.5 pt-3">
                <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg">
                  Provision School Tenant
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </header>
  );
};
