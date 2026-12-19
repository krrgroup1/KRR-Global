import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { formatBilingualLabel } from '../i18n.ts';
import type { ReportCardPdfPayload } from './reportCardPdfService.ts';
import {
  resolveRasterAssetBuffer,
  resolveCoverThemeColors,
  safeHexColor,
  type ResolvedRasterAsset,
} from './reportCardAssetResolver.ts';

const A4_WIDTH_TWIPS = 11906; // 210mm
const A4_HEIGHT_TWIPS = 16838; // 297mm
const MARGIN_TWIPS = 720; // 0.5in (~12.7mm)

function hexNoHash(hex: string): string {
  return hex.replace('#', '').toUpperCase();
}

function formatIntervalLabel(minMark: number, maxMark: number, minInc: boolean | number, maxInc: boolean | number): string {
  return `${minInc ? '[' : ']'}${minMark} – ${maxMark}${maxInc ? ']' : '['}`;
}

function cell(
  children: Paragraph[],
  opts: {
    shading?: string;
    widthPct?: number;
    borderColor?: string;
    colSpan?: number;
  } = {}
): TableCell {
  const bColor = hexNoHash(opts.borderColor || '#CBD5E1');
  return new TableCell({
    columnSpan: opts.colSpan,
    width: opts.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    shading: opts.shading
      ? { type: ShadingType.CLEAR, color: 'auto', fill: hexNoHash(opts.shading) }
      : undefined,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: bColor },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: bColor },
      left: { style: BorderStyle.SINGLE, size: 4, color: bColor },
      right: { style: BorderStyle.SINGLE, size: 4, color: bColor },
    },
    margins: { top: 80, bottom: 80, left: 110, right: 110 },
    children,
  });
}

function pText(
  text: string,
  opts: {
    bold?: boolean;
    sizePt?: number;
    color?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    spacingAfter?: number;
    spacingBefore?: number;
  } = {}
): Paragraph {
  return new Paragraph({
    alignment: opts.align || AlignmentType.LEFT,
    spacing: { after: opts.spacingAfter ?? 60, before: opts.spacingBefore ?? 0 },
    children: [
      new TextRun({
        text: text || '',
        bold: Boolean(opts.bold),
        size: Math.round((opts.sizePt ?? 9.5) * 2),
        color: hexNoHash(opts.color || '#0F172A'),
        font: 'Calibri',
      }),
    ],
  });
}

function bannerTable(title: string, subtitle: string, bgHex: string): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          cell(
            [
              pText(title, { bold: true, sizePt: 12, color: '#FFFFFF', align: AlignmentType.CENTER, spacingAfter: subtitle ? 40 : 0 }),
              ...(subtitle ? [pText(subtitle, { sizePt: 8.5, color: '#E2E8F0', align: AlignmentType.CENTER, spacingAfter: 0 })] : []),
            ],
            { shading: bgHex, borderColor: bgHex }
          ),
        ],
      }),
    ],
  });
}

