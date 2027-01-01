import crypto from 'crypto';
import { dbQueryAll, dbQueryOne, dbExecute } from './db.ts';
import { writeAuditLog } from './security.ts';

export type RbacAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'reject'
  | 'export'
  | 'print'
  | 'upload'
  | 'download'
  | 'manage'
  | 'configure'
  | 'assign'
  | 'verify'
  | 'audit';

export const ALL_RBAC_ACTIONS: RbacAction[] = [
  'view', 'create', 'edit', 'delete', 'approve', 'reject',
  'export', 'print', 'upload', 'download', 'manage',
  'configure', 'assign', 'verify', 'audit',
];

export const PORTAL_REGISTRY = [
  'portal_super_admin',
  'portal_principal',
  'portal_vice_principal',
  'portal_bursar',
  'portal_secretary',
  'portal_discipline',
  'portal_security',
  'portal_hod',
  'portal_exam_officer',
  'portal_academic_coordinator',
  'portal_welfare',
  'portal_librarian',
  'portal_clinic',
  'portal_counselor',
  'portal_storekeeper',
  'portal_lab_technician',
  'portal_boarding_master',
  'portal_sports_master',
  'portal_transport_officer',
  'portal_cafeteria_manager',
  'portal_ict_admin',
  'portal_admin',
  'portal_teacher',
  'portal_staff',
  'portal_student',
  'portal_parent',
  'portal_developer',
] as const;

export type PortalId = (typeof PORTAL_REGISTRY)[number] | 'portal_fallback';

export interface PortalResolution {
  dutyPostCode: string;
  dutyPostName: string;
  assignedPortal: PortalId;
  routeSlug?: string;
  isPortalEnabled?: boolean;
  allowDirectLogin?: boolean;
  isFallback: boolean;
  recommendedTemplate: string;
  notice?: string;
}

export async function isPlatformSuperAdminEmail(email: string): Promise<boolean> {
  if (!email) return false;
  const row = await dbQueryOne<{ id: string }>(
    `SELECT id FROM platform_super_admins WHERE LOWER(email) = ? AND status = 'active'`,
    [email.trim().toLowerCase()]
  );
  return Boolean(row);
}

export async function resolveUserPermissions(
  schoolId: string,
  user: {
    email?: string;
    role: string;
    dutyPostCode: string;
    additionalRoles?: string[];
    customPermissions?: string[];
    deniedPermissions?: string[];
  }
): Promise<Record<string, Set<string>>> {
  const matrix: Record<string, Set<string>> = {};

  const isAllowlistedSuperAdmin = user.email ? await isPlatformSuperAdminEmail(user.email) : false;
  if (isAllowlistedSuperAdmin) {
    matrix['*'] = new Set(['*']);
    return matrix;
  }

  const roleCodes = Array.from(
    new Set([user.role, user.dutyPostCode, ...(user.additionalRoles || [])].filter(Boolean))
  );

  for (const code of roleCodes) {
    const roleRow = await dbQueryOne<{ id: string }>(
      'SELECT id FROM roles WHERE school_id = ? AND code = ? AND status = ?',
      [schoolId, code, 'active']
    );

    if (!roleRow) continue;

    const perms = await dbQueryAll<{ module_key: string; actions_json: string }>(
      'SELECT module_key, actions_json FROM role_permissions WHERE school_id = ? AND role_id = ?',
      [schoolId, roleRow.id]
    );

    for (const p of perms) {
      if (!matrix[p.module_key]) matrix[p.module_key] = new Set();
      let acts: string[] = [];
      try {
        const parsed = typeof p.actions_json === 'string' ? JSON.parse(p.actions_json || '[]') : p.actions_json;
        acts = Array.isArray(parsed) ? parsed : [];
      } catch {
        acts = [];
      }
      for (const a of acts) matrix[p.module_key].add(a);
    }
  }

  for (const grant of user.customPermissions || []) {
    const [mod, act] = grant.split(':');
    if (mod && act) {
      if (!matrix[mod]) matrix[mod] = new Set();
      matrix[mod].add(act);
    }
  }

  for (const deny of user.deniedPermissions || []) {
    const [mod, act] = deny.split(':');
    if (mod && act && matrix[mod]) {
      matrix[mod].delete(act);
    }
  }

  return matrix;
}

export function hasPermission(
  matrix: Record<string, Set<string>>,
  moduleKey: string,
  action: RbacAction | string
): boolean {
  if (matrix['*']?.has('*')) return true;
  if (matrix[moduleKey]?.has('*') || matrix[moduleKey]?.has('manage')) {
    if (action !== 'delete' && action !== 'audit') return true;
  }
  return Boolean(matrix[moduleKey]?.has(action));
}

export function serializePermissionMatrix(matrix: Record<string, Set<string>>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(matrix)) {
    out[k] = Array.from(v);
  }
  return out;
}

interface BuiltinDutyPostSpec {
  name: string;
  desc: string;
  scope: string;
  portal: PortalId;
  fallback: PortalId;
  slug: string;
  sortOrder: number;
  hierarchy: number;
  isSystem: number;
}

