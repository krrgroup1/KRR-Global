import React, { useState } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import {
  CONFIG_CATEGORIES_METADATA,
  CONFIG_GROUPS,
} from '../../engine/config/categoryMetadata.ts';
import {
  ConfigurationCategoryKey,
  ConfigCategoryMetadata,
} from '../../types/configComprehensive.ts';
import { CategoryEditor } from './config-center/CategoryForms.tsx';
import { ConfigPreviewModal } from './config-center/ConfigPreviewModal.tsx';
import { ConfigHistoryModal } from './config-center/ConfigHistoryModal.tsx';
import { ConfigValidator } from '../../engine/config/configValidator.ts';
import { apiClient } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  Building2,
  Download,
  Upload,
  Palette,
  LayoutTemplate,
  Compass,
  LayoutDashboard,
  Layers,
  GraduationCap,
  CalendarRange,
  Award,
  Sliders,
  Trophy,
  ArrowUpRight,
  Receipt,
  CreditCard,
  FileCheck,
  FileSpreadsheet,
  PlusCircle,
  GitFork,
  Bell,
  Mail,
  MessageSquare,
  CalendarDays,
  Clock,
  PlugZap,
  Smartphone,
  ShieldAlert,
  Search,
  Save,
  RotateCcw,
  Eye,
  CheckCircle2,
  History,
  Sparkles,
  SlidersHorizontal,
  X,
  AlertCircle,
  Undo2,
} from 'lucide-react';

const ICON_MAP: Record<string, React.ElementType> = {
  Building2,
  Palette,
  LayoutTemplate,
  Compass,
  LayoutDashboard,
  Layers,
  GraduationCap,
  CalendarRange,
  Award,
  Sliders,
  Trophy,
  ArrowUpRight,
  Receipt,
  CreditCard,
  FileCheck,
  FileSpreadsheet,
  PlusCircle,
  GitFork,
  Bell,
  Mail,
  MessageSquare,
  CalendarDays,
  Clock,
  PlugZap,
  Smartphone,
  ShieldAlert,
  SlidersHorizontal,
};

