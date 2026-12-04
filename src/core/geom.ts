import { type V, cross, dot, norm, scale, sub, add } from './vec';

/** Convex hull (monotone chain). */
export function convexHull(points: V[]): V[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const lower: V[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(sub(lower[lower.length - 1], lower[lower.length - 2]), sub(p, lower[lower.length - 2])) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: V[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(sub(upper[upper.length - 1], upper[upper.length - 2]), sub(p, upper[upper.length - 2])) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

export function polygonArea(poly: V[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) a += cross(poly[i], poly[(i + 1) % poly.length]);
  return Math.abs(a) / 2;
}

function centroid(poly: V[]): V {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / poly.length, y: y / poly.length };
}

function project(poly: V[], axis: V): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const p of poly) {
    const d = dot(p, axis);
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return [min, max];
}

export function insideConvex(poly: V[], p: V): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const c = cross(sub(b, a), sub(p, a));
    if (c !== 0) {
      const s = Math.sign(c);
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
  }
  return true;
}

export interface Contact {
  /** Unit normal pointing from A towards B. */
  normal: V;
  depth: number;
  point: V;
}

/** Separating Axis Test between two convex polygons in the same frame. */
export function satCollide(A: V[], B: V[]): Contact | null {
  let minDepth = Infinity;
  let best: V | null = null;
  for (const poly of [A, B]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const axis = norm({ x: q.y - p.y, y: -(q.x - p.x) });
      const [minA, maxA] = project(A, axis);
      const [minB, maxB] = project(B, axis);
      const overlap = Math.min(maxA - minB, maxB - minA);
      if (overlap <= 0) return null;
      if (overlap < minDepth) {
        minDepth = overlap;
        best = axis;
      }
    }
  }
  if (!best) return null;
  const ca = centroid(A);
  const cb = centroid(B);
  if (dot(sub(cb, ca), best) < 0) best = scale(best, -1);

  // Contact point: average of the vertices that are inside the other shape.
  let sum = { x: 0, y: 0 };
  let n = 0;
  for (const v of B) if (insideConvex(A, v)) (sum = add(sum, v)), n++;
  for (const v of A) if (insideConvex(B, v)) (sum = add(sum, v)), n++;
  const point = n > 0 ? scale(sum, 1 / n) : scale(add(ca, cb), 0.5);
  return { normal: best, depth: minDepth, point };
}