export const BUILTIN_DUTY_POST_MAP: Record<string, BuiltinDutyPostSpec> = {
  super_admin: { name: 'Super Administrator', desc: 'Platform and institutional master authority', scope: 'all', portal: 'portal_super_admin', fallback: 'portal_super_admin', slug: '/super-admin', sortOrder: 1, hierarchy: 100, isSystem: 1 },
  principal: { name: 'Principal', desc: 'Executive head of school operations, academic approvals, and oversight', scope: 'all', portal: 'portal_principal', fallback: 'portal_admin', slug: '/principal', sortOrder: 2, hierarchy: 90, isSystem: 1 },
  school_proprietor: { name: 'School Proprietor', desc: 'School owner and executive governance authority across campus operations', scope: 'all', portal: 'portal_principal', fallback: 'portal_admin', slug: '/proprietor', sortOrder: 2, hierarchy: 95, isSystem: 1 },
  head_teacher: { name: 'Head Teacher', desc: 'Executive head of Nursery & Primary operations, approvals, and staff', scope: 'all', portal: 'portal_principal', fallback: 'portal_admin', slug: '/head-teacher', sortOrder: 3, hierarchy: 85, isSystem: 1 },
  vice_principal: { name: 'Vice Principal', desc: 'Daily operations, timetables, attendance, user provisioning, and exam coordination', scope: 'academic', portal: 'portal_vice_principal', fallback: 'portal_admin', slug: '/vice-principal', sortOrder: 4, hierarchy: 80, isSystem: 1 },
  bursar: { name: 'Bursar', desc: 'Financial management, tuition billing, receipts, reversals, and cashbook', scope: 'finance', portal: 'portal_bursar', fallback: 'portal_admin', slug: '/bursar', sortOrder: 5, hierarchy: 70, isSystem: 1 },
  accountant: { name: 'Accountant', desc: 'Tuition ledger, payment reconciliation, financial reports, and receipts', scope: 'finance', portal: 'portal_bursar', fallback: 'portal_admin', slug: '/bursar', sortOrder: 5, hierarchy: 68, isSystem: 0 },
  school_secretary: { name: 'School Secretary', desc: 'Admissions intake, correspondence, registry, transfers, certificates, and exports', scope: 'registry', portal: 'portal_secretary', fallback: 'portal_admin', slug: '/secretary', sortOrder: 6, hierarchy: 65, isSystem: 1 },
  registrar: { name: 'Registrar', desc: 'Student records, admissions registry, official transcripts, and certificates', scope: 'registry', portal: 'portal_secretary', fallback: 'portal_admin', slug: '/secretary', sortOrder: 6, hierarchy: 65, isSystem: 0 },
  discipline_master: { name: 'Discipline Master', desc: 'Confidential disciplinary records, hearings, warnings, and suspension logs', scope: 'welfare', portal: 'portal_discipline', fallback: 'portal_admin', slug: '/discipline-master', sortOrder: 7, hierarchy: 62, isSystem: 1 },
  security_supervisor: { name: 'Security Supervisor', desc: 'Campus gates, visitor badges, vehicle logs, student pickup authorization', scope: 'security', portal: 'portal_security', fallback: 'portal_admin', slug: '/security', sortOrder: 8, hierarchy: 55, isSystem: 1 },
  hod: { name: 'Head of Department', desc: 'Departmental curriculum, lesson plan verification, and teacher supervision', scope: 'academic', portal: 'portal_hod', fallback: 'portal_admin', slug: '/hod', sortOrder: 9, hierarchy: 70, isSystem: 1 },
  exam_officer: { name: 'Examination Officer', desc: 'Examination schedules, hall seating, mark verification, and broadsheets', scope: 'academic', portal: 'portal_exam_officer', fallback: 'portal_admin', slug: '/exam-officer', sortOrder: 10, hierarchy: 70, isSystem: 1 },
  academic_coordinator: { name: 'Academic Coordinator', desc: 'Timetable coordination, syllabus tracking, and academic interventions', scope: 'academic', portal: 'portal_academic_coordinator', fallback: 'portal_admin', slug: '/academic-coordinator', sortOrder: 11, hierarchy: 72, isSystem: 1 },
  nursery_coordinator: { name: 'Nursery Coordinator', desc: 'Nursery curriculum, assessments, child welfare, and teaching supervision', scope: 'academic', portal: 'portal_academic_coordinator', fallback: 'portal_admin', slug: '/nursery-coordinator', sortOrder: 11, hierarchy: 70, isSystem: 1 },
  primary_coordinator: { name: 'Primary Coordinator', desc: 'Primary curriculum, assessments, syllabus tracking, and teacher supervision', scope: 'academic', portal: 'portal_academic_coordinator', fallback: 'portal_admin', slug: '/primary-coordinator', sortOrder: 11, hierarchy: 70, isSystem: 1 },
  school_admin: { name: 'School Administrator', desc: 'General institutional administration and office coordination', scope: 'all', portal: 'portal_admin', fallback: 'portal_admin', slug: '/admin', sortOrder: 12, hierarchy: 75, isSystem: 1 },
  teacher: { name: 'Teacher / Faculty', desc: 'Classroom instruction, roll call, lesson plans, assignments, and mark entry', scope: 'academic', portal: 'portal_teacher', fallback: 'portal_teacher', slug: '/teacher', sortOrder: 13, hierarchy: 60, isSystem: 1 },
  nursery_teacher: { name: 'Nursery Teacher', desc: 'Nursery classroom instruction, daily attendance, marks entry, and live lessons', scope: 'academic', portal: 'portal_teacher', fallback: 'portal_teacher', slug: '/nursery-teacher', sortOrder: 13, hierarchy: 60, isSystem: 1 },
  primary_teacher: { name: 'Primary Teacher', desc: 'Primary classroom instruction, daily attendance, marks entry, and live lessons', scope: 'academic', portal: 'portal_teacher', fallback: 'portal_teacher', slug: '/primary-teacher', sortOrder: 13, hierarchy: 60, isSystem: 1 },
  secondary_teacher: { name: 'Secondary Teacher', desc: 'Secondary & technical instruction, attendance, marks entry, and live lessons', scope: 'academic', portal: 'portal_teacher', fallback: 'portal_teacher', slug: '/secondary-teacher', sortOrder: 13, hierarchy: 60, isSystem: 1 },
  class_teacher: { name: 'Class Teacher', desc: 'Homeroom leadership, roll call, conduct remarks, marks entry, and parent liaison', scope: 'academic', portal: 'portal_teacher', fallback: 'portal_teacher', slug: '/class-teacher', sortOrder: 13, hierarchy: 61, isSystem: 1 },
  subject_teacher: { name: 'Subject Teacher', desc: 'Subject teaching, assignments, assessments, marks entry, and AI lesson prep', scope: 'academic', portal: 'portal_teacher', fallback: 'portal_teacher', slug: '/subject-teacher', sortOrder: 13, hierarchy: 59, isSystem: 1 },
  staff: { name: 'Support & Technical Staff', desc: 'Non-teaching staff workspace, attendance, leave requests, and announcements', scope: 'operations', portal: 'portal_staff', fallback: 'portal_staff', slug: '/staff', sortOrder: 14, hierarchy: 40, isSystem: 1 },
  student: { name: 'Student Scholar', desc: 'Student academic portal, timetable PDF, past questions, AI tutor, and results', scope: 'student', portal: 'portal_student', fallback: 'portal_student', slug: '/student', sortOrder: 15, hierarchy: 20, isSystem: 1 },
  guardian: { name: 'Parent / Guardian', desc: 'Multi-child family portal, grades, attendance, balances, receipts, and messages', scope: 'guardian', portal: 'portal_parent', fallback: 'portal_parent', slug: '/parent', sortOrder: 16, hierarchy: 15, isSystem: 1 },
  parent: { name: 'Parent / Guardian', desc: 'Multi-child family portal, grades, attendance, balances, receipts, and messages', scope: 'guardian', portal: 'portal_parent', fallback: 'portal_parent', slug: '/parent', sortOrder: 16, hierarchy: 15, isSystem: 0 },
  student_welfare_officer: { name: 'Student Welfare Officer', desc: 'Dedicated student welfare cases, attendance follow-ups, and parent liaison', scope: 'welfare', portal: 'portal_welfare', fallback: 'portal_admin', slug: '/welfare', sortOrder: 17, hierarchy: 55, isSystem: 1 },
  developer: { name: 'API Developer Partner', desc: 'Developer API integration portal for apps, keys, webhooks, and OpenAPI docs', scope: 'api', portal: 'portal_developer', fallback: 'portal_developer', slug: '/developers', sortOrder: 18, hierarchy: 40, isSystem: 1 },
  librarian: { name: 'School Librarian', desc: 'Book catalogue, student & staff loans, overdue tracking, and reading room stock', scope: 'library', portal: 'portal_librarian', fallback: 'portal_staff', slug: '/librarian', sortOrder: 19, hierarchy: 50, isSystem: 1 },
  school_nurse: { name: 'School Nurse / Clinic', desc: 'Student infirmary visits, health alerts, triage notes, and pickup coordination', scope: 'health', portal: 'portal_clinic', fallback: 'portal_staff', slug: '/clinic', sortOrder: 20, hierarchy: 52, isSystem: 1 },
  guidance_counselor: { name: 'Guidance Counselor', desc: 'Student guidance referrals, academic mentoring, and career counseling', scope: 'welfare', portal: 'portal_counselor', fallback: 'portal_staff', slug: '/counselor', sortOrder: 21, hierarchy: 56, isSystem: 1 },
  storekeeper: { name: 'Storekeeper / Assets', desc: 'Stock register, classroom & lab consumables, equipment loans, and requisitions', scope: 'operations', portal: 'portal_storekeeper', fallback: 'portal_staff', slug: '/storekeeper', sortOrder: 22, hierarchy: 45, isSystem: 1 },
  lab_technician: { name: 'Lab Technician', desc: 'Science & technical workshop readiness, apparatus inventory, and safety logs', scope: 'operations', portal: 'portal_lab_technician', fallback: 'portal_staff', slug: '/lab-technician', sortOrder: 23, hierarchy: 48, isSystem: 1 },
  boarding_master: { name: 'Boarding Master / Matron', desc: 'Hostel roll calls, exeat approvals, dormitory welfare, and evening supervision', scope: 'welfare', portal: 'portal_boarding_master', fallback: 'portal_staff', slug: '/boarding', sortOrder: 24, hierarchy: 54, isSystem: 1 },
  sports_master: { name: 'Sports Master / Coordinator', desc: 'Inter-house athletics, team fixture timetables, and sports gear inventory', scope: 'operations', portal: 'portal_sports_master', fallback: 'portal_staff', slug: '/sports', sortOrder: 25, hierarchy: 48, isSystem: 1 },
  transport_officer: { name: 'Transport Officer', desc: 'School bus routes, pickup rosters, vehicle inspections, and rider attendance', scope: 'operations', portal: 'portal_transport_officer', fallback: 'portal_staff', slug: '/transport', sortOrder: 26, hierarchy: 46, isSystem: 1 },
  cafeteria_manager: { name: 'Cafeteria / Dining Manager', desc: 'Kitchen stock, weekly meal planning, student dining counts, and hygiene logs', scope: 'operations', portal: 'portal_cafeteria_manager', fallback: 'portal_staff', slug: '/cafeteria', sortOrder: 27, hierarchy: 45, isSystem: 1 },
  ict_admin: { name: 'ICT Officer / Lab Admin', desc: 'Computer lab maintenance, device register, backups, and IT support reports', scope: 'operations', portal: 'portal_ict_admin', fallback: 'portal_staff', slug: '/ict-admin', sortOrder: 28, hierarchy: 55, isSystem: 1 },
  vp_academic: { name: 'VP Academics', desc: 'Academic oversight, timetables, syllabus tracking, exams, and mark verification', scope: 'academic', portal: 'portal_vice_principal', fallback: 'portal_admin', slug: '/vp-academics', sortOrder: 4, hierarchy: 79, isSystem: 0 },
  vp_discipline: { name: 'VP Discipline', desc: 'Student conduct oversight, hearings, attendance follow-up, and suspensions', scope: 'welfare', portal: 'portal_discipline', fallback: 'portal_admin', slug: '/vp-discipline', sortOrder: 7, hierarchy: 78, isSystem: 0 },
  senior_discipline_master: { name: 'Senior Discipline Master', desc: 'Campus-wide conduct supervision, incident logs, and student welfare referrals', scope: 'welfare', portal: 'portal_discipline', fallback: 'portal_admin', slug: '/senior-discipline', sortOrder: 7, hierarchy: 66, isSystem: 0 },
  dean_of_studies: { name: 'Dean of Studies', desc: 'Academic planning, curriculum coordination, schedules, and performance reviews', scope: 'academic', portal: 'portal_academic_coordinator', fallback: 'portal_admin', slug: '/dean-of-studies', sortOrder: 11, hierarchy: 74, isSystem: 0 },
  dean_of_students: { name: 'Dean of Students', desc: 'Student life, welfare support, counseling referrals, and parent liaison', scope: 'welfare', portal: 'portal_welfare', fallback: 'portal_staff', slug: '/dean-of-students', sortOrder: 17, hierarchy: 68, isSystem: 0 },
  cashier: { name: 'Cashier / Accounts Clerk', desc: 'Tuition payments intake, receipt issuance, and daily cashbook reconciliation', scope: 'finance', portal: 'portal_bursar', fallback: 'portal_staff', slug: '/cashier', sortOrder: 5, hierarchy: 58, isSystem: 0 },
  fees_officer: { name: 'Fees & Billing Officer', desc: 'Fee schedules, installment reminders, arrears follow-up, and MoMo/OM checks', scope: 'finance', portal: 'portal_bursar', fallback: 'portal_staff', slug: '/fees-officer', sortOrder: 5, hierarchy: 60, isSystem: 0 },
  admissions_officer: { name: 'Admissions Officer', desc: 'Prospective student applications, intake verification, and enrollment dossiers', scope: 'registry', portal: 'portal_secretary', fallback: 'portal_staff', slug: '/admissions-officer', sortOrder: 6, hierarchy: 58, isSystem: 0 },
  records_officer: { name: 'Records & Archives Officer', desc: 'Student academic files, transcripts, certificates, and document registry', scope: 'registry', portal: 'portal_secretary', fallback: 'portal_staff', slug: '/records-officer', sortOrder: 6, hierarchy: 56, isSystem: 0 },
  workshop_instructor: { name: 'Technical Workshop Instructor', desc: 'Trade practical sessions, workshop safety logs, and tool readiness', scope: 'operations', portal: 'portal_lab_technician', fallback: 'portal_staff', slug: '/workshop-instructor', sortOrder: 23, hierarchy: 52, isSystem: 0 },
  boarding_matron: { name: 'Boarding Matron', desc: 'Girls hostel roll calls, exeat passes, infirmary coordination, and care logs', scope: 'welfare', portal: 'portal_boarding_master', fallback: 'portal_staff', slug: '/boarding-matron', sortOrder: 24, hierarchy: 54, isSystem: 0 },
  nursery_assistant: { name: 'Nursery Teaching Assistant', desc: 'Early childhood classroom support, daily check-ins, and learner care', scope: 'academic', portal: 'portal_teacher', fallback: 'portal_teacher', slug: '/nursery-assistant', sortOrder: 13, hierarchy: 50, isSystem: 0 },
  pta_coordinator: { name: 'PTA & Community Liaison', desc: 'Parent-teacher announcements, family outreach, and community meeting coordination', scope: 'welfare', portal: 'portal_welfare', fallback: 'portal_staff', slug: '/pta-coordinator', sortOrder: 17, hierarchy: 50, isSystem: 0 },
  chaplain: { name: 'Chaplain / Pastoral Officer', desc: 'Pastoral mentoring, values guidance, and confidential student counseling', scope: 'welfare', portal: 'portal_counselor', fallback: 'portal_staff', slug: '/chaplain', sortOrder: 21, hierarchy: 54, isSystem: 0 },
  maintenance_officer: { name: 'Maintenance & Facilities Officer', desc: 'Campus repairs, furniture/asset register, and supply requisitions', scope: 'operations', portal: 'portal_storekeeper', fallback: 'portal_staff', slug: '/maintenance', sortOrder: 22, hierarchy: 46, isSystem: 0 },
};

