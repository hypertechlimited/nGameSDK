/**
 * AlpenCore Optional 3D Rigid-Body Physics Backend powered by Rapier3D WASM.
 *
 * Keeps the default fast deterministic 2D SpatialHash kernel untouched, while
 * letting authors switch seamlessly into full 3D rigid-body physics (real 3D
 * inertia tensors, quaternions, resting contact solver, box/sphere/capsule colliders,
 * and collision event draining for parity with the 2D rule/script/foley pipeline).
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import type { EngineBodyData } from './engineRuntime';
import { getMaterial } from './materials';

export type PhysicsBackendMode = '2d' | 'rapier3d';

export interface Pose3D {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

export interface RapierCollisionHit {
  aId: number;
  bId: number;
  impactSpeed: number;
}

type RapierModule = typeof RAPIER_NS;

let cachedRapier: RapierModule | null = null;
let initPromise: Promise<RapierModule> | null = null;

export async function loadRapier(): Promise<RapierModule> {
  if (cachedRapier) return cachedRapier;
  if (!initPromise) {
    initPromise = (async () => {
      const mod = await import('@dimforge/rapier3d-compat');
      const RAPIER = mod.default ?? mod;
      if (typeof RAPIER.init === 'function') {
        await RAPIER.init();
      }
      cachedRapier = RAPIER;
      return RAPIER;
    })();
  }
  return initPromise;
}

export class RapierPhysicsBackend {
  private RAPIER: RapierModule | null = null;
  private world: RAPIER_NS.World | null = null;
  private eventQueue: RAPIER_NS.EventQueue | null = null;
  private bodies = new Map<number, RAPIER_NS.RigidBody>();
  private colliderToEntity = new Map<number, number>();
  private entityToCollider = new Map<number, number>();
  private poses = new Map<number, Pose3D>();
  private initialized = false;
  lastStepMs = 0;

  get ready(): boolean {
    return this.initialized && this.world !== null;
  }

  get bodyCount(): number {
    return this.bodies.size;
  }

  async init(
    gravity: number,
    entities: Iterable<EngineBodyData>,
    bounds: { minX: number; maxX: number; minY: number; maxY: number }
  ): Promise<void> {
    const R = await loadRapier();
    this.RAPIER = R;
    this.dispose();
    this.world = new R.World({ x: 0, y: -Math.abs(gravity), z: 0 });
    this.eventQueue = new R.EventQueue(true);
    this.initialized = true;

    const addWall = (px: number, py: number, pz: number, hx: number, hy: number, hz: number) => {
      if (!this.world || !this.RAPIER) return;
      const body = this.world.createRigidBody(
        this.RAPIER.RigidBodyDesc.fixed().setTranslation(px, py, pz)
      );
      this.world.createCollider(
        this.RAPIER.ColliderDesc.cuboid(hx, hy, hz).setRestitution(0.45).setFriction(0.65),
        body
      );
    };

    const width = Math.max(4, bounds.maxX - bounds.minX);
    const height = Math.max(4, bounds.maxY - bounds.minY);
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    addWall(cx, bounds.minY - 0.5, 0, width * 0.65, 0.5, 6.0); // Floor
    addWall(bounds.minX - 0.5, bounds.minY + height * 0.5, 0, 0.5, height * 0.6, 6.0); // Left wall
    addWall(bounds.maxX + 0.5, bounds.minY + height * 0.5, 0, 0.5, height * 0.6, 6.0); // Right wall
    addWall(cx, bounds.minY + height * 0.5, -5.8, width * 0.65, height * 0.6, 0.3); // Back glass
    addWall(cx, bounds.minY + height * 0.5, 5.8, width * 0.65, height * 0.6, 0.3); // Front glass

    for (const b of entities) {
      this.syncEntity(b);
    }
  }

  setGravity(gravity: number): void {
    if (this.world) {
      this.world.gravity = { x: 0, y: -Math.abs(gravity), z: 0 };
    }
  }

  syncEntity(b: EngineBodyData): void {
    if (!this.world || !this.RAPIER) return;
    const existing = this.bodies.get(b.id);
    if (existing) {
      const oldColHandle = this.entityToCollider.get(b.id);
      if (oldColHandle !== undefined) {
        this.colliderToEntity.delete(oldColHandle);
        this.entityToCollider.delete(b.id);
      }
      this.world.removeRigidBody(existing);
      this.bodies.delete(b.id);
    }

    const mat = getMaterial(b.materialId);
    const desc = b.isStatic
      ? this.RAPIER.RigidBodyDesc.fixed()
      : this.RAPIER.RigidBodyDesc.dynamic();
    desc.setTranslation(b.x, b.y, b.z ?? 0);
    if (!b.isStatic) {
      desc.setLinvel(b.vx ?? 0, b.vy ?? 0, b.vz ?? 0);
      desc.setLinearDamping(Math.min(1.5, mat.linearDrag * 0.5));
      desc.setAngularDamping(0.35);
    }
    const rb = this.world.createRigidBody(desc);

    let cDesc: RAPIER_NS.ColliderDesc;
    if (b.shape === 'box') {
      const h = b.radius * 0.875;
      cDesc = this.RAPIER.ColliderDesc.cuboid(h, h, h);
    } else if (b.shape === 'capsule') {
      cDesc = this.RAPIER.ColliderDesc.capsule(b.radius * 0.38, b.radius * 0.72);
    } else {
      cDesc = this.RAPIER.ColliderDesc.ball(b.radius);
    }
    cDesc
      .setRestitution(mat.restitution)
      .setFriction(mat.friction)
      .setDensity(Math.max(0.2, mat.density))
      .setActiveEvents(this.RAPIER.ActiveEvents.COLLISION_EVENTS);

    const collider = this.world.createCollider(cDesc, rb);
    this.bodies.set(b.id, rb);
    this.colliderToEntity.set(collider.handle, b.id);
    this.entityToCollider.set(b.id, collider.handle);

    const t = rb.translation();
    const r = rb.rotation();
    this.poses.set(b.id, { x: t.x, y: t.y, z: t.z, qx: r.x, qy: r.y, qz: r.z, qw: r.w });
  }

  removeEntity(id: number): void {
    const rb = this.bodies.get(id);
    if (rb && this.world) {
      this.world.removeRigidBody(rb);
    }
    const colHandle = this.entityToCollider.get(id);
    if (colHandle !== undefined) {
      this.colliderToEntity.delete(colHandle);
      this.entityToCollider.delete(id);
    }
    this.bodies.delete(id);
    this.poses.delete(id);
  }

  applyImpulse(id: number, ix: number, iy: number, iz = 0): void {
    const rb = this.bodies.get(id);
    if (!rb || rb.isFixed()) return;
    const mass = Math.max(0.2, rb.mass());
    rb.applyImpulse({ x: ix * mass, y: iy * mass, z: iz * mass }, true);
  }

  pushVelocitiesToBodies(entities: Map<number, EngineBodyData>): void {
    for (const [id, rb] of this.bodies.entries()) {
      const b = entities.get(id);
      if (!b || b.isStatic || rb.isFixed()) continue;
      rb.setLinvel({ x: b.vx ?? 0, y: b.vy ?? 0, z: b.vz ?? 0 }, true);
    }
  }

  getPose(id: number): Pose3D | null {
    return this.poses.get(id) ?? null;
  }

  step(
    dt: number,
    entities: Map<number, EngineBodyData>,
    getParentId: (id: number) => number | null
  ): RapierCollisionHit[] {
    const hits: RapierCollisionHit[] = [];
    if (!this.world) return hits;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.world.timestep = Math.max(1 / 240, Math.min(0.05, dt));
    if (this.eventQueue) {
      this.world.step(this.eventQueue);
      this.eventQueue.drainCollisionEvents((h1, h2, started) => {
        if (!started) return;
        const aId = this.colliderToEntity.get(h1);
        const bId = this.colliderToEntity.get(h2);
        if (aId === undefined || bId === undefined || aId === bId) return;
        const a = entities.get(aId);
        const b = entities.get(bId);
        if (!a || !b) return;
        const dvx = (a.vx ?? 0) - (b.vx ?? 0);
        const dvy = (a.vy ?? 0) - (b.vy ?? 0);
        const dvz = (a.vz ?? 0) - (b.vz ?? 0);
        const impactSpeed = Math.max(1.0, Math.hypot(dvx, dvy, dvz));
        hits.push({ aId, bId, impactSpeed });
      });
    } else {
      this.world.step();
    }

    for (const [id, rb] of this.bodies.entries()) {
      const b = entities.get(id);
      if (!b || getParentId(id) !== null) continue;
      if (b.isStatic) continue;

      const t = rb.translation();
      const r = rb.rotation();
      const v = rb.linvel();
      const av = rb.angvel();

      b.x = t.x;
      b.y = t.y;
      b.z = t.z;
      b.vx = v.x;
      b.vy = v.y;
      b.vz = v.z;
      b.angularVel = av.z;
      b.angle = Math.atan2(2 * (r.w * r.z + r.x * r.y), 1 - 2 * (r.y * r.y + r.z * r.z));
      this.poses.set(id, { x: t.x, y: t.y, z: t.z, qx: r.x, qy: r.y, qz: r.z, qw: r.w });
    }

    this.lastStepMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return hits;
  }

  dispose(): void {
    if (this.eventQueue) {
      this.eventQueue.free();
      this.eventQueue = null;
    }
    if (this.world) {
      this.world.free();
      this.world = null;
    }
    this.bodies.clear();
    this.colliderToEntity.clear();
    this.entityToCollider.clear();
    this.poses.clear();
    this.initialized = false;
  }
}
