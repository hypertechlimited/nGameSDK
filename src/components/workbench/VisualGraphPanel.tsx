import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Link2,
  Maximize2,
  Minus,
  Play,
  Plus,
  Redo2,
  Search,
  Trash2,
  Undo2,
  Workflow,
} from 'lucide-react';
import {
  compileVisualGraphToTs,
  VISUAL_GRAPH_TEMPLATES,
  VISUAL_NODE_LIST,
  VISUAL_NODE_SPECS,
  type VisualEdgeBranch,
  type VisualNode,
  type VisualNodeCategory,
  type VisualNodeType,
  type VisualParamValue,
  type VisualScriptGraph,
  type VisualVariable,
} from '../../engine';

interface VisualGraphPanelProps {
  graphs: VisualScriptGraph[];
  pulsedNodeIds: string[];
  selectedEntityId: number | null;
  selectedEntityName: string | null;
  canUndoGraph: (graphId: string) => boolean;
  canRedoGraph: (graphId: string) => boolean;
  onUndoGraph: (graphId: string) => void;
  onRedoGraph: (graphId: string) => void;
  onCreateGraph: (templateId: string) => string;
  onDeleteGraph: (graphId: string) => void;
  onAddNode: (graphId: string, type: VisualNodeType, x: number, y: number) => string | null;
  onBeginDragNodes: (graphId: string) => void;
  onMoveNode: (graphId: string, nodeId: string, x: number, y: number) => void;
  onRemoveNodes: (graphId: string, nodeIds: string[]) => void;
  onUpdateParam: (graphId: string, nodeId: string, key: string, value: VisualParamValue) => void;
  onAddVariable: (
    graphId: string,
    name: string,
    kind: VisualVariable['kind'],
    initialValue: VisualParamValue
  ) => void;
  onRemoveVariable: (graphId: string, varId: string) => void;
  onConnect: (
    graphId: string,
    fromNodeId: string,
    toNodeId: string,
    branch?: VisualEdgeBranch
  ) => { ok: boolean; error?: string };
  onDisconnect: (graphId: string, edgeId: string) => void;
  onCompileAndBind: (
    graphId: string,
    attachEntityId: number | null
  ) => { ok: boolean; message: string };
}

const NODE_WIDTH = 182;
const PORT_OFFSET_Y = 38;
const TRUE_PORT_Y = 32;
const FALSE_PORT_Y = 52;

const CATEGORY_STYLE: Record<
  VisualNodeCategory,
  { headerBg: string; headerText: string; border: string; dot: string; label: string }
> = {
  event: {
    headerBg: 'bg-[#e88d2a]/20',
    headerText: 'text-[#f7c883]',
    border: 'border-[#e88d2a]/45',
    dot: 'bg-[#f7c883]',
    label: 'EVENT',
  },
  condition: {
    headerBg: 'bg-[#5ec4f2]/18',
    headerText: 'text-[#7fd3f7]',
    border: 'border-[#5ec4f2]/45',
    dot: 'bg-[#5ec4f2]',
    label: 'CONDITION',
  },
  action: {
    headerBg: 'bg-[#5dd39e]/18',
    headerText: 'text-[#7ce4b6]',
    border: 'border-[#5dd39e]/45',
    dot: 'bg-[#5dd39e]',
    label: 'ACTION',
  },
};

