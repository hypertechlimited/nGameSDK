/**
 * Standalone 3D-Look HTML5 Game Exporter (AlpenCore SDK).
 * Bundles any AlpenEngine Project Snapshot into a single self-contained,
 * zero-CDN runnable HTML file featuring:
 * - Shaded 3D-look rendering matched to lighting preset (studio/sunset/arctic/wireframe)
 * - Soft radial contact shadows, perspective floor grid, glow halos, particles & joints
 * - Fixed-timestep physics, Web Audio procedural foley, When-Then Rule Engine
 * - Compiled GameBehaviour TypeScript scripts & Visual Graphs running live!
 * - Score, timer, and win/lose Goal HUD + pointer drag-throw + mobile touch controls
 */
import type { EngineProjectSnapshot } from './engineRuntime';
import { PHYSICAL_MATERIALS } from './materials';
import { stripTypeScript } from './scripting';
import { compileVisualGraphToTs } from './visualGraph';

function escapeJsonForInlineScript(json: string): string {
  return json.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface ExportedScriptBundle {
  id: string;
  name: string;
  className: string;
  js: string;
}

function buildExportedScripts(snapshot: EngineProjectSnapshot): ExportedScriptBundle[] {
  const out: ExportedScriptBundle[] = [];
  const seenIds = new Set<string>();
  const assets = snapshot.scripts?.assets ?? [];

  for (const asset of assets) {
    const m = asset.source.match(/\bclass\s+(\w+)\s+extends\s+GameBehaviour\b/);
    if (!m) continue;
    seenIds.add(asset.id);
    out.push({
      id: asset.id,
      name: asset.name,
      className: m[1],
      js: stripTypeScript(asset.source),
    });
  }

  // Also auto-compile any Visual Script Graphs not already emitted
  const graphs = snapshot.visualGraphs ?? [];
  for (const g of graphs) {
    if (g.scriptId && seenIds.has(g.scriptId)) continue;
    const compiled = compileVisualGraphToTs(g, { allGraphs: graphs });
    out.push({
      id: g.scriptId ?? g.id,
      name: `${compiled.className}.ts`,
      className: compiled.className,
      js: stripTypeScript(compiled.source),
    });
  }

  return out;
}

export function buildStandaloneGameHtml(
  snapshot: EngineProjectSnapshot,
  title = 'AlpenCore Exported Game',
  worldBounds: { minX: number; maxX: number; minY: number; maxY: number } = {
    minX: -5.5,
    maxX: 5.5,
    minY: 0,
    maxY: 6.2,
  }
): string {
  const safeTitle = escapeHtml(
    (title || '').replace(/[<>]/g, '').trim().slice(0, 64) || 'AlpenCore Game'
  );
  const payload = escapeJsonForInlineScript(JSON.stringify(snapshot));
  const boundsJson = escapeJsonForInlineScript(JSON.stringify(worldBounds));
  const materialsJson = escapeJsonForInlineScript(JSON.stringify(PHYSICAL_MATERIALS));
  const scriptsBundle = escapeJsonForInlineScript(JSON.stringify(buildExportedScripts(snapshot)));
  const bindingsJson = escapeJsonForInlineScript(JSON.stringify(snapshot.scripts?.bindings ?? []));

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<title>${safeTitle}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 100%; height: 100%; overflow: hidden; background: #0c1620; color: #eef4f9; font-family: system-ui, -apple-system, sans-serif; touch-action: none; }
  canvas { display: block; width: 100%; height: 100%; }
  .bar { position: fixed; top: 12px; left: 12px; right: 12px; display: flex; align-items: center; justify-content: space-between; pointer-events: none; gap: 8px; flex-wrap: wrap; }
  .chip { pointer-events: auto; background: rgba(16,28,38,0.92); border: 1px solid rgba(255,255,255,0.16); border-radius: 10px; padding: 8px 12px; font-size: 12px; font-weight: 700; color: #eef4f9; display: flex; align-items: center; gap: 10px; }
  .score { color: #f7c883; font-variant-numeric: tabular-nums; }
  .timer { color: #5ec4f2; font-variant-numeric: tabular-nums; }
  .btn { cursor: pointer; background: #e88d2a; color: #0c1620; border: none; border-radius: 8px; padding: 8px 12px; font-size: 12px; font-weight: 800; }
  .btn.alt { background: rgba(24,38,50,0.92); color: #eef4f9; border: 1px solid rgba(255,255,255,0.16); }
  .goal-banner { position: fixed; inset: 0; display: none; align-items: center; justify-content: center; background: rgba(8,14,20,0.72); z-index: 20; }
  .goal-banner.show { display: flex; }
  .goal-card { background: #14222f; border: 1px solid rgba(255,255,255,0.2); border-radius: 16px; padding: 24px 32px; text-align: center; min-width: 260px; }
  .goal-card h2 { font-size: 24px; margin-bottom: 6px; }
  .goal-card p { font-size: 13px; color: #9eb6cb; margin-bottom: 16px; }
  .touch { position: fixed; bottom: 16px; left: 16px; right: 16px; display: flex; justify-content: space-between; align-items: flex-end; pointer-events: none; }
  .pad { pointer-events: auto; display: grid; grid-template-columns: 48px 48px 48px; gap: 6px; }
  .pad button, .acts button { width: 48px; height: 48px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.18); background: rgba(20,32,42,0.88); color: #eef4f9; font-weight: 800; font-size: 15px; cursor: pointer; }
  .acts { pointer-events: auto; display: flex; gap: 8px; }
  .acts button { width: auto; padding: 0 16px; background: #5dd39e; color: #0c1620; border: none; }
  @media (min-width: 900px) { .hint { display: inline; } }
  .hint { display: none; color: #9eb6cb; font-weight: 500; }
</style>
</head>
<body>
<canvas id="game"></canvas>
<div class="bar">
  <div class="chip">
    <span>${safeTitle}</span>
    <span class="score" id="scoreHud">Score: 0</span>
    <span class="timer" id="timerHud" style="display:none">0s</span>
    <span class="hint">· Drag to throw · WASD move · Space burst</span>
  </div>
  <div style="display:flex;gap:6px;pointer-events:auto;">
    <button class="btn alt" id="audioBtn">Audio On</button>
    <button class="btn alt" id="resetBtn">Reset</button>
  </div>
</div>
<div class="goal-banner" id="goalBanner">
  <div class="goal-card">
    <h2 id="goalTitle">You Win!</h2>
    <p id="goalSub">Final Score: 0</p>
    <button class="btn" id="replayBtn">Play Again</button>
  </div>
</div>
<div class="touch">
  <div class="pad">
    <span></span><button data-dir="up">▲</button><span></span>
    <button data-dir="left">◄</button><button data-dir="down">▼</button><button data-dir="right">►</button>
  </div>
  <div class="acts">
    <button id="burstBtn">BURST</button>
  </div>
</div>
<script>
const SNAPSHOT = ${payload};
const MATS = ${materialsJson};
const EXPORTED_SCRIPTS = ${scriptsBundle};
const SCRIPT_BINDINGS = ${bindingsJson};
const BOUNDS = ${boundsJson};
const LIGHTING = {
  studio: { top: '#0e1923', bottom: '#1b2c3b', floor: '#13212c', grid: 'rgba(94,196,242,0.22)', rim: '#7ac7f5', key: '#fff1dc', wire: false },
  sunset: { top: '#1d1224', bottom: '#3a2232', floor: '#2a1c28', grid: 'rgba(255,154,84,0.24)', rim: '#9c72e8', key: '#ffae70', wire: false },
  arctic: { top: '#9ab9d1', bottom: '#dce8f2', floor: '#c6d9e8', grid: 'rgba(32,64,96,0.18)', rim: '#5ec4f2', key: '#ffffff', wire: false },
  wireframe: { top: '#070e14', bottom: '#0e1821', floor: '#0a1219', grid: 'rgba(93,211,158,0.28)', rim: '#5dd39e', key: '#5ec4f2', wire: true }
};
const PRESET = LIGHTING[SNAPSHOT.lightingPreset || 'studio'] || LIGHTING.studio;
let loggedErrors = 0;
function logRuntimeErr(scope, err) {
  if (loggedErrors < 12) {
    loggedErrors += 1;
    console.warn('[AlpenCore Runtime:' + scope + ']', err);
  }
}

// Lightweight terrain & road snow-drift support for exported worlds
const TERRAIN_CFG = (SNAPSHOT.terrain && SNAPSHOT.terrain.config) || { enabled: false };
const ROAD_CFG = (SNAPSHOT.road && SNAPSHOT.road.config) || { enabled: false, controlPoints: [], driftCount: 0, driftHeight: 0.45, roadWidth: 1.8 };
function terrainHeightAt(x) {
  if (!TERRAIN_CFG.enabled) return BOUNDS.minY;
  const f = TERRAIN_CFG.frequency || 0.22;
  const amp = TERRAIN_CFG.amplitude || 1.1;
  const bh = TERRAIN_CFG.baseHeight || 0.15;
  const s = (TERRAIN_CFG.seed || 4096) * 0.013;
  return Math.max(0.05, bh + Math.abs(Math.sin(x * f + s) * 0.65 + Math.cos(x * f * 2.1 - s) * 0.35) * amp * 0.55);
}
let roadDrifts = [];
function initRoadDrifts() {
  roadDrifts = [];
  if (!ROAD_CFG.enabled || !ROAD_CFG.controlPoints || ROAD_CFG.controlPoints.length < 2) return;
  const saved = (SNAPSHOT.road && SNAPSHOT.road.drifts) || [];
  const pts = ROAD_CFG.controlPoints;
  const cnt = ROAD_CFG.driftCount || 8;
  for (let i = 0; i < cnt; i++) {
    const t = (i + 0.5) / cnt;
    const f = t * (pts.length - 1);
    const idx = Math.min(pts.length - 2, Math.floor(f));
    const u = f - idx;
    const x = pts[idx].x + (pts[idx + 1].x - pts[idx].x) * u;
    const prev = saved.find(d => d.id === i + 1);
    roadDrifts.push({
      id: i + 1, x, y: terrainHeightAt(x),
      radius: Math.max(0.45, (ROAD_CFG.roadWidth || 1.8) * 0.42),
      mass: prev ? prev.mass : (ROAD_CFG.driftHeight || 0.45) * 1.4,
      initialMass: (ROAD_CFG.driftHeight || 0.45) * 1.4,
      cleared: prev ? prev.cleared : false
    });
  }
}

// GameBehaviour Runtime (matches AlpenCore scripting API)
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function damp(cur, target, lambda, dt) { return cur + (target - cur) * (1 - Math.exp(-lambda * dt)); }
class GameBehaviour {
  __bind(ctx) {
    this.entity = ctx.entity;
    this.transform = ctx.entity.transform;
    this.rigidbody = ctx.entity.rigidbody;
    this.input = ctx.input;
    this.time = ctx.time;
    this.world = ctx.world;
  }
  onAwake() {}
  onStart() {}
  onFixedUpdate() {}
  onCollisionEnter() {}
  onTriggerEnter() {}
  onDestroy() {}
}

const compiledCtors = new Map();
for (const scr of EXPORTED_SCRIPTS) {
  try {
    const fn = new Function('GameBehaviour','Math','clamp','damp','window','document','fetch','globalThis',
      '"use strict";\\n' + scr.js + '\\nreturn typeof ' + scr.className + ' === "function" ? ' + scr.className + ' : null;');
    const ctor = fn(GameBehaviour, Math, clamp, damp, undefined, undefined, undefined, undefined);
    if (ctor) compiledCtors.set(scr.id, ctor);
  } catch (e) { logRuntimeErr('compile:' + scr.name, e); }
}

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const scoreHud = document.getElementById('scoreHud');
const timerHud = document.getElementById('timerHud');
const goalBanner = document.getElementById('goalBanner');
const goalTitle = document.getElementById('goalTitle');
const goalSub = document.getElementById('goalSub');
let audioOn = true;
let audioCtx = null;

function playFoley(matId, intensity) {
  if (!audioOn) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const m = (MATS[matId] || MATS.rubber).audio;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = m.waveform;
    osc.frequency.setValueAtTime(m.baseFreqHz * (0.9 + Math.random() * 0.2), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(35, m.baseFreqHz * 0.55), now + m.decaySec);
    gain.gain.setValueAtTime(Math.min(0.22, intensity * 0.2), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + m.decaySec);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + m.decaySec + 0.02);
  } catch (err) { logRuntimeErr('audio', err); }
}

let bodies = [], joints = [], triggers = [], rules = [], parents = new Map(), particles = [], scriptInstances = [];
let gravity = SNAPSHOT.gravity || 9.8;
let tick = 0, score = 0, elapsed = 0, goalStatus = 'playing';
const goal = SNAPSHOT.goal || { enabled: false, targetScore: 100, timeLimitSec: 0 };
const keys = { left: false, right: false, up: false, down: false, primary: false, prevPrimary: false };

function makeEntityRef(b) {
  return {
    get id() { return b.id; },
    get name() { return b.name; },
    get tag() { return b.tag || 'prop'; },
    get materialId() { return b.matId; },
    transform: {
      get x() { return b.x; }, set x(v) { if (Number.isFinite(v)) b.x = v; },
      get y() { return b.y; }, set y(v) { if (Number.isFinite(v)) b.y = v; },
      get angle() { return b.angle; }, set angle(v) { if (Number.isFinite(v)) b.angle = v; }
    },
    rigidbody: {
      get vx() { return b.vx; }, set vx(v) { if (Number.isFinite(v)) b.vx = v; },
      get vy() { return b.vy; }, set vy(v) { if (Number.isFinite(v)) b.vy = v; },
      get angularVel() { return b.angularVel || 0; }, set angularVel(v) { if (Number.isFinite(v)) b.angularVel = v; },
      get radius() { return b.radius; },
      get isStatic() { return b.isStatic; },
      addForce(fx, fy) { if (b.isStatic) return; const m = b.invMass > 0 ? b.invMass : 1; b.vx += fx * m / 60; b.vy += fy * m / 60; },
      addImpulse(ix, iy) { if (b.isStatic) return; b.vx += ix; b.vy += iy; },
      setVelocity(vx, vy) { if (b.isStatic) return; b.vx = vx; b.vy = vy; }
    }
  };
}

function buildScriptCtx(b) {
  const moveX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const moveY = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
  return {
    entity: makeEntityRef(b),
    input: { moveX, moveY, primaryPressed: keys.primary && !keys.prevPrimary, primaryHeld: keys.primary, secondaryHeld: false },
    time: { tick, dt: 1/60, elapsed },
    world: {
      get score() { return score; },
      get gravity() { return gravity; },
      addScore(n) { if (Number.isFinite(n)) score += Math.round(n); },
      findByTag(tag) { return bodies.filter(x => (x.tag || 'prop') === tag).map(makeEntityRef); },
      findByName(name) { const f = bodies.find(x => x.name === name); return f ? makeEntityRef(f) : null; },
      spawn(opts) {
        const id = bodies.reduce((m, x) => Math.max(m, x.id), 0) + 1;
        const mat = getMat(opts.materialId || 'rubber');
        bodies.push({ id, name: opts.name || 'Spawned', tag: opts.tag || 'prop', x: opts.x || 0, y: opts.y || 2, vx: opts.vx || 0, vy: opts.vy || 0, angle: 0, angularVel: 0, radius: opts.radius || 0.4, invMass: opts.isStatic ? 0 : 1, isStatic: !!opts.isStatic, shape: opts.shape || 'sphere', matId: mat.id || 'rubber', color: mat.color });
        return id;
      },
      destroy(id) { bodies = bodies.filter(x => x.id !== id); },
      emitBurst(x, y, c, preset) { emit(x, y, preset === 'spark' ? '#f7c883' : preset === 'energy' ? '#5ec4f2' : '#eef4f9', Math.min(28, c || 8)); },
      win() { showGoal(true, 'Goal WON · Score ' + score); },
      lose() { showGoal(false, 'Goal LOST · Score ' + score); },
      log(msg) { console.log('[Script]', msg); }
    }
  };
}

function loadScene() {
  for (const s of scriptInstances) { try { s.inst.onDestroy(); } catch (err) { logRuntimeErr('onDestroy', err); } }
  scriptInstances = [];
  bodies = [];
  initRoadDrifts();
  joints = (SNAPSHOT.joints || []).map(j => ({ ...j }));
  triggers = (SNAPSHOT.triggers || []).map(z => ({ ...z, fired: new Set() }));
  rules = (SNAPSHOT.rules || []).map(r => ({ ...r }));
  parents = new Map((SNAPSHOT.hierarchy || []).map(h => [h.id, h.parentId]));
  particles = [];
  tick = 0; score = 0; elapsed = 0; goalStatus = 'playing';
  goalBanner.classList.remove('show');
  for (const e of (SNAPSHOT.scene && SNAPSHOT.scene.entities) || []) {
    const t = e.components.transform || { x: 0, y: 1, rotY: 0 };
    const p = e.components.physics || { vx: 0, vy: 0, radius: 0.4, invMass: 1, restitution: 0.6 };
    const r = e.components.render || { color: '#e88d2a' };
    const meta = e.components.meta || {};
    bodies.push({
      id: e.id, name: e.name, tag: e.tag || 'prop', x: t.x, y: t.y, vx: p.vx || 0, vy: p.vy || 0,
      angle: t.rotY || 0, angularVel: 0, radius: p.radius || 0.4, invMass: p.invMass,
      isStatic: meta.isStatic === true || p.invMass === 0,
      shape: meta.shape || 'sphere', matId: meta.material || 'rubber', color: r.color || '#e88d2a'
    });
  }
  for (const bnd of SCRIPT_BINDINGS) {
    if (!bnd.enabled) continue;
    const ctor = compiledCtors.get(bnd.scriptId);
    const body = bodies.find(x => x.id === bnd.entityId);
    if (!ctor || !body) continue;
    try {
      const inst = new ctor();
      inst.__bind(buildScriptCtx(body));
      inst.onAwake();
      scriptInstances.push({ entityId: bnd.entityId, inst, started: false });
    } catch (err) { logRuntimeErr('onAwake', err); }
  }
  updateHud();
}

function updateHud() {
  scoreHud.textContent = goal.enabled ? ('Score: ' + score + ' / ' + goal.targetScore) : ('Score: ' + score);
  if (goal.enabled && goal.timeLimitSec > 0) {
    timerHud.style.display = 'inline';
    const left = Math.max(0, Math.ceil(goal.timeLimitSec - elapsed));
    timerHud.textContent = left + 's';
  } else {
    timerHud.style.display = 'none';
  }
}

function showGoal(won, text) {
  if (goalStatus !== 'playing') return;
  goalStatus = won ? 'won' : 'lost';
  goalTitle.textContent = won ? 'You Win!' : 'Game Over';
  goalTitle.style.color = won ? '#5dd39e' : '#f59d7a';
  goalSub.textContent = text;
  goalBanner.classList.add('show');
}

function runRules(eventKind, filterId, entity) {
  for (const r of rules) {
    if (!r.enabled || r.when !== eventKind) continue;
    if (eventKind === 'tick_interval') {
      if (tick <= 0 || tick % Math.max(10, r.intervalTicks || 90) !== 0) continue;
    } else if (r.filterId > 0 && r.filterId !== filterId) {
      continue;
    }
    const target = entity || bodies.find(b => !b.isStatic);
    if (r.then === 'score_add') score += Math.round(r.value || 10);
    else if (r.then === 'impulse_up' && target && !target.isStatic) target.vy = Math.max(target.vy, r.value || 6);
    else if (r.then === 'emit_burst' && target) emit(target.x, target.y, '#5ec4f2', Math.min(24, Math.round(r.value || 12)));
    else if (r.then === 'swap_material' && target && r.materialId && MATS[r.materialId]) { target.matId = r.materialId; target.color = MATS[r.materialId].color; }
    else if (r.then === 'win_game') showGoal(true, 'Goal triggered · Score ' + score);
    else if (r.then === 'lose_game') showGoal(false, 'Score ' + score);
  }
}

function getMat(id) { return MATS[id] || MATS.rubber; }
function emit(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 1.5 + Math.random() * 4.5;
    particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 1.5, life: 0.45 + Math.random() * 0.4, age: 0, color });
  }
}

function getView() {
  const w = canvas.width, h = canvas.height;
  const scale = Math.min(w / 12.6, h / 7.8);
  return { ox: w * 0.5, oy: h * 0.84, scale };
}
function toScreen(x, y, v) { return { sx: v.ox + x * v.scale, sy: v.oy - y * v.scale }; }
function toWorld(sx, sy, v) { return { x: (sx - v.ox) / v.scale, y: (v.oy - sy) / v.scale }; }

function step(dt) {
  if (goalStatus !== 'playing') return;
  tick += 1;
  elapsed += dt;

  // Step GameBehaviour scripts
  for (const s of scriptInstances) {
    const b = bodies.find(x => x.id === s.entityId);
    if (!b) continue;
    try {
      s.inst.__bind(buildScriptCtx(b));
      if (!s.started) { s.started = true; s.inst.onStart(); }
      s.inst.onFixedUpdate(dt);
    } catch (err) { logRuntimeErr('onFixedUpdate', err); }
  }

  const moveX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const moveY = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
  if (scriptInstances.length === 0 && (moveX || moveY)) {
    const actor = bodies.find(b => !b.isStatic && !parents.get(b.id));
    if (actor) {
      actor.vx += moveX * 18 * dt;
      actor.vy += (actor.tag === 'plow' ? 0 : moveY * 18 * dt);
    }
  }
  for (const b of bodies) {
    if (b.isStatic || parents.get(b.id)) continue;
    const m = getMat(b.matId);
    const drag = Math.exp(-m.linearDrag * dt);
    b.vy -= gravity * dt;
    b.vx *= drag; b.vy *= drag;
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.angle += b.vx * dt;
    const floorAt = terrainHeightAt(b.x);
    if (b.y - b.radius < floorAt) {
      const imp = Math.abs(b.vy); b.y = floorAt + b.radius; b.vy = b.tag === 'plow' ? 0 : imp * m.restitution; b.vx *= 1 - m.friction * 0.14;
      if (b.tag === 'plow' && Math.abs(b.vx) > 0.2) {
        for (const d of roadDrifts) {
          if (!d.cleared && Math.abs(b.x - d.x) <= d.radius + b.radius) {
            d.mass = Math.max(0, d.mass - Math.abs(b.vx) * 0.12);
            b.vx *= 0.88;
            if (d.mass <= 0.04) { d.cleared = true; d.mass = 0; score += 20; emit(d.x, floorAt + 0.2, '#e8f4ff', 12); playFoley('snow', 0.8); }
          }
        }
      }
      if (imp > 1.4) { playFoley(b.matId, Math.min(1, imp / 9)); emit(b.x, floorAt, b.color, Math.min(6, Math.round(imp))); }
    }
    if (b.y + b.radius > BOUNDS.maxY) { b.y = BOUNDS.maxY - b.radius; b.vy = -Math.abs(b.vy) * m.restitution; }
    if (b.x - b.radius < BOUNDS.minX) { b.x = BOUNDS.minX + b.radius; b.vx = Math.abs(b.vx) * m.restitution; }
    if (b.x + b.radius > BOUNDS.maxX) { b.x = BOUNDS.maxX - b.radius; b.vx = -Math.abs(b.vx) * m.restitution; }
  }
  for (const j of joints) {
    const a = bodies.find(x => x.id === j.aId), b = bodies.find(x => x.id === j.bId);
    if (!a || !b) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-4;
    const nx = dx / d, ny = dy / d, err = d - j.restLength;
    const sum = (a.isStatic ? 0 : 1) + (b.isStatic ? 0 : 1);
    if (!sum) continue;
    const f = j.kind === 'distance' ? err * 0.5 : err * (j.stiffness || 14) * dt;
    if (!a.isStatic) { a.vx += nx * f; a.vy += ny * f; }
    if (!b.isStatic) { b.vx -= nx * f; b.vy -= ny * f; }
  }
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      if (parents.get(a.id) || parents.get(b.id)) continue;
      const invSum = (a.isStatic ? 0 : a.invMass) + (b.isStatic ? 0 : b.invMass);
      if (invSum <= 0) continue;
      const dx = a.x - b.x, dy = a.y - b.y, minD = a.radius + b.radius, d2 = dx*dx + dy*dy;
      if (d2 >= minD*minD) continue;
      const d = Math.sqrt(Math.max(d2, 1e-6)), nx = dx / d, ny = dy / d, ov = minD - d;
      const ia = a.isStatic ? 0 : a.invMass, ib = b.isStatic ? 0 : b.invMass;
      a.x += nx * ov * (ia / invSum); a.y += ny * ov * (ia / invSum);
      b.x -= nx * ov * (ib / invSum); b.y -= ny * ov * (ib / invSum);
      const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (vn < 0) {
        const e = Math.min(getMat(a.matId).restitution, getMat(b.matId).restitution);
        const imp = (-(1 + e) * vn) / invSum;
        a.vx += nx * imp * ia; a.vy += ny * imp * ia;
        b.vx -= nx * imp * ib; b.vy -= ny * imp * ib;
        const speed = -vn;
        if (speed > 1.2) playFoley(a.matId, Math.min(1, speed / 9));
        if (speed > 0.9) {
          for (const s of scriptInstances) {
            if (s.entityId === a.id) { try { s.inst.__bind(buildScriptCtx(a)); s.inst.onCollisionEnter(makeEntityRef(b), speed); } catch (err) { logRuntimeErr('onCollision', err); } }
            if (s.entityId === b.id) { try { s.inst.__bind(buildScriptCtx(b)); s.inst.onCollisionEnter(makeEntityRef(a), speed); } catch (err) { logRuntimeErr('onCollision', err); } }
          }
        }
        if (speed > 1.8) runRules('collision_heavy', a.id, a);
      }
    }
  }
  for (const z of triggers) {
    if (z.enabled === false) continue;
    for (const b of bodies) {
      if (b.isStatic) continue;
      const inside = Math.hypot(b.x - z.x, b.y - z.y) <= z.radius + b.radius;
      if (inside && !z.fired.has(b.id)) {
        z.fired.add(b.id);
        for (const s of scriptInstances) {
          if (s.entityId === b.id) { try { s.inst.__bind(buildScriptCtx(b)); s.inst.onTriggerEnter(z.label, z.id); } catch (err) { logRuntimeErr('onTrigger', err); } }
        }
        runRules('trigger_enter', z.id, b);
        if (z.action === 'impulse_up') { b.vy = Math.max(b.vy, 6.2); playFoley('energy', 0.7); emit(b.x, b.y, '#5dd39e', 10); }
        else if (z.action === 'emit_burst') { emit(b.x, b.y, '#e88d2a', 14); }
      } else if (!inside) { z.fired.delete(b.id); }
    }
  }
  runRules('tick_interval', 0, null);
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.age += dt; p.vy -= gravity * 0.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.y < terrainHeightAt(p.x)) { p.y = terrainHeightAt(p.x); p.vy *= -0.35; }
    if (p.age >= p.life) particles.splice(i, 1);
  }
  if (goal.enabled) {
    if (score >= goal.targetScore) showGoal(true, 'Reached ' + score + ' / ' + goal.targetScore + ' points!');
    else if (goal.timeLimitSec > 0 && elapsed >= goal.timeLimitSec) showGoal(false, 'Time up! Final score: ' + score);
  }
  keys.prevPrimary = keys.primary;
  updateHud();
}

function draw() {
  const v = getView(), w = canvas.width, h = canvas.height;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, PRESET.top);
  sky.addColorStop(1, PRESET.bottom);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);

  const flL = toScreen(-7, 0, v), flR = toScreen(7, 0, v);
  const deckH = h - flL.sy;
  ctx.fillStyle = PRESET.floor;
  ctx.fillRect(0, flL.sy, w, Math.max(0, deckH));
  ctx.strokeStyle = PRESET.grid; ctx.lineWidth = 1.5;
  for (let gx = -6; gx <= 6; gx++) {
    const top = toScreen(gx, 0, v);
    ctx.beginPath(); ctx.moveTo(top.sx, top.sy); ctx.lineTo(v.ox + gx * v.scale * 1.45, h); ctx.stroke();
  }
  ctx.strokeStyle = PRESET.rim; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(flL.sx, flL.sy); ctx.lineTo(flR.sx, flR.sy); ctx.stroke();

  if (TERRAIN_CFG.enabled) {
    ctx.beginPath();
    const startS = toScreen(BOUNDS.minX, terrainHeightAt(BOUNDS.minX), v);
    ctx.moveTo(startS.sx, startS.sy);
    for (let sx = BOUNDS.minX; sx <= BOUNDS.maxX + 0.05; sx += 0.25) {
      const pt = toScreen(sx, terrainHeightAt(sx), v);
      ctx.lineTo(pt.sx, pt.sy);
    }
    const endFl = toScreen(BOUNDS.maxX, 0, v);
    const begFl = toScreen(BOUNDS.minX, 0, v);
    ctx.lineTo(endFl.sx, endFl.sy);
    ctx.lineTo(begFl.sx, begFl.sy);
    ctx.closePath();
    ctx.fillStyle = 'rgba(220, 236, 250, 0.25)';
    ctx.fill();
    ctx.strokeStyle = '#d4e8f8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let sx = BOUNDS.minX; sx <= BOUNDS.maxX + 0.05; sx += 0.25) {
      const pt = toScreen(sx, terrainHeightAt(sx), v);
      if (sx === BOUNDS.minX) ctx.moveTo(pt.sx, pt.sy); else ctx.lineTo(pt.sx, pt.sy);
    }
    ctx.stroke();
  }

  for (const d of roadDrifts) {
    if (d.cleared || d.mass <= 0.02) continue;
    const ds = toScreen(d.x, terrainHeightAt(d.x), v);
    const rx = d.radius * v.scale;
    const ry = Math.max(8, (d.mass / (d.initialMass || 0.6)) * rx * 0.65);
    ctx.fillStyle = '#e8f4ff';
    ctx.beginPath();
    ctx.ellipse(ds.sx, ds.sy, rx, ry, 0, Math.PI, 0);
    ctx.fill();
  }

  if (!PRESET.wire) {
    for (const b of bodies) {
      const sh = toScreen(b.x, terrainHeightAt(b.x), v);
      const lift = Math.max(0, b.y - b.radius - terrainHeightAt(b.x));
      const fade = Math.max(0.08, 0.55 - lift * 0.08);
      const rx = b.radius * v.scale * (1.15 + lift * 0.12);
      const ry = Math.max(4, rx * 0.24);
      const rg = ctx.createRadialGradient(sh.sx, sh.sy + 4, 2, sh.sx, sh.sy + 4, rx);
      rg.addColorStop(0, 'rgba(0,0,0,' + fade.toFixed(2) + ')');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.ellipse(sh.sx, sh.sy + 4, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  for (const z of triggers) {
    if (z.enabled === false) continue;
    const s = toScreen(z.x, z.y, v);
    ctx.strokeStyle = z.action === 'impulse_up' ? '#5dd39e' : '#e88d2a';
    ctx.lineWidth = 3; ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.arc(s.sx, s.sy, z.radius * v.scale, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const j of joints) {
    const a = bodies.find(x => x.id === j.aId), b = bodies.find(x => x.id === j.bId);
    if (!a || !b) continue;
    const sa = toScreen(a.x, a.y, v), sb = toScreen(b.x, b.y, v);
    ctx.strokeStyle = '#f7c883'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(sa.sx, sa.sy); ctx.lineTo(sb.sx, sb.sy); ctx.stroke();
  }

  for (const b of bodies) {
    const pid = parents.get(b.id);
    const parent = pid ? bodies.find(x => x.id === pid) : null;
    const wx = parent ? parent.x + b.x : b.x;
    const wy = parent ? parent.y + b.y : b.y;
    const s = toScreen(wx, wy, v), r = b.radius * v.scale;
    ctx.save(); ctx.translate(s.sx, s.sy);
    if (PRESET.wire) {
      ctx.rotate(b.angle);
      ctx.strokeStyle = b.color; ctx.lineWidth = 2;
      if (b.shape === 'box') ctx.strokeRect(-r*0.85, -r*0.85, r*1.7, r*1.7);
      else { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI*2); ctx.stroke(); }
    } else if (b.shape === 'box') {
      ctx.rotate(b.angle);
      const sz = r * 1.65;
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(-sz*0.5 + 5, -sz*0.5 + 6, sz, sz);
      const bg = ctx.createLinearGradient(-sz*0.5, -sz*0.5, sz*0.5, sz*0.5);
      bg.addColorStop(0, PRESET.key);
      bg.addColorStop(0.28, b.color);
      bg.addColorStop(1, '#0c1620');
      ctx.fillStyle = bg; ctx.fillRect(-sz*0.5, -sz*0.5, sz, sz);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1.5; ctx.strokeRect(-sz*0.5, -sz*0.5, sz, sz);
    } else {
      if (b.matId === 'energy') {
        const glow = ctx.createRadialGradient(0, 0, r*0.4, 0, 0, r*1.85);
        glow.addColorStop(0, b.color);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.45; ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(0, 0, r*1.85, 0, Math.PI*2); ctx.fill(); ctx.globalAlpha = 1;
      }
      const sg = ctx.createRadialGradient(-r*0.32, -r*0.36, r*0.08, 0, 0, r*1.08);
      sg.addColorStop(0, '#ffffff');
      sg.addColorStop(0.25, b.color);
      sg.addColorStop(0.88, b.color);
      sg.addColorStop(1, '#091119');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI*2); ctx.fill();
    }
    ctx.restore();
  }
  for (const p of particles) {
    const s = toScreen(p.x, p.y, v);
    ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(s.sx, s.sy, 4.5, 0, Math.PI*2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

let dragBody = null, lastPtr = null;
canvas.addEventListener('pointerdown', (e) => {
  const v = getView(), w = toWorld(e.clientX * devicePixelRatio, e.clientY * devicePixelRatio, v);
  dragBody = bodies.find(b => !b.isStatic && Math.hypot(b.x - w.x, b.y - w.y) <= b.radius * 1.45) || null;
  lastPtr = w;
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragBody) return;
  const v = getView(), w = toWorld(e.clientX * devicePixelRatio, e.clientY * devicePixelRatio, v);
  dragBody.vx = (w.x - lastPtr.x) * 32; dragBody.vy = (w.y - lastPtr.y) * 32;
  dragBody.x = w.x; dragBody.y = Math.max(dragBody.radius, w.y);
  lastPtr = w;
});
window.addEventListener('pointerup', () => { dragBody = null; });

function burstAll() {
  runRules('key_space', 0, null);
  for (const b of bodies) { if (!b.isStatic) { b.vy += 5.8; b.vx += (Math.random() - 0.5) * 6; emit(b.x, b.y, b.color, 6); } }
  playFoley('energy', 0.8);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
  if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.up = true;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.down = true;
  if (e.code === 'Space') { keys.primary = true; burstAll(); }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.up = false;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.down = false;
  if (e.code === 'Space') keys.primary = false;
});
document.querySelectorAll('[data-dir]').forEach(btn => {
  const dir = btn.getAttribute('data-dir');
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); keys[dir] = true; });
  btn.addEventListener('pointerup', () => { keys[dir] = false; });
  btn.addEventListener('pointercancel', () => { keys[dir] = false; });
  btn.addEventListener('pointerleave', () => { keys[dir] = false; });
});
document.getElementById('burstBtn').onclick = burstAll;
document.getElementById('resetBtn').onclick = loadScene;
document.getElementById('replayBtn').onclick = loadScene;
document.getElementById('audioBtn').onclick = (e) => { audioOn = !audioOn; e.target.textContent = audioOn ? 'Audio On' : 'Muted'; };

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();
loadScene();

let last = performance.now(), acc = 0;
function loop(now) {
  acc += Math.min(0.08, (now - last) / 1000); last = now;
  while (acc >= 1/60) { step(1/60); acc -= 1/60; }
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
</script>
</body>
</html>`;
}
