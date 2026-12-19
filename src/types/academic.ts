export type PeriodStructureType = 'term' | 'semester' | 'trimester' | 'quarter' | 'custom';
export type AcademicPeriodStatus = 'current' | 'upcoming' | 'closed' | 'archived';
export type SubjectCategory = 'core' | 'elective' | 'vocational' | 'remedial' | 'extracurricular' | 'foundation';
export type SubjectModality = 'theory_only' | 'practical_only' | 'theory_and_practical';

export interface EducationLevel {
  id: string;
  schoolId: string;
  name: string; // e.g. 'Primary Education', 'Lower Secondary', 'Upper Secondary', 'High School'
  code: string; // e.g. 'PRI', 'SEC-LOW', 'SEC-UPP', 'HS'
  sequenceOrder: number;
  minAge?: number;
  maxAge?: number;
  description?: string;
  status: 'active' | 'archived';
}

export interface Department {
  id: string;
  schoolId: string;
  name: string; // e.g. 'Department of Mathematics', 'Science & Technology', 'Languages & Literature'
  code: string; // e.g. 'MATH', 'SCI', 'LANG', 'ARTS'
  headOfDepartmentName?: string;
  headOfDepartmentId?: string;
  color?: string;
  description?: string;
  status: 'active' | 'archived';
}

export interface Stream {
  id: string;
  schoolId: string;
  name: string; // e.g. 'Science Stream', 'Arts & Humanities', 'Commercial / Economics', 'General'
  code: string; // e.g. 'SCI', 'ARTS', 'COM', 'GEN'
  educationLevelId?: string;
  description?: string;
  status: 'active' | 'archived';
}

export interface AcademicYear {
  id: string;
  schoolId: string;
  name: string; // e.g. '2025-2026'
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isArchived: boolean;
  status?: 'current' | 'upcoming' | 'archived';
  workingDaysPerWeek?: number;
  notes?: string;
}

export interface AcademicTerm {
  id: string;
  schoolId: string;
  academicYearId: string;
  name: string; // e.g. 'Term 1', 'Fall Semester', 'First Trimester', 'Quarter 1'
  periodType?: PeriodStructureType;
  sequenceOrder: number;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status?: AcademicPeriodStatus;
  weightPercentage?: number; // e.g. 33.3% or 50%
  gradingDeadline?: string;
  isLocked?: boolean;
}

export interface ClassLevel {
  id: string;
  schoolId: string;
  educationLevelId?: string;
  name: string; // e.g. 'Grade 10', 'Form 4', 'Year 11', 'Primary 5', 'Lower Sixth'
  code?: string; // e.g. 'F4', 'G10', 'Y11', 'P5', 'L6'
  numericLevel: number;
  sequenceOrder?: number;
  description?: string;
  status?: 'active' | 'archived';
}

export interface ClassSection {
  id: string;
  schoolId: string;
  classLevelId: string;
  streamId?: string;
  streamName?: string;
  name: string; // e.g. '10-A (Honors)', 'Form 4 Science A', 'Primary 2 Blue'
  roomNumber?: string;
  capacity: number;
  enrolledCount?: number;
  classTeacherId?: string;
  classTeacherName?: string;
  academicYearId?: string;
  academicPeriodId?: string;
  status?: 'active' | 'archived';
}

export interface Subject {
  id: string;
  schoolId: string;
  code: string; // e.g. 'MTH-201', 'PHY-105'
  name: string; // e.g. 'Pure Mathematics', 'Physics & Mechanics'
  department: string;
  departmentId?: string;
  category?: SubjectCategory;
  isCore: boolean; // Compulsory or Optional
  isCompulsory?: boolean; // explicit flag
  defaultCoefficient: number; // configuration-driven coefficient
  theoryCredits?: number;
  practicalCredits?: number;
  modality?: SubjectModality;
  applicableLevelIds?: string[]; // IDs of ClassLevels that take this subject
  passMarkPercentage?: number; // e.g. 50%
  description?: string;
  status?: 'active' | 'archived';
}

export interface SubjectAssessmentScore {
  assessmentWeightId: string;
  assessmentName: string;
  score: number;
  maxScore: number;
  percentage: number;
}

export interface StudentSubjectResult {
  id: string;
  schoolId: string;
  studentId: string;
  subjectId: string;
  academicYearId: string;
  termId: string;
  classSectionId: string;
  appliedCoefficient: number; // Historical coefficient frozen at time of grading
  assessmentScores: SubjectAssessmentScore[];
  totalScorePercentage: number;
  gradeLetter: string;
  gpaPoint: number;
  rankInClass?: number;
  teacherRemarks?: string;
  status: 'draft' | 'submitted' | 'approved' | 'published';
  gradedAt: string;
}

export interface StudentTermSummary {
  studentId: string;
  academicYearId: string;
  termId: string;
  classSectionId: string;
  weightedAverage: number;
  termGpa: number;
  overallRank: number;
  totalStudentsInClass: number;
  attendancePercentage: number;
  conductRating: 'Excellent' | 'Good' | 'Satisfactory' | 'Needs Improvement';
  principalRemarks: string;
  isPromoted?: boolean;
}

