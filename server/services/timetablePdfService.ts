import PDFDocument from 'pdfkit';

export interface TimetablePdfEntry {
  id: string;
  day_of_week: string;
  period_number: number;
  start_time: string;
  end_time: string;
  subject_name?: string | null;
  subject_code?: string | null;
  section_name?: string | null;
  class_level_name?: string | null;
  education_level_code?: string | null;
  teacher_name?: string | null;
  employee_code?: string | null;
  room_number?: string | null;
  class_section_id?: string | null;
  teacher_staff_id?: string | null;
  academic_year_name?: string | null;
}

export interface TimetablePdfOptions {
  mode: 'class' | 'teacher' | 'master';
  schoolName: string;
  schoolMotto?: string;
  academicYearLabel?: string;
  subjectTitle: string;
  subjectSubtitle?: string;
  entries: TimetablePdfEntry[];
}

const DAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const COLORS = {
  navy: '#0f172a',
  blue: '#1d4ed8',
  blueSoft: '#eff6ff',
  gold: '#f59e0b',
  goldDark: '#b45309',
  emerald: '#047857',
  emeraldSoft: '#ecfdf5',
  slate: '#475569',
  muted: '#64748b',
  border: '#cbd5e1',
  borderLight: '#e2e8f0',
  bgSoft: '#f8fafc',
  white: '#ffffff',
};

function pdfSafe(input: unknown): string {
  return String(input ?? '')
    .replace(/\u2192|\u2794/g, '->')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u00B7|\u2022/g, '|')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA1-\xFF]/g, '');
}

