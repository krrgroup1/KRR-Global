import {
  DocumentTemplate,
  TemplateToken,
  SchoolProfile,
  StudentProfile,
  StudentSubjectResult,
  StudentTermSummary,
  StudentInvoice,
  Subject,
} from '../../types/index.ts';

export const STANDARD_TOKENS: TemplateToken[] = [
  { token: '{{school.name}}', label: 'School Name', description: 'Full official school name', category: 'school' },
  { token: '{{school.motto}}', label: 'School Motto', description: 'School motto/slogan', category: 'school' },
  { token: '{{school.email}}', label: 'School Email', description: 'Official contact email', category: 'school' },
  { token: '{{school.phone}}', label: 'School Phone', description: 'Official contact phone', category: 'school' },
  { token: '{{school.address}}', label: 'School Address', description: 'Full physical address', category: 'school' },
  { token: '{{student.fullName}}', label: 'Student Full Name', description: 'Combined First, Middle, Last name', category: 'student' },
  { token: '{{student.admissionNumber}}', label: 'Admission Number', description: 'Unique student identifier', category: 'student' },
  { token: '{{student.gender}}', label: 'Gender', description: 'Student gender', category: 'student' },
  { token: '{{student.class}}', label: 'Class & Section', description: 'Assigned class and section name', category: 'student' },
  { token: '{{academic.year}}', label: 'Academic Year', description: 'E.g. 2025-2026', category: 'academic' },
  { token: '{{academic.term}}', label: 'Term / Semester', description: 'E.g. Term 1 or Fall Semester', category: 'academic' },
  { token: '{{summary.average}}', label: 'Term Average', description: 'Weighted average mark percentage', category: 'academic' },
  { token: '{{summary.gpa}}', label: 'Term GPA', description: 'Calculated Grade Point Average', category: 'academic' },
  { token: '{{summary.rank}}', label: 'Class Rank', description: 'Position in class (e.g. 3 of 32)', category: 'academic' },
  { token: '{{summary.conduct}}', label: 'Conduct Rating', description: 'Behavior / conduct assessment', category: 'academic' },
  { token: '{{finance.invoiceNumber}}', label: 'Invoice Number', description: 'Unique bill identifier', category: 'finance' },
  { token: '{{finance.totalAmount}}', label: 'Total Due', description: 'Total invoice amount with currency', category: 'finance' },
  { token: '{{finance.paidAmount}}', label: 'Paid Amount', description: 'Total amount settled', category: 'finance' },
  { token: '{{finance.balanceAmount}}', label: 'Outstanding Balance', description: 'Remaining amount due', category: 'finance' },
  { token: '{{system.currentDate}}', label: 'Current Date', description: 'Date of generation (YYYY-MM-DD)', category: 'system' },
];

export interface CompilationContext {
  school: SchoolProfile;
  student?: StudentProfile;
  academicYear?: string;
  term?: string;
  className?: string;
  results?: StudentSubjectResult[];
  subjectsMap?: Map<string, Subject>;
  summary?: StudentTermSummary;
  invoice?: StudentInvoice;
  extraTokens?: Record<string, string>;
}

