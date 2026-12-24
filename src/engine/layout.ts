export type CustomControlId =
  | 'lShoulder'
  | 'rShoulder'
  | 'dpad'
  | 'analog'
  | 'face'
  | 'select'
  | 'start';

export interface ControlTransform {
  /** Horizontal center position as percentage of viewport width (4..96) */
  xPct: number;
  /** Vertical center position as percentage of viewport height (6..94) */
  yPct: number;
  /** Individual size multiplier (0.65..1.5) */
  scale: number;
  /** Individual opacity multiplier (0.25..1.0) */
  opacity: number;
}

export type CustomLayoutMap = Record<CustomControlId, ControlTransform>;

export interface LayoutPreset {
  id: string;
  name: string;
  builtIn?: boolean;
  layout: CustomLayoutMap;
}

export const CONTROL_META: Readonly<Record<CustomControlId, { label: string }>> = {
  lShoulder: { label: 'L Shoulder' },
  rShoulder: { label: 'R Shoulder' },
  dpad: { label: 'D-Pad' },
  analog: { label: 'Analog Stick' },
  face: { label: 'Face Buttons' },
  select: { label: 'SELECT' },
  start: { label: 'START' },
};

export const ALL_CUSTOM_CONTROLS: readonly CustomControlId[] = [
  'lShoulder',
  'rShoulder',
  'dpad',
  'analog',
  'face',
  'select',
  'start',
] as const;

export const DEFAULT_CUSTOM_LAYOUT: CustomLayoutMap = {
  lShoulder: { xPct: 12, yPct: 10, scale: 1.0, opacity: 1.0 },
  rShoulder: { xPct: 88, yPct: 10, scale: 1.0, opacity: 1.0 },
  dpad: { xPct: 15, yPct: 44, scale: 1.0, opacity: 1.0 },
  analog: { xPct: 15, yPct: 78, scale: 1.0, opacity: 1.0 },
  face: { xPct: 84, yPct: 58, scale: 1.0, opacity: 1.0 },
  select: { xPct: 42, yPct: 88, scale: 1.0, opacity: 1.0 },
  start: { xPct: 58, yPct: 88, scale: 1.0, opacity: 1.0 },
};

export const BUILT_IN_LAYOUT_PRESETS: readonly LayoutPreset[] = [
  {
    id: 'classic-psp',
    name: 'Classic PSP',
    builtIn: true,
    layout: DEFAULT_CUSTOM_LAYOUT,
  },
  {
    id: 'modern-analog-top',
    name: 'Analog Top',
    builtIn: true,
    layout: {
      lShoulder: { xPct: 12, yPct: 10, scale: 1.0, opacity: 1.0 },
      rShoulder: { xPct: 88, yPct: 10, scale: 1.0, opacity: 1.0 },
      analog: { xPct: 15, yPct: 44, scale: 1.05, opacity: 1.0 },
      dpad: { xPct: 15, yPct: 77, scale: 0.96, opacity: 1.0 },
      face: { xPct: 84, yPct: 58, scale: 1.02, opacity: 1.0 },
      select: { xPct: 42, yPct: 88, scale: 1.0, opacity: 1.0 },
      start: { xPct: 58, yPct: 88, scale: 1.0, opacity: 1.0 },
    },
  },
  {
    id: 'compact-thumb',
    name: 'Compact Phone',
    builtIn: true,
    layout: {
      lShoulder: { xPct: 13, yPct: 12, scale: 0.88, opacity: 0.95 },
      rShoulder: { xPct: 87, yPct: 12, scale: 0.88, opacity: 0.95 },
      dpad: { xPct: 16, yPct: 42, scale: 0.86, opacity: 0.95 },
      analog: { xPct: 24, yPct: 76, scale: 0.88, opacity: 0.95 },
      face: { xPct: 82, yPct: 56, scale: 0.9, opacity: 0.95 },
      select: { xPct: 43, yPct: 88, scale: 0.9, opacity: 0.9 },
      start: { xPct: 57, yPct: 88, scale: 0.9, opacity: 0.9 },
    },
  },
  {
    id: 'wide-tablet',
    name: 'Wide Tablet',
    builtIn: true,
    layout: {
      lShoulder: { xPct: 10, yPct: 11, scale: 1.15, opacity: 0.96 },
      rShoulder: { xPct: 90, yPct: 11, scale: 1.15, opacity: 0.96 },
      dpad: { xPct: 12, yPct: 46, scale: 1.12, opacity: 0.96 },
      analog: { xPct: 20, yPct: 79, scale: 1.12, opacity: 0.96 },
      face: { xPct: 87, yPct: 58, scale: 1.14, opacity: 0.96 },
      select: { xPct: 44, yPct: 89, scale: 1.05, opacity: 0.9 },
      start: { xPct: 56, yPct: 89, scale: 1.05, opacity: 0.9 },
    },
  },
];

function clamp(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

export function sanitizeControlTransform(
  raw: Partial<ControlTransform> | undefined,
  fallback: ControlTransform
): ControlTransform {
  return {
    xPct: Math.round(clamp(Number(raw?.xPct), 4, 96, fallback.xPct) * 10) / 10,
    yPct: Math.round(clamp(Number(raw?.yPct), 6, 94, fallback.yPct) * 10) / 10,
    scale: Math.round(clamp(Number(raw?.scale), 0.65, 1.5, fallback.scale) * 100) / 100,
    opacity: Math.round(clamp(Number(raw?.opacity), 0.25, 1.0, fallback.opacity) * 100) / 100,
  };
}

export function sanitizeCustomLayout(raw: unknown): CustomLayoutMap {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<
    Record<CustomControlId, Partial<ControlTransform>>
  >;
  const out = {} as CustomLayoutMap;
  for (const id of ALL_CUSTOM_CONTROLS) {
    out[id] = sanitizeControlTransform(src[id], DEFAULT_CUSTOM_LAYOUT[id]);
  }
  return out;
}

export function cloneLayout(layout: CustomLayoutMap): CustomLayoutMap {
  return sanitizeCustomLayout(layout);
}

const PRESETS_STORAGE_KEY = 'psp_wireless_pad_layout_presets_v1';

export function loadSavedLayoutPresets(): LayoutPreset[] {
  try {
    const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
      .slice(0, 16)
      .map((item) => ({
        id: item.id.slice(0, 48),
        name: item.name.trim().slice(0, 32) || 'Custom Layout',
        builtIn: false,
        layout: sanitizeCustomLayout(item.layout),
      }));
  } catch {
    return [];
  }
}

export function saveCustomLayoutPresets(presets: LayoutPreset[]): void {
  try {
    const clean = presets
      .filter((p) => !p.builtIn)
      .slice(0, 16)
      .map((p) => ({
        id: p.id,
        name: p.name,
        layout: sanitizeCustomLayout(p.layout),
      }));
    window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}
