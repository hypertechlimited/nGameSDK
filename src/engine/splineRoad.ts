/**
 * AlpenCore Spline-Based Road Generator & Drift Clearing System.
 *
 * Generates smooth Catmull-Rom road ribbons across procedural Perlin terrain,
 * carves road corridors/shoulders into the heightmap, spawns snow drifts along
 * the spline path, and simulates interactive snow-plowing resistance & clearing.
 */
import type { TerrainRoadSample } from './terrain';

export interface RoadControlPoint {
  x: number;
  z: number;
  elevation?: number;
}

export interface RoadConfig {
  enabled: boolean;
  closed: boolean;
  roadWidth: number;
  shoulderWidth: number;
  samplesPerSegment: number;
  driftCount: number;
  driftHeight: number;
  controlPoints: RoadControlPoint[];
}

export interface RoadSamplePoint {
  t: number;
  x: number;
  z: number;
  y: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
}

export interface RoadSnowDrift {
  id: number;
  t: number;
  x: number;
  z: number;
  y: number;
  radius: number;
  initialMass: number;
  mass: number;
  cleared: boolean;
}

export interface RoadStats {
  totalDrifts: number;
  clearedDrifts: number;
  clearedPercent: number;
  lengthMeters: number;
}

export interface DriftClearEvent {
  driftId: number;
  newlyCleared: boolean;
  clearedMass: number;
  resistance: number;
  x: number;
  y: number;
  z: number;
}

export interface SerializedRoad {
  config: RoadConfig;
  drifts?: Array<{ id: number; mass: number; cleared: boolean }>;
}

export const DEFAULT_ALPINE_WAYPOINTS: RoadControlPoint[] = [
  { x: -4.4, z: 3.4 },
  { x: -2.2, z: -2.2 },
  { x: 0.4, z: 2.0 },
  { x: 2.6, z: -2.6 },
  { x: 4.4, z: 1.8 },
];

export const DEFAULT_ROAD_CONFIG: RoadConfig = {
  enabled: false,
  closed: false,
  roadWidth: 1.8,
  shoulderWidth: 0.9,
  samplesPerSegment: 14,
  driftCount: 8,
  driftHeight: 0.48,
  controlPoints: DEFAULT_ALPINE_WAYPOINTS.map((p) => ({ ...p })),
};

function clampVal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function catmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function sanitizeRoadConfig(partial?: Partial<RoadConfig>): RoadConfig {
  const base = { ...DEFAULT_ROAD_CONFIG, ...partial };
  const ptsRaw = Array.isArray(base.controlPoints) ? base.controlPoints : DEFAULT_ALPINE_WAYPOINTS;
  const controlPoints = ptsRaw
    .filter((p) => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.z)))
    .slice(0, 20)
    .map((p) => ({
      x: clampVal(Number(p.x), -12, 12),
      z: clampVal(Number(p.z), -12, 12),
      ...(p.elevation !== undefined && Number.isFinite(Number(p.elevation))
        ? { elevation: clampVal(Number(p.elevation), 0, 4) }
        : {}),
    }));
  if (controlPoints.length < 2) {
    controlPoints.push({ x: -4, z: 0 }, { x: 4, z: 0 });
  }
  return {
    enabled: Boolean(base.enabled),
    closed: Boolean(base.closed),
    roadWidth: clampVal(Number(base.roadWidth) || 1.8, 0.9, 4.0),
    shoulderWidth: clampVal(Number(base.shoulderWidth) || 0.9, 0.3, 2.5),
    samplesPerSegment: Math.round(clampVal(Number(base.samplesPerSegment) || 14, 6, 28)),
    driftCount: Math.round(clampVal(Number.isFinite(Number(base.driftCount)) ? Number(base.driftCount) : 8, 0, 24)),
    driftHeight: clampVal(Number(base.driftHeight) || 0.48, 0.15, 1.2),
    controlPoints,
  };
}

export class SplineRoadSystem {
  config: RoadConfig = sanitizeRoadConfig(DEFAULT_ROAD_CONFIG);
  samples: RoadSamplePoint[] = [];
  drifts: RoadSnowDrift[] = [];
  lengthMeters = 0;
  version = 1;

  constructor(initial?: Partial<RoadConfig>) {
    this.config = sanitizeRoadConfig(initial);
    this.rebuild();
  }

  updateConfig(patch: Partial<RoadConfig>, baseHeightAt?: (x: number, z: number) => number): void {
    this.config = sanitizeRoadConfig({ ...this.config, ...patch });
    this.rebuild(baseHeightAt);
  }

  setControlPoints(points: RoadControlPoint[], baseHeightAt?: (x: number, z: number) => number): void {
    this.config = sanitizeRoadConfig({ ...this.config, controlPoints: points });
    this.rebuild(baseHeightAt);
  }

