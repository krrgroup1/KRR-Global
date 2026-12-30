import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { dbExecute, dbQueryAll, dbQueryOne } from '../db.ts';
import { getRuntimeGeminiApiKey, isRuntimeAiFeatureEnabled } from './platformConfigService.ts';
import { sendMetaCloudMessage, type EffectiveWhatsappConfig } from './whatsappService.ts';

export const ALLOWED_GEMINI_MODELS = [
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
] as const;

export type AllowedGeminiModel = (typeof ALLOWED_GEMINI_MODELS)[number];

export const ALLOWED_THINKING_LEVELS = ['minimal', 'low', 'medium', 'high'] as const;
export type AllowedThinkingLevel = (typeof ALLOWED_THINKING_LEVELS)[number];

export const DEFAULT_AI_INSTRUCTIONS = [
  'You are the official KRR GLOBAL WhatsApp AI Assistant.',
  'Respond professionally, warmly, and concisely in the user’s language (English or French).',
  'Assist schools, principals, teachers, parents, students, and prospective subscribers with:',
  '- Explaining KRR GLOBAL platform capabilities, bilingual school management, and portals.',
  '- Guiding schools through onboarding, subscription plans, and manual payment activation via enabled MTN Mobile Money or Orange Money channels.',
  '- Explaining QR report card and receipt verification (/verify), dashboard access, password recovery, and PWA installation.',
  '- Answering frequently asked questions strictly using the supplied official knowledge base and live platform facts.',
  'STRICT SAFETY & ACCURACY RULES:',
  '- Never invent or confirm payments, subscription activations, account credentials, grades, attendance, or academic results.',
  '- Never reveal private student data, passwords, API keys, tokens, or internal database details.',
  '- If a request involves payment disputes, refunds, account verification, private student records, or anything outside your verified knowledge, politely escalate to KRR Global human support.',
  '- Keep responses structured and easy to read on WhatsApp (short paragraphs or brief bullets).',
].join('\n');

export interface WhatsappAiConfig {
  id: string;
  isEnabled: boolean;
  model: AllowedGeminiModel;
  thinkingLevel: AllowedThinkingLevel;
  assistantName: string;
  assistantDescription: string;
  systemInstructions: string;
  responseLanguage: 'auto' | 'en' | 'fr';
  responseStyle: 'professional' | 'friendly' | 'formal';
  responseLength: 'concise' | 'balanced' | 'detailed';
  operatingHoursEnabled: boolean;
  operatingDays: number[];
  operatingStartHour: number;
  operatingEndHour: number;
  timezone: string;
  welcomeMessageEn: string;
  welcomeMessageFr: string;
  fallbackMessageEn: string;
  fallbackMessageFr: string;
  offHoursMessageEn: string;
  offHoursMessageFr: string;
  escalationKeywords: string[];
  escalationContactName: string;
  escalationContactPhone: string;
  escalationContactEmail: string;
  maxHistoryTurns: number;
  lastTestedAt: string | null;
  lastTestStatus: string;
  lastTestError: string;
  updatedBy: string;
  updatedAt: string;
  geminiEnvConfigured: boolean;
}

function safeJsonArr<T = string>(raw: unknown, fallback: T[] = []): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function sanitizeModel(raw?: string): AllowedGeminiModel {
  const clean = String(raw || '').trim();
  if ((ALLOWED_GEMINI_MODELS as readonly string[]).includes(clean)) {
    return clean as AllowedGeminiModel;
  }
  return 'gemini-helium';
}

function sanitizeThinkingLevel(raw?: string): AllowedThinkingLevel {
  const clean = String(raw || '').trim().toLowerCase();
  if ((ALLOWED_THINKING_LEVELS as readonly string[]).includes(clean)) {
    return clean as AllowedThinkingLevel;
  }
  return 'low';
}

export function isGeminiConfigured(): boolean {
  if (!isRuntimeAiFeatureEnabled('whatsapp')) return false;
  const key = getRuntimeGeminiApiKey();
  return Boolean(key && key.length > 10);
}

