import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Filter,
  Loader2,
  Maximize2,
  Minus,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Search,
  Sun,
} from 'lucide-react';
import { ConceptInspector } from './components/ConceptInspector';
import { SemanticCanvas, type SemanticCanvasHandle } from './components/SemanticCanvas';
import { WordMathPanel } from './components/WordMathPanel';
import { getCategoryColor } from './lib/palette';
import type {
  ExploreProgressEvent,
  SemanticAtlasData,
  SemanticNode,
  ViewMode,
  WordMathResult,
  WordMathTerm,
} from './types/semantic';

const WORD_COUNT_PRESETS = [10, 50, 150, 400, 1000];
const QUICK_SEEDS = ['Cognition', 'Cosmology', 'Architecture', 'Oceanography', 'Mythology'];

const INITIAL_MATH_TERMS: WordMathTerm[] = [
  { id: 'init-1', word: 'King', sign: 1, weight: 1 },
  { id: 'init-2', word: 'Man', sign: -1, weight: 1 },
  { id: 'init-3', word: 'Woman', sign: 1, weight: 1 },
];

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark');
    }
    return false;
  });

  const [viewMode, setViewMode] = useState<ViewMode>('cluster');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);

  // Semantic Search & Word Count (10 to 1000)
  const [searchInput, setSearchInput] = useState<string>('Cognition');
  const [wordCount, setWordCount] = useState<number>(60);
  const [atlas, setAtlas] = useState<SemanticAtlasData | null>(null);
  const [isExploring, setIsExploring] = useState<boolean>(false);
  const [exploreProgress, setExploreProgress] = useState<{
    stage: string;
    percent: number;
    detail: string;
  }>({ stage: '', percent: 0, detail: '' });
  const [exploreError, setExploreError] = useState<string | null>(null);

  // Interactive Cluster & Graph Controls
  const [hiddenCategoryIds, setHiddenCategoryIds] = useState<Set<string>>(new Set());
  const [focusedCategoryId, setFocusedCategoryId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState<string>('');
  const [showEdges, setShowEdges] = useState<boolean>(true);
  const [showTerritories, setShowTerritories] = useState<boolean>(true);
  const [labelDensity, setLabelDensity] = useState<'sparse' | 'balanced' | 'dense'>('balanced');
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [isExpandingNode, setIsExpandingNode] = useState<boolean>(false);

  // Word Math State
  const [mathTerms, setMathTerms] = useState<WordMathTerm[]>(INITIAL_MATH_TERMS);
  const [mathLoading, setMathLoading] = useState<boolean>(false);
  const [mathError, setMathError] = useState<string | null>(null);
  const [mathResult, setMathResult] = useState<WordMathResult | null>(null);

  const canvasRef = useRef<SemanticCanvasHandle | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Sync dark mode class & localStorage
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('lexicon-atlas-theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  // Keyboard shortcuts (Escape clears selection/cluster focus)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedNodeId) {
          setSelectedNodeId(null);
        } else if (focusedCategoryId) {
          setFocusedCategoryId(null);
          canvasRef.current?.fitAll();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusedCategoryId, selectedNodeId]);

  const runSemanticExplore = useCallback(async (queryText: string, count: number) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;
    const clampedCount = Math.max(10, Math.min(1000, Math.round(count)));

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsExploring(true);
    setExploreError(null);
    setExploreProgress({
      stage: 'Connecting to semantic model',
      percent: 5,
      detail: `Mapping ${clampedCount} concepts around "${trimmed}"`,
    });

    try {
      const response = await fetch('/api/semantic/explore-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed, wordCount: clampedCount }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed (${response.status})`);
      }

      if (!response.body) {
        throw new Error('Streaming response body unavailable.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const clean = line.trim();
          if (!clean) continue;
          const evt = JSON.parse(clean) as ExploreProgressEvent;
          if (evt.type === 'progress') {
            setExploreProgress({
              stage: evt.stage || 'Processing',
              percent: evt.percent ?? 50,
              detail: evt.detail || '',
            });
          } else if (evt.type === 'complete' && evt.data) {
            setAtlas(evt.data);
            setHiddenCategoryIds(new Set());
            setFocusedCategoryId(null);
            setSelectedNodeId(null);
            setFilterQuery('');
            setViewMode((prev) => (prev === 'math' ? 'cluster' : prev));
          } else if (evt.type === 'error') {
            throw new Error(evt.error || 'Semantic generation failed.');
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to generate semantic atlas.';
      setExploreError(message);
    } finally {
      if (abortControllerRef.current === controller) {
        setIsExploring(false);
      }
    }
  }, []);

  // Launch initial real LLM semantic search on arrival
  const didBootRef = useRef(false);
  useEffect(() => {
    if (didBootRef.current) return;
    didBootRef.current = true;
    runSemanticExplore('Cognition', 60);
  }, [runSemanticExplore]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSemanticExplore(searchInput, wordCount);
  };

  const handleQuickSeed = (seed: string) => {
    setSearchInput(seed);
    runSemanticExplore(seed, wordCount);
  };

  const handleComputeWordMath = useCallback(
    async (customTerms?: WordMathTerm[]) => {
      const activeTerms = (customTerms || mathTerms).filter((t) => t.word.trim().length > 0);
      if (activeTerms.length < 2) {
        setMathError('Enter at least two concepts to evaluate.');
        return;
      }

      setMathLoading(true);
      setMathError(null);

      try {
        const existingWords = atlas ? atlas.nodes.slice(0, 80).map((n) => n.word) : [];
        const response = await fetch('/api/semantic/word-math', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ terms: activeTerms, existingWords }),
        });

        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error || 'Failed to compute word math equation.');
        }

        setMathResult(payload as WordMathResult);
        setViewMode('math');
      } catch (err: unknown) {
        setMathError(err instanceof Error ? err.message : 'Word math calculation failed.');
      } finally {
        setMathLoading(false);
      }
    },
    [atlas, mathTerms]
  );

  // Auto-compute initial Word Math example the first time user visits Word Math tab
  const didAutoMathRef = useRef(false);
  const handleSwitchMode = (mode: ViewMode) => {
    setViewMode(mode);
    if (mode === 'math' && !mathResult && !mathLoading && !didAutoMathRef.current) {
      didAutoMathRef.current = true;
      handleComputeWordMath(mathTerms);
    } else if (mode !== 'math' && atlas) {
      requestAnimationFrame(() => canvasRef.current?.fitAll());
    }
  };

  const handleToggleCategoryVisibility = (catId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setHiddenCategoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) next.delete(catId);
      else next.add(catId);
      return next;
    });
    if (focusedCategoryId === catId) {
      setFocusedCategoryId(null);
    }
  };

  const handleClickCategory = (catId: string) => {
    if (hiddenCategoryIds.has(catId)) {
      setHiddenCategoryIds((prev) => {
        const next = new Set(prev);
        next.delete(catId);
        return next;
      });
    }
    if (focusedCategoryId === catId) {
      setFocusedCategoryId(null);
      canvasRef.current?.fitAll();
    } else {
      setSelectedNodeId(null);
      setFocusedCategoryId(catId);
      canvasRef.current?.zoomToCategory(catId);
    }
  };

  const handleExpandNeighbors = async (node: SemanticNode) => {
    if (!atlas || isExpandingNode) return;
    setIsExpandingNode(true);
    try {
      const cat = atlas.categories.find((c) => c.id === node.categoryId);
      const response = await fetch('/api/semantic/expand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seed: atlas.seed,
          focusWord: node.word,
          categoryName: cat?.name || 'General',
          existingWords: atlas.nodes.map((n) => n.word),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Failed to expand concept.');
      }

      const added = payload.neighbors as Array<{
        word: string;
        definition: string;
        partOfSpeech: string;
        relation: string;
        relevance: number;
      }>;

      if (added && added.length > 0) {
        setAtlas((prev) => {
          if (!prev) return prev;
          const baseIdx = prev.nodes.length;
          const newNodes: SemanticNode[] = added.map((item, i) => {
            const angle = (i / added.length) * Math.PI * 2 + 0.35;
            const rCluster = 58 + (i % 2) * 18;
            const rGraph = 78 + (i % 2) * 20;
            return {
              id: `node-exp-${Date.now()}-${i}`,
              word: item.word,
              categoryId: node.categoryId,
              categoryIndex: node.categoryIndex,
              relevance: Math.max(0.3, Math.min(0.95, item.relevance || 0.72)),
              definition: item.definition,
              partOfSpeech: item.partOfSpeech || 'concept',
              clusterX: node.clusterX + Math.cos(angle) * rCluster,
              clusterY: node.clusterY + Math.sin(angle) * rCluster,
              graphX: node.graphX + Math.cos(angle) * rGraph,
              graphY: node.graphY + Math.sin(angle) * rGraph,
              degree: 1,
            };
          });

          const newEdges = newNodes.map((nn, i) => ({
            id: `edge-exp-${Date.now()}-${i}`,
            source: node.id,
            target: nn.id,
            relation: added[i].relation || 'relates to',
            weight: 0.75,
            isCrossCluster: false,
          }));

          const updatedCategories = prev.categories.map((c) =>
            c.id === node.categoryId
              ? { ...c, wordCount: c.wordCount + newNodes.length }
              : c
          );

          return {
            ...prev,
            actualCount: baseIdx + newNodes.length,
            categories: updatedCategories,
            nodes: [...prev.nodes, ...newNodes],
            edges: [...prev.edges, ...newEdges],
          };
        });
      }
    } catch (err) {
      console.error(err);
      setExploreError(err instanceof Error ? err.message : 'Failed to expand node.');
    } finally {
      setIsExpandingNode(false);
    }
  };

  const handleSendToWordMath = (word: string) => {
    setMathTerms((prev) => {
      const next = prev.slice();
      if (next.length > 0) {
        next[0] = { ...next[0], word };
      }
      return next;
    });
    setViewMode('math');
  };

  const handleSelectNeighbor = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    canvasRef.current?.focusNode(nodeId);
  };

  const selectedNode = useMemo(() => {
    if (!atlas || !selectedNodeId) return null;
    return atlas.nodes.find((n) => n.id === selectedNodeId) || null;
  }, [atlas, selectedNodeId]);

  const focusedCategory = useMemo(() => {
    if (!atlas || !focusedCategoryId) return null;
    return atlas.categories.find((c) => c.id === focusedCategoryId) || null;
  }, [atlas, focusedCategoryId]);

  const matchedFilterCount = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q || !atlas) return null;
    return atlas.nodes.filter(
      (n) =>
        !hiddenCategoryIds.has(n.categoryId) &&
        (n.word.toLowerCase().includes(q) || n.definition.toLowerCase().includes(q))
    ).length;
  }, [atlas, filterQuery, hiddenCategoryIds]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F8FAFC] text-slate-900 dark:bg-[#080B12] dark:text-slate-100 transition-colors duration-200">
      {/* Strict 3-Zone Top Bar */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-8 border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0D121E] px-5">
        {/* Zone 1: Single-line Brand Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label={sidebarOpen ? 'Hide control panel' : 'Show control panel'}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors lg:hidden"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </button>
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
            Lexicon Atlas
          </span>
        </div>

        {/* Zone 2: Clean Single-Line Navigation Links */}
        <nav className="flex items-center gap-6 text-sm font-medium">
          {(
            [
              { id: 'cluster', label: 'Cluster Map' },
              { id: 'graph', label: 'Knowledge Graph' },
              { id: 'math', label: 'Word Math' },
            ] as Array<{ id: ViewMode; label: string }>
          ).map((tab) => {
            const active = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSwitchMode(tab.id)}
                className={`relative py-3.5 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-blue-600 dark:text-sky-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-sky-400" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Action (Theme Switch) */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            className="flex items-center gap-2 rounded-md border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {isDark ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400" />
                <span className="hidden sm:inline">Light Mode</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-slate-600" />
                <span className="hidden sm:inline">Dark Mode</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Asymmetric Split Console Workspace */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Control & Explorer Sidebar */}
        <aside
          className={`${
            sidebarOpen ? 'flex' : 'hidden'
          } lg:flex w-[328px] xl:w-[352px] shrink-0 flex-col border-r border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0D121E] z-20 absolute inset-y-0 left-0 lg:static shadow-xl lg:shadow-none`}
        >
          {/* Search & Word Count Controller (Always immediately accessible) */}
          <div className="border-b border-slate-200 dark:border-slate-800/90 p-4">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Enter a concept or word..."
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900/80 pl-8.5 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 dark:focus:border-sky-400 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                />
              </div>
              <button
                type="submit"
                disabled={isExploring || !searchInput.trim()}
                className="h-9 rounded-md bg-blue-600 dark:bg-sky-500 px-3.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-blue-700 dark:hover:bg-sky-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {isExploring ? 'Mapping...' : 'Explore'}
              </button>
            </form>

            {/* Quick Seed Links (Unboxed editorial typography) */}
            <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              {QUICK_SEEDS.map((seed, idx) => (
                <React.Fragment key={seed}>
                  <button
                    type="button"
                    disabled={isExploring}
                    onClick={() => handleQuickSeed(seed)}
                    className={`hover:text-blue-600 dark:hover:text-sky-400 transition-colors ${
                      atlas?.seed.toLowerCase() === seed.toLowerCase()
                        ? 'font-semibold text-slate-900 dark:text-slate-100'
                        : ''
                    }`}
                  >
                    {seed}
                  </button>
                  {idx < QUICK_SEEDS.length - 1 && (
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                  )}
                </React.Fragment>
              ))}
            </div>

            {/* Word Count Range Control (10 to 1,000) */}
            <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="word-count-slider"
                  className="text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Vocabulary Size
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={10}
                    max={1000}
                    value={wordCount}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        setWordCount(Math.max(10, Math.min(1000, val)));
                      }
                    }}
                    aria-label="Word count value"
                    className="w-16 rounded border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900 px-1.5 py-0.5 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:border-blue-500 dark:focus:border-sky-400 focus:outline-none"
                  />
                  <span className="text-xs text-slate-400">words</span>
                </div>
              </div>

              <input
                id="word-count-slider"
                type="range"
                min={10}
                max={1000}
                step={5}
                value={wordCount}
                onChange={(e) => setWordCount(Number(e.target.value))}
                className="atlas-slider mt-2.5 w-full"
              />

              <div className="mt-2 flex items-center justify-between gap-1">
                {WORD_COUNT_PRESETS.map((preset) => {
                  const active = wordCount === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setWordCount(preset)}
                      className={`flex-1 rounded py-1 font-mono text-[11px] tabular-nums transition-colors ${
                        active
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 font-semibold'
                          : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Scrollable Sidebar Body: Clusters/Controls OR Word Math */}
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {viewMode === 'math' ? (
              <WordMathPanel
                terms={mathTerms}
                onChangeTerms={setMathTerms}
                onCompute={handleComputeWordMath}
                isLoading={mathLoading}
                error={mathError}
                result={mathResult}
                onExploreWord={(word) => {
                  setSearchInput(word);
                  runSemanticExplore(word, wordCount);
                }}
                onFitVectorPlane={() => canvasRef.current?.fitWordMath()}
              />
            ) : (
              <div className="flex flex-col gap-5">
                {/* Filter within loaded semantic field */}
                <div>
                  <div className="relative">
                    <Filter className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={filterQuery}
                      onChange={(e) => setFilterQuery(e.target.value)}
                      placeholder="Highlight concepts in map..."
                      className="h-8.5 w-full rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 pl-8 pr-12 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 dark:focus:border-sky-400 focus:outline-none"
                    />
                    {matchedFilterCount !== null && (
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] tabular-nums text-amber-600 dark:text-amber-400">
                        {matchedFilterCount}
                      </span>
                    )}
                  </div>
                </div>

                {/* Semantic Categories Legend & Cluster Zoom Navigator */}
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Semantic Categories
                    </h2>
                    {focusedCategoryId ? (
                      <button
                        type="button"
                        onClick={() => {
                          setFocusedCategoryId(null);
                          canvasRef.current?.fitAll();
                        }}
                        className="text-xs font-medium text-blue-600 dark:text-sky-400 hover:underline"
                      >
                        Show All
                      </button>
                    ) : (
                      <span className="font-mono text-[11px] tabular-nums text-slate-400">
                        {atlas ? `${atlas.categories.length} clusters` : '—'}
                      </span>
                    )}
                  </div>

                  {atlas ? (
                    <div className="mt-2.5 flex flex-col gap-1">
                      {atlas.categories.map((cat) => {
                        const col = getCategoryColor(cat.colorIndex, isDark);
                        const isHidden = hiddenCategoryIds.has(cat.id);
                        const isFocused = focusedCategoryId === cat.id;

                        return (
                          <div
                            key={cat.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => handleClickCategory(cat.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleClickCategory(cat.id);
                              }
                            }}
                            className={`group flex items-start justify-between gap-2 rounded-md px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              isFocused
                                ? 'bg-slate-100 dark:bg-slate-800/90'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                            } ${isHidden ? 'opacity-45' : ''}`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span
                                className="mt-1 h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: col.primary }}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {cat.name}
                                </div>
                                <div className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400 line-clamp-2">
                                  {cat.description}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                                {cat.wordCount}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => handleToggleCategoryVisibility(cat.id, e)}
                                aria-label={isHidden ? `Show ${cat.name}` : `Hide ${cat.name}`}
                                className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                              >
                                {isHidden ? (
                                  <EyeOff className="h-3.5 w-3.5" />
                                ) : (
                                  <Eye className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-3 text-xs text-slate-400">
                      Run a semantic search to populate clusters.
                    </div>
                  )}
                </div>

                {/* Display & Layer Controls */}
                <div className="border-t border-slate-200 dark:border-slate-800/90 pt-4">
                  <h2 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Canvas Layers
                  </h2>

                  <div className="mt-2.5 flex flex-col gap-2.5">
                    <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                      <span>Knowledge Graph Edges</span>
                      <input
                        type="checkbox"
                        checked={showEdges}
                        onChange={(e) => setShowEdges(e.target.checked)}
                        className="h-3.5 w-3.5 accent-blue-600 dark:accent-sky-400 rounded"
                      />
                    </label>

                    <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                      <span>Cluster Territories</span>
                      <input
                        type="checkbox"
                        checked={showTerritories}
                        onChange={(e) => setShowTerritories(e.target.checked)}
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
                            onClick={() => setLabelDensity(level)}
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
            )}
          </div>
        </aside>

        {/* Main Viewport Canvas Stage */}
        <main className="relative flex-1 min-w-0 h-full overflow-hidden">
          <SemanticCanvas
            ref={canvasRef}
            atlas={atlas}
            viewMode={viewMode}
            isDark={isDark}
            hiddenCategoryIds={hiddenCategoryIds}
            focusedCategoryId={focusedCategoryId}
            selectedNodeId={selectedNodeId}
            filterQuery={filterQuery}
            showEdges={showEdges}
            showTerritories={showTerritories}
            labelDensity={labelDensity}
            wordMathResult={mathResult}
            onSelectNode={(id) => {
              setSelectedNodeId(id);
              if (id) canvasRef.current?.focusNode(id);
            }}
            onFocusCategory={setFocusedCategoryId}
            onSelectMathCandidate={(word) => {
              setSearchInput(word);
              runSemanticExplore(word, wordCount);
            }}
            onZoomChange={setZoomPercent}
          />

          {/* Top-Left Contextual Atlas Breadcrumb */}
          <div className="pointer-events-none absolute left-4 top-4 z-10 flex max-w-[calc(100%-2rem)] flex-col gap-1.5">
            {viewMode === 'math' && mathResult ? (
              <div className="pointer-events-auto inline-flex items-center gap-3 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white/92 dark:bg-[#0D121E]/92 px-3.5 py-2 backdrop-blur-xs">
                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {mathResult.expression}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  =
                </span>
                <span className="font-display text-xs font-bold text-amber-600 dark:text-amber-400">
                  {mathResult.candidates[0]?.word || 'Result'}
                </span>
              </div>
            ) : atlas ? (
              <div className="pointer-events-auto inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white/92 dark:bg-[#0D121E]/92 px-3.5 py-2 backdrop-blur-xs">
                <button
                  type="button"
                  onClick={() => {
                    setFocusedCategoryId(null);
                    setSelectedNodeId(null);
                    canvasRef.current?.fitAll();
                  }}
                  className="font-display text-xs font-bold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-sky-400 transition-colors"
                >
                  {atlas.seed}
                </button>
                {focusedCategory && (
                  <>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      /
                    </span>
                    <span className="text-xs font-semibold text-blue-600 dark:text-sky-400">
                      {focusedCategory.name}
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {atlas.actualCount.toLocaleString()} words
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {atlas.edges.length.toLocaleString()} links
                </span>
                {focusedCategory && (
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedCategoryId(null);
                      canvasRef.current?.fitAll();
                    }}
                    className="ml-1 inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    All Clusters
                  </button>
                )}
              </div>
            ) : null}

            {/* Error Alert Banner */}
            {exploreError && (
              <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/95 dark:bg-rose-950/90 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-200 shadow-xs">
                <span>{exploreError}</span>
                <button
                  type="button"
                  onClick={() => runSemanticExplore(searchInput, wordCount)}
                  className="font-semibold underline whitespace-nowrap shrink-0"
                >
                  Retry
                </button>
              </div>
            )}
          </div>

          {/* Bottom-Right Precision Canvas Controls */}
          <div className="absolute bottom-4 right-4 z-10 flex items-center gap-1 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white/92 dark:bg-[#0D121E]/92 p-1 shadow-xs backdrop-blur-xs">
            <button
              type="button"
              onClick={() => canvasRef.current?.zoomOut()}
              aria-label="Zoom out"
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="min-w-[46px] text-center font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
              {zoomPercent}%
            </span>
            <button
              type="button"
              onClick={() => canvasRef.current?.zoomIn()}
              aria-label="Zoom in"
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Plus className="h-4 w-4" />
            </button>
            <div className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-slate-800" />
            <button
              type="button"
              onClick={() => {
                setFocusedCategoryId(null);
                canvasRef.current?.fitAll();
              }}
              aria-label="Fit entire map"
              title="Fit entire map"
              className="flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Fit</span>
            </button>
          </div>

          {/* Streaming Generation Progress Overlay */}
          {isExploring && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#F8FAFC]/75 dark:bg-[#080B12]/75 backdrop-blur-xs">
              <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D121E] p-5 shadow-lg">
                <div className="flex items-center gap-2.5">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-sky-400 shrink-0" />
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {exploreProgress.stage || 'Mapping semantic field'}
                  </h3>
                  <span className="ml-auto font-mono text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                    {exploreProgress.percent}%
                  </span>
                </div>

                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-blue-600 dark:bg-sky-400 transition-all duration-300"
                    style={{ width: `${Math.max(6, exploreProgress.percent)}%` }}
                  />
                </div>

                {exploreProgress.detail && (
                  <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                    {exploreProgress.detail}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Empty Word Math Prompt State */}
          {viewMode === 'math' && !mathResult && !mathLoading && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="max-w-sm text-center">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Vector Arithmetic Plane
                </h2>
                <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                  Build an equation on the left or choose an example to visualize semantic concept relationships in 2D vector space.
                </p>
              </div>
            </div>
          )}
        </main>

        {/* Right Docked Concept Inspector */}
        {atlas && selectedNode && viewMode !== 'math' && (
          <ConceptInspector
            atlas={atlas}
            node={selectedNode}
            isDark={isDark}
            isExpanding={isExpandingNode}
            onClose={() => setSelectedNodeId(null)}
            onSelectNeighbor={handleSelectNeighbor}
            onExploreAsSeed={(word) => {
              setSearchInput(word);
              runSemanticExplore(word, wordCount);
            }}
            onExpandNeighbors={handleExpandNeighbors}
            onSendToWordMath={handleSendToWordMath}
          />
        )}
      </div>
    </div>
  );
}
