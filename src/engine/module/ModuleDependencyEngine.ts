import { ModuleId, CoreModuleId, OptionalModuleId } from '../../types/config.ts';
import { MODULE_REGISTRY, CORE_MODULE_IDS, OPTIONAL_MODULE_IDS, ModuleMetadata } from './moduleRegistry.ts';

export interface DependencyIssue {
  moduleId: ModuleId;
  moduleName: string;
  missingDependencyId: ModuleId;
  missingDependencyName: string;
  severity: 'blocking' | 'warning';
  message: string;
}

export interface DisableImpactAnalysis {
  canDisable: boolean;
  moduleId: ModuleId;
  moduleName: string;
  isCore: boolean;
  blockerDependents: {
    id: ModuleId;
    name: string;
    description: string;
  }[];
  reason: string;
  impacts: {
    navigationItemsRemoved: string[];
    dashboardWidgetsRemoved: string[];
    reportsRemoved: string[];
    routesDisabled: string[];
    dependentModulesToCascade: ModuleId[];
  };
}

export class ModuleDependencyEngine {
  /**
   * Validates the entire enabled module set against all registered dependencies.
   */
  public static validateAllDependencies(enabledModules: Record<ModuleId, boolean>): {
    isValid: boolean;
    issues: DependencyIssue[];
  } {
    const issues: DependencyIssue[] = [];

    // Ensure all core modules are considered enabled
    const completeStatus: Record<ModuleId, boolean> = { ...enabledModules };
    for (const coreId of CORE_MODULE_IDS) {
      completeStatus[coreId] = true;
    }

    for (const [modIdStr, meta] of Object.entries(MODULE_REGISTRY)) {
      const modId = modIdStr as ModuleId;
      const isEnabled = completeStatus[modId] ?? meta.isCore;

      if (isEnabled) {
        for (const depId of meta.dependsOn) {
          const isDepEnabled = completeStatus[depId] ?? false;
          if (!isDepEnabled) {
            const depMeta = MODULE_REGISTRY[depId];
            issues.push({
              moduleId: modId,
              moduleName: meta.name,
              missingDependencyId: depId,
              missingDependencyName: depMeta ? depMeta.name : depId,
              severity: 'blocking',
              message: `Module "${meta.name}" is enabled but its required prerequisite "${depMeta?.name || depId}" is disabled.`,
            });
          }
        }
      }
    }

    return {
      isValid: issues.length === 0,
      issues,
    };
  }

