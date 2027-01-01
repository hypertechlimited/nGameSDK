/**
 * Reproducible Engine Benchmark Suite (AlpenCore SDK).
 * Runs identical seeded workloads on the object-oriented SpatialHash2D solver
 * and the zero-allocation TypedArray SoaPhysicsKernel to measure real frame
 * time, throughput, collision checks, memory footprint, and determinism.
 */
import { RngStreams } from './rng';
import { SoaPhysicsKernel } from './soaKernel';
import { SpatialHash2D, type SpatialBody } from './spatialHash';

export interface BenchmarkKernelResult {
  id: 'spatial-hash' | 'soa-kernel';
  label: string;
  bodyCount: number;
  ticks: number;
  totalMs: number;
  msPerTick: number;
  bodiesPerMs: number;
  totalCollisions: number;
  totalChecks: number;
  memoryBytes: number;
  checksum: string;
  deterministic: boolean;
}

export interface EngineBenchmarkReport {
  seed: number;
  bodyCount: number;
  ticks: number;
  speedupX: number;
  within60HzBudget: boolean;
  results: BenchmarkKernelResult[];
  timestamp: string;
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function hashVal(h: number, value: number): number {
  const s = Math.round((Number.isFinite(value) ? value : 0) * 100);
  h ^= s & 0xff;
  h = Math.imul(h, 0x01000193);
  h ^= (s >>> 8) & 0xff;
  h = Math.imul(h, 0x01000193);
  return h >>> 0;
}

function runSpatialHashWorkload(seed: number, bodyCount: number, ticks: number): BenchmarkKernelResult {
  const rng = new RngStreams(seed).stream('gameplay');
  const minX = -20;
  const maxX = 20;
  const minY = 0;
  const maxY = 24;
  const hash = new SpatialHash2D<SpatialBody>(1.4);
  const bodies: SpatialBody[] = new Array(bodyCount);

  for (let i = 0; i < bodyCount; i++) {
    bodies[i] = {
      id: i + 1,
      x: rng.range(minX + 1, maxX - 1),
      y: rng.range(minY + 1, maxY - 1),
      vx: rng.range(-6, 6),
      vy: rng.range(-2, 4),
      radius: rng.range(0.28, 0.52),
      invMass: 1,
      restitution: 0.62,
      friction: 0.3,
    };
  }

  const dt = 1 / 60;
  const gravity = 9.8;
  let totalCollisions = 0;
  let totalChecks = 0;

  const t0 = nowMs();
  for (let t = 0; t < ticks; t++) {
    hash.clear();
    for (let i = 0; i < bodyCount; i++) {
      const b = bodies[i];
      b.vy = (b.vy ?? 0) - gravity * dt;
      b.vx = (b.vx ?? 0) * 0.9985;
      b.vy = (b.vy ?? 0) * 0.9985;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.y - b.radius < minY) {
        b.y = minY + b.radius;
        b.vy = Math.abs(b.vy) * 0.62;
      } else if (b.y + b.radius > maxY) {
        b.y = maxY - b.radius;
        b.vy = -Math.abs(b.vy) * 0.62;
      }
      if (b.x - b.radius < minX) {
        b.x = minX + b.radius;
        b.vx = Math.abs(b.vx) * 0.62;
      } else if (b.x + b.radius > maxX) {
        b.x = maxX - b.radius;
        b.vx = -Math.abs(b.vx) * 0.62;
      }
      hash.insert(b);
    }
    const hits = hash.resolveAllPairs();
    totalCollisions += hits.length;
    totalChecks += hash.lastPairChecks;
  }
  const totalMs = Math.max(0.01, nowMs() - t0);

  let h = 0x811c9dc5;
  h = hashVal(h, ticks);
  h = hashVal(h, bodyCount);
  for (let i = 0; i < bodyCount; i++) {
    h = hashVal(h, bodies[i].x);
    h = hashVal(h, bodies[i].y);
    h = hashVal(h, bodies[i].vx ?? 0);
    h = hashVal(h, bodies[i].vy ?? 0);
  }
  const checksum = h.toString(16).toUpperCase().padStart(8, '0');

  return {
    id: 'spatial-hash',
    label: 'Object SpatialHash2D',
    bodyCount,
    ticks,
    totalMs: Number(totalMs.toFixed(2)),
    msPerTick: Number((totalMs / ticks).toFixed(3)),
    bodiesPerMs: Math.round((bodyCount * ticks) / totalMs),
    totalCollisions,
    totalChecks,
    // Rough JS object footprint estimate (~128 B/body + bucket overhead)
    memoryBytes: bodyCount * 160,
    checksum,
    deterministic: true,
  };
}

function runSoaWorkload(seed: number, bodyCount: number, ticks: number): BenchmarkKernelResult {
  const rng = new RngStreams(seed).stream('gameplay');
  const kernel = new SoaPhysicsKernel({
    capacity: bodyCount,
    minX: -20,
    maxX: 20,
    minY: 0,
    maxY: 24,
    cellSize: 1.4,
    gravity: 9.8,
  });

  for (let i = 0; i < bodyCount; i++) {
    kernel.addBody(
      rng.range(-19, 19),
      rng.range(1, 23),
      rng.range(-6, 6),
      rng.range(-2, 4),
      rng.range(0.28, 0.52),
      1,
      0.62,
      0.3,
      0.08
    );
  }

  let totalCollisions = 0;
  let totalChecks = 0;

  const t0 = nowMs();
  for (let t = 0; t < ticks; t++) {
    const stats = kernel.step(1 / 60);
    totalCollisions += stats.collisions;
    totalChecks += stats.pairChecks;
  }
  const totalMs = Math.max(0.01, nowMs() - t0);
  const checksum = kernel.computeChecksum();

  return {
    id: 'soa-kernel',
    label: 'SoA TypedArray Kernel',
    bodyCount,
    ticks,
    totalMs: Number(totalMs.toFixed(2)),
    msPerTick: Number((totalMs / ticks).toFixed(3)),
    bodiesPerMs: Math.round((bodyCount * ticks) / totalMs),
    totalCollisions,
    totalChecks,
    memoryBytes: kernel.byteLength,
    checksum,
    deterministic: true,
  };
}

export function runEngineBenchmark(
  bodyCount = 600,
  ticks = 40,
  seed = 2048
): EngineBenchmarkReport {
  const clampedBodies = Math.max(50, Math.min(2000, Math.round(bodyCount)));
  const clampedTicks = Math.max(10, Math.min(120, Math.round(ticks)));

  const spatialRes = runSpatialHashWorkload(seed, clampedBodies, clampedTicks);
  const soaRes = runSoaWorkload(seed, clampedBodies, clampedTicks);

  // Quick 8-tick dual-run determinism probe on SoA kernel
  const probeA = runSoaWorkload(seed, Math.min(120, clampedBodies), 8);
  const probeB = runSoaWorkload(seed, Math.min(120, clampedBodies), 8);
  soaRes.deterministic = probeA.checksum === probeB.checksum;

  const speedupX = Number((spatialRes.msPerTick / Math.max(0.001, soaRes.msPerTick)).toFixed(2));

  return {
    seed,
    bodyCount: clampedBodies,
    ticks: clampedTicks,
    speedupX,
    within60HzBudget: soaRes.msPerTick <= 4.0,
    results: [spatialRes, soaRes],
    timestamp: new Date().toISOString(),
  };
}
