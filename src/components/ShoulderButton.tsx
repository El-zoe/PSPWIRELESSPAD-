import { memo, type PointerEvent as ReactPointerEvent } from 'react';
import type { ControllerInputEngine } from '../engine/ControllerInputEngine';

interface ShoulderButtonProps {
  side: 'L' | 'R';
  pressed: boolean;
  scale: number;
  engine: ControllerInputEngine;
}

export const ShoulderButton = memo(function ShoulderButton({
  side,
  pressed,
  scale,
  engine,
}: ShoulderButtonProps) {
  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if capture is unavailable
    }
    engine.setPointerButtons(e.pointerId, [side]);
  };

  const handlePointerRelease = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    engine.releasePointer(e.pointerId);
  };

  const isLeft = side === 'L';
  const widthPx = Math.round(148 * scale);
  const heightPx = Math.round(48 * scale);

  return (
    <button
      type="button"
      aria-label={`${side} Shoulder Button`}
      aria-pressed={pressed}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerRelease}
      onPointerCancel={handlePointerRelease}
      onLostPointerCapture={handlePointerRelease}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        width: `${widthPx}px`,
        height: `${heightPx}px`,
      }}
      className={[
        'relative flex items-center justify-center touch-none select-none cursor-pointer',
        'border transition-transform duration-75 ease-out',
        isLeft
          ? 'rounded-tl-[26px] rounded-br-[22px] rounded-tr-[10px] rounded-bl-[10px]'
          : 'rounded-tr-[26px] rounded-bl-[22px] rounded-tl-[10px] rounded-br-[10px]',
        pressed
          ? 'translate-y-[2px] scale-[0.97] bg-[#2a3140] border-[#6e82a6] shadow-[inset_0_2px_10px_rgba(0,0,0,0.6),0_0_16px_rgba(95,168,255,0.28)] text-[#e8f0ff]'
          : 'bg-gradient-to-b from-[#232833] to-[#161a22] border-[#343b49] shadow-[0_4px_12px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.08)] text-[#b6c0d1]',
      ].join(' ')}
    >
      <span
        className={[
          'absolute top-0 h-[2px] w-12 rounded-full transition-opacity duration-75',
          isLeft ? 'left-6' : 'right-6',
          pressed ? 'bg-[#5fa8ff] opacity-100' : 'bg-[#647189] opacity-30',
        ].join(' ')}
      />
      <span className="font-display text-lg font-semibold tracking-wider">
        {side}
      </span>
    </button>
  );
});
