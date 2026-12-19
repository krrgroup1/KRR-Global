import {
  ModuleId,
  GradingScaleConfig,
  AssessmentWeightConfig,
  SubjectCoefficientVersion,
  CustomFieldDefinition,
  GradeScaleItem,
} from './config.ts';
import { WorkflowDefinition } from './workflows.ts';

// 1. School Profile
export interface SchoolProfileConfig {
  name: string;
  shortName: string;
  tenantCode: string;
  motto: string;
  establishedYear: number;
  accreditationNumber?: string;
  taxId?: string;
  email: string;
  phone: string;
  website?: string;
  timezone: string;
  defaultLanguage: string;
  currency: string;
  socialLinks?: {
    twitter?: string;
    facebook?: string;
    instagram?: string;
    linkedin?: string;
    youtube?: string;
  };
  address: {
    street: string;
    city: string;
    stateProvince: string;
    postalCode: string;
    country: string;
  };
}

// 2. Branding
export interface BrandingConfig {
  logoUrl: string;
  darkLogoUrl?: string;
  faviconUrl?: string;
  schoolSealUrl?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  surfaceColor: string;
  backgroundColor: string;
  textColor: string;
  fontHeadings: string;
  fontBody: string;
  fontScale?: 'compact' | 'normal' | 'large';
  borderRadius: 'none' | 'sm' | 'md' | 'lg' | 'xl' | 'full';
  buttonStyle?: 'flat' | 'solid' | 'gradient' | 'outline' | 'soft';
  cardStyle?: 'flat' | 'elevated' | 'outlined' | 'glass';
  sidebarStyle?: 'dark' | 'light' | 'brand' | 'glass';
  activePreset?: 'Classic' | 'Modern' | 'Professional' | 'Academic' | 'Minimal' | 'Custom';
  customCss?: string;
  loginScreen?: {
    showLogo: boolean;
    showSchoolName: boolean;
    showMotto: boolean;
    showSchoolSeal: boolean;
    backgroundType: 'image' | 'video' | 'gradient' | 'solid';
    backgroundImageUrl: string;
    backgroundVideoUrl?: string;
    backgroundOverlayOpacity: number;
    welcomeMessage: string;
    loginMessage: string;
    footerText: string;
    showContactInfo: boolean;
    supportEmail: string;
    supportPhone: string;
    cardPosition: 'center' | 'left' | 'right';
    cardGlassmorphism: boolean;
  };
}

// 3. Theme
export interface ThemeConfig {
  colorScheme: 'light' | 'dark' | 'system' | 'custom';
  density: 'compact' | 'comfortable' | 'spacious';
  contrast: 'normal' | 'high';
  headerStyle: 'flat' | 'bordered' | 'elevated';
  sidebarStyle: 'dark' | 'light' | 'brand' | 'glass';
  buttonStyle?: 'flat' | 'solid' | 'gradient' | 'outline' | 'soft';
  cardStyle?: 'flat' | 'elevated' | 'outlined' | 'glass';
  activePreset?: 'Classic' | 'Modern' | 'Professional' | 'Academic' | 'Minimal' | 'Custom';
  animationsEnabled: boolean;
}

// 4. Navigation
export interface CustomNavigationItem {
  id: string;
  label: string;
  path: string;
  iconName: string;
  requiredRole: string[];
  isExternal?: boolean;
  order: number;
  enabled: boolean;
}

export interface NavigationConfig {
  enabledGroups: {
    constitution: boolean;
    engines: boolean;
    modules: boolean;
    custom: boolean;
  };
  customLinks: CustomNavigationItem[];
  collapsedByDefault: boolean;
}

// 5. Dashboard
export interface DashboardWidgetConfig {
  id: string;
  label: string;
  enabled: boolean;
  roles: string[];
  gridSpan: 1 | 2 | 3 | 4;
}

export interface DashboardConfig {
  defaultLayout: 'grid' | 'compact' | 'executive';
  widgets: DashboardWidgetConfig[];
  announcementsBanner: {
    enabled: boolean;
    title: string;
    message: string;
    type: 'info' | 'warning' | 'alert' | 'success';
  };
  showQuickActions: boolean;
  showMetricsSummary: boolean;
}

// 6. Modules
export interface ModuleVisibilitySetting {
  roles: string[];
  isPublicPortal: boolean;
  mobileAppVisible: boolean;
  hideFromNavigationWhenDisabled: boolean;
}

export interface ModuleRolePermissions {
  readRoles: string[];
  writeRoles: string[];
  exportRoles: string[];
  adminRoles: string[];
}

export interface ModulesConfig {
  enabledModules: Record<ModuleId, boolean>;
  betaFeatures: Record<string, boolean>;
  customModuleLabels: Record<string, string>;
  moduleVisibility?: Record<string, ModuleVisibilitySetting>;
  modulePermissions?: Record<string, ModuleRolePermissions>;
  moduleSettings?: Record<string, Record<string, any>>;
}

