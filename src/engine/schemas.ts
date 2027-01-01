/**
 * Typed SDK Schemas, Golden Template Manifests & Living Roadmap (AlpenCore SDK).
 * Gives developers and AI agents machine-readable JSON Schema contracts,
 * runtime validation, and declared performance/realism invariants.
 */

export interface JsonSchemaSpec {
  id: string;
  title: string;
  description: string;
  schema: Record<string, unknown>;
}

export const SDK_SCHEMAS: JsonSchemaSpec[] = [
  {
    id: 'entity',
    title: 'Entity Record Schema',
    description:
      'Canonical ECS entity contract serialized across both Canvas2D and Three.js backends.',
    schema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'AlpenCoreEntity',
      type: 'object',
      required: ['id', 'name', 'tag', 'components'],
      properties: {
        id: { type: 'integer', minimum: 1 },
        name: { type: 'string', minLength: 1, maxLength: 64 },
        tag: { type: 'string', enum: ['player', 'prop', 'hazard', 'pip', 'disc', 'vehicle', 'landmark'] },
        components: {
          type: 'object',
          properties: {
            transform: {
              type: 'object',
              required: ['x', 'y', 'z', 'rotY', 'scale'],
              properties: {
                x: { type: 'number' },
                y: { type: 'number' },
                z: { type: 'number' },
                rotY: { type: 'number' },
                scale: { type: 'number', exclusiveMinimum: 0, maximum: 50 },
              },
            },
            physics: {
              type: 'object',
              required: ['vx', 'vy', 'vz', 'radius', 'invMass', 'restitution'],
              properties: {
                vx: { type: 'number' },
                vy: { type: 'number' },
                vz: { type: 'number' },
                radius: { type: 'number', minimum: 0.1, maximum: 120 },
                invMass: { type: 'number', minimum: 0 },
                restitution: { type: 'number', minimum: 0, maximum: 1 },
              },
            },
            render: {
              type: 'object',
              required: ['kind', 'color', 'visible'],
              properties: {
                kind: { type: 'string' },
                color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
                visible: { type: 'boolean' },
              },
            },
          },
        },
      },
    },
  },
  {
    id: 'material',
    title: 'Physical & Acoustic Material Schema',
    description:
      'Forces every rigid body to pair restitution, friction, and density with a procedural Web Audio foley timbre.',
    schema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'AlpenCoreMaterial',
      type: 'object',
      required: ['id', 'restitution', 'friction', 'density', 'audio'],
      properties: {
        id: { type: 'string', enum: ['rubber', 'metal', 'wood', 'stone', 'snow', 'energy'] },
        restitution: { type: 'number', minimum: 0, maximum: 0.98 },
        friction: { type: 'number', minimum: 0, maximum: 1 },
        density: { type: 'number', minimum: 0.1, maximum: 10 },
        linearDrag: { type: 'number', minimum: 0, maximum: 5 },
        audio: {
          type: 'object',
          required: ['baseFreqHz', 'harmonicRatio', 'waveform', 'noiseMix', 'decaySec'],
          properties: {
            baseFreqHz: { type: 'number', minimum: 40, maximum: 4000 },
            harmonicRatio: { type: 'number', minimum: 1, maximum: 8 },
            waveform: { type: 'string', enum: ['sine', 'triangle', 'sawtooth', 'square'] },
            noiseMix: { type: 'number', minimum: 0, maximum: 1 },
            noiseFreqHz: { type: 'number', minimum: 120, maximum: 8000 },
            noiseQ: { type: 'number', minimum: 0.3, maximum: 12 },
            decaySec: { type: 'number', minimum: 0.03, maximum: 1.5 },
          },
        },
      },
    },
  },
  {
    id: 'kinematics',
    title: 'Kinematics & Feel Rig Schema',
    description:
      'Declarative spring, damping, squash-and-stretch, hit-stop, and trauma shake defaults preventing stiff motion.',
    schema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'AlpenCoreKinematics',
      type: 'object',
      required: ['dampingLambda', 'springStiffness', 'springDamping', 'maxShakePx'],
      properties: {
        dampingLambda: { type: 'number', minimum: 1, maximum: 40 },
        springStiffness: { type: 'number', minimum: 20, maximum: 800 },
        springDamping: { type: 'number', minimum: 2, maximum: 80 },
        squashIntensity: { type: 'number', minimum: 0, maximum: 0.42 },
        hitStopSec: { type: 'number', minimum: 0, maximum: 0.2 },
        maxShakePx: { type: 'number', minimum: 0, maximum: 24 },
      },
    },
  },
  {
    id: 'scene',
    title: 'Serialized Scene Envelope Schema',
    description:
      'Portable JSON envelope used for save/load, golden template bootstrapping, and AI agent scene diffs.',
    schema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'AlpenCoreSceneV1',
      type: 'object',
      required: ['version', 'engine', 'templateId', 'seed', 'entities'],
      properties: {
        version: { const: 1 },
        engine: { const: 'alpenplow-core' },
        templateId: { type: 'string' },
        seed: { type: 'integer' },
        exportedAt: { type: 'string', format: 'date-time' },
        entities: {
          type: 'array',
          items: { $ref: '#/$defs/AlpenCoreEntity' },
        },
      },
    },
  },
];

