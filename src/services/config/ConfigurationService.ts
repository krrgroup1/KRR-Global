import {
  SchoolProfile,
  SchoolConfiguration,
  SchoolBranding,
  GradingScaleConfig,
  AssessmentWeightConfig,
  ModuleId,
  DocumentTemplate,
  MessageTemplate,
  WorkflowDefinition,
  FeeStructureConfig,
  CompleteSchoolConfiguration,
  ConfigurationCategoryKey,
  ConfigVersionSnapshot,
} from '../../types/index.ts';
import { IConfigurationService, NavigationItemConfig, SchoolFeatureLimits } from '../interfaces/IConfigurationService.ts';
import { CoreDataEngine } from '../../engine/core/CoreDataEngine.ts';
import { ConfigEngine } from '../../engine/config/ConfigEngine.ts';
import { createDefaultSchoolConfiguration } from '../../engine/config/defaultConfigs.ts';
import { ConfigValidator } from '../../engine/config/configValidator.ts';
import { SecretSanitizer } from '../../engine/config/secretSanitizer.ts';
import { logger } from '../logging/LoggerService.ts';
import { ConfigurationError, TenantNotFoundError, ValidationError } from '../../types/errors.ts';
import { apiClient, getApiAuthToken } from '../api/apiClient.ts';

export interface ServerConfigPayload {
  schoolId?: string;
  school?: any;
  version?: number;
  modules?: Record<string, boolean>;
  completeConfig?: Partial<CompleteSchoolConfiguration> | null;
  draftConfig?: Partial<CompleteSchoolConfiguration> | null;
  versionHistory?: ConfigVersionSnapshot[];
  updatedAt?: string;
}

export class ConfigurationService implements IConfigurationService {
  private static instance: ConfigurationService;
  private coreDataEngine: CoreDataEngine;

  // School Configurations: Published vs Working Draft (hydrated from live PostgreSQL)
  private publishedConfigs: Map<string, CompleteSchoolConfiguration> = new Map();
  private draftConfigs: Map<string, CompleteSchoolConfiguration> = new Map();
  private versionHistories: Map<string, ConfigVersionSnapshot[]> = new Map();

  // Cache & Event Listeners
  private listeners: Map<string, Set<(config: CompleteSchoolConfiguration) => void>> = new Map();

  private constructor() {
    this.coreDataEngine = CoreDataEngine.getInstance();
    this.initializeDefaultTenants();
  }

  public static getInstance(): ConfigurationService {
    if (!ConfigurationService.instance) {
      ConfigurationService.instance = new ConfigurationService();
    }
    return ConfigurationService.instance;
  }

  private mergeOntoDefaults(
    base: CompleteSchoolConfiguration,
    incoming?: Partial<CompleteSchoolConfiguration> | null,
    modulesFallback?: Record<string, boolean>
  ): CompleteSchoolConfiguration {
    const merged: CompleteSchoolConfiguration = JSON.parse(JSON.stringify(base));
    if (incoming && typeof incoming === 'object') {
      for (const key of Object.keys(incoming) as (keyof CompleteSchoolConfiguration)[]) {
        const val = incoming[key];
        if (val === undefined || val === null) continue;
        if (
          typeof val === 'object' &&
          !Array.isArray(val) &&
          typeof merged[key] === 'object' &&
          merged[key] !== null &&
          !Array.isArray(merged[key])
        ) {
          (merged as any)[key] = { ...(merged[key] as any), ...(val as any) };
        } else {
          (merged as any)[key] = JSON.parse(JSON.stringify(val));
        }
      }
    }
    if (modulesFallback && typeof modulesFallback === 'object' && Object.keys(modulesFallback).length > 0) {
      const hasIncomingModules =
        incoming?.modules?.enabledModules &&
        typeof incoming.modules.enabledModules === 'object' &&
        Object.keys(incoming.modules.enabledModules).length > 0;
      if (!hasIncomingModules) {
        merged.modules = {
          ...(merged.modules || ({} as any)),
          enabledModules: { ...(merged.modules?.enabledModules || {}), ...modulesFallback },
        };
      }
    }
    return merged;
  }

