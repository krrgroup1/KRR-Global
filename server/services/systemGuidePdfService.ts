import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { dbQueryAll, dbQueryOne } from '../db.ts';

export type GuideKind = 'navigation' | 'presentation';

export interface GuideStatusInfo {
  kind: GuideKind;
  version: string;
  expectedPages: number;
  pageCount: number | null;
  revisionHash: string | null;
  currentRevisionHash: string;
  isFresh: boolean;
  lastGeneratedAt: string | null;
  sizeBytes: number | null;
}

export interface GeneratedGuideResult {
  buffer: Buffer;
  status: GuideStatusInfo;
  cacheState: 'HIT' | 'REGENERATED';
}

const GUIDE_VERSION = '2027.01.2';
const EXPECTED_PAGES: Record<GuideKind, number> = {
  navigation: 8,
  presentation: 10,
};

const GUIDE_CACHE_DIR =
  process.env.VERCEL === '1' || process.env.AWS_LAMBDA_FUNCTION_NAME
    ? path.join('/tmp', 'krr-global', 'guides')
    : path.join(process.cwd(), 'uploads', 'guides');

const GUIDE_SOURCE_FILES = [
  'server/rbac.ts',
  'server/routes.ts',
  'server/routesDomains.ts',
  'server/routesReportCards.ts',
  'server/routesStudyAndAi.ts',
  'server/services/geminiStudyService.ts',
  'server/services/receiptPdfService.ts',
  'server/services/timetablePdfService.ts',
  'server/services/systemGuidePdfService.ts',
];

const memoryGuideCache: Partial<Record<GuideKind, { buffer: Buffer; meta: Omit<GuideStatusInfo, 'currentRevisionHash' | 'isFresh'> }>> = {};

function ensureGuideCacheDir() {
  try {
    if (!fs.existsSync(GUIDE_CACHE_DIR)) fs.mkdirSync(GUIDE_CACHE_DIR, { recursive: true });
  } catch {
    // serverless read-only fallback uses memory cache
  }
}

export function computeGuideSourceRevision(kind: GuideKind): string {
  const hash = crypto.createHash('sha256');
  hash.update(`krr-guide:${kind}:v${GUIDE_VERSION}:pages=${EXPECTED_PAGES[kind]}`);
  for (const rel of GUIDE_SOURCE_FILES) {
    try {
      const full = path.join(process.cwd(), rel);
      if (fs.existsSync(full)) {
        const st = fs.statSync(full);
        hash.update(`|${rel}:${st.size}:${Math.floor(st.mtimeMs)}`);
      }
    } catch {
      // ignore missing source files in bundled deployments
    }
  }
  return hash.digest('hex').slice(0, 16);
}

export function countPdfPages(buf: Buffer): number {
  const raw = buf.toString('latin1');
  // PDFKit emits one `/Type /Page` object per page (excluding `/Type /Pages`)
  const matches = raw.match(/\/Type\s*\/Page\b(?!s)/g);
  return matches ? matches.length : 0;
}

function readPersistedGuide(kind: GuideKind): { buffer: Buffer; meta: Omit<GuideStatusInfo, 'currentRevisionHash' | 'isFresh'> } | null {
  const mem = memoryGuideCache[kind];
  if (mem) return mem;
  try {
    const metaPath = path.join(GUIDE_CACHE_DIR, `${kind}.meta.json`);
    const pdfPath = path.join(GUIDE_CACHE_DIR, `${kind}.pdf`);
    if (fs.existsSync(metaPath) && fs.existsSync(pdfPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      const buffer = fs.readFileSync(pdfPath);
      if (buffer.length > 200 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
        memoryGuideCache[kind] = { buffer, meta };
        return { buffer, meta };
      }
    }
  } catch {
    // ignore cache read failures
  }
  return null;
}

function writePersistedGuide(kind: GuideKind, buffer: Buffer, meta: Omit<GuideStatusInfo, 'currentRevisionHash' | 'isFresh'>) {
  memoryGuideCache[kind] = { buffer, meta };
  ensureGuideCacheDir();
  try {
    fs.writeFileSync(path.join(GUIDE_CACHE_DIR, `${kind}.pdf`), buffer);
    fs.writeFileSync(path.join(GUIDE_CACHE_DIR, `${kind}.meta.json`), JSON.stringify(meta, null, 2));
  } catch {
    // memory cache remains active
  }
}

export function getGuideStatus(kind: GuideKind): GuideStatusInfo {
  const currentRevisionHash = computeGuideSourceRevision(kind);
  const expectedPages = EXPECTED_PAGES[kind];
  const cached = readPersistedGuide(kind);
  const isFresh = Boolean(
    cached &&
    cached.meta.revisionHash === currentRevisionHash &&
    cached.meta.pageCount === expectedPages
  );
  return {
    kind,
    version: GUIDE_VERSION,
    expectedPages,
    pageCount: cached?.meta.pageCount ?? null,
    revisionHash: cached?.meta.revisionHash ?? null,
    currentRevisionHash,
    isFresh,
    lastGeneratedAt: cached?.meta.lastGeneratedAt ?? null,
    sizeBytes: cached?.meta.sizeBytes ?? null,
  };
}

export async function getVerifiedGuidePdf(kind: GuideKind): Promise<GeneratedGuideResult> {
  const currentRevisionHash = computeGuideSourceRevision(kind);
  const expectedPages = EXPECTED_PAGES[kind];
  const cached = readPersistedGuide(kind);

  if (
    cached &&
    cached.meta.revisionHash === currentRevisionHash &&
    cached.meta.pageCount === expectedPages
  ) {
    return {
      buffer: cached.buffer,
      cacheState: 'HIT',
      status: {
        ...cached.meta,
        currentRevisionHash,
        isFresh: true,
      },
    };
  }

  const buffer = kind === 'presentation'
    ? await generatePresentationGuidePdf()
    : await generateNavigationGuidePdf();

  const pageCount = countPdfPages(buffer);
  if (pageCount !== expectedPages) {
    throw new Error(
      `${kind === 'presentation' ? 'Presentation Guide' : 'Navigation Guide'} page count validation failed: expected exactly ${expectedPages} pages, generated ${pageCount}.`
    );
  }

  const meta: Omit<GuideStatusInfo, 'currentRevisionHash' | 'isFresh'> = {
    kind,
    version: GUIDE_VERSION,
    expectedPages,
    pageCount,
    revisionHash: currentRevisionHash,
    lastGeneratedAt: new Date().toISOString(),
    sizeBytes: buffer.length,
  };
  writePersistedGuide(kind, buffer, meta);

  return {
    buffer,
    cacheState: 'REGENERATED',
    status: {
      ...meta,
      currentRevisionHash,
      isFresh: true,
    },
  };
}

interface LiveGuideData {
  brandName: string;
  tagline: string;
  domain: string;
  supportEmail: string;
  supportPhone: string;
  headquartersAddress: string;
  plans: Array<{
    name: string;
    tagline: string;
    targetAudience: string;
    monthlyPrice: number;
    annualPrice: number;
    currency: string;
    maxStudents: number;
    maxStaff: number;
    storageLimitGb: number;
    features: string[];
    isFeatured: boolean;
  }>;
  paymentMethods: Array<{
    name: string;
    accountName: string;
    accountNumber: string;
    ussdCode: string;
    instructions: string;
    currency: string;
  }>;
  apiProducts: Array<{
    name: string;
    endpointPattern: string;
    category: string;
  }>;
  generatedDate: string;
}

const COLORS = {
  navy: '#0f172a',
  navyMid: '#1e293b',
  blue: '#1d4ed8',
  blueLight: '#dbeafe',
  gold: '#f59e0b',
  goldDark: '#b45309',
  goldLight: '#fef3c7',
  emerald: '#047857',
  emeraldLight: '#d1fae5',
  teal: '#0f766e',
  tealLight: '#ccfbf1',
  slate: '#475569',
  muted: '#64748b',
  border: '#cbd5e1',
  borderLight: '#e2e8f0',
  bgSoft: '#f8fafc',
  white: '#ffffff',
  rose: '#be123c',
  roseLight: '#ffe4e6',
};

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 40;
const CONTENT_W = PAGE_W - MARGIN * 2;
const CANONICAL_SITE_URL = 'https://krr-global-system.vercel.app';

/**
 * Single source of truth for recent platform releases & production capabilities.
 * Rendered automatically in BOTH the public 8-page Navigation Guide and the
 * Super Admin-only 10-page Presentation Guide so future updates stay in sync.
 */
const PLATFORM_UPDATES: Array<{ badge: string; title: string; detail: string; accent: string }> = [
  {
    badge: '51 SHORTCUTS',
    title: '54 Duty Posts & 51 Clickable Login URLs',
    detail: 'Proprietor, Principal & VP auto-create all duty posts, assign staff directly, and expose a searchable All Portals login directory.',
    accent: COLORS.goldDark,
  },
  {
    badge: 'PDF RECEIPTS',
    title: 'Official QR Payment Receipts (XAF)',
    detail: 'Duplicate ref guard, Bursar verification, server PDFKit receipts with amount in words, real uploaded stamps/signatures & COPY mark.',
    accent: COLORS.emerald,
  },
  {
    badge: 'TIMETABLES',
    title: 'VP Timetables, PDF & Past Questions',
    detail: '3-way clash-checked Mon-Sat schedules with A4 PDF export plus past-question upload, publish/unpublish, edit, preview & downloads.',
    accent: COLORS.blue,
  },
  {
    badge: 'AI & GUIDES',
    title: 'Live-Streaming AI & Freshness-Checked Guides',
    detail: 'Sub-second Gemini AI with Stop/Retry & Unicode math, plus auto-verified 8-page public & locked 10-page Super Admin PDF guides.',
    accent: '#7c3aed',
  },
];

/**
 * Standard PDF Type1 Helvetica fonts only encode WinAnsiEncoding (Windows-1252).
 * Replace symbols outside WinAnsi so every PDF viewer renders crisp glyphs with zero corruption.
 */
function pdfSafe(input: unknown): string {
  return String(input ?? '')
    .replace(/\u2192|\u2794|\u27A1/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2191/g, '^')
    .replace(/\u2193/g, 'v')
    .replace(/\u2713|\u2714/g, '*')
    .replace(/\u22EE|\u2026/g, '...')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u00B7|\u2022/g, '|')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA1-\xFF]/g, '');
}

function formatMoney(amount: number, currency = 'XAF'): string {
  const n = Number(amount || 0);
  if (n <= 0) return 'Free';
  return `${pdfSafe(currency)} ${n.toLocaleString('en-US')}`;
}

