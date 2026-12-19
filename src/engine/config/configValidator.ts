import {
  CompleteSchoolConfiguration,
  ConfigurationCategoryKey,
} from '../../types/configComprehensive.ts';

export interface ValidationIssue {
  field: string;
  message: string;
  category: ConfigurationCategoryKey;
  severity: 'error' | 'warning';
}

export interface ValidationResult {
  isValid: boolean;
  issues: ValidationIssue[];
}

export class ConfigValidator {
  public static validateComplete(config: CompleteSchoolConfiguration): ValidationResult {
    const issues: ValidationIssue[] = [];

    // 1. Profile
    if (!config.profile.name || config.profile.name.trim().length < 2) {
      issues.push({ field: 'profile.name', message: 'School name must be at least 2 characters long.', category: 'profile', severity: 'error' });
    }
    if (!config.profile.tenantCode || config.profile.tenantCode.trim().length < 2) {
      issues.push({ field: 'profile.tenantCode', message: 'Tenant code is required (e.g., OAK-01).', category: 'profile', severity: 'error' });
    }
    if (!config.profile.email || !config.profile.email.includes('@')) {
      issues.push({ field: 'profile.email', message: 'Valid institutional email address is required.', category: 'profile', severity: 'error' });
    }

    // 2. Branding
    if (!config.branding.primaryColor || !/^#[0-9A-Fa-f]{6}$/.test(config.branding.primaryColor)) {
      issues.push({ field: 'branding.primaryColor', message: 'Primary color must be a valid 6-character HEX color code.', category: 'branding', severity: 'error' });
    }
    if (!config.branding.accentColor || !/^#[0-9A-Fa-f]{6}$/.test(config.branding.accentColor)) {
      issues.push({ field: 'branding.accentColor', message: 'Accent color must be a valid 6-character HEX color code.', category: 'branding', severity: 'error' });
    }

    // 7. Academic Structure
    if (!config.academic_structure.levels || config.academic_structure.levels.length === 0) {
      issues.push({ field: 'academic_structure.levels', message: 'At least one academic class level must be defined.', category: 'academic_structure', severity: 'error' });
    }

    // 9. Grading
    if (!config.grading.activeGradingScaleId) {
      issues.push({ field: 'grading.activeGradingScaleId', message: 'An active grading scale must be selected.', category: 'grading', severity: 'error' });
    }
    const activeScale = config.grading.gradingScales.find((s) => s.id === config.grading.activeGradingScaleId);
    if (!activeScale) {
      issues.push({ field: 'grading.gradingScales', message: 'The active grading scale was not found in the scale registry.', category: 'grading', severity: 'error' });
    } else if (!activeScale.grades || activeScale.grades.length === 0) {
      issues.push({ field: 'grading.gradingScales', message: 'Active grading scale must have at least one grade tier.', category: 'grading', severity: 'error' });
    }

    // 10. Assessment
    if (config.assessment.assessmentWeights && config.assessment.assessmentWeights.length > 0) {
      const totalWeight = config.assessment.assessmentWeights.reduce((sum, item) => sum + (Number(item.weightPercentage) || 0), 0);
      if (Math.abs(totalWeight - 100) > 0.01) {
        issues.push({ field: 'assessment.assessmentWeights', message: `Assessment category weights must sum to exactly 100% (currently ${totalWeight}%).`, category: 'assessment', severity: 'error' });
      }
    }

    // 12. Promotion
    if (config.promotion.minimumOverallAverage < 0 || config.promotion.minimumOverallAverage > 100) {
      issues.push({ field: 'promotion.minimumOverallAverage', message: 'Minimum promotion overall average must be between 0 and 100.', category: 'promotion', severity: 'error' });
    }

    // 13. Fees
    if (!config.fees.currency || config.fees.currency.trim().length !== 3) {
      issues.push({ field: 'fees.currency', message: 'Currency must be a valid 3-letter ISO code (e.g. USD, EUR, GHS).', category: 'fees', severity: 'error' });
    }

    // 20. Email
    if (!config.email.senderEmail || !config.email.senderEmail.includes('@')) {
      issues.push({ field: 'email.senderEmail', message: 'Sender email must be a valid email address.', category: 'email', severity: 'error' });
    }

    // 23. Timetable
    if (config.timetable.periodsPerDay < 1 || config.timetable.periodsPerDay > 15) {
      issues.push({ field: 'timetable.periodsPerDay', message: 'Daily timetable periods must be between 1 and 15.', category: 'timetable', severity: 'error' });
    }

    return {
      isValid: issues.filter((i) => i.severity === 'error').length === 0,
      issues,
    };
  }

  public static validateCategory(
    categoryKey: ConfigurationCategoryKey,
    categoryData: any,
    fullConfig?: CompleteSchoolConfiguration
  ): ValidationResult {
    const issues: ValidationIssue[] = [];

    switch (categoryKey) {
      case 'profile':
        if (!categoryData.name || categoryData.name.trim().length < 2) {
          issues.push({ field: 'name', message: 'School name must be at least 2 characters long.', category: 'profile', severity: 'error' });
        }
        if (!categoryData.tenantCode || categoryData.tenantCode.trim().length < 2) {
          issues.push({ field: 'tenantCode', message: 'Tenant code is required (e.g., OAK-01).', category: 'profile', severity: 'error' });
        }
        if (!categoryData.email || !categoryData.email.includes('@')) {
          issues.push({ field: 'email', message: 'Valid institutional email address is required.', category: 'profile', severity: 'error' });
        }
        break;

      case 'branding':
        if (!categoryData.primaryColor || !/^#[0-9A-Fa-f]{6}$/.test(categoryData.primaryColor)) {
          issues.push({ field: 'primaryColor', message: 'Primary color must be a valid 6-digit hex string (e.g., #1e3a8a).', category: 'branding', severity: 'error' });
        }
        if (!categoryData.accentColor || !/^#[0-9A-Fa-f]{6}$/.test(categoryData.accentColor)) {
          issues.push({ field: 'accentColor', message: 'Accent color must be a valid 6-digit hex string (e.g., #f59e0b).', category: 'branding', severity: 'error' });
        }
        break;

      case 'assessment':
        if (categoryData.assessmentWeights && Array.isArray(categoryData.assessmentWeights)) {
          const sum = categoryData.assessmentWeights.reduce((acc: number, item: any) => acc + (Number(item.weightPercentage) || 0), 0);
          if (Math.abs(sum - 100) > 0.01) {
            issues.push({ field: 'assessmentWeights', message: `Weights must sum to 100% (currently ${sum}%).`, category: 'assessment', severity: 'error' });
          }
        }
        break;

      case 'fees':
        if (!categoryData.currency || categoryData.currency.trim().length !== 3) {
          issues.push({ field: 'currency', message: 'Currency must be a 3-character ISO code (e.g. USD).', category: 'fees', severity: 'error' });
        }
        break;

      case 'email':
        if (!categoryData.senderEmail || !categoryData.senderEmail.includes('@')) {
          issues.push({ field: 'senderEmail', message: 'Sender email must be valid.', category: 'email', severity: 'error' });
        }
        break;

      default:
        break;
    }

    return {
      isValid: issues.filter((i) => i.severity === 'error').length === 0,
      issues,
    };
  }
}
