// Design sheets (dev only: /design-sheets.html): ideas to look at and pick from, drawn in the game's vector look.
// Aliens: radially symmetrical ships with no main engines, only small retro jets round the rim, from a drone smaller
// than the Dart to a mothership. Artifacts to scan and collect, strange things out in space, and a sheet of ways to
// make scanning and collecting less predictable. Everything here is a proposal: nothing is decided.
// Your hulls (data/hulls.ts) are drawn beside the aliens, to scale.

import { HULLS } from '../data/hulls';
import { SHIP_SCALE } from '../data/shipDef';

type P = [number, number];
interface Part {
  pts: P[];
  closed?: boolean;
  color?: string;
  alpha?: number;
  width?: number;
}
/** What a card draws each frame: `k` px per unit at the card's middle, t seconds. */
type Draw = (c: Pen, t: number) => void;
interface Card {
  name: string;
  tag: string;
  notes: string[];
  draw: Draw;
  wide?: boolean;
  /** Drawn still, with a play button (so a page of them doesn't all animate at once). */
  still?: boolean;
}

const TAU = Math.PI * 2;
const WHITE = '#ffffff';
const JET = '#b98cff'; // the aliens' jets: a pale violet (a proposal)
const JET_CORE = '#f2e8ff';
const CYAN = '#39f6ff';
const GOLD = '#ffd25a';
const VIOLET = '#b98cff';
const GREEN = '#46ff9a';
const PINK = '#ff6ad5';
const ICE = '#9fe8ff';
const ROCK = '#e0c050';

const rot = ([x, y]: P, a: number): P => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const pol = (r: number, a: number): P => [r * Math.cos(a), r * Math.sin(a)];
/** A regular polygon. */
const poly = (n: number, r: number, a0 = 0): P[] => Array.from({ length: n }, (_, i) => pol(r, a0 + (i / n) * TAU));
/** An arc as a polyline. */
const arc = (r: number, a0: number, a1: number, steps = 10): P[] => Array.from({ length: steps + 1 }, (_, i) => pol(r, a0 + ((a1 - a0) * i) / steps));
/** Each part copied round the middle n times. */
const radial = (n: number, parts: Part[]): Part[] =>
  Array.from({ length: n }, (_, k) => parts.map((p) => ({ ...p, pts: p.pts.map((q) => rot(q, (k / n) * TAU)) }))).flat();

/** Drawing on one card: lines with the game's glow, in units scaled about a centre. */
class Pen {
  ctx: CanvasRenderingContext2D;
  w = 0;
  h = 0;
  dpr = 1;
  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }
  begin(): void {
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    c.lineJoin = 'round';
    c.lineCap = 'round';
  }
  /** Points (units) at `at` (px), scaled by k px/unit, turned by a. */
  line(pts: P[], at: P, k: number, a = 0, closed = false, color = WHITE, alpha = 1, width = 1.4): void {
    if (pts.length < 2) return;
    const c = this.ctx;
    c.save();
    c.globalAlpha = alpha;
    c.strokeStyle = c.shadowColor = color;
    c.shadowBlur = 8;
    c.lineWidth = width;
    c.beginPath();
    pts.forEach((p, i) => {
      const [x, y] = rot(p, a);
      if (i) c.lineTo(at[0] + x * k, at[1] + y * k);
      else c.moveTo(at[0] + x * k, at[1] + y * k);
    });
    if (closed) c.closePath();
    c.stroke();
    c.restore();
  }
  parts(parts: Part[], at: P, k: number, a = 0, alpha = 1): void {
    for (const p of parts) this.line(p.pts, at, k, a, p.closed, p.color ?? WHITE, (p.alpha ?? 1) * alpha, p.width ?? 1.4);
  }
  dot(at: P, r: number, color: string, alpha = 1): void {
    const c = this.ctx;
    c.save();
    c.globalAlpha = alpha;
    c.fillStyle = c.shadowColor = color;
    c.shadowBlur = 10;
    c.beginPath();
    c.arc(at[0], at[1], r, 0, TAU);
    c.fill();
    c.restore();
  }
  text(s: string, at: P, color = '#6f86a3', size = 10, align: CanvasTextAlign = 'left'): void {
    const c = this.ctx;
    c.save();
    c.font = `${size}px "Courier New", monospace`;
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(s, at[0], at[1]);
    c.restore();
  }
  get mid(): P {
    return [this.w / 2, this.h / 2];
  }
}

// ---------- your hulls, for scale ----------

/** A hull's outline in wu (as the game draws it). */
function hullParts(id: number, color = CYAN): Part[] {
  const h = HULLS.find((x) => x.id === id)!;
  return h.shapes.map((s) => ({ pts: s.pts.map(([x, y]) => [x * SHIP_SCALE, y * SHIP_SCALE] as P), closed: s.closed, color, width: 1.1 }));
}
const hullLength = (id: number) => {
  const xs = HULLS.find((x) => x.id === id)!.collider.map((p) => p[0] * SHIP_SCALE);
  return Math.max(...xs) - Math.min(...xs);
};

// ---------- the aliens ----------

interface Jet {
  p: P;
  /** Where the flame points (the push is the other way). */
  d: P;
}
interface Alien {
  name: string;
  cls: string;
  /** Radius in wu. */
  R: number;
  /** n-fold: the parts and jets are drawn once and copied round. */
  n: number;
  /** Turning, rad/s (they turn for show, or to bring a weapon round: no front to point). */
  spin: number;
  /** Its lines at time t, radius 1 (already copied round). */
  parts: (t: number) => Part[];
  /** One sector's jets (copied round). */
  jets: Jet[];
  /** Anything else it does, drawn over it (launching drones, a beam...), in its own turning frame. */
  extra?: (pen: Pen, at: P, k: number, a: number, t: number) => void;
  notes: string[];
}

