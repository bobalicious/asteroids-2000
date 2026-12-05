// The stations (DESIGN §7.6). Fixed places, so every game's map is the same. Add more by adding rows.
// `at` is a fraction of the world's size (0..1 on each axis), so the map scales with the world.
// `turnDeg` turns the whole station (0 = as designed, 90 = a quarter turn clockwise on screen).
// `design` is the station's shape, as a tree of parts (see sim/stationParts.ts); its first docking port
// is the one a new game starts in front of.
// Names, positions and designs are placeholders.

import type { PartSpec } from '../sim/stationParts';

export interface StationDef {
  id: number;
  name: string;
  at: [number, number];
  turnDeg: number;
  design: PartSpec;
}

// Shorthands for writing designs.
const hub = (at: PartSpec['at'] = {}, width?: number): PartSpec => ({ part: 'hub', width, at });
const mod = (len: number, at: PartSpec['at'] = {}, width?: number): PartSpec => ({ part: 'module', len, width, at });
const truss = (len: number, at: PartSpec['at'] = {}): PartSpec => ({ part: 'truss', len, at });
const solar = (len?: number, width?: number): PartSpec => ({ part: 'solar', len, width });
const radiator = (len?: number): PartSpec => ({ part: 'radiator', len });
const dock = (): PartSpec => ({ part: 'dock' });
/** A truss with a pair of solar wings near its end (and optionally another pair at its middle). */
const wingTruss = (len: number, wing: PartSpec, mid = false): PartSpec =>
  truss(len, { endL: wing, endR: wing, ...(mid ? { midL: wing, midR: wing } : {}) });

export const STATIONS: StationDef[] = [
  {
    // The original layout: a node with a docking capsule forward, a lab aft with radiators, and a truss of solar wings across.
    id: 0,
    name: 'KESTREL',
    at: [0.5, 0.55],
    turnDeg: 90,
    design: hub({
      fwd: mod(88, { end: dock() }),
      aft: mod(80, { left: radiator(), right: radiator() }, 40),
      left: wingTruss(208, solar()),
      right: wingTruss(208, solar()),
    }),
  },
  {
    // Large: a long truss with two pairs of wings each side, and a forward node with two side ports.
    id: 1,
    name: 'HALCYON',
    at: [0.64, 0.45],
    turnDeg: 200,
    design: hub({
      fwd: mod(170, { end: hub({ left: dock(), right: dock(), fwd: radiator(56) }, 48) }),
      aft: mod(96, { end: mod(70, { left: radiator(), right: radiator() }) }, 44),
      left: wingTruss(300, solar(120, 80), true),
      right: wingTruss(300, solar(120, 80), true),
    }, 64),
  },
  {
    // Small: a single core module with wings straight off it and a port on the nose.
    id: 2,
    name: 'MERIDIAN',
    at: [0.28, 0.3],
    turnDeg: 30,
    design: hub({
      fwd: dock(),
      aft: mod(70, { left: solar(90, 56), right: solar(90, 56) }),
      left: radiator(),
      right: radiator(),
    }, 44),
  },
  {
    // A long spine: a forward node with radiators and a port, a truss aft carrying four wings and a module at its tail.
    id: 3,
    name: 'TALOS',
    at: [0.88, 0.86],
    turnDeg: 300,
    design: hub({
      fwd: mod(60, { end: hub({ fwd: dock(), left: radiator(), right: radiator() }, 40) }),
      aft: truss(280, { midL: solar(), midR: solar(), endL: solar(), endR: solar(), end: mod(60) }),
      left: mod(50),
      right: mod(50),
    }),
  },
  {
    // A cross with three ports: modules forward and to each side, each ending in a port, and a wing truss aft.
    id: 4,
    name: 'VESPER',
    at: [0.1, 0.7],
    turnDeg: 140,
    design: hub({
      fwd: mod(80, { end: dock() }),
      left: mod(70, { end: dock() }),
      right: mod(70, { end: dock() }),
      aft: truss(150, { endL: solar(), endR: solar(), end: mod(50, { left: radiator(), right: radiator() }) }),
    }),
  },
];

/** Where a new game starts: just outside this station's shield, facing its first docking port. */
export const HOME_STATION = 0;
