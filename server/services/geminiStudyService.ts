import { GoogleGenAI } from '@google/genai';
import { getRuntimeGeminiApiKey } from './platformConfigService.ts';

export const STUDY_AI_MODEL = 'gemini-helium';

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
}

export interface GenerateStudyAiResult {
  reply: string;
  model: string;
  latencyMs: number;
}

export function isStudyAiConfigured(): boolean {
  return Boolean(getRuntimeGeminiApiKey());
}

export async function generateStudyAiReply(
  params: GenerateStudyAiParams
): Promise<GenerateStudyAiResult> {
  const apiKey = getRuntimeGeminiApiKey();
  if (!apiKey) {
    const err: any = new Error(
      'AI is not configured yet. Please ask your Platform Super Administrator to set GEMINI_API_KEY in the server environment or Super Admin AI settings.'
    );
    err.status = 503;
    err.code = 'GEMINI_API_KEY_REQUIRED';
    throw err;
  }

  const start = Date.now();
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });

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

  const input = parts.join('\n\n---\n\n');
  const timeoutMs = params.maxOutputTimeoutMs ?? 45_000;

  try {
    const interaction: any = await Promise.race([
      ai.interactions.create({
        model: STUDY_AI_MODEL,
        input,
        system_instruction: params.systemInstruction,
        store: false,
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('The AI service took too long to respond. Please try again.')), timeoutMs)
      ),
    ]);

    const reply = String(interaction?.output_text || '').trim();
    if (!reply) {
      const err: any = new Error('The AI service returned an empty response. Please rephrase your prompt and try again.');
      err.status = 502;
      throw err;
    }

    return {
      reply,
      model: STUDY_AI_MODEL,
      latencyMs: Date.now() - start,
    };
  } catch (rawErr: any) {
    const status = Number(rawErr?.status || rawErr?.response?.status || 0);
    const rawMsg = String(rawErr?.message || 'AI request failed.');
    if (status === 401 || status === 403) {
      const err: any = new Error('The configured GEMINI_API_KEY was rejected by the AI provider. Please verify the key in server settings.');
      err.status = 502;
      err.code = 'AI_AUTH_ERROR';
      throw err;
    }
    if (status === 429) {
      const err: any = new Error('AI rate limit reached. Please wait a moment and try again.');
      err.status = 429;
      err.code = 'AI_RATE_LIMIT';
      throw err;
    }
    const err: any = new Error(rawMsg);
    err.status = rawErr?.status || 502;
    throw err;
  }
}
