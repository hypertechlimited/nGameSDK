/**
 * Adaptive IDE Layout Configuration Store (AlpenCore Workbench).
 * Manages workspace presets, drag-resizable panel dimensions, responsive
 * viewport target frames (Fluid / Desktop / Tablet / Mobile), and persistence.
 */

export type LayoutPresetId = 'studio' | 'level' | 'code' | 'playtest' | 'compact';
export type ViewportFrameMode = 'fluid' | 'desktop' | 'tablet' | 'mobile';

export interface WorkspaceLayoutConfig {
  preset: LayoutPresetId;
  leftWidth: number;
  rightWidth: number;
  dockHeight: number;
  splitRatio: number;
  showLeft: boolean;
  showRight: boolean;
  showDock: boolean;
  viewportFrame: ViewportFrameMode;
}

export interface LayoutPresetMeta {
  id: LayoutPresetId;
  label: string;
  description: string;
  config: WorkspaceLayoutConfig;
}

const LAYOUT_STORAGE_KEY = 'alpencore_ide_layout_v1';

export const DEFAULT_LAYOUT: WorkspaceLayoutConfig = {
  preset: 'studio',
  leftWidth: 244,
  rightWidth: 292,
  dockHeight: 204,
  splitRatio: 0.5,
  showLeft: true,
  showRight: true,
  showDock: true,
  viewportFrame: 'fluid',
};

export const LAYOUT_PRESETS: LayoutPresetMeta[] = [
  {
    id: 'studio',
    label: 'Studio IDE',
    description: 'Balanced 3-column workbench with live dock.',
    config: { ...DEFAULT_LAYOUT, preset: 'studio' },
  },
  {
    id: 'level',
    label: 'Level Design',
    description: 'Wide viewport with compact sidebars and collapsed dock.',
    config: {
      preset: 'level',
      leftWidth: 212,
      rightWidth: 268,
      dockHeight: 168,
      splitRatio: 0.42,
      showLeft: true,
      showRight: true,
      showDock: false,
      viewportFrame: 'fluid',
    },
  },
  {
    id: 'code',
    label: 'Code & Graph',
    description: 'Tall bottom IDE dock for Monaco TypeScript & Node Graph.',
    config: {
      preset: 'code',
      leftWidth: 216,
      rightWidth: 260,
      dockHeight: 340,
      splitRatio: 0.5,
      showLeft: true,
      showRight: false,
      showDock: true,
      viewportFrame: 'fluid',
    },
  },
  {
    id: 'playtest',
    label: 'Playtest Focus',
    description: 'Distraction-free full viewport for gameplay testing.',
    config: {
      preset: 'playtest',
      leftWidth: 244,
      rightWidth: 292,
      dockHeight: 180,
      splitRatio: 0.5,
      showLeft: false,
      showRight: false,
      showDock: false,
      viewportFrame: 'fluid',
    },
  },
  {
    id: 'compact',
    label: 'Adaptive Mobile',
    description: 'Simulates a 9:16 touch-first mobile viewport inside the IDE.',
    config: {
      preset: 'compact',
      leftWidth: 220,
      rightWidth: 272,
      dockHeight: 180,
      splitRatio: 0.5,
      showLeft: true,
      showRight: true,
      showDock: false,
      viewportFrame: 'mobile',
    },
  },
];

export const VIEWPORT_FRAME_SPECS: Record<
  ViewportFrameMode,
  { label: string; badge: string; aspectClass: string; maxWidth?: number }
> = {
  fluid: { label: 'Fluid 100%', badge: 'Fluid', aspectClass: 'w-full h-full' },
  desktop: { label: 'Desktop 16:9', badge: '16:9', aspectClass: 'w-full max-w-[1120px] aspect-video max-h-full', maxWidth: 1120 },
  tablet: { label: 'Tablet 4:3', badge: '4:3', aspectClass: 'w-full max-w-[780px] aspect-[4/3] max-h-full', maxWidth: 780 },
  mobile: { label: 'Mobile 9:16', badge: '9:16', aspectClass: 'h-full max-h-[720px] aspect-[9/16] max-w-full', maxWidth: 405 },
};

export function clampLayoutConfig(raw: Partial<WorkspaceLayoutConfig>): WorkspaceLayoutConfig {
  const num = (v: unknown, def: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : def;
  const preset: LayoutPresetId =
    raw.preset === 'studio' ||
    raw.preset === 'level' ||
    raw.preset === 'code' ||
    raw.preset === 'playtest' ||
    raw.preset === 'compact'
      ? raw.preset
      : 'studio';
  const viewportFrame: ViewportFrameMode =
    raw.viewportFrame === 'fluid' ||
    raw.viewportFrame === 'desktop' ||
    raw.viewportFrame === 'tablet' ||
    raw.viewportFrame === 'mobile'
      ? raw.viewportFrame
      : 'fluid';
  return {
    preset,
    leftWidth: Math.round(num(raw.leftWidth, DEFAULT_LAYOUT.leftWidth, 180, 360)),
    rightWidth: Math.round(num(raw.rightWidth, DEFAULT_LAYOUT.rightWidth, 240, 420)),
    dockHeight: Math.round(num(raw.dockHeight, DEFAULT_LAYOUT.dockHeight, 140, 520)),
    splitRatio: Number(num(raw.splitRatio, DEFAULT_LAYOUT.splitRatio, 0.22, 0.78).toFixed(3)),
    showLeft: typeof raw.showLeft === 'boolean' ? raw.showLeft : DEFAULT_LAYOUT.showLeft,
    showRight: typeof raw.showRight === 'boolean' ? raw.showRight : DEFAULT_LAYOUT.showRight,
    showDock: typeof raw.showDock === 'boolean' ? raw.showDock : DEFAULT_LAYOUT.showDock,
    viewportFrame,
  };
}

export function loadWorkspaceLayout(): WorkspaceLayoutConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_LAYOUT;
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return DEFAULT_LAYOUT;
    return clampLayoutConfig(JSON.parse(raw) as Partial<WorkspaceLayoutConfig>);
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export function saveWorkspaceLayout(cfg: WorkspaceLayoutConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // Ignore storage write errors in restricted browsing modes
  }
}
