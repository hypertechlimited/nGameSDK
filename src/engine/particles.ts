/**
 * Deterministic Particle & VFX Emitter Subsystem (AlpenCore Engine).
 * Uses seeded PRNG streams (zero Math.random()) and fixed-timestep physics
 * with bounded pool allocation for low-resource 2D/3D rendering.
 */
import type { SeededStream } from './rng';

export type ParticlePreset = 'spark' | 'dust' | 'energy' | 'snow' | 'burst';

export interface ParticleRecord {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  color: string;
  gravityScale: number;
}

export interface ParticleBurstOptions {
  x: number;
  y: number;
  z?: number;
  count?: number;
  preset?: ParticlePreset;
  color?: string;
  speed?: number;
}

const PRESET_DEFAULTS: Record<
  ParticlePreset,
  { color: string; speed: number; life: number; size: number; gravityScale: number; spreadUp: number }
> = {
  spark: { color: '#f7c883', speed: 4.6, life: 0.45, size: 0.08, gravityScale: 0.85, spreadUp: 1.8 },
  dust: { color: '#b7cde0', speed: 2.0, life: 0.65, size: 0.14, gravityScale: -0.05, spreadUp: 0.9 },
  energy: { color: '#5dd39e', speed: 3.4, life: 0.58, size: 0.11, gravityScale: -0.18, spreadUp: 0.6 },
  snow: { color: '#dcebf7', speed: 1.8, life: 0.9, size: 0.1, gravityScale: 0.32, spreadUp: 0.7 },
  burst: { color: '#e88d2a', speed: 4.2, life: 0.55, size: 0.12, gravityScale: 0.5, spreadUp: 1.4 },
};

export class ParticleSystem {
  readonly items: ParticleRecord[] = [];
  readonly maxParticles: number;
  private nextId = 1;

  constructor(maxParticles = 320) {
    this.maxParticles = Math.max(32, maxParticles);
  }

  clear(): void {
    this.items.length = 0;
    this.nextId = 1;
  }

  emitBurst(rng: SeededStream, opts: ParticleBurstOptions): number {
    const presetName = opts.preset ?? 'burst';
    const def = PRESET_DEFAULTS[presetName];
    const count = Math.max(1, Math.min(64, Math.round(opts.count ?? 12)));
    const baseSpeed = opts.speed ?? def.speed;
    const color = opts.color ?? def.color;
    let spawned = 0;

    for (let i = 0; i < count; i++) {
      if (this.items.length >= this.maxParticles) {
        this.items.shift();
      }
      const angle = rng.range(0, Math.PI * 2);
      const speed = baseSpeed * rng.range(0.35, 1.15);
      const zSpread = rng.range(-0.35, 0.35) * baseSpeed;
      this.items.push({
        id: this.nextId++,
        x: opts.x + rng.range(-0.08, 0.08),
        y: opts.y + rng.range(-0.08, 0.08),
        z: (opts.z ?? 0) + rng.range(-0.08, 0.08),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed + def.spreadUp,
        vz: zSpread,
        age: 0,
        life: def.life * rng.range(0.65, 1.25),
        size: def.size * rng.range(0.65, 1.35),
        color,
        gravityScale: def.gravityScale,
      });
      spawned += 1;
    }

    return spawned;
  }

  step(dt: number, gravity: number, floorY = 0): void {
    const drag = Math.exp(-1.45 * dt);
    let writeIdx = 0;

    for (let i = 0; i < this.items.length; i++) {
      const p = this.items[i];
      p.age += dt;
      if (p.age >= p.life) continue;

      p.vy -= gravity * p.gravityScale * dt;
      p.vx *= drag;
      p.vy *= drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.y < floorY + p.size * 0.5) {
        p.y = floorY + p.size * 0.5;
        p.vy = Math.abs(p.vy) * 0.35;
        p.vx *= 0.72;
      }

      this.items[writeIdx++] = p;
    }

    this.items.length = writeIdx;
  }

  get count(): number {
    return this.items.length;
  }
}
