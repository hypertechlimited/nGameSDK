/**
 * AlpenCore Procedural Perlin Terrain & Snow Accumulation System.
 *
 * Pure deterministic TypeScript module (works headlessly in Node tests and in
 * 2D/3D browser viewports) providing:
 * - Seeded 2D Perlin gradient noise & multi-octave fBm / alpine ridge blending
 * - Customizable heightmap resolution, frequency, amplitude, octaves & persistence
 * - Real-time mutable snow accumulation grid (`snowGrid`) with lateral berm displacement
 * - Bilinear heightfield, snow-depth, and surface-normal queries for physics & rendering
 */

export interface TerrainConfig {
  enabled: boolean;
  seed: number;
  width: number;
  depth: number;
  resolution: number;
  octaves: number;
  frequency: number;
  amplitude: number;
  persistence: number;
  lacunarity: number;
  ridgeFactor: number;
  baseHeight: number;
  snowBaseDepth: number;
  snowLine: number;
  snowSlopeMax: number;
  snowfallRate: number;
}

export interface TerrainRoadSample {
  distance: number;
  halfWidth: number;
  shoulderWidth: number;
  elevation: number;
}

export type TerrainRoadSampler = (x: number, z: number) => TerrainRoadSample | null;

export interface SnowStats {
  initialVolume: number;
  remainingVolume: number;
  clearedVolume: number;
  clearedPercent: number;
}

export interface PlowResult {
  clearedAmount: number;
  avgDepthHit: number;
  bermX: number;
  bermZ: number;
}

export interface SerializedTerrain {
  config: TerrainConfig;
  snowGrid?: number[];
  clearedVolume?: number;
}

export const DEFAULT_TERRAIN_CONFIG: TerrainConfig = {
  enabled: false,
  seed: 4096,
  width: 12,
  depth: 12,
  resolution: 48,
  octaves: 4,
  frequency: 0.22,
  amplitude: 1.35,
  persistence: 0.48,
  lacunarity: 2.05,
  ridgeFactor: 0.35,
  baseHeight: 0.15,
  snowBaseDepth: 0.42,
  snowLine: -0.5,
  snowSlopeMax: 0.8,
  snowfallRate: 0,
};

function clampVal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clampVal((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createPermTable(seed: number): Uint8Array {
  let state = (seed >>> 0) || 1;
  const nextRand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  return perm;
}

const GRADS_2D: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.70710678, 0.70710678],
  [-0.70710678, 0.70710678],
  [0.70710678, -0.70710678],
  [-0.70710678, -0.70710678],
];

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function createPerlin2D(seed: number): (x: number, y: number) => number {
  const perm = createPermTable(seed);
  return (x: number, y: number): number => {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);

    const aa = perm[perm[xi] + yi] & 7;
    const ab = perm[perm[xi] + yi + 1] & 7;
    const ba = perm[perm[xi + 1] + yi] & 7;
    const bb = perm[perm[xi + 1] + yi + 1] & 7;

    const g00 = GRADS_2D[aa][0] * xf + GRADS_2D[aa][1] * yf;
    const g10 = GRADS_2D[ba][0] * (xf - 1) + GRADS_2D[ba][1] * yf;
    const g01 = GRADS_2D[ab][0] * xf + GRADS_2D[ab][1] * (yf - 1);
    const g11 = GRADS_2D[bb][0] * (xf - 1) + GRADS_2D[bb][1] * (yf - 1);

    const nx0 = g00 + u * (g10 - g00);
    const nx1 = g01 + u * (g11 - g01);
    return nx0 + v * (nx1 - nx0);
  };
}

export function samplePerlinFbm(
  noise2d: (x: number, y: number) => number,
  x: number,
  z: number,
  cfg: Pick<TerrainConfig, 'octaves' | 'frequency' | 'persistence' | 'lacunarity' | 'ridgeFactor'>
): number {
  const octaves = Math.max(1, Math.min(6, Math.round(cfg.octaves)));
  let freq = cfg.frequency;
  let amp = 1;
  let norm = 0;
  let sum = 0;
  const ridgeMix = clampVal(cfg.ridgeFactor, 0, 1);

  for (let o = 0; o < octaves; o++) {
    const raw = noise2d(x * freq, z * freq);
    const ridge = (1 - Math.abs(raw)) * 2 - 1;
    const sample = raw * (1 - ridgeMix) + ridge * ridgeMix;
    sum += sample * amp;
    norm += amp;
    amp *= clampVal(cfg.persistence, 0.1, 0.9);
    freq *= clampVal(cfg.lacunarity, 1.1, 4.0);
  }
  return norm > 0 ? sum / norm : 0;
}

