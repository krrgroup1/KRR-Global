import React, { useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { ModuleId, CoreModuleId, OptionalModuleId } from '../../types/config.ts';
import { MODULE_REGISTRY, CORE_MODULE_IDS, OPTIONAL_MODULE_IDS, ModuleMetadata } from '../../engine/module/moduleRegistry.ts';
import { ModuleDependencyEngine, DisableImpactAnalysis } from '../../engine/module/ModuleDependencyEngine.ts';
import {
  Layers,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  Sparkles,
  ShieldCheck,
  Eye,
  Settings2,
  X,
  Search,
  Filter,
  ArrowRight,
  GitFork,
  FileText,
  LayoutDashboard,
  Shield,
  Save,
  RotateCcw,
  Check,
  Info,
  ChevronRight,
  HelpCircle,
  Database,
  Building,
  GraduationCap,
  Users,
  DollarSign,
  HeartHandshake,
  UserCheck,
  School,
  BookOpen,
  Calendar,
  CalendarRange,
  SlidersHorizontal,
  History,
  UserPlus,
  ClipboardCheck,
  CalendarCheck,
  Award,
  Library,
  Bus,
  Home,
  Package,
  ShieldAlert,
  FileCheck,
  MessageSquare,
  CreditCard,
} from 'lucide-react';

const ICON_MAP: Record<string, any> = {
  Lock,
  Building,
  Users,
  GraduationCap,
  HeartHandshake,
  UserCheck,
  School,
  BookOpen,
  Calendar,
  CalendarRange,
  ShieldCheck,
  SlidersHorizontal,
  History,
  UserPlus,
  ClipboardCheck,
  CalendarCheck,
  Award,
  DollarSign,
  Library,
  Bus,
  Home,
  Package,
  ShieldAlert,
  FileCheck,
  MessageSquare,
  CreditCard,
};

export const ModuleStudio: React.FC = () => {
  const { currentConfig, updateConfiguration, completeConfig, updateCategoryConfig } = useTenant();
  const { activeRole } = useAuth();

  const [activeTab, setActiveTab] = useState<'catalog' | 'dependencies' | 'presets'>('catalog');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [selectedModuleForConfig, setSelectedModuleForConfig] = useState<ModuleMetadata | null>(null);

  // Safety confirmation dialog state
  const [pendingDisableSafety, setPendingDisableSafety] = useState<DisableImpactAnalysis | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const enabledModules = currentConfig.modules || {};
  const modulesConfig = completeConfig?.modules || {
    enabledModules: currentConfig.modules || {},
    betaFeatures: {},
    customModuleLabels: {},
    moduleVisibility: {},
    modulePermissions: {},
    moduleSettings: {},
  };

  const isAdmin = ['super_admin', 'school_admin', 'principal'].includes(activeRole);

  // Filter modules
  const allModulesList = Object.values(MODULE_REGISTRY);
  const filteredModules = allModulesList.filter((m) => {
    const matchesSearch =
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.id.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesCategory =
      selectedCategoryFilter === 'all' ||
      (selectedCategoryFilter === 'core' && m.isCore) ||
      (selectedCategoryFilter === 'optional' && !m.isCore) ||
      m.category === selectedCategoryFilter;

    return matchesSearch && matchesCategory;
  });

  const activeOptionalCount = OPTIONAL_MODULE_IDS.filter((id) => enabledModules[id]).length;
  const totalActiveCount = CORE_MODULE_IDS.length + activeOptionalCount;

  // Validation report
  const dependencyValidation = ModuleDependencyEngine.validateAllDependencies(enabledModules);

  const handleToggleClick = (meta: ModuleMetadata) => {
    if (!isAdmin) {
      setFeedbackMessage({ type: 'error', text: 'You need administrative privileges to toggle modules.' });
      return;
    }

    if (meta.isCore) {
      setFeedbackMessage({
        type: 'info',
        text: `"${meta.name}" is a core foundational module and cannot be disabled.`,
      });
      return;
    }

    const currentStatus = enabledModules[meta.id] ?? false;
    const targetStatus = !currentStatus;

    if (targetStatus) {
      // Trying to enable: check prerequisites
      const enableCheck = ModuleDependencyEngine.evaluateEnableSafety(meta.id, enabledModules);
      if (!enableCheck.canEnable) {
        // Prompt with resolution
        const resolution = ModuleDependencyEngine.resolveModuleToggle(meta.id, true, enabledModules, true);
        if (resolution.success) {
          updateConfiguration({ modules: resolution.updatedEnabledMap });
          setFeedbackMessage({
            type: 'success',
            text: `Enabled "${meta.name}" and automatically activated required prerequisites (${enableCheck.missingPrerequisites.map((p) => p.name).join(', ')}).`,
          });
        }
      } else {
        const updated = { ...enabledModules, [meta.id]: true };
        updateConfiguration({ modules: updated });
        setFeedbackMessage({ type: 'success', text: `Enabled "${meta.name}" successfully.` });
      }
    } else {
      // Trying to disable: check for active dependents
      const disableSafety = ModuleDependencyEngine.evaluateDisableSafety(meta.id, enabledModules);
      if (!disableSafety.canDisable) {
        // Open safety confirmation modal
        setPendingDisableSafety(disableSafety);
      } else {
        const updated = { ...enabledModules, [meta.id]: false };
        updateConfiguration({ modules: updated });
        setFeedbackMessage({ type: 'info', text: `Disabled "${meta.name}". Historical data remains intact.` });
      }
    }
  };

  const handleConfirmCascadeDisable = () => {
    if (!pendingDisableSafety) return;
    const resolution = ModuleDependencyEngine.resolveModuleToggle(
      pendingDisableSafety.moduleId,
      false,
      enabledModules,
      true // cascade
    );
    if (resolution.success) {
      updateConfiguration({ modules: resolution.updatedEnabledMap });
      setFeedbackMessage({
        type: 'info',
        text: `Disabled "${pendingDisableSafety.moduleName}" and its dependent modules. Zero data was lost.`,
      });
    }
    setPendingDisableSafety(null);
  };

  // Presets batch applier
  const applyPreset = (presetKey: string) => {
    const newMap: Record<ModuleId, boolean> = { ...enabledModules };
    CORE_MODULE_IDS.forEach((id) => (newMap[id] = true));

    if (presetKey === 'all') {
      OPTIONAL_MODULE_IDS.forEach((id) => (newMap[id] = true));
      setFeedbackMessage({ type: 'success', text: 'All commercial extension modules enabled!' });
    } else if (presetKey === 'academic_only') {
      OPTIONAL_MODULE_IDS.forEach((id) => {
        newMap[id] = ['admissions', 'attendance', 'examinations', 'results', 'assignments'].includes(id);
      });
      setFeedbackMessage({ type: 'success', text: 'Applied "Academic & Assessment Focus" module preset.' });
    } else if (presetKey === 'boarding_academy') {
      OPTIONAL_MODULE_IDS.forEach((id) => {
        newMap[id] = ['admissions', 'attendance', 'examinations', 'results', 'finance', 'library', 'transport', 'hostel', 'discipline', 'assignments', 'communication', 'payroll'].includes(id);
      });
      setFeedbackMessage({ type: 'success', text: 'Applied "Boarding Academy Comprehensive" preset.' });
    } else if (presetKey === 'minimal_core') {
      OPTIONAL_MODULE_IDS.forEach((id) => (newMap[id] = false));
      setFeedbackMessage({ type: 'info', text: 'Reset to Minimal Core Foundation only.' });
    }

    updateConfiguration({ modules: newMap });
  };

  return (
    <div className="space-y-6 p-6 max-w-7xl mx-auto">
      {/* Header & Status Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-blue-600 mb-1">
            <Layers className="w-4 h-4" />
            <span>Institutional Feature Management • Phase 05</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Module & Feature Manager</h1>
          <p className="text-xs text-slate-500">
            Enable, disable, configure permissions, and audit dependency integrity for all foundational and optional modules.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <div className="text-xs bg-slate-100 text-slate-800 px-3 py-1.5 rounded-lg border border-slate-200 font-semibold flex items-center space-x-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>{totalActiveCount} Active Modules</span>
          </div>

          <div className="text-xs bg-blue-50 text-blue-800 px-3 py-1.5 rounded-lg border border-blue-200 font-semibold">
            {activeOptionalCount} of {OPTIONAL_MODULE_IDS.length} Optional Active
          </div>
        </div>
      </div>

      {/* Feedback Toast */}
      {feedbackMessage && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between text-xs font-medium transition-all ${
            feedbackMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : feedbackMessage.type === 'error'
              ? 'bg-rose-50 text-rose-900 border-rose-200'
              : 'bg-blue-50 text-blue-900 border-blue-200'
          }`}
        >
          <div className="flex items-center space-x-2">
            <Info className="w-4 h-4 shrink-0" />
            <span>{feedbackMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            className="text-slate-400 hover:text-slate-600 font-bold p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Dependency Health Alert */}
      {!dependencyValidation.isValid && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
          <div className="flex items-center space-x-2 text-amber-900 font-bold text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Dependency Conflict Detected ({dependencyValidation.issues.length})</span>
          </div>
          <ul className="text-xs text-amber-800 list-disc list-inside space-y-1 pl-1">
            {dependencyValidation.issues.map((issue, idx) => (
              <li key={idx}>
                <span className="font-semibold">{issue.moduleName}</span> requires{' '}
                <span className="underline font-semibold">{issue.missingDependencyName}</span> to be enabled.
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center space-x-2 border-b border-slate-200 pb-2">
        <button
          id="module-tab-catalog"
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`flex items-center space-x-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${
            activeTab === 'catalog'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Module Catalog & Feature Switches</span>
        </button>

        <button
          id="module-tab-dependencies"
          type="button"
          onClick={() => setActiveTab('dependencies')}
          className={`flex items-center space-x-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${
            activeTab === 'dependencies'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <GitFork className="w-4 h-4" />
          <span>Dependency Graph & Impact Map</span>
        </button>

        <button
          id="module-tab-presets"
          type="button"
          onClick={() => setActiveTab('presets')}
          className={`flex items-center space-x-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${
            activeTab === 'presets'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Institutional Preset Bundles</span>
        </button>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* TAB 1: CATALOG & FEATURE SWITCHES */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'catalog' && (
        <div className="space-y-6">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search modules, dependencies, features..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div className="flex items-center space-x-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center space-x-1">
                <Filter className="w-3.5 h-3.5" />
                <span>Filter:</span>
              </span>
              {['all', 'core', 'optional', 'academic', 'finance', 'operations', 'facilities', 'community'].map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategoryFilter(cat)}
                    className={`text-xs px-2.5 py-1 rounded-md font-medium capitalize whitespace-nowrap transition-all ${
                      selectedCategoryFilter === cat
                        ? 'bg-slate-900 text-white font-bold'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                )
              )}
            </div>
          </div>

          {/* Module Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredModules.map((meta) => {
              const isEnabled = meta.isCore ? true : (enabledModules[meta.id] ?? false);
              const customLabel = modulesConfig.customModuleLabels?.[meta.id];
              const Icon = ICON_MAP[meta.iconName] || Layers;

              return (
                <div
                  key={meta.id}
                  id={`module-card-${meta.id}`}
                  className={`p-4 rounded-2xl border transition-all flex flex-col justify-between ${
                    meta.isCore
                      ? 'bg-slate-50/90 border-slate-300'
                      : isEnabled
                      ? 'bg-white border-blue-300 shadow-xs ring-1 ring-blue-400/20'
                      : 'bg-slate-50/50 border-slate-200 opacity-70 hover:opacity-100'
                  }`}
                >
                  <div className="space-y-3">
                    {/* Top row: Icon + Title + Status switch */}
                    <div className="flex items-start justify-between">
                      <div className="flex items-center space-x-2.5">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                            meta.isCore
                              ? 'bg-slate-200 text-slate-700'
                              : isEnabled
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="text-xs font-bold text-slate-900 leading-snug">
                            {customLabel || meta.name}
                          </h3>
                          <div className="flex items-center space-x-1.5 mt-0.5">
                            {meta.isCore ? (
                              <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.2 rounded border border-amber-200 flex items-center space-x-0.5">
                                <Lock className="w-2.5 h-2.5" />
                                <span>Core</span>
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded capitalize">
                                {meta.category}
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400">#{meta.shortName}</span>
                          </div>
                        </div>
                      </div>

                      {/* Switch control */}
                      {meta.isCore ? (
                        <span
                          title="Core module permanently active"
                          className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center space-x-1 shrink-0"
                        >
                          <Check className="w-3 h-3" />
                          <span>Locked</span>
                        </span>
                      ) : (
                        <button
                          id={`module-switch-${meta.id}`}
                          type="button"
                          onClick={() => handleToggleClick(meta)}
                          className={`shrink-0 w-11 h-6 flex items-center rounded-full p-1 transition-colors duration-200 ease-in-out cursor-pointer ${
                            isEnabled ? 'bg-blue-600' : 'bg-slate-300'
                          }`}
                          title={isEnabled ? 'Click to disable' : 'Click to enable'}
                        >
                          <div
                            className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-200 ease-in-out ${
                              isEnabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      )}
                    </div>

                    {/* Description */}
                    <p className="text-[11px] text-slate-600 leading-relaxed line-clamp-2">
                      {meta.description}
                    </p>

                    {/* Dependencies list */}
                    {meta.dependsOn.length > 0 && (
                      <div className="text-[10px] text-slate-500 flex items-center space-x-1 pt-1 border-t border-slate-100">
                        <span className="font-semibold text-slate-600">Requires:</span>
                        <div className="flex flex-wrap gap-1">
                          {meta.dependsOn.map((depId) => {
                            const depMeta = MODULE_REGISTRY[depId];
                            const isDepActive = depMeta?.isCore ? true : (enabledModules[depId] ?? false);
                            return (
                              <span
                                key={depId}
                                className={`px-1 py-0.2 rounded border font-mono ${
                                  isDepActive
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}
                              >
                                {depMeta?.shortName || depId}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Card bottom actions */}
                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <div className="text-[10px] text-slate-400">
                      {meta.associatedReports.length} Reports • {meta.associatedWidgets.length} Widgets
                    </div>

                    <button
                      id={`module-config-btn-${meta.id}`}
                      type="button"
                      onClick={() => setSelectedModuleForConfig(meta)}
                      className="inline-flex items-center space-x-1 text-xs font-semibold text-blue-600 hover:text-blue-800 hover:bg-blue-50 px-2 py-1 rounded transition-all"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      <span>Configure</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 2: DEPENDENCY GRAPH & IMPACT MAP */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'dependencies' && (
        <div className="space-y-6">
          <div className="p-5 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                <GitFork className="w-4 h-4 text-blue-600" />
                <span>Inter-Module Dependency & Safety Architecture</span>
              </h3>
              <p className="text-xs text-slate-500">
                Visualizing prerequisite chains. If Module B depends on Module A, disabling Module A is automatically blocked unless cascading safely.
              </p>
            </div>

            <div className="space-y-3">
              {allModulesList.map((m) => {
                const isEnabled = m.isCore ? true : (enabledModules[m.id] ?? false);
                // Find downstream modules that depend on this
                const downstream = allModulesList.filter((other) => other.dependsOn.includes(m.id));

                return (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                      isEnabled ? 'bg-white border-slate-200' : 'bg-slate-50 border-slate-200 opacity-60'
                    }`}
                  >
                    <div className="flex items-center space-x-3">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          m.isCore ? 'bg-amber-500' : isEnabled ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      />
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="text-xs font-bold text-slate-900">{m.name}</span>
                          <span className="text-[10px] text-slate-400 font-mono">({m.id})</span>
                          {m.isCore && (
                            <span className="text-[9px] bg-amber-100 text-amber-800 font-bold px-1 rounded">
                              CORE FOUNDATION
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {m.dependsOn.length > 0 ? (
                            <span>
                              Depends on:{' '}
                              <strong className="text-slate-700">
                                {m.dependsOn.map((id) => MODULE_REGISTRY[id]?.name || id).join(', ')}
                              </strong>
                            </span>
                          ) : (
                            <span className="italic text-slate-400">No external prerequisites</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center space-x-3 text-xs">
                      {downstream.length > 0 ? (
                        <div className="text-right">
                          <span className="text-[11px] font-semibold text-slate-600">
                            Required by {downstream.length} module(s):
                          </span>
                          <div className="flex flex-wrap gap-1 justify-end mt-0.5">
                            {downstream.map((d) => (
                              <span
                                key={d.id}
                                className="text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200 font-medium"
                              >
                                {d.shortName}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">No downstream dependents</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 3: PRESETS */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'presets' && (
        <div className="space-y-6">
          <div className="p-5 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>One-Click Institutional Module Bundles</span>
              </h3>
              <p className="text-xs text-slate-500">
                Apply standardized commercial feature bundles tailored for different school formats. All dependencies are guaranteed safe.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Preset 1 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white hover:border-blue-300 transition-all space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">All Modules Enabled (Enterprise)</h4>
                  <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                    26 Modules
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Activates every available module: Admissions, Attendance, Exams, Results, Finance, Library, Transport, Hostel, Inventory, Discipline, Assignments, Comms, and Payroll.
                </p>
                <button
                  type="button"
                  onClick={() => applyPreset('all')}
                  className="w-full py-2 text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-all"
                >
                  Apply Enterprise All-In Preset
                </button>
              </div>

              {/* Preset 2 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white hover:border-blue-300 transition-all space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">Academic & Assessment Focus</h4>
                  <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                    18 Modules
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Focuses strictly on teaching, admissions, examinations, gradebooks, homework assignments, and digital attendance tracking.
                </p>
                <button
                  type="button"
                  onClick={() => applyPreset('academic_only')}
                  className="w-full py-2 text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-all"
                >
                  Apply Academic Preset
                </button>
              </div>

              {/* Preset 3 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white hover:border-blue-300 transition-all space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">Boarding Academy & Logistics</h4>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    25 Modules
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Enables Hostel management, Fleet transport, Discipline/Merit logs, and Full Tuition Billing alongside academic features.
                </p>
                <button
                  type="button"
                  onClick={() => applyPreset('boarding_academy')}
                  className="w-full py-2 text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-all"
                >
                  Apply Boarding Academy Preset
                </button>
              </div>

              {/* Preset 4 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-all space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">Minimal Core Baseline</h4>
                  <span className="text-[10px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-300">
                    13 Core Only
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Resets to the 13 foundational non-disableable engines only. All historical optional data remains safely preserved in storage.
                </p>
                <button
                  type="button"
                  onClick={() => applyPreset('minimal_core')}
                  className="w-full py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-300 transition-all"
                >
                  Apply Minimal Core Preset
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: MODULE CONFIGURATION DRAWER */}
      {/* ------------------------------------------------------------- */}
      {selectedModuleForConfig && (
        <ModuleConfigurationModal
          module={selectedModuleForConfig}
          onClose={() => setSelectedModuleForConfig(null)}
        />
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: SAFE DISABLE CONFIRMATION DIALOG */}
      {/* ------------------------------------------------------------- */}
      {pendingDisableSafety && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start space-x-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Dependency Warning: Disable {pendingDisableSafety.moduleName}?
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  The following active module(s) depend on <strong>{pendingDisableSafety.moduleName}</strong>:
                </p>
              </div>
            </div>

            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-2">
              {pendingDisableSafety.blockerDependents.map((blocker) => (
                <div key={blocker.id} className="flex items-center space-x-2 text-xs text-amber-900">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                  <span className="font-bold">{blocker.name}</span>
                </div>
              ))}
            </div>

            <div className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1">
              <div className="font-bold text-slate-700">What happens if you proceed?</div>
              <ul className="list-disc list-inside space-y-0.5">
                <li>Both <strong>{pendingDisableSafety.moduleName}</strong> and its dependent modules will be disabled.</li>
                <li>Their navigation menus, dashboard widgets, and reports will disappear.</li>
                <li><strong>No data is deleted</strong> — all underlying records remain safe.</li>
              </ul>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPendingDisableSafety(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmCascadeDisable}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-sm transition-all"
              >
                Cascade Disable Modules
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Detailed configuration drawer for a selected module
 */
const ModuleConfigurationModal: React.FC<{
  module: ModuleMetadata;
  onClose: () => void;
}> = ({ module, onClose }) => {
  const { completeConfig, updateCategoryConfig } = useTenant();
  const [activeSubTab, setActiveSubTab] = useState<'general' | 'visibility' | 'permissions' | 'settings'>('general');

  const modulesConfig = completeConfig?.modules || {
    enabledModules: {},
    betaFeatures: {},
    customModuleLabels: {},
    moduleVisibility: {},
    modulePermissions: {},
    moduleSettings: {},
  };

  const [customLabel, setCustomLabel] = useState<string>(
    modulesConfig.customModuleLabels?.[module.id] || module.name
  );

  const [visibility, setVisibility] = useState(
    modulesConfig.moduleVisibility?.[module.id] || {
      roles: module.defaultRoles,
      isPublicPortal: false,
      mobileAppVisible: true,
      hideFromNavigationWhenDisabled: true,
    }
  );

  const [permissions, setPermissions] = useState(
    modulesConfig.modulePermissions?.[module.id] || module.defaultPermissions
  );

  const [settingsValues, setSettingsValues] = useState<Record<string, any>>(
    modulesConfig.moduleSettings?.[module.id] || {}
  );

  const [isSaved, setIsSaved] = useState(false);

  const handleSave = () => {
    const updatedCustomLabels = {
      ...(modulesConfig.customModuleLabels || {}),
      [module.id]: customLabel,
    };

    const updatedVisibility = {
      ...(modulesConfig.moduleVisibility || {}),
      [module.id]: visibility,
    };

    const updatedPermissions = {
      ...(modulesConfig.modulePermissions || {}),
      [module.id]: permissions,
    };

    const updatedSettings = {
      ...(modulesConfig.moduleSettings || {}),
      [module.id]: settingsValues,
    };

    updateCategoryConfig('modules', {
      ...modulesConfig,
      customModuleLabels: updatedCustomLabels,
      moduleVisibility: updatedVisibility,
      modulePermissions: updatedPermissions,
      moduleSettings: updatedSettings,
    });

    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 800);
  };

  const allRoles = [
    { id: 'super_admin', label: 'Super Admin' },
    { id: 'school_admin', label: 'School Admin' },
    { id: 'principal', label: 'Head of School / Principal' },
    { id: 'teacher', label: 'Faculty / Teacher' },
    { id: 'accountant', label: 'Bursar / Accountant' },
    { id: 'registrar', label: 'Registrar' },
    { id: 'student', label: 'Student' },
    { id: 'guardian', label: 'Parent / Guardian' },
  ];

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
              <Settings2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">{module.name}</h3>
              <p className="text-xs text-slate-500">Configure institutional labels, role visibility, and operational rules</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-slate-200 px-5 pt-2 bg-slate-50/40 gap-4 text-xs font-semibold text-slate-600">
          <button
            type="button"
            onClick={() => setActiveSubTab('general')}
            className={`pb-2 border-b-2 transition-all ${
              activeSubTab === 'general' ? 'border-blue-600 text-blue-600 font-bold' : 'border-transparent'
            }`}
          >
            General & Labels
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('visibility')}
            className={`pb-2 border-b-2 transition-all ${
              activeSubTab === 'visibility' ? 'border-blue-600 text-blue-600 font-bold' : 'border-transparent'
            }`}
          >
            Role Visibility ({visibility.roles.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('permissions')}
            className={`pb-2 border-b-2 transition-all ${
              activeSubTab === 'permissions' ? 'border-blue-600 text-blue-600 font-bold' : 'border-transparent'
            }`}
          >
            Fine-Grained Permissions
          </button>
          {module.settings.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveSubTab('settings')}
              className={`pb-2 border-b-2 transition-all ${
                activeSubTab === 'settings' ? 'border-blue-600 text-blue-600 font-bold' : 'border-transparent'
              }`}
            >
              Operational Rules ({module.settings.length})
            </button>
          )}
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5 text-xs">
          {activeSubTab === 'general' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Custom Institutional Display Label
                </label>
                <p className="text-[11px] text-slate-500 mb-2">
                  Override standard module name across sidebar menus, dashboards, and student portals.
                </p>
                <input
                  type="text"
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h4 className="text-xs font-bold text-slate-800">Associated Platform Resources</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-slate-600">
                  <div>
                    <span className="font-semibold text-slate-700">Associated Reports ({module.associatedReports.length}):</span>
                    <ul className="list-disc list-inside mt-1 space-y-0.5 text-[11px]">
                      {module.associatedReports.map((r) => (
                        <li key={r.id}>{r.name}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Dashboard Widgets ({module.associatedWidgets.length}):</span>
                    <ul className="list-disc list-inside mt-1 space-y-0.5 text-[11px]">
                      {module.associatedWidgets.map((w) => (
                        <li key={w.id}>{w.name}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeSubTab === 'visibility' && (
            <div className="space-y-4">
              <div>
                <h4 className="text-xs font-bold text-slate-800 mb-1">Role-Based Navigation Visibility</h4>
                <p className="text-[11px] text-slate-500 mb-3">
                  Select which user roles will see this module in their sidebar and app launchers.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {allRoles.map((role) => {
                    const isChecked = visibility.roles.includes(role.id);
                    return (
                      <label
                        key={role.id}
                        className="flex items-center space-x-2.5 p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            const newRoles = e.target.checked
                              ? [...visibility.roles, role.id]
                              : visibility.roles.filter((r) => r !== role.id);
                            setVisibility({ ...visibility, roles: newRoles });
                          }}
                          className="w-4 h-4 text-blue-600 rounded"
                        />
                        <span className="text-xs text-slate-800 font-medium">{role.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-2">
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={visibility.mobileAppVisible}
                    onChange={(e) => setVisibility({ ...visibility, mobileAppVisible: e.target.checked })}
                    className="w-4 h-4 text-blue-600 rounded"
                  />
                  <span className="text-xs font-semibold text-slate-700">
                    Enable Mobile App Launcher & Guardian Notifications
                  </span>
                </label>
              </div>
            </div>
          )}

          {activeSubTab === 'permissions' && (
            <div className="space-y-4">
              <p className="text-[11px] text-slate-500">
                Configure fine-grained read, write, export, and administrative authority for this module.
              </p>

              <div className="space-y-3">
                {['read', 'write', 'export', 'admin'].map((permType) => (
                  <div key={permType} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <div className="font-bold text-slate-800 capitalize text-xs">
                      {permType} Capabilities ({((permissions as any)[`${permType}Roles`] || []).length} Roles)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {allRoles.map((role) => {
                        const rolesList: string[] = (permissions as any)[`${permType}Roles`] || [];
                        const isGranted = rolesList.includes(role.id);
                        return (
                          <button
                            key={role.id}
                            type="button"
                            onClick={() => {
                              const updatedRoles = isGranted
                                ? rolesList.filter((r) => r !== role.id)
                                : [...rolesList, role.id];
                              setPermissions({
                                ...permissions,
                                [`${permType}Roles`]: updatedRoles,
                              });
                            }}
                            className={`text-[11px] px-2 py-1 rounded-md border font-medium transition-all ${
                              isGranted
                                ? 'bg-blue-600 text-white border-blue-600 font-bold'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            {role.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSubTab === 'settings' && (
            <div className="space-y-4">
              <p className="text-[11px] text-slate-500">
                Granular operational settings and automated triggers for {module.name}.
              </p>

              <div className="space-y-3">
                {module.settings.map((def) => {
                  const val = settingsValues[def.key] ?? def.defaultValue;
                  return (
                    <div key={def.key} className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                      <label className="block text-xs font-bold text-slate-800">{def.label}</label>
                      <p className="text-[11px] text-slate-500">{def.description}</p>

                      {def.type === 'boolean' && (
                        <label className="flex items-center space-x-2 pt-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(val)}
                            onChange={(e) =>
                              setSettingsValues({ ...settingsValues, [def.key]: e.target.checked })
                            }
                            className="w-4 h-4 text-blue-600 rounded"
                          />
                          <span className="text-xs text-slate-700 font-medium">Enabled</span>
                        </label>
                      )}

                      {def.type === 'number' && (
                        <input
                          type="number"
                          value={val || 0}
                          onChange={(e) =>
                            setSettingsValues({ ...settingsValues, [def.key]: parseFloat(e.target.value) })
                          }
                          className="w-full sm:w-48 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      )}

                      {def.type === 'string' && (
                        <input
                          type="text"
                          value={val || ''}
                          onChange={(e) =>
                            setSettingsValues({ ...settingsValues, [def.key]: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      )}

                      {def.type === 'select' && (
                        <select
                          value={val || ''}
                          onChange={(e) =>
                            setSettingsValues({ ...settingsValues, [def.key]: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {def.options?.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="p-4 border-t border-slate-200 bg-slate-50/80 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg transition-all"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-all cursor-pointer"
          >
            {isSaved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{isSaved ? 'Saved Settings!' : 'Save Module Configuration'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
