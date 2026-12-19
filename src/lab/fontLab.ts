// The font lab (dev only: /font-lab.html; docs/FONT.md). Every character is made from one catalogue of parts
// (src/font/font.json): click parts on and off for a character; move the parts themselves (EDIT PARTS), which changes
// every character that uses them; and set the style (thickness, gaps, pointed ends, slant...) for all of them.
// SAVE writes font.json and makes the font file (public/fonts/delta-v.otf) from it.

import initial from '../font/font.json';
import { isAuto, partPoly, shapeOf, drawText, type FontData, type Part, type Pt, type Style } from '../font/segFont';
import { fixAll, fixGlyph, overlapsIn, tidyVariants } from '../font/overlap';
import { makeOtf } from '../font/otf';

let font: FontData = structuredClone(initial) as unknown as FontData;
let ch = 'A';
let mode: 'fill' | 'outline' = 'outline';
let partsMode = false;
/** Parts mode: the part picked (to move or delete), and what's being dragged. */
let picked: string | null = null;
let drag: { name: string; key: 'a' | 'b' | 'c' | number } | null = null;
/** Making a new segment: its first point, once clicked. */
let making: 'seg' | 'dot' | null = null;
let first: Pt | null = null;
/** Under the mouse: the parts there (lit ones first, then smallest), and which of them is meant (Tab to cycle). */
let under: string[] = [];
let underI = 0;
let mouse: Pt | null = null;
let dirty = false;
const history: string[] = [];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const editor = $<HTMLCanvasElement>('editor');
const CYAN = '#39f6ff';
const PINK = '#ff6ad5';
const GOLD = '#ffd25a';

/** Before every change: for UNDO. */
function change(): void {
  history.push(JSON.stringify(font));
  if (history.length > 200) history.shift();
  dirty = true;
  status();
}

function status(text?: string): void {
  const s = $('status');
  s.textContent = text ?? (dirty ? 'UNSAVED CHANGES' : 'SAVED');
  s.classList.toggle('dirty', dirty && !text);
}

// ---------- the editor: one character, big ----------

/** The editor's frame: px per grid unit, and where the grid's (0, 0) is. */
function frame(): { k: number; ox: number; oy: number } {
  const w = editor.clientWidth;
  const h = editor.clientHeight;
  const { w: gw, h: gh } = font.grid;
  const k = Math.min(w / (gw + 4), h / (gh + 5));
  return { k, ox: (w - gw * k) / 2, oy: (h - gh * k) / 2 - k * 0.5 };
}
const toGrid = (e: MouseEvent): Pt => {
  const r = editor.getBoundingClientRect();
  const { k, ox, oy } = frame();
  return [(e.clientX - r.left - ox) / k, (e.clientY - r.top - oy) / k];
};
const snap = (p: Pt, fine: boolean): Pt => {
  const s = fine ? 0.05 : 0.25;
  return [Math.round(p[0] / s) * s, Math.round(p[1] / s) * s];
};