export function sanitizeTerrainConfig(partial?: Partial<TerrainConfig>): TerrainConfig {
  const base = { ...DEFAULT_TERRAIN_CONFIG, ...partial };
  return {
    enabled: Boolean(base.enabled),
    seed: Math.round(clampVal(Number(base.seed) || 4096, 1, 999999)),
    width: clampVal(Number(base.width) || 12, 6, 32),
    depth: clampVal(Number(base.depth) || 12, 6, 32),
    resolution: Math.round(clampVal(Number(base.resolution) || 48, 16, 96)),
    octaves: Math.round(clampVal(Number(base.octaves) || 4, 1, 6)),
    frequency: clampVal(Number(base.frequency) || 0.22, 0.04, 1.0),
    amplitude: clampVal(Number.isFinite(Number(base.amplitude)) ? Number(base.amplitude) : 1.35, 0, 4.0),
    persistence: clampVal(Number(base.persistence) || 0.48, 0.15, 0.85),
    lacunarity: clampVal(Number(base.lacunarity) || 2.05, 1.2, 3.2),
    ridgeFactor: clampVal(Number.isFinite(Number(base.ridgeFactor)) ? Number(base.ridgeFactor) : 0.35, 0, 1),
    baseHeight: clampVal(Number.isFinite(Number(base.baseHeight)) ? Number(base.baseHeight) : 0.15, -1, 2.5),
    snowBaseDepth: clampVal(Number.isFinite(Number(base.snowBaseDepth)) ? Number(base.snowBaseDepth) : 0.42, 0, 1.2),
    snowLine: clampVal(Number.isFinite(Number(base.snowLine)) ? Number(base.snowLine) : -0.5, -2, 3),
    snowSlopeMax: clampVal(Number.isFinite(Number(base.snowSlopeMax)) ? Number(base.snowSlopeMax) : 0.8, 0.2, 1.0),
    snowfallRate: clampVal(Number.isFinite(Number(base.snowfallRate)) ? Number(base.snowfallRate) : 0, 0, 0.08),
  };
}

export class PerlinTerrainSystem {
  config: TerrainConfig = { ...DEFAULT_TERRAIN_CONFIG };
  heightGrid: Float32Array;
  snowGrid: Float32Array;
  initialSnowGrid: Float32Array;
  roadMaskGrid: Float32Array;
  version = 1;
  snowVersion = 1;
  clearedVolume = 0;
  private initialVolume = 0;

  constructor(initial?: Partial<TerrainConfig>) {
    this.config = sanitizeTerrainConfig(initial);
    const n = (this.config.resolution + 1) * (this.config.resolution + 1);
    this.heightGrid = new Float32Array(n);
    this.snowGrid = new Float32Array(n);
    this.initialSnowGrid = new Float32Array(n);
    this.roadMaskGrid = new Float32Array(n);
    this.rebuild();
  }

  get gridDim(): number {
    return this.config.resolution + 1;
  }

  updateConfig(patch: Partial<TerrainConfig>, roadSampler?: TerrainRoadSampler): void {
    this.config = sanitizeTerrainConfig({ ...this.config, ...patch });
    this.rebuild(roadSampler);
  }

