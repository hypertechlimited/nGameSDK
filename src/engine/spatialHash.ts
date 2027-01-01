/**
 * Zero-GC Spatial Hash 2D Broadphase & Solid Circle Collision Solver.
 * Uses packed integer cell keys, pooled bucket arrays, and pre-allocated
 * pair buffers to eliminate per-tick string and heap allocations while
 * preserving canonical order-independent deterministic collision resolution.
 */

export interface SpatialBody {
  id: number;
  x: number;
  y: number; // In 3D XZ-plane usage, pass world Z here
  radius: number;
  vx?: number;
  vy?: number;
  angle?: number;
  angularVel?: number;
  invMass?: number; // 0 = static obstacle
  restitution?: number;
  friction?: number;
  materialId?: string;
  tag?: string;
}

export interface CollisionPair {
  a: SpatialBody;
  b: SpatialBody;
  nx: number; // unit normal from b -> a
  ny: number;
  overlap: number;
  impactSpeed: number;
  tangentialSpeed: number;
}

interface PairEntry<T extends SpatialBody> {
  a: T;
  b: T;
  minId: number;
  maxId: number;
}

const CELL_BIAS = 32768; // Supports grid cells in [-32768, 32767] without string keys
const CELL_STRIDE = 65536;
const PAIR_ID_STRIDE = 1048576; // Supports entity IDs up to ~1M cleanly in exact JS safe integers

function packCellKey(cx: number, cy: number): number {
  return ((cy + CELL_BIAS) * CELL_STRIDE) + (cx + CELL_BIAS);
}

function packPairKey(minId: number, maxId: number): number {
  if (maxId < PAIR_ID_STRIDE && minId < 8192) {
    return minId * PAIR_ID_STRIDE + maxId;
  }
  // Fallback exact bijective Cantor pairing for huge IDs
  const s = minId + maxId;
  return (s * (s + 1)) * 0.5 + maxId;
}

export class SpatialHash2D<T extends SpatialBody = SpatialBody> {
  readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly buckets = new Map<number, T[]>();
  private readonly bucketPool: T[][] = [];
  private readonly items: T[] = [];
  private readonly seenPairs = new Set<number>();
  private readonly seenIds = new Set<number>();
  private readonly pairScratch: PairEntry<T>[] = [];
  private readonly pairPool: PairEntry<T>[] = [];
  private readonly eventScratch: CollisionPair[] = [];
  private readonly eventPool: CollisionPair[] = [];
  private pairCount = 0;
  private _checks = 0;

  constructor(cellSize = 10) {
    this.cellSize = Math.max(1, cellSize);
    this.invCellSize = 1 / this.cellSize;
  }

  get size(): number {
    return this.items.length;
  }

  get bucketCount(): number {
    return this.buckets.size;
  }

  get lastPairChecks(): number {
    return this._checks;
  }

  clear(): void {
    // Return populated bucket arrays back to the pool (zero GC churn)
    for (const list of this.buckets.values()) {
      list.length = 0;
      this.bucketPool.push(list);
    }
    this.buckets.clear();
    this.items.length = 0;
    this.pairCount = 0;
    this._checks = 0;
  }

