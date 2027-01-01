/**
 * Playable Starter Scene Presets (AlpenCore Engine).
 * Ready-to-play scenes showcasing physics, joints, triggers, rules, and goals.
 */
import type { AlpenEngine } from './engineRuntime';
import { DEFAULT_CAMERA_RIG, DEFAULT_HUD_CONFIG } from './rules';
import { SCRIPT_TEMPLATES } from './scripting';

export type StarterSceneId =
  | 'starter'
  | 'alpenplow'
  | 'pinball'
  | 'dominoes'
  | 'pendulum'
  | 'platformer'
  | 'arcade'
  | 'arena';

export interface StarterSceneMeta {
  id: StarterSceneId;
  label: string;
  genre: string;
  description: string;
  recommendedLighting: 'studio' | 'sunset' | 'arctic' | 'wireframe';
}

export const STARTER_SCENES: StarterSceneMeta[] = [
  {
    id: 'starter',
    label: 'Starter Rig',
    genre: 'Sandbox',
    description: 'Anchored pedestal, roving core, spring-linked sphere & crate, and jump pad.',
    recommendedLighting: 'studio',
  },
  {
    id: 'alpenplow',
    label: 'AlpenPlow Pass',
    genre: '3D Terrain',
    description: 'Procedural Perlin alpine terrain, Catmull-Rom spline road, deep snow drifts, and plow rig.',
    recommendedLighting: 'arctic',
  },
  {
    id: 'platformer',
    label: 'Platformer Hero',
    genre: 'Platformer',
    description: 'WASD/Space player controller script, stepped stone ledges, jump pad, and summit goal.',
    recommendedLighting: 'studio',
  },
  {
    id: 'arcade',
    label: 'Arcade Breaker',
    genre: 'Arcade',
    description: 'Kinetic striker, movable paddle script, energy bricks, and combo collision scoring.',
    recommendedLighting: 'wireframe',
  },
  {
    id: 'arena',
    label: 'Orbital Arena',
    genre: 'Action Arena',
    description: 'Autonomous roving drones, central resonance ring, and timed score-attack triggers.',
    recommendedLighting: 'sunset',
  },
  {
    id: 'pinball',
    label: 'Pinball Arena',
    genre: 'Arcade Physics',
    description: 'Energy bumpers, launch pads, bouncy rubber ball, and a 100-point goal.',
    recommendedLighting: 'sunset',
  },
  {
    id: 'dominoes',
    label: 'Domino Cascade',
    genre: 'Chain Puzzle',
    description: 'Heavy steel striker rolling into a timber crate chain toward the finish trigger.',
    recommendedLighting: 'arctic',
  },
  {
    id: 'pendulum',
    label: 'Pendulum Lab',
    genre: 'Physics Rig',
    description: 'Swinging tethered spheres energizing bumper zones on every pass.',
    recommendedLighting: 'studio',
  },
];

function resetEngineWorkspace(engine: AlpenEngine, gravity = 9.8): void {
  engine.ecs.clear();
  engine.sceneGraph.clear();
  engine.bodies.clear();
  engine.spatial.clear();
  engine.particles.clear();
  engine.joints.clear();
  engine.animations.clear();
  engine.triggers.clear();
  engine.rules.clear();
  engine.transitionLog.length = 0;
  engine.triggerLog.length = 0;
  engine.eventFeed.length = 0;
  engine.lastRaycast = null;
  engine.shake.reset();
  engine.hitStop.reset();
  engine.tick = 0;
  engine.gravity = gravity;
  engine.lastCollisions = 0;
  engine.totalCollisions = 0;
  engine.score = 0;
  engine.goalStatus = 'playing';
  engine.goalElapsedSec = 0;
  engine.mode = 'edit';
  engine.hudConfig = { ...DEFAULT_HUD_CONFIG };
  engine.cameraRig = { ...DEFAULT_CAMERA_RIG };
  engine.levels = [];
  engine.activeLevelIndex = 0;
  engine.scripts.restore({ assets: [], bindings: [] });
  engine.visualGraphs.restore([]);
  engine.terrain.restore(undefined);
  engine.road.restore(undefined);
}