// 7. Academic Structure
export interface AcademicStructureConfig {
  curriculumType: 'standard_k12' | 'cambridge_igcse' | 'ib_diploma' | 'cbse' | 'french_bac' | 'waec' | 'custom';
  levels: {
    id: string;
    name: string;
    numericLevel: number;
    description?: string;
  }[];
  streams: string[];
  creditSystemEnabled: boolean;
  minimumGraduationCredits?: number;
}

// 8. Academic Periods
export interface AcademicPeriodsConfig {
  activeAcademicYearId: string;
  activeTermId: string;
  termStructure: 'semesters' | 'trimesters' | 'quarters' | 'terms';
  workingDaysPerWeek: number;
  weekStartDay: 'monday' | 'sunday' | 'saturday';
  periodLockingDate?: string;
  allowPastGrading: boolean;
}

// 9. Grading
export interface GradingConfig {
  activeGradingScaleId: string;
  gradingScales: GradingScaleConfig[];
  gpaPrecision: number;
  honorRollThreshold: number;
  failingGradeThreshold: number;
  displayPercentageOnReport: boolean;
  displayGpaOnReport: boolean;
}

// 10. Assessment
export interface AssessmentConfig {
  assessmentWeights: AssessmentWeightConfig[];
  coefficientVersions: SubjectCoefficientVersion[];
  allowExtraCredit: boolean;
  maxAssessmentsPerSubject: number;
  defaultPassingPercentage: number;
  requireTeacherRemarks: boolean;
  resitPolicy: 'replace_score' | 'average_both' | 'keep_highest';
}

// 11. Ranking
export interface RankingConfig {
  algorithm: 'weighted_average' | 'simple_average' | 'total_points' | 'gpa';
  tieBreakerRule: 'highest_exam_score' | 'subject_coefficients' | 'co_ranked';
  showClassRankOnReport: boolean;
  showStreamRankOnReport: boolean;
  minimumSubjectsRequired: number;
  excludeFailedFromHonors: boolean;
}

// 12. Promotion
export interface PromotionConfig {
  minimumOverallAverage: number;
  maximumFailedSubjects: number;
  mandatoryPassSubjectIds: string[];
  allowTrialPromotion: boolean;
  trialMinimumAverage: number;
  requirePrincipalSignoff: boolean;
}

// 13. Fees
export interface FeeCategoryItem {
  id: string;
  name: string;
  defaultAmount: number;
  isMandatory: boolean;
  refundable: boolean;
  frequency: 'term' | 'annual' | 'one_time';
}

export interface FeesConfig {
  currency: string;
  currencySymbol: string;
  feeCategories: FeeCategoryItem[];
  installmentPlansAllowed: boolean;
  defaultMaxInstallments: number;
  lateFeePolicy: {
    enabled: boolean;
    type: 'flat' | 'percentage';
    amount: number;
    gracePeriodDays: number;
  };
}

// 14. Payments
export interface PaymentsConfig {
  enabledGateways: string[];
  defaultGateway: string;
  allowPartialPayments: boolean;
  receiptPrefix: string;
  autoGenerateReceiptOnSuccess: boolean;
  refundWindowDays: number;
  taxRatePercentage: number;
}

// 15. Reports
export interface ReportsConfig {
  defaultReportTemplateId: string;
  headerLayout: 'classic' | 'modern' | 'minimal' | 'crest_center';
  showSchoolLogo: boolean;
  showPrincipalSignature: boolean;
  showTeacherSignature: boolean;
  signatureTitle: string;
  showConductRemarks: boolean;
  showAttendanceStats: boolean;
  customDisclaimers: string;
}

// 16. Forms
export interface FormFieldItem {
  id: string;
  label: string;
  type: 'text' | 'number' | 'email' | 'phone' | 'date' | 'select' | 'file' | 'checkbox';
  required: boolean;
  options?: string[];
}

export interface DynamicFormConfig {
  id: string;
  title: string;
  formType: 'admission' | 'registration' | 'consent' | 'medical' | 'survey';
  isPublished: boolean;
  fields: FormFieldItem[];
}

export interface FormsConfig {
  dynamicForms: DynamicFormConfig[];
  publicRegistrationOpen: boolean;
  requireGuardianConsent: boolean;
}

// 17. Custom Fields
export interface CustomFieldsConfig {
  customFields: CustomFieldDefinition[];
}

// 18. Workflows
export interface WorkflowsConfig {
  workflows: WorkflowDefinition[];
  autoApproveOnStaffEntry: boolean;
  requireMultiStepApprovalForGrades: boolean;
  notifyOnTransition: boolean;
}

// 19. Notifications
export interface NotificationTriggerConfig {
  eventName: string;
  label: string;
  email: boolean;
  sms: boolean;
  inApp: boolean;
}

export interface NotificationsConfig {
  inAppNotificationsEnabled: boolean;
  soundEnabled: boolean;
  autoMarkReadOnView: boolean;
  eventTriggers: NotificationTriggerConfig[];
}

