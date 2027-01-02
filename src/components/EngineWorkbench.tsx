import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Move } from 'lucide-react';
import {
  AlpenEngine,
  STARTER_SCENES,
  SwarmRuntime,
  applyAiScenePlan,
  autosaveProject,
  buildShareableUrl,
  buildPlayableShareUrl,
  buildStandaloneGameHtml,
  decodeProjectFromHashAsync,
  deleteProjectSlot,
  encodeProjectToHashAsync,
  executeEngineCommand,
  hydrateProjectSlotsFromIdb,
  listProjectSlots,
  loadStarterScene,
  runEngineBenchmark,
  saveProjectSlot,
  transitionFsm,
  type AiScenePlan,
  type AnimationPresetId,
  type ConsoleEntry,
  type EngineBenchmarkReport,
  type EngineBodyData,
  type EngineSelfTestReport,
  type EntityBehaviorState,
  type JointKind,
  type ModelAssetMeta,
  type ParticlePreset,
  type PhysicalMaterialId,
  type PhysicsBackendMode,
  type ReplayDiffResult,
  type RoadConfig,
  type SavedProjectSlot,
  type StarterSceneId,
  type SwarmExecutionMode,
  type TerrainConfig,
  type TriggerAction,
} from '../engine';
import { downloadJsonFile, downloadTextFile } from '../utils/jsonFiles';
import { ErrorBoundary } from './ErrorBoundary';
import { CommandPalette, type PaletteAction } from './workbench/CommandPalette';
import { HierarchySidebar } from './workbench/HierarchySidebar';
import { InspectorSidebar } from './workbench/InspectorSidebar';
import { GamePlayerShell } from './workbench/GamePlayerShell';
import { LayoutBuilderModal } from './workbench/LayoutBuilderModal';
import {
  LAYOUT_PRESETS,
  VIEWPORT_FRAME_SPECS,
  clampLayoutConfig,
  loadWorkspaceLayout,
  saveWorkspaceLayout,
  type LayoutPresetId,
  type ViewportFrameMode,
  type WorkspaceLayoutConfig,
} from './workbench/layoutStore';
import { MobileTouchBar } from './workbench/MobileTouchBar';
import { TerrainRoadPanel } from './workbench/TerrainRoadPanel';
import { WorkbenchCanvas2D } from './workbench/WorkbenchCanvas2D';
import { WorkbenchDock } from './workbench/WorkbenchDock';
import { WorkbenchHeader } from './workbench/WorkbenchHeader';
import type { GizmoMode, LightingPreset } from './workbench/WorkbenchViewport3D';
import type {
  BackendMode,
  DockTab,
  EngineUiSnapshot,
  HierarchyRow,
  InspectorTab,
  LeftTab,
  SelectedSnapshot,
  ShapeKind,
} from './workbench/types';

const WorkbenchViewport3D = lazy(() =>
  import('./workbench/WorkbenchViewport3D').then((m) => ({ default: m.WorkbenchViewport3D }))
);
const AiSceneModal = lazy(() =>
  import('./workbench/AiSceneModal').then((m) => ({ default: m.AiSceneModal }))
);
const ProjectsModal = lazy(() =>
  import('./workbench/ProjectsModal').then((m) => ({ default: m.ProjectsModal }))
);

function buildSnapshot(
  engine: AlpenEngine,
  selectedId: number | null,
  swarm?: SwarmRuntime | null
): EngineUiSnapshot {
  const flat = engine.sceneGraph.flatten();
  const rows: HierarchyRow[] = [];
  for (let i = 0; i < flat.length; i++) {
    const node = flat[i];
    const b = engine.bodies.get(node.id);
    if (!b) continue;
    rows.push({
      id: b.id,
      name: b.name,
      tag: b.tag ?? 'prop',
      shape: b.shape,
      materialId: b.materialId,
      color: b.color,
      depth: node.depth,
      parentId: node.parentId,
      isStatic: b.isStatic,
      fsmState: b.fsm.state,
    });
  }

  let selected: SelectedSnapshot | null = null;
  if (selectedId !== null) {
    const b = engine.bodies.get(selectedId);
    if (b) {
      const world = engine.sceneGraph.computeWorldTransform(engine.ecs, selectedId);
      selected = {
        id: b.id,
        name: b.name,
        tag: b.tag ?? 'prop',
        shape: b.shape,
        materialId: b.materialId,
        color: b.color,
        isStatic: b.isStatic,
        parentId: engine.sceneGraph.getParent(selectedId),
        localX: b.x,
        localY: b.y,
        localZ: b.z ?? 0,
        localRotY: b.angle,
        worldX: world.x,
        worldY: world.y,
        worldRotY: world.rotY,
        vx: b.vx ?? 0,
        vy: b.vy ?? 0,
        radius: b.radius,
        fsmState: b.fsm.state,
        ticksInState: b.fsm.ticksInState,
        cooldownTicks: b.fsm.cooldownTicks,
        patrolDir: b.fsm.patrolDir,
        modelAssetId: b.modelAssetId,
      };
    }
  }

  const prof = engine.profiler.snapshot();
  const sSnap = swarm?.getSnapshot();
  return {
    mode: engine.mode,
    tick: engine.tick,
    checksum: engine.computeChecksum(),
    entityCount: engine.bodies.size,
    particleCount: engine.particles.count,
    lastCollisions: engine.lastCollisions,
    totalCollisions: engine.totalCollisions,
    gravity: engine.gravity,
    canUndo: engine.canUndo,
    canRedo: engine.canRedo,
    rows,
    selected,
    systems: engine.getSystems(),
    transitions: engine.transitionLog.slice(0, 10),
    joints: engine.joints.list(),
    animations: engine.animations.list(selectedId ?? undefined),
    triggers: engine.triggers.list(),
    prefabs: [...engine.prefabs],
    fpsEstimate: prof.fpsEstimate,
    avgFrameMs: prof.avgFrameMs,
    p95FrameMs: prof.p95FrameMs,
    avgSimMs: prof.avgSimMs,
    avgRenderMs: prof.avgRenderMs,
    drawCalls: engine.lastDrawCalls,
    triangles: engine.lastTriangles,
    activeDpr: engine.activeDpr,
    swarmActive: Boolean(sSnap?.active),
    swarmCount: sSnap?.count ?? 0,
    swarmMode: sSnap?.mode ?? 'worker',
    swarmSimMs: sSnap?.simMs ?? 0,
    swarmCollisions: sSnap?.collisions ?? 0,
    swarmMemoryBytes: sSnap?.memoryBytes ?? 0,
    swarmChecksum: sSnap?.checksum ?? '00000000',
    rules: engine.rules.list(),
    goalConfig: { ...engine.goalConfig },
    hudConfig: { ...engine.hudConfig },
    cameraRig: { ...engine.cameraRig },
    levels: engine.levels.map((l) => ({ id: l.id, name: l.name })),
    activeLevelIndex: engine.activeLevelIndex,
    score: engine.score,
    goalStatus: engine.goalStatus,
    goalElapsedSec: engine.goalElapsedSec,
    eventFeed: engine.eventFeed.slice(0, 20),
    profilerSnap: prof,
    profilerHistory: engine.profiler.getHistory(60),
    entityHeat: Array.from(engine.bodies.values())
      .filter((b) => !b.isStatic)
      .map((b) => ({ id: b.id, name: b.name, speed: Math.hypot(b.vx ?? 0, b.vy ?? 0) })),
    replayRecording: engine.replayRecording,
    replayCount: engine.replay.length,
    scripts: engine.scripts.listAssets(),
    scriptBindings: engine.scripts.listBindings(),
    scriptDiagnostics: engine.scripts.getDiagnostics(),
    visualGraphs: engine.visualGraphs.list(),
    physicsBackend: engine.physicsBackend,
    modelAssets: engine.modelAssets.list(),
    entityProfiles: engine.getEntityProfiles(),
    pulsedNodeIds: engine.getActivePulsedNodes(650),
    terrainConfig: { ...engine.terrain.config },
    snowStats: engine.terrain.getSnowStats(),
    roadConfig: {
      ...engine.road.config,
      controlPoints: engine.road.config.controlPoints.map((pt) => ({ ...pt })),
    },
    roadStats: engine.road.getRoadStats(),
  };
}