const ALIENS: Alien[] = [
  {
    name: 'MOTE',
    cls: 'DRONE · 10 WU · SMALLER THAN A DART',
    R: 10,
    n: 3,
    spin: 2.4,
    parts: () => [{ pts: poly(3, 1), closed: true }, { pts: poly(3, 0.38, Math.PI), closed: true, alpha: 0.7 }, ...radial(3, [{ pts: [[0.38, 0], [1, 0]], alpha: 0.4 }])],
    jets: [{ p: [1, 0], d: [1, 0] }],
    notes: [
      '<b>Swarm unit.</b> Comes in sixes and twelves; launched by the Hive and the Seed.',
      '<b>Spins fast</b>, darts in on three jets; rams, or a short-range zap.',
      'One cannon hit pops it. The danger is numbers (and your ammo).',
      'Mission hook: "clear the swarm", or a swarm that eats a rock field (and grows).',
    ],
  },
  {
    name: 'TESSER',
    cls: 'SKIRMISHER · 15 WU · ABOUT A DART',
    R: 15,
    n: 4,
    spin: 0.7,
    parts: (t) => [
      { pts: poly(4, 1, Math.PI / 4), closed: true },
      { pts: rotAll(poly(4, 0.5, Math.PI / 4), -t * 2.1), closed: true, alpha: 0.85 },
      ...radial(4, [{ pts: [[0.62, 0.62], [0.84, 0.84]], alpha: 0.5 }]),
    ],
    jets: [{ p: [0.71, -0.71], d: [0.71, -0.71] }],
    extra: (pen, at, k, a, t) => {
      // A little bolt from the inner square now and then.
      const ph = (t * 0.7) % 1;
      if (ph < 0.25) pen.line([[0.5, 0], [0.5 + ph * 8, 0]], at, k, a - t * 2.1, false, JET, 1 - ph * 4, 2);
    },
    notes: [
      '<b>The common fighter.</b> Square hull, an inner square turning the other way: its gun.',
      'Fires from whichever corner faces you: <b>no front</b>, so turning never slows it.',
      'Moves in short pulsed hops on four corner jets (a rhythm you learn to read).',
      'Comes in twos and threes; pairs well with Motes.',
    ],
  },
  {
    name: 'WHEEL',
    cls: 'INTERCEPTOR · 22 WU · A STANDARD',
    R: 22,
    n: 6,
    spin: 1.5,
    parts: () => [{ pts: poly(6, 1), closed: true }, { pts: poly(6, 0.25), closed: true }, ...radial(6, [{ pts: [pol(0.25, 0), pol(1, 0)], alpha: 0.75 }])],
    jets: [{ p: pol(0.87, Math.PI / 6), d: pol(1, Math.PI / 6) }],
    notes: [
      '<b>Fast and spinning.</b> Six spokes, a jet on every rim face.',
      'Rolls straight through a rock field: bounces off rocks on purpose (it\'s tough at the rim, soft at the hub).',
      'Weakness: the hub. Hits on the rim glance off (a proposal for armour that depends on where you hit).',
      'Chases: as quick in every direction as you are forward.',
    ],
  },
  {
    name: 'PRISM',
    cls: 'GUNBOAT · 28 WU · A CORVETTE',
    R: 28,
    n: 3,
    spin: 0.45,
    parts: (t) => [
      { pts: Array.from({ length: 3 }, (_, i) => [pol(1, (i / 3) * TAU - 0.32), pol(1, (i / 3) * TAU + 0.32)]).flat(), closed: true },
      { pts: rotAll(poly(3, 0.45, Math.PI), t * 0.5), closed: true, alpha: 0.85 },
      { pts: poly(3, 0.18), closed: true, color: JET, alpha: 0.7 + 0.3 * Math.sin(t * 3) },
    ],
    jets: [{ p: pol(0.95, 0), d: [1, 0] }],
    extra: (pen, at, k, a, t) => {
      // A beam out of one face every few seconds.
      const ph = (t / 3) % 1;
      if (ph > 0.82) pen.line([pol(0.5, Math.PI), pol(3.2, Math.PI)], at, k, a, false, JET, (1 - ph) * 5, 2.2);
    },
    notes: [
      '<b>A beam ship.</b> Charges (the core glows), then a beam from a flat face.',
      'Turns slowly to bring a face round: the one alien that <b>has to aim</b>, so it can be flanked.',
      'Clipped corners are its jets; it holds position well (good guard for an artifact).',
      'Beam cuts rocks: watch for it carving the field open.',
    ],
  },
  {
    name: 'ASTER',
    cls: 'RAIDER · 34 WU · A CORVETTE',
    R: 34,
    n: 5,
    spin: 0.6,
    parts: (t) => [
      { pts: Array.from({ length: 10 }, (_, i) => pol(i % 2 ? 0.46 : 1, (i / 10) * TAU)), closed: true },
      { pts: rotAll(poly(5, 0.26, Math.PI / 5), -t * 1.2), closed: true, alpha: 0.85 },
    ],
    jets: [{ p: pol(0.46, TAU / 10), d: pol(1, TAU / 10) }],
    notes: [
      '<b>Cargo thief.</b> Goes for whatever\'s on your grapple, or the package in your hold.',
      'Has a <b>tractor of its own</b>: a tug-of-war over your cargo (a new kind of fight).',
      'Five points, jets in the notches; quick sideways.',
      'Hook: courier reputation brings these (the scratchpad\'s "pirate-targeted deliveries", but alien).',
    ],
  },
  {
    name: 'SHELL',
    cls: 'TANK · 42 WU · A GUNSHIP',
    R: 42,
    n: 8,
    spin: 0.25,
    parts: (t) => {
      const open = Math.max(0, Math.sin(t * 0.8)) * 0.16;
      return [
        ...radial(8, [{ pts: [...arc(0.78 + open, 0.07, TAU / 8 - 0.07, 4), ...arc(1 + open, TAU / 8 - 0.07, 0.07, 4)], closed: true }]),
        { pts: poly(16, 0.42), closed: true, alpha: 0.8 },
        ...radial(8, [{ pts: [pol(0.42, TAU / 16), pol(0.74, TAU / 16)], alpha: 0.35 + open * 3 }]),
      ];
    },
    jets: [{ p: pol(0.9, 0), d: [1, 0] }],
    extra: (pen, at, k, a, t) => {
      const open = Math.max(0, Math.sin(t * 0.8));
      if (open > 0.6) for (let i = 0; i < 8; i++) pen.dot(addP(at, rotP(pol(0.6 * k, (i / 8) * TAU + TAU / 16), a)), 2, JET, open);
    },
    notes: [
      '<b>Armoured plates</b> that slide open to fire, and close to take hits.',
      'Only hurt while it\'s open: timing, not just aim.',
      'Slow; eight jets between the plates.',
      'Shockwave knocks the plates shut (or open?).',
    ],
  },
  {
    name: 'LANTERN',
    cls: 'SUPPORT · 50 WU · A GUNSHIP',
    R: 50,
    n: 6,
    spin: 0.2,
    parts: (t) => {
      const mid = poly(6, 0.62, t * 0.6);
      const outer = poly(6, 1);
      return [
        { pts: outer, closed: true },
        { pts: mid, closed: true, alpha: 0.8 },
        { pts: poly(6, 0.3, -t), closed: true, alpha: 0.8 },
        ...outer.map((p, i) => ({ pts: [p, mid[i]], alpha: 0.35 })),
      ];
    },
    jets: [{ p: [1, 0], d: [1, 0] }],
    extra: (pen, at, k, _a, t) => pen.dot(at, (0.1 + 0.04 * Math.sin(t * 4)) * k, JET_CORE, 0.85),
    notes: [
      '<b>Heals and shields the others</b>: its light reaches out to them (a thin line to each).',
      'Kill it first, or the fight drags on.',
      'Three nested hexagons turning against each other; the light at the middle is its weak spot.',
      'Never attacks on its own: hangs back behind the fighters.',
    ],
  },
  {
    name: 'HALO',
    cls: 'BEAM RING · 62 WU · BIGGER THAN A HULK',
    R: 62,
    n: 8,
    spin: 0.35,
    parts: () => [
      ...radial(8, [{ pts: [pol(0.85, -0.1), pol(0.97, 0), pol(0.85, 0.1), pol(0.73, 0)], closed: true }, { pts: arc(0.85, 0.12, TAU / 8 - 0.12, 6), alpha: 0.5 }]),
      { pts: poly(40, 0.5), closed: true, alpha: 0.18 },
    ],
    jets: [{ p: pol(0.97, 0), d: [1, 0] }],
    extra: (pen, at, k, a, t) => {
      const ph = (t / 4) % 1;
      if (ph > 0.7) {
        const i = Math.floor(t / 4) % 4;
        pen.line([pol(0.85, (i / 8) * TAU), pol(0.85, (i / 8) * TAU + Math.PI)], at, k, a, false, JET, Math.sin((ph - 0.7) * 10), 2.4);
      }
    },
    notes: [
      '<b>An empty middle.</b> Eight pods on a ring, no hull inside it.',
      'Fires beams <b>across its own centre</b>, pod to pod: the middle is the deadliest place, and the only way to its pods quickly.',
      'Fly through the middle between beams (a skill moment).',
      'Each pod has its own jet; destroy pods one by one and it limps.',
    ],
  },
  {
    name: 'BLOOM',
    cls: 'ARTILLERY · 78 WU',
    R: 78,
    n: 6,
    spin: 0.15,
    parts: (t) => {
      const o = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(t * 0.55));
      return [
        ...radial(6, [{ pts: [pol(0.3, -0.42), pol(0.7 * o, -0.3), pol(1 * o, 0), pol(0.7 * o, 0.3), pol(0.3, 0.42)] }]),
        { pts: poly(24, 0.3), closed: true },
        { pts: poly(12, 0.14 + 0.03 * Math.sin(t * 2)), closed: true, color: JET, alpha: o },
      ];
    },
    jets: [{ p: pol(0.3, Math.PI / 6), d: pol(1, Math.PI / 6) }],
    extra: (pen, at, k, a, t) => {
      const ph = (t * 0.55) % TAU;
      if (Math.sin(ph) > 0.9) for (let i = 0; i < 6; i++) pen.dot(addP(at, rotP(pol((1.1 + (t % 1)) * k, (i / 6) * TAU), a)), 2, JET, 0.8);
    },
    notes: [
      '<b>Opens like a flower</b> to fire a ring of slow seeking spores; closes to move.',
      'Open, its core is bare: the time to hit it.',
      'Sits at range and shells you while the fighters keep you busy.',
      'Spores can be shot down (or dragged with the tractor and flung back?).',
    ],
  },
  {
    name: 'LATTICE',
    cls: 'FRIGATE · 100 WU · ABOUT A HULK AND A HALF',
    R: 100,
    n: 3,
    spin: 0.08,
    parts: (t) => {
      const outer = poly(3, 1);
      const inner = poly(3, 0.5, Math.PI);
      return [
        { pts: outer, closed: true },
        { pts: inner, closed: true, alpha: 0.8 },
        ...outer.map((p) => ({ pts: [[0, 0] as P, p], alpha: 0.3 })),
        ...[...outer, ...inner].map((p, i) => ({ pts: poly(4, 0.05, Math.PI / 4).map((q) => addP(q, p)), closed: true, color: (Math.floor(t * 2) + i) % 6 === 0 ? JET : WHITE })),
      ];
    },
    jets: [{ p: [1, 0], d: [1, 0] }, { p: pol(0.5, Math.PI / 3), d: pol(1, Math.PI / 3) }],
    notes: [
      '<b>The "large frigate" mission</b> (§8.2): a slow truss with guns on every node.',
      'Each node is a hardpoint: knock them out one at a time (the HUD could mark them).',
      'Motes and Tessers shelter in the frame.',
      'Slow on its jets: you can always outrun it; the question is whether you can take it apart.',
    ],
  },
  {
    name: 'HIVE',
    cls: 'CARRIER · 150 WU',
    R: 150,
    n: 6,
    spin: 0.05,
    parts: (t) => {
      const parts: Part[] = [{ pts: poly(6, 0.34, Math.PI / 6), closed: true }];
      for (let i = 0; i < 6; i++) {
        const c = pol(0.66, (i / 6) * TAU);
        parts.push({ pts: poly(6, 0.3, Math.PI / 6).map((q) => addP(q, c)), closed: true });
        const open = (Math.floor(t / 2.5) % 6 === i) ? 1 : 0;
        parts.push({ pts: poly(6, 0.13 + open * 0.06, Math.PI / 6).map((q) => addP(q, c)), closed: true, color: open ? JET : WHITE, alpha: 0.7 });
      }
      return parts;
    },
    jets: [{ p: pol(0.96, 0), d: [1, 0] }],
    extra: (pen, at, k, a, t) => {
      // A Mote out of the bay that's open.
      const i = Math.floor(t / 2.5) % 6;
      const ph = (t % 2.5) / 2.5;
      const c = pol(0.66 + ph * 0.9, (i / 6) * TAU);
      pen.line(poly(3, 0.05, t * 6).map((q) => addP(q, c)), at, k, a, true, WHITE, 1 - ph);
    },
    notes: [
      '<b>Launches Motes</b> from six bays, one at a time (watch which bay lights).',
      'Shoot into an open bay: big damage (a mouth to aim at).',
      'Never fights itself; it stays at the edge of the screen and refills the swarm.',
      'An invasion\'s middle piece; destroying it ends the wave.',
    ],
  },
  {
    name: 'SEED',
    cls: 'MOTHERSHIP · 300 WU · ABOUT 6 HULKS ACROSS',
    R: 300,
    n: 12,
    spin: 0.02,
    parts: (t) => [
      ...radial(12, [{ pts: arc(1, 0.05, TAU / 12 - 0.05, 4) }, { pts: arc(0.93, 0.05, TAU / 12 - 0.05, 4), alpha: 0.6 }, { pts: [pol(0.62, 0), pol(0.88, 0)], alpha: 0.5 }]),
      ...radial(6, [{ pts: arc(0.5, t * 0.1, t * 0.1 + TAU / 6 - 0.15, 8), alpha: 0.85 }]),
      { pts: Array.from({ length: 24 }, (_, i) => pol(i % 2 ? 0.13 : 0.24, (i / 24) * TAU - t * 0.2)), closed: true },
      { pts: poly(30, 0.62), closed: true, alpha: 0.4 },
    ],
    jets: [{ p: pol(1, 0), d: [1, 0] }],
    extra: (pen, at, k, _a, t) => pen.dot(at, (0.07 + 0.015 * Math.sin(t * 1.5)) * k, JET_CORE, 0.6),
    notes: [
      '<b>The invasion.</b> Half a station across; arrives through a rift (the rift sets the scene).',
      'Hangs in one place; everything else comes out of it.',
      'Weak points open in turn round the outer ring (the twelve segments).',
      'Big enough for the fight to happen inside its rings.',
    ],
  },
];

