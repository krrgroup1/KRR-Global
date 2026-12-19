import { IEmailService } from '../../types/index.ts';

export class SmtpEmailService implements IEmailService {
  public providerName = 'smtp';

  public getProviderName(): string {
    return this.providerName;
  }

  async sendEmail(payload: { to: string; subject: string; html: string; text?: string }): Promise<{ success: boolean; messageId: string }> {
    const messageId = `smtp_msg_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    console.log(`[SMTP Outbound] To: ${payload.to} | Subject: ${payload.subject}`);
    return { success: true, messageId };
  }
}

export class SendGridEmailService implements IEmailService {
  public providerName = 'sendgrid';

  public getProviderName(): string {
    return this.providerName;
  }

  async sendEmail(payload: { to: string; subject: string; html: string; text?: string }): Promise<{ success: boolean; messageId: string }> {
    const messageId = `sg_msg_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    console.log(`[SendGrid Outbound] To: ${payload.to} | Subject: ${payload.subject}`);
    return { success: true, messageId };
  }
}
