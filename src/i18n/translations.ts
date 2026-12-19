export type ClientLang = 'en' | 'fr';
export type ReportCardLangMode = 'en' | 'fr' | 'bilingual' | 'section_based';

export const CLIENT_DEFAULT_TRANSLATIONS: Record<string, { en: string; fr: string }> = {
  'rc.republic': { en: 'REPUBLIC OF CAMEROON', fr: 'RÉPUBLIQUE DU CAMEROUN' },
  'rc.motto_national': { en: 'Peace - Work - Fatherland', fr: 'Paix - Travail - Patrie' },
  'rc.ministry': { en: 'MINISTRY OF SECONDARY EDUCATION', fr: 'MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES' },
  'rc.delegation': { en: 'REGIONAL DELEGATION OF EDUCATION', fr: 'DÉLÉGATION RÉGIONALE DES ENSEIGNEMENTS' },
  'rc.report_card_title': { en: 'TERM ACADEMIC REPORT CARD', fr: 'BULLETIN DE NOTES SCOLAIRE' },
  'rc.official_transcript_sub': {
    en: 'Official Academic & Conduct Evaluation Record',
    fr: "Relevé Officiel d'Évaluation Académique et de Conduite",
  },
  'rc.academic_year': { en: 'Academic Year', fr: 'Année Scolaire' },
  'rc.period': { en: 'Academic Period', fr: 'Période / Trimestre' },
  'rc.student_identity': { en: 'Student Identification & Enrolment', fr: "Identification de l'Élève et Inscription" },
  'rc.full_name': { en: 'Full Name', fr: 'Nom et Prénoms' },
  'rc.dob': { en: 'Date of Birth', fr: 'Date de Naissance' },
  'rc.pob': { en: 'Place of Birth', fr: 'Lieu de Naissance' },
  'rc.gender': { en: 'Gender', fr: 'Sexe' },
  'rc.matricule': { en: 'Student ID / Matricule', fr: 'Matricule / Identifiant Unique' },
  'rc.repeater': { en: 'Repeater', fr: 'Redoublant(e)' },
  'rc.yes': { en: 'Yes', fr: 'Oui' },
  'rc.no': { en: 'No', fr: 'Non' },
  'rc.class_level': { en: 'Class / Level', fr: 'Classe / Niveau' },
  'rc.section_stream': { en: 'Section / Trade', fr: 'Section / Filière' },
  'rc.parent_guardian': { en: 'Parent / Guardian', fr: 'Parent / Tuteur' },
  'rc.parent_contact': { en: 'Guardian Contact', fr: 'Contact du Tuteur' },
  'rc.address': { en: 'Residential Address', fr: 'Adresse' },

  'rc.academic_eval_title': {
    en: 'Academic Performance & Subject Evaluation',
    fr: 'Performance Académique et Évaluation par Matière',
  },
  'rc.col_code': { en: 'Code', fr: 'Code' },
  'rc.col_subject': { en: 'Subject / Discipline', fr: 'Matière / Discipline' },
  'rc.col_coeff': { en: 'Coef', fr: 'Coef' },
  'rc.col_ca': { en: 'CA', fr: 'Éval. Cont.' },
  'rc.col_exam': { en: 'Exam', fr: 'Examen' },
  'rc.col_theory': { en: 'Theory', fr: 'Théorie' },
  'rc.col_practical': { en: 'Practical', fr: 'Pratique' },
  'rc.col_workshop': { en: 'Workshop', fr: 'Atelier' },
  'rc.col_mark': { en: 'Mark', fr: 'Note' },
  'rc.col_max': { en: 'Max', fr: 'Barème' },
  'rc.col_weighted': { en: 'Weighted', fr: 'Note Coef.' },
  'rc.col_percent': { en: '%', fr: '%' },
  'rc.col_grade': { en: 'Grade', fr: 'Cote' },
  'rc.col_competency': { en: 'Competency', fr: 'Compétence' },
  'rc.col_teacher': { en: 'Teacher', fr: 'Enseignant' },
  'rc.col_remarks': { en: 'Appreciation', fr: 'Appréciation' },
  'rc.summary_totals': { en: 'Term Summary & Class Standing', fr: 'Bilan Périodique et Classement' },
  'rc.total_coeff': { en: 'Total Coefficients', fr: 'Total Coefficients' },
  'rc.weighted_average': { en: 'Weighted Average', fr: 'Moyenne Pondérée' },
  'rc.class_position': { en: 'Class Position', fr: 'Rang' },
  'rc.promotion_decision': { en: 'Council Decision', fr: 'Décision du Conseil' },

  'rc.grading_ref_title': { en: 'Grading Key & Performance Grid', fr: 'Code de Notation et Grille de Performance' },
  'rc.mark_interval': { en: 'Mark Scale', fr: 'Intervalle de Note' },
  'rc.percentage_interval': { en: 'Percentage', fr: 'Pourcentage' },
  'rc.competency_scale_title': {
    en: 'Competency Assessment Legend',
    fr: "Légende d'Évaluation des Compétences",
  },
  'rc.performance_levels_title': { en: 'Academic Performance Levels', fr: 'Niveaux de Performance Académique' },
  'rc.rounding_policy': { en: 'Rounding & Scale Rule', fr: "Règle d'Arrondi et Barème" },

  'rc.comment_bank_title': {
    en: 'Bilingual Teacher Comments & Recommendations Bank',
    fr: "Banque Bilingue d'Appréciations et Recommandations",
  },
  'rc.comment_bank_note': {
    en: 'NB: Selected codes below highlight official faculty observations recorded for this period.',
    fr: 'NB : Les codes sélectionnés ci-dessous indiquent les observations officielles retenues pour la période.',
  },

  'rc.conduct_eval_title': {
    en: 'Conduct, Attendance & Behavioural Evaluation',
    fr: 'Conduite, Assiduité et Évaluation Comportementale',
  },
  'rc.attendance_summary': { en: 'Attendance Record', fr: "Bilan d'Assiduité" },
  'rc.present': { en: 'Days Present', fr: 'Jours Présent' },
  'rc.late': { en: 'Tardies / Late', fr: 'Retards' },
  'rc.absent': { en: 'Absences', fr: 'Absences' },
  'rc.attendance_rate': { en: 'Attendance Rate', fr: 'Taux de Présence' },
  'rc.teacher_observation': { en: 'Class Teacher Observation', fr: 'Observation du Titulaire de Classe' },
  'rc.principal_decision': { en: 'Principal / Headmaster Approval', fr: "Visa du Chef d'Établissement" },
  'rc.authorized_signatures': { en: 'Authorized Institutional Signatures', fr: 'Signatures Officielles Autorisées' },
  'rc.verify_authenticity': {
    en: 'Verify Authenticity via QR or Reference Code',
    fr: "Vérifier l'Authenticité via QR ou Code de Référence",
  },

  'rc.back_cover_title': {
    en: 'Institutional Academic & Technical Pathways',
    fr: "Filières Académiques et Techniques de l'Établissement",
  },
  'rc.back_cover_subtitle': {
    en: 'Configured Programmes, Workshops & Campus Facilities',
    fr: 'Programmes Configurés, Ateliers et Infrastructures',
  },
  'rc.campus_showcase': {
    en: 'Campus & Practical Learning Environment',
    fr: 'Campus et Environnement de Formation Pratique',
  },
  'rc.lab_showcase': {
    en: 'Computer & Applied Science Laboratory',
    fr: 'Laboratoire Informatique et Sciences Appliquées',
  },
};

export function translateReportLabel(
  key: string,
  mode: ClientLang | 'bilingual' = 'bilingual',
  customDict?: { en?: Record<string, string>; fr?: Record<string, string> }
): string {
  const enVal = customDict?.en?.[key] || CLIENT_DEFAULT_TRANSLATIONS[key]?.en || key;
  const frVal = customDict?.fr?.[key] || CLIENT_DEFAULT_TRANSLATIONS[key]?.fr || enVal;
  if (mode === 'en') return enVal;
  if (mode === 'fr') return frVal;
  if (enVal.trim().toLowerCase() === frVal.trim().toLowerCase()) return enVal;
  return `${enVal} / ${frVal}`;
}