function inside(p: Pt, poly: Pt[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const area = (poly: Pt[]) => Math.abs(poly.reduce((s, [x1, y1], i) => s + x1 * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * y1, 0) / 2);

/** Parts shown in the editor: the catalogue's own, and the variants this character uses (not every variant). */
function shownParts(): string[] {
  const lit = new Set(font.glyphs[ch] ?? []);
  return Object.entries(font.parts)
    .filter(([n, p]) => !isAuto(n, p) || (!partsMode && lit.has(n)))
    .map(([n]) => n);
}

/** The parts at `p` (grid units): this character's first, then the smallest (a little fattened, so thin ones can be hit). */
function partsAt(p: Pt): string[] {
  const lit = new Set(font.glyphs[ch] ?? []);
  const fat: Style = { ...font.style, thickness: Math.max(font.style.thickness, 0.8), gap: 0, slant: font.style.slant };
  const hits = shownParts()
    .map((n) => ({ n, poly: partPoly(shapeOf(font, n)!, fat, font.grid.h) }))
    .filter((x) => inside(p, x.poly));
  hits.sort((a, b) => Number(lit.has(b.n)) - Number(lit.has(a.n)) || area(a.poly) - area(b.poly));
  return hits.map((x) => x.n);
}

/** A part's handles: its ends (a segment), its middle (a dot), its corners (a triangle). */
function handles(part: Part): { key: 'a' | 'b' | 'c' | number; p: Pt }[] {
  if ('of' in part) return []; // (a variant moves with the part it's made from)
  if ('a' in part) return [{ key: 'a', p: part.a }, { key: 'b', p: part.b }];
  if ('c' in part) return [{ key: 'c', p: part.c }];
  return part.pts.map((p, i) => ({ key: i, p }));
}

function drawEditor(): void {
  const dpr = devicePixelRatio || 1;
  const w = editor.clientWidth;
  const h = editor.clientHeight;
  editor.width = w * dpr;
  editor.height = h * dpr;
  const c = editor.getContext('2d')!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = '#000';
  c.fillRect(0, 0, w, h);
  const { k, ox, oy } = frame();
  const X = (p: Pt): [number, number] => [ox + p[0] * k, oy + p[1] * k];
  // The grid: every unit, the box a capital fills brighter.
  for (let x = -1; x <= font.grid.w + 1; x++)
    for (let y = -1; y <= font.grid.h + 3; y++) {
      const [px, py] = X([x, y]);
      c.fillStyle = x >= 0 && x <= font.grid.w && y >= 0 && y <= font.grid.h ? '#2a4466' : '#122033';
      c.fillRect(px - 1, py - 1, 2, 2);
    }
  c.strokeStyle = '#1c3456';
  c.setLineDash([4, 4]);
  c.strokeRect(...X([0, 0]), font.grid.w * k, font.grid.h * k);
  c.setLineDash([]);
  const lit = new Set(font.glyphs[ch] ?? []);
  const hover = under[underI % Math.max(1, under.length)];
  const path = (poly: Pt[]) => {
    c.beginPath();
    poly.forEach((p, i) => (i ? c.lineTo(...X(p)) : c.moveTo(...X(p))));
    c.closePath();
  };
  // Every part: the ones off faint (like an LCD's unlit segments), this character's lit; any that overlap, red.
  const list = font.glyphs[ch] ?? [];
  const clash = new Set(overlapsIn(font, list).flatMap(([i, j]) => [list[i], list[j]]));
  for (const n of shownParts()) {
    const poly = partPoly(shapeOf(font, n)!, font.style, font.grid.h);
    const on = lit.has(n);
    const sel = n === picked || n === hover;
    path(poly);
    c.save();
    if (on) {
      c.shadowColor = CYAN;
      c.shadowBlur = 10;
      if (mode === 'fill') {
        c.fillStyle = CYAN;
        c.fill();
      } else {
        c.strokeStyle = CYAN;
        c.lineWidth = 1.6;
        c.stroke();
      }
    } else {
      c.strokeStyle = partsMode ? '#3a5578' : '#1a2b44';
      c.lineWidth = 1;
      c.stroke();
    }
    if (clash.has(n)) {
      c.shadowBlur = 0;
      c.strokeStyle = '#ff4040';
      c.lineWidth = 2.5;
      c.stroke();
    }
    if (sel) {
      c.shadowBlur = 0;
      c.strokeStyle = n === picked ? GOLD : PINK;
      c.lineWidth = 2;
      c.stroke();
    }
    c.restore();
  }
  // Parts mode: the picked part's handles.
  if (partsMode && picked && font.parts[picked])
    for (const hd of handles(font.parts[picked])) {
      const [px, py] = X(hd.p);
      c.fillStyle = GOLD;
      c.fillRect(px - 4, py - 4, 8, 8);
    }
  if (making && first) {
    const [px, py] = X(first);
    c.fillStyle = PINK;
    c.fillRect(px - 4, py - 4, 8, 8);
    if (mouse) {
      c.strokeStyle = PINK;
      c.beginPath();
      c.moveTo(px, py);
      c.lineTo(...X(snap(mouse, false)));
      c.stroke();
    }
  }
  c.fillStyle = '#6f86a3';
  c.font = '12px "Courier New", monospace';
  c.fillText(hover ? `${hover}${under.length > 1 ? `  (${(underI % under.length) + 1}/${under.length}: TAB FOR THE NEXT)` : ''}` : '', 10, h - 10);
}

editor.addEventListener('mousemove', (e) => {
  const p = toGrid(e);
  mouse = p;
  if (drag) {
    const part = font.parts[drag.name];
    const q = snap(p, e.shiftKey);
    if (drag.key === 'a' || drag.key === 'b') (part as { a: Pt; b: Pt })[drag.key] = q;
    else if (drag.key === 'c') (part as { c: Pt }).c = q;
    else (part as { pts: Pt[] }).pts[drag.key] = q;
    redraw();
    return;
  }
  const now = partsAt(p);
  if (now.join() !== under.join()) {
    under = now;
    underI = 0;
  }
  drawEditor();
});
editor.addEventListener('mouseleave', () => {
  under = [];
  mouse = null;
  drawEditor();
});
editor.addEventListener('mousedown', (e) => {
  const p = toGrid(e);
  if (making) {
    const q = snap(p, e.shiftKey);
    if (making === 'dot' || first) {
      const name = prompt('A NAME FOR THE NEW PART (SHORT, LIKE "eu" OR "dot2"):')?.trim();
      if (name && !font.parts[name]) {
        change();
        font.parts[name] = making === 'dot' ? { c: q } : { a: first!, b: q };
        picked = name;
      }
      making = null;
      first = null;
      redraw();
    } else first = q;
    return;
  }
  if (partsMode) {
    // A handle of the picked part: drag it. Otherwise pick the part under the mouse.
    const { k } = frame();
    if (picked && font.parts[picked]) {
      const hd = handles(font.parts[picked]).find((hd) => Math.hypot(hd.p[0] - p[0], hd.p[1] - p[1]) < 8 / k);
      if (hd) {
        change();
        drag = { name: picked, key: hd.key };
        return;
      }
    }
    picked = under[underI % Math.max(1, under.length)] ?? null;
    redraw();
    return;
  }
  // Toggle the part under the mouse in this character.
  const n = under[underI % Math.max(1, under.length)];
  if (!n) return;
  toggle(n);
});
addEventListener('mouseup', () => {
  if (drag) {
    drag = null;
    refit();
  }
});

/**
 * A part on or off in this character. Switched on, anything it overlaps is parted (overlap.ts: trimmed back where
 * they meet), so a character never has two parts that overlap.
 */
function toggle(n: string): void {
  change();
  const list = (font.glyphs[ch] ??= []);
  const i = list.indexOf(n);
  if (i >= 0) list.splice(i, 1);
  else {
    list.push(n);
    const left = fixGlyph(font, ch);
    if (left.length) status(`STILL OVERLAPPING: ${left.join(', ')}`);
  }
  tidyVariants(font);
  redraw();
}

/** After moving a part or changing the style: every character's overlaps worked out again. */
function refit(): void {
  const bad = fixAll(font);
  redraw();
  const n = Object.keys(bad).length;
  if (n) status(`STILL OVERLAPPING IN ${Object.keys(bad).join(' ')}`);
}
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'TEXTAREA' || (e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'Tab' && under.length > 1) {
    e.preventDefault();
    underI++;
    drawEditor();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
    e.preventDefault();
    undo();
  }
  if (e.key === 'Escape') {
    making = null;
    first = null;
    drawEditor();
  }
});