export const EngineWorkbench: React.FC = () => {
  const engineRef = useRef<AlpenEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new AlpenEngine(2048, true);
  }
  const swarmRef = useRef<SwarmRuntime | null>(null);
  if (!swarmRef.current) {
    swarmRef.current = new SwarmRuntime();
  }

  const [backend, setBackend] = useState<BackendMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? '3d' : 'split'
  );
  const [simPaused, setSimPaused] = useState(false);
  const [audioOn, setAudioOn] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showLinks, setShowLinks] = useState(true);
  const [showGizmos, setShowGizmos] = useState(true);
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('studio');
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [bloomEnabled, setBloomEnabled] = useState(true);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [starterScene, setStarterScene] = useState<StarterSceneId>('starter');
  const [replayIndex, setReplayIndex] = useState(0);
  const [replayDiff, setReplayDiff] = useState<ReplayDiffResult | null>(null);
  const [touchOpen, setTouchOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.innerWidth < 900
  );
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const [swarmModePref, setSwarmModePref] = useState<SwarmExecutionMode>('worker');
  const [rapierLoading, setRapierLoading] = useState(false);
  const [modelDragActive, setModelDragActive] = useState(false);
  const modelFileInputRef = useRef<HTMLInputElement | null>(null);

  const [layout, setLayout] = useState<WorkspaceLayoutConfig>(() => loadWorkspaceLayout());
  const [layoutModalOpen, setLayoutModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [playerOpen, setPlayerOpen] = useState(false);
  const workspaceRowRef = useRef<HTMLDivElement | null>(null);
  const viewportFrameRef = useRef<HTMLDivElement | null>(null);

  const [leftTab, setLeftTab] = useState<LeftTab>('hierarchy');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('transform');
  const [dockOpen, setDockOpen] = useState<boolean>(() => loadWorkspaceLayout().showDock);
  const [dockTall, setDockTall] = useState(false);
  const [dockTab, setDockTab] = useState<DockTab>('console');

  const [selectedId, setSelectedId] = useState<number | null>(() => {
    return engineRef.current?.sceneGraph.flatten()[0]?.id ?? null;
  });

  const [spawnOpen, setSpawnOpen] = useState(false);
  const [spawnMaterial, setSpawnMaterial] = useState<PhysicalMaterialId>('metal');
  const [spawnShape, setSpawnShape] = useState<ShapeKind>('sphere');
  const [spawnStatic, setSpawnStatic] = useState(false);

  const [jointTargetId, setJointTargetId] = useState<string>('');
  const [jointKind, setJointKind] = useState<JointKind>('spring');
  const [triggerAction, setTriggerAction] = useState<TriggerAction>('impulse_up');
  const [burstPreset, setBurstPreset] = useState<ParticlePreset>('burst');
  const [prefabNameInput, setPrefabNameInput] = useState('');

  const [projectsOpen, setProjectsOpen] = useState(false);
  const [activeProjectName, setActiveProjectName] = useState('Starter Scene');
  const [projectSlots, setProjectSlots] = useState<SavedProjectSlot[]>(() => listProjectSlots());
  const [autosaveStamp, setAutosaveStamp] = useState<string | null>(null);
  const [autosaveError, setAutosaveError] = useState<string | null>(null);

  const [parentError, setParentError] = useState<string | null>(null);
  const [selfTest, setSelfTest] = useState<EngineSelfTestReport | null>(null);
  const [benchmark, setBenchmark] = useState<EngineBenchmarkReport | null>(null);
  const [benchBodies, setBenchBodies] = useState<number>(600);
  const [jsonText, setJsonText] = useState('');
  const [jsonNotice, setJsonNotice] = useState<string | null>(null);

  const [consoleInput, setConsoleInput] = useState('');
  const [consoleHistory, setConsoleHistory] = useState<string[]>([]);
  const historyIdxRef = useRef(-1);
  const logEndRef = useRef<HTMLDivElement | null>(null);
  const logIdRef = useRef(1);
  const [consoleLog, setConsoleLog] = useState<ConsoleEntry[]>([
    {
      id: 0,
      kind: 'info',
      text: 'AlpenCore Engine ready. Try "AlpenPlow Pass" preset or drag entities, press Play to simulate, type "help".',
    },
  ]);

  const [snap, setSnap] = useState<EngineUiSnapshot>(() =>
    buildSnapshot(engineRef.current!, selectedId, swarmRef.current)
  );

  const liveRef = useRef({
    showGrid: true,
    showLinks: true,
    showGizmos: true,
    selectedId: selectedId as number | null,
    lightingPreset: 'studio' as LightingPreset,
    gizmoMode: 'translate' as GizmoMode,
    bloomEnabled: true,
  });
  const spawnConfigRef = useRef({
    materialId: 'metal' as PhysicalMaterialId,
    shape: 'sphere' as ShapeKind,
    isStatic: false,
  });
  const playStateRef = useRef({ simPaused: false });

  useEffect(() => {
    liveRef.current = { showGrid, showLinks, showGizmos, selectedId, lightingPreset, gizmoMode, bloomEnabled };
    if (engineRef.current) engineRef.current.lightingPreset = lightingPreset;
  }, [showGrid, showLinks, showGizmos, selectedId, lightingPreset, gizmoMode, bloomEnabled]);

  useEffect(() => {
    spawnConfigRef.current = { materialId: spawnMaterial, shape: spawnShape, isStatic: spawnStatic };
  }, [spawnMaterial, spawnShape, spawnStatic]);

  useEffect(() => {
    playStateRef.current = { simPaused };
  }, [simPaused]);

  useEffect(() => {
    if (engineRef.current) engineRef.current.audioEnabled = audioOn;
  }, [audioOn]);

  const pushLog = useCallback((kind: ConsoleEntry['kind'], text: string) => {
    const id = logIdRef.current++;
    setConsoleLog((prev) => [...prev.slice(-60), { id, kind, text }]);
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ block: 'end' });
  }, [consoleLog]);

  const syncUi = useCallback((overrideSelectedId?: number | null) => {
    const eng = engineRef.current;
    if (!eng) return;
    const id = overrideSelectedId !== undefined ? overrideSelectedId : liveRef.current.selectedId;
    setSnap(buildSnapshot(eng, id, swarmRef.current));
  }, []);

  const handleSelectEntity = useCallback((id: number | null) => {
    setSelectedId(id);
    setParentError(null);
  }, []);

  useEffect(() => {
    saveWorkspaceLayout(layout);
  }, [layout]);

  const updateLayout = useCallback((next: WorkspaceLayoutConfig | ((prev: WorkspaceLayoutConfig) => WorkspaceLayoutConfig)) => {
    setLayout((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      const clamped = clampLayoutConfig(resolved);
      return clamped;
    });
  }, []);

  const handleSetDockOpenSynced = useCallback(
    (open: boolean | ((prev: boolean) => boolean)) => {
      setDockOpen((prev) => {
        const next = typeof open === 'function' ? open(prev) : open;
        setLayout((l) => clampLayoutConfig({ ...l, showDock: next }));
        return next;
      });
    },
    []
  );

  const handleApplyLayoutPreset = useCallback(
    (presetId: LayoutPresetId) => {
      const preset = LAYOUT_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      const next = clampLayoutConfig(preset.config);
      setLayout(next);
      setDockOpen(next.showDock);
      setDockTall(presetId === 'code');
      if (presetId === 'compact') {
        setTouchOpen(true);
      }
      pushLog('info', `Applied workspace layout preset: ${preset.label}`);
    },
    [pushLog]
  );

  const startResizeDrag = useCallback(
    (kind: 'left' | 'right' | 'split' | 'dock', e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const startLayout = layout;
      const frameRect = viewportFrameRef.current?.getBoundingClientRect();

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (kind === 'left') {
          updateLayout((prev) => ({ ...prev, leftWidth: startLayout.leftWidth + dx }));
        } else if (kind === 'right') {
          updateLayout((prev) => ({ ...prev, rightWidth: startLayout.rightWidth - dx }));
        } else if (kind === 'dock') {
          updateLayout((prev) => ({ ...prev, dockHeight: startLayout.dockHeight - dy }));
        } else if (kind === 'split' && frameRect && frameRect.width > 120) {
          const ratio = (ev.clientX - frameRect.left) / frameRect.width;
          updateLayout((prev) => ({ ...prev, splitRatio: ratio }));
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [layout, updateLayout]
  );

  // Hydrate persistent IndexedDB 3D models & project slots + restore shareable URL hash (#alpencore= / #alpencorez=)
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    void eng.modelAssets.hydrateFromStorage().then((models) => {
      if (models.length > 0) syncUi();
    });
    void hydrateProjectSlotsFromIdb().then((slots) => {
      if (slots.length > 0) setProjectSlots(slots);
    });

    if (typeof window !== 'undefined' && (window.location.hash.includes('alpencore=') || window.location.hash.includes('alpencorez='))) {
      void decodeProjectFromHashAsync(window.location.hash).then((decoded) => {
        if (!decoded) return;
        const res = eng.importProject(decoded);
        if (res.ok) {
          setLightingPreset(eng.lightingPreset);
          setActiveProjectName('Shared Scene');
          const first = eng.sceneGraph.flatten()[0]?.id ?? null;
          setSelectedId(first);
          pushLog('ok', `Loaded shared scene from URL (${eng.bodies.size} entities).`);
          syncUi(first);
        }
      });
    }
    return eng.modelAssets.onChange(() => syncUi());
  }, [pushLog, syncUi]);

  const handleSetPhysicsBackend = useCallback(
    async (mode: PhysicsBackendMode) => {
      const eng = engineRef.current;
      if (!eng) return;
      if (mode === '2d') {
        eng.setPhysicsBackend('2d');
        pushLog('info', 'Physics backend switched to deterministic 2D kernel.');
        syncUi();
        return;
      }
      if (eng.physicsBackend === 'rapier3d' && eng.rapier.ready) return;
      setRapierLoading(true);
      const res = await eng.enableRapier3D();
      setRapierLoading(false);
      if (res.ok) {
        pushLog('ok', `Rapier3D WASM physics enabled (${eng.bodies.size} rigid bodies synced).`);
      } else {
        pushLog('error', `Rapier3D failed to initialize: ${res.error ?? 'Unknown error'}`);
      }
      syncUi();
    },
    [pushLog, syncUi]
  );

  const handleImportModelFile = useCallback(
    async (file: File) => {
      const eng = engineRef.current;
      if (!eng) return;
      if (!/\.(glb|gltf)$/i.test(file.name)) {
        pushLog('error', `Unsupported model format "${file.name}". Use .glb or .gltf.`);
        return;
      }
      try {
        const buf = await file.arrayBuffer();
        const meta = eng.modelAssets.register(file.name, buf);
        const targetId = liveRef.current.selectedId;
        if (targetId !== null && eng.bodies.has(targetId)) {
          eng.pushUndoSnapshot();
          eng.setEntityModel(targetId, meta.id);
          pushLog('ok', `Imported "${meta.name}" (${Math.max(1, Math.round(meta.sizeBytes / 1024))} KB) and bound to #${targetId}.`);
        } else {
          eng.pushUndoSnapshot();
          const newId = eng.spawnEntity({
            name: meta.name.replace(/\.(glb|gltf)$/i, ''),
            materialId: 'metal',
            shape: 'box',
            isStatic: false,
            modelAssetId: meta.id,
          });
          setSelectedId(newId);
          pushLog('ok', `Imported "${meta.name}" (${Math.max(1, Math.round(meta.sizeBytes / 1024))} KB) as entity #${newId}.`);
        }
        setBackend((prev) => (prev === '2d' ? 'split' : prev));
        setLeftTab('prefabs');
        syncUi();
      } catch (err) {
        pushLog('error', `Failed to read model "${file.name}": ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [pushLog, syncUi]
  );

  const handleBeforeDragEdit = useCallback(() => {
    engineRef.current?.pushUndoSnapshot();
  }, []);

  const handleEnterPlay = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    if (eng.mode === 'edit') {
      eng.enterPlayMode();
    }
    setSimPaused(false);
    syncUi();
  }, [syncUi]);

  const handleTogglePause = useCallback(() => {
    setSimPaused((p) => !p);
  }, []);

  const handleStopPlay = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.stopPlayMode();
    setSimPaused(false);
    syncUi();
  }, [syncUi]);

  const handleStepOnce = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    if (eng.mode === 'edit') {
      eng.enterPlayMode();
    }
    setSimPaused(true);
    eng.stepFixed(1 / 60);
    syncUi();
  }, [syncUi]);

  const handleUndo = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    if (eng.undo()) {
      const nextSel =
        liveRef.current.selectedId !== null && eng.bodies.has(liveRef.current.selectedId)
          ? liveRef.current.selectedId
          : eng.sceneGraph.flatten()[0]?.id ?? null;
      setSelectedId(nextSel);
      syncUi(nextSel);
    }
  }, [syncUi]);

  const handleRedo = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    if (eng.redo()) {
      const nextSel =
        liveRef.current.selectedId !== null && eng.bodies.has(liveRef.current.selectedId)
          ? liveRef.current.selectedId
          : eng.sceneGraph.flatten()[0]?.id ?? null;
      setSelectedId(nextSel);
      syncUi(nextSel);
    }
  }, [syncUi]);

  const handleReset = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.pushUndoSnapshot();
    eng.loadDefaultScene();
    setStarterScene('starter');
    setActiveProjectName('Starter Scene');
    setSimPaused(false);
    const first = eng.sceneGraph.flatten()[0]?.id ?? null;
    setSelectedId(first);
    setParentError(null);
    setSelfTest(null);
    syncUi(first);
  }, [syncUi]);

  const handleSaveSlot = useCallback(
    (name: string) => {
      const eng = engineRef.current;
      if (!eng) return { ok: false, message: 'Engine unavailable' };
      const res = saveProjectSlot(name, eng.exportProject());
      if (!res.ok) {
        pushLog('error', res.error);
        return { ok: false, message: res.error };
      }
      setActiveProjectName(res.slot.name);
      setProjectSlots(listProjectSlots());
      return { ok: true, message: `Saved project "${res.slot.name}"` };
    },
    [pushLog]
  );

  // Periodic local autosave while authoring in Edit mode (surfaces quota errors cleanly)
  useEffect(() => {
    const id = window.setInterval(() => {
      const eng = engineRef.current;
      if (!eng || eng.mode !== 'edit') return;
      const res = autosaveProject(eng.exportProject());
      if (res.ok) {
        setAutosaveError(null);
        setProjectSlots(listProjectSlots());
        setAutosaveStamp(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      } else {
        setAutosaveError(res.error);
      }
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }

      const isEditingText =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isEditingText) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !isEditingText) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (isEditingText) return;
      if (!e.ctrlKey && !e.metaKey && !e.repeat) {
        if (e.code === 'KeyG') {
          setGizmoMode('translate');
          return;
        }
        if (e.code === 'KeyR') {
          setGizmoMode('rotate');
          return;
        }
      }
      engineRef.current?.input.setKey(e.code, true);
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (engineRef.current?.mode === 'play') {
          setSimPaused((p) => !p);
        } else {
          handleEnterPlay();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      engineRef.current?.input.setKey(e.code, false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleUndo, handleRedo, handleEnterPlay]);

  useEffect(() => {
    return () => {
      swarmRef.current?.dispose();
      engineRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (dockOpen && dockTab === 'json' && engineRef.current) {
      setJsonText(JSON.stringify(engineRef.current.exportProject(), null, 2));
    }
  }, [dockOpen, dockTab]);

  // Fixed-timestep simulation loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastUiSync = 0;

    const frame = (now: number) => {
      const eng = engineRef.current;
      if (!eng) return;
      const dtSec = Math.min(0.08, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (eng.mode === 'play' && !playStateRef.current.simPaused) {
        eng.loop.advance(dtSec, (fixedDt) => {
          eng.stepFixed(fixedDt);
        });
      }

      if (swarmRef.current?.active && !playStateRef.current.simPaused) {
        swarmRef.current.step(1 / 60);
      }

      if (now - lastUiSync >= 95) {
        lastUiSync = now;
        syncUi();
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [syncUi]);

  const handleLoadStarterScene = (sceneId: StarterSceneId) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.pushUndoSnapshot();
    const meta = loadStarterScene(eng, sceneId);
    setStarterScene(sceneId);
    setLightingPreset(eng.lightingPreset);
    setActiveProjectName(meta.label);
    setSimPaused(false);
    setReplayDiff(null);
    eng.replay.clear();
    if (sceneId === 'alpenplow') {
      setInspectorTab('terrain');
      setBackend((prev) => (prev === '2d' ? 'split' : prev));
    }
    const first = eng.sceneGraph.flatten()[0]?.id ?? null;
    setSelectedId(first);
    pushLog('ok', `Loaded starter scene: ${meta.label}`);
    syncUi(first);
  };

  const handleExportHtml = () => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.lightingPreset = lightingPreset;
    const html = buildStandaloneGameHtml(eng.exportProject(), activeProjectName, eng.worldBounds);
    const slug = activeProjectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'alpencore-game';
    downloadTextFile(`${slug}.html`, html, 'text/html;charset=utf-8');
    setJsonNotice(`Exported ${slug}.html`);
    pushLog('ok', `Exported standalone 3D-look HTML5 game: ${slug}.html`);
  };

  const runConsoleCommand = (raw: string) => {
    const eng = engineRef.current;
    if (!eng) return;
    const cmd = raw.trim();
    if (!cmd) return;
    pushLog('input', `> ${cmd}`);
    setConsoleHistory((prev) => [cmd, ...prev.slice(0, 30)]);
    historyIdxRef.current = -1;
    setConsoleInput('');

    const res = executeEngineCommand(eng, cmd, {
      onPlay: handleEnterPlay,
      onPause: () => setSimPaused(true),
      onStop: handleStopPlay,
      onStep: handleStepOnce,
      onReset: handleReset,
      onUndo: handleUndo,
      onRedo: handleRedo,
      onSelectEntity: (id) => handleSelectEntity(id),
      onSetBackend: (mode) => setBackend(mode),
      onSaveSlot: handleSaveSlot,
      onBenchmarkReport: (report) => {
        setBenchmark(report);
        setDockOpen(true);
        setDockTab('diagnostics');
      },
      onSetSwarm: (count, mode) => {
        const nextMode = mode ?? swarmModePref;
        if (mode) setSwarmModePref(mode);
        if (count <= 0) swarmRef.current?.stop();
        else {
          swarmRef.current?.start(count, eng.seed, eng.gravity, nextMode);
          if (backend === '2d') setBackend('split');
        }
        syncUi();
      },
      onSetLighting: (preset) => setLightingPreset(preset),
      onSetGizmo: (mode) => setGizmoMode(mode),
      onExportHtml: handleExportHtml,
      onClearLog: () => setConsoleLog([]),
    });

    if (!res.shouldClear && res.text) {
      pushLog(res.kind, res.text);
    }
    syncUi();
  };

  const handleSetSwarm = (count: number, overrideMode?: SwarmExecutionMode) => {
    const eng = engineRef.current;
    const sw = swarmRef.current;
    if (!eng || !sw) return;
    const mode = overrideMode ?? swarmModePref;
    if (overrideMode) setSwarmModePref(overrideMode);
    if (count <= 0) {
      sw.stop();
      pushLog('info', 'Stopped live 3D SoA swarm.');
    } else {
      sw.start(count, eng.seed, eng.gravity, mode);
      if (backend === '2d') setBackend('3d');
      pushLog('ok', `Started live 3D SoA swarm: ${count} bodies (${sw.mode.toUpperCase()} thread).`);
    }
    syncUi();
  };

  const handleShareUrl = async () => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.lightingPreset = lightingPreset;
    const snapshot = eng.exportProject();
    const compressed = await encodeProjectToHashAsync(snapshot);
    const res = compressed.ok
      ? {
          ok: true as const,
          url: `${window.location.origin}${window.location.pathname}${window.location.search}${compressed.hash}`,
          bytes: compressed.bytes,
        }
      : buildShareableUrl(snapshot);
    if (!res.ok) {
      pushLog('error', res.error);
      setJsonNotice(res.error);
      return;
    }
    try {
      await navigator.clipboard.writeText(res.url);
      pushLog('ok', `Copied compressed shareable URL (${Math.round((res.bytes / 1024) * 10) / 10} KB).`);
      setJsonNotice('Copied shareable link!');
    } catch {
      window.history.replaceState(null, '', `#${res.url.split('#')[1] ?? ''}`);
      pushLog('ok', 'Updated URL hash — copy the browser address bar to share.');
      setJsonNotice('Updated URL hash');
    }
  };

  const handleCopyPlayLink = async () => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.lightingPreset = lightingPreset;
    const snapshot = eng.exportProject();
    const res = await buildPlayableShareUrl(snapshot);
    if (!res.ok) {
      pushLog('error', res.error);
      setJsonNotice(res.error);
      return;
    }
    try {
      await navigator.clipboard.writeText(res.url);
      pushLog('ok', `Copied play-mode share link (?play=1, ${Math.round((res.bytes / 1024) * 10) / 10} KB).`);
      setJsonNotice('Copied play link!');
    } catch {
      pushLog('error', 'Clipboard unavailable — use Share to copy a link instead.');
      setJsonNotice('Clipboard unavailable');
    }
  };

  const handleApplyAiPlan = (plan: AiScenePlan, mode: 'replace' | 'append') => {
    const eng = engineRef.current;
    if (!eng) return;
    const out = applyAiScenePlan(eng, plan, mode);
    setLightingPreset(eng.lightingPreset);
    setActiveProjectName(out.title);
    const first = out.spawnedIds[0] ?? eng.sceneGraph.flatten()[0]?.id ?? null;
    setSelectedId(first);
    pushLog('ok', `AI built "${out.title}" (${out.spawnedIds.length} entities).`);
    syncUi(first);
  };

  const handleScrubReplay = (index: number) => {
    const eng = engineRef.current;
    if (!eng) return;
    const frame = eng.replay.getFrame(index);
    if (!frame) return;
    setSimPaused(true);
    setReplayIndex(index);
    eng.importProject(frame.snapshot);
    eng.score = frame.score;
    setLightingPreset(eng.lightingPreset);
    const diff = eng.replay.diffChecksum(index, eng.computeChecksum());
    setReplayDiff(diff);
    syncUi();
  };

  const handleConsoleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runConsoleCommand(consoleInput);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.min(consoleHistory.length - 1, historyIdxRef.current + 1);
      if (next >= 0 && consoleHistory[next]) {
        historyIdxRef.current = next;
        setConsoleInput(consoleHistory[next]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = historyIdxRef.current - 1;
      if (next < 0) {
        historyIdxRef.current = -1;
        setConsoleInput('');
      } else {
        historyIdxRef.current = next;
        setConsoleInput(consoleHistory[next] ?? '');
      }
    }
  };

  const handleRunSelfTest = () => {
    const eng = engineRef.current;
    if (!eng) return;
    setSelfTest(eng.runSelfTest());
    setDockOpen(true);
    setDockTab('diagnostics');
  };

  const handleRunBenchmark = (bodyCount = benchBodies) => {
    const eng = engineRef.current;
    if (!eng) return;
    const report = runEngineBenchmark(bodyCount, 40, eng.seed);
    setBenchmark(report);
    setDockOpen(true);
    setDockTab('diagnostics');
    const [spatialRes, soaRes] = report.results;
    pushLog(
      soaRes.deterministic ? 'ok' : 'error',
      `Benchmark ${report.bodyCount}B×${report.ticks}T: SpatialHash ${spatialRes.msPerTick.toFixed(3)}ms/t vs SoA ${soaRes.msPerTick.toFixed(3)}ms/t (${report.speedupX}x faster)`
    );
  };

  const handleSpawn = () => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.pushUndoSnapshot();
    const newId = eng.spawnEntity({
      materialId: spawnMaterial,
      shape: spawnShape,
      isStatic: spawnStatic,
      behavior: spawnStatic ? 'idle' : 'active',
    });
    setSelectedId(newId);
    setParentError(null);
    syncUi(newId);
  };

  const handleDelete = (id: number) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.pushUndoSnapshot();
    eng.removeEntity(id);
    if (selectedId === id) {
      const next = eng.sceneGraph.flatten()[0]?.id ?? null;
      setSelectedId(next);
      syncUi(next);
    } else {
      syncUi();
    }
  };

  const handleUpdateTransform = (field: 'x' | 'y' | 'z' | 'angle', value: number) => {
    const eng = engineRef.current;
    if (!eng || selectedId === null || !Number.isFinite(value)) return;
    const b = eng.bodies.get(selectedId);
    if (!b) return;
    b[field] = value;
    eng.ecs.setComponent(b.id, 'transform', { x: b.x, y: b.y, z: b.z ?? 0, rotY: b.angle, scale: 1 });
    syncUi();
  };

  const handleChangeParent = (rawVal: string) => {
    const eng = engineRef.current;
    if (!eng || selectedId === null) return;
    const nextParent = rawVal === '' ? null : Number(rawVal);
    eng.pushUndoSnapshot();
    const res = eng.sceneGraph.setParent(selectedId, nextParent);
    if (!res.ok) {
      setParentError(res.error);
      return;
    }
    setParentError(null);
    if (nextParent !== null) {
      const b = eng.bodies.get(selectedId);
      if (b) {
        b.x = 0;
        b.y = Math.max(0.65, b.radius + 0.45);
        b.vx = 0;
        b.vy = 0;
        eng.ecs.setComponent(b.id, 'transform', { x: b.x, y: b.y, z: b.z ?? 0, rotY: b.angle, scale: 1 });
      }
    }
    syncUi();
  };

  const handleChangeShape = (shape: ShapeKind) => {
    const eng = engineRef.current;
    if (!eng || selectedId === null) return;
    const b = eng.bodies.get(selectedId);
    if (!b) return;
    eng.pushUndoSnapshot();
    b.shape = shape;
    eng.ecs.setComponent(b.id, 'render', { kind: shape, color: b.color, visible: true });
    eng.ecs.setComponent(b.id, 'meta', { material: b.materialId, shape, isStatic: b.isStatic });
    syncUi();
  };

  const handleChangeRadius = (radius: number) => {
    const eng = engineRef.current;
    if (!eng || selectedId === null) return;
    const b = eng.bodies.get(selectedId);
    if (!b) return;
    b.radius = Math.max(0.18, Math.min(1.2, radius));
    eng.setEntityMaterial(b.id, b.materialId);
    syncUi();
  };

  const handleForceFsm = (nextState: EntityBehaviorState) => {
    const eng = engineRef.current;
    if (!eng || selectedId === null) return;
    const b: EngineBodyData | undefined = eng.bodies.get(selectedId);
    if (!b) return;
    transitionFsm(b.id, b.fsm, nextState, eng.tick, 'inspector_override', eng.transitionLog);
    syncUi();
  };

  const handleSavePrefab = () => {
    const eng = engineRef.current;
    if (!eng || selectedId === null) return;
    const pf = eng.savePrefabFromEntity(selectedId, prefabNameInput);
    if (pf) {
      setPrefabNameInput('');
      setLeftTab('prefabs');
      pushLog('ok', `Saved prefab "${pf.name}"`);
      syncUi();
    }
  };

  const handleStampPrefab = (prefabId: string) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.pushUndoSnapshot();
    const id = eng.stampPrefab(prefabId);
    if (id !== null) {
      setSelectedId(id);
      syncUi(id);
    }
  };

  const handleAddJoint = () => {
    const eng = engineRef.current;
    if (!eng || selectedId === null) return;
    const otherId = Number(jointTargetId);
    if (!Number.isFinite(otherId) || !eng.bodies.has(otherId)) return;
    eng.pushUndoSnapshot();
    const res = eng.addJoint(selectedId, otherId, jointKind);
    if (res.ok) {
      pushLog('ok', `Added ${jointKind} joint #${res.joint.id} (${selectedId} ↔ ${otherId})`);
      syncUi();
    } else {
      pushLog('error', res.error);
    }
  };

  const handleAddTriggerAtSelected = () => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.pushUndoSnapshot();
    const b = selectedId !== null ? eng.bodies.get(selectedId) : null;
    const z = eng.addTriggerZone(b ? b.x : 0, b ? Math.max(0.8, b.y) : 1.0, 0.95, triggerAction);
    pushLog('ok', `Added trigger zone ${z.label} (${triggerAction})`);
    syncUi();
  };

  const handleAttachAnim = (preset: AnimationPresetId) => {
    const eng = engineRef.current;
    if (!eng || selectedId === null) return;
    const b = eng.bodies.get(selectedId);
    if (!b) return;
    eng.pushUndoSnapshot();
    const base = preset === 'pendulum' ? b.x : preset === 'spin' ? b.angle : b.y;
    eng.animations.attachPreset(selectedId, preset, base);
    syncUi();
  };

  const handleUpdateTerrain = (patch: Partial<TerrainConfig>) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.pushUndoSnapshot();
    eng.rebuildTerrainAndRoad(patch);
    syncUi();
  };

  const handleUpdateRoad = (patch: Partial<RoadConfig>) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.pushUndoSnapshot();
    eng.rebuildTerrainAndRoad(undefined, patch);
    syncUi();
  };

  const handleCopyJson = async () => {
    const eng = engineRef.current;
    if (!eng) return;
    const payload = JSON.stringify(eng.exportProject(), null, 2);
    setJsonText(payload);
    try {
      await navigator.clipboard.writeText(payload);
      setJsonNotice('Copied project JSON');
    } catch {
      setJsonNotice('Updated JSON preview');
    }
  };

  const handleDownloadJson = () => {
    const eng = engineRef.current;
    if (!eng) return;
    downloadJsonFile('alpencore-project.json', JSON.stringify(eng.exportProject(), null, 2));
    setJsonNotice('Exported alpencore-project.json');
  };

  const handleImportJson = () => {
    const eng = engineRef.current;
    if (!eng) return;
    try {
      const parsed = JSON.parse(jsonText);
      eng.pushUndoSnapshot();
      const res = eng.importProject(parsed);
      if (!res.ok) {
        setJsonNotice(`Import failed: ${res.error}`);
        return;
      }
      const first = eng.sceneGraph.flatten()[0]?.id ?? null;
      setSelectedId(first);
      setJsonNotice(`Restored ${eng.bodies.size} entities`);
      syncUi(first);
    } catch (err) {
      setJsonNotice(err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON syntax');
    }
  };

  const parentCandidates = useMemo(() => {
    if (!snap.selected) return [];
    return snap.rows.filter((r) => r.id !== snap.selected?.id);
  }, [snap.rows, snap.selected]);

  const isPlaying = snap.mode === 'play';
  // Keep reference intact so TerrainRoadPanel stays tree-shake verified
  void TerrainRoadPanel;

  const paletteActions: PaletteAction[] = useMemo(() => {
    const list: PaletteAction[] = [
      {
        id: 'transport-play',
        group: 'Runtime',
        label: isPlaying ? (simPaused ? 'Resume Simulation' : 'Pause Simulation') : 'Play Simulation',
        hint: 'Space',
        keywords: 'play pause run simulate',
        run: () => (isPlaying ? handleTogglePause() : handleEnterPlay()),
      },
      {
        id: 'transport-stop',
        group: 'Runtime',
        label: 'Stop & Restore Edit Snapshot',
        keywords: 'stop reset edit',
        run: handleStopPlay,
      },
      {
        id: 'transport-step',
        group: 'Runtime',
        label: 'Step One Fixed 60 Hz Tick',
        keywords: 'step frame deterministic',
        run: handleStepOnce,
      },
      {
        id: 'panel-ai',
        group: 'Builder',
        label: 'Open Scene Blueprint Builder (AI / Procedural)',
        keywords: 'ai procedural generate scene',
        run: () => setAiModalOpen(true),
      },
      {
        id: 'panel-layout',
        group: 'Layout',
        label: 'Open Adaptive Layout Builder',
        keywords: 'layout responsive adaptive split resize',
        run: () => setLayoutModalOpen(true),
      },
      {
        id: 'panel-projects',
        group: 'Project',
        label: 'Open Saved Projects Manager',
        keywords: 'save load projects slots',
        run: () => {
          setProjectSlots(listProjectSlots());
          setProjectsOpen(true);
        },
      },
      {
        id: 'dock-scripts',
        group: 'IDE Dock',
        label: 'Open Monaco TypeScript Scripts Editor',
        keywords: 'code script typescript monaco',
        run: () => {
          setDockTab('scripts');
          handleSetDockOpenSynced(true);
          setDockTall(true);
        },
      },
      {
        id: 'dock-graph',
        group: 'IDE Dock',
        label: 'Open Visual Logic Node Graph',
        keywords: 'visual graph nodes logic',
        run: () => {
          setDockTab('graph');
          handleSetDockOpenSynced(true);
          setDockTall(true);
        },
      },
      {
        id: 'dock-rules',
        group: 'IDE Dock',
        label: 'Open Game Rules & Win/Lose Goals',
        keywords: 'rules goals score timer',
        run: () => {
          setDockTab('rules');
          handleSetDockOpenSynced(true);
        },
      },
      {
        id: 'dock-diag',
        group: 'IDE Dock',
        label: 'Run Engine Self-Tests & Diagnostics',
        keywords: 'diagnostics benchmark replay selftest',
        run: () => {
          setSelfTest(engineRef.current?.runSelfTest() ?? null);
          setDockTab('diagnostics');
          handleSetDockOpenSynced(true);
          setDockTall(true);
        },
      },
      {
        id: 'export-html',
        group: 'Export',
        label: 'Export Standalone Playable HTML5 Game',
        keywords: 'export html build publish game',
        run: handleExportHtml,
      },
      {
        id: 'share-url',
        group: 'Export',
        label: 'Copy Shareable Compressed Scene URL',
        keywords: 'share link url hash',
        run: () => void handleShareUrl(),
      },
      ...(['2d', 'split', '3d'] as BackendMode[]).map((m) => ({
        id: `view-${m}`,
        group: 'Viewport',
        label: `Switch Viewport Mode: ${m.toUpperCase()}`,
        keywords: `viewport view ${m}`,
        run: () => setBackend(m),
      })),
      {
        id: 'phys-2d',
        group: 'Physics',
        label: 'Use Deterministic 2D Physics Kernel',
        keywords: 'physics 2d kernel',
        run: () => void handleSetPhysicsBackend('2d'),
      },
      {
        id: 'phys-rapier',
        group: 'Physics',
        label: 'Use Rapier3D WASM Rigid-Body Physics',
        keywords: 'physics 3d rapier wasm',
        run: () => void handleSetPhysicsBackend('rapier3d'),
      },
      ...LAYOUT_PRESETS.map((p) => ({
        id: `preset-${p.id}`,
        group: 'Layout',
        label: `Layout Preset: ${p.label}`,
        hint: p.config.viewportFrame,
        keywords: `layout preset ${p.label} ${p.description}`,
        run: () => handleApplyLayoutPreset(p.id),
      })),
      ...(['fluid', 'desktop', 'tablet', 'mobile'] as ViewportFrameMode[]).map((f) => ({
        id: `frame-${f}`,
        group: 'Adaptive',
        label: `Target Frame: ${VIEWPORT_FRAME_SPECS[f].label}`,
        hint: VIEWPORT_FRAME_SPECS[f].badge,
        keywords: `responsive adaptive frame ${f}`,
        run: () => updateLayout((prev) => ({ ...prev, viewportFrame: f })),
      })),
      ...STARTER_SCENES.map((sc) => ({
        id: `scene-${sc.id}`,
        group: sc.genre,
        label: `Load Scene: ${sc.label}`,
        hint: sc.recommendedLighting,
        keywords: `scene template ${sc.genre} ${sc.description}`,
        run: () => handleLoadStarterScene(sc.id),
      })),
    ];
    return list;
  }, [
    isPlaying,
    simPaused,
    handleTogglePause,
    handleEnterPlay,
    handleStopPlay,
    handleStepOnce,
    handleSetDockOpenSynced,
    handleExportHtml,
    handleShareUrl,
    handleSetPhysicsBackend,
    handleApplyLayoutPreset,
    updateLayout,
    handleLoadStarterScene,
  ]);

  const isFramedViewport = layout.viewportFrame !== 'fluid';
  const showMobilePad = touchOpen || layout.viewportFrame === 'mobile';

  return (
    <div className="w-full h-full flex flex-col bg-[#0a1118] text-[#eef4f9] select-none overflow-hidden">
      <WorkbenchHeader
        activeProjectName={activeProjectName}
        isPlaying={isPlaying}
        simPaused={simPaused}
        canUndo={snap.canUndo}
        canRedo={snap.canRedo}
        starterScene={starterScene}
        backend={backend}
        physicsBackend={snap.physicsBackend}
        rapierLoading={rapierLoading}
        touchOpen={touchOpen}
        audioOn={audioOn}
        viewportFrame={layout.viewportFrame}
        onEnterPlay={handleEnterPlay}
        onTogglePause={handleTogglePause}
        onStopPlay={handleStopPlay}
        onStepOnce={handleStepOnce}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onReset={handleReset}
        onLoadStarterScene={handleLoadStarterScene}
        onSetBackend={setBackend}
        onSetPhysicsBackend={(m) => void handleSetPhysicsBackend(m)}
        onToggleLeftDrawer={() => {
          setLeftDrawerOpen((v) => !v);
          setRightDrawerOpen(false);
        }}
        onToggleRightDrawer={() => {
          setRightDrawerOpen((v) => !v);
          setLeftDrawerOpen(false);
        }}
        onToggleTouch={() => setTouchOpen((v) => !v)}
        onOpenAiModal={() => setAiModalOpen(true)}
        onOpenLayoutModal={() => setLayoutModalOpen(true)}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onShareUrl={() => void handleShareUrl()}
        onCopyPlayLink={() => void handleCopyPlayLink()}
        onOpenPlayerPreview={() => setPlayerOpen(true)}
        onExportHtml={handleExportHtml}
        onOpenProjects={() => {
          setProjectSlots(listProjectSlots());
          setProjectsOpen(true);
        }}
        onRunSelfTest={handleRunSelfTest}
        onToggleAudio={() => setAudioOn((v) => !v)}
        onOpenGraph={() => {
          setDockTab('graph');
          handleSetDockOpenSynced(true);
          setDockTall(true);
        }}
        onOpenScripts={() => {
          setDockTab('scripts');
          handleSetDockOpenSynced(true);
        }}
      />

      {/* Main Adaptive 3-column IDE workspace */}
      <div ref={workspaceRowRef} className="flex-1 min-h-0 flex overflow-hidden relative">
        <HierarchySidebar
          openDrawer={leftDrawerOpen}
          showDesktop={layout.showLeft}
          width={layout.leftWidth}
          onCloseDrawer={() => setLeftDrawerOpen(false)}
          leftTab={leftTab}
          onSetLeftTab={setLeftTab}
          rows={snap.rows}
          selectedId={selectedId}
          selected={snap.selected}
          prefabs={snap.prefabs}
          modelAssets={snap.modelAssets}
          entityCount={snap.entityCount}
          jointCount={snap.joints.length}
          triggerCount={snap.triggers.length}
          particleCount={snap.particleCount}
          spawnOpen={spawnOpen}
          onToggleSpawnOpen={() => setSpawnOpen((v) => !v)}
          spawnMaterial={spawnMaterial}
          onSetSpawnMaterial={setSpawnMaterial}
          spawnShape={spawnShape}
          onSetSpawnShape={setSpawnShape}
          spawnStatic={spawnStatic}
          onSetSpawnStatic={setSpawnStatic}
          onSpawn={handleSpawn}
          onSelectRow={(id) => {
            setSelectedId(id);
            setParentError(null);
            syncUi(id);
          }}
          onDeleteEntity={handleDelete}
          prefabNameInput={prefabNameInput}
          onSetPrefabNameInput={setPrefabNameInput}
          onSavePrefab={handleSavePrefab}
          onStampPrefab={handleStampPrefab}
          onDeletePrefab={(prefabId) => {
            engineRef.current?.deletePrefab(prefabId);
            syncUi();
          }}
          modelFileInputRef={modelFileInputRef}
          modelDragActive={modelDragActive}
          onSetModelDragActive={setModelDragActive}
          onImportModelFile={(file) => void handleImportModelFile(file)}
          onBindModelToSelected={(mdlId) => {
            if (!snap.selected) return;
            engineRef.current?.pushUndoSnapshot();
            engineRef.current?.setEntityModel(snap.selected.id, mdlId);
            setBackend((prev) => (prev === '2d' ? 'split' : prev));
            syncUi();
          }}
          onSpawnModelEntity={(mdl: ModelAssetMeta) => {
            const eng = engineRef.current;
            if (!eng) return;
            eng.pushUndoSnapshot();
            const newId = eng.spawnEntity({
              name: mdl.name.replace(/\.(glb|gltf)$/i, ''),
              materialId: 'metal',
              shape: 'box',
              isStatic: false,
              modelAssetId: mdl.id,
            });
            setSelectedId(newId);
            setBackend((prev) => (prev === '2d' ? 'split' : prev));
            syncUi(newId);
          }}
          onRemoveModelAsset={(mdlId) => {
            engineRef.current?.modelAssets.remove(mdlId);
            syncUi();
          }}
        />

        {layout.showLeft && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize hierarchy sidebar"
            onPointerDown={(e) => startResizeDrag('left', e)}
            className="hidden lg:block w-1 shrink-0 bg-white/5 hover:bg-[#5ec4f2]/70 cursor-col-resize transition-colors"
          />
        )}

        {/* Center: Adaptive Dual-Backend Viewport (2D | Split | 3D) */}
        <section
          className={`flex-1 min-w-0 relative overflow-hidden flex items-center justify-center ${
            isFramedViewport ? 'bg-[#070d13] p-3 sm:p-5' : 'bg-[#0a1118]'
          }`}
        >
          <div
            ref={viewportFrameRef}
            className={`relative flex overflow-hidden ${VIEWPORT_FRAME_SPECS[layout.viewportFrame].aspectClass} ${
              isFramedViewport ? 'rounded-2xl border border-white/18 shadow-2xl bg-[#0c1620]' : ''
            }`}
          >
            {(backend === '2d' || backend === 'split') && (
              <div
                style={{ width: backend === 'split' ? `${layout.splitRatio * 100}%` : '100%' }}
                className="relative h-full shrink-0"
              >
                <WorkbenchCanvas2D
                  engineRef={engineRef}
                  liveRef={liveRef}
                  spawnConfigRef={spawnConfigRef}
                  onSelect={handleSelectEntity}
                  onMutate={syncUi}
                  onBeforeDragEdit={handleBeforeDragEdit}
                />
                <span className="pointer-events-none absolute bottom-2 left-2.5 bg-[#0e1a24] border border-white/12 rounded px-2 py-0.5 text-[10px] font-mono-num text-[#9eb6cb]">
                  2D · Drag to move · Shift+Click spawn
                </span>
              </div>
            )}

            {backend === 'split' && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize 2D/3D split viewport"
                onPointerDown={(e) => startResizeDrag('split', e)}
                className="w-1.5 h-full shrink-0 bg-[#0a1219] border-x border-white/10 hover:bg-[#5ec4f2]/75 cursor-col-resize transition-colors z-10"
              />
            )}

            {(backend === '3d' || backend === 'split') && (
              <div
                style={{ width: backend === 'split' ? `calc(${(1 - layout.splitRatio) * 100}% - 6px)` : '100%' }}
                className="relative h-full min-w-0 flex-1"
              >
                <ErrorBoundary compact fallbackTitle="3D Viewport Error">
                  <Suspense
                    fallback={
                      <div className="w-full h-full flex items-center justify-center bg-[#0d1720] text-xs font-mono-num text-[#9eb6cb]">
                        Initializing 3D Viewport...
                      </div>
                    }
                  >
                    <WorkbenchViewport3D
                      engineRef={engineRef}
                      swarmRef={swarmRef}
                      liveRef={liveRef}
                      onSelect={handleSelectEntity}
                      onMutate={syncUi}
                      onBeforeDragEdit={handleBeforeDragEdit}
                      onDropModelFile={(file) => void handleImportModelFile(file)}
                    />
                  </Suspense>
                </ErrorBoundary>
                <span className="pointer-events-none hidden sm:inline absolute bottom-2 right-2.5 bg-[#0e1a24] border border-white/12 rounded px-2 py-0.5 text-[10px] font-mono-num text-[#9eb6cb]">
                  3D · Drag orbit · G move · R rotate
                </span>
              </div>
            )}
          </div>

          {/* Solid top-left viewport toggle strip */}
          <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1 bg-[#0e1a24] border border-white/12 rounded-lg p-1 text-[10px] max-w-[calc(100%-160px)] z-10">
            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                showGrid ? 'bg-white/15 text-[#eef4f9]' : 'text-[#9eb6cb]'
              }`}
            >
              Grid
            </button>
            <button
              type="button"
              onClick={() => setShowLinks((v) => !v)}
              className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                showLinks ? 'bg-white/15 text-[#5ec4f2]' : 'text-[#9eb6cb]'
              }`}
            >
              Links
            </button>
            <button
              type="button"
              onClick={() => setShowGizmos((v) => !v)}
              className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                showGizmos ? 'bg-white/15 text-[#5dd39e]' : 'text-[#9eb6cb]'
              }`}
            >
              Zones
            </button>
            {(backend === '3d' || backend === 'split') && (
              <>
                <span className="w-px h-4 bg-white/15 mx-0.5" />
                {(['off', 'translate', 'rotate'] as GizmoMode[]).map((gm) => (
                  <button
                    key={gm}
                    type="button"
                    data-gizmo={gm}
                    onClick={() => setGizmoMode(gm)}
                    className={`px-1.5 py-1 rounded font-semibold cursor-pointer flex items-center gap-0.5 ${
                      gizmoMode === gm ? 'bg-[#e88d2a]/25 text-[#f7c883]' : 'text-[#9eb6cb] hover:text-[#eef4f9]'
                    }`}
                  >
                    {gm === 'translate' && <Move className="w-2.5 h-2.5" />}
                    {gm === 'off' ? 'Pick' : gm === 'translate' ? 'Move' : 'Rot'}
                  </button>
                ))}
                <span className="w-px h-4 bg-white/15 mx-0.5" />
                <select
                  value={lightingPreset}
                  onChange={(e) => setLightingPreset(e.target.value as LightingPreset)}
                  aria-label="3D lighting preset"
                  data-testid="lighting-preset-select"
                  className="bg-[#14202a] border border-white/15 rounded px-1.5 py-0.5 text-[10px] font-semibold text-[#eef4f9] cursor-pointer"
                >
                  <option value="studio">Studio</option>
                  <option value="sunset">Sunset</option>
                  <option value="arctic">Arctic</option>
                  <option value="wireframe">Wire</option>
                </select>
                <button
                  type="button"
                  onClick={() => setBloomEnabled((v) => !v)}
                  title="Toggle 3D Bloom post-processing"
                  className={`px-1.5 py-1 rounded font-semibold cursor-pointer ${
                    bloomEnabled ? 'bg-[#5ec4f2]/20 text-[#5ec4f2]' : 'text-[#9eb6cb]'
                  }`}
                >
                  Bloom
                </button>
              </>
            )}
          </div>

          <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 z-10">
            {(snap.terrainConfig.enabled || snap.roadConfig.enabled) && (
              <div className="hidden sm:block rounded-lg px-2.5 py-1 text-[10px] font-mono-num font-bold bg-[#0e1a24] border border-[#5ec4f2]/40 text-[#5ec4f2]">
                Snow {snap.snowStats.clearedPercent.toFixed(0)}% · Drifts {snap.roadStats.clearedDrifts}/{snap.roadStats.totalDrifts}
              </div>
            )}
            {(snap.goalConfig.enabled || snap.score > 0) && (
              <div
                className={`rounded-lg px-2.5 py-1 text-[10px] font-mono-num font-bold border ${
                  snap.goalStatus === 'won'
                    ? 'bg-[#122624] border-[#5dd39e]/50 text-[#5dd39e]'
                    : snap.goalStatus === 'lost'
                    ? 'bg-[#321b1b] border-[#f59d7a]/50 text-[#f59d7a]'
                    : 'bg-[#0e1a24] border-[#f7c883]/40 text-[#f7c883]'
                }`}
              >
                {snap.goalStatus === 'won'
                  ? `WON · ${snap.score}`
                  : snap.goalStatus === 'lost'
                  ? `LOST · ${snap.score}`
                  : `PTS ${snap.score}${snap.goalConfig.enabled ? `/${snap.goalConfig.targetScore}` : ''}${
                      snap.goalConfig.enabled && snap.goalConfig.timeLimitSec > 0
                        ? ` · ${Math.max(0, Math.ceil(snap.goalConfig.timeLimitSec - snap.goalElapsedSec))}s`
                        : ''
                    }`}
              </div>
            )}
            <div className="bg-[#0e1a24] border border-white/12 rounded-lg px-2.5 py-1 text-[10px] font-mono-num text-[#c6d8e7]">
              T{snap.tick} · {snap.swarmActive ? `${snap.swarmCount}S · ` : ''}{snap.lastCollisions} hits · {snap.checksum}
            </div>
          </div>

          {isFramedViewport && (
            <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-[#0e1a24] border border-white/15 rounded-md px-2.5 py-0.5 text-[10px] font-mono-num text-[#5ec4f2] z-10">
              {VIEWPORT_FRAME_SPECS[layout.viewportFrame].label} Preview
            </div>
          )}

          {showMobilePad && (
            <MobileTouchBar
              engineRef={engineRef}
              onBurst={() => {
                engineRef.current?.emitBurst(0, 2.2, 20, 'energy');
                if (swarmRef.current?.active) swarmRef.current.burst(0, 1.4, 12);
                syncUi();
              }}
              onJump={() => {
                const eng = engineRef.current;
                if (!eng) return;
                if (eng.mode !== 'play') eng.enterPlayMode();
                for (const b of eng.bodies.values()) {
                  if (!b.isStatic && eng.sceneGraph.getParent(b.id) === null) {
                    eng.applyImpulse(b.id, 0, 5.2);
                  }
                }
                if (swarmRef.current?.active) swarmRef.current.burst(0, 0.8, 10);
                syncUi();
              }}
            />
          )}
        </section>

        {layout.showRight && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize inspector sidebar"
            onPointerDown={(e) => startResizeDrag('right', e)}
            className="hidden lg:block w-1 shrink-0 bg-white/5 hover:bg-[#5ec4f2]/70 cursor-col-resize transition-colors"
          />
        )}

        <InspectorSidebar
          openDrawer={rightDrawerOpen}
          showDesktop={layout.showRight}
          width={layout.rightWidth}
          onCloseDrawer={() => setRightDrawerOpen(false)}
          inspectorTab={inspectorTab}
          onSetInspectorTab={setInspectorTab}
          snap={snap}
          parentCandidates={parentCandidates}
          parentError={parentError}
          jointTargetId={jointTargetId}
          onSetJointTargetId={setJointTargetId}
          jointKind={jointKind}
          onSetJointKind={setJointKind}
          triggerAction={triggerAction}
          onSetTriggerAction={setTriggerAction}
          burstPreset={burstPreset}
          onSetBurstPreset={setBurstPreset}
          onSavePrefab={handleSavePrefab}
          onDeleteEntity={handleDelete}
          onUpdateTransform={handleUpdateTransform}
          onChangeParent={handleChangeParent}
          onBindModel={(nextId) => {
            if (!snap.selected) return;
            engineRef.current?.pushUndoSnapshot();
            engineRef.current?.setEntityModel(snap.selected.id, nextId);
            if (nextId && backend === '2d') setBackend('split');
            syncUi();
          }}
          onSetMaterial={(id, matId) => {
            engineRef.current?.pushUndoSnapshot();
            engineRef.current?.setEntityMaterial(id, matId);
            syncUi();
          }}
          onChangeShape={handleChangeShape}
          onChangeRadius={handleChangeRadius}
          onSetStatic={(id, isStatic) => {
            engineRef.current?.pushUndoSnapshot();
            engineRef.current?.setEntityStatic(id, isStatic);
            syncUi();
          }}
          onImpulse={(id, vx, vy) => {
            engineRef.current?.applyImpulse(id, vx, vy);
            syncUi();
          }}
          onForceFsm={handleForceFsm}
          onAttachAnim={handleAttachAnim}
          onRemoveAnim={(trackId) => {
            engineRef.current?.animations.remove(trackId);
            syncUi();
          }}
          onAddJoint={handleAddJoint}
          onRemoveJoint={(jointId) => {
            engineRef.current?.joints.remove(jointId);
            syncUi();
          }}
          onAddTriggerAtSelected={handleAddTriggerAtSelected}
          onRemoveTrigger={(triggerId) => {
            engineRef.current?.triggers.remove(triggerId);
            syncUi();
          }}
          onEmitBurst={(x, y, preset) => {
            engineRef.current?.emitBurst(x, y, 18, preset);
            syncUi();
          }}
          onCastHorizontalRay={(y) => {
            const hit = engineRef.current?.castRay(-5.2, y, 1, 0, 11);
            pushLog(hit ? 'ok' : 'info', hit ? `Raycast hit #${hit.entityId} at ${hit.distance}m` : 'Raycast missed all entities');
            setDockOpen(true);
            setDockTab('console');
            syncUi();
          }}
          onUpdateTerrain={handleUpdateTerrain}
          onUpdateRoad={handleUpdateRoad}
          onResetSnow={() => {
            engineRef.current?.terrain.resetSnow();
            syncUi();
          }}
          onResetDrifts={() => {
            engineRef.current?.road.resetDrifts();
            syncUi();
          }}
          onLoadAlpinePass={() => handleLoadStarterScene('alpenplow')}
        />
      </div>

      {dockOpen && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize bottom workbench dock"
          onPointerDown={(e) => startResizeDrag('dock', e)}
          className="h-1 w-full shrink-0 bg-white/5 hover:bg-[#e88d2a]/75 cursor-row-resize transition-colors"
        />
      )}

      <WorkbenchDock
        engineRef={engineRef}
        swarmRef={swarmRef}
        snap={snap}
        dockOpen={dockOpen}
        dockTall={dockTall}
        dockHeight={layout.dockHeight}
        dockTab={dockTab}
        onSetDockOpen={handleSetDockOpenSynced}
        onSetDockTall={setDockTall}
        onSetDockTab={setDockTab}
        autosaveStamp={autosaveStamp}
        autosaveError={autosaveError}
        consoleLog={consoleLog}
        logEndRef={logEndRef}
        consoleInput={consoleInput}
        onSetConsoleInput={setConsoleInput}
        onConsoleKeyDown={handleConsoleKeyDown}
        onRunConsoleCommand={runConsoleCommand}
        pushLog={pushLog}
        syncUi={syncUi}
        swarmModePref={swarmModePref}
        onSetSwarmModePref={setSwarmModePref}
        onSetSwarm={(cnt) => handleSetSwarm(cnt)}
        replayIndex={replayIndex}
        replayDiff={replayDiff}
        onSetReplayIndex={setReplayIndex}
        onSetReplayDiff={setReplayDiff}
        onScrubReplay={handleScrubReplay}
        benchBodies={benchBodies}
        onChangeBenchBodies={setBenchBodies}
        benchmark={benchmark}
        onRunBenchmark={handleRunBenchmark}
        selfTest={selfTest}
        onRunSelfTest={handleRunSelfTest}
        jsonText={jsonText}
        onSetJsonText={setJsonText}
        jsonNotice={jsonNotice}
        onCopyJson={() => void handleCopyJson()}
        onDownloadJson={handleDownloadJson}
        onExportHtml={handleExportHtml}
        onImportJson={handleImportJson}
      />

      {projectsOpen && (
        <Suspense fallback={null}>
          <ProjectsModal
            open={projectsOpen}
            slots={projectSlots}
            activeProjectName={activeProjectName}
            onClose={() => setProjectsOpen(false)}
            onSaveAs={(name) => {
              const res = handleSaveSlot(name);
              if (res.ok) setProjectsOpen(false);
            }}
            onLoad={(slot) => {
              const eng = engineRef.current;
              if (!eng) return;
              eng.pushUndoSnapshot();
              const res = eng.importProject(slot.snapshot);
              if (res.ok) {
                setActiveProjectName(slot.name);
                setSimPaused(false);
                eng.mode = 'edit';
                const first = eng.sceneGraph.flatten()[0]?.id ?? null;
                setSelectedId(first);
                pushLog('ok', `Loaded project "${slot.name}"`);
                syncUi(first);
                setProjectsOpen(false);
              } else {
                pushLog('error', `Load failed: ${res.error}`);
              }
            }}
            onDelete={(slotId) => {
              deleteProjectSlot(slotId);
              setProjectSlots(listProjectSlots());
            }}
            onNewScene={() => {
              const eng = engineRef.current;
              if (!eng) return;
              eng.pushUndoSnapshot();
              eng.loadDefaultScene();
              setActiveProjectName('Untitled Scene');
              const first = eng.sceneGraph.flatten()[0]?.id ?? null;
              setSelectedId(first);
              syncUi(first);
              setProjectsOpen(false);
            }}
          />
        </Suspense>
      )}

      {aiModalOpen && (
        <Suspense fallback={null}>
          <AiSceneModal
            open={aiModalOpen}
            currentSummary={`${snap.entityCount} entities, ${snap.joints.length} joints, ${snap.triggers.length} triggers, ${snap.rules.length} rules, lighting=${lightingPreset}, gravity=${snap.gravity}`}
            onClose={() => setAiModalOpen(false)}
            onApplyPlan={handleApplyAiPlan}
          />
        </Suspense>
      )}

      <LayoutBuilderModal
        open={layoutModalOpen}
        layout={layout}
        onClose={() => setLayoutModalOpen(false)}
        onChangeLayout={(next) => {
          updateLayout(next);
          setDockOpen(next.showDock);
        }}
        onApplyPreset={handleApplyLayoutPreset}
      />

      <CommandPalette
        open={commandPaletteOpen}
        actions={paletteActions}
        onClose={() => setCommandPaletteOpen(false)}
      />

      {playerOpen && engineRef.current && (
        <div className="fixed inset-0 z-50 bg-black">
          <GamePlayerShell
            engine={engineRef.current}
            projectName={activeProjectName}
            initialBackend={backend === '2d' ? '2d' : '3d'}
            initialLighting={lightingPreset}
            onExitToStudio={() => setPlayerOpen(false)}
          />
        </div>
      )}
    </div>
  );
};
