export interface BuiltInGuide {
  id: string;
  slug: string;
  title: string;
  category: string;
  summary: string;
  contentBody: string;
  authorName: string;
  readMinutes: number;
  coverImageUrl: string;
  publishedAt: string;
}

export interface PlainFaq {
  q: string;
  a: string;
}

export interface PlainSection {
  eyebrow?: string;
  title: string;
  body: string;
  points?: string[];
}

/**
 * Original, plain-language practical guides published directly with the site
 * so visitors always have real, complete reading material in Guides & Articles
 * alongside any custom articles added through the Super Admin dashboard.
 */
export const BUILT_IN_GUIDES: BuiltInGuide[] = [
  {
    id: 'guide-preparing-report-cards',
    slug: 'preparing-error-free-report-cards',
    title: 'How to Prepare Accurate, Stress-Free Report Cards Each Term',
    category: 'Report Cards & Exams',
    summary:
      'A calm, step-by-step routine for teachers, vice principals, and secretaries to collect marks, double-check names, and hand out clean report cards without last-minute panic.',
    authorName: 'KRR Global Editorial Team',
    readMinutes: 6,
    coverImageUrl: '/assets/images/krr_admin_workspace_1797348960186.jpg',
    publishedAt: '2026-10-12T09:00:00Z',
    contentBody: `End-of-term report card week does not have to mean late nights with calculators and paper sheets. Most mistakes happen for very simple reasons: a missing mark, a student moved to a new class mid-term, or a coefficient typed wrong.

Following a short, steady checklist a week before closing day helps every office finish on time and with far fewer parent corrections.

## Step 1: Confirm class lists before teachers enter marks

Before anyone starts typing scores, ask the school secretary or academic coordinator to check each class roster. Make sure newly enrolled pupils are added, withdrawn students are marked inactive, and every spelling matches the admission register.

## Step 2: Check subject coefficients and maximum marks

In bilingual and secondary schools, a single wrong coefficient can change a student's class position and average. Take five minutes per level to verify that Mathematics, Languages, Practicals, and General Knowledge carry the exact weights approved by your school for that sequence or term.

## Step 3: Let teachers submit complete subjects before approval

A teacher should enter marks for every student taking their subject and leave a short, honest remark before pressing submit. Blank boxes slow down the whole office. If a student missed an exam for a valid reason, mark them as absent rather than entering a zero by mistake.

## Step 4: Review as a small team before publishing

- Look for unusually low or high class averages that could point to a typing slip, such as entering 14 instead of 41 or 105 out of 100.
- Check that teacher and head-teacher remarks are respectful, clear, and helpful for parents.
- Verify the academic year, term or sequence name, and school reopening date shown at the bottom of the report.

## Step 5: Export, stamp, and share with confidence

Once the principal or vice principal approves the batch, export clean PDF or Word copies for printing and archiving. Each approved report card can carry a unique verification code so parents, receiving schools, or scholarship boards can confirm later that the document is genuine and unchanged.

A little order at the start of the week saves hours of rewriting after parents pick up their children's envelopes.`,
  },
  {
    id: 'guide-reconciling-mobile-money',
    slug: 'reconciling-momo-and-orange-money-fees',
    title: 'A Simple Weekly Routine for Checking Mobile Money School Fees',
    category: 'Bursary & Fees',
    summary:
      'Practical tips for bursars and school directors who accept MTN MoMo or Orange Money payments, helping keep receipts honest, balances clear, and books ready for audit.',
    authorName: 'KRR Global Editorial Team',
    readMinutes: 5,
    coverImageUrl: '/assets/images/krr_hero_campus_1797348959985.jpg',
    publishedAt: '2026-10-20T09:00:00Z',
    contentBody: `Mobile money has made paying school fees much easier for busy parents. Still, SMS alerts alone can get messy during peak registration weeks when dozens of transfers arrive on the same phone.

A simple weekly reconciliation habit keeps your bursary accurate and protects both the school and the families you serve.

## Keep one official receiving line per channel

Whenever possible, direct parents to one official MTN Mobile Money number and one official Orange Money number assigned to the school. Avoid mixing personal household transactions with tuition collections. Separate lines make end-of-month balancing twice as fast.

## Always match three details before issuing a receipt

1. The exact transaction reference number from the SMS confirmation.
2. The amount received (after checking whether the sender paid transfer charges separately).
3. The student's full name, admission number, and class so money is never credited to a cousin or classmate with a similar name.

## Never delete an entry when a mistake happens

If a payment is posted to the wrong child or recorded twice, resist the urge to erase the old receipt. Instead, enter a clear reversal note explaining what happened, then record the corrected payment against the right student. When a school owner or auditor reviews the books months later, that honest paper trail builds trust.

## Set aside thirty minutes every Friday

Once a week, compare the total mobile money balance change against the list of receipts approved in your system. Catching a single unmatched transfer on Friday afternoon takes two minutes. Catching it three months later during exams can take all day.

Clear records also help you send calm, polite fee reminders to parents—because you can show them every installment already received without guesswork.`,
  },
  {
    id: 'guide-live-online-classes',
    slug: 'running-calm-online-classes-and-whiteboards',
    title: 'Teaching Live Online Classes Without Technical Headaches',
    category: 'Online Teaching',
    summary:
      'Straightforward advice for teachers running browser-based live lessons, using a large digital whiteboard clearly, and recording lessons for students who could not attend.',
    authorName: 'KRR Global Editorial Team',
    readMinutes: 6,
    coverImageUrl: '/assets/images/krr_classroom_analytics_1797348961372.jpg',
    publishedAt: '2026-11-04T09:00:00Z',
    contentBody: `Online teaching works best when the lesson feels just like a normal classroom: steady pacing, clear handwriting, short explanations, and simple rules so students stay focused. You do not need to be a computer expert to run a good live lesson.

## Prepare five minutes before students join

- Choose a quiet corner with light facing your desk so learners can see you clearly.
- Keep your lesson outline, textbook page, or PDF worksheet ready on your screen before pressing Start Class.
- Open your digital whiteboard and pick a clean background—plain white for handwriting, grid for mathematics, or ruled lines for dictation and notes.

## Keep the whiteboard easy to read on phones

Many students join from family phones rather than large laptops. Write slightly larger than usual, leave space between steps when solving equations, and use a new whiteboard page for each major example instead of squeezing everything into one crowded corner.

## Set gentle classroom habits early

Start by greeting students by name, asking them to keep their microphones muted while you explain, and showing them how to raise their hand when they have a question. Checking understanding every ten minutes with a quick poll or oral question keeps learners awake and involved.

## Save a copy for absent students

Not every household has steady electricity or internet at the exact hour of class. Recording your video and audio directly to your device lets you share the missed lesson afterwards so sick or traveling students do not fall behind.

Remember: a calm, clear voice and tidy board notes matter far more than flashy effects.`,
  },
  {
    id: 'guide-nursery-primary-secondary',
    slug: 'organizing-nursery-primary-secondary-records',
    title: 'Keeping Nursery, Primary, and Secondary Records Under One Roof',
    category: 'School Management',
    summary:
      'How multi-level schools can manage playgroup observations, primary competencies, and secondary subject marks cleanly inside one organized system.',
    authorName: 'KRR Global Editorial Team',
    readMinutes: 5,
    coverImageUrl: '/assets/images/krr_platform_crest_1797348958579.jpg',
    publishedAt: '2026-11-15T09:00:00Z',
    contentBody: `A nursery child does not learn—or get assessed—the same way as a secondary school student preparing for national exams. When multi-level schools force every section into the same spreadsheet template, teachers end up frustrated and reports stop making sense to parents.

## Match the record style to the age group

- **Nursery education** focuses on early learning areas, daily habits, social confidence, fine motor skills, attendance, and gentle teacher observations that reassure parents.
- **Primary education** blends core subjects like Reading, Writing, Arithmetic, and Languages with continuous assessments, practical skills, and clear term summaries.
- **Secondary education** needs structured subject departments, teacher allocations, coefficients, sequence or term averages, timetables, and formal exam archives.

## Keep student histories connected as children grow

When a school runs all three sections in one platform, a child who starts in Nursery does not have to be re-typed from scratch when entering Class 1 or Form 1. Parents keep the same login to follow all their children at once, even when one child is in Primary and an older sibling is in Secondary.

## Give each section its own clear workspace

Teachers should only see the classes, subjects, and levels assigned to them. A Nursery teacher should never have to scroll past Physics or Technical Drawing options, and a Bursar can still view fee balances across the whole campus in one ledger. Keeping screens focused helps every staff member work faster with fewer errors.`,
  },
  {
    id: 'guide-student-privacy-safety',
    slug: 'protecting-student-records-and-privacy',
    title: 'Practical Ways Schools Can Keep Student and Family Records Safe',
    category: 'Safety & Privacy',
    summary:
      'Everyday habits any school office can adopt right away to guard medical notes, home addresses, exam scores, and staff payroll records from accidental sharing.',
    authorName: 'KRR Global Editorial Team',
    readMinutes: 5,
    coverImageUrl: '/assets/images/krr_admin_workspace_1797348960186.jpg',
    publishedAt: '2026-11-28T09:00:00Z',
    contentBody: `Schools hold deeply personal information: home phone numbers, health alerts, family payment records, and children's academic progress. Protecting that trust does not require complicated security jargon—it mostly comes down to sensible daily habits.

## Give each staff member their own account

Never share one office password across five teachers or clerks. When every staff member signs in with their own account, each person sees only what they need for their job—for example, clinic notes stay with authorized health and welfare staff, and payroll figures stay with leadership and finance.

## Turn off access promptly when staff leave

Whenever a teacher transfers to another school or finishes a contract, deactivate their login on the same day. Keep their old classroom records intact for your school archive, but make sure former staff can no longer open current student files.

## Double-check before sending lists on messaging apps

Think twice before forwarding a full class spreadsheet with parent phone numbers, medical notes, or fee arrears to a large group chat. Whenever possible, share individual updates privately and let parents check balances inside their own protected portal.

## Keep backup habits simple and consistent

Paper files can be damaged by water, fire, or simple misplacement. Using a backed-up cloud system alongside locked physical copies of statutory documents ensures your school can quickly recover transcripts and past report cards whenever a former student needs them years later.`,
  },
  {
    id: 'guide-clear-parent-communication',
    slug: 'clear-parent-communication-guide',
    title: 'Writing Clear School Notices Parents Actually Read and Understand',
    category: 'Parent Communication',
    summary:
      'How to write short, warm, easy-to-follow school letters and announcements about exams, school trips, fees, and reopening dates without confusion.',
    authorName: 'KRR Global Editorial Team',
    readMinutes: 4,
    coverImageUrl: '/assets/images/krr_hero_campus_1797348959985.jpg',
    publishedAt: '2026-12-08T09:00:00Z',
    contentBody: `Parents are busy. Many read school notices on a phone while commuting, cooking, or finishing work. Long formal letters packed with legal wording often go unread—and then the school office spends the next morning answering the same ten phone calls.

## Put the key action in the very first sentence

Start with what the parent needs to know or do: the date, the time, the amount, or the item the child should bring. You can always share friendly background details in the second paragraph.

## Use short lines instead of walls of text

- **What:** Second Term Open Day and Report Card Collection
- **When:** Friday, 14 March, from 9:00 AM to 2:00 PM
- **Where:** Main School Hall, Ground Floor
- **What to bring:** Student fee card or digital receipt

## Avoid abbreviations and office jargon

Words that feel normal inside the staffroom—like "Seq. 2 Coeff. Mod." or "Ex-eat SLA"—can confuse parents, grandparents, and guardians. Write out plain words such as "Second Sequence Marks" or "Permission to Leave Boarding."

## Always include a clear contact for questions

End every notice with the office hours, school email, or phone line where a parent can ask for help. A warm, clear ending reduces frustration and shows families that your school values partnership over paperwork.`,
  },
];

