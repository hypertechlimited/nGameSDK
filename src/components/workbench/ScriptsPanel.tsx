import React, { useEffect, useMemo, useRef, useState } from 'react';
import Editor, { type Monaco } from '@monaco-editor/react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Code2,
  Link2,
  Play,
  Plus,
  Trash2,
  Unlink,
  Zap,
} from 'lucide-react';
import {
  GAME_BEHAVIOUR_DTS,
  SCRIPT_TEMPLATES,
  validateScriptDiagnostics,
  type ScriptAsset,
  type ScriptBinding,
  type ScriptDiagnostic,
} from '../../engine';

interface ScriptsPanelProps {
  scripts: ScriptAsset[];
  diagnostics: ScriptDiagnostic[];
  bindings: ScriptBinding[];
  selectedEntityId: number | null;
  selectedEntityName: string | null;
  onAddScript: (name: string, source: string) => { id: string; error: string | null };
  onSaveScript: (id: string, source: string, name?: string) => { ok: boolean; error: string | null };
  onDeleteScript: (id: string) => void;
  onAttach: (entityId: number, scriptId: string) => void;
  onDetach: (bindingId: string) => void;
  onToggleBinding: (bindingId: string, enabled: boolean) => void;
}

let dtsRegistered = false;

const SDK_SNIPPETS = [
  {
    id: 'move',
    label: '+WASD Move',
    code: '    this.rigidbody.addForce(this.input.moveX * 18, this.input.moveY * 18);\n',
  },
  {
    id: 'shake',
    label: '+Shake',
    code: '    this.world.shakeCamera(0.45);\n',
  },
  {
    id: 'score',
    label: '+Score+FX',
    code: '    this.world.addScore(15);\n    this.world.emitBurst(this.transform.x, this.transform.y, 12, "energy");\n',
  },
  {
    id: 'next',
    label: '+NextLevel',
    code: '    this.world.nextLevel();\n',
  },
];