  public hydrateFromServer(schoolId: string, payload: ServerConfigPayload): CompleteSchoolConfiguration {
    const serverSchoolPayload = payload.school?.payload && typeof payload.school.payload === 'object'
      ? {
          ...payload.school.payload,
          id: payload.school.id || schoolId,
          name: payload.school.name || payload.school.payload.name,
          shortName: payload.school.short_name || payload.school.payload.shortName,
          motto: payload.school.motto ?? payload.school.payload.motto,
          email: payload.school.email ?? payload.school.payload.email,
          phone: payload.school.phone ?? payload.school.payload.phone,
          website: payload.school.website ?? payload.school.payload.website,
        }
      : undefined;

    const existingSchool = this.coreDataEngine.getSchool(schoolId);
    const schoolBase = serverSchoolPayload || existingSchool || undefined;
    const baseDefaults = createDefaultSchoolConfiguration(schoolId, schoolBase as any);

    const published = this.mergeOntoDefaults(baseDefaults, payload.completeConfig, payload.modules);
    published.schoolId = schoolId;
    published.version = Number(payload.version || published.version || 1);
    if (payload.updatedAt) {
      published.updatedAt = payload.updatedAt;
    }

    const draftSource = payload.draftConfig && Object.keys(payload.draftConfig).length > 0
      ? payload.draftConfig
      : payload.completeConfig;
    const draft = this.mergeOntoDefaults(baseDefaults, draftSource, payload.modules);
    draft.schoolId = schoolId;

    this.publishedConfigs.set(schoolId, published);
    this.draftConfigs.set(schoolId, draft);

    if (Array.isArray(payload.versionHistory) && payload.versionHistory.length > 0) {
      this.versionHistories.set(schoolId, payload.versionHistory);
    }

    this.syncWithCoreEngine(schoolId, published);
    if (published.branding) {
      ConfigEngine.applySchoolTheme(published.branding, {
        name: published.profile?.name,
        shortName: published.profile?.shortName,
        faviconUrl: published.branding?.faviconUrl,
        logoUrl: published.branding?.logoUrl,
      });
    }

    this.notifyListeners(schoolId, draft);
    return this.getWorkingDraft(schoolId);
  }

  private initializeDefaultTenants() {
    const schools = this.coreDataEngine.getSchools();
    for (const school of schools) {
      const initialConfig = createDefaultSchoolConfiguration(school.id, school);
      this.publishedConfigs.set(school.id, initialConfig);
      this.draftConfigs.set(school.id, JSON.parse(JSON.stringify(initialConfig)));

      const initialSnapshot: ConfigVersionSnapshot = {
        id: `snap_${school.id}_v1`,
        schoolId: school.id,
        version: 1,
        publishedAt: initialConfig.publishedAt,
        publishedBy: 'System Bootstrap',
        changeSummary: 'Initial baseline configuration created with sensible defaults',
        config: JSON.parse(JSON.stringify(initialConfig)),
      };
      this.versionHistories.set(school.id, [initialSnapshot]);
    }
  }

  private ensureTenantConfig(schoolId: string): CompleteSchoolConfiguration {
    if (!this.publishedConfigs.has(schoolId)) {
      const school = this.coreDataEngine.getSchool(schoolId);
      const initialConfig = createDefaultSchoolConfiguration(schoolId, school || undefined);
      this.publishedConfigs.set(schoolId, initialConfig);
      this.draftConfigs.set(schoolId, JSON.parse(JSON.stringify(initialConfig)));
      this.versionHistories.set(schoolId, [
        {
          id: `snap_${schoolId}_v1`,
          schoolId,
          version: 1,
          publishedAt: initialConfig.publishedAt,
          publishedBy: 'Auto Provisioning',
          changeSummary: 'Provisioned default school configuration',
          config: JSON.parse(JSON.stringify(initialConfig)),
        },
      ]);
    }
    return this.publishedConfigs.get(schoolId)!;
  }

  // --------------------------------------------------------------------------
  // MASTER COMPREHENSIVE CONFIGURATION ENGINE APIS
  // --------------------------------------------------------------------------