function drawGridPage(
  doc: PDFKit.PDFDocument,
  opts: {
    pageNum: number;
    totalPages: number;
    schoolName: string;
    badgeLabel: string;
    title: string;
    subtitle: string;
    academicYearLabel: string;
    entries: TimetablePdfEntry[];
    cellMode: 'class' | 'teacher';
  }
) {
  const PAGE_W = 841.89; // A4 Landscape width
  const PAGE_H = 595.28; // A4 Landscape height
  const M = 32;
  const CW = PAGE_W - M * 2;

  doc.addPage({ size: 'A4', layout: 'landscape', margin: 0 });

  // Top Header Band
  doc.rect(0, 0, PAGE_W, 64).fill(COLORS.navy);
  doc.rect(0, 64, PAGE_W, 3).fill(COLORS.gold);

  doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(7.5).text(pdfSafe(opts.badgeLabel).toUpperCase(), M, 14, {
    characterSpacing: 1.0,
  });
  doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(17).text(pdfSafe(opts.title), M, 26, {
    width: CW - 210,
    lineBreak: false,
  });
  doc.fillColor('#cbd5e1').font('Helvetica').fontSize(8.5).text(pdfSafe(opts.subtitle), M, 47, {
    width: CW - 210,
    lineBreak: false,
  });

  // Right School Badge
  doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(10.5).text(pdfSafe(opts.schoolName), PAGE_W - M - 205, 18, {
    width: 205,
    align: 'right',
    lineBreak: false,
  });
  doc.fillColor('#93c5fd').font('Helvetica').fontSize(8).text(pdfSafe(opts.academicYearLabel), PAGE_W - M - 205, 34, {
    width: 205,
    align: 'right',
    lineBreak: false,
  });
  doc.fillColor('#cbd5e1').font('Helvetica').fontSize(7.5).text(
    `${opts.entries.length} scheduled period${opts.entries.length === 1 ? '' : 's'} / week`,
    PAGE_W - M - 205,
    47,
    { width: 205, align: 'right', lineBreak: false }
  );

  // Determine active days and periods strictly from real DB entries
  const hasSaturday = opts.entries.some((e) => e.day_of_week === 'Saturday');
  const days = hasSaturday ? DAY_ORDER : DAY_ORDER.slice(0, 5);

  const periodNums = Array.from(
    new Set(opts.entries.map((e) => Number(e.period_number)).filter((n) => Number.isFinite(n) && n > 0))
  ).sort((a, b) => a - b);

  const startY = 82;
  const gridH = PAGE_H - startY - 50;

  if (opts.entries.length === 0 || periodNums.length === 0) {
    doc.roundedRect(M, startY + 20, CW, 120, 8).fillAndStroke(COLORS.bgSoft, COLORS.border);
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(13).text('No Timetable Periods Scheduled Yet', M + 20, startY + 56, {
      width: CW - 40,
      align: 'center',
    });
    doc.fillColor(COLORS.slate).font('Helvetica').fontSize(9.5).text(
      'Once the Vice Principal or Academic Coordinator schedules teaching periods, this weekly grid will populate automatically.',
      M + 20,
      startY + 80,
      { width: CW - 40, align: 'center' }
    );
  } else {
    // Build period time map
    const periodTimes = new Map<number, string>();
    for (const p of periodNums) {
      const sample = opts.entries.find((e) => Number(e.period_number) === p);
      periodTimes.set(p, sample ? `${sample.start_time || ''}-${sample.end_time || ''}` : '');
    }

    const dayColW = 78;
    const colW = (CW - dayColW) / periodNums.length;
    const headH = 34;
    const rowH = Math.min(82, (gridH - headH) / days.length);

    // Header Row
    doc.rect(M, startY, dayColW, headH).fill(COLORS.navy);
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(8.5).text('DAY', M + 6, startY + 12, {
      width: dayColW - 12,
      align: 'center',
    });

    periodNums.forEach((p, idx) => {
      const cx = M + dayColW + idx * colW;
      doc.rect(cx, startY, colW, headH).fillAndStroke(COLORS.blue, '#1e40af');
      doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(8.5).text(`Period ${p}`, cx + 4, startY + 7, {
        width: colW - 8,
        align: 'center',
        lineBreak: false,
      });
      doc.fillColor('#dbeafe').font('Helvetica').fontSize(7).text(pdfSafe(periodTimes.get(p) || ''), cx + 4, startY + 20, {
        width: colW - 8,
        align: 'center',
        lineBreak: false,
      });
    });

    // Day Rows
    days.forEach((day, dIdx) => {
      const ry = startY + headH + dIdx * rowH;
      doc.rect(M, ry, dayColW, rowH).fillAndStroke(dIdx % 2 === 0 ? '#f1f5f9' : '#e2e8f0', COLORS.border);
      doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(9).text(day, M + 6, ry + rowH / 2 - 5, {
        width: dayColW - 12,
        align: 'center',
      });

      periodNums.forEach((p, pIdx) => {
        const cx = M + dayColW + pIdx * colW;
        const matches = opts.entries.filter((e) => e.day_of_week === day && Number(e.period_number) === p);

        if (matches.length === 0) {
          doc.rect(cx, ry, colW, rowH).fillAndStroke(dIdx % 2 === 0 ? COLORS.white : COLORS.bgSoft, COLORS.borderLight);
          doc.fillColor('#cbd5e1').font('Helvetica').fontSize(7.5).text('-', cx + 4, ry + rowH / 2 - 4, {
            width: colW - 8,
            align: 'center',
          });
          return;
        }

        const slot = matches[0];
        const cellFill = opts.cellMode === 'teacher' ? COLORS.emeraldSoft : COLORS.blueSoft;
        const accent = opts.cellMode === 'teacher' ? COLORS.emerald : COLORS.blue;

        doc.rect(cx, ry, colW, rowH).fillAndStroke(cellFill, COLORS.border);
        doc.rect(cx, ry, colW, 3).fill(accent);

        const subjectLabel = pdfSafe(slot.subject_name || slot.subject_code || 'Lesson');
        const fontSize = colW < 95 ? 7 : 8;
        doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(fontSize).text(subjectLabel, cx + 5, ry + 8, {
          width: colW - 10,
          height: rowH * 0.42,
          ellipsis: true,
        });

        const secondLine =
          opts.cellMode === 'teacher'
            ? pdfSafe([slot.class_level_name, slot.section_name].filter(Boolean).join(' - ') || 'Class')
            : pdfSafe(slot.teacher_name || 'Staff TBA');

        doc.fillColor(accent).font('Helvetica-Bold').fontSize(colW < 95 ? 6.2 : 6.9).text(secondLine, cx + 5, ry + rowH * 0.52, {
          width: colW - 10,
          ellipsis: true,
          lineBreak: false,
        });

        const metaParts = [
          slot.room_number ? `Rm ${pdfSafe(slot.room_number)}` : '',
          slot.start_time && slot.end_time ? `${slot.start_time}-${slot.end_time}` : '',
        ].filter(Boolean);
        if (metaParts.length > 0) {
          doc.fillColor(COLORS.muted).font('Helvetica').fontSize(6.1).text(metaParts.join(' | '), cx + 5, ry + rowH - 13, {
            width: colW - 10,
            ellipsis: true,
            lineBreak: false,
          });
        }
        if (matches.length > 1) {
          doc.fillColor(COLORS.goldDark).font('Helvetica-Bold').fontSize(5.8).text(`+${matches.length - 1} more`, cx + 5, ry + rowH - 22, {
            width: colW - 10,
            align: 'right',
          });
        }
      });
    });
  }

  // Footer
  doc.moveTo(M, PAGE_H - 34).lineTo(PAGE_W - M, PAGE_H - 34).lineWidth(0.75).strokeColor(COLORS.border).stroke();
  const generatedAt = new Date().toISOString().slice(0, 10);
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7.5).text(
    pdfSafe(`Official Timetable | ${opts.schoolName} | Generated ${generatedAt} | https://krr-global-system.vercel.app`),
    M,
    PAGE_H - 24,
    { width: CW - 120, lineBreak: false }
  );
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(7.5).text(
    `Page ${opts.pageNum} of ${opts.totalPages}`,
    PAGE_W - M - 110,
    PAGE_H - 24,
    { width: 110, align: 'right', lineBreak: false }
  );
}

