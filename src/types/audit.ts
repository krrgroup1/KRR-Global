export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'PUBLISH'
  | 'APPROVE'
  | 'REJECT'
  | 'TRANSITION'
  | 'CONFIG_CHANGE'
  | 'LOGIN';

export interface AuditLogEntry {
  id: string;
  schoolId: string; // Tenant isolation
  action: AuditAction;
  entityType:
    | 'school_config'
    | 'grading_rule'
    | 'coefficient_version'
    | 'student'
    | 'academic_result'
    | 'invoice'
    | 'payment'
    | 'workflow'
    | 'template'
    | 'integration'
    | 'user'
    | 'academic_structure'
    | 'academic_period'
    | 'academic_year'
    | 'subject'
    | 'class_level'
    | 'class_section'
    | 'department'
    | 'stream'
    | 'education_level';
  entityId: string;
  actor: {
    userId: string;
    email: string;
    displayName: string;
    role: string;
    ipAddress?: string;
  };
  details: string;
  previousState?: any;
  newState?: any;
  timestamp: string;
}
