import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  computeConvexHull,
  expandHull,
  pointInPolygon,
  traceSmoothClosedPath,
  type Point2D,
} from '../lib/geometry';
import { getCategoryColor } from '../lib/palette';
import type {
  SemanticAtlasData,
  SemanticNode,
  ViewMode,
  WordMathResult,
} from '../types/semantic';

export interface SemanticCanvasHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  fitAll: () => void;
  zoomToCategory: (categoryId: string) => void;
  zoomToCategories: (categoryIds: string[]) => void;
  focusNode: (nodeId: string) => void;
  fitWordMath: () => void;
}

interface SemanticCanvasProps {
  atlas: SemanticAtlasData | null;
  viewMode: ViewMode;
  isDark: boolean;
  hiddenCategoryIds: Set<string>;
  focusedCategoryIds: Set<string>;
  focusModeActive: boolean;
  isolationStyle: 'isolate' | 'dim';
  minRelevance: number;
  selectedNodeId: string | null;
  filterQuery: string;
  showEdges: boolean;
  showTerritories: boolean;
  labelDensity: 'sparse' | 'balanced' | 'dense';
  wordMathResult: WordMathResult | null;
  onSelectNode: (nodeId: string | null) => void;
  onFocusCategory: (categoryId: string | null) => void;
  onSelectMathCandidate?: (word: string) => void;
  onZoomChange?: (zoomPercent: number) => void;
}

interface AnimatedNodeState {
  x: number;
  y: number;
  alpha: number;
  scale: number;
}

