import React from 'react';
import {
  Check,
  Crosshair,
  Filter,
  Layers,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { getCategoryColor } from '../lib/palette';
import type { SemanticAtlasData } from '../types/semantic';

interface CategoryFilterSidebarProps {
  atlas: SemanticAtlasData | null;
  isDark: boolean;
  hiddenCategoryIds: Set<string>;
  focusedCategoryIds: Set<string>;
  focusModeActive: boolean;
  isolationStyle: 'isolate' | 'dim';
  minRelevance: number;
  filterQuery: string;
  matchedFilterCount: number | null;
  showEdges: boolean;
  showTerritories: boolean;
  labelDensity: 'sparse' | 'balanced' | 'dense';
  onFilterQueryChange: (q: string) => void;
  onMinRelevanceChange: (val: number) => void;
  onToggleCategory: (categoryId: string) => void;
  onShowAllCategories: () => void;
  onHideAllCategories: () => void;
  onInvertCategories: () => void;
  onToggleFocusCategory: (categoryId: string) => void;
  onToggleFocusMode: () => void;
  onExitFocusMode: () => void;
  onIsolationStyleChange: (style: 'isolate' | 'dim') => void;
  onShowEdgesChange: (show: boolean) => void;
  onShowTerritoriesChange: (show: boolean) => void;
  onLabelDensityChange: (density: 'sparse' | 'balanced' | 'dense') => void;
}

export function CategoryFilterSidebar({
  atlas,
  isDark,
  hiddenCategoryIds,
  focusedCategoryIds,
  focusModeActive,
  isolationStyle,
  minRelevance,
  filterQuery,
  matchedFilterCount,
  showEdges,
  showTerritories,
  labelDensity,
  onFilterQueryChange,
  onMinRelevanceChange,
  onToggleCategory,
  onShowAllCategories,
  onHideAllCategories,
  onInvertCategories,
  onToggleFocusCategory,
  onToggleFocusMode,
  onExitFocusMode,
  onIsolationStyleChange,
  onShowEdgesChange,
  onShowTerritoriesChange,
  onLabelDensityChange,
}: CategoryFilterSidebarProps) {
  const categories = atlas?.categories ?? [];
  const totalCategories = categories.length;
  const visibleCategoryCount = categories.filter((c) => !hiddenCategoryIds.has(c.id)).length;
  const maxWordsInCat = Math.max(1, ...categories.map((c) => c.wordCount));

  // Count how many nodes currently pass both category and relevance filters
  const activeNodeCount = atlas
    ? atlas.nodes.filter((n) => {
        if (hiddenCategoryIds.has(n.categoryId)) return false;
        if (focusModeActive && focusedCategoryIds.size > 0 && !focusedCategoryIds.has(n.categoryId)) {
          return false;
        }
        if (!n.isSeed && n.relevance < minRelevance) return false;
        return true;
      }).length
    : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Live Concept Highlight Search */}
      <div>
        <div className="relative">
          <Filter className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => onFilterQueryChange(e.target.value)}
            placeholder="Highlight concepts in map..."
            className="h-8.5 w-full rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 pl-8 pr-14 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 dark:focus:border-sky-400 focus:outline-none transition-colors"
          />
          {filterQuery && (
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              {matchedFilterCount !== null && (
                <span className="font-mono text-[11px] tabular-nums text-amber-600 dark:text-amber-400">
                  {matchedFilterCount}
                </span>
              )}
              <button
                type="button"
                onClick={() => onFilterQueryChange('')}
                aria-label="Clear concept filter"
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Focus Mode Isolation Panel */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Crosshair
              className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                focusModeActive
                  ? 'text-blue-600 dark:text-sky-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            />
            <span className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              Cluster Focus Mode
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={focusModeActive}
            disabled={!atlas || categories.length === 0}
            onClick={onToggleFocusMode}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-40 ${
              focusModeActive
                ? 'bg-blue-600 dark:bg-sky-500'
                : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white dark:bg-slate-950 shadow-xs transition-transform duration-200 ${
                focusModeActive ? 'translate-x-4.5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        <p className="mt-1.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
          {focusModeActive && focusedCategoryIds.size > 0
            ? `Isolating ${focusedCategoryIds.size} selected ${focusedCategoryIds.size === 1 ? 'cluster' : 'clusters'}. Click additional clusters to compare bridges.`
            : 'Select any cluster below to smoothly isolate its concepts and connections.'}
        </p>

        <AnimatePresence initial={false}>
          {focusModeActive && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-800 pt-2.5"
            >
              <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-200/70 dark:bg-slate-800 p-0.5 flex-1">
                <button
                  type="button"
                  onClick={() => onIsolationStyleChange('isolate')}
                  className={`rounded py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    isolationStyle === 'isolate'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Full Isolate
                </button>
                <button
                  type="button"
                  onClick={() => onIsolationStyleChange('dim')}
                  className={`rounded py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    isolationStyle === 'dim'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Ghost Context
                </button>
              </div>

              <button
                type="button"
                onClick={onExitFocusMode}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3 w-3" />
                Exit
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Dynamic Semantic Color Category Filters */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h2 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              Semantic Color Categories
            </h2>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {atlas ? `${visibleCategoryCount}/${totalCategories}` : '—'}
          </span>
        </div>

        {/* Bulk Category Actions */}
        {atlas && totalCategories > 0 && (
          <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={onShowAllCategories}
                disabled={visibleCategoryCount === totalCategories && !focusModeActive}
                className="font-medium hover:text-blue-600 dark:hover:text-sky-400 disabled:opacity-40 transition-colors"
              >
                All
              </button>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                ·
              </span>
              <button
                type="button"
                onClick={onHideAllCategories}
                disabled={visibleCategoryCount === 0}
                className="font-medium hover:text-blue-600 dark:hover:text-sky-400 disabled:opacity-40 transition-colors"
              >
                None
              </button>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                ·
              </span>
              <button
                type="button"
                onClick={onInvertCategories}
                className="font-medium hover:text-blue-600 dark:hover:text-sky-400 transition-colors"
              >
                Invert
              </button>
            </div>

            <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500">
              {activeNodeCount.toLocaleString()} shown
            </span>
          </div>
        )}

        {/* Color Category Toggle List */}
        {atlas ? (
          <div className="mt-2.5 flex flex-col gap-1.5">
            {categories.map((cat) => {
              const col = getCategoryColor(cat.colorIndex, isDark);
              const isVisible = !hiddenCategoryIds.has(cat.id);
              const isFocused = focusModeActive && focusedCategoryIds.has(cat.id);
              const isDimmedByFocus =
                focusModeActive && focusedCategoryIds.size > 0 && !focusedCategoryIds.has(cat.id);
              const barPct = Math.max(8, Math.round((cat.wordCount / maxWordsInCat) * 100));

              return (
                <div
                  key={cat.id}
                  className={`group rounded-lg border transition-all duration-150 ${
                    isFocused
                      ? 'border-blue-500/60 dark:border-sky-400/60 bg-blue-50/50 dark:bg-sky-950/25'
                      : 'border-transparent hover:border-slate-200 dark:hover:border-slate-800 hover:bg-slate-50/90 dark:hover:bg-slate-900/60'
                  } ${!isVisible || isDimmedByFocus ? 'opacity-50' : 'opacity-100'}`}
                >
                  <div className="flex items-start gap-2.5 px-2.5 py-2">
                    {/* Color Checkbox Toggle */}
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isVisible}
                      aria-label={`Toggle ${cat.name} visibility`}
                      onClick={() => onToggleCategory(cat.id)}
                      className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-all duration-150"
                      style={{
                        backgroundColor: isVisible ? col.primary : 'transparent',
                        borderColor: col.primary,
                      }}
                    >
                      {isVisible && (
                        <Check className="h-3 w-3 text-white dark:text-slate-950 stroke-[3]" />
                      )}
                    </button>

                    {/* Category Details (Click to Isolate/Focus) */}
                    <button
                      type="button"
                      onClick={() => onToggleFocusCategory(cat.id)}
                      className="min-w-0 flex-1 text-left"
                      title={
                        isFocused
                          ? `Remove ${cat.name} from focus`
                          : `Isolate ${cat.name} in Focus Mode`
                      }
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {cat.name}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                          {cat.wordCount}
                        </span>
                      </div>

                      <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400 line-clamp-1">
                        {cat.description}
                      </p>

                      {/* Color Proportion Meter */}
                      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-200/70 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: isVisible ? `${barPct}%` : '0%',
                            backgroundColor: col.primary,
                          }}
                        />
                      </div>
                    </button>

                    {/* Direct Focus Isolate Button */}
                    <button
                      type="button"
                      onClick={() => onToggleFocusCategory(cat.id)}
                      aria-label={isFocused ? `Unfocus ${cat.name}` : `Focus ${cat.name}`}
                      title={isFocused ? 'Focused — click to toggle' : 'Isolate cluster'}
                      className={`mt-0.5 flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-md transition-colors ${
                        isFocused
                          ? 'bg-blue-600 dark:bg-sky-500 text-white dark:text-slate-950'
                          : 'text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      <Crosshair className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-3 text-xs text-slate-400">
            Run a semantic search to populate color categories.
          </div>
        )}
      </div>

      {/* Dynamic Relevance Threshold Filter */}
      <div className="border-t border-slate-200 dark:border-slate-800/90 pt-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" />
            <label
              htmlFor="relevance-threshold-slider"
              className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              Relevance Filter
            </label>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {minRelevance > 0 ? `≥ ${Math.round(minRelevance * 100)}%` : 'All'}
          </span>
        </div>

        <input
          id="relevance-threshold-slider"
          type="range"
          min={0}
          max={0.85}
          step={0.05}
          value={minRelevance}
          onChange={(e) => onMinRelevanceChange(Number(e.target.value))}
          className="atlas-slider mt-2.5 w-full"
        />
      </div>

      {/* Canvas Layer Options */}
      <div className="border-t border-slate-200 dark:border-slate-800/90 pt-4">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-slate-400" />
          <h2 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
            Canvas Layers
          </h2>
        </div>

        <div className="mt-2.5 flex flex-col gap-2.5">
          <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <span>Knowledge Graph Edges</span>
            <input
              type="checkbox"
              checked={showEdges}
              onChange={(e) => onShowEdgesChange(e.target.checked)}
              className="h-3.5 w-3.5 accent-blue-600 dark:accent-sky-400 rounded"
            />
          </label>

          <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <span>Cluster Territories</span>
            <input
              type="checkbox"
              checked={showTerritories}
              onChange={(e) => onShowTerritoriesChange(e.target.checked)}
              className="h-3.5 w-3.5 accent-blue-600 dark:accent-sky-400 rounded"
            />
          </label>

          <div>
            <div className="text-xs text-slate-600 dark:text-slate-300 mb-1.5">
              Label Density
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-md bg-slate-100 dark:bg-slate-900 p-0.5">
              {(['sparse', 'balanced', 'dense'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => onLabelDensityChange(level)}
                  className={`rounded py-1 text-[11px] font-medium capitalize transition-colors ${
                    labelDensity === level
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
