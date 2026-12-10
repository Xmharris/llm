import React, { useState } from 'react';
import {
  BookOpen,
  Boxes,
  Calculator,
  Compass,
  Cpu,
  FileText,
  GitBranch,
  Layers,
  Sparkles,
} from 'lucide-react';

export default function ArtifactsPage() {
  const [activeTab, setActiveTab] = useState<'architecture' | 'api' | 'metrics'>('architecture');

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#080B12] text-slate-900 dark:text-slate-100 p-6 sm:p-10">
      <div className="max-w-4xl mx-auto flex flex-col gap-8">
        {/* Header */}
        <div className="flex flex-col gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 dark:border-sky-800 bg-blue-50/50 dark:bg-sky-950/30 px-3 py-1 text-xs font-semibold text-blue-700 dark:text-sky-300 w-fit">
            <Sparkles className="h-3.5 w-3.5" />
            Project Artifacts & System Specification
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight">
            Lexicon Atlas Studio
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Technical design documentation, architecture blueprint, and vector math specification.
          </p>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          {(
            [
              { id: 'architecture', label: 'System Architecture', icon: Layers },
              { id: 'api', label: 'Gemini AI Pipeline', icon: Cpu },
              { id: 'metrics', label: 'Performance & Geometry', icon: GitBranch },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-blue-600 dark:bg-sky-500 text-white dark:text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        {activeTab === 'architecture' && (
          <div className="flex flex-col gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D121E] p-6 shadow-xs">
              <h2 className="font-display text-base font-semibold">Dual-Mode Spatial Layout Engine</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Lexicon Atlas calculates two distinct spatial coordinate systems simultaneously:
              </p>
              <ul className="mt-4 flex flex-col gap-3 text-sm text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-2.5">
                  <Boxes className="h-4 w-4 text-blue-600 dark:text-sky-400 mt-0.5 shrink-0" />
                  <div>
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      Cluster Map View
                    </strong>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Phyllotaxis golden-angle spiral placement blended with real embedding PCA coordinates, bounded within smooth convex hull category territories.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-2.5">
                  <GitBranch className="h-4 w-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      Knowledge Graph View
                    </strong>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Hub-and-spoke force-directed simulation highlighting hierarchical branches and cross-cluster semantic bridges.
                    </p>
                  </div>
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D121E] p-6 shadow-xs">
              <h2 className="font-display text-base font-semibold">Dynamic Filtering & Focus Mode</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Supports instant multi-cluster isolation with spring-damped alpha and scale transitions. Users can toggle color categories individually or use bulk All/None/Invert operations.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'api' && (
          <div className="flex flex-col gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D121E] p-6 shadow-xs">
              <h2 className="font-display text-base font-semibold">Server-Side Gemini Integration</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                All model calls execute securely on the server via the official <code className="font-mono text-xs">@google/genai</code> SDK:
              </p>
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4">
                  <div className="font-mono text-xs font-semibold text-blue-600 dark:text-sky-400">
                    gemini-4-hydrogen
                  </div>
                  <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Generates hierarchical semantic taxonomies, definitions, and relational edge graphs with JSON schema enforcement.
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4">
                  <div className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    gemini-embedding-2
                  </div>
                  <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Computes high-dimensional vector embeddings for PCA projection and cosine similarity arithmetic in Word Math.
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'metrics' && (
          <div className="flex flex-col gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D121E] p-6 shadow-xs">
              <h2 className="font-display text-base font-semibold">Performance & Rendering Specification</h2>
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
                <div className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4">
                  <div className="font-mono text-2xl font-bold text-blue-600 dark:text-sky-400">1,000</div>
                  <div className="mt-1 text-xs text-slate-500">Max Vocabulary Words</div>
                </div>
                <div className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4">
                  <div className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">60 FPS</div>
                  <div className="mt-1 text-xs text-slate-500">HiDPI Canvas Rendering</div>
                </div>
                <div className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4">
                  <div className="font-mono text-2xl font-bold text-amber-600 dark:text-amber-400">360°</div>
                  <div className="mt-1 text-xs text-slate-500">Orbital Camera Pan</div>
                </div>
                <div className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4">
                  <div className="font-mono text-2xl font-bold text-violet-600 dark:text-violet-400">2D</div>
                  <div className="mt-1 text-xs text-slate-500">Vector Math Arithmetic</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