  public getCompleteConfiguration(schoolId: string): CompleteSchoolConfiguration {
    const config = this.ensureTenantConfig(schoolId);
    return SecretSanitizer.sanitizeObject(JSON.parse(JSON.stringify(config)));
  }

  public getCategoryConfig<K extends ConfigurationCategoryKey>(
    schoolId: string,
    categoryKey: K
  ): CompleteSchoolConfiguration[K] {
    const config = this.getWorkingDraft(schoolId);
    return SecretSanitizer.sanitizeObject(JSON.parse(JSON.stringify(config[categoryKey])));
  }

  public getWorkingDraft(schoolId: string): CompleteSchoolConfiguration {
    this.ensureTenantConfig(schoolId);
    const draft = this.draftConfigs.get(schoolId)!;
    return SecretSanitizer.sanitizeObject(JSON.parse(JSON.stringify(draft)));
  }

  public hasPendingDraftChanges(schoolId: string): boolean {
    this.ensureTenantConfig(schoolId);
    const published = this.publishedConfigs.get(schoolId);
    const draft = this.draftConfigs.get(schoolId);
    if (!published || !draft) return false;

    // Compare category payloads excluding updatedAt/status
    const pSanitized = { ...published, updatedAt: '', status: '' };
    const dSanitized = { ...draft, updatedAt: '', status: '' };
    return JSON.stringify(pSanitized) !== JSON.stringify(dSanitized);
  }

  public async saveDraftCategory<K extends ConfigurationCategoryKey>(
    schoolId: string,
    categoryKey: K,
    update: Partial<CompleteSchoolConfiguration[K]>,
    actor: string = 'School Administrator'
  ): Promise<CompleteSchoolConfiguration> {
    this.ensureTenantConfig(schoolId);
    const nextDraft: CompleteSchoolConfiguration = JSON.parse(JSON.stringify(this.draftConfigs.get(schoolId)!));

    // Validate category before updating draft
    const mergedCategory = { ...nextDraft[categoryKey], ...update };
    const valResult = ConfigValidator.validateCategory(categoryKey, mergedCategory, nextDraft);
    if (!valResult.isValid) {
      const errorMsg = valResult.issues.map((i) => `${i.field}: ${i.message}`).join(', ');
      throw new ValidationError(`Configuration validation failed for category '${categoryKey}': ${errorMsg}`);
    }

    nextDraft[categoryKey] = mergedCategory as any;
    nextDraft.updatedAt = new Date().toISOString();
    nextDraft.status = 'draft';

    // Persist directly to live PostgreSQL when authenticated — never fake success on failure
    if (getApiAuthToken()) {
      await apiClient.put('/config/draft', {
        schoolId,
        draftConfig: nextDraft,
        categoryKey,
      });
    }

    this.draftConfigs.set(schoolId, nextDraft);
    logger.info('ConfigurationService', `Saved draft changes for category '${categoryKey}' in school ${schoolId}`, {
      schoolId,
      actor,
      categoryKey,
    });

    this.notifyListeners(schoolId, nextDraft);
    return this.getWorkingDraft(schoolId);
  }

