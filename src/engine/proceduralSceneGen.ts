/**
 * Offline Deterministic Procedural Scene Blueprint Generator (AlpenCore SDK).
 * Enables zero-backend scene synthesis on static hosts (e.g. GitHub Pages)
 * using seeded PRNG streams and prompt keyword matching.
 */
import type { AiSceneEntitySpec, AiScenePlan, AiSceneRuleSpec, AiSceneTriggerSpec } from './aiScenePlan';
import type { PhysicalMaterialId } from './materials';
import { RngStreams } from './rng';

function hashPrompt(prompt: string, seed: number): number {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < prompt.length; i++) {
    h ^= prompt.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h || 2048;
}

export function generateProceduralScenePlan(prompt: string, seed = 2048): AiScenePlan {
  const clean = prompt.trim() || 'Interactive physics arena';
  const lower = clean.toLowerCase();
  const rng = new RngStreams(hashPrompt(lower, seed)).stream('world');

  const lightingPreset: AiScenePlan['lightingPreset'] = /sunset|dusk|lava|neon|retro/.test(lower)
    ? 'sunset'
    : /moon|arctic|snow|ice|winter|alpine/.test(lower)
    ? 'arctic'
    : /wire|grid|cyber|blueprint|matrix/.test(lower)
    ? 'wireframe'
    : 'studio';

  const gravity = /moon|low[- ]?gravity|float|zero[- ]?g|space/.test(lower)
    ? /zero[- ]?g|space/.test(lower)
      ? 2.2
      : 3.6
    : /heavy|jupiter|high[- ]?gravity/.test(lower)
    ? 14.5
    : 9.8;

  const entities: AiSceneEntitySpec[] = [];
  const joints: AiScenePlan['joints'] = [];
  const triggers: AiSceneTriggerSpec[] = [];
  const rules: AiSceneRuleSpec[] = [];

  if (/pinball|bumper|flipper|bounce/.test(lower)) {
    entities.push(
      { name: 'PinBall', material: 'rubber', shape: 'sphere', x: -2.4, y: 4.8, vx: 3.8, vy: 1.2, radius: 0.36 },
      { name: 'SparkOrb', material: 'energy', shape: 'sphere', x: 2.3, y: 4.5, vx: -3.2, vy: 0.9, radius: 0.34 }
    );
    const bumperCoords: Array<[number, number]> = [
      [-1.9, 3.2],
      [0, 4.1],
      [1.9, 3.2],
      [0, 2.0],
    ];
    bumperCoords.forEach(([bx, by], idx) => {
      entities.push({
        name: `Bumper${idx + 1}`,
        material: 'energy',
        shape: 'sphere',
        x: bx,
        y: by,
        radius: 0.44,
        isStatic: true,
      });
    });
    triggers.push(
      { label: 'LeftPad', x: -3.4, y: 0.9, radius: 0.9, action: 'impulse_up' },
      { label: 'RightPad', x: 3.4, y: 0.9, radius: 0.9, action: 'impulse_up' }
    );
    rules.push(
      { name: 'Bumper Hit', when: 'collision_heavy', then: 'score_add', value: 15 },
      { name: 'Pad Boost', when: 'trigger_enter', then: 'score_add', value: 10 },
      { name: 'Flipper Kick', when: 'key_space', then: 'impulse_up', value: 7.2 }
    );
    return {
      sceneTitle: 'Procedural Pinball Arena',
      summary: 'Offline generated pinball bumpers, launch pads, and scoring rules.',
      gravity,
      lightingPreset,
      goal: { enabled: true, targetScore: 120, timeLimitSec: 60 },
      entities,
      triggers,
      rules,
    };
  }

  if (/domino|chain|crate|tower|stack|knock/.test(lower)) {
    entities.push({
      name: 'Striker',
      material: 'metal',
      shape: 'sphere',
      x: -4.3,
      y: 0.55,
      vx: 7.6,
      vy: 0,
      radius: 0.5,
    });
    const count = 7;
    for (let i = 0; i < count; i++) {
      entities.push({
        name: `Block${i + 1}`,
        material: i % 2 === 0 ? 'wood' : 'stone',
        shape: 'box',
        x: -2.1 + i * 0.95,
        y: 0.6,
        radius: 0.42,
      });
    }
    triggers.push({ label: 'FinishGate', x: 4.3, y: 0.9, radius: 1.0, action: 'emit_burst' });
    rules.push(
      { name: 'Chain Knock', when: 'collision_heavy', then: 'score_add', value: 10 },
      { name: 'Gate Victory', when: 'trigger_enter', then: 'win_game', value: 1 },
      { name: 'Space Surge', when: 'key_space', then: 'impulse_up', value: 5.5 }
    );
    return {
      sceneTitle: 'Procedural Domino Cascade',
      summary: 'Offline generated striker sphere, timber/stone chain, and finish gate.',
      gravity,
      lightingPreset,
      goal: { enabled: true, targetScore: 60, timeLimitSec: 35 },
      entities,
      triggers,
      rules,
    };
  }

  if (/pendulum|swing|tether|chain|bridge/.test(lower)) {
    entities.push(
      { name: 'PivotA', material: 'stone', shape: 'box', x: -1.7, y: 5.1, radius: 0.34, isStatic: true },
      { name: 'PivotB', material: 'stone', shape: 'box', x: 1.7, y: 5.1, radius: 0.34, isStatic: true },
      { name: 'BobA', material: 'metal', shape: 'sphere', x: -4.0, y: 3.1, vx: 1.6, vy: 0, radius: 0.46 },
      { name: 'BobB', material: 'energy', shape: 'sphere', x: 3.9, y: 3.0, vx: -1.4, vy: 0, radius: 0.46 },
      { name: 'TargetOrb', material: 'rubber', shape: 'sphere', x: 0, y: 1.4, radius: 0.42 }
    );
    joints.push(
      { aIndex: 0, bIndex: 2, kind: 'distance' },
      { aIndex: 1, bIndex: 3, kind: 'distance' }
    );
    triggers.push({ label: 'ResonanceRing', x: 0, y: 2.1, radius: 1.0, action: 'emit_burst' });
    rules.push(
      { name: 'Pulse Score', when: 'trigger_enter', then: 'score_add', value: 15 },
      { name: 'Impact Burst', when: 'collision_heavy', then: 'emit_burst', value: 14 },
      { name: 'Space Kick', when: 'key_space', then: 'impulse_up', value: 6.2 }
    );
    return {
      sceneTitle: 'Procedural Pendulum Rig',
      summary: 'Offline generated twin distance-tethered pendulums with central target.',
      gravity,
      lightingPreset,
      goal: { enabled: true, targetScore: 80, timeLimitSec: 50 },
      entities,
      joints,
      triggers,
      rules,
    };
  }

  // Generic balanced obstacle/sandbox arena seeded deterministically
  const mats: PhysicalMaterialId[] = ['rubber', 'metal', 'wood', 'energy', 'snow'];
  const shapes: Array<'sphere' | 'box' | 'capsule'> = ['sphere', 'box', 'capsule'];
  for (let i = 0; i < 6; i++) {
    const x = Number((-3.5 + i * 1.4 + rng.range(-0.2, 0.2)).toFixed(2));
    const y = Number(rng.range(1.6, 4.6).toFixed(2));
    entities.push({
      name: `Core${i + 1}`,
      material: mats[i % mats.length],
      shape: shapes[i % shapes.length],
      x,
      y,
      vx: Number(rng.range(-2.6, 2.6).toFixed(2)),
      vy: Number(rng.range(-0.4, 1.8).toFixed(2)),
      radius: Number(rng.range(0.34, 0.48).toFixed(2)),
    });
  }
  entities.push(
    { name: 'AnchorLeft', material: 'stone', shape: 'box', x: -2.2, y: 2.3, radius: 0.45, isStatic: true },
    { name: 'AnchorRight', material: 'stone', shape: 'box', x: 2.2, y: 2.3, radius: 0.45, isStatic: true }
  );
  joints.push({ aIndex: 0, bIndex: 1, kind: 'spring' });
  triggers.push(
    { label: 'LaunchPadA', x: -3.2, y: 0.9, radius: 0.95, action: 'impulse_up' },
    { label: 'GoalZone', x: 0, y: 4.5, radius: 0.95, action: 'emit_burst' },
    { label: 'LaunchPadB', x: 3.2, y: 0.9, radius: 0.95, action: 'impulse_up' }
  );
  rules.push(
    { name: 'Pad Bonus', when: 'trigger_enter', then: 'score_add', value: 15 },
    { name: 'Impact Burst', when: 'collision_heavy', then: 'score_add', value: 10 },
    { name: 'Space Jump', when: 'key_space', then: 'impulse_up', value: 6.5 }
  );

  return {
    sceneTitle: 'Procedural Sandbox Course',
    summary: `Offline seeded blueprint for "${clean.slice(0, 48)}".`,
    gravity,
    lightingPreset,
    goal: { enabled: true, targetScore: 100, timeLimitSec: 60 },
    entities,
    joints,
    triggers,
    rules,
  };
}
