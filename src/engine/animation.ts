/**
 * Deterministic Keyframe Animation & Tween Track System (AlpenCore Engine).
 * Uses integer simulation ticks (never Date.now()) for bit-exact curve sampling.
 */

export type AnimationEase = 'linear' | 'easeInOut' | 'easeOutBack';
export type AnimationWrap = 'loop' | 'pingpong' | 'once';
export type AnimationPresetId = 'bob' | 'spin' | 'pendulum' | 'hop';
export type AnimatableProperty = 'x' | 'y' | 'rotY';

export interface Keyframe {
  tick: number;
  value: number;
  ease?: AnimationEase;
}

export interface AnimationTrack {
  id: number;
  entityId: number;
  property: AnimatableProperty;
  preset: AnimationPresetId | 'custom';
  baseValue: number;
  durationTicks: number;
  wrap: AnimationWrap;
  enabled: boolean;
  elapsedTicks: number;
  keyframes: Keyframe[];
}

function evalEase(t: number, ease: AnimationEase = 'easeInOut'): number {
  const c = Math.max(0, Math.min(1, t));
  if (ease === 'linear') return c;
  if (ease === 'easeOutBack') {
    const s = 1.70158;
    const u = c - 1;
    return 1 + (s + 1) * u * u * u + s * u * u;
  }
  // Smooth cubic easeInOut
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function sampleKeyframes(keyframes: Keyframe[], localTick: number): number {
  if (keyframes.length === 0) return 0;
  if (keyframes.length === 1) return keyframes[0].value;
  if (localTick <= keyframes[0].tick) return keyframes[0].value;
  const last = keyframes[keyframes.length - 1];
  if (localTick >= last.tick) return last.value;

  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (localTick >= a.tick && localTick <= b.tick) {
      const span = Math.max(1, b.tick - a.tick);
      const t = (localTick - a.tick) / span;
      const e = evalEase(t, b.ease ?? a.ease ?? 'easeInOut');
      return a.value + (b.value - a.value) * e;
    }
  }
  return last.value;
}

export function buildPresetTrackData(preset: AnimationPresetId): {
  property: AnimatableProperty;
  durationTicks: number;
  wrap: AnimationWrap;
  keyframes: Keyframe[];
} {
  switch (preset) {
    case 'spin':
      return {
        property: 'rotY',
        durationTicks: 120,
        wrap: 'loop',
        keyframes: [
          { tick: 0, value: 0, ease: 'linear' },
          { tick: 120, value: Math.PI * 2, ease: 'linear' },
        ],
      };
    case 'pendulum':
      return {
        property: 'x',
        durationTicks: 120,
        wrap: 'loop',
        keyframes: [
          { tick: 0, value: -1.1, ease: 'easeInOut' },
          { tick: 60, value: 1.1, ease: 'easeInOut' },
          { tick: 120, value: -1.1, ease: 'easeInOut' },
        ],
      };
    case 'hop':
      return {
        property: 'y',
        durationTicks: 64,
        wrap: 'loop',
        keyframes: [
          { tick: 0, value: 0, ease: 'easeOutBack' },
          { tick: 26, value: 1.05, ease: 'easeInOut' },
          { tick: 52, value: 0, ease: 'easeInOut' },
          { tick: 64, value: 0, ease: 'linear' },
        ],
      };
    case 'bob':
    default:
      return {
        property: 'y',
        durationTicks: 100,
        wrap: 'loop',
        keyframes: [
          { tick: 0, value: 0, ease: 'easeInOut' },
          { tick: 50, value: 0.45, ease: 'easeInOut' },
          { tick: 100, value: 0, ease: 'easeInOut' },
        ],
      };
  }
}

export interface AnimTargetLike {
  id: number;
  x: number;
  y: number;
  angle: number;
}

export class AnimationSystem {
  private readonly tracks = new Map<number, AnimationTrack>();
  private nextId = 1;

  clear(): void {
    this.tracks.clear();
    this.nextId = 1;
  }

