import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AlpenEngine,
  applyAiScenePlan,
  buildStandaloneGameHtml,
  decodeProjectFromHash,
  decodeProjectFromHashAsync,
  encodeProjectToHash,
  encodeProjectToHashAsync,
  loadStarterScene,
  PerlinTerrainSystem,
  ScriptSystem,
  SplineRoadSystem,
  stripTypeScript,
} from './index';

test('PerlinTerrainSystem produces deterministic customizable heightmaps and berm snow plowing', () => {
  const t1 = new PerlinTerrainSystem({
    enabled: true,
    seed: 9123,
    amplitude: 1.6,
    octaves: 5,
    ridgeFactor: 0.4,
    snowBaseDepth: 0.5,
  });
  const t2 = new PerlinTerrainSystem({
    enabled: true,
    seed: 9123,
    amplitude: 1.6,
    octaves: 5,
    ridgeFactor: 0.4,
    snowBaseDepth: 0.5,
  });

  assert.equal(t1.heightGrid.length, t2.heightGrid.length);
  assert.equal(t1.sampleRawHeight(1.25, -0.75), t2.sampleRawHeight(1.25, -0.75));
  assert.equal(t1.sampleSnowDepth(1.25, -0.75), t2.sampleSnowDepth(1.25, -0.75));

  const snowBefore = t1.sampleSnowDepth(0, 0);
  const res = t1.plowSnow(0, 0, 1, 0, 0.9, 0.95);
  assert.ok(res.clearedAmount > 0);
  assert.ok(t1.sampleSnowDepth(0, 0) < snowBefore);

  const stats = t1.getSnowStats();
  assert.ok(stats.clearedVolume > 0);
  assert.ok(stats.clearedPercent > 0);

  // Higher amplitude produces taller terrain variation
  const lowAmp = new PerlinTerrainSystem({ enabled: true, seed: 9123, amplitude: 0.2 });
  const highAmp = new PerlinTerrainSystem({ enabled: true, seed: 9123, amplitude: 2.8 });
  const diffLow = Math.max(...lowAmp.heightGrid) - Math.min(...lowAmp.heightGrid);
  const diffHigh = Math.max(...highAmp.heightGrid) - Math.min(...highAmp.heightGrid);
  assert.ok(diffHigh > diffLow);

  const saved = t1.serialize();
  t2.restore(saved);
  assert.equal(t2.sampleSnowDepth(0, 0), t1.sampleSnowDepth(0, 0));
});

test('SplineRoadSystem generates Catmull-Rom corridor, spawns drifts, and AlpenPlow clears snow in play mode', () => {
  const terrain = new PerlinTerrainSystem({ enabled: true, seed: 5511 });
  const road = new SplineRoadSystem({ enabled: true, driftCount: 6, roadWidth: 2.0 });
  road.rebuild((x, z) => terrain.sampleRawHeight(x, z));
  terrain.rebuild((x, z) => road.sampleRoadCorridor(x, z));
  road.syncElevations((x, z) => terrain.sampleRawHeight(x, z));

  assert.ok(road.lengthMeters > 8);
  assert.equal(road.drifts.length, 6);

  const firstDrift = road.drifts[0];
  let clearedAny = false;
  for (let i = 0; i < 6; i++) {
    const events = road.plowDrifts(firstDrift.x, firstDrift.z, 3.2, 0.8);
    if (events.some((e) => e.newlyCleared)) clearedAny = true;
  }
  assert.ok(clearedAny);
  assert.equal(firstDrift.cleared, true);

  // End-to-end AlpenPlow scene test
  const eng = new AlpenEngine(2026, false);
  eng.audioEnabled = false;
  loadStarterScene(eng, 'alpenplow');
  assert.equal(eng.terrain.config.enabled, true);
  assert.equal(eng.road.config.enabled, true);
  assert.ok(eng.road.drifts.length >= 6);

  const plow = Array.from(eng.bodies.values()).find((b) => b.tag === 'plow');
  assert.ok(plow, 'alpenplow preset must include a plow entity');

  const initialSnowCleared = eng.terrain.getSnowStats().clearedVolume;
  eng.enterPlayMode();
  eng.input.setKey('KeyD', true);
  eng.input.setKey('KeyW', true);
  for (let step = 0; step < 90; step++) {
    eng.stepFixed(1 / 60);
  }
  eng.input.setKey('KeyD', false);
  eng.input.setKey('KeyW', false);

  assert.ok(eng.terrain.getSnowStats().clearedVolume > initialSnowCleared);
  assert.ok(eng.score > 0);
  eng.stopPlayMode();
});

