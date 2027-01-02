import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import JSZip from 'jszip';

export const AI_ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'application/pdf': '.pdf',
  'application/x-pdf': '.pdf',
  'application/acrobat': '.pdf',
  'applications/vnd.pdf': '.pdf',
  'text/pdf': '.pdf',
  'text/x-pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const EXT_FALLBACK_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.dll', '.bat', '.cmd', '.sh', '.bash', '.ps1', '.msi', '.js', '.mjs', '.cjs',
  '.ts', '.php', '.py', '.rb', '.jar', '.vbs', '.scr', '.com', '.pif', '.html', '.htm', '.svg',
]);

export type ExtractionStatus =
  | 'ready'
  | 'ocr_required'
  | 'unsupported'
  | 'corrupted'
  | 'password_protected'
  | 'failed';

export interface ValidatedAiUpload {
  buffer: Buffer;
  safeFileName: string;
  mimeType: string;
  ext: string;
  sha256: string;
  isImage: boolean;
  isPdf: boolean;
}

export interface DocumentExtractionResult {
  extractedText: string;
  extractionStatus: ExtractionStatus;
  extractionNote: string;
  pageCount: number;
  truncated: boolean;
}

const MAX_EXTRACTED_CHARS = 18_000;

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, d) => {
      const code = Number(d);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&amp;/g, '&');
}

