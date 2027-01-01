/**
 * Typed lightweight EventBus for decoupled engine subsystem communication.
 * Isolates listener failures so a UI/audio glitch never crashes the physics loop.
 */

export type EventHandler<T> = (payload: T) => void;

export class EventBus<Events extends Record<string, unknown>> {
  private readonly listeners = new Map<keyof Events, Set<EventHandler<unknown>>>();
  private _emittedCount = 0;
  private _errorCount = 0;

  get emittedCount(): number {
    return this._emittedCount;
  }

  get errorCount(): number {
    return this._errorCount;
  }

  on<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<unknown>);
    return () => {
      this.off(event, handler);
    };
  }

  once<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void {
    const off = this.on(event, (payload) => {
      off();
      handler(payload);
    });
    return off;
  }

  off<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(handler as EventHandler<unknown>);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    this._emittedCount += 1;
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;

    // Iterate over a shallow snapshot only when multiple subscribers might unsubscribe
    const snapshot = set.size > 1 ? Array.from(set) : null;
    if (snapshot) {
      for (let i = 0; i < snapshot.length; i++) {
        this.invoke(snapshot[i], payload);
      }
    } else {
      for (const fn of set) {
        this.invoke(fn, payload);
      }
    }
  }

  private invoke(fn: EventHandler<unknown>, payload: unknown): void {
    try {
      fn(payload);
    } catch {
      this._errorCount += 1;
    }
  }

  listenerCount(event?: keyof Events): number {
    if (event !== undefined) {
      return this.listeners.get(event)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.listeners.values()) {
      total += set.size;
    }
    return total;
  }

  clear(): void {
    this.listeners.clear();
  }
}
