// The hulls you can fly (DESIGN §5.11). Class 1 is small, light, quick and fragile; Class 5 is a big,
// heavy hulk with more manoeuvring jets and much more hull, but slow to get moving and to turn.
// Shapes and sizes follow from that. Class 2 is the ship you start with.
//
// Ship-local coordinates: +x = forward (nose), +y = right. Drawn at SHIP_SCALE.

import type { Channel, NozzleDef, Pt, ShapeDef } from './shipDef';

export interface HullDef {
  id: number;
  /** Placeholder names: see DESIGN §5.11. */
  name: string;
  blurb: string;
  /** Creds at the shipyard (placeholder prices). */
  price: number;
  mass: number;
  /** Moment of inertia = mass × inertiaK (bigger hulls spread their mass further out). */
  inertiaK: number;
  hullMax: number;
  /**
   * Full shield. The bigger hulls (Classes 3–5) have a quarter of their hull strength moved onto the shield
   * (DESIGN §5.11): the same total, more of it with the shield up.
   */
  shieldMax: number;
  /** Handling, as accelerations with every engine working: wu/s² and °/s². */
  accel: { fwd: number; rev: number; strafe: number; turn: number };
  shapes: ShapeDef[];
  collider: Pt[];
  /** Hardpoints for weapons and equipment, front to back (DESIGN §5.11). Fitted items point forward. */
  hardpoints: Pt[];
  nozzles: NozzleDef[];
}

// ---- building blocks ----
const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const nubPts = (x: number, y: number): Pt[] => box(x - 1.2, y - 1, x + 1.2, y + 1);

interface EngineSpec {
  name: string;
  at: Pt;
  dir: Pt;
  channels: Channel[];
  kind: 'main' | 'rcs';
  size?: number;
  /** The engine's drawn part. */
  part: Pt[];
  closed?: boolean;
}

const main = (name: string, x: number, y: number, hw: number, len: number, size = 1): EngineSpec => ({
  name,
  at: [x - len, y],
  dir: [-1, 0],
  channels: ['fwd'],
  kind: 'main',
  size,
  part: [
    [x, y - hw],
    [x - len, y - hw * 1.5],
    [x - len, y + hw * 1.5],
    [x, y + hw],
  ],
});
const retro = (side: 'L' | 'R', x0: number, x1: number, y: number): EngineSpec => ({
  name: `RETRO JET ${side}`,
  at: [x1, y],
  dir: [1, 0],
  channels: ['rev'],
  kind: 'rcs',
  part: box(x0, y - 0.8, x1, y + 0.8),
  closed: true,
});
/**
 * Side manoeuvring jets, front to back on each side. The front and rear pairs also turn the ship;
 * any in between only strafe.
 */
const sideJets = (xs: number[], edgeY: (x: number) => number): EngineSpec[] => {
  const out: EngineSpec[] = [];
  for (const side of ['L', 'R'] as const) {
    const sy = side === 'L' ? -1 : 1;
    xs.forEach((x, i) => {
      const strafe: Channel = side === 'L' ? 'strafeR' : 'strafeL'; // a left-side jet pushes the ship right
      const channels: Channel[] = [strafe];
      const front = i === 0;
      const rear = i === xs.length - 1;
      if (front) channels.push(side === 'L' ? 'rotR' : 'rotL');
      if (rear) channels.push(side === 'L' ? 'rotL' : 'rotR');
      const y = sy * (edgeY(x) + 1);
      out.push({ name: `MANOEUVRING JET ${i + 1} ${side}`, at: [x, y + sy * 1], dir: [0, sy], channels, kind: 'rcs', part: nubPts(x, y), closed: true });
    });
  }
  return out;
};

function hull(def: Omit<HullDef, 'shapes' | 'nozzles'> & { body: ShapeDef[]; engines: EngineSpec[]; extras?: ShapeDef[] }): HullDef {
  const { body, engines, extras = [], ...rest } = def;
  return {
    ...rest,
    shapes: [...body, ...engines.map((e, i) => ({ pts: e.part, closed: e.closed, color: 'engine' as const, engine: i })), ...extras],
    nozzles: engines.map((e) => ({ name: e.name, at: e.at, dir: e.dir, channels: e.channels, size: e.size ?? 1, kind: e.kind })),
  };
}

/** Linear edge helper: |y| along a hull edge from (x0,y0) to (x1,y1). */
const edge = (x0: number, y0: number, x1: number, y1: number) => (x: number) => Math.abs(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0));

