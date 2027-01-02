import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import { dbExecute, dbQueryAll, dbQueryOne } from './db.ts';
import { requireAuth, requirePasswordChanged } from './routes.ts';
import { storeFileUnified, getSignedOrLocalAccess, deleteFileUnified } from './services/storageRouter.ts';
import {
  buildSafeAiCacheKey,
  generateStudyAiReply,
  isStudyAiConfigured,
  streamStudyAiReply,
  STUDY_AI_MODEL,
  type AiChatTurn,
  type AiMultimodalAttachment,
  type AiResponseLength,
} from './services/geminiStudyService.ts';
import {
  extractDocumentTextForAi,
  validateAiFileUpload,
} from './services/aiDocumentService.ts';
import { writeAuditLog } from './security.ts';

const PAST_QUESTION_UPLOAD_ROLES = new Set([
  'super_admin',
  'platform_super_admin',
  'school_admin',
  'school_proprietor',
  'principal',
  'vice_principal',
  'head_teacher',
  'academic_coordinator',
  'exam_officer',
  'hod',
  'teacher',
  'secondary_teacher',
  'primary_teacher',
  'nursery_teacher',
  'class_teacher',
  'subject_teacher',
]);

const TEACHER_AI_ROLES = new Set([
  ...PAST_QUESTION_UPLOAD_ROLES,
  'nursery_coordinator',
  'primary_coordinator',
]);

const ADMIN_DELETE_PQ_ROLES = new Set([
  'super_admin',
  'platform_super_admin',
  'school_admin',
  'school_proprietor',
  'principal',
  'vice_principal',
  'head_teacher',
  'academic_coordinator',
  'exam_officer',
]);

const ALLOWED_PQ_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
]);

// Simple per-user sliding-window rate limiter for AI endpoints (20 requests / 5 minutes)
const aiRateBuckets = new Map<string, number[]>();
const AI_RATE_LIMIT_MAX = 20;
const AI_RATE_LIMIT_WINDOW_MS = 5 * 60_000;

function checkAiRateLimit(userId: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const prev = (aiRateBuckets.get(userId) || []).filter((ts) => now - ts < AI_RATE_LIMIT_WINDOW_MS);
  if (prev.length >= AI_RATE_LIMIT_MAX) {
    const oldest = prev[0];
    aiRateBuckets.set(userId, prev);
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((AI_RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000)),
    };
  }
  prev.push(now);
  aiRateBuckets.set(userId, prev);
  return { allowed: true };
}

// Per-user concurrency limiter (max 2 simultaneous AI generations)
const activeAiCalls = new Map<string, number>();
const MAX_CONCURRENT_AI_CALLS = 2;

function acquireAiSlot(userId: string): boolean {
  const cur = activeAiCalls.get(userId) || 0;
  if (cur >= MAX_CONCURRENT_AI_CALLS) return false;
  activeAiCalls.set(userId, cur + 1);
  return true;
}

function releaseAiSlot(userId: string) {
  const cur = activeAiCalls.get(userId) || 0;
  if (cur <= 1) activeAiCalls.delete(userId);
  else activeAiCalls.set(userId, cur - 1);
}

// Resolve attachments strictly owned by this user & school tenant
async function resolveUserAiAttachments(params: {
  schoolId: string;
  userId: string;
  attachmentIds: string[];
  inlineAttachments?: Array<{ fileName?: string; mimeType?: string; base64Content?: string }>;
}): Promise<{ aiAttachments: AiMultimodalAttachment[]; linkedIds: string[]; summaryLabels: string[] }> {
  const aiAttachments: AiMultimodalAttachment[] = [];
  const linkedIds: string[] = [];
  const summaryLabels: string[] = [];

  const cleanIds = params.attachmentIds.filter((id) => typeof id === 'string' && id.trim()).slice(0, 5);
  for (const attId of cleanIds) {
    const row = await dbQueryOne<any>(
      `SELECT * FROM ai_chat_attachments WHERE id = ? AND school_id = ? AND user_id = ?`,
      [attId.trim(), params.schoolId, params.userId]
    ).catch(() => null);
    if (!row) continue;

    linkedIds.push(row.id);
    summaryLabels.push(row.original_filename);

    let base64Data: string | undefined;
    const isPdf = String(row.mime_type || '').toLowerCase().includes('pdf');
    const isImage = String(row.mime_type || '').toLowerCase().startsWith('image/');
    const status = String(row.extraction_status || '').toLowerCase();
    const extractedText = String(row.extracted_text || '').trim();
    const needsBinary =
      isImage ||
      (isPdf &&
        status !== 'password_protected' &&
        (status !== 'ready' || extractedText.length < 80));

    if (needsBinary && row.file_id) {
      try {
        const access = await getSignedOrLocalAccess(row.file_id, params.schoolId, 300);
        const upstream = await fetch(access.url);
        if (upstream.ok) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.length <= 10 * 1024 * 1024) {
            base64Data = buf.toString('base64');
          }
        }
      } catch (fetchErr: any) {
        console.warn('[ai-attachments] Could not fetch stored binary for AI analysis:', fetchErr?.message || fetchErr);
      }
    }

    const rawNote = String(row.extraction_note || '');
    const isStalePdfFailure =
      isPdf && /could not extract text|corrupted|unsupported encoding|extraction error/i.test(rawNote);
    const cleanedNote = base64Data
      ? isStalePdfFailure
        ? 'Attached PDF binary ready for direct AI reading.'
        : rawNote
      : !extractedText && isPdf && !row.file_id
      ? 'PDF was uploaded earlier without cloud archiving or readable plain text. Please re-attach the PDF file so the AI can read it directly.'
      : rawNote;

    aiAttachments.push({
      fileName: row.original_filename,
      mimeType: isPdf ? 'application/pdf' : row.mime_type,
      extractedText,
      base64Data,
      extractionNote: cleanedNote,
    });
  }

  // Also support validated inline base64 payloads for immediate analysis (e.g. images/PDFs when cloud storage isn't configured)
  const inlines = Array.isArray(params.inlineAttachments) ? params.inlineAttachments.slice(0, 3) : [];
  for (const raw of inlines) {
    if (!raw?.fileName || !raw?.base64Content) continue;
    try {
      const validated = validateAiFileUpload({
        fileName: raw.fileName,
        mimeType: raw.mimeType || '',
        base64Content: raw.base64Content,
        maxBytes: 10 * 1024 * 1024,
      });
      if (validated.isImage || validated.isPdf) {
        // Avoid duplicating an attachment already loaded from DB with a valid binary
        const existingIdx = aiAttachments.findIndex(
          (a) => a.fileName === validated.safeFileName && !a.base64Data
        );
        if (existingIdx >= 0) {
          aiAttachments[existingIdx] = {
            ...aiAttachments[existingIdx],
            mimeType: validated.mimeType,
            base64Data: validated.buffer.toString('base64'),
            extractionNote: validated.isImage
              ? 'Direct image analysis'
              : 'Direct PDF document analysis',
          };
        } else if (!aiAttachments.some((a) => a.fileName === validated.safeFileName && a.base64Data)) {
          aiAttachments.push({
            fileName: validated.safeFileName,
            mimeType: validated.mimeType,
            base64Data: validated.buffer.toString('base64'),
            extractionNote: validated.isImage ? 'Direct image analysis' : 'Direct PDF document analysis',
          });
        }
      } else {
        const extracted = await extractDocumentTextForAi(validated);
        const existingIdx = aiAttachments.findIndex(
          (a) => a.fileName === validated.safeFileName && !a.extractedText
        );
        if (existingIdx >= 0) {
          aiAttachments[existingIdx] = {
            ...aiAttachments[existingIdx],
            extractedText: extracted.extractedText,
            extractionNote: extracted.extractionNote,
          };
        } else if (!aiAttachments.some((a) => a.fileName === validated.safeFileName)) {
          aiAttachments.push({
            fileName: validated.safeFileName,
            mimeType: validated.mimeType,
            extractedText: extracted.extractedText,
            extractionNote: extracted.extractionNote,
          });
        }
      }
      if (!summaryLabels.includes(validated.safeFileName)) {
        summaryLabels.push(validated.safeFileName);
      }
    } catch {
      // Skip invalid inline attachment silently
    }
  }

  return { aiAttachments, linkedIds, summaryLabels };
}

function getUserDutyPostCode(req: Request): string {
  const user: any = req.auth?.user;
  return String(user?.dutyPostCode ?? user?.duty_post_code ?? '').toLowerCase();
}

function getUserDisplayName(req: Request): string {
  const user: any = req.auth?.user;
  return String(user?.displayName ?? user?.display_name ?? user?.email ?? '').trim();
}

function getEffectiveRole(req: Request): string {
  return String(getUserDutyPostCode(req) || req.auth?.user?.role || '').toLowerCase();
}

