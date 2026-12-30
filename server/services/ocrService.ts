import { GoogleGenAI } from '@google/genai';
import { getRuntimeGeminiApiKey, isRuntimeAiFeatureEnabled } from './platformConfigService.ts';

export interface ExtractedSubjectScore {
  subject: string;
  caScore: number | null;
  examScore: number | null;
  totalScore: number | null;
  maxScore: number | null;
  grade: string;
  remarks: string;
}

export interface ExtractedBookletData {
  studentName: string | null;
  admissionNumber: string | null;
  dateOfBirth: string | null;
  previousSchool: string | null;
  classLevel: string | null;
  academicYear: string | null;
  termLabel: string | null;
  subjects: ExtractedSubjectScore[];
  overallAverage: number | null;
  promotionDecision: string | null;
  remarks: string;
}

export interface BookletOcrResult {
  aiAvailable: boolean;
  extracted: ExtractedBookletData;
  confidence: number;
  flags: string[];
  modelUsed: string | null;
}

const BOOKLET_EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    studentName: { type: ['string', 'null'] },
    admissionNumber: { type: ['string', 'null'] },
    dateOfBirth: { type: ['string', 'null'] },
    previousSchool: { type: ['string', 'null'] },
    classLevel: { type: ['string', 'null'] },
    academicYear: { type: ['string', 'null'] },
    termLabel: { type: ['string', 'null'] },
    overallAverage: { type: ['number', 'null'] },
    promotionDecision: { type: ['string', 'null'] },
    remarks: { type: 'string' },
    confidence: { type: 'number' },
    flags: {
      type: 'array',
      items: { type: 'string' },
    },
    subjects: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          subject: { type: 'string' },
          caScore: { type: ['number', 'null'] },
          examScore: { type: ['number', 'null'] },
          totalScore: { type: ['number', 'null'] },
          maxScore: { type: ['number', 'null'] },
          grade: { type: 'string' },
          remarks: { type: 'string' },
        },
        required: ['subject', 'totalScore', 'grade'],
      },
    },
  },
  required: ['studentName', 'subjects', 'overallAverage', 'confidence', 'flags'],
};

function emptyExtracted(): ExtractedBookletData {
  return {
    studentName: null,
    admissionNumber: null,
    dateOfBirth: null,
    previousSchool: null,
    classLevel: null,
    academicYear: null,
    termLabel: null,
    subjects: [],
    overallAverage: null,
    promotionDecision: null,
    remarks: '',
  };
}

export async function extractReportBookletWithGemini(params: {
  base64Content: string;
  mimeType: string;
  fileName: string;
}): Promise<BookletOcrResult> {
  if (!isRuntimeAiFeatureEnabled('ocr')) {
    return {
      aiAvailable: false,
      extracted: emptyExtracted(),
      confidence: 0,
      flags: ['Automated document OCR is paused by Super Admin AI policy. Queued for manual academic officer inspection.'],
      modelUsed: null,
    };
  }
  const apiKey = getRuntimeGeminiApiKey();
  if (!apiKey) {
    return {
      aiAvailable: false,
      extracted: emptyExtracted(),
      confidence: 0,
      flags: [
        'Automated document OCR engine (GEMINI_API_KEY) is not configured on the server or in Super Admin AI settings. Queued for manual academic officer inspection.',
      ],
      modelUsed: null,
    };
  }

  const base64Clean = params.base64Content.includes(',')
    ? params.base64Content.split(',')[1]
    : params.base64Content;

  const isPdf = params.mimeType === 'application/pdf';
  const mediaPart: any = isPdf
    ? { type: 'document', data: base64Clean, mime_type: 'application/pdf' }
    : { type: 'image', data: base64Clean, mime_type: params.mimeType };

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 12_000, headers: { 'User-Agent': 'aistudio-build' } },
  });

  const prompt = [
    'You are an institutional academic registrar document parser.',
    'Extract only information explicitly visible on the uploaded student report card / report booklet.',
    'Do NOT invent or estimate missing grades, student names, or averages.',
    'If a field is unreadable or absent, return null and list a clear warning in flags.',
    'Compute confidence between 0.0 and 1.0 based on legibility and completeness.',
  ].join(' ');

  try {
    const interaction: any = await Promise.race([
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: [{ type: 'text', text: prompt }, mediaPart],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: BOOKLET_EXTRACTION_SCHEMA,
        },
        store: false,
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Gemini OCR request timed out after 12s')), 12_000)
      ),
    ]);

    const outputs = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
    const textOut = outputs.find((o: any) => o.type === 'text' && typeof o.text === 'string')?.text || '{}';
    const parsed = JSON.parse(textOut);

    const flags: string[] = Array.isArray(parsed.flags)
      ? parsed.flags.map((f: any) => String(f)).filter(Boolean)
      : [];

    const subjects: ExtractedSubjectScore[] = Array.isArray(parsed.subjects)
      ? parsed.subjects.map((s: any) => ({
          subject: String(s?.subject || 'Unknown Subject'),
          caScore: typeof s?.caScore === 'number' ? s.caScore : null,
          examScore: typeof s?.examScore === 'number' ? s.examScore : null,
          totalScore: typeof s?.totalScore === 'number' ? s.totalScore : null,
          maxScore: typeof s?.maxScore === 'number' ? s.maxScore : 100,
          grade: String(s?.grade || ''),
          remarks: String(s?.remarks || ''),
        }))
      : [];

    const extracted: ExtractedBookletData = {
      studentName: parsed.studentName ? String(parsed.studentName) : null,
      admissionNumber: parsed.admissionNumber ? String(parsed.admissionNumber) : null,
      dateOfBirth: parsed.dateOfBirth ? String(parsed.dateOfBirth) : null,
      previousSchool: parsed.previousSchool ? String(parsed.previousSchool) : null,
      classLevel: parsed.classLevel ? String(parsed.classLevel) : null,
      academicYear: parsed.academicYear ? String(parsed.academicYear) : null,
      termLabel: parsed.termLabel ? String(parsed.termLabel) : null,
      subjects,
      overallAverage: typeof parsed.overallAverage === 'number' ? parsed.overallAverage : null,
      promotionDecision: parsed.promotionDecision ? String(parsed.promotionDecision) : null,
      remarks: parsed.remarks ? String(parsed.remarks) : '',
    };

    const confidence = Math.max(0, Math.min(1, Number(parsed.confidence ?? 0.5)));
    if (!extracted.studentName) flags.push('Student name was not clearly detected.');
    if (subjects.length === 0) flags.push('No subject grade table rows could be extracted.');
    if (confidence < 0.75) flags.push('Low OCR legibility confidence — manual review required.');

    return {
      aiAvailable: true,
      extracted,
      confidence,
      flags: Array.from(new Set(flags)),
      modelUsed: 'gemini-4-hydrogen',
    };
  } catch (err: any) {
    return {
      aiAvailable: true,
      extracted: emptyExtracted(),
      confidence: 0,
      flags: [
        `OCR extraction error (${err?.message || 'unknown error'}). Document saved safely for manual verification.`,
      ],
      modelUsed: 'gemini-4-hydrogen',
    };
  }
}
