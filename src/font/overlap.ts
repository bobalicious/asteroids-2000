// Within a character, no two parts overlap (docs/FONT.md; from you, 2026-12-19). The catalogue may have parts that
// overlap each other (a full-width bar and its two halves, say); a character can't use two that do. Where it would,
// it uses a variant instead: the part trimmed back at the end where they meet ("dul_0_0.6": dul, trimmed 0.6 at its
// second end). Variants are worked out for the style as it is: change the style (thicker, less gap) and some may
// overlap again; FIX OVERLAPS in the font lab works them out again.

import { isAuto, partPoly, shapeOf, type FontData, type Pt, type Shape } from './segFont';

/** Parts closer than this (grid units) count as overlapping: there's always a visible gap between them. */
const CLEAR = 0.06;
/** Trims go in steps of this. */
const STEP = 0.1;
/** The frame (the bars and uprights): trimmed only if nothing else will do (×3 the cost). */
const FRAME = new Set(['t', 'b', 'tl', 'tr', 'bl', 'br', 'ul', 'ur', 'll', 'lr', 'ml', 'mr', 'm', 'mq', 'cu', 'cl', 'ilu', 'ill', 'iru', 'irl']);

/** How far apart two convex outlines are (negative: overlapping). */
function separation(A: Pt[], B: Pt[]): number {
  let best = -Infinity;
  for (const P of [A, B])
    for (let i = 0; i < P.length; i++) {
      const [x1, y1] = P[i];
      const [x2, y2] = P[(i + 1) % P.length];
      const L = Math.hypot(x2 - x1, y2 - y1);
      if (L < 1e-9) continue;
      const nx = -(y2 - y1) / L;
      const ny = (x2 - x1) / L;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const [x, y] of A) {
        const d = x * nx + y * ny;
        a0 = Math.min(a0, d);
        a1 = Math.max(a1, d);
      }
      for (const [x, y] of B) {
        const d = x * nx + y * ny;
        b0 = Math.min(b0, d);
        b1 = Math.max(b1, d);
      }
      best = Math.max(best, b0 - a1, a0 - b1);
    }
  return best;
}

const poly = (f: FontData, s: Shape) => partPoly(s, f.style, f.grid.h);

/** How far a point is from a convex outline (0 inside it). */
function distTo(p: Pt, P: Pt[]): number {
  let inside = true;
  let best = Infinity;
  for (let i = 0; i < P.length; i++) {
    const [x1, y1] = P[i];
    const [x2, y2] = P[(i + 1) % P.length];
    const ex = x2 - x1;
    const ey = y2 - y1;
    const L2 = ex * ex + ey * ey || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - x1) * ex + (p[1] - y1) * ey) / L2));
    best = Math.min(best, Math.hypot(p[0] - (x1 + ex * t), p[1] - (y1 + ey * t)));
    if (ex * (p[1] - y1) - ey * (p[0] - x1) < 0) inside = false;
  }
  return inside ? 0 : best;
}

/** The pairs of parts in a list that overlap (indices). */
export function overlapsIn(f: FontData, names: string[]): [number, number][] {
  const polys = names.map((n) => shapeOf(f, n)).map((s) => (s ? poly(f, s) : null));
  const out: [number, number][] = [];
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) {
      const a = polys[i];
      const b = polys[j];
      if (a && b && separation(a, b) < CLEAR) out.push([i, j]);
    }
  return out;
}

/** What to trim: the part a fixer's variant was made from (and its trims), or the part itself (no trims). */
function baseOf(f: FontData, name: string): { base: string; ta: number; tb: number } | null {
  const p = f.parts[name];
  if (!p) return null;
  if (isAuto(name, p) && 'of' in p) return { base: p.of, ta: p.ta ?? 0, tb: p.tb ?? 0 };
  const s = shapeOf(f, name);
  return s && 'a' in s ? { base: name, ta: 0, tb: 0 } : null; // (dots and triangles aren't trimmed)
}

