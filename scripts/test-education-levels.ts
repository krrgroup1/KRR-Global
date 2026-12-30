import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DEFAULT_PRIMARY_BANDS,
  DEFAULT_PRIMARY_WEIGHTS,
  RECOMMENDED_NURSERY_LEARNING_AREAS,
  RECOMMENDED_NURSERY_SCALES,
  RECOMMENDED_PRIMARY_SUBJECTS,
  buildAdmissionNumber,
  buildTeacherEmployeeCode,
  canRoleViewMedical,
  computeAttendanceSummary,
  computeMarksProgressPct,
  computePrimarySubjectWeightedScore,
  computeSecondaryLetterAndGpa,
  deduplicateStudentTeacherIds,
  evaluateGradeFromBands,
  evaluateMultiSubjectMarksCompleteness,
  evaluatePromotionEligibility,
  generateVerificationCode,
  maskStudentMedicalFields,
  normalizeLevelCode,
} from '../server/services/educationService.ts';

// 1. Admission number prefixes & uniqueness
const nurAdm = buildAdmissionNumber('nursery', 2026);
const priAdm = buildAdmissionNumber('primary', 2026);
const secAdm = buildAdmissionNumber('secondary', 2026);
assert.match(nurAdm, /^NUR-2026-[A-F0-9]{6}$/);
assert.match(priAdm, /^PRI-2026-[A-F0-9]{6}$/);
assert.match(secAdm, /^SEC-2026-[A-F0-9]{6}$/);
assert.notEqual(buildAdmissionNumber('nursery', 2026), buildAdmissionNumber('nursery', 2026));

// 2. Verification codes
assert.match(generateVerificationCode('NUR'), /^NUR-[A-F0-9]{8}$/);
assert.match(generateVerificationCode('PRI'), /^PRI-[A-F0-9]{8}$/);

// 3. Level code normalization
assert.equal(normalizeLevelCode('  Nursery-1! '), 'nursery_1_');
assert.equal(normalizeLevelCode(''), 'secondary');

// 4. Primary weighted calculation accuracy
const calc = computePrimarySubjectWeightedScore(
  [
    { assessmentType: 'exercise', score: 10, maxScore: 10 }, // 20/20 * weight 10
    { assessmentType: 'ca', score: 15, maxScore: 20 },       // 15/20 * weight 20
    { assessmentType: 'term_exam', score: 14, maxScore: 20 }, // 14/20 * weight 35
  ],
  DEFAULT_PRIMARY_WEIGHTS,
  20
);
// Expected: (20*10 + 15*20 + 14*35) / (10+20+35) = (200 + 300 + 490) / 65 = 990 / 65 = 15.23
assert.equal(calc.weightedScore, 15.23);
assert.equal(calc.totalWeightUsed, 65);
assert.equal(calc.examAverage, 14);
assert.ok(calc.caAverage > 16 && calc.caAverage < 17);

// Empty items guard
assert.equal(computePrimarySubjectWeightedScore([]).weightedScore, 0);

// 5. Grading bands boundary checks
assert.equal(evaluateGradeFromBands(20, DEFAULT_PRIMARY_BANDS).grade, 'A+');
assert.equal(evaluateGradeFromBands(18, DEFAULT_PRIMARY_BANDS).grade, 'A+');
assert.equal(evaluateGradeFromBands(16.5, DEFAULT_PRIMARY_BANDS).grade, 'A');
assert.equal(evaluateGradeFromBands(14, DEFAULT_PRIMARY_BANDS).grade, 'B+');
assert.equal(evaluateGradeFromBands(12, DEFAULT_PRIMARY_BANDS).grade, 'B');
assert.equal(evaluateGradeFromBands(10, DEFAULT_PRIMARY_BANDS).grade, 'C');
assert.equal(evaluateGradeFromBands(9.5, DEFAULT_PRIMARY_BANDS).grade, 'D');
assert.equal(evaluateGradeFromBands(0, DEFAULT_PRIMARY_BANDS).grade, 'D');

