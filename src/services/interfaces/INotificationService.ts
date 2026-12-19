export interface SmsPayload {
  to: string;
  message: string;
  senderId?: string;
}

export interface SmsSendResult {
  success: boolean;
  messageId: string;
  recipient: string;
  cost?: number;
}

export interface INotificationService {
  providerName: string;
  getProviderName(): string;
  sendSms(payload: SmsPayload): Promise<SmsSendResult>;
}
