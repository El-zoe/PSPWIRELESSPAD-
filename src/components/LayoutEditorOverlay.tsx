import { Check, Move, RotateCcw, Save, X } from 'lucide-react';
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ALL_CUSTOM_CONTROLS,
  BUILT_IN_LAYOUT_PRESETS,
  CONTROL_META,
  DEFAULT_CUSTOM_LAYOUT,
  cloneLayout,
  loadSavedLayoutPresets,
  saveCustomLayoutPresets,
  type CustomControlId,
  type CustomLayoutMap,
  type LayoutPreset,
} from '../engine/layout';

interface LayoutEditorOverlayProps {
  layout: CustomLayoutMap;
  onChangeLayout: (next: CustomLayoutMap) => void;
  onExit: () => void;
}

export function LayoutEditorOverlay({
  layout,
  onChangeLayout,
  onExit,
}: LayoutEditorOverlayProps) {
  const [selected, setSelected] = useState<CustomControlId>('face');
  const [presets, setPresets] = useState<LayoutPreset[]>(() => [
    ...BUILT_IN_LAYOUT_PRESETS,
    ...loadSavedLayoutPresets(),
  ]);
  const [presetName, setPresetName] = useState('');
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const draggingRef = useRef<{
    id: CustomControlId;
    pointerId: number;
    startX: number;
    startY: number;
    origXPct: number;
    origYPct: number;
  } | null>(null);

  const selectedTransform = layout[selected];

  const handleDragStart = (
    id: CustomControlId,
    e: ReactPointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setSelected(id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    draggingRef.current = {
      id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origXPct: layout[id].xPct,
      origYPct: layout[id].yPct,
    };
  };

  const handleDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dxPct = ((e.clientX - drag.startX) / w) * 100;
    const dyPct = ((e.clientY - drag.startY) / h) * 100;
    const nextXPct = Math.round(Math.min(95, Math.max(5, drag.origXPct + dxPct)) * 10) / 10;
    const nextYPct = Math.round(Math.min(93, Math.max(7, drag.origYPct + dyPct)) * 10) / 10;

    onChangeLayout({
      ...layout,
      [drag.id]: {
        ...layout[drag.id],
        xPct: nextXPct,
        yPct: nextYPct,
      },
    });
  };

  const handleDragEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (draggingRef.current?.pointerId === e.pointerId) {
      draggingRef.current = null;
    }
  };

  const updateSelected = (patch: Partial<{ scale: number; opacity: number }>) => {
    onChangeLayout({
      ...layout,
      [selected]: {
        ...layout[selected],
        ...patch,
      },
    });
  };

  const handleSavePreset = () => {
    const clean = presetName.trim().slice(0, 28);
    if (!clean) return;
    const nextPreset: LayoutPreset = {
      id: `custom-${Date.now()}`,
      name: clean,
      builtIn: false,
      layout: cloneLayout(layout),
    };
    const nextAll = [...presets, nextPreset];
    setPresets(nextAll);
    saveCustomLayoutPresets(nextAll);
    setPresetName('');
    setSavedToast(`Saved "${clean}"`);
    window.setTimeout(() => setSavedToast(null), 1800);
  };

  const handleRestoreDefault = () => {
    onChangeLayout(cloneLayout(DEFAULT_CUSTOM_LAYOUT));
    setSavedToast('Restored default PSP layout');
    window.setTimeout(() => setSavedToast(null), 1600);
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[1px] select-none touch-none">
      {/* Subtle responsive alignment grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, #3a465c 1px, transparent 1px), linear-gradient(to bottom, #3a465c 1px, transparent 1px)',
          backgroundSize: '10% 10%',
        }}
      />

      {/* Draggable control handles */}
      {ALL_CUSTOM_CONTROLS.map((id) => {
        const tf = layout[id];
        const isSelected = selected === id;
        return (
          <div
            key={id}
            onPointerDown={(e) => handleDragStart(id, e)}
            onPointerMove={handleDragMove}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragEnd}
            style={{
              left: `${tf.xPct}%`,
              top: `${tf.yPct}%`,
              opacity: tf.opacity,
              transform: `translate(-50%, -50%) scale(${tf.scale})`,
            }}
            className={[
              'absolute flex items-center gap-1.5 rounded-xl border-2 px-3 py-2 text-xs font-semibold cursor-grab active:cursor-grabbing transition-colors',
              id === 'face' || id === 'dpad' ? 'min-w-[116px] min-h-[76px] justify-center' : '',
              id === 'analog' ? 'min-w-[92px] min-h-[76px] justify-center rounded-full' : '',
              id === 'lShoulder' || id === 'rShoulder' ? 'min-w-[112px] min-h-[42px] justify-center' : '',
              isSelected
                ? 'border-[#5fa8ff] bg-[#1e314d]/90 text-white shadow-[0_0_20px_rgba(95,168,255,0.45)]'
                : 'border-[#4a566d] bg-[#151a24]/85 text-[#c7d1e2]',
            ].join(' ')}
          >
            <Move className="h-3.5 w-3.5 shrink-0 opacity-80" />
            <span className="whitespace-nowrap">{CONTROL_META[id].label}</span>
          </div>
        );
      })}

      {/* Compact floating inspector toolbar */}
      <div className="fixed left-1/2 top-2 z-50 -translate-x-1/2 w-[min(96vw,700px)] rounded-2xl border border-[#2f394c] bg-[#11151d]/95 p-3 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#222937]">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#e8ecf2]">
            <Move className="h-3.5 w-3.5 text-[#5fa8ff]" />
            <span>Drag Controls · Editing: {CONTROL_META[selected].label}</span>
            {savedToast && (
              <span className="text-[11px] font-medium text-[#2fd4a2]">
                ({savedToast})
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleRestoreDefault}
              className="inline-flex items-center gap-1 rounded-lg border border-[#303a4c] bg-[#1a202c] px-2.5 py-1.5 text-[11px] font-medium text-[#c7d1e2] hover:bg-[#232b3b] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Default PSP</span>
            </button>
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1 rounded-lg bg-[#2e6fd6] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#3a7ce4] cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Done</span>
            </button>
          </div>
        </div>

        {/* Selected control size & transparency */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2.5 items-end">
          <div>
            <div className="flex justify-between text-[11px] text-[#9aa5b8] mb-1">
              <span>Size</span>
              <span className="font-mono">{Math.round(selectedTransform.scale * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.65}
              max={1.5}
              step={0.05}
              value={selectedTransform.scale}
              onChange={(e) => updateSelected({ scale: parseFloat(e.target.value) })}
              className="pad-slider w-full"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] text-[#9aa5b8] mb-1">
              <span>Opacity</span>
              <span className="font-mono">{Math.round(selectedTransform.opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.25}
              max={1.0}
              step={0.05}
              value={selectedTransform.opacity}
              onChange={(e) => updateSelected({ opacity: parseFloat(e.target.value) })}
              className="pad-slider w-full"
            />
          </div>
          <div className="col-span-2 flex items-center gap-1.5">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Preset name..."
              maxLength={28}
              className="flex-1 min-w-0 rounded-lg border border-[#2f384a] bg-[#0b0e14] px-2.5 py-1.5 text-xs text-[#e8ecf2] placeholder-[#586377]"
            />
            <button
              type="button"
              onClick={handleSavePreset}
              disabled={!presetName.trim()}
              className="inline-flex items-center gap-1 rounded-lg border border-[#3a4a63] bg-[#1e2d44] px-2.5 py-1.5 text-[11px] font-medium text-[#dce7f8] disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Save className="h-3 w-3" />
              <span>Save</span>
            </button>
          </div>
        </div>

        {/* Presets strip */}
        <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {presets.map((preset) => (
            <div key={preset.id} className="inline-flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onChangeLayout(cloneLayout(preset.layout))}
                className="rounded-md border border-[#2d3648] bg-[#181d27] px-2.5 py-1 text-[11px] font-medium text-[#c5cede] hover:border-[#5fa8ff] hover:text-white cursor-pointer"
              >
                {preset.name}
              </button>
              {!preset.builtIn && (
                <button
                  type="button"
                  aria-label={`Delete preset ${preset.name}`}
                  onClick={() => {
                    const next = presets.filter((p) => p.id !== preset.id);
                    setPresets(next);
                    saveCustomLayoutPresets(next);
                  }}
                  className="text-[#6f7b91] hover:text-[#f5a3aa] cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
