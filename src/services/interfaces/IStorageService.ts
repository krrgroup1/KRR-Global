export interface UploadResult {
  url: string;
  path: string;
  sizeBytes?: number;
  mimeType?: string;
}

export interface IStorageService {
  providerName: string;
  getProviderName(): string;
  uploadFile(file: File, path: string, options?: Record<string, any>): Promise<UploadResult>;
  deleteFile(path: string): Promise<boolean>;
  getPublicUrl(path: string): string;
}
