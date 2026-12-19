export type TemplateType =
  | 'report_card'
  | 'transcript'
  | 'student_id_card'
  | 'fee_invoice'
  | 'fee_receipt'
  | 'admission_letter'
  | 'transfer_certificate'
  | 'email_notification'
  | 'sms_notification';

export interface TemplateToken {
  token: string; // e.g. '{{student.firstName}}'
  label: string;
  description: string;
  category: 'student' | 'guardian' | 'academic' | 'finance' | 'school' | 'system';
}

export interface DocumentLayoutConfig {
  paperSize: 'A4' | 'Letter' | 'ID_Card';
  orientation: 'portrait' | 'landscape';
  showSchoolHeader: boolean;
  showSchoolLogo: boolean;
  showSchoolMotto: boolean;
  showWatermark: boolean;
  headerLayout: 'classic_centered' | 'modern_split' | 'minimal';
  primaryColorOverride?: string;
  customCss?: string;
}

export interface DocumentTemplate {
  id: string;
  schoolId: string;
  type: TemplateType;
  name: string;
  version: number;
  layout: DocumentLayoutConfig;
  subjectTableColumns: ('code' | 'name' | 'coefficient' | 'ca_score' | 'exam_score' | 'total' | 'grade' | 'gpa' | 'remarks')[];
  headerContentHtml: string;
  bodyContentHtml: string;
  footerContentHtml: string;
  signatureBlocks: {
    title: string; // e.g. 'Class Teacher', 'Principal'
    signatoryName?: string;
    showSignatureLine: boolean;
  }[];
  isActive: boolean;
  updatedAt: string;
}

export interface MessageTemplate {
  id: string;
  schoolId: string;
  name: string;
  channel: 'email' | 'sms' | 'in_app';
  triggerEvent: string; // e.g. 'on_grade_published', 'on_fee_overdue', 'on_admission_accepted'
  subject?: string;
  body: string;
  isActive: boolean;
}