  public async publishConfiguration(
    schoolId: string,
    actor: string = 'School Administrator',
    changeSummary?: string
  ): Promise<CompleteSchoolConfiguration> {
    this.ensureTenantConfig(schoolId);
    const draft = this.draftConfigs.get(schoolId)!;

    // Validate complete configuration before publishing
    const validation = ConfigValidator.validateComplete(draft);
    if (!validation.isValid) {
      const errorMsg = validation.issues.map((i) => `[${i.category}] ${i.message}`).join('; ');
      throw new ValidationError(`Cannot publish invalid configuration: ${errorMsg}`);
    }

    let publishedConfig: CompleteSchoolConfiguration;
    let nextHistory: ConfigVersionSnapshot[];

    if (getApiAuthToken()) {
      const res = await apiClient.post('/config/publish', {
        schoolId,
        config: draft,
        changeSummary,
      });
      if (!res?.publishedConfig) {
        throw new ConfigurationError('Server did not return published configuration.', schoolId);
      }
      const school = this.coreDataEngine.getSchool(schoolId);
      const baseDefaults = createDefaultSchoolConfiguration(schoolId, school || undefined);
      publishedConfig = this.mergeOntoDefaults(baseDefaults, res.publishedConfig);
      publishedConfig.schoolId = schoolId;
      publishedConfig.version = Number(res.version || publishedConfig.version || 1);
      publishedConfig.status = 'published';
      nextHistory = Array.isArray(res.versionHistory) ? res.versionHistory : (this.versionHistories.get(schoolId) || []);
    } else {
      const currentPublished = this.publishedConfigs.get(schoolId)!;
      const nextVersion = (currentPublished.version || 1) + 1;
      const now = new Date().toISOString();

      publishedConfig = {
        ...JSON.parse(JSON.stringify(draft)),
        version: nextVersion,
        status: 'published',
        publishedAt: now,
        updatedAt: now,
        publishedBy: actor,
        changeSummary: changeSummary || `Published configuration version ${nextVersion}`,
      };

      const snapshot: ConfigVersionSnapshot = {
        id: `snap_${schoolId}_v${nextVersion}`,
        schoolId,
        version: nextVersion,
        publishedAt: now,
        publishedBy: actor,
        changeSummary: publishedConfig.changeSummary || `Version ${nextVersion}`,
        config: JSON.parse(JSON.stringify(publishedConfig)),
      };
      nextHistory = [snapshot, ...(this.versionHistories.get(schoolId) || [])];
    }

    // Store in published map and sync working draft
    this.publishedConfigs.set(schoolId, publishedConfig);
    this.draftConfigs.set(schoolId, JSON.parse(JSON.stringify(publishedConfig)));
    this.versionHistories.set(schoolId, nextHistory);

    // Synchronize core engines & apply live CSS variables
    this.syncWithCoreEngine(schoolId, publishedConfig);
    ConfigEngine.applySchoolTheme(publishedConfig.branding, {
      name: publishedConfig.profile?.name,
      shortName: publishedConfig.profile?.shortName,
      faviconUrl: publishedConfig.branding?.faviconUrl,
      logoUrl: publishedConfig.branding?.logoUrl,
    });

    logger.info('ConfigurationService', `Successfully published configuration v${publishedConfig.version} for ${schoolId}`, {
      schoolId,
      version: publishedConfig.version,
      actor,
    });

    this.notifyListeners(schoolId, publishedConfig);
    return this.getCompleteConfiguration(schoolId);
  }

  public async revertDraft(schoolId: string): Promise<CompleteSchoolConfiguration> {
    this.ensureTenantConfig(schoolId);
    let revertedDraft: CompleteSchoolConfiguration;

    if (getApiAuthToken()) {
      const res = await apiClient.post('/config/revert', { schoolId });
      const school = this.coreDataEngine.getSchool(schoolId);
      const baseDefaults = createDefaultSchoolConfiguration(schoolId, school || undefined);
      revertedDraft = res?.publishedConfig
        ? this.mergeOntoDefaults(baseDefaults, res.publishedConfig)
        : JSON.parse(JSON.stringify(this.publishedConfigs.get(schoolId)!));
      this.publishedConfigs.set(schoolId, JSON.parse(JSON.stringify(revertedDraft)));
    } else {
      revertedDraft = JSON.parse(JSON.stringify(this.publishedConfigs.get(schoolId)!));
    }

    this.draftConfigs.set(schoolId, revertedDraft);
    logger.info('ConfigurationService', `Reverted working draft to published version for school ${schoolId}`, { schoolId });
    this.notifyListeners(schoolId, revertedDraft);
    return this.getWorkingDraft(schoolId);
  }