export async function generateReportCardDocxBuffer(payload: ReportCardPdfPayload): Promise<Buffer> {
  const schoolId = payload.school?.id || payload.reportCard?.schoolId || payload.reportCard?.school_id;
  const coverCfg = payload.templateSnapshot?.coverConfig || {};
  const backCfg = payload.templateSnapshot?.backCoverConfig || {};

  const primary = safeHexColor(payload.templateSnapshot?.primaryColor, '#1e3a8a');
  const accent = safeHexColor(payload.templateSnapshot?.accentColor, '#0f172a');
  const lang = payload.language || 'bilingual';
  const lbl = (key: string) => formatBilingualLabel(payload.dict, key, lang);

  const rawLogoSrc = coverCfg?.logo?.url || payload.assetsSnapshot?.logo || payload.school?.logo_url || '';
  const [logoAsset, emblemAsset, stampAsset, campusAsset, labAsset] = await Promise.all([
    resolveRasterAssetBuffer(rawLogoSrc, schoolId),
    resolveRasterAssetBuffer(payload.assetsSnapshot?.ministryEmblem, schoolId),
    resolveRasterAssetBuffer(payload.assetsSnapshot?.schoolStamp, schoolId),
    resolveRasterAssetBuffer(payload.assetsSnapshot?.campusPhoto, schoolId),
    resolveRasterAssetBuffer(payload.assetsSnapshot?.labPhoto, schoolId),
  ]);

  const sigsList = Array.isArray(payload.signaturesApplied) ? payload.signaturesApplied : [];
  const sigAssets = await Promise.all(
    sigsList.map((s) => resolveRasterAssetBuffer(s?.signatureDataUrl, schoolId))
  );

  const backPhotos: Array<{ asset: ResolvedRasterAsset; caption: string }> = [];
  if (Array.isArray(backCfg?.photos) && backCfg.photos.length > 0) {
    const resolved = await Promise.all(
      backCfg.photos.slice(0, 4).map(async (p: any) => {
        const asset = await resolveRasterAssetBuffer(p?.url, schoolId);
        if (!asset) return null;
        return {
          asset,
          caption: lang === 'fr' ? p.captionFr || p.captionEn || p.slotType || '' : p.captionEn || p.captionFr || p.slotType || '',
        };
      })
    );
    for (const r of resolved) if (r) backPhotos.push(r);
  } else {
    if (campusAsset) backPhotos.push({ asset: campusAsset, caption: lbl('rc.campus_showcase') });
    if (labAsset) backPhotos.push({ asset: labAsset, caption: lbl('rc.lab_showcase') });
  }

  const includedPages: string[] = Array.isArray(payload.templateSnapshot?.includedPages) && payload.templateSnapshot.includedPages.length > 0
    ? payload.templateSnapshot.includedPages
    : ['front_cover', 'academic_evaluation', 'grading_reference', 'teacher_comments_bank', 'conduct_and_signatures', 'back_cover'];

  const rawOrder: string[] = Array.isArray(payload.templateSnapshot?.pageOrder) && payload.templateSnapshot.pageOrder.length > 0
    ? payload.templateSnapshot.pageOrder
    : includedPages;
  const orderedPages = rawOrder.filter((p) => includedPages.includes(p));

  const children: Array<Paragraph | Table> = [];

  const buildFrontCover = () => {
    const ml = payload.ministryLabels || {};
    const theme = resolveCoverThemeColors(coverCfg, primary, accent);
    const primaryGraphic = emblemAsset || logoAsset;
    const mmToPx = 3.2;
    const logoWidthPx = coverCfg?.logo?.widthMm ? Math.min(180, Math.max(40, Math.round(Number(coverCfg.logo.widthMm) * mmToPx))) : 64;
    const logoHeightPx = coverCfg?.logo?.heightMm ? Math.min(150, Math.max(40, Math.round(Number(coverCfg.logo.heightMm) * mmToPx))) : 64;

    const logoParagraph =
      primaryGraphic && payload.templateSnapshot?.showLogo !== false
        ? new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new ImageRun({
                data: primaryGraphic.buffer,
                transformation: { width: logoWidthPx, height: logoHeightPx },
                type: primaryGraphic.format,
              }),
            ],
          })
        : pText(payload.school?.shortName || 'KRR', { bold: true, sizePt: 11, color: theme.text, align: AlignmentType.CENTER });

    if (coverCfg?.showMinistryHeader !== false) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                cell(
                  [
                    pText(ml.enRepublic || 'REPUBLIC OF CAMEROON', { bold: true, sizePt: 8, color: theme.text, align: AlignmentType.CENTER, spacingAfter: 20 }),
                    pText(ml.enMotto || 'Peace - Work - Fatherland', { sizePt: 7.5, color: theme.mutedText, align: AlignmentType.CENTER, spacingAfter: 20 }),
                    pText(ml.enMinistry || 'MINISTRY OF SECONDARY EDUCATION', { sizePt: 7.5, color: theme.mutedText, align: AlignmentType.CENTER, spacingAfter: 0 }),
                  ],
                  { widthPct: 36, shading: theme.bg, borderColor: theme.panelBorder }
                ),
                cell([logoParagraph], { widthPct: 28, shading: theme.bg, borderColor: theme.panelBorder }),
                cell(
                  [
                    pText(ml.frRepublic || 'RÉPUBLIQUE DU CAMEROUN', { bold: true, sizePt: 8, color: theme.text, align: AlignmentType.CENTER, spacingAfter: 20 }),
                    pText(ml.frMotto || 'Paix - Travail - Patrie', { sizePt: 7.5, color: theme.mutedText, align: AlignmentType.CENTER, spacingAfter: 20 }),
                    pText(ml.frMinistry || 'MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES', { sizePt: 7.5, color: theme.mutedText, align: AlignmentType.CENTER, spacingAfter: 0 }),
                  ],
                  { widthPct: 36, shading: theme.bg, borderColor: theme.panelBorder }
                ),
              ],
            }),
          ],
        })
      );
    } else {
      children.push(logoParagraph);
    }

    children.push(pText('', { spacingAfter: 80 }));
    children.push(
      pText((payload.school?.name || 'INSTITUTION').toUpperCase(), {
        bold: true,
        sizePt: 16,
        color: primary,
        align: AlignmentType.CENTER,
        spacingAfter: 40,
      })
    );
    if (payload.school?.motto && payload.templateSnapshot?.showMotto !== false) {
      children.push(pText(`"${payload.school.motto}"`, { sizePt: 9.5, color: '#475569', align: AlignmentType.CENTER, spacingAfter: 40 }));
    }
    children.push(
      pText([payload.school?.phone, payload.school?.email, payload.school?.website].filter(Boolean).join('   |   '), {
        sizePt: 8.5,
        color: '#64748B',
        align: AlignmentType.CENTER,
        spacingAfter: 120,
      })
    );

    children.push(
      bannerTable(
        String(coverCfg?.headlineTitle || lbl('rc.report_card_title')).toUpperCase(),
        String(coverCfg?.subtitle || lbl('rc.official_transcript_sub')),
        theme.isDark ? theme.panelBg : primary
      )
    );
    children.push(pText('', { spacingAfter: 100 }));

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              cell(
                [
                  pText(`${payload.reportCard.classLevelName || 'CLASS'}  •  ${payload.reportCard.sectionName || ''}`, {
                    bold: true,
                    sizePt: 11,
                    color: primary,
                    align: AlignmentType.CENTER,
                    spacingAfter: 40,
                  }),
                  pText(`${lbl('rc.academic_year')}: ${payload.academicYearName}   |   ${lbl('rc.period')}: ${payload.periodName}`, {
                    bold: true,
                    sizePt: 9,
                    color: accent,
                    align: AlignmentType.CENTER,
                    spacingAfter: 0,
                  }),
                ],
                { shading: '#F1F5F9', borderColor: primary }
              ),
            ],
          }),
        ],
      })
    );
    children.push(pText('', { spacingAfter: 100 }));

    const infoRows: Array<[string, string, string, string]> = [
      [lbl('rc.full_name'), payload.reportCard.studentName || '-', lbl('rc.matricule'), payload.student?.unique_identifier || payload.reportCard.admissionNumber || '-'],
      [lbl('rc.dob'), payload.student?.date_of_birth || '-', lbl('rc.pob'), payload.student?.place_of_birth || '-'],
      [lbl('rc.gender'), payload.student?.gender || '-', lbl('rc.repeater'), payload.student?.is_repeater ? lbl('rc.yes') : lbl('rc.no')],
      [lbl('rc.class_level'), payload.reportCard.classLevelName || '-', lbl('rc.section_stream'), payload.student?.trade_name || payload.student?.programme_name || payload.reportCard.sectionName || '-'],
      [lbl('rc.parent_guardian'), payload.student?.guardian_name || '-', lbl('rc.parent_contact'), payload.student?.guardian_phone || payload.student?.guardian_email || '-'],
    ];

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              cell([pText(lbl('rc.student_identity').toUpperCase(), { bold: true, sizePt: 9.5, color: '#FFFFFF', spacingAfter: 0 })], {
                colSpan: 2,
                shading: accent,
                borderColor: accent,
              }),
            ],
          }),
          ...infoRows.map((row, idx) =>
            new TableRow({
              children: [
                cell(
                  [
                    pText(row[0], { sizePt: 7.5, color: '#64748B', spacingAfter: 20 }),
                    pText(row[1], { bold: true, sizePt: 9.5, color: accent, spacingAfter: 0 }),
                  ],
                  { widthPct: 50, shading: idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC' }
                ),
                cell(
                  [
                    pText(row[2], { sizePt: 7.5, color: '#64748B', spacingAfter: 20 }),
                    pText(row[3], { bold: true, sizePt: 9.5, color: accent, spacingAfter: 0 }),
                  ],
                  { widthPct: 50, shading: idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC' }
                ),
              ],
            })
          ),
        ],
      })
    );

    children.push(pText('', { spacingAfter: 100 }));
    const scaleMax = Number(payload.gradingScaleSnapshot?.maxMark || 20);
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              cell(
                [
                  pText(`${lbl('rc.weighted_average')}: ${Number(payload.reportCard.weightedAverage || 0).toFixed(2)} / ${scaleMax}`, { bold: true, sizePt: 10, color: primary, spacingAfter: 30 }),
                  pText(`${lbl('rc.class_position')}: ${payload.reportCard.classPositionLabel || 'N/A'}`, { bold: true, sizePt: 9.5, color: accent, spacingAfter: 30 }),
                  pText(`${lbl('rc.promotion_decision')}: ${payload.reportCard.promotionDecision || 'Pending'}`, { bold: true, sizePt: 9.5, color: '#047857', spacingAfter: 0 }),
                ],
                { widthPct: 60, shading: '#F8FAFC', borderColor: primary }
              ),
              cell(
                [
                  pText(`${lbl('rc.verify_authenticity')}:`, { sizePt: 8, color: '#475569', align: AlignmentType.RIGHT, spacingAfter: 20 }),
                  pText(String(payload.reportCard.verificationCode || ''), { bold: true, sizePt: 9.5, color: accent, align: AlignmentType.RIGHT, spacingAfter: 30 }),
                  pText(`v${payload.reportCard.version || 1} • ${String(payload.reportCard.workflowStatus || 'draft').toUpperCase()}`, { sizePt: 8, color: '#64748B', align: AlignmentType.RIGHT, spacingAfter: 0 }),
                ],
                { widthPct: 40, shading: '#F8FAFC', borderColor: primary }
              ),
            ],
          }),
        ],
      })
    );
  };

  const buildAcademicPage = () => {
    children.push(bannerTable(lbl('rc.academic_eval_title').toUpperCase(), `${payload.reportCard.studentName} (${payload.reportCard.admissionNumber}) | ${payload.reportCard.classLevelName} - ${payload.reportCard.sectionName}`, primary));
    children.push(pText('', { spacingAfter: 80 }));

    const scaleMax = Number(payload.gradingScaleSnapshot?.maxMark || 20);
    const headers = [
      lbl('rc.col_code'),
      lbl('rc.col_subject'),
      lbl('rc.col_coeff'),
      lbl('rc.col_ca'),
      lbl('rc.col_exam'),
      `${lbl('rc.col_mark')}/${scaleMax}`,
      '%',
      lbl('rc.col_grade'),
      lbl('rc.col_competency'),
      lbl('rc.col_remarks'),
    ];
    const widths = [8, 22, 6, 7, 7, 9, 7, 7, 9, 18];

    let totalCoeff = 0;
    let totalWeighted = 0;
    const rows = payload.resultsSnapshot || [];

    const tableRows: TableRow[] = [
      new TableRow({
        children: headers.map((h, i) =>
          cell([pText(h, { bold: true, sizePt: 7.5, color: '#FFFFFF', spacingAfter: 0 })], {
            widthPct: widths[i],
            shading: '#0F172A',
            borderColor: '#0F172A',
          })
        ),
      }),
    ];

    if (rows.length === 0) {
      tableRows.push(
        new TableRow({
          children: [cell([pText('No subject marks recorded for this academic period.', { sizePt: 8.5, color: '#64748B' })], { colSpan: 10 })],
        })
      );
    } else {
      rows.forEach((r: any, idx: number) => {
        const coeff = Number(r.coefficient || 1);
        const rawMax = Number(r.maxScore || 100);
        const totalScore = Number(r.totalScore || 0);
        const normMark = scaleMax > 0 && rawMax > 0 ? Math.round(((totalScore / rawMax) * scaleMax) * 100) / 100 : totalScore;
        const pct = rawMax > 0 ? Math.round(((totalScore / rawMax) * 100) * 10) / 10 : totalScore;
        totalCoeff += coeff;
        totalWeighted += normMark * coeff;

        const vals = [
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

        tableRows.push(
          new TableRow({
            children: vals.map((v, i) =>
              cell([pText(v, { bold: i === 1 || i === 7, sizePt: 8, color: accent, spacingAfter: 0 })], {
                widthPct: widths[i],
                shading: idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC',
              })
            ),
          })
        );
      });
    }

    children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: tableRows }));
    children.push(pText('', { spacingAfter: 100 }));

    const calcAvg = totalCoeff > 0 ? totalWeighted / totalCoeff : Number(payload.reportCard.weightedAverage || 0);
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              cell(
                [
                  pText(lbl('rc.summary_totals').toUpperCase(), { bold: true, sizePt: 9.5, color: primary, spacingAfter: 40 }),
                  pText(`${lbl('rc.total_coeff')}: ${totalCoeff}   |   ${lbl('rc.weighted_average')}: ${calcAvg.toFixed(2)} / ${scaleMax}   |   ${lbl('rc.class_position')}: ${payload.reportCard.classPositionLabel || 'N/A'}`, { sizePt: 9, color: accent, spacingAfter: 30 }),
                  pText(`${lbl('rc.promotion_decision')}: ${payload.reportCard.promotionDecision || 'Pending'}${payload.reportCard.nextClassName ? ` -> ${payload.reportCard.nextClassName}` : ''}`, { bold: true, sizePt: 9.5, color: '#047857', spacingAfter: 0 }),
                ],
                { shading: '#F1F5F9', borderColor: primary }
              ),
            ],
          }),
        ],
      })
    );
  };

  const buildGradingReferencePage = () => {
    children.push(bannerTable(lbl('rc.grading_ref_title').toUpperCase(), payload.gradingScaleSnapshot?.name || 'Official Grading Scale', primary));
    children.push(pText('', { spacingAfter: 80 }));

    const bands: any[] = payload.gradingScaleSnapshot?.bands || [];
    const comps: any[] = payload.competencyRemarksSnapshot || payload.gradingScaleSnapshot?.competencyRemarks || [];
    const levels: any[] = payload.gradingScaleSnapshot?.performanceLevels || [];
    const scaleMax = Number(payload.gradingScaleSnapshot?.maxMark || 20);

    const bHeaders = [lbl('rc.mark_interval'), lbl('rc.percentage_interval'), lbl('rc.col_grade'), 'GPA', 'EN Remark', 'Appréciation FR', 'Level'];
    const bWidths = [16, 15, 9, 8, 18, 20, 14];
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: bHeaders.map((h, i) => cell([pText(h, { bold: true, sizePt: 7.5, color: '#FFFFFF', spacingAfter: 0 })], { widthPct: bWidths[i], shading: '#0F172A', borderColor: '#0F172A' })),
          }),
          ...bands.map((b, idx) => {
            const minPct = Math.round((Number(b.minMark) / scaleMax) * 100);
            const maxPct = Math.round((Number(b.maxMark) / scaleMax) * 100);
            const vals = [
              formatIntervalLabel(b.minMark, b.maxMark, b.minInclusive, b.maxInclusive),
              formatIntervalLabel(minPct, maxPct, b.minInclusive, b.maxInclusive).replace(']', '%]'),
              b.gradeLetter,
              Number(b.gpaPoint || 0).toFixed(2),
              b.enRemark,
              b.frRemark,
              b.performanceLevel || '-',
            ];
            return new TableRow({
              children: vals.map((v, i) => cell([pText(v, { bold: i === 2, sizePt: 8, color: accent, spacingAfter: 0 })], { widthPct: bWidths[i], shading: idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC' })),
            });
          }),
        ],
      })
    );

    if (comps.length > 0) {
      children.push(pText(lbl('rc.competency_scale_title').toUpperCase(), { bold: true, sizePt: 9.5, color: primary, spacingBefore: 140, spacingAfter: 60 }));
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: comps.map((c, idx) =>
            new TableRow({
              children: [
                cell([pText(c.code, { bold: true, sizePt: 8, color: primary, spacingAfter: 0 })], { widthPct: 18, shading: idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC' }),
                cell([pText(`${formatIntervalLabel(c.minMark, c.maxMark, c.minInclusive, c.maxInclusive)}  |  ${c.enLabel} / ${c.frLabel}`, { sizePt: 8, color: accent, spacingAfter: 0 })], { widthPct: 82, shading: idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC' }),
              ],
            })
          ),
        })
      );
    }

    if (levels.length > 0) {
      children.push(pText(lbl('rc.performance_levels_title').toUpperCase(), { bold: true, sizePt: 9.5, color: primary, spacingBefore: 140, spacingAfter: 60 }));
      levels.forEach((lvlRow) => {
        const title = lang === 'fr' ? lvlRow.frTitle : lang === 'en' ? lvlRow.enTitle : `${lvlRow.enTitle} / ${lvlRow.frTitle}`;
        const desc = lang === 'fr' ? lvlRow.frDescription : lang === 'en' ? lvlRow.enDescription : `${lvlRow.enDescription} (${lvlRow.frDescription})`;
        children.push(pText(title, { bold: true, sizePt: 8.5, color: primary, spacingAfter: 20 }));
        children.push(pText(desc, { sizePt: 8, color: '#334155', spacingAfter: 80 }));
      });
    }
  };

  const buildCommentsBankPage = () => {
    children.push(bannerTable(lbl('rc.comment_bank_title').toUpperCase(), lbl('rc.comment_bank_note'), primary));
    children.push(pText('', { spacingAfter: 80 }));

    const cats: any[] = payload.commentBankSnapshot?.categories || [];
    const comments: any[] = payload.commentBankSnapshot?.comments || [];
    const selected = new Set(payload.selectedCommentIds || []);

    for (const cat of cats) {
      const catTitle = lang === 'fr' ? cat.fr_name || cat.frName : lang === 'en' ? cat.en_name || cat.enName : `${cat.en_name || cat.enName} / ${cat.fr_name || cat.frName}`;
      const list = comments.filter((c) => c.category_id === cat.id || c.categoryId === cat.id);
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [cell([pText(catTitle, { bold: true, sizePt: 8.5, color: '#FFFFFF', spacingAfter: 0 })], { colSpan: 2, shading: primary, borderColor: primary })],
            }),
            ...list.map((item, idx) => {
              const isSel = selected.has(item.id) || selected.has(item.code);
              const textBody = lang === 'fr' ? item.fr_text || item.frText : lang === 'en' ? item.en_text || item.enText : `${item.en_text || item.enText} | ${item.fr_text || item.frText}`;
              return new TableRow({
                children: [
                  cell([pText(`${isSel ? '[X]' : '[ ]'} ${item.code}`, { bold: true, sizePt: 8, color: isSel ? primary : accent, spacingAfter: 0 })], {
                    widthPct: 20,
                    shading: isSel ? '#EFF6FF' : idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC',
                  }),
                  cell([pText(textBody, { sizePt: 8, color: '#334155', spacingAfter: 0 })], {
                    widthPct: 80,
                    shading: isSel ? '#EFF6FF' : idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC',
                  }),
                ],
              });
            }),
          ],
        })
      );
      children.push(pText('', { spacingAfter: 60 }));
    }
  };

  const buildConductAndSignaturesPage = () => {
    children.push(bannerTable(lbl('rc.conduct_eval_title').toUpperCase(), payload.reportCard.verificationCode || '', primary));
    children.push(pText('', { spacingAfter: 80 }));

    const att = payload.attendanceSnapshot || {};
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              cell(
                [
                  pText(lbl('rc.attendance_summary').toUpperCase(), { bold: true, sizePt: 9, color: primary, spacingAfter: 30 }),
                  pText(`${lbl('rc.present')}: ${att.present ?? 0}   |   ${lbl('rc.late')}: ${att.late ?? 0}   |   ${lbl('rc.absent')}: ${att.absent ?? 0}   |   ${lbl('rc.attendance_rate')}: ${att.attendanceRate ?? 100}%`, { sizePt: 8.5, color: accent, spacingAfter: 0 }),
                ],
                { shading: '#F8FAFC' }
              ),
            ],
          }),
        ],
      })
    );
    children.push(pText('', { spacingAfter: 80 }));

    const evals = payload.conductEvaluations || [];
    if (evals.length > 0) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: evals.map((ev, idx) => {
            const label = lang === 'fr' ? ev.frLabel || ev.label : lang === 'en' ? ev.enLabel || ev.label : `${ev.enLabel || ev.label} / ${ev.frLabel || ''}`;
            return new TableRow({
              children: [
                cell([pText(label, { sizePt: 8.5, color: accent, spacingAfter: 0 })], { widthPct: 80, shading: idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC' }),
                cell([pText(`${ev.rating ?? '-'} / ${ev.maxRating ?? 5}`, { bold: true, sizePt: 8.5, color: primary, align: AlignmentType.RIGHT, spacingAfter: 0 })], { widthPct: 20, shading: idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC' }),
              ],
            });
          }),
        })
      );
      children.push(pText('', { spacingAfter: 80 }));
    }

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              cell([
                pText(lbl('rc.teacher_observation'), { bold: true, sizePt: 8.5, color: primary, spacingAfter: 30 }),
                pText(payload.reportCard.classTeacherComment || payload.reportCard.conductRemark || '-', { sizePt: 9, color: accent, spacingAfter: 0 }),
              ]),
            ],
          }),
          new TableRow({
            children: [
              cell([
                pText(lbl('rc.principal_decision'), { bold: true, sizePt: 8.5, color: primary, spacingAfter: 30 }),
                pText(payload.reportCard.principalRemark || 'Approved for academic advancement.', { sizePt: 9, color: accent, spacingAfter: 0 }),
              ]),
            ],
          }),
        ],
      })
    );

    children.push(pText(lbl('rc.authorized_signatures').toUpperCase(), { bold: true, sizePt: 9.5, color: primary, spacingBefore: 120, spacingAfter: 60 }));
    const slots = sigsList.length > 0 ? sigsList.slice(0, 4) : [
      { roleSlot: 'class_teacher', officialTitle: 'Class Teacher / Titulaire', signatoryName: 'Pending Signature' },
      { roleSlot: 'principal', officialTitle: 'Principal / Chef d\'Établissement', signatoryName: 'Pending Approval' },
    ];

    const sigRows: TableRow[] = [];
    for (let i = 0; i < slots.length; i += 2) {
      const pair = [slots[i], slots[i + 1]];
      sigRows.push(
        new TableRow({
          children: pair.map((sig, offset) => {
            if (!sig) return cell([pText('')], { widthPct: 50 });
            const asset = sigAssets[i + offset];
            const cellChildren: Paragraph[] = [
              pText(sig.officialTitle || sig.roleSlot, { bold: true, sizePt: 8, color: primary, spacingAfter: 30 }),
            ];
            if (asset) {
              cellChildren.push(
                new Paragraph({
                  children: [new ImageRun({ data: asset.buffer, transformation: { width: 110, height: 32 }, type: asset.format })],
                })
              );
            }
            cellChildren.push(pText(sig.signatoryName || '', { bold: true, sizePt: 8.5, color: accent, spacingAfter: 20 }));
            cellChildren.push(pText(sig.signedAt ? `Verified: ${String(sig.signedAt).slice(0, 10)}` : 'Awaiting Authorization', { sizePt: 7.5, color: '#64748B', spacingAfter: 0 }));
            return cell(cellChildren, { widthPct: 50, shading: '#F8FAFC' });
          }),
        })
      );
    }
    children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: sigRows }));

    if (stampAsset) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          spacing: { before: 80 },
          children: [new ImageRun({ data: stampAsset.buffer, transformation: { width: 64, height: 64 }, type: stampAsset.format })],
        })
      );
    }
  };

  const buildBackCover = () => {
    const theme = resolveCoverThemeColors(backCfg, primary, accent);
    const backTitle = backCfg?.headline || lbl('rc.back_cover_title');
    const backSub = backCfg?.subtitle || lbl('rc.back_cover_subtitle');
    children.push(bannerTable(String(backTitle).toUpperCase(), String(backSub), theme.isDark ? theme.panelBg : primary));
    children.push(pText('', { spacingAfter: 80 }));

    if (backPhotos.length > 0) {
      const rows: TableRow[] = [];
      for (let i = 0; i < backPhotos.length; i += 2) {
        const pair = [backPhotos[i], backPhotos[i + 1]];
        rows.push(
          new TableRow({
            children: pair.map((slot) =>
              slot
                ? cell(
                    [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { after: 40 },
                        children: [new ImageRun({ data: slot.asset.buffer, transformation: { width: 220, height: 130 }, type: slot.asset.format })],
                      }),
                      pText(slot.caption, { bold: true, sizePt: 8, color: accent, align: AlignmentType.CENTER, spacingAfter: 0 }),
                    ],
                    { widthPct: 50, shading: '#F8FAFC' }
                  )
                : cell([pText('')], { widthPct: 50 })
            ),
          })
        );
      }
      children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }));
      children.push(pText('', { spacingAfter: 80 }));
    }

    const summaryNote = lang === 'fr' ? backCfg?.summaryNotesFr || backCfg?.summaryNotesEn : backCfg?.summaryNotesEn || backCfg?.summaryNotesFr;
    if (backCfg?.showSummaryNotes && summaryNote) {
      children.push(pText(String(summaryNote), { sizePt: 8.5, color: '#334155', spacingAfter: 100 }));
    }

    if (backCfg?.showProgrammeCards !== false) {
      const cards: any[] = payload.assetsSnapshot?.programmeCards || [];
      const cardRows: TableRow[] = [];
      for (let i = 0; i < Math.min(4, cards.length); i += 2) {
        const pair = [cards[i], cards[i + 1]];
        cardRows.push(
          new TableRow({
            children: pair.map((c) => {
              if (!c) return cell([pText('')], { widthPct: 50 });
              const title = lang === 'fr' ? c.fr_title || c.frTitle : lang === 'en' ? c.en_title || c.enTitle : `${c.en_title || c.enTitle} / ${c.fr_title || c.frTitle}`;
              const sub = lang === 'fr' ? c.fr_subtitle || c.frSubtitle : c.en_subtitle || c.enSubtitle;
              const desc = lang === 'fr' ? c.fr_description || c.frDescription : lang === 'en' ? c.en_description || c.enDescription : `${c.en_description || c.enDescription} | ${c.fr_description || c.frDescription}`;
              return cell(
                [
                  pText(`${c.code ? `[${c.code}] ` : ''}${title}`, { bold: true, sizePt: 8.5, color: primary, spacingAfter: 25 }),
                  ...(sub ? [pText(sub, { bold: true, sizePt: 7.5, color: accent, spacingAfter: 25 })] : []),
                  pText(desc || '', { sizePt: 7.5, color: '#334155', spacingAfter: 0 }),
                ],
                { widthPct: 50, shading: '#F8FAFC' }
              );
            }),
          })
        );
      }
      if (cardRows.length > 0) {
        children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: cardRows }));
        children.push(pText('', { spacingAfter: 80 }));
      }
    }

    children.push(
      bannerTable(
        payload.school?.name || 'KRR Global Institutional Member',
        `${[payload.school?.email, payload.school?.phone, payload.school?.website].filter(Boolean).join('   |   ')}\n${backCfg?.footerNote || payload.templateSnapshot?.footerText || `Verification Code: ${payload.reportCard.verificationCode}`}`,
        '#0F172A'
      )
    );
  };

  orderedPages.forEach((pageKey, idx) => {
    if (idx > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
    switch (pageKey) {
      case 'front_cover':
        buildFrontCover();
        break;
      case 'academic_evaluation':
        buildAcademicPage();
        break;
      case 'grading_reference':
        buildGradingReferencePage();
        break;
      case 'teacher_comments_bank':
        buildCommentsBankPage();
        break;
      case 'conduct_and_signatures':
        buildConductAndSignaturesPage();
        break;
      case 'back_cover':
        buildBackCover();
        break;
      default:
        break;
    }
  });

  const doc = new Document({
    creator: 'KRR Global School Management System',
    title: `${payload.reportCard.studentName} - Report Card (${payload.reportCard.verificationCode})`,
    description: `Official A4 Academic Report Card - ${payload.periodName} (${payload.academicYearName})`,
    sections: [
      {
        properties: {
          page: {
            size: {
              width: A4_WIDTH_TWIPS,
              height: A4_HEIGHT_TWIPS,
            },
            margin: {
              top: MARGIN_TWIPS,
              bottom: MARGIN_TWIPS,
              left: MARGIN_TWIPS,
              right: MARGIN_TWIPS,
            },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
