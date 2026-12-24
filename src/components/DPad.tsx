import {
  memo,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { ControllerInputEngine } from '../engine/ControllerInputEngine';
import type { PspButton } from '../engine/types';

interface DPadProps {
  pressed: ReadonlySet<PspButton>;
  scale: number;
  engine: ControllerInputEngine;
}

/**
 * Computes pressed cardinal or diagonal D-Pad buttons from a touch position
 * inside the D-Pad circular hitbox. Supports smooth rolling between directions
 * and true 8-way diagonal input.
 */
function resolveDpadButtons(dx: number, dy: number, radius: number): PspButton[] {
  const dist = Math.hypot(dx, dy);
  if (dist < radius * 0.16) return [];

  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI; // -180..180 (0=right, 90=down)
  const result: PspButton[] = [];

  // Generous 125-degree cones allow natural 45-degree diagonal overlap
  if (angleDeg >= -148 && angleDeg <= -32) result.push('UP');
  if (angleDeg >= 32 && angleDeg <= 148) result.push('DOWN');
  if (angleDeg >= -58 && angleDeg <= 58) result.push('RIGHT');
  if (angleDeg >= 122 || angleDeg <= -122) result.push('LEFT');

  return result;
}

function DPadBase({ pressed, scale, engine }: DPadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerRef = useRef<number | null>(null);

  const sizePx = Math.round(148 * scale);
  const armW = Math.round(44 * scale);
  const armH = Math.round(48 * scale);

  const updateFromEvent = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2;
    const buttons = resolveDpadButtons(e.clientX - cx, e.clientY - cy, radius);
    engine.setPointerButtons(e.pointerId, buttons);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error
    }
    activePointerRef.current = e.pointerId;
    updateFromEvent(e);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.preventDefault();
    updateFromEvent(e);
  };

  const handlePointerRelease = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current === e.pointerId) {
      activePointerRef.current = null;
    }
    e.preventDefault();
    engine.releasePointer(e.pointerId);
  };

  const isUp = pressed.has('UP');
  const isDown = pressed.has('DOWN');
  const isLeft = pressed.has('LEFT');
  const isRight = pressed.has('RIGHT');

  const arrowActiveClass = 'fill-[#e8f0ff]';
  const arrowIdleClass = 'fill-[#687387]';

  return (
    <div
      ref={padRef}
      role="group"
      aria-label="Directional Pad"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerRelease}
      onPointerCancel={handlePointerRelease}
      onLostPointerCapture={handlePointerRelease}
      onContextMenu={(e) => e.preventDefault()}
      style={{ width: `${sizePx}px`, height: `${sizePx}px` }}
      className="relative flex items-center justify-center rounded-full touch-none select-none cursor-pointer bg-[#12151b] border border-[#232833] shadow-[inset_0_3px_14px_rgba(0,0,0,0.72),0_1px_0_rgba(255,255,255,0.04)]"
    >
      {/* Subtle diagonal guide notches */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[14%] rounded-full border border-dashed border-[#262d3a]/60"
      />

      {/* Up Arm */}
      <div
        style={{ width: `${armW}px`, height: `${armH}px` }}
        className={[
          'pointer-events-none absolute top-[6%] left-1/2 -translate-x-1/2 flex items-start justify-center pt-[10px]',
          'rounded-t-[10px] rounded-b-[4px] border border-b-0 transition-transform duration-75',
          isUp
            ? 'translate-y-[2px] bg-[#2a3140] border-[#6e82a6] shadow-[0_0_12px_rgba(95,168,255,0.28)]'
            : 'bg-gradient-to-b from-[#252b36] to-[#1a1f28] border-[#384050] shadow-[0_3px_6px_rgba(0,0,0,0.5)]',
        ].join(' ')}
      >
        <svg viewBox="0 0 12 10" className="w-3 h-2.5">
          <path d="M6 1L11 9H1L6 1Z" className={isUp ? arrowActiveClass : arrowIdleClass} />
        </svg>
      </div>

      {/* Down Arm */}
      <div
        style={{ width: `${armW}px`, height: `${armH}px` }}
        className={[
          'pointer-events-none absolute bottom-[6%] left-1/2 -translate-x-1/2 flex items-end justify-center pb-[10px]',
          'rounded-b-[10px] rounded-t-[4px] border border-t-0 transition-transform duration-75',
          isDown
            ? '-translate-y-[2px] bg-[#2a3140] border-[#6e82a6] shadow-[0_0_12px_rgba(95,168,255,0.28)]'
            : 'bg-gradient-to-t from-[#252b36] to-[#1a1f28] border-[#384050] shadow-[0_3px_6px_rgba(0,0,0,0.5)]',
        ].join(' ')}
      >
        <svg viewBox="0 0 12 10" className="w-3 h-2.5">
          <path d="M6 9L1 1H11L6 9Z" className={isDown ? arrowActiveClass : arrowIdleClass} />
        </svg>
      </div>

      {/* Left Arm */}
      <div
        style={{ width: `${armH}px`, height: `${armW}px` }}
        className={[
          'pointer-events-none absolute left-[6%] top-1/2 -translate-y-1/2 flex items-center justify-start pl-[10px]',
          'rounded-l-[10px] rounded-r-[4px] border border-r-0 transition-transform duration-75',
          isLeft
            ? 'translate-x-[2px] bg-[#2a3140] border-[#6e82a6] shadow-[0_0_12px_rgba(95,168,255,0.28)]'
            : 'bg-gradient-to-r from-[#252b36] to-[#1a1f28] border-[#384050] shadow-[0_3px_6px_rgba(0,0,0,0.5)]',
        ].join(' ')}
      >
        <svg viewBox="0 0 10 12" className="w-2.5 h-3">
          <path d="M1 6L9 1V11L1 6Z" className={isLeft ? arrowActiveClass : arrowIdleClass} />
        </svg>
      </div>

      {/* Right Arm */}
      <div
        style={{ width: `${armH}px`, height: `${armW}px` }}
        className={[
          'pointer-events-none absolute right-[6%] top-1/2 -translate-y-1/2 flex items-center justify-end pr-[10px]',
          'rounded-r-[10px] rounded-l-[4px] border border-l-0 transition-transform duration-75',
          isRight
            ? '-translate-x-[2px] bg-[#2a3140] border-[#6e82a6] shadow-[0_0_12px_rgba(95,168,255,0.28)]'
            : 'bg-gradient-to-l from-[#252b36] to-[#1a1f28] border-[#384050] shadow-[0_3px_6px_rgba(0,0,0,0.5)]',
        ].join(' ')}
      >
        <svg viewBox="0 0 10 12" className="w-2.5 h-3">
          <path d="M9 6L1 11V1L9 6Z" className={isRight ? arrowActiveClass : arrowIdleClass} />
        </svg>
      </div>

      {/* Center recessed pivot */}
      <div
        style={{ width: `${Math.round(armW * 0.88)}px`, height: `${Math.round(armW * 0.88)}px` }}
        className="pointer-events-none relative z-10 rounded-full bg-[#1a1e26] border border-[#2d3443] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)] flex items-center justify-center"
      >
        <div className="w-2.5 h-2.5 rounded-full bg-[#0f1217] border border-[#282e3b]" />
      </div>
    </div>
  );
}

export const DPad = memo(DPadBase, (prev, next) => (
  prev.scale === next.scale &&
  prev.engine === next.engine &&
  prev.pressed.has('UP') === next.pressed.has('UP') &&
  prev.pressed.has('DOWN') === next.pressed.has('DOWN') &&
  prev.pressed.has('LEFT') === next.pressed.has('LEFT') &&
  prev.pressed.has('RIGHT') === next.pressed.has('RIGHT')
));
