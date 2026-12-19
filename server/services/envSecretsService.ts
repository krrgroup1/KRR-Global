import crypto from 'crypto';
import { getActiveEngine, getDatabaseDiagnostics } from '../db.ts';
import { getSupabaseCredentials } from './supabaseStorage.ts';
import { getCloudinaryCredentials } from './cloudinaryService.ts';
import { resolveSmtpConfig } from './emailService.ts';

export interface SecretHealthItem {
  id: string;
  serviceName: string;
  envVar: string;
  category: 'database' | 'storage' | 'auth' | 'email' | 'payments' | 'marketplace' | 'ai';
  configured: boolean;
  requiredInProduction: boolean;
  maskedPreview: string;
  status: 'configured' | 'missing' | 'preview_fallback';
  lastValidatedAt: string;
  rotationHint: string;
  connectionStatus?: string;
}

function maskEnvSecret(val?: string): string {
  if (!val || !val.trim()) return 'Not configured';
  const trimmed = val.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

// Runtime in-memory fallback for ephemeral preview API HMAC (never exported or logged)
const EPHEMERAL_API_HMAC = crypto.randomBytes(32).toString('hex');

export function getApiKeyHmacSecret(): string {
  return process.env.API_KEY_HMAC_SECRET || process.env.MASTER_SECRET_KEY || EPHEMERAL_API_HMAC;
}

export function getWebhookSigningSecret(): string {
  return process.env.WEBHOOK_SIGNING_SECRET || process.env.PAYMENT_WEBHOOK_SECRET || EPHEMERAL_API_HMAC;
}

export function validateStartupEnvironment(): {
  environment: string;
  isProduction: boolean;
  warnings: string[];
  criticalMissing: string[];
} {
  const isProd = process.env.NODE_ENV === 'production';
  const strictNeon = process.env.REQUIRE_NEON === 'true';
  const warnings: string[] = [];
  const criticalMissing: string[] = [];

  if ((isProd || strictNeon) && !process.env.DATABASE_URL?.trim()) {
    criticalMissing.push('DATABASE_URL (Neon PostgreSQL connection string)');
  }
  if (!process.env.MASTER_SECRET_KEY?.trim()) {
    warnings.push('MASTER_SECRET_KEY is not set; using ephemeral in-memory AES key (sessions/encrypted SMTP reset across restarts).');
  }
  if (!process.env.API_KEY_HMAC_SECRET?.trim()) {
    warnings.push('API_KEY_HMAC_SECRET is not set; API Marketplace key hashing falls back to runtime secret.');
  }
  if (!process.env.SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    warnings.push('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing; file uploads fall back to local confined storage.');
  }
  if (!process.env.SMTP_HOST?.trim() && !process.env.SMTP_USER?.trim()) {
    warnings.push('SMTP_* env vars missing unless configured encrypted inside Super Admin Infrastructure Center.');
  }

  return {
    environment: process.env.NODE_ENV || 'development',
    isProduction: isProd,
    warnings,
    criticalMissing,
  };
}

export async function getRedactedSecretsAudit(): Promise<{
  environment: string;
  validatedAt: string;
  items: SecretHealthItem[];
  warnings: string[];
  criticalMissing: string[];
}> {
  const validatedAt = new Date().toISOString();
  const startup = validateStartupEnvironment();
  const [dbDiag, smtp] = await Promise.all([
    getDatabaseDiagnostics().catch(() => null),
    resolveSmtpConfig().catch(() => ({ configured: false, host: '', source: 'none' as const })),
  ]);
  const supa = getSupabaseCredentials();
  const cloud = getCloudinaryCredentials();
  const engine = getActiveEngine();

  const items: SecretHealthItem[] = [
    {
      id: 'neon_database',
      serviceName: 'Neon Serverless PostgreSQL',
      envVar: 'DATABASE_URL',
      category: 'database',
      configured: Boolean(dbDiag?.neonConfigured),
      requiredInProduction: true,
      maskedPreview: process.env.DATABASE_URL ? maskEnvSecret(process.env.DATABASE_URL.replace(/^postgres(ql)?:\/\/[^@]+@/, 'postgres://***@')) : 'Not configured',
      status: dbDiag?.neonConfigured ? 'configured' : engine === 'sqlite_preview' ? 'preview_fallback' : 'missing',
      lastValidatedAt: validatedAt,
      rotationHint: 'Rotate database credentials in Neon Console and update DATABASE_URL.',
      connectionStatus: dbDiag?.neonConfigured ? 'Neon Active' : 'Local SQLite Preview',
    },
    {
      id: 'master_secret',
      serviceName: 'Master Encryption & Token Signing Key',
      envVar: 'MASTER_SECRET_KEY',
      category: 'auth',
      configured: Boolean(process.env.MASTER_SECRET_KEY?.trim()),
      requiredInProduction: true,
      maskedPreview: maskEnvSecret(process.env.MASTER_SECRET_KEY),
      status: process.env.MASTER_SECRET_KEY?.trim() ? 'configured' : 'preview_fallback',
      lastValidatedAt: validatedAt,
      rotationHint: 'Re-encrypt stored SMTP passwords after rotating MASTER_SECRET_KEY.',
    },
    {
      id: 'supabase_storage',
      serviceName: 'Supabase Cloud Storage (Service Role)',
      envVar: 'SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY',
      category: 'storage',
      configured: supa.configured,
      requiredInProduction: false,
      maskedPreview: supa.configured ? `${supa.url} · ${maskEnvSecret(supa.serviceRoleKey)}` : 'Not configured',
      status: supa.configured ? 'configured' : 'missing',
      lastValidatedAt: validatedAt,
      rotationHint: 'Rotate Service Role secret in Supabase Dashboard -> API Settings.',
    },
    {
      id: 'cloudinary_media',
      serviceName: 'Cloudinary Media CDN',
      envVar: 'CLOUDINARY_CLOUD_NAME + API_KEY + API_SECRET',
      category: 'storage',
      configured: cloud.configured,
      requiredInProduction: false,
      maskedPreview: cloud.configured ? `${cloud.cloudName} · ${maskEnvSecret(cloud.apiSecret)}` : 'Not configured',
      status: cloud.configured ? 'configured' : 'missing',
      lastValidatedAt: validatedAt,
      rotationHint: 'Regenerate API Secret in Cloudinary Console.',
    },
    {
      id: 'smtp_mailer',
      serviceName: 'SMTP Transactional Mailer',
      envVar: 'SMTP_HOST / Encrypted DB Config',
      category: 'email',
      configured: Boolean(smtp.configured),
      requiredInProduction: true,
      maskedPreview: smtp.configured ? `${smtp.host} (${'source' in smtp ? smtp.source : 'configured'})` : 'Not configured',
      status: smtp.configured ? 'configured' : 'missing',
      lastValidatedAt: validatedAt,
      rotationHint: 'Update password via Super Admin SMTP panel or environment variables.',
    },
    {
      id: 'api_key_hmac',
      serviceName: 'Developer API Key Keyed-Hash Secret',
      envVar: 'API_KEY_HMAC_SECRET',
      category: 'marketplace',
      configured: Boolean(process.env.API_KEY_HMAC_SECRET?.trim()),
      requiredInProduction: true,
      maskedPreview: maskEnvSecret(process.env.API_KEY_HMAC_SECRET),
      status: process.env.API_KEY_HMAC_SECRET?.trim() ? 'configured' : 'preview_fallback',
      lastValidatedAt: validatedAt,
      rotationHint: 'Rotating requires developers to rotate active API keys.',
    },
    {
      id: 'webhook_signing',
      serviceName: 'Payment & Outbound Webhook Signing Secret',
      envVar: 'WEBHOOK_SIGNING_SECRET / PAYMENT_WEBHOOK_SECRET',
      category: 'payments',
      configured: Boolean(process.env.WEBHOOK_SIGNING_SECRET?.trim() || process.env.PAYMENT_WEBHOOK_SECRET?.trim()),
      requiredInProduction: true,
      maskedPreview: maskEnvSecret(process.env.WEBHOOK_SIGNING_SECRET || process.env.PAYMENT_WEBHOOK_SECRET),
      status: process.env.WEBHOOK_SIGNING_SECRET?.trim() || process.env.PAYMENT_WEBHOOK_SECRET?.trim() ? 'configured' : 'preview_fallback',
      lastValidatedAt: validatedAt,
      rotationHint: 'Share new signing secret during webhook rotation window.',
    },
    {
      id: 'gemini_ocr',
      serviceName: 'Server-Side Booklet OCR Key',
      envVar: 'GEMINI_API_KEY',
      category: 'ai',
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      requiredInProduction: false,
      maskedPreview: maskEnvSecret(process.env.GEMINI_API_KEY),
      status: process.env.GEMINI_API_KEY?.trim() ? 'configured' : 'missing',
      lastValidatedAt: validatedAt,
      rotationHint: 'Managed strictly server-side; never exposed in browser bundles.',
    },
  ];

  return {
    environment: startup.environment,
    validatedAt,
    items,
    warnings: startup.warnings,
    criticalMissing: startup.criticalMissing,
  };
}
