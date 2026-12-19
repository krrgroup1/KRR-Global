import {
  EducationLevel,
  Department,
  Stream,
  ClassLevel,
  ClassSection,
  Subject,
  AcademicYear,
  AcademicTerm,
  UserProfile,
} from '../../types/index.ts';
import { CoreDataEngine } from '../core/CoreDataEngine.ts';
import { AuditLogger } from '../../services/integrations/auditService.ts';
import { CURRICULUM_PRESETS, CurriculumPreset } from './academicPresets.ts';

export interface AcademicStructureHealthReport {
  isHealthy: boolean;
  activeAcademicYear?: AcademicYear;
  activeAcademicPeriod?: AcademicTerm;
  totalEducationLevels: number;
  totalDepartments: number;
  totalStreams: number;
  totalClasses: number;
  totalClassSections: number;
  totalSubjects: number;
  totalCoefficientSum: number;
  averageCoefficient: number;
  warnings: string[];
  issues: string[];
}

export class AcademicStructureEngine {
  private static instance: AcademicStructureEngine;

  private constructor() {}

  public static getInstance(): AcademicStructureEngine {
    if (!AcademicStructureEngine.instance) {
      AcademicStructureEngine.instance = new AcademicStructureEngine();
    }
    return AcademicStructureEngine.instance;
  }

  // --- 1. Education Levels ---
  public getEducationLevels(schoolId: string): EducationLevel[] {
    return CoreDataEngine.getInstance().getEducationLevels(schoolId);
  }

  public createEducationLevel(schoolId: string, level: Omit<EducationLevel, 'id' | 'schoolId'>, actor?: UserProfile): EducationLevel {
    return CoreDataEngine.getInstance().createEducationLevel(schoolId, level, actor);
  }

  public updateEducationLevel(schoolId: string, levelId: string, updates: Partial<EducationLevel>, actor?: UserProfile): EducationLevel {
    return CoreDataEngine.getInstance().updateEducationLevel(schoolId, levelId, updates, actor);
  }

  public deleteEducationLevel(schoolId: string, levelId: string, actor?: UserProfile): boolean {
    return CoreDataEngine.getInstance().deleteEducationLevel(schoolId, levelId, actor);
  }

  public reorderEducationLevels(schoolId: string, orderedIds: string[], actor?: UserProfile): EducationLevel[] {
    return CoreDataEngine.getInstance().reorderEducationLevels(schoolId, orderedIds, actor);
  }

  // --- 2. Departments ---
  public getDepartments(schoolId: string): Department[] {
    return CoreDataEngine.getInstance().getDepartments(schoolId);
  }

  public createDepartment(schoolId: string, department: Omit<Department, 'id' | 'schoolId'>, actor?: UserProfile): Department {
    return CoreDataEngine.getInstance().createDepartment(schoolId, department, actor);
  }

  public updateDepartment(schoolId: string, deptId: string, updates: Partial<Department>, actor?: UserProfile): Department {
    return CoreDataEngine.getInstance().updateDepartment(schoolId, deptId, updates, actor);
  }

  public deleteDepartment(schoolId: string, deptId: string, actor?: UserProfile): boolean {
    return CoreDataEngine.getInstance().deleteDepartment(schoolId, deptId, actor);
  }

  // --- 3. Streams ---
  public getStreams(schoolId: string): Stream[] {
    return CoreDataEngine.getInstance().getStreams(schoolId);
  }

  public createStream(schoolId: string, stream: Omit<Stream, 'id' | 'schoolId'>, actor?: UserProfile): Stream {
    return CoreDataEngine.getInstance().createStream(schoolId, stream, actor);
  }

  public updateStream(schoolId: string, streamId: string, updates: Partial<Stream>, actor?: UserProfile): Stream {
    return CoreDataEngine.getInstance().updateStream(schoolId, streamId, updates, actor);
  }

  public deleteStream(schoolId: string, streamId: string, actor?: UserProfile): boolean {
    return CoreDataEngine.getInstance().deleteStream(schoolId, streamId, actor);
  }

  // --- 4. Class Levels ---
  public getClassLevels(schoolId: string): ClassLevel[] {
    return CoreDataEngine.getInstance().getClassLevels(schoolId);
  }

  public createClassLevel(schoolId: string, classLevel: Omit<ClassLevel, 'id' | 'schoolId'>, actor?: UserProfile): ClassLevel {
    return CoreDataEngine.getInstance().createClassLevel(schoolId, classLevel, actor);
  }

