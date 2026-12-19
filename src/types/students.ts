export interface Guardian {
  id: string;
  schoolId: string;
  relationship: 'father' | 'mother' | 'legal_guardian' | 'other';
  fullName: string;
  email: string;
  phone: string;
  occupation?: string;
  address?: string;
  isPrimaryContact: boolean;
}

export interface StudentProfile {
  id: string;
  schoolId: string; // Tenant isolation key
  admissionNumber: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  gender: 'male' | 'female' | 'other';
  dateOfBirth: string;
  nationalId?: string;
  enrollmentDate: string;
  currentClassLevelId: string;
  currentSectionId: string;
  currentAcademicYearId: string;
  photoUrl?: string;
  status: 'active' | 'graduated' | 'transferred' | 'suspended' | 'withdrawn';
  guardians: Guardian[];
  customFieldValues?: Record<string, any>;
  medicalNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudentEnrollmentHistory {
  id: string;
  studentId: string;
  schoolId: string;
  academicYearId: string;
  classSectionId: string;
  status: 'enrolled' | 'completed' | 'promoted' | 'repeated' | 'withdrawn';
  startDate: string;
  endDate?: string;
}