export async function generateTimetablePdf(opts: TimetablePdfOptions): Promise<Buffer> {
  const rawBuf = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 0,
      autoFirstPage: false,
      compress: true,
      info: {
        Title: pdfSafe(`${opts.schoolName} - ${opts.subjectTitle}`),
        Author: pdfSafe(opts.schoolName),
        Subject: 'Official Teaching Timetable',
        Keywords: 'Timetable, Schedule, Teaching, Class, KRR Global',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const yearLabel = opts.academicYearLabel || opts.entries[0]?.academic_year_name || 'Current Academic Year';

    if (opts.mode === 'master') {
      const grouped = new Map<string, { label: string; level: string; entries: TimetablePdfEntry[] }>();
      for (const e of opts.entries) {
        const key = String(e.class_section_id || e.section_name || 'unassigned');
        if (!grouped.has(key)) {
          grouped.set(key, {
            label: [e.class_level_name, e.section_name].filter(Boolean).join(' - ') || 'Class Section',
            level: e.education_level_code ? String(e.education_level_code).toUpperCase() : 'ALL LEVELS',
            entries: [],
          });
        }
        grouped.get(key)!.entries.push(e);
      }

      const groups = Array.from(grouped.values()).sort((a, b) => a.label.localeCompare(b.label));
      if (groups.length === 0) {
        drawGridPage(doc, {
          pageNum: 1,
          totalPages: 1,
          schoolName: opts.schoolName,
          badgeLabel: 'Master Teaching Timetable',
          title: opts.subjectTitle || 'Master School Timetable',
          subtitle: opts.subjectSubtitle || 'No scheduled teaching periods on record',
          academicYearLabel: yearLabel,
          entries: [],
          cellMode: 'class',
        });
      } else {
        groups.forEach((g, idx) => {
          drawGridPage(doc, {
            pageNum: idx + 1,
            totalPages: groups.length,
            schoolName: opts.schoolName,
            badgeLabel: `Master Timetable | ${g.level}`,
            title: g.label,
            subtitle: opts.subjectSubtitle || `Weekly class teaching schedule (${g.entries.length} periods)`,
            academicYearLabel: yearLabel,
            entries: g.entries,
            cellMode: 'class',
          });
        });
      }
    } else {
      drawGridPage(doc, {
        pageNum: 1,
        totalPages: 1,
        schoolName: opts.schoolName,
        badgeLabel: opts.mode === 'teacher' ? 'Teacher Weekly Teaching Timetable' : 'Class / Student Weekly Timetable',
        title: opts.subjectTitle,
        subtitle: opts.subjectSubtitle || (opts.mode === 'teacher' ? 'Personal weekly teaching schedule' : 'Official weekly class timetable'),
        academicYearLabel: yearLabel,
        entries: opts.entries,
        cellMode: opts.mode,
      });
    }

    doc.end();
  });

  if (!rawBuf || rawBuf.length < 100 || rawBuf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Generated timetable PDF failed integrity verification.');
  }
  return rawBuf;
}
