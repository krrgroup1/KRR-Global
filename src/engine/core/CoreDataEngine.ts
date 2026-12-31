import {
  SchoolProfile,
  SchoolConfiguration,
  AcademicYear,
  AcademicTerm,
  ClassLevel,
  ClassSection,
  Subject,
  EducationLevel,
  Department,
  Stream,
  StudentProfile,
  StudentSubjectResult,
  StudentInvoice,
  PaymentTransaction,
  FeeStructureConfig,
  WorkflowDefinition,
  WorkflowInstance,
  DocumentTemplate,
  MessageTemplate,
  UserProfile,
} from '../../types/index.ts';
import { AuditLogger } from '../../services/integrations/auditService.ts';
import { CurriculumPreset } from '../academic/academicPresets.ts';

// Initial Starter Schools
export const INITIAL_SCHOOLS: SchoolProfile[] = [];

// Initial School Configurations
export const INITIAL_CONFIGS: Record<string, SchoolConfiguration> = {};

export const INITIAL_WORKFLOWS: WorkflowDefinition[] = [
  {
    id: 'wf_admissions_oakridge',
    schoolId: 'sch_oakridge',
    type: 'admissions',
    name: 'Standard Admissions Pipeline',
    description: 'Multi-stage candidate verification, entrance exam, and enrollment',
    isActive: true,
    states: [
      { id: 'st_submitted', name: 'Application Submitted', color: '#3b82f6', isInitial: true, allowedRolesToView: ['*'] },
      { id: 'st_review', name: 'Document Review', color: '#6366f1', allowedRolesToView: ['registrar', 'school_admin', 'principal'] },
      { id: 'st_entrance_exam', name: 'Entrance Testing', color: '#8b5cf6', allowedRolesToView: ['teacher', 'registrar'] },
      { id: 'st_interview', name: 'Principal Interview', color: '#ec4899', allowedRolesToView: ['principal', 'school_admin'] },
      { id: 'st_offered', name: 'Admission Offered', color: '#10b981', allowedRolesToView: ['*'] },
      { id: 'st_enrolled', name: 'Enrolled & Paid', color: '#059669', isFinal: true, allowedRolesToView: ['*'] },
      { id: 'st_rejected', name: 'Rejected / Withdrawn', color: '#ef4444', isFinal: true, allowedRolesToView: ['*'] },
    ],
    transitions: [
      { id: 'tr_1', name: 'Accept for Review', fromStateId: 'st_submitted', toStateId: 'st_review', requiredRole: ['registrar', 'school_admin'] },
      { id: 'tr_2', name: 'Schedule Entrance Test', fromStateId: 'st_review', toStateId: 'st_entrance_exam', requiredRole: ['registrar'] },
      { id: 'tr_3', name: 'Invite to Interview', fromStateId: 'st_entrance_exam', toStateId: 'st_interview', requiredRole: ['principal', 'registrar'] },
      { id: 'tr_4', name: 'Issue Offer of Admission', fromStateId: 'st_interview', toStateId: 'st_offered', requiredRole: ['principal', 'school_admin'], automatedActions: { sendNotification: true, notificationTemplateId: 'tmpl_admission_offer' } },
      { id: 'tr_5', name: 'Confirm Fee Payment & Enroll', fromStateId: 'st_offered', toStateId: 'st_enrolled', requiredRole: ['accountant', 'school_admin'], automatedActions: { updateRecordStatus: 'active' } },
      { id: 'tr_6', name: 'Decline Application', fromStateId: 'st_review', toStateId: 'st_rejected', requiredRole: ['principal', 'school_admin'], requiresComment: true },
    ],
    updatedAt: '2025-01-01T00:00:00Z',
  },
  {
    id: 'wf_grades_oakridge',
    schoolId: 'sch_oakridge',
    type: 'grade_approval',
    name: 'Term Examination & Grade Publishing Workflow',
    description: 'Teacher grade entry -> Dept Head review -> Principal sign-off -> Report Card Release',
    isActive: true,
    states: [
      { id: 'st_draft', name: 'Teacher Draft', color: '#94a3b8', isInitial: true, allowedRolesToView: ['teacher', 'school_admin'] },
      { id: 'st_dept_review', name: 'Dept Head Review', color: '#38bdf8', allowedRolesToView: ['teacher', 'principal', 'school_admin'] },
      { id: 'st_principal_approval', name: 'Principal Sanction', color: '#a855f7', allowedRolesToView: ['principal', 'school_admin'] },
      { id: 'st_published', name: 'Published to Parents', color: '#16a34a', isFinal: true, allowedRolesToView: ['*'] },
    ],
    transitions: [
      { id: 'tr_g1', name: 'Submit Marks for Verification', fromStateId: 'st_draft', toStateId: 'st_dept_review', requiredRole: ['teacher', 'school_admin'] },
      { id: 'tr_g2', name: 'Approve & Forward to Principal', fromStateId: 'st_dept_review', toStateId: 'st_principal_approval', requiredRole: ['teacher', 'principal', 'school_admin'] },
      { id: 'tr_g3', name: 'Sign & Publish Report Cards', fromStateId: 'st_principal_approval', toStateId: 'st_published', requiredRole: ['principal', 'school_admin'], automatedActions: { sendNotification: true, updateRecordStatus: 'published' } },
      { id: 'tr_g4', name: 'Send Back for Correction', fromStateId: 'st_dept_review', toStateId: 'st_draft', requiredRole: ['teacher', 'principal'], requiresComment: true },
    ],
    updatedAt: '2025-01-01T00:00:00Z',
  },
];

