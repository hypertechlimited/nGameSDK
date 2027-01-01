/**
 * Kinematics & Game-Feel Toolkit (AlpenCore SDK).
 * Pure, allocation-free helpers for frame-rate independent exponential damping,
 * second-order springs, squash-and-stretch impact deformation, trauma-based
 * damped camera shake, and hit-stop time dilation.
 */

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

/**
 * Frame-rate independent exponential smoothing toward `target`.
 * `lambda` = responsiveness (e.g. 6 = soft float, 14 = snappy chase, 25 = crisp).
 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  const safeDt = clamp(dt, 0, 0.25);
  return target + (current - target) * Math.exp(-Math.max(0, lambda) * safeDt);
}

/** Shortest-path damped angle interpolation in radians. */
export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-Math.max(0, lambda) * clamp(dt, 0, 0.25)));
}

/** Second-order damped harmonic oscillator (semi-implicit Euler, clamped for stability). */
export class Spring1D {
  value: number;
  velocity = 0;
  stiffness: number;
  damping: number;

  constructor(initial = 0, stiffness = 220, damping = 22) {
    this.value = initial;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  impulse(deltaVel: number): void {
    if (!Number.isFinite(deltaVel)) return;
    this.velocity += deltaVel;
  }

  step(target: number, dt: number): number {
    const safeDt = clamp(dt, 0, 0.05);
    const force = (target - this.value) * this.stiffness;
    const accel = force - this.velocity * this.damping;
    this.velocity += accel * safeDt;
    this.value += this.velocity * safeDt;
    if (!Number.isFinite(this.value) || !Number.isFinite(this.velocity)) {
      this.value = target;
      this.velocity = 0;
    }
    return this.value;
  }

  reset(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
}

/** Reusable squash-and-stretch deformation state (area-preserving: sx * sy ≈ 1). */
export interface SquashState {
  amount: number; // 0 = neutral circle, > 0 = squashed along normal
  vel: number;
  angle: number; // normal direction in radians
}

export function createSquashState(): SquashState {
  return { amount: 0, vel: 0, angle: 0 };
}

export function triggerSquash(state: SquashState, intensity: number, normalAngle: number): void {
  const clamped = clamp(intensity, 0, 0.42);
  state.amount = Math.max(state.amount, clamped);
  state.vel = Math.max(state.vel, clamped * 6.5);
  state.angle = Number.isFinite(normalAngle) ? normalAngle : 0;
}

export function stepSquash(state: SquashState, dt: number): { scaleX: number; scaleY: number } {
  const safeDt = clamp(dt, 0, 0.05);
  const k = 280;
  const c = 18;
  const accel = -state.amount * k - state.vel * c;
  state.vel += accel * safeDt;
  state.amount += state.vel * safeDt;
  if (Math.abs(state.amount) < 0.002 && Math.abs(state.vel) < 0.01) {
    state.amount = 0;
    state.vel = 0;
  }
  const squeeze = clamp(state.amount, -0.28, 0.38);
  const scaleX = 1 - squeeze;
  const scaleY = 1 / Math.max(0.62, scaleX);
  return { scaleX, scaleY };
}

/** Deterministic trauma-based camera shake (zero Math.random() calls). */
export class CameraShake {
  trauma = 0;
  private phase = 0;
  maxOffsetPx: number;
  decayPerSec: number;

  offsetX = 0;
  offsetY = 0;
  rotationRad = 0;

  constructor(maxOffsetPx = 10, decayPerSec = 2.4) {
    this.maxOffsetPx = maxOffsetPx;
    this.decayPerSec = decayPerSec;
  }

  addTrauma(amount: number): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  step(dt: number): void {
    const safeDt = clamp(dt, 0, 0.08);
    if (this.trauma <= 0.001) {
      this.trauma = 0;
      this.offsetX = 0;
      this.offsetY = 0;
      this.rotationRad = 0;
      return;
    }
    this.phase += safeDt * 42;
    const shake = this.trauma * this.trauma; // quadratic falloff feels physical
    this.offsetX = Math.sin(this.phase * 1.7 + 0.4) * this.maxOffsetPx * shake;
    this.offsetY = Math.cos(this.phase * 2.3 + 1.1) * this.maxOffsetPx * shake;
    this.rotationRad = Math.sin(this.phase * 1.3 + 2.0) * 0.018 * shake;
    this.trauma = Math.max(0, this.trauma - this.decayPerSec * safeDt);
  }

  reset(): void {
    this.trauma = 0;
    this.offsetX = 0;
    this.offsetY = 0;
    this.rotationRad = 0;
  }
}

/** Hit-stop impact freeze manager to give heavy collisions perceptible weight. */
export class HitStop {
  private remainingSec = 0;

  get isFrozen(): boolean {
    return this.remainingSec > 0;
  }

  trigger(durationSec: number): void {
    this.remainingSec = Math.max(this.remainingSec, clamp(durationSec, 0, 0.25));
  }

  /** Returns the effective dt (0 while frozen, original dt once released). */
  filterDt(dt: number): number {
    if (this.remainingSec <= 0) return dt;
    this.remainingSec = Math.max(0, this.remainingSec - Math.max(0, dt));
    return 0;
  }

  reset(): void {
    this.remainingSec = 0;
  }
}