// ---------------------------------------------------------------------------
// FEATURES PAGE CONTENT
// ---------------------------------------------------------------------------

export const FEATURES_SEO_SECTIONS: PlainSection[] = [
  {
    eyebrow: 'Day-to-Day School Work',
    title: 'One Calm Place for Admissions, Attendance, Marks, Fees, and Report Cards',
    body: 'Most schools do not struggle because staff lack effort—they struggle because records are spread across notebooks, loose spreadsheets, and WhatsApp chats. KRR Global puts everyday school work in one steady routine so nothing gets lost between desks.',
    points: [
      'Register new students once and reuse their record across attendance, exams, fees, library loans, and transcripts.',
      'Record daily attendance in seconds and spot frequent absences early so welfare officers and parents can step in gently.',
      'Let teachers fill marks for every assigned subject, add clear remarks, and submit batches for review by the Vice Principal, Head of Department, or Secretary.',
      'Track tuition installments, MTN Mobile Money, and Orange Money payments with clear receipt history and honest reversal notes.',
    ],
  },
  {
    eyebrow: 'All Three Education Levels',
    title: 'Built for Nursery, Primary, and Secondary Schools—Anglophone and Francophone',
    body: 'Every school can switch on only the education levels it actually runs: Nursery only, Primary only, Secondary only, or all three together. Bilingual schools can run English and French sections under one roof without mixing up calendars or grading rules.',
    points: [
      'Nursery schools track early learning areas, daily care observations, attendance, and parent-friendly progress updates.',
      'Primary schools organize core subjects, continuous assessments, teacher remarks, and neat printable term reports.',
      'Secondary and technical schools manage departments, subject coefficients, sequences, terms, timetables, and formal exam archives.',
    ],
  },
  {
    eyebrow: 'Built-In Online Classroom',
    title: 'Live Video Lessons and an Extra-Large Digital Whiteboard',
    body: 'Teachers can start a live online class right inside the browser—no juggling outside meeting links or confusing student passwords. An extra-large interactive whiteboard gives room for full math steps, handwriting, diagrams, and PDF worksheets.',
    points: [
      'Start a scheduled or instant class with one clear Start Class button, and let invited students join with one click.',
      'Switch between white, black, grid, dotted, or ruled board pages, use ruler/protractor/compass tools, and save snapshots for revision.',
      'Record your video and audio straight to your own device so absent students can catch up whenever they are back online.',
    ],
  },
  {
    eyebrow: 'Comfortable for Every Age',
    title: 'Plain Language and Easy Controls—Even for Staff Who Prefer Simple Tools',
    body: 'Great school software should not feel like flying an airplane. We write labels in plain everyday English, keep buttons clearly named, and include a built-in text-size adjuster so principals, bursars, teachers, and parents of all ages—including 60+—can read comfortably.',
  },
  {
    eyebrow: 'Data Safety & Ownership',
    title: 'Your School Records Stay Private, Separated, and Under Your Control',
    body: 'Every subscribing school operates in its own separated workspace. Sensitive details—such as medical notes, discipline records, and staff payroll—are visible only to authorized duty posts. Backups run in cloud database storage rather than sitting on one fragile office computer.',
  },
];

