import crypto from 'crypto';
import { dbQueryAll, dbQueryOne } from '../db.ts';

export type EducationLevelCode = 'nursery' | 'primary' | 'secondary' | string;

export interface GradingBand {
  min: number;
  max: number;
  grade: string;
  remark: string;
}

export interface PrimaryWeightConfig {
  exercise?: number;
  assignment?: number;
  ca?: number;
  test?: number;
  midterm?: number;
  term_exam?: number;
  final_exam?: number;
}

export const DEFAULT_PRIMARY_WEIGHTS: Required<PrimaryWeightConfig> = {
  exercise: 10,
  assignment: 10,
  ca: 20,
  test: 10,
  midterm: 15,
  term_exam: 35,
  final_exam: 0,
};

export const DEFAULT_PRIMARY_BANDS: GradingBand[] = [
  { min: 18, max: 20, grade: 'A+', remark: 'Outstanding' },
  { min: 16, max: 17.99, grade: 'A', remark: 'Excellent' },
  { min: 14, max: 15.99, grade: 'B+', remark: 'Very Good' },
  { min: 12, max: 13.99, grade: 'B', remark: 'Good' },
  { min: 10, max: 11.99, grade: 'C', remark: 'Fair / Pass' },
  { min: 0, max: 9.99, grade: 'D', remark: 'Needs Improvement' },
];

export const MEDICAL_PRIVILEGED_ROLES = new Set([
  'super_admin',
  'school_proprietor',
  'principal',
  'vice_principal',
  'head_teacher',
  'school_nurse',
  'student_welfare_officer',
  'nursery_coordinator',
  'primary_coordinator',
]);

export function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizeLevelCode(raw?: string | null): string {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_');
  return clean || 'secondary';
}

