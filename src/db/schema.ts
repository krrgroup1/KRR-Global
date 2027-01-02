import {
  pgTable,
  text,
  integer,
  doublePrecision,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

// ============================================================================
// CORE INSTITUTIONAL & TENANT TABLES
// ============================================================================
export const schools = pgTable('schools', {
  id: text('id').primaryKey(),
  tenantCode: text('tenant_code').notNull().unique(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  motto: text('motto').default(''),
  email: text('email').default(''),
  phone: text('phone').default(''),
  website: text('website').default(''),
  status: text('status').notNull().default('active'),
  establishedYear: integer('established_year').default(2020),
  country: text('country').notNull().default('CM'),
  region: text('region').default(''),
  division: text('division').default(''),
  ministryLabelsJson: text('ministry_labels_json').notNull().default('{}'),
  defaultLanguage: text('default_language').notNull().default('en'),
  allowedLanguagesJson: text('allowed_languages_json').notNull().default('["en","fr"]'),
  reportCardLanguageMode: text('report_card_language_mode').notNull().default('bilingual'),
  defaultCurrency: text('default_currency').notNull().default('XAF'),
  currencyDisplayFormat: text('currency_display_format').notNull().default('FCFA'),
  allowedCurrenciesJson: text('allowed_currencies_json').notNull().default('["XAF"]'),
  multiCurrencyEnabled: integer('multi_currency_enabled').notNull().default(0),
  decimalPrecision: integer('decimal_precision').notNull().default(0),
  locale: text('locale').notNull().default('fr-CM'),
  isInitialized: integer('is_initialized').notNull().default(1),
  payloadJson: text('payload_json').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const schoolConfigs = pgTable('school_configs', {
  schoolId: text('school_id')
    .primaryKey()
    .references(() => schools.id, { onDelete: 'cascade' }),
  version: integer('version').notNull().default(1),
  modulesJson: text('modules_json').notNull(),
  completeConfigJson: text('complete_config_json').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const dutyPosts = pgTable(
  'duty_posts',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description').default(''),
    departmentScope: text('department_scope').default('all'),
    targetPortal: text('target_portal').notNull(),
    fallbackPortal: text('fallback_portal').notNull().default('portal_admin'),
    routeSlug: text('route_slug').default(''),
    isPortalEnabled: integer('is_portal_enabled').notNull().default(1),
    allowDirectLogin: integer('allow_direct_login').notNull().default(1),
    brandingOverrideJson: text('branding_override_json').notNull().default('{}'),
    sortOrder: integer('sort_order').notNull().default(10),
    isSystem: integer('is_system').notNull().default(0),
    status: text('status').notNull().default('active'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('uq_duty_posts_school_code').on(t.schoolId, t.code)]
);

export const roles = pgTable(
  'roles',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description').default(''),
    dutyPostCode: text('duty_post_code'),
    hierarchyLevel: integer('hierarchy_level').notNull().default(50),
    isSystem: integer('is_system').notNull().default(0),
    status: text('status').notNull().default('active'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('uq_roles_school_code').on(t.schoolId, t.code)]
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    roleId: text('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    moduleKey: text('module_key').notNull(),
    actionsJson: text('actions_json').notNull(),
  },
  (t) => [uniqueIndex('uq_role_perm_role_module').on(t.roleId, t.moduleKey)]
);

// ============================================================================
// AUTHENTICATION, SESSIONS & PLATFORM SUPER ADMIN ALLOWLIST
// ============================================================================
export const platformSuperAdmins = pgTable('platform_super_admins', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  designation: text('designation').notNull().default('Platform System Developer'),
  status: text('status').notNull().default('active'),
  emailVerified: integer('email_verified').notNull().default(1),
  isInitialized: integer('is_initialized').notNull().default(1),
  activatedAt: text('activated_at'),
  lastLoginAt: text('last_login_at'),
  addedBy: text('added_by').notNull().default('system_bootstrap'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    email: text('email').notNull().unique(),
    username: text('username'),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull(),
    dutyPostCode: text('duty_post_code').notNull(),
    additionalRolesJson: text('additional_roles_json').notNull().default('[]'),
    customPermissionsJson: text('custom_permissions_json').notNull().default('[]'),
    deniedPermissionsJson: text('denied_permissions_json').notNull().default('[]'),
    status: text('status').notNull().default('active'),
    mustChangePassword: integer('must_change_password').notNull().default(0),
    emailVerified: integer('email_verified').notNull().default(1),
    verificationTokenHash: text('verification_token_hash'),
    linkedStaffId: text('linked_staff_id'),
    linkedStudentId: text('linked_student_id'),
    linkedGuardianId: text('linked_guardian_id'),
    avatarUrl: text('avatar_url'),
    lastLoginAt: text('last_login_at'),
    failedAttempts: integer('failed_attempts').notNull().default(0),
    lockedUntil: text('locked_until'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_users_school').on(t.schoolId)]
);

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  schoolId: text('school_id').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  ipAddress: text('ip_address').default(''),
  userAgent: text('user_agent').default(''),
  expiresAt: text('expires_at').notNull(),
  revokedAt: text('revoked_at'),
  createdAt: text('created_at').notNull(),
});

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  schoolId: text('school_id').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: text('expires_at').notNull(),
  usedAt: text('used_at'),
  requestedBy: text('requested_by'),
  purpose: text('purpose').notNull().default('password_reset'),
  metadataJson: text('metadata_json').notNull().default('{}'),
  createdAt: text('created_at').notNull(),
});

export const loginHistory = pgTable('login_history', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  userId: text('user_id'),
  email: text('email').notNull(),
  success: integer('success').notNull(),
  reason: text('reason').default(''),
  ipAddress: text('ip_address').default(''),
  userAgent: text('user_agent').default(''),
  createdAt: text('created_at').notNull(),
});

// ============================================================================
// STAFF, HR & PAYROLL
// ============================================================================
export const staff = pgTable(
  'staff',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    employeeCode: text('employee_code').notNull(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').default(''),
    category: text('category').notNull(),
    dutyPostCode: text('duty_post_code').notNull(),
    department: text('department').default('General'),
    qualification: text('qualification').default(''),
    contractType: text('contract_type').notNull().default('full_time'),
    hireDate: text('hire_date').notNull(),
    salaryAmount: doublePrecision('salary_amount').notNull().default(0),
    salaryCurrency: text('salary_currency').notNull().default('XAF'),
    bankAccountMasked: text('bank_account_masked').default(''),
    assignedClassesJson: text('assigned_classes_json').notNull().default('[]'),
    assignedSubjectsJson: text('assigned_subjects_json').notNull().default('[]'),
    status: text('status').notNull().default('active'),
    isArchived: integer('is_archived').notNull().default(0),
    notes: text('notes').default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('uq_staff_school_emp').on(t.schoolId, t.employeeCode)]
);

export const staffAttendance = pgTable('staff_attendance', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  staffId: text('staff_id').notNull(),
  attendanceDate: text('attendance_date').notNull(),
  checkInTime: text('check_in_time'),
  checkOutTime: text('check_out_time'),
  status: text('status').notNull(),
  recordedBy: text('recorded_by').notNull(),
  notes: text('notes').default(''),
  createdAt: text('created_at').notNull(),
});

export const staffLeaveRequests = pgTable('staff_leave_requests', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  staffId: text('staff_id').notNull(),
  staffName: text('staff_name').notNull(),
  leaveType: text('leave_type').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  reason: text('reason').notNull(),
  substituteStaffId: text('substitute_staff_id'),
  status: text('status').notNull().default('pending'),
  reviewedBy: text('reviewed_by'),
  reviewNotes: text('review_notes'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const payrollRecords = pgTable('payroll_records', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  staffId: text('staff_id').notNull(),
  staffName: text('staff_name').notNull(),
  payPeriod: text('pay_period').notNull(),
  grossAmount: doublePrecision('gross_amount').notNull(),
  deductionsAmount: doublePrecision('deductions_amount').notNull(),
  netAmount: doublePrecision('net_amount').notNull(),
  currency: text('currency').notNull().default('XAF'),
  status: text('status').notNull().default('pending'),
  approvedBy: text('approved_by'),
  paidAt: text('paid_at'),
  createdAt: text('created_at').notNull(),
});

// ============================================================================
// ACADEMIC STRUCTURE, STUDENTS & ADMISSIONS
// ============================================================================
export const academicYears = pgTable('academic_years', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  name: text('name').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  isCurrent: integer('is_current').notNull().default(0),
  status: text('status').notNull().default('upcoming'),
  isClosed: integer('is_closed').notNull().default(0),
  closedAt: text('closed_at'),
  archivedAt: text('archived_at'),
});

export const academicPeriods = pgTable('academic_periods', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  academicYearId: text('academic_year_id').notNull(),
  name: text('name').notNull(),
  periodType: text('period_type').notNull().default('term'),
  sequenceOrder: integer('sequence_order').notNull().default(1),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  isCurrent: integer('is_current').notNull().default(0),
  status: text('status').notNull().default('upcoming'),
  weightPercentage: doublePrecision('weight_percentage').default(50),
});

export const departments = pgTable('departments', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  name: text('name').notNull(),
  code: text('code').notNull(),
  headName: text('head_name').default(''),
  headStaffId: text('head_staff_id'),
  description: text('description').default(''),
  status: text('status').notNull().default('active'),
});

export const classLevels = pgTable('class_levels', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  name: text('name').notNull(),
  code: text('code').notNull(),
  numericLevel: integer('numeric_level').notNull().default(1),
  educationSystemId: text('education_system_id'),
  educationTypeId: text('education_type_id'),
  programmeId: text('programme_id'),
  sectionId: text('section_id'),
  subsectionId: text('subsection_id'),
  tradeId: text('trade_id'),
  promotionRuleJson: text('promotion_rule_json').default('{}'),
  isArchived: integer('is_archived').notNull().default(0),
  status: text('status').notNull().default('active'),
});

export const classSections = pgTable('class_sections', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  classLevelId: text('class_level_id').notNull(),
  name: text('name').notNull(),
  streamName: text('stream_name').default('General'),
  roomNumber: text('room_number').default(''),
  capacity: integer('capacity').notNull().default(35),
  maxEnrollment: integer('max_enrollment').notNull().default(45),
  classTeacherId: text('class_teacher_id'),
  classTeacherName: text('class_teacher_name').default(''),
  academicYearId: text('academic_year_id'),
  educationSystemId: text('education_system_id'),
  educationTypeId: text('education_type_id'),
  programmeId: text('programme_id'),
  sectionId: text('section_id'),
  subsectionId: text('subsection_id'),
  tradeId: text('trade_id'),
  status: text('status').notNull().default('active'),
});

export const subjects = pgTable('subjects', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  code: text('code').default(''),
  name: text('name').notNull(),
  department: text('department').default('General'),
  category: text('category').notNull().default('core'),
  isCompulsory: integer('is_compulsory').notNull().default(1),
  defaultCoefficient: doublePrecision('default_coefficient').notNull().default(1),
  passMarkPercentage: doublePrecision('pass_mark_percentage').notNull().default(50),
  educationSystemId: text('education_system_id'),
  educationTypeId: text('education_type_id'),
  language: text('language').notNull().default('en'),
  theoryPracticalType: text('theory_practical_type').notNull().default('theory'),
  weeklyHours: doublePrecision('weekly_hours'),
  totalHours: doublePrecision('total_hours'),
  courseDuration: text('course_duration').default(''),
  isArchived: integer('is_archived').notNull().default(0),
  status: text('status').notNull().default('active'),
});

export const guardians = pgTable('guardians', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  fullName: text('full_name').notNull(),
  relationship: text('relationship').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  occupation: text('occupation').default(''),
  address: text('address').default(''),
  userId: text('user_id'),
  createdAt: text('created_at').notNull(),
});

export const students = pgTable(
  'students',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    admissionNumber: text('admission_number').notNull(),
    firstName: text('first_name').notNull(),
    middleName: text('middle_name').default(''),
    lastName: text('last_name').notNull(),
    gender: text('gender').notNull(),
    dateOfBirth: text('date_of_birth').notNull(),
    placeOfBirth: text('place_of_birth').default(''),
    isRepeater: integer('is_repeater').notNull().default(0),
    uniqueIdentifier: text('unique_identifier').default(''),
    preferredReportLanguage: text('preferred_report_language').default(''),
    email: text('email').default(''),
    phone: text('phone').default(''),
    address: text('address').default(''),
    bloodGroup: text('blood_group').default('O+'),
    medicalNotes: text('medical_notes').default(''),
    emergencyContact: text('emergency_contact').default(''),
    enrollmentDate: text('enrollment_date').notNull(),
    currentClassLevelId: text('current_class_level_id').notNull(),
    currentSectionId: text('current_section_id').notNull(),
    currentAcademicYearId: text('current_academic_year_id').notNull(),
    educationSystemId: text('education_system_id'),
    educationTypeId: text('education_type_id'),
    programmeId: text('programme_id'),
    sectionId: text('section_id'),
    subsectionId: text('subsection_id'),
    tradeId: text('trade_id'),
    studentCategory: text('student_category').notNull().default('standard'),
    lifecycleStage: text('lifecycle_stage').notNull().default('enrolled'),
    status: text('status').notNull().default('active'),
    photoUrl: text('photo_url').default(''),
    userId: text('user_id'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('uq_students_school_adm').on(t.schoolId, t.admissionNumber),
    index('idx_students_school').on(t.schoolId),
  ]
);