function tryReadCrestBuffer(): Buffer | null {
  const candidates = [
    path.resolve(process.cwd(), 'public/assets/images/krr_platform_crest_1797348958579.jpg'),
    path.resolve(process.cwd(), 'dist/assets/images/krr_platform_crest_1797348958579.jpg'),
  ];
  for (const p of candidates) {
    try {
      if (!fs.existsSync(p)) continue;
      const buf = fs.readFileSync(p);
      // Verify JPEG magic header (FF D8 FF) or PNG (89 50 4E 47) so PDFKit never embeds invalid bytes
      const isJpeg = buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      const isPng = buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      if (isJpeg || isPng) return buf;
    } catch {
      // ignore unreadable asset
    }
  }
  return null;
}

async function loadLiveGuideData(): Promise<LiveGuideData> {
  const [siteCfg, rawPlans, rawMethods, rawApiProducts] = await Promise.all([
    dbQueryOne<any>(`SELECT * FROM public_site_config WHERE id = 'default'`).catch(() => null),
    dbQueryAll<any>(`SELECT * FROM saas_plans WHERE COALESCE(is_active, 1) = 1 ORDER BY sort_order ASC, monthly_price ASC`).catch(() => []),
    dbQueryAll<any>(`SELECT * FROM payment_methods WHERE is_enabled = 1 ORDER BY display_order ASC, name ASC`).catch(() => []),
    dbQueryAll<any>(`SELECT name, endpoint_pattern, category FROM api_products WHERE is_active = 1 ORDER BY sort_order ASC`).catch(() => []),
  ]);

  const plans = (rawPlans || []).map((p: any) => {
    let features: string[] = [];
    try {
      const parsed = typeof p.features_json === 'string' ? JSON.parse(p.features_json || '[]') : p.features_json;
      features = Array.isArray(parsed) ? parsed.map((f) => pdfSafe(f)) : [];
    } catch {
      features = [];
    }
    return {
      name: pdfSafe(p.name || 'School Plan'),
      tagline: pdfSafe(p.tagline || ''),
      targetAudience: pdfSafe(p.target_audience || ''),
      monthlyPrice: Number(p.monthly_price || 0),
      annualPrice: Number(p.annual_price || 0),
      currency: pdfSafe(p.currency || 'XAF'),
      maxStudents: Number(p.max_students || 0),
      maxStaff: Number(p.max_staff || 0),
      storageLimitGb: Number(p.storage_limit_gb || 0),
      features,
      isFeatured: Boolean(p.is_featured),
    };
  });

  return {
    brandName: pdfSafe(siteCfg?.brand_name || 'KRR Global'),
    tagline: pdfSafe(siteCfg?.tagline || 'Enterprise School Management & Academic Governance Platform'),
    domain: CANONICAL_SITE_URL,
    supportEmail: pdfSafe(siteCfg?.support_email || 'kreboya603@gmail.com'),
    supportPhone: pdfSafe(String(siteCfg?.support_phone || '').trim()),
    headquartersAddress: pdfSafe(siteCfg?.headquarters_address || 'Yaounde & Douala, Cameroon'),
    plans,
    paymentMethods: (rawMethods || []).map((m: any) => ({
      name: pdfSafe(m.name || ''),
      accountName: pdfSafe(m.account_name || ''),
      accountNumber: pdfSafe(m.account_number || ''),
      ussdCode: pdfSafe(m.ussd_code || ''),
      instructions: pdfSafe(m.instructions || ''),
      currency: pdfSafe(m.currency || 'XAF'),
    })),
    apiProducts: (rawApiProducts || []).map((a: any) => ({
      name: pdfSafe(a.name || ''),
      endpointPattern: pdfSafe(a.endpoint_pattern || ''),
      category: pdfSafe(a.category || 'General'),
    })),
    generatedDate: new Date().toISOString().slice(0, 10),
  };
}

function drawRoundedBox(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke?: string,
  radius = 6
) {
  doc.save();
  doc.roundedRect(x, y, w, h, radius);
  if (stroke) {
    doc.fillAndStroke(fill, stroke);
  } else {
    doc.fill(fill);
  }
  doc.restore();
}

function drawCheckmark(doc: PDFKit.PDFDocument, x: number, y: number, size: number, color: string, lineWidth = 1.6) {
  doc.save();
  doc
    .moveTo(x, y + size * 0.55)
    .lineTo(x + size * 0.38, y + size * 0.9)
    .lineTo(x + size, y + size * 0.15)
    .lineWidth(lineWidth)
    .lineCap('round')
    .lineJoin('round')
    .strokeColor(color)
    .stroke();
  doc.restore();
}

function drawHeaderFooter(
  doc: PDFKit.PDFDocument,
  pageNum: number,
  totalPages: number,
  sectionLabel: string,
  footerLabel: string,
  data: LiveGuideData
) {
  doc.save();
  doc.rect(0, 0, PAGE_W, 30).fill(COLORS.navy);
  doc.rect(0, 30, PAGE_W, 3).fill(COLORS.gold);
  doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(8.5).text(data.brandName.toUpperCase(), MARGIN, 11);
  doc.fillColor('#cbd5e1').font('Helvetica').fontSize(8).text(pdfSafe(sectionLabel), MARGIN + 150, 11, {
    width: CONTENT_W - 150,
    align: 'right',
  });

  doc.moveTo(MARGIN, PAGE_H - 36).lineTo(PAGE_W - MARGIN, PAGE_H - 36).lineWidth(0.75).strokeColor(COLORS.border).stroke();
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7.5);
  doc.text(pdfSafe(`${data.brandName} | ${footerLabel} | ${data.domain}`), MARGIN, PAGE_H - 27, {
    width: CONTENT_W - 100,
    lineBreak: false,
  });
  doc.font('Helvetica-Bold').fillColor(COLORS.navy).text(`Page ${pageNum} of ${totalPages}`, PAGE_W - MARGIN - 90, PAGE_H - 27, {
    width: 90,
    align: 'right',
    lineBreak: false,
  });
  doc.restore();
}

function drawSectionTitle(doc: PDFKit.PDFDocument, kicker: string, title: string, subtitle: string, y: number): number {
  doc.fillColor(COLORS.goldDark).font('Helvetica-Bold').fontSize(8).text(pdfSafe(kicker).toUpperCase(), MARGIN, y, {
    characterSpacing: 1.2,
  });
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(20).text(pdfSafe(title), MARGIN, y + 13, {
    width: CONTENT_W,
  });
  const afterTitle = doc.y + 4;
  doc.fillColor(COLORS.slate).font('Helvetica').fontSize(9.5).text(pdfSafe(subtitle), MARGIN, afterTitle, {
    width: CONTENT_W,
    lineGap: 2,
  });
  const lineY = doc.y + 10;
  doc.moveTo(MARGIN, lineY).lineTo(MARGIN + 64, lineY).lineWidth(3).strokeColor(COLORS.gold).stroke();
  doc.moveTo(MARGIN + 64, lineY).lineTo(PAGE_W - MARGIN, lineY).lineWidth(0.75).strokeColor(COLORS.borderLight).stroke();
  return lineY + 14;
}

function drawBrandMark(doc: PDFKit.PDFDocument, crestBuf: Buffer | null, x: number, y: number, size: number) {
  if (crestBuf) {
    try {
      doc.save();
      doc.roundedRect(x, y, size, size, 10).clip();
      doc.image(crestBuf, x, y, { width: size, height: size });
      doc.restore();
      return;
    } catch {
      // fall through to vector mark
    }
  }
  drawRoundedBox(doc, x, y, size, size, COLORS.gold, undefined, 10);
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(18).text('KG', x, y + size * 0.34, { width: size, align: 'center' });
}

function assertValidPdf(buf: Buffer): Buffer {
  if (!buf || buf.length < 100 || buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Generated PDF output failed integrity verification.');
  }
  return buf;
}

/**
 * Compact shared release-highlights panel rendered identically in both PDFs.
 * Fits cleanly in 110pt vertical height so neither PDF overflows its page count.
 */
function drawLatestUpdatesStrip(doc: PDFKit.PDFDocument, y: number) {
  const boxH = 110;
  drawRoundedBox(doc, MARGIN, y, CONTENT_W, boxH, COLORS.navy, '#334155', 8);
  doc.rect(MARGIN, y, CONTENT_W, 20).fill('#1e293b');
  doc.rect(MARGIN, y, 5, 20).fill(COLORS.gold);
  doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(7.6).text(
    `LATEST UPDATES (v${GUIDE_VERSION})  |  51 LOGIN SHORTCUTS, PDF RECEIPTS, AI & FRESHNESS CHECK`,
    MARGIN + 14,
    y + 6,
    { width: CONTENT_W - 24, characterSpacing: 0.45 }
  );

  const cw = (CONTENT_W - 30) / 2;
  PLATFORM_UPDATES.slice(0, 4).forEach((up, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const ux = MARGIN + 12 + col * (cw + 6);
    const uy = y + 28 + row * 38;
    doc.rect(ux, uy + 1, 3, 28).fill(up.accent);
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(7.8).text(pdfSafe(up.title), ux + 8, uy, { width: cw - 12 });
    doc.fillColor('#cbd5e1').font('Helvetica').fontSize(6.65).text(pdfSafe(up.detail), ux + 8, uy + 10.5, {
      width: cw - 12,
      lineGap: 1.0,
    });
  });
}

