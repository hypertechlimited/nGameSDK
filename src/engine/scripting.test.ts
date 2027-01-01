import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AlpenEngine,
  GameBehaviour,
  SCRIPT_TEMPLATES,
  ScriptSystem,
  stripTypeScript,
} from './index';

test('stripTypeScript cleanly removes C#-like TS annotations while preserving class logic', () => {
  const src = `
export interface MoveConfig {
  speed: number;
}
export class Runner extends GameBehaviour {
  public speed: number = 12;
  private count: number = 0;

  override onFixedUpdate(dt: number): void {
    const step: number = (this.speed as number) * dt;
    this.count += step;
  }
}
`;
  const js = stripTypeScript(src);
  assert.equal(js.includes('interface MoveConfig'), false);
  assert.equal(js.includes('public '), false);
  assert.equal(js.includes('private '), false);
  assert.equal(js.includes('override '), false);
  assert.equal(js.includes(': number'), false);
  assert.equal(js.includes(': void'), false);
  assert.equal(js.includes('as number'), false);
  assert.ok(js.includes('class Runner extends GameBehaviour'));
  assert.ok(js.includes('speed = 12;'));
});

test('ScriptSystem compiles all built-in C#-style templates cleanly', () => {
  const sys = new ScriptSystem();
  for (const tpl of SCRIPT_TEMPLATES) {
    const { asset, error } = sys.addScript(tpl.className, tpl.source);
    assert.equal(error, null, `Template ${tpl.label} failed to compile: ${error}`);
    assert.ok(asset.name.endsWith('.ts'));
  }
  const diags = sys.getDiagnostics();
  assert.equal(diags.length, SCRIPT_TEMPLATES.length);
  assert.ok(diags.every((d) => d.compiled && d.compileError === null));
});

test('AlpenEngine runs GameBehaviour lifecycle hooks in Play mode and restores state on Stop', () => {
  const eng = new AlpenEngine(404, true);
  eng.audioEnabled = false;
  const firstId = Array.from(eng.bodies.keys())[0];
  const body = eng.bodies.get(firstId)!;
  body.isStatic = false;
  const startX = body.x;

  const { asset, error } = eng.scripts.addScript(
    'Mover.ts',
    `
export class Mover extends GameBehaviour {
  public accel: number = 6;
  private awoken: boolean = false;

  override onAwake(): void {
    this.awoken = true;
  }

  override onStart(): void {
    if (this.awoken) this.world.addScore(10);
  }

  override onFixedUpdate(dt: number): void {
    this.transform.x += this.accel * dt;
  }

  override onTriggerEnter(zoneLabel: string): void {
    this.world.addScore(25);
    this.world.log('Triggered ' + zoneLabel);
  }
}
`
  );
  assert.equal(error, null);
  eng.scripts.attach(firstId, asset.id);
  eng.addTriggerZone(startX + 1.0, body.y, 1.4, 'log_only', 'GoalGate');

  // Edit mode must NOT execute scripts
  eng.stepFixed(1 / 60);
  assert.equal(eng.score, 0);
  assert.equal(body.x, startX);

  // Play mode runs onAwake -> onStart -> onFixedUpdate -> onTriggerEnter
  eng.enterPlayMode();
  for (let i = 0; i < 20; i++) {
    eng.stepFixed(1 / 60);
  }
  assert.ok(eng.score >= 10, `Expected score from onStart (+10), got ${eng.score}`);
  assert.ok(eng.bodies.get(firstId)!.x > startX + 1.0, 'Expected script to move entity right');

  // Stop Play mode restores exact pre-play snapshot
  eng.stopPlayMode();
  assert.equal(eng.score, 0);
  assert.equal(eng.bodies.get(firstId)!.x, startX);

  // Serialization round-trips scripts & attachments cleanly
  const proj = eng.exportProject();
  const restored = new AlpenEngine(1, false);
  assert.equal(restored.importProject(proj).ok, true);
  assert.equal(restored.scripts.listAssets().length, 1);
  assert.equal(restored.scripts.listBindings(firstId).length, 1);
  assert.equal(restored.scripts.getDiagnostics()[0].compiled, true);
});

test('ScriptSystem isolates runtime exceptions without crashing the simulation loop', () => {
  const eng = new AlpenEngine(505, true);
  eng.audioEnabled = false;
  const id = Array.from(eng.bodies.keys())[0];
  const { asset, error } = eng.scripts.addScript(
    'Broken.ts',
    `
export class Broken extends GameBehaviour {
  override onFixedUpdate(_dt: number): void {
    throw new Error('Boom inside script');
  }
}
`
  );
  assert.equal(error, null);
  eng.scripts.attach(id, asset.id);
  eng.enterPlayMode();

  assert.doesNotThrow(() => {
    for (let i = 0; i < 5; i++) eng.stepFixed(1 / 60);
  });
  const diag = eng.scripts.getDiagnostics()[0];
  assert.equal(diag.runtimeErrors, 5);
  assert.ok(diag.lastRuntimeError?.includes('Boom inside script'));
  assert.ok(new GameBehaviour() instanceof GameBehaviour);
});
