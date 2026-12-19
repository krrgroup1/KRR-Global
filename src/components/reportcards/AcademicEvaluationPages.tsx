import React from 'react';
import { translateReportLabel } from '../../i18n/translations';
import { ReportCardPageSharedProps } from './FrontCover';

export const AcademicEvaluationPages: React.FC<ReportCardPageSharedProps> = ({
  reportCard,
  schoolName = '',
  language,
  customDict,
  primaryColor,
  accentColor,
}) => {
  const tpl = reportCard.templateSnapshot || reportCard.template_snapshot || {};
  const results = reportCard.resultsSnapshot || reportCard.results_snapshot || [];
  const gradingScale = reportCard.gradingScaleSnapshot || reportCard.grading_scale_snapshot || {};
  const scaleMax = Number(gradingScale.maxMark || tpl.maxMarkScale || 20);
  const t = (key: string) => translateReportLabel(key, language, customDict);

  const totalCoeff = results.reduce((sum: number, r: any) => sum + Number(r.coefficient || 1), 0);
  const weightedAvg = Number(reportCard.weightedAverage ?? reportCard.weighted_average ?? 0);

  return (
    <section className="report-card-page flex flex-col justify-between">
      <div>
        {/* Page Header Strip */}
        <div className="flex items-center justify-between border-b-2 pb-2.5 mb-4" style={{ borderColor: primaryColor }}>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{schoolName}</div>
            <h2 className="text-sm font-black uppercase" style={{ color: primaryColor }}>
              {t('rc.academic_eval_title')}
            </h2>
          </div>
          <div className="text-right text-[11px]">
            <div className="font-bold text-slate-900">{reportCard.studentName || reportCard.student_name}</div>
            <div className="font-mono text-slate-500">
              {reportCard.classLevelName || reportCard.class_level_name} · {reportCard.periodName || reportCard.period_name || reportCard.period_id}
            </div>
          </div>
        </div>

        {/* Subject Evaluation Table */}
        <div className="overflow-x-auto border border-slate-300 rounded-lg">
          <table className="w-full text-[11px] text-left border-collapse">
            <thead className="text-white" style={{ backgroundColor: accentColor }}>
              <tr>
                <th className="py-2 px-2 font-bold">{t('rc.col_code')}</th>
                <th className="py-2 px-2 font-bold">{t('rc.col_subject')}</th>
                <th className="py-2 px-1.5 text-center font-bold">{t('rc.col_coeff')}</th>
                <th className="py-2 px-2 text-center font-bold">
                  {t('rc.col_ca')} / {t('rc.col_exam')}
                </th>
                <th className="py-2 px-1.5 text-right font-bold">
                  {t('rc.col_mark')} (/{scaleMax})
                </th>
                <th className="py-2 px-1.5 text-right font-bold">{t('rc.col_percent')}</th>
                <th className="py-2 px-1.5 text-center font-bold">{t('rc.col_grade')}</th>
                <th className="py-2 px-1.5 text-center font-bold">{t('rc.col_competency')}</th>
                <th className="py-2 px-2 font-bold">{t('rc.col_remarks')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {results.map((row: any, idx: number) => {
                const isTech = row.theoryScore !== null && row.theoryScore !== undefined;
                const breakdown = isTech
                  ? `Th ${row.theoryScore} · Pr ${row.practicalScore ?? 0}${row.workshopScore ? ` · Ws ${row.workshopScore}` : ''}`
                  : `${row.caScore ?? 0} / ${row.examScore ?? 0}`;
                const normMark = row.normalizedMark !== undefined ? row.normalizedMark : row.totalScore;
                const pct = row.percentage !== undefined ? row.percentage : Math.round((Number(row.totalScore || 0) / Number(row.maxScore || 100)) * 1000) / 10;

                return (
                  <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                    <td className="py-2 px-2 font-mono text-[10px] text-slate-600 whitespace-nowrap">
                      {row.subjectCode || '—'}
                    </td>
                    <td className="py-2 px-2 font-bold text-slate-900">{row.subjectName}</td>
                    <td className="py-2 px-1.5 text-center tabular-nums font-semibold">{row.coefficient}</td>
                    <td className="py-2 px-2 text-center tabular-nums text-[10px] text-slate-600 whitespace-nowrap">
                      {breakdown}
                    </td>
                    <td className="py-2 px-1.5 text-right tabular-nums font-black text-slate-900">
                      {Number(normMark).toFixed(2)}
                    </td>
                    <td className="py-2 px-1.5 text-right tabular-nums text-slate-700">{pct}%</td>
                    <td className="py-2 px-1.5 text-center font-black" style={{ color: primaryColor }}>
                      {row.gradeLetter}
                    </td>
                    <td className="py-2 px-1.5 text-center font-mono font-bold text-[10px] text-slate-700">
                      {row.competencyRemark || '—'}
                    </td>
                    <td className="py-2 px-2 text-slate-700">{row.remarks}</td>
                  </tr>
                );
              })}
              {results.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No subject evaluations recorded for this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Summary & Council Decision */}
        <div className="mt-5 grid grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg border border-slate-300 p-3 bg-slate-50">
            <div className="text-[10px] uppercase font-bold text-slate-500">{t('rc.total_coeff')}</div>
            <div className="text-lg font-black text-slate-900 tabular-nums mt-1">{totalCoeff}</div>
          </div>
          <div className="rounded-lg border-2 p-3 bg-white" style={{ borderColor: primaryColor }}>
            <div className="text-[10px] uppercase font-bold text-slate-500">{t('rc.weighted_average')}</div>
            <div className="text-lg font-black tabular-nums mt-1" style={{ color: primaryColor }}>
              {weightedAvg.toFixed(2)} / {scaleMax}
            </div>
          </div>
          {tpl.showClassPosition !== false && (
            <div className="rounded-lg border border-slate-300 p-3 bg-slate-50">
              <div className="text-[10px] uppercase font-bold text-slate-500">{t('rc.class_position')}</div>
              <div className="text-sm font-black text-slate-900 mt-1">
                {reportCard.classPositionLabel || reportCard.class_position_label || 'Verified'}
              </div>
            </div>
          )}
          <div className="rounded-lg border border-slate-300 p-3 bg-slate-50">
            <div className="text-[10px] uppercase font-bold text-slate-500">{t('rc.promotion_decision')}</div>
            <div className="text-sm font-bold text-emerald-800 mt-1">
              {reportCard.promotionDecision || reportCard.promotion_decision || 'Pending Council'}
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-slate-200 pt-2.5 flex items-center justify-between text-[10px] text-slate-500">
        <span>{t('rc.summary_totals')}</span>
        <span className="font-mono">{reportCard.verificationCode || reportCard.verification_code}</span>
      </div>
    </section>
  );
};
