import assert from 'node:assert/strict';
import test from 'node:test';
import { EcsWorld } from './ecs';
import { RenderPipeline, selectTerrainLod } from './renderPipeline';
import { RngStreams } from './rng';
import { SpatialHash2D, type SpatialBody } from './spatialHash';

test('RngStreams isolates subsystem sequences deterministically', () => {
  const a = new RngStreams(1042);
  const b = new RngStreams(1042);

  // Pull heavily from weather & fx in A only
  for (let i = 0; i < 25; i++) {
    a.stream('weather').next();
    a.stream('fx').range(0, 100);
  }

  // World & gameplay streams must still match B identically
  assert.equal(a.stream('world').next(), b.stream('world').next());
  assert.equal(a.stream('gameplay').int(1, 50), b.stream('gameplay').int(1, 50));
  assert.equal(a.summary().weather, 25);
  assert.equal(b.summary().weather, 0);
});

test('SpatialHash2D queries local candidates and resolves solid impulse collisions', () => {
  const hash = new SpatialHash2D<SpatialBody>(10);
  const a: SpatialBody = { id: 1, x: 0, y: 0, radius: 3, vx: 10, vy: 0, invMass: 1, restitution: 1 };
  const b: SpatialBody = { id: 2, x: 4, y: 0, radius: 3, vx: -10, vy: 0, invMass: 1, restitution: 1 };
  const far: SpatialBody = { id: 3, x: 80, y: 80, radius: 2, vx: 0, vy: 0, invMass: 0 };

  hash.insert(a);
  hash.insert(b);
  hash.insert(far);

  const nearby = hash.queryRadius(2, 0, 5);
  assert.deepEqual(
    nearby.map((item) => item.id).sort((x, y) => x - y),
    [1, 2]
  );

  const events = hash.resolveAllPairs();
  assert.equal(events.length, 1);
  // Bodies must be pushed apart so overlap is eliminated
  assert.ok(b.x - a.x >= 5.99);
  // Equal-mass elastic head-on collision swaps velocities
  assert.ok((a.vx ?? 0) < -9.5);
  assert.ok((b.vx ?? 0) > 9.5);
});

test('EcsWorld supports CRUD, component queries, and JSON round-trip validation', () => {
  const world = new EcsWorld();
  const id = world.createEntity('Player', 'player');
  world.setComponent(id, 'transform', { x: 12, y: 1, z: -8, rotY: 0.5, scale: 1 });
  world.setComponent(id, 'physics', {
    vx: 0,
    vy: 0,
    vz: 0,
    radius: 1.5,
    invMass: 1,
    restitution: 0.3,
  });
  world.setComponent(id, 'render', { kind: 'mesh', color: '#e88d2a', visible: true });

  const id2 = world.createEntity('Marker', 'landmark');
  world.setComponent(id2, 'transform', { x: 4, y: 0, z: 2, rotY: 0, scale: 1 });

  assert.deepEqual(world.query('transform', 'physics'), [id]);
  assert.equal(world.listAll('landmark').length, 1);

  const exported = world.exportScene('alpencore', 1042);
  const restored = new EcsWorld();
  const res = restored.importScene(exported);
  assert.equal(res.ok, true);
  assert.equal(restored.count, 2);
  assert.equal(restored.getComponent(id, 'transform')?.x, 12);
  assert.equal(restored.importScene({ version: 99 }).ok, false);
});

test('RenderPipeline executes enabled passes and selectTerrainLod scales by distance', () => {
  assert.equal(selectTerrainLod(20).label, 'High');
  assert.equal(selectTerrainLod(60).label, 'Med');
  assert.equal(selectTerrainLod(120).label, 'Low');

  const pipe = new RenderPipeline();
  const ran: string[] = [];
  pipe.register('terrain', 'Terrain', () => ran.push('terrain'), true);
  pipe.register('fx', 'FX', () => ran.push('fx'), false);
  pipe.executeAll();
  assert.deepEqual(ran, ['terrain']);

  pipe.setEnabled('fx', true);
  ran.length = 0;
  pipe.executeAll();
  assert.deepEqual(ran, ['terrain', 'fx']);
  assert.equal(pipe.summary().length, 2);
});
