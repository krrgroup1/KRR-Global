import { IStorageService } from '../../types/index.ts';

export class SupabaseStorageService implements IStorageService {
  public providerName = 'supabase';

  public getProviderName(): string {
    return this.providerName;
  }

  async uploadFile(file: File, path: string): Promise<{ url: string; path: string }> {
    const mockUrl = `https://storage.supabase.co/v1/object/public/school-assets/${path}/${file.name}`;
    return { url: mockUrl, path: `${path}/${file.name}` };
  }

  async deleteFile(path: string): Promise<boolean> {
    console.log(`Deleted file at ${path}`);
    return true;
  }

  getPublicUrl(path: string): string {
    return `https://storage.supabase.co/v1/object/public/school-assets/${path}`;
  }
}

export class CloudinaryStorageService implements IStorageService {
  public providerName = 'cloudinary';

  public getProviderName(): string {
    return this.providerName;
  }

  async uploadFile(file: File, path: string): Promise<{ url: string; path: string }> {
    const mockUrl = `https://res.cloudinary.com/school-cloud/image/upload/${path}/${file.name}`;
    return { url: mockUrl, path: `${path}/${file.name}` };
  }

  async deleteFile(path: string): Promise<boolean> {
    console.log(`Cloudinary file destroyed: ${path}`);
    return true;
  }

  getPublicUrl(path: string): string {
    return `https://res.cloudinary.com/school-cloud/image/upload/${path}`;
  }
}
