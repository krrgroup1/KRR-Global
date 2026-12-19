import React from 'react';
import { translateReportLabel } from '../../i18n/translations';
import { ReportCardPageSharedProps } from './FrontCover';

export const TeacherCommentsBank: React.FC<ReportCardPageSharedProps> = ({
  reportCard,
  schoolName = '',
  language,
  customDict,
  primaryColor,
  accentColor,
}) => {
  const bank = reportCard.commentBankSnapshot || reportCard.comment_bank_snapshot || {};
  const categories: any[] = bank.categories || [];
  const comments: any[] = bank.comments || [];
  const selectedIds: string[] = reportCard.selectedCommentIds || reportCard.selected_comment_ids || [];
  const t = (key: string) => translateReportLabel(key, language, customDict);

  return (
    <section className="report-card-page flex flex-col justify-between">
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b-2 pb-2.5" style={{ borderColor: primaryColor }}>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{schoolName}</div>
            <h2 className="text-sm font-black uppercase" style={{ color: primaryColor }}>
              {t('rc.comment_bank_title')}
            </h2>
          </div>
          <div className="text-[11px] font-mono text-slate-600">
            {selectedIds.length} Selected Code(s)
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5">
          {categories.map((cat) => {
            const items = comments.filter((c) => c.category_id === cat.id);
            const heading =
              language === 'fr'
                ? cat.fr_title
                : language === 'en'
                  ? cat.en_title
                  : `${cat.en_title} / ${cat.fr_title}`;
            return (
              <div key={cat.id} className="border border-slate-300 rounded-lg overflow-hidden">
                <div
                  className="px-3 py-1.5 text-xs font-bold uppercase text-white"
                  style={{ backgroundColor: accentColor }}
                >
                  {heading}
                </div>
                <table className="w-full text-[11px] text-left">
                  <tbody className="divide-y divide-slate-200">
                    {items.map((cm) => {
                      const isSelected = selectedIds.includes(cm.id) || selectedIds.includes(cm.code);
                      return (
                        <tr
                          key={cm.id}
                          className={isSelected ? 'bg-blue-50 font-semibold' : 'bg-white'}
                        >
                          <td className="py-1.5 px-2.5 w-20 font-mono font-bold text-slate-800 whitespace-nowrap">
                            {isSelected ? `✓ ${cm.code}` : cm.code}
                          </td>
                          {(language === 'en' || language === 'bilingual') && (
                            <td className="py-1.5 px-2.5 text-slate-900">{cm.en_text}</td>
                          )}
                          {(language === 'fr' || language === 'bilingual') && (
                            <td className="py-1.5 px-2.5 text-slate-700 italic">{cm.fr_text}</td>
                          )}
                        </tr>
                      );
                    })}
                    {items.length === 0 && (
                      <tr>
                        <td className="py-2 px-3 text-slate-400">No entries configured.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>

        <div className="rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-700">
          {t('rc.comment_bank_note')}
        </div>
      </div>

      <div className="border-t border-slate-200 pt-2.5 flex items-center justify-between text-[10px] text-slate-500">
        <span>{schoolName}</span>
        <span className="font-mono">{reportCard.verificationCode || reportCard.verification_code}</span>
      </div>
    </section>
  );
};