export const ConfigurationCenterStudio: React.FC = () => {
  const {
    currentSchool,
    allSchools,
    switchSchool,
    completeConfig,
    hasPendingDraftChanges,
    saveDraftCategory,
    publishConfiguration,
    revertDraft,
    resetCategoryToDefault,
    rollbackToVersion,
    getVersionHistory,
    refreshData,
  } = useTenant();
  const { currentUser } = useAuth();
  const isSuperAdmin = currentUser?.role === 'super_admin' || (currentUser as any)?.isPlatformSuperAdmin;

  const [activeCategoryKey, setActiveCategoryKey] = useState<ConfigurationCategoryKey>('profile');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeGroupFilter, setActiveGroupFilter] = useState<string>('all');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [publishNotes, setPublishNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const liveValidation = React.useMemo(
    () => ConfigValidator.validateComplete(completeConfig),
    [completeConfig]
  );
  const activeCategoryIssues = liveValidation.issues.filter((i) => i.category === activeCategoryKey);

  // Filter categories by search query and group
  const filteredCategories = CONFIG_CATEGORIES_METADATA.filter((cat) => {
    const matchesGroup = activeGroupFilter === 'all' || cat.group === activeGroupFilter;
    const query = searchQuery.toLowerCase().trim();
    if (!query) return matchesGroup;

    const matchesQuery =
      cat.label.toLowerCase().includes(query) ||
      cat.description.toLowerCase().includes(query) ||
      cat.keywords.some((k) => k.toLowerCase().includes(query));

    return matchesGroup && matchesQuery;
  });

  const activeCategoryMeta =
    CONFIG_CATEGORIES_METADATA.find((c) => c.id === activeCategoryKey) || CONFIG_CATEGORIES_METADATA[0];

  const handleCategoryFieldChange = async (updatedFields: any) => {
    try {
      await saveDraftCategory(activeCategoryKey, updatedFields);
      showNotice('success', `Draft changes updated for ${activeCategoryMeta.label}`);
    } catch (err: any) {
      showNotice('error', err.message || 'Failed to update draft settings');
    }
  };

  const handlePublish = async () => {
    if (!liveValidation.isValid) {
      const firstErr = liveValidation.issues[0];
      showNotice('error', `Fix validation errors before publishing: [${firstErr.category}] ${firstErr.message}`);
      return;
    }
    const prevVersion = Number(completeConfig.version || 1);
    setIsSaving(true);
    try {
      await publishConfiguration(publishNotes || `Published configuration v${prevVersion + 1}`);
      setIsPublishModalOpen(false);
      setPublishNotes('');
      showNotice('success', `Configuration published live as Version ${prevVersion + 1}!`);
    } catch (err: any) {
      showNotice('error', err.message || 'Failed to publish configuration');
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportJson = async () => {
    try {
      const res = await apiClient.get(`/config/export?schoolId=${encodeURIComponent(currentSchool.id)}`);
      const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `krr-config-${currentSchool.id}-v${completeConfig.version || 1}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showNotice('success', 'Exported sanitized tenant configuration JSON.');
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to export configuration JSON.');
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const cfg = parsed?.config || parsed?.completeConfig || parsed?.draftConfig || parsed;
      await apiClient.post('/config/import', { schoolId: currentSchool.id, config: cfg });
      refreshData();
      showNotice('success', 'Imported JSON configuration into draft. Review and click Publish Changes.');
    } catch (err: any) {
      showNotice('error', err?.message || 'Invalid JSON configuration file.');
    }
  };

  const handleRevert = async () => {
    if (confirm('Discard all uncommitted draft changes and revert to the published configuration?')) {
      try {
        await revertDraft();
        showNotice('success', 'Draft changes reverted to published state');
      } catch (err: any) {
        showNotice('error', err.message || 'Failed to revert draft');
      }
    }
  };

  const handleResetToDefaults = async () => {
    if (confirm(`Reset "${activeCategoryMeta.label}" to sensible factory defaults?`)) {
      try {
        await resetCategoryToDefault(activeCategoryKey);
        showNotice('success', `Reset ${activeCategoryMeta.label} to default settings`);
      } catch (err: any) {
        showNotice('error', err.message || 'Failed to reset category');
      }
    }
  };

  const showNotice = (type: 'success' | 'error', message: string) => {
    setActionNotice({ type, message });
    setTimeout(() => {
      setActionNotice(null);
    }, 4000);
  };

  const ActiveIcon = ICON_MAP[activeCategoryMeta.iconName] || SlidersHorizontal;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header & Status Banner */}
      <div className="bg-slate-900 text-white p-6 rounded-2xl shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-slate-800">
        <div className="space-y-1.5">
          <div className="flex items-center space-x-2">
            <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded border border-blue-400/30">
              Phase 03 — Configuration Engine
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded border border-emerald-400/30 flex items-center space-x-1">
              <CheckCircle2 className="w-3 h-3" />
              <span>26 / 26 Categories Configured</span>
            </span>
          </div>
          <h1 className="text-2xl font-black tracking-tight flex items-center space-x-2.5">
            <span>Configuration Center</span>
            <span className="text-xs bg-slate-800 text-slate-300 px-2.5 py-1 rounded-lg border border-slate-700 font-mono font-normal">
              v{completeConfig.version} ({completeConfig.status.toUpperCase()})
            </span>
          </h1>
          <p className="text-xs text-slate-400 max-w-2xl">
            Centralized zero-code school configuration service. All frontend modules retrieve settings through ConfigurationService with reactive caching.
          </p>
        </div>

        {/* Global Toolbar Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {hasPendingDraftChanges && (
            <button
              onClick={handleRevert}
              type="button"
              className="px-3 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl border border-slate-700 flex items-center space-x-1.5 transition-all shadow-xs"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Cancel Draft</span>
            </button>
          )}

          <button
            onClick={() => setIsPreviewOpen(true)}
            type="button"
            className="px-3 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 flex items-center space-x-1.5 transition-all shadow-xs"
          >
            <Eye className="w-3.5 h-3.5 text-blue-400" />
            <span>Live Preview</span>
          </button>

          <button
            onClick={() => setIsHistoryOpen(true)}
            type="button"
            className="px-3 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 flex items-center space-x-1.5 transition-all shadow-xs"
          >
            <History className="w-3.5 h-3.5 text-indigo-400" />
            <span>History</span>
          </button>

          <button
            onClick={handleExportJson}
            type="button"
            className="px-3 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 flex items-center space-x-1.5 transition-all shadow-xs"
            title="Export sanitized tenant configuration JSON"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Export</span>
          </button>

          <label className="px-3 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 flex items-center space-x-1.5 transition-all shadow-xs cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-amber-400" />
            <span>Import</span>
            <input type="file" accept="application/json,.json" onChange={handleImportJson} className="hidden" />
          </label>

          <button
            onClick={() => setIsPublishModalOpen(true)}
            type="button"
            className={`px-4 py-2 text-xs font-bold rounded-xl flex items-center space-x-2 transition-all shadow-md ${
              hasPendingDraftChanges
                ? 'bg-blue-600 hover:bg-blue-500 text-white ring-2 ring-blue-400/40 animate-pulse'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{hasPendingDraftChanges ? 'Publish Changes' : 'Publish Version'}</span>
          </button>
        </div>
      </div>

      {/* Super Admin Tenant Selector & Validation Bar */}
      {(isSuperAdmin && allSchools.length > 1) || !liveValidation.isValid ? (
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          {isSuperAdmin && allSchools.length > 1 && (
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex items-center gap-3 shadow-xs">
              <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="text-xs font-bold text-slate-700">Target School:</span>
              <select
                value={currentSchool.id}
                onChange={(e) => switchSchool(e.target.value)}
                className="text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5"
              >
                {allSchools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.tenantCode || s.id})
                  </option>
                ))}
              </select>
            </div>
          )}
          {!liveValidation.isValid && (
            <div className="flex-1 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>{liveValidation.issues.filter((i) => i.severity === 'error').length} validation issue(s):</strong>{' '}
                {liveValidation.issues
                  .slice(0, 2)
                  .map((i) => `[${i.category}] ${i.message}`)
                  .join(' · ')}
              </span>
            </div>
          )}
        </div>
      ) : null}

      {/* Action Notification Banner */}
      {actionNotice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between shadow-xs ${
            actionNotice.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-red-50 text-red-900 border-red-200'
          }`}
        >
          <div className="flex items-center space-x-2">
            {actionNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{actionNotice.message}</span>
          </div>
          <button onClick={() => setActionNotice(null)} className="p-1 hover:bg-white/40 rounded">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search & Domain Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
        {/* Search Field */}
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search across all 26 settings categories..."
            className="w-full pl-9 pr-4 py-2 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 bg-slate-50 focus:bg-white"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Group Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            onClick={() => setActiveGroupFilter('all')}
            className={`px-2.5 py-1.5 rounded-lg font-medium transition-all ${
              activeGroupFilter === 'all'
                ? 'bg-slate-900 text-white font-semibold shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All Categories (26)
          </button>
          {CONFIG_GROUPS.map((grp) => (
            <button
              key={grp.id}
              onClick={() => setActiveGroupFilter(grp.id)}
              className={`px-2.5 py-1.5 rounded-lg font-medium transition-all ${
                activeGroupFilter === grp.id
                  ? 'bg-blue-600 text-white font-semibold shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {grp.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Workspace Layout (2-Column Category Browser & Editor) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Category Sidebar */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700 uppercase tracking-wider">
              Categories ({filteredCategories.length})
            </span>
            <span className="text-[11px] text-slate-400">Isolated per School</span>
          </div>

          <div className="divide-y divide-slate-100 max-h-[70vh] overflow-y-auto">
            {filteredCategories.map((cat) => {
              const Icon = ICON_MAP[cat.iconName] || SlidersHorizontal;
              const isSelected = activeCategoryKey === cat.id;

              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategoryKey(cat.id)}
                  type="button"
                  className={`w-full p-3.5 text-left flex items-start space-x-3 transition-all ${
                    isSelected
                      ? 'bg-blue-50/80 border-l-4 border-blue-600 text-slate-900'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div
                    className={`p-2 rounded-lg shrink-0 mt-0.5 ${
                      isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold truncate">
                        {cat.number}. {cat.label}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">#{cat.number}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{cat.description}</p>
                  </div>
                </button>
              );
            })}

            {filteredCategories.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-400">
                No categories match query "{searchQuery}".
              </div>
            )}
          </div>
        </div>

        {/* Right: Active Category Editor */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          {/* Category Editor Header */}
          <div className="p-5 border-b border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 bg-blue-600 text-white rounded-xl shadow-xs">
                <ActiveIcon className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h2 className="text-base font-extrabold text-slate-900">
                    {activeCategoryMeta.number}. {activeCategoryMeta.label}
                  </h2>
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-200 text-slate-700 px-2 py-0.5 rounded">
                    {activeCategoryMeta.group}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{activeCategoryMeta.description}</p>
              </div>
            </div>

            {/* Category Level Actions */}
            <div className="flex items-center space-x-2">
              <button
                onClick={handleResetToDefaults}
                type="button"
                className="px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 rounded-lg border border-slate-200 flex items-center space-x-1.5 shadow-2xs transition-colors"
                title="Reset this category to default parameters"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                <span>Reset Category</span>
              </button>
            </div>
          </div>

          {/* Form Content */}
          <div className="p-6 space-y-4">
            {activeCategoryIssues.length > 0 && (
              <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900 space-y-1">
                {activeCategoryIssues.map((issue, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>{issue.message}</span>
                  </div>
                ))}
              </div>
            )}
            <CategoryEditor
              categoryKey={activeCategoryKey}
              data={completeConfig[activeCategoryKey]}
              onChange={handleCategoryFieldChange}
              fullConfig={completeConfig}
            />
          </div>

          {/* Category Footer Info */}
          <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <div className="flex items-center space-x-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              <span>Reactive Caching Active: Updates propagate instantly across tenant components</span>
            </div>
            <span className="font-mono text-[10px]">Category ID: {activeCategoryKey}</span>
          </div>
        </div>
      </div>

      {/* Publish Modal */}
      {isPublishModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Publish Configuration</h3>
                <p className="text-xs text-slate-500">Increment version to v{(completeConfig.version || 1) + 1} and apply globally</p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700 uppercase">Change Summary Notes</label>
              <textarea
                rows={3}
                value={publishNotes}
                onChange={(e) => setPublishNotes(e.target.value)}
                placeholder="e.g. Updated term grading weights and tuition fee categories for 2025-2026 academic year."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 bg-white"
              />
            </div>

            <div className="p-3 bg-slate-50 rounded-xl text-[11px] text-slate-600 space-y-1">
              <div className="font-semibold text-slate-800">Publishing Guarantees:</div>
              <div>• Creates an immutable historical version snapshot</div>
              <div>• Validates all 26 category schemas prior to commitment</div>
              <div>• Applies live CSS variables and theme tokens</div>
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <button
                onClick={() => setIsPublishModalOpen(false)}
                type="button"
                className="px-4 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handlePublish}
                disabled={isSaving}
                type="button"
                className="px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg transition-colors shadow-xs"
              >
                {isSaving ? 'Publishing...' : 'Confirm & Publish Live'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Simulator Modal */}
      <ConfigPreviewModal
        isOpen={isPreviewOpen}
        onClose={() => setIsPreviewOpen(false)}
        config={completeConfig}
      />

      {/* History & Rollback Modal */}
      <ConfigHistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        history={getVersionHistory()}
        currentVersion={completeConfig.version}
        onRollback={rollbackToVersion}
      />
    </div>
  );
};
