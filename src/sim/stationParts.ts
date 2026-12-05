// Stations built from parts (DESIGN §7.6).
//
// A station design is a tree of parts. Each part has named sockets; a child plugs into one of its
// parent's sockets and is placed at it, facing out of it. assemble() walks the tree and composes every
// part's pieces into one layout: collision shapes, line drawing, lights, thrusters and docking ports.
//
// A design is plain data (PartSpec), so a generator can build one from a seed later: pick a part for each
// socket with a seeded random number, and the result goes through the same assemble().
//
// To add a part kind: add it to PartKind and give it a builder in KINDS. Its geometry is in its own frame:
// it attaches at the origin and extends along +x, away from whatever it's plugged into.
// The part kinds and their sizes are placeholders.

import { type V, add, fromAngle, rotate, vec } from '../core/vec';
import { boundingRadius } from './body';

export type PartKind = 'hub' | 'module' | 'truss' | 'solar' | 'radiator' | 'dock';

/** One part in a design, with what's plugged into its sockets. */
export interface PartSpec {
  part: PartKind;
  /** Length along the part (wu); each kind has a default. */
  len?: number;
  /** Width across the part (wu); each kind has a default. */
  width?: number;
  /** Children, by the name of the socket they plug into. */
  at?: Partial<Record<string, PartSpec>>;
}

/** How a line is drawn: the renderer turns roles into colours. */
export type StrokeRole = 'frame' | 'light' | 'panel' | 'grid' | 'radiator' | 'glow';
export interface Stroke {
  pts: V[];
  closed: boolean;
  role: StrokeRole;
  width: number;
}
/** Point lights: lit windows (twinkle) and navigation beacons (blink). */
export interface Lamp {
  at: V;
  kind: 'window' | 'beacon';
}
/** A docking port: the mouth, and the direction it faces out of the station. */
export interface Port {
  at: V;
  angle: number;
}
/** A station-keeping thruster: where it sits and which way its exhaust points. */
export interface Thruster {
  at: V;
  dir: V;
}

interface Socket {
  at: V;
  angle: number;
  /** A thruster sits here when nothing is plugged in. */
  thruster?: boolean;
}

interface PartGeom {
  solids: V[][];
  strokes: Stroke[];
  lamps: Lamp[];
  ports: Port[];
  sockets: Record<string, Socket>;
  /** The part's centre, in its own frame: the root part's centre sits at the station's centre. */
  centre?: V;
}

/** The assembled station, in station-local coordinates (wu). */
export interface StationLayout {
  /** Convex shapes for collisions. */
  solids: V[][];
  strokes: Stroke[];
  lamps: Lamp[];
  ports: Port[];
  thrusters: Thruster[];
  /** Furthest point of the structure from the centre. */
  extent: number;
}

// ---------- the part kinds ----------
const rect = (x0: number, y0: number, x1: number, y1: number): V[] => [vec(x0, y0), vec(x1, y0), vec(x1, y1), vec(x0, y1)];
const circle = (c: V, r: number, n: number): V[] => Array.from({ length: n }, (_, i) => add(c, fromAngle((i / n) * Math.PI * 2, r)));
const line = (pts: V[], role: StrokeRole, width: number, closed = false): Stroke => ({ pts, closed, role, width });
const UP = -Math.PI / 2;
const DOWN = Math.PI / 2;

