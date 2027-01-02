import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import net from 'net';

export interface ReceiptPdfInput {
  language?: 'en' | 'fr';
  primaryColor?: string;
  accentColor?: string;
  receiptTitle?: string;
  // School metadata (only real configured values — never invented)
  schoolName: string;
  schoolMotto?: string;
  schoolAddress?: string;
  schoolPhone?: string;
  schoolEmail?: string;
  schoolRegistrationInfo?: string;
  schoolLogoUrl?: string;
  schoolStampUrl?: string;
  // Receipt metadata
  receiptNumber: string;
  verificationCode: string;
  verifyUrl: string;
  transactionReference?: string;
  paymentDate: string;
  paymentMethod: string;
  paymentStatus: string; // 'approved' | 'refunded' | 'reversed'
  currency: string;
  amountPaid: number;
  copyNumber?: number; // 0 = Official Original, >= 1 = Copy / Reissue #N
  // Student & Parent metadata
  studentName: string;
  admissionNumber?: string;
  classLabel?: string;
  academicYear?: string;
  termLabel?: string;
  payerName?: string;
  // Payment breakdown
  invoiceNumber?: string;
  feeCategory?: string;
  description?: string;
  invoiceTotal?: number;
  previousBalance?: number | null;
  remainingBalance?: number | null;
  // Authorization (strictly real uploaded/configured signatories only)
  bursarName?: string;
  bursarTitle?: string;
  bursarSignatureUrl?: string;
  principalName?: string;
  principalTitle?: string;
  principalSignatureUrl?: string;
  footerNote?: string;
}

