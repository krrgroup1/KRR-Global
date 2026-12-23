import React from 'react';
import { translateReportLabel } from '../../i18n/translations';
import { QrCodeSvg } from '../common/QrCodeSvg';
import { ReportCardPageSharedProps } from './FrontCover';
import { getConfiguredApiBaseUrl } from '../../services/api/apiClient';

export const ApprovalAndSignatureSection: React.FC<ReportCardPageSharedProps> = ({
  reportCard,
  schoolName = '',
  language,
  customDict,
  primaryColor,
}) => {
  const tpl = reportCard.templateSnapshot || reportCard.template_snapshot || {};
  const assets = reportCard.assetsSnapshot || reportCard.assets_snapshot || {};
  const signatures: any[] = reportCard.signaturesApplied || reportCard.signatures_applied || [];
  const verifyCode = reportCard.verificationCode || reportCard.verification_code || '';
  const verifyUrl = `${getConfiguredApiBaseUrl()}/report-cards/verify/${encodeURIComponent(verifyCode)}`;
  const t = (key: string) => translateReportLabel(key, language, customDict);

  return (
    <div className="space-y-4">
      {/* Principal Authorization & Decision */}
      <div className="rounded-lg border border-slate-300 p-3.5 bg-white text-xs space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[10px] font-bold uppercase text-slate-500">{t('rc.principal_decision')}</div>
          <div className="text-xs font-black text-emerald-800">
            {reportCard.promotionDecision || reportCard.promotion_decision || 'Pending Council'}
          </div>
        </div>
        <p className="text-slate-700">
          {reportCard.principalRemark || reportCard.principal_remark || 'Reviewed and cleared for institutional issuance.'}
        </p>
      </div>

      {/* Authorized Signatures + QR Verification */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            {t('rc.authorized_signatures')}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {signatures.length > 0 ? (
              signatures.map((sig: any, idx: number) => (
                <div key={idx} className="rounded-lg border border-slate-300 p-2 text-center bg-white">
                  {sig.signatureDataUrl ? (
                    <img
                      src={sig.signatureDataUrl}
                      alt={sig.signatoryName}
                      className="h-9 mx-auto object-contain"
                    />
                  ) : (
                    <div className="h-9 flex items-center justify-center font-serif italic text-xs text-blue-900 border-b border-slate-200">
                      {sig.signatoryName}
                    </div>
                  )}
                  <div className="text-[10px] font-bold text-slate-900 mt-1">{sig.signatoryName}</div>
                  <div className="text-[9px] text-slate-500">{sig.officialTitle}</div>
                </div>
              ))
            ) : (
              <div className="col-span-2 rounded-lg border border-dashed border-slate-300 p-4 text-center text-[11px] text-slate-500">
                Draft record — authorized signatures attach automatically upon Principal approval.
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0 flex flex-col items-center gap-2">
          {assets.schoolStamp && (
            <img src={assets.schoolStamp} alt="Official Stamp" className="h-14 w-14 object-contain opacity-90" />
          )}
          {tpl.showQrCode !== false && verifyCode && (
            <QrCodeSvg value={verifyUrl} size={86} label={verifyCode} />
          )}
        </div>
      </div>

      <div className="border-t-2 pt-2.5 flex items-center justify-between text-[10px] text-slate-600" style={{ borderColor: primaryColor }}>
        <span>{t('rc.verify_authenticity')}: {verifyCode}</span>
        <span className="font-mono">
          {schoolName} · {reportCard.approvedByName || reportCard.approved_by_name || 'Pending Sign-off'}
        </span>
      </div>
    </div>
  );
};
