import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseBucketPolicy {
  name: string;
  public: boolean;
  purpose: string;
}

export const ORGANIZED_STORAGE_BUCKETS: SupabaseBucketPolicy[] = [
  { name: 'student-documents', public: false, purpose: 'Student transcripts, IDs & enrollment records' },
  { name: 'teacher-documents', public: false, purpose: 'Faculty credentials, contracts & appraisals' },
  { name: 'parent-documents', public: false, purpose: 'Guardian authorizations & correspondence' },
  { name: 'school-documents', public: false, purpose: 'Institutional policies, accreditation & charters' },
  { name: 'certificates', public: false, purpose: 'Official issued academic certificates' },
  { name: 'examination-documents', public: false, purpose: 'Question banks, schedules & scripts' },
  { name: 'financial-documents', public: false, purpose: 'Invoices, receipts & bursary audit sheets' },
  { name: 'reports', public: false, purpose: 'Generated academic & executive reports' },
  { name: 'generated-pdfs', public: false, purpose: 'Rendered report cards & statements' },
  { name: 'profile-images', public: true, purpose: 'Approved public-facing staff/student avatars' },
  { name: 'school-media', public: true, purpose: 'School logos, seals & login media' },
  { name: 'general-attachments', public: false, purpose: 'Assignments, notices & general uploads' },
  { name: 'system-backups', public: false, purpose: 'Verified cloud backup snapshots' },
];

let dbOverrideSupabase: { url: string; serviceRoleKey: string } | null = null;
let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

export function setRuntimeSupabaseCredentialsOverride(creds: { url?: string; serviceRoleKey?: string } | null): void {
  const url = String(creds?.url || '').trim();
  const serviceRoleKey = String(creds?.serviceRoleKey || '').trim();
  dbOverrideSupabase = url || serviceRoleKey ? { url, serviceRoleKey } : null;
  // Force clean client recreation on next access
  cachedClient = null;
  cachedSignature = '';
}

export function getSupabaseCredentials(): {
  url: string;
  serviceRoleKey: string;
  configured: boolean;
  source: 'database' | 'environment' | 'mixed' | 'none';
} {
  const envUrl = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim();
  const envKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const dbUrl = String(dbOverrideSupabase?.url || '').trim();
  const dbKey = String(dbOverrideSupabase?.serviceRoleKey || '').trim();

  const url = dbUrl || envUrl;
  const serviceRoleKey = dbKey || envKey;
  const hasDb = Boolean(dbUrl || dbKey);
  const hasEnv = Boolean(envUrl || envKey);
  const source: 'database' | 'environment' | 'mixed' | 'none' =
    hasDb && !hasEnv ? 'database' : hasEnv && !hasDb ? 'environment' : hasDb && hasEnv ? 'mixed' : 'none';

  return {
    url,
    serviceRoleKey,
    configured: Boolean(url && serviceRoleKey),
    source,
  };
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const { url, serviceRoleKey, configured } = getSupabaseCredentials();
  if (!configured) return null;
  const sig = `${url}:${serviceRoleKey.slice(0, 8)}:${serviceRoleKey.slice(-4)}`;
  if (!cachedClient || cachedSignature !== sig) {
    cachedClient = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedSignature = sig;
  }
  return cachedClient;
}