function rotAll(pts: P[], a: number): P[] {
  return pts.map((p) => rot(p, a));
}
function addP(a: P, b: P): P {
  return [a[0] + b[0], a[1] + b[1]];
}
function rotP(p: P, a: number): P {
  return rot(p, a);
}

/** An alien at `at` (px), k px/wu: moving about a little so its jets show how it moves (no main engine: every push is a rim jet). */
function drawAlien(pen: Pen, al: Alien, at: P, k: number, t: number, move = 1): void {
  const s = al.R * k;
  // A drift about: position and its acceleration (the jets that fire are the ones pushing that way).
  const A = 0.22 * move;
  const off: P = [Math.sin(0.7 * t) * A * s, Math.sin(1.1 * t + 1) * A * 0.6 * s];
  const acc: P = [-0.49 * Math.sin(0.7 * t), -1.21 * 0.6 * Math.sin(1.1 * t + 1)];
  const am = Math.hypot(acc[0], acc[1]) || 1;
  const p = addP(at, off);
  const a = t * al.spin;
  pen.parts(al.parts(t), p, s, a);
  al.extra?.(pen, p, s, a, t);
  if (!move) return;
  // Jets: pulsed, in the aliens' rhythm (short bursts, not a steady burn).
  for (let i = 0; i < al.n; i++) {
    for (const j of al.jets) {
      const pos = rot(rot(j.p, (i / al.n) * TAU), a);
      const dir = rot(rot(j.d, (i / al.n) * TAU), a);
      const push = (-dir[0] * acc[0] - dir[1] * acc[1]) / am;
      const pulse = (t * 5 + i * 0.37) % 1 < 0.5 ? 1 : 0.25;
      if (push < 0.35) continue;
      const L = (0.08 + 0.25 * push) * pulse * Math.max(1, 8 / s) * s;
      const base = addP(p, [pos[0] * s, pos[1] * s]);
      const w = Math.max(1.5, s * 0.04);
      const side: P = [-dir[1], dir[0]];
      pen.line([addP(base, [side[0] * w, side[1] * w]), addP(base, [dir[0] * L, dir[1] * L]), addP(base, [-side[0] * w, -side[1] * w])], [0, 0], 1, 0, false, JET, 0.9, 1.4);
      pen.line([base, addP(base, [dir[0] * L * 0.5, dir[1] * L * 0.5])], [0, 0], 1, 0, false, JET_CORE, 0.9, 1.2);
    }
  }
}

