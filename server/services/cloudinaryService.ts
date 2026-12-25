import { v2 as cloudinary } from 'cloudinary';

export function getCloudinaryCredentials(): {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  configured: boolean;
} {
  let cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  let apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  let apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

  if ((!cloudName || !apiKey || !apiSecret) && process.env.CLOUDINARY_URL) {
    try {
      const parsed = new URL(process.env.CLOUDINARY_URL.trim());
      if (parsed.protocol === 'cloudinary:') {
        cloudName = cloudName || decodeURIComponent(parsed.hostname || '');
        apiKey = apiKey || decodeURIComponent(parsed.username || '');
        apiSecret = apiSecret || decodeURIComponent(parsed.password || '');
      }
    } catch {
      // Ignore malformed CLOUDINARY_URL
    }
  }

  return {
    cloudName,
    apiKey,
    apiSecret,
    configured: Boolean(cloudName && apiKey && apiSecret),
  };
}

function configureCloudinaryClient(): boolean {
  const creds = getCloudinaryCredentials();
  if (!creds.configured) return false;
  cloudinary.config({
    cloud_name: creds.cloudName,
    api_key: creds.apiKey,
    api_secret: creds.apiSecret,
    secure: true,
  });
  return true;
}

export async function testCloudinaryConnection(): Promise<{
  configured: boolean;
  connected: boolean;
  cloudName: string;
  status?: string;
  error?: string;
}> {
  const creds = getCloudinaryCredentials();
  if (!creds.configured) {
    return {
      configured: false,
      connected: false,
      cloudName: 'Not configured',
      error: 'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are not configured on the server.',
    };
  }
  configureCloudinaryClient();
  try {
    const res = await cloudinary.api.ping();
    return {
      configured: true,
      connected: res?.status === 'ok',
      cloudName: creds.cloudName,
      status: res?.status || 'ok',
    };
  } catch (err: any) {
    return {
      configured: true,
      connected: false,
      cloudName: creds.cloudName,
      error: err?.message || 'Cloudinary ping failed',
    };
  }
}

export async function uploadImageToCloudinary(
  buffer: Buffer,
  folder: string,
  publicId: string
): Promise<{ publicId: string; secureUrl: string; format: string; bytes: number }> {
  if (!configureCloudinaryClient()) {
    throw new Error('Cloudinary is not configured on the server.');
  }

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: `krr_global/${folder}`,
        public_id: publicId,
        resource_type: 'image',
        overwrite: true,
        transformation: [{ quality: 'auto', fetch_format: 'auto' }],
      },
      (error, result) => {
        if (error || !result) {
          reject(new Error(error?.message || 'Cloudinary upload failed.'));
        } else {
          resolve({
            publicId: result.public_id,
            secureUrl: result.secure_url,
            format: result.format,
            bytes: result.bytes,
          });
        }
      }
    );
    uploadStream.end(buffer);
  });
}

export function getOptimizedCloudinaryUrl(publicId: string, width = 600): string {
  if (!configureCloudinaryClient()) return '';
  return cloudinary.url(publicId, {
    secure: true,
    transformation: [{ width, crop: 'limit', quality: 'auto', fetch_format: 'auto' }],
  });
}

export async function deleteFromCloudinary(publicId: string): Promise<void> {
  if (!configureCloudinaryClient()) return;
  await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
}
