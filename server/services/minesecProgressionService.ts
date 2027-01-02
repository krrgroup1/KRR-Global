import { GoogleGenAI } from '@google/genai';
import PDFDocument from 'pdfkit';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { getRuntimeGeminiApiKey } from './platformConfigService.ts';
import {
  buildMinesecCalendar,
  MINESEC_SUBSYSTEMS,
  type MinesecSubsystem,
  type MinesecTermScope,
  type MinesecWeekType,
} from './minesecCalendarService.ts';

export type ProgressionExportFormat =
  | 'pdf_landscape'
  | 'pdf_portrait'
  | 'pdf_checklist'
  | 'docx'
  | 'docx_portrait'
  | 'csv'
  | 'html';

export interface MinesecProgressionRow {
  sequenceIndex: number;
  weekNumber: number;
  term: 1 | 2 | 3;
  termLabel: string;
  sequence: 1 | 2 | 3 | 4 | 5 | 6;
  sequenceLabel: string;
  startDate: string;
  endDate: string;
  weekType: MinesecWeekType;
  weekLabel: string;
  module: string;
  topic: string;
  objectives: string;
  activities: string;
  resources: string;
  hoursAllocated: number;
  assessment: string;
  status: string;
  observations: string;
}

export interface MinesecProgressionSheet {
  title: string;
  academicYear: string;
  subsystem: MinesecSubsystem;
  subsystemLabel: string;
  language: 'en' | 'fr';
  termScope: MinesecTermScope;
  classLevel: string;
  subjectName: string;
  department: string;
  teacherName: string;
  schoolName: string;
  schoolMotto?: string;
  weeklyPeriods: number;
  periodMinutes: number;
  term1Range: string;
  term2Range: string;
  term3Range: string;
  generalObjective: string;
  rows: MinesecProgressionRow[];
  generatedAt: string;
  model: string;
}

export interface GenerateMinesecProgressionParams {
  academicYear: string;
  subsystem: MinesecSubsystem;
  language: 'en' | 'fr';
  termScope: MinesecTermScope;
  term1StartDate?: string;
  classLevel: string;
  subjectName: string;
  department?: string;
  teacherName: string;
  schoolName: string;
  schoolMotto?: string;
  weeklyPeriods: number;
  periodMinutes?: number;
  syllabusFocus?: string;
  extraNotes?: string;
}