  rebuild(roadSampler?: TerrainRoadSampler): void {
    const dim = this.gridDim;
    const total = dim * dim;
    if (this.heightGrid.length !== total) {
      this.heightGrid = new Float32Array(total);
      this.snowGrid = new Float32Array(total);
      this.initialSnowGrid = new Float32Array(total);
      this.roadMaskGrid = new Float32Array(total);
    }

    const noise = createPerlin2D(this.config.seed);
    const snowNoise = createPerlin2D(this.config.seed + 7919);
    const halfW = this.config.width * 0.5;
    const halfD = this.config.depth * 0.5;

    // Pass 1: Procedural Perlin heightmap + optional spline road corridor carving
    for (let iz = 0; iz < dim; iz++) {
      const z = -halfD + (iz / this.config.resolution) * this.config.depth;
      for (let ix = 0; ix < dim; ix++) {
        const x = -halfW + (ix / this.config.resolution) * this.config.width;
        const idx = iz * dim + ix;

        // Edge bowl boost creates natural alpine valley perimeter outside playable center
        const edgeDist = Math.max(Math.abs(x) / halfW, Math.abs(z) / halfD);
        const rim = edgeDist > 0.72 ? Math.pow((edgeDist - 0.72) / 0.28, 1.6) * 0.9 : 0;

        const fbm = samplePerlinFbm(noise, x, z, this.config);
        let h = Math.max(0, this.config.baseHeight + fbm * this.config.amplitude + rim);
        let roadWeight = 0;

        if (roadSampler) {
          const sample = roadSampler(x, z);
          if (sample) {
            const inner = sample.halfWidth;
            const outer = sample.halfWidth + sample.shoulderWidth;
            if (sample.distance <= outer) {
              const blend = 1 - smoothstep(inner * 0.85, outer, sample.distance);
              h = h * (1 - blend) + sample.elevation * blend;
              roadWeight = 1 - smoothstep(inner * 0.75, inner * 1.1, sample.distance);
            }
          }
        }

        this.heightGrid[idx] = h;
        this.roadMaskGrid[idx] = roadWeight;
      }
    }

    // Pass 2: Snow accumulation layer based on height, terrain slope, and Perlin drift gusts
    const cellX = this.config.width / this.config.resolution;
    const cellZ = this.config.depth / this.config.resolution;
    let initVol = 0;

    for (let iz = 0; iz < dim; iz++) {
      for (let ix = 0; ix < dim; ix++) {
        const idx = iz * dim + ix;
        const h = this.heightGrid[idx];
        const hL = this.heightGrid[iz * dim + Math.max(0, ix - 1)];
        const hR = this.heightGrid[iz * dim + Math.min(dim - 1, ix + 1)];
        const hD = this.heightGrid[Math.max(0, iz - 1) * dim + ix];
        const hU = this.heightGrid[Math.min(dim - 1, iz + 1) * dim + ix];
        const dhdx = (hR - hL) / (2 * cellX);
        const dhdz = (hU - hD) / (2 * cellZ);
        const slope = Math.hypot(dhdx, dhdz);

        const x = -halfW + ix * cellX;
        const z = -halfD + iz * cellZ;
        const altMask = smoothstep(this.config.snowLine - 0.35, this.config.snowLine + 0.45, h);
        const slopeFactor = 1 - smoothstep(this.config.snowSlopeMax * 0.6, this.config.snowSlopeMax * 1.4, slope);
        const driftVariation = 0.72 + 0.56 * (snowNoise(x * 0.55, z * 0.55) * 0.5 + 0.5);
        const roadWeight = this.roadMaskGrid[idx];

        // Roads gather windblown snow drifts slightly deeper in valleys
        const depth =
          this.config.snowBaseDepth *
          Math.max(roadWeight * 0.9, altMask * slopeFactor) *
          driftVariation;

        this.snowGrid[idx] = depth;
        this.initialSnowGrid[idx] = depth;
        initVol += depth;
      }
    }

    this.initialVolume = initVol;
    this.clearedVolume = 0;
    this.version += 1;
    this.snowVersion += 1;
  }

  sampleRawHeight(x: number, z: number): number {
    if (!this.config.enabled) return 0;
    const dim = this.gridDim;
    const halfW = this.config.width * 0.5;
    const halfD = this.config.depth * 0.5;
    const fx = clampVal(((x + halfW) / this.config.width) * this.config.resolution, 0, this.config.resolution - 1e-4);
    const fz = clampVal(((z + halfD) / this.config.depth) * this.config.resolution, 0, this.config.resolution - 1e-4);
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const i00 = iz * dim + ix;
    const i10 = i00 + 1;
    const i01 = i00 + dim;
    const i11 = i01 + 1;
    const h0 = this.heightGrid[i00] * (1 - tx) + this.heightGrid[i10] * tx;
    const h1 = this.heightGrid[i01] * (1 - tx) + this.heightGrid[i11] * tx;
    return h0 * (1 - tz) + h1 * tz;
  }

