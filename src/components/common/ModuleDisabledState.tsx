import React from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { ModuleId } from '../../types/config.ts';
import { MODULE_REGISTRY } from '../../engine/module/moduleRegistry.ts';
import { ModuleDependencyEngine } from '../../engine/module/ModuleDependencyEngine.ts';
import {
  ShieldAlert,
  Power,
  Layers,
  ArrowLeft,
  Lock,
  CheckCircle2,
  AlertCircle,
  Database,
  SlidersHorizontal,
} from 'lucide-react';

interface ModuleDisabledStateProps {
  moduleId: ModuleId;
  onNavigate?: (tabId: string) => void;
}

export const ModuleDisabledState: React.FC<ModuleDisabledStateProps> = ({
  moduleId,
  onNavigate,
}) => {
  const { currentConfig, updateConfiguration, schoolProfile } = useTenant();
  const { activeRole } = useAuth();

  const meta = MODULE_REGISTRY[moduleId] || {
    id: moduleId,
    name: moduleId,
    shortName: moduleId,
    description: 'Operational module',
    category: 'operations',
    isCore: false,
    dependsOn: [],
  };

  const isAdmin = ['super_admin', 'school_admin', 'principal'].includes(activeRole);
  const enableSafety = ModuleDependencyEngine.evaluateEnableSafety(moduleId, currentConfig.modules);

  const handleQuickEnable = () => {
    const resolution = ModuleDependencyEngine.resolveModuleToggle(
      moduleId,
      true,
      currentConfig.modules,
      true // cascade enable missing prerequisites
    );

    if (resolution.success) {
      updateConfiguration({
        modules: resolution.updatedEnabledMap,
      });
    }
  };

  return (
    <div className="max-w-3xl mx-auto my-8 p-6 bg-white border border-slate-200 rounded-2xl shadow-sm">
      {/* Top Banner */}
      <div className="flex items-start space-x-4">
        <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0 text-amber-600">
          <ShieldAlert className="w-6 h-6" />
        </div>

        <div className="flex-1 space-y-1">
          <div className="flex items-center space-x-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 bg-amber-100/80 px-2 py-0.5 rounded border border-amber-300">
              Module Disabled
            </span>
            <span className="text-xs text-slate-500 font-medium">{schoolProfile?.name || 'School Tenant'}</span>
          </div>

          <h2 className="text-lg font-bold text-slate-900">
            {meta.name} is Currently Inactive
          </h2>

          <p className="text-xs text-slate-600 leading-relaxed">
            {meta.description}
          </p>
        </div>
      </div>

      {/* Safety & Data Preservation Note */}
      <div className="mt-6 p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-start space-x-3">
        <Database className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-600 leading-relaxed">
          <span className="font-bold text-slate-800">Zero Data Loss Guarantee: </span>
          Disabling this module only hides its navigation, dashboard widgets, and user interfaces.
          All historical data, student records, and logs remain securely preserved in your tenant database.
        </div>
      </div>

      {/* Module Dependencies Inspection */}
      {meta.dependsOn.length > 0 && (
        <div className="mt-4 p-4 rounded-xl border border-slate-200 bg-white space-y-2">
          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center space-x-1.5">
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            <span>Architectural Dependencies ({meta.dependsOn.length})</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            {meta.dependsOn.map((depId) => {
              const depMeta = MODULE_REGISTRY[depId];
              const isDepActive = currentConfig.modules[depId] ?? depMeta?.isCore ?? false;
              return (
                <div
                  key={depId}
                  className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                >
                  <span className="font-medium text-slate-800">{depMeta?.name || depId}</span>
                  {isDepActive ? (
                    <span className="inline-flex items-center text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3 mr-1" /> Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                      <AlertCircle className="w-3 h-3 mr-1" /> Missing
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Administrative Actions */}
      <div className="mt-6 pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center space-x-2 w-full sm:w-auto">
          {onNavigate && (
            <button
              id="module-disabled-back-btn"
              type="button"
              onClick={() => onNavigate('settings_config_center')}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center space-x-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-all"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Config Center</span>
            </button>
          )}

          {onNavigate && (
            <button
              id="module-disabled-studio-btn"
              type="button"
              onClick={() => onNavigate('engine_config_modules')}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center space-x-1.5 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-all"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Module Manager</span>
            </button>
          )}
        </div>

        {isAdmin ? (
          <button
            id="module-disabled-quick-enable-btn"
            type="button"
            onClick={handleQuickEnable}
            className="w-full sm:w-auto inline-flex items-center justify-center space-x-2 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm transition-all cursor-pointer"
          >
            <Power className="w-3.5 h-3.5" />
            <span>Enable {meta.shortName || meta.name} Now</span>
          </button>
        ) : (
          <div className="text-[11px] text-slate-500 italic">
            Administrator permissions required to toggle module states.
          </div>
        )}
      </div>
    </div>
  );
};
