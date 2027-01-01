import React from 'react';
import {
  Code2,
  Command,
  Download,
  FolderOpen,
  Gamepad2,
  Layers,
  LayoutGrid,
  Link2,
  Maximize2,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Share2,
  ShieldCheck,
  Sparkles,
  Square,
  StepForward,
  Undo2,
  Volume2,
  VolumeX,
  Workflow,
} from 'lucide-react';
import {
  STARTER_SCENES,
  type PhysicsBackendMode,
  type StarterSceneId,
} from '../../engine';
import { PWAInstallButton } from './PWAInstallButton';
import type { BackendMode } from './types';
import type { ViewportFrameMode } from './layoutStore';

interface WorkbenchHeaderProps {
  activeProjectName: string;
  isPlaying: boolean;
  simPaused: boolean;
  canUndo: boolean;
  canRedo: boolean;
  starterScene: StarterSceneId;
  backend: BackendMode;
  physicsBackend: PhysicsBackendMode;
  rapierLoading: boolean;
  touchOpen: boolean;
  audioOn: boolean;
  viewportFrame: ViewportFrameMode;
  onEnterPlay: () => void;
  onTogglePause: () => void;
  onStopPlay: () => void;
  onStepOnce: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onLoadStarterScene: (sceneId: StarterSceneId) => void;
  onSetBackend: (mode: BackendMode) => void;
  onSetPhysicsBackend: (mode: PhysicsBackendMode) => void;
  onToggleLeftDrawer: () => void;
  onToggleRightDrawer: () => void;
  onToggleTouch: () => void;
  onOpenAiModal: () => void;
  onOpenLayoutModal: () => void;
  onOpenCommandPalette: () => void;
  onShareUrl: () => void;
  onCopyPlayLink: () => void;
  onOpenPlayerPreview: () => void;
  onExportHtml: () => void;
  onOpenProjects: () => void;
  onRunSelfTest: () => void;
  onToggleAudio: () => void;
  onOpenGraph: () => void;
  onOpenScripts: () => void;
}

