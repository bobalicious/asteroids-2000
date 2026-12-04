// The one fixed ship for the "find the fun" phase: geometry only.
// Its handling numbers (mass, thrust) live in sim/tuning.ts so they can be tuned live.
//
// Ship-local coordinates: +x = forward (nose), +y = right (screen y is down).

export type Channel = 'fwd' | 'rev' | 'strafeL' | 'strafeR' | 'rotL' | 'rotR';
export type ColorRole = 'hull' | 'cockpit' | 'engine' | 'weapon';
export type Pt = [number, number];

export interface ShapeDef {
  pts: Pt[];
  closed?: boolean;
  color: ColorRole;
  /** Index into SHIP_NOZZLES: this part belongs to that engine and vanishes when it is destroyed. */
  engine?: number;
}

export interface NozzleDef {
  at: Pt;
  /** Exhaust direction (where the flame points). */
  dir: Pt;
  /** Control channels that make this nozzle fire. */
  channels: Channel[];
  size: number;
  kind: 'main' | 'rcs';
}

const box = (x0: number, y0: number, x1: number, y1: number, color: ColorRole): ShapeDef => ({
  pts: [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ],
  closed: true,
  color,
});
const nub = (x: number, y: number, engine: number): ShapeDef => ({ ...box(x - 1.2, y - 1, x + 1.2, y + 1, 'engine'), engine });

/** Drawing/collision scale applied to everything below. */
export const SHIP_SCALE = 1.6;

export const SHIP_SHAPES: ShapeDef[] = [
  // hull
  { pts: [[20, 0], [-12, -13], [-7, -5], [-7, 5], [-12, 13]], closed: true, color: 'hull' },
  // cockpit
  { pts: [[9, 0], [1, -3], [1, 3]], closed: true, color: 'cockpit' },
  // main engine bell
  { pts: [[-7, -3], [-11, -4.5], [-11, 4.5], [-7, 3]], color: 'engine', engine: 0 },
  // retro pods
  { ...box(9, -5.6, 14, -4, 'engine'), engine: 1 },
  { ...box(9, 4, 14, 5.6, 'engine'), engine: 2 },
  // RCS nubs
  nub(4, -7.3, 3),
  nub(-9, -12.2, 4),
  nub(4, 7.3, 5),
  nub(-9, 12.2, 6),
  // gun
  { pts: [[18, -1.3], [27, -1.3]], color: 'weapon' },
  { pts: [[18, 1.3], [27, 1.3]], color: 'weapon' },
  { pts: [[27, -2.2], [27, 2.2]], color: 'weapon' },
];

export const SHIP_COLLIDER: Pt[] = [
  [20, 0],
  [-12, -13],
  [-12, 13],
];

export const SHIP_MUZZLE: Pt = [28, 0];

/** Each nozzle is one engine: it can be destroyed on its own (DESIGN §5.10). */
export const SHIP_NOZZLES: NozzleDef[] = [
  { at: [-11, 0], dir: [-1, 0], channels: ['fwd'], size: 1, kind: 'main' },
  { at: [14, -4.8], dir: [1, 0], channels: ['rev'], size: 1, kind: 'rcs' },
  { at: [14, 4.8], dir: [1, 0], channels: ['rev'], size: 1, kind: 'rcs' },
  { at: [4, -8.3], dir: [0, -1], channels: ['strafeR', 'rotR'], size: 1, kind: 'rcs' },
  { at: [-9, -13.2], dir: [0, -1], channels: ['strafeR', 'rotL'], size: 1, kind: 'rcs' },
  { at: [4, 8.3], dir: [0, 1], channels: ['strafeL', 'rotL'], size: 1, kind: 'rcs' },
  { at: [-9, 13.2], dir: [0, 1], channels: ['strafeL', 'rotR'], size: 1, kind: 'rcs' },
];
