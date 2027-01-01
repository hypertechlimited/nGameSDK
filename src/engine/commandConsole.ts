/**
 * Live Engine Command Console API (AlpenCore Engine).
 * Parses typed developer or AI-agent commands and executes them directly
 * against AlpenEngine and optional workbench host actions.
 */
import type { AnimationPresetId } from './animation';
import { runEngineBenchmark, type EngineBenchmarkReport } from './benchmark';
import type { AlpenEngine } from './engineRuntime';
import type { JointKind } from './joints';
import { isPhysicalMaterialId, type PhysicalMaterialId } from './materials';
import type { ParticlePreset } from './particles';
import type { TriggerAction } from './triggers';

export interface ConsoleEntry {
  id: number;
  kind: 'input' | 'ok' | 'info' | 'error';
  text: string;
}

export interface ConsoleHostHooks {
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  onStep?: () => void;
  onReset?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onSelectEntity?: (id: number | null) => void;
  onSetBackend?: (mode: '2d' | 'split' | '3d') => void;
  onSaveSlot?: (name: string) => { ok: boolean; message: string };
  onBenchmarkReport?: (report: EngineBenchmarkReport) => void;
  onSetSwarm?: (count: number, mode?: 'worker' | 'main') => void;
  onSetLighting?: (preset: 'studio' | 'sunset' | 'arctic' | 'wireframe') => void;
  onSetGizmo?: (mode: 'off' | 'translate' | 'rotate') => void;
  onExportHtml?: () => void;
  onClearLog?: () => void;
}

export interface ConsoleResult {
  kind: 'ok' | 'info' | 'error';
  text: string;
  shouldClear?: boolean;
}

export const CONSOLE_COMMAND_HINTS: string[] = [
  'help',
  'status',
  'list',
  'spawn rubber sphere 0 4',
  'remove <id>',
  'move <id> <x> <y>',
  'impulse <id> <vx> <vy>',
  'material <id> <metal|rubber|wood|stone|snow|energy>',
  'joint <aId> <bId> [spring|distance]',
  'trigger <x> <y> [radius] [impulse_up|emit_burst|log_only]',
  'burst <x> <y> [count] [spark|dust|energy|snow|burst]',
  'anim <id> <bob|spin|pendulum|hop>',
  'raycast <ox> <oy> <dx> <dy>',
  'prefab list',
  'prefab stamp <index> [x] [y]',
  'gravity <value>',
  'terrain <on|off|seed <n>|amp <n>|resetsnow>',
  'road <on|off|reset>',
  'play | pause | stop | step | reset',
  'undo | redo',
  'view <2d|split|3d>',
  'save <name>',
  'selftest',
  'benchmark [bodies] [ticks]',
  'swarm <off|300|600|1200> [worker|main]',
  'lighting <studio|sunset|arctic|wireframe>',
  'gizmo <off|translate|rotate>',
  'exporthtml',
  'checksum',
  'clear',
];

