import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
  className?: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 96,
  label,
  className = '',
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value || 'KRR-VERIFY', {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div className={`inline-flex flex-col items-center gap-1 ${className}`}>
      <div
        className="rounded-lg border border-slate-300 bg-white p-1.5 shadow-xs flex items-center justify-center"
        style={{ width: size + 12, height: size + 12 }}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={label ? `QR verification for ${label}` : 'Verification QR code'}
            width={size}
            height={size}
            className="block object-contain"
          />
        ) : (
          <div className="text-[10px] font-mono text-slate-400">QR...</div>
        )}
      </div>
      {label && (
        <span className="text-[10px] font-mono font-semibold text-slate-600 tracking-tight">
          {label}
        </span>
      )}
    </div>
  );
};
