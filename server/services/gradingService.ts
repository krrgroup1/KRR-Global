import { dbQueryAll, dbQueryOne } from '../db.ts';

export interface GradingBandInput {
  id?: string;
  minMark: number;
  maxMark: number;
  minInclusive: boolean | number;
  maxInclusive: boolean | number;
  gradeLetter: string;
  gpaPoint: number;
  enRemark: string;
  frRemark: string;
  performanceLevel?: string;
  sortOrder?: number;
}

export interface CompetencyRemarkInput {
  id?: string;
  code: string;
  enLabel: string;
  frLabel: string;
  minMark: number;
  maxMark: number;
  minInclusive: boolean | number;
  maxInclusive: boolean | number;
  sortOrder?: number;
}

export interface PerformanceLevelInput {
  id?: string;
  levelCode: string;
  enTitle: string;
  frTitle: string;
  minMark: number;
  maxMark: number;
  enDescription: string;
  frDescription: string;
  sortOrder?: number;
}

export interface ResolvedGradingScale {
  id: string;
  schoolId: string;
  name: string;
  educationSystemId?: string | null;
  maxMark: number;
  passMark: number;
  roundingPrecision: number;
  bands: GradingBandInput[];
  competencyRemarks: CompetencyRemarkInput[];
  performanceLevels: PerformanceLevelInput[];
}

