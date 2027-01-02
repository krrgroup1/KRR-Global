import crypto from 'crypto';
import { dbExecute, dbQueryOne } from '../db.ts';

const CHALLENGE_TTL_MS = 10 * 60_000;
const MAX_CHALLENGE_ATTEMPTS = 5;

function getHmacSecret(): string {
  const envKey = String(process.env.MATH_CHALLENGE_SECRET || process.env.SESSION_SECRET || '').trim();
  if (envKey) return envKey;
  return EPHEMERAL_FALLBACK_SECRET;
}

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export function normalizeMathAnswer(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^x\s*=\s*/i, '')
    .replace(/\s+/g, '');
  const num = Number(cleaned);
  if (cleaned !== '' && Number.isFinite(num)) {
    return String(Math.round(num * 1000) / 1000);
  }
  return cleaned;
}

function hashAnswer(challengeId: string, answer: string): string {
  const normalized = normalizeMathAnswer(answer);
  return crypto
    .createHmac('sha256', getHmacSecret())
    .update(`${challengeId}:${normalized}`)
    .digest('hex');
}

export interface GeneratedMathQuestion {
  promptEn: string;
  promptFr: string;
  answer: string;
}

/**
 * Generates randomized, unambiguous arithmetic or linear algebra challenges
 * guaranteed to have an exact integer solution.
 */
export function generateRandomizedMathQuestion(): GeneratedMathQuestion {
  const kind = crypto.randomInt(0, 6);

  if (kind === 0) {
    // Addition: a + b = ?
    const a = crypto.randomInt(12, 49);
    const b = crypto.randomInt(8, 39);
    return {
      promptEn: `Solve: ${a} + ${b} = ?`,
      promptFr: `Calculez : ${a} + ${b} = ?`,
      answer: String(a + b),
    };
  }

  if (kind === 1) {
    // Multiplication: a × b = ?
    const a = crypto.randomInt(3, 13);
    const b = crypto.randomInt(4, 13);
    return {
      promptEn: `Solve: ${a} × ${b} = ?`,
      promptFr: `Calculez : ${a} × ${b} = ?`,
      answer: String(a * b),
    };
  }

  if (kind === 2) {
    // Exact Division: (q × d) ÷ d = ?
    const d = crypto.randomInt(3, 12);
    const q = crypto.randomInt(4, 16);
    const dividend = d * q;
    return {
      promptEn: `Solve: ${dividend} ÷ ${d} = ?`,
      promptFr: `Calculez : ${dividend} ÷ ${d} = ?`,
      answer: String(q),
    };
  }

  if (kind === 3) {
    // Combined like-term algebra: ax + bx = rhs. Find x.
    const a = crypto.randomInt(2, 9);
    const b = crypto.randomInt(2, 11);
    const x = crypto.randomInt(2, 12);
    const rhs = (a + b) * x;
    return {
      promptEn: `Solve for x: ${a}x + ${b}x = ${rhs}`,
      promptFr: `Trouvez x : ${a}x + ${b}x = ${rhs}`,
      answer: String(x),
    };
  }

  if (kind === 4) {
    // Two-step linear equation: ax + c = rhs. Find x.
    const a = crypto.randomInt(2, 8);
    const x = crypto.randomInt(2, 11);
    const c = crypto.randomInt(3, 19);
    const rhs = a * x + c;
    return {
      promptEn: `Solve for x: ${a}x + ${c} = ${rhs}`,
      promptFr: `Trouvez x : ${a}x + ${c} = ${rhs}`,
      answer: String(x),
    };
  }

  // Subtraction: a - b = ? (always positive)
  const b = crypto.randomInt(7, 35);
  const res = crypto.randomInt(10, 55);
  const a = b + res;
  return {
    promptEn: `Solve: ${a} − ${b} = ?`,
    promptFr: `Calculez : ${a} − ${b} = ?`,
    answer: String(res),
  };
}

export interface IssuedChallenge {
  challengeId: string;
  prompt: string;
  promptEn: string;
  promptFr: string;
  expiresAt: string;
}

