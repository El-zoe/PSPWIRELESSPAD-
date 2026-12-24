import { RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';

export function RotatePrompt() {
  const [isPortraitNarrow, setIsPortraitNarrow] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const check = () => {
      const portrait = window.innerHeight > window.innerWidth;
      const narrow = window.innerWidth < 680;
      setIsPortraitNarrow(portrait && narrow);
      if (!portrait) setDismissed(false);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (!isPortraitNarrow || dismissed) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0c0e12]/95 p-6 text-center backdrop-blur-md">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#2d3443] bg-[#161a22] text-[#5fa8ff]">
        <RotateCw className="h-7 w-7" />
      </div>
      <h2 className="mt-5 text-xl font-semibold text-[#e8ecf2]">
        Rotate to Landscape
      </h2>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-[#9aa5b8]">
        PSP Wireless Pad is designed for horizontal two-thumb gameplay. Turn your
        phone sideways for the full controller layout.
      </p>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="mt-6 rounded-lg border border-[#343b49] bg-[#1b2029] px-5 py-2.5 text-sm font-medium text-[#dce3ef] hover:bg-[#242b37] transition cursor-pointer"
      >
        Continue in portrait
      </button>
    </div>
  );
}
