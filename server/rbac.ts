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

const BUILTIN_DUTY_POST_MAP: Record<string, { name: string; portal: PortalId; slug: string }> = {
  super_admin: { name: 'Super Administrator', portal: 'portal_super_admin', slug: '/super-admin' },
  principal: { name: 'Principal', portal: 'portal_principal', slug: '/principal' },
  school_proprietor: { name: 'School Proprietor', portal: 'portal_principal', slug: '/proprietor' },
  head_teacher: { name: 'Head Teacher', portal: 'portal_principal', slug: '/head-teacher' },
  vice_principal: { name: 'Vice Principal', portal: 'portal_vice_principal', slug: '/vice-principal' },
  bursar: { name: 'Bursar', portal: 'portal_bursar', slug: '/bursar' },
  accountant: { name: 'Accountant', portal: 'portal_bursar', slug: '/bursar' },
  school_secretary: { name: 'School Secretary', portal: 'portal_secretary', slug: '/secretary' },
  registrar: { name: 'Registrar', portal: 'portal_secretary', slug: '/secretary' },
  discipline_master: { name: 'Discipline Master', portal: 'portal_discipline', slug: '/discipline-master' },
  security_supervisor: { name: 'Security Supervisor', portal: 'portal_security', slug: '/security' },
  hod: { name: 'Head of Department', portal: 'portal_hod', slug: '/hod' },
  exam_officer: { name: 'Examination Officer', portal: 'portal_exam_officer', slug: '/exam-officer' },
  academic_coordinator: { name: 'Academic Coordinator', portal: 'portal_academic_coordinator', slug: '/academic-coordinator' },
  nursery_coordinator: { name: 'Nursery Coordinator', portal: 'portal_academic_coordinator', slug: '/nursery-coordinator' },
  primary_coordinator: { name: 'Primary Coordinator', portal: 'portal_academic_coordinator', slug: '/primary-coordinator' },
  school_admin: { name: 'School Administrator', portal: 'portal_admin', slug: '/admin' },
  teacher: { name: 'Teacher / Faculty', portal: 'portal_teacher', slug: '/teacher' },
  nursery_teacher: { name: 'Nursery Teacher', portal: 'portal_teacher', slug: '/nursery-teacher' },
  primary_teacher: { name: 'Primary Teacher', portal: 'portal_teacher', slug: '/primary-teacher' },
  secondary_teacher: { name: 'Secondary Teacher', portal: 'portal_teacher', slug: '/secondary-teacher' },
  class_teacher: { name: 'Class Teacher', portal: 'portal_teacher', slug: '/class-teacher' },
  subject_teacher: { name: 'Subject Teacher', portal: 'portal_teacher', slug: '/subject-teacher' },
  staff: { name: 'Support & Technical Staff', portal: 'portal_staff', slug: '/staff' },
  student: { name: 'Student Scholar', portal: 'portal_student', slug: '/student' },
  guardian: { name: 'Parent / Guardian', portal: 'portal_parent', slug: '/parent' },
  parent: { name: 'Parent / Guardian', portal: 'portal_parent', slug: '/parent' },
  student_welfare_officer: { name: 'Student Welfare Officer', portal: 'portal_welfare', slug: '/welfare' },
  librarian: { name: 'School Librarian', portal: 'portal_librarian', slug: '/librarian' },
  school_nurse: { name: 'School Nurse / Clinic', portal: 'portal_clinic', slug: '/clinic' },
  guidance_counselor: { name: 'Guidance Counselor', portal: 'portal_counselor', slug: '/counselor' },
  storekeeper: { name: 'Storekeeper / Assets', portal: 'portal_storekeeper', slug: '/storekeeper' },
  lab_technician: { name: 'Lab Technician', portal: 'portal_lab_technician', slug: '/lab-technician' },
  boarding_master: { name: 'Boarding Master / Matron', portal: 'portal_boarding_master', slug: '/boarding' },
  sports_master: { name: 'Sports Master / Coordinator', portal: 'portal_sports_master', slug: '/sports' },
  transport_officer: { name: 'Transport Officer', portal: 'portal_transport_officer', slug: '/transport' },
  cafeteria_manager: { name: 'Cafeteria / Dining Manager', portal: 'portal_cafeteria_manager', slug: '/cafeteria' },
  ict_admin: { name: 'ICT Officer / Lab Admin', portal: 'portal_ict_admin', slug: '/ict-admin' },
  developer: { name: 'API Developer Partner', portal: 'portal_developer', slug: '/developers' },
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

export async function resolveDutyPostPortal(
  schoolId: string,
  dutyPostCode: string,
  user?: { id: string; email: string; displayName: string; role: string }
): Promise<PortalResolution> {
  const cleanCode = String(dutyPostCode || '').trim().toLowerCase();
  const post = await dbQueryOne<any>(
    'SELECT * FROM duty_posts WHERE school_id = ? AND LOWER(code) = ? AND status = ?',
    [schoolId, cleanCode, 'active']
  );

  if (!post) {
    const builtin = BUILTIN_DUTY_POST_MAP[cleanCode] || (user?.role ? BUILTIN_DUTY_POST_MAP[String(user.role).trim().toLowerCase()] : undefined);
    if (builtin) {
      return {
        dutyPostCode: cleanCode || dutyPostCode,
        dutyPostName: builtin.name,
        assignedPortal: builtin.portal,
        routeSlug: builtin.slug,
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
      routeSlug: '/welfare',
      isFallback: true,
      recommendedTemplate: 'portal_admin',
      notice: `Duty post '${dutyPostCode}' is not mapped to a dedicated portal template. Routed to authorized administration fallback workspace; Super Admin has been notified.`,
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
