import type {
  AnimationTrack,
  CameraRigConfig,
  EngineBodyData,
  EngineEventRecord,
  EngineMode,
  EnginePrefab,
  EntityBehaviorState,
  EntityProfileEntry,
  FsmTransitionRecord,
  GameGoalConfig,
  GameHudConfig,
  GameRule,
  GoalStatus,
  JointRecord,
  ModelAssetMeta,
  PhysicalMaterialId,
  PhysicsBackendMode,
  ProfilerHistoryPoint,
  ProfilerSnapshot,
  RoadConfig,
  RoadStats,
  ScriptAsset,
  ScriptBinding,
  ScriptDiagnostic,
  SnowStats,
  SwarmExecutionMode,
  SystemRuntimeSummary,
  TerrainConfig,
  TriggerZone,
  VisualScriptGraph,
} from '../../engine';

export type BackendMode = '2d' | 'split' | '3d';
export type LeftTab = 'hierarchy' | 'prefabs';
export type InspectorTab = 'transform' | 'physics' | 'logic' | 'fx' | 'terrain';
export type DockTab = 'console' | 'graph' | 'scripts' | 'rules' | 'systems' | 'diagnostics' | 'json';
export type ShapeKind = EngineBodyData['shape'];

export interface HierarchyRow {
  id: number;
  name: string;
  tag: string;
  shape: ShapeKind;
  materialId: PhysicalMaterialId;
  color: string;
  depth: number;
  parentId: number | null;
  isStatic: boolean;
  fsmState: EntityBehaviorState;
}

export interface SelectedSnapshot {
  id: number;
  name: string;
  tag: string;
  shape: ShapeKind;
  materialId: PhysicalMaterialId;
  color: string;
  isStatic: boolean;
  parentId: number | null;
  localX: number;
  localY: number;
  localZ: number;
  localRotY: number;
  worldX: number;
  worldY: number;
  worldRotY: number;
  vx: number;
  vy: number;
  radius: number;
  fsmState: EntityBehaviorState;
  ticksInState: number;
  cooldownTicks: number;
  patrolDir: 1 | -1;
  modelAssetId?: string;
}

export interface EngineUiSnapshot {
  mode: EngineMode;
  tick: number;
  checksum: string;
  entityCount: number;
  particleCount: number;
  lastCollisions: number;
  totalCollisions: number;
  gravity: number;
  canUndo: boolean;
  canRedo: boolean;
  rows: HierarchyRow[];
  selected: SelectedSnapshot | null;
  systems: SystemRuntimeSummary[];
  transitions: FsmTransitionRecord[];
  joints: JointRecord[];
  animations: AnimationTrack[];
  triggers: TriggerZone[];
  prefabs: EnginePrefab[];
  fpsEstimate: number;
  avgFrameMs: number;
  p95FrameMs: number;
  avgSimMs: number;
  avgRenderMs: number;
  drawCalls: number;
  triangles: number;
  activeDpr: number;
  swarmActive: boolean;
  swarmCount: number;
  swarmMode: SwarmExecutionMode;
  swarmSimMs: number;
  swarmCollisions: number;
  swarmMemoryBytes: number;
  swarmChecksum: string;
  rules: GameRule[];
  goalConfig: GameGoalConfig;
  hudConfig: GameHudConfig;
  cameraRig: CameraRigConfig;
  levels: Array<{ id: string; name: string }>;
  activeLevelIndex: number;
  score: number;
  goalStatus: GoalStatus;
  goalElapsedSec: number;
  eventFeed: EngineEventRecord[];
  profilerSnap: ProfilerSnapshot;
  profilerHistory: ProfilerHistoryPoint[];
  entityHeat: Array<{ id: number; name: string; speed: number }>;
  replayRecording: boolean;
  replayCount: number;
  scripts: ScriptAsset[];
  scriptBindings: ScriptBinding[];
  scriptDiagnostics: ScriptDiagnostic[];
  visualGraphs: VisualScriptGraph[];
  physicsBackend: PhysicsBackendMode;
  modelAssets: ModelAssetMeta[];
  entityProfiles: EntityProfileEntry[];
  pulsedNodeIds: string[];
  terrainConfig: TerrainConfig;
  snowStats: SnowStats;
  roadConfig: RoadConfig;
  roadStats: RoadStats;
}