  public updateClassLevel(schoolId: string, classLevelId: string, updates: Partial<ClassLevel>, actor?: UserProfile): ClassLevel {
    return CoreDataEngine.getInstance().updateClassLevel(schoolId, classLevelId, updates, actor);
  }

  public deleteClassLevel(schoolId: string, classLevelId: string, actor?: UserProfile): boolean {
    return CoreDataEngine.getInstance().deleteClassLevel(schoolId, classLevelId, actor);
  }

  public reorderClassLevels(schoolId: string, orderedIds: string[], actor?: UserProfile): ClassLevel[] {
    return CoreDataEngine.getInstance().reorderClassLevels(schoolId, orderedIds, actor);
  }

  // --- 5. Class Sections ---
  public getClassSections(schoolId: string): ClassSection[] {
    return CoreDataEngine.getInstance().getClassSections(schoolId);
  }

  public createClassSection(schoolId: string, section: Omit<ClassSection, 'id' | 'schoolId'>, actor?: UserProfile): ClassSection {
    return CoreDataEngine.getInstance().createClassSection(schoolId, section, actor);
  }

  public updateClassSection(schoolId: string, sectionId: string, updates: Partial<ClassSection>, actor?: UserProfile): ClassSection {
    return CoreDataEngine.getInstance().updateClassSection(schoolId, sectionId, updates, actor);
  }

  public deleteClassSection(schoolId: string, sectionId: string, actor?: UserProfile): boolean {
    return CoreDataEngine.getInstance().deleteClassSection(schoolId, sectionId, actor);
  }

  // --- 6. Subjects ---
  public getSubjects(schoolId: string): Subject[] {
    return CoreDataEngine.getInstance().getSubjects(schoolId);
  }

  public createSubject(schoolId: string, subject: Omit<Subject, 'id' | 'schoolId'>, actor?: UserProfile): Subject {
    return CoreDataEngine.getInstance().createSubject(schoolId, subject, actor);
  }

  public updateSubject(schoolId: string, subjectId: string, updates: Partial<Subject>, actor?: UserProfile): Subject {
    return CoreDataEngine.getInstance().updateSubject(schoolId, subjectId, updates, actor);
  }

  public deleteSubject(schoolId: string, subjectId: string, actor?: UserProfile): boolean {
    return CoreDataEngine.getInstance().deleteSubject(schoolId, subjectId, actor);
  }

  // --- 7. Academic Years ---
  public getAcademicYears(schoolId: string): AcademicYear[] {
    return CoreDataEngine.getInstance().getAcademicYears(schoolId);
  }

  public createAcademicYear(schoolId: string, year: Omit<AcademicYear, 'id' | 'schoolId'>, actor?: UserProfile): AcademicYear {
    return CoreDataEngine.getInstance().createAcademicYear(schoolId, year, actor);
  }

  public updateAcademicYear(schoolId: string, yearId: string, updates: Partial<AcademicYear>, actor?: UserProfile): AcademicYear {
    return CoreDataEngine.getInstance().updateAcademicYear(schoolId, yearId, updates, actor);
  }

  public setActiveAcademicYear(schoolId: string, yearId: string, actor?: UserProfile): AcademicYear {
    return CoreDataEngine.getInstance().setActiveAcademicYear(schoolId, yearId, actor);
  }

  public deleteAcademicYear(schoolId: string, yearId: string, actor?: UserProfile): boolean {
    return CoreDataEngine.getInstance().deleteAcademicYear(schoolId, yearId, actor);
  }

  // --- 8. Academic Periods / Terms ---
  public getAcademicTerms(schoolId: string, academicYearId?: string): AcademicTerm[] {
    const terms = CoreDataEngine.getInstance().getAcademicTerms(schoolId);
    if (academicYearId) {
      return terms.filter((t) => t.academicYearId === academicYearId);
    }
    return terms;
  }

  public createAcademicTerm(schoolId: string, term: Omit<AcademicTerm, 'id' | 'schoolId'>, actor?: UserProfile): AcademicTerm {
    return CoreDataEngine.getInstance().createAcademicTerm(schoolId, term, actor);
  }