export const WorkbenchHeader: React.FC<WorkbenchHeaderProps> = ({
  activeProjectName,
  isPlaying,
  simPaused,
  canUndo,
  canRedo,
  starterScene,
  backend,
  physicsBackend,
  rapierLoading,
  touchOpen,
  audioOn,
  viewportFrame,
  onEnterPlay,
  onTogglePause,
  onStopPlay,
  onStepOnce,
  onUndo,
  onRedo,
  onReset,
  onLoadStarterScene,
  onSetBackend,
  onSetPhysicsBackend,
  onToggleLeftDrawer,
  onToggleRightDrawer,
  onToggleTouch,
  onOpenAiModal,
  onOpenLayoutModal,
  onOpenCommandPalette,
  onShareUrl,
  onCopyPlayLink,
  onOpenPlayerPreview,
  onExportHtml,
  onOpenProjects,
  onRunSelfTest,
  onToggleAudio,
  onOpenGraph,
  onOpenScripts,
}) => {
  return (
    <header className="h-12 px-2.5 sm:px-3 bg-[#0a1219] border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
      {/* Left: Engine Identity & Project Name */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-7 h-7 rounded-lg bg-[#e88d2a]/18 text-[#e88d2a] flex items-center justify-center shrink-0">
          <Layers className="w-4 h-4" />
        </div>
        <div className="leading-tight whitespace-nowrap min-w-0">
          <div className="font-display font-bold text-[13px] tracking-tight text-[#eef4f9]">
            AlpenCore
          </div>
          <div className="text-[10px] font-mono-num text-[#9eb6cb] truncate max-w-[120px] sm:max-w-[180px]">
            {activeProjectName} · {isPlaying ? (simPaused ? 'Paused' : 'Playing') : 'Edit'}
          </div>
        </div>
      </div>

      {/* Center: Edit/Play/Stop Transport + Undo/Redo + View Mode */}
      <div className="flex items-center gap-1.5">
        <div className="flex items-center gap-1 bg-[#14202a] p-1 rounded-lg border border-white/10">
          {!isPlaying ? (
            <button
              type="button"
              onClick={onEnterPlay}
              data-action="play"
              className="h-7 px-2.5 rounded-md bg-[#5dd39e] hover:bg-[#73dfa9] text-[#0c1620] text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              Play
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onTogglePause}
                aria-label={simPaused ? 'Resume Play' : 'Pause Play'}
                className="h-7 px-2 rounded-md bg-[#e88d2a] text-[#111d27] text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {simPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                {simPaused ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                onClick={onStopPlay}
                data-action="stop"
                title="Stop & restore authored Edit snapshot"
                className="h-7 px-2 rounded-md bg-white/10 hover:bg-white/20 text-[#f59d7a] text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Square className="w-3 h-3" />
                Stop
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onStepOnce}
            title="Step one fixed 60 Hz tick"
            aria-label="Step one tick"
            className="h-7 px-2 rounded-md text-xs font-semibold text-[#c6d8e7] hover:bg-white/10 flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <StepForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpenPlayerPreview}
            title="Launch Fullscreen Game Player (Title Screen + HUD)"
            aria-label="Fullscreen Game Player"
            className="h-7 px-2 rounded-md bg-[#1a2f40] hover:bg-[#233d54] text-[11px] font-bold text-[#5ec4f2] flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Maximize2 className="w-3 h-3" />
            <span className="hidden xl:inline">Player</span>
          </button>
        </div>

        <div className="flex items-center gap-0.5 bg-[#14202a] p-1 rounded-lg border border-white/10">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="w-7 h-7 rounded-md hover:bg-white/10 disabled:opacity-35 flex items-center justify-center text-[#c6d8e7] cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="w-7 h-7 rounded-md hover:bg-white/10 disabled:opacity-35 flex items-center justify-center text-[#c6d8e7] cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onReset}
            title="Reset default scene"
            aria-label="Reset scene"
            className="w-7 h-7 rounded-md hover:bg-white/10 flex items-center justify-center text-[#c6d8e7] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <select
          value={starterScene}
          onChange={(e) => onLoadStarterScene(e.target.value as StarterSceneId)}
          aria-label="Starter scene preset"
          data-testid="starter-scene-select"
          className="hidden md:block h-8 rounded-lg bg-[#14202a] border border-white/10 px-2 text-[11px] font-semibold text-[#eef4f9] cursor-pointer"
        >
          {STARTER_SCENES.map((sc) => (
            <option key={sc.id} value={sc.id}>
              {sc.label}
            </option>
          ))}
        </select>

        <div
          className="flex items-center bg-[#14202a] p-1 rounded-lg border border-white/10"
          role="group"
          aria-label="Rendering Backend"
        >
          {(['2d', 'split', '3d'] as BackendMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              data-backend={mode}
              onClick={() => onSetBackend(mode)}
              className={`h-7 px-2 rounded-md text-[11px] font-bold uppercase cursor-pointer transition-colors whitespace-nowrap ${
                backend === mode
                  ? 'bg-[#5ec4f2] text-[#0c1620]'
                  : 'text-[#9eb6cb] hover:text-[#eef4f9]'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        <div
          className="hidden sm:flex items-center bg-[#14202a] p-1 rounded-lg border border-white/10"
          role="group"
          aria-label="Physics Engine Backend"
        >
          <button
            type="button"
            onClick={() => onSetPhysicsBackend('2d')}
            title="Fast deterministic 2D physics kernel"
            className={`h-7 px-2 rounded-md text-[10px] font-bold cursor-pointer whitespace-nowrap ${
              physicsBackend === '2d'
                ? 'bg-[#5dd39e] text-[#0c1620]'
                : 'text-[#9eb6cb] hover:text-[#eef4f9]'
            }`}
          >
            2D Phys
          </button>
          <button
            type="button"
            disabled={rapierLoading}
            onClick={() => onSetPhysicsBackend('rapier3d')}
            title="Real 3D rigid-body physics via Rapier3D WASM"
            className={`h-7 px-2 rounded-md text-[10px] font-bold cursor-pointer whitespace-nowrap disabled:opacity-50 ${
              physicsBackend === 'rapier3d'
                ? 'bg-[#e88d2a] text-[#111d27]'
                : 'text-[#9eb6cb] hover:text-[#eef4f9]'
            }`}
          >
            {rapierLoading ? 'Loading...' : 'Rapier3D'}
          </button>
        </div>
      </div>

      {/* Right: Mobile Drawers, Export HTML, Projects, Checks, Audio & Tools */}
      <div className="flex items-center gap-1 sm:gap-1.5">
        <button
          type="button"
          onClick={onToggleLeftDrawer}
          aria-label="Toggle Hierarchy Drawer"
          className="lg:hidden w-8 h-8 rounded-lg bg-[#14202a] border border-white/10 flex items-center justify-center text-[#c6d8e7] cursor-pointer"
        >
          <PanelLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onToggleRightDrawer}
          aria-label="Toggle Inspector Drawer"
          className="lg:hidden w-8 h-8 rounded-lg bg-[#14202a] border border-white/10 flex items-center justify-center text-[#c6d8e7] cursor-pointer"
        >
          <PanelRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onOpenCommandPalette}
          title="Command Palette (Ctrl+K / Cmd+K)"
          className="h-8 px-2 rounded-lg bg-[#121d27] hover:bg-[#1a2937] border border-white/10 text-[11px] font-mono-num text-[#c6d8e7] hidden md:flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Command className="w-3 h-3 text-[#5ec4f2]" />
          <span>K</span>
        </button>
        <button
          type="button"
          onClick={onOpenLayoutModal}
          title="Adaptive Layout Builder & Viewport Preview"
          className={`h-8 px-2 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
            viewportFrame !== 'fluid'
              ? 'bg-[#1a2f40] border-[#5ec4f2]/55 text-[#5ec4f2]'
              : 'bg-[#121d27] hover:bg-[#1a2937] border-white/10 text-[#c6d8e7]'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Layout</span>
        </button>
        <button
          type="button"
          onClick={onToggleTouch}
          title="Toggle Mobile Touch Controls"
          aria-label="Toggle touch controls"
          className={`h-8 px-2 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
            touchOpen
              ? 'bg-[#1c3142] border-[#5ec4f2]/50 text-[#5ec4f2]'
              : 'bg-[#121d27] hover:bg-[#1a2937] border-white/10 text-[#c6d8e7]'
          }`}
        >
          <Gamepad2 className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Touch</span>
        </button>
        <button
          type="button"
          onClick={onOpenAiModal}
          title="Scene Blueprint Builder (AI + Offline Procedural)"
          className="h-8 px-2 rounded-lg bg-[#e88d2a]/20 hover:bg-[#e88d2a]/35 border border-[#e88d2a]/40 text-xs font-bold text-[#f7c883] flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Build</span>
        </button>
        <button
          type="button"
          onClick={onCopyPlayLink}
          title="Copy Play-Mode Share Link (?play=1)"
          className="h-8 px-2 rounded-lg bg-[#121d27] hover:bg-[#1a2937] border border-white/10 text-xs font-semibold text-[#5ec4f2] hidden xl:flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Share2 className="w-3.5 h-3.5" />
          Play Link
        </button>
        <button
          type="button"
          onClick={onShareUrl}
          title="Copy shareable Studio URL"
          className="h-8 px-2 rounded-lg bg-[#121d27] hover:bg-[#1a2937] border border-white/10 text-xs font-semibold text-[#5dd39e] hidden lg:flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Link2 className="w-3.5 h-3.5" />
          Share
        </button>
        <button
          type="button"
          onClick={onExportHtml}
          title="Export standalone playable HTML5 game"
          className="h-8 px-2 rounded-lg bg-[#121d27] hover:bg-[#1a2937] border border-white/10 text-xs font-semibold text-[#5ec4f2] hidden md:flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          HTML
        </button>
        <PWAInstallButton compact />
        <button
          type="button"
          onClick={onOpenProjects}
          className="h-8 px-2 rounded-lg bg-[#121d27] hover:bg-[#1a2937] border border-white/10 text-xs font-semibold text-[#f7c883] hidden sm:flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          Projects
        </button>
        <button
          type="button"
          onClick={onRunSelfTest}
          className="h-8 px-2 rounded-lg bg-[#121d27] hover:bg-[#1a2937] border border-white/10 text-xs font-semibold text-[#5dd39e] hidden 2xl:flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Checks
        </button>
        <button
          type="button"
          onClick={onToggleAudio}
          aria-label={audioOn ? 'Mute engine audio' : 'Unmute engine audio'}
          className="w-8 h-8 rounded-lg bg-[#121d27] hover:bg-[#1a2937] border border-white/10 flex items-center justify-center text-[#c6d8e7] cursor-pointer shrink-0"
        >
          {audioOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-[#9eb6cb]" />}
        </button>
        <button
          type="button"
          onClick={onOpenGraph}
          className="h-8 px-2 rounded-lg bg-[#e88d2a]/18 hover:bg-[#e88d2a]/30 border border-[#e88d2a]/35 text-xs font-bold text-[#f7c883] hidden sm:flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Workflow className="w-3.5 h-3.5" />
          Graph
        </button>
        <button
          type="button"
          onClick={onOpenScripts}
          className="h-8 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-[#eef4f9] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Code2 className="w-3.5 h-3.5 text-[#5ec4f2]" />
          <span className="hidden sm:inline">Scripts</span>
        </button>
      </div>
    </header>
  );
};
