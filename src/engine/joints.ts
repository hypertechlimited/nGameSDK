/**
 * Deterministic Physics Constraint & Joint Solver (AlpenCore Engine).
 * Supports damped spring links and rigid distance constraints between entities
 * with canonical sorted solve order for reproducible physics.
 */

export type JointKind = 'spring' | 'distance';

export interface JointBodyLike {
  id: number;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  invMass?: number;
  isStatic?: boolean;
}

export interface JointRecord {
  id: number;
  aId: number;
  bId: number;
  kind: JointKind;
  restLength: number;
  stiffness: number; // spring k or distance relaxation factor (0..1)
  damping: number;
}

export interface AddJointOptions {
  aId: number;
  bId: number;
  kind?: JointKind;
  restLength: number;
  stiffness?: number;
  damping?: number;
}

export class JointSolver {
  private readonly joints = new Map<number, JointRecord>();
  private nextId = 1;

  clear(): void {
    this.joints.clear();
    this.nextId = 1;
  }

  add(opts: AddJointOptions): { ok: true; joint: JointRecord } | { ok: false; error: string } {
    if (opts.aId === opts.bId) {
      return { ok: false, error: 'Cannot connect an entity to itself with a joint.' };
    }
    const restLength = Number.isFinite(opts.restLength) ? Math.max(0.25, Math.min(12, opts.restLength)) : 2.0;
    const kind: JointKind = opts.kind === 'distance' ? 'distance' : 'spring';
    const stiffness =
      opts.stiffness !== undefined && Number.isFinite(opts.stiffness)
        ? Math.max(0.05, Math.min(kind === 'distance' ? 1 : 60, opts.stiffness))
        : kind === 'distance'
        ? 0.82
        : 18;
    const damping =
      opts.damping !== undefined && Number.isFinite(opts.damping)
        ? Math.max(0, Math.min(12, opts.damping))
        : kind === 'distance'
        ? 0.15
        : 2.2;

    const joint: JointRecord = {
      id: this.nextId++,
      aId: Math.min(opts.aId, opts.bId),
      bId: Math.max(opts.aId, opts.bId),
      kind,
      restLength,
      stiffness,
      damping,
    };
    this.joints.set(joint.id, joint);
    return { ok: true, joint };
  }

  remove(jointId: number): boolean {
    return this.joints.delete(jointId);
  }

  removeForEntity(entityId: number): void {
    for (const [id, j] of this.joints.entries()) {
      if (j.aId === entityId || j.bId === entityId) {
        this.joints.delete(id);
      }
    }
  }

  list(): JointRecord[] {
    return Array.from(this.joints.values()).sort((a, b) => a.id - b.id);
  }

  solve(bodies: Map<number, JointBodyLike>, dt: number): number {
    const sorted = this.list();
    let solved = 0;

    for (let i = 0; i < sorted.length; i++) {
      const j = sorted[i];
      const a = bodies.get(j.aId);
      const b = bodies.get(j.bId);
      if (!a || !b) continue;

      const invA = a.isStatic ? 0 : Math.max(0, a.invMass ?? 1);
      const invB = b.isStatic ? 0 : Math.max(0, b.invMass ?? 1);
      const invSum = invA + invB;
      if (invSum <= 0) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1e-5) continue;

      const nx = dx / dist;
      const ny = dy / dist;
      const diff = dist - j.restLength;

      if (j.kind === 'spring') {
        const relVx = (b.vx ?? 0) - (a.vx ?? 0);
        const relVy = (b.vy ?? 0) - (a.vy ?? 0);
        const relAlongNormal = relVx * nx + relVy * ny;
        const forceMag = diff * j.stiffness + relAlongNormal * j.damping;
        const impulse = forceMag * dt;

        if (invA > 0) {
          a.vx = (a.vx ?? 0) + nx * impulse * (invA / invSum);
          a.vy = (a.vy ?? 0) + ny * impulse * (invA / invSum);
        }
        if (invB > 0) {
          b.vx = (b.vx ?? 0) - nx * impulse * (invB / invSum);
          b.vy = (b.vy ?? 0) - ny * impulse * (invB / invSum);
        }
      } else {
        // Position + velocity relaxation for rigid distance links
        const corr = diff * j.stiffness;
        if (invA > 0) {
          a.x += nx * corr * (invA / invSum);
          a.y += ny * corr * (invA / invSum);
        }
        if (invB > 0) {
          b.x -= nx * corr * (invB / invSum);
          b.y -= ny * corr * (invB / invSum);
        }
        const relVx = (b.vx ?? 0) - (a.vx ?? 0);
        const relVy = (b.vy ?? 0) - (a.vy ?? 0);
        const velAlong = relVx * nx + relVy * ny;
        const dampImp = velAlong * Math.min(0.95, 0.25 + j.damping * 0.2);
        if (invA > 0) {
          a.vx = (a.vx ?? 0) + nx * dampImp * (invA / invSum);
          a.vy = (a.vy ?? 0) + ny * dampImp * (invA / invSum);
        }
        if (invB > 0) {
          b.vx = (b.vx ?? 0) - nx * dampImp * (invB / invSum);
          b.vy = (b.vy ?? 0) - ny * dampImp * (invB / invSum);
        }
      }

      solved += 1;
    }

    return solved;
  }

  serialize(): JointRecord[] {
    return this.list().map((j) => ({ ...j }));
  }

  restore(records: JointRecord[]): void {
    this.clear();
    let maxId = 0;
    for (const r of records) {
      if (!r || typeof r.aId !== 'number' || typeof r.bId !== 'number' || r.aId === r.bId) continue;
      const id = typeof r.id === 'number' && r.id > 0 ? r.id : this.nextId++;
      maxId = Math.max(maxId, id);
      this.joints.set(id, {
        id,
        aId: Math.min(r.aId, r.bId),
        bId: Math.max(r.aId, r.bId),
        kind: r.kind === 'distance' ? 'distance' : 'spring',
        restLength: Math.max(0.25, Math.min(12, Number(r.restLength) || 2.0)),
        stiffness: Number.isFinite(r.stiffness) ? r.stiffness : 16,
        damping: Number.isFinite(r.damping) ? r.damping : 2.0,
      });
    }
    this.nextId = maxId + 1;
  }
}