function drawLevelsParityPage(
  doc: PDFKit.PDFDocument,
  pageNum: number,
  totalPages: number,
  kicker: string,
  footerLabel: string,
  data: LiveGuideData
) {
  doc.addPage({ size: 'A4', margin: 0 });
  drawHeaderFooter(doc, pageNum, totalPages, 'Academic Architecture | All 3 Levels', footerLabel, data);
  let y = drawSectionTitle(
    doc,
    kicker,
    'Nursery, Primary & Secondary - Equal Power',
    'All three education levels run through the exact same academic engine—with full class management, CA & Exam (/100) marks, approvals, and rankings—while giving each level its own distinct report card design.',
    48
  );

  const levels = [
    {
      title: 'Nursery Education',
      color: '#0f766e',
      bg: '#f0fdfa',
      badge: 'TEAL & ORANGE THEME',
      items: [
        'Live enrollment, Student Directory & level badges',
        'Full CA + Exam (/100) marks entry & coefficients',
        'Safe daily check-in/out & authorized pickup log',
        'Automated weighted averages, grades & class rank',
        'Distinct Nursery A4 report card (Teal & Orange)',
        'Full student & unified parent portal access',
      ],
    },
    {
      title: 'Primary Education',
      color: '#047857',
      bg: '#ecfdf5',
      badge: 'EMERALD & SKY THEME',
      items: [
        'Bulk CSV import & interrelated class picker',
        '14+ configurable bilingual subjects & coefficients',
        'Full CA + Exam (/100) marks matrix & approvals',
        'Complete GPA, letter grades & live transcripts',
        'Distinct Primary A4 report card (Emerald & Sky)',
        'Promotions queue & virtual classroom access',
      ],
    },
    {
      title: 'Secondary & Technical',
      color: '#1d4ed8',
      bg: '#eff6ff',
      badge: 'CLASSIC & GOLDEN THEMES',
      items: [
        'Anglophone & Francophone General + Technical tracks',
        'Trade/workshop theory + practical breakdown',
        'Full CA + Exam (/100) & completeness-gated submit',
        'VP past-questions vault for exam classes',
        'Golden theme for Technical | Classic for General',
        'Official exam broadsheets & council decisions',
      ],
    },
  ];

  const lw = (CONTENT_W - 20) / 3;
  levels.forEach((lv, i) => {
    const lx = MARGIN + i * (lw + 10);
    drawRoundedBox(doc, lx, y, lw, 240, lv.bg, lv.color, 8);
    doc.rect(lx, y, lw, 38).fill(lv.color);
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(12).text(lv.title, lx + 12, y + 9, { width: lw - 24 });
    doc.fillColor('#e2e8f0').font('Helvetica-Bold').fontSize(6.5).text(lv.badge, lx + 12, y + 25, { width: lw - 24, characterSpacing: 0.7 });
    let iy = y + 50;
    lv.items.forEach((it) => {
      doc.circle(lx + 16, iy + 5, 2.5).fill(lv.color);
      doc.fillColor(COLORS.navy).font('Helvetica').fontSize(8.2).text(pdfSafe(it), lx + 24, iy, { width: lw - 34, lineGap: 1.5 });
      iy += 30;
    });
  });

  y += 264;
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(13).text('4 Distinct Official Report Card Designs (A4 Portrait)', MARGIN, y);
  y += 18;
  doc.fillColor(COLORS.slate).font('Helvetica').fontSize(8.8).text(
    'Every approved report card is saved as an immutable, versioned snapshot with school crest, ministry headers, bilingual labels, digital signatures, and a scannable QR verification code. Export to print-ready PDF or editable Word (.docx).',
    MARGIN,
    y,
    { width: CONTENT_W, lineGap: 2 }
  );
  y += 34;

  const designs = [
    { name: 'Nursery Edition', sub: 'Playful Teal & Orange', bg: '#fffdf7', border: '#0f766e', bar: '#0f766e', accent: '#ea580c' },
    { name: 'Primary Edition', sub: 'Fresh Emerald & Sky', bg: '#f8fafc', border: '#047857', bar: '#047857', accent: '#0284c7' },
    { name: 'Secondary Technical', sub: 'Prestigious Golden Edition', bg: '#fffdf5', border: '#b45309', bar: '#b45309', accent: '#d97706' },
    { name: 'Secondary General', sub: 'Classic Academic Navy', bg: '#f8fafc', border: '#1e3a8a', bar: '#1e3a8a', accent: '#0f172a' },
  ];
  const dw = (CONTENT_W - 18) / 4;
  designs.forEach((d, i) => {
    const dx = MARGIN + i * (dw + 6);
    drawRoundedBox(doc, dx, y, dw, 146, d.bg, d.border, 6);
    doc.rect(dx + 6, y + 6, dw - 12, 20).fill(d.bar);
    doc.rect(dx + 6, y + 26, dw - 12, 4).fill(d.accent);
    doc.rect(dx + 12, y + 40, dw - 24, 5).fill('#cbd5e1');
    doc.rect(dx + 12, y + 50, dw - 36, 4).fill('#e2e8f0');
    doc.rect(dx + 12, y + 62, dw - 24, 24).fill('#e2e8f0');
    doc.rect(dx + 12, y + 92, 18, 18).fill(COLORS.navy);
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(8.2).text(d.name, dx + 8, y + 116, { width: dw - 16 });
    doc.fillColor(d.bar).font('Helvetica-Bold').fontSize(6.8).text(d.sub, dx + 8, y + 127, { width: dw - 16 });
  });

  y += 164;
  drawRoundedBox(doc, MARGIN, y, CONTENT_W, 88, COLORS.blueLight, '#93c5fd', 8);
  doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(9.5).text('SHARED CLASS PICKER & LIVE TEACHING TIMETABLES', MARGIN + 16, y + 14);
  doc.fillColor(COLORS.navy).font('Helvetica').fontSize(8.7).text(
    'One smart class popup links Nursery, Primary, and Secondary across enrollment, teacher assignments, exams, and the VP Timetable Builder (Mon-Sat with 3-way teacher, class & room clash checks). Teachers and students download print-ready A4 Landscape Timetable PDFs straight from their portals.',
    MARGIN + 16,
    y + 32,
    { width: CONTENT_W - 32, lineGap: 2.5 }
  );
}

function drawPortalsDirectoryPage(
  doc: PDFKit.PDFDocument,
  pageNum: number,
  totalPages: number,
  kicker: string,
  footerLabel: string,
  data: LiveGuideData
) {
  doc.addPage({ size: 'A4', margin: 0 });
  drawHeaderFooter(doc, pageNum, totalPages, 'Roles & Governance | 54 Duty Posts & 51 Shortcuts', footerLabel, data);
  const y = drawSectionTitle(
    doc,
    kicker,
    'All 54 Duty Posts & 51 Direct Login Shortcuts',
    'Every employee, student, parent & API partner clicks their direct URL (or searches "All Portals" on /login) and lands immediately in their assigned workspace. Only Proprietor, Principal, VP & Super Admin may provision logins.',
    48
  );

  const portals: Array<[string, string, string]> = [
    ['Super Administrator', '/super-admin', 'Full platform & tenant governance, billing, RBAC'],
    ['Principal', '/principal', 'Approvals, report cards, Users & Logins & temp passwords'],
    ['Vice Principal', '/vice-principal', 'Timetable Builder (A4 PDF), Users & Logins & past papers'],
    ['Bursar / Finance', '/bursar', 'Tuition fees, MoMo/OM verification, receipts & ledger'],
    ['School Secretary', '/secretary', 'Admissions, archives, certificates & PDF/Word exports'],
    ['Head of Department', '/hod', 'Curriculum, lesson plans & departmental mark review'],
    ['Examination Officer', '/exam-officer', 'Exam halls, broadsheets, marks audit & report prep'],
    ['Academic Coordinator', '/academic-coordinator', 'Syllabus tracking, schedules & intervention plans'],
    ['School Administrator', '/admin', 'General office operations, records & coordination'],
    ['Teacher / Faculty', '/teacher', 'Roll call, marks, A4 timetable PDF, live class & AI prep'],
    ['Discipline Master', '/discipline-master', 'Conduct logs, hearings, warnings & suspensions'],
    ['Security Supervisor', '/security', 'Gate register, visitor badges, vehicles & pickups'],
    ['Student Welfare', '/welfare', 'Student care cases, attendance follow-up & liaison'],
    ['School Librarian', '/librarian', 'Book catalog, borrowing, returns & overdue alerts'],
    ['School Nurse / Clinic', '/clinic', 'Infirmary visits, triage notes & guardian pickup alerts'],
    ['Guidance Counselor', '/counselor', 'Mentoring referrals, career advice & confidential logs'],
    ['Storekeeper / Assets', '/storekeeper', 'Stock register, consumables, loans & requisitions'],
    ['Lab Technician', '/lab-technician', 'Science/tech workshop readiness & safety logs'],
    ['Boarding Master', '/boarding', 'Hostel roll calls, exeat passes & dorm welfare'],
    ['Sports Coordinator', '/sports', 'Inter-house fixtures, gear stock & team rosters'],
    ['Transport Officer', '/transport', 'Bus routes, riders, inspections & pickup logs'],
    ['Cafeteria Manager', '/cafeteria', 'Meal planning, kitchen stock & hygiene records'],
    ['ICT Officer / Admin', '/ict-admin', 'Lab devices, backups, portal help & IT reports'],
    ['Support Staff', '/staff', 'Attendance, leave requests, docs & staff notices'],
    ['Student Scholar', '/student', 'Grades, A4 timetable PDF, past papers, AI & study rooms'],
    ['Parent / Guardian', '/parent', 'Multi-child grades, fees, receipts, requests & alerts'],
    ['API Developer Partner', '/developers', 'Apps, archive, keys, webhooks, OpenAPI 3.1 & logs'],
  ];

  const pColW = (CONTENT_W - 12) / 2;
  const pRowH = 40;
  portals.forEach((pt, idx) => {
    const col = idx < 14 ? 0 : 1;
    const row = idx < 14 ? idx : idx - 14;
    const px = MARGIN + col * (pColW + 12);
    const py = y + row * (pRowH + 3.5);
    drawRoundedBox(doc, px, py, pColW, pRowH, row % 2 === 0 ? COLORS.white : COLORS.bgSoft, COLORS.borderLight, 4);
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(8.2).text(pt[0], px + 8, py + 6, { width: pColW - 86 });
    doc.fillColor(COLORS.blue).font('Courier-Bold').fontSize(6.8).text(pt[1], px + pColW - 86, py + 7, { width: 78, align: 'right' });
    doc.fillColor(COLORS.slate).font('Helvetica').fontSize(7.1).text(pt[2], px + 8, py + 20, { width: pColW - 16, lineGap: 1 });
  });

  const noteX = MARGIN + pColW + 12;
  const noteY = y + 13 * (pRowH + 3.5);
  drawRoundedBox(doc, noteX, noteY, pColW, pRowH, COLORS.goldLight, COLORS.gold, 4);
  doc.fillColor(COLORS.goldDark).font('Helvetica-Bold').fontSize(7.4).text('+24 More Shortcuts & Custom Posts', noteX + 8, noteY + 5);
  doc.fillColor(COLORS.navy).font('Helvetica').fontSize(6.2).text('/proprietor /head-teacher /vp-academics /vp-discipline /cashier /fees-officer /admissions-officer /records-officer /nursery-teacher /primary-teacher /secondary-teacher /class-teacher /subject-teacher /dean-of-studies /dean-of-students /workshop-instructor /boarding-matron /maintenance /chaplain /pta-coordinator', noteX + 8, noteY + 15.5, { width: pColW - 14, lineGap: 0.7 });
}