function parseNum(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function executeEngineCommand(
  engine: AlpenEngine,
  rawCommand: string,
  hooks: ConsoleHostHooks = {}
): ConsoleResult {
  const trimmed = rawCommand.trim();
  if (!trimmed) {
    return { kind: 'info', text: 'Type "help" to list available engine commands.' };
  }

  const tokens = trimmed.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((t) => t.replace(/^"|"$/g, '')) ?? [];
  const cmd = (tokens[0] ?? '').toLowerCase();
  const args = tokens.slice(1);

  switch (cmd) {
    case 'help':
      return {
        kind: 'info',
        text: CONSOLE_COMMAND_HINTS.join(' | '),
      };

    case 'clear':
      hooks.onClearLog?.();
      return { kind: 'info', text: '', shouldClear: true };

    case 'status':
      return {
        kind: 'info',
        text: `mode=${engine.mode} tick=${engine.tick} entities=${engine.bodies.size} joints=${engine.joints.list().length} triggers=${engine.triggers.list().length} particles=${engine.particles.count} g=${engine.gravity.toFixed(2)} checksum=${engine.computeChecksum()}`,
      };

    case 'checksum':
      return { kind: 'ok', text: `checksum ${engine.computeChecksum()} (tick ${engine.tick})` };

    case 'list': {
      const flat = engine.sceneGraph.flatten();
      if (flat.length === 0) return { kind: 'info', text: 'Scene is empty.' };
      const lines = flat.map((n) => {
        const b = engine.bodies.get(n.id);
        if (!b) return '';
        return `#${b.id} ${b.name} [${b.materialId}/${b.shape}] (${b.x.toFixed(1)},${b.y.toFixed(1)})`;
      }).filter(Boolean);
      return { kind: 'info', text: lines.join(' · ') };
    }

    case 'spawn': {
      const matRaw = (args[0] ?? 'rubber').toLowerCase();
      const matId: PhysicalMaterialId = isPhysicalMaterialId(matRaw) ? matRaw : 'rubber';
      const shapeRaw = (args[1] ?? 'sphere').toLowerCase();
      const shape: 'sphere' | 'box' | 'capsule' =
        shapeRaw === 'box' || shapeRaw === 'capsule' ? shapeRaw : 'sphere';
      const x = args[2] !== undefined ? parseNum(args[2], 0) : undefined;
      const y = args[3] !== undefined ? parseNum(args[3], 3.5) : undefined;
      engine.pushUndoSnapshot();
      const id = engine.spawnEntity({ materialId: matId, shape, x, y, behavior: 'active' });
      hooks.onSelectEntity?.(id);
      return { kind: 'ok', text: `Spawned #${id} (${matId} ${shape})` };
    }

    case 'remove':
    case 'delete': {
      const id = parseNum(args[0], NaN);
      if (!Number.isFinite(id)) return { kind: 'error', text: 'Usage: remove <entityId>' };
      engine.pushUndoSnapshot();
      const ok = engine.removeEntity(id);
      if (!ok) return { kind: 'error', text: `Entity #${id} not found.` };
      hooks.onSelectEntity?.(null);
      return { kind: 'ok', text: `Removed entity #${id}` };
    }

    case 'move': {
      const id = parseNum(args[0], NaN);
      const b = engine.bodies.get(id);
      if (!b || args.length < 3) return { kind: 'error', text: 'Usage: move <entityId> <x> <y>' };
      engine.pushUndoSnapshot();
      b.x = parseNum(args[1], b.x);
      b.y = parseNum(args[2], b.y);
      engine.ecs.setComponent(b.id, 'transform', { x: b.x, y: b.y, z: 0, rotY: b.angle, scale: 1 });
      return { kind: 'ok', text: `Moved #${id} to (${b.x.toFixed(2)}, ${b.y.toFixed(2)})` };
    }

    case 'impulse': {
      const id = parseNum(args[0], NaN);
      const vx = parseNum(args[1], 0);
      const vy = parseNum(args[2], 5);
      if (!engine.bodies.has(id)) return { kind: 'error', text: 'Usage: impulse <entityId> <vx> <vy>' };
      engine.applyImpulse(id, vx, vy);
      return { kind: 'ok', text: `Applied impulse (${vx}, ${vy}) to #${id}` };
    }

    case 'material': {
      const id = parseNum(args[0], NaN);
      const matRaw = (args[1] ?? '').toLowerCase();
      if (!engine.bodies.has(id) || !isPhysicalMaterialId(matRaw)) {
        return { kind: 'error', text: 'Usage: material <id> <rubber|metal|wood|stone|snow|energy>' };
      }
      engine.pushUndoSnapshot();
      engine.setEntityMaterial(id, matRaw);
      return { kind: 'ok', text: `Set #${id} material to ${matRaw}` };
    }

    case 'joint': {
      const aId = parseNum(args[0], NaN);
      const bId = parseNum(args[1], NaN);
      const kind: JointKind = args[2] === 'distance' ? 'distance' : 'spring';
      if (!Number.isFinite(aId) || !Number.isFinite(bId)) {
        return { kind: 'error', text: 'Usage: joint <aId> <bId> [spring|distance]' };
      }
      engine.pushUndoSnapshot();
      const res = engine.addJoint(aId, bId, kind);
      if (!res.ok) return { kind: 'error', text: res.error };
      return { kind: 'ok', text: `Added ${kind} joint #${res.joint.id} (${aId} ↔ ${bId}, L=${res.joint.restLength.toFixed(2)})` };
    }

    case 'trigger': {
      const x = parseNum(args[0], 0);
      const y = parseNum(args[1], 1.2);
      const radius = parseNum(args[2], 1.0);
      const rawAct = args[3];
      const action: TriggerAction =
        rawAct === 'emit_burst' || rawAct === 'log_only' ? rawAct : 'impulse_up';
      engine.pushUndoSnapshot();
      const zone = engine.addTriggerZone(x, y, radius, action);
      return { kind: 'ok', text: `Added trigger ${zone.label} at (${x.toFixed(1)}, ${y.toFixed(1)}) [${action}]` };
    }

    case 'burst': {
      const x = parseNum(args[0], 0);
      const y = parseNum(args[1], 2.5);
      const count = parseNum(args[2], 16);
      const p = (args[3] ?? 'burst').toLowerCase();
      const preset: ParticlePreset =
        p === 'spark' || p === 'dust' || p === 'energy' || p === 'snow' ? p : 'burst';
      const spawned = engine.emitBurst(x, y, count, preset);
      return { kind: 'ok', text: `Emitted ${spawned} ${preset} particles at (${x.toFixed(1)}, ${y.toFixed(1)})` };
    }

    case 'anim': {
      const id = parseNum(args[0], NaN);
      const b = engine.bodies.get(id);
      const p = (args[1] ?? 'bob').toLowerCase();
      const preset: AnimationPresetId =
        p === 'spin' || p === 'pendulum' || p === 'hop' ? p : 'bob';
      if (!b) return { kind: 'error', text: 'Usage: anim <id> <bob|spin|pendulum|hop>' };
      engine.pushUndoSnapshot();
      const base = preset === 'pendulum' ? b.x : preset === 'spin' ? b.angle : b.y;
      const track = engine.animations.attachPreset(id, preset, base);
      return { kind: 'ok', text: `Attached ${preset} track #${track.id} to #${id}` };
    }

    case 'raycast': {
      const ox = parseNum(args[0], -5);
      const oy = parseNum(args[1], 1.5);
      const dx = parseNum(args[2], 1);
      const dy = parseNum(args[3], 0);
      const hit = engine.castRay(ox, oy, dx, dy, 14);
      if (!hit) return { kind: 'info', text: 'Raycast missed all entities.' };
      hooks.onSelectEntity?.(hit.entityId);
      return {
        kind: 'ok',
        text: `Hit #${hit.entityId} at (${hit.hitX}, ${hit.hitY}), dist=${hit.distance}m`,
      };
    }

    case 'prefab': {
      const sub = (args[0] ?? 'list').toLowerCase();
      if (sub === 'list') {
        return {
          kind: 'info',
          text: engine.prefabs.map((p, idx) => `[${idx}] ${p.name}`).join(' · '),
        };
      }
      if (sub === 'stamp') {
        const idx = parseNum(args[1], 0);
        const pf = engine.prefabs[idx];
        if (!pf) return { kind: 'error', text: `Prefab index ${idx} out of range.` };
        engine.pushUndoSnapshot();
        const x = args[2] !== undefined ? parseNum(args[2], 0) : undefined;
        const y = args[3] !== undefined ? parseNum(args[3], 3.2) : undefined;
        const newId = engine.stampPrefab(pf.id, x, y);
        if (newId !== null) hooks.onSelectEntity?.(newId);
        return { kind: 'ok', text: `Stamped "${pf.name}" as #${newId}` };
      }
      return { kind: 'error', text: 'Usage: prefab list | prefab stamp <index> [x] [y]' };
    }

    case 'gravity': {
      const val = parseNum(args[0], NaN);
      if (!Number.isFinite(val) || val < -20 || val > 40) {
        return { kind: 'error', text: 'Usage: gravity <-20..40>' };
      }
      engine.pushUndoSnapshot();
      engine.gravity = val;
      return { kind: 'ok', text: `Gravity set to ${val.toFixed(2)} m/s²` };
    }

    case 'play':
      hooks.onPlay ? hooks.onPlay() : engine.enterPlayMode();
      return { kind: 'ok', text: 'Entered Play mode (snapshot captured).' };

    case 'pause':
      hooks.onPause?.();
      return { kind: 'ok', text: 'Paused simulation.' };

    case 'stop':
      hooks.onStop ? hooks.onStop() : engine.stopPlayMode();
      return { kind: 'ok', text: 'Stopped Play mode & restored Edit snapshot.' };

    case 'step':
      if (hooks.onStep) hooks.onStep();
      else engine.stepFixed(1 / 60);
      return { kind: 'ok', text: `Stepped to tick ${engine.tick}` };

    case 'reset':
      hooks.onReset ? hooks.onReset() : engine.loadDefaultScene();
      return { kind: 'ok', text: 'Reset default scene.' };

    case 'undo': {
      if (hooks.onUndo) {
        hooks.onUndo();
        return { kind: 'ok', text: 'Undo applied.' };
      }
      return engine.undo()
        ? { kind: 'ok', text: 'Undo applied.' }
        : { kind: 'info', text: 'Nothing to undo.' };
    }

    case 'redo': {
      if (hooks.onRedo) {
        hooks.onRedo();
        return { kind: 'ok', text: 'Redo applied.' };
      }
      return engine.redo()
        ? { kind: 'ok', text: 'Redo applied.' }
        : { kind: 'info', text: 'Nothing to redo.' };
    }

    case 'view': {
      const mode = (args[0] ?? '').toLowerCase();
      if (mode !== '2d' && mode !== 'split' && mode !== '3d') {
        return { kind: 'error', text: 'Usage: view <2d|split|3d>' };
      }
      hooks.onSetBackend?.(mode);
      return { kind: 'ok', text: `Viewport backend switched to ${mode.toUpperCase()}` };
    }

    case 'save': {
      const name = args.join(' ').trim() || 'Quick Save';
      if (!hooks.onSaveSlot) {
        return { kind: 'error', text: 'Local project store is unavailable in headless mode.' };
      }
      const res = hooks.onSaveSlot(name);
      return { kind: res.ok ? 'ok' : 'error', text: res.message };
    }

    case 'selftest': {
      const rep = engine.runSelfTest();
      return {
        kind: rep.passedCount === rep.totalCount ? 'ok' : 'error',
        text: `Self-test: ${rep.passedCount}/${rep.totalCount} passed in ${rep.durationMs}ms · checksum ${rep.checksum}`,
      };
    }

    case 'benchmark': {
      const bodies = parseNum(args[0], 600);
      const ticks = parseNum(args[1], 40);
      const report = runEngineBenchmark(bodies, ticks, engine.seed);
      hooks.onBenchmarkReport?.(report);
      const [spatialRes, soaRes] = report.results;
      return {
        kind: soaRes.deterministic ? 'ok' : 'error',
        text: `Benchmark (${report.bodyCount}B × ${report.ticks}T): SpatialHash ${spatialRes.msPerTick.toFixed(3)}ms/t vs SoA ${soaRes.msPerTick.toFixed(3)}ms/t (${report.speedupX}x faster, ${(soaRes.memoryBytes / 1024).toFixed(1)}KB SoA, det=${soaRes.deterministic ? 'OK' : 'FAIL'})`,
      };
    }

    case 'swarm': {
      const raw = (args[0] ?? '600').toLowerCase();
      const count = raw === 'off' || raw === '0' ? 0 : Math.max(0, Math.min(1500, Math.round(parseNum(raw, 600))));
      const modeArg = (args[1] ?? '').toLowerCase();
      const mode = modeArg === 'main' ? 'main' : modeArg === 'worker' ? 'worker' : undefined;
      hooks.onSetSwarm?.(count, mode);
      return {
        kind: 'ok',
        text: count === 0 ? 'Stopped live 3D SoA swarm.' : `Started live 3D SoA swarm: ${count} bodies${mode ? ` (${mode})` : ''}.`,
      };
    }

    case 'lighting': {
      const preset = (args[0] ?? '').toLowerCase();
      if (preset !== 'studio' && preset !== 'sunset' && preset !== 'arctic' && preset !== 'wireframe') {
        return { kind: 'error', text: 'Usage: lighting <studio|sunset|arctic|wireframe>' };
      }
      hooks.onSetLighting?.(preset);
      return { kind: 'ok', text: `3D lighting preset switched to ${preset}.` };
    }

    case 'gizmo': {
      const mode = (args[0] ?? '').toLowerCase();
      if (mode !== 'off' && mode !== 'translate' && mode !== 'rotate') {
        return { kind: 'error', text: 'Usage: gizmo <off|translate|rotate>' };
      }
      hooks.onSetGizmo?.(mode);
      return { kind: 'ok', text: `3D Transform gizmo mode: ${mode}.` };
    }

    case 'terrain': {
      const sub = (args[0] ?? 'status').toLowerCase();
      if (sub === 'on' || sub === 'off') {
        engine.pushUndoSnapshot();
        engine.rebuildTerrainAndRoad({ enabled: sub === 'on' });
        return { kind: 'ok', text: `Perlin terrain ${sub === 'on' ? 'enabled' : 'disabled'}.` };
      }
      if (sub === 'seed') {
        const s = Math.max(1, Math.round(parseNum(args[1], engine.terrain.config.seed)));
        engine.pushUndoSnapshot();
        engine.rebuildTerrainAndRoad({ enabled: true, seed: s });
        return { kind: 'ok', text: `Terrain seed set to ${s}.` };
      }
      if (sub === 'amp' || sub === 'amplitude') {
        const amp = Math.max(0.1, Math.min(3.5, parseNum(args[1], engine.terrain.config.amplitude)));
        engine.pushUndoSnapshot();
        engine.rebuildTerrainAndRoad({ enabled: true, amplitude: amp });
        return { kind: 'ok', text: `Terrain amplitude set to ${amp.toFixed(2)}m.` };
      }
      if (sub === 'resetsnow') {
        engine.terrain.resetSnow();
        return { kind: 'ok', text: 'Snow accumulation layer reset.' };
      }
      const st = engine.terrain.getSnowStats();
      return {
        kind: 'info',
        text: `terrain=${engine.terrain.config.enabled ? 'on' : 'off'} seed=${engine.terrain.config.seed} amp=${engine.terrain.config.amplitude.toFixed(2)} snowCleared=${st.clearedPercent.toFixed(1)}%`,
      };
    }

    case 'road': {
      const sub = (args[0] ?? 'status').toLowerCase();
      if (sub === 'on' || sub === 'off') {
        engine.pushUndoSnapshot();
        engine.rebuildTerrainAndRoad(undefined, { enabled: sub === 'on' });
        return { kind: 'ok', text: `Spline road ${sub === 'on' ? 'enabled' : 'disabled'}.` };
      }
      if (sub === 'reset') {
        engine.road.resetDrifts();
        return { kind: 'ok', text: 'Spline road snow drifts reset.' };
      }
      const rs = engine.road.getRoadStats();
      return {
        kind: 'info',
        text: `road=${engine.road.config.enabled ? 'on' : 'off'} length=${rs.lengthMeters.toFixed(1)}m driftsCleared=${rs.clearedDrifts}/${rs.totalDrifts}`,
      };
    }

    case 'exporthtml': {
      hooks.onExportHtml?.();
      return { kind: 'ok', text: 'Exported standalone runnable HTML5 game build.' };
    }

    default:
      return { kind: 'error', text: `Unknown command "${cmd}". Type "help".` };
  }
}