function summarizeNodeParams(node: VisualNode): string {
  const entries = Object.entries(node.params);
  if (entries.length === 0) return VISUAL_NODE_SPECS[node.type].description.slice(0, 28);
  return entries
    .slice(0, 2)
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(' · ');
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(48, Math.abs(x2 - x1) * 0.52);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export const VisualGraphPanel: React.FC<VisualGraphPanelProps> = ({
  graphs,
  pulsedNodeIds,
  selectedEntityId,
  selectedEntityName,
  canUndoGraph,
  canRedoGraph,
  onUndoGraph,
  onRedoGraph,
  onCreateGraph,
  onDeleteGraph,
  onAddNode,
  onBeginDragNodes,
  onMoveNode,
  onRemoveNodes,
  onUpdateParam,
  onAddVariable,
  onRemoveVariable,
  onConnect,
  onDisconnect,
  onCompileAndBind,
}) => {
  const [activeGraphId, setActiveGraphId] = useState<string | null>(graphs[0]?.id ?? null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [rightMode, setRightMode] = useState<'inspector' | 'vars' | 'code'>('inspector');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [varNameInput, setVarNameInput] = useState('');
  const [varKindInput, setVarKindInput] = useState<VisualVariable['kind']>('number');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const [pan, setPan] = useState({ x: 16, y: 16 });
  const [zoom, setZoom] = useState(0.88);
  const [dragState, setDragState] = useState<
    | {
        kind: 'nodes';
        startX: number;
        startY: number;
        origins: Array<{ id: string; x: number; y: number }>;
      }
    | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | { kind: 'wire'; fromNodeId: string; branch: VisualEdgeBranch; curX: number; curY: number }
    | null
  >(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const activeGraph = graphs.find((g) => g.id === activeGraphId) ?? graphs[0] ?? null;
  const pulsedSet = useMemo(() => new Set(pulsedNodeIds), [pulsedNodeIds]);

  useEffect(() => {
    if (activeGraph && activeGraph.id !== activeGraphId) {
      setActiveGraphId(activeGraph.id);
    }
  }, [activeGraph, activeGraphId]);

  useEffect(() => {
    if (paletteOpen) {
      window.requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [paletteOpen]);

  // Graph keyboard shortcuts: Delete/Backspace, Ctrl/Cmd+Z/Y, Ctrl/Cmd+K quick palette
  useEffect(() => {
    if (!activeGraph) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;
      if (inInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) onRedoGraph(activeGraph.id);
        else onUndoGraph(activeGraph.id);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodeIds.length > 0) {
        e.preventDefault();
        onRemoveNodes(activeGraph.id, selectedNodeIds);
        setSelectedNodeIds([]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeGraph, selectedNodeIds, onRedoGraph, onUndoGraph, onRemoveNodes]);

  const compiled = useMemo(
    () =>
      activeGraph
        ? compileVisualGraphToTs(activeGraph, { allGraphs: graphs, instrumentPulses: false })
        : null,
    [activeGraph, graphs]
  );

  const primarySelectedId = selectedNodeIds[selectedNodeIds.length - 1] ?? null;
  const selectedNode = useMemo(
    () => activeGraph?.nodes.find((n) => n.id === primarySelectedId) ?? null,
    [activeGraph, primarySelectedId]
  );

  const filteredPalette = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return VISUAL_NODE_LIST;
    return VISUAL_NODE_LIST.filter(
      (n) =>
        n.label.toLowerCase().includes(q) ||
        n.category.toLowerCase().includes(q) ||
        n.description.toLowerCase().includes(q)
    );
  }, [paletteQuery]);

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    setSelectedNodeIds([]);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragState({
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState || !activeGraph) return;
    if (dragState.kind === 'pan') {
      setPan({
        x: dragState.origX + (e.clientX - dragState.startX),
        y: dragState.origY + (e.clientY - dragState.startY),
      });
    } else if (dragState.kind === 'nodes') {
      const dx = (e.clientX - dragState.startX) / zoom;
      const dy = (e.clientY - dragState.startY) / zoom;
      for (const o of dragState.origins) {
        onMoveNode(activeGraph.id, o.id, o.x + dx, o.y + dy);
      }
    } else if (dragState.kind === 'wire') {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      setDragState({ ...dragState, curX: pt.x, curY: pt.y });
    }
  };

  const handlePointerUp = () => {
    setDragState(null);
  };

  const handleStartWire = (e: React.PointerEvent, fromNodeId: string, branch: VisualEdgeBranch) => {
    e.stopPropagation();
    const pt = toCanvasCoords(e.clientX, e.clientY);
    setDragState({ kind: 'wire', fromNodeId, branch, curX: pt.x, curY: pt.y });
  };

  const handleCompleteWire = (e: React.PointerEvent, toNodeId: string) => {
    e.stopPropagation();
    if (!dragState || dragState.kind !== 'wire' || !activeGraph) return;
    const res = onConnect(activeGraph.id, dragState.fromNodeId, toNodeId, dragState.branch);
    setStatus(
      res.ok
        ? { ok: true, text: `Connected ${dragState.branch === 'next' ? '' : `${dragState.branch} `}wire.` }
        : { ok: false, text: res.error ?? 'Connection rejected.' }
    );
    setDragState(null);
  };

  const handleAddPreset = (tplId: string) => {
    const newId = onCreateGraph(tplId);
    setActiveGraphId(newId);
    setSelectedNodeIds([]);
    setPan({ x: 16, y: 16 });
    setStatus({ ok: true, text: `Created ${tplId} graph. Shift+click to multi-select, Ctrl+K to search nodes.` });
  };

  const handleInsertPaletteNode = (type: VisualNodeType) => {
    if (!activeGraph) return;
    const offset = activeGraph.nodes.length * 22;
    const id = onAddNode(
      activeGraph.id,
      type,
      Math.max(40, (-pan.x + 120 + (offset % 240)) / zoom),
      Math.max(30, (-pan.y + 80 + (offset % 140)) / zoom)
    );
    if (id) {
      setSelectedNodeIds([id]);
      setRightMode('inspector');
    }
    setPaletteOpen(false);
    setPaletteQuery('');
  };

  const handleAddVarSubmit = () => {
    if (!activeGraph || !varNameInput.trim()) return;
    const initial = varKindInput === 'boolean' ? false : varKindInput === 'string' ? '' : 0;
    onAddVariable(activeGraph.id, varNameInput.trim(), varKindInput, initial);
    setVarNameInput('');
  };

  const nodeMap = useMemo(
    () => new Map((activeGraph?.nodes ?? []).map((n) => [n.id, n])),
    [activeGraph]
  );

  return (
    <div className="h-full grid grid-cols-1 md:grid-cols-12 text-xs overflow-hidden">
      {/* Left: Graph Assets & Presets */}
      <div className="md:col-span-2 border-r border-white/10 bg-[#0d1720] flex flex-col min-h-0">
        <div className="px-2 py-1.5 border-b border-white/10 flex items-center justify-between gap-1">
          <span className="font-bold text-[#eef4f9] flex items-center gap-1 truncate">
            <Workflow className="w-3.5 h-3.5 text-[#f7c883] shrink-0" />
            Graphs ({graphs.length})
          </span>
        </div>

        <div className="px-1.5 py-1.5 border-b border-white/10 grid grid-cols-2 gap-1">
          {VISUAL_GRAPH_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => handleAddPreset(tpl.id)}
              title={tpl.description}
              className="px-1.5 py-1 rounded bg-white/8 hover:bg-white/15 text-[10px] font-semibold text-[#c6d8e7] cursor-pointer truncate"
            >
              +{tpl.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
          {graphs.length === 0 && (
            <div className="text-[10px] text-[#8ea6bc] p-1.5 leading-relaxed">
              Pick a preset above to wire GameBehaviour events visually without typing code.
            </div>
          )}
          {graphs.map((g) => {
            const active = activeGraph?.id === g.id;
            return (
              <div
                key={g.id}
                onClick={() => {
                  setActiveGraphId(g.id);
                  setSelectedNodeIds([]);
                }}
                className={`px-2 py-1.5 rounded-lg flex items-center justify-between gap-1.5 cursor-pointer ${
                  active ? 'bg-[#1c3142] text-white' : 'hover:bg-white/5 text-[#c6d8e7]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold truncate">{g.name}</div>
                  <div className="text-[9px] font-mono-num text-[#8ea6bc]">
                    {g.nodes.length}N · {g.edges.length}W · {(g.variables ?? []).length}V
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Delete ${g.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteGraph(g.id);
                  }}
                  className="text-[#8ea6bc] hover:text-[#f08b7d] cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Center: Interactive Node Canvas */}
      <div className="md:col-span-7 border-r border-white/10 flex flex-col min-h-0 bg-[#0b131b] relative">
        {activeGraph ? (
          <>
            {/* Graph Toolbar */}
            <div className="px-2 py-1 border-b border-white/10 bg-[#101c26] flex flex-wrap items-center justify-between gap-1.5 shrink-0">
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={() => setPaletteOpen((v) => !v)}
                  title="Quick-search node palette (Ctrl+K)"
                  className="h-6 px-2 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold text-[#eef4f9] flex items-center gap-1 cursor-pointer"
                >
                  <Search className="w-3 h-3 text-[#5ec4f2]" />
                  +Node
                </button>
                <button
                  type="button"
                  disabled={!canUndoGraph(activeGraph.id)}
                  onClick={() => onUndoGraph(activeGraph.id)}
                  title="Undo graph edit (Ctrl+Z)"
                  aria-label="Undo graph"
                  className="h-6 w-6 rounded bg-white/8 hover:bg-white/15 disabled:opacity-35 flex items-center justify-center text-[#c6d8e7] cursor-pointer"
                >
                  <Undo2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={!canRedoGraph(activeGraph.id)}
                  onClick={() => onRedoGraph(activeGraph.id)}
                  title="Redo graph edit (Ctrl+Shift+Z)"
                  aria-label="Redo graph"
                  className="h-6 w-6 rounded bg-white/8 hover:bg-white/15 disabled:opacity-35 flex items-center justify-center text-[#c6d8e7] cursor-pointer"
                >
                  <Redo2 className="w-3 h-3" />
                </button>
                {selectedNodeIds.length > 1 && (
                  <span className="text-[9px] font-mono-num text-[#f7c883] px-1">
                    {selectedNodeIds.length} sel
                  </span>
                )}
                <div className="hidden sm:flex items-center gap-0.5 ml-1 bg-[#0b131b] border border-white/10 rounded px-1 h-6">
                  <button
                    type="button"
                    aria-label="Zoom out"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
                    className="p-0.5 text-[#9eb6cb] hover:text-white cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="font-mono-num text-[9px] text-[#c6d8e7] w-8 text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
                    className="p-0.5 text-[#9eb6cb] hover:text-white cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Reset view"
                    onClick={() => {
                      setPan({ x: 16, y: 16 });
                      setZoom(0.88);
                    }}
                    className="p-0.5 text-[#9eb6cb] hover:text-white cursor-pointer"
                  >
                    <Maximize2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const res = onCompileAndBind(activeGraph.id, null);
                    setStatus({ ok: res.ok, text: res.message });
                  }}
                  className="h-6 px-2 rounded bg-[#5ec4f2]/20 hover:bg-[#5ec4f2]/35 border border-[#5ec4f2]/40 text-[#7fd3f7] font-bold text-[10px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-2.5 h-2.5 fill-current" />
                  Compile
                </button>
                <button
                  type="button"
                  disabled={selectedEntityId === null}
                  onClick={() => {
                    const res = onCompileAndBind(activeGraph.id, selectedEntityId);
                    setStatus({ ok: res.ok, text: res.message });
                  }}
                  className="h-6 px-2 rounded bg-[#5dd39e] hover:bg-[#70e0ae] disabled:opacity-40 text-[#0c1620] font-bold text-[10px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Link2 className="w-3 h-3" />
                  {selectedEntityName ? `Bind → ${selectedEntityName}` : 'Bind'}
                </button>
              </div>
            </div>

            {/* Quick-Search Node Palette Popover */}
            {paletteOpen && (
              <div className="absolute top-10 left-2 z-20 w-64 max-h-56 bg-[#101c26] border border-white/20 rounded-lg shadow-2xl flex flex-col overflow-hidden">
                <div className="p-1.5 border-b border-white/10 flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-[#5ec4f2]" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={paletteQuery}
                    onChange={(e) => setPaletteQuery(e.target.value)}
                    placeholder="Search nodes (branch, var, force...)"
                    className="flex-1 bg-transparent text-[11px] text-[#eef4f9] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setPaletteOpen(false)}
                    className="text-[#8ea6bc] hover:text-white cursor-pointer"
                  >
                    ×
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-1 space-y-0.5">
                  {filteredPalette.map((spec) => {
                    const st = CATEGORY_STYLE[spec.category];
                    return (
                      <button
                        key={spec.type}
                        type="button"
                        onClick={() => handleInsertPaletteNode(spec.type)}
                        className="w-full text-left px-2 py-1 rounded hover:bg-white/10 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="text-[11px] font-semibold text-[#eef4f9] truncate">
                          {spec.label}
                        </span>
                        <span className={`text-[9px] font-bold ${st.headerText}`}>{st.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Pan/Zoom Blueprint Surface */}
            <div
              ref={canvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              data-testid="visual-graph-canvas"
              className="relative flex-1 min-h-0 overflow-hidden cursor-grab active:cursor-grabbing"
              style={{
                backgroundImage: 'radial-gradient(rgba(148,184,214,0.16) 1px, transparent 1px)',
                backgroundSize: `${Math.round(20 * zoom)}px ${Math.round(20 * zoom)}px`,
                backgroundPosition: `${pan.x}px ${pan.y}px`,
              }}
            >
              <div
                className="absolute inset-0 origin-top-left pointer-events-none"
                style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
              >
                {/* SVG Wire Layer */}
                <svg className="absolute overflow-visible w-full h-full pointer-events-none">
                  {activeGraph.edges.map((edge) => {
                    const from = nodeMap.get(edge.fromNodeId);
                    const to = nodeMap.get(edge.toNodeId);
                    if (!from || !to) return null;
                    const fromSpec = VISUAL_NODE_SPECS[from.type];
                    const yOff = fromSpec.isBranch
                      ? edge.branch === 'false'
                        ? FALSE_PORT_Y
                        : TRUE_PORT_Y
                      : PORT_OFFSET_Y;
                    const x1 = from.x + NODE_WIDTH;
                    const y1 = from.y + yOff;
                    const x2 = to.x;
                    const y2 = to.y + PORT_OFFSET_Y;
                    const d = bezierPath(x1, y1, x2, y2);
                    const isHot = pulsedSet.has(from.id) && pulsedSet.has(to.id);
                    const stroke = isHot
                      ? '#ffffff'
                      : edge.branch === 'true'
                      ? '#5dd39e'
                      : edge.branch === 'false'
                      ? '#f59d7a'
                      : fromSpec.category === 'event'
                      ? '#f7c883'
                      : fromSpec.category === 'condition'
                      ? '#5ec4f2'
                      : '#5dd39e';
                    return (
                      <g key={edge.id} className="pointer-events-auto cursor-pointer">
                        <path
                          d={d}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={14}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDisconnect(activeGraph.id, edge.id);
                            setStatus({ ok: true, text: 'Removed execution wire.' });
                          }}
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke={stroke}
                          strokeOpacity={isHot ? 1 : 0.85}
                          strokeWidth={isHot ? 3.5 : 2.5}
                          className="pointer-events-none"
                        />
                      </g>
                    );
                  })}

                  {dragState?.kind === 'wire' &&
                    (() => {
                      const from = nodeMap.get(dragState.fromNodeId);
                      if (!from) return null;
                      const fromSpec = VISUAL_NODE_SPECS[from.type];
                      const yOff = fromSpec.isBranch
                        ? dragState.branch === 'false'
                          ? FALSE_PORT_Y
                          : TRUE_PORT_Y
                        : PORT_OFFSET_Y;
                      return (
                        <path
                          d={bezierPath(
                            from.x + NODE_WIDTH,
                            from.y + yOff,
                            dragState.curX,
                            dragState.curY
                          )}
                          fill="none"
                          stroke="#eef4f9"
                          strokeDasharray="5 4"
                          strokeWidth={2}
                        />
                      );
                    })()}
                </svg>

                {/* Node Cards */}
                {activeGraph.nodes.map((node) => {
                  const spec = VISUAL_NODE_SPECS[node.type];
                  const style = CATEGORY_STYLE[spec.category];
                  const isSel = selectedNodeIds.includes(node.id);
                  const isHot = pulsedSet.has(node.id);
                  return (
                    <div
                      key={node.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        let nextSel: string[];
                        if (e.shiftKey) {
                          nextSel = isSel
                            ? selectedNodeIds.filter((id) => id !== node.id)
                            : [...selectedNodeIds, node.id];
                        } else if (isSel && selectedNodeIds.length > 1) {
                          nextSel = selectedNodeIds;
                        } else {
                          nextSel = [node.id];
                        }
                        setSelectedNodeIds(nextSel);
                        setRightMode('inspector');
                        onBeginDragNodes(activeGraph.id);
                        e.currentTarget.setPointerCapture(e.pointerId);
                        const origins = nextSel
                          .map((id) => nodeMap.get(id))
                          .filter((item): item is VisualNode => Boolean(item))
                          .map((item) => ({ id: item.id, x: item.x, y: item.y }));
                        setDragState({
                          kind: 'nodes',
                          startX: e.clientX,
                          startY: e.clientY,
                          origins,
                        });
                      }}
                      style={{
                        left: node.x,
                        top: node.y,
                        width: NODE_WIDTH,
                      }}
                      className={`absolute pointer-events-auto rounded-lg bg-[#111e29] border shadow-lg select-none ${
                        isHot
                          ? 'ring-2 ring-[#5dd39e] border-[#5dd39e]'
                          : isSel
                          ? 'ring-2 ring-[#f7c883] border-[#f7c883]'
                          : style.border
                      }`}
                    >
                      {/* Input Execution Pin */}
                      {spec.hasInput && (
                        <button
                          type="button"
                          title="Drop wire here"
                          aria-label={`Input port for ${spec.label}`}
                          onPointerUp={(e) => handleCompleteWire(e, node.id)}
                          onClick={(e) => e.stopPropagation()}
                          style={{ top: PORT_OFFSET_Y - 7 }}
                          className="absolute -left-2 w-3.5 h-3.5 rounded-full bg-[#0c1620] border-2 border-[#c6d8e7] hover:scale-125 transition-transform cursor-crosshair"
                        />
                      )}

                      {/* Output Execution Pin(s) */}
                      {spec.hasOutput && !spec.isBranch && (
                        <button
                          type="button"
                          title="Drag to connect"
                          aria-label={`Output port for ${spec.label}`}
                          onPointerDown={(e) => handleStartWire(e, node.id, 'next')}
                          style={{ top: PORT_OFFSET_Y - 7 }}
                          className={`absolute -right-2 w-3.5 h-3.5 rounded-full border-2 border-[#0c1620] hover:scale-125 transition-transform cursor-crosshair ${style.dot}`}
                        />
                      )}

                      {spec.isBranch && (
                        <>
                          <button
                            type="button"
                            title="True branch"
                            aria-label="True output port"
                            onPointerDown={(e) => handleStartWire(e, node.id, 'true')}
                            style={{ top: TRUE_PORT_Y - 7 }}
                            className="absolute -right-2 w-3.5 h-3.5 rounded-full bg-[#5dd39e] border-2 border-[#0c1620] hover:scale-125 transition-transform cursor-crosshair text-[7px] font-bold text-[#0c1620] leading-none flex items-center justify-center"
                          >
                            T
                          </button>
                          <button
                            type="button"
                            title="False branch"
                            aria-label="False output port"
                            onPointerDown={(e) => handleStartWire(e, node.id, 'false')}
                            style={{ top: FALSE_PORT_Y - 7 }}
                            className="absolute -right-2 w-3.5 h-3.5 rounded-full bg-[#f59d7a] border-2 border-[#0c1620] hover:scale-125 transition-transform cursor-crosshair text-[7px] font-bold text-[#0c1620] leading-none flex items-center justify-center"
                          >
                            F
                          </button>
                        </>
                      )}

                      <div
                        className={`px-2 py-1 rounded-t-lg flex items-center justify-between gap-1 ${style.headerBg}`}
                      >
                        <span className={`text-[9px] font-bold tracking-wider ${style.headerText}`}>
                          {style.label}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${spec.label} node`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveNodes(activeGraph.id, [node.id]);
                            setSelectedNodeIds((prev) => prev.filter((id) => id !== node.id));
                          }}
                          className="text-[#9eb6cb] hover:text-[#ff9f92] cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                      <div className="px-2 py-1.5 min-h-[38px]">
                        <div className="text-[11px] font-bold text-[#eef4f9] truncate">
                          {spec.label}
                        </div>
                        <div className="text-[9px] font-mono-num text-[#9eb6cb] truncate mt-0.5">
                          {summarizeNodeParams(node)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {status && (
              <div
                className={`px-2.5 py-1 border-t border-white/10 font-mono-num text-[10px] truncate shrink-0 ${
                  status.ok ? 'bg-[#10271e] text-[#6ce6ae]' : 'bg-[#2c1517] text-[#ff9f92]'
                }`}
              >
                {status.text}
              </div>
            )}
          </>
        ) : (
          <div className="h-full flex flex-col items-center justify-center gap-2 px-4 text-center">
            <Workflow className="w-6 h-6 text-[#f7c883]" />
            <div className="text-xs font-semibold text-[#eef4f9]">
              Node-Based GameBehaviour Editor
            </div>
            <div className="text-[11px] text-[#8ea6bc] max-w-sm">
              Connect Events, Variables, If/Else Branches, Macros, and Actions visually. Click a
              preset on the left to start.
            </div>
          </div>
        )}
      </div>

      {/* Right: Node Inspector / Variables / Generated TS */}
      <div className="md:col-span-3 bg-[#0d1720] flex flex-col min-h-0">
        <div className="px-2 py-1 border-b border-white/10 grid grid-cols-3 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setRightMode('inspector')}
            className={`py-1 rounded text-[10px] font-bold cursor-pointer ${
              rightMode === 'inspector' ? 'bg-[#1c3142] text-[#f7c883]' : 'text-[#9eb6cb]'
            }`}
          >
            Props
          </button>
          <button
            type="button"
            onClick={() => setRightMode('vars')}
            className={`py-1 rounded text-[10px] font-bold cursor-pointer ${
              rightMode === 'vars' ? 'bg-[#1c3142] text-[#5dd39e]' : 'text-[#9eb6cb]'
            }`}
          >
            Vars ({(activeGraph?.variables ?? []).length})
          </button>
          <button
            type="button"
            onClick={() => setRightMode('code')}
            className={`py-1 rounded text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
              rightMode === 'code' ? 'bg-[#1c3142] text-[#5ec4f2]' : 'text-[#9eb6cb]'
            }`}
          >
            <Code2 className="w-3 h-3" />
            TS
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-2 min-h-0">
          {rightMode === 'vars' && activeGraph ? (
            <div className="space-y-2">
              <div className="flex gap-1">
                <input
                  type="text"
                  value={varNameInput}
                  onChange={(e) => setVarNameInput(e.target.value)}
                  placeholder="var name"
                  className="min-w-0 flex-1 rounded bg-[#0a1219] border border-white/15 px-1.5 py-1 font-mono-num text-[10px] text-[#eef4f9]"
                />
                <select
                  value={varKindInput}
                  onChange={(e) => setVarKindInput(e.target.value as VisualVariable['kind'])}
                  className="rounded bg-[#0a1219] border border-white/15 px-1 py-1 text-[10px] text-[#eef4f9]"
                >
                  <option value="number">num</option>
                  <option value="boolean">bool</option>
                  <option value="string">str</option>
                </select>
                <button
                  type="button"
                  onClick={handleAddVarSubmit}
                  className="px-2 rounded bg-[#5dd39e] text-[#0c1620] font-bold text-[10px] cursor-pointer"
                >
                  +
                </button>
              </div>
              {(activeGraph.variables ?? []).length === 0 ? (
                <div className="text-[10px] text-[#8ea6bc]">
                  Add graph variables to persist counters or flags across ticks.
                </div>
              ) : (
                <div className="space-y-1">
                  {(activeGraph.variables ?? []).map((v) => (
                    <div
                      key={v.id}
                      className="px-2 py-1 rounded bg-[#14202a] border border-white/10 flex items-center justify-between gap-1 font-mono-num text-[10px]"
                    >
                      <span className="text-[#eef4f9] truncate">
                        {v.name}: <span className="text-[#5ec4f2]">{v.kind}</span> ={' '}
                        {String(v.initialValue)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveVariable(activeGraph.id, v.id)}
                        className="text-[#8ea6bc] hover:text-[#ff9f92] cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : rightMode === 'inspector' ? (
            selectedNode && activeGraph ? (
              (() => {
                const spec = VISUAL_NODE_SPECS[selectedNode.type];
                return (
                  <>
                    <div>
                      <div className="text-[11px] font-bold text-[#eef4f9]">{spec.label}</div>
                      <div className="text-[10px] text-[#8ea6bc] mt-0.5">{spec.description}</div>
                    </div>
                    {spec.params.length === 0 ? (
                      <div className="text-[10px] text-[#8ea6bc] italic">
                        No editable parameters on this node.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {spec.params.map((p) => {
                          const val = selectedNode.params[p.key] ?? p.defaultValue;
                          return (
                            <label key={p.key} className="block space-y-1">
                              <span className="text-[10px] font-semibold text-[#c6d8e7]">
                                {p.label}
                              </span>
                              {p.kind === 'number' && (
                                <input
                                  type="number"
                                  value={Number(val)}
                                  step={p.step ?? 0.5}
                                  min={p.min}
                                  max={p.max}
                                  onChange={(e) =>
                                    onUpdateParam(
                                      activeGraph.id,
                                      selectedNode.id,
                                      p.key,
                                      Number(e.target.value)
                                    )
                                  }
                                  className="w-full rounded bg-[#0a1219] border border-white/15 px-2 py-1 font-mono-num text-[11px] text-[#eef4f9]"
                                />
                              )}
                              {p.kind === 'text' && (
                                <input
                                  type="text"
                                  value={String(val)}
                                  onChange={(e) =>
                                    onUpdateParam(
                                      activeGraph.id,
                                      selectedNode.id,
                                      p.key,
                                      e.target.value
                                    )
                                  }
                                  className="w-full rounded bg-[#0a1219] border border-white/15 px-2 py-1 font-mono-num text-[11px] text-[#eef4f9]"
                                />
                              )}
                              {p.kind === 'select' && (
                                <select
                                  value={String(val)}
                                  onChange={(e) =>
                                    onUpdateParam(
                                      activeGraph.id,
                                      selectedNode.id,
                                      p.key,
                                      e.target.value
                                    )
                                  }
                                  className="w-full rounded bg-[#0a1219] border border-white/15 px-2 py-1 text-[11px] text-[#eef4f9]"
                                >
                                  {p.options?.map((o) => (
                                    <option key={o.value} value={o.value}>
                                      {o.label}
                                    </option>
                                  ))}
                                </select>
                              )}
                              {p.kind === 'boolean' && (
                                <div className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(val)}
                                    onChange={(e) =>
                                      onUpdateParam(
                                        activeGraph.id,
                                        selectedNode.id,
                                        p.key,
                                        e.target.checked
                                      )
                                    }
                                    className="accent-[#5dd39e]"
                                  />
                                  <span className="text-[10px] text-[#9eb6cb]">
                                    {val ? 'Enabled' : 'Disabled'}
                                  </span>
                                </div>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveNodes(activeGraph.id, selectedNodeIds);
                        setSelectedNodeIds([]);
                      }}
                      className="w-full py-1 rounded bg-[#2c1517] hover:bg-[#3f1d20] text-[#ff9f92] text-[10px] font-bold cursor-pointer"
                    >
                      Delete {selectedNodeIds.length > 1 ? `${selectedNodeIds.length} Nodes` : 'Node'}
                    </button>
                  </>
                );
              })()
            ) : (
              <div className="text-[10px] text-[#8ea6bc] leading-relaxed">
                Click a node to edit props. <b>Shift+Click</b> to multi-select &amp; drag groups.{' '}
                <b>Ctrl+K</b> opens quick search. <b>T/F</b> pins split If/Else branches. Active
                nodes pulse green during Play mode.
              </div>
            )
          ) : (
            <div className="space-y-1.5">
              {compiled && compiled.warnings.length > 0 && (
                <div className="rounded bg-[#2b2210] border border-[#f7c883]/30 px-2 py-1 text-[9px] text-[#f7c883]">
                  {compiled.warnings[0]}
                </div>
              )}
              <pre className="rounded bg-[#0a1219] border border-white/10 p-2 font-mono-num text-[9.5px] leading-relaxed text-[#d7e6f3] overflow-x-auto whitespace-pre">
                {compiled?.source ?? '// No active visual graph'}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
