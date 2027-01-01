/**
 * Typed Entity-Component-System (ECS) Registry with JSON Scene Serialization.
 * Powers the live Entity Inspector, World JSON export/import, and reusable game templates.
 */

export interface TransformComponent {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
}

export interface PhysicsComponent {
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  invMass: number;
  restitution: number;
}

export interface RenderComponent {
  kind: string;
  color: string;
  visible: boolean;
}

export interface EntityComponents {
  transform: TransformComponent;
  physics: PhysicsComponent;
  render: RenderComponent;
  label: string;
  meta: Record<string, string | number | boolean>;
}

export interface EntityRecord {
  id: number;
  name: string;
  tag: string;
  components: Partial<EntityComponents>;
}

export interface SerializedEcsScene {
  version: 1;
  engine: 'alpenplow-core';
  templateId: string;
  seed: number;
  exportedAt: string;
  entities: EntityRecord[];
}

export class EcsWorld {
  private nextId = 1;
  private readonly entities = new Map<number, EntityRecord>();
  private readonly componentStores: {
    [K in keyof EntityComponents]: Map<number, EntityComponents[K]>;
  } = {
    transform: new Map(),
    physics: new Map(),
    render: new Map(),
    label: new Map(),
    meta: new Map(),
  };

  get count(): number {
    return this.entities.size;
  }

  clear(): void {
    this.entities.clear();
    for (const store of Object.values(this.componentStores)) {
      store.clear();
    }
    this.nextId = 1;
  }

  createEntity(name: string, tag = 'entity', explicitId?: number): number {
    const id = explicitId !== undefined ? explicitId : this.nextId++;
    if (id >= this.nextId) this.nextId = id + 1;
    this.entities.set(id, { id, name, tag, components: {} });
    return id;
  }

  removeEntity(id: number): boolean {
    if (!this.entities.delete(id)) return false;
    for (const store of Object.values(this.componentStores)) {
      store.delete(id);
    }
    return true;
  }

  setComponent<K extends keyof EntityComponents>(
    id: number,
    key: K,
    value: EntityComponents[K]
  ): void {
    const rec = this.entities.get(id);
    if (!rec) return;
    this.componentStores[key].set(id, value);
    rec.components[key] = value;
  }

  getComponent<K extends keyof EntityComponents>(
    id: number,
    key: K
  ): EntityComponents[K] | undefined {
    return this.componentStores[key].get(id);
  }

  getEntity(id: number): EntityRecord | undefined {
    return this.entities.get(id);
  }

  listAll(tagFilter?: string): EntityRecord[] {
    const out: EntityRecord[] = [];
    for (const rec of this.entities.values()) {
      if (tagFilter && tagFilter !== 'all' && rec.tag !== tagFilter) continue;
      out.push(rec);
    }
    return out;
  }

  query<K extends keyof EntityComponents>(...keys: K[]): number[] {
    if (keys.length === 0) return Array.from(this.entities.keys());
    const primary = this.componentStores[keys[0]];
    const out: number[] = [];
    for (const id of primary.keys()) {
      let ok = true;
      for (let i = 1; i < keys.length; i++) {
        if (!this.componentStores[keys[i]].has(id)) {
          ok = false;
          break;
        }
      }
      if (ok) out.push(id);
    }
    return out;
  }

  exportScene(templateId: string, seed: number): SerializedEcsScene {
    const entities: EntityRecord[] = [];
    for (const rec of this.entities.values()) {
      entities.push({
        id: rec.id,
        name: rec.name,
        tag: rec.tag,
        components: {
          ...(rec.components.transform ? { transform: { ...rec.components.transform } } : {}),
          ...(rec.components.physics ? { physics: { ...rec.components.physics } } : {}),
          ...(rec.components.render ? { render: { ...rec.components.render } } : {}),
          ...(rec.components.label !== undefined ? { label: rec.components.label } : {}),
          ...(rec.components.meta ? { meta: { ...rec.components.meta } } : {}),
        },
      });
    }
    return {
      version: 1,
      engine: 'alpenplow-core',
      templateId,
      seed,
      exportedAt: new Date().toISOString(),
      entities,
    };
  }

  importScene(raw: unknown): { ok: true; scene: SerializedEcsScene } | { ok: false; error: string } {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: 'Scene JSON must be an object' };
    }
    const obj = raw as Partial<SerializedEcsScene>;
    if (obj.version !== 1 || !Array.isArray(obj.entities)) {
      return { ok: false, error: 'Invalid scene schema (expected version: 1 and entities[])' };
    }

    this.clear();
    for (const e of obj.entities) {
      if (!e || typeof e.name !== 'string' || typeof e.id !== 'number') continue;
      const id = this.createEntity(e.name, typeof e.tag === 'string' ? e.tag : 'entity', e.id);
      if (e.components?.transform && typeof e.components.transform.x === 'number') {
        const t = e.components.transform;
        this.setComponent(id, 'transform', {
          x: Number.isFinite(t.x) ? t.x : 0,
          y: Number.isFinite(t.y) ? t.y : 0,
          z: Number.isFinite(t.z) ? t.z : 0,
          rotY: Number.isFinite(t.rotY) ? t.rotY : 0,
          scale: Number.isFinite(t.scale) && t.scale > 0 ? t.scale : 1,
        });
      }
      if (e.components?.physics && typeof e.components.physics.radius === 'number') {
        const p = e.components.physics;
        this.setComponent(id, 'physics', {
          vx: Number.isFinite(p.vx) ? p.vx : 0,
          vy: Number.isFinite(p.vy) ? p.vy : 0,
          vz: Number.isFinite(p.vz) ? p.vz : 0,
          radius: Math.max(0.1, Number.isFinite(p.radius) ? p.radius : 1),
          invMass: Math.max(0, Number.isFinite(p.invMass) ? p.invMass : 1),
          restitution: Math.max(0, Math.min(1, Number.isFinite(p.restitution) ? p.restitution : 0.6)),
        });
      }
      if (e.components?.render && typeof e.components.render.kind === 'string') {
        this.setComponent(id, 'render', {
          kind: e.components.render.kind,
          color: typeof e.components.render.color === 'string' ? e.components.render.color : '#e88d2a',
          visible: e.components.render.visible !== false,
        });
      }
      if (typeof e.components?.label === 'string') {
        this.setComponent(id, 'label', e.components.label);
      }
      if (e.components?.meta && typeof e.components.meta === 'object') {
        this.setComponent(id, 'meta', { ...e.components.meta });
      }
    }

    return {
      ok: true,
      scene: this.exportScene(
        typeof obj.templateId === 'string' ? obj.templateId : 'alpenplow',
        typeof obj.seed === 'number' ? obj.seed : 1042
      ),
    };
  }
}