  insert(body: T): void {
    this.items.push(body);
    const inv = this.invCellSize;
    const minCx = Math.floor((body.x - body.radius) * inv);
    const maxCx = Math.floor((body.x + body.radius) * inv);
    const minCy = Math.floor((body.y - body.radius) * inv);
    const maxCy = Math.floor((body.y + body.radius) * inv);

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = packCellKey(cx, cy);
        let list = this.buckets.get(key);
        if (!list) {
          list = this.bucketPool.length > 0 ? this.bucketPool.pop()! : [];
          this.buckets.set(key, list);
        }
        list.push(body);
      }
    }
  }

  /** Returns unique candidate bodies overlapping the bounding box of (x, y, radius). */
  queryRadius(x: number, y: number, radius: number, out: T[] = []): T[] {
    out.length = 0;
    const inv = this.invCellSize;
    const minCx = Math.floor((x - radius) * inv);
    const maxCx = Math.floor((x + radius) * inv);
    const minCy = Math.floor((y - radius) * inv);
    const maxCy = Math.floor((y + radius) * inv);

    this.seenIds.clear();
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.buckets.get(packCellKey(cx, cy));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (!this.seenIds.has(item.id)) {
            this.seenIds.add(item.id);
            out.push(item);
          }
        }
      }
    }
    return out;
  }

  /**
   * Resolves all solid pairwise circle overlaps using positional correction,
   * relative-velocity impulse restitution, tangential friction, and induced spin.
   * Reuses internal pair and event scratch buffers to avoid GC spikes.
   */
  resolveAllPairs(): CollisionPair[] {
    while (this.eventScratch.length > 0) {
      this.eventPool.push(this.eventScratch.pop()!);
    }
    while (this.pairScratch.length > 0) {
      this.pairPool.push(this.pairScratch.pop()!);
    }
    this.seenPairs.clear();
    this.pairCount = 0;
    this._checks = 0;

    for (const bucket of this.buckets.values()) {
      const len = bucket.length;
      if (len < 2) continue;
      for (let i = 0; i < len; i++) {
        const rawA = bucket[i];
        for (let j = i + 1; j < len; j++) {
          const rawB = bucket[j];
          if (rawA.id === rawB.id) continue;
          const a = rawA.id < rawB.id ? rawA : rawB;
          const b = rawA.id < rawB.id ? rawB : rawA;
          const pairKey = packPairKey(a.id, b.id);
          if (this.seenPairs.has(pairKey)) continue;
          this.seenPairs.add(pairKey);

          let slot = this.pairPool.pop();
          if (!slot) {
            slot = { a, b, minId: a.id, maxId: b.id };
          } else {
            slot.a = a;
            slot.b = b;
            slot.minId = a.id;
            slot.maxId = b.id;
          }
          this.pairScratch.push(slot);
          this.pairCount += 1;
        }
      }
    }

    const activePairs = this.pairScratch;
    if (this.pairCount > 1) {
      activePairs.sort((p, q) => (p.minId !== q.minId ? p.minId - q.minId : p.maxId - q.maxId));
    }

    for (let k = 0; k < this.pairCount; k++) {
      const { a, b } = activePairs[k];
      this._checks += 1;

      const invA = a.invMass ?? 1;
      const invB = b.invMass ?? 1;
      const invSum = invA + invB;
      if (invSum <= 0) continue;

      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const minDist = a.radius + b.radius;
      const dSq = dx * dx + dy * dy;
      if (dSq >= minDist * minDist) continue;

      const d = Math.sqrt(Math.max(dSq, 1e-8));
      const nx = d > 1e-4 ? dx / d : 1;
      const ny = d > 1e-4 ? dy / d : 0;
      const overlap = minDist - d;

      // Positional separation weighted by inverse mass
      const corr = overlap / invSum;
      a.x += nx * corr * invA;
      a.y += ny * corr * invA;
      b.x -= nx * corr * invB;
      b.y -= ny * corr * invB;

      const avx = a.vx ?? 0;
      const avy = a.vy ?? 0;
      const bvx = b.vx ?? 0;
      const bvy = b.vy ?? 0;
      const rvx = avx - bvx;
      const rvy = avy - bvy;
      const velAlongNormal = rvx * nx + rvy * ny;

      let impactSpeed = 0;
      let tangentialSpeed = 0;
      if (velAlongNormal < 0) {
        impactSpeed = -velAlongNormal;
        const e = Math.min(a.restitution ?? 0.65, b.restitution ?? 0.65);
        const jImp = (-(1 + e) * velAlongNormal) / invSum;
        if (a.vx !== undefined && invA > 0) a.vx += nx * jImp * invA;
        if (a.vy !== undefined && invA > 0) a.vy += ny * jImp * invA;
        if (b.vx !== undefined && invB > 0) b.vx -= nx * jImp * invB;
        if (b.vy !== undefined && invB > 0) b.vy -= ny * jImp * invB;

        // Tangential Coulomb-style friction & induced disc spin
        const tx = -ny;
        const ty = nx;
        const vt = rvx * tx + rvy * ty;
        tangentialSpeed = Math.abs(vt);
        const mu = Math.max(0, Math.min(0.95, Math.sqrt((a.friction ?? 0.25) * (b.friction ?? 0.25))));
        if (mu > 0 && tangentialSpeed > 1e-3) {
          const jtRaw = -vt / invSum;
          const jtLimit = jImp * mu;
          const jt = Math.max(-jtLimit, Math.min(jtLimit, jtRaw));
          if (a.vx !== undefined && invA > 0) a.vx += tx * jt * invA;
          if (a.vy !== undefined && invA > 0) a.vy += ty * jt * invA;
          if (b.vx !== undefined && invB > 0) b.vx -= tx * jt * invB;
          if (b.vy !== undefined && invB > 0) b.vy -= ty * jt * invB;
          if (a.angularVel !== undefined && invA > 0) {
            a.angularVel += (jt * 0.045) / Math.max(6, a.radius);
          }
          if (b.angularVel !== undefined && invB > 0) {
            b.angularVel -= (jt * 0.045) / Math.max(6, b.radius);
          }
        }
      }

      let ev = this.eventPool.pop();
      if (!ev) {
        ev = { a, b, nx, ny, overlap, impactSpeed, tangentialSpeed };
      } else {
        ev.a = a;
        ev.b = b;
        ev.nx = nx;
        ev.ny = ny;
        ev.overlap = overlap;
        ev.impactSpeed = impactSpeed;
        ev.tangentialSpeed = tangentialSpeed;
      }
      this.eventScratch.push(ev);
    }

    return this.eventScratch;
  }
}
