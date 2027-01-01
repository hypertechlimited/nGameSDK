/**
 * AlpenCore TypeScript Gameplay Scripting System (Unity MonoBehaviour-style).
 *
 * Developers and AI agents write idiomatic TypeScript classes extending
 * `GameBehaviour` with familiar lifecycle hooks:
 *   onAwake() -> onStart() -> onFixedUpdate(dt) -> onCollisionEnter() / onTriggerEnter() -> onDestroy()
 *
 * Scripts are stripped of TypeScript annotations, compiled into isolated
 * sandboxes with controlled SDK context proxies, fault-isolated per entity,
 * and serialized cleanly inside project snapshots.
 */
import { clamp, damp } from './kinematics';
import type { ParticlePreset } from './particles';
import type { PhysicalMaterialId } from './materials';

export interface ScriptAsset {
  id: string;
  name: string;
  source: string;
  updatedAt: number;
}

export interface ScriptBinding {
  id: string;
  entityId: number;
  scriptId: string;
  enabled: boolean;
}

export interface ScriptDiagnostic {
  scriptId: string;
  name: string;
  compiled: boolean;
  compileError: string | null;
  runtimeErrors: number;
  lastRuntimeError: string | null;
  lastMs: number;
  attachedCount: number;
}

export interface ScriptTransformRef {
  x: number;
  y: number;
  angle: number;
}

export interface ScriptRigidbodyRef {
  vx: number;
  vy: number;
  angularVel: number;
  readonly radius: number;
  readonly isStatic: boolean;
  addForce: (fx: number, fy: number) => void;
  addImpulse: (ix: number, iy: number) => void;
  setVelocity: (vx: number, vy: number) => void;
}

export interface ScriptInputRef {
  readonly moveX: number;
  readonly moveY: number;
  readonly primaryPressed: boolean;
  readonly primaryHeld: boolean;
  readonly secondaryHeld: boolean;
}

export interface ScriptTimeRef {
  readonly tick: number;
  readonly dt: number;
  readonly elapsed: number;
}

export interface ScriptEntityRef {
  readonly id: number;
  readonly name: string;
  readonly tag: string;
  readonly materialId: PhysicalMaterialId;
  readonly transform: ScriptTransformRef;
  readonly rigidbody: ScriptRigidbodyRef;
}

export interface ScriptWorldRef {
  readonly score: number;
  readonly gravity: number;
  addScore: (points: number) => void;
  findByTag: (tag: string) => ScriptEntityRef[];
  findByName: (name: string) => ScriptEntityRef | null;
  spawn: (opts: {
    name?: string;
    tag?: string;
    materialId?: PhysicalMaterialId;
    shape?: 'sphere' | 'box' | 'capsule';
    x?: number;
    y?: number;
    vx?: number;
    vy?: number;
    radius?: number;
    isStatic?: boolean;
  }) => number;
  destroy: (entityId: number) => void;
  emitBurst: (x: number, y: number, count?: number, preset?: ParticlePreset) => void;
  shakeCamera: (amount?: number) => void;
  nextLevel: () => boolean;
  win: () => void;
  lose: () => void;
  log: (message: string) => void;
  /** Optional internal hook used by Visual Graph live Play-mode pulse highlighting. */
  __pulseNode?: (nodeId: string) => void;
}

export interface ScriptContextBundle {
  entity: ScriptEntityRef;
  input: ScriptInputRef;
  time: ScriptTimeRef;
  world: ScriptWorldRef;
}

/**
 * Base class for all gameplay scripts (analogous to Unity's MonoBehaviour).
 * Extend this class and override any lifecycle hooks you need.
 */
export class GameBehaviour {
  entity!: ScriptEntityRef;
  transform!: ScriptTransformRef;
  rigidbody!: ScriptRigidbodyRef;
  input!: ScriptInputRef;
  time!: ScriptTimeRef;
  world!: ScriptWorldRef;

  /** Internal helper called by ScriptSystem right after instantiation. */
  __bind(ctx: ScriptContextBundle): void {
    this.entity = ctx.entity;
    this.transform = ctx.entity.transform;
    this.rigidbody = ctx.entity.rigidbody;
    this.input = ctx.input;
    this.time = ctx.time;
    this.world = ctx.world;
  }

