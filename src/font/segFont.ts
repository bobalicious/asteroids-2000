// The game's font (docs/FONT.md): an LCD-style font built from one catalogue of parts. Every character is a list of
// parts (font.json), so they all share the same pieces; change a part, or the style, and every character changes.
// The parts are segments on a small grid (pointed ends, like an LCD's), dots and triangles. They may cross each
// other, or overlap, in the catalogue: an LCD couldn't, but this can. Within a character, though, no two parts
// overlap: where they would, the character uses a variant (a part trimmed back at one end or both: overlap.ts).
//
// This file turns the data into shapes (polygons, in grid units), and draws text on a canvas: filled (the menus) or
// as outlines (in flight). The font lab (font-lab.html) edits font.json and makes the font file the HTML text uses.

export type Pt = [number, number];
/**
 * A segment from `a` to `b`: `ta`, `tb` trim it back further at each end; `ca`, `cb` cut that end straight across at
 * this angle (degrees: 90 a vertical slice) instead of the usual point, leaving half the gap either side of the cut
 * (two parts cut at the same place meet with a gap between). A cut end at the top or bottom of the box is also held
 * to it, so the character keeps its height. Or a dot, or a triangle.
 */
export type Seg = { a: Pt; b: Pt; ta?: number; tb?: number; ca?: number; cb?: number };
export type Shape = Seg | { c: Pt } | { pts: Pt[] };
/**
 * A variant: another part (a segment), with trims added and cuts of its own; it moves with the part it's made from.
 * `auto`: made by the overlap fixer (overlap.ts), and remade by it; otherwise designed (kept as it is).
 */
export type Variant = { of: string; ta?: number; tb?: number; ca?: number; cb?: number; auto?: boolean };
export type Part = Shape | Variant;
export interface Style {
  /** Segment thickness (grid units). */
  thickness: number;
  /** Shortened by this at each end (grid units): the gap where segments meet. */
  gap: number;
  /** End shape: 0 square, 1 pointed (a point as long as half the thickness). */
  point: number;
  /** Italic lean: x moved right by this × the height above the baseline. */
  slant: number;
  /** Space between characters (grid units). */
  spacing: number;
  /** A dot's size, × the thickness. */
  dot: number;
}
export interface FontData {
  grid: { w: number; h: number };
  style: Style;
  parts: Record<string, Part>;
  glyphs: Record<string, string[]>;
}

/** A part as a shape: a variant is the part it's made from (itself perhaps a variant), with its trims and cuts. */
export function shapeOf(f: FontData, name: string, depth = 0): Shape | null {
  const p = f.parts[name];
  if (!p || depth > 8) return null;
  if (!('of' in p)) return p;
  const base = shapeOf(f, p.of, depth + 1);
  if (!base || !('a' in base)) return null;
  return { a: base.a, b: base.b, ta: (base.ta ?? 0) + (p.ta ?? 0), tb: (base.tb ?? 0) + (p.tb ?? 0), ca: p.ca ?? base.ca, cb: p.cb ?? base.cb };
}

/** Is it a variant the overlap fixer made (and remakes)? (Older ones are known by their names: base_0.4_0.) */
export const isAuto = (name: string, p: Part | undefined) => !!p && 'of' in p && (!!p.auto || /_[\d.]+_[\d.]+$/.test(name));

/** The part of `poly` on the side of a line where n·p ≥ c (a convex outline stays convex). */
function clip(poly: Pt[], nx: number, ny: number, c: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const P = poly[i];
    const Q = poly[(i + 1) % poly.length];
    const dp = P[0] * nx + P[1] * ny - c;
    const dq = Q[0] * nx + Q[1] * ny - c;
    if (dp >= 0) out.push(P);
    if (dp >= 0 !== dq >= 0) {
      const t = dp / (dp - dq);
      out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]);
    }
  }
  return out;
}