function canUploadPastQuestions(req: Request): boolean {
  const role = String(req.auth?.user?.role || '').toLowerCase();
  const duty = getUserDutyPostCode(req);
  return Boolean(
    req.auth?.isPlatformSuperAdmin ||
      PAST_QUESTION_UPLOAD_ROLES.has(role) ||
      PAST_QUESTION_UPLOAD_ROLES.has(duty)
  );
}

function canUseTeacherAi(req: Request): boolean {
  const role = String(req.auth?.user?.role || '').toLowerCase();
  const duty = getUserDutyPostCode(req);
  return Boolean(
    req.auth?.isPlatformSuperAdmin ||
      TEACHER_AI_ROLES.has(role) ||
      TEACHER_AI_ROLES.has(duty)
  );
}

async function persistAiExchange(params: {
  schoolId: string;
  userId: string;
  portalMode: 'student' | 'teacher';
  toolMode: string;
  sessionId: string;
  subjectName: string;
  classLevelName: string;
  pastQuestionId?: string;
  userMessage: string;
  reply: string;
  model: string;
  latencyMs: number;
}) {
  const now = new Date().toISOString();
  const botTime = new Date(Date.now() + 1).toISOString();
  const userMsgId = `aim_${Date.now()}_u_${crypto.randomBytes(3).toString('hex')}`;
  const botMsgId = `aim_${Date.now()}_a_${crypto.randomBytes(3).toString('hex')}`;
  let sessionId = params.sessionId || `ais_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  let historySaved = false;

  try {
    if (!params.sessionId) {
      const autoTitle = params.userMessage.replace(/\s+/g, ' ').slice(0, 72);
      await dbExecute(
        `INSERT INTO ai_chat_sessions (id, school_id, user_id, portal_mode, tool_mode, title, subject_name, class_level_name, past_question_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sessionId,
          params.schoolId,
          params.userId,
          params.portalMode,
          params.toolMode,
          autoTitle,
          params.subjectName,
          params.classLevelName,
          params.pastQuestionId || '',
          now,
          now,
        ]
      );
    } else {
      await dbExecute(`UPDATE ai_chat_sessions SET updated_at = ?, tool_mode = ? WHERE id = ?`, [
        now,
        params.toolMode,
        sessionId,
      ]);
    }

    await dbExecute(
      `INSERT INTO ai_chat_messages (id, session_id, school_id, user_id, role, content, model, latency_ms, created_at)
       VALUES (?, ?, ?, ?, 'user', ?, '', 0, ?)`,
      [userMsgId, sessionId, params.schoolId, params.userId, params.userMessage, now]
    );
    await dbExecute(
      `INSERT INTO ai_chat_messages (id, session_id, school_id, user_id, role, content, model, latency_ms, created_at)
       VALUES (?, ?, ?, ?, 'assistant', ?, ?, ?, ?)`,
      [botMsgId, sessionId, params.schoolId, params.userId, params.reply, params.model, params.latencyMs, botTime]
    );
    historySaved = true;
  } catch (dbErr) {
    console.warn('[AI history persistence skipped]', (dbErr as any)?.message || dbErr);
  }

  return {
    sessionId,
    historySaved,
    userMessage: { id: userMsgId, role: 'user' as const, content: params.userMessage, created_at: now },
    assistantMessage: {
      id: botMsgId,
      role: 'assistant' as const,
      content: params.reply,
      model: params.model,
      latency_ms: params.latencyMs,
      created_at: botTime,
    },
  };
}

function wantsSseStream(req: Request): boolean {
  const accept = String(req.headers.accept || '').toLowerCase();
  return req.body?.stream === true || accept.includes('text/event-stream');
}

function initSseHeaders(res: Response) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof (res as any).flushHeaders === 'function') {
    (res as any).flushHeaders();
  }
}

function writeSseEvent(res: Response, payload: Record<string, any>) {
  if (!res.writableEnded && !res.destroyed) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
}

function resolveSchoolId(req: Request): string {
  const requested = String(req.query.schoolId || req.body?.schoolId || '').trim();
  if (req.auth?.isPlatformSuperAdmin && requested) return requested;
  return req.auth!.schoolId;
}

