export interface Point2D {
  x: number;
  y: number;
}

/**
 * Computes the convex hull of a set of 2D points using Andrew's monotone chain algorithm.
 */
export function computeConvexHull(points: Point2D[]): Point2D[] {
  if (points.length <= 2) return points.slice();

  const sorted = points
    .slice()
    .sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));

  const cross = (o: Point2D, a: Point2D, b: Point2D) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Point2D[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point2D[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/**
 * Expands a convex hull polygon outward from its centroid by a uniform padding distance.
 */
export function expandHull(hull: Point2D[], padding: number): Point2D[] {
  if (hull.length === 0) return [];
  if (hull.length === 1) {
    // Generate an octagon around single point
    const pts: Point2D[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      pts.push({
        x: hull[0].x + Math.cos(a) * padding,
        y: hull[0].y + Math.sin(a) * padding,
      });
    }
    return pts;
  }
  if (hull.length === 2) {
    const midX = (hull[0].x + hull[1].x) / 2;
    const midY = (hull[0].y + hull[1].y) / 2;
    const dx = hull[1].x - hull[0].x;
    const dy = hull[1].y - hull[0].y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * padding;
    const ny = (dx / len) * padding;
    const tx = (dx / len) * padding;
    const ty = (dy / len) * padding;
    return [
      { x: hull[0].x - tx + nx, y: hull[0].y - ty + ny },
      { x: midX + nx * 1.1, y: midY + ny * 1.1 },
      { x: hull[1].x + tx + nx, y: hull[1].y + ty + ny },
      { x: hull[1].x + tx - nx, y: hull[1].y + ty - ny },
      { x: midX - nx * 1.1, y: midY - ny * 1.1 },
      { x: hull[0].x - tx - nx, y: hull[0].y - ty - ny },
    ];
  }

  let cx = 0;
  let cy = 0;
  for (const p of hull) {
    cx += p.x;
    cy += p.y;
  }
  cx /= hull.length;
  cy /= hull.length;

  return hull.map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return {
      x: p.x + (dx / len) * padding,
      y: p.y + (dy / len) * padding,
    };
  });
}

/**
 * Draws a smooth closed quadratic spline path through polygon vertices.
 */
export function traceSmoothClosedPath(ctx: CanvasRenderingContext2D, pts: Point2D[]) {
  if (pts.length < 3) return;
  const n = pts.length;
  const startMidX = (pts[n - 1].x + pts[0].x) / 2;
  const startMidY = (pts[n - 1].y + pts[0].y) / 2;
  ctx.beginPath();
  ctx.moveTo(startMidX, startMidY);
  for (let i = 0; i < n; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
  }
  ctx.closePath();
}

export function pointInPolygon(x: number, y: number, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
