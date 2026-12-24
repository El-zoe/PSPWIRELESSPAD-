import {
  memo,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { ControllerInputEngine } from '../engine/ControllerInputEngine';
import type { PspButton } from '../engine/types';

interface FaceButtonsProps {
  pressed: ReadonlySet<PspButton>;
  scale: number;
  engine: ControllerInputEngine;
}

interface FaceButtonMeta {
  id: 'TRIANGLE' | 'CIRCLE' | 'CROSS' | 'SQUARE';
  label: string;
  color: string;
  glow: string;
  /** Normalized offset relative to pad center (-1..1) */
  nx: number;
  ny: number;
}

const FACE_BUTTONS: readonly FaceButtonMeta[] = [
  {
    id: 'TRIANGLE',
    label: 'Triangle',
    color: '#2fd4a2',
    glow: 'rgba(47, 212, 162, 0.36)',
    nx: 0,
    ny: -0.62,
  },
  {
    id: 'CIRCLE',
    label: 'Circle',
    color: '#f0636e',
    glow: 'rgba(240, 99, 110, 0.36)',
    nx: 0.62,
    ny: 0,
  },
  {
    id: 'CROSS',
    label: 'Cross',
    color: '#5fa8ff',
    glow: 'rgba(95, 168, 255, 0.38)',
    nx: 0,
    ny: 0.62,
  },
  {
    id: 'SQUARE',
    label: 'Square',
    color: '#d47ee8',
    glow: 'rgba(212, 126, 232, 0.36)',
    nx: -0.62,
    ny: 0,
  },
] as const;

function FaceSymbol({ id, color, pressed }: { id: FaceButtonMeta['id']; color: string; pressed: boolean }) {
  const stroke = pressed ? '#ffffff' : color;
  const sw = pressed ? 2.4 : 2.1;

  switch (id) {
    case 'TRIANGLE':
      return (
        <svg viewBox="0 0 28 28" className="w-[46%] h-[46%]" fill="none">
          <path d="M14 5L24 22H4L14 5Z" stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
        </svg>
      );
    case 'CIRCLE':
      return (
        <svg viewBox="0 0 28 28" className="w-[46%] h-[46%]" fill="none">
          <circle cx="14" cy="14" r="9" stroke={stroke} strokeWidth={sw} />
        </svg>
      );
    case 'CROSS':
      return (
        <svg viewBox="0 0 28 28" className="w-[46%] h-[46%]" fill="none">
          <path d="M7 7L21 21M21 7L7 21" stroke={stroke} strokeWidth={sw} strokeLinecap="round" />
        </svg>
      );
    case 'SQUARE':
      return (
        <svg viewBox="0 0 28 28" className="w-[46%] h-[46%]" fill="none">
          <rect x="6" y="6" width="16" height="16" rx="1.5" stroke={stroke} strokeWidth={sw} />
        </svg>
      );
  }
}

/**
 * Resolves which face button(s) a pointer is pressing inside the diamond cluster.
 * Allows effortless thumb rolling across adjacent buttons and supports simultaneous
 * 2-button chords when pressing right between two adjacent symbols.
 */
function hitTestFaceButtons(
  clientX: number,
  clientY: number,
  rect: DOMRect
): PspButton[] {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const half = rect.width / 2;
  const px = (clientX - cx) / half;
  const py = (clientY - cy) / half;

  const hits: { id: PspButton; dist: number }[] = [];
  for (const btn of FACE_BUTTONS) {
    const dist = Math.hypot(px - btn.nx, py - btn.ny);
    if (dist <= 0.56) {
      hits.push({ id: btn.id, dist });
    }
  }

  if (hits.length === 0) {
    // Fallback to nearest button if inside outer ring for zero missed edge taps
    const centerDist = Math.hypot(px, py);
    if (centerDist > 0.25 && centerDist <= 1.15) {
      let nearest = FACE_BUTTONS[0];
      let best = Infinity;
      for (const btn of FACE_BUTTONS) {
        const d = Math.hypot(px - btn.nx, py - btn.ny);
        if (d < best) {
          best = d;
          nearest = btn;
        }
      }
      return [nearest.id];
    }
    return [];
  }

  hits.sort((a, b) => a.dist - b.dist);
  // Chord only if finger is genuinely straddling two adjacent buttons
  if (hits.length >= 2 && hits[1].dist - hits[0].dist < 0.16) {
    return [hits[0].id, hits[1].id];
  }
  return [hits[0].id];
}

function FaceButtonsBase({ pressed, scale, engine }: FaceButtonsProps) {
  const clusterRef = useRef<HTMLDivElement | null>(null);
  const activePointersRef = useRef<Set<number>>(new Set());

  const clusterSize = Math.round(182 * scale);
  const buttonSize = Math.round(58 * scale);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error
    }
    activePointersRef.current.add(e.pointerId);
    if (!clusterRef.current) return;
    const buttons = hitTestFaceButtons(
      e.clientX,
      e.clientY,
      clusterRef.current.getBoundingClientRect()
    );
    engine.setPointerButtons(e.pointerId, buttons);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    if (!clusterRef.current) return;
    e.preventDefault();
    const buttons = hitTestFaceButtons(
      e.clientX,
      e.clientY,
      clusterRef.current.getBoundingClientRect()
    );
    engine.setPointerButtons(e.pointerId, buttons);
  };

  const handlePointerRelease = (e: ReactPointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    e.preventDefault();
    engine.releasePointer(e.pointerId);
  };

  return (
    <div
      ref={clusterRef}
      role="group"
      aria-label="Action Buttons"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerRelease}
      onPointerCancel={handlePointerRelease}
      onLostPointerCapture={handlePointerRelease}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        width: `${clusterSize}px`,
        height: `${clusterSize}px`,
      }}
      className="relative touch-none select-none cursor-pointer"
    >
      {/* Recessed diamond backing */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[6%] rounded-full bg-[#12151b]/70 border border-[#232833]/80 shadow-[inset_0_4px_18px_rgba(0,0,0,0.65)]"
      />

      {FACE_BUTTONS.map((btn) => {
        const isPressed = pressed.has(btn.id);
        const leftPct = 50 + btn.nx * 50;
        const topPct = 50 + btn.ny * 50;

        return (
          <div
            key={btn.id}
            role="button"
            aria-label={btn.label}
            aria-pressed={isPressed}
            style={{
              width: `${buttonSize}px`,
              height: `${buttonSize}px`,
              left: `${leftPct}%`,
              top: `${topPct}%`,
              transform: isPressed
                ? 'translate(-50%, -50%) scale(0.92)'
                : 'translate(-50%, -50%) scale(1)',
              borderColor: isPressed ? btn.color : '#333b4a',
              boxShadow: isPressed
                ? `inset 0 2px 10px rgba(0,0,0,0.55), 0 0 18px ${btn.glow}`
                : '0 4px 12px rgba(0,0,0,0.58), inset 0 1px 0 rgba(255,255,255,0.08)',
              backgroundColor: isPressed ? '#252b36' : '#1b2029',
            }}
            className="pointer-events-none absolute rounded-full border-2 flex items-center justify-center transition-transform duration-75 ease-out"
          >
            <FaceSymbol id={btn.id} color={btn.color} pressed={isPressed} />
          </div>
        );
      })}
    </div>
  );
}

export const FaceButtons = memo(FaceButtonsBase, (prev, next) => (
  prev.scale === next.scale &&
  prev.engine === next.engine &&
  prev.pressed.has('TRIANGLE') === next.pressed.has('TRIANGLE') &&
  prev.pressed.has('CIRCLE') === next.pressed.has('CIRCLE') &&
  prev.pressed.has('CROSS') === next.pressed.has('CROSS') &&
  prev.pressed.has('SQUARE') === next.pressed.has('SQUARE')
));