// 20. Email
export interface EmailConfig {
  provider: 'smtp' | 'sendgrid' | 'postmark' | 'aws_ses';
  senderName: string;
  senderEmail: string;
  replyToEmail: string;
  emailHeaderLogoUrl?: string;
  footerHtml: string;
  automatedReceiptEmail: boolean;
  automatedReportCardEmail: boolean;
}

// 21. SMS
export interface SmsConfig {
  provider: 'twilio' | 'aws_sns' | 'termii' | 'africas_talking';
  senderId: string;
  maxSmsLength: number;
  sendAbsenceAlerts: boolean;
  sendFeeReminders: boolean;
  emergencyBroadcastEnabled: boolean;
}

// 22. Calendar
export interface CalendarEventConfig {
  id: string;
  title: string;
  date: string;
  endDate?: string;
  category: 'holiday' | 'exam' | 'term_start' | 'sports' | 'meeting';
  color: string;
}

export interface CalendarConfig {
  defaultView: 'month' | 'week' | 'agenda';
  timezone: string;
  showPublicEvents: boolean;
  events: CalendarEventConfig[];
}

// 23. Timetable
export interface TimetableConfig {
  periodsPerDay: number;
  periodDurationMinutes: number;
  morningStartTime: string;
  recessStartTime: string;
  recessDurationMinutes: number;
  lunchStartTime: string;
  lunchDurationMinutes: number;
  allowTeacherClashes: boolean;
  daysOfOperation: string[];
}

// 24. Integrations
export interface WebhookConfig {
  id: string;
  url: string;
  events: string[];
  isActive: boolean;
  description?: string;
}

export interface IntegrationsConfig {
  activeAuth: string;
  activeStorage: string;
  activePayment: string;
  activeEmail: string;
  activeNotification: string;
  webhooks: WebhookConfig[];
  apiRateLimit: number;
}

// 25. PWA
export interface PwaConfig {
  appName: string;
  shortName: string;
  themeColor: string;
  backgroundColor: string;
  display: 'standalone' | 'fullscreen' | 'minimal-ui' | 'browser';
  orientation: 'any' | 'portrait' | 'landscape';
  offlineCacheEnabled: boolean;
  promptInstallBanner: boolean;
  icon192Url: string;
  icon512Url: string;
}

// 26. Advanced Settings
export interface AdvancedSettingsConfig {
  sessionTimeoutMinutes: number;
  auditLogRetentionDays: number;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  allowDataExport: boolean;
  debugTelemetry: boolean;
  ipAllowlist: string[];
}

// Master Configuration Enum & Map
export type ConfigurationCategoryKey =
  | 'profile'
  | 'branding'
  | 'theme'
  | 'navigation'
  | 'dashboard'
  | 'modules'
  | 'academic_structure'
  | 'academic_periods'
  | 'grading'
  | 'assessment'
  | 'ranking'
  | 'promotion'
  | 'fees'
  | 'payments'
  | 'reports'
  | 'forms'
  | 'custom_fields'
  | 'workflows'
  | 'notifications'
  | 'email'
  | 'sms'
  | 'calendar'
  | 'timetable'
  | 'integrations'
  | 'pwa'
  | 'advanced';

export type ConfigurationGroup =
  | 'identity'
  | 'academic'
  | 'operations'
  | 'communication'
  | 'infrastructure';

export interface ConfigCategoryMetadata {
  id: ConfigurationCategoryKey;
  number: number;
  label: string;
  group: ConfigurationGroup;
  description: string;
  iconName: string;
  versionable: boolean;
  hasDraftSupport: boolean;
  keywords: string[];
}

export interface CompleteSchoolConfiguration {
  schoolId: string;
  version: number;
  status: 'published' | 'draft';
  publishedAt: string;
  updatedAt: string;
  publishedBy?: string;
  changeSummary?: string;

  // 26 Categories
  profile: SchoolProfileConfig;
  branding: BrandingConfig;
  theme: ThemeConfig;
  navigation: NavigationConfig;
  dashboard: DashboardConfig;
  modules: ModulesConfig;
  academic_structure: AcademicStructureConfig;
  academic_periods: AcademicPeriodsConfig;
  grading: GradingConfig;
  assessment: AssessmentConfig;
  ranking: RankingConfig;
  promotion: PromotionConfig;
  fees: FeesConfig;
  payments: PaymentsConfig;
  reports: ReportsConfig;
  forms: FormsConfig;
  custom_fields: CustomFieldsConfig;
  workflows: WorkflowsConfig;
  notifications: NotificationsConfig;
  email: EmailConfig;
  sms: SmsConfig;
  calendar: CalendarConfig;
  timetable: TimetableConfig;
  integrations: IntegrationsConfig;
  pwa: PwaConfig;
  advanced: AdvancedSettingsConfig;
}

export interface ConfigVersionSnapshot {
  id: string;
  schoolId: string;
  version: number;
  publishedAt: string;
  publishedBy: string;
  changeSummary: string;
  config: CompleteSchoolConfiguration;
}
