import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { resolveSafeImageBuffer } from './receiptPdfService.ts';

export type EducationDivision = 'nursery' | 'primary' | 'secondary';
export type RankingPolicy = 'competition_113' | 'dense_112';
export type HonourAwardTier = 'class_honour' | 'silver_honour' | 'gold_honour';

export interface StudentSubjectMarkInput {
  studentId: string;
  studentName: string;
  admissionNumber?: string;
  educationLevelCode: EducationDivision;
  classSectionId: string;
  classLabel: string;
  tradeSpecialization?: string;
  resultStatus?: 'active' | 'withdrawn' | 'disqualified' | string;
  subjectId: string;
  subjectName: string;
  score: number | null | undefined;
  maxMark: number;
  coefficient: number;
  isApproved: boolean;
}

export interface RankedSubjectEntry {
  studentId: string;
  subjectId: string;
  subjectName: string;
  normalizedScore: number;
  scaleMax: number;
  coefficient: number;
  subjectRank: number;
  subjectClassSize: number;
}

export interface RankedStudentSummary {
  studentId: string;
  studentName: string;
  admissionNumber: string;
  educationLevelCode: EducationDivision;
  classSectionId: string;
  classLabel: string;
  tradeSpecialization: string;
  resultStatus: string;
  subjectsCount: number;
  totalCoefficient: number;
  weightedTotal: number;
  averageScore: number;
  scaleMax: number;
  hasMissingMarks: boolean;
  eligibleForHonours: boolean;
  classRank: number | null;
  classSize: number;
  divisionRank: number | null;
  divisionSize: number;
  tradeRank: number | null;
  tradeSize: number;
  honourTiers: HonourAwardTier[];
}

