import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AdaptiveDprController,
  AlpenEngine,
  AnimationSystem,
  applyAiScenePlan,
  buildStandaloneGameHtml,
  createEntityFsm,
  decodeProjectFromHash,
  EcsWorld,
  encodeProjectToHash,
  executeEngineCommand,
  formatRuleSummary,
  InputActionMap,
  JointSolver,
  loadStarterScene,
  ParticleSystem,
  raycastBodies2D,
  ReplayBuffer,
  RngStreams,
  RuleSystem,
  runEngineBenchmark,
  SceneGraph,
  SoaPhysicsKernel,
  stepEntityFsm,
  SwarmRuntime,
  SystemScheduler,
  TriggerSystem,
} from './index';

test('SceneGraph resolves hierarchical world transforms and blocks cyclic parenting', () => {
  const ecs = new EcsWorld();
  const sg = new SceneGraph();
  const parent = ecs.createEntity('Parent', 'rig');
  const child = ecs.createEntity('Child', 'prop');
  ecs.setComponent(parent, 'transform', { x: 10, y: 2, z: 0, rotY: Math.PI / 2, scale: 2 });
  ecs.setComponent(child, 'transform', { x: 1, y: 3, z: 0, rotY: 0, scale: 0.5 });

  assert.equal(sg.setParent(child, parent).ok, true);
  assert.equal(sg.setParent(parent, child).ok, false);

  const world = sg.computeWorldTransform(ecs, child);
  assert.ok(Math.abs(world.x - 10) < 1e-6);
  assert.ok(Math.abs(world.y - 8) < 1e-6);
  assert.ok(Math.abs(world.z - 2) < 1e-6);
  assert.equal(world.scale, 1);
});

test('SystemScheduler sorts phases topologically and rejects dependency cycles', () => {
  const sched = new SystemScheduler<{ log: string[] }>();
  sched.register({ id: 'sync', label: 'Sync', phase: 'sync', execute: (c) => c.log.push('sync') });
  sched.register({ id: 'input', label: 'Input', phase: 'input', execute: (c) => c.log.push('input') });
  sched.register({
    id: 'phys',
    label: 'Physics',
    phase: 'physics',
    after: ['input'],
    execute: (c) => c.log.push('phys'),
  });

  const ctx = { log: [] as string[] };
  sched.step(ctx, 1 / 60);
  assert.deepEqual(ctx.log, ['input', 'phys', 'sync']);

  const bad = sched.register({
    id: 'cycleA',
    label: 'Cycle A',
    phase: 'logic',
    after: ['cycleB'],
    execute: () => {},
  });
  assert.equal(bad.ok, true);
  const bad2 = sched.register({
    id: 'cycleB',
    label: 'Cycle B',
    phase: 'logic',
    after: ['cycleA'],
    execute: () => {},
  });
  assert.equal(bad2.ok, false);
});

test('InputActionMap tracks edge transitions and virtual mobile axes', () => {
  const input = new InputActionMap();
  input.setVirtualAxis(0.8, -0.5);
  input.setVirtualAction('primary', true);
  const s1 = input.sampleTick();
  assert.equal(s1.moveX, 0.8);
  assert.equal(s1.actions.primary.justPressed, true);
  assert.equal(s1.actions.primary.held, true);

  const s2 = input.sampleTick();
  assert.equal(s2.actions.primary.justPressed, false);
  assert.equal(s2.actions.primary.held, true);

  input.setVirtualAction('primary', false);
  const s3 = input.sampleTick();
  assert.equal(s3.actions.primary.justReleased, true);
});

test('Entity FSM transitions deterministically using integer tick counters', () => {
  const fsm = createEntityFsm('idle');
  const log: Array<{ tick: number; entityId: number; from: any; to: any; reason: string }> = [];
  stepEntityFsm(1, fsm, 10, 320, true, log);
  assert.equal(fsm.state, 'stun');
  for (let t = 11; t < 60; t++) {
    stepEntityFsm(1, fsm, t, 0, false, log);
  }
  assert.equal(fsm.state, 'idle');
  assert.equal(log.length, 2);
});