/** The fixer's variant of `base` with these trims (made if it's new); the base itself if there are none. */
function variant(f: FontData, base: string, ta: number, tb: number): string {
  const r = (v: number) => Math.round(v * 100) / 100;
  ta = r(ta);
  tb = r(tb);
  if (!ta && !tb) return base;
  const name = `${base}_${ta}_${tb}`;
  f.parts[name] ??= { of: base, ...(ta ? { ta } : {}), ...(tb ? { tb } : {}), auto: true };
  return name;
}

/**
 * Make `ch` free of overlaps: while two of its parts overlap, part them: a bar split where an upright's end lands on
 * it (the pieces' angled ends meeting it, as an LCD's do); otherwise the end (or ends) where they meet trimmed back,
 * choosing the least trimming (the frame last), and two parts that meet alike trimmed evenly. Returns what it
 * couldn't fix.
 */
export function fixGlyph(f: FontData, ch: string): string[] {
  const names = f.glyphs[ch];
  if (!names) return [];
  for (let guard = 0; guard < 40; guard++) {
    const pairs = overlapsIn(f, names);
    if (!pairs.length) return [];
    let fixed = false;
    for (const [i, j] of pairs) {
      const opts = trims(f, names[i], names[j]);
      if (!opts) continue;
      // (j after i, so splitting j into two doesn't move i.)
      if (opts.j) names.splice(j, 1, ...[opts.j].flat());
      if (opts.i) names.splice(i, 1, ...[opts.i].flat());
      fixed = true;
      break;
    }
    if (!fixed) return pairs.map(([i, j]) => `${names[i]} + ${names[j]}`);
  }
  return overlapsIn(f, names).map(([i, j]) => `${names[i]} + ${names[j]}`);
}

type Seg = { a: Pt; b: Pt; ta?: number; tb?: number; ca?: number; cb?: number };