  /**
   * Evaluates whether a specific module can be safely disabled without breaking downstream modules.
   */
  public static evaluateDisableSafety(
    targetModuleId: ModuleId,
    currentEnabledMap: Record<ModuleId, boolean>
  ): DisableImpactAnalysis {
    const targetMeta = MODULE_REGISTRY[targetModuleId];

    if (!targetMeta) {
      return {
        canDisable: false,
        moduleId: targetModuleId,
        moduleName: targetModuleId,
        isCore: false,
        blockerDependents: [],
        reason: `Module '${targetModuleId}' is not registered in the system.`,
        impacts: {
          navigationItemsRemoved: [],
          dashboardWidgetsRemoved: [],
          reportsRemoved: [],
          routesDisabled: [],
          dependentModulesToCascade: [],
        },
      };
    }

    // 1. Core modules are strictly non-negotiable / non-disableable
    if (targetMeta.isCore) {
      return {
        canDisable: false,
        moduleId: targetModuleId,
        moduleName: targetMeta.name,
        isCore: true,
        blockerDependents: [],
        reason: `Core foundational module '${targetMeta.name}' cannot be disabled. It is required for base tenant integrity.`,
        impacts: {
          navigationItemsRemoved: [],
          dashboardWidgetsRemoved: [],
          reportsRemoved: [],
          routesDisabled: [],
          dependentModulesToCascade: [],
        },
      };
    }

    // 2. Check for active downstream dependent modules
    const blockerDependents: { id: ModuleId; name: string; description: string }[] = [];
    const cascadeDependents: ModuleId[] = [];

    for (const [otherModIdStr, otherMeta] of Object.entries(MODULE_REGISTRY)) {
      const otherModId = otherModIdStr as ModuleId;
      if (otherModId === targetModuleId) continue;

      const isOtherActive = currentEnabledMap[otherModId] ?? otherMeta.isCore;
      if (isOtherActive && otherMeta.dependsOn.includes(targetModuleId)) {
        blockerDependents.push({
          id: otherModId,
          name: otherMeta.name,
          description: otherMeta.description,
        });
        cascadeDependents.push(otherModId);
      }
    }

    const canDisable = blockerDependents.length === 0;
    const reason = canDisable
      ? `Module '${targetMeta.name}' can be safely disabled.`
      : `Cannot disable '${targetMeta.name}' because ${blockerDependents.length} active module(s) (${blockerDependents.map((b) => b.name).join(', ')}) depend on it.`;

    // 3. Compute what will disappear/be hidden
    const navigationItemsRemoved = [targetMeta.name, ...blockerDependents.map((b) => b.name)];
    const dashboardWidgetsRemoved = targetMeta.associatedWidgets.map((w) => w.name);
    const reportsRemoved = targetMeta.associatedReports.map((r) => r.name);
    const routesDisabled = targetMeta.associatedRoutes.map((r) => r.path);

    return {
      canDisable,
      moduleId: targetModuleId,
      moduleName: targetMeta.name,
      isCore: false,
      blockerDependents,
      reason,
      impacts: {
        navigationItemsRemoved,
        dashboardWidgetsRemoved,
        reportsRemoved,
        routesDisabled,
        dependentModulesToCascade: cascadeDependents,
      },
    };
  }

  /**
   * Evaluates if a module can be safely enabled, ensuring all its prerequisites are satisfied.
   */
  public static evaluateEnableSafety(
    targetModuleId: ModuleId,
    currentEnabledMap: Record<ModuleId, boolean>
  ): {
    canEnable: boolean;
    missingPrerequisites: { id: ModuleId; name: string; description: string }[];
    reason: string;
  } {
    const meta = MODULE_REGISTRY[targetModuleId];
    if (!meta) {
      return { canEnable: false, missingPrerequisites: [], reason: 'Unknown module.' };
    }

    const missingPrerequisites: { id: ModuleId; name: string; description: string }[] = [];

    for (const depId of meta.dependsOn) {
      const depMeta = MODULE_REGISTRY[depId];
      const isDepEnabled = depMeta?.isCore ? true : (currentEnabledMap[depId] ?? false);

      if (!isDepEnabled) {
        missingPrerequisites.push({
          id: depId,
          name: depMeta?.name || depId,
          description: depMeta?.description || '',
        });
      }
    }

    const canEnable = missingPrerequisites.length === 0;
    const reason = canEnable
      ? `Prerequisites satisfied for '${meta.name}'.`
      : `To enable '${meta.name}', you must first enable: ${missingPrerequisites.map((p) => p.name).join(', ')}.`;

    return {
      canEnable,
      missingPrerequisites,
      reason,
    };
  }

