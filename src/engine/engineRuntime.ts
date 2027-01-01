/**
 * AlpenEngine — Unified Headless Game Engine Runtime Facade.
 * Orchestrates ECS, SceneGraph, SystemScheduler, InputActionMap, SpatialHash2D,
 * Physical/Acoustic Materials, Kinematics, FSM Logic, ParticleSystem, JointSolver,
 * AnimationSystem, TriggerSystem, Edit/Play Snapshot Restore, Undo/Redo, Prefabs,
 * and Foley Audio across Canvas2D and Three.js backends.
 */
import {
  AnimationSystem,
  type AnimationPresetId,
  type AnimationTrack,
} from './animation';
import { ModelAssetLibrary } from './assetLibrary';
import { EcsWorld, type SerializedEcsScene } from './ecs';
import { EventBus } from './eventBus';
import { FoleySynth } from './foleySynth';
import { InputActionMap } from './input';
import { JointSolver, type JointKind, type JointRecord } from './joints';
import {
  CameraShake,
  createSquashState,
  HitStop,
  stepSquash,
  triggerSquash,
  type SquashState,
} from './kinematics';
import {
  computeInvMass,
  getMaterial,
  isPhysicalMaterialId,
  type PhysicalMaterialId,
} from './materials';
import { ParticleSystem, type ParticlePreset } from './particles';
import { FrameProfiler } from './profiler';
import { ReplayBuffer } from './replayBuffer';
import { RngStreams } from './rng';
import {
  DEFAULT_CAMERA_RIG,
  DEFAULT_GOAL_CONFIG,
  DEFAULT_HUD_CONFIG,
  RuleSystem,
  type CameraRigConfig,
  type EngineEventRecord,
  type GameGoalConfig,
  type GameHudConfig,
  type GameRule,
  type GoalStatus,
} from './rules';
import { RapierPhysicsBackend, type PhysicsBackendMode } from './rapierWorld';
import { SceneGraph } from './sceneGraph';
import { SystemScheduler, type SystemRuntimeSummary } from './scheduler';
import {
  ScriptSystem,
  type ScriptAsset,
  type ScriptBinding,
  type ScriptContextBundle,
  type ScriptEntityRef,
} from './scripting';
import { SpatialHash2D, type SpatialBody } from './spatialHash';
import {
  createEntityFsm,
  stepEntityFsm,
  transitionFsm,
  type EntityBehaviorState,
  type EntityFsmState,
  type FsmTransitionRecord,
} from './stateMachine';
import { FixedTimestepLoop } from './timestep';
import {
  raycastBodies2D,
  TriggerSystem,
  type RaycastHit2D,
  type TriggerAction,
  type TriggerHitEvent,
  type TriggerZone,
} from './triggers';
import { VisualGraphSystem, type VisualScriptGraph } from './visualGraph';
import {
  PerlinTerrainSystem,
  type SerializedTerrain,
  type TerrainConfig,
} from './terrain';
import {
  SplineRoadSystem,
  type RoadConfig,
  type SerializedRoad,
} from './splineRoad';

export type EngineMode = 'edit' | 'play';

export interface EngineBodyData extends SpatialBody {
  name: string;
  materialId: PhysicalMaterialId;
  color: string;
  z?: number;
  vz?: number;
  angle: number;
  angularVel: number;
  squash: SquashState;
  fsm: EntityFsmState;
  heavyImpactThisTick: boolean;
  shape: 'sphere' | 'box' | 'capsule';
  isStatic: boolean;
  modelAssetId?: string;
}

export interface EntityProfileEntry {
  id: number;
  name: string;
  scriptMs: number;
  physicsMs: number;
  totalMs: number;
  errors: number;
  scripts: number;
}

export interface EnginePrefab {
  id: string;
  name: string;
  tag: string;
  materialId: PhysicalMaterialId;
  shape: 'sphere' | 'box' | 'capsule';
  radius: number;
  isStatic: boolean;
  behavior: EntityBehaviorState;
  animPreset?: AnimationPresetId;
}

export type EngineEvents = {
  'entity:spawned': { id: number; name: string; materialId: PhysicalMaterialId };
  'entity:removed': { id: number };
  'physics:collision': { aId: number; bId: number; impactSpeed: number; materialId: PhysicalMaterialId };
  'fsm:transition': FsmTransitionRecord;
  'trigger:event': TriggerHitEvent;
  'mode:changed': { mode: EngineMode };
};

export interface EngineLevelEntry {
  id: string;
  name: string;
  snapshot: EngineProjectSnapshot;
}

export interface EngineProjectSnapshot {
  version: 1 | 2;
  engine: 'alpencore-engine';
  seed: number;
  tick: number;
  gravity: number;
  lightingPreset?: 'studio' | 'sunset' | 'arctic' | 'wireframe';
  scene: SerializedEcsScene;
  hierarchy: Array<{ id: number; parentId: number | null }>;
  behaviors: Array<{ id: number; state: EntityBehaviorState; patrolDir: 1 | -1; angularVel?: number }>;
  joints?: JointRecord[];
  animations?: AnimationTrack[];
  triggers?: TriggerZone[];
  rules?: GameRule[];
  goal?: GameGoalConfig;
  hud?: GameHudConfig;
  cameraRig?: CameraRigConfig;
  levels?: EngineLevelEntry[];
  activeLevelIndex?: number;
  prefabs?: EnginePrefab[];
  scripts?: { assets: ScriptAsset[]; bindings: ScriptBinding[] };
  visualGraphs?: VisualScriptGraph[];
  physicsBackend?: PhysicsBackendMode;
  terrain?: SerializedTerrain;
  road?: SerializedRoad;
}

export interface EngineSelfTestCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface EngineSelfTestReport {
  checksum: string;
  passedCount: number;
  totalCount: number;
  durationMs: number;
  checks: EngineSelfTestCheck[];
}

export interface SpawnOptions {
  name?: string;
  tag?: string;
  materialId?: PhysicalMaterialId;
  shape?: 'sphere' | 'box' | 'capsule';
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  radius?: number;
  isStatic?: boolean;
  parentId?: number | null;
  behavior?: EntityBehaviorState;
  animPreset?: AnimationPresetId;
  modelAssetId?: string;
}

const MAX_UNDO = 40;

const STARTER_PREFABS: EnginePrefab[] = [
  {
    id: 'prefab_bouncer',
    name: 'Rubber Bouncer',
    tag: 'disc',
    materialId: 'rubber',
    shape: 'sphere',
    radius: 0.42,
    isStatic: false,
    behavior: 'active',
  },
  {
    id: 'prefab_steel_pillar',
    name: 'Steel Bumper',
    tag: 'landmark',
    materialId: 'metal',
    shape: 'box',
    radius: 0.5,
    isStatic: true,
    behavior: 'idle',
  },
  {
    id: 'prefab_pulse_drone',
    name: 'Pulse Floater',
    tag: 'prop',
    materialId: 'energy',
    shape: 'capsule',
    radius: 0.36,
    isStatic: true,
    behavior: 'idle',
    animPreset: 'bob',
  },
  {
    id: 'prefab_snow_crate',
    name: 'Snow Crate',
    tag: 'prop',
    materialId: 'snow',
    shape: 'box',
    radius: 0.44,
    isStatic: false,
    behavior: 'idle',
  },
];

function hashNum(h: number, value: number): number {
  const s = Math.round((Number.isFinite(value) ? value : 0) * 100);
  h ^= s & 0xff;
  h = Math.imul(h, 0x01000193);
  h ^= (s >>> 8) & 0xff;
  h = Math.imul(h, 0x01000193);
  return h >>> 0;
}

function deepCloneSnapshot(snap: EngineProjectSnapshot): EngineProjectSnapshot {
  return JSON.parse(JSON.stringify(snap)) as EngineProjectSnapshot;
}

export class AlpenEngine {
  readonly ecs = new EcsWorld();
  readonly sceneGraph = new SceneGraph();
  readonly scheduler = new SystemScheduler<AlpenEngine>();
  readonly input = new InputActionMap();
  readonly spatial = new SpatialHash2D<EngineBodyData>(2.4);
  readonly bus = new EventBus<EngineEvents>();
  readonly loop = new FixedTimestepLoop({ tickRate: 60, maxFrameDt: 0.08, maxSubSteps: 4 });
  readonly profiler = new FrameProfiler(60);
  readonly shake = new CameraShake(0.35, 3.2);
  readonly hitStop = new HitStop();
  readonly foley = new FoleySynth();
  readonly particles = new ParticleSystem(320);
  readonly joints = new JointSolver();
  readonly animations = new AnimationSystem();
  readonly triggers = new TriggerSystem();
  readonly rules = new RuleSystem();
  readonly scripts = new ScriptSystem();
  readonly visualGraphs = new VisualGraphSystem();
  readonly modelAssets = new ModelAssetLibrary();
  readonly rapier = new RapierPhysicsBackend();
  readonly terrain = new PerlinTerrainSystem();
  readonly road = new SplineRoadSystem();
  readonly replay = new ReplayBuffer(120, 3);
  physicsBackend: PhysicsBackendMode = '2d';
  /** Maps visual graph nodeId -> last pulse timestamp (ms) for live Play-mode highlighting. */
  readonly activeNodePulses = new Map<string, number>();
  private lastInputState = {
    moveX: 0,
    moveY: 0,
    primaryPressed: false,
    primaryHeld: false,
    secondaryHeld: false,
  };
  private currentTickDt = 1 / 60;

