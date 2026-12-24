import { Download } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Install App"
        className={
          compact
            ? 'flex items-center justify-center min-w-[40px] min-h-[40px] rounded-lg border border-[#343b49] bg-[#1a1f28] text-[#cfd7e6] hover:bg-[#242b37] hover:text-white active:scale-95 transition whitespace-nowrap shrink-0 cursor-pointer'
            : 'flex items-center justify-center gap-2 rounded-lg bg-[#2e6fd6] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3b7de6] active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        {!compact && <span>Install App</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Install on iOS"
          className={
            compact
              ? 'flex items-center justify-center min-w-[40px] min-h-[40px] rounded-lg border border-[#343b49] bg-[#1a1f28] text-[#cfd7e6] hover:bg-[#242b37] hover:text-white active:scale-95 transition whitespace-nowrap shrink-0 cursor-pointer'
              : 'flex items-center justify-center gap-2 rounded-lg border border-[#343b49] bg-[#1a1f28] px-4 py-2.5 text-sm font-medium text-[#dce3ef] hover:bg-[#242b37] transition whitespace-nowrap shrink-0 cursor-pointer'
          }
        >
          <Download className="w-4 h-4 shrink-0" />
          {!compact && <span>Install on iOS</span>}
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-[#2d3443] bg-[#15181f] p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base font-semibold text-[#e8ecf2]">
                Install PSP Wireless Pad
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#a7b1c4]">
                1. Tap the <strong className="text-[#e8ecf2]">Share</strong> icon
                in Safari.
                <br />
                2. Scroll down and select{' '}
                <strong className="text-[#e8ecf2]">Add to Home Screen</strong>.
                <br />
                3. Launch from your home screen for fullscreen play.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#252b36] py-2.5 text-sm font-medium text-[#e8ecf2] hover:bg-[#313947] transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