// ---------- the chips: every part, lit if this character has it ----------

function drawChips(): void {
  const el = $('chips');
  el.innerHTML = '';
  const lit = new Set(font.glyphs[ch] ?? []);
  for (const n of shownParts()) {
    const b = document.createElement('span');
    b.className = `chip${lit.has(n) ? ' lit' : ''}${n === picked ? ' sel' : ''}`;
    b.textContent = n;
    b.title = partsMode ? 'pick this part' : 'on / off in this character';
    b.onclick = () => {
      if (partsMode) {
        picked = n;
        redraw();
      } else toggle(n);
    };
    b.onmouseenter = () => {
      under = [n];
      underI = 0;
      drawEditor();
    };
    el.appendChild(b);
  }
  $('partTools').hidden = !partsMode;
  // The picked segment's ends: its trims and cuts.
  const pp = picked ? font.parts[picked] : undefined;
  const isSeg = !!pp && ('a' in pp || ('of' in pp && !isAuto(picked!, pp)));
  $('joinTools').hidden = !partsMode || !isSeg;
  if (isSeg)
    for (const k of ['ta', 'tb', 'ca', 'cb'] as const) {
      const v = (pp as Record<string, unknown>)[k];
      const input = $<HTMLInputElement>(k);
      if (document.activeElement !== input) input.value = v === undefined ? '' : String(v);
    }
  const users = picked ? Object.entries(font.glyphs).filter(([, l]) => l.includes(picked!)).map(([c]) => c) : [];
  $('usedBy').textContent = picked ? `${picked}: USED BY ${users.length ? users.join(' ') : 'NOTHING'}` : 'CLICK A PART TO PICK IT; DRAG ITS HANDLES (SHIFT: FINE)';
  $('editTitle').textContent = partsMode ? 'PARTS (MOVING ONE CHANGES EVERY CHARACTER THAT USES IT)' : `CHARACTER "${ch}"`;
  $('hint').textContent = partsMode
    ? 'Pick a part, drag its gold handles (snaps to quarters; Shift for finer). NEW SEGMENT: click its two ends.'
    : 'Click a part to switch it on or off in this character (Tab picks between parts on top of each other).';
}

