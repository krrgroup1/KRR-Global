export type ReportCardDesignVariant =
  | 'nursery'
  | 'primary'
  | 'secondary_technical'
  | 'secondary_general';

export interface ReportCardDesignPreset {
  variant: ReportCardDesignVariant;
  label: string;
  primaryColor: string;
  accentColor: string;
  secondaryAccent: string;
  surfaceBg: string;
  panelBg: string;
  panelAltBg: string;
  borderColor: string;
  textMuted: string;
  badgeEn: string;
  badgeFr: string;
  ministryEn: string;
  ministryFr: string;
  headerBannerBg: string;
  coverAccentBg: string;
  tableHeaderBg: string;
  tableStripeBg: string;
  cardRounded: string;
  isQualitativeDefault: boolean;
  showPracticalBreakdown: boolean;
  isGoldenTheme: boolean;
}

const TECHNICAL_REGEX =
  /\b(tech|technique|technical|vocational|estp|industrial|commercial|trade|atelier|workshop|cap|bep|probatoire\s+f|bac\s+f|gce\s+tech|bt|bct|f[1-8]|g[1-3]|ih|cg|aca|fig|esf|mele|meca|elec|auto|carpentry|masonry|plumbing|tailoring|home\s+economics|secretarial|accounting)\b/i;

export function resolveReportCardDesignVariant(input: {
  educationLevelCode?: string | null;
  explicitVariant?: string | null;
  tradeName?: string | null;
  programmeName?: string | null;
  academicSectionName?: string | null;
  sectionName?: string | null;
  classLevelName?: string | null;
  educationSystemName?: string | null;
  subsystemName?: string | null;
  streamName?: string | null;
}): ReportCardDesignVariant {
  const explicit = String(input.explicitVariant || '').trim().toLowerCase();
  if (
    explicit === 'nursery' ||
    explicit === 'primary' ||
    explicit === 'secondary_technical' ||
    explicit === 'secondary_general'
  ) {
    return explicit;
  }

  const level = String(input.educationLevelCode || '').trim().toLowerCase();
  if (level === 'nursery' || level === 'maternelle' || level === 'pre_primary' || level === 'preschool') {
    return 'nursery';
  }
  if (level === 'primary' || level === 'primaire') {
    return 'primary';
  }

  const classText = String(input.classLevelName || '').toLowerCase();
  if (/\b(nursery|pre-?nursery|maternelle|petite\s+section|moyenne\s+section|grande\s+section|kindergarten)\b/i.test(classText)) {
    return 'nursery';
  }
  if (/\b(primary|class\s+[1-6]|sil|cp|ce1|ce2|cm1|cm2|grade\s+[1-6])\b/i.test(classText) && !/\b(form|seconde|premi|terminale|lower\s+sixth|upper\s+sixth)\b/i.test(classText)) {
    return 'primary';
  }

  if (String(input.tradeName || '').trim()) {
    return 'secondary_technical';
  }

  const combined = [
    input.programmeName,
    input.academicSectionName,
    input.sectionName,
    input.classLevelName,
    input.educationSystemName,
    input.subsystemName,
    input.streamName,
  ]
    .filter(Boolean)
    .join(' ');

  if (TECHNICAL_REGEX.test(combined)) {
    return 'secondary_technical';
  }

  return 'secondary_general';
}

