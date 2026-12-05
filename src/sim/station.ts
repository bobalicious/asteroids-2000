// A space station (DESIGN §7.6): a fixed, 2000s-style station (truss, solar-panel wings, a node and
// capsule modules) inside a circular shield, with one docking port at the end of the forward capsule.
// Rocks, fragments and bullets bounce off / stop at the shield. The ship passes through it only when moving slowly.
// The station never moves; when something hits the shield it fires thrusters and wobbles visibly
// to show it is working to hold its position.

import { type V, add, fromAngle, len, norm, rotate, scale, vec } from '../core/vec';
import { type Body, boundingRadius } from './body';
import type { StationDef } from '../data/stations';
import { tuning } from './tuning';

// ---- Layout, station-local: +x points out of the docking port. Units are wu. ----

const rect = (x0: number, y0: number, x1: number, y1: number): V[] => [vec(x0, y0), vec(x1, y0), vec(x1, y1), vec(x0, y1)];

/** Forward capsule (docking module) and aft capsule (lab), either side of the central node. */
export const CAPSULE_FWD = { x0: 24, x1: 112, hw: 18 };
export const CAPSULE_AFT = { x0: -104, x1: -24, hw: 20 };
export const NODE_R = 28;
/** The main truss runs across the station (along y). */
export const TRUSS = { hw: 7, len: 236 };
/** Solar-panel wings: four, at the truss ends, each with a grid of cells. */
export const PANELS: { x0: number; x1: number; y0: number; y1: number }[] = [
  { x0: -118, x1: -14, y0: 150, y1: 226 },
  { x0: 14, x1: 118, y0: 150, y1: 226 },
  { x0: -118, x1: -14, y0: -226, y1: -150 },
  { x0: 14, x1: 118, y0: -226, y1: -150 },
];
/** Distance from the centre to the mouth of the docking port. */
export const PORT_DIST = 128;

/** Solid parts (each convex) for collisions. */
const PART_SHAPES: V[][] = [
  rect(CAPSULE_AFT.x0, -CAPSULE_AFT.hw, CAPSULE_FWD.x1 + 10, CAPSULE_AFT.hw), // capsules + node spine
  rect(-NODE_R, -NODE_R, NODE_R, NODE_R), // node
  rect(-TRUSS.hw, -TRUSS.len, TRUSS.hw, TRUSS.len), // truss
  ...PANELS.map((p) => rect(p.x0, p.y0, p.x1, p.y1)),
];

/** Station-keeping thrusters: where they sit and which way their exhaust points. */
export const THRUSTER_MOUNTS: { at: V; dir: V }[] = [
  { at: vec(0, TRUSS.len + 4), dir: vec(0, 1) },
  { at: vec(0, -TRUSS.len - 4), dir: vec(0, -1) },
  { at: vec(-120, 230), dir: norm(vec(-1, 1)) },
  { at: vec(120, 230), dir: norm(vec(1, 1)) },
  { at: vec(-120, -230), dir: norm(vec(-1, -1)) },
  { at: vec(120, -230), dir: norm(vec(1, -1)) },
  { at: vec(CAPSULE_AFT.x0 - 4, 0), dir: vec(-1, 0) },
];

export class Station {
  pos: V;
  angle: number;
  /** Which station this is (name, id). */
  def: StationDef;
  /** Solid parts: immovable bodies sharing the station's position and angle. */
  parts: Body[];

  /** Docking port direction (world). */
  get portDir(): V {
    return fromAngle(this.angle);
  }
  get portMouth(): V {
    return add(this.pos, scale(this.portDir, PORT_DIST));
  }
  get shieldRadius(): number {
    return tuning.station.shieldRadius;
  }
  /** Furthest point of the structure from the centre. */
  readonly extent = Math.max(...PART_SHAPES.map((p) => boundingRadius(p)));

  /** Thruster firing levels (visual), one per mount. */
  thrust: number[] = THRUSTER_MOUNTS.map(() => 0);
  /** Visual-only wobble: the station is knocked slightly and its thrusters pull it back. */
  wobble = vec();
  private wobbleVel = vec();
  /** Recent shield impacts, for ripples and arcs: angle (world) and life 1 → 0. */
  ripples: { angle: number; life: number }[] = [];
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
    this.parts = PART_SHAPES.map((collider) => ({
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
    const m = THRUSTER_MOUNTS[i];
    return { at: add(this.pos, rotate(m.at, this.angle)), dir: rotate(m.dir, this.angle) };
  }

  /** Something hit the shield at world direction `dir` (unit, from centre) with impulse strength `k` (0..1+). */
  react(dir: V, k: number): void {
    // The push is inward (-dir); to hold position the station thrusts towards the impact,
    // so the thrusters whose exhaust points away from the impact fire.
    for (let i = 0; i < THRUSTER_MOUNTS.length; i++) {
      const d = this.thruster(i).dir;
      const along = -(d.x * dir.x + d.y * dir.y);
      if (along > 0.3) this.thrust[i] = Math.min(1, this.thrust[i] + k * along);
    }
    this.wobbleVel = add(this.wobbleVel, scale(dir, -30 * Math.min(1.5, k)));
    this.ripples.push({ angle: Math.atan2(dir.y, dir.x), life: 1 });
    this.pulse = Math.min(1, this.pulse + 0.4 + 0.6 * Math.min(1, k));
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
    for (const r of this.ripples) r.life -= dt * 1.6;
    this.ripples = this.ripples.filter((r) => r.life > 0);
  }
}