function getGeminiClient(): GoogleGenAI | null {
  if (!isRuntimeAiFeatureEnabled('whatsapp')) return null;
  const apiKey = getRuntimeGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 15_000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

export async function getWhatsappAiConfig(): Promise<WhatsappAiConfig> {
  const row = await dbQueryOne<any>(`SELECT * FROM whatsapp_ai_config WHERE id = 'default'`).catch(() => null);
  return {
    id: 'default',
    isEnabled: Number(row?.is_enabled || 0) === 1,
    model: sanitizeModel(row?.model),
    thinkingLevel: sanitizeThinkingLevel(row?.thinking_level),
    assistantName: String(row?.assistant_name || 'KRR Global Assistant'),
    assistantDescription: String(row?.assistant_description || 'Official bilingual WhatsApp support assistant for KRR Global.'),
    systemInstructions: String(row?.system_instructions || DEFAULT_AI_INSTRUCTIONS),
    responseLanguage: ['auto', 'en', 'fr'].includes(row?.response_language) ? row.response_language : 'auto',
    responseStyle: ['professional', 'friendly', 'formal'].includes(row?.response_style) ? row.response_style : 'professional',
    responseLength: ['concise', 'balanced', 'detailed'].includes(row?.response_length) ? row.response_length : 'concise',
    operatingHoursEnabled: Number(row?.operating_hours_enabled || 0) === 1,
    operatingDays: safeJsonArr<number>(row?.operating_days_json, [1, 2, 3, 4, 5, 6]),
    operatingStartHour: Math.max(0, Math.min(23, Number(row?.operating_start_hour ?? 7))),
    operatingEndHour: Math.max(1, Math.min(24, Number(row?.operating_end_hour ?? 20))),
    timezone: String(row?.timezone || 'Africa/Douala'),
    welcomeMessageEn: String(row?.welcome_message_en || ''),
    welcomeMessageFr: String(row?.welcome_message_fr || ''),
    fallbackMessageEn: String(row?.fallback_message_en || ''),
    fallbackMessageFr: String(row?.fallback_message_fr || ''),
    offHoursMessageEn: String(row?.off_hours_message_en || ''),
    offHoursMessageFr: String(row?.off_hours_message_fr || ''),
    escalationKeywords: safeJsonArr<string>(row?.escalation_keywords_json, ['human', 'agent', 'support', 'humain', 'aide']),
    escalationContactName: String(row?.escalation_contact_name || 'KRR Global Support Desk'),
    escalationContactPhone: String(row?.escalation_contact_phone || ''),
    escalationContactEmail: String(row?.escalation_contact_email || 'kreboya603@gmail.com'),
    maxHistoryTurns: Math.max(1, Math.min(16, Number(row?.max_history_turns ?? 6))),
    lastTestedAt: row?.last_tested_at || null,
    lastTestStatus: String(row?.last_test_status || 'untested'),
    lastTestError: String(row?.last_test_error || ''),
    updatedBy: String(row?.updated_by || 'system'),
    updatedAt: String(row?.updated_at || ''),
    geminiEnvConfigured: isGeminiConfigured(),
  };
}

export async function saveWhatsappAiConfig(
  input: Record<string, any>,
  actorEmail: string
): Promise<WhatsappAiConfig> {
  const existing = await getWhatsappAiConfig();
  const now = new Date().toISOString();

  const next = {
    isEnabled: input.isEnabled !== undefined ? (input.isEnabled ? 1 : 0) : existing.isEnabled ? 1 : 0,
    model: sanitizeModel(input.model ?? existing.model),
    thinkingLevel: sanitizeThinkingLevel(input.thinkingLevel ?? existing.thinkingLevel),
    assistantName: String(input.assistantName ?? existing.assistantName).trim().slice(0, 80) || 'KRR Global Assistant',
    assistantDescription: String(input.assistantDescription ?? existing.assistantDescription).trim().slice(0, 300),
    systemInstructions: String(input.systemInstructions ?? existing.systemInstructions).trim() || DEFAULT_AI_INSTRUCTIONS,
    responseLanguage: ['auto', 'en', 'fr'].includes(input.responseLanguage) ? input.responseLanguage : existing.responseLanguage,
    responseStyle: ['professional', 'friendly', 'formal'].includes(input.responseStyle) ? input.responseStyle : existing.responseStyle,
    responseLength: ['concise', 'balanced', 'detailed'].includes(input.responseLength) ? input.responseLength : existing.responseLength,
    operatingHoursEnabled:
      input.operatingHoursEnabled !== undefined
        ? input.operatingHoursEnabled
          ? 1
          : 0
        : existing.operatingHoursEnabled
          ? 1
          : 0,
    operatingDays: Array.isArray(input.operatingDays)
      ? input.operatingDays.map((d: any) => Number(d)).filter((d: number) => d >= 0 && d <= 6)
      : existing.operatingDays,
    operatingStartHour: Math.max(0, Math.min(23, Number(input.operatingStartHour ?? existing.operatingStartHour))),
    operatingEndHour: Math.max(1, Math.min(24, Number(input.operatingEndHour ?? existing.operatingEndHour))),
    timezone: String(input.timezone ?? existing.timezone).trim().slice(0, 60) || 'Africa/Douala',
    welcomeMessageEn: String(input.welcomeMessageEn ?? existing.welcomeMessageEn).trim(),
    welcomeMessageFr: String(input.welcomeMessageFr ?? existing.welcomeMessageFr).trim(),
    fallbackMessageEn: String(input.fallbackMessageEn ?? existing.fallbackMessageEn).trim(),
    fallbackMessageFr: String(input.fallbackMessageFr ?? existing.fallbackMessageFr).trim(),
    offHoursMessageEn: String(input.offHoursMessageEn ?? existing.offHoursMessageEn).trim(),
    offHoursMessageFr: String(input.offHoursMessageFr ?? existing.offHoursMessageFr).trim(),
    escalationKeywords: Array.isArray(input.escalationKeywords)
      ? input.escalationKeywords.map((k: any) => String(k).trim().toLowerCase()).filter(Boolean)
      : existing.escalationKeywords,
    escalationContactName: String(input.escalationContactName ?? existing.escalationContactName).trim().slice(0, 100),
    escalationContactPhone: String(input.escalationContactPhone ?? existing.escalationContactPhone).trim().slice(0, 32),
    escalationContactEmail: String(input.escalationContactEmail ?? existing.escalationContactEmail).trim().slice(0, 120),
    maxHistoryTurns: Math.max(1, Math.min(16, Number(input.maxHistoryTurns ?? existing.maxHistoryTurns))),
  };

  const existsRow = await dbQueryOne<{ id: string }>(`SELECT id FROM whatsapp_ai_config WHERE id = 'default'`);
  if (existsRow) {
    await dbExecute(
      `UPDATE whatsapp_ai_config SET
        is_enabled = ?, model = ?, thinking_level = ?, assistant_name = ?, assistant_description = ?,
        system_instructions = ?, response_language = ?, response_style = ?, response_length = ?,
        operating_hours_enabled = ?, operating_days_json = ?, operating_start_hour = ?, operating_end_hour = ?, timezone = ?,
        welcome_message_en = ?, welcome_message_fr = ?, fallback_message_en = ?, fallback_message_fr = ?,
        off_hours_message_en = ?, off_hours_message_fr = ?, escalation_keywords_json = ?,
        escalation_contact_name = ?, escalation_contact_phone = ?, escalation_contact_email = ?,
        max_history_turns = ?, updated_by = ?, updated_at = ?
       WHERE id = 'default'`,
      [
        next.isEnabled,
        next.model,
        next.thinkingLevel,
        next.assistantName,
        next.assistantDescription,
        next.systemInstructions,
        next.responseLanguage,
        next.responseStyle,
        next.responseLength,
        next.operatingHoursEnabled,
        JSON.stringify(next.operatingDays),
        next.operatingStartHour,
        next.operatingEndHour,
        next.timezone,
        next.welcomeMessageEn,
        next.welcomeMessageFr,
        next.fallbackMessageEn,
        next.fallbackMessageFr,
        next.offHoursMessageEn,
        next.offHoursMessageFr,
        JSON.stringify(next.escalationKeywords),
        next.escalationContactName,
        next.escalationContactPhone,
        next.escalationContactEmail,
        next.maxHistoryTurns,
        actorEmail,
        now,
      ]
    );
  } else {
    await dbExecute(
      `INSERT INTO whatsapp_ai_config (
        id, is_enabled, model, thinking_level, assistant_name, assistant_description,
        system_instructions, response_language, response_style, response_length,
        operating_hours_enabled, operating_days_json, operating_start_hour, operating_end_hour, timezone,
        welcome_message_en, welcome_message_fr, fallback_message_en, fallback_message_fr,
        off_hours_message_en, off_hours_message_fr, escalation_keywords_json,
        escalation_contact_name, escalation_contact_phone, escalation_contact_email,
        max_history_turns, last_test_status, updated_by, updated_at
      ) VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'untested', ?, ?)`,
      [
        next.isEnabled,
        next.model,
        next.thinkingLevel,
        next.assistantName,
        next.assistantDescription,
        next.systemInstructions,
        next.responseLanguage,
        next.responseStyle,
        next.responseLength,
        next.operatingHoursEnabled,
        JSON.stringify(next.operatingDays),
        next.operatingStartHour,
        next.operatingEndHour,
        next.timezone,
        next.welcomeMessageEn,
        next.welcomeMessageFr,
        next.fallbackMessageEn,
        next.fallbackMessageFr,
        next.offHoursMessageEn,
        next.offHoursMessageFr,
        JSON.stringify(next.escalationKeywords),
        next.escalationContactName,
        next.escalationContactPhone,
        next.escalationContactEmail,
        next.maxHistoryTurns,
        actorEmail,
        now,
      ]
    );
  }

  return getWhatsappAiConfig();
}

export function isWithinOperatingHours(cfg: WhatsappAiConfig, date = new Date()): boolean {
  if (!cfg.operatingHoursEnabled) return true;
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: cfg.timezone || 'Africa/Douala',
      weekday: 'short',
      hour: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const weekdayStr = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
    const hourStr = parts.find((p) => p.type === 'hour')?.value || '12';
    const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dayNum = dayMap[weekdayStr] ?? 1;
    const hour = Number(hourStr) % 24;
    if (!cfg.operatingDays.includes(dayNum)) return false;
    return hour >= cfg.operatingStartHour && hour < cfg.operatingEndHour;
  } catch {
    return true;
  }
}

