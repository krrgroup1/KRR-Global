import { dbQueryOne, dbQueryAll, dbExecute } from './db.ts';
import { hashPassword } from './security.ts';
import { DEFAULT_TRANSLATION_ENTRIES } from './i18n.ts';
import {
  RECOMMENDED_NURSERY_LEARNING_AREAS,
  RECOMMENDED_NURSERY_SCALES,
  RECOMMENDED_PRIMARY_SUBJECTS,
} from './services/educationService.ts';
import { ensureAllFunctionalDutyPostsForSchool } from './rbac.ts';

const DEFAULT_MODULES: Record<string, boolean> = {
  authentication: true,
  school: true,
  users: true,
  students: true,
  guardians: true,
  teachers: true,
  classes: true,
  subjects: true,
  academic_years: true,
  academic_periods: true,
  permissions: true,
  settings: true,
  audit: true,
  admissions: true,
  attendance: true,
  examinations: true,
  results: true,
  finance: true,
  library: true,
  transport: true,
  hostel: false,
  inventory: true,
  discipline: true,
  assignments: true,
  communication: true,
  payroll: true,
};

const CREST_IMG = '/assets/images/krr_platform_crest_1797348958579.jpg';
const HERO_IMG = '/assets/images/krr_hero_global_1798886510753.jpg';
const CLASS_IMG = '/assets/images/krr_classroom_analytics_1797348961372.jpg';
const OFFICE_IMG = '/assets/images/krr_admin_workspace_1797348960186.jpg';

// No default demo schools are seeded — real tenants are provisioned only upon approved subscription.
const SEED_SCHOOLS: Array<{
  id: string;
  tenantCode: string;
  name: string;
  shortName: string;
  schoolId: string;
  motto: string;
  logoUrl: string;
  website: string;
  email: string;
  phone: string;
  establishedYear: number;
  status: string;
  createdAt: string;
  updatedAt: string;
}> = [];

// Legacy demo school IDs purged once during clean-platform migration (never recreated).
export const DEMO_SCHOOL_IDS = ['sch_oakridge', 'sch_st_augustine', 'sch_horizon_stem'];

export const INITIAL_DEVELOPER_SUPER_ADMINS = [
  { id: 'psa_001', email: 'kreboya603@gmail.com', fullName: 'KRR Lead System Developer', designation: 'Founder & Lead Super Admin' },
  { id: 'psa_002', email: 'archinova360@gmail.com', fullName: 'Archinova Platform Architect', designation: 'Architecture Super Admin' },
  { id: 'psa_003', email: 'madecccons@gmail.com', fullName: 'Platform Operations Super Admin', designation: 'System Developer & Operations' },
  { id: 'psa_004', email: 'madeccco@gmail.com', fullName: 'Platform Governance Super Admin', designation: 'Platform Super Admin' },
  { id: 'psa_005', email: 'archinova075@gmail.com', fullName: 'Platform Engineering Super Admin', designation: 'Platform Super Admin' },
  { id: 'psa_006', email: 'aiinternationalnewschannels@gmail.com', fullName: 'AI International Media Super Admin', designation: 'Platform Super Admin' },
  { id: 'psa_007', email: 'infomadeccconstruction@gmail.com', fullName: 'Platform Infrastructure Admin', designation: 'Infrastructure Super Admin' },
  { id: 'psa_008', email: 'kasahreboya950@gmail.com', fullName: 'Kasah Reboya Super Admin', designation: 'Platform Super Admin' },
  { id: 'psa_009', email: 'madeccco5@gmail.com', fullName: 'Platform Operations Super Admin', designation: 'Platform Super Admin' },
];

export function getConfiguredSuperAdminAllowlist() {
  const byEmail = new Map<string, { id: string; email: string; fullName: string; designation: string }>();
  for (const sa of INITIAL_DEVELOPER_SUPER_ADMINS) {
    const clean = sa.email.trim().toLowerCase();
    if (clean) byEmail.set(clean, { ...sa, email: clean });
  }
  const extraRaw = `${process.env.SUPER_ADMIN_ALLOWLIST || ''},${process.env.PLATFORM_SUPER_ADMIN_EMAILS || ''}`;
  let idx = 1;
  for (const raw of extraRaw.split(/[\n,;]+/)) {
    const clean = raw.trim().toLowerCase();
    if (clean && clean.includes('@') && !byEmail.has(clean)) {
      const slug = clean.split('@')[0].replace(/[^a-z0-9]/g, '_').slice(0, 20) || `env_${idx}`;
      byEmail.set(clean, {
        id: `psa_env_${slug}`,
        email: clean,
        fullName: clean.split('@')[0],
        designation: 'Configured Platform Super Admin',
      });
      idx++;
    }
  }
  return Array.from(byEmail.values());
}

export const DEFAULT_DUTY_POST_ROUTE_SLUGS: Record<string, { slug: string; sortOrder: number }> = {
  super_admin: { slug: '/super-admin', sortOrder: 1 },
  principal: { slug: '/principal', sortOrder: 2 },
  vice_principal: { slug: '/vice-principal', sortOrder: 3 },
  bursar: { slug: '/bursar', sortOrder: 4 },
  school_secretary: { slug: '/secretary', sortOrder: 5 },
  discipline_master: { slug: '/discipline-master', sortOrder: 6 },
  security_supervisor: { slug: '/security', sortOrder: 7 },
  teacher: { slug: '/teacher', sortOrder: 8 },
  hod: { slug: '/hod', sortOrder: 9 },
  exam_officer: { slug: '/exam-officer', sortOrder: 10 },
  academic_coordinator: { slug: '/academic-coordinator', sortOrder: 11 },
  school_admin: { slug: '/admin', sortOrder: 12 },
  staff: { slug: '/staff', sortOrder: 13 },
  student: { slug: '/student', sortOrder: 14 },
  guardian: { slug: '/parent', sortOrder: 15 },
  student_welfare_officer: { slug: '/welfare', sortOrder: 16 },
  developer: { slug: '/developers', sortOrder: 17 },
  librarian: { slug: '/librarian', sortOrder: 18 },
  school_nurse: { slug: '/clinic', sortOrder: 19 },
  guidance_counselor: { slug: '/counselor', sortOrder: 20 },
  storekeeper: { slug: '/storekeeper', sortOrder: 21 },
  lab_technician: { slug: '/lab-technician', sortOrder: 22 },
  boarding_master: { slug: '/boarding', sortOrder: 23 },
  sports_master: { slug: '/sports', sortOrder: 24 },
  transport_officer: { slug: '/transport', sortOrder: 25 },
  cafeteria_manager: { slug: '/cafeteria', sortOrder: 26 },
  ict_admin: { slug: '/ict-admin', sortOrder: 27 },
};