export function loadStarterScene(engine: AlpenEngine, sceneId: StarterSceneId): StarterSceneMeta {
  const meta = STARTER_SCENES.find((s) => s.id === sceneId) ?? STARTER_SCENES[0];
  if (sceneId === 'starter') {
    engine.loadDefaultScene();
    return meta;
  }

  resetEngineWorkspace(engine, sceneId === 'pinball' ? 8.2 : 9.8);
  engine.lightingPreset = meta.recommendedLighting;
  engine.hudConfig.title = meta.label;
  engine.hudConfig.subtitle = `${meta.genre} · AlpenCore Engine`;
  engine.hudConfig.instructions = meta.description;

  if (sceneId === 'alpenplow') {
    engine.goalConfig = { enabled: true, targetScore: 160, timeLimitSec: 90 };
    engine.rebuildTerrainAndRoad(
      {
        enabled: true,
        seed: 4096,
        width: 11.5,
        depth: 11.5,
        resolution: 52,
        octaves: 4,
        frequency: 0.21,
        amplitude: 1.4,
        persistence: 0.48,
        lacunarity: 2.05,
        ridgeFactor: 0.38,
        baseHeight: 0.16,
        snowBaseDepth: 0.46,
        snowLine: -0.5,
        snowSlopeMax: 0.82,
        snowfallRate: 0.0,
      },
      {
        enabled: true,
        closed: false,
        roadWidth: 1.85,
        shoulderWidth: 0.95,
        samplesPerSegment: 14,
        driftCount: 8,
        driftHeight: 0.52,
        controlPoints: [
          { x: -4.4, z: 3.4 },
          { x: -2.1, z: -2.3 },
          { x: 0.4, z: 2.0 },
          { x: 2.6, z: -2.4 },
          { x: 4.4, z: 1.9 },
        ],
      }
    );

    const startPt = engine.road.sampleAt(0.03);
    const startY = engine.terrain.sampleSurfaceHeight(startPt.x, startPt.z) + 0.52;
    const plowId = engine.spawnEntity({
      name: 'AlpenPlow',
      tag: 'plow',
      materialId: 'metal',
      shape: 'box',
      x: startPt.x,
      y: startY,
      z: startPt.z,
      vx: startPt.tx * 2.4,
      vy: 0,
      vz: startPt.tz * 2.4,
      radius: 0.52,
      behavior: 'active',
    });
    engine.cameraRig.followEntityId = plowId;
    engine.cameraRig.zoom = 1.15;

    // Roadside alpine boulders & timber snow-markers
    const propCoords: Array<[number, number, string, 'stone' | 'wood', 'sphere' | 'box']> = [
      [-3.5, -0.4, 'AlpineBoulderA', 'stone', 'sphere'],
      [1.2, -3.5, 'PineMarkerA', 'wood', 'box'],
      [3.7, -0.5, 'AlpineBoulderB', 'stone', 'sphere'],
      [-1.0, 3.6, 'SupplyCrate', 'wood', 'box'],
    ];
    for (const [px, pz, name, mat, shp] of propCoords) {
      const py = engine.terrain.sampleSurfaceHeight(px, pz) + 0.4;
      engine.spawnEntity({
        name,
        tag: 'landmark',
        materialId: mat,
        shape: shp,
        x: px,
        y: py,
        z: pz,
        radius: 0.4,
        isStatic: true,
      });
    }

    const endPt = engine.road.sampleAt(0.95);
    const endY = engine.terrain.sampleSurfaceHeight(endPt.x, endPt.z) + 0.7;
    const depot = engine.addTriggerZone(endPt.x, endY, 1.0, 'emit_burst', 'SummitDepot');
    engine.rules.add({ name: 'Depot Bonus', when: 'trigger_enter', filterId: depot.id, then: 'score_add', value: 40 });
    engine.rules.add({ name: 'Turbo Surge', when: 'key_space', then: 'emit_burst', value: 12 });
    return meta;
  }

  if (sceneId === 'pinball') {
    engine.goalConfig = { enabled: true, targetScore: 100, timeLimitSec: 45 };
    engine.spawnEntity({
      name: 'PinBall',
      tag: 'disc',
      materialId: 'rubber',
      shape: 'sphere',
      x: -2.6,
      y: 4.8,
      vx: 4.2,
      vy: 1.5,
      radius: 0.36,
      behavior: 'active',
    });
    engine.spawnEntity({
      name: 'BonusOrb',
      tag: 'disc',
      materialId: 'energy',
      shape: 'sphere',
      x: 2.2,
      y: 4.4,
      vx: -3.1,
      vy: 0.8,
      radius: 0.34,
      behavior: 'active',
    });
    // Static energy bumpers
    const bumperPositions: Array<[number, number, string]> = [
      [-1.8, 3.1, 'LeftBumper'],
      [0, 4.1, 'TopBumper'],
      [1.8, 3.1, 'RightBumper'],
      [0, 2.0, 'CenterBumper'],
    ];
    for (const [bx, by, name] of bumperPositions) {
      engine.spawnEntity({
        name,
        tag: 'landmark',
        materialId: 'energy',
        shape: 'sphere',
        x: bx,
        y: by,
        radius: 0.44,
        isStatic: true,
        behavior: 'idle',
      });
    }
    const leftPad = engine.addTriggerZone(-3.4, 0.8, 0.9, 'impulse_up', 'LeftLauncher');
    const rightPad = engine.addTriggerZone(3.4, 0.8, 0.9, 'impulse_up', 'RightLauncher');
    const scoreZone = engine.addTriggerZone(0, 5.1, 0.85, 'emit_burst', 'JackpotRing');
    engine.rules.add({ name: 'Bumper Score', when: 'collision_heavy', then: 'score_add', value: 15 });
    engine.rules.add({ name: 'Left Pad Bonus', when: 'trigger_enter', filterId: leftPad.id, then: 'score_add', value: 10 });
    engine.rules.add({ name: 'Right Pad Bonus', when: 'trigger_enter', filterId: rightPad.id, then: 'score_add', value: 10 });
    engine.rules.add({ name: 'Jackpot Burst', when: 'trigger_enter', filterId: scoreZone.id, then: 'score_add', value: 30 });
    engine.rules.add({ name: 'Space Flipper', when: 'key_space', then: 'impulse_up', value: 7.5 });
    return meta;
  }

  if (sceneId === 'dominoes') {
    engine.goalConfig = { enabled: true, targetScore: 50, timeLimitSec: 30 };
    engine.spawnEntity({
      name: 'SteelStriker',
      tag: 'vehicle',
      materialId: 'metal',
      shape: 'sphere',
      x: -4.4,
      y: 0.52,
      vx: 7.8,
      vy: 0,
      radius: 0.52,
      behavior: 'active',
    });
    for (let i = 0; i < 6; i++) {
      engine.spawnEntity({
        name: `Domino${i + 1}`,
        tag: 'prop',
        materialId: i % 2 === 0 ? 'wood' : 'stone',
        shape: 'box',
        x: -2.0 + i * 1.15,
        y: 0.58 + (i === 5 ? 0.1 : 0),
        vx: 0,
        vy: 0,
        radius: 0.44,
        behavior: 'idle',
      });
    }
    const finish = engine.addTriggerZone(4.3, 0.9, 1.05, 'emit_burst', 'FinishGate');
    engine.rules.add({ name: 'Knock Bonus', when: 'collision_heavy', then: 'score_add', value: 10 });
    engine.rules.add({ name: 'Finish Win', when: 'trigger_enter', filterId: finish.id, then: 'win_game', value: 1 });
    engine.rules.add({ name: 'Space Push', when: 'key_space', then: 'impulse_up', value: 5.5 });
    return meta;
  }

  if (sceneId === 'platformer') {
    engine.goalConfig = { enabled: true, targetScore: 100, timeLimitSec: 60 };
    const heroId = engine.spawnEntity({
      name: 'HeroRunner',
      tag: 'player',
      materialId: 'rubber',
      shape: 'capsule',
      x: -4.1,
      y: 0.7,
      radius: 0.42,
      behavior: 'active',
    });
    const platforms: Array<[number, number, string]> = [
      [-1.8, 1.5, 'StepLedge1'],
      [0.4, 2.5, 'MidBridge'],
      [2.5, 3.6, 'HighLedge'],
      [4.2, 4.4, 'SummitPad'],
    ];
    for (const [px, py, name] of platforms) {
      engine.spawnEntity({
        name,
        tag: 'landmark',
        materialId: 'stone',
        shape: 'box',
        x: px,
        y: py,
        radius: 0.56,
        isStatic: true,
      });
    }
    engine.spawnEntity({
      name: 'PatrolDrone',
      tag: 'hazard',
      materialId: 'energy',
      shape: 'sphere',
      x: 0.4,
      y: 3.4,
      radius: 0.34,
      behavior: 'patrol',
      animPreset: 'pendulum',
    });
    const ctrlTpl = SCRIPT_TEMPLATES.find((t) => t.id === 'controller');
    if (ctrlTpl) {
      const { asset } = engine.scripts.addScript(`${ctrlTpl.className}.ts`, ctrlTpl.source);
      engine.scripts.attach(heroId, asset.id);
    }
    const boostPad = engine.addTriggerZone(-2.8, 0.85, 0.9, 'impulse_up', 'SpringPad');
    const coinMid = engine.addTriggerZone(0.4, 3.3, 0.75, 'emit_burst', 'SkyOrb');
    const summitGate = engine.addTriggerZone(4.2, 5.1, 0.9, 'emit_burst', 'SummitGoal');
    engine.rules.add({ name: 'Pad Boost', when: 'trigger_enter', filterId: boostPad.id, then: 'score_add', value: 20 });
    engine.rules.add({ name: 'Sky Orb', when: 'trigger_enter', filterId: coinMid.id, then: 'score_add', value: 30 });
    engine.rules.add({ name: 'Summit Win', when: 'trigger_enter', filterId: summitGate.id, then: 'win_game', value: 1 });
    engine.cameraRig.followEntityId = heroId;
    engine.cameraRig.zoom = 1.15;
    return meta;
  }

  if (sceneId === 'arcade') {
    engine.gravity = 5.4;
    engine.goalConfig = { enabled: true, targetScore: 120, timeLimitSec: 50 };
    const paddleId = engine.spawnEntity({
      name: 'KineticPaddle',
      tag: 'player',
      materialId: 'metal',
      shape: 'box',
      x: 0,
      y: 0.65,
      radius: 0.56,
      behavior: 'active',
    });
    const ballId = engine.spawnEntity({
      name: 'EnergyBall',
      tag: 'disc',
      materialId: 'energy',
      shape: 'sphere',
      x: -0.4,
      y: 1.8,
      vx: 4.5,
      vy: 5.2,
      radius: 0.34,
      behavior: 'active',
    });
    const brickRows: Array<[number, number, 'wood' | 'stone' | 'energy']> = [
      [-3.2, 4.6, 'energy'],
      [-1.6, 4.6, 'wood'],
      [0, 4.6, 'energy'],
      [1.6, 4.6, 'wood'],
      [3.2, 4.6, 'energy'],
      [-2.4, 3.6, 'stone'],
      [0, 3.6, 'energy'],
      [2.4, 3.6, 'stone'],
    ];
    brickRows.forEach(([bx, by, mat], idx) => {
      engine.spawnEntity({
        name: `Brick${idx + 1}`,
        tag: 'prop',
        materialId: mat,
        shape: 'box',
        x: bx,
        y: by,
        radius: 0.4,
        isStatic: true,
      });
    });
    const ctrlTpl = SCRIPT_TEMPLATES.find((t) => t.id === 'controller');
    if (ctrlTpl) {
      const { asset } = engine.scripts.addScript(`${ctrlTpl.className}.ts`, ctrlTpl.source);
      engine.scripts.attach(paddleId, asset.id);
    }
    const scorerTpl = SCRIPT_TEMPLATES.find((t) => t.id === 'scorer');
    if (scorerTpl) {
      const { asset } = engine.scripts.addScript(`${scorerTpl.className}.ts`, scorerTpl.source);
      engine.scripts.attach(ballId, asset.id);
    }
    const floorRescue = engine.addTriggerZone(0, 0.45, 4.8, 'impulse_up', 'SafetyRail');
    engine.rules.add({ name: 'Brick Combo', when: 'collision_heavy', then: 'score_add', value: 15 });
    engine.rules.add({ name: 'Rail Bounce', when: 'trigger_enter', filterId: floorRescue.id, then: 'emit_burst', value: 8 });
    return meta;
  }

  if (sceneId === 'arena') {
    engine.gravity = 4.2;
    engine.goalConfig = { enabled: true, targetScore: 150, timeLimitSec: 45 };
    const playerId = engine.spawnEntity({
      name: 'VanguardCore',
      tag: 'player',
      materialId: 'metal',
      shape: 'sphere',
      x: 0,
      y: 2.2,
      radius: 0.44,
      behavior: 'active',
    });
    const droneCoords: Array<[number, number, number, number]> = [
      [-3.4, 3.8, 3.2, -1.2],
      [3.4, 3.8, -3.1, -1.1],
      [-2.8, 1.4, 2.5, 2.4],
      [2.8, 1.4, -2.6, 2.1],
    ];
    droneCoords.forEach(([dx, dy, vx, vy], idx) => {
      engine.spawnEntity({
        name: `RacerDrone${idx + 1}`,
        tag: 'disc',
        materialId: idx % 2 === 0 ? 'rubber' : 'energy',
        shape: 'sphere',
        x: dx,
        y: dy,
        vx,
        vy,
        radius: 0.36,
        behavior: 'patrol',
      });
    });
    const ctrlTpl = SCRIPT_TEMPLATES.find((t) => t.id === 'controller');
    if (ctrlTpl) {
      const { asset } = engine.scripts.addScript(`${ctrlTpl.className}.ts`, ctrlTpl.source);
      engine.scripts.attach(playerId, asset.id);
    }
    const ring = engine.addTriggerZone(0, 2.7, 1.25, 'emit_burst', 'PulseRing');
    engine.rules.add({ name: 'Ring Surge', when: 'trigger_enter', filterId: ring.id, then: 'score_add', value: 20 });
    engine.rules.add({ name: 'Clash Score', when: 'collision_heavy', then: 'score_add', value: 12 });
    engine.rules.add({ name: 'Pulse Wave', when: 'key_space', then: 'impulse_up', value: 6.5 });
    return meta;
  }

  // pendulum
  engine.goalConfig = { enabled: true, targetScore: 60, timeLimitSec: 60 };
  const pivotL = engine.spawnEntity({
    name: 'PivotLeft',
    tag: 'landmark',
    materialId: 'stone',
    shape: 'box',
    x: -1.6,
    y: 5.3,
    radius: 0.34,
    isStatic: true,
  });
  const pivotR = engine.spawnEntity({
    name: 'PivotRight',
    tag: 'landmark',
    materialId: 'stone',
    shape: 'box',
    x: 1.6,
    y: 5.3,
    radius: 0.34,
    isStatic: true,
  });
  const bobL = engine.spawnEntity({
    name: 'PendulumA',
    tag: 'disc',
    materialId: 'metal',
    shape: 'sphere',
    x: -4.1,
    y: 3.3,
    vx: 1.4,
    vy: 0,
    radius: 0.46,
    behavior: 'active',
  });
  const bobR = engine.spawnEntity({
    name: 'PendulumB',
    tag: 'disc',
    materialId: 'energy',
    shape: 'sphere',
    x: 3.9,
    y: 3.1,
    vx: -1.2,
    vy: 0,
    radius: 0.46,
    behavior: 'active',
  });
  const targetBall = engine.spawnEntity({
    name: 'CoreOrb',
    tag: 'prop',
    materialId: 'rubber',
    shape: 'sphere',
    x: 0,
    y: 1.5,
    radius: 0.42,
    behavior: 'active',
  });
  engine.joints.add({ aId: pivotL, bId: bobL, kind: 'distance', restLength: 3.1, stiffness: 0.95, damping: 0.12 });
  engine.joints.add({ aId: pivotR, bId: bobR, kind: 'distance', restLength: 3.1, stiffness: 0.95, damping: 0.12 });
  const centerSensor = engine.addTriggerZone(0, 2.2, 1.0, 'emit_burst', 'ResonanceCore');
  engine.rules.add({ name: 'Pulse Score', when: 'trigger_enter', filterId: centerSensor.id, then: 'score_add', value: 15 });
  engine.rules.add({ name: 'Impact Energy', when: 'collision_heavy', filterId: targetBall, then: 'emit_burst', value: 14 });
  engine.rules.add({ name: 'Space Kick', when: 'key_space', then: 'impulse_up', value: 6.2 });
  return meta;
}