function drawClassroomAndAiPage(
  doc: PDFKit.PDFDocument,
  pageNum: number,
  totalPages: number,
  kicker: string,
  footerLabel: string,
  data: LiveGuideData
) {
  doc.addPage({ size: 'A4', margin: 0 });
  drawHeaderFooter(doc, pageNum, totalPages, 'Teaching & Learning Suite', footerLabel, data);
  const y = drawSectionTitle(
    doc,
    kicker,
    'Virtual Classroom, Whiteboard, Past Papers & AI',
    'Built directly into the Teacher and Student portals. Conduct live classes with video, audio, an extra-large interactive whiteboard, offline lesson recording, past exam papers, and AI learning assistants.',
    48
  );

  const learningFeatures = [
    {
      tag: 'INTERACTIVE CANVAS',
      color: COLORS.blue,
      title: 'Extra-Large Collaborative Whiteboard',
      points: [
        'True full-screen mode with collapsible panels & infinite canvas',
        'Mouse, touchscreen, stylus & pressure-sensitive pen support',
        'Pen, pencil, highlighter, calligraphy, shapes, text & selective eraser',
        'Math & Technical tools: equations, axes, ruler, protractor & floor plans',
        'Nursery & Primary tracing guides, counting & coloring templates',
        'Multi-page lessons, auto-save, version history & PDF/PNG export',
      ],
    },
    {
      tag: 'LIVE VIDEO & RECORDING',
      color: COLORS.emerald,
      title: 'LiveKit Classroom + Offline Recording',
      points: [
        'Real LiveKit video/audio rooms persisted to Neon DB with WebRTC fallback',
        'Honest live status: shows Live when live and Ended when teacher ends class',
        'Teacher-side video + audio recording saved directly to their device',
        'Share recorded lessons easily with students who were absent',
        'Student raise-hand, mute controls & teacher-managed board permissions',
        'Peer-to-peer Student Study Rooms inside the Student Portal',
      ],
    },
    {
      tag: 'EXAM PREPARATION',
      color: COLORS.goldDark,
      title: 'Past Questions Repository (VP Managed)',
      points: [
        'Vice Principal uploads real PDF/image past papers for exam classes',
        'Organized by level, class, subject, and examination year',
        'Instant preview & download inside the Student Portal',
        'Secure tenant-isolated cloud storage (Supabase / Cloudinary)',
        'Helps First School Leaving, GCE O/A Level & Technical candidates',
        'Clean reading interface on mobile, tablet, or desktop',
      ],
    },
    {
      tag: 'LIVE STREAMING AI',
      color: '#7c3aed',
      title: 'Fast Streaming AI for Teachers & Students',
      points: [
        'Sub-second live streaming replies with Stop & Retry controls',
        'One-tap starter prompts for lesson plans, quizzes & study plans',
        'Clean Unicode math & EN/FR bilingual terminology (no raw LaTeX)',
        'Automatic fallback & non-fatal chat history saving for reliability',
        'Fixed duty-post checks across Nursery, Primary & Secondary staff',
        'Secured server-side Gemini proxy - API keys stay strictly private',
      ],
    },
  ];

  const fw = (CONTENT_W - 14) / 2;
  learningFeatures.forEach((f, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const fx = MARGIN + col * (fw + 14);
    const fy = y + row * 226;
    drawRoundedBox(doc, fx, fy, fw, 212, COLORS.white, COLORS.border, 8);
    doc.rect(fx, fy, fw, 6).fill(f.color);
    doc.fillColor(f.color).font('Helvetica-Bold').fontSize(7.2).text(f.tag, fx + 14, fy + 16, { characterSpacing: 0.9 });
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(12).text(f.title, fx + 14, fy + 29, { width: fw - 28 });
    let py = fy + 58;
    f.points.forEach((pt) => {
      doc.circle(fx + 18, py + 4.5, 2.2).fill(f.color);
      doc.fillColor(COLORS.slate).font('Helvetica').fontSize(8.3).text(pdfSafe(pt), fx + 26, py, { width: fw - 40, lineGap: 1.5 });
      py += 24;
    });
  });

  drawRoundedBox(doc, MARGIN, y + 462, CONTENT_W, 74, COLORS.navy, undefined, 8);
  doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(8.5).text('REAL-TIME SYNC ACROSS EVERY DEVICE', MARGIN + 18, y + 478, { characterSpacing: 0.8 });
  doc.fillColor(COLORS.white).font('Helvetica').fontSize(9.2).text(
    'When a teacher draws a diagram, invites a student to solve an equation, switches whiteboard pages, or ends the class, every connected participant updates immediately through the WebSocket & LiveKit sync layer.',
    MARGIN + 18,
    y + 494,
    { width: CONTENT_W - 36, lineGap: 2.5 }
  );
}

function drawFinanceAndVerifyPage(
  doc: PDFKit.PDFDocument,
  pageNum: number,
  totalPages: number,
  kicker: string,
  footerLabel: string,
  data: LiveGuideData
) {
  doc.addPage({ size: 'A4', margin: 0 });
  drawHeaderFooter(doc, pageNum, totalPages, 'Finance, Receipts & QR Verification', footerLabel, data);
  let y = drawSectionTitle(
    doc,
    kicker,
    'Fees, Receipts & Public QR Verification',
    'Every tuition schedule, mobile money reference, issued receipt, and approved report card connects to a permanent, publicly verifiable record in the live database.',
    48
  );

  const flowSteps = [
    { n: '1', title: 'Set Fee Schedules (XAF)', desc: 'Configure Nursery, Primary & Secondary tuition, registration, exam, lab, transport & installment rules in XAF (platform default currency).', color: COLORS.blue },
    { n: '2', title: 'Verify & Block Duplicates', desc: 'Parents submit MoMo/OM references as pending acknowledgements. Duplicate transaction refs are blocked until Bursar verifies & approves.', color: COLORS.emerald },
    { n: '3', title: 'Official QR PDF Receipts', desc: 'Approved payments generate a server PDF receipt with amount in words (EN/FR), uploaded logo/stamp/signatures only, QR code & COPY watermark.', color: COLORS.goldDark },
  ];
  const sw = (CONTENT_W - 16) / 3;
  flowSteps.forEach((s, i) => {
    const sx = MARGIN + i * (sw + 8);
    drawRoundedBox(doc, sx, y, sw, 128, COLORS.bgSoft, COLORS.borderLight, 8);
    doc.circle(sx + 24, y + 26, 13).fill(s.color);
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(12).text(s.n, sx + 11, y + 21, { width: 26, align: 'center' });
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(10.5).text(s.title, sx + 14, y + 49, { width: sw - 28 });
    doc.fillColor(COLORS.slate).font('Helvetica').fontSize(8.2).text(s.desc, sx + 14, y + 68, { width: sw - 28, lineGap: 2 });
  });

  y += 152;
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(13).text('How Public QR Verification Works', MARGIN, y);
  y += 20;

  drawRoundedBox(doc, MARGIN, y, CONTENT_W, 138, COLORS.white, COLORS.border, 8);
  const verifyPoints = [
    ['Open the Public Verify Page', 'Any parent, employer, embassy, or transfer school visits /verify on the KRR Global website - no login required.'],
    ['Scan Camera or Upload Photo', 'Point a phone camera straight at the QR code on the report card or receipt, or upload a photo/screenshot file.'],
    ['Live Database Match', 'The server checks the real record, approval status, version number, and SHA-256 digest in real time.'],
    ['Instant Authentic / Invalid Result', 'Confirms official school name, class, average or receipt amount, and approval status without leaking private data.'],
  ];
  verifyPoints.forEach((vp, i) => {
    const vy = y + 14 + i * 29;
    drawRoundedBox(doc, MARGIN + 14, vy, 20, 20, COLORS.emeraldLight, COLORS.emerald, 10);
    drawCheckmark(doc, MARGIN + 19, vy + 5, 10, COLORS.emerald, 1.8);
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(9).text(vp[0], MARGIN + 44, vy + 1, { width: 170 });
    doc.fillColor(COLORS.slate).font('Helvetica').fontSize(8.2).text(vp[1], MARGIN + 220, vy + 1, { width: CONTENT_W - 234, lineGap: 1.5 });
  });

  y += 162;
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(13).text('Built-In Audit & Financial Safeguards', MARGIN, y);
  y += 18;
  const cw = (CONTENT_W - 14) / 2;
  const safeguards = [
    ['Immutable Report Versions', 'Approved report cards cannot be silently altered. Corrections create v2, v3... while keeping the original archived.'],
    ['Controlled Export Governance', 'Super Admin chooses which roles (Principal, VP, Secretary, Exam Officer, HOD) may export official PDF or Word files.'],
    ['Complete Audit Trail', 'Every mark edit, fee reversal, waiver, password reset, and API call is permanently logged with user ID & timestamp.'],
    ['WhatsApp & Email Alerts', 'Built-in reminders notify parents of upcoming fee deadlines, approved receipts, and published report cards.'],
  ];
  safeguards.forEach((sg, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const gx = MARGIN + col * (cw + 14);
    const gy = y + row * 70;
    drawRoundedBox(doc, gx, gy, cw, 60, COLORS.bgSoft, COLORS.borderLight, 6);
    doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(8.8).text(sg[0], gx + 12, gy + 10, { width: cw - 24 });
    doc.fillColor(COLORS.slate).font('Helvetica').fontSize(7.9).text(sg[1], gx + 12, gy + 25, { width: cw - 24, lineGap: 1.5 });
  });
}