export const studentGuardians = pgTable(
  'student_guardians',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    studentId: text('student_id').notNull(),
    guardianId: text('guardian_id').notNull(),
    relationship: text('relationship').notNull(),
    isPrimary: integer('is_primary').notNull().default(1),
  },
  (t) => [uniqueIndex('uq_student_guardian').on(t.studentId, t.guardianId)]
);

export const admissions = pgTable('admissions', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  applicationNumber: text('application_number').notNull(),
  applicantName: text('applicant_name').notNull(),
  dateOfBirth: text('date_of_birth').notNull(),
  gender: text('gender').notNull(),
  targetClassLevelId: text('target_class_level_id').notNull(),
  guardianName: text('guardian_name').notNull(),
  guardianEmail: text('guardian_email').notNull(),
  guardianPhone: text('guardian_phone').notNull(),
  entranceScore: doublePrecision('entrance_score'),
  stage: text('stage').notNull().default('submitted'),
  notes: text('notes').default(''),
  reviewedBy: text('reviewed_by'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const timetables = pgTable('timetables', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  classSectionId: text('class_section_id').notNull(),
  dayOfWeek: text('day_of_week').notNull(),
  periodNumber: integer('period_number').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  subjectId: text('subject_id').notNull(),
  teacherStaffId: text('teacher_staff_id').notNull(),
  roomNumber: text('room_number').default(''),
  academicYearId: text('academic_year_id').notNull(),
});

export const studentAttendance = pgTable(
  'student_attendance',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    studentId: text('student_id').notNull(),
    classSectionId: text('class_section_id').notNull(),
    attendanceDate: text('attendance_date').notNull(),
    status: text('status').notNull(),
    remarks: text('remarks').default(''),
    recordedBy: text('recorded_by').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [uniqueIndex('uq_student_attendance_date').on(t.schoolId, t.studentId, t.attendanceDate)]
);

export const lessonPlans = pgTable('lesson_plans', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  teacherStaffId: text('teacher_staff_id').notNull(),
  teacherName: text('teacher_name').notNull(),
  classSectionId: text('class_section_id').notNull(),
  subjectId: text('subject_id').notNull(),
  title: text('title').notNull(),
  weekLabel: text('week_label').notNull(),
  objectives: text('objectives').notNull(),
  contentSummary: text('content_summary').notNull(),
  status: text('status').notNull().default('submitted'),
  reviewedBy: text('reviewed_by'),
  createdAt: text('created_at').notNull(),
});

export const assignments = pgTable('assignments', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  title: text('title').notNull(),
  subjectId: text('subject_id').notNull(),
  classSectionId: text('class_section_id').notNull(),
  teacherStaffId: text('teacher_staff_id').notNull(),
  dueDate: text('due_date').notNull(),
  maxScore: doublePrecision('max_score').notNull().default(100),
  description: text('description').default(''),
  status: text('status').notNull().default('published'),
  createdAt: text('created_at').notNull(),
});

export const examinations = pgTable('examinations', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  name: text('name').notNull(),
  academicYearId: text('academic_year_id').notNull(),
  periodId: text('period_id').notNull(),
  subjectId: text('subject_id').notNull(),
  classLevelId: text('class_level_id').notNull(),
  examDate: text('exam_date').notNull(),
  startTime: text('start_time').notNull(),
  hallName: text('hall_name').notNull(),
  invigilatorName: text('invigilator_name').default(''),
  status: text('status').notNull().default('scheduled'),
});

export const studentResults = pgTable(
  'student_results',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    studentId: text('student_id').notNull(),
    subjectId: text('subject_id').notNull(),
    classSectionId: text('class_section_id').notNull(),
    academicYearId: text('academic_year_id').notNull(),
    periodId: text('period_id').notNull(),
    educationSystemId: text('education_system_id'),
    programmeId: text('programme_id'),
    tradeId: text('trade_id'),
    allocationId: text('allocation_id'),
    caScore: doublePrecision('ca_score').notNull().default(0),
    examScore: doublePrecision('exam_score').notNull().default(0),
    theoryScore: doublePrecision('theory_score'),
    practicalScore: doublePrecision('practical_score'),
    workshopScore: doublePrecision('workshop_score'),
    projectScore: doublePrecision('project_score'),
    oralScore: doublePrecision('oral_score'),
    totalScore: doublePrecision('total_score').notNull().default(0),
    maxScore: doublePrecision('max_score').notNull().default(100),
    coefficient: doublePrecision('coefficient').notNull().default(1),
    gradeLetter: text('grade_letter').notNull(),
    gpaPoint: doublePrecision('gpa_point').notNull().default(0),
    competencyRemark: text('competency_remark').default(''),
    manualGradeOverride: text('manual_grade_override').default(''),
    overrideReason: text('override_reason').default(''),
    overrideBy: text('override_by').default(''),
    overrideAt: text('override_at'),
    teacherRemarks: text('teacher_remarks').default(''),
    status: text('status').notNull().default('draft'),
    submittedBy: text('submitted_by'),
    approvedBy: text('approved_by'),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('uq_student_result_period').on(
      t.schoolId,
      t.studentId,
      t.subjectId,
      t.academicYearId,
      t.periodId
    ),
  ]
);

// ============================================================================
// FINANCE, PAYMENT METHODS (MOMO, OM, EXTENSIBLE) & SAAS BILLING
// ============================================================================
export const paymentMethods = pgTable(
  'payment_methods',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull().default('global'),
    code: text('code').notNull(),
    name: text('name').notNull(),
    providerType: text('provider_type').notNull().default('mobile_money'),
    accountName: text('account_name').notNull().default('KRR Global'),
    accountNumber: text('account_number').notNull().default(''),
    ussdCode: text('ussd_code').default(''),
    instructions: text('instructions').default(''),
    currency: text('currency').notNull().default('XAF'),
    isEnabled: integer('is_enabled').notNull().default(1),
    isSystem: integer('is_system').notNull().default(0),
    displayOrder: integer('display_order').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('uq_payment_method_school_code').on(t.schoolId, t.code)]
);

export const saasPlans = pgTable('saas_plans', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  tagline: text('tagline').default(''),
  targetAudience: text('target_audience').default(''),
  monthlyPrice: doublePrecision('monthly_price').notNull().default(0),
  quarterlyPrice: doublePrecision('quarterly_price').notNull().default(0),
  annualPrice: doublePrecision('annual_price').notNull().default(0),
  currency: text('currency').notNull().default('XAF'),
  trialDays: integer('trial_days').notNull().default(14),
  annualDurationDays: integer('annual_duration_days').notNull().default(365),
  maxStudents: integer('max_students').notNull().default(350),
  maxStaff: integer('max_staff').notNull().default(35),
  storageLimitGb: integer('storage_limit_gb').notNull().default(15),
  featuresJson: text('features_json').notNull().default('[]'),
  isFeatured: integer('is_featured').notNull().default(0),
  isActive: integer('is_active').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const saasSubscriptions = pgTable('saas_subscriptions', {
  id: text('id').primaryKey(),
  schoolId: text('school_id'),
  schoolName: text('school_name').notNull(),
  contactEmail: text('contact_email').notNull(),
  contactPhone: text('contact_phone').notNull(),
  planId: text('plan_id').notNull(),
  planName: text('plan_name').notNull(),
  billingCycle: text('billing_cycle').notNull().default('monthly'),
  customDurationDays: integer('custom_duration_days'),
  amount: doublePrecision('amount').notNull(),
  currency: text('currency').notNull().default('XAF'),
  invoiceNumber: text('invoice_number').default(''),
  receiptNumber: text('receipt_number').default(''),
  verificationCode: text('verification_code').default(''),
  paymentMethodCode: text('payment_method_code').notNull(),
  paymentMethodName: text('payment_method_name').notNull(),
  transactionRef: text('transaction_ref').notNull(),
  payerPhone: text('payer_phone').notNull(),
  payerName: text('payer_name').notNull(),
  proofNotes: text('proof_notes').default(''),
  status: text('status').notNull().default('pending_verification'),
  verifiedBy: text('verified_by'),
  verifiedAt: text('verified_at'),
  rejectionReason: text('rejection_reason'),
  startsAt: text('starts_at'),
  expiresAt: text('expires_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const feeStructures = pgTable('fee_structures', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  name: text('name').notNull(),
  classLevelId: text('class_level_id').notNull(),
  academicYearId: text('academic_year_id').notNull(),
  educationSystemId: text('education_system_id'),
  educationTypeId: text('education_type_id'),
  programmeId: text('programme_id'),
  sectionId: text('section_id'),
  subsectionId: text('subsection_id'),
  tradeId: text('trade_id'),
  feeCategoryId: text('fee_category_id'),
  registrationFee: doublePrecision('registration_fee').notNull().default(0),
  reRegistrationFee: doublePrecision('re_registration_fee').notNull().default(0),
  tuitionAmount: doublePrecision('tuition_amount').notNull(),
  labFee: doublePrecision('lab_fee').notNull().default(0),
  examFee: doublePrecision('exam_fee').notNull().default(0),
  practicalFee: doublePrecision('practical_fee').notNull().default(0),
  workshopFee: doublePrecision('workshop_fee').notNull().default(0),
  developmentFee: doublePrecision('development_fee').notNull().default(0),
  libraryFee: doublePrecision('library_fee').notNull().default(0),
  transportFee: doublePrecision('transport_fee').notNull().default(0),
  otherFees: doublePrecision('other_fees').notNull().default(0),
  currency: text('currency').notNull().default('XAF'),
  installmentsAllowed: integer('installments_allowed').notNull().default(1),
  installmentPolicyJson: text('installment_policy_json').default('{}'),
  gracePeriodDays: integer('grace_period_days').notNull().default(7),
  lateFeeAmount: doublePrecision('late_fee_amount').notNull().default(0),
  dueDate: text('due_date').default(''),
  studentCategory: text('student_category').notNull().default('all'),
  status: text('status').notNull().default('published'),
  publishedAt: text('published_at'),
  version: integer('version').notNull().default(1),
  createdAt: text('created_at').notNull(),
});

export const invoices = pgTable(
  'invoices',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    studentId: text('student_id').notNull(),
    academicYearId: text('academic_year_id').notNull(),
    periodId: text('period_id'),
    description: text('description').notNull(),
    itemsJson: text('items_json').notNull(),
    subtotal: doublePrecision('subtotal').notNull(),
    discountTotal: doublePrecision('discount_total').notNull().default(0),
    totalAmount: doublePrecision('total_amount').notNull(),
    paidAmount: doublePrecision('paid_amount').notNull().default(0),
    balanceAmount: doublePrecision('balance_amount').notNull(),
    currency: text('currency').notNull().default('XAF'),
    dueDate: text('due_date').notNull(),
    status: text('status').notNull().default('issued'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_invoices_school').on(t.schoolId)]
);

export const payments = pgTable(
  'payments',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    receiptNumber: text('receipt_number').notNull().unique(),
    invoiceId: text('invoice_id').notNull(),
    studentId: text('student_id').notNull(),
    entryType: text('entry_type').notNull().default('payment'),
    parentPaymentId: text('parent_payment_id'),
    amount: doublePrecision('amount').notNull(),
    currency: text('currency').notNull().default('XAF'),
    paymentMethod: text('payment_method').notNull(),
    referenceCode: text('reference_code').default(''),
    notes: text('notes').default(''),
    recordedByUserId: text('recorded_by_user_id').notNull(),
    recordedByName: text('recorded_by_name').notNull(),
    verifiedByUserId: text('verified_by_user_id'),
    approvalStatus: text('approval_status').notNull().default('approved'),
    providerStatus: text('provider_status').notNull().default('confirmed'),
    providerTxId: text('provider_tx_id').default(''),
    verificationCode: text('verification_code').default(''),
    duplicatePrintCount: integer('duplicate_print_count').notNull().default(0),
    rejectionReason: text('rejection_reason').default(''),
    bursarSignatoryName: text('bursar_signatory_name').default(''),
    bursarSignatoryTitle: text('bursar_signatory_title').default(''),
    bursarSignatureDataUrl: text('bursar_signature_data_url').default(''),
    feeCategoryLabel: text('fee_category_label').default(''),
    previousBalance: doublePrecision('previous_balance').default(0),
    remainingBalance: doublePrecision('remaining_balance').default(0),
    receiptTemplateSnapshotJson: text('receipt_template_snapshot_json').default('{}'),
    approvedAt: text('approved_at'),
    submittedByUserId: text('submitted_by_user_id'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_payments_school').on(t.schoolId)]
);

// ============================================================================
// DISCIPLINE, SECURITY, OPERATIONS, FILES & AUDIT
// ============================================================================
export const disciplinaryCases = pgTable('disciplinary_cases', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  caseNumber: text('case_number').notNull().unique(),
  studentId: text('student_id').notNull(),
  studentName: text('student_name').notNull(),
  incidentDate: text('incident_date').notNull(),
  category: text('category').notNull(),
  severity: text('severity').notNull(),
  description: text('description').notNull(),
  investigationNotes: text('investigation_notes').default(''),
  hearingDate: text('hearing_date'),
  sanction: text('sanction').default(''),
  suspensionRecommended: integer('suspension_recommended').notNull().default(0),
  parentNotified: integer('parent_notified').notNull().default(0),
  confidentiality: text('confidentiality').notNull().default('restricted'),
  status: text('status').notNull().default('open'),
  reportedBy: text('reported_by').notNull(),
  handledBy: text('handled_by'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const securityRosters = pgTable('security_rosters', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  staffName: text('staff_name').notNull(),
  postLocation: text('post_location').notNull(),
  shiftName: text('shift_name').notNull(),
  shiftDate: text('shift_date').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  status: text('status').notNull().default('scheduled'),
});

export const visitorLogs = pgTable('visitor_logs', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  badgeNumber: text('badge_number').notNull(),
  visitorName: text('visitor_name').notNull(),
  idType: text('id_type').notNull(),
  idNumberMasked: text('id_number_masked').notNull(),
  phone: text('phone').default(''),
  purpose: text('purpose').notNull(),
  hostName: text('host_name').notNull(),
  vehiclePlate: text('vehicle_plate').default(''),
  checkInAt: text('check_in_at').notNull(),
  checkOutAt: text('check_out_at'),
  status: text('status').notNull().default('checked_in'),
  recordedBy: text('recorded_by').notNull(),
});

export const pickupAuthorizations = pgTable('pickup_authorizations', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  studentId: text('student_id').notNull(),
  studentName: text('student_name').notNull(),
  authorizedPersonName: text('authorized_person_name').notNull(),
  relationship: text('relationship').notNull(),
  idVerified: integer('id_verified').notNull().default(1),
  departureReason: text('departure_reason').notNull(),
  departureTime: text('departure_time').notNull(),
  approvedBy: text('approved_by').notNull(),
  gateVerifiedBy: text('gate_verified_by'),
  status: text('status').notNull().default('approved'),
});

export const securityIncidents = pgTable('security_incidents', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  incidentType: text('incident_type').notNull(),
  title: text('title').notNull(),
  location: text('location').notNull(),
  severity: text('severity').notNull().default('low'),
  details: text('details').notNull(),
  reportedBy: text('reported_by').notNull(),
  status: text('status').notNull().default('open'),
  createdAt: text('created_at').notNull(),
});

export const libraryBooks = pgTable('library_books', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  isbn: text('isbn').notNull(),
  title: text('title').notNull(),
  author: text('author').notNull(),
  category: text('category').notNull(),
  totalCopies: integer('total_copies').notNull().default(1),
  availableCopies: integer('available_copies').notNull().default(1),
  shelfLocation: text('shelf_location').default(''),
});

export const libraryLoans = pgTable('library_loans', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  bookId: text('book_id').notNull(),
  bookTitle: text('book_title').notNull(),
  borrowerId: text('borrower_id').notNull(),
  borrowerName: text('borrower_name').notNull(),
  borrowerType: text('borrower_type').notNull().default('student'),
  loanDate: text('loan_date').notNull(),
  dueDate: text('due_date').notNull(),
  returnedDate: text('returned_date'),
  fineAmount: doublePrecision('fine_amount').notNull().default(0),
  status: text('status').notNull().default('active'),
});

