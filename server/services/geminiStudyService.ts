import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { getRuntimeGeminiApiKey } from './platformConfigService.ts';

export const STUDY_AI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_STUDY_AI_MODEL = 'gemini-helium';

const MINIMAL_THINKING_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);

export type AiResponseLength = 'concise' | 'standard' | 'detailed';

export interface AiChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiMultimodalAttachment {
  fileName: string;
  mimeType: string;
  /** Extracted plain text for Office / TXT / CSV / text PDFs */
  extractedText?: string;
  /** Optional raw base64 payload for images or scanned PDFs sent straight to Gemini */
  base64Data?: string;
  extractionNote?: string;
}

export interface GenerateStudyAiParams {
  systemInstruction: string;
  userMessage: string;
  history?: AiChatTurn[];
  contextBlock?: string;
  attachments?: AiMultimodalAttachment[];
  responseLength?: AiResponseLength;
  maxHistoryTurns?: number;
  maxOutputTimeoutMs?: number;
  signal?: AbortSignal;
  /** Optional key for safe non-personal prompt caching (only used when history & attachments are empty) */
  cacheKey?: string;
}

export interface GenerateStudyAiResult {
  reply: string;
  model: string;
  latencyMs: number;
  cached?: boolean;
}

// Short-TTL in-memory cache strictly for reusable, non-personal prompts (no history, no attachments)
const RESPONSE_CACHE = new Map<string, { reply: string; model: string; expiresAt: number }>();
const CACHE_TTL_MS = 15 * 60_000;
const CACHE_MAX_ENTRIES = 120;

function readCache(key?: string): { reply: string; model: string } | null {
  if (!key) return null;
  const hit = RESPONSE_CACHE.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    RESPONSE_CACHE.delete(key);
    return null;
  }
  return { reply: hit.reply, model: hit.model };
}

function writeCache(key: string | undefined, reply: string, model: string) {
  if (!key || !reply.trim()) return;
  if (RESPONSE_CACHE.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = RESPONSE_CACHE.keys().next().value;
    if (oldestKey) RESPONSE_CACHE.delete(oldestKey);
  }
  RESPONSE_CACHE.set(key, { reply, model, expiresAt: Date.now() + CACHE_TTL_MS });
}