  rng: RngStreams;
  readonly bodies = new Map<number, EngineBodyData>();
  readonly transitionLog: FsmTransitionRecord[] = [];
  readonly triggerLog: TriggerHitEvent[] = [];
  readonly eventFeed: EngineEventRecord[] = [];
  private nextEventId = 1;
  prefabs: EnginePrefab[] = STARTER_PREFABS.map((p) => ({ ...p }));

  mode: EngineMode = 'edit';
  private playEntrySnapshot: EngineProjectSnapshot | null = null;
  private undoStack: EngineProjectSnapshot[] = [];
  private redoStack: EngineProjectSnapshot[] = [];

  seed: number;
  tick = 0;
  gravity = 9.8; // meters / sec^2 in canonical world space
  lightingPreset: 'studio' | 'sunset' | 'arctic' | 'wireframe' = 'studio';
  goalConfig: GameGoalConfig = { ...DEFAULT_GOAL_CONFIG };
  hudConfig: GameHudConfig = { ...DEFAULT_HUD_CONFIG };
  cameraRig: CameraRigConfig = { ...DEFAULT_CAMERA_RIG };
  levels: EngineLevelEntry[] = [];
  activeLevelIndex = 0;
  score = 0;
  goalStatus: GoalStatus = 'playing';
  goalElapsedSec = 0;
  replayRecording = false;
  readonly worldBounds = { minX: -5.5, maxX: 5.5, minY: 0, maxY: 6.2 };
  lastCollisions = 0;
  totalCollisions = 0;
  audioEnabled = true;
  lastSimMs = 0;
  lastPhysicsMs = 0;
  lastRenderMs = 0;
  lastDrawCalls = 0;
  lastTriangles = 0;
  activeDpr = 1;

  lastRaycast: {
    ox: number;
    oy: number;
    dirX: number;
    dirY: number;
    maxDist: number;
    hit: RaycastHit2D | null;
  } | null = null;

  constructor(seed = 2048, populateDefaultScene = true) {
    this.seed = seed;
    this.rng = new RngStreams(seed);
    this.registerCoreSystems();
    if (populateDefaultScene) {
      this.loadDefaultScene();
    }
  }