test('AlpenEngine runs deterministically, round-trips projects, and passes self-test', () => {
  const engA = new AlpenEngine(777, true);
  const engB = new AlpenEngine(777, true);
  engA.audioEnabled = false;
  engB.audioEnabled = false;

  for (let i = 0; i < 45; i++) {
    engA.stepFixed(1 / 60);
    engB.stepFixed(1 / 60);
  }
  assert.equal(engA.computeChecksum(), engB.computeChecksum());

  const report = engA.runSelfTest();
  assert.equal(report.passedCount, report.totalCount);

  const proj = engA.exportProject();
  assert.equal(proj.version, 2);
  const restored = new AlpenEngine(1, false);
  const imp = restored.importProject(proj);
  assert.equal(imp.ok, true);
  assert.equal(restored.bodies.size, engA.bodies.size);
  assert.equal(restored.joints.list().length, engA.joints.list().length);
  assert.equal(restored.triggers.list().length, engA.triggers.list().length);
});

test('ParticleSystem bursts deterministically and decays cleanly under gravity', () => {
  const pa = new ParticleSystem(64);
  const pb = new ParticleSystem(64);
  pa.emitBurst(new RngStreams(42).stream('fx'), { x: 0, y: 2, count: 16, preset: 'spark' });
  pb.emitBurst(new RngStreams(42).stream('fx'), { x: 0, y: 2, count: 16, preset: 'spark' });
  assert.equal(pa.count, 16);
  assert.deepEqual(pa.items[0], pb.items[0]);

  for (let i = 0; i < 120; i++) pa.step(1 / 60, 9.8, 0);
  assert.equal(pa.count, 0);
});

test('JointSolver pulls spring-linked bodies toward rest length deterministically', () => {
  const solver = new JointSolver();
  const bodies = new Map([
    [1, { id: 1, x: 0, y: 2, vx: 0, vy: 0, invMass: 0, isStatic: true }],
    [2, { id: 2, x: 4, y: 2, vx: 0, vy: 0, invMass: 1, isStatic: false }],
  ]);
  const res = solver.add({ aId: 1, bId: 2, kind: 'distance', restLength: 2, stiffness: 0.9, damping: 0.2 });
  assert.equal(res.ok, true);
  solver.solve(bodies, 1 / 60);
  assert.ok(bodies.get(2)!.x < 4);
  assert.ok(Math.abs(bodies.get(2)!.x - 2) < 0.35);
});

test('AnimationSystem samples keyframe presets deterministically by tick', () => {
  const anim = new AnimationSystem();
  const targets = new Map([[1, { id: 1, x: 0, y: 1, angle: 0 }]]);
  anim.attachPreset(1, 'bob', 1);
  for (let t = 0; t < 50; t++) anim.step(targets);
  assert.ok(targets.get(1)!.y > 1.4);
  for (let t = 0; t < 50; t++) anim.step(targets);
  assert.ok(Math.abs(targets.get(1)!.y - 1.0) < 0.05);
});

test('TriggerSystem fires enter/exit edges and raycastBodies2D finds closest hit', () => {
  const ts = new TriggerSystem();
  const zone = ts.add({ label: 'Pad', x: 0, y: 1, radius: 1.0, action: 'impulse_up' });
  const body = { id: 1, x: 0.2, y: 1.0, radius: 0.4, isStatic: false };
  const wp = new Map([[1, { x: body.x, y: body.y }]]);
  const ev1 = ts.step(1, [body], wp);
  assert.equal(ev1.length, 1);
  assert.equal(ev1[0].phase, 'enter');
  assert.equal(zone.fireCount, 1);

  wp.set(1, { x: 5, y: 1 });
  const ev2 = ts.step(2, [body], wp);
  assert.equal(ev2.length, 1);
  assert.equal(ev2[0].phase, 'exit');

  const hit = raycastBodies2D(-3, 1, 1, 0, 10, [body], new Map([[1, { x: 1, y: 1 }]]));
  assert.ok(hit !== null);
  assert.equal(hit!.entityId, 1);
  assert.ok(hit!.distance > 3.5 && hit!.distance < 3.7);
});