const KINDS: Record<PartKind, (spec: PartSpec) => PartGeom> = {
  /** A round node joining modules: sockets on all four sides. */
  hub: (spec) => {
    const r = (spec.width ?? 56) / 2;
    const c = vec(r, 0);
    return {
      centre: c,
      solids: [circle(c, r, 8)],
      strokes: [line(circle(c, r, 20), 'frame', 1.8, true), line(circle(c, r * 0.36, 12), 'glow', 1.2, true)],
      lamps: [],
      ports: [],
      sockets: {
        fwd: { at: vec(2 * r, 0), angle: 0 },
        left: { at: vec(r, -r), angle: UP },
        right: { at: vec(r, r), angle: DOWN },
        // Only free on the root hub; any other hub is attached by this side.
        aft: { at: vec(0, 0), angle: Math.PI },
      },
    };
  },

  /** A pressurised module: a cylinder with rounded ends and a row of lit windows. */
  module: (spec) => {
    const L = spec.len ?? 80;
    const hw = (spec.width ?? 38) / 2;
    const pts: V[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / 8;
      pts.push(vec(L - hw * 0.5 + Math.cos(a) * hw * 0.5, Math.sin(a) * hw));
    }
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI / 2 + (Math.PI * i) / 8;
      pts.push(vec(hw * 0.5 + Math.cos(a) * hw * 0.5, Math.sin(a) * hw));
    }
    const lamps: Lamp[] = [];
    for (let x = 16; x < L - 12; x += 12) lamps.push({ at: vec(x, 0), kind: 'window' });
    return {
      solids: [rect(0, -hw, L, hw)],
      strokes: [line(pts, 'frame', 1.8, true)],
      lamps,
      ports: [],
      sockets: {
        end: { at: vec(L, 0), angle: 0, thruster: true },
        left: { at: vec(L / 2, -hw), angle: UP },
        right: { at: vec(L / 2, hw), angle: DOWN },
      },
    };
  },

  /** An open lattice beam: twin rails with zig-zag bracing. Sockets for panels near its end and at its middle. */
  truss: (spec) => {
    const L = spec.len ?? 200;
    const hw = (spec.width ?? 14) / 2;
    const zig: V[] = [];
    for (let x = 0, k = 0; x <= L; x += 14, k++) zig.push(vec(x, k % 2 ? hw : -hw));
    return {
      solids: [rect(0, -hw, L, hw)],
      strokes: [line([vec(0, -hw), vec(L, -hw)], 'frame', 1.4), line([vec(0, hw), vec(L, hw)], 'frame', 1.4), line(zig, 'frame', 1)],
      lamps: [],
      ports: [],
      sockets: {
        end: { at: vec(L, 0), angle: 0, thruster: true },
        endL: { at: vec(L - 38, -hw), angle: UP },
        endR: { at: vec(L - 38, hw), angle: DOWN },
        midL: { at: vec(L / 2, -hw), angle: UP },
        midR: { at: vec(L / 2, hw), angle: DOWN },
      },
    };
  },

  /** A solar-panel wing on a short mast: a frame with a grid of cells and a beacon at the tip. */
  solar: (spec) => {
    const L = spec.len ?? 104;
    const hw = (spec.width ?? 76) / 2;
    const x0 = Math.min(14, L * 0.2);
    const cols = Math.max(2, Math.round((L - x0) / 17));
    const rows = 3;
    const strokes: Stroke[] = [line([vec(0, 0), vec(x0, 0)], 'frame', 1.2), line(rect(x0, -hw, L, hw), 'panel', 1.6, true)];
    for (let c = 1; c < cols; c++) {
      const x = x0 + ((L - x0) * c) / cols;
      strokes.push(line([vec(x, -hw), vec(x, hw)], 'grid', 1));
    }
    for (let r = 1; r < rows; r++) {
      const y = -hw + (2 * hw * r) / rows;
      strokes.push(line([vec(x0, y), vec(L, y)], 'grid', 1));
    }
    return {
      solids: [rect(x0, -hw, L, hw)],
      strokes,
      lamps: [{ at: vec(L, hw), kind: 'beacon' }],
      ports: [],
      sockets: { tip: { at: vec(L, 0), angle: 0, thruster: true } },
    };
  },

  /** A radiator: a pair of fins. */
  radiator: (spec) => {
    const L = spec.len ?? 42;
    const hw = (spec.width ?? 24) / 2;
    return {
      solids: [rect(0, -hw, L, hw)],
      strokes: [line([vec(0, -hw), vec(L, -hw), vec(L, hw), vec(0, hw)], 'radiator', 1.1), line([vec(0, 0), vec(L, 0)], 'radiator', 1)],
      lamps: [],
      ports: [],
      sockets: {},
    };
  },

  /** A docking adapter: a short cone ending in a docking port. */
  dock: (spec) => {
    const L = spec.len ?? 16;
    return {
      solids: [rect(0, -14, L, 14)],
      strokes: [line([vec(0, -14), vec(L, -11), vec(L, 11), vec(0, 14)], 'light', 1.6)],
      lamps: [],
      ports: [{ at: vec(L, 0), angle: 0 }],
      sockets: {},
    };
  },
};

// ---------- assembly ----------
/** Build a station's layout from its design. Throws on a socket the part doesn't have. */
export function assemble(root: PartSpec): StationLayout {
  const out: StationLayout = { solids: [], strokes: [], lamps: [], ports: [], thrusters: [], extent: 0 };

  const place = (spec: PartSpec, at: V, angle: number) => {
    const g = KINDS[spec.part](spec);
    const tf = (p: V) => add(at, rotate(p, angle));
    out.solids.push(...g.solids.map((s) => s.map(tf)));
    out.strokes.push(...g.strokes.map((s) => ({ ...s, pts: s.pts.map(tf) })));
    out.lamps.push(...g.lamps.map((l) => ({ ...l, at: tf(l.at) })));
    out.ports.push(...g.ports.map((p) => ({ at: tf(p.at), angle: angle + p.angle })));
    for (const name of Object.keys(spec.at ?? {})) {
      if (!g.sockets[name]) throw new Error(`station part '${spec.part}' has no socket '${name}' (has: ${Object.keys(g.sockets).join(', ')})`);
    }
    for (const [name, s] of Object.entries(g.sockets)) {
      const child = spec.at?.[name];
      if (child) place(child, tf(s.at), angle + s.angle);
      else if (s.thruster) out.thrusters.push({ at: tf(s.at), dir: fromAngle(angle + s.angle) });
    }
  };

  // The root part's centre goes at the station's centre.
  const centre = KINDS[root.part](root).centre ?? vec();
  place(root, vec(-centre.x, -centre.y), 0);
  out.extent = Math.max(...out.solids.map((s) => boundingRadius(s)));
  if (out.ports.length === 0) throw new Error('a station needs at least one docking port');
  return out;
}
