import React from 'react';
import { ArrowRight, Calculator, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { WordMathResult, WordMathTerm } from '../types/semantic';

interface WordMathPanelProps {
  terms: WordMathTerm[];
  onChangeTerms: (terms: WordMathTerm[]) => void;
  onCompute: (customTerms?: WordMathTerm[]) => void;
  isLoading: boolean;
  error: string | null;
  result: WordMathResult | null;
  onExploreWord: (word: string) => void;
  onFitVectorPlane: () => void;
}

const PRESET_EQUATIONS: Array<{
  label: string;
  terms: Array<{ word: string; sign: 1 | -1 }>;
}> = [
  {
    label: 'King − Man + Woman',
    terms: [
      { word: 'King', sign: 1 },
      { word: 'Man', sign: -1 },
      { word: 'Woman', sign: 1 },
    ],
  },
  {
    label: 'Paris − France + Japan',
    terms: [
      { word: 'Paris', sign: 1 },
      { word: 'France', sign: -1 },
      { word: 'Japan', sign: 1 },
    ],
  },
  {
    label: 'Microscope − Biology + Astronomy',
    terms: [
      { word: 'Microscope', sign: 1 },
      { word: 'Biology', sign: -1 },
      { word: 'Astronomy', sign: 1 },
    ],
  },
  {
    label: 'Library − Books + Music',
    terms: [
      { word: 'Library', sign: 1 },
      { word: 'Books', sign: -1 },
      { word: 'Music', sign: 1 },
    ],
  },
];

export function WordMathPanel({
  terms,
  onChangeTerms,
  onCompute,
  isLoading,
  error,
  result,
  onExploreWord,
  onFitVectorPlane,
}: WordMathPanelProps) {
  const updateTerm = (id: string, patch: Partial<WordMathTerm>) => {
    onChangeTerms(terms.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const removeTerm = (id: string) => {
    if (terms.length <= 2) return;
    onChangeTerms(terms.filter((t) => t.id !== id));
  };

  const addTerm = () => {
    if (terms.length >= 5) return;
    onChangeTerms([
      ...terms,
      {
        id: `term-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        word: '',
        sign: 1,
        weight: 1,
      },
    ]);
  };

  const loadPreset = (presetTerms: Array<{ word: string; sign: 1 | -1 }>) => {
    const next: WordMathTerm[] = presetTerms.map((pt, idx) => ({
      id: `preset-${idx}-${Date.now()}`,
      word: pt.word,
      sign: pt.sign,
      weight: 1,
    }));
    onChangeTerms(next);
    onCompute(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCompute();
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Concept Vector Equation
          </h2>
          {result && (
            <button
              type="button"
              onClick={onFitVectorPlane}
              className="text-xs font-medium text-blue-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              Center Vector
            </button>
          )}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Add or subtract concept embeddings to discover semantic analogies and relational bridges.
        </p>

        <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-2">
          {terms.map((term, idx) => (
            <div key={term.id} className="flex items-center gap-1.5">
              {idx === 0 ? (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                  +
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => updateTerm(term.id, { sign: term.sign === 1 ? -1 : 1 })}
                  title="Toggle add or subtract"
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border font-mono text-sm font-semibold transition-colors ${
                    term.sign === 1
                      ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                      : 'border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {term.sign === 1 ? '+' : '−'}
                </button>
              )}

              <input
                type="text"
                value={term.word}
                onChange={(e) => updateTerm(term.id, { word: e.target.value })}
                placeholder={idx === 0 ? 'Base concept (e.g. King)' : 'Concept term'}
                className="h-9 min-w-0 flex-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 px-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 dark:focus:border-sky-400 focus:outline-none"
              />

              {terms.length > 2 && (
                <button
                  type="button"
                  onClick={() => removeTerm(term.id)}
                  aria-label="Remove term"
                  className="flex h-9 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}

          <div className="mt-1 flex items-center gap-2">
            {terms.length < 5 && (
              <button
                type="button"
                onClick={addTerm}
                className="flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Term
              </button>
            )}

            <button
              type="submit"
              disabled={isLoading || terms.filter((t) => t.word.trim()).length < 2}
              className="ml-auto flex items-center gap-1.5 rounded-md bg-blue-600 dark:bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-blue-700 dark:hover:bg-sky-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Calculator className="h-3.5 w-3.5" />
              {isLoading ? 'Computing...' : 'Solve Vector'}
            </button>
          </div>
        </form>

        {/* Curated Preset Equations */}
        <div className="mt-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Example equations
          </div>
          <div className="mt-2 flex flex-col gap-1">
            {PRESET_EQUATIONS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={isLoading}
                onClick={() => loadPreset(preset.terms)}
                className="flex items-center justify-between rounded-md px-2 py-1.5 text-left text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
              >
                <span className="font-mono truncate">{preset.label}</span>
                <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Results Display */}
      {result && (
        <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              {result.analogyAxis}
            </h3>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              {result.embeddingGrounded ? 'Cosine Match' : 'Semantic Match'}
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {result.explanation}
          </p>

          <div className="mt-4 flex flex-col divide-y divide-slate-200/80 dark:divide-slate-800/80">
            {result.candidates.map((cand, idx) => {
              const barWidth = Math.max(8, Math.min(100, Math.round(cand.cosineSimilarity * 100)));
              return (
                <div key={cand.word} className="py-2.5 first:pt-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onExploreWord(cand.word)}
                      className="group flex items-center gap-1.5 text-left font-display text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-sky-400 transition-colors"
                      title={`Explore "${cand.word}" as a new semantic atlas`}
                    >
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span>{cand.word}</span>
                    </button>
                    <span className="font-mono text-xs font-medium tabular-nums text-slate-700 dark:text-slate-300">
                      {cand.cosineSimilarity.toFixed(3)}
                    </span>
                  </div>

                  {/* Proportional cosine alignment bar */}
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-200/70 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        idx === 0
                          ? 'bg-amber-500 dark:bg-amber-400'
                          : 'bg-blue-600/75 dark:bg-sky-400/75'
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>

                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-snug">
                    {cand.relationNote}
                  </p>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onCompute()}
            disabled={isLoading}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-800 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Recompute Equation
          </button>
        </div>
      )}
    </div>
  );
}
