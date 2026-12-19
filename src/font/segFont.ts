// The game's font (docs/FONT.md): an LCD-style font built from one catalogue of parts. Every character is a list of
// parts (font.json), so they all share the same pieces; change a part, or the style, and every character changes.
// The parts are segments on a small grid (pointed ends, like an LCD's), dots and triangles. They may cross each
// other, or overlap, in the catalogue: an LCD couldn't, but this can. Within a character, though, no two parts
// overlap: where they would, the character uses a variant (a part trimmed back at one end or both: overlap.ts).
//
// This file turns the data into shapes (polygons, in grid units), and draws text on a canvas: filled (the menus) or
// as outlines (in flight). The font lab (font-lab.html) edits font.json and makes the font file the HTML text uses.

export type Pt = [number, number];
/** A segment (its ends: `ta`, `tb` trim it back further at each end), a dot, or a triangle. */
export type Shape = { a: Pt; b: Pt; ta?: number; tb?: number } | { c: Pt } | { pts: Pt[] };
/** A variant: another part (a segment), trimmed back at its ends; it moves with the part it's made from. */
export type Variant = { of: string; ta?: number; tb?: number };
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

/** A part as a shape: a variant is the part it's made from, with its own trims. */
export function shapeOf(f: FontData, name: string): Shape | null {
  const p = f.parts[name];
  if (!p) return null;
  if (!('of' in p)) return p;
  const base = f.parts[p.of];
  if (!base || !('a' in base)) return null;
  return { a: base.a, b: base.b, ta: p.ta ?? 0, tb: p.tb ?? 0 };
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
    pts = [A, at(A, tip, hw), at(B, -tip, hw), B, at(B, -tip, -hw), at(A, tip, -hw)];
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