// Initial Document Templates
export const INITIAL_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'tmpl_report_card_oakridge',
    schoolId: 'sch_oakridge',
    type: 'report_card',
    name: 'Official Term Report Card & Academic Transcript',
    version: 1,
    layout: {
      paperSize: 'A4',
      orientation: 'portrait',
      showSchoolHeader: true,
      showSchoolLogo: true,
      showSchoolMotto: true,
      showWatermark: true,
      headerLayout: 'modern_split',
    },
    subjectTableColumns: ['code', 'name', 'coefficient', 'ca_score', 'exam_score', 'total', 'grade', 'gpa', 'remarks'],
    headerContentHtml: `
      <div style="text-align: center; border-bottom: 2px solid var(--school-primary); padding-bottom: 12px; margin-bottom: 16px;">
        <h1 style="font-size: 24px; color: var(--school-primary); margin: 0;">{{school.name}}</h1>
        <p style="font-style: italic; color: #64748b; margin: 4px 0 8px 0;">"{{school.motto}}"</p>
        <p style="font-size: 12px; color: #475569; margin: 0;">{{school.address}} | Tel: {{school.phone}} | Email: {{school.email}}</p>
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; background: #f8fafc; padding: 12px; border-radius: 6px; margin-bottom: 16px; font-size: 14px;">
        <div><strong>Student Name:</strong> {{student.fullName}}</div>
        <div><strong>Admission No:</strong> {{student.admissionNumber}}</div>
        <div><strong>Class:</strong> {{student.class}}</div>
        <div><strong>Academic Term:</strong> {{academic.term}} ({{academic.year}})</div>
      </div>
    `,
    bodyContentHtml: `
      <div style="margin-top: 16px;">
        <h3 style="font-size: 16px; color: var(--school-primary); border-bottom: 1px solid #cbd5e1; padding-bottom: 6px;">Subject Performance Record</h3>
        <!-- Subject Table is dynamically injected here by TemplateEngine -->
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; background: #f1f5f9; padding: 12px; border-radius: 6px; margin-top: 16px; text-align: center; font-size: 14px;">
        <div><span style="color: #64748b; font-size: 12px;">Weighted Average</span><br><strong style="font-size: 18px; color: var(--school-primary);">{{summary.average}}</strong></div>
        <div><span style="color: #64748b; font-size: 12px;">Term GPA</span><br><strong style="font-size: 18px; color: #16a34a;">{{summary.gpa}}</strong></div>
        <div><span style="color: #64748b; font-size: 12px;">Class Rank</span><br><strong style="font-size: 18px; color: #d97706;">{{summary.rank}}</strong></div>
      </div>
    `,
    footerContentHtml: `
      <div style="margin-top: 24px; font-size: 13px; color: #475569; border-top: 1px dashed #cbd5e1; padding-top: 16px;">
        <p><strong>Conduct & Behavioral Evaluation:</strong> {{summary.conduct}}</p>
        <p><strong>Principal's Remarks:</strong> Commendable dedication and exemplary academic integrity demonstrated across all STEM and Humanities disciplines.</p>
      </div>
    `,
    signatureBlocks: [
      { title: 'Class Master / Tutor', signatoryName: 'Prof. Marcus Vance', showSignatureLine: true },
      { title: 'Head of School / Principal', signatoryName: 'Dr. Evelyn Vance, Ph.D.', showSignatureLine: true },
    ],
    isActive: true,
    updatedAt: '2025-01-01T00:00:00Z',
  },
  {
    id: 'tmpl_invoice_oakridge',
    schoolId: 'sch_oakridge',
    type: 'fee_invoice',
    name: 'Official Fee Schedule & Payment Invoice',
    version: 1,
    layout: {
      paperSize: 'A4',
      orientation: 'portrait',
      showSchoolHeader: true,
      showSchoolLogo: true,
      showSchoolMotto: false,
      showWatermark: false,
      headerLayout: 'modern_split',
    },
    subjectTableColumns: ['code', 'name', 'total'],
    headerContentHtml: `
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid var(--school-primary); padding-bottom: 12px;">
        <div>
          <h1 style="font-size: 22px; color: var(--school-primary); margin: 0;">{{school.name}}</h1>
          <p style="font-size: 12px; color: #64748b; margin: 4px 0 0 0;">{{school.address}} | {{school.email}}</p>
        </div>
        <div style="text-align: right;">
          <h2 style="font-size: 20px; color: #dc2626; margin: 0;">OFFICIAL INVOICE</h2>
          <p style="font-size: 13px; font-weight: bold; margin: 4px 0 0 0;">{{finance.invoiceNumber}}</p>
        </div>
      </div>
    `,
    bodyContentHtml: `
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 16px 0; font-size: 14px;">
        <div>
          <span style="color: #64748b;">BILLED TO:</span><br>
          <strong>{{student.fullName}}</strong><br>
          Admission ID: {{student.admissionNumber}}<br>
          Class: {{student.class}}
        </div>
        <div style="text-align: right;">
          <span style="color: #64748b;">DETAILS:</span><br>
          Date: {{system.currentDate}}<br>
          Academic Period: {{academic.term}} ({{academic.year}})
        </div>
      </div>
    `,
    footerContentHtml: `
      <div style="margin-top: 24px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px; font-size: 14px;">
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <span>Total Assessed Tuition & Fees:</span>
          <strong>{{finance.totalAmount}}</strong>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px; color: #16a34a;">
          <span>Payments Credited:</span>
          <strong>- {{finance.paidAmount}}</strong>
        </div>
        <div style="display: flex; justify-content: space-between; border-top: 2px solid #cbd5e1; padding-top: 6px; font-size: 16px; color: var(--school-primary);">
          <span><strong>Total Amount Due:</strong></span>
          <span><strong>{{finance.balanceAmount}}</strong></span>
        </div>
      </div>
    `,
    signatureBlocks: [
      { title: 'Bursar / Financial Officer', signatoryName: 'Sarah Jenkins, CPA', showSignatureLine: true },
    ],
    isActive: true,
    updatedAt: '2025-01-01T00:00:00Z',
  },
];