  /** Called once when the entity enters Play mode. */
  onAwake(): void {}
  /** Called once before the first fixed update tick. */
  onStart(): void {}
  /** Called deterministically at 60Hz during Play mode. */
  onFixedUpdate(_dt: number): void {}
  /** Called when this entity collides with another body. */
  onCollisionEnter(_other: ScriptEntityRef, _impactSpeed: number): void {}
  /** Called when this entity enters a trigger zone. */
  onTriggerEnter(_zoneLabel: string, _zoneId: number): void {}
  /** Called when Play mode stops or the entity/script is destroyed. */
  onDestroy(): void {}
}

export type GameBehaviourConstructor = new () => GameBehaviour;

export interface ScriptTemplateMeta {
  id: string;
  label: string;
  description: string;
  className: string;
  source: string;
}

export const SCRIPT_TEMPLATES: ScriptTemplateMeta[] = [
  {
    id: 'controller',
    label: 'Player Controller',
    description: 'WASD / Arrows movement and Space jump impulse.',
    className: 'PlayerController',
    source: `// C#-style TypeScript gameplay script (extends GameBehaviour)
export class PlayerController extends GameBehaviour {
  public moveForce: number = 22;
  public jumpImpulse: number = 6.2;

  override onStart(): void {
    this.world.log('PlayerController ready on ' + this.entity.name);
  }

  override onFixedUpdate(dt: number): void {
    if (this.input.moveX !== 0) {
      this.rigidbody.addForce(this.input.moveX * this.moveForce, 0);
    }
    const grounded = this.transform.y <= this.rigidbody.radius + 0.14;
    if (this.input.primaryPressed && grounded) {
      this.rigidbody.addImpulse(0, this.jumpImpulse);
      this.world.emitBurst(this.transform.x, this.transform.y - this.rigidbody.radius, 6, 'dust');
    }
  }
}
`,
  },
  {
    id: 'spinner',
    label: 'Oscillator / Spinner',
    description: 'Smoothly rotates or bobs an obstacle every physics tick.',
    className: 'SpinnerBehaviour',
    source: `export class SpinnerBehaviour extends GameBehaviour {
  public speed: number = 2.4;
  public bobHeight: number = 0.25;
  private baseY: number = 1.5;

  override onStart(): void {
    this.baseY = this.transform.y;
  }

  override onFixedUpdate(dt: number): void {
    this.transform.angle += this.speed * dt;
    this.transform.y = this.baseY + Math.sin(this.time.elapsed * 3.0) * this.bobHeight;
  }
}
`,
  },
  {
    id: 'scorer',
    label: 'Collision Scorer',
    description: 'Awards score and sparks on solid impacts above a threshold.',
    className: 'CollisionScorer',
    source: `export class CollisionScorer extends GameBehaviour {
  public minImpact: number = 2.2;
  public points: number = 15;

  override onCollisionEnter(other: ScriptEntityRef, impactSpeed: number): void {
    if (impactSpeed >= this.minImpact) {
      this.world.addScore(this.points);
      this.world.emitBurst(this.transform.x, this.transform.y, 8, 'spark');
      this.world.log(this.entity.name + ' hit ' + other.name + ' (+' + this.points + ')');
    }
  }
}
`,
  },
  {
    id: 'empty',
    label: 'Empty Behaviour',
    description: 'Minimal GameBehaviour skeleton with all lifecycle hooks.',
    className: 'CustomBehaviour',
    source: `export class CustomBehaviour extends GameBehaviour {
  override onStart(): void {
    // Runs once when entering Play mode
  }

  override onFixedUpdate(dt: number): void {
    // Runs deterministically at 60Hz
  }

  override onCollisionEnter(other: ScriptEntityRef, impactSpeed: number): void {
    // Handle solid collisions
  }

  override onTriggerEnter(zoneLabel: string, zoneId: number): void {
    // Handle trigger zone entry
  }
}
`,
  },
];

/**
 * Lightweight deterministic TypeScript -> JavaScript annotation stripper for
 * class-based GameBehaviour scripts. Preserves line breaks so syntax errors
 * map accurately to source lines without bundling the full tsc compiler.
 */
