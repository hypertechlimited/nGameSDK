import React, { useState } from 'react';
import { Cpu, Loader2, Sparkles, X } from 'lucide-react';
import { generateProceduralScenePlan, type AiScenePlan } from '../../engine';

interface AiSceneModalProps {
  open: boolean;
  currentSummary: string;
  onClose: () => void;
  onApplyPlan: (plan: AiScenePlan, mode: 'replace' | 'append') => void;
}

const PROMPT_CHIPS = [
  'Low-gravity moon pinball arena with 4 glowing energy bumpers and a 120 point goal',
  'Domino chain of 7 wooden crates knocked down by a fast heavy metal sphere into a finish gate',
  'Twin swinging pendulums linked with distance joints hitting a central rubber ball',
  'Bouncy sunset obstacle course with 3 jump pads that award points on entry',
];

export const AiSceneModal: React.FC<AiSceneModalProps> = ({
  open,
  currentSummary,
  onClose,
  onApplyPlan,
}) => {
  const [prompt, setPrompt] = useState(PROMPT_CHIPS[0]);
  const [mode, setMode] = useState<'replace' | 'append'>('replace');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewPlan, setPreviewPlan] = useState<AiScenePlan | null>(null);

  if (!open) return null;

  const handleGenerate = async () => {
    const clean = prompt.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setPreviewPlan(null);
    try {
      const resp = await fetch('./api/ai/build-scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: clean, currentSummary }),
      });
      if (resp.status === 404 || resp.status === 405) {
        setError(
          'Live AI backend (/api/ai/build-scene) is not running on this static host (e.g. GitHub Pages). Use "Procedural (Offline)" for instant seeded scene generation.'
        );
        return;
      }
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.plan) {
        setError(typeof data?.error === 'string' ? data.error : `Server returned HTTP ${resp.status}`);
        return;
      }
      setPreviewPlan(data.plan as AiScenePlan);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. Try "Procedural (Offline)" for instant client-side generation.`
          : 'Network error calling AI Scene Builder.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateOffline = () => {
    const clean = prompt.trim();
    if (!clean) return;
    setError(null);
    setPreviewPlan(generateProceduralScenePlan(clean, Date.now() & 0xffff));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl rounded-2xl bg-[#101b25] border border-white/15 shadow-2xl overflow-hidden text-[#eef4f9]">
        <div className="px-4 py-3 bg-[#0c141d] border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-display font-extrabold text-sm">
            <Sparkles className="w-4 h-4 text-[#e88d2a]" />
            Scene Blueprint Builder
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Scene Blueprint Builder"
            className="w-7 h-7 rounded-md hover:bg-white/10 flex items-center justify-center text-[#9eb6cb] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {PROMPT_CHIPS.map((chip, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setPrompt(chip)}
                className="px-2 py-1 rounded-md bg-white/8 hover:bg-white/15 text-[10px] text-[#c6d8e7] text-left cursor-pointer"
              >
                {chip.slice(0, 44)}…
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe a playable physics game scene, lighting mood, rules, and win goal..."
            className="w-full rounded-lg bg-[#091118] border border-white/15 p-2.5 text-xs text-[#eef4f9] focus:outline-none focus:border-[#5ec4f2] resize-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-[#14202a] p-1 rounded-lg border border-white/10">
              {(['replace', 'append'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold capitalize cursor-pointer ${
                    mode === m ? 'bg-[#5ec4f2] text-[#0c1620]' : 'text-[#9eb6cb]'
                  }`}
                >
                  {m} Scene
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={loading || !prompt.trim()}
                onClick={handleGenerateOffline}
                title="Deterministic client-side procedural generator (works offline and on GitHub Pages)"
                className="px-3 py-1.5 rounded-lg bg-[#192b3a] hover:bg-[#22394c] border border-white/15 disabled:opacity-50 text-[#eef4f9] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Cpu className="w-3.5 h-3.5 text-[#5ec4f2]" />
                Procedural (Offline)
              </button>

              <button
                type="button"
                disabled={loading || !prompt.trim()}
                onClick={handleGenerate}
                className="px-3.5 py-1.5 rounded-lg bg-[#e88d2a] hover:bg-[#f29f3f] disabled:opacity-50 text-[#111d27] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {loading ? 'Generating…' : 'AI Generate'}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-[#321b1b] border border-[#f59d7a]/45 p-2.5 text-xs text-[#f59d7a]">
              {error}
            </div>
          )}

          {previewPlan && (
            <div className="rounded-lg bg-[#0c1620] border border-[#5dd39e]/45 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-sm text-[#5dd39e]">{previewPlan.sceneTitle}</div>
                <span className="text-[10px] font-mono-num text-[#9eb6cb] uppercase">
                  {previewPlan.lightingPreset ?? 'studio'} · g={previewPlan.gravity ?? 9.8}
                </span>
              </div>
              {previewPlan.summary && (
                <p className="text-xs text-[#c6d8e7]">{previewPlan.summary}</p>
              )}
              <div className="text-[11px] font-mono-num text-[#f7c883]">
                {previewPlan.entities.length} entities · {previewPlan.joints?.length ?? 0} joints ·{' '}
                {previewPlan.triggers?.length ?? 0} triggers · {previewPlan.rules?.length ?? 0} rules
                {previewPlan.goal?.enabled ? ` · Goal ${previewPlan.goal.targetScore ?? 100}pts` : ''}
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPreviewPlan(null)}
                  className="px-3 py-1 rounded-md bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyPlan(previewPlan, mode);
                    setPreviewPlan(null);
                    onClose();
                  }}
                  className="px-3 py-1 rounded-md bg-[#5dd39e] hover:bg-[#71dfa9] text-[#0c1620] text-xs font-extrabold cursor-pointer"
                >
                  Apply to Viewport
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