export const FEATURES_FAQS: PlainFaq[] = [
  {
    q: 'Can we start with just Primary or Secondary and add Nursery later?',
    a: 'Yes. The Super Admin can enable or turn off Nursery, Primary, and Secondary sections for any school as your institution grows, without losing older records.',
  },
  {
    q: 'Do teachers have to buy extra software to run online classes?',
    a: 'No. The virtual classroom and digital whiteboard work right inside a modern web browser on laptops, desktops, and tablets. Teachers can also record lessons directly to their device.',
  },
  {
    q: 'Can our school use our own crest, colors, and official report card header?',
    a: 'Yes. Each school uploads its own badge, official name, motto, contact details, and stamp settings so printed and PDF report cards look like your institution—not a generic template.',
  },
  {
    q: 'How hard is it for older staff members to learn?',
    a: 'Every dashboard uses clear menus, plain words, and adjustable text sizes. Most teachers only see the simple screens they actually need—attendance, marks, lesson notes, and their classroom.',
  },
];

// ---------------------------------------------------------------------------
// PRICING PAGE CONTENT
// ---------------------------------------------------------------------------

export const PRICING_SEO_STEPS: Array<{ step: string; title: string; desc: string }> = [
  {
    step: '1',
    title: 'Pick a plan that fits your campus size',
    desc: 'Compare student capacity, staff accounts, and cloud document storage above. Choose monthly billing to start small or annual billing to save over the school year.',
  },
  {
    step: '2',
    title: 'Pay using a familiar local method',
    desc: 'Send your payment via MTN Mobile Money, Orange Money, or any active payment channel listed below. Keep your SMS confirmation code handy.',
  },
  {
    step: '3',
    title: 'Submit your reference for fast activation',
    desc: 'Enter your school details and transaction reference in the checkout box. Once confirmed, your school workspace is activated and login details are sent to your official email.',
  },
];