const STRING_OR_COMMENT_RE =
  /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`)/g;

const BLOCKED_SCRIPT_IDENT_RE =
  /\b(constructor|__proto__|prototype|Function|eval|globalThis|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|require|process|Proxy|Reflect|Worker|importScripts|SharedArrayBuffer|WebAssembly|setTimeout|setInterval|requestAnimationFrame|location|navigator|history|alert|confirm|prompt|opener|top|parent|frames|self)\b/;

const BLOCKED_IMPORT_RE = /\bimport\s*(?:\(|['"{*a-zA-Z_$])/;

function maskStringsAndComments(source: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  const masked = source.replace(STRING_OR_COMMENT_RE, (m) => {
    const idx = tokens.length;
    tokens.push(m);
    return `__ALPSTR_${idx}__`;
  });
  return { masked, tokens };
}

function restoreStringsAndComments(code: string, tokens: string[]): string {
  return code.replace(/__ALPSTR_(\d+)__/g, (_m, idx) => tokens[Number(idx)] ?? '');
}

function findBlockedSecurityIssue(source: string): { token: string; line: number } | null {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  let inBlockComment = false;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (inBlockComment) {
      const endIdx = line.indexOf('*/');
      if (endIdx === -1) continue;
      line = line.slice(endIdx + 2);
      inBlockComment = false;
    }
    line = line.replace(/\/\*[\s\S]*?\*\//g, ' ');
    const openBlock = line.indexOf('/*');
    if (openBlock !== -1) {
      line = line.slice(0, openBlock);
      inBlockComment = true;
    }
    line = line
      .replace(/\/\/[^\n]*/g, '')
      .replace(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`/g, '""');

    const identHit = line.match(BLOCKED_SCRIPT_IDENT_RE);
    if (identHit) {
      return { token: identHit[1], line: i + 1 };
    }
    if (BLOCKED_IMPORT_RE.test(line)) {
      return { token: 'import', line: i + 1 };
    }
  }
  return null;
}

function injectLoopGuards(jsCode: string, maxIterations = 50_000): string {
  const { masked, tokens } = maskStringsAndComments(jsCode);
  let code = masked;
  let counterId = 0;
  const headerRe = /\b(?:while|for)\s*\([^()\n]*\)\s*\{|\bdo\s*\{/g;
  let safety = 0;
  while (safety++ < 64) {
    headerRe.lastIndex = 0;
    let match: RegExpExecArray | null = null;
    // Skip loops already instrumented
    while ((match = headerRe.exec(code)) !== null) {
      const afterOpen = code.slice(match.index + match[0].length, match.index + match[0].length + 24);
      if (!afterOpen.trimStart().startsWith('if(++__alpG')) {
        break;
      }
    }
    if (!match) break;

    const openBraceIdx = match.index + match[0].length - 1;
    let depth = 1;
    let closeBraceIdx = -1;
    for (let i = openBraceIdx + 1; i < code.length; i++) {
      const ch = code[i];
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          closeBraceIdx = i;
          break;
        }
      }
    }
    if (closeBraceIdx === -1) break;

    let wrapEndIdx = closeBraceIdx;
    if (/^do\b/.test(match[0])) {
      const tailMatch = code.slice(closeBraceIdx + 1).match(/^\s*while\s*\([^()\n]*\)\s*;?/);
      if (tailMatch) {
        wrapEndIdx = closeBraceIdx + tailMatch[0].length;
      }
    }

    const id = `__alpG${counterId++}`;
    const guardStmt = ` if(++${id}>${maxIterations}) throw new Error('Loop iteration limit exceeded.');`;
    code =
      code.slice(0, match.index) +
      `{ let ${id}=0; ` +
      code.slice(match.index, openBraceIdx + 1) +
      guardStmt +
      code.slice(openBraceIdx + 1, wrapEndIdx + 1) +
      ' }' +
      code.slice(wrapEndIdx + 1);
  }
  return restoreStringsAndComments(code, tokens);
}