function alienCard(al: Alien): Card {
  return {
    still: true,
    name: al.name,
    tag: al.cls,
    notes: al.notes,
    draw: (pen, t) => {
      // Your Standard on the left, the alien on the right, both to the same scale (whichever's bigger fills the card).
      const std = hullLength(2);
      const k = Math.min((pen.h * 0.62) / Math.max(al.R * 2.6, std * 1.4), (pen.w * 0.5) / (al.R * 2.6));
      const sx = pen.w * 0.17;
      pen.parts(hullParts(2), [sx, pen.h * 0.5], k, -Math.PI / 2);
      pen.text('YOUR STANDARD', [sx, pen.h - 12], CYAN, 10, 'center');
      drawAlien(pen, al, [pen.w * 0.6, pen.h * 0.5], k, t);
    },
  };
}

// ---------- artifacts ----------

const ARTIFACTS: Card[] = [
  {
    name: 'ORRERY',
    tag: 'SCAN · RESEARCHER',
    notes: [
      'A point with three motes circling at different speeds.',
      '<b>Scan in the window:</b> progress only counts while they line up (every 8 s or so); a line lights through them when they do.',
      'Recovered, it keeps turning on the grapple: a slight wobble to the tow.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.38;
      const m = pen.mid;
      const sp = [1.3, 0.8, 0.5];
      const rr = [0.35, 0.62, 0.9];
      const ang = sp.map((s) => s * t);
      rr.forEach((r) => pen.line(poly(48, r), m, k, 0, true, GOLD, 0.2, 1));
      pen.dot(m, 4, GOLD);
      const pts = ang.map((a, i) => pol(rr[i], a));
      pts.forEach((p) => pen.dot(addP(m, [p[0] * k, p[1] * k]), 3.2, GOLD));
      const spread = Math.max(...ang.map((a) => Math.abs(Math.atan2(Math.sin(a - ang[0]), Math.cos(a - ang[0])))));
      if (spread < 0.35) pen.line([[0, 0], pol(1.1, ang[0])], m, k, 0, false, GOLD, 1 - spread * 2.5, 2);
    },
  },
  {
    name: 'KNOT',
    tag: 'COLLECT · RESCUER',
    notes: [
      'A closed loop tied in a knot, slowly twisting.',
      '<b>Fights the tractor:</b> it pulls away while you reel it in (a tug of war: hold the beam and back off).',
      'Let go and it ties itself round the nearest rock: shoot the rock free.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.13;
      const pts = (ph: number): P[] => Array.from({ length: 120 }, (_, i) => {
        const u = (i / 120) * TAU;
        return [Math.sin(u) + 2 * Math.sin(2 * u + ph), Math.cos(u) - 2 * Math.cos(2 * u + ph)];
      });
      pen.line(pts(Math.sin(t * 0.6) * 0.3), pen.mid, k, t * 0.2, true, GREEN, 1, 1.6);
      pen.line(pts(Math.sin(t * 0.6) * 0.3 + 0.15), pen.mid, k, t * 0.2, true, GREEN, 0.3, 1);
    },
  },
  {
    name: 'SHARDS',
    tag: 'SCAN, THEN COLLECT',
    notes: [
      'Five shards circling nothing.',
      '<b>Scanning draws them together</b> into one crystal you can grab; stop and they drift apart again.',
      'Shoot it and it shatters: "SHARDS SCATTERED", and they take a while to gather.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.36;
      const g = 0.5 + 0.5 * Math.sin(t * 0.7);
      const r = 0.25 + 0.6 * g;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + t * 0.4;
        const c = pol(r, a);
        pen.line([[0.2, 0], [0, -0.06], [-0.2, 0], [0, 0.06]].map((q) => addP(rot(q as P, a + Math.PI / 2), c)), pen.mid, k, 0, true, ICE);
      }
      if (g < 0.2) pen.line(poly(5, 0.3, t * 0.4), pen.mid, k, 0, true, ICE, 1 - g * 5, 2);
      pen.text(g < 0.3 ? 'SCANNING: DRAWN TOGETHER' : 'LEFT ALONE: DRIFTING APART', [10, pen.h - 10]);
    },
  },
  {
    name: 'BEACON',
    tag: 'SCAN · RESEARCHER',
    notes: [
      'A tall crystal that sends out a ring every few seconds.',
      '<b>The ring shoves</b> ships, rocks and fragments: scan between pulses, or ride them out.',
      'It notices the scan: the pulses come faster and stronger the longer you scan.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.4;
      pen.line([[0, -0.7], [0.14, 0], [0, 0.7], [-0.14, 0]], pen.mid, k, 0, true, VIOLET, 1, 1.6);
      pen.line([[0, -0.7], [0, 0.7]], pen.mid, k, 0, false, VIOLET, 0.4);
      for (let j = 0; j < 2; j++) {
        const ph = ((t + j * 1.5) / 3) % 1;
        pen.line(poly(60, 0.2 + ph * 1.1), pen.mid, k, 0, true, VIOLET, (1 - ph) * 0.8, 1.6);
      }
    },
  },
  {
    name: 'SHY ONE',
    tag: 'COLLECT · RESCUER',
    notes: [
      'A soft, wobbling thing with an eye that follows you.',
      '<b>It drifts away</b> when you come at it fast or face it; come in slowly, sideways, or drifting backwards.',
      'Or herd it: it shies from rocks too.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.12;
      const you: P = pol(2.6, t * 0.5);
      const away: P = [-you[0] * 0.18, -you[1] * 0.18];
      const blob: P[] = Array.from({ length: 18 }, (_, i) => pol(1 + 0.12 * Math.sin(i * 2.1 + t * 3), (i / 18) * TAU));
      pen.line(blob.map((p) => addP(p, away)), pen.mid, k, 0, true, GREEN, 1, 1.6);
      const eye = addP(away, [you[0] * 0.12, you[1] * 0.12]);
      pen.line(poly(10, 0.25).map((p) => addP(p, eye)), pen.mid, k, 0, true, GREEN);
      pen.parts(hullParts(2), addP(pen.mid, [you[0] * k, you[1] * k]), k / 30, Math.atan2(-you[1], -you[0]));
    },
  },
  {
    name: 'MIRROR',
    tag: 'SCAN · HUNTER (SOMETIMES)',
    notes: [
      'A lens with your ship in it, copying everything you do, the other way round.',
      '<b>Scan it while it faces you</b> (it faces where you face, so turn away to turn it round).',
      'Now and then the copy steps out: a hostile ship exactly like yours.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.42;
      pen.line(Array.from({ length: 40 }, (_, i) => [0.18 * Math.cos((i / 40) * TAU), 0.75 * Math.sin((i / 40) * TAU)] as P), pen.mid, k, 0, true, ICE, 0.7 + 0.3 * Math.sin(t * 5));
      const y = Math.sin(t * 0.9) * 0.4;
      const a = Math.sin(t * 0.6) * 0.8;
      pen.parts(hullParts(2), addP(pen.mid, [-0.55 * k, y * k]), k / 70, a);
      pen.parts(hullParts(2, WHITE), addP(pen.mid, [0.0 * k, y * k]), k / 110, Math.PI - a);
    },
  },
  {
    name: 'LOCKBOX',
    tag: 'SCAN FROM THREE SIDES',
    notes: [
      'A cube that turns; a panel lights on each side you scan from.',
      '<b>Three short scans, from three directions.</b>',
      'The last panel opens: a data cache (a bonus), a key (a follow-on job), or Motes.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.24;
      const ay = t * 0.6;
      const ax = 0.5;
      const v = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z])));
      const pr = ([x, y, z]: number[]): P => {
        const x1 = x * Math.cos(ay) + z * Math.sin(ay);
        const z1 = -x * Math.sin(ay) + z * Math.cos(ay);
        return [x1, y * Math.cos(ax) - z1 * Math.sin(ax)];
      };
      const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
      const lit = Math.floor(t / 1.5) % 4;
      for (const [a, b] of E) pen.line([pr(v[a]), pr(v[b])], pen.mid, k, 0, false, GOLD, 0.9);
      const faces = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4]];
      faces.forEach((f, i) => i < lit && pen.line(f.map((j) => pr(v[j].map((c) => c * 0.6))), pen.mid, k, 0, true, GOLD, 0.8, 2));
      pen.text(`${Math.min(lit, 3)} / 3 SIDES SCANNED`, [10, pen.h - 10]);
    },
  },
  {
    name: 'SEED POD',
    tag: 'COLLECT, QUICKLY',
    notes: [
      'A pod putting out tendrils.',
      '<b>It grows while you\'re on your way</b>, and gets heavier on the grapple: deliver it fast.',
      'Too slow and it roots in a rock: a Nest (see the strange things).',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.4;
      const g = (t % 8) / 8;
      pen.line(Array.from({ length: 30 }, (_, i) => [0.28 * Math.cos((i / 30) * TAU), 0.16 * Math.sin((i / 30) * TAU)] as P), pen.mid, k, t * 0.2, true, GREEN, 1, 1.6);
      for (let i = 0; i < 7; i++) {
        const a0 = (i / 7) * TAU + 0.3;
        const pts: P[] = [];
        for (let s = 0; s <= 10; s++) {
          const r = 0.25 + (s / 10) * 0.7 * g;
          pts.push(pol(r, a0 + 0.25 * Math.sin(s * 0.8 + i + t)));
        }
        pen.line(pts, pen.mid, k, t * 0.2, false, GREEN, 0.75);
      }
    },
  },
  {
    name: 'ECHO',
    tag: 'SCAN THE REAL ONE',
    notes: [
      'Three of it, flickering; only one is there.',
      '<b>The scanner cone shows the real one</b>; scanning a ghost loses your progress and it jumps.',
      'Shoot a ghost and it pops (a cheap way to narrow it down, if you have ammo to spare).',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.12;
      const real = Math.floor(t / 3) % 3;
      for (let i = 0; i < 3; i++) {
        const c = pol(1.7, (i / 3) * TAU + 0.5);
        const a = i === real ? 1 : 0.25 + 0.35 * ((t * 7 + i) % 1);
        pen.line([...arc(0.7, 0.4, TAU - 0.4, 20)], addP(pen.mid, [c[0] * k, c[1] * k]), k, t, false, PINK, a, 1.6);
        pen.dot(addP(pen.mid, [c[0] * k, c[1] * k]), 2.5, PINK, a);
      }
    },
  },
  {
    name: 'COMPASS',
    tag: 'COLLECT → A FOLLOW-ON JOB',
    notes: [
      'A ring that tumbles, with a needle inside that never moves.',
      '<b>Pick it up and it points somewhere</b>: a new edge arrow, "FOLLOW THE COMPASS".',
      'At the end: a cache, a derelict, or something that didn\'t want to be found.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.36;
      pen.line(poly(6, 1, t * 0.7), pen.mid, k, 0, true, GOLD);
      pen.line(poly(6, 0.86, -t * 0.4), pen.mid, k, 0, true, GOLD, 0.4);
      pen.line([[0.75, 0], [0, -0.09], [-0.5, 0], [0, 0.09]], pen.mid, k, -0.6, true, WHITE, 1, 1.6);
    },
  },
  {
    name: 'CHIME',
    tag: 'SCAN IN ORDER · RESEARCHER',
    notes: [
      'Four shapes that light up one after another, with a note each (the sound lab could make these).',
      '<b>Scan them in the order they chime.</b>',
      'Wrong order: they reset, and something nearby wakes up.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.1;
      const order = [2, 0, 3, 1];
      const on = order[Math.floor(t * 1.2) % 4];
      [3, 4, 5, 6].forEach((n, i) => {
        const c: P = [(i % 2 ? 1 : -1) * 1.6, (i < 2 ? -1 : 1) * 1.1];
        pen.line(poly(n, 0.8, t * 0.3), addP(pen.mid, [c[0] * k, c[1] * k]), k, 0, true, VIOLET, i === on ? 1 : 0.3, i === on ? 2.2 : 1.2);
      });
    },
  },
  {
    name: 'HOURGLASS',
    tag: 'COLLECT · CHANGES TIME',
    notes: [
      'Two cones tip to tip, sand of light running through; it turns over now and then.',
      '<b>Near it, time runs slow</b> for everything but you (bullets, rocks, pirates).',
      'Carry it, and you take the slow with you (a gift, until the pirates notice).',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.38;
      const flip = Math.floor(t / 5) % 2 ? Math.PI : 0;
      const turn = Math.min(1, (t % 5) / 0.6);
      const a = flip + (turn < 1 ? Math.PI * (turn - 1) : 0);
      pen.line([[-0.5, -0.8], [0.5, -0.8], [0.05, 0], [0.5, 0.8], [-0.5, 0.8], [-0.05, 0]], pen.mid, k, a, true, ICE, 1, 1.6);
      for (let i = 0; i < 8; i++) {
        const ph = ((t * 0.8 + i / 8) % 1);
        pen.dot(addP(pen.mid, rot([0, (ph - 0.1) * 0.7 * k], a)), 1.6, ICE, 0.9);
      }
    },
  },
];