  addControlPoint(pt: RoadControlPoint, baseHeightAt?: (x: number, z: number) => number): void {
    const next = [...this.config.controlPoints, pt];
    this.setControlPoints(next, baseHeightAt);
  }

  updateControlPoint(index: number, pt: Partial<RoadControlPoint>, baseHeightAt?: (x: number, z: number) => number): void {
    if (index < 0 || index >= this.config.controlPoints.length) return;
    const next = this.config.controlPoints.map((p, i) => (i === index ? { ...p, ...pt } : p));
    this.setControlPoints(next, baseHeightAt);
  }

  removeControlPoint(index: number, baseHeightAt?: (x: number, z: number) => number): boolean {
    if (this.config.controlPoints.length <= 2) return false;
    if (index < 0 || index >= this.config.controlPoints.length) return false;
    const next = this.config.controlPoints.filter((_, i) => i !== index);
    this.setControlPoints(next, baseHeightAt);
    return true;
  }

  private evalPointAtSegment(segIdx: number, localT: number): { x: number; z: number } {
    const pts = this.config.controlPoints;
    const n = pts.length;
    const getPt = (idx: number): RoadControlPoint => {
      if (this.config.closed) {
        return pts[((idx % n) + n) % n];
      }
      return pts[clampVal(idx, 0, n - 1)];
    };
    const p0 = getPt(segIdx - 1);
    const p1 = getPt(segIdx);
    const p2 = getPt(segIdx + 1);
    const p3 = getPt(segIdx + 2);
    return {
      x: catmullRom1D(p0.x, p1.x, p2.x, p3.x, localT),
      z: catmullRom1D(p0.z, p1.z, p2.z, p3.z, localT),
    };
  }

  rebuild(baseHeightAt?: (x: number, z: number) => number): void {
    const pts = this.config.controlPoints;
    const segCount = this.config.closed ? pts.length : Math.max(1, pts.length - 1);
    const totalSamples = segCount * this.config.samplesPerSegment;
    const rawPts: Array<{ t: number; x: number; z: number; y: number }> = [];

    for (let i = 0; i <= totalSamples; i++) {
      const u = i / totalSamples;
      const scaled = u * segCount;
      const segIdx = Math.min(segCount - 1, Math.floor(scaled));
      const localT = scaled - segIdx;
      const p = this.evalPointAtSegment(segIdx, localT);
      const y = baseHeightAt ? baseHeightAt(p.x, p.z) : 0.18;
      rawPts.push({ t: u, x: p.x, z: p.z, y });
    }

    // Smooth road elevations slightly across neighboring samples for driveable grades
    const smoothedY = rawPts.map((_, idx) => {
      let acc = 0;
      let wSum = 0;
      for (let k = -3; k <= 3; k++) {
        const j = this.config.closed
          ? ((idx + k) % rawPts.length + rawPts.length) % rawPts.length
          : clampVal(idx + k, 0, rawPts.length - 1);
        const w = 4 - Math.abs(k);
        acc += rawPts[j].y * w;
        wSum += w;
      }
      return acc / wSum;
    });

    this.samples = [];
    let len = 0;
    for (let i = 0; i < rawPts.length; i++) {
      const prev = rawPts[Math.max(0, i - 1)];
      const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
      const cur = rawPts[i];
      if (i > 0) {
        len += Math.hypot(cur.x - prev.x, cur.z - prev.z);
      }
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const dLen = Math.hypot(dx, dz) || 1;
      const tx = dx / dLen;
      const tz = dz / dLen;
      this.samples.push({
        t: cur.t,
        x: cur.x,
        z: cur.z,
        y: smoothedY[i],
        tx,
        tz,
        nx: -tz,
        nz: tx,
      });
    }
    this.lengthMeters = Number(len.toFixed(2));
    this.rebuildDrifts();
    this.version += 1;
  }