test('AlpenEngine export/import preserves terrain, road, z, angularVel, and applyAiScenePlan replace clears prior subsystems', () => {
  const eng = new AlpenEngine(707, false);
  eng.audioEnabled = false;
  loadStarterScene(eng, 'alpenplow');
  const firstBody = Array.from(eng.bodies.values())[0];
  const origX = firstBody.x;

  // Deduplicated undo snapshot check: modify once, duplicate identical snapshot, two undos revert back to origX
  eng.pushUndoSnapshot(); // stack: [origX]
  firstBody.x += 1.25;
  eng.pushUndoSnapshot(); // stack: [origX, origX + 1.25]
  eng.pushUndoSnapshot(); // duplicate skipped!
  assert.equal(eng.canUndo, true);
  eng.undo();
  assert.equal(eng.bodies.get(firstBody.id)?.x, origX + 1.25);
  eng.undo();
  assert.equal(eng.bodies.get(firstBody.id)?.x, origX);

  const activeBody = eng.bodies.get(firstBody.id)!;
  activeBody.z = 1.4;
  activeBody.angularVel = 2.75;

  const exported = eng.exportProject();
  const eng2 = new AlpenEngine(1, false);
  eng2.audioEnabled = false;
  const res = eng2.importProject(exported);
  assert.equal(res.ok, true);
  assert.equal(eng2.terrain.config.enabled, true);
  assert.equal(eng2.road.config.enabled, true);
  const restoredBody = Array.from(eng2.bodies.values())[0];
  assert.equal(restoredBody.z, 1.4);
  assert.equal(restoredBody.angularVel, 2.75);

  // applyAiScenePlan mode=replace must cleanly reset scripts, visual graphs, terrain & road
  eng2.visualGraphs.createFromTemplate('mover', 'ExtraGraph');
  applyAiScenePlan(
    eng2,
    {
      sceneTitle: 'Fresh Arena',
      gravity: 9.8,
      lightingPreset: 'studio',
      entities: [{ name: 'SphereOne', material: 'rubber', shape: 'sphere', x: 0, y: 2, radius: 0.4 }],
    },
    'replace'
  );
  assert.equal(eng2.terrain.config.enabled, false);
  assert.equal(eng2.road.config.enabled, false);
  assert.equal(eng2.visualGraphs.serialize().length, 0);
  assert.equal(eng2.bodies.size, 1);
});

test('ScriptSystem blocks dangerous tokens, guards infinite loops, and stripTypeScript preserves strings', () => {
  const cleanJs = stripTypeScript(`
    export class Msg extends GameBehaviour {
      private text: string = "mode: active! Keep : safe";
      override onFixedUpdate(dt: number): void {
        const s: string = this.text;
      }
    }
  `);
  assert.ok(cleanJs.includes('"mode: active! Keep : safe"'));

  const sys = new ScriptSystem();
  const bad1 = sys.addScript(
    'UnsafeEval.ts',
    `export class UnsafeEval extends GameBehaviour { onStart(): void { eval("1+1"); } }`
  );
  assert.ok(bad1.error && bad1.error.includes('Blocked'));

  const bad2 = sys.addScript(
    'ProtoEscape.ts',
    `export class ProtoEscape extends GameBehaviour { onStart(): void { const x = ({}).constructor; } }`
  );
  assert.ok(bad2.error && bad2.error.includes('Blocked'));

  const eng = new AlpenEngine(11, true);
  eng.audioEnabled = false;
  const firstId = Array.from(eng.bodies.keys())[0];
  const loopScript = eng.scripts.addScript(
    'InfiniteLoop.ts',
    `export class InfiniteLoop extends GameBehaviour { override onStart(): void { while (true) {} } }`
  );
  assert.equal(loopScript.error, null);
  eng.scripts.attach(firstId, loopScript.asset.id);
  eng.enterPlayMode();
  eng.stepFixed(1 / 60);
  const diag = eng.scripts.getDiagnostics().find((d) => d.scriptId === loopScript.asset.id);
  assert.ok((diag?.runtimeErrors ?? 0) > 0, 'Loop guard should abort infinite loop safely');
  assert.ok(diag?.lastRuntimeError?.includes('Loop iteration limit'));
  eng.stopPlayMode();
});

test('htmlExporter escapes HTML title & shareUrl compressed round-trip restores project', async () => {
  const eng = new AlpenEngine(333, false);
  loadStarterScene(eng, 'alpenplow');
  const html = buildStandaloneGameHtml(eng.exportProject(), 'Evil & </script><script>alert(1)</script>');
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.ok(html.includes('<title>Evil &amp; /scriptscriptalert(1)/script</title>'));

  const rawHash = encodeProjectToHash(eng.exportProject());
  assert.equal(rawHash.ok, true);
  if (rawHash.ok) {
    const decodedRaw = decodeProjectFromHash(rawHash.hash);
    assert.ok(decodedRaw && decodedRaw.terrain?.config.enabled === true);
  }

  const compHash = await encodeProjectToHashAsync(eng.exportProject());
  assert.equal(compHash.ok, true);
  if (compHash.ok) {
    const decodedComp = await decodeProjectFromHashAsync(compHash.hash);
    assert.ok(decodedComp && decodedComp.road?.config.enabled === true);
  }
});