export function buildAdmissionNumber(levelCode: string, year = new Date().getFullYear()): string {
  const prefix =
    levelCode === 'nursery' ? 'NUR' : levelCode === 'primary' ? 'PRI' : levelCode === 'secondary' ? 'SEC' : levelCode.slice(0, 3).toUpperCase();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${rand}`;
}

export function generateVerificationCode(prefix: 'NUR' | 'PRI'): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function evaluateGradeFromBands(scoreOutOf20: number, bands: GradingBand[] = DEFAULT_PRIMARY_BANDS): { grade: string; remark: string } {
  const safe = Number.isFinite(scoreOutOf20) ? Math.max(0, Math.min(20, scoreOutOf20)) : 0;
  const sorted = [...bands].sort((a, b) => b.min - a.min);
  for (const b of sorted) {
    if (safe >= Number(b.min) && safe <= Number(b.max) + 0.001) {
      return { grade: b.grade, remark: b.remark };
    }
  }
  return { grade: 'N/A', remark: 'Unclassified' };
}

/**
 * Weighted Primary Subject Calculation Engine.
 * Normalizes every assessment score to out-of-20 (or configured scale),
 * averages multiple items within the same assessment_type, then applies configured weights.
 */
export function computePrimarySubjectWeightedScore(
  items: Array<{ assessmentType: string; score: number; maxScore: number; weightPct?: number }>,
  weights: PrimaryWeightConfig = DEFAULT_PRIMARY_WEIGHTS,
  outOf = 20
): {
  weightedScore: number;
  maxOutOf: number;
  caAverage: number;
  examAverage: number;
  totalWeightUsed: number;
  breakdown: Record<string, { averageOutOf20: number; weightPct: number; count: number }>;
} {
  if (!items.length) {
    return { weightedScore: 0, maxOutOf: outOf, caAverage: 0, examAverage: 0, totalWeightUsed: 0, breakdown: {} };
  }

  const byType = new Map<string, number[]>();
  const explicitWeights = new Map<string, number>();

  for (const it of items) {
    const t = String(it.assessmentType || 'ca').toLowerCase();
    const maxS = Number(it.maxScore) > 0 ? Number(it.maxScore) : outOf;
    const norm = (Math.max(0, Number(it.score) || 0) / maxS) * outOf;
    const arr = byType.get(t) || [];
    arr.push(norm);
    byType.set(t, arr);
    if (typeof it.weightPct === 'number' && it.weightPct > 0 && !explicitWeights.has(t)) {
      explicitWeights.set(t, it.weightPct);
    }
  }

  let weightedSum = 0;
  let totalWeight = 0;
  let caSum = 0;
  let caWeight = 0;
  let examSum = 0;
  let examWeight = 0;
  const breakdown: Record<string, { averageOutOf20: number; weightPct: number; count: number }> = {};

  const fallbackWeights: Record<string, number> = { ...DEFAULT_PRIMARY_WEIGHTS };
  for (const [t, scores] of byType.entries()) {
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const w =
      (weights as Record<string, number | undefined>)[t] ??
      explicitWeights.get(t) ??
      fallbackWeights[t] ??
      10;
    const safeW = w > 0 ? w : 10;
    weightedSum += avg * safeW;
    totalWeight += safeW;
    breakdown[t] = {
      averageOutOf20: Math.round(avg * 100) / 100,
      weightPct: safeW,
      count: scores.length,
    };
    if (t === 'term_exam' || t === 'final_exam' || t === 'midterm') {
      examSum += avg * safeW;
      examWeight += safeW;
    } else {
      caSum += avg * safeW;
      caWeight += safeW;
    }
  }

  const finalScore = totalWeight > 0 ? weightedSum / totalWeight : 0;
  return {
    weightedScore: Math.round(finalScore * 100) / 100,
    maxOutOf: outOf,
    caAverage: caWeight > 0 ? Math.round((caSum / caWeight) * 100) / 100 : 0,
    examAverage: examWeight > 0 ? Math.round((examSum / examWeight) * 100) / 100 : 0,
    totalWeightUsed: totalWeight,
    breakdown,
  };
}

export function computeAttendanceSummary(rows: Array<{ status: string }>) {
  let present = 0;
  let absent = 0;
  let late = 0;
  let excused = 0;
  for (const r of rows) {
    const s = String(r.status || '').toLowerCase();
    if (s === 'present') present++;
    else if (s === 'absent') absent++;
    else if (s === 'late') late++;
    else if (s === 'excused') excused++;
  }
  const total = present + absent + late + excused;
  const attended = present + late;
  const ratePct = total > 0 ? Math.round((attended / total) * 1000) / 10 : null;
  return { total, present, absent, late, excused, ratePct };
}

export function evaluatePromotionEligibility(params: {
  levelCode: string;
  averageScore: number | null;
  attendanceRate: number | null;
  policy: {
    requireNumericAverage?: boolean;
    minAverageOutOf20?: number;
    minAttendancePct?: number;
    requireTeacherAssessment?: boolean;
  };
}): { recommendedDecision: 'promoted' | 'repeated' | 'review'; reason: string } {
  const { levelCode, averageScore, attendanceRate, policy } = params;
  if (levelCode === 'nursery' || policy.requireNumericAverage === false) {
    return {
      recommendedDecision: 'review',
      reason: 'Nursery progression requires teacher developmental assessment and head teacher approval.',
    };
  }
  const minAvg = Number(policy.minAverageOutOf20 ?? 10);
  const minAtt = Number(policy.minAttendancePct ?? 0);
  if (averageScore === null || averageScore === undefined) {
    return { recommendedDecision: 'review', reason: 'No approved assessment average found for promotion evaluation.' };
  }
  if (averageScore < minAvg) {
    return {
      recommendedDecision: 'repeated',
      reason: `Average (${averageScore.toFixed(2)}/20) is below configured threshold (${minAvg}/20).`,
    };
  }
  if (minAtt > 0 && attendanceRate !== null && attendanceRate < minAtt) {
    return {
      recommendedDecision: 'review',
      reason: `Average passes (${averageScore.toFixed(2)}/20), but attendance (${attendanceRate}%) is below ${minAtt}%. Head teacher review required.`,
    };
  }
  return {
    recommendedDecision: 'promoted',
    reason: `Meets configured promotion criteria (Average ${averageScore.toFixed(2)}/20 >= ${minAvg}/20).`,
  };
}

export function canRoleViewMedical(role: string, dutyPostCode?: string, scopeAllows = false, isParentOfStudent = false): boolean {
  if (isParentOfStudent || scopeAllows) return true;
  if (MEDICAL_PRIVILEGED_ROLES.has(role)) return true;
  if (dutyPostCode && MEDICAL_PRIVILEGED_ROLES.has(dutyPostCode)) return true;
  return false;
}

export function maskStudentMedicalFields<T extends Record<string, any>>(row: T, allowMedical: boolean): T {
  if (allowMedical) return row;
  return {
    ...row,
    medical_notes: row.medical_notes ? '[Restricted — Authorized Staff Only]' : '',
    allergies: row.allergies ? '[Restricted — Authorized Staff Only]' : '',
    medicalRestricted: true,
  };
}

export async function getSchoolEnabledLevels(schoolId: string) {
  const rows = await dbQueryAll<any>(
    `SELECT sel.*, el.name as level_name, el.name_fr as level_name_fr, el.assessment_mode,
            el.age_range_min, el.age_range_max, el.is_active as global_active, el.sort_order
     FROM school_education_levels sel
     JOIN education_levels el ON el.code = sel.education_level_code
     WHERE sel.school_id = ?
     ORDER BY el.sort_order ASC`,
    [schoolId]
  ).catch(() => []);

  return rows.map((r) => ({
    id: r.id,
    schoolId: r.school_id,
    educationLevelId: r.education_level_id,
    code: r.education_level_code,
    name: r.level_name,
    nameFr: r.level_name_fr,
    assessmentMode: r.assessment_mode,
    ageRangeMin: r.age_range_min,
    ageRangeMax: r.age_range_max,
    isEnabled: Number(r.is_enabled || 0) === 1 && Number(r.global_active || 0) === 1,
    schoolEnabled: Number(r.is_enabled || 0) === 1,
    globalActive: Number(r.global_active || 0) === 1,
    namingConvention: r.naming_convention || '',
    reportLanguageMode: r.report_language_mode || 'bilingual',
    gradingConfig: safeJsonParse(r.grading_config_json, {}),
    promotionConfig: safeJsonParse(r.promotion_config_json, {}),
    admissionRequirements: safeJsonParse<string[]>(r.admission_requirements_json, []),
    attendanceConfig: safeJsonParse(r.attendance_config_json, {}),
    timetableConfig: safeJsonParse(r.timetable_config_json, {}),
    feePolicy: safeJsonParse(r.fee_policy_json, {}),
    assessmentConfig: safeJsonParse(r.assessment_config_json, {}),
    studentPortalEnabled: Number(r.student_portal_enabled ?? 1) === 1,
    parentPortalEnabled: Number(r.parent_portal_enabled ?? 1) === 1,
    moduleFlags: safeJsonParse(r.module_flags_json, {}),
    updatedBy: r.updated_by,
    updatedAt: r.updated_at,
  }));
}

export async function isLevelEnabledForSchool(schoolId: string, levelCode: string): Promise<boolean> {
  const row = await dbQueryOne<{ is_enabled: number; global_active: number }>(
    `SELECT sel.is_enabled, el.is_active as global_active
     FROM school_education_levels sel
     JOIN education_levels el ON el.code = sel.education_level_code
     WHERE sel.school_id = ? AND sel.education_level_code = ?`,
    [schoolId, normalizeLevelCode(levelCode)]
  ).catch(() => undefined);
  if (!row) {
    // Backward compatibility: if secondary row hasn't been seeded yet, keep secondary open
    return normalizeLevelCode(levelCode) === 'secondary';
  }
  return Number(row.is_enabled || 0) === 1 && Number(row.global_active || 0) === 1;
}

export async function checkUserEducationScope(params: {
  schoolId: string;
  userId: string;
  role: string;
  dutyPostCode?: string;
  levelCode: string;
  classLevelId?: string;
}): Promise<{ allowed: boolean; canViewMedical: boolean; reason?: string }> {
  const levelCode = normalizeLevelCode(params.levelCode);
  if (params.role === 'super_admin') {
    return { allowed: true, canViewMedical: true };
  }

  const enabled = await isLevelEnabledForSchool(params.schoolId, levelCode);
  if (!enabled) {
    return {
      allowed: false,
      canViewMedical: false,
      reason: `Education level '${levelCode}' is not enabled for this school.`,
    };
  }

  // Check if any explicit scopes exist for this user or role inside the school
  const roleCodes = Array.from(new Set([params.role, params.dutyPostCode || ''].filter(Boolean)));
  const scopes = await dbQueryAll<any>(
    `SELECT * FROM education_level_role_scopes
     WHERE school_id = ? AND (user_id = ? OR (user_id = '' AND role_code IN (${roleCodes.map(() => '?').join(',')})))`,
    [params.schoolId, params.userId, ...roleCodes]
  ).catch(() => []);

  if (scopes.length === 0) {
    // Implicit level scoping for dedicated coordinator/teacher roles when no explicit override exists
    if (params.role === 'nursery_teacher' || params.role === 'nursery_coordinator') {
      const ok = levelCode === 'nursery';
      return {
        allowed: ok,
        canViewMedical: canRoleViewMedical(params.role, params.dutyPostCode),
        reason: ok ? undefined : 'Your role is restricted to Nursery Education.',
      };
    }
    if (params.role === 'primary_teacher' || params.role === 'primary_coordinator') {
      const ok = levelCode === 'primary';
      return {
        allowed: ok,
        canViewMedical: canRoleViewMedical(params.role, params.dutyPostCode),
        reason: ok ? undefined : 'Your role is restricted to Primary Education.',
      };
    }
    if (params.role === 'secondary_teacher') {
      const ok = levelCode === 'secondary';
      return {
        allowed: ok,
        canViewMedical: canRoleViewMedical(params.role, params.dutyPostCode),
        reason: ok ? undefined : 'Your role is restricted to Secondary Education.',
      };
    }
    return {
      allowed: true,
      canViewMedical: canRoleViewMedical(params.role, params.dutyPostCode),
    };
  }

  const matching = scopes.filter((s) => s.education_level_code === levelCode || s.education_level_code === '*');
  if (matching.length === 0) {
    return {
      allowed: false,
      canViewMedical: false,
      reason: `Your assigned scope does not permit access to '${levelCode}' education.`,
    };
  }

  let canMedical = canRoleViewMedical(params.role, params.dutyPostCode);
  let classAllowed = false;
  let hasClassRestriction = false;
  for (const s of matching) {
    if (Number(s.can_view_medical || 0) === 1) canMedical = true;
    const allowedClasses = safeJsonParse<string[]>(s.allowed_class_ids_json, []);
    if (allowedClasses.length > 0) {
      hasClassRestriction = true;
      if (!params.classLevelId || allowedClasses.includes(params.classLevelId)) {
        classAllowed = true;
      }
    } else {
      classAllowed = true;
    }
  }

  if (hasClassRestriction && !classAllowed) {
    return {
      allowed: false,
      canViewMedical: canMedical,
      reason: 'Your assigned scope does not include this class level.',
    };
  }
  return { allowed: true, canViewMedical: canMedical };
}