  public async resetCategoryToDefault<K extends ConfigurationCategoryKey>(
    schoolId: string,
    categoryKey: K,
    actor: string = 'School Administrator'
  ): Promise<CompleteSchoolConfiguration> {
    this.ensureTenantConfig(schoolId);
    const school = this.coreDataEngine.getSchool(schoolId);
    const freshDefaults = createDefaultSchoolConfiguration(schoolId, school || undefined);

    const nextDraft: CompleteSchoolConfiguration = JSON.parse(JSON.stringify(this.draftConfigs.get(schoolId)!));
    nextDraft[categoryKey] = freshDefaults[categoryKey] as any;
    nextDraft.updatedAt = new Date().toISOString();
    nextDraft.status = 'draft';

    if (getApiAuthToken()) {
      await apiClient.put('/config/draft', {
        schoolId,
        draftConfig: nextDraft,
        categoryKey,
      });
    }

    this.draftConfigs.set(schoolId, nextDraft);
    logger.info('ConfigurationService', `Reset category '${categoryKey}' to sensible defaults for school ${schoolId}`, {
      schoolId,
      categoryKey,
      actor,
    });

    this.notifyListeners(schoolId, nextDraft);
    return this.getWorkingDraft(schoolId);
  }

  public getVersionHistory(schoolId: string): ConfigVersionSnapshot[] {
    this.ensureTenantConfig(schoolId);
    const history = this.versionHistories.get(schoolId) || [];
    return JSON.parse(JSON.stringify(history));
  }

  public async rollbackToVersion(
    schoolId: string,
    versionNumber: number,
    actor: string = 'School Administrator'
  ): Promise<CompleteSchoolConfiguration> {
    this.ensureTenantConfig(schoolId);
    let rolledBackConfig: CompleteSchoolConfiguration;
    let nextHistory: ConfigVersionSnapshot[];

    if (getApiAuthToken()) {
      const res = await apiClient.post('/config/rollback', { schoolId, versionNumber });
      if (!res?.publishedConfig) {
        throw new ConfigurationError(`Failed to roll back configuration to v${versionNumber}`, schoolId);
      }
      const school = this.coreDataEngine.getSchool(schoolId);
      const baseDefaults = createDefaultSchoolConfiguration(schoolId, school || undefined);
      rolledBackConfig = this.mergeOntoDefaults(baseDefaults, res.publishedConfig);
      rolledBackConfig.schoolId = schoolId;
      rolledBackConfig.version = Number(res.version || rolledBackConfig.version || 1);
      rolledBackConfig.status = 'published';
      nextHistory = Array.isArray(res.versionHistory) ? res.versionHistory : (this.versionHistories.get(schoolId) || []);
    } else {
      const history = this.versionHistories.get(schoolId) || [];
      const targetSnapshot = history.find((s) => s.version === versionNumber);

      if (!targetSnapshot) {
        throw new ConfigurationError(`Version ${versionNumber} not found in configuration history for ${schoolId}`, schoolId);
      }

      const currentPublished = this.publishedConfigs.get(schoolId)!;
      const nextVersion = currentPublished.version + 1;
      const now = new Date().toISOString();

      rolledBackConfig = {
        ...JSON.parse(JSON.stringify(targetSnapshot.config)),
        version: nextVersion,
        status: 'published',
        publishedAt: now,
        updatedAt: now,
        publishedBy: actor,
        changeSummary: `Rolled back to settings from v${versionNumber} (originally published at ${targetSnapshot.publishedAt})`,
      };

      const snapshot: ConfigVersionSnapshot = {
        id: `snap_${schoolId}_v${nextVersion}`,
        schoolId,
        version: nextVersion,
        publishedAt: now,
        publishedBy: actor,
        changeSummary: rolledBackConfig.changeSummary || `Rollback to v${versionNumber}`,
        config: JSON.parse(JSON.stringify(rolledBackConfig)),
      };
      nextHistory = [snapshot, ...history];
    }

    this.publishedConfigs.set(schoolId, rolledBackConfig);
    this.draftConfigs.set(schoolId, JSON.parse(JSON.stringify(rolledBackConfig)));
    this.versionHistories.set(schoolId, nextHistory);

    this.syncWithCoreEngine(schoolId, rolledBackConfig);
    ConfigEngine.applySchoolTheme(rolledBackConfig.branding, {
      name: rolledBackConfig.profile?.name,
      shortName: rolledBackConfig.profile?.shortName,
      faviconUrl: rolledBackConfig.branding?.faviconUrl,
      logoUrl: rolledBackConfig.branding?.logoUrl,
    });

    logger.info('ConfigurationService', `Rolled back configuration to v${versionNumber} (new version v${rolledBackConfig.version})`, {
      schoolId,
      version: rolledBackConfig.version,
      rolledBackFrom: versionNumber,
    });

    this.notifyListeners(schoolId, rolledBackConfig);
    return this.getCompleteConfiguration(schoolId);
  }