// ---------- the style sliders ----------

const SLIDERS: [keyof Style, string, number, number, number][] = [
  ['thickness', 'THICKNESS', 0.2, 2.5, 0.05],
  ['gap', 'GAP AT THE ENDS', 0, 1, 0.01],
  ['point', 'POINTED ENDS', 0, 1, 0.05],
  ['slant', 'SLANT', -0.3, 0.3, 0.01],
  ['spacing', 'SPACING', 0, 5, 0.1],
  ['dot', 'DOT SIZE', 0.5, 3, 0.05],
];
function buildSliders(): void {
  const el = $('sliders');
  el.innerHTML = '';
  for (const [key, label, lo, hi, step] of SLIDERS) {
    const row = document.createElement('label');
    row.className = 'slider';
    row.innerHTML = `<span>${label}</span><input type="range" min="${lo}" max="${hi}" step="${step}" value="${font.style[key]}" /><span>${font.style[key]}</span>`;
    const input = row.querySelector('input')!;
    input.addEventListener('pointerdown', () => change());
    input.addEventListener('change', () => refit());
    input.addEventListener('input', () => {
      font.style[key] = Number(input.value);
      row.querySelectorAll('span')[1].textContent = input.value;
      redraw(false);
    });
    el.appendChild(row);
  }
}

// ---------- every character, small ----------

function drawGlyphs(): void {
  const el = $('glyphs');
  el.innerHTML = '';
  for (const c of Object.keys(font.glyphs)) {
    const cell = document.createElement('div');
    cell.className = `g${c === ch ? ' sel' : ''}`;
    const cv = document.createElement('canvas');
    cell.appendChild(cv);
    const label = document.createElement('span');
    label.textContent = c === ' ' ? 'SPACE' : c;
    if (overlapsIn(font, font.glyphs[c]).length) label.style.color = '#ff4040';
    cell.appendChild(label);
    cell.onclick = () => {
      ch = c;
      partsMode = false;
      picked = null;
      redraw();
    };
    el.appendChild(cell);
    requestAnimationFrame(() => {
      const dpr = devicePixelRatio || 1;
      cv.width = cv.clientWidth * dpr;
      cv.height = cv.clientHeight * dpr;
      const x = cv.getContext('2d')!;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      const size = cv.clientHeight * 0.6;
      drawText(x, font, c, cv.clientWidth / 2, cv.clientHeight * 0.17, size, { mode, color: CYAN, align: 'center', glow: 6, lineWidth: 1 });
    });
  }
}

