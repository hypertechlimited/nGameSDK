import React from 'react';
import {
  Activity,
  Bookmark,
  Link2,
  Radio,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  PHYSICAL_MATERIAL_LIST,
  getMaterial,
  type AnimationPresetId,
  type EntityBehaviorState,
  type JointKind,
  type ParticlePreset,
  type PhysicalMaterialId,
  type RoadConfig,
  type TerrainConfig,
  type TriggerAction,
} from '../../engine';
import { TerrainRoadPanel } from './TerrainRoadPanel';
import type { EngineUiSnapshot, HierarchyRow, InspectorTab, ShapeKind } from './types';

const BEHAVIOR_STATES: EntityBehaviorState[] = ['idle', 'patrol', 'active', 'bounce', 'stun'];
const ANIM_PRESETS: AnimationPresetId[] = ['bob', 'spin', 'pendulum', 'hop'];

interface InspectorSidebarProps {
  openDrawer: boolean;
  showDesktop?: boolean;
  width?: number;
  onCloseDrawer?: () => void;
  inspectorTab: InspectorTab;
  onSetInspectorTab: (tab: InspectorTab) => void;
  snap: EngineUiSnapshot;
  parentCandidates: HierarchyRow[];
  parentError: string | null;
  jointTargetId: string;
  onSetJointTargetId: (id: string) => void;
  jointKind: JointKind;
  onSetJointKind: (kind: JointKind) => void;
  triggerAction: TriggerAction;
  onSetTriggerAction: (act: TriggerAction) => void;
  burstPreset: ParticlePreset;
  onSetBurstPreset: (p: ParticlePreset) => void;
  onSavePrefab: () => void;
  onDeleteEntity: (id: number) => void;
  onUpdateTransform: (field: 'x' | 'y' | 'z' | 'angle', value: number) => void;
  onChangeParent: (rawVal: string) => void;
  onBindModel: (modelAssetId: string | undefined) => void;
  onSetMaterial: (id: number, matId: PhysicalMaterialId) => void;
  onChangeShape: (shape: ShapeKind) => void;
  onChangeRadius: (radius: number) => void;
  onSetStatic: (id: number, isStatic: boolean) => void;
  onImpulse: (id: number, vx: number, vy: number) => void;
  onForceFsm: (state: EntityBehaviorState) => void;
  onAttachAnim: (preset: AnimationPresetId) => void;
  onRemoveAnim: (trackId: number) => void;
  onAddJoint: () => void;
  onRemoveJoint: (jointId: number) => void;
  onAddTriggerAtSelected: () => void;
  onRemoveTrigger: (triggerId: number) => void;
  onEmitBurst: (x: number, y: number, preset: ParticlePreset) => void;
  onCastHorizontalRay: (y: number) => void;
  onUpdateTerrain: (patch: Partial<TerrainConfig>) => void;
  onUpdateRoad: (patch: Partial<RoadConfig>) => void;
  onResetSnow: () => void;
  onResetDrifts: () => void;
  onLoadAlpinePass: () => void;
}