  sampleSnowDepth(x: number, z: number): number {
    if (!this.config.enabled) return 0;
    const dim = this.gridDim;
    const halfW = this.config.width * 0.5;
    const halfD = this.config.depth * 0.5;
    const fx = clampVal(((x + halfW) / this.config.width) * this.config.resolution, 0, this.config.resolution - 1e-4);
    const fz = clampVal(((z + halfD) / this.config.depth) * this.config.resolution, 0, this.config.resolution - 1e-4);
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const i00 = iz * dim + ix;
    const i10 = i00 + 1;
    const i01 = i00 + dim;
    const i11 = i01 + 1;
    const s0 = this.snowGrid[i00] * (1 - tx) + this.snowGrid[i10] * tx;
    const s1 = this.snowGrid[i01] * (1 - tx) + this.snowGrid[i11] * tx;
    return s0 * (1 - tz) + s1 * tz;
  }

  sampleSurfaceHeight(x: number, z: number): number {
    if (!this.config.enabled) return 0;
    return this.sampleRawHeight(x, z) + this.sampleSnowDepth(x, z) * 0.45;
  }

  sampleRoadFactor(x: number, z: number): number {
    if (!this.config.enabled) return 0;
    const dim = this.gridDim;
    const halfW = this.config.width * 0.5;
    const halfD = this.config.depth * 0.5;
    const ix = clampVal(Math.round(((x + halfW) / this.config.width) * this.config.resolution), 0, dim - 1);
    const iz = clampVal(Math.round(((z + halfD) / this.config.depth) * this.config.resolution), 0, dim - 1);
    return this.roadMaskGrid[iz * dim + ix];
  }

  sampleNormal(x: number, z: number): { nx: number; ny: number; nz: number } {
    if (!this.config.enabled) return { nx: 0, ny: 1, nz: 0 };
    const eps = 0.25;
    const hL = this.sampleSurfaceHeight(x - eps, z);
    const hR = this.sampleSurfaceHeight(x + eps, z);
    const hD = this.sampleSurfaceHeight(x, z - eps);
    const hU = this.sampleSurfaceHeight(x, z + eps);
    const dx = (hL - hR) / (2 * eps);
    const dz = (hD - hU) / (2 * eps);
    const len = Math.hypot(dx, 1, dz) || 1;
    return { nx: dx / len, ny: 1 / len, nz: dz / len };
  }