export const PRICING_INCLUDED: string[] = [
  'Dedicated school workspace kept strictly separate from other institutions.',
  'No hidden extra charge per parent login, per student report card, or per QR verification check.',
  'Built-in mobile-friendly web app (PWA) that can be installed on phones, tablets, and laptops.',
  'Configurable Nursery, Primary, and Secondary academic settings managed by the platform administrator.',
  'Plain-language guides, regular stability updates, and ad-free dashboards for every student, parent, and staff member.',
];

export const PRICING_FAQS: PlainFaq[] = [
  {
    q: 'Are there any hidden charges when we print report cards or add parents?',
    a: 'No. Your plan covers your allowed student and staff counts and cloud storage. You can invite parents and export PDF or Word report cards as often as your term requires.',
  },
  {
    q: 'What happens if our school grows past our current plan limit?',
    a: 'You can move up to a larger plan at any time without losing a single student record, receipt, or past report card. Simply contact support or submit an upgrade payment reference.',
  },
  {
    q: 'Is monthly or annual billing better for our school?',
    a: 'Monthly billing is helpful if you want to test everything calmly during one term. Annual billing works well for schools planning a full academic year budget in one simple payment.',
  },
  {
    q: 'What if we decide to stop using the platform later?',
    a: 'Your records belong to your school. Before closing an account, administrators can export report cards, receipts, and core school data for your permanent archive.',
  },
];

