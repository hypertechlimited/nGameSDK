import React, { useState } from 'react';
import {
  Camera,
  Check,
  Layers,
  MonitorPlay,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  formatRuleSummary,
  PHYSICAL_MATERIAL_LIST,
  type AddRuleInput,
  type CameraRigConfig,
  type GameGoalConfig,
  type GameHudConfig,
  type GameRule,
  type GoalStatus,
  type PhysicalMaterialId,
  type RuleActionKind,
  type RuleEventKind,
  type TriggerZone,
} from '../../engine';
import type { HierarchyRow } from './types';

type RulesSubTab = 'rules' | 'hud' | 'camera' | 'levels';

interface RulesPanelProps {
  rules: GameRule[];
  triggers: TriggerZone[];
  rows: HierarchyRow[];
  goalConfig: GameGoalConfig;
  hudConfig: GameHudConfig;
  cameraRig: CameraRigConfig;
  levels: Array<{ id: string; name: string }>;
  activeLevelIndex: number;
  score: number;
  elapsedSec: number;
  goalStatus: GoalStatus;
  onAddRule: (input: AddRuleInput) => void;
  onToggleRule: (id: number, enabled: boolean) => void;
  onRemoveRule: (id: number) => void;
  onUpdateGoal: (patch: Partial<GameGoalConfig>) => void;
  onResetScore: () => void;
  onUpdateHud: (patch: Partial<GameHudConfig>) => void;
  onUpdateCameraRig: (patch: Partial<CameraRigConfig>) => void;
  onTestShake: () => void;
  onSaveCurrentLevel: () => void;
  onAddLevelFromCurrent: (name?: string) => void;
  onSwitchLevel: (index: number) => void;
  onDeleteLevel: (index: number) => void;
  onRenameLevel: (index: number, name: string) => void;
  onNextLevel: () => void;
}

