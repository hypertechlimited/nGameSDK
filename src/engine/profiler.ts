/**
 * Zero-GC Ring-Buffer Frame & Subsystem Profiler.
 * Captures rolling real frame duration, CPU simulation cost, physics step time,
 * GPU / render cost, draw calls, triangles, and GC/heap delta without allocating
 * per frame inside the game loop.
 */

export interface ProfilerSnapshot {
  avgFrameMs: number;
  p95FrameMs: number;
  avgSimMs: number;
  avgPhysicsMs: number;
  avgRenderMs: number;
  avgGpuMs: number;
  avgDrawCalls: number;
  avgTriangles: number;
  heapMb: number;
  gcSpikes: number;
  fpsEstimate: number;
  sampleCount: number;
  gpuSource: 'webgl-timer' | 'render-proxy';
  gcSource: 'heap-api' | 'hitch-detector';
}

export interface ExtendedProfilerSample {
  frameMs: number;
  simMs: number;
  physicsMs: number;
  renderMs: number;
  gpuMs?: number;
  drawCalls?: number;
  triangles?: number;
  heapMb?: number;
}

export interface ProfilerHistoryPoint {
  i: number;
  frameMs: number;
  cpuMs: number;
  physicsMs: number;
  renderMs: number;
  gpuMs: number;
  drawCalls: number;
  gcDeltaKb: number;
  heapMb: number;
  gcSpike: number;
}

export class FrameProfiler {
  private readonly capacity: number;
  private readonly frameSamples: Float32Array;
  private readonly simSamples: Float32Array;
  private readonly physicsSamples: Float32Array;
  private readonly renderSamples: Float32Array;
  private readonly gpuSamples: Float32Array;
  private readonly drawCallSamples: Uint32Array;
  private readonly triangleSamples: Uint32Array;
  private readonly heapSamples: Float32Array;
  private readonly gcDeltaKbSamples: Float32Array;
  private readonly gcSpikeFlags: Uint8Array;
  private readonly sortScratch: Float32Array;

  private head = 0;
  private count = 0;
  private prevHeapMb = -1;
  private prevFrameMs = 16.67;
  private gpuSource: 'webgl-timer' | 'render-proxy' = 'render-proxy';
  private gcSource: 'heap-api' | 'hitch-detector' = 'hitch-detector';

  constructor(capacity = 90) {
    this.capacity = Math.max(8, capacity);
    this.frameSamples = new Float32Array(this.capacity);
    this.simSamples = new Float32Array(this.capacity);
    this.physicsSamples = new Float32Array(this.capacity);
    this.renderSamples = new Float32Array(this.capacity);
    this.gpuSamples = new Float32Array(this.capacity);
    this.drawCallSamples = new Uint32Array(this.capacity);
    this.triangleSamples = new Uint32Array(this.capacity);
    this.heapSamples = new Float32Array(this.capacity);
    this.gcDeltaKbSamples = new Float32Array(this.capacity);
    this.gcSpikeFlags = new Uint8Array(this.capacity);
    this.sortScratch = new Float32Array(this.capacity);
  }

  setTelemetrySources(
    gpuSource: 'webgl-timer' | 'render-proxy',
    gcSource: 'heap-api' | 'hitch-detector'
  ): void {
    this.gpuSource = gpuSource;
    this.gcSource = gcSource;
  }

  record(frameMs: number, simMs: number, renderMs: number): void {
    this.recordExtended({
      frameMs,
      simMs,
      physicsMs: 0,
      renderMs,
      gpuMs: renderMs,
    });
  }