// ---------------------------------------------------------------------------
// VERIFY REPORT PAGE CONTENT
// ---------------------------------------------------------------------------

export const VERIFY_STEPS: Array<{ step: string; title: string; desc: string }> = [
  {
    step: '1',
    title: 'Scan, upload, or type the code',
    desc: 'Use your phone camera to scan the QR square printed on the document, upload a clear photo or screenshot from your gallery, or type the verification code shown beneath the square.',
  },
  {
    step: '2',
    title: 'Wait a moment for the live check',
    desc: 'The checker looks up the code directly inside the school record system—there is nothing to download or install.',
  },
  {
    step: '3',
    title: 'Read the plain-language result',
    desc: 'If the document is genuine, you will see its confirmed status, school details, and approval date so you can compare them directly against the paper copy in your hands.',
  },
];

export const VERIFY_CONFIRMS: string[] = [
  'Whether the report card or fee receipt was actually issued by a registered school using KRR Global.',
  'Whether the document has been formally approved by school leadership—or is still only a draft.',
  'Key identifying details such as the document type, school name, academic period, and verification timestamp.',
  'Protection against altered photocopies or made-up receipts carrying fake stamps.',
];

export const VERIFY_TROUBLESHOOTING: Array<{ issue: string; fix: string }> = [
  {
    issue: 'The camera will not scan the QR square',
    fix: 'Move into brighter daylight, hold the phone steady about 15–20 cm away, and make sure the paper is flat with no shadows crossing the corners of the square.',
  },
  {
    issue: 'An uploaded screenshot is not recognized',
    fix: 'Crop the image slightly so the QR code is large and sharp, or simply type the letters and numbers printed directly beneath the QR code.',
  },
  {
    issue: 'The page says the code was not found',
    fix: 'Double-check that zeros (0) and the letter O were not swapped. If the code is correct, ask the issuing school whether the report card has been officially published yet.',
  },
];

export const VERIFY_FAQS: PlainFaq[] = [
  {
    q: 'Do I need a login or password to verify a report card?',
    a: 'No. Anyone holding a genuine report card or fee receipt—such as a parent, transfer school, university admissions desk, or employer—can check its code right on this page.',
  },
  {
    q: 'Does verification show private student details to strangers?',
    a: 'No. The checker confirms authenticity and essential matching information only. Private family contacts, health records, and unrelated grades stay safely protected inside the school portal.',
  },
  {
    q: 'Can I check a receipt sent to me on WhatsApp?',
    a: 'Yes. Save the receipt image to your phone or computer and choose the upload photo option above, or type the printed verification code into the manual box.',
  },
];

