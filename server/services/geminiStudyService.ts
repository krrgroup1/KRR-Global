import { GoogleGenAI } from '@google/genai';
import { getRuntimeGeminiApiKey } from './platformConfigService.ts';

export const STUDY_AI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_STUDY_AI_MODEL = 'gemini-helium';

const MINIMAL_THINKING_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);

export interface AiChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface GenerateStudyAiParams {
  systemInstruction: string;
  userMessage: string;
  history?: AiChatTurn[];
  contextBlock?: string;
  maxHistoryTurns?: number;
  maxOutputTimeoutMs?: number;
  signal?: AbortSignal;
}

export interface GenerateStudyAiResult {
  reply: string;
  model: string;
  latencyMs: number;
}

export function isStudyAiConfigured(): boolean {
  return Boolean(getRuntimeGeminiApiKey());
}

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

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function buildInputPrompt(params: GenerateStudyAiParams): string {
  const maxTurns = Math.min(20, Math.max(0, params.maxHistoryTurns ?? 10));
  const cleanedHistory = (params.history || [])
    .filter((t) => (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.text.trim())
    .slice(-maxTurns * 2)
    .map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text.trim().slice(0, 2500)}`);

  const parts: string[] = [];
  if (params.contextBlock && params.contextBlock.trim()) {
    parts.push(`Context:\n${params.contextBlock.trim().slice(0, 4000)}`);
  }
  if (cleanedHistory.length > 0) {
    parts.push(`Recent conversation:\n${cleanedHistory.join('\n\n')}`);
  }
  parts.push(`Latest request:\n${params.userMessage.trim().slice(0, 4000)}`);
  return parts.join('\n\n---\n\n');
}

function buildGenerationConfig(model: string): { thinking_level: 'minimal' } | undefined {
  if (MINIMAL_THINKING_MODELS.has(model)) {
    return { thinking_level: 'minimal' };
  }
  return undefined;
}

function extractTextFromInteraction(interaction: any): string {
  const direct = String(interaction?.output_text || '').trim();
  if (direct) return direct;

  // Fallback: inspect structured model_output steps if output_text was not populated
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
  const ai = createAiClient();
  const input = buildInputPrompt(params);
  const timeoutMs = params.maxOutputTimeoutMs ?? 30_000;
  const models = [STUDY_AI_MODEL, FALLBACK_STUDY_AI_MODEL];
  const start = Date.now();

  let lastError: any;
  for (let attempt = 0; attempt < models.length; attempt++) {
    const model = models[attempt];
    const generationConfig = buildGenerationConfig(model);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const requestPayload: any = {
        model,
        input,
        system_instruction: params.systemInstruction,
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

      const reply = extractTextFromInteraction(interaction);
      if (!reply) {
        const err: any = new Error('The AI service returned an empty response. Please rephrase your prompt and try again.');
        err.status = 502;
        throw err;
      }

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
  const ai = createAiClient();
  const input = buildInputPrompt(params);
  const timeoutMs = params.maxOutputTimeoutMs ?? 35_000;
  const models = [STUDY_AI_MODEL, FALLBACK_STUDY_AI_MODEL];
  const start = Date.now();

  let lastError: any;
  for (let attempt = 0; attempt < models.length; attempt++) {
    const model = models[attempt];
    const generationConfig = buildGenerationConfig(model);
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
        system_instruction: params.systemInstruction,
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

      const reply = accumulated.trim();
      if (!reply) {
        const err: any = new Error('The AI service returned an empty response. Please rephrase your prompt and try again.');
        err.status = 502;
        throw err;
      }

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
