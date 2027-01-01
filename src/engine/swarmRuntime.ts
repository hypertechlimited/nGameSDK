/**
 * SwarmRuntime — Host Controller for Instanced 3D SoA Swarm Physics.
 * Executes SoaPhysicsKernel either inside a dedicated Web Worker (with
 * transferable Float32Array snapshots) or synchronously on the main thread
 * so developers can compare frame impact and run deterministically in tests.
 */
import { RngStreams } from './rng';
import { SoaPhysicsKernel } from './soaKernel';

export type SwarmExecutionMode = 'worker' | 'main';

export interface SwarmSnapshot {
  active: boolean;
  mode: SwarmExecutionMode;
  workerSupported: boolean;
  count: number;
  tick: number;
  collisions: number;
  checks: number;
  simMs: number;
  memoryBytes: number;
  checksum: string;
  x: Float32Array;
  y: Float32Array;
  r: Float32Array;
  speed: Float32Array;
}

const EMPTY_F32 = new Float32Array(0);

export class SwarmRuntime {
  private worker: Worker | null = null;
  private localKernel: SoaPhysicsKernel | null = null;
  private workerBusy = false;
  private pendingFrames = 0;

  private _active = false;
  private _mode: SwarmExecutionMode = 'worker';
  private _count = 0;
  private _seed = 2048;
  private _gravity = 9.8;

  private snap: SwarmSnapshot;

  constructor() {
    const workerSupported = typeof Worker !== 'undefined';
    this._mode = workerSupported ? 'worker' : 'main';
    this.snap = {
      active: false,
      mode: this._mode,
      workerSupported,
      count: 0,
      tick: 0,
      collisions: 0,
      checks: 0,
      simMs: 0,
      memoryBytes: 0,
      checksum: '00000000',
      x: EMPTY_F32,
      y: EMPTY_F32,
      r: EMPTY_F32,
      speed: EMPTY_F32,
    };
  }

  get active(): boolean {
    return this._active;
  }

  get mode(): SwarmExecutionMode {
    return this._mode;
  }

  get count(): number {
    return this._count;
  }

  getSnapshot(): SwarmSnapshot {
    return this.snap;
  }

