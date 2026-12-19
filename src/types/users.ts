export type UserRole =
  | 'super_admin'
  | 'school_admin'
  | 'principal'
  | 'vice_principal'
  | 'bursar'
  | 'school_secretary'
  | 'discipline_master'
  | 'security_supervisor'
  | 'hod'
  | 'exam_officer'
  | 'academic_coordinator'
  | 'teacher'
  | 'accountant'
  | 'registrar'
  | 'staff'
  | 'student'
  | 'guardian'
  | 'librarian'
  | 'school_nurse'
  | 'guidance_counselor'
  | 'storekeeper'
  | 'lab_technician'
  | 'boarding_master'
  | 'sports_master'
  | 'transport_officer'
  | 'cafeteria_manager'
  | 'ict_admin'
  | 'student_welfare_officer'
  | 'developer';

export interface SubscriptionState {
  hasSubscription: boolean;
  status:
    | 'active'
    | 'trial'
    | 'pending_verification'
    | 'approaching_expiration'
    | 'expired'
    | 'suspended'
    | 'rejected'
    | 'none';
  isBlocked: boolean;
  isExpired: boolean;
  isSuspended: boolean;
  isTrial: boolean;
  daysRemaining: number | null;
  planName: string | null;
  planCode: string | null;
  expiresAt: string | null;
  graceDays: number;
  messageEn: string;
  messageFr: string;
  subscription: any | null;
}

export type PermissionAction =
  | 'manage_branding'
  | 'manage_modules'
  | 'manage_academic_rules'
  | 'manage_workflows'
  | 'manage_templates'
  | 'manage_integrations'
  | 'manage_users'
  | 'manage_students'
  | 'manage_teachers'
  | 'manage_classes'
  | 'enter_grades'
  | 'approve_grades'
  | 'manage_finance'
  | 'view_reports'
  | 'manage_admissions'
  | 'view_audit_logs';

export interface PortalResolution {
  dutyPostCode: string;
  dutyPostName: string;
  assignedPortal: string;
  routeSlug?: string;
  isPortalEnabled?: boolean;
  allowDirectLogin?: boolean;
  isFallback: boolean;
  recommendedTemplate: string;
  notice?: string;
}

export interface UserProfile {
  id: string;
  uid: string;
  schoolId: string; // Tenant isolation key
  email: string;
  username?: string;
  displayName: string;
  avatarUrl?: string;
  role: UserRole;
  dutyPostCode?: string;
  additionalRoles?: string[];
  customPermissions?: PermissionAction[];
  mustChangePassword?: boolean;
  linkedStaffId?: string | null;
  linkedStudentId?: string | null;
  linkedGuardianId?: string | null;
  status?: 'active' | 'suspended' | 'deactivated' | 'pending_verification' | 'pending_approval';
  isActive: boolean;
  lastLoginAt?: string;
  createdAt: string;
}

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, PermissionAction[]> = {
  super_admin: [
    'manage_branding',
    'manage_modules',
    'manage_academic_rules',
    'manage_workflows',
    'manage_templates',
    'manage_integrations',
    'manage_users',
    'manage_students',
    'manage_teachers',
    'manage_classes',
    'enter_grades',
    'approve_grades',
    'manage_finance',
    'view_reports',
    'manage_admissions',
    'view_audit_logs',
  ],
  school_admin: [
    'manage_branding',
    'manage_modules',
    'manage_academic_rules',
    'manage_workflows',
    'manage_templates',
    'manage_integrations',
    'manage_users',
    'manage_students',
    'manage_teachers',
    'manage_classes',
    'approve_grades',
    'manage_finance',
    'view_reports',
    'manage_admissions',
    'view_audit_logs',
  ],
  principal: [
    'manage_academic_rules',
    'manage_students',
    'manage_teachers',
    'manage_classes',
    'approve_grades',
    'view_reports',
    'manage_admissions',
    'view_audit_logs',
  ],
  vice_principal: [
    'manage_students',
    'manage_teachers',
    'manage_classes',
    'view_reports',
  ],
  bursar: [
    'manage_finance',
    'view_reports',
  ],
  school_secretary: [
    'manage_students',
    'manage_admissions',
    'manage_templates',
    'view_reports',
  ],
  discipline_master: [
    'manage_students',
    'view_reports',
  ],
  security_supervisor: [
    'view_reports',
  ],
  hod: [
    'manage_teachers',
    'approve_grades',
    'view_reports',
  ],
  exam_officer: [
    'approve_grades',
    'view_reports',
  ],
  academic_coordinator: [
    'manage_classes',
    'view_reports',
  ],
  teacher: [
    'enter_grades',
    'view_reports',
  ],
  accountant: [
    'manage_finance',
    'view_reports',
  ],
  registrar: [
    'manage_students',
    'manage_classes',
    'manage_admissions',
    'view_reports',
  ],
  staff: [
    'view_reports',
  ],
  student: [
    'view_reports',
  ],
  guardian: [
    'view_reports',
  ],
  librarian: [
    'view_reports',
  ],
  school_nurse: [
    'view_reports',
  ],
  guidance_counselor: [
    'view_reports',
  ],
  storekeeper: [
    'view_reports',
  ],
  lab_technician: [
    'view_reports',
  ],
  boarding_master: [
    'view_reports',
  ],
  sports_master: [
    'view_reports',
  ],
  transport_officer: [
    'view_reports',
  ],
  cafeteria_manager: [
    'view_reports',
  ],
  ict_admin: [
    'manage_integrations',
    'view_reports',
  ],
  student_welfare_officer: [
    'view_reports',
  ],
  developer: [
    'manage_integrations',
  ],
};
