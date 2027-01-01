/**
 * MCP-Compatible Tool Registry & Headless SDK Executor (AlpenCore SDK).
 * Lets external coding agents and the in-app Agent Tools console inspect,
 * mutate, simulate, verify invariants, and export deterministic worlds via
 * validated JSON tool calls.
 */
import { EcsWorld } from './ecs';
import { computeInvMass, getMaterial, isPhysicalMaterialId, type PhysicalMaterialId } from './materials';
import { RngStreams } from './rng';
import { SpatialHash2D, type SpatialBody } from './spatialHash';
import { validateEntityInput } from './schemas';

export interface McpToolDefinition {
  name: string;
  description: string;
  defaultArgs: Record<string, unknown>;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface AgentWorldState {
  seed: number;
  tick: number;
  ecs: EcsWorld;
  rng: RngStreams;
  bodies: Map<number, SpatialBody>;
  spatial: SpatialHash2D<SpatialBody>;
  lastCollisions: number;
}

export interface ToolCallResult {
  ok: boolean;
  tool: string;
  checksum: string;
  message: string;
  data?: unknown;
  error?: string;
  /** Optional acoustic preview triggered by the host UI after a live call. */
  audioCue?: { materialId: PhysicalMaterialId; intensity: number };
}

export const MCP_TOOL_DEFINITIONS: McpToolDefinition[] = [
  {
    name: 'spawn_entity',
    description:
      'Creates an ECS entity backed by a physical + acoustic material preset and finite mass.',
    defaultArgs: {
      name: 'SteelBall',
      tag: 'disc',
      material: 'metal',
      x: 120,
      y: 80,
      radius: 18,
      vx: 65,
      vy: -20,
    },
    inputSchema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', description: 'Entity label (1-64 chars)' },
        tag: { type: 'string', enum: ['player', 'prop', 'hazard', 'pip', 'disc', 'vehicle', 'landmark'] },
        material: { type: 'string', enum: ['rubber', 'metal', 'wood', 'stone', 'snow', 'energy'] },
        x: { type: 'number' },
        y: { type: 'number' },
        radius: { type: 'number', minimum: 0.5, maximum: 100 },
        vx: { type: 'number' },
        vy: { type: 'number' },
        isStatic: { type: 'boolean' },
      },
    },
  },
  {
    name: 'set_material',
    description:
      'Assigns a physical/acoustic material preset to an existing entity so bounce, friction, density, and impact audio update together.',
    defaultArgs: { entityId: 1, material: 'rubber' },
    inputSchema: {
      type: 'object',
      required: ['entityId', 'material'],
      properties: {
        entityId: { type: 'integer', minimum: 1 },
        material: { type: 'string', enum: ['rubber', 'metal', 'wood', 'stone', 'snow', 'energy'] },
      },
    },
  },
  {
    name: 'apply_impulse',
    description:
      'Adds a physical velocity impulse to an entity and emits a velocity-scaled foley preview cue.',
    defaultArgs: { entityId: 1, dvx: 90, dvy: -140 },
    inputSchema: {
      type: 'object',
      required: ['entityId', 'dvx', 'dvy'],
      properties: {
        entityId: { type: 'integer', minimum: 1 },
        dvx: { type: 'number' },
        dvy: { type: 'number' },
      },
    },
  },
  {
    name: 'step_simulation',
    description:
      'Advances the deterministic fixed-timestep physics simulation with gravity, friction, spin, and spatial-hash collision resolution.',
    defaultArgs: { ticks: 30, gravity: 480 },
    inputSchema: {
      type: 'object',
      properties: {
        ticks: { type: 'integer', minimum: 1, maximum: 240 },
        gravity: { type: 'number', minimum: -1200, maximum: 1200 },
      },
    },
  },
  {
    name: 'run_invariants',
    description:
      'Runs headless quality gates checking finite transforms, positive mass/radius bounds, valid materials, and dual-run determinism.',
    defaultArgs: {},
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'query_entities',
    description: 'Lists active ECS entities filtered by optional tag along with physics state.',
    defaultArgs: { tag: 'all' },
    inputSchema: {
      type: 'object',
      properties: { tag: { type: 'string' } },
    },
  },
  {
    name: 'export_scene',
    description: 'Exports the live headless world into a validated AlpenCore Scene JSON envelope.',
    defaultArgs: { templateId: 'sandbox' },
    inputSchema: {
      type: 'object',
      properties: { templateId: { type: 'string' } },
    },
  },
  {
    name: 'reset_world',
    description: 'Resets the headless SDK sandbox with a deterministic master seed and optional starter bodies.',
    defaultArgs: { seed: 2048, seedStarterBodies: true },
    inputSchema: {
      type: 'object',
      properties: {
        seed: { type: 'integer' },
        seedStarterBodies: { type: 'boolean' },
      },
    },
  },
];

