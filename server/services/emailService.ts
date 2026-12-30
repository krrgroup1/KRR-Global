import nodemailer from 'nodemailer';
import { dbQueryOne } from '../db.ts';
import { decryptSecretWithStatus } from '../security.ts';

export interface SmtpRuntimeConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromEmail: string;
  fromName: string;
  secure: boolean;
  requireTls: boolean;
  rejectUnauthorized: boolean;
  contactRecipientEmail: string;
  replyToDefault: string;
  sendAutoReply: boolean;
  autoReplySubject: string;
  contactFormEnabled: boolean;
  configured: boolean;
  passwordStatus: 'ok' | 'empty' | 'invalid';
  source: 'dashboard' | 'environment' | 'mixed' | 'none';
}

export interface SmtpOverrideInput {
  host?: string;
  port?: number;
  user?: string;
  pass?: string;
  fromEmail?: string;
  fromName?: string;
  secure?: boolean;
  requireTls?: boolean;
  rejectUnauthorized?: boolean;
  contactRecipientEmail?: string;
  replyToDefault?: string;
  sendAutoReply?: boolean;
  autoReplySubject?: string;
  contactFormEnabled?: boolean;
}

export function escapeEmailHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHeader(value: string): string {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

export async function resolveSmtpConfig(override?: SmtpOverrideInput): Promise<SmtpRuntimeConfig> {
  const dbRow = await dbQueryOne<{ value_json: string }>(
    `SELECT value_json FROM infrastructure_settings WHERE key = 'smtp'`
  );
  const stored = dbRow ? JSON.parse(dbRow.value_json || '{}') : {};

  const storedHost = String(stored.host || '').trim();
  const storedUser = String(stored.user || '').trim();
  const passResult = stored.encryptedPass
    ? decryptSecretWithStatus(stored.encryptedPass)
    : { value: '', status: 'empty' as const };
  const storedPass = passResult.value.trim();

  const envHost = String(process.env.SMTP_HOST || '').trim();
  const envUser = String(process.env.SMTP_USER || '').trim();
  const envPass = String(process.env.SMTP_PASS || '').trim();

  // Super Admin dashboard configuration takes precedence over env fallbacks
  const host = sanitizeHeader(override?.host !== undefined ? override.host : storedHost || envHost);
  const rawPort = override?.port !== undefined ? override.port : stored.port || process.env.SMTP_PORT || 587;
  const port = Math.min(65535, Math.max(1, Number(rawPort) || 587));
  const user = sanitizeHeader(override?.user !== undefined ? override.user : storedUser || envUser);
  const pass = String(
    override?.pass && String(override.pass).trim().length > 0
      ? override.pass
      : storedPass || envPass
  ).trim();

  const fromEmail = sanitizeHeader(
    override?.fromEmail !== undefined
      ? override.fromEmail
      : stored.fromEmail || process.env.SMTP_FROM_EMAIL || user || 'noreply@krrglobal.online'
  );
  const fromName = sanitizeHeader(
    override?.fromName !== undefined
      ? override.fromName
      : stored.fromName || process.env.SMTP_FROM_NAME || 'KRR Global Platform'
  );

  const secure =
    override?.secure !== undefined
      ? Boolean(override.secure)
      : stored.secure !== undefined
        ? Boolean(stored.secure)
        : port === 465;
  const requireTls =
    override?.requireTls !== undefined
      ? Boolean(override.requireTls)
      : stored.requireTls !== undefined
        ? Boolean(stored.requireTls)
        : !secure && port === 587;
  const rejectUnauthorized =
    override?.rejectUnauthorized !== undefined
      ? Boolean(override.rejectUnauthorized)
      : stored.rejectUnauthorized !== undefined
        ? Boolean(stored.rejectUnauthorized)
        : true;

  const contactRecipientEmail = sanitizeHeader(
    override?.contactRecipientEmail !== undefined
      ? override.contactRecipientEmail
      : stored.contactRecipientEmail || process.env.SMTP_CONTACT_TO || ''
  );
  const replyToDefault = sanitizeHeader(
    override?.replyToDefault !== undefined
      ? override.replyToDefault
      : stored.replyToDefault || ''
  );
  const sendAutoReply =
    override?.sendAutoReply !== undefined
      ? Boolean(override.sendAutoReply)
      : stored.sendAutoReply !== undefined
        ? Boolean(stored.sendAutoReply)
        : true;
  const autoReplySubject = sanitizeHeader(
    override?.autoReplySubject !== undefined
      ? override.autoReplySubject
      : stored.autoReplySubject || 'We received your message — KRR Global Support'
  );
  const contactFormEnabled =
    override?.contactFormEnabled !== undefined
      ? Boolean(override.contactFormEnabled)
      : stored.contactFormEnabled !== undefined
        ? Boolean(stored.contactFormEnabled)
        : true;

  const hasDashboardAny = Boolean(storedHost || storedUser || storedPass);
  const hasEnvAny = Boolean(envHost || envUser || envPass);
  const source: SmtpRuntimeConfig['source'] =
    hasDashboardAny && !hasEnvAny
      ? 'dashboard'
      : hasEnvAny && !hasDashboardAny
        ? 'environment'
        : hasDashboardAny && hasEnvAny
          ? 'mixed'
          : 'none';

  return {
    host,
    port,
    user,
    pass,
    fromEmail,
    fromName,
    secure,
    requireTls,
    rejectUnauthorized,
    contactRecipientEmail,
    replyToDefault,
    sendAutoReply,
    autoReplySubject,
    contactFormEnabled,
    configured: Boolean(host && user && pass && fromEmail),
    passwordStatus: storedPass ? 'ok' : envPass ? 'ok' : passResult.status,
    source,
  };
}

function buildTransport(cfg: SmtpRuntimeConfig) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    requireTLS: cfg.requireTls,
    auth: { user: cfg.user, pass: cfg.pass },
    tls: {
      rejectUnauthorized: cfg.rejectUnauthorized,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

export async function testSmtpConnection(override?: SmtpOverrideInput): Promise<{
  configured: boolean;
  connected: boolean;
  host: string;
  port: number;
  secure: boolean;
  fromEmail: string;
  source: SmtpRuntimeConfig['source'];
  error?: string;
}> {
  const cfg = await resolveSmtpConfig(override);
  if (!cfg.configured) {
    return {
      configured: false,
      connected: false,
      host: cfg.host || 'Not configured',
      port: cfg.port,
      secure: cfg.secure,
      fromEmail: cfg.fromEmail,
      source: cfg.source,
      error: 'SMTP host, username, password, and From email are required.',
    };
  }

  const transporter = buildTransport(cfg);

  try {
    await transporter.verify();
    return {
      configured: true,
      connected: true,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      fromEmail: cfg.fromEmail,
      source: cfg.source,
    };
  } catch (err: any) {
    return {
      configured: true,
      connected: false,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      fromEmail: cfg.fromEmail,
      source: cfg.source,
      error: err?.message || 'SMTP verification failed',
    };
  }
}

export async function sendTransactionalEmail(
  params: {
    to: string;
    subject: string;
    text: string;
    html?: string;
    replyTo?: string;
  },
  override?: SmtpOverrideInput
): Promise<{ delivered: boolean; messageId?: string; reason?: string }> {
  const cfg = await resolveSmtpConfig(override);
  if (!cfg.configured) {
    return { delivered: false, reason: 'SMTP delivery is not configured in Super Admin settings.' };
  }
  const cleanTo = sanitizeHeader(params.to);
  const cleanSubject = sanitizeHeader(params.subject);
  const cleanReplyTo = sanitizeHeader(params.replyTo || cfg.replyToDefault || '');
  if (!cleanTo || !cleanTo.includes('@')) {
    return { delivered: false, reason: 'A valid recipient email address is required.' };
  }

  const safeHtml =
    params.html ||
    `<div style="font-family:Arial,Helvetica,sans-serif;line-height:1.6;color:#1e293b;white-space:pre-line">${escapeEmailHtml(params.text)}</div>`;

  const transporter = buildTransport(cfg);
  const info = await transporter.sendMail({
    from: `"${cfg.fromName.replace(/"/g, '')}" <${cfg.fromEmail}>`,
    to: cleanTo,
    subject: cleanSubject,
    text: params.text,
    html: safeHtml,
    ...(cleanReplyTo ? { replyTo: cleanReplyTo } : {}),
  });
  return { delivered: true, messageId: info.messageId };
}