function drawCheatSheetsAndPwaPage(
  doc: PDFKit.PDFDocument,
  pageNum: number,
  totalPages: number,
  kicker: string,
  footerLabel: string,
  data: LiveGuideData
) {
  doc.addPage({ size: 'A4', margin: 0 });
  drawHeaderFooter(doc, pageNum, totalPages, 'Daily Navigation | Cheat Sheet & App Install', footerLabel, data);
  let y = drawSectionTitle(
    doc,
    kicker,
    'Quick Cheat Sheet: Teachers, Students & Parents',
    'Print or share this page during staff orientation, student assemblies, and PTA meetings so every user can navigate their portal confidently from day one.',
    48
  );

  const cheats = [
    {
      role: 'FOR TEACHERS',
      slug: 'Login -> /teacher',
      color: COLORS.blue,
      bg: '#eff6ff',
      tasks: [
        'Take daily class roll call in seconds',
        'Open Enter All Marks for Nursery, Primary, or Secondary (/100)',
        'Click Save Draft anytime; Submit once 100% complete',
        'Launch Live Virtual Classroom & full-screen whiteboard',
        'Record video + audio lessons to device for absent learners',
        'Use live-streaming AI Lesson Prep (starters, Stop/Retry, quizzes)',
        'Download personal A4 Landscape Timetable PDF anytime',
      ],
    },
    {
      role: 'FOR STUDENTS',
      slug: 'Login -> /student',
      color: COLORS.emerald,
      bg: '#ecfdf5',
      tasks: [
        'Open Timetable tab & download A4 Landscape PDF',
        'Join teacher live classes & view shared whiteboard notes',
        'Start or join Peer Study Rooms with classmates',
        'Download real past questions uploaded by the VP',
        'Use live-streaming AI Tutor (starters, Unicode math & Stop/Retry)',
        'View fee statements & approved digital report cards',
        'Access securely on phone, tablet, or laptop',
      ],
    },
    {
      role: 'FOR PARENTS',
      slug: 'Login -> /parent',
      color: COLORS.goldDark,
      bg: '#fffbeb',
      tasks: [
        'View ALL children (Nursery, Primary & Secondary) in one login',
        'Monitor daily attendance, remarks & published results',
        'Check live tuition balances & installment schedules',
        'Submit MTN MoMo / Orange Money payment references',
        'Download official QR-verified receipts & report cards',
        'Request official documents, transfers or certificates',
        'Receive reminders & direct school announcements',
      ],
    },
  ];

  const rw = (CONTENT_W - 20) / 3;
  cheats.forEach((ch, i) => {
    const cx = MARGIN + i * (rw + 10);
    drawRoundedBox(doc, cx, y, rw, 315, ch.bg, ch.color, 8);
    doc.rect(cx, y, rw, 44).fill(ch.color);
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(10.5).text(ch.role, cx + 12, y + 10, { width: rw - 24 });
    doc.fillColor('#f1f5f9').font('Courier-Bold').fontSize(7.5).text(ch.slug, cx + 12, y + 27, { width: rw - 24 });
    let ty = y + 58;
    ch.tasks.forEach((t) => {
      doc.circle(cx + 16, ty + 4.5, 2.2).fill(ch.color);
      doc.fillColor(COLORS.navy).font('Helvetica').fontSize(8.2).text(pdfSafe(t), cx + 25, ty, { width: rw - 36, lineGap: 1.8 });
      ty += 35;
    });
  });

  y += 342;
  drawRoundedBox(doc, MARGIN, y, CONTENT_W, 178, COLORS.white, COLORS.border, 8);
  doc.rect(MARGIN, y, CONTENT_W, 28).fill(COLORS.navy);
  doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(10).text('HOW TO INSTALL AS AN APP (PWA - NO APP STORE NEEDED)', MARGIN + 14, y + 9);

  const devices = [
    ['Android (Chrome / Edge)', `1. Open ${data.domain}\n2. Tap "Install App" or menu (...)\n3. Choose "Add to Home Screen"\n4. Opens full-screen like a native app.`],
    ['iPhone & iPad (Safari)', `1. Open ${data.domain} in Safari\n2. Tap the Share button\n3. Tap "Add to Home Screen"\n4. Tap "Add" in the top-right corner.`],
    ['Windows / Mac / Chromebook', `1. Open ${data.domain} in Chrome or Edge\n2. Click the install icon in the address bar\n3. Click "Install"\n4. Launch straight from desktop or dock.`],
  ];
  const dvw = (CONTENT_W - 40) / 3;
  devices.forEach((dv, i) => {
    const dx = MARGIN + 14 + i * (dvw + 6);
    drawRoundedBox(doc, dx, y + 42, dvw, 118, COLORS.bgSoft, COLORS.borderLight, 6);
    doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(8.8).text(dv[0], dx + 10, y + 54, { width: dvw - 20 });
    doc.fillColor(COLORS.slate).font('Helvetica').fontSize(8).text(pdfSafe(dv[1]), dx + 10, y + 74, { width: dvw - 20, lineGap: 4 });
  });
}

function drawDeveloperApiPage(
  doc: PDFKit.PDFDocument,
  pageNum: number,
  totalPages: number,
  kicker: string,
  footerLabel: string,
  data: LiveGuideData
) {
  doc.addPage({ size: 'A4', margin: 0 });
  drawHeaderFooter(doc, pageNum, totalPages, 'Developer API & Enterprise Integrations', footerLabel, data);
  let y = drawSectionTitle(
    doc,
    kicker,
    'Developer API & Signed Webhooks Reference',
    'Schools, EdTech partners, payment aggregators, and government bodies can integrate securely using metered API keys, HMAC-SHA256 signed webhooks, IP allowlisting, tenant isolation, and OpenAPI 3.1.',
    48
  );

  const apiRows: Array<[string, string, string, string]> = [
    ['GET', '/api/gateway/v1/health', 'Public', 'Live gateway & PostgreSQL status check'],
    ['GET', '/schools/:schoolId/structure', 'structure:read', 'Systems, programmes, trades, classes & terms'],
    ['GET', '/schools/:schoolId/grading-scales', 'grading:read', 'Grading bands, GPA scales & competencies'],
    ['GET', '/schools/:schoolId/fee-schedules', 'fees:read', 'Published tuition schedules & currencies'],
    ['GET', '/schools/:schoolId/students', 'students:read', 'Paginated roster (Nursery/Primary/Secondary)'],
    ['GET', '/schools/:schoolId/results', 'results:read', 'Published marks, totals, GPA & grades'],
    ['GET', '/schools/:schoolId/attendance', 'attendance:read', 'Daily attendance records by date or student'],
    ['GET', '/schools/:schoolId/admissions', 'admissions:read', 'List prospective applications & stage status'],
    ['POST', '/schools/:schoolId/admissions', 'admissions:write', 'Submit application + trigger signed webhook'],
    ['GET', '/verify/receipt/:code', 'verify:read', 'Verify fee receipt + SHA-256 digest'],
    ['GET', '/verify/report-card/:code', 'verify:read', 'Verify report card authenticity + digest'],
  ];

  doc.rect(MARGIN, y, CONTENT_W, 22).fill(COLORS.navy);
  doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(7.8);
  doc.text('METHOD', MARGIN + 8, y + 7, { width: 46 });
  doc.text('ENDPOINT (under /api/gateway/v1)', MARGIN + 56, y + 7, { width: 205 });
  doc.text('SCOPE', MARGIN + 266, y + 7, { width: 92 });
  doc.text('PURPOSE', MARGIN + 362, y + 7, { width: CONTENT_W - 370 });
  y += 22;

  apiRows.forEach((ar, idx) => {
    const rh = 24;
    doc.rect(MARGIN, y, CONTENT_W, rh).fill(idx % 2 === 0 ? COLORS.white : COLORS.bgSoft);
    doc.moveTo(MARGIN, y + rh).lineTo(PAGE_W - MARGIN, y + rh).lineWidth(0.4).strokeColor(COLORS.borderLight).stroke();
    doc.fillColor(ar[0] === 'POST' ? COLORS.goldDark : COLORS.emerald).font('Courier-Bold').fontSize(7.5).text(ar[0], MARGIN + 8, y + 8, { width: 44 });
    doc.fillColor(COLORS.navy).font('Courier').fontSize(7.3).text(ar[1], MARGIN + 56, y + 8, { width: 205 });
    doc.fillColor(COLORS.blue).font('Courier-Bold').fontSize(7).text(ar[2], MARGIN + 266, y + 8, { width: 92 });
    doc.fillColor(COLORS.slate).font('Helvetica').fontSize(7.4).text(ar[3], MARGIN + 362, y + 8, { width: CONTENT_W - 370 });
    y += rh;
  });

  y += 22;
  const cw = (CONTENT_W - 14) / 2;
  const secCards = [
    ['One-Time API Keys & Archiving', 'Keys (krr_live_... / krr_test_...) show once as HMAC-SHA256 hashes. Rotate, revoke, or archive retired apps cleanly.'],
    ['Tenant Isolation & Quotas', 'Keys bind to one school by default; Enterprise plans unlock multi-tenant access with burst, per-minute & monthly quota metering.'],
    ['Webhook Controls & Rotation', 'HMAC-SHA256 signed deliveries (X-Krr-Signature) with pause/resume toggles, secret rotation, delivery logs & SSRF protection.'],
    ['OpenAPI 3.1 & Governance', 'Live OpenAPI spec (/api/marketplace/openapi.json) plus Super Admin approvals, suspensions & role-locked PDF guides.'],
  ];
  secCards.forEach((sc, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const sx = MARGIN + col * (cw + 14);
    const sy = y + row * 78;
    drawRoundedBox(doc, sx, sy, cw, 68, COLORS.bgSoft, COLORS.borderLight, 6);
    doc.rect(sx, sy, 4, 68).fill(COLORS.blue);
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(9.2).text(sc[0], sx + 12, sy + 11, { width: cw - 20 });
    doc.fillColor(COLORS.slate).font('Helvetica').fontSize(8).text(sc[1], sx + 12, sy + 27, { width: cw - 20, lineGap: 1.8 });
  });

  y += 174;
  drawRoundedBox(doc, MARGIN, y, CONTENT_W, 88, COLORS.navy, undefined, 8);
  doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(8.2).text('EXAMPLE QUICK REQUEST (CURL)', MARGIN + 16, y + 12, { characterSpacing: 0.9 });
  doc.fillColor('#a7f3d0').font('Courier').fontSize(8).text(
    `curl -H "X-API-Key: krr_live_YOUR_KEY" \\\n  "${data.domain}/api/gateway/v1/schools/YOUR_SCHOOL_ID/students?level=nursery"`,
    MARGIN + 16,
    y + 32,
    { width: CONTENT_W - 32, lineGap: 4 }
  );
  doc.fillColor('#94a3b8').font('Helvetica').fontSize(7.5).text(
    `Developer Portal: ${data.domain}/developers | create apps, archive old integrations, rotate keys & pause/resume webhooks.`,
    MARGIN + 16,
    y + 66,
    { width: CONTENT_W - 32 }
  );
}

/**
 * PUBLIC SELF-PACED NAVIGATION & USER GUIDE (8 PAGES)
 * Accessible to everyone on the KRR Global website and inside Super Admin.
 * Focuses strictly on how to sign in, set up, and navigate the platform.
 */
