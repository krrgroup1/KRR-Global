export type MinesecSubsystem =
  | 'anglophone_general'
  | 'francophone_general'
  | 'anglophone_technical'
  | 'francophone_technical';

export type MinesecTermScope = 'full_year' | 'term_1' | 'term_2' | 'term_3';

export type MinesecWeekType = 'teaching' | 'evaluation' | 'holiday' | 'official_exam' | 'orientation';

export interface MinesecCalendarWeek {
  weekNumber: number; // Overall teaching week number (0 for holiday weeks)
  sequenceIndex: number; // Sequential row index 1..N
  term: 1 | 2 | 3;
  termLabel: string;
  sequence: 1 | 2 | 3 | 4 | 5 | 6;
  sequenceLabel: string;
  startDate: string; // YYYY-MM-DD (Monday)
  endDate: string; // YYYY-MM-DD (Friday)
  weekType: MinesecWeekType;
  label: string; // e.g. "Week 1", "Christmas Break", "Seq 1 Evaluation"
  observances: string[]; // Official Cameroon observances in this week
}

export interface MinesecCalendarOptions {
  academicYear: string; // e.g. "2026/2027"
  language: 'en' | 'fr';
  termScope: MinesecTermScope;
  /** Optional custom Term 1 Monday start date (YYYY-MM-DD). Defaults to first Monday of September. */
  term1StartDate?: string;
}

export interface MinesecCalendarSummary {
  academicYear: string;
  subsystemLabel: string;
  term1Range: string;
  term2Range: string;
  term3Range: string;
  totalWeeks: number;
  teachingWeeks: number;
  evaluationWeeks: number;
  holidayWeeks: number;
  weeks: MinesecCalendarWeek[];
}

export const MINESEC_SUBSYSTEMS: Array<{
  id: MinesecSubsystem;
  labelEn: string;
  labelFr: string;
  defaultLanguage: 'en' | 'fr';
  classes: string[];
}> = [
  {
    id: 'anglophone_general',
    labelEn: 'Anglophone General Secondary (MINESEC)',
    labelFr: 'Enseignement Secondaire Général Anglophone (MINESEC)',
    defaultLanguage: 'en',
    classes: ['Form 1', 'Form 2', 'Form 3', 'Form 4', 'Form 5 (GCE O/L)', 'Lower Sixth', 'Upper Sixth (GCE A/L)'],
  },
  {
    id: 'francophone_general',
    labelEn: 'Francophone General Secondary (MINESEC)',
    labelFr: 'Enseignement Secondaire Général Francophone (MINESEC)',
    defaultLanguage: 'fr',
    classes: ['6ème', '5ème', '4ème', '3ème (BEPC)', '2nde', '1ère (Probatoire)', 'Terminale (Baccalauréat)'],
  },
  {
    id: 'anglophone_technical',
    labelEn: 'Anglophone Technical & Vocational (MINESEC)',
    labelFr: 'Enseignement Technique Anglophone (MINESEC)',
    defaultLanguage: 'en',
    classes: [
      'Form 1 Technical',
      'Form 2 Technical',
      'Form 3 Technical',
      'Form 4 Technical',
      'Form 5 Technical (GCE O/L Tech)',
      'Lower Sixth Technical',
      'Upper Sixth Technical (GCE A/L Tech)',
    ],
  },
  {
    id: 'francophone_technical',
    labelEn: 'Francophone Technical & Vocational (MINESEC)',
    labelFr: 'Enseignement Technique Francophone (MINESEC)',
    defaultLanguage: 'fr',
    classes: [
      '1ère Année (CAP)',
      '2ème Année (CAP)',
      '3ème Année (CAP)',
      '4ème Année (CAP)',
      '2nde Technique',
      '1ère Technique (Probatoire Tech)',
      'Terminale Technique (Baccalauréat Tech)',
    ],
  },
];

