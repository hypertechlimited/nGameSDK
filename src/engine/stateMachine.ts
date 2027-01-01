/**
 * Deterministic Finite State Machine (FSM) for Entity Logic (AlpenCore Engine).
 * Uses integer simulation tick counters (zero Date.now() or variable dt timers)
 * and keeps a compact transition history for debugging & AI agent inspection.
 */

export type EntityBehaviorState = 'idle' | 'patrol' | 'active' | 'bounce' | 'stun';

export interface FsmTransitionRecord {
  tick: number;
  entityId: number;
  from: EntityBehaviorState;
  to: EntityBehaviorState;
  reason: string;
}

export interface EntityFsmState {
  state: EntityBehaviorState;
  ticksInState: number;
  cooldownTicks: number;
  patrolDir: 1 | -1;
}

export function createEntityFsm(initial: EntityBehaviorState = 'patrol'): EntityFsmState {
  return {
    state: initial,
    ticksInState: 0,
    cooldownTicks: 0,
    patrolDir: 1,
  };
}

export function transitionFsm(
  entityId: number,
  fsm: EntityFsmState,
  nextState: EntityBehaviorState,
  tick: number,
  reason: string,
  log?: FsmTransitionRecord[]
): boolean {
  if (fsm.state === nextState) return false;
  const from = fsm.state;
  fsm.state = nextState;
  fsm.ticksInState = 0;
  if (nextState === 'stun') {
    fsm.cooldownTicks = 45; // 0.75s at 60 Hz
  } else if (nextState === 'bounce') {
    fsm.cooldownTicks = 18;
  }
  if (log) {
    log.unshift({ tick, entityId, from, to: nextState, reason });
    if (log.length > 24) log.pop();
  }
  return true;
}

export function stepEntityFsm(
  entityId: number,
  fsm: EntityFsmState,
  tick: number,
  speed: number,
  hadHeavyImpact: boolean,
  log?: FsmTransitionRecord[]
): void {
  fsm.ticksInState += 1;
  if (fsm.cooldownTicks > 0) fsm.cooldownTicks -= 1;

  if (hadHeavyImpact && fsm.state !== 'stun') {
    transitionFsm(entityId, fsm, speed > 280 ? 'stun' : 'bounce', tick, 'heavy_impact', log);
    return;
  }

  switch (fsm.state) {
    case 'stun':
      if (fsm.cooldownTicks <= 0) {
        transitionFsm(entityId, fsm, 'idle', tick, 'recovered', log);
      }
      break;
    case 'bounce':
      if (fsm.cooldownTicks <= 0) {
        transitionFsm(entityId, fsm, speed > 45 ? 'active' : 'idle', tick, 'settled', log);
      }
      break;
    case 'idle':
      if (speed > 60) {
        transitionFsm(entityId, fsm, 'active', tick, 'velocity_threshold', log);
      } else if (fsm.ticksInState > 180) {
        fsm.patrolDir = fsm.patrolDir === 1 ? -1 : 1;
        transitionFsm(entityId, fsm, 'patrol', tick, 'idle_timeout', log);
      }
      break;
    case 'active':
      if (speed < 18 && fsm.ticksInState > 30) {
        transitionFsm(entityId, fsm, 'idle', tick, 'stopped', log);
      }
      break;
    case 'patrol':
      if (fsm.ticksInState > 140) {
        fsm.patrolDir = fsm.patrolDir === 1 ? -1 : 1;
        fsm.ticksInState = 0;
      }
      break;
  }
}