export const ScriptsPanel: React.FC<ScriptsPanelProps> = ({
  scripts,
  diagnostics,
  bindings,
  selectedEntityId,
  selectedEntityName,
  onAddScript,
  onSaveScript,
  onDeleteScript,
  onAttach,
  onDetach,
  onToggleBinding,
}) => {
  const [activeId, setActiveId] = useState<string | null>(scripts[0]?.id ?? null);
  const [draft, setDraft] = useState<string>('');
  const [nameDraft, setNameDraft] = useState<string>('');
  const [hotReload, setHotReload] = useState(true);
  const [usePlainEditor, setUsePlainEditor] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const monacoRef = useRef<Monaco | null>(null);
  const editorRef = useRef<Parameters<NonNullable<React.ComponentProps<typeof Editor>['onMount']>>[0] | null>(null);

  const activeScript = scripts.find((s) => s.id === activeId) ?? scripts[0] ?? null;
  const activeDiag = activeScript
    ? diagnostics.find((d) => d.scriptId === activeScript.id) ?? null
    : null;

  const markers = useMemo(() => (activeScript ? validateScriptDiagnostics(draft) : []), [activeScript, draft]);

  useEffect(() => {
    if (activeScript) {
      setActiveId(activeScript.id);
      setDraft(activeScript.source);
      setNameDraft(activeScript.name);
    } else {
      setDraft('');
      setNameDraft('');
    }
  }, [activeScript?.id]);

  // Sync inline error/warning markers into Monaco editor
  useEffect(() => {
    const monaco = monacoRef.current;
    const editor = editorRef.current;
    if (!monaco || !editor) return;
    const model = editor.getModel();
    if (!model) return;
    monaco.editor.setModelMarkers(
      model,
      'alpencore-script',
      markers.map((m) => ({
        startLineNumber: m.line,
        startColumn: m.column,
        endLineNumber: m.line,
        endColumn: Math.max(m.column + 8, model.getLineMaxColumn(Math.min(m.line, model.getLineCount()))),
        message: m.message,
        severity: m.severity === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
      }))
    );
  }, [markers, activeScript?.id]);

  // Debounced live hot-reload recompilation
  useEffect(() => {
    if (!hotReload || !activeScript) return;
    if (draft === activeScript.source && nameDraft === activeScript.name) return;
    const t = window.setTimeout(() => {
      const res = onSaveScript(activeScript.id, draft, nameDraft);
      setStatusMsg(
        res.ok
          ? { ok: true, text: `Hot-reloaded ${nameDraft || activeScript.name}` }
          : { ok: false, text: res.error ?? 'Compile error' }
      );
    }, 450);
    return () => window.clearTimeout(t);
  }, [draft, nameDraft, hotReload, activeScript, onSaveScript]);

  const entityBindings =
    selectedEntityId !== null ? bindings.filter((b) => b.entityId === selectedEntityId) : [];

  const handleCreateFromTemplate = (tplId: string) => {
    const tpl = SCRIPT_TEMPLATES.find((t) => t.id === tplId) ?? SCRIPT_TEMPLATES[0];
    const res = onAddScript(`${tpl.className}.ts`, tpl.source);
    setActiveId(res.id);
    setDraft(tpl.source);
    setNameDraft(`${tpl.className}.ts`);
    setStatusMsg(
      res.error
        ? { ok: false, text: res.error }
        : { ok: true, text: `Created & compiled ${tpl.className}.ts` }
    );
  };

  const handleCompileSave = () => {
    if (!activeScript) return;
    const res = onSaveScript(activeScript.id, draft, nameDraft);
    setStatusMsg(
      res.ok
        ? { ok: true, text: `Compiled ${nameDraft || activeScript.name} cleanly` }
        : { ok: false, text: res.error ?? 'Compile error' }
    );
  };

  const handleBeforeMount = (monaco: Monaco) => {
    monacoRef.current = monaco;
    if (!dtsRegistered) {
      dtsRegistered = true;
      monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
        target: monaco.languages.typescript.ScriptTarget.ES2020,
        allowNonTsExtensions: true,
        noEmit: true,
        strict: false,
      });
      monaco.languages.typescript.typescriptDefaults.addExtraLib(
        GAME_BEHAVIOUR_DTS,
        'ts:alpencore/game-behaviour.d.ts'
      );
    }
  };

  const handleFallbackKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const next = `${draft.slice(0, start)}  ${draft.slice(end)}`;
      setDraft(next);
      window.requestAnimationFrame(() => {
        ta.selectionStart = start + 2;
        ta.selectionEnd = start + 2;
      });
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      handleCompileSave();
    }
  };

  const errorCount = markers.filter((m) => m.severity === 'error').length;
  const warnCount = markers.filter((m) => m.severity === 'warning').length;

  return (
    <div className="h-full grid grid-cols-1 md:grid-cols-12 text-xs overflow-hidden">
      {/* Left: Project Script Assets */}
      <div className="md:col-span-3 border-r border-white/10 bg-[#0d1720] flex flex-col min-h-0">
        <div className="px-2.5 py-1.5 border-b border-white/10 flex items-center justify-between gap-2">
          <span className="font-bold text-[#eef4f9] flex items-center gap-1.5">
            <Code2 className="w-3.5 h-3.5 text-[#5ec4f2]" />
            TS Scripts ({scripts.length})
          </span>
          <button
            type="button"
            onClick={() => handleCreateFromTemplate('empty')}
            className="px-2 py-0.5 rounded bg-[#e88d2a] hover:bg-[#f29f3f] text-[#141f29] font-bold text-[10px] flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            New
          </button>
        </div>

        <div className="px-2 py-1.5 border-b border-white/10 flex flex-wrap gap-1">
          {SCRIPT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => handleCreateFromTemplate(tpl.id)}
              title={tpl.description}
              className="px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/15 text-[10px] font-semibold text-[#c6d8e7] cursor-pointer"
            >
              +{tpl.label.split(' ')[0]}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
          {scripts.length === 0 && (
            <div className="text-[11px] text-[#8ea6bc] p-2 leading-relaxed">
              No scripts yet. Click a template above to add a Unity-style{' '}
              <span className="font-mono-num text-[#f7c883]">GameBehaviour</span>.
            </div>
          )}
          {scripts.map((scr) => {
            const diag = diagnostics.find((d) => d.scriptId === scr.id);
            const selected = activeScript?.id === scr.id;
            return (
              <div
                key={scr.id}
                onClick={() => setActiveId(scr.id)}
                className={`px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer ${
                  selected ? 'bg-[#1c3142] text-white' : 'hover:bg-white/5 text-[#c6d8e7]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {diag && !diag.compiled ? (
                    <AlertCircle className="w-3.5 h-3.5 text-[#f08b7d] shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#5dd39e] shrink-0" />
                  )}
                  <span className="font-mono-num text-[11px] truncate">{scr.name}</span>
                </div>
                <button
                  type="button"
                  aria-label={`Delete ${scr.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteScript(scr.id);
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

      {/* Center: Monaco TypeScript Editor with IntelliSense & Hot Reload */}
      <div className="md:col-span-6 border-r border-white/10 flex flex-col min-h-0 bg-[#0b131b]">
        {activeScript ? (
          <>
            <div className="px-2.5 py-1 border-b border-white/10 bg-[#101c26] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  aria-label="Script filename"
                  className="bg-[#0b131b] border border-white/15 rounded px-2 py-0.5 font-mono-num text-[11px] text-[#eef4f9] w-36"
                />
                <button
                  type="button"
                  onClick={() => setHotReload((h) => !h)}
                  title="Auto-recompile scripts while typing"
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold flex items-center gap-1 cursor-pointer ${
                    hotReload ? 'bg-[#e88d2a]/25 text-[#f7c883]' : 'bg-white/8 text-[#9eb6cb]'
                  }`}
                >
                  <Zap className="w-2.5 h-2.5" />
                  Hot
                </button>
                <button
                  type="button"
                  onClick={() => setUsePlainEditor((v) => !v)}
                  className="px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/15 text-[9px] font-semibold text-[#c6d8e7] cursor-pointer"
                >
                  {usePlainEditor ? 'Monaco' : 'Plain'}
                </button>
              </div>

              <div className="flex items-center gap-2">
                {errorCount > 0 && (
                  <span className="font-mono-num text-[10px] text-[#ff9f92] flex items-center gap-0.5">
                    <AlertCircle className="w-3 h-3" />
                    {errorCount}
                  </span>
                )}
                {warnCount > 0 && (
                  <span className="font-mono-num text-[10px] text-[#f7c883] flex items-center gap-0.5">
                    <AlertTriangle className="w-3 h-3" />
                    {warnCount}
                  </span>
                )}
                {activeDiag && (
                  <span className="hidden sm:inline font-mono-num text-[10px] text-[#9eb6cb]">
                    {activeDiag.lastMs.toFixed(2)}ms · {activeDiag.attachedCount} bound
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleCompileSave}
                  className="px-2 py-0.5 rounded bg-[#5dd39e] hover:bg-[#70e0ae] text-[#0b1d15] font-bold text-[10px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3 h-3 fill-current" />
                  Compile
                </button>
              </div>
            </div>

            <div className="px-2.5 py-1 border-b border-white/10 bg-[#0d1720] flex items-center gap-1 overflow-x-auto shrink-0">
              <span className="text-[9px] font-bold uppercase tracking-wider text-[#9eb6cb] mr-1">
                SDK:
              </span>
              {SDK_SNIPPETS.map((sn) => (
                <button
                  key={sn.id}
                  type="button"
                  onClick={() => {
                    const idx = draft.indexOf('onFixedUpdate');
                    const braceIdx = idx >= 0 ? draft.indexOf('{', idx) : draft.lastIndexOf('}');
                    if (braceIdx >= 0 && idx >= 0) {
                      const next = `${draft.slice(0, braceIdx + 1)}\n${sn.code}${draft.slice(braceIdx + 1)}`;
                      setDraft(next);
                    } else {
                      setDraft(`${draft}\n${sn.code}`);
                    }
                  }}
                  className="px-1.5 py-0.5 rounded bg-[#14202a] hover:bg-[#1e3140] border border-white/10 text-[9px] font-mono-num font-semibold text-[#5ec4f2] cursor-pointer whitespace-nowrap"
                >
                  {sn.label}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 relative overflow-hidden">
              {usePlainEditor ? (
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleFallbackKeyDown}
                  spellCheck={false}
                  aria-label="TypeScript GameBehaviour editor"
                  className="w-full h-full bg-[#0b131b] text-[#e6f0f8] font-mono-num text-[11px] leading-relaxed p-2.5 resize-none focus:outline-none overflow-y-auto"
                />
              ) : (
                <Editor
                  height="100%"
                  defaultLanguage="typescript"
                  theme="vs-dark"
                  value={draft}
                  onChange={(val) => setDraft(val ?? '')}
                  beforeMount={handleBeforeMount}
                  onMount={(ed, monaco) => {
                    editorRef.current = ed;
                    monacoRef.current = monaco;
                    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
                      handleCompileSave();
                    });
                  }}
                  loading={
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      spellCheck={false}
                      className="w-full h-full bg-[#0b131b] text-[#e6f0f8] font-mono-num text-[11px] leading-relaxed p-2.5 resize-none focus:outline-none"
                    />
                  }
                  options={{
                    minimap: { enabled: false },
                    fontSize: 12,
                    fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                    tabSize: 2,
                    lineNumbersMinChars: 3,
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                    padding: { top: 8, bottom: 8 },
                    suggestOnTriggerCharacters: true,
                  }}
                />
              )}
            </div>

            {(statusMsg || activeDiag?.compileError || activeDiag?.lastRuntimeError || markers.length > 0) && (
              <div
                className={`px-2.5 py-1 border-t border-white/10 font-mono-num text-[10px] truncate shrink-0 ${
                  errorCount > 0 ||
                  activeDiag?.compileError ||
                  activeDiag?.lastRuntimeError ||
                  (statusMsg && !statusMsg.ok)
                    ? 'bg-[#2c1517] text-[#ff9f92]'
                    : warnCount > 0
                    ? 'bg-[#2b2210] text-[#f7c883]'
                    : 'bg-[#10271e] text-[#6ce6ae]'
                }`}
              >
                {markers[0]
                  ? `L${markers[0].line}: ${markers[0].message}`
                  : activeDiag?.compileError || activeDiag?.lastRuntimeError || statusMsg?.text}
              </div>
            )}
          </>
        ) : (
          <div className="h-full flex items-center justify-center text-[#8ea6bc] text-xs px-4 text-center">
            Select or create a TypeScript GameBehaviour script to edit (Monaco IntelliSense + live hot-reload).
          </div>
        )}
      </div>

      {/* Right: Entity Script Attachments */}
      <div className="md:col-span-3 bg-[#0d1720] flex flex-col min-h-0 p-2 gap-2 overflow-y-auto">
        <div className="text-[11px] font-bold text-[#eef4f9] truncate">
          {selectedEntityName ? `Attached: ${selectedEntityName}` : 'Select an Entity'}
        </div>

        {selectedEntityId !== null && activeScript && (
          <button
            type="button"
            onClick={() => onAttach(selectedEntityId, activeScript.id)}
            className="w-full py-1.5 px-2 rounded-lg bg-[#213a4d] hover:bg-[#2c4c63] text-[#eef4f9] font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 text-[#5ec4f2]" />
            Attach {activeScript.name}
          </button>
        )}

        <div className="space-y-1">
          {selectedEntityId === null && (
            <div className="text-[10px] text-[#8ea6bc]">
              Pick an object in Hierarchy to attach gameplay scripts.
            </div>
          )}
          {selectedEntityId !== null && entityBindings.length === 0 && (
            <div className="text-[10px] text-[#8ea6bc]">
              No scripts attached. Scripts run automatically on Play.
            </div>
          )}
          {entityBindings.map((b) => {
            const asset = scripts.find((s) => s.id === b.scriptId);
            const diag = diagnostics.find((d) => d.scriptId === b.scriptId);
            return (
              <div
                key={b.id}
                className="px-2 py-1.5 rounded bg-[#14202a] border border-white/10 flex items-center justify-between gap-2"
              >
                <label className="flex items-center gap-1.5 min-w-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={b.enabled}
                    onChange={(e) => onToggleBinding(b.id, e.target.checked)}
                    className="accent-[#5dd39e]"
                  />
                  <span className="font-mono-num text-[10px] text-[#eef4f9] truncate">
                    {asset?.name ?? b.scriptId}
                  </span>
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  {diag && diag.runtimeErrors > 0 && (
                    <span className="text-[10px] font-mono-num text-[#ff9f92]">
                      {diag.runtimeErrors}e
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label="Detach script"
                    onClick={() => onDetach(b.id)}
                    className="text-[#8ea6bc] hover:text-[#f08b7d] cursor-pointer"
                  >
                    <Unlink className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