/** The cheapest way to part two overlapping parts: new names for either or both (two, for a split bar; null: no way). */
function trims(f: FontData, ni: string, nj: string): { i?: string | string[]; j?: string | string[] } | null {
  const bi = baseOf(f, ni);
  const bj = baseOf(f, nj);
  const seg = (b: { base: string }) => shapeOf(f, b.base) as Seg;
  const shape = (b: { base: string; ta: number; tb: number }, da: number, db: number): Shape => {
    const s = seg(b);
    return { ...s, ta: (s.ta ?? 0) + b.ta + da, tb: (s.tb ?? 0) + b.tb + db };
  };
  const len = (b: { base: string }) => {
    const s = seg(b);
    return Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
  };
  const cost = (n: string) => (FRAME.has(baseOf(f, n)?.base ?? '') ? 3 : 1);

  // A bar (horizontal) with an upright's end landing on it, away from the bar's ends: the bar split there into two
  // pieces, their angled ends meeting the upright's (from you, 2026-12-19: rather than the upright stopping short).
  for (const [bar, up, which] of [[bj, ni, 'j'], [bi, nj, 'i']] as const) {
    if (!bar) continue;
    const s = seg(bar);
    const u = shapeOf(f, up);
    if (!u || !('a' in u) || Math.abs(s.a[1] - s.b[1]) > 0.01) continue;
    const L = len(bar);
    const t0 = (s.ta ?? 0) + bar.ta;
    const t1 = (s.tb ?? 0) + bar.tb;
    for (const E of [u.a, u.b]) {
      if (Math.abs(E[1] - s.a[1]) > 0.05) continue;
      const at = Math.abs(E[0] - s.a[0]);
      if (at < t0 + 0.5 || at > L - t1 - 0.5) continue;
      const one = variant(f, bar.base, bar.ta, bar.tb + (L - at));
      const two = variant(f, bar.base, bar.ta + at, bar.tb);
      const them = poly(f, u);
      if (separation(poly(f, shapeOf(f, one)!), them) >= CLEAR && separation(poly(f, shapeOf(f, two)!), them) >= CLEAR) {
        return { [which]: [one, two] };
      }
    }
  }

  type Opt = { cost: number; i?: string; j?: string; even: boolean };
  const opts: Opt[] = [];
  const ends = ['a', 'b'] as const;
  // One part trimmed at one end.
  for (const [b, other, which, n] of [[bi, nj, 'i', ni], [bj, ni, 'j', nj]] as const) {
    if (!b) continue;
    const theirs = poly(f, shapeOf(f, other)!);
    for (const e of ends) {
      for (let t = STEP; t < len(b) / 2; t += STEP) {
        const mine = poly(f, shape(b, e === 'a' ? t : 0, e === 'b' ? t : 0));
        if (separation(mine, theirs) >= CLEAR) {
          const name = variant(f, b.base, b.ta + (e === 'a' ? t : 0), b.tb + (e === 'b' ? t : 0));
          opts.push({ cost: t * cost(n), [which]: name, even: false });
          break;
        }
      }
    }
  }
  // Both trimmed evenly, at the ends that meet.
  if (bi && bj)
    for (const ei of ends)
      for (const ej of ends)
        for (let t = STEP; t < Math.min(len(bi), len(bj)) / 2; t += STEP) {
          const a = poly(f, shape(bi, ei === 'a' ? t : 0, ei === 'b' ? t : 0));
          const b = poly(f, shape(bj, ej === 'a' ? t : 0, ej === 'b' ? t : 0));
          if (separation(a, b) >= CLEAR) {
            // (Only the ends where they meet: an end that's nowhere near the other part isn't where to trim.)
            const near = f.style.thickness;
            if (distTo(seg(bi)[ei], poly(f, shapeOf(f, nj)!)) > near || distTo(seg(bj)[ej], poly(f, shapeOf(f, ni)!)) > near) break;
            opts.push({
              cost: t * (cost(ni) + cost(nj)),
              i: variant(f, bi.base, bi.ta + (ei === 'a' ? t : 0), bi.tb + (ei === 'b' ? t : 0)),
              j: variant(f, bj.base, bj.ta + (ej === 'a' ? t : 0), bj.tb + (ej === 'b' ? t : 0)),
              even: true,
            });
            break;
          }
        }
  if (!opts.length) return null;
  // The cheapest; two alike parts trimmed evenly rather than one a lot (an A's legs), if it costs no more than twice as much.
  const best = Math.min(...opts.map((o) => o.cost));
  const even = opts.filter((o) => o.even && cost(ni) === cost(nj) && o.cost <= best * 2).sort((a, b) => a.cost - b.cost)[0];
  const pick = even ?? opts.sort((a, b) => a.cost - b.cost)[0];
  return { i: pick.i, j: pick.j };
}

/** The fixer's variants no character uses any more: gone. (Designed variants stay.) */
export function tidyVariants(f: FontData): void {
  const used = new Set(Object.values(f.glyphs).flat());
  for (const [n, p] of Object.entries(f.parts)) if (isAuto(n, p) && !used.has(n)) delete f.parts[n];
}

/** Every character made free of overlaps (the fixer's variants worked out afresh). Returns what couldn't be fixed. */
export function fixAll(f: FontData): Record<string, string[]> {
  // (Back to the parts the fixer's variants were made from, so they're worked out for the style as it is now; a bar
  // that was split is one bar again.)
  for (const [ch, list] of Object.entries(f.glyphs)) {
    const back = list.map((n) => {
      const p = f.parts[n];
      return isAuto(n, p) && p && 'of' in p ? p.of : n;
    });
    f.glyphs[ch] = [...new Set(back)];
  }
  tidyVariants(f);
  const bad: Record<string, string[]> = {};
  for (const ch of Object.keys(f.glyphs)) {
    const left = fixGlyph(f, ch);
    if (left.length) bad[ch] = left;
  }
  tidyVariants(f);
  return bad;
}
