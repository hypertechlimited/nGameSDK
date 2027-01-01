/**
 * Dedicated Web Worker running AlpenCore's TypedArray SoaPhysicsKernel off the
 * main UI/render thread. Exchanges compact transferable Float32Array snapshots
 * so 1,000+ colliding bodies never block React or Three.js frame pacing.
 */
import { RngStreams } from './rng';
import { SoaPhysicsKernel } from './soaKernel';

type WorkerRequest =
  | { type: 'init'; count: number; seed: number; gravity: number }
  | { type: 'step'; dt: number }
  | { type: 'burst'; cx: number; cy: number; strength: number }
  | { type: 'gravity'; gravity: number }
  | { type: 'stop' };

let kernel: SoaPhysicsKernel | null = null;

function createKernel(count: number, seed: number, gravity: number): SoaPhysicsKernel {
  const clamped = Math.max(0, Math.min(1500, Math.round(count)));
  const k = new SoaPhysicsKernel({
    capacity: Math.max(16, clamped),
    minX: -5.4,
    maxX: 5.4,
    minY: 0,
    maxY: 6.1,
    cellSize: 0.42,
    gravity,
  });
  const rng = new RngStreams(seed).stream('gameplay');
  for (let i = 0; i < clamped; i++) {
    const r = clamped > 700 ? rng.range(0.09, 0.14) : rng.range(0.12, 0.19);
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
  return k;
}

function sendSnapshot(simMs: number): void {
  if (!kernel) return;
  const n = kernel.count;
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  const r = new Float32Array(n);
  const speed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = kernel.x[i];
    y[i] = kernel.y[i];
    r[i] = kernel.radius[i];
    speed[i] = Math.hypot(kernel.vx[i], kernel.vy[i]);
  }
  self.postMessage(
    {
      type: 'snapshot',
      count: n,
      tick: kernel.tick,
      collisions: kernel.lastCollisions,
      checks: kernel.lastPairChecks,
      simMs,
      memoryBytes: kernel.byteLength,
      checksum: kernel.computeChecksum(),
      x,
      y,
      r,
      speed,
    },
    { transfer: [x.buffer, y.buffer, r.buffer, speed.buffer] }
  );
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (!msg) return;

  switch (msg.type) {
    case 'init': {
      kernel = createKernel(msg.count, msg.seed, msg.gravity);
      sendSnapshot(0);
      break;
    }
    case 'step': {
      if (!kernel) return;
      const t0 = performance.now();
      kernel.step(msg.dt);
      const simMs = performance.now() - t0;
      sendSnapshot(simMs);
      break;
    }
    case 'burst': {
      if (!kernel) return;
      for (let i = 0; i < kernel.count; i++) {
        const dx = kernel.x[i] - msg.cx;
        const dy = kernel.y[i] - msg.cy;
        const dist = Math.hypot(dx, dy) + 0.35;
        const push = (msg.strength / dist) * 0.45;
        kernel.vx[i] += (dx / dist) * push;
        kernel.vy[i] += Math.abs(dy / dist) * push + msg.strength * 0.35;
      }
      break;
    }
    case 'gravity': {
      if (kernel) kernel.gravity = msg.gravity;
      break;
    }
    case 'stop': {
      kernel = null;
      break;
    }
  }
};
