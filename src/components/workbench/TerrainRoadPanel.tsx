import React from 'react';
import { Mountain, Plus, RotateCcw, Route, Shuffle, Snowflake, Trash2 } from 'lucide-react';
import type { RoadConfig, RoadControlPoint, RoadStats, SnowStats, TerrainConfig } from '../../engine';

interface TerrainRoadPanelProps {
  terrainConfig: TerrainConfig;
  snowStats: SnowStats;
  roadConfig: RoadConfig;
  roadStats: RoadStats;
  onUpdateTerrain: (patch: Partial<TerrainConfig>) => void;
  onUpdateRoad: (patch: Partial<RoadConfig>) => void;
  onResetSnow: () => void;
  onResetDrifts: () => void;
  onLoadAlpinePass: () => void;
}

export const TerrainRoadPanel: React.FC<TerrainRoadPanelProps> = ({
  terrainConfig,
  snowStats,
  roadConfig,
  roadStats,
  onUpdateTerrain,
  onUpdateRoad,
  onResetSnow,
  onResetDrifts,
  onLoadAlpinePass,
}) => {
  const handlePointChange = (index: number, field: 'x' | 'z', value: number) => {
    const next = roadConfig.controlPoints.map((pt, idx) =>
      idx === index ? { ...pt, [field]: value } : pt
    );
    onUpdateRoad({ controlPoints: next });
  };

  const handleAddPoint = () => {
    const pts = roadConfig.controlPoints;
    const last = pts[pts.length - 1] ?? { x: 0, z: 0 };
    const nextPt: RoadControlPoint = {
      x: Math.max(-5, Math.min(5, Number((last.x + 0.8).toFixed(2)))),
      z: Math.max(-5, Math.min(5, Number((-last.z * 0.6).toFixed(2)))),
    };
    onUpdateRoad({ controlPoints: [...pts, nextPt] });
  };

  const handleRemovePoint = (index: number) => {
    if (roadConfig.controlPoints.length <= 2) return;
    onUpdateRoad({
      controlPoints: roadConfig.controlPoints.filter((_, idx) => idx !== index),
    });
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Live Snowplow & Road Clearing Telemetry */}
      <div className="rounded-lg bg-[#0d1720] border border-white/10 p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#5ec4f2]">
            Alpine Clearing Telemetry
          </span>
          {(!terrainConfig.enabled || !roadConfig.enabled) && (
            <button
              type="button"
              onClick={onLoadAlpinePass}
              className="px-2 py-0.5 rounded bg-[#e88d2a] hover:bg-[#f29f3f] text-[#111d27] text-[10px] font-bold cursor-pointer"
            >
              Load Pass
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1.5 font-mono-num text-[10px]">
          <div className="rounded bg-[#14202a] p-1.5">
            <div className="text-[#9eb6cb]">Snow Cut</div>
            <div className="text-[#eef4f9] font-bold">{snowStats.clearedPercent.toFixed(1)}%</div>
          </div>
          <div className="rounded bg-[#14202a] p-1.5">
            <div className="text-[#9eb6cb]">Drifts</div>
            <div className="text-[#5dd39e] font-bold">
              {roadStats.clearedDrifts}/{roadStats.totalDrifts}
            </div>
          </div>
          <div className="rounded bg-[#14202a] p-1.5">
            <div className="text-[#9eb6cb]">Road Len</div>
            <div className="text-[#f7c883] font-bold">{roadStats.lengthMeters.toFixed(1)}m</div>
          </div>
        </div>
      </div>

      {/* Perlin Procedural Terrain Generator */}
      <div className="space-y-2.5 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#9eb6cb]">
            <Mountain className="w-3.5 h-3.5 text-[#5ec4f2]" />
            Perlin Heightmap
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-[#eef4f9]">
            <input
              type="checkbox"
              checked={terrainConfig.enabled}
              onChange={(e) => onUpdateTerrain({ enabled: e.target.checked })}
              className="accent-[#5ec4f2]"
            />
            Active
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <label className="flex-1 flex items-center gap-1.5 bg-[#0d1720] border border-white/10 rounded px-2 py-1">
            <span className="text-[10px] text-[#9eb6cb]">Seed</span>
            <input
              type="number"
              value={terrainConfig.seed}
              onChange={(e) => onUpdateTerrain({ seed: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
              className="w-full bg-transparent font-mono-num text-[11px] text-[#eef4f9] focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => onUpdateTerrain({ seed: Math.floor(Math.random() * 90000) + 1000 })}
            title="Randomize Perlin Seed"
            className="p-1.5 rounded bg-[#0d1720] hover:bg-white/10 border border-white/10 text-[#5ec4f2] cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
          </button>
          <select
            value={terrainConfig.resolution}
            onChange={(e) => onUpdateTerrain({ resolution: Number(e.target.value) })}
            aria-label="Terrain grid resolution"
            className="bg-[#0d1720] border border-white/10 rounded px-1.5 py-1 text-[10px] font-mono-num text-[#eef4f9]"
          >
            <option value={32}>32×32</option>
            <option value={48}>48×48</option>
            <option value={64}>64×64</option>
          </select>
        </div>

        <label className="block">
          <div className="flex justify-between text-[11px] text-[#9eb6cb] mb-0.5">
            <span>Amplitude (m)</span>
            <span className="font-mono-num text-[#eef4f9]">{terrainConfig.amplitude.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={2.8}
            step={0.05}
            value={terrainConfig.amplitude}
            onChange={(e) => onUpdateTerrain({ amplitude: Number(e.target.value) })}
            className="w-full accent-[#5ec4f2]"
          />
        </label>

        <label className="block">
          <div className="flex justify-between text-[11px] text-[#9eb6cb] mb-0.5">
            <span>Frequency</span>
            <span className="font-mono-num text-[#eef4f9]">{terrainConfig.frequency.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.08}
            max={0.6}
            step={0.02}
            value={terrainConfig.frequency}
            onChange={(e) => onUpdateTerrain({ frequency: Number(e.target.value) })}
            className="w-full accent-[#5ec4f2]"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <div className="flex justify-between text-[10px] text-[#9eb6cb] mb-0.5">
              <span>Octaves</span>
              <span className="font-mono-num text-[#eef4f9]">{terrainConfig.octaves}</span>
            </div>
            <input
              type="range"
              min={1}
              max={6}
              step={1}
              value={terrainConfig.octaves}
              onChange={(e) => onUpdateTerrain({ octaves: Number(e.target.value) })}
              className="w-full accent-[#5ec4f2]"
            />
          </label>
          <label className="block">
            <div className="flex justify-between text-[10px] text-[#9eb6cb] mb-0.5">
              <span>Ridge</span>
              <span className="font-mono-num text-[#eef4f9]">{terrainConfig.ridgeFactor.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={terrainConfig.ridgeFactor}
              onChange={(e) => onUpdateTerrain({ ridgeFactor: Number(e.target.value) })}
              className="w-full accent-[#5ec4f2]"
            />
          </label>
        </div>

        <label className="block">
          <div className="flex justify-between text-[10px] text-[#9eb6cb] mb-0.5">
            <span>Persistence</span>
            <span className="font-mono-num text-[#eef4f9]">{terrainConfig.persistence.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={0.85}
            step={0.02}
            value={terrainConfig.persistence}
            onChange={(e) => onUpdateTerrain({ persistence: Number(e.target.value) })}
            className="w-full accent-[#5ec4f2]"
          />
        </label>
      </div>

      {/* Snow Accumulation Layers */}
      <div className="space-y-2.5 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#9eb6cb]">
            <Snowflake className="w-3.5 h-3.5 text-[#dce8f2]" />
            Snow Layer
          </div>
          <button
            type="button"
            onClick={onResetSnow}
            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-[#eef4f9] inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            Refill
          </button>
        </div>

        <label className="block">
          <div className="flex justify-between text-[11px] text-[#9eb6cb] mb-0.5">
            <span>Snow Base Depth (m)</span>
            <span className="font-mono-num text-[#eef4f9]">{terrainConfig.snowBaseDepth.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={0.9}
            step={0.02}
            value={terrainConfig.snowBaseDepth}
            onChange={(e) => onUpdateTerrain({ snowBaseDepth: Number(e.target.value) })}
            className="w-full accent-[#dce8f2]"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <div className="flex justify-between text-[10px] text-[#9eb6cb] mb-0.5">
              <span>Snow Line</span>
              <span className="font-mono-num text-[#eef4f9]">{terrainConfig.snowLine.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={-0.6}
              max={1.8}
              step={0.05}
              value={terrainConfig.snowLine}
              onChange={(e) => onUpdateTerrain({ snowLine: Number(e.target.value) })}
              className="w-full accent-[#dce8f2]"
            />
          </label>
          <label className="block">
            <div className="flex justify-between text-[10px] text-[#9eb6cb] mb-0.5">
              <span>Snowfall</span>
              <span className="font-mono-num text-[#eef4f9]">{terrainConfig.snowfallRate.toFixed(3)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={0.05}
              step={0.005}
              value={terrainConfig.snowfallRate}
              onChange={(e) => onUpdateTerrain({ snowfallRate: Number(e.target.value) })}
              className="w-full accent-[#dce8f2]"
            />
          </label>
        </div>
      </div>

      {/* Spline Road Generator & Drift Mechanics */}
      <div className="space-y-2.5 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#9eb6cb]">
            <Route className="w-3.5 h-3.5 text-[#f7c883]" />
            Spline Road
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1 cursor-pointer text-[10px] text-[#c6d8e7]">
              <input
                type="checkbox"
                checked={roadConfig.closed}
                onChange={(e) => onUpdateRoad({ closed: e.target.checked })}
                className="accent-[#e88d2a]"
              />
              Loop
            </label>
            <label className="flex items-center gap-1 cursor-pointer text-[11px] font-semibold text-[#eef4f9]">
              <input
                type="checkbox"
                checked={roadConfig.enabled}
                onChange={(e) => onUpdateRoad({ enabled: e.target.checked })}
                className="accent-[#e88d2a]"
              />
              Active
            </label>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <div className="flex justify-between text-[10px] text-[#9eb6cb] mb-0.5">
              <span>Width (m)</span>
              <span className="font-mono-num text-[#eef4f9]">{roadConfig.roadWidth.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={1.0}
              max={3.2}
              step={0.1}
              value={roadConfig.roadWidth}
              onChange={(e) => onUpdateRoad({ roadWidth: Number(e.target.value) })}
              className="w-full accent-[#e88d2a]"
            />
          </label>
          <label className="block">
            <div className="flex justify-between text-[10px] text-[#9eb6cb] mb-0.5">
              <span>Drifts</span>
              <span className="font-mono-num text-[#eef4f9]">{roadConfig.driftCount}</span>
            </div>
            <input
              type="range"
              min={0}
              max={16}
              step={1}
              value={roadConfig.driftCount}
              onChange={(e) => onUpdateRoad({ driftCount: Number(e.target.value) })}
              className="w-full accent-[#e88d2a]"
            />
          </label>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold text-[#9eb6cb]">
            Waypoints ({roadConfig.controlPoints.length})
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onResetDrifts}
              className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-[#eef4f9] cursor-pointer"
            >
              Reset Drifts
            </button>
            <button
              type="button"
              onClick={handleAddPoint}
              className="px-2 py-0.5 rounded bg-[#f7c883]/20 hover:bg-[#f7c883]/35 text-[#f7c883] text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Pt
            </button>
          </div>
        </div>

        <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
          {roadConfig.controlPoints.map((pt, idx) => (
            <div
              key={idx}
              className="rounded bg-[#0d1720] border border-white/10 px-2 py-1 flex items-center gap-1.5 font-mono-num text-[10px]"
            >
              <span className="text-[#f7c883] w-4 shrink-0">P{idx + 1}</span>
              <input
                type="number"
                step={0.2}
                min={-5.5}
                max={5.5}
                value={Number(pt.x.toFixed(2))}
                onChange={(e) => handlePointChange(idx, 'x', Number(e.target.value))}
                aria-label={`Waypoint ${idx + 1} X`}
                className="w-14 rounded bg-[#14202a] px-1 py-0.5 text-[#eef4f9]"
              />
              <input
                type="number"
                step={0.2}
                min={-5.5}
                max={5.5}
                value={Number(pt.z.toFixed(2))}
                onChange={(e) => handlePointChange(idx, 'z', Number(e.target.value))}
                aria-label={`Waypoint ${idx + 1} Z`}
                className="w-14 rounded bg-[#14202a] px-1 py-0.5 text-[#eef4f9]"
              />
              {roadConfig.controlPoints.length > 2 && (
                <button
                  type="button"
                  onClick={() => handleRemovePoint(idx)}
                  aria-label={`Remove waypoint ${idx + 1}`}
                  className="ml-auto p-0.5 text-[#9eb6cb] hover:text-[#f59d7a] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