export const inventoryItems = pgTable('inventory_items', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  itemCode: text('item_code').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  quantity: integer('quantity').notNull().default(0),
  reorderThreshold: integer('reorder_threshold').notNull().default(10),
  unitCost: doublePrecision('unit_cost').notNull().default(0),
  location: text('location').notNull(),
  conditionStatus: text('condition_status').notNull().default('good'),
  updatedAt: text('updated_at').notNull(),
});

export const purchaseRequests = pgTable('purchase_requests', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  itemName: text('item_name').notNull(),
  quantity: integer('quantity').notNull(),
  estimatedCost: doublePrecision('estimated_cost').notNull(),
  department: text('department').notNull(),
  requestedBy: text('requested_by').notNull(),
  status: text('status').notNull().default('pending'),
  approvedBy: text('approved_by'),
  createdAt: text('created_at').notNull(),
});

export const transportRoutes = pgTable('transport_routes', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  routeCode: text('route_code').notNull(),
  routeName: text('route_name').notNull(),
  vehicleNumber: text('vehicle_number').notNull(),
  driverName: text('driver_name').notNull(),
  driverPhone: text('driver_phone').default(''),
  capacity: integer('capacity').notNull().default(30),
  assignedStudents: integer('assigned_students').notNull().default(0),
  stopsJson: text('stops_json').notNull().default('[]'),
  status: text('status').notNull().default('active'),
});

// Unified Cloud File & Media Metadata Registry
export const files = pgTable('files', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  originalFilename: text('original_filename').notNull(),
  storageProvider: text('storage_provider').notNull(), // supabase | cloudinary
  storageBucket: text('storage_bucket').notNull(),
  objectKey: text('object_key').notNull(),
  publicUrl: text('public_url'),
  mimeType: text('mime_type').notNull(),
  fileExtension: text('file_extension').notNull(),
  fileSize: integer('file_size').notNull().default(0),
  checksumSha256: text('checksum_sha256').notNull(),
  ownerUserId: text('owner_user_id').notNull(),
  entityType: text('entity_type').notNull().default('general'),
  entityId: text('entity_id').default(''),
  accessLevel: text('access_level').notNull().default('private'), // private | restricted | public
  retentionStatus: text('retention_status').notNull().default('active'),
  verificationStatus: text('verification_status').notNull().default('verified'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const documents = pgTable('documents', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  registryNumber: text('registry_number').notNull().unique(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  accessLevel: text('access_level').notNull().default('internal'),
  version: integer('version').notNull().default(1),
  fileId: text('file_id'),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSize: integer('file_size').notNull().default(0),
  storageProvider: text('storage_provider').default('supabase'),
  storagePath: text('storage_path'),
  approvalStatus: text('approval_status').notNull().default('approved'),
  uploadedBy: text('uploaded_by').notNull(),
  approvedBy: text('approved_by'),
  createdAt: text('created_at').notNull(),
});

export const certificates = pgTable('certificates', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  certificateNumber: text('certificate_number').notNull().unique(),
  studentId: text('student_id').notNull(),
  studentName: text('student_name').notNull(),
  certificateType: text('certificate_type').notNull(),
  issueDate: text('issue_date').notNull(),
  issuedBy: text('issued_by').notNull(),
  authorizedBy: text('authorized_by'),
  status: text('status').notNull().default('issued'),
  remarks: text('remarks').default(''),
});

export const approvals = pgTable('approvals', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  approvalType: text('approval_type').notNull(),
  entityId: text('entity_id').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  requestedBy: text('requested_by').notNull(),
  targetRole: text('target_role').notNull(),
  status: text('status').notNull().default('pending'),
  decisionBy: text('decision_by'),
  decisionNotes: text('decision_notes'),
  createdAt: text('created_at').notNull(),
  decidedAt: text('decided_at'),
});

export const announcements = pgTable('announcements', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  audience: text('audience').notNull().default('all'),
  priority: text('priority').notNull().default('normal'),
  publishedBy: text('published_by').notNull(),
  createdAt: text('created_at').notNull(),
});

export const internalMessages = pgTable('internal_messages', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  senderUserId: text('sender_user_id').notNull(),
  senderName: text('sender_name').notNull(),
  recipientRoleOrId: text('recipient_role_or_id').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  isRead: integer('is_read').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  targetUserId: text('target_user_id'),
  targetRole: text('target_role'),
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull().default('system'),
  isRead: integer('is_read').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const meetings = pgTable('meetings', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  title: text('title').notNull(),
  meetingDate: text('meeting_date').notNull(),
  startTime: text('start_time').notNull(),
  location: text('location').notNull(),
  organizerName: text('organizer_name').notNull(),
  attendeesSummary: text('attendees_summary').notNull(),
  agenda: text('agenda').default(''),
  minutes: text('minutes').default(''),
  status: text('status').notNull().default('scheduled'),
});

export const tasks = pgTable('tasks', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  title: text('title').notNull(),
  assignedToRole: text('assigned_to_role').notNull(),
  assignedBy: text('assigned_by').notNull(),
  dueDate: text('due_date').notNull(),
  priority: text('priority').notNull().default('medium'),
  status: text('status').notNull().default('open'),
  createdAt: text('created_at').notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    actorUserId: text('actor_user_id').notNull(),
    actorEmail: text('actor_email').notNull(),
    actorName: text('actor_name').notNull(),
    actorRole: text('actor_role').notNull(),
    details: text('details').notNull(),
    previousStateJson: text('previous_state_json'),
    newStateJson: text('new_state_json'),
    ipAddress: text('ip_address').default(''),
    timestamp: text('timestamp').notNull(),
  },
  (t) => [index('idx_audit_school_ts').on(t.schoolId, t.timestamp)]
);

// ============================================================================
// PUBLIC WEBSITE, SEO, ADSENSE CMS & INFRASTRUCTURE SETTINGS
// ============================================================================
export const publicSiteConfig = pgTable('public_site_config', {
  id: text('id').primaryKey(), // 'default'
  brandName: text('brand_name').notNull().default('KRR Global'),
  tagline: text('tagline').notNull(),
  domain: text('domain').notNull().default('https://krrglobal.online'),
  supportEmail: text('support_email').notNull().default('kreboya603@gmail.com'),
  supportPhone: text('support_phone').notNull().default(''),
  headquartersAddress: text('headquarters_address').notNull(),
  seoTitle: text('seo_title').notNull(),
  seoDescription: text('seo_description').notNull(),
  seoKeywords: text('seo_keywords').notNull(),
  adsenseEnabled: integer('adsense_enabled').notNull().default(0),
  adsensePublisherId: text('adsense_publisher_id').default(''),
  adsTxtContent: text('ads_txt_content').default(''),
  heroTitle: text('hero_title').notNull(),
  heroSubtitle: text('hero_subtitle').notNull(),
  heroCtaLabel: text('hero_cta_label').notNull().default('Subscribe School'),
  updatedAt: text('updated_at').notNull(),
});

export const publicPages = pgTable('public_pages', {
  slug: text('slug').primaryKey(), // about, contact, privacy-policy, terms-of-service, cookie-policy, disclaimer, features
  title: text('title').notNull(),
  metaDescription: text('meta_description').notNull(),
  category: text('category').notNull().default('editorial'), // editorial | legal | product
  bodyMarkdown: text('body_markdown').notNull(),
  isPublished: integer('is_published').notNull().default(1),
  updatedBy: text('updated_by').default('system'),
  updatedAt: text('updated_at').notNull(),
});

export const publicArticles = pgTable('public_articles', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  summary: text('summary').notNull(),
  contentBody: text('content_body').notNull(),
  authorName: text('author_name').notNull(),
  readMinutes: integer('read_minutes').notNull().default(5),
  coverImageUrl: text('cover_image_url').default(''),
  isPublished: integer('is_published').notNull().default(1),
  publishedAt: text('published_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const contactInquiries = pgTable('contact_inquiries', {
  id: text('id').primaryKey(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  schoolName: text('school_name').default(''),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('new'),
  createdAt: text('created_at').notNull(),
});

export const infrastructureSettings = pgTable('infrastructure_settings', {
  key: text('key').primaryKey(), // 'database' | 'storage' | 'auth_policy' | 'smtp' | 'api'
  valueJson: text('value_json').notNull(),
  updatedBy: text('updated_by').default('system'),
  updatedAt: text('updated_at').notNull(),
});

export const migrationRuns = pgTable('migration_runs', {
  id: text('id').primaryKey(),
  sourceEngine: text('source_engine').notNull(),
  targetEngine: text('target_engine').notNull(),
  status: text('status').notNull(),
  backupPath: text('backup_path').default(''),
  reconciliationJson: text('reconciliation_json').notNull(),
  errorMessage: text('error_message'),
  executedBy: text('executed_by').notNull(),
  startedAt: text('started_at').notNull(),
  completedAt: text('completed_at'),
});

export const cloudBackups = pgTable('cloud_backups', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  backupType: text('backup_type').notNull(), // full_snapshot | schema_snapshot | config_backup
  storageProvider: text('storage_provider').notNull(),
  storagePath: text('storage_path').notNull(),
  checksumSha256: text('checksum_sha256').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  verified: integer('verified').notNull().default(0),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull(),
});

// ============================================================================
// PARENT SELF-SERVICE, INSTALLMENTS, REMINDERS, REPORT CARDS & OCR BOOKLETS
// ============================================================================
export const paymentWebhookEvents = pgTable('payment_webhook_events', {
  id: text('id').primaryKey(),
  provider: text('provider').notNull(),
  eventId: text('event_id').notNull().unique(),
  transactionRef: text('transaction_ref').notNull(),
  signatureValid: integer('signature_valid').notNull().default(0),
  payloadJson: text('payload_json').notNull(),
  processedAt: text('processed_at').notNull(),
});

export const installmentPlans = pgTable('installment_plans', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  invoiceId: text('invoice_id').notNull(),
  studentId: text('student_id').notNull(),
  studentName: text('student_name').notNull(),
  planTitle: text('plan_title').notNull(),
  totalAmount: doublePrecision('total_amount').notNull(),
  currency: text('currency').notNull().default('XAF'),
  installmentCount: integer('installment_count').notNull().default(1),
  status: text('status').notNull().default('active'),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const installmentItems = pgTable('installment_items', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  planId: text('plan_id').notNull(),
  invoiceId: text('invoice_id').notNull(),
  studentId: text('student_id').notNull(),
  sequenceNumber: integer('sequence_number').notNull(),
  label: text('label').notNull(),
  amountDue: doublePrecision('amount_due').notNull(),
  amountPaid: doublePrecision('amount_paid').notNull().default(0),
  dueDate: text('due_date').notNull(),
  graceDays: integer('grace_days').notNull().default(7),
  status: text('status').notNull().default('pending'),
  lastReminderAt: text('last_reminder_at'),
  updatedAt: text('updated_at').notNull(),
});

