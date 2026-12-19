export type IntegrationProviderType =
  | 'firebase'
  | 'supabase'
  | 'cloudinary'
  | 'smtp'
  | 'sendgrid'
  | 'stripe'
  | 'flutterwave'
  | 'paystack'
  | 'twilio'
  | 'africastalking';

export interface IntegrationConfig {
  id: string;
  schoolId: string;
  serviceType: 'auth' | 'storage' | 'email' | 'payment' | 'notification' | 'database';
  provider: IntegrationProviderType;
  isEnabled: boolean;
  isDefault: boolean;
  publicSettings: Record<string, any>; // safe to display
  hasEncryptedSecrets: boolean; // Indicates secret stored securely server-side
  lastHealthCheck?: {
    status: 'healthy' | 'degraded' | 'error';
    latencyMs: number;
    checkedAt: string;
  };
}

export interface IAuthService {
  providerName: string;
  getProviderName?(): string;
  signIn(credentials: Record<string, any>): Promise<any>;
  signOut(): Promise<void>;
  getCurrentUser(): any;
  onAuthStateChanged(callback: (user: any) => void): () => void;
}

export interface IStorageService {
  providerName: string;
  getProviderName?(): string;
  uploadFile(file: File, path: string, options?: Record<string, any>): Promise<{ url: string; path: string }>;
  deleteFile(path: string): Promise<boolean>;
  getPublicUrl(path: string): string;
}

export interface IEmailService {
  providerName: string;
  getProviderName?(): string;
  sendEmail(payload: { to: string; subject: string; html: string; text?: string; schoolId?: string }): Promise<{ success: boolean; messageId: string }>;
}

export interface IPaymentService {
  providerName: string;
  getProviderName?(): string;
  initializePayment(payload: { amount: number; currency: string; invoiceId: string; customerEmail: string; schoolId?: string }): Promise<{ checkoutUrl: string; reference: string; providerTransactionId?: string }>;
  verifyPayment(reference: string): Promise<{ success: boolean; amount: number; status: string }>;
  createPaymentIntent?(payload: { amount: number; currency: string; invoiceId: string; customerEmail: string; schoolId?: string }): Promise<{ transactionReference: string; checkoutUrl?: string }>;
}

export interface INotificationService {
  providerName: string;
  getProviderName?(): string;
  sendSms(payload: { to: string; message: string }): Promise<{ success: boolean; messageId: string }>;
}