  /**
   * Carves a cleared furrow through `snowGrid` at `(x, z)` and pushes displaced snow
   * outward perpendicular to movement direction `(dirX, dirZ)` into side berms.
   */
  plowSnow(
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    bladeRadius = 0.72,
    strength = 0.92
  ): PlowResult {
    if (!this.config.enabled) {
      return { clearedAmount: 0, avgDepthHit: 0, bermX: x, bermZ: z };
    }

    const dim = this.gridDim;
    const halfW = this.config.width * 0.5;
    const halfD = this.config.depth * 0.5;
    const cellW = this.config.width / this.config.resolution;
    const cellD = this.config.depth / this.config.resolution;

    const dirLen = Math.hypot(dirX, dirZ);
    const ndx = dirLen > 1e-4 ? dirX / dirLen : 1;
    const ndz = dirLen > 1e-4 ? dirZ / dirLen : 0;
    const latX = -ndz;
    const latZ = ndx;

    const minIx = Math.max(0, Math.floor(((x - bladeRadius + halfW) / this.config.width) * this.config.resolution));
    const maxIx = Math.min(dim - 1, Math.ceil(((x + bladeRadius + halfW) / this.config.width) * this.config.resolution));
    const minIz = Math.max(0, Math.floor(((z - bladeRadius + halfD) / this.config.depth) * this.config.resolution));
    const maxIz = Math.min(dim - 1, Math.ceil(((z + bladeRadius + halfD) / this.config.depth) * this.config.resolution));

    let cleared = 0;
    let hits = 0;
    let depthSum = 0;
    const r2 = bladeRadius * bladeRadius;

    for (let iz = minIz; iz <= maxIz; iz++) {
      const wz = -halfD + iz * cellD;
      for (let ix = minIx; ix <= maxIx; ix++) {
        const wx = -halfW + ix * cellW;
        const dx = wx - x;
        const dz = wz - z;
        const d2 = dx * dx + dz * dz;
        if (d2 > r2) continue;

        const idx = iz * dim + ix;
        const cur = this.snowGrid[idx];
        if (cur <= 0.015) continue;

        const falloff = 1 - Math.sqrt(d2) / bladeRadius;
        const remove = Math.min(cur, cur * clampVal(strength * (0.45 + 0.55 * falloff), 0.1, 1));
        if (remove <= 0.001) continue;

        this.snowGrid[idx] = Math.max(0, cur - remove);
        cleared += remove;
        depthSum += cur;
        hits += 1;

        // Displace 24% of cleared snow laterally onto the outer berm
        const sideSign = dx * latX + dz * latZ >= 0 ? 1 : -1;
        const bx = wx + latX * sideSign * bladeRadius * 1.15;
        const bz = wz + latZ * sideSign * bladeRadius * 1.15;
        const bIx = clampVal(Math.round(((bx + halfW) / this.config.width) * this.config.resolution), 0, dim - 1);
        const bIz = clampVal(Math.round(((bz + halfD) / this.config.depth) * this.config.resolution), 0, dim - 1);
        const bIdx = bIz * dim + bIx;
        if (this.roadMaskGrid[bIdx] < 0.35) {
          this.snowGrid[bIdx] = Math.min(this.config.snowBaseDepth * 1.9, this.snowGrid[bIdx] + remove * 0.24);
        }
      }
    }

    if (cleared > 0) {
      this.clearedVolume += cleared;
      this.snowVersion += 1;
    }

    return {
      clearedAmount: cleared,
      avgDepthHit: hits > 0 ? depthSum / hits : 0,
      bermX: x + latX * bladeRadius * 1.1,
      bermZ: z + latZ * bladeRadius * 1.1,
    };
  }

  applySnowfall(dt: number): void {
    if (!this.config.enabled || this.config.snowfallRate <= 0) return;
    const add = this.config.snowfallRate * dt;
    const maxD = Math.max(0.15, this.config.snowBaseDepth * 1.35);
    for (let i = 0; i < this.snowGrid.length; i++) {
      this.snowGrid[i] = Math.min(maxD, this.snowGrid[i] + add);
    }
    this.snowVersion += 1;
  }

  resetSnow(): void {
    this.snowGrid.set(this.initialSnowGrid);
    this.clearedVolume = 0;
    this.snowVersion += 1;
  }

  getSnowStats(): SnowStats {
    let remaining = 0;
    for (let i = 0; i < this.snowGrid.length; i++) {
      remaining += this.snowGrid[i];
    }
    const init = Math.max(0.001, this.initialVolume);
    const pct = this.initialVolume > 0 ? clampVal((this.clearedVolume / init) * 100, 0, 100) : 0;
    return {
      initialVolume: Number(this.initialVolume.toFixed(2)),
      remainingVolume: Number(remaining.toFixed(2)),
      clearedVolume: Number(this.clearedVolume.toFixed(2)),
      clearedPercent: Number(pct.toFixed(1)),
    };
  }

  serialize(): SerializedTerrain {
    if (!this.config.enabled) {
      return { config: { ...this.config } };
    }
    return {
      config: { ...this.config },
      snowGrid: Array.from(this.snowGrid, (v) => Number(v.toFixed(3))),
      clearedVolume: Number(this.clearedVolume.toFixed(3)),
    };
  }

  restore(raw?: SerializedTerrain, roadSampler?: TerrainRoadSampler): void {
    if (!raw || !raw.config) {
      this.config = { ...DEFAULT_TERRAIN_CONFIG };
      this.rebuild();
      return;
    }
    this.config = sanitizeTerrainConfig(raw.config);
    this.rebuild(roadSampler);
    if (this.config.enabled && Array.isArray(raw.snowGrid) && raw.snowGrid.length === this.snowGrid.length) {
      for (let i = 0; i < this.snowGrid.length; i++) {
        this.snowGrid[i] = Math.max(0, Number(raw.snowGrid[i]) || 0);
      }
      this.clearedVolume = Math.max(0, Number(raw.clearedVolume) || 0);
      this.snowVersion += 1;
    }
  }
}
