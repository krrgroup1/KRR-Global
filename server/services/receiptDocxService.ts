import QRCode from 'qrcode';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { ReceiptPdfInput } from './receiptPdfService.ts';

function fmtMoney(currency: string, amount: number): string {
  return `${currency || 'XAF'} ${Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export async function generatePaymentReceiptDocx(input: ReceiptPdfInput): Promise<Buffer> {
  const isFr = input.language === 'fr';
  const isApproved = input.paymentStatus === 'approved' || input.paymentStatus === 'refunded' || input.paymentStatus === 'reversed';
  const title = isApproved
    ? input.receiptTitle ||
      (isFr ? 'REÇU OFFICIEL DE PAIEMENT DES FRAIS SCOLAIRES' : 'OFFICIAL SCHOOL FEE PAYMENT RECEIPT')
    : isFr
      ? 'ACCUSÉ DE RÉCEPTION — EN ATTENTE DE VÉRIFICATION'
      : 'PAYMENT SUBMISSION ACKNOWLEDGEMENT — PENDING VERIFICATION';

  const qrPng = await QRCode.toBuffer(input.verifyUrl || input.verificationCode || input.receiptNumber, {
    type: 'png',
    width: 140,
    margin: 1,
    color: { dark: '#0f172a', light: '#ffffff' },
  });

  const border = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  const borders = { top: border, bottom: border, left: border, right: border };
  const kvRow = (label: string, value: string, highlight = false) =>
    new TableRow({
      children: [
        new TableCell({
          borders,
          shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
          width: { size: 35, type: WidthType.PERCENTAGE },
          children: [
            new Paragraph({
              children: [new TextRun({ text: label, bold: true, size: 19, color: '334155' })],
              spacing: { before: 50, after: 50 },
            }),
          ],
        }),
        new TableCell({
          borders,
          shading: { type: ShadingType.CLEAR, fill: highlight ? 'ECFDF5' : 'FFFFFF' },
          width: { size: 65, type: WidthType.PERCENTAGE },
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: value || '—',
                  bold: highlight,
                  size: highlight ? 22 : 19,
                  color: highlight ? '065F46' : '0F172A',
                }),
              ],
              spacing: { before: 50, after: 50 },
            }),
          ],
        }),
      ],
    });

  const copyBadge = !isApproved
    ? isFr ? 'NON OFFICIEL (EN ATTENTE)' : 'UNVERIFIED ACKNOWLEDGEMENT'
    : input.copyNumber && input.copyNumber > 0
      ? `${isFr ? 'DUPLICATA' : 'DUPLICATE COPY'} #${input.copyNumber}`
      : isFr ? 'ORIGINAL OFFICIEL' : 'OFFICIAL ORIGINAL';

  const detailsTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      kvRow(isFr ? 'N° Reçu / Réf.' : 'Receipt / Ref #', input.receiptNumber),
      kvRow(isFr ? 'Code de Vérification' : 'Verification Code', input.verificationCode),
      kvRow(isFr ? 'Statut' : 'Status', `${input.paymentStatus.toUpperCase()} (${copyBadge})`),
      kvRow(isFr ? 'Date' : 'Date', String(input.paymentDate || '').slice(0, 16).replace('T', ' ')),
      kvRow(isFr ? 'Élève' : 'Student Name', input.studentName),
      kvRow(isFr ? 'Matricule' : 'Admission Number', input.admissionNumber || '—'),
      kvRow(isFr ? 'Classe' : 'Class', input.classLabel || '—'),
      kvRow(isFr ? 'Année / Trimestre' : 'Academic Year / Term', [input.academicYear, input.termLabel].filter(Boolean).join(' · ') || '—'),
      kvRow(isFr ? 'Payeur' : 'Payer / Guardian', input.payerName || '—'),
      kvRow(isFr ? 'Facture' : 'Invoice #', input.invoiceNumber || '—'),
      kvRow(isFr ? 'Motif / Catégorie' : 'Fee Category', input.feeCategory || 'School Fees'),
      kvRow(isFr ? 'Mode de Paiement' : 'Payment Channel', input.paymentMethod.toUpperCase()),
      kvRow(isFr ? 'Réf. Transaction' : 'Transaction Reference', input.transactionReference || '—'),
      kvRow(isFr ? 'Montant Payé' : 'Amount Paid', fmtMoney(input.currency, input.amountPaid), true),
      ...(input.previousBalance !== null && input.previousBalance !== undefined
        ? [kvRow(isFr ? 'Solde Précédent' : 'Previous Balance', fmtMoney(input.currency, input.previousBalance))]
        : []),
      ...(input.remainingBalance !== null && input.remainingBalance !== undefined
        ? [kvRow(isFr ? 'Reste à Payer' : 'Remaining Balance', fmtMoney(input.currency, input.remainingBalance))]
        : []),
    ],
  });

  const footerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            },
            width: { size: 35, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                children: [
                  new ImageRun({
                    data: qrPng,
                    transformation: { width: 92, height: 92 },
                    type: 'png',
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: isFr ? 'Scannez pour vérifier' : 'Scan to verify',
                    size: 15,
                    color: '64748B',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            },
            width: { size: 32, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({ text: '', spacing: { before: 420 } }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                border: { top: { style: BorderStyle.SINGLE, size: 6, color: '334155', space: 4 } },
                children: [
                  new TextRun({
                    text: input.bursarName || (isFr ? "L'Intendant / Bursar" : 'School Bursar'),
                    bold: true,
                    size: 17,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: input.bursarTitle || 'Bursary', size: 15, color: '64748B' })],
              }),
            ],
          }),
          new TableCell({
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            },
            width: { size: 33, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({ text: '', spacing: { before: 420 } }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                border: { top: { style: BorderStyle.SINGLE, size: 6, color: '334155', space: 4 } },
                children: [
                  new TextRun({
                    text: input.principalName || (isFr ? 'Le Principal / Proviseur' : 'Principal / Head Teacher'),
                    bold: true,
                    size: 17,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: input.principalTitle || 'Administration', size: 15, color: '64748B' })],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.PORTRAIT },
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: input.schoolName.toUpperCase(), bold: true, size: 28, color: '1E3A8A' })],
            spacing: { after: 40 },
          }),
          ...(input.schoolMotto
            ? [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: input.schoolMotto, italics: true, size: 18, color: '475569' })],
                  spacing: { after: 30 },
                }),
              ]
            : []),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: [input.schoolAddress, input.schoolPhone, input.schoolEmail].filter(Boolean).join(' · ') || '',
                size: 16,
                color: '64748B',
              }),
            ],
            spacing: { after: 120 },
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            shading: { type: ShadingType.CLEAR, fill: isApproved ? '1E3A8A' : 'B45309' },
            children: [new TextRun({ text: title, bold: true, size: 22, color: 'FFFFFF' })],
            spacing: { before: 80, after: 180 },
          }),
          detailsTable,
          new Paragraph({ text: '', spacing: { after: 200 } }),
          footerTable,
          ...(input.footerNote
            ? [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: input.footerNote, italics: true, size: 16, color: '64748B' })],
                  spacing: { before: 160 },
                }),
              ]
            : []),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}