export const SemanticCanvas = forwardRef<SemanticCanvasHandle, SemanticCanvasProps>(
  function SemanticCanvas(
    {
      atlas,
      viewMode,
      isDark,
      hiddenCategoryIds,
      focusedCategoryIds,
      focusModeActive,
      isolationStyle,
      minRelevance,
      selectedNodeId,
      filterQuery,
      showEdges,
      showTerritories,
      labelDensity,
      wordMathResult,
      onSelectNode,
      onFocusCategory,
      onSelectMathCandidate,
      onZoomChange,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const minimapRef = useRef<HTMLCanvasElement | null>(null);

    // Camera state (world coords at center of viewport + zoom scale)
    const camRef = useRef({ x: 0, y: 0, zoom: 0.75 });
    const targetCamRef = useRef({ x: 0, y: 0, zoom: 0.75 });
    const sizeRef = useRef({ width: 960, height: 640 });

    // Smooth per-node and per-hull animated state
    const nodeAnimRef = useRef<Map<string, AnimatedNodeState>>(new Map());
    const hullAlphaRef = useRef<Map<string, number>>(new Map());
    const hoveredNodeIdRef = useRef<string | null>(null);
    const hoveredCategoryIdRef = useRef<string | null>(null);
    const hoveredMathWordRef = useRef<string | null>(null);

    const [hoveredInfo, setHoveredInfo] = useState<{
      word: string;
      categoryName: string;
      categoryColor: string;
      definition: string;
      relevance: number;
      screenX: number;
      screenY: number;
    } | null>(null);

    const isDraggingRef = useRef(false);
    const didDragRef = useRef(false);
    const dragStartRef = useRef({ x: 0, y: 0, camX: 0, camY: 0 });
    const lastReportedZoomRef = useRef(100);
    const lastAtlasTimestampRef = useRef<number | null>(null);
    const hullCacheRef = useRef<Map<string, Point2D[]>>(new Map());

    // Helper: screen <-> world transforms
    const screenToWorld = useCallback((sx: number, sy: number) => {
      const { width, height } = sizeRef.current;
      const cam = camRef.current;
      return {
        x: (sx - width / 2) / cam.zoom + cam.x,
        y: (sy - height / 2) / cam.zoom + cam.y,
      };
    }, []);

    const fitBounds = useCallback(
      (minX: number, maxX: number, minY: number, maxY: number, paddingPx = 90) => {
        const { width, height } = sizeRef.current;
        const bw = Math.max(80, maxX - minX);
        const bh = Math.max(80, maxY - minY);
        const usableW = Math.max(200, width - paddingPx * 2);
        const usableH = Math.max(200, height - paddingPx * 2);
        const zoom = Math.max(0.18, Math.min(3.2, Math.min(usableW / bw, usableH / bh)));
        targetCamRef.current = {
          x: (minX + maxX) / 2,
          y: (minY + maxY) / 2,
          zoom,
        };
      },
      []
    );

    const fitAll = useCallback(() => {
      if (viewMode === 'math' && wordMathResult) {
        const pts: Point2D[] = [
          wordMathResult.resultPoint,
          ...wordMathResult.steps.map((s) => ({ x: s.x, y: s.y })),
          ...wordMathResult.steps.map((s) => ({ x: s.cumulativeX, y: s.cumulativeY })),
          ...wordMathResult.candidates.map((c) => ({ x: c.x, y: c.y })),
        ];
        if (pts.length > 0) {
          let minX = Infinity,
            maxX = -Infinity,
            minY = Infinity,
            maxY = -Infinity;
          for (const p of pts) {
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minY = Math.min(minY, p.y);
            maxY = Math.max(maxY, p.y);
          }
          fitBounds(minX - 60, maxX + 60, minY - 60, maxY + 60, 100);
          return;
        }
      }

      if (!atlas || atlas.nodes.length === 0) return;
      const visible = atlas.nodes.filter((n) => !hiddenCategoryIds.has(n.categoryId));
      const pool = visible.length > 0 ? visible : atlas.nodes;
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const n of pool) {
        const nx = viewMode === 'graph' ? n.graphX : n.clusterX;
        const ny = viewMode === 'graph' ? n.graphY : n.clusterY;
        minX = Math.min(minX, nx);
        maxX = Math.max(maxX, nx);
        minY = Math.min(minY, ny);
        maxY = Math.max(maxY, ny);
      }
      fitBounds(minX - 70, maxX + 70, minY - 70, maxY + 70, 88);
    }, [atlas, fitBounds, hiddenCategoryIds, viewMode, wordMathResult]);

    const zoomToCategories = useCallback(
      (categoryIds: string[]) => {
        if (!atlas || categoryIds.length === 0) return;
        const idSet = new Set(categoryIds);
        const members = atlas.nodes.filter(
          (n) => idSet.has(n.categoryId) && !hiddenCategoryIds.has(n.categoryId)
        );
        if (members.length === 0) return;
        let minX = Infinity,
          maxX = -Infinity,
          minY = Infinity,
          maxY = -Infinity;
        for (const n of members) {
          const nx = viewMode === 'graph' ? n.graphX : n.clusterX;
          const ny = viewMode === 'graph' ? n.graphY : n.clusterY;
          minX = Math.min(minX, nx);
          maxX = Math.max(maxX, nx);
          minY = Math.min(minY, ny);
          maxY = Math.max(maxY, ny);
        }
        fitBounds(minX - 54, maxX + 54, minY - 54, maxY + 54, 108);
      },
      [atlas, fitBounds, hiddenCategoryIds, viewMode]
    );

    const zoomToCategory = useCallback(
      (categoryId: string) => {
        zoomToCategories([categoryId]);
      },
      [zoomToCategories]
    );

    const focusNode = useCallback(
      (nodeId: string) => {
        if (!atlas) return;
        const node = atlas.nodes.find((n) => n.id === nodeId);
        if (!node) return;
        const nx = viewMode === 'graph' ? node.graphX : node.clusterX;
        const ny = viewMode === 'graph' ? node.graphY : node.clusterY;
        const nextZoom = Math.max(targetCamRef.current.zoom, 1.45);
        targetCamRef.current = {
          x: nx,
          y: ny,
          zoom: Math.min(3.5, nextZoom),
        };
      },
      [atlas, viewMode]
    );

    useImperativeHandle(
      ref,
      () => ({
        zoomIn: () => {
          targetCamRef.current = {
            ...targetCamRef.current,
            zoom: Math.min(5.5, targetCamRef.current.zoom * 1.38),
          };
        },
        zoomOut: () => {
          targetCamRef.current = {
            ...targetCamRef.current,
            zoom: Math.max(0.14, targetCamRef.current.zoom / 1.38),
          };
        },
        fitAll,
        zoomToCategory,
        zoomToCategories,
        focusNode,
        fitWordMath: fitAll,
      }),
      [fitAll, focusNode, zoomToCategories, zoomToCategory]
    );

    // Sync initial node animations and auto-fit when a new atlas arrives
    useEffect(() => {
      if (!atlas) return;
      const isBrandNewAtlas = lastAtlasTimestampRef.current !== atlas.generatedAt;
      const map = nodeAnimRef.current;

      if (isBrandNewAtlas) {
        map.clear();
        hullAlphaRef.current.clear();
        for (const n of atlas.nodes) {
          const tx = viewMode === 'graph' ? n.graphX : n.clusterX;
          const ty = viewMode === 'graph' ? n.graphY : n.clusterY;
          // Gentle bloom from 78% toward target coordinates on fresh search
          map.set(n.id, { x: tx * 0.78, y: ty * 0.78, alpha: 0.05, scale: 0.4 });
        }
        lastAtlasTimestampRef.current = atlas.generatedAt;
        // Delay slightly so container dimensions are measured
        requestAnimationFrame(() => fitAll());
      } else {
        // Preserve existing positions and animate any newly expanded nodes smoothly
        for (const n of atlas.nodes) {
          if (!map.has(n.id)) {
            const tx = viewMode === 'graph' ? n.graphX : n.clusterX;
            const ty = viewMode === 'graph' ? n.graphY : n.clusterY;
            map.set(n.id, { x: tx * 0.92, y: ty * 0.92, alpha: 0.1, scale: 0.5 });
          }
        }
      }
    }, [atlas, fitAll, viewMode]);

    // Auto-fit when switching into Word Math mode with a result
    useEffect(() => {
      if (viewMode === 'math' && wordMathResult) {
        requestAnimationFrame(() => fitAll());
      }
    }, [viewMode, wordMathResult, fitAll]);

    // ResizeObserver for crisp HiDPI canvas sizing
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const updateSize = () => {
        const rect = container.getBoundingClientRect();
        const w = Math.max(300, Math.floor(rect.width));
        const h = Math.max(300, Math.floor(rect.height));
        sizeRef.current = { width: w, height: h };

        const canvas = canvasRef.current;
        if (canvas) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
          canvas.style.width = `${w}px`;
          canvas.style.height = `${h}px`;
        }
      };

      updateSize();
      const ro = new ResizeObserver(updateSize);
      ro.observe(container);
      return () => ro.disconnect();
    }, []);

    // Keep fresh props in a ref for the 60fps animation loop without recreating rAF
    const propsRef = useRef({
      atlas,
      viewMode,
      isDark,
      hiddenCategoryIds,
      focusedCategoryIds,
      focusModeActive,
      isolationStyle,
      minRelevance,
      selectedNodeId,
      filterQuery,
      showEdges,
      showTerritories,
      labelDensity,
      wordMathResult,
      onZoomChange,
    });
    propsRef.current = {
      atlas,
      viewMode,
      isDark,
      hiddenCategoryIds,
      focusedCategoryIds,
      focusModeActive,
      isolationStyle,
      minRelevance,
      selectedNodeId,
      filterQuery,
      showEdges,
      showTerritories,
      labelDensity,
      wordMathResult,
      onZoomChange,
    };

    // Main 60fps rendering loop
    useEffect(() => {
      let animFrameId = 0;
      let lastTime = performance.now();

      const drawWordMathPlane = (
        ctx: CanvasRenderingContext2D,
        width: number,
        height: number,
        cam: { x: number; y: number; zoom: number },
        dark: boolean,
        math: WordMathResult,
        nowSec: number
      ) => {
        const toScreen = (wx: number, wy: number) => ({
          x: (wx - cam.x) * cam.zoom + width / 2,
          y: (wy - cam.y) * cam.zoom + height / 2,
        });

        // Subtle Cartesian axes through world origin
        const origin = toScreen(0, 0);
        ctx.save();
        ctx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.10)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, origin.y);
        ctx.lineTo(width, origin.y);
        ctx.moveTo(origin.x, 0);
        ctx.lineTo(origin.x, height);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Draw operand dots & dashed projection lines to cumulative path
        const accentColor = dark ? '#38BDF8' : '#2563EB';
        const minusColor = dark ? '#FB7185' : '#E11D48';
        const plusColor = dark ? '#34D399' : '#059669';
        const resultColor = dark ? '#FBBF24' : '#D97706';

        // Draw cumulative trajectory path
        const pathPoints = [
          origin,
          ...math.steps.map((s) => toScreen(s.cumulativeX, s.cumulativeY)),
        ];

        for (let i = 0; i < math.steps.length; i++) {
          const step = math.steps[i];
          const from = pathPoints[i];
          const to = pathPoints[i + 1];
          const opPos = toScreen(step.x, step.y);
          const strokeCol = i === 0 ? accentColor : step.sign < 0 ? minusColor : plusColor;

          // Dashed reference line from standalone operand embedding to cumulative step
          ctx.save();
          ctx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(100, 116, 139, 0.24)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 4]);
          ctx.beginPath();
          ctx.moveTo(opPos.x, opPos.y);
          ctx.lineTo(to.x, to.y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();

          // Vector arrow from previous cumulative sum to next cumulative sum
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const len = Math.hypot(dx, dy);
          if (len > 4) {
            ctx.save();
            ctx.strokeStyle = strokeCol;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
            ctx.stroke();

            // Arrowhead
            const ang = Math.atan2(dy, dx);
            const headLen = 10;
            ctx.fillStyle = strokeCol;
            ctx.beginPath();
            ctx.moveTo(to.x, to.y);
            ctx.lineTo(
              to.x - headLen * Math.cos(ang - Math.PI / 7),
              to.y - headLen * Math.sin(ang - Math.PI / 7)
            );
            ctx.lineTo(
              to.x - headLen * Math.cos(ang + Math.PI / 7),
              to.y - headLen * Math.sin(ang + Math.PI / 7)
            );
            ctx.closePath();
            ctx.fill();

            // Midpoint step label
            const mx = (from.x + to.x) / 2;
            const my = (from.y + to.y) / 2 - 10;
            ctx.font = '600 11px "JetBrains Mono", monospace';
            const textW = ctx.measureText(step.label).width;
            ctx.fillStyle = dark ? 'rgba(8, 11, 18, 0.86)' : 'rgba(248, 250, 252, 0.92)';
            ctx.fillRect(mx - textW / 2 - 5, my - 9, textW + 10, 16);
            ctx.fillStyle = strokeCol;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(step.label, mx, my - 1);
            ctx.restore();
          }

          // Operand anchor circle
          ctx.save();
          ctx.beginPath();
          ctx.arc(opPos.x, opPos.y, 6, 0, Math.PI * 2);
          ctx.fillStyle = dark ? '#0F172A' : '#FFFFFF';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = strokeCol;
          ctx.stroke();

          ctx.font = '500 12px "DM Sans", sans-serif';
          ctx.fillStyle = dark ? '#CBD5E1' : '#334155';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(step.word, opPos.x, opPos.y + 9);
          ctx.restore();
        }

        // Resultant vector crosshair target
        const resScreen = toScreen(math.resultPoint.x, math.resultPoint.y);
        const pulse = 1 + Math.sin(nowSec * 3.0) * 0.14;
        ctx.save();
        ctx.strokeStyle = dark ? 'rgba(251, 191, 36, 0.32)' : 'rgba(217, 119, 6, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(resScreen.x, resScreen.y, 24 * pulse, 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(resScreen.x, resScreen.y, 12, 0, Math.PI * 2);
        ctx.fillStyle = dark ? 'rgba(251, 191, 36, 0.18)' : 'rgba(217, 119, 6, 0.16)';
        ctx.fill();
        ctx.strokeStyle = resultColor;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Precision reticle ticks
        ctx.beginPath();
        ctx.moveTo(resScreen.x - 18, resScreen.y);
        ctx.lineTo(resScreen.x - 9, resScreen.y);
        ctx.moveTo(resScreen.x + 9, resScreen.y);
        ctx.lineTo(resScreen.x + 18, resScreen.y);
        ctx.moveTo(resScreen.x, resScreen.y - 18);
        ctx.lineTo(resScreen.x, resScreen.y - 9);
        ctx.moveTo(resScreen.x, resScreen.y + 9);
        ctx.lineTo(resScreen.x, resScreen.y + 18);
        ctx.stroke();
        ctx.restore();

        // Draw candidate concepts projected around resultant vector
        const hoveredWord = hoveredMathWordRef.current;
        for (let i = 0; i < math.candidates.length; i++) {
          const cand = math.candidates[i];
          const pos = toScreen(cand.x, cand.y);
          const isTop = i === 0;
          const isHovered = hoveredWord === cand.word;

          // Subtle tether to resultant vector
          ctx.save();
          ctx.strokeStyle = isTop
            ? dark
              ? 'rgba(251, 191, 36, 0.55)'
              : 'rgba(217, 119, 6, 0.50)'
            : dark
              ? 'rgba(148, 163, 184, 0.22)'
              : 'rgba(100, 116, 139, 0.22)';
          ctx.lineWidth = isTop ? 1.6 : 1;
          ctx.beginPath();
          ctx.moveTo(resScreen.x, resScreen.y);
          ctx.lineTo(pos.x, pos.y);
          ctx.stroke();

          const radius = (isTop ? 9.5 : 5.5 + Math.max(0, cand.cosineSimilarity) * 3.5) * (isHovered ? 1.25 : 1);
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
          ctx.fillStyle = isTop ? resultColor : accentColor;
          ctx.fill();
          ctx.lineWidth = isHovered || isTop ? 2.2 : 1.2;
          ctx.strokeStyle = dark ? '#080B12' : '#FFFFFF';
          ctx.stroke();

          // Label + cosine readout
          ctx.font = isTop || isHovered
            ? '600 13px "Plus Jakarta Sans", sans-serif'
            : '500 12px "DM Sans", sans-serif';
          const label = cand.word;
          const scoreLabel = cand.cosineSimilarity.toFixed(3);
          const lw = ctx.measureText(label).width;
          const ly = pos.y - radius - 10;

          ctx.fillStyle = dark ? 'rgba(8, 11, 18, 0.85)' : 'rgba(248, 250, 252, 0.92)';
          ctx.fillRect(pos.x - lw / 2 - 4, ly - 8, lw + 8, 16);

          ctx.fillStyle = isTop
            ? dark
              ? '#FDE68A'
              : '#92400E'
            : dark
              ? '#F1F5F9'
              : '#0F172A';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, pos.x, ly);

          ctx.font = '500 10px "JetBrains Mono", monospace';
          ctx.fillStyle = dark ? '#94A3B8' : '#64748B';
          ctx.fillText(scoreLabel, pos.x, pos.y + radius + 11);
          ctx.restore();
        }
      };

      const render = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        const {
          atlas: curAtlas,
          viewMode: mode,
          isDark: dark,
          hiddenCategoryIds: hiddenCats,
          focusedCategoryIds: focusCats,
          focusModeActive: focusOn,
          isolationStyle: isoStyle,
          minRelevance: minRel,
          selectedNodeId: selId,
          filterQuery: fq,
          showEdges: edgesOn,
          showTerritories: hullsOn,
          labelDensity: density,
          wordMathResult: mathRes,
          onZoomChange: notifyZoom,
        } = propsRef.current;

        // Smooth critically-damped camera interpolation
        const cam = camRef.current;
        const target = targetCamRef.current;
        const camLerp = 1 - Math.exp(-9.5 * dt);
        cam.x += (target.x - cam.x) * camLerp;
        cam.y += (target.y - cam.y) * camLerp;
        cam.zoom += (target.zoom - cam.zoom) * camLerp;

        const zoomPct = Math.round(cam.zoom * 100);
        if (notifyZoom && Math.abs(zoomPct - lastReportedZoomRef.current) >= 2) {
          lastReportedZoomRef.current = zoomPct;
          notifyZoom(zoomPct);
        }

        const canvas = canvasRef.current;
        if (!canvas) {
          animFrameId = requestAnimationFrame(render);
          return;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          animFrameId = requestAnimationFrame(render);
          return;
        }

        const { width, height } = sizeRef.current;
        const dpr = canvas.width / Math.max(1, width);
        ctx.save();
        ctx.scale(dpr, dpr);

        // Background canvas
        ctx.fillStyle = dark ? '#080B12' : '#F8FAFC';
        ctx.fillRect(0, 0, width, height);

        // Subtle calibrated cartographic dot grid
        const gridStepWorld = cam.zoom < 0.45 ? 160 : cam.zoom < 1.1 ? 80 : 40;
        const gridStepScreen = gridStepWorld * cam.zoom;
        if (gridStepScreen >= 18) {
          const offsetX = ((-cam.x * cam.zoom + width / 2) % gridStepScreen + gridStepScreen) % gridStepScreen;
          const offsetY = ((-cam.y * cam.zoom + height / 2) % gridStepScreen + gridStepScreen) % gridStepScreen;
          ctx.fillStyle = dark ? 'rgba(148, 163, 184, 0.11)' : 'rgba(15, 23, 42, 0.08)';
          for (let gx = offsetX; gx < width; gx += gridStepScreen) {
            for (let gy = offsetY; gy < height; gy += gridStepScreen) {
              ctx.fillRect(gx - 0.75, gy - 0.75, 1.5, 1.5);
            }
          }
        }

        // If in Word Math mode and a result exists, render the Precision Vector Arithmetic Plane
        if (mode === 'math' && mathRes) {
          drawWordMathPlane(ctx, width, height, cam, dark, mathRes, now / 1000);
          ctx.restore();
          animFrameId = requestAnimationFrame(render);
          return;
        }

        if (!curAtlas || curAtlas.nodes.length === 0) {
          ctx.restore();
          animFrameId = requestAnimationFrame(render);
          return;
        }

        // Smoothly interpolate all node positions, opacity, and scale for fluid filtering & focus isolation
        const nodeLerp = 1 - Math.exp(-7.5 * dt);
        const visLerp = 1 - Math.exp(-10.5 * dt);
        const animMap = nodeAnimRef.current;
        const hullAlphaMap = hullAlphaRef.current;
        const hasActiveFocusIsolation = focusOn && focusCats.size > 0;

        const activeFocusNodeId = selId || hoveredNodeIdRef.current;
        const normalizedFilter = fq.trim().toLowerCase();

        // Precompute filter hits & ego-network among non-hidden nodes
        const filterMatches = new Set<string>();
        if (normalizedFilter) {
          for (const n of curAtlas.nodes) {
            if (hiddenCats.has(n.categoryId)) continue;
            if (!n.isSeed && n.relevance < minRel) continue;
            if (
              n.word.toLowerCase().includes(normalizedFilter) ||
              n.definition.toLowerCase().includes(normalizedFilter)
            ) {
              filterMatches.add(n.id);
            }
          }
        }

        const renderedNodes: SemanticNode[] = [];
        const renderedNodeById = new Map<string, SemanticNode>();
        const screenPosById = new Map<
          string,
          { sx: number; sy: number; wx: number; wy: number; alpha: number; scale: number }
        >();

        for (const n of curAtlas.nodes) {
          const tx = mode === 'graph' ? n.graphX : n.clusterX;
          const ty = mode === 'graph' ? n.graphY : n.clusterY;

          const isCategoryHidden = hiddenCats.has(n.categoryId);
          const belowRelevance = !n.isSeed && n.relevance < minRel;
          const isInFocusedCluster = !hasActiveFocusIsolation || focusCats.has(n.categoryId);

          let targetAlpha = 1;
          let targetScale = 1;
          if (isCategoryHidden || belowRelevance) {
            targetAlpha = 0;
            targetScale = 0.35;
          } else if (hasActiveFocusIsolation && !isInFocusedCluster) {
            if (isoStyle === 'isolate') {
              targetAlpha = 0;
              targetScale = 0.45;
            } else {
              targetAlpha = 0.085;
              targetScale = 0.72;
            }
          }

          let st = animMap.get(n.id);
          if (!st) {
            st = { x: tx, y: ty, alpha: targetAlpha * 0.1, scale: 0.5 };
            animMap.set(n.id, st);
          } else {
            st.x += (tx - st.x) * nodeLerp;
            st.y += (ty - st.y) * nodeLerp;
            st.alpha += (targetAlpha - st.alpha) * visLerp;
            st.scale += (targetScale - st.scale) * visLerp;
          }

          if (st.alpha < 0.012 && targetAlpha === 0) {
            st.alpha = 0;
            continue;
          }

          const sx = (st.x - cam.x) * cam.zoom + width / 2;
          const sy = (st.y - cam.y) * cam.zoom + height / 2;
          renderedNodes.push(n);
          renderedNodeById.set(n.id, n);
          screenPosById.set(n.id, { sx, sy, wx: st.x, wy: st.y, alpha: st.alpha, scale: st.scale });
        }

        const egoNeighborIds = new Set<string>();
        const egoEdgeIds = new Set<string>();
        if (activeFocusNodeId && renderedNodeById.has(activeFocusNodeId)) {
          egoNeighborIds.add(activeFocusNodeId);
          for (const e of curAtlas.edges) {
            if (e.source === activeFocusNodeId && renderedNodeById.has(e.target)) {
              const pT = screenPosById.get(e.target);
              if (pT && pT.alpha > 0.15) {
                egoNeighborIds.add(e.target);
                egoEdgeIds.add(e.id);
              }
            } else if (e.target === activeFocusNodeId && renderedNodeById.has(e.source)) {
              const pS = screenPosById.get(e.source);
              if (pS && pS.alpha > 0.15) {
                egoNeighborIds.add(e.source);
                egoEdgeIds.add(e.id);
              }
            }
          }
        }

        // 1. Draw Cluster Territory Hulls with smooth animated opacity transitions
        const nextHullCache = new Map<string, Point2D[]>();
        if (hullsOn) {
          for (const cat of curAtlas.categories) {
            const isCatHidden = hiddenCats.has(cat.id);
            const isCatFocused = hasActiveFocusIsolation && focusCats.has(cat.id);
            const isCatDimmedByFocus = hasActiveFocusIsolation && !isCatFocused;

            const targetHullAlpha = isCatHidden
              ? 0
              : isCatDimmedByFocus
                ? isoStyle === 'isolate'
                  ? 0
                  : 0.12
                : mode === 'graph'
                  ? 0.5
                  : 1;

            const prevHullAlpha = hullAlphaMap.get(cat.id) ?? targetHullAlpha;
            const curHullAlpha = prevHullAlpha + (targetHullAlpha - prevHullAlpha) * visLerp;
            hullAlphaMap.set(cat.id, curHullAlpha);

            if (curHullAlpha < 0.015) continue;

            const catPts: Point2D[] = [];
            for (const n of renderedNodes) {
              if (n.categoryId !== cat.id || n.isSeed) continue;
              const p = screenPosById.get(n.id);
              if (p && p.alpha > 0.05) catPts.push({ x: p.wx, y: p.wy });
            }
            if (catPts.length === 0) continue;

            const rawHull = computeConvexHull(catPts);
            const paddedWorldHull = expandHull(rawHull, 32);
            if (!isCatHidden && !(isCatDimmedByFocus && isoStyle === 'isolate')) {
              nextHullCache.set(cat.id, paddedWorldHull);
            }

            const screenHull = paddedWorldHull.map((pt) => ({
              x: (pt.x - cam.x) * cam.zoom + width / 2,
              y: (pt.y - cam.y) * cam.zoom + height / 2,
            }));

            const color = getCategoryColor(cat.colorIndex, dark);
            const highlightBorder = isCatFocused || hoveredCategoryIdRef.current === cat.id;

            ctx.save();
            ctx.globalAlpha = curHullAlpha;
            traceSmoothClosedPath(ctx, screenHull);
            ctx.fillStyle = color.hullFill;
            ctx.fill();
            ctx.lineWidth = highlightBorder ? 2 : 1;
            ctx.strokeStyle = highlightBorder ? color.primary : color.hullStroke;
            if (mode === 'graph') ctx.setLineDash([5, 5]);
            ctx.stroke();
            ctx.restore();
          }
        }
        hullCacheRef.current = nextHullCache;

        // 2. Draw Knowledge Graph Edges (smoothly modulated by endpoint animated alphas)
        const shouldDrawEdges = edgesOn || mode === 'graph' || Boolean(activeFocusNodeId);
        if (shouldDrawEdges) {
          const baseEdgeOpacity =
            mode === 'graph'
              ? curAtlas.nodes.length > 400
                ? 0.22
                : 0.34
              : hasActiveFocusIsolation
                ? 0.28
                : curAtlas.nodes.length > 400
                  ? 0.1
                  : 0.18;

          for (const e of curAtlas.edges) {
            const pA = screenPosById.get(e.source);
            const pB = screenPosById.get(e.target);
            if (!pA || !pB) continue;

            const edgeVis = Math.min(pA.alpha, pB.alpha);
            if (edgeVis < 0.02) continue;

            // Frustum cull edges completely outside viewport
            if (
              Math.max(pA.sx, pB.sx) < -40 ||
              Math.min(pA.sx, pB.sx) > width + 40 ||
              Math.max(pA.sy, pB.sy) < -40 ||
              Math.min(pA.sy, pB.sy) > height + 40
            ) {
              continue;
            }

            const isEgo = egoEdgeIds.has(e.id);
            if (activeFocusNodeId && !isEgo && curAtlas.nodes.length > 260) {
              continue;
            }

            const srcNode = renderedNodeById.get(e.source)!;
            const tgtNode = renderedNodeById.get(e.target)!;
            const catColor = getCategoryColor(srcNode.categoryIndex, dark);

            // Highlight bridges between multiple focused clusters in Focus Mode!
            const isFocusedBridge =
              hasActiveFocusIsolation &&
              focusCats.size >= 2 &&
              e.isCrossCluster &&
              focusCats.has(srcNode.categoryId) &&
              focusCats.has(tgtNode.categoryId);

            // Subtle quadratic curvature
            const dx = pB.sx - pA.sx;
            const dy = pB.sy - pA.sy;
            const cx = (pA.sx + pB.sx) / 2 - dy * 0.08;
            const cy = (pA.sy + pB.sy) / 2 + dx * 0.08;

            ctx.save();
            if (isEgo) {
              ctx.strokeStyle = catColor.primary;
              ctx.globalAlpha = 0.85 * edgeVis;
              ctx.lineWidth = 1.85;
            } else if (isFocusedBridge) {
              ctx.strokeStyle = dark ? '#FBBF24' : '#D97706';
              ctx.globalAlpha = 0.65 * edgeVis;
              ctx.lineWidth = 1.45;
            } else {
              ctx.strokeStyle = e.isCrossCluster
                ? dark
                  ? '#94A3B8'
                  : '#64748B'
                : catColor.primary;
              ctx.globalAlpha =
                (activeFocusNodeId ? baseEdgeOpacity * 0.25 : baseEdgeOpacity) * edgeVis;
              ctx.lineWidth = e.isCrossCluster ? 0.9 : 1.05;
              if (e.isCrossCluster && mode === 'cluster') {
                ctx.setLineDash([4, 4]);
              }
            }

            ctx.beginPath();
            ctx.moveTo(pA.sx, pA.sy);
            ctx.quadraticCurveTo(cx, cy, pB.sx, pB.sy);
            ctx.stroke();
            ctx.restore();
          }

          // Render crisp relation labels along active ego edges
          if (activeFocusNodeId && egoEdgeIds.size <= 24) {
            ctx.save();
            ctx.font = '500 10px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (const e of curAtlas.edges) {
              if (!egoEdgeIds.has(e.id)) continue;
              const pA = screenPosById.get(e.source);
              const pB = screenPosById.get(e.target);
              if (!pA || !pB) continue;
              const edgeVis = Math.min(pA.alpha, pB.alpha);
              if (edgeVis < 0.2) continue;
              const dist = Math.hypot(pB.sx - pA.sx, pB.sy - pA.sy);
              if (dist < 64) continue;
              const dx = pB.sx - pA.sx;
              const dy = pB.sy - pA.sy;
              const mx = (pA.sx + pB.sx) / 2 - dy * 0.04;
              const my = (pA.sy + pB.sy) / 2 + dx * 0.04;
              const label = e.relation;
              const tw = ctx.measureText(label).width;
              ctx.globalAlpha = edgeVis;
              ctx.fillStyle = dark ? 'rgba(8, 11, 18, 0.86)' : 'rgba(248, 250, 252, 0.92)';
              ctx.fillRect(mx - tw / 2 - 4, my - 7, tw + 8, 14);
              ctx.fillStyle = dark ? '#CBD5E1' : '#334155';
              ctx.fillText(label, mx, my);
            }
            ctx.restore();
          }
        }

        // 3. Draw Nodes with smooth scale & alpha transitions
        const sizeScale = curAtlas.nodes.length > 500 ? 0.78 : curAtlas.nodes.length > 200 ? 0.9 : 1.0;
        const zoomNodeFactor = Math.max(0.65, Math.min(1.55, Math.pow(cam.zoom, 0.35)));

        for (const n of renderedNodes) {
          const p = screenPosById.get(n.id);
          if (!p) continue;
          if (p.sx < -24 || p.sx > width + 24 || p.sy < -24 || p.sy > height + 24) continue;

          const color = getCategoryColor(n.categoryIndex, dark);
          const isSelected = n.id === selId;
          const isHovered = n.id === hoveredNodeIdRef.current;
          const isEgo = egoNeighborIds.has(n.id);
          const isFilterHit = filterMatches.has(n.id);

          let alpha = p.alpha;
          if (normalizedFilter && !isFilterHit) {
            alpha *= 0.14;
          } else if (activeFocusNodeId && !isEgo) {
            alpha *= 0.18;
          }

          if (alpha < 0.015) continue;

          const baseRadius = n.isSeed
            ? 10.5
            : n.isHub
              ? 6.8
              : 3.1 + n.relevance * 3.4;
          const r =
            baseRadius *
            sizeScale *
            zoomNodeFactor *
            p.scale *
            (isSelected ? 1.38 : isHovered ? 1.25 : isFilterHit ? 1.25 : 1);

          ctx.save();
          ctx.globalAlpha = alpha;

          // Focus ring for selected, seed, or filter match
          if ((isSelected || n.isSeed || isFilterHit) && alpha > 0.25) {
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, r + (isSelected ? 5.5 : 4), 0, Math.PI * 2);
            ctx.strokeStyle =
              isFilterHit && !isSelected
                ? dark
                  ? '#FBBF24'
                  : '#D97706'
                : color.primary;
            ctx.lineWidth = isSelected ? 2 : 1.4;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
          ctx.fillStyle = n.isSeed ? (dark ? '#F8FAFC' : '#0F172A') : color.fill;
          ctx.fill();

          if ((n.isHub || isSelected || isHovered || cam.zoom > 1.15) && alpha > 0.25) {
            ctx.lineWidth = isSelected ? 2 : 1.1;
            ctx.strokeStyle = dark ? '#080B12' : '#FFFFFF';
            ctx.stroke();
          }
          ctx.restore();
        }

        // 4. Smart Collision-Free Word Labels (smoothly respects animated visibility)
        const prioritized = renderedNodes
          .filter((n) => {
            const p = screenPosById.get(n.id);
            return (
              p &&
              p.alpha > 0.28 &&
              p.sx >= -40 &&
              p.sx <= width + 40 &&
              p.sy >= -20 &&
              p.sy <= height + 20
            );
          })
          .sort((a, b) => {
            const score = (node: SemanticNode) => {
              if (node.id === selId) return 100;
              if (node.id === hoveredNodeIdRef.current) return 95;
              if (filterMatches.has(node.id)) return 85;
              if (egoNeighborIds.has(node.id)) return 70 + node.relevance;
              if (node.isSeed) return 60;
              if (node.isHub) return 40 + node.relevance;
              return node.relevance;
            };
            return score(b) - score(a);
          });

        const labelPadX = density === 'dense' ? 4 : density === 'sparse' ? 14 : 8;
        const labelPadY = density === 'dense' ? 2 : density === 'sparse' ? 8 : 4;
        const maxLabels =
          density === 'dense' ? 240 : density === 'sparse' ? 65 : hasActiveFocusIsolation ? 180 : 135;

        const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
        let labelsDrawn = 0;

        for (const n of prioritized) {
          if (labelsDrawn >= maxLabels && !egoNeighborIds.has(n.id) && !filterMatches.has(n.id)) {
            break;
          }
          const p = screenPosById.get(n.id)!;
          const isImportant =
            n.id === selId ||
            n.id === hoveredNodeIdRef.current ||
            n.isSeed ||
            n.isHub ||
            filterMatches.has(n.id) ||
            egoNeighborIds.has(n.id) ||
            hasActiveFocusIsolation;

          // Skip dim background labels when an ego-network or search filter is active
          if (activeFocusNodeId && !egoNeighborIds.has(n.id)) continue;
          if (normalizedFilter && !filterMatches.has(n.id)) continue;

          // Only show minor satellite labels when zoomed in enough or density permits
          if (!isImportant && cam.zoom < 0.52 && density !== 'dense') continue;

          const fontSize = n.isSeed
            ? 13
            : n.id === selId || n.id === hoveredNodeIdRef.current
              ? 13
              : n.isHub
                ? 11.5
                : Math.max(10, Math.min(12.5, 9.5 + cam.zoom * 1.6));

          ctx.font =
            n.isSeed || n.isHub || n.id === selId || n.id === hoveredNodeIdRef.current
              ? `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`
              : `500 ${fontSize}px "DM Sans", sans-serif`;

          const tw = ctx.measureText(n.word).width;
          const baseRadius =
            (n.isSeed ? 10.5 : n.isHub ? 6.8 : 4.5) * sizeScale * zoomNodeFactor * p.scale;
          const lx = p.sx;
          const ly = p.sy - baseRadius - 7;

          const box = {
            x1: lx - tw / 2 - labelPadX,
            y1: ly - fontSize / 2 - labelPadY,
            x2: lx + tw / 2 + labelPadX,
            y2: ly + fontSize / 2 + labelPadY,
          };

          // Always allow selected/hovered node label; test overlap for all others
          let collides = false;
          if (n.id !== selId && n.id !== hoveredNodeIdRef.current) {
            for (let bIdx = 0; bIdx < placedBoxes.length; bIdx++) {
              const ob = placedBoxes[bIdx];
              if (
                box.x1 < ob.x2 &&
                box.x2 > ob.x1 &&
                box.y1 < ob.y2 &&
                box.y2 > ob.y1
              ) {
                collides = true;
                break;
              }
            }
          }
          if (collides) continue;

          placedBoxes.push(box);
          labelsDrawn++;

          const color = getCategoryColor(n.categoryIndex, dark);
          ctx.save();
          ctx.globalAlpha = Math.min(1, p.alpha);
          ctx.fillStyle = dark ? 'rgba(8, 11, 18, 0.80)' : 'rgba(248, 250, 252, 0.88)';
          ctx.fillRect(lx - tw / 2 - 3.5, ly - fontSize / 2 - 2, tw + 7, fontSize + 4);

          ctx.fillStyle =
            n.id === selId || n.id === hoveredNodeIdRef.current
              ? color.text
              : n.isSeed
                ? dark
                  ? '#FFFFFF'
                  : '#0F172A'
                : dark
                  ? '#E2E8F0'
                  : '#1E293B';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(n.word, lx, ly);
          ctx.restore();
        }

        // 5. Cartographic Cluster Titles (smoothly modulated by animated hull opacity)
        if (hullsOn && cam.zoom < 1.95) {
          const titleZoomAlpha = Math.max(0, Math.min(1, (1.95 - cam.zoom) / 0.65));
          for (const cat of curAtlas.categories) {
            const hAlpha = hullAlphaMap.get(cat.id) ?? 0;
            if (hAlpha < 0.18) continue;
            const hull = nextHullCache.get(cat.id);
            if (!hull || hull.length === 0) continue;

            // Anchor cluster title cleanly near the top-center of its hull
            let minY = Infinity;
            let sumX = 0;
            for (const pt of hull) {
              minY = Math.min(minY, pt.y);
              sumX += pt.x;
            }
            const cxWorld = sumX / hull.length;
            const sx = (cxWorld - cam.x) * cam.zoom + width / 2;
            const sy = (minY - cam.y) * cam.zoom + height / 2 - 12;

            if (sx < -120 || sx > width + 120 || sy < -30 || sy > height + 30) continue;

            const color = getCategoryColor(cat.colorIndex, dark);
            const isHoveredCat =
              hoveredCategoryIdRef.current === cat.id ||
              (hasActiveFocusIsolation && focusCats.has(cat.id));

            ctx.save();
            ctx.globalAlpha = titleZoomAlpha * Math.min(0.96, hAlpha * 1.15);
            ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
            const titleText = cat.name;
            const countText = ` · ${cat.wordCount}`;
            const w1 = ctx.measureText(titleText).width;
            ctx.font = '500 10.5px "JetBrains Mono", monospace';
            const w2 = ctx.measureText(countText).width;
            const totalW = w1 + w2;

            ctx.fillStyle = dark ? 'rgba(8, 11, 18, 0.88)' : 'rgba(255, 255, 255, 0.92)';
            ctx.strokeStyle = isHoveredCat ? color.primary : color.hullStroke;
            ctx.lineWidth = isHoveredCat ? 1.5 : 1;
            const rx = sx - totalW / 2 - 9;
            const ry = sy - 11;
            const rw = totalW + 18;
            const rh = 22;
            ctx.beginPath();
            ctx.roundRect(rx, ry, rw, rh, 6);
            ctx.fill();
            ctx.stroke();

            ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
            ctx.fillStyle = color.text;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(titleText, sx - totalW / 2, sy);

            ctx.font = '500 10.5px "JetBrains Mono", monospace';
            ctx.fillStyle = dark ? '#94A3B8' : '#64748B';
            ctx.fillText(countText, sx - totalW / 2 + w1, sy);
            ctx.restore();
          }
        }

        ctx.restore();

        // 6. Render compact interactive Minimap (reflects live animated node visibility!)
        const mini = minimapRef.current;
        if (mini && curAtlas.nodes.length > 0) {
          const mctx = mini.getContext('2d');
          if (mctx) {
            const mw = mini.width;
            const mh = mini.height;
            mctx.clearRect(0, 0, mw, mh);
            mctx.fillStyle = dark ? 'rgba(13, 18, 30, 0.92)' : 'rgba(255, 255, 255, 0.94)';
            mctx.fillRect(0, 0, mw, mh);

            let minX = Infinity,
              maxX = -Infinity,
              minY = Infinity,
              maxY = -Infinity;
            for (const n of curAtlas.nodes) {
              const st = animMap.get(n.id);
              if (!st) continue;
              minX = Math.min(minX, st.x);
              maxX = Math.max(maxX, st.x);
              minY = Math.min(minY, st.y);
              maxY = Math.max(maxY, st.y);
            }
            if (Number.isFinite(minX)) {
              const pad = 90;
              minX -= pad;
              maxX += pad;
              minY -= pad;
              maxY += pad;
              const bw = Math.max(1, maxX - minX);
              const bh = Math.max(1, maxY - minY);
              const mScale = Math.min((mw - 12) / bw, (mh - 12) / bh);
              const ox = (mw - bw * mScale) / 2 - minX * mScale;
              const oy = (mh - bh * mScale) / 2 - minY * mScale;

              for (const n of renderedNodes) {
                const st = animMap.get(n.id);
                if (!st || st.alpha < 0.04) continue;
                const col = getCategoryColor(n.categoryIndex, dark);
                mctx.globalAlpha = st.alpha;
                mctx.fillStyle = col.fill;
                const mx = st.x * mScale + ox;
                const my = st.y * mScale + oy;
                mctx.fillRect(
                  mx - 1,
                  my - 1,
                  n.isHub || n.isSeed ? 2.6 : 1.6,
                  n.isHub || n.isSeed ? 2.6 : 1.6
                );
              }
              mctx.globalAlpha = 1;

              // Viewport indicator rectangle
              const vpLeft = (cam.x - width / (2 * cam.zoom)) * mScale + ox;
              const vpTop = (cam.y - height / (2 * cam.zoom)) * mScale + oy;
              const vpW = (width / cam.zoom) * mScale;
              const vpH = (height / cam.zoom) * mScale;
              mctx.strokeStyle = dark ? '#38BDF8' : '#2563EB';
              mctx.lineWidth = 1.25;
              mctx.fillStyle = dark ? 'rgba(56, 189, 248, 0.12)' : 'rgba(37, 99, 235, 0.10)';
              mctx.fillRect(vpLeft, vpTop, vpW, vpH);
              mctx.strokeRect(vpLeft, vpTop, vpW, vpH);
            }
          }
        }

        animFrameId = requestAnimationFrame(render);
      };

      animFrameId = requestAnimationFrame(render);
      return () => cancelAnimationFrame(animFrameId);
    }, []);

    // Hit testing helpers (ignore smoothly hidden/isolated-out nodes)
    const findNodeAtScreen = useCallback(
      (sx: number, sy: number): SemanticNode | null => {
        if (!atlas) return null;
        const { width, height } = sizeRef.current;
        const cam = camRef.current;
        const animMap = nodeAnimRef.current;

        let best: SemanticNode | null = null;
        let bestDist = 16;
        for (const n of atlas.nodes) {
          const st = animMap.get(n.id);
          if (!st || st.alpha < 0.25) continue;
          const nx = (st.x - cam.x) * cam.zoom + width / 2;
          const ny = (st.y - cam.y) * cam.zoom + height / 2;
          const d = Math.hypot(sx - nx, sy - ny);
          if (d < bestDist) {
            bestDist = d;
            best = n;
          }
        }
        return best;
      },
      [atlas]
    );

    const findMathCandidateAtScreen = useCallback(
      (sx: number, sy: number): string | null => {
        if (!wordMathResult) return null;
        const { width, height } = sizeRef.current;
        const cam = camRef.current;
        for (const c of wordMathResult.candidates) {
          const cx = (c.x - cam.x) * cam.zoom + width / 2;
          const cy = (c.y - cam.y) * cam.zoom + height / 2;
          if (Math.hypot(sx - cx, sy - cy) <= 18) return c.word;
        }
        return null;
      },
      [wordMathResult]
    );

    const findCategoryAtWorld = useCallback((wx: number, wy: number): string | null => {
      for (const [catId, hull] of hullCacheRef.current.entries()) {
        if (pointInPolygon(wx, wy, hull)) return catId;
      }
      return null;
    }, []);

    // Pointer events (Pan, Zoom toward cursor, Click node / cluster)
    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0) return;
      isDraggingRef.current = true;
      didDragRef.current = false;
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        camX: targetCamRef.current.x,
        camY: targetCamRef.current.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (isDraggingRef.current) {
        const dx = e.clientX - dragStartRef.current.x;
        const dy = e.clientY - dragStartRef.current.y;
        if (Math.hypot(dx, dy) > 4) {
          didDragRef.current = true;
          setHoveredInfo(null);
        }
        const z = camRef.current.zoom;
        targetCamRef.current = {
          ...targetCamRef.current,
          x: dragStartRef.current.camX - dx / z,
          y: dragStartRef.current.camY - dy / z,
        };
        return;
      }

      if (viewMode === 'math' && wordMathResult) {
        const hitWord = findMathCandidateAtScreen(sx, sy);
        hoveredMathWordRef.current = hitWord;
        e.currentTarget.style.cursor = hitWord ? 'pointer' : 'grab';
        setHoveredInfo(null);
        return;
      }

      const hitNode = findNodeAtScreen(sx, sy);
      if (hitNode && atlas) {
        hoveredNodeIdRef.current = hitNode.id;
        hoveredCategoryIdRef.current = null;
        e.currentTarget.style.cursor = 'pointer';
        const cat = atlas.categories.find((c) => c.id === hitNode.categoryId);
        const col = getCategoryColor(hitNode.categoryIndex, isDark);
        setHoveredInfo({
          word: hitNode.word,
          categoryName: cat?.name || 'Concept',
          categoryColor: col.primary,
          definition: hitNode.definition,
          relevance: hitNode.relevance,
          screenX: sx,
          screenY: sy,
        });
      } else {
        hoveredNodeIdRef.current = null;
        setHoveredInfo(null);
        const worldPt = screenToWorld(sx, sy);
        const hitCat = findCategoryAtWorld(worldPt.x, worldPt.y);
        hoveredCategoryIdRef.current = hitCat;
        e.currentTarget.style.cursor = hitCat ? 'zoom-in' : 'grab';
      }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }

      if (didDragRef.current) return;

      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (viewMode === 'math' && wordMathResult) {
        const hitWord = findMathCandidateAtScreen(sx, sy);
        if (hitWord && onSelectMathCandidate) {
          onSelectMathCandidate(hitWord);
        }
        return;
      }

      const hitNode = findNodeAtScreen(sx, sy);
      if (hitNode) {
        onSelectNode(hitNode.id);
        return;
      }

      const worldPt = screenToWorld(sx, sy);
      const hitCat = findCategoryAtWorld(worldPt.x, worldPt.y);
      if (hitCat) {
        onSelectNode(null);
        onFocusCategory(hitCat);
        return;
      }

      // Clicked empty canvas space -> clear node selection or exit focus mode
      if (selectedNodeId) {
        onSelectNode(null);
      } else if (focusModeActive && focusedCategoryIds.size > 0) {
        onFocusCategory(null);
      }
    };

    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const { width, height } = sizeRef.current;

      const cur = targetCamRef.current;
      const zoomFactor = Math.exp(-e.deltaY * 0.0014);
      const nextZoom = Math.max(0.14, Math.min(5.5, cur.zoom * zoomFactor));

      // Keep world point under pointer anchored during zoom
      const worldBeforeX = (sx - width / 2) / cur.zoom + cur.x;
      const worldBeforeY = (sy - height / 2) / cur.zoom + cur.y;
      const nextX = worldBeforeX - (sx - width / 2) / nextZoom;
      const nextY = worldBeforeY - (sy - height / 2) / nextZoom;

      targetCamRef.current = { x: nextX, y: nextY, zoom: nextZoom };
    };

    const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const wp = screenToWorld(sx, sy);
      targetCamRef.current = {
        x: wp.x,
        y: wp.y,
        zoom: Math.min(5.0, targetCamRef.current.zoom * 1.65),
      };
    };

    const handleMinimapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!atlas || !minimapRef.current) return;
      const rect = minimapRef.current.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const mw = rect.width;
      const mh = rect.height;

      const animMap = nodeAnimRef.current;
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const n of atlas.nodes) {
        if (hiddenCategoryIds.has(n.categoryId)) continue;
        const st = animMap.get(n.id);
        if (!st) continue;
        minX = Math.min(minX, st.x);
        maxX = Math.max(maxX, st.x);
        minY = Math.min(minY, st.y);
        maxY = Math.max(maxY, st.y);
      }
      if (!Number.isFinite(minX)) return;
      minX -= 90;
      maxX += 90;
      minY -= 90;
      maxY += 90;
      const bw = Math.max(1, maxX - minX);
      const bh = Math.max(1, maxY - minY);
      const mScale = Math.min((mw - 12) / bw, (mh - 12) / bh);
      const ox = (mw - bw * mScale) / 2 - minX * mScale;
      const oy = (mh - bh * mScale) / 2 - minY * mScale;

      targetCamRef.current = {
        ...targetCamRef.current,
        x: (mx - ox) / mScale,
        y: (my - oy) / mScale,
      };
    };

    return (
      <div ref={containerRef} className="relative w-full h-full overflow-hidden select-none">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            hoveredNodeIdRef.current = null;
            hoveredCategoryIdRef.current = null;
            setHoveredInfo(null);
          }}
          onWheel={handleWheel}
          onDoubleClick={handleDoubleClick}
          className="block w-full h-full touch-none"
        />

        {/* Crisp Floating Hover Tooltip */}
        {hoveredInfo && (
          <div
            className="pointer-events-none absolute z-20 max-w-[260px] rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 px-3 py-2.5 shadow-lg backdrop-blur-sm transition-opacity duration-100"
            style={{
              left: Math.min(
                sizeRef.current.width - 275,
                Math.max(12, hoveredInfo.screenX + 16)
              ),
              top: Math.min(
                sizeRef.current.height - 115,
                Math.max(12, hoveredInfo.screenY - 12)
              ),
            }}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {hoveredInfo.word}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                {(hoveredInfo.relevance * 100).toFixed(0)}%
              </span>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span
                className="inline-block h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: hoveredInfo.categoryColor }}
              />
              <span className="truncate">{hoveredInfo.categoryName}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {hoveredInfo.definition}
            </p>
          </div>
        )}

        {/* Compact Interactive Minimap (Cluster & Graph modes) */}
        {atlas && atlas.nodes.length > 0 && viewMode !== 'math' && (
          <div className="hidden sm:block absolute bottom-4 left-4 z-10 overflow-hidden rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-[#0D121E]/90 shadow-sm">
            <canvas
              ref={minimapRef}
              width={156}
              height={104}
              onClick={handleMinimapClick}
              className="block cursor-crosshair"
              title="Click to jump viewport"
            />
          </div>
        )}
      </div>
    );
  }
);
