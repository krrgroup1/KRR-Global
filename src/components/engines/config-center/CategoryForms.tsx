import React from 'react';
import {
  CompleteSchoolConfiguration,
  ConfigurationCategoryKey,
  SchoolProfileConfig,
  BrandingConfig,
  ThemeConfig,
  NavigationConfig,
  DashboardConfig,
  ModulesConfig,
  AcademicStructureConfig,
  AcademicPeriodsConfig,
  GradingConfig,
  AssessmentConfig,
  RankingConfig,
  PromotionConfig,
  FeesConfig,
  PaymentsConfig,
  ReportsConfig,
  FormsConfig,
  CustomFieldsConfig,
  WorkflowsConfig,
  NotificationsConfig,
  EmailConfig,
  SmsConfig,
  CalendarConfig,
  TimetableConfig,
  IntegrationsConfig,
  PwaConfig,
  AdvancedSettingsConfig,
} from '../../../types/configComprehensive.ts';
import {
  Plus,
  Trash2,
  Check,
  AlertCircle,
  HelpCircle,
  Clock,
  Sparkles,
  Lock,
  Globe,
  Sliders,
  DollarSign,
  Layers,
  FileText,
} from 'lucide-react';

interface CategoryFormProps<K extends ConfigurationCategoryKey> {
  categoryKey: K;
  data: CompleteSchoolConfiguration[K];
  onChange: (updated: Partial<CompleteSchoolConfiguration[K]>) => void;
  fullConfig: CompleteSchoolConfiguration;
}

export const CategoryEditor: React.FC<{
  categoryKey: ConfigurationCategoryKey;
  data: any;
  onChange: (updated: any) => void;
  fullConfig: CompleteSchoolConfiguration;
}> = ({ categoryKey, data, onChange, fullConfig }) => {
  switch (categoryKey) {
    case 'profile':
      return <ProfileForm data={data} onChange={onChange} />;
    case 'branding':
      return <BrandingForm data={data} onChange={onChange} />;
    case 'theme':
      return <ThemeForm data={data} onChange={onChange} />;
    case 'navigation':
      return <NavigationForm data={data} onChange={onChange} />;
    case 'dashboard':
      return <DashboardForm data={data} onChange={onChange} />;
    case 'modules':
      return <ModulesForm data={data} onChange={onChange} />;
    case 'academic_structure':
      return <AcademicStructureForm data={data} onChange={onChange} />;
    case 'academic_periods':
      return <AcademicPeriodsForm data={data} onChange={onChange} />;
    case 'grading':
      return <GradingForm data={data} onChange={onChange} />;
    case 'assessment':
      return <AssessmentForm data={data} onChange={onChange} />;
    case 'ranking':
      return <RankingForm data={data} onChange={onChange} />;
    case 'promotion':
      return <PromotionForm data={data} onChange={onChange} />;
    case 'fees':
      return <FeesForm data={data} onChange={onChange} />;
    case 'payments':
      return <PaymentsForm data={data} onChange={onChange} />;
    case 'reports':
      return <ReportsForm data={data} onChange={onChange} />;
    case 'forms':
      return <FormsForm data={data} onChange={onChange} />;
    case 'custom_fields':
      return <CustomFieldsForm data={data} onChange={onChange} />;
    case 'workflows':
      return <WorkflowsForm data={data} onChange={onChange} />;
    case 'notifications':
      return <NotificationsForm data={data} onChange={onChange} />;
    case 'email':
      return <EmailForm data={data} onChange={onChange} />;
    case 'sms':
      return <SmsForm data={data} onChange={onChange} />;
    case 'calendar':
      return <CalendarForm data={data} onChange={onChange} />;
    case 'timetable':
      return <TimetableForm data={data} onChange={onChange} />;
    case 'integrations':
      return <IntegrationsForm data={data} onChange={onChange} />;
    case 'pwa':
      return <PwaForm data={data} onChange={onChange} />;
    case 'advanced':
      return <AdvancedSettingsForm data={data} onChange={onChange} />;
    default:
      return <div className="p-4 text-xs text-slate-500">Category configuration editor loaded.</div>;
  }
};