/** One part's outline (grid units, y down), with the style. */
export function partPoly(part: Shape, s: Style, h: number): Pt[] {
  let pts: Pt[];
  if ('a' in part) {
    const [ax, ay] = part.a;
    const [bx, by] = part.b;
    const L = Math.hypot(bx - ax, by - ay) || 1;
    const dx = (bx - ax) / L;
    const dy = (by - ay) / L;
    const nx = -dy;
    const ny = dx;
    const hw = s.thickness / 2;
    // (Trimmed at each end by the gap, and its own trims; never to nothing.)
    let ga = s.gap + (part.ta ?? 0);
    let gb = s.gap + (part.tb ?? 0);
    const room = L - 0.02;
    if (ga + gb > room) [ga, gb] = [(ga * room) / (ga + gb), (gb * room) / (ga + gb)];
    const len = L - ga - gb;
    const tip = Math.min(hw * s.point, len / 2);
    const A: Pt = [ax + dx * ga, ay + dy * ga];
    const B: Pt = [bx - dx * gb, by - dy * gb];
    const at = (p: Pt, along: number, side: number): Pt => [p[0] + dx * along + nx * side, p[1] + dy * along + ny * side];
    if (part.ca === undefined && part.cb === undefined) pts = [A, at(A, tip, hw), at(B, -tip, hw), B, at(B, -tip, -hw), at(A, tip, -hw)];
    else {
      // A cut end: the bar run on past the end, then cut off straight at its angle (half the gap short of the line
      // through the end), and held to the top or bottom of the box if it's there.
      const far = s.thickness * 4;
      const endA: Pt[] = part.ca !== undefined ? [at([ax, ay], -far, -hw), at([ax, ay], -far, hw)] : [at(A, tip, -hw), A, at(A, tip, hw)];
      const endB: Pt[] = part.cb !== undefined ? [at([bx, by], far, hw), at([bx, by], far, -hw)] : [at(B, -tip, hw), B, at(B, -tip, -hw)];
      pts = [...endA, ...endB];
      const mid: Pt = [(ax + bx) / 2, (ay + by) / 2];
      for (const [deg, P, trim] of [[part.ca, [ax, ay], part.ta ?? 0], [part.cb, [bx, by], -(part.tb ?? 0)]] as [number | undefined, Pt, number][]) {
        if (deg === undefined) continue;
        const Q: Pt = [P[0] + dx * trim, P[1] + dy * trim];
        let mx = -Math.sin((deg * Math.PI) / 180);
        let my = Math.cos((deg * Math.PI) / 180);
        if ((mid[0] - Q[0]) * mx + (mid[1] - Q[1]) * my < 0) [mx, my] = [-mx, -my];
        pts = clip(pts, mx, my, Q[0] * mx + Q[1] * my + s.gap / 2);
        if (P[1] <= 0.001) pts = clip(pts, 0, 1, 0);
        if (P[1] >= h - 0.001) pts = clip(pts, 0, -1, -h);
      }
    }
  } else if ('c' in part) {
    const r = (s.thickness * s.dot) / 2;
    const [x, y] = part.c;
    pts = [
      [x - r, y - r],
      [x + r, y - r],
      [x + r, y + r],
      [x - r, y + r],
    ];
  } else pts = part.pts.map((p) => [p[0], p[1]] as Pt);
  // All one way round (so filled, overlapping parts join up rather than cancel out).
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area += x1 * y2 - x2 * y1;
  }
  if (area < 0) pts.reverse();
  return pts.map(([x, y]) => [x + (h - y) * s.slant, y]);
}

/** The font has it (lower case is drawn as capitals). Icons it doesn't have (▶ ✓ ★...) keep their own look. */
export const has = (f: FontData, ch: string) => ch in f.glyphs || ch.toUpperCase() in f.glyphs;

/** A character's outlines (grid units, y down from the top of a capital); none if the font hasn't got it. */
export function glyphPolys(f: FontData, ch: string): Pt[][] {
  const names = f.glyphs[ch] ?? f.glyphs[ch.toUpperCase()] ?? [];
  return names.map((n) => shapeOf(f, n)).filter((p): p is Shape => !!p).map((p) => partPoly(p, f.style, f.grid.h));
}

/** Characters the font hasn't got are drawn in this (the game's old font), at the same size. */
export const FALLBACK = '"Courier New", monospace';

/** The distance from one character to the next (grid units). */
export const advance = (f: FontData) => f.grid.w + f.style.spacing;

/** How wide `text` is at `size` (px: the height of a capital). */
export function measure(f: FontData, text: string, size: number): number {
  const n = [...text].length;
  return n ? ((n * advance(f) - f.style.spacing) * size) / f.grid.h : 0;
}

export interface DrawOpts {
  /** Filled (menus), or the outlines (in flight). */
  mode: 'fill' | 'outline';
  color: string;
  align?: CanvasTextAlign;
  /** Glow (canvas shadow blur, px). */
  glow?: number;
  /** Outline width (px). */
  lineWidth?: number;
}

/** `text` with its top-left (or top-centre/right, by align) at x, y; `size` is a capital's height (px). */
export function drawText(ctx: CanvasRenderingContext2D, f: FontData, text: string, x: number, y: number, size: number, o: DrawOpts): void {
  const k = size / f.grid.h;
  const w = measure(f, text, size);
  let x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' || o.align === 'end' ? x - w : x;
  ctx.save();
  ctx.lineJoin = 'round';
  if (o.glow) {
    ctx.shadowColor = o.color;
    ctx.shadowBlur = o.glow;
  }
  ctx.beginPath();
  const others: [string, number][] = [];
  for (const ch of text) {
    if (!has(f, ch)) others.push([ch, x0]);
    for (const poly of glyphPolys(f, ch)) {
      poly.forEach(([px, py], i) => (i ? ctx.lineTo(x0 + px * k, y + py * k) : ctx.moveTo(x0 + px * k, y + py * k)));
      ctx.closePath();
    }
    x0 += advance(f) * k;
  }
  if (o.mode === 'fill') {
    ctx.fillStyle = o.color;
    ctx.fill('nonzero');
  } else {
    ctx.strokeStyle = o.color;
    ctx.lineWidth = o.lineWidth ?? 1;
    ctx.stroke();
  }
  // (Icons: in the old font, centred in the character's place.)
  if (others.length) {
    ctx.fillStyle = o.color;
    ctx.font = `bold ${Math.round(size * 1.35)}px ${FALLBACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (const [ch, cx] of others) ctx.fillText(ch, cx + (f.grid.w * k) / 2, y + size);
  }
  ctx.restore();
}
