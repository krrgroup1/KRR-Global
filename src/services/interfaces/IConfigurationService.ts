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

export interface SchoolFeatureLimits {
  maxStudents: number;
  maxStorageMb: number;
  allowCustomBranding: boolean;
  allowApiIntegrations: boolean;
  allowAutomatedWorkflows: boolean;
}

export interface NavigationItemConfig {
  id: string;
  label: string;
  iconName: string;
  category: 'core' | 'engine' | 'module';
  moduleId?: ModuleId;
  requiredRoles: string[];
}

export interface IConfigurationService {
  // Master Comprehensive Engine API
  getCompleteConfiguration(schoolId: string): CompleteSchoolConfiguration;
  getCategoryConfig<K extends ConfigurationCategoryKey>(schoolId: string, categoryKey: K): CompleteSchoolConfiguration[K];
  getWorkingDraft(schoolId: string): CompleteSchoolConfiguration;
  hasPendingDraftChanges(schoolId: string): boolean;
  saveDraftCategory<K extends ConfigurationCategoryKey>(
    schoolId: string,
    categoryKey: K,
    update: Partial<CompleteSchoolConfiguration[K]>,
    actor?: string
  ): Promise<CompleteSchoolConfiguration>;
  publishConfiguration(schoolId: string, actor: string, changeSummary?: string): Promise<CompleteSchoolConfiguration>;
  revertDraft(schoolId: string): Promise<CompleteSchoolConfiguration>;
  resetCategoryToDefault<K extends ConfigurationCategoryKey>(
    schoolId: string,
    categoryKey: K,
    actor?: string
  ): Promise<CompleteSchoolConfiguration>;
  getVersionHistory(schoolId: string): ConfigVersionSnapshot[];
  rollbackToVersion(schoolId: string, versionNumber: number, actor: string): Promise<CompleteSchoolConfiguration>;
  subscribe(schoolId: string, listener: (config: CompleteSchoolConfiguration) => void): () => void;

  // Domain Queries & Backward-Compatible API
  getSchool(schoolId: string): SchoolProfile | null;
  getBranding(schoolId: string): SchoolBranding['theme'] | null;
  getFeatures(schoolId: string): SchoolFeatureLimits;
  isModuleEnabled(schoolId: string, moduleId: ModuleId): boolean;
  getEnabledModules(schoolId: string): ModuleId[];
  getAcademicSettings(schoolId: string): SchoolConfiguration['academicRules'] | null;
  getActiveGradingScale(schoolId: string): GradingScaleConfig | null;
  getGradingScales(schoolId: string): GradingScaleConfig[];
  getAssessmentWeights(schoolId: string): AssessmentWeightConfig[];
  getSubjectCoefficient(schoolId: string, subjectId: string, academicYearId: string): number;
  getFeeStructures(schoolId: string): FeeStructureConfig[];
  getNavigation(schoolId: string, userRole: string): NavigationItemConfig[];
  getDashboardWidgets(schoolId: string, userRole: string): string[];
  getTemplates(schoolId: string): DocumentTemplate[];
  getMessageTemplates(schoolId: string): MessageTemplate[];
  getWorkflows(schoolId: string): WorkflowDefinition[];
  updateBranding(schoolId: string, themeUpdate: Partial<SchoolProfile['theme']>): Promise<SchoolProfile>;
  updateModuleState(schoolId: string, moduleId: ModuleId, enabled: boolean): Promise<SchoolConfiguration>;
  updateAcademicRules(schoolId: string, rules: Partial<SchoolConfiguration['academicRules']>): Promise<SchoolConfiguration>;
}