  public subscribe(schoolId: string, listener: (config: CompleteSchoolConfiguration) => void): () => void {
    if (!this.listeners.has(schoolId)) {
      this.listeners.set(schoolId, new Set());
    }
    const tenantListeners = this.listeners.get(schoolId)!;
    tenantListeners.add(listener);

    // Initial broadcast with current draft
    listener(this.getWorkingDraft(schoolId));

    return () => {
      tenantListeners.delete(listener);
    };
  }

  private notifyListeners(schoolId: string, config: CompleteSchoolConfiguration) {
    const tenantListeners = this.listeners.get(schoolId);
    if (tenantListeners) {
      const sanitized = SecretSanitizer.sanitizeObject(JSON.parse(JSON.stringify(config)));
      for (const listener of tenantListeners) {
        try {
          listener(sanitized);
        } catch (e) {
          console.error('Error notifying config listener:', e);
        }
      }
    }
  }

  private syncWithCoreEngine(schoolId: string, config: CompleteSchoolConfiguration) {
    try {
      // Sync School Profile & Branding
      this.coreDataEngine.updateSchoolBranding(schoolId, {
        name: config.profile.name,
        shortName: config.profile.shortName,
        motto: config.profile.motto,
        logoUrl: config.branding.logoUrl,
        faviconUrl: config.branding.faviconUrl,
        website: config.profile.website,
        email: config.profile.email,
        phone: config.profile.phone,
        address: config.profile.address,
        theme: {
          primaryColor: config.branding.primaryColor,
          secondaryColor: config.branding.secondaryColor,
          accentColor: config.branding.accentColor,
          backgroundColor: config.branding.backgroundColor,
          surfaceColor: config.branding.surfaceColor,
          textColor: config.branding.textColor,
          fontFamily: config.branding.fontBody,
          borderRadius: config.branding.borderRadius === 'full' ? 'lg' : config.branding.borderRadius,
        },
      });

      // Sync Modules & Academic Rules
      this.coreDataEngine.updateConfiguration(schoolId, {
        modules: config.modules.enabledModules,
        academicRules: {
          schoolId,
          activeGradingScaleId: config.grading.activeGradingScaleId,
          gradingScales: config.grading.gradingScales,
          assessmentWeights: config.assessment.assessmentWeights,
          coefficientVersions: config.assessment.coefficientVersions || [],
          rankingAlgorithm: config.ranking.algorithm === 'gpa' ? 'weighted_average' : config.ranking.algorithm,
          promotionRule: {
            minimumOverallAverage: config.promotion.minimumOverallAverage,
            maximumFailedSubjects: config.promotion.maximumFailedSubjects,
            mandatoryPassSubjectIds: config.promotion.mandatoryPassSubjectIds,
          },
        },
        customFields: config.custom_fields.customFields,
      });
    } catch (e) {
      console.error(`Failed to sync config with CoreDataEngine for ${schoolId}:`, e);
    }
  }

  // --------------------------------------------------------------------------
  // DOMAIN QUERIES & BACKWARD COMPATIBILITY
  // --------------------------------------------------------------------------

  public getSchool(schoolId: string): SchoolProfile | null {
    return this.coreDataEngine.getSchool(schoolId) || null;
  }

  public getBranding(schoolId: string): SchoolBranding['theme'] | null {
    const config = this.getCompleteConfiguration(schoolId);
    return {
      primaryColor: config.branding.primaryColor,
      secondaryColor: config.branding.secondaryColor,
      accentColor: config.branding.accentColor,
      backgroundColor: config.branding.backgroundColor,
      surfaceColor: config.branding.surfaceColor,
      textColor: config.branding.textColor,
      fontFamily: config.branding.fontBody,
      borderRadius: config.branding.borderRadius === 'full' ? 'lg' : config.branding.borderRadius,
    };
  }