export const HULLS: HullDef[] = [
  hull({
    id: 1,
    name: 'CLASS 1  DART',
    blurb: 'Small, light and quick. Takes very little damage.',
    price: 150,
    mass: 4,
    inertiaK: 200,
    hullMax: 25,
    shieldMax: 100,
    accel: { fwd: 380, rev: 140, strafe: 100, turn: 320 },
    body: [
      { pts: [[16, 0], [-10, -8], [-6, -2], [-6, 2], [-10, 8]], closed: true, color: 'hull' },
      { pts: [[8, 0], [2, -2], [2, 2]], closed: true, color: 'cockpit' },
    ],
    collider: [[16, 0], [-10, -8], [-10, 8]],
    hardpoints: [[13, 0]],
    engines: [
      main('MAIN ENGINE', -6, 0, 1.6, 3),
      retro('L', 6, 10, -3.6),
      retro('R', 6, 10, 3.6),
      ...sideJets([3, -8], edge(16, 0, -10, 8)),
    ],
  }),
  hull({
    id: 2,
    name: 'CLASS 2  STANDARD',
    blurb: 'The all-rounder you start in.',
    price: 100,
    mass: 7,
    inertiaK: 350,
    hullMax: 50,
    shieldMax: 100,
    accel: { fwd: 296, rev: 104, strafe: 74, turn: 236 },
    body: [
      { pts: [[20, 0], [-12, -13], [-7, -5], [-7, 5], [-12, 13]], closed: true, color: 'hull' },
      { pts: [[9, 0], [1, -3], [1, 3]], closed: true, color: 'cockpit' },
    ],
    collider: [[20, 0], [-12, -13], [-12, 13]],
    hardpoints: [[2, -4.6], [2, 4.6]],
    engines: [
      main('MAIN ENGINE', -7, 0, 3, 4),
      retro('L', 9, 14, -4.8),
      retro('R', 9, 14, 4.8),
      ...sideJets([4, -9], edge(20, 0, -12, 13)),
    ],
  }),
  hull({
    id: 3,
    name: 'CLASS 3  CORVETTE',
    blurb: 'Bigger and tougher, with an extra pair of strafing jets.',
    price: 300,
    mass: 12,
    inertiaK: 520,
    hullMax: 60,
    shieldMax: 120,
    accel: { fwd: 230, rev: 88, strafe: 66, turn: 175 },
    body: [
      { pts: [[22, 0], [10, -9], [-14, -14], [-18, -8], [-18, 8], [-14, 14], [10, 9]], closed: true, color: 'hull' },
      { pts: [[14, 0], [6, -3.5], [6, 3.5]], closed: true, color: 'cockpit' },
      { pts: [[4, -6], [-12, -9]], color: 'hull' },
      { pts: [[4, 6], [-12, 9]], color: 'hull' },
    ],
    collider: [[22, 0], [10, -9], [-14, -14], [-18, -8], [-18, 8], [-14, 14], [10, 9]],
    hardpoints: [[6, -7.5], [6, 7.5]],
    engines: [
      main('MAIN ENGINE', -18, 0, 3.5, 5, 1.2),
      retro('L', 12, 17, -6.5),
      retro('R', 12, 17, 6.5),
      ...sideJets([8, -3, -15], edge(10, 9, -14, 14)),
    ],
  }),
  hull({
    id: 4,
    name: 'CLASS 4  GUNSHIP',
    blurb: 'Heavy and armoured. Plenty of jets, but slow to turn.',
    price: 600,
    mass: 20,
    inertiaK: 760,
    hullMax: 90,
    shieldMax: 130,
    accel: { fwd: 170, rev: 68, strafe: 58, turn: 125 },
    body: [
      { pts: [[26, 0], [16, -10], [-10, -17], [-24, -17], [-28, -10], [-28, 10], [-24, 17], [-10, 17], [16, 10]], closed: true, color: 'hull' },
      { pts: [[18, 0], [9, -4], [9, 4]], closed: true, color: 'cockpit' },
      { pts: [[10, -8], [-20, -12], [-20, 12], [10, 8]], color: 'hull' },
    ],
    collider: [[26, 0], [16, -10], [-10, -17], [-24, -17], [-28, -10], [-28, 10], [-24, 17], [-10, 17], [16, 10]],
    hardpoints: [[6, -10.5], [6, 10.5]],
    engines: [
      main('MAIN ENGINE', -28, 0, 4.5, 6, 1.4),
      retro('L', 16, 22, -8),
      retro('R', 16, 22, 8),
      ...sideJets([14, 2, -12, -24], (x) => (x > -10 ? edge(16, 10, -10, 17)(x) : 17)),
    ],
  }),
  hull({
    id: 5,
    name: 'CLASS 5  HULK',
    blurb: 'Huge, with twin main engines. Takes a beating; handles like a barge.',
    price: 1000,
    mass: 34,
    inertiaK: 1100,
    hullMax: 135,
    shieldMax: 145,
    accel: { fwd: 120, rev: 50, strafe: 48, turn: 85 },
    body: [
      { pts: [[30, 0], [22, -12], [0, -20], [-26, -22], [-36, -14], [-36, 14], [-26, 22], [0, 20], [22, 12]], closed: true, color: 'hull' },
      { pts: [[22, 0], [12, -5], [12, 5]], closed: true, color: 'cockpit' },
      { pts: [[14, -9], [-28, -14], [-28, 14], [14, 9]], closed: true, color: 'hull' },
      { pts: [[-4, -14], [-4, 14]], color: 'hull' },
    ],
    collider: [[30, 0], [22, -12], [0, -20], [-26, -22], [-36, -14], [-36, 14], [-26, 22], [0, 20], [22, 12]],
    hardpoints: [[26, 0], [6, -13], [6, 13]],
    engines: [
      main('MAIN ENGINE L', -36, -8, 3.5, 6, 1.3),
      main('MAIN ENGINE R', -36, 8, 3.5, 6, 1.3),
      retro('L', 22, 28, -9),
      retro('R', 22, 28, 9),
      ...sideJets([18, 6, -8, -20, -31], (x) => (x > 0 ? edge(22, 12, 0, 20)(x) : x > -26 ? edge(0, 20, -26, 22)(x) : edge(-26, 22, -36, 14)(x))),
    ],
  }),
];

export const STARTER_HULL = HULLS[1];
