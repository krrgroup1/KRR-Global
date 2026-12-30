export type TextSizeMode = 'normal' | 'large' | 'xlarge';

const STORAGE_KEY = 'krr_text_size';

const ROOT_PX: Record<TextSizeMode, number> = {
  normal: 16,
  large: 18,
  xlarge: 20,
};

export function getSavedTextSize(): TextSizeMode {
  if (typeof window === 'undefined') return 'normal';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'large' || raw === 'xlarge') return raw;
  } catch {
    // ignore storage restrictions
  }
  return 'normal';
}

export function applyTextSize(mode: TextSizeMode): void {
  if (typeof document === 'undefined') return;
  const px = ROOT_PX[mode] ?? 16;
  document.documentElement.style.fontSize = `${px}px`;
  document.documentElement.dataset.textSize = mode;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore storage restrictions
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('krr:text-size-change', { detail: mode }));
  }
}

export function initSavedTextSize(): void {
  applyTextSize(getSavedTextSize());
}

export function getFriendlyTabLabel(tabId: string, fallbackPortalName = 'Home'): string {
  const map: Record<string, string> = {
    portal_super_admin: 'Home',
    super_admin_home: 'Home',
    portal_admin: 'Home',
    portal_principal: 'Principal Home',
    portal_vice_principal: 'Vice Principal Home',
    portal_bursar: 'Fees & Finance Home',
    portal_secretary: 'School Office Home',
    portal_discipline: 'Discipline Home',
    portal_security: 'Security Home',
    portal_hod: 'Department Head Home',
    portal_exam_officer: 'Exams Home',
    portal_academic_coordinator: 'Academic Home',
    portal_welfare: 'Student Care Home',
    portal_clinic: 'School Clinic',
    portal_counselor: 'Guidance Counseling',
    portal_librarian: 'Library Home',
    portal_storekeeper: 'Supplies & Stock',
    portal_lab_technician: 'Science Lab',
    portal_boarding_master: 'Boarding & Hostel',
    portal_sports_master: 'Sports & Games',
    portal_transport_officer: 'School Transport',
    portal_cafeteria_manager: 'School Cafeteria',
    portal_ict_admin: 'Computer & IT',
    portal_teacher: 'Teacher Home',
    portal_staff: 'Staff Home',
    portal_student: 'Student Home',
    portal_parent: 'Parent Home',
    portal_developer: 'Developer API Home',
    mod_students: 'Students',
    mod_admissions: 'New Admissions',
    mod_nursery: 'Nursery School',
    mod_primary: 'Primary School',
    mod_education_levels: 'Secondary School',
    mod_education_fees: 'Fees by School Level',
    mod_unified_parent: 'My Children',
    mod_teacher_management: 'Teachers & Classes',
    super_teacher_management: 'Teachers & Classes',
    mod_assign_students: 'Assign Students to Teachers',
    mod_curriculum_presets: 'Subjects & Courses',
    mod_marks_entry: 'Enter All Marks',
    mod_my_students: 'My Assigned Students',
    mod_results: 'Grades & Results',
    mod_finance: 'Fees & Invoices',
    mod_discipline: 'Student Conduct',
    mod_whatsapp: 'WhatsApp Messages',
    mod_virtual_classroom: 'Virtual Classroom',
    ops_staff_hr: 'Staff Directory',
    ops_timetable: 'Timetables & Rooms',
    ops_attendance: 'Daily Attendance',
    ops_examinations: 'Exams & Schedules',
    ops_library: 'Library Books',
    ops_inventory: 'Stock & Supplies',
    ops_transport: 'Buses & Routes',
    ops_documents: 'Documents & Certificates',
    ops_comms: 'Notices & Messages',
    ops_payroll: 'Staff Salaries',
    ops_audit_db: 'Activity History',
    ops_system_health: 'System Health & Backups',
    super_report_cards: 'Report Cards',
    super_fee_receipts: 'Fees & Receipts',
    super_cameroon_academic: 'School Tracks & Trades',
    super_parent_services: 'Parent Portal Settings',
    super_education_levels: 'School Levels Setup',
    super_whatsapp: 'WhatsApp & Auto-Reply',
    super_virtual_classroom: 'Virtual Classroom Setup',
    super_user_provisioning: 'Add & Manage Users',
    super_rbac_manager: 'User Roles & Access',
    super_cms_seo: 'Public Website & Articles',
    super_saas_billing: 'Subscription Plans',
    super_infrastructure: 'Cloud & Storage',
    super_developer_marketplace: 'Developer API',
    settings_config_center: 'School Settings',
    constitution: 'Platform Guide',
    engine_firebase: 'Cloud Connection',
    engine_config_branding: 'Logo & Colors',
    engine_academic_structure: 'Classes & Years',
    engine_config_academic: 'Grading Rules',
    engine_config_modules: 'Turn Features On/Off',
    engine_workflows: 'Approval Steps',
    engine_templates: 'Document Layouts',
    engine_integrations: 'Connected Services',
    engine_audit: 'Settings Change Log',
  };
  return map[tabId] || fallbackPortalName;
}