export async function issueMathChallenge(params: {
  purpose?: string;
  ipAddress?: string;
  lang?: string;
}): Promise<IssuedChallenge> {
  const id = `mch_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  const q = generateRandomizedMathQuestion();
  const answerHash = hashAnswer(id, q.answer);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS).toISOString();
  const purpose = String(params.purpose || 'general').slice(0, 48);

  // Best-effort cleanup of expired challenges
  await dbExecute(`DELETE FROM math_antibot_challenges WHERE expires_at < ?`, [now]).catch(() => {});

  await dbExecute(
    `INSERT INTO math_antibot_challenges (
       id, answer_hash, prompt_en, prompt_fr, purpose, ip_address, attempts, max_attempts, expires_at, used_at, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, NULL, ?)`,
    [id, answerHash, q.promptEn, q.promptFr, purpose, String(params.ipAddress || '').slice(0, 80), MAX_CHALLENGE_ATTEMPTS, expiresAt, now]
  );

  return {
    challengeId: id,
    prompt: params.lang === 'fr' ? q.promptFr : q.promptEn,
    promptEn: q.promptEn,
    promptFr: q.promptFr,
    expiresAt,
  };
}

export async function verifyAndConsumeMathChallenge(params: {
  challengeId: string;
  answer: string | number;
  purpose?: string;
}): Promise<{ ok: boolean; error?: string; code?: string }> {
  const challengeId = String(params.challengeId || '').trim();
  const rawAnswer = String(params.answer ?? '').trim();

  if (!challengeId || !rawAnswer) {
    return {
      ok: false,
      code: 'MATH_CHALLENGE_REQUIRED',
      error: 'Please complete the mathematical anti-bot verification question.',
    };
  }

  const row = await dbQueryOne<any>(
    `SELECT * FROM math_antibot_challenges WHERE id = ?`,
    [challengeId]
  );
  if (!row) {
    return {
      ok: false,
      code: 'MATH_CHALLENGE_INVALID',
      error: 'Security question not found. Please refresh the math challenge and try again.',
    };
  }
  if (row.used_at) {
    return {
      ok: false,
      code: 'MATH_CHALLENGE_REUSED',
      error: 'This security question has already been used. Please refresh for a new question.',
    };
  }
  if (params.purpose && row.purpose && row.purpose !== 'general' && row.purpose !== params.purpose) {
    return {
      ok: false,
      code: 'MATH_CHALLENGE_MISMATCH',
      error: 'Security question does not match this form. Please refresh and try again.',
    };
  }
  const now = new Date().toISOString();
  if (row.expires_at <= now) {
    return {
      ok: false,
      code: 'MATH_CHALLENGE_EXPIRED',
      error: 'This security question expired. Please click Refresh for a new question.',
    };
  }
  const attempts = Number(row.attempts || 0);
  const maxAttempts = Number(row.max_attempts || MAX_CHALLENGE_ATTEMPTS);
  if (attempts >= maxAttempts) {
    return {
      ok: false,
      code: 'MATH_CHALLENGE_LOCKED',
      error: 'Too many incorrect answers for this question. Please click Refresh for a new question.',
    };
  }

  const expectedBuf = Buffer.from(String(row.answer_hash), 'hex');
  const providedBuf = Buffer.from(hashAnswer(challengeId, rawAnswer), 'hex');
  const matches =
    expectedBuf.length === providedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, providedBuf);

  if (!matches) {
    await dbExecute(`UPDATE math_antibot_challenges SET attempts = attempts + 1 WHERE id = ?`, [challengeId]);
    const remaining = Math.max(0, maxAttempts - (attempts + 1));
    return {
      ok: false,
      code: 'MATH_CHALLENGE_WRONG',
      error:
        remaining > 0
          ? `Incorrect answer. Please solve the math question carefully (${remaining} attempt${remaining === 1 ? '' : 's'} left).`
          : 'Too many incorrect answers. Please click Refresh for a new question.',
    };
  }

  await dbExecute(`UPDATE math_antibot_challenges SET used_at = ? WHERE id = ?`, [now, challengeId]);
  return { ok: true };
}