  public updateAcademicTerm(schoolId: string, termId: string, updates: Partial<AcademicTerm>, actor?: UserProfile): AcademicTerm {
    return CoreDataEngine.getInstance().updateAcademicTerm(schoolId, termId, updates, actor);
  }

  public setActiveAcademicTerm(schoolId: string, termId: string, actor?: UserProfile): AcademicTerm {
    return CoreDataEngine.getInstance().setActiveAcademicTerm(schoolId, termId, actor);
  }

  public deleteAcademicTerm(schoolId: string, termId: string, actor?: UserProfile): boolean {
    return CoreDataEngine.getInstance().deleteAcademicTerm(schoolId, termId, actor);
  }

  public reorderAcademicTerms(schoolId: string, orderedIds: string[], actor?: UserProfile): AcademicTerm[] {
    return CoreDataEngine.getInstance().reorderAcademicTerms(schoolId, orderedIds, actor);
  }

  // --- 9. Presets & Factory Generator ---
  public getCurriculumPresets(): CurriculumPreset[] {
    return CURRICULUM_PRESETS;
  }

  public applyCurriculumPreset(
    schoolId: string,
    presetId: string,
    options: {
      preserveExistingStudents?: boolean;
      academicYearName?: string;
    } = {},
    actor?: UserProfile
  ): { success: boolean; message: string; appliedPreset: CurriculumPreset } {
    const preset = CURRICULUM_PRESETS.find((p) => p.id === presetId);
    if (!preset) {
      throw new Error(`Curriculum preset with ID ${presetId} not found`);
    }

    const applied = CoreDataEngine.getInstance().applyAcademicPreset(schoolId, preset, options, actor);
    return {
      success: true,
      message: `Successfully applied '${preset.name}' curriculum structure to school.`,
      appliedPreset: preset,
    };
  }

  // --- 10. Diagnostics & Health Assessment ---
  public validateAcademicStructure(schoolId: string): AcademicStructureHealthReport {
    const years = this.getAcademicYears(schoolId);
    const terms = this.getAcademicTerms(schoolId);
    const levels = this.getEducationLevels(schoolId);
    const departments = this.getDepartments(schoolId);
    const streams = this.getStreams(schoolId);
    const classes = this.getClassLevels(schoolId);
    const sections = this.getClassSections(schoolId);
    const subjects = this.getSubjects(schoolId);

    const activeYear = years.find((y) => y.isCurrent);
    const activePeriod = terms.find((t) => t.isCurrent);

    const warnings: string[] = [];
    const issues: string[] = [];

    if (!activeYear) {
      issues.push('No Active Academic Year is marked as current. Grade processing and student enrollment require an active year.');
    }

    if (!activePeriod) {
      warnings.push('No Active Academic Period/Term is set. Academic reports will not have a current evaluation period.');
    }

    if (classes.length === 0) {
      issues.push('No Class Levels (Grades/Forms) are configured in the school hierarchy.');
    }

    if (subjects.length === 0) {
      issues.push('No Subjects are configured in the academic catalog.');
    }

    // Check subjects with 0 or negative coefficients
    const invalidCoeffs = subjects.filter((s) => s.defaultCoefficient <= 0);
    if (invalidCoeffs.length > 0) {
      warnings.push(`${invalidCoeffs.length} subject(s) have a coefficient of 0 or less (e.g. ${invalidCoeffs.map((s) => s.code).join(', ')}).`);
    }

    // Check class sections with unassigned rooms or zero capacity
    const zeroCapacitySections = sections.filter((sec) => sec.capacity <= 0);
    if (zeroCapacitySections.length > 0) {
      warnings.push(`${zeroCapacitySections.length} class section(s) have a capacity of 0.`);
    }

    // Calculate coefficients
    const totalCoefficientSum = subjects.reduce((sum, s) => sum + (s.defaultCoefficient || 1), 0);
    const averageCoefficient = subjects.length > 0 ? parseFloat((totalCoefficientSum / subjects.length).toFixed(2)) : 0;

    const isHealthy = issues.length === 0;

    return {
      isHealthy,
      activeAcademicYear: activeYear,
      activeAcademicPeriod: activePeriod,
      totalEducationLevels: levels.length,
      totalDepartments: departments.length,
      totalStreams: streams.length,
      totalClasses: classes.length,
      totalClassSections: sections.length,
      totalSubjects: subjects.length,
      totalCoefficientSum,
      averageCoefficient,
      warnings,
      issues,
    };
  }
}
