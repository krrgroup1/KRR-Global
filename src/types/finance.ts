export type FeeFrequency = 'one_time' | 'annual' | 'termly' | 'monthly';

export interface FeeItemConfig {
  id: string;
  name: string; // e.g. 'Tuition', 'STEM Lab Fee', 'Uniform & Books', 'Boarding Fee'
  code: string;
  frequency: FeeFrequency;
  defaultAmount: number;
  currency: string;
  isOptional: boolean;
  applicableClassLevelIds: string[]; // empty means all classes
}

export interface FeeStructureConfig {
  id: string;
  schoolId: string;
  academicYearId: string;
  name: string;
  items: FeeItemConfig[];
  paymentRules: {
    currency: string;
    allowInstallments: boolean;
    maxInstallments: number;
    lateFeePercentage: number;
    gracePeriodDays: number;
    earlyPaymentDiscountPercentage: number;
  };
}

export interface StudentInvoiceItem {
  feeItemId: string;
  name: string;
  amount: number;
  discount: number;
  netAmount: number;
}

export interface StudentInvoice {
  id: string;
  schoolId: string;
  invoiceNumber: string;
  studentId: string;
  academicYearId: string;
  termId?: string;
  issueDate: string;
  dueDate: string;
  items: StudentInvoiceItem[];
  subtotal: number;
  discountTotal: number;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  currency: string;
  status: 'draft' | 'issued' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled';
  createdAt: string;
}

export interface PaymentTransaction {
  id: string;
  schoolId: string;
  invoiceId: string;
  studentId: string;
  receiptNumber: string;
  amount: number;
  currency: string;
  paymentMethod: 'cash' | 'bank_transfer' | 'credit_card' | 'mobile_money' | 'online_portal';
  paymentGateway?: 'stripe' | 'flutterwave' | 'paystack' | 'manual';
  gatewayTransactionRef?: string;
  paymentDate: string;
  notes?: string;
  recordedByUserId: string;
  status: 'completed' | 'pending' | 'failed' | 'refunded';
}