function mapPastQuestionRow(row: any) {
  return {
    id: row.id,
    schoolId: row.school_id,
    title: row.title,
    description: row.description || '',
    subjectId: row.subject_id || '',
    subjectName: row.subject_name || '',
    classLevelId: row.class_level_id || '',
    classLevelName: row.class_level_name || '',
    educationLevelCode: row.education_level_code || 'secondary',
    examYear: Number(row.exam_year) || new Date().getFullYear(),
    examType: row.exam_type || 'Mock Exam',
    termLabel: row.term_label || '',
    fileId: row.file_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSize: Number(row.file_size) || 0,
    uploadedByUserId: row.uploaded_by_user_id,
    uploadedByName: row.uploaded_by_name || '',
    uploadedByRole: row.uploaded_by_role || '',
    downloadCount: Number(row.download_count) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function buildStudentSystemInstruction(mode: string, language: string, schoolName: string): string {
  const langLine =
    language === 'fr'
      ? 'Respond in clear, encouraging French.'
      : language === 'bilingual'
      ? 'Respond primarily in the language used by the student (English or French), adding key bilingual vocabulary terms when helpful.'
      : 'Respond in clear, encouraging English.';

  const modeRules: Record<string, string> = {
    tutor:
      'Explain concepts clearly from first principles using relatable examples suitable for school students. Break complex ideas into numbered steps and end with one quick check-for-understanding question.',
    solve_past_question:
      'Act as an exam preparation tutor. Walk through the problem step by step: identify what the question is asking, list the formula/rule/principle needed, show every working step clearly, highlight common exam mistakes to avoid, and state the final answer clearly.',
    quiz:
      'Generate 5 well-structured practice exam questions matching the student’s topic/class level (mix of MCQ and short answer). Include a clearly separated "Answer Key & Explanations" section at the bottom.',
    flashcards:
      'Create 8 concise Q&A revision flashcards covering the essential definitions, formulas, dates, or principles for the topic. Format each clearly as Card N -> Front: ... / Back: ...',
    summarize:
      'Produce a clean, high-yield study summary with Key Concepts, Important Formulas/Definitions, Real-World Examples, and Quick Exam Tips.',
    study_plan:
      'Create a realistic, structured revision timetable broken down by day/session, prioritizing high-weight topics, active recall, past question practice, and short breaks.',
  };

  return [
    `You are the official Student AI Study Assistant inside the ${schoolName} Student Portal.`,
    langLine,
    modeRules[mode] || modeRules.tutor,
    'Academic integrity rule: teach the student how to think and solve problems rather than encouraging cheating during live exams.',
    'Keep formatting crisp and easy to read using short headings, bullet points, and numbered steps. Do not emit raw HTML.',
    'Write math formulas using clean plain text and Unicode symbols (such as x², ×, ÷, √, →, ≠, ≤, ≥) instead of raw LaTeX $...$ delimiters so students can read them clearly.',
    'Never invent grades, official school policies, or specific past paper questions that the user did not provide — if a past question document title/metadata is referenced without its full text, explain how to approach that exam topic and invite the student to paste the exact question text or number.',
  ].join(' ');
}

function buildTeacherSystemInstruction(mode: string, language: string, schoolName: string): string {
  const langLine =
    language === 'fr'
      ? 'Write the output in professional academic French.'
      : language === 'bilingual'
      ? 'Write clearly in the requested language (English or French) and include bilingual EN/FR headings or key terminology where useful for Cameroon bilingual schools.'
      : 'Write the output in clear, professional academic English.';

  const modeRules: Record<string, string> = {
    lesson_plan:
      'Create a complete, classroom-ready lesson plan including: Topic, Class/Level, Duration, Learning Objectives (measurable), Prerequisite Knowledge, Teaching Aids/Materials, Structured Lesson Progression (Introduction, Presentation/Explanation, Guided Practice, Independent Practice, Assessment/Plenary), Timing per stage, Homework, and Teacher Reflection Prompts.',
    scheme_of_work:
      'Draft a structured Scheme of Work formatted clearly by Week/Unit with Topic, Specific Objectives, Content/Sub-topics, Teaching & Learning Activities, Resources, and Assessment Methods.',
    quiz_exam:
      'Draft a balanced, curriculum-aligned test/exam paper with clear instructions, total marks, time allowed, Section A (Multiple Choice / Objective), Section B (Short Answer / Structured), and Section C (Essay / Problem Solving) where appropriate. Follow with a separate Marking Guide.',
    marking_scheme:
      'Produce a fair, detailed marking scheme / rubric with point-by-point mark allocation, acceptable alternative answers, method marks vs accuracy marks, and common student errors to watch for.',
    worksheet:
      'Create a printable student classroom worksheet with clear instructions, warm-up questions, core practice exercises progressing from easy to challenging, and one extension challenge.',
    explanation_notes:
      'Write comprehensive, clear chalkboard/student handout notes ready to be taught or shared directly with the class, including definitions, worked examples, diagrams described in text, and key takeaways.',
    differentiation:
      'Provide tiered teaching strategies and tasks for the same lesson objective across three learner groups: Support/Foundation, Core/On-Level, and Extension/Advanced, plus practical classroom inclusion tips.',
  };

  return [
    `You are the official AI Lesson Preparation & Teaching Assistant inside the ${schoolName} Teacher Portal.`,
    langLine,
    modeRules[mode] || modeRules.lesson_plan,
    'Support Nursery, Primary, and Secondary (General & Technical) education standards cleanly.',
    'Keep formatting structured, practical, and immediately usable by a busy teacher. Do not emit raw HTML.',
    'Write math formulas using clean plain text and Unicode symbols (such as x², ×, ÷, √, →, ≠, ≤, ≥) instead of raw LaTeX $...$ delimiters so teachers can copy and print them directly.',
  ].join(' ');
}

export function buildStudyAndAiRouter(): Router {
  const router = Router();

  // All routes require authenticated account with updated password
  router.use('/past-questions', requireAuth, requirePasswordChanged);
  router.use('/ai', requireAuth, requirePasswordChanged);

  // =========================================================================
  // 1. PAST EXAMINATION QUESTIONS LIBRARY (VP / STAFF UPLOAD, STUDENT STUDY)
  // =========================================================================
  router.get('/past-questions/meta', async (req: Request, res: Response) => {
    const schoolId = resolveSchoolId(req);
    const [school, classLevels, subjects, yearRows] = await Promise.all([
      dbQueryOne<any>(`SELECT id, name FROM schools WHERE id = ?`, [schoolId]).catch(() => null),
      dbQueryAll<any>(
        `SELECT id, name, code, education_level_code, sort_order FROM class_levels WHERE school_id = ? ORDER BY sort_order ASC, name ASC`,
        [schoolId]
      ).catch(() => []),
      dbQueryAll<any>(
        `SELECT id, name, code, education_level_code FROM subjects WHERE school_id = ? ORDER BY name ASC`,
        [schoolId]
      ).catch(() => []),
      dbQueryAll<{ exam_year: number }>(
        `SELECT DISTINCT exam_year FROM exam_past_questions WHERE school_id = ? AND is_active = 1 ORDER BY exam_year DESC`,
        [schoolId]
      ).catch(() => []),
    ]);

    let studentClassLevelId = '';
    const role = getEffectiveRole(req);
    if (role === 'student') {
      const stu = await dbQueryOne<{ class_level_id: string }>(
        `SELECT class_level_id FROM students WHERE school_id = ? AND (user_id = ? OR LOWER(email) = LOWER(?)) LIMIT 1`,
        [schoolId, req.auth!.user.id, req.auth!.user.email || '']
      ).catch(() => null);
      studentClassLevelId = stu?.class_level_id || '';
    }

    res.json({
      school: school || { id: schoolId, name: 'School' },
      classLevels,
      subjects,
      years: yearRows.map((r) => Number(r.exam_year)).filter(Boolean),
      canUpload: canUploadPastQuestions(req),
      studentClassLevelId,
    });
  });

  router.get('/past-questions', async (req: Request, res: Response) => {
    const schoolId = resolveSchoolId(req);
    const classLevelId = String(req.query.classLevelId || '').trim();
    const subjectId = String(req.query.subjectId || '').trim();
    const examYear = Number(req.query.examYear || 0);
    const examType = String(req.query.examType || '').trim();
    const levelCode = String(req.query.educationLevelCode || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();

    const includeUnpublished =
      (req.query.includeUnpublished === '1' || req.query.includeUnpublished === 'true') &&
      canUploadPastQuestions(req);

    const params: any[] = [schoolId];
    let sql = includeUnpublished
      ? `SELECT * FROM exam_past_questions WHERE school_id = ?`
      : `SELECT * FROM exam_past_questions WHERE school_id = ? AND is_active = 1`;
    if (classLevelId) {
      sql += ` AND class_level_id = ?`;
      params.push(classLevelId);
    }
    if (subjectId) {
      sql += ` AND subject_id = ?`;
      params.push(subjectId);
    }
    if (examYear > 1990 && examYear < 2100) {
      sql += ` AND exam_year = ?`;
      params.push(examYear);
    }
    if (examType) {
      sql += ` AND LOWER(exam_type) = LOWER(?)`;
      params.push(examType);
    }
    if (levelCode && ['nursery', 'primary', 'secondary'].includes(levelCode)) {
      sql += ` AND education_level_code = ?`;
      params.push(levelCode);
    }
    sql += ` ORDER BY exam_year DESC, created_at DESC LIMIT 200`;

    const rows = await dbQueryAll<any>(sql, params).catch(() => []);
    const filtered = rows
      .filter((r) => {
        if (!q) return true;
        return `${r.title} ${r.description || ''} ${r.subject_name || ''} ${r.class_level_name || ''} ${r.exam_type || ''} ${r.exam_year || ''}`
          .toLowerCase()
          .includes(q);
      })
      .map(mapPastQuestionRow);

    res.json({
      items: filtered,
      canUpload: canUploadPastQuestions(req),
    });
  });

  router.post('/past-questions', async (req: Request, res: Response) => {
    if (!canUploadPastQuestions(req)) {
      return res.status(403).json({
        error: 'Only the Vice Principal, Principal, Exam Officer, or authorized teaching staff can upload past questions.',
      });
    }

    const schoolId = resolveSchoolId(req);
    const body = req.body || {};
    const title = String(body.title || '').trim().slice(0, 180);
    const fileName = String(body.fileName || '').trim();
    const mimeType = String(body.mimeType || '').split(';')[0].trim().toLowerCase();
    const base64Content = String(body.base64Content || '');

    if (!title) return res.status(400).json({ error: 'Please provide a title for the past question paper.' });
    if (!fileName || !base64Content) {
      return res.status(400).json({ error: 'Please attach a past question document (PDF, Word, image, or TXT).' });
    }
    if (!ALLOWED_PQ_MIME_TYPES.has(mimeType)) {
      return res.status(400).json({
        error: 'Unsupported file format. Please upload PDF, DOC, DOCX, JPG, PNG, WEBP, or TXT.',
      });
    }

    const classLevelId = String(body.classLevelId || '').trim();
    let classLevelName = String(body.classLevelName || '').trim().slice(0, 120);
    let educationLevelCode = ['nursery', 'primary', 'secondary'].includes(String(body.educationLevelCode))
      ? String(body.educationLevelCode)
      : 'secondary';

    if (classLevelId) {
      const cl = await dbQueryOne<any>(
        `SELECT id, name, education_level_code FROM class_levels WHERE id = ? AND school_id = ?`,
        [classLevelId, schoolId]
      ).catch(() => null);
      if (cl) {
        classLevelName = cl.name;
        if (['nursery', 'primary', 'secondary'].includes(String(cl.education_level_code))) {
          educationLevelCode = String(cl.education_level_code);
        }
      }
    }

    const subjectId = String(body.subjectId || '').trim();
    let subjectName = String(body.subjectName || '').trim().slice(0, 120);
    if (subjectId) {
      const sb = await dbQueryOne<any>(
        `SELECT id, name FROM subjects WHERE id = ? AND school_id = ?`,
        [subjectId, schoolId]
      ).catch(() => null);
      if (sb) subjectName = sb.name;
    }

    const examYearRaw = Number(body.examYear);
    const examYear =
      Number.isFinite(examYearRaw) && examYearRaw >= 1990 && examYearRaw <= new Date().getFullYear() + 1
        ? Math.floor(examYearRaw)
        : new Date().getFullYear();

    const examType = String(body.examType || 'Mock Exam').trim().slice(0, 80) || 'Mock Exam';
    const termLabel = String(body.termLabel || '').trim().slice(0, 60);
    const description = String(body.description || '').trim().slice(0, 1000);

    try {
      const stored = await storeFileUnified({
        schoolId,
        originalName: fileName,
        mimeType,
        base64Content,
        bucket: 'examination-documents',
        entityType: 'exam_past_question',
        accessLevel: 'restricted',
        ownerUserId: req.auth!.user.id,
        maxBytes: 10 * 1024 * 1024, // Keep within express.json 16MB limit after base64 expansion
      });

      const id = `pq_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const now = new Date().toISOString();
      await dbExecute(
        `INSERT INTO exam_past_questions (
          id, school_id, title, description,
          subject_id, subject_name, class_level_id, class_level_name, education_level_code,
          exam_year, exam_type, term_label,
          file_id, file_name, mime_type, file_size,
          uploaded_by_user_id, uploaded_by_name, uploaded_by_role,
          download_count, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
        [
          id,
          schoolId,
          title,
          description,
          subjectId,
          subjectName,
          classLevelId,
          classLevelName,
          educationLevelCode,
          examYear,
          examType,
          termLabel,
          stored.id,
          stored.originalFilename,
          stored.mimeType,
          stored.fileSize,
          req.auth!.user.id,
          getUserDisplayName(req),
          getEffectiveRole(req),
          now,
          now,
        ]
      );

      // Update file entity_id reference cleanly
      await dbExecute(`UPDATE files SET entity_id = ? WHERE id = ?`, [id, stored.id]).catch(() => {});

      const created = await dbQueryOne<any>(`SELECT * FROM exam_past_questions WHERE id = ?`, [id]);
      res.status(201).json({
        ok: true,
        item: mapPastQuestionRow(created),
      });
    } catch (err: any) {
      res.status(err?.status || 400).json({
        error: err?.message || 'Unable to upload past question document.',
        code: err?.code,
      });
    }
  });

  router.get('/past-questions/:id/download', async (req: Request, res: Response) => {
    const pq = await dbQueryOne<any>(
      `SELECT * FROM exam_past_questions WHERE id = ? AND is_active = 1`,
      [req.params.id]
    );
    if (!pq) return res.status(404).json({ error: 'Past question paper not found.' });
    if (pq.school_id !== req.auth!.schoolId && !req.auth?.isPlatformSuperAdmin) {
      return res.status(403).json({ error: 'Cross-school access denied.' });
    }

    try {
      const access = await getSignedOrLocalAccess(pq.file_id, pq.school_id, 600);
      await dbExecute(
        `UPDATE exam_past_questions SET download_count = download_count + 1, updated_at = ? WHERE id = ?`,
        [new Date().toISOString(), pq.id]
      ).catch(() => {});

      if (String(req.query.format || '') === 'json') {
        return res.json({
          url: access.url,
          fileName: pq.file_name,
          mimeType: pq.mime_type,
        });
      }

      const upstream = await fetch(access.url);
      if (!upstream.ok) {
        return res.status(502).json({ error: 'Unable to retrieve file from cloud storage.' });
      }
      const safeName = String(pq.file_name || 'past-question').replace(/[^a-zA-Z0-9._-]/g, '_');
      const inline = req.query.inline === '1' || req.query.inline === 'true';
      res.setHeader('Content-Type', pq.mime_type || 'application/octet-stream');
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.send(buf);
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Unable to generate download link.' });
    }
  });

  router.patch('/past-questions/:id', async (req: Request, res: Response) => {
    const pq = await dbQueryOne<any>(`SELECT * FROM exam_past_questions WHERE id = ?`, [req.params.id]);
    if (!pq) return res.status(404).json({ error: 'Past question paper not found.' });
    if (pq.school_id !== req.auth!.schoolId && !req.auth?.isPlatformSuperAdmin) {
      return res.status(403).json({ error: 'Cross-school access denied.' });
    }
    const role = String(req.auth?.user?.role || '').toLowerCase();
    const duty = getUserDutyPostCode(req);
    const allowed =
      req.auth?.isPlatformSuperAdmin ||
      ADMIN_DELETE_PQ_ROLES.has(role) ||
      ADMIN_DELETE_PQ_ROLES.has(duty) ||
      pq.uploaded_by_user_id === req.auth!.user.id;
    if (!allowed) {
      return res.status(403).json({ error: 'Only the uploader, Vice Principal, Principal, or Exam Officer can update this paper.' });
    }

    const body = req.body || {};
    const title = body.title !== undefined ? String(body.title).trim().slice(0, 180) : pq.title;
    if (!title) return res.status(400).json({ error: 'Title cannot be empty.' });
    const description = body.description !== undefined ? String(body.description).trim().slice(0, 1000) : pq.description;
    const examType = body.examType !== undefined ? String(body.examType).trim().slice(0, 80) : pq.exam_type;
    const termLabel = body.termLabel !== undefined ? String(body.termLabel).trim().slice(0, 60) : pq.term_label;
    const examYear = body.examYear !== undefined ? Number(body.examYear) : Number(pq.exam_year);
    const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : Number(pq.is_active);
    const subjectId = body.subjectId !== undefined ? String(body.subjectId).trim() : pq.subject_id;
    const subjectName = body.subjectName !== undefined ? String(body.subjectName).trim().slice(0, 120) : pq.subject_name;
    const classLevelId = body.classLevelId !== undefined ? String(body.classLevelId).trim() : pq.class_level_id;
    const classLevelName = body.classLevelName !== undefined ? String(body.classLevelName).trim().slice(0, 120) : pq.class_level_name;

    let fileId = pq.file_id;
    let fileName = pq.file_name;
    let mimeType = pq.mime_type;
    let fileSize = Number(pq.file_size || 0);

    if (body.fileName && body.base64Content) {
      const nextMime = String(body.mimeType || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_PQ_MIME_TYPES.has(nextMime)) {
        return res.status(400).json({ error: 'Unsupported file format. Please upload PDF, DOC, DOCX, JPG, PNG, WEBP, or TXT.' });
      }
      const stored = await storeFileUnified({
        schoolId: pq.school_id,
        originalName: String(body.fileName).trim(),
        mimeType: nextMime,
        base64Content: String(body.base64Content),
        bucket: 'examination-documents',
        entityType: 'exam_past_question',
        entityId: pq.id,
        accessLevel: 'restricted',
        ownerUserId: req.auth!.user.id,
        maxBytes: 10 * 1024 * 1024,
      });
      fileId = stored.id;
      fileName = stored.originalFilename;
      mimeType = stored.mimeType;
      fileSize = stored.fileSize;
      await deleteFileUnified(pq.file_id, pq.school_id).catch(() => {});
    }

    const now = new Date().toISOString();
    await dbExecute(
      `UPDATE exam_past_questions
       SET title = ?, description = ?, subject_id = ?, subject_name = ?,
           class_level_id = ?, class_level_name = ?, exam_year = ?, exam_type = ?, term_label = ?,
           file_id = ?, file_name = ?, mime_type = ?, file_size = ?, is_active = ?, updated_at = ?
       WHERE id = ?`,
      [
        title,
        description,
        subjectId,
        subjectName,
        classLevelId,
        classLevelName,
        Number.isFinite(examYear) ? Math.floor(examYear) : Number(pq.exam_year),
        examType || 'Mock Exam',
        termLabel,
        fileId,
        fileName,
        mimeType,
        fileSize,
        isActive,
        now,
        pq.id,
      ]
    );
    const updated = await dbQueryOne<any>(`SELECT * FROM exam_past_questions WHERE id = ?`, [pq.id]);
    res.json({ ok: true, item: mapPastQuestionRow(updated) });
  });

  router.delete('/past-questions/:id', async (req: Request, res: Response) => {
    const pq = await dbQueryOne<any>(`SELECT * FROM exam_past_questions WHERE id = ?`, [req.params.id]);
    if (!pq) return res.status(404).json({ error: 'Past question paper not found.' });
    if (pq.school_id !== req.auth!.schoolId && !req.auth?.isPlatformSuperAdmin) {
      return res.status(403).json({ error: 'Cross-school access denied.' });
    }
    const role = String(req.auth?.user?.role || '').toLowerCase();
    const duty = getUserDutyPostCode(req);
    const allowed =
      req.auth?.isPlatformSuperAdmin ||
      ADMIN_DELETE_PQ_ROLES.has(role) ||
      ADMIN_DELETE_PQ_ROLES.has(duty) ||
      pq.uploaded_by_user_id === req.auth!.user.id;
    if (!allowed) {
      return res.status(403).json({ error: 'Only the uploader or academic leadership can remove this past question.' });
    }

    await dbExecute(
      `UPDATE exam_past_questions SET is_active = 0, updated_at = ? WHERE id = ?`,
      [new Date().toISOString(), pq.id]
    );
    await deleteFileUnified(pq.file_id, pq.school_id).catch(() => {});
    res.json({ ok: true });
  });

  // =========================================================================
  // 2. REAL SERVER-SIDE GEMINI AI (STUDENT STUDY & TEACHER LESSON PREP)
  // =========================================================================
  router.get('/ai/status', async (_req: Request, res: Response) => {
    res.json({
      configured: isStudyAiConfigured(),
      model: STUDY_AI_MODEL,
      streaming: true,
    });
  });

  router.get('/ai/sessions', async (req: Request, res: Response) => {
    const schoolId = req.auth!.schoolId;
    const portalMode = String(req.query.portalMode || '').trim();
    const params: any[] = [schoolId, req.auth!.user.id];
    let sql = `SELECT * FROM ai_chat_sessions WHERE school_id = ? AND user_id = ?`;
    if (portalMode === 'student' || portalMode === 'teacher') {
      sql += ` AND portal_mode = ?`;
      params.push(portalMode);
    }
    sql += ` ORDER BY updated_at DESC LIMIT 40`;

    const sessions = await dbQueryAll<any>(sql, params).catch(() => []);
    res.json({
      sessions: sessions.map((s) => ({
        id: s.id,
        portalMode: s.portal_mode,
        toolMode: s.tool_mode,
        title: s.title,
        subjectName: s.subject_name || '',
        classLevelName: s.class_level_name || '',
        pastQuestionId: s.past_question_id || '',
        createdAt: s.created_at,
        updatedAt: s.updated_at,
      })),
    });
  });

  router.get('/ai/sessions/:id', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(
      `SELECT * FROM ai_chat_sessions WHERE id = ? AND school_id = ? AND user_id = ?`,
      [req.params.id, req.auth!.schoolId, req.auth!.user.id]
    );
    if (!sess) return res.status(404).json({ error: 'Conversation not found.' });

    const messages = await dbQueryAll<any>(
      `SELECT id, role, content, model, latency_ms, created_at FROM ai_chat_messages WHERE session_id = ? ORDER BY created_at ASC LIMIT 120`,
      [sess.id]
    ).catch(() => []);

    res.json({
      session: {
        id: sess.id,
        portalMode: sess.portal_mode,
        toolMode: sess.tool_mode,
        title: sess.title,
        subjectName: sess.subject_name || '',
        classLevelName: sess.class_level_name || '',
        pastQuestionId: sess.past_question_id || '',
        createdAt: sess.created_at,
        updatedAt: sess.updated_at,
      },
      messages,
    });
  });

  router.delete('/ai/sessions/:id', async (req: Request, res: Response) => {
    const sess = await dbQueryOne<any>(
      `SELECT id FROM ai_chat_sessions WHERE id = ? AND school_id = ? AND user_id = ?`,
      [req.params.id, req.auth!.schoolId, req.auth!.user.id]
    );
    if (!sess) return res.status(404).json({ error: 'Conversation not found.' });
    await dbExecute(`DELETE FROM ai_chat_messages WHERE session_id = ?`, [sess.id]);
    await dbExecute(`DELETE FROM ai_chat_sessions WHERE id = ?`, [sess.id]);
    res.json({ ok: true });
  });

  // Upload & securely extract educational documents/images for AI Teacher & Student portals
  router.post('/ai/attachments', async (req: Request, res: Response) => {
    const body = req.body || {};
    const portalMode = body.portalMode === 'teacher' ? 'teacher' : 'student';
    if (portalMode === 'teacher' && !canUseTeacherAi(req)) {
      return res.status(403).json({ error: 'Teacher AI attachments are restricted to teachers and academic leadership.' });
    }

    const schoolId = req.auth!.schoolId;
    const userId = req.auth!.user.id;
    const sessionId = String(body.sessionId || '').trim();
    const fileName = String(body.fileName || '').trim();
    const mimeType = String(body.mimeType || '').trim();
    const base64Content = String(body.base64Content || '');

    let validated;
    try {
      validated = validateAiFileUpload({ fileName, mimeType, base64Content, maxBytes: 10 * 1024 * 1024 });
    } catch (err: any) {
      return res.status(err?.status || 400).json({ error: err?.message || 'Invalid file upload.', code: err?.code });
    }

    const extraction = await extractDocumentTextForAi(validated);

    // Attempt private cloud storage via configured provider (Supabase / Cloudinary)
    let fileId = '';
    let storageProvider = 'ephemeral_analysis_only';
    let cloudStored = false;
    let storageNotice = '';

    try {
      const stored = await storeFileUnified({
        schoolId,
        originalName: validated.safeFileName,
        mimeType: validated.mimeType,
        base64Content,
        bucket: portalMode === 'teacher' ? 'teacher-documents' : 'student-documents',
        entityType: `ai_${portalMode}_attachment`,
        entityId: sessionId,
        accessLevel: 'private',
        ownerUserId: userId,
        maxBytes: 10 * 1024 * 1024,
      });
      fileId = stored.id;
      storageProvider = stored.storageProvider;
      cloudStored = true;
    } catch (cloudErr: any) {
      storageNotice =
        cloudErr?.code === 'CLOUD_STORAGE_REQUIRED'
          ? 'Cloud storage (Supabase/Cloudinary) is not configured yet. Document text/analysis works for this session; configure cloud storage for permanent file archiving.'
          : cloudErr?.message || 'Could not archive file in cloud storage.';
    }

    const attId = `aia_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    let dbSaved = false;
    try {
      await dbExecute(
        `INSERT INTO ai_chat_attachments (
           id, school_id, session_id, message_id, user_id, portal_mode, file_id, storage_provider,
           original_filename, mime_type, file_extension, file_size, checksum_sha256,
           extracted_text, extraction_status, extraction_note, page_count, created_at
         ) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          attId,
          schoolId,
          sessionId,
          userId,
          portalMode,
          fileId,
          storageProvider,
          validated.safeFileName,
          validated.mimeType,
          validated.ext,
          validated.buffer.length,
          validated.sha256,
          extraction.extractedText,
          extraction.extractionStatus,
          extraction.extractionNote,
          extraction.pageCount,
          now,
        ]
      );
      dbSaved = true;
    } catch {
      // Allow graceful response when DB isn't migrated yet
    }

    res.status(201).json({
      ok: true,
      attachment: {
        id: dbSaved ? attId : '',
        fileName: validated.safeFileName,
        mimeType: validated.mimeType,
        fileExtension: validated.ext,
        fileSize: validated.buffer.length,
        pageCount: extraction.pageCount,
        extractionStatus: extraction.extractionStatus,
        extractionNote: extraction.extractionNote,
        extractedCharCount: extraction.extractedText.length,
        storageProvider,
        cloudStored,
        storageNotice,
        requiresInlineBinary:
          !cloudStored &&
          (validated.isImage ||
            (validated.isPdf &&
              extraction.extractionStatus !== 'password_protected' &&
              (extraction.extractionStatus !== 'ready' || extraction.extractedText.trim().length < 80))),
        previewText: extraction.extractedText.slice(0, 320),
        createdAt: now,
      },
    });
  });

  router.get('/ai/attachments/:id/download', async (req: Request, res: Response) => {
    const att = await dbQueryOne<any>(
      `SELECT * FROM ai_chat_attachments WHERE id = ?`,
      [req.params.id]
    ).catch(() => null);
    if (!att) return res.status(404).json({ error: 'Attachment not found.' });
    if (att.school_id !== req.auth!.schoolId || (att.user_id !== req.auth!.user.id && !req.auth?.isPlatformSuperAdmin)) {
      return res.status(403).json({ error: 'You do not have permission to access this private file.' });
    }
    if (!att.file_id) {
      return res.status(404).json({ error: 'Original file was not archived in cloud storage (configure Supabase/Cloudinary for permanent storage).' });
    }
    try {
      const access = await getSignedOrLocalAccess(att.file_id, att.school_id, 300);
      res.json({ url: access.url, fileName: att.original_filename, mimeType: att.mime_type });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Unable to generate secure file link.' });
    }
  });

  router.delete('/ai/attachments/:id', async (req: Request, res: Response) => {
    const att = await dbQueryOne<any>(
      `SELECT * FROM ai_chat_attachments WHERE id = ?`,
      [req.params.id]
    ).catch(() => null);
    if (!att) return res.status(404).json({ error: 'Attachment not found.' });
    if (att.school_id !== req.auth!.schoolId || (att.user_id !== req.auth!.user.id && !req.auth?.isPlatformSuperAdmin)) {
      return res.status(403).json({ error: 'You do not have permission to delete this attachment.' });
    }
    if (att.file_id) {
      await deleteFileUnified(att.file_id, att.school_id).catch(() => {});
    }
    await dbExecute(`DELETE FROM ai_chat_attachments WHERE id = ?`, [att.id]);
    res.json({ ok: true });
  });

  router.post('/ai/student-study', async (req: Request, res: Response) => {
    const limit = checkAiRateLimit(req.auth!.user.id);
    if (!limit.allowed) {
      return res.status(429).json({
        error: `You have sent too many AI requests in a short time. Please wait ${limit.retryAfterSec} seconds and try again.`,
      });
    }

    if (!acquireAiSlot(req.auth!.user.id)) {
      return res.status(429).json({
        error: 'You already have 2 active AI requests running. Please wait for one to finish or click Stop.',
      });
    }

    const schoolId = req.auth!.schoolId;
    const body = req.body || {};
    const message = String(body.message || '').trim().slice(0, 4000);
    if (!message) {
      releaseAiSlot(req.auth!.user.id);
      return res.status(400).json({ error: 'Please type a question or topic for the Study AI.' });
    }

    const toolMode = ['tutor', 'solve_past_question', 'quiz', 'flashcards', 'summarize', 'study_plan'].includes(String(body.toolMode))
      ? String(body.toolMode)
      : 'tutor';
    const language = ['en', 'fr', 'bilingual'].includes(String(body.language)) ? String(body.language) : 'en';
    const responseLength: AiResponseLength = ['concise', 'standard', 'detailed'].includes(String(body.responseLength))
      ? (String(body.responseLength) as AiResponseLength)
      : 'standard';
    const subjectName = String(body.subjectName || '').trim().slice(0, 120);
    const classLevelName = String(body.classLevelName || '').trim().slice(0, 120);
    const pastQuestionId = String(body.pastQuestionId || '').trim();
    const attachmentIds: string[] = Array.isArray(body.attachmentIds) ? body.attachmentIds : [];
    const inlineAttachments = Array.isArray(body.inlineAttachments) ? body.inlineAttachments : [];

    const schoolRow = await dbQueryOne<{ name: string }>(`SELECT name FROM schools WHERE id = ?`, [schoolId]).catch(() => null);
    const schoolName = schoolRow?.name || 'School';

    const ctxParts: string[] = [];
    if (classLevelName) ctxParts.push(`Student Class: ${classLevelName}`);
    if (subjectName) ctxParts.push(`Subject: ${subjectName}`);

    // Automatically inject the student's actual enrolled class when available (never exposes other students!)
    const stuRow = await dbQueryOne<any>(
      `SELECT cl.name as class_name FROM students s LEFT JOIN class_levels cl ON cl.id = s.current_class_level_id
       WHERE s.school_id = ? AND (s.user_id = ? OR LOWER(s.email) = LOWER(?)) LIMIT 1`,
      [schoolId, req.auth!.user.id, req.auth!.user.email || '']
    ).catch(() => null);
    if (stuRow?.class_name && !classLevelName) {
      ctxParts.push(`Enrolled Class Level: ${stuRow.class_name}`);
    }

    let resolvedPqId = '';
    if (pastQuestionId) {
      const pq = await dbQueryOne<any>(
        `SELECT id, title, subject_name, class_level_name, exam_year, exam_type, term_label, description, file_name
         FROM exam_past_questions WHERE id = ? AND school_id = ? AND is_active = 1`,
        [pastQuestionId, schoolId]
      ).catch(() => null);
      if (pq) {
        resolvedPqId = pq.id;
        ctxParts.push(
          `Referenced Past Question Paper: "${pq.title}" (${pq.exam_type} ${pq.exam_year}${pq.term_label ? `, ${pq.term_label}` : ''}, Subject: ${pq.subject_name || 'General'}, Class: ${pq.class_level_name || 'Exam Class'}, File: ${pq.file_name})${pq.description ? ` — Notes: ${pq.description}` : ''}`
        );
      }
    }

    const { aiAttachments, linkedIds, summaryLabels } = await resolveUserAiAttachments({
      schoolId,
      userId: req.auth!.user.id,
      attachmentIds,
      inlineAttachments,
    });

    // Load or create persistent session owned strictly by this user
    let sessionId = String(body.sessionId || '').trim();
    let historyTurns: AiChatTurn[] = [];
    if (sessionId) {
      const existing = await dbQueryOne<any>(
        `SELECT id FROM ai_chat_sessions WHERE id = ? AND school_id = ? AND user_id = ? AND portal_mode = 'student'`,
        [sessionId, schoolId, req.auth!.user.id]
      ).catch(() => null);
      if (existing) {
        const dbMsgs = await dbQueryAll<any>(
          `SELECT role, content FROM ai_chat_messages WHERE session_id = ? ORDER BY created_at ASC LIMIT 16`,
          [sessionId]
        ).catch(() => []);
        historyTurns = dbMsgs.map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          text: String(m.content || ''),
        }));
      } else {
        sessionId = '';
      }
    }

    const cacheKey =
      historyTurns.length === 0 && aiAttachments.length === 0 && !resolvedPqId
        ? buildSafeAiCacheKey({ p: 'student', schoolId, toolMode, language, responseLength, classLevelName, subjectName, message: message.toLowerCase() })
        : undefined;

    const aiParams = {
      systemInstruction: buildStudentSystemInstruction(toolMode, language, schoolName),
      contextBlock: ctxParts.join('\n'),
      history: historyTurns,
      attachments: aiAttachments,
      responseLength,
      userMessage: message,
      cacheKey,
    };

    const userDisplayMessage =
      summaryLabels.length > 0 ? `${message}\n\n[Attached: ${summaryLabels.join(', ')}]` : message;

    const linkAttachmentsToSession = async (finalSessionId: string, userMsgId: string) => {
      if (linkedIds.length === 0) return;
      for (const attId of linkedIds) {
        await dbExecute(
          `UPDATE ai_chat_attachments SET session_id = ?, message_id = ? WHERE id = ? AND user_id = ?`,
          [finalSessionId, userMsgId, attId, req.auth!.user.id]
        ).catch(() => {});
      }
    };

    if (wantsSseStream(req)) {
      initSseHeaders(res);
      const abortController = new AbortController();
      req.on('close', () => {
        if (!res.writableEnded) abortController.abort();
      });

      try {
        const result = await streamStudyAiReply(
          { ...aiParams, signal: abortController.signal },
          (chunk) => writeSseEvent(res, { type: 'delta', text: chunk })
        );

        const saved = await persistAiExchange({
          schoolId,
          userId: req.auth!.user.id,
          portalMode: 'student',
          toolMode,
          sessionId,
          subjectName,
          classLevelName,
          pastQuestionId: resolvedPqId,
          userMessage: userDisplayMessage,
          reply: result.reply,
          model: result.model,
          latencyMs: result.latencyMs,
        });
        await linkAttachmentsToSession(saved.sessionId, saved.userMessage.id);

        writeSseEvent(res, {
          type: 'done',
          ok: true,
          sessionId: saved.sessionId,
          reply: result.reply,
          model: result.model,
          latencyMs: result.latencyMs,
          cached: Boolean(result.cached),
          historySaved: saved.historySaved,
          userMessage: saved.userMessage,
          assistantMessage: saved.assistantMessage,
        });
      } catch (err: any) {
        if (err?.code !== 'AI_ABORTED') {
          writeSseEvent(res, {
            type: 'error',
            error: err?.message || 'Unable to reach the Student AI service right now.',
            code: err?.code,
          });
        }
      } finally {
        releaseAiSlot(req.auth!.user.id);
        if (!res.writableEnded) res.end();
      }
      return;
    }

    try {
      const result = await generateStudyAiReply(aiParams);
      const saved = await persistAiExchange({
        schoolId,
        userId: req.auth!.user.id,
        portalMode: 'student',
        toolMode,
        sessionId,
        subjectName,
        classLevelName,
        pastQuestionId: resolvedPqId,
        userMessage: userDisplayMessage,
        reply: result.reply,
        model: result.model,
        latencyMs: result.latencyMs,
      });
      await linkAttachmentsToSession(saved.sessionId, saved.userMessage.id);

      res.json({
        ok: true,
        sessionId: saved.sessionId,
        reply: result.reply,
        model: result.model,
        latencyMs: result.latencyMs,
        cached: Boolean(result.cached),
        historySaved: saved.historySaved,
        userMessage: saved.userMessage,
        assistantMessage: saved.assistantMessage,
      });
    } catch (err: any) {
      res.status(err?.status || 502).json({
        error: err?.message || 'Unable to reach the Student AI service right now.',
        code: err?.code,
      });
    } finally {
      releaseAiSlot(req.auth!.user.id);
    }
  });

  router.post('/ai/teacher-prep', async (req: Request, res: Response) => {
    if (!canUseTeacherAi(req)) {
      return res.status(403).json({
        error: 'The AI Lesson Prep Assistant is restricted to teachers and academic leadership.',
      });
    }

    const limit = checkAiRateLimit(req.auth!.user.id);
    if (!limit.allowed) {
      return res.status(429).json({
        error: `Too many AI requests in a short time. Please wait ${limit.retryAfterSec} seconds and try again.`,
      });
    }

    if (!acquireAiSlot(req.auth!.user.id)) {
      return res.status(429).json({
        error: 'You already have 2 active AI requests running. Please wait for one to finish or click Stop.',
      });
    }

    const schoolId = req.auth!.schoolId;
    const body = req.body || {};
    const message = String(body.message || '').trim().slice(0, 4000);
    if (!message) {
      releaseAiSlot(req.auth!.user.id);
      return res.status(400).json({ error: 'Please describe the lesson, exam, or teaching material you want to prepare.' });
    }

    const toolMode = [
      'lesson_plan',
      'scheme_of_work',
      'quiz_exam',
      'marking_scheme',
      'worksheet',
      'explanation_notes',
      'differentiation',
    ].includes(String(body.toolMode))
      ? String(body.toolMode)
      : 'lesson_plan';
    const language = ['en', 'fr', 'bilingual'].includes(String(body.language)) ? String(body.language) : 'en';
    const responseLength: AiResponseLength = ['concise', 'standard', 'detailed'].includes(String(body.responseLength))
      ? (String(body.responseLength) as AiResponseLength)
      : 'standard';
    const subjectName = String(body.subjectName || '').trim().slice(0, 120);
    const classLevelName = String(body.classLevelName || '').trim().slice(0, 120);
    const educationLevel = String(body.educationLevel || '').trim().slice(0, 40);
    const duration = String(body.duration || '').trim().slice(0, 40);
    const attachmentIds: string[] = Array.isArray(body.attachmentIds) ? body.attachmentIds : [];
    const inlineAttachments = Array.isArray(body.inlineAttachments) ? body.inlineAttachments : [];

    const schoolRow = await dbQueryOne<{ name: string }>(`SELECT name FROM schools WHERE id = ?`, [schoolId]).catch(() => null);
    const schoolName = schoolRow?.name || 'School';

    const ctxParts: string[] = [];
    if (educationLevel) ctxParts.push(`Education Level: ${educationLevel}`);
    if (classLevelName) ctxParts.push(`Class / Stream: ${classLevelName}`);
    if (subjectName) ctxParts.push(`Subject: ${subjectName}`);
    if (duration) ctxParts.push(`Duration / Time Allocation: ${duration}`);

    const { aiAttachments, linkedIds, summaryLabels } = await resolveUserAiAttachments({
      schoolId,
      userId: req.auth!.user.id,
      attachmentIds,
      inlineAttachments,
    });

    let sessionId = String(body.sessionId || '').trim();
    let historyTurns: AiChatTurn[] = [];
    if (sessionId) {
      const existing = await dbQueryOne<any>(
        `SELECT id FROM ai_chat_sessions WHERE id = ? AND school_id = ? AND user_id = ? AND portal_mode = 'teacher'`,
        [sessionId, schoolId, req.auth!.user.id]
      ).catch(() => null);
      if (existing) {
        const dbMsgs = await dbQueryAll<any>(
          `SELECT role, content FROM ai_chat_messages WHERE session_id = ? ORDER BY created_at ASC LIMIT 16`,
          [sessionId]
        ).catch(() => []);
        historyTurns = dbMsgs.map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          text: String(m.content || ''),
        }));
      } else {
        sessionId = '';
      }
    }

    const cacheKey =
      historyTurns.length === 0 && aiAttachments.length === 0
        ? buildSafeAiCacheKey({ p: 'teacher', schoolId, toolMode, language, responseLength, educationLevel, classLevelName, subjectName, duration, message: message.toLowerCase() })
        : undefined;

    const aiParams = {
      systemInstruction: buildTeacherSystemInstruction(toolMode, language, schoolName),
      contextBlock: ctxParts.join('\n'),
      history: historyTurns,
      attachments: aiAttachments,
      responseLength,
      userMessage: message,
      cacheKey,
    };

    const userDisplayMessage =
      summaryLabels.length > 0 ? `${message}\n\n[Attached: ${summaryLabels.join(', ')}]` : message;

    const linkAttachmentsToSession = async (finalSessionId: string, userMsgId: string) => {
      if (linkedIds.length === 0) return;
      for (const attId of linkedIds) {
        await dbExecute(
          `UPDATE ai_chat_attachments SET session_id = ?, message_id = ? WHERE id = ? AND user_id = ?`,
          [finalSessionId, userMsgId, attId, req.auth!.user.id]
        ).catch(() => {});
      }
    };

    if (wantsSseStream(req)) {
      initSseHeaders(res);
      const abortController = new AbortController();
      req.on('close', () => {
        if (!res.writableEnded) abortController.abort();
      });

      try {
        const result = await streamStudyAiReply(
          { ...aiParams, signal: abortController.signal },
          (chunk) => writeSseEvent(res, { type: 'delta', text: chunk })
        );

        const saved = await persistAiExchange({
          schoolId,
          userId: req.auth!.user.id,
          portalMode: 'teacher',
          toolMode,
          sessionId,
          subjectName,
          classLevelName,
          userMessage: userDisplayMessage,
          reply: result.reply,
          model: result.model,
          latencyMs: result.latencyMs,
        });
        await linkAttachmentsToSession(saved.sessionId, saved.userMessage.id);

        writeSseEvent(res, {
          type: 'done',
          ok: true,
          sessionId: saved.sessionId,
          reply: result.reply,
          model: result.model,
          latencyMs: result.latencyMs,
          cached: Boolean(result.cached),
          historySaved: saved.historySaved,
          userMessage: saved.userMessage,
          assistantMessage: saved.assistantMessage,
        });
      } catch (err: any) {
        if (err?.code !== 'AI_ABORTED') {
          writeSseEvent(res, {
            type: 'error',
            error: err?.message || 'Unable to reach the Teacher AI service right now.',
            code: err?.code,
          });
        }
      } finally {
        releaseAiSlot(req.auth!.user.id);
        if (!res.writableEnded) res.end();
      }
      return;
    }

    try {
      const result = await generateStudyAiReply(aiParams);
      const saved = await persistAiExchange({
        schoolId,
        userId: req.auth!.user.id,
        portalMode: 'teacher',
        toolMode,
        sessionId,
        subjectName,
        classLevelName,
        userMessage: userDisplayMessage,
        reply: result.reply,
        model: result.model,
        latencyMs: result.latencyMs,
      });
      await linkAttachmentsToSession(saved.sessionId, saved.userMessage.id);

      res.json({
        ok: true,
        sessionId: saved.sessionId,
        reply: result.reply,
        model: result.model,
        latencyMs: result.latencyMs,
        cached: Boolean(result.cached),
        historySaved: saved.historySaved,
        userMessage: saved.userMessage,
        assistantMessage: saved.assistantMessage,
      });
    } catch (err: any) {
      res.status(err?.status || 502).json({
        error: err?.message || 'Unable to reach the Teacher AI service right now.',
        code: err?.code,
      });
    } finally {
      releaseAiSlot(req.auth!.user.id);
    }
  });

  // =========================================================================
  // AI Document Multi-Format Export (PDF, Handout, Landscape, Word, HTML, CSV, MD, TXT)
  // =========================================================================
  const ALLOWED_AI_EXPORT_FORMATS = new Set([
    'pdf',
    'pdf_handout',
    'pdf_landscape',
    'docx',
    'html',
    'csv',
    'md',
    'txt',
  ]);

  router.post('/ai/export', requireAuth, requirePasswordChanged, async (req: Request, res: Response) => {
    try {
      const b = req.body || {};
      const format = String(b.format || 'pdf').toLowerCase();
      if (!ALLOWED_AI_EXPORT_FORMATS.has(format)) {
        return res.status(400).json({ error: `Unsupported export format: ${format}.` });
      }
      const content = String(b.content || '').trim();
      if (!content) {
        return res.status(400).json({ error: 'Cannot export empty AI content.' });
      }
      if (content.length > 250_000) {
        return res.status(413).json({ error: 'Document content is too large to export in one file.' });
      }

      const schoolId = req.auth!.schoolId;
      const school = await dbQueryOne<any>(`SELECT name, motto FROM schools WHERE id = ?`, [schoolId]).catch(() => null);
      const title = String(b.title || (b.mode === 'teacher' ? 'AI Lesson Preparation' : 'AI Study Guide')).slice(0, 180);
      const language = b.language === 'fr' || b.language === 'bilingual' ? b.language : 'en';

      const { exportAiDocument } = await import('./services/documentExportService.ts');
      const result = await exportAiDocument({
        title,
        content,
        format: format as any,
        schoolName: String(school?.name || 'KRR GLOBAL School'),
        schoolMotto: String(school?.motto || ''),
        authorName: req.auth!.user.displayName || req.auth!.user.email,
        portalLabel: b.mode === 'teacher' ? 'AI Lesson Prep Portal' : 'AI Study Tutor Portal',
        subjectName: String(b.subjectName || ''),
        classLevelName: String(b.classLevelName || ''),
        language,
        generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      });

      const safeTitle = title.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'ai-export';
      const suffix = format === 'pdf_handout' ? '-handout' : format === 'pdf_landscape' ? '-landscape' : '';
      res.status(200);
      res.setHeader('Content-Type', result.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}${suffix}.${result.extension}"`);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Length', String(result.buffer.length));
      res.end(result.buffer);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Unable to generate the requested document export.' });
    }
  });

  // =========================================================================
  // Cameroon MINESEC School Calendar & AI Progression Sheets
  // =========================================================================
  const ALLOWED_PROGRESSION_FORMATS = new Set([
    'pdf_landscape',
    'pdf_portrait',
    'pdf_checklist',
    'docx',
    'docx_portrait',
    'csv',
    'html',
  ]);
  const ALLOWED_SUBSYSTEMS = new Set([
    'anglophone_general',
    'francophone_general',
    'anglophone_technical',
    'francophone_technical',
  ]);
  const ALLOWED_TERM_SCOPES = new Set(['full_year', 'term_1', 'term_2', 'term_3']);

  router.get('/ai/minesec-calendar', requireAuth, async (req: Request, res: Response) => {
    try {
      const { MINESEC_SUBSYSTEMS, buildMinesecCalendar } = await import('./services/minesecCalendarService.ts');
      const academicYear = String(req.query.academicYear || '2026/2027').trim();
      const language: 'en' | 'fr' = req.query.language === 'fr' ? 'fr' : 'en';
      const rawScope = String(req.query.termScope || 'full_year');
      const termScope = (ALLOWED_TERM_SCOPES.has(rawScope) ? rawScope : 'full_year') as any;
      const term1StartDate = req.query.term1StartDate ? String(req.query.term1StartDate).trim() : undefined;

      const calendar = buildMinesecCalendar({
        academicYear,
        language,
        termScope,
        term1StartDate,
      });

      res.json({ subsystems: MINESEC_SUBSYSTEMS, calendar });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Unable to build MINESEC calendar.' });
    }
  });

  router.post('/ai/minesec-progression/generate', requireAuth, requirePasswordChanged, async (req: Request, res: Response) => {
    const roleCode = req.auth!.user.dutyPostCode || req.auth!.user.role;
    if (!TEACHER_AI_ROLES.has(roleCode) && !TEACHER_AI_ROLES.has(req.auth!.user.role)) {
      return res.status(403).json({ error: 'MINESEC Progression Sheet generation is available to teaching staff only.' });
    }

    const rate = checkAiRateLimit(req.auth!.user.id);
    if (!rate.allowed) {
      return res.status(429).json({
        error: `Too many AI requests. Please wait ${rate.retryAfterSec}s before trying again.`,
      });
    }
    if (!acquireAiSlot(req.auth!.user.id)) {
      return res.status(429).json({ error: 'Please wait for your current AI request to finish.' });
    }

    try {
      const b = req.body || {};
      const subjectName = String(b.subjectName || '').trim();
      const classLevel = String(b.classLevel || '').trim();
      if (!subjectName || !classLevel) {
        return res.status(400).json({ error: 'Subject name and class level are required.' });
      }
      const subsystem = String(b.subsystem || 'anglophone_general');
      if (!ALLOWED_SUBSYSTEMS.has(subsystem)) {
        return res.status(400).json({ error: 'Invalid MINESEC subsystem.' });
      }
      const rawScope = String(b.termScope || 'full_year');
      const termScope = (ALLOWED_TERM_SCOPES.has(rawScope) ? rawScope : 'full_year') as any;
      const language: 'en' | 'fr' = b.language === 'fr' ? 'fr' : 'en';
      const weeklyPeriods = Math.min(20, Math.max(1, Number(b.weeklyPeriods || 4)));
      const periodMinutes = Math.min(180, Math.max(25, Number(b.periodMinutes || 50)));
      const academicYear = String(b.academicYear || '2026/2027').trim().slice(0, 20);
      const term1StartDate = b.term1StartDate ? String(b.term1StartDate).trim().slice(0, 10) : undefined;

      const schoolId = req.auth!.schoolId;
      const school = await dbQueryOne<any>(`SELECT name, motto FROM schools WHERE id = ?`, [schoolId]).catch(() => null);

      const { generateMinesecProgressionWithAi } = await import('./services/minesecProgressionService.ts');
      const sheet = await generateMinesecProgressionWithAi({
        academicYear,
        subsystem: subsystem as any,
        language,
        termScope,
        term1StartDate,
        classLevel: classLevel.slice(0, 120),
        subjectName: subjectName.slice(0, 140),
        department: String(b.department || '').trim().slice(0, 120),
        teacherName: req.auth!.user.displayName || req.auth!.user.email,
        schoolName: String(school?.name || 'KRR GLOBAL School'),
        schoolMotto: String(school?.motto || ''),
        weeklyPeriods,
        periodMinutes,
        syllabusFocus: String(b.syllabusFocus || '').trim().slice(0, 2000),
        extraNotes: String(b.extraNotes || '').trim().slice(0, 1000),
      });

      res.json({ ok: true, sheet });
    } catch (err: any) {
      res.status(err?.status || 502).json({
        error: err?.message || 'Unable to generate the MINESEC progression sheet right now.',
        code: err?.code,
      });
    } finally {
      releaseAiSlot(req.auth!.user.id);
    }
  });

  router.post('/ai/minesec-progression/export', requireAuth, requirePasswordChanged, async (req: Request, res: Response) => {
    const roleCode = req.auth!.user.dutyPostCode || req.auth!.user.role;
    if (!TEACHER_AI_ROLES.has(roleCode) && !TEACHER_AI_ROLES.has(req.auth!.user.role)) {
      return res.status(403).json({ error: 'Teaching staff authorization required.' });
    }

    try {
      const b = req.body || {};
      const format = String(b.format || 'pdf_landscape').toLowerCase();
      if (!ALLOWED_PROGRESSION_FORMATS.has(format)) {
        return res.status(400).json({ error: `Unsupported progression export format: ${format}.` });
      }
      const sheet = b.sheet;
      if (!sheet || !Array.isArray(sheet.rows) || sheet.rows.length === 0) {
        return res.status(400).json({ error: 'A generated progression sheet with weekly rows is required.' });
      }

      const { exportMinesecProgressionSheet } = await import('./services/minesecProgressionService.ts');
      const result = await exportMinesecProgressionSheet(sheet, format as any);
      const safeName = String(sheet.title || `${sheet.subjectName || 'MINESEC'}-${sheet.classLevel || 'Progression'}`)
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || 'MINESEC-Progression';

      res.status(200);
      res.setHeader('Content-Type', result.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}-${format}.${result.extension}"`);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Length', String(result.buffer.length));
      res.end(result.buffer);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Unable to export MINESEC progression sheet.' });
    }
  });

  router.post('/ai/minesec-progression/save', requireAuth, requirePasswordChanged, async (req: Request, res: Response) => {
    const roleCode = req.auth!.user.dutyPostCode || req.auth!.user.role;
    if (!TEACHER_AI_ROLES.has(roleCode) && !TEACHER_AI_ROLES.has(req.auth!.user.role)) {
      return res.status(403).json({ error: 'Teaching staff authorization required.' });
    }

    try {
      const sheet = req.body?.sheet;
      if (!sheet || !Array.isArray(sheet.rows) || sheet.rows.length === 0) {
        return res.status(400).json({ error: 'Please generate a progression sheet before saving.' });
      }

      const sid = req.auth!.schoolId;
      const u = req.auth!.user;
      const id = `prog_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const now = new Date().toISOString();
      const title = String(sheet.title || `MINESEC Progression — ${sheet.subjectName} (${sheet.classLevel})`).slice(0, 200);
      const description = `${sheet.subsystemLabel || 'MINESEC'} · ${sheet.generalObjective || ''}`.trim().slice(0, 1000);
      const termLabel =
        sheet.termScope === 'term_1'
          ? 'Term 1'
          : sheet.termScope === 'term_2'
            ? 'Term 2'
            : sheet.termScope === 'term_3'
              ? 'Term 3'
              : 'Full Academic Year (Terms 1–3)';

      await dbExecute(
        `INSERT INTO teacher_progression_sheets (
           id, school_id, title, description, academic_year_id, academic_year_label, term_id, term_label,
           department, class_section_id, class_label, subject_id, subject_name, assigned_teacher_ids_json,
           source_mode, template_rows_json, file_id, file_name, mime_type, file_size, due_date, status,
           created_by_user_id, created_by_name, published_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          sid,
          title,
          description,
          '',
          String(sheet.academicYear || ''),
          '',
          termLabel,
          String(sheet.department || ''),
          '',
          String(sheet.classLevel || ''),
          '',
          String(sheet.subjectName || ''),
          JSON.stringify([u.id]),
          'template',
          JSON.stringify(sheet.rows),
          null,
          null,
          null,
          0,
          '',
          'draft',
          u.id,
          u.displayName || u.email,
          null,
          now,
          now,
        ]
      );

      await writeAuditLog({
        schoolId: sid,
        action: 'MINESEC_PROGRESSION_SAVED',
        entityType: 'teacher_progression_sheet',
        entityId: id,
        actorUserId: u.id,
        actorEmail: u.email,
        actorName: u.displayName,
        actorRole: u.role,
        details: `Saved AI-generated MINESEC progression sheet "${title}" (${sheet.rows.length} weeks) as draft.`,
      }).catch(() => {});

      res.status(201).json({ ok: true, id, status: 'draft', title });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Unable to save progression sheet to the school database.' });
    }
  });

  return router;
}