test('AlpenEngine supports Edit/Play snapshot restore, undo/redo, prefabs, and command console', () => {
  const eng = new AlpenEngine(909, true);
  eng.audioEnabled = false;
  const baseline = eng.computeChecksum();

  // Edit/Play restore
  eng.enterPlayMode();
  for (let i = 0; i < 25; i++) eng.stepFixed(1 / 60);
  assert.notEqual(eng.computeChecksum(), baseline);
  eng.stopPlayMode();
  assert.equal(eng.mode, 'edit');
  assert.equal(eng.computeChecksum(), baseline);

  // Undo / Redo + Prefab
  const initialCount = eng.bodies.size;
  const spawnRes = executeEngineCommand(eng, 'spawn metal box 1 3');
  assert.equal(spawnRes.kind, 'ok');
  assert.equal(eng.bodies.size, initialCount + 1);
  assert.equal(eng.undo(), true);
  assert.equal(eng.bodies.size, initialCount);
  assert.equal(eng.redo(), true);
  assert.equal(eng.bodies.size, initialCount + 1);

  const pf = eng.savePrefabFromEntity(Array.from(eng.bodies.keys())[0], 'SavedBox');
  assert.ok(pf !== null);
  const stamped = eng.stampPrefab(pf!.id, 0, 4);
  assert.ok(stamped !== null);

  const st = executeEngineCommand(eng, 'selftest');
  assert.equal(st.kind, 'ok');

  const bm = executeEngineCommand(eng, 'benchmark 120 15');
  assert.equal(bm.kind, 'ok');
});

test('SoaPhysicsKernel resolves dense collisions deterministically with compact TypedArray memory', () => {
  const build = () => {
    const k = new SoaPhysicsKernel({ capacity: 128, minX: -8, maxX: 8, minY: 0, maxY: 12, cellSize: 1.0 });
    const rng = new RngStreams(5150).stream('gameplay');
    for (let i = 0; i < 80; i++) {
      k.addBody(rng.range(-7, 7), rng.range(1, 11), rng.range(-5, 5), rng.range(-2, 4), 0.42);
    }
    return k;
  };
  const a = build();
  const b = build();
  for (let t = 0; t < 30; t++) {
    a.step(1 / 60);
    b.step(1 / 60);
  }
  assert.equal(a.computeChecksum(), b.computeChecksum());
  assert.ok(a.byteLength > 0 && a.byteLength < 64 * 1024);
  for (let i = 0; i < a.count; i++) {
    assert.ok(Number.isFinite(a.x[i]) && Number.isFinite(a.y[i]));
  }
});

test('AdaptiveDprController applies hysteresis and locks DPR on software WebGL', () => {
  const gpuCtrl = new AdaptiveDprController({
    minDpr: 0.9,
    maxDpr: 2.0,
    initialDpr: 2.0,
    cooldownFrames: 10,
    downshiftThresholdMs: 20,
    upshiftThresholdMs: 12,
  });
  let downshifted = false;
  for (let i = 0; i < 25; i++) {
    const next = gpuCtrl.recordFrame(32);
    if (next !== null && next < 2.0) downshifted = true;
  }
  assert.equal(downshifted, true);
  assert.ok(gpuCtrl.currentDpr < 2.0 && gpuCtrl.currentDpr >= 0.9);

  const swCtrl = new AdaptiveDprController({ isSoftwareGl: true, maxDpr: 2.0 });
  assert.equal(swCtrl.currentDpr, 1.0);
  assert.equal(swCtrl.recordFrame(50), null);
});

test('runEngineBenchmark compares SpatialHash2D and SoaPhysicsKernel deterministically', () => {
  const report = runEngineBenchmark(120, 15, 2048);
  assert.equal(report.results.length, 2);
  assert.ok(report.speedupX > 0);
  assert.equal(report.results[1].deterministic, true);
});

test('SwarmRuntime falls back cleanly to main thread with deterministic dual-run checksums', () => {
  const run = () => {
    const sw = new SwarmRuntime();
    sw.start(120, 4242, 9.8);
    assert.equal(sw.active, true);
    assert.equal(sw.mode, 'main');
    assert.equal(sw.count, 120);
    for (let i = 0; i < 20; i++) {
      sw.step(1 / 60);
    }
    const snap = sw.getSnapshot();
    const out = {
      checksum: snap.checksum,
      tick: snap.tick,
      memoryBytes: snap.memoryBytes,
      x0: snap.x[0],
      y0: snap.y[0],
      len: snap.speed.length,
    };
    sw.burst(0, 1.5, 12);
    sw.step(1 / 60);
    const afterBurst = sw.getSnapshot().checksum;
    sw.stop();
    assert.equal(sw.active, false);
    assert.equal(sw.count, 0);
    assert.equal(sw.getSnapshot().count, 0);
    return { ...out, afterBurst };
  };

  const a = run();
  const b = run();
  assert.equal(a.checksum, b.checksum);
  assert.equal(a.afterBurst, b.afterBurst);
  assert.equal(a.tick, 20);
  assert.equal(a.len, 120);
  assert.ok(a.memoryBytes > 0);
  assert.notEqual(a.checksum, a.afterBurst);
});

