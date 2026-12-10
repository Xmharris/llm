import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  SemanticAtlasData,
  SemanticCategory,
  SemanticEdge,
  SemanticNode,
  WordMathCandidate,
  WordMathResult,
  WordMathStepPoint,
  WordMathTerm,
} from '../src/types/semantic.ts';

const TEXT_MODEL = 'gemini-4-hydrogen';
const EMBED_MODEL = 'gemini-embedding-2';

let cachedAi: GoogleGenAI | null = null;

function getAi(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
    );
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

function normalizeKey(word: string): string {
  return word.trim().toLowerCase().replace(/\s+/g, ' ');
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function normalizeVector(v: number[]): number[] {
  let norm = 0;
  for (let i = 0; i < v.length; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm);
  if (norm === 0) return v.slice();
  const out = new Array<number>(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / norm;
  return out;
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Projects an array of high-dimensional vectors onto 2D via centered Power-Iteration PCA.
 */
function projectVectorsTo2D(vectors: number[][]): Array<{ x: number; y: number }> {
  const n = vectors.length;
  if (n === 0) return [];
  if (n === 1) return [{ x: 0, y: 0 }];
  if (n === 2) return [{ x: -0.6, y: 0 }, { x: 0.6, y: 0 }];

  const d = vectors[0].length;
  const mean = new Float64Array(d);
  for (let i = 0; i < n; i++) {
    const vec = vectors[i];
    for (let j = 0; j < d; j++) mean[j] += vec[j];
  }
  for (let j = 0; j < d; j++) mean[j] /= n;

  const centered: Float64Array[] = vectors.map((vec) => {
    const c = new Float64Array(d);
    for (let j = 0; j < d; j++) c[j] = vec[j] - mean[j];
    return c;
  });

  const powerIteration = (
    matrix: Float64Array[],
    orthogonalTo?: Float64Array
  ): Float64Array => {
    let v = new Float64Array(d);
    for (let j = 0; j < d; j++) {
      v[j] = Math.sin(j * 12.9898 + (orthogonalTo ? 78.233 : 1.0)) * 0.5;
    }
    const normalize = (arr: Float64Array) => {
      let s = 0;
      for (let j = 0; j < arr.length; j++) s += arr[j] * arr[j];
      const inv = s > 1e-12 ? 1 / Math.sqrt(s) : 0;
      for (let j = 0; j < arr.length; j++) arr[j] *= inv;
    };
    normalize(v);

    for (let iter = 0; iter < 24; iter++) {
      // Compute u = X * v (length n), then next = X^T * u (length d)
      const next = new Float64Array(d);
      for (let i = 0; i < n; i++) {
        const row = matrix[i];
        let dot = 0;
        for (let j = 0; j < d; j++) dot += row[j] * v[j];
        for (let j = 0; j < d; j++) next[j] += row[j] * dot;
      }
      if (orthogonalTo) {
        let proj = 0;
        for (let j = 0; j < d; j++) proj += next[j] * orthogonalTo[j];
        for (let j = 0; j < d; j++) next[j] -= proj * orthogonalTo[j];
      }
      normalize(next);
      v = next;
    }
    return v;
  };

  const pc1 = powerIteration(centered);
  const pc2 = powerIteration(centered, pc1);

  const rawCoords = centered.map((row) => {
    let x = 0;
    let y = 0;
    for (let j = 0; j < d; j++) {
      x += row[j] * pc1[j];
      y += row[j] * pc2[j];
    }
    return { x, y };
  });

  let maxAbs = 1e-6;
  for (const pt of rawCoords) {
    maxAbs = Math.max(maxAbs, Math.abs(pt.x), Math.abs(pt.y));
  }

  return rawCoords.map((pt) => ({
    x: pt.x / maxAbs,
    y: pt.y / maxAbs,
  }));
}

/**
 * Generates real Gemini semantic embeddings using gemini-embedding-2.
 * Uses batching when supported and falls back smoothly to bounded concurrency.
 */
async function embedTexts(texts: string[]): Promise<Array<number[] | null>> {
  if (texts.length === 0) return [];
  const ai = getAi();
  const results: Array<number[] | null> = new Array(texts.length).fill(null);

  const BATCH_SIZE = 50;
  let batchModeSupported = true;

  for (let start = 0; start < texts.length; start += BATCH_SIZE) {
    const chunk = texts.slice(start, start + BATCH_SIZE);

    if (batchModeSupported) {
      try {
        const resp = await ai.models.embedContent({
          model: EMBED_MODEL,
          contents: chunk.map((text) => ({ parts: [{ text }] })),
        });
        if (resp.embeddings && resp.embeddings.length === chunk.length) {
          for (let i = 0; i < chunk.length; i++) {
            const vals = resp.embeddings[i]?.values;
            if (vals && vals.length > 0) {
              results[start + i] = normalizeVector(vals);
            }
          }
          continue;
        } else {
          batchModeSupported = false;
        }
      } catch {
        batchModeSupported = false;
      }
    }

    // Fallback: bounded parallel single-text embed calls (concurrency 10)
    const CONCURRENCY = 10;
    for (let offset = 0; offset < chunk.length; offset += CONCURRENCY) {
      const slice = chunk.slice(offset, offset + CONCURRENCY);
      const settled = await Promise.allSettled(
        slice.map(async (text) => {
          const r = await ai.models.embedContent({
            model: EMBED_MODEL,
            contents: text,
          });
          const vals = r.embeddings?.[0]?.values;
          return vals && vals.length > 0 ? normalizeVector(vals) : null;
        })
      );
      for (let i = 0; i < settled.length; i++) {
        const res = settled[i];
        if (res.status === 'fulfilled' && res.value) {
          results[start + offset + i] = res.value;
        }
      }
    }
  }

  return results;
}

function parseJsonSafe<T>(raw: string | undefined, fallbackMsg: string): T {
  if (!raw) throw new Error(fallbackMsg);
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Strip markdown fences if any
    const stripped = trimmed
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '');
    return JSON.parse(stripped) as T;
  }
}

interface RawCategory {
  name: string;
  description: string;
  hubs?: Array<{
    word: string;
    definition: string;
    partOfSpeech: string;
    relevance: number;
  }>;
}

interface RawWordItem {
  word: string;
  categoryIndex: number;
  relevance: number;
  definition: string;
  partOfSpeech: string;
  isHub?: boolean;
  isSeed?: boolean;
  parentWord?: string;
  relation?: string;
}

interface RawEdgeItem {
  source: string;
  target: string;
  relation: string;
  weight: number;
}

export type ProgressCallback = (stage: string, percent: number, detail?: string) => void;

/**
 * Spatial layout engine computing BOTH:
 * 1) Cluster Map coordinates (embedding-grounded semantic islands with crisp separation)
 * 2) Knowledge Graph coordinates (hub-and-spoke topological layout highlighting cross-cluster bridges)
 */
function buildSpatialLayouts(
  categories: Array<{ name: string; description: string }>,
  rawWords: RawWordItem[],
  rawEdges: RawEdgeItem[],
  embeddingsByWord: Map<string, number[]>,
  categoryEmbeddings: Array<number[] | null>
): {
  categories: SemanticCategory[];
  nodes: SemanticNode[];
  edges: SemanticEdge[];
} {
  const numCats = Math.max(1, categories.length);
  const totalWords = rawWords.length;

  // Scale canvas world dynamically based on word count so 10 words feel intimate and 1000 words feel spacious
  const worldScale = 420 + Math.sqrt(totalWords) * 34;

  // 1. Place category centroids using real PCA of category embeddings (if available), then relax separation
  const validCatIndices: number[] = [];
  const validCatVecs: number[][] = [];
  for (let i = 0; i < numCats; i++) {
    const emb = categoryEmbeddings[i];
    if (emb) {
      validCatIndices.push(i);
      validCatVecs.push(emb);
    }
  }

  const centroids: Array<{ x: number; y: number }> = new Array(numCats);
  if (validCatVecs.length === numCats && numCats >= 3) {
    const projected = projectVectorsTo2D(validCatVecs);
    for (let i = 0; i < numCats; i++) {
      centroids[i] = {
        x: projected[i].x * worldScale * 0.62,
        y: projected[i].y * worldScale * 0.56,
      };
    }
  } else {
    for (let i = 0; i < numCats; i++) {
      const angle = (i / numCats) * Math.PI * 2 - Math.PI / 2;
      const ring = numCats > 6 && i % 2 === 1 ? 0.86 : 1.0;
      centroids[i] = {
        x: Math.cos(angle) * worldScale * 0.56 * ring,
        y: Math.sin(angle) * worldScale * 0.50 * ring,
      };
    }
  }

  // Compute expected cluster radius per category
  const wordsPerCat = new Array<number>(numCats).fill(0);
  for (const w of rawWords) {
    const ci = Math.max(0, Math.min(numCats - 1, w.categoryIndex));
    wordsPerCat[ci]++;
  }
  const catRadii = wordsPerCat.map((count) => 78 + Math.sqrt(Math.max(1, count)) * 22);

  // Relax category centroids so cluster territories never heavily collide
  for (let iter = 0; iter < 60; iter++) {
    for (let i = 0; i < numCats; i++) {
      for (let j = i + 1; j < numCats; j++) {
        const dx = centroids[j].x - centroids[i].x;
        const dy = centroids[j].y - centroids[i].y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const minDist = (catRadii[i] + catRadii[j]) * 1.18 + 36;
        if (dist < minDist) {
          const push = (minDist - dist) * 0.35;
          const nx = dx / dist;
          const ny = dy / dist;
          centroids[i].x -= nx * push;
          centroids[i].y -= ny * push;
          centroids[j].x += nx * push;
          centroids[j].y += ny * push;
        }
      }
      // Gentle recentering
      centroids[i].x *= 0.992;
      centroids[i].y *= 0.992;
    }
  }

  // Recenter centroids around (0, 0)
  let cxMean = 0;
  let cyMean = 0;
  for (const c of centroids) {
    cxMean += c.x;
    cyMean += c.y;
  }
  cxMean /= numCats;
  cyMean /= numCats;
  for (const c of centroids) {
    c.x -= cxMean;
    c.y -= cyMean;
  }

  // 2. If word embeddings exist, compute a global 2D PCA offset for embedded words
  const embeddedWordsList: string[] = [];
  const embeddedVecsList: number[][] = [];
  for (const w of rawWords) {
    const vec = embeddingsByWord.get(normalizeKey(w.word));
    if (vec) {
      embeddedWordsList.push(normalizeKey(w.word));
      embeddedVecsList.push(vec);
    }
  }
  const wordPcaCoords = new Map<string, { x: number; y: number }>();
  if (embeddedVecsList.length >= 3) {
    const projected = projectVectorsTo2D(embeddedVecsList);
    for (let i = 0; i < embeddedWordsList.length; i++) {
      wordPcaCoords.set(embeddedWordsList[i], projected[i]);
    }
  }

  // Compute PCA mean per category for intra-cluster relative offsets
  const catPcaMeans = new Array<{ x: number; y: number; n: number }>(numCats)
    .fill(null as unknown as { x: number; y: number; n: number })
    .map(() => ({ x: 0, y: 0, n: 0 }));
  for (const w of rawWords) {
    const p = wordPcaCoords.get(normalizeKey(w.word));
    if (p) {
      const ci = Math.max(0, Math.min(numCats - 1, w.categoryIndex));
      catPcaMeans[ci].x += p.x;
      catPcaMeans[ci].y += p.y;
      catPcaMeans[ci].n++;
    }
  }
  for (const m of catPcaMeans) {
    if (m.n > 0) {
      m.x /= m.n;
      m.y /= m.n;
    }
  }

  // 3. Place words inside each cluster using Phyllotaxis (Golden Angle) + PCA embedding blend
  const catCounters = new Array<number>(numCats).fill(0);
  const sortedIndices = rawWords
    .map((_, idx) => idx)
    .sort((a, b) => rawWords[b].relevance - rawWords[a].relevance);

  const nodes: SemanticNode[] = new Array(rawWords.length);
  const nodeIdByWord = new Map<string, string>();
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

  for (const idx of sortedIndices) {
    const w = rawWords[idx];
    const ci = Math.max(0, Math.min(numCats - 1, w.categoryIndex));
    const rankInCat = catCounters[ci]++;
    const totalInCat = Math.max(1, wordsPerCat[ci]);
    const c = centroids[ci];
    const maxR = catRadii[ci];

    const id = `node-${idx}`;
    const key = normalizeKey(w.word);
    nodeIdByWord.set(key, id);

    // Golden-angle spiral coordinates
    const frac = Math.sqrt((rankInCat + 0.5) / totalInCat);
    const angle = rankInCat * GOLDEN_ANGLE + hashString(w.word) * 0.4;
    let localX = Math.cos(angle) * frac * maxR * 0.92;
    let localY = Math.sin(angle) * frac * maxR * 0.92;

    // Blend with real embedding PCA local offset when embedded
    const pca = wordPcaCoords.get(key);
    if (pca && catPcaMeans[ci].n > 1) {
      const relX = (pca.x - catPcaMeans[ci].x) * maxR * 1.15;
      const relY = (pca.y - catPcaMeans[ci].y) * maxR * 1.15;
      localX = localX * 0.45 + relX * 0.55;
      localY = localY * 0.45 + relY * 0.55;
    }

    // Clamp cleanly inside territory radius
    const distFromC = Math.hypot(localX, localY);
    if (distFromC > maxR * 1.05) {
      localX = (localX / distFromC) * maxR * 1.05;
      localY = (localY / distFromC) * maxR * 1.05;
    }

    const clusterX = w.isSeed ? 0 : c.x + localX;
    const clusterY = w.isSeed ? 0 : c.y + localY;

    // Initial Knowledge Graph radial coordinates (hubs inner, satellites outer, seed centered)
    const graphAngle = Math.atan2(c.y, c.x) + (hashString(w.word + 'g') - 0.5) * (Math.PI * 1.4 / numCats);
    const graphRing = w.isSeed
      ? 0
      : w.isHub
        ? worldScale * 0.34
        : worldScale * (0.48 + (1 - Math.min(1, Math.max(0.1, w.relevance))) * 0.56);

    const graphX = Math.cos(graphAngle) * graphRing + (hashString(w.word + 'gx') - 0.5) * 48;
    const graphY = Math.sin(graphAngle) * graphRing + (hashString(w.word + 'gy') - 0.5) * 48;

    nodes[idx] = {
      id,
      word: w.word,
      categoryId: `cat-${ci}`,
      categoryIndex: ci,
      relevance: Number(Math.max(0.15, Math.min(1, w.relevance)).toFixed(3)),
      definition: w.definition || `Concept related to ${categories[ci]?.name ?? 'semantic field'}.`,
      partOfSpeech: w.partOfSpeech || 'concept',
      isSeed: Boolean(w.isSeed),
      isHub: Boolean(w.isHub),
      clusterX,
      clusterY,
      graphX,
      graphY,
      degree: 0,
    };
  }

  // 4. Spatial grid collision relaxation for Cluster Map coordinates (fast O(N) even for 1000 nodes)
  const minSep = totalWords > 500 ? 22 : totalWords > 200 ? 28 : 36;
  const cellSize = minSep * 1.25;
  for (let pass = 0; pass < 14; pass++) {
    const grid = new Map<string, number[]>();
    for (let i = 0; i < nodes.length; i++) {
      const gx = Math.floor(nodes[i].clusterX / cellSize);
      const gy = Math.floor(nodes[i].clusterY / cellSize);
      const gk = `${gx},${gy}`;
      const bucket = grid.get(gk);
      if (bucket) bucket.push(i);
      else grid.set(gk, [i]);
    }

    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      if (a.isSeed) continue;
      const gx = Math.floor(a.clusterX / cellSize);
      const gy = Math.floor(a.clusterY / cellSize);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const neighbors = grid.get(`${gx + ox},${gy + oy}`);
          if (!neighbors) continue;
          for (const j of neighbors) {
            if (j <= i) continue;
            const b = nodes[j];
            const dx = b.clusterX - a.clusterX;
            const dy = b.clusterY - a.clusterY;
            const dist = Math.hypot(dx, dy) || 0.01;
            if (dist < minSep) {
              const push = (minSep - dist) * 0.42;
              const nx = dx / dist;
              const ny = dy / dist;
              a.clusterX -= nx * push;
              a.clusterY -= ny * push;
              if (!b.isSeed) {
                b.clusterX += nx * push;
                b.clusterY += ny * push;
              }
            }
          }
        }
      }
      // Pull gently back toward assigned cluster centroid
      const cent = centroids[a.categoryIndex];
      a.clusterX += (cent.x - a.clusterX) * 0.015;
      a.clusterY += (cent.y - a.clusterY) * 0.015;
    }
  }

  // 5. Build clean, deduplicated Knowledge Graph edges
  const edgeMap = new Map<string, SemanticEdge>();
  const nodeById = new Map<string, SemanticNode>();
  for (const n of nodes) nodeById.set(n.id, n);

  const addEdge = (sourceId: string, targetId: string, relation: string, weight: number) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const key = sourceId < targetId ? `${sourceId}__${targetId}` : `${targetId}__${sourceId}`;
    if (edgeMap.has(key)) return;
    const srcNode = nodeById.get(sourceId);
    const tgtNode = nodeById.get(targetId);
    if (!srcNode || !tgtNode) return;
    edgeMap.set(key, {
      id: `edge-${edgeMap.size}`,
      source: sourceId,
      target: targetId,
      relation: relation || 'relates to',
      weight: Number(Math.max(0.2, Math.min(1, weight)).toFixed(2)),
      isCrossCluster: srcNode.categoryIndex !== tgtNode.categoryIndex,
    });
  };

  // Add explicit LLM edges
  for (const re of rawEdges) {
    const sId = nodeIdByWord.get(normalizeKey(re.source));
    const tId = nodeIdByWord.get(normalizeKey(re.target));
    if (sId && tId) {
      addEdge(sId, tId, re.relation, re.weight);
    }
  }

  // Add parent-hub edges from rawWords
  const seedNode = nodes.find((n) => n.isSeed) || nodes[0];
  const categoryHubs: SemanticNode[][] = Array.from({ length: numCats }, () => []);
  for (const n of nodes) {
    if (n.isHub) categoryHubs[n.categoryIndex].push(n);
  }
  // Ensure every category has at least 1 hub
  for (let ci = 0; ci < numCats; ci++) {
    if (categoryHubs[ci].length === 0) {
      const topInCat = nodes
        .filter((n) => n.categoryIndex === ci && !n.isSeed)
        .sort((a, b) => b.relevance - a.relevance)
        .slice(0, 3);
      for (const h of topInCat) {
        h.isHub = true;
        categoryHubs[ci].push(h);
      }
    }
  }

  // Connect seed to primary hub of each category
  for (let ci = 0; ci < numCats; ci++) {
    const hubs = categoryHubs[ci];
    if (hubs[0] && seedNode && hubs[0].id !== seedNode.id) {
      addEdge(seedNode.id, hubs[0].id, 'encompasses', 0.92);
    }
    for (let h = 1; h < hubs.length; h++) {
      addEdge(hubs[0].id, hubs[h].id, 'branches into', 0.78);
    }
  }

  // Connect each satellite word to its specified parent or closest hub in its category
  for (let i = 0; i < rawWords.length; i++) {
    const rw = rawWords[i];
    const node = nodes[i];
    if (node.isSeed) continue;
    if (rw.parentWord) {
      const pId = nodeIdByWord.get(normalizeKey(rw.parentWord));
      if (pId && pId !== node.id) {
        addEdge(pId, node.id, rw.relation || 'relates to', Math.max(0.45, node.relevance));
        continue;
      }
    }
    const hubs = categoryHubs[node.categoryIndex];
    if (hubs.length > 0 && !node.isHub) {
      // Pick closest hub in cluster space
      let bestHub = hubs[0];
      let bestDist = Infinity;
      for (const h of hubs) {
        const d = Math.hypot(h.clusterX - node.clusterX, h.clusterY - node.clusterY);
        if (d < bestDist) {
          bestDist = d;
          bestHub = h;
        }
      }
      addEdge(bestHub.id, node.id, rw.relation || 'associates with', Math.max(0.35, node.relevance * 0.85));
    }
  }

  // Add real embedding-discovered cross-cluster bridges among embedded words!
  if (embeddedWordsList.length >= 6) {
    const embeddedNodes = nodes.filter((n) => embeddingsByWord.has(normalizeKey(n.word)));
    const maxBridges = Math.min(48, Math.max(12, Math.floor(nodes.length * 0.18)));
    const candidateBridges: Array<{ a: SemanticNode; b: SemanticNode; sim: number }> = [];

    for (let i = 0; i < embeddedNodes.length; i++) {
      const na = embeddedNodes[i];
      const va = embeddingsByWord.get(normalizeKey(na.word))!;
      let bestPartner: SemanticNode | null = null;
      let bestSim = 0.52;
      for (let j = i + 1; j < embeddedNodes.length; j++) {
        const nb = embeddedNodes[j];
        if (na.categoryIndex === nb.categoryIndex) continue;
        const vb = embeddingsByWord.get(normalizeKey(nb.word))!;
        const sim = cosineSimilarity(va, vb);
        if (sim > bestSim) {
          bestSim = sim;
          bestPartner = nb;
        }
      }
      if (bestPartner) {
        candidateBridges.push({ a: na, b: bestPartner, sim: bestSim });
      }
    }
    candidateBridges.sort((x, y) => y.sim - x.sim);
    for (const br of candidateBridges.slice(0, maxBridges)) {
      addEdge(br.a.id, br.b.id, 'semantic bridge', br.sim);
    }
  }

  const edges = Array.from(edgeMap.values());
  for (const e of edges) {
    const s = nodeById.get(e.source);
    const t = nodeById.get(e.target);
    if (s) s.degree++;
    if (t) t.degree++;
  }

  // 6. Force-directed relaxation for Knowledge Graph coordinates (emphasizes hubs & cross-cluster bridges)
  const graphSep = totalWords > 500 ? 24 : totalWords > 200 ? 32 : 44;
  const gCell = graphSep * 1.3;
  for (let iter = 0; iter < 32; iter++) {
    // Edge springs
    for (const e of edges) {
      const s = nodeById.get(e.source);
      const t = nodeById.get(e.target);
      if (!s || !t) continue;
      const dx = t.graphX - s.graphX;
      const dy = t.graphY - s.graphY;
      const dist = Math.hypot(dx, dy) || 0.01;
      const targetLen = e.isCrossCluster ? worldScale * 0.42 : s.isSeed || t.isSeed ? worldScale * 0.28 : 74;
      const strength = e.isCrossCluster ? 0.025 : 0.065;
      const force = (dist - targetLen) * strength;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      if (!s.isSeed) {
        s.graphX += fx;
        s.graphY += fy;
      }
      if (!t.isSeed) {
        t.graphX -= fx;
        t.graphY -= fy;
      }
    }

    // Grid repulsion
    const grid = new Map<string, number[]>();
    for (let i = 0; i < nodes.length; i++) {
      const gx = Math.floor(nodes[i].graphX / gCell);
      const gy = Math.floor(nodes[i].graphY / gCell);
      const gk = `${gx},${gy}`;
      const b = grid.get(gk);
      if (b) b.push(i);
      else grid.set(gk, [i]);
    }
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      if (a.isSeed) continue;
      const gx = Math.floor(a.graphX / gCell);
      const gy = Math.floor(a.graphY / gCell);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const neighbors = grid.get(`${gx + ox},${gy + oy}`);
          if (!neighbors) continue;
          for (const j of neighbors) {
            if (j <= i) continue;
            const b = nodes[j];
            const dx = b.graphX - a.graphX;
            const dy = b.graphY - a.graphY;
            const dist = Math.hypot(dx, dy) || 0.01;
            if (dist < graphSep) {
              const push = (graphSep - dist) * 0.45;
              const nx = dx / dist;
              const ny = dy / dist;
              a.graphX -= nx * push;
              a.graphY -= ny * push;
              if (!b.isSeed) {
                b.graphX += nx * push;
                b.graphY += ny * push;
              }
            }
          }
        }
      }
      // Gentle gravity toward center so graph stays cohesive
      a.graphX *= 0.996;
      a.graphY *= 0.996;
    }
  }

  // 7. Compute finalized category centroids & radii from actual node positions
  const finalCategories: SemanticCategory[] = categories.map((cat, idx) => {
    const members = nodes.filter((n) => n.categoryIndex === idx);
    let sumCX = 0;
    let sumCY = 0;
    let sumGX = 0;
    let sumGY = 0;
    for (const m of members) {
      sumCX += m.clusterX;
      sumCY += m.clusterY;
      sumGX += m.graphX;
      sumGY += m.graphY;
    }
    const count = Math.max(1, members.length);
    const avgCX = members.length ? sumCX / count : centroids[idx].x;
    const avgCY = members.length ? sumCY / count : centroids[idx].y;
    const avgGX = members.length ? sumGX / count : centroids[idx].x;
    const avgGY = members.length ? sumGY / count : centroids[idx].y;

    let maxCR = 60;
    let maxGR = 60;
    for (const m of members) {
      maxCR = Math.max(maxCR, Math.hypot(m.clusterX - avgCX, m.clusterY - avgCY));
      maxGR = Math.max(maxGR, Math.hypot(m.graphX - avgGX, m.graphY - avgGY));
    }

    return {
      id: `cat-${idx}`,
      index: idx,
      name: cat.name,
      description: cat.description,
      colorIndex: idx,
      wordCount: members.length,
      centroid: {
        clusterX: avgCX,
        clusterY: avgCY,
        graphX: avgGX,
        graphY: avgGY,
      },
      radius: {
        cluster: maxCR + 32,
        graph: maxGR + 36,
      },
    };
  });

  return {
    categories: finalCategories,
    nodes,
    edges,
  };
}

