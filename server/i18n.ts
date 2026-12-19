import { dbQueryAll } from './db.ts';

export type SupportedLang = 'en' | 'fr';
export type ReportLanguageMode = 'en' | 'fr' | 'bilingual' | 'section_based';

export interface TranslationEntry {
  key: string;
  namespace: string;
  en: string;
  fr: string;
  context?: string;
}

export const DEFAULT_TRANSLATION_ENTRIES: TranslationEntry[] = [
  // Cover & Institutional Header
  { key: 'rc.republic', namespace: 'cover', en: 'REPUBLIC OF CAMEROON', fr: 'RÉPUBLIQUE DU CAMEROUN' },
  { key: 'rc.motto_national', namespace: 'cover', en: 'Peace - Work - Fatherland', fr: 'Paix - Travail - Patrie' },
  { key: 'rc.ministry', namespace: 'cover', en: 'MINISTRY OF SECONDARY EDUCATION', fr: 'MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES' },
  { key: 'rc.delegation', namespace: 'cover', en: 'REGIONAL DELEGATION OF EDUCATION', fr: 'DÉLÉGATION RÉGIONALE DES ENSEIGNEMENTS' },
  { key: 'rc.report_card_title', namespace: 'cover', en: 'TERM ACADEMIC REPORT CARD', fr: 'BULLETIN DE NOTES SCOLAIRE' },
  { key: 'rc.official_transcript_sub', namespace: 'cover', en: 'Official Academic & Conduct Evaluation Record', fr: 'Relevé Officiel d\'Évaluation Académique et de Conduite' },
  { key: 'rc.academic_year', namespace: 'cover', en: 'Academic Year', fr: 'Année Scolaire' },
  { key: 'rc.period', namespace: 'cover', en: 'Academic Period', fr: 'Période / Trimestre' },
  { key: 'rc.student_identity', namespace: 'cover', en: 'Student Identification & Enrolment', fr: 'Identification de l\'Élève et Inscription' },
  { key: 'rc.full_name', namespace: 'cover', en: 'Full Name', fr: 'Nom et Prénoms' },
  { key: 'rc.dob', namespace: 'cover', en: 'Date of Birth', fr: 'Date de Naissance' },
  { key: 'rc.pob', namespace: 'cover', en: 'Place of Birth', fr: 'Lieu de Naissance' },
  { key: 'rc.gender', namespace: 'cover', en: 'Gender', fr: 'Sexe' },
  { key: 'rc.matricule', namespace: 'cover', en: 'Student ID / Matricule', fr: 'Matricule / Identifiant Unique' },
  { key: 'rc.repeater', namespace: 'cover', en: 'Repeater', fr: 'Redoublant(e)' },
  { key: 'rc.yes', namespace: 'common', en: 'Yes', fr: 'Oui' },
  { key: 'rc.no', namespace: 'common', en: 'No', fr: 'Non' },
  { key: 'rc.class_level', namespace: 'cover', en: 'Class / Level', fr: 'Classe / Niveau' },
  { key: 'rc.section_stream', namespace: 'cover', en: 'Section / Trade', fr: 'Section / Filière' },
  { key: 'rc.parent_guardian', namespace: 'cover', en: 'Parent / Guardian', fr: 'Parent / Tuteur' },
  { key: 'rc.parent_contact', namespace: 'cover', en: 'Guardian Contact', fr: 'Contact du Tuteur' },
  { key: 'rc.address', namespace: 'cover', en: 'Residential Address', fr: 'Adresse' },

  // Academic Evaluation Table
  { key: 'rc.academic_eval_title', namespace: 'academic', en: 'Academic Performance & Subject Evaluation', fr: 'Performance Académique et Évaluation par Matière' },
  { key: 'rc.col_code', namespace: 'academic', en: 'Code', fr: 'Code' },
  { key: 'rc.col_subject', namespace: 'academic', en: 'Subject / Discipline', fr: 'Matière / Discipline' },
  { key: 'rc.col_coeff', namespace: 'academic', en: 'Coef', fr: 'Coef' },
  { key: 'rc.col_ca', namespace: 'academic', en: 'CA', fr: 'Éval. Cont.' },
  { key: 'rc.col_exam', namespace: 'academic', en: 'Exam', fr: 'Examen' },
  { key: 'rc.col_theory', namespace: 'academic', en: 'Theory', fr: 'Théorie' },
  { key: 'rc.col_practical', namespace: 'academic', en: 'Practical', fr: 'Pratique' },
  { key: 'rc.col_workshop', namespace: 'academic', en: 'Workshop', fr: 'Atelier' },
  { key: 'rc.col_mark', namespace: 'academic', en: 'Mark', fr: 'Note' },
  { key: 'rc.col_max', namespace: 'academic', en: 'Max', fr: 'Barème' },
  { key: 'rc.col_weighted', namespace: 'academic', en: 'Weighted', fr: 'Note Coef.' },
  { key: 'rc.col_percent', namespace: 'academic', en: '%', fr: '%' },
  { key: 'rc.col_grade', namespace: 'academic', en: 'Grade', fr: 'Cote' },
  { key: 'rc.col_competency', namespace: 'academic', en: 'Competency', fr: 'Compétence' },
  { key: 'rc.col_teacher', namespace: 'academic', en: 'Teacher', fr: 'Enseignant' },
  { key: 'rc.col_remarks', namespace: 'academic', en: 'Appreciation', fr: 'Appréciation' },
  { key: 'rc.summary_totals', namespace: 'academic', en: 'Term Summary & Class Standing', fr: 'Bilan Périodique et Classement' },
  { key: 'rc.total_coeff', namespace: 'academic', en: 'Total Coefficients', fr: 'Total Coefficients' },
  { key: 'rc.weighted_average', namespace: 'academic', en: 'Weighted Average', fr: 'Moyenne Pondérée' },
  { key: 'rc.class_position', namespace: 'academic', en: 'Class Position', fr: 'Rang' },
  { key: 'rc.promotion_decision', namespace: 'academic', en: 'Council Decision', fr: 'Décision du Conseil' },

  // Grading Reference & Performance Grid
  { key: 'rc.grading_ref_title', namespace: 'grading', en: 'Grading Key & Performance Grid', fr: 'Code de Notation et Grille de Performance' },
  { key: 'rc.mark_interval', namespace: 'grading', en: 'Mark Scale', fr: 'Intervalle de Note' },
  { key: 'rc.percentage_interval', namespace: 'grading', en: 'Percentage', fr: 'Pourcentage' },
  { key: 'rc.competency_scale_title', namespace: 'grading', en: 'Competency Assessment Legend', fr: 'Légende d\'Évaluation des Compétences' },
  { key: 'rc.performance_levels_title', namespace: 'grading', en: 'Academic Performance Levels', fr: 'Niveaux de Performance Académique' },
  { key: 'rc.rounding_policy', namespace: 'grading', en: 'Rounding & Scale Rule', fr: 'Règle d\'Arrondi et Barème' },

  // Teacher Comment Bank
  { key: 'rc.comment_bank_title', namespace: 'comments', en: 'Bilingual Teacher Comments & Recommendations Bank', fr: 'Banque Bilingue d\'Appréciations et Recommandations' },
  { key: 'rc.comment_bank_note', namespace: 'comments', en: 'NB: Selected codes below highlight official faculty observations recorded for this period.', fr: 'NB : Les codes sélectionnés ci-dessous indiquent les observations officielles retenues pour la période.' },

  // Conduct & Signatures
  { key: 'rc.conduct_eval_title', namespace: 'conduct', en: 'Conduct, Attendance & Behavioural Evaluation', fr: 'Conduite, Assiduité et Évaluation Comportementale' },
  { key: 'rc.attendance_summary', namespace: 'conduct', en: 'Attendance Record', fr: 'Bilan d\'Assiduité' },
  { key: 'rc.present', namespace: 'conduct', en: 'Days Present', fr: 'Jours Présent' },
  { key: 'rc.late', namespace: 'conduct', en: 'Tardies / Late', fr: 'Retards' },
  { key: 'rc.absent', namespace: 'conduct', en: 'Absences', fr: 'Absences' },
  { key: 'rc.attendance_rate', namespace: 'conduct', en: 'Attendance Rate', fr: 'Taux de Présence' },
  { key: 'rc.teacher_observation', namespace: 'conduct', en: 'Class Teacher Observation', fr: 'Observation du Titulaire de Classe' },
  { key: 'rc.principal_decision', namespace: 'conduct', en: 'Principal / Headmaster Approval', fr: 'Visa du Chef d\'Établissement' },
  { key: 'rc.authorized_signatures', namespace: 'conduct', en: 'Authorized Institutional Signatures', fr: 'Signatures Officielles Autorisées' },
  { key: 'rc.verify_authenticity', namespace: 'conduct', en: 'Verify Authenticity via QR or Reference Code', fr: 'Vérifier l\'Authenticité via QR ou Code de Référence' },

  // Back Cover
  { key: 'rc.back_cover_title', namespace: 'back_cover', en: 'Institutional Academic & Technical Pathways', fr: 'Filières Académiques et Techniques de l\'Établissement' },
  { key: 'rc.back_cover_subtitle', namespace: 'back_cover', en: 'Configured Programmes, Workshops & Campus Facilities', fr: 'Programmes Configurés, Ateliers et Infrastructures' },
  { key: 'rc.campus_showcase', namespace: 'back_cover', en: 'Campus & Practical Learning Environment', fr: 'Campus et Environnement de Formation Pratique' },
  { key: 'rc.lab_showcase', namespace: 'back_cover', en: 'Computer & Applied Science Laboratory', fr: 'Laboratoire Informatique et Sciences Appliquées' },
];

