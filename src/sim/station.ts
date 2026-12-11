// A space station (DESIGN §7.6): a fixed structure built from parts (see stationParts.ts) inside a
// circular shield sized to fit it, with one or more docking ports. The port in use is the one nearest the ship.
// Rocks, fragments and bullets bounce off / stop at the shield. The ship passes through it only when moving slowly.
// The station never moves; when something hits the shield it fires thrusters and wobbles visibly
// to show it is working to hold its position.

import { type V, add, fromAngle, len, rotate, scale, vec } from '../core/vec';
import { type Body, boundingRadius } from './body';
import type { StationDef } from '../data/stations';
import { type StationLayout, assemble } from './stationParts';
import { tuning } from './tuning';

export class Station {
  pos: V;
  angle: number;
  /** Which station this is (name, id). */
  def: StationDef;
  /** Solid parts: immovable bodies sharing the station's position and angle. */
  parts: Body[];

  /** The assembled structure, station-local. */
  layout: StationLayout;
  /** Index into layout.ports of the port in use: the one nearest the ship, fixed while docking or docked. */
  port = 0;

  /** The port in use: the direction it faces (world). */
  get portDir(): V {
    return fromAngle(this.angle + this.layout.ports[this.port].angle);
  }
  /** The port in use: its mouth (world). */
  get portMouth(): V {
    return this.portMouthOf(this.port);
  }
  portMouthOf(i: number): V {
    return add(this.pos, rotate(this.layout.ports[i].at, this.angle));
  }
  /** Big enough to clear the structure, and to leave room in front of every port to line up and dock. */
  get shieldRadius(): number {
    const t = tuning.station;
    return Math.max(this.extent + t.shieldMargin, this.portReach + t.portRoom);
  }
  /** Furthest point of the structure from the centre. */
  readonly extent: number;
  /** Furthest docking port mouth from the centre. */
  private readonly portReach: number;

  /** Thruster firing levels (visual), one per thruster. */
  thrust: number[];
  /** Visual-only wobble: the station is knocked slightly and its thrusters pull it back. */
  wobble = vec();
  private wobbleVel = vec();
  /** Recent shield impacts, for ripples and arcs: angle (world), life 1 → 0, and how big a hit (shieldK). */
  ripples: { angle: number; life: number; size: number }[] = [];
  /** Whole-shield pulse after a hit, 1 → 0. */
  pulse = 0;

  get id(): number {
    return this.def.id;
  }
  get name(): string {
    return this.def.name;
  }

  constructor(pos: V, angle: number, def: StationDef) {
    this.pos = pos;
    this.angle = angle;
    this.def = def;
    this.layout = assemble(def.design);
    this.extent = this.layout.extent;
    this.portReach = Math.max(...this.layout.ports.map((p) => len(p.at)));
    this.thrust = this.layout.thrusters.map(() => 0);
    this.parts = this.layout.solids.map((collider) => ({
      pos: vec(pos.x, pos.y),
      vel: vec(),
      angle,
      angVel: 0,
      mass: 1e9,
      inertia: 1e13,
      collider,
      radius: boundingRadius(collider),
    }));
  }

  /** Thruster i: world position and exhaust direction. */
  thruster(i: number): { at: V; dir: V } {
    const m = this.layout.thrusters[i];
    return { at: add(this.pos, rotate(m.at, this.angle)), dir: rotate(m.dir, this.angle) };
  }

  /** Something hit the shield at world direction `dir` (unit, from centre), `k` how big a hit (shieldK: 0.25 a light shot .. 3). */
  react(dir: V, k: number): void {
    // The push is inward (-dir); to hold position the station thrusts towards the impact,
    // so the thrusters whose exhaust points away from the impact fire.
    for (let i = 0; i < this.layout.thrusters.length; i++) {
      const d = this.thruster(i).dir;
      const along = -(d.x * dir.x + d.y * dir.y);
      if (along > 0.3) this.thrust[i] = Math.min(1, this.thrust[i] + k * along);
    }
    this.wobbleVel = add(this.wobbleVel, scale(dir, -30 * Math.min(1.5, k)));
    this.ripples.push({ angle: Math.atan2(dir.y, dir.x), life: 1, size: k });
    this.pulse = Math.min(1, this.pulse + Math.min(1, 0.1 + 0.4 * k));
  }

  update(dt: number): void {
    // The station never moves: pin every part back in place.
    for (const p of this.parts) {
      p.pos = vec(this.pos.x, this.pos.y);
      p.vel = vec();
      p.angle = this.angle;
      p.angVel = 0;
    }
    for (let i = 0; i < this.thrust.length; i++) this.thrust[i] = Math.max(0, this.thrust[i] - dt * 1.5);
    // Spring the wobble back to rest.
    this.wobbleVel = add(this.wobbleVel, scale(this.wobble, -40 * dt));
    this.wobbleVel = scale(this.wobbleVel, 1 - Math.min(1, dt * 5));
    this.wobble = add(this.wobble, scale(this.wobbleVel, dt));
    if (len(this.wobble) < 1e-4 && len(this.wobbleVel) < 1e-4) this.wobble = vec();
    this.pulse = Math.max(0, this.pulse - dt * 2.5);
    for (const r of this.ripples) r.life -= (dt * 1.6) / Math.sqrt(r.size); // a big hit lingers
    this.ripples = this.ripples.filter((r) => r.life > 0);
  }
}

/** How big a hit on a station's shield is, from its momentum (mass × closing speed): 0.25 a light shot .. 3. */
export function shieldK(momentum: number): number {
  return Math.min(3, Math.max(0.25, Math.pow(momentum / 4000, 0.6)));
}