export class TemplateEngine {
  /**
   * Replaces token patterns {{category.token}} with actual context values.
   */
  public static interpolateTokens(templateString: string, context: CompilationContext): string {
    if (!templateString) return '';

    let output = templateString;

    const tokenValues: Record<string, string> = {
      '{{school.name}}': context.school?.name || '',
      '{{school.motto}}': context.school?.motto || '',
      '{{school.email}}': context.school?.email || '',
      '{{school.phone}}': context.school?.phone || '',
      '{{school.address}}': context.school?.address
        ? `${context.school.address.street}, ${context.school.address.city}, ${context.school.address.country}`
        : '',
      '{{student.fullName}}': context.student
        ? `${context.student.firstName} ${context.student.middleName ? context.student.middleName + ' ' : ''}${context.student.lastName}`
        : 'Jane Doe',
      '{{student.admissionNumber}}': context.student?.admissionNumber || 'STU-2025-001',
      '{{student.gender}}': context.student?.gender ? context.student.gender.toUpperCase() : 'FEMALE',
      '{{student.class}}': context.className || 'Grade 10-A',
      '{{academic.year}}': context.academicYear || '2025-2026',
      '{{academic.term}}': context.term || 'First Term',
      '{{summary.average}}': context.summary ? `${context.summary.weightedAverage}%` : '88.5%',
      '{{summary.gpa}}': context.summary ? context.summary.termGpa.toFixed(2) : '3.75',
      '{{summary.rank}}': context.summary
        ? `${context.summary.overallRank} of ${context.summary.totalStudentsInClass}`
        : '2 of 30',
      '{{summary.conduct}}': context.summary?.conductRating || 'Excellent',
      '{{finance.invoiceNumber}}': context.invoice?.invoiceNumber || 'INV-2025-089',
      '{{finance.totalAmount}}': context.invoice
        ? `${context.invoice.currency} ${context.invoice.totalAmount.toLocaleString()}`
        : '150 000 FCFA',
      '{{finance.paidAmount}}': context.invoice
        ? `${context.invoice.currency} ${context.invoice.paidAmount.toLocaleString()}`
        : '150 000 FCFA',
      '{{finance.balanceAmount}}': context.invoice
        ? `${context.invoice.currency} ${context.invoice.balanceAmount.toLocaleString()}`
        : '0 FCFA',
      '{{system.currentDate}}': new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      ...(context.extraTokens || {}),
    };

    for (const [token, value] of Object.entries(tokenValues)) {
      output = output.replaceAll(token, value);
    }

    return output;
  }

  /**
   * Generates standard Subject Table rows for report cards.
   */
  public static generateSubjectTableHtml(
    columns: DocumentTemplate['subjectTableColumns'],
    results: StudentSubjectResult[] = [],
    subjectsMap: Map<string, Subject> = new Map()
  ): string {
    const colHeaders: Record<string, string> = {
      code: 'Code',
      name: 'Subject Name',
      coefficient: 'Coeff',
      ca_score: 'CA (40%)',
      exam_score: 'Exam (60%)',
      total: 'Total (100%)',
      grade: 'Grade',
      gpa: 'GPA',
      remarks: 'Teacher Remarks',
    };

    let table = `<table style="width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 14px;">
      <thead>
        <tr style="background-color: var(--school-primary, #1e3a8a); color: #ffffff; text-align: left;">
          ${columns.map((c) => `<th style="padding: 10px 12px; border: 1px solid #cbd5e1;">${colHeaders[c] || c}</th>`).join('')}
        </tr>
      </thead>
      <tbody>`;

    if (results.length === 0) {
      table += `<tr><td colspan="${columns.length}" style="padding: 16px; text-align: center; color: #64748b;">No subject results recorded.</td></tr>`;
    } else {
      results.forEach((res, idx) => {
        const subject = subjectsMap.get(res.subjectId);
        const bg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
        table += `<tr style="background-color: ${bg};">`;
        columns.forEach((col) => {
          let cell = '';
          if (col === 'code') cell = subject?.code || 'SUB';
          if (col === 'name') cell = subject?.name || 'Subject';
          if (col === 'coefficient') cell = `${res.appliedCoefficient}`;
          if (col === 'ca_score') cell = `${res.assessmentScores[0]?.score || '-'}`;
          if (col === 'exam_score') cell = `${res.assessmentScores[1]?.score || '-'}`;
          if (col === 'total') cell = `<strong>${res.totalScorePercentage}%</strong>`;
          if (col === 'grade') cell = `<span style="font-weight: bold; color: ${res.gpaPoint >= 3 ? '#16a34a' : res.gpaPoint < 2 ? '#dc2626' : '#2563eb'}">${res.gradeLetter}</span>`;
          if (col === 'gpa') cell = `${res.gpaPoint.toFixed(1)}`;
          if (col === 'remarks') cell = res.teacherRemarks || 'Satisfactory';
          table += `<td style="padding: 8px 12px; border: 1px solid #cbd5e1;">${cell}</td>`;
        });
        table += `</tr>`;
      });
    }

    table += `</tbody></table>`;
    return table;
  }
}
