import React from 'react';
import { Activity, Box, Circle, Copy, GitBranch, Plus, Trash2, X } from 'lucide-react';
import {
  PHYSICAL_MATERIAL_LIST,
  getMaterial,
  type EnginePrefab,
  type ModelAssetMeta,
  type PhysicalMaterialId,
} from '../../engine';
import type { HierarchyRow, LeftTab, SelectedSnapshot, ShapeKind } from './types';

function ShapeGlyph({ shape, className }: { shape: ShapeKind; className?: string }) {
  if (shape === 'box') return <Box className={className} />;
  if (shape === 'capsule') return <Activity className={className} />;
  return <Circle className={className} />;
}

interface HierarchySidebarProps {
  openDrawer: boolean;
  showDesktop?: boolean;
  width?: number;
  onCloseDrawer?: () => void;
  leftTab: LeftTab;
  onSetLeftTab: (tab: LeftTab) => void;
  rows: HierarchyRow[];
  selectedId: number | null;
  selectedIds?: number[];
  selected: SelectedSnapshot | null;
  prefabs: EnginePrefab[];
  modelAssets: ModelAssetMeta[];
  entityCount: number;
  jointCount: number;
  triggerCount: number;
  particleCount: number;
  spawnOpen: boolean;
  onToggleSpawnOpen: () => void;
  spawnMaterial: PhysicalMaterialId;
  onSetSpawnMaterial: (mat: PhysicalMaterialId) => void;
  spawnShape: ShapeKind;
  onSetSpawnShape: (shape: ShapeKind) => void;
  spawnStatic: boolean;
  onSetSpawnStatic: (isStatic: boolean) => void;
  onSpawn: () => void;
  onSelectRow: (id: number, additive?: boolean) => void;
  onDuplicateSelected?: () => void;
  onDeleteSelected?: () => void;
  onDeleteEntity: (id: number) => void;
  prefabNameInput: string;
  onSetPrefabNameInput: (val: string) => void;
  onSavePrefab: () => void;
  onStampPrefab: (prefabId: string) => void;
  onDeletePrefab: (prefabId: string) => void;
  modelFileInputRef: React.RefObject<HTMLInputElement | null>;
  modelDragActive: boolean;
  onSetModelDragActive: (active: boolean) => void;
  onImportModelFile: (file: File) => void;
  onBindModelToSelected: (modelId: string) => void;
  onSpawnModelEntity: (mdl: ModelAssetMeta) => void;
  onRemoveModelAsset: (modelId: string) => void;
}