  rebuildDrifts(): void {
    this.drifts = [];
    if (!this.config.enabled || this.samples.length < 2 || this.config.driftCount <= 0) {
      return;
    }
    const count = this.config.driftCount;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.8) / (count + 0.6);
      const s = this.sampleAt(t);
      const latOffset = ((i % 3) - 1) * this.config.roadWidth * 0.22;
      const radius = this.config.roadWidth * (0.42 + (i % 2) * 0.12);
      const initialMass = Number((this.config.driftHeight * radius * 2.2).toFixed(3));
      this.drifts.push({
        id: i + 1,
        t,
        x: s.x + s.nx * latOffset,
        z: s.z + s.nz * latOffset,
        y: s.y,
        radius,
        initialMass,
        mass: initialMass,
        cleared: false,
      });
    }
  }

  /** Updates drift elevations after terrain has been carved around the road. */
  syncElevations(heightSampler: (x: number, z: number) => number): void {
    for (const s of this.samples) {
      s.y = heightSampler(s.x, s.z);
    }
    for (const d of this.drifts) {
      d.y = heightSampler(d.x, d.z);
    }
    this.version += 1;
  }

  sampleAt(t: number): RoadSamplePoint {
    if (this.samples.length === 0) {
      return { t: 0, x: 0, z: 0, y: 0, tx: 1, tz: 0, nx: 0, nz: 1 };
    }
    const u = clampVal(t, 0, 1);
    const fIdx = u * (this.samples.length - 1);
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(this.samples.length - 1, i0 + 1);
    const alpha = fIdx - i0;
    const a = this.samples[i0];
    const b = this.samples[i1];
    const tx = a.tx + (b.tx - a.tx) * alpha;
    const tz = a.tz + (b.tz - a.tz) * alpha;
    const tl = Math.hypot(tx, tz) || 1;
    const ntx = tx / tl;
    const ntz = tz / tl;
    return {
      t: u,
      x: a.x + (b.x - a.x) * alpha,
      z: a.z + (b.z - a.z) * alpha,
      y: a.y + (b.y - a.y) * alpha,
      tx: ntx,
      tz: ntz,
      nx: -ntz,
      nz: ntx,
    };
  }

  sampleRoadCorridor(x: number, z: number): TerrainRoadSample | null {
    if (!this.config.enabled || this.samples.length === 0) return null;
    let bestD2 = Infinity;
    let bestIdx = 0;
    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    const best = this.samples[bestIdx];
    return {
      distance: Math.sqrt(bestD2),
      halfWidth: this.config.roadWidth * 0.5,
      shoulderWidth: this.config.shoulderWidth,
      elevation: best.y,
    };
  }

  /**
   * Interacts a moving plow blade at `(x, z)` with road snow drifts.
   * Returns clearing telemetry and physical snow resistance factor `[0..0.85]`.
   */
  plowDrifts(x: number, z: number, speed: number, bladeRadius = 0.75): DriftClearEvent[] {
    if (!this.config.enabled || speed < 0.08) return [];
    const events: DriftClearEvent[] = [];
    const hitScale = clampVal(speed * 0.18, 0.08, 0.65);

    for (const d of this.drifts) {
      if (d.cleared || d.mass <= 0) continue;
      const dist = Math.hypot(x - d.x, z - d.z);
      const reach = d.radius + bladeRadius;
      if (dist > reach) continue;

      const proximity = 1 - dist / reach;
      const clearedMass = Math.min(d.mass, d.initialMass * hitScale * (0.45 + 0.55 * proximity));
      if (clearedMass <= 0.001) continue;

      d.mass = Math.max(0, d.mass - clearedMass);
      const wasCleared = d.cleared;
      if (d.mass <= d.initialMass * 0.12) {
        d.mass = 0;
        d.cleared = true;
      }
      events.push({
        driftId: d.id,
        newlyCleared: !wasCleared && d.cleared,
        clearedMass,
        resistance: clampVal((d.mass / Math.max(0.05, d.initialMass)) * 0.55, 0.05, 0.65),
        x: d.x,
        y: d.y,
        z: d.z,
      });
    }
    if (events.length > 0) this.version += 1;
    return events;
  }

  resetDrifts(): void {
    for (const d of this.drifts) {
      d.mass = d.initialMass;
      d.cleared = false;
    }
    this.version += 1;
  }

  getRoadStats(): RoadStats {
    const total = this.drifts.length;
    const cleared = this.drifts.filter((d) => d.cleared).length;
    return {
      totalDrifts: total,
      clearedDrifts: cleared,
      clearedPercent: total > 0 ? Number(((cleared / total) * 100).toFixed(1)) : 100,
      lengthMeters: this.lengthMeters,
    };
  }

  serialize(): SerializedRoad {
    return {
      config: {
        ...this.config,
        controlPoints: this.config.controlPoints.map((p) => ({ ...p })),
      },
      ...(this.config.enabled
        ? { drifts: this.drifts.map((d) => ({ id: d.id, mass: Number(d.mass.toFixed(3)), cleared: d.cleared })) }
        : {}),
    };
  }

  restore(raw?: SerializedRoad, baseHeightAt?: (x: number, z: number) => number): void {
    if (!raw || !raw.config) {
      this.config = sanitizeRoadConfig(DEFAULT_ROAD_CONFIG);
      this.rebuild();
      return;
    }
    this.config = sanitizeRoadConfig(raw.config);
    this.rebuild(baseHeightAt);
    if (Array.isArray(raw.drifts)) {
      const byId = new Map(raw.drifts.map((d) => [d.id, d]));
      for (const d of this.drifts) {
        const saved = byId.get(d.id);
        if (saved) {
          d.mass = Math.max(0, Number(saved.mass) || 0);
          d.cleared = Boolean(saved.cleared);
        }
      }
      this.version += 1;
    }
  }
}