export const paymentReminders = pgTable('payment_reminders', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  installmentId: text('installment_id').notNull(),
  invoiceId: text('invoice_id').notNull(),
  studentId: text('student_id').notNull(),
  guardianId: text('guardian_id'),
  recipientEmail: text('recipient_email').default(''),
  recipientPhone: text('recipient_phone').default(''),
  channel: text('channel').notNull(), // email | in_app | sms | whatsapp
  ruleKey: text('rule_key').notNull(),
  scheduledDate: text('scheduled_date').notNull(),
  status: text('status').notNull().default('scheduled'),
  messageBody: text('message_body').notNull(),
  errorDetails: text('error_details').default(''),
  attemptCount: integer('attempt_count').notNull().default(0),
  sentAt: text('sent_at'),
  createdAt: text('created_at').notNull(),
});

export const parentPortalConfigs = pgTable('parent_portal_configs', {
  schoolId: text('school_id').primaryKey(),
  isEnabled: integer('is_enabled').notNull().default(1),
  allowSelfRegistration: integer('allow_self_registration').notNull().default(1),
  requireManualLinkApproval: integer('require_manual_link_approval').notNull().default(1),
  allowPartialInstallments: integer('allow_partial_installments').notNull().default(1),
  allowReportCardDownload: integer('allow_report_card_download').notNull().default(1),
  requireFeeClearanceForReports: integer('require_fee_clearance_for_reports').notNull().default(0),
  allowDocumentRequests: integer('allow_document_requests').notNull().default(1),
  allowBookletScan: integer('allow_booklet_scan').notNull().default(1),
  gracePeriodDays: integer('grace_period_days').notNull().default(7),
  reminderOffsetsJson: text('reminder_offsets_json').notNull().default('[30,14,7,3,0,-3]'),
  termsText: text('terms_text').default(''),
  privacyText: text('privacy_text').default(''),
  updatedBy: text('updated_by').default('system'),
  updatedAt: text('updated_at').notNull(),
});

