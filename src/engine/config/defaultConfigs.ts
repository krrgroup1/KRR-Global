import { CompleteSchoolConfiguration } from '../../types/configComprehensive.ts';
import { SchoolProfile } from '../../types/school.ts';

export function createDefaultSchoolConfiguration(
  schoolId: string,
  profileSeed?: Partial<SchoolProfile>
): CompleteSchoolConfiguration {
  const schoolName = profileSeed?.name || 'Oakridge International Academy';
  const shortName = profileSeed?.shortName || 'Oakridge';
  const tenantCode = profileSeed?.tenantCode || 'OAK-01';

  return {
    schoolId,
    version: 1,
    status: 'published',
    publishedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    publishedBy: 'System Bootstrap',
    changeSummary: 'Initial baseline configuration created with sensible defaults',

    // 1. School Profile
    profile: {
      name: schoolName,
      shortName: shortName,
      tenantCode: tenantCode,
      motto: profileSeed?.motto || 'Excellence in Leadership & Discovery',
      establishedYear: profileSeed?.establishedYear || 1998,
      accreditationNumber: profileSeed?.accreditationNumber || 'ACC-2024-8841',
      taxId: profileSeed?.taxId || 'TX-9842104-E',
      email: profileSeed?.email || 'admin@oakridge-academy.edu',
      phone: profileSeed?.phone || '+1 (555) 234-8900',
      website: profileSeed?.website || 'https://oakridge-academy.edu',
      timezone: 'America/New_York',
      defaultLanguage: 'en-US',
      currency: schoolId === 'sch_oakridge' ? 'USD' : 'XAF',
      socialLinks: profileSeed?.socialLinks || {
        twitter: 'https://twitter.com/oakridge_acad',
        facebook: 'https://facebook.com/oakridgeacademy',
        instagram: 'https://instagram.com/oakridge_edu',
        linkedin: 'https://linkedin.com/school/oakridge-academy',
        youtube: 'https://youtube.com/@oakridgeacademy',
      },
      address: profileSeed?.address || {
        street: '450 University Parkway',
        city: 'Boston',
        stateProvince: 'MA',
        postalCode: '02115',
        country: 'United States',
      },
    },

    // 2. Branding
    branding: {
      logoUrl: profileSeed?.logoUrl || '/assets/images/krr_platform_crest_1797348958579.jpg',
      darkLogoUrl: '/assets/images/krr_platform_crest_1797348958579.jpg',
      faviconUrl: profileSeed?.faviconUrl || '/assets/images/krr_platform_crest_1797348958579.jpg',
      schoolSealUrl: profileSeed?.schoolSealUrl || '/assets/images/krr_platform_crest_1797348958579.jpg',
      primaryColor: profileSeed?.theme?.primaryColor || '#1e3a8a',
      secondaryColor: profileSeed?.theme?.secondaryColor || '#0284c7',
      accentColor: profileSeed?.theme?.accentColor || '#d97706',
      surfaceColor: profileSeed?.theme?.surfaceColor || '#ffffff',
      backgroundColor: profileSeed?.theme?.backgroundColor || '#f8fafc',
      textColor: profileSeed?.theme?.textColor || '#0f172a',
      fontHeadings: profileSeed?.theme?.fontHeadings || 'Playfair Display, Georgia, serif',
      fontBody: profileSeed?.theme?.fontBody || 'Inter, system-ui, sans-serif',
      fontScale: profileSeed?.theme?.fontScale || 'normal',
      borderRadius: profileSeed?.theme?.borderRadius || 'md',
      buttonStyle: profileSeed?.theme?.buttonStyle || 'solid',
      cardStyle: profileSeed?.theme?.cardStyle || 'outlined',
      sidebarStyle: profileSeed?.theme?.sidebarStyle || 'dark',
      activePreset: 'Classic',
      customCss: '/* Custom School CSS overrides */',
      loginScreen: {
        showLogo: true,
        showSchoolName: true,
        showMotto: true,
        showSchoolSeal: true,
        backgroundType: 'image',
        backgroundImageUrl: '/assets/images/krr_hero_campus_1797348959985.jpg',
        backgroundVideoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        backgroundOverlayOpacity: 0.65,
        welcomeMessage: 'Welcome to the Official Academic Portal',
        loginMessage: 'Please sign in with your verified institutional credentials to access your academic dashboard.',
        footerText: `© ${new Date().getFullYear()} ${schoolName}. All rights reserved. Accredited by the National Board of Education.`,
        showContactInfo: true,
        supportEmail: profileSeed?.email || 'support@oakridge-academy.edu',
        supportPhone: profileSeed?.phone || '+1 (555) 234-8900',
        cardPosition: 'center',
        cardGlassmorphism: true,
      },
    },

    // 3. Theme
    theme: {
      colorScheme: profileSeed?.theme?.colorScheme || 'light',
      density: profileSeed?.theme?.density || 'comfortable',
      contrast: profileSeed?.theme?.contrast || 'normal',
      headerStyle: profileSeed?.theme?.headerStyle || 'bordered',
      sidebarStyle: profileSeed?.theme?.sidebarStyle || 'dark',
      buttonStyle: profileSeed?.theme?.buttonStyle || 'solid',
      cardStyle: profileSeed?.theme?.cardStyle || 'outlined',
      activePreset: 'Classic',
      animationsEnabled: true,
    },

    // 4. Navigation
    navigation: {
      enabledGroups: {
        constitution: true,
        engines: true,
        modules: true,
        custom: true,
      },
      customLinks: [
        {
          id: 'nav_portal_parent',
          label: 'Guardian Portal',
          path: '/portal/guardian',
          iconName: 'Users',
          requiredRole: ['guardian', 'super_admin'],
          order: 1,
          enabled: true,
        },
        {
          id: 'nav_library_kiosk',
          label: 'E-Library Catalog',
          path: '/library/catalog',
          iconName: 'BookOpen',
          requiredRole: ['student', 'teacher', 'super_admin'],
          order: 2,
          enabled: true,
        },
      ],
      collapsedByDefault: false,
    },

    // 5. Dashboard
    dashboard: {
      defaultLayout: 'grid',
      widgets: [
        { id: 'metrics_summary', label: 'Enrollment & Academic Metrics', enabled: true, roles: ['super_admin', 'school_admin', 'principal'], gridSpan: 4 },
        { id: 'academic_grading', label: 'Grading Scales & Distribution', enabled: true, roles: ['super_admin', 'school_admin', 'teacher'], gridSpan: 2 },
        { id: 'fee_collection_status', label: 'Term Revenue & Receivables', enabled: true, roles: ['super_admin', 'school_admin', 'accountant'], gridSpan: 2 },
        { id: 'recent_audits', label: 'Security & Audit Log Stream', enabled: true, roles: ['super_admin', 'school_admin'], gridSpan: 2 },
        { id: 'active_integrations', label: 'Service Integrations Health', enabled: true, roles: ['super_admin'], gridSpan: 2 },
      ],
      announcementsBanner: {
        enabled: true,
        title: 'Academic Term Notification',
        message: 'Mid-term examinations will commence on the scheduled date. Grade entry portals open next Monday.',
        type: 'info',
      },
      showQuickActions: true,
      showMetricsSummary: true,
    },

    // 6. Modules
    modules: {
      enabledModules: {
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
        library: true,
        transport: false,
        hostel: false,
        inventory: false,
        discipline: true,
        assignments: true,
        communication: true,
        payroll: false,
      },
      betaFeatures: {
        ai_smart_feedback: false,
        qr_attendance_scan: true,
        realtime_gradebook_sync: true,
      },
      customModuleLabels: {
        finance: 'Tuition & Invoicing',
        results: 'Gradebook & Transcripts',
      },
    },

    // 7. Academic Structure
    academic_structure: {
      curriculumType: 'standard_k12',
      levels: [
        { id: 'lvl_9', name: 'Grade 9 (Freshman)', numericLevel: 9, description: 'Secondary entry level' },
        { id: 'lvl_10', name: 'Grade 10 (Sophomore)', numericLevel: 10, description: 'Intermediate secondary' },
        { id: 'lvl_11', name: 'Grade 11 (Junior)', numericLevel: 11, description: 'Advanced secondary' },
        { id: 'lvl_12', name: 'Grade 12 (Senior)', numericLevel: 12, description: 'Graduation preparatory' },
      ],
      streams: ['Science & Math', 'Humanities & Arts', 'Business & Tech'],
      creditSystemEnabled: true,
      minimumGraduationCredits: 24,
    },

    // 8. Academic Periods
    academic_periods: {
      activeAcademicYearId: 'ay_2025_2026',
      activeTermId: 'term_1_2025',
      termStructure: 'trimesters',
      workingDaysPerWeek: 5,
      weekStartDay: 'monday',
      periodLockingDate: '2026-06-30',
      allowPastGrading: false,
    },

    // 9. Grading
    grading: {
      activeGradingScaleId: 'scale_us_4_0',
      gradingScales: [
        {
          id: 'scale_us_4_0',
          name: 'US Standard 4.0 Scale',
          type: 'gpa_4',
          passPercentage: 60,
          grades: [
            { letter: 'A+', minPercentage: 97, maxPercentage: 100, gpaPoint: 4.0, remarks: 'Outstanding' },
            { letter: 'A', minPercentage: 93, maxPercentage: 96.99, gpaPoint: 4.0, remarks: 'Excellent' },
            { letter: 'A-', minPercentage: 90, maxPercentage: 92.99, gpaPoint: 3.7, remarks: 'Very Good' },
            { letter: 'B+', minPercentage: 87, maxPercentage: 89.99, gpaPoint: 3.3, remarks: 'Good' },
            { letter: 'B', minPercentage: 83, maxPercentage: 86.99, gpaPoint: 3.0, remarks: 'Above Average' },
            { letter: 'B-', minPercentage: 80, maxPercentage: 82.99, gpaPoint: 2.7, remarks: 'Satisfactory' },
            { letter: 'C+', minPercentage: 77, maxPercentage: 79.99, gpaPoint: 2.3, remarks: 'Acceptable' },
            { letter: 'C', minPercentage: 70, maxPercentage: 76.99, gpaPoint: 2.0, remarks: 'Pass' },
            { letter: 'D', minPercentage: 60, maxPercentage: 69.99, gpaPoint: 1.0, remarks: 'Low Pass' },
            { letter: 'F', minPercentage: 0, maxPercentage: 59.99, gpaPoint: 0.0, remarks: 'Fail' },
          ],
        },
        {
          id: 'scale_cambridge_igcse',
          name: 'Cambridge IGCSE (A*-U)',
          type: 'letter_only',
          passPercentage: 50,
          grades: [
            { letter: 'A*', minPercentage: 90, maxPercentage: 100, gpaPoint: 4.0, remarks: 'Exceptional Distinction' },
            { letter: 'A', minPercentage: 80, maxPercentage: 89.99, gpaPoint: 3.8, remarks: 'Distinction' },
            { letter: 'B', minPercentage: 70, maxPercentage: 79.99, gpaPoint: 3.2, remarks: 'Merit' },
            { letter: 'C', minPercentage: 60, maxPercentage: 69.99, gpaPoint: 2.6, remarks: 'Credit Pass' },
            { letter: 'D', minPercentage: 50, maxPercentage: 59.99, gpaPoint: 2.0, remarks: 'Satisfactory' },
            { letter: 'E', minPercentage: 40, maxPercentage: 49.99, gpaPoint: 1.5, remarks: 'Minimum Pass' },
            { letter: 'U', minPercentage: 0, maxPercentage: 39.99, gpaPoint: 0.0, remarks: 'Ungraded' },
          ],
        },
      ],
      gpaPrecision: 2,
      honorRollThreshold: 3.5,
      failingGradeThreshold: 60,
      displayPercentageOnReport: true,
      displayGpaOnReport: true,
    },

    // 10. Assessment
    assessment: {
      assessmentWeights: [
        { id: 'w_homework', name: 'Homework & Assignments', weightPercentage: 20 },
        { id: 'w_quizzes', name: 'Continuous Quizzes & Labs', weightPercentage: 20 },
        { id: 'w_midterm', name: 'Midterm Examination', weightPercentage: 25 },
        { id: 'w_final', name: 'Final Comprehensive Exam', weightPercentage: 35 },
      ],
      coefficientVersions: [
        { academicYearId: 'ay_2024_2025', academicYearLabel: '2024-2025', subjectId: 'subj_math', coefficient: 4, updatedAt: '2024-09-01T00:00:00.000Z' },
        { academicYearId: 'ay_2025_2026', academicYearLabel: '2025-2026', subjectId: 'subj_math', coefficient: 5, updatedAt: '2025-09-01T00:00:00.000Z' },
      ],
      allowExtraCredit: false,
      maxAssessmentsPerSubject: 6,
      defaultPassingPercentage: 60,
      requireTeacherRemarks: true,
      resitPolicy: 'keep_highest',
    },

    // 11. Ranking
    ranking: {
      algorithm: 'weighted_average',
      tieBreakerRule: 'subject_coefficients',
      showClassRankOnReport: true,
      showStreamRankOnReport: false,
      minimumSubjectsRequired: 5,
      excludeFailedFromHonors: true,
    },

    // 12. Promotion
    promotion: {
      minimumOverallAverage: 60,
      maximumFailedSubjects: 1,
      mandatoryPassSubjectIds: ['subj_math', 'subj_eng'],
      allowTrialPromotion: true,
      trialMinimumAverage: 55,
      requirePrincipalSignoff: true,
    },

    // 13. Fees
    fees: {
      currency: schoolId === 'sch_oakridge' ? 'USD' : 'XAF',
      currencySymbol: schoolId === 'sch_oakridge' ? '$' : 'FCFA',
      feeCategories: [
        { id: 'fee_tuition', name: 'Academic Tuition Fee', defaultAmount: 1800, isMandatory: true, refundable: false, frequency: 'term' },
        { id: 'fee_lab_science', name: 'STEM Laboratory & Computing', defaultAmount: 250, isMandatory: true, refundable: false, frequency: 'term' },
        { id: 'fee_library', name: 'Digital Library & Research License', defaultAmount: 120, isMandatory: true, refundable: false, frequency: 'annual' },
        { id: 'fee_sports', name: 'Athletics & Extracurricular Club', defaultAmount: 150, isMandatory: false, refundable: true, frequency: 'term' },
        { id: 'fee_bus', name: 'Campus Bus Shuttle Transport', defaultAmount: 380, isMandatory: false, refundable: true, frequency: 'term' },
      ],
      installmentPlansAllowed: true,
      defaultMaxInstallments: 3,
      lateFeePolicy: {
        enabled: true,
        type: 'percentage',
        amount: 5,
        gracePeriodDays: 14,
      },
    },

    // 14. Payments
    payments: {
      enabledGateways: ['stripe', 'flutterwave', 'bank_transfer', 'cash'],
      defaultGateway: 'stripe',
      allowPartialPayments: true,
      receiptPrefix: 'REC-OAK',
      autoGenerateReceiptOnSuccess: true,
      refundWindowDays: 30,
      taxRatePercentage: 0,
    },

    // 15. Reports
    reports: {
      defaultReportTemplateId: 'tpl_report_modern',
      headerLayout: 'modern',
      showSchoolLogo: true,
      showPrincipalSignature: true,
      showTeacherSignature: true,
      signatureTitle: 'Head of School / Principal',
      showConductRemarks: true,
      showAttendanceStats: true,
      customDisclaimers: 'This official academic record is electronically issued and authenticated by the School Registrar.',
    },

    // 16. Forms
    forms: {
      dynamicForms: [
        {
          id: 'form_admission_standard',
          title: 'Student Admission Application Form',
          formType: 'admission',
          isPublished: true,
          fields: [
            { id: 'fld_prev_school', label: 'Previous School Name', type: 'text', required: true },
            { id: 'fld_gpa_prev', label: 'Previous Cumulative GPA', type: 'number', required: false },
            { id: 'fld_blood_grp', label: 'Blood Group', type: 'select', required: true, options: ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'] },
            { id: 'fld_special_needs', label: 'Special Educational Needs / Accommodations', type: 'text', required: false },
          ],
        },
      ],
      publicRegistrationOpen: true,
      requireGuardianConsent: true,
    },

    // 17. Custom Fields
    custom_fields: {
      customFields: [
        { id: 'cf_locker_number', targetEntity: 'student', name: 'lockerNumber', label: 'Assigned Campus Locker Number', type: 'text', required: false },
        { id: 'cf_emergency_hospital', targetEntity: 'student', name: 'preferredHospital', label: 'Preferred Emergency Clinic / Hospital', type: 'text', required: false },
        { id: 'cf_teacher_qualification', targetEntity: 'teacher', name: 'highestDegree', label: 'Highest Academic Qualification', type: 'select', required: true, options: ['Bachelor', 'Master', 'Ph.D', 'Postgrad Diploma'] },
      ],
    },

    // 18. Workflows
    workflows: {
      workflows: [
        {
          id: 'wf_admission',
          schoolId,
          type: 'admissions',
          name: 'Student Admission & Enrollment',
          description: 'Standard admissions and student enrollment pipeline',
          isActive: true,
          updatedAt: new Date().toISOString(),
          states: [
            { id: 'submitted', name: 'Application Submitted', color: '#3b82f6', isFinal: false, allowedRolesToView: ['*'] },
            { id: 'under_review', name: 'Academic Review', color: '#f59e0b', isFinal: false, allowedRolesToView: ['*'] },
            { id: 'interview_scheduled', name: 'Entrance Interview', color: '#8b5cf6', isFinal: false, allowedRolesToView: ['*'] },
            { id: 'accepted', name: 'Officially Admitted', color: '#10b981', isFinal: true, allowedRolesToView: ['*'] },
            { id: 'rejected', name: 'Declined', color: '#ef4444', isFinal: true, allowedRolesToView: ['*'] },
          ],
          transitions: [
            { id: 'tr_1', fromStateId: 'submitted', toStateId: 'under_review', name: 'Begin Review', requiredRole: ['admissions_officer', 'school_admin', 'super_admin'] },
            { id: 'tr_2', fromStateId: 'under_review', toStateId: 'interview_scheduled', name: 'Schedule Interview', requiredRole: ['admissions_officer', 'school_admin', 'super_admin'] },
            { id: 'tr_3', fromStateId: 'interview_scheduled', toStateId: 'accepted', name: 'Grant Admission', requiredRole: ['principal', 'school_admin', 'super_admin'] },
            { id: 'tr_4', fromStateId: 'under_review', toStateId: 'rejected', name: 'Reject Application', requiredRole: ['principal', 'school_admin', 'super_admin'] },
          ],
        },
      ],
      autoApproveOnStaffEntry: false,
      requireMultiStepApprovalForGrades: true,
      notifyOnTransition: true,
    },

    // 19. Notifications
    notifications: {
      inAppNotificationsEnabled: true,
      soundEnabled: true,
      autoMarkReadOnView: false,
      eventTriggers: [
        { eventName: 'grade_published', label: 'Report Cards & Term Grades Published', email: true, sms: true, inApp: true },
        { eventName: 'fee_due_reminder', label: 'Invoice Payment Due Reminder', email: true, sms: true, inApp: true },
        { eventName: 'student_absence', label: 'Daily Attendance Absence Recorded', email: true, sms: true, inApp: true },
        { eventName: 'emergency_broadcast', label: 'Campus Urgent / Emergency Broadcast', email: true, sms: true, inApp: true },
      ],
    },

    // 20. Email
    email: {
      provider: 'smtp',
      senderName: `${shortName} Administration`,
      senderEmail: `notifications@${tenantCode.toLowerCase().replace(/[^a-z0-9]/g, '')}-portal.edu`,
      replyToEmail: profileSeed?.email || 'helpdesk@oakridge-academy.edu',
      emailHeaderLogoUrl: profileSeed?.logoUrl || '',
      footerHtml: `<p style="font-size: 11px; color: #64748b;">You are receiving this communication from ${schoolName}. Official records securely authenticated.</p>`,
      automatedReceiptEmail: true,
      automatedReportCardEmail: true,
    },

    // 21. SMS
    sms: {
      provider: 'twilio',
      senderId: shortName.substring(0, 11).toUpperCase(),
      maxSmsLength: 160,
      sendAbsenceAlerts: true,
      sendFeeReminders: true,
      emergencyBroadcastEnabled: true,
    },

    // 22. Calendar
    calendar: {
      defaultView: 'month',
      timezone: 'America/New_York',
      showPublicEvents: true,
      events: [
        { id: 'ev_1', title: 'Fall Term Commences', date: '2025-09-02', category: 'term_start', color: '#10b981' },
        { id: 'ev_2', title: 'Mid-Term Assessment Week', date: '2025-10-20', endDate: '2025-10-24', category: 'exam', color: '#f59e0b' },
        { id: 'ev_3', title: 'Thanksgiving Break Holiday', date: '2025-11-26', endDate: '2025-11-28', category: 'holiday', color: '#64748b' },
        { id: 'ev_4', title: 'Final Semester Examinations', date: '2025-12-15', endDate: '2025-12-19', category: 'exam', color: '#ef4444' },
      ],
    },

    // 23. Timetable
    timetable: {
      periodsPerDay: 7,
      periodDurationMinutes: 45,
      morningStartTime: '08:15',
      recessStartTime: '10:30',
      recessDurationMinutes: 20,
      lunchStartTime: '12:20',
      lunchDurationMinutes: 45,
      allowTeacherClashes: false,
      daysOfOperation: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    },

    // 24. Integrations
    integrations: {
      activeAuth: 'firebase',
      activeStorage: 'supabase',
      activePayment: 'stripe',
      activeEmail: 'smtp',
      activeNotification: 'twilio',
      webhooks: [
        {
          id: 'wh_student_sync',
          url: 'https://api.oakridge-academy.edu/v1/integrations/lms-sync',
          events: ['student.created', 'student.promoted', 'results.published'],
          isActive: true,
          description: 'Automated LMS & Classroom roster synchronization endpoint',
        },
      ],
      apiRateLimit: 1200,
    },

    // 25. PWA
    pwa: {
      appName: `${schoolName} Portal`,
      shortName: shortName,
      themeColor: profileSeed?.theme?.primaryColor || '#1e3a8a',
      backgroundColor: '#f8fafc',
      display: 'standalone',
      orientation: 'any',
      offlineCacheEnabled: true,
      promptInstallBanner: true,
      icon192Url: '/assets/images/krr_platform_crest_1797348958579.jpg',
      icon512Url: '/assets/images/krr_platform_crest_1797348958579.jpg',
    },

    // 26. Advanced Settings
    advanced: {
      sessionTimeoutMinutes: 60,
      auditLogRetentionDays: 365,
      maintenanceMode: false,
      maintenanceMessage: 'System undergoing scheduled academic archive maintenance. Service resumes shortly.',
      allowDataExport: true,
      debugTelemetry: false,
      ipAllowlist: [],
    },
  };
}
