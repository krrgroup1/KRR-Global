import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Globe,
  Laptop,
  MoreVertical,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall, type InstallPlatform } from '../../hooks/usePWAInstall.ts';
import { QrCodeSvg } from './QrCodeSvg.tsx';

interface PWAInstallButtonProps {
  className?: string;
  compact?: boolean;
  label?: string;
  appName?: string;
}

const DEVICE_TABS: Array<{ id: InstallPlatform; label: string; icon: React.ReactNode }> = [
  { id: 'android', label: 'Android', icon: <Smartphone className="w-3.5 h-3.5" /> },
  { id: 'ios', label: 'iPhone / iPad', icon: <Smartphone className="w-3.5 h-3.5" /> },
  { id: 'desktop', label: 'Windows / Mac', icon: <Laptop className="w-3.5 h-3.5" /> },
  { id: 'firefox', label: 'Firefox', icon: <Globe className="w-3.5 h-3.5" /> },
];

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  compact = false,
  label = 'Install App',
  appName = 'KRR Global',
}) => {
  const {
    canInstall,
    isNativePromptReady,
    platform,
    showInstallGuide,
    closeInstallGuide,
    triggerInstall,
  } = usePWAInstall();
  const [activeTab, setActiveTab] = useState<InstallPlatform>(platform);
  const [copied, setCopied] = useState(false);

  if (!canInstall) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin : 'https://krrglobal.online';

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setActiveTab(platform);
          void triggerInstall();
        }}
        title={`Install ${appName} on your device`}
        className={
          className ||
          'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        {!compact && <span>{label}</span>}
      </button>

      {showInstallGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          onClick={closeInstallGuide}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-950">Install {appName} on Any Device</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Fast full-screen launch, home-screen icon, and offline-ready shell — no app store needed.
                </p>
              </div>
              <button
                type="button"
                onClick={closeInstallGuide}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isNativePromptReady && (
              <button
                type="button"
                onClick={() => {
                  void triggerInstall();
                }}
                className="w-full py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Install Now (One-Click Browser Prompt)
              </button>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-xl">
              {DEVICE_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    activeTab === t.id
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.icon}
                  <span className="truncate">{t.label}</span>
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-2.5">
              {activeTab === 'android' && (
                <>
                  <p className="font-bold text-slate-900">Android (Chrome, Edge, Samsung Internet)</p>
                  <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                    <li>Open this site in <strong>Chrome</strong>, <strong>Edge</strong>, or <strong>Samsung Internet</strong>.</li>
                    <li>Tap the <MoreVertical className="inline w-3.5 h-3.5 mx-0.5 text-slate-700" /> menu icon in the browser toolbar.</li>
                    <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                    <li>Confirm <strong>Install</strong> to place {appName} on your app drawer and home screen.</li>
                  </ol>
                </>
              )}
              {activeTab === 'ios' && (
                <>
                  <p className="font-bold text-slate-900">iPhone / iPad (Safari)</p>
                  <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                    <li>Open this link in <strong>Safari</strong> (iOS requires Safari to install web apps).</li>
                    <li>Tap the <Share className="inline w-3.5 h-3.5 mx-0.5 text-blue-700" /> <strong>Share</strong> icon in the toolbar.</li>
                    <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                    <li>Tap <strong>Add</strong> in the top-right corner to launch {appName} full-screen.</li>
                  </ol>
                </>
              )}
              {activeTab === 'desktop' && (
                <>
                  <p className="font-bold text-slate-900">Windows / macOS / Chromebook</p>
                  <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                    <li>In <strong>Chrome</strong> or <strong>Edge</strong>, look at the right side of the address bar for the <strong>Install</strong> icon.</li>
                    <li>Or open the browser menu and select <strong>Save and share → Install {appName}</strong> (Edge: <strong>Apps → Install</strong>).</li>
                    <li>On <strong>macOS Safari</strong>, choose <strong>File → Add to Dock</strong>.</li>
                  </ol>
                </>
              )}
              {activeTab === 'firefox' && (
                <>
                  <p className="font-bold text-slate-900">Firefox (Android & Desktop)</p>
                  <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                    <li>On <strong>Android Firefox</strong>, tap the three-dot menu and select <strong>Install</strong> or <strong>Add to Home screen</strong>.</li>
                    <li>On <strong>Desktop Firefox</strong>, bookmark this page or open it in Chrome/Edge to install as a standalone desktop window.</li>
                  </ol>
                </>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-slate-200 p-3.5 bg-white">
              <QrCodeSvg value={appUrl} size={76} />
              <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
                <p className="text-xs font-bold text-slate-900">Open & install on another phone or tablet</p>
                <p className="text-[11px] text-slate-500">Scan this QR code with your phone camera or copy the direct link below.</p>
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Link Copied' : 'Copy App Link'}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={closeInstallGuide}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