function parseStartYear(academicYear: string): number {
  const m = String(academicYear || '').match(/(\d{4})/);
  if (m) return Math.max(2020, Math.min(2040, Number(m[1])));
  const now = new Date();
  return now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

function firstMondayOnOrAfter(year: number, month0: number, day: number): Date {
  const d = new Date(Date.UTC(year, month0, day));
  const dow = d.getUTCDay(); // 0=Sun..6=Sat
  const shift = dow === 1 ? 0 : dow === 0 ? 1 : 8 - dow;
  d.setUTCDate(d.getUTCDate() + shift);
  return d;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function fmtIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getObservancesInRange(start: Date, end: Date, lang: 'en' | 'fr'): string[] {
  const hits: string[] = [];
  const startIso = fmtIso(start);
  const endIso = fmtIso(end);
  const years = new Set([start.getUTCFullYear(), end.getUTCFullYear()]);

  const fixed: Array<{ mmdd: string; en: string; fr: string }> = [
    { mmdd: '10-05', en: "World Teachers' Day", fr: 'Journée Mondiale des Enseignants' },
    { mmdd: '12-25', en: 'Christmas Day', fr: 'Noël' },
    { mmdd: '01-01', en: "New Year's Day", fr: "Jour de l'An" },
    { mmdd: '01-29', en: 'National Bilingualism Week (late Jan / early Feb)', fr: 'Semaine Nationale du Bilinguisme' },
    { mmdd: '02-11', en: 'Cameroon Youth Day (Public Holiday)', fr: 'Fête de la Jeunesse (Férié)' },
    { mmdd: '03-08', en: "International Women's Day", fr: 'Journée Internationale de la Femme' },
    { mmdd: '05-01', en: 'Labour Day (Public Holiday)', fr: 'Fête du Travail (Férié)' },
    { mmdd: '05-20', en: 'Cameroon National Day (Public Holiday)', fr: 'Fête Nationale (Férié)' },
  ];

  for (const yr of years) {
    for (const ev of fixed) {
      const evDate = `${yr}-${ev.mmdd}`;
      if (evDate >= startIso && evDate <= endIso) {
        hits.push(lang === 'fr' ? ev.fr : ev.en);
      }
    }
  }
  return hits;
}

/**
 * Generates an authentic Cameroon MINESEC 3-term, 6-sequence school year calendar.
 * Term 1: ~14 weeks (Sep–Dec) + 2-week Christmas break
 * Term 2: ~12 weeks (Jan–Mar) + 2-week Easter break
 * Term 3: ~10 weeks (Apr–Jun) ending with Sequence 6 & official exam period
 */
export function buildMinesecCalendar(options: MinesecCalendarOptions): MinesecCalendarSummary {
  const startYear = parseStartYear(options.academicYear);
  const academicYear = `${startYear}/${startYear + 1}`;
  const lang = options.language === 'fr' ? 'fr' : 'en';

  let cursor =
    options.term1StartDate && /^\d{4}-\d{2}-\d{2}$/.test(options.term1StartDate)
      ? new Date(`${options.term1StartDate}T00:00:00Z`)
      : firstMondayOnOrAfter(startYear, 8, 2); // First Monday on/after Sep 2 (classic MINESEC resumption)

  const allWeeks: MinesecCalendarWeek[] = [];
  let teachingCounter = 0;
  let seqIdx = 0;

  const pushWeek = (
    term: 1 | 2 | 3,
    sequence: 1 | 2 | 3 | 4 | 5 | 6,
    weekType: MinesecWeekType,
    customLabel?: string
  ) => {
    const start = new Date(cursor.getTime());
    const end = addDays(start, 4); // Monday–Friday
    seqIdx += 1;
    const isTeachingOrEval = weekType === 'teaching' || weekType === 'evaluation' || weekType === 'orientation';
    if (isTeachingOrEval) teachingCounter += 1;

    const termLabel =
      lang === 'fr'
        ? `${term}${term === 1 ? 'er' : 'e'} Trimestre`
        : `Term ${term}`;
    const sequenceLabel =
      lang === 'fr' ? `Séquence ${sequence}` : `Sequence ${sequence}`;

    const label =
      customLabel ||
      (weekType === 'holiday'
        ? lang === 'fr'
          ? 'Congés scolaires'
          : 'Term Break / Holiday'
        : weekType === 'evaluation'
          ? lang === 'fr'
            ? `Évaluation Séq. ${sequence}`
            : `Seq. ${sequence} Evaluation`
          : weekType === 'official_exam'
            ? lang === 'fr'
              ? 'Révisions & Examens'
              : 'Revision & Official Exams'
            : lang === 'fr'
              ? `Semaine ${teachingCounter}`
              : `Week ${teachingCounter}`);

    allWeeks.push({
      weekNumber: isTeachingOrEval ? teachingCounter : 0,
      sequenceIndex: seqIdx,
      term,
      termLabel,
      sequence,
      sequenceLabel,
      startDate: fmtIso(start),
      endDate: fmtIso(end),
      weekType,
      label,
      observances: getObservancesInRange(start, end, lang),
    });

    cursor = addDays(cursor, 7);
  };

  // TERM 1 (14 teaching/eval weeks: Seq 1 = 7 wks, Seq 2 = 7 wks) + 2-week Christmas Break
  const t1Start = fmtIso(cursor);
  pushWeek(1, 1, 'orientation', lang === 'fr' ? 'Sem. 1 (Rentrée)' : 'Week 1 (Resumption)');
  for (let i = 0; i < 5; i++) pushWeek(1, 1, 'teaching');
  pushWeek(1, 1, 'evaluation');
  for (let i = 0; i < 6; i++) pushWeek(1, 2, 'teaching');
  pushWeek(1, 2, 'evaluation');
  const t1End = allWeeks[allWeeks.length - 1].endDate;
  pushWeek(1, 2, 'holiday', lang === 'fr' ? 'Congés de Noël (Sem. 1)' : 'Christmas Break (Wk 1)');
  pushWeek(1, 2, 'holiday', lang === 'fr' ? 'Congés de Noël (Sem. 2)' : 'Christmas Break (Wk 2)');

  // TERM 2 (12 teaching/eval weeks: Seq 3 = 6 wks, Seq 4 = 6 wks) + 2-week Easter Break
  const t2Start = fmtIso(cursor);
  for (let i = 0; i < 5; i++) pushWeek(2, 3, 'teaching');
  pushWeek(2, 3, 'evaluation');
  for (let i = 0; i < 5; i++) pushWeek(2, 4, 'teaching');
  pushWeek(2, 4, 'evaluation');
  const t2End = allWeeks[allWeeks.length - 1].endDate;
  pushWeek(2, 4, 'holiday', lang === 'fr' ? 'Congés de Pâques (Sem. 1)' : 'Easter Break (Wk 1)');
  pushWeek(2, 4, 'holiday', lang === 'fr' ? 'Congés de Pâques (Sem. 2)' : 'Easter Break (Wk 2)');

  // TERM 3 (10 teaching/eval weeks: Seq 5 = 5 wks, Seq 6 = 4 wks + Official Exams/Closing)
  const t3Start = fmtIso(cursor);
  for (let i = 0; i < 4; i++) pushWeek(3, 5, 'teaching');
  pushWeek(3, 5, 'evaluation');
  for (let i = 0; i < 3; i++) pushWeek(3, 6, 'teaching');
  pushWeek(3, 6, 'evaluation');
  pushWeek(3, 6, 'official_exam');
  const t3End = allWeeks[allWeeks.length - 1].endDate;

  const filtered =
    options.termScope === 'term_1'
      ? allWeeks.filter((w) => w.term === 1)
      : options.termScope === 'term_2'
        ? allWeeks.filter((w) => w.term === 2)
        : options.termScope === 'term_3'
          ? allWeeks.filter((w) => w.term === 3)
          : allWeeks;

  return {
    academicYear,
    subsystemLabel: 'MINESEC',
    term1Range: `${t1Start} → ${t1End}`,
    term2Range: `${t2Start} → ${t2End}`,
    term3Range: `${t3Start} → ${t3End}`,
    totalWeeks: filtered.length,
    teachingWeeks: filtered.filter((w) => w.weekType === 'teaching' || w.weekType === 'orientation').length,
    evaluationWeeks: filtered.filter((w) => w.weekType === 'evaluation' || w.weekType === 'official_exam').length,
    holidayWeeks: filtered.filter((w) => w.weekType === 'holiday').length,
    weeks: filtered,
  };
}
