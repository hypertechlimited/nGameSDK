/**
 * Unified Input Action Map (AlpenCore Engine).
 * Decouples physical keyboard/pointer/touch hardware from game & engine logic.
 * Supports action edge detection (justPressed/held/justReleased), virtual mobile axes,
 * and deterministic per-tick snapshots for AI agents and input replays.
 */

export type ActionName = 'primary' | 'secondary' | 'jump' | 'pause' | 'reset';

export interface InputSnapshot {
  moveX: number; // -1..1
  moveY: number; // -1..1
  actions: Record<ActionName, { held: boolean; justPressed: boolean; justReleased: boolean }>;
}

const DEFAULT_BINDINGS: Record<ActionName, string[]> = {
  primary: ['Space', 'KeyJ', 'Enter'],
  secondary: ['ShiftLeft', 'ShiftRight', 'KeyK'],
  jump: ['Space', 'KeyW', 'ArrowUp'],
  pause: ['KeyP', 'Escape'],
  reset: ['KeyR'],
};

const ACTION_LIST: ActionName[] = ['primary', 'secondary', 'jump', 'pause', 'reset'];

function clampAxis(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

export class InputActionMap {
  private readonly keysDown = new Set<string>();
  private readonly prevActionState: Record<ActionName, boolean> = {
    primary: false,
    secondary: false,
    jump: false,
    pause: false,
    reset: false,
  };
  private readonly virtualActions: Record<ActionName, boolean> = {
    primary: false,
    secondary: false,
    jump: false,
    pause: false,
    reset: false,
  };
  private bindings: Record<ActionName, string[]> = { ...DEFAULT_BINDINGS };
  private virtualX = 0;
  private virtualY = 0;
  private lastSnapshot: InputSnapshot;

  constructor() {
    this.lastSnapshot = this.buildEmptySnapshot();
  }

  private buildEmptySnapshot(): InputSnapshot {
    return {
      moveX: 0,
      moveY: 0,
      actions: {
        primary: { held: false, justPressed: false, justReleased: false },
        secondary: { held: false, justPressed: false, justReleased: false },
        jump: { held: false, justPressed: false, justReleased: false },
        pause: { held: false, justPressed: false, justReleased: false },
        reset: { held: false, justPressed: false, justReleased: false },
      },
    };
  }

  setKey(code: string, down: boolean): void {
    if (down) this.keysDown.add(code);
    else this.keysDown.delete(code);
  }

  setVirtualAxis(x: number, y: number): void {
    this.virtualX = clampAxis(x);
    this.virtualY = clampAxis(y);
  }

  setVirtualAction(action: ActionName, active: boolean): void {
    this.virtualActions[action] = active;
  }

  rebind(action: ActionName, keyCodes: string[]): void {
    this.bindings[action] = [...keyCodes];
  }

  clearAll(): void {
    this.keysDown.clear();
    this.virtualX = 0;
    this.virtualY = 0;
    for (const a of ACTION_LIST) {
      this.virtualActions[a] = false;
      this.prevActionState[a] = false;
    }
    this.lastSnapshot = this.buildEmptySnapshot();
  }

  /** Samples hardware + virtual state once per fixed simulation tick. */
  sampleTick(): InputSnapshot {
    let kx = 0;
    let ky = 0;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) kx -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) kx += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) ky -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) ky += 1;

    const moveX = clampAxis(kx + this.virtualX);
    const moveY = clampAxis(ky + this.virtualY);

    const snap = this.buildEmptySnapshot();
    snap.moveX = moveX;
    snap.moveY = moveY;

    for (const action of ACTION_LIST) {
      const bound = this.bindings[action];
      let held = this.virtualActions[action];
      if (!held) {
        for (let i = 0; i < bound.length; i++) {
          if (this.keysDown.has(bound[i])) {
            held = true;
            break;
          }
        }
      }
      const prev = this.prevActionState[action];
      snap.actions[action] = {
        held,
        justPressed: held && !prev,
        justReleased: !held && prev,
      };
      this.prevActionState[action] = held;
    }

    this.lastSnapshot = snap;
    return snap;
  }

  get current(): InputSnapshot {
    return this.lastSnapshot;
  }
}