export async function generateNavigationGuidePdf(): Promise<Buffer> {
  const data = await loadLiveGuideData();
  const crestBuf = tryReadCrestBuffer();
  const qrHome = await QRCode.toBuffer(data.domain, { width: 220, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } });
  const totalPages = 8;
  const footerLabel = 'Self-Paced User & Navigation Guide';

  const rawBuf = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      autoFirstPage: false,
      compress: true,
      info: {
        Title: `${data.brandName} - Self-Paced User & Navigation Guide`,
        Author: data.brandName,
        Subject: 'How to Navigate and Use the KRR Global School Management Platform',
        Keywords: 'KRR Global, User Guide, Navigation Handbook, Portals, Report Cards, Virtual Classroom',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // PAGE 1 — USER GUIDE COVER
    doc.addPage({ size: 'A4', margin: 0 });
    doc.rect(0, 0, PAGE_W, PAGE_H).fill(COLORS.navy);
    doc.rect(0, 0, PAGE_W, 8).fill(COLORS.blue);
    doc.save();
    doc.opacity(0.08);
    doc.circle(PAGE_W - 60, 140, 200).fill('#38bdf8');
    doc.circle(90, PAGE_H - 110, 150).fill(COLORS.emerald);
    doc.restore();

    drawBrandMark(doc, crestBuf, MARGIN, 52, 54);
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(18).text(data.brandName.toUpperCase(), MARGIN + 68, 60);
    doc.fillColor('#93c5fd').font('Helvetica-Bold').fontSize(9).text('SELF-PACED USER & NAVIGATION HANDBOOK', MARGIN + 68, 82, {
      characterSpacing: 1.1,
    });

    drawRoundedBox(doc, MARGIN, 154, 260, 24, '#0f766e', '#5eead4', 12);
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(8).text(`v${GUIDE_VERSION} | 54 DUTY POSTS & 51 SHORTCUTS`, MARGIN + 8, 162, {
      width: 244,
      align: 'center',
    });

    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(33).text('Complete System', MARGIN, 200, { width: CONTENT_W });
    doc.fillColor('#60a5fa').font('Helvetica-Bold').fontSize(33).text('Navigation Guide.', MARGIN, 240, { width: CONTENT_W });

    doc.fillColor('#cbd5e1').font('Helvetica').fontSize(12).text(
      'Read at your own pace to learn how to use all 51 direct login shortcuts, change your temporary password, provision users as Proprietor/Principal/VP, build clash-free timetables with A4 PDF exports, manage past papers, download QR-verified PDF fee receipts, and run live virtual classrooms with streaming AI.',
      MARGIN,
      296,
      { width: CONTENT_W - 20, lineGap: 5 }
    );

    drawRoundedBox(doc, MARGIN, 412, CONTENT_W, 184, '#1e293b', '#334155', 10);
    doc.fillColor('#93c5fd').font('Helvetica-Bold').fontSize(9).text('HOW TO USE THIS HANDBOOK', MARGIN + 18, 430, { characterSpacing: 1 });
    const guideToc = [
      ['Page 2', 'Getting Started: Signing In, Password Setup & Provisioning Lock'],
      ['Page 3', 'Nursery, Primary & Secondary Academic Workflows + 4 Report Card Themes'],
      ['Page 4', 'Directory of All 54 Duty Posts & 51 Direct Login Shortcuts (/slug)'],
      ['Page 5', 'Virtual Classroom, Extra-Large Whiteboard, Recording, Past Papers & AI'],
      ['Page 6', 'Bursar Verification, XAF PDF Receipts & Public QR Verification'],
      ['Page 7', 'Daily Cheat Sheets for Teachers, Students & Parents + PWA Install'],
      ['Page 8', 'Developer API Quickstart & Official Support Contacts'],
    ];
    guideToc.forEach((row, i) => {
      const ry = 456 + i * 19;
      doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(8.5).text(row[0], MARGIN + 18, ry, { width: 52 });
      doc.fillColor('#e2e8f0').font('Helvetica').fontSize(8.8).text(row[1], MARGIN + 72, ry, { width: CONTENT_W - 92 });
    });

    // Bottom QR + Help Band
    doc.rect(0, 676, PAGE_W, PAGE_H - 676).fill('#0b1120');
    doc.rect(0, 676, PAGE_W, 2).fill(COLORS.blue);
    drawRoundedBox(doc, MARGIN, 700, 102, 102, COLORS.white, undefined, 8);
    doc.image(qrHome, MARGIN + 6, 706, { width: 90, height: 90 });

    doc.fillColor('#93c5fd').font('Helvetica-Bold').fontSize(8.5).text('SCAN TO OPEN PORTAL SIGN-IN', MARGIN + 120, 708, { characterSpacing: 0.9 });
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(15).text(data.domain, MARGIN + 120, 724);
    doc.fillColor('#94a3b8').font('Helvetica').fontSize(9).text(`Support Email: ${data.supportEmail}`, MARGIN + 120, 748);
    if (data.supportPhone) {
      doc.text(`Phone / WhatsApp: ${data.supportPhone}`, MARGIN + 120, 763);
    }
    doc.text(`Headquarters: ${data.headquartersAddress}`, MARGIN + 120, data.supportPhone ? 778 : 763);
    doc.fillColor('#64748b').fontSize(7.5).text(`Edition Date: ${data.generatedDate} | Public Navigation Guide`, MARGIN + 120, 795);

    // PAGE 2 — GETTING STARTED & FIRST-TIME SETUP
    doc.addPage({ size: 'A4', margin: 0 });
    drawHeaderFooter(doc, 2, totalPages, 'Getting Started | Login & Setup Steps', footerLabel, data);
    const y2 = drawSectionTitle(
      doc,
      '01 | Getting Started',
      'Sign In & Set Up Your School in 6 Steps',
      'Follow these exact steps after your school account is activated. Every staff member, student, and parent signs in from one central login screen and lands automatically inside their portal.',
      48
    );

    const setupSteps = [
      {
        step: 'STEP 1',
        title: 'First Sign-In, Password Change & Instant Redirect',
        where: 'Website -> School Login (/login)',
        desc: 'Sign in with the email and temporary password issued by your Principal, VP, or Super Admin. After setting your new private password, you are taken immediately to your assigned duty-post portal.',
      },
      {
        step: 'STEP 2',
        title: 'Configure School Identity, Years & Terms (XAF)',
        where: 'Settings -> Branding, Academic Years & Terms',
        desc: 'Upload your school crest, motto, ministry headers, default language (English, French, or Bilingual), XAF default currency, academic years, terms/sequences, and Nursery, Primary & Secondary class streams.',
      },
      {
        step: 'STEP 3',
        title: 'Provision Users & Auto-Create Duty Posts',
        where: 'Proprietor / Principal / VP -> Users & Logins',
        desc: 'Strictly restricted to Proprietor, Principal, VP & Super Admin. Create accounts with copyable temp passwords, custom posts & instant assignment; all 54 duty posts auto-create and route directly via /slug shortcuts.',
      },
      {
        step: 'STEP 4',
        title: 'Enroll Students & Build Clash-Free Timetables',
        where: 'Student Directory | VP -> Timetable Builder',
        desc: 'Use the shared class picker to enroll learners cleanly. Then build Mon-Sat timetables with 3-way teacher, class & room clash checks; export printable A4 Landscape PDFs in VP, Teacher & Student portals.',
      },
      {
        step: 'STEP 5',
        title: 'Enter CA & Exam Marks (/100) Across All Subjects',
        where: 'Marks Entry -> Enter All Marks (Draft -> Submit)',
        desc: 'Teachers save draft marks as work progresses. Once 100% of learners have marks for the period, submit to the VP/Secretary/Principal queue for verification and lock-in.',
      },
      {
        step: 'STEP 6',
        title: 'Preview, Approve & Export Official Report Cards',
        where: 'Live Results -> Report Card Studio -> PDF / Word',
        desc: 'Review computed averages, grades, GPA, and ranks. Approve the batch to create immutable QR-verified snapshots, then export print-ready A4 PDF or editable Word (.docx) files.',
      },
    ];

    setupSteps.forEach((st, i) => {
      const sy = y2 + i * 88;
      drawRoundedBox(doc, MARGIN, sy, CONTENT_W, 78, i % 2 === 0 ? COLORS.white : COLORS.bgSoft, COLORS.border, 8);
      drawRoundedBox(doc, MARGIN + 12, sy + 12, 58, 22, COLORS.navy, undefined, 4);
      doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(8).text(st.step, MARGIN + 12, sy + 19, { width: 58, align: 'center' });
      doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(11).text(st.title, MARGIN + 82, sy + 11, { width: CONTENT_W - 96 });
      doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(7.6).text(`Where to click:  ${st.where}`, MARGIN + 82, sy + 27, { width: CONTENT_W - 96 });
      doc.fillColor(COLORS.slate).font('Helvetica').fontSize(8.0).text(st.desc, MARGIN + 82, sy + 41, { width: CONTENT_W - 96, lineGap: 1.5 });
    });

    drawLatestUpdatesStrip(doc, Math.max(y2 + setupSteps.length * 88 + 6, 680));

    // PAGES 3–8 (SHARED NAVIGATION CONTENT)
    drawLevelsParityPage(doc, 3, totalPages, '02 | Academic Structure', footerLabel, data);
    drawPortalsDirectoryPage(doc, 4, totalPages, '03 | Portal Directory', footerLabel, data);
    drawClassroomAndAiPage(doc, 5, totalPages, '04 | Digital Classroom & AI', footerLabel, data);
    drawFinanceAndVerifyPage(doc, 6, totalPages, '05 | Bursary & Verification', footerLabel, data);
    drawCheatSheetsAndPwaPage(doc, 7, totalPages, '06 | Everyday Cheat Sheets', footerLabel, data);
    drawDeveloperApiPage(doc, 8, totalPages, '07 | Developer API & Help', footerLabel, data);

    doc.end();
  });

  return assertValidPdf(rawBuf);
}

/**
 * SUPER ADMIN EXCLUSIVE — EXECUTIVE SCHOOL PRESENTATION & PITCH GUIDE (10 PAGES)
 * Strictly locked behind Super Admin authentication on the server (/api/admin/presentation-guide.pdf).
 */
