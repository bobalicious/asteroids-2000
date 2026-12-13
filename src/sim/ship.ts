import { type V, vec } from '../core/vec';
import { type HullDef, STARTER_HULL } from '../data/hulls';
import { type Channel, type ColorRole, SHIP_SCALE } from '../data/shipDef';
import { type Body, boundingRadius } from './body';
import { tuning } from './tuning';

export interface Cmd {
  fwd: number; // 0..1
  rev: number; // 0..1
  strafe: number; // -1 (left) .. 1 (right)
  rot: number; // -1 (anticlockwise) .. 1 (clockwise)
}
export const zeroCmd = (): Cmd => ({ fwd: 0, rev: 0, strafe: 0, rot: 0 });

/** How a hull handles: its mass and what its engines can do. */
export interface Handling {
  mass: number;
  inertiaK: number;
  thrustForward: number;
  thrustReverse: number;
  thrustStrafe: number;
  turnTorque: number;
}

export function hullHandling(def: HullDef): Handling {
  return {
    mass: def.mass,
    inertiaK: def.inertiaK,
    thrustForward: def.accel.fwd * def.mass,
    thrustReverse: def.accel.rev * def.mass,
    thrustStrafe: def.accel.strafe * def.mass,
    turnTorque: ((def.accel.turn * Math.PI) / 180) * def.mass * def.inertiaK,
  };
}

export interface Nozzle {
  at: V;
  dir: V;
  channels: Channel[];
  size: number;
  kind: 'main' | 'rcs';
  name: string;
}

export interface ShapeLine {
  pts: V[];
  closed: boolean;
  color: ColorRole;
  engine?: number;
}

const k = SHIP_SCALE;

/** A hull's geometry at world scale. */
export function hullGeometry(def: HullDef) {
  const shapes: ShapeLine[] = def.shapes.map((s) => ({ pts: s.pts.map(([x, y]) => vec(x * k, y * k)), closed: !!s.closed, color: s.color, engine: s.engine }));
  const nozzles: Nozzle[] = def.nozzles.map((n) => ({ at: vec(n.at[0] * k, n.at[1] * k), dir: vec(n.dir[0], n.dir[1]), channels: n.channels, size: n.size * k, kind: n.kind, name: n.name }));
  const collider: V[] = def.collider.map(([x, y]) => vec(x * k, y * k));
  const hardpoints: V[] = def.hardpoints.map(([x, y]) => vec(x * k, y * k));
  return { shapes, nozzles, collider, hardpoints };
}

export class Ship implements Body {
  pos = vec();
  vel = vec();
  angle = -Math.PI / 2;
  angVel = 0;
  mass = 1;
  inertia = 1;
  /** The hull being flown; set with setHull(). */
  hullDef: HullDef = STARTER_HULL;
  collider: V[] = [];
  radius = 0;
  shapes: ShapeLine[] = [];
  nozzles: Nozzle[] = [];
  /** Hardpoint positions (ship-local, wu); what's fitted on them is the game's loadout. */
  hardpoints: V[] = [];
  /** One flag per hardpoint: false once it has been destroyed (whatever's fitted stops working). */
  hardpointAlive: boolean[] = [];
  /** Nose-to-tail length (wu). */
  length = 0;
  /** Distance from the ship's centre to its nose. */
  noseDist = 0;

  shield = tuning.shield.max;
  /** Its shield's strength against the standard (police ships have stronger ones). */
  shieldMul = 1;
  get shieldMax(): number {
    return (this.npc ? this.hullDef.shieldMax : tuning.shield.max) * this.shieldMul;
  }
  hull = tuning.hull.max;
  /** False once the hull is destroyed: game over. */
  alive = true;
  /** One flag per nozzle: false once that engine has been destroyed. */
  engineAlive: boolean[] = [];
  sinceHit = 99;
  shieldFlash = 0;
  /** Lightning storm on the shield after a hit, 1 → 0. */
  shieldStorm = 0;
  /** How big that storm is (the hit's size, 0.3..3): more, longer bolts, and it lasts longer. */
  stormSize = 1;
  /** Seconds left before the ship can take damage again. */
  damageCooldown = 0;

  /** Last applied command and smoothed per-nozzle flame levels (for visuals). */
  cmd: Cmd = zeroCmd();
  nozzleLevels: number[] = [];

  /** How it handles. The player's ship takes this from the live tuning (so the dev panel can change it); other pilots' ships from their hull. */
  handling: Handling = hullHandling(STARTER_HULL);

  /** `npc`: another pilot's ship (its handling is its own, not the live tuning's). */
  constructor(readonly npc = false) {
    this.setHull(STARTER_HULL);
  }

  /** Full hull strength. */
  get hullMax(): number {
    return this.npc ? this.hullDef.hullMax : tuning.hull.max;
  }

  /** Fly a different hull: new shape, engines and handling, fully repaired. */
  setHull(def: HullDef): void {
    this.hullDef = def;
    const g = hullGeometry(def);
    this.shapes = g.shapes;
    this.nozzles = g.nozzles;
    this.collider = g.collider;
    this.radius = boundingRadius(g.collider);
    this.hardpoints = g.hardpoints;
    this.hardpointAlive = g.hardpoints.map(() => true);
    this.noseDist = Math.max(...g.collider.map((p) => p.x));
    this.length = this.noseDist - Math.min(...g.collider.map((p) => p.x));
    this.engineAlive = g.nozzles.map(() => true);
    this.nozzleLevels = g.nozzles.map(() => 0);
    this.handling = hullHandling(def);
    if (!this.npc) {
      // The hull's handling becomes the live tuning (so the dev panel tunes the hull you're flying).
      Object.assign(tuning.ship, this.handling);
      tuning.hull.max = def.hullMax;
      tuning.shield.max = def.shieldMax;
    }
    this.hull = def.hullMax;
    this.shield = this.shieldMax;
    this.syncTuning();
  }

  /** Fraction of a control channel's engines still working (thrust scales with it). */
  channelPower(ch: Channel): number {
    let total = 0;
    let working = 0;
    this.nozzles.forEach((n, i) => {
      if (!n.channels.includes(ch)) return;
      total++;
      if (this.engineAlive[i]) working++;
    });
    return total ? working / total : 0;
  }

  /** Back to a fresh ship: full shield and hull, all engines working. */
  repair(): void {
    this.shield = this.shieldMax;
    this.hull = this.hullMax;
    this.alive = true;
    this.damageCooldown = 0;
    this.engineAlive = this.nozzles.map(() => true);
    this.hardpointAlive = this.hardpoints.map(() => true);
  }

  /** The player's ship: pull its handling from tuning; call each step so panel changes apply live. */
  syncTuning(): void {
    if (!this.npc) this.handling = { ...tuning.ship };
    this.mass = this.handling.mass;
    this.inertia = this.mass * this.handling.inertiaK;
  }
}

/** A hit on the shield of size `k` (0.3 small .. 3 huge): the storm, unless a bigger one is still going. */
export function stormOn(ship: Ship, k: number): void {
  if (ship.shieldStorm > 0.4 && ship.stormSize > k) return;
  ship.shieldStorm = 1;
  ship.stormSize = k;
}
