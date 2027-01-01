import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Install AlpenCore as an offline desktop or mobile app"
        className={`h-7 px-2 rounded-md bg-[#5ec4f2]/18 hover:bg-[#5ec4f2]/30 border border-[#5ec4f2]/40 text-[#5ec4f2] text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap`}
      >
        <Download className="w-3 h-3" />
        {compact ? 'Install' : 'Install App'}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="Install AlpenCore on iPhone / iPad"
          className="h-7 px-2 rounded-md bg-white/8 hover:bg-white/15 border border-white/15 text-[#c6d8e7] text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Smartphone className="w-3 h-3" />
          Install
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#101a24] border border-white/15 p-5 text-[#eef4f9] shadow-2xl space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm">Install AlpenCore on iOS</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close iOS install instructions"
                  className="w-7 h-7 rounded hover:bg-white/10 flex items-center justify-center text-[#9eb6cb] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[#c6d8e7] leading-relaxed">
                1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong> for full offline studio &amp; game player access.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 rounded-lg bg-[#5ec4f2] text-[#0a1219] text-xs font-bold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-12 left-4 z-40 flex items-center gap-2 rounded-lg bg-[#e88d2a] px-3 py-1.5 text-[11px] font-bold text-[#0a1219] shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      Offline Mode — Cached studio &amp; player active
    </div>
  );
};