const EXECUTIVE_PERMS: Record<string, string[]> = {
  executive: ['view', 'approve', 'reject', 'export', 'print', 'manage'],
  administration: ['view', 'create', 'edit', 'approve', 'reject', 'assign', 'manage'],
  staff: ['view', 'edit', 'approve', 'assign', 'export'],
  teachers: ['view', 'edit', 'approve', 'assign', 'export'],
  students: ['view', 'create', 'edit', 'approve', 'export', 'print'],
  guardians: ['view', 'create', 'edit', 'export'],
  academic: ['view', 'create', 'edit', 'configure', 'approve', 'export'],
  timetable: ['view', 'create', 'edit', 'approve', 'print'],
  attendance: ['view', 'create', 'edit', 'export', 'verify'],
  examinations: ['view', 'create', 'edit', 'approve', 'export', 'print'],
  results: ['view', 'create', 'edit', 'approve', 'reject', 'export', 'print', 'verify'],
  admissions: ['view', 'create', 'edit', 'approve', 'reject', 'export'],
  finance: ['view', 'export'],
  bursary: ['view', 'approve', 'export'],
  discipline: ['view', 'approve', 'reject', 'audit'],
  documents: ['view', 'create', 'approve', 'download', 'print'],
  certificates: ['view', 'approve', 'print'],
  communication: ['view', 'create', 'manage'],
  meetings: ['view', 'create', 'edit', 'manage'],
  hr_leave: ['view', 'approve', 'reject'],
  reports: ['view', 'export', 'print'],
  audit: ['view', 'export'],
  users: ['view', 'create', 'edit', 'assign', 'manage'],
  settings: ['view', 'edit'],
};

