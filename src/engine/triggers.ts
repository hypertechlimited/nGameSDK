/**
 * Deterministic Trigger Volumes, Sensor Zones & 2D Raycast Utility (AlpenCore Engine).
 * Fires enter/stay/exit events strictly inside fixed simulation ticks.
 */

export type TriggerAction = 'impulse_up' | 'emit_burst' | 'log_only';

export interface TriggerZone {
  id: number;
  label: string;
  x: number;
  y: number;
  radius: number;
  action: TriggerAction;
  enabled: boolean;
  fireCount: number;
}

export interface TriggerHitEvent {
  tick: number;
  zoneId: number;
  zoneLabel: string;
  entityId: number;
  phase: 'enter' | 'exit';
  action: TriggerAction;
}

export interface TriggerBodyLike {
  id: number;
  x: number;
  y: number;
  radius: number;
  isStatic?: boolean;
}

export interface RaycastHit2D {
  entityId: number;
  distance: number;
  hitX: number;
  hitY: number;
}

export class TriggerSystem {
  private readonly zones = new Map<number, TriggerZone>();
  private readonly inside = new Map<number, Set<number>>();
  private nextId = 1;

  clear(): void {
    this.zones.clear();
    this.inside.clear();
    this.nextId = 1;
  }

  add(opts: {
    label?: string;
    x: number;
    y: number;
    radius?: number;
    action?: TriggerAction;
  }): TriggerZone {
    const id = this.nextId++;
    const zone: TriggerZone = {
      id,
      label: opts.label?.trim() || `SensorZone${id}`,
      x: Number.isFinite(opts.x) ? opts.x : 0,
      y: Number.isFinite(opts.y) ? opts.y : 1.0,
      radius: Math.max(0.35, Math.min(3.5, Number.isFinite(opts.radius) ? opts.radius! : 1.0)),
      action: opts.action ?? 'impulse_up',
      enabled: true,
      fireCount: 0,
    };
    this.zones.set(id, zone);
    this.inside.set(id, new Set());
    return zone;
  }

  remove(zoneId: number): boolean {
    this.inside.delete(zoneId);
    return this.zones.delete(zoneId);
  }

  setEnabled(zoneId: number, enabled: boolean): void {
    const z = this.zones.get(zoneId);
    if (z) z.enabled = enabled;
  }

  list(): TriggerZone[] {
    return Array.from(this.zones.values()).sort((a, b) => a.id - b.id);
  }

  step(
    tick: number,
    bodies: Iterable<TriggerBodyLike>,
    worldPositions: Map<number, { x: number; y: number }>
  ): TriggerHitEvent[] {
    const events: TriggerHitEvent[] = [];
    const sortedZones = this.list();
    const bodyList = Array.from(bodies).sort((a, b) => a.id - b.id);

    for (let zi = 0; zi < sortedZones.length; zi++) {
      const z = sortedZones[zi];
      if (!z.enabled) continue;
      let prevSet = this.inside.get(z.id);
      if (!prevSet) {
        prevSet = new Set();
        this.inside.set(z.id, prevSet);
      }

      const currentSet = new Set<number>();
      for (let bi = 0; bi < bodyList.length; bi++) {
        const b = bodyList[bi];
        if (b.isStatic) continue;
        const pos = worldPositions.get(b.id) ?? { x: b.x, y: b.y };
        const d = Math.hypot(pos.x - z.x, pos.y - z.y);
        if (d <= z.radius + b.radius) {
          currentSet.add(b.id);
          if (!prevSet.has(b.id)) {
            z.fireCount += 1;
            events.push({
              tick,
              zoneId: z.id,
              zoneLabel: z.label,
              entityId: b.id,
              phase: 'enter',
              action: z.action,
            });
          }
        }
      }

      for (const oldId of prevSet) {
        if (!currentSet.has(oldId)) {
          events.push({
            tick,
            zoneId: z.id,
            zoneLabel: z.label,
            entityId: oldId,
            phase: 'exit',
            action: z.action,
          });
        }
      }

      this.inside.set(z.id, currentSet);
    }

    return events;
  }

  serialize(): TriggerZone[] {
    return this.list().map((z) => ({ ...z }));
  }

  restore(records: TriggerZone[]): void {
    this.clear();
    let maxId = 0;
    for (const r of records) {
      if (!r) continue;
      const id = typeof r.id === 'number' && r.id > 0 ? r.id : this.nextId++;
      maxId = Math.max(maxId, id);
      this.zones.set(id, {
        id,
        label: r.label || `SensorZone${id}`,
        x: Number.isFinite(r.x) ? r.x : 0,
        y: Number.isFinite(r.y) ? r.y : 1.0,
        radius: Math.max(0.35, Math.min(3.5, Number.isFinite(r.radius) ? r.radius : 1.0)),
        action: r.action === 'emit_burst' || r.action === 'log_only' ? r.action : 'impulse_up',
        enabled: r.enabled !== false,
        fireCount: Math.max(0, Math.round(r.fireCount ?? 0)),
      });
      this.inside.set(id, new Set());
    }
    this.nextId = maxId + 1;
  }
}

/** Deterministic 2D circle raycast returning the closest entity hit along a ray. */
export function raycastBodies2D(
  ox: number,
  oy: number,
  dirX: number,
  dirY: number,
  maxDist: number,
  bodies: Iterable<TriggerBodyLike>,
  worldPositions?: Map<number, { x: number; y: number }>
): RaycastHit2D | null {
  const len = Math.hypot(dirX, dirY);
  if (len < 1e-6) return null;
  const dx = dirX / len;
  const dy = dirY / len;

  let best: RaycastHit2D | null = null;
  for (const b of bodies) {
    const p = worldPositions?.get(b.id) ?? { x: b.x, y: b.y };
    const fx = ox - p.x;
    const fy = oy - p.y;
    const proj = fx * dx + fy * dy;
    const c = fx * fx + fy * fy - b.radius * b.radius;
    const disc = proj * proj - c;
    if (disc < 0) continue;
    const t = -proj - Math.sqrt(disc);
    if (t >= 0 && t <= maxDist && (!best || t < best.distance)) {
      best = {
        entityId: b.id,
        distance: Number(t.toFixed(4)),
        hitX: Number((ox + dx * t).toFixed(4)),
        hitY: Number((oy + dy * t).toFixed(4)),
      };
    }
  }
  return best;
}