// ---------- strange things ----------

const LATTICE = ALIENS.find((a) => a.name === 'LATTICE')!;
const PHENOMENA: Card[] = [
  {
    name: 'DERELICT',
    tag: 'SCAN · SALVAGE · TRAP?',
    notes: [
      'A dead alien frigate, dark and drifting, sparks where it broke.',
      '<b>Scan it section by section</b>; salvage parts with the tractor (rescuer).',
      'Sometimes the lights come back on.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.4;
      const wake = (t % 10) > 8.5;
      pen.parts(LATTICE.parts(0).filter((_, i) => i !== 1 && i !== 4), pen.mid, k, t * 0.03 + 0.3, wake ? 1 : 0.3);
      for (let i = 0; i < 3; i++) if ((t * 3 + i * 0.4) % 1 < 0.2) pen.dot(addP(pen.mid, rot([(0.3 - i * 0.25) * k, 0.2 * k], t * 0.03 + i)), 2, GOLD, 0.9);
      if (wake) pen.text('...THE LIGHTS COME ON', [10, pen.h - 10], JET);
    },
  },
  {
    name: 'SLOW ZONE',
    tag: 'A PLACE · HAZARD OR SHELTER',
    notes: [
      'A bubble where everything runs at half speed, bullets included.',
      'Somewhere to <b>shake off a chase</b>, or a trap with pirates waiting inside.',
      'Scan it from just inside the edge.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.4;
      pen.line(poly(64, 1), pen.mid, k, 0, true, ICE, 0.35);
      for (let i = 0; i < 14; i++) {
        const y = -0.9 + (i / 13) * 1.8;
        const inside = Math.abs(y) < 0.95;
        const sp = inside ? 0.15 : 0.6;
        const x = (((t * sp + i * 0.37) % 1) * 2.6) - 1.3;
        const r = Math.hypot(x, y);
        const v = r < 1 ? 0.12 : 0.5;
        pen.line([[x - v, y], [x, y]], pen.mid, k, 0, false, WHITE, r < 1 ? 0.9 : 0.5);
      }
    },
  },
  {
    name: 'PULSAR',
    tag: 'SCAN · RISKY',
    notes: [
      'A tiny star with two beams sweeping round.',
      '<b>In the beam the scan races</b>, but your shield drains and the radar fuzzes.',
      'Hang back and scan slowly, or dive through the beam for big jumps.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.5;
      pen.dot(pen.mid, 5, WHITE);
      for (const s of [0, Math.PI]) {
        const a = t * 0.9 + s;
        pen.line([[0, 0], pol(1.6, a - 0.06), pol(1.6, a + 0.06)], pen.mid, k, 0, true, ICE, 0.5, 1.2);
        pen.line([[0, 0], pol(1.6, a)], pen.mid, k, 0, false, WHITE, 0.8, 1.6);
      }
    },
  },
  {
    name: 'TWIN RIFTS',
    tag: 'A SHORTCUT',
    notes: [
      'Two small tears, joined: in one, out the other.',
      '<b>A shortcut across the map</b> for a delivery against the clock.',
      'You come out spinning; towed cargo comes out a moment later, somewhere near.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.4;
      const A: P = [-0.9, 0.3];
      const B: P = [0.9, -0.3];
      for (const c of [A, B]) pen.line(Array.from({ length: 16 }, (_, i) => addP(c, [0.12 * Math.cos((i / 16) * TAU), 0.32 * Math.sin((i / 16) * TAU) + 0.03 * Math.sin(t * 20 + i)])), pen.mid, k, 0, true, VIOLET, 0.9, 1.6);
      pen.line(Array.from({ length: 30 }, (_, i) => {
        const u = i / 29;
        return [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u - Math.sin(u * Math.PI) * 0.5] as P;
      }), pen.mid, k, 0, false, VIOLET, 0.25);
      const ph = (t / 2) % 1;
      const p = ph < 0.5 ? addP(A, [-0.8 + ph * 1.6, 0]) : addP(B, [(ph - 0.5) * 1.6, 0]);
      pen.dot(addP(pen.mid, [p[0] * k, p[1] * k]), 3, CYAN);
    },
  },
  {
    name: 'ION STORM',
    tag: 'A PLACE · WEATHER',
    notes: [
      'Bands of charge drifting through a sector.',
      'Inside: the <b>radar fuzzes, shields don\'t recharge</b>, loose fragments are swept along.',
      'Its eye is calm: scan it from there.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.5;
      for (let j = 0; j < 7; j++) {
        const y = -0.7 + j * 0.23;
        pen.line(Array.from({ length: 40 }, (_, i) => [-1.4 + (i / 39) * 2.8, y + 0.06 * Math.sin(i * 0.5 + t * 2 + j)] as P), pen.mid, k, 0, false, CYAN, 0.25 + 0.2 * Math.sin(t + j), 1);
      }
      if ((t * 2) % 1 < 0.15) pen.line([[-0.3, -0.5], [-0.1, -0.1], [-0.25, 0.05], [0.05, 0.5]], pen.mid, k, 0, false, WHITE, 1, 1.8);
    },
  },
  {
    name: 'SWARM',
    tag: 'A FLOCK · HUNTER',
    notes: [
      'A cloud of Motes asleep, drifting as one.',
      '<b>Scan one and they all wake.</b> Shoot first and they all wake.',
      'Or something like a flock that eats rocks, and grows when it does.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.34;
      for (let i = 0; i < 34; i++) {
        const a = t * 0.5 + i * 0.19;
        const c: P = [Math.cos(a) * (0.9 + 0.25 * Math.sin(i * 1.7)), Math.sin(a * 2) * 0.45 + 0.2 * Math.cos(i * 2.3)];
        pen.line(poly(3, 0.035, a + i), addP(pen.mid, [c[0] * k, c[1] * k]), k, 0, true, WHITE, 0.8, 1);
      }
    },
  },
  {
    name: 'LIVING ROCK',
    tag: 'A ROCK THAT ISN\'T',
    notes: [
      'An asteroid that breathes, and creeps along on its own.',
      'From the scratchpad: <b>"scan a rock: it turns out to be a base, and you get attacked"</b>.',
      'Or it\'s a creature: it moves off when shot, and leaves fragments of something new.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.32;
      const b = 1 + 0.05 * Math.sin(t * 1.5);
      const rock: P[] = [[1, 0], [0.7, 0.62], [0.1, 0.9], [-0.6, 0.7], [-0.95, 0.1], [-0.7, -0.6], [0.05, -0.95], [0.75, -0.55]].map(([x, y]) => [x * b, y * b]);
      const at = addP(pen.mid, [Math.sin(t * 0.3) * 0.3 * k, 0]);
      pen.line(rock, at, k, t * 0.05, true, ROCK, 1, 1.6);
      if ((t % 4) < 0.3) pen.dot(addP(at, [0.25 * k, -0.15 * k]), 2.5, PINK);
    },
  },
  {
    name: 'GLASS FIELD',
    tag: 'A PLACE · A NEW MINERAL',
    notes: [
      'Crystal rocks: <b>shots bounce off them</b> (careful who you hit).',
      'Mine them for a new, glassy fragment worth more.',
      'The shockwave shatters a crystal rock in one go.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.2;
      const rocks: [P, number][] = [[[-1.4, -0.5], 0.6], [[0.9, -0.7], 0.5], [[0.2, 0.8], 0.7], [[1.7, 0.6], 0.4]];
      for (const [c, r] of rocks) {
        const pts = poly(6, r, c[0]).map((p) => addP(p, c));
        pen.line(pts, pen.mid, k, 0, true, ICE, 0.9);
        pen.line([pts[0], pts[3]], pen.mid, k, 0, false, ICE, 0.3);
        pen.line([pts[1], pts[4]], pen.mid, k, 0, false, ICE, 0.3);
      }
      const ph = (t / 2) % 1;
      const path: P[] = [[-2.4, 0.4], [-0.1, 0.25], [0.6, -1.4]];
      const pos = ph < 0.6 ? addP(path[0], [(path[1][0] - path[0][0]) * (ph / 0.6), (path[1][1] - path[0][1]) * (ph / 0.6)]) : addP(path[1], [(path[2][0] - path[1][0]) * ((ph - 0.6) / 0.4), (path[2][1] - path[1][1]) * ((ph - 0.6) / 0.4)]);
      pen.dot(addP(pen.mid, [pos[0] * k, pos[1] * k]), 2.5, WHITE);
    },
  },
  {
    name: 'WAKE',
    tag: 'A TRAIL TO FOLLOW',
    notes: [
      'Something big came through here: a <b>trail of glitter</b>, fading.',
      'Follow it before it fades: to a derelict, a Seed, or a Hive at rest.',
      'Scan the trail on the way for a bonus (how fresh it is says how near).',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.45;
      for (let i = 0; i < 60; i++) {
        const u = i / 59;
        const p: P = [-1.6 + u * 3.4, Math.sin(u * 4 + 0.5) * 0.35];
        pen.dot(addP(pen.mid, [p[0] * k, p[1] * k]), 1.4, VIOLET, (1 - u) * (0.5 + 0.5 * Math.sin(t * 3 + i)));
      }
    },
  },
  {
    name: 'GHOST SIGNAL',
    tag: 'ON THE RADAR, NOT IN SPACE',
    notes: [
      'A ship on the radar where there\'s nothing to see.',
      'Or the other way round: a ship you <b>only see when it fires</b>.',
      'The scanner shows it; scan it to reveal it (and then it\'s a fight).',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.4;
      pen.line(poly(48, 1), pen.mid, k, 0, true, CYAN, 0.3);
      pen.line([[0, 0], pol(1, t)], pen.mid, k, 0, false, CYAN, 0.4);
      const b = pol(0.55, 0.8);
      const since = (((t - 0.8) % TAU) + TAU) % TAU;
      pen.dot(addP(pen.mid, [b[0] * k, b[1] * k]), 3, VIOLET, Math.max(0, 1 - since / 2));
      if ((t % 6) > 5.4) pen.parts(ALIENS[1].parts(t), addP(pen.mid, [b[0] * k, b[1] * k]), 0.12 * k, t, 0.6);
    },
  },
  {
    name: 'NEST',
    tag: 'HUNTER OR RESEARCHER',
    notes: [
      'A seed pod that rooted: a rock grown over, Motes circling it.',
      '<b>Shoot it</b> and the Motes come for you (hunter); <b>scan it</b> quietly for research (they notice slowly).',
      'Left alone, it sends Motes out into the field.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.3;
      const rock: P[] = [[1, 0], [0.6, 0.7], [-0.2, 0.85], [-0.85, 0.35], [-0.8, -0.45], [-0.1, -0.9], [0.65, -0.6]];
      pen.line(rock, pen.mid, k, 0, true, ROCK, 0.8, 1.4);
      for (let i = 0; i < 6; i++) pen.line(Array.from({ length: 6 }, (_, s) => pol(0.3 + s * 0.12, (i / 6) * TAU + 0.3 * Math.sin(s + t + i))), pen.mid, k, 0, false, GREEN, 0.6);
      for (let i = 0; i < 4; i++) pen.line(poly(3, 0.06, t * 3), addP(pen.mid, rot([1.35 * k, 0], t * 0.8 + i * 1.6)), k, 0, true, WHITE, 0.9, 1);
    },
  },
  {
    name: 'GRAVITY LENS',
    tag: 'BENDS SHOTS',
    notes: [
      'Nothing there, but the grid bends round it.',
      '<b>Shots and missiles curve</b> past it: trick shots round rocks, or your own shots coming back at you.',
      'Scan it from the ring where it bends most.',
    ],
    draw: (pen, t) => {
      const k = Math.min(pen.w, pen.h) * 0.5;
      const c: P = [Math.sin(t * 0.4) * 0.2, 0];
      const bend = (p: P): P => {
        const d: P = [p[0] - c[0], p[1] - c[1]];
        const r = Math.hypot(d[0], d[1]) + 0.05;
        const f = 0.08 / (r * r + 0.05);
        return [p[0] - d[0] * f, p[1] - d[1] * f];
      };
      for (let i = -6; i <= 6; i++) {
        pen.line(Array.from({ length: 40 }, (_, j) => bend([-1.6 + (j / 39) * 3.2, i * 0.15])), pen.mid, k, 0, false, CYAN, 0.25, 1);
        pen.line(Array.from({ length: 40 }, (_, j) => bend([i * 0.25, -1 + (j / 39) * 2])), pen.mid, k, 0, false, CYAN, 0.25, 1);
      }
    },
  },
];

