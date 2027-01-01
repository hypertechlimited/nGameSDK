import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AlpenEngine,
  buildStandaloneGameHtml,
  compileVisualGraphToTs,
  FrameProfiler,
  ModelAssetLibrary,
  RapierPhysicsBackend,
  ScriptSystem,
  validateScriptDiagnostics,
  VISUAL_GRAPH_TEMPLATES,
  VisualGraphSystem,
} from './index';

test('All visual graph templates compile to valid GameBehaviour TypeScript', () => {
  const vg = new VisualGraphSystem();
  const scripts = new ScriptSystem();

  for (const tpl of VISUAL_GRAPH_TEMPLATES) {
    const graph = vg.createFromTemplate(tpl.id);
    const compiled = compileVisualGraphToTs(graph);
    assert.ok(compiled.source.includes('extends GameBehaviour'));
    const added = scripts.addScript(`${compiled.className}.ts`, compiled.source);
    assert.equal(
      added.error,
      null,
      `Visual graph template ${tpl.label} failed to compile: ${added.error}`
    );
  }
});

test('VisualGraphSystem blocks cyclic connections and disconnected node deletion cleans edges', () => {
  const vg = new VisualGraphSystem();
  const g = vg.createFromTemplate('scorer');
  // scorer has n_col -> n_imp -> n_pts -> n_spk
  const cycleRes = vg.connect(g.id, 'n_spk', 'n_imp');
  assert.equal(cycleRes.ok, false);
  assert.ok(cycleRes.error.toLowerCase().includes('cycle'));

  // Event root cannot receive input
  const rootRes = vg.connect(g.id, 'n_spk', 'n_col');
  assert.equal(rootRes.ok, false);

  const removed = vg.removeNode(g.id, 'n_pts');
  assert.equal(removed, true);
  const after = vg.get(g.id)!;
  assert.equal(after.edges.some((e) => e.fromNodeId === 'n_pts' || e.toNodeId === 'n_pts'), false);
});

test('Compiled visual graph executes end-to-end inside AlpenEngine Play mode and round-trips snapshots', () => {
  const eng = new AlpenEngine(42, false);
  eng.audioEnabled = false;
  const targetId = eng.spawnEntity({
    name: 'VisualSpinnerEntity',
    materialId: 'metal',
    x: 0,
    y: 2.0,
    isStatic: true,
  });

  const graph = eng.visualGraphs.createFromTemplate('spinner');
  const compiled = eng.visualGraphs.compile(graph.id)!;
  const added = eng.scripts.addScript(`${compiled.className}.ts`, compiled.source);
  assert.equal(added.error, null);
  eng.visualGraphs.linkScriptId(graph.id, added.asset.id);
  eng.scripts.attach(targetId, added.asset.id);

  // Round-trip through JSON project export/import
  const snapshot = eng.exportProject();
  const eng2 = new AlpenEngine(42, false);
  eng2.audioEnabled = false;
  const imp = eng2.importProject(snapshot);
  assert.equal(imp.ok, true);
  assert.equal(eng2.visualGraphs.count, 1);

  const beforeAngle = eng2.bodies.get(targetId)!.angle;
  eng2.enterPlayMode();
  for (let i = 0; i < 20; i++) eng2.stepFixed(1 / 60);
  const afterAngle = eng2.bodies.get(targetId)!.angle;
  assert.ok(afterAngle > beforeAngle + 0.5, 'Visual spinner graph should rotate entity in Play mode');
  eng2.stopPlayMode();
  assert.equal(eng2.bodies.get(targetId)!.angle, beforeAngle);
});

test('FrameProfiler records extended CPU/physics/GPU/draw-call/GC telemetry accurately', () => {
  const prof = new FrameProfiler(32);
  prof.setTelemetrySources('webgl-timer', 'heap-api');
  prof.recordExtended({
    frameMs: 14.2,
    simMs: 2.1,
    physicsMs: 1.4,
    renderMs: 4.5,
    gpuMs: 3.8,
    drawCalls: 28,
    triangles: 4200,
    heapMb: 42.0,
  });
  prof.recordExtended({
    frameMs: 19.6,
    simMs: 2.5,
    physicsMs: 1.7,
    renderMs: 5.2,
    gpuMs: 6.1,
    drawCalls: 34,
    triangles: 5100,
    heapMb: 38.5, // -3.5 MB drop triggers GC spike detection
  });

  const snap = prof.snapshot();
  assert.equal(snap.sampleCount, 2);
  assert.equal(snap.gpuSource, 'webgl-timer');
  assert.equal(snap.gcSource, 'heap-api');
  assert.equal(snap.gcSpikes, 1);
  assert.equal(snap.avgDrawCalls, 31);
  assert.ok(snap.avgPhysicsMs > 1.5);
  assert.ok(snap.avgGpuMs > 4.5);

  const hist = prof.getHistory(10);
  assert.equal(hist.length, 2);
  assert.equal(hist[1].gcSpike, 1);
  assert.ok(hist[1].gcDeltaKb < -1000);
});

