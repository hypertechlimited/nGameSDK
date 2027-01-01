/**
 * Deterministic Fixed-Timestep Accumulator.
 * Decouples simulation physics from variable display refresh rates (30Hz–240Hz)
 * so vehicle handling, drift slip angles, collisions, and replays remain identical.
 */

export interface FixedTimestepConfig {
  /** Target simulation frequency in Hz (default 60). */
  tickRate?: number;
  /** Maximum frame delta accepted before clamping (prevents spiral of death on tab switch). */
  maxFrameDt?: number;
  /** Maximum simulation ticks executed per rendered frame. */
  maxSubSteps?: number;
}

export interface StepResult {
  /** Number of fixed ticks executed during this frame. */
  steps: number;
  /** Fixed simulation delta in seconds (1 / tickRate). */
  fixedDt: number;
  /** Interpolation fraction in [0, 1) between previous and current physics states. */
  alpha: number;
  /** Whether the frame hit maxSubSteps and discarded excess backlog time. */
  droppedBacklog: boolean;
}

export class FixedTimestepLoop {
  readonly fixedDt: number;
  readonly tickRate: number;
  readonly maxFrameDt: number;
  readonly maxSubSteps: number;

  private accumulator = 0;
  private _tick = 0;
  private _droppedFrames = 0;
  private _totalSteps = 0;
  private _timeScale = 1.0;

  constructor(config: FixedTimestepConfig = {}) {
    this.tickRate = Math.max(10, Math.min(240, config.tickRate ?? 60));
    this.fixedDt = 1 / this.tickRate;
    this.maxFrameDt = Math.max(this.fixedDt, config.maxFrameDt ?? 0.05);
    this.maxSubSteps = Math.max(1, Math.min(12, config.maxSubSteps ?? 4));
  }

  get tick(): number {
    return this._tick;
  }

  get droppedFrames(): number {
    return this._droppedFrames;
  }

  get totalSteps(): number {
    return this._totalSteps;
  }

  get timeScale(): number {
    return this._timeScale;
  }

  set timeScale(value: number) {
    this._timeScale = Number.isFinite(value) ? Math.max(0, Math.min(4, value)) : 1.0;
  }

  reset(tick = 0): void {
    this.accumulator = 0;
    this._tick = tick;
    this._droppedFrames = 0;
    this._totalSteps = 0;
  }

  /**
   * Advances the accumulator by `rawDt` seconds and invokes `onStep(fixedDt, tick)`
   * for each fixed simulation step due.
   */
  advance(rawDt: number, onStep: (fixedDt: number, tick: number) => void): StepResult {
    const safeRaw = Number.isFinite(rawDt) ? Math.max(0, rawDt) : 0;
    const clampedDt = Math.min(safeRaw, this.maxFrameDt) * this._timeScale;
    this.accumulator += clampedDt;

    let steps = 0;
    let droppedBacklog = false;

    while (this.accumulator >= this.fixedDt && steps < this.maxSubSteps) {
      onStep(this.fixedDt, this._tick);
      this.accumulator -= this.fixedDt;
      this._tick += 1;
      this._totalSteps += 1;
      steps += 1;
    }

    if (this.accumulator >= this.fixedDt) {
      // Discard excess backlog to prevent permanent slow-motion / spiral of death
      this.accumulator = this.accumulator % this.fixedDt;
      this._droppedFrames += 1;
      droppedBacklog = true;
    }

    const alpha = Math.max(0, Math.min(1, this.accumulator / this.fixedDt));
    return { steps, fixedDt: this.fixedDt, alpha, droppedBacklog };
  }
}