export function detectLanguageHint(text: string, preference: 'auto' | 'en' | 'fr'): 'en' | 'fr' {
  if (preference === 'en' || preference === 'fr') return preference;
  const lower = String(text || '').toLowerCase();
  const frMarkers = [
    'bonjour', 'bonsoir', 'salut', 'merci', 'comment', 'combien', 'prix', 'tarif',
    'abonnement', 'ecole', 'école', 'paiement', 'inscription', 'bulletin', 'mot de passe',
    'reçu', 'aide', 'humain', 'pourquoi', 'pouvez', 'je veux', 's\'il', 'vérifier',
  ];
  let score = 0;
  for (const m of frMarkers) {
    if (lower.includes(m)) score++;
  }
  return score >= 1 ? 'fr' : 'en';
}

export async function selectRelevantKnowledgeBase(query: string, language: 'en' | 'fr') {
  const rows = await dbQueryAll<any>(
    `SELECT id, category, title, content, keywords_json, language, priority
     FROM whatsapp_knowledge_base
     WHERE is_published = 1
     ORDER BY priority DESC, updated_at DESC`
  ).catch(() => []);

  const tokens = String(query || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const scored = rows
    .filter((r) => r.language === 'both' || r.language === language)
    .map((r) => {
      const keywords = safeJsonArr<string>(r.keywords_json).map((k) => k.toLowerCase());
      const haystack = `${r.category} ${r.title} ${r.content}`.toLowerCase();
      let score = Number(r.priority || 10) / 100;
      for (const kw of keywords) {
        if (tokens.some((t) => kw.includes(t) || t.includes(kw)) || String(query || '').toLowerCase().includes(kw)) {
          score += 5;
        }
      }
      for (const t of tokens) {
        if (haystack.includes(t)) score += 1.2;
      }
      return { ...r, score };
    })
    .sort((a, b) => b.score - a.score);

  const top = scored.filter((x) => x.score >= 2).slice(0, 6);
  return top.length > 0 ? top : scored.slice(0, 4);
}

async function loadLivePlatformContext() {
  const [plans, paymentMethods, siteCfg] = await Promise.all([
    dbQueryAll<any>(
      `SELECT name, annual_price, monthly_price, currency, max_students, max_staff, annual_duration_days
       FROM saas_plans WHERE is_active = 1 ORDER BY sort_order ASC`
    ).catch(() => []),
    dbQueryAll<any>(
      `SELECT name, code, account_name, account_number, ussd_code
       FROM payment_methods WHERE school_id = 'global' AND is_enabled = 1 ORDER BY display_order ASC`
    ).catch(() => []),
    dbQueryOne<any>(
      `SELECT brand_name, domain, support_email, support_phone, headquarters_address
       FROM public_site_config WHERE id = 'default'`
    ).catch(() => null),
  ]);

  return { plans, paymentMethods, siteCfg };
}

function buildSystemInstruction(
  cfg: WhatsappAiConfig,
  kbEntries: any[],
  liveCtx: { plans: any[]; paymentMethods: any[]; siteCfg: any },
  lang: 'en' | 'fr'
): string {
  const lengthGuide =
    cfg.responseLength === 'concise'
      ? 'Keep responses concise (under 140 words unless step-by-step instructions are requested).'
      : cfg.responseLength === 'detailed'
        ? 'Provide thorough, well-structured answers with clear numbered steps where helpful.'
        : 'Keep responses balanced and clear (roughly 80–220 words).';

  const planLines = liveCtx.plans.length
    ? liveCtx.plans
        .map(
          (p) =>
            `- ${p.name}: ${Number(p.annual_price || 0).toLocaleString('en-US')} ${p.currency} / ${p.annual_duration_days || 365} days (up to ${p.max_students} students, ${p.max_staff} staff)`
        )
        .join('\n')
    : '(No active plans currently returned from database.)';

  const pmLines = liveCtx.paymentMethods.length
    ? liveCtx.paymentMethods
        .map((pm) => `- ${pm.name}: ${pm.account_name} | ${pm.account_number}${pm.ussd_code ? ` (${pm.ussd_code})` : ''}`)
        .join('\n')
    : '(No enabled payment channels currently configured.)';

  const kbText = kbEntries.length
    ? kbEntries.map((k) => `[${k.category}] ${k.title}: ${k.content}`).join('\n\n')
    : '(No published knowledge base entries matched.)';

  const supportContact = [
    liveCtx.siteCfg?.brand_name || 'KRR Global',
    `Domain: ${liveCtx.siteCfg?.domain || 'https://krrglobal.online'}`,
    `Support Email: ${cfg.escalationContactEmail || liveCtx.siteCfg?.support_email || 'kreboya603@gmail.com'}`,
    cfg.escalationContactPhone ? `Support Phone: ${cfg.escalationContactPhone}` : '',
    liveCtx.siteCfg?.headquarters_address ? `Location: ${liveCtx.siteCfg.headquarters_address}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  return [
    `Assistant Name: ${cfg.assistantName}`,
    `Role Description: ${cfg.assistantDescription}`,
    `Tone/Style: ${cfg.responseStyle}. ${lengthGuide}`,
    `Response Language: Respond in ${lang === 'fr' ? 'French' : 'English'}.`,
    '',
    cfg.systemInstructions,
    '',
    'LIVE OFFICIAL PLATFORM INFORMATION (READ FROM PRODUCTION DATABASE):',
    supportContact,
    '',
    'Active Subscription Plans:',
    planLines,
    '',
    'Enabled Payment Channels (always tell users to double-check live details on /pricing before sending money):',
    pmLines,
    '',
    'RELEVANT OFFICIAL KNOWLEDGE BASE:',
    kbText,
  ].join('\n');
}

export async function testGeminiConnection(modelOverride?: string, thinkingOverride?: string): Promise<{
  ok: boolean;
  model: AllowedGeminiModel;
  latencyMs: number;
  reply?: string;
  error?: string;
}> {
  const start = Date.now();
  const cfg = await getWhatsappAiConfig();
  const model = sanitizeModel(modelOverride || cfg.model);
  const thinkingLevel = sanitizeThinkingLevel(thinkingOverride || cfg.thinkingLevel);

  if (!isGeminiConfigured()) {
    return {
      ok: false,
      model,
      latencyMs: Date.now() - start,
      error: 'GEMINI_API_KEY is not configured in the server environment. Set it in Settings > Secrets (or your deployment environment variables).',
    };
  }

  const ai = getGeminiClient()!;
  try {
    const interaction = await ai.interactions.create({
      model,
      input: 'Reply with exactly: KRR Global AI connection verified.',
      system_instruction: 'You are performing a connectivity check. Reply concisely with the requested confirmation sentence.',
      generation_config: { thinking_level: thinkingLevel },
      store: false,
    });
    const text = String(interaction.output_text || '').trim();
    const now = new Date().toISOString();
    await dbExecute(
      `UPDATE whatsapp_ai_config SET last_tested_at = ?, last_test_status = 'connected', last_test_error = '', updated_at = ? WHERE id = 'default'`,
      [now, now]
    ).catch(() => {});
    return { ok: true, model, latencyMs: Date.now() - start, reply: text };
  } catch (err: any) {
    const msg = err?.message || 'Gemini API request failed.';
    const now = new Date().toISOString();
    await dbExecute(
      `UPDATE whatsapp_ai_config SET last_tested_at = ?, last_test_status = 'error', last_test_error = ?, updated_at = ? WHERE id = 'default'`,
      [now, msg, now]
    ).catch(() => {});
    return { ok: false, model, latencyMs: Date.now() - start, error: msg };
  }
}

export async function previewAiResponse(params: {
  message: string;
  language?: 'auto' | 'en' | 'fr';
  overrideConfig?: Partial<WhatsappAiConfig>;
}): Promise<{
  ok: boolean;
  reply?: string;
  model: AllowedGeminiModel;
  language: 'en' | 'fr';
  matchedKbIds: string[];
  matchedKbTitles: string[];
  latencyMs: number;
  error?: string;
}> {
  const start = Date.now();
  const baseCfg = await getWhatsappAiConfig();
  const cfg: WhatsappAiConfig = {
    ...baseCfg,
    ...params.overrideConfig,
    model: sanitizeModel(params.overrideConfig?.model ?? baseCfg.model),
    thinkingLevel: sanitizeThinkingLevel(params.overrideConfig?.thinkingLevel ?? baseCfg.thinkingLevel),
  };
  const lang = detectLanguageHint(params.message, params.language || cfg.responseLanguage);
  const kb = await selectRelevantKnowledgeBase(params.message, lang);

  if (!isGeminiConfigured()) {
    return {
      ok: false,
      model: cfg.model,
      language: lang,
      matchedKbIds: kb.map((k) => k.id),
      matchedKbTitles: kb.map((k) => k.title),
      latencyMs: Date.now() - start,
      error: 'GEMINI_API_KEY is not configured in the server environment. Knowledge base matching ran successfully, but live AI preview requires GEMINI_API_KEY.',
    };
  }

  try {
    const liveCtx = await loadLivePlatformContext();
    const systemInstruction = buildSystemInstruction(cfg, kb, liveCtx, lang);
    const ai = getGeminiClient()!;
    const interaction = await ai.interactions.create({
      model: cfg.model,
      input: params.message.slice(0, 1500),
      system_instruction: systemInstruction,
      generation_config: { thinking_level: cfg.thinkingLevel },
      store: false,
    });
    const reply = String(interaction.output_text || '').trim();
    return {
      ok: true,
      reply: reply || (lang === 'fr' ? cfg.fallbackMessageFr : cfg.fallbackMessageEn),
      model: cfg.model,
      language: lang,
      matchedKbIds: kb.map((k) => k.id),
      matchedKbTitles: kb.map((k) => k.title),
      latencyMs: Date.now() - start,
    };
  } catch (err: any) {
    return {
      ok: false,
      model: cfg.model,
      language: lang,
      matchedKbIds: kb.map((k) => k.id),
      matchedKbTitles: kb.map((k) => k.title),
      latencyMs: Date.now() - start,
      error: err?.message || 'Gemini AI generation failed.',
    };
  }
}

export function shouldEscalateToHuman(text: string, keywords: string[]): boolean {
  const lower = String(text || '').toLowerCase();
  return keywords.some((kw) => kw && lower.includes(kw.toLowerCase()));
}

async function createEscalationTicket(params: {
  conversation: any;
  inboundText: string;
  reason: string;
}): Promise<string> {
  const existingOpen = await dbQueryOne<{ id: string; ticket_number: string }>(
    `SELECT id, ticket_number FROM whatsapp_support_tickets
     WHERE conversation_id = ? AND status IN ('open', 'in_progress')
     ORDER BY created_at DESC LIMIT 1`,
    [params.conversation.id]
  ).catch(() => null);
  if (existingOpen) return existingOpen.ticket_number;

  const now = new Date().toISOString();
  const ticketNumber = `WA-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
  await dbExecute(
    `INSERT INTO whatsapp_support_tickets (
      id, ticket_number, conversation_id, school_id, contact_phone, contact_name,
      subject, summary, priority, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'normal', 'open', ?, ?)`,
    [
      `watkt_${crypto.randomUUID().slice(0, 12)}`,
      ticketNumber,
      params.conversation.id,
      params.conversation.school_id || null,
      params.conversation.contact_phone,
      params.conversation.contact_name || params.conversation.contact_phone,
      params.reason.slice(0, 140),
      params.inboundText.slice(0, 800),
      now,
      now,
    ]
  );
  await dbExecute(
    `UPDATE whatsapp_conversations SET status = 'pending_human', escalation_reason = ?, updated_at = ? WHERE id = ?`,
    [params.reason, now, params.conversation.id]
  );
  return ticketNumber;
}

export async function handleInboundAiReply(params: {
  conversation: any;
  inboundText: string;
  waConfig: EffectiveWhatsappConfig;
}): Promise<void> {
  const aiCfg = await getWhatsappAiConfig();
  if (!aiCfg.isEnabled) return;

  const lang = detectLanguageHint(params.inboundText, aiCfg.responseLanguage);
  const now = new Date().toISOString();

  // Check if user requested human escalation
  if (shouldEscalateToHuman(params.inboundText, aiCfg.escalationKeywords)) {
    const ticketNum = await createEscalationTicket({
      conversation: params.conversation,
      inboundText: params.inboundText,
      reason: 'Escalated by keyword request',
    });
    const escalationReply =
      lang === 'fr'
        ? `Votre demande a été transmise à ${aiCfg.escalationContactName} (Ticket ${ticketNum}). Un agent humain vous répondra prochainement. Email : ${aiCfg.escalationContactEmail}.`
        : `Your request has been escalated to ${aiCfg.escalationContactName} (Ticket ${ticketNum}). A human support agent will follow up shortly. Email: ${aiCfg.escalationContactEmail}.`;

    await sendAndRecordConversationReply({
      conversation: params.conversation,
      text: escalationReply,
      waConfig: params.waConfig,
      aiGenerated: true,
      modelUsed: 'rule:escalation',
    });
    await dbExecute(
      `INSERT INTO whatsapp_ai_logs (
        id, conversation_id, school_id, contact_phone, inbound_text, reply_text,
        knowledge_base_ids_json, escalated, model_used, latency_ms, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, '[]', 1, 'rule:escalation', 0, 'escalated', ?)`,
      [
        `waail_${crypto.randomUUID().slice(0, 12)}`,
        params.conversation.id,
        params.conversation.school_id || null,
        params.conversation.contact_phone,
        params.inboundText.slice(0, 1500),
        escalationReply,
        now,
      ]
    ).catch(() => {});
    return;
  }

  // Operating hours check
  if (!isWithinOperatingHours(aiCfg)) {
    const offMsg =
      (lang === 'fr' ? aiCfg.offHoursMessageFr : aiCfg.offHoursMessageEn) ||
      'Thank you for contacting KRR Global. Our team is currently outside operating hours.';
    await sendAndRecordConversationReply({
      conversation: params.conversation,
      text: offMsg,
      waConfig: params.waConfig,
      aiGenerated: true,
      modelUsed: 'rule:off_hours',
    });
    return;
  }

  if (!isGeminiConfigured()) {
    await dbExecute(
      `INSERT INTO whatsapp_ai_logs (
        id, conversation_id, school_id, contact_phone, inbound_text, reply_text,
        knowledge_base_ids_json, escalated, model_used, latency_ms, status, error_message, created_at
      ) VALUES (?, ?, ?, ?, ?, '', '[]', 0, ?, 0, 'ai_unavailable', 'GEMINI_API_KEY not configured on server.', ?)`,
      [
        `waail_${crypto.randomUUID().slice(0, 12)}`,
        params.conversation.id,
        params.conversation.school_id || null,
        params.conversation.contact_phone,
        params.inboundText.slice(0, 1500),
        aiCfg.model,
        now,
      ]
    ).catch(() => {});
    return;
  }

  const start = Date.now();
  const kb = await selectRelevantKnowledgeBase(params.inboundText, lang);
  const liveCtx = await loadLivePlatformContext();

  const history = await dbQueryAll<{ direction: string; body_text: string }>(
    `SELECT direction, body_text FROM whatsapp_messages
     WHERE conversation_id = ? ORDER BY created_at DESC LIMIT ?`,
    [params.conversation.id, aiCfg.maxHistoryTurns * 2]
  ).catch(() => []);

  const orderedHistory = history.reverse().map((h) => ({
    role: h.direction === 'inbound' ? 'User' : 'Assistant',
    text: String(h.body_text || '').slice(0, 600),
  }));

  const transcript = orderedHistory.map((h) => `${h.role}: ${h.text}`).join('\n');
  const promptInput = transcript
    ? `Recent conversation context:\n${transcript}\n\nLatest user message:\n${params.inboundText}`
    : params.inboundText;

  try {
    const ai = getGeminiClient()!;
    const interaction = await ai.interactions.create({
      model: aiCfg.model,
      input: promptInput,
      system_instruction: buildSystemInstruction(aiCfg, kb, liveCtx, lang),
      generation_config: { thinking_level: aiCfg.thinkingLevel },
      store: false,
    });
    const replyText = String(interaction.output_text || '').trim() ||
      (lang === 'fr' ? aiCfg.fallbackMessageFr : aiCfg.fallbackMessageEn);
    const latency = Date.now() - start;

    await sendAndRecordConversationReply({
      conversation: params.conversation,
      text: replyText,
      waConfig: params.waConfig,
      aiGenerated: true,
      modelUsed: aiCfg.model,
    });

    await dbExecute(
      `UPDATE whatsapp_conversations SET language = ?, updated_at = ? WHERE id = ?`,
      [lang, new Date().toISOString(), params.conversation.id]
    ).catch(() => {});

    await dbExecute(
      `INSERT INTO whatsapp_ai_logs (
        id, conversation_id, school_id, contact_phone, inbound_text, reply_text,
        knowledge_base_ids_json, escalated, model_used, latency_ms, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'success', ?)`,
      [
        `waail_${crypto.randomUUID().slice(0, 12)}`,
        params.conversation.id,
        params.conversation.school_id || null,
        params.conversation.contact_phone,
        params.inboundText.slice(0, 1500),
        replyText.slice(0, 2000),
        JSON.stringify(kb.map((k) => k.id)),
        aiCfg.model,
        latency,
        new Date().toISOString(),
      ]
    ).catch(() => {});
  } catch (err: any) {
    const latency = Date.now() - start;
    await dbExecute(
      `INSERT INTO whatsapp_ai_logs (
        id, conversation_id, school_id, contact_phone, inbound_text, reply_text,
        knowledge_base_ids_json, escalated, model_used, latency_ms, status, error_message, created_at
      ) VALUES (?, ?, ?, ?, ?, '', ?, 0, ?, ?, 'error', ?, ?)`,
      [
        `waail_${crypto.randomUUID().slice(0, 12)}`,
        params.conversation.id,
        params.conversation.school_id || null,
        params.conversation.contact_phone,
        params.inboundText.slice(0, 1500),
        JSON.stringify(kb.map((k) => k.id)),
        aiCfg.model,
        latency,
        err?.message || 'Gemini call failed',
        new Date().toISOString(),
      ]
    ).catch(() => {});
  }
}

export async function sendAndRecordConversationReply(params: {
  conversation: any;
  text: string;
  waConfig?: EffectiveWhatsappConfig;
  aiGenerated?: boolean;
  modelUsed?: string;
  actorUserId?: string;
}) {
  const now = new Date().toISOString();
  const msgId = `wamsg_${crypto.randomUUID().slice(0, 12)}`;
  const sendRes = await sendMetaCloudMessage({
    to: params.conversation.contact_phone,
    type: 'text',
    text: params.text,
    configOverride: params.waConfig,
  });

  await dbExecute(
    `INSERT INTO whatsapp_messages (
      id, school_id, conversation_id, direction, category,
      recipient_name, recipient_phone, message_type, body_text,
      meta_message_id, idempotency_key, status, failure_code, failure_reason,
      accepted_at, sent_at, failed_at, ai_generated, model_used,
      created_by_user_id, created_at, updated_at
    ) VALUES (?, ?, ?, 'outbound', 'support', ?, ?, 'text', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      msgId,
      params.conversation.school_id || 'global',
      params.conversation.id,
      params.conversation.contact_name || params.conversation.contact_phone,
      params.conversation.contact_phone,
      params.text.slice(0, 4096),
      sendRes.metaMessageId || '',
      `reply:${msgId}`,
      sendRes.ok ? 'accepted' : 'failed',
      sendRes.errorCode || '',
      sendRes.errorMessage || '',
      sendRes.ok ? now : null,
      sendRes.ok ? now : null,
      sendRes.ok ? null : now,
      params.aiGenerated ? 1 : 0,
      params.modelUsed || '',
      params.actorUserId || (params.aiGenerated ? 'ai_assistant' : 'human_agent'),
      now,
      now,
    ]
  );

  await dbExecute(
    `UPDATE whatsapp_conversations SET last_message_at = ?, last_message_preview = ?, updated_at = ? WHERE id = ?`,
    [now, params.text.slice(0, 140), now, params.conversation.id]
  ).catch(() => {});

  return { messageId: msgId, sendResult: sendRes };
}
