import crypto from 'crypto';
import { dbExecute, dbQueryOne } from '../db.ts';
import { validateUploadPayload } from '../security.ts';
import {
  getSupabaseCredentials,
  uploadToSupabaseBucket,
  createSupabaseSignedUrl,
  deleteFromSupabaseBucket,
  ORGANIZED_STORAGE_BUCKETS,
} from './supabaseStorage.ts';
import {
  getCloudinaryCredentials,
  uploadImageToCloudinary,
  deleteFromCloudinary,
} from './cloudinaryService.ts';

export interface UnifiedStoreFileInput {
  schoolId: string;
  originalName: string;
  mimeType: string;
  base64Content: string;
  bucket?: string;
  entityType?: string;
  entityId?: string;
  accessLevel?: 'private' | 'restricted' | 'public';
  ownerUserId: string;
  maxBytes?: number;
}

export interface StoredFileRecord {
  id: string;
  schoolId: string;
  originalFilename: string;
  storageProvider: 'cloudinary' | 'supabase';
  storageBucket: string;
  objectKey: string;
  publicUrl: string | null;
  mimeType: string;
  fileExtension: string;
  fileSize: number;
  checksumSha256: string;
}

async function loadStoragePolicy(): Promise<{ maxUploadMb: number; signedUrlTtlSeconds: number }> {
  try {
    const row = await dbQueryOne<{ value_json: string }>(
      `SELECT value_json FROM infrastructure_settings WHERE key = 'storage'`
    );
    const parsed = row?.value_json ? JSON.parse(row.value_json) : {};
    const maxUploadMb = Math.min(100, Math.max(1, Number(parsed.maxUploadMb) || 25));
    const signedUrlTtlSeconds = Math.min(86400, Math.max(60, Number(parsed.signedUrlTtlSeconds) || 300));
    return { maxUploadMb, signedUrlTtlSeconds };
  } catch {
    return { maxUploadMb: 25, signedUrlTtlSeconds: 300 };
  }
}

function resolveSupabaseBucket(isImage: boolean, entityType?: string, explicitBucket?: string): string {
  if (explicitBucket && ORGANIZED_STORAGE_BUCKETS.some((b) => b.name === explicitBucket)) {
    return explicitBucket;
  }
  const type = String(entityType || '').toLowerCase();
  if (isImage) {
    if (type.includes('profile') || type.includes('avatar')) return 'profile-images';
    return 'school-media';
  }
  if (type.includes('student')) return 'student-documents';
  if (type.includes('teacher') || type.includes('staff')) return 'teacher-documents';
  if (type.includes('parent') || type.includes('guardian')) return 'parent-documents';
  if (type.includes('certificate')) return 'certificates';
  if (type.includes('exam') || type.includes('report_booklet')) return 'examination-documents';
  if (type.includes('finance') || type.includes('receipt') || type.includes('invoice')) return 'financial-documents';
  if (type.includes('report_card')) return 'generated-pdfs';
  if (type.includes('backup')) return 'system-backups';
  return 'school-documents';
}