test('buildStandaloneGameHtml produces self-contained HTML with escaped snapshot data', () => {
  const eng = new AlpenEngine(123, true);
  eng.audioEnabled = false;
  const proj = eng.exportProject();
  if (proj.scene.entities.length > 0) {
    proj.scene.entities[0].name = 'Bad</script>Name';
  }
  const html = buildStandaloneGameHtml(proj, 'Test <Game> Build');
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('SNAPSHOT'));
  assert.ok(html.includes('playFoley'));
  assert.ok(html.includes('touch'));
  // Embedded JSON must not contain a raw closing </script> tag inside SNAPSHOT payload
  const snapIdx = html.indexOf('const SNAPSHOT = ');
  assert.ok(snapIdx > 0);
  const scriptEndIdx = html.indexOf('</script>', snapIdx);
  const payload = html.slice(snapIdx, scriptEndIdx);
  assert.equal(payload.includes('Bad</script>Name'), false);
  assert.ok(payload.includes('Bad<\\/script>Name'));
  assert.ok(html.includes('<title>Test Game Build</title>'));
});

test('Command console supports swarm, lighting, gizmo, and exporthtml commands with validation', () => {
  const eng = new AlpenEngine(321, true);
  eng.audioEnabled = false;
  const events: string[] = [];
  const hooks = {
    onSetSwarm: (count: number, mode?: 'worker' | 'main') => events.push(`swarm:${count}:${mode ?? 'auto'}`),
    onSetLighting: (preset: 'studio' | 'sunset' | 'arctic' | 'wireframe') => events.push(`lighting:${preset}`),
    onSetGizmo: (mode: 'off' | 'translate' | 'rotate') => events.push(`gizmo:${mode}`),
    onExportHtml: () => events.push('exporthtml'),
  };

  assert.equal(executeEngineCommand(eng, 'swarm 300 main', hooks).kind, 'ok');
  assert.equal(executeEngineCommand(eng, 'swarm off', hooks).kind, 'ok');
  assert.equal(executeEngineCommand(eng, 'lighting sunset', hooks).kind, 'ok');
  assert.equal(executeEngineCommand(eng, 'lighting neon', hooks).kind, 'error');
  assert.equal(executeEngineCommand(eng, 'gizmo rotate', hooks).kind, 'ok');
  assert.equal(executeEngineCommand(eng, 'gizmo scale', hooks).kind, 'error');
  assert.equal(executeEngineCommand(eng, 'exporthtml', hooks).kind, 'ok');

  assert.deepEqual(events, [
    'swarm:300:main',
    'swarm:0:auto',
    'lighting:sunset',
    'gizmo:rotate',
    'exporthtml',
  ]);
});

test('RuleSystem evaluates rules deterministically and round-trips through project snapshots', () => {
  const rs = new RuleSystem();
  const r = rs.add({ name: 'Hit Score', when: 'collision_heavy', then: 'score_add', value: 25 });
  assert.ok(formatRuleSummary(r).includes('Score +25'));
  assert.equal(rs.match('collision_heavy', 10, 0).length, 1);
  assert.equal(rs.match('trigger_enter', 11, 1).length, 0);

  const eng = new AlpenEngine(55, true);
  eng.audioEnabled = false;
  eng.rules.add({ name: 'Tick Bonus', when: 'tick_interval', intervalTicks: 10, then: 'score_add', value: 50 });
  eng.goalConfig = { enabled: true, targetScore: 100, timeLimitSec: 30 };
  eng.enterPlayMode();
  for (let i = 0; i < 20; i++) eng.stepFixed(1 / 60);
  assert.equal(eng.score, 100);
  assert.equal(eng.goalStatus, 'won');

  const proj = eng.exportProject();
  const restored = new AlpenEngine(1, false);
  assert.equal(restored.importProject(proj).ok, true);
  assert.equal(restored.rules.list().length, 1);
  assert.equal(restored.goalConfig.targetScore, 100);
});