export interface GoldenTemplateManifest {
  id: 'alpenplow' | 'sandbox' | 'orbit';
  title: string;
  backend: 'threejs' | 'canvas2d';
  frameBudgetMs: number;
  maxDrawCalls: number;
  materials: string[];
  subsystems: string[];
  realismGuarantees: string[];
}

export const GOLDEN_TEMPLATES: GoldenTemplateManifest[] = [
  {
    id: 'alpenplow',
    title: 'AlpenPlow 3D',
    backend: 'threejs',
    frameBudgetMs: 16.6,
    maxDrawCalls: 120,
    materials: ['snow', 'metal', 'wood', 'stone'],
    subsystems: [
      'FixedTimestepLoop (60 Hz)',
      'EcsWorld + EventBus',
      'RenderPipeline + Terrain LOD',
      'RoomEnvironment PBR + Fog',
      'SoundSynth Procedural Engine',
      'Replay Diff + Invariant Suite',
    ],
    realismGuarantees: [
      'Composite multi-part vehicle & buildings grounded to terrain heightfield',
      'Warm key light vs cool hemisphere fill with horizon-matched fog',
      'Continuous RPM-modulated engine purr, snow scrape, and drift hiss',
      'Software-WebGL frame pacing so screenshots match GPU output',
    ],
  },
  {
    id: 'sandbox',
    title: 'Spatial Sandbox 2D',
    backend: 'canvas2d',
    frameBudgetMs: 8.0,
    maxDrawCalls: 1,
    materials: ['rubber', 'metal', 'wood', 'stone', 'snow', 'energy'],
    subsystems: [
      'SpatialHash2D + Friction & Spin',
      'Physical & Acoustic Materials',
      'Squash & Stretch Kinematics',
      'Damped Trauma Camera Shake',
      'FoleySynth Velocity Impacts',
      'JSON Scene I/O',
    ],
    realismGuarantees: [
      'Density-weighted mass and restitution/friction material pairs',
      'Area-preserving squash deformation along collision normals',
      'Material-differentiated Web Audio impacts scaled by collision speed',
      'Deterministic 60 Hz step with zero-allocation camera shake',
    ],
  },
  {
    id: 'orbit',
    title: 'Orbit Collector 2D',
    backend: 'canvas2d',
    frameBudgetMs: 8.0,
    maxDrawCalls: 1,
    materials: ['energy', 'metal', 'rubber'],
    subsystems: [
      'Exponential Steering Damping',
      'Velocity Banking & Trails',
      'Hit-Stop Impact Freeze',
      'Damped Trauma Camera Shake',
      'FoleySynth Chimes & Damage',
      'Input Replay Recorder',
    ],
    realismGuarantees: [
      'Smooth inertia-backed rover acceleration instead of teleport steps',
      'Short hit-stop freeze + radial shake on hazard collisions',
      'Ascending harmonic pickup chimes tied to live combo state',
      'Deterministic replay verification from JSON input tapes',
    ],
  },
];

export type RoadmapStatus = 'live' | 'next' | 'planned' | 'horizon';

export interface RoadmapMilestone {
  id: string;
  phase: string;
  status: RoadmapStatus;
  title: string;
  goal: string;
  whyItBeatsHeavyEngines: string;
  acceptanceInvariants: string[];
  realismImpact: string;
}

