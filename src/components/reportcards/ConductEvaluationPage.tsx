import React from 'react';
import { translateReportLabel } from '../../i18n/translations';
import { ReportCardPageSharedProps } from './FrontCover';

export const ConductEvaluationPage: React.FC<ReportCardPageSharedProps> = ({
  reportCard,
  schoolName = '',
  language,
  customDict,
  primaryColor,
  accentColor,
}) => {
  const attendance = reportCard.attendanceSnapshot || reportCard.attendance_snapshot || {};
  const conductItems: any[] = reportCard.conductEvaluations || reportCard.conduct_evaluations || [];
  const t = (key: string) => translateReportLabel(key, language, customDict);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b-2 pb-2" style={{ borderColor: primaryColor }}>
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{schoolName}</div>
          <h2 className="text-sm font-black uppercase" style={{ color: primaryColor }}>
            {t('rc.conduct_eval_title')}
          </h2>
        </div>
        <div className="text-[11px] font-mono text-slate-600">
          {reportCard.studentName || reportCard.student_name}
        </div>
      </div>

      {/* Attendance KPI Grid */}
      <div className="grid grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-lg border border-slate-300 p-2.5 bg-slate-50">
          <div className="text-[10px] uppercase font-bold text-slate-500">{t('rc.attendance_rate')}</div>
          <div className="text-base font-black text-emerald-700 tabular-nums mt-0.5">
            {attendance.attendanceRate ?? 100}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-300 p-2.5 bg-white">
          <div className="text-[10px] uppercase font-bold text-slate-500">{t('rc.present')}</div>
          <div className="text-base font-black text-slate-900 tabular-nums mt-0.5">{attendance.present ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-300 p-2.5 bg-white">
          <div className="text-[10px] uppercase font-bold text-slate-500">{t('rc.late')}</div>
          <div className="text-base font-black text-amber-700 tabular-nums mt-0.5">{attendance.late ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-300 p-2.5 bg-white">
          <div className="text-[10px] uppercase font-bold text-slate-500">{t('rc.absent')}</div>
          <div className="text-base font-black text-rose-700 tabular-nums mt-0.5">{attendance.absent ?? 0}</div>
        </div>
      </div>

      {/* Configurable Conduct Criteria Table */}
      <div className="border border-slate-300 rounded-lg overflow-hidden">
        <div className="px-3 py-1.5 text-xs font-bold uppercase text-white" style={{ backgroundColor: accentColor }}>
          {t('rc.conduct_eval_title')}
        </div>
        <table className="w-full text-[11px] text-left">
          <tbody className="divide-y divide-slate-200">
            {conductItems.map((ci, idx) => {
              const label =
                language === 'fr'
                  ? ci.frLabel || ci.enLabel
                  : language === 'en'
                    ? ci.enLabel
                    : `${ci.enLabel} / ${ci.frLabel || ci.enLabel}`;
              return (
                <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                  <td className="py-1.5 px-3 font-mono text-[10px] font-bold text-slate-500 w-28">{ci.code}</td>
                  <td className="py-1.5 px-3 font-semibold text-slate-900">{label}</td>
                  <td className="py-1.5 px-3 text-right font-black tabular-nums text-slate-900 w-24">
                    {ci.rating ?? 4} / {ci.maxRating ?? 5}
                  </td>
                </tr>
              );
            })}
            {conductItems.length === 0 && (
              <tr>
                <td className="py-2.5 px-3 text-slate-600">
                  {reportCard.conductRemark || reportCard.conduct_remark || 'Good disciplinary standing.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Class Teacher Observation */}
      <div className="rounded-lg border border-slate-300 p-3 bg-slate-50 text-xs space-y-1">
        <div className="text-[10px] font-bold uppercase text-slate-500">{t('rc.teacher_observation')}</div>
        <p className="text-slate-900 font-medium">
          {reportCard.classTeacherComment || reportCard.class_teacher_comment || reportCard.conductRemark || reportCard.conduct_remark || '—'}
        </p>
      </div>
    </div>
  );
};
