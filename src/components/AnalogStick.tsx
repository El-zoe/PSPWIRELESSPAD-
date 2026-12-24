import {
  memo,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { ControllerInputEngine } from '../engine/ControllerInputEngine';
import type { AnalogVector } from '../engine/types';

interface AnalogStickProps {
  analog: AnalogVector;
  deadzone: number;
  scale: number;
  engine: ControllerInputEngine;
}

function AnalogStickBase({
  analog,
  deadzone,
  scale,
  engine,
}: AnalogStickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);

  const baseSize = Math.round(112 * scale);
  const knobSize = Math.round(54 * scale);
  const maxTravel = (baseSize - knobSize) * 0.48;

  const updateFromEvent = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const rawX = maxTravel > 0 ? dx / maxTravel : 0;
    const rawY = maxTravel > 0 ? dy / maxTravel : 0;
    engine.updateAnalog(e.pointerId, rawX, rawY);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error
    }
    pointerIdRef.current = e.pointerId;
    updateFromEvent(e);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    updateFromEvent(e);
  };

  const handlePointerRelease = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current === e.pointerId) {
      pointerIdRef.current = null;
    }
    e.preventDefault();
    engine.releaseAnalog(e.pointerId);
  };

  // Convert normalized analog output back to clamped knob translation
  const knobX = analog.x * maxTravel;
  const knobY = analog.y * maxTravel;
  const deadzonePct = Math.round(Math.max(10, Math.min(45, deadzone * 100)));

  return (
    <div
      ref={baseRef}
      role="slider"
      aria-label="Analog Stick"
      aria-valuetext={`X ${analog.x.toFixed(2)}, Y ${analog.y.toFixed(2)}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerRelease}
      onPointerCancel={handlePointerRelease}
      onLostPointerCapture={handlePointerRelease}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        width: `${baseSize}px`,
        height: `${baseSize}px`,
      }}
      className={[
        'relative flex items-center justify-center rounded-full touch-none select-none cursor-grab active:cursor-grabbing',
        'bg-[#111419] border shadow-[inset_0_4px_16px_rgba(0,0,0,0.8),0_1px_0_rgba(255,255,255,0.04)]',
        analog.active ? 'border-[#4d6285]' : 'border-[#252b37]',
      ].join(' ')}
    >
      {/* Axis crosshairs */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-[16%] h-px bg-[#222834]" />
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-[16%] w-px bg-[#222834]" />

      {/* Deadzone guide ring */}
      <span
        aria-hidden="true"
        style={{
          width: `${deadzonePct}%`,
          height: `${deadzonePct}%`,
        }}
        className="pointer-events-none absolute rounded-full border border-[#2c3445]"
      />

      {/* Direction glow indicator vector line */}
      {analog.active && analog.magnitude > 0.05 && (
        <span
          aria-hidden="true"
          style={{
            width: `${Math.min(maxTravel, Math.hypot(knobX, knobY))}px`,
            transform: `rotate(${(Math.atan2(knobY, knobX) * 180) / Math.PI}deg)`,
          }}
          className="pointer-events-none absolute left-1/2 top-1/2 h-[2px] -mt-[1px] origin-left bg-[#5fa8ff]/60 rounded-full"
        />
      )}

      {/* PSP-style textured sliding analog nub */}
      <div
        style={{
          width: `${knobSize}px`,
          height: `${knobSize}px`,
          transform: `translate3d(${knobX}px, ${knobY}px, 0)`,
          transition: analog.active ? 'none' : 'transform 120ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className={[
          'pointer-events-none relative z-10 rounded-full border-2 flex items-center justify-center',
          analog.active
            ? 'bg-gradient-to-b from-[#313949] to-[#1e2430] border-[#5fa8ff] shadow-[0_0_16px_rgba(95,168,255,0.3),0_4px_12px_rgba(0,0,0,0.65)]'
            : 'bg-gradient-to-b from-[#2b313d] to-[#191d25] border-[#424b5d] shadow-[0_4px_12px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.1)]',
        ].join(' ')}
      >
        {/* Concentric PSP thumb grip texture */}
        <span className="w-[70%] h-[70%] rounded-full border border-[#454f62]/60 flex items-center justify-center">
          <span className="w-[46%] h-[46%] rounded-full border border-[#454f62]/60 flex items-center justify-center">
            <span
              className={[
                'w-1.5 h-1.5 rounded-full transition-colors duration-75',
                analog.active ? 'bg-[#5fa8ff]' : 'bg-[#556074]',
              ].join(' ')}
            />
          </span>
        </span>
      </div>
    </div>
  );
}

export const AnalogStick = memo(AnalogStickBase, (prev, next) => (
  prev.scale === next.scale &&
  prev.deadzone === next.deadzone &&
  prev.engine === next.engine &&
  prev.analog.x === next.analog.x &&
  prev.analog.y === next.analog.y &&
  prev.analog.active === next.analog.active &&
  prev.analog.magnitude === next.analog.magnitude
));