  recordExtended(sample: ExtendedProfilerSample): void {
    const fMs = Number.isFinite(sample.frameMs) ? Math.max(0, sample.frameMs) : 0;
    const sMs = Number.isFinite(sample.simMs) ? Math.max(0, sample.simMs) : 0;
    const pMs = Number.isFinite(sample.physicsMs) ? Math.max(0, sample.physicsMs) : 0;
    const rMs = Number.isFinite(sample.renderMs) ? Math.max(0, sample.renderMs) : 0;
    const gMs =
      sample.gpuMs !== undefined && Number.isFinite(sample.gpuMs) ? Math.max(0, sample.gpuMs) : rMs;
    const dc =
      sample.drawCalls !== undefined && Number.isFinite(sample.drawCalls)
        ? Math.max(0, Math.round(sample.drawCalls))
        : 0;
    const tri =
      sample.triangles !== undefined && Number.isFinite(sample.triangles)
        ? Math.max(0, Math.round(sample.triangles))
        : 0;

    let heapMb = 0;
    let gcDeltaKb = 0;
    let spike = 0;
    if (sample.heapMb !== undefined && Number.isFinite(sample.heapMb) && sample.heapMb > 0) {
      this.gcSource = 'heap-api';
      heapMb = sample.heapMb;
      if (this.prevHeapMb > 0) {
        gcDeltaKb = (heapMb - this.prevHeapMb) * 1024;
        // Significant negative drop in live JS heap signals a garbage collection sweep
        if (gcDeltaKb < -256) {
          spike = 1;
        }
      }
      this.prevHeapMb = heapMb;
    } else {
      // Fallback hitch detector when browser does not expose performance.memory
      const unexplainedSpike = fMs - Math.max(this.prevFrameMs, 16.7);
      if (unexplainedSpike > 10 && sMs + rMs < fMs * 0.6) {
        spike = 1;
        gcDeltaKb = -Math.round(unexplainedSpike * 40);
      }
    }
    this.prevFrameMs = this.prevFrameMs * 0.85 + fMs * 0.15;

    const idx = this.head;
    this.frameSamples[idx] = fMs;
    this.simSamples[idx] = sMs;
    this.physicsSamples[idx] = pMs;
    this.renderSamples[idx] = rMs;
    this.gpuSamples[idx] = gMs;
    this.drawCallSamples[idx] = dc;
    this.triangleSamples[idx] = tri;
    this.heapSamples[idx] = heapMb;
    this.gcDeltaKbSamples[idx] = gcDeltaKb;
    this.gcSpikeFlags[idx] = spike;

    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) {
      this.count += 1;
    }
  }

  reset(): void {
    this.head = 0;
    this.count = 0;
    this.prevHeapMb = -1;
    this.prevFrameMs = 16.67;
    this.frameSamples.fill(0);
    this.simSamples.fill(0);
    this.physicsSamples.fill(0);
    this.renderSamples.fill(0);
    this.gpuSamples.fill(0);
    this.drawCallSamples.fill(0);
    this.triangleSamples.fill(0);
    this.heapSamples.fill(0);
    this.gcDeltaKbSamples.fill(0);
    this.gcSpikeFlags.fill(0);
  }

  snapshot(): ProfilerSnapshot {
    if (this.count === 0) {
      return {
        avgFrameMs: 0,
        p95FrameMs: 0,
        avgSimMs: 0,
        avgPhysicsMs: 0,
        avgRenderMs: 0,
        avgGpuMs: 0,
        avgDrawCalls: 0,
        avgTriangles: 0,
        heapMb: 0,
        gcSpikes: 0,
        fpsEstimate: 0,
        sampleCount: 0,
        gpuSource: this.gpuSource,
        gcSource: this.gcSource,
      };
    }

    let sumFrame = 0;
    let sumSim = 0;
    let sumPhys = 0;
    let sumRender = 0;
    let sumGpu = 0;
    let sumDc = 0;
    let sumTri = 0;
    let gcSpikes = 0;

    for (let i = 0; i < this.count; i++) {
      sumFrame += this.frameSamples[i];
      sumSim += this.simSamples[i];
      sumPhys += this.physicsSamples[i];
      sumRender += this.renderSamples[i];
      sumGpu += this.gpuSamples[i];
      sumDc += this.drawCallSamples[i];
      sumTri += this.triangleSamples[i];
      gcSpikes += this.gcSpikeFlags[i];
      this.sortScratch[i] = this.frameSamples[i];
    }

    const slice = this.sortScratch.subarray(0, this.count);
    slice.sort();
    const p95Idx = Math.min(this.count - 1, Math.floor(this.count * 0.95));
    const lastIdx = (this.head - 1 + this.capacity) % this.capacity;

    const avgFrameMs = sumFrame / this.count;
    const fpsEstimate = avgFrameMs > 0.01 ? Math.min(240, Math.round(1000 / avgFrameMs)) : 0;

    return {
      avgFrameMs: Number(avgFrameMs.toFixed(1)),
      p95FrameMs: Number(slice[p95Idx].toFixed(1)),
      avgSimMs: Number((sumSim / this.count).toFixed(2)),
      avgPhysicsMs: Number((sumPhys / this.count).toFixed(2)),
      avgRenderMs: Number((sumRender / this.count).toFixed(2)),
      avgGpuMs: Number((sumGpu / this.count).toFixed(2)),
      avgDrawCalls: Math.round(sumDc / this.count),
      avgTriangles: Math.round(sumTri / this.count),
      heapMb: Number(this.heapSamples[lastIdx].toFixed(1)),
      gcSpikes,
      fpsEstimate,
      sampleCount: this.count,
      gpuSource: this.gpuSource,
      gcSource: this.gcSource,
    };
  }

  getRecentFrameTimes(limit = 60): number[] {
    const n = Math.min(this.count, Math.max(1, limit));
    const out = new Array<number>(n);
    const startIdx = (this.head - n + this.capacity) % this.capacity;
    for (let i = 0; i < n; i++) {
      out[i] = this.frameSamples[(startIdx + i) % this.capacity];
    }
    return out;
  }

  getHistory(limit = 60): ProfilerHistoryPoint[] {
    const n = Math.min(this.count, Math.max(1, limit));
    const out = new Array<ProfilerHistoryPoint>(n);
    const startIdx = (this.head - n + this.capacity) % this.capacity;
    for (let i = 0; i < n; i++) {
      const idx = (startIdx + i) % this.capacity;
      out[i] = {
        i,
        frameMs: Number(this.frameSamples[idx].toFixed(2)),
        cpuMs: Number(this.simSamples[idx].toFixed(2)),
        physicsMs: Number(this.physicsSamples[idx].toFixed(2)),
        renderMs: Number(this.renderSamples[idx].toFixed(2)),
        gpuMs: Number(this.gpuSamples[idx].toFixed(2)),
        drawCalls: this.drawCallSamples[idx],
        gcDeltaKb: Number(this.gcDeltaKbSamples[idx].toFixed(0)),
        heapMb: Number(this.heapSamples[idx].toFixed(1)),
        gcSpike: this.gcSpikeFlags[idx],
      };
    }
    return out;
  }
}