  start(count: number, seed = 2048, gravity = 9.8, preferredMode?: SwarmExecutionMode): void {
    const clamped = Math.max(0, Math.min(1500, Math.round(count)));
    if (clamped <= 0) {
      this.stop();
      return;
    }

    this._seed = seed;
    this._gravity = gravity;
    this._count = clamped;
    this._active = true;

    const canWorker = typeof Worker !== 'undefined';
    const nextMode: SwarmExecutionMode =
      preferredMode === 'main' ? 'main' : canWorker ? 'worker' : 'main';
    this._mode = nextMode;

    this.teardownWorker();
    this.localKernel = null;

    if (nextMode === 'worker') {
      try {
        const w = new Worker(new URL('./swarmWorker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e: MessageEvent) => {
          const data = e.data;
          if (!data || data.type !== 'snapshot') return;
          this.workerBusy = false;
          this.snap = {
            active: this._active,
            mode: 'worker',
            workerSupported: true,
            count: data.count,
            tick: data.tick,
            collisions: data.collisions,
            checks: data.checks,
            simMs: data.simMs,
            memoryBytes: data.memoryBytes,
            checksum: data.checksum,
            x: data.x,
            y: data.y,
            r: data.r,
            speed: data.speed,
          };
        };
        w.onerror = () => {
          // Graceful fallback if worker bundling is blocked in a restricted environment
          this.teardownWorker();
          this._mode = 'main';
          this.initLocalKernel(clamped, seed, gravity);
        };
        this.worker = w;
        this.workerBusy = false;
        w.postMessage({ type: 'init', count: clamped, seed, gravity });
        return;
      } catch {
        this._mode = 'main';
      }
    }

    this.initLocalKernel(clamped, seed, gravity);
  }

  setMode(mode: SwarmExecutionMode): void {
    if (mode === this._mode) return;
    if (!this._active) {
      this._mode = mode === 'worker' && typeof Worker !== 'undefined' ? 'worker' : 'main';
      this.snap = { ...this.snap, mode: this._mode };
      return;
    }
    this.start(this._count, this._seed, this._gravity, mode);
  }

  setGravity(gravity: number): void {
    if (!Number.isFinite(gravity)) return;
    this._gravity = gravity;
    if (this.worker) {
      this.worker.postMessage({ type: 'gravity', gravity });
    }
    if (this.localKernel) {
      this.localKernel.gravity = gravity;
    }
  }

  burst(cx = 0, cy = 1.6, strength = 10.5): void {
    if (!this._active) return;
    if (this.worker) {
      this.worker.postMessage({ type: 'burst', cx, cy, strength });
      return;
    }
    const k = this.localKernel;
    if (!k) return;
    for (let i = 0; i < k.count; i++) {
      const dx = k.x[i] - cx;
      const dy = k.y[i] - cy;
      const dist = Math.hypot(dx, dy) + 0.35;
      const push = (strength / dist) * 0.45;
      k.vx[i] += (dx / dist) * push;
      k.vy[i] += Math.abs(dy / dist) * push + strength * 0.35;
    }
  }

  step(dt = 1 / 60): void {
    if (!this._active) return;
    if (this.worker) {
      // Backpressure guard so we never queue unbounded frames into the worker
      if (!this.workerBusy) {
        this.workerBusy = true;
        this.worker.postMessage({ type: 'step', dt });
      } else {
        this.pendingFrames += 1;
      }
      return;
    }
    const k = this.localKernel;
    if (!k) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const stats = k.step(dt);
    const simMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    this.syncFromLocalKernel(k, stats.collisions, stats.pairChecks, simMs);
  }

  stop(): void {
    this._active = false;
    this._count = 0;
    this.workerBusy = false;
    this.pendingFrames = 0;
    this.teardownWorker();
    this.localKernel = null;
    this.snap = {
      active: false,
      mode: this._mode,
      workerSupported: typeof Worker !== 'undefined',
      count: 0,
      tick: 0,
      collisions: 0,
      checks: 0,
      simMs: 0,
      memoryBytes: 0,
      checksum: '00000000',
      x: EMPTY_F32,
      y: EMPTY_F32,
      r: EMPTY_F32,
      speed: EMPTY_F32,
    };
  }

  dispose(): void {
    this.stop();
  }

  private initLocalKernel(count: number, seed: number, gravity: number): void {
    const k = new SoaPhysicsKernel({
      capacity: Math.max(16, count),
      minX: -5.4,
      maxX: 5.4,
      minY: 0,
      maxY: 6.1,
      cellSize: 0.42,
      gravity,
    });
    const rng = new RngStreams(seed).stream('gameplay');
    for (let i = 0; i < count; i++) {
      const r = count > 700 ? rng.range(0.09, 0.14) : rng.range(0.12, 0.19);
      k.addBody(
        rng.range(-4.8, 4.8),
        rng.range(0.6, 5.4),
        rng.range(-3.2, 3.2),
        rng.range(-1.5, 2.5),
        r,
        1,
        rng.range(0.45, 0.78),
        0.24,
        0.06
      );
    }
    this.localKernel = k;
    this.syncFromLocalKernel(k, 0, 0, 0);
  }

  private syncFromLocalKernel(
    k: SoaPhysicsKernel,
    collisions: number,
    checks: number,
    simMs: number
  ): void {
    const n = k.count;
    let speedBuf = this.snap.speed;
    if (speedBuf.length !== n) {
      speedBuf = new Float32Array(n);
    }
    for (let i = 0; i < n; i++) {
      speedBuf[i] = Math.hypot(k.vx[i], k.vy[i]);
    }
    this.snap = {
      active: this._active,
      mode: 'main',
      workerSupported: typeof Worker !== 'undefined',
      count: n,
      tick: k.tick,
      collisions,
      checks,
      simMs,
      memoryBytes: k.byteLength,
      checksum: k.computeChecksum(),
      x: k.x,
      y: k.y,
      r: k.radius,
      speed: speedBuf,
    };
  }

  private teardownWorker(): void {
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'stop' });
        this.worker.terminate();
      } catch {
        // Ignore teardown errors
      }
      this.worker = null;
    }
    this.workerBusy = false;
  }

  get droppedWorkerRequests(): number {
    return this.pendingFrames;
  }
}
