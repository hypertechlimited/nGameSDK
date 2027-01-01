/**
 * Validated AI Scene Blueprint Applier (AlpenCore Engine).
 * Safely converts structured JSON output from the server-side Gemini AI Scene
 * Builder into deterministic AlpenEngine entities, joints, triggers, rules, and goals.
 */
import type { AlpenEngine } from './engineRuntime';
import { isPhysicalMaterialId, type PhysicalMaterialId } from './materials';
import { RngStreams } from './rng';
import type { RuleActionKind, RuleEventKind } from './rules';
import type { TriggerAction } from './triggers';

export interface AiSceneEntitySpec {
  name?: string;
  material?: string;
  shape?: 'sphere' | 'box' | 'capsule';
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  radius?: number;
  isStatic?: boolean;
}

export interface AiSceneJointSpec {
  aIndex: number;
  bIndex: number;
  kind?: 'spring' | 'distance';
}

export interface AiSceneTriggerSpec {
  label?: string;
  x?: number;
  y?: number;
  radius?: number;
  action?: TriggerAction;
}

export interface AiSceneRuleSpec {
  name?: string;
  when: RuleEventKind;
  then: RuleActionKind;
  value?: number;
  intervalTicks?: number;
  materialId?: PhysicalMaterialId;
}

export interface AiScenePlan {
  sceneTitle: string;
  summary?: string;
  gravity?: number;
  lightingPreset?: 'studio' | 'sunset' | 'arctic' | 'wireframe';
  goal?: {
    enabled?: boolean;
    targetScore?: number;
    timeLimitSec?: number;
  };
  entities: AiSceneEntitySpec[];
  joints?: AiSceneJointSpec[];
  triggers?: AiSceneTriggerSpec[];
  rules?: AiSceneRuleSpec[];
}

const VALID_LIGHTING = new Set(['studio', 'sunset', 'arctic', 'wireframe']);
const VALID_SHAPES = new Set(['sphere', 'box', 'capsule']);
const VALID_TRIG_ACTIONS = new Set(['impulse_up', 'emit_burst', 'log_only']);
const VALID_WHEN = new Set<RuleEventKind>(['trigger_enter', 'collision_heavy', 'key_space', 'tick_interval']);
const VALID_THEN = new Set<RuleActionKind>(['score_add', 'impulse_up', 'emit_burst', 'swap_material', 'win_game', 'lose_game']);

function clampNum(v: unknown, fallback: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function applyAiScenePlan(
  engine: AlpenEngine,
  plan: AiScenePlan,
  mode: 'replace' | 'append' = 'replace'
): { spawnedIds: number[]; title: string } {
  engine.pushUndoSnapshot();

  if (mode === 'replace') {
    engine.ecs.clear();
    engine.sceneGraph.clear();
    engine.bodies.clear();
    engine.spatial.clear();
    engine.particles.clear();
    engine.joints.clear();
    engine.animations.clear();
    engine.triggers.clear();
    engine.rules.clear();
    engine.scripts.restore({ assets: [], bindings: [] });
    engine.visualGraphs.restore([]);
    engine.terrain.restore(undefined);
    engine.road.restore(undefined);
    engine.replay.clear();
    engine.activeNodePulses.clear();
    engine.lastRaycast = null;
    engine.rapier.dispose();
    engine.rng = new RngStreams(engine.seed);
    engine.transitionLog.length = 0;
    engine.triggerLog.length = 0;
    engine.eventFeed.length = 0;
    engine.tick = 0;
    engine.score = 0;
    engine.goalStatus = 'playing';
    engine.goalElapsedSec = 0;
    engine.lastCollisions = 0;
    engine.totalCollisions = 0;
    engine.mode = 'edit';
  }

  if (plan.gravity !== undefined) {
    engine.gravity = clampNum(plan.gravity, 9.8, -5, 25);
  }
  if (plan.lightingPreset && VALID_LIGHTING.has(plan.lightingPreset)) {
    engine.lightingPreset = plan.lightingPreset;
  }
  if (plan.goal) {
    engine.goalConfig = {
      enabled: Boolean(plan.goal.enabled),
      targetScore: Math.round(clampNum(plan.goal.targetScore, 100, 10, 5000)),
      timeLimitSec: Math.round(clampNum(plan.goal.timeLimitSec, 60, 0, 600)),
    };
  }

  const spawnedIds: number[] = [];
  const entitySpecs = Array.isArray(plan.entities) ? plan.entities.slice(0, 24) : [];
  for (let i = 0; i < entitySpecs.length; i++) {
    const e = entitySpecs[i];
    const mat: PhysicalMaterialId =
      typeof e.material === 'string' && isPhysicalMaterialId(e.material.toLowerCase())
        ? (e.material.toLowerCase() as PhysicalMaterialId)
        : 'rubber';
    const shape =
      typeof e.shape === 'string' && VALID_SHAPES.has(e.shape)
        ? (e.shape as 'sphere' | 'box' | 'capsule')
        : 'sphere';
    const radius = clampNum(e.radius, 0.42, 0.2, 1.0);
    const id = engine.spawnEntity({
      name: typeof e.name === 'string' && e.name.trim() ? e.name.trim().slice(0, 32) : `AiEntity${i + 1}`,
      tag: e.isStatic ? 'landmark' : 'prop',
      materialId: mat,
      shape,
      radius,
      x: clampNum(e.x, (i % 5 - 2) * 1.4, -4.8, 4.8),
      y: clampNum(e.y, Math.max(radius + 0.1, 2.2), radius + 0.05, 5.4),
      vx: clampNum(e.vx, 0, -10, 10),
      vy: clampNum(e.vy, 0, -10, 10),
      isStatic: Boolean(e.isStatic),
      behavior: e.isStatic ? 'idle' : 'active',
    });
    spawnedIds.push(id);
  }

  if (Array.isArray(plan.joints)) {
    for (const j of plan.joints.slice(0, 12)) {
      const aId = spawnedIds[Math.round(Number(j.aIndex))];
      const bId = spawnedIds[Math.round(Number(j.bIndex))];
      if (aId && bId && aId !== bId) {
        engine.addJoint(aId, bId, j.kind === 'distance' ? 'distance' : 'spring');
      }
    }
  }

  if (Array.isArray(plan.triggers)) {
    for (const t of plan.triggers.slice(0, 8)) {
      const action: TriggerAction =
        t.action && VALID_TRIG_ACTIONS.has(t.action) ? t.action : 'impulse_up';
      engine.addTriggerZone(
        clampNum(t.x, 0, -4.8, 4.8),
        clampNum(t.y, 1.2, 0.5, 5.2),
        clampNum(t.radius, 0.9, 0.45, 2.2),
        action,
        typeof t.label === 'string' && t.label.trim() ? t.label.trim().slice(0, 24) : undefined
      );
    }
  }

  if (Array.isArray(plan.rules)) {
    for (const r of plan.rules.slice(0, 12)) {
      if (!VALID_WHEN.has(r.when) || !VALID_THEN.has(r.then)) continue;
      engine.rules.add({
        name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 28) : undefined,
        when: r.when,
        then: r.then,
        value: clampNum(r.value, r.then === 'score_add' ? 15 : 6, -500, 500),
        intervalTicks: clampNum(r.intervalTicks, 90, 15, 600),
        materialId:
          r.materialId && isPhysicalMaterialId(r.materialId) ? r.materialId : 'energy',
      });
    }
  }

  return {
    spawnedIds,
    title: typeof plan.sceneTitle === 'string' && plan.sceneTitle.trim() ? plan.sceneTitle.trim().slice(0, 48) : 'AI Generated Scene',
  };
}