export async function generatePresentationGuidePdf(): Promise<Buffer> {
  const data = await loadLiveGuideData();
  const crestBuf = tryReadCrestBuffer();
  const qrHome = await QRCode.toBuffer(data.domain, { width: 220, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } });
  const qrPricing = await QRCode.toBuffer(`${data.domain}/?view=pricing`, { width: 220, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } });
  const totalPages = 10;
  const footerLabel = 'Executive Presentation Guide (Super Admin Edition)';

  const rawBuf = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      autoFirstPage: false,
      compress: true,
      info: {
        Title: `${data.brandName} - Executive School Presentation & Pitch Guide`,
        Author: data.brandName,
        Subject: 'Executive Sales Presentation & Complete System Overview for Schools',
        Keywords: 'KRR Global, Presentation Deck, School Subscription, Pricing, Bilingual Report Cards, MoMo',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // PAGE 1 — EXECUTIVE COVER
    doc.addPage({ size: 'A4', margin: 0 });
    doc.rect(0, 0, PAGE_W, PAGE_H).fill(COLORS.navy);
    doc.rect(0, 0, PAGE_W, 8).fill(COLORS.gold);
    doc.save();
    doc.opacity(0.08);
    doc.circle(PAGE_W - 60, 140, 210).fill(COLORS.gold);
    doc.circle(90, PAGE_H - 110, 160).fill('#3b82f6');
    doc.restore();

    drawBrandMark(doc, crestBuf, MARGIN, 52, 54);
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(18).text(data.brandName.toUpperCase(), MARGIN + 68, 60);
    doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(9).text('EXECUTIVE SCHOOL PRESENTATION DECK | SUPER ADMIN ONLY', MARGIN + 68, 82, {
      characterSpacing: 1.0,
    });

    drawRoundedBox(doc, MARGIN, 152, 260, 24, '#1e3a8a', '#3b82f6', 12);
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(8).text('NURSERY | PRIMARY | SECONDARY | BILINGUAL EN / FR', MARGIN + 8, 160, {
      width: 244,
      align: 'center',
    });

    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(34).text('Run Your Entire School', MARGIN, 196, { width: CONTENT_W });
    doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(34).text('Smarter, Faster & Fraud-Free.', MARGIN, 236, { width: CONTENT_W });

    doc.fillColor('#cbd5e1').font('Helvetica').fontSize(12.5).text(
      'One secure cloud platform uniting Admissions, Attendance, CA & Exam Marks (/100), QR-Verified Report Cards & PDF Fee Receipts, Mobile Money Verification, Live Virtual Classrooms, Streaming AI, and 54 Built-in Duty Posts with 51 Direct Login Shortcuts.',
      MARGIN,
      292,
      { width: CONTENT_W - 20, lineGap: 5 }
    );

    const tiles = [
      { value: '3 Levels', label: 'Nursery, Primary &\nSecondary Parity', accent: '#f59e0b' },
      { value: '54 Posts', label: '51 Clickable Login\nShortcuts + Custom', accent: '#38bdf8' },
      { value: '4 Designs', label: 'Distinct Official A4\nReport Card Themes', accent: '#34d399' },
      { value: '100% Live', label: 'Zero Mock Data &\nQR Fraud Protection', accent: '#fb7185' },
    ];
    const tileGap = 10;
    const tileW = (CONTENT_W - tileGap * 3) / 4;
    tiles.forEach((t, i) => {
      const tx = MARGIN + i * (tileW + tileGap);
      drawRoundedBox(doc, tx, 392, tileW, 78, '#1e293b', '#334155', 8);
      doc.rect(tx + 12, 404, 28, 3).fill(t.accent);
      doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(16).text(t.value, tx + 12, 415, { width: tileW - 24 });
      doc.fillColor('#94a3b8').font('Helvetica').fontSize(8).text(t.label, tx + 12, 438, { width: tileW - 24, lineGap: 2 });
    });

    drawRoundedBox(doc, MARGIN, 502, CONTENT_W, 134, '#1e293b', '#334155', 10);
    doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(9).text(`PRESENTATION AGENDA  |  VERSION ${GUIDE_VERSION}`, MARGIN + 18, 518, { characterSpacing: 0.9 });
    const tocLeft = [
      '01  Why Schools Choose KRR Global (Executive Pitch)',
      '02  Nursery, Primary & Secondary Full Parity',
      '03  All 54 Duty Posts & 51 Direct Login Shortcuts',
      '04  Whiteboard, Live Classroom & Streaming AI',
    ];
    const tocRight = [
      '05  Fees, MoMo/OM & QR Fraud Protection',
      '06  Step-by-Step Setup & Launch Walkthrough',
      '07  Teacher, Student & Parent Cheat Sheets',
      '08  Developer API, Live Plans & How to Subscribe',
    ];
    doc.fillColor('#e2e8f0').font('Helvetica').fontSize(9.5);
    tocLeft.forEach((item, i) => doc.text(item, MARGIN + 18, 540 + i * 20, { width: CONTENT_W / 2 - 20 }));
    tocRight.forEach((item, i) => doc.text(item, MARGIN + CONTENT_W / 2 + 8, 540 + i * 20, { width: CONTENT_W / 2 - 24 }));

    doc.rect(0, 676, PAGE_W, PAGE_H - 676).fill('#0b1120');
    doc.rect(0, 676, PAGE_W, 2).fill(COLORS.gold);

    drawRoundedBox(doc, MARGIN, 700, 102, 102, COLORS.white, undefined, 8);
    doc.image(qrHome, MARGIN + 6, 706, { width: 90, height: 90 });

    doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(8.5).text('SCAN TO EXPLORE LIVE PLATFORM', MARGIN + 120, 708, { characterSpacing: 0.9 });
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(15).text(data.domain, MARGIN + 120, 724);
    doc.fillColor('#94a3b8').font('Helvetica').fontSize(9).text(`Support Email: ${data.supportEmail}`, MARGIN + 120, 748);
    if (data.supportPhone) {
      doc.text(`Phone / WhatsApp: ${data.supportPhone}`, MARGIN + 120, 763);
    }
    doc.text(`Headquarters: ${data.headquartersAddress}`, MARGIN + 120, data.supportPhone ? 778 : 763);
    doc.fillColor('#64748b').fontSize(7.5).text(`Generated: ${data.generatedDate} | Confidential Super Admin Presentation Copy`, MARGIN + 120, 795);

    // PAGE 2 — EXECUTIVE PITCH
    doc.addPage({ size: 'A4', margin: 0 });
    drawHeaderFooter(doc, 2, totalPages, 'Executive Pitch | Why Subscribe', footerLabel, data);
    let y = drawSectionTitle(
      doc,
      '01 | Executive Overview',
      'Why Leading Schools Switch to KRR Global',
      'Paper registers, lost mark sheets, manual calculations, and unverified receipts cost schools time, money, and parent trust. KRR Global replaces fragmented tools with one calm, fast, tamper-proof system.',
      48
    );

    const col1W = 115;
    const col2W = 195;
    const col3W = CONTENT_W - col1W - col2W;
    const rows = [
      ['Report Cards', 'Days of manual Excel math, typos & printing delays', 'Automated CA + Exam (/100), weighted avg, rank & 1-click A4 PDF/Word'],
      ['Timetables', 'Double-booked teachers & messy paper wall charts', 'VP Builder (Mon-Sat), 3-way clash checks & A4 Landscape PDF downloads'],
      ['Fee Collection', 'Disputed cash books & fake paper receipts', 'MTN MoMo, Orange Money, Cash & Bank ledger with QR-verified receipts'],
      ['User Access', 'Waiting on IT or wrong landing dashboards', 'Principal/VP Users & Logins + instant duty-post redirect on login'],
      ['Absent Students', 'Missed lessons lost forever when a child is sick', 'Live video class + offline recording + interactive whiteboard notes'],
      ['AI & Exam Prep', 'Slow study tools & missing past questions', 'VP past papers + sub-second live-streaming AI with starter prompts'],
    ];

    doc.rect(MARGIN, y, CONTENT_W, 24).fill(COLORS.navy);
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(8.5);
    doc.text('AREA', MARGIN + 10, y + 8, { width: col1W - 14 });
    doc.text('THE OLD MANUAL WAY', MARGIN + col1W + 8, y + 8, { width: col2W - 14 });
    doc.text('WITH KRR GLOBAL', MARGIN + col1W + col2W + 8, y + 8, { width: col3W - 14 });
    y += 24;

    rows.forEach((r, idx) => {
      const rh = 38;
      doc.rect(MARGIN, y, CONTENT_W, rh).fill(idx % 2 === 0 ? COLORS.white : COLORS.bgSoft);
      doc.moveTo(MARGIN, y + rh).lineTo(PAGE_W - MARGIN, y + rh).lineWidth(0.5).strokeColor(COLORS.borderLight).stroke();
      doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(8.5).text(r[0], MARGIN + 10, y + 12, { width: col1W - 14 });
      doc.fillColor(COLORS.rose).font('Helvetica').fontSize(8.2).text(r[1], MARGIN + col1W + 8, y + 9, { width: col2W - 14, lineGap: 1.5 });
      doc.fillColor(COLORS.emerald).font('Helvetica-Bold').fontSize(8.2).text(r[2], MARGIN + col1W + col2W + 8, y + 9, { width: col3W - 14, lineGap: 1.5 });
      y += rh;
    });

    y += 24;
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(12.5).text('6 Immediate Wins for Proprietors & Principals', MARGIN, y);
    y += 20;

    const wins = [
      { title: 'Zero Fake Data - 100% Live Database', desc: 'Every new school starts completely clean with real Neon PostgreSQL storage. Enroll actual students, classes, and staff with no dummy clutter.' },
      { title: 'Unmatched Parent Confidence', desc: 'Parents check grades, attendance, fee balances, and verified receipts anytime on their phone. Public QR scanning stops forged report cards instantly.' },
      { title: 'Bilingual From Day One (EN & FR)', desc: 'Run Anglophone General, Francophone General, and Technical Education streams side by side with bilingual headers, subjects, comments, and grading keys.' },
      { title: 'Complete Financial Accountability', desc: 'Every fee receipt, reversal, waiver, and MoMo/OM reference is tracked by staff ID and timestamp. Bursar and Principal dashboards match to the franc.' },
      { title: 'Installs Like a Native App (PWA)', desc: 'Works smoothly on Android, iPhone, iPad, Windows, Mac, and Chromebooks. No app store wait - tap Install App directly from the browser.' },
      { title: 'Zero Ads Inside School Portals', desc: 'Login screens, staff workspaces, student study portals, and parent portals stay completely clean and distraction-free at all times.' },
    ];

    const cw = (CONTENT_W - 14) / 2;
    wins.forEach((w, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const wx = MARGIN + col * (cw + 14);
      const wy = y + row * 82;
      drawRoundedBox(doc, wx, wy, cw, 72, COLORS.bgSoft, COLORS.borderLight, 6);
      doc.rect(wx, wy, 4, 72).fill(idx % 3 === 0 ? COLORS.blue : idx % 3 === 1 ? COLORS.gold : COLORS.emerald);
      doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(9.5).text(w.title, wx + 12, wy + 10, { width: cw - 20 });
      doc.fillColor(COLORS.slate).font('Helvetica').fontSize(8.2).text(w.desc, wx + 12, wy + 26, { width: cw - 20, lineGap: 2 });
    });

    drawRoundedBox(doc, MARGIN, 678, CONTENT_W, 92, COLORS.navy, undefined, 8);
    doc.rect(MARGIN, 678, 6, 92).fill(COLORS.gold);
    doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(8.5).text('BUILT FOR REAL SCHOOL GROWTH', MARGIN + 20, 694, { characterSpacing: 1 });
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(13).text(
      'Whether you manage 120 nursery pupils or 3,000 bilingual secondary & technical students, KRR Global scales cleanly under your school name, logo, motto, and policies.',
      MARGIN + 20,
      712,
      { width: CONTENT_W - 40, lineGap: 3 }
    );

    // PAGES 3–6
    drawLevelsParityPage(doc, 3, totalPages, '02 | Full Multi-Level Parity', footerLabel, data);
    drawPortalsDirectoryPage(doc, 4, totalPages, '03 | Complete RBAC & Portals', footerLabel, data);
    drawClassroomAndAiPage(doc, 5, totalPages, '04 | Digital Classroom & AI', footerLabel, data);
    drawFinanceAndVerifyPage(doc, 6, totalPages, '05 | Bursary & Trust Controls', footerLabel, data);

    // PAGE 7 — LAUNCH WALKTHROUGH
    doc.addPage({ size: 'A4', margin: 0 });
    drawHeaderFooter(doc, 7, totalPages, 'School Onboarding | Launch Timeline', footerLabel, data);
    y = drawSectionTitle(
      doc,
      '06 | Fast School Launch',
      'Go Live in 6 Clear Steps',
      'Show school owners how quickly their campus moves from sign-up to issuing verified report cards and collecting Mobile Money fees.',
      48
    );

    const launchSteps = [
      { step: 'STEP 1', title: 'Subscribe & Verify MoMo / OM Payment', where: 'Pricing -> Choose Plan -> Submit Proof', desc: 'Approve the payment reference to provision the isolated school tenant and issue an official KRR Subscription Receipt.' },
      { step: 'STEP 2', title: 'First Login, Shortcuts & Duty-Post Redirect', where: 'All Portals (/slug) -> Set New Password', desc: 'Use any of the 51 direct login shortcuts on /login or the website. After first password change, users land immediately inside their assigned duty-post portal.' },
      { step: 'STEP 3', title: 'Configure Branding, Terms & XAF Defaults', where: 'School Settings | Levels & Terms', desc: 'Upload real logo, stamp, signatures, motto, ministry headers, bilingual EN/FR mode, XAF default currency, and Nursery, Primary & Secondary class streams.' },
      { step: 'STEP 4', title: 'Proprietor / Principal / VP Provision Users', where: 'Users & Logins (Strictly Leadership-Only)', desc: 'Create logins with auto-generated temp passwords & custom duty posts. All 54 canonical posts auto-create and route securely; unauthorized roles receive 403.' },
      { step: 'STEP 5', title: 'Enroll Students & Publish Teaching Timetables', where: 'Student Directory | VP -> Timetable Builder', desc: 'Enroll real learners across Nursery, Primary & Secondary, then publish clash-checked Mon-Sat timetables downloadable as A4 Landscape PDFs in VP, Teacher & Student portals.' },
      { step: 'STEP 6', title: 'Marks Entry, Approval & Report Studio', where: 'Enter All Marks -> Live Results -> Studio', desc: 'Submit complete CA & Exam (/100) marks, approve official report card snapshots, and export QR-verified PDF or Word files.' },
    ];
    launchSteps.forEach((st, i) => {
      const sy = y + i * 88;
      drawRoundedBox(doc, MARGIN, sy, CONTENT_W, 78, i % 2 === 0 ? COLORS.white : COLORS.bgSoft, COLORS.border, 8);
      drawRoundedBox(doc, MARGIN + 12, sy + 12, 58, 22, COLORS.navy, undefined, 4);
      doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(8).text(st.step, MARGIN + 12, sy + 19, { width: 58, align: 'center' });
      doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(11).text(st.title, MARGIN + 82, sy + 11, { width: CONTENT_W - 96 });
      doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(7.6).text(`Where to click:  ${st.where}`, MARGIN + 82, sy + 27, { width: CONTENT_W - 96 });
      doc.fillColor(COLORS.slate).font('Helvetica').fontSize(8.0).text(st.desc, MARGIN + 82, sy + 41, { width: CONTENT_W - 96, lineGap: 1.5 });
    });

    drawLatestUpdatesStrip(doc, Math.max(y + launchSteps.length * 88 + 6, 680));

    // PAGES 8–9
    drawCheatSheetsAndPwaPage(doc, 8, totalPages, '07 | Everyday User Guide', footerLabel, data);
    drawDeveloperApiPage(doc, 9, totalPages, '08 | Developer Ecosystem', footerLabel, data);

    // PAGE 10 — LIVE SUBSCRIPTION PLANS & CLOSING CTA
    doc.addPage({ size: 'A4', margin: 0 });
    drawHeaderFooter(doc, 10, totalPages, 'Plans, Payment Channels & Subscribe', footerLabel, data);
    y = drawSectionTitle(
      doc,
      '09 | Live Subscription Plans',
      'Simple, Transparent School Pricing',
      'All plans below are pulled live from the KRR Global platform database. Pay monthly or annually via MTN Mobile Money (MoMo), Orange Money (OM), or any enabled institutional payment method.',
      48
    );

    if (data.plans.length > 0) {
      const shownPlans = data.plans.slice(0, 3);
      const pw = (CONTENT_W - (shownPlans.length - 1) * 10) / shownPlans.length;
      shownPlans.forEach((p, idx) => {
        const px = MARGIN + idx * (pw + 10);
        const cardH = 228;
        drawRoundedBox(
          doc,
          px,
          y,
          pw,
          cardH,
          p.isFeatured ? '#fffbeb' : COLORS.white,
          p.isFeatured ? COLORS.gold : COLORS.border,
          8
        );
        doc.rect(px, y, pw, 8).fill(p.isFeatured ? COLORS.gold : COLORS.navy);
        if (p.isFeatured) {
          drawRoundedBox(doc, px + pw - 68, y + 16, 58, 16, COLORS.gold, undefined, 8);
          doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(6.2).text('MOST POPULAR', px + pw - 68, y + 21, { width: 58, align: 'center' });
        }
        doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(12).text(p.name, px + 12, y + 18, { width: pw - (p.isFeatured ? 80 : 24) });
        doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7.5).text(p.tagline || p.targetAudience || '', px + 12, y + 36, { width: pw - 24 });

        doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(15).text(formatMoney(p.annualPrice, p.currency), px + 12, y + 58, { width: pw - 24 });
        doc.fillColor(COLORS.slate).font('Helvetica').fontSize(7.5).text(`per year  |  or ${formatMoney(p.monthlyPrice, p.currency)} / month`, px + 12, y + 77, { width: pw - 24 });

        doc.moveTo(px + 12, y + 93).lineTo(px + pw - 12, y + 93).lineWidth(0.5).strokeColor(COLORS.borderLight).stroke();
        doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(7.8).text(
          `Up to ${p.maxStudents.toLocaleString()} students | ${p.maxStaff.toLocaleString()} staff | ${p.storageLimitGb} GB`,
          px + 12,
          y + 100,
          { width: pw - 24 }
        );

        let fy = y + 122;
        p.features.slice(0, 5).forEach((ft) => {
          drawCheckmark(doc, px + 12, fy + 1, 7.5, COLORS.emerald, 1.5);
          doc.fillColor(COLORS.slate).font('Helvetica').fontSize(7.6).text(ft, px + 23, fy, { width: pw - 34, lineGap: 1 });
          fy += 20;
        });
      });
      y += 248;
    } else {
      drawRoundedBox(doc, MARGIN, y, CONTENT_W, 90, COLORS.bgSoft, COLORS.border, 8);
      doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(11).text('Custom Institutional Pricing Available', MARGIN + 16, y + 22);
      doc.fillColor(COLORS.slate).font('Helvetica').fontSize(9).text(
        `Visit ${data.domain} and open the Pricing page to view live packages or contact ${data.supportEmail} for a tailored quote.`,
        MARGIN + 16,
        y + 42,
        { width: CONTENT_W - 32 }
      );
      y += 110;
    }

    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(12.5).text('How to Subscribe & Pay (Verified Activation)', MARGIN, y);
    y += 18;
    if (data.paymentMethods.length > 0) {
      const cols = Math.min(data.paymentMethods.length, 2);
      const mw = (CONTENT_W - (cols - 1) * 12) / cols;
      data.paymentMethods.slice(0, 4).forEach((pm, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const mx = MARGIN + col * (mw + 12);
        const my = y + row * 72;
        drawRoundedBox(doc, mx, my, mw, 64, COLORS.bgSoft, COLORS.borderLight, 6);
        doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(9).text(pm.name, mx + 10, my + 8, { width: mw - 20 });
        doc.fillColor(COLORS.blue).font('Courier-Bold').fontSize(8.2).text(
          `${pm.accountNumber}${pm.accountName ? ` | ${pm.accountName}` : ''}`,
          mx + 10,
          my + 23,
          { width: mw - 20 }
        );
        doc.fillColor(COLORS.slate).font('Helvetica').fontSize(7.4).text(
          pm.ussdCode ? `Dial: ${pm.ussdCode} - ${pm.instructions || 'Keep your SMS reference code.'}` : (pm.instructions || 'Submit your transaction reference on checkout.'),
          mx + 10,
          my + 38,
          { width: mw - 20, lineGap: 1 }
        );
      });
      y += Math.ceil(Math.min(data.paymentMethods.length, 4) / 2) * 72 + 12;
    } else {
      y += 10;
    }

    const ctaY = Math.max(y + 10, 620);
    drawRoundedBox(doc, MARGIN, ctaY, CONTENT_W, 152, COLORS.navy, undefined, 10);
    doc.rect(MARGIN, ctaY, CONTENT_W, 5).fill(COLORS.gold);

    drawRoundedBox(doc, PAGE_W - MARGIN - 118, ctaY + 26, 100, 100, COLORS.white, undefined, 8);
    doc.image(qrPricing, PAGE_W - MARGIN - 112, ctaY + 32, { width: 88, height: 88 });

    doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(8.5).text('READY TO TRANSFORM YOUR SCHOOL?', MARGIN + 20, ctaY + 22, { characterSpacing: 1 });
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(18).text('Launch Your School on KRR Global Today.', MARGIN + 20, ctaY + 38, {
      width: CONTENT_W - 154,
    });
    doc.fillColor('#cbd5e1').font('Helvetica').fontSize(9.2).text(
      'Scan the QR code to view live pricing and subscribe, or reach our onboarding team for a live walkthrough for your school board, proprietor, or principal.',
      MARGIN + 20,
      ctaY + 78,
      { width: CONTENT_W - 154, lineGap: 2.5 }
    );
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(9).text(`Web: ${data.domain}`, MARGIN + 20, ctaY + 118);
    doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(9).text(
      `Email: ${data.supportEmail}${data.supportPhone ? `   |   Tel: ${data.supportPhone}` : ''}`,
      MARGIN + 20,
      ctaY + 132
    );

    doc.end();
  });

  return assertValidPdf(rawBuf);
}

/** Backwards-compatible alias for the public navigation guide. */
export async function generateSystemGuidePdf(): Promise<Buffer> {
  return generateNavigationGuidePdf();
}
