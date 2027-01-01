/**
 * Visual When-Then Rule Engine & Goal System (AlpenCore Engine).
 * Evaluates declarative gameplay rules strictly inside fixed simulation ticks
 * so authoring games, scoring, timers, and win/lose states stays deterministic.
 */
import type { PhysicalMaterialId } from './materials';

export type RuleEventKind =
  | 'trigger_enter'
  | 'collision_heavy'
  | 'key_space'
  | 'tick_interval';

export type RuleActionKind =
  | 'score_add'
  | 'impulse_up'
  | 'emit_burst'
  | 'swap_material'
  | 'win_game'
  | 'lose_game'
  | 'next_level';

export interface GameRule {
  id: number;
  name: string;
  enabled: boolean;
  when: RuleEventKind;
  /** Optional filter: trigger zone ID (for trigger_enter) or entity ID (0 = any). */
  filterId: number;
  /** Interval in ticks when `when === 'tick_interval'`. */
  intervalTicks: number;
  then: RuleActionKind;
  /** Numeric parameter: score delta, impulse vy, or burst count. */
  value: number;
  /** Optional material ID for `swap_material`. */
  materialId?: PhysicalMaterialId;
  fireCount: number;
}

export interface GameGoalConfig {
  enabled: boolean;
  targetScore: number;
  /** 0 disables timer limit. */
  timeLimitSec: number;
}

export type GoalStatus = 'playing' | 'won' | 'lost';

export interface EngineEventRecord {
  id: number;
  tick: number;
  kind: 'collision' | 'trigger' | 'rule' | 'goal';
  summary: string;
  entityId?: number;
}

export interface AddRuleInput {
  name?: string;
  when: RuleEventKind;
  filterId?: number;
  intervalTicks?: number;
  then: RuleActionKind;
  value?: number;
  materialId?: PhysicalMaterialId;
  enabled?: boolean;
}

export const DEFAULT_GOAL_CONFIG: GameGoalConfig = {
  enabled: false,
  targetScore: 100,
  timeLimitSec: 60,
};

export interface GameHudConfig {
  showTitleScreen: boolean;
  title: string;
  subtitle: string;
  instructions: string;
  startButtonLabel: string;
  accentColor: string;
  showScore: boolean;
  showTimer: boolean;
  winTitle: string;
  loseTitle: string;
}

export const DEFAULT_HUD_CONFIG: GameHudConfig = {
  showTitleScreen: true,
  title: 'AlpenCore Game',
  subtitle: 'Built with AlpenCore Studio',
  instructions: 'WASD / Arrows move · Space boost · Drag objects',
  startButtonLabel: 'Start Game',
  accentColor: '#e88d2a',
  showScore: true,
  showTimer: true,
  winTitle: 'Victory!',
  loseTitle: 'Time Up!',
};

export interface CameraRigConfig {
  followEntityId: number | null;
  followSmoothing: number;
  zoom: number;
  offsetY: number;
  shakeEnabled: boolean;
  shakeIntensity: number;
  shakeDecay: number;
}

export const DEFAULT_CAMERA_RIG: CameraRigConfig = {
  followEntityId: null,
  followSmoothing: 8,
  zoom: 1,
  offsetY: 0.4,
  shakeEnabled: true,
  shakeIntensity: 1,
  shakeDecay: 3.2,
};

export class RuleSystem {
  private readonly rules = new Map<number, GameRule>();
  private nextId = 1;

  clear(): void {
    this.rules.clear();
    this.nextId = 1;
  }

  add(input: AddRuleInput): GameRule {
    const id = this.nextId++;
    const rule: GameRule = {
      id,
      name: input.name?.trim() || `Rule #${id}`,
      enabled: input.enabled !== false,
      when: input.when,
      filterId: Math.max(0, Math.round(input.filterId ?? 0)),
      intervalTicks: Math.max(10, Math.round(input.intervalTicks ?? 90)),
      then: input.then,
      value: Number.isFinite(input.value) ? (input.value as number) : input.then === 'score_add' ? 10 : 6,
      materialId: input.materialId ?? 'energy',
      fireCount: 0,
    };
    this.rules.set(id, rule);
    return rule;
  }

  remove(id: number): boolean {
    return this.rules.delete(id);
  }

  setEnabled(id: number, enabled: boolean): void {
    const r = this.rules.get(id);
    if (r) r.enabled = enabled;
  }

  list(): GameRule[] {
    return Array.from(this.rules.values()).sort((a, b) => a.id - b.id);
  }

  match(event: RuleEventKind, tick: number, filterId = 0): GameRule[] {
    const matched: GameRule[] = [];
    const sorted = this.list();
    for (let i = 0; i < sorted.length; i++) {
      const r = sorted[i];
      if (!r.enabled || r.when !== event) continue;
      if (event === 'tick_interval') {
        if (tick <= 0 || tick % Math.max(10, r.intervalTicks) !== 0) continue;
      } else if (r.filterId > 0 && r.filterId !== filterId) {
        continue;
      }
      r.fireCount += 1;
      matched.push(r);
    }
    return matched;
  }

  serialize(): GameRule[] {
    return this.list().map((r) => ({ ...r }));
  }

  restore(records: GameRule[]): void {
    this.clear();
    let maxId = 0;
    const validWhen = new Set<RuleEventKind>(['trigger_enter', 'collision_heavy', 'key_space', 'tick_interval']);
    const validThen = new Set<RuleActionKind>([
      'score_add',
      'impulse_up',
      'emit_burst',
      'swap_material',
      'win_game',
      'lose_game',
      'next_level',
    ]);
    for (const raw of records) {
      if (!raw || !validWhen.has(raw.when) || !validThen.has(raw.then)) continue;
      const id = typeof raw.id === 'number' && raw.id > 0 ? Math.round(raw.id) : this.nextId++;
      maxId = Math.max(maxId, id);
      this.rules.set(id, {
        id,
        name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : `Rule #${id}`,
        enabled: raw.enabled !== false,
        when: raw.when,
        filterId: Math.max(0, Math.round(Number(raw.filterId) || 0)),
        intervalTicks: Math.max(10, Math.round(Number(raw.intervalTicks) || 90)),
        then: raw.then,
        value: Number.isFinite(raw.value) ? raw.value : 10,
        materialId: raw.materialId ?? 'energy',
        fireCount: Math.max(0, Math.round(Number(raw.fireCount) || 0)),
      });
    }
    this.nextId = maxId + 1;
  }
}

export function formatRuleSummary(rule: GameRule): string {
  const whenLabel =
    rule.when === 'trigger_enter'
      ? rule.filterId > 0
        ? `Trigger #${rule.filterId}`
        : 'Any Trigger'
      : rule.when === 'collision_heavy'
      ? rule.filterId > 0
        ? `Hit #${rule.filterId}`
        : 'Heavy Hit'
      : rule.when === 'key_space'
      ? 'Space Key'
      : `Every ${rule.intervalTicks}t`;

  const thenLabel =
    rule.then === 'score_add'
      ? `Score ${rule.value >= 0 ? '+' : ''}${rule.value}`
      : rule.then === 'impulse_up'
      ? `Boost ↑${rule.value}`
      : rule.then === 'emit_burst'
      ? `Burst (${Math.round(rule.value)})`
      : rule.then === 'swap_material'
      ? `Mat → ${rule.materialId ?? 'energy'}`
      : rule.then === 'win_game'
      ? 'Win Game'
      : rule.then === 'next_level'
      ? 'Next Level'
      : 'Lose Game';

  return `WHEN ${whenLabel} → ${thenLabel}`;
}