export const RulesPanel: React.FC<RulesPanelProps> = ({
  rules,
  triggers,
  rows,
  goalConfig,
  hudConfig,
  cameraRig,
  levels,
  activeLevelIndex,
  score,
  elapsedSec,
  goalStatus,
  onAddRule,
  onToggleRule,
  onRemoveRule,
  onUpdateGoal,
  onResetScore,
  onUpdateHud,
  onUpdateCameraRig,
  onTestShake,
  onSaveCurrentLevel,
  onAddLevelFromCurrent,
  onSwitchLevel,
  onDeleteLevel,
  onRenameLevel,
  onNextLevel,
}) => {
  const [subTab, setSubTab] = useState<RulesSubTab>('rules');
  const [when, setWhen] = useState<RuleEventKind>('trigger_enter');
  const [then, setThen] = useState<RuleActionKind>('score_add');
  const [filterId, setFilterId] = useState<number>(0);
  const [value, setValue] = useState<number>(15);
  const [materialId, setMaterialId] = useState<PhysicalMaterialId>('energy');
  const [intervalTicks, setIntervalTicks] = useState<number>(90);
  const [newLevelName, setNewLevelName] = useState('');

  const handleCreate = () => {
    onAddRule({
      when,
      then,
      filterId: when === 'trigger_enter' ? filterId : 0,
      intervalTicks,
      value,
      materialId,
    });
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Compact Sub-navigation Bar */}
      <div className="px-4 py-1.5 border-b border-white/10 bg-[#0b131b] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'rules', label: `Rules & Goals (${rules.length})`, icon: Trophy },
              { id: 'hud', label: 'HUD & Title Screen', icon: MonitorPlay },
              { id: 'camera', label: 'Camera Rig & Shake', icon: Camera },
              { id: 'levels', label: `Levels (${levels.length || 1})`, icon: Layers },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`h-6 px-2.5 rounded-md text-[10px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  active ? 'bg-[#1c3142] text-[#f7c883]' : 'text-[#9eb6cb] hover:text-[#eef4f9]'
                }`}
              >
                <Icon className="w-3 h-3" />
                {t.label}
              </button>
            );
          })}
        </div>
        <span className="hidden md:inline text-[10px] font-mono-num text-[#9eb6cb]">
          {hudConfig.title} · {levels.length > 0 ? `L${activeLevelIndex + 1}/${levels.length}` : 'Single Level'}
        </span>
      </div>

      {/* Sub-tab 1: Rules & Goals */}
      {subTab === 'rules' && (
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-2.5 grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4 rounded-lg bg-[#0c1620] border border-white/12 p-2.5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#eef4f9]">
                <Trophy className="w-3.5 h-3.5 text-[#f7c883]" />
                Win / Lose Goal
              </div>
              <label className="flex items-center gap-1.5 text-[10px] text-[#c6d8e7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={goalConfig.enabled}
                  onChange={(e) => onUpdateGoal({ enabled: e.target.checked })}
                  className="accent-[#5dd39e]"
                />
                Active
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-0.5">
                Target Score
                <input
                  type="number"
                  min={10}
                  max={5000}
                  value={goalConfig.targetScore}
                  onChange={(e) =>
                    onUpdateGoal({ targetScore: Math.max(10, Number(e.target.value) || 100) })
                  }
                  className="rounded bg-[#14202a] border border-white/15 px-1.5 py-1 font-mono-num text-[11px] text-[#eef4f9]"
                />
              </label>
              <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-0.5">
                Time Limit (s)
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={goalConfig.timeLimitSec}
                  onChange={(e) =>
                    onUpdateGoal({ timeLimitSec: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="rounded bg-[#14202a] border border-white/15 px-1.5 py-1 font-mono-num text-[11px] text-[#eef4f9]"
                />
              </label>
            </div>

            <div className="flex items-center justify-between text-[10px] font-mono-num pt-1 border-t border-white/10">
              <span className="text-[#f7c883]">
                Score {score}
                {goalConfig.enabled ? ` / ${goalConfig.targetScore}` : ''} · {elapsedSec.toFixed(1)}s
              </span>
              <div className="flex items-center gap-1.5">
                <span
                  className={`font-bold uppercase ${
                    goalStatus === 'won'
                      ? 'text-[#5dd39e]'
                      : goalStatus === 'lost'
                      ? 'text-[#f59d7a]'
                      : 'text-[#9eb6cb]'
                  }`}
                >
                  {goalStatus}
                </span>
                <button
                  type="button"
                  onClick={onResetScore}
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[#eef4f9] cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 flex flex-col gap-2 min-h-0">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#0c1620] border border-white/12 p-2">
              <span className="text-[10px] font-bold uppercase text-[#5ec4f2]">When</span>
              <select
                value={when}
                onChange={(e) => setWhen(e.target.value as RuleEventKind)}
                className="rounded bg-[#14202a] border border-white/15 px-1.5 py-1 text-[10px] text-[#eef4f9]"
              >
                <option value="trigger_enter">Trigger Enter</option>
                <option value="collision_heavy">Heavy Collision</option>
                <option value="key_space">Space Key</option>
                <option value="tick_interval">Every N Ticks</option>
              </select>

              {when === 'trigger_enter' && (
                <select
                  value={filterId}
                  onChange={(e) => setFilterId(Number(e.target.value))}
                  className="rounded bg-[#14202a] border border-white/15 px-1.5 py-1 text-[10px] text-[#eef4f9]"
                >
                  <option value={0}>Any Trigger</option>
                  {triggers.map((z) => (
                    <option key={z.id} value={z.id}>
                      #{z.id} {z.label}
                    </option>
                  ))}
                </select>
              )}

              {when === 'tick_interval' && (
                <input
                  type="number"
                  min={10}
                  max={600}
                  value={intervalTicks}
                  onChange={(e) => setIntervalTicks(Math.max(10, Number(e.target.value) || 90))}
                  className="w-16 rounded bg-[#14202a] border border-white/15 px-1.5 py-1 font-mono-num text-[10px] text-[#eef4f9]"
                  aria-label="Interval ticks"
                />
              )}

              <span className="text-[10px] font-bold uppercase text-[#e88d2a]">Then</span>
              <select
                value={then}
                onChange={(e) => setThen(e.target.value as RuleActionKind)}
                className="rounded bg-[#14202a] border border-white/15 px-1.5 py-1 text-[10px] text-[#eef4f9]"
              >
                <option value="score_add">Add Score</option>
                <option value="impulse_up">Boost Up</option>
                <option value="emit_burst">Emit Burst</option>
                <option value="swap_material">Swap Material</option>
                <option value="next_level">Next Level</option>
                <option value="win_game">Win Game</option>
                <option value="lose_game">Lose Game</option>
              </select>

              {then === 'swap_material' ? (
                <select
                  value={materialId}
                  onChange={(e) => setMaterialId(e.target.value as PhysicalMaterialId)}
                  className="rounded bg-[#14202a] border border-white/15 px-1.5 py-1 text-[10px] text-[#eef4f9]"
                >
                  {PHYSICAL_MATERIAL_LIST.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              ) : then !== 'win_game' && then !== 'lose_game' && then !== 'next_level' ? (
                <input
                  type="number"
                  value={value}
                  onChange={(e) => setValue(Number(e.target.value) || 0)}
                  className="w-16 rounded bg-[#14202a] border border-white/15 px-1.5 py-1 font-mono-num text-[10px] text-[#eef4f9]"
                  aria-label="Rule action value"
                />
              ) : null}

              <button
                type="button"
                onClick={handleCreate}
                className="ml-auto px-2.5 py-1 rounded bg-[#5dd39e] hover:bg-[#71dfa9] text-[#0c1620] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Add Rule
              </button>
            </div>

            <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-1.5">
              {rules.length === 0 ? (
                <div className="col-span-full text-[11px] text-[#9eb6cb] px-2 py-3 text-center rounded-lg border border-dashed border-white/12">
                  No rules yet. Pick a starter scene or add a When → Then rule above.
                </div>
              ) : (
                rules.map((r) => (
                  <div
                    key={r.id}
                    className={`rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 text-[11px] ${
                      r.enabled ? 'bg-[#14202a] border-white/12' : 'bg-[#0d1720] border-white/5 opacity-55'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={r.enabled}
                        onChange={(e) => onToggleRule(r.id, e.target.checked)}
                        className="accent-[#5ec4f2] cursor-pointer"
                        aria-label={`Toggle ${r.name}`}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-[#eef4f9] truncate">{formatRuleSummary(r)}</div>
                        <div className="text-[9px] font-mono-num text-[#9eb6cb]">
                          {r.name} · fired {r.fireCount}×
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveRule(r.id)}
                      aria-label={`Remove ${r.name}`}
                      className="p-1 rounded hover:bg-white/10 text-[#f59d7a] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 2: HUD & Title Screen Editor */}
      {subTab === 'hud' && (
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-2.5 grid grid-cols-1 lg:grid-cols-12 gap-3 text-[11px]">
          <div className="lg:col-span-8 rounded-lg bg-[#0c1620] border border-white/12 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-1">
              Game Title
              <input
                type="text"
                maxLength={60}
                value={hudConfig.title}
                onChange={(e) => onUpdateHud({ title: e.target.value })}
                className="rounded bg-[#14202a] border border-white/15 px-2 py-1 text-[11px] text-[#eef4f9]"
              />
            </label>
            <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-1">
              Subtitle
              <input
                type="text"
                maxLength={80}
                value={hudConfig.subtitle}
                onChange={(e) => onUpdateHud({ subtitle: e.target.value })}
                className="rounded bg-[#14202a] border border-white/15 px-2 py-1 text-[11px] text-[#eef4f9]"
              />
            </label>
            <label className="text-[10px] text-[#9eb6cb] sm:col-span-2 flex flex-col gap-1">
              Player Instructions
              <input
                type="text"
                maxLength={120}
                value={hudConfig.instructions}
                onChange={(e) => onUpdateHud({ instructions: e.target.value })}
                className="rounded bg-[#14202a] border border-white/15 px-2 py-1 text-[11px] text-[#eef4f9]"
              />
            </label>
            <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-1">
              Start Button Label
              <input
                type="text"
                maxLength={24}
                value={hudConfig.startButtonLabel}
                onChange={(e) => onUpdateHud({ startButtonLabel: e.target.value })}
                className="rounded bg-[#14202a] border border-white/15 px-2 py-1 text-[11px] text-[#eef4f9]"
              />
            </label>
            <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-1">
              Accent Color
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={hudConfig.accentColor}
                  onChange={(e) => onUpdateHud({ accentColor: e.target.value })}
                  className="h-7 w-10 rounded bg-[#14202a] border border-white/15 cursor-pointer"
                />
                <input
                  type="text"
                  value={hudConfig.accentColor}
                  onChange={(e) => onUpdateHud({ accentColor: e.target.value })}
                  className="flex-1 rounded bg-[#14202a] border border-white/15 px-2 py-1 font-mono-num text-[11px] text-[#eef4f9]"
                />
              </div>
            </label>
            <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-1">
              Win Banner Title
              <input
                type="text"
                maxLength={40}
                value={hudConfig.winTitle}
                onChange={(e) => onUpdateHud({ winTitle: e.target.value })}
                className="rounded bg-[#14202a] border border-white/15 px-2 py-1 text-[11px] text-[#5dd39e]"
              />
            </label>
            <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-1">
              Lose Banner Title
              <input
                type="text"
                maxLength={40}
                value={hudConfig.loseTitle}
                onChange={(e) => onUpdateHud({ loseTitle: e.target.value })}
                className="rounded bg-[#14202a] border border-white/15 px-2 py-1 text-[11px] text-[#f59d7a]"
              />
            </label>
          </div>

          <div className="lg:col-span-4 rounded-lg bg-[#0c1620] border border-white/12 p-3 flex flex-col justify-between gap-2.5">
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-[#eef4f9]">HUD Visibility & Preview</div>
              <label className="flex items-center justify-between text-[10px] text-[#c6d8e7] cursor-pointer">
                <span>Show Title Screen in Player & Export</span>
                <input
                  type="checkbox"
                  checked={hudConfig.showTitleScreen}
                  onChange={(e) => onUpdateHud({ showTitleScreen: e.target.checked })}
                  className="accent-[#e88d2a]"
                />
              </label>
              <label className="flex items-center justify-between text-[10px] text-[#c6d8e7] cursor-pointer">
                <span>Show Score Counter</span>
                <input
                  type="checkbox"
                  checked={hudConfig.showScore}
                  onChange={(e) => onUpdateHud({ showScore: e.target.checked })}
                  className="accent-[#5dd39e]"
                />
              </label>
              <label className="flex items-center justify-between text-[10px] text-[#c6d8e7] cursor-pointer">
                <span>Show Countdown Timer</span>
                <input
                  type="checkbox"
                  checked={hudConfig.showTimer}
                  onChange={(e) => onUpdateHud({ showTimer: e.target.checked })}
                  className="accent-[#5ec4f2]"
                />
              </label>
            </div>

            <div className="rounded-lg border border-white/12 bg-[#111d29] p-2.5 text-center space-y-1">
              <div className="text-xs font-bold text-[#eef4f9] truncate">{hudConfig.title}</div>
              <div className="text-[10px] text-[#9eb6cb] truncate">{hudConfig.subtitle}</div>
              <span
                style={{ backgroundColor: hudConfig.accentColor }}
                className="inline-block mt-1 px-3 py-1 rounded text-[10px] font-bold text-[#0c1620]"
              >
                {hudConfig.startButtonLabel || 'Play Game'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 3: Camera Rig & Trauma Screen Shake */}
      {subTab === 'camera' && (
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-2.5 grid grid-cols-1 lg:grid-cols-12 gap-3 text-[11px]">
          <div className="lg:col-span-6 rounded-lg bg-[#0c1620] border border-white/12 p-3 space-y-2.5">
            <div className="text-[11px] font-bold text-[#eef4f9] flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5 text-[#5ec4f2]" />
              Play-Mode Follow Camera
            </div>
            <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-1">
              Follow Target Entity (active during Play & HTML Export)
              <select
                value={cameraRig.followEntityId ?? ''}
                onChange={(e) =>
                  onUpdateCameraRig({
                    followEntityId: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                className="rounded bg-[#14202a] border border-white/15 px-2 py-1 text-[11px] text-[#eef4f9]"
              >
                <option value="">Static Arena Camera (None)</option>
                {rows.map((r) => (
                  <option key={r.id} value={r.id}>
                    #{r.id} {r.name} ({r.tag})
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-3 gap-2">
              <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-1">
                <span>Smooth ({cameraRig.followSmoothing.toFixed(0)})</span>
                <input
                  type="range"
                  min={1}
                  max={25}
                  step={1}
                  value={cameraRig.followSmoothing}
                  onChange={(e) => onUpdateCameraRig({ followSmoothing: Number(e.target.value) })}
                  className="accent-[#5ec4f2]"
                />
              </label>
              <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-1">
                <span>Zoom ({cameraRig.zoom.toFixed(2)}x)</span>
                <input
                  type="range"
                  min={0.6}
                  max={2.2}
                  step={0.05}
                  value={cameraRig.zoom}
                  onChange={(e) => onUpdateCameraRig({ zoom: Number(e.target.value) })}
                  className="accent-[#5ec4f2]"
                />
              </label>
              <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-1">
                <span>Offset Y ({cameraRig.offsetY.toFixed(1)}m)</span>
                <input
                  type="range"
                  min={-2}
                  max={4}
                  step={0.1}
                  value={cameraRig.offsetY}
                  onChange={(e) => onUpdateCameraRig({ offsetY: Number(e.target.value) })}
                  className="accent-[#5ec4f2]"
                />
              </label>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-lg bg-[#0c1620] border border-white/12 p-3 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-bold text-[#eef4f9] flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#f7c883]" />
                Trauma Screen Shake Rig
              </div>
              <label className="flex items-center gap-1.5 text-[10px] text-[#c6d8e7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={cameraRig.shakeEnabled}
                  onChange={(e) => onUpdateCameraRig({ shakeEnabled: e.target.checked })}
                  className="accent-[#e88d2a]"
                />
                Enabled
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-1">
                <span>Shake Intensity ({cameraRig.shakeIntensity.toFixed(2)}x)</span>
                <input
                  type="range"
                  min={0.1}
                  max={2.5}
                  step={0.05}
                  value={cameraRig.shakeIntensity}
                  onChange={(e) => onUpdateCameraRig({ shakeIntensity: Number(e.target.value) })}
                  className="accent-[#e88d2a]"
                />
              </label>
              <label className="text-[10px] text-[#9eb6cb] flex flex-col gap-1">
                <span>Trauma Decay ({cameraRig.shakeDecay.toFixed(1)}/s)</span>
                <input
                  type="range"
                  min={0.8}
                  max={8}
                  step={0.2}
                  value={cameraRig.shakeDecay}
                  onChange={(e) => onUpdateCameraRig({ shakeDecay: Number(e.target.value) })}
                  className="accent-[#e88d2a]"
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
              <span className="text-[10px] text-[#9eb6cb]">
                Triggers on heavy impacts & via <code className="text-[#5ec4f2]">world.shakeCamera()</code>
              </span>
              <button
                type="button"
                onClick={onTestShake}
                className="px-2.5 py-1 rounded bg-[#e88d2a] hover:bg-[#f29f3f] text-[#0c1620] text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Sparkles className="w-3 h-3" />
                Test Shake
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 4: Multi-Level Scene Transitions */}
      {subTab === 'levels' && (
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-2.5 flex flex-col gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[#0c1620] border border-white/12 p-2">
            <input
              type="text"
              value={newLevelName}
              onChange={(e) => setNewLevelName(e.target.value)}
              placeholder={`Level ${levels.length + 1} name...`}
              className="w-44 rounded bg-[#14202a] border border-white/15 px-2 py-1 text-[11px] text-[#eef4f9]"
            />
            <button
              type="button"
              onClick={() => {
                onAddLevelFromCurrent(newLevelName.trim() || undefined);
                setNewLevelName('');
              }}
              className="px-2.5 py-1 rounded bg-[#5dd39e] hover:bg-[#71dfa9] text-[#0c1620] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add Level from Current
            </button>
            <button
              type="button"
              onClick={onSaveCurrentLevel}
              className="px-2.5 py-1 rounded bg-[#1c3142] hover:bg-[#274359] text-[#eef4f9] text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3 h-3 text-[#5ec4f2]" />
              Update Active Level
            </button>
            {levels.length > 1 && (
              <button
                type="button"
                onClick={onNextLevel}
                className="ml-auto px-2.5 py-1 rounded bg-[#e88d2a]/20 hover:bg-[#e88d2a]/35 border border-[#e88d2a]/40 text-[#f7c883] text-[10px] font-bold cursor-pointer"
              >
                Next Level →
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {levels.length === 0 ? (
              <div className="col-span-full text-[11px] text-[#9eb6cb] p-3 text-center rounded-lg border border-dashed border-white/12">
                Single-level project. Click <strong className="text-[#eef4f9]">Add Level from Current</strong> to save Level 1 and branch Level 2, then connect a <code className="text-[#f7c883]">Then → Next Level</code> rule or <code className="text-[#5ec4f2]">world.nextLevel()</code> script!
              </div>
            ) : (
              levels.map((lvl, idx) => {
                const isActive = idx === activeLevelIndex;
                return (
                  <div
                    key={lvl.id}
                    className={`rounded-lg p-2 border flex items-center justify-between gap-2 ${
                      isActive ? 'bg-[#192c3c] border-[#5ec4f2]/55' : 'bg-[#111d27] border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <span className="font-mono-num text-[10px] font-bold text-[#5ec4f2] shrink-0">
                        L{idx + 1}
                      </span>
                      <input
                        type="text"
                        value={lvl.name}
                        onChange={(e) => onRenameLevel(idx, e.target.value)}
                        className="min-w-0 flex-1 bg-transparent border-b border-transparent focus:border-white/30 text-[11px] font-semibold text-[#eef4f9] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSwitchLevel(idx)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          isActive
                            ? 'bg-[#5ec4f2] text-[#0c1620]'
                            : 'bg-white/10 hover:bg-white/20 text-[#eef4f9]'
                        }`}
                      >
                        {isActive ? 'Active' : 'Load'}
                      </button>
                      {levels.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteLevel(idx)}
                          aria-label={`Delete ${lvl.name}`}
                          className="p-1 rounded hover:bg-white/10 text-[#f59d7a] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