function stripXmlTags(xml: string): string {
  return decodeXmlEntities(
    xml
      .replace(/<w:p[^>]*>/g, '\n')
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<w:br[^>]*\/>/g, '\n')
      .replace(/<a:p[^>]*>/g, '\n')
      .replace(/<a:br[^>]*\/>/g, '\n')
      .replace(/<\/row>/g, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function validateAiFileUpload(params: {
  fileName: string;
  mimeType: string;
  base64Content: string;
  maxBytes?: number;
}): ValidatedAiUpload {
  const maxBytes = Math.min(12 * 1024 * 1024, Math.max(1024, params.maxBytes ?? 10 * 1024 * 1024));
  const rawName = String(params.fileName || '').trim();
  if (!rawName) {
    throw Object.assign(new Error('File name is required.'), { status: 400, code: 'FILE_NAME_REQUIRED' });
  }

  const origExt = path.extname(rawName).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(origExt)) {
    throw Object.assign(
      new Error(`File type "${origExt}" is blocked for security reasons.`),
      { status: 400, code: 'FILE_TYPE_BLOCKED' }
    );
  }

  let cleanMime = String(params.mimeType || '').split(';')[0].trim().toLowerCase();
  if ((!cleanMime || cleanMime === 'application/octet-stream') && EXT_FALLBACK_MIME[origExt]) {
    cleanMime = EXT_FALLBACK_MIME[origExt];
  }
  const PDF_MIME_ALIASES = new Set([
    'application/pdf',
    'application/x-pdf',
    'application/acrobat',
    'applications/vnd.pdf',
    'text/pdf',
    'text/x-pdf',
  ]);
  const canonicalMime =
    cleanMime === 'image/jpg'
      ? 'image/jpeg'
      : PDF_MIME_ALIASES.has(cleanMime)
      ? 'application/pdf'
      : cleanMime;
  const expectedExt = AI_ALLOWED_MIME_TO_EXT[cleanMime] || (canonicalMime === 'application/pdf' ? '.pdf' : undefined);
  if (!expectedExt) {
    throw Object.assign(
      new Error('Unsupported file format. Allowed: PDF, DOC, DOCX, TXT, CSV, XLSX, PPT, PPTX, JPG, JPEG, PNG, WEBP.'),
      { status: 400, code: 'UNSUPPORTED_MIME_TYPE' }
    );
  }

  const cleanBase64 = String(params.base64Content || '').includes(',')
    ? String(params.base64Content).split(',')[1]
    : String(params.base64Content || '');
  let buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    throw Object.assign(new Error('Uploaded file is empty.'), { status: 400, code: 'EMPTY_FILE' });
  }
  if (buffer.length > maxBytes) {
    throw Object.assign(
      new Error(`File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`),
      { status: 413, code: 'FILE_TOO_LARGE' }
    );
  }

  // Block executables & scripts disguised with document extensions
  if (buffer.length >= 2 && buffer.subarray(0, 2).toString('ascii') === 'MZ') {
    throw Object.assign(new Error('Executable files are strictly forbidden.'), { status: 400, code: 'MALICIOUS_SIGNATURE' });
  }
  if (buffer.length >= 4 && buffer[0] === 0x7f && buffer.subarray(1, 4).toString('ascii') === 'ELF') {
    throw Object.assign(new Error('Executable binaries are strictly forbidden.'), { status: 400, code: 'MALICIOUS_SIGNATURE' });
  }
  if (buffer.length >= 2 && buffer[0] === 0x23 && buffer[1] === 0x21) {
    throw Object.assign(new Error('Script files are strictly forbidden.'), { status: 400, code: 'MALICIOUS_SIGNATURE' });
  }

  // Magic-byte validation for binary formats
  if (canonicalMime === 'application/pdf') {
    // Some valid PDF generators prepend a BOM or whitespace before "%PDF-"; allow it within the first 1024 bytes.
    const pdfHeaderIdx = buffer.subarray(0, Math.min(buffer.length, 1024)).indexOf('%PDF-');
    if (pdfHeaderIdx === -1) {
      throw Object.assign(new Error('File content does not match a valid PDF signature.'), { status: 400, code: 'INVALID_PDF' });
    }
    if (pdfHeaderIdx > 0) {
      buffer = buffer.subarray(pdfHeaderIdx);
    }
  } else if (canonicalMime === 'image/png') {
    if (buffer.length < 8 || buffer[0] !== 0x89 || buffer.subarray(1, 4).toString('ascii') !== 'PNG') {
      throw Object.assign(new Error('File content does not match a valid PNG image.'), { status: 400, code: 'INVALID_IMAGE' });
    }
  } else if (canonicalMime === 'image/jpeg') {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      throw Object.assign(new Error('File content does not match a valid JPEG image.'), { status: 400, code: 'INVALID_IMAGE' });
    }
  } else if (canonicalMime === 'image/webp') {
    if (buffer.length < 12 || buffer.subarray(0, 4).toString('ascii') !== 'RIFF' || buffer.subarray(8, 12).toString('ascii') !== 'WEBP') {
      throw Object.assign(new Error('File content does not match a valid WEBP image.'), { status: 400, code: 'INVALID_IMAGE' });
    }
  } else if (
    expectedExt === '.docx' ||
    expectedExt === '.xlsx' ||
    expectedExt === '.pptx'
  ) {
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      throw Object.assign(new Error(`File content does not match a valid ${expectedExt.toUpperCase().slice(1)} document.`), {
        status: 400,
        code: 'INVALID_OFFICE_DOC',
      });
    }
  }

  const baseName = path
    .basename(rawName, origExt)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 64) || 'document';
  const safeFileName = `${baseName}${expectedExt}`;
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    buffer,
    safeFileName,
    mimeType: canonicalMime,
    ext: expectedExt,
    sha256,
    isImage: canonicalMime.startsWith('image/'),
    isPdf: canonicalMime === 'application/pdf',
  };
}

function clampText(text: string): { text: string; truncated: boolean } {
  const cleaned = text.replace(/\0/g, '').trim();
  if (cleaned.length <= MAX_EXTRACTED_CHARS) {
    return { text: cleaned, truncated: false };
  }
  return {
    text: cleaned.slice(0, MAX_EXTRACTED_CHARS) + '\n\n[Document truncated to fit context limit]',
    truncated: true,
  };
}