function hashValue(h: number, n: number): number {
  const s = Math.round((Number.isFinite(n) ? n : 0) * 100);
  h ^= s & 0xff;
  h = Math.imul(h, 0x01000193);
  h ^= (s >>> 8) & 0xff;
  h = Math.imul(h, 0x01000193);
  return h >>> 0;
}

export function computeAgentWorldChecksum(state: AgentWorldState): string {
  let h = 0x811c9dc5;
  h = hashValue(h, state.seed);
  h = hashValue(h, state.tick);
  h = hashValue(h, state.bodies.size);
  for (const b of state.bodies.values()) {
    h = hashValue(h, b.id);
    h = hashValue(h, b.x);
    h = hashValue(h, b.y);
    h = hashValue(h, b.vx ?? 0);
    h = hashValue(h, b.vy ?? 0);
  }
  return h.toString(16).toUpperCase().padStart(8, '0');
}

function seedStarterEntities(state: AgentWorldState): void {
  const presets: Array<{ name: string; mat: PhysicalMaterialId; x: number; y: number; r: number }> = [
    { name: 'RubberSphere', mat: 'rubber', x: 96, y: 120, r: 18 },
    { name: 'SteelCore', mat: 'metal', x: 122, y: 80, r: 16 },
    { name: 'TimberBlock', mat: 'wood', x: 210, y: 100, r: 20 },
  ];
  for (const p of presets) {
    executeAgentTool(state, 'spawn_entity', {
      name: p.name,
      tag: 'disc',
      material: p.mat,
      x: p.x,
      y: p.y,
      radius: p.r,
      vx: 30,
      vy: 0,
    });
  }
}

export function createAgentWorld(seed = 2048, withStarters = true): AgentWorldState {
  const state: AgentWorldState = {
    seed,
    tick: 0,
    ecs: new EcsWorld(),
    rng: new RngStreams(seed),
    bodies: new Map(),
    spatial: new SpatialHash2D<SpatialBody>(64),
    lastCollisions: 0,
  };
  if (withStarters) seedStarterEntities(state);
  return state;
}