// ---------- the line-up ----------

const lineup: Card = {
  name: 'THE LINE-UP, TO SCALE',
  tag: 'ALL TWELVE, WITH YOUR DART, STANDARD AND HULK (CYAN)',
  wide: true,
  notes: [
    'From a drone smaller than the Dart to a mothership about six Hulks across (a station is bigger still).',
    'The small ones come in numbers; the big ones are set pieces (a frigate mission, an invasion).',
  ],
  draw: (pen, t) => {
    const yours = [1, 2, 5];
    const items: { w: number; id?: number; al?: Alien }[] = [...yours.map((id) => ({ w: hullLength(id), id })), ...ALIENS.map((a) => ({ w: a.R * 2, al: a }))];
    const gap = 26;
    const total = items.reduce((s, it) => s + it.w, 0);
    const k = (pen.w - 40 - gap * (items.length - 1)) / total;
    let x = 20;
    const y = pen.h * 0.5;
    for (const it of items) {
      const cx = x + (it.w * k) / 2;
      if (it.id !== undefined) {
        pen.parts(hullParts(it.id), [cx, y], k, -Math.PI / 2);
        pen.text(HULLS.find((h) => h.id === it.id)!.name.replace(/CLASS \d\s+/, ''), [cx, y + pen.h * 0.4], CYAN, 9, 'center');
      } else if (it.al) {
        drawAlien(pen, it.al, [cx, y], k, t, 0);
        pen.text(it.al.name, [cx, y + pen.h * 0.4], '#9fb4cc', 9, 'center');
      }
      x += it.w * k + gap;
    }
  },
};

