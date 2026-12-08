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
    // The original layout: a node with a docking capsule forward, a lab aft with radiators and a second port, and a truss of solar wings across.
    id: 0,
    name: 'KESTREL',
    at: [0.5, 0.55],
    turnDeg: 90,
    design: hub({
      fwd: mod(100, { end: dock() }),
      aft: mod(110, { left: radiator(), right: radiator(), end: dock() }, 40),
      left: wingTruss(240, solar()),
      right: wingTruss(240, solar()),
    }),
  },
  {
    // The largest: a long truss with two pairs of wings each side; a forward node with three ports, and an aft node with three more.
    id: 1,
    name: 'HALCYON',
    at: [0.64, 0.45],
    turnDeg: 200,
    design: hub({
      fwd: mod(200, { end: hub({ left: dock(), right: dock(), fwd: mod(50, { end: dock() }) }, 48) }),
      aft: mod(110, { end: mod(130, { left: radiator(), right: radiator(), end: hub({ left: dock(), right: dock(), fwd: mod(50, { end: dock() }) }, 48) }) }, 44),
      left: wingTruss(340, solar(120, 80), true),
      right: wingTruss(340, solar(120, 80), true),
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
    // A long spine: a forward node with radiators and a port, a truss aft carrying four wings and a module at its tail with a second port.
    id: 3,
    name: 'TALOS',
    at: [0.88, 0.86],
    turnDeg: 300,
    design: hub({
      fwd: mod(60, { end: hub({ fwd: dock(), left: radiator(), right: radiator() }, 40) }),
      aft: truss(300, { midL: solar(), midR: solar(), endL: solar(), endR: solar(), end: mod(70, { end: dock() }) }),
      left: mod(60),
      right: mod(60),
    }),
  },
  {
    // A cross with five ports: a forward node with three, modules to each side ending in a port, and a wing truss aft.
    id: 4,
    name: 'VESPER',
    at: [0.1, 0.7],
    turnDeg: 140,
    design: hub({
      fwd: mod(110, { end: hub({ fwd: dock(), left: dock(), right: dock() }, 40) }),
      left: mod(90, { end: dock() }),
      right: mod(90, { end: dock() }),
      aft: truss(190, { endL: solar(), endR: solar(), end: mod(60, { left: radiator(), right: radiator() }) }),
    }),
  },
];

/** Where a new game starts: just outside this station's shield, facing its first docking port. */
export const HOME_STATION = 0;