export const HierarchySidebar: React.FC<HierarchySidebarProps> = ({
  openDrawer,
  showDesktop = true,
  width = 244,
  onCloseDrawer,
  leftTab,
  onSetLeftTab,
  rows,
  selectedId,
  selectedIds = [],
  selected,
  prefabs,
  modelAssets,
  entityCount,
  jointCount,
  triggerCount,
  particleCount,
  spawnOpen,
  onToggleSpawnOpen,
  spawnMaterial,
  onSetSpawnMaterial,
  spawnShape,
  onSetSpawnShape,
  spawnStatic,
  onSetSpawnStatic,
  onSpawn,
  onSelectRow,
  onDuplicateSelected,
  onDeleteSelected,
  onDeleteEntity,
  prefabNameInput,
  onSetPrefabNameInput,
  onSavePrefab,
  onStampPrefab,
  onDeletePrefab,
  modelFileInputRef,
  modelDragActive,
  onSetModelDragActive,
  onImportModelFile,
  onBindModelToSelected,
  onSpawnModelEntity,
  onRemoveModelAsset,
}) => {
  return (
    <aside
      style={{ width: openDrawer ? 264 : width }}
      className={`${
        openDrawer
          ? 'fixed lg:static inset-y-12 left-0 z-30 flex shadow-2xl'
          : showDesktop
          ? 'hidden lg:flex'
          : 'hidden'
      } shrink-0 bg-[#0f1822] border-r border-white/10 flex-col min-h-0`}
    >
      <div className="px-2 py-2 border-b border-white/10 flex items-center gap-1 bg-[#0b131b]">
        <div className="flex-1 grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => onSetLeftTab('hierarchy')}
            className={`py-1 rounded-md text-[11px] font-bold cursor-pointer ${
              leftTab === 'hierarchy' ? 'bg-[#1a2f40] text-[#f7c883]' : 'text-[#9eb6cb] hover:text-[#eef4f9]'
            }`}
          >
            Hierarchy
          </button>
          <button
            type="button"
            onClick={() => onSetLeftTab('prefabs')}
            className={`py-1 rounded-md text-[11px] font-bold cursor-pointer ${
              leftTab === 'prefabs' ? 'bg-[#1a2f40] text-[#f7c883]' : 'text-[#9eb6cb] hover:text-[#eef4f9]'
            }`}
          >
            Assets ({prefabs.length + modelAssets.length})
          </button>
        </div>
        {openDrawer && onCloseDrawer && (
          <button
            type="button"
            onClick={onCloseDrawer}
            aria-label="Close Hierarchy Drawer"
            className="lg:hidden p-1 rounded hover:bg-white/10 text-[#9eb6cb] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {leftTab === 'hierarchy' ? (
        <>
          <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#9eb6cb]">
              Scene Tree
            </span>
            <div className="flex items-center gap-1">
              {selectedIds.length > 0 && onDuplicateSelected && (
                <button
                  type="button"
                  onClick={onDuplicateSelected}
                  title="Duplicate selected entities (Ctrl+D)"
                  aria-label="Duplicate selected"
                  className="h-6 px-1.5 rounded-md bg-white/8 hover:bg-white/15 text-[#5ec4f2] text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
              )}
              {selectedIds.length > 1 && onDeleteSelected && (
                <button
                  type="button"
                  onClick={onDeleteSelected}
                  title={`Delete ${selectedIds.length} selected entities`}
                  aria-label="Delete selected"
                  className="h-6 px-1.5 rounded-md bg-[#f59d7a]/15 hover:bg-[#f59d7a]/25 text-[#f59d7a] text-[10px] font-bold flex items-center gap-0.5 cursor-pointer font-mono-num"
                >
                  <Trash2 className="w-3 h-3" />
                  {selectedIds.length}
                </button>
              )}
              <button
                type="button"
                onClick={onToggleSpawnOpen}
                className="h-6 px-2 rounded-md bg-[#e88d2a]/20 hover:bg-[#e88d2a]/30 text-[#f7c883] text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            </div>
          </div>

          {spawnOpen && (
            <div className="p-2.5 border-b border-white/10 bg-[#0d1720] space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={spawnMaterial}
                  onChange={(e) => onSetSpawnMaterial(e.target.value as PhysicalMaterialId)}
                  className="rounded-md bg-[#14202a] border border-white/15 px-1.5 py-1 text-[11px] text-[#eef4f9]"
                >
                  {PHYSICAL_MATERIAL_LIST.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <select
                  value={spawnShape}
                  onChange={(e) => onSetSpawnShape(e.target.value as ShapeKind)}
                  className="rounded-md bg-[#14202a] border border-white/15 px-1.5 py-1 text-[11px] text-[#eef4f9]"
                >
                  <option value="sphere">Sphere</option>
                  <option value="box">Box</option>
                  <option value="capsule">Capsule</option>
                </select>
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-[#c6d8e7] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={spawnStatic}
                    onChange={(e) => onSetSpawnStatic(e.target.checked)}
                    className="accent-[#e88d2a]"
                  />
                  Static
                </label>
                <button
                  type="button"
                  onClick={onSpawn}
                  className="px-2.5 py-1 rounded-md bg-[#e88d2a] hover:bg-[#f29f3f] text-[#111d27] font-bold text-[11px] cursor-pointer"
                >
                  Spawn
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto py-1">
            {rows.map((row) => {
              const isPrimary = row.id === selectedId;
              const isMulti = selectedIds.includes(row.id);
              return (
                <div
                  key={row.id}
                  onClick={(e) => onSelectRow(row.id, e.shiftKey || e.ctrlKey || e.metaKey)}
                  style={{ paddingLeft: `${10 + row.depth * 14}px` }}
                  className={`group pr-2 py-1.5 flex items-center justify-between gap-2 cursor-pointer text-xs ${
                    isPrimary
                      ? 'bg-[#1c3142] text-[#eef4f9]'
                      : isMulti
                      ? 'bg-[#152838] text-[#eef4f9]'
                      : 'text-[#c6d8e7] hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {row.depth > 0 && <GitBranch className="w-3 h-3 text-[#5ec4f2]/75 shrink-0" />}
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: row.color }} />
                    <ShapeGlyph shape={row.shape} className="w-3.5 h-3.5 text-[#9eb6cb] shrink-0" />
                    <span className="truncate font-medium">{row.name}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[10px] font-mono-num text-[#9eb6cb]">
                      {row.isStatic ? 'S' : row.fsmState[0].toUpperCase()}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteEntity(row.id);
                      }}
                      aria-label={`Delete ${row.name}`}
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white/15 text-[#9eb6cb] hover:text-[#eef4f9] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          {selected && (
            <div className="rounded-lg bg-[#0d1720] border border-white/10 p-2 space-y-1.5">
              <div className="text-[10px] uppercase tracking-wider text-[#9eb6cb]">
                Save Selected as Prefab
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={prefabNameInput}
                  onChange={(e) => onSetPrefabNameInput(e.target.value)}
                  placeholder={`${selected.name} Prefab`}
                  className="min-w-0 flex-1 rounded bg-[#14202a] border border-white/15 px-2 py-1 text-[11px] text-[#eef4f9]"
                />
                <button
                  type="button"
                  onClick={onSavePrefab}
                  className="px-2 rounded bg-[#e88d2a] text-[#111d27] font-bold text-[11px] cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          )}

          {prefabs.map((pf) => {
            const mat = getMaterial(pf.materialId);
            return (
              <div
                key={pf.id}
                className="rounded-lg bg-[#0d1720] border border-white/10 p-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#eef4f9] flex items-center gap-1.5 truncate">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: mat.color }} />
                    <span className="truncate">{pf.name}</span>
                  </div>
                  <div className="text-[10px] font-mono-num text-[#9eb6cb]">
                    {pf.materialId} · {pf.shape}{pf.animPreset ? ` · ${pf.animPreset}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStampPrefab(pf.id)}
                    className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold cursor-pointer"
                  >
                    Stamp
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePrefab(pf.id)}
                    aria-label={`Delete prefab ${pf.name}`}
                    className="p-1 rounded hover:bg-white/10 text-[#9eb6cb] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* glTF / GLB 3D Model Import Pipeline */}
          <div className="rounded-lg bg-[#0d1720] border border-white/10 p-2 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#5ec4f2]">
                3D Models (glTF/GLB)
              </span>
              <button
                type="button"
                onClick={() => modelFileInputRef.current?.click()}
                className="px-2 py-0.5 rounded bg-[#5ec4f2]/20 hover:bg-[#5ec4f2]/35 text-[#5ec4f2] text-[10px] font-bold cursor-pointer"
              >
                +Import
              </button>
            </div>
            <input
              ref={modelFileInputRef}
              type="file"
              accept=".glb,.gltf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportModelFile(file);
                e.currentTarget.value = '';
              }}
            />
            <div
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('Files')) {
                  e.preventDefault();
                  onSetModelDragActive(true);
                }
              }}
              onDragLeave={() => onSetModelDragActive(false)}
              onDrop={(e) => {
                onSetModelDragActive(false);
                const file = e.dataTransfer.files?.[0];
                if (file) {
                  e.preventDefault();
                  onImportModelFile(file);
                }
              }}
              className={`rounded border border-dashed px-2 py-2.5 text-center text-[10px] transition-colors ${
                modelDragActive
                  ? 'border-[#5ec4f2] bg-[#5ec4f2]/15 text-[#eef4f9]'
                  : 'border-white/15 bg-[#14202a]/50 text-[#9eb6cb]'
              }`}
            >
              Drop .glb or .gltf here
            </div>
            {modelAssets.map((mdl) => (
              <div
                key={mdl.id}
                className="rounded bg-[#14202a] border border-white/10 p-2 space-y-1.5"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#eef4f9] truncate">{mdl.name}</div>
                  <div className="text-[9px] font-mono-num text-[#9eb6cb]">
                    {mdl.format.toUpperCase()} · {Math.max(1, Math.round(mdl.sizeBytes / 1024))}KB
                    {mdl.triangleCount ? ` · ${mdl.triangleCount.toLocaleString()} tris` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {selected && (
                    <button
                      type="button"
                      onClick={() => onBindModelToSelected(mdl.id)}
                      className="flex-1 py-1 rounded bg-[#5ec4f2]/20 hover:bg-[#5ec4f2]/35 text-[#5ec4f2] text-[9px] font-bold cursor-pointer"
                    >
                      Use
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSpawnModelEntity(mdl)}
                    className="flex-1 py-1 rounded bg-white/10 hover:bg-white/20 text-[#eef4f9] text-[9px] font-bold cursor-pointer"
                  >
                    Spawn
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveModelAsset(mdl.id)}
                    aria-label={`Remove model ${mdl.name}`}
                    className="p-1 rounded hover:bg-white/15 text-[#9eb6cb] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="px-3 py-2 border-t border-white/10 text-[10px] font-mono-num text-[#9eb6cb] truncate">
        {entityCount}E · {jointCount}J · {triggerCount}Z · {particleCount}P
      </div>
    </aside>
  );
};
