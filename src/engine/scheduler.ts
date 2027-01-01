/**
 * Deterministic Topological System Scheduler (AlpenCore Engine).
 * Runs engine subsystems in strict phase order (input -> logic -> physics -> kinematics -> sync)
 * with dependency sorting, cycle rejection, live enable/disable toggles, and per-system timing.
 */

export type SystemPhase = 'input' | 'logic' | 'physics' | 'kinematics' | 'audio' | 'sync';

const PHASE_ORDER: Record<SystemPhase, number> = {
  input: 0,
  logic: 1,
  physics: 2,
  kinematics: 3,
  audio: 4,
  sync: 5,
};

export interface SystemDescriptor<TContext> {
  id: string;
  label: string;
  phase: SystemPhase;
  after?: string[];
  enabled?: boolean;
  execute: (ctx: TContext, dt: number) => void;
}

export interface SystemRuntimeSummary {
  id: string;
  label: string;
  phase: SystemPhase;
  enabled: boolean;
  lastMs: number;
  avgMs: number;
  runCount: number;
}

interface InternalSystem<TContext> {
  id: string;
  label: string;
  phase: SystemPhase;
  after: string[];
  enabled: boolean;
  lastMs: number;
  avgMs: number;
  runCount: number;
  execute: (ctx: TContext, dt: number) => void;
}

export class SystemScheduler<TContext> {
  private readonly systems = new Map<string, InternalSystem<TContext>>();
  private sortedIds: string[] = [];

  register(desc: SystemDescriptor<TContext>): { ok: true } | { ok: false; error: string } {
    this.systems.set(desc.id, {
      id: desc.id,
      label: desc.label,
      phase: desc.phase,
      after: desc.after ? [...desc.after] : [],
      enabled: desc.enabled !== false,
      lastMs: 0,
      avgMs: 0,
      runCount: 0,
      execute: desc.execute,
    });
    const res = this.rebuildOrder();
    if (!res.ok) {
      this.systems.delete(desc.id);
      this.rebuildOrder();
      return res;
    }
    return { ok: true };
  }

  setEnabled(id: string, enabled: boolean): void {
    const sys = this.systems.get(id);
    if (sys) sys.enabled = enabled;
  }

  getOrder(): string[] {
    return [...this.sortedIds];
  }

  private rebuildOrder(): { ok: true } | { ok: false; error: string } {
    const items = Array.from(this.systems.values()).sort((a, b) => {
      const pd = PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase];
      if (pd !== 0) return pd;
      return a.id.localeCompare(b.id);
    });

    const visiting = new Set<string>();
    const visited = new Set<string>();
    const result: string[] = [];

    const visit = (id: string): string | null => {
      if (visited.has(id)) return null;
      if (visiting.has(id)) return `Cyclic system dependency detected involving "${id}".`;
      visiting.add(id);
      const sys = this.systems.get(id);
      if (sys) {
        for (const dep of sys.after) {
          if (this.systems.has(dep)) {
            const err = visit(dep);
            if (err) return err;
          }
        }
      }
      visiting.delete(id);
      visited.add(id);
      result.push(id);
      return null;
    };

    for (const item of items) {
      const err = visit(item.id);
      if (err) return { ok: false, error: err };
    }

    this.sortedIds = result;
    return { ok: true };
  }

  step(ctx: TContext, dt: number): number {
    const nowFn = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();
    let totalMs = 0;

    for (let i = 0; i < this.sortedIds.length; i++) {
      const sys = this.systems.get(this.sortedIds[i]);
      if (!sys || !sys.enabled) {
        if (sys) sys.lastMs = 0;
        continue;
      }
      const t0 = nowFn();
      sys.execute(ctx, dt);
      const elapsed = nowFn() - t0;
      sys.lastMs = Number(elapsed.toFixed(3));
      sys.runCount += 1;
      sys.avgMs = Number((sys.avgMs === 0 ? elapsed : sys.avgMs * 0.85 + elapsed * 0.15).toFixed(3));
      totalMs += elapsed;
    }

    return totalMs;
  }

  summary(): SystemRuntimeSummary[] {
    return this.sortedIds
      .map((id) => this.systems.get(id)!)
      .filter(Boolean)
      .map((s) => ({
        id: s.id,
        label: s.label,
        phase: s.phase,
        enabled: s.enabled,
        lastMs: s.lastMs,
        avgMs: s.avgMs,
        runCount: s.runCount,
      }));
  }

  clear(): void {
    this.systems.clear();
    this.sortedIds = [];
  }
}
