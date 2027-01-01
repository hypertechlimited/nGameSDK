import React, { Suspense, lazy } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  Terminal,
  Upload,
  Workflow,
} from 'lucide-react';
import type {
  AlpenEngine,
  ConsoleEntry,
  EngineBenchmarkReport,
  EngineSelfTestReport,
  ReplayDiffResult,
  SwarmExecutionMode,
  SwarmRuntime,
  VisualEdgeBranch,
  VisualNodeType,
  VisualParamValue,
  VisualVariable,
} from '../../engine';
import { ErrorBoundary } from '../ErrorBoundary';
import { RulesPanel } from './RulesPanel';
import type { DockTab, EngineUiSnapshot } from './types';

const VisualGraphPanel = lazy(() =>
  import('./VisualGraphPanel').then((m) => ({ default: m.VisualGraphPanel }))
);
const ScriptsPanel = lazy(() =>
  import('./ScriptsPanel').then((m) => ({ default: m.ScriptsPanel }))
);
const DiagnosticsLabPanel = lazy(() =>
  import('./DiagnosticsLabPanel').then((m) => ({ default: m.DiagnosticsLabPanel }))
);

interface WorkbenchDockProps {
  engineRef: React.RefObject<AlpenEngine | null>;
  swarmRef: React.RefObject<SwarmRuntime | null>;
  snap: EngineUiSnapshot;
  dockOpen: boolean;
  dockTall: boolean;
  dockHeight?: number;
  dockTab: DockTab;
  onSetDockOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  onSetDockTall: (tall: boolean | ((prev: boolean) => boolean)) => void;
  onSetDockTab: (tab: DockTab) => void;
  autosaveStamp: string | null;
  autosaveError: string | null;
  consoleLog: ConsoleEntry[];
  logEndRef: React.RefObject<HTMLDivElement | null>;
  consoleInput: string;
  onSetConsoleInput: (val: string) => void;
  onConsoleKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onRunConsoleCommand: (cmd: string) => void;
  pushLog: (kind: ConsoleEntry['kind'], text: string) => void;
  syncUi: (overrideSelectedId?: number | null) => void;
  swarmModePref: SwarmExecutionMode;
  onSetSwarmModePref: (m: SwarmExecutionMode) => void;
  onSetSwarm: (count: number) => void;
  replayIndex: number;
  replayDiff: ReplayDiffResult | null;
  onSetReplayIndex: (idx: number) => void;
  onSetReplayDiff: (diff: ReplayDiffResult | null) => void;
  onScrubReplay: (index: number) => void;
  benchBodies: number;
  onChangeBenchBodies: (count: number) => void;
  benchmark: EngineBenchmarkReport | null;
  onRunBenchmark: (bodyCount?: number) => void;
  selfTest: EngineSelfTestReport | null;
  onRunSelfTest: () => void;
  jsonText: string;
  onSetJsonText: (val: string) => void;
  jsonNotice: string | null;
  onCopyJson: () => void;
  onDownloadJson: () => void;
  onExportHtml: () => void;
  onImportJson: () => void;
}

const LazyPanelLoader: React.FC<{ label: string }> = ({ label }) => (
  <div className="h-full w-full flex items-center justify-center text-xs text-[#9eb6cb] font-mono-num">
    Loading {label}...
  </div>
);

