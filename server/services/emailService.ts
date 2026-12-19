import nodemailer from 'nodemailer';
import { dbQueryOne } from '../db.ts';
import { decryptSecret } from '../security.ts';

export interface SmtpRuntimeConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromEmail: string;
  fromName: string;
  secure: boolean;
  configured: boolean;
}

export async function resolveSmtpConfig(): Promise<SmtpRuntimeConfig> {
  const dbRow = await dbQueryOne<{ value_json: string }>(
    `SELECT value_json FROM infrastructure_settings WHERE key = 'smtp'`
  );
  const stored = dbRow ? JSON.parse(dbRow.value_json || '{}') : {};

  const host = (process.env.SMTP_HOST || stored.host || '').trim();
  const port = Number(process.env.SMTP_PORT || stored.port || 587);
  const user = (process.env.SMTP_USER || stored.user || '').trim();
  const pass = (process.env.SMTP_PASS || (stored.encryptedPass ? decryptSecret(stored.encryptedPass) : '')).trim();
  const fromEmail = (process.env.SMTP_FROM_EMAIL || stored.fromEmail || 'noreply@krrglobal.online').trim();
  const fromName = (process.env.SMTP_FROM_NAME || stored.fromName || 'KRR Global Platform').trim();
  const secure = port === 465 || stored.secure === true;

  return {
    host,
    port,
    user,
    pass,
    fromEmail,
    fromName,
    secure,
    configured: Boolean(host && user && pass),
  };
}

export async function testSmtpConnection(): Promise<{
  configured: boolean;
  connected: boolean;
  host: string;
  port: number;
  fromEmail: string;
  error?: string;
}> {
  const cfg = await resolveSmtpConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      connected: false,
      host: cfg.host || 'Not configured',
      port: cfg.port,
      fromEmail: cfg.fromEmail,
      error: 'SMTP host, user, and password are not configured.',
    };
  }

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass: cfg.pass },
    connectionTimeout: 8000,
  });

  try {
    await transporter.verify();
    return {
      configured: true,
      connected: true,
      host: cfg.host,
      port: cfg.port,
      fromEmail: cfg.fromEmail,
    };
  } catch (err: any) {
    return {
      configured: true,
      connected: false,
      host: cfg.host,
      port: cfg.port,
      fromEmail: cfg.fromEmail,
      error: err?.message || 'SMTP verification failed',
    };
  }
}

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<{ delivered: boolean; messageId?: string; reason?: string }> {
  const cfg = await resolveSmtpConfig();
  if (!cfg.configured) {
    return { delivered: false, reason: 'SMTP provider not configured.' };
  }
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass: cfg.pass },
  });
  const info = await transporter.sendMail({
    from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html || `<p>${params.text}</p>`,
  });
  return { delivered: true, messageId: info.messageId };
}
