/**
 * Data-Oriented Struct-of-Arrays (SoA) Physics Kernel (AlpenCore SDK).
 * Stores all body state in contiguous TypedArrays and resolves broadphase
 * collisions via a flat linked-list spatial grid (zero Map/Set/object allocations
 * per tick). Designed to sustain 1,000+ deterministic colliding bodies in JS
 * and cleanly mirror WASM linear memory layout.
 */

export interface SoaKernelOptions {
  capacity?: number;
  minX?: number;
  maxX?: number;
  minY?: number;
  maxY?: number;
  cellSize?: number;
  gravity?: number;
}

export interface SoaStepStats {
  collisions: number;
  pairChecks: number;
  tick: number;
}

function hashNum(h: number, value: number): number {
  const s = Math.round((Number.isFinite(value) ? value : 0) * 100);
  h ^= s & 0xff;
  h = Math.imul(h, 0x01000193);
  h ^= (s >>> 8) & 0xff;
  h = Math.imul(h, 0x01000193);
  return h >>> 0;
}

export class SoaPhysicsKernel {
  readonly capacity: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly gridCols: number;
  private readonly gridRows: number;

  // Contiguous Struct-of-Arrays body storage (cache-friendly, WASM-ready)
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly radius: Float32Array;
  readonly invMass: Float32Array;
  readonly restitution: Float32Array;
  readonly friction: Float32Array;
  readonly linearDrag: Float32Array;

  // Flat counting-sort/linked-list spatial grid (zero heap churn)
  private readonly cellHead: Int32Array;
  private readonly bodyNext: Int32Array;

  count = 0;
  tick = 0;
  gravity: number;
  lastCollisions = 0;
  lastPairChecks = 0;

  constructor(opts: SoaKernelOptions = {}) {
    this.capacity = Math.max(16, opts.capacity ?? 2048);
    this.minX = opts.minX ?? -24;
    this.maxX = opts.maxX ?? 24;
    this.minY = opts.minY ?? 0;
    this.maxY = opts.maxY ?? 24;
    this.cellSize = Math.max(0.5, opts.cellSize ?? 1.2);
    this.invCellSize = 1 / this.cellSize;
    this.gravity = opts.gravity ?? 9.8;

    this.gridCols = Math.max(1, Math.ceil((this.maxX - this.minX) * this.invCellSize) + 2);
    this.gridRows = Math.max(1, Math.ceil((this.maxY - this.minY) * this.invCellSize) + 2);

    this.x = new Float32Array(this.capacity);
    this.y = new Float32Array(this.capacity);
    this.vx = new Float32Array(this.capacity);
    this.vy = new Float32Array(this.capacity);
    this.radius = new Float32Array(this.capacity);
    this.invMass = new Float32Array(this.capacity);
    this.restitution = new Float32Array(this.capacity);
    this.friction = new Float32Array(this.capacity);
    this.linearDrag = new Float32Array(this.capacity);

    this.cellHead = new Int32Array(this.gridCols * this.gridRows);
    this.bodyNext = new Int32Array(this.capacity);
  }

  clear(): void {
    this.count = 0;
    this.tick = 0;
    this.lastCollisions = 0;
    this.lastPairChecks = 0;
  }

  addBody(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    invMass = 1,
    restitution = 0.6,
    friction = 0.3,
    linearDrag = 0.08
  ): number {
    if (this.count >= this.capacity) return -1;
    const i = this.count++;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.radius[i] = Math.max(0.05, radius);
    this.invMass[i] = Math.max(0, invMass);
    this.restitution[i] = Math.max(0, Math.min(0.98, restitution));
    this.friction[i] = Math.max(0, Math.min(1, friction));
    this.linearDrag[i] = Math.max(0, linearDrag);
    return i;
  }