  /**
   * Safely enables or disables a module with cascading dependency resolution if requested.
   */
  public static resolveModuleToggle(
    targetModuleId: ModuleId,
    desiredState: boolean,
    currentEnabledMap: Record<ModuleId, boolean>,
    cascade: boolean = false
  ): {
    success: boolean;
    updatedEnabledMap: Record<ModuleId, boolean>;
    message: string;
    affectedModules: ModuleId[];
  } {
    const meta = MODULE_REGISTRY[targetModuleId];
    if (!meta) {
      return {
        success: false,
        updatedEnabledMap: currentEnabledMap,
        message: `Module ${targetModuleId} not found.`,
        affectedModules: [],
      };
    }

    if (meta.isCore && !desiredState) {
      return {
        success: false,
        updatedEnabledMap: currentEnabledMap,
        message: `Core foundational module '${meta.name}' cannot be disabled.`,
        affectedModules: [],
      };
    }

    const updated = { ...currentEnabledMap };
    const affected: ModuleId[] = [targetModuleId];

    if (desiredState) {
      // Enabling module: auto-enable missing dependencies if cascade requested
      const safety = this.evaluateEnableSafety(targetModuleId, currentEnabledMap);
      if (!safety.canEnable) {
        if (!cascade) {
          return {
            success: false,
            updatedEnabledMap: currentEnabledMap,
            message: safety.reason,
            affectedModules: [],
          };
        }
        // Auto-enable missing prerequisites
        for (const missing of safety.missingPrerequisites) {
          updated[missing.id] = true;
          affected.push(missing.id);
        }
      }
      updated[targetModuleId] = true;
      return {
        success: true,
        updatedEnabledMap: updated,
        message: `Successfully enabled '${meta.name}'${affected.length > 1 ? ` and its prerequisites.` : '.'}`,
        affectedModules: affected,
      };
    } else {
      // Disabling module: auto-disable downstream dependents if cascade requested
      const safety = this.evaluateDisableSafety(targetModuleId, currentEnabledMap);
      if (!safety.canDisable) {
        if (!cascade) {
          return {
            success: false,
            updatedEnabledMap: currentEnabledMap,
            message: safety.reason,
            affectedModules: [],
          };
        }
        // Cascade disable all downstream dependents
        for (const blocker of safety.blockerDependents) {
          updated[blocker.id] = false;
          affected.push(blocker.id);
        }
      }
      updated[targetModuleId] = false;
      return {
        success: true,
        updatedEnabledMap: updated,
        message: `Successfully disabled '${meta.name}'${affected.length > 1 ? ` and ${affected.length - 1} dependent module(s).` : '.'}`,
        affectedModules: affected,
      };
    }
  }

  /**
   * Filters a list of dashboard widgets based on which modules are enabled.
   */
  public static filterActiveWidgets<T extends { id: string }>(
    widgets: T[],
    enabledModules: Record<ModuleId, boolean>
  ): T[] {
    return widgets.filter((w) => {
      // Find if widget belongs to a module
      for (const [modIdStr, meta] of Object.entries(MODULE_REGISTRY)) {
        const modId = modIdStr as ModuleId;
        const matches = meta.associatedWidgets.some((aw) => aw.id === w.id);
        if (matches) {
          const isEnabled = meta.isCore ? true : (enabledModules[modId] ?? false);
          if (!isEnabled) return false;
        }
      }
      return true;
    });
  }

  /**
   * Filters a list of reports based on enabled modules.
   */
  public static filterActiveReports<T extends { id: string }>(
    reports: T[],
    enabledModules: Record<ModuleId, boolean>
  ): T[] {
    return reports.filter((r) => {
      for (const [modIdStr, meta] of Object.entries(MODULE_REGISTRY)) {
        const modId = modIdStr as ModuleId;
        const matches = meta.associatedReports.some((ar) => ar.id === r.id);
        if (matches) {
          const isEnabled = meta.isCore ? true : (enabledModules[modId] ?? false);
          if (!isEnabled) return false;
        }
      }
      return true;
    });
  }

  /**
   * Checks if a specific route is accessible given the enabled module map.
   */
  public static isRouteAccessible(
    routePathOrId: string,
    enabledModules: Record<ModuleId, boolean>
  ): { isAccessible: boolean; ownerModule?: ModuleMetadata } {
    for (const meta of Object.values(MODULE_REGISTRY)) {
      const match = meta.associatedRoutes.some(
        (r) => r.path === routePathOrId || r.id === routePathOrId || meta.id === routePathOrId
      );
      if (match) {
        const isEnabled = meta.isCore ? true : (enabledModules[meta.id] ?? false);
        return { isAccessible: isEnabled, ownerModule: meta };
      }
    }
    return { isAccessible: true };
  }
}