const PROGRESSION_MODEL = 'gemini-helium';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function generateMinesecProgressionWithAi(
  params: GenerateMinesecProgressionParams
): Promise<MinesecProgressionSheet> {
  const apiKey = getRuntimeGeminiApiKey();
  if (!apiKey) {
    throw Object.assign(
      new Error('AI service is not configured yet. Please set GEMINI_API_KEY in the server environment.'),
      { status: 503, code: 'GEMINI_API_KEY_REQUIRED' }
    );
  }

  const subMeta = MINESEC_SUBSYSTEMS.find((s) => s.id === params.subsystem) || MINESEC_SUBSYSTEMS[0];
  const lang = params.language === 'fr' ? 'fr' : 'en';
  const weeklyPeriods = Math.max(1, Math.min(12, Number(params.weeklyPeriods) || 4));
  const periodMinutes = Math.max(30, Math.min(120, Number(params.periodMinutes) || 55));
  const weeklyHours = Math.round(((weeklyPeriods * periodMinutes) / 60) * 10) / 10;

  const calendar = buildMinesecCalendar({
    academicYear: params.academicYear,
    language: lang,
    termScope: params.termScope,
    term1StartDate: params.term1StartDate,
  });

  const activeRows = calendar.weeks.filter((w) => w.weekType !== 'holiday');
  const calendarOutline = activeRows
    .map(
      (w) =>
        `#${w.sequenceIndex} | ${w.label} | ${w.startDate} to ${w.endDate} | Term ${w.term} Seq ${w.sequence} | Type: ${w.weekType}${
          w.observances.length ? ` | Observance: ${w.observances.join(', ')}` : ''
        }`
    )
    .join('\n');

  const isFr = lang === 'fr';
  const systemInstruction = isFr
    ? `Tu es un inspecteur pédagogique national senior du MINESEC (Ministère des Enseignements Secondaires du Cameroun). Tu conçois des fiches de progression officielles alignées sur l'Approche Par Compétences (APC) et le calendrier officiel du MINESEC (3 trimestres, 6 séquences). Retourne UNIQUEMENT du JSON valide conforme au schéma fourni.`
    : `You are a senior Cameroon MINESEC (Ministry of Secondary Education) pedagogical inspector. You produce official, classroom-ready Schemes of Work & Teacher Progression Sheets strictly aligned with the Cameroon Competency-Based Approach (CBA / APC) and the official MINESEC 3-term, 6-sequence school year calendar. Return ONLY valid JSON matching the requested schema.`;

  const prompt = [
    `School: ${params.schoolName}`,
    `Subsystem: ${isFr ? subMeta.labelFr : subMeta.labelEn}`,
    `Class / Level: ${params.classLevel}`,
    `Subject: ${params.subjectName}`,
    `Department: ${params.department || params.subjectName}`,
    `Academic Year: ${calendar.academicYear} (Term 1: ${calendar.term1Range} | Term 2: ${calendar.term2Range} | Term 3: ${calendar.term3Range})`,
    `Term Scope: ${params.termScope}`,
    `Weekly Allocation: ${weeklyPeriods} periods x ${periodMinutes} min (~${weeklyHours} hrs/week)`,
    params.syllabusFocus ? `Syllabus Focus / Prescribed Units: ${params.syllabusFocus}` : '',
    params.extraNotes ? `Teacher Notes: ${params.extraNotes}` : '',
    '',
    'Generate ONE entry in "items" for EVERY calendar row listed below (matching sequenceIndex exactly):',
    calendarOutline,
    '',
    isFr
      ? 'Pour les semaines de type evaluation ou official_exam, prévois la révision ciblée, l’épreuve séquentielle/officielle, la correction et la remédiation. Rends chaque module, leçon, compétence visée, activité pratique, matériel didactique et évaluation très précis et réaliste pour le programme MINESEC.'
      : 'For evaluation and official_exam weeks, schedule targeted revision, sequence/official assessment, script correction, and remediation. Make every module, lesson topic, competency/objective, practical/lab/workshop activity, teaching aid, and assessment specific and realistic for the Cameroon MINESEC syllabus.',
  ]
    .filter(Boolean)
    .join('\n');

  const responseSchema = {
    type: 'object',
    properties: {
      generalObjective: { type: 'string' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            sequenceIndex: { type: 'integer' },
            module: { type: 'string' },
            topic: { type: 'string' },
            objectives: { type: 'string' },
            activities: { type: 'string' },
            resources: { type: 'string' },
            hoursAllocated: { type: 'number' },
            assessment: { type: 'string' },
          },
          required: ['sequenceIndex', 'module', 'topic', 'objectives', 'activities', 'resources', 'assessment'],
        },
      },
    },
    required: ['generalObjective', 'items'],
  };

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const interaction = await ai.interactions.create({
    model: PROGRESSION_MODEL,
    system_instruction: systemInstruction,
    input: prompt,
    store: false,
    generation_config: {
      thinking_level: 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: responseSchema,
    } as any,
  });

  const rawInt = interaction as any;
  let outputText = String(rawInt?.output_text || '').trim();
  if (!outputText && Array.isArray(rawInt?.outputs)) {
    outputText = rawInt.outputs
      .filter((o: any) => o?.type === 'text' && typeof o?.text === 'string')
      .map((o: any) => o.text)
      .join('');
  }
  if (!outputText && Array.isArray(rawInt?.output)) {
    outputText = rawInt.output
      .flatMap((step: any) => (Array.isArray(step?.content) ? step.content : [step]))
      .filter((item: any) => typeof item?.text === 'string')
      .map((item: any) => item.text)
      .join('');
  }

  if (!outputText.trim()) {
    throw Object.assign(new Error('AI returned an empty progression sheet response. Please try again.'), {
      status: 502,
      code: 'AI_EMPTY_RESPONSE',
    });
  }

  let parsed: { generalObjective?: string; items?: Array<any> };
  try {
    const stripped = outputText.trim().replace(/^```json\s*/i, '').replace(/```$/, '');
    parsed = JSON.parse(stripped);
  } catch {
    throw Object.assign(new Error('AI returned malformed structured progression data. Please retry.'), {
      status: 502,
      code: 'AI_INVALID_JSON',
    });
  }

  const itemByIdx = new Map<number, any>();
  for (const it of Array.isArray(parsed.items) ? parsed.items : []) {
    itemByIdx.set(Number(it.sequenceIndex), it);
  }

  const rows: MinesecProgressionRow[] = calendar.weeks.map((w) => {
    if (w.weekType === 'holiday') {
      return {
        sequenceIndex: w.sequenceIndex,
        weekNumber: 0,
        term: w.term,
        termLabel: w.termLabel,
        sequence: w.sequence,
        sequenceLabel: w.sequenceLabel,
        startDate: w.startDate,
        endDate: w.endDate,
        weekType: 'holiday',
        weekLabel: w.label,
        module: isFr ? 'CONGÉS OFFICIELS' : 'OFFICIAL BREAK',
        topic: w.label + (w.observances.length ? ` (${w.observances.join(', ')})` : ''),
        objectives: '—',
        activities: '—',
        resources: '—',
        hoursAllocated: 0,
        assessment: '—',
        status: isFr ? 'Congés' : 'Holiday',
        observations: w.observances.join('; '),
      };
    }

    const aiItem = itemByIdx.get(w.sequenceIndex) || {};
    return {
      sequenceIndex: w.sequenceIndex,
      weekNumber: w.weekNumber,
      term: w.term,
      termLabel: w.termLabel,
      sequence: w.sequence,
      sequenceLabel: w.sequenceLabel,
      startDate: w.startDate,
      endDate: w.endDate,
      weekType: w.weekType,
      weekLabel: w.label,
      module: String(aiItem.module || `${w.sequenceLabel}`).trim(),
      topic: String(aiItem.topic || w.label).trim(),
      objectives: String(aiItem.objectives || '').trim(),
      activities: String(aiItem.activities || '').trim(),
      resources: String(aiItem.resources || '').trim(),
      hoursAllocated: Number.isFinite(Number(aiItem.hoursAllocated)) && Number(aiItem.hoursAllocated) > 0
        ? Math.round(Number(aiItem.hoursAllocated) * 10) / 10
        : weeklyHours,
      assessment: String(aiItem.assessment || '').trim(),
      status: isFr ? 'Prévu' : 'Planned',
      observations: w.observances.join('; '),
    };
  });

  const scopeLabel =
    params.termScope === 'term_1'
      ? isFr ? '1er Trimestre' : 'Term 1'
      : params.termScope === 'term_2'
        ? isFr ? '2e Trimestre' : 'Term 2'
        : params.termScope === 'term_3'
          ? isFr ? '3e Trimestre' : 'Term 3'
          : isFr ? 'Année Complète' : 'Full Year';

  return {
    title: isFr
      ? `Fiche de Progression MINESEC — ${params.subjectName} (${params.classLevel}) · ${scopeLabel}`
      : `MINESEC Progression Sheet — ${params.subjectName} (${params.classLevel}) · ${scopeLabel}`,
    academicYear: calendar.academicYear,
    subsystem: params.subsystem,
    subsystemLabel: isFr ? subMeta.labelFr : subMeta.labelEn,
    language: lang,
    termScope: params.termScope,
    classLevel: params.classLevel,
    subjectName: params.subjectName,
    department: params.department || params.subjectName,
    teacherName: params.teacherName,
    schoolName: params.schoolName,
    schoolMotto: params.schoolMotto,
    weeklyPeriods,
    periodMinutes,
    term1Range: calendar.term1Range,
    term2Range: calendar.term2Range,
    term3Range: calendar.term3Range,
    generalObjective: String(parsed.generalObjective || '').trim(),
    rows,
    generatedAt: new Date().toISOString(),
    model: PROGRESSION_MODEL,
  };
}

