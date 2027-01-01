/**
 * Deterministic Multi-Stream PRNG Manager.
 * Isolates random sequences per engine subsystem (`world`, `scatter`, `weather`,
 * `gameplay`, `fx`) so changing FX/snowfall counts never perturbs world geometry.
 */

export type RngStreamName = 'world' | 'scatter' | 'weather' | 'gameplay' | 'fx';

function hashStreamSeed(masterSeed: number, name: string): number {
  let h = 0x811c9dc5 ^ (masterSeed >>> 0);
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) || 1;
}

export class SeededStream {
  private state: number;
  readonly seed: number;
  private _calls = 0;

  constructor(seed: number) {
    this.seed = (seed >>> 0) || 1;
    this.state = this.seed;
  }

  get calls(): number {
    return this._calls;
  }

  /** Returns a deterministic float in [0, 1). */
  next(): number {
    this._calls += 1;
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a float in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Returns an integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    return Math.floor(min + this.next() * (max - min + 1));
  }

  reset(): void {
    this.state = this.seed;
    this._calls = 0;
  }
}

export class RngStreams {
  readonly masterSeed: number;
  private readonly streams: Record<RngStreamName, SeededStream>;

  constructor(masterSeed: number) {
    this.masterSeed = Math.abs(Math.floor(masterSeed)) || 1042;
    this.streams = {
      world: new SeededStream(hashStreamSeed(this.masterSeed, 'world')),
      scatter: new SeededStream(hashStreamSeed(this.masterSeed, 'scatter')),
      weather: new SeededStream(hashStreamSeed(this.masterSeed, 'weather')),
      gameplay: new SeededStream(hashStreamSeed(this.masterSeed, 'gameplay')),
      fx: new SeededStream(hashStreamSeed(this.masterSeed, 'fx')),
    };
  }

  stream(name: RngStreamName): SeededStream {
    return this.streams[name];
  }

  resetAll(): void {
    for (const key of Object.keys(this.streams) as RngStreamName[]) {
      this.streams[key].reset();
    }
  }

  summary(): Record<RngStreamName, number> {
    return {
      world: this.streams.world.calls,
      scatter: this.streams.scatter.calls,
      weather: this.streams.weather.calls,
      gameplay: this.streams.gameplay.calls,
      fx: this.streams.fx.calls,
    };
  }
}
