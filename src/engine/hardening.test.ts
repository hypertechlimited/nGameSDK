import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AlpenEngine,
  ScriptSystem,
  generateProceduralScenePlan,
  loadStarterScene,
  type StarterSceneId,
} from './index';

test('ScriptSystem blocks dangerous identifiers and guards do-while infinite loops', () => {
  const sys = new ScriptSystem();
  for (const ident of ['Proxy', 'Reflect', 'setTimeout', 'location', 'Worker', 'WebAssembly']) {
    const res = sys.addScript(
      `Bad_${ident}.ts`,
      `
export class Bad extends GameBehaviour {
  override onStart(): void {
    const x = ${ident};
    void x;
  }
}
`
    );
    assert.ok(res.error && res.error.includes('Blocked identifier'), `Expected ${ident} to be blocked`);
  }

  // Infinite do-while loop must throw loop-guard error inside Play mode instead of hanging
  const eng = new AlpenEngine(77, true);
  eng.audioEnabled = false;
  const firstId = Array.from(eng.bodies.keys())[0]!;
  const loopRes = eng.scripts.addScript(
    'InfiniteDo.ts',
    `
export class InfiniteDo extends GameBehaviour {
  override onStart(): void {
    do {
      // endless loop
    } while (true);
  }
}
`
  );
  assert.equal(loopRes.error, null);
  eng.scripts.attach(firstId, loopRes.asset.id);
  eng.enterPlayMode();
  eng.stepFixed(1 / 60);
  const diag = eng.scripts.getDiagnostics().find((d) => d.scriptId === loopRes.asset.id);
  assert.ok(diag && diag.runtimeErrors > 0, 'Expected runtime loop guard error to increment');
  assert.ok(
    diag?.lastRuntimeError?.includes('Loop iteration limit'),
    `Expected loop guard message, got: ${diag?.lastRuntimeError}`
  );
});

test('AlpenEngine.importProject clamps out-of-range fields and rejects > 500 entities', () => {
  const eng = new AlpenEngine(123, true);
  eng.audioEnabled = false;
  const base = eng.exportProject();

  // Test clamping out-of-range coordinates, gravity, radius, and invalid color
  const firstEntity = structuredClone(base.scene.entities[0]!);
  firstEntity.components.meta = { material: 'metal', shape: 'sphere', isStatic: false };
  firstEntity.components.transform = { x: 999, y: -999, z: 999, rotY: 0, scale: 1 };
  firstEntity.components.physics = {
    vx: -9999,
    vy: 9999,
    vz: 0,
    radius: 99,
    invMass: 1,
    restitution: 0.5,
  };
  firstEntity.components.render = { kind: 'sphere', color: 'not-a-hex-color', visible: true };

  const extreme = {
    ...base,
    gravity: 9999,
    scene: {
      ...base.scene,
      entities: [firstEntity],
    },
  };
  const clampedRes = eng.importProject(extreme);
  assert.equal(clampedRes.ok, true);
  assert.equal(eng.gravity, 50);
  const body = Array.from(eng.bodies.values())[0]!;
  assert.equal(body.x, 50);
  assert.equal(body.y, -10);
  assert.equal(body.z, 50);
  assert.equal(body.vx, -200);
  assert.equal(body.vy, 200);
  assert.equal(body.radius, 2.0);
  assert.equal(body.color, '#5ec4f2');

  // Test > 500 entity cap rejection
  const tooMany = Array.from({ length: 501 }, (_, idx) => {
    const clone = structuredClone(base.scene.entities[0]!);
    clone.id = idx + 1;
    clone.name = `Body_${idx + 1}`;
    return clone;
  });
  const capRes = eng.importProject({
    ...base,
    scene: { ...base.scene, entities: tooMany },
  });
  assert.equal(capRes.ok, false);
  assert.ok(capRes.error?.includes('500'));
});

test('generateProceduralScenePlan creates deterministic offline blueprints across themes', () => {
  const pinA = generateProceduralScenePlan('Neon pinball arena with bumpers', 2048);
  const pinB = generateProceduralScenePlan('Neon pinball arena with bumpers', 2048);
  assert.deepEqual(pinA, pinB);
  assert.equal(pinA.lightingPreset, 'sunset');
  assert.ok(pinA.entities.length >= 4);

  const domino = generateProceduralScenePlan('Domino chain tower knock', 2048);
  assert.ok(domino.entities.some((e) => e.name === 'Striker'));
  assert.ok(domino.triggers && domino.triggers.length > 0);

  const moon = generateProceduralScenePlan('Moon gravity pendulum cradle', 2048);
  assert.equal(moon.lightingPreset, 'arctic');
  assert.equal(moon.gravity, 3.6);
  assert.ok(moon.joints && moon.joints.length >= 2);

  const generic = generateProceduralScenePlan('Custom cosmic obstacle course', 99);
  assert.ok(generic.entities.length >= 5);
  assert.ok(generic.rules && generic.rules.length >= 2);
});

test('Web game starter genres (platformer, arcade, arena) load cleanly and pass self-test', () => {
  const genres: StarterSceneId[] = ['platformer', 'arcade', 'arena'];
  for (const sceneId of genres) {
    const eng = new AlpenEngine(2048, true);
    eng.audioEnabled = false;
    const meta = loadStarterScene(eng, sceneId);
    assert.equal(meta.id, sceneId);
    assert.ok(eng.bodies.size >= 5, `${sceneId} should have >= 5 bodies`);
    assert.ok(eng.scripts.count >= 1, `${sceneId} should attach playable scripts`);
    assert.ok(eng.rules.list().length >= 1, `${sceneId} should configure gameplay rules`);

    const report = eng.runSelfTest();
    assert.equal(
      report.passedCount,
      report.totalCount,
      `${sceneId} self-test failed: ${JSON.stringify(report.checks)}`
    );

    eng.enterPlayMode();
    for (let i = 0; i < 30; i++) {
      eng.stepFixed(1 / 60);
    }
    assert.ok(eng.tick >= 30);
    eng.stopPlayMode();
    assert.equal(eng.tick, 0);
  }
});
