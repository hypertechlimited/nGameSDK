/**
 * Render-Pass Abstraction & Distance-Based Terrain LOD Selector.
 * Lets engines toggle, reorder, and profile render passes independently of game logic
 * while reducing vertex cost on distant terrain chunks.
 */

export interface RenderPass {
  id: string;
  label: string;
  enabled: boolean;
  lastMs: number;
  execute: () => void;
}

export interface RenderPassSummary {
  id: string;
  label: string;
  enabled: boolean;
  lastMs: number;
}

export interface TerrainLodTier {
  level: 0 | 1 | 2;
  segments: number;
  label: string;
}

/** Selects terrain mesh resolution tier by distance from the active focal point. */
export function selectTerrainLod(distance: number): TerrainLodTier {
  if (distance <= 42) {
    return { level: 0, segments: 28, label: 'High' };
  }
  if (distance <= 78) {
    return { level: 1, segments: 18, label: 'Med' };
  }
  return { level: 2, segments: 10, label: 'Low' };
}

export class RenderPipeline {
  private readonly passes: RenderPass[] = [];

  register(id: string, label: string, execute: () => void, enabled = true): void {
    const existing = this.passes.find((p) => p.id === id);
    if (existing) {
      existing.label = label;
      existing.execute = execute;
      existing.enabled = enabled;
      return;
    }
    this.passes.push({ id, label, enabled, lastMs: 0, execute });
  }

  setEnabled(id: string, enabled: boolean): void {
    const p = this.passes.find((x) => x.id === id);
    if (p) p.enabled = enabled;
  }

  executeAll(): number {
    const nowFn = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();
    let total = 0;
    for (let i = 0; i < this.passes.length; i++) {
      const p = this.passes[i];
      if (!p.enabled) {
        p.lastMs = 0;
        continue;
      }
      const t0 = nowFn();
      p.execute();
      const dt = nowFn() - t0;
      p.lastMs = Number(dt.toFixed(2));
      total += dt;
    }
    return total;
  }

  summary(): RenderPassSummary[] {
    return this.passes.map((p) => ({
      id: p.id,
      label: p.label,
      enabled: p.enabled,
      lastMs: p.lastMs,
    }));
  }

  clear(): void {
    this.passes.length = 0;
  }
}