export function roundMark(value: number, precision = 2): number {
  const factor = Math.pow(10, Math.max(0, Math.min(4, Number(precision) || 0)));
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

export function matchesInterval(
  mark: number,
  minMark: number,
  maxMark: number,
  minInclusive: boolean | number,
  maxInclusive: boolean | number
): boolean {
  const geMin = minInclusive ? mark >= minMark : mark > minMark;
  const leMax = maxInclusive ? mark <= maxMark : mark < maxMark;
  return geMin && leMax;
}

export function validateBandsNoOverlapOrGaps(
  bands: GradingBandInput[],
  scaleMaxMark: number
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!Array.isArray(bands) || bands.length === 0) {
    return { valid: false, errors: ['At least one grading band is required.'] };
  }

  const sorted = [...bands].sort((a, b) => Number(a.minMark) - Number(b.minMark));

  for (let i = 0; i < sorted.length; i++) {
    const b = sorted[i];
    if (Number.isNaN(Number(b.minMark)) || Number.isNaN(Number(b.maxMark))) {
      errors.push(`Band "${b.gradeLetter}" has invalid numeric bounds.`);
      continue;
    }
    if (Number(b.minMark) >= Number(b.maxMark)) {
      errors.push(`Band "${b.gradeLetter}" has minMark (${b.minMark}) >= maxMark (${b.maxMark}).`);
    }
    if (!String(b.gradeLetter || '').trim()) {
      errors.push(`Band starting at ${b.minMark} is missing a grade letter.`);
    }
  }

  if (Number(sorted[0].minMark) > 0) {
    errors.push(`Scale has an uncovered gap below ${sorted[0].minMark}. First band must start at 0.`);
  }
  const last = sorted[sorted.length - 1];
  if (Number(last.maxMark) < Number(scaleMaxMark) || (Number(last.maxMark) === Number(scaleMaxMark) && !last.maxInclusive)) {
    errors.push(`Top band "${last.gradeLetter}" must cover up to ${scaleMaxMark} inclusively.`);
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    const currMax = Number(curr.maxMark);
    const nextMin = Number(next.minMark);
    const currMaxInc = Boolean(curr.maxInclusive);
    const nextMinInc = Boolean(next.minInclusive);

    if (currMax > nextMin) {
      errors.push(
        `Overlap detected between "${curr.gradeLetter}" (max ${currMax}) and "${next.gradeLetter}" (min ${nextMin}).`
      );
    } else if (currMax === nextMin) {
      if (currMaxInc && nextMinInc) {
        errors.push(
          `Ambiguous boundary overlap at ${currMax}: both "${curr.gradeLetter}" and "${next.gradeLetter}" include ${currMax}.`
        );
      } else if (!currMaxInc && !nextMinInc) {
        errors.push(
          `Gap detected at exact mark ${currMax}: neither "${curr.gradeLetter}" nor "${next.gradeLetter}" includes ${currMax}.`
        );
      }
    } else {
      errors.push(
        `Uncovered gap detected between "${curr.gradeLetter}" (ends at ${currMax}) and "${next.gradeLetter}" (starts at ${nextMin}).`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

export async function getSchoolActiveGradingScale(
  schoolId: string,
  scaleId?: string | null,
  educationSystemId?: string | null
): Promise<ResolvedGradingScale | null> {
  let scaleRow: any = null;
  if (scaleId) {
    scaleRow = await dbQueryOne(
      `SELECT * FROM school_grading_scales WHERE id = ? AND school_id = ?`,
      [scaleId, schoolId]
    );
  }
  if (!scaleRow && educationSystemId) {
    scaleRow = await dbQueryOne(
      `SELECT * FROM school_grading_scales WHERE school_id = ? AND education_system_id = ? AND is_active = 1 ORDER BY is_default DESC LIMIT 1`,
      [schoolId, educationSystemId]
    );
  }
  if (!scaleRow) {
    scaleRow = await dbQueryOne(
      `SELECT * FROM school_grading_scales WHERE school_id = ? AND is_active = 1 ORDER BY is_default DESC, created_at ASC LIMIT 1`,
      [schoolId]
    );
  }
  if (!scaleRow) return null;

  const bandsRaw = await dbQueryAll<any>(
    `SELECT * FROM grading_bands WHERE school_id = ? AND scale_id = ? ORDER BY sort_order ASC, min_mark DESC`,
    [schoolId, scaleRow.id]
  );
  const compRaw = await dbQueryAll<any>(
    `SELECT * FROM competency_remarks WHERE school_id = ? AND scale_id = ? ORDER BY sort_order ASC, min_mark DESC`,
    [schoolId, scaleRow.id]
  );
  const perfRaw = await dbQueryAll<any>(
    `SELECT * FROM performance_level_descriptions WHERE school_id = ? AND scale_id = ? ORDER BY sort_order ASC, min_mark DESC`,
    [schoolId, scaleRow.id]
  );

  return {
    id: scaleRow.id,
    schoolId: scaleRow.school_id,
    name: scaleRow.name,
    educationSystemId: scaleRow.education_system_id || null,
    maxMark: Number(scaleRow.max_mark || 20),
    passMark: Number(scaleRow.pass_mark || 10),
    roundingPrecision: Number(scaleRow.rounding_precision ?? 2),
    bands: bandsRaw.map((b) => ({
      id: b.id,
      minMark: Number(b.min_mark),
      maxMark: Number(b.max_mark),
      minInclusive: Boolean(b.min_inclusive),
      maxInclusive: Boolean(b.max_inclusive),
      gradeLetter: b.grade_letter,
      gpaPoint: Number(b.gpa_point || 0),
      enRemark: b.en_remark,
      frRemark: b.fr_remark,
      performanceLevel: b.performance_level || '',
      sortOrder: Number(b.sort_order || 1),
    })),
    competencyRemarks: compRaw.map((c) => ({
      id: c.id,
      code: c.code,
      enLabel: c.en_label,
      frLabel: c.fr_label,
      minMark: Number(c.min_mark),
      maxMark: Number(c.max_mark),
      minInclusive: Boolean(c.min_inclusive),
      maxInclusive: Boolean(c.max_inclusive),
      sortOrder: Number(c.sort_order || 1),
    })),
    performanceLevels: perfRaw.map((p) => ({
      id: p.id,
      levelCode: p.level_code,
      enTitle: p.en_title,
      frTitle: p.fr_title,
      minMark: Number(p.min_mark),
      maxMark: Number(p.max_mark),
      enDescription: p.en_description,
      frDescription: p.fr_description,
      sortOrder: Number(p.sort_order || 1),
    })),
  };
}

export function evaluateMarkAgainstScale(
  rawMark: number,
  rawMaxMark: number,
  scale: ResolvedGradingScale | null
): {
  normalizedMark: number;
  scaleMaxMark: number;
  percentage: number;
  gradeLetter: string;
  gpaPoint: number;
  enRemark: string;
  frRemark: string;
  competencyCode: string;
  competencyEn: string;
  competencyFr: string;
  performanceLevel: string;
} {
  const effectiveMax = rawMaxMark > 0 ? rawMaxMark : 100;
  const clampedRaw = Math.max(0, Math.min(effectiveMax, Number(rawMark) || 0));
  const pct = roundMark((clampedRaw / effectiveMax) * 100, 2);

  if (!scale || scale.bands.length === 0) {
    // Fallback deterministic mapping
    const mark20 = roundMark((pct / 100) * 20, 2);
    let grade = 'U';
    let gpa = 0;
    let en = 'Below Pass';
    let fr = 'Insuffisant';
    if (pct >= 90) { grade = 'A+'; gpa = 4.0; en = 'Excellent'; fr = 'Très Bien'; }
    else if (pct >= 80) { grade = 'A'; gpa = 3.75; en = 'Very Good'; fr = 'Bien'; }
    else if (pct >= 75) { grade = 'B+'; gpa = 3.5; en = 'Good'; fr = 'Assez Bien'; }
    else if (pct >= 70) { grade = 'B'; gpa = 3.0; en = 'Credit'; fr = 'Assez Bien'; }
    else if (pct >= 60) { grade = 'C+'; gpa = 2.5; en = 'Fairly Good'; fr = 'Passable+'; }
    else if (pct >= 50) { grade = 'C'; gpa = 2.0; en = 'Pass'; fr = 'Passable'; }
    return {
      normalizedMark: mark20,
      scaleMaxMark: 20,
      percentage: pct,
      gradeLetter: grade,
      gpaPoint: gpa,
      enRemark: en,
      frRemark: fr,
      competencyCode: pct >= 90 ? 'CTBA' : pct >= 80 ? 'CBA' : pct >= 70 ? 'CA' : pct >= 50 ? 'CMA' : 'CNA',
      competencyEn: en,
      competencyFr: fr,
      performanceLevel: pct >= 80 ? 'LEVEL IV' : pct >= 70 ? 'LEVEL III' : pct >= 50 ? 'LEVEL II' : 'LEVEL I',
    };
  }

  const normalized = roundMark((clampedRaw / effectiveMax) * scale.maxMark, scale.roundingPrecision);
  const matchedBand =
    scale.bands.find((b) => matchesInterval(normalized, b.minMark, b.maxMark, b.minInclusive, b.maxInclusive)) ||
    scale.bands[scale.bands.length - 1];

  const matchedComp = scale.competencyRemarks.find((c) =>
    matchesInterval(normalized, c.minMark, c.maxMark, c.minInclusive, c.maxInclusive)
  );

  return {
    normalizedMark: normalized,
    scaleMaxMark: scale.maxMark,
    percentage: pct,
    gradeLetter: matchedBand?.gradeLetter || 'U',
    gpaPoint: Number(matchedBand?.gpaPoint || 0),
    enRemark: matchedBand?.enRemark || '',
    frRemark: matchedBand?.frRemark || '',
    competencyCode: matchedComp?.code || '',
    competencyEn: matchedComp?.enLabel || '',
    competencyFr: matchedComp?.frLabel || '',
    performanceLevel: matchedBand?.performanceLevel || 'LEVEL II',
  };
}
