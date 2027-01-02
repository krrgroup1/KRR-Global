import PDFDocument from 'pdfkit';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

export type AiExportFormat =
  | 'pdf'
  | 'pdf_handout'
  | 'pdf_landscape'
  | 'docx'
  | 'html'
  | 'csv'
  | 'md'
  | 'txt';

export interface AiDocumentExportInput {
  title: string;
  content: string;
  format: AiExportFormat;
  schoolName?: string;
  schoolMotto?: string;
  authorName?: string;
  portalLabel?: string; // 'AI Study Tutor' | 'AI Lesson Prep'
  subjectName?: string;
  classLevelName?: string;
  language?: 'en' | 'fr' | 'bilingual';
  generatedAt?: string;
}

type MdBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'code'; language: string; code: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'blockquote'; text: string }
  | { type: 'hr' };

function stripInlineMd(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/_(.+?)_/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((c) => c.trim());
}

function isSeparatorRow(line: string): boolean {
  const t = line.trim();
  if (!t.includes('-')) return false;
  return /^\|?[\s:|-]+\|?$/.test(t) && splitTableRow(t).every((c) => /^:?-{2,}:?$/.test(c) || c === '');
}

export function parseMarkdownBlocks(raw: string): MdBlock[] {
  const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: MdBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', language: lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      blocks.push({ type: 'heading', level: headingMatch[1].length, text: headingMatch[2].trim() });
      i++;
      continue;
    }

    // GFM Table
    if (trimmed.includes('|') && i + 1 < lines.length && isSeparatorRow(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', text: qLines.join(' ') });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (join contiguous plain lines)
    const pLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isSeparatorRow(lines[i + 1]))
    ) {
      pLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'paragraph', text: pLines.join(' ') });
  }

  return blocks;
}

function parseInlineRunsDocx(text: string, sizeHalfPt = 20, color = '1E293B'): TextRun[] {
  const tokens: TextRun[] = [];
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(new TextRun({ text: text.slice(lastIndex, match.index), size: sizeHalfPt, color }));
    }
    const seg = match[0];
    if (seg.startsWith('**') || seg.startsWith('__')) {
      tokens.push(new TextRun({ text: seg.slice(2, -2), bold: true, size: sizeHalfPt, color }));
    } else if (seg.startsWith('`')) {
      tokens.push(
        new TextRun({
          text: seg.slice(1, -1),
          font: 'Courier New',
          size: Math.max(16, sizeHalfPt - 2),
          color: '0F172A',
          shading: { type: ShadingType.CLEAR, fill: 'F1F5F9' },
        })
      );
    } else if (seg.startsWith('*')) {
      tokens.push(new TextRun({ text: seg.slice(1, -1), italics: true, size: sizeHalfPt, color }));
    }
    lastIndex = match.index + seg.length;
  }

  if (lastIndex < text.length) {
    tokens.push(new TextRun({ text: text.slice(lastIndex), size: sizeHalfPt, color }));
  }

  return tokens.length > 0 ? tokens : [new TextRun({ text: text || ' ', size: sizeHalfPt, color })];
}

