import React from 'react';
import {
  ArrowUpRight,
  Calculator,
  Compass,
  GitBranch,
  X,
} from 'lucide-react';
import { getCategoryColor } from '../lib/palette';
import type {
  SemanticAtlasData,
  SemanticEdge,
  SemanticNode,
} from '../types/semantic';

interface ConceptInspectorProps {
  atlas: SemanticAtlasData;
  node: SemanticNode;
  isDark: boolean;
  isExpanding: boolean;
  onClose: () => void;
  onSelectNeighbor: (nodeId: string) => void;
  onExploreAsSeed: (word: string) => void;
  onExpandNeighbors: (node: SemanticNode) => void;
  onSendToWordMath: (word: string) => void;
}

export function ConceptInspector({
  atlas,
  node,
  isDark,
  isExpanding,
  onClose,
  onSelectNeighbor,
  onExploreAsSeed,
  onExpandNeighbors,
  onSendToWordMath,
}: ConceptInspectorProps) {
  const category = atlas.categories.find((c) => c.id === node.categoryId);
  const catColor = getCategoryColor(node.categoryIndex, isDark);

  const nodeById = new Map<string, SemanticNode>();
  for (const n of atlas.nodes) nodeById.set(n.id, n);

  const connections: Array<{ edge: SemanticEdge; other: SemanticNode; direction: 'out' | 'in' }> = [];
  for (const e of atlas.edges) {
    if (e.source === node.id) {
      const other = nodeById.get(e.target);
      if (other) connections.push({ edge: e, other, direction: 'out' });
    } else if (e.target === node.id) {
      const other = nodeById.get(e.source);
      if (other) connections.push({ edge: e, other, direction: 'in' });
    }
  }
  connections.sort((a, b) => b.edge.weight - a.edge.weight);

  return (
    <aside className="w-full sm:w-[320px] shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D121E] flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 break-words">
            {node.word}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
              <span
                className="inline-block h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: catColor.primary }}
              />
              {category?.name || 'Concept'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{node.partOfSpeech}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {(node.relevance * 100).toFixed(0)}% match
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Definition
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {node.definition}
          </p>
        </div>

        {/* Interactive Actions */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onExploreAsSeed(node.word)}
            className="flex items-center justify-center gap-2 rounded-md bg-blue-600 dark:bg-sky-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-blue-700 dark:hover:bg-sky-400 transition-colors"
          >
            <Compass className="h-3.5 w-3.5" />
            Explore as New Seed
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isExpanding}
              onClick={() => onExpandNeighbors(node)}
              className="flex items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <GitBranch className="h-3.5 w-3.5 shrink-0" />
              {isExpanding ? 'Expanding...' : 'Expand +8'}
            </button>

            <button
              type="button"
              onClick={() => onSendToWordMath(node.word)}
              className="flex items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap"
            >
              <Calculator className="h-3.5 w-3.5 shrink-0" />
              Word Math
            </button>
          </div>
        </div>

        {/* Graph Relationships */}
        <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
          <div className="flex items-baseline justify-between">
            <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              Knowledge Graph Connections
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {connections.length}
            </span>
          </div>

          {connections.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              No direct edges mapped yet. Use Expand +8 to discover immediate conceptual links.
            </p>
          ) : (
            <div className="mt-2.5 flex flex-col divide-y divide-slate-100 dark:divide-slate-800/70">
              {connections.map(({ edge, other }) => {
                const otherColor = getCategoryColor(other.categoryIndex, isDark);
                return (
                  <button
                    key={edge.id}
                    type="button"
                    onClick={() => onSelectNeighbor(other.id)}
                    className="group flex items-center justify-between gap-2 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 -mx-2 px-2 rounded transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: otherColor.primary }}
                        />
                        <span className="text-sm font-medium text-slate-800 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-sky-400 truncate">
                          {other.word}
                        </span>
                      </div>
                      <div className="mt-0.5 pl-3.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{edge.relation}</span>
                        {edge.isCrossCluster && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>cross-cluster</span>
                          </>
                        )}
                      </div>
                    </div>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