export const parentLinkRequests = pgTable('parent_link_requests', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  guardianUserId: text('guardian_user_id').notNull(),
  guardianId: text('guardian_id').notNull(),
  guardianName: text('guardian_name').notNull(),
  guardianEmail: text('guardian_email').notNull(),
  guardianPhone: text('guardian_phone').notNull(),
  studentId: text('student_id'),
  admissionNumber: text('admission_number').notNull(),
  dateOfBirthProvided: text('date_of_birth_provided').default(''),
  relationship: text('relationship').notNull().default('guardian'),
  verificationMethod: text('verification_method').notNull().default('admission_and_dob'),
  verificationScore: integer('verification_score').notNull().default(0),
  status: text('status').notNull().default('pending_approval'),
  reviewedBy: text('reviewed_by'),
  reviewNotes: text('review_notes').default(''),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const documentRequests = pgTable('document_requests', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  requestNumber: text('request_number').notNull().unique(),
  studentId: text('student_id').notNull(),
  studentName: text('student_name').notNull(),
  guardianUserId: text('guardian_user_id').notNull(),
  guardianName: text('guardian_name').notNull(),
  documentType: text('document_type').notNull(),
  purpose: text('purpose').notNull(),
  notes: text('notes').default(''),
  status: text('status').notNull().default('submitted'),
  fulfilledFileId: text('fulfilled_file_id'),
  handledBy: text('handled_by'),
  resolutionNotes: text('resolution_notes').default(''),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const reportBookletScans = pgTable('report_booklet_scans', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  studentId: text('student_id'),
  admissionId: text('admission_id'),
  uploadedByUserId: text('uploaded_by_user_id').notNull(),
  uploadedByName: text('uploaded_by_name').notNull(),
  fileId: text('file_id'),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  extractedJson: text('extracted_json').notNull().default('{}'),
  ocrConfidence: doublePrecision('ocr_confidence').notNull().default(0),
  matchedStudentId: text('matched_student_id'),
  preliminaryAssessmentJson: text('preliminary_assessment_json').notNull().default('{}'),
  flagsJson: text('flags_json').notNull().default('[]'),
  status: text('status').notNull().default('document_uploaded'),
  reviewedBy: text('reviewed_by'),
  reviewNotes: text('review_notes').default(''),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const reportCardTemplates = pgTable('report_card_templates', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  version: integer('version').notNull().default(1),
  name: text('name').notNull(),
  pageSize: text('page_size').notNull().default('A4'),
  orientation: text('orientation').notNull().default('portrait'),
  primaryColor: text('primary_color').notNull().default('#1e3a8a'),
  accentColor: text('accent_color').notNull().default('#0f172a'),
  headerText: text('header_text').default(''),
  footerText: text('footer_text').default('Official Academic Transcript & Terminal Report Card'),
  watermarkText: text('watermark_text').default('OFFICIAL RECORD'),
  showLogo: integer('show_logo').notNull().default(1),
  showMotto: integer('show_motto').notNull().default(1),
  showPhoto: integer('show_photo').notNull().default(1),
  showQrCode: integer('show_qr_code').notNull().default(1),
  showConduct: integer('show_conduct').notNull().default(1),
  showClassPosition: integer('show_class_position').notNull().default(1),
  columnsJson: text('columns_json').notNull().default('["subject","coefficient","ca","exam","total","grade","remarks"]'),
  signatureSlotsJson: text('signature_slots_json').notNull().default('["class_teacher","vice_principal","principal"]'),
  coverConfigJson: text('cover_config_json').notNull().default('{}'),
  backCoverConfigJson: text('back_cover_config_json').notNull().default('{}'),
  pageOrderJson: text('page_order_json').notNull().default('["front_cover","academic_evaluation","grading_reference","teacher_comments_bank","conduct_and_signatures","back_cover"]'),
  includedPagesJson: text('included_pages_json').notNull().default('["front_cover","academic_evaluation","grading_reference","teacher_comments_bank","conduct_and_signatures","back_cover"]'),
  languageMode: text('language_mode').notNull().default('bilingual'),
  maxMarkScale: doublePrecision('max_mark_scale').notNull().default(20),
  roundingPrecision: integer('rounding_precision').notNull().default(2),
  isActive: integer('is_active').notNull().default(1),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull(),
});

export const signatoryAuthorities = pgTable('signatory_authorities', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  roleSlot: text('role_slot').notNull(), // class_teacher | hod | exam_officer | vice_principal | principal
  signatoryUserId: text('signatory_user_id'),
  signatoryName: text('signatory_name').notNull(),
  officialTitle: text('official_title').notNull(),
  signatureDataUrl: text('signature_data_url').notNull(),
  isAuthorized: integer('is_authorized').notNull().default(1),
  validFrom: text('valid_from').notNull(),
  validUntil: text('valid_until'),
  updatedBy: text('updated_by').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const issuedReportCards = pgTable('issued_report_cards', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  verificationCode: text('verification_code').notNull().unique(),
  studentId: text('student_id').notNull(),
  studentName: text('student_name').notNull(),
  admissionNumber: text('admission_number').notNull(),
  classLevelName: text('class_level_name').notNull(),
  sectionName: text('section_name').notNull(),
  academicYearId: text('academic_year_id').notNull(),
  periodId: text('period_id').notNull(),
  templateId: text('template_id').notNull(),
  language: text('language').notNull().default('bilingual'),
  templateSnapshotJson: text('template_snapshot_json').notNull(),
  resultsSnapshotJson: text('results_snapshot_json').notNull(),
  attendanceSnapshotJson: text('attendance_snapshot_json').notNull(),
  gradingScaleSnapshotJson: text('grading_scale_snapshot_json').notNull().default('{}'),
  competencyRemarksSnapshotJson: text('competency_remarks_snapshot_json').notNull().default('[]'),
  commentBankSnapshotJson: text('comment_bank_snapshot_json').notNull().default('{}'),
  conductEvaluationsJson: text('conduct_evaluations_json').notNull().default('[]'),
  selectedCommentIdsJson: text('selected_comment_ids_json').notNull().default('[]'),
  currencySnapshotJson: text('currency_snapshot_json').notNull().default('{}'),
  assetsSnapshotJson: text('assets_snapshot_json').notNull().default('{}'),
  conductRemark: text('conduct_remark').default('Exemplary conduct and active participation.'),
  promotionDecision: text('promotion_decision').default('Promoted'),
  nextClassName: text('next_class_name').default(''),
  weightedAverage: doublePrecision('weighted_average').notNull().default(0),
  classPositionLabel: text('class_position_label').default(''),
  classTeacherComment: text('class_teacher_comment').default(''),
  principalRemark: text('principal_remark').default(''),
  signaturesAppliedJson: text('signatures_applied_json').notNull().default('[]'),
  pdfFileId: text('pdf_file_id'),
  parentVersionId: text('parent_version_id'),
  amendmentReason: text('amendment_reason').default(''),
  isSuperseded: integer('is_superseded').notNull().default(0),
  workflowStatus: text('workflow_status').notNull().default('draft'), // draft | verified_by_exam_officer | reviewed_by_vp | approved
  approvedByUserId: text('approved_by_user_id'),
  approvedByName: text('approved_by_name'),
  approvedAt: text('approved_at'),
  version: integer('version').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// ============================================================================
// CAMEROON ANGLOPHONE & FRANCOPHONE GENERAL & TECHNICAL ACADEMIC ENGINE
// ============================================================================
export const educationSystems = pgTable('education_systems', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  language: text('language').notNull().default('en'),
  description: text('description').default(''),
  reportLanguage: text('report_language').notNull().default('en'),
  promotionPassAverage: doublePrecision('promotion_pass_average').notNull().default(50),
  gradingScaleJson: text('grading_scale_json').notNull().default('[]'),
  isActive: integer('is_active').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const educationTypes = pgTable('education_types', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  educationSystemId: text('education_system_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  description: text('description').default(''),
  isActive: integer('is_active').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const academicProgrammes = pgTable('academic_programmes', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  educationSystemId: text('education_system_id').notNull(),
  educationTypeId: text('education_type_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  language: text('language').notNull().default('en'),
  description: text('description').default(''),
  reportFormat: text('report_format').notNull().default('anglophone_general'),
  assessmentConfigJson: text('assessment_config_json').notNull().default('{}'),
  gradingScaleJson: text('grading_scale_json').notNull().default('[]'),
  promotionPassAverage: doublePrecision('promotion_pass_average').notNull().default(50),
  isActive: integer('is_active').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const academicSections = pgTable('academic_sections', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  programmeId: text('programme_id').notNull(),
  educationSystemId: text('education_system_id').notNull(),
  educationTypeId: text('education_type_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  description: text('description').default(''),
  isActive: integer('is_active').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const academicSubsections = pgTable('academic_subsections', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  sectionId: text('section_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  description: text('description').default(''),
  isActive: integer('is_active').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const technicalTrades = pgTable('technical_trades', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  educationSystemId: text('education_system_id').notNull(),
  educationTypeId: text('education_type_id').notNull(),
  programmeId: text('programme_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  language: text('language').notNull().default('en'),
  description: text('description').default(''),
  facilitiesRequired: text('facilities_required').default(''),
  equipmentRequired: text('equipment_required').default(''),
  assessmentWeightsJson: text('assessment_weights_json').notNull().default('{"theory":40,"practical":40,"ca":20}'),
  gradingScaleJson: text('grading_scale_json').notNull().default('[]'),
  status: text('status').notNull().default('active'),
  sortOrder: integer('sort_order').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const subjectEquivalencies = pgTable('subject_equivalencies', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  subjectId: text('subject_id').notNull(),
  equivalentSubjectId: text('equivalent_subject_id').notNull(),
  mappingNotes: text('mapping_notes').default(''),
  createdAt: text('created_at').notNull(),
});

export const classSubjectAllocations = pgTable(
  'class_subject_allocations',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    academicYearId: text('academic_year_id').notNull(),
    educationSystemId: text('education_system_id').notNull(),
    educationTypeId: text('education_type_id').notNull(),
    programmeId: text('programme_id').notNull(),
    sectionId: text('section_id'),
    subsectionId: text('subsection_id'),
    tradeId: text('trade_id'),
    classLevelId: text('class_level_id').notNull(),
    classSectionId: text('class_section_id'),
    subjectId: text('subject_id').notNull(),
    subjectCodeOverride: text('subject_code_override').default(''),
    coefficient: doublePrecision('coefficient').notNull().default(1),
    weeklyHours: doublePrecision('weekly_hours'),
    totalHours: doublePrecision('total_hours'),
    courseDuration: text('course_duration').default(''),
    theoryHours: doublePrecision('theory_hours'),
    practicalHours: doublePrecision('practical_hours'),
    isCompulsory: integer('is_compulsory').notNull().default(1),
    classification: text('classification').notNull().default('theory'),
    category: text('category').notNull().default('core'),
    assessmentMethod: text('assessment_method').notNull().default('ca_exam'),
    caWeight: doublePrecision('ca_weight').notNull().default(30),
    examWeight: doublePrecision('exam_weight').notNull().default(70),
    theoryWeight: doublePrecision('theory_weight').notNull().default(100),
    practicalWeight: doublePrecision('practical_weight').notNull().default(0),
    workshopWeight: doublePrecision('workshop_weight').notNull().default(0),
    projectWeight: doublePrecision('project_weight').notNull().default(0),
    oralWeight: doublePrecision('oral_weight').notNull().default(0),
    gradingScaleJson: text('grading_scale_json').default('[]'),
    effectiveFrom: text('effective_from').default(''),
    status: text('status').notNull().default('active'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_csa_school_year').on(t.schoolId, t.academicYearId)]
);

export const studentSubjectRegistrations = pgTable('student_subject_registrations', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  studentId: text('student_id').notNull(),
  academicYearId: text('academic_year_id').notNull(),
  classLevelId: text('class_level_id').notNull(),
  classSectionId: text('class_section_id'),
  subjectId: text('subject_id').notNull(),
  allocationId: text('allocation_id'),
  registrationType: text('registration_type').notNull().default('compulsory'),
  status: text('status').notNull().default('registered'),
  authorizedBy: text('authorized_by').notNull(),
  createdAt: text('created_at').notNull(),
});

export const feeCategories = pgTable('fee_categories', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  categoryType: text('category_type').notNull().default('tuition'),
  description: text('description').default(''),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const receiptTemplates = pgTable('receipt_templates', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  name: text('name').notNull(),
  language: text('language').notNull().default('en'),
  receiptTitle: text('receipt_title').notNull().default('OFFICIAL TUITION PAYMENT RECEIPT'),
  numberPrefix: text('number_prefix').notNull().default('RCP'),
  pageSize: text('page_size').notNull().default('A4'),
  primaryColor: text('primary_color').notNull().default('#1e3a8a'),
  accentColor: text('accent_color').notNull().default('#0f172a'),
  headerText: text('header_text').default('OFFICE OF THE SCHOOL BURSAR — OFFICIAL PAYMENT RECEIPT'),
  footerText: text('footer_text').default('Verify receipt authenticity via QR code or institutional ledger reference.'),
  showLogo: integer('show_logo').notNull().default(1),
  showMotto: integer('show_motto').notNull().default(1),
  showContacts: integer('show_contacts').notNull().default(1),
  showQrCode: integer('show_qr_code').notNull().default(1),
  showSignature: integer('show_signature').notNull().default(1),
  isActive: integer('is_active').notNull().default(1),
  version: integer('version').notNull().default(1),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// ============================================================================
// BILINGUAL i18n, MULTI-CURRENCY GOVERNANCE, GRADING ENGINE & REPORT ASSETS
// ============================================================================
export const supportedLanguages = pgTable('supported_languages', {
  code: text('code').primaryKey(), // 'en' | 'fr'
  name: text('name').notNull(),
  nativeName: text('native_name').notNull(),
  isActive: integer('is_active').notNull().default(1),
  isDefault: integer('is_default').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const translationKeys = pgTable('translation_keys', {
  id: text('id').primaryKey(),
  keyName: text('key_name').notNull().unique(),
  namespace: text('namespace').notNull().default('report_card'),
  enText: text('en_text').notNull(),
  frText: text('fr_text').notNull(),
  contextNote: text('context_note').default(''),
  updatedAt: text('updated_at').notNull(),
});

export const schoolTranslations = pgTable(
  'school_translations',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    languageCode: text('language_code').notNull(),
    keyName: text('key_name').notNull(),
    translatedText: text('translated_text').notNull(),
    updatedBy: text('updated_by').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('uq_school_trans_key').on(t.schoolId, t.languageCode, t.keyName)]
);

export const supportedCurrencies = pgTable('supported_currencies', {
  code: text('code').primaryKey(), // 'XAF' | 'USD' | 'EUR' | 'GBP' | 'CAD'
  name: text('name').notNull(),
  symbol: text('symbol').notNull(),
  displayFormat: text('display_format').notNull().default('FCFA'),
  decimalPrecision: integer('decimal_precision').notNull().default(0),
  isActive: integer('is_active').notNull().default(1),
  isDefaultCameroon: integer('is_default_cameroon').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(1),
});

export const exchangeRates = pgTable(
  'exchange_rates',
  {
    id: text('id').primaryKey(),
    baseCurrency: text('base_currency').notNull(),
    targetCurrency: text('target_currency').notNull(),
    rate: doublePrecision('rate').notNull(),
    effectiveDate: text('effective_date').notNull(),
    updatedBy: text('updated_by').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('uq_fx_pair').on(t.baseCurrency, t.targetCurrency)]
);

export const schoolGradingScales = pgTable('school_grading_scales', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  name: text('name').notNull(),
  educationSystemId: text('education_system_id'),
  maxMark: doublePrecision('max_mark').notNull().default(20),
  passMark: doublePrecision('pass_mark').notNull().default(10),
  roundingPrecision: integer('rounding_precision').notNull().default(2),
  isDefault: integer('is_default').notNull().default(0),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const gradingBands = pgTable('grading_bands', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  scaleId: text('scale_id').notNull(),
  minMark: doublePrecision('min_mark').notNull(),
  maxMark: doublePrecision('max_mark').notNull(),
  minInclusive: integer('min_inclusive').notNull().default(1),
  maxInclusive: integer('max_inclusive').notNull().default(0),
  gradeLetter: text('grade_letter').notNull(),
  gpaPoint: doublePrecision('gpa_point').notNull().default(0),
  enRemark: text('en_remark').notNull(),
  frRemark: text('fr_remark').notNull(),
  performanceLevel: text('performance_level').notNull().default('LEVEL II'),
  sortOrder: integer('sort_order').notNull().default(1),
});

export const competencyRemarks = pgTable('competency_remarks', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  scaleId: text('scale_id').notNull(),
  code: text('code').notNull(),
  enLabel: text('en_label').notNull(),
  frLabel: text('fr_label').notNull(),
  minMark: doublePrecision('min_mark').notNull(),
  maxMark: doublePrecision('max_mark').notNull(),
  minInclusive: integer('min_inclusive').notNull().default(1),
  maxInclusive: integer('max_inclusive').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(1),
});

export const performanceLevelDescriptions = pgTable('performance_level_descriptions', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  scaleId: text('scale_id').notNull(),
  levelCode: text('level_code').notNull(),
  enTitle: text('en_title').notNull(),
  frTitle: text('fr_title').notNull(),
  minMark: doublePrecision('min_mark').notNull(),
  maxMark: doublePrecision('max_mark').notNull(),
  enDescription: text('en_description').notNull(),
  frDescription: text('fr_description').notNull(),
  sortOrder: integer('sort_order').notNull().default(1),
});

export const teacherCommentCategories = pgTable('teacher_comment_categories', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  code: text('code').notNull(),
  enName: text('en_name').notNull(),
  frName: text('fr_name').notNull(),
  commentGroup: text('comment_group').notNull().default('academic'), // academic | conduct
  entryType: text('entry_type').notNull().default('comment'), // comment | recommendation
  sortOrder: integer('sort_order').notNull().default(1),
  isActive: integer('is_active').notNull().default(1),
});

export const teacherComments = pgTable('teacher_comments', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  categoryId: text('category_id').notNull(),
  code: text('code').notNull(),
  enText: text('en_text').notNull(),
  frText: text('fr_text').notNull(),
  severityTag: text('severity_tag').default('neutral'),
  sortOrder: integer('sort_order').notNull().default(1),
  isActive: integer('is_active').notNull().default(1),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull(),
});

export const schoolReportAssets = pgTable('school_report_assets', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  assetType: text('asset_type').notNull(), // logo | ministry_emblem | school_stamp | campus_photo | lab_photo | cover_banner | back_banner
  label: text('label').notNull(),
  fileId: text('file_id'),
  assetUrl: text('asset_url').notNull(),
  mimeType: text('mime_type').notNull().default('image/png'),
  isActive: integer('is_active').notNull().default(1),
  uploadedBy: text('uploaded_by').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const reportCardProgrammeCards = pgTable('report_card_programme_cards', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  code: text('code').notNull(),
  enTitle: text('en_title').notNull(),
  frTitle: text('fr_title').notNull(),
  enSubtitle: text('en_subtitle').default(''),
  frSubtitle: text('fr_subtitle').default(''),
  enDescription: text('en_description').notNull(),
  frDescription: text('fr_description').notNull(),
  linkedTradeId: text('linked_trade_id'),
  linkedProgrammeId: text('linked_programme_id'),
  imageAssetId: text('image_asset_id'),
  imageUrl: text('image_url').default(''),
  sortOrder: integer('sort_order').notNull().default(1),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const reportCardConductCriteria = pgTable('report_card_conduct_criteria', {
  id: text('id').primaryKey(),
  schoolId: text('school_id').notNull(),
  code: text('code').notNull(),
  enLabel: text('en_label').notNull(),
  frLabel: text('fr_label').notNull(),
  maxRating: integer('max_rating').notNull().default(5),
  weight: doublePrecision('weight').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(1),
  isActive: integer('is_active').notNull().default(1),
});

export const reportCardVersions = pgTable('report_card_versions', {
  id: text('id').primaryKey(),
  reportCardId: text('report_card_id').notNull(),
  schoolId: text('school_id').notNull(),
  version: integer('version').notNull(),
  snapshotJson: text('snapshot_json').notNull(),
  pdfFileId: text('pdf_file_id'),
  docxFileId: text('docx_file_id'),
  status: text('status').notNull(),
  amendmentReason: text('amendment_reason').default(''),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull(),
});

// ============================================================================
// SUBSCRIPTION NOTIFICATIONS & LIFECYCLE LOGS
// ============================================================================
export const subscriptionNotifications = pgTable(
  'subscription_notifications',
  {
    id: text('id').primaryKey(),
    subscriptionId: text('subscription_id').notNull(),
    schoolId: text('school_id'),
    schoolName: text('school_name').default(''),
    recipientEmail: text('recipient_email').notNull(),
    ruleKey: text('rule_key').notNull(),
    scheduledDate: text('scheduled_date').notNull(),
    language: text('language').notNull().default('bilingual'),
    subject: text('subject').notNull(),
    messageBody: text('message_body').notNull(),
    status: text('status').notNull().default('pending'),
    attemptCount: integer('attempt_count').notNull().default(1),
    maxAttempts: integer('max_attempts').notNull().default(3),
    lastAttemptAt: text('last_attempt_at'),
    errorDetails: text('error_details').default(''),
    nextRetryAt: text('next_retry_at'),
    sentAt: text('sent_at'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [uniqueIndex('uq_sub_notif_idemp').on(t.subscriptionId, t.ruleKey, t.scheduledDate)]
);

// ============================================================================
// KRR GLOBAL DEVELOPER API MARKETPLACE, LICENSING, KEYS, METERING & WEBHOOKS
// ============================================================================
export const developerAccounts = pgTable('developer_accounts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().unique(),
  schoolId: text('school_id'),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  companyName: text('company_name').default('Independent Developer'),
  websiteUrl: text('website_url').default(''),
  verificationStatus: text('verification_status').notNull().default('verified'),
  status: text('status').notNull().default('active'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const developerApps = pgTable('developer_apps', {
  id: text('id').primaryKey(),
  developerId: text('developer_id').notNull(),
  appName: text('app_name').notNull(),
  description: text('description').default(''),
  environment: text('environment').notNull().default('sandbox'),
  targetSchoolId: text('target_school_id'),
  callbackUrl: text('callback_url').default(''),
  ipAllowlistJson: text('ip_allowlist_json').notNull().default('[]'),
  status: text('status').notNull().default('active'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const apiProducts = pgTable('api_products', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  frName: text('fr_name').notNull().default(''),
  description: text('description').notNull().default(''),
  frDescription: text('fr_description').notNull().default(''),
  endpointPattern: text('endpoint_pattern').notNull(),
  requiredScopesJson: text('required_scopes_json').notNull().default('[]'),
  category: text('category').notNull(),
  isActive: integer('is_active').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(1),
  createdAt: text('created_at').notNull(),
});

export const apiPlans = pgTable('api_plans', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  frName: text('fr_name').notNull().default(''),
  description: text('description').notNull().default(''),
  frDescription: text('fr_description').notNull().default(''),
  monthlyPrice: doublePrecision('monthly_price').notNull().default(0),
  annualPrice: doublePrecision('annual_price').notNull().default(0),
  currency: text('currency').notNull().default('XAF'),
  monthlyQuota: integer('monthly_quota').notNull().default(25000),
  rateLimitPerMin: integer('rate_limit_per_min').notNull().default(60),
  burstLimit: integer('burst_limit').notNull().default(60),
  maxApiKeys: integer('max_api_keys').notNull().default(2),
  ipAllowlistEnabled: integer('ip_allowlist_enabled').notNull().default(0),
  openapiAccess: integer('openapi_access').notNull().default(0),
  multiTenantAccess: integer('multi_tenant_access').notNull().default(0),
  prioritySupport: integer('priority_support').notNull().default(0),
  includedProductsJson: text('included_products_json').notNull().default('[]'),
  includedScopesJson: text('included_scopes_json').notNull().default('[]'),
  requiresApproval: integer('requires_approval').notNull().default(0),
  isActive: integer('is_active').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(1),
  createdAt: text('created_at').notNull(),
});

export const apiLicenses = pgTable('api_licenses', {
  id: text('id').primaryKey(),
  developerId: text('developer_id').notNull(),
  appId: text('app_id').notNull(),
  planId: text('plan_id').notNull(),
  billingCycle: text('billing_cycle').notNull().default('monthly'),
  amount: doublePrecision('amount').notNull().default(0),
  currency: text('currency').notNull().default('XAF'),
  paymentMethodCode: text('payment_method_code').default('momo'),
  transactionRef: text('transaction_ref').default(''),
  payerPhone: text('payer_phone').default(''),
  status: text('status').notNull().default('pending_approval'),
  monthlyQuota: integer('monthly_quota').notNull().default(25000),
  quotaUsed: integer('quota_used').notNull().default(0),
  quotaResetMonth: text('quota_reset_month').default(''),
  rateLimitPerMin: integer('rate_limit_per_min').notNull().default(60),
  burstLimit: integer('burst_limit').notNull().default(60),
  maxApiKeys: integer('max_api_keys').notNull().default(2),
  ipAllowlistEnabled: integer('ip_allowlist_enabled').notNull().default(0),
  openapiAccess: integer('openapi_access').notNull().default(0),
  multiTenantAccess: integer('multi_tenant_access').notNull().default(0),
  prioritySupport: integer('priority_support').notNull().default(0),
  allowedProductsJson: text('allowed_products_json').notNull().default('[]'),
  allowedScopesJson: text('allowed_scopes_json').notNull().default('[]'),
  verifiedBy: text('verified_by'),
  startsAt: text('starts_at'),
  expiresAt: text('expires_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const apiKeys = pgTable('api_keys', {
  id: text('id').primaryKey(),
  appId: text('app_id').notNull(),
  licenseId: text('license_id').notNull(),
  developerId: text('developer_id').notNull(),
  environment: text('environment').notNull().default('test'),
  label: text('label').notNull().default('Primary Key'),
  keyPrefix: text('key_prefix').notNull(),
  keyHash: text('key_hash').notNull().unique(),
  scopesJson: text('scopes_json').notNull().default('[]'),
  status: text('status').notNull().default('active'),
  expiresAt: text('expires_at'),
  lastUsedAt: text('last_used_at'),
  revokedAt: text('revoked_at'),
  createdAt: text('created_at').notNull(),
});

export const apiUsageLogs = pgTable(
  'api_usage_logs',
  {
    id: text('id').primaryKey(),
    apiKeyId: text('api_key_id').notNull(),
    licenseId: text('license_id').notNull(),
    developerId: text('developer_id').notNull(),
    appId: text('app_id').notNull(),
    schoolId: text('school_id'),
    endpoint: text('endpoint').notNull(),
    method: text('method').notNull(),
    statusCode: integer('status_code').notNull(),
    latencyMs: integer('latency_ms').notNull().default(0),
    requestIp: text('request_ip').default(''),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_api_usage_dev').on(t.developerId, t.createdAt)]
);

export const apiWebhooks = pgTable('api_webhooks', {
  id: text('id').primaryKey(),
  appId: text('app_id').notNull(),
  endpointUrl: text('endpoint_url').notNull(),
  eventsJson: text('events_json').notNull().default('[]'),
  secretHash: text('secret_hash').notNull(),
  secretPreview: text('secret_preview').notNull().default(''),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const apiWebhookDeliveries = pgTable('api_webhook_deliveries', {
  id: text('id').primaryKey(),
  webhookId: text('webhook_id').notNull(),
  eventType: text('event_type').notNull(),
  payloadJson: text('payload_json').notNull(),
  signatureHeader: text('signature_header').notNull().default(''),
  responseStatus: integer('response_status'),
  responseBody: text('response_body').default(''),
  attemptCount: integer('attempt_count').notNull().default(1),
  status: text('status').notNull().default('pending'),
  deliveredAt: text('delivered_at'),
  createdAt: text('created_at').notNull(),
});

// ============================================================================
// WHATSAPP CLOUD API COMMUNICATION & GEMINI AI ASSISTANT TABLES
// ============================================================================

export const whatsappConfig = pgTable('whatsapp_config', {
  id: text('id').primaryKey(),
  isEnabled: integer('is_enabled').notNull().default(0),
  phoneNumberId: text('phone_number_id').notNull().default(''),
  wabaId: text('waba_id').notNull().default(''),
  metaAppId: text('meta_app_id').notNull().default(''),
  encryptedAccessToken: text('encrypted_access_token').notNull().default(''),
  encryptedAppSecret: text('encrypted_app_secret').notNull().default(''),
  encryptedWebhookVerifyToken: text('encrypted_webhook_verify_token').notNull().default(''),
  apiVersion: text('api_version').notNull().default('v22.0'),
  defaultSenderName: text('default_sender_name').notNull().default('KRR Global'),
  businessDisplayName: text('business_display_name').notNull().default('KRR Global School Management'),
  defaultCountryCode: text('default_country_code').notNull().default('+237'),
  connectionStatus: text('connection_status').notNull().default('not_configured'),
  verifiedPhoneDisplay: text('verified_phone_display').notNull().default(''),
  verifiedBusinessName: text('verified_business_name').notNull().default(''),
  qualityRating: text('quality_rating').notNull().default(''),
  lastVerifiedAt: text('last_verified_at'),
  lastError: text('last_error').notNull().default(''),
  maxRetries: integer('max_retries').notNull().default(3),
  retryIntervalSeconds: integer('retry_interval_seconds').notNull().default(120),
  dailySendLimit: integer('daily_send_limit').notNull().default(2000),
  updatedBy: text('updated_by').notNull().default('system'),
  updatedAt: text('updated_at').notNull(),
});

export const whatsappAiConfig = pgTable('whatsapp_ai_config', {
  id: text('id').primaryKey(),
  isEnabled: integer('is_enabled').notNull().default(0),
  model: text('model').notNull().default('gemini-helium'),
  thinkingLevel: text('thinking_level').notNull().default('low'),
  assistantName: text('assistant_name').notNull().default('KRR Global Assistant'),
  assistantDescription: text('assistant_description').notNull().default('Official WhatsApp support and guidance assistant for KRR Global.'),
  systemInstructions: text('system_instructions').notNull().default(''),
  responseLanguage: text('response_language').notNull().default('auto'),
  responseStyle: text('response_style').notNull().default('professional'),
  responseLength: text('response_length').notNull().default('concise'),
  operatingHoursEnabled: integer('operating_hours_enabled').notNull().default(0),
  operatingDaysJson: text('operating_days_json').notNull().default('[1,2,3,4,5,6]'),
  operatingStartHour: integer('operating_start_hour').notNull().default(7),
  operatingEndHour: integer('operating_end_hour').notNull().default(20),
  timezone: text('timezone').notNull().default('Africa/Douala'),
  welcomeMessageEn: text('welcome_message_en').notNull().default(''),
  welcomeMessageFr: text('welcome_message_fr').notNull().default(''),
  fallbackMessageEn: text('fallback_message_en').notNull().default(''),
  fallbackMessageFr: text('fallback_message_fr').notNull().default(''),
  offHoursMessageEn: text('off_hours_message_en').notNull().default(''),
  offHoursMessageFr: text('off_hours_message_fr').notNull().default(''),
  escalationKeywordsJson: text('escalation_keywords_json').notNull().default('[]'),
  escalationContactName: text('escalation_contact_name').notNull().default('KRR Global Support Desk'),
  escalationContactPhone: text('escalation_contact_phone').notNull().default(''),
  escalationContactEmail: text('escalation_contact_email').notNull().default('kreboya603@gmail.com'),
  maxHistoryTurns: integer('max_history_turns').notNull().default(6),
  lastTestedAt: text('last_tested_at'),
  lastTestStatus: text('last_test_status').notNull().default('untested'),
  lastTestError: text('last_test_error').notNull().default(''),
  updatedBy: text('updated_by').notNull().default('system'),
  updatedAt: text('updated_at').notNull(),
});

export const whatsappKnowledgeBase = pgTable(
  'whatsapp_knowledge_base',
  {
    id: text('id').primaryKey(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    content: text('content').notNull(),
    keywordsJson: text('keywords_json').notNull().default('[]'),
    language: text('language').notNull().default('both'),
    isPublished: integer('is_published').notNull().default(1),
    priority: integer('priority').notNull().default(10),
    updatedBy: text('updated_by').notNull().default('system'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_wa_kb_cat_pub').on(t.category, t.isPublished)]
);

export const whatsappTemplates = pgTable(
  'whatsapp_templates',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull().default('global'),
    name: text('name').notNull(),
    language: text('language').notNull().default('en'),
    category: text('category').notNull().default('UTILITY'),
    source: text('source').notNull().default('local'),
    metaTemplateId: text('meta_template_id').default(''),
    metaStatus: text('meta_status').notNull().default('local_only'),
    headerText: text('header_text').default(''),
    bodyText: text('body_text').notNull(),
    footerText: text('footer_text').default(''),
    variablesJson: text('variables_json').notNull().default('[]'),
    eventKey: text('event_key').default(''),
    isEnabled: integer('is_enabled').notNull().default(1),
    lastSyncedAt: text('last_synced_at'),
    createdBy: text('created_by').notNull().default('system'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_wa_tpl_school').on(t.schoolId, t.isEnabled)]
);

export const whatsappNotificationRules = pgTable('whatsapp_notification_rules', {
  id: text('id').primaryKey(),
  eventKey: text('event_key').notNull().unique(),
  eventLabel: text('event_label').notNull(),
  description: text('description').notNull().default(''),
  isEnabled: integer('is_enabled').notNull().default(0),
  recipientRolesJson: text('recipient_roles_json').notNull().default('[]'),
  templateId: text('template_id').default(''),
  fallbackTextEn: text('fallback_text_en').notNull().default(''),
  fallbackTextFr: text('fallback_text_fr').notNull().default(''),
  updatedBy: text('updated_by').notNull().default('system'),
  updatedAt: text('updated_at').notNull(),
});

export const whatsappSchoolPermissions = pgTable('whatsapp_school_permissions', {
  schoolId: text('school_id').primaryKey(),
  isEnabled: integer('is_enabled').notNull().default(1),
  allowBulk: integer('allow_bulk').notNull().default(1),
  allowScheduled: integer('allow_scheduled').notNull().default(1),
  allowDocuments: integer('allow_documents').notNull().default(1),
  allowedRolesJson: text('allowed_roles_json').notNull().default('["super_admin","school_admin","principal","vice_principal","bursar","school_secretary"]'),
  dailyLimit: integer('daily_limit').notNull().default(500),
  sentTodayCount: integer('sent_today_count').notNull().default(0),
  sentTodayDate: text('sent_today_date').notNull().default(''),
  schoolNotificationsJson: text('school_notifications_json').notNull().default('{}'),
  updatedBy: text('updated_by').notNull().default('system'),
  updatedAt: text('updated_at').notNull(),
});

export const whatsappRecipientGroups = pgTable(
  'whatsapp_recipient_groups',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    filterRolesJson: text('filter_roles_json').notNull().default('[]'),
    filterClassIdsJson: text('filter_class_ids_json').notNull().default('[]'),
    filterDepartmentIdsJson: text('filter_department_ids_json').notNull().default('[]'),
    memberIdsJson: text('member_ids_json').notNull().default('[]'),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_wa_groups_school').on(t.schoolId)]
);

export const whatsappCampaigns = pgTable(
  'whatsapp_campaigns',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    title: text('title').notNull(),
    category: text('category').notNull().default('announcement'),
    notificationEventKey: text('notification_event_key').default(''),
    targetMode: text('target_mode').notNull().default('roles'),
    targetFilterJson: text('target_filter_json').notNull().default('{}'),
    templateId: text('template_id').default(''),
    messageBody: text('message_body').notNull(),
    documentUrl: text('document_url').default(''),
    documentName: text('document_name').default(''),
    documentMimeType: text('document_mime_type').default(''),
    status: text('status').notNull().default('queued'),
    scheduledAt: text('scheduled_at'),
    totalRecipients: integer('total_recipients').notNull().default(0),
    acceptedCount: integer('accepted_count').notNull().default(0),
    deliveredCount: integer('delivered_count').notNull().default(0),
    readCount: integer('read_count').notNull().default(0),
    failedCount: integer('failed_count').notNull().default(0),
    skippedCount: integer('skipped_count').notNull().default(0),
    createdByUserId: text('created_by_user_id').notNull(),
    createdByName: text('created_by_name').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_wa_camp_school_status').on(t.schoolId, t.status, t.createdAt)]
);

export const whatsappMessages = pgTable(
  'whatsapp_messages',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull().default('global'),
    campaignId: text('campaign_id'),
    conversationId: text('conversation_id'),
    direction: text('direction').notNull().default('outbound'),
    category: text('category').notNull().default('announcement'),
    notificationEventKey: text('notification_event_key').default(''),
    recipientUserId: text('recipient_user_id'),
    recipientRole: text('recipient_role').default(''),
    recipientName: text('recipient_name').default(''),
    recipientPhone: text('recipient_phone').notNull(),
    messageType: text('message_type').notNull().default('text'),
    templateName: text('template_name').default(''),
    templateLanguage: text('template_language').default('en'),
    templateVarsJson: text('template_vars_json').default('[]'),
    bodyText: text('body_text').notNull().default(''),
    documentUrl: text('document_url').default(''),
    documentName: text('document_name').default(''),
    metaMessageId: text('meta_message_id'),
    idempotencyKey: text('idempotency_key'),
    status: text('status').notNull().default('queued'),
    failureCode: text('failure_code').default(''),
    failureReason: text('failure_reason').default(''),
    attemptCount: integer('attempt_count').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    nextRetryAt: text('next_retry_at'),
    scheduledAt: text('scheduled_at'),
    acceptedAt: text('accepted_at'),
    sentAt: text('sent_at'),
    deliveredAt: text('delivered_at'),
    readAt: text('read_at'),
    failedAt: text('failed_at'),
    aiGenerated: integer('ai_generated').notNull().default(0),
    modelUsed: text('model_used').default(''),
    createdByUserId: text('created_by_user_id').default('system'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_wa_msg_school_created').on(t.schoolId, t.createdAt),
    index('idx_wa_msg_status_retry').on(t.status, t.nextRetryAt),
    index('idx_wa_msg_meta_id').on(t.metaMessageId),
    index('idx_wa_msg_conv').on(t.conversationId, t.createdAt),
  ]
);

export const whatsappDeliveryEvents = pgTable(
  'whatsapp_delivery_events',
  {
    id: text('id').primaryKey(),
    metaEventKey: text('meta_event_key').notNull().unique(),
    metaMessageId: text('meta_message_id').notNull(),
    messageId: text('message_id'),
    schoolId: text('school_id').default('global'),
    eventType: text('event_type').notNull(),
    status: text('status').notNull(),
    rawPayloadJson: text('raw_payload_json').notNull(),
    errorCode: text('error_code').default(''),
    errorMessage: text('error_message').default(''),
    eventTimestamp: text('event_timestamp').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_wa_del_msg').on(t.metaMessageId)]
);

export const whatsappConversations = pgTable(
  'whatsapp_conversations',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id'),
    contactPhone: text('contact_phone').notNull(),
    contactName: text('contact_name').notNull().default(''),
    linkedUserId: text('linked_user_id'),
    linkedRole: text('linked_role').default(''),
    language: text('language').notNull().default('en'),
    status: text('status').notNull().default('ai_active'),
    assignedUserId: text('assigned_user_id'),
    assignedUserName: text('assigned_user_name').default(''),
    lastMessageAt: text('last_message_at').notNull(),
    lastInboundAt: text('last_inbound_at'),
    lastMessagePreview: text('last_message_preview').default(''),
    unreadCount: integer('unread_count').notNull().default(0),
    escalationReason: text('escalation_reason').default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_wa_conv_phone').on(t.contactPhone), index('idx_wa_conv_status').on(t.status, t.lastMessageAt)]
);

export const whatsappSupportTickets = pgTable(
  'whatsapp_support_tickets',
  {
    id: text('id').primaryKey(),
    ticketNumber: text('ticket_number').notNull().unique(),
    conversationId: text('conversation_id').notNull(),
    schoolId: text('school_id'),
    contactPhone: text('contact_phone').notNull(),
    contactName: text('contact_name').default(''),
    subject: text('subject').notNull(),
    summary: text('summary').notNull().default(''),
    priority: text('priority').notNull().default('normal'),
    status: text('status').notNull().default('open'),
    assignedUserId: text('assigned_user_id'),
    assignedUserName: text('assigned_user_name').default(''),
    resolutionNote: text('resolution_note').default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    resolvedAt: text('resolved_at'),
  },
  (t) => [index('idx_wa_tkt_status').on(t.status, t.createdAt)]
);

export const whatsappConsents = pgTable(
  'whatsapp_consents',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull().default('global'),
    phoneE164: text('phone_e164').notNull(),
    userId: text('user_id'),
    role: text('role').default(''),
    displayName: text('display_name').default(''),
    consentStatus: text('consent_status').notNull().default('opted_in'),
    source: text('source').notNull().default('admin'),
    optedInAt: text('opted_in_at'),
    optedOutAt: text('opted_out_at'),
    optOutReason: text('opt_out_reason').default(''),
    updatedBy: text('updated_by').default('system'),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_wa_consent_school_phone').on(t.schoolId, t.phoneE164)]
);

export const whatsappAiLogs = pgTable(
  'whatsapp_ai_logs',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id'),
    schoolId: text('school_id'),
    contactPhone: text('contact_phone').notNull(),
    inboundText: text('inbound_text').notNull(),
    replyText: text('reply_text').default(''),
    knowledgeBaseIdsJson: text('knowledge_base_ids_json').notNull().default('[]'),
    escalated: integer('escalated').notNull().default(0),
    modelUsed: text('model_used').default(''),
    latencyMs: integer('latency_ms').notNull().default(0),
    status: text('status').notNull(),
    errorMessage: text('error_message').default(''),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_wa_ai_log_created').on(t.createdAt)]
);

export const whatsappWebhookEvents = pgTable('whatsapp_webhook_events', {
  id: text('id').primaryKey(),
  eventDedupKey: text('event_dedup_key').notNull().unique(),
  eventType: text('event_type').notNull(),
  phoneNumberId: text('phone_number_id').default(''),
  signatureValid: integer('signature_valid').notNull().default(0),
  payloadJson: text('payload_json').notNull(),
  processed: integer('processed').notNull().default(0),
  processingError: text('processing_error').default(''),
  receivedAt: text('received_at').notNull(),
  processedAt: text('processed_at'),
});

export const whatsappAuditLogs = pgTable(
  'whatsapp_audit_logs',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').default('global'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    actorUserId: text('actor_user_id').notNull(),
    actorEmail: text('actor_email').notNull(),
    actorRole: text('actor_role').notNull(),
    details: text('details').notNull(),
    metadataJson: text('metadata_json').default('{}'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_wa_audit_school_created').on(t.schoolId, t.createdAt)]
);

// =========================================================================
// NURSERY, PRIMARY & SECONDARY EDUCATION LEVEL ARCHITECTURE
// =========================================================================

export const educationLevels = pgTable('education_levels', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  nameFr: text('name_fr').notNull().default(''),
  description: text('description').default(''),
  assessmentMode: text('assessment_mode').notNull().default('continuous_and_exam'),
  defaultNamingConvention: text('default_naming_convention').default(''),
  ageRangeMin: integer('age_range_min').default(3),
  ageRangeMax: integer('age_range_max').default(18),
  admissionRequirementsJson: text('admission_requirements_json').notNull().default('[]'),
  gradingPolicyJson: text('grading_policy_json').notNull().default('{}'),
  attendancePolicyJson: text('attendance_policy_json').notNull().default('{}'),
  timetablePolicyJson: text('timetable_policy_json').notNull().default('{}'),
  promotionPolicyJson: text('promotion_policy_json').notNull().default('{}'),
  reportCardPolicyJson: text('report_card_policy_json').notNull().default('{}'),
  languagePolicyJson: text('language_policy_json').notNull().default('{}'),
  isActive: integer('is_active').notNull().default(1),
  isSystem: integer('is_system').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const schoolEducationLevels = pgTable(
  'school_education_levels',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    educationLevelId: text('education_level_id').notNull(),
    educationLevelCode: text('education_level_code').notNull(),
    isEnabled: integer('is_enabled').notNull().default(1),
    namingConvention: text('naming_convention').default(''),
    reportLanguageMode: text('report_language_mode').notNull().default('bilingual'),
    assessmentConfigJson: text('assessment_config_json').notNull().default('{}'),
    gradingConfigJson: text('grading_config_json').notNull().default('{}'),
    promotionConfigJson: text('promotion_config_json').notNull().default('{}'),
    admissionRequirementsJson: text('admission_requirements_json').notNull().default('[]'),
    attendanceConfigJson: text('attendance_config_json').notNull().default('{}'),
    timetableConfigJson: text('timetable_config_json').notNull().default('{}'),
    feePolicyJson: text('fee_policy_json').notNull().default('{}'),
    studentPortalEnabled: integer('student_portal_enabled').notNull().default(1),
    parentPortalEnabled: integer('parent_portal_enabled').notNull().default(1),
    moduleFlagsJson: text('module_flags_json').notNull().default('{}'),
    updatedBy: text('updated_by').default('system'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('idx_sel_school_code').on(t.schoolId, t.educationLevelCode)]
);

export const nurseryLearningAreas = pgTable(
  'nursery_learning_areas',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull().default('global'),
    code: text('code').notNull(),
    name: text('name').notNull(),
    nameFr: text('name_fr').notNull().default(''),
    category: text('category').notNull().default('development'),
    description: text('description').default(''),
    isActive: integer('is_active').notNull().default(1),
    sortOrder: integer('sort_order').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('idx_nla_school_code').on(t.schoolId, t.code)]
);

export const nurseryAssessmentScales = pgTable(
  'nursery_assessment_scales',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull().default('global'),
    code: text('code').notNull(),
    label: text('label').notNull(),
    labelFr: text('label_fr').notNull().default(''),
    description: text('description').default(''),
    colorHex: text('color_hex').notNull().default('#2563eb'),
    rankOrder: integer('rank_order').notNull().default(1),
    isActive: integer('is_active').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [uniqueIndex('idx_nas_school_code').on(t.schoolId, t.code)]
);

export const nurseryAssessments = pgTable(
  'nursery_assessments',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    studentId: text('student_id').notNull(),
    classLevelId: text('class_level_id').notNull(),
    classSectionId: text('class_section_id').default(''),
    academicYearId: text('academic_year_id').notNull(),
    periodId: text('period_id').notNull(),
    learningAreaId: text('learning_area_id').notNull(),
    scaleCode: text('scale_code').notNull(),
    scaleLabel: text('scale_label').notNull(),
    teacherComment: text('teacher_comment').default(''),
    headTeacherComment: text('head_teacher_comment').default(''),
    status: text('status').notNull().default('draft'),
    recordedBy: text('recorded_by').notNull(),
    approvedBy: text('approved_by'),
    approvedAt: text('approved_at'),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('idx_na_unique').on(t.schoolId, t.studentId, t.learningAreaId, t.academicYearId, t.periodId),
    index('idx_na_school_period').on(t.schoolId, t.academicYearId, t.periodId),
  ]
);

export const nurseryReportCards = pgTable(
  'nursery_report_cards',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    reportNumber: text('report_number').notNull().unique(),
    verificationCode: text('verification_code').notNull().unique(),
    studentId: text('student_id').notNull(),
    classLevelId: text('class_level_id').notNull(),
    classSectionId: text('class_section_id').default(''),
    academicYearId: text('academic_year_id').notNull(),
    periodId: text('period_id').notNull(),
    languageMode: text('language_mode').notNull().default('bilingual'),
    itemsJson: text('items_json').notNull().default('[]'),
    attendanceSummaryJson: text('attendance_summary_json').notNull().default('{}'),
    teacherComment: text('teacher_comment').default(''),
    headTeacherComment: text('head_teacher_comment').default(''),
    teacherName: text('teacher_name').default(''),
    headTeacherName: text('head_teacher_name').default(''),
    teacherSignatureUrl: text('teacher_signature_url').default(''),
    headTeacherSignatureUrl: text('head_teacher_signature_url').default(''),
    issuedAt: text('issued_at').notNull(),
    status: text('status').notNull().default('issued'),
    createdBy: text('created_by').notNull(),
    approvedBy: text('approved_by'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_nrc_school_student').on(t.schoolId, t.studentId, t.academicYearId)]
);

export const studentAuthorizedPickups = pgTable(
  'student_authorized_pickups',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    studentId: text('student_id').notNull(),
    fullName: text('full_name').notNull(),
    relationship: text('relationship').notNull(),
    phone: text('phone').notNull(),
    idType: text('id_type').default('National ID'),
    idNumberMasked: text('id_number_masked').default(''),
    isActive: integer('is_active').notNull().default(1),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_sap_school_student').on(t.schoolId, t.studentId)]
);

export const studentCheckins = pgTable(
  'student_checkins',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    studentId: text('student_id').notNull(),
    educationLevelCode: text('education_level_code').notNull().default('nursery'),
    checkDate: text('check_date').notNull(),
    checkInTime: text('check_in_time'),
    checkInBy: text('check_in_by').default(''),
    droppedOffBy: text('dropped_off_by').default(''),
    checkOutTime: text('check_out_time'),
    checkOutBy: text('check_out_by').default(''),
    collectedByName: text('collected_by_name').default(''),
    collectedByRelationship: text('collected_by_relationship').default(''),
    idVerified: integer('id_verified').notNull().default(0),
    authorizedPersonId: text('authorized_person_id'),
    notes: text('notes').default(''),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_sci_school_date').on(t.schoolId, t.checkDate, t.studentId)]
);

export const primaryAssessments = pgTable(
  'primary_assessments',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    studentId: text('student_id').notNull(),
    subjectId: text('subject_id').notNull(),
    classLevelId: text('class_level_id').notNull(),
    classSectionId: text('class_section_id').default(''),
    academicYearId: text('academic_year_id').notNull(),
    periodId: text('period_id').notNull(),
    assessmentType: text('assessment_type').notNull().default('ca'),
    title: text('title').notNull(),
    score: doublePrecision('score').notNull().default(0),
    maxScore: doublePrecision('max_score').notNull().default(20),
    weightPct: doublePrecision('weight_pct').notNull().default(10),
    teacherRemarks: text('teacher_remarks').default(''),
    status: text('status').notNull().default('draft'),
    recordedBy: text('recorded_by').notNull(),
    approvedBy: text('approved_by'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_pa_school_student_period').on(t.schoolId, t.studentId, t.academicYearId, t.periodId)]
);

export const primaryReportCards = pgTable(
  'primary_report_cards',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    reportNumber: text('report_number').notNull().unique(),
    verificationCode: text('verification_code').notNull().unique(),
    studentId: text('student_id').notNull(),
    classLevelId: text('class_level_id').notNull(),
    classSectionId: text('class_section_id').default(''),
    academicYearId: text('academic_year_id').notNull(),
    periodId: text('period_id').notNull(),
    languageMode: text('language_mode').notNull().default('bilingual'),
    subjectsJson: text('subjects_json').notNull().default('[]'),
    totalScore: doublePrecision('total_score').notNull().default(0),
    maxPossibleScore: doublePrecision('max_possible_score').notNull().default(0),
    averageScore: doublePrecision('average_score').notNull().default(0),
    averageOutOf: doublePrecision('average_out_of').notNull().default(20),
    gradeLabel: text('grade_label').default(''),
    classPosition: integer('class_position'),
    classSize: integer('class_size'),
    conduct: text('conduct').default('Good'),
    attendanceSummaryJson: text('attendance_summary_json').notNull().default('{}'),
    teacherComment: text('teacher_comment').default(''),
    headTeacherComment: text('head_teacher_comment').default(''),
    promotionDecision: text('promotion_decision').default('pending'),
    teacherName: text('teacher_name').default(''),
    headTeacherName: text('head_teacher_name').default(''),
    issuedAt: text('issued_at').notNull(),
    status: text('status').notNull().default('issued'),
    createdBy: text('created_by').notNull(),
    approvedBy: text('approved_by'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_prc_school_student').on(t.schoolId, t.studentId, t.academicYearId)]
);

export const studentPromotions = pgTable(
  'student_promotions',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    studentId: text('student_id').notNull(),
    educationLevelCode: text('education_level_code').notNull(),
    fromAcademicYearId: text('from_academic_year_id').notNull(),
    toAcademicYearId: text('to_academic_year_id').default(''),
    fromClassLevelId: text('from_class_level_id').notNull(),
    toClassLevelId: text('to_class_level_id').default(''),
    fromSectionId: text('from_section_id').default(''),
    toSectionId: text('to_section_id').default(''),
    decision: text('decision').notNull().default('promoted'),
    averageScore: doublePrecision('average_score'),
    attendanceRate: doublePrecision('attendance_rate'),
    reason: text('reason').default(''),
    status: text('status').notNull().default('pending'),
    requestedBy: text('requested_by').notNull(),
    approvedBy: text('approved_by'),
    approvedAt: text('approved_at'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_sp_school_student').on(t.schoolId, t.studentId, t.status)]
);

export const educationLevelRoleScopes = pgTable(
  'education_level_role_scopes',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    roleCode: text('role_code').notNull(),
    userId: text('user_id').default(''),
    educationLevelCode: text('education_level_code').notNull(),
    allowedClassIdsJson: text('allowed_class_ids_json').notNull().default('[]'),
    allowedDepartmentIdsJson: text('allowed_department_ids_json').notNull().default('[]'),
    canViewMedical: integer('can_view_medical').notNull().default(0),
    updatedBy: text('updated_by').default('system'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_elrs_school_role').on(t.schoolId, t.roleCode, t.userId)]
);

export const teacherAllocations = pgTable(
  'teacher_allocations',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    staffId: text('staff_id').notNull(),
    userId: text('user_id').default(''),
    educationLevelCode: text('education_level_code').notNull().default('secondary'),
    academicYearId: text('academic_year_id').notNull(),
    periodId: text('period_id').default('ALL'),
    classLevelId: text('class_level_id').notNull(),
    classSectionId: text('class_section_id').default(''),
    subjectId: text('subject_id').default(''),
    learningAreaId: text('learning_area_id').default(''),
    isClassTeacher: integer('is_class_teacher').notNull().default(0),
    weeklyHours: doublePrecision('weekly_hours').notNull().default(0),
    status: text('status').notNull().default('active'),
    assignedBy: text('assigned_by').default('system'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_ta_school_staff').on(t.schoolId, t.staffId, t.status),
    index('idx_ta_school_class').on(t.schoolId, t.classLevelId, t.academicYearId),
  ]
);

export const teacherStudentAssignments = pgTable(
  'teacher_student_assignments',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    staffId: text('staff_id').notNull(),
    userId: text('user_id').default(''),
    studentId: text('student_id').notNull(),
    allocationId: text('allocation_id').default(''),
    educationLevelCode: text('education_level_code').notNull().default('secondary'),
    academicYearId: text('academic_year_id').notNull(),
    periodId: text('period_id').default('ALL'),
    classLevelId: text('class_level_id').notNull(),
    classSectionId: text('class_section_id').default(''),
    subjectId: text('subject_id').default(''),
    learningAreaId: text('learning_area_id').default(''),
    assignmentRole: text('assignment_role').notNull().default('subject_teacher'),
    status: text('status').notNull().default('active'),
    notes: text('notes').default(''),
    assignedBy: text('assigned_by').default('system'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_tsa_school_staff').on(t.schoolId, t.staffId, t.status),
    index('idx_tsa_school_student').on(t.schoolId, t.studentId, t.status),
    uniqueIndex('uq_tsa_active_map').on(
      t.schoolId,
      t.staffId,
      t.studentId,
      t.academicYearId,
      t.subjectId,
      t.learningAreaId
    ),
  ]
);

export const marksReviewSubmissions = pgTable(
  'marks_review_submissions',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    allocationId: text('allocation_id').default(''),
    staffId: text('staff_id').notNull(),
    educationLevelCode: text('education_level_code').notNull().default('secondary'),
    academicYearId: text('academic_year_id').notNull(),
    periodId: text('period_id').notNull(),
    classLevelId: text('class_level_id').notNull(),
    classSectionId: text('class_section_id').default(''),
    subjectId: text('subject_id').default(''),
    learningAreaId: text('learning_area_id').default(''),
    expectedStudents: integer('expected_students').notNull().default(0),
    gradedStudents: integer('graded_students').notNull().default(0),
    averageScore: doublePrecision('average_score'),
    status: text('status').notNull().default('draft'),
    teacherNotes: text('teacher_notes').default(''),
    reviewerNotes: text('reviewer_notes').default(''),
    submittedAt: text('submitted_at'),
    reviewedBy: text('reviewed_by'),
    reviewedAt: text('reviewed_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_mrs_school_period').on(t.schoolId, t.academicYearId, t.periodId, t.status)]
);

export const teacherProgressionSheets = pgTable(
  'teacher_progression_sheets',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    title: text('title').notNull(),
    description: text('description').default(''),
    academicYearId: text('academic_year_id').default(''),
    academicYearLabel: text('academic_year_label').default(''),
    termId: text('term_id').default(''),
    termLabel: text('term_label').default(''),
    department: text('department').default(''),
    classSectionId: text('class_section_id').default(''),
    classLabel: text('class_label').default(''),
    subjectId: text('subject_id').default(''),
    subjectName: text('subject_name').default(''),
    assignedTeacherIdsJson: text('assigned_teacher_ids_json').notNull().default('[]'),
    sourceMode: text('source_mode').notNull().default('template'),
    templateRowsJson: text('template_rows_json').notNull().default('[]'),
    fileId: text('file_id'),
    fileName: text('file_name').default(''),
    mimeType: text('mime_type').default(''),
    fileSize: integer('file_size').notNull().default(0),
    dueDate: text('due_date').default(''),
    status: text('status').notNull().default('draft'),
    createdByUserId: text('created_by_user_id').notNull(),
    createdByName: text('created_by_name').notNull().default(''),
    publishedAt: text('published_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_prog_sheets_school').on(t.schoolId, t.status, t.updatedAt)]
);

export const teacherProgressionSubmissions = pgTable(
  'teacher_progression_submissions',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    sheetId: text('sheet_id').notNull(),
    teacherUserId: text('teacher_user_id').notNull(),
    teacherStaffId: text('teacher_staff_id').default(''),
    teacherName: text('teacher_name').notNull().default(''),
    subjectId: text('subject_id').default(''),
    subjectName: text('subject_name').default(''),
    classLabel: text('class_label').default(''),
    downloadedAt: text('downloaded_at'),
    lessonsCompleted: integer('lessons_completed').notNull().default(0),
    lessonsPending: integer('lessons_pending').notNull().default(0),
    actualDatesNotes: text('actual_dates_notes').default(''),
    challenges: text('challenges').default(''),
    remarks: text('remarks').default(''),
    rowsProgressJson: text('rows_progress_json').notNull().default('[]'),
    teacherSignatureName: text('teacher_signature_name').default(''),
    attachmentFileId: text('attachment_file_id'),
    attachmentFileName: text('attachment_file_name').default(''),
    status: text('status').notNull().default('assigned'),
    submittedAt: text('submitted_at'),
    isLate: integer('is_late').notNull().default(0),
    reviewerUserId: text('reviewer_user_id'),
    reviewerName: text('reviewer_name').default(''),
    reviewerComment: text('reviewer_comment').default(''),
    reviewedAt: text('reviewed_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_prog_subs_school').on(t.schoolId, t.sheetId, t.status),
    index('idx_prog_subs_teacher').on(t.schoolId, t.teacherUserId),
  ]
);

export const honourRollAwards = pgTable(
  'honour_roll_awards',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    studentId: text('student_id').notNull(),
    studentName: text('student_name').notNull(),
    admissionNumber: text('admission_number').default(''),
    academicYearId: text('academic_year_id').default(''),
    academicYearLabel: text('academic_year_label').default(''),
    termId: text('term_id').default(''),
    termLabel: text('term_label').default(''),
    educationLevelCode: text('education_level_code').notNull(),
    classSectionId: text('class_section_id').default(''),
    classLabel: text('class_label').default(''),
    tradeSpecialization: text('trade_specialization').default(''),
    awardTier: text('award_tier').notNull(),
    awardTitle: text('award_title').notNull(),
    classRank: integer('class_rank'),
    classSize: integer('class_size'),
    divisionRank: integer('division_rank'),
    divisionSize: integer('division_size'),
    averageScore: doublePrecision('average_score').notNull().default(0),
    scaleMax: doublePrecision('scale_max').notNull().default(20),
    rankingPolicy: text('ranking_policy').notNull().default('competition_113'),
    certificateNumber: text('certificate_number').notNull().unique(),
    verificationCode: text('verification_code').notNull().unique(),
    status: text('status').notNull().default('draft'),
    signatoryName: text('signatory_name').default(''),
    signatoryTitle: text('signatory_title').default(''),
    signatorySignatureUrl: text('signatory_signature_url').default(''),
    schoolStampUrl: text('school_stamp_url').default(''),
    approvedBy: text('approved_by'),
    approvedAt: text('approved_at'),
    issuedAt: text('issued_at'),
    revokedBy: text('revoked_by'),
    revokedAt: text('revoked_at'),
    revokeReason: text('revoke_reason').default(''),
    reissuedFromId: text('reissued_from_id'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_honour_rolls_school').on(t.schoolId, t.educationLevelCode, t.termId, t.status),
    index('idx_honour_rolls_student').on(t.schoolId, t.studentId),
  ]
);

export const aiChatAttachments = pgTable(
  'ai_chat_attachments',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    sessionId: text('session_id').default(''),
    messageId: text('message_id').default(''),
    userId: text('user_id').notNull(),
    portalMode: text('portal_mode').notNull().default('student'),
    fileId: text('file_id').default(''),
    storageProvider: text('storage_provider').notNull().default('ephemeral'),
    originalFilename: text('original_filename').notNull(),
    mimeType: text('mime_type').notNull(),
    fileExtension: text('file_extension').default(''),
    fileSize: integer('file_size').notNull().default(0),
    checksumSha256: text('checksum_sha256').default(''),
    extractedText: text('extracted_text').default(''),
    extractionStatus: text('extraction_status').notNull().default('ready'),
    extractionNote: text('extraction_note').default(''),
    pageCount: integer('page_count').default(0),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_ai_attachments_owner').on(t.schoolId, t.userId, t.createdAt),
    index('idx_ai_attachments_session').on(t.sessionId),
  ]
);

export const mathAntibotChallenges = pgTable(
  'math_antibot_challenges',
  {
    id: text('id').primaryKey(),
    answerHash: text('answer_hash').notNull(),
    promptEn: text('prompt_en').notNull(),
    promptFr: text('prompt_fr').notNull(),
    purpose: text('purpose').notNull().default('general'),
    ipAddress: text('ip_address').default(''),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_math_challenges_exp').on(t.expiresAt)]
);

export const verificationOtps = pgTable(
  'verification_otps',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    schoolId: text('school_id').notNull(),
    channel: text('channel').notNull().default('email'),
    destination: text('destination').notNull(),
    codeHash: text('code_hash').notNull(),
    tokenHash: text('token_hash').default(''),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    resendCount: integer('resend_count').notNull().default(0),
    lastSentAt: text('last_sent_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_verif_otps_user').on(t.userId, t.channel, t.usedAt)]
);

export const parentVerificationHistory = pgTable(
  'parent_verification_history',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    userId: text('user_id').notNull(),
    eventType: text('event_type').notNull(),
    fromStatus: text('from_status').default(''),
    toStatus: text('to_status').notNull(),
    channel: text('channel').default(''),
    actorUserId: text('actor_user_id').default(''),
    actorName: text('actor_name').default(''),
    reason: text('reason').default(''),
    metadataJson: text('metadata_json').default('{}'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_parent_verif_hist_user').on(t.schoolId, t.userId, t.createdAt)]
);

export const paymentEvidence = pgTable(
  'payment_evidence',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    paymentId: text('payment_id').notNull(),
    fileId: text('file_id').default(''),
    storageProvider: text('storage_provider').notNull().default('supabase'),
    originalFilename: text('original_filename').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSize: integer('file_size').notNull().default(0),
    checksumSha256: text('checksum_sha256').default(''),
    uploadedByUserId: text('uploaded_by_user_id').notNull(),
    uploadedByName: text('uploaded_by_name').default(''),
    isActive: integer('is_active').notNull().default(1),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_payment_evidence_payment').on(t.schoolId, t.paymentId)]
);

export const paymentStatusHistory = pgTable(
  'payment_status_history',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').notNull(),
    paymentId: text('payment_id').notNull(),
    fromStatus: text('from_status').default(''),
    toStatus: text('to_status').notNull(),
    actorUserId: text('actor_user_id').notNull(),
    actorName: text('actor_name').default(''),
    actorRole: text('actor_role').default(''),
    reason: text('reason').default(''),
    internalNotes: text('internal_notes').default(''),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_payment_status_hist').on(t.schoolId, t.paymentId, t.createdAt)]
);
