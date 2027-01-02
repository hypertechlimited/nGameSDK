/**
 * AlpenCore Game Engine — Public SDK Barrel Export.
 * Import the complete low-resource deterministic 2D/3D engine from one entry point.
 */
export { AlpenEngine } from './engineRuntime';
export type {
  EngineBodyData,
  EngineEvents,
  EngineLevelEntry,
  EngineMode,
  EnginePrefab,
  EngineProjectSnapshot,
  EngineSelfTestCheck,
  EngineSelfTestReport,
  EntityProfileEntry,
  SpawnOptions,
} from './engineRuntime';
export { ModelAssetLibrary } from './assetLibrary';
export type { ModelAssetMeta } from './assetLibrary';
export { loadRapier, RapierPhysicsBackend } from './rapierWorld';
export type { PhysicsBackendMode, Pose3D } from './rapierWorld';
export { EcsWorld } from './ecs';
export type {
  EntityComponents,
  EntityRecord,
  PhysicsComponent,
  RenderComponent,
  SerializedEcsScene,
  TransformComponent,
} from './ecs';
export { SceneGraph } from './sceneGraph';
export { SystemScheduler } from './scheduler';
export type { SystemDescriptor, SystemPhase, SystemRuntimeSummary } from './scheduler';
export { InputActionMap } from './input';
export type { ActionName, InputSnapshot } from './input';
export {
  createEntityFsm,
  stepEntityFsm,
  transitionFsm,
} from './stateMachine';
export type {
  EntityBehaviorState,
  EntityFsmState,
  FsmTransitionRecord,
} from './stateMachine';
export { ParticleSystem } from './particles';
export type { ParticleBurstOptions, ParticlePreset, ParticleRecord } from './particles';
export { JointSolver } from './joints';
export type { AddJointOptions, JointKind, JointRecord } from './joints';
export { AnimationSystem, buildPresetTrackData, sampleKeyframes } from './animation';
export type {
  AnimatableProperty,
  AnimationEase,
  AnimationPresetId,
  AnimationTrack,
  AnimationWrap,
  Keyframe,
} from './animation';
export { raycastBodies2D, TriggerSystem } from './triggers';
export type { RaycastHit2D, TriggerAction, TriggerHitEvent, TriggerZone } from './triggers';
export { CONSOLE_COMMAND_HINTS, executeEngineCommand } from './commandConsole';
export type { ConsoleEntry, ConsoleHostHooks, ConsoleResult } from './commandConsole';
export {
  AUTOSAVE_SLOT_ID,
  autosaveProject,
  deleteProjectSlot,
  hydrateProjectSlotsFromIdb,
  listProjectSlots,
  loadProjectSlot,
  saveProjectSlot,
} from './projectStore';
export type { SavedProjectSlot } from './projectStore';
export { SpatialHash2D } from './spatialHash';
export type { CollisionPair, SpatialBody } from './spatialHash';
export {
  combineMaterials,
  computeInvMass,
  getMaterial,
  isPhysicalMaterialId,
  PHYSICAL_MATERIAL_LIST,
  PHYSICAL_MATERIALS,
} from './materials';
export type { AudioFoleyProfile, PhysicalMaterial, PhysicalMaterialId } from './materials';
export {
  CameraShake,
  clamp,
  createSquashState,
  damp,
  dampAngle,
  HitStop,
  Spring1D,
  stepSquash,
  triggerSquash,
} from './kinematics';
export type { SquashState } from './kinematics';
export { FoleySynth } from './foleySynth';
export { EventBus } from './eventBus';
export { FixedTimestepLoop } from './timestep';
export { FrameProfiler } from './profiler';
export type {
  ExtendedProfilerSample,
  ProfilerHistoryPoint,
  ProfilerSnapshot,
} from './profiler';
export { RngStreams } from './rng';
export { RenderPipeline, selectTerrainLod } from './renderPipeline';
export {
  createAgentWorld,
  computeAgentWorldChecksum,
  executeAgentTool,
  getMcpManifestJson,
  MCP_TOOL_DEFINITIONS,
} from './agentTools';
export {
  ENGINE_COMPARISON,
  GOLDEN_TEMPLATES,
  ROADMAP_MILESTONES,
  SDK_SCHEMAS,
  validateEntityInput,
} from './schemas';
export { auditProceduralAsset, DEFAULT_HERO_BUDGET } from './assetAuditor';
export type { AssetAuditCheck, AssetAuditReport, AssetBudget } from './assetAuditor';
export { createDeterministicPbrPack } from './pbrTextures';
export { SoaPhysicsKernel } from './soaKernel';
export type { SoaKernelOptions, SoaStepStats } from './soaKernel';
export { AdaptiveDprController } from './adaptiveDpr';
export type { AdaptiveDprOptions } from './adaptiveDpr';
export { runEngineBenchmark } from './benchmark';
export type { BenchmarkKernelResult, EngineBenchmarkReport } from './benchmark';
export { SwarmRuntime } from './swarmRuntime';
export type { SwarmExecutionMode, SwarmSnapshot } from './swarmRuntime';
export { buildStandaloneGameHtml } from './htmlExporter';
export {
  DEFAULT_CAMERA_RIG,
  DEFAULT_GOAL_CONFIG,
  DEFAULT_HUD_CONFIG,
  formatRuleSummary,
  RuleSystem,
} from './rules';
export type {
  AddRuleInput,
  CameraRigConfig,
  EngineEventRecord,
  GameGoalConfig,
  GameHudConfig,
  GameRule,
  GoalStatus,
  RuleActionKind,
  RuleEventKind,
} from './rules';
export { loadStarterScene, STARTER_SCENES } from './starterScenes';
export type { StarterSceneId, StarterSceneMeta } from './starterScenes';
export { ReplayBuffer } from './replayBuffer';
export type { ReplayDiffResult, ReplayFrameEntry } from './replayBuffer';
export {
  buildShareableUrl,
  buildPlayableShareUrl,
  decodeProjectFromHash,
  decodeProjectFromHashAsync,
  encodeProjectToHash,
  encodeProjectToHashAsync,
} from './shareUrl';
export { applyAiScenePlan } from './aiScenePlan';
export { generateProceduralScenePlan } from './proceduralSceneGen';
export type {
  AiSceneEntitySpec,
  AiSceneJointSpec,
  AiScenePlan,
  AiSceneRuleSpec,
  AiSceneTriggerSpec,
} from './aiScenePlan';
export {
  GameBehaviour,
  GAME_BEHAVIOUR_DTS,
  SCRIPT_API_CONTRACT,
  SCRIPT_TEMPLATES,
  ScriptSystem,
  stripTypeScript,
  validateScriptDiagnostics,
} from './scripting';
export type {
  GameBehaviourConstructor,
  ScriptAsset,
  ScriptBinding,
  ScriptContextBundle,
  ScriptDiagnostic,
  ScriptEntityRef,
  ScriptInlineMarker,
  ScriptInputRef,
  ScriptRigidbodyRef,
  ScriptTemplateMeta,
  ScriptTimeRef,
  ScriptTransformRef,
  ScriptWorldRef,
} from './scripting';
export {
  compileVisualGraphToTs,
  createDefaultNodeParams,
  VISUAL_GRAPH_TEMPLATES,
  VISUAL_NODE_LIST,
  VISUAL_NODE_SPECS,
  VisualGraphSystem,
} from './visualGraph';
export type {
  CompiledVisualGraph,
  CompileVisualGraphOptions,
  VisualEdge,
  VisualEdgeBranch,
  VisualGraphTemplate,
  VisualNode,
  VisualNodeCategory,
  VisualNodeParamDef,
  VisualNodeSpec,
  VisualNodeType,
  VisualParamValue,
  VisualScriptGraph,
  VisualVariable,
} from './visualGraph';
export {
  createPerlin2D,
  DEFAULT_TERRAIN_CONFIG,
  PerlinTerrainSystem,
  samplePerlinFbm,
  sanitizeTerrainConfig,
} from './terrain';
export type {
  PlowResult,
  SerializedTerrain,
  SnowStats,
  TerrainConfig,
  TerrainRoadSample,
  TerrainRoadSampler,
} from './terrain';
export {
  DEFAULT_ALPINE_WAYPOINTS,
  DEFAULT_ROAD_CONFIG,
  sanitizeRoadConfig,
  SplineRoadSystem,
} from './splineRoad';
export type {
  DriftClearEvent,
  RoadConfig,
  RoadControlPoint,
  RoadSamplePoint,
  RoadSnowDrift,
  RoadStats,
  SerializedRoad,
} from './splineRoad';