export async function testSupabaseConnection(): Promise<{
  configured: boolean;
  connected: boolean;
  bucketsFound: string[];
  missingBuckets: string[];
  projectHost: string;
  error?: string;
}> {
  const { url, configured } = getSupabaseCredentials();
  if (!configured) {
    return {
      configured: false,
      connected: false,
      bucketsFound: [],
      missingBuckets: ORGANIZED_STORAGE_BUCKETS.map((b) => b.name),
      projectHost: 'Not configured',
      error: 'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not configured on the server.',
    };
  }

  let projectHost = 'supabase.co';
  try {
    projectHost = new URL(url).hostname;
  } catch {
    projectHost = 'invalid-url';
  }

  const client = getSupabaseAdminClient();
  if (!client) {
    return {
      configured: false,
      connected: false,
      bucketsFound: [],
      missingBuckets: ORGANIZED_STORAGE_BUCKETS.map((b) => b.name),
      projectHost,
    };
  }

  try {
    const { data, error } = await client.storage.listBuckets();
    if (error) {
      return {
        configured: true,
        connected: false,
        bucketsFound: [],
        missingBuckets: ORGANIZED_STORAGE_BUCKETS.map((b) => b.name),
        projectHost,
        error: error.message,
      };
    }
    const existingNames = new Set((data || []).map((b) => b.name));
    const missing = ORGANIZED_STORAGE_BUCKETS.map((b) => b.name).filter((n) => !existingNames.has(n));
    return {
      configured: true,
      connected: true,
      bucketsFound: Array.from(existingNames),
      missingBuckets: missing,
      projectHost,
    };
  } catch (err: any) {
    return {
      configured: true,
      connected: false,
      bucketsFound: [],
      missingBuckets: ORGANIZED_STORAGE_BUCKETS.map((b) => b.name),
      projectHost,
      error: err?.message || 'Supabase Storage connection error',
    };
  }
}

export async function ensureSupabaseBuckets(): Promise<{
  created: string[];
  existing: string[];
  errors: string[];
}> {
  const client = getSupabaseAdminClient();
  if (!client) {
    throw new Error('Supabase credentials are not configured on the server.');
  }
  const { data, error } = await client.storage.listBuckets();
  if (error) throw new Error(error.message);

  const existingSet = new Set((data || []).map((b) => b.name));
  const created: string[] = [];
  const existing: string[] = [];
  const errors: string[] = [];

  for (const policy of ORGANIZED_STORAGE_BUCKETS) {
    if (existingSet.has(policy.name)) {
      existing.push(policy.name);
      continue;
    }
    const { error: createErr } = await client.storage.createBucket(policy.name, {
      public: policy.public,
      fileSizeLimit: 20 * 1024 * 1024,
    });
    if (createErr) {
      errors.push(`${policy.name}: ${createErr.message}`);
    } else {
      created.push(policy.name);
    }
  }

  return { created, existing, errors };
}

export async function uploadToSupabaseBucket(
  bucket: string,
  objectKey: string,
  buffer: Buffer,
  mimeType: string
): Promise<{ objectKey: string; publicUrl: string | null }> {
  const client = getSupabaseAdminClient();
  if (!client) throw new Error('Supabase Storage is not configured.');

  const { error } = await client.storage.from(bucket).upload(objectKey, buffer, {
    contentType: mimeType,
    upsert: true,
  });
  if (error) throw new Error(`Supabase upload failed: ${error.message}`);

  const policy = ORGANIZED_STORAGE_BUCKETS.find((b) => b.name === bucket);
  let publicUrl: string | null = null;
  if (policy?.public) {
    const { data } = client.storage.from(bucket).getPublicUrl(objectKey);
    publicUrl = data.publicUrl;
  }
  return { objectKey, publicUrl };
}

export async function createSupabaseSignedUrl(
  bucket: string,
  objectKey: string,
  expiresInSeconds = 300
): Promise<string> {
  const client = getSupabaseAdminClient();
  if (!client) throw new Error('Supabase Storage is not configured.');

  const { data, error } = await client.storage
    .from(bucket)
    .createSignedUrl(objectKey, expiresInSeconds);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Unable to generate signed URL.');
  }
  return data.signedUrl;
}

export async function deleteFromSupabaseBucket(bucket: string, objectKey: string): Promise<void> {
  const client = getSupabaseAdminClient();
  if (!client) return;
  const { error } = await client.storage.from(bucket).remove([objectKey]);
  if (error) throw new Error(`Supabase delete failed: ${error.message}`);
}
