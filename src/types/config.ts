export type CoreModuleId =
  | 'authentication'
  | 'school_management'
  | 'users'
  | 'students'
  | 'guardians'
  | 'teachers'
  | 'classes'
  | 'subjects'
  | 'academic_years'
  | 'terms'
  | 'permissions'
  | 'settings'
  | 'audit';

export type OptionalModuleId =
  | 'admissions'
  | 'attendance'
  | 'examinations'
  | 'results'
  | 'finance'
  | 'library'
  | 'transport'
  | 'hostel'
  | 'inventory'
  | 'discipline'
  | 'assignments'
  | 'communication'
  | 'payroll';

export type ModuleId = CoreModuleId | OptionalModuleId;

export interface ModuleConfig {
  id: ModuleId;
  name: string;
  category: 'core' | 'optional';
  enabled: boolean;
  requiredRoles: string[];
  settings?: Record<string, any>;
}

export interface GradeScaleItem {
  letter: string;
  minPercentage: number;
  maxPercentage: number;
  gpaPoint: number;
  remarks: string;
  color?: string;
}

export interface GradingScaleConfig {
  id: string;
  name: string; // e.g. 'US Standard 4.0', 'British A*-G', 'French 20-point system', 'WAEC Standard'
  type: 'gpa_4' | 'percentage_100' | 'points_20' | 'letter_only';
  passPercentage: number;
  grades: GradeScaleItem[];
}

export interface AssessmentWeightConfig {
  id: string;
  name: string;
  weightPercentage: number; // e.g., Homework: 20%, Midterm: 30%, Final: 50%
}

export interface SubjectCoefficientVersion {
  academicYearId: string;
  academicYearLabel: string; // e.g. '2025-2026'
  subjectId: string;
  coefficient: number; // e.g. Math in 2025-2026 = 5, Math in 2026-2027 = 4
  updatedAt: string;
}

export interface AcademicRulesConfig {
  schoolId: string;
  activeGradingScaleId: string;
  gradingScales: GradingScaleConfig[];
  assessmentWeights: AssessmentWeightConfig[];
  coefficientVersions: SubjectCoefficientVersion[];
  rankingAlgorithm: 'weighted_average' | 'simple_average' | 'total_points';
  promotionRule: {
    minimumOverallAverage: number;
    maximumFailedSubjects: number;
    mandatoryPassSubjectIds: string[];
  };
}

export interface CustomFieldDefinition {
  id: string;
  targetEntity: 'student' | 'teacher' | 'guardian' | 'class' | 'admission';
  name: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'boolean' | 'file';
  required: boolean;
  options?: string[]; // for select type
  defaultValue?: any;
}

export interface SchoolConfiguration {
  schoolId: string;
  version: number;
  modules: Record<ModuleId, boolean>;
  academicRules: AcademicRulesConfig;
  customFields: CustomFieldDefinition[];
  updatedAt: string;
}

export * from './configComprehensive.ts';