export const REPORT_CARD_DESIGN_PRESETS: Record<ReportCardDesignVariant, ReportCardDesignPreset> = {
  nursery: {
    variant: 'nursery',
    label: 'Nursery · Early Childhood',
    primaryColor: '#0f766e',
    accentColor: '#ea580c',
    secondaryAccent: '#f59e0b',
    surfaceBg: '#fffbeb',
    panelBg: '#f0fdfa',
    panelAltBg: '#fff7ed',
    borderColor: '#f59e0b',
    textMuted: '#475569',
    badgeEn: 'NURSERY · EARLY CHILDHOOD',
    badgeFr: 'MATERNELLE · PETITE ENFANCE',
    ministryEn: 'MINISTRY OF BASIC EDUCATION',
    ministryFr: "MINISTÈRE DE L'ÉDUCATION DE BASE",
    headerBannerBg: '#0f766e',
    coverAccentBg: '#ccfbf1',
    tableHeaderBg: '#0f766e',
    tableStripeBg: '#f0fdfa',
    cardRounded: 'rounded-2xl',
    isQualitativeDefault: true,
    showPracticalBreakdown: false,
    isGoldenTheme: false,
  },
  primary: {
    variant: 'primary',
    label: 'Primary Education',
    primaryColor: '#047857',
    accentColor: '#0284c7',
    secondaryAccent: '#10b981',
    surfaceBg: '#ffffff',
    panelBg: '#f0fdf4',
    panelAltBg: '#f0f9ff',
    borderColor: '#10b981',
    textMuted: '#475569',
    badgeEn: 'PRIMARY EDUCATION',
    badgeFr: 'ENSEIGNEMENT PRIMAIRE',
    ministryEn: 'MINISTRY OF BASIC EDUCATION',
    ministryFr: "MINISTÈRE DE L'ÉDUCATION DE BASE",
    headerBannerBg: '#047857',
    coverAccentBg: '#d1fae5',
    tableHeaderBg: '#047857',
    tableStripeBg: '#f0fdf4',
    cardRounded: 'rounded-xl',
    isQualitativeDefault: false,
    showPracticalBreakdown: false,
    isGoldenTheme: false,
  },
  secondary_technical: {
    variant: 'secondary_technical',
    label: 'Secondary · Technical & Vocational (Golden)',
    primaryColor: '#92400e',
    accentColor: '#b45309',
    secondaryAccent: '#d97706',
    surfaceBg: '#fffdf5',
    panelBg: '#fef3c7',
    panelAltBg: '#fffbeb',
    borderColor: '#d97706',
    textMuted: '#78350f',
    badgeEn: 'TECHNICAL & VOCATIONAL SECTION',
    badgeFr: 'SECTION TECHNIQUE & PROFESSIONNELLE',
    ministryEn: 'MINISTRY OF SECONDARY EDUCATION',
    ministryFr: 'MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES',
    headerBannerBg: '#92400e',
    coverAccentBg: '#fef3c7',
    tableHeaderBg: '#78350f',
    tableStripeBg: '#fffbeb',
    cardRounded: 'rounded-lg',
    isQualitativeDefault: false,
    showPracticalBreakdown: true,
    isGoldenTheme: true,
  },
  secondary_general: {
    variant: 'secondary_general',
    label: 'Secondary · General Education',
    primaryColor: '#1e3a8a',
    accentColor: '#0f172a',
    secondaryAccent: '#334155',
    surfaceBg: '#ffffff',
    panelBg: '#f8fafc',
    panelAltBg: '#eff6ff',
    borderColor: '#1e3a8a',
    textMuted: '#475569',
    badgeEn: 'GENERAL EDUCATION SECTION',
    badgeFr: "SECTION D'ENSEIGNEMENT GÉNÉRAL",
    ministryEn: 'MINISTRY OF SECONDARY EDUCATION',
    ministryFr: 'MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES',
    headerBannerBg: '#1e3a8a',
    coverAccentBg: '#dbeafe',
    tableHeaderBg: '#1e3a8a',
    tableStripeBg: '#f8fafc',
    cardRounded: 'rounded-lg',
    isQualitativeDefault: false,
    showPracticalBreakdown: false,
    isGoldenTheme: false,
  },
};

export function getReportCardDesignPreset(variant?: ReportCardDesignVariant | string | null): ReportCardDesignPreset {
  if (variant && variant in REPORT_CARD_DESIGN_PRESETS) {
    return REPORT_CARD_DESIGN_PRESETS[variant as ReportCardDesignVariant];
  }
  return REPORT_CARD_DESIGN_PRESETS.secondary_general;
}

export function resolvePresetFromTemplateSnapshot(templateSnapshot: any, studentSnapshot?: any): ReportCardDesignPreset {
  const variant = resolveReportCardDesignVariant({
    educationLevelCode: templateSnapshot?.educationLevelCode || studentSnapshot?.educationLevelCode || studentSnapshot?.education_level_code,
    explicitVariant: templateSnapshot?.designVariant || templateSnapshot?.design_variant,
    tradeName: studentSnapshot?.tradeName || studentSnapshot?.trade_name || templateSnapshot?.tradeName,
    programmeName: studentSnapshot?.programmeName || studentSnapshot?.programme_name || templateSnapshot?.programmeName,
    academicSectionName: studentSnapshot?.academicSectionName || studentSnapshot?.academic_section_name || templateSnapshot?.academicSectionName,
    sectionName: studentSnapshot?.sectionName || studentSnapshot?.section_name || templateSnapshot?.sectionName,
    classLevelName: studentSnapshot?.classLevelName || studentSnapshot?.class_level_name || studentSnapshot?.className,
    educationSystemName: studentSnapshot?.educationSystemName || studentSnapshot?.education_system_name,
    subsystemName: studentSnapshot?.subsystemName || studentSnapshot?.subsystem_name,
    streamName: studentSnapshot?.streamName || studentSnapshot?.stream_name,
  });
  return getReportCardDesignPreset(variant);
}
