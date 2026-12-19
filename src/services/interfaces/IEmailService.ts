export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text?: string;
  cc?: string[];
  replyTo?: string;
  attachments?: { filename: string; contentUrl: string }[];
}

export interface EmailSendResult {
  success: boolean;
  messageId: string;
  deliveredAt?: string;
  error?: string;
}

export interface IEmailService {
  providerName: string;
  getProviderName(): string;
  sendEmail(payload: EmailPayload): Promise<EmailSendResult>;
}
