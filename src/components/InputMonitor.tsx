import { memo } from 'react';
import {
  ALL_PSP_BUTTONS,
  BUTTON_LABELS,
  type ControllerState,
} from '../engine/types';

interface InputMonitorProps {
  state: ControllerState;
}

const SYMBOL_COLOR: Partial<Record<string, string>> = {
  TRIANGLE: 'text-[#2fd4a2]',
  CIRCLE: 'text-[#f0636e]',
  CROSS: 'text-[#5fa8ff]',
  SQUARE: 'text-[#d47ee8]',
};

export const InputMonitor = memo(function InputMonitor({ state }: InputMonitorProps) {
  const pressedList = ALL_PSP_BUTTONS.filter((btn) => state.buttons.has(btn));
  const dotX = 50 + state.analog.x * 38;
  const dotY = 50 + state.analog.y * 38;

  return (
    <div
      aria-live="off"
      className="flex flex-col items-center justify-center w-full max-w-[300px] sm:max-w-[360px] rounded-2xl border border-[#202631] bg-[#0e1116] px-4 py-3 shadow-[inset_0_2px_14px_rgba(0,0,0,0.75)]"
    >
      <div className="flex w-full items-center justify-between gap-4">
        {/* Live active buttons readout */}
        <div className="flex flex-1 flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#7c879b]">
            <span>Input</span>
            <span className="font-mono tabular-nums">#{state.sequence}</span>
          </div>

          <div className="mt-1.5 min-h-[28px] flex items-center flex-wrap gap-x-2 gap-y-0.5 text-sm font-semibold">
            {pressedList.length === 0 ? (
              <span className="text-xs font-normal text-[#566074]">
                Ready — touch any control
              </span>
            ) : (
              pressedList.map((btn, idx) => (
                <span key={btn} className="inline-flex items-center gap-2">
                  {idx > 0 && (
                    <span className="text-[#394254] font-normal" aria-hidden="true">
                      +
                    </span>
                  )}
                  <span className={SYMBOL_COLOR[btn] ?? 'text-[#e8ecf2]'}>
                    {BUTTON_LABELS[btn]}
                  </span>
                </span>
              ))
            )}
          </div>

          <div className="mt-2 flex items-center gap-3 font-mono text-[11px] tabular-nums text-[#8a95a8]">
            <span>
              X <strong className="text-[#dce3ef]">{state.analog.x >= 0 ? '+' : ''}{state.analog.x.toFixed(2)}</strong>
            </span>
            <span>
              Y <strong className="text-[#dce3ef]">{state.analog.y >= 0 ? '+' : ''}{state.analog.y.toFixed(2)}</strong>
            </span>
          </div>
        </div>

        {/* Compact analog vector scope */}
        <div className="relative h-14 w-14 shrink-0 rounded-full border border-[#28303e] bg-[#12161d]">
          <span aria-hidden="true" className="absolute inset-x-2 top-1/2 h-px bg-[#222936]" />
          <span aria-hidden="true" className="absolute inset-y-2 left-1/2 w-px bg-[#222936]" />
          <span
            aria-hidden="true"
            style={{
              left: `${dotX}%`,
              top: `${dotY}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className={[
              'absolute h-2.5 w-2.5 rounded-full transition-colors duration-75',
              state.analog.active
                ? 'bg-[#5fa8ff] shadow-[0_0_8px_rgba(95,168,255,0.75)]'
                : 'bg-[#4f5a6e]',
            ].join(' ')}
          />
        </div>
      </div>
    </div>
  );
}, (prev, next) => prev.state.sequence === next.state.sequence);
