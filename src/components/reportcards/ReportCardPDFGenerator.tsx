import React, { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { downloadReportCardDocx, downloadReportCardPdf } from '../../services/api/apiClient';
import { ReportCardDisplayLang } from './FrontCover';

interface ReportCardPDFGeneratorProps {
  reportCardId: string;
  schoolId?: string;
  verificationCode?: string;
  studentName?: string;
  language?: ReportCardDisplayLang;
  disabled?: boolean;
  label?: string;
  format?: 'pdf' | 'docx';
  className?: string;
}

export const ReportCardPDFGenerator: React.FC<ReportCardPDFGeneratorProps> = ({
  reportCardId,
  schoolId,
  verificationCode = 'report',
  studentName = 'student',
  language = 'bilingual',
  disabled = false,
  label,
  format = 'pdf',
  className = '',
}) => {
  const [downloading, setDownloading] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const handleDownload = async () => {
    if (!reportCardId || disabled) return;
    setDownloading(true);
    setErrMsg(null);
    try {
      const ext = format === 'docx' ? 'docx' : 'pdf';
      const safeName = `${studentName.replace(/[^a-z0-9]/gi, '_')}_${verificationCode}.${ext}`;
      const safeLang: 'en' | 'fr' | 'bilingual' = language === 'en' || language === 'fr' ? language : 'bilingual';
      if (format === 'docx') {
        await downloadReportCardDocx(reportCardId, safeLang, safeName, schoolId);
      } else {
        await downloadReportCardPdf(reportCardId, safeLang, safeName, schoolId);
      }
    } catch (e: any) {
      setErrMsg(e?.message || `Unable to export ${format.toUpperCase()}`);
    } finally {
      setDownloading(false);
    }
  };

  const defaultLabel = format === 'docx' ? 'Download A4 Word (.docx)' : 'Download Official A4 PDF';

  return (
    <div className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={handleDownload}
        disabled={disabled || downloading}
        className={
          className ||
          (format === 'docx'
            ? 'inline-flex items-center gap-1.5 rounded-lg border border-blue-700 bg-white px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50'
            : 'inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50')
        }
      >
        {format === 'docx' ? <FileText className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
        {downloading ? (format === 'docx' ? 'Generating Word...' : 'Generating PDF...') : (label || defaultLabel)}
      </button>
      {errMsg && <span className="text-[10px] text-rose-600 mt-1">{errMsg}</span>}
    </div>
  );
};