  attachPreset(entityId: number, preset: AnimationPresetId, baseValue: number): AnimationTrack {
    const def = buildPresetTrackData(preset);
    const track: AnimationTrack = {
      id: this.nextId++,
      entityId,
      property: def.property,
      preset,
      baseValue,
      durationTicks: def.durationTicks,
      wrap: def.wrap,
      enabled: true,
      elapsedTicks: 0,
      keyframes: def.keyframes.map((k) => ({ ...k })),
    };
    this.tracks.set(track.id, track);
    return track;
  }

  addCustom(
    entityId: number,
    property: AnimatableProperty,
    baseValue: number,
    keyframes: Keyframe[],
    wrap: AnimationWrap = 'loop'
  ): AnimationTrack {
    const sorted = [...keyframes].sort((a, b) => a.tick - b.tick);
    const durationTicks = Math.max(1, sorted[sorted.length - 1]?.tick ?? 60);
    const track: AnimationTrack = {
      id: this.nextId++,
      entityId,
      property,
      preset: 'custom',
      baseValue,
      durationTicks,
      wrap,
      enabled: true,
      elapsedTicks: 0,
      keyframes: sorted,
    };
    this.tracks.set(track.id, track);
    return track;
  }

  setEnabled(trackId: number, enabled: boolean): void {
    const t = this.tracks.get(trackId);
    if (t) t.enabled = enabled;
  }

  remove(trackId: number): boolean {
    return this.tracks.delete(trackId);
  }

  removeForEntity(entityId: number): void {
    for (const [id, t] of this.tracks.entries()) {
      if (t.entityId === entityId) this.tracks.delete(id);
    }
  }

  list(entityId?: number): AnimationTrack[] {
    const all = Array.from(this.tracks.values());
    const filtered = entityId === undefined ? all : all.filter((t) => t.entityId === entityId);
    return filtered.sort((a, b) => a.id - b.id);
  }

  step(targets: Map<number, AnimTargetLike>): void {
    const list = this.list();
    for (let i = 0; i < list.length; i++) {
      const tr = list[i];
      if (!tr.enabled) continue;
      const body = targets.get(tr.entityId);
      if (!body) continue;

      tr.elapsedTicks += 1;
      let sampleTick = tr.elapsedTicks;
      if (tr.wrap === 'loop') {
        sampleTick = tr.elapsedTicks % tr.durationTicks;
      } else if (tr.wrap === 'pingpong') {
        const cycle = tr.elapsedTicks % (tr.durationTicks * 2);
        sampleTick = cycle <= tr.durationTicks ? cycle : tr.durationTicks * 2 - cycle;
      } else {
        sampleTick = Math.min(tr.durationTicks, tr.elapsedTicks);
      }

      const delta = sampleKeyframes(tr.keyframes, sampleTick);
      const val = tr.baseValue + delta;
      if (tr.property === 'x') body.x = val;
      else if (tr.property === 'y') body.y = val;
      else body.angle = val;
    }
  }

  serialize(): AnimationTrack[] {
    return this.list().map((t) => ({
      ...t,
      keyframes: t.keyframes.map((k) => ({ ...k })),
    }));
  }

  restore(records: AnimationTrack[]): void {
    this.clear();
    let maxId = 0;
    for (const r of records) {
      if (!r || typeof r.entityId !== 'number' || !Array.isArray(r.keyframes)) continue;
      const id = typeof r.id === 'number' && r.id > 0 ? r.id : this.nextId++;
      maxId = Math.max(maxId, id);
      this.tracks.set(id, {
        id,
        entityId: r.entityId,
        property: r.property === 'x' || r.property === 'rotY' ? r.property : 'y',
        preset: r.preset ?? 'custom',
        baseValue: Number.isFinite(r.baseValue) ? r.baseValue : 0,
        durationTicks: Math.max(1, Number(r.durationTicks) || 60),
        wrap: r.wrap === 'pingpong' || r.wrap === 'once' ? r.wrap : 'loop',
        enabled: r.enabled !== false,
        elapsedTicks: Math.max(0, Math.round(r.elapsedTicks ?? 0)),
        keyframes: r.keyframes.map((k) => ({ ...k })),
      });
    }
    this.nextId = maxId + 1;
  }
}