export async function storeFileUnified(input: UnifiedStoreFileInput): Promise<StoredFileRecord> {
  const policy = await loadStoragePolicy();
  const effectiveMaxBytes = input.maxBytes
    ? Math.min(input.maxBytes, policy.maxUploadMb * 1024 * 1024)
    : policy.maxUploadMb * 1024 * 1024;

  const { buffer, safeFileName, expectedExt, sha256 } = validateUploadPayload(
    input.originalName,
    input.mimeType,
    input.base64Content,
    effectiveMaxBytes
  );

  // Enforce active school SaaS plan storage quota strictly against live Neon file records
  if (input.schoolId && input.entityType !== 'system_backup') {
    const { enforceSchoolPlanLimit } = await import('./subscriptionService.ts');
    await enforceSchoolPlanLimit(input.schoolId, 'storage', buffer.length);
  }

  const fileId = `fil_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const isImage = input.mimeType.startsWith('image/');
  const targetBucket = resolveSupabaseBucket(isImage, input.entityType, input.bucket);
  const objectKey = `${input.schoolId}/${input.entityType || 'general'}/${fileId}_${safeFileName}`;

  const cloudCreds = getCloudinaryCredentials();
  const supaCreds = getSupabaseCredentials();

  let storageProvider: 'cloudinary' | 'supabase';
  let resolvedKey: string;
  let publicUrl: string | null = null;

  if (isImage && cloudCreds.configured) {
    const uploaded = await uploadImageToCloudinary(
      buffer,
      `${input.schoolId}/${input.entityType || 'media'}`,
      fileId
    );
    storageProvider = 'cloudinary';
    resolvedKey = uploaded.publicId;
    publicUrl = uploaded.secureUrl;
  } else if (supaCreds.configured) {
    const uploaded = await uploadToSupabaseBucket(targetBucket, objectKey, buffer, input.mimeType);
    storageProvider = 'supabase';
    resolvedKey = uploaded.objectKey;
    publicUrl = uploaded.publicUrl;
  } else {
    const err: any = new Error(
      isImage
        ? 'Live cloud image storage is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET (or SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY) in environment variables. Local disk fallback is disabled.'
        : 'Live Supabase Storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in environment variables to store documents and backups. Local disk fallback is disabled.'
    );
    err.status = 503;
    err.code = 'CLOUD_STORAGE_REQUIRED';
    throw err;
  }

  const now = new Date().toISOString();
  await dbExecute(
    `INSERT INTO files (
      id, school_id, original_filename, storage_provider, storage_bucket, object_key,
      public_url, mime_type, file_extension, file_size, checksum_sha256,
      owner_user_id, entity_type, entity_id, access_level, retention_status, verification_status,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'verified', ?, ?)`,
    [
      fileId,
      input.schoolId,
      safeFileName,
      storageProvider,
      targetBucket,
      resolvedKey,
      publicUrl,
      input.mimeType,
      expectedExt,
      buffer.length,
      sha256,
      input.ownerUserId,
      input.entityType || 'general',
      input.entityId || '',
      input.accessLevel || 'private',
      now,
      now,
    ]
  );

  return {
    id: fileId,
    schoolId: input.schoolId,
    originalFilename: safeFileName,
    storageProvider,
    storageBucket: targetBucket,
    objectKey: resolvedKey,
    publicUrl,
    mimeType: input.mimeType,
    fileExtension: expectedExt,
    fileSize: buffer.length,
    checksumSha256: sha256,
  };
}

export async function getSignedOrLocalAccess(
  fileId: string,
  schoolId: string,
  expiresSeconds?: number
): Promise<{ mode: 'redirect'; url: string; file: any }> {
  const fileRow = await dbQueryOne<any>(
    `SELECT * FROM files WHERE id = ? AND school_id = ? AND retention_status = 'active'`,
    [fileId, schoolId]
  );
  if (!fileRow) throw new Error('File record not found.');

  if (fileRow.storage_provider === 'cloudinary') {
    if (!fileRow.public_url) throw new Error('Cloudinary asset URL unavailable.');
    return { mode: 'redirect', url: fileRow.public_url, file: fileRow };
  }

  if (fileRow.storage_provider === 'supabase') {
    if (fileRow.access_level === 'public' && fileRow.public_url) {
      return { mode: 'redirect', url: fileRow.public_url, file: fileRow };
    }
    const policy = await loadStoragePolicy();
    const ttl = expiresSeconds && Number.isFinite(expiresSeconds) ? expiresSeconds : policy.signedUrlTtlSeconds;
    const signed = await createSupabaseSignedUrl(fileRow.storage_bucket, fileRow.object_key, ttl);
    return { mode: 'redirect', url: signed, file: fileRow };
  }

  const err: any = new Error(
    `File '${fileRow.original_filename}' uses legacy local storage (${fileRow.storage_provider}), which is disabled. Re-upload it to live Cloudinary or Supabase Storage.`
  );
  err.status = 410;
  err.code = 'LEGACY_LOCAL_STORAGE_DISABLED';
  throw err;
}

export async function deleteFileUnified(fileId: string, schoolId: string): Promise<void> {
  const fileRow = await dbQueryOne<any>(
    `SELECT * FROM files WHERE id = ? AND school_id = ?`,
    [fileId, schoolId]
  );
  if (!fileRow) throw new Error('File not found.');

  if (fileRow.storage_provider === 'cloudinary') {
    await deleteFromCloudinary(fileRow.object_key);
  } else if (fileRow.storage_provider === 'supabase') {
    await deleteFromSupabaseBucket(fileRow.storage_bucket, fileRow.object_key);
  }

  await dbExecute(`UPDATE files SET retention_status = 'deleted', updated_at = ? WHERE id = ?`, [
    new Date().toISOString(),
    fileId,
  ]);
}