// ---------- the sheets ----------

const TWISTS: { title: string; items: string[] }[] = [
  {
    title: 'Unknown until scanned',
    items: [
      'The board says <b>UNKNOWN OBJECT</b>, not what it is; the scan reveals it ("SCAN COMPLETE: A CHIME"). You find out what you\'re dealing with when you get there.',
      'Researcher reputation tips the odds towards the stranger ones (the scratchpad: artifacts first, then black holes, rifts, anomalies).',
      'A nearby warning for each, like "GRAVITY WELL DETECTED": "SOMETHING IS WATCHING", "TIME DISTORTION DETECTED".',
    ],
  },
  {
    title: 'Ways a scan can be harder',
    items: [
      '<b>Windows:</b> progress only counts at certain moments (the Orrery lining up, between the Beacon\'s pulses).',
      '<b>Angles:</b> scan from several sides (the Lockbox), or only from the front (the Mirror).',
      '<b>Distance bands:</b> only within a ring (the Gravity Lens), or the closer the faster, but closer is dangerous (the Pulsar).',
      '<b>Order:</b> several parts, scanned in the right order (the Chime).',
      '<b>Decoys:</b> only one of them is real (the Echo).',
      '<b>It notices:</b> the longer you scan, the more it pushes back (the Beacon), or something else wakes (the Swarm, the Nest).',
    ],
  },
  {
    title: 'Ways collecting can be harder',
    items: [
      '<b>Resists the tractor</b> (the Knot): a tug of war.',
      '<b>Runs away</b> (the Shy One): approach slowly, or herd it.',
      '<b>Changes on the grapple:</b> heavier over time (the Seed Pod), keeps spinning (the Orrery), changes time round you (the Hourglass).',
      '<b>Has to be put together first</b> (the Shards).',
      '<b>Wanted by someone else:</b> aliens (the Aster) or pirates try to take it off you on the way back.',
    ],
  },
  {
    title: 'What you might get',
    items: [
      'A <b>bonus</b> (as the artifact recovery is now), a <b>follow-on job</b> (the Compass, a Lockbox key), or a <b>trap</b> (Motes out of the Lockbox, the Mirror\'s copy, a Derelict waking).',
      'A <b>short-lived gift</b> while you carry it: slow time, a stronger shield, the radar seeing further.',
      'A <b>new mineral</b> (the Glass Field) or salvage worth creds at any station.',
    ],
  },
  {
    title: 'Where they turn up',
    items: [
      'Not just floating in open space: <b>inside a rock</b> (shoot it free), <b>orbiting a black hole</b>, <b>drifting fast</b> like the comet, <b>in a pirate area</b> (guarded), <b>in a slow zone or an ion storm</b>.',
      'Clusters of rocks (the world sheet\'s "texture") as natural hiding places.',
    ],
  },
  {
    title: 'Lots of variety from a few pieces',
    items: [
      'Build artifacts from parts: <b>a look</b> (ring, knot, crystal, cube...) × <b>a motion</b> (spin, orbit, pulse, flicker) × <b>a behaviour</b> (shy, pushy, heavy, sticky...) × <b>a scan rule</b> (window, angles, order...). Six of each is over a thousand combinations.',
      'Keep the rules readable: a colour or motion always means the same thing (gold: valuable and fragile; violet: jumpy; green: alive), so players learn to read a new one.',
      'Names made from the parts: "A SHY ORRERY", "A HUMMING LATTICE".',
    ],
  },
  {
    title: 'Tying it to the aliens',
    items: [
      'The artifacts are <b>theirs</b>: carrying one can bring Tessers or an Aster after you (hunter work finds you).',
      'Scan data on alien ships (scan a Derelict, or a living alien ship, mid-fight) as research jobs.',
      'A Seed arriving through a rift as the big event: the rift is already in the game.',
      'Reputation: hunter for alien fights; researcher for their artifacts; rescuer for salvage from Derelicts.',
    ],
  },
  {
    title: 'How the aliens could look different (they stay white)',
    items: [
      'The standing rule: other ships are always white. The aliens differ by <b>shape</b> (radial, no front), <b>movement</b> (pulsed rim jets, no main engine; they move as well sideways as forwards), and <b>marks</b>.',
      'Proposed marks: violet jet flames (as drawn here), a violet diamond on the radar, and their own sound.',
      'Their jets fire in short pulses, a rhythm unlike your steady burns: you can hear and see an alien coming.',
    ],
  },
];