export const InspectorSidebar: React.FC<InspectorSidebarProps> = ({
  openDrawer,
  showDesktop = true,
  width = 292,
  onCloseDrawer,
  inspectorTab,
  onSetInspectorTab,
  snap,
  parentCandidates,
  parentError,
  jointTargetId,
  onSetJointTargetId,
  jointKind,
  onSetJointKind,
  triggerAction,
  onSetTriggerAction,
  burstPreset,
  onSetBurstPreset,
  onSavePrefab,
  onDeleteEntity,
  onUpdateTransform,
  onChangeParent,
  onBindModel,
  onSetMaterial,
  onChangeShape,
  onChangeRadius,
  onSetStatic,
  onImpulse,
  onForceFsm,
  onAttachAnim,
  onRemoveAnim,
  onAddJoint,
  onRemoveJoint,
  onAddTriggerAtSelected,
  onRemoveTrigger,
  onEmitBurst,
  onCastHorizontalRay,
  onUpdateTerrain,
  onUpdateRoad,
  onResetSnow,
  onResetDrifts,
  onLoadAlpinePass,
}) => {
  const sel = snap.selected;
  const selMat = sel ? getMaterial(sel.materialId) : null;

  return (
    <aside
      style={{ width: openDrawer ? 288 : width }}
      className={`${
        openDrawer
          ? 'fixed lg:static inset-y-12 right-0 z-30 flex shadow-2xl'
          : showDesktop
          ? 'hidden lg:flex'
          : 'hidden'
      } shrink-0 bg-[#0f1822] border-l border-white/10 flex-col min-h-0`}
    >
      {sel ? (
        <div className="px-3.5 py-2.5 border-b border-white/10 flex items-start justify-between gap-2 bg-[#0b131b]">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-sm text-[#eef4f9] truncate">{sel.name}</h2>
            <div className="text-[11px] font-mono-num text-[#9eb6cb]">
              #{sel.id} · {sel.tag} · {sel.isStatic ? 'static' : 'dynamic'}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onSavePrefab}
              title="Save entity as Prefab"
              aria-label="Save as Prefab"
              className="p-1.5 rounded-md bg-white/5 hover:bg-white/15 text-[#f7c883] cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteEntity(sel.id)}
              aria-label="Delete selected entity"
              className="p-1.5 rounded-md bg-white/5 hover:bg-white/15 text-[#9eb6cb] hover:text-[#eef4f9] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            {openDrawer && onCloseDrawer && (
              <button
                type="button"
                onClick={onCloseDrawer}
                aria-label="Close Inspector Drawer"
                className="lg:hidden p-1.5 rounded-md hover:bg-white/10 text-[#9eb6cb] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 bg-[#0b131b]">
          <div>
            <h2 className="font-display font-bold text-sm text-[#eef4f9]">World &amp; Terrain</h2>
            <div className="text-[11px] text-[#9eb6cb]">Perlin heightmap &amp; spline roads</div>
          </div>
          {openDrawer && onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="Close Inspector Drawer"
              className="lg:hidden p-1.5 rounded-md hover:bg-white/10 text-[#9eb6cb] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="px-2 py-2 border-b border-white/10 grid grid-cols-5 gap-1 bg-[#0d1720]">
        {([
          { id: 'transform', label: 'Xform' },
          { id: 'physics', label: 'Phys' },
          { id: 'logic', label: 'Logic' },
          { id: 'fx', label: 'FX/Rig' },
          { id: 'terrain', label: 'Terrain' },
        ] as Array<{ id: InspectorTab; label: string }>).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSetInspectorTab(tab.id)}
            className={`py-1.5 rounded-md text-[10px] font-bold cursor-pointer whitespace-nowrap ${
              inspectorTab === tab.id ? 'bg-[#1c3142] text-[#f7c883]' : 'text-[#9eb6cb] hover:text-[#eef4f9]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs">
        {inspectorTab === 'terrain' ? (
          <TerrainRoadPanel
            terrainConfig={snap.terrainConfig}
            snowStats={snap.snowStats}
            roadConfig={snap.roadConfig}
            roadStats={snap.roadStats}
            onUpdateTerrain={onUpdateTerrain}
            onUpdateRoad={onUpdateRoad}
            onResetSnow={onResetSnow}
            onResetDrifts={onResetDrifts}
            onLoadAlpinePass={onLoadAlpinePass}
          />
        ) : !sel ? (
          <div className="text-xs text-[#9eb6cb]">Select an entity from Hierarchy or Viewport, or open Terrain.</div>
        ) : (
          <>
            {inspectorTab === 'transform' && (
              <>
                <div className="space-y-2.5">
                  <label className="block">
                    <div className="flex justify-between text-[11px] text-[#9eb6cb] mb-1">
                      <span>Local X (m)</span>
                      <span className="font-mono-num text-[#eef4f9]">{sel.localX.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={-5}
                      max={5}
                      step={0.05}
                      value={Math.max(-5, Math.min(5, sel.localX))}
                      onChange={(e) => onUpdateTransform('x', Number(e.target.value))}
                      className="w-full accent-[#e88d2a]"
                    />
                  </label>
                  <label className="block">
                    <div className="flex justify-between text-[11px] text-[#9eb6cb] mb-1">
                      <span>Local Y (m)</span>
                      <span className="font-mono-num text-[#eef4f9]">{sel.localY.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={6}
                      step={0.05}
                      value={Math.max(0, Math.min(6, sel.localY))}
                      onChange={(e) => onUpdateTransform('y', Number(e.target.value))}
                      className="w-full accent-[#e88d2a]"
                    />
                  </label>
                  <label className="block">
                    <div className="flex justify-between text-[11px] text-[#9eb6cb] mb-1">
                      <span>Local Z (m)</span>
                      <span className="font-mono-num text-[#eef4f9]">{sel.localZ.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={-5}
                      max={5}
                      step={0.05}
                      value={Math.max(-5, Math.min(5, sel.localZ))}
                      onChange={(e) => onUpdateTransform('z', Number(e.target.value))}
                      className="w-full accent-[#e88d2a]"
                    />
                  </label>
                  <label className="block">
                    <div className="flex justify-between text-[11px] text-[#9eb6cb] mb-1">
                      <span>Rotation (rad)</span>
                      <span className="font-mono-num text-[#eef4f9]">{sel.localRotY.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={-3.14}
                      max={3.14}
                      step={0.05}
                      value={((sel.localRotY + Math.PI) % (Math.PI * 2)) - Math.PI}
                      onChange={(e) => onUpdateTransform('angle', Number(e.target.value))}
                      className="w-full accent-[#5ec4f2]"
                    />
                  </label>
                </div>

                <div className="pt-3 border-t border-white/10 space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9eb6cb]">
                    World Resolved
                  </div>
                  <div className="font-mono-num text-[11px] text-[#c6d8e7]">
                    X {sel.worldX.toFixed(2)} · Y {sel.worldY.toFixed(2)} · Z {sel.localZ.toFixed(2)} · R {sel.worldRotY.toFixed(2)}
                  </div>
                </div>

                <div className="pt-3 border-t border-white/10 space-y-2">
                  <label className="block">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#9eb6cb]">
                      Parent Node
                    </span>
                    <select
                      value={sel.parentId ?? ''}
                      onChange={(e) => onChangeParent(e.target.value)}
                      className="mt-1.5 w-full rounded-lg bg-[#0d1720] border border-white/15 px-2.5 py-2 text-xs text-[#eef4f9]"
                    >
                      <option value="">None (Root World)</option>
                      {parentCandidates.map((p) => (
                        <option key={p.id} value={p.id}>
                          #{p.id} {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {parentError && (
                    <div className="text-[11px] text-[#f59d7a] bg-[#3a1f1b] border border-[#f59d7a]/30 rounded-md px-2.5 py-1.5">
                      {parentError}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-white/10 space-y-1.5">
                  <label className="block">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#9eb6cb]">
                      3D Model (glTF / GLB)
                    </span>
                    <select
                      value={sel.modelAssetId ?? ''}
                      onChange={(e) => onBindModel(e.target.value || undefined)}
                      className="mt-1.5 w-full rounded-lg bg-[#0d1720] border border-white/15 px-2.5 py-2 text-xs text-[#eef4f9]"
                    >
                      <option value="">Primitive ({sel.shape})</option>
                      {snap.modelAssets.map((mdl) => (
                        <option key={mdl.id} value={mdl.id}>
                          {mdl.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </>
            )}

            {inspectorTab === 'physics' && (
              <>
                <div className="space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9eb6cb]">
                    Material Preset
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PHYSICAL_MATERIAL_LIST.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSetMaterial(sel.id, m.id)}
                        className={`px-2 py-1.5 rounded-lg border text-left flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold ${
                          m.id === sel.materialId
                            ? 'bg-[#1c3142] border-[#f7c883]/70 text-[#eef4f9]'
                            : 'bg-[#0d1720] border-white/10 text-[#c6d8e7] hover:border-white/25'
                        }`}
                      >
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                        <span className="truncate">{m.label}</span>
                      </button>
                    ))}
                  </div>
                  {selMat && (
                    <div className="text-[10px] font-mono-num text-[#9eb6cb]">
                      e={selMat.restitution.toFixed(2)} · μ={selMat.friction.toFixed(2)} · ρ={selMat.density.toFixed(2)}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#9eb6cb]">Shape</span>
                    <div className="flex gap-1">
                      {(['sphere', 'box', 'capsule'] as ShapeKind[]).map((sh) => (
                        <button
                          key={sh}
                          type="button"
                          onClick={() => onChangeShape(sh)}
                          className={`px-2 py-1 rounded text-[10px] capitalize cursor-pointer ${
                            sel.shape === sh ? 'bg-[#5ec4f2] text-[#0c1620] font-bold' : 'bg-[#0d1720] text-[#9eb6cb]'
                          }`}
                        >
                          {sh}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block">
                    <div className="flex justify-between text-[11px] text-[#9eb6cb] mb-1">
                      <span>Radius (m)</span>
                      <span className="font-mono-num text-[#eef4f9]">{sel.radius.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1.1}
                      step={0.02}
                      value={sel.radius}
                      onChange={(e) => onChangeRadius(Number(e.target.value))}
                      className="w-full accent-[#e88d2a]"
                    />
                  </label>

                  <label className="flex items-center justify-between text-xs text-[#c6d8e7] cursor-pointer">
                    <span>Static Body</span>
                    <input
                      type="checkbox"
                      checked={sel.isStatic}
                      onChange={(e) => onSetStatic(sel.id, e.target.checked)}
                      className="accent-[#e88d2a]"
                    />
                  </label>
                </div>

                <div className="pt-3 border-t border-white/10 space-y-2">
                  <div className="flex justify-between text-[11px] font-mono-num text-[#9eb6cb]">
                    <span>Velocity</span>
                    <span className="text-[#eef4f9]">
                      ({sel.vx.toFixed(2)}, {sel.vy.toFixed(2)})
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={sel.isStatic}
                      onClick={() => onImpulse(sel.id, -3.5, 1.5)}
                      className="py-1.5 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-40 text-[11px] font-bold cursor-pointer"
                    >
                      Left
                    </button>
                    <button
                      type="button"
                      disabled={sel.isStatic}
                      onClick={() => onImpulse(sel.id, 0, 5.2)}
                      className="py-1.5 rounded-md bg-[#e88d2a] hover:bg-[#f29f3f] disabled:opacity-40 text-[#111d27] text-[11px] font-bold cursor-pointer"
                    >
                      Launch
                    </button>
                    <button
                      type="button"
                      disabled={sel.isStatic}
                      onClick={() => onImpulse(sel.id, 3.5, 1.5)}
                      className="py-1.5 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-40 text-[11px] font-bold cursor-pointer"
                    >
                      Right
                    </button>
                  </div>
                </div>
              </>
            )}

            {inspectorTab === 'logic' && (
              <>
                <div className="space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9eb6cb]">
                    Deterministic FSM
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono-num bg-[#0d1720] p-2.5 rounded-lg border border-white/10">
                    <div>
                      <div className="text-[#9eb6cb]">State</div>
                      <div className="text-[#5dd39e] font-bold uppercase">{sel.fsmState}</div>
                    </div>
                    <div>
                      <div className="text-[#9eb6cb]">Ticks</div>
                      <div className="text-[#eef4f9]">{sel.ticksInState}</div>
                    </div>
                    <div>
                      <div className="text-[#9eb6cb]">Cooldown</div>
                      <div className="text-[#eef4f9]">{sel.cooldownTicks}</div>
                    </div>
                    <div>
                      <div className="text-[#9eb6cb]">Patrol</div>
                      <div className="text-[#eef4f9]">{sel.patrolDir > 0 ? '+1' : '-1'}</div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {BEHAVIOR_STATES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onForceFsm(st)}
                      className={`py-1 rounded text-[11px] capitalize cursor-pointer ${
                        sel.fsmState === st ? 'bg-[#5dd39e] text-[#0c1620] font-bold' : 'bg-[#0d1720] text-[#c6d8e7]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                <div className="pt-3 border-t border-white/10 space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9eb6cb]">
                    Transition Log
                  </div>
                  {snap.transitions.length === 0 ? (
                    <div className="text-[11px] text-[#9eb6cb]">Press Play to record transitions.</div>
                  ) : (
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {snap.transitions.map((t, idx) => (
                        <div
                          key={`${t.tick}-${t.entityId}-${idx}`}
                          className="text-[10px] font-mono-num bg-[#0d1720] px-2 py-1 rounded text-[#c6d8e7] flex justify-between"
                        >
                          <span>#{t.entityId} {t.from}→{t.to}</span>
                          <span className="text-[#9eb6cb]">T{t.tick}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {inspectorTab === 'fx' && (
              <>
                {/* Animations */}
                <div className="space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9eb6cb] flex items-center gap-1.5">
                    <Activity className="w-3 h-3 text-[#5ec4f2]" />
                    Keyframe Tracks
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {ANIM_PRESETS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => onAttachAnim(p)}
                        className="py-1 rounded bg-[#0d1720] hover:bg-white/15 border border-white/10 text-[10px] capitalize cursor-pointer"
                      >
                        +{p}
                      </button>
                    ))}
                  </div>
                  {snap.animations.map((tr) => (
                    <div
                      key={tr.id}
                      className="text-[10px] font-mono-num bg-[#0d1720] px-2 py-1.5 rounded flex items-center justify-between"
                    >
                      <span>{tr.preset} ({tr.property})</span>
                      <button
                        type="button"
                        onClick={() => onRemoveAnim(tr.id)}
                        className="text-[#9eb6cb] hover:text-[#eef4f9] cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>

                {/* Joints */}
                <div className="pt-3 border-t border-white/10 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9eb6cb] flex items-center gap-1.5">
                    <Link2 className="w-3 h-3 text-[#f7c883]" />
                    Physics Joints ({snap.joints.length})
                  </div>
                  <div className="flex gap-1">
                    <select
                      value={jointTargetId}
                      onChange={(e) => onSetJointTargetId(e.target.value)}
                      className="min-w-0 flex-1 rounded bg-[#0d1720] border border-white/15 px-1.5 py-1 text-[10px]"
                    >
                      <option value="">Target...</option>
                      {parentCandidates.map((c) => (
                        <option key={c.id} value={c.id}>
                          #{c.id} {c.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={jointKind}
                      onChange={(e) => onSetJointKind(e.target.value as JointKind)}
                      className="rounded bg-[#0d1720] border border-white/15 px-1.5 py-1 text-[10px]"
                    >
                      <option value="spring">Spring</option>
                      <option value="distance">Rod</option>
                    </select>
                    <button
                      type="button"
                      onClick={onAddJoint}
                      className="px-2 rounded bg-[#f7c883] text-[#111d27] font-bold text-[10px] cursor-pointer"
                    >
                      Link
                    </button>
                  </div>
                  {snap.joints.map((j) => (
                    <div
                      key={j.id}
                      className="text-[10px] font-mono-num bg-[#0d1720] px-2 py-1 rounded flex items-center justify-between"
                    >
                      <span>#{j.aId}↔#{j.bId} {j.kind} L={j.restLength.toFixed(1)}</span>
                      <button
                        type="button"
                        onClick={() => onRemoveJoint(j.id)}
                        className="text-[#9eb6cb] hover:text-[#eef4f9] cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>

                {/* Triggers */}
                <div className="pt-3 border-t border-white/10 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9eb6cb] flex items-center gap-1.5">
                    <Radio className="w-3 h-3 text-[#5dd39e]" />
                    Trigger Zones ({snap.triggers.length})
                  </div>
                  <div className="flex gap-1">
                    <select
                      value={triggerAction}
                      onChange={(e) => onSetTriggerAction(e.target.value as TriggerAction)}
                      className="min-w-0 flex-1 rounded bg-[#0d1720] border border-white/15 px-1.5 py-1 text-[10px]"
                    >
                      <option value="impulse_up">Launch Up</option>
                      <option value="emit_burst">Emit Burst</option>
                      <option value="log_only">Log Only</option>
                    </select>
                    <button
                      type="button"
                      onClick={onAddTriggerAtSelected}
                      className="px-2 rounded bg-[#5dd39e] text-[#0c1620] font-bold text-[10px] cursor-pointer"
                    >
                      +Zone
                    </button>
                  </div>
                  {snap.triggers.map((z) => (
                    <div
                      key={z.id}
                      className="text-[10px] font-mono-num bg-[#0d1720] px-2 py-1 rounded flex items-center justify-between"
                    >
                      <span>{z.label} ({z.fireCount})</span>
                      <button
                        type="button"
                        onClick={() => onRemoveTrigger(z.id)}
                        className="text-[#9eb6cb] hover:text-[#eef4f9] cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>

                {/* Particles & Raycast */}
                <div className="pt-3 border-t border-white/10 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9eb6cb] flex items-center gap-1.5">
                    <Sparkles className="w-3 h-3 text-[#e88d2a]" />
                    Particles & Raycast
                  </div>
                  <div className="flex gap-1">
                    <select
                      value={burstPreset}
                      onChange={(e) => onSetBurstPreset(e.target.value as ParticlePreset)}
                      className="min-w-0 flex-1 rounded bg-[#0d1720] border border-white/15 px-1.5 py-1 text-[10px]"
                    >
                      <option value="burst">Burst</option>
                      <option value="spark">Spark</option>
                      <option value="energy">Energy</option>
                      <option value="dust">Dust</option>
                      <option value="snow">Snow</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => onEmitBurst(sel.worldX, sel.worldY, burstPreset)}
                      className="px-2 rounded bg-[#e88d2a] text-[#111d27] font-bold text-[10px] cursor-pointer"
                    >
                      Emit
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCastHorizontalRay(sel.worldY)}
                    className="w-full py-1.5 rounded bg-[#0d1720] border border-white/15 hover:border-white/30 text-[10px] font-semibold text-[#5ec4f2] cursor-pointer"
                  >
                    Cast Horizontal Ray at Y={sel.worldY.toFixed(1)}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
