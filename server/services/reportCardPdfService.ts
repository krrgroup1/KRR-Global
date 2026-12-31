import fs from 'fs';
import PDFDocument from 'pdfkit';
import { formatBilingualLabel, type ResolvedDictionary, type SupportedLang } from '../i18n.ts';
import {
  resolveRasterAssetBuffer,
  resolveCoverThemeColors,
  safeHexColor,
  type ResolvedRasterAsset,
} from './reportCardAssetResolver.ts';
import { getReportCardDesignPreset, resolveReportCardDesignVariant } from './reportCardThemeResolver.ts';

export interface ReportCardPdfPayload {
  reportCard: any;
  school: any;
  student: any;
  academicYearName: string;
  periodName: string;
  language: SupportedLang | 'bilingual';
  dict: ResolvedDictionary;
  ministryLabels: {
    enRepublic?: string;
    frRepublic?: string;
    enMotto?: string;
    frMotto?: string;
    enMinistry?: string;
    frMinistry?: string;
    enDelegation?: string;
    frDelegation?: string;
    enSubDelegation?: string;
    frSubDelegation?: string;
  };
  templateSnapshot: any;
  resultsSnapshot: any[];
  attendanceSnapshot: any;
  gradingScaleSnapshot: any;
  competencyRemarksSnapshot: any[];
  commentBankSnapshot: {
    categories: any[];
    comments: any[];
  };
  conductEvaluations: any[];
  selectedCommentIds: string[];
  signaturesApplied: any[];
  assetsSnapshot: {
    logo?: string;
    ministryEmblem?: string;
    schoolStamp?: string;
    campusPhoto?: string;
    labPhoto?: string;
    programmeCards?: any[];
  };
}

const FONT_REGULAR_PATH = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
const FONT_BOLD_PATH = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
const FONT_SERIF_PATH = '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf';
const FONT_SERIF_BOLD_PATH = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf';

function formatIntervalLabel(minMark: number, maxMark: number, minInc: boolean | number, maxInc: boolean | number): string {
  const left = minInc ? '[' : ']';
  const right = maxInc ? ']' : '[';
  return `${left}${minMark} – ${maxMark}${right}`;
}

