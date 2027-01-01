import React from 'react';
import { LayoutGrid, Monitor, RotateCcw, Smartphone, Tablet, X } from 'lucide-react';
import {
  DEFAULT_LAYOUT,
  LAYOUT_PRESETS,
  VIEWPORT_FRAME_SPECS,
  type LayoutPresetId,
  type ViewportFrameMode,
  type WorkspaceLayoutConfig,
} from './layoutStore';

interface LayoutBuilderModalProps {
  open: boolean;
  layout: WorkspaceLayoutConfig;
  onClose: () => void;
  onChangeLayout: (next: WorkspaceLayoutConfig) => void;
  onApplyPreset: (presetId: LayoutPresetId) => void;
}

export const LayoutBuilderModal: React.FC<LayoutBuilderModalProps> = ({
  open,
  layout,
  onClose,
  onChangeLayout,
  onApplyPreset,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-[#101a24] border border-white/12 shadow-2xl overflow-hidden text-[#eef4f9]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 bg-[#0b131b] border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-display font-bold text-sm">
            <LayoutGrid className="w-4 h-4 text-[#5ec4f2]" />
            Responsive &amp; Adaptive Layout Builder
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeLayout(DEFAULT_LAYOUT)}
              className="px-2.5 py-1 rounded-md bg-white/8 hover:bg-white/15 text-[11px] font-semibold text-[#c6d8e7] flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Layout Builder"
              className="w-7 h-7 rounded-md hover:bg-white/10 flex items-center justify-center text-[#9eb6cb] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-5 max-h-[82vh] overflow-y-auto text-xs">
          {/* Workspace Presets */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-[#9eb6cb]">Workspace Presets</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {LAYOUT_PRESETS.map((p) => {
                const active = layout.preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onApplyPreset(p.id)}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1a2f40] border-[#5ec4f2]/70 text-[#eef4f9]'
                        : 'bg-[#0c151e] border-white/10 text-[#c6d8e7] hover:border-white/25'
                    }`}
                  >
                    <div className="font-bold text-[11px]">{p.label}</div>
                    <div className="text-[10px] text-[#9eb6cb] mt-0.5 leading-snug">{p.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Adaptive Game Viewport Target Frame */}
          <div className="pt-4 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#9eb6cb]">
                Adaptive Viewport Frame Preview
              </span>
              <span className="text-[11px] font-mono-num text-[#5ec4f2]">
                {VIEWPORT_FRAME_SPECS[layout.viewportFrame].label}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['fluid', 'desktop', 'tablet', 'mobile'] as ViewportFrameMode[]).map((frame) => {
                const active = layout.viewportFrame === frame;
                return (
                  <button
                    key={frame}
                    type="button"
                    onClick={() => onChangeLayout({ ...layout, viewportFrame: frame })}
                    className={`px-3 py-2 rounded-xl border flex items-center gap-2 font-semibold text-[11px] cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#1a2f40] border-[#e88d2a]/75 text-[#f7c883]'
                        : 'bg-[#0c151e] border-white/10 text-[#c6d8e7] hover:border-white/25'
                    }`}
                  >
                    {frame === 'mobile' ? (
                      <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    ) : frame === 'tablet' ? (
                      <Tablet className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Monitor className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate">{VIEWPORT_FRAME_SPECS[frame].label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Panel Visibility & Proportions */}
          <div className="pt-4 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-3">
              <div className="text-[11px] font-semibold text-[#9eb6cb]">Dockable Panels</div>
              <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#0c151e] border border-white/10 cursor-pointer">
                <span>Hierarchy &amp; Assets Sidebar</span>
                <input
                  type="checkbox"
                  checked={layout.showLeft}
                  onChange={(e) => onChangeLayout({ ...layout, showLeft: e.target.checked })}
                  className="accent-[#5ec4f2]"
                />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#0c151e] border border-white/10 cursor-pointer">
                <span>Entity Inspector Sidebar</span>
                <input
                  type="checkbox"
                  checked={layout.showRight}
                  onChange={(e) => onChangeLayout({ ...layout, showRight: e.target.checked })}
                  className="accent-[#5ec4f2]"
                />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#0c151e] border border-white/10 cursor-pointer">
                <span>Bottom Workbench Dock</span>
                <input
                  type="checkbox"
                  checked={layout.showDock}
                  onChange={(e) => onChangeLayout({ ...layout, showDock: e.target.checked })}
                  className="accent-[#e88d2a]"
                />
              </label>
            </div>

            <div className="space-y-3">
              <div className="text-[11px] font-semibold text-[#9eb6cb]">Panel Dimensions (or drag splitters)</div>
              <label className="block">
                <div className="flex justify-between text-[11px] text-[#c6d8e7] mb-1">
                  <span>Hierarchy Width</span>
                  <span className="font-mono-num text-[#eef4f9]">{layout.leftWidth}px</span>
                </div>
                <input
                  type="range"
                  min={180}
                  max={360}
                  step={4}
                  value={layout.leftWidth}
                  onChange={(e) => onChangeLayout({ ...layout, leftWidth: Number(e.target.value) })}
                  className="w-full accent-[#5ec4f2]"
                />
              </label>
              <label className="block">
                <div className="flex justify-between text-[11px] text-[#c6d8e7] mb-1">
                  <span>Inspector Width</span>
                  <span className="font-mono-num text-[#eef4f9]">{layout.rightWidth}px</span>
                </div>
                <input
                  type="range"
                  min={240}
                  max={420}
                  step={4}
                  value={layout.rightWidth}
                  onChange={(e) => onChangeLayout({ ...layout, rightWidth: Number(e.target.value) })}
                  className="w-full accent-[#5ec4f2]"
                />
              </label>
              <label className="block">
                <div className="flex justify-between text-[11px] text-[#c6d8e7] mb-1">
                  <span>Bottom Dock Height</span>
                  <span className="font-mono-num text-[#eef4f9]">{layout.dockHeight}px</span>
                </div>
                <input
                  type="range"
                  min={140}
                  max={500}
                  step={8}
                  value={layout.dockHeight}
                  onChange={(e) => onChangeLayout({ ...layout, dockHeight: Number(e.target.value) })}
                  className="w-full accent-[#e88d2a]"
                />
              </label>
              <label className="block">
                <div className="flex justify-between text-[11px] text-[#c6d8e7] mb-1">
                  <span>2D / 3D Split Ratio</span>
                  <span className="font-mono-num text-[#eef4f9]">
                    {Math.round(layout.splitRatio * 100)}% / {Math.round((1 - layout.splitRatio) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={0.75}
                  step={0.01}
                  value={layout.splitRatio}
                  onChange={(e) => onChangeLayout({ ...layout, splitRatio: Number(e.target.value) })}
                  className="w-full accent-[#5dd39e]"
                />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