// ---------- the sample text: on a canvas (as in flight) and in the font file (as in the menus) ----------

const textEl = $<HTMLTextAreaElement>('text');
textEl.value = 'DELTA-V\nGAME OVER\nJOB COMPLETE: +225 CREDS\nSHIELD 100% · HULL 50/50 · AMMO 24\nWHERE NEXT? (DOCK, THEN SAVE!)';
textEl.addEventListener('input', () => drawSample());

function drawSample(): void {
  const cv = $<HTMLCanvasElement>('sample');
  const lines = textEl.value.split('\n');
  const dpr = devicePixelRatio || 1;
  const w = cv.clientWidth;
  const rows = lines.map((l, i) => ({ l, size: i === 0 ? 46 : i === 1 ? 30 : 16 }));
  const h = 2 * (rows.reduce((s, r) => s + r.size * 1.7, 0) + 30) + 20;
  cv.style.height = `${h}px`;
  cv.width = w * dpr;
  cv.height = h * dpr;
  const c = cv.getContext('2d')!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = '#000';
  c.fillRect(0, 0, w, h);
  let y = 14;
  for (const m of ['outline', 'fill'] as const) {
    c.fillStyle = '#6f86a3';
    c.font = '11px "Courier New", monospace';
    c.fillText(m === 'outline' ? 'OUTLINES (IN FLIGHT)' : 'FILLED (MENUS)', 12, y + 8);
    y += 22;
    for (const r of rows) {
      drawText(c, font, r.l, 12, y, r.size, { mode: m, color: m === 'outline' ? CYAN : '#cfe6ff', glow: m === 'outline' ? 8 : 0, lineWidth: r.size > 20 ? 1.6 : 1.1 });
      y += r.size * 1.7;
    }
    y += 8;
  }
  drawHtml();
}

