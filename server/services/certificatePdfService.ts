import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { resolveSafeImageBuffer } from './receiptPdfService.ts';

export interface CertificatePdfInput {
  certificateNumber: string;
  verificationCode: string;
  verifyBaseUrl: string;
  schoolName: string;
  schoolMotto?: string;
  schoolAddress?: string;
  schoolLogoUrl?: string | null;
  schoolStampUrl?: string | null;
  studentName: string;
  admissionNumber?: string;
  classLabel?: string;
  academicYear?: string;
  certificateType: string;
  bodyText?: string;
  remarks?: string;
  issueDate: string;
  expiresAt?: string | null;
  status: 'draft' | 'pending_approval' | 'approved' | 'issued' | 'revoked' | string;
  revokeReason?: string | null;
  signatoryName?: string;
  signatoryTitle?: string;
  signatorySignatureUrl?: string | null;
}

const CERT_TYPE_LABELS: Record<string, string> = {
  enrollment: 'CERTIFICATE OF ENROLLMENT',
  attendance: 'CERTIFICATE OF ATTENDANCE',
  academic: 'ATTESTATION OF ACADEMIC STANDING',
  completion: 'CERTIFICATE OF COMPLETION',
  conduct: 'CERTIFICATE OF GOOD CONDUCT',
  custom: 'OFFICIAL SCHOOL ATTESTATION',
};