  private registerCoreSystems(): void {
    this.scheduler.clear();

    // Phase 0: Input Sampling
    this.scheduler.register({
      id: 'core.input',
      label: 'Input Action Map',
      phase: 'input',
      execute: (eng) => {
        const snap = eng.input.sampleTick();
        eng.lastInputState = {
          moveX: snap.moveX,
          moveY: snap.moveY,
          primaryPressed: snap.actions.primary.justPressed,
          primaryHeld: snap.actions.primary.held,
          secondaryHeld: snap.actions.secondary.held,
        };
        if (Math.abs(snap.moveX) > 0 || Math.abs(snap.moveY) > 0) {
          const plow = Array.from(eng.bodies.values()).find(
            (b) => !b.isStatic && b.tag === 'plow' && eng.sceneGraph.getParent(b.id) === null
          );
          if (plow && (eng.terrain.config.enabled || eng.road.config.enabled)) {
            const driveAcc = snap.actions.primary.held ? 0.85 : 0.56;
            plow.vx = (plow.vx ?? 0) + snap.moveX * driveAcc;
            plow.vz = (plow.vz ?? 0) - snap.moveY * driveAcc;
            if (Math.hypot(snap.moveX, snap.moveY) > 0.05) {
              plow.angle = Math.atan2(snap.moveX, -snap.moveY);
            }
          } else {
            for (const b of eng.bodies.values()) {
              if (!b.isStatic && eng.sceneGraph.getParent(b.id) === null) {
                b.vx = (b.vx ?? 0) + snap.moveX * 0.42;
                b.vy = (b.vy ?? 0) - snap.moveY * 0.42;
                break;
              }
            }
          }
        }
        if (snap.actions.primary.justPressed) {
          const matched = eng.rules.match('key_space', eng.tick, 0);
          for (let i = 0; i < matched.length; i++) {
            eng.executeRuleAction(matched[i]);
          }
        }
      },
    });

    // Phase 1a: TypeScript GameBehaviour Scripts (Unity MonoBehaviour-style)
    this.scheduler.register({
      id: 'core.scripts',
      label: 'TypeScript Behaviours',
      phase: 'logic',
      after: ['core.input'],
      execute: (eng, dt) => {
        eng.currentTickDt = dt;
        if (eng.mode === 'play') {
          eng.scripts.stepFixed(dt, (id) => eng.buildScriptContext(id));
        }
      },
    });

    // Phase 1b: Logic (FSM + Keyframe Animation tracks)
    this.scheduler.register({
      id: 'core.logic',
      label: 'Entity FSM Logic',
      phase: 'logic',
      after: ['core.scripts'],
      execute: (eng, dt) => {
        for (const b of eng.bodies.values()) {
          if (eng.sceneGraph.getParent(b.id) !== null) continue;
          const speed = Math.hypot(b.vx ?? 0, b.vy ?? 0);
          const prevLogLen = eng.transitionLog.length;
          stepEntityFsm(b.id, b.fsm, eng.tick, speed * 55, b.heavyImpactThisTick, eng.transitionLog);
          b.heavyImpactThisTick = false;
          if (eng.transitionLog.length > prevLogLen) {
            eng.bus.emit('fsm:transition', eng.transitionLog[0]);
          }
          if (!b.isStatic && b.fsm.state === 'patrol' && b.y <= b.radius + 0.15) {
            b.vx = (b.vx ?? 0) + b.fsm.patrolDir * 1.15 * dt;
          }
        }
      },
    });

    this.scheduler.register({
      id: 'core.animation',
      label: 'Keyframe Animation',
      phase: 'logic',
      after: ['core.logic'],
      execute: (eng) => {
        eng.animations.step(eng.bodies);
      },
    });

    // Phase 2: Physics, Canonical Spatial Hash Collisions, Joints & Triggers
    this.scheduler.register({
      id: 'core.physics',
      label: 'Physics & SpatialHash',
      phase: 'physics',
      after: ['core.animation'],
      execute: (eng, dt) => {
        const handleCollisionPair = (
          a: EngineBodyData,
          b: EngineBodyData,
          impactSpeed: number,
          nx = 1,
          ny = 0
        ) => {
          if (impactSpeed <= 0.9) return;
          const ang = Math.atan2(ny, nx);
          const sq = Math.min(0.32, impactSpeed / 12);
          triggerSquash(a.squash, sq, ang);
          triggerSquash(b.squash, sq, ang);
          a.heavyImpactThisTick = impactSpeed > 2.2;
          b.heavyImpactThisTick = impactSpeed > 2.2;
          if (impactSpeed > 2.2) {
            eng.particles.emitBurst(eng.rng.stream('fx'), {
              x: (a.x + b.x) * 0.5,
              y: (a.y + b.y) * 0.5,
              count: 6,
              preset: a.materialId === 'energy' || b.materialId === 'energy' ? 'energy' : 'spark',
            });
          }
          if (eng.audioEnabled) {
            eng.foley.playImpact(a.materialId, Math.min(1, impactSpeed / 9));
          }
          eng.bus.emit('physics:collision', {
            aId: a.id,
            bId: b.id,
            impactSpeed,
            materialId: a.materialId,
          });
          if (eng.mode === 'play') {
            const refB = eng.makeScriptEntityRef(b);
            const refA = eng.makeScriptEntityRef(a);
            eng.scripts.notifyCollision(a.id, refB, impactSpeed, (id) =>
              eng.buildScriptContext(id)
            );
            eng.scripts.notifyCollision(b.id, refA, impactSpeed, (id) =>
              eng.buildScriptContext(id)
            );
          }
          if (impactSpeed > 1.8) {
            eng.pushEvent('collision', `${a.name} ↔ ${b.name} (${impactSpeed.toFixed(1)} m/s)`, a.id);
            const matched = eng.rules.match('collision_heavy', eng.tick, a.id);
            const matchedB = eng.rules.match('collision_heavy', eng.tick, b.id);
            for (let r = 0; r < matched.length; r++) eng.executeRuleAction(matched[r], a.id);
            for (let r = 0; r < matchedB.length; r++) {
              if (matchedB[r].filterId > 0) eng.executeRuleAction(matchedB[r], b.id);
            }
          }
        };

        if (eng.physicsBackend === 'rapier3d' && eng.rapier.ready) {
          eng.rapier.setGravity(eng.gravity);
          if (eng.joints.list().length > 0) {
            eng.joints.solve(eng.bodies, dt);
            eng.rapier.pushVelocitiesToBodies(eng.bodies);
          }
          const rapierHits = eng.rapier.step(dt, eng.bodies, (id) => eng.sceneGraph.getParent(id));
          eng.lastCollisions = rapierHits.length;
          eng.totalCollisions += rapierHits.length;
          for (let i = 0; i < rapierHits.length; i++) {
            const h = rapierHits[i];
            const a = eng.bodies.get(h.aId);
            const b = eng.bodies.get(h.bId);
            if (a && b) {
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const d = Math.hypot(dx, dy) || 1;
              handleCollisionPair(a, b, h.impactSpeed, dx / d, dy / d);
            }
          }
          return;
        }
        eng.spatial.clear();
        const { minX, maxX, minY, maxY } = eng.worldBounds;
        const terrainActive = eng.terrain.config.enabled;
        const halfD = terrainActive ? eng.terrain.config.depth * 0.5 : 5.5;
        if (terrainActive && eng.terrain.config.snowfallRate > 0) {
          eng.terrain.applySnowfall(dt);
        }

        const sortedIds = Array.from(eng.bodies.keys()).sort((a, b) => a - b);
        for (let i = 0; i < sortedIds.length; i++) {
          const b = eng.bodies.get(sortedIds[i])!;
          if (eng.sceneGraph.getParent(b.id) !== null) continue;

          if (!b.isStatic) {
            const mat = getMaterial(b.materialId);
            const drag = Math.exp(-mat.linearDrag * dt);
            b.vy = (b.vy ?? 0) - eng.gravity * dt;
            b.vx = (b.vx ?? 0) * drag;
            b.vy = (b.vy ?? 0) * drag;
            b.vz = (b.vz ?? 0) * drag;
            b.x += (b.vx ?? 0) * dt;
            b.y += (b.vy ?? 0) * dt;
            if (terrainActive || eng.road.config.enabled || b.tag === 'plow') {
              b.z = Math.max(-halfD + b.radius, Math.min(halfD - b.radius, (b.z ?? 0) + (b.vz ?? 0) * dt));
            }
            if (b.tag !== 'plow') {
              b.angle += b.angularVel * dt;
              b.angularVel *= Math.exp(-1.1 * dt);
            }

            const bz = b.z ?? 0;
            const groundY = terrainActive ? eng.terrain.sampleSurfaceHeight(b.x, bz) : minY;
            const floorHit = b.y - b.radius <= groundY + 0.01;
            if (floorHit) {
              const impact = Math.abs(b.vy ?? 0);
              b.y = groundY + b.radius;
              if (b.vy !== undefined && b.vy < 0) {
                b.vy = b.tag === 'plow' ? 0 : impact * mat.restitution;
              }
              const groundFriction = b.tag === 'plow' ? 0.05 : mat.friction * 0.14;
              b.vx = (b.vx ?? 0) * (1 - groundFriction);
              if (b.vz !== undefined) b.vz *= 1 - groundFriction;

              if (terrainActive) {
                const nrm = eng.terrain.sampleNormal(b.x, bz);
                // Slope gravity slide
                if (b.tag !== 'plow') {
                  b.vx = (b.vx ?? 0) + nrm.nx * eng.gravity * dt * 0.65;
                  b.vz = (b.vz ?? 0) + nrm.nz * eng.gravity * dt * 0.65;
                }
                const snowDepth = eng.terrain.sampleSnowDepth(b.x, bz);
                const planSpeed = Math.hypot(b.vx ?? 0, b.vz ?? 0);
                // Snow drag & plowing mechanics
                if (snowDepth > 0.02 && planSpeed > 0.12) {
                  const isPlow = b.tag === 'plow' || b.tag === 'vehicle';
                  const snowResist = Math.exp(-snowDepth * (isPlow ? 0.9 : 3.2) * dt);
                  b.vx = (b.vx ?? 0) * snowResist;
                  b.vz = (b.vz ?? 0) * snowResist;
                  if (isPlow) {
                    const plowRes = eng.terrain.plowSnow(
                      b.x,
                      bz,
                      b.vx ?? 0,
                      b.vz ?? 0,
                      b.radius * 1.45,
                      0.92
                    );
                    if (plowRes.clearedAmount > 0.03) {
                      if (eng.tick % 4 === 0) {
                        eng.particles.emitBurst(eng.rng.stream('fx'), {
                          x: b.x,
                          y: groundY + 0.18,
                          z: bz,
                          count: Math.min(6, Math.max(2, Math.round(plowRes.clearedAmount * 3))),
                          preset: 'snow',
                        });
                      }
                      if (eng.mode === 'play') {
                        eng.score += Math.max(0, Math.round(plowRes.clearedAmount * 2));
                      }
                    }
                  }
                }
                if (eng.road.config.enabled && (b.tag === 'plow' || b.tag === 'vehicle') && planSpeed > 0.12) {
                  const driftHits = eng.road.plowDrifts(b.x, bz, planSpeed, b.radius * 1.35);
                  for (let dIdx = 0; dIdx < driftHits.length; dIdx++) {
                    const dh = driftHits[dIdx];
                    const slow = 1 - dh.resistance * 0.28;
                    b.vx = (b.vx ?? 0) * slow;
                    b.vz = (b.vz ?? 0) * slow;
                    if (dh.newlyCleared) {
                      if (eng.mode === 'play') eng.score += 20;
                      eng.particles.emitBurst(eng.rng.stream('fx'), {
                        x: dh.x,
                        y: dh.y + 0.25,
                        z: dh.z,
                        count: 14,
                        preset: 'snow',
                      });
                      if (eng.audioEnabled) eng.foley.playImpact('snow', 0.8);
                      eng.pushEvent('rule', `Cleared snow drift #${dh.driftId} (+20 pts)`, b.id);
                    }
                  }
                }
              }

              if (b.tag !== 'plow') {
                b.angularVel = -(b.vx ?? 0) / Math.max(0.25, b.radius);
              }
              if (impact > 1.25) {
                triggerSquash(b.squash, Math.min(0.35, impact / 12), Math.PI / 2);
                b.heavyImpactThisTick = impact > 2.4;
                if (impact > 2.8) {
                  eng.particles.emitBurst(eng.rng.stream('fx'), {
                    x: b.x,
                    y: groundY + 0.05,
                    z: bz,
                    count: Math.min(10, Math.round(impact)),
                    preset: mat.id === 'snow' ? 'snow' : mat.id === 'metal' ? 'spark' : 'dust',
                  });
                }
                if (impact > 4.2) eng.addCameraTrauma(Math.min(0.45, (impact - 3.6) * 0.1));
                if (eng.audioEnabled) {
                  eng.foley.playImpact(b.materialId, Math.min(1, impact / 10));
                }
              }
            } else if (b.y + b.radius > maxY) {
              const impact = Math.abs(b.vy ?? 0);
              b.y = maxY - b.radius;
              b.vy = -impact * mat.restitution;
            }

            if (b.x - b.radius < minX) {
              const impact = Math.abs(b.vx ?? 0);
              b.x = minX + b.radius;
              b.vx = impact * mat.restitution;
              if (impact > 1.2) {
                triggerSquash(b.squash, Math.min(0.28, impact / 12), 0);
                if (eng.audioEnabled) eng.foley.playImpact(b.materialId, Math.min(0.8, impact / 10));
              }
            } else if (b.x + b.radius > maxX) {
              const impact = Math.abs(b.vx ?? 0);
              b.x = maxX - b.radius;
              b.vx = -impact * mat.restitution;
              if (impact > 1.2) {
                triggerSquash(b.squash, Math.min(0.28, impact / 12), Math.PI);
                if (eng.audioEnabled) eng.foley.playImpact(b.materialId, Math.min(0.8, impact / 10));
              }
            }
          }

          eng.spatial.insert(b);
        }

        // Solve spring & distance joints deterministically
        eng.joints.solve(eng.bodies, dt);

        const hits = eng.spatial.resolveAllPairs();
        eng.lastCollisions = hits.length;
        eng.totalCollisions += hits.length;

        for (let i = 0; i < hits.length; i++) {
          const hit = hits[i];
          const a = hit.a as EngineBodyData;
          const b = hit.b as EngineBodyData;
          handleCollisionPair(a, b, hit.impactSpeed, hit.nx, hit.ny);
        }
      },
    });

    this.scheduler.register({
      id: 'core.triggers',
      label: 'Trigger Zones',
      phase: 'physics',
      after: ['core.physics'],
      execute: (eng) => {
        const worldPos = new Map<number, { x: number; y: number }>();
        for (const id of eng.bodies.keys()) {
          const wt = eng.sceneGraph.computeWorldTransform(eng.ecs, id);
          worldPos.set(id, { x: wt.x, y: wt.y });
        }
        const events = eng.triggers.step(eng.tick, eng.bodies.values(), worldPos);
        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          eng.triggerLog.unshift(ev);
          if (eng.triggerLog.length > 24) eng.triggerLog.pop();
          eng.bus.emit('trigger:event', ev);
          if (ev.phase === 'enter') {
            eng.pushEvent('trigger', `Entered ${ev.zoneLabel} (#${ev.entityId})`, ev.entityId);
            if (eng.mode === 'play') {
              eng.scripts.notifyTriggerEnter(ev.entityId, ev.zoneLabel, ev.zoneId, (id) =>
                eng.buildScriptContext(id)
              );
            }
            const matchedRules = eng.rules.match('trigger_enter', eng.tick, ev.zoneId);
            for (let r = 0; r < matchedRules.length; r++) {
              eng.executeRuleAction(matchedRules[r], ev.entityId);
            }
            const target = eng.bodies.get(ev.entityId);
            if (!target) continue;
            if (ev.action === 'impulse_up' && !target.isStatic) {
              target.vy = Math.max(target.vy ?? 0, 5.4);
              eng.particles.emitBurst(eng.rng.stream('fx'), {
                x: target.x,
                y: target.y,
                count: 10,
                preset: 'energy',
              });
              if (eng.audioEnabled) eng.foley.playImpact('energy', 0.65);
            } else if (ev.action === 'emit_burst') {
              eng.particles.emitBurst(eng.rng.stream('fx'), {
                x: target.x,
                y: target.y,
                count: 16,
                preset: 'burst',
              });
            }
          }
        }
        const intervalRules = eng.rules.match('tick_interval', eng.tick, 0);
        for (let r = 0; r < intervalRules.length; r++) {
          eng.executeRuleAction(intervalRules[r]);
        }
      },
    });

    // Phase 3: Kinematics & Particle VFX
    this.scheduler.register({
      id: 'core.kinematics',
      label: 'Springs, Squash & VFX',
      phase: 'kinematics',
      after: ['core.triggers'],
      execute: (eng, dt) => {
        eng.shake.maxOffsetPx = 0.35 * Math.max(0.1, eng.cameraRig.shakeIntensity);
        eng.shake.decayPerSec = Math.max(0.5, eng.cameraRig.shakeDecay);
        eng.shake.step(dt);
        eng.particles.step(dt, eng.gravity, eng.worldBounds.minY);
        for (const b of eng.bodies.values()) {
          stepSquash(b.squash, dt);
        }
      },
    });