export interface ResolvedDictionary {
  en: Record<string, string>;
  fr: Record<string, string>;
}

export async function resolveSchoolTranslations(schoolId: string): Promise<ResolvedDictionary> {
  const enMap: Record<string, string> = {};
  const frMap: Record<string, string> = {};

  for (const item of DEFAULT_TRANSLATION_ENTRIES) {
    enMap[item.key] = item.en;
    frMap[item.key] = item.fr;
  }

  try {
    const baseKeys = await dbQueryAll<{ key_name: string; en_text: string; fr_text: string }>(
      `SELECT key_name, en_text, fr_text FROM translation_keys`
    );
    for (const row of baseKeys) {
      if (row.en_text) enMap[row.key_name] = row.en_text;
      if (row.fr_text) frMap[row.key_name] = row.fr_text;
    }
  } catch {
    // fallback safely to defaults if table is being initialized
  }

  try {
    const overrides = await dbQueryAll<{ language_code: string; key_name: string; translated_text: string }>(
      `SELECT language_code, key_name, translated_text FROM school_translations WHERE school_id = ?`,
      [schoolId]
    );
    for (const row of overrides) {
      if (row.language_code === 'en' && row.translated_text) enMap[row.key_name] = row.translated_text;
      if (row.language_code === 'fr' && row.translated_text) frMap[row.key_name] = row.translated_text;
    }
  } catch {
    // ignore if none
  }

  return { en: enMap, fr: frMap };
}