export async function extractDocumentTextForAi(file: ValidatedAiUpload): Promise<DocumentExtractionResult> {
  try {
    // Plain text / CSV
    if (file.ext === '.txt' || file.ext === '.csv') {
      const { text, truncated } = clampText(file.buffer.toString('utf8'));
      return {
        extractedText: text,
        extractionStatus: text ? 'ready' : 'corrupted',
        extractionNote: text
          ? truncated
            ? 'Text extracted (trimmed to fit context window).'
            : 'Text extracted successfully.'
          : 'File contains no readable text.',
        pageCount: 1,
        truncated,
      };
    }

    // Images are sent directly via multimodal vision input to Gemini
    if (file.isImage) {
      return {
        extractedText: '',
        extractionStatus: 'ready',
        extractionNote: 'Image ready for multimodal analysis and OCR when submitted.',
        pageCount: 1,
        truncated: false,
      };
    }

    // PDF extraction using pdfjs-dist with automatic native AI vision/document fallback
    if (file.isPdf) {
      const checkReadability = (sample: string): boolean => {
        const cleaned = sample.replace(/\s+/g, '');
        if (cleaned.length < 40) return false;
        let readable = 0;
        let replacement = 0;
        for (let i = 0; i < cleaned.length; i++) {
          const code = cleaned.charCodeAt(i);
          if (code === 0xfffd) {
            replacement++;
          } else if (
            (code >= 0x20 && code <= 0x7e) ||
            (code >= 0x00a0 && code <= 0x024f) || // Latin-1 / French accents / extended Latin
            (code >= 0x2000 && code <= 0x22ff) // Typography & common math symbols
          ) {
            readable++;
          }
        }
        return replacement / cleaned.length < 0.08 && readable / cleaned.length >= 0.72;
      };

      const runPdfjsPass = async (withResourceUrls: boolean) => {
        const pdfjsLib: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
        const options: Record<string, any> = {
          data: new Uint8Array(file.buffer),
          verbosity: 0,
          useSystemFonts: true,
          disableFontFace: true,
          isEvalSupported: false,
        };
        if (withResourceUrls) {
          const stdFontsDir = path.resolve(process.cwd(), 'node_modules/pdfjs-dist/standard_fonts');
          const cmapsDir = path.resolve(process.cwd(), 'node_modules/pdfjs-dist/cmaps');
          if (fs.existsSync(stdFontsDir)) {
            options.standardFontDataUrl = pathToFileURL(stdFontsDir + path.sep).href;
          }
          if (fs.existsSync(cmapsDir)) {
            options.cMapUrl = pathToFileURL(cmapsDir + path.sep).href;
            options.cMapPacked = true;
          }
        }
        const loadingTask = pdfjsLib.getDocument(options);
        try {
          const pdfDoc = await loadingTask.promise;
          const pageCount = Number(pdfDoc.numPages || 0);
          const maxPages = Math.min(pageCount, 30);
          const pages: string[] = [];

          for (let p = 1; p <= maxPages; p++) {
            const page = await pdfDoc.getPage(p);
            const textContent = await page.getTextContent();
            let pageText = '';
            for (const it of textContent.items || []) {
              const s = typeof (it as any)?.str === 'string' ? (it as any).str : '';
              if (s) {
                pageText += s;
                if (!(it as any)?.hasEOL && !/\s$/.test(s)) pageText += ' ';
              }
              if ((it as any)?.hasEOL && !pageText.endsWith('\n')) {
                pageText += '\n';
              }
            }
            const normalizedPage = pageText
              .replace(/[ \t]+\n/g, '\n')
              .replace(/[ \t]{2,}/g, ' ')
              .replace(/\n{3,}/g, '\n\n')
              .trim();
            if (normalizedPage) {
              pages.push(`[Page ${p}]\n${normalizedPage}`);
            }
            if (pages.join('\n\n').length >= MAX_EXTRACTED_CHARS) break;
          }

          return { raw: pages.join('\n\n').trim(), pageCount, maxPages };
        } finally {
          await loadingTask?.destroy?.().catch(() => {});
        }
      };

      const isPasswordErr = (err: any) => {
        const msg = String(err?.message || '').toLowerCase();
        return msg.includes('password') || msg.includes('encrypted') || err?.name === 'PasswordException';
      };

      let extractedPass: { raw: string; pageCount: number; maxPages: number } | null = null;
      let lastPdfErr: any = null;
      try {
        extractedPass = await runPdfjsPass(true);
      } catch (err1: any) {
        if (isPasswordErr(err1)) {
          return {
            extractedText: '',
            extractionStatus: 'password_protected',
            extractionNote: 'This PDF is password-protected. Please upload an unlocked copy.',
            pageCount: 0,
            truncated: false,
          };
        }
        lastPdfErr = err1;
        try {
          extractedPass = await runPdfjsPass(false);
        } catch (err2: any) {
          if (isPasswordErr(err2)) {
            return {
              extractedText: '',
              extractionStatus: 'password_protected',
              extractionNote: 'This PDF is password-protected. Please upload an unlocked copy.',
              pageCount: 0,
              truncated: false,
            };
          }
          lastPdfErr = err2;
        }
      }

      const pagesProcessed = extractedPass ? Math.max(1, Math.min(extractedPass.maxPages, extractedPass.pageCount)) : 0;
      const isSparseScannedPdf =
        Boolean(extractedPass) &&
        extractedPass!.pageCount > 0 &&
        extractedPass!.raw.replace(/\[Page \d+\]/g, '').replace(/\s+/g, '').length / pagesProcessed < 60;

      if (!extractedPass || !checkReadability(extractedPass.raw) || isSparseScannedPdf) {
        // Because the file already passed %PDF- validation and is not password-protected,
        // route the raw PDF straight to Gemini's native multimodal PDF reader instead of failing.
        const pageCount = extractedPass?.pageCount ?? 0;
        const reason = !extractedPass
          ? 'This PDF uses a layout or font encoding that could not be parsed as plain text.'
          : extractedPass.raw.length < 40 || isSparseScannedPdf
          ? 'This PDF appears scanned or contains mostly images/diagrams.'
          : 'This PDF contains custom font encoding or complex layout.';
        if (lastPdfErr) {
          console.warn('[aiDocumentService] Falling back to native AI PDF reader:', lastPdfErr?.message || lastPdfErr);
        }
        return {
          extractedText: extractedPass?.raw && checkReadability(extractedPass.raw) ? extractedPass.raw : '',
          extractionStatus: 'ocr_required',
          extractionNote: `${reason} It will be read directly by the AI document reader when you submit.`,
          pageCount,
          truncated: false,
        };
      }

      const { text, truncated } = clampText(extractedPass.raw);
      return {
        extractedText: text,
        extractionStatus: 'ready',
        extractionNote: `Extracted text from ${Math.min(extractedPass.maxPages, extractedPass.pageCount)} of ${extractedPass.pageCount} page(s)${truncated ? ' (trimmed to context limit)' : ''}.`,
        pageCount: extractedPass.pageCount,
        truncated,
      };
    }

    // DOCX extraction via JSZip
    if (file.ext === '.docx') {
      const zip = await JSZip.loadAsync(file.buffer);
      const docFile = zip.file('word/document.xml');
      if (!docFile) {
        return {
          extractedText: '',
          extractionStatus: 'corrupted',
          extractionNote: 'DOCX document body could not be located.',
          pageCount: 0,
          truncated: false,
        };
      }
      const xml = await docFile.async('string');
      const { text, truncated } = clampText(stripXmlTags(xml));
      return {
        extractedText: text,
        extractionStatus: text ? 'ready' : 'corrupted',
        extractionNote: text
          ? truncated
            ? 'DOCX text extracted (trimmed to context limit).'
            : 'DOCX text extracted successfully.'
          : 'No readable text found inside this DOCX file.',
        pageCount: 1,
        truncated,
      };
    }

    // PPTX extraction via JSZip
    if (file.ext === '.pptx') {
      const zip = await JSZip.loadAsync(file.buffer);
      const slideNames = Object.keys(zip.files)
        .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
        .sort((a, b) => {
          const na = Number(a.match(/slide(\d+)/)?.[1] || 0);
          const nb = Number(b.match(/slide(\d+)/)?.[1] || 0);
          return na - nb;
        });
      const slideTexts: string[] = [];
      for (const name of slideNames.slice(0, 40)) {
        const xml = await zip.file(name)!.async('string');
        const cleaned = stripXmlTags(xml);
        if (cleaned) {
          const num = name.match(/slide(\d+)/)?.[1] || '?';
          slideTexts.push(`[Slide ${num}]\n${cleaned}`);
        }
      }
      const { text, truncated } = clampText(slideTexts.join('\n\n'));
      return {
        extractedText: text,
        extractionStatus: text ? 'ready' : 'corrupted',
        extractionNote: text
          ? `Extracted text from ${slideNames.length} slide(s)${truncated ? ' (trimmed to context limit)' : ''}.`
          : 'No readable text found in this presentation.',
        pageCount: slideNames.length,
        truncated,
      };
    }

    // XLSX extraction via JSZip
    if (file.ext === '.xlsx') {
      const zip = await JSZip.loadAsync(file.buffer);
      const sharedStringsXml = await zip.file('xl/sharedStrings.xml')?.async('string');
      const sharedStrings: string[] = [];
      if (sharedStringsXml) {
        const matches = sharedStringsXml.match(/<si>[\s\S]*?<\/si>/g) || [];
        for (const m of matches) {
          sharedStrings.push(stripXmlTags(m));
        }
      }
      const sheetNames = Object.keys(zip.files)
        .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
        .sort();
      const output: string[] = [];
      for (const sName of sheetNames.slice(0, 6)) {
        const xml = await zip.file(sName)!.async('string');
        const rows = xml.match(/<row[^>]*>[\s\S]*?<\/row>/g) || [];
        const lines: string[] = [`[Sheet ${sName.match(/sheet(\d+)/)?.[1] || '?'}]`];
        for (const row of rows.slice(0, 120)) {
          const cells = row.match(/<c\b[^>]*>[\s\S]*?<\/c>/g) || [];
          const vals = cells.map((cell) => {
            const isShared = /t="s"/.test(cell);
            const vMatch = cell.match(/<v>([\s\S]*?)<\/v>/);
            if (vMatch) {
              return isShared ? sharedStrings[Number(vMatch[1])] || '' : decodeXmlEntities(vMatch[1]);
            }
            const tMatch = cell.match(/<is>[\s\S]*?<\/is>/);
            return tMatch ? stripXmlTags(tMatch[0]) : '';
          });
          if (vals.some((v) => v.trim())) {
            lines.push(vals.join(' | '));
          }
        }
        output.push(lines.join('\n'));
      }
      const { text, truncated } = clampText(output.join('\n\n'));
      return {
        extractedText: text,
        extractionStatus: text ? 'ready' : 'corrupted',
        extractionNote: text
          ? `Extracted ${sheetNames.length} worksheet(s)${truncated ? ' (trimmed to context limit)' : ''}.`
          : 'No cell values found in this workbook.',
        pageCount: sheetNames.length,
        truncated,
      };
    }

    // Legacy binary formats (.doc, .ppt, .xls)
    return {
      extractedText: '',
      extractionStatus: 'unsupported',
      extractionNote: `Legacy ${file.ext.toUpperCase()} binary format cannot be extracted directly. Please save as DOCX, PPTX, XLSX, or PDF for full text analysis.`,
      pageCount: 0,
      truncated: false,
    };
  } catch (err: any) {
    return {
      extractedText: '',
      extractionStatus: 'failed',
      extractionNote: err?.message || 'Unable to process this file.',
      pageCount: 0,
      truncated: false,
    };
  }
}