export interface ComputedRankingResult {
  rankingPolicy: RankingPolicy;
  scaleMax: number;
  studentSummaries: RankedStudentSummary[];
  subjectRanks: RankedSubjectEntry[];
  honourAwardsToIssue: Array<{
    studentId: string;
    studentName: string;
    admissionNumber: string;
    educationLevelCode: EducationDivision;
    classSectionId: string;
    classLabel: string;
    tradeSpecialization: string;
    awardTier: HonourAwardTier;
    awardTitle: string;
    classRank: number | null;
    classSize: number;
    divisionRank: number | null;
    divisionSize: number;
    averageScore: number;
    scaleMax: number;
  }>;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Assigns deterministic ranks with explicit tie policy:
 * - competition_113: 1, 1, 3 (standard academic ranking)
 * - dense_112: 1, 1, 2
 */
export function assignRanksWithPolicy<T>(
  items: T[],
  getScore: (item: T) => number,
  policy: RankingPolicy = 'competition_113'
): Map<T, number> {
  const sorted = [...items].sort((a, b) => getScore(b) - getScore(a));
  const ranks = new Map<T, number>();
  let currentRank = 0;
  let prevScore: number | null = null;
  for (let i = 0; i < sorted.length; i++) {
    const score = round2(getScore(sorted[i]));
    if (prevScore === null || score < prevScore) {
      currentRank = policy === 'dense_112' ? currentRank + 1 : i + 1;
      prevScore = score;
    }
    ranks.set(sorted[i], currentRank);
  }
  return ranks;
}

/**
 * Pure, auditable academic ranking & Honour Roll eligibility engine.
 * Strictly separates Nursery, Primary, and Secondary divisions — never mixes them.
 */
export function computeAcademicRankingsAndHonours(
  rawMarks: StudentSubjectMarkInput[],
  options: { scaleMax?: number; rankingPolicy?: RankingPolicy; requireCompleteMarks?: boolean } = {}
): ComputedRankingResult {
  const scaleMax = Number(options.scaleMax) > 0 ? Number(options.scaleMax) : 20;
  const rankingPolicy: RankingPolicy = options.rankingPolicy === 'dense_112' ? 'dense_112' : 'competition_113';
  const requireCompleteMarks = options.requireCompleteMarks ?? false;

  // Use approved marks only
  const approved = rawMarks.filter((m) => m.isApproved);

  // Track unique subjects per class so missing marks can be detected honestly
  const classSubjects = new Map<string, Set<string>>();
  for (const m of approved) {
    const key = `${m.educationLevelCode}::${m.classSectionId}`;
    if (!classSubjects.has(key)) classSubjects.set(key, new Set());
    classSubjects.get(key)!.add(m.subjectId);
  }

  // Group marks by student
  const byStudent = new Map<string, StudentSubjectMarkInput[]>();
  for (const m of approved) {
    if (!byStudent.has(m.studentId)) byStudent.set(m.studentId, []);
    byStudent.get(m.studentId)!.push(m);
  }

  const summaries: RankedStudentSummary[] = [];
  const subjectRanks: RankedSubjectEntry[] = [];

  // Subject-level rankings per class (never cross-division or cross-class)
  const subjectBuckets = new Map<string, Array<{ studentId: string; subjectId: string; subjectName: string; norm: number; coef: number }>>();

  for (const [studentId, marks] of byStudent.entries()) {
    const first = marks[0];
    const div: EducationDivision =
      first.educationLevelCode === 'nursery' || first.educationLevelCode === 'primary'
        ? first.educationLevelCode
        : 'secondary';
    const status = String(first.resultStatus || 'active').toLowerCase();
    const expectedSubjects = classSubjects.get(`${div}::${first.classSectionId}`)?.size || 0;

    let weightedTotal = 0;
    let totalCoef = 0;
    let recordedSubjects = 0;
    let hasMissingMarks = false;

    for (const m of marks) {
      if (m.score === null || m.score === undefined || Number.isNaN(Number(m.score))) {
        hasMissingMarks = true;
        continue;
      }
      const effMax = Number(m.maxMark) > 0 ? Number(m.maxMark) : scaleMax;
      const coef = Number(m.coefficient) > 0 ? Number(m.coefficient) : 1;
      const norm = round2((Math.max(0, Math.min(effMax, Number(m.score))) / effMax) * scaleMax);

      weightedTotal += norm * coef;
      totalCoef += coef;
      recordedSubjects += 1;

      if (status === 'active') {
        const subKey = `${div}::${first.classSectionId}::${m.subjectId}`;
        if (!subjectBuckets.has(subKey)) subjectBuckets.set(subKey, []);
        subjectBuckets.get(subKey)!.push({
          studentId,
          subjectId: m.subjectId,
          subjectName: m.subjectName,
          norm,
          coef,
        });
      }
    }

    if (recordedSubjects < expectedSubjects) {
      hasMissingMarks = true;
    }

    const avg = totalCoef > 0 ? round2(weightedTotal / totalCoef) : 0;
    const eligible = status === 'active' && totalCoef > 0 && (!requireCompleteMarks || !hasMissingMarks);

    summaries.push({
      studentId,
      studentName: first.studentName,
      admissionNumber: first.admissionNumber || '',
      educationLevelCode: div,
      classSectionId: first.classSectionId,
      classLabel: first.classLabel,
      tradeSpecialization: (first.tradeSpecialization || '').trim(),
      resultStatus: status,
      subjectsCount: recordedSubjects,
      totalCoefficient: round2(totalCoef),
      weightedTotal: round2(weightedTotal),
      averageScore: avg,
      scaleMax,
      hasMissingMarks,
      eligibleForHonours: eligible,
      classRank: null,
      classSize: 0,
      divisionRank: null,
      divisionSize: 0,
      tradeRank: null,
      tradeSize: 0,
      honourTiers: [],
    });
  }

  // Assign subject ranks inside each class
  for (const [, bucket] of subjectBuckets.entries()) {
    const rankMap = assignRanksWithPolicy(bucket, (b) => b.norm, rankingPolicy);
    for (const row of bucket) {
      subjectRanks.push({
        studentId: row.studentId,
        subjectId: row.subjectId,
        subjectName: row.subjectName,
        normalizedScore: row.norm,
        scaleMax,
        coefficient: row.coef,
        subjectRank: rankMap.get(row) || 0,
        subjectClassSize: bucket.length,
      });
    }
  }

  // Class-level ranking (separate per division + classSectionId)
  const classGroups = new Map<string, RankedStudentSummary[]>();
  const divisionGroups = new Map<EducationDivision, RankedStudentSummary[]>();
  const tradeGroups = new Map<string, RankedStudentSummary[]>();

  for (const s of summaries) {
    if (!s.eligibleForHonours) continue;
    const ck = `${s.educationLevelCode}::${s.classSectionId}`;
    if (!classGroups.has(ck)) classGroups.set(ck, []);
    classGroups.get(ck)!.push(s);

    if (!divisionGroups.has(s.educationLevelCode)) divisionGroups.set(s.educationLevelCode, []);
    divisionGroups.get(s.educationLevelCode)!.push(s);

    if (s.tradeSpecialization) {
      const tk = `${s.educationLevelCode}::${s.tradeSpecialization.toLowerCase()}`;
      if (!tradeGroups.has(tk)) tradeGroups.set(tk, []);
      tradeGroups.get(tk)!.push(s);
    }
  }

  const honourAwardsToIssue: ComputedRankingResult['honourAwardsToIssue'] = [];

  for (const group of classGroups.values()) {
    const rankMap = assignRanksWithPolicy(group, (g) => g.averageScore, rankingPolicy);
    for (const s of group) {
      s.classRank = rankMap.get(s) || null;
      s.classSize = group.length;
      if (s.classRank !== null && s.classRank <= 3) {
        s.honourTiers.push('class_honour');
      }
      if (s.classRank === 1) {
        s.honourTiers.push('silver_honour');
      }
    }
  }

  for (const group of divisionGroups.values()) {
    const rankMap = assignRanksWithPolicy(group, (g) => g.averageScore, rankingPolicy);
    for (const s of group) {
      s.divisionRank = rankMap.get(s) || null;
      s.divisionSize = group.length;
      if (s.divisionRank === 1) {
        s.honourTiers.push('gold_honour');
      }
    }
  }

  for (const group of tradeGroups.values()) {
    const rankMap = assignRanksWithPolicy(group, (g) => g.averageScore, rankingPolicy);
    for (const s of group) {
      s.tradeRank = rankMap.get(s) || null;
      s.tradeSize = group.length;
    }
  }

  const tierTitle = (tier: HonourAwardTier, div: EducationDivision): string => {
    const divLabel = div.charAt(0).toUpperCase() + div.slice(1);
    if (tier === 'gold_honour') return `Gold Honour Roll — #1 Overall in ${divLabel} Division`;
    if (tier === 'silver_honour') return `Silver Honour Roll — #1 Top Student in Class`;
    return `Class Honour Roll — Top 3 Academic Excellence`;
  };

  for (const s of summaries) {
    for (const tier of s.honourTiers) {
      honourAwardsToIssue.push({
        studentId: s.studentId,
        studentName: s.studentName,
        admissionNumber: s.admissionNumber,
        educationLevelCode: s.educationLevelCode,
        classSectionId: s.classSectionId,
        classLabel: s.classLabel,
        tradeSpecialization: s.tradeSpecialization,
        awardTier: tier,
        awardTitle: tierTitle(tier, s.educationLevelCode),
        classRank: s.classRank,
        classSize: s.classSize,
        divisionRank: s.divisionRank,
        divisionSize: s.divisionSize,
        averageScore: s.averageScore,
        scaleMax: s.scaleMax,
      });
    }
  }

  return {
    rankingPolicy,
    scaleMax,
    studentSummaries: summaries,
    subjectRanks,
    honourAwardsToIssue,
  };
}

export interface HonourRollPdfInput {
  certificateNumber: string;
  verificationCode: string;
  verifyBaseUrl: string;
  schoolName: string;
  schoolMotto?: string;
  schoolLogoUrl?: string | null;
  schoolStampUrl?: string | null;
  studentName: string;
  admissionNumber?: string;
  educationLevelCode: EducationDivision;
  classLabel: string;
  tradeSpecialization?: string;
  academicYearLabel?: string;
  termLabel?: string;
  awardTier: HonourAwardTier;
  awardTitle: string;
  classRank?: number | null;
  classSize?: number | null;
  divisionRank?: number | null;
  divisionSize?: number | null;
  averageScore: number;
  scaleMax: number;
  status: string;
  revokeReason?: string | null;
  issueDate: string;
  signatoryName?: string;
  signatoryTitle?: string;
  signatorySignatureUrl?: string | null;
}

const TIER_PALETTES: Record<HonourAwardTier, { bg: string; outer: string; inner: string; accent: string; badge: string; label: string }> = {
  gold_honour: {
    bg: '#fffdf4',
    outer: '#855806',
    inner: '#d4a017',
    accent: '#b47d0d',
    badge: '#0f2744',
    label: 'GOLD HONOUR ROLL CERTIFICATE',
  },
  silver_honour: {
    bg: '#f8fafc',
    outer: '#334155',
    inner: '#94a3b8',
    accent: '#475569',
    badge: '#1e3a5f',
    label: 'SILVER HONOUR ROLL CERTIFICATE',
  },
  class_honour: {
    bg: '#f8fbff',
    outer: '#0f2744',
    inner: '#3b82f6',
    accent: '#1d4ed8',
    badge: '#0f2744',
    label: 'CLASS HONOUR ROLL CERTIFICATE',
  },
};

export async function generateHonourRollPdf(input: HonourRollPdfInput): Promise<Buffer> {
  const palette = TIER_PALETTES[input.awardTier] || TIER_PALETTES.class_honour;
  const [logoBuf, stampBuf, sigBuf, qrBuf] = await Promise.all([
    resolveSafeImageBuffer(input.schoolLogoUrl),
    resolveSafeImageBuffer(input.schoolStampUrl),
    resolveSafeImageBuffer(input.signatorySignatureUrl),
    QRCode.toBuffer(
      `${input.verifyBaseUrl.replace(/\/$/, '')}/verify?honour=${encodeURIComponent(input.verificationCode)}`,
      { type: 'png', width: 120, margin: 1, errorCorrectionLevel: 'M' }
    ).catch(() => null),
  ]);

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 34,
      info: {
        Title: `${palette.label} — ${input.studentName}`,
        Author: input.schoolName,
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width;
    const H = doc.page.height;

    doc.rect(0, 0, W, H).fill(palette.bg);
    doc.lineWidth(5).strokeColor(palette.outer).rect(18, 18, W - 36, H - 36).stroke();
    doc.lineWidth(1.5).strokeColor(palette.inner).rect(28, 28, W - 56, H - 56).stroke();

    // Top accent ribbon
    doc.rect(W / 2 - 190, 28, 380, 26).fill(palette.badge);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#ffffff').text(
      `${input.educationLevelCode.toUpperCase()} DIVISION  •  ${input.awardTier.replace('_', ' ').toUpperCase()}`,
      W / 2 - 190,
      36,
      { width: 380, align: 'center', characterSpacing: 1 }
    );

    const st = String(input.status || '').toLowerCase();
    if (st === 'revoked') {
      doc.save();
      doc.translate(W / 2, H / 2).rotate(-22);
      doc.font('Helvetica-Bold').fontSize(78).fillColor('#dc2626').opacity(0.16);
      doc.text('REVOKED', -260, -40, { width: 520, align: 'center' });
      doc.restore();
    } else if (st !== 'issued') {
      doc.save();
      doc.translate(W / 2, H / 2).rotate(-22);
      doc.font('Helvetica-Bold').fontSize(58).fillColor('#475569').opacity(0.12);
      doc.text('DRAFT PREVIEW', -280, -30, { width: 560, align: 'center' });
      doc.restore();
    }
    doc.opacity(1);

    let y = 68;
    if (logoBuf) {
      try {
        doc.image(logoBuf, W / 2 - 26, y, { fit: [52, 52], align: 'center' });
        y += 58;
      } catch {
        // Ignore broken image gracefully
      }
    }

    doc.font('Times-Bold').fontSize(21).fillColor('#0f2744').text(input.schoolName.toUpperCase(), 60, y, {
      width: W - 120,
      align: 'center',
    });
    if (input.schoolMotto) {
      doc.font('Times-Italic').fontSize(10.5).fillColor(palette.accent).text(`"${input.schoolMotto}"`, 60, doc.y + 2, {
        width: W - 120,
        align: 'center',
      });
    }

    doc.font('Helvetica-Bold').fontSize(20).fillColor(palette.outer).text(palette.label, 60, doc.y + 18, {
      width: W - 120,
      align: 'center',
      characterSpacing: 1.5,
    });

    doc.font('Times-Roman').fontSize(12.5).fillColor('#334155').text('is proudly conferred upon', 80, doc.y + 12, {
      width: W - 160,
      align: 'center',
    });

    doc.font('Times-Bold').fontSize(30).fillColor('#0f2744').text(input.studentName, 60, doc.y + 8, {
      width: W - 120,
      align: 'center',
    });

    doc.moveTo(210, doc.y + 4).lineTo(W - 210, doc.y + 4).lineWidth(1.2).strokeColor(palette.inner).stroke();

    doc.font('Helvetica-Bold').fontSize(12.5).fillColor(palette.accent).text(input.awardTitle, 80, doc.y + 14, {
      width: W - 160,
      align: 'center',
    });

    const statsParts = [
      `Class: ${input.classLabel}`,
      input.tradeSpecialization ? `Trade: ${input.tradeSpecialization}` : '',
      `Average: ${input.averageScore.toFixed(2)} / ${input.scaleMax}`,
      input.classRank ? `Class Position: #${input.classRank}${input.classSize ? ` of ${input.classSize}` : ''}` : '',
      input.divisionRank ? `Division Position: #${input.divisionRank}${input.divisionSize ? ` of ${input.divisionSize}` : ''}` : '',
    ].filter(Boolean);

    doc.font('Helvetica').fontSize(10).fillColor('#334155').text(statsParts.join('   •   '), 70, doc.y + 10, {
      width: W - 140,
      align: 'center',
    });

    const periodLine = [
      input.academicYearLabel ? `Academic Year: ${input.academicYearLabel}` : '',
      input.termLabel ? `Term: ${input.termLabel}` : '',
      `Award No: ${input.certificateNumber}`,
      `Date: ${input.issueDate}`,
    ]
      .filter(Boolean)
      .join('   |   ');
    doc.font('Helvetica').fontSize(8.5).fillColor('#64748b').text(periodLine, 70, doc.y + 8, {
      width: W - 140,
      align: 'center',
    });

    if (st === 'revoked' && input.revokeReason) {
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#b91c1c').text(`REVOKED: ${input.revokeReason}`, 90, doc.y + 8, {
        width: W - 180,
        align: 'center',
      });
    }

    const footerY = H - 134;
    if (qrBuf) {
      doc.image(qrBuf, 62, footerY, { width: 70, height: 70 });
      doc.font('Helvetica-Bold').fontSize(7).fillColor('#0f2744').text('SCAN TO VERIFY', 46, footerY + 74, {
        width: 102,
        align: 'center',
      });
      doc.font('Courier').fontSize(6.5).fillColor('#64748b').text(input.verificationCode, 42, footerY + 84, {
        width: 110,
        align: 'center',
      });
    }

    if (stampBuf) {
      try {
        doc.image(stampBuf, W / 2 - 42, footerY - 8, { fit: [84, 84], align: 'center' });
      } catch {
        // Skip invalid image
      }
    }

    const sigX = W - 275;
    if (sigBuf) {
      try {
        doc.image(sigBuf, sigX + 42, footerY - 8, { fit: [130, 48], align: 'center' });
      } catch {
        // Skip invalid image
      }
    }
    doc.moveTo(sigX + 10, footerY + 46).lineTo(sigX + 210, footerY + 46).lineWidth(0.8).strokeColor('#334155').stroke();
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f2744').text(
      input.signatoryName || 'Authorized Signatory',
      sigX,
      footerY + 52,
      { width: 220, align: 'center' }
    );
    doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(
      input.signatoryTitle || 'Principal / Proprietor',
      sigX,
      footerY + 66,
      { width: 220, align: 'center' }
    );

    doc.end();
  });
}
