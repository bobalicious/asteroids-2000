// A space station (DESIGN §7.6): a fixed body inside a circular shield, with one docking port.
// Rocks and fragments bounce off the shield. The ship passes through it only when moving slowly.
// The station never moves; when something hits the shield it fires thrusters and wobbles visibly
// to show it is working to hold its position.

import { type V, add, fromAngle, rotate, scale, vec } from '../core/vec';
import { type Body, boundingRadius } from './body';
import { tuning } from './tuning';

const HULL_R = 90;
/** Distance from the centre to the mouth of the docking port. */
export const PORT_DIST = 128;
export const THRUSTERS = 8;

const hull: V[] = Array.from({ length: 8 }, (_, i) => rotate(vec(HULL_R, 0), (i / 8) * Math.PI * 2 + Math.PI / 8));

export class Station implements Body {
  pos: V;
  vel = vec();
  angle: number;
  angVel = 0;
  mass = 1e9;
  inertia = 1e13;
  collider = hull;
  radius = boundingRadius(hull);

  /** Docking port direction in station-local space is +x; `angle` turns it. */
  get portDir(): V {
    return fromAngle(this.angle);
  }
  get portMouth(): V {
    return add(this.pos, scale(this.portDir, PORT_DIST));
  }
  get shieldRadius(): number {
    return tuning.station.shieldRadius;
  }

  /** Thruster firing levels (visual), one per thruster around the hull, exhaust pointing outwards. */
  thrust: number[] = Array(THRUSTERS).fill(0);
  /** Visual-only wobble: the station is knocked slightly and its thrusters pull it back. */
  wobble = vec();
  private wobbleVel = vec();
  /** Recent shield impacts, for ripples: angle (world) and life 1 → 0. */
  ripples: { angle: number; life: number }[] = [];
  /** Whole-shield pulse after a hit, 1 → 0. */
  pulse = 0;

  constructor(pos: V, angle: number) {
    this.pos = pos;
    this.angle = angle;
  }

  /** Thruster i's exhaust direction (world). */
  thrusterDir(i: number): V {
    return fromAngle(this.angle + (i / THRUSTERS) * Math.PI * 2 + Math.PI / THRUSTERS);
  }

  /** Something hit the shield at world direction `dir` (unit, from centre) with impulse strength `k` (0..1+). */
  react(dir: V, k: number): void {
    // The push is inward (-dir); to hold position the station thrusts towards the impact,
    // so the thrusters whose exhaust points away from the impact fire.
    for (let i = 0; i < THRUSTERS; i++) {
      const d = this.thrusterDir(i);
      const along = -(d.x * dir.x + d.y * dir.y);
      if (along > 0.35) this.thrust[i] = Math.min(1, this.thrust[i] + k * along);
    }
    this.wobbleVel = add(this.wobbleVel, scale(dir, -30 * Math.min(1.5, k)));
    this.ripples.push({ angle: Math.atan2(dir.y, dir.x), life: 1 });
    this.pulse = Math.min(1, this.pulse + 0.4 + 0.6 * Math.min(1, k));
  }

  update(dt: number): void {
    // The station itself never moves.
    this.vel = vec();
    this.angVel = 0;
    for (let i = 0; i < THRUSTERS; i++) this.thrust[i] = Math.max(0, this.thrust[i] - dt * 1.5);
    // Spring the wobble back to rest.
    this.wobbleVel = add(this.wobbleVel, scale(this.wobble, -40 * dt));
    this.wobbleVel = scale(this.wobbleVel, 1 - Math.min(1, dt * 5));
    this.wobble = add(this.wobble, scale(this.wobbleVel, dt));
    this.pulse = Math.max(0, this.pulse - dt * 2.5);
    for (const r of this.ripples) r.life -= dt * 1.6;
    this.ripples = this.ripples.filter((r) => r.life > 0);
  }
}