// ---------------------------------------------------------------------------
// ABOUT US PAGE CONTENT
// ---------------------------------------------------------------------------

export const ABOUT_SECTIONS: PlainSection[] = [
  {
    eyebrow: 'Why We Built It',
    title: 'Replacing Scattered Notebooks and Stressful Term Closings with Calm Order',
    body: 'Every school term ends the same way in too many offices: overflowing folders, tired teachers re-adding columns of marks, and bursars hunting through weeks of phone messages to confirm a tuition payment. KRR Global was built to take that unnecessary stress out of running a real school.',
  },
  {
    eyebrow: 'Who We Serve',
    title: 'Practical Software for Nursery, Primary, Secondary, and Bilingual Campuses',
    body: 'Whether you lead a small neighborhood nursery, a growing primary school, a bilingual college, or a large technical secondary institution, you should not have to stitch together five separate apps just to teach, collect fees, and print honest report cards. Our platform adapts to the levels and sections each school actually teaches.',
  },
  {
    eyebrow: 'Our Promise to Older & Busy Staff',
    title: 'Technology Should Serve People—Never Confuse Them',
    body: 'Many respected principals, vice principals, secretaries, and bursars have decades of experience in education and zero patience for cramped menus or confusing jargon. That is why we design every screen with clear headings, generous spacing, plain wording, and an easy text-size adjuster.',
  },
];

export const ABOUT_VALUES: Array<{ title: string; desc: string }> = [
  {
    title: 'Honest, Transparent Records',
    desc: 'Approved grades and fee receipts are tracked cleanly instead of silently erased, protecting students, parents, and school leaders alike.',
  },
  {
    title: 'Plain Language First',
    desc: 'From buttons inside the dashboard to guides on this website, we prefer clear everyday words over buzzwords and empty promises.',
  },
  {
    title: 'Privacy by Default',
    desc: 'Each school keeps its own separated space, and sensitive records are restricted to authorized duty posts. Logged-in workspaces never carry advertising.',
  },
  {
    title: 'Built for Real Local Conditions',
    desc: 'Mobile money billing, installable low-bandwidth web access, printable PDF and Word exports, and local lesson recordings reflect how schools actually operate day to day.',
  },
];

// ---------------------------------------------------------------------------
// CONTACT & HELP PAGE CONTENT
// ---------------------------------------------------------------------------

export const CONTACT_RESPONSE_TIPS: string[] = [
  'Your school name and whether you run Nursery, Primary, Secondary, or a combination of levels.',
  'Roughly how many students and teachers you plan to support.',
  'What you need help with today—starting a new subscription, activating a payment, training staff, or fixing a login issue.',
  'If you already submitted a mobile money payment, include your reference number so we can look it up right away.',
];

export const CONTACT_HELP_TOPICS: Array<{ title: string; answer: string }> = [
  {
    title: 'Getting Started & Onboarding',
    answer:
      'Pick a plan on the Pricing page or send us your school size using the form above. We will guide you through setting up your education levels, academic year, classes, and staff accounts.',
  },
  {
    title: 'Login & Password Help',
    answer:
      'Teachers and staff accounts are created by your school administrator and cannot self-register. If you forgot your password, ask your school admin to send a reset or use the forgot-password link on the login screen.',
  },
  {
    title: 'Report Cards & Exports',
    answer:
      'Teachers fill in every assigned subject before submitting marks for review. Once approved by leadership, authorized roles such as Principal, Vice Principal, Secretary, or Exam Officer can export PDF and Word report cards.',
  },
  {
    title: 'Payments & Subscription Activation',
    answer:
      'Send your subscription fee through an active MTN Mobile Money or Orange Money channel shown on the Pricing page, then submit the SMS transaction reference. Access activates once the payment is confirmed.',
  },
  {
    title: 'Virtual Classroom Camera or Microphone',
    answer:
      'If your browser blocks audio or video during a live class, click the lock or site-settings icon in your browser address bar, allow Camera and Microphone access, and refresh the room.',
  },
  {
    title: 'Checking a Report Card or Receipt',
    answer:
      'You do not need to wait for support to confirm a printed document. Open the Verify Report page, scan the QR code or type the printed code, and see the live result immediately.',
  },
];
