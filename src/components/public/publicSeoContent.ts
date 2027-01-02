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
 * Original, plain-language guides written around real school-office routines.
 * Each guide stays self-contained and useful even for schools still using paper
 * registers or spreadsheets. Published directly with the site and matched by
 * slug against any custom articles stored in the database.
 */
export const BUILT_IN_GUIDES: BuiltInGuide[] = [
  {
    id: 'guide-preparing-report-cards',
    slug: 'preparing-error-free-report-cards',
    title: 'How to Prepare Accurate Report Cards Without Late-Night Corrections',
    category: 'Report Cards & Exams',
    summary:
      'A practical closing-week routine for teachers, vice principals, and secretaries, complete with a real coefficient math example and a quick proofread check.',
    authorName: 'KRR Global Team',
    readMinutes: 7,
    coverImageUrl: '/assets/images/krr_admin_workspace_1797348960186.jpg',
    publishedAt: '2026-10-12T09:00:00Z',
    contentBody: `Closing week wears everyone down when report cards wait until Thursday night. Almost every mistake parents spot on Friday morning comes from something small: a child who changed arms mid-term, a typed score of 14 instead of 41, a blank box turned into zero, or one coefficient left wrong in the formula.

None of those need special technical skill to prevent. They disappear when a school sets three calm checkpoints during the final ten days of term.

## Check the Class Lists Before Anyone Enters a Single Mark

Have the school secretary or academic coordinator print each roster seven days before mark entry closes. Sit with the class master for ten minutes per arm and ask three plain questions:

- Did any new student arrive after the first sequence?
- Did anyone transfer out or withdraw?
- Does every full name match the birth certificate in the admission file?

Fixing a surname spelling on Monday saves you from re-printing a sealed report card in front of a disappointed parent on Friday.

## Worked Example: Checking Subject Coefficients

In coefficient-based secondary reports, one wrong weight shifts an entire class ranking. Look at how a simple four-subject slice behaves when Mathematics has coefficient 5 instead of 4:

| Subject | Mark (/20) | Correct Coeff. | Weighted Points | If Coeff. Is Wrong (4) |
| Mathematics | 14.0 | 5 | 70.0 | 56.0 |
| English Language | 13.0 | 4 | 52.0 | 52.0 |
| Chemistry | 11.5 | 3 | 34.5 | 34.5 |
| Citizenship | 15.0 | 1 | 15.0 | 15.0 |
| Total | — | 13 | 171.5 | 157.5 |
| Weighted Average | — | — | 13.19 / 20 | 13.13 / 20 |

When you multiply across ten or twelve subjects, one misplaced digit pushes a border-line student below the pass line or drops them three places on the broadsheet. Also watch optional subjects: if a student does not take German or Spanish, their denominator should exclude that subject's coefficient so their average is not pulled down unfairly.

## Keep Absences Separate From Zero Scores

A zero means the child sat the test and earned no marks. An absence means the child was sick, had a family bereavement, or joined the school after the exam date. Tell teachers plainly: never type 0 to silence a blank box. Mark the cell as absent or excused so the office can decide how to handle it according to your school policy.

## Spot Typing Slips Fast With a Five-Minute Scan

Before approving any class batch, sort the subject averages from lowest to highest and pull one test script from each extreme:

1. A class average of 2.8 / 20 usually means scores were typed on the wrong scale or a row shifted down by one name.
2. A student score of 108 / 100 or 23 / 20 points straight to a slipped digit.
3. Read five teacher remarks per class out loud. Good remarks mention one strength and one concrete next step ("Writes clear arguments; revise fraction division before mocks") instead of repeating "Fair" forty times.

## Print One Sample Copy Before Running the Stack

Always print a single A4 report card from Nursery, Primary, General Secondary, and Technical Secondary before batch printing. Hold it under normal room light. Check that the school crest is sharp, the term name and reopening date are right, the signature lines have enough ink space, and nothing cuts off at the bottom margin. Once approved, archive both the printable PDF and the verification code so future transfer requests take two minutes instead of a morning in the storeroom.`,
  },
  {
    id: 'guide-reconciling-mobile-money',
    slug: 'reconciling-momo-and-orange-money-fees',
    title: 'A Simple Weekly Routine for Checking Mobile Money School Fees',
    category: 'Bursary & Fees',
    summary:
      'How bursars handle MTN MoMo and Orange Money tuition transfers, split payments for siblings, partial installments, and honest error reversals.',
    authorName: 'KRR Global Team',
    readMinutes: 7,
    coverImageUrl: '/assets/images/krr_hero_global_1798886510753.jpg',
    publishedAt: '2026-10-20T09:00:00Z',
    contentBody: `Parents love paying tuition by MTN Mobile Money or Orange Money because they do not have to carry envelopes of cash across town. The trouble starts inside the bursary window when fifty SMS alerts land on one phone before lunch and someone tries to copy transaction IDs onto loose notebook pages.

Here is a calm, real-world routine that keeps your cashbook honest without keeping you at the desk past dark.

## Use One Dedicated Line Per Network

Publish one official MTN MoMo merchant number and one official Orange Money number on every fee notice, admission form, and campus noticeboard. Keep household groceries, personal family transfers, and staff loans completely off those lines. When tuition money lands in its own pocket, Friday balancing takes half an hour instead of an entire weekend.

## Set a Clear Posting Cutoff Hour

Tell families up front: transfers confirmed before 15:30 on a school day are checked and receipted the same afternoon; evening transfers wait until the next morning's batch. Parents stay calm when they know what to expect, and you avoid answering frantic messages at nine at night.

## Sample Allocation Table for Tricky Real-Life Transfers

Real families do not always send neat round amounts for one child at a time. Here is how a clean Friday bursary check records partial payments and sibling transfers side by side:

| SMS Ref. | Channel | Amount In | How It Is Posted | Remaining Note |
| MP2610.0812 | MTN MoMo | 45,000 XAF | Child: Amina N., Form 2A (1st Installment) | 30,000 XAF still due |
| OM2610.4491 | Orange Money | 75,000 XAF | Split: Eric T. (40,000) + Joy T. (35,000) | Same ref linked to both receipts |
| MP2610.0934 | MTN MoMo | 20,000 XAF | Wrong line — reversed to payer phone | Reversal note logged, not deleted |

Notice the rule on the third row: never delete a posted receipt to hide a slip. Even when money goes to the wrong student by accident, keep the original entry, record a clear reversal voucher stating why and who approved it, and post the corrected receipt against the right child.

## Three Details to Verify Before Issuing Any Receipt

1. The full transaction reference directly from the merchant statement—not just a cropped screenshot forwarded on WhatsApp.
2. The net amount received (check whether the sender added carrier withdrawal fees or deducted them).
3. The student's full name, admission number, and class, because cousins and classmates often share the same surname.

## Guard Thirty Minutes Every Friday Afternoon

Before locking the office on Friday, compare total verified digital receipts in your ledger against the actual wallet balance change for the week. Finding a single unmatched 15,000 XAF transfer while everyone still remembers Tuesday takes two minutes. Hunting for it three months later during mock exams drains everyone's patience and makes good bursars look careless when parents bring old messages back to the desk.`,
  },
  {
    id: 'guide-live-online-classes',
    slug: 'running-calm-online-classes-and-whiteboards',
    title: 'Teaching Live Online Classes Without Technical Headaches',
    category: 'Online Teaching',
    summary:
      'Straightforward habits for running browser-based live lessons, writing clearly on a digital whiteboard for phone screens, and saving recordings for absent learners.',
    authorName: 'KRR Global Team',
    readMinutes: 6,
    coverImageUrl: '/assets/images/krr_classroom_analytics_1797348961372.jpg',
    publishedAt: '2026-11-04T09:00:00Z',
    contentBody: `A good online class feels surprisingly ordinary. Students know when it starts, they can hear your voice cleanly, they can actually read what you write, and they get asked questions often enough to stay awake.

You do not need expensive studio lights or complicated software settings to teach well online.

## Five Minutes Before Pressing Start Class

- Sit facing a window or bright lamp rather than having the window behind your shoulders. Backlight turns your face into a dark shadow.
- Open your textbook page, worksheet PDF, or past question paper before students enter so you never fumble through folders while twenty learners watch.
- Choose a matching whiteboard background right away: grid paper for Mathematics and Physics, ruled lines for dictation and essay outlines, or plain white for sketches.

## Remember That Half Your Class May Be on a Phone

A neat diagram that looks spacious on your laptop can shrink to unreadable specks on a parent's handset. Keep these board habits:

- Write a size larger than you would on a wooden chalkboard.
- Give each worked problem its own clean whiteboard page instead of cramming four examples into one corner.
- Speak every symbol aloud as you write ("minus three x squared, over two") so learners on slower data who briefly lose video still follow your thinking.

## Short Rhythm Beats One Long Lecture

Online attention drops faster than in a physical room. Try a simple 10–3 loop: teach for ten minutes, pause for three minutes to call two students by name, ask them to solve one line aloud or drop an answer in chat, then move on. Remind learners gently at the start to stay muted while you speak and tap Raise Hand when they want to talk.

## Save a Recording for Absent Classmates

Power cuts, heavy rain, and weak mobile reception happen regularly. If your class can record video and audio directly to your device, hit record at the start of the lesson and keep a short copy named by subject and date (for example, ` + "`Form4-Biology-CellDivision-12Nov`" + `). Students who missed the hour can replay it calmly later instead of copying half-finished notes from a friend.

## End Cleanly So Students Know Class Is Over

Finish with a two-minute recap of the one takeaway and the homework page, say goodbye, and press End Class. Always confirm the room closes properly so no learner is left waiting inside an empty session wondering if you stepped away for a moment.`,
  },
  {
    id: 'guide-nursery-primary-secondary',
    slug: 'organizing-nursery-primary-secondary-records',
    title: 'Keeping Nursery, Primary, and Secondary Records Under One Roof',
    category: 'School Management',
    summary:
      'How multi-level schools match report cards, teacher views, and fee ledgers cleanly across early childhood, primary, general secondary, and technical sections.',
    authorName: 'KRR Global Team',
    readMinutes: 6,
    coverImageUrl: '/assets/images/krr_platform_crest_1797348958579.jpg',
    publishedAt: '2026-11-15T09:00:00Z',
    contentBody: `A four-year-old learning to hold a crayon is not assessed like a seventeen-year-old sitting Chemistry practicals. Yet many multi-level campuses try to squeeze all three sections into one recycled spreadsheet format—leaving Nursery teachers confused by empty coefficient columns and Secondary teachers fighting cramped comment boxes.

## Give Each Level the Assessment Style It Actually Needs

| School Level | What Matters Most on the Report | Typical Tone for Parents |
| Nursery | Early habits, speaking, motor skills, social comfort, attendance | Warm, encouraging observations with simple milestones |
| Primary | Core literacy, numeracy, languages, general knowledge, conduct | Clear scores paired with short next-step guidance |
| Secondary (General) | Subject marks, coefficients, class averages, sequence & term ranks | Structured subject table plus revision targets |
| Secondary (Technical) | Theory + workshop practicals, tool safety, hands-on competency | Balanced written and bench scores with skill remarks |

Using distinct layouts makes every report feel honest to the age group—parents of a Nursery 2 pupil should immediately see growth and care, while a parent of a Form 5 candidate needs crisp weighted averages and exam readiness.

## Connect Siblings and School History Automatically

One quiet strength of keeping all levels under one roof is continuity. When a child finishes Class 6 and moves into Form 1 on the same campus, the office promotes their record rather than re-typing their birth details, emergency phone numbers, and past tuition history from scratch.

Parents benefit just as much: a mother with one child in Nursery 1, another in Class 4, and an older son in Lower Sixth checks all three fee statements and report cards through one login instead of juggling three separate groups of letters.

## Show Staff Only the Section They Teach

Good school tools stay quiet and uncluttered. A Nursery teacher should never have to scroll past Physics, Woodwork, or Form 5 Mock Exam tabs just to mark morning roll call. Meanwhile, the Bursar and Principal still see one unified campus picture across every wing so total student enrollment and cashflow figures always match.`,
  },
  {
    id: 'guide-student-privacy-safety',
    slug: 'protecting-student-records-and-privacy',
    title: 'Everyday Ways Schools Can Keep Student and Family Records Safe',
    category: 'Safety & Privacy',
    summary:
      'Simple office habits that guard health notes, parent phone numbers, discipline cases, and exam marks without needing an IT specialist on staff.',
    authorName: 'KRR Global Team',
    readMinutes: 6,
    coverImageUrl: '/assets/images/krr_admin_workspace_1797348960186.jpg',
    publishedAt: '2026-11-28T09:00:00Z',
    contentBody: `Families hand a school more private details than almost any other local office: birth certificates, home addresses, emergency contacts, allergy alerts, fee hardship letters, and years of exam performance. Protecting those records is mostly about sensible daily habits, not scary technical jargon.

## Stop Sharing One Office Password

If five people sign in with the same administrator password written under a keyboard, nobody can tell who changed a mark, printed a sensitive class list, or deleted a note. Give every staff member their own personal login tied to their real job:

- Classroom teachers see attendance, lesson prep, and marks strictly for their assigned subjects.
- Health alerts and clinic visits stay inside the Nurse or Welfare workspace.
- Payroll figures and staff contracts stay strictly with school leadership and the Bursar.
- Discipline records stay objective and separate from general teaching sheets.

## Turn Off Former Staff Accounts the Same Day

When a teacher finishes a contract, transfers away, or leaves unexpectedly, close their login on their final working day. Keep their old marked classes intact for your school archive—just make sure they can no longer open live student phone numbers or upcoming exam drafts. Never hand an outgoing teacher's password to their replacement; give the new teacher a fresh login so the school history stays accurate.

## Think Twice Before Forwarding Lists in Group Chats

WhatsApp makes office communication fast, which also makes mistakes fast. Pause before dropping a full class spreadsheet containing parent phone numbers, fee arrears, or health notes into a large group chat. Send private reminders individually and direct parents to their own protected portal whenever they need a running fee statement or report card.

## Keep Both Cloud Backups and Locked Paper Copies

A single office desktop fails eventually—from a power surge, theft, spilled tea, or hard-drive wear. Keeping everyday records in a backed-up cloud platform while storing signed statutory files in a locked dry cabinet protects former students who return ten years later asking for a verified transcript.`,
  },
  {
    id: 'guide-clear-parent-communication',
    slug: 'clear-parent-communication-guide',
    title: 'Writing Clear School Notices Parents Actually Read and Understand',
    category: 'Parent Communication',
    summary:
      'A quick rewrite formula—with a real before-and-after example—for turning stiff school circulars into friendly, clear messages families act on.',
    authorName: 'KRR Global Team',
    readMinutes: 5,
    coverImageUrl: '/assets/images/krr_hero_global_1798886510753.jpg',
    publishedAt: '2026-12-08T09:00:00Z',
    contentBody: `Most parents read school notices on a phone screen while cooking dinner, walking home from work, or catching a taxi. When a circular opens with three lines of stiff administrative wording, busy parents skim past the important date—and the school office spends Tuesday morning answering the same question twenty times.

## A Real Before-and-After Rewrite

**Stiff version many schools still send:**
> "Parents and guardians are hereby respectfully informed that pursuant to the institutional academic calendar, the distribution of Seq. 2 / T2 evaluative booklets and consultative engagement with pedagogical personnel shall convene on the 14th instant within the precinct of the multipurpose hall."

**Plain version parents actually read:**
> **Second Term Open Day & Report Cards**
> Please come pick up your child's report card and speak with their teachers.
> - **Date:** Friday, 14 March
> - **Time:** 9:00 AM to 2:00 PM
> - **Place:** Main School Hall, Ground Floor
> - **Bring:** Student fee card or Mobile Money receipt
> - **Questions?** Call or visit the school office (Mon–Fri, 8:00 AM–3:30 PM).

The second message is half the length, warmer in tone, and answers every single question in five seconds.

## Four Quick Rules Before Sending Any Notice

1. **Put the main action first.** Start with what is happening and when—save background remarks for the bottom line.
2. **Swap staffroom jargon for everyday words.** Write "Second Sequence Marks" instead of "Seq. 2 Coeff. Mod.", and "Permission to leave boarding" instead of "Exeat SLA."
3. **Name real contacts, not mystery offices.** Tell parents whether to speak with the Class Master, Bursar, or Secretary—and list the hours the desk is open.
4. **Match bilingual families properly.** If your school runs both English and French sections, write the French version cleanly with natural phrasing instead of rushing an awkward literal translation.

Clear notices respect parents' time and save your secretary dozens of repeated calls before every exam, trip, and reopening week.`,
  },
  {
    id: 'guide-preparing-mock-exams',
    slug: 'preparing-mock-exams-form-5-upper-sixth-bepc-bac',
    title: 'How to Prepare Form 5, Upper Sixth, BEPC, and Baccalauréat Mock Exams Calmly',
    category: 'Report Cards & Exams',
    summary:
      'A practical four-week countdown covering past question revision, seating lists, blind marking, realistic timetables, and constructive feedback after mocks.',
    authorName: 'KRR Global Team',
    readMinutes: 7,
    coverImageUrl: '/assets/images/krr_classroom_analytics_1797348961372.jpg',
    publishedAt: '2026-12-12T09:00:00Z',
    contentBody: `Mock exams work best when they mirror the real national sitting closely enough to build steady confidence—not panic. When a school leaves past question printing, room seating, and invigilation rosters until the Friday before Monday's first paper, stress spills straight onto the candidates.

## Four Weeks Out: Share Real Past Questions Early

Students calm down fast when they know what real examination questions look and feel like. Upload organized past question papers by class, subject, and year so candidates can download them, time themselves at home, and study together in small peer groups.

Tell teachers to highlight recurring question formats during revision periods—for example, how a practical diagram is scored or how many lines an essay conclusion deserves—without promising that any exact question will repeat.

## Two Weeks Out: Finalize Rooms, Lists, and Materials

- Post numbered seating plans outside the exam hall three days early so students find desks quietly.
- Check science and technical practical consumables (test tubes, resistors, graph paper, drawing sheets, sewing thread) before exam week so nobody improvises on Monday morning.
- Pair invigilators from different subject departments so teachers never invigilate their own subject paper alone.

## Exam Week: Keep Instructions Calm and Consistent

Read the exact duration, allowed calculators or geometry sets, and submission rules once at the front of the room before starting the clock. Write start and finish times clearly on the board so learners can pace themselves without whispering to neighbors. If power fails during an evening study prep or an online review session, keep a printed backup timetable pinned on the noticeboard.

## One Week After: Turn Scores Into a Concrete Revision Plan

Mock marks are only useful if students know what to fix next. Ask each department to pick the three topics most students struggled with and dedicate the following two weeks to guided re-teaching rather than jumping straight to new chapters. Give parents a brief, encouraging note explaining both the student's current average and the one habit that will lift them highest before national exams.`,
  },
  {
    id: 'guide-parents-open-day',
    slug: 'running-calm-parents-open-day-without-long-queues',
    title: "How to Run a Parents' Open Day Without Long Queues or Frustration",
    category: 'Parent Communication',
    summary:
      'Simple crowd-flow tips—staggered time slots, clear desk signs, and five-minute teacher chats—so families leave feeling heard and respected.',
    authorName: 'KRR Global Team',
    readMinutes: 5,
    coverImageUrl: '/assets/images/krr_hero_global_1798886510753.jpg',
    publishedAt: '2026-12-18T09:00:00Z',
    contentBody: `Parents' Open Day should feel welcoming. Too often it turns into a noisy hallway packed with frustrated mothers and fathers holding numbered slips, waiting forty-five minutes just to hear "he needs to study harder."

A few simple spacing choices turn the same afternoon into a calm, productive conversation for everyone.

## Split the Crowd Into Simple Time Windows

Instead of inviting the entire school at 9:00 AM sharp, group visits alphabetically by surname or by school wing:

- **9:00 AM – 10:30 AM:** Nursery & Lower Primary (or surnames A–G)
- **10:30 AM – 12:00 PM:** Upper Primary (or surnames H–N)
- **12:00 PM – 2:00 PM:** Secondary & Technical (or surnames O–Z)

Always leave a flexible desk open for parents who work strict shifts and can only arrive during their lunch break.

## Put Plain Signboards at Every Key Stop

Parents should never have to guess where to go first. Hang large readable signs above:
1. Fee Receipt Check / Bursary Window (separate table from report collection so tuition questions never hold up the teacher line).
2. Class Teacher Desks (labeled clearly with class name and teacher's name).
3. School Nurse or Counselor Desk (tucked somewhere quieter for private family chats).

## Keep Teacher Conversations Practical and Kind

Five focused minutes beat twenty awkward ones. Ask teachers to prepare two things for each learner: the student's marked classwork book and one plain sentence on what to practice over the break ("Reads fluently; practice multiplication tables 6–9 for ten minutes each evening").

If a parent needs a deeper meeting—about severe attendance drops, discipline, or learning difficulties—book a private twenty-minute appointment for the following Tuesday rather than holding up ten families behind them.

## Keep Drinking Water and Chairs Available

Older grandparents and parents carrying babies often travel far to attend Open Day. A row of shaded chairs near the hall entrance and a clean container of drinking water cost almost nothing and leave families remembering your school with genuine warmth.`,
  },
  {
    id: 'guide-setting-up-school-year',
    slug: 'setting-up-your-first-bilingual-school-year',
    title: 'Setting Up a New Academic Year, Classes, and Subjects From Day One',
    category: 'School Management',
    summary:
      'A straightforward pre-opening checklist covering academic calendars, linked classes, subject allocations, teacher logins, and clean starting records.',
    authorName: 'KRR Global Team',
    readMinutes: 6,
    coverImageUrl: '/assets/images/krr_admin_workspace_1797348960186.jpg',
    publishedAt: '2026-12-26T09:00:00Z',
    contentBody: `The quiet week before pupils return in September decides how smoothly the next nine months will run. Spend one calm afternoon setting the foundations right and you will avoid almost all mid-term scrambling.

## Step 1: Lock the Official School Calendar

Enter the academic year label, term start and closing dates, sequence windows, mid-term breaks, and exam weeks before adding students. Keep a printed copy beside the Secretary's desk and share key reopening dates with parents so travel plans do not clash with opening exams.

## Step 2: Build Linked Classes Across Every Level You Run

Enable only the levels your campus teaches—Nursery, Primary, Secondary, or all three—and keep promotion paths clear (for example, Nursery 1 to Nursery 2 to Class 1, or Form 1 through Form 5 and Sixth Form). When sections like General and Technical share one clean structure, class pop-ups and subject filters stay accurate for every teacher automatically.

## Step 3: Assign Real Subjects and Coefficients

Avoid duplicate spellings such as "Maths", "Math", and "Mathematics" inside the same level—they split student histories and break class broadsheets. Agree on one clean naming convention before term starts, link optional languages carefully, and confirm each subject's coefficient with the Vice Principal or Head of Department.

## Step 4: Set Up Staff Accounts and Briefings Together

Create individual logins for each teacher, bursar, secretary, librarian, and exam officer, then run one short 30-minute practice session:

- Teachers log in, open their assigned class, take a sample attendance, and check the mark sheet.
- Bursary staff confirm official MTN MoMo and Orange Money channels and run one practice receipt.
- The Secretary confirms the school crest, motto, stamp block, and PDF report card layout.

## Step 5: Archive Last Year Without Overwriting It

Never reuse last year's classes by wiping old student names. Promote returning learners into the new academic year so last year's report cards, attendance totals, and cleared fee receipts remain safely readable whenever a graduate comes back requesting a transcript.`,
  },
];