export async function ensurePlatformConfigSeeds() {
  const now = new Date().toISOString();
  const defaultDemoPass = process.env.DEFAULT_SEED_PASSWORD || 'KrrSchool#2026';
  let cachedDefaultHash: string | null = null;
  const getDefaultHash = () => {
    if (!cachedDefaultHash) cachedDefaultHash = hashPassword(defaultDemoPass);
    return cachedDefaultHash;
  };

  // 1. Ensure Approved Super Admin Emails are active in allowlist AND users table
  for (const sa of getConfiguredSuperAdminAllowlist()) {
    const cleanEmail = sa.email.toLowerCase();
    await dbExecute(
      `INSERT INTO platform_super_admins (id, email, full_name, designation, status, email_verified, is_initialized, activated_at, added_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'active', 1, 1, ?, 'system_bootstrap', ?, ?)
       ON CONFLICT (email) DO UPDATE SET
         status = 'active',
         email_verified = 1,
         is_initialized = 1,
         activated_at = COALESCE(platform_super_admins.activated_at, excluded.activated_at),
         updated_at = excluded.updated_at`,
      [sa.id, cleanEmail, sa.fullName, sa.designation, now, now, now]
    ).catch(async () => {
      await dbExecute(
        `UPDATE platform_super_admins SET status = 'active', email_verified = 1, is_initialized = 1, activated_at = COALESCE(activated_at, ?), updated_at = ? WHERE LOWER(email) = ?`,
        [now, now, cleanEmail]
      ).catch(() => {});
    });

    const existingUser = await dbQueryOne<{ id: string; password_hash: string | null }>(
      `SELECT id, password_hash FROM users WHERE LOWER(email) = ?`,
      [cleanEmail]
    );
    if (!existingUser) {
      await dbExecute(
        `INSERT INTO users (id, school_id, email, username, display_name, password_hash, role, duty_post_code, additional_roles_json, status, must_change_password, email_verified, failed_attempts, locked_until, created_at, updated_at)
         VALUES (?, 'platform', ?, ?, ?, ?, 'super_admin', 'super_admin', '[]', 'active', 0, 1, 0, NULL, ?, ?)
         ON CONFLICT DO NOTHING`,
        [`usr_${sa.id}`, cleanEmail, cleanEmail.split('@')[0], sa.fullName, getDefaultHash(), now, now]
      );
    } else {
      await dbExecute(
        `UPDATE users SET
           status = 'active',
           role = 'super_admin',
           duty_post_code = 'super_admin',
           email_verified = 1,
           failed_attempts = 0,
           locked_until = NULL,
           password_hash = CASE WHEN password_hash IS NULL OR TRIM(password_hash) = '' THEN ? ELSE password_hash END,
           updated_at = ?
         WHERE id = ?`,
        [getDefaultHash(), now, existingUser.id]
      ).catch(() => {});
    }
  }

  // Keep institutional director account cleanly scoped to school_admin unless its email is on platform_super_admins
  await dbExecute(
    `UPDATE users SET role = 'school_admin', duty_post_code = 'school_admin', updated_at = ?
     WHERE id = 'usr_director_01' AND LOWER(email) = 'director@oakridge.edu'
       AND NOT EXISTS (SELECT 1 FROM platform_super_admins psa WHERE LOWER(psa.email) = LOWER(users.email) AND psa.status = 'active')`,
    [now]
  ).catch(() => {});

  // 2. Payment Methods: ONLY configurable MTN MoMo and Orange Money by default
  const existingPm = await dbQueryOne<{ c: number | string }>(`SELECT CAST(COUNT(*) AS INTEGER) as c FROM payment_methods`);
  if (Number(existingPm?.c || 0) === 0) {
    await dbExecute(
      `INSERT INTO payment_methods (id, school_id, code, name, provider_type, account_name, account_number, ussd_code, instructions, currency, is_enabled, is_system, display_order, created_at, updated_at)
       VALUES (?, 'global', 'momo', 'MTN Mobile Money (MoMo)', 'mobile_money', 'KRR Global Ltd', '+237 670 000 100', '*126#', 'Dial *126#, select Transfer Money, enter the KRR Global merchant number, verify the account name, and paste your MoMo Transaction ID below.', 'XAF', 1, 1, 1, ?, ?)
       ON CONFLICT DO NOTHING`,
      ['pm_momo', now, now]
    );
    await dbExecute(
      `INSERT INTO payment_methods (id, school_id, code, name, provider_type, account_name, account_number, ussd_code, instructions, currency, is_enabled, is_system, display_order, created_at, updated_at)
       VALUES (?, 'global', 'om', 'Orange Money (OM)', 'mobile_money', 'KRR Global Ltd', '+237 699 000 200', '#150#', 'Dial #150#, authorize the payment to the KRR Global Orange Money merchant line, and submit your OM Transaction Reference below.', 'XAF', 1, 1, 2, ?, ?)
       ON CONFLICT DO NOTHING`,
      ['pm_om', now, now]
    );
  }

  // 3. SaaS Subscription Plans
  const existingPlans = await dbQueryOne<{ c: number | string }>(`SELECT CAST(COUNT(*) AS INTEGER) as c FROM saas_plans`);
  if (Number(existingPlans?.c || 0) === 0) {
    const plans = [
      {
        id: 'plan_starter',
        code: 'starter',
        name: 'Starter Campus',
        tagline: 'For growing primary & community schools digitizing records',
        targetAudience: 'Up to 350 students · 35 staff',
        monthlyPrice: 12000,
        quarterlyPrice: 33000,
        annualPrice: 120000,
        annualDurationDays: 365,
        currency: 'XAF',
        maxStudents: 350,
        maxStaff: 35,
        storageLimitGb: 15,
        features: [
          'Up to 350 students · 35 staff',
          'Student & Guardian Master Registry',
          'Configurable Academic Terms & Grading',
          'MoMo & Orange Money Fee Tracking',
          '15 GB Cloud Storage Vault',
        ],
        isFeatured: 0,
        sortOrder: 1,
      },
      {
        id: 'plan_institutional',
        code: 'standard_bilingual',
        name: 'Standard Bilingual',
        tagline: 'Complete Anglophone & Francophone SMIS for bilingual colleges',
        targetAudience: 'Up to 1200 students · 120 staff',
        monthlyPrice: 25000,
        quarterlyPrice: 69000,
        annualPrice: 250000,
        annualDurationDays: 365,
        currency: 'XAF',
        maxStudents: 1200,
        maxStaff: 120,
        storageLimitGb: 50,
        features: [
          'Up to 1200 students · 120 staff',
          'All Professional Duty Portals (Bilingual EN/FR)',
          'White-Label Branding, Login & Domain Controls',
          'Bursary Ledger, Payroll & QR Receipts/Report Cards',
          '50 GB Cloud Document Storage & Backups',
        ],
        isFeatured: 1,
        sortOrder: 2,
      },
      {
        id: 'plan_enterprise',
        code: 'enterprise_multi_campus',
        name: 'Enterprise Multi-Campus',
        tagline: 'Dedicated multi-campus architecture with priority engineering support',
        targetAudience: 'Up to 5000 students · 400 staff',
        monthlyPrice: 48000,
        quarterlyPrice: 132000,
        annualPrice: 480000,
        annualDurationDays: 365,
        currency: 'XAF',
        maxStudents: 5000,
        maxStaff: 400,
        storageLimitGb: 250,
        features: [
          'Up to 5000 students · 400 staff',
          'Multi-Campus Tenant Provisioning & Governance',
          'Custom Duty Posts & Granular RBAC Matrix',
          'Dedicated Onboarding & Priority Support',
          '250 GB Enterprise Document & Media Vault',
        ],
        isFeatured: 0,
        sortOrder: 3,
      },
    ];
    for (const p of plans) {
      await dbExecute(
        `INSERT INTO saas_plans (id, code, name, tagline, target_audience, monthly_price, quarterly_price, annual_price, currency, annual_duration_days, max_students, max_staff, storage_limit_gb, features_json, is_featured, is_active, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [
          p.id, p.code, p.name, p.tagline, p.targetAudience, p.monthlyPrice, p.quarterlyPrice, p.annualPrice, p.currency,
          p.annualDurationDays, p.maxStudents, p.maxStaff, p.storageLimitGb, JSON.stringify(p.features), p.isFeatured, p.sortOrder, now, now,
        ]
      );
    }
  }

  // 4. SaaS Subscriptions: none seeded by default — only real tenant subscriptions are stored.

  // 5. Public Site Config (SEO, AdSense, Domain)
  const existingPublicCfg = await dbQueryOne<{ id: string }>(`SELECT id FROM public_site_config WHERE id = 'default'`);
  if (!existingPublicCfg) {
    await dbExecute(
      `INSERT INTO public_site_config (id, brand_name, tagline, domain, support_email, support_phone, headquarters_address, seo_title, seo_description, seo_keywords, adsense_enabled, adsense_publisher_id, ads_txt_content, hero_title, hero_subtitle, hero_cta_label, updated_at)
       VALUES ('default', 'KRR Global', 'Enterprise School Management & Academic Governance Platform', 'https://krrglobal.online', 'kreboya603@gmail.com', '+237 670 000 100', 'KRR Global Education Technology Center, Yaounde & Douala', 'KRR Global – Cloud School Management Information System (SMIS)', 'KRR Global delivers unified academic administration, bursary ledgers with MoMo & Orange Money billing, role-based portals, and cloud document management for schools.', 'KRR Global, school management system, SMIS, school SaaS, academic administration, bursary MoMo OM', 1, 'ca-pub-7227721489757915', 'google.com, pub-7227721489757915, DIRECT, f08c47fec0942fa0\n', 'Unified School Governance & Academic Operations on One Cloud Platform', 'Manage admissions, timetables, grading scales, staff payroll, bursary collections via MTN MoMo and Orange Money, and parent engagement with enterprise role-based access control.', 'Subscribe Your School', ?)`,
      [now]
    );
  } else {
    await dbExecute(
      `UPDATE public_site_config
       SET adsense_enabled = 1,
           adsense_publisher_id = 'ca-pub-7227721489757915',
           ads_txt_content = 'google.com, pub-7227721489757915, DIRECT, f08c47fec0942fa0\n',
           updated_at = ?
       WHERE id = 'default' AND (adsense_publisher_id IS NULL OR TRIM(adsense_publisher_id) = '')`,
      [now]
    );
  }

  // 6. Public Informational & Policy Pages
  const pagesSeed = [
    {
      slug: 'features',
      title: 'Platform Capabilities & Duty Portals',
      metaDescription: 'Explore KRR Global role-based portals for Principals, Vice Principals, Bursars, Secretaries, HODs, Exam Officers, Librarians, Nurses, Counselors, Teachers, Students, and Parents.',
      category: 'product',
      body: `Schools do not run from one giant shared spreadsheet. Every office handles different paperwork, different deadlines, and different levels of privacy. KRR Global gives each staff role its own clean workspace while keeping student and fee records in sync.\n\n## School Leadership & Academics\n\nPrincipals, Vice Principals, Heads of Department (HODs), Exam Officers, and Academic Coordinators each sign in to a workspace built around their real daily job. Vice Principals and Secretaries can export official PDF and Word report cards whenever school policy allows it. Exam Officers check mark sheets before release, and HODs review lesson plans without seeing unrelated payroll figures.\n\n## Bursary, Mobile Money & Storekeeping\n\nThe Bursar portal tracks tuition invoices, partial installments, linked error reversals, and campus cashbooks across XAF, USD, and EUR. Built-in support for MTN Mobile Money (MoMo) and Orange Money (OM) lets schools publish clear merchant instructions and match transaction references line by line. Storekeepers track consumable stock, lab equipment, furniture, and restock requests inside their own register.\n\n## Student Support, Welfare & Registry\n\nThe School Secretary handles admissions, transfers, letters, certificates, and authorized report card exports. Separate workspaces serve Discipline Masters, Security Supervisors, Student Welfare Officers, Librarians, School Nurses, and Guidance Counselors so health notes, conduct cases, library loans, and counseling referrals stay strictly private.\n\n## Bilingual Anglophone & Francophone Support\n\nOne school workspace supports Anglophone General and Technical sections alongside Francophone General and Technical sections. Schools set up classes, streams, technical trades, term dates, subject coefficients, and remark scales from simple settings screens.\n\n## Parent & Student Services\n\nLinked parents check attendance, fee balances, cleared payment receipts, term report cards, and school notices without standing in long office queues. Students open timetables, past examination questions, study helpers, peer study rooms, and progress reports in one calm place.`,
    },
    {
      slug: 'about',
      title: 'About KRR Global',
      metaDescription: 'Learn how KRR Global builds practical school management software and publishes free plain-language guides for Nursery, Primary, Secondary, bilingual, and technical schools.',
      category: 'editorial',
      body: `KRR Global builds practical school management software and publishes free, plain-language administrative guides for nursery, primary, secondary, bilingual, and technical schools.\n\n## Why We Built KRR Global\n\nMost school offices spend far too many evenings copying marks between notebooks, checking faded mobile money confirmation texts, or retyping report cards the night before parents arrive. Software that forces every school into one rigid template only pushes secretaries right back to spreadsheets.\n\nWe built KRR Global around real campus desks. A school secretary needs fast admissions, clean class transfers, and reliable report card exports. A bursar needs numbered receipts that cannot be quietly erased, partial payment tracking, and clear family statements. A principal needs an honest picture of attendance, lesson pacing, discipline, and fee collection before Monday assembly. Each employee signs in to one dedicated portal and sees only the tools tied to their job.\n\n## Who Uses the Platform\n\nOur setup works for small single-campus private schools as well as larger campuses running Nursery, Primary, General Secondary, and Technical sections under one roof. Bilingual schools can run English and French sections side by side without paying for two disconnected systems.\n\n## How We Handle Privacy & School Data\n\nEvery subscribing school owns its student, staff, academic, and financial records. Each school's workspace is kept separated from every other school, and staff permissions restrict sensitive files to the right duty post. Passwords are stored using salted cryptographic hashing, new accounts require a password change at first sign-in, and key edits—like grade approvals, fee reversals, and export permission updates—are recorded in the school history log.\n\n## Free Practical Guides\n\nAlongside the software, our Guides & Articles library shares step-by-step checklists written around everyday school routines: checking report cards before printing, reconciling mobile money tuition payments on Friday afternoon, setting up mock exams, writing clear parent notices, running live online lessons on phones, and protecting family records.\n\nEvery guide is meant to stand on its own—useful even for schools still working on paper registers or office spreadsheets. We do not publish fake testimonials, made-up percentage claims, or copied news feeds.\n\n## Contact & Feedback\n\nKRR Global serves schools online at https://krrglobal.online. Visit our Contact page for onboarding questions, technical support, mobile money subscription confirmation, privacy requests, or corrections to any guide.`,
    },
    {
      slug: 'contact',
      title: 'Contact KRR Global Support & Onboarding',
      metaDescription: 'Contact KRR Global for school onboarding, technical support, Mobile Money subscription verification, data privacy inquiries, and Resource Center editorial feedback.',
      category: 'editorial',
      body: `Whether you are preparing to move a campus off spreadsheets, checking the status of a Mobile Money subscription reference, requesting guidance on configuring Anglophone and Francophone report cards, or pointing out a correction in one of our administration guides, our team replies to genuine inquiries directly.\n\n## How We Handle Inquiries\n\nOur published contact email, live telephone line, and office location appear beside this form and are updated directly from our administration settings. Support hours run Monday to Saturday, 08:00 – 18:00 WAT (West Africa Time). Messages sent outside office hours are reviewed on the next business morning.\n\n## Typical Response Times\n\n- **Subscription & payment reference verification:** Usually within one business day once the Mobile Money transaction ID is confirmed against our settlement record.\n- **Technical support for active school portals:** Within one business day; urgent login lockouts or examination-week export issues receive priority review.\n- **School onboarding demos & Resource Center feedback:** Within two business days.\n\n## What to Include So We Can Help Faster\n\nTo avoid back-and-forth emails, please mention your school name, your role or duty post (for example, Principal, Bursar, Secretary, or ICT Officer), the portal screen or invoice reference involved, and a short summary of what happened. For student safety and privacy, never paste student passwords, national ID numbers, or sensitive medical records into a general inquiry message.\n\n## Data Privacy & Editorial Corrections\n\nIf you previously submitted a contact inquiry and would like us to remove it, or if you spot an outdated rule in any Resource Center article, mention "Privacy Request" or "Editorial Correction" in your message subject so it reaches the right desk immediately.`,
    },
    {
      slug: 'privacy-policy',
      title: 'Privacy Policy',
      metaDescription: 'KRR Global Privacy Policy explaining institutional data ownership, student record protection, cookies, Google AdSense advertising disclosures, and your privacy rights.',
      category: 'legal',
      body: `Effective Date: January 1, 2026 · Last Updated: December 2026\n\nKRR Global ("we", "our", or "us") operates https://krrglobal.online, including our public informational website, Resource Center, and authenticated School Management Information System (SMIS). This Privacy Policy explains plainly what information is collected, why it is used, how it is protected, and how visitors and schools control their data.\n\n## 1. Public Visitors vs. Authenticated School Users\n\nWhen you browse our public pages (Home, Features, Pricing, Resources, About, Contact), you do not need to create an account. We only process information you choose to send via our Contact form or SaaS Subscription form (such as your name, email address, school name, phone number, and mobile money transaction reference).\n\nWhen a school subscribes to KRR Global, authorized administrators enter student, guardian, staff, academic, and financial records inside their isolated school tenant. KRR Global acts strictly as the technical service provider hosting those records on the school's behalf.\n\n## 2. Student & School Data Ownership\n\nEach subscribing institution retains full ownership and control of its records. We do not sell, rent, or trade student, parent, or staff personal information to marketers, data brokers, or advertisers. Authenticated portals—including student, parent, teacher, bursar, and principal dashboards—never display third-party advertisements or ad-tracking scripts.\n\n## 3. Security Practices\n\nUser passwords are stored using salted scrypt cryptographic hashing rather than plain text. Role-based access control restricts sensitive areas such as payroll, disciplinary files, clinic logs, and fee ledgers. Administrative exports, password rotations, and permission changes are tracked in immutable audit logs. Private documents use time-limited signed access rather than public directory listings.\n\n## 4. Cookies & Third-Party Advertising (Google AdSense)\n\nOn our public editorial and informational website, we use essential browser storage solely for interface preferences such as language selection and navigation state. If Google AdSense is enabled on public editorial pages, third-party vendors—including Google—use cookies to serve ads based on a visitor's prior visits to this website or other websites.\n\nGoogle's use of advertising cookies enables Google and its partners to serve ads based on visits to https://krrglobal.online and/or other sites on the Internet. Visitors may opt out of personalized advertising at any time by visiting Google Ads Settings (https://adssettings.google.com) or by managing browser cookie controls. Visitors in regions with applicable opt-out registries may also visit https://www.aboutads.info/choices/. Third-party advertising cookies are never loaded inside login pages, password-reset screens, or authenticated school workspaces.\n\n## 5. Data Retention & Your Rights\n\nSchools may request exports, corrections, or removal of institutional records subject to local education ministry archiving obligations. Visitors who submitted contact inquiries may request deletion of their contact message by contacting the active support email shown on our Contact page.\n\n## 6. Policy Updates & Contact\n\nWe update this policy when platform features, legal obligations, or advertising configurations change, and revise the date shown at the top. Questions about privacy or data handling can be sent directly through our Contact page or support email listed in the site footer.`,
    },
    {
      slug: 'terms-of-service',
      title: 'Terms of Service',
      metaDescription: 'Terms of Service governing access to https://krrglobal.online, institutional SaaS subscriptions, payment verification, acceptable use, and records stewardship.',
      category: 'legal',
      body: `Effective Date: January 1, 2026\n\nThese Terms of Service govern your use of https://krrglobal.online and any KRR Global school management workspace accessed by an institution, staff member, parent, student, or API developer.\n\n## 1. Authorized Institutional Accounts\n\nSchool accounts must be provisioned and supervised by authorized school leadership. Super Administrators and School Directors are responsible for assigning accurate duty posts, keeping role permissions up to date when staff change assignments, and deactivating accounts promptly when an employee leaves.\n\n## 2. Subscriptions & Verification\n\nInstitutions may select Starter Campus, Institutional Pro, or Enterprise Network plans on a monthly or annual billing cycle. Payments submitted through approved channels (such as MTN Mobile Money or Orange Money) activate or renew once the submitted transaction reference is verified against the platform settlement record. Incomplete or duplicate transaction references may be placed on hold pending proof of payment.\n\n## 3. Accurate Record-Keeping & Acceptable Use\n\nUsers agree not to attempt unauthorized access to another school's tenant, bypass role-based permissions, upload malicious files, scrape public content automatically at disruptive rates, or submit falsified payment receipts or academic records. Financial receipts and audit logs are maintained in append-only form; corrections must be entered as linked reversals or documented amendments.\n\n## 4. Intellectual Property & Editorial Content\n\nOriginal guides, interface designs, documentation, and software components on KRR Global remain the property of KRR Global and its licensors. Schools retain full rights to their own logos, school data, transcripts, and exported PDF or Word report cards.\n\n## 5. Availability, Backups & Limitation of Liability\n\nWe take reasonable engineering steps to keep KRR Global dependable, backed up, and accessible, including cloud database persistence and scheduled exports. Still, no online service can guarantee zero interruption. Schools are encouraged to retain periodic local archive copies of critical end-of-year transcripts and statutory financial statements.\n\n## 6. Contact\n\nQuestions about these terms may be sent through our Contact page or the support email displayed in the website footer.`,
    },
    {
      slug: 'cookie-policy',
      title: 'Cookie & Storage Policy',
      metaDescription: 'Clear overview of essential browser storage, session security, and optional Google AdSense cookies on KRR Global public pages.',
      category: 'legal',
      body: `Effective Date: January 1, 2026\n\nThis Cookie & Storage Policy explains how https://krrglobal.online uses cookies and browser storage across its public pages and school portals.\n\n## 1. Essential Functional Storage\n\nWe use lightweight browser storage strictly needed to remember interface preferences such as your chosen display language (English or French) and basic navigation state. Disabling essential browser storage may cause interface settings to reset on each visit.\n\n## 2. Authenticated Session Handling\n\nInside the school management portals, active session credentials are kept tightly scoped and expire automatically according to institutional security policies configured by the Super Admin.\n\n## 3. Analytics & Advertising Cookies on Public Pages\n\nPublic editorial pages in the Resource Center do not require sign-in and may display Google AdSense placements when enabled by the site administrator. Google and its authorized partners may place cookies to deliver relevant ads, limit repeated impressions, and measure ad performance. You can review or disable personalized advertising through Google Ads Settings (https://adssettings.google.com) or adjust cookie settings directly in your browser.\n\n## 4. Zero Ads Inside Student & School Portals\n\nAdvertising scripts and marketing cookies are intentionally excluded from login screens, account activation pages, password-reset screens, and all authenticated school dashboards.`,
    },
    {
      slug: 'disclaimer',
      title: 'Editorial & Institutional Disclaimer',
      metaDescription: 'Important disclaimer covering educational administration guides, regulatory compliance responsibilities, and external links published on KRR Global.',
      category: 'legal',
      body: `The guides, checklists, and articles published in the KRR Global Resource Center are prepared to share practical school administration workflows and operational best practices. They are intended for general informational reference only and do not constitute formal legal, accounting, tax, or Ministry of Education regulatory advice.\n\n## Institutional Responsibility\n\nEach school remains responsible for verifying that its grading scales, promotion thresholds, examination registration rules, staff contracts, fee clearance policies, and data-protection practices comply with the laws and education authority guidelines applicable in its country or region.\n\n## Examples & Sample Figures\n\nWhere an article describes a workflow (such as reconciling installment payments or setting up subject coefficients), any illustrative numbers are used strictly to clarify the arithmetic or procedure and do not represent guaranteed financial outcomes or student performance results.\n\n## External Links\n\nArticles or policy pages may link to external standards or consumer preference tools (such as Google Ads Settings). KRR Global does not control the content or availability of third-party websites. If you spot an outdated rule or factual error in any guide, please notify us via the Contact page so our editors can review and update it.`,
    },
    {
      slug: 'editorial-policy',
      title: 'Editorial Policy & Review Standards',
      metaDescription: 'How KRR Global researches, writes, fact-checks, and updates practical school management guides for administrators, bursars, teachers, and parents.',
      category: 'editorial',
      body: `Our Resource Center exists to help busy school leaders solve everyday administrative problems without wading through sales hype or vague buzzwords.\n\n## 1. Written for Real School Offices\n\nEvery guide focuses on a specific job done inside a school: verifying marks before printing report cards, matching mobile money payments against tuition ledgers, protecting confidential welfare notes, managing boarding exeat passes, running safe bus routes, or organizing technical workshop evaluations. We aim for direct steps, honest trade-offs, and clear checklists that a principal, secretary, or bursar can actually put to use on Monday morning.\n\n## 2. Originality & Accuracy\n\nArticles published on https://krrglobal.online are written originally for KRR Global. We do not scrape third-party news feeds, spin duplicate content, or fabricate customer quotes, performance percentages, or institutional endorsements. When referencing regional frameworks—such as Cameroon Anglophone and Francophone evaluation structures—we clearly distinguish common practice from individual school policy.\n\n## 3. Corrections & Updates\n\nEducation ministries revise calendars, examination formats, and reporting requirements over time. We review guides periodically and update sections whenever workflows or platform capabilities change. Readers who notice an error or want to suggest a practical school-administration topic can reach us through the Contact page with the article title and note.\n\n## 4. Separation of Editorial & Advertising\n\nWhere public Resource Center pages display Google AdSense advertisements, editorial recommendations remain completely independent from ad delivery. We do not place ads inside login pages, account utility flows, error screens, or private school dashboards.`,
    },
  ];

  for (const pg of pagesSeed) {
    await dbExecute(
      `INSERT INTO public_pages (slug, title, meta_description, category, body_markdown, is_published, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, 'system', ?)
       ON CONFLICT (slug) DO NOTHING`,
      [pg.slug, pg.title, pg.metaDescription, pg.category, pg.body, now]
    );
    // Safely upgrade older shorter seed pages when never manually customized
    await dbExecute(
      `UPDATE public_pages
       SET title = ?, meta_description = ?, category = ?, body_markdown = ?, updated_at = ?
       WHERE slug = ? AND updated_by = 'system' AND LENGTH(body_markdown) < ?`,
      [pg.title, pg.metaDescription, pg.category, pg.body, now, pg.slug, pg.body.length - 50]
    );
    // Remove stale hardcoded placeholder telephone lines inside the system contact page
    if (pg.slug === 'contact') {
      await dbExecute(
        `UPDATE public_pages
         SET body_markdown = ?, updated_at = ?
         WHERE slug = 'contact' AND updated_by = 'system' AND body_markdown LIKE '%670 000 100%'`,
        [pg.body, now]
      );
    }
  }

  // 7. Original Practical Guides for Schools, Teachers & Parents
  const articlesSeed = [
    {
      id: 'art_001',
      slug: 'building-auditable-school-bursaries-with-mobile-money',
      title: 'Building Honest, Traceable School Bursaries with MTN MoMo and Orange Money',
      category: 'Financial Governance',
      summary: 'A practical way for schools to accept mobile money tuition payments, verify transaction IDs, handle partial installments, and keep an honest cashbook.',
      body: `Walk into almost any school bursary in Yaounde, Douala, Bamenda, or Buea during registration week and you will see the same bottleneck: parents holding up phones with mobile money confirmation messages while a clerk tries to copy transaction numbers into a spiral notebook. Mobile money makes paying tuition far safer than carrying envelopes of cash, yet informal tracking creates headaches weeks later when a family asks for an accurate balance statement or an auditor reviews the term cashbook.\n\n## Start with Dedicated School Collection Channels\n\nBefore the academic year opens, publish one official merchant line for MTN Mobile Money and one for Orange Money, along with exact USSD dialing steps and the registered account name parents should verify on their phone screens before confirming a transfer. Avoid routing school fees through personal staff phone numbers. When tuition lands in dedicated institutional accounts, matching bank or mobile money statements against your cashbook takes twenty minutes at the end of the day instead of consuming an entire Saturday.\n\n## Tie Every Transaction Reference to an Itemized Invoice\n\nA screenshot or forwarded SMS on its own is not an official receipt. Every posted payment should capture the unique transaction reference, provider code (MoMo or OM), payer phone number, payment date, student identifier, and exact fee category being settled—whether registration, first installment, PTA levy, laboratory fee, examination registration, or school bus transport. Enforcing uniqueness on transaction references automatically stops the same SMS screenshot from being credited twice.\n\n## Handle Partial Payments and Sibling Transfers Cleanly\n\nReal families rarely pay the entire annual bill in one lump sum. A parent may send 45,000 XAF toward a 75,000 XAF installment on Monday and bring the remaining 30,000 XAF two weeks later. Record each deposit at its exact verified value so the remaining balance recalculates automatically. When one parent settles tuition for two or three siblings in a single transfer, split the verified sum across each child's individual invoice while linking every split receipt back to the same parent transaction ID and explaining the allocation in the receipt notes.\n\n## Never Delete Mistaken Entries\n\nClerical mistakes happen, especially when registration queues stretch past lunch. The tempting shortcut is deleting a row from a spreadsheet and retyping it. That habit destroys accounting integrity and makes honest bursars look suspicious during year-end reviews. An honest, traceable bursary locks posted receipts permanently and corrects errors through a linked reversal voucher that captures who requested the reversal, who authorized it, when it occurred, and why.\n\n## Run a Short End-of-Day Reconciliation Ritual\n\nClose collection intake at a predictable hour—such as 15:30—and compare the mobile money history directly against your pending verification queue before going home. Separate data entry from exception approval whenever you have at least two office staff: an assistant logs pending references, and the Bursar or Principal signs off on verified postings and reversals.\n\n## Give Families Clear Running Statements\n\nWhen verified parents can sign in to view cleared receipts alongside remaining installment balances and upcoming due dates, repetitive visits and tense phone calls outside the bursary window drop sharply. Clear numbers protect school cashflow and build long-term trust across the parent community.`,
      authorName: 'KRR Global Team',
      readMinutes: 7,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_002',
      slug: 'designing-flexible-academic-structures-across-curricula',
      title: 'Designing Flexible Academic Structures Across Primary, Form, and Sixth-Form Curricula',
      category: 'Academic Administration',
      summary: 'Why school software should let directors configure calendars, class levels, assessment weights, and subject coefficients rather than forcing rigid templates.',
      body: `Few schools fit cleanly inside a one-size-fits-all template. A bilingual institution often runs three terms inside its nursery and primary block, paired sequences inside trimesters for secondary students, and specialized arts or science subject combinations for Lower and Upper Sixth. Add technical workshops—where practical bench projects matter as much as written theory—and rigid software quickly breaks down.\n\n## Separate Academic Policy from Software Code\n\nWhen class names, evaluation periods, promotion thresholds, and pass marks are hardcoded, every small ministry update or internal school improvement turns into a frustrating workaround. Shifting continuous assessment from 30% to 40%, splitting a crowded Form 3 into three arms (A, B, and C), or introducing a new computer science stream should never force teachers back to manual spreadsheets.\n\nA flexible academic setup keeps those decisions with the Principal, Vice Principal, and Academic Coordinator. Sections, education types (General or Technical), academic years, terms, sequences, grading intervals, and subject coefficients all live as editable settings.\n\n## Treat Coefficients and Active Credit Weights Seriously\n\nIn coefficient-weighted systems, core subjects carry much greater weight than minor electives. A student scoring 15/20 in Mathematics (coefficient 5) earns 75 weighted points, whereas 15/20 in a coefficient-1 elective earns 15 points. Software must compute totals transparently: multiply each raw mark by its assigned coefficient, sum the weighted points, and divide strictly by the active total coefficients taken by that learner. Exempt or optional subjects that the student does not sit must never drag down the divisor unfairly.\n\n## Map Assessment Methods to Real Subjects\n\nNot every subject shares the same grading rhythm. Core written subjects may rely on two sequence tests plus a terminal exam. Technical trades often pair theory papers with scored practical workshop tasks. Languages may track oral comprehension alongside written composition. Configuring assessment components at the subject or programme level produces realistic averages without forcing teachers into awkward conversion charts.\n\n## Preserve Every Outgoing Academic Year as a Read-Only Archive\n\nBefore promoting classes every July or August, lock and archive the outgoing academic year. That preserves historical report cards, old grading legends, former class arms, and retired subject names exactly as families originally received them. Even if next September introduces a revised timetable or updated coefficient table, past transcripts requested five years later will stay accurate.\n\n## Audit Your Setup Before Teachers Enter Marks\n\nSet aside one afternoon before the first sequence opens for the Vice Principal and Academic Coordinator to test every class arm against one checklist: Are all core and elective subjects linked? Do coefficient totals match school policy? Are pass marks and competency labels set in both English and French where needed? Fixing a setup slip in September takes two minutes; fixing it after printing 800 report cards in December takes days.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: CLASS_IMG,
    },
    {
      id: 'art_003',
      slug: 'role-based-access-control-for-student-safeguarding',
      title: 'Role-Based Access Control and Student Safeguarding in Modern Schools',
      category: 'Governance & Security',
      summary: 'How clear duty-post permissions protect student privacy, separate confidential discipline and health notes, and reduce accidental edits across campus offices.',
      body: `A single shared administrator password taped behind an office monitor is one of the fastest ways for a school to lose control of sensitive records. When every employee signs in with the same master login, nobody can confirm who changed a mark, exported a class list, read a confidential counseling note, or adjusted a staff salary figure.\n\n## Mirror Real Campus Duty Posts\n\nEffective access control follows the way a healthy school already divides responsibility. A classroom teacher needs class rosters, attendance registers, lesson-plan submissions, and mark entry screens strictly for their assigned subjects. They do not need access to bursary payroll runs, fee hardship letters, or another teacher's disciplinary review.\n\nEqually important, specialist offices need clean boundaries: the Discipline Master documents behavioral incidents and hearing schedules; the School Nurse tracks infirmary visits, allergy alerts, and guardian pickup notes; the Guidance Counselor handles academic stress referrals and career mentoring; the Storekeeper manages consumables and asset loans; and the Bursar handles invoicing and payment verification. Separating those workspaces protects student dignity and limits accidental mistakes.\n\n## Apply Least Privilege Without Blocking Daily Work\n\nRestricting access should never slow down legitimate jobs. Review permissions with each department head at the start of the academic year. If the School Secretary and Vice Principal handle official report card PDF and Word exports, grant export authority explicitly through policy—while keeping delete, audit-log, and role-management authority strictly with the Principal or Super Administrator.\n\n## Make Onboarding and Offboarding Routine\n\nEvery new staff hire should receive a personal account using a temporary credential that enforces a password change on first sign-in. Never recycle an outgoing teacher's account for their replacement, because doing so blurs past audit trails. On an employee's final day—whether teacher, intern, clerk, or security guard—deactivate their login immediately so former staff cannot access student contacts or internal announcements over the holidays.\n\n## Treat Audit Logs as Protection for Honest Staff\n\nPeople sometimes worry that activity logging means leadership distrusts teachers. In practice, locked history logs protect honest employees just as much as they protect students. If a parent questions an altered grade or a missing payment reversal, school leaders can see the exact timestamp, user account, and reason entered—resolving disputes calmly with facts instead of rumors.\n\n## Run One Quick Permission Review Each Term\n\nBefore every new term starts, print or scan the active staff role table: verify temporary acting titles (such as an acting HOD covering maternity leave), confirm departing staff accounts are closed, and double-check that parent accounts remain linked strictly to verified children.`,
      authorName: 'KRR Global Team',
      readMinutes: 7,
      coverImage: HERO_IMG,
    },
    {
      id: 'art_004',
      slug: 'cloud-readiness-checklist-for-school-digitization',
      title: 'Cloud Readiness Checklist: Moving School Records to Managed Databases Safely',
      category: 'School Technology',
      summary: 'Practical checks every school administrator and IT officer should run before retiring paper registers or desktop-only school databases.',
      body: `School records outlive every single laptop in the office. Former scholars routinely return ten or fifteen years after graduation requesting certified transcripts, leaving certificates, or proof of attendance for scholarship committees, university admissions, and passport offices. Storing all of that institutional memory on one desktop hard drive invites heartbreak the moment a power surge, theft, or disk failure occurs.\n\n## Separate Structured Data from Scanned Files\n\nDependable cloud architectures store records according to how they are used. Structured information—student profiles, enrollments, marks, attendance logs, invoices, receipts, and timetables—belongs in a managed relational database such as PostgreSQL so searches, averages, and audits remain fast and consistent. Binary documents—scanned birth certificates, student portraits, PDF report cards, signed letters, and medical forms—belong in dedicated object storage paired with access controls and file integrity checks.\n\n## Prepare Reliable Connectivity Fallbacks\n\nInternet connections drop occasionally in every town. Before switching critical daily tasks online, ask how your offices stay productive during a two-hour outage. Keep a practical fallback plan: printed blank attendance slips ready for morning roll call, a mobile hotspot reserved for the bursary and exam office during peak deadlines, and an installable Progressive Web App shell so commonly viewed screens load rapidly even over slower mobile networks.\n\n## Clean Up Historical Records Before Migration\n\nDigitizing messy paper lists only produces faster confusion. Assign a small cleanup window before importing records: standardize student surnames against birth certificates, merge duplicate parent phone numbers, confirm current class placements, and archive graduated cohorts separately from active learners.\n\n## Verify Backups by Actually Opening Them\n\nSeeing a green "backup scheduled" badge means very little if nobody has tested restoring the file. Once every term, download a verified archive snapshot—checking total student count, term report-card PDFs, and fee ledger totals—and confirm the files open cleanly on a separate machine.\n\n## Run One Parallel Term Before Retiring Paper\n\nResist the pressure to throw away paper registers on day one. Run your cloud system alongside existing attendance books and mark sheets for at least half a term—or one full examination sequence. Small mismatches, such as misspelled student names, missing guardian numbers, or wrong subject coefficients, show up early during a parallel pilot and are easy to fix before final report cards reach parents.\n\n## Document Who Owns Domain, Hosting, and Admin Recovery\n\nMake sure the school proprietor and Principal—not solely an outside contractor—hold verified access to the institution's domain settings, cloud storage account, and recovery email addresses. Continuity protects the school even when IT staff change jobs.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: HERO_IMG,
    },
    {
      id: 'art_005',
      slug: 'anglophone-and-francophone-report-cards-cameroon-guide',
      title: 'Structuring Anglophone and Francophone Report Cards Side by Side',
      category: 'Academic Administration',
      summary: 'How bilingual schools organize sequences, terms, coefficients, competency remarks, and bilingual headers inside one unified report card workflow.',
      body: `Running a truly bilingual school in Cameroon means honoring two respected academic traditions under one roof. Families with children enrolled in both the Anglophone and Francophone sections expect report cards that match the conventions teachers, parents, and regional inspectors actually recognize—not awkward word-for-word translations.\n\n## Respect the Structural Differences\n\nIn the Francophone subsystem, secondary assessments typically run on a /20 scale across paired sequences inside each trimestre (for example, Sequence 1 and Sequence 2 forming Term 1), weighted by official subject coefficients, and paired with competency appreciation labels (such as CNA, CA, CBA, and CTBA) plus class rank, class average, and min/max indicators. In the Anglophone subsystem, schools commonly combine continuous assessment (CA) and terminal examination scores to produce a total out of 100 or a /20 equivalent, paired with clear letter grades or competency remarks, subject averages, and teacher initials.\n\n## Avoid Running Two Disconnected Software Systems\n\nMany bilingual schools fall into the trap of keeping one spreadsheet workbook for Section Anglophone and a completely different program for Section Francophone. That doubles the secretary's formatting work, creates conflicting student counts during inspections, and forces the Principal to assemble school-wide summaries by hand.\n\nA centralized academic engine lets each section retain its own language, evaluation columns, passing mark, grading intervals, and remark descriptors while sharing one student registry, attendance tracker, staff directory, and bursary ledger.\n\n## Essential Elements on Every Official Printed Report Card\n\n- **Institutional header:** School crest, motto, ministry reference header, bilingual campus name, and live office contact information.\n- **Student identity block:** Portrait photo, matriculation number, date and place of birth, class, section, gender, repeat status, and academic period.\n- **Subject evaluation table:** Grouped clearly into core, specialty, or practical modules showing raw marks, coefficients, weighted totals, rank or class average, teacher initials, and short constructive remarks.\n- **Attendance & conduct panel:** Days or hours absent (justified vs. unjustified), lateness count, disciplinary warnings or merits, and class teacher commentary.\n- **Bilingual grading legend:** Plain explanation of letter grades, remark codes, and competency acronyms so parents can understand progress without phoning the office.\n- **Approval & authenticity footer:** Signature blocks for Class Teacher, Vice Principal or Exam Officer where applicable, and Principal/Headteacher, plus an export timestamp or verification reference code.\n\n## Keep Language Natural Across Both Sides\n\nReview automated remark banks in both English and French with actual subject teachers before locking the template. A French remark should read like natural school French ("Travail régulier, peut encore approfondir"), just as an English remark should sound encouraging and clear ("Steady progress; practice timed problem-solving before mocks"). Thoughtful wording shows families how much care your school puts into every detail.`,
      authorName: 'KRR Global Team',
      readMinutes: 7,
      coverImage: CLASS_IMG,
    },
    {
      id: 'art_006',
      slug: 'how-secretaries-and-vice-principals-should-verify-term-reports',
      title: 'Pre-Release Report Card Checklist for School Secretaries and Vice Principals',
      category: 'Academic Administration',
      summary: 'A calm, repeatable review routine before exporting PDF and Word report cards for an entire school term.',
      body: `Nothing erodes parent confidence faster than discovering a missing Mathematics mark, a misspelled surname, or the wrong teacher signature after 600 report cards have already been printed and handed out on closing day. In well-run schools, the Vice Principal and School Secretary share a calm, repeatable verification pass before releasing any batch.\n\n## Step 1: Confirm Mark-Entry Completeness by Class and Subject\n\nOpen each class roster against its complete list of assigned subjects—including optional languages, technical workshops, and religious or citizenship studies. Flag every blank score explicitly. A blank cell should never turn silently into a zero; determine whether the learner had an excused medical absence, transferred in mid-sequence, or whether the subject teacher simply forgot to save the sheet.\n\n## Step 2: Scan for Scale Errors and Outliers\n\nSort class averages quickly from lowest to highest. If an entire Form 4 class posts a Chemistry average of 3.2 out of 20—or an unbelievable 19.6 out of 20—stop immediately. Nine times out of ten, a mark was typed out of 100 instead of 20, or a subject coefficient was entered wrongly. Catching a single scale mismatch before printing saves reams of paper and uncomfortable parent meetings.\n\n## Step 3: Verify Names, Portraits, and Language Mode\n\nSpot-check student names against official admissions files so birth-certificate spellings stay consistent from Form 1 right through graduation transcripts. Verify that uploaded portraits are upright, clear, and matched to the right scholar, and confirm each section exports in its intended language (English, French, or Bilingual). When a particular diploma or bilingual transfer sheet needs slight formatting tweaks, exporting an editable Word (.docx) copy for authorized staff makes careful proofreading straightforward before locking the final PDF.\n\n## Step 4: Cross-Check Attendance and Conduct Summaries\n\nCompare justified and unjustified absence counts with the Discipline Master and Class Teacher sheets. A scholar who spent a week in the clinic with a signed medical excuse should never see unexplained truancy printed on their report card.\n\n## Step 5: Print One Sample Per Class Before Batch Export\n\nBefore running hundreds of copies, print a single test A4 report card from each section. Hold it up at arm's length and check margins, crest crispness, page breaks, signature legibility, and footer spacing. Fixing a cramped column on page one takes thirty seconds; reprinting an entire school batch takes hours and wastes toner.\n\n## Step 6: Lock Approved Batches & Enforce Export Permissions\n\nOnce the Principal signs off, switch the batch from draft to approved so routine mark edits close. Keep PDF and Word export permissions tightly assigned through Super Admin policy—typically Principal, Vice Principal, School Secretary, Exam Officer, HOD, and Academic Coordinator—and leave audit logging enabled so every export records who generated it and when.`,
      authorName: 'KRR Global Team',
      readMinutes: 7,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_007',
      slug: 'mtn-momo-and-orange-money-school-fee-reconciliation-guide',
      title: 'Step-by-Step Daily Reconciliation for MTN MoMo and Orange Money Tuition Payments',
      category: 'Financial Governance',
      summary: 'A realistic end-of-day routine for bursars handling dozens of mobile money transfers, family split payments, and reversed SMS alerts.',
      body: `During peak fee deadlines—September registration, January second installment, and March mock-exam clearance—a school bursar can receive fifty or more mobile money transfers before noon. Without a calm daily closing routine, small mismatches snowball into a tangled backlog by Friday afternoon.\n\n## Establish a Fixed Daily Cutoff Hour\n\nPick a realistic posting cutoff—such as 15:30 each school day—and tell parents clearly in registration notices. Transfers confirmed before the cutoff are reviewed and posted the same afternoon; later evening transfers roll into the next morning's batch. Predictable timing lowers stress in the office and prevents parents from calling repeatedly at 20:00 asking why their receipt is not yet visible.\n\n## Match Provider History Line by Line\n\nOpen your official MTN Mobile Money and Orange Money merchant histories side by side against the queue of submitted payment references. Verify four fields before clicking approve on any receipt: exact transaction reference ID, exact amount received (after checking who paid carrier fees), transfer date, and sender phone number. Never rely solely on a cropped screenshot sent over messaging apps.\n\n## Watch for Four Common Mismatches\n\n1. **Partial payments:** A parent transfers 45,000 XAF toward a 75,000 XAF installment. Post the exact verified amount received and show the remaining 30,000 XAF balance clearly on the receipt—never mark an installment cleared until the full sum arrives.\n2. **Combined sibling transfers:** One parent pays for two or three children in a single mobile money transfer. Split the verified total across each child's invoice while referencing the same parent transaction ID plus clear allocation notes (for example, Child A: 40,000 XAF; Child B: 35,000 XAF).\n3. **Missing or misspelled student name:** Some parents type only their own nickname in the transfer note. Cross-check the sender phone number against linked guardian records and confirm the child's class before posting.\n4. **Duplicate submissions:** Parents occasionally tap Submit twice when cellular data stalls. Enforcing uniqueness on transaction references automatically catches duplicates before they double-credit a ledger.\n\n## Reconcile Carrier Reversals & Wrong-Number Transfers\n\nIf a mobile network reverses a transfer or a family accidentally pays an old personal line, document the event immediately with a short written note attached to the pending record rather than leaving it hanging open indefinitely. Clear trails save hours when parents bring receipts back months later.\n\n## Separate Entry from Final Approval\n\nWhenever your school has more than one office staff member, let an assistant prepare the daily queue while the Bursar or Principal signs off on verified totals and any linked reversal vouchers. At the end of each week, compare total verified digital receipts against the merchant wallet balance; any unexplained difference should be investigated while everyone still remembers the week's transactions.`,
      authorName: 'KRR Global Team',
      readMinutes: 7,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_008',
      slug: 'preventing-exam-mark-alterations-and-grade-disputes',
      title: 'Preventing Unauthorized Mark Alterations and Handling Grade Disputes Fairly',
      category: 'Governance & Security',
      summary: 'Simple controls—entry windows, HOD verification, and documented amendments—that keep terminal examination results credible.',
      body: `Few issues damage a school's reputation more quickly than rumors that examination marks changed quietly after exams closed. Interestingly, most real-world grade disputes do not start from deliberate misconduct; they start from informal editing habits, missing deadlines, lost script envelopes, and undocumented hand-written corrections.\n\n## Publish Three Separate Examination Dates\n\nEvery examination calendar should separate three clear milestones: the deadline for teachers to finish raw mark entry, the verification window for Heads of Department (HODs) and the Examination Officer to review class broadsheets, and the official release date authorized by the Principal. Once the entry window closes, teacher screens shift to read-only so stray accidental edits cannot creep in during layout checks.\n\n## Spot-Check Raw Scripts Against Entered Marks\n\nEven careful teachers occasionally transpose digits when tired late at night—typing 14 instead of 41, or skipping one row and shifting five students down by a line. Before locking any broadsheet, have each HOD randomly pull five graded scripts per class and compare the paper cover score directly against the digital entry. That simple ten-minute sample catches systemic row shifts early.\n\n## Require Documented Amendment Notes After Lock\n\nReal errors still surface occasionally after a lock closes. Handle them calmly through a formal change request showing the original score, corrected score, brief reason (for example, "addition error on question 4 verified on script"), requesting teacher, and approving Exam Officer or Vice Principal. Permanent audit logs prove the school followed fair rules rather than hiding changes.\n\n## Offer a Short, Respectful Appeal Window\n\nAfter report cards go home, publish a predictable three-to-five-day window during which students or parents may request a script recount through the secretary or exam office. Require the request in writing and log the outcome clearly—whether unchanged or amended. Families accept disappointing grades far more readily when they see an orderly, respectful process behind the numbers.\n\n## Protect Paper Scripts Until Appeals Close\n\nStore graded examination scripts in labeled class bundles inside a locked exam room at least until the appeal window closes and the next term begins. Having the original paper available settles any question in two minutes without awkward speculation.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: CLASS_IMG,
    },
    {
      id: 'art_009',
      slug: 'principal-weekly-oversight-checklist-for-secondary-schools',
      title: 'A Principal’s Practical Monday-to-Friday Oversight Checklist',
      category: 'School Leadership',
      summary: 'How school heads keep tabs on attendance, lesson delivery, discipline, and cashbook health in under 30 minutes a day.',
      body: `A Principal cannot sit in every classroom, check every receipt by hand, and answer every gate phone call—yet waiting until week twelve of the term to discover a stalled syllabus or falling tuition collection is far too late. A concise Monday-to-Friday rhythm keeps surprises small, staff supported, and standards steady across campus.\n\n## Monday: Attendance Patterns & Uncovered Classes\n\nBegin the week scanning class attendance summaries rather than reading every single roster line. Notice which forms show unusually steep absences and confirm that any teacher on approved leave has clear substitute coverage assigned for the morning. Idle classrooms on Monday quickly turn into noise and lost instructional time for the whole week.\n\n## Tuesday: Lesson Plans & Syllabus Pacing\n\nCheck concise departmental summaries compiled by your HODs and Academic Coordinator. Pay extra attention to external examination cohorts—such as Form 5, Upper Sixth, Troisième, and Terminale—where losing two weeks in October creates painful rush and stress before mock exams in March.\n\n## Wednesday: Student Welfare, Health & Conduct\n\nHold a brief twenty-minute huddle with the Discipline Master, School Nurse, Boarding Master (if applicable), and Guidance Counselor. Look past isolated incidents for quiet patterns: repeated lateness on one bus route, rising clinic visits linked to water or sanitation, or a sudden drop in attendance for one previously reliable learner. Early supportive contact with families prevents far bigger crises.\n\n## Thursday: Bursary Health & Supply Requisitions\n\nReview weekly verified fee collections against expected term milestones, sign off on any justified reversal vouchers or fee-plan exceptions, and prioritize urgent stock requisitions submitted by the Storekeeper and Lab Technician—exam paper, chalk, lab reagents, workshop materials, or first-aid supplies. Keeping teachers supplied builds goodwill faster than motivational speeches.\n\n## Friday: Clear Notices & Next Week's Calendar\n\nSend out short, readable announcements to parents and staff before the weekend closes so families actually prepare for upcoming tests, visiting days, uniform checks, or fee deadlines. Close the desk by confirming gate security schedules, sports fixtures, and assembly timing with the Secretary and Vice Principal.\n\n## Why Short Rhythms Outperform End-of-Term Audits\n\nWhen leadership checks a few honest signals every week instead of launching panicked audits right before exams, staff feel coached rather than policed. Small snags stay small, and the Principal finishes the term with energy left for strategic planning and parent relationships.`,
      authorName: 'KRR Global Team',
      readMinutes: 7,
      coverImage: HERO_IMG,
    },
    {
      id: 'art_010',
      slug: 'building-a-transparent-parent-portal-for-tuition-and-attendance',
      title: 'Building a Transparent Parent Portal Without Creating Extra Office Work',
      category: 'Parent Engagement',
      summary: 'How schools cut repetitive phone calls and office queues by publishing clear attendance, fee statements, and report cards to verified guardians.',
      body: `Ask any School Secretary what consumes half of a busy Tuesday morning and the answer is almost always routine status calls: "Did my child get to school this morning?", "How much is still left on the second installment?", "Have report cards been released yet?" A straightforward Parent Portal answers those ordinary questions instantly while keeping staff free for conversations that truly need a human touch.\n\n## Verify Guardian Links Before Unlocking Records\n\nChild privacy always comes ahead of convenience. When parents register online, hold the account in pending verification until the office confirms the guardian's phone number, email address, and exact relationship to each linked student. Once verified, a family with three children spread across nursery, primary, and secondary can review every child's timetable, attendance, and receipts inside one unified parent login.\n\n## Write in Plain, Bilingual Language\n\nAvoid internal accounting jargon and cryptic software abbreviations. Families want to read four numbers clearly: Total Billed, Total Verified, Balance Remaining, and Next Due Date—paired with clear English and French notices whenever your campus serves bilingual households. Make receipt numbers easy to read and print on mobile phones.\n\n## Set Predictable Posting Hours\n\nParents appreciate knowing when updates go live. Publish simple office expectations at orientation: morning attendance appears by 10:00, verified Mobile Money payment receipts post within one working day, and term report cards unlock on the announced closing date. Predictable posting dramatically reduces anxious follow-up texts.\n\n## Keep Notifications Concise and Respectful\n\nReserve urgent alerts for genuine matters—unexpected early dismissal, clinic pickup requests, bus delays, or missed attendance—so parents never start muting school messages. Pair digital notices with a clean paper or noticeboard summary for households with limited mobile data.\n\n## Measure Success by Calmer Queues\n\nYou know a parent portal is genuinely working when registration week queues shrink, parents arrive at the bursary holding exact balance printouts instead of conflicting guesses, and phone calls shift from basic status checks toward meaningful conversations about student learning.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_011',
      slug: 'school-fee-clearance-policies-that-protect-student-dignity',
      title: 'Designing School Fee Clearance Policies That Protect Both Budgets and Student Dignity',
      category: 'Financial Governance',
      summary: 'How private schools balance timely tuition collections with clear installment schedules, private reminders, and respectful communication.',
      body: `Private schools depend on timely tuition payments to pay teachers fairly on schedule, maintain science laboratories, restock libraries, and keep electricity and clean water running. At the same time, reading out unpaid fee lists during morning assembly embarrasses children for financial arrangements entirely outside their control—and rarely makes parents pay faster.\n\n## Publish the Complete Fee Schedule Before Enrollment\n\nBefore admission forms are signed, publish total annual tuition, exact installment amounts, calendar due dates, and every optional or extra levy—uniforms, laboratory materials, boarding, bus transport, or mock examination registration. Surprise mid-term charges damage family trust far more than honest upfront pricing.\n\n## Send Private, Polite Reminders Directly to Guardians\n\nShift collection reminders away from children and classroom blackboards directly to verified parents and guardians. A short, polite notice sent 14 days, 7 days, and 3 days before an installment falls due—listing the exact remaining balance, official MTN MoMo or Orange Money merchant instructions, and bursary office hours—clears a large share of late balances calmly without confrontation.\n\n## Offer Written Payment Plans for Temporary Hardship\n\nReliable families occasionally face genuine setbacks—a delayed salary, hospital bill, or family bereavement. Instead of making verbal promises nobody remembers next month, document a realistic short-term payment commitment approved by the Principal and Bursar. Written plans keep the child learning continuously while giving the school an honest cashflow forecast.\n\n## Keep Clearance Rules Consistent and Transparent\n\nWhen exemptions, sibling discounts, or staff-child waivers exist, record them formally inside the student's fee profile rather than leaving unrecorded side agreements. Consistent rules protect school leadership from accusations of favoritism and make year-end bursary audits straightforward.\n\n## Link Clearance Respectfully to Administrative Milestones\n\nCommunicate clearly in advance which milestones require settled balances (for example, collecting non-statutory graduation gowns or re-enrolling for the new academic year) while ensuring every interaction between office staff and families stays courteous and dignified.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_012',
      slug: 'managing-school-discipline-and-student-welfare-confidentially',
      title: 'Managing School Discipline, Clinic Logs, and Counseling Confidentially',
      category: 'Student Welfare',
      summary: 'Why separating incident records, medical visits, and guidance referrals helps schools support struggling learners with fairness and discretion.',
      body: `A student arriving late three mornings in a row might be skipping school deliberately—or they might be helping care for an unwell younger sibling, recovering from malaria, or trying to avoid bullying along the road from the bus stop. Separating punitive conduct logs from supportive welfare, infirmary, and guidance records lets a school care for the whole child without broadcasting sensitive family details across the staffroom.\n\n## Divide Responsibilities Clearly Across Support Offices\n\n- **Discipline Master:** Records behavioral incidents, objective witness accounts, warnings, parent summons, and recommended sanctions awaiting Principal approval.\n- **School Nurse / Clinic:** Maintains brief infirmary visit logs, basic triage observations, allergy alerts, emergency guardian pickup notes, and medical clearance reminders on a strict need-to-know basis.\n- **Guidance Counselor:** Tracks academic stress referrals, attendance check-ins, career advice sessions, and confidential mentoring schedules privately.\n- **Student Welfare Officer:** Coordinates home follow-ups, safeguarding concerns, and practical support plans between families and school leadership.\n\n## Stick to Observable Facts, Not Labels\n\nWhen logging an incident or welfare check-in, staff should write plain, observable facts: date, time, location, who was present, what happened, and the agreed next step. Avoid loaded adjectives or speculation about a student's character or home life. Objective records stay fair to the child, hold up constructively during parent conferences, and make handovers smooth if another officer takes over next year.\n\n## Coordinate Quietly When Patterns Overlap\n\nConfidentiality does not mean working in silence. If the School Nurse notices a boarder visiting three times in one week complaining of stomach aches before afternoon exams, a respectful private flag to the Counselor or Welfare Officer invites a supportive check-in—without disclosing medical notes to general teaching staff.\n\n## Store Sensitive Files Away from General Offices\n\nEnsure counseling notes, medical alerts, and unresolved safeguarding cases never sit inside open filing trays or shared teacher spreadsheets. Strict role-based portals keep trust high among both students and parents so learners actually feel safe asking adults for help early.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: CLASS_IMG,
    },
    {
      id: 'art_013',
      slug: 'running-technical-and-vocational-education-assessments',
      title: 'Practical Assessment Setup for Technical and Vocational Education Schools',
      category: 'Academic Administration',
      summary: 'Tips for tracking theory exams, workshop practicals, tools, and consumables across technical trades such as Building Construction, Electricals, and Tailoring.',
      body: `Technical and vocational schools carry a daily workload that generic academic software often ignores. A learner training in Building Construction, Electrical Power Systems, Automobile Mechanics, Carpentry, Accounting, or Fashion & Tailoring is judged not only on written examination essays, but also on hands-on workshop precision, blueprint reading, tool care, and safety discipline.\n\n## Weight Theory and Practical Transparently\n\nVocational trades frequently blend written theory with hands-on workshop scores—for example, 40% theory paired with 60% practical execution, or continuous bench tests leading into a termly capstone project. Documenting those exact weights clearly inside your academic setup prevents arguments over how final averages are built and gives education inspectors straightforward documentation during campus visits.\n\n## Track Workshop Tools and Consumables Ahead of Exams\n\nA practical examination cannot stall because timber offcuts, welding rods, copper wire, resistors, or sewing thread ran short on Tuesday morning. Linking workshop heads directly to the Storekeeper's stock register lets technical teachers submit consumable requisitions three to four weeks before mock or national practicals. Logging borrowed hand tools out and back in after each class cuts unexplained losses dramatically.\n\n## Include Safety Habits Inside Evaluation Rubrics\n\nEmployers and apprenticeship sponsors care deeply about safe work habits. Allocate explicit checklist items inside practical grading rubrics for wearing protective gear, keeping benches orderly, handling electrical panels safely, and shutting down machinery cleanly after use.\n\n## Present Meaningful Competency Remarks on Report Cards\n\nNumeric averages alone rarely tell a parent or future sponsor what a technical student can actually execute independently. Pairing weighted marks with short concrete remarks—"wires single-phase circuits accurately; needs steadier pace on blueprint scaling"—turns a technical report card into a genuinely useful career credential.\n\n## Maintain Machine Maintenance Logs\n\nRecord servicing dates, blade replacements, calibration checks, and safety faults for major workshop machines alongside practical timetables. Reliable equipment protects both learner safety and exam fairness.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: HERO_IMG,
    },
    {
      id: 'art_014',
      slug: 'preparing-your-school-for-a-cloud-smis-transition',
      title: 'How to Prepare Your School Staff for a Smooth Digital Transition',
      category: 'School Leadership',
      summary: 'A step-by-step rollout plan covering clean student data, duty-post assignments, short role training, and first-term feedback.',
      body: `Selecting school software is usually the easiest step in modernization; helping busy teachers, secretaries, bursars, and department heads adopt it calmly every day takes genuine rollout planning. Institutions that succeed treat digitization as a collaborative term project rather than a surprise announcement handed out on opening Monday.\n\n## Clean Core Lists Before Anything Gets Imported\n\nBefore entering live data, ask the School Secretary to reconcile one master list of active classes, student full names (matching official birth certificates), dates of birth, sections, and at least one reachable guardian phone number per family. Messy records imported in September turn into months of fixing duplicate profiles.\n\n## Assign Duty Posts Before Scheduling Training\n\nConfigure every staff member's exact portal—Principal, Vice Principal, Bursar, Secretary, HOD, Exam Officer, Academic Coordinator, Discipline Master, Security Supervisor, Welfare Officer, Librarian, Nurse, Counselor, Storekeeper, Lab Technician, Boarding Master, Sports Master, Transport Officer, Cafeteria Manager, ICT Officer, or Teacher—before running hands-on demos. When a teacher logs in and sees only their classes, attendance sheet, and mark entry tools instead of thirty intimidating admin tabs, hesitation fades within minutes.\n\n## Train by Real Task, Not by Menu Tour\n\nSkip long slide presentations walking through every single icon. Run focused 30-minute practice drills by role: teachers submit one sample roll call and three marks; the secretary admits one sample transfer and previews a PDF report card; the bursar records one mobile money payment and practices a linked reversal note; the librarian logs one book loan and return.\n\n## Appoint One Friendly Peer Champion per Wing\n\nIdentify one patient, comfortable teacher in each wing (Primary, Anglophone Secondary, Francophone Secondary, Technical) whom colleagues can tap for quick questions during break. Colleagues ask peers honest questions far more freely than calling an outside vendor.\n\n## Check Feedback Honestly After Week Three\n\nGather ten-minute feedback sessions early enough to adjust small friction points—like a confusing stream label, missing subject coefficient, or inconvenient posting cutoff—long before mid-term tests arrive. Solving small annoyances quickly turns skeptical veterans into your strongest advocates.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: HERO_IMG,
    },
    {
      id: 'art_015',
      slug: 'how-to-manage-school-science-and-technical-laboratories',
      title: 'How to Manage School Science and Technical Laboratories Safely',
      category: 'Operations & Facilities',
      summary: 'A practical routine for tracking lab glassware, reagents, technical tools, practical schedules, and safety incidents without losing instructional time.',
      body: `A busy physics, chemistry, biology, or technical workshop can burn through a term budget quickly when apparatus disappears quietly or chemical reagents expire unnoticed on a back shelf. Dependable laboratory management comes down to calm, repeatable habits: labeling shelves cleanly, booking benches in advance, and documenting every broken beaker before the next class arrives.\n\n## Separate Durable Assets from Consumables\n\nKeep two distinct registers inside your laboratory inventory: durable equipment (microscopes, balances, multimeters, oscilloscopes, power supplies, welding sets, sewing machines) recorded with serial numbers and condition notes, and fast-moving consumables (indicator paper, distilled water, resistors, agar plates, solder, timber offcuts) tracked with minimum reorder levels. When stock dips near threshold, submit replenishment requests to the Storekeeper and Bursar at least three weeks before mock or national practical exams.\n\n## Publish Shared Lab Bench Schedules Early\n\nSchedule friction happens when two streams assume they both own the chemistry lab during period three on Wednesday. Publish a shared weekly booking sheet linked to brief teacher prep notes ("20 test-tube racks, dilute HCl, litmus strips"). Seeing the setup list the afternoon before prevents hurried chemical pouring right before students walk through the door.\n\n## Store Chemicals & Sharp Tools Safely\n\nGroup reagents by compatibility rather than strictly alphabetically, label every bottle clearly with concentration and receipt date, and lock volatile or hazardous substances separately from student benches. Confirm fire extinguishers, sand buckets, eye-wash bottles, and first-aid kits sit unobstructed near the door and pass a quick monthly check.\n\n## Keep a Calm Breakage & Safety Incident Log\n\nLog spilled reagents, blown fuses, cracked glassware, and minor burns objectively with date, class, cause, and corrective action. Treating honest reporting as safety learning rather than automatic punishment encourages both teachers and learners to speak up about cracked equipment before somebody gets hurt.\n\n## Close Every Term With a Clean Stock Count\n\nSpend one quiet half-day after closing exams checking bench kits, locking gas valves, wiping lenses, properly disposing of expired liquids, and updating next term's procurement list while details are fresh.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: CLASS_IMG,
    },
    {
      id: 'art_016',
      slug: 'running-a-safe-school-boarding-house-and-hostel-routine',
      title: 'Running a Safe School Boarding House and Evening Hostel Routine',
      category: 'Student Welfare',
      summary: 'Practical habits for boarding masters and matrons covering nightly roll calls, exeat leave approvals, dormitory maintenance, and calm communication with parents.',
      body: `In a boarding school, responsibility does not stop when the afternoon bell rings. Families entrust the institution with their children's sleep, study discipline, meals, health, and emotional safety overnight—so a trustworthy hostel runs on predictable routines rather than last-minute improvisation.\n\n## Structure Clear Morning, Prep & Lights-Out Roll Calls\n\nThree short, consistent checks—wake-up, evening study prep, and lights-out—surface missing students within minutes rather than the next morning. Whenever a boarder receives permission to visit the infirmary, library, or chapel during prep, log that movement briefly so the duty master walking the courtyard knows where every student belongs.\n\n## Standardize Exeat Passes & Guardian Pickup Checks\n\nWeekend leave requests should never hang on informal phone calls remembered by a single student prefect. Log every exeat request formally with the verified guardian's name, contact phone, approved departure window, expected return hour, and security gate verification stamp. Sharing the exact same approved list between the Boarding Master and campus Security Supervisor prevents awkward gate disputes and keeps unauthorized pickups out.\n\n## Pair Dormitory Discipline with Genuine Care\n\nHostel supervisors notice subtle changes first—a normally cheerful student stopping meals, recurring headaches, sudden exhaustion, or tension between roommates. Maintaining a private referral link straight to the School Nurse and Guidance Counselor helps minor concerns get supportive attention early while preserving student dignity inside the dormitory.\n\n## Stay Ahead of Sanitation, Water & Electrical Faults\n\nWalk dormitories weekly with a short maintenance checklist: leaking taps, loose sockets, mosquito nets, window latches, bathroom cleanliness, and bunk stability. Quick small repairs prevent health complaints and lower emergency expenses.\n\n## Give Boarding Parents Predictable Updates\n\nLet families know regular visiting hours, phone-call windows, and clear emergency contact channels. Calm, consistent communication reassures parents miles away that their children are well cared for—not just academically, but personally.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: HERO_IMG,
    },
    {
      id: 'art_017',
      slug: 'school-bus-and-transport-safety-management-checklist',
      title: 'School Bus and Transport Safety: A Practical Checklist for Administrators',
      category: 'Operations & Facilities',
      summary: 'How transport officers keep daily bus routes punctual with driver logs, vehicle inspection dates, pickup rosters, and emergency contacts.',
      body: `School transportation carries some of the highest trust—and highest accountability—of any service a private school provides. A delayed morning bus, an unrecorded substitute driver, or confusion over whether a child boarded for the ride home worries parents immediately and puts the school office on the defensive.\n\n## Keep Verified Route & Authorized Pickup Rosters\n\nAssign every bus route a current passenger list showing student names, classes, morning pickup stops, afternoon drop-off points, and at least two reachable emergency contact numbers per child. When a parent asks for their child to travel home with a sibling or neighbor on another route for one afternoon, require written authorization logged and confirmed with both the Transport Officer and Security Supervisor before afternoon dismissal begins.\n\n## Check Boarding Attendance at Both Ends\n\nUse a simple morning and afternoon rider tick-off performed by the bus attendant or duty teacher so nobody is accidentally left behind on campus or dropped at the wrong stop. Immediately flag absent regular riders or uncollected young pupils so the office can reach guardians promptly.\n\n## Track Vehicle Maintenance & Compliance Dates\n\nNever wait for a breakdown on a busy avenue to discover worn brake pads, bald tires, or an expired insurance certificate. Keep one central compliance calendar covering every bus and van: registration renewal, insurance expiry, roadworthiness inspection, oil and filter intervals, tire rotations, and first-aid kit restocking dates.\n\n## Run Short Driver Safety Briefings Every Term\n\nBefore school reopens each term, hold a practical thirty-minute check-in with drivers and attendants covering speed discipline near school zones, safe road-crossing supervision at stops, checking mirrors and aisles before pulling off, calm protocol during heavy rain or roadblocks, and never using handheld phones while driving.\n\n## Communicate Delays Calmly & Early\n\nWhen heavy traffic or a flat tire pushes a route behind schedule by more than fifteen minutes, send one short notice to affected parents right away with the revised arrival window. Honest early updates turn frustration into appreciation.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_018',
      slug: 'organizing-school-libraries-for-primary-and-secondary-students',
      title: 'Organizing School Libraries for Primary and Secondary Students',
      category: 'Academic Administration',
      summary: 'Simple cataloguing, shelf numbering, borrowing limits, and reading-culture tips that help librarians keep textbooks and fiction circulating smoothly.',
      body: `A school library does not need thousands of imported tablets to become the beating heart of academic curiosity. Even a modest, bright room stocked with well-catalogued textbooks, past examination booklets, bilingual dictionaries, reference atlases, and African and world literature transforms study habits when students can locate books effortlessly and return them on time.\n\n## Choose One Simple, Durable Labelling System\n\nAvoid overly complicated codes that intimidate student helpers. Group nursery and primary readers by reading level and clear color spine bands; organize secondary reference shelves by broad subject families—Mathematics, Physics, Chemistry, Biology, English, French, History, Geography, Economics, Literature, and Technical Studies. Consistent labels help librarians re-shelve break-time returns quickly and keep shelves inviting.\n\n## Record Loans, Due Dates & Book Condition\n\nA dependable borrowing register links each unique copy ID to the borrower (student or teacher), checkout date, due date, and a quick condition tag (good, creased cover, marked pages, loose spine). Noting existing wear protects conscientious students from being charged for old damage while helping the school recover overdue textbooks before term-end clearance.\n\n## Protect High-Demand Exam Books\n\nKeep one reference copy of core national-exam texts and past paper compilations labeled "Library Use Only" so every student can consult them during prep even if circulating copies are checked out.\n\n## Partner With Departments to Build Real Reading Habits\n\nMeet briefly with Heads of Department each month to align displays with upcoming essays, science projects, debates, and bilingual reading challenges. A rotating small table near the entrance—highlighting ten engaging books recommended by teachers—consistently sparks more voluntary borrowing than formal announcements.\n\n## Run One Quick Stocktake Each Year\n\nBefore closing for the long holiday, compare shelved copies against loan records, repair torn spines early with linen tape, retire unreadable torn sheets, and submit a practical prioritized wish list to the Principal and Bursar.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: CLASS_IMG,
    },
    {
      id: 'art_019',
      slug: 'managing-school-cafeteria-supplies-and-weekly-meal-planning',
      title: 'Managing School Cafeteria Supplies, Hygiene, and Weekly Meal Planning',
      category: 'Operations & Facilities',
      summary: 'Practical ways cafeteria managers plan balanced menus, track dry-goods stock, note student food allergies, and minimize daily kitchen waste.',
      body: `Feeding hundreds of growing students every school day takes careful balance between nutrition, food safety, budget discipline, and predictable portion planning. Kitchens that cook strictly by rough guesswork either run out of plates before the final lunch shift or throw away spoiled produce every Friday afternoon.\n\n## Tie Daily Cooking Quantities to Real Attendance\n\nCheck expected boarding headcounts and paid day-student meal counts before weighing out dry rations each morning. Recording planned portions alongside actual plates served lets the cafeteria manager refine weekly recipes steadily—tightening unnecessary waste without shrinking portions for hungry learners.\n\n## Publish Balanced Weekly Menus in Advance\n\nPlan rotating menus pairing affordable local staples, legumes, vegetables, proteins, fruit, and clean drinking water. Sharing the weekly menu with boarding parents and staff promotes transparency and lets kitchen staff buy fresh produce in predictable quantities rather than making expensive emergency market runs.\n\n## Flag Documented Allergies & Special Diets Clearly\n\nKeep an updated, private dietary reference sheet shared with the School Nurse noting students with verified food allergies (such as groundnuts, shellfish, dairy, or eggs) or medical dietary restrictions. Review that list with kitchen staff whenever introducing a new seasoning blend, oil, or supplier.\n\n## Follow First-In, First-Out Dry-Goods Storage\n\nStore rice, beans, flour, oil, salt, and pasta off the floor on clean pallets or shelves, placing newly delivered bags behind older stock and recording delivery weights directly against supplier invoices. Quick weekly stock checks paired with the Storekeeper keep kitchen budgets honest and transparent for bursary audits.\n\n## Keep Daily Hygiene Checklists Visible\n\nSimple habits protect the entire campus from preventable illness: clean handwashing stations outside the dining hall, hair coverings and clean aprons for food handlers, covered waste bins emptied promptly, safe drinking-water filters checked regularly, and spotless serving counters between lunch shifts.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_020',
      slug: 'campus-ict-administration-and-internet-safety-for-schools',
      title: 'Campus ICT Administration and Internet Safety for Schools',
      category: 'Governance & Security',
      summary: 'How school ICT officers keep computer labs running, schedule backups, enforce safe browsing policies, and support staff portals reliably.',
      body: `As schools move attendance registers, marks, bursary receipts, and report card printing online, the campus ICT officer plays a quiet but vital role keeping daily operations steady. Dependable school IT rarely requires expensive enterprise hardware; it comes down to careful asset tracking, power protection, routine backups, and sensible digital safety habits.\n\n## Maintain a Live Device & Account Register\n\nRecord every campus desktop, laptop, projector, router, switch, UPS unit, and printer—noting room location, serial number, purchase date, warranty window, and last servicing check. Pair device tracking directly with staff onboarding and offboarding so borrowed laptops and old logins never slip through the cracks at the end of term.\n\n## Protect Power Continuity & Office Networks\n\nVoltage swings and sudden outages damage more school electronics in a single rainy season than ordinary wear over five years. Fit critical office PCs, printers, and internet routers with properly rated surge protectors and backup batteries, and place school admin computers on a separate network segment from student lab PCs and guest phones.\n\n## Test Routine Backups Calmly\n\nVerify that key administrative exports, report card archives, and document templates are backed up safely off the main office desktop every week. Keep recovery credentials stored safely under Principal and Proprietor oversight so operations survive any staff turnover.\n\n## Keep Computer Labs Clean & Ready for Practical Exams\n\nSchedule short weekly checks before practical classes: clear unused downloads, confirm keyboard and mouse function, verify antivirus updates, and keep spare network cables handy. When teachers spend the first fifteen minutes of ICT class fixing broken mice, learners lose valuable hands-on time.\n\n## Teach Everyday Digital Safety to Students\n\nRouter-level content filtering helps, yet practical student habits matter even more: never sharing portal passwords, always signing out of shared lab browsers, questioning suspicious links or impersonation messages, and treating classmates respectfully online. Short termly reminders prepare learners safely for both university portals and modern workplaces.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: HERO_IMG,
    },
    {
      id: 'art_021',
      slug: 'organizing-school-admissions-and-enrollment-intake-smoothly',
      title: 'How to Run a Calm, Error-Free School Admissions and Enrollment Season',
      category: 'Academic Administration',
      summary: 'A practical intake workflow covering inquiry tracking, document checklists, placement testing, matriculation numbers, and parent orientation.',
      body: `Opening week tests every system in a school simultaneously. New families arrive hoping for clear answers, returning parents check class placements, and secretaries juggle birth certificates, transfer letters, fee receipts, and passport photos all at once. A calm, repeatable admissions checklist turns peak enrollment season from frantic improvisation into a welcoming first impression.\n\n## Publish One Clear Admissions Document Checklist\n\nBefore inquiries pick up in July and August, share one short bilingual checklist stating exactly what new learners need: copy of birth certificate, previous year's report cards or transfer letter, recent passport photographs, immunization or health note where required, and completed guardian contact card. Families appreciate arriving prepared instead of making three trips across town.\n\n## Assign Unique Matriculation Numbers Early\n\nGive every admitted scholar one permanent institutional student ID—never reuse an old number from a graduated or transferred student. Linking attendance, library loans, tuition invoices, clinic visits, and multi-year transcripts to a single unique ID prevents painful record mix-ups whenever two students share the same surname and first name.\n\n## Balance Class Arms Deliberately\n\nInstead of filling Form 1A completely before placing anyone in Form 1B, balance class lists thoughtfully across gender, prior achievement, and language readiness (especially inside bilingual streams). Balanced arms help teachers pace lessons fairly and lower classroom disruption throughout the year.\n\n## Close Admissions With a Short Family Orientation\n\nHand every newly enrolled parent a one-page welcome sheet explaining school hours, official Mobile Money payment channels, uniform expectations, gate pickup rules, parent portal activation steps, and whom to contact for academic versus welfare questions. Ten minutes of clear orientation prevents dozens of anxious calls during September.\n\n## Archive Waitlist & Unfinished Applications Respectfully\n\nTrack prospective inquiries separately from enrolled students so class size counts and fee revenue forecasts stay accurate. Following up politely with waitlisted families when seats open reflects an organized, trustworthy institution.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_022',
      slug: 'building-conflict-free-school-timetables-that-work',
      title: 'Building Conflict-Free School Timetables That Support Real Learning',
      category: 'Academic Administration',
      summary: 'Practical advice for Vice Principals and Academic Coordinators balancing teacher workloads, shared labs, double periods, and bilingual staff schedules.',
      body: `A good school timetable feels invisible—teachers walk calmly between rooms, laboratories stay available when practicals start, and students finish the week focused rather than drained. A poorly built timetable causes daily friction: double-booked teachers, back-to-back afternoon heavy theory classes, and rushed room changes across campuses.\n\n## Map Fixed Constraints Before Placing Subjects\n\nList non-negotiable constraints first: part-time visiting teachers available only on specific mornings, shared science laboratories, computer rooms, technical workshops, sports fields, and bilingual staff teaching across both Anglophone and Francophone wings. Locking those high-constraint slots first prevents tearing up the entire draft three days before school resumes.\n\n## Place Demanding Subjects Thoughtfully\n\nWhere rooms and staffing allow, schedule concentration-heavy subjects (Mathematics, Physics, Languages, Accounting) during fresher morning periods, reserving practical workshops, group projects, library sessions, and physical education for late-morning or afternoon blocks. Thoughtful pacing quietly lifts focus and reduces classroom fatigue.\n\n## Check Teacher Recovery Gaps\n\nAvoid scheduling one teacher for seven consecutive periods without a single break—especially on days with large lower-secondary classes. Spreading teaching loads reasonably keeps voice, patience, and marking quality strong right through Friday.\n\n## Plan Double Periods Where Practical Work Needs Time\n\nTechnical trades, laboratory experiments, art, and extended essay writing struggle inside 40-minute blocks because setup and cleanup eat half the period. Allocate paired double periods cleanly on one consistent day so teachers finish experiments safely instead of rushing students out mid-task.\n\n## Test Drafts Against Every Stakeholder Before Printing\n\nCross-check the finished draft for three classic traps: one teacher scheduled in two classrooms simultaneously, one laboratory double-booked by two arms, and a class missing required weekly ministry hours. Publish approved timetables both on staffroom boards and inside teacher, student, and parent portals—and keep a small reserve list ready for sudden mid-term staff cover.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: CLASS_IMG,
    },
    {
      id: 'art_023',
      slug: 'managing-staff-leave-payroll-and-substitute-coverage',
      title: 'Managing Staff Leave, Payroll Records, and Classroom Coverage Fairly',
      category: 'School Leadership',
      summary: 'Straightforward HR practices helping private schools handle teacher leave requests, attendance records, payroll transparency, and smooth class cover.',
      body: `Teachers are the foundation of every strong school. When payroll arrives late without explanation, leave approvals vanish inside verbal conversations, or absent colleagues leave classmates unsupervised all morning, morale erodes quickly—even inside institutions with beautiful buildings.\n\n## Keep Written Leave Requests Simple & Fast\n\nReplace informal hallway messages with one concise digital or paper leave request showing dates requested, leave type (sick, annual, maternity, compassionate, exam invigilation), brief reason, and proposed lesson-plan notes or substitute teacher. Fast, transparent decisions from the Principal or Vice Principal build fairness across the entire staffroom.\n\n## Prepare Substitute Coverage Before Morning Assembly\n\nWhen an absence is known early, assign a colleague with a free period—or arrange structured independent reading and revision worksheets—so students stay safe and productively occupied. Track actual substitution loads over the term so one generous teacher is never quietly overloaded compared to peers.\n\n## Maintain Clear, Itemized Staff Pay Records\n\nEvery monthly payroll run should break down base salary, teaching allowances, responsibility stipends (such as HOD, Exam Officer, or Boarding Master duties), statutory deductions, approved salary advances, and net pay clearly on an individual payslip. Double-checking payroll sheets against active staff attendance and approved leave prevents painful surprises on payday.\n\n## Separate Confidential HR Records from General Offices\n\nEmployment contracts, bank or mobile money payout numbers, ID scans, appraisal notes, and salary histories belong strictly inside Principal, Bursar, and Super Admin workspaces—never inside shared general-office folders.\n\n## Hold Supportive Mid-Year Check-Ins\n\nPair formal compliance records with brief, constructive conversations each term asking teachers what classroom supplies, syllabus support, or timetable adjustments would help them teach better. Feeling heard keeps experienced educators committed for years, which benefits students more than any short-term perk.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_024',
      slug: 'running-transparent-school-sports-and-inter-house-activities',
      title: 'Organizing Safe School Sports, Inter-House Athletics, and Student Clubs',
      category: 'Operations & Facilities',
      summary: 'A practical playbook for sports masters covering fixture calendars, parental health clearance, equipment loans, and academic balance.',
      body: `Well-run sports days, football leagues, debate societies, science clubs, and cultural festivals give schools heart. They teach teamwork, resilience, leadership, and pride—often motivating students who struggle to shine solely on written examinations. Keeping those programmes safe and affordable takes steady planning by the Sports Master and school leadership.\n\n## Publish Term Fixture Calendars Early\n\nShare practice days, inter-house meets, and away-match dates before the term gathers pace so parents arrange pickup times comfortably and teachers avoid scheduling major continuous assessment tests on peak tournament afternoons. Early calendars keep athletics working in partnership with academics rather than competing against them.\n\n## Confirm Health Clearance & First-Aid Readiness\n\nCoordinate quietly with the School Nurse before strenuous events such as cross-country runs or football tournaments so staff know which learners have asthma, heart precautions, or injury recovery limits. Keep drinking water, ice packs, bandages, and an emergency contact sheet right on the touchline—never locked back inside the main building.\n\n## Track Jerseys, Balls & Equipment Loans\n\nTeam kits, cones, whistles, volleyball nets, and stopwatches vanish rapidly without simple tracking. Log equipment bags out to team captains or coaches after practice and count them back in right after the final whistle. Proper care stretches limited sports budgets across multiple school years.\n\n## Log Guardian Consent for Off-Campus Trips\n\nWhenever a team, choir, or debate club leaves campus for an inter-school event, collect written guardian permission listing destination, departure and return times, supervising teachers, transport vehicle details, and emergency phone numbers. Share the exact traveler list with the gate Security Supervisor and Principal before the bus pulls away.\n\n## Celebrate Participation & Sportsmanship\n\nHighlight fair play, academic effort, and steady improvement alongside trophies during Monday assemblies. Inclusive co-curricular programmes draw shy learners into campus life and build memories graduates carry long after leaving school.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: HERO_IMG,
    },
    {
      id: 'art_025',
      slug: 'planning-bilingual-school-calendar-and-exam-sequences',
      title: 'How to Build a Bilingual School Calendar That Keeps Both English and French Sections Synchronized',
      category: 'Academic Governance',
      summary: 'A practical scheduling guide for bilingual principals aligning six evaluation sequences, parent meetings, report card approval windows, and national holiday buffers.',
      body: `Running an English and French subsystem on the same campus brings rich diversity—and real calendar friction whenever exams, grading deadlines, and parent-teacher conferences drift out of sync. A single shared academic calendar eliminates avoidable chaos in the staffroom.\n\n## Anchor the Year Around Shared Term Boundaries\n\nStart every academic year by locking the three official term start dates, mid-term breaks, and end-of-term closing ceremonies in one master calendar before printing student handbooks. When both sections share closing assemblies and school-wide mock examinations, bus routes, bursary fee installments, and canteen staffing stay predictable.\n\n## Standardize Six Evaluation Sequences with Clear Submission Cutoffs\n\nSet firm sequence windows for continuous assessments, mark entry, HOD moderation, and Principal approval. Publish three distinct dates for each sequence: the last day of classroom testing, the teacher mark-entry deadline, and the report card release day. Separating testing from verification gives Exam Officers time to catch missing scores or coefficient errors without delaying parents.\n\n## Reserve Dedicated Catch-Up and Deliberation Days\n\nUnexpected public holidays, weather disruptions, or community events happen every year. Build at least two buffer instructional days and one formal class-council deliberation afternoon into each term before finalizing your timetable so teachers never have to cram end-of-term averages late at night.\n\n## Pair Bilingual Calendars with Automated Role Reminders\n\nKeep the calendar visible inside every portal—Principal, HOD, Teacher, Parent, and Student—in both English and French labels. When parents can check upcoming tuition installment due dates alongside exam weeks from their phones, both attendance on test days and on-time fee clearance improve noticeably.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: HERO_IMG,
    },
    {
      id: 'art_026',
      slug: 'preventing-tuition-receipt-fraud-with-sequential-qr-verification',
      title: 'Stopping Tuition Receipt Fraud with Sequential Numbering and QR Verification',
      category: 'Bursary & Finance',
      summary: 'How school bursars protect revenue and parent trust by issuing uniquely numbered, QR-verifiable receipts for cash, bank deposit, MTN MoMo, and Orange Money payments.',
      body: `Altered paper receipts and unverified payment screenshots are among the most common sources of revenue leakage in growing schools. Replacing manual carbon books with sequentially numbered, QR-verifiable digital receipts protects both school accounts and honest parents.\n\n## Never Reuse or Manually Skip Receipt Numbers\n\nEvery approved tuition payment—whether paid in cash at the bursary window, deposited at a bank counter, or transferred via MTN MoMo or Orange Money—should receive a permanent, uneditable receipt number generated automatically by the system. Any voided or refunded entry should remain visible as an audited reversal rather than being deleted or overwritten.\n\n## Separate Payment Recording from Final Approval\n\nEven in compact teams, apply two-person checking. When a bursar clerk logs a mobile money transaction ID, the record stays pending until the transaction reference is matched against the actual MoMo, OM, or bank statement. Only approved entries should increment the student's paid balance and unlock a valid QR verification code.\n\n## Use QR Codes Every Parent and Auditor Can Verify\n\nPrinting a scannable QR verification code on every official fee receipt lets gate supervisors, examiners, or parents confirm authenticity in seconds using any smartphone camera—no specialized barcode gun required. Scanning resolves directly to the live server verification check showing the school name, student ID, amount paid, currency, payment channel, and approver.\n\n## Track Duplicate Reprints Honestly\n\nWhen a parent misplaces a receipt and asks for a second copy, issue a clearly stamped duplicate reprint while logging the reprint count. Maintaining transparent print histories discourages double-claiming during exam-clearance checks while keeping customer service courteous and fast.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_027',
      slug: 'parent-handbook-using-digital-school-portals-effectively',
      title: 'A Parent Guide to Following Grades, Attendance, and Tuition Safely Online',
      category: 'Parent Engagement',
      summary: 'Clear, everyday advice helping parents and guardians activate their school portal account, verify report cards, track fee balances, and protect their family login.',
      body: `Checking your child's academic progress should never require taking a half-day off work to stand outside a bursar or secretary office. A modern parent portal brings attendance updates, verified fee receipts, report cards, and school announcements directly to your phone or computer.\n\n## Activate Your Account with Your Official Institutional Email\n\nWhen onboarding begins, register or activate your guardian account using the phone number and email address already on file with the school secretary. Linking your account directly to your child's admission number protects student privacy so only verified guardians can view academic records and financial statements.\n\n## Install the School App on Your Phone Home Screen\n\nYou do not need an app store account or heavy phone storage to keep the portal one tap away. Open the portal in Chrome on Android, Safari on iPhone or iPad, or Edge/Chrome on a laptop and tap Install App or Add to Home Screen. It opens full-screen, remembers your layout preferences, and loads core guidance smoothly even on slower mobile data.\n\n## Verify Official Report Cards and Fee Receipts by QR Scan\n\nWhenever you receive a printed or PDF report card or tuition receipt, open the public verification scanner and point your camera at the QR code—or upload a clear screenshot. Within seconds you can confirm the document is genuinely approved by the school administration and has not been altered.\n\n## Practice Simple Digital Safety Habits\n\nChoose a strong unique password, never share your login link in public group chats, and sign out when checking your child's profile on a shared family computer or cybercafé screen. If you ever suspect unauthorized access, ask the school secretary to reset your password token immediately.`,
      authorName: 'KRR Global Team',
      readMinutes: 5,
      coverImage: HERO_IMG,
    },
    {
      id: 'art_028',
      slug: 'technical-vocational-workshop-safety-and-competency-grading',
      title: 'Managing Technical and Vocational Workshop Safety Alongside Competency Grading',
      category: 'Technical & Vocational',
      summary: 'How industrial and commercial schools document safety briefings, tool inventories, practical exam rubrics, and trade-specific fee breakdowns fairly.',
      body: `Technical and vocational education combines classroom theory with real hands-on craftsmanship across electrical installation, carpentry, automotive mechanics, hospitality, garment design, and computer engineering. Strong documentation keeps workshops safe and grading defensible.\n\n## Document Safety Inductions Before First Practical Session\n\nBefore any learner touches a lathe, soldering iron, sewing machine, or commercial cooker, conduct a mandatory safety briefing covering protective gear, emergency shut-off switches, and fire extinguisher locations. Keep a dated attendance log signed by both the workshop instructor and Head of Department.\n\n## Separate Practical Rubrics from Written Theory Scores\n\nCompetency-based grading works best when each trade defines weighted rubrics covering safety habits, precision of execution, tool care, time management, and written theory. Recording both components transparently helps parents understand why practical workshops carry dedicated evaluation coefficients and helps students target the exact skill holding back their average.\n\n## Itemize Consumable and Workshop Fees Clearly\n\nParents gladly support training materials when they see exactly what funds cover. Separate general tuition from trade-specific workshop consumables, protective equipment, and external certification examination fees on each published fee schedule. Itemized transparency eliminates awkward mid-term collections and builds lasting confidence.\n\n## Track Tool Loans and Maintenance Cycles\n\nMaintain a simple checkout ledger for multimeters, power drills, calipers, and specialty kits so every piece of equipment is inspected on return. Flagging worn cables or dull blades immediately prevents classroom accidents and extends equipment lifespan across many graduating classes.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_029',
      slug: 'school-data-privacy-and-student-record-retention-policy',
      title: 'Essential Data Privacy and Student Record Retention Practices for Private Schools',
      category: 'Compliance & Security',
      summary: 'Practical governance steps for protecting student files, limiting staff access by duty post, retaining transcripts properly, and backing up cloud records.',
      body: `Every school acts as a steward for sensitive personal information—children's birth dates, medical notes, guardian contact details, disciplinary histories, and family tuition ledgers. Thoughtful access control protects your institution's reputation and legal standing.\n\n## Give Each Staff Member Only the Access They Need\n\nNot every staff member needs full database access. Teachers need rosters and mark sheets for the subjects they teach; Bursars manage invoices and receipts; Nurses hold confidential health notes; Discipline Masters oversee conduct logs; and only authorized Super Administrators manage security rules and cloud integrations. Role-based portals keep workflows fast while protecting privacy.\n\n## Keep Audit Trails on High-Impact Edits\n\nWhenever a published grade is overridden, a fee receipt is reversed, or a user role changes, record who made the change, when it happened, and the business reason behind it. Locked history logs deter misconduct and turn tense parent disputes into calm, fact-based reviews.\n\n## Set Clear Retention Schedules for Academic Records\n\nSeparate short-term operational data from permanent archival records. Keep official transcripts, approved report card editions, admission registers, and signed financial ledgers archived safely in encrypted cloud storage so alumni can request certified transcripts years after graduation.\n\n## Review Active Staff Accounts Every Term\n\nAt the close of each term, deactivate logins for departing teachers, interns, or graduating temporary assistants right away. Combining prompt offboarding with strong password rules and locked-account protections closes the most common security gap facing growing schools.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_030',
      slug: 'migrating-from-spreadsheets-to-cloud-smis-in-one-term',
      title: 'How to Migrate Your School from Paper Ledgers and Spreadsheets to Cloud SMIS in One Term',
      category: 'Digital Transformation',
      summary: 'A calm, step-by-step rollout blueprint for school owners moving classes, student rosters, fee structures, and report cards onto a cloud platform without disrupting classes.',
      body: `Many school founders delay digitization because they imagine a disruptive overnight switch that overwhelms busy teachers. In practice, the smoothest migrations happen calmly over one term in four manageable phases.\n\n## Phase 1: Configure Structure, Branding, and Roles First\n\nStart before the term opens by entering the school seal, official motto, academic year, term dates, class levels, subjects, and grading scale. Assign Portal Super Admin, Principal, Bursar, and Secretary accounts first so leadership becomes confident navigating dashboards and approving changes.\n\n## Phase 2: Clean and Import Active Student Rosters\n\nExport existing student lists from Excel or paper registers and check for three essentials: consistent spelling of full names, unique admission numbers, and accurate class assignments alongside at least one verified guardian phone or email. Clean data imported once powers attendance, fee billing, and report cards for years.\n\n## Phase 3: Publish Fee Schedules and Run Parallel Receipting\n\nEnter official tuition amounts, installment dates, and mobile money payment channels. During the first two weeks, let bursary staff issue digital QR receipts alongside a quick end-of-day balance check against bank and MoMo statements. Once numbers reconcile smoothly for a full week, retire duplicate carbon books.\n\n## Phase 4: Train Teachers on One Workflow at a Time\n\nHold a single 45-minute staffroom briefing focused strictly on daily attendance and sequence mark entry. Once teachers submit marks smoothly for one sequence and verify the first batch of approved QR report cards, confidence spreads naturally—helping even cautious staff feel comfortable using it daily.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: HERO_IMG,
    },
  ];

  for (const art of articlesSeed) {
    await dbExecute(
      `INSERT INTO public_articles (id, slug, title, category, summary, content_body, author_name, read_minutes, cover_image_url, is_published, published_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT (slug) DO NOTHING`,
      [art.id, art.slug, art.title, art.category, art.summary, art.body, art.authorName, art.readMinutes, art.coverImage, now, now]
    );
    // Upgrade shorter seed articles on existing DBs
    await dbExecute(
      `UPDATE public_articles
       SET title = ?, category = ?, summary = ?, content_body = ?, author_name = ?, read_minutes = ?, updated_at = ?
       WHERE slug = ? AND LENGTH(content_body) < 2800`,
      [art.title, art.category, art.summary, art.body, art.authorName, art.readMinutes, now, art.slug]
    );
  }

  // Normalize legacy generic desk bylines on existing seeded DB rows without touching custom user-authored articles
  await dbExecute(
    `UPDATE public_articles
     SET author_name = 'KRR Global Team', updated_at = ?
     WHERE author_name IN (
       'KRR Global Editorial Desk',
       'KRR Global Academic Advisory',
       'KRR Global Security Desk',
       'KRR Global Engineering Desk',
       'KRR Global Operations Advisory',
       'KRR Global Student Life Desk',
       'KRR Global Finance Desk',
       'KRR Global Technical Education Desk',
       'KRR Global Implementation Team',
       'KRR Global Family Support Team',
       'KRR Global Security & Governance Team',
       'KRR Global Operations Desk'
     )`,
    [now]
  ).catch(() => {});

  // 8. Default Non-Secret Infrastructure Settings
  const infraDefaults: Record<string, any> = {
    database: {
      environment: process.env.NODE_ENV || 'development',
      primaryTarget: 'Neon PostgreSQL',
      autoBackupSchedule: 'Daily 02:00 UTC',
      retentionDays: 90,
    },
    storage: {
      preferredDocProvider: 'supabase',
      preferredMediaProvider: 'cloudinary',
      maxUploadMb: 15,
      signedUrlExpirySeconds: 300,
      allowedExtensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'txt', 'rtf', 'zip', 'jpg', 'jpeg', 'png', 'webp'],
    },
    auth_policy: {
      allowSelfRegistration: false,
      requireEmailVerification: true,
      requireManualParentApproval: false,
      parentRequiredFields: ['fullName', 'email', 'phone'],
      minPasswordLength: 8,
      requireMixedCaseAndDigit: true,
      requireSpecialChar: false,
      sessionExpiryHours: 12,
      resetTokenExpiryMinutes: 15,
      activationTokenExpiryHours: 24,
      maxLoginAttempts: 10,
      lockoutMinutes: 15,
    },
    institutional_governance: {
      isInitialized: true,
      initializedAt: now,
      initializedBy: 'system_bootstrap',
      portalAccessMode: 'centralized_rbac',
      welcomeTitle: 'Welcome to the Official Academic Portal',
      welcomeSubtitle: 'Please sign in with your verified institutional credentials to access your authorized academic dashboard.',
      admissionContactEmail: 'admissions@oakridge.edu',
      admissionContactPhone: '+237 670 349 880',
      emailTemplates: {
        activation: {
          en: {
            subject: 'Activate Your KRR Global Institutional Account',
            body: 'Hello {{displayName}}, an institutional account ({{dutyPost}}) has been provisioned for you on {{schoolName}}. Activate your account and set your password using this single-use link (valid {{expiryHours}} hours): {{activationUrl}}',
          },
          fr: {
            subject: 'Activez votre compte institutionnel KRR Global',
            body: 'Bonjour {{displayName}}, un compte institutionnel ({{dutyPost}}) a été créé pour vous sur {{schoolName}}. Activez votre compte via ce lien à usage unique (valable {{expiryHours}} heures) : {{activationUrl}}',
          },
        },
        password_reset: {
          en: {
            subject: 'KRR Global Password Reset Instructions',
            body: 'Hello {{displayName}}, a single-use password reset was requested for your account. Complete it within {{expiryMinutes}} minutes: {{resetUrl}} (Token: {{token}})',
          },
          fr: {
            subject: 'Instructions de réinitialisation du mot de passe KRR Global',
            body: 'Bonjour {{displayName}}, une réinitialisation à usage unique a été demandée pour votre compte. Validez dans {{expiryMinutes}} minutes : {{resetUrl}} (Jeton : {{token}})',
          },
        },
        parent_verification: {
          en: {
            subject: 'Verify Your Parent / Guardian Portal Account',
            body: 'Hello {{displayName}}, verify your parent/guardian email for {{schoolName}} using this link: {{verificationUrl}} (Verification Code: {{token}})',
          },
          fr: {
            subject: 'Vérifiez votre compte Portail Parent / Tuteur',
            body: 'Bonjour {{displayName}}, vérifiez votre adresse e-mail parent/tuteur pour {{schoolName}} via ce lien : {{verificationUrl}} (Code : {{token}})',
          },
        },
      },
    },
    smtp: {
      host: process.env.SMTP_HOST || '',
      port: Number(process.env.SMTP_PORT || 587),
      user: process.env.SMTP_USER || '',
      fromEmail: process.env.SMTP_FROM_EMAIL || 'noreply@krrglobal.online',
      fromName: process.env.SMTP_FROM_NAME || 'KRR Global Platform',
      secure: false,
      verificationTemplate: 'Welcome to {{schoolName}} on KRR Global. Confirm your account using your institutional activation link.',
      resetTemplate: 'A single-use password reset was requested for your KRR Global account. It expires in 15 minutes.',
    },
    api: {
      publicDomain: 'https://krrglobal.online',
      apiBasePath: '/api',
      rateLimitPerMinute: 60,
      maintenanceMode: false,
      systemBanner: '',
    },
    subscription_reminders: {
      offsetsDays: [14, 7, 3, 1, 0, -3],
      emailEnabled: true,
      inAppEnabled: true,
      maxRetryAttempts: 3,
      enSubjectTemplate: '[KRR Global] Subscription Notice for {{schoolName}} ({{daysLabel}})',
      frSubjectTemplate: '[KRR Global] Rappel d\'abonnement pour {{schoolName}} ({{daysLabel}})',
      enBodyTemplate: 'Dear {{schoolName}} Administration, your {{planName}} subscription ({{billingCycle}}) expires on {{expiresAt}}. Amount: {{amount}} {{currency}}. Renew via MTN MoMo or Orange Money inside your Subscription Billing panel to prevent interruption.',
      frBodyTemplate: 'Chère Administration de {{schoolName}}, votre abonnement {{planName}} ({{billingCycle}}) arrive à échéance le {{expiresAt}}. Montant : {{amount}} {{currency}}. Veuillez renouveler via MTN MoMo ou Orange Money dans votre espace Abonnement afin d\'éviter toute interruption.',
    },
  };

  for (const [k, v] of Object.entries(infraDefaults)) {
    await dbExecute(
      `INSERT INTO infrastructure_settings (key, value_json, updated_by, updated_at)
       VALUES (?, ?, 'system', ?)
       ON CONFLICT (key) DO NOTHING`,
      [k, JSON.stringify(v), now]
    );
  }

  // 8b. Developer Portal + Specialist Duty Posts & Roles across existing schools + route_slug backfill
  const allSchoolsForDev = await dbQueryAll<{ id: string }>(`SELECT id FROM schools`);
  const specialistDutyBackfills: Array<{
    code: string;
    name: string;
    desc: string;
    scope: string;
    portal: string;
    fallback: string;
    slug: string;
    sortOrder: number;
    hierarchy: number;
    perms: Record<string, string[]>;
  }> = [
    {
      code: 'librarian',
      name: 'School Librarian',
      desc: 'Book catalogue, student & staff loans, overdue tracking, and reading room inventory',
      scope: 'library',
      portal: 'portal_librarian',
      fallback: 'portal_staff',
      slug: '/librarian',
      sortOrder: 18,
      hierarchy: 50,
      perms: {
        library: ['view', 'create', 'edit', 'manage', 'export'],
        students: ['view'],
        communication: ['view', 'create'],
        hr_leave: ['view', 'create'],
      },
    },
    {
      code: 'school_nurse',
      name: 'School Nurse / Clinic',
      desc: 'Student infirmary visits, basic health alerts, triage notes, and guardian pickup coordination',
      scope: 'health',
      portal: 'portal_clinic',
      fallback: 'portal_staff',
      slug: '/clinic',
      sortOrder: 19,
      hierarchy: 50,
      perms: {
        students: ['view'],
        attendance: ['view', 'create'],
        discipline: ['view'],
        communication: ['view', 'create'],
        meetings: ['view', 'create'],
        hr_leave: ['view', 'create'],
      },
    },
    {
      code: 'guidance_counselor',
      name: 'Guidance Counselor',
      desc: 'Student guidance referrals, academic mentoring, career advice, and confidential check-ins',
      scope: 'welfare',
      portal: 'portal_counselor',
      fallback: 'portal_staff',
      slug: '/counselor',
      sortOrder: 20,
      hierarchy: 55,
      perms: {
        students: ['view'],
        attendance: ['view'],
        results: ['view'],
        discipline: ['view', 'create'],
        communication: ['view', 'create'],
        meetings: ['view', 'create'],
        hr_leave: ['view', 'create'],
      },
    },
    {
      code: 'storekeeper',
      name: 'Storekeeper / Assets',
      desc: 'Stock register, classroom & lab consumables, equipment loans, and replenishment requisitions',
      scope: 'operations',
      portal: 'portal_storekeeper',
      fallback: 'portal_staff',
      slug: '/storekeeper',
      sortOrder: 21,
      hierarchy: 50,
      perms: {
        inventory: ['view', 'create', 'edit', 'manage', 'export'],
        communication: ['view', 'create'],
        hr_leave: ['view', 'create'],
      },
    },
    {
      code: 'lab_technician',
      name: 'Lab Technician',
      desc: 'Science & technical workshop readiness, apparatus inventory, practical scheduling, and lab safety logs',
      scope: 'operations',
      portal: 'portal_lab_technician',
      fallback: 'portal_staff',
      slug: '/lab-technician',
      sortOrder: 22,
      hierarchy: 45,
      perms: {
        inventory: ['view', 'create', 'edit', 'export'],
        timetable: ['view'],
        students: ['view'],
        communication: ['view', 'create'],
        hr_leave: ['view', 'create'],
      },
    },
    {
      code: 'boarding_master',
      name: 'Boarding Master / Matron',
      desc: 'Hostel roll calls, exeat approvals, dormitory welfare follow-ups, and evening supervision logs',
      scope: 'welfare',
      portal: 'portal_boarding_master',
      fallback: 'portal_staff',
      slug: '/boarding',
      sortOrder: 23,
      hierarchy: 55,
      perms: {
        students: ['view'],
        attendance: ['view', 'create', 'edit'],
        discipline: ['view', 'create'],
        communication: ['view', 'create'],
        meetings: ['view', 'create'],
        hr_leave: ['view', 'create'],
      },
    },
    {
      code: 'sports_master',
      name: 'Sports Master / Coordinator',
      desc: 'Inter-house athletics, team fixture timetables, sports gear inventory, and student participation',
      scope: 'operations',
      portal: 'portal_sports_master',
      fallback: 'portal_staff',
      slug: '/sports',
      sortOrder: 24,
      hierarchy: 45,
      perms: {
        timetable: ['view', 'create'],
        inventory: ['view', 'create'],
        students: ['view'],
        communication: ['view', 'create'],
        hr_leave: ['view', 'create'],
      },
    },
    {
      code: 'transport_officer',
      name: 'Transport Officer',
      desc: 'School bus routes, pickup rosters, vehicle inspection tracking, and daily rider attendance',
      scope: 'operations',
      portal: 'portal_transport_officer',
      fallback: 'portal_staff',
      slug: '/transport',
      sortOrder: 25,
      hierarchy: 50,
      perms: {
        transport: ['view', 'create', 'edit', 'manage', 'export'],
        attendance: ['view', 'create'],
        students: ['view'],
        communication: ['view', 'create'],
        hr_leave: ['view', 'create'],
      },
    },
    {
      code: 'cafeteria_manager',
      name: 'Cafeteria / Dining Manager',
      desc: 'Kitchen dry-goods stock, weekly meal planning, student dining counts, and hygiene logs',
      scope: 'operations',
      portal: 'portal_cafeteria_manager',
      fallback: 'portal_staff',
      slug: '/cafeteria',
      sortOrder: 26,
      hierarchy: 45,
      perms: {
        inventory: ['view', 'create', 'edit', 'export'],
        attendance: ['view'],
        communication: ['view', 'create'],
        hr_leave: ['view', 'create'],
      },
    },
    {
      code: 'ict_admin',
      name: 'ICT Officer / Lab Admin',
      desc: 'Computer lab maintenance, device register, digital backups, staff portal support, and IT reports',
      scope: 'operations',
      portal: 'portal_ict_admin',
      fallback: 'portal_staff',
      slug: '/ict-admin',
      sortOrder: 27,
      hierarchy: 55,
      perms: {
        timetable: ['view', 'edit'],
        inventory: ['view', 'create', 'edit'],
        documents: ['view', 'create', 'upload', 'download'],
        communication: ['view', 'create'],
        hr_leave: ['view', 'create'],
        reports: ['view', 'export'],
      },
    },
  ];

  for (const sch of allSchoolsForDev) {
    await dbExecute(
      `INSERT INTO duty_posts (id, school_id, code, name, description, department_scope, target_portal, fallback_portal, route_slug, is_portal_enabled, allow_direct_login, sort_order, is_system, status, created_at, updated_at)
       VALUES (?, ?, 'developer', 'API Developer Partner', 'External/institutional API integration developer portal for apps, keys, and webhooks', 'api', 'portal_developer', 'portal_developer', '/developers', 1, 1, 17, 1, 'active', ?, ?)
       ON CONFLICT (id) DO NOTHING`,
      [`dp_${sch.id}_developer`, sch.id, now, now]
    );
    await dbExecute(
      `INSERT INTO roles (id, school_id, code, name, description, duty_post_code, hierarchy_level, is_system, status, created_at, updated_at)
       VALUES (?, ?, 'developer', 'Developer Partner', 'Authorized Developer API Marketplace portal access', 'developer', 40, 1, 'active', ?, ?)
       ON CONFLICT (id) DO NOTHING`,
      [`role_${sch.id}_developer`, sch.id, now, now]
    );

    for (const sp of specialistDutyBackfills) {
      await dbExecute(
        `INSERT INTO duty_posts (id, school_id, code, name, description, department_scope, target_portal, fallback_portal, route_slug, is_portal_enabled, allow_direct_login, sort_order, is_system, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, 1, 'active', ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [`dp_${sch.id}_${sp.code}`, sch.id, sp.code, sp.name, sp.desc, sp.scope, sp.portal, sp.fallback, sp.slug, sp.sortOrder, now, now]
      );
      const roleId = `role_${sch.id}_${sp.code}`;
      await dbExecute(
        `INSERT INTO roles (id, school_id, code, name, description, duty_post_code, hierarchy_level, is_system, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'active', ?, ?)
         ON CONFLICT (id) DO NOTHING`,
        [roleId, sch.id, sp.code, sp.name, sp.desc, sp.code, sp.hierarchy, now, now]
      );
      for (const [modKey, actions] of Object.entries(sp.perms)) {
        await dbExecute(
          `INSERT INTO role_permissions (id, school_id, role_id, module_key, actions_json)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (id) DO NOTHING`,
          [`rp_${roleId}_${modKey}`, sch.id, roleId, modKey, JSON.stringify(actions)]
        );
      }
    }
  }

  // Upgrade previously fallback/admin-mapped duty posts to their dedicated functional portals
  const dedicatedPortalUpgrades: Array<[string, string, string]> = [
    ['hod', 'portal_hod', '/hod'],
    ['exam_officer', 'portal_exam_officer', '/exam-officer'],
    ['academic_coordinator', 'portal_academic_coordinator', '/academic-coordinator'],
    ['student_welfare_officer', 'portal_welfare', '/welfare'],
  ];
  for (const [code, newPortal, slug] of dedicatedPortalUpgrades) {
    await dbExecute(
      `UPDATE duty_posts
       SET target_portal = ?, route_slug = ?, is_system = 1, updated_at = ?
       WHERE code = ? AND target_portal IN ('portal_admin', 'portal_custom_welfare_unconfigured', 'portal_fallback')`,
      [newPortal, slug, now, code]
    );
  }

  for (const [code, meta] of Object.entries(DEFAULT_DUTY_POST_ROUTE_SLUGS)) {
    await dbExecute(
      `UPDATE duty_posts SET route_slug = ?, sort_order = ? WHERE code = ? AND (route_slug IS NULL OR route_slug = '')`,
      [meta.slug, meta.sortOrder, code]
    );
  }

  // 8c. One-time Report Card Export Policy & RBAC backfill (preserves subsequent Super Admin revocations)
  const existingExportPolicy = await dbQueryOne<{ key: string }>(
    `SELECT key FROM infrastructure_settings WHERE key = 'report_card_export_policy'`
  );
  if (!existingExportPolicy && allSchoolsForDev.length > 0) {
    const defaultExportRoles = [
      'principal',
      'vice_principal',
      'school_secretary',
      'exam_officer',
      'academic_coordinator',
      'hod',
    ];
    for (const sch of allSchoolsForDev) {
      for (const rCode of defaultExportRoles) {
        const roleRow = await dbQueryOne<{ id: string }>(
          `SELECT id FROM roles WHERE school_id = ? AND code = ? LIMIT 1`,
          [sch.id, rCode]
        );
        if (!roleRow) continue;
        const existingRp = await dbQueryOne<{ id: string; actions_json: string }>(
          `SELECT id, actions_json FROM role_permissions WHERE role_id = ? AND module_key = 'results' LIMIT 1`,
          [roleRow.id]
        );
        const currentActions: string[] = existingRp
          ? (() => {
              try {
                const parsed = JSON.parse(existingRp.actions_json || '[]');
                return Array.isArray(parsed) ? parsed : [];
              } catch {
                return [];
              }
            })()
          : [];
        const merged = Array.from(new Set([...currentActions, 'view', 'export', 'print']));
        if (existingRp) {
          await dbExecute(
            `UPDATE role_permissions SET actions_json = ? WHERE id = ?`,
            [JSON.stringify(merged), existingRp.id]
          );
        } else {
          await dbExecute(
            `INSERT INTO role_permissions (id, school_id, role_id, module_key, actions_json)
             VALUES (?, ?, ?, 'results', ?)`,
            [`rp_${roleRow.id}_results`, sch.id, roleRow.id, JSON.stringify(merged)]
          );
        }
      }
    }
    const defaultPolicy = {
      allowPdf: true,
      allowDocx: true,
      allowDraftExport: false,
      requireAuditLog: true,
      defaultExportRoles,
    };
    await dbExecute(
      `INSERT INTO infrastructure_settings (key, value_json, updated_by, updated_at)
       VALUES ('report_card_export_policy', ?, 'system_bootstrap', ?)
       ON CONFLICT (key) DO NOTHING`,
      [JSON.stringify(defaultPolicy), now]
    );
  }

  const existingApiProducts = await dbQueryOne<{ c: number | string }>(`SELECT CAST(COUNT(*) AS INTEGER) as c FROM api_products`);
  if (Number(existingApiProducts?.c || 0) === 0) {
    const apiProductsSeed = [
      ['aprod_structure', 'bilingual_structures', 'Bilingual Academic Structures API', 'API Structures Académiques Bilingues', 'Access configured education systems (Anglophone/Francophone), programmes, sections, and academic years/periods.', 'Accéder aux systèmes éducatifs (Anglophone/Francophone), programmes, sections et années/périodes académiques.', '/api/gateway/v1/schools/:schoolId/structure', '["structure:read"]', 'Academics', 1],
      ['aprod_programmes', 'sections_programmes', 'Sections & Programmes Catalog API', 'API Programmes & Filières', 'Query active general series, subsections, and stream allocations per campus.', 'Consulter les séries générales, sous-sections et filières actives par établissement.', '/api/gateway/v1/schools/:schoolId/structure', '["structure:read"]', 'Academics', 2],
      ['aprod_trades', 'technical_trades', 'Technical & Vocational Trades API', 'API Métiers Techniques & Professionnels', 'Retrieve configured vocational trades (Building Construction, EPS, Tailoring, etc.), workshops, and weights.', 'Récupérer les filières techniques, ateliers requis et pondérations d\'évaluation.', '/api/gateway/v1/schools/:schoolId/structure', '["structure:read"]', 'Technical Education', 3],
      ['aprod_classes', 'classes_levels', 'Class Levels & Sections API', 'API Niveaux & Classes', 'Enumerate dynamic Primary, Form, Sixth Form, 6ème-Terminale, and Technical Years with capacities.', 'Lister les niveaux dynamiques (Primaire, Forms, Secondaire, Technique) et salles de classe.', '/api/gateway/v1/schools/:schoolId/structure', '["structure:read"]', 'Academics', 4],
      ['aprod_grading', 'grading_scales', 'Bilingual Grading & Competency Scales API', 'API Barèmes & Compétences Bilingues', 'Fetch official /20 or custom grading intervals, GPA conversions, and competency remarks (CTBA–CNA).', 'Obtenir les intervalles officiels de notation, points GPA et niveaux de compétence.', '/api/gateway/v1/schools/:schoolId/grading-scales', '["grading:read"]', 'Assessment', 5],
      ['aprod_fees', 'fee_schedules', 'Fee Schedules & Currency Policy API', 'API Grilles Tarifaires & Devises', 'Read published XAF/USD/EUR school fee categories, tuition structures, and installment policies.', 'Consulter les catégories de frais, grilles tarifaires et échéanciers publiés.', '/api/gateway/v1/schools/:schoolId/fee-schedules', '["fees:read"]', 'Finance', 6],
      ['aprod_admissions', 'student_admissions', 'Programmatic Admissions Intake API', 'API Dossiers d\'Admission', 'Submit and track prospective student admission dossiers into authorized tenant schools with webhook callbacks.', 'Soumettre des candidatures d\'admission vers les établissements autorisés avec notifications webhook.', '/api/gateway/v1/schools/:schoolId/admissions', '["admissions:write"]', 'Admissions', 7],
      ['aprod_verify_rcp', 'receipt_verification', 'Cryptographic Fee Receipt Verification API', 'API Vérification des Reçus', 'Verify official bursary payment receipts and SHA-256 digests without exposing private guardian PII.', 'Vérifier l\'authenticité cryptographique des reçus de scolarité sans exposer les données privées.', '/api/gateway/v1/verify/receipt/:code', '["verify:read"]', 'Verification', 8],
      ['aprod_verify_rpt', 'report_card_verification', 'Official Report Card Verification API', 'API Vérification des Bulletins', 'Authenticate issued digital report cards via verification code and cryptographic digest.', 'Authentifier les bulletins scolaires officiels par code de vérification et empreinte numérique.', '/api/gateway/v1/verify/report-card/:code', '["verify:read"]', 'Verification', 9],
    ];
    for (const pr of apiProductsSeed) {
      await dbExecute(
        `INSERT INTO api_products (id, code, name, fr_name, description, fr_description, endpoint_pattern, required_scopes_json, category, is_active, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [pr[0], pr[1], pr[2], pr[3], pr[4], pr[5], pr[6], pr[7], pr[8], pr[9], now]
      );
    }
  }

  // Idempotently add newly launched production Developer API products
  const extraApiProducts = [
    ['aprod_students', 'students_directory', 'Students Roster API', 'API Liste des Élèves', 'Read paginated enrolled student records across Nursery, Primary, and Secondary (safe projection, no PII secrets).', 'Consulter la liste paginée des élèves inscrits en Maternelle, Primaire et Secondaire.', '/api/gateway/v1/schools/:schoolId/students', '["students:read"]', 'Academics', 10],
    ['aprod_results', 'academic_results', 'Published Academic Results API', 'API Résultats Académiques Publiés', 'Fetch published CA, Exam, weighted totals, coefficients, GPA, and letter grades across all school levels.', 'Récupérer les résultats publiés (CC, Examen, moyennes, coefficients, notes) pour tous les niveaux.', '/api/gateway/v1/schools/:schoolId/results', '["results:read"]', 'Assessment', 11],
    ['aprod_attendance', 'attendance_records', 'Daily Attendance Records API', 'API Registre de Présence', 'Query daily student attendance status across Nursery, Primary, and Secondary classes.', 'Consulter les présences et absences quotidiennes par classe et date.', '/api/gateway/v1/schools/:schoolId/attendance', '["attendance:read"]', 'Operations', 12],
    ['aprod_admissions_read', 'admissions_sync', 'Admissions Status Sync API', 'API Suivi des Admissions', 'List prospective student admissions applications and track workflow stages in real time.', 'Lister les demandes d\'admission et suivre leur statut en temps réel.', '/api/gateway/v1/schools/:schoolId/admissions', '["admissions:read"]', 'Admissions', 13],
  ];
  for (const pr of extraApiProducts) {
    await dbExecute(
      `INSERT INTO api_products (id, code, name, fr_name, description, fr_description, endpoint_pattern, required_scopes_json, category, is_active, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT (code) DO NOTHING`,
      [pr[0], pr[1], pr[2], pr[3], pr[4], pr[5], pr[6], pr[7], pr[8], pr[9], now]
    ).catch(() => {});
  }

  const existingApiPlans = await dbQueryOne<{ c: number | string }>(`SELECT CAST(COUNT(*) AS INTEGER) as c FROM api_plans`);
  if (Number(existingApiPlans?.c || 0) === 0) {
    const apiPlansSeed = [
      {
        id: 'api_plan_sandbox',
        code: 'starter_api',
        name: 'Starter Verification API',
        frName: 'API Vérification Démarrage',
        description: '25,000 API requests / month · 60 requests / minute rate limit · Up to 2 scoped live API keys · Public school catalog, classes/trades & QR receipt/report card verification.',
        frDescription: '25 000 requêtes API / mois · 60 requêtes / minute · Jusqu\'à 2 clés API actives · Catalogue public, classes/filières et vérification QR reçus/bulletins.',
        monthlyPrice: 0,
        annualPrice: 0,
        currency: 'XAF',
        monthlyQuota: 25000,
        rateLimitPerMin: 60,
        burstLimit: 60,
        maxApiKeys: 2,
        ipAllowlistEnabled: 0,
        openapiAccess: 0,
        multiTenantAccess: 0,
        prioritySupport: 0,
        includedProducts: ['bilingual_structures', 'sections_programmes', 'technical_trades', 'classes_levels', 'receipt_verification', 'report_card_verification'],
        includedScopes: ['structure:read', 'verify:read'],
        requiresApproval: 0,
        sortOrder: 1,
      },
      {
        id: 'api_plan_institution',
        code: 'growth_api',
        name: 'Growth Admissions & Fee Sync API',
        frName: 'API Admissions & Frais Croissance',
        description: '250,000 API requests / month · 300 requests / minute rate limit · Up to 5 scoped live API keys + IP allowlisting · Programmatic online admissions submission & published fee schedule sync.',
        frDescription: '250 000 requêtes API / mois · 300 requêtes / minute · Jusqu\'à 5 clés API actives + liste blanche IP · Admissions en ligne et synchronisation des frais publiés.',
        monthlyPrice: 25000,
        annualPrice: 250000,
        currency: 'XAF',
        monthlyQuota: 250000,
        rateLimitPerMin: 300,
        burstLimit: 300,
        maxApiKeys: 5,
        ipAllowlistEnabled: 1,
        openapiAccess: 0,
        multiTenantAccess: 0,
        prioritySupport: 0,
        includedProducts: ['bilingual_structures', 'sections_programmes', 'technical_trades', 'classes_levels', 'grading_scales', 'fee_schedules', 'student_admissions', 'receipt_verification', 'report_card_verification'],
        includedScopes: ['structure:read', 'grading:read', 'fees:read', 'admissions:write', 'verify:read'],
        requiresApproval: 1,
        sortOrder: 2,
      },
      {
        id: 'api_plan_enterprise',
        code: 'enterprise_api',
        name: 'Enterprise Multi-Tenant Gateway',
        frName: 'Passerelle Entreprise Multi-Établissements',
        description: '2,000,000 API requests / month · 1,200 requests / minute burst limit · Up to 20 API keys + OpenAPI 3.1 schema access · Multi-school tenant access & priority engineering support.',
        frDescription: '2 000 000 requêtes API / mois · 1 200 requêtes / minute · Jusqu\'à 20 clés API + schéma OpenAPI 3.1 · Accès multi-écoles et support d\'ingénierie prioritaire.',
        monthlyPrice: 95000,
        annualPrice: 950000,
        currency: 'XAF',
        monthlyQuota: 2000000,
        rateLimitPerMin: 1200,
        burstLimit: 1200,
        maxApiKeys: 20,
        ipAllowlistEnabled: 1,
        openapiAccess: 1,
        multiTenantAccess: 1,
        prioritySupport: 1,
        includedProducts: ['bilingual_structures', 'sections_programmes', 'technical_trades', 'classes_levels', 'grading_scales', 'fee_schedules', 'student_admissions', 'receipt_verification', 'report_card_verification'],
        includedScopes: ['structure:read', 'grading:read', 'fees:read', 'admissions:write', 'verify:read'],
        requiresApproval: 1,
        sortOrder: 3,
      },
    ];
    for (const pl of apiPlansSeed) {
      await dbExecute(
        `INSERT INTO api_plans (
           id, code, name, fr_name, description, fr_description,
           monthly_price, annual_price, currency,
           monthly_quota, rate_limit_per_min, burst_limit,
           max_api_keys, ip_allowlist_enabled, openapi_access, multi_tenant_access, priority_support,
           included_products_json, included_scopes_json, requires_approval, is_active, sort_order, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          pl.id, pl.code, pl.name, pl.frName, pl.description, pl.frDescription,
          pl.monthlyPrice, pl.annualPrice, pl.currency, pl.monthlyQuota, pl.rateLimitPerMin, pl.burstLimit,
          pl.maxApiKeys, pl.ipAllowlistEnabled, pl.openapiAccess, pl.multiTenantAccess, pl.prioritySupport,
          JSON.stringify(pl.includedProducts), JSON.stringify(pl.includedScopes), pl.requiresApproval, pl.sortOrder, now,
        ]
      );
    }
  }

  // 9. Global i18n, Multi-Currency Governance, Grading Scales & Comment Bank (no demo schools or fake student records)
  await dbExecute(
    `UPDATE payments SET verification_code = 'VRF-' || receipt_number, approved_at = COALESCE(approved_at, created_at)
     WHERE (verification_code IS NULL OR verification_code = '') AND approval_status = 'approved'`
  ).catch(() => {});
  await ensureReportCardGovernanceSeeds(now);
}

// Removed legacy demo seedCameroonAcademicAndFees() — new tenants start clean upon subscription approval.

export async function ensureSchoolGradingAndBankSeeds(schoolId: string, now = new Date().toISOString()) {
  const existingScale = await dbQueryOne<{ id: string }>(
    `SELECT id FROM school_grading_scales WHERE school_id = ? LIMIT 1`,
    [schoolId]
  );

  if (!existingScale) {
    const scaleId = `scale_${schoolId}_cam20`;
    await dbExecute(
      `INSERT INTO school_grading_scales (id, school_id, name, education_system_id, max_mark, pass_mark, rounding_precision, is_default, is_active, created_at, updated_at)
       VALUES (?, ?, 'Cameroon Bilingual /20 & Competency Scale', NULL, 20, 10, 2, 1, 1, ?, ?)`,
      [scaleId, schoolId, now, now]
    );

    const bands: Array<[string, number, number, number, number, string, number, string, string, string, number]> = [
      ['b1', 18, 20, 1, 1, 'A+', 4.0, 'Excellent', 'Très Bien', 'LEVEL IV', 1],
      ['b2', 16, 18, 1, 0, 'A', 3.75, 'Very Good', 'Bien', 'LEVEL IV', 2],
      ['b3', 15, 16, 1, 0, 'B+', 3.5, 'Good', 'Assez Bien', 'LEVEL III', 3],
      ['b4', 14, 15, 1, 0, 'B', 3.0, 'Credit', 'Assez Bien', 'LEVEL III', 4],
      ['b5', 12, 14, 1, 0, 'C+', 2.5, 'Fairly Good', 'Passable+', 'LEVEL II', 5],
      ['b6', 10, 12, 1, 0, 'C', 2.0, 'Pass', 'Passable', 'LEVEL II', 6],
      ['b7', 0, 10, 1, 0, 'U', 0.0, 'Below Pass', 'Insuffisant', 'LEVEL I', 7],
    ];
    for (const b of bands) {
      await dbExecute(
        `INSERT INTO grading_bands (id, school_id, scale_id, min_mark, max_mark, min_inclusive, max_inclusive, grade_letter, gpa_point, en_remark, fr_remark, performance_level, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [`gb_${schoolId}_${b[0]}`, schoolId, scaleId, b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], b[10]]
      );
    }

    const competencies: Array<[string, string, string, string, number, number, number, number, number]> = [
      ['c1', 'CTBA/CWVA', 'Competences Very Well Acquired', 'Compétences Très Bien Acquises', 18, 20, 1, 1, 1],
      ['c2', 'CBA/CWA', 'Competences Well Acquired', 'Compétences Bien Acquises', 16, 18, 1, 0, 2],
      ['c3', 'CA', 'Competences Acquired', 'Compétences Acquises', 14, 16, 1, 0, 3],
      ['c4', 'CMA/CAA', 'Competences Moderately Acquired', 'Compétences Moyennement Acquises', 10, 14, 1, 0, 4],
      ['c5', 'CNA', 'Competences Not Acquired', 'Compétences Non Acquises', 0, 10, 1, 0, 5],
    ];
    for (const c of competencies) {
      await dbExecute(
        `INSERT INTO competency_remarks (id, school_id, scale_id, code, en_label, fr_label, min_mark, max_mark, min_inclusive, max_inclusive, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [`cr_${schoolId}_${c[0]}`, schoolId, scaleId, c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8]]
      );
    }

    const perfLevels: Array<[string, string, string, string, number, number, string, string, number]> = [
      ['p4', 'LEVEL IV', 'LEVEL IV — Distinguished Mastery (16 – 20)', 'NIVEAU IV — Maîtrise Supérieure (16 – 20)', 16, 20, 'Student demonstrates complete autonomous mastery, analytical depth, and consistent application across complex tasks.', 'L\'élève fait preuve d\'une maîtrise autonome complète, d\'une grande profondeur analytique et d\'une application constante.', 1],
      ['p3', 'LEVEL III', 'LEVEL III — Proficient Achievement (14 – <16)', 'NIVEAU III — Compétence Confirmée (14 – <16)', 14, 16, 'Student reliably applies core subject concepts and executes practical & theoretical evaluations accurately.', 'L\'élève applique de manière fiable les notions essentielles et réussit les évaluations théoriques et pratiques.', 2],
      ['p2', 'LEVEL II', 'LEVEL II — Developing / Pass (10 – <14)', 'NIVEAU II — Compétence en Cours d\'Acquisition (10 – <14)', 10, 14, 'Student meets baseline academic standards but requires structured practice for higher consistency.', 'L\'élève atteint le seuil minimal attendu mais nécessite un entraînement régulier pour consolider ses acquis.', 3],
      ['p1', 'LEVEL I', 'LEVEL I — Remediation Required (0 – <10)', 'NIVEAU I — Accompagnement Requis (0 – <10)', 0, 10, 'Student requires targeted remedial support, supervised study sessions, and closer family-school follow-up.', 'L\'élève nécessite un soutien ciblé, des travaux dirigés et un suivi étroit entre la famille et l\'établissement.', 4],
    ];
    for (const p of perfLevels) {
      await dbExecute(
        `INSERT INTO performance_level_descriptions (id, school_id, scale_id, level_code, en_title, fr_title, min_mark, max_mark, en_description, fr_description, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [`pld_${schoolId}_${p[0]}`, schoolId, scaleId, p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8]]
      );
    }
  }

  // Teacher Comment Bank Categories & Comments
  const existingCat = await dbQueryOne<{ id: string }>(
    `SELECT id FROM teacher_comment_categories WHERE school_id = ? LIMIT 1`,
    [schoolId]
  );
  if (!existingCat) {
    const categories: Array<[string, string, string, string, string, string, number]> = [
      ['acad_com', 'ACADEMIC_COMMENTS', 'Academic Comments', 'Appréciations Académiques', 'academic', 'comment', 1],
      ['acad_rec', 'ACADEMIC_RECOMMENDATIONS', 'Academic Recommendations', 'Recommandations Académiques', 'academic', 'recommendation', 2],
      ['cond_com', 'CONDUCT_COMMENTS', 'Conduct Comments', 'Appréciations de Conduite', 'conduct', 'comment', 3],
      ['cond_rec', 'CONDUCT_RECOMMENDATIONS', 'Conduct Recommendations', 'Recommandations Comportementales', 'conduct', 'recommendation', 4],
    ];
    for (const cat of categories) {
      await dbExecute(
        `INSERT INTO teacher_comment_categories (id, school_id, code, en_name, fr_name, comment_group, entry_type, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [`tcc_${schoolId}_${cat[0]}`, schoolId, cat[1], cat[2], cat[3], cat[4], cat[5], cat[6]]
      );
    }

    const comments: Array<[string, string, string, string, string, number]> = [
      // Academic Comments
      ['acad_com', 'AC-01', 'Outstanding mastery and consistent analytical precision across evaluations.', 'Maîtrise remarquable et rigueur analytique constante dans les évaluations.', 'positive', 1],
      ['acad_com', 'AC-02', 'Very good academic progress; sustains strong engagement in class.', 'Très bons progrès académiques ; maintient une forte implication en classe.', 'positive', 2],
      ['acad_com', 'AC-03', 'Satisfactory attainment of core curriculum objectives with room to excel.', 'Acquisition satisfaisante des objectifs essentiels avec une marge de progression.', 'neutral', 3],
      ['acad_com', 'AC-04', 'Irregular performance across continuous assessments and term exams.', 'Résultats irréguliers entre les évaluations continues et les examens.', 'caution', 4],
      ['acad_com', 'AC-05', 'Significant academic gaps observed; requires urgent remedial reinforcement.', 'Lacunes importantes observées ; un rattrapage ciblé est indispensable.', 'alert', 5],

      // Academic Recommendations
      ['acad_rec', 'AR-01', 'Encourage participation in Honors / Olympiad STEM & Humanities enrichment.', 'Encourager la participation aux ateliers d\'excellence et olympiades.', 'positive', 1],
      ['acad_rec', 'AR-02', 'Maintain steady daily revision and deepen practical problem-solving drills.', 'Maintenir un rythme de révision régulier et approfondir les exercices pratiques.', 'positive', 2],
      ['acad_rec', 'AR-03', 'Prioritize weak foundational modules through weekly tutorial sessions.', 'Renforcer les matières fragiles par des séances hebdomadaires de travaux dirigés.', 'neutral', 3],
      ['acad_rec', 'AR-04', 'Mandatory structured study timetable and parent-monitored homework review.', 'Mettre en place un emploi du temps d\'étude encadré avec suivi parental.', 'alert', 4],

      // Conduct Comments
      ['cond_com', 'CC-01', 'Exemplary discipline, punctuality, and constructive leadership among peers.', 'Discipline exemplaire, ponctualité et leadership constructif auprès des pairs.', 'positive', 1],
      ['cond_com', 'CC-02', 'Respectful, cooperative, and attentive during lessons and workshops.', 'Élève respectueux(se), coopératif(ve) et attentif(ve) en cours et en atelier.', 'positive', 2],
      ['cond_com', 'CC-03', 'Generally well-behaved though occasional classroom distractions noted.', 'Comportement globalement correct malgré quelques distractions ponctuelles.', 'neutral', 3],
      ['cond_com', 'CC-04', 'Frequent tardiness or unexcused absences negatively impact class continuity.', 'Retards fréquents ou absences non justifiées nuisant à la continuité du travail.', 'alert', 4],

      // Conduct Recommendations
      ['cond_rec', 'CR-01', 'Commend for School Conduct Roll of Honor and peer mentoring role.', 'Féliciter pour le Tableau d\'Honneur de conduite et le rôle de parrainage.', 'positive', 1],
      ['cond_rec', 'CR-02', 'Continue demonstrating personal accountability and punctual attendance.', 'Continuer à faire preuve de responsabilité personnelle et d\'assiduité.', 'positive', 2],
      ['cond_rec', 'CR-03', 'Improve morning punctuality and adherence to workshop safety protocols.', 'Améliorer la ponctualité matinale et le respect des consignes d\'atelier.', 'caution', 3],
      ['cond_rec', 'CR-04', 'Parent-Principal conduct review conference recommended next term.', 'Entretien de suivi comportemental entre parents et direction recommandé.', 'alert', 4],
    ];
    for (const cm of comments) {
      await dbExecute(
        `INSERT INTO teacher_comments (id, school_id, category_id, code, en_text, fr_text, severity_tag, sort_order, is_active, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'system', ?)`,
        [`tc_${schoolId}_${cm[1]}`, schoolId, `tcc_${schoolId}_${cm[0]}`, cm[1], cm[2], cm[3], cm[4], cm[5], now]
      );
    }
  }

  // Conduct Criteria
  const existingCrit = await dbQueryOne<{ id: string }>(
    `SELECT id FROM report_card_conduct_criteria WHERE school_id = ? LIMIT 1`,
    [schoolId]
  );
  if (!existingCrit) {
    const criteria: Array<[string, string, string, number, number, number]> = [
      ['ATTENDANCE', 'Regular Attendance', 'Assiduité en Classe', 5, 1, 1],
      ['PUNCTUALITY', 'Punctuality', 'Ponctualité', 5, 1, 2],
      ['PARTICIPATION', 'Class Participation', 'Participation Active', 5, 1, 3],
      ['BEHAVIOUR', 'General Behaviour', 'Comportement Général', 5, 1, 4],
      ['DISCIPLINE', 'School Rules & Discipline', 'Respect du Règlement', 5, 1, 5],
      ['COLLABORATION', 'Teamwork & Collaboration', 'Esprit d\'Équipe', 5, 1, 6],
      ['RESPONSIBILITY', 'Personal Responsibility', 'Sens des Responsabilités', 5, 1, 7],
    ];
    for (const cr of criteria) {
      await dbExecute(
        `INSERT INTO report_card_conduct_criteria (id, school_id, code, en_label, fr_label, max_rating, weight, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [`rcc_${schoolId}_${cr[0]}`, schoolId, cr[0], cr[1], cr[2], cr[3], cr[4], cr[5]]
      );
    }
  }

  // Default Back-Cover Programme Showcase Cards (linked cleanly to active trades/programmes if any)
  const existingCards = await dbQueryOne<{ id: string }>(
    `SELECT id FROM report_card_programme_cards WHERE school_id = ? LIMIT 1`,
    [schoolId]
  );
  if (!existingCards) {
    const trades = await dbQueryAll<{ id: string; code: string; name: string; description: string }>(
      `SELECT id, code, name, description FROM technical_trades WHERE school_id = ? ORDER BY sort_order ASC LIMIT 4`,
      [schoolId]
    );
    const defaultShowcase =
      trades.length > 0
        ? trades.map((t, idx) => ({
            id: `rpc_${schoolId}_${idx + 1}`,
            code: t.code,
            enTitle: t.name,
            frTitle: t.name,
            enSubtitle: 'Configured Technical & Vocational Pathway',
            frSubtitle: 'Filière Technique et Professionnelle Configurée',
            enDescription: t.description || 'Applied workshop and theoretical curriculum.',
            frDescription: t.description || 'Formation théorique et pratique en atelier.',
            linkedTradeId: t.id,
            sortOrder: idx + 1,
          }))
        : [
            {
              id: `rpc_${schoolId}_1`,
              code: 'GEN-SCI',
              enTitle: 'General Education & Sciences',
              frTitle: 'Enseignement Général et Sciences',
              enSubtitle: 'Anglophone & Francophone Tracks',
              frSubtitle: 'Sections Anglophone et Francophone',
              enDescription: 'Mathematics, Physics, Chemistry, Biology, Humanities & Digital Literacy.',
              frDescription: 'Mathématiques, Physique, Chimie, SVT, Lettres et Informatique.',
              linkedTradeId: null,
              sortOrder: 1,
            },
            {
              id: `rpc_${schoolId}_2`,
              code: 'TECH-VOC',
              enTitle: 'Technical & Practical Workshops',
              frTitle: 'Ateliers Techniques et Pratiques',
              enSubtitle: 'Competency-Based Trade Training',
              frSubtitle: 'Formation Technique par Compétences',
              enDescription: 'Structured practical lab and workshop evaluations preparing learners for national trades.',
              frDescription: 'Évaluations pratiques en atelier préparant aux métiers techniques.',
              linkedTradeId: null,
              sortOrder: 2,
            },
          ];

    for (const c of defaultShowcase) {
      await dbExecute(
        `INSERT INTO report_card_programme_cards (
           id, school_id, code, en_title, fr_title, en_subtitle, fr_subtitle, en_description, fr_description,
           linked_trade_id, linked_programme_id, image_asset_id, image_url, sort_order, is_active, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, '', ?, 1, ?, ?)`,
        [c.id, schoolId, c.code, c.enTitle, c.frTitle, c.enSubtitle, c.frSubtitle, c.enDescription, c.frDescription, c.linkedTradeId, c.sortOrder, now, now]
      );
    }
  }
}

export async function ensureReportCardGovernanceSeeds(now = new Date().toISOString()) {
  // 1. Supported Languages
  await dbExecute(
    `INSERT INTO supported_languages (code, name, native_name, is_active, is_default, created_at)
     VALUES ('en', 'English', 'English', 1, 1, ?)
     ON CONFLICT (code) DO NOTHING`,
    [now]
  );
  await dbExecute(
    `INSERT INTO supported_languages (code, name, native_name, is_active, is_default, created_at)
     VALUES ('fr', 'French', 'Français', 1, 0, ?)
     ON CONFLICT (code) DO NOTHING`,
    [now]
  );

  // 2. Centralized Translation Keys
  for (const entry of DEFAULT_TRANSLATION_ENTRIES) {
    await dbExecute(
      `INSERT INTO translation_keys (id, key_name, namespace, en_text, fr_text, context_note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (key_name) DO NOTHING`,
      [`tk_${entry.key.replace(/[^a-z0-9_]/gi, '_')}`, entry.key, entry.namespace, entry.en, entry.fr, entry.context || '', now]
    );
  }

  // 3. Supported Currencies (XAF Default for Cameroon + International)
  const currencies: Array<[string, string, string, string, number, number, number]> = [
    ['XAF', 'Central African CFA Franc (BEAC)', 'FCFA', 'FCFA', 0, 1, 1],
    ['USD', 'US Dollar', '$', 'symbol', 2, 0, 2],
    ['EUR', 'Euro', '€', 'symbol', 2, 0, 3],
    ['GBP', 'British Pound Sterling', '£', 'symbol', 2, 0, 4],
    ['CAD', 'Canadian Dollar', 'CA$', 'symbol', 2, 0, 5],
  ];
  for (const cur of currencies) {
    await dbExecute(
      `INSERT INTO supported_currencies (code, name, symbol, display_format, decimal_precision, is_active, is_default_cameroon, sort_order)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT (code) DO NOTHING`,
      [cur[0], cur[1], cur[2], cur[3], cur[4], cur[5], cur[6]]
    );
  }

  // 4. Exchange Rates (Reference Rates — modifiable in Super Admin)
  const fxPairs: Array<[string, string, number]> = [
    ['USD', 'XAF', 610],
    ['EUR', 'XAF', 655.957],
    ['GBP', 'XAF', 775],
    ['CAD', 'XAF', 445],
  ];
  for (const [base, target, rate] of fxPairs) {
    await dbExecute(
      `INSERT INTO exchange_rates (id, base_currency, target_currency, rate, effective_date, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, 'system', ?)
       ON CONFLICT (base_currency, target_currency) DO NOTHING`,
      [`fx_${base}_${target}`, base, target, rate, now.slice(0, 10), now]
    );
  }

  // 5. Seed Grading Scales, Comment Bank, Conduct Criteria & Showcase Cards for all schools
  const allSchools = await dbQueryAll<{ id: string; ministry_labels_json: string }>(`SELECT id, ministry_labels_json FROM schools`);
  for (const sch of allSchools) {
    await ensureSchoolGradingAndBankSeeds(sch.id, now);
    if (!sch.ministry_labels_json || sch.ministry_labels_json === '{}') {
      const defaultMinistry = {
        enRepublic: 'REPUBLIC OF CAMEROON',
        frRepublic: 'RÉPUBLIQUE DU CAMEROUN',
        enMotto: 'Peace - Work - Fatherland',
        frMotto: 'Paix - Travail - Patrie',
        enMinistry: 'MINISTRY OF SECONDARY EDUCATION',
        frMinistry: 'MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES',
        enDelegation: 'REGIONAL DELEGATION OF EDUCATION',
        frDelegation: 'DÉLÉGATION RÉGIONALE DES ENSEIGNEMENTS',
        enSubDelegation: 'DIVISIONAL DELEGATION',
        frSubDelegation: 'DÉLÉGATION DÉPARTEMENTALE',
      };
      await dbExecute(
        `UPDATE schools SET ministry_labels_json = ?, multi_currency_enabled = 1 WHERE id = ?`,
        [JSON.stringify(defaultMinistry), sch.id]
      );
    }
  }
}

export const PLATFORM_SEED_VERSION = '2026-12-31-v11-clean';

export async function seedWhatsappDefaults(): Promise<void> {
  const now = new Date().toISOString();

  // 1. Singleton Meta WhatsApp Cloud API config (unconfigured until Super Admin enters real credentials or env vars)
  await dbExecute(
    `INSERT INTO whatsapp_config (
      id, is_enabled, phone_number_id, waba_id, meta_app_id,
      encrypted_access_token, encrypted_app_secret, encrypted_webhook_verify_token,
      api_version, default_sender_name, business_display_name, default_country_code,
      connection_status, max_retries, retry_interval_seconds, daily_send_limit,
      updated_by, updated_at
    ) VALUES (
      'default', 0, '', '', '',
      '', '', '',
      'v22.0', 'KRR Global', 'KRR Global School Management', '+237',
      'not_configured', 3, 120, 2000,
      'system_seed', ?
    ) ON CONFLICT (id) DO NOTHING`,
    [now]
  ).catch(() => {});

  // 2. Singleton Gemini AI Assistant config (disabled until Super Admin activates and GEMINI_API_KEY is set on server)
  const defaultInstructions = [
    'You are the official KRR GLOBAL WhatsApp AI Assistant.',
    'Respond professionally, warmly, and concisely in the user’s language (English or French).',
    'Assist schools, principals, teachers, parents, students, and prospective subscribers with:',
    '- Explaining KRR GLOBAL platform capabilities, bilingual school management, and portals.',
    '- Guiding schools through onboarding, subscription plans, and manual payment activation via enabled MTN Mobile Money or Orange Money channels.',
    '- Explaining QR report card and receipt verification (/verify), dashboard access, password recovery, and PWA installation.',
    '- Answering frequently asked questions strictly using the supplied official knowledge base and live platform facts.',
    'STRICT SAFETY & ACCURACY RULES:',
    '- Never invent or confirm payments, subscription activations, account credentials, grades, attendance, or academic results.',
    '- Never reveal private student data, passwords, API keys, tokens, or internal database details.',
    '- If a request involves payment disputes, refunds, account verification, private student records, or anything outside your verified knowledge, politely escalate to KRR Global human support.',
    '- Keep responses structured and easy to read on WhatsApp (short paragraphs or brief bullets).',
  ].join('\n');

  await dbExecute(
    `INSERT INTO whatsapp_ai_config (
      id, is_enabled, model, thinking_level, assistant_name, assistant_description,
      system_instructions, response_language, response_style, response_length,
      operating_hours_enabled, operating_days_json, operating_start_hour, operating_end_hour, timezone,
      welcome_message_en, welcome_message_fr,
      fallback_message_en, fallback_message_fr,
      off_hours_message_en, off_hours_message_fr,
      escalation_keywords_json, escalation_contact_name, escalation_contact_phone, escalation_contact_email,
      max_history_turns, last_test_status, updated_by, updated_at
    ) VALUES (
      'default', 0, 'gemini-helium', 'low', 'KRR Global Assistant',
      'Official bilingual WhatsApp support and guidance assistant for KRR Global.',
      ?, 'auto', 'professional', 'concise',
      0, '[1,2,3,4,5,6]', 7, 20, 'Africa/Douala',
      'Welcome to KRR Global! I can help with school registration, subscription plans, MTN MoMo / Orange Money payments, QR report card verification, dashboard access, and support. How can I assist you today?',
      'Bienvenue chez KRR Global ! Je peux vous aider pour l''inscription de votre école, les abonnements, les paiements MTN MoMo / Orange Money, la vérification QR des bulletins, l''accès au portail et l''assistance. Comment puis-je vous aider ?',
      'I could not verify an exact answer to that request right now. Please reply with "support" to reach our human support team, or email kreboya603@gmail.com.',
      'Je ne peux pas vérifier une réponse exacte à cette demande pour le moment. Répondez « support » pour joindre notre équipe humaine, ou écrivez à kreboya603@gmail.com.',
      'Thank you for contacting KRR Global. Our support desk is currently outside operating hours. Your message has been recorded and our team will follow up when support resumes.',
      'Merci d''avoir contacté KRR Global. Notre service d''assistance est actuellement hors des heures d''ouverture. Votre message est enregistré et notre équipe vous répondra dès la reprise.',
      ?, 'KRR Global Support Desk', '', 'kreboya603@gmail.com',
      6, 'untested', 'system_seed', ?
    ) ON CONFLICT (id) DO NOTHING`,
    [
      defaultInstructions,
      JSON.stringify(['human', 'agent', 'support', 'admin', 'humain', 'aide', 'plainte', 'complaint', 'refund', 'remboursement', 'urgent', 'dispute']),
      now,
    ]
  ).catch(() => {});

  // 3. Default Notification Rules (all start disabled so no unapproved sends occur)
  const rules = [
    {
      id: 'war_student_reg',
      eventKey: 'student_registration',
      eventLabel: 'Student Registration Confirmation',
      description: 'Notify parents/guardians and school administration when a new student admission is confirmed.',
      roles: ['guardian', 'school_secretary', 'principal'],
      en: 'Dear {{recipient_name}}, student registration has been confirmed at {{school_name}}. Reference: {{reference}}. Please check your parent portal for details.',
      fr: 'Cher(ère) {{recipient_name}}, l\'inscription de l\'élève est confirmée à {{school_name}}. Référence : {{reference}}. Consultez votre portail parent pour les détails.',
    },
    {
      id: 'war_fee_confirm',
      eventKey: 'fee_confirmation',
      eventLabel: 'Fee Payment & Receipt Confirmation',
      description: 'Alert parents/guardians and the bursar when a verified tuition payment receipt is issued.',
      roles: ['guardian', 'bursar'],
      en: 'Dear {{recipient_name}}, a fee payment receipt ({{reference}}) has been issued by {{school_name}} for {{amount}}. Verify anytime at {{verify_url}}.',
      fr: 'Cher(ère) {{recipient_name}}, un reçu de paiement ({{reference}}) a été émis par {{school_name}} pour {{amount}}. Vérifiez sur {{verify_url}}.',
    },
    {
      id: 'war_sub_approval',
      eventKey: 'subscription_approval',
      eventLabel: 'Subscription Approval & Renewal',
      description: 'Notify school administrators and subscribers when a KRR Global SaaS plan is approved or nearing renewal.',
      roles: ['school_admin', 'principal'],
      en: 'Hello {{recipient_name}}, your KRR Global subscription update for {{school_name}}: {{summary}}.',
      fr: 'Bonjour {{recipient_name}}, mise à jour de votre abonnement KRR Global pour {{school_name}} : {{summary}}.',
    },
    {
      id: 'war_exam_announce',
      eventKey: 'examination_announcement',
      eventLabel: 'Examination Announcement',
      description: 'Broadcast official examination timetables and room notices to students, parents, and staff.',
      roles: ['student', 'guardian', 'teacher', 'exam_officer'],
      en: '{{school_name}} Examination Notice: {{summary}}. Please consult your authorized portal for the full timetable.',
      fr: 'Avis d\'examen {{school_name}} : {{summary}}. Veuillez consulter votre portail autorisé pour le calendrier complet.',
    },
    {
      id: 'war_report_card',
      eventKey: 'report_card_available',
      eventLabel: 'Report Card Available',
      description: 'Inform parents/guardians and students when approved QR-secured report cards are ready.',
      roles: ['guardian', 'student'],
      en: 'Dear {{recipient_name}}, approved report cards for {{period}} at {{school_name}} are now available in the portal.',
      fr: 'Cher(ère) {{recipient_name}}, les bulletins approuvés de {{period}} à {{school_name}} sont désormais disponibles sur le portail.',
    },
    {
      id: 'war_school_meeting',
      eventKey: 'school_meeting',
      eventLabel: 'School Meeting Reminder',
      description: 'Send reminders for PTA, staffroom, or executive meetings.',
      roles: ['guardian', 'teacher', 'principal', 'vice_principal'],
      en: 'Meeting Reminder from {{school_name}}: {{summary}} on {{date}}.',
      fr: 'Rappel de réunion de {{school_name}} : {{summary}} le {{date}}.',
    },
    {
      id: 'war_emergency',
      eventKey: 'emergency_announcement',
      eventLabel: 'Emergency Campus Announcement',
      description: 'High-priority campus safety or schedule closure alerts for all eligible school roles.',
      roles: ['guardian', 'student', 'teacher', 'principal', 'vice_principal', 'bursar', 'school_secretary', 'discipline_master', 'security_supervisor'],
      en: 'URGENT NOTICE — {{school_name}}: {{summary}}.',
      fr: 'AVIS URGENT — {{school_name}} : {{summary}}.',
    },
    {
      id: 'war_account_notice',
      eventKey: 'account_notification',
      eventLabel: 'Account & Portal Access Notification',
      description: 'Send account readiness or portal login guidance (never passwords or raw tokens).',
      roles: ['school_admin', 'teacher', 'guardian', 'student'],
      en: 'Hello {{recipient_name}}, there is an account update for your {{school_name}} portal. Please sign in at {{portal_url}} to continue.',
      fr: 'Bonjour {{recipient_name}}, une mise à jour concerne votre compte portail {{school_name}}. Connectez-vous sur {{portal_url}} pour continuer.',
    },
  ];
  for (const r of rules) {
    await dbExecute(
      `INSERT INTO whatsapp_notification_rules (
        id, event_key, event_label, description, is_enabled, recipient_roles_json,
        template_id, fallback_text_en, fallback_text_fr, updated_by, updated_at
      ) VALUES (?, ?, ?, ?, 0, ?, '', ?, ?, 'system_seed', ?)
      ON CONFLICT (event_key) DO NOTHING`,
      [r.id, r.eventKey, r.eventLabel, r.description, JSON.stringify(r.roles), r.en, r.fr, now]
    ).catch(() => {});
  }

  // 4. Official Grounded Knowledge Base across all 12 requested categories
  const kbItems = [
    {
      id: 'wakb_about_krr',
      category: 'About KRR GLOBAL',
      title: 'Overview of KRR Global School Management Platform',
      language: 'both',
      priority: 100,
      keywords: ['krr', 'global', 'platform', 'about', 'overview', 'school management', 'bilingual', 'plateforme', 'gestion scolaire'],
      content: 'KRR Global (https://krrglobal.online) is an enterprise multi-school management and academic governance platform serving English, French, and bilingual schools. It provides role-based portals for Super Admins, Principals, Vice Principals, Bursars, Secretaries, HODs, Exam Officers, Teachers, Discipline Masters, Security Leads, Students, and Parents/Guardians—plus QR-verified report cards and tuition receipts.',
    },
    {
      id: 'wakb_school_reg',
      category: 'School registration',
      title: 'How a School Registers and Onboards on KRR Global',
      language: 'both',
      priority: 95,
      keywords: ['register', 'registration', 'onboard', 'new school', 'create school', 'inscrire', 'inscription', 'nouvelle école'],
      content: 'To register your school on KRR Global, visit https://krrglobal.online/pricing, choose a subscription plan (Starter Campus, Standard Bilingual, or Enterprise Multi-Campus), submit your school name, official email, phone number, and mobile money payment reference. Once verified and approved by the KRR Global team, your school workspace and authorized administrator portal are activated.',
    },
    {
      id: 'wakb_sub_plans',
      category: 'Subscription plans',
      title: 'Official SaaS School & Developer API Subscription Plans',
      language: 'both',
      priority: 95,
      keywords: ['plan', 'plans', 'pricing', 'price', 'cost', 'fcfa', 'starter', 'standard', 'enterprise', 'api', 'tarif', 'abonnement', 'prix'],
      content: 'Current school subscription tiers (also read live from the database): Starter Campus (120,000 FCFA / 365 days, up to 350 students & 35 staff), Standard Bilingual (250,000 FCFA / 365 days, up to 1,200 students & 120 staff), and Enterprise Multi-Campus (480,000 FCFA / 365 days, up to 5,000 students & 400 staff). Developer API Marketplace tiers offer 25,000 / 250,000 / 2,000,000 monthly API requests with scoped live API keys.',
    },
    {
      id: 'wakb_sub_activation',
      category: 'Subscription activation',
      title: 'How Subscription Activation & Verification Work',
      language: 'both',
      priority: 90,
      keywords: ['activate', 'activation', 'pending', 'verify payment', 'transaction id', 'reference', 'activer', 'validation', 'renouvellement'],
      content: 'After paying via an enabled payment method on https://krrglobal.online/pricing, submit your transaction reference on the subscription page. KRR Global administrators manually verify the payment against merchant statements before activating your plan. The AI assistant cannot confirm or activate payments automatically; for status checks on a submitted reference, ask to speak with human support.',
    },
    {
      id: 'wakb_momo',
      category: 'MTN Mobile Money',
      title: 'Paying via MTN Mobile Money (MoMo)',
      language: 'both',
      priority: 90,
      keywords: ['mtn', 'momo', 'mobile money', '*126#', 'transfer', 'paiement mtn'],
      content: 'To pay using MTN Mobile Money (MoMo), dial *126#, select Transfer Money, send the exact plan amount to the live merchant number displayed on https://krrglobal.online/pricing, verify the account name, and keep your MoMo Transaction ID. Always confirm the latest merchant number directly on the pricing page before sending funds.',
    },
    {
      id: 'wakb_om',
      category: 'Orange Money',
      title: 'Paying via Orange Money (OM)',
      language: 'both',
      priority: 90,
      keywords: ['orange', 'om', 'orange money', '#150#', 'paiement orange'],
      content: 'To pay using Orange Money (OM), dial #150#, authorize the payment to the official Orange Money merchant line displayed on https://krrglobal.online/pricing, and retain your OM Transaction Reference to submit for verification. Always confirm the current merchant number directly on the pricing page.',
    },
    {
      id: 'wakb_account_mgmt',
      category: 'Account management',
      title: 'Login, Account Activation & Password Recovery',
      language: 'both',
      priority: 90,
      keywords: ['login', 'sign in', 'password', 'forgot', 'reset', 'activate account', 'token', 'connexion', 'mot de passe', 'réinitialiser'],
      content: 'Sign in using your authorized portal route (e.g., /principal, /bursar, /teacher, /student, /parent). First-time users with an activation token can use "Activate Account with Token" on the login screen. If you forgot your password, click "Forgot password?" to request a reset token from your school administrator or registered email. Never share your password or reset token in WhatsApp.',
    },
    {
      id: 'wakb_dashboard',
      category: 'School dashboard usage',
      title: 'Role-Based School Portals & PWA Installation',
      language: 'both',
      priority: 85,
      keywords: ['dashboard', 'portal', 'install', 'pwa', 'app', 'android', 'iphone', 'portail', 'tableau de bord', 'installer'],
      content: 'Each staff member, student, and parent is routed to a role-specific portal governed by permissions. KRR Global can be installed directly as a Progressive Web App (PWA) from Chrome, Edge, or Safari ("Install app" or "Add to Home Screen") on Android, iPhone, iPad, Windows, Mac, and Chromebook for quick one-tap access.',
    },
    {
      id: 'wakb_academic',
      category: 'Academic management',
      title: 'Bilingual Academic Structure, Marks & Timetables',
      language: 'both',
      priority: 85,
      keywords: ['academic', 'classes', 'subjects', 'grades', 'marks', 'attendance', 'timetable', 'exam', 'bilingual', 'notes', 'présences', 'emploi du temps'],
      content: 'Schools manage English and French subsystems, technical trades, classes, streams, subjects, coefficients, daily attendance registers, timetables, examination halls, and mark entry inside their dedicated tenant workspace. Final publication of marks and report cards follows school approval workflows.',
    },
    {
      id: 'wakb_report_cards',
      category: 'Report cards',
      title: 'Report Card Submission, Downloads & QR Verification',
      language: 'both',
      priority: 90,
      keywords: ['report card', 'bulletin', 'qr', 'verify', 'scanner', 'receipt', 'reçu', 'vérifier', 'transcript'],
      content: 'Teachers enter sequence marks and submit them for HOD/Principal review. Approved report cards and tuition receipts carry cryptographic QR codes. Anyone can verify authenticity publicly at https://krrglobal.online/verify by scanning the QR code with their camera, uploading a QR photo/screenshot, or entering the verification code.',
    },
    {
      id: 'wakb_support',
      category: 'Technical support',
      title: 'Technical Issues, Camera Access & Escalation',
      language: 'both',
      priority: 85,
      keywords: ['bug', 'error', 'camera', 'not working', 'help', 'support', 'ticket', 'erreur', 'caméra', 'problème', 'assistance'],
      content: 'If the QR scanner camera is blocked, allow camera access in your browser site settings or use the "Take QR Photo" / "Upload QR Image" option on /verify. For login failures, billing checks, or technical issues that cannot be resolved here, reply "support" or email kreboya603@gmail.com to escalate to our engineering team.',
    },
    {
      id: 'wakb_contact',
      category: 'Contact and assistance',
      title: 'Official KRR Global Contact Channels',
      language: 'both',
      priority: 95,
      keywords: ['contact', 'email', 'phone', 'office', 'address', 'yaounde', 'douala', 'contacter', 'téléphone'],
      content: 'Official KRR Global Support Email: kreboya603@gmail.com. Website: https://krrglobal.online. Education Technology Centers: Yaoundé and Douala, Cameroon. For school-specific matters (tuition balances, report cards, discipline, or admissions), please contact your school administration directly through your authorized portal.',
    },
  ];
  for (const kb of kbItems) {
    await dbExecute(
      `INSERT INTO whatsapp_knowledge_base (
        id, category, title, content, keywords_json, language, is_published, priority, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, 'system_seed', ?, ?)
      ON CONFLICT (id) DO NOTHING`,
      [kb.id, kb.category, kb.title, kb.content, JSON.stringify(kb.keywords), kb.language, kb.priority, now, now]
    ).catch(() => {});
  }

  // 5. Starter LOCAL-ONLY templates (explicitly labeled source='local', meta_status='local_only' — NEVER faked as Meta-approved)
  const localTemplates = [
    {
      id: 'watpl_school_announcement_en',
      name: 'krr_school_announcement',
      language: 'en',
      category: 'UTILITY',
      eventKey: 'school_meeting',
      body: 'Hello {{1}}, official notice from {{2}}: {{3}}. Please check your school portal for full details.',
      vars: ['recipient_name', 'school_name', 'summary'],
    },
    {
      id: 'watpl_school_announcement_fr',
      name: 'krr_school_announcement',
      language: 'fr',
      category: 'UTILITY',
      eventKey: 'school_meeting',
      body: 'Bonjour {{1}}, avis officiel de {{2}} : {{3}}. Veuillez consulter votre portail scolaire pour plus de détails.',
      vars: ['recipient_name', 'school_name', 'summary'],
    },
    {
      id: 'watpl_fee_reminder_en',
      name: 'krr_fee_reminder',
      language: 'en',
      category: 'UTILITY',
      eventKey: 'fee_confirmation',
      body: 'Dear {{1}}, this is a reminder from {{2}} regarding tuition fees: {{3}}. Reference: {{4}}.',
      vars: ['recipient_name', 'school_name', 'summary', 'reference'],
    },
    {
      id: 'watpl_fee_reminder_fr',
      name: 'krr_fee_reminder',
      language: 'fr',
      category: 'UTILITY',
      eventKey: 'fee_confirmation',
      body: 'Cher(ère) {{1}}, rappel de {{2}} concernant les frais de scolarité : {{3}}. Référence : {{4}}.',
      vars: ['recipient_name', 'school_name', 'summary', 'reference'],
    },
    {
      id: 'watpl_exam_notice_en',
      name: 'krr_exam_notice',
      language: 'en',
      category: 'UTILITY',
      eventKey: 'examination_announcement',
      body: 'Dear {{1}}, examination notice from {{2}}: {{3}}. Consult your portal for timetables and room assignments.',
      vars: ['recipient_name', 'school_name', 'summary'],
    },
    {
      id: 'watpl_exam_notice_fr',
      name: 'krr_exam_notice',
      language: 'fr',
      category: 'UTILITY',
      eventKey: 'examination_announcement',
      body: 'Cher(ère) {{1}}, avis d\'examen de {{2}} : {{3}}. Consultez votre portail pour les horaires et salles.',
      vars: ['recipient_name', 'school_name', 'summary'],
    },
  ];
  for (const t of localTemplates) {
    await dbExecute(
      `INSERT INTO whatsapp_templates (
        id, school_id, name, language, category, source, meta_template_id, meta_status,
        header_text, body_text, footer_text, variables_json, event_key, is_enabled,
        created_by, created_at, updated_at
      ) VALUES (?, 'global', ?, ?, ?, 'local', '', 'local_only', '', ?, 'KRR Global', ?, ?, 1, 'system_seed', ?, ?)
      ON CONFLICT (id) DO NOTHING`,
      [t.id, t.name, t.language, t.category, t.body, JSON.stringify(t.vars), t.eventKey, now, now]
    ).catch(() => {});
  }
}

export async function seedEducationLevelDefaults(): Promise<void> {
  const now = new Date().toISOString();

  // 1. Global Education Level Registry (Nursery, Primary, Secondary)
  const levels = [
    {
      id: 'edlvl_nursery',
      code: 'nursery',
      name: 'Nursery Education',
      nameFr: 'Éducation Maternelle',
      description: 'Full Nursery Education management matching Secondary: enrollment, subjects, CA & Exam grading, coefficients, weighted averages, class ranking, bilingual report cards, attendance, virtual classroom, student & parent portals.',
      assessmentMode: 'secondary_minesec',
      naming: 'Nursery 1–3',
      ageMin: 3,
      ageMax: 5,
      sortOrder: 1,
      admissionReqs: ['Birth Certificate', 'Immunization Card', 'Passport Photograph (x2)', 'Parent/Guardian ID Copy', 'Authorized Collection List', 'Emergency & Allergy Form'],
      gradingPolicy: { scaleType: 'secondary_minesec', maxScore: 20, passAverage: 10, numericMarksEnabled: true, preserveExistingEngine: true, defaultScales: ['excellent', 'very_good', 'good', 'developing', 'needs_improvement'] },
      attendancePolicy: { requireCheckInOut: true, requireAuthorizedPickupId: true, subjectAttendanceEnabled: true, notifyParentsOnAbsence: true },
      timetablePolicy: { activityBased: false, dailyStart: '07:45', dailyEnd: '13:30', periodsPerDay: 8, napTimeEnabled: true },
      promotionPolicy: { requireNumericAverage: true, minAverageOutOf20: 10, requireTeacherAssessment: true, requireHeadTeacherApproval: true, preserveExistingEngine: true },
      reportCardPolicy: { format: 'minesec_secondary', preserveExistingEngine: true, showClassPosition: true, showConduct: true, showAttendance: true, showSignatures: ['teacher', 'head_teacher', 'principal'], defaultLanguage: 'bilingual' },
      languagePolicy: { supported: ['en', 'fr', 'bilingual'], defaultMode: 'bilingual' },
    },
    {
      id: 'edlvl_primary',
      code: 'primary',
      name: 'Primary Education',
      nameFr: 'Éducation Primaire',
      description: 'Full Primary Education management matching Secondary: enrollment, subjects, CA & Exam grading, coefficients, weighted averages, class ranking, bilingual report cards, attendance, virtual classroom, student & parent portals.',
      assessmentMode: 'secondary_minesec',
      naming: 'Class 1–6',
      ageMin: 6,
      ageMax: 11,
      sortOrder: 2,
      admissionReqs: ['Birth Certificate', 'Previous School Report (if applicable)', 'Passport Photograph (x2)', 'Parent/Guardian ID Copy', 'Medical Clearance Form'],
      gradingPolicy: {
        scaleType: 'secondary_minesec',
        maxScore: 20,
        passAverage: 10,
        numericMarksEnabled: true,
        preserveExistingEngine: true,
        weights: { exercise: 10, assignment: 10, ca: 20, test: 10, midterm: 15, term_exam: 35 },
        bands: [
          { min: 18, max: 20, grade: 'A+', remark: 'Outstanding' },
          { min: 16, max: 17.99, grade: 'A', remark: 'Excellent' },
          { min: 14, max: 15.99, grade: 'B+', remark: 'Very Good' },
          { min: 12, max: 13.99, grade: 'B', remark: 'Good' },
          { min: 10, max: 11.99, grade: 'C', remark: 'Fair / Pass' },
          { min: 0, max: 9.99, grade: 'D', remark: 'Needs Improvement' },
        ],
      },
      attendancePolicy: { requireCheckInOut: false, subjectAttendanceEnabled: true, notifyParentsOnAbsence: true },
      timetablePolicy: { activityBased: false, dailyStart: '07:30', dailyEnd: '15:00', periodsPerDay: 9 },
      promotionPolicy: { requireNumericAverage: true, minAverageOutOf20: 10, minAttendancePct: 75, requireHeadTeacherApproval: true, preserveExistingEngine: true },
      reportCardPolicy: { format: 'minesec_secondary', preserveExistingEngine: true, showClassPosition: true, showConduct: true, showAttendance: true, defaultLanguage: 'bilingual' },
      languagePolicy: { supported: ['en', 'fr', 'bilingual'], defaultMode: 'bilingual' },
    },
    {
      id: 'edlvl_secondary',
      code: 'secondary',
      name: 'Secondary Education',
      nameFr: 'Enseignement Secondaire',
      description: 'General and Technical Secondary Education (Forms 1–5, Lower & Upper Sixth, MINESEC bilingual report cards preserved intact).',
      assessmentMode: 'secondary_minesec',
      naming: 'Forms 1–5 & Sixth Form',
      ageMin: 11,
      ageMax: 19,
      sortOrder: 3,
      admissionReqs: ['First School Leaving Certificate (FSLC) / CEP', 'Birth Certificate', 'Previous Term Transcript', 'Passport Photograph (x2)', 'Medical Certificate'],
      gradingPolicy: { scaleType: 'secondary_minesec', maxScore: 20, passAverage: 10, preserveExistingEngine: true },
      attendancePolicy: { requireCheckInOut: false, subjectAttendanceEnabled: true, notifyParentsOnAbsence: true },
      timetablePolicy: { activityBased: false, dailyStart: '07:30', dailyEnd: '15:30', periodsPerDay: 9 },
      promotionPolicy: { requireNumericAverage: true, minAverageOutOf20: 10, preserveExistingEngine: true },
      reportCardPolicy: { format: 'minesec_secondary', preserveExistingEngine: true, defaultLanguage: 'bilingual' },
      languagePolicy: { supported: ['en', 'fr', 'bilingual'], defaultMode: 'bilingual' },
    },
  ];

  for (const lvl of levels) {
    await dbExecute(
      `INSERT INTO education_levels (
        id, code, name, name_fr, description, assessment_mode, default_naming_convention,
        age_range_min, age_range_max, admission_requirements_json, grading_policy_json,
        attendance_policy_json, timetable_policy_json, promotion_policy_json,
        report_card_policy_json, language_policy_json, is_active, is_system, sort_order,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)
      ON CONFLICT (code) DO NOTHING`,
      [
        lvl.id,
        lvl.code,
        lvl.name,
        lvl.nameFr,
        lvl.description,
        lvl.assessmentMode,
        lvl.naming,
        lvl.ageMin,
        lvl.ageMax,
        JSON.stringify(lvl.admissionReqs),
        JSON.stringify(lvl.gradingPolicy),
        JSON.stringify(lvl.attendancePolicy),
        JSON.stringify(lvl.timetablePolicy),
        JSON.stringify(lvl.promotionPolicy),
        JSON.stringify(lvl.reportCardPolicy),
        JSON.stringify(lvl.languagePolicy),
        lvl.sortOrder,
        now,
        now,
      ]
    ).catch(() => {});

    // Upgrade legacy Nursery/Primary rows to full Secondary parity (idempotent, keeps school custom data intact)
    if (lvl.code === 'nursery' || lvl.code === 'primary') {
      await dbExecute(
        `UPDATE education_levels
         SET description = ?, assessment_mode = 'secondary_minesec',
             grading_policy_json = ?, attendance_policy_json = ?,
             timetable_policy_json = ?, promotion_policy_json = ?,
             report_card_policy_json = ?, updated_at = ?
         WHERE code = ? AND assessment_mode != 'secondary_minesec'`,
        [
          lvl.description,
          JSON.stringify(lvl.gradingPolicy),
          JSON.stringify(lvl.attendancePolicy),
          JSON.stringify(lvl.timetablePolicy),
          JSON.stringify(lvl.promotionPolicy),
          JSON.stringify(lvl.reportCardPolicy),
          now,
          lvl.code,
        ]
      ).catch(() => {});
    }
  }

  // 2. Global 16 Nursery Learning Areas (EN & FR) — idempotent
  for (const la of RECOMMENDED_NURSERY_LEARNING_AREAS) {
    await dbExecute(
      `INSERT INTO nursery_learning_areas (
        id, school_id, code, name, name_fr, category, description, weekly_hours, is_compulsory, target_age_group, is_active, sort_order, created_at, updated_at
      ) VALUES (?, 'global', ?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?, ?)
      ON CONFLICT (school_id, code) DO NOTHING`,
      [`nla_glb_${la.code}`, la.code, la.name, la.nameFr, la.category, la.description, la.weeklyHours, la.targetAgeGroup, la.sortOrder, now, now]
    ).catch(() => {});
  }

  // 3. Global 5 Nursery Qualitative Assessment Scales
  for (const sc of RECOMMENDED_NURSERY_SCALES) {
    await dbExecute(
      `INSERT INTO nursery_assessment_scales (
        id, school_id, code, label, label_fr, description, color_hex, rank_order, is_active, created_at, updated_at
      ) VALUES (?, 'global', ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT (school_id, code) DO NOTHING`,
      [`nas_glb_${sc.code}`, sc.code, sc.label, sc.labelFr, sc.description, sc.colorHex, sc.rankOrder, now, now]
    ).catch(() => {});
  }

  // 4. Assign education levels to real tenant schools safely (enable Nursery, Primary & Secondary by default)
  const schools = await dbQueryAll<{ id: string }>(`SELECT id FROM schools`).catch(() => []);
  for (const sch of schools) {
    if (DEMO_SCHOOL_IDS.includes(sch.id)) continue;
    for (const lvl of levels) {
      await dbExecute(
        `INSERT INTO school_education_levels (
          id, school_id, education_level_id, education_level_code, is_enabled,
          naming_convention, report_language_mode, assessment_config_json,
          grading_config_json, promotion_config_json, admission_requirements_json,
          attendance_config_json, timetable_config_json, fee_policy_json,
          student_portal_enabled, parent_portal_enabled, module_flags_json,
          updated_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 1, ?, 'bilingual', '{}', ?, ?, ?, ?, ?, '{}', ?, 1, '{}', 'system_seed', ?, ?)
        ON CONFLICT (school_id, education_level_code) DO NOTHING`,
        [
          `sel_${sch.id}_${lvl.code}`,
          sch.id,
          lvl.id,
          lvl.code,
          lvl.naming,
          JSON.stringify(lvl.gradingPolicy),
          JSON.stringify(lvl.promotionPolicy),
          JSON.stringify(lvl.admissionReqs),
          JSON.stringify(lvl.attendancePolicy),
          JSON.stringify(lvl.timetablePolicy),
          1,
          now,
          now,
        ]
      ).catch(() => {});
      if (lvl.code === 'nursery' || lvl.code === 'primary') {
        await dbExecute(
          `UPDATE school_education_levels
           SET student_portal_enabled = 1, parent_portal_enabled = 1,
               grading_config_json = ?, promotion_config_json = ?,
               attendance_config_json = ?, updated_at = ?
           WHERE school_id = ? AND education_level_code = ?
             AND (student_portal_enabled = 0 OR grading_config_json LIKE '%"numericMarksEnabled":false%' OR grading_config_json LIKE '%"scaleType":"qualitative"%' OR grading_config_json LIKE '%"scaleType":"numeric_weighted"%')`,
          [
            JSON.stringify(lvl.gradingPolicy),
            JSON.stringify(lvl.promotionPolicy),
            JSON.stringify(lvl.attendancePolicy),
            now,
            sch.id,
            lvl.code,
          ]
        ).catch(() => {});
      }
    }

    // 5. Add new configurable education-level roles safely (non-destructive)
    const extraRoles = [
      { code: 'school_proprietor', name: 'School Proprietor', level: 12, portal: 'portal_principal', slug: '/proprietor' },
      { code: 'head_teacher', name: 'Head Teacher', level: 22, portal: 'portal_principal', slug: '/head-teacher' },
      { code: 'nursery_coordinator', name: 'Nursery Coordinator', level: 32, portal: 'portal_academic_coordinator', slug: '/nursery-coordinator' },
      { code: 'primary_coordinator', name: 'Primary Coordinator', level: 32, portal: 'portal_academic_coordinator', slug: '/primary-coordinator' },
      { code: 'nursery_teacher', name: 'Nursery Teacher', level: 60, portal: 'portal_teacher', slug: '/nursery-teacher' },
      { code: 'primary_teacher', name: 'Primary Teacher', level: 60, portal: 'portal_teacher', slug: '/primary-teacher' },
      { code: 'secondary_teacher', name: 'Secondary Teacher', level: 60, portal: 'portal_teacher', slug: '/secondary-teacher' },
      { code: 'class_teacher', name: 'Class Teacher', level: 58, portal: 'portal_teacher', slug: '/class-teacher' },
      { code: 'subject_teacher', name: 'Subject Teacher', level: 62, portal: 'portal_teacher', slug: '/subject-teacher' },
    ];
    for (const r of extraRoles) {
      const roleId = `rol_${sch.id}_${r.code}`;
      await dbExecute(
        `INSERT INTO roles (id, school_id, code, name, description, duty_post_code, hierarchy_level, is_system, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'active', ?, ?)
         ON CONFLICT (school_id, code) DO NOTHING`,
        [roleId, sch.id, r.code, r.name, `Education-level role: ${r.name}`, r.code, r.level, now, now]
      ).catch(() => {});
      await dbExecute(
        `INSERT INTO duty_posts (id, school_id, code, name, description, department_scope, target_portal, fallback_portal, route_slug, is_portal_enabled, allow_direct_login, branding_override_json, sort_order, is_system, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'all', ?, 'portal_admin', ?, 1, 1, '{}', 40, 0, 'active', ?, ?)
         ON CONFLICT (school_id, code) DO NOTHING`,
        [`dp_${sch.id}_${r.code}`, sch.id, r.code, r.name, `Configurable duty post for ${r.name}`, r.portal, r.slug, now, now]
      ).catch(() => {});

      const perms: Array<[string, string[]]> = r.code.includes('proprietor') || r.code === 'head_teacher'
        ? [
            ['students', ['view', 'create', 'edit', 'export', 'print']],
            ['attendance', ['view', 'create', 'edit', 'export']],
            ['results', ['view', 'create', 'edit', 'approve', 'export', 'print']],
            ['examinations', ['view', 'create', 'edit', 'approve']],
            ['academic', ['view', 'configure']],
            ['finance', ['view']],
            ['communication', ['view', 'create']],
          ]
        : [
            ['students', ['view', 'create', 'edit']],
            ['attendance', ['view', 'create', 'edit']],
            ['results', ['view', 'create', 'edit', 'print']],
            ['assignments', ['view', 'create', 'edit']],
            ['communication', ['view', 'create']],
          ];
      for (const [modKey, acts] of perms) {
        await dbExecute(
          `INSERT INTO role_permissions (id, school_id, role_id, module_key, actions_json)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (role_id, module_key) DO NOTHING`,
          [`rp_${roleId}_${modKey}`, sch.id, roleId, modKey, JSON.stringify(acts)]
        ).catch(() => {});
      }
    }
  }
}

async function ensureCriticalExistingDbSeeds(): Promise<void> {
  const now = new Date().toISOString();
  const defaultDemoPass = process.env.DEFAULT_SEED_PASSWORD || 'KrrSchool#2026';
  let cachedDefaultHash: string | null = null;
  const getDefaultHash = () => {
    if (!cachedDefaultHash) cachedDefaultHash = hashPassword(defaultDemoPass);
    return cachedDefaultHash;
  };

  const allowlist = getConfiguredSuperAdminAllowlist();
  const allowlistEmails = allowlist.map((sa) => sa.email.toLowerCase());
  const placeholders = allowlistEmails.map(() => '?').join(', ');

  // Fast batched check for critical SaaS plans, payment methods, AdSense site config, and Super Admin allowlist
  const [planCnt, pmCnt, siteRow, psaRows, saUsers, defaultSchool] = await Promise.all([
    dbQueryOne<{ c: number | string }>(`SELECT CAST(COUNT(*) AS INTEGER) as c FROM saas_plans`).catch(() => ({ c: 1 })),
    dbQueryOne<{ c: number | string }>(`SELECT CAST(COUNT(*) AS INTEGER) as c FROM payment_methods`).catch(() => ({ c: 1 })),
    dbQueryOne<{ id: string; adsense_publisher_id: string }>(`SELECT id, adsense_publisher_id FROM public_site_config WHERE id = 'default'`).catch(() => null),
    dbQueryAll<{ id: string; email: string; status: string; email_verified: number; is_initialized: number }>(
      `SELECT id, LOWER(email) as email, status, email_verified, is_initialized FROM platform_super_admins`
    ).catch(() => []),
    allowlistEmails.length > 0
      ? dbQueryAll<{ id: string; email: string; status: string; role: string; duty_post_code: string; email_verified: number; locked_until: string | null; failed_attempts: number; has_pw: number }>(
          `SELECT id, LOWER(email) as email, status, role, duty_post_code, email_verified, locked_until, failed_attempts,
                  CASE WHEN password_hash IS NULL OR TRIM(password_hash) = '' THEN 0 ELSE 1 END as has_pw
           FROM users WHERE LOWER(email) IN (${placeholders})`,
          allowlistEmails
        ).catch(() => [])
      : Promise.resolve([]),
    dbQueryOne<{ id: string }>(`SELECT id FROM schools ORDER BY created_at ASC LIMIT 1`).catch(() => null),
  ]);

  const targetSchoolId = defaultSchool?.id && !DEMO_SCHOOL_IDS.includes(defaultSchool.id) ? defaultSchool.id : 'platform';
  const psaByEmail = new Map<string, any>();
  for (const r of psaRows) psaByEmail.set(String(r.email || '').toLowerCase(), r);
  const userByEmail = new Map<string, any>();
  for (const u of saUsers) userByEmail.set(String(u.email || '').toLowerCase(), u);

  await Promise.all(
    allowlist.map(async (sa) => {
      const cleanEmail = sa.email.toLowerCase();
      const existingPsa = psaByEmail.get(cleanEmail);
      if (!existingPsa) {
        await dbExecute(
          `INSERT INTO platform_super_admins (id, email, full_name, designation, status, email_verified, is_initialized, activated_at, added_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'active', 1, 1, ?, 'system_bootstrap', ?, ?)
           ON CONFLICT DO NOTHING`,
          [sa.id, cleanEmail, sa.fullName, sa.designation, now, now, now]
        ).catch(() => {});
      } else if (existingPsa.status !== 'active' || Number(existingPsa.email_verified) !== 1 || Number(existingPsa.is_initialized) !== 1) {
        await dbExecute(
          `UPDATE platform_super_admins SET status = 'active', email_verified = 1, is_initialized = 1, activated_at = COALESCE(activated_at, ?), updated_at = ? WHERE id = ?`,
          [now, now, existingPsa.id]
        ).catch(() => {});
      }

      const existingUser = userByEmail.get(cleanEmail);
      if (!existingUser) {
        await dbExecute(
          `INSERT INTO users (id, school_id, email, username, display_name, password_hash, role, duty_post_code, additional_roles_json, status, must_change_password, email_verified, failed_attempts, locked_until, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'super_admin', 'super_admin', '[]', 'active', 0, 1, 0, NULL, ?, ?)
           ON CONFLICT DO NOTHING`,
          [`usr_${sa.id}`, targetSchoolId, cleanEmail, cleanEmail.split('@')[0], sa.fullName, getDefaultHash(), now, now]
        ).catch(() => {});
      } else if (
        existingUser.status !== 'active' ||
        existingUser.role !== 'super_admin' ||
        existingUser.duty_post_code !== 'super_admin' ||
        Number(existingUser.email_verified) !== 1 ||
        existingUser.locked_until ||
        Number(existingUser.failed_attempts || 0) > 0 ||
        Number(existingUser.has_pw) === 0
      ) {
        // Reactivate & unlock account while preserving any existing custom password
        await dbExecute(
          `UPDATE users SET
             status = 'active',
             role = 'super_admin',
             duty_post_code = 'super_admin',
             email_verified = 1,
             failed_attempts = 0,
             locked_until = NULL,
             password_hash = CASE WHEN password_hash IS NULL OR TRIM(password_hash) = '' THEN ? ELSE password_hash END,
             updated_at = ?
           WHERE id = ?`,
          [getDefaultHash(), now, existingUser.id]
        ).catch(() => {});
      }
    })
  );

  if (Number(pmCnt?.c || 0) === 0) {
    await dbExecute(
      `INSERT INTO payment_methods (id, school_id, code, name, provider_type, account_name, account_number, ussd_code, instructions, currency, is_enabled, is_system, display_order, created_at, updated_at)
       VALUES ('pm_momo', 'global', 'momo', 'MTN Mobile Money (MoMo)', 'mobile_money', 'KRR Global Ltd', '+237 670 000 100', '*126#', 'Dial *126#, select Transfer Money, enter the KRR Global merchant number, verify the account name, and paste your MoMo Transaction ID below.', 'XAF', 1, 1, 1, ?, ?)
       ON CONFLICT DO NOTHING`,
      [now, now]
    ).catch(() => {});
    await dbExecute(
      `INSERT INTO payment_methods (id, school_id, code, name, provider_type, account_name, account_number, ussd_code, instructions, currency, is_enabled, is_system, display_order, created_at, updated_at)
       VALUES ('pm_om', 'global', 'om', 'Orange Money (OM)', 'mobile_money', 'KRR Global Ltd', '+237 699 000 200', '#150#', 'Dial #150#, authorize the payment to the KRR Global Orange Money merchant line, and submit your OM Transaction Reference below.', 'XAF', 1, 1, 2, ?, ?)
       ON CONFLICT DO NOTHING`,
      [now, now]
    ).catch(() => {});
  }

  // One-time v6 sync (runs only when _krr_schema_meta.seed != PLATFORM_SEED_VERSION, so future Super Admin edits are preserved)
  const v6SaasTargets = [
    {
      id: 'plan_starter',
      code: 'starter',
      name: 'Starter Campus',
      tagline: 'For growing primary & community schools digitizing records',
      target: 'Up to 350 students · 35 staff',
      m: 12000,
      q: 33000,
      a: 120000,
      annualDays: 365,
      students: 350,
      staff: 35,
      gb: 15,
      feat: [
        'Up to 350 students · 35 staff',
        'Student & Guardian Master Registry',
        'Configurable Academic Terms & Grading',
        'MoMo & Orange Money Fee Tracking',
        '15 GB Cloud Storage Vault',
      ],
      featured: 0,
      order: 1,
    },
    {
      id: 'plan_institutional',
      code: 'standard_bilingual',
      name: 'Standard Bilingual',
      tagline: 'Complete Anglophone & Francophone SMIS for bilingual colleges',
      target: 'Up to 1200 students · 120 staff',
      m: 25000,
      q: 69000,
      a: 250000,
      annualDays: 365,
      students: 1200,
      staff: 120,
      gb: 50,
      feat: [
        'Up to 1200 students · 120 staff',
        'All Professional Duty Portals (Bilingual EN/FR)',
        'White-Label Branding, Login & Domain Controls',
        'Bursary Ledger, Payroll & QR Receipts/Report Cards',
        '50 GB Cloud Document Storage & Backups',
      ],
      featured: 1,
      order: 2,
    },
    {
      id: 'plan_enterprise',
      code: 'enterprise_multi_campus',
      name: 'Enterprise Multi-Campus',
      tagline: 'Dedicated multi-campus architecture with priority engineering support',
      target: 'Up to 5000 students · 400 staff',
      m: 48000,
      q: 132000,
      a: 480000,
      annualDays: 365,
      students: 5000,
      staff: 400,
      gb: 250,
      feat: [
        'Up to 5000 students · 400 staff',
        'Multi-Campus Tenant Provisioning & Governance',
        'Custom Duty Posts & Granular RBAC Matrix',
        'Dedicated Onboarding & Priority Support',
        '250 GB Enterprise Document & Media Vault',
      ],
      featured: 0,
      order: 3,
    },
  ];
  for (const p of v6SaasTargets) {
    await dbExecute(
      `INSERT INTO saas_plans (id, code, name, tagline, target_audience, monthly_price, quarterly_price, annual_price, currency, annual_duration_days, max_students, max_staff, storage_limit_gb, features_json, is_featured, is_active, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'XAF', ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         code = excluded.code,
         name = excluded.name,
         tagline = excluded.tagline,
         target_audience = excluded.target_audience,
         monthly_price = excluded.monthly_price,
         quarterly_price = excluded.quarterly_price,
         annual_price = excluded.annual_price,
         annual_duration_days = excluded.annual_duration_days,
         max_students = excluded.max_students,
         max_staff = excluded.max_staff,
         storage_limit_gb = excluded.storage_limit_gb,
         features_json = excluded.features_json,
         is_featured = excluded.is_featured,
         is_active = 1,
         sort_order = excluded.sort_order,
         updated_at = excluded.updated_at`,
      [p.id, p.code, p.name, p.tagline, p.target, p.m, p.q, p.a, p.annualDays, p.students, p.staff, p.gb, JSON.stringify(p.feat), p.featured, p.order, now, now]
    ).catch(() => {});
  }

  const v6ApiTargets = [
    {
      id: 'api_plan_sandbox',
      code: 'starter_api',
      name: 'Starter Verification API',
      frName: 'API Vérification Démarrage',
      description: '25,000 API requests / month · 60 requests / minute rate limit · Up to 2 scoped live API keys · Public school catalog, classes/trades & QR receipt/report card verification.',
      frDescription: '25 000 requêtes API / mois · 60 requêtes / minute · Jusqu\'à 2 clés API actives · Catalogue public, classes/filières et vérification QR reçus/bulletins.',
      monthlyPrice: 0,
      annualPrice: 0,
      monthlyQuota: 25000,
      rateLimitPerMin: 60,
      burstLimit: 60,
      maxApiKeys: 2,
      ipAllowlistEnabled: 0,
      openapiAccess: 0,
      multiTenantAccess: 0,
      prioritySupport: 0,
      includedProducts: ['bilingual_structures', 'sections_programmes', 'technical_trades', 'classes_levels', 'receipt_verification', 'report_card_verification'],
      includedScopes: ['structure:read', 'verify:read'],
      requiresApproval: 0,
      sortOrder: 1,
    },
    {
      id: 'api_plan_institution',
      code: 'growth_api',
      name: 'Growth Admissions & Fee Sync API',
      frName: 'API Admissions & Frais Croissance',
      description: '250,000 API requests / month · 300 requests / minute rate limit · Up to 5 scoped live API keys + IP allowlisting · Programmatic online admissions submission & published fee schedule sync.',
      frDescription: '250 000 requêtes API / mois · 300 requêtes / minute · Jusqu\'à 5 clés API actives + liste blanche IP · Admissions en ligne et synchronisation des frais publiés.',
      monthlyPrice: 25000,
      annualPrice: 250000,
      monthlyQuota: 250000,
      rateLimitPerMin: 300,
      burstLimit: 300,
      maxApiKeys: 5,
      ipAllowlistEnabled: 1,
      openapiAccess: 0,
      multiTenantAccess: 0,
      prioritySupport: 0,
      includedProducts: ['bilingual_structures', 'sections_programmes', 'technical_trades', 'classes_levels', 'grading_scales', 'fee_schedules', 'student_admissions', 'receipt_verification', 'report_card_verification'],
      includedScopes: ['structure:read', 'grading:read', 'fees:read', 'admissions:write', 'verify:read'],
      requiresApproval: 1,
      sortOrder: 2,
    },
    {
      id: 'api_plan_enterprise',
      code: 'enterprise_api',
      name: 'Enterprise Multi-Tenant Gateway',
      frName: 'Passerelle Entreprise Multi-Établissements',
      description: '2,000,000 API requests / month · 1,200 requests / minute burst limit · Up to 20 API keys + OpenAPI 3.1 schema access · Multi-school tenant access & priority engineering support.',
      frDescription: '2 000 000 requêtes API / mois · 1 200 requêtes / minute · Jusqu\'à 20 clés API + schéma OpenAPI 3.1 · Accès multi-écoles et support d\'ingénierie prioritaire.',
      monthlyPrice: 95000,
      annualPrice: 950000,
      monthlyQuota: 2000000,
      rateLimitPerMin: 1200,
      burstLimit: 1200,
      maxApiKeys: 20,
      ipAllowlistEnabled: 1,
      openapiAccess: 1,
      multiTenantAccess: 1,
      prioritySupport: 1,
      includedProducts: ['bilingual_structures', 'sections_programmes', 'technical_trades', 'classes_levels', 'grading_scales', 'fee_schedules', 'student_admissions', 'receipt_verification', 'report_card_verification'],
      includedScopes: ['structure:read', 'grading:read', 'fees:read', 'admissions:write', 'verify:read'],
      requiresApproval: 1,
      sortOrder: 3,
    },
  ];
  for (const pl of v6ApiTargets) {
    await dbExecute(
      `INSERT INTO api_plans (
         id, code, name, fr_name, description, fr_description,
         monthly_price, annual_price, currency,
         monthly_quota, rate_limit_per_min, burst_limit,
         max_api_keys, ip_allowlist_enabled, openapi_access, multi_tenant_access, priority_support,
         included_products_json, included_scopes_json, requires_approval, is_active, sort_order, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'XAF', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         code = excluded.code,
         name = excluded.name,
         fr_name = excluded.fr_name,
         description = excluded.description,
         fr_description = excluded.fr_description,
         monthly_price = excluded.monthly_price,
         annual_price = excluded.annual_price,
         monthly_quota = excluded.monthly_quota,
         rate_limit_per_min = excluded.rate_limit_per_min,
         burst_limit = excluded.burst_limit,
         max_api_keys = excluded.max_api_keys,
         ip_allowlist_enabled = excluded.ip_allowlist_enabled,
         openapi_access = excluded.openapi_access,
         multi_tenant_access = excluded.multi_tenant_access,
         priority_support = excluded.priority_support,
         included_products_json = excluded.included_products_json,
         included_scopes_json = excluded.included_scopes_json,
         requires_approval = excluded.requires_approval,
         is_active = 1,
         sort_order = excluded.sort_order`,
      [
        pl.id, pl.code, pl.name, pl.frName, pl.description, pl.frDescription,
        pl.monthlyPrice, pl.annualPrice, pl.monthlyQuota, pl.rateLimitPerMin, pl.burstLimit,
        pl.maxApiKeys, pl.ipAllowlistEnabled, pl.openapiAccess, pl.multiTenantAccess, pl.prioritySupport,
        JSON.stringify(pl.includedProducts), JSON.stringify(pl.includedScopes), pl.requiresApproval, pl.sortOrder, now,
      ]
    ).catch(() => {});
  }

  // Backfill existing API licenses with the duty columns from their linked plan
  await dbExecute(
    `UPDATE api_licenses l SET
       monthly_quota = p.monthly_quota,
       rate_limit_per_min = p.rate_limit_per_min,
       burst_limit = p.burst_limit,
       max_api_keys = p.max_api_keys,
       ip_allowlist_enabled = p.ip_allowlist_enabled,
       openapi_access = p.openapi_access,
       multi_tenant_access = p.multi_tenant_access,
       priority_support = p.priority_support,
       quota_reset_month = COALESCE(l.quota_reset_month, ?)
     FROM api_plans p
     WHERE l.plan_id = p.id`,
    [now.slice(0, 7)]
  ).catch(() => {});

  if (!siteRow) {
    await dbExecute(
      `INSERT INTO public_site_config (id, brand_name, tagline, domain, support_email, support_phone, headquarters_address, seo_title, seo_description, seo_keywords, adsense_enabled, adsense_publisher_id, ads_txt_content, hero_title, hero_subtitle, hero_cta_label, updated_at)
       VALUES ('default', 'KRR Global', 'Enterprise School Management & Academic Governance Platform', 'https://krrglobal.online', 'kreboya603@gmail.com', '+237 670 000 100', 'KRR Global Education Technology Center, Yaounde & Douala', 'KRR Global – Cloud School Management Information System (SMIS)', 'KRR Global delivers unified academic administration, bursary ledgers with MoMo & Orange Money billing, role-based portals, and cloud document management for schools.', 'KRR Global, school management system, SMIS, school SaaS, academic administration, bursary MoMo OM', 1, 'ca-pub-7227721489757915', 'google.com, pub-7227721489757915, DIRECT, f08c47fec0942fa0\n', 'Unified School Governance & Academic Operations on One Cloud Platform', 'Manage admissions, timetables, grading scales, staff payroll, bursary collections via MTN MoMo and Orange Money, and parent engagement with enterprise role-based access control.', 'Subscribe Your School', ?)
       ON CONFLICT DO NOTHING`,
      [now]
    ).catch(() => {});
  } else if (!siteRow.adsense_publisher_id || !String(siteRow.adsense_publisher_id).trim()) {
    await dbExecute(
      `UPDATE public_site_config
       SET adsense_enabled = 1,
           adsense_publisher_id = 'ca-pub-7227721489757915',
           ads_txt_content = 'google.com, pub-7227721489757915, DIRECT, f08c47fec0942fa0\n',
           updated_at = ?
       WHERE id = 'default'`,
      [now]
    ).catch(() => {});
  }

  // One-time v7 repair: ensure institutional portal initialization is active on existing live DBs
  // so authorized users & Super Admins are never blocked by stale initialization=false flags.
  const govRow = await dbQueryOne<{ value_json: string }>(
    `SELECT value_json FROM infrastructure_settings WHERE key = 'institutional_governance'`
  ).catch(() => null);
  let govObj: Record<string, any> = {};
  if (govRow?.value_json) {
    try {
      const parsed = JSON.parse(govRow.value_json);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) govObj = parsed;
    } catch {
      govObj = {};
    }
  }
  if (!govRow || govObj.isInitialized === false) {
    const repairedGov = {
      ...govObj,
      isInitialized: true,
      initializedAt: govObj.initializedAt || now,
      initializedBy: govObj.initializedBy || 'system_v7_migration',
      portalAccessMode: govObj.portalAccessMode || 'centralized_rbac',
      welcomeTitle: govObj.welcomeTitle || 'Welcome to the Official Academic Portal',
      welcomeSubtitle:
        govObj.welcomeSubtitle ||
        'Please sign in with your verified institutional credentials to access your authorized academic dashboard.',
    };
    await dbExecute(
      `INSERT INTO infrastructure_settings (key, value_json, updated_by, updated_at)
       VALUES ('institutional_governance', ?, 'system_v7_migration', ?)
       ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      [JSON.stringify(repairedGov), now]
    ).catch(() => {});
  }
  await dbExecute(
    `UPDATE schools SET is_initialized = 1, updated_at = ? WHERE status = 'active' AND COALESCE(is_initialized, 0) = 0`,
    [now]
  ).catch(() => {});

  // Ensure the 6 new v7 SEO & AdSense-ready Resource Center guides exist on live DBs without overwriting Super Admin edits
  const v7Articles = [
    {
      id: 'art_025',
      slug: 'planning-bilingual-school-calendar-and-exam-sequences',
      title: 'How to Build a Bilingual School Calendar That Keeps Both English and French Sections Synchronized',
      category: 'Academic Governance',
      summary: 'A practical scheduling guide for bilingual principals aligning six evaluation sequences, parent meetings, report card approval windows, and national holiday buffers.',
      body: `Running an English and French subsystem on the same campus brings rich diversity—and real calendar friction whenever exams, grading deadlines, and parent-teacher conferences drift out of sync. A single shared academic calendar eliminates avoidable chaos in the staffroom.\n\n## Anchor the Year Around Shared Term Boundaries\n\nStart every academic year by locking the three official term start dates, mid-term breaks, and end-of-term closing ceremonies in one master calendar before printing student handbooks. When both sections share closing assemblies and school-wide mock examinations, bus routes, bursary fee installments, and canteen staffing stay predictable.\n\n## Standardize Six Evaluation Sequences with Clear Submission Cutoffs\n\nSet firm sequence windows for continuous assessments, mark entry, HOD moderation, and Principal approval. Publish three distinct dates for each sequence: the last day of classroom testing, the teacher mark-entry deadline, and the report card release day. Separating testing from verification gives Exam Officers time to catch missing scores or coefficient errors without delaying parents.\n\n## Reserve Dedicated Catch-Up and Deliberation Days\n\nUnexpected public holidays, weather disruptions, or community events happen every year. Build at least two buffer instructional days and one formal class-council deliberation afternoon into each term before finalizing your timetable so teachers never have to cram end-of-term averages late at night.\n\n## Pair Bilingual Calendars with Automated Role Reminders\n\nKeep the calendar visible inside every portal—Principal, HOD, Teacher, Parent, and Student—in both English and French labels. When parents can check upcoming tuition installment due dates alongside exam weeks from their phones, both attendance on test days and on-time fee clearance improve noticeably.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: HERO_IMG,
    },
    {
      id: 'art_026',
      slug: 'preventing-tuition-receipt-fraud-with-sequential-qr-verification',
      title: 'Stopping Tuition Receipt Fraud with Sequential Numbering and QR Verification',
      category: 'Bursary & Finance',
      summary: 'How school bursars protect revenue and parent trust by issuing uniquely numbered, QR-verifiable receipts for cash, bank deposit, MTN MoMo, and Orange Money payments.',
      body: `Altered paper receipts and unverified payment screenshots are among the most common sources of revenue leakage in growing schools. Replacing manual carbon books with sequentially numbered, QR-verifiable digital receipts protects both school accounts and honest parents.\n\n## Never Reuse or Manually Skip Receipt Numbers\n\nEvery approved tuition payment—whether paid in cash at the bursary window, deposited at a bank counter, or transferred via MTN MoMo or Orange Money—should receive a permanent, uneditable receipt number generated automatically by the system. Any voided or refunded entry should remain visible as an audited reversal rather than being deleted or overwritten.\n\n## Separate Payment Recording from Final Approval\n\nEven in compact teams, apply two-person checking. When a bursar clerk logs a mobile money transaction ID, the record stays pending until the transaction reference is matched against the actual MoMo, OM, or bank statement. Only approved entries should increment the student's paid balance and unlock a valid QR verification code.\n\n## Use QR Codes Every Parent and Auditor Can Verify\n\nPrinting a scannable QR verification code on every official fee receipt lets gate supervisors, examiners, or parents confirm authenticity in seconds using any smartphone camera—no specialized barcode gun required. Scanning resolves directly to the live server verification check showing the school name, student ID, amount paid, currency, payment channel, and approver.\n\n## Track Duplicate Reprints Honestly\n\nWhen a parent misplaces a receipt and asks for a second copy, issue a clearly stamped duplicate reprint while logging the reprint count. Maintaining transparent print histories discourages double-claiming during exam-clearance checks while keeping customer service courteous and fast.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_027',
      slug: 'parent-handbook-using-digital-school-portals-effectively',
      title: 'A Parent Guide to Following Grades, Attendance, and Tuition Safely Online',
      category: 'Parent Engagement',
      summary: 'Clear, everyday advice helping parents and guardians activate their school portal account, verify report cards, track fee balances, and protect their family login.',
      body: `Checking your child's academic progress should never require taking a half-day off work to stand outside a bursar or secretary office. A modern parent portal brings attendance updates, verified fee receipts, report cards, and school announcements directly to your phone or computer.\n\n## Activate Your Account with Your Official Institutional Email\n\nWhen onboarding begins, register or activate your guardian account using the phone number and email address already on file with the school secretary. Linking your account directly to your child's admission number protects student privacy so only verified guardians can view academic records and financial statements.\n\n## Install the School App on Your Phone Home Screen\n\nYou do not need an app store account or heavy phone storage to keep the portal one tap away. Open the portal in Chrome on Android, Safari on iPhone or iPad, or Edge/Chrome on a laptop and tap Install App or Add to Home Screen. It opens full-screen, remembers your layout preferences, and loads core guidance smoothly even on slower mobile data.\n\n## Verify Official Report Cards and Fee Receipts by QR Scan\n\nWhenever you receive a printed or PDF report card or tuition receipt, open the public verification scanner and point your camera at the QR code—or upload a clear screenshot. Within seconds you can confirm the document is genuinely approved by the school administration and has not been altered.\n\n## Practice Simple Digital Safety Habits\n\nChoose a strong unique password, never share your login link in public group chats, and sign out when checking your child's profile on a shared family computer or cybercafé screen. If you ever suspect unauthorized access, ask the school secretary to reset your password token immediately.`,
      authorName: 'KRR Global Team',
      readMinutes: 5,
      coverImage: HERO_IMG,
    },
    {
      id: 'art_028',
      slug: 'technical-vocational-workshop-safety-and-competency-grading',
      title: 'Managing Technical and Vocational Workshop Safety Alongside Competency Grading',
      category: 'Technical & Vocational',
      summary: 'How industrial and commercial schools document safety briefings, tool inventories, practical exam rubrics, and trade-specific fee breakdowns fairly.',
      body: `Technical and vocational education combines classroom theory with real hands-on craftsmanship across electrical installation, carpentry, automotive mechanics, hospitality, garment design, and computer engineering. Strong documentation keeps workshops safe and grading defensible.\n\n## Document Safety Inductions Before First Practical Session\n\nBefore any learner touches a lathe, soldering iron, sewing machine, or commercial cooker, conduct a mandatory safety briefing covering protective gear, emergency shut-off switches, and fire extinguisher locations. Keep a dated attendance log signed by both the workshop instructor and Head of Department.\n\n## Separate Practical Rubrics from Written Theory Scores\n\nCompetency-based grading works best when each trade defines weighted rubrics covering safety habits, precision of execution, tool care, time management, and written theory. Recording both components transparently helps parents understand why practical workshops carry dedicated evaluation coefficients and helps students target the exact skill holding back their average.\n\n## Itemize Consumable and Workshop Fees Clearly\n\nParents gladly support training materials when they see exactly what funds cover. Separate general tuition from trade-specific workshop consumables, protective equipment, and external certification examination fees on each published fee schedule. Itemized transparency eliminates awkward mid-term collections and builds lasting confidence.\n\n## Track Tool Loans and Maintenance Cycles\n\nMaintain a simple checkout ledger for multimeters, power drills, calipers, and specialty kits so every piece of equipment is inspected on return. Flagging worn cables or dull blades immediately prevents classroom accidents and extends equipment lifespan across many graduating classes.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_029',
      slug: 'school-data-privacy-and-student-record-retention-policy',
      title: 'Essential Data Privacy and Student Record Retention Practices for Private Schools',
      category: 'Compliance & Security',
      summary: 'Practical governance steps for protecting student files, limiting staff access by duty post, retaining transcripts properly, and backing up cloud records.',
      body: `Every school acts as a steward for sensitive personal information—children's birth dates, medical notes, guardian contact details, disciplinary histories, and family tuition ledgers. Thoughtful access control protects your institution's reputation and legal standing.\n\n## Give Each Staff Member Only the Access They Need\n\nNot every staff member needs full database access. Teachers need rosters and mark sheets for the subjects they teach; Bursars manage invoices and receipts; Nurses hold confidential health notes; Discipline Masters oversee conduct logs; and only authorized Super Administrators manage security rules and cloud integrations. Role-based portals keep workflows fast while protecting privacy.\n\n## Keep Audit Trails on High-Impact Edits\n\nWhenever a published grade is overridden, a fee receipt is reversed, or a user role changes, record who made the change, when it happened, and the business reason behind it. Locked history logs deter misconduct and turn tense parent disputes into calm, fact-based reviews.\n\n## Set Clear Retention Schedules for Academic Records\n\nSeparate short-term operational data from permanent archival records. Keep official transcripts, approved report card editions, admission registers, and signed financial ledgers archived safely in encrypted cloud storage so alumni can request certified transcripts years after graduation.\n\n## Review Active Staff Accounts Every Term\n\nAt the close of each term, deactivate logins for departing teachers, interns, or graduating temporary assistants right away. Combining prompt offboarding with strong password rules and locked-account protections closes the most common security gap facing growing schools.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: OFFICE_IMG,
    },
    {
      id: 'art_030',
      slug: 'migrating-from-spreadsheets-to-cloud-smis-in-one-term',
      title: 'How to Migrate Your School from Paper Ledgers and Spreadsheets to Cloud SMIS in One Term',
      category: 'Digital Transformation',
      summary: 'A calm, step-by-step rollout blueprint for school owners moving classes, student rosters, fee structures, and report cards onto a cloud platform without disrupting classes.',
      body: `Many school founders delay digitization because they imagine a disruptive overnight switch that overwhelms busy teachers. In practice, the smoothest migrations happen calmly over one term in four manageable phases.\n\n## Phase 1: Configure Structure, Branding, and Roles First\n\nStart before the term opens by entering the school seal, official motto, academic year, term dates, class levels, subjects, and grading scale. Assign Portal Super Admin, Principal, Bursar, and Secretary accounts first so leadership becomes confident navigating dashboards and approving changes.\n\n## Phase 2: Clean and Import Active Student Rosters\n\nExport existing student lists from Excel or paper registers and check for three essentials: consistent spelling of full names, unique admission numbers, and accurate class assignments alongside at least one verified guardian phone or email. Clean data imported once powers attendance, fee billing, and report cards for years.\n\n## Phase 3: Publish Fee Schedules and Run Parallel Receipting\n\nEnter official tuition amounts, installment dates, and mobile money payment channels. During the first two weeks, let bursary staff issue digital QR receipts alongside a quick end-of-day balance check against bank and MoMo statements. Once numbers reconcile smoothly for a full week, retire duplicate carbon books.\n\n## Phase 4: Train Teachers on One Workflow at a Time\n\nHold a single 45-minute staffroom briefing focused strictly on daily attendance and sequence mark entry. Once teachers submit marks smoothly for one sequence and verify the first batch of approved QR report cards, confidence spreads naturally—helping even cautious staff feel comfortable using it daily.`,
      authorName: 'KRR Global Team',
      readMinutes: 6,
      coverImage: HERO_IMG,
    },
  ];
  for (const art of v7Articles) {
    await dbExecute(
      `INSERT INTO public_articles (id, slug, title, category, summary, content_body, author_name, read_minutes, cover_image_url, is_published, published_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT (slug) DO NOTHING`,
      [art.id, art.slug, art.title, art.category, art.summary, art.body, art.authorName, art.readMinutes, art.coverImage, now, now]
    ).catch(() => {});
  }

  await seedWhatsappDefaults();
  await seedEducationLevelDefaults();
}

const CLEAN_DUTY_POSTS: Array<[string, string, string, string, string, string, number]> = [
  ['super_admin', 'Super Administrator', 'Platform and institutional master authority', 'all', 'portal_super_admin', 'portal_super_admin', 1],
  ['principal', 'Principal', 'Executive head of school operations, academic approvals, and oversight', 'all', 'portal_principal', 'portal_admin', 1],
  ['vice_principal', 'Vice Principal', 'Daily operations, teacher/student attendance, timetable, report card exports, and exam coordination', 'academic', 'portal_vice_principal', 'portal_admin', 1],
  ['bursar', 'Bursar', 'Financial management, tuition billing, receipts, reversals, and cashbook', 'finance', 'portal_bursar', 'portal_admin', 1],
  ['school_secretary', 'School Secretary', 'Admissions intake, correspondence, document registry, transfers, certificates, and report card exports', 'registry', 'portal_secretary', 'portal_admin', 1],
  ['discipline_master', 'Discipline Master', 'Confidential disciplinary records, hearings, warnings, and suspension recommendations', 'welfare', 'portal_discipline', 'portal_admin', 1],
  ['security_supervisor', 'Security Supervisor', 'Campus gates, visitor badges, vehicle logs, student pickup authorization, patrols', 'security', 'portal_security', 'portal_admin', 1],
  ['hod', 'Head of Department', 'Departmental curriculum, lesson plan verification, teacher supervision, and report card exports', 'academic', 'portal_hod', 'portal_admin', 1],
  ['exam_officer', 'Examination Officer', 'Examination schedules, hall seating, mark verification, broadsheets, and report card exports', 'academic', 'portal_exam_officer', 'portal_admin', 1],
  ['academic_coordinator', 'Academic Coordinator', 'Timetable coordination, syllabus tracking, academic interventions, and report card exports', 'academic', 'portal_academic_coordinator', 'portal_admin', 1],
  ['school_admin', 'School Administrator', 'General institutional administration and office coordination', 'all', 'portal_admin', 'portal_admin', 1],
  ['teacher', 'Teacher / Faculty', 'Classroom instruction, roll call, lesson plans, assignments, mark entry', 'academic', 'portal_teacher', 'portal_teacher', 1],
  ['staff', 'Support & Technical Staff', 'Non-teaching staff workspace, attendance, leave requests, and announcements', 'operations', 'portal_staff', 'portal_staff', 1],
  ['student', 'Student Scholar', 'Student academic portal, timetable, results, fee statement, library', 'student', 'portal_student', 'portal_student', 1],
  ['guardian', 'Parent / Guardian', 'Multi-child family portal, grades, attendance, balances, receipts, messages', 'guardian', 'portal_parent', 'portal_parent', 1],
  ['student_welfare_officer', 'Student Welfare Officer', 'Dedicated student welfare cases, attendance follow-ups, support notices, and parent liaison', 'welfare', 'portal_welfare', 'portal_admin', 1],
  ['librarian', 'School Librarian', 'Book catalogue, student & staff loans, overdue tracking, and reading room inventory', 'library', 'portal_librarian', 'portal_staff', 1],
  ['school_nurse', 'School Nurse / Clinic', 'Student infirmary visits, basic health alerts, triage notes, and guardian pickup coordination', 'health', 'portal_clinic', 'portal_staff', 1],
  ['guidance_counselor', 'Guidance Counselor', 'Student guidance referrals, academic mentoring, career advice, and confidential check-ins', 'welfare', 'portal_counselor', 'portal_staff', 1],
  ['storekeeper', 'Storekeeper / Assets', 'Stock register, classroom & lab consumables, equipment loans, and replenishment requisitions', 'operations', 'portal_storekeeper', 'portal_staff', 1],
  ['lab_technician', 'Lab Technician', 'Science & technical workshop readiness, apparatus inventory, practical scheduling, and lab safety logs', 'operations', 'portal_lab_technician', 'portal_staff', 1],
  ['boarding_master', 'Boarding Master / Matron', 'Hostel roll calls, exeat approvals, dormitory welfare follow-ups, and evening supervision logs', 'welfare', 'portal_boarding_master', 'portal_staff', 1],
  ['sports_master', 'Sports Master / Coordinator', 'Inter-house athletics, team fixture timetables, sports gear inventory, and student participation', 'operations', 'portal_sports_master', 'portal_staff', 1],
  ['transport_officer', 'Transport Officer', 'School bus routes, pickup rosters, vehicle inspection tracking, and daily rider attendance', 'operations', 'portal_transport_officer', 'portal_staff', 1],
  ['cafeteria_manager', 'Cafeteria / Dining Manager', 'Kitchen dry-goods stock, weekly meal planning, student dining counts, and hygiene logs', 'operations', 'portal_cafeteria_manager', 'portal_staff', 1],
  ['ict_admin', 'ICT Officer / Lab Admin', 'Computer lab maintenance, device register, digital backups, staff portal support, and IT reports', 'operations', 'portal_ict_admin', 'portal_staff', 1],
  ['developer', 'API Developer Partner', 'External/institutional API integration developer portal for apps, keys, and webhooks', 'api', 'portal_developer', 'portal_developer', 1],
];

const CLEAN_ROLE_PERMS: Record<string, Record<string, string[]>> = {
  principal: {
    executive: ['view', 'approve', 'reject', 'export', 'print', 'manage'],
    administration: ['view', 'create', 'edit', 'approve', 'reject', 'assign', 'manage'],
    staff: ['view', 'edit', 'approve', 'assign', 'export'],
    teachers: ['view', 'edit', 'approve', 'assign', 'export'],
    students: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    guardians: ['view', 'create', 'edit', 'export'],
    academic: ['view', 'create', 'edit', 'configure', 'approve', 'export'],
    timetable: ['view', 'create', 'edit', 'approve', 'print'],
    attendance: ['view', 'create', 'edit', 'export', 'verify'],
    examinations: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    results: ['view', 'create', 'edit', 'approve', 'reject', 'export', 'print', 'verify'],
    admissions: ['view', 'create', 'edit', 'approve', 'reject', 'export'],
    finance: ['view', 'export'],
    bursary: ['view', 'approve', 'export'],
    discipline: ['view', 'approve', 'reject', 'audit'],
    documents: ['view', 'create', 'approve', 'download', 'print'],
    certificates: ['view', 'approve', 'print'],
    communication: ['view', 'create', 'manage'],
    meetings: ['view', 'create', 'edit', 'manage'],
    hr_leave: ['view', 'approve', 'reject'],
    reports: ['view', 'export', 'print'],
    audit: ['view', 'export'],
    users: ['view', 'create', 'edit', 'assign', 'manage'],
    settings: ['view', 'edit'],
  },
  vice_principal: {
    administration: ['view', 'create', 'edit', 'assign'],
    users: ['view', 'create', 'edit', 'assign', 'manage'],
    staff: ['view', 'create', 'edit', 'assign'],
    teachers: ['view', 'assign', 'verify'],
    students: ['view', 'edit', 'export'],
    academic: ['view', 'edit'],
    timetable: ['view', 'create', 'edit', 'print'],
    attendance: ['view', 'create', 'edit', 'export'],
    examinations: ['view', 'create', 'edit', 'print'],
    results: ['view', 'verify', 'approve', 'export', 'print'],
    communication: ['view', 'create'],
    reports: ['view', 'export', 'print'],
  },
  bursar: {
    students: ['view'],
    finance: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    bursary: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    reports: ['view', 'export', 'print'],
    communication: ['view', 'create'],
  },
  school_secretary: {
    students: ['view', 'create', 'edit', 'export', 'print'],
    guardians: ['view', 'create', 'edit'],
    admissions: ['view', 'create', 'edit', 'export', 'print'],
    documents: ['view', 'create', 'edit', 'upload', 'download', 'print'],
    certificates: ['view', 'create', 'print'],
    results: ['view', 'export', 'print'],
    communication: ['view', 'create'],
  },
  exam_officer: {
    students: ['view'],
    examinations: ['view', 'create', 'edit', 'verify', 'export', 'print'],
    results: ['view', 'verify', 'export', 'print'],
    reports: ['view', 'export', 'print'],
  },
  teacher: {
    students: ['view'],
    attendance: ['view', 'create', 'edit'],
    assignments: ['view', 'create', 'edit'],
    results: ['view', 'create', 'edit', 'print'],
    timetable: ['view'],
    communication: ['view', 'create'],
  },
  hod: {
    students: ['view'],
    teachers: ['view'],
    academic: ['view', 'edit'],
    results: ['view', 'verify', 'export', 'print'],
    assignments: ['view'],
    communication: ['view', 'create'],
  },
  academic_coordinator: {
    students: ['view'],
    academic: ['view', 'edit'],
    timetable: ['view', 'create', 'edit', 'print'],
    results: ['view', 'verify', 'export', 'print'],
    communication: ['view', 'create'],
  },
  school_admin: {
    administration: ['view', 'create', 'edit', 'assign'],
    users: ['view', 'create', 'edit'],
    staff: ['view', 'create', 'edit'],
    teachers: ['view', 'create', 'edit'],
    students: ['view', 'create', 'edit', 'export', 'print'],
    guardians: ['view', 'create', 'edit'],
    academic: ['view', 'create', 'edit', 'configure'],
    admissions: ['view', 'create', 'edit', 'approve'],
    attendance: ['view', 'create', 'edit', 'export'],
    examinations: ['view', 'create', 'edit', 'export'],
    results: ['view', 'create', 'edit', 'export', 'print'],
    finance: ['view', 'create', 'edit', 'export'],
    documents: ['view', 'create', 'upload', 'download', 'print'],
    communication: ['view', 'create'],
    reports: ['view', 'export', 'print'],
  },
  staff: {
    documents: ['view', 'create', 'upload', 'download'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  discipline_master: {
    students: ['view'],
    attendance: ['view'],
    discipline: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  security_supervisor: {
    students: ['view'],
    attendance: ['view'],
    communication: ['view', 'create'],
    documents: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  student_welfare_officer: {
    students: ['view'],
    attendance: ['view'],
    discipline: ['view', 'create', 'edit'],
    communication: ['view', 'create'],
    documents: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  librarian: {
    students: ['view'],
    library: ['view', 'create', 'edit', 'delete', 'export'],
    inventory: ['view', 'create', 'edit'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  school_nurse: {
    students: ['view'],
    guardians: ['view'],
    attendance: ['view'],
    documents: ['view', 'create', 'upload'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  guidance_counselor: {
    students: ['view'],
    results: ['view'],
    attendance: ['view'],
    discipline: ['view'],
    meetings: ['view', 'create', 'edit'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  storekeeper: {
    inventory: ['view', 'create', 'edit', 'export'],
    documents: ['view', 'create', 'upload'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  lab_technician: {
    inventory: ['view', 'create', 'edit'],
    timetable: ['view'],
    documents: ['view', 'create', 'upload'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  boarding_master: {
    students: ['view'],
    guardians: ['view'],
    attendance: ['view', 'create', 'edit'],
    discipline: ['view', 'create'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  sports_master: {
    students: ['view'],
    timetable: ['view'],
    inventory: ['view', 'create', 'edit'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  transport_officer: {
    students: ['view'],
    guardians: ['view'],
    transport: ['view', 'create', 'edit', 'export'],
    attendance: ['view', 'create'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  cafeteria_manager: {
    inventory: ['view', 'create', 'edit', 'export'],
    attendance: ['view'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
  },
  ict_admin: {
    timetable: ['view', 'edit'],
    inventory: ['view', 'create', 'edit'],
    documents: ['view', 'create', 'upload', 'download'],
    communication: ['view', 'create'],
    hr_leave: ['view', 'create'],
    reports: ['view', 'export'],
  },
  student: {
    timetable: ['view'],
    attendance: ['view'],
    results: ['view', 'download'],
    assignments: ['view', 'upload'],
    library: ['view'],
    finance: ['view'],
    communication: ['view'],
  },
  guardian: {
    students: ['view'],
    timetable: ['view'],
    attendance: ['view'],
    results: ['view', 'download'],
    finance: ['view', 'create', 'download'],
    communication: ['view', 'create'],
  },
  developer: {
    documents: ['view', 'download'],
    communication: ['view'],
  },
};

/**
 * Provisions a brand-new real tenant school with structural defaults ONLY (0 fake students, 0 invoices, 0 results).
 */
export async function provisionNewSchoolDefaults(schoolId: string, now = new Date().toISOString()): Promise<void> {
  if (!schoolId || DEMO_SCHOOL_IDS.includes(schoolId) || schoolId === 'platform') return;

  // 1. Structural Duty Posts
  for (const [code, name, desc, scope, target, fallback, isSys] of CLEAN_DUTY_POSTS) {
    const slugMeta = DEFAULT_DUTY_POST_ROUTE_SLUGS[code];
    await dbExecute(
      `INSERT INTO duty_posts (id, school_id, code, name, description, department_scope, target_portal, fallback_portal, route_slug, sort_order, is_system, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
       ON CONFLICT (school_id, code) DO NOTHING`,
      [`dp_${schoolId}_${code}`, schoolId, code, name, desc, scope, target, fallback, slugMeta?.slug || `/${code}`, slugMeta?.sortOrder || 30, isSys, now, now]
    ).catch(() => {});
  }

  // 2. Structural Roles & RBAC Matrix
  await dbExecute(
    `INSERT INTO roles (id, school_id, code, name, description, duty_post_code, hierarchy_level, is_system, status, created_at, updated_at)
     VALUES (?, ?, 'super_admin', 'Super Administrator', 'Full unrestricted institutional authority', 'super_admin', 100, 1, 'active', ?, ?)
     ON CONFLICT (school_id, code) DO NOTHING`,
    [`role_${schoolId}_super_admin`, schoolId, now, now]
  ).catch(() => {});

  for (const [roleCode, mods] of Object.entries(CLEAN_ROLE_PERMS)) {
    const roleId = `role_${schoolId}_${roleCode}`;
    const dp = CLEAN_DUTY_POSTS.find((d) => d[0] === roleCode);
    await dbExecute(
      `INSERT INTO roles (id, school_id, code, name, description, duty_post_code, hierarchy_level, is_system, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'active', ?, ?)
       ON CONFLICT (school_id, code) DO NOTHING`,
      [roleId, schoolId, roleCode, dp ? String(dp[1]) : roleCode, dp ? String(dp[2]) : '', roleCode, roleCode === 'principal' ? 90 : 60, now, now]
    ).catch(() => {});
    for (const [modKey, actions] of Object.entries(mods)) {
      await dbExecute(
        `INSERT INTO role_permissions (id, school_id, role_id, module_key, actions_json)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (role_id, module_key) DO NOTHING`,
        [`rp_${roleId}_${modKey}`, schoolId, roleId, modKey, JSON.stringify(actions)]
      ).catch(() => {});
    }
  }

  // 2b. Guarantee ALL functional duty posts (27 system + 9 education-level posts) exist
  await ensureAllFunctionalDutyPostsForSchool(schoolId, true).catch(() => {});

  // 3. Parent Portal Config
  await dbExecute(
    `INSERT INTO parent_portal_configs (
       school_id, is_enabled, allow_self_registration, require_manual_link_approval,
       allow_partial_installments, allow_report_card_download, require_fee_clearance_for_reports,
       allow_document_requests, allow_booklet_scan, grace_period_days, reminder_offsets_json,
       terms_text, privacy_text, updated_by, updated_at
     ) VALUES (?, 1, 1, 1, 1, 1, 0, 1, 1, 7, ?, ?, ?, 'system', ?)
     ON CONFLICT (school_id) DO NOTHING`,
    [
      schoolId,
      JSON.stringify([30, 14, 7, 3, 0, -3]),
      'Parents and guardians agree to submit accurate mobile money transaction references and abide by institutional fee clearance schedules.',
      'Student academic and financial records are accessible exclusively to verified guardians in accordance with school privacy governance.',
      now,
    ]
  ).catch(() => {});

  // 4. Default Official Report Card Template (supports Nursery, Primary, Secondary Technical Golden & Secondary General)
  const tplCount = await dbQueryOne<{ c: number | string }>(
    `SELECT CAST(COUNT(*) AS INTEGER) as c FROM report_card_templates WHERE school_id = ?`,
    [schoolId]
  ).catch(() => ({ c: 0 }));
  if (Number(tplCount?.c || 0) === 0) {
    await dbExecute(
      `INSERT INTO report_card_templates (
         id, school_id, version, name, page_size, orientation, primary_color, accent_color,
         header_text, footer_text, watermark_text, show_logo, show_motto, show_photo, show_qr_code,
         show_conduct, show_class_position, columns_json, signature_slots_json, is_active, created_by, created_at
       ) VALUES (
         ?, ?, 1, 'Official Bilingual Terminal Report Card (v1)', 'A4', 'portrait',
         '#1e3a8a', '#0f172a',
         'OFFICE OF THE PRINCIPAL & ACADEMIC REGISTRAR — OFFICIAL ACADEMIC REPORT',
         'Verify authenticity electronically via QR code or institutional verification code.',
         'OFFICIAL ACADEMIC RECORD',
         1, 1, 1, 1, 1, 1,
         ?, ?, 1, 'system', ?
       )`,
      [
        `rct_${schoolId}_v1`,
        schoolId,
        JSON.stringify(['subject', 'coefficient', 'ca', 'exam', 'total', 'grade', 'remarks']),
        JSON.stringify(['class_teacher', 'exam_officer', 'vice_principal', 'principal']),
        now,
      ]
    ).catch(() => {});
  }

  // 5. Grading scales, comment bank & education levels (Nursery, Primary, Secondary enabled)
  await ensureSchoolGradingAndBankSeeds(schoolId, now).catch(() => {});
  await seedEducationLevelDefaults().catch(() => {});
}

/**
 * One-time safe purge removing ONLY the 3 legacy demo schools and their child rows.
 * Preserves ALL real tenant schools and ALL Platform Super Admin users (reassigned to 'platform').
 */
export async function purgeDemoSchoolsIfPresent(): Promise<void> {
  const placeholders = DEMO_SCHOOL_IDS.map(() => '?').join(', ');
  // First protect Platform Super Admin users so they are never deleted or locked out
  await dbExecute(
    `UPDATE users
     SET school_id = 'platform', updated_at = ?
     WHERE school_id IN (${placeholders})
       AND LOWER(email) IN (SELECT LOWER(email) FROM platform_super_admins WHERE status = 'active')`,
    [new Date().toISOString(), ...DEMO_SCHOOL_IDS]
  ).catch(() => {});

  // Delete child rows across tenant tables using parameterized school_id filters
  const tablesToPurge = [
    'issued_report_cards',
    'nursery_report_cards',
    'nursery_assessments',
    'primary_report_cards',
    'primary_assessments',
    'student_results',
    'examinations',
    'assignments',
    'lesson_plans',
    'student_attendance',
    'staff_attendance',
    'timetables',
    'admissions',
    'installment_items',
    'installment_plans',
    'payments',
    'invoices',
    'fee_structures',
    'document_requests',
    'disciplinary_cases',
    'security_rosters',
    'visitor_logs',
    'pickup_authorizations',
    'security_incidents',
    'library_loans',
    'library_books',
    'purchase_requests',
    'inventory_items',
    'transport_routes',
    'certificates',
    'documents',
    'approvals',
    'announcements',
    'meetings',
    'tasks',
    'staff_leave_requests',
    'student_guardians',
    'students',
    'guardians',
    'class_sections',
    'class_levels',
    'subjects',
    'departments',
    'academic_periods',
    'academic_years',
    'staff',
    'signatory_authorities',
    'report_card_templates',
    'parent_portal_configs',
    'school_education_levels',
    'role_permissions',
    'roles',
    'duty_posts',
    'school_configs',
    'saas_subscriptions',
    'sessions',
    'users',
    'schools',
  ];

  for (const tbl of tablesToPurge) {
    if (tbl === 'schools') {
      await dbExecute(`DELETE FROM schools WHERE id IN (${placeholders})`, DEMO_SCHOOL_IDS).catch(() => {});
    } else if (tbl === 'sessions') {
      await dbExecute(
        `DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE school_id IN (${placeholders}))`,
        DEMO_SCHOOL_IDS
      ).catch(() => {});
    } else if (tbl === 'saas_subscriptions') {
      await dbExecute(
        `DELETE FROM saas_subscriptions WHERE school_id IN (${placeholders}) OR id IN ('sub_001', 'sub_002', 'sub_003')`,
        DEMO_SCHOOL_IDS
      ).catch(() => {});
    } else {
      await dbExecute(`DELETE FROM ${tbl} WHERE school_id IN (${placeholders})`, DEMO_SCHOOL_IDS).catch(() => {});
    }
  }
}

export async function seedDatabaseIfEmpty() {
  // Fast-path: 1 single query check skips all seed queries & scrypt hashing on serverless cold starts
  try {
    const seedMeta = await dbQueryOne<{ version: string }>(
      `SELECT version FROM _krr_schema_meta WHERE id = 'seed'`
    );
    if (seedMeta?.version === PLATFORM_SEED_VERSION) {
      return;
    }
  } catch {
    // Proceed if meta table not yet queried
  }

  // One-time cleanup: purge any legacy demo schools while keeping real tenant schools & Platform Super Admins
  await purgeDemoSchoolsIfPresent();

  const row = await dbQueryOne<{ cnt: number | string }>('SELECT CAST(COUNT(*) AS INTEGER) as cnt FROM schools');
  if (Number(row?.cnt || 0) > 0) {
    await ensureCriticalExistingDbSeeds();
  } else {
    // Clean platform bootstrap: Super Admin allowlist, SaaS plans, payment methods, public site config, i18n, global education defaults — 0 schools & 0 students.
    await ensurePlatformConfigSeeds();
    await seedWhatsappDefaults();
    await seedEducationLevelDefaults();
  }

  await dbExecute(
    `INSERT INTO _krr_schema_meta (id, version, updated_at)
     VALUES ('seed', ?, ?)
     ON CONFLICT (id) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at`,
    [PLATFORM_SEED_VERSION, new Date().toISOString()]
  ).catch(() => {});
}
