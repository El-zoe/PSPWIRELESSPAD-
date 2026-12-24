import { memo, type PointerEvent as ReactPointerEvent } from 'react';
import type { ControllerInputEngine } from '../engine/ControllerInputEngine';
import type { PspButton } from '../engine/types';

interface SystemButtonsProps {
  pressed: ReadonlySet<PspButton>;
  scale: number;
  engine: ControllerInputEngine;
  only?: 'SELECT' | 'START';
}

function SystemKey({
  id,
  label,
  pressed,
  scale,
  engine,
}: {
  id: 'SELECT' | 'START';
  label: string;
  pressed: boolean;
  scale: number;
  engine: ControllerInputEngine;
}) {
  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error
    }
    engine.setPointerButtons(e.pointerId, [id]);
  };

  const handlePointerRelease = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    engine.releasePointer(e.pointerId);
  };

  const w = Math.round(74 * scale);
  const h = Math.round(30 * scale);

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerRelease}
      onPointerCancel={handlePointerRelease}
      onLostPointerCapture={handlePointerRelease}
      onContextMenu={(e) => e.preventDefault()}
      className="group flex flex-col items-center gap-1.5 min-h-[44px] min-w-[64px] justify-center touch-none select-none cursor-pointer"
    >
      <span
        style={{ width: `${w}px`, height: `${h}px` }}
        className={[
          'flex items-center justify-center rounded-full border transition-transform duration-75',
          pressed
            ? 'translate-y-[1px] scale-[0.95] bg-[#2a3140] border-[#6e82a6] shadow-[0_0_12px_rgba(95,168,255,0.28),inset_0_2px_6px_rgba(0,0,0,0.5)]'
            : 'bg-gradient-to-b from-[#232833] to-[#171b23] border-[#384050] shadow-[0_2px_6px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.08)]',
        ].join(' ')}
      >
        <span
          className={[
            'text-[11px] font-semibold tracking-wider',
            pressed ? 'text-[#e8f0ff]' : 'text-[#9aa5b8]',
          ].join(' ')}
        >
          {label}
        </span>
      </span>
    </button>
  );
}

function SystemButtonsBase({ pressed, scale, engine, only }: SystemButtonsProps) {
  if (only === 'SELECT') {
    return (
      <SystemKey
        id="SELECT"
        label="SELECT"
        pressed={pressed.has('SELECT')}
        scale={scale}
        engine={engine}
      />
    );
  }
  if (only === 'START') {
    return (
      <SystemKey
        id="START"
        label="START"
        pressed={pressed.has('START')}
        scale={scale}
        engine={engine}
      />
    );
  }
  return (
    <div className="flex items-center justify-center gap-4 sm:gap-6">
      <SystemKey
        id="SELECT"
        label="SELECT"
        pressed={pressed.has('SELECT')}
        scale={scale}
        engine={engine}
      />
      <SystemKey
        id="START"
        label="START"
        pressed={pressed.has('START')}
        scale={scale}
        engine={engine}
      />
    </div>
  );
}

export const SystemButtons = memo(SystemButtonsBase, (prev, next) => (
  prev.scale === next.scale &&
  prev.engine === next.engine &&
  prev.only === next.only &&
  prev.pressed.has('SELECT') === next.pressed.has('SELECT') &&
  prev.pressed.has('START') === next.pressed.has('START')
));