function getMinistryHeader(lang: 'en' | 'fr') {
  return lang === 'fr'
    ? {
        republic: 'RÉPUBLIQUE DU CAMEROUN',
        motto: 'Paix – Travail – Patrie',
        ministry: 'MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES (MINESEC)',
        docLabel: 'FICHE DE PROGRESSION PÉDAGOGIQUE ANNUELLE / TRIMESTRIELLE (APC)',
        signs: ['L’Enseignant(e)', 'Animateur Pédagogique / Chef Dépt.', 'Censeur / VP', 'Le Proviseur / Principal'],
      }
    : {
        republic: 'REPUBLIC OF CAMEROON',
        motto: 'Peace – Work – Fatherland',
        ministry: 'MINISTRY OF SECONDARY EDUCATION (MINESEC)',
        docLabel: 'OFFICIAL TEACHER PROGRESSION SHEET / SCHEME OF WORK (CBA)',
        signs: ['Subject Teacher', 'Head of Department (HOD)', 'Vice Principal / Dean', 'Principal'],
      };
}

export function buildMinesecCsv(sheet: MinesecProgressionSheet): string {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Term',
    'Sequence',
    'Week',
    'Start Date',
    'End Date',
    'Type',
    'Module / Chapter',
    'Topic / Lesson',
    'Objectives / Competencies',
    'Activities / Practicals',
    'Teaching Aids / Resources',
    'Hours',
    'Assessment',
    'Status',
    'Observations / Holidays',
  ];
  const lines = [
    `"${sheet.title.replace(/"/g, '""')}"`,
    `"${sheet.schoolName} | ${sheet.subsystemLabel} | ${sheet.academicYear} | Teacher: ${sheet.teacherName} | Weekly Periods: ${sheet.weeklyPeriods} x ${sheet.periodMinutes} min"`,
    '',
    headers.map(esc).join(','),
    ...sheet.rows.map((r) =>
      [
        r.termLabel,
        r.sequenceLabel,
        r.weekLabel,
        r.startDate,
        r.endDate,
        r.weekType,
        r.module,
        r.topic,
        r.objectives,
        r.activities,
        r.resources,
        r.hoursAllocated,
        r.assessment,
        r.status,
        r.observations,
      ]
        .map(esc)
        .join(',')
    ),
  ];
  return '\uFEFF' + lines.join('\n');
}

