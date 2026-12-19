export interface PaymentInitPayload {
  amount: number;
  currency: string;
  invoiceId: string;
  customerEmail: string;
  customerName?: string;
  callbackUrl?: string;
}

export interface PaymentInitResult {
  checkoutUrl: string;
  reference: string;
  providerTransactionId?: string;
}

export interface PaymentVerifyResult {
  success: boolean;
  amount: number;
  currency?: string;
  status: 'succeeded' | 'pending' | 'failed';
  reference: string;
  paidAt?: string;
}

export interface IPaymentService {
  providerName: string;
  getProviderName(): string;
  initializePayment(payload: PaymentInitPayload): Promise<PaymentInitResult>;
  verifyPayment(reference: string): Promise<PaymentVerifyResult>;
  createPaymentIntent?(payload: PaymentInitPayload): Promise<{ transactionReference: string; checkoutUrl?: string }>;
}
