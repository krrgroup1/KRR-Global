import React from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  className?: string;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  compact = false,
}) => {
  const { canInstall, showIosHint, closeIosHint, triggerInstall } = usePWAInstall();

  if (!canInstall) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          void triggerInstall();
        }}
        title="Install KRR Global App"
        className={
          className ||
          'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        {!compact && <span>Install App</span>}
      </button>

      {showIosHint && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-950">Install KRR Global on iPhone / iPad</h3>
              <button
                type="button"
                onClick={closeIosHint}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Open Safari&apos;s <Share className="inline w-3.5 h-3.5 mx-0.5 text-blue-700" /> <strong>Share</strong> menu,
              then tap <strong>Add to Home Screen</strong> to launch KRR Global like a native app.
            </p>
            <button
              type="button"
              onClick={closeIosHint}
              className="w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
