/**
 * Replay Ring Buffer & Checksum Diff Scrubber (AlpenCore Engine).
 * Stores lightweight quantized snapshots for instant tick-by-tick scrubbing
 * inside the Workbench Diagnostics timeline.
 */
import type { EngineProjectSnapshot } from './engineRuntime';

export interface ReplayFrameEntry {
  tick: number;
  checksum: string;
  score: number;
  collisions: number;
  snapshot: EngineProjectSnapshot;
}

export interface ReplayDiffResult {
  tick: number;
  recordedChecksum: string;
  currentChecksum: string;
  matched: boolean;
}

export class ReplayBuffer {
  private frames: ReplayFrameEntry[] = [];
  private readonly maxFrames: number;
  private readonly strideTicks: number;

  constructor(maxFrames = 120, strideTicks = 3) {
    this.maxFrames = Math.max(10, Math.round(maxFrames));
    this.strideTicks = Math.max(1, Math.round(strideTicks));
  }

  get length(): number {
    return this.frames.length;
  }

  get firstTick(): number {
    return this.frames[0]?.tick ?? 0;
  }

  get lastTick(): number {
    return this.frames[this.frames.length - 1]?.tick ?? 0;
  }

  clear(): void {
    this.frames = [];
  }

  listSummaries(): Array<{ index: number; tick: number; checksum: string; score: number; collisions: number }> {
    return this.frames.map((f, index) => ({
      index,
      tick: f.tick,
      checksum: f.checksum,
      score: f.score,
      collisions: f.collisions,
    }));
  }

  record(
    tick: number,
    checksum: string,
    score: number,
    collisions: number,
    snapshot: EngineProjectSnapshot,
    force = false
  ): boolean {
    if (!force && this.frames.length > 0 && tick % this.strideTicks !== 0) {
      return false;
    }
    const last = this.frames[this.frames.length - 1];
    if (last && last.tick === tick && last.checksum === checksum) {
      return false;
    }
    const cloned = JSON.parse(JSON.stringify(snapshot)) as EngineProjectSnapshot;
    this.frames.push({ tick, checksum, score, collisions, snapshot: cloned });
    if (this.frames.length > this.maxFrames) {
      this.frames.shift();
    }
    return true;
  }

  getFrame(index: number): ReplayFrameEntry | null {
    if (index < 0 || index >= this.frames.length) return null;
    return this.frames[index];
  }

  diffChecksum(index: number, currentChecksum: string): ReplayDiffResult | null {
    const f = this.getFrame(index);
    if (!f) return null;
    return {
      tick: f.tick,
      recordedChecksum: f.checksum,
      currentChecksum,
      matched: f.checksum === currentChecksum,
    };
  }
}
