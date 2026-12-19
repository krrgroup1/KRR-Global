import {
  IPaymentService,
  PaymentInitPayload,
  PaymentInitResult,
  PaymentVerifyResult,
  INotificationService,
  SmsPayload,
  SmsSendResult,
} from '../interfaces/index.ts';

export class StripePaymentService implements IPaymentService {
  public providerName = 'stripe';

  public getProviderName(): string {
    return this.providerName;
  }

  async initializePayment(payload: PaymentInitPayload): Promise<PaymentInitResult> {
    const reference = `cs_test_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    return {
      checkoutUrl: `https://checkout.stripe.com/pay/${reference}`,
      reference,
      providerTransactionId: `txn_${reference}`,
    };
  }

  async createPaymentIntent(payload: PaymentInitPayload): Promise<{ transactionReference: string; checkoutUrl?: string }> {
    const res = await this.initializePayment(payload);
    return {
      transactionReference: res.reference,
      checkoutUrl: res.checkoutUrl,
    };
  }

  async verifyPayment(reference: string): Promise<PaymentVerifyResult> {
    return {
      success: true,
      amount: 1500,
      currency: 'USD',
      status: 'succeeded',
      reference,
      paidAt: new Date().toISOString(),
    };
  }
}

export class FlutterwavePaymentService implements IPaymentService {
  public providerName = 'flutterwave';

  public getProviderName(): string {
    return this.providerName;
  }

  async initializePayment(payload: PaymentInitPayload): Promise<PaymentInitResult> {
    const reference = `flw_tx_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    return {
      checkoutUrl: `https://checkout.flutterwave.com/v3/hosted/pay/${reference}`,
      reference,
      providerTransactionId: `flw_${reference}`,
    };
  }

  async createPaymentIntent(payload: PaymentInitPayload): Promise<{ transactionReference: string; checkoutUrl?: string }> {
    const res = await this.initializePayment(payload);
    return {
      transactionReference: res.reference,
      checkoutUrl: res.checkoutUrl,
    };
  }

  async verifyPayment(reference: string): Promise<PaymentVerifyResult> {
    return {
      success: true,
      amount: 1500,
      currency: 'USD',
      status: 'succeeded',
      reference,
      paidAt: new Date().toISOString(),
    };
  }
}

export class TwilioNotificationService implements INotificationService {
  public providerName = 'twilio';

  public getProviderName(): string {
    return this.providerName;
  }

  async sendSms(payload: SmsPayload): Promise<SmsSendResult> {
    const messageId = `sms_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    console.log(`[Twilio SMS] To: ${payload.to} | Length: ${payload.message.length}`);
    return {
      success: true,
      messageId,
      recipient: payload.to,
    };
  }
}