// 6. Attendance summary calculation
const att = computeAttendanceSummary([
  { status: 'present' },
  { status: 'present' },
  { status: 'late' },
  { status: 'absent' },
  { status: 'excused' },
]);
assert.equal(att.total, 5);
assert.equal(att.present, 2);
assert.equal(att.late, 1);
assert.equal(att.absent, 1);
assert.equal(att.excused, 1);
assert.equal(att.ratePct, 60);
assert.equal(computeAttendanceSummary([]).ratePct, null);

// 7. Promotion eligibility rules (never auto-promote nursery!)
const nurPromo = evaluatePromotionEligibility({
  levelCode: 'nursery',
  averageScore: 19,
  attendanceRate: 99,
  policy: {},
});
assert.equal(nurPromo.recommendedDecision, 'review');

const priPass = evaluatePromotionEligibility({
  levelCode: 'primary',
  averageScore: 13.5,
  attendanceRate: 90,
  policy: { minAverageOutOf20: 10, minAttendancePct: 75 },
});
assert.equal(priPass.recommendedDecision, 'promoted');

const priFail = evaluatePromotionEligibility({
  levelCode: 'primary',
  averageScore: 8.2,
  attendanceRate: 95,
  policy: { minAverageOutOf20: 10, minAttendancePct: 75 },
});
assert.equal(priFail.recommendedDecision, 'repeated');

const priLowAtt = evaluatePromotionEligibility({
  levelCode: 'primary',
  averageScore: 14,
  attendanceRate: 55,
  policy: { minAverageOutOf20: 10, minAttendancePct: 75 },
});
assert.equal(priLowAtt.recommendedDecision, 'review');

// 8. Medical & allergy privacy RBAC & masking
assert.equal(canRoleViewMedical('super_admin'), true);
assert.equal(canRoleViewMedical('school_nurse'), true);
assert.equal(canRoleViewMedical('nursery_coordinator'), true);
assert.equal(canRoleViewMedical('teacher'), false);
assert.equal(canRoleViewMedical('student'), false);
assert.equal(canRoleViewMedical('teacher', undefined, true), true); // explicit scope grant
assert.equal(canRoleViewMedical('guardian', undefined, false, true), true); // own child

const rawStudent = { id: 'stu_1', first_name: 'Maya', allergies: 'Peanuts', medical_notes: 'Carries inhaler' };
const masked = maskStudentMedicalFields(rawStudent, false);
assert.equal(masked.allergies, '[Restricted — Authorized Staff Only]');
assert.equal(masked.medical_notes, '[Restricted — Authorized Staff Only]');
assert.equal((masked as Record<string, any>).medicalRestricted, true);
const unmasked = maskStudentMedicalFields(rawStudent, true);
assert.equal(unmasked.allergies, 'Peanuts');
assert.equal(unmasked.medical_notes, 'Carries inhaler');

// 9. Teacher management, marks progress & bilingual Nursery/Primary presets
assert.equal(buildTeacherEmployeeCode(0, 2026), 'TCH-2026-001');
assert.equal(buildTeacherEmployeeCode(11, 2026), 'TCH-2026-012');
assert.equal(computeMarksProgressPct(0, 0), 0);
assert.equal(computeMarksProgressPct(15, 30), 50);
assert.equal(computeMarksProgressPct(45, 30), 100);
assert.deepEqual(deduplicateStudentTeacherIds(['stu_1', ' stu_1 ', '', 'stu_2']), ['stu_1', 'stu_2']);

assert.equal(RECOMMENDED_NURSERY_LEARNING_AREAS.length, 16);
assert.equal(RECOMMENDED_NURSERY_SCALES.length, 5);
assert.equal(RECOMMENDED_PRIMARY_SUBJECTS.length, 22);
for (const la of RECOMMENDED_NURSERY_LEARNING_AREAS) {
  assert.ok(la.code && la.name && la.nameFr && la.weeklyHours > 0, `Invalid nursery area preset: ${la.code}`);
}
for (const sub of RECOMMENDED_PRIMARY_SUBJECTS) {
  assert.ok(sub.code && sub.name && sub.nameFr && sub.defaultCoefficient > 0, `Invalid primary subject preset: ${sub.code}`);
}

