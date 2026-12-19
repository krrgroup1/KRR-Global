import crypto from 'crypto';
import fs from 'fs';
import { dbExecute, dbQueryOne } from '../db.ts';
import {
  validateUploadPayload,
  saveConfinedLocalFile,
  resolveSafeUploadPath,
} from '../security.ts';
import {
  getSupabaseCredentials,
  uploadToSupabaseBucket,
  createSupabaseSignedUrl,
  deleteFromSupabaseBucket,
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
  storageProvider: 'cloudinary' | 'supabase' | 'local_confined';
  storageBucket: string;
  objectKey: string;
  publicUrl: string | null;
  mimeType: string;
  fileExtension: string;
  fileSize: number;
  checksumSha256: string;
}

export async function storeFileUnified(input: UnifiedStoreFileInput): Promise<StoredFileRecord> {
  const { buffer, safeFileName, expectedExt, sha256 } = validateUploadPayload(
    input.originalName,
    input.mimeType,
    input.base64Content,
    input.maxBytes || 15 * 1024 * 1024
  );

  const fileId = `fil_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const isImage = input.mimeType.startsWith('image/');
  const targetBucket =
    input.bucket || (isImage ? 'school-media' : 'school-documents');
  const objectKey = `${input.schoolId}/${input.entityType || 'general'}/${fileId}_${safeFileName}`;

  let storageProvider: 'cloudinary' | 'supabase' | 'local_confined' = 'local_confined';
  let resolvedKey = objectKey;
  let publicUrl: string | null = null;

  const cloudCreds = getCloudinaryCredentials();
  const supaCreds = getSupabaseCredentials();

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
    const saved = saveConfinedLocalFile(input.schoolId, safeFileName, buffer);
    storageProvider = 'local_confined';
    resolvedKey = saved.storagePath;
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
  expiresSeconds = 300
): Promise<
  | { mode: 'redirect'; url: string; file: any }
  | { mode: 'local_file'; absolutePath: string; file: any }
> {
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
    const signed = await createSupabaseSignedUrl(
      fileRow.storage_bucket,
      fileRow.object_key,
      expiresSeconds
    );
    return { mode: 'redirect', url: signed, file: fileRow };
  }

  const safePath = resolveSafeUploadPath(fileRow.object_key);
  if (!fs.existsSync(safePath)) throw new Error('Stored local file missing.');
  return { mode: 'local_file', absolutePath: safePath, file: fileRow };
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
  } else if (fileRow.object_key) {
    try {
      const safePath = resolveSafeUploadPath(fileRow.object_key);
      if (fs.existsSync(safePath)) fs.unlinkSync(safePath);
    } catch {
      // Ignore missing file on disk
    }
  }

  await dbExecute(`UPDATE files SET retention_status = 'deleted', updated_at = ? WHERE id = ?`, [
    new Date().toISOString(),
    fileId,
  ]);
}