export function buildSafeAiCacheKey(parts: Record<string, unknown>): string {
  return crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

export function isStudyAiConfigured(): boolean {
  return Boolean(getRuntimeGeminiApiKey());
}

let cachedClientKey = '';
let cachedClient: GoogleGenAI | null = null;

function createAiClient(): GoogleGenAI {
  const apiKey = getRuntimeGeminiApiKey();
  if (!apiKey) {
    const err: any = new Error(
      'AI is not configured yet. Please ask your Platform Super Administrator to set GEMINI_API_KEY in the server environment or Super Admin AI settings.'
    );
    err.status = 503;
    err.code = 'GEMINI_API_KEY_REQUIRED';
    throw err;
  }

  // Reuse client instance when key is unchanged to avoid per-request overhead
  if (cachedClient && cachedClientKey === apiKey) {
    return cachedClient;
  }

  cachedClientKey = apiKey;
  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
  return cachedClient;
}

/**
 * Gently normalizes stray broken Markdown tokens (e.g. `****` or jammed hashes)
 * while preserving legitimate headings, tables, bold/italic, math symbols, and code blocks.
 */
export function sanitizeAiFormatting(raw: string): string {
  if (!raw) return '';
  let out = raw.replace(/\r\n/g, '\n');

  // Protect fenced code blocks while normalizing prose
  const codeBlocks: string[] = [];
  out = out.replace(/```[\s\S]*?```/g, (block) => {
    const idx = codeBlocks.length;
    codeBlocks.push(block);
    return `@@KRR_CODE_${idx}@@`;
  });

  // Remove completely empty emphasis tokens like **** or ** **
  out = out.replace(/\*{4,}/g, '');
  out = out.replace(/\*\*\s+\*\*/g, '');
  // Ensure headings like "###Title" get a space after hashes
  out = out.replace(/^(#{1,6})([^\s#])/gm, '$1 $2');
  // Collapse excessive blank lines
  out = out.replace(/\n{4,}/g, '\n\n\n');

  // Restore fenced code blocks intact
  out = out.replace(/@@KRR_CODE_(\d+)@@/g, (_m, i) => codeBlocks[Number(i)] || '');
  return out.trim();
}

function getResponseLengthInstruction(length?: AiResponseLength): string {
  if (length === 'concise') {
    return 'Keep the response crisp, focused, and concise (short bullet points, essential steps only, avoid filler).';
  }
  if (length === 'detailed') {
    return 'Provide a thorough, comprehensive academic explanation with worked examples, clear headings, tables where helpful, and complete practice coverage.';
  }
  return 'Provide a well-balanced, structured response with clear headings, concise paragraphs, and practical examples.';
}

function buildInputPayload(params: GenerateStudyAiParams): string | Array<Record<string, any>> {
  const maxTurns = Math.min(16, Math.max(0, params.maxHistoryTurns ?? 8));
  const cleanedHistory = (params.history || [])
    .filter((t) => (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.text.trim())
    .slice(-maxTurns * 2)
    .map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text.trim().slice(0, 1800)}`);

  const textParts: string[] = [];
  if (params.contextBlock && params.contextBlock.trim()) {
    textParts.push(`Context:\n${params.contextBlock.trim().slice(0, 4000)}`);
  }

  const attachments = params.attachments || [];
  const docTextSnippets: string[] = [];
  const binaryBlocks: Array<Record<string, any>> = [];

  const PDF_MIME_ALIASES = new Set([
    'application/pdf',
    'application/x-pdf',
    'application/acrobat',
    'applications/vnd.pdf',
    'text/pdf',
    'text/x-pdf',
  ]);
  const isStaleErrorNote = (note?: string) =>
    /could not extract text|corrupted|unsupported encoding|extraction error/i.test(String(note || ''));

  for (const att of attachments) {
    const rawMime = String(att.mimeType || '').split(';')[0].trim().toLowerCase();
    const normMime =
      rawMime === 'image/jpg'
        ? 'image/jpeg'
        : PDF_MIME_ALIASES.has(rawMime)
        ? 'application/pdf'
        : rawMime;
    const isImage = normMime.startsWith('image/');
    const isPdf = normMime === 'application/pdf';

    const cleanBase64 = att.base64Data
      ? att.base64Data.includes(',')
        ? att.base64Data.split(',')[1]
        : att.base64Data
      : '';

    if (cleanBase64 && (isImage || isPdf)) {
      binaryBlocks.push({
        type: isImage ? 'image' : 'document',
        mime_type: normMime,
        data: cleanBase64,
      });
      const safeNote = att.extractionNote && !isStaleErrorNote(att.extractionNote) ? att.extractionNote : '';
      docTextSnippets.push(
        `Attached ${isImage ? 'image' : 'PDF document'}: "${att.fileName}"${
          safeNote ? ` (${safeNote})` : ''
        } — read and use the actual attached ${isImage ? 'image' : 'PDF document'} directly.`
      );
    } else if (att.extractedText && att.extractedText.trim()) {
      docTextSnippets.push(
        `Attached document "${att.fileName}" extracted content:\n${att.extractedText.trim().slice(0, 12_000)}`
      );
    } else if (att.extractionNote) {
      docTextSnippets.push(`Attached file "${att.fileName}": ${att.extractionNote}`);
    }
  }

  if (docTextSnippets.length > 0) {
    textParts.push(`Attached educational materials:\n${docTextSnippets.join('\n\n')}`);
  }
  if (cleanedHistory.length > 0) {
    textParts.push(`Recent conversation:\n${cleanedHistory.join('\n\n')}`);
  }
  textParts.push(`Latest request:\n${params.userMessage.trim().slice(0, 4000)}`);

  const combinedText = textParts.join('\n\n---\n\n');
  if (binaryBlocks.length === 0) {
    return combinedText;
  }

  return [
    ...binaryBlocks,
    {
      type: 'text',
      text: combinedText,
    },
  ];
}

function buildEffectiveSystemInstruction(params: GenerateStudyAiParams): string {
  const formattingRules = [
    getResponseLengthInstruction(params.responseLength),
    'Formatting rules: use clean, valid Markdown only (clear ## headings, bulleted/numbered lists, Markdown tables when comparing items, fenced code blocks with language tags for programming). Never emit raw HTML, broken **** tokens, jammed #### headers, or raw JSON in normal answers. Use clean Unicode mathematical symbols (x², ×, ÷, √, →, ≠, ≤, ≥, π) and clearly spaced formulas.',
    'When attached PDF documents, images, or extracted document texts are provided in this request, inspect and base your answer strictly on their actual content. Do not claim an attached file could not be read when it has been supplied.',
  ];
  return `${params.systemInstruction}\n\n${formattingRules.join(' ')}`;
}

function buildGenerationConfig(model: string, length?: AiResponseLength): { thinking_level: 'minimal' | 'low' } | undefined {
  if (MINIMAL_THINKING_MODELS.has(model)) {
    return { thinking_level: length === 'detailed' ? 'low' : 'minimal' };
  }
  return undefined;
}

function extractTextFromInteraction(interaction: any): string {
  const direct = String(interaction?.output_text || '').trim();
  if (direct) return direct;

  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  const collected: string[] = [];
  for (const step of steps) {
    if (step?.type === 'model_output' || step?.role === 'model' || step?.role === 'assistant') {
      if (typeof step?.text === 'string' && step.text.trim()) {
        collected.push(step.text);
      } else if (Array.isArray(step?.content)) {
        for (const item of step.content) {
          if (typeof item?.text === 'string' && item.text.trim()) {
            collected.push(item.text);
          }
        }
      }
    }
  }
  return collected.join('\n').trim();
}

function isTransientStatus(status: number): boolean {
  return status === 500 || status === 502 || status === 503 || status === 504;
}

function isAbortError(err: any): boolean {
  const name = String(err?.name || '');
  const msg = String(err?.message || '').toLowerCase();
  return name === 'AbortError' || msg.includes('aborted');
}

function normalizeAiError(rawErr: any): any {
  if (rawErr?.code === 'GEMINI_API_KEY_REQUIRED') return rawErr;
  if (isAbortError(rawErr)) {
    const err: any = new Error('Generation stopped.');
    err.status = 499;
    err.code = 'AI_ABORTED';
    return err;
  }

  const status = Number(rawErr?.status || rawErr?.response?.status || rawErr?.statusCode || 0);
  const rawMsg = String(rawErr?.message || 'AI request failed.');
  if (status === 401 || status === 403) {
    const err: any = new Error(
      'The configured GEMINI_API_KEY was rejected by the AI provider. Please verify the key in server settings.'
    );
    err.status = 502;
    err.code = 'AI_AUTH_ERROR';
    return err;
  }
  if (status === 404) {
    const err: any = new Error('The configured AI model is temporarily unavailable. Please try again later.');
    err.status = 502;
    err.code = 'AI_MODEL_UNAVAILABLE';
    return err;
  }
  if (status === 429) {
    const err: any = new Error('AI rate limit reached. Please wait a moment and try again.');
    err.status = 429;
    err.code = 'AI_RATE_LIMIT';
    return err;
  }
  if (rawMsg.toLowerCase().includes('took too long') || rawMsg.toLowerCase().includes('timeout')) {
    const err: any = new Error('The AI service took too long to respond. Please try again.');
    err.status = 504;
    err.code = 'AI_TIMEOUT';
    return err;
  }
  const err: any = new Error(rawMsg);
  err.status = status >= 400 && status < 600 ? status : 502;
  return err;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr: any = new Error('aborted');
      abortErr.name = 'AbortError';
      return reject(abortErr);
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        const abortErr: any = new Error('aborted');
        abortErr.name = 'AbortError';
        reject(abortErr);
      },
      { once: true }
    );
  });
}

export async function generateStudyAiReply(
  params: GenerateStudyAiParams
): Promise<GenerateStudyAiResult> {
  const start = Date.now();
  const canUseCache = Boolean(params.cacheKey) && (!params.history || params.history.length === 0) && (!params.attachments || params.attachments.length === 0);
  if (canUseCache) {
    const hit = readCache(params.cacheKey);
    if (hit) {
      return { reply: hit.reply, model: hit.model, latencyMs: Date.now() - start, cached: true };
    }
  }

  const ai = createAiClient();
  const input = buildInputPayload(params);
  const systemInstruction = buildEffectiveSystemInstruction(params);
  const timeoutMs = params.maxOutputTimeoutMs ?? 35_000;
  const models = [STUDY_AI_MODEL, FALLBACK_STUDY_AI_MODEL];

  let lastError: any;
  for (let attempt = 0; attempt < models.length; attempt++) {
    const model = models[attempt];
    const generationConfig = buildGenerationConfig(model, params.responseLength);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const requestPayload: any = {
        model,
        input,
        system_instruction: systemInstruction,
        store: false,
      };
      if (generationConfig) {
        requestPayload.generation_config = generationConfig;
      }

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('The AI service took too long to respond. Please try again.')),
          timeoutMs
        );
      });

      const interaction: any = await Promise.race([
        ai.interactions.create(requestPayload, params.signal ? { signal: params.signal } : undefined),
        timeoutPromise,
      ]);

      const reply = sanitizeAiFormatting(extractTextFromInteraction(interaction));
      if (!reply) {
        const err: any = new Error('The AI service returned an empty response. Please rephrase your prompt and try again.');
        err.status = 502;
        throw err;
      }

      if (canUseCache) writeCache(params.cacheKey, reply, model);
      return {
        reply,
        model,
        latencyMs: Date.now() - start,
      };
    } catch (rawErr: any) {
      lastError = rawErr;
      const status = Number(rawErr?.status || rawErr?.response?.status || rawErr?.statusCode || 0);
      if (
        attempt < models.length - 1 &&
        !params.signal?.aborted &&
        !isAbortError(rawErr) &&
        (isTransientStatus(status) || status === 404)
      ) {
        await sleep(300, params.signal).catch(() => {});
        continue;
      }
      throw normalizeAiError(rawErr);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  throw normalizeAiError(lastError);
}

export async function streamStudyAiReply(
  params: GenerateStudyAiParams,
  onDelta: (textChunk: string) => void
): Promise<GenerateStudyAiResult> {
  const start = Date.now();
  const canUseCache = Boolean(params.cacheKey) && (!params.history || params.history.length === 0) && (!params.attachments || params.attachments.length === 0);
  if (canUseCache) {
    const hit = readCache(params.cacheKey);
    if (hit) {
      onDelta(hit.reply);
      return { reply: hit.reply, model: hit.model, latencyMs: Date.now() - start, cached: true };
    }
  }

  const ai = createAiClient();
  const input = buildInputPayload(params);
  const systemInstruction = buildEffectiveSystemInstruction(params);
  const timeoutMs = params.maxOutputTimeoutMs ?? 40_000;
  const models = [STUDY_AI_MODEL, FALLBACK_STUDY_AI_MODEL];

  let lastError: any;
  for (let attempt = 0; attempt < models.length; attempt++) {
    const model = models[attempt];
    const generationConfig = buildGenerationConfig(model, params.responseLength);
    let emittedAny = false;
    let accumulated = '';
    const abortController = new AbortController();
    const onExternalAbort = () => abortController.abort();
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });

    let timedOut = false;
    let timeoutTimer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutTimer = setTimeout(() => {
        timedOut = true;
        abortController.abort();
        reject(new Error('The AI service took too long to respond. Please try again.'));
      }, timeoutMs);
    });

    try {
      const requestPayload: any = {
        model,
        input,
        system_instruction: systemInstruction,
        store: false,
        stream: true,
      };
      if (generationConfig) {
        requestPayload.generation_config = generationConfig;
      }

      const stream: any = await Promise.race([
        ai.interactions.create(requestPayload, { signal: abortController.signal }),
        timeoutPromise,
      ]);

      for await (const event of stream) {
        if (timedOut || params.signal?.aborted) break;
        if (
          event?.event_type === 'step.delta' &&
          event?.delta?.type === 'text' &&
          typeof event.delta.text === 'string' &&
          event.delta.text.length > 0
        ) {
          emittedAny = true;
          accumulated += event.delta.text;
          onDelta(event.delta.text);
        } else if (event?.event_type === 'error' || event?.type === 'error') {
          const msg = event?.error?.message || event?.message || 'AI streaming interrupted.';
          throw new Error(msg);
        } else if (!emittedAny && event?.event_type === 'interaction.complete' && event?.interaction) {
          const fallbackText = extractTextFromInteraction(event.interaction);
          if (fallbackText) {
            emittedAny = true;
            accumulated = fallbackText;
            onDelta(fallbackText);
          }
        }
      }

      if (timedOut) {
        throw new Error('The AI service took too long to respond. Please try again.');
      }

      const reply = sanitizeAiFormatting(accumulated);
      if (!reply) {
        const err: any = new Error('The AI service returned an empty response. Please rephrase your prompt and try again.');
        err.status = 502;
        throw err;
      }

      if (canUseCache) writeCache(params.cacheKey, reply, model);
      return {
        reply,
        model,
        latencyMs: Date.now() - start,
      };
    } catch (rawErr: any) {
      lastError = rawErr;
      if (timedOut) {
        throw normalizeAiError(new Error('The AI service took too long to respond. Please try again.'));
      }
      const status = Number(rawErr?.status || rawErr?.response?.status || rawErr?.statusCode || 0);
      if (
        attempt < models.length - 1 &&
        !emittedAny &&
        !params.signal?.aborted &&
        !isAbortError(rawErr) &&
        (isTransientStatus(status) || status === 404)
      ) {
        await sleep(300, params.signal).catch(() => {});
        continue;
      }
      throw normalizeAiError(rawErr);
    } finally {
      if (timeoutTimer) clearTimeout(timeoutTimer);
      params.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw normalizeAiError(lastError);
}