// Initial Message Templates
export const INITIAL_MESSAGE_TEMPLATES: MessageTemplate[] = [
  {
    id: 'msg_grade_published',
    schoolId: 'sch_oakridge',
    name: 'Report Card Release Notification',
    channel: 'email',
    triggerEvent: 'on_grade_published',
    subject: 'Academic Performance Report Released for {{student.fullName}} - {{academic.term}}',
    body: 'Dear Guardian,\n\nThe official academic report card for {{student.fullName}} ({{student.class}}) has been signed and published by {{school.name}}.\n\nTerm Average: {{summary.average}}\nTerm GPA: {{summary.gpa}}\nClass Rank: {{summary.rank}}\n\nYou can log in to the parent portal to download the certified transcript.\n\nWarm regards,\n{{school.name}} Academic Directorate',
    isActive: true,
  },
  {
    id: 'msg_fee_reminder',
    schoolId: 'sch_oakridge',
    name: 'Fee Due Reminder SMS',
    channel: 'sms',
    triggerEvent: 'on_fee_overdue',
    body: '{{school.name}} Reminder: Invoice {{finance.invoiceNumber}} for {{student.fullName}} has an outstanding balance of {{finance.balanceAmount}}. Kindly settle via the portal.',
    isActive: true,
  },
];

// Core Data Engine Store
export class CoreDataEngine {
  private static instance: CoreDataEngine;

  private schools: Map<string, SchoolProfile> = new Map();
  private configurations: Map<string, SchoolConfiguration> = new Map();
  private workflows: Map<string, WorkflowDefinition[]> = new Map();
  private templates: Map<string, DocumentTemplate[]> = new Map();
  private messageTemplates: Map<string, MessageTemplate[]> = new Map();

  // Academic Structure
  private educationLevels: Map<string, EducationLevel[]> = new Map();
  private departments: Map<string, Department[]> = new Map();
  private streams: Map<string, Stream[]> = new Map();
  private academicYears: Map<string, AcademicYear[]> = new Map();
  private academicTerms: Map<string, AcademicTerm[]> = new Map();
  private classLevels: Map<string, ClassLevel[]> = new Map();
  private classSections: Map<string, ClassSection[]> = new Map();
  private subjects: Map<string, Subject[]> = new Map();

  // Data records
  private students: Map<string, StudentProfile[]> = new Map();
  private results: Map<string, StudentSubjectResult[]> = new Map();
  private invoices: Map<string, StudentInvoice[]> = new Map();
  private payments: Map<string, PaymentTransaction[]> = new Map();

  private constructor() {
    this.seedInitialData();
  }

  public static getInstance(): CoreDataEngine {
    if (!CoreDataEngine.instance) {
      CoreDataEngine.instance = new CoreDataEngine();
    }
    return CoreDataEngine.instance;
  }

  private seedInitialData() {
    // No default demo schools, students, results, or invoices are seeded.
    // Real tenant schools and their records are loaded exclusively from the live database.
    INITIAL_SCHOOLS.forEach((school) => {
      this.schools.set(school.id, school);
    });
    Object.entries(INITIAL_CONFIGS).forEach(([schoolId, config]) => {
      this.configurations.set(schoolId, config);
    });
  }

  // --- Getters & Scoped Queries (Strict Tenant Isolation) ---
  public getSchools(): SchoolProfile[] {
    return Array.from(this.schools.values());
  }

  public getSchool(schoolId: string): SchoolProfile | undefined {
    return this.schools.get(schoolId);
  }

  public getConfiguration(schoolId: string): SchoolConfiguration | undefined {
    return this.configurations.get(schoolId);
  }

  public getEducationLevels(schoolId: string): EducationLevel[] {
    return this.educationLevels.get(schoolId) || [];
  }

  public getDepartments(schoolId: string): Department[] {
    return this.departments.get(schoolId) || [];
  }

  public getStreams(schoolId: string): Stream[] {
    return this.streams.get(schoolId) || [];
  }

  public getAcademicYears(schoolId: string): AcademicYear[] {
    return this.academicYears.get(schoolId) || [];
  }

  public getAcademicTerms(schoolId: string): AcademicTerm[] {
    return this.academicTerms.get(schoolId) || [];
  }

  public getClassLevels(schoolId: string): ClassLevel[] {
    return this.classLevels.get(schoolId) || [];
  }

  public getClassSections(schoolId: string): ClassSection[] {
    return this.classSections.get(schoolId) || [];
  }

  public getSubjects(schoolId: string): Subject[] {
    return this.subjects.get(schoolId) || [];
  }

  public getStudents(schoolId: string): StudentProfile[] {
    return this.students.get(schoolId) || [];
  }

  public getStudentResults(schoolId: string, studentId: string): StudentSubjectResult[] {
    const list = this.results.get(schoolId) || [];
    return list.filter((r) => r.studentId === studentId);
  }

  public getInvoices(schoolId: string): StudentInvoice[] {
    return this.invoices.get(schoolId) || [];
  }

  public getWorkflows(schoolId: string): WorkflowDefinition[] {
    return this.workflows.get(schoolId) || [];
  }

  public getTemplates(schoolId: string): DocumentTemplate[] {
    return this.templates.get(schoolId) || [];
  }

  public getMessageTemplates(schoolId: string): MessageTemplate[] {
    return this.messageTemplates.get(schoolId) || [];
  }

