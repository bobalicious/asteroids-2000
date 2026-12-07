// What jobs carry (DESIGN §8.3). A small package rides in the hold; everything else hangs off the grapple
// on a solid bar. Capture jobs go out and grab their object with the tractor beam; heavy packages leave the
// station already on the grapple. Names, weights, toughness and looks are placeholders.

export type TowKind = 'heavy' | 'satellite' | 'stranded' | 'element' | 'astronaut' | 'artifact' | 'comet';
export type CargoType = 'small' | 'data' | TowKind;

export interface CargoDef {
  name: string;
  /** Hangs off the grapple (otherwise it's in the hold). */
  towed: boolean;
  /** Found out in space and grabbed with the tractor beam (a capture job). */
  capture: boolean;
  /** Weight on the bar (the starter ship is 7). */
  mass: number;
  /** Pay multiplier for a job carrying it: the harder, the more it pays. */
  payFactor: number;
  /** Knocks it can take before it's destroyed (towed things only). */
  hp: number;
  /** Size (wu). */
  radius: number;
  /** What happens if a timed capture runs out before it's grappled, for the board: "OR IT EXPLODES". */
  fate: string;
  /** The same, said when it happens: "ASTRONAUT DEAD". */
  dead: string;
  /** Explodes (rather than breaking up) when its time runs out, even if not volatile. */
  explodesOnFate: boolean;
  /** Its outline: polylines in wu, drawn in its own frame. A leading `true` closes the shape. */
  lines: { closed: boolean; pts: [number, number][] }[];
}

const box = (hw: number, hh: number, x = 0, y = 0): [number, number][] => [
  [x - hw, y - hh],
  [x + hw, y - hh],
  [x + hw, y + hh],
  [x - hw, y + hh],
];
const ring = (r: number, n: number, x = 0, y = 0): [number, number][] =>
  Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r]);

export const CARGO: Record<CargoType, CargoDef> = {
  small: { name: 'SMALL PACKAGE', towed: false, capture: false, mass: 0, payFactor: 1, hp: 0, radius: 0, fate: '', dead: '', explodesOnFate: false, lines: [] },
  /** A scan job's results. */
  data: { name: 'SCAN DATA', towed: false, capture: false, mass: 0, payFactor: 1, hp: 0, radius: 0, fate: '', dead: '', explodesOnFate: false, lines: [] },
  heavy: {
    name: 'HEAVY PACKAGE',
    towed: true,
    capture: false,
    mass: 8,
    payFactor: 1,
    hp: 60,
    radius: 16,
    fate: 'IT IS LOST',
    dead: 'LOST',
    explodesOnFate: false,
    // A braced crate.
    lines: [
      { closed: true, pts: box(12, 12) },
      { closed: false, pts: [[-12, -12], [12, 12]] },
      { closed: false, pts: [[12, -12], [-12, 12]] },
    ],
  },
  satellite: {
    name: 'SATELLITE',
    towed: true,
    capture: true,
    mass: 6,
    payFactor: 1,
    hp: 40,
    radius: 22,
    fate: 'IT IS DESTROYED',
    dead: 'DESTROYED',
    explodesOnFate: false,
    // A body with two solar panels and a dish.
    lines: [
      { closed: true, pts: box(6, 6) },
      { closed: true, pts: box(6, 5, -14, 0) },
      { closed: true, pts: box(6, 5, 14, 0) },
      { closed: false, pts: [[-20, 0], [20, 0]] },
      { closed: false, pts: [[-4, -6], [0, -12], [4, -6]] },
    ],
  },
  stranded: {
    name: 'STRANDED SHIP',
    towed: true,
    capture: true,
    mass: 12,
    payFactor: 1,
    hp: 80,
    radius: 26,
    fate: 'IT EXPLODES',
    dead: 'EXPLODED',
    explodesOnFate: true,
    // A blunt little freighter, engines dark.
    lines: [
      { closed: true, pts: [[22, 0], [8, -12], [-18, -12], [-22, -6], [-22, 6], [-18, 12], [8, 12]] },
      { closed: false, pts: [[8, -12], [8, 12]] },
      { closed: true, pts: box(3, 4, -24, -6) },
      { closed: true, pts: box(3, 4, -24, 6) },
    ],
  },
  element: {
    name: 'RARE ELEMENT',
    towed: true,
    capture: true,
    mass: 3,
    payFactor: 1,
    hp: 30,
    radius: 10,
    fate: 'IT DISINTEGRATES',
    dead: 'DISINTEGRATED',
    explodesOnFate: false,
    // A crystal in a containment ring.
    lines: [
      { closed: true, pts: [[0, -8], [5, 0], [0, 8], [-5, 0]] },
      { closed: true, pts: ring(9, 12) },
    ],
  },
  astronaut: {
    name: 'ASTRONAUT',
    towed: true,
    capture: true,
    mass: 2,
    payFactor: 1,
    hp: 20,
    radius: 9,
    fate: 'THEY DIE',
    dead: 'DEAD',
    explodesOnFate: false,
    // A helmet, a pack and limbs.
    lines: [
      { closed: true, pts: ring(3.5, 10, 0, -5) },
      { closed: true, pts: box(3, 3.5, 0, 1.5) },
      { closed: false, pts: [[-3, -1], [-7, 3]] },
      { closed: false, pts: [[3, -1], [7, 3]] },
      { closed: false, pts: [[-2, 5], [-3, 9]] },
      { closed: false, pts: [[2, 5], [3, 9]] },
    ],
  },
  /** A scanned strange artifact, recovered for a bonus (DESIGN §8.4): not on the board itself. */
  artifact: {
    name: 'STRANGE ARTIFACT',
    towed: true,
    capture: false,
    mass: 4,
    payFactor: 1,
    hp: 50,
    radius: 24,
    fate: 'IT IS LOST',
    dead: 'LOST',
    explodesOnFate: false,
    // Its square and triangle, now still.
    lines: [
      { closed: true, pts: [[24, 0], [0, 24], [-24, 0], [0, -24]] },
      { closed: true, pts: ring(18, 3) },
    ],
  },
  /** Flies in a straight line, without turning, trailing its coma and tails (drawn by the renderer): harder, so it pays more. */
  comet: {
    name: 'COMET',
    towed: true,
    capture: true,
    mass: 8,
    payFactor: 2.5,
    hp: 60,
    radius: 18,
    fate: 'IT IS GONE',
    dead: 'GONE',
    explodesOnFate: false,
    // A lumpy icy nucleus with a crater or two.
    lines: [
      { closed: true, pts: [[18, 2], [12, 13], [-2, 17], [-14, 11], [-18, -2], [-10, -14], [4, -16], [14, -10]] },
      { closed: true, pts: ring(4, 7, 4, -5) },
      { closed: false, pts: [[-9, 3], [-4, 8], [2, 7]] },
    ],
  },
};

export const TOW_KINDS = (Object.keys(CARGO) as CargoType[]).filter((k) => CARGO[k].towed) as TowKind[];
export const CAPTURE_KINDS = TOW_KINDS.filter((k) => CARGO[k].capture);
