// Weapons and equipment that fit on a hull's hardpoints (DESIGN §5.11, §6).
// Shapes are drawn at the hardpoint, pointing forward (+x), in ship-local units before SHIP_SCALE.
// Handling numbers (damage, speeds, cooldowns, prices) live in sim/tuning.ts `weapons` so they can be tuned live.

import type { Pt } from './shipDef';

export type WeaponKind = 'pea' | 'rapid' | 'missile' | 'homing' | 'shockwave' | 'tractor' | 'scanner' | 'pod';

export interface WeaponDef {
  kind: WeaponKind;
  name: string;
  /** Short name for the HUD. */
  short: string;
  blurb: string;
  /** Equipment (the tractor beam) fits a hardpoint but isn't a weapon. */
  weapon: boolean;
  /** Uses ammo bought at the Armoury (the shockwave runs on a cooldown, the tractor on nothing). */
  ammo: boolean;
  /** Outline at the hardpoint. */
  shape: { pts: Pt[]; closed?: boolean }[];
  /** Where shots leave, ahead of the hardpoint. */
  muzzle: number;
}

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

export const WEAPONS: Record<WeaponKind, WeaponDef> = {
  pea: {
    kind: 'pea',
    name: 'CANNON',
    short: 'CANNON',
    blurb: 'One shot per press. Cheap, precise.',
    weapon: true,
    ammo: true,
    shape: [{ pts: [[-1, -0.7], [5, -0.7]] }, { pts: [[-1, 0.7], [5, 0.7]] }, { pts: [[5, -1.2], [5, 1.2]] }],
    muzzle: 6,
  },
  rapid: {
    kind: 'rapid',
    name: 'RAPID CANNON',
    short: 'RAPID',
    blurb: 'Hold to fire a stream of lighter shots. Uses cannon ammo, and eats it.',
    weapon: true,
    ammo: true,
    shape: [
      { pts: box(-2, -1.6, 0, 1.6), closed: true },
      { pts: [[0, -1.1], [5, -1.1]] },
      { pts: [[0, 0], [6, 0]] },
      { pts: [[0, 1.1], [5, 1.1]] },
    ],
    muzzle: 7,
  },
  missile: {
    kind: 'missile',
    name: 'MISSILE LAUNCHER',
    short: 'MISSILE',
    blurb: 'Powered missiles that explode with an area effect. Kicks the ship back, and the blast can hurt you.',
    weapon: true,
    ammo: true,
    shape: [{ pts: box(-3, -1.6, 3, 1.6), closed: true }, { pts: [[3, -1.6], [5, 0], [3, 1.6]] }],
    muzzle: 6,
  },
  homing: {
    kind: 'homing',
    name: 'HOMING MISSILES',
    short: 'HOMING',
    blurb: 'Lock a target in the cone ahead (LEFT SHIFT), then fire. Smaller blast; the lock runs out after a while.',
    weapon: true,
    ammo: true,
    shape: [
      { pts: box(-3, -1.4, 2, 1.4), closed: true },
      { pts: [[2, -1.4], [4, -0.6], [4, 0.6], [2, 1.4]] },
      { pts: [[-1, -2.4], [1, -2.4]] },
      { pts: [[-1, 2.4], [1, 2.4]] },
    ],
    muzzle: 5,
  },
  shockwave: {
    kind: 'shockwave',
    name: 'SHOCKWAVE',
    short: 'SHOCKWAVE',
    blurb: 'A cone-shaped wave that shoves everything ahead away and damages it up close. Recharges; no ammo.',
    weapon: true,
    ammo: false,
    shape: [{ pts: [[-1, 0], [1.2, 0]] }, { pts: [[3.2, -3], [1.8, -1.6], [1.2, 0], [1.8, 1.6], [3.2, 3]] }],
    muzzle: 3,
  },
  tractor: {
    kind: 'tractor',
    name: 'TRACTOR BEAM',
    short: 'TRACTOR',
    blurb: 'Equipment, not a weapon. Point it at a fragment and hold FIRE to pull it in.',
    weapon: false,
    ammo: false,
    shape: [
      { pts: [[-1, 0], [0.6, 0]] },
      { pts: [[0.6, 0], [1.4, -1.4], [3, -1.4], [3.8, 0], [3, 1.4], [1.4, 1.4]], closed: true },
    ],
    muzzle: 4,
  },
  scanner: {
    kind: 'scanner',
    name: 'SCANNER',
    short: 'SCANNER',
    blurb: 'Equipment, not a weapon. Point it at something to scan and hold FIRE, keeping it in the cone, until the scan completes.',
    weapon: false,
    ammo: false,
    shape: [
      { pts: [[-1, 0], [1, 0]] },
      { pts: [[3, -2.4], [1.6, -1.2], [1, 0], [1.6, 1.2], [3, 2.4]] },
      { pts: [[1, 0], [3.4, 0]] },
    ],
    muzzle: 3.5,
  },
  pod: {
    kind: 'pod',
    name: 'ESCAPE POD',
    short: 'POD',
    blurb: 'Equipment, not a weapon. If the ship is destroyed, you eject and wake up at the nearest station, in the same ship. What was fitted, and its ammo, is lost.',
    weapon: false,
    ammo: false,
    shape: [
      { pts: [[-2.2, -1.3], [1.2, -1.3], [2.6, 0], [1.2, 1.3], [-2.2, 1.3]], closed: true },
      { pts: [[-0.4, -1.3], [-0.4, 1.3]] },
    ],
    muzzle: 3,
  },
};

/** Whose ammo a weapon uses: the rapid cannon shares the cannon's. */
export const ammoKind = (k: WeaponKind): WeaponKind => (k === 'rapid' ? 'pea' : k);

export const WEAPON_ORDER: WeaponKind[] = ['pea', 'rapid', 'missile', 'homing', 'shockwave', 'tractor', 'scanner', 'pod'];