// ---------------------------------------------------------------------------
// HOME PAGE EDITORIAL CONTENT (Original, Plain Language, Zero Hype)
// ---------------------------------------------------------------------------

export const HOME_EDITORIAL_PILLARS: Array<{ title: string; body: string }> = [
  {
    title: 'Written for Real School Desks',
    body: 'Every guide on this website grows out of everyday questions asked by principals, vice principals, secretaries, bursars, and teachers—how to catch typing errors before printing report cards, how to check partial mobile money transfers on Friday afternoon, and how to write notices busy parents actually read.',
  },
  {
    title: 'Useful Even Without Software',
    body: 'You do not need to subscribe to KRR Global to benefit from our Guides & Articles library. Every checklist, sample calculation table, and notice template works just as well on paper registers or office spreadsheets as it does inside our online school platform.',
  },
  {
    title: 'Honest Attribution & No Fake Claims',
    body: 'We do not publish invented customer testimonials, made-up percentage promises, or copied news feeds. When a guide gives numbers—such as a sample Form 5 coefficient calculation or a partial tuition transfer—we label them clearly as worked examples.',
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
    eyebrow: 'Built-In Online Classroom & Study Help',
    title: 'Live Video Lessons, Extra-Large Whiteboard, Past Questions, and Study Tools',
    body: 'Teachers can start a live online class right inside the browser—no juggling outside meeting links or confusing student passwords. An extra-large interactive whiteboard gives room for full math steps, handwriting, diagrams, and PDF worksheets.',
    points: [
      'Start a scheduled or instant class with one clear Start Class button, and let invited students join with one click.',
      'Students can open peer study rooms with the same classroom whiteboard to revise together between lessons.',
      'Vice Principals can upload real past examination questions for exam classes to download and study safely.',
      'Record live video and audio straight to your own device so absent students can catch up whenever they are back online.',
    ],
  },
  {
    eyebrow: 'Comfortable for Every Age',
    title: 'Plain Language and Easy Controls—Even for Staff Who Prefer Simple Tools',
    body: 'Good school software should not feel complicated. We write labels in plain everyday English, keep buttons clearly named, and include a built-in text-size adjuster so principals, bursars, teachers, and parents of all ages—including 60+—can read comfortably.',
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