export function executeAgentTool(
  state: AgentWorldState,
  toolName: string,
  rawArgs: unknown = {}
): ToolCallResult {
  const args =
    rawArgs && typeof rawArgs === 'object' ? (rawArgs as Record<string, unknown>) : {};

  switch (toolName) {
    case 'spawn_entity': {
      const check = validateEntityInput(args);
      if (!check.ok) {
        return {
          ok: false,
          tool: toolName,
          checksum: computeAgentWorldChecksum(state),
          message: 'Validation rejected entity payload.',
          error: check.error,
        };
      }
      const matId: PhysicalMaterialId = isPhysicalMaterialId(args.material)
        ? args.material
        : 'rubber';
      const mat = getMaterial(matId);
      const name = String(args.name).trim().slice(0, 64);
      const tag = typeof args.tag === 'string' && args.tag.trim() ? args.tag.trim() : 'disc';
      const x = typeof args.x === 'number' && Number.isFinite(args.x) ? args.x : 160;
      const y = typeof args.y === 'number' && Number.isFinite(args.y) ? args.y : 100;
      const radius =
        typeof args.radius === 'number' && Number.isFinite(args.radius)
          ? Math.max(0.5, Math.min(100, args.radius))
          : 16;
      const vx = typeof args.vx === 'number' && Number.isFinite(args.vx) ? args.vx : 0;
      const vy = typeof args.vy === 'number' && Number.isFinite(args.vy) ? args.vy : 0;
      const isStatic = args.isStatic === true;
      const invMass = computeInvMass(radius, mat.density, isStatic);

      const id = state.ecs.createEntity(name, tag);
      state.ecs.setComponent(id, 'transform', { x, y, z: 0, rotY: 0, scale: 1 });
      state.ecs.setComponent(id, 'physics', {
        vx,
        vy,
        vz: 0,
        radius,
        invMass,
        restitution: mat.restitution,
      });
      state.ecs.setComponent(id, 'render', { kind: tag, color: mat.color, visible: true });
      state.ecs.setComponent(id, 'meta', { material: mat.id, friction: mat.friction });

      const body: SpatialBody = {
        id,
        x,
        y,
        vx,
        vy,
        angle: 0,
        angularVel: 0,
        radius,
        invMass,
        restitution: mat.restitution,
        friction: mat.friction,
        materialId: mat.id,
        tag,
      };
      state.bodies.set(id, body);

      return {
        ok: true,
        tool: toolName,
        checksum: computeAgentWorldChecksum(state),
        message: `Spawned ${name} (#${id}) with ${mat.label} material.`,
        data: { id, name, tag, material: mat.id, x, y, radius, invMass: Number(invMass.toFixed(4)) },
        audioCue: { materialId: mat.id, intensity: 0.45 },
      };
    }

    case 'set_material': {
      const entityId = Number(args.entityId);
      if (!Number.isInteger(entityId) || !state.bodies.has(entityId)) {
        return {
          ok: false,
          tool: toolName,
          checksum: computeAgentWorldChecksum(state),
          message: 'Entity lookup failed.',
          error: `No active entity found with id ${String(args.entityId)}.`,
        };
      }
      if (!isPhysicalMaterialId(args.material)) {
        return {
          ok: false,
          tool: toolName,
          checksum: computeAgentWorldChecksum(state),
          message: 'Unknown material preset.',
          error: 'Expected one of: rubber, metal, wood, stone, snow, energy.',
        };
      }
      const mat = getMaterial(args.material);
      const body = state.bodies.get(entityId)!;
      body.restitution = mat.restitution;
      body.friction = mat.friction;
      body.materialId = mat.id;
      body.invMass = computeInvMass(body.radius, mat.density, body.invMass === 0);

      state.ecs.setComponent(entityId, 'physics', {
        vx: body.vx ?? 0,
        vy: body.vy ?? 0,
        vz: 0,
        radius: body.radius,
        invMass: body.invMass,
        restitution: mat.restitution,
      });
      state.ecs.setComponent(entityId, 'render', {
        kind: body.tag ?? 'disc',
        color: mat.color,
        visible: true,
      });
      state.ecs.setComponent(entityId, 'meta', { material: mat.id, friction: mat.friction });

      return {
        ok: true,
        tool: toolName,
        checksum: computeAgentWorldChecksum(state),
        message: `Updated entity #${entityId} to ${mat.label}.`,
        data: { entityId, material: mat.id, restitution: mat.restitution, friction: mat.friction },
        audioCue: { materialId: mat.id, intensity: 0.65 },
      };
    }

    case 'apply_impulse': {
      const entityId = Number(args.entityId);
      const body = state.bodies.get(entityId);
      if (!body) {
        return {
          ok: false,
          tool: toolName,
          checksum: computeAgentWorldChecksum(state),
          message: 'Entity lookup failed.',
          error: `No active entity found with id ${String(args.entityId)}.`,
        };
      }
      const dvx = Number(args.dvx);
      const dvy = Number(args.dvy);
      if (!Number.isFinite(dvx) || !Number.isFinite(dvy)) {
        return {
          ok: false,
          tool: toolName,
          checksum: computeAgentWorldChecksum(state),
          message: 'Impulse rejected.',
          error: 'dvx and dvy must be finite numbers.',
        };
      }
      body.vx = (body.vx ?? 0) + dvx;
      body.vy = (body.vy ?? 0) + dvy;
      const matId: PhysicalMaterialId = isPhysicalMaterialId(body.materialId)
        ? body.materialId
        : 'rubber';
      return {
        ok: true,
        tool: toolName,
        checksum: computeAgentWorldChecksum(state),
        message: `Applied impulse (${dvx}, ${dvy}) to entity #${entityId}.`,
        data: { entityId, vx: Number(body.vx.toFixed(2)), vy: Number(body.vy.toFixed(2)) },
        audioCue: { materialId: matId, intensity: Math.min(1, Math.hypot(dvx, dvy) / 220) },
      };
    }

    case 'step_simulation': {
      const ticks = Math.max(1, Math.min(240, Math.round(Number(args.ticks ?? 30))));
      const gravity = Number.isFinite(Number(args.gravity)) ? Number(args.gravity) : 480;
      const dt = 1 / 60;
      let totalCollisions = 0;

      for (let t = 0; t < ticks; t++) {
        state.tick += 1;
        state.spatial.clear();
        for (const b of state.bodies.values()) {
          if ((b.invMass ?? 1) <= 0) {
            state.spatial.insert(b);
            continue;
          }
          const mat = getMaterial(b.materialId);
          const drag = Math.exp(-mat.linearDrag * dt);
          b.vy = (b.vy ?? 0) + gravity * dt;
          b.vx = (b.vx ?? 0) * drag;
          b.vy = (b.vy ?? 0) * drag;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.angle = (b.angle ?? 0) + (b.angularVel ?? 0) * dt;
          b.angularVel = (b.angularVel ?? 0) * 0.985;

          // Floor & walls inside canonical 480x320 headless arena
          if (b.y + b.radius > 300) {
            b.y = 300 - b.radius;
            b.vy = -Math.abs(b.vy) * mat.restitution;
            b.vx *= 1 - mat.friction * 0.08;
          }
          if (b.x - b.radius < 20) {
            b.x = 20 + b.radius;
            b.vx = Math.abs(b.vx) * mat.restitution;
          } else if (b.x + b.radius > 460) {
            b.x = 460 - b.radius;
            b.vx = -Math.abs(b.vx) * mat.restitution;
          }
          state.spatial.insert(b);
        }
        totalCollisions += state.spatial.resolveAllPairs().length;
      }

      for (const b of state.bodies.values()) {
        state.ecs.setComponent(b.id, 'transform', {
          x: Number(b.x.toFixed(3)),
          y: Number(b.y.toFixed(3)),
          z: 0,
          rotY: Number((b.angle ?? 0).toFixed(3)),
          scale: 1,
        });
      }
      state.lastCollisions = totalCollisions;

      return {
        ok: true,
        tool: toolName,
        checksum: computeAgentWorldChecksum(state),
        message: `Advanced ${ticks} fixed ticks (${totalCollisions} collision pairs resolved).`,
        data: { tick: state.tick, ticksAdvanced: ticks, collisions: totalCollisions, entities: state.bodies.size },
      };
    }

    case 'run_invariants': {
      const checks: Array<{ id: string; label: string; passed: boolean; detail: string }> = [];
      let finiteBad = 0;
      let materialBad = 0;
      let overlapCount = 0;
      const list = Array.from(state.bodies.values());

      for (const b of list) {
        if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.radius) || b.radius <= 0) {
          finiteBad++;
        }
        if (b.materialId && !isPhysicalMaterialId(b.materialId)) {
          materialBad++;
        }
      }
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const d = Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y);
          if (d < list[i].radius + list[j].radius - 1.5) overlapCount++;
        }
      }
      checks.push({
        id: 'finite-state',
        label: 'Transforms & radii finite',
        passed: finiteBad === 0,
        detail: finiteBad === 0 ? `${list.length}/${list.length} valid` : `${finiteBad} invalid`,
      });
      checks.push({
        id: 'material-contracts',
        label: 'Physical/acoustic materials valid',
        passed: materialBad === 0,
        detail: materialBad === 0 ? 'All linked to foley profiles' : `${materialBad} unknown`,
      });
      checks.push({
        id: 'separation-check',
        label: 'Interpenetration tolerance',
        passed: overlapCount === 0,
        detail: overlapCount === 0 ? 'No deep overlaps' : `${overlapCount} overlapping pairs`,
      });

      // Deterministic dual-run check
      const probeA = createAgentWorld(state.seed, true);
      const probeB = createAgentWorld(state.seed, true);
      executeAgentTool(probeA, 'step_simulation', { ticks: 24, gravity: 480 });
      executeAgentTool(probeB, 'step_simulation', { ticks: 24, gravity: 480 });
      const ca = computeAgentWorldChecksum(probeA);
      const cb = computeAgentWorldChecksum(probeB);
      checks.push({
        id: 'dual-run-determinism',
        label: 'Dual-run checksum match',
        passed: ca === cb,
        detail: ca === cb ? `${ca} === ${cb}` : `${ca} !== ${cb}`,
      });

      const passed = checks.filter((c) => c.passed).length;
      return {
        ok: passed === checks.length,
        tool: toolName,
        checksum: computeAgentWorldChecksum(state),
        message: `Invariants passed: ${passed}/${checks.length}.`,
        data: { passed, total: checks.length, checks },
      };
    }

    case 'query_entities': {
      const tag = typeof args.tag === 'string' && args.tag ? args.tag : 'all';
      const records = state.ecs.listAll(tag).map((r) => ({
        id: r.id,
        name: r.name,
        tag: r.tag,
        material: r.components.meta?.material ?? 'rubber',
        x: Number((r.components.transform?.x ?? 0).toFixed(2)),
        y: Number((r.components.transform?.y ?? 0).toFixed(2)),
        radius: r.components.physics?.radius ?? 0,
      }));
      return {
        ok: true,
        tool: toolName,
        checksum: computeAgentWorldChecksum(state),
        message: `Returned ${records.length} entities (filter: ${tag}).`,
        data: records,
      };
    }

    case 'export_scene': {
      const templateId =
        typeof args.templateId === 'string' && args.templateId ? args.templateId : 'sandbox';
      const scene = state.ecs.exportScene(templateId, state.seed);
      return {
        ok: true,
        tool: toolName,
        checksum: computeAgentWorldChecksum(state),
        message: `Exported scene with ${scene.entities.length} entities.`,
        data: scene,
      };
    }

    case 'reset_world': {
      const seed = Number.isInteger(Number(args.seed)) ? Number(args.seed) : 2048;
      const withStarters = args.seedStarterBodies !== false;
      state.seed = seed;
      state.tick = 0;
      state.ecs.clear();
      state.rng = new RngStreams(seed);
      state.bodies.clear();
      state.spatial.clear();
      state.lastCollisions = 0;
      if (withStarters) seedStarterEntities(state);
      return {
        ok: true,
        tool: toolName,
        checksum: computeAgentWorldChecksum(state),
        message: `World reset (seed ${seed}, ${state.bodies.size} entities).`,
        data: { seed, entities: state.bodies.size },
      };
    }

    default:
      return {
        ok: false,
        tool: toolName,
        checksum: computeAgentWorldChecksum(state),
        message: 'Unknown tool name.',
        error: `Tool "${toolName}" is not registered in MCP_TOOL_DEFINITIONS.`,
      };
  }
}

export function getMcpManifestJson(): string {
  return JSON.stringify(
    {
      name: 'alpencore-sdk',
      version: '1.0.0',
      description:
        'Low-resource deterministic 2D/3D game engine SDK with physics materials, kinematics, procedural foley audio, and invariant verification.',
      backends: ['canvas2d', 'threejs'],
      tools: MCP_TOOL_DEFINITIONS.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
      })),
    },
    null,
    2
  );
}