  public getFeeStructures(schoolId: string): FeeStructureConfig[] {
    const config = this.configurations.get(schoolId);
    return [];
  }

  // --- Mutation Engine with Audit Logging ---
  public updateSchoolBranding(
    schoolId: string,
    brandingUpdate: Partial<SchoolProfile>,
    actor?: UserProfile
  ): SchoolProfile {
    const existing = this.schools.get(schoolId);
    if (!existing) throw new Error(`School with ID ${schoolId} not found`);

    const updated: SchoolProfile = {
      ...existing,
      ...brandingUpdate,
      updatedAt: new Date().toISOString(),
    };

    this.schools.set(schoolId, updated);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'CONFIG_CHANGE',
      entityType: 'school_config',
      entityId: schoolId,
      actor: actor
        ? {
            userId: actor.id,
            email: actor.email,
            displayName: actor.displayName,
            role: actor.role,
          }
        : {
            userId: 'usr_sys_01',
            email: 'system@master.edu',
            displayName: 'System Administrator',
            role: 'super_admin',
          },
      details: `Updated school branding for ${updated.name}`,
      previousState: existing,
      newState: updated,
    });

    return updated;
  }

  public updateConfiguration(
    schoolId: string,
    configUpdate: Partial<SchoolConfiguration>,
    actor?: UserProfile
  ): SchoolConfiguration {
    const existing = this.configurations.get(schoolId);
    if (!existing) throw new Error(`Configuration for ${schoolId} not found`);

    const updated: SchoolConfiguration = {
      ...existing,
      ...configUpdate,
      version: existing.version + 1,
      updatedAt: new Date().toISOString(),
    };

    this.configurations.set(schoolId, updated);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'CONFIG_CHANGE',
      entityType: 'school_config',
      entityId: schoolId,
      actor: actor
        ? {
            userId: actor.id,
            email: actor.email,
            displayName: actor.displayName,
            role: actor.role,
          }
        : {
            userId: 'usr_sys_01',
            email: 'system@master.edu',
            displayName: 'System Administrator',
            role: 'super_admin',
          },
      details: `Updated configuration (Version ${updated.version})`,
      previousState: existing,
      newState: updated,
    });

    return updated;
  }

  public createSchool(newSchool: SchoolProfile, actor?: UserProfile): SchoolProfile {
    this.schools.set(newSchool.id, newSchool);

    // Bootstrap baseline configuration for new school
    const baseConfig: SchoolConfiguration = {
      schoolId: newSchool.id,
      version: 1,
      modules: {
        authentication: true,
        school_management: true,
        users: true,
        students: true,
        guardians: true,
        teachers: true,
        classes: true,
        subjects: true,
        academic_years: true,
        terms: true,
        permissions: true,
        settings: true,
        audit: true,
        admissions: true,
        attendance: true,
        examinations: true,
        results: true,
        finance: true,
        library: false,
        transport: false,
        hostel: false,
        inventory: false,
        discipline: true,
        assignments: true,
        communication: true,
        payroll: false,
      },
      academicRules: {
        schoolId: newSchool.id,
        activeGradingScaleId: 'scale_standard',
        gradingScales: [
          {
            id: 'scale_standard',
            name: 'Standard Letter Grade (A-F)',
            type: 'gpa_4',
            passPercentage: 50,
            grades: [
              { letter: 'A', minPercentage: 80, maxPercentage: 100, gpaPoint: 4.0, remarks: 'Excellent', color: '#16a34a' },
              { letter: 'B', minPercentage: 70, maxPercentage: 79, gpaPoint: 3.0, remarks: 'Very Good', color: '#2563eb' },
              { letter: 'C', minPercentage: 60, maxPercentage: 69, gpaPoint: 2.0, remarks: 'Good', color: '#f59e0b' },
              { letter: 'D', minPercentage: 50, maxPercentage: 59, gpaPoint: 1.0, remarks: 'Pass', color: '#ea580c' },
              { letter: 'F', minPercentage: 0, maxPercentage: 49, gpaPoint: 0.0, remarks: 'Fail', color: '#dc2626' },
            ],
          },
        ],
        assessmentWeights: [
          { id: 'w_ca', name: 'Continuous Assessment', weightPercentage: 40 },
          { id: 'w_exam', name: 'End of Term Exam', weightPercentage: 60 },
        ],
        coefficientVersions: [],
        rankingAlgorithm: 'weighted_average',
        promotionRule: {
          minimumOverallAverage: 50,
          maximumFailedSubjects: 2,
          mandatoryPassSubjectIds: [],
        },
      },
      customFields: [],
      updatedAt: new Date().toISOString(),
    };
    this.configurations.set(newSchool.id, baseConfig);

    // Bootstrap baseline templates
    const baseTemplates: DocumentTemplate[] = [
      {
        id: `tmpl_rc_${newSchool.id}`,
        schoolId: newSchool.id,
        type: 'report_card',
        name: 'Standard Term Report Card',
        version: 1,
        layout: {
          paperSize: 'A4',
          orientation: 'portrait',
          showSchoolHeader: true,
          showSchoolLogo: true,
          showSchoolMotto: true,
          showWatermark: true,
          headerLayout: 'classic_centered',
        },
        subjectTableColumns: ['code', 'name', 'coefficient', 'total', 'grade', 'remarks'],
        headerContentHtml: `
          <div style="text-align: center; border-bottom: 2px solid var(--school-primary); padding-bottom: 8px;">
            <h1 style="color: var(--school-primary); font-size: 22px;">{{school.name}}</h1>
            <p style="color: #64748b; font-style: italic;">"{{school.motto}}"</p>
          </div>
        `,
        bodyContentHtml: `
          <div style="margin-top: 16px;">
            <h3>Performance Summary for {{student.fullName}} ({{student.class}})</h3>
          </div>
        `,
        footerContentHtml: `
          <div style="margin-top: 20px; font-size: 12px; color: #64748b;">
            <p>Generated on {{system.currentDate}}</p>
          </div>
        `,
        signatureBlocks: [{ title: 'Principal', showSignatureLine: true }],
        isActive: true,
        updatedAt: new Date().toISOString(),
      },
    ];
    this.templates.set(newSchool.id, baseTemplates);

    AuditLogger.getInstance().log({
      schoolId: newSchool.id,
      action: 'CREATE',
      entityType: 'school_config',
      entityId: newSchool.id,
      actor: {
        userId: actor.id,
        email: actor.email,
        displayName: actor.displayName,
        role: actor.role,
      },
      details: `Created new school tenant: ${newSchool.name} (${newSchool.tenantCode})`,
      newState: newSchool,
    });

    return newSchool;
  }

  // --- ACADEMIC STRUCTURE ENGINE MUTATIONS ---

  // 1. Education Levels
  public createEducationLevel(
    schoolId: string,
    level: Omit<EducationLevel, 'id' | 'schoolId'>,
    actor?: UserProfile
  ): EducationLevel {
    const list = this.educationLevels.get(schoolId) || [];
    const newLevel: EducationLevel = {
      ...level,
      id: `ed_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      schoolId,
    };
    this.educationLevels.set(schoolId, [...list, newLevel]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'CREATE',
      entityType: 'academic_structure',
      entityId: newLevel.id,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Created education level: ${newLevel.name} (${newLevel.code})`,
      newState: newLevel,
    });
    return newLevel;
  }

  public updateEducationLevel(
    schoolId: string,
    levelId: string,
    updates: Partial<EducationLevel>,
    actor?: UserProfile
  ): EducationLevel {
    const list = this.educationLevels.get(schoolId) || [];
    const index = list.findIndex((l) => l.id === levelId);
    if (index === -1) throw new Error(`Education level ${levelId} not found`);
    const previous = list[index];
    const updated = { ...previous, ...updates };
    list[index] = updated;
    this.educationLevels.set(schoolId, [...list]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'UPDATE',
      entityType: 'academic_structure',
      entityId: levelId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Updated education level: ${updated.name}`,
      previousState: previous,
      newState: updated,
    });
    return updated;
  }

  public deleteEducationLevel(schoolId: string, levelId: string, actor?: UserProfile): boolean {
    const list = this.educationLevels.get(schoolId) || [];
    const toDelete = list.find((l) => l.id === levelId);
    if (!toDelete) return false;
    this.educationLevels.set(schoolId, list.filter((l) => l.id !== levelId));

    AuditLogger.getInstance().log({
      schoolId,
      action: 'DELETE',
      entityType: 'academic_structure',
      entityId: levelId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Deleted education level: ${toDelete.name}`,
      previousState: toDelete,
    });
    return true;
  }

  public reorderEducationLevels(schoolId: string, orderedIds: string[], actor?: UserProfile): EducationLevel[] {
    const list = this.educationLevels.get(schoolId) || [];
    const reordered = orderedIds
      .map((id, idx) => {
        const item = list.find((l) => l.id === id);
        return item ? { ...item, sequenceOrder: idx + 1 } : null;
      })
      .filter((l): l is EducationLevel => l !== null);

    this.educationLevels.set(schoolId, reordered);
    return reordered;
  }

  // 2. Departments
  public createDepartment(
    schoolId: string,
    department: Omit<Department, 'id' | 'schoolId'>,
    actor?: UserProfile
  ): Department {
    const list = this.departments.get(schoolId) || [];
    const newDept: Department = {
      ...department,
      id: `dept_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      schoolId,
    };
    this.departments.set(schoolId, [...list, newDept]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'CREATE',
      entityType: 'academic_structure',
      entityId: newDept.id,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Created department: ${newDept.name} (${newDept.code})`,
      newState: newDept,
    });
    return newDept;
  }

  public updateDepartment(
    schoolId: string,
    deptId: string,
    updates: Partial<Department>,
    actor?: UserProfile
  ): Department {
    const list = this.departments.get(schoolId) || [];
    const index = list.findIndex((d) => d.id === deptId);
    if (index === -1) throw new Error(`Department ${deptId} not found`);
    const previous = list[index];
    const updated = { ...previous, ...updates };
    list[index] = updated;
    this.departments.set(schoolId, [...list]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'UPDATE',
      entityType: 'academic_structure',
      entityId: deptId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Updated department: ${updated.name}`,
      previousState: previous,
      newState: updated,
    });
    return updated;
  }

  public deleteDepartment(schoolId: string, deptId: string, actor?: UserProfile): boolean {
    const list = this.departments.get(schoolId) || [];
    const toDelete = list.find((d) => d.id === deptId);
    if (!toDelete) return false;
    this.departments.set(schoolId, list.filter((d) => d.id !== deptId));

    AuditLogger.getInstance().log({
      schoolId,
      action: 'DELETE',
      entityType: 'academic_structure',
      entityId: deptId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Deleted department: ${toDelete.name}`,
      previousState: toDelete,
    });
    return true;
  }

  // 3. Streams
  public createStream(
    schoolId: string,
    stream: Omit<Stream, 'id' | 'schoolId'>,
    actor?: UserProfile
  ): Stream {
    const list = this.streams.get(schoolId) || [];
    const newStream: Stream = {
      ...stream,
      id: `str_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      schoolId,
    };
    this.streams.set(schoolId, [...list, newStream]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'CREATE',
      entityType: 'academic_structure',
      entityId: newStream.id,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Created stream/track: ${newStream.name} (${newStream.code})`,
      newState: newStream,
    });
    return newStream;
  }

  public updateStream(
    schoolId: string,
    streamId: string,
    updates: Partial<Stream>,
    actor?: UserProfile
  ): Stream {
    const list = this.streams.get(schoolId) || [];
    const index = list.findIndex((s) => s.id === streamId);
    if (index === -1) throw new Error(`Stream ${streamId} not found`);
    const previous = list[index];
    const updated = { ...previous, ...updates };
    list[index] = updated;
    this.streams.set(schoolId, [...list]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'UPDATE',
      entityType: 'academic_structure',
      entityId: streamId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Updated stream: ${updated.name}`,
      previousState: previous,
      newState: updated,
    });
    return updated;
  }

  public deleteStream(schoolId: string, streamId: string, actor?: UserProfile): boolean {
    const list = this.streams.get(schoolId) || [];
    const toDelete = list.find((s) => s.id === streamId);
    if (!toDelete) return false;
    this.streams.set(schoolId, list.filter((s) => s.id !== streamId));

    AuditLogger.getInstance().log({
      schoolId,
      action: 'DELETE',
      entityType: 'academic_structure',
      entityId: streamId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Deleted stream: ${toDelete.name}`,
      previousState: toDelete,
    });
    return true;
  }

  // 4. Class Levels
  public createClassLevel(
    schoolId: string,
    classLevel: Omit<ClassLevel, 'id' | 'schoolId'>,
    actor?: UserProfile
  ): ClassLevel {
    const list = this.classLevels.get(schoolId) || [];
    const newClass: ClassLevel = {
      ...classLevel,
      id: `lvl_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      schoolId,
    };
    this.classLevels.set(schoolId, [...list, newClass]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'CREATE',
      entityType: 'academic_structure',
      entityId: newClass.id,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Created class level: ${newClass.name}`,
      newState: newClass,
    });
    return newClass;
  }

  public updateClassLevel(
    schoolId: string,
    classLevelId: string,
    updates: Partial<ClassLevel>,
    actor?: UserProfile
  ): ClassLevel {
    const list = this.classLevels.get(schoolId) || [];
    const index = list.findIndex((c) => c.id === classLevelId);
    if (index === -1) throw new Error(`Class level ${classLevelId} not found`);
    const previous = list[index];
    const updated = { ...previous, ...updates };
    list[index] = updated;
    this.classLevels.set(schoolId, [...list]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'UPDATE',
      entityType: 'academic_structure',
      entityId: classLevelId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Updated class level: ${updated.name}`,
      previousState: previous,
      newState: updated,
    });
    return updated;
  }

  public deleteClassLevel(schoolId: string, classLevelId: string, actor?: UserProfile): boolean {
    const list = this.classLevels.get(schoolId) || [];
    const toDelete = list.find((c) => c.id === classLevelId);
    if (!toDelete) return false;
    this.classLevels.set(schoolId, list.filter((c) => c.id !== classLevelId));

    AuditLogger.getInstance().log({
      schoolId,
      action: 'DELETE',
      entityType: 'academic_structure',
      entityId: classLevelId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Deleted class level: ${toDelete.name}`,
      previousState: toDelete,
    });
    return true;
  }

  public reorderClassLevels(schoolId: string, orderedIds: string[], actor?: UserProfile): ClassLevel[] {
    const list = this.classLevels.get(schoolId) || [];
    const reordered: ClassLevel[] = [];
    orderedIds.forEach((id, idx) => {
      const item = list.find((c) => c.id === id);
      if (item) {
        reordered.push({ ...item, sequenceOrder: idx + 1, numericLevel: idx + 1 });
      }
    });

    this.classLevels.set(schoolId, reordered);
    return reordered;
  }

  // 5. Class Sections
  public createClassSection(
    schoolId: string,
    section: Omit<ClassSection, 'id' | 'schoolId'>,
    actor?: UserProfile
  ): ClassSection {
    const list = this.classSections.get(schoolId) || [];
    const newSection: ClassSection = {
      ...section,
      id: `sec_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      schoolId,
    };
    this.classSections.set(schoolId, [...list, newSection]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'CREATE',
      entityType: 'academic_structure',
      entityId: newSection.id,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Created class section: ${newSection.name} (${newSection.roomNumber || 'No Room'})`,
      newState: newSection,
    });
    return newSection;
  }

  public updateClassSection(
    schoolId: string,
    sectionId: string,
    updates: Partial<ClassSection>,
    actor?: UserProfile
  ): ClassSection {
    const list = this.classSections.get(schoolId) || [];
    const index = list.findIndex((s) => s.id === sectionId);
    if (index === -1) throw new Error(`Class section ${sectionId} not found`);
    const previous = list[index];
    const updated = { ...previous, ...updates };
    list[index] = updated;
    this.classSections.set(schoolId, [...list]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'UPDATE',
      entityType: 'academic_structure',
      entityId: sectionId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Updated class section: ${updated.name}`,
      previousState: previous,
      newState: updated,
    });
    return updated;
  }

  public deleteClassSection(schoolId: string, sectionId: string, actor?: UserProfile): boolean {
    const list = this.classSections.get(schoolId) || [];
    const toDelete = list.find((s) => s.id === sectionId);
    if (!toDelete) return false;
    this.classSections.set(schoolId, list.filter((s) => s.id !== sectionId));

    AuditLogger.getInstance().log({
      schoolId,
      action: 'DELETE',
      entityType: 'academic_structure',
      entityId: sectionId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Deleted class section: ${toDelete.name}`,
      previousState: toDelete,
    });
    return true;
  }

  // 6. Subjects
  public createSubject(
    schoolId: string,
    subject: Omit<Subject, 'id' | 'schoolId'>,
    actor?: UserProfile
  ): Subject {
    const list = this.subjects.get(schoolId) || [];
    const newSubject: Subject = {
      ...subject,
      id: `sub_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      schoolId,
    };
    this.subjects.set(schoolId, [...list, newSubject]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'CREATE',
      entityType: 'academic_structure',
      entityId: newSubject.id,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Created subject: ${newSubject.name} (${newSubject.code}) - Coeff: ${newSubject.defaultCoefficient}`,
      newState: newSubject,
    });
    return newSubject;
  }

  public updateSubject(
    schoolId: string,
    subjectId: string,
    updates: Partial<Subject>,
    actor?: UserProfile
  ): Subject {
    const list = this.subjects.get(schoolId) || [];
    const index = list.findIndex((s) => s.id === subjectId);
    if (index === -1) throw new Error(`Subject ${subjectId} not found`);
    const previous = list[index];
    const updated = { ...previous, ...updates };
    list[index] = updated;
    this.subjects.set(schoolId, [...list]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'UPDATE',
      entityType: 'academic_structure',
      entityId: subjectId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Updated subject: ${updated.name} (${updated.code})`,
      previousState: previous,
      newState: updated,
    });
    return updated;
  }

  public deleteSubject(schoolId: string, subjectId: string, actor?: UserProfile): boolean {
    const list = this.subjects.get(schoolId) || [];
    const toDelete = list.find((s) => s.id === subjectId);
    if (!toDelete) return false;
    this.subjects.set(schoolId, list.filter((s) => s.id !== subjectId));

    AuditLogger.getInstance().log({
      schoolId,
      action: 'DELETE',
      entityType: 'academic_structure',
      entityId: subjectId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Deleted subject: ${toDelete.name} (${toDelete.code})`,
      previousState: toDelete,
    });
    return true;
  }

  // 7. Academic Years
  public createAcademicYear(
    schoolId: string,
    year: Omit<AcademicYear, 'id' | 'schoolId'>,
    actor?: UserProfile
  ): AcademicYear {
    const list = this.academicYears.get(schoolId) || [];
    // If set as current, unset any existing current
    let updatedList = list;
    if (year.isCurrent) {
      updatedList = list.map((y) => ({ ...y, isCurrent: false }));
    }
    const newYear: AcademicYear = {
      ...year,
      id: `ay_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      schoolId,
    };
    this.academicYears.set(schoolId, [...updatedList, newYear]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'CREATE',
      entityType: 'academic_structure',
      entityId: newYear.id,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Created academic year: ${newYear.name}`,
      newState: newYear,
    });
    return newYear;
  }

  public updateAcademicYear(
    schoolId: string,
    yearId: string,
    updates: Partial<AcademicYear>,
    actor?: UserProfile
  ): AcademicYear {
    const list = this.academicYears.get(schoolId) || [];
    const index = list.findIndex((y) => y.id === yearId);
    if (index === -1) throw new Error(`Academic year ${yearId} not found`);
    const previous = list[index];

    let updatedList = list;
    if (updates.isCurrent) {
      updatedList = list.map((y) => (y.id === yearId ? y : { ...y, isCurrent: false }));
    }

    const updated = { ...previous, ...updates };
    const finalIndex = updatedList.findIndex((y) => y.id === yearId);
    updatedList[finalIndex] = updated;
    this.academicYears.set(schoolId, [...updatedList]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'UPDATE',
      entityType: 'academic_structure',
      entityId: yearId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Updated academic year: ${updated.name}`,
      previousState: previous,
      newState: updated,
    });
    return updated;
  }

  public setActiveAcademicYear(schoolId: string, yearId: string, actor?: UserProfile): AcademicYear {
    return this.updateAcademicYear(schoolId, yearId, { isCurrent: true, status: 'current' }, actor);
  }

  public deleteAcademicYear(schoolId: string, yearId: string, actor?: UserProfile): boolean {
    const list = this.academicYears.get(schoolId) || [];
    const toDelete = list.find((y) => y.id === yearId);
    if (!toDelete) return false;
    this.academicYears.set(schoolId, list.filter((y) => y.id !== yearId));

    AuditLogger.getInstance().log({
      schoolId,
      action: 'DELETE',
      entityType: 'academic_structure',
      entityId: yearId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Deleted academic year: ${toDelete.name}`,
      previousState: toDelete,
    });
    return true;
  }

  // 8. Academic Terms / Periods
  public createAcademicTerm(
    schoolId: string,
    term: Omit<AcademicTerm, 'id' | 'schoolId'>,
    actor?: UserProfile
  ): AcademicTerm {
    const list = this.academicTerms.get(schoolId) || [];
    let updatedList = list;
    if (term.isCurrent) {
      updatedList = list.map((t) => ({ ...t, isCurrent: false }));
    }
    const newTerm: AcademicTerm = {
      ...term,
      id: `term_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      schoolId,
    };
    this.academicTerms.set(schoolId, [...updatedList, newTerm]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'CREATE',
      entityType: 'academic_structure',
      entityId: newTerm.id,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Created academic period: ${newTerm.name} (${newTerm.periodType || 'term'})`,
      newState: newTerm,
    });
    return newTerm;
  }

  public updateAcademicTerm(
    schoolId: string,
    termId: string,
    updates: Partial<AcademicTerm>,
    actor?: UserProfile
  ): AcademicTerm {
    const list = this.academicTerms.get(schoolId) || [];
    const index = list.findIndex((t) => t.id === termId);
    if (index === -1) throw new Error(`Academic term ${termId} not found`);
    const previous = list[index];

    let updatedList = list;
    if (updates.isCurrent) {
      updatedList = list.map((t) => (t.id === termId ? t : { ...t, isCurrent: false }));
    }

    const updated = { ...previous, ...updates };
    const finalIndex = updatedList.findIndex((t) => t.id === termId);
    updatedList[finalIndex] = updated;
    this.academicTerms.set(schoolId, [...updatedList]);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'UPDATE',
      entityType: 'academic_structure',
      entityId: termId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Updated academic period: ${updated.name}`,
      previousState: previous,
      newState: updated,
    });
    return updated;
  }

  public setActiveAcademicTerm(schoolId: string, termId: string, actor?: UserProfile): AcademicTerm {
    return this.updateAcademicTerm(schoolId, termId, { isCurrent: true, status: 'current' }, actor);
  }

  public deleteAcademicTerm(schoolId: string, termId: string, actor?: UserProfile): boolean {
    const list = this.academicTerms.get(schoolId) || [];
    const toDelete = list.find((t) => t.id === termId);
    if (!toDelete) return false;
    this.academicTerms.set(schoolId, list.filter((t) => t.id !== termId));

    AuditLogger.getInstance().log({
      schoolId,
      action: 'DELETE',
      entityType: 'academic_structure',
      entityId: termId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Deleted academic period: ${toDelete.name}`,
      previousState: toDelete,
    });
    return true;
  }

  public reorderAcademicTerms(schoolId: string, orderedIds: string[], actor?: UserProfile): AcademicTerm[] {
    const list = this.academicTerms.get(schoolId) || [];
    const reordered = orderedIds
      .map((id, idx) => {
        const item = list.find((t) => t.id === id);
        return item ? { ...item, sequenceOrder: idx + 1 } : null;
      })
      .filter((t): t is AcademicTerm => t !== null);

    this.academicTerms.set(schoolId, reordered);
    return reordered;
  }

  // 9. Apply Academic Structure Preset
  public applyAcademicPreset(
    schoolId: string,
    preset: CurriculumPreset,
    options: { preserveExistingStudents?: boolean; academicYearName?: string } = {},
    actor?: UserProfile
  ): boolean {
    const timestamp = Date.now();

    // 1. Education Levels
    const newLevels: EducationLevel[] = preset.educationLevels.map((lvl, idx) => ({
      ...lvl,
      id: `lvl_${idx + 1}_${timestamp}`,
      schoolId,
    }));
    this.educationLevels.set(schoolId, newLevels);

    // 2. Departments
    const newDepts: Department[] = preset.departments.map((dept, idx) => ({
      ...dept,
      id: `dept_${idx + 1}_${timestamp}`,
      schoolId,
    }));
    this.departments.set(schoolId, newDepts);

    // 3. Streams
    const newStreams: Stream[] = preset.streams.map((st, idx) => ({
      ...st,
      id: `str_${idx + 1}_${timestamp}`,
      schoolId,
    }));
    this.streams.set(schoolId, newStreams);

    // 4. Class Levels
    const newClasses: ClassLevel[] = preset.classLevels.map((cls, idx) => ({
      ...cls,
      id: `cls_${idx + 1}_${timestamp}`,
      schoolId,
    }));
    this.classLevels.set(schoolId, newClasses);

    // 5. Class Sections (generated for the created classes)
    const newSections: ClassSection[] = [];
    newClasses.forEach((cls) => {
      newSections.push({
        id: `sec_${cls.id}_A`,
        schoolId,
        classLevelId: cls.id,
        name: `${cls.name} A`,
        capacity: 35,
        enrolledCount: 0,
        status: 'active',
      });
      newSections.push({
        id: `sec_${cls.id}_B`,
        schoolId,
        classLevelId: cls.id,
        name: `${cls.name} B`,
        capacity: 35,
        enrolledCount: 0,
        status: 'active',
      });
    });
    this.classSections.set(schoolId, newSections);

    // 6. Subjects
    const newSubjects: Subject[] = preset.subjects.map((sub, idx) => ({
      ...sub,
      id: `sub_${idx + 1}_${timestamp}`,
      schoolId,
    }));
    this.subjects.set(schoolId, newSubjects);

    // 7. Academic Year & Periods
    const yearName = options.academicYearName || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;
    const ayId = `ay_${timestamp}`;
    const newYear: AcademicYear = {
      id: ayId,
      schoolId,
      name: yearName,
      startDate: `${new Date().getFullYear()}-09-01`,
      endDate: `${new Date().getFullYear() + 1}-06-30`,
      isCurrent: true,
      isArchived: false,
      status: 'current',
      workingDaysPerWeek: 5,
    };
    this.academicYears.set(schoolId, [newYear]);

    const newTerms: AcademicTerm[] = preset.periods.map((period, idx) => ({
      id: `term_${idx + 1}_${timestamp}`,
      schoolId,
      academicYearId: ayId,
      name: period.name,
      periodType: period.periodType,
      sequenceOrder: period.sequenceOrder,
      startDate: period.startDate,
      endDate: period.endDate,
      isCurrent: idx === 0,
      status: idx === 0 ? 'current' : 'upcoming',
      weightPercentage: period.weightPercentage,
    }));
    this.academicTerms.set(schoolId, newTerms);

    AuditLogger.getInstance().log({
      schoolId,
      action: 'CONFIG_CHANGE',
      entityType: 'academic_structure',
      entityId: schoolId,
      actor: actor ? { userId: actor.id, email: actor.email, displayName: actor.displayName, role: actor.role } : { userId: 'sys', email: 'system@master.edu', displayName: 'System', role: 'admin' },
      details: `Applied '${preset.name}' curriculum structure preset (${preset.region})`,
    });

    return true;
  }
}