export async function generateReportCardPdfBuffer(payload: ReportCardPdfPayload): Promise<Buffer> {
  const schoolId = payload.school?.id || payload.reportCard?.schoolId || payload.reportCard?.school_id;
  const coverCfg = payload.templateSnapshot?.coverConfig || {};
  const backCfg = payload.templateSnapshot?.backCoverConfig || {};

  // Pre-resolve all real raster images asynchronously before PDFKit sync drawing
  const rawLogoSrc = coverCfg?.logo?.url || payload.assetsSnapshot?.logo || payload.school?.logo_url || '';
  const rawEmblemSrc = payload.assetsSnapshot?.ministryEmblem || '';
  const [logoAsset, emblemAsset, stampAsset, campusAsset, labAsset] = await Promise.all([
    resolveRasterAssetBuffer(rawLogoSrc, schoolId),
    resolveRasterAssetBuffer(rawEmblemSrc, schoolId),
    resolveRasterAssetBuffer(payload.assetsSnapshot?.schoolStamp, schoolId),
    resolveRasterAssetBuffer(payload.assetsSnapshot?.campusPhoto, schoolId),
    resolveRasterAssetBuffer(payload.assetsSnapshot?.labPhoto, schoolId),
  ]);

  const sigAssetsMap = new Map<number, ResolvedRasterAsset>();
  const sigsList = Array.isArray(payload.signaturesApplied) ? payload.signaturesApplied : [];
  await Promise.all(
    sigsList.map(async (sig, idx) => {
      const resolved = await resolveRasterAssetBuffer(sig?.signatureDataUrl, schoolId);
      if (resolved) sigAssetsMap.set(idx, resolved);
    })
  );

  // Resolve Back Cover dynamic multi-slot photos (strictly real tenant-provided photos)
  const backPhotoSlots: Array<{ asset: ResolvedRasterAsset; caption: string }> = [];
  if (Array.isArray(backCfg?.photos) && backCfg.photos.length > 0) {
    const resolvedBack = await Promise.all(
      backCfg.photos.slice(0, 4).map(async (p: any) => {
        const asset = await resolveRasterAssetBuffer(p?.url, schoolId);
        if (!asset) return null;
        const caption =
          payload.language === 'fr'
            ? p.captionFr || p.captionEn || p.slotType || ''
            : p.captionEn || p.captionFr || p.slotType || '';
        return { asset, caption };
      })
    );
    for (const item of resolvedBack) {
      if (item) backPhotoSlots.push(item);
    }
  } else {
    if (campusAsset) backPhotoSlots.push({ asset: campusAsset, caption: formatBilingualLabel(payload.dict, 'rc.campus_showcase', payload.language || 'bilingual') });
    if (labAsset) backPhotoSlots.push({ asset: labAsset, caption: formatBilingualLabel(payload.dict, 'rc.lab_showcase', payload.language || 'bilingual') });
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 34,
      bufferPages: true,
      info: {
        Title: `${payload.reportCard.studentName} - Report Card (${payload.reportCard.verificationCode})`,
        Author: payload.school?.name || 'KRR Global School Management System',
        Subject: `Official Academic Report Card - ${payload.periodName} (${payload.academicYearName})`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const hasDejaVu = fs.existsSync(FONT_REGULAR_PATH) && fs.existsSync(FONT_BOLD_PATH);
    if (hasDejaVu) {
      doc.registerFont('Sans', FONT_REGULAR_PATH);
      doc.registerFont('SansBold', FONT_BOLD_PATH);
      doc.registerFont('Serif', fs.existsSync(FONT_SERIF_PATH) ? FONT_SERIF_PATH : FONT_REGULAR_PATH);
      doc.registerFont('SerifBold', fs.existsSync(FONT_SERIF_BOLD_PATH) ? FONT_SERIF_BOLD_PATH : FONT_BOLD_PATH);
    }

    const F_REG = hasDejaVu ? 'Sans' : 'Helvetica';
    const F_BOLD = hasDejaVu ? 'SansBold' : 'Helvetica-Bold';
    const F_SERIF_B = hasDejaVu ? 'SerifBold' : 'Times-Bold';

    const resolvedVariant = resolveReportCardDesignVariant({
      explicitVariant: payload.templateSnapshot?.designVariant,
      educationLevelCode: payload.templateSnapshot?.educationLevelCode || payload.student?.education_level_code,
      tradeName: payload.student?.trade_name,
      programmeName: payload.student?.programme_name,
      academicSectionName: payload.student?.academic_section_name,
      sectionName: payload.reportCard?.sectionName,
      classLevelName: payload.reportCard?.classLevelName,
    });
    const preset = getReportCardDesignPreset(resolvedVariant);
    const primary = safeHexColor(payload.templateSnapshot?.primaryColor || preset.primaryColor, preset.primaryColor);
    const accent = safeHexColor(payload.templateSnapshot?.accentColor || preset.accentColor, preset.accentColor);
    const lang = payload.language || 'bilingual';
    const lbl = (key: string) => formatBilingualLabel(payload.dict, key, lang);

    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const margin = 34;
    const contentW = pageWidth - margin * 2;

    const includedPages: string[] = Array.isArray(payload.templateSnapshot?.includedPages) && payload.templateSnapshot.includedPages.length > 0
      ? payload.templateSnapshot.includedPages
      : [
          'front_cover',
          'academic_evaluation',
          'grading_reference',
          'teacher_comments_bank',
          'conduct_and_signatures',
          'back_cover',
        ];

    const rawOrder: string[] = Array.isArray(payload.templateSnapshot?.pageOrder) && payload.templateSnapshot.pageOrder.length > 0
      ? payload.templateSnapshot.pageOrder
      : includedPages;
    const orderedPages = rawOrder.filter((p) => includedPages.includes(p));

    const drawPageChrome = (pageTitle: string, isCover = false, coverBorderColor?: string, coverBorderWidth?: number, coverBg?: string) => {
      const effectiveBg = isCover ? (coverBg && coverBg.toLowerCase() !== '#ffffff' ? coverBg : preset.surfaceBg) : (preset.isGoldenTheme ? '#fffdf7' : '#ffffff');
      if (effectiveBg.toLowerCase() !== '#ffffff') {
        doc.rect(0, 0, pageWidth, pageHeight).fill(effectiveBg);
      }
      const outerStroke = coverBorderColor || (preset.isGoldenTheme ? '#b45309' : isCover ? primary : preset.borderColor);
      doc.rect(margin - 8, margin - 8, contentW + 16, pageHeight - (margin - 8) * 2)
        .lineWidth(isCover ? Math.min(6, Math.max(1.2, Number(coverBorderWidth || (preset.isGoldenTheme ? 2.5 : 1.5)))) : preset.isGoldenTheme ? 1.5 : 0.8)
        .strokeColor(outerStroke)
        .stroke();
      if (preset.isGoldenTheme) {
        doc.rect(margin - 4, margin - 4, contentW + 8, pageHeight - (margin - 4) * 2)
          .lineWidth(0.7)
          .strokeColor('#d97706')
          .stroke();
      }

      if (!isCover) {
        doc.rect(margin, margin, contentW, 24).fill(primary);
        doc.font(F_BOLD).fontSize(9).fillColor('#ffffff')
          .text(`${pageTitle}  ·  ${preset.badgeEn}`, margin + 8, margin + 7, { width: contentW - 150, ellipsis: true });
        doc.font(F_REG).fontSize(8).fillColor('#fef3c7')
          .text(`${payload.reportCard.verificationCode}`, margin + contentW - 140, margin + 8, { width: 132, align: 'right' });
      }
    };

    const drawFrontCover = () => {
      const theme = resolveCoverThemeColors(coverCfg, primary, accent);
      drawPageChrome('', true, theme.border, coverCfg?.borderWidthPt || 1.5, theme.bg);
      const yStart = margin + 4;
      const colW = (contentW - 20) / 3;
      const ml = payload.ministryLabels || {};
      const showMinistry = coverCfg?.showMinistryHeader !== false;

      if (showMinistry) {
        doc.font(F_BOLD).fontSize(7.5).fillColor(theme.text)
          .text(ml.enRepublic || 'REPUBLIC OF CAMEROON', margin, yStart, { width: colW, align: 'center' });
        doc.font(F_REG).fontSize(6.8).fillColor(theme.mutedText)
          .text(ml.enMotto || 'Peace - Work - Fatherland', margin, yStart + 10, { width: colW, align: 'center' })
          .text(preset.ministryEn || ml.enMinistry || 'MINISTRY OF SECONDARY EDUCATION', margin, yStart + 20, { width: colW, align: 'center' })
          .text(ml.enDelegation || 'REGIONAL DELEGATION', margin, yStart + 36, { width: colW, align: 'center' });

        const rightX = margin + (colW + 10) * 2;
        doc.font(F_BOLD).fontSize(7.5).fillColor(theme.text)
          .text(ml.frRepublic || 'RÉPUBLIQUE DU CAMEROUN', rightX, yStart, { width: colW, align: 'center' });
        doc.font(F_REG).fontSize(6.8).fillColor(theme.mutedText)
          .text(ml.frMotto || 'Paix - Travail - Patrie', rightX, yStart + 10, { width: colW, align: 'center' })
          .text(preset.ministryFr || ml.frMinistry || 'MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES', rightX, yStart + 20, { width: colW, align: 'center' })
          .text(ml.frDelegation || 'DÉLÉGATION RÉGIONALE', rightX, yStart + 36, { width: colW, align: 'center' });
      }

      // Configurable Logo / Emblem placement & dimensions
      const showLogo = payload.templateSnapshot?.showLogo !== false;
      const centerX = margin + colW + 10;
      const mmToPt = 2.83465;
      const logoW = coverCfg?.logo?.widthMm ? Math.min(180, Math.max(24, Number(coverCfg.logo.widthMm) * mmToPt)) : 44;
      const logoH = coverCfg?.logo?.heightMm ? Math.min(140, Math.max(24, Number(coverCfg.logo.heightMm) * mmToPt)) : 44;
      const hasCustomLogoPos = typeof coverCfg?.logo?.xPct === 'number' && typeof coverCfg?.logo?.yPct === 'number';
      const logoX = hasCustomLogoPos
        ? margin + (Math.max(0, Math.min(85, Number(coverCfg.logo.xPct))) / 100) * contentW
        : coverCfg?.logo?.alignment === 'left'
          ? margin + 4
          : coverCfg?.logo?.alignment === 'right'
            ? margin + contentW - logoW - 4
            : centerX + (colW - logoW) / 2;
      const logoY = hasCustomLogoPos
        ? margin + (Math.max(0, Math.min(40, Number(coverCfg.logo.yPct))) / 100) * (pageHeight - margin * 2)
        : yStart;

      const primaryGraphic = emblemAsset || logoAsset;
      if (showLogo && primaryGraphic) {
        try {
          doc.image(primaryGraphic.buffer, logoX, logoY, { fit: [logoW, logoH], align: 'center' });
        } catch {
          doc.circle(centerX + colW / 2, yStart + 22, 20).lineWidth(1.2).strokeColor(theme.border).stroke();
        }
      } else if (showLogo) {
        doc.circle(centerX + colW / 2, yStart + 22, 20).lineWidth(1.2).strokeColor(theme.border).stroke();
        doc.font(F_SERIF_B).fontSize(10).fillColor(theme.isDark ? theme.text : primary)
          .text(payload.school?.shortName || 'KRR', centerX, yStart + 16, { width: colW, align: 'center' });
      }

      // School Identity Block
      let y = Math.max(yStart + 58, hasCustomLogoPos ? logoY + Math.min(logoH, 74) + 8 : yStart + 58);
      doc.moveTo(margin, y).lineTo(margin + contentW, y).lineWidth(1).strokeColor(theme.border).stroke();
      y += 10;
      const titleFontSize = Math.min(20, Math.max(12, Number(coverCfg?.blocks?.titleFontSize || 16)));
      const align = coverCfg?.headerAlignment === 'left' || coverCfg?.headerAlignment === 'right' ? coverCfg.headerAlignment : 'center';
      doc.font(F_SERIF_B).fontSize(titleFontSize).fillColor(theme.isDark ? theme.text : primary)
        .text((payload.school?.name || 'INSTITUTION').toUpperCase(), margin, y, { width: contentW, align });
      y += titleFontSize + 6;
      if (payload.school?.motto && payload.templateSnapshot?.showMotto !== false) {
        doc.font(F_REG).fontSize(9).fillColor(theme.mutedText)
          .text(`"${payload.school.motto}"`, margin, y, { width: contentW, align });
        y += 14;
      }
      doc.font(F_REG).fontSize(8).fillColor(theme.mutedText)
        .text(
          [payload.school?.phone, payload.school?.email, payload.school?.website].filter(Boolean).join('   |   '),
          margin,
          y,
          { width: contentW, align }
        );

      // Report Card Banner
      y += 22;
      const bannerTitle = coverCfg?.headlineTitle || lbl('rc.report_card_title');
      const bannerSub = coverCfg?.subtitle || lbl('rc.official_transcript_sub');
      doc.rect(margin, y, contentW, 46).fill(theme.isDark ? theme.panelBg : primary);
      doc.font(F_SERIF_B).fontSize(14).fillColor('#ffffff')
        .text(String(bannerTitle).toUpperCase(), margin + 10, y + 8, { width: contentW - 20, align: 'center' });
      doc.font(F_REG).fontSize(8.5).fillColor('#e2e8f0')
        .text(String(bannerSub), margin + 10, y + 28, { width: contentW - 20, align: 'center' });

      // Circular Class Badge + Academic Term Box
      y += 62;
      const badgeCx = margin + contentW / 2;
      doc.circle(badgeCx, y + 34, 34).lineWidth(2).fillAndStroke(theme.panelBg, theme.border);
      doc.font(F_BOLD).fontSize(10.5).fillColor(theme.isDark ? theme.text : primary)
        .text(payload.reportCard.classLevelName || 'CLASS', badgeCx - 32, y + 22, { width: 64, align: 'center' });
      doc.font(F_REG).fontSize(7.2).fillColor(theme.mutedText)
        .text(payload.reportCard.sectionName || '', badgeCx - 32, y + 38, { width: 64, align: 'center', ellipsis: true });

      y += 80;
      doc.rect(margin, y, contentW, 28).fillAndStroke(theme.panelBg, theme.panelBorder);
      doc.font(F_BOLD).fontSize(9).fillColor(theme.accentPanelText)
        .text(`${lbl('rc.academic_year')}: ${payload.academicYearName}     |     ${lbl('rc.period')}: ${payload.periodName}`, margin + 8, y + 9, {
          width: contentW - 16,
          align: 'center',
        });

      // Student Identity & Guardian Block
      y += 38;
      doc.rect(margin, y, contentW, 22).fill(theme.isDark ? theme.border : accent);
      doc.font(F_BOLD).fontSize(9).fillColor('#ffffff')
        .text(lbl('rc.student_identity').toUpperCase(), margin + 10, y + 6, { width: contentW - 20 });

      y += 22;
      const infoRows: Array<[string, string, string, string]> = [
        [lbl('rc.full_name'), payload.reportCard.studentName || '-', lbl('rc.matricule'), payload.student?.unique_identifier || payload.reportCard.admissionNumber || '-'],
        [lbl('rc.dob'), payload.student?.date_of_birth || '-', lbl('rc.pob'), payload.student?.place_of_birth || '-'],
        [lbl('rc.gender'), payload.student?.gender || '-', lbl('rc.repeater'), payload.student?.is_repeater ? lbl('rc.yes') : lbl('rc.no')],
        [lbl('rc.class_level'), payload.reportCard.classLevelName || '-', lbl('rc.section_stream'), payload.student?.trade_name || payload.student?.programme_name || payload.reportCard.sectionName || '-'],
        [lbl('rc.parent_guardian'), payload.student?.guardian_name || '-', lbl('rc.parent_contact'), payload.student?.guardian_phone || payload.student?.guardian_email || '-'],
      ];

      const rowH = 30;
      const halfW = contentW / 2;
      infoRows.forEach((row, idx) => {
        const ry = y + idx * rowH;
        const bg = theme.isDark ? (idx % 2 === 0 ? theme.panelBg : theme.bg) : (idx % 2 === 0 ? '#ffffff' : '#f8fafc');
        doc.rect(margin, ry, contentW, rowH).fillAndStroke(bg, theme.panelBorder);
        doc.moveTo(margin + halfW, ry).lineTo(margin + halfW, ry + rowH).strokeColor(theme.panelBorder).stroke();

        doc.font(F_REG).fontSize(7).fillColor(theme.mutedText).text(row[0], margin + 8, ry + 4, { width: halfW - 14, ellipsis: true });
        doc.font(F_BOLD).fontSize(9).fillColor(theme.text).text(row[1], margin + 8, ry + 14, { width: halfW - 14, ellipsis: true });

        doc.font(F_REG).fontSize(7).fillColor(theme.mutedText).text(row[2], margin + halfW + 8, ry + 4, { width: halfW - 14, ellipsis: true });
        doc.font(F_BOLD).fontSize(9).fillColor(theme.text).text(row[3], margin + halfW + 8, ry + 14, { width: halfW - 14, ellipsis: true });
      });

      // Summary Snapshot Box & Verification Footer
      const footY = pageHeight - margin - 82;
      doc.rect(margin, footY, contentW, 56).fillAndStroke(theme.panelBg, theme.border);
      const scaleMax = payload.gradingScaleSnapshot?.maxMark || 20;
      doc.font(F_BOLD).fontSize(9).fillColor(theme.isDark ? theme.text : primary)
        .text(`${lbl('rc.weighted_average')}: ${Number(payload.reportCard.weightedAverage || 0).toFixed(2)} / ${scaleMax}`, margin + 12, footY + 10);
      doc.font(F_BOLD).fontSize(9).fillColor(theme.text)
        .text(`${lbl('rc.class_position')}: ${payload.reportCard.classPositionLabel || 'N/A'}`, margin + 12, footY + 25);
      doc.font(F_BOLD).fontSize(9).fillColor(theme.isDark ? '#6ee7b7' : '#047857')
        .text(`${lbl('rc.promotion_decision')}: ${payload.reportCard.promotionDecision || 'Pending'}`, margin + 12, footY + 40);

      doc.font(F_REG).fontSize(7.5).fillColor(theme.mutedText)
        .text(`${lbl('rc.verify_authenticity')}: ${payload.reportCard.verificationCode}`, margin + contentW - 220, footY + 16, { width: 208, align: 'right' })
        .text(`v${payload.reportCard.version || 1} | Status: ${String(payload.reportCard.workflowStatus || 'draft').toUpperCase()}`, margin + contentW - 220, footY + 30, { width: 208, align: 'right' });
    };

    const drawAcademicPage = () => {
      drawPageChrome(lbl('rc.academic_eval_title').toUpperCase());
      let y = margin + 34;

      doc.rect(margin, y, contentW, 24).fillAndStroke('#f8fafc', '#cbd5e1');
      doc.font(F_BOLD).fontSize(8.5).fillColor(accent)
        .text(`${payload.reportCard.studentName} (${payload.reportCard.admissionNumber})  |  ${payload.reportCard.classLevelName} - ${payload.reportCard.sectionName}`, margin + 8, y + 7, { width: contentW - 16, ellipsis: true });
      y += 32;

      const isNurseryQualitative = resolvedVariant === 'nursery' || (payload.resultsSnapshot || []).some((r: any) => Boolean(r.isQualitative));
      const scaleMax = Number(payload.gradingScaleSnapshot?.maxMark || 20);
      const cols = isNurseryQualitative
        ? [
            { label: lbl('rc.col_code'), w: 48, align: 'left' as const },
            { label: lang === 'fr' ? "Domaine d'apprentissage" : 'Learning Area', w: 195, align: 'left' as const },
            { label: lang === 'fr' ? 'Code' : 'Code', w: 48, align: 'center' as const },
            { label: lang === 'fr' ? 'Niveau de maîtrise' : 'Developmental Level', w: 105, align: 'center' as const },
            { label: lbl('rc.col_remarks'), w: contentW - 396, align: 'left' as const },
          ]
        : [
            { label: lbl('rc.col_code'), w: 42, align: 'left' as const },
            { label: lbl('rc.col_subject'), w: 140, align: 'left' as const },
            { label: lbl('rc.col_coeff'), w: 28, align: 'center' as const },
            { label: lbl('rc.col_ca'), w: 34, align: 'right' as const },
            { label: lbl('rc.col_exam'), w: 34, align: 'right' as const },
            { label: `${lbl('rc.col_mark')}/${scaleMax}`, w: 42, align: 'right' as const },
            { label: '%', w: 32, align: 'right' as const },
            { label: lbl('rc.col_grade'), w: 32, align: 'center' as const },
            { label: lbl('rc.col_competency'), w: 50, align: 'center' as const },
            { label: lbl('rc.col_remarks'), w: contentW - 434, align: 'left' as const },
          ];

      doc.rect(margin, y, contentW, 22).fill(preset.tableHeaderBg);
      let cx = margin;
      for (const c of cols) {
        doc.font(F_BOLD).fontSize(6.6).fillColor('#ffffff')
          .text(c.label, cx + 3, y + 6, { width: c.w - 6, align: c.align, ellipsis: true });
        cx += c.w;
      }
      y += 22;

      let totalCoeff = 0;
      let totalWeighted = 0;

      const rows = payload.resultsSnapshot || [];
      if (rows.length === 0) {
        doc.rect(margin, y, contentW, 30).stroke('#cbd5e1');
        doc.font(F_REG).fontSize(8.5).fillColor('#64748b')
          .text(isNurseryQualitative ? 'No developmental observations recorded for this period.' : 'No subject marks recorded for this academic period.', margin + 10, y + 10);
        y += 30;
      } else {
        rows.forEach((r: any, idx: number) => {
          if (y > pageHeight - 130) {
            doc.addPage();
            drawPageChrome(`${lbl('rc.academic_eval_title').toUpperCase()} (Cont.)`);
            y = margin + 36;
          }
          const rowH = 22;
          doc.rect(margin, y, contentW, rowH).fillAndStroke(idx % 2 === 0 ? '#ffffff' : preset.tableStripeBg, '#e2e8f0');

          let vals: string[];
          if (isNurseryQualitative) {
            vals = [
              r.subjectCode || 'DEV',
              r.subjectName || '-',
              r.scaleCode || r.gradeLetter || '-',
              r.scaleLabel || r.competencyRemark || '-',
              r.remarks || '-',
            ];
          } else {
            const coeff = Number(r.coefficient || 1);
            const rawMax = Number(r.maxScore || 100);
            const totalScore = Number(r.totalScore || 0);
            const normMark = scaleMax > 0 && rawMax > 0 ? Math.round(((totalScore / rawMax) * scaleMax) * 100) / 100 : totalScore;
            const pct = rawMax > 0 ? Math.round(((totalScore / rawMax) * 100) * 10) / 10 : totalScore;
            totalCoeff += coeff;
            totalWeighted += normMark * coeff;
            vals = [
              r.subjectCode || '-',
              r.subjectName || '-',
              String(coeff),
              r.caScore != null ? String(r.caScore) : '-',
              r.examScore != null ? String(r.examScore) : '-',
              normMark.toFixed(2),
              `${pct.toFixed(0)}%`,
              r.gradeLetter || '-',
              r.competencyRemark || '-',
              r.remarks || '-',
            ];
          }

          let vx = margin;
          cols.forEach((c, cIdx) => {
            doc.font(cIdx === 1 || (!isNurseryQualitative && cIdx === 7) || (isNurseryQualitative && cIdx === 2) ? F_BOLD : F_REG).fontSize(7.1).fillColor(accent)
              .text(vals[cIdx], vx + 3, y + 6, { width: c.w - 6, align: c.align, ellipsis: true });
            vx += c.w;
          });
          y += rowH;
        });
      }

      y += 16;
      doc.rect(margin, y, contentW, 56).fillAndStroke(preset.panelBg, primary);
      doc.font(F_BOLD).fontSize(9.5).fillColor(primary)
        .text(lbl('rc.summary_totals').toUpperCase(), margin + 10, y + 8);
      if (isNurseryQualitative) {
        doc.font(F_REG).fontSize(8.5).fillColor(accent)
          .text(`${lang === 'fr' ? "Domaines évalués" : 'Learning Areas Assessed'}: ${rows.length}    |    ${lang === 'fr' ? 'Évaluation qualitative' : 'Qualitative Developmental Progress'}`, margin + 10, y + 24);
      } else {
        const calcAvg = totalCoeff > 0 ? totalWeighted / totalCoeff : Number(payload.reportCard.weightedAverage || 0);
        doc.font(F_REG).fontSize(8.5).fillColor(accent)
          .text(`${lbl('rc.total_coeff')}: ${totalCoeff}    |    ${lbl('rc.weighted_average')}: ${calcAvg.toFixed(2)} / ${scaleMax}    |    ${lbl('rc.class_position')}: ${payload.reportCard.classPositionLabel || 'N/A'}`, margin + 10, y + 24);
      }
      doc.font(F_BOLD).fontSize(9).fillColor(preset.isGoldenTheme ? '#92400e' : '#047857')
        .text(`${lbl('rc.promotion_decision')}: ${payload.reportCard.promotionDecision || 'Pending'}${payload.reportCard.nextClassName ? ` -> ${payload.reportCard.nextClassName}` : ''}`, margin + 10, y + 39);
    };

    const drawGradingReferencePage = () => {
      drawPageChrome(lbl('rc.grading_ref_title').toUpperCase());
      let y = margin + 36;

      const bands: any[] = payload.gradingScaleSnapshot?.bands || [];
      const comps: any[] = payload.competencyRemarksSnapshot || payload.gradingScaleSnapshot?.competencyRemarks || [];
      const levels: any[] = payload.gradingScaleSnapshot?.performanceLevels || [];
      const scaleMax = Number(payload.gradingScaleSnapshot?.maxMark || 20);

      doc.font(F_BOLD).fontSize(9.5).fillColor(primary)
        .text(`${payload.gradingScaleSnapshot?.name || 'Official Grading Scale'} (0 – ${scaleMax})`, margin, y);
      y += 16;

      const bCols = [
        { label: lbl('rc.mark_interval'), w: 92 },
        { label: lbl('rc.percentage_interval'), w: 80 },
        { label: lbl('rc.col_grade'), w: 46 },
        { label: 'GPA', w: 40 },
        { label: 'EN Remark', w: 92 },
        { label: 'Appréciation FR', w: 95 },
        { label: 'Level', w: contentW - 445 },
      ];
      doc.rect(margin, y, contentW, 20).fill('#0f172a');
      let bx = margin;
      for (const c of bCols) {
        doc.font(F_BOLD).fontSize(7).fillColor('#ffffff').text(c.label, bx + 4, y + 6, { width: c.w - 8, ellipsis: true });
        bx += c.w;
      }
      y += 20;

      bands.forEach((b, idx) => {
        const minPct = Math.round((Number(b.minMark) / scaleMax) * 100);
        const maxPct = Math.round((Number(b.maxMark) / scaleMax) * 100);
        doc.rect(margin, y, contentW, 19).fillAndStroke(idx % 2 === 0 ? '#ffffff' : '#f8fafc', '#e2e8f0');
        const vals = [
          formatIntervalLabel(b.minMark, b.maxMark, b.minInclusive, b.maxInclusive),
          formatIntervalLabel(minPct, maxPct, b.minInclusive, b.maxInclusive).replace(']', '%]').replace('[', '['),
          b.gradeLetter,
          Number(b.gpaPoint || 0).toFixed(2),
          b.enRemark,
          b.frRemark,
          b.performanceLevel || '-',
        ];
        let x = margin;
        bCols.forEach((c, cIdx) => {
          doc.font(cIdx === 2 ? F_BOLD : F_REG).fontSize(7.5).fillColor(accent)
            .text(vals[cIdx], x + 4, y + 5, { width: c.w - 8, ellipsis: true });
          x += c.w;
        });
        y += 19;
      });

      y += 16;
      doc.font(F_BOLD).fontSize(9.5).fillColor(primary).text(lbl('rc.competency_scale_title').toUpperCase(), margin, y);
      y += 14;
      comps.forEach((c, idx) => {
        doc.rect(margin, y, contentW, 19).fillAndStroke(idx % 2 === 0 ? '#ffffff' : '#f8fafc', '#e2e8f0');
        doc.font(F_BOLD).fontSize(7.5).fillColor(primary).text(c.code, margin + 6, y + 5, { width: 70 });
        doc.font(F_REG).fontSize(7.5).fillColor(accent)
          .text(`${formatIntervalLabel(c.minMark, c.maxMark, c.minInclusive, c.maxInclusive)}  |  ${c.enLabel} / ${c.frLabel}`, margin + 80, y + 5, { width: contentW - 88, ellipsis: true });
        y += 19;
      });

      y += 16;
      doc.font(F_BOLD).fontSize(9.5).fillColor(primary).text(lbl('rc.performance_levels_title').toUpperCase(), margin, y);
      y += 14;
      levels.forEach((lvlRow) => {
        if (y > pageHeight - 90) {
          doc.addPage();
          drawPageChrome(lbl('rc.grading_ref_title').toUpperCase());
          y = margin + 36;
        }
        doc.rect(margin, y, contentW, 44).fillAndStroke('#f8fafc', '#cbd5e1');
        const title = lang === 'fr' ? lvlRow.frTitle : lang === 'en' ? lvlRow.enTitle : `${lvlRow.enTitle} / ${lvlRow.frTitle}`;
        const desc = lang === 'fr' ? lvlRow.frDescription : lang === 'en' ? lvlRow.enDescription : `${lvlRow.enDescription} (${lvlRow.frDescription})`;
        doc.font(F_BOLD).fontSize(8).fillColor(primary).text(title, margin + 8, y + 5, { width: contentW - 16 });
        doc.font(F_REG).fontSize(7.2).fillColor('#334155').text(desc, margin + 8, y + 17, { width: contentW - 16, height: 24 });
        y += 48;
      });
    };

    const drawCommentsBankPage = () => {
      drawPageChrome(lbl('rc.comment_bank_title').toUpperCase());
      const y = margin + 36;
      const cats: any[] = payload.commentBankSnapshot?.categories || [];
      const comments: any[] = payload.commentBankSnapshot?.comments || [];
      const selected = new Set(payload.selectedCommentIds || []);

      const halfW = (contentW - 10) / 2;
      cats.forEach((cat, idx) => {
        const col = idx % 2;
        const rowGroup = Math.floor(idx / 2);
        const boxX = margin + col * (halfW + 10);
        const boxY = y + rowGroup * 305;

        const catTitle = lang === 'fr' ? cat.fr_name || cat.frName : lang === 'en' ? cat.en_name || cat.enName : `${cat.en_name || cat.enName} / ${cat.fr_name || cat.frName}`;
        doc.rect(boxX, boxY, halfW, 20).fill(primary);
        doc.font(F_BOLD).fontSize(7.5).fillColor('#ffffff').text(catTitle, boxX + 6, boxY + 6, { width: halfW - 12 });

        const list = comments.filter((c) => c.category_id === cat.id || c.categoryId === cat.id);
        let iy = boxY + 20;
        list.slice(0, 6).forEach((item, i2) => {
          const isSel = selected.has(item.id) || selected.has(item.code);
          const itemH = 44;
          doc.rect(boxX, iy, halfW, itemH).fillAndStroke(isSel ? '#eff6ff' : i2 % 2 === 0 ? '#ffffff' : '#f8fafc', isSel ? primary : '#e2e8f0');
          doc.font(F_BOLD).fontSize(7.2).fillColor(isSel ? primary : accent)
            .text(`${isSel ? '[X] ' : '[ ] '}${item.code}`, boxX + 5, iy + 4, { width: halfW - 10 });
          const textBody = lang === 'fr' ? item.fr_text || item.frText : lang === 'en' ? item.en_text || item.enText : `${item.en_text || item.enText} | ${item.fr_text || item.frText}`;
          doc.font(F_REG).fontSize(6.8).fillColor('#334155')
            .text(textBody, boxX + 5, iy + 15, { width: halfW - 10, height: 26 });
          iy += itemH;
        });
      });

      const noteY = pageHeight - margin - 42;
      doc.rect(margin, noteY, contentW, 28).fillAndStroke('#f1f5f9', '#cbd5e1');
      doc.font(F_BOLD).fontSize(7.5).fillColor(accent).text(lbl('rc.comment_bank_note'), margin + 8, noteY + 9, { width: contentW - 16 });
    };

    const drawConductAndSignaturesPage = () => {
      drawPageChrome(lbl('rc.conduct_eval_title').toUpperCase());
      let y = margin + 36;

      const att = payload.attendanceSnapshot || {};
      doc.rect(margin, y, contentW, 44).fillAndStroke('#f8fafc', '#cbd5e1');
      doc.font(F_BOLD).fontSize(8.5).fillColor(primary).text(lbl('rc.attendance_summary').toUpperCase(), margin + 8, y + 6);
      doc.font(F_REG).fontSize(8.5).fillColor(accent)
        .text(
          `${lbl('rc.present')}: ${att.present ?? 0}    |    ${lbl('rc.late')}: ${att.late ?? 0}    |    ${lbl('rc.absent')}: ${att.absent ?? 0}    |    ${lbl('rc.attendance_rate')}: ${att.attendanceRate ?? 100}%`,
          margin + 8,
          y + 22
        );
      y += 56;

      const evals = payload.conductEvaluations || [];
      doc.font(F_BOLD).fontSize(9).fillColor(primary).text(lbl('rc.conduct_eval_title').toUpperCase(), margin, y);
      y += 14;
      evals.forEach((ev, idx) => {
        doc.rect(margin, y, contentW, 20).fillAndStroke(idx % 2 === 0 ? '#ffffff' : '#f8fafc', '#e2e8f0');
        const label = lang === 'fr' ? ev.frLabel || ev.label : lang === 'en' ? ev.enLabel || ev.label : `${ev.enLabel || ev.label} / ${ev.frLabel || ''}`;
        doc.font(F_REG).fontSize(8).fillColor(accent).text(label, margin + 8, y + 5, { width: contentW - 120, ellipsis: true });
        doc.font(F_BOLD).fontSize(8.5).fillColor(primary).text(`${ev.rating ?? '-'} / ${ev.maxRating ?? 5}`, margin + contentW - 100, y + 5, { width: 90, align: 'right' });
        y += 20;
      });
      if (evals.length === 0) {
        doc.rect(margin, y, contentW, 24).fillAndStroke('#ffffff', '#e2e8f0');
        doc.font(F_REG).fontSize(8).fillColor('#475569').text(payload.reportCard.conductRemark || 'Satisfactory conduct.', margin + 8, y + 7);
        y += 24;
      }

      y += 14;
      doc.rect(margin, y, contentW, 54).fillAndStroke('#ffffff', '#cbd5e1');
      doc.font(F_BOLD).fontSize(8).fillColor(primary).text(lbl('rc.teacher_observation'), margin + 8, y + 6);
      doc.font(F_REG).fontSize(8.5).fillColor(accent).text(payload.reportCard.classTeacherComment || payload.reportCard.conductRemark || '-', margin + 8, y + 20, { width: contentW - 16, height: 30 });
      y += 62;

      doc.rect(margin, y, contentW, 54).fillAndStroke('#ffffff', '#cbd5e1');
      doc.font(F_BOLD).fontSize(8).fillColor(primary).text(lbl('rc.principal_decision'), margin + 8, y + 6);
      doc.font(F_REG).fontSize(8.5).fillColor(accent).text(payload.reportCard.principalRemark || 'Approved for academic advancement.', margin + 8, y + 20, { width: contentW - 16, height: 30 });
      y += 68;

      doc.font(F_BOLD).fontSize(9).fillColor(primary).text(lbl('rc.authorized_signatures').toUpperCase(), margin, y);
      if (stampAsset) {
        try {
          doc.image(stampAsset.buffer, margin + contentW - 60, y - 6, { fit: [52, 52] });
        } catch {
          // ignore stamp rendering failure
        }
      }
      y += 14;
      const slotW = (contentW - 16) / 2;
      const slotsToRender = sigsList.length > 0 ? sigsList.slice(0, 4) : [
        { roleSlot: 'class_teacher', officialTitle: 'Class Teacher / Titulaire', signatoryName: 'Pending Signature' },
        { roleSlot: 'principal', officialTitle: 'Principal / Chef d\'Établissement', signatoryName: 'Pending Approval' },
      ];

      slotsToRender.forEach((sig, idx) => {
        const sx = margin + (idx % 2) * (slotW + 16);
        const sy = y + Math.floor(idx / 2) * 86;
        doc.rect(sx, sy, slotW, 78).fillAndStroke('#f8fafc', '#cbd5e1');
        doc.font(F_BOLD).fontSize(7.5).fillColor(primary).text(sig.officialTitle || sig.roleSlot, sx + 8, sy + 6, { width: slotW - 16 });

        const imgAsset = sigAssetsMap.get(idx);
        if (imgAsset) {
          try {
            doc.image(imgAsset.buffer, sx + 12, sy + 18, { fit: [120, 32] });
          } catch {
            // fallback text below
          }
        }
        doc.font(F_BOLD).fontSize(8).fillColor(accent).text(sig.signatoryName || '', sx + 8, sy + 52, { width: slotW - 16 });
        doc.font(F_REG).fontSize(6.5).fillColor('#64748b').text(sig.signedAt ? `Verified: ${String(sig.signedAt).slice(0, 10)}` : 'Awaiting Authorization', sx + 8, sy + 64, { width: slotW - 16 });
      });
    };

    const drawBackCover = () => {
      const theme = resolveCoverThemeColors(backCfg, primary, accent);
      drawPageChrome('', true, theme.border, 1.5, theme.bg);
      let y = margin + 12;

      const backTitle = backCfg?.headline || lbl('rc.back_cover_title');
      const backSub = backCfg?.subtitle || lbl('rc.back_cover_subtitle');

      doc.rect(margin, y, contentW, 42).fill(theme.isDark ? theme.panelBg : primary);
      doc.font(F_SERIF_B).fontSize(13).fillColor('#ffffff')
        .text(String(backTitle).toUpperCase(), margin + 10, y + 8, { width: contentW - 20, align: 'center' });
      doc.font(F_REG).fontSize(8).fillColor('#e2e8f0')
        .text(String(backSub), margin + 10, y + 26, { width: contentW - 20, align: 'center' });

      y += 56;

      // Real Tenant-Uploaded Photos Only (Campus, Classroom, Lab, Workshop, Training)
      if (backPhotoSlots.length > 0) {
        const imgW = (contentW - 12) / 2;
        backPhotoSlots.slice(0, 4).forEach((slot, idx) => {
          const px = margin + (idx % 2) * (imgW + 12);
          const py = y + Math.floor(idx / 2) * 130;
          doc.rect(px, py, imgW, 120).fillAndStroke(theme.panelBg, theme.panelBorder);
          try {
            doc.image(slot.asset.buffer, px + 4, py + 4, { fit: [imgW - 8, 96], align: 'center', valign: 'center' });
          } catch {
            // ignore unparseable image
          }
          doc.font(F_BOLD).fontSize(7.3).fillColor(theme.text)
            .text(slot.caption, px + 6, py + 104, { width: imgW - 12, align: 'center', ellipsis: true });
        });
        const rowsCount = Math.ceil(Math.min(4, backPhotoSlots.length) / 2);
        y += rowsCount * 130 + 8;
      }

      // Summary Note Box (if configured)
      const summaryNote = lang === 'fr' ? backCfg?.summaryNotesFr || backCfg?.summaryNotesEn : backCfg?.summaryNotesEn || backCfg?.summaryNotesFr;
      if (backCfg?.showSummaryNotes && summaryNote) {
        doc.rect(margin, y, contentW, 44).fillAndStroke(theme.panelBg, theme.panelBorder);
        doc.font(F_REG).fontSize(7.8).fillColor(theme.text).text(String(summaryNote), margin + 8, y + 8, { width: contentW - 16, height: 28 });
        y += 52;
      }

      // Programme & Trade Showcase Cards
      if (backCfg?.showProgrammeCards !== false) {
        const cards: any[] = payload.assetsSnapshot?.programmeCards || [];
        const cardW = (contentW - 12) / 2;
        cards.slice(0, backPhotoSlots.length > 2 ? 2 : 4).forEach((c, idx) => {
          const cx = margin + (idx % 2) * (cardW + 12);
          const cy = y + Math.floor(idx / 2) * 108;
          if (cy + 100 > pageHeight - margin - 72) return;
          doc.rect(cx, cy, cardW, 98).fillAndStroke(theme.panelBg, theme.panelBorder);
          doc.rect(cx, cy, cardW, 22).fill(theme.isDark ? theme.border : accent);
          const title = lang === 'fr' ? c.fr_title || c.frTitle : lang === 'en' ? c.en_title || c.enTitle : `${c.en_title || c.enTitle} / ${c.fr_title || c.frTitle}`;
          doc.font(F_BOLD).fontSize(8).fillColor('#ffffff').text(`${c.code ? `[${c.code}] ` : ''}${title}`, cx + 6, cy + 7, { width: cardW - 12, ellipsis: true });

          const sub = lang === 'fr' ? c.fr_subtitle || c.frSubtitle : c.en_subtitle || c.enSubtitle;
          if (sub) {
            doc.font(F_BOLD).fontSize(7).fillColor(theme.isDark ? theme.mutedText : primary).text(sub, cx + 6, cy + 27, { width: cardW - 12, ellipsis: true });
          }
          const desc = lang === 'fr' ? c.fr_description || c.frDescription : lang === 'en' ? c.en_description || c.enDescription : `${c.en_description || c.enDescription}\n${c.fr_description || c.frDescription}`;
          doc.font(F_REG).fontSize(6.8).fillColor(theme.text).text(desc || '', cx + 6, cy + 40, { width: cardW - 12, height: 52 });
        });
      }

      // Institutional Footer
      const botY = pageHeight - margin - 64;
      doc.rect(margin, botY, contentW, 52).fill('#0f172a');
      doc.font(F_BOLD).fontSize(9.5).fillColor('#ffffff')
        .text(payload.school?.name || 'KRR Global Institutional Member', margin + 10, botY + 8, { width: contentW - 20, align: 'center' });
      doc.font(F_REG).fontSize(8).fillColor('#cbd5e1')
        .text([payload.school?.email, payload.school?.phone, payload.school?.website].filter(Boolean).join('   |   '), margin + 10, botY + 23, { width: contentW - 20, align: 'center' });
      doc.font(F_REG).fontSize(7).fillColor('#94a3b8')
        .text(backCfg?.footerNote || payload.templateSnapshot?.footerText || `Official Academic Record • Verification Code: ${payload.reportCard.verificationCode}`, margin + 10, botY + 37, { width: contentW - 20, align: 'center' });
    };

    orderedPages.forEach((pageKey, idx) => {
      if (idx > 0) doc.addPage();
      switch (pageKey) {
        case 'front_cover':
          drawFrontCover();
          break;
        case 'academic_evaluation':
          drawAcademicPage();
          break;
        case 'grading_reference':
          drawGradingReferencePage();
          break;
        case 'teacher_comments_bank':
          drawCommentsBankPage();
          break;
        case 'conduct_and_signatures':
          drawConductAndSignaturesPage();
          break;
        case 'back_cover':
          drawBackCover();
          break;
        default:
          break;
      }
    });

    doc.end();
  });
}
