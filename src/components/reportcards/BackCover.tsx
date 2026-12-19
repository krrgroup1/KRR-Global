import React from 'react';
import { translateReportLabel } from '../../i18n/translations';
import { ReportCardPageSharedProps } from './FrontCover';

export const BackCover: React.FC<ReportCardPageSharedProps> = ({
  reportCard,
  schoolName = '',
  schoolMotto = '',
  schoolAddress = '',
  schoolContact = '',
  language,
  customDict,
  primaryColor,
  accentColor,
}) => {
  const tpl = reportCard.templateSnapshot || reportCard.template_snapshot || {};
  const assets = reportCard.assetsSnapshot || reportCard.assets_snapshot || {};
  const backCfg = tpl.backCoverConfig || {};
  const programmeCards: any[] = assets.programmeCards || [];
  const preset = String(backCfg.themePreset || 'white');
  const isDarkTheme = preset === 'dark_green' || preset === 'charcoal' || preset === 'navy' || (preset === 'custom' && backCfg.backgroundColor && backCfg.backgroundColor.toLowerCase() !== '#ffffff');
  const surfaceBg = backCfg.backgroundColor || (preset === 'dark_green' ? '#064e3b' : preset === 'charcoal' ? '#1e293b' : preset === 'navy' ? '#0f172a' : '#ffffff');
  const surfaceText = backCfg.textColor || (isDarkTheme ? '#ffffff' : '#0f172a');
  const surfaceBorder = backCfg.borderColor || primaryColor;
  const panelBg = isDarkTheme ? (preset === 'dark_green' ? '#065f46' : '#1e293b') : '#f8fafc';

  const t = (key: string) => translateReportLabel(key, language, customDict);

  const photoSlots: Array<{ url: string; caption: string }> =
    Array.isArray(backCfg.photos) && backCfg.photos.length > 0
      ? backCfg.photos.slice(0, 4).map((p: any) => ({
          url: p.url,
          caption: language === 'fr' ? p.captionFr || p.captionEn || p.slotType : p.captionEn || p.captionFr || p.slotType,
        }))
      : [
          ...(assets.campusPhoto ? [{ url: assets.campusPhoto, caption: t('rc.campus_showcase') }] : []),
          ...(assets.labPhoto ? [{ url: assets.labPhoto, caption: t('rc.lab_showcase') }] : []),
        ];

  const headline =
    backCfg.headline ||
    (language === 'fr'
      ? backCfg.headlineFr || t('rc.back_cover_title')
      : language === 'en'
        ? backCfg.headlineEn || t('rc.back_cover_title')
        : backCfg.headlineEn && backCfg.headlineFr
          ? `${backCfg.headlineEn} / ${backCfg.headlineFr}`
          : t('rc.back_cover_title'));
  const subtitle = backCfg.subtitle || t('rc.back_cover_subtitle');
  const summaryNote = language === 'fr' ? backCfg.summaryNotesFr || backCfg.summaryNotesEn : backCfg.summaryNotesEn || backCfg.summaryNotesFr;

  return (
    <section
      className="report-card-page flex flex-col justify-between"
      style={{ backgroundColor: surfaceBg, color: surfaceText, borderColor: surfaceBorder }}
    >
      <div className="space-y-5">
        {/* Institutional Banner */}
        <div
          className="rounded-lg px-5 py-4 text-white"
          style={{ backgroundColor: isDarkTheme ? panelBg : primaryColor, border: isDarkTheme ? `1px solid ${surfaceBorder}` : undefined }}
        >
          <div className="text-[10px] font-bold uppercase tracking-widest opacity-85">{schoolName}</div>
          <h2 className="text-base font-black uppercase mt-0.5">{headline}</h2>
          <p className="text-xs opacity-90 mt-1">{subtitle}</p>
        </div>

        {/* Genuine Tenant-Uploaded Photos ONLY when provided */}
        {photoSlots.length > 0 && (
          <div className={`grid gap-4 ${photoSlots.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
            {photoSlots.map((slot, idx) => (
              <div key={idx} className="rounded-lg border overflow-hidden" style={{ borderColor: surfaceBorder, backgroundColor: panelBg }}>
                <img src={slot.url} alt={slot.caption} className="w-full h-36 object-cover" />
                <div className="px-3 py-1.5 text-[10px] font-bold border-t" style={{ borderColor: surfaceBorder }}>
                  {slot.caption}
                </div>
              </div>
            ))}
          </div>
        )}

        {backCfg.showSummaryNotes && summaryNote && (
          <div className="rounded-lg border p-3 text-xs leading-relaxed" style={{ borderColor: surfaceBorder, backgroundColor: panelBg }}>
            {summaryNote}
          </div>
        )}

        {/* Bilingual Programme & Trade Showcase Cards */}
        {backCfg.showProgrammeCards !== false && (
          <div className="space-y-2.5">
            <div
              className="px-3 py-1.5 rounded text-xs font-bold uppercase text-white"
              style={{ backgroundColor: isDarkTheme ? surfaceBorder : accentColor }}
            >
              {t('rc.back_cover_title')}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {programmeCards.map((pc, i) => {
                const title =
                  language === 'fr'
                    ? pc.fr_title
                    : language === 'en'
                      ? pc.en_title
                      : `${pc.en_title} / ${pc.fr_title}`;
                const desc =
                  language === 'fr'
                    ? pc.fr_description
                    : language === 'en'
                      ? pc.en_description
                      : [pc.en_description, pc.fr_description].filter(Boolean).join(' · ');
                return (
                  <div key={i} className="rounded-lg border p-3" style={{ borderColor: surfaceBorder, backgroundColor: panelBg }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200" style={{ color: primaryColor }}>
                        {pc.code}
                      </span>
                      {pc.en_subtitle && (
                        <span className="text-[10px] opacity-75">
                          {language === 'fr' ? pc.fr_subtitle || pc.en_subtitle : pc.en_subtitle}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-black mt-1.5">{title}</div>
                    {desc && <p className="text-[11px] opacity-85 mt-1 leading-snug">{desc}</p>}
                  </div>
                );
              })}
              {programmeCards.length === 0 && (
                <div className="col-span-2 rounded-lg border border-slate-200 p-4 text-xs opacity-75">
                  Institutional academic tracks and technical trades are managed dynamically by administration.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Back Cover Institutional Contact Footer */}
      <div className="rounded-lg border p-4 text-center space-y-1 bg-slate-900 text-white" style={{ borderColor: surfaceBorder }}>
        <div className="text-xs font-black uppercase tracking-wide">{schoolName}</div>
        {schoolMotto && <div className="text-[11px] italic text-slate-300">{schoolMotto}</div>}
        {(schoolAddress || schoolContact) && (
          <div className="text-[10px] text-slate-300">
            {[schoolAddress, schoolContact].filter(Boolean).join(' · ')}
          </div>
        )}
        <div className="text-[10px] font-mono text-slate-400 pt-1">
          {backCfg.footerNote || `${reportCard.verificationCode || reportCard.verification_code} · v${reportCard.version || 1}`}
        </div>
      </div>
    </section>
  );
};