test('VisualGraphSystem supports variables, If/Else branching, macros, undo/redo, and pulse instrumentation', () => {
  const vg = new VisualGraphSystem();
  const macro = vg.createFromTemplate('blank', 'Bonus Macro');
  const mEvent = vg.addNode(macro.id, 'event_start', 20, 20)!;
  const mPts = vg.addNode(macro.id, 'act_add_score', 240, 20)!;
  vg.updateNodeParam(macro.id, mPts.id, 'points', 25);
  assert.equal(vg.connect(macro.id, mEvent.id, mPts.id).ok, true);

  const g = vg.createFromTemplate('blank', 'Branch Test');
  const v = vg.addVariable(g.id, 'hits', 'number', 0)!;
  assert.ok(v.id);
  const evt = vg.addNode(g.id, 'event_fixed_update', 20, 20)!;
  const branch = vg.addNode(g.id, 'cond_branch', 240, 20)!;
  const tAct = vg.addNode(g.id, 'act_call_subgraph', 460, 0)!;
  vg.updateNodeParam(g.id, tAct.id, 'targetGraphName', 'Bonus Macro');
  const fAct = vg.addNode(g.id, 'act_emit_burst', 460, 120)!;

  assert.equal(vg.connect(g.id, evt.id, branch.id).ok, true);
  assert.equal(vg.connect(g.id, branch.id, tAct.id, 'true').ok, true);
  assert.equal(vg.connect(g.id, branch.id, fAct.id, 'false').ok, true);

  const compiled = vg.compile(g.id, { instrumentPulses: true })!;
  assert.ok(compiled.source.includes('public hits: number = 0;'));
  assert.ok(compiled.source.includes('if ('));
  assert.ok(compiled.source.includes('else {'));
  assert.ok(compiled.source.includes('this.world.addScore(25);'));
  assert.ok(compiled.source.includes('this.world.__pulseNode?.('));

  // Verify compiled output parses cleanly in ScriptSystem
  const scripts = new ScriptSystem();
  const res = scripts.addScript(`${compiled.className}.ts`, compiled.source);
  assert.equal(res.error, null, `Compiled branched graph error: ${res.error}`);

  // Verify undo/redo & removeNodes
  assert.equal(vg.canUndo(g.id), true);
  vg.removeNodes(g.id, [fAct.id]);
  assert.equal(vg.get(g.id)!.nodes.some((n) => n.id === fAct.id), false);
  assert.equal(vg.undo(g.id), true);
  assert.equal(vg.get(g.id)!.nodes.some((n) => n.id === fAct.id), true);
  assert.equal(vg.redo(g.id), true);
  assert.equal(vg.get(g.id)!.nodes.some((n) => n.id === fAct.id), false);
});

test('buildStandaloneGameHtml bundles compiled scripts and unlinked visual graphs', () => {
  const eng = new AlpenEngine(99, false);
  eng.audioEnabled = false;
  const targetId = eng.spawnEntity({ name: 'Hero', materialId: 'energy', x: 0, y: 2 });
  const added = eng.scripts.addScript(
    'HeroSpin.ts',
    `export class HeroSpin extends GameBehaviour { onFixedUpdate(dt: number) { this.entity.angle += dt; } }`
  );
  assert.equal(added.error, null);
  eng.scripts.attach(targetId, added.asset.id);
  // Also create an unlinked visual graph to verify auto-compile bundling
  eng.visualGraphs.createFromTemplate('scorer');

  const html = buildStandaloneGameHtml(eng.exportProject(), 'Exported Game');
  assert.ok(html.includes('class GameBehaviour'));
  assert.ok(html.includes('HeroSpin'));
  assert.ok(html.includes('onFixedUpdate'));
  assert.ok(html.includes('addScore'));
});

test('validateScriptDiagnostics reports missing base class error and global shadow warning', () => {
  const missing = validateScriptDiagnostics(`export class BadScript { onStart() {} }`);
  assert.ok(missing.some((m) => m.severity === 'error' && m.message.includes('GameBehaviour')));

  const warn = validateScriptDiagnostics(
    `export class WarnScript extends GameBehaviour { onStart() { window.location.reload(); } }`
  );
  assert.ok(warn.some((m) => m.severity === 'warning' && m.message.includes('shadowed')));
});

test('ModelAssetLibrary supports CRUD and fires change listeners', () => {
  const lib = new ModelAssetLibrary();
  let changes = 0;
  const unsub = lib.onChange(() => {
    changes += 1;
  });
  const buf = new Uint8Array([1, 2, 3, 4]).buffer;
  const meta = lib.register('SnowPlow.glb', buf);
  assert.equal(meta.format, 'glb');
  assert.equal(lib.count, 1);
  lib.updateStats(meta.id, 3, 1280);
  assert.equal(lib.getMeta(meta.id)?.triangleCount, 1280);
  assert.equal(lib.remove(meta.id), true);
  assert.equal(lib.count, 0);
  assert.equal(changes, 3);
  unsub();
});

test('RapierPhysicsBackend initializes and simulates gravity in 3D', async () => {
  const eng = new AlpenEngine(123, false);
  eng.audioEnabled = false;
  const ballId = eng.spawnEntity({
    name: 'DropBall',
    materialId: 'rubber',
    shape: 'sphere',
    radius: 0.4,
    x: 0,
    y: 4.0,
    isStatic: false,
  });
  const backend = new RapierPhysicsBackend();
  await backend.init(9.8, eng.bodies.values(), eng.worldBounds);
  try {
    assert.equal(backend.ready, true);
    const startY = backend.getPose(ballId)!.y;
    for (let i = 0; i < 30; i++) {
      backend.step(1 / 60, eng.bodies, (id) => eng.sceneGraph.getParent(id));
    }
    const endPose = backend.getPose(ballId)!;
    assert.ok(endPose.y < startY - 0.5, `Expected sphere to fall under gravity (${startY} -> ${endPose.y})`);
  } finally {
    backend.dispose();
  }
});