export const WorkbenchDock: React.FC<WorkbenchDockProps> = ({
  engineRef,
  swarmRef,
  snap,
  dockOpen,
  dockTall,
  dockHeight = 204,
  dockTab,
  onSetDockOpen,
  onSetDockTall,
  onSetDockTab,
  autosaveStamp,
  autosaveError,
  consoleLog,
  logEndRef,
  consoleInput,
  onSetConsoleInput,
  onConsoleKeyDown,
  onRunConsoleCommand,
  pushLog,
  syncUi,
  swarmModePref,
  onSetSwarmModePref,
  onSetSwarm,
  replayIndex,
  replayDiff,
  onSetReplayIndex,
  onSetReplayDiff,
  onScrubReplay,
  benchBodies,
  onChangeBenchBodies,
  benchmark,
  onRunBenchmark,
  selfTest,
  onRunSelfTest,
  jsonText,
  onSetJsonText,
  jsonNotice,
  onCopyJson,
  onDownloadJson,
  onExportHtml,
  onImportJson,
}) => {
  return (
    <footer className="bg-[#0d1720] border-t border-white/10 shrink-0">
      <div className="h-9 px-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto">
          {([
            { id: 'console', label: 'Console' },
            { id: 'graph', label: `Graph (${snap.visualGraphs.length})` },
            { id: 'scripts', label: `Scripts (${snap.scripts.length})` },
            { id: 'rules', label: `Rules (${snap.rules.length})` },
            { id: 'systems', label: 'Systems' },
            { id: 'diagnostics', label: 'Diagnostics' },
            { id: 'json', label: 'Project JSON' },
          ] as Array<{ id: DockTab; label: string }>).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                onSetDockTab(tab.id);
                onSetDockOpen(true);
                if (tab.id === 'graph' || tab.id === 'diagnostics') onSetDockTall(true);
              }}
              className={`h-7 px-2.5 rounded-md text-[11px] font-bold cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                dockOpen && dockTab === tab.id ? 'bg-[#1c3142] text-[#f7c883]' : 'text-[#9eb6cb] hover:text-[#eef4f9]'
              }`}
            >
              {tab.id === 'console' && <Terminal className="w-3 h-3" />}
              {tab.id === 'graph' && <Workflow className="w-3 h-3 text-[#f7c883]" />}
              {tab.id === 'scripts' && <Code2 className="w-3 h-3 text-[#5ec4f2]" />}
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {autosaveError ? (
            <span className="text-[10px] font-mono-num text-[#f59d7a]" title={autosaveError}>
              Autosave paused: {autosaveError}
            </span>
          ) : (
            <span className="text-[10px] font-mono-num text-[#9eb6cb] hidden md:inline">
              {snap.avgFrameMs > 0 ? `${snap.avgFrameMs.toFixed(1)}ms · p95 ${snap.p95FrameMs.toFixed(1)} · DPR ${snap.activeDpr.toFixed(2)} · ${snap.drawCalls}dc · ` : ''}
              {autosaveStamp ? `Saved ${autosaveStamp} · ` : ''}
              {snap.systems.length} sys · {snap.totalCollisions} col
            </span>
          )}
          {dockOpen && (
            <button
              type="button"
              onClick={() => onSetDockTall((t) => !t)}
              title={dockTall ? 'Compact dock height' : 'Expand dock height'}
              aria-label={dockTall ? 'Compact dock height' : 'Expand dock height'}
              className="px-1.5 h-6 rounded bg-white/8 hover:bg-white/15 text-[9px] font-bold text-[#c6d8e7] cursor-pointer hidden sm:inline-flex items-center"
            >
              {dockTall ? 'Compact' : 'Tall'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onSetDockOpen((v) => !v)}
            aria-label={dockOpen ? 'Collapse dock' : 'Expand dock'}
            className="w-7 h-7 rounded-md hover:bg-white/10 flex items-center justify-center text-[#c6d8e7] cursor-pointer"
          >
            {dockOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {dockOpen && (
        <div
          style={{ height: dockTall ? Math.max(320, dockHeight) : dockHeight }}
          className="border-t border-white/10 bg-[#0d161f] overflow-hidden"
        >
          {dockTab === 'console' && (
            <div className="h-full flex flex-col">
              <div className="flex-1 overflow-y-auto px-3 py-2 font-mono-num text-[11px] space-y-1">
                {consoleLog.map((entry) => (
                  <div
                    key={entry.id}
                    className={
                      entry.kind === 'error'
                        ? 'text-[#f59d7a]'
                        : entry.kind === 'ok'
                        ? 'text-[#5dd39e]'
                        : entry.kind === 'input'
                        ? 'text-[#f7c883]'
                        : 'text-[#c6d8e7]'
                    }
                  >
                    {entry.text}
                  </div>
                ))}
                <div ref={logEndRef} />
              </div>
              <div className="px-3 py-1.5 border-t border-white/10 bg-[#0a1219] flex items-center gap-2">
                <span className="text-[#e88d2a] font-mono-num text-xs font-bold">&gt;</span>
                <input
                  type="text"
                  value={consoleInput}
                  onChange={(e) => onSetConsoleInput(e.target.value)}
                  onKeyDown={onConsoleKeyDown}
                  placeholder="Command: terrain on | road on | spawn metal box 0 4 | selftest | help"
                  data-testid="engine-console-input"
                  className="flex-1 bg-transparent font-mono-num text-xs text-[#eef4f9] focus:outline-none placeholder:text-[#9eb6cb]/55"
                />
                <div className="hidden lg:flex items-center gap-1">
                  {['help', 'terrain status', 'swarm 600', 'benchmark 600 40', 'selftest'].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => onRunConsoleCommand(chip)}
                      className="px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/15 font-mono-num text-[10px] text-[#c6d8e7] cursor-pointer whitespace-nowrap"
                    >
                      {chip.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {dockTab === 'graph' && (
            <ErrorBoundary compact fallbackTitle="Visual Graph Error">
              <Suspense fallback={<LazyPanelLoader label="Visual Graph" />}>
                <VisualGraphPanel
                  graphs={snap.visualGraphs}
                  pulsedNodeIds={snap.pulsedNodeIds}
                  selectedEntityId={snap.selected?.id ?? null}
                  selectedEntityName={snap.selected?.name ?? null}
                  canUndoGraph={(graphId) => engineRef.current?.visualGraphs.canUndo(graphId) ?? false}
                  canRedoGraph={(graphId) => engineRef.current?.visualGraphs.canRedo(graphId) ?? false}
                  onUndoGraph={(graphId) => {
                    engineRef.current?.visualGraphs.undo(graphId);
                    syncUi();
                  }}
                  onRedoGraph={(graphId) => {
                    engineRef.current?.visualGraphs.redo(graphId);
                    syncUi();
                  }}
                  onCreateGraph={(templateId) => {
                    const eng = engineRef.current!;
                    eng.pushUndoSnapshot();
                    const g = eng.visualGraphs.createFromTemplate(templateId);
                    syncUi();
                    return g.id;
                  }}
                  onDeleteGraph={(graphId) => {
                    const eng = engineRef.current!;
                    eng.pushUndoSnapshot();
                    eng.visualGraphs.delete(graphId);
                    syncUi();
                  }}
                  onAddNode={(graphId, type: VisualNodeType, x, y) => {
                    const eng = engineRef.current!;
                    eng.pushUndoSnapshot();
                    const node = eng.visualGraphs.addNode(graphId, type, x, y);
                    syncUi();
                    return node?.id ?? null;
                  }}
                  onBeginDragNodes={(graphId) => {
                    engineRef.current?.visualGraphs.snapshotForDrag(graphId);
                  }}
                  onMoveNode={(graphId, nodeId, x, y) => {
                    engineRef.current?.visualGraphs.moveNode(graphId, nodeId, x, y);
                    syncUi();
                  }}
                  onRemoveNodes={(graphId, nodeIds) => {
                    const eng = engineRef.current!;
                    eng.pushUndoSnapshot();
                    eng.visualGraphs.removeNodes(graphId, nodeIds);
                    syncUi();
                  }}
                  onUpdateParam={(graphId, nodeId, key, value: VisualParamValue) => {
                    engineRef.current?.visualGraphs.updateNodeParam(graphId, nodeId, key, value);
                    syncUi();
                  }}
                  onAddVariable={(graphId, name, kind: VisualVariable['kind'], initialValue: VisualParamValue) => {
                    engineRef.current?.visualGraphs.addVariable(graphId, name, kind, initialValue);
                    syncUi();
                  }}
                  onRemoveVariable={(graphId, varId) => {
                    engineRef.current?.visualGraphs.removeVariable(graphId, varId);
                    syncUi();
                  }}
                  onConnect={(graphId, fromNodeId, toNodeId, branch?: VisualEdgeBranch) => {
                    const eng = engineRef.current!;
                    eng.pushUndoSnapshot();
                    const res = eng.visualGraphs.connect(graphId, fromNodeId, toNodeId, branch);
                    syncUi();
                    return res.ok ? { ok: true } : { ok: false, error: res.error };
                  }}
                  onDisconnect={(graphId, edgeId) => {
                    const eng = engineRef.current!;
                    eng.pushUndoSnapshot();
                    eng.visualGraphs.disconnect(graphId, edgeId);
                    syncUi();
                  }}
                  onCompileAndBind={(graphId, attachEntityId) => {
                    const eng = engineRef.current!;
                    const g = eng.visualGraphs.get(graphId);
                    const compiled = eng.visualGraphs.compile(graphId, { instrumentPulses: true });
                    if (!g || !compiled) {
                      return { ok: false, message: 'Graph not found.' };
                    }
                    eng.pushUndoSnapshot();
                    let scriptId = g.scriptId;
                    let compileError: string | null = null;
                    if (scriptId && eng.scripts.getAsset(scriptId)) {
                      const upd = eng.scripts.updateScriptSource(
                        scriptId,
                        compiled.source,
                        `${compiled.className}.ts`
                      );
                      compileError = upd.error;
                    } else {
                      const created = eng.scripts.addScript(`${compiled.className}.ts`, compiled.source);
                      scriptId = created.asset.id;
                      compileError = created.error;
                      eng.visualGraphs.linkScriptId(graphId, scriptId);
                    }
                    if (compileError) {
                      syncUi();
                      return { ok: false, message: `Compile failed: ${compileError}` };
                    }
                    if (attachEntityId !== null && scriptId) {
                      eng.scripts.attach(attachEntityId, scriptId);
                    }
                    pushLog(
                      'ok',
                      `Compiled visual graph "${g.name}" → ${compiled.className}.ts${
                        attachEntityId !== null ? ` (bound to #${attachEntityId})` : ''
                      }`
                    );
                    syncUi();
                    return {
                      ok: true,
                      message: `Compiled ${compiled.className}.ts${
                        attachEntityId !== null ? ` & bound to entity #${attachEntityId}` : ''
                      }`,
                    };
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {dockTab === 'scripts' && (
            <ErrorBoundary compact fallbackTitle="Script Editor Error">
              <Suspense fallback={<LazyPanelLoader label="Monaco Script Editor" />}>
                <ScriptsPanel
                  scripts={snap.scripts}
                  diagnostics={snap.scriptDiagnostics}
                  bindings={snap.scriptBindings}
                  selectedEntityId={snap.selected?.id ?? null}
                  selectedEntityName={snap.selected?.name ?? null}
                  onAddScript={(name, source) => {
                    const eng = engineRef.current!;
                    eng.pushUndoSnapshot();
                    const res = eng.scripts.addScript(name, source);
                    syncUi();
                    return { id: res.asset.id, error: res.error };
                  }}
                  onSaveScript={(id, source, name) => {
                    const eng = engineRef.current!;
                    eng.pushUndoSnapshot();
                    const res = eng.scripts.updateScriptSource(id, source, name);
                    syncUi();
                    return res;
                  }}
                  onDeleteScript={(id) => {
                    const eng = engineRef.current!;
                    eng.pushUndoSnapshot();
                    eng.scripts.deleteScript(id);
                    syncUi();
                  }}
                  onAttach={(entityId, scriptId) => {
                    const eng = engineRef.current!;
                    eng.pushUndoSnapshot();
                    eng.scripts.attach(entityId, scriptId);
                    syncUi();
                  }}
                  onDetach={(bindingId) => {
                    const eng = engineRef.current!;
                    eng.pushUndoSnapshot();
                    eng.scripts.detach(bindingId);
                    syncUi();
                  }}
                  onToggleBinding={(bindingId, enabled) => {
                    engineRef.current?.scripts.setBindingEnabled(bindingId, enabled);
                    syncUi();
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {dockTab === 'rules' && (
            <RulesPanel
              rules={snap.rules}
              triggers={snap.triggers}
              rows={snap.rows}
              goalConfig={snap.goalConfig}
              hudConfig={snap.hudConfig}
              cameraRig={snap.cameraRig}
              levels={snap.levels}
              activeLevelIndex={snap.activeLevelIndex}
              score={snap.score}
              elapsedSec={snap.goalElapsedSec}
              goalStatus={snap.goalStatus}
              onAddRule={(input) => {
                const eng = engineRef.current;
                if (!eng) return;
                eng.pushUndoSnapshot();
                eng.rules.add(input);
                syncUi();
              }}
              onToggleRule={(id, enabled) => {
                engineRef.current?.rules.setEnabled(id, enabled);
                syncUi();
              }}
              onRemoveRule={(id) => {
                const eng = engineRef.current;
                if (!eng) return;
                eng.pushUndoSnapshot();
                eng.rules.remove(id);
                syncUi();
              }}
              onUpdateGoal={(patch) => {
                const eng = engineRef.current;
                if (!eng) return;
                eng.goalConfig = { ...eng.goalConfig, ...patch };
                syncUi();
              }}
              onResetScore={() => {
                const eng = engineRef.current;
                if (!eng) return;
                eng.score = 0;
                eng.goalElapsedSec = 0;
                eng.goalStatus = 'playing';
                syncUi();
              }}
              onUpdateHud={(patch) => {
                const eng = engineRef.current;
                if (!eng) return;
                eng.hudConfig = { ...eng.hudConfig, ...patch };
                syncUi();
              }}
              onUpdateCameraRig={(patch) => {
                const eng = engineRef.current;
                if (!eng) return;
                eng.cameraRig = { ...eng.cameraRig, ...patch };
                syncUi();
              }}
              onTestShake={() => {
                const eng = engineRef.current;
                if (!eng) return;
                eng.addCameraTrauma(0.65);
                pushLog('info', 'Triggered camera trauma shake test.');
                syncUi();
              }}
              onSaveCurrentLevel={() => {
                const eng = engineRef.current;
                if (!eng) return;
                eng.pushUndoSnapshot();
                const entry = eng.snapshotCurrentLevel();
                pushLog('ok', `Updated ${entry.name} snapshot.`);
                syncUi();
              }}
              onAddLevelFromCurrent={(name) => {
                const eng = engineRef.current;
                if (!eng) return;
                eng.pushUndoSnapshot();
                const idx = eng.addLevelFromCurrent(name);
                pushLog('ok', `Created ${eng.levels[idx]?.name ?? `Level ${idx + 1}`}.`);
                syncUi();
              }}
              onSwitchLevel={(idx) => {
                const eng = engineRef.current;
                if (!eng) return;
                eng.pushUndoSnapshot();
                if (eng.switchLevel(idx, eng.mode === 'play')) {
                  const first = eng.sceneGraph.flatten()[0]?.id ?? null;
                  pushLog('ok', `Switched to ${eng.levels[idx]?.name ?? `Level ${idx + 1}`}.`);
                  syncUi(first);
                }
              }}
              onDeleteLevel={(idx) => {
                const eng = engineRef.current;
                if (!eng || eng.levels.length <= 1) return;
                eng.pushUndoSnapshot();
                eng.levels.splice(idx, 1);
                eng.activeLevelIndex = Math.max(0, Math.min(eng.levels.length - 1, eng.activeLevelIndex));
                syncUi();
              }}
              onRenameLevel={(idx, name) => {
                const eng = engineRef.current;
                if (!eng || !eng.levels[idx]) return;
                eng.levels[idx].name = name.slice(0, 40) || `Level ${idx + 1}`;
                syncUi();
              }}
              onNextLevel={() => {
                const eng = engineRef.current;
                if (!eng) return;
                eng.advanceToNextLevel();
                const first = eng.sceneGraph.flatten()[0]?.id ?? null;
                syncUi(first);
              }}
            />
          )}

          {dockTab === 'systems' && (
            <div className="h-full overflow-y-auto px-4 py-2.5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2">
              {snap.systems.map((sys) => (
                <div
                  key={sys.id}
                  className={`rounded-lg p-2 border text-xs flex flex-col justify-between gap-1.5 ${
                    sys.enabled ? 'bg-[#14202a] border-white/12' : 'bg-[#0d1720] border-white/5 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0">
                      <div className="text-[9px] font-mono-num uppercase tracking-wider text-[#5ec4f2]">
                        {sys.phase}
                      </div>
                      <div className="font-semibold text-[11px] text-[#eef4f9] leading-snug truncate">
                        {sys.label}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={sys.enabled}
                      onChange={(e) => {
                        engineRef.current?.scheduler.setEnabled(sys.id, e.target.checked);
                        syncUi();
                      }}
                      aria-label={`Toggle ${sys.label}`}
                      className="accent-[#e88d2a] mt-0.5 cursor-pointer"
                    />
                  </div>
                  <div className="text-[10px] font-mono-num text-[#9eb6cb]">
                    {sys.lastMs.toFixed(3)}ms · #{sys.runCount}
                  </div>
                </div>
              ))}
            </div>
          )}

          {dockTab === 'diagnostics' && (
            <ErrorBoundary compact fallbackTitle="Diagnostics Error">
              <Suspense fallback={<LazyPanelLoader label="Diagnostics Lab" />}>
                <DiagnosticsLabPanel
                  swarmActive={snap.swarmActive}
                  swarmCount={snap.swarmCount}
                  swarmMode={snap.swarmMode}
                  swarmModePref={swarmModePref}
                  swarmSimMs={snap.swarmSimMs}
                  swarmCollisions={snap.swarmCollisions}
                  swarmMemoryBytes={snap.swarmMemoryBytes}
                  swarmChecksum={snap.swarmChecksum}
                  onSetSwarm={(cnt) => onSetSwarm(cnt)}
                  onSetSwarmMode={(m) => {
                    onSetSwarmModePref(m);
                    if (swarmRef.current?.active) swarmRef.current.setMode(m);
                    syncUi();
                  }}
                  onSwarmBurst={() => swarmRef.current?.burst(0, 1.4, 13)}
                  profilerSnap={snap.profilerSnap}
                  profilerHistory={snap.profilerHistory}
                  systems={snap.systems}
                  entityProfiles={snap.entityProfiles}
                  entityHeat={snap.entityHeat}
                  eventFeed={snap.eventFeed}
                  replayRecording={snap.replayRecording}
                  replayCount={snap.replayCount}
                  replayIndex={replayIndex}
                  replayDiff={replayDiff}
                  onToggleReplayRecord={() => {
                    const eng = engineRef.current;
                    if (!eng) return;
                    eng.replayRecording = !eng.replayRecording;
                    if (eng.replayRecording) {
                      eng.replay.record(eng.tick, eng.computeChecksum(), eng.score, eng.lastCollisions, eng.exportProject(), true);
                      onSetReplayIndex(Math.max(0, eng.replay.length - 1));
                    }
                    syncUi();
                  }}
                  onScrubReplay={onScrubReplay}
                  onClearReplay={() => {
                    engineRef.current?.replay.clear();
                    onSetReplayIndex(0);
                    onSetReplayDiff(null);
                    syncUi();
                  }}
                  benchBodies={benchBodies}
                  onChangeBenchBodies={onChangeBenchBodies}
                  benchmark={benchmark}
                  onRunBenchmark={onRunBenchmark}
                  selfTest={selfTest}
                  onRunSelfTest={onRunSelfTest}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {dockTab === 'json' && (
            <div className="h-full px-4 py-2.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onCopyJson}
                    className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={onDownloadJson}
                    className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Export JSON
                  </button>
                  <button
                    type="button"
                    onClick={onExportHtml}
                    className="px-2.5 py-1 rounded-md bg-[#5ec4f2] hover:bg-[#77cff5] text-[#0c1620] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Export Playable HTML
                  </button>
                  <button
                    type="button"
                    onClick={onImportJson}
                    className="px-2.5 py-1 rounded-md bg-[#e88d2a] hover:bg-[#f29f3f] text-[#111d27] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    Import
                  </button>
                </div>
                {jsonNotice && <span className="text-[11px] font-mono-num text-[#f7c883]">{jsonNotice}</span>}
              </div>
              <textarea
                value={jsonText}
                onChange={(e) => onSetJsonText(e.target.value)}
                spellCheck={false}
                className="flex-1 min-h-0 w-full rounded-lg bg-[#0a1219] border border-white/10 p-2 font-mono-num text-[11px] text-[#c6d8e7] resize-none focus:outline-none focus:border-[#5ec4f2]"
              />
            </div>
          )}
        </div>
      )}
    </footer>
  );
};
