import React, { useMemo, useState } from 'react';
import {
  Activity,
  CircleDot,
  Cpu,
  History,
  Pause,
  Play,
  Zap,
} from 'lucide-react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  EngineBenchmarkReport,
  EngineEventRecord,
  EngineSelfTestReport,
  EntityProfileEntry,
  ProfilerHistoryPoint,
  ProfilerSnapshot,
  ReplayDiffResult,
  SwarmExecutionMode,
  SystemRuntimeSummary,
} from '../../engine';

interface EntityHeatItem {
  id: number;
  name: string;
  speed: number;
}

interface DiagnosticsLabPanelProps {
  swarmActive: boolean;
  swarmCount: number;
  swarmMode: SwarmExecutionMode;
  swarmModePref: SwarmExecutionMode;
  swarmSimMs: number;
  swarmCollisions: number;
  swarmMemoryBytes: number;
  swarmChecksum: string;
  onSetSwarm: (count: number) => void;
  onSetSwarmMode: (mode: SwarmExecutionMode) => void;
  onSwarmBurst: () => void;
  profilerSnap: ProfilerSnapshot;
  profilerHistory: ProfilerHistoryPoint[];
  systems: SystemRuntimeSummary[];
  entityProfiles: EntityProfileEntry[];
  entityHeat: EntityHeatItem[];
  eventFeed: EngineEventRecord[];
  replayRecording: boolean;
  replayCount: number;
  replayIndex: number;
  replayDiff: ReplayDiffResult | null;
  onToggleReplayRecord: () => void;
  onScrubReplay: (index: number) => void;
  onClearReplay: () => void;
  benchBodies: number;
  onChangeBenchBodies: (count: number) => void;
  benchmark: EngineBenchmarkReport | null;
  onRunBenchmark: (bodies: number) => void;
  selfTest: EngineSelfTestReport | null;
  onRunSelfTest: () => void;
}

type ProfilerChartMode = 'frame' | 'gc-draw' | 'flame';

const PHASE_COLORS: Record<string, string> = {
  input: '#9eb6cb',
  logic: '#5ec4f2',
  physics: '#5dd39e',
  kinematics: '#f7c883',
  sync: '#a78bfa',
};

