import { ModuleId, CoreModuleId, OptionalModuleId } from '../../types/config.ts';

export interface ModuleSettingDefinition {
  key: string;
  label: string;
  type: 'boolean' | 'string' | 'number' | 'select';
  options?: string[];
  defaultValue: any;
  description: string;
}

export interface ModuleMetadata {
  id: ModuleId;
  name: string;
  shortName: string;
  description: string;
  category: 'core' | 'academic' | 'finance' | 'operations' | 'community' | 'facilities';
  isCore: boolean;
  iconName: string;
  dependsOn: ModuleId[]; // Prerequisites needed before this module can be active
  defaultRoles: string[];
  defaultPermissions: {
    read: string[];
    write: string[];
    export: string[];
    admin: string[];
  };
  associatedWidgets: { id: string; name: string; description: string }[];
  associatedReports: { id: string; name: string; format: string }[];
  associatedRoutes: { id: string; name: string; path: string }[];
  settings: ModuleSettingDefinition[];
}

export const MODULE_REGISTRY: Record<ModuleId, ModuleMetadata> = {
  // ==========================================
  // CORE FOUNDATIONAL MODULES (Non-Disableable)
  // ==========================================
  authentication: {
    id: 'authentication',
    name: 'Authentication & Security',
    shortName: 'Auth',
    description: 'Multi-tenant authentication, session management, password policies, and OAuth gateways.',
    category: 'core',
    isCore: true,
    iconName: 'Lock',
    dependsOn: [],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher', 'accountant', 'registrar', 'student', 'guardian'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin'],
      write: ['super_admin'],
      export: ['super_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'active_sessions', name: 'Active User Sessions', description: 'Real-time authenticated user counts' },
      { id: 'security_status', name: 'Security & MTD Health', description: 'Audit and authentication rate health' },
    ],
    associatedReports: [
      { id: 'auth_audit_log', name: 'Authentication Access Trail', format: 'PDF / CSV' },
    ],
    associatedRoutes: [
      { id: 'route_auth', name: 'Auth Portal', path: '/auth' },
    ],
    settings: [
      { key: 'sessionTimeoutMinutes', label: 'Session Timeout (Minutes)', type: 'number', defaultValue: 60, description: 'Inactivity window before automatic re-authentication' },
      { key: 'require2FA', label: 'Enforce 2FA for Staff', type: 'boolean', defaultValue: false, description: 'Mandate two-factor authentication for administrative accounts' },
    ],
  },

  school_management: {
    id: 'school_management',
    name: 'School Profile & Multi-Campus',
    shortName: 'School',
    description: 'Campus address registry, accreditation identifiers, institutional contact records, and heraldry.',
    category: 'core',
    isCore: true,
    iconName: 'Building',
    dependsOn: ['authentication'],
    defaultRoles: ['super_admin', 'school_admin', 'principal'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal'],
      write: ['super_admin', 'school_admin'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'campus_overview', name: 'School Campus Overview', description: 'Accreditation status, campus branches, and profile metrics' },
    ],
    associatedReports: [
      { id: 'school_profile_summary', name: 'School Accreditation & Profile Sheet', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'route_school', name: 'School Profile', path: '/settings/school' },
    ],
    settings: [
      { key: 'multiCampusEnabled', label: 'Multi-Campus Mode', type: 'boolean', defaultValue: false, description: 'Enable multi-branch campus isolation' },
    ],
  },

  users: {
    id: 'users',
    name: 'User Management & Directory',
    shortName: 'Users',
    description: 'Faculty, staff, administrative profiles, credential issuance, and user lifecycle states.',
    category: 'core',
    isCore: true,
    iconName: 'Users',
    dependsOn: ['authentication', 'school_management'],
    defaultRoles: ['super_admin', 'school_admin', 'principal'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'registrar'],
      write: ['super_admin', 'school_admin'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'user_distribution', name: 'Staff & User Distribution', description: 'Active faculty vs administration headcounts' },
    ],
    associatedReports: [
      { id: 'staff_directory_report', name: 'Staff Directory & Role Manifest', format: 'CSV' },
    ],
    associatedRoutes: [
      { id: 'route_users', name: 'User Directory', path: '/users' },
    ],
    settings: [
      { key: 'autoGenerateStaffId', label: 'Auto-Generate Staff ID', type: 'boolean', defaultValue: true, description: 'Automatically assign formatted staff matriculation numbers' },
    ],
  },

  students: {
    id: 'students',
    name: 'Student Master Records',
    shortName: 'Students',
    description: 'Comprehensive student demographics, matriculation numbering, cohort assignments, and history.',
    category: 'core',
    isCore: true,
    iconName: 'GraduationCap',
    dependsOn: ['authentication', 'school_management'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher', 'registrar', 'accountant'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'registrar', 'accountant'],
      write: ['super_admin', 'school_admin', 'registrar'],
      export: ['super_admin', 'school_admin', 'registrar'],
      admin: ['super_admin', 'school_admin'],
    },
    associatedWidgets: [
      { id: 'metrics_summary', name: 'Enrollment & Academic Metrics', description: 'Active student body headcounts and grade distributions' },
    ],
    associatedReports: [
      { id: 'student_roster_report', name: 'Official Student Roster', format: 'PDF / CSV' },
      { id: 'cohort_demographics', name: 'Cohort Demographic Analysis', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'mod_students', name: 'Student Records', path: '/students' },
    ],
    settings: [
      { key: 'matriculationPrefix', label: 'Matriculation ID Prefix', type: 'string', defaultValue: 'STU', description: 'Prefix for generated student ID numbers' },
      { key: 'allowSelfRegistration', label: 'Allow Online Student Self-Registration', type: 'boolean', defaultValue: false, description: 'Enable direct student signup without approval' },
    ],
  },

  guardians: {
    id: 'guardians',
    name: 'Parent & Guardian Relations',
    shortName: 'Guardians',
    description: 'Primary, secondary, and emergency contacts linked to student matriculation profiles.',
    category: 'core',
    isCore: true,
    iconName: 'HeartHandshake',
    dependsOn: ['authentication', 'students'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher', 'registrar'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'registrar', 'guardian'],
      write: ['super_admin', 'school_admin', 'registrar'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'guardian_linkage', name: 'Guardian Coverage Ratio', description: 'Percentage of students with verified primary guardians' },
    ],
    associatedReports: [
      { id: 'emergency_contacts_book', name: 'Campus Emergency Contact Book', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'route_guardians', name: 'Guardian Registry', path: '/guardians' },
    ],
    settings: [
      { key: 'requireNationalId', label: 'Require Guardian National ID / SSN', type: 'boolean', defaultValue: false, description: 'Mandate government ID on guardian registration' },
    ],
  },

  teachers: {
    id: 'teachers',
    name: 'Faculty & Department Allocation',
    shortName: 'Teachers',
    description: 'Teaching staff assignments, subject qualifications, form master allocations, and workloads.',
    category: 'core',
    isCore: true,
    iconName: 'UserCheck',
    dependsOn: ['authentication', 'users'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'registrar'],
      write: ['super_admin', 'school_admin', 'principal'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'faculty_workload', name: 'Faculty Subject Allocation', description: 'Weekly teaching hours and class counts per teacher' },
    ],
    associatedReports: [
      { id: 'faculty_workload_sheet', name: 'Faculty Workload & Timetable Schedule', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'route_teachers', name: 'Faculty Directory', path: '/faculty' },
    ],
    settings: [
      { key: 'maxPeriodsPerDay', label: 'Max Teaching Periods Per Day', type: 'number', defaultValue: 6, description: 'Upper threshold for auto-scheduling teacher periods' },
    ],
  },

  classes: {
    id: 'classes',
    name: 'Classes, Sections & Streams',
    shortName: 'Classes',
    description: 'Grade levels, section rosters, homerooms, capacity ceilings, and room allocations.',
    category: 'core',
    isCore: true,
    iconName: 'School',
    dependsOn: ['authentication', 'school_management'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher', 'registrar'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'registrar', 'student', 'guardian'],
      write: ['super_admin', 'school_admin', 'principal'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'class_capacity', name: 'Class Capacity & Enrollment', description: 'Occupancy vs maximum room limits' },
    ],
    associatedReports: [
      { id: 'class_master_roster', name: 'Class Section Master Roster', format: 'PDF / CSV' },
    ],
    associatedRoutes: [
      { id: 'route_classes', name: 'Classes & Sections', path: '/classes' },
    ],
    settings: [
      { key: 'defaultClassCapacity', label: 'Default Section Capacity', type: 'number', defaultValue: 35, description: 'Default maximum students allowed per class section' },
    ],
  },

  subjects: {
    id: 'subjects',
    name: 'Curriculum & Subject Catalog',
    shortName: 'Subjects',
    description: 'Subject syllabus, core vs elective classification, credit hours, and department links.',
    category: 'core',
    isCore: true,
    iconName: 'BookOpen',
    dependsOn: ['authentication', 'school_management'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'student', 'guardian'],
      write: ['super_admin', 'school_admin', 'principal'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'curriculum_distribution', name: 'Curriculum Subject Breakdown', description: 'Core vs elective subject distribution' },
    ],
    associatedReports: [
      { id: 'curriculum_guide', name: 'Official Subject Catalog & Curriculum Guide', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'route_subjects', name: 'Subject Catalog', path: '/subjects' },
    ],
    settings: [
      { key: 'defaultPassingMark', label: 'Default Subject Passing Mark (%)', type: 'number', defaultValue: 50, description: 'Default threshold for subject credit' },
    ],
  },

  academic_years: {
    id: 'academic_years',
    name: 'Academic Years & Sessions',
    shortName: 'Years',
    description: 'Master academic sessions (e.g., 2025-2026), session rollover, and historical archive states.',
    category: 'core',
    isCore: true,
    iconName: 'Calendar',
    dependsOn: ['authentication', 'school_management'],
    defaultRoles: ['super_admin', 'school_admin', 'principal'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'registrar', 'accountant'],
      write: ['super_admin', 'school_admin'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'active_session_status', name: 'Active Academic Session', description: 'Current session calendar timeline and progress' },
    ],
    associatedReports: [
      { id: 'annual_academic_calendar', name: 'Academic Session Calendar & Key Dates', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'route_academic_years', name: 'Academic Sessions', path: '/academic-years' },
    ],
    settings: [
      { key: 'allowPastSessionEditing', label: 'Allow Edits to Archived Sessions', type: 'boolean', defaultValue: false, description: 'Require super admin signoff to modify archived academic years' },
    ],
  },

  terms: {
    id: 'terms',
    name: 'Academic Periods & Semesters',
    shortName: 'Periods',
    description: 'Term/semester subdivisions, grade entry freeze dates, and working day calendars.',
    category: 'core',
    isCore: true,
    iconName: 'CalendarRange',
    dependsOn: ['authentication', 'academic_years'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'registrar', 'accountant', 'student', 'guardian'],
      write: ['super_admin', 'school_admin', 'principal'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'term_progress', name: 'Active Term Timeline', description: 'Days remaining in current semester/term' },
    ],
    associatedReports: [
      { id: 'term_schedule_overview', name: 'Term Assessment & Exam Schedule', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'route_terms', name: 'Academic Periods', path: '/periods' },
    ],
    settings: [
      { key: 'termStructure', label: 'Period Structure', type: 'select', options: ['trimesters', 'semesters', 'quarters', 'terms'], defaultValue: 'terms', description: 'Institutional period subdivision scheme' },
    ],
  },

  permissions: {
    id: 'permissions',
    name: 'Role-Based Access Control (RBAC)',
    shortName: 'Permissions',
    description: 'Fine-grained capability matrices for 8 standard roles with enterprise role delegation.',
    category: 'core',
    isCore: true,
    iconName: 'ShieldCheck',
    dependsOn: ['authentication'],
    defaultRoles: ['super_admin'],
    defaultPermissions: {
      read: ['super_admin'],
      write: ['super_admin'],
      export: ['super_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'rbac_matrix_status', name: 'RBAC Policy Status', description: 'Active role permission mappings' },
    ],
    associatedReports: [
      { id: 'security_role_audit', name: 'Role & Capability Assignment Matrix', format: 'CSV' },
    ],
    associatedRoutes: [
      { id: 'route_permissions', name: 'Permission Matrix', path: '/settings/permissions' },
    ],
    settings: [
      { key: 'strictImpersonationAudit', label: 'Audit Role Impersonation', type: 'boolean', defaultValue: true, description: 'Log full session trace when testing as other roles' },
    ],
  },

  settings: {
    id: 'settings',
    name: 'Tenant Operational Settings',
    shortName: 'Settings',
    description: 'Timezones, date formatting, custom field schemas, currency tokens, and system defaults.',
    category: 'core',
    isCore: true,
    iconName: 'SlidersHorizontal',
    dependsOn: ['authentication'],
    defaultRoles: ['super_admin', 'school_admin'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin'],
      write: ['super_admin', 'school_admin'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'config_health_score', name: 'Configuration Health Score', description: 'Readiness and completeness of 26 configuration categories' },
    ],
    associatedReports: [
      { id: 'system_configuration_manifest', name: 'Complete Tenant Configuration JSON/PDF', format: 'PDF / JSON' },
    ],
    associatedRoutes: [
      { id: 'settings_config_center', name: 'Configuration Center', path: '/settings' },
    ],
    settings: [
      { key: 'autoBackupFrequency', label: 'Auto Configuration Snapshot', type: 'select', options: ['daily', 'weekly', 'on_change'], defaultValue: 'on_change', description: 'Version snapshot trigger frequency' },
    ],
  },

  audit: {
    id: 'audit',
    name: 'Immutable Audit Trail',
    shortName: 'Audit',
    description: 'Tamper-evident logs of all grade modifications, financial receipts, configuration changes, and logins.',
    category: 'core',
    isCore: true,
    iconName: 'History',
    dependsOn: ['authentication'],
    defaultRoles: ['super_admin', 'school_admin'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin'],
      write: ['super_admin'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'recent_audits', name: 'Security & Audit Log Stream', description: 'Real-time chronological events stream' },
    ],
    associatedReports: [
      { id: 'compliance_audit_export', name: 'Official Compliance Audit Log', format: 'CSV / PDF' },
    ],
    associatedRoutes: [
      { id: 'engine_audit', name: 'Audit Studio', path: '/audit' },
    ],
    settings: [
      { key: 'retentionDays', label: 'Audit Retention (Days)', type: 'number', defaultValue: 365, description: 'Minimum retention lifespan for immutable log entries' },
    ],
  },

  // ==========================================
  // OPTIONAL COMMERCIAL MODULES (Configurable)
  // ==========================================
  admissions: {
    id: 'admissions',
    name: 'Online Admissions & Applicant Pipeline',
    shortName: 'Admissions',
    description: 'Online application forms, document verification, entrance exam scheduling, and enrollment approvals.',
    category: 'academic',
    isCore: false,
    iconName: 'UserPlus',
    dependsOn: ['classes', 'academic_years'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'registrar'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'registrar'],
      write: ['super_admin', 'school_admin', 'registrar'],
      export: ['super_admin', 'school_admin', 'registrar'],
      admin: ['super_admin', 'school_admin'],
    },
    associatedWidgets: [
      { id: 'admissions_funnel', name: 'Admissions Funnel & Applicant Count', description: 'Inquiry to approved matriculation conversion' },
    ],
    associatedReports: [
      { id: 'applicant_status_manifest', name: 'Applicant Roster & Review Decisions', format: 'PDF / CSV' },
    ],
    associatedRoutes: [
      { id: 'mod_admissions', name: 'Admissions Portal', path: '/admissions' },
    ],
    settings: [
      { key: 'applicationFeeRequired', label: 'Require Application Fee', type: 'boolean', defaultValue: false, description: 'Mandate online fee payment before submitting application' },
      { key: 'autoInterviewSchedule', label: 'Auto-Schedule Applicant Interviews', type: 'boolean', defaultValue: false, description: 'Send automated scheduling link upon initial screening pass' },
    ],
  },

  attendance: {
    id: 'attendance',
    name: 'Digital Attendance & Absence Tracking',
    shortName: 'Attendance',
    description: 'Daily and period-by-period roll call, automated absent alerts, excuse management, and biometric/RFID feeds.',
    category: 'academic',
    isCore: false,
    iconName: 'ClipboardCheck',
    dependsOn: ['students', 'classes', 'terms'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher', 'guardian'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'guardian', 'student'],
      write: ['super_admin', 'school_admin', 'teacher'],
      export: ['super_admin', 'school_admin', 'principal'],
      admin: ['super_admin', 'school_admin'],
    },
    associatedWidgets: [
      { id: 'daily_attendance_rate', name: 'Daily School Attendance Rate', description: 'Today vs 30-day average attendance percentage' },
    ],
    associatedReports: [
      { id: 'monthly_attendance_summary', name: 'Monthly Class Attendance Register', format: 'PDF / CSV' },
      { id: 'chronic_absenteeism_report', name: 'Chronic Absenteeism Intervention Sheet', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'mod_attendance', name: 'Attendance Register', path: '/attendance' },
    ],
    settings: [
      { key: 'periodLevelTracking', label: 'Period-by-Period Tracking', type: 'boolean', defaultValue: false, description: 'Record attendance every class period instead of just daily' },
      { key: 'autoSmsOnAbsence', label: 'Send Automated SMS on Unexcused Absence', type: 'boolean', defaultValue: true, description: 'Trigger instant guardian text if student is marked absent' },
    ],
  },

  examinations: {
    id: 'examinations',
    name: 'Examination & Assessment Schedules',
    shortName: 'Exams',
    description: 'Exam timetable generation, hall seating allocations, invigilator assignments, and blueprint weightings.',
    category: 'academic',
    isCore: false,
    iconName: 'CalendarCheck',
    dependsOn: ['subjects', 'classes', 'terms'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'student', 'guardian'],
      write: ['super_admin', 'school_admin', 'principal', 'teacher'],
      export: ['super_admin', 'school_admin', 'principal'],
      admin: ['super_admin', 'school_admin'],
    },
    associatedWidgets: [
      { id: 'upcoming_exams_count', name: 'Upcoming Examination Schedules', description: 'Next 14 days scheduled hall examinations' },
    ],
    associatedReports: [
      { id: 'exam_timetable_master', name: 'Institutional Examination Timetable', format: 'PDF' },
      { id: 'hall_seating_dockets', name: 'Exam Hall Seating Dockets & Invigilation Sheet', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'mod_examinations', name: 'Exam Schedules', path: '/examinations' },
    ],
    settings: [
      { key: 'seatingCapacityGap', label: 'Minimum Seat Separation (Seats)', type: 'number', defaultValue: 1, description: 'Space between student desks during formal examinations' },
    ],
  },

  results: {
    id: 'results',
    name: 'Grades, GPA & Academic Transcripts',
    shortName: 'Results',
    description: 'Gradebook management, coefficient-weighted GPA computation, class ranking, and official report cards.',
    category: 'academic',
    isCore: false,
    iconName: 'Award',
    dependsOn: ['students', 'classes', 'subjects', 'terms'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher', 'student', 'guardian'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'student', 'guardian'],
      write: ['super_admin', 'school_admin', 'teacher'],
      export: ['super_admin', 'school_admin', 'principal', 'teacher'],
      admin: ['super_admin', 'school_admin'],
    },
    associatedWidgets: [
      { id: 'academic_grading', name: 'Grading Scales & Distribution', description: 'Subject passing rates, grade breakdown and GPA bell curve' },
    ],
    associatedReports: [
      { id: 'student_term_report_card', name: 'Official Term Report Card (PDF)', format: 'PDF' },
      { id: 'cumulative_transcript', name: 'Official Cumulative Academic Transcript', format: 'PDF' },
      { id: 'class_rank_broadsheet', name: 'Class Broadsheet & Honors Ranking', format: 'PDF / CSV' },
    ],
    associatedRoutes: [
      { id: 'mod_results', name: 'Grades & Transcripts', path: '/results' },
    ],
    settings: [
      { key: 'enableHonorRollBadge', label: 'Display Honor Roll Badges', type: 'boolean', defaultValue: true, description: 'Automatically display academic distinction seals on report cards' },
      { key: 'showClassRankToStudents', label: 'Display Class Rank to Students', type: 'boolean', defaultValue: true, description: 'Allow students and guardians to see numerical cohort rank' },
    ],
  },

  finance: {
    id: 'finance',
    name: 'Fee Billing, Tuition & Invoicing',
    shortName: 'Finance',
    description: 'Tuition fee structures, payment installments, automated invoice generation, gateway receipts, and debts.',
    category: 'finance',
    isCore: false,
    iconName: 'DollarSign',
    dependsOn: ['students', 'school_management'],
    defaultRoles: ['super_admin', 'school_admin', 'accountant', 'guardian'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'accountant', 'guardian', 'student'],
      write: ['super_admin', 'school_admin', 'accountant'],
      export: ['super_admin', 'school_admin', 'accountant'],
      admin: ['super_admin', 'accountant'],
    },
    associatedWidgets: [
      { id: 'fee_collection_status', name: 'Term Revenue & Receivables', description: 'Collected vs outstanding tuition balances' },
    ],
    associatedReports: [
      { id: 'fee_defaulters_ledger', name: 'Outstanding Balances & Defaulters Ledger', format: 'PDF / CSV' },
      { id: 'tuition_receipt_slip', name: 'Official Tuition Payment Receipt', format: 'PDF' },
      { id: 'revenue_reconciliation', name: 'Term Revenue & Gateway Reconciliation', format: 'CSV' },
    ],
    associatedRoutes: [
      { id: 'mod_finance', name: 'Fee Billing & Invoices', path: '/finance' },
    ],
    settings: [
      { key: 'allowPartialPayments', label: 'Allow Partial Installments', type: 'boolean', defaultValue: true, description: 'Accept flexible micro-payments towards term tuition' },
      { key: 'taxRatePercentage', label: 'Applicable Tax / VAT (%)', type: 'number', defaultValue: 0, description: 'Sales tax or service fee rate applied on generated invoices' },
    ],
  },

  library: {
    id: 'library',
    name: 'Library & Media Resource Center',
    shortName: 'Library',
    description: 'ISBN book cataloging, barcode scanning, checkout loans, return tracking, and overdue fine computation.',
    category: 'facilities',
    isCore: false,
    iconName: 'Library',
    dependsOn: ['students', 'teachers'],
    defaultRoles: ['super_admin', 'school_admin', 'teacher', 'student'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'teacher', 'student'],
      write: ['super_admin', 'school_admin'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'library_circulation', name: 'Library Circulation & Loans', description: 'Active book loans, overdue titles, and inventory counts' },
    ],
    associatedReports: [
      { id: 'overdue_books_list', name: 'Overdue Books & Outstanding Fines', format: 'PDF / CSV' },
      { id: 'catalogue_master_index', name: 'Library Catalog & Subject Index', format: 'CSV' },
    ],
    associatedRoutes: [
      { id: 'mod_library', name: 'E-Library Catalog', path: '/library' },
    ],
    settings: [
      { key: 'loanDurationDays', label: 'Standard Loan Period (Days)', type: 'number', defaultValue: 14, description: 'Days before book is marked overdue' },
      { key: 'dailyOverdueFine', label: 'Daily Overdue Fine ($)', type: 'number', defaultValue: 0.5, description: 'Fine per day for late return' },
    ],
  },

  transport: {
    id: 'transport',
    name: 'Fleet & Bus Route Logistics',
    shortName: 'Transport',
    description: 'Bus route stops, vehicle fleet maintenance, driver assignments, and student transit rosters.',
    category: 'operations',
    isCore: false,
    iconName: 'Bus',
    dependsOn: ['students'],
    defaultRoles: ['super_admin', 'school_admin', 'guardian'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'guardian', 'student'],
      write: ['super_admin', 'school_admin'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'fleet_status', name: 'Fleet Routes & Ridership', description: 'Active bus runs and student boarding numbers' },
    ],
    associatedReports: [
      { id: 'bus_route_manifest', name: 'Bus Route & Passenger Stop Manifest', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'mod_transport', name: 'Transport Logistics', path: '/transport' },
    ],
    settings: [
      { key: 'liveGpsTracking', label: 'Enable Live GPS Route Feeds', type: 'boolean', defaultValue: false, description: 'Stream vehicle coordinates to guardian mobile portal' },
    ],
  },

  hostel: {
    id: 'hostel',
    name: 'Boarding & Hostel Accommodation',
    shortName: 'Hostel',
    description: 'Dormitory blocks, room allocations, bed occupancy, warden management, and weekend exeat passes.',
    category: 'facilities',
    isCore: false,
    iconName: 'Home',
    dependsOn: ['students'],
    defaultRoles: ['super_admin', 'school_admin', 'guardian'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'guardian'],
      write: ['super_admin', 'school_admin'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'hostel_occupancy', name: 'Dormitory Bed Occupancy', description: 'Occupied vs available hostel capacity' },
    ],
    associatedReports: [
      { id: 'hostel_residents_roster', name: 'Hostel Residents & Room Allocation Ledger', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'mod_hostel', name: 'Hostel Management', path: '/hostel' },
    ],
    settings: [
      { key: 'curfewTime', label: 'Hostel Curfew Time', type: 'string', defaultValue: '20:30', description: 'Nightly dormitory headcount time' },
    ],
  },

  inventory: {
    id: 'inventory',
    name: 'Asset & Inventory Control',
    shortName: 'Inventory',
    description: 'Classroom equipment tracking, science lab consumables, IT hardware maintenance, and procurement.',
    category: 'operations',
    isCore: false,
    iconName: 'Package',
    dependsOn: ['school_management'],
    defaultRoles: ['super_admin', 'school_admin', 'accountant'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'accountant'],
      write: ['super_admin', 'school_admin'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'low_stock_alerts', name: 'Low Inventory & Asset Alerts', description: 'Consumables below minimum reorder thresholds' },
    ],
    associatedReports: [
      { id: 'fixed_assets_depreciation', name: 'Fixed Asset Registry & Depreciation Sheet', format: 'CSV' },
    ],
    associatedRoutes: [
      { id: 'mod_inventory', name: 'Inventory & Assets', path: '/inventory' },
    ],
    settings: [
      { key: 'reorderThresholdWarning', label: 'Low Stock Alert Threshold', type: 'number', defaultValue: 10, description: 'Trigger alert when item quantity drops below this value' },
    ],
  },

  discipline: {
    id: 'discipline',
    name: 'Disciplinary Incident & Merit Tracking',
    shortName: 'Discipline',
    description: 'Behavioral incident logs, detention scheduling, merit points, and guardian notification triggers.',
    category: 'community',
    isCore: false,
    iconName: 'ShieldAlert',
    dependsOn: ['students', 'teachers'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher', 'guardian'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'guardian'],
      write: ['super_admin', 'school_admin', 'principal', 'teacher'],
      export: ['super_admin', 'school_admin', 'principal'],
      admin: ['super_admin', 'principal'],
    },
    associatedWidgets: [
      { id: 'behavior_incidents', name: 'Behavior & Discipline Trend', description: 'Merit vs demerit point logs this term' },
    ],
    associatedReports: [
      { id: 'conduct_incident_log', name: 'Student Conduct & Disciplinary Action Record', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'mod_discipline', name: 'Discipline & Merits', path: '/discipline' },
    ],
    settings: [
      { key: 'notifyParentOnDemerit', label: 'Instant Guardian Alert on Infraction', type: 'boolean', defaultValue: true, description: 'Send email/SMS whenever a demerit is recorded' },
    ],
  },

  assignments: {
    id: 'assignments',
    name: 'Coursework & LMS Assignment Portal',
    shortName: 'Assignments',
    description: 'Homework creation, digital document submission, rubric scoring, and feedback rubrics.',
    category: 'academic',
    isCore: false,
    iconName: 'FileCheck',
    dependsOn: ['subjects', 'classes', 'teachers'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher', 'student', 'guardian'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'student', 'guardian'],
      write: ['super_admin', 'school_admin', 'teacher', 'student'],
      export: ['super_admin', 'school_admin', 'teacher'],
      admin: ['super_admin', 'school_admin'],
    },
    associatedWidgets: [
      { id: 'pending_assignments', name: 'Pending Homework Submissions', description: 'Assignments awaiting student submission or teacher grading' },
    ],
    associatedReports: [
      { id: 'assignment_completion_metrics', name: 'Coursework Completion & Timeliness Report', format: 'PDF / CSV' },
    ],
    associatedRoutes: [
      { id: 'mod_assignments', name: 'Coursework Portal', path: '/assignments' },
    ],
    settings: [
      { key: 'allowLateSubmissions', label: 'Accept Late Submissions', type: 'boolean', defaultValue: true, description: 'Permit coursework uploads after due date with late tag' },
    ],
  },

  communication: {
    id: 'communication',
    name: 'Multi-Channel Messaging (SMS/Email)',
    shortName: 'Comms',
    description: 'Institutional announcements, automated SMS alerts, parent newsletters, and emergency broadcasts.',
    category: 'community',
    isCore: false,
    iconName: 'MessageSquare',
    dependsOn: ['users', 'students', 'guardians'],
    defaultRoles: ['super_admin', 'school_admin', 'principal', 'teacher'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'principal', 'teacher', 'guardian', 'student'],
      write: ['super_admin', 'school_admin', 'principal', 'teacher'],
      export: ['super_admin', 'school_admin'],
      admin: ['super_admin', 'school_admin'],
    },
    associatedWidgets: [
      { id: 'announcementsBanner', name: 'Active Announcements Broadcast', description: 'School-wide urgent alerts and parent bulletins' },
    ],
    associatedReports: [
      { id: 'communication_dispatch_log', name: 'Broadcast Dispatch & SMS Delivery Ledger', format: 'CSV' },
    ],
    associatedRoutes: [
      { id: 'mod_communication', name: 'Communication Center', path: '/communication' },
    ],
    settings: [
      { key: 'defaultSenderId', label: 'Default SMS Sender Name', type: 'string', defaultValue: 'SCHOOL', description: 'Alpha-numeric SMS sender branding' },
    ],
  },

  payroll: {
    id: 'payroll',
    name: 'Staff Payroll & Compensation',
    shortName: 'Payroll',
    description: 'Salary structures, tax deductions, pension contributions, automated pay slip generation, and bank dispatches.',
    category: 'finance',
    isCore: false,
    iconName: 'CreditCard',
    dependsOn: ['teachers', 'finance'],
    defaultRoles: ['super_admin', 'school_admin', 'accountant'],
    defaultPermissions: {
      read: ['super_admin', 'school_admin', 'accountant'],
      write: ['super_admin', 'accountant'],
      export: ['super_admin', 'accountant'],
      admin: ['super_admin'],
    },
    associatedWidgets: [
      { id: 'monthly_payroll_summary', name: 'Monthly Payroll & Staff Outflows', description: 'Current month salary obligations and disbursements' },
    ],
    associatedReports: [
      { id: 'monthly_salary_register', name: 'Official Staff Salary Register & Bank Schedule', format: 'PDF / CSV' },
      { id: 'staff_payslip', name: 'Individual Staff Compensation Payslip', format: 'PDF' },
    ],
    associatedRoutes: [
      { id: 'mod_payroll', name: 'Staff Payroll', path: '/payroll' },
    ],
    settings: [
      { key: 'payDayOfMonth', label: 'Monthly Disbursement Day', type: 'number', defaultValue: 28, description: 'Day of the month for automated payroll schedule calculation' },
    ],
  },
};

export const CORE_MODULE_IDS: CoreModuleId[] = [
  'authentication',
  'school_management',
  'users',
  'students',
  'guardians',
  'teachers',
  'classes',
  'subjects',
  'academic_years',
  'terms',
  'permissions',
  'settings',
  'audit',
];

export const OPTIONAL_MODULE_IDS: OptionalModuleId[] = [
  'admissions',
  'attendance',
  'examinations',
  'results',
  'finance',
  'library',
  'transport',
  'hostel',
  'inventory',
  'discipline',
  'assignments',
  'communication',
  'payroll',
];
