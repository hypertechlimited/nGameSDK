/**
 * Hierarchical Scene Graph (AlpenCore Engine).
 * Supports parent/child entity relationships with cycle prevention,
 * deterministic topological traversal order, and world-space transform resolution.
 */
import type { EcsWorld, TransformComponent } from './ecs';

export interface SceneNodeLink {
  id: number;
  parentId: number | null;
  children: number[];
}

export class SceneGraph {
  private readonly parents = new Map<number, number | null>();
  private readonly children = new Map<number, number[]>();

  clear(): void {
    this.parents.clear();
    this.children.clear();
  }

  ensureNode(id: number): void {
    if (!this.parents.has(id)) {
      this.parents.set(id, null);
    }
    if (!this.children.has(id)) {
      this.children.set(id, []);
    }
  }

  removeNode(id: number): void {
    const parentId = this.parents.get(id);
    if (parentId !== undefined && parentId !== null) {
      const siblings = this.children.get(parentId);
      if (siblings) {
        const idx = siblings.indexOf(id);
        if (idx >= 0) siblings.splice(idx, 1);
      }
    }
    // Re-parent orphaned children cleanly to root
    const kids = this.children.get(id);
    if (kids) {
      for (const kidId of kids) {
        this.parents.set(kidId, null);
      }
    }
    this.parents.delete(id);
    this.children.delete(id);
  }

  getParent(id: number): number | null {
    return this.parents.get(id) ?? null;
  }

  getChildren(id: number): readonly number[] {
    return this.children.get(id) ?? [];
  }

  /** Checks whether setting `childId.parent = candidateParentId` would create a cycle. */
  wouldCreateCycle(childId: number, candidateParentId: number | null): boolean {
    if (candidateParentId === null) return false;
    if (childId === candidateParentId) return true;
    let cursor: number | null = candidateParentId;
    let guard = 0;
    while (cursor !== null && guard < 1024) {
      if (cursor === childId) return true;
      cursor = this.parents.get(cursor) ?? null;
      guard += 1;
    }
    return false;
  }

  setParent(childId: number, parentId: number | null): { ok: true } | { ok: false; error: string } {
    this.ensureNode(childId);
    if (parentId !== null) {
      this.ensureNode(parentId);
      if (this.wouldCreateCycle(childId, parentId)) {
        return { ok: false, error: `Cannot parent entity #${childId} under #${parentId} (cycle detected).` };
      }
    }

    const oldParent = this.parents.get(childId) ?? null;
    if (oldParent === parentId) return { ok: true };

    if (oldParent !== null) {
      const prevList = this.children.get(oldParent);
      if (prevList) {
        const idx = prevList.indexOf(childId);
        if (idx >= 0) prevList.splice(idx, 1);
      }
    }

    this.parents.set(childId, parentId);
    if (parentId !== null) {
      const nextList = this.children.get(parentId)!;
      if (!nextList.includes(childId)) {
        nextList.push(childId);
        nextList.sort((a, b) => a - b); // deterministic sibling ordering
      }
    }
    return { ok: true };
  }

  getRoots(): number[] {
    const out: number[] = [];
    for (const [id, parentId] of this.parents.entries()) {
      if (parentId === null) out.push(id);
    }
    out.sort((a, b) => a - b);
    return out;
  }

  /** Returns all nodes in deterministic parent-before-child order with nesting depth. */
  flatten(): Array<{ id: number; parentId: number | null; depth: number }> {
    const out: Array<{ id: number; parentId: number | null; depth: number }> = [];
    const visit = (id: number, parentId: number | null, depth: number) => {
      out.push({ id, parentId, depth });
      const kids = this.children.get(id);
      if (!kids) return;
      for (let i = 0; i < kids.length; i++) {
        visit(kids[i], id, depth + 1);
      }
    };
    const roots = this.getRoots();
    for (let i = 0; i < roots.length; i++) {
      visit(roots[i], null, 0);
    }
    return out;
  }

  /** Resolves world-space TransformComponent by composing parent transforms recursively. */
  computeWorldTransform(ecs: EcsWorld, id: number): TransformComponent {
    const chain: TransformComponent[] = [];
    let cursor: number | null = id;
    let guard = 0;
    while (cursor !== null && guard < 128) {
      const t = ecs.getComponent(cursor, 'transform');
      if (t) chain.push(t);
      cursor = this.parents.get(cursor) ?? null;
      guard += 1;
    }

    let wx = 0;
    let wy = 0;
    let wz = 0;
    let wRotY = 0;
    let wScale = 1;

    for (let i = chain.length - 1; i >= 0; i--) {
      const local = chain[i];
      const cos = Math.cos(wRotY);
      const sin = Math.sin(wRotY);
      const lx = local.x * wScale;
      const lz = local.z * wScale;
      wx += lx * cos - lz * sin;
      wy += local.y * wScale;
      wz += lx * sin + lz * cos;
      wRotY += local.rotY;
      wScale *= local.scale;
    }

    return { x: wx, y: wy, z: wz, rotY: wRotY, scale: wScale };
  }

  serialize(): Array<{ id: number; parentId: number | null }> {
    const out: Array<{ id: number; parentId: number | null }> = [];
    for (const [id, parentId] of this.parents.entries()) {
      out.push({ id, parentId });
    }
    out.sort((a, b) => a.id - b.id);
    return out;
  }

  restore(links: Array<{ id: number; parentId: number | null }>): void {
    this.clear();
    for (const link of links) {
      this.ensureNode(link.id);
    }
    for (const link of links) {
      if (link.parentId !== null) {
        this.setParent(link.id, link.parentId);
      }
    }
  }
}
