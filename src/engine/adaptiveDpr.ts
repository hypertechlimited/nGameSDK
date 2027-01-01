/**
 * Hysteresis-Based Adaptive DPR Controller (AlpenCore SDK).
 * Monitors real frame durations and smoothly adjusts renderer pixel ratio
 * between mobile-safe bounds to hold target frame pacing without oscillation.
 */

export interface AdaptiveDprOptions {
  minDpr?: number;
  maxDpr?: number;
  initialDpr?: number;
  targetFrameMs?: number;
  downshiftThresholdMs?: number;
  upshiftThresholdMs?: number;
  cooldownFrames?: number;
  isSoftwareGl?: boolean;
}

export class AdaptiveDprController {
  readonly minDpr: number;
  readonly maxDpr: number;
  readonly targetFrameMs: number;
  readonly downshiftThresholdMs: number;
  readonly upshiftThresholdMs: number;
  readonly cooldownFrames: number;
  readonly isSoftwareGl: boolean;

  private _currentDpr: number;
  private emaMs: number;
  private framesSinceChange = 0;
  private _changes = 0;

  constructor(opts: AdaptiveDprOptions = {}) {
    this.isSoftwareGl = opts.isSoftwareGl === true;
    const rawMax = Math.max(0.75, opts.maxDpr ?? 2.0);
    this.minDpr = this.isSoftwareGl ? 1.0 : Math.max(0.75, Math.min(rawMax, opts.minDpr ?? 0.85));
    this.maxDpr = this.isSoftwareGl ? 1.0 : rawMax;
    this.targetFrameMs = opts.targetFrameMs ?? 16.6;
    this.downshiftThresholdMs = opts.downshiftThresholdMs ?? 20.5;
    this.upshiftThresholdMs = opts.upshiftThresholdMs ?? 13.0;
    this.cooldownFrames = Math.max(8, opts.cooldownFrames ?? 28);
    this._currentDpr = this.isSoftwareGl
      ? 1.0
      : Math.max(this.minDpr, Math.min(this.maxDpr, opts.initialDpr ?? this.maxDpr));
    this.emaMs = this.targetFrameMs;
  }

  get currentDpr(): number {
    return this._currentDpr;
  }

  get smoothedFrameMs(): number {
    return this.emaMs;
  }

  get changeCount(): number {
    return this._changes;
  }

  /**
   * Records one rendered frame duration (ms). Returns the new DPR if adjusted,
   * or null when the current pixel ratio should remain unchanged.
   */
  recordFrame(frameMs: number): number | null {
    if (this.isSoftwareGl) return null;
    const clamped = Number.isFinite(frameMs) ? Math.max(0.5, Math.min(200, frameMs)) : this.targetFrameMs;
    this.emaMs = this.emaMs * 0.88 + clamped * 0.12;
    this.framesSinceChange += 1;

    if (this.framesSinceChange < this.cooldownFrames) {
      return null;
    }

    let next = this._currentDpr;
    if (this.emaMs > this.downshiftThresholdMs && this._currentDpr > this.minDpr) {
      next = Math.max(this.minDpr, Number((this._currentDpr - 0.15).toFixed(2)));
    } else if (this.emaMs < this.upshiftThresholdMs && this._currentDpr < this.maxDpr) {
      next = Math.min(this.maxDpr, Number((this._currentDpr + 0.1).toFixed(2)));
    }

    if (Math.abs(next - this._currentDpr) >= 0.01) {
      this._currentDpr = next;
      this.framesSinceChange = 0;
      this._changes += 1;
      return next;
    }

    return null;
  }

  reset(dpr?: number): void {
    this._currentDpr = this.isSoftwareGl
      ? 1.0
      : Math.max(this.minDpr, Math.min(this.maxDpr, dpr ?? this.maxDpr));
    this.emaMs = this.targetFrameMs;
    this.framesSinceChange = 0;
    this._changes = 0;
  }
}