/** The font file, made now and loaded into the page (the HTML preview uses it). */
let htmlTimer = 0;
function drawHtml(): void {
  clearTimeout(htmlTimer);
  htmlTimer = window.setTimeout(async () => {
    try {
      const face = new FontFace('Delta-V Lab', makeOtf(font));
      await face.load();
      for (const f of [...document.fonts]) if (f.family.replace(/"/g, '') === 'Delta-V Lab') document.fonts.delete(f);
      document.fonts.add(face);
      const lines = textEl.value.split('\n');
      $('html').innerHTML = lines.map((l, i) => `<div class="${i < 2 ? 'big' : 'small'}">${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`).join('');
    } catch (e) {
      $('html').textContent = `THE FONT FILE COULDN'T BE MADE: ${e}`;
    }
  }, 250);
}

// ---------- buttons ----------

function redraw(all = true): void {
  drawEditor();
  drawChips();
  if (all) drawGlyphs();
  else drawGlyphsFast();
  drawSample();
  $('fill').classList.toggle('on', mode === 'fill');
  $('outline').classList.toggle('on', mode === 'outline');
  $('partsMode').classList.toggle('on', partsMode);
  status();
}
/** (Dragging a slider: just redraw the small characters' canvases.) */
function drawGlyphsFast(): void {
  const cells = [...$('glyphs').querySelectorAll('canvas')];
  Object.keys(font.glyphs).forEach((c, i) => {
    const cv = cells[i];
    if (!cv) return;
    const x = cv.getContext('2d')!;
    const dpr = devicePixelRatio || 1;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, cv.width, cv.height);
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawText(x, font, c, cv.clientWidth / 2, cv.clientHeight * 0.17, cv.clientHeight * 0.6, { mode, color: CYAN, align: 'center', glow: 6, lineWidth: 1 });
  });
}

function undo(): void {
  const last = history.pop();
  if (!last) return;
  font = JSON.parse(last);
  buildSliders();
  redraw();
}

/** font.json, laid out to read: a part or a character on each line. */
function stringify(f: FontData): string {
  const j = (v: unknown) => JSON.stringify(v).replace(/,/g, ', ').replace(/:/g, ': ').replace(/\{/g, '{ ').replace(/\}/g, ' }');
  const parts = Object.entries(f.parts).map(([n, p]) => `    ${JSON.stringify(n)}: ${j(p)}`);
  const glyphs = Object.entries(f.glyphs).map(([c, l]) => `    ${JSON.stringify(c)}: ${JSON.stringify(l).replace(/,/g, ', ')}`);
  return `{\n  "grid": ${j(f.grid)},\n  "style": ${j(f.style)},\n  "parts": {\n${parts.join(',\n')}\n  },\n  "glyphs": {\n${glyphs.join(',\n')}\n  }\n}\n`;
}

$('fill').onclick = () => {
  mode = 'fill';
  redraw();
};
$('outline').onclick = () => {
  mode = 'outline';
  redraw();
};
$('partsMode').onclick = () => {
  partsMode = !partsMode;
  picked = null;
  making = null;
  redraw();
};
$('undo').onclick = undo;
for (const k of ['ta', 'tb', 'ca', 'cb'] as const)
  $<HTMLInputElement>(k).addEventListener('change', (e) => {
    if (!picked) return;
    const p = font.parts[picked] as Record<string, unknown>;
    const v = (e.target as HTMLInputElement).value.trim();
    change();
    if (v === '' || !Number.isFinite(Number(v))) delete p[k];
    else p[k] = Number(v);
    refit();
  });
$('makeVariant').onclick = () => {
  if (!picked) return;
  const name = prompt(`A NAME FOR THE NEW VARIANT OF ${picked}:`)?.trim();
  if (!name || font.parts[name]) return;
  change();
  font.parts[name] = { of: picked };
  picked = name;
  redraw();
};
$('fixAll').onclick = () => {
  change();
  refit();
};
$('newSeg').onclick = () => {
  making = 'seg';
  first = null;
  status('NEW SEGMENT: CLICK ITS FIRST END, THEN ITS SECOND (ESC TO STOP)');
};
$('newDot').onclick = () => {
  making = 'dot';
  status('NEW DOT: CLICK WHERE IT GOES (ESC TO STOP)');
};
$('delPart').onclick = () => {
  if (!picked) return;
  const users = Object.entries(font.glyphs).filter(([, l]) => l.includes(picked!)).map(([c]) => c);
  if (users.length && !confirm(`${picked} is used by ${users.join(' ')}: delete it from them too?`)) return;
  change();
  delete font.parts[picked];
  for (const l of Object.values(font.glyphs)) {
    const i = l.indexOf(picked);
    if (i >= 0) l.splice(i, 1);
  }
  picked = null;
  redraw();
};
$('addChar').onclick = () => {
  const c = $<HTMLInputElement>('newChar').value;
  if (!c || font.glyphs[c]) return;
  change();
  font.glyphs[c] = [];
  ch = c;
  redraw();
};
$('delChar').onclick = () => {
  if (!confirm(`Remove "${ch}" from the font (it'll be drawn in the old font)?`)) return;
  change();
  delete font.glyphs[ch];
  ch = Object.keys(font.glyphs)[0];
  redraw();
};
$('save').onclick = async () => {
  try {
    // (The font file first: saving font.json reloads the page, as the dev server picks up the change.)
    const b = await fetch('/__font-lab/otf', { method: 'POST', body: makeOtf(font) });
    if (!b.ok) throw new Error(`font file: ${b.status}`);
    dirty = false;
    const a = await fetch('/__font-lab/font', { method: 'POST', body: stringify(font) });
    if (!a.ok) {
      dirty = true;
      throw new Error(`font.json: ${a.status}`);
    }
    status('SAVED: src/font/font.json AND public/fonts/delta-v.otf');
  } catch (e) {
    status(`COULDN'T SAVE: ${e}`);
  }
};
addEventListener('beforeunload', (e) => {
  if (dirty) e.preventDefault();
});
addEventListener('resize', () => redraw());

buildSliders();
redraw();
status();