function formatInlineHtml(text: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

export function extractCsvFromMarkdown(content: string): string {
  const blocks = parseMarkdownBlocks(content);
  const tableBlocks = blocks.filter((b): b is Extract<MdBlock, { type: 'table' }> => b.type === 'table');
  const esc = (v: string) => `"${String(stripInlineMd(v)).replace(/"/g, '""')}"`;

  if (tableBlocks.length === 0) {
    const lines = String(content || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    return '\uFEFF' + ['Line,Content', ...lines.map((l, idx) => `${idx + 1},${esc(l)}`)].join('\n');
  }

  const out: string[] = [];
  tableBlocks.forEach((tbl, tIdx) => {
    if (tIdx > 0) out.push('');
    out.push(tbl.headers.map(esc).join(','));
    tbl.rows.forEach((r) => out.push(r.map(esc).join(',')));
  });
  return '\uFEFF' + out.join('\n');
}

export function buildAiHtmlExport(input: AiDocumentExportInput): string {
  const blocks = parseMarkdownBlocks(input.content);
  const dateStr = (input.generatedAt || new Date().toISOString()).slice(0, 10);
  const metaParts = [
    input.portalLabel,
    input.subjectName ? `Subject: ${input.subjectName}` : '',
    input.classLevelName ? `Class: ${input.classLevelName}` : '',
    input.authorName ? `By: ${input.authorName}` : '',
    `Date: ${dateStr}`,
  ].filter(Boolean);

  const bodyHtml = blocks
    .map((b) => {
      switch (b.type) {
        case 'heading': {
          const tag = `h${Math.min(6, Math.max(1, b.level))}`;
          return `<${tag}>${formatInlineHtml(b.text)}</${tag}>`;
        }
        case 'paragraph':
          return `<p>${formatInlineHtml(b.text)}</p>`;
        case 'blockquote':
          return `<blockquote>${formatInlineHtml(b.text)}</blockquote>`;
        case 'hr':
          return '<hr />';
        case 'code':
          return `<pre><code>${escapeHtml(b.code)}</code></pre>`;
        case 'list': {
          const tag = b.ordered ? 'ol' : 'ul';
          const items = b.items.map((it) => `<li>${formatInlineHtml(it)}</li>`).join('');
          return `<${tag}>${items}</${tag}>`;
        }
        case 'table': {
          const thead = `<thead><tr>${b.headers.map((h) => `<th>${formatInlineHtml(h)}</th>`).join('')}</tr></thead>`;
          const tbody = `<tbody>${b.rows
            .map((r) => `<tr>${r.map((c) => `<td>${formatInlineHtml(c)}</td>`).join('')}</tr>`)
            .join('')}</tbody>`;
          return `<table>${thead}${tbody}</table>`;
        }
      }
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="${input.language === 'fr' ? 'fr' : 'en'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(input.title)}</title>
  <style>
    @page { size: A4; margin: 18mm 16mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; line-height: 1.55; font-size: 11pt; margin: 0; padding: 24px; max-width: 820px; margin-inline: auto; }
    .header { border-bottom: 2px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 18px; }
    .school { font-size: 10pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #1e3a8a; }
    .motto { font-size: 8.5pt; color: #475569; margin: 2px 0 8px; }
    h1.doc-title { font-size: 16pt; margin: 0 0 6px; color: #0f172a; }
    .meta { font-size: 8.5pt; color: #475569; }
    h1, h2, h3, h4, h5, h6 { color: #0f172a; margin-top: 16px; margin-bottom: 6px; page-break-after: avoid; }
    h2 { font-size: 13pt; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; color: #1e3a8a; }
    h3 { font-size: 11.5pt; }
    p { margin: 6px 0; }
    ul, ol { margin: 6px 0 10px; padding-left: 22px; }
    li { margin: 3px 0; }
    blockquote { border-left: 3px solid #1e3a8a; background: #f8fafc; padding: 8px 12px; margin: 10px 0; color: #334155; }
    code { font-family: "Courier New", monospace; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; font-size: 9.5pt; }
    pre { background: #0f172a; color: #f8fafc; padding: 12px; border-radius: 6px; overflow-x: auto; font-size: 9pt; page-break-inside: avoid; }
    pre code { background: transparent; color: inherit; padding: 0; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 9.5pt; page-break-inside: auto; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #1e3a8a; color: #ffffff; font-weight: 700; }
    tr:nth-child(even) td { background: #f8fafc; }
    hr { border: none; border-top: 1px solid #cbd5e1; margin: 16px 0; }
    .footer { margin-top: 24px; padding-top: 8px; border-top: 1px solid #cbd5e1; font-size: 8pt; color: #64748b; display: flex; justify-content: space-between; }
    @media print { body { padding: 0; max-width: none; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="school">${escapeHtml(input.schoolName || 'KRR GLOBAL School Management Platform')}</div>
    ${input.schoolMotto ? `<div class="motto">${escapeHtml(input.schoolMotto)}</div>` : ''}
    <h1 class="doc-title">${escapeHtml(input.title)}</h1>
    <div class="meta">${metaParts.map(escapeHtml).join(' · ')}</div>
  </div>
  ${bodyHtml}
  <div class="footer">
    <span>${escapeHtml(input.schoolName || 'KRR GLOBAL')} — ${escapeHtml(input.portalLabel || 'Academic AI Export')}</span>
    <span>Generated ${escapeHtml(dateStr)}</span>
  </div>
</body>
</html>`;
}

export async function generateAiPdfBuffer(
  input: AiDocumentExportInput,
  variant: 'pdf' | 'pdf_handout' | 'pdf_landscape'
): Promise<Buffer> {
  const isLandscape = variant === 'pdf_landscape';
  const isHandout = variant === 'pdf_handout';
  const margin = isHandout ? 32 : 44;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: isLandscape ? 'landscape' : 'portrait',
      margin,
      bufferPages: true,
      info: {
        Title: input.title,
        Author: input.authorName || input.schoolName || 'KRR GLOBAL',
        Creator: 'KRR GLOBAL Academic Portal',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const contentWidth = doc.page.width - margin * 2;
    const baseSize = isHandout ? 8.5 : 10;
    const dateStr = (input.generatedAt || new Date().toISOString()).slice(0, 10);

    // Header band
    doc.rect(margin, margin - 8, contentWidth, 4).fill('#1e3a8a');
    doc.y = margin + 4;
    doc
      .font('Helvetica-Bold')
      .fontSize(isHandout ? 8.5 : 9.5)
      .fillColor('#1e3a8a')
      .text(String(input.schoolName || 'KRR GLOBAL').toUpperCase(), margin, doc.y, {
        width: contentWidth,
      });

    if (input.schoolMotto && !isHandout) {
      doc.font('Helvetica-Oblique').fontSize(8).fillColor('#64748b').text(input.schoolMotto, { width: contentWidth });
    }

    doc
      .font('Helvetica-Bold')
      .fontSize(isHandout ? 13 : 16)
      .fillColor('#0f172a')
      .text(input.title, { width: contentWidth });

    const metaParts = [
      input.portalLabel,
      input.subjectName ? `Subject: ${input.subjectName}` : '',
      input.classLevelName ? `Class: ${input.classLevelName}` : '',
      input.authorName ? `By: ${input.authorName}` : '',
      `Date: ${dateStr}`,
    ].filter(Boolean);
    doc
      .font('Helvetica')
      .fontSize(isHandout ? 7.5 : 8.5)
      .fillColor('#475569')
      .text(metaParts.join('  |  '), { width: contentWidth });

    doc.moveDown(0.4);
    doc
      .strokeColor('#cbd5e1')
      .lineWidth(0.75)
      .moveTo(margin, doc.y)
      .lineTo(margin + contentWidth, doc.y)
      .stroke();
    doc.moveDown(0.6);

    const ensureSpace = (needed: number) => {
      if (doc.y + needed > doc.page.height - margin - 22) {
        doc.addPage();
      }
    };

    const blocks = parseMarkdownBlocks(input.content);

    for (const block of blocks) {
      if (block.type === 'heading') {
        const sizeMap: Record<number, number> = isHandout
          ? { 1: 11.5, 2: 10.5, 3: 9.5, 4: 9, 5: 8.5, 6: 8.5 }
          : { 1: 14, 2: 12.5, 3: 11, 4: 10.2, 5: 9.5, 6: 9.5 };
        ensureSpace(26);
        doc.moveDown(0.35);
        doc
          .font('Helvetica-Bold')
          .fontSize(sizeMap[block.level] || 10.5)
          .fillColor(block.level <= 2 ? '#1e3a8a' : '#0f172a')
          .text(stripInlineMd(block.text), margin, doc.y, { width: contentWidth });
        if (block.level <= 2) {
          doc
            .strokeColor('#e2e8f0')
            .lineWidth(0.5)
            .moveTo(margin, doc.y + 2)
            .lineTo(margin + contentWidth, doc.y + 2)
            .stroke();
          doc.y += 4;
        }
        doc.moveDown(0.2);
      } else if (block.type === 'paragraph') {
        ensureSpace(16);
        doc
          .font('Helvetica')
          .fontSize(baseSize)
          .fillColor('#1e293b')
          .text(stripInlineMd(block.text), margin, doc.y, {
            width: contentWidth,
            lineGap: isHandout ? 1.5 : 2.5,
          });
        doc.moveDown(0.35);
      } else if (block.type === 'blockquote') {
        const text = stripInlineMd(block.text);
        const h = doc.heightOfString(text, { width: contentWidth - 18 });
        ensureSpace(h + 12);
        const y0 = doc.y;
        doc.rect(margin, y0, contentWidth, h + 10).fill('#f8fafc');
        doc.rect(margin, y0, 3, h + 10).fill('#1e3a8a');
        doc
          .font('Helvetica-Oblique')
          .fontSize(baseSize - 0.5)
          .fillColor('#334155')
          .text(text, margin + 10, y0 + 5, { width: contentWidth - 18 });
        doc.y = y0 + h + 14;
      } else if (block.type === 'hr') {
        ensureSpace(12);
        doc.moveDown(0.3);
        doc
          .strokeColor('#cbd5e1')
          .lineWidth(0.5)
          .moveTo(margin, doc.y)
          .lineTo(margin + contentWidth, doc.y)
          .stroke();
        doc.moveDown(0.45);
      } else if (block.type === 'list') {
        block.items.forEach((item, idx) => {
          const marker = block.ordered ? `${idx + 1}.` : '•';
          const text = stripInlineMd(item);
          ensureSpace(14);
          const y0 = doc.y;
          doc
            .font('Helvetica-Bold')
            .fontSize(baseSize)
            .fillColor('#1e3a8a')
            .text(marker, margin + 4, y0, { width: 16 });
          doc
            .font('Helvetica')
            .fontSize(baseSize)
            .fillColor('#1e293b')
            .text(text, margin + 20, y0, {
              width: contentWidth - 20,
              lineGap: isHandout ? 1 : 2,
            });
          doc.moveDown(0.15);
        });
        doc.moveDown(0.25);
      } else if (block.type === 'code') {
        const codeLines = block.code.split('\n');
        doc.font('Courier').fontSize(isHandout ? 7.2 : 8);
        const lineH = isHandout ? 10 : 11.5;
        const boxH = Math.max(20, codeLines.length * lineH + 14);
        ensureSpace(Math.min(boxH, 160));
        const y0 = doc.y;
        doc.rect(margin, y0, contentWidth, boxH).fill('#0f172a');
        doc.fillColor('#e2e8f0').text(block.code, margin + 8, y0 + 7, {
          width: contentWidth - 16,
          lineGap: 1.5,
        });
        doc.y = y0 + boxH + 8;
      } else if (block.type === 'table') {
        const colCount = Math.max(1, block.headers.length);
        const colW = contentWidth / colCount;
        const fontSize = isHandout ? 7 : Math.min(8.5, Math.max(6.8, 52 / Math.max(colCount, 4)));

        const drawHeaderRow = () => {
          doc.font('Helvetica-Bold').fontSize(fontSize);
          const headerHeights = block.headers.map((h) =>
            doc.heightOfString(stripInlineMd(h), { width: colW - 8 })
          );
          const rowH = Math.max(18, Math.max(...headerHeights) + 8);
          ensureSpace(rowH + 16);
          const y0 = doc.y;
          doc.rect(margin, y0, contentWidth, rowH).fill('#1e3a8a');
          block.headers.forEach((h, ci) => {
            doc
              .fillColor('#ffffff')
              .text(stripInlineMd(h), margin + ci * colW + 4, y0 + 4, { width: colW - 8 });
          });
          doc.y = y0 + rowH;
        };

        ensureSpace(36);
        drawHeaderRow();

        block.rows.forEach((row, ri) => {
          doc.font('Helvetica').fontSize(fontSize);
          const cellHeights = block.headers.map((_, ci) =>
            doc.heightOfString(stripInlineMd(row[ci] || ''), { width: colW - 8 })
          );
          const rowH = Math.max(16, Math.max(...cellHeights) + 8);
          if (doc.y + rowH > doc.page.height - margin - 24) {
            doc.addPage();
            drawHeaderRow();
          }
          const y0 = doc.y;
          doc.rect(margin, y0, contentWidth, rowH).fill(ri % 2 === 0 ? '#ffffff' : '#f8fafc');
          doc.strokeColor('#cbd5e1').lineWidth(0.4).rect(margin, y0, contentWidth, rowH).stroke();
          block.headers.forEach((_, ci) => {
            const x = margin + ci * colW;
            if (ci > 0) {
              doc.strokeColor('#e2e8f0').lineWidth(0.4).moveTo(x, y0).lineTo(x, y0 + rowH).stroke();
            }
            doc
              .fillColor('#1e293b')
              .text(stripInlineMd(row[ci] || ''), x + 4, y0 + 4, { width: colW - 8 });
          });
          doc.y = y0 + rowH;
        });
        doc.moveDown(0.5);
      }
    }

    // Add page numbers & footer on every page
    const range = doc.bufferedPageRange();
    for (let pi = range.start; pi < range.start + range.count; pi++) {
      doc.switchToPage(pi);
      const fy = doc.page.height - margin + 6;
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor('#64748b')
        .text(`${input.schoolName || 'KRR GLOBAL'} · ${input.portalLabel || 'Academic Export'}`, margin, fy, {
          width: contentWidth * 0.7,
          lineBreak: false,
        })
        .text(`Page ${pi + 1} of ${range.count}`, margin + contentWidth * 0.7, fy, {
          width: contentWidth * 0.3,
          align: 'right',
          lineBreak: false,
        });
    }

    doc.end();
  });
}

export async function generateAiDocxBuffer(input: AiDocumentExportInput): Promise<Buffer> {
  const blocks = parseMarkdownBlocks(input.content);
  const dateStr = (input.generatedAt || new Date().toISOString()).slice(0, 10);
  const metaParts = [
    input.portalLabel,
    input.subjectName ? `Subject: ${input.subjectName}` : '',
    input.classLevelName ? `Class: ${input.classLevelName}` : '',
    input.authorName ? `By: ${input.authorName}` : '',
    `Date: ${dateStr}`,
  ].filter(Boolean);

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      children: [
        new TextRun({
          text: String(input.schoolName || 'KRR GLOBAL').toUpperCase(),
          bold: true,
          size: 20,
          color: '1E3A8A',
        }),
      ],
      spacing: { after: 60 },
    }),
    new Paragraph({
      text: input.title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 80 },
    }),
    new Paragraph({
      children: [new TextRun({ text: metaParts.join('  |  '), size: 17, color: '475569' })],
      border: { bottom: { color: '1E3A8A', space: 6, style: BorderStyle.SINGLE, size: 12 } },
      spacing: { after: 200 },
    }),
  ];

  const headingMap: Record<number, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
    1: HeadingLevel.HEADING_1,
    2: HeadingLevel.HEADING_2,
    3: HeadingLevel.HEADING_3,
    4: HeadingLevel.HEADING_4,
    5: HeadingLevel.HEADING_5,
    6: HeadingLevel.HEADING_6,
  };

  for (const block of blocks) {
    if (block.type === 'heading') {
      children.push(
        new Paragraph({
          text: stripInlineMd(block.text),
          heading: headingMap[block.level] || HeadingLevel.HEADING_2,
          spacing: { before: 180, after: 80 },
        })
      );
    } else if (block.type === 'paragraph') {
      children.push(
        new Paragraph({
          children: parseInlineRunsDocx(block.text, 21),
          spacing: { after: 100 },
        })
      );
    } else if (block.type === 'blockquote') {
      children.push(
        new Paragraph({
          children: parseInlineRunsDocx(block.text, 20, '334155'),
          indent: { left: 360 },
          border: { left: { color: '1E3A8A', space: 10, style: BorderStyle.SINGLE, size: 18 } },
          shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
          spacing: { before: 80, after: 100 },
        })
      );
    } else if (block.type === 'hr') {
      children.push(
        new Paragraph({
          border: { bottom: { color: 'CBD5E1', space: 4, style: BorderStyle.SINGLE, size: 6 } },
          spacing: { before: 100, after: 100 },
        })
      );
    } else if (block.type === 'list') {
      block.items.forEach((item, idx) => {
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: block.ordered ? `${idx + 1}. ` : '• ', bold: true, color: '1E3A8A', size: 20 }),
              ...parseInlineRunsDocx(item, 20),
            ],
            indent: { left: 360, hanging: 180 },
            spacing: { after: 55 },
          })
        );
      });
    } else if (block.type === 'code') {
      block.code.split('\n').forEach((line) => {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: line || ' ', font: 'Courier New', size: 17, color: '0F172A' })],
            shading: { type: ShadingType.CLEAR, fill: 'F1F5F9' },
            indent: { left: 200, right: 200 },
            spacing: { after: 20 },
          })
        );
      });
      children.push(new Paragraph({ text: '', spacing: { after: 80 } }));
    } else if (block.type === 'table') {
      const colCount = Math.max(1, block.headers.length);
      const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
      const borders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder };

      const headerRow = new TableRow({
        tableHeader: true,
        children: block.headers.map(
          (h) =>
            new TableCell({
              borders,
              shading: { type: ShadingType.CLEAR, fill: '1E3A8A' },
              width: { size: Math.floor(100 / colCount), type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  children: [new TextRun({ text: stripInlineMd(h), bold: true, color: 'FFFFFF', size: 18 })],
                  spacing: { before: 40, after: 40 },
                }),
              ],
            })
        ),
      });

      const bodyRows = block.rows.map(
        (row, ri) =>
          new TableRow({
            children: block.headers.map(
              (_, ci) =>
                new TableCell({
                  borders,
                  shading: { type: ShadingType.CLEAR, fill: ri % 2 === 0 ? 'FFFFFF' : 'F8FAFC' },
                  width: { size: Math.floor(100 / colCount), type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({
                      children: parseInlineRunsDocx(row[ci] || '', 18),
                      spacing: { before: 30, after: 30 },
                    }),
                  ],
                })
            ),
          })
      );

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [headerRow, ...bodyRows],
        })
      );
      children.push(new Paragraph({ text: '', spacing: { after: 100 } }));
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.PORTRAIT },
            margin: { top: 900, right: 900, bottom: 900, left: 900 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${input.schoolName || 'KRR GLOBAL'} — ${input.portalLabel || 'Academic AI'}`,
                    size: 16,
                    color: '64748B',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: 'Page ', size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '64748B' }),
                  new TextRun({ text: ' of ', size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}

export async function exportAiDocument(
  input: AiDocumentExportInput
): Promise<{ buffer: Buffer; mimeType: string; extension: string }> {
  switch (input.format) {
    case 'pdf':
    case 'pdf_handout':
    case 'pdf_landscape':
      return {
        buffer: await generateAiPdfBuffer(input, input.format),
        mimeType: 'application/pdf',
        extension: 'pdf',
      };
    case 'docx':
      return {
        buffer: await generateAiDocxBuffer(input),
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extension: 'docx',
      };
    case 'html':
      return {
        buffer: Buffer.from(buildAiHtmlExport(input), 'utf-8'),
        mimeType: 'text/html; charset=utf-8',
        extension: 'html',
      };
    case 'csv':
      return {
        buffer: Buffer.from(extractCsvFromMarkdown(input.content), 'utf-8'),
        mimeType: 'text/csv; charset=utf-8',
        extension: 'csv',
      };
    case 'md':
      return {
        buffer: Buffer.from(`# ${input.title}\n\n${input.content}`, 'utf-8'),
        mimeType: 'text/markdown; charset=utf-8',
        extension: 'md',
      };
    case 'txt':
    default: {
      const plain = parseMarkdownBlocks(input.content)
        .map((b) => {
          if (b.type === 'heading') return `\n${stripInlineMd(b.text).toUpperCase()}\n${'-'.repeat(Math.min(60, b.text.length))}`;
          if (b.type === 'paragraph' || b.type === 'blockquote') return stripInlineMd(b.text);
          if (b.type === 'list') return b.items.map((it, i) => `${b.ordered ? `${i + 1}.` : '-'} ${stripInlineMd(it)}`).join('\n');
          if (b.type === 'code') return b.code;
          if (b.type === 'table') return [b.headers.join(' | '), ...b.rows.map((r) => r.join(' | '))].join('\n');
          return '---';
        })
        .join('\n\n');
      return {
        buffer: Buffer.from(`${input.title}\n${'='.repeat(Math.min(60, input.title.length))}\n\n${plain}`, 'utf-8'),
        mimeType: 'text/plain; charset=utf-8',
        extension: 'txt',
      };
    }
  }
}
