export interface SemanticCategory {
  id: string;
  index: number;
  name: string;
  description: string;
  colorIndex: number;
  wordCount: number;
  centroid: {
    clusterX: number;
    clusterY: number;
    graphX: number;
    graphY: number;
  };
  radius: {
    cluster: number;
    graph: number;
  };
}

export interface SemanticNode {
  id: string;
  word: string;
  categoryId: string;
  categoryIndex: number;
  relevance: number; // 0.15 to 1.0
  definition: string;
  partOfSpeech: string;
  isSeed?: boolean;
  isHub?: boolean;
  clusterX: number;
  clusterY: number;
  graphX: number;
  graphY: number;
  degree: number;
}

export interface SemanticEdge {
  id: string;
  source: string;
  target: string;
  relation: string;
  weight: number; // 0.2 to 1.0
  isCrossCluster: boolean;
}

export interface SemanticAtlasData {
  seed: string;
  requestedCount: number;
  actualCount: number;
  summary: string;
  embeddingGrounded: boolean;
  categories: SemanticCategory[];
  nodes: SemanticNode[];
  edges: SemanticEdge[];
  generatedAt: number;
}

export interface WordMathTerm {
  id: string;
  word: string;
  sign: 1 | -1;
  weight: number;
}

export interface WordMathCandidate {
  word: string;
  cosineSimilarity: number;
  definition: string;
  relationNote: string;
  inCurrentGraph: boolean;
  graphNodeId?: string;
  x: number;
  y: number;
}

export interface WordMathStepPoint {
  label: string;
  word: string;
  sign: 1 | -1;
  x: number;
  y: number;
  cumulativeX: number;
  cumulativeY: number;
}

export interface WordMathResult {
  expression: string;
  explanation: string;
  analogyAxis: string;
  embeddingGrounded: boolean;
  steps: WordMathStepPoint[];
  resultPoint: { x: number; y: number };
  candidates: WordMathCandidate[];
}

export type ViewMode = 'cluster' | 'graph' | 'math';

export interface ExploreProgressEvent {
  type: 'progress' | 'complete' | 'error';
  stage?: string;
  percent?: number;
  detail?: string;
  data?: SemanticAtlasData;
  error?: string;
}
