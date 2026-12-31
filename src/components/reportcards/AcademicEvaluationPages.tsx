import React from 'react';
import { translateReportLabel } from '../../i18n/translations';
import { ReportCardPageSharedProps } from './FrontCover';
import { resolvePresetFromTemplateSnapshot } from './reportCardThemeResolver';

export const AcademicEvaluationPages: React.FC<ReportCardPageSharedProps> = ({
  reportCard,
  schoolName = '',
  language,
  customDict,
  primaryColor,
  accentColor,
  designPreset: passedPreset,
}) => {
  const tpl = reportCard.templateSnapshot || reportCard.template_snapshot || {};
  const design = passedPreset || resolvePresetFromTemplateSnapshot(tpl, reportCard);
  const results = reportCard.resultsSnapshot || reportCard.results_snapshot || [];
  const gradingScale = reportCard.gradingScaleSnapshot || reportCard.grading_scale_snapshot || {};
  const scaleMax = Number(gradingScale.maxMark || tpl.maxMarkScale || 20);
  const t = (key: string) => translateReportLabel(key, language, customDict);

  const isNurseryQualitative =
    design.variant === 'nursery' || results.some((r: any) => Boolean(r.isQualitative));
  const totalCoeff = results.reduce((sum: number, r: any) => sum + Number(r.coefficient || 1), 0);
  const weightedAvg = Number(reportCard.weightedAverage ?? reportCard.weighted_average ?? 0);

  return (
    <section
      className={`report-card-page flex flex-col justify-between ${design.isGoldenTheme ? 'border-4 border-double ring-2 ring-amber-400/70 ring-inset' : design.variant === 'nursery' ? 'border-2 rounded-2xl' : 'border'}`}
      style={{
        backgroundColor: design.isGoldenTheme ? '#fffdf5' : design.variant === 'nursery' ? '#fffdf7' : '#ffffff',
        borderColor: design.borderColor,
      }}
    >
      <div>
        {/* Page Header Strip */}
        <div
          className="flex items-center justify-between border-b-2 pb-2.5 mb-4"
          style={{ borderColor: design.primaryColor }}
        >
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{schoolName}</span>
              <span
                className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded border"
                style={{
                  backgroundColor: design.panelBg,
                  borderColor: design.borderColor,
                  color: design.primaryColor,
                }}
              >
                {language === 'fr' ? design.badgeFr : design.badgeEn}
              </span>
            </div>
            <h2 className="text-sm font-black uppercase mt-0.5" style={{ color: design.primaryColor }}>
              {isNurseryQualitative
                ? (language === 'fr' ? 'ÉVALUATION DU DÉVELOPPEMENT DE LA MATERNELLE' : 'EARLY CHILDHOOD DEVELOPMENTAL EVALUATION')
                : t('rc.academic_eval_title')}
            </h2>
          </div>
          <div className="text-right text-[11px]">
            <div className="font-bold text-slate-900">{reportCard.studentName || reportCard.student_name}</div>
            <div className="font-mono text-slate-500">
              {reportCard.classLevelName || reportCard.class_level_name} · {reportCard.periodName || reportCard.period_name || reportCard.period_id}
            </div>
          </div>
        </div>

        {isNurseryQualitative ? (
          <div className="overflow-x-auto border-2 rounded-2xl" style={{ borderColor: design.borderColor }}>
            <table className="w-full text-[11px] text-left border-collapse">
              <thead className="text-white" style={{ backgroundColor: design.tableHeaderBg }}>
                <tr>
                  <th className="py-2.5 px-3 font-bold">{t('rc.col_code')}</th>
                  <th className="py-2.5 px-3 font-bold">
                    {language === 'fr' ? "Domaine d'apprentissage" : 'Learning Area / Domaine'}
                  </th>
                  <th className="py-2.5 px-3 text-center font-bold">
                    {language === 'fr' ? 'Indicateur qualitatif' : 'Qualitative Mastery'}
                  </th>
                  <th className="py-2.5 px-3 font-bold">
                    {language === 'fr' ? "Observation de l'enseignant" : 'Teacher Observation'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {results.map((row: any, idx: number) => (
                  <tr key={idx} style={{ backgroundColor: idx % 2 === 1 ? design.tableStripeBg : '#ffffff' }}>
                    <td className="py-2.5 px-3 font-mono text-[10px] font-bold text-teal-800 whitespace-nowrap">
                      {row.subjectCode || 'DEV'}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-slate-900">
                      <div>{row.subjectName}</div>
                      {row.subjectNameFr && row.subjectNameFr !== row.subjectName && (
                        <div className="text-[10px] font-normal text-slate-500">{row.subjectNameFr}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className="inline-block px-2.5 py-1 rounded-full text-[10px] font-extrabold border"
                        style={{
                          backgroundColor: '#f0fdfa',
                          borderColor: '#0f766e',
                          color: '#0f766e',
                        }}
                      >
                        {row.scaleCode || row.gradeLetter || 'DV'} · {row.scaleLabel || row.competencyRemark || 'Developing'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{row.remarks || '—'}</td>
                  </tr>
                ))}
                {results.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      No developmental learning area observations recorded for this period.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={`overflow-x-auto border ${design.cardRounded}`} style={{ borderColor: design.borderColor }}>
            <table className="w-full text-[11px] text-left border-collapse">
              <thead className="text-white" style={{ backgroundColor: design.tableHeaderBg || accentColor }}>
                <tr>
                  <th className="py-2 px-2 font-bold">{t('rc.col_code')}</th>
                  <th className="py-2 px-2 font-bold">{t('rc.col_subject')}</th>
                  <th className="py-2 px-1.5 text-center font-bold">{t('rc.col_coeff')}</th>
                  <th className="py-2 px-2 text-center font-bold">
                    {design.showPracticalBreakdown
                      ? (language === 'fr' ? 'Th / Prat / Atelier' : 'Theory / Pract / Ws')
                      : `${t('rc.col_ca')} / ${t('rc.col_exam')}`}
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
                    <tr key={idx} style={{ backgroundColor: idx % 2 === 1 ? design.tableStripeBg : '#ffffff' }}>
                      <td className="py-2 px-2 font-mono text-[10px] text-slate-600 whitespace-nowrap">
                        {row.subjectCode || '—'}
                      </td>
                      <td className="py-2 px-2 font-bold text-slate-900">
                        <div>{row.subjectName}</div>
                        {row.subjectNameFr && row.subjectNameFr !== row.subjectName && (
                          <div className="text-[10px] font-normal text-slate-500">{row.subjectNameFr}</div>
                        )}
                      </td>
                      <td className="py-2 px-1.5 text-center tabular-nums font-semibold">{row.coefficient}</td>
                      <td className="py-2 px-2 text-center tabular-nums text-[10px] text-slate-600 whitespace-nowrap">
                        {breakdown}
                      </td>
                      <td className="py-2 px-1.5 text-right tabular-nums font-black text-slate-900">
                        {Number(normMark || 0).toFixed(2)}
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
        )}

        {/* Summary & Council Decision */}
        {isNurseryQualitative ? (
          <div className="mt-5 grid grid-cols-3 gap-3 text-xs">
            <div className="rounded-2xl border-2 p-3" style={{ borderColor: design.borderColor, backgroundColor: design.panelBg }}>
              <div className="text-[10px] uppercase font-bold text-teal-800">
                {language === 'fr' ? 'Domaines évalués' : 'Areas Assessed'}
              </div>
              <div className="text-lg font-black text-teal-900 tabular-nums mt-1">{results.length}</div>
            </div>
            <div className="rounded-2xl border-2 p-3" style={{ borderColor: '#ea580c', backgroundColor: design.panelAltBg }}>
              <div className="text-[10px] uppercase font-bold text-orange-800">
                {language === 'fr' ? "Mode d'évaluation" : 'Assessment Mode'}
              </div>
              <div className="text-sm font-black text-orange-900 mt-1">
                {language === 'fr' ? 'Observation qualitative' : 'Qualitative Progress'}
              </div>
            </div>
            <div className="rounded-2xl border-2 p-3" style={{ borderColor: design.borderColor, backgroundColor: '#ffffff' }}>
              <div className="text-[10px] uppercase font-bold text-slate-500">{t('rc.promotion_decision')}</div>
              <div className="text-sm font-bold text-teal-800 mt-1">
                {reportCard.promotionDecision || reportCard.promotion_decision || 'Progressing Well'}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-4 gap-3 text-xs">
            <div className={`${design.cardRounded} border p-3`} style={{ borderColor: design.borderColor, backgroundColor: design.panelBg }}>
              <div className="text-[10px] uppercase font-bold text-slate-600">{t('rc.total_coeff')}</div>
              <div className="text-lg font-black text-slate-900 tabular-nums mt-1">{totalCoeff}</div>
            </div>
            <div className={`${design.cardRounded} border-2 p-3 bg-white`} style={{ borderColor: design.primaryColor }}>
              <div className="text-[10px] uppercase font-bold text-slate-500">{t('rc.weighted_average')}</div>
              <div className="text-lg font-black tabular-nums mt-1" style={{ color: design.primaryColor }}>
                {weightedAvg.toFixed(2)} / {scaleMax}
              </div>
            </div>
            {tpl.showClassPosition !== false && (
              <div className={`${design.cardRounded} border p-3`} style={{ borderColor: design.borderColor, backgroundColor: design.panelBg }}>
                <div className="text-[10px] uppercase font-bold text-slate-600">{t('rc.class_position')}</div>
                <div className="text-sm font-black text-slate-900 mt-1">
                  {reportCard.classPositionLabel || reportCard.class_position_label || 'Verified'}
                </div>
              </div>
            )}
            <div className={`${design.cardRounded} border p-3`} style={{ borderColor: design.borderColor, backgroundColor: design.panelAltBg }}>
              <div className="text-[10px] uppercase font-bold text-slate-600">{t('rc.promotion_decision')}</div>
              <div className={`text-sm font-bold mt-1 ${design.isGoldenTheme ? 'text-amber-900' : 'text-emerald-800'}`}>
                {reportCard.promotionDecision || reportCard.promotion_decision || 'Pending Council'}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="border-t pt-2.5 flex items-center justify-between text-[10px] text-slate-500" style={{ borderColor: design.borderColor }}>
        <span>{design.badgeEn} · {t('rc.summary_totals')}</span>
        <span className="font-mono">{reportCard.verificationCode || reportCard.verification_code}</span>
      </div>
    </section>
  );
};
