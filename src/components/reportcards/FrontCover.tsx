import React from 'react';
import { translateReportLabel } from '../../i18n/translations';
import { ReportCardDesignPreset, resolvePresetFromTemplateSnapshot } from './reportCardThemeResolver';

export type ReportCardDisplayLang = 'en' | 'fr' | 'bilingual';

export interface ReportCardPageSharedProps {
  reportCard: any;
  schoolName?: string;
  schoolMotto?: string;
  schoolAddress?: string;
  schoolContact?: string;
  ministryLabels?: Record<string, string>;
  language: ReportCardDisplayLang;
  customDict?: { en?: Record<string, string>; fr?: Record<string, string> };
  primaryColor: string;
  accentColor: string;
  designPreset?: ReportCardDesignPreset;
}

export const FrontCover: React.FC<ReportCardPageSharedProps> = ({
  reportCard,
  schoolName = '',
  schoolMotto = '',
  schoolAddress = '',
  schoolContact = '',
  ministryLabels = {},
  language,
  customDict,
  primaryColor,
  accentColor,
  designPreset: passedPreset,
}) => {
  const tpl = reportCard.templateSnapshot || reportCard.template_snapshot || {};
  const design = passedPreset || resolvePresetFromTemplateSnapshot(tpl, reportCard);
  const coverCfg = tpl.coverConfig || {};
  const assets = reportCard.assetsSnapshot || reportCard.assets_snapshot || {};
  const labels = (ministryLabels || {}) as Record<string, string>;
  const t = (key: string) => translateReportLabel(key, language, customDict);

  const preset = String(coverCfg.themePreset || 'white');
  const isDarkTheme = preset === 'dark_green' || preset === 'charcoal' || preset === 'navy' || (preset === 'custom' && coverCfg.backgroundColor && coverCfg.backgroundColor.toLowerCase() !== '#ffffff');
  const surfaceBg = coverCfg.backgroundColor || (preset === 'dark_green' ? '#064e3b' : preset === 'charcoal' ? '#1e293b' : preset === 'navy' ? '#0f172a' : design.surfaceBg);
  const surfaceText = coverCfg.textColor || (isDarkTheme ? '#ffffff' : '#0f172a');
  const surfaceBorder = coverCfg.borderColor || design.borderColor || primaryColor;
  const panelBg = isDarkTheme ? (preset === 'dark_green' ? '#065f46' : '#1e293b') : design.panelBg;

  const studentName = reportCard.studentName || reportCard.student_name || '';
  const admNum = reportCard.admissionNumber || reportCard.admission_number || '';
  const uniqueId = reportCard.student_unique_id || admNum;
  const classLevel = reportCard.classLevelName || reportCard.class_level_name || '';
  const sectionName = reportCard.sectionName || reportCard.section_name || '';
  const yearName = reportCard.academicYearName || reportCard.academic_year_id || '';
  const periodName = reportCard.periodName || reportCard.period_name || reportCard.period_id || '';

  const republicEn = labels.republicEn || 'REPUBLIC OF CAMEROON';
  const republicFr = labels.republicFr || 'RÉPUBLIQUE DU CAMEROUN';
  const ministryEn = design.ministryEn || labels.ministryEn || 'MINISTRY OF SECONDARY EDUCATION';
  const ministryFr = design.ministryFr || labels.ministryFr || 'MINISTÈRE DES ENSEIGNEMENTS SECONDAIRES';
  const delegationEn = labels.delegationEn || 'REGIONAL DELEGATION OF EDUCATION';
  const delegationFr = labels.delegationFr || 'DÉLÉGATION RÉGIONALE DES ENSEIGNEMENTS';

  const logoSrc = coverCfg.logo?.url || assets.logo || '';
  const emblemSrc = assets.ministryEmblem || '';
  const logoSizePx = coverCfg.logo?.widthMm ? Math.min(112, Math.max(40, Math.round(Number(coverCfg.logo.widthMm) * 2.8))) : 56;
  const logoAlign = coverCfg.logo?.alignment === 'left' ? 'items-start text-left' : coverCfg.logo?.alignment === 'right' ? 'items-end text-right' : 'items-center text-center';
  const titleFontSize = Math.min(20, Math.max(11, Number(coverCfg.blocks?.titleFontSize || 12)));
  const coverSub =
    language === 'fr'
      ? coverCfg.subtitleFr || t('rc.official_transcript_sub')
      : language === 'en'
        ? coverCfg.subtitleEn || t('rc.official_transcript_sub')
        : coverCfg.subtitleEn && coverCfg.subtitleFr
          ? `${coverCfg.subtitleEn} / ${coverCfg.subtitleFr}`
          : t('rc.official_transcript_sub');

  return (
    <section
      className={`report-card-page flex flex-col justify-between ${design.isGoldenTheme ? 'border-4 border-double shadow-inner ring-2 ring-amber-400/70 ring-inset' : design.variant === 'nursery' ? 'border-4 rounded-2xl' : 'border-2'}`}
      style={{
        backgroundColor: surfaceBg,
        color: surfaceText,
        borderColor: surfaceBorder,
        borderWidth: coverCfg.borderWidthPt ? `${coverCfg.borderWidthPt}px` : undefined,
      }}
    >
      {/* 3-Column Institutional Ministry Header */}
      <div>
        {coverCfg.showMinistryHeader !== false && (
          <div className="grid grid-cols-3 gap-3 items-start border-b-2 pb-4" style={{ borderColor: surfaceBorder }}>
            <div className="text-[10px] leading-tight text-center space-y-0.5">
              <div className="font-extrabold uppercase tracking-wide">{republicEn}</div>
              <div className="italic text-[9px] opacity-80">Peace – Work – Fatherland</div>
              <div className="font-bold uppercase mt-1">{ministryEn}</div>
              <div className="text-[9px] opacity-80">{delegationEn}</div>
            </div>

            <div className={`flex flex-col justify-center ${logoAlign}`}>
              {emblemSrc ? (
                <img src={emblemSrc} alt="Emblem" style={{ height: logoSizePx, width: logoSizePx }} className="object-contain mb-1" />
              ) : tpl.showLogo !== false && logoSrc ? (
                <img
                  src={logoSrc}
                  alt={schoolName}
                  style={{ height: logoSizePx, width: logoSizePx }}
                  className="object-contain mb-1 rounded border border-slate-200 p-0.5 bg-white"
                />
              ) : (
                <div
                  className="rounded-lg border-2 flex items-center justify-center text-xs font-black tracking-tight mb-1"
                  style={{ height: logoSizePx, width: logoSizePx, borderColor: surfaceBorder, color: isDarkTheme ? surfaceText : primaryColor }}
                >
                  {schoolName
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join('')
                    .toUpperCase() || 'INST'}
                </div>
              )}
              <div
                className="font-black uppercase tracking-tight"
                style={{ fontSize: `${titleFontSize}px`, color: isDarkTheme ? surfaceText : primaryColor }}
              >
                {schoolName}
              </div>
              {tpl.showMotto !== false && schoolMotto && (
                <div className="text-[9px] italic opacity-80 mt-0.5">{schoolMotto}</div>
              )}
            </div>

            <div className="text-[10px] leading-tight text-center space-y-0.5">
              <div className="font-extrabold uppercase tracking-wide">{republicFr}</div>
              <div className="italic text-[9px] opacity-80">Paix – Travail – Patrie</div>
              <div className="font-bold uppercase mt-1">{ministryFr}</div>
              <div className="text-[9px] opacity-80">{delegationFr}</div>
            </div>
          </div>
        )}

        {/* Contact Bar */}
        {(schoolAddress || schoolContact) && (
          <div className="text-center text-[10px] opacity-80 py-1.5 border-b" style={{ borderColor: surfaceBorder }}>
            {[schoolAddress, schoolContact].filter(Boolean).join(' · ')}
          </div>
        )}

        {/* Design Variant Badge Ribbon */}
        <div className="mt-4 flex justify-center">
          <div
            className={`px-4 py-1 text-[10px] font-black uppercase tracking-widest border ${design.cardRounded}`}
            style={{
              backgroundColor: design.isGoldenTheme ? '#fef3c7' : design.coverAccentBg,
              borderColor: design.isGoldenTheme ? '#b45309' : design.borderColor,
              color: design.primaryColor,
            }}
          >
            {language === 'fr' ? design.badgeFr : language === 'en' ? design.badgeEn : `${design.badgeEn} · ${design.badgeFr}`}
          </div>
        </div>

        {/* Main Banner */}
        <div
          className={`mt-3 ${design.cardRounded} px-5 py-4 text-white text-center shadow-sm ${design.isGoldenTheme ? 'bg-gradient-to-r from-amber-900 via-amber-700 to-amber-900 border-2 border-amber-300' : design.variant === 'nursery' ? 'bg-gradient-to-r from-teal-700 via-teal-600 to-orange-500 border-2 border-amber-300' : design.variant === 'primary' ? 'bg-gradient-to-r from-emerald-700 to-sky-700' : ''}`}
          style={!design.isGoldenTheme && design.variant === 'secondary_general' ? { backgroundColor: isDarkTheme ? panelBg : primaryColor, border: isDarkTheme ? `1px solid ${surfaceBorder}` : undefined } : undefined}
        >
          <div className="text-lg font-black uppercase tracking-wider">
            {design.variant === 'nursery'
              ? (language === 'fr' ? 'LIVRET DE PROGRÈS DE LA MATERNELLE' : 'NURSERY DEVELOPMENTAL PROGRESS REPORT')
              : (coverCfg.headlineEn || t('rc.report_card_title'))}
          </div>
          <div className="text-xs opacity-95 mt-1">
            {coverSub}
          </div>
        </div>

        {/* Class & Period Standing Circle Badge */}
        <div className="mt-6 flex items-center justify-center gap-8">
          <div
            className="h-32 w-32 rounded-full border-4 flex flex-col items-center justify-center text-center px-3 shadow-xs"
            style={{ borderColor: surfaceBorder, backgroundColor: panelBg }}
          >
            <span className="text-[9px] font-bold uppercase tracking-wider opacity-75">
              {t('rc.class_level')}
            </span>
            <span className="text-base font-black leading-tight mt-1" style={{ color: isDarkTheme ? surfaceText : primaryColor }}>
              {classLevel}
            </span>
            {sectionName && (
              <span className="text-[10px] font-semibold opacity-85 mt-0.5">{sectionName}</span>
            )}
          </div>

          <div className="space-y-2 text-xs">
            <div className="rounded-lg border px-4 py-2" style={{ borderColor: surfaceBorder, backgroundColor: panelBg }}>
              <div className="text-[10px] uppercase font-bold opacity-75">{t('rc.academic_year')}</div>
              <div className="text-sm font-black tabular-nums">{yearName}</div>
            </div>
            <div className="rounded-lg border px-4 py-2" style={{ borderColor: surfaceBorder, backgroundColor: panelBg }}>
              <div className="text-[10px] uppercase font-bold opacity-75">{t('rc.period')}</div>
              <div className="text-sm font-black">{periodName}</div>
            </div>
          </div>
        </div>

        {/* Complete Student Identity & Guardian Contact Grid */}
        <div className="mt-7 rounded-xl border overflow-hidden" style={{ borderColor: surfaceBorder }}>
          <div
            className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-white"
            style={{ backgroundColor: isDarkTheme ? surfaceBorder : accentColor }}
          >
            {t('rc.student_identity')}
          </div>
          <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 text-xs bg-white text-slate-900">
            <div className="p-3">
              <div className="text-[10px] uppercase font-semibold text-slate-500">{t('rc.full_name')}</div>
              <div className="text-sm font-black text-slate-900 mt-0.5">{studentName}</div>
            </div>
            <div className="p-3">
              <div className="text-[10px] uppercase font-semibold text-slate-500">{t('rc.matricule')}</div>
              <div className="text-sm font-mono font-bold text-slate-900 mt-0.5">{uniqueId}</div>
            </div>
            <div className="p-3">
              <div className="text-[10px] uppercase font-semibold text-slate-500">{t('rc.dob')}</div>
              <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                {reportCard.student_dob || '—'}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] uppercase font-semibold text-slate-500">{t('rc.pob')}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {reportCard.student_pob || '—'}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] uppercase font-semibold text-slate-500">{t('rc.gender')}</div>
              <div className="font-semibold text-slate-900 capitalize mt-0.5">
                {reportCard.student_gender || '—'}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] uppercase font-semibold text-slate-500">{t('rc.repeater')}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {reportCard.student_repeater ? t('rc.yes') : t('rc.no')}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] uppercase font-semibold text-slate-500">{t('rc.section_stream')}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {[reportCard.educationSystemName, reportCard.programmeName, reportCard.tradeName || sectionName]
                  .filter(Boolean)
                  .join(' · ') || 'General'}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] uppercase font-semibold text-slate-500">{t('rc.parent_guardian')}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {reportCard.guardian_name || '—'}
              </div>
            </div>
            <div className="p-3 col-span-2">
              <div className="text-[10px] uppercase font-semibold text-slate-500">{t('rc.parent_contact')}</div>
              <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                {reportCard.guardian_phone || '—'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Cover Footer */}
      <div className="border-t pt-3 flex items-center justify-between text-[10px] opacity-80" style={{ borderColor: surfaceBorder }}>
        <span>
          {tpl.footerText || 'Official Institutional Record · Document Authenticity Protected'}
        </span>
        <span className="font-mono font-semibold">
          {reportCard.verificationCode || reportCard.verification_code} · v{reportCard.version || 1}
        </span>
      </div>
    </section>
  );
};
