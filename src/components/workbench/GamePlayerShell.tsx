import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Gamepad2,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import type { AlpenEngine, SwarmRuntime } from '../../engine';
import { ErrorBoundary } from '../ErrorBoundary';
import { MobileTouchBar } from './MobileTouchBar';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';
import { WorkbenchCanvas2D } from './WorkbenchCanvas2D';
import type { GizmoMode, LightingPreset } from './WorkbenchViewport3D';

const WorkbenchViewport3D = lazy(() =>
  import('./WorkbenchViewport3D').then((m) => ({ default: m.WorkbenchViewport3D }))
);

interface GamePlayerShellProps {
  engine: AlpenEngine;
  projectName: string;
  initialBackend?: '2d' | '3d';
  initialLighting?: LightingPreset;
  onExitToStudio: () => void;
}

export const GamePlayerShell: React.FC<GamePlayerShellProps> = ({
  engine,
  projectName,
  initialBackend = '3d',
  initialLighting,
  onExitToStudio,
}) => {
  const engineRef = useRef<AlpenEngine | null>(engine);
  engineRef.current = engine;
  const swarmRef = useRef<SwarmRuntime | null>(null);

  const [viewMode, setViewMode] = useState<'2d' | '3d'>(initialBackend);
  const [started, setStarted] = useState(() => !engine.hudConfig.showTitleScreen);
  const [paused, setPaused] = useState(false);
  const [audioOn, setAudioOn] = useState(engine.audioEnabled);
  const [touchOpen, setTouchOpen] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 960
  );

  const lightingPreset: LightingPreset = initialLighting ?? engine.lightingPreset ?? 'studio';
  const liveRef = useRef({
    showGrid: true,
    showLinks: false,
    showGizmos: false,
    selectedId: null as number | null,
    selectedIds: [] as number[],
    lightingPreset,
    gizmoMode: 'off' as GizmoMode,
    bloomEnabled: true,
    gridSnap: 0,
  });
  const spawnConfigRef = useRef({
    materialId: 'rubber' as const,
    shape: 'sphere' as const,
    isStatic: false,
  });

  const readHud = useCallback(
    () => ({
      hud: { ...engine.hudConfig },
      goal: { ...engine.goalConfig },
      score: engine.score,
      elapsed: engine.goalElapsedSec,
      goalStatus: engine.goalStatus,
      levelCount: engine.levels.length,
      activeLevelIndex: engine.activeLevelIndex,
      activeLevelName: engine.levels[engine.activeLevelIndex]?.name ?? projectName,
    }),
    [engine, projectName]
  );

  const [hudState, setHudState] = useState(readHud);

  useEffect(() => {
    liveRef.current.lightingPreset = initialLighting ?? engine.lightingPreset ?? 'studio';
  }, [engine, initialLighting]);

  useEffect(() => {
    engine.audioEnabled = audioOn;
  }, [engine, audioOn]);

  useEffect(() => {
    if (engine.mode !== 'play') {
      engine.enterPlayMode();
    }
    setHudState(readHud());
  }, [engine, readHud]);

  // Fixed-timestep simulation loop for fullscreen Player
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    let lastUi = 0;

    const tickFrame = (now: number) => {
      const dt = Math.min(0.08, Math.max(0, (now - last) / 1000));
      last = now;

      if (started && !paused && engine.mode === 'play' && engine.goalStatus === 'playing') {
        engine.loop.advance(dt, (fixedDt) => {
          engine.stepFixed(fixedDt);
        });
      }

      if (now - lastUi >= 90) {
        lastUi = now;
        setHudState(readHud());
      }
      rafId = requestAnimationFrame(tickFrame);
    };

    rafId = requestAnimationFrame(tickFrame);
    return () => cancelAnimationFrame(rafId);
  }, [engine, started, paused, readHud]);

  // Keyboard controls for gameplay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        setPaused((p) => !p);
        return;
      }
      engine.input.setKey(e.code, true);
      if (e.code === 'Space' && !e.repeat && !started) {
        e.preventDefault();
        setStarted(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      engine.input.setKey(e.code, false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [engine, started]);

  const handleRestart = useCallback(() => {
    engine.stopPlayMode();
    engine.enterPlayMode();
    setPaused(false);
    setHudState(readHud());
  }, [engine, readHud]);

  const handleNextLevel = useCallback(() => {
    engine.advanceToNextLevel();
    setPaused(false);
    setHudState(readHud());
  }, [engine, readHud]);

  const { hud, goal, score, elapsed, goalStatus, levelCount, activeLevelIndex, activeLevelName } = hudState;
  const hasNextLevel = levelCount > 1 && activeLevelIndex + 1 < levelCount;
  const timeLeft =
    goal.enabled && goal.timeLimitSec > 0 ? Math.max(0, Math.ceil(goal.timeLimitSec - elapsed)) : null;

  return (
    <div className="fixed inset-0 z-50 bg-[#081018] text-[#eef4f9] select-none overflow-hidden">
      {/* Fullscreen Simulation Viewport */}
      <div className="w-full h-full relative">
        {viewMode === '2d' ? (
          <WorkbenchCanvas2D
            engineRef={engineRef}
            liveRef={liveRef}
            spawnConfigRef={spawnConfigRef}
            onSelect={() => {}}
            onMutate={() => setHudState(readHud())}
            onBeforeDragEdit={() => {}}
          />
        ) : (
          <ErrorBoundary fallbackTitle="3D Player Viewport">
            <Suspense
              fallback={
                <div className="w-full h-full flex items-center justify-center bg-[#09121a] text-xs font-mono-num text-[#9eb6cb]">
                  Loading 3D Game World...
                </div>
              }
            >
              <WorkbenchViewport3D
                engineRef={engineRef}
                swarmRef={swarmRef}
                liveRef={liveRef}
                onSelect={() => {}}
                onMutate={() => setHudState(readHud())}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>

      {/* Top HUD Bar */}
      <div className="pointer-events-none fixed top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 flex-wrap">
        <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl bg-[#0c1620]/90 backdrop-blur border border-white/15 px-3 py-1.5 shadow-lg">
          <span
            style={{ backgroundColor: hud.accentColor }}
            className="w-2.5 h-2.5 rounded-full shrink-0"
          />
          <span className="font-display font-bold text-xs sm:text-sm text-[#eef4f9] truncate max-w-[160px] sm:max-w-[240px]">
            {hud.title || projectName}
          </span>
          {levelCount > 1 && (
            <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono-num text-[10px] font-bold text-[#5ec4f2] flex items-center gap-1">
              <Layers className="w-2.5 h-2.5" />
              L{activeLevelIndex + 1}/{levelCount}
            </span>
          )}
          {hud.showScore && (
            <span className="font-mono-num text-xs font-bold text-[#f7c883]">
              Score {score}
              {goal.enabled ? ` / ${goal.targetScore}` : ''}
            </span>
          )}
          {hud.showTimer && timeLeft !== null && (
            <span className="font-mono-num text-xs font-bold text-[#5ec4f2]">
              {timeLeft}s
            </span>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl bg-[#0c1620]/90 backdrop-blur border border-white/15 p-1 shadow-lg">
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === '3d' ? '2d' : '3d'))}
            className="h-7 px-2 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-bold text-[#5ec4f2] cursor-pointer"
          >
            {viewMode.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={() => setTouchOpen((v) => !v)}
            title="Toggle Mobile Touch Controls"
            className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
              touchOpen ? 'bg-[#5ec4f2]/20 text-[#5ec4f2]' : 'bg-white/8 text-[#c6d8e7]'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Resume' : 'Pause'}
            className="w-7 h-7 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#eef4f9] cursor-pointer"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleRestart}
            title="Restart Level"
            aria-label="Restart Level"
            className="w-7 h-7 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#c6d8e7] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setAudioOn((v) => !v)}
            aria-label={audioOn ? 'Mute Audio' : 'Unmute Audio'}
            className="w-7 h-7 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#c6d8e7] cursor-pointer"
          >
            {audioOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 text-[#9eb6cb]" />}
          </button>
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onExitToStudio}
            className="h-7 px-2.5 rounded-lg bg-[#e88d2a] hover:bg-[#f29f3f] text-[#0c1620] text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Wrench className="w-3 h-3" />
            <span>Open in Studio</span>
          </button>
        </div>
      </div>

      {/* Title Screen Overlay */}
      {!started && hud.showTitleScreen && (
        <div className="fixed inset-0 z-30 bg-[#070e15]/82 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#101c28] border border-white/15 shadow-2xl overflow-hidden text-center">
            <div style={{ backgroundColor: hud.accentColor }} className="h-1.5 w-full" />
            <div className="p-6 sm:p-8 space-y-4">
              {levelCount > 1 && (
                <div className="text-[11px] font-mono-num uppercase tracking-wider text-[#5ec4f2]">
                  {levelCount} Levels · Starting {activeLevelName}
                </div>
              )}
              <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#eef4f9] tracking-tight">
                {hud.title || projectName}
              </h1>
              {hud.subtitle && (
                <p className="text-sm text-[#c6d8e7]">{hud.subtitle}</p>
              )}
              {hud.instructions && (
                <p className="text-xs font-mono-num text-[#9eb6cb] bg-[#0b131b] border border-white/10 rounded-lg px-3 py-2">
                  {hud.instructions}
                </p>
              )}
              <div className="pt-2 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setStarted(true)}
                  style={{ backgroundColor: hud.accentColor }}
                  className="px-6 py-2.5 rounded-xl text-sm font-bold text-[#0c1620] cursor-pointer shadow-lg hover:brightness-110 transition"
                >
                  {hud.startButtonLabel || 'Play Game'}
                </button>
                <button
                  type="button"
                  onClick={onExitToStudio}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#c6d8e7] cursor-pointer"
                >
                  Edit in Studio
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Win / Lose Modal */}
      {started && (goalStatus === 'won' || goalStatus === 'lost') && (
        <div className="fixed inset-0 z-30 bg-[#070e15]/78 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#101c28] border border-white/18 shadow-2xl p-6 text-center space-y-4">
            <h2
              className={`font-display font-bold text-2xl ${
                goalStatus === 'won' ? 'text-[#5dd39e]' : 'text-[#f59d7a]'
              }`}
            >
              {goalStatus === 'won' ? hud.winTitle : hud.loseTitle}
            </h2>
            <p className="text-xs font-mono-num text-[#c6d8e7]">
              Score {score}
              {goal.enabled ? ` / ${goal.targetScore}` : ''} · {elapsed.toFixed(1)}s
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {goalStatus === 'won' && hasNextLevel && (
                <button
                  type="button"
                  onClick={handleNextLevel}
                  className="px-4 py-2 rounded-xl bg-[#5dd39e] hover:bg-[#71dfa9] text-[#0c1620] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  Next Level
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleRestart}
                className="px-4 py-2 rounded-xl bg-[#e88d2a] hover:bg-[#f29f3f] text-[#0c1620] text-xs font-bold cursor-pointer"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={onExitToStudio}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-semibold text-[#eef4f9] cursor-pointer"
              >
                Studio
              </button>
            </div>
          </div>
        </div>
      )}

      {touchOpen && started && goalStatus === 'playing' && (
        <MobileTouchBar
          engineRef={engineRef}
          onBurst={() => {
            engine.emitBurst(0, 2.2, 20, 'energy');
            engine.addCameraTrauma(0.25);
          }}
          onJump={() => {
            for (const b of engine.bodies.values()) {
              if (!b.isStatic && engine.sceneGraph.getParent(b.id) === null) {
                engine.applyImpulse(b.id, 0, 5.2);
              }
            }
          }}
        />
      )}

      <OfflineIndicator />
    </div>
  );
};