const SHEETS: { id: string; title: string; intro: string; cards?: Card[]; text?: typeof TWISTS }[] = [
  {
    id: 'aliens',
    title: 'ALIEN SHIPS',
    intro: `<h2>ALIEN SHIPS</h2>Twelve designs to pick from, smallest first. All <b>radially symmetrical</b>, with <b>no main engines</b>: just small identical jets round the rim, firing in short pulses (drawn moving about so you can see which jets push). No front, so they're as quick sideways as forwards and never need to turn to move; most spin. Your Standard is drawn in each, to scale. Names, sizes and roles are all proposals.`,
    cards: [lineup, ...ALIENS.map(alienCard)],
  },
  {
    id: 'artifacts',
    title: 'ARTIFACTS',
    intro: `<h2>ARTIFACTS TO SCAN AND COLLECT</h2>Twelve ideas. Each has <b>a look</b>, <b>a twist to the scan or the pick-up</b>, and sometimes a payoff or a sting. Today's strange artifact (a square and a triangle turning against each other, scan it, maybe recover it) would become one of many.`,
    cards: ARTIFACTS,
  },
  {
    id: 'strange',
    title: 'STRANGE THINGS',
    intro: `<h2>STRANGE THINGS IN SPACE</h2>Places, weather and things that aren't what they seem: some to scan, some to use, some to avoid. The black hole, anomaly and rift already in the game are this kind of thing.`,
    cards: PHENOMENA,
  },
  {
    id: 'twists',
    title: 'LESS PREDICTABLE',
    intro: `<h2>MAKING SCANNING AND COLLECTING LESS PREDICTABLE</h2>Thoughts to work from: ways to vary what you find, what it does, and what happens next.`,
    text: TWISTS,
  },
];

// ---------- the page ----------

const main = document.getElementById('main')!;
const tabs = document.getElementById('tabs')!;
/** Each card's drawing: its own clock, playing or not (a still card is drawn once, and again if the page resizes). */
interface Live {
  pen: Pen;
  draw: Draw;
  playing: boolean;
  t: number;
  drawn: boolean;
}
let pens: Live[] = [];
/** Where a still card is held: a moment with the jets firing. */
const STILL_T = 1.2;
addEventListener('resize', () => pens.forEach((p) => (p.drawn = false)));

function show(id: string): void {
  const sheet = SHEETS.find((s) => s.id === id) ?? SHEETS[0];
  [...tabs.children].forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.id === sheet.id));
  history.replaceState(null, '', `#${sheet.id}`);
  main.innerHTML = `<div class="intro">${sheet.intro}</div>`;
  pens = [];
  if (sheet.cards) {
    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const c of sheet.cards) {
      const el = document.createElement('div');
      el.className = `card${c.wide ? ' wide' : ''}`;
      const canvas = document.createElement('canvas');
      el.appendChild(canvas);
      const body = document.createElement('div');
      body.className = 'body';
      body.innerHTML = `<h3>${c.name}</h3><div class="tag">${c.tag}</div><ul>${c.notes.map((n) => `<li>${n}</li>`).join('')}</ul>`;
      el.appendChild(body);
      grid.appendChild(el);
      const live: Live = { pen: new Pen(canvas), draw: c.draw, playing: !c.still, t: c.still ? STILL_T : 0, drawn: false };
      pens.push(live);
      if (c.still) {
        const b = document.createElement('button');
        b.className = 'play';
        b.textContent = '▶ PLAY';
        b.addEventListener('click', () => {
          live.playing = !live.playing;
          live.drawn = false;
          b.textContent = live.playing ? '❚❚ PAUSE' : '▶ PLAY';
          b.classList.toggle('on', live.playing);
        });
        el.appendChild(b);
      }
    }
    main.appendChild(grid);
  }
  if (sheet.text) {
    const div = document.createElement('div');
    div.className = 'text';
    div.innerHTML = sheet.text.map((s) => `<section><h3>${s.title}</h3><ul>${s.items.map((i) => `<li>${i}</li>`).join('')}</ul></section>`).join('');
    main.appendChild(div);
  }
}

for (const s of SHEETS) {
  const b = document.createElement('button');
  b.textContent = s.title;
  b.dataset.id = s.id;
  b.addEventListener('click', () => show(s.id));
  tabs.appendChild(b);
}
show(location.hash.slice(1));

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (const p of pens) {
    if (!p.playing && p.drawn) continue;
    if (p.playing) p.t += dt;
    p.pen.begin();
    p.draw(p.pen, p.t);
    p.drawn = true;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
