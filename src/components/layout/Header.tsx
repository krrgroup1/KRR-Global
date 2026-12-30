import React, { useEffect, useRef, useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { UserRole } from '../../types/index.ts';
import { PWAInstallButton } from '../common/PWAInstallButton.tsx';
import { TextSizeControl } from '../common/TextSizeControl.tsx';
import {
  Building2,
  ChevronDown,
  Home,
  Lock,
  LogOut,
  Menu,
  Palette,
  PlusCircle,
  School,
  Sliders,
  UserCheck,
} from 'lucide-react';

interface HeaderProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onOpenMobileMenu?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  onOpenMobileMenu,
}) => {
  const { currentSchool, allSchools, switchSchool, createNewSchool } = useTenant();
  const { currentUser, activeRole, switchRole, logout, portalResolution, activePortal } = useAuth();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [newSchoolForm, setNewSchoolForm] = useState({
    name: '',
    shortName: '',
    motto: '',
    primaryColor: '#047857',
    secondaryColor: '#0284c7',
    accentColor: '#f59e0b',
    email: '',
    phone: '',
    country: 'Cameroon',
  });

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowToolsMenu(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowToolsMenu(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, []);

  const isTrueSuperAdmin =
    currentUser.role === 'super_admin' || currentUser.dutyPostCode === 'super_admin';
  const myHomePortal = isTrueSuperAdmin
    ? 'portal_super_admin'
    : portalResolution?.assignedPortal || activePortal || 'portal_admin';

  const rolesList: { role: UserRole; label: string }[] = [
    { role: 'super_admin', label: 'Super Admin' },
    { role: 'school_admin', label: 'School Director' },
    { role: 'principal', label: 'Principal' },
    { role: 'vice_principal', label: 'Vice Principal' },
    { role: 'bursar', label: 'Bursar / Fees' },
    { role: 'school_secretary', label: 'School Secretary' },
    { role: 'discipline_master', label: 'Discipline Master' },
    { role: 'security_supervisor', label: 'Security' },
    { role: 'hod', label: 'Head of Department' },
    { role: 'exam_officer', label: 'Exam Officer' },
    { role: 'academic_coordinator', label: 'Academic Coordinator' },
    { role: 'student_welfare_officer', label: 'Student Welfare' },
    { role: 'librarian', label: 'Librarian' },
    { role: 'school_nurse', label: 'School Nurse' },
    { role: 'guidance_counselor', label: 'Guidance Counselor' },
    { role: 'storekeeper', label: 'Storekeeper' },
    { role: 'lab_technician', label: 'Lab Technician' },
    { role: 'boarding_master', label: 'Boarding Master' },
    { role: 'sports_master', label: 'Sports Coordinator' },
    { role: 'transport_officer', label: 'Transport Officer' },
    { role: 'cafeteria_manager', label: 'Cafeteria Manager' },
    { role: 'ict_admin', label: 'IT Officer' },
    { role: 'teacher', label: 'Teacher' },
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
      email:
        newSchoolForm.email ||
        `contact@${newSchoolForm.name.toLowerCase().replace(/\s+/g, '')}.edu`,
      phone: newSchoolForm.phone || '+237 600 000 000',
      establishedYear: new Date().getFullYear(),
      status: 'active',
      address: {
        street: '100 Academy Boulevard',
        city: 'Yaounde',
        stateProvince: 'Centre',
        postalCode: '00237',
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

  const roleLabel = (currentUser.dutyPostCode || currentUser.role).replace(/_/g, ' ');

  return (
    <header
      id="app-header"
      className="sticky top-0 z-40 bg-white border-b border-slate-200 print:hidden"
      style={{ borderTop: '4px solid var(--school-primary, #1e3a8a)' }}
    >
      <div className="px-4 sm:px-6">
        <div className="flex items-center justify-between min-h-[70px] gap-4 py-2">
          {/* Left Zone: Mobile Menu + School Identity */}
          <div className="flex items-center gap-3 min-w-0">
            {onOpenMobileMenu && (
              <button
                type="button"
                onClick={onOpenMobileMenu}
                aria-label="Open menu"
                className="lg:hidden inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-bold text-slate-900 shrink-0 cursor-pointer"
              >
                <Menu className="w-5 h-5" />
                <span>Menu</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab(myHomePortal)}
              className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
              title="Go to Home Dashboard"
            >
              <div
                className="w-11 h-11 rounded-lg overflow-hidden flex items-center justify-center p-1 border shrink-0"
                style={{
                  borderColor: 'var(--school-primary, #1e3a8a)',
                  backgroundColor: 'var(--school-bg, #f8fafc)',
                }}
              >
                {currentSchool.logoUrl ? (
                  <img
                    src={currentSchool.logoUrl}
                    alt={currentSchool.name}
                    className="w-full h-full object-cover rounded"
                  />
                ) : (
                  <School
                    className="w-6 h-6"
                    style={{ color: 'var(--school-primary, #1e3a8a)' }}
                  />
                )}
              </div>
              <div className="min-w-0">
                <span className="font-bold text-base sm:text-lg text-slate-950 tracking-tight truncate block">
                  {currentSchool.name}
                </span>
                <p className="text-xs text-slate-600 truncate capitalize">
                  {currentUser.displayName} · {roleLabel}
                </p>
              </div>
            </button>
          </div>

          {/* Right Zone: Calm, Large, Plain-English Controls */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <TextSizeControl compact className="hidden md:inline-flex" />

            <button
              type="button"
              onClick={() => setActiveTab(myHomePortal)}
              className={`hidden sm:inline-flex items-center gap-2 min-h-[42px] px-3.5 rounded-lg border text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === myHomePortal
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Home className="w-4 h-4" />
              <span>Home</span>
            </button>

            {/* Clean dropdown for Tools & Settings (prevents header crowding) */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                aria-expanded={showToolsMenu}
                aria-haspopup="menu"
                onClick={() => setShowToolsMenu((v) => !v)}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-semibold text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Tools</span>
                <ChevronDown className="w-4 h-4 text-slate-600" />
              </button>

              {showToolsMenu && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-80 max-w-[92vw] rounded-xl bg-white border border-slate-300 shadow-xl p-3 space-y-3 z-50"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                    <span className="text-sm font-bold text-slate-900">Text Size</span>
                    <TextSizeControl compact />
                  </div>

                  <div>
                    <PWAInstallButton
                      label="Install App on This Device"
                      className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-900 cursor-pointer"
                    />
                  </div>

                  {isTrueSuperAdmin && (
                    <div className="space-y-3 pt-2 border-t border-slate-200">
                      <div>
                        <label
                          htmlFor="school-tenant-select"
                          className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1"
                        >
                          <Building2 className="w-4 h-4 text-slate-500" />
                          <span>Switch School</span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <select
                            id="school-tenant-select"
                            value={currentSchool.id}
                            onChange={(e) => {
                              switchSchool(e.target.value);
                              setShowToolsMenu(false);
                            }}
                            className="flex-1 min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-900 cursor-pointer"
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
                            onClick={() => {
                              setShowToolsMenu(false);
                              setShowCreateModal(true);
                            }}
                            title="Add a new school"
                            aria-label="Add a new school"
                            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-emerald-700 cursor-pointer"
                          >
                            <PlusCircle className="w-5 h-5" />
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="user-role-select"
                          className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1"
                        >
                          <UserCheck className="w-4 h-4 text-blue-700" />
                          <span>Preview Another Role</span>
                        </label>
                        <select
                          id="user-role-select"
                          value={activeRole}
                          onChange={(e) => {
                            switchRole(e.target.value as UserRole);
                            setShowToolsMenu(false);
                          }}
                          className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-900 cursor-pointer"
                        >
                          {rolesList.map((r) => (
                            <option key={r.role} value={r.role}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 gap-1.5 pt-1">
                        <button
                          id="header-brand-studio-btn"
                          type="button"
                          onClick={() => {
                            setActiveTab('engine_config_branding');
                            setShowToolsMenu(false);
                          }}
                          className="w-full min-h-[40px] flex items-center gap-2.5 px-3 rounded-lg hover:bg-slate-100 text-sm font-semibold text-slate-800 text-left cursor-pointer"
                        >
                          <Palette className="w-4 h-4 text-slate-600" />
                          <span>Logo &amp; Colors</span>
                        </button>
                        <button
                          id="settings-config-center-btn"
                          type="button"
                          onClick={() => {
                            setActiveTab('settings_config_center');
                            setShowToolsMenu(false);
                          }}
                          className="w-full min-h-[40px] flex items-center gap-2.5 px-3 rounded-lg hover:bg-slate-100 text-sm font-semibold text-slate-800 text-left cursor-pointer"
                        >
                          <Sliders className="w-4 h-4 text-slate-600" />
                          <span>School Settings</span>
                        </button>
                        <button
                          id="header-login-portal-btn"
                          type="button"
                          onClick={() => {
                            setActiveTab('login_portal_preview');
                            setShowToolsMenu(false);
                          }}
                          className="w-full min-h-[40px] flex items-center gap-2.5 px-3 rounded-lg hover:bg-slate-100 text-sm font-semibold text-slate-800 text-left cursor-pointer"
                        >
                          <Lock className="w-4 h-4 text-slate-600" />
                          <span>Preview Login Page</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              id="header-logout-btn"
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-900 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </div>

      {/* New School Creation Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-blue-700" />
                <h3 className="font-bold text-slate-950 text-lg">Add a New School</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close"
                className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-slate-100 text-slate-600 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  Full School Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. St. Joseph Bilingual College"
                  value={newSchoolForm.name}
                  onChange={(e) => setNewSchoolForm({ ...newSchoolForm, name: e.target.value })}
                  className="w-full min-h-[44px] text-base px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1">
                    Short Name
                  </label>
                  <input
                    type="text"
                    value={newSchoolForm.shortName}
                    onChange={(e) =>
                      setNewSchoolForm({ ...newSchoolForm, shortName: e.target.value })
                    }
                    className="w-full min-h-[44px] text-base px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1">
                    Country
                  </label>
                  <input
                    type="text"
                    value={newSchoolForm.country}
                    onChange={(e) =>
                      setNewSchoolForm({ ...newSchoolForm, country: e.target.value })
                    }
                    className="w-full min-h-[44px] text-base px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  School Motto
                </label>
                <input
                  type="text"
                  value={newSchoolForm.motto}
                  onChange={(e) => setNewSchoolForm({ ...newSchoolForm, motto: e.target.value })}
                  className="w-full min-h-[44px] text-base px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-700 border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  Create School
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </header>
  );
};