export function stripTypeScript(source: string): string {
  // Normalize CRLF and protect strings/comments so colons, `as`, or `!` inside literals stay untouched
  const normalized = source.replace(/\r\n/g, '\n');
  const { masked, tokens } = maskStringsAndComments(normalized);
  let code = masked;

  // Remove single-line `type Foo = ...;` and `export type ...;` declarations (preserving newlines)
  code = code.replace(/^\s*(?:export\s+)?type\s+\w+(?:<[^>]*>)?\s*=[^;\n]+;?/gm, '');

  // Blank out `interface Foo { ... }` blocks while preserving line numbers
  code = code.replace(
    /^\s*(?:export\s+)?interface\s+\w+(?:<[^>]*>)?(?:\s+extends\s+[\w.,\s<>]+)?\s*\{[\s\S]*?\n?\s*\}/gm,
    (match) => match.replace(/[^\n]/g, '')
  );

  // Strip `export` / `export default` modifiers on class/function/const lines
  code = code.replace(/^\s*export\s+(?:default\s+)?(?=(?:class|abstract\s+class|function|const|let|var)\b)/gm, '');

  // Strip TS member modifiers (`public`, `private`, `protected`, `readonly`, `override`, `abstract`)
  code = code.replace(
    /(^|[{};])(\s*)(?:(?:public|private|protected|readonly|override|abstract)\s+)+/gm,
    '$1$2'
  );

  // Strip generic parameter lists on class declarations: `class Foo<T>` -> `class Foo`
  code = code.replace(/\b(class\s+\w+)\s*<[^>{}\n]+>/g, '$1');

  // Strip `implements Foo, Bar` clauses on class declarations
  code = code.replace(/\b(extends\s+\w+)\s+implements\s+[^{\n]+(?=\{)/g, '$1 ');

  // Strip method parameter type annotations cleanly inside parentheses.
  // Skip JS control-flow keywords (`if`, `while`, `for`, `switch`, `catch`, `with`).
  code = code.replace(
    /(\b\w+)\s*\(([^()\n]*)\)\s*(?::\s*[\w\[\]<>|&.,\s'"?]+)?(?=\s*\{)/g,
    (match, ident: string, rawParams: string) => {
      if (/^(?:if|while|for|switch|catch|with)$/.test(ident)) return match;
      const cleaned = rawParams
        .split(',')
        .map((part) => {
          const trimmed = part.trim();
          if (!trimmed) return '';
          const eqMatch = trimmed.match(/(?<![=!<>])=(?!=)/);
          if (eqMatch && eqMatch.index !== undefined) {
            const lhs = trimmed.slice(0, eqMatch.index).replace(/\??\s*:\s*[\s\S]+$/, '').trim();
            const rhs = trimmed.slice(eqMatch.index + 1).trim();
            return `${lhs} = ${rhs}`;
          }
          return trimmed.replace(/\??\s*:\s*[\s\S]+$/, '').trim();
        })
        .join(', ');
      return `${ident}(${cleaned})`;
    }
  );

  // Strip arrow function parameter/return type hints (`(x: number): number =>`)
  code = code.replace(/\(([^()\n]*)\)\s*:\s*[\w\[\]<>|&.,\s'"?]+(?=\s*=>)/g, (_all, rawParams: string) => {
    const cleaned = rawParams
      .split(',')
      .map((p) => p.trim().replace(/\??\s*:\s*[\s\S]+$/, '').trim())
      .join(', ');
    return `(${cleaned})`;
  });

  // Strip typed class fields (`speed: number = 7.5;` -> `speed = 7.5;`, `target?: any;` -> `target;`)
  code = code.replace(
    /^(\s*)(\w+)\s*[!?]?\s*:\s*[^=\n;{]+?(\s*)(?==|;|\n)/gm,
    (match, indent: string, name: string, trailingWs: string) => {
      if (/^(?:case|default|return|throw|http|https)$/.test(name)) return match;
      return `${indent}${name}${trailingWs}`;
    }
  );

  // Strip `const x: Type = ...` / `let x: Type = ...`
  code = code.replace(
    /\b(const|let|var)\s+(\w+)\s*[!?]?\s*:\s*[^=\n;]+?(\s*)(?==|;)/g,
    '$1 $2$3'
  );

  // Strip `as Type` assertions (`foo as number`, `bar as unknown as MyType`)
  code = code.replace(/\s+as\s+(?:const|[\w.<>\[\]|&]+(?:\s+as\s+[\w.<>\[\]|&]+)*)/g, '');

  // Strip non-null assertions `foo!.bar` or `foo!)`
  code = code.replace(/(\w|\))!(?=[.[\]),;])/g, '$1');

  return restoreStringsAndComments(code, tokens);
}

function findExportedClassName(source: string): string | null {
  const m = source.match(/\bclass\s+(\w+)\s+extends\s+GameBehaviour\b/);
  return m ? m[1] : null;
}

function compileScriptSource(
  source: string
): { ctor: GameBehaviourConstructor | null; className: string | null; error: string | null } {
  const className = findExportedClassName(source);
  if (!className) {
    return {
      ctor: null,
      className: null,
      error: 'Script must declare a class extending GameBehaviour (e.g. class MyScript extends GameBehaviour).',
    };
  }

  const securityIssue = findBlockedSecurityIssue(source);
  if (securityIssue) {
    return {
      ctor: null,
      className,
      error: `Blocked identifier "${securityIssue.token}" on line ${securityIssue.line} (disallowed in gameplay scripts).`,
    };
  }

  const stripped = stripTypeScript(source);
  const jsCode = injectLoopGuards(stripped);
  try {
    // Shadow browser/node globals to prevent accidental side effects in gameplay scripts
    const factory = new Function(
      'GameBehaviour',
      'Math',
      'clamp',
      'damp',
      'window',
      'document',
      'fetch',
      'globalThis',
      'self',
      'location',
      'navigator',
      'setTimeout',
      'setInterval',
      `"use strict";\n${jsCode}\nreturn typeof ${className} === 'function' ? ${className} : null;`
    ) as (
      gb: typeof GameBehaviour,
      m: Math,
      c: typeof clamp,
      d: typeof damp,
      w: undefined,
      doc: undefined,
      f: undefined,
      g: undefined,
      s: undefined,
      loc: undefined,
      nav: undefined,
      st: undefined,
      si: undefined
    ) => GameBehaviourConstructor | null;

    const ctor = factory(
      GameBehaviour,
      Math,
      clamp,
      damp,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined
    );
    if (!ctor || !(ctor.prototype instanceof GameBehaviour)) {
      return {
        ctor: null,
        className,
        error: `Class ${className} must extend GameBehaviour.`,
      };
    }
    return { ctor, className, error: null };
  } catch (err) {
    return {
      ctor: null,
      className,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

interface LiveScriptInstance {
  bindingId: string;
  entityId: number;
  scriptId: string;
  instance: GameBehaviour;
  started: boolean;
}

export class ScriptSystem {
  private assets = new Map<string, ScriptAsset>();
  private bindings: ScriptBinding[] = [];
  private compiled = new Map<string, GameBehaviourConstructor>();
  private compileErrors = new Map<string, string | null>();
  private runtimeStats = new Map<string, { errors: number; lastError: string | null; lastMs: number }>();
  private entityTimings = new Map<number, { scriptMs: number; errors: number; scripts: number }>();
  private liveInstances = new Map<string, LiveScriptInstance>();
  private seq = 1;

  get count(): number {
    return this.assets.size;
  }

  listAssets(): ScriptAsset[] {
    return Array.from(this.assets.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  getAsset(id: string): ScriptAsset | undefined {
    return this.assets.get(id);
  }

  listBindings(entityId?: number): ScriptBinding[] {
    if (entityId === undefined) return this.bindings.map((b) => ({ ...b }));
    return this.bindings.filter((b) => b.entityId === entityId).map((b) => ({ ...b }));
  }

  addScript(name: string, source: string, forcedId?: string): { asset: ScriptAsset; error: string | null } {
    const id = forcedId ?? `scr_${this.seq++}`;
    const safeName = name.trim().replace(/[^\w.-]/g, '') || `Script${this.seq}.ts`;
    const asset: ScriptAsset = {
      id,
      name: safeName.endsWith('.ts') ? safeName : `${safeName}.ts`,
      source,
      updatedAt: Date.now(),
    };
    this.assets.set(id, asset);
    const error = this.compileAsset(id);
    return { asset, error };
  }

  updateScriptSource(id: string, source: string, name?: string): { ok: boolean; error: string | null } {
    const existing = this.assets.get(id);
    if (!existing) return { ok: false, error: 'Script not found.' };
    existing.source = source;
    if (name !== undefined && name.trim()) {
      const safe = name.trim().replace(/[^\w.-]/g, '');
      existing.name = safe.endsWith('.ts') ? safe : `${safe}.ts`;
    }
    existing.updatedAt = Date.now();
    // Invalidate live instances of this script so changes recompile cleanly
    for (const [bId, live] of this.liveInstances.entries()) {
      if (live.scriptId === id) {
        this.liveInstances.delete(bId);
      }
    }
    const err = this.compileAsset(id);
    return { ok: err === null, error: err };
  }

  deleteScript(id: string): boolean {
    if (!this.assets.has(id)) return false;
    this.assets.delete(id);
    this.compiled.delete(id);
    this.compileErrors.delete(id);
    this.runtimeStats.delete(id);
    this.bindings = this.bindings.filter((b) => b.scriptId !== id);
    for (const [bId, live] of this.liveInstances.entries()) {
      if (live.scriptId === id) this.liveInstances.delete(bId);
    }
    return true;
  }

  private compileAsset(id: string): string | null {
    const asset = this.assets.get(id);
    if (!asset) return 'Script not found.';
    const res = compileScriptSource(asset.source);
    if (res.error || !res.ctor) {
      this.compiled.delete(id);
      this.compileErrors.set(id, res.error ?? 'Compilation failed.');
      return res.error ?? 'Compilation failed.';
    }
    this.compiled.set(id, res.ctor);
    this.compileErrors.set(id, null);
    if (!this.runtimeStats.has(id)) {
      this.runtimeStats.set(id, { errors: 0, lastError: null, lastMs: 0 });
    }
    return null;
  }

  attach(entityId: number, scriptId: string): ScriptBinding | null {
    if (!this.assets.has(scriptId)) return null;
    const dup = this.bindings.find((b) => b.entityId === entityId && b.scriptId === scriptId);
    if (dup) {
      dup.enabled = true;
      return { ...dup };
    }
    const binding: ScriptBinding = {
      id: `bnd_${this.seq++}`,
      entityId,
      scriptId,
      enabled: true,
    };
    this.bindings.push(binding);
    return { ...binding };
  }

  detach(bindingId: string): boolean {
    const idx = this.bindings.findIndex((b) => b.id === bindingId);
    if (idx === -1) return false;
    this.bindings.splice(idx, 1);
    const live = this.liveInstances.get(bindingId);
    if (live) {
      try {
        live.instance.onDestroy();
      } catch {
        // swallow teardown errors
      }
      this.liveInstances.delete(bindingId);
    }
    return true;
  }

  detachAllForEntity(entityId: number): void {
    const removed = this.bindings.filter((b) => b.entityId === entityId);
    this.bindings = this.bindings.filter((b) => b.entityId !== entityId);
    for (const r of removed) {
      const live = this.liveInstances.get(r.id);
      if (live) {
        try {
          live.instance.onDestroy();
        } catch {
          // swallow teardown errors
        }
        this.liveInstances.delete(r.id);
      }
    }
  }

  setBindingEnabled(bindingId: string, enabled: boolean): void {
    const b = this.bindings.find((x) => x.id === bindingId);
    if (b) b.enabled = enabled;
  }

  resetRuntimeInstances(): void {
    for (const live of this.liveInstances.values()) {
      try {
        live.instance.onDestroy();
      } catch {
        // ignore teardown errors
      }
    }
    this.liveInstances.clear();
  }

  private recordError(scriptId: string, err: unknown): void {
    const st = this.runtimeStats.get(scriptId) ?? { errors: 0, lastError: null, lastMs: 0 };
    st.errors += 1;
    st.lastError = err instanceof Error ? err.message : String(err);
    this.runtimeStats.set(scriptId, st);
  }

  private ensureInstance(
    binding: ScriptBinding,
    buildContext: (entityId: number) => ScriptContextBundle | null
  ): LiveScriptInstance | null {
    const existing = this.liveInstances.get(binding.id);
    if (existing) return existing;

    const ctor = this.compiled.get(binding.scriptId);
    if (!ctor) return null;

    const ctx = buildContext(binding.entityId);
    if (!ctx) return null;

    try {
      const instance = new ctor();
      instance.__bind(ctx);
      instance.onAwake();
      const live: LiveScriptInstance = {
        bindingId: binding.id,
        entityId: binding.entityId,
        scriptId: binding.scriptId,
        instance,
        started: false,
      };
      this.liveInstances.set(binding.id, live);
      return live;
    } catch (err) {
      this.recordError(binding.scriptId, err);
      return null;
    }
  }

  stepFixed(dt: number, buildContext: (entityId: number) => ScriptContextBundle | null): void {
    this.entityTimings.clear();
    for (let i = 0; i < this.bindings.length; i++) {
      const binding = this.bindings[i];
      if (!binding.enabled) continue;
      const live = this.ensureInstance(binding, buildContext);
      if (!live) continue;

      const ctx = buildContext(binding.entityId);
      if (!ctx) continue;

      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      let hadError = false;
      try {
        live.instance.__bind(ctx);
        if (!live.started) {
          live.started = true;
          live.instance.onStart();
        }
        live.instance.onFixedUpdate(dt);
      } catch (err) {
        hadError = true;
        this.recordError(binding.scriptId, err);
      } finally {
        const dtMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
        const st = this.runtimeStats.get(binding.scriptId) ?? { errors: 0, lastError: null, lastMs: 0 };
        st.lastMs = Number(dtMs.toFixed(3));
        this.runtimeStats.set(binding.scriptId, st);

        const et = this.entityTimings.get(binding.entityId) ?? { scriptMs: 0, errors: 0, scripts: 0 };
        et.scriptMs += dtMs;
        et.scripts += 1;
        if (hadError) et.errors += 1;
        this.entityTimings.set(binding.entityId, et);
      }
    }
  }

  getEntityTimings(): Map<number, { scriptMs: number; errors: number; scripts: number }> {
    return this.entityTimings;
  }

  notifyCollision(
    entityId: number,
    other: ScriptEntityRef,
    impactSpeed: number,
    buildContext: (entityId: number) => ScriptContextBundle | null
  ): void {
    for (let i = 0; i < this.bindings.length; i++) {
      const binding = this.bindings[i];
      if (!binding.enabled || binding.entityId !== entityId) continue;
      const live = this.ensureInstance(binding, buildContext);
      if (!live) continue;
      const ctx = buildContext(entityId);
      if (!ctx) continue;
      try {
        live.instance.__bind(ctx);
        live.instance.onCollisionEnter(other, impactSpeed);
      } catch (err) {
        this.recordError(binding.scriptId, err);
      }
    }
  }

  notifyTriggerEnter(
    entityId: number,
    zoneLabel: string,
    zoneId: number,
    buildContext: (entityId: number) => ScriptContextBundle | null
  ): void {
    for (let i = 0; i < this.bindings.length; i++) {
      const binding = this.bindings[i];
      if (!binding.enabled || binding.entityId !== entityId) continue;
      const live = this.ensureInstance(binding, buildContext);
      if (!live) continue;
      const ctx = buildContext(entityId);
      if (!ctx) continue;
      try {
        live.instance.__bind(ctx);
        live.instance.onTriggerEnter(zoneLabel, zoneId);
      } catch (err) {
        this.recordError(binding.scriptId, err);
      }
    }
  }

  getDiagnostics(): ScriptDiagnostic[] {
    return this.listAssets().map((asset) => {
      const st = this.runtimeStats.get(asset.id);
      return {
        scriptId: asset.id,
        name: asset.name,
        compiled: this.compiled.has(asset.id),
        compileError: this.compileErrors.get(asset.id) ?? null,
        runtimeErrors: st?.errors ?? 0,
        lastRuntimeError: st?.lastError ?? null,
        lastMs: st?.lastMs ?? 0,
        attachedCount: this.bindings.filter((b) => b.scriptId === asset.id).length,
      };
    });
  }

  serialize(): { assets: ScriptAsset[]; bindings: ScriptBinding[] } {
    return {
      assets: this.listAssets().map((a) => ({ ...a })),
      bindings: this.bindings.map((b) => ({ ...b })),
    };
  }

  restore(data?: { assets?: ScriptAsset[]; bindings?: ScriptBinding[] }): void {
    this.resetRuntimeInstances();
    this.assets.clear();
    this.compiled.clear();
    this.compileErrors.clear();
    this.runtimeStats.clear();
    this.bindings = [];
    if (!data) return;

    for (const a of data.assets ?? []) {
      if (!a || typeof a.id !== 'string' || typeof a.source !== 'string') continue;
      this.assets.set(a.id, {
        id: a.id,
        name: typeof a.name === 'string' && a.name.trim() ? a.name : `${a.id}.ts`,
        source: a.source,
        updatedAt: typeof a.updatedAt === 'number' ? a.updatedAt : Date.now(),
      });
      this.compileAsset(a.id);
    }
    for (const b of data.bindings ?? []) {
      if (!b || typeof b.entityId !== 'number' || typeof b.scriptId !== 'string') continue;
      if (!this.assets.has(b.scriptId)) continue;
      this.bindings.push({
        id: typeof b.id === 'string' ? b.id : `bnd_${this.seq++}`,
        entityId: b.entityId,
        scriptId: b.scriptId,
        enabled: b.enabled !== false,
      });
    }
  }
}

/** Machine-readable contract for AI coding agents writing TypeScript gameplay scripts. */
export const SCRIPT_API_CONTRACT = {
  baseClass: 'GameBehaviour',
  lifecycle: [
    'onAwake(): void',
    'onStart(): void',
    'onFixedUpdate(dt: number): void',
    'onCollisionEnter(other: ScriptEntityRef, impactSpeed: number): void',
    'onTriggerEnter(zoneLabel: string, zoneId: number): void',
    'onDestroy(): void',
  ],
  contextProps: {
    transform: '{ x: number, y: number, angle: number }',
    rigidbody: '{ vx, vy, angularVel, radius, isStatic, addForce(fx,fy), addImpulse(ix,iy), setVelocity(vx,vy) }',
    input: '{ moveX, moveY, primaryPressed, primaryHeld, secondaryHeld }',
    time: '{ tick, dt, elapsed }',
    world: '{ score, gravity, addScore(n), findByTag(tag), findByName(name), spawn(opts), destroy(id), emitBurst(x,y,count,preset), win(), lose(), log(msg) }',
  },
  utilities: ['Math', 'clamp(v, min, max)', 'damp(current, target, lambda, dt)'],
};

export interface ScriptInlineMarker {
  line: number;
  column: number;
  severity: 'error' | 'warning';
  message: string;
}

/**
 * Validates GameBehaviour source code and returns structured inline markers
 * (used by both Monaco editor squiggles and the fallback textarea bar).
 */
export function validateScriptDiagnostics(source: string): ScriptInlineMarker[] {
  const markers: ScriptInlineMarker[] = [];
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const classMatch = findExportedClassName(source);
  if (!classMatch) {
    markers.push({
      line: 1,
      column: 1,
      severity: 'error',
      message: 'Declare a class extending GameBehaviour (e.g. export class MyScript extends GameBehaviour).',
    });
    return markers;
  }

  const compiled = compileScriptSource(source);
  if (compiled.error) {
    const lineMatch = compiled.error.match(/line\s+(\d+)/i);
    const errLine = lineMatch ? Math.max(1, Math.min(lines.length, Number(lineMatch[1]))) : 1;
    markers.push({
      line: errLine,
      column: 1,
      severity: 'error',
      message: compiled.error,
    });
  }

  // Helpful static warnings for common mistakes
  lines.forEach((txt, idx) => {
    if (/\b(?:window|document|fetch)\s*\./.test(txt)) {
      markers.push({
        line: idx + 1,
        column: 1,
        severity: 'warning',
        message: 'Browser globals are shadowed inside GameBehaviour scripts; use this.world instead.',
      });
    }
  });

  return markers;
}

/** Ambient TypeScript definitions loaded into Monaco IntelliSense. */
export const GAME_BEHAVIOUR_DTS = `
declare type ParticlePreset = 'burst' | 'spark' | 'energy' | 'dust' | 'snow';
declare type PhysicalMaterialId = 'rubber' | 'metal' | 'wood' | 'stone' | 'snow' | 'energy';

interface ScriptTransformRef {
  x: number;
  y: number;
  angle: number;
}

interface ScriptRigidbodyRef {
  vx: number;
  vy: number;
  angularVel: number;
  readonly radius: number;
  readonly isStatic: boolean;
  addForce(fx: number, fy: number): void;
  addImpulse(ix: number, iy: number): void;
  setVelocity(vx: number, vy: number): void;
}

interface ScriptInputRef {
  readonly moveX: number;
  readonly moveY: number;
  readonly primaryPressed: boolean;
  readonly primaryHeld: boolean;
  readonly secondaryHeld: boolean;
}

interface ScriptTimeRef {
  readonly tick: number;
  readonly dt: number;
  readonly elapsed: number;
}

interface ScriptEntityRef {
  readonly id: number;
  readonly name: string;
  readonly tag: string;
  readonly materialId: PhysicalMaterialId;
  readonly transform: ScriptTransformRef;
  readonly rigidbody: ScriptRigidbodyRef;
}

interface ScriptWorldRef {
  readonly score: number;
  readonly gravity: number;
  addScore(points: number): void;
  findByTag(tag: string): ScriptEntityRef[];
  findByName(name: string): ScriptEntityRef | null;
  spawn(opts: {
    name?: string;
    tag?: string;
    materialId?: PhysicalMaterialId;
    shape?: 'sphere' | 'box' | 'capsule';
    x?: number;
    y?: number;
    vx?: number;
    vy?: number;
    radius?: number;
    isStatic?: boolean;
  }): number;
  destroy(entityId: number): void;
  emitBurst(x: number, y: number, count?: number, preset?: ParticlePreset): void;
  shakeCamera(amount?: number): void;
  nextLevel(): boolean;
  win(): void;
  lose(): void;
  log(message: string): void;
}

declare class GameBehaviour {
  entity: ScriptEntityRef;
  transform: ScriptTransformRef;
  rigidbody: ScriptRigidbodyRef;
  input: ScriptInputRef;
  time: ScriptTimeRef;
  world: ScriptWorldRef;
  onAwake(): void;
  onStart(): void;
  onFixedUpdate(dt: number): void;
  onCollisionEnter(other: ScriptEntityRef, impactSpeed: number): void;
  onTriggerEnter(zoneLabel: string, zoneId: number): void;
  onDestroy(): void;
}

declare function clamp(value: number, min: number, max: number): number;
declare function damp(current: number, target: number, lambda: number, dt: number): number;
`;