export const DiagnosticsLabPanel: React.FC<DiagnosticsLabPanelProps> = ({
  swarmActive,
  swarmCount,
  swarmMode,
  swarmModePref,
  swarmSimMs,
  swarmCollisions,
  swarmMemoryBytes,
  swarmChecksum,
  onSetSwarm,
  onSetSwarmMode,
  onSwarmBurst,
  profilerSnap,
  profilerHistory,
  systems,
  entityProfiles,
  entityHeat,
  eventFeed,
  replayRecording,
  replayCount,
  replayIndex,
  replayDiff,
  onToggleReplayRecord,
  onScrubReplay,
  onClearReplay,
  benchBodies,
  onChangeBenchBodies,
  benchmark,
  onRunBenchmark,
  selfTest,
  onRunSelfTest,
}) => {
  const [chartMode, setChartMode] = useState<ProfilerChartMode>('frame');
  const [frozen, setFrozen] = useState(false);
  const [frozenData, setFrozenData] = useState<ProfilerHistoryPoint[]>([]);

  const chartData = useMemo(() => {
    const source = frozen ? frozenData : profilerHistory;
    if (source.length > 0) return source;
    return [
      {
        i: 0,
        frameMs: 0,
        cpuMs: 0,
        physicsMs: 0,
        renderMs: 0,
        gpuMs: 0,
        drawCalls: 0,
        gcDeltaKb: 0,
        heapMb: 0,
        gcSpike: 0,
      },
    ];
  }, [frozen, frozenData, profilerHistory]);

  const totalFlameMs = useMemo(() => {
    const sysSum = systems.reduce((s, x) => s + x.lastMs, 0);
    return Math.max(0.01, sysSum + profilerSnap.avgGpuMs);
  }, [systems, profilerSnap.avgGpuMs]);

  const maxEntityMs = useMemo(
    () => Math.max(0.05, ...entityProfiles.map((e) => e.totalMs)),
    [entityProfiles]
  );

  const handleToggleFreeze = () => {
    if (!frozen) {
      setFrozenData(profilerHistory);
      setFrozen(true);
    } else {
      setFrozen(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 py-2.5 space-y-2.5">
      {/* Real-Time CPU / GPU / Physics / GC / Draw Calls / Flame Bars Profiler */}
      <div className="rounded-lg bg-[#0c1620] border border-white/12 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-[#eef4f9] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#5ec4f2]" />
              CPU &amp; GPU Profiler
            </span>
            <div className="flex items-center gap-1 bg-[#0a1219] p-0.5 rounded border border-white/10">
              {([
                { id: 'frame', label: 'Frame ms', active: 'text-[#5ec4f2]' },
                { id: 'gc-draw', label: 'GC & Draw', active: 'text-[#f7c883]' },
                { id: 'flame', label: 'Flame Bars', active: 'text-[#5dd39e]' },
              ] as Array<{ id: ProfilerChartMode; label: string; active: string }>).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setChartMode(tab.id)}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                    chartMode === tab.id ? `bg-[#1c3142] ${tab.active}` : 'text-[#9eb6cb]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {chartMode !== 'flame' && (
              <button
                type="button"
                onClick={handleToggleFreeze}
                className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                  frozen ? 'bg-[#e88d2a] text-[#0c1620]' : 'bg-white/8 hover:bg-white/15 text-[#c6d8e7]'
                }`}
              >
                {frozen ? <Play className="w-2.5 h-2.5" /> : <Pause className="w-2.5 h-2.5" />}
                {frozen ? 'Resume' : 'Freeze'}
              </button>
            )}
          </div>

          {/* Telemetry KPI Strip */}
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono-num">
            <span className="text-[#eef4f9] font-bold">{profilerSnap.fpsEstimate} FPS</span>
            <span className="text-[#5ec4f2]">CPU {profilerSnap.avgSimMs.toFixed(2)}ms</span>
            <span className="text-[#5dd39e]">PHYS {profilerSnap.avgPhysicsMs.toFixed(2)}ms</span>
            <span className="text-[#f7c883]">
              GPU {profilerSnap.avgGpuMs.toFixed(2)}ms
              <span className="text-[9px] text-[#9eb6cb] ml-0.5">
                ({profilerSnap.gpuSource === 'webgl-timer' ? 'HW' : 'EST'})
              </span>
            </span>
            <span className="text-[#c6d8e7]">{profilerSnap.avgDrawCalls} DC</span>
            <span className={profilerSnap.gcSpikes > 0 ? 'text-[#f59d7a]' : 'text-[#9eb6cb]'}>
              {profilerSnap.heapMb > 0 ? `${profilerSnap.heapMb.toFixed(1)}MB · ` : ''}
              GC {profilerSnap.gcSpikes}
            </span>
          </div>
        </div>

        {chartMode === 'flame' ? (
          <div className="space-y-2.5" data-testid="flame-bars-profiler">
            {/* Subsystem Horizontal Flame Bar */}
            <div>
              <div className="flex justify-between text-[9px] font-mono-num text-[#9eb6cb] mb-1">
                <span>Subsystem Frame Flame Breakdown</span>
                <span>{totalFlameMs.toFixed(2)}ms / frame</span>
              </div>
              <div className="w-full h-7 rounded-md bg-[#080f16] border border-white/10 overflow-hidden flex">
                {systems.map((sys) => {
                  const pct = Math.max(2, (sys.lastMs / totalFlameMs) * 100);
                  const bg = PHASE_COLORS[sys.phase] ?? '#5ec4f2';
                  return (
                    <div
                      key={sys.id}
                      title={`${sys.label} (${sys.phase}): ${sys.lastMs.toFixed(3)}ms`}
                      style={{ width: `${pct}%`, backgroundColor: bg }}
                      className="h-full border-r border-[#080f16]/80 flex items-center justify-center px-1 text-[9px] font-mono-num font-bold text-[#081018] truncate"
                    >
                      {pct >= 9 ? sys.label.split(' ')[0] : ''}
                    </div>
                  );
                })}
                <div
                  title={`GPU / Render: ${profilerSnap.avgGpuMs.toFixed(2)}ms`}
                  style={{
                    width: `${Math.max(6, (profilerSnap.avgGpuMs / totalFlameMs) * 100)}%`,
                    backgroundColor: '#e88d2a',
                  }}
                  className="h-full flex items-center justify-center px-1 text-[9px] font-mono-num font-bold text-[#081018] truncate"
                >
                  GPU
                </div>
              </div>
            </div>

            {/* Per-Entity Profiling Flame Bars */}
            <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
              <div className="flex justify-between text-[9px] font-mono-num text-[#9eb6cb]">
                <span>Live Per-Entity Cost (Script + Physics)</span>
                <span>{entityProfiles.length} active</span>
              </div>
              {entityProfiles.length === 0 ? (
                <div className="text-[10px] text-[#8ea6bc] py-1">
                  Press Play to measure per-entity script &amp; physics flame bars.
                </div>
              ) : (
                entityProfiles.slice(0, 12).map((ep) => {
                  const scriptPct = Math.min(100, (ep.scriptMs / maxEntityMs) * 100);
                  const physPct = Math.min(100 - scriptPct, (ep.physicsMs / maxEntityMs) * 100);
                  return (
                    <div key={ep.id} className="grid grid-cols-12 items-center gap-2 text-[10px] font-mono-num">
                      <span className="col-span-3 truncate text-[#eef4f9]">
                        #{ep.id} {ep.name}
                      </span>
                      <div className="col-span-6 h-3.5 rounded bg-[#080f16] border border-white/10 overflow-hidden flex">
                        {ep.scriptMs > 0 && (
                          <div
                            title={`Scripts: ${ep.scriptMs.toFixed(3)}ms`}
                            style={{ width: `${Math.max(3, scriptPct)}%` }}
                            className="h-full bg-[#5ec4f2]"
                          />
                        )}
                        {ep.physicsMs > 0 && (
                          <div
                            title={`Physics: ${ep.physicsMs.toFixed(3)}ms`}
                            style={{ width: `${Math.max(2, physPct)}%` }}
                            className="h-full bg-[#5dd39e]"
                          />
                        )}
                      </div>
                      <span className="col-span-3 text-right text-[#c6d8e7] truncate">
                        {ep.totalMs.toFixed(3)}ms
                        {ep.errors > 0 && (
                          <span className="ml-1 text-[#ff9f92] font-bold">{ep.errors}e</span>
                        )}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className="w-full h-36" data-testid="recharts-profiler">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'frame' ? (
                <ComposedChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                  <XAxis dataKey="i" tick={{ fill: '#8ea6bc', fontSize: 9 }} tickLine={false} />
                  <YAxis
                    tick={{ fill: '#8ea6bc', fontSize: 9 }}
                    tickLine={false}
                    unit="ms"
                    width={46}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0d1720',
                      border: '1px solid rgba(255,255,255,0.14)',
                      borderRadius: 8,
                      fontSize: 10,
                      color: '#eef4f9',
                    }}
                  />
                  <ReferenceLine
                    y={16.67}
                    stroke="#e88d2a"
                    strokeDasharray="4 3"
                    label={{ value: '60fps', fill: '#f7c883', fontSize: 9, position: 'insideTopRight' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="cpuMs"
                    name="CPU Sim (ms)"
                    stackId="1"
                    stroke="#5ec4f2"
                    fill="#5ec4f2"
                    fillOpacity={0.28}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="physicsMs"
                    name="Physics (ms)"
                    stackId="1"
                    stroke="#5dd39e"
                    fill="#5dd39e"
                    fillOpacity={0.35}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="gpuMs"
                    name="GPU / Render (ms)"
                    stackId="1"
                    stroke="#f7c883"
                    fill="#f7c883"
                    fillOpacity={0.3}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="frameMs"
                    name="Total Frame (ms)"
                    stroke="#eef4f9"
                    strokeWidth={1.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              ) : (
                <ComposedChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -14 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                  <XAxis dataKey="i" tick={{ fill: '#8ea6bc', fontSize: 9 }} tickLine={false} />
                  <YAxis
                    yAxisId="dc"
                    tick={{ fill: '#5ec4f2', fontSize: 9 }}
                    tickLine={false}
                    width={36}
                  />
                  <YAxis
                    yAxisId="gc"
                    orientation="right"
                    tick={{ fill: '#f59d7a', fontSize: 9 }}
                    tickLine={false}
                    unit="k"
                    width={44}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0d1720',
                      border: '1px solid rgba(255,255,255,0.14)',
                      borderRadius: 8,
                      fontSize: 10,
                      color: '#eef4f9',
                    }}
                  />
                  <Bar
                    yAxisId="dc"
                    dataKey="drawCalls"
                    name="Draw Calls"
                    fill="#5ec4f2"
                    fillOpacity={0.65}
                    radius={[2, 2, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Area
                    yAxisId="gc"
                    type="monotone"
                    dataKey="gcDeltaKb"
                    name={profilerSnap.gcSource === 'heap-api' ? 'Heap Δ (KB)' : 'Hitch Δ (est KB)'}
                    stroke="#f59d7a"
                    fill="#f59d7a"
                    fillOpacity={0.22}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] font-mono-num text-[#8ea6bc]">
          <span>
            p95 {profilerSnap.p95FrameMs.toFixed(1)}ms · tris {profilerSnap.avgTriangles.toLocaleString()} · samples {profilerSnap.sampleCount}
          </span>
          <span>
            GPU: {profilerSnap.gpuSource === 'webgl-timer' ? 'WebGL2 timer query' : 'render-submit proxy'} · GC:{' '}
            {profilerSnap.gcSource === 'heap-api' ? 'JS heap API' : 'frame-hitch detector'}
          </span>
        </div>
      </div>

      {/* Live Visual 3D SoA Swarm Stress Lab */}
      <div className="rounded-lg bg-[#0c1620] border border-white/12 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Zap className="w-3.5 h-3.5 text-[#5ec4f2] shrink-0" />
          <span className="text-[11px] font-bold text-[#eef4f9]">Live 3D Swarm</span>
          {([0, 300, 600, 1200] as number[]).map((cnt) => {
            const active = swarmActive ? swarmCount === cnt : cnt === 0;
            return (
              <button
                key={cnt}
                type="button"
                data-swarm-count={cnt}
                onClick={() => onSetSwarm(cnt)}
                className={`px-2 py-0.5 rounded font-mono-num text-[10px] font-bold cursor-pointer ${
                  active ? 'bg-[#5ec4f2] text-[#0c1620]' : 'bg-white/8 hover:bg-white/15 text-[#c6d8e7]'
                }`}
              >
                {cnt === 0 ? 'Off' : cnt}
              </button>
            );
          })}
          <span className="w-px h-4 bg-white/15 mx-0.5" />
          {(['worker', 'main'] as SwarmExecutionMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onSetSwarmMode(m)}
              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase cursor-pointer ${
                (swarmActive ? swarmMode : swarmModePref) === m
                  ? 'bg-[#e88d2a]/25 text-[#f7c883]'
                  : 'bg-white/8 text-[#9eb6cb]'
              }`}
            >
              {m}
            </button>
          ))}
          {swarmActive && (
            <button
              type="button"
              onClick={onSwarmBurst}
              className="px-2 py-0.5 rounded bg-[#5dd39e] text-[#0c1620] text-[10px] font-bold cursor-pointer"
            >
              Burst
            </button>
          )}
        </div>
        <div className="text-[10px] font-mono-num text-[#c6d8e7]">
          {swarmActive
            ? `${swarmCount} inst · ${swarmMode.toUpperCase()} · ${swarmSimMs.toFixed(2)}ms · ${swarmCollisions} hits · ${(swarmMemoryBytes / 1024).toFixed(1)}KB · ${swarmChecksum}`
            : 'Single InstancedMesh draw call backed by SoaPhysicsKernel Worker'}
        </div>
      </div>

      {/* Velocity Heatmap | Event Inspector | Replay Scrubber */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
        <div className="rounded-lg bg-[#0c1620] border border-white/12 p-2 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-bold text-[#eef4f9] flex items-center gap-1">
              <Activity className="w-3 h-3 text-[#5dd39e]" />
              Entity Velocity Heat
            </span>
            <span className="font-mono-num text-[#9eb6cb]">{entityHeat.length} dynamic</span>
          </div>
          <div className="flex flex-wrap items-center gap-1 overflow-y-auto max-h-14 pb-0.5">
            {entityHeat.slice(0, 18).map((e) => {
              const norm = Math.min(1, e.speed / 7.5);
              const bg = norm > 0.65 ? '#f59d7a' : norm > 0.3 ? '#f7c883' : '#38bdf8';
              return (
                <div
                  key={e.id}
                  title={`${e.name}: ${e.speed.toFixed(2)} m/s`}
                  className="px-1.5 py-0.5 rounded text-[9px] font-mono-num text-[#0c1620] font-bold shrink-0"
                  style={{ backgroundColor: bg }}
                >
                  #{e.id} {e.speed.toFixed(1)}
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-lg bg-[#0c1620] border border-white/12 p-2 flex flex-col gap-1">
          <div className="text-[10px] font-bold text-[#eef4f9] flex items-center justify-between">
            <span>Event Inspector</span>
            <span className="font-mono-num text-[#9eb6cb]">{eventFeed.length} events</span>
          </div>
          <div className="h-14 overflow-y-auto space-y-0.5 font-mono-num text-[9px]">
            {eventFeed.length === 0 ? (
              <div className="text-[#9eb6cb] py-2">Press Play to capture collisions, triggers & rules.</div>
            ) : (
              eventFeed.slice(0, 12).map((ev) => (
                <div
                  key={ev.id}
                  className={`truncate ${
                    ev.kind === 'goal'
                      ? 'text-[#5dd39e] font-bold'
                      : ev.kind === 'rule'
                      ? 'text-[#f7c883]'
                      : ev.kind === 'trigger'
                      ? 'text-[#5ec4f2]'
                      : 'text-[#c6d8e7]'
                  }`}
                >
                  t{ev.tick} [{ev.kind}] {ev.summary}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-lg bg-[#0c1620] border border-white/12 p-2 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-bold text-[#eef4f9] flex items-center gap-1">
              <History className="w-3 h-3 text-[#f7c883]" />
              Replay Scrubber
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleReplayRecord}
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold flex items-center gap-1 cursor-pointer ${
                  replayRecording ? 'bg-[#f59d7a] text-[#0c1620]' : 'bg-white/10 text-[#eef4f9]'
                }`}
              >
                <CircleDot className="w-2.5 h-2.5" />
                {replayRecording ? 'Stop Rec' : 'Record'}
              </button>
              {replayCount > 0 && (
                <button
                  type="button"
                  onClick={onClearReplay}
                  className="px-1.5 py-0.5 rounded bg-white/8 text-[9px] text-[#9eb6cb] cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={Math.max(0, replayCount - 1)}
            value={Math.min(replayIndex, Math.max(0, replayCount - 1))}
            disabled={replayCount === 0}
            onChange={(e) => onScrubReplay(Number(e.target.value))}
            aria-label="Replay timeline scrubber"
            className="w-full accent-[#f7c883] disabled:opacity-40 cursor-pointer"
          />

          <div className="flex items-center justify-between text-[9px] font-mono-num">
            <span className="text-[#c6d8e7]">
              {replayCount > 0 ? `Frame ${replayIndex + 1}/${replayCount}` : '0 frames recorded'}
            </span>
            {replayDiff && (
              <span className={replayDiff.matched ? 'text-[#5dd39e]' : 'text-[#f59d7a]'}>
                cs {replayDiff.recordedChecksum} {replayDiff.matched ? 'OK' : 'DRIFT'}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Benchmark + Self-Test Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-[#c6d8e7]">
          {selfTest
            ? `${selfTest.passedCount}/${selfTest.totalCount} invariants passed in ${selfTest.durationMs}ms · checksum ${selfTest.checksum}`
            : 'Verify determinism, Edit/Play restore, cycle guards, and benchmark SpatialHash vs SoA Kernel.'}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            value={benchBodies}
            onChange={(e) => onChangeBenchBodies(Number(e.target.value))}
            aria-label="Benchmark body count"
            className="rounded-md bg-[#0a1219] border border-white/15 px-1.5 py-1 font-mono-num text-[11px] text-[#eef4f9]"
          >
            <option value={250}>250 bodies</option>
            <option value={600}>600 bodies</option>
            <option value={1200}>1200 bodies</option>
          </select>
          <button
            type="button"
            onClick={() => onRunBenchmark(benchBodies)}
            className="px-2.5 py-1 rounded-md bg-[#5ec4f2] hover:bg-[#77cff5] text-[#0c1620] text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            Run Benchmark
          </button>
          <button
            type="button"
            onClick={onRunSelfTest}
            className="px-2.5 py-1 rounded-md bg-[#5dd39e] hover:bg-[#70dfa9] text-[#0c1620] text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            Run Self-Test
          </button>
        </div>
      </div>

      {benchmark && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {benchmark.results.map((res) => (
            <div
              key={res.id}
              className={`rounded-lg p-2 border text-xs ${
                res.id === 'soa-kernel'
                  ? 'bg-[#112430] border-[#5ec4f2]/45'
                  : 'bg-[#14202a] border-white/12'
              }`}
            >
              <div className="font-bold text-[11px] text-[#eef4f9] flex justify-between gap-2">
                <span className="truncate">{res.label}</span>
                <span className="font-mono-num text-[#f7c883]">{res.msPerTick.toFixed(3)} ms/t</span>
              </div>
              <div className="mt-1 text-[10px] font-mono-num text-[#c6d8e7] truncate">
                {res.bodiesPerMs.toLocaleString()} b·t/ms · {(res.memoryBytes / 1024).toFixed(1)} KB · {res.totalCollisions} hits
              </div>
              <div className="mt-0.5 text-[10px] font-mono-num text-[#9eb6cb] truncate">
                cs {res.checksum} · {res.deterministic ? 'DET OK' : 'DRIFT'}
              </div>
            </div>
          ))}
          <div className="rounded-lg p-2 border bg-[#122624] border-[#5dd39e]/35 text-xs flex flex-col justify-between">
            <div className="font-bold text-[11px] text-[#eef4f9] flex justify-between gap-2">
              <span>SoA vs Object Speedup</span>
              <span className="font-mono-num text-[#5dd39e]">{benchmark.speedupX.toFixed(2)}×</span>
            </div>
            <div className="mt-1 text-[10px] font-mono-num text-[#c6d8e7]">
              {benchmark.bodyCount} bodies × {benchmark.ticks} fixed ticks
            </div>
            <div className="mt-0.5 text-[10px] font-mono-num text-[#9eb6cb]">
              60 Hz budget (≤4ms sim): {benchmark.within60HzBudget ? 'PASS' : 'OVER'}
            </div>
          </div>
        </div>
      )}

      {selfTest && (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-2">
          {selfTest.checks.map((c) => (
            <div
              key={c.id}
              className={`rounded-lg p-2 border text-xs ${
                c.passed ? 'bg-[#122624] border-[#5dd39e]/35' : 'bg-[#321b1b] border-[#f59d7a]/45'
              }`}
            >
              <div className="font-bold text-[11px] text-[#eef4f9] flex justify-between gap-1">
                <span className="truncate">{c.label}</span>
                <span className={c.passed ? 'text-[#5dd39e]' : 'text-[#f59d7a]'}>
                  {c.passed ? 'PASS' : 'FAIL'}
                </span>
              </div>
              <div className="mt-1 text-[10px] font-mono-num text-[#c6d8e7] truncate">{c.detail}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
