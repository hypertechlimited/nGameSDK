import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeAgentWorldChecksum,
  createAgentWorld,
  executeAgentTool,
} from './agentTools';
import {
  CameraShake,
  createSquashState,
  damp,
  HitStop,
  Spring1D,
  stepSquash,
  triggerSquash,
} from './kinematics';
import { combineMaterials, PHYSICAL_MATERIALS } from './materials';
import { SpatialHash2D, type SpatialBody } from './spatialHash';

test('Physical materials combine restitution/friction and SpatialHash applies friction spin', () => {
  const combo = combineMaterials(PHYSICAL_MATERIALS.rubber, PHYSICAL_MATERIALS.stone);
  assert.ok(combo.restitution > 0.3 && combo.restitution < 0.9);
  assert.ok(combo.friction > 0.35 && combo.friction < 0.6);

  const hash = new SpatialHash2D<SpatialBody>(20);
  const a: SpatialBody = {
    id: 1,
    x: 0,
    y: 0,
    radius: 6,
    vx: 10,
    vy: 25,
    angularVel: 0,
    invMass: 1,
    restitution: 0.7,
    friction: 0.5,
  };
  const b: SpatialBody = {
    id: 2,
    x: 10,
    y: 0,
    radius: 6,
    vx: -10,
    vy: -25,
    angularVel: 0,
    invMass: 1,
    restitution: 0.7,
    friction: 0.5,
  };
  hash.insert(a);
  hash.insert(b);
  const hits = hash.resolveAllPairs();
  assert.equal(hits.length, 1);
  assert.ok(hits[0].tangentialSpeed > 0);
  assert.ok(Math.abs(a.angularVel ?? 0) > 0);
});

test('Kinematics helpers converge cleanly and produce deterministic trauma shake', () => {
  const val = damp(0, 100, 12, 1 / 60);
  assert.ok(val > 0 && val < 100);

  const spring = new Spring1D(0, 220, 20);
  for (let i = 0; i < 120; i++) spring.step(1, 1 / 60);
  assert.ok(Math.abs(spring.value - 1) < 0.02);

  const squash = createSquashState();
  triggerSquash(squash, 0.3, Math.PI / 2);
  const deformed = stepSquash(squash, 1 / 60);
  assert.ok(deformed.scaleX < 1 && deformed.scaleY > 1);

  const shakeA = new CameraShake(10, 2);
  const shakeB = new CameraShake(10, 2);
  shakeA.addTrauma(0.6);
  shakeB.addTrauma(0.6);
  shakeA.step(1 / 60);
  shakeB.step(1 / 60);
  assert.equal(shakeA.offsetX, shakeB.offsetX);

  const hs = new HitStop();
  hs.trigger(0.05);
  assert.equal(hs.filterDt(0.02), 0);
  assert.ok(hs.isFrozen);
});

test('MCP agent tools enforce validation, determinism, and invariants', () => {
  const worldA = createAgentWorld(4242, true);
  const worldB = createAgentWorld(4242, true);

  const bad = executeAgentTool(worldA, 'spawn_entity', { name: '', radius: -5 });
  assert.equal(bad.ok, false);

  const r1 = executeAgentTool(worldA, 'step_simulation', { ticks: 40, gravity: 480 });
  const r2 = executeAgentTool(worldB, 'step_simulation', { ticks: 40, gravity: 480 });
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(computeAgentWorldChecksum(worldA), computeAgentWorldChecksum(worldB));

  const inv = executeAgentTool(worldA, 'run_invariants', {});
  assert.equal(inv.ok, true);
});

test('SpatialHash2D canonical pair sorting guarantees order-independent collision resolution', () => {
  const mkBodies = (): SpatialBody[] => [
    { id: 1, x: 10, y: 10, radius: 8, vx: 12, vy: 5, invMass: 1, restitution: 0.7, friction: 0.3 },
    { id: 2, x: 20, y: 10, radius: 8, vx: -8, vy: 2, invMass: 1, restitution: 0.7, friction: 0.3 },
    { id: 3, x: 15, y: 19, radius: 8, vx: 1, vy: -14, invMass: 1, restitution: 0.7, friction: 0.3 },
  ];

  const aList = mkBodies();
  const bList = mkBodies().reverse();

  const hA = new SpatialHash2D<SpatialBody>(24);
  const hB = new SpatialHash2D<SpatialBody>(24);
  for (const item of aList) hA.insert(item);
  for (const item of bList) hB.insert(item);

  const hitsA = hA.resolveAllPairs();
  const hitsB = hB.resolveAllPairs();
  assert.equal(hitsA.length, hitsB.length);

  for (const id of [1, 2, 3]) {
    const ba = aList.find((x) => x.id === id)!;
    const bb = bList.find((x) => x.id === id)!;
    assert.equal(ba.x, bb.x);
    assert.equal(ba.y, bb.y);
    assert.equal(ba.vx, bb.vx);
    assert.equal(ba.vy, bb.vy);
  }
});

test('auditProceduralAsset enforces grounding, roughness contrast, and finite geometry gates', async () => {
  const THREE = await import('three');
  const { auditProceduralAsset } = await import('./assetAuditor');

  const grp = new THREE.Group();
  const matMatte = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.05 });
  const matMetal = new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.9 });
  for (let i = 0; i < 6; i++) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), i % 2 === 0 ? matMatte : matMetal);
    mesh.position.set(i * 0.2, 0.25, 0); // bottom sits flush at y = 0
    grp.add(mesh);
  }

  const report = auditProceduralAsset(grp);
  assert.equal(report.passedCount, report.totalCount);
  assert.equal(report.minY, 0);
  assert.ok(report.roughnessRange >= 0.69);

  // Floating model must fail the grounding gate
  grp.position.y = 0.5;
  const floatingReport = auditProceduralAsset(grp);
  assert.equal(floatingReport.checks.find((c) => c.id === 'grounding')?.passed, false);
});