export function formatBilingualLabel(
  dict: ResolvedDictionary,
  key: string,
  mode: SupportedLang | 'bilingual'
): string {
  const enVal = dict.en[key] || key;
  const frVal = dict.fr[key] || enVal;
  if (mode === 'en') return enVal;
  if (mode === 'fr') return frVal;
  if (enVal.trim().toLowerCase() === frVal.trim().toLowerCase()) return enVal;
  return `${enVal} / ${frVal}`;
}

export async function auditMissingTranslations(schoolId: string): Promise<{
  complete: boolean;
  missingCount: number;
  totalKeys: number;
  completenessPercent: number;
  missingEn: Array<{ entity: string; id: string; field: string }>;
  missingFr: Array<{ entity: string; id: string; field: string }>;
  missingItems: Array<{ entity: string; id: string; missingLang: 'en' | 'fr'; field: string }>;
}> {
  const missingItems: Array<{ entity: string; id: string; missingLang: 'en' | 'fr'; field: string }> = [];
  const resolved = await resolveSchoolTranslations(schoolId);

  const keys = await dbQueryAll<{ id: string; key_name: string; en_text: string; fr_text: string }>(
    `SELECT id, key_name, en_text, fr_text FROM translation_keys`
  );
  for (const k of keys) {
    const enText = resolved.en[k.key_name] ?? k.en_text;
    const frText = resolved.fr[k.key_name] ?? k.fr_text;
    if (!enText?.trim()) missingItems.push({ entity: 'translation_keys', id: k.key_name, missingLang: 'en', field: 'en_text' });
    if (!frText?.trim()) missingItems.push({ entity: 'translation_keys', id: k.key_name, missingLang: 'fr', field: 'fr_text' });
  }

  const bands = await dbQueryAll<{ id: string; grade_letter: string; en_remark: string; fr_remark: string }>(
    `SELECT id, grade_letter, en_remark, fr_remark FROM grading_bands WHERE school_id = ?`,
    [schoolId]
  );
  for (const b of bands) {
    if (!b.en_remark?.trim()) missingItems.push({ entity: 'grading_bands', id: b.grade_letter || b.id, missingLang: 'en', field: 'en_remark' });
    if (!b.fr_remark?.trim()) missingItems.push({ entity: 'grading_bands', id: b.grade_letter || b.id, missingLang: 'fr', field: 'fr_remark' });
  }

  const comp = await dbQueryAll<{ id: string; code: string; en_label: string; fr_label: string }>(
    `SELECT id, code, en_label, fr_label FROM competency_remarks WHERE school_id = ?`,
    [schoolId]
  );
  for (const c of comp) {
    if (!c.en_label?.trim()) missingItems.push({ entity: 'competency_remarks', id: c.code, missingLang: 'en', field: 'en_label' });
    if (!c.fr_label?.trim()) missingItems.push({ entity: 'competency_remarks', id: c.code, missingLang: 'fr', field: 'fr_label' });
  }

  const comments = await dbQueryAll<{ id: string; code: string; en_text: string; fr_text: string }>(
    `SELECT id, code, en_text, fr_text FROM teacher_comments WHERE school_id = ? AND is_active = 1`,
    [schoolId]
  );
  for (const cm of comments) {
    if (!cm.en_text?.trim()) missingItems.push({ entity: 'teacher_comments', id: cm.code, missingLang: 'en', field: 'en_text' });
    if (!cm.fr_text?.trim()) missingItems.push({ entity: 'teacher_comments', id: cm.code, missingLang: 'fr', field: 'fr_text' });
  }

  const criteria = await dbQueryAll<{ id: string; code: string; en_label: string; fr_label: string }>(
    `SELECT id, code, en_label, fr_label FROM report_card_conduct_criteria WHERE school_id = ? AND is_active = 1`,
    [schoolId]
  );
  for (const cr of criteria) {
    if (!cr.en_label?.trim()) missingItems.push({ entity: 'conduct_criteria', id: cr.code, missingLang: 'en', field: 'en_label' });
    if (!cr.fr_label?.trim()) missingItems.push({ entity: 'conduct_criteria', id: cr.code, missingLang: 'fr', field: 'fr_label' });
  }

  const totalKeys = keys.length + bands.length + comp.length + comments.length + criteria.length;
  const totalChecks = totalKeys * 2;
  const completenessPercent = totalChecks > 0
    ? Math.max(0, Math.min(100, Math.round(((totalChecks - missingItems.length) / totalChecks) * 100)))
    : 100;

  return {
    complete: missingItems.length === 0,
    missingCount: missingItems.length,
    totalKeys,
    completenessPercent,
    missingEn: missingItems.filter((i) => i.missingLang === 'en').map(({ entity, id, field }) => ({ entity, id, field })),
    missingFr: missingItems.filter((i) => i.missingLang === 'fr').map(({ entity, id, field }) => ({ entity, id, field })),
    missingItems,
  };
}