// 9b. Multi-subject marks completeness gate & secondary grading boundaries
const emptyRoster = evaluateMultiSubjectMarksCompleteness({
  students: [],
  columns: [{ id: 'sub_1', name: 'Maths' }],
  isCellFilled: () => true,
});
assert.equal(emptyRoster.isComplete, false);
assert.equal(emptyRoster.totalCells, 0);

const emptyCols = evaluateMultiSubjectMarksCompleteness({
  students: [{ id: 'stu_1', fullName: 'Alice Ngong' }],
  columns: [],
  isCellFilled: () => true,
});
assert.equal(emptyCols.isComplete, false);

const filledMap = new Set(['stu_1::math', 'stu_1::eng', 'stu_2::math']);
const partial = evaluateMultiSubjectMarksCompleteness({
  students: [
    { id: 'stu_1', fullName: 'Alice Ngong' },
    { id: 'stu_2', fullName: 'Brian Mbeng' },
  ],
  columns: [
    { id: 'math', name: 'Mathematics' },
    { id: 'eng', name: 'English' },
  ],
  isCellFilled: (s, c) => filledMap.has(`${s}::${c}`),
});
assert.equal(partial.isComplete, false);
assert.equal(partial.totalCells, 4);
assert.equal(partial.filledCells, 3);
assert.equal(partial.missingCount, 1);
assert.equal(partial.completionPct, 75);
assert.deepEqual(partial.missingByStudent, [
  { studentId: 'stu_2', studentName: 'Brian Mbeng', missingColumns: ['English'] },
]);

filledMap.add('stu_2::eng');
const full = evaluateMultiSubjectMarksCompleteness({
  students: [
    { id: 'stu_1', fullName: 'Alice Ngong' },
    { id: 'stu_2', fullName: 'Brian Mbeng' },
  ],
  columns: [
    { id: 'math', name: 'Mathematics' },
    { id: 'eng', name: 'English' },
  ],
  isCellFilled: (s, c) => filledMap.has(`${s}::${c}`),
});
assert.equal(full.isComplete, true);
assert.equal(full.missingCount, 0);
assert.equal(full.completionPct, 100);
assert.equal(full.missingByStudent.length, 0);

assert.equal(computeSecondaryLetterAndGpa(95).gradeLetter, 'A+');
assert.equal(computeSecondaryLetterAndGpa(82).gradeLetter, 'A');
assert.equal(computeSecondaryLetterAndGpa(72).gradeLetter, 'B+');
assert.equal(computeSecondaryLetterAndGpa(62).gradeLetter, 'B');
assert.equal(computeSecondaryLetterAndGpa(52).gradeLetter, 'C');
assert.equal(computeSecondaryLetterAndGpa(42).gradeLetter, 'D');
assert.equal(computeSecondaryLetterAndGpa(20).gradeLetter, 'F');

// 10. Compiled server bundle checks (if built)
if (fs.existsSync('api/_server.mjs')) {
  const bundle = fs.readFileSync('api/_server.mjs', 'utf8');
  for (const needle of [
    '/education/my-levels',
    'nursery_report_cards',
    'primary_report_cards',
    'student_promotions',
    'education_level_role_scopes',
    'teacher_allocations',
    'teacher_student_assignments',
    'marks_review_submissions',
    '/teachers/overview',
    '/teachers/student-assignments/assign',
    '/teachers/marks-sheet',
    '/teachers/marks-sheet/save',
    '/teachers/marks-sheet/submit',
    '/teachers/report-cards/generate-batch',
    '/education/curriculum/seed-presets',
    '/webhooks/whatsapp',
  ]) {
    assert.ok(bundle.includes(needle), `Missing expected bundle symbol: ${needle}`);
  }
  assert.ok(!bundle.includes('FROM results '), 'Bundle still contains stale FROM results query instead of student_results');
  console.log('Bundle check passed: api/_server.mjs contains all Education Levels, Multi-Subject Marks Matrix, Batch Report Cards, Curriculum Preset & WhatsApp routes/tables.');
}

console.log('ALL EDUCATION LEVELS & MULTI-SUBJECT MARKS CHECKS PASSED');