export function buildMinesecHtml(sheet: MinesecProgressionSheet): string {
  const mh = getMinistryHeader(sheet.language);
  const totalHours = sheet.rows.reduce((s, r) => s + Number(r.hoursAllocated || 0), 0);
  const teachingCount = sheet.rows.filter((r) => r.weekType === 'teaching' || r.weekType === 'orientation').length;
  const evalCount = sheet.rows.filter((r) => r.weekType === 'evaluation' || r.weekType === 'official_exam').length;

  const bodyRows = sheet.rows
    .map((r) => {
      const cls = r.weekType === 'holiday' ? 'holiday' : r.weekType === 'evaluation' || r.weekType === 'official_exam' ? 'eval' : '';
      return `<tr class="${cls}">
        <td><strong>${escapeHtml(r.weekLabel)}</strong><br/><span class="muted">${escapeHtml(r.startDate)} → ${escapeHtml(r.endDate)}</span></td>
        <td>${escapeHtml(r.termLabel)}<br/><span class="muted">${escapeHtml(r.sequenceLabel)}</span></td>
        <td><strong>${escapeHtml(r.module)}</strong></td>
        <td>${escapeHtml(r.topic)}</td>
        <td>${escapeHtml(r.objectives)}</td>
        <td>${escapeHtml(r.activities)}</td>
        <td>${escapeHtml(r.resources)}</td>
        <td style="text-align:center">${r.hoursAllocated || '—'}</td>
        <td>${escapeHtml(r.assessment)}</td>
        <td>${escapeHtml(r.status)}${r.observations ? `<br/><span class="muted">${escapeHtml(r.observations)}</span>` : ''}</td>
      </tr>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="${sheet.language}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(sheet.title)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 8.5pt; margin: 0; padding: 14px; }
    .ministry-banner { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e3a8a; padding-bottom: 8px; margin-bottom: 10px; }
    .ministry-col { width: 42%; text-align: center; font-size: 8pt; line-height: 1.35; }
    .ministry-col strong { display: block; font-size: 8.5pt; color: #0f172a; }
    .school-center { text-align: center; flex: 1; padding: 0 8px; }
    .school-center .sname { font-size: 11pt; font-weight: 800; color: #1e3a8a; text-transform: uppercase; }
    h1 { text-align: center; font-size: 11pt; margin: 6px 0 8px; color: #0f172a; text-transform: uppercase; letter-spacing: 0.03em; }
    .meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px 12px; background: #f8fafc; border: 1px solid #cbd5e1; padding: 6px 10px; font-size: 8pt; margin-bottom: 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 7.4pt; }
    th, td { border: 1px solid #94a3b8; padding: 4px 5px; vertical-align: top; text-align: left; }
    th { background: #1e3a8a; color: #ffffff; font-weight: 700; font-size: 7.2pt; }
    tr.holiday td { background: #fef3c7; color: #78350f; }
    tr.eval td { background: #eff6ff; color: #1e3a8a; }
    .muted { color: #64748b; font-size: 6.7pt; }
    .summary { margin-top: 8px; font-size: 8pt; background: #f8fafc; border: 1px solid #cbd5e1; padding: 6px 10px; }
    .sign-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-top: 22px; text-align: center; font-size: 8pt; }
    .sign-box { border-top: 1px solid #334155; padding-top: 4px; margin-top: 32px; font-weight: 700; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="ministry-banner">
    <div class="ministry-col">
      <strong>${escapeHtml(mh.republic)}</strong>
      <span>${escapeHtml(mh.motto)}</span>
      <strong>${escapeHtml(mh.ministry)}</strong>
    </div>
    <div class="school-center">
      <div class="sname">${escapeHtml(sheet.schoolName)}</div>
      <div class="muted">${escapeHtml(sheet.subsystemLabel)}</div>
      ${sheet.schoolMotto ? `<div class="muted"><em>${escapeHtml(sheet.schoolMotto)}</em></div>` : ''}
    </div>
    <div class="ministry-col">
      <strong>${escapeHtml(sheet.academicYear)}</strong>
      <span>${escapeHtml(sheet.classLevel)}</span>
      <strong>${escapeHtml(sheet.subjectName)}</strong>
    </div>
  </div>
  <h1>${escapeHtml(mh.docLabel)}</h1>
  <div class="meta-grid">
    <div><strong>Teacher:</strong> ${escapeHtml(sheet.teacherName)}</div>
    <div><strong>Department:</strong> ${escapeHtml(sheet.department)}</div>
    <div><strong>Periods/Week:</strong> ${sheet.weeklyPeriods} × ${sheet.periodMinutes} min</div>
    <div><strong>Calendar T1:</strong> ${escapeHtml(sheet.term1Range)}</div>
    <div><strong>Calendar T2:</strong> ${escapeHtml(sheet.term2Range)}</div>
    <div><strong>Calendar T3:</strong> ${escapeHtml(sheet.term3Range)}</div>
    <div><strong>Teaching Weeks:</strong> ${teachingCount}</div>
    <div><strong>Planned Hours:</strong> ${totalHours.toFixed(1)} h (${evalCount} eval)</div>
  </div>
  ${sheet.generalObjective ? `<p style="font-size:8pt;margin:4px 0 8px;"><strong>General Competency / Objective:</strong> ${escapeHtml(sheet.generalObjective)}</p>` : ''}
  <table>
    <thead>
      <tr>
        <th style="width:9%">Week &amp; Dates</th>
        <th style="width:8%">Term / Seq</th>
        <th style="width:11%">Module / Unit</th>
        <th style="width:14%">Topic / Lesson</th>
        <th style="width:15%">Competencies / Objectives</th>
        <th style="width:13%">Activities / Practicals</th>
        <th style="width:9%">Teaching Aids</th>
        <th style="width:4%">Hrs</th>
        <th style="width:9%">Assessment</th>
        <th style="width:8%">Status / Obs.</th>
      </tr>
    </thead>
    <tbody>${bodyRows}</tbody>
  </table>
  <div class="sign-grid">
    ${mh.signs.map((s) => `<div><div class="sign-box">${escapeHtml(s)}</div></div>`).join('')}
  </div>
</body>
</html>`;
}

export async function generateMinesecPdf(
  sheet: MinesecProgressionSheet,
  variant: 'pdf_landscape' | 'pdf_portrait' | 'pdf_checklist'
): Promise<Buffer> {
  const isLandscape = variant === 'pdf_landscape';
  const isChecklist = variant === 'pdf_checklist';
  const margin = isLandscape ? 26 : 30;
  const mh = getMinistryHeader(sheet.language);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: isLandscape ? 'landscape' : 'portrait',
      margin,
      bufferPages: true,
      info: {
        Title: sheet.title,
        Author: sheet.teacherName || sheet.schoolName,
        Creator: 'KRR GLOBAL — MINESEC Progression Sheet Generator',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const contentW = doc.page.width - margin * 2;
    const totalHours = sheet.rows.reduce((s, r) => s + Number(r.hoursAllocated || 0), 0);
    const teachingCount = sheet.rows.filter((r) => r.weekType === 'teaching' || r.weekType === 'orientation').length;
    const evalCount = sheet.rows.filter((r) => r.weekType === 'evaluation' || r.weekType === 'official_exam').length;

    // Official MINESEC Top Banner
    doc.rect(margin, margin, contentW, 3.5).fill('#1e3a8a');
    const topY = margin + 8;
    const sideW = contentW * 0.34;
    const midW = contentW * 0.32;

    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor('#0f172a')
      .text(mh.republic, margin, topY, { width: sideW, align: 'center' });
    doc
      .font('Helvetica-Oblique')
      .fontSize(6.8)
      .fillColor('#475569')
      .text(mh.motto, margin, topY + 10, { width: sideW, align: 'center' });
    doc
      .font('Helvetica-Bold')
      .fontSize(6.6)
      .fillColor('#1e3a8a')
      .text(mh.ministry, margin, topY + 19, { width: sideW, align: 'center' });

    doc
      .font('Helvetica-Bold')
      .fontSize(isLandscape ? 10.5 : 9)
      .fillColor('#1e3a8a')
      .text(sheet.schoolName.toUpperCase(), margin + sideW, topY + 2, { width: midW, align: 'center' });
    doc
      .font('Helvetica')
      .fontSize(6.5)
      .fillColor('#475569')
      .text(sheet.subsystemLabel, margin + sideW, topY + 16, { width: midW, align: 'center' });

    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor('#0f172a')
      .text(sheet.academicYear, margin + sideW + midW, topY, { width: sideW, align: 'center' });
    doc
      .font('Helvetica')
      .fontSize(7.2)
      .fillColor('#334155')
      .text(`${sheet.classLevel}  ·  ${sheet.subjectName}`, margin + sideW + midW, topY + 12, {
        width: sideW,
        align: 'center',
      });

    doc.y = topY + 34;
    doc.rect(margin, doc.y, contentW, 18).fill('#1e3a8a');
    doc
      .font('Helvetica-Bold')
      .fontSize(isLandscape ? 8.8 : 7.8)
      .fillColor('#ffffff')
      .text(
        isChecklist ? `${mh.docLabel} — TRACKING CHECKLIST` : mh.docLabel,
        margin + 6,
        doc.y + 4,
        { width: contentW - 12, align: 'center' }
      );
    doc.y += 22;

    // Metadata box
    doc.rect(margin, doc.y, contentW, 28).fill('#f8fafc').strokeColor('#cbd5e1').lineWidth(0.5).stroke();
    doc.font('Helvetica').fontSize(6.8).fillColor('#1e293b');
    const metaLine1 = `Teacher: ${sheet.teacherName}   |   Department: ${sheet.department}   |   Class: ${sheet.classLevel}   |   Subject: ${sheet.subjectName}   |   Weekly Load: ${sheet.weeklyPeriods} periods × ${sheet.periodMinutes} min`;
    const metaLine2 = `MINESEC Calendar:  T1 ${sheet.term1Range}  ·  T2 ${sheet.term2Range}  ·  T3 ${sheet.term3Range}   |   Teaching Wks: ${teachingCount} · Eval Wks: ${evalCount} · Planned Hours: ${totalHours.toFixed(1)} h`;
    doc.text(metaLine1, margin + 8, doc.y + 5, { width: contentW - 16, lineBreak: false });
    doc.text(metaLine2, margin + 8, doc.y + 15, { width: contentW - 16, lineBreak: false });
    doc.y += 33;

    if (sheet.generalObjective) {
      const objText = `General Competency / Objective: ${sheet.generalObjective}`;
      const oh = doc.heightOfString(objText, { width: contentW - 8 });
      doc.font('Helvetica-Oblique').fontSize(6.8).fillColor('#334155').text(objText, margin + 4, doc.y, {
        width: contentW - 8,
      });
      doc.y += oh + 4;
    }

    const columns = isChecklist
      ? [
          { label: 'Week & Dates', frac: 0.14 },
          { label: 'Term/Seq', frac: 0.1 },
          { label: 'Module / Lesson Topic', frac: 0.34 },
          { label: 'Hrs', frac: 0.05 },
          { label: 'Done', frac: 0.06 },
          { label: 'Actual Date', frac: 0.11 },
          { label: 'Teacher Sign / Obs.', frac: 0.2 },
        ]
      : isLandscape
        ? [
            { label: 'Week & Dates', frac: 0.095 },
            { label: 'Term / Seq', frac: 0.075 },
            { label: 'Module / Unit', frac: 0.105 },
            { label: 'Topic / Lesson', frac: 0.14 },
            { label: 'Competencies / Objectives', frac: 0.145 },
            { label: 'Activities / Practicals', frac: 0.13 },
            { label: 'Teaching Aids', frac: 0.09 },
            { label: 'Hrs', frac: 0.035 },
            { label: 'Assessment', frac: 0.095 },
            { label: 'Obs. / Status', frac: 0.09 },
          ]
        : [
            { label: 'Week / Date', frac: 0.13 },
            { label: 'Term/Seq', frac: 0.09 },
            { label: 'Module & Topic', frac: 0.24 },
            { label: 'Competencies & Activities', frac: 0.28 },
            { label: 'Hrs', frac: 0.05 },
            { label: 'Assessment / Obs.', frac: 0.21 },
          ];

    const colWidths = columns.map((c) => contentW * c.frac);
    const fontSize = isLandscape ? 6.2 : 6.4;

    const drawHeader = () => {
      doc.font('Helvetica-Bold').fontSize(fontSize);
      const hH = 18;
      const y0 = doc.y;
      doc.rect(margin, y0, contentW, hH).fill('#0f172a');
      let x = margin;
      columns.forEach((c, idx) => {
        doc.fillColor('#ffffff').text(c.label, x + 3, y0 + 5, { width: colWidths[idx] - 6 });
        x += colWidths[idx];
      });
      doc.y = y0 + hH;
    };

    drawHeader();

    sheet.rows.forEach((r, ri) => {
      const cells = isChecklist
        ? [
            `${r.weekLabel}\n${r.startDate}→${r.endDate}`,
            `${r.termLabel}\n${r.sequenceLabel}`,
            `${r.module}\n${r.topic}`,
            r.hoursAllocated ? String(r.hoursAllocated) : '—',
            r.weekType === 'holiday' ? '—' : '[  ]',
            '',
            r.observations || '',
          ]
        : isLandscape
          ? [
              `${r.weekLabel}\n${r.startDate}\n${r.endDate}`,
              `${r.termLabel}\n${r.sequenceLabel}`,
              r.module,
              r.topic,
              r.objectives,
              r.activities,
              r.resources,
              r.hoursAllocated ? String(r.hoursAllocated) : '—',
              r.assessment,
              [r.status, r.observations].filter(Boolean).join('\n'),
            ]
          : [
              `${r.weekLabel}\n${r.startDate}→${r.endDate}`,
              `${r.termLabel}\n${r.sequenceLabel}`,
              `${r.module}\n${r.topic}`,
              `Obj: ${r.objectives}\nAct: ${r.activities}`,
              r.hoursAllocated ? String(r.hoursAllocated) : '—',
              [r.assessment, r.observations].filter(Boolean).join('\n'),
            ];

      doc.font('Helvetica').fontSize(fontSize);
      const heights = cells.map((text, ci) => doc.heightOfString(text || ' ', { width: colWidths[ci] - 6 }));
      const rowH = Math.max(isChecklist ? 19 : 20, Math.max(...heights) + 6);

      if (doc.y + rowH > doc.page.height - margin - 26) {
        doc.addPage();
        drawHeader();
      }

      const y0 = doc.y;
      const fill =
        r.weekType === 'holiday'
          ? '#fef3c7'
          : r.weekType === 'evaluation' || r.weekType === 'official_exam'
            ? '#eff6ff'
            : ri % 2 === 0
              ? '#ffffff'
              : '#f8fafc';
      doc.rect(margin, y0, contentW, rowH).fill(fill);
      doc.strokeColor('#94a3b8').lineWidth(0.35).rect(margin, y0, contentW, rowH).stroke();

      let x = margin;
      cells.forEach((text, ci) => {
        if (ci > 0) {
          doc.strokeColor('#cbd5e1').lineWidth(0.35).moveTo(x, y0).lineTo(x, y0 + rowH).stroke();
        }
        doc
          .fillColor(r.weekType === 'holiday' ? '#78350f' : '#0f172a')
          .font(ci === 0 || (ci === 2 && !isChecklist) ? 'Helvetica-Bold' : 'Helvetica')
          .text(text || ' ', x + 3, y0 + 3, { width: colWidths[ci] - 6 });
        x += colWidths[ci];
      });
      doc.y = y0 + rowH;
    });

    // Official Signatory Footer Block
    if (doc.y + 62 > doc.page.height - margin - 18) {
      doc.addPage();
    }
    doc.y += 16;
    const sigW = contentW / 4;
    mh.signs.forEach((label, idx) => {
      const sx = margin + idx * sigW;
      doc
        .strokeColor('#334155')
        .lineWidth(0.6)
        .moveTo(sx + 10, doc.y + 28)
        .lineTo(sx + sigW - 10, doc.y + 28)
        .stroke();
      doc
        .font('Helvetica-Bold')
        .fontSize(7)
        .fillColor('#0f172a')
        .text(label, sx + 4, doc.y + 32, { width: sigW - 8, align: 'center' });
    });

    const range = doc.bufferedPageRange();
    for (let pi = range.start; pi < range.start + range.count; pi++) {
      doc.switchToPage(pi);
      const fy = doc.page.height - margin + 6;
      doc
        .font('Helvetica')
        .fontSize(6.5)
        .fillColor('#64748b')
        .text(
          `${sheet.schoolName} · MINESEC Progression Sheet · ${sheet.classLevel} ${sheet.subjectName} (${sheet.academicYear})`,
          margin,
          fy,
          { width: contentW * 0.72, lineBreak: false }
        )
        .text(`Page ${pi + 1} / ${range.count}`, margin + contentW * 0.72, fy, {
          width: contentW * 0.28,
          align: 'right',
          lineBreak: false,
        });
    }

    doc.end();
  });
}

export async function generateMinesecDocx(
  sheet: MinesecProgressionSheet,
  portrait = false
): Promise<Buffer> {
  const mh = getMinistryHeader(sheet.language);
  const border = { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' };
  const borders = { top: border, bottom: border, left: border, right: border };
  const headers = portrait
    ? ['Week / Date', 'Term/Seq', 'Module & Topic', 'Objectives & Activities', 'Hrs', 'Assessment']
    : [
        'Week & Dates',
        'Term/Seq',
        'Module / Unit',
        'Topic / Lesson',
        'Competencies / Objectives',
        'Activities / Practicals',
        'Teaching Aids',
        'Hrs',
        'Assessment',
        'Obs.',
      ];

  const colPcts = portrait ? [14, 10, 24, 29, 5, 18] : [10, 8, 10, 14, 14, 13, 9, 4, 10, 8];

  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map(
      (h, ci) =>
        new TableCell({
          borders,
          shading: { type: ShadingType.CLEAR, fill: '1E3A8A' },
          width: { size: colPcts[ci], type: WidthType.PERCENTAGE },
          children: [
            new Paragraph({
              children: [new TextRun({ text: h, bold: true, color: 'FFFFFF', size: 15 })],
              spacing: { before: 40, after: 40 },
            }),
          ],
        })
    ),
  });

  const dataRows = sheet.rows.map((r, ri) => {
    const fill =
      r.weekType === 'holiday'
        ? 'FEF3C7'
        : r.weekType === 'evaluation' || r.weekType === 'official_exam'
          ? 'EFF6FF'
          : ri % 2 === 0
            ? 'FFFFFF'
            : 'F8FAFC';
    const cells = portrait
      ? [
          `${r.weekLabel}\n${r.startDate} → ${r.endDate}`,
          `${r.termLabel}\n${r.sequenceLabel}`,
          `${r.module}\n${r.topic}`,
          `Obj: ${r.objectives}\nAct: ${r.activities}`,
          r.hoursAllocated ? String(r.hoursAllocated) : '—',
          [r.assessment, r.observations].filter(Boolean).join('\n'),
        ]
      : [
          `${r.weekLabel}\n${r.startDate}\n${r.endDate}`,
          `${r.termLabel}\n${r.sequenceLabel}`,
          r.module,
          r.topic,
          r.objectives,
          r.activities,
          r.resources,
          r.hoursAllocated ? String(r.hoursAllocated) : '—',
          r.assessment,
          [r.status, r.observations].filter(Boolean).join('\n'),
        ];
    return new TableRow({
      children: cells.map(
        (txt, ci) =>
          new TableCell({
            borders,
            shading: { type: ShadingType.CLEAR, fill },
            width: { size: colPcts[ci], type: WidthType.PERCENTAGE },
            children: txt.split('\n').map(
              (line, li) =>
                new Paragraph({
                  children: [
                    new TextRun({
                      text: line || ' ',
                      bold: (ci === 0 && li === 0) || (ci === 2 && li === 0),
                      size: 14,
                      color: r.weekType === 'holiday' ? '78350F' : '0F172A',
                    }),
                  ],
                  spacing: { after: 20 },
                })
            ),
          })
      ),
    });
  });

  const signRow = new TableRow({
    children: mh.signs.map(
      (s) =>
        new TableCell({
          borders: {
            top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          },
          width: { size: 25, type: WidthType.PERCENTAGE },
          children: [
            new Paragraph({ text: '', spacing: { before: 320 } }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              border: { top: { style: BorderStyle.SINGLE, size: 6, color: '334155', space: 4 } },
              children: [new TextRun({ text: s, bold: true, size: 16, color: '0F172A' })],
            }),
          ],
        })
    ),
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: portrait ? PageOrientation.PORTRAIT : PageOrientation.LANDSCAPE },
            margin: { top: 600, right: 550, bottom: 600, left: 550 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: `${sheet.schoolName} · MINESEC · ${sheet.academicYear}  —  Page `, size: 14, color: '64748B' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 14, color: '64748B' }),
                  new TextRun({ text: ' / ', size: 14, color: '64748B' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 14, color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: `${mh.republic}  |  ${mh.motto}  |  ${mh.ministry}`, bold: true, size: 16, color: '1E3A8A' }),
            ],
            spacing: { after: 60 },
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: `${sheet.schoolName.toUpperCase()} — ${mh.docLabel}`, bold: true, size: 22, color: '0F172A' })],
            spacing: { after: 80 },
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: `${sheet.subjectName}  |  ${sheet.classLevel}  |  ${sheet.academicYear}  |  Teacher: ${sheet.teacherName}  |  ${sheet.weeklyPeriods} × ${sheet.periodMinutes} min/wk`,
                size: 16,
                color: '334155',
              }),
            ],
            spacing: { after: 80 },
          }),
          new Paragraph({
            children: [
              new TextRun({ text: `Calendar: T1 ${sheet.term1Range} · T2 ${sheet.term2Range} · T3 ${sheet.term3Range}`, size: 15, color: '475569' }),
            ],
            spacing: { after: 100 },
          }),
          new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [headerRow, ...dataRows] }),
          new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [signRow] }),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

export async function exportMinesecProgressionSheet(
  sheet: MinesecProgressionSheet,
  format: ProgressionExportFormat
): Promise<{ buffer: Buffer; mimeType: string; extension: string }> {
  switch (format) {
    case 'pdf_landscape':
    case 'pdf_portrait':
    case 'pdf_checklist':
      return {
        buffer: await generateMinesecPdf(sheet, format),
        mimeType: 'application/pdf',
        extension: 'pdf',
      };
    case 'docx':
      return {
        buffer: await generateMinesecDocx(sheet, false),
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extension: 'docx',
      };
    case 'docx_portrait':
      return {
        buffer: await generateMinesecDocx(sheet, true),
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extension: 'docx',
      };
    case 'csv':
      return {
        buffer: Buffer.from(buildMinesecCsv(sheet), 'utf-8'),
        mimeType: 'text/csv; charset=utf-8',
        extension: 'csv',
      };
    case 'html':
      return {
        buffer: Buffer.from(buildMinesecHtml(sheet), 'utf-8'),
        mimeType: 'text/html; charset=utf-8',
        extension: 'html',
      };
  }
}