    // Phase 5: Sync ECS Transform Records
    this.scheduler.register({
      id: 'core.sync',
      label: 'ECS & SceneGraph Sync',
      phase: 'sync',
      after: ['core.kinematics'],
      execute: (eng) => {
        const flat = eng.sceneGraph.flatten();
        for (let i = 0; i < flat.length; i++) {
          const b = eng.bodies.get(flat[i].id);
          if (!b) continue;
          eng.ecs.setComponent(b.id, 'transform', {
            x: b.x,
            y: b.y,
            z: b.z ?? 0,
            rotY: b.angle,
            scale: 1,
          });
          eng.ecs.setComponent(b.id, 'physics', {
            vx: b.vx ?? 0,
            vy: b.vy ?? 0,
            vz: b.vz ?? 0,
            radius: b.radius,
            invMass: b.invMass ?? 0,
            restitution: b.restitution ?? 0.5,
          });
        }
      },
    });
  }

  // ---- Edit vs Play Mode & Undo/Redo ----

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoDepth(): number {
    return this.undoStack.length;
  }

  get redoDepth(): number {
    return this.redoStack.length;
  }

  pushUndoSnapshot(): void {
    const snap = deepCloneSnapshot(this.exportProject());
    const top = this.undoStack[this.undoStack.length - 1];
    if (top) {
      const topNorm = { ...top, scene: { ...top.scene, exportedAt: '' } };
      const snapNorm = { ...snap, scene: { ...snap.scene, exportedAt: '' } };
      if (JSON.stringify(topNorm) === JSON.stringify(snapNorm)) {
        return;
      }
    }
    this.undoStack.push(snap);
    if (this.undoStack.length > MAX_UNDO) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
  }

  undo(): boolean {
    if (this.undoStack.length === 0) return false;
    const current = deepCloneSnapshot(this.exportProject());
    const prev = this.undoStack.pop()!;
    this.redoStack.push(current);
    this.importProject(prev);
    return true;
  }

  redo(): boolean {
    if (this.redoStack.length === 0) return false;
    const current = deepCloneSnapshot(this.exportProject());
    const next = this.redoStack.pop()!;
    this.undoStack.push(current);
    this.importProject(next);
    return true;
  }

  async enableRapier3D(): Promise<{ ok: boolean; error?: string }> {
    try {
      await this.rapier.init(this.gravity, this.bodies.values(), this.worldBounds);
      this.physicsBackend = 'rapier3d';
      return { ok: true };
    } catch (err) {
      this.physicsBackend = '2d';
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  setPhysicsBackend(mode: PhysicsBackendMode): void {
    this.physicsBackend = mode;
    if (mode === '2d') {
      this.rapier.dispose();
    }
  }

  setEntityModel(id: number, assetId: string | undefined): void {
    const b = this.bodies.get(id);
    if (!b) return;
    b.modelAssetId = assetId;
    this.ecs.setComponent(id, 'meta', {
      material: b.materialId,
      shape: b.shape,
      isStatic: b.isStatic,
      ...(assetId ? { modelAssetId: assetId } : {}),
    });
  }

  getEntityProfiles(): EntityProfileEntry[] {
    const timings = this.scripts.getEntityTimings();
    const dynCount = Math.max(1, Array.from(this.bodies.values()).filter((b) => !b.isStatic).length);
    const estPhysPerDyn = this.lastPhysicsMs / dynCount;
    const out: EntityProfileEntry[] = [];
    for (const b of this.bodies.values()) {
      const st = timings.get(b.id);
      const scriptMs = st?.scriptMs ?? 0;
      const physicsMs = b.isStatic ? 0 : estPhysPerDyn;
      const totalMs = scriptMs + physicsMs;
      if (totalMs > 0.0005 || (st?.scripts ?? 0) > 0 || !b.isStatic) {
        out.push({
          id: b.id,
          name: b.name,
          scriptMs: Number(scriptMs.toFixed(3)),
          physicsMs: Number(physicsMs.toFixed(3)),
          totalMs: Number(totalMs.toFixed(3)),
          errors: st?.errors ?? 0,
          scripts: st?.scripts ?? 0,
        });
      }
    }
    out.sort((a, b) => b.totalMs - a.totalMs);
    return out;
  }

  getActivePulsedNodes(windowMs = 650): string[] {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const active: string[] = [];
    for (const [nodeId, ts] of this.activeNodePulses.entries()) {
      if (now - ts <= windowMs) active.push(nodeId);
      else this.activeNodePulses.delete(nodeId);
    }
    return active;
  }

  enterPlayMode(): void {
    if (this.mode === 'play') return;
    this.playEntrySnapshot = deepCloneSnapshot(this.exportProject());
    this.score = 0;
    this.goalElapsedSec = 0;
    this.goalStatus = 'playing';
    this.activeNodePulses.clear();
    if (this.physicsBackend === 'rapier3d' && this.rapier.ready) {
      for (const b of this.bodies.values()) this.rapier.syncEntity(b);
    }
    this.mode = 'play';
    this.bus.emit('mode:changed', { mode: 'play' });
  }

  stopPlayMode(): void {
    this.scripts.resetRuntimeInstances();
    this.activeNodePulses.clear();
    if (this.playEntrySnapshot) {
      const snap = this.playEntrySnapshot;
      this.playEntrySnapshot = null;
      this.importProject(snap);
      this.particles.clear();
      this.triggerLog.length = 0;
      this.transitionLog.length = 0;
      this.eventFeed.length = 0;
    }
    if (this.physicsBackend === 'rapier3d' && this.rapier.ready) {
      for (const b of this.bodies.values()) this.rapier.syncEntity(b);
    }
    this.score = 0;
    this.goalElapsedSec = 0;
    this.goalStatus = 'playing';
    this.mode = 'edit';
    this.bus.emit('mode:changed', { mode: 'edit' });
  }

  makeScriptEntityRef(b: EngineBodyData): ScriptEntityRef {
    const engine = this;
    return {
      get id() {
        return b.id;
      },
      get name() {
        return b.name;
      },
      get tag() {
        return b.tag ?? 'prop';
      },
      get materialId() {
        return b.materialId;
      },
      transform: {
        get x() {
          return b.x;
        },
        set x(val: number) {
          if (Number.isFinite(val)) b.x = val;
        },
        get y() {
          return b.y;
        },
        set y(val: number) {
          if (Number.isFinite(val)) b.y = val;
        },
        get angle() {
          return b.angle;
        },
        set angle(val: number) {
          if (Number.isFinite(val)) b.angle = val;
        },
      },
      rigidbody: {
        get vx() {
          return b.vx ?? 0;
        },
        set vx(val: number) {
          if (Number.isFinite(val)) b.vx = val;
        },
        get vy() {
          return b.vy ?? 0;
        },
        set vy(val: number) {
          if (Number.isFinite(val)) b.vy = val;
        },
        get angularVel() {
          return b.angularVel;
        },
        set angularVel(val: number) {
          if (Number.isFinite(val)) b.angularVel = val;
        },
        get radius() {
          return b.radius;
        },
        get isStatic() {
          return b.isStatic;
        },
        addForce(fx: number, fy: number) {
          if (b.isStatic || !Number.isFinite(fx) || !Number.isFinite(fy)) return;
          const dt = engine.currentTickDt;
          const m = b.invMass && b.invMass > 0 ? b.invMass : 1;
          b.vx = (b.vx ?? 0) + fx * m * dt;
          b.vy = (b.vy ?? 0) + fy * m * dt;
        },
        addImpulse(ix: number, iy: number) {
          if (b.isStatic || !Number.isFinite(ix) || !Number.isFinite(iy)) return;
          b.vx = (b.vx ?? 0) + ix;
          b.vy = (b.vy ?? 0) + iy;
        },
        setVelocity(vx: number, vy: number) {
          if (b.isStatic || !Number.isFinite(vx) || !Number.isFinite(vy)) return;
          b.vx = vx;
          b.vy = vy;
        },
      },
    };
  }

  buildScriptContext(entityId: number): ScriptContextBundle | null {
    const b = this.bodies.get(entityId);
    if (!b) return null;
    const engine = this;
    return {
      entity: this.makeScriptEntityRef(b),
      input: this.lastInputState,
      time: {
        tick: this.tick,
        dt: this.currentTickDt,
        elapsed: this.tick / 60,
      },
      world: {
        get score() {
          return engine.score;
        },
        get gravity() {
          return engine.gravity;
        },
        addScore(points: number) {
          if (Number.isFinite(points)) engine.score += Math.round(points);
        },
        findByTag(tag: string) {
          const out: ScriptEntityRef[] = [];
          for (const item of engine.bodies.values()) {
            if ((item.tag ?? 'prop') === tag) out.push(engine.makeScriptEntityRef(item));
          }
          return out;
        },
        findByName(name: string) {
          for (const item of engine.bodies.values()) {
            if (item.name === name) return engine.makeScriptEntityRef(item);
          }
          return null;
        },
        spawn(opts) {
          return engine.spawnEntity(opts);
        },
        destroy(targetId: number) {
          engine.removeEntity(targetId);
        },
        emitBurst(x: number, y: number, count = 10, preset: ParticlePreset = 'burst') {
          engine.emitBurst(x, y, count, preset);
        },
        shakeCamera(amount = 0.4) {
          engine.addCameraTrauma(amount);
        },
        nextLevel() {
          return engine.advanceToNextLevel();
        },
        win() {
          engine.goalStatus = 'won';
          engine.pushEvent('goal', 'Goal WON via script!');
        },
        lose() {
          engine.goalStatus = 'lost';
          engine.pushEvent('goal', 'Goal LOST via script.');
        },
        log(message: string) {
          engine.pushEvent('rule', `[Script] ${String(message).slice(0, 120)}`, entityId);
        },
        __pulseNode(nodeId: string) {
          engine.activeNodePulses.set(
            nodeId,
            typeof performance !== 'undefined' ? performance.now() : Date.now()
          );
        },
      },
    };
  }

  pushEvent(kind: EngineEventRecord['kind'], summary: string, entityId?: number): void {
    this.eventFeed.unshift({
      id: this.nextEventId++,
      tick: this.tick,
      kind,
      summary,
      entityId,
    });
    if (this.eventFeed.length > 40) {
      this.eventFeed.pop();
    }
  }

  executeRuleAction(rule: GameRule, entityId?: number): void {
    const target =
      (entityId !== undefined ? this.bodies.get(entityId) : undefined) ??
      Array.from(this.bodies.values()).find((b) => !b.isStatic);
    switch (rule.then) {
      case 'score_add':
        this.score += Math.round(rule.value);
        this.pushEvent('rule', `${rule.name}: score ${rule.value >= 0 ? '+' : ''}${Math.round(rule.value)} (${this.score})`, target?.id);
        break;
      case 'impulse_up':
        if (target && !target.isStatic) {
          target.vy = Math.max(target.vy ?? 0, rule.value);
          this.pushEvent('rule', `${rule.name}: boost #${target.id} ↑${rule.value}`, target.id);
        }
        break;
      case 'emit_burst':
        if (target) {
          this.emitBurst(target.x, target.y, Math.max(4, Math.min(28, Math.round(rule.value))), 'energy');
          this.pushEvent('rule', `${rule.name}: burst on #${target.id}`, target.id);
        }
        break;
      case 'swap_material':
        if (target && rule.materialId) {
          this.setEntityMaterial(target.id, rule.materialId);
          this.pushEvent('rule', `${rule.name}: #${target.id} → ${rule.materialId}`, target.id);
        }
        break;
      case 'win_game':
        this.goalStatus = 'won';
        this.pushEvent('goal', `Goal WON via ${rule.name}!`);
        break;
      case 'lose_game':
        this.goalStatus = 'lost';
        this.pushEvent('goal', `Goal LOST via ${rule.name}.`);
        break;
      case 'next_level':
        this.advanceToNextLevel();
        break;
    }
  }

  addCameraTrauma(amount: number): void {
    if (!this.cameraRig.shakeEnabled) return;
    const scaled = amount * Math.max(0.1, this.cameraRig.shakeIntensity);
    this.shake.addTrauma(scaled);
  }

  private buildLevelPayload(): EngineProjectSnapshot {
    const snap = this.exportProject(false);
    return snap;
  }

  snapshotCurrentLevel(name?: string): EngineLevelEntry {
    const payload = this.buildLevelPayload();
    if (this.levels.length === 0) {
      const entry: EngineLevelEntry = {
        id: 'lvl_1',
        name: name?.trim() || 'Level 1',
        snapshot: payload,
      };
      this.levels.push(entry);
      this.activeLevelIndex = 0;
      return entry;
    }
    const idx = Math.max(0, Math.min(this.levels.length - 1, this.activeLevelIndex));
    const existing = this.levels[idx];
    existing.snapshot = payload;
    if (name && name.trim()) existing.name = name.trim();
    return existing;
  }

  addLevelFromCurrent(name?: string): number {
    if (this.levels.length === 0) {
      this.snapshotCurrentLevel('Level 1');
    } else {
      this.snapshotCurrentLevel();
    }
    const nextNum = this.levels.length + 1;
    const entry: EngineLevelEntry = {
      id: `lvl_${Date.now().toString(36)}_${nextNum}`,
      name: name?.trim() || `Level ${nextNum}`,
      snapshot: this.buildLevelPayload(),
    };
    this.levels.push(entry);
    this.activeLevelIndex = this.levels.length - 1;
    return this.activeLevelIndex;
  }

  switchLevel(index: number, keepPlayMode = false): boolean {
    if (index < 0 || index >= this.levels.length) return false;
    const target = this.levels[index];
    const savedLevels = this.levels.map((l) => ({
      id: l.id,
      name: l.name,
      snapshot: deepCloneSnapshot(l.snapshot),
    }));
    const savedPlayEntry = this.playEntrySnapshot;
    const wasPlaying = this.mode === 'play';

    this.importProject(target.snapshot);
    this.levels = savedLevels;
    this.activeLevelIndex = index;
    this.playEntrySnapshot = savedPlayEntry;
    this.score = 0;
    this.goalElapsedSec = 0;
    this.goalStatus = 'playing';

    if (keepPlayMode && wasPlaying) {
      this.mode = 'play';
      this.scripts.resetRuntimeInstances();
      this.pushEvent('goal', `Entered ${target.name} (${index + 1}/${this.levels.length})`);
    }
    return true;
  }

  advanceToNextLevel(): boolean {
    if (this.activeLevelIndex + 1 < this.levels.length) {
      return this.switchLevel(this.activeLevelIndex + 1, this.mode === 'play');
    }
    this.goalStatus = 'won';
    this.pushEvent('goal', 'Completed final level!');
    return false;
  }

  duplicateEntities(ids: number[]): number[] {
    const unique = Array.from(new Set(ids)).filter((id) => this.bodies.has(id));
    const created: number[] = [];
    for (let i = 0; i < unique.length; i++) {
      const src = this.bodies.get(unique[i]);
      if (!src) continue;
      const offset = 0.65 + i * 0.12;
      const nextX = Math.max(this.worldBounds.minX + src.radius, Math.min(this.worldBounds.maxX - src.radius, src.x + offset));
      const newId = this.spawnEntity({
        name: `${src.name}_Copy`,
        tag: src.tag,
        materialId: src.materialId,
        shape: src.shape,
        x: nextX,
        y: src.y,
        z: src.z ?? 0,
        vx: src.vx ?? 0,
        vy: src.vy ?? 0,
        vz: src.vz ?? 0,
        radius: src.radius,
        isStatic: src.isStatic,
        behavior: src.fsm.state,
        modelAssetId: src.modelAssetId,
      });
      const srcBindings = this.scripts.listBindings(src.id);
      for (const b of srcBindings) {
        if (b.enabled) this.scripts.attach(newId, b.scriptId);
      }
      created.push(newId);
    }
    return created;
  }

  // ---- Scene & Entity Management ----

  loadDefaultScene(): void {
    this.ecs.clear();
    this.sceneGraph.clear();
    this.bodies.clear();
    this.spatial.clear();
    this.particles.clear();
    this.joints.clear();
    this.animations.clear();
    this.triggers.clear();
    this.rules.clear();
    this.transitionLog.length = 0;
    this.triggerLog.length = 0;
    this.eventFeed.length = 0;
    this.lastRaycast = null;
    this.shake.reset();
    this.hitStop.reset();
    this.rng = new RngStreams(this.seed);
    this.tick = 0;
    this.score = 0;
    this.goalStatus = 'playing';
    this.goalElapsedSec = 0;
    this.goalConfig = { ...DEFAULT_GOAL_CONFIG };
    this.hudConfig = { ...DEFAULT_HUD_CONFIG };
    this.cameraRig = { ...DEFAULT_CAMERA_RIG };
    this.levels = [];
    this.activeLevelIndex = 0;
    this.lightingPreset = 'studio';
    this.lastCollisions = 0;
    this.totalCollisions = 0;
    this.playEntrySnapshot = null;
    this.mode = 'edit';
    this.terrain.restore(undefined);
    this.road.restore(undefined);

    // Grounded static stone pedestal anchor + animated child crystal
    const anchorId = this.spawnEntity({
      name: 'AnchorPedestal',
      tag: 'landmark',
      materialId: 'stone',
      shape: 'box',
      x: 0,
      y: 0.55,
      radius: 0.55,
      isStatic: true,
      behavior: 'idle',
    });

    const crystalId = this.spawnEntity({
      name: 'CrystalNode',
      tag: 'prop',
      materialId: 'energy',
      shape: 'sphere',
      x: 0,
      y: 0.85,
      radius: 0.25,
      parentId: anchorId,
      isStatic: true,
      behavior: 'idle',
      animPreset: 'bob',
    });
    void crystalId;

    // Dynamic parent actor + attached child beacon
    const rigId = this.spawnEntity({
      name: 'RoverCore',
      tag: 'vehicle',
      materialId: 'metal',
      shape: 'capsule',
      x: -2.0,
      y: 2.6,
      vx: 2.1,
      vy: 0.5,
      radius: 0.48,
      behavior: 'patrol',
    });
    this.spawnEntity({
      name: 'SensorBeacon',
      tag: 'prop',
      materialId: 'energy',
      shape: 'sphere',
      x: 0,
      y: 0.72,
      radius: 0.22,
      parentId: rigId,
      isStatic: true,
      behavior: 'idle',
    });

    const rubberId = this.spawnEntity({
      name: 'RubberSphere',
      tag: 'disc',
      materialId: 'rubber',
      shape: 'sphere',
      x: 1.5,
      y: 3.4,
      vx: -1.7,
      vy: 0.8,
      radius: 0.42,
      behavior: 'active',
    });

    const crateId = this.spawnEntity({
      name: 'TimberCrate',
      tag: 'prop',
      materialId: 'wood',
      shape: 'box',
      x: 2.9,
      y: 2.2,
      vx: -1.2,
      vy: 0.2,
      radius: 0.46,
      behavior: 'idle',
    });

    // Showcase live spring joint + jump sensor zone right in the default scene
    this.joints.add({
      aId: rubberId,
      bId: crateId,
      kind: 'spring',
      restLength: 2.0,
      stiffness: 14,
      damping: 1.8,
    });
    this.triggers.add({
      label: 'JumpPad',
      x: -3.6,
      y: 0.9,
      radius: 0.95,
      action: 'impulse_up',
    });
  }

  spawnEntity(opts: SpawnOptions = {}): number {
    const s = this.rng.stream('gameplay');
    const matId: PhysicalMaterialId =
      opts.materialId && isPhysicalMaterialId(opts.materialId) ? opts.materialId : 'rubber';
    const mat = getMaterial(matId);
    const radius = Math.max(0.15, Math.min(1.4, opts.radius ?? 0.42));
    const isStatic = opts.isStatic === true;
    const x = opts.x ?? s.range(-3.2, 3.2);
    const y = opts.y ?? s.range(2.2, 4.4);
    const vx = isStatic ? 0 : (opts.vx ?? s.range(-2.2, 2.2));
    const vy = isStatic ? 0 : (opts.vy ?? s.range(-0.4, 1.5));
    const invMass = computeInvMass(radius * 32, mat.density, isStatic);
    const shape = opts.shape ?? 'sphere';
    const tag = opts.tag ?? 'prop';
    const name = opts.name?.trim() || `${mat.label}${this.ecs.count + 1}`;

    const z = opts.z ?? 0;
    const vz = isStatic ? 0 : (opts.vz ?? 0);
    const id = this.ecs.createEntity(name, tag);
    this.ecs.setComponent(id, 'transform', { x, y, z, rotY: 0, scale: 1 });
    this.ecs.setComponent(id, 'physics', {
      vx,
      vy,
      vz,
      radius,
      invMass,
      restitution: mat.restitution,
    });
    this.ecs.setComponent(id, 'render', { kind: shape, color: mat.color, visible: true });
    this.ecs.setComponent(id, 'meta', {
      material: mat.id,
      shape,
      isStatic,
      ...(opts.modelAssetId ? { modelAssetId: opts.modelAssetId } : {}),
    });

    this.sceneGraph.ensureNode(id);
    if (opts.parentId !== undefined && opts.parentId !== null) {
      this.sceneGraph.setParent(id, opts.parentId);
    }

    const body: EngineBodyData = {
      id,
      name,
      tag,
      shape,
      isStatic,
      materialId: mat.id,
      color: mat.color,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      angle: 0,
      angularVel: 0,
      radius,
      invMass,
      restitution: mat.restitution,
      friction: mat.friction,
      squash: createSquashState(),
      fsm: createEntityFsm(opts.behavior ?? 'idle'),
      heavyImpactThisTick: false,
      modelAssetId: opts.modelAssetId,
    };
    this.bodies.set(id, body);
    if (this.physicsBackend === 'rapier3d' && this.rapier.ready) {
      this.rapier.syncEntity(body);
    }

    if (opts.animPreset) {
      const base = opts.animPreset === 'pendulum' ? x : opts.animPreset === 'spin' ? 0 : y;
      this.animations.attachPreset(id, opts.animPreset, base);
    }

    this.bus.emit('entity:spawned', { id, name, materialId: mat.id });
    return id;
  }

  removeEntity(id: number): boolean {
    if (!this.bodies.has(id)) return false;
    this.bodies.delete(id);
    this.rapier.removeEntity(id);
    this.joints.removeForEntity(id);
    this.animations.removeForEntity(id);
    this.scripts.detachAllForEntity(id);
    this.sceneGraph.removeNode(id);
    this.ecs.removeEntity(id);
    this.bus.emit('entity:removed', { id });
    return true;
  }

  setEntityMaterial(id: number, materialId: PhysicalMaterialId): void {
    const b = this.bodies.get(id);
    if (!b) return;
    const mat = getMaterial(materialId);
    b.materialId = mat.id;
    b.color = mat.color;
    b.restitution = mat.restitution;
    b.friction = mat.friction;
    b.invMass = computeInvMass(b.radius * 32, mat.density, b.isStatic);
    this.ecs.setComponent(id, 'render', { kind: b.shape, color: mat.color, visible: true });
    this.ecs.setComponent(id, 'meta', {
      material: mat.id,
      shape: b.shape,
      isStatic: b.isStatic,
      ...(b.modelAssetId ? { modelAssetId: b.modelAssetId } : {}),
    });
    if (this.physicsBackend === 'rapier3d' && this.rapier.ready) {
      this.rapier.syncEntity(b);
    }
    if (this.audioEnabled) this.foley.playImpact(mat.id, 0.55);
  }

  setEntityStatic(id: number, isStatic: boolean): void {
    const b = this.bodies.get(id);
    if (!b) return;
    b.isStatic = isStatic;
    const mat = getMaterial(b.materialId);
    b.invMass = computeInvMass(b.radius * 32, mat.density, isStatic);
    if (isStatic) {
      b.vx = 0;
      b.vy = 0;
      b.angularVel = 0;
    }
    this.ecs.setComponent(id, 'meta', {
      material: b.materialId,
      shape: b.shape,
      isStatic: b.isStatic,
      ...(b.modelAssetId ? { modelAssetId: b.modelAssetId } : {}),
    });
    if (this.physicsBackend === 'rapier3d' && this.rapier.ready) {
      this.rapier.syncEntity(b);
    }
  }

  applyImpulse(id: number, dvx: number, dvy: number): void {
    const b = this.bodies.get(id);
    if (!b || b.isStatic) return;
    if (this.physicsBackend === 'rapier3d' && this.rapier.ready) {
      this.rapier.applyImpulse(id, dvx, dvy, 0);
    }
    b.vx = (b.vx ?? 0) + (Number.isFinite(dvx) ? dvx : 0);
    b.vy = (b.vy ?? 0) + (Number.isFinite(dvy) ? dvy : 0);
    transitionFsm(id, b.fsm, 'active', this.tick, 'impulse', this.transitionLog);
    if (this.audioEnabled) {
      this.foley.playImpact(b.materialId, Math.min(1, Math.hypot(dvx, dvy) / 8));
    }
  }

  emitBurst(x: number, y: number, count = 16, preset: ParticlePreset = 'burst'): number {
    return this.particles.emitBurst(this.rng.stream('fx'), { x, y, count, preset });
  }

  addJoint(aId: number, bId: number, kind: JointKind = 'spring', restLength?: number) {
    const a = this.bodies.get(aId);
    const b = this.bodies.get(bId);
    if (!a || !b) return { ok: false as const, error: 'Both entities must exist.' };
    const autoLen = restLength ?? Math.max(0.8, Math.hypot(b.x - a.x, b.y - a.y));
    return this.joints.add({ aId, bId, kind, restLength: autoLen });
  }

  addTriggerZone(x: number, y: number, radius = 1.0, action: TriggerAction = 'impulse_up', label?: string) {
    return this.triggers.add({ x, y, radius, action, label });
  }

  castRay(ox: number, oy: number, dirX: number, dirY: number, maxDist = 12): RaycastHit2D | null {
    const worldPos = new Map<number, { x: number; y: number }>();
    for (const id of this.bodies.keys()) {
      const wt = this.sceneGraph.computeWorldTransform(this.ecs, id);
      worldPos.set(id, { x: wt.x, y: wt.y });
    }
    const hit = raycastBodies2D(ox, oy, dirX, dirY, maxDist, this.bodies.values(), worldPos);
    this.lastRaycast = { ox, oy, dirX, dirY, maxDist, hit };
    return hit;
  }

  // ---- Prefabs ----

  savePrefabFromEntity(entityId: number, name?: string): EnginePrefab | null {
    const b = this.bodies.get(entityId);
    if (!b) return null;
    const anim = this.animations.list(entityId)[0];
    const prefab: EnginePrefab = {
      id: `prefab_${Date.now().toString(36)}_${this.prefabs.length + 1}`,
      name: name?.trim() || `${b.name} Prefab`,
      tag: b.tag ?? 'prop',
      materialId: b.materialId,
      shape: b.shape,
      radius: b.radius,
      isStatic: b.isStatic,
      behavior: b.fsm.state,
      animPreset: anim && anim.preset !== 'custom' ? anim.preset : undefined,
    };
    this.prefabs = [prefab, ...this.prefabs];
    return prefab;
  }

  deletePrefab(prefabId: string): boolean {
    const before = this.prefabs.length;
    this.prefabs = this.prefabs.filter((p) => p.id !== prefabId);
    return this.prefabs.length < before;
  }

  stampPrefab(prefabId: string, x?: number, y?: number): number | null {
    const p = this.prefabs.find((item) => item.id === prefabId);
    if (!p) return null;
    return this.spawnEntity({
      name: p.name.replace(/\s+Prefab$/, ''),
      tag: p.tag,
      materialId: p.materialId,
      shape: p.shape,
      radius: p.radius,
      isStatic: p.isStatic,
      behavior: p.behavior,
      animPreset: p.animPreset,
      x,
      y,
    });
  }

  stepFixed(dt = 1 / 60): void {
    const effDt = this.hitStop.filterDt(dt);
    if (effDt <= 0) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.tick += 1;
    this.scheduler.step(this, effDt);
    if (this.mode === 'play' && this.goalStatus === 'playing') {
      this.goalElapsedSec += effDt;
      if (this.goalConfig.enabled) {
        if (this.score >= this.goalConfig.targetScore) {
          this.goalStatus = 'won';
          this.pushEvent('goal', `Goal WON! Reached ${this.score}/${this.goalConfig.targetScore} pts`);
        } else if (this.goalConfig.timeLimitSec > 0 && this.goalElapsedSec >= this.goalConfig.timeLimitSec) {
          this.goalStatus = 'lost';
          this.pushEvent('goal', `Time up (${this.goalConfig.timeLimitSec}s). Final score ${this.score}`);
        }
      }
    }
    if (this.replayRecording) {
      this.replay.record(
        this.tick,
        this.computeChecksum(),
        this.score,
        this.lastCollisions,
        this.exportProject()
      );
    }
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastSimMs = t1 - t0;
    const summary = this.scheduler.summary();
    let physMs = 0;
    for (let i = 0; i < summary.length; i++) {
      if (summary[i].phase === 'physics') physMs += summary[i].lastMs;
    }
    this.lastPhysicsMs = physMs;
  }

  getSystems(): SystemRuntimeSummary[] {
    return this.scheduler.summary();
  }

  computeChecksum(): string {
    let h = 0x811c9dc5;
    h = hashNum(h, this.seed);
    h = hashNum(h, this.tick);
    h = hashNum(h, this.bodies.size);
    const ids = Array.from(this.bodies.keys()).sort((a, b) => a - b);
    for (let i = 0; i < ids.length; i++) {
      const b = this.bodies.get(ids[i])!;
      h = hashNum(h, b.id);
      h = hashNum(h, b.x);
      h = hashNum(h, b.y);
      h = hashNum(h, b.vx ?? 0);
      h = hashNum(h, b.vy ?? 0);
    }
    h = hashNum(h, this.particles.count);
    if (this.terrain.config.enabled) {
      h = hashNum(h, this.terrain.getSnowStats().clearedVolume);
    }
    if (this.road.config.enabled) {
      h = hashNum(h, this.road.getRoadStats().clearedDrifts);
    }
    return h.toString(16).toUpperCase().padStart(8, '0');
  }

  rebuildTerrainAndRoad(terrainPatch?: Partial<TerrainConfig>, roadPatch?: Partial<RoadConfig>): void {
    if (terrainPatch) {
      this.terrain.config = { ...this.terrain.config, ...terrainPatch };
    }
    if (roadPatch) {
      this.road.config = { ...this.road.config, ...roadPatch };
    }
    // Pass 1: initial Perlin heightfield without road carving to sample natural road elevations
    this.terrain.updateConfig(this.terrain.config);
    if (this.road.config.enabled) {
      this.road.updateConfig(this.road.config, (x, z) =>
        this.terrain.config.enabled ? this.terrain.sampleRawHeight(x, z) : 0.18
      );
    } else {
      this.road.rebuild();
    }
    // Pass 2: carve road corridor & shoulders into Perlin terrain and sync snow layer
    if (this.terrain.config.enabled) {
      this.terrain.rebuild(
        this.road.config.enabled ? (x, z) => this.road.sampleRoadCorridor(x, z) : undefined
      );
      if (this.road.config.enabled) {
        this.road.syncElevations((x, z) => this.terrain.sampleRawHeight(x, z));
      }
    }
  }

  exportProject(includeLevels = true): EngineProjectSnapshot {
    for (const b of this.bodies.values()) {
      this.ecs.setComponent(b.id, 'transform', {
        x: b.x,
        y: b.y,
        z: b.z ?? 0,
        rotY: b.angle,
        scale: 1,
      });
      this.ecs.setComponent(b.id, 'physics', {
        vx: b.vx ?? 0,
        vy: b.vy ?? 0,
        vz: b.vz ?? 0,
        radius: b.radius,
        invMass: b.invMass ?? 0,
        restitution: b.restitution ?? 0.5,
      });
    }
    const behaviors = Array.from(this.bodies.values())
      .sort((a, b) => a.id - b.id)
      .map((b) => ({
        id: b.id,
        state: b.fsm.state,
        patrolDir: b.fsm.patrolDir,
        ...(b.angularVel !== 0 ? { angularVel: b.angularVel } : {}),
      }));
    return {
      version: 2,
      engine: 'alpencore-engine',
      seed: this.seed,
      tick: this.tick,
      gravity: this.gravity,
      lightingPreset: this.lightingPreset,
      scene: this.ecs.exportScene('engine-workbench', this.seed),
      hierarchy: this.sceneGraph.serialize(),
      behaviors,
      joints: this.joints.serialize(),
      animations: this.animations.serialize(),
      triggers: this.triggers.serialize(),
      rules: this.rules.serialize(),
      goal: { ...this.goalConfig },
      hud: { ...this.hudConfig },
      cameraRig: { ...this.cameraRig },
      ...(includeLevels && this.levels.length > 0
        ? {
            levels: this.levels.map((l) => ({
              id: l.id,
              name: l.name,
              snapshot: deepCloneSnapshot(l.snapshot),
            })),
            activeLevelIndex: this.activeLevelIndex,
          }
        : {}),
      prefabs: this.prefabs.map((p) => ({ ...p })),
      scripts: this.scripts.serialize(),
      visualGraphs: this.visualGraphs.serialize(),
      physicsBackend: this.physicsBackend,
      ...(this.terrain.config.enabled ? { terrain: this.terrain.serialize() } : {}),
      ...(this.road.config.enabled ? { road: this.road.serialize() } : {}),
    };
  }

  importProject(raw: unknown): { ok: true } | { ok: false; error: string } {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: 'Project JSON must be an object.' };
    }
    const obj = raw as Partial<EngineProjectSnapshot>;
    if ((obj.version !== 1 && obj.version !== 2) || !obj.scene) {
      return { ok: false, error: 'Expected version: 1 or 2 and valid scene payload.' };
    }
    const sceneRes = this.ecs.importScene(obj.scene);
    if (!sceneRes.ok) return sceneRes;

    const clampFinite = (val: unknown, fallback: number, min: number, max: number): number => {
      const n = typeof val === 'number' ? val : Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(min, Math.min(max, n));
    };

    if (Array.isArray(obj.scene.entities) && obj.scene.entities.length > 500) {
      return { ok: false, error: 'Project exceeds maximum 500 entities limit.' };
    }

    this.seed = Math.round(clampFinite(obj.seed, 2048, 0, 2_147_483_647));
    this.rng = new RngStreams(this.seed);
    this.tick = Math.max(0, Math.round(clampFinite(obj.tick, 0, 0, 10_000_000)));
    this.gravity = clampFinite(obj.gravity, 9.8, -50, 50);
    this.replay.clear();
    this.activeNodePulses.clear();
    this.lastRaycast = null;
    if (
      obj.lightingPreset === 'studio' ||
      obj.lightingPreset === 'sunset' ||
      obj.lightingPreset === 'arctic' ||
      obj.lightingPreset === 'wireframe'
    ) {
      this.lightingPreset = obj.lightingPreset;
    }
    this.bodies.clear();
    const behMap = new Map((Array.isArray(obj.behaviors) ? obj.behaviors : []).map((b) => [b.id, b]));

    for (const rec of this.ecs.listAll()) {
      const t = rec.components.transform ?? { x: 0, y: 1, z: 0, rotY: 0, scale: 1 };
      const p = rec.components.physics ?? { vx: 0, vy: 0, vz: 0, radius: 0.4, invMass: 1, restitution: 0.6 };
      const r = rec.components.render ?? { kind: 'sphere', color: '#e88d2a', visible: true };
      const metaMat = rec.components.meta?.material;
      const mat = getMaterial(typeof metaMat === 'string' ? metaMat : 'rubber');
      const isStatic = rec.components.meta?.isStatic === true || p.invMass === 0;
      const shapeRaw = rec.components.meta?.shape;
      const shape: EngineBodyData['shape'] =
        shapeRaw === 'box' || shapeRaw === 'capsule' ? shapeRaw : 'sphere';
      const beh = behMap.get(rec.id);
      const fsm = createEntityFsm(beh?.state ?? 'idle');
      if (beh?.patrolDir === 1 || beh?.patrolDir === -1) fsm.patrolDir = beh.patrolDir;

      const x = clampFinite(t.x, 0, -50, 50);
      const y = clampFinite(t.y, 1, -10, 50);
      const z = clampFinite(t.z, 0, -50, 50);
      const vx = isStatic ? 0 : clampFinite(p.vx, 0, -200, 200);
      const vy = isStatic ? 0 : clampFinite(p.vy, 0, -200, 200);
      const vz = isStatic ? 0 : clampFinite(p.vz, 0, -200, 200);
      const radius = clampFinite(p.radius, 0.42, 0.15, 2.0);
      const angle = clampFinite(t.rotY, 0, -Math.PI * 100, Math.PI * 100);
      const angularVel = isStatic ? 0 : clampFinite(beh?.angularVel, 0, -100, 100);

      this.bodies.set(rec.id, {
        id: rec.id,
        name: rec.name,
        tag: rec.tag,
        shape,
        isStatic,
        materialId: mat.id,
        color: typeof r.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(r.color) ? r.color : mat.color,
        x,
        y,
        z,
        vx,
        vy,
        vz,
        angle,
        angularVel,
        radius,
        invMass: isStatic ? 0 : clampFinite(p.invMass, computeInvMass(radius * 32, mat.density, false), 0, 100),
        restitution: clampFinite(p.restitution, mat.restitution, 0, 1.5),
        friction: mat.friction,
        squash: createSquashState(),
        fsm,
        heavyImpactThisTick: false,
        modelAssetId:
          typeof rec.components.meta?.modelAssetId === 'string'
            ? rec.components.meta.modelAssetId
            : undefined,
      });
    }

    if (Array.isArray(obj.hierarchy)) {
      this.sceneGraph.restore(obj.hierarchy);
    } else {
      this.sceneGraph.clear();
      for (const id of this.bodies.keys()) this.sceneGraph.ensureNode(id);
    }

    this.joints.restore(Array.isArray(obj.joints) ? obj.joints.slice(0, 250) : []);
    this.animations.restore(Array.isArray(obj.animations) ? obj.animations.slice(0, 250) : []);
    this.triggers.restore(Array.isArray(obj.triggers) ? obj.triggers.slice(0, 100) : []);
    this.rules.restore(Array.isArray(obj.rules) ? obj.rules.slice(0, 200) : []);
    if (obj.goal && typeof obj.goal === 'object') {
      this.goalConfig = {
        enabled: Boolean(obj.goal.enabled),
        targetScore: Math.max(10, Math.round(Number(obj.goal.targetScore) || 100)),
        timeLimitSec: Math.max(0, Math.round(Number(obj.goal.timeLimitSec) || 0)),
      };
    } else {
      this.goalConfig = { ...DEFAULT_GOAL_CONFIG };
    }
    if (obj.hud && typeof obj.hud === 'object') {
      const h = obj.hud as Partial<GameHudConfig>;
      this.hudConfig = {
        showTitleScreen: h.showTitleScreen !== false,
        title: typeof h.title === 'string' && h.title.trim() ? h.title.slice(0, 60) : DEFAULT_HUD_CONFIG.title,
        subtitle: typeof h.subtitle === 'string' ? h.subtitle.slice(0, 80) : DEFAULT_HUD_CONFIG.subtitle,
        instructions: typeof h.instructions === 'string' ? h.instructions.slice(0, 120) : DEFAULT_HUD_CONFIG.instructions,
        startButtonLabel: typeof h.startButtonLabel === 'string' && h.startButtonLabel.trim() ? h.startButtonLabel.slice(0, 24) : DEFAULT_HUD_CONFIG.startButtonLabel,
        accentColor: typeof h.accentColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(h.accentColor) ? h.accentColor : DEFAULT_HUD_CONFIG.accentColor,
        showScore: h.showScore !== false,
        showTimer: h.showTimer !== false,
        winTitle: typeof h.winTitle === 'string' && h.winTitle.trim() ? h.winTitle.slice(0, 40) : DEFAULT_HUD_CONFIG.winTitle,
        loseTitle: typeof h.loseTitle === 'string' && h.loseTitle.trim() ? h.loseTitle.slice(0, 40) : DEFAULT_HUD_CONFIG.loseTitle,
      };
    } else {
      this.hudConfig = { ...DEFAULT_HUD_CONFIG };
    }
    if (obj.cameraRig && typeof obj.cameraRig === 'object') {
      const c = obj.cameraRig as Partial<CameraRigConfig>;
      const followId = typeof c.followEntityId === 'number' && this.bodies.has(c.followEntityId) ? c.followEntityId : null;
      this.cameraRig = {
        followEntityId: followId,
        followSmoothing: clampFinite(c.followSmoothing, DEFAULT_CAMERA_RIG.followSmoothing, 1, 25),
        zoom: clampFinite(c.zoom, DEFAULT_CAMERA_RIG.zoom, 0.5, 2.5),
        offsetY: clampFinite(c.offsetY, DEFAULT_CAMERA_RIG.offsetY, -3, 5),
        shakeEnabled: c.shakeEnabled !== false,
        shakeIntensity: clampFinite(c.shakeIntensity, DEFAULT_CAMERA_RIG.shakeIntensity, 0, 3),
        shakeDecay: clampFinite(c.shakeDecay, DEFAULT_CAMERA_RIG.shakeDecay, 0.5, 10),
      };
    } else {
      this.cameraRig = { ...DEFAULT_CAMERA_RIG };
    }
    if (Array.isArray(obj.levels)) {
      this.levels = obj.levels.slice(0, 20).filter((l) => l && typeof l.name === 'string' && l.snapshot).map((l, idx) => ({
        id: typeof l.id === 'string' ? l.id : `lvl_${idx + 1}`,
        name: l.name.slice(0, 40),
        snapshot: deepCloneSnapshot(l.snapshot),
      }));
      this.activeLevelIndex = Math.max(0, Math.min(Math.max(0, this.levels.length - 1), Math.round(Number(obj.activeLevelIndex) || 0)));
    } else {
      this.levels = [];
      this.activeLevelIndex = 0;
    }
    if (Array.isArray(obj.prefabs) && obj.prefabs.length > 0) {
      this.prefabs = obj.prefabs.map((p) => ({ ...p }));
    } else {
      this.prefabs = STARTER_PREFABS.map((p) => ({ ...p }));
    }
    if (obj.scripts) {
      this.scripts.restore(obj.scripts);
    } else {
      this.scripts.restore({ assets: [], bindings: [] });
    }
    if (Array.isArray(obj.visualGraphs)) {
      this.visualGraphs.restore(obj.visualGraphs);
    } else {
      this.visualGraphs.restore([]);
    }

    this.road.restore(obj.road);
    this.terrain.restore(
      obj.terrain,
      this.road.config.enabled ? (x, z) => this.road.sampleRoadCorridor(x, z) : undefined
    );
    if (this.terrain.config.enabled && this.road.config.enabled) {
      this.road.syncElevations((x, z) => this.terrain.sampleRawHeight(x, z));
    }

    const nextBackend: PhysicsBackendMode = obj.physicsBackend === 'rapier3d' ? 'rapier3d' : '2d';
    this.physicsBackend = nextBackend;
    if (nextBackend === '2d') {
      this.rapier.dispose();
    } else if (this.rapier.ready) {
      void this.rapier.init(this.gravity, this.bodies.values(), this.worldBounds);
    } else {
      void this.enableRapier3D();
    }
    return { ok: true };
  }

  /** Runs live headless hardening checks across the entire engine core. */
  runSelfTest(): EngineSelfTestReport {
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const checks: EngineSelfTestCheck[] = [];

    // 1. Scheduler phase order check
    const order = this.scheduler.getOrder();
    const orderOk =
      order.indexOf('core.input') < order.indexOf('core.logic') &&
      order.indexOf('core.logic') < order.indexOf('core.animation') &&
      order.indexOf('core.animation') < order.indexOf('core.physics') &&
      order.indexOf('core.physics') < order.indexOf('core.triggers') &&
      order.indexOf('core.triggers') < order.indexOf('core.sync');
    checks.push({
      id: 'scheduler-order',
      label: 'Topological phase order',
      passed: orderOk,
      detail: order.map((s) => s.replace('core.', '')).join(' → '),
    });

    // 2. SceneGraph cycle protection
    const sg = new SceneGraph();
    sg.setParent(2, 1);
    const cycleRes = sg.setParent(1, 2);
    checks.push({
      id: 'scenegraph-cycle',
      label: 'SceneGraph cycle guard',
      passed: !cycleRes.ok,
      detail: !cycleRes.ok ? 'Cyclic reparent blocked' : 'Cycle leaked',
    });

    // 3. Finite transform & positive radii invariant
    let invalidCount = 0;
    for (const b of this.bodies.values()) {
      if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.radius) || b.radius <= 0) {
        invalidCount += 1;
      }
    }
    checks.push({
      id: 'finite-entities',
      label: 'Finite transforms & radii',
      passed: invalidCount === 0,
      detail: invalidCount === 0 ? `${this.bodies.size}/${this.bodies.size} clean` : `${invalidCount} invalid`,
    });

    // 4. Dual-run full engine determinism (30 fixed ticks with joints, animations, triggers, particles)
    const a = new AlpenEngine(this.seed, true);
    const b = new AlpenEngine(this.seed, true);
    a.audioEnabled = false;
    b.audioEnabled = false;
    for (let i = 0; i < 30; i++) {
      a.stepFixed(1 / 60);
      b.stepFixed(1 / 60);
    }
    const ca = a.computeChecksum();
    const cb = b.computeChecksum();
    checks.push({
      id: 'dual-run-determinism',
      label: 'Dual-run determinism',
      passed: ca === cb,
      detail: ca === cb ? `${ca} === ${cb}` : `${ca} !== ${cb}`,
    });

    // 5. Edit/Play snapshot restore invariance
    const ep = new AlpenEngine(this.seed, true);
    ep.audioEnabled = false;
    const beforeCs = ep.computeChecksum();
    ep.enterPlayMode();
    for (let i = 0; i < 20; i++) ep.stepFixed(1 / 60);
    ep.stopPlayMode();
    const afterCs = ep.computeChecksum();
    checks.push({
      id: 'edit-play-restore',
      label: 'Edit/Play snapshot restore',
      passed: beforeCs === afterCs,
      detail: beforeCs === afterCs ? `${beforeCs} restored` : `${beforeCs} != ${afterCs}`,
    });

    // 6. Project v2 serialization round-trip check
    const snap = this.exportProject();
    const restored = new AlpenEngine(1, false);
    const imp = restored.importProject(snap);
    const roundOk =
      imp.ok &&
      restored.bodies.size === this.bodies.size &&
      restored.joints.list().length === this.joints.list().length &&
      restored.triggers.list().length === this.triggers.list().length;
    checks.push({
      id: 'project-serialization',
      label: 'Project v2 round-trip',
      passed: roundOk,
      detail: roundOk ? `${restored.bodies.size}E/${restored.joints.list().length}J/${restored.triggers.list().length}T` : 'Restore failed',
    });

    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      checksum: this.computeChecksum(),
      passedCount: checks.filter((c) => c.passed).length,
      totalCount: checks.length,
      durationMs: Number((end - start).toFixed(2)),
      checks,
    };
  }

  dispose(): void {
    this.rapier.dispose();
    this.foley.dispose();
  }
}