export async function generateCertificatePdf(input: CertificatePdfInput): Promise<Buffer> {
  const [logoBuf, stampBuf, sigBuf, qrBuf] = await Promise.all([
    resolveSafeImageBuffer(input.schoolLogoUrl),
    resolveSafeImageBuffer(input.schoolStampUrl),
    resolveSafeImageBuffer(input.signatorySignatureUrl),
    QRCode.toBuffer(
      `${input.verifyBaseUrl.replace(/\/$/, '')}/verify?certificate=${encodeURIComponent(input.verificationCode)}`,
      { type: 'png', width: 120, margin: 1, errorCorrectionLevel: 'M' }
    ).catch(() => null),
  ]);

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 36,
      info: {
        Title: `${input.certificateNumber} — ${input.studentName}`,
        Author: input.schoolName,
        Subject: CERT_TYPE_LABELS[input.certificateType] || input.certificateType,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width;
    const H = doc.page.height;

    // Subtle ivory background
    doc.rect(0, 0, W, H).fill('#fcfbf7');

    // Double ceremonial border
    doc.lineWidth(3).strokeColor('#0f2744').rect(22, 22, W - 44, H - 44).stroke();
    doc.lineWidth(1).strokeColor('#c89d3c').rect(30, 30, W - 60, H - 60).stroke();

    // Watermark for Draft / Pending / Revoked
    const st = String(input.status || '').toLowerCase();
    if (st === 'revoked') {
      doc.save();
      doc.translate(W / 2, H / 2).rotate(-24);
      doc.font('Helvetica-Bold').fontSize(78).fillColor('#dc2626').opacity(0.16);
      doc.text('REVOKED', -260, -40, { width: 520, align: 'center' });
      doc.restore();
    } else if (st !== 'issued') {
      doc.save();
      doc.translate(W / 2, H / 2).rotate(-24);
      doc.font('Helvetica-Bold').fontSize(60).fillColor('#475569').opacity(0.13);
      doc.text('DRAFT PREVIEW', -290, -32, { width: 580, align: 'center' });
      doc.restore();
    }

    doc.opacity(1);

    // Header Crest / Logo (only if genuinely uploaded)
    let headerY = 50;
    if (logoBuf) {
      try {
        doc.image(logoBuf, W / 2 - 28, headerY, { fit: [56, 56], align: 'center' });
        headerY += 62;
      } catch {
        // Skip unreadable image silently without inventing a fake logo
      }
    }

    doc.font('Times-Bold').fontSize(22).fillColor('#0f2744').text(input.schoolName.toUpperCase(), 60, headerY, {
      width: W - 120,
      align: 'center',
    });
    headerY = doc.y + 2;

    if (input.schoolMotto) {
      doc.font('Times-Italic').fontSize(11).fillColor('#8a6d29').text(`"${input.schoolMotto}"`, 60, headerY, {
        width: W - 120,
        align: 'center',
      });
      headerY = doc.y + 2;
    }

    if (input.schoolAddress) {
      doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(input.schoolAddress, 60, headerY, {
        width: W - 120,
        align: 'center',
      });
      headerY = doc.y + 6;
    }

    // Gold divider line
    doc.moveTo(140, headerY + 4).lineTo(W - 140, headerY + 4).lineWidth(1.2).strokeColor('#c89d3c').stroke();

    // Certificate Title
    const titleLabel =
      CERT_TYPE_LABELS[input.certificateType] || String(input.certificateType || 'OFFICIAL ATTESTATION').toUpperCase();
    doc.font('Helvetica-Bold').fontSize(19).fillColor('#0f2744').text(titleLabel, 60, headerY + 18, {
      width: W - 120,
      align: 'center',
      characterSpacing: 1.4,
    });

    // Reference & Status metadata strip
    doc.font('Helvetica').fontSize(9).fillColor('#64748b').text(
      `Reference: ${input.certificateNumber}   |   Issue Date: ${input.issueDate}${input.academicYear ? `   |   Academic Year: ${input.academicYear}` : ''}${input.expiresAt ? `   |   Valid Until: ${input.expiresAt}` : ''}`,
      60,
      doc.y + 6,
      { width: W - 120, align: 'center' }
    );

    // Body Statement
    const bodyStart = doc.y + 28;
    doc.font('Times-Roman').fontSize(13).fillColor('#334155').text('This is to officially certify that', 90, bodyStart, {
      width: W - 180,
      align: 'center',
    });

    doc.font('Times-Bold').fontSize(26).fillColor('#0f2744').text(input.studentName, 80, doc.y + 8, {
      width: W - 160,
      align: 'center',
    });

    const studentMeta = [
      input.admissionNumber ? `Matricule / ID: ${input.admissionNumber}` : '',
      input.classLabel ? `Class: ${input.classLabel}` : '',
    ]
      .filter(Boolean)
      .join('   •   ');
    if (studentMeta) {
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#475569').text(studentMeta, 80, doc.y + 4, {
        width: W - 160,
        align: 'center',
      });
    }

    const bodyCopy =
      input.bodyText?.trim() ||
      `is a duly registered student of ${input.schoolName}${input.academicYear ? ` for the ${input.academicYear} academic year` : ''}, and this official attestation is issued upon request for all lawful administrative and academic purposes.`;

    doc.font('Times-Roman').fontSize(12.5).fillColor('#1e293b').text(bodyCopy, 100, doc.y + 18, {
      width: W - 200,
      align: 'center',
      lineGap: 5,
    });

    if (input.remarks?.trim()) {
      doc.font('Times-Italic').fontSize(10.5).fillColor('#475569').text(`Remarks: ${input.remarks.trim()}`, 120, doc.y + 10, {
        width: W - 240,
        align: 'center',
      });
    }

    if (st === 'revoked' && input.revokeReason) {
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#b91c1c').text(
        `REVOCATION NOTICE: ${input.revokeReason}`,
        100,
        doc.y + 12,
        { width: W - 200, align: 'center' }
      );
    }

    // Bottom Signatory, Stamp & QR Row
    const footerY = H - 142;

    // QR Code (Left)
    if (qrBuf) {
      doc.image(qrBuf, 64, footerY, { width: 74, height: 74 });
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f2744').text('VERIFY ONLINE', 52, footerY + 78, {
        width: 98,
        align: 'center',
      });
      doc.font('Courier').fontSize(6.5).fillColor('#64748b').text(input.verificationCode, 44, footerY + 88, {
        width: 114,
        align: 'center',
      });
    }

    // School Stamp (Center — ONLY if real image uploaded)
    if (stampBuf) {
      try {
        doc.image(stampBuf, W / 2 - 44, footerY - 6, { fit: [88, 88], align: 'center' });
      } catch {
        // Never invent a fake stamp
      }
    } else {
      doc.font('Helvetica').fontSize(7.5).fillColor('#94a3b8').text('[No school stamp uploaded]', W / 2 - 70, footerY + 34, {
        width: 140,
        align: 'center',
      });
    }

    // Signatory Block (Right — ONLY real uploaded signature image if present)
    const sigX = W - 280;
    if (sigBuf) {
      try {
        doc.image(sigBuf, sigX + 45, footerY - 8, { fit: [130, 50], align: 'center' });
      } catch {
        // Never invent a fake signature
      }
    }
    doc.moveTo(sigX + 10, footerY + 48).lineTo(sigX + 210, footerY + 48).lineWidth(0.8).strokeColor('#334155').stroke();
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f2744').text(
      input.signatoryName || 'Authorized Signatory',
      sigX,
      footerY + 54,
      { width: 220, align: 'center' }
    );
    doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(
      input.signatoryTitle || 'Principal / Vice Principal',
      sigX,
      footerY + 68,
      { width: 220, align: 'center' }
    );

    doc.end();
  });
}