  public getFeatures(schoolId: string): SchoolFeatureLimits {
    const school = this.getSchool(schoolId);
    return {
      maxStudents: school?.status === 'active' ? 5000 : 250,
      maxStorageMb: school?.status === 'active' ? 10240 : 500,
      allowCustomBranding: true,
      allowApiIntegrations: true,
      allowAutomatedWorkflows: true,
    };
  }

  public isModuleEnabled(schoolId: string, moduleId: ModuleId): boolean {
    const config = this.getCompleteConfiguration(schoolId);
    return config.modules.enabledModules[moduleId] ?? true;
  }

  public getEnabledModules(schoolId: string): ModuleId[] {
    const config = this.getCompleteConfiguration(schoolId);
    return Object.entries(config.modules.enabledModules)
      .filter(([_, isEnabled]) => isEnabled)
      .map(([mod]) => mod as ModuleId);
  }

  public getAcademicSettings(schoolId: string): SchoolConfiguration['academicRules'] | null {
    const config = this.getCompleteConfiguration(schoolId);
    return {
      schoolId,
      activeGradingScaleId: config.grading.activeGradingScaleId,
      gradingScales: config.grading.gradingScales,
      assessmentWeights: config.assessment.assessmentWeights,
      coefficientVersions: config.assessment.coefficientVersions || [],
      rankingAlgorithm: config.ranking.algorithm === 'gpa' ? 'weighted_average' : config.ranking.algorithm,
      promotionRule: {
        minimumOverallAverage: config.promotion.minimumOverallAverage,
        maximumFailedSubjects: config.promotion.maximumFailedSubjects,
        mandatoryPassSubjectIds: config.promotion.mandatoryPassSubjectIds,
      },
    };
  }

  public getActiveGradingScale(schoolId: string): GradingScaleConfig | null {
    const config = this.getCompleteConfiguration(schoolId);
    return (
      config.grading.gradingScales.find((g) => g.id === config.grading.activeGradingScaleId) ||
      config.grading.gradingScales[0] ||
      null
    );
  }

  public getGradingScales(schoolId: string): GradingScaleConfig[] {
    const config = this.getCompleteConfiguration(schoolId);
    return config.grading.gradingScales;
  }

  public getAssessmentWeights(schoolId: string): AssessmentWeightConfig[] {
    const config = this.getCompleteConfiguration(schoolId);
    return config.assessment.assessmentWeights;
  }

  public getSubjectCoefficient(schoolId: string, subjectId: string, academicYearId: string): number {
    const config = this.getCompleteConfiguration(schoolId);
    const version = config.assessment.coefficientVersions?.find(
      (v) => v.subjectId === subjectId && v.academicYearId === academicYearId
    );
    return version ? version.coefficient : 1;
  }

  public getFeeStructures(schoolId: string): FeeStructureConfig[] {
    return this.coreDataEngine.getFeeStructures(schoolId);
  }