const ONES_EN = [
  '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];
const TENS_EN = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function chunkToWordsEn(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES_EN[n];
  if (n < 100) return TENS_EN[Math.floor(n / 10)] + (n % 10 ? `-${ONES_EN[n % 10]}` : '');
  return ONES_EN[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ` and ${chunkToWordsEn(n % 100)}` : '');
}

function intToWordsEn(num: number): string {
  const n = Math.floor(Math.abs(num));
  if (n === 0) return 'zero';
  const scales: Array<[number, string]> = [
    [1_000_000_000, 'billion'],
    [1_000_000, 'million'],
    [1_000, 'thousand'],
  ];
  let rem = n;
  const parts: string[] = [];
  for (const [val, label] of scales) {
    if (rem >= val) {
      parts.push(`${chunkToWordsEn(Math.floor(rem / val))} ${label}`);
      rem %= val;
    }
  }
  if (rem > 0) parts.push(chunkToWordsEn(rem));
  return parts.join(' ').trim();
}

const ONES_FR = [
  '', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf',
  'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize',
  'dix-sept', 'dix-huit', 'dix-neuf',
];
const TENS_FR = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

function chunkToWordsFr(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES_FR[n];
  if (n < 70) {
    const t = Math.floor(n / 10);
    const r = n % 10;
    if (r === 0) return TENS_FR[t];
    if (r === 1) return `${TENS_FR[t]} et un`;
    return `${TENS_FR[t]}-${ONES_FR[r]}`;
  }
  if (n < 80) {
    const r = n - 60;
    if (r === 11) return 'soixante et onze';
    return `soixante-${ONES_FR[r]}`;
  }
  if (n < 100) {
    const r = n - 80;
    if (r === 0) return 'quatre-vingts';
    return `quatre-vingt-${ONES_FR[r]}`;
  }
  const h = Math.floor(n / 100);
  const r = n % 100;
  const hStr = h === 1 ? 'cent' : `${ONES_FR[h]} cent${r === 0 ? 's' : ''}`;
  return r === 0 ? hStr : `${hStr} ${chunkToWordsFr(r)}`;
}

function intToWordsFr(num: number): string {
  const n = Math.floor(Math.abs(num));
  if (n === 0) return 'zero';
  const parts: string[] = [];
  let rem = n;
  if (rem >= 1_000_000_000) {
    const b = Math.floor(rem / 1_000_000_000);
    parts.push(`${chunkToWordsFr(b)} milliard${b > 1 ? 's' : ''}`);
    rem %= 1_000_000_000;
  }
  if (rem >= 1_000_000) {
    const m = Math.floor(rem / 1_000_000);
    parts.push(`${chunkToWordsFr(m)} million${m > 1 ? 's' : ''}`);
    rem %= 1_000_000;
  }
  if (rem >= 1_000) {
    const k = Math.floor(rem / 1_000);
    parts.push(k === 1 ? 'mille' : `${chunkToWordsFr(k)} mille`);
    rem %= 1_000;
  }
  if (rem > 0) parts.push(chunkToWordsFr(rem));
  return parts.join(' ').trim();
}

export function amountToWords(amount: number, currency = 'XAF', lang: 'en' | 'fr' = 'en'): string {
  const code = String(currency || 'XAF').toUpperCase();
  const abs = Math.abs(Number(amount) || 0);
  const whole = Math.floor(abs);
  const cents = Math.round((abs - whole) * 100);

  const unitLabel =
    lang === 'fr'
      ? code === 'XAF' || code === 'XOF'
        ? whole === 1 ? 'franc CFA' : 'francs CFA'
        : code === 'EUR'
          ? whole === 1 ? 'euro' : 'euros'
          : code === 'USD'
            ? whole === 1 ? 'dollar US' : 'dollars US'
            : code
      : code === 'XAF' || code === 'XOF'
        ? whole === 1 ? 'CFA Franc' : 'CFA Francs'
        : code === 'EUR'
          ? whole === 1 ? 'Euro' : 'Euros'
          : code === 'USD'
            ? whole === 1 ? 'US Dollar' : 'US Dollars'
            : code;

  const words = lang === 'fr' ? intToWordsFr(whole) : intToWordsEn(whole);
  const cap = words.charAt(0).toUpperCase() + words.slice(1);
  if (cents > 0 && code !== 'XAF' && code !== 'XOF') {
    const cWords = lang === 'fr' ? intToWordsFr(cents) : intToWordsEn(cents);
    return lang === 'fr' ? `${cap} ${unitLabel} et ${cWords} centimes` : `${cap} ${unitLabel} and ${cWords} cents`;
  }
  return `${cap} ${unitLabel} ${lang === 'fr' ? 'seulement' : 'only'}`;
}

function pdfSafe(val: any): string {
  return String(val ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '');
}

function formatMoneySimple(amount: number, currency = 'XAF'): string {
  const code = String(currency || 'XAF').toUpperCase();
  const isZeroDec = code === 'XAF' || code === 'XOF';
  const formatted = Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: isZeroDec ? 0 : 2,
    maximumFractionDigits: isZeroDec ? 0 : 2,
  });
  return `${code} ${formatted}`;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIPv4(lower)) {
    const [a, b] = lower.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

export async function resolveSafeImageBuffer(raw?: string | null): Promise<Buffer | null> {
  const src = String(raw || '').trim();
  if (!src) return null;

  // Safe inline image data URL (uploaded logo, signature, or stamp)
  const dataMatch = src.match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i);
  if (dataMatch) {
    try {
      const buf = Buffer.from(dataMatch[2], 'base64');
      if (buf.length > 0 && buf.length <= 2 * 1024 * 1024) return buf;
    } catch {
      return null;
    }
    return null;
  }

  // Only fetch HTTPS/HTTP images from non-private hosts
  if (/^https?:\/\//i.test(src)) {
    try {
      const parsed = new URL(src);
      if (isBlockedHostname(parsed.hostname)) return null;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      try {
        const resp = await fetch(parsed.toString(), { signal: ctrl.signal });
        if (!resp.ok) return null;
        const ctype = String(resp.headers.get('content-type') || '').toLowerCase();
        if (!ctype.includes('image/png') && !ctype.includes('image/jpeg') && !ctype.includes('image/jpg')) {
          return null;
        }
        const ab = await resp.arrayBuffer();
        const buf = Buffer.from(ab);
        if (buf.length > 0 && buf.length <= 2 * 1024 * 1024) return buf;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return null;
    }
  }
  return null;
}

export async function generatePaymentReceiptPdf(input: ReceiptPdfInput): Promise<Buffer> {
  const lang: 'en' | 'fr' = input.language === 'fr' ? 'fr' : 'en';
  const primary = /^#[0-9a-f]{6}$/i.test(input.primaryColor || '') ? input.primaryColor! : '#1e3a8a';
  const accent = /^#[0-9a-f]{6}$/i.test(input.accentColor || '') ? input.accentColor! : '#b45309';
  const currency = String(input.currency || 'XAF').toUpperCase();
  const copyNum = Math.max(0, Math.floor(Number(input.copyNumber || 0)));

  const [logoBuf, stampBuf, bursarSigBuf, principalSigBuf, qrBuf] = await Promise.all([
    resolveSafeImageBuffer(input.schoolLogoUrl),
    resolveSafeImageBuffer(input.schoolStampUrl),
    resolveSafeImageBuffer(input.bursarSignatureUrl),
    resolveSafeImageBuffer(input.principalSignatureUrl),
    QRCode.toBuffer(input.verifyUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }),
  ]);

  const buf = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      autoFirstPage: true,
      compress: true,
      info: {
        Title: `${input.receiptNumber} - ${input.schoolName} Payment Receipt`,
        Author: input.schoolName,
        Subject: lang === 'fr' ? 'Reçu Officiel de Paiement' : 'Official Fee Payment Receipt',
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const PAGE_W = 595.28;
    const PAGE_H = 841.89;
    const M = 40;
    const CW = PAGE_W - M * 2;

    const isOfficialStatus =
      input.paymentStatus === 'approved' ||
      input.paymentStatus === 'refunded' ||
      input.paymentStatus === 'reversed';
    const isRejectedStatus = input.paymentStatus === 'rejected';

    // Watermark for unverified acknowledgements or copy/reissue
    if (!isOfficialStatus) {
      doc.save();
      doc.opacity(0.085);
      doc.translate(PAGE_W / 2, PAGE_H / 2);
      doc.rotate(-32);
      doc.fillColor(isRejectedStatus ? '#dc2626' : '#b45309').font('Helvetica-Bold').fontSize(36);
      doc.text(
        isRejectedStatus
          ? lang === 'fr' ? 'REJETÉ — NON OFFICIEL' : 'REJECTED — NOT A RECEIPT'
          : lang === 'fr' ? 'EN ATTENTE — NON OFFICIEL' : 'PENDING — NOT A RECEIPT',
        -280,
        -22,
        { width: 560, align: 'center' }
      );
      doc.restore();
    } else if (copyNum >= 1) {
      doc.save();
      doc.opacity(0.09);
      doc.translate(PAGE_W / 2, PAGE_H / 2);
      doc.rotate(-32);
      doc.fillColor('#dc2626').font('Helvetica-Bold').fontSize(48);
      doc.text(lang === 'fr' ? `COPIE / DUPLICATA #${copyNum}` : `COPY / REISSUE #${copyNum}`, -260, -24, {
        width: 520,
        align: 'center',
      });
      doc.restore();
    }

    // Outer frame
    doc.roundedRect(M - 8, 28, CW + 16, PAGE_H - 56, 8).lineWidth(1).strokeColor('#cbd5e1').stroke();
    doc.rect(M - 8, 28, CW + 16, 6).fill(isOfficialStatus ? primary : isRejectedStatus ? '#be123c' : '#b45309');
    doc.rect(M - 8, 34, CW + 16, 2).fill(accent);

    // Header: School logo + School details
    let y = 50;
    let textX = M;
    if (logoBuf) {
      try {
        doc.image(logoBuf, M, y, { fit: [58, 58] });
        textX = M + 70;
      } catch {
        textX = M;
      }
    }

    doc.fillColor(primary).font('Helvetica-Bold').fontSize(16).text(pdfSafe(input.schoolName), textX, y + 2, {
      width: CW - (textX - M) - 135,
    });
    let hy = doc.y + 2;
    if (input.schoolMotto) {
      doc.fillColor('#475569').font('Helvetica-Oblique').fontSize(8.5).text(pdfSafe(input.schoolMotto), textX, hy, {
        width: CW - (textX - M) - 135,
      });
      hy = doc.y + 2;
    }
    const contactParts = [input.schoolAddress, input.schoolPhone, input.schoolEmail].filter(Boolean).map(pdfSafe);
    if (contactParts.length > 0) {
      doc.fillColor('#64748b').font('Helvetica').fontSize(7.8).text(contactParts.join('  |  '), textX, hy, {
        width: CW - (textX - M) - 135,
      });
      hy = doc.y + 1;
    }
    if (input.schoolRegistrationInfo) {
      doc.fillColor('#64748b').font('Helvetica').fontSize(7.2).text(pdfSafe(input.schoolRegistrationInfo), textX, hy, {
        width: CW - (textX - M) - 135,
      });
      hy = doc.y + 1;
    }

    // Status pill top-right
    const statusLabel =
      input.paymentStatus === 'refunded'
        ? lang === 'fr' ? 'REMBOURSÉ' : 'REFUNDED'
        : input.paymentStatus === 'reversed'
          ? lang === 'fr' ? 'ANNULÉ' : 'REVERSED'
          : input.paymentStatus === 'rejected'
            ? lang === 'fr' ? 'REJETÉ' : 'REJECTED'
            : input.paymentStatus === 'under_review'
              ? lang === 'fr' ? 'EN REVUE' : 'UNDER REVIEW'
              : !isOfficialStatus
                ? lang === 'fr' ? 'EN ATTENTE' : 'PENDING CHECK'
                : copyNum >= 1
                  ? lang === 'fr' ? `COPIE #${copyNum}` : `COPY #${copyNum}`
                  : lang === 'fr' ? 'OFFICIEL VÉRIFIÉ' : 'VERIFIED OFFICIAL';
    const badgeFill =
      input.paymentStatus === 'approved'
        ? copyNum >= 1 ? '#fef3c7' : '#dcfce7'
        : isOfficialStatus || isRejectedStatus
          ? '#fee2e2'
          : '#fef3c7';
    const badgeText =
      input.paymentStatus === 'approved'
        ? copyNum >= 1 ? '#92400e' : '#166534'
        : isOfficialStatus || isRejectedStatus
          ? '#991b1b'
          : '#92400e';
    doc.roundedRect(PAGE_W - M - 126, y + 2, 126, 22, 4).fill(badgeFill);
    doc.fillColor(badgeText).font('Helvetica-Bold').fontSize(8).text(statusLabel, PAGE_W - M - 126, y + 9, {
      width: 126,
      align: 'center',
    });

    doc.fillColor('#0f172a').font('Courier-Bold').fontSize(9.5).text(pdfSafe(input.receiptNumber), PAGE_W - M - 132, y + 30, {
      width: 132,
      align: 'right',
    });
    doc.fillColor('#64748b').font('Helvetica').fontSize(7.5).text(
      pdfSafe(String(input.paymentDate || '').slice(0, 10)),
      PAGE_W - M - 132,
      y + 44,
      { width: 132, align: 'right' }
    );

    y = Math.max(hy, y + 66) + 10;

    // Title Banner
    const title = isOfficialStatus
      ? input.receiptTitle ||
        (lang === 'fr' ? 'REÇU OFFICIEL DE PAIEMENT DES FRAIS SCOLAIRES' : 'OFFICIAL SCHOOL FEE PAYMENT RECEIPT')
      : isRejectedStatus
        ? lang === 'fr'
          ? 'SOUMISSION REJETÉE — NON VALIDE COMME REÇU OFFICIEL'
          : 'PAYMENT SUBMISSION REJECTED — NOT AN OFFICIAL RECEIPT'
        : lang === 'fr'
          ? 'ACCUSÉ DE RÉCEPTION — EN ATTENTE DE VÉRIFICATION'
          : 'PAYMENT SUBMISSION ACKNOWLEDGEMENT — PENDING VERIFICATION';
    doc.roundedRect(M, y, CW, 28, 4).fill(isOfficialStatus ? primary : isRejectedStatus ? '#be123c' : '#b45309');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10).text(pdfSafe(title), M + 10, y + 9, {
      width: CW - 20,
      align: 'center',
    });
    y += 40;

    // Two-column metadata cards: Student/Payer & Payment Details
    const colW = (CW - 14) / 2;
    const cardH = 98;
    doc.roundedRect(M, y, colW, cardH, 6).fillAndStroke('#f8fafc', '#e2e8f0');
    doc.roundedRect(M + colW + 14, y, colW, cardH, 6).fillAndStroke('#f8fafc', '#e2e8f0');

    const drawMetaRows = (x: number, startY: number, header: string, rows: Array<[string, string]>) => {
      doc.fillColor(primary).font('Helvetica-Bold').fontSize(8).text(header, x + 12, startY + 9);
      doc.moveTo(x + 12, startY + 22).lineTo(x + colW - 12, startY + 22).lineWidth(0.5).strokeColor('#cbd5e1').stroke();
      rows.forEach(([label, val], idx) => {
        const ry = startY + 28 + idx * 16;
        doc.fillColor('#64748b').font('Helvetica').fontSize(7.6).text(pdfSafe(label), x + 12, ry, { width: 78 });
        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8).text(pdfSafe(val || '-'), x + 90, ry, {
          width: colW - 102,
          lineBreak: false,
          ellipsis: true,
        });
      });
    };

    drawMetaRows(M, y, lang === 'fr' ? 'INFORMATIONS ÉLÈVE & PAYEUR' : 'STUDENT & PAYER DETAILS', [
      [lang === 'fr' ? 'Élève' : 'Student', input.studentName],
      [lang === 'fr' ? 'Matricule' : 'Admission #', input.admissionNumber || '-'],
      [lang === 'fr' ? 'Classe' : 'Class', input.classLabel || '-'],
      [lang === 'fr' ? 'Parent / Payeur' : 'Payer', input.payerName || '-'],
    ]);

    drawMetaRows(M + colW + 14, y, lang === 'fr' ? 'DÉTAILS DU PAIEMENT' : 'TRANSACTION DETAILS', [
      [lang === 'fr' ? 'Réf. Trans.' : 'Transaction Ref', input.transactionReference || '-'],
      [lang === 'fr' ? 'Mode' : 'Method', String(input.paymentMethod || '').toUpperCase()],
      [lang === 'fr' ? 'Année / Trim.' : 'Year / Term', [input.academicYear, input.termLabel].filter(Boolean).join(' · ') || '-'],
      [lang === 'fr' ? 'Facture #' : 'Invoice #', input.invoiceNumber || '-'],
    ]);

    y += cardH + 18;

    // Payment Breakdown Table
    doc.rect(M, y, CW, 24).fill('#0f172a');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8);
    doc.text(lang === 'fr' ? 'CATÉGORIE / DESCRIPTION' : 'FEE CATEGORY / DESCRIPTION', M + 12, y + 8, { width: 250 });
    doc.text(lang === 'fr' ? 'SOLDE ANTÉRIEUR' : 'PREV. BALANCE', M + 265, y + 8, { width: 80, align: 'right' });
    doc.text(lang === 'fr' ? 'MONTANT PAYÉ' : 'AMOUNT PAID', M + 350, y + 8, { width: 80, align: 'right' });
    doc.text(lang === 'fr' ? 'RESTE À PAYER' : 'BALANCE DUE', M + 435, y + 8, { width: 70, align: 'right' });
    y += 24;

    doc.rect(M, y, CW, 48).fillAndStroke('#ffffff', '#cbd5e1');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9).text(
      pdfSafe(input.feeCategory || 'School Tuition & Fees'),
      M + 12,
      y + 10,
      { width: 245 }
    );
    if (input.description) {
      doc.fillColor('#64748b').font('Helvetica').fontSize(7.6).text(pdfSafe(input.description), M + 12, y + 25, {
        width: 245,
        ellipsis: true,
        lineBreak: false,
      });
    }
    doc.fillColor('#334155').font('Helvetica').fontSize(8.5).text(
      input.previousBalance !== null && input.previousBalance !== undefined
        ? formatMoneySimple(input.previousBalance, currency)
        : '-',
      M + 265,
      y + 16,
      { width: 80, align: 'right' }
    );
    doc.fillColor('#166534').font('Helvetica-Bold').fontSize(9.5).text(
      formatMoneySimple(input.amountPaid, currency),
      M + 350,
      y + 15,
      { width: 80, align: 'right' }
    );
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.5).text(
      input.remainingBalance !== null && input.remainingBalance !== undefined
        ? formatMoneySimple(input.remainingBalance, currency)
        : '-',
      M + 435,
      y + 16,
      { width: 70, align: 'right' }
    );
    y += 58;

    // Amount in words banner
    doc.roundedRect(M, y, CW, 34, 5).fillAndStroke('#eff6ff', '#bfdbfe');
    doc.fillColor(primary).font('Helvetica-Bold').fontSize(7.8).text(
      lang === 'fr' ? 'SOMME EN LETTRES:' : 'AMOUNT IN WORDS:',
      M + 12,
      y + 12,
      { width: 108 }
    );
    doc.fillColor('#0f172a').font('Helvetica-BoldOblique').fontSize(8.8).text(
      pdfSafe(amountToWords(input.amountPaid, currency, lang)),
      M + 118,
      y + 11,
      { width: CW - 130 }
    );
    y += 48;

    // Summary row: Invoice Total vs Paid
    if (input.invoiceTotal !== undefined && Number(input.invoiceTotal) > 0) {
      doc.fillColor('#475569').font('Helvetica').fontSize(8).text(
        `${lang === 'fr' ? 'Total facture' : 'Total Invoice Amount'}: ${formatMoneySimple(input.invoiceTotal, currency)}`,
        M,
        y
      );
      y += 18;
    }

    // Signatures & Stamp row — ONLY render real uploaded images/names (never invent!)
    y = Math.max(y + 18, 495);
    const sigBoxW = (CW - 118) / 2;

    const drawSignatureBlock = (
      x: number,
      slotLabel: string,
      name?: string,
      titleText?: string,
      sigBuf?: Buffer | null
    ) => {
      doc.roundedRect(x, y, sigBoxW, 118, 6).fillAndStroke('#f8fafc', '#e2e8f0');
      doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(7.5).text(slotLabel, x + 10, y + 9, {
        width: sigBoxW - 20,
        align: 'center',
      });
      if (sigBuf) {
        try {
          doc.image(sigBuf, x + 20, y + 26, { fit: [sigBoxW - 40, 48], align: 'center', valign: 'center' });
        } catch {
          // Leave clean space if corrupt image
        }
      } else {
        doc.fillColor('#94a3b8').font('Helvetica-Oblique').fontSize(7.2).text(
          lang === 'fr' ? '(Signature non téléversée)' : '(No signature image configured)',
          x + 10,
          y + 46,
          { width: sigBoxW - 20, align: 'center' }
        );
      }
      doc.moveTo(x + 18, y + 80).lineTo(x + sigBoxW - 18, y + 80).lineWidth(0.75).strokeColor('#94a3b8').stroke();
      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.5).text(
        pdfSafe(name || '-'),
        x + 10,
        y + 85,
        { width: sigBoxW - 20, align: 'center', ellipsis: true, lineBreak: false }
      );
      if (titleText) {
        doc.fillColor('#64748b').font('Helvetica').fontSize(7.2).text(pdfSafe(titleText), x + 10, y + 99, {
          width: sigBoxW - 20,
          align: 'center',
          ellipsis: true,
          lineBreak: false,
        });
      }
    };

    drawSignatureBlock(
      M,
      lang === 'fr' ? 'L’INTENDANT / ÉCONOME' : 'AUTHORIZED BURSAR',
      input.bursarName,
      input.bursarTitle,
      bursarSigBuf
    );

    drawSignatureBlock(
      M + sigBoxW + 14,
      stampBuf
        ? lang === 'fr' ? 'CACHET OFFICIEL / DIRECTION' : 'OFFICIAL STAMP / PRINCIPAL'
        : lang === 'fr' ? 'LE PRINCIPAL / DIRECTION' : 'PRINCIPAL / HEAD TEACHER',
      input.principalName,
      input.principalTitle,
      principalSigBuf || stampBuf
    );

    // If BOTH Principal signature AND stamp exist, overlay the real stamp delicately in the center-bottom
    if (principalSigBuf && stampBuf) {
      try {
        doc.save();
        doc.opacity(0.82);
        doc.image(stampBuf, M + sigBoxW + 14 + sigBoxW - 64, y + 20, { fit: [54, 54] });
        doc.restore();
      } catch {
        // non-fatal
      }
    }

    // QR Code Verification Box
    const qrX = PAGE_W - M - 94;
    doc.roundedRect(qrX, y, 94, 118, 6).fillAndStroke('#ffffff', '#cbd5e1');
    doc.image(qrBuf, qrX + 9, y + 9, { width: 76, height: 76 });
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(6.8).text(
      lang === 'fr' ? 'SCANNER POUR VÉRIFIER' : 'SCAN TO VERIFY',
      qrX + 4,
      y + 89,
      { width: 86, align: 'center' }
    );
    doc.fillColor(primary).font('Courier-Bold').fontSize(6.1).text(
      pdfSafe(input.verificationCode),
      qrX + 4,
      y + 101,
      { width: 86, align: 'center', ellipsis: true, lineBreak: false }
    );

    y += 136;

    // Footer & Authenticity Note
    const footerMsg =
      input.footerNote ||
      (lang === 'fr'
        ? 'Ce reçu électronique est vérifiable en ligne grâce au code QR ci-dessus. Toute falsification est passible de sanctions.'
        : 'This official payment receipt is digitally verifiable online using the QR code above. Unauthorized alteration renders it void.');
    doc.moveTo(M, y).lineTo(PAGE_W - M, y).lineWidth(0.5).strokeColor('#cbd5e1').stroke();
    doc.fillColor('#475569').font('Helvetica').fontSize(7.5).text(pdfSafe(footerMsg), M, y + 10, {
      width: CW,
      align: 'center',
      lineGap: 2,
    });
    doc.fillColor('#94a3b8').font('Helvetica').fontSize(7).text(
      pdfSafe(
        `${input.schoolName}  |  ${input.receiptNumber}  |  ${
          copyNum >= 1 ? `COPY / REISSUE #${copyNum}` : 'OFFICIAL ORIGINAL'
        }`
      ),
      M,
      PAGE_H - 52,
      { width: CW, align: 'center' }
    );

    doc.end();
  });

  if (buf.length < 100 || buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Generated payment receipt is not a valid PDF document.');
  }
  return buf;
}