const HEAD_TEACHER_PERMS: Record<string, string[]> = Object.fromEntries(
  Object.entries(EXECUTIVE_PERMS).filter(([mod]) => mod !== 'users')
);

const CASHIER_PERMS: Record<string, string[]> = {
  students: ['view'],
  finance: ['view', 'create', 'edit', 'print'],
  bursary: ['view', 'create', 'print'],
  reports: ['view', 'print'],
  communication: ['view', 'create'],
};

const TEACHER_PERMS: Record<string, string[]> = {
  students: ['view'],
  attendance: ['view', 'create', 'edit'],
  assignments: ['view', 'create', 'edit'],
  results: ['view', 'create', 'edit', 'print'],
  timetable: ['view'],
  communication: ['view', 'create'],
};

const COORDINATOR_PERMS: Record<string, string[]> = {
  students: ['view'],
  teachers: ['view'],
  academic: ['view', 'edit'],
  timetable: ['view', 'create', 'edit', 'print'],
  results: ['view', 'verify', 'export', 'print'],
  attendance: ['view', 'export'],
  communication: ['view', 'create'],
};

const BURSAR_PERMS: Record<string, string[]> = {
  students: ['view'],
  finance: ['view', 'create', 'edit', 'approve', 'export', 'print'],
  bursary: ['view', 'create', 'edit', 'approve', 'export', 'print'],
  reports: ['view', 'export', 'print'],
  communication: ['view', 'create'],
};