  /**
   * Advances all bodies by one deterministic fixed timestep with zero allocations.
   * Uses a single-owner linked-list grid checking only the 4 forward+self cells
   * to test every neighboring pair symmetrically with predictable cache locality.
   */
  step(dt = 1 / 60): SoaStepStats {
    const n = this.count;
    const minX = this.minX;
    const maxX = this.maxX;
    const minY = this.minY;
    const maxY = this.maxY;
    const gravity = this.gravity;
    const cols = this.gridCols;
    const rows = this.gridRows;
    const invCs = this.invCellSize;

    const px = this.x;
    const py = this.y;
    const pvx = this.vx;
    const pvy = this.vy;
    const pr = this.radius;
    const pim = this.invMass;
    const pe = this.restitution;
    const pf = this.friction;
    const pd = this.linearDrag;
    const head = this.cellHead;
    const next = this.bodyNext;

    head.fill(-1);

    // Phase 1: Symplectic Euler integration + boundary constraints + grid insert
    for (let i = 0; i < n; i++) {
      const im = pim[i];
      let xi = px[i];
      let yi = py[i];
      const ri = pr[i];

      if (im > 0) {
        const drag = Math.exp(-pd[i] * dt);
        let vxi = pvx[i] * drag;
        let vyi = (pvy[i] - gravity * dt) * drag;
        xi += vxi * dt;
        yi += vyi * dt;

        const rest = pe[i];
        const fric = pf[i];
        if (yi - ri < minY) {
          yi = minY + ri;
          vyi = Math.abs(vyi) * rest;
          vxi *= 1 - fric * 0.12;
        } else if (yi + ri > maxY) {
          yi = maxY - ri;
          vyi = -Math.abs(vyi) * rest;
        }
        if (xi - ri < minX) {
          xi = minX + ri;
          vxi = Math.abs(vxi) * rest;
        } else if (xi + ri > maxX) {
          xi = maxX - ri;
          vxi = -Math.abs(vxi) * rest;
        }

        px[i] = xi;
        py[i] = yi;
        pvx[i] = vxi;
        pvy[i] = vyi;
      }

      let cx = Math.floor((xi - minX) * invCs) + 1;
      let cy = Math.floor((yi - minY) * invCs) + 1;
      if (cx < 0) cx = 0;
      else if (cx >= cols) cx = cols - 1;
      if (cy < 0) cy = 0;
      else if (cy >= rows) cy = rows - 1;

      const cellIdx = cy * cols + cx;
      next[i] = head[cellIdx];
      head[cellIdx] = i;
    }

    // Phase 2: Flat neighbor broadphase & narrowphase impulse solve (zero heap churn)
    let checks = 0;
    let collisions = 0;

    for (let cy = 0; cy < rows; cy++) {
      const rowOffset = cy * cols;
      for (let cx = 0; cx < cols; cx++) {
        let a = head[rowOffset + cx];
        while (a !== -1) {
          const ax = px[a];
          const ay = py[a];
          const ar = pr[a];
          const aim = pim[a];

          // Same cell (only subsequent indices to avoid duplicate pair tests)
          let b = next[a];
          while (b !== -1) {
            checks++;
            const dx = ax - px[b];
            const dy = ay - py[b];
            const minDist = ar + pr[b];
            const dSq = dx * dx + dy * dy;
            if (dSq < minDist * minDist) {
              const invSum = aim + pim[b];
              if (invSum > 0) {
                collisions++;
                this.resolvePair(a, b, dx, dy, dSq, minDist, invSum);
              }
            }
            b = next[b];
          }

          // 4 half-neighborhood cells (covers all 8 adjacent cells symmetrically once)
          for (let dir = 0; dir < 4; dir++) {
            const nx = dir === 0 ? cx + 1 : dir === 1 ? cx - 1 : dir === 2 ? cx : cx + 1;
            const ny = dir === 0 ? cy : cy + 1;
            if (nx < 0 || nx >= cols || ny >= rows) continue;
            let nb = head[ny * cols + nx];
            while (nb !== -1) {
              checks++;
              const dx = px[a] - px[nb];
              const dy = py[a] - py[nb];
              const minDist = pr[a] + pr[nb];
              const dSq = dx * dx + dy * dy;
              if (dSq < minDist * minDist) {
                const invSum = pim[a] + pim[nb];
                if (invSum > 0) {
                  collisions++;
                  this.resolvePair(a, nb, dx, dy, dSq, minDist, invSum);
                }
              }
              nb = next[nb];
            }
          }

          a = next[a];
        }
      }
    }

    this.tick += 1;
    this.lastCollisions = collisions;
    this.lastPairChecks = checks;
    return { collisions, pairChecks: checks, tick: this.tick };
  }

  private resolvePair(
    a: number,
    b: number,
    dx: number,
    dy: number,
    dSq: number,
    minDist: number,
    invSum: number
  ): void {
    const px = this.x;
    const py = this.y;
    const pvx = this.vx;
    const pvy = this.vy;
    const invA = this.invMass[a];
    const invB = this.invMass[b];

    const d = Math.sqrt(dSq > 1e-8 ? dSq : 1e-8);
    const nx = d > 1e-4 ? dx / d : 1;
    const ny = d > 1e-4 ? dy / d : 0;
    const overlap = minDist - d;

    const corr = overlap / invSum;
    px[a] += nx * corr * invA;
    py[a] += ny * corr * invA;
    px[b] -= nx * corr * invB;
    py[b] -= ny * corr * invB;

    const rvx = pvx[a] - pvx[b];
    const rvy = pvy[a] - pvy[b];
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const e = this.restitution[a] < this.restitution[b] ? this.restitution[a] : this.restitution[b];
      const j = (-(1 + e) * vn) / invSum;
      pvx[a] += nx * j * invA;
      pvy[a] += ny * j * invA;
      pvx[b] -= nx * j * invB;
      pvy[b] -= ny * j * invB;

      const tx = -ny;
      const ty = nx;
      const vt = rvx * tx + rvy * ty;
      const mu = Math.sqrt(this.friction[a] * this.friction[b]);
      if (mu > 0 && Math.abs(vt) > 1e-3) {
        const jtMax = j * mu;
        const jtRaw = -vt / invSum;
        const jt = jtRaw < -jtMax ? -jtMax : jtRaw > jtMax ? jtMax : jtRaw;
        pvx[a] += tx * jt * invA;
        pvy[a] += ty * jt * invA;
        pvx[b] -= tx * jt * invB;
        pvy[b] -= ty * jt * invB;
      }
    }
  }

  /** Computes a quantized FNV-1a checksum over the entire contiguous body state. */
  computeChecksum(): string {
    let h = 0x811c9dc5;
    h = hashNum(h, this.tick);
    h = hashNum(h, this.count);
    for (let i = 0; i < this.count; i++) {
      h = hashNum(h, this.x[i]);
      h = hashNum(h, this.y[i]);
      h = hashNum(h, this.vx[i]);
      h = hashNum(h, this.vy[i]);
    }
    return h.toString(16).toUpperCase().padStart(8, '0');
  }

  /** Exports total allocated typed-array memory footprint in bytes. */
  get byteLength(): number {
    return (
      this.x.byteLength +
      this.y.byteLength +
      this.vx.byteLength +
      this.vy.byteLength +
      this.radius.byteLength +
      this.invMass.byteLength +
      this.restitution.byteLength +
      this.friction.byteLength +
      this.linearDrag.byteLength +
      this.cellHead.byteLength +
      this.bodyNext.byteLength
    );
  }
}