/**
 * Generates a full semantic atlas of 10 to 1,000 words using Gemini 4 Hydrogen + Gemini Embedding 2.
 */
export async function generateSemanticAtlas(
  rawQuery: string,
  requestedCount: number,
  onProgress?: ProgressCallback
): Promise<SemanticAtlasData> {
  const ai = getAi();
  const query = rawQuery.trim();
  if (!query) throw new Error('Please enter a word or concept to explore.');

  const wordCount = Math.max(10, Math.min(1000, Math.round(requestedCount)));
  onProgress?.('Initializing semantic query', 8, `Analyzing "${query}" for ${wordCount} concepts`);

  const rawWords: RawWordItem[] = [];
  const rawEdges: RawEdgeItem[] = [];
  let categoriesMeta: Array<{ name: string; description: string }> = [];
  let summary = '';

  const seenKeys = new Set<string>();
  const pushUniqueWord = (item: RawWordItem): boolean => {
    const cleanWord = item.word?.trim();
    if (!cleanWord || cleanWord.length > 48) return false;
    const key = normalizeKey(cleanWord);
    if (seenKeys.has(key)) return false;
    seenKeys.add(key);
    rawWords.push({ ...item, word: cleanWord });
    return true;
  };

  if (wordCount <= 90) {
    // FAST SINGLE-PASS MODE (10 to 90 words)
    const numCategories = wordCount <= 20 ? 3 : wordCount <= 45 ? 5 : 6;
    onProgress?.('Mapping semantic neighborhood', 26, `Discovering ${wordCount} concepts across ${numCategories} clusters`);

    const response = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: `Build a semantic word atlas centered on the seed concept: "${query}".
Generate:
1. A concise 1-sentence overview summary of the semantic landscape around "${query}".
2. Exactly ${numCategories} distinct, meaningful semantic categories (clusters) that partition the concept space of "${query}".
3. Exactly ${wordCount} unique words or short 1-3 word concepts (including "${query}" itself as the first item with relevance 1.0) distributed evenly across the ${numCategories} categories. Each word needs: word, categoryIndex (0 to ${numCategories - 1}), relevance (0.25 to 1.0), partOfSpeech (noun, verb, adjective, concept, method, phenomenon), and a crisp 6-12 word definition.
4. Between ${Math.min(120, Math.max(15, Math.round(wordCount * 1.4)))} and ${Math.min(160, wordCount * 2)} semantic knowledge graph edges connecting words from your list (both intra-category and cross-category bridges) with concise relation labels like "enables", "part of", "contrasts with", "measures", "derives from", "exemplifies", "influences".`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            categories: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  description: { type: Type.STRING },
                },
                required: ['name', 'description'],
              },
            },
            words: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  word: { type: Type.STRING },
                  categoryIndex: { type: Type.INTEGER },
                  relevance: { type: Type.NUMBER },
                  partOfSpeech: { type: Type.STRING },
                  definition: { type: Type.STRING },
                },
                required: ['word', 'categoryIndex', 'relevance', 'partOfSpeech', 'definition'],
              },
            },
            edges: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  source: { type: Type.STRING },
                  target: { type: Type.STRING },
                  relation: { type: Type.STRING },
                  weight: { type: Type.NUMBER },
                },
                required: ['source', 'target', 'relation', 'weight'],
              },
            },
          },
          required: ['summary', 'categories', 'words', 'edges'],
        },
      },
    });

    const parsed = parseJsonSafe<{
      summary: string;
      categories: Array<{ name: string; description: string }>;
      words: Array<{
        word: string;
        categoryIndex: number;
        relevance: number;
        partOfSpeech: string;
        definition: string;
      }>;
      edges: RawEdgeItem[];
    }>(response.text, 'Failed to parse semantic atlas from Gemini.');

    summary = parsed.summary || `Semantic concept landscape around ${query}.`;
    categoriesMeta = (parsed.categories || []).slice(0, 8);
    if (categoriesMeta.length === 0) {
      categoriesMeta = [{ name: 'Core Concepts', description: `Primary terms related to ${query}.` }];
    }

    // Ensure seed is first
    pushUniqueWord({
      word: query,
      categoryIndex: 0,
      relevance: 1.0,
      partOfSpeech: 'seed concept',
      definition: summary,
      isSeed: true,
      isHub: true,
    });

    for (const w of parsed.words || []) {
      if (rawWords.length >= wordCount) break;
      pushUniqueWord({
        word: w.word,
        categoryIndex: Math.max(0, Math.min(categoriesMeta.length - 1, w.categoryIndex)),
        relevance: w.relevance,
        partOfSpeech: w.partOfSpeech,
        definition: w.definition,
        isHub: w.relevance >= 0.86,
      });
    }

    for (const e of parsed.edges || []) {
      rawEdges.push(e);
    }
  } else {
    // HIGH-SCALE PARALLEL TAXONOMY MODE (91 to 1000 words)
    const numCategories = wordCount <= 220 ? 6 : 8;
    onProgress?.('Designing semantic taxonomy', 15, `Partitioning "${query}" into ${numCategories} semantic domains`);

    const blueprintResp = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: `Design a semantic taxonomy blueprint for a ${wordCount}-word concept atlas centered on "${query}".
Return:
1. A crisp 1-sentence summary of the semantic space around "${query}".
2. Exactly ${numCategories} distinct, mutually-exclusive semantic categories (clusters) covering different facets of "${query}".
3. For each category, provide 3 foundational hub concepts (distinct single words or concise 2-word phrases) with brief 6-10 word definitions and partOfSpeech.
4. Provide 18 cross-category knowledge graph edges connecting hub concepts from different categories with meaningful relation verbs ("enables", "contrasts with", "measures", "derives from", "shapes", "depends on").`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            categories: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  description: { type: Type.STRING },
                  hubs: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        word: { type: Type.STRING },
                        definition: { type: Type.STRING },
                        partOfSpeech: { type: Type.STRING },
                        relevance: { type: Type.NUMBER },
                      },
                      required: ['word', 'definition', 'partOfSpeech', 'relevance'],
                    },
                  },
                },
                required: ['name', 'description', 'hubs'],
              },
            },
            bridgeEdges: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  source: { type: Type.STRING },
                  target: { type: Type.STRING },
                  relation: { type: Type.STRING },
                  weight: { type: Type.NUMBER },
                },
                required: ['source', 'target', 'relation', 'weight'],
              },
            },
          },
          required: ['summary', 'categories', 'bridgeEdges'],
        },
      },
    });

    const blueprint = parseJsonSafe<{
      summary: string;
      categories: RawCategory[];
      bridgeEdges: RawEdgeItem[];
    }>(blueprintResp.text, 'Failed to generate semantic taxonomy blueprint.');

    summary = blueprint.summary || `Multi-cluster semantic landscape around ${query}.`;
    const cats = (blueprint.categories || []).slice(0, 8);
    categoriesMeta = cats.map((c) => ({ name: c.name, description: c.description }));

    pushUniqueWord({
      word: query,
      categoryIndex: 0,
      relevance: 1.0,
      partOfSpeech: 'seed concept',
      definition: summary,
      isSeed: true,
      isHub: true,
    });

    const hubsByCat: string[][] = cats.map(() => []);
    for (let ci = 0; ci < cats.length; ci++) {
      for (const h of cats[ci].hubs || []) {
        if (pushUniqueWord({
          word: h.word,
          categoryIndex: ci,
          relevance: Math.max(0.84, Math.min(0.98, h.relevance || 0.9)),
          definition: h.definition,
          partOfSpeech: h.partOfSpeech || 'concept',
          isHub: true,
        })) {
          hubsByCat[ci].push(h.word);
        }
      }
    }
    for (const be of blueprint.bridgeEdges || []) {
      rawEdges.push(be);
    }

    // Phase 2: Parallel category population!
    const remainingNeeded = Math.max(0, wordCount - rawWords.length);
    const perCategoryBase = Math.ceil(remainingNeeded / Math.max(1, cats.length));
    const perCategoryAsk = Math.min(145, Math.ceil(perCategoryBase * 1.12) + 4);

    let completedClusters = 0;
    onProgress?.(
      'Populating semantic clusters',
      30,
      `Expanding ${cats.length} clusters in parallel (~${perCategoryBase} words each)`
    );

    const otherCatNames = cats.map((c) => c.name);
    const clusterResults = await Promise.all(
      cats.map(async (cat, ci) => {
        const hubs = hubsByCat[ci];
        const hubListStr = hubs.map((h, idx) => `${idx}: ${h}`).join(', ');
        const avoidList = otherCatNames.filter((_, idx) => idx !== ci).join(', ');

        const resp = await ai.models.generateContent({
          model: TEXT_MODEL,
          contents: `You are populating the "${cat.name}" cluster (${cat.description}) inside a semantic atlas for "${query}".
Generate exactly ${perCategoryAsk} distinct, authentic, specific English words or concise 1-2 word concepts belonging strictly to "${cat.name}" (avoid overlapping with these sibling clusters: ${avoidList}; do NOT repeat "${query}" or [${hubs.join(', ')}]).
For each concept return compact JSON with:
- w: the word or concise concept
- r: relevance to "${query}" & "${cat.name}" from 0.25 to 0.92
- h: integer index (0 to ${Math.max(0, hubs.length - 1)}) of the closest anchor hub in [${hubListStr || '0: ' + cat.name}]
- rel: short 1-2 word relation verb from the anchor hub (e.g. "type of", "enables", "part of", "measures", "causes", "contrasts")
- p: part of speech ("noun", "verb", "adj", "concept", "method")
- d: ultra-concise 5-9 word definition.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  w: { type: Type.STRING },
                  r: { type: Type.NUMBER },
                  h: { type: Type.INTEGER },
                  rel: { type: Type.STRING },
                  p: { type: Type.STRING },
                  d: { type: Type.STRING },
                },
                required: ['w', 'r', 'h', 'rel', 'd'],
              },
            },
          },
        });

        completedClusters++;
        const pct = 30 + Math.round((completedClusters / cats.length) * 44);
        onProgress?.(
          'Populating semantic clusters',
          pct,
          `Mapped ${cat.name} (${completedClusters}/${cats.length} clusters)`
        );

        const items = parseJsonSafe<
          Array<{ w: string; r: number; h: number; rel: string; p?: string; d: string }>
        >(resp.text, `Failed to parse cluster ${cat.name}`);

        return { ci, hubs, items };
      })
    );

    // Interleave round-robin across clusters so if we hit exact wordCount cap, every cluster gets balanced representation
    const maxLen = Math.max(...clusterResults.map((c) => c.items.length), 0);
    for (let row = 0; row < maxLen && rawWords.length < wordCount; row++) {
      for (const cr of clusterResults) {
        if (rawWords.length >= wordCount) break;
        const item = cr.items[row];
        if (!item) continue;
        const hubIdx = Math.max(0, Math.min(cr.hubs.length - 1, item.h || 0));
        pushUniqueWord({
          word: item.w,
          categoryIndex: cr.ci,
          relevance: item.r,
          definition: item.d,
          partOfSpeech: item.p || 'concept',
          parentWord: cr.hubs[hubIdx],
          relation: item.rel || 'relates to',
        });
      }
    }
  }

  // Phase 3: Real Gemini Embeddings for semantic geometry & cross-cluster bridge discovery
  onProgress?.('Computing semantic embeddings', 78, 'Projecting high-dimensional vectors to 2D cluster space');

  // Embed all categories + up to 96 top-relevance anchor words so embeddings stay fast (~1-2s) while grounding every cluster
  const maxEmbedWords = Math.min(rawWords.length, 96);
  const wordsToEmbed = [...rawWords]
    .sort((a, b) => (b.isSeed ? 2 : 0) + (b.isHub ? 1 : 0) + b.relevance - ((a.isSeed ? 2 : 0) + (a.isHub ? 1 : 0) + a.relevance))
    .slice(0, maxEmbedWords);

  const catPrompts = categoriesMeta.map((c) => `${query}: ${c.name} — ${c.description}`);
  const wordPrompts = wordsToEmbed.map((w) => `${w.word}: ${w.definition}`);

  let embeddingGrounded = false;
  const embeddingsByWord = new Map<string, number[]>();
  let categoryEmbeddings: Array<number[] | null> = categoriesMeta.map(() => null);

  try {
    const allEmbeds = await embedTexts([...catPrompts, ...wordPrompts]);
    const catSlice = allEmbeds.slice(0, catPrompts.length);
    const wordSlice = allEmbeds.slice(catPrompts.length);

    categoryEmbeddings = catSlice;
    let validCount = 0;
    for (let i = 0; i < wordsToEmbed.length; i++) {
      const vec = wordSlice[i];
      if (vec) {
        embeddingsByWord.set(normalizeKey(wordsToEmbed[i].word), vec);
        validCount++;
      }
    }
    embeddingGrounded = validCount >= Math.min(5, wordsToEmbed.length);
  } catch (err) {
    console.warn('Embedding projection unavailable, falling back to structured taxonomy geometry:', err);
  }

  onProgress?.('Building cluster map & knowledge graph', 92, `Laying out ${rawWords.length} concepts`);

  const { categories, nodes, edges } = buildSpatialLayouts(
    categoriesMeta,
    rawWords,
    rawEdges,
    embeddingsByWord,
    categoryEmbeddings
  );

  onProgress?.('Ready', 100, `Mapped ${nodes.length} concepts across ${categories.length} clusters`);

  return {
    seed: query,
    requestedCount: wordCount,
    actualCount: nodes.length,
    summary,
    embeddingGrounded,
    categories,
    nodes,
    edges,
    generatedAt: Date.now(),
  };
}

/**
 * Real Word Math Vector Arithmetic Engine:
 * Evaluates conceptual equations like `King - Man + Woman` using real Gemini Embedding 2
 * vector arithmetic + Gemini 4 Hydrogen candidate discovery & relational explanation.
 */
export async function computeWordMath(
  terms: WordMathTerm[],
  existingGraphWords: string[] = []
): Promise<WordMathResult> {
  const ai = getAi();
  const cleanTerms = terms
    .map((t) => ({
      ...t,
      word: t.word.trim(),
      weight: Number.isFinite(t.weight) ? Math.max(0.1, Math.min(3, t.weight)) : 1,
    }))
    .filter((t) => t.word.length > 0);

  if (cleanTerms.length < 2) {
    throw new Error('Enter at least two concepts to compute a word math relationship.');
  }

  const expression = cleanTerms
    .map((t, i) => {
      const wStr = t.weight !== 1 ? `${t.weight.toFixed(1)}×` : '';
      if (i === 0) return `${t.sign < 0 ? '−' : ''}${wStr}${t.word}`;
      return `${t.sign < 0 ? ' − ' : ' + '}${wStr}${t.word}`;
    })
    .join('');

  // Step 1: Ask Gemini 4 Hydrogen to analyze the analogy & propose diverse candidate concepts
  const llmResp = await ai.models.generateContent({
    model: TEXT_MODEL,
    contents: `Analyze this semantic vector arithmetic equation:
${expression} = ?

Provide:
1. "analogyAxis": A concise 3-6 word name for the conceptual transformation (e.g., "Royal Gender Shift", "Capital-to-Country Mapping", "Instrument-to-Discipline Shift").
2. "explanation": A clear 1-2 sentence explanation of how the semantic relationship transforms from the first term through each operation.
3. "candidates": 14 distinct candidate resulting words or short concepts ordered from strongest direct analogy to broader nuanced conceptual matches (do NOT include the exact input terms: ${cleanTerms.map((t) => t.word).join(', ')}). For each candidate include: word, definition (6-12 words), relationNote (short explanation of why it solves the equation), and estimatedAlignment (0.55 to 0.99).`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          analogyAxis: { type: Type.STRING },
          explanation: { type: Type.STRING },
          candidates: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                word: { type: Type.STRING },
                definition: { type: Type.STRING },
                relationNote: { type: Type.STRING },
                estimatedAlignment: { type: Type.NUMBER },
              },
              required: ['word', 'definition', 'relationNote', 'estimatedAlignment'],
            },
          },
        },
        required: ['analogyAxis', 'explanation', 'candidates'],
      },
    },
  });

  const parsed = parseJsonSafe<{
    analogyAxis: string;
    explanation: string;
    candidates: Array<{
      word: string;
      definition: string;
      relationNote: string;
      estimatedAlignment: number;
    }>;
  }>(llmResp.text, 'Failed to evaluate word math expression.');

  const inputKeys = new Set(cleanTerms.map((t) => normalizeKey(t.word)));
  const existingMap = new Map<string, string>();
  for (const ew of existingGraphWords) {
    existingMap.set(normalizeKey(ew), ew);
  }

  // Merge LLM candidates (deduped, excluding input operands)
  const candMap = new Map<
    string,
    { word: string; definition: string; relationNote: string; estimatedAlignment: number }
  >();
  for (const c of parsed.candidates || []) {
    const k = normalizeKey(c.word);
    if (!k || inputKeys.has(k) || candMap.has(k)) continue;
    candMap.set(k, c);
  }
  const candList = Array.from(candMap.values());

  // Also include up to 24 existing graph words to check if the equation lands inside the current atlas
  const extraGraphWords = existingGraphWords
    .filter((w) => {
      const k = normalizeKey(w);
      return k && !inputKeys.has(k) && !candMap.has(k);
    })
    .slice(0, 24);

  // Step 2: Embed operands + candidates + extra graph words with gemini-embedding-2
  const allTexts = [
    ...cleanTerms.map((t) => t.word),
    ...candList.map((c) => c.word),
    ...extraGraphWords,
  ];

  let embeddingGrounded = false;
  let termVectors: number[][] = [];
  let candVectors: Array<number[] | null> = [];
  let extraVectors: Array<number[] | null> = [];

  try {
    const allVecs = await embedTexts(allTexts);
    const tv = allVecs.slice(0, cleanTerms.length);
    if (tv.every((v) => v !== null)) {
      termVectors = tv as number[][];
      candVectors = allVecs.slice(cleanTerms.length, cleanTerms.length + candList.length);
      extraVectors = allVecs.slice(cleanTerms.length + candList.length);
      embeddingGrounded = true;
    }
  } catch (err) {
    console.warn('Word math embedding failed, using LLM alignment fallback:', err);
  }

  let steps: WordMathStepPoint[] = [];
  let resultPoint = { x: 0, y: 0 };
  let rankedCandidates: WordMathCandidate[] = [];

  if (embeddingGrounded && termVectors.length === cleanTerms.length) {
    const dim = termVectors[0].length;
    const cumulativeVecs: number[][] = [];
    const running = new Array<number>(dim).fill(0);

    for (let i = 0; i < cleanTerms.length; i++) {
      const scale = cleanTerms[i].sign * cleanTerms[i].weight;
      const tv = termVectors[i];
      for (let d = 0; d < dim; d++) {
        running[d] += tv[d] * scale;
      }
      cumulativeVecs.push(normalizeVector(running));
    }

    const resultantVec = cumulativeVecs[cumulativeVecs.length - 1];

    // Score all candidates by real cosine similarity to resultant vector
    const scored: Array<{
      word: string;
      sim: number;
      definition: string;
      relationNote: string;
      vec: number[];
    }> = [];

    for (let i = 0; i < candList.length; i++) {
      const vec = candVectors[i];
      if (!vec) continue;
      const rawCos = cosineSimilarity(vec, resultantVec);
      scored.push({
        word: candList[i].word,
        sim: rawCos,
        definition: candList[i].definition,
        relationNote: candList[i].relationNote,
        vec,
      });
    }

    for (let i = 0; i < extraGraphWords.length; i++) {
      const vec = extraVectors[i];
      if (!vec) continue;
      const rawCos = cosineSimilarity(vec, resultantVec);
      if (rawCos > 0.52) {
        scored.push({
          word: extraGraphWords[i],
          sim: rawCos,
          definition: 'Matched directly from your active semantic atlas.',
          relationNote: 'High embedding alignment in active graph',
          vec,
        });
      }
    }

    scored.sort((a, b) => b.sim - a.sim);
    const topScored = scored.slice(0, 10);

    // Project [termVectors..., cumulativeVecs..., resultantVec, topScored.vecs...] jointly into 2D PCA space
    const jointVecs = [
      ...termVectors,
      ...cumulativeVecs,
      resultantVec,
      ...topScored.map((s) => s.vec),
    ];
    const projected = projectVectorsTo2D(jointVecs);
    const scale = 280;

    const termPts = projected.slice(0, cleanTerms.length);
    const cumPts = projected.slice(cleanTerms.length, cleanTerms.length * 2);
    const resPt = projected[cleanTerms.length * 2];
    const candPts = projected.slice(cleanTerms.length * 2 + 1);

    steps = cleanTerms.map((t, i) => ({
      label: i === 0 ? t.word : `${t.sign < 0 ? '−' : '+'} ${t.word}`,
      word: t.word,
      sign: t.sign,
      x: termPts[i].x * scale,
      y: termPts[i].y * scale,
      cumulativeX: cumPts[i].x * scale,
      cumulativeY: cumPts[i].y * scale,
    }));

    resultPoint = { x: resPt.x * scale, y: resPt.y * scale };

    rankedCandidates = topScored.map((s, i) => ({
      word: s.word,
      cosineSimilarity: Number(s.sim.toFixed(4)),
      definition: s.definition,
      relationNote: s.relationNote,
      inCurrentGraph: existingMap.has(normalizeKey(s.word)),
      x: candPts[i].x * scale,
      y: candPts[i].y * scale,
    }));
  } else {
    // Fallback geometric trajectory if embedding service unavailable
    const scale = 240;
    let cx = -180;
    let cy = 40;
    steps = cleanTerms.map((t, i) => {
      const dx = i === 0 ? 0 : t.sign * 130;
      const dy = i === 0 ? 0 : (i % 2 === 0 ? -90 : 95);
      cx += dx;
      cy += dy;
      return {
        label: i === 0 ? t.word : `${t.sign < 0 ? '−' : '+'} ${t.word}`,
        word: t.word,
        sign: t.sign,
        x: (i - 1) * 140,
        y: (i % 2 === 0 ? -80 : 80),
        cumulativeX: cx,
        cumulativeY: cy,
      };
    });
    resultPoint = { x: cx, y: cy };
    rankedCandidates = candList.slice(0, 8).map((c, i) => {
      const ang = (i / 8) * Math.PI * 2;
      const r = 36 + i * 24;
      return {
        word: c.word,
        cosineSimilarity: Number(Math.max(0.4, Math.min(0.99, c.estimatedAlignment || 0.8)).toFixed(4)),
        definition: c.definition,
        relationNote: c.relationNote,
        inCurrentGraph: existingMap.has(normalizeKey(c.word)),
        x: resultPoint.x + Math.cos(ang) * r,
        y: resultPoint.y + Math.sin(ang) * r,
      };
    });
  }

  return {
    expression,
    explanation: parsed.explanation || `Semantic vector trajectory for ${expression}.`,
    analogyAxis: parsed.analogyAxis || 'Conceptual Vector Projection',
    embeddingGrounded,
    steps,
    resultPoint,
    candidates: rankedCandidates,
  };
}

/**
 * Expands 8 tightly related child/bridge concepts around a selected node in the live graph.
 */
export async function expandConceptNeighbors(
  seed: string,
  focusWord: string,
  categoryName: string,
  existingWords: string[]
): Promise<{
  neighbors: Array<{
    word: string;
    definition: string;
    partOfSpeech: string;
    relation: string;
    relevance: number;
  }>;
}> {
  const ai = getAi();
  const avoidSample = existingWords.slice(0, 120).join(', ');
  const resp = await ai.models.generateContent({
    model: TEXT_MODEL,
    contents: `Inside a semantic atlas for "${seed}", expand 8 closely related concepts connected directly to "${focusWord}" (category: "${categoryName}").
Do NOT repeat "${focusWord}" or any of these existing words: ${avoidSample}.
Return JSON array of 8 items with: word, definition (6-11 words), partOfSpeech, relation (1-2 word edge verb from "${focusWord}"), relevance (0.45 to 0.92).`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            word: { type: Type.STRING },
            definition: { type: Type.STRING },
            partOfSpeech: { type: Type.STRING },
            relation: { type: Type.STRING },
            relevance: { type: Type.NUMBER },
          },
          required: ['word', 'definition', 'partOfSpeech', 'relation', 'relevance'],
        },
      },
    },
  });

  const existingKeys = new Set(existingWords.map(normalizeKey));
  existingKeys.add(normalizeKey(focusWord));

  const items = parseJsonSafe<
    Array<{
      word: string;
      definition: string;
      partOfSpeech: string;
      relation: string;
      relevance: number;
    }>
  >(resp.text, 'Failed to expand neighbors.');

  const filtered = items.filter((item) => {
    const k = normalizeKey(item.word || '');
    if (!k || existingKeys.has(k)) return false;
    existingKeys.add(k);
    return true;
  });

  return { neighbors: filtered };
}
