import React, { useRef } from 'react';
import { Sparkles, Zap } from 'lucide-react';
import type { AlpenEngine } from '../../engine';

interface MobileTouchBarProps {
  engineRef: React.MutableRefObject<AlpenEngine | null>;
  onBurst: () => void;
  onJump: () => void;
}

/**
 * Mobile-friendly virtual D-pad & action buttons (44px+ touch targets).
 * Drives AlpenEngine's InputActionMap virtual axes without stealing viewport space.
 */
export const MobileTouchBar: React.FC<MobileTouchBarProps> = ({
  engineRef,
  onBurst,
  onJump,
}) => {
  const activeDirs = useRef({ left: false, right: false, up: false, down: false });

  const syncAxes = () => {
    const d = activeDirs.current;
    const x = (d.right ? 1 : 0) - (d.left ? 1 : 0);
    const y = (d.down ? 1 : 0) - (d.up ? 1 : 0);
    engineRef.current?.input.setVirtualAxis(x, y);
  };

  const bindDir = (dir: keyof typeof activeDirs.current) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      activeDirs.current[dir] = true;
      syncAxes();
    },
    onPointerUp: () => {
      activeDirs.current[dir] = false;
      syncAxes();
    },
    onPointerCancel: () => {
      activeDirs.current[dir] = false;
      syncAxes();
    },
    onPointerLeave: () => {
      activeDirs.current[dir] = false;
      syncAxes();
    },
  });

  const btnCls =
    'w-11 h-11 rounded-xl bg-[#0e1a24] border border-white/18 active:bg-[#1c3142] text-[#eef4f9] font-bold text-sm flex items-center justify-center select-none touch-none cursor-pointer';

  return (
    <div
      data-testid="mobile-touch-controls"
      className="pointer-events-none absolute inset-x-3 bottom-9 flex items-end justify-between gap-2 z-20"
    >
      <div className="pointer-events-auto grid grid-cols-3 gap-1.5">
        <span />
        <button type="button" aria-label="Move Up" className={btnCls} {...bindDir('up')}>
          ▲
        </button>
        <span />
        <button type="button" aria-label="Move Left" className={btnCls} {...bindDir('left')}>
          ◄
        </button>
        <button type="button" aria-label="Move Down" className={btnCls} {...bindDir('down')}>
          ▼
        </button>
        <button type="button" aria-label="Move Right" className={btnCls} {...bindDir('right')}>
          ►
        </button>
      </div>

      <div className="pointer-events-auto flex items-center gap-2">
        <button
          type="button"
          onClick={onBurst}
          className="h-11 px-3.5 rounded-xl bg-[#e88d2a] active:bg-[#f29f3f] text-[#0c1620] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer touch-none"
        >
          <Sparkles className="w-4 h-4" />
          Burst
        </button>
        <button
          type="button"
          onClick={onJump}
          className="h-11 px-3.5 rounded-xl bg-[#5dd39e] active:bg-[#73dfa9] text-[#0c1620] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer touch-none"
        >
          <Zap className="w-4 h-4" />
          Boost
        </button>
      </div>
    </div>
  );
};