export const ROADMAP_MILESTONES: RoadmapMilestone[] = [
  {
    id: 'p1-core',
    phase: 'Phase 1 · Foundation',
    status: 'live',
    title: 'Dual-Backend Core, Realism Guardrails & Agent Tools',
    goal: 'Unify Canvas2D and Three.js over one deterministic 60 Hz core with built-in materials, kinematics, procedural foley, JSON schemas, and MCP tool dispatch.',
    whyItBeatsHeavyEngines:
      'Boots in milliseconds inside any browser tab and gives AI agents plain typed tool calls instead of opaque binary scene editors.',
    acceptanceInvariants: [
      'Dual-run physics drift delta < 1e-12 across 45 fixed ticks',
      'Every material preset pairs physics constants with audio synthesis',
      'Invalid MCP tool payloads fail safely with structured error strings',
    ],
    realismImpact: 'Spin, friction, squash/stretch, damping, hit-stop, shake, and velocity-scaled Web Audio active across templates.',
  },
  {
    id: 'p2-mobile',
    phase: 'Phase 2 · Mobile & Depth',
    status: 'next',
    title: 'Mobile Touch Controls, Adaptive DPR & Rigid-Body Shapes',
    goal: 'Ship first-class mobile thumbstick/gesture primitives, battery-aware resolution scaling, 2D capsule/box SAT colliders, and 3D raycast suspension.',
    whyItBeatsHeavyEngines:
      'Zero multi-megabyte mobile runtime wrapper needed; games play smoothly at 60 FPS on mid-tier phones straight from a URL.',
    acceptanceInvariants: [
      'Touch targets >= 44 px and fixed chrome <= 15% mobile height',
      'Auto-scaling DPR keeps frame p95 <= 16.6 ms on integrated GPUs',
      'SAT box/capsule collisions conserve angular momentum with zero NaN',
    ],
    realismImpact: 'True wheel bounce, body roll, leaning chassis physics, and tactile multi-touch feedback.',
  },
  {
    id: 'p3-agents',
    phase: 'Phase 3 · Agent Loops',
    status: 'planned',
    title: 'Headless Verification CLI & Composable 3D Asset Kits',
    goal: 'Enable coding agents to run headless invariant suites, diff trajectories in CI, and assemble grounded multi-part vehicles, trees, and buildings from parameter kits.',
    whyItBeatsHeavyEngines:
      'Agents can prove a generated level is reachable, grounded, and performant without opening a GUI editor or baking lightmaps.',
    acceptanceInvariants: [
      'Every generated prop anchors bottom-center flush with terrain height',
      'Draw calls and triangle counts validated against template budgets',
      'Zero external texture/audio 404 dependencies in any generated scene',
    ],
    realismImpact: 'Raises the default floor for 3D silhouettes, surface roughness contrast, and ambient spatial audio.',
  },
  {
    id: 'p4-scale',
    phase: 'Phase 4 · Distribution',
    status: 'horizon',
    title: 'Optional WebGPU Tier & Zero-Backend Package Exports',
    goal: 'Add progressive WebGPU/TSL compute particles with WebGL2 fallback and split modular packages (@alpencore/core, canvas2d, three, mcp) for indie teams.',
    whyItBeatsHeavyEngines:
      'No licensing walls, no giant runtime exports, and instant PWA publishing for indie web and mobile releases.',
    acceptanceInvariants: [
      'Identical simulation checksum between WebGL2 and WebGPU backends',
      'Tree-shakeable core bundle under 50 KB gzipped',
      'Offline-ready single-bundle build for mobile web installs',
    ],
    realismImpact: 'GPU-accelerated snow/fluid/particle sims with identical deterministic game state.',
  },
];

export interface ComparisonRow {
  dimension: string;
  heavyEngines: string;
  alpenCore: string;
}

export const ENGINE_COMPARISON: ComparisonRow[] = [
  {
    dimension: 'Startup & Bundle Size',
    heavyEngines: 'Tens of MB to GB downloads; multi-second cold boot',
    alpenCore: 'Sub-megabyte procedural runtime; instant URL launch',
  },
  {
    dimension: 'AI Agent Authoring',
    heavyEngines: 'Binary assets, GUID graphs, opaque editor state',
    alpenCore: 'Plain TypeScript, JSON Schemas, deterministic MCP tool calls',
  },
  {
    dimension: 'Default Realism Floor',
    heavyEngines: 'Easy for generated scenes to float, snap, or stay silent',
    alpenCore: 'Physics materials, spring kinematics, and foley synth built in',
  },
  {
    dimension: 'Automated Verification',
    heavyEngines: 'Slow manual playtests or heavy headless editor builds',
    alpenCore: 'Instant FNV-1a checksums, invariant suites, and replay diffs',
  },
  {
    dimension: 'Target Distribution',
    heavyEngines: 'Best for AAA PC/console teams and bespoke art pipelines',
    alpenCore: 'Built for indie 2D/3D web and mobile-first vibe coding',
  },
];

/** Validates a raw object against the canonical Entity schema rules. */
export function validateEntityInput(raw: unknown): { ok: true } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Entity input must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.name !== 'string' || obj.name.trim().length === 0) {
    return { ok: false, error: '"name" must be a non-empty string.' };
  }
  if (obj.radius !== undefined && (typeof obj.radius !== 'number' || !Number.isFinite(obj.radius) || obj.radius < 0.5 || obj.radius > 100)) {
    return { ok: false, error: '"radius" must be a finite number between 0.5 and 100.' };
  }
  if (obj.x !== undefined && (typeof obj.x !== 'number' || !Number.isFinite(obj.x))) {
    return { ok: false, error: '"x" must be a finite number.' };
  }
  if (obj.y !== undefined && (typeof obj.y !== 'number' || !Number.isFinite(obj.y))) {
    return { ok: false, error: '"y" must be a finite number.' };
  }
  return { ok: true };
}