test('loadStarterScene populates pinball, dominoes, and pendulum scenes with valid state', () => {
  const eng = new AlpenEngine(88, true);
  eng.audioEnabled = false;
  for (const id of ['pinball', 'dominoes', 'pendulum', 'starter'] as const) {
    loadStarterScene(eng, id);
    assert.ok(eng.bodies.size >= 4);
    assert.equal(eng.runSelfTest().passedCount, eng.runSelfTest().totalCount);
  }
  loadStarterScene(eng, 'pinball');
  assert.equal(eng.lightingPreset, 'sunset');
  assert.equal(eng.goalConfig.enabled, true);
  assert.ok(eng.rules.list().length >= 3);
  const html = buildStandaloneGameHtml(eng.exportProject(), 'Pinball Demo');
  assert.ok(html.includes('goalBanner'));
  assert.ok(html.includes('LIGHTING'));
  assert.ok(html.includes('runRules'));
});

test('ReplayBuffer records, scrubs, and detects checksum drift cleanly', () => {
  const eng = new AlpenEngine(101, true);
  eng.audioEnabled = false;
  const buf = new ReplayBuffer(20, 2);
  eng.enterPlayMode();
  for (let i = 0; i < 12; i++) {
    eng.stepFixed(1 / 60);
    buf.record(eng.tick, eng.computeChecksum(), eng.score, eng.lastCollisions, eng.exportProject());
  }
  assert.ok(buf.length >= 4);
  const f0 = buf.getFrame(0)!;
  assert.equal(buf.diffChecksum(0, f0.checksum)?.matched, true);
  assert.equal(buf.diffChecksum(0, 'DEADBEEF')?.matched, false);
});

test('Share URL encoder round-trips EngineProjectSnapshot safely', () => {
  const eng = new AlpenEngine(202, true);
  eng.audioEnabled = false;
  loadStarterScene(eng, 'dominoes');
  const snap = eng.exportProject();
  const enc = encodeProjectToHash(snap);
  assert.equal(enc.ok, true);
  if (enc.ok) {
    const decoded = decodeProjectFromHash(enc.hash);
    assert.ok(decoded !== null);
    assert.equal(decoded!.lightingPreset, 'arctic');
    assert.equal(decoded!.scene.entities.length, snap.scene.entities.length);
  }
  assert.equal(decodeProjectFromHash('#invalid=xyz'), null);
});

test('applyAiScenePlan validates bounds, spawns entities/joints/triggers/rules, and supports undo', () => {
  const eng = new AlpenEngine(303, true);
  eng.audioEnabled = false;
  const beforeCount = eng.bodies.size;
  const res = applyAiScenePlan(eng, {
    sceneTitle: 'Moon Arena',
    gravity: 4.5,
    lightingPreset: 'sunset',
    goal: { enabled: true, targetScore: 80, timeLimitSec: 40 },
    entities: [
      { name: 'Orb1', material: 'energy', shape: 'sphere', x: -99, y: 2.5, radius: 0.4 },
      { name: 'Orb2', material: 'rubber', shape: 'sphere', x: 1.5, y: 2.5, radius: 0.4 },
    ],
    joints: [{ aIndex: 0, bIndex: 1, kind: 'spring' }],
    triggers: [{ label: 'Pad', x: 0, y: 1.2, radius: 0.9, action: 'impulse_up' }],
    rules: [{ name: 'Score', when: 'trigger_enter', then: 'score_add', value: 20 }],
  });
  assert.equal(res.title, 'Moon Arena');
  assert.equal(eng.bodies.size, 2);
  assert.equal(eng.gravity, 4.5);
  assert.equal(eng.lightingPreset, 'sunset');
  assert.equal(eng.joints.list().length, 1);
  assert.equal(eng.triggers.list().length, 1);
  assert.equal(eng.rules.list().length, 1);
  // Out-of-bounds x=-99 must be clamped inside world arena
  assert.ok(eng.bodies.get(res.spawnedIds[0])!.x >= -4.8);
  assert.equal(eng.undo(), true);
  assert.equal(eng.bodies.size, beforeCount);
});