  public getNavigation(schoolId: string, userRole: string): NavigationItemConfig[] {
    const navItems: NavigationItemConfig[] = [
      { id: 'constitution', label: 'Platform Architecture', iconName: 'ShieldCheck', category: 'core', requiredRoles: [] },
      { id: 'engine_config_center', label: 'Configuration Center', iconName: 'SlidersHorizontal', category: 'engine', requiredRoles: ['super_admin', 'school_admin'] },
      { id: 'engine_firebase', label: 'Firebase & Foundation', iconName: 'Flame', category: 'engine', requiredRoles: ['super_admin', 'school_admin'] },
      { id: 'engine_config_branding', label: 'White-Label Branding', iconName: 'Palette', category: 'engine', requiredRoles: ['super_admin', 'school_admin'] },
      { id: 'engine_config_academic', label: 'Academic & Grading Rules', iconName: 'GraduationCap', category: 'engine', requiredRoles: ['super_admin', 'school_admin', 'principal'] },
      { id: 'engine_config_modules', label: 'Module Registry', iconName: 'Layers', category: 'engine', requiredRoles: ['super_admin', 'school_admin'] },
      { id: 'engine_workflows', label: 'FSM Workflow Engine', iconName: 'GitBranch', category: 'engine', requiredRoles: ['super_admin', 'school_admin', 'principal'] },
      { id: 'engine_templates', label: 'Document & Message Templates', iconName: 'FileCode2', category: 'engine', requiredRoles: ['super_admin', 'school_admin', 'registrar'] },
      { id: 'engine_integrations', label: 'Vendor Integrations', iconName: 'Plug', category: 'engine', requiredRoles: ['super_admin', 'school_admin'] },
      { id: 'engine_audit', label: 'Audit Trail & Security', iconName: 'ShieldAlert', category: 'engine', requiredRoles: ['super_admin', 'school_admin', 'principal'] },
      { id: 'mod_students', label: 'Student Directory', iconName: 'Users', category: 'module', moduleId: 'students', requiredRoles: ['super_admin', 'school_admin', 'teacher', 'registrar'] },
      { id: 'mod_results', label: 'Academic Results', iconName: 'Award', category: 'module', moduleId: 'results', requiredRoles: ['super_admin', 'school_admin', 'teacher', 'principal'] },
      { id: 'mod_finance', label: 'Fee Schedules & Billing', iconName: 'CreditCard', category: 'module', moduleId: 'finance', requiredRoles: ['super_admin', 'school_admin', 'accountant'] },
    ];

    return navItems.filter((item) => {
      if (item.requiredRoles.length > 0 && !item.requiredRoles.includes(userRole) && userRole !== 'super_admin') {
        return false;
      }
      if (item.moduleId) {
        return this.isModuleEnabled(schoolId, item.moduleId);
      }
      return true;
    });
  }

  public getDashboardWidgets(schoolId: string, userRole: string): string[] {
    const config = this.getCompleteConfiguration(schoolId);
    return config.dashboard.widgets
      .filter((w) => w.enabled && (w.roles.includes(userRole) || userRole === 'super_admin'))
      .map((w) => w.id);
  }

  public getTemplates(schoolId: string): DocumentTemplate[] {
    return this.coreDataEngine.getTemplates(schoolId);
  }

  public getMessageTemplates(schoolId: string): MessageTemplate[] {
    return this.coreDataEngine.getMessageTemplates(schoolId);
  }

  public getWorkflows(schoolId: string): WorkflowDefinition[] {
    return this.coreDataEngine.getWorkflows(schoolId);
  }

  public async updateBranding(schoolId: string, themeUpdate: Partial<SchoolProfile['theme']>): Promise<SchoolProfile> {
    const school = this.getSchool(schoolId);
    if (!school) throw new TenantNotFoundError(schoolId);

    await this.saveDraftCategory(schoolId, 'branding', {
      primaryColor: themeUpdate.primaryColor,
      secondaryColor: themeUpdate.secondaryColor,
      accentColor: themeUpdate.accentColor,
      surfaceColor: themeUpdate.surfaceColor,
      backgroundColor: themeUpdate.backgroundColor,
      textColor: themeUpdate.textColor,
      borderRadius: themeUpdate.borderRadius,
    });

    return (await this.coreDataEngine.getSchool(schoolId))!;
  }

  public async updateModuleState(schoolId: string, moduleId: ModuleId, enabled: boolean): Promise<SchoolConfiguration> {
    const draft = this.getWorkingDraft(schoolId);
    const updatedModules = { ...draft.modules.enabledModules, [moduleId]: enabled };
    await this.saveDraftCategory(schoolId, 'modules', { enabledModules: updatedModules });
    return (await this.coreDataEngine.getConfiguration(schoolId))!;
  }

  public async updateAcademicRules(
    schoolId: string,
    rules: Partial<SchoolConfiguration['academicRules']>
  ): Promise<SchoolConfiguration> {
    if (rules.activeGradingScaleId) {
      await this.saveDraftCategory(schoolId, 'grading', { activeGradingScaleId: rules.activeGradingScaleId });
    }
    if (rules.gradingScales) {
      await this.saveDraftCategory(schoolId, 'grading', { gradingScales: rules.gradingScales });
    }
    if (rules.assessmentWeights) {
      await this.saveDraftCategory(schoolId, 'assessment', { assessmentWeights: rules.assessmentWeights });
    }
    return (await this.coreDataEngine.getConfiguration(schoolId))!;
  }
}

export const configurationService = ConfigurationService.getInstance();