const SECRETARY_PERMS: Record<string, string[]> = {
  students: ['view', 'create', 'edit', 'export', 'print'],
  guardians: ['view', 'create', 'edit'],
  admissions: ['view', 'create', 'edit', 'export', 'print'],
  documents: ['view', 'create', 'edit', 'upload', 'download', 'print'],
  certificates: ['view', 'create', 'print'],
  results: ['view', 'export', 'print'],
  communication: ['view', 'create'],
};

const GUARDIAN_PERMS: Record<string, string[]> = {
  students: ['view'],
  timetable: ['view'],
  attendance: ['view'],
  results: ['view', 'download'],
  finance: ['view', 'create', 'download'],
  communication: ['view', 'create'],
};

export const BUILTIN_ROLE_PERMISSIONS: Record<string, Record<string, string[]>> = {
  principal: EXECUTIVE_PERMS,
  school_proprietor: EXECUTIVE_PERMS,
  head_teacher: HEAD_TEACHER_PERMS,
  vice_principal: {
    administration: ['view', 'create', 'edit', 'assign'],
    users: ['view', 'create', 'edit', 'assign', 'manage'],
    staff: ['view', 'create', 'edit', 'assign'],
    teachers: ['view', 'assign', 'verify'],
    students: ['view', 'edit', 'export'],
    academic: ['view', 'edit'],
    timetable: ['view', 'create', 'edit', 'print'],
    attendance: ['view', 'create', 'edit', 'export'],
    examinations: ['view', 'create', 'edit', 'print'],
    results: ['view', 'verify', 'approve', 'export', 'print'],
    communication: ['view', 'create'],
    reports: ['view', 'export', 'print'],
  },
  vp_academic: {
    administration: ['view', 'edit'],
    teachers: ['view', 'assign', 'verify'],
    students: ['view', 'edit', 'export'],
    academic: ['view', 'create', 'edit'],
    timetable: ['view', 'create', 'edit', 'print'],
    attendance: ['view', 'export'],
    examinations: ['view', 'create', 'edit', 'verify', 'print'],
    results: ['view', 'verify', 'approve', 'export', 'print'],
    communication: ['view', 'create'],
    reports: ['view', 'export', 'print'],
  },
  vp_discipline: {
    students: ['view'],
    attendance: ['view', 'create', 'edit', 'export'],
    discipline: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    communication: ['view', 'create'],
    reports: ['view', 'export', 'print'],
  },
  senior_discipline_master: {
    students: ['view'],
    attendance: ['view', 'create'],
    discipline: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  dean_of_studies: COORDINATOR_PERMS,
  dean_of_students: {
    students: ['view'],
    attendance: ['view', 'export'],
    discipline: ['view', 'create', 'edit'],
    meetings: ['view', 'create', 'edit'],
    communication: ['view', 'create'],
    documents: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  bursar: BURSAR_PERMS,
  accountant: BURSAR_PERMS,
  cashier: CASHIER_PERMS,
  fees_officer: {
    students: ['view'],
    finance: ['view', 'create', 'edit', 'export', 'print'],
    bursary: ['view', 'create', 'edit', 'export', 'print'],
    reports: ['view', 'export', 'print'],
    communication: ['view', 'create'],
  },
  school_secretary: SECRETARY_PERMS,
  registrar: SECRETARY_PERMS,
  admissions_officer: {
    students: ['view', 'create', 'edit'],
    guardians: ['view', 'create', 'edit'],
    admissions: ['view', 'create', 'edit', 'export', 'print'],
    documents: ['view', 'create', 'upload', 'download'],
    communication: ['view', 'create'],
  },
  records_officer: {
    students: ['view', 'edit', 'export', 'print'],
    documents: ['view', 'create', 'edit', 'upload', 'download', 'print'],
    certificates: ['view', 'create', 'print'],
    results: ['view', 'export', 'print'],
    communication: ['view', 'create'],
  },
  exam_officer: {
    students: ['view'],
    examinations: ['view', 'create', 'edit', 'verify', 'export', 'print'],
    results: ['view', 'verify', 'export', 'print'],
    reports: ['view', 'export', 'print'],
  },
  teacher: TEACHER_PERMS,
  nursery_teacher: TEACHER_PERMS,
  primary_teacher: TEACHER_PERMS,
  secondary_teacher: TEACHER_PERMS,
  class_teacher: TEACHER_PERMS,
  subject_teacher: TEACHER_PERMS,
  hod: {
    students: ['view'],
    teachers: ['view'],
    academic: ['view', 'edit'],
    results: ['view', 'verify', 'export', 'print'],
    assignments: ['view'],
    communication: ['view', 'create'],
  },
  academic_coordinator: COORDINATOR_PERMS,
  nursery_coordinator: COORDINATOR_PERMS,
  primary_coordinator: COORDINATOR_PERMS,
  school_admin: {
    administration: ['view', 'create', 'edit', 'assign'],
    staff: ['view', 'create', 'edit'],
    teachers: ['view', 'create', 'edit'],
    students: ['view', 'create', 'edit', 'export', 'print'],
    guardians: ['view', 'create', 'edit'],
    academic: ['view', 'create', 'edit', 'configure'],
    admissions: ['view', 'create', 'edit', 'approve'],
    attendance: ['view', 'create', 'edit', 'export'],
    examinations: ['view', 'create', 'edit', 'export'],
    results: ['view', 'create', 'edit', 'export', 'print'],
    finance: ['view', 'create', 'edit', 'export'],
    documents: ['view', 'create', 'upload', 'download', 'print'],
    communication: ['view', 'create'],
    reports: ['view', 'export', 'print'],
  },
  nursery_assistant: {
    students: ['view'],
    attendance: ['view', 'create'],
    assignments: ['view'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  workshop_instructor: {
    inventory: ['view', 'create', 'edit'],
    timetable: ['view'],
    documents: ['view', 'create', 'upload'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  boarding_matron: {
    students: ['view'],
    guardians: ['view'],
    attendance: ['view', 'create', 'edit'],
    discipline: ['view', 'create'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  pta_coordinator: {
    students: ['view'],
    guardians: ['view'],
    meetings: ['view', 'create', 'edit'],
    communication: ['view', 'create'],
    documents: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  chaplain: {
    students: ['view'],
    meetings: ['view', 'create', 'edit'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  maintenance_officer: {
    inventory: ['view', 'create', 'edit', 'export'],
    documents: ['view', 'create', 'upload'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  staff: {
    documents: ['view', 'create', 'upload', 'download'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  discipline_master: {
    students: ['view'],
    attendance: ['view'],
    discipline: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  security_supervisor: {
    students: ['view'],
    attendance: ['view'],
    communication: ['view', 'create'],
    documents: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  student_welfare_officer: {
    students: ['view'],
    attendance: ['view'],
    discipline: ['view', 'create', 'edit'],
    communication: ['view', 'create'],
    documents: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  librarian: {
    students: ['view'],
    library: ['view', 'create', 'edit', 'delete', 'export'],
    inventory: ['view', 'create', 'edit'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  school_nurse: {
    students: ['view'],
    guardians: ['view'],
    attendance: ['view'],
    documents: ['view', 'create', 'upload'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  guidance_counselor: {
    students: ['view'],
    results: ['view'],
    attendance: ['view'],
    discipline: ['view'],
    meetings: ['view', 'create', 'edit'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  storekeeper: {
    inventory: ['view', 'create', 'edit', 'export'],
    documents: ['view', 'create', 'upload'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  lab_technician: {
    inventory: ['view', 'create', 'edit'],
    timetable: ['view'],
    documents: ['view', 'create', 'upload'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  boarding_master: {
    students: ['view'],
    guardians: ['view'],
    attendance: ['view', 'create', 'edit'],
    discipline: ['view', 'create'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  sports_master: {
    students: ['view'],
    timetable: ['view'],
    inventory: ['view', 'create', 'edit'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  transport_officer: {
    students: ['view'],
    guardians: ['view'],
    transport: ['view', 'create', 'edit', 'export'],
    attendance: ['view', 'create'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  cafeteria_manager: {
    inventory: ['view', 'create', 'edit', 'export'],
    attendance: ['view'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  ict_admin: {
    timetable: ['view', 'edit'],
    inventory: ['view', 'create', 'edit'],
    documents: ['view', 'create', 'upload', 'download'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
    reports: ['view', 'export'],
  },
  student: {
    timetable: ['view'],
    attendance: ['view'],
    results: ['view', 'download'],
    assignments: ['view', 'upload'],
    library: ['view'],
    finance: ['view'],
    communication: ['view'],
  },
  guardian: GUARDIAN_PERMS,
  parent: GUARDIAN_PERMS,
  developer: {
    documents: ['view', 'download'],
    communication: ['view'],
  },
};

const PORTAL_DEFAULT_ROUTE_SLUGS: Record<string, string> = {
  portal_super_admin: '/super-admin',
  portal_principal: '/principal',
  portal_vice_principal: '/vice-principal',
  portal_bursar: '/bursar',
  portal_secretary: '/secretary',
  portal_discipline: '/discipline-master',
  portal_security: '/security',
  portal_hod: '/hod',
  portal_exam_officer: '/exam-officer',
  portal_academic_coordinator: '/academic-coordinator',
  portal_welfare: '/welfare',
  portal_librarian: '/librarian',
  portal_clinic: '/clinic',
  portal_counselor: '/counselor',
  portal_storekeeper: '/storekeeper',
  portal_lab_technician: '/lab-technician',
  portal_boarding_master: '/boarding',
  portal_sports_master: '/sports',
  portal_transport_officer: '/transport',
  portal_cafeteria_manager: '/cafeteria',
  portal_ict_admin: '/ict-admin',
  portal_teacher: '/teacher',
  portal_admin: '/admin',
  portal_staff: '/staff',
  portal_student: '/student',
  portal_parent: '/parent',
  portal_developer: '/developers',
};

export interface EnsureDutyPostResult {
  code: string;
  dutyPostCreated: boolean;
  roleCreated: boolean;
  portal: PortalId;
  routeSlug: string;
  name: string;
}

/**
 * Ensures a functional duty post, its backing role, and baseline RBAC permissions
 * exist in the database for a specific school tenant. Safe & idempotent: never
 * overwrites existing Super Admin customizations, revocations, or disabled flags.
 */
export async function ensureSchoolDutyPostAndRole(
  schoolId: string,
  rawDutyPostCode: string,
  customOverride?: { customName?: string; targetPortal?: PortalId }
): Promise<EnsureDutyPostResult> {
  const cleanCode = String(rawDutyPostCode || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_');

  const builtin = BUILTIN_DUTY_POST_MAP[cleanCode];
  const isKnown = Boolean(builtin);
  const safeCustomPortal =
    customOverride?.targetPortal &&
    customOverride.targetPortal !== 'portal_super_admin' &&
    (PORTAL_REGISTRY as readonly string[]).includes(customOverride.targetPortal)
      ? customOverride.targetPortal
      : 'portal_staff';
  const customPortalSlug = PORTAL_DEFAULT_ROUTE_SLUGS[safeCustomPortal] || '/staff';
  const spec: BuiltinDutyPostSpec = builtin || {
    name:
      String(customOverride?.customName || '').trim() ||
      cleanCode.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) ||
      'Staff Member',
    desc: `Custom institutional duty post (${cleanCode})`,
    scope: 'operations',
    portal: safeCustomPortal,
    fallback: 'portal_staff',
    slug: cleanCode ? `/${cleanCode.replace(/_/g, '-')}` : customPortalSlug,
    sortOrder: 40,
    hierarchy: 40,
    isSystem: 0,
  };

  if (!schoolId || schoolId === 'platform' || !cleanCode) {
    return {
      code: cleanCode,
      dutyPostCreated: false,
      roleCreated: false,
      portal: spec.portal,
      routeSlug: spec.slug,
      name: spec.name,
    };
  }

  const now = new Date().toISOString();
  let dutyPostCreated = false;
  let roleCreated = false;

  const existingPost = await dbQueryOne<any>(
    `SELECT * FROM duty_posts WHERE school_id = ? AND LOWER(code) = ?`,
    [schoolId, cleanCode]
  ).catch(() => null);

  if (!existingPost) {
    await dbExecute(
      `INSERT INTO duty_posts (
         id, school_id, code, name, description, department_scope, target_portal,
         fallback_portal, route_slug, is_portal_enabled, allow_direct_login,
         branding_override_json, sort_order, is_system, status, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, '{}', ?, ?, 'active', ?, ?)
       ON CONFLICT (school_id, code) DO NOTHING`,
      [
        `dp_${schoolId}_${cleanCode}`,
        schoolId,
        cleanCode,
        spec.name,
        spec.desc,
        spec.scope,
        spec.portal,
        spec.fallback,
        spec.slug,
        spec.sortOrder,
        spec.isSystem,
        now,
        now,
      ]
    ).catch(() => {});
    dutyPostCreated = true;
  }

  const existingRole = await dbQueryOne<{ id: string }>(
    `SELECT id FROM roles WHERE school_id = ? AND LOWER(code) = ?`,
    [schoolId, cleanCode]
  ).catch(() => null);

  const roleId = existingRole?.id || `role_${schoolId}_${cleanCode}`;
  if (!existingRole) {
    await dbExecute(
      `INSERT INTO roles (
         id, school_id, code, name, description, duty_post_code, hierarchy_level,
         is_system, status, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
       ON CONFLICT (school_id, code) DO NOTHING`,
      [
        roleId,
        schoolId,
        cleanCode,
        spec.name,
        spec.desc,
        cleanCode,
        spec.hierarchy,
        spec.isSystem,
        now,
        now,
      ]
    ).catch(() => {});
    roleCreated = true;
  }

  // Seed baseline permissions ONLY if the role currently has zero permissions
  // (never restores permissions that a Super Admin intentionally revoked).
  const permCountRow = await dbQueryOne<{ c: number | string }>(
    `SELECT CAST(COUNT(*) AS INTEGER) as c FROM role_permissions WHERE role_id = ?`,
    [roleId]
  ).catch(() => ({ c: 1 }));

  if (Number(permCountRow?.c || 0) === 0) {
    const permMap = isKnown
      ? BUILTIN_ROLE_PERMISSIONS[cleanCode] || {}
      : {
          documents: ['view', 'create', 'upload', 'download'],
          communication: ['view', 'create'],
          hr_leave: ['view', 'create'],
        };
    for (const [modKey, actions] of Object.entries(permMap)) {
      await dbExecute(
        `INSERT INTO role_permissions (id, school_id, role_id, module_key, actions_json)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (role_id, module_key) DO NOTHING`,
        [`rp_${roleId}_${modKey}`, schoolId, roleId, modKey, JSON.stringify(actions)]
      ).catch(() => {});
    }
  }

  const finalPost = existingPost || (await dbQueryOne<any>(
    `SELECT * FROM duty_posts WHERE school_id = ? AND LOWER(code) = ?`,
    [schoolId, cleanCode]
  ).catch(() => null));

  const finalSlugRaw = String(finalPost?.route_slug || spec.slug || '').trim();
  const finalSlug = finalSlugRaw.startsWith('/') ? finalSlugRaw : `/${finalSlugRaw}`;

  return {
    code: cleanCode,
    dutyPostCreated,
    roleCreated,
    portal: (finalPost?.target_portal || spec.portal) as PortalId,
    routeSlug: finalSlug || spec.slug,
    name: finalPost?.name || spec.name,
  };
}

/**
 * Ensures all 36+ canonical functional duty posts (27 system posts + 9 education-level posts)
 * exist in a school tenant so Proprietors, Principals, VPs, and Super Admins can assign any
 * functional role immediately without manual RBAC setup.
 */
const CANONICAL_SCHOOL_DUTY_CODES = Object.keys(BUILTIN_DUTY_POST_MAP).filter(
  (code) => code !== 'accountant' && code !== 'registrar' && code !== 'parent'
);

const schoolDutyBootstrapCache = new Map<string, number>();
const DUTY_BOOTSTRAP_TTL_MS = 5 * 60_000;

export async function ensureAllFunctionalDutyPostsForSchool(
  schoolId: string,
  force = false
): Promise<{ createdCount: number }> {
  if (!schoolId || schoolId === 'platform') return { createdCount: 0 };

  const last = schoolDutyBootstrapCache.get(schoolId) || 0;
  if (!force && Date.now() - last < DUTY_BOOTSTRAP_TTL_MS) {
    return { createdCount: 0 };
  }

  let createdCount = 0;
  const existingRows = await dbQueryAll<{ code: string }>(
    `SELECT code FROM duty_posts WHERE school_id = ?`,
    [schoolId]
  ).catch(() => []);
  const existingSet = new Set(existingRows.map((r) => String(r.code || '').toLowerCase()));

  const missingCodes = CANONICAL_SCHOOL_DUTY_CODES.filter((code) => !existingSet.has(code));
  for (const code of missingCodes) {
    const res = await ensureSchoolDutyPostAndRole(schoolId, code);
    if (res.dutyPostCreated) createdCount++;
  }

  schoolDutyBootstrapCache.set(schoolId, Date.now());
  return { createdCount };
}

export async function resolveDutyPostPortal(
  schoolId: string,
  dutyPostCode: string,
  user?: { id: string; email: string; displayName: string; role: string }
): Promise<PortalResolution> {
  const cleanCode = String(dutyPostCode || '').trim().toLowerCase();
  let post = await dbQueryOne<any>(
    'SELECT * FROM duty_posts WHERE school_id = ? AND LOWER(code) = ? AND status = ?',
    [schoolId, cleanCode, 'active']
  );

  if (!post) {
    const fallbackCode = BUILTIN_DUTY_POST_MAP[cleanCode]
      ? cleanCode
      : user?.role && BUILTIN_DUTY_POST_MAP[String(user.role).trim().toLowerCase()]
      ? String(user.role).trim().toLowerCase()
      : '';
    const builtin = fallbackCode ? BUILTIN_DUTY_POST_MAP[fallbackCode] : undefined;
    if (builtin) {
      // Auto-create the missing functional duty post, role & baseline permissions immediately
      const ensured = await ensureSchoolDutyPostAndRole(schoolId, fallbackCode).catch(() => null);
      return {
        dutyPostCode: fallbackCode,
        dutyPostName: ensured?.name || builtin.name,
        assignedPortal: ensured?.portal || builtin.portal,
        routeSlug: ensured?.routeSlug || builtin.slug,
        isPortalEnabled: true,
        allowDirectLogin: true,
        isFallback: false,
        recommendedTemplate: builtin.portal,
      };
    }

    if (user) {
      await notifySuperAdminUnmappedDutyPost(schoolId, dutyPostCode, dutyPostCode, user);
    }
    return {
      dutyPostCode,
      dutyPostName: dutyPostCode.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      assignedPortal: 'portal_fallback',
      routeSlug: '/staff',
      isFallback: true,
      recommendedTemplate: 'portal_staff',
      notice: `Duty post '${dutyPostCode}' is not mapped to a dedicated portal template. Routed to authorized staff fallback workspace; Super Admin has been notified.`,
    };
  }

  const isRegistered = (PORTAL_REGISTRY as readonly string[]).includes(post.target_portal);
  if (!isRegistered) {
    const builtin = BUILTIN_DUTY_POST_MAP[cleanCode];
    if (builtin) {
      return {
        dutyPostCode: post.code,
        dutyPostName: post.name || builtin.name,
        assignedPortal: builtin.portal,
        routeSlug: post.route_slug || builtin.slug,
        isPortalEnabled: post.is_portal_enabled === undefined ? true : Boolean(post.is_portal_enabled),
        allowDirectLogin: post.allow_direct_login === undefined ? true : Boolean(post.allow_direct_login),
        isFallback: false,
        recommendedTemplate: builtin.portal,
      };
    }
    if (user) {
      await notifySuperAdminUnmappedDutyPost(schoolId, post.code, post.name, user);
    }
    return {
      dutyPostCode: post.code,
      dutyPostName: post.name,
      assignedPortal: 'portal_fallback',
      routeSlug: '/welfare',
      isFallback: true,
      recommendedTemplate: post.fallback_portal || 'portal_admin',
      notice: `Duty post '${post.name}' points to unconfigured portal '${post.target_portal}'. Activated authorized fallback template; Super Admin notified.`,
    };
  }

  const rawSlug = String(post.route_slug || '').trim();
  const normalizedSlug = rawSlug
    ? rawSlug.startsWith('/')
      ? rawSlug
      : `/${rawSlug}`
    : BUILTIN_DUTY_POST_MAP[cleanCode]?.slug || PORTAL_DEFAULT_ROUTE_SLUGS[post.target_portal] || '/admin';

  return {
    dutyPostCode: post.code,
    dutyPostName: post.name,
    assignedPortal: post.target_portal as PortalId,
    routeSlug: normalizedSlug,
    isPortalEnabled: post.is_portal_enabled === undefined ? true : Boolean(post.is_portal_enabled),
    allowDirectLogin: post.allow_direct_login === undefined ? true : Boolean(post.allow_direct_login),
    isFallback: false,
    recommendedTemplate: post.target_portal,
  };
}

async function notifySuperAdminUnmappedDutyPost(
  schoolId: string,
  dutyPostCode: string,
  dutyPostName: string,
  user: { id: string; email: string; displayName: string; role: string }
) {
  try {
    const existing = await dbQueryOne<{ id: string }>(
      `SELECT id FROM notifications WHERE school_id = ? AND target_role = 'super_admin' AND category = 'duty_post_fallback' AND title LIKE ? AND is_read = 0`,
      [schoolId, `%${dutyPostCode}%`]
    );

    if (!existing) {
      await dbExecute(
        `INSERT INTO notifications (id, school_id, target_user_id, target_role, title, message, category, is_read, created_at)
         VALUES (?, ?, NULL, 'super_admin', ?, ?, 'duty_post_fallback', 0, ?)`,
        [
          `ntf_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
          schoolId,
          `Unconfigured Duty Post Portal: ${dutyPostName} (${dutyPostCode})`,
          `User ${user.displayName} (${user.email}) logged in under duty post '${dutyPostCode}' which lacks a dedicated portal mapping and was routed to the authorized fallback workspace.`,
          new Date().toISOString(),
        ]
      );
    }

    await writeAuditLog({
      schoolId,
      action: 'DUTY_POST_FALLBACK_ROUTED',
      entityType: 'duty_post',
      entityId: dutyPostCode,
      actorUserId: user.id,
      actorEmail: user.email,
      actorName: user.displayName,
      actorRole: user.role,
      details: `Duty post '${dutyPostCode}' routed via fallback template and Super Admin notified.`,
    });
  } catch (err: any) {
    console.warn('[RBAC] Non-fatal unmapped duty post notification error:', err?.message || err);
  }
}

export async function isModuleEnabledForSchool(schoolId: string, moduleId: string): Promise<boolean> {
  const coreAlways = new Set([
    'authentication', 'school_management', 'users', 'students', 'guardians',
    'teachers', 'classes', 'subjects', 'academic_years', 'terms',
    'permissions', 'settings', 'audit',
  ]);
  if (coreAlways.has(moduleId)) return true;

  const row = await dbQueryOne<{ modules_json: string }>(
    'SELECT modules_json FROM school_configs WHERE school_id = ?',
    [schoolId]
  );

  if (!row) return true;
  try {
    const mods = typeof row.modules_json === 'string' ? JSON.parse(row.modules_json || '{}') : row.modules_json || {};
    return mods?.[moduleId] !== false;
  } catch {
    return true;
  }
}