// 1. School Profile Form
const ProfileForm: React.FC<{ data: SchoolProfileConfig; onChange: (d: Partial<SchoolProfileConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Official School Name *</label>
        <input
          type="text"
          value={data.name || ''}
          onChange={(e) => onChange({ name: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
          placeholder="e.g. St. Mary Secondary School"
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Short Name / Display Acronym *</label>
        <input
          type="text"
          value={data.shortName || ''}
          onChange={(e) => onChange({ shortName: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
          placeholder="e.g. SMSS"
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Tenant Code / ID *</label>
        <input
          type="text"
          value={data.tenantCode || ''}
          onChange={(e) => onChange({ tenantCode: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white font-mono"
          placeholder="e.g. SCH-01"
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">School Motto / Slogan</label>
        <input
          type="text"
          value={data.motto || ''}
          onChange={(e) => onChange({ motto: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
          placeholder="e.g. Excellence in Leadership & Truth"
        />
      </div>
    </div>

    <div className="border-t border-slate-200 pt-4">
      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">Contact & Institutional Registration</h4>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Institutional Email *</label>
          <input
            type="email"
            value={data.email || ''}
            onChange={(e) => onChange({ email: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Phone Number</label>
          <input
            type="text"
            value={data.phone || ''}
            onChange={(e) => onChange({ phone: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Website URL</label>
          <input
            type="url"
            value={data.website || ''}
            onChange={(e) => onChange({ website: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
          />
        </div>
      </div>
    </div>

    <div className="border-t border-slate-200 pt-4">
      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">Address & Jurisdiction</h4>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="md:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">Street Address</label>
          <input
            type="text"
            value={data.address?.street || ''}
            onChange={(e) => onChange({ address: { ...data.address, street: e.target.value } })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">City</label>
          <input
            type="text"
            value={data.address?.city || ''}
            onChange={(e) => onChange({ address: { ...data.address, city: e.target.value } })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Country</label>
          <input
            type="text"
            value={data.address?.country || ''}
            onChange={(e) => onChange({ address: { ...data.address, country: e.target.value } })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
          />
        </div>
      </div>
    </div>
  </div>
);

// 2. Branding Form
const BrandingForm: React.FC<{ data: BrandingConfig; onChange: (d: Partial<BrandingConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div>
      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">Color Palette & Brand Identity</h4>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
          <label className="block text-xs font-bold text-slate-700">Primary Color</label>
          <div className="flex items-center space-x-2">
            <input
              type="color"
              value={data.primaryColor || '#1e3a8a'}
              onChange={(e) => onChange({ primaryColor: e.target.value })}
              className="w-9 h-9 rounded-lg border border-slate-300 cursor-pointer p-0.5"
            />
            <input
              type="text"
              value={data.primaryColor || ''}
              onChange={(e) => onChange({ primaryColor: e.target.value })}
              className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
            />
          </div>
        </div>

        <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
          <label className="block text-xs font-bold text-slate-700">Secondary Color</label>
          <div className="flex items-center space-x-2">
            <input
              type="color"
              value={data.secondaryColor || '#0284c7'}
              onChange={(e) => onChange({ secondaryColor: e.target.value })}
              className="w-9 h-9 rounded-lg border border-slate-300 cursor-pointer p-0.5"
            />
            <input
              type="text"
              value={data.secondaryColor || ''}
              onChange={(e) => onChange({ secondaryColor: e.target.value })}
              className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
            />
          </div>
        </div>

        <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
          <label className="block text-xs font-bold text-slate-700">Accent Color</label>
          <div className="flex items-center space-x-2">
            <input
              type="color"
              value={data.accentColor || '#f59e0b'}
              onChange={(e) => onChange({ accentColor: e.target.value })}
              className="w-9 h-9 rounded-lg border border-slate-300 cursor-pointer p-0.5"
            />
            <input
              type="text"
              value={data.accentColor || ''}
              onChange={(e) => onChange({ accentColor: e.target.value })}
              className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
            />
          </div>
        </div>
      </div>
    </div>

    <div className="border-t border-slate-200 pt-4">
      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">Logos & Digital Assets</h4>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Primary Logo URL</label>
          <input
            type="text"
            value={data.logoUrl || ''}
            onChange={(e) => onChange({ logoUrl: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
            placeholder="https://..."
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Favicon URL</label>
          <input
            type="text"
            value={data.faviconUrl || ''}
            onChange={(e) => onChange({ faviconUrl: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
            placeholder="https://..."
          />
        </div>
      </div>
    </div>
  </div>
);

// 3. Theme Form
const ThemeForm: React.FC<{ data: ThemeConfig; onChange: (d: Partial<ThemeConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Interface Color Scheme</label>
        <select
          value={data.colorScheme || 'light'}
          onChange={(e) => onChange({ colorScheme: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500"
        >
          <option value="light">Light Mode (Default)</option>
          <option value="dark">Dark Mode</option>
          <option value="system">Follow User System Preference</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Layout UI Density</label>
        <select
          value={data.density || 'comfortable'}
          onChange={(e) => onChange({ density: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500"
        >
          <option value="compact">Compact (High Information Density)</option>
          <option value="comfortable">Comfortable (Standard)</option>
          <option value="spacious">Spacious (Accessible Padding)</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Sidebar Aesthetic</label>
        <select
          value={data.sidebarStyle || 'dark'}
          onChange={(e) => onChange({ sidebarStyle: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500"
        >
          <option value="dark">Slate Dark (Professional)</option>
          <option value="light">Crisp Light</option>
          <option value="brand">Brand Primary Color Tint</option>
        </select>
      </div>
    </div>

    <div className="p-4 bg-white rounded-xl border border-slate-200 flex items-center justify-between">
      <div>
        <div className="text-xs font-bold text-slate-800">Interface Motion & Micro-Animations</div>
        <div className="text-[11px] text-slate-500">Enable subtle smooth transitions and layout animations across views</div>
      </div>
      <input
        type="checkbox"
        checked={data.animationsEnabled ?? true}
        onChange={(e) => onChange({ animationsEnabled: e.target.checked })}
        className="w-4 h-4 text-blue-600 rounded"
      />
    </div>
  </div>
);

// 4. Navigation Form
const NavigationForm: React.FC<{ data: NavigationConfig; onChange: (d: Partial<NavigationConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Navigation Group Visibility</h4>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        {Object.entries(data.enabledGroups || {}).map(([grp, isEnabled]) => (
          <label key={grp} className="flex items-center space-x-2 p-2 bg-slate-50 rounded-lg border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(isEnabled)}
              onChange={(e) =>
                onChange({
                  enabledGroups: { ...data.enabledGroups, [grp]: e.target.checked },
                })
              }
              className="w-3.5 h-3.5 text-blue-600 rounded"
            />
            <span className="font-semibold text-slate-700 capitalize">{grp}</span>
          </label>
        ))}
      </div>
    </div>
  </div>
);

// 5. Dashboard Form
const DashboardForm: React.FC<{ data: DashboardConfig; onChange: (d: Partial<DashboardConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Global School Announcement Banner</h4>
      <div className="flex items-center space-x-3 mb-2">
        <input
          type="checkbox"
          id="banner_toggle"
          checked={data.announcementsBanner?.enabled ?? false}
          onChange={(e) =>
            onChange({
              announcementsBanner: { ...data.announcementsBanner, enabled: e.target.checked },
            })
          }
          className="w-4 h-4 text-blue-600 rounded"
        />
        <label htmlFor="banner_toggle" className="text-xs font-semibold text-slate-700">
          Display announcement banner on user dashboards
        </label>
      </div>

      {data.announcementsBanner?.enabled && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Banner Title</label>
            <input
              type="text"
              value={data.announcementsBanner.title || ''}
              onChange={(e) =>
                onChange({
                  announcementsBanner: { ...data.announcementsBanner, title: e.target.value },
                })
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Banner Text</label>
            <input
              type="text"
              value={data.announcementsBanner.message || ''}
              onChange={(e) =>
                onChange({
                  announcementsBanner: { ...data.announcementsBanner, message: e.target.value },
                })
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            />
          </div>
        </div>
      )}
    </div>
  </div>
);

// 6. Modules Form
const ModulesForm: React.FC<{ data: ModulesConfig; onChange: (d: Partial<ModulesConfig>) => void }> = ({
  data,
  onChange,
}) => {
  const enabledMap = data.enabledModules || {};

  return (
    <div className="space-y-6">
      <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Operational Feature Modules</h4>
            <p className="text-[11px] text-slate-500">Enable or disable extension modules. Core foundation modules are locked active.</p>
          </div>
          <span className="text-[11px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
            Phase 05 Module Manager
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2">
          {Object.entries(enabledMap).map(([modId, isEnabled]) => {
            const isCore = ['authentication', 'school', 'users', 'students', 'guardians', 'teachers', 'classes', 'subjects', 'academic_years', 'terms', 'permissions', 'settings', 'audit'].includes(modId);
            return (
              <div
                key={modId}
                className={`p-3 rounded-xl border flex items-center justify-between transition-all ${
                  isCore
                    ? 'bg-amber-50/50 border-amber-200/80'
                    : isEnabled
                    ? 'bg-blue-50/40 border-blue-200'
                    : 'bg-slate-50 border-slate-200 opacity-60'
                }`}
              >
                <div>
                  <div className="flex items-center space-x-1.5">
                    <span className="text-xs font-bold text-slate-800 capitalize">{modId.replace(/_/g, ' ')}</span>
                    {isCore && (
                      <span className="text-[9px] font-bold text-amber-800 bg-amber-100 px-1 py-0.2 rounded border border-amber-200">
                        CORE
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500">{isCore ? 'Foundational (Locked)' : isEnabled ? 'Active in Tenant' : 'Disabled'}</div>
                </div>

                {isCore ? (
                  <span className="text-[10px] font-bold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded">Locked</span>
                ) : (
                  <input
                    type="checkbox"
                    checked={Boolean(isEnabled)}
                    onChange={(e) =>
                      onChange({
                        enabledModules: { ...data.enabledModules, [modId]: e.target.checked } as any,
                      })
                    }
                    className="w-4 h-4 text-blue-600 rounded cursor-pointer"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// 7. Academic Structure Form
const AcademicStructureForm: React.FC<{
  data: AcademicStructureConfig;
  onChange: (d: Partial<AcademicStructureConfig>) => void;
}> = ({ data, onChange }) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Curriculum Framework</label>
        <select
          value={data.curriculumType || 'standard_k12'}
          onChange={(e) => onChange({ curriculumType: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500"
        >
          <option value="standard_k12">Standard K-12 Curriculum</option>
          <option value="cambridge_igcse">Cambridge IGCSE & A-Levels</option>
          <option value="ib_diploma">International Baccalaureate (IB)</option>
          <option value="cbse">CBSE / Indian National Board</option>
          <option value="waec">WAEC / WASSCE Standard</option>
          <option value="french_bac">French Baccalauréat</option>
          <option value="custom">Custom Framework</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Credit System</label>
        <div className="flex items-center space-x-3 pt-2">
          <input
            type="checkbox"
            id="credit_sys"
            checked={data.creditSystemEnabled ?? true}
            onChange={(e) => onChange({ creditSystemEnabled: e.target.checked })}
            className="w-4 h-4 text-blue-600 rounded"
          />
          <label htmlFor="credit_sys" className="text-xs text-slate-700 font-medium">
            Enable graduation credit accumulation tracking
          </label>
        </div>
      </div>
    </div>

    <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Class Grade Levels ({data.levels?.length || 0})</h4>
      </div>
      <div className="space-y-2">
        {data.levels?.map((lvl, index) => (
          <div key={lvl.id || index} className="flex items-center space-x-2 text-xs">
            <input
              type="text"
              value={lvl.name}
              onChange={(e) => {
                const copy = [...(data.levels || [])];
                copy[index] = { ...copy[index], name: e.target.value };
                onChange({ levels: copy });
              }}
              className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
              placeholder="e.g. Grade 10"
            />
            <input
              type="number"
              value={lvl.numericLevel}
              onChange={(e) => {
                const copy = [...(data.levels || [])];
                copy[index] = { ...copy[index], numericLevel: parseInt(e.target.value) || 0 };
                onChange({ levels: copy });
              }}
              className="w-20 px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-center font-mono"
            />
          </div>
        ))}
      </div>
    </div>
  </div>
);

// 8. Academic Periods Form
const AcademicPeriodsForm: React.FC<{
  data: AcademicPeriodsConfig;
  onChange: (d: Partial<AcademicPeriodsConfig>) => void;
}> = ({ data, onChange }) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Term Division Structure</label>
        <select
          value={data.termStructure || 'trimesters'}
          onChange={(e) => onChange({ termStructure: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="semesters">Semesters (2 per Academic Year)</option>
          <option value="trimesters">Trimesters (3 per Academic Year)</option>
          <option value="quarters">Quarters (4 per Academic Year)</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Working Days Per Week</label>
        <input
          type="number"
          min="4"
          max="7"
          value={data.workingDaysPerWeek || 5}
          onChange={(e) => onChange({ workingDaysPerWeek: parseInt(e.target.value) || 5 })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        />
      </div>

      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Week Start Day</label>
        <select
          value={data.weekStartDay || 'monday'}
          onChange={(e) => onChange({ weekStartDay: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="monday">Monday</option>
          <option value="sunday">Sunday</option>
          <option value="saturday">Saturday</option>
        </select>
      </div>
    </div>
  </div>
);

// 9. Grading Form
const GradingForm: React.FC<{ data: GradingConfig; onChange: (d: Partial<GradingConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Active Grading Scale</label>
        <select
          value={data.activeGradingScaleId || ''}
          onChange={(e) => onChange({ activeGradingScaleId: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
        >
          {data.gradingScales?.map((scale) => (
            <option key={scale.id} value={scale.id}>
              {scale.name} ({scale.type})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Honor Roll Threshold (GPA)</label>
        <input
          type="number"
          step="0.1"
          value={data.honorRollThreshold || 3.5}
          onChange={(e) => onChange({ honorRollThreshold: parseFloat(e.target.value) || 3.5 })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        />
      </div>
    </div>
  </div>
);

// 10. Assessment Form
const AssessmentForm: React.FC<{ data: AssessmentConfig; onChange: (d: Partial<AssessmentConfig>) => void }> = ({
  data,
  onChange,
}) => {
  const currentTotal = (data.assessmentWeights || []).reduce((s, w) => s + (Number(w.weightPercentage) || 0), 0);
  const isValidSum = Math.abs(currentTotal - 100) < 0.01;

  return (
    <div className="space-y-6">
      <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Assessment Component Weighting</h4>
            <div className="text-[11px] text-slate-500">Components must total 100% of final subject evaluation</div>
          </div>
          <span
            className={`text-xs font-bold px-2.5 py-1 rounded-full ${
              isValidSum ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
            }`}
          >
            Total: {currentTotal}% {isValidSum ? '✓' : '(Must equal 100%)'}
          </span>
        </div>

        <div className="space-y-2">
          {data.assessmentWeights?.map((item, index) => (
            <div key={item.id || index} className="flex items-center space-x-2 text-xs">
              <input
                type="text"
                value={item.name}
                onChange={(e) => {
                  const copy = [...(data.assessmentWeights || [])];
                  copy[index] = { ...copy[index], name: e.target.value };
                  onChange({ assessmentWeights: copy });
                }}
                className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                placeholder="Component Name (e.g. Midterm)"
              />
              <div className="flex items-center space-x-1">
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={item.weightPercentage}
                  onChange={(e) => {
                    const copy = [...(data.assessmentWeights || [])];
                    copy[index] = { ...copy[index], weightPercentage: parseFloat(e.target.value) || 0 };
                    onChange({ assessmentWeights: copy });
                  }}
                  className="w-20 px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-center font-bold"
                />
                <span className="text-slate-400 font-bold">%</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// 11. Ranking Form
const RankingForm: React.FC<{ data: RankingConfig; onChange: (d: Partial<RankingConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Ranking Algorithm</label>
        <select
          value={data.algorithm || 'weighted_average'}
          onChange={(e) => onChange({ algorithm: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="weighted_average">Weighted Coefficient Average</option>
          <option value="simple_average">Simple Unweighted Arithmetic Average</option>
          <option value="total_points">Total Aggregate Points</option>
          <option value="gpa">Cumulative Grade Point Average (GPA)</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Tie-Breaker Rule</label>
        <select
          value={data.tieBreakerRule || 'subject_coefficients'}
          onChange={(e) => onChange({ tieBreakerRule: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="subject_coefficients">Subject Coefficient Priority</option>
          <option value="highest_exam_score">Highest Final Exam Score</option>
          <option value="co_ranked">Co-Rank (Shared Position)</option>
        </select>
      </div>
    </div>
  </div>
);

// 12. Promotion Form
const PromotionForm: React.FC<{ data: PromotionConfig; onChange: (d: Partial<PromotionConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Min Overall Average (%)</label>
        <input
          type="number"
          min="0"
          max="100"
          value={data.minimumOverallAverage || 60}
          onChange={(e) => onChange({ minimumOverallAverage: parseFloat(e.target.value) || 60 })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-bold text-center"
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Max Failed Subjects Allowed</label>
        <input
          type="number"
          min="0"
          max="5"
          value={data.maximumFailedSubjects ?? 1}
          onChange={(e) => onChange({ maximumFailedSubjects: parseInt(e.target.value) || 0 })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-bold text-center"
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Trial Promotion</label>
        <div className="flex items-center space-x-2 pt-2">
          <input
            type="checkbox"
            id="trial_promo"
            checked={data.allowTrialPromotion ?? true}
            onChange={(e) => onChange({ allowTrialPromotion: e.target.checked })}
            className="w-4 h-4 text-blue-600 rounded"
          />
          <label htmlFor="trial_promo" className="text-xs text-slate-700">
            Allow conditional probationary pass
          </label>
        </div>
      </div>
    </div>
  </div>
);

// 13. Fees Form
const FeesForm: React.FC<{ data: FeesConfig; onChange: (d: Partial<FeesConfig>) => void }> = ({ data, onChange }) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Default Currency Code (ISO)</label>
        <input
          type="text"
          maxLength={3}
          value={data.currency || 'XAF'}
          onChange={(e) => onChange({ currency: e.target.value.toUpperCase() })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono uppercase"
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Currency Symbol</label>
        <input
          type="text"
          value={data.currencySymbol || 'FCFA'}
          onChange={(e) => onChange({ currencySymbol: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-center font-bold"
        />
      </div>
    </div>

    <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Active Fee Categories</h4>
      <div className="space-y-2">
        {data.feeCategories?.map((cat, index) => (
          <div key={cat.id || index} className="flex items-center space-x-2 text-xs">
            <input
              type="text"
              value={cat.name}
              onChange={(e) => {
                const copy = [...(data.feeCategories || [])];
                copy[index] = { ...copy[index], name: e.target.value };
                onChange({ feeCategories: copy });
              }}
              className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
            />
            <div className="flex items-center space-x-1">
              <span className="text-slate-400 font-bold">{data.currencySymbol}</span>
              <input
                type="number"
                value={cat.defaultAmount}
                onChange={(e) => {
                  const copy = [...(data.feeCategories || [])];
                  copy[index] = { ...copy[index], defaultAmount: parseFloat(e.target.value) || 0 };
                  onChange({ feeCategories: copy });
                }}
                className="w-24 px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-mono text-right"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  </div>
);

// 14. Payments Form
const PaymentsForm: React.FC<{ data: PaymentsConfig; onChange: (d: Partial<PaymentsConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Default Payment Gateway</label>
        <select
          value={data.defaultGateway || 'stripe'}
          onChange={(e) => onChange({ defaultGateway: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white capitalize"
        >
          <option value="stripe">Stripe</option>
          <option value="flutterwave">Flutterwave</option>
          <option value="bank_transfer">Direct Bank Wire / Transfer</option>
          <option value="cash">On-Campus Cash Desk</option>
        </select>
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Receipt Number Prefix</label>
        <input
          type="text"
          value={data.receiptPrefix || 'REC'}
          onChange={(e) => onChange({ receiptPrefix: e.target.value.toUpperCase() })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono"
        />
      </div>
    </div>
  </div>
);

// 15. Reports Form
const ReportsForm: React.FC<{ data: ReportsConfig; onChange: (d: Partial<ReportsConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Report Card Header Layout</label>
        <select
          value={data.headerLayout || 'modern'}
          onChange={(e) => onChange({ headerLayout: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white capitalize"
        >
          <option value="modern">Modern Clean Header</option>
          <option value="classic">Classic Academic Crest</option>
          <option value="minimal">Minimal Compact</option>
          <option value="crest_center">Crest Centered Institutional</option>
        </select>
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Signatory Title</label>
        <input
          type="text"
          value={data.signatureTitle || 'Head of School / Principal'}
          onChange={(e) => onChange({ signatureTitle: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        />
      </div>
    </div>
  </div>
);

// 16. Forms Form
const FormsForm: React.FC<{ data: FormsConfig; onChange: (d: Partial<FormsConfig>) => void }> = ({ data, onChange }) => (
  <div className="space-y-6">
    <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-bold text-slate-800">Public Online Registration</div>
          <div className="text-[11px] text-slate-500">Allow prospective students & parents to submit admission forms online</div>
        </div>
        <input
          type="checkbox"
          checked={data.publicRegistrationOpen ?? true}
          onChange={(e) => onChange({ publicRegistrationOpen: e.target.checked })}
          className="w-4 h-4 text-blue-600 rounded"
        />
      </div>
    </div>
  </div>
);

// 17. Custom Fields Form
const CustomFieldsForm: React.FC<{ data: CustomFieldsConfig; onChange: (d: Partial<CustomFieldsConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
        Configured Custom Attributes ({data.customFields?.length || 0})
      </h4>
      <div className="space-y-2">
        {data.customFields?.map((field, idx) => (
          <div key={field.id || idx} className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs flex justify-between items-center">
            <div>
              <span className="font-bold text-slate-800">{field.label}</span>
              <span className="text-[10px] text-slate-500 ml-2 font-mono">({field.targetEntity}.{field.name})</span>
            </div>
            <span className="text-[10px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded font-mono uppercase">
              {field.type}
            </span>
          </div>
        ))}
      </div>
    </div>
  </div>
);

// 18. Workflows Form
const WorkflowsForm: React.FC<{ data: WorkflowsConfig; onChange: (d: Partial<WorkflowsConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-bold text-slate-800">Multi-Step Grade Approval Flow</div>
          <div className="text-[11px] text-slate-500">Require Teacher Submission → Head of Department Review → Principal Final Approval</div>
        </div>
        <input
          type="checkbox"
          checked={data.requireMultiStepApprovalForGrades ?? true}
          onChange={(e) => onChange({ requireMultiStepApprovalForGrades: e.target.checked })}
          className="w-4 h-4 text-blue-600 rounded"
        />
      </div>
    </div>
  </div>
);

// 19. Notifications Form
const NotificationsForm: React.FC<{ data: NotificationsConfig; onChange: (d: Partial<NotificationsConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Automated Event Trigger Dispatch</h4>
      <div className="space-y-2">
        {data.eventTriggers?.map((trig, idx) => (
          <div key={trig.eventName || idx} className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg text-xs">
            <span className="font-semibold text-slate-700">{trig.label}</span>
            <div className="flex space-x-3 text-[11px]">
              <label className="flex items-center space-x-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trig.email}
                  onChange={(e) => {
                    const copy = [...(data.eventTriggers || [])];
                    copy[idx] = { ...copy[idx], email: e.target.checked };
                    onChange({ eventTriggers: copy });
                  }}
                />
                <span>Email</span>
              </label>
              <label className="flex items-center space-x-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trig.sms}
                  onChange={(e) => {
                    const copy = [...(data.eventTriggers || [])];
                    copy[idx] = { ...copy[idx], sms: e.target.checked };
                    onChange({ eventTriggers: copy });
                  }}
                />
                <span>SMS</span>
              </label>
              <label className="flex items-center space-x-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trig.inApp}
                  onChange={(e) => {
                    const copy = [...(data.eventTriggers || [])];
                    copy[idx] = { ...copy[idx], inApp: e.target.checked };
                    onChange({ eventTriggers: copy });
                  }}
                />
                <span>In-App</span>
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  </div>
);

// 20. Email Form
const EmailForm: React.FC<{ data: EmailConfig; onChange: (d: Partial<EmailConfig>) => void }> = ({ data, onChange }) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Outbound Sender Name</label>
        <input
          type="text"
          value={data.senderName || ''}
          onChange={(e) => onChange({ senderName: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Sender Email Address</label>
        <input
          type="email"
          value={data.senderEmail || ''}
          onChange={(e) => onChange({ senderEmail: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono"
        />
      </div>
    </div>
  </div>
);

// 21. SMS Form
const SmsForm: React.FC<{ data: SmsConfig; onChange: (d: Partial<SmsConfig>) => void }> = ({ data, onChange }) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Alphanumeric Sender ID</label>
        <input
          type="text"
          maxLength={11}
          value={data.senderId || ''}
          onChange={(e) => onChange({ senderId: e.target.value.toUpperCase() })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono uppercase"
          placeholder="e.g. SCHOOLID"
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Max SMS Character Limit</label>
        <input
          type="number"
          value={data.maxSmsLength || 160}
          onChange={(e) => onChange({ maxSmsLength: parseInt(e.target.value) || 160 })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono"
        />
      </div>
    </div>
  </div>
);

// 22. Calendar Form
const CalendarForm: React.FC<{ data: CalendarConfig; onChange: (d: Partial<CalendarConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Upcoming Academic Milestones</h4>
      <div className="space-y-2">
        {data.events?.map((ev) => (
          <div key={ev.id} className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg text-xs">
            <span className="font-semibold text-slate-800">{ev.title}</span>
            <span className="text-[11px] font-mono text-slate-500">{ev.date}</span>
          </div>
        ))}
      </div>
    </div>
  </div>
);

// 23. Timetable Form
const TimetableForm: React.FC<{ data: TimetableConfig; onChange: (d: Partial<TimetableConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Periods Per Day</label>
        <input
          type="number"
          min="1"
          max="12"
          value={data.periodsPerDay || 7}
          onChange={(e) => onChange({ periodsPerDay: parseInt(e.target.value) || 7 })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-bold text-center"
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Period Duration (Minutes)</label>
        <input
          type="number"
          min="20"
          max="90"
          value={data.periodDurationMinutes || 45}
          onChange={(e) => onChange({ periodDurationMinutes: parseInt(e.target.value) || 45 })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-bold text-center"
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Morning Assembly Start Time</label>
        <input
          type="time"
          value={data.morningStartTime || '08:15'}
          onChange={(e) => onChange({ morningStartTime: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono text-center"
        />
      </div>
    </div>
  </div>
);

// 24. Integrations Form
const IntegrationsForm: React.FC<{ data: IntegrationsConfig; onChange: (d: Partial<IntegrationsConfig>) => void }> = ({
  data,
  onChange,
}) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Authentication Adapter</label>
        <select
          value={data.activeAuth || 'firebase'}
          onChange={(e) => onChange({ activeAuth: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-bold"
        >
          <option value="firebase">Firebase Auth</option>
          <option value="local_jwt">Local PostgreSQL Auth</option>
          <option value="oidc">OIDC / SSO</option>
        </select>
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Storage Provider</label>
        <select
          value={data.activeStorage || 'supabase'}
          onChange={(e) => onChange({ activeStorage: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-bold"
        >
          <option value="supabase">Supabase Storage</option>
          <option value="cloudinary">Cloudinary</option>
          <option value="local">Local Server Storage</option>
        </select>
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Payment Engine</label>
        <select
          value={data.activePayment || 'mtn_momo'}
          onChange={(e) => onChange({ activePayment: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-bold"
        >
          <option value="mtn_momo">MTN MoMo</option>
          <option value="orange_money">Orange Money</option>
          <option value="flutterwave">Flutterwave</option>
          <option value="stripe">Stripe</option>
          <option value="manual_cash">Manual Cash / Bank</option>
        </select>
      </div>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Active Email Provider</label>
        <select
          value={data.activeEmail || 'smtp'}
          onChange={(e) => onChange({ activeEmail: e.target.value as any })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="smtp">SMTP Relay</option>
          <option value="resend">Resend</option>
          <option value="sendgrid">SendGrid</option>
        </select>
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">API Rate Limit (req/min)</label>
        <input
          type="number"
          min={60}
          max={10000}
          value={data.apiRateLimit || 1200}
          onChange={(e) => onChange({ apiRateLimit: Math.max(60, parseInt(e.target.value, 10) || 1200) })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono"
        />
      </div>
    </div>
    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900">
      API secrets and private keys are never stored in browser configuration or returned from the API. Configure live credentials via server environment variables (`SMTP_*`, `WHATSAPP_*`, `SUPABASE_*`, `CLOUDINARY_*`).
    </div>
  </div>
);

// 25. PWA Form
const PwaForm: React.FC<{ data: PwaConfig; onChange: (d: Partial<PwaConfig>) => void }> = ({ data, onChange }) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">PWA Application Title</label>
        <input
          type="text"
          value={data.appName || ''}
          onChange={(e) => onChange({ appName: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">PWA Short Name</label>
        <input
          type="text"
          value={data.shortName || ''}
          onChange={(e) => onChange({ shortName: e.target.value })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        />
      </div>
    </div>
  </div>
);

// 26. Advanced Settings Form
const AdvancedSettingsForm: React.FC<{
  data: AdvancedSettingsConfig;
  onChange: (d: Partial<AdvancedSettingsConfig>) => void;
}> = ({ data, onChange }) => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Session Inactivity Timeout (Minutes)</label>
        <input
          type="number"
          min="5"
          max="480"
          value={data.sessionTimeoutMinutes || 60}
          onChange={(e) => onChange({ sessionTimeoutMinutes: parseInt(e.target.value) || 60 })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-bold"
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Audit Log Retention Window (Days)</label>
        <input
          type="number"
          min="30"
          max="3650"
          value={data.auditLogRetentionDays || 365}
          onChange={(e) => onChange({ auditLogRetentionDays: parseInt(e.target.value) || 365 })}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-bold"
        />
      </div>
    </div>

    <div className="p-4 bg-red-50/50 rounded-xl border border-red-200 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-bold text-red-900">Tenant Maintenance Mode</div>
          <div className="text-[11px] text-red-700">Restrict access to non-administrative users during system maintenance</div>
        </div>
        <input
          type="checkbox"
          checked={data.maintenanceMode ?? false}
          onChange={(e) => onChange({ maintenanceMode: e.target.checked })}
          className="w-4 h-4 text-red-600 rounded"
        />
      </div>
    </div>
  </div>
);
