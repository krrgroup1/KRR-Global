import React from 'react';
import { translateReportLabel } from '../../i18n/translations';
import { ReportCardPageSharedProps } from './FrontCover';

function formatIntervalLabel(b: any): string {
  const leftOp = b.minInclusive ? '≤' : '<';
  const rightOp = b.maxInclusive ? '≤' : '<';
  return `${b.minMark} ${leftOp} m ${rightOp} ${b.maxMark}`;
}

export const GradingReferencePage: React.FC<ReportCardPageSharedProps> = ({
  reportCard,
  schoolName = '',
  language,
  customDict,
  primaryColor,
  accentColor,
}) => {
  const scale = reportCard.gradingScaleSnapshot || reportCard.grading_scale_snapshot || {};
  const bands: any[] = scale.bands || [];
  const competencyRemarks: any[] =
    reportCard.competencyRemarksSnapshot ||
    reportCard.competency_remarks_snapshot ||
    scale.competencyRemarks ||
    [];
  const performanceLevels: any[] = scale.performanceLevels || [];
  const t = (key: string) => translateReportLabel(key, language, customDict);

  return (
    <section className="report-card-page flex flex-col justify-between">
      <div className="space-y-5">
        <div className="flex items-center justify-between border-b-2 pb-2.5" style={{ borderColor: primaryColor }}>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{schoolName}</div>
            <h2 className="text-sm font-black uppercase" style={{ color: primaryColor }}>
              {t('rc.grading_ref_title')}
            </h2>
          </div>
          <div className="text-[11px] font-mono text-slate-600 tabular-nums">
            {scale.name || 'Standard Scale'} · Max /{scale.maxMark || 20} · Pass {scale.passMark || 10}
          </div>
        </div>

        {/* Non-Overlapping Grading Bands Table */}
        <div className="border border-slate-300 rounded-lg overflow-hidden">
          <div className="px-3 py-1.5 text-xs font-bold uppercase text-white" style={{ backgroundColor: accentColor }}>
            {t('rc.mark_interval')} (/{scale.maxMark || 20})
          </div>
          <table className="w-full text-[11px] text-left">
            <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
              <tr>
                <th className="py-1.5 px-3">{t('rc.mark_interval')}</th>
                <th className="py-1.5 px-2 text-center">{t('rc.col_grade')}</th>
                <th className="py-1.5 px-3">English Appreciation</th>
                <th className="py-1.5 px-3">Appréciation Française</th>
                <th className="py-1.5 px-2 text-center">Level</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {bands.map((b, i) => (
                <tr key={i} className={i % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                  <td className="py-1.5 px-3 font-mono font-semibold tabular-nums">{formatIntervalLabel(b)}</td>
                  <td className="py-1.5 px-2 text-center font-black" style={{ color: primaryColor }}>{b.gradeLetter}</td>
                  <td className="py-1.5 px-3 text-slate-800">{b.enRemark}</td>
                  <td className="py-1.5 px-3 text-slate-700 italic">{b.frRemark}</td>
                  <td className="py-1.5 px-2 text-center font-mono text-[10px] font-bold">{b.performanceLevel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Competency Assessment Legend */}
        {competencyRemarks.length > 0 && (
          <div className="border border-slate-300 rounded-lg overflow-hidden">
            <div className="px-3 py-1.5 text-xs font-bold uppercase text-white" style={{ backgroundColor: primaryColor }}>
              {t('rc.competency_scale_title')}
            </div>
            <table className="w-full text-[11px] text-left">
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="py-1.5 px-3">Code</th>
                  <th className="py-1.5 px-3">Interval</th>
                  <th className="py-1.5 px-3">English Competency Definition</th>
                  <th className="py-1.5 px-3">Définition en Français</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {competencyRemarks.map((c, i) => (
                  <tr key={i}>
                    <td className="py-1.5 px-3 font-mono font-black text-slate-900">{c.code}</td>
                    <td className="py-1.5 px-3 font-mono tabular-nums text-slate-600">
                      {formatIntervalLabel(c)}
                    </td>
                    <td className="py-1.5 px-3 text-slate-800">{c.enLabel}</td>
                    <td className="py-1.5 px-3 text-slate-700 italic">{c.frLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 4 Performance Levels */}
        {performanceLevels.length > 0 && (
          <div className="border border-slate-300 rounded-lg overflow-hidden">
            <div className="px-3 py-1.5 text-xs font-bold uppercase text-white" style={{ backgroundColor: accentColor }}>
              {t('rc.performance_levels_title')}
            </div>
            <div className="divide-y divide-slate-200 bg-white">
              {performanceLevels.map((pl, i) => (
                <div key={i} className="p-2.5 text-[11px]">
                  <div className="flex items-center justify-between font-bold text-slate-900">
                    <span>
                      {pl.levelCode}: {language === 'fr' ? pl.frTitle : language === 'en' ? pl.enTitle : `${pl.enTitle} / ${pl.frTitle}`}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-slate-600">
                      {pl.minMark} – {pl.maxMark}
                    </span>
                  </div>
                  {(language === 'en' || language === 'bilingual') && (
                    <p className="text-slate-700 mt-0.5">{pl.enDescription}</p>
                  )}
                  {(language === 'fr' || language === 'bilingual') && (
                    <p className="text-slate-600 italic mt-0.5">{pl.frDescription}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 pt-2.5 flex items-center justify-between text-[10px] text-slate-500">
        <span>
          {t('rc.rounding_policy')}: {scale.roundingPrecision ?? 2} decimal(s) · Max /{scale.maxMark || 20}
        </span>
        <span className="font-mono">{reportCard.verificationCode || reportCard.verification_code}</span>
      </div>
    </section>
  );
};
