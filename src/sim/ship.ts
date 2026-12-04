import { type V, vec } from '../core/vec';
import { type Channel, type ColorRole, SHIP_COLLIDER, SHIP_MUZZLE, SHIP_NOZZLES, SHIP_SCALE, SHIP_SHAPES } from '../data/shipDef';
import { type Body, boundingRadius } from './body';
import { tuning } from './tuning';

export interface Cmd {
  fwd: number; // 0..1
  rev: number; // 0..1
  strafe: number; // -1 (left) .. 1 (right)
  rot: number; // -1 (anticlockwise) .. 1 (clockwise)
}
export const zeroCmd = (): Cmd => ({ fwd: 0, rev: 0, strafe: 0, rot: 0 });

export interface Nozzle {
  at: V;
  dir: V;
  channels: Channel[];
  size: number;
  kind: 'main' | 'rcs';
}

export interface ShapeLine {
  pts: V[];
  closed: boolean;
  color: ColorRole;
}

const k = SHIP_SCALE;
const SHAPES: ShapeLine[] = SHIP_SHAPES.map((s) => ({ pts: s.pts.map(([x, y]) => vec(x * k, y * k)), closed: !!s.closed, color: s.color }));
const NOZZLES: Nozzle[] = SHIP_NOZZLES.map((n) => ({ at: vec(n.at[0] * k, n.at[1] * k), dir: vec(n.dir[0], n.dir[1]), channels: n.channels, size: n.size * k, kind: n.kind }));
const COLLIDER: V[] = SHIP_COLLIDER.map(([x, y]) => vec(x * k, y * k));

export class Ship implements Body {
  pos = vec();
  vel = vec();
  angle = -Math.PI / 2;
  angVel = 0;
  mass = 1;
  inertia = 1;
  collider = COLLIDER;
  radius = boundingRadius(COLLIDER);

  readonly shapes = SHAPES;
  readonly nozzles = NOZZLES;
  readonly muzzle = vec(SHIP_MUZZLE[0] * k, SHIP_MUZZLE[1] * k);

  shield = tuning.shield.max;
  sinceHit = 99;
  shieldFlash = 0;
  fireCooldown = 0;

  /** Last applied command and smoothed per-nozzle flame levels (for visuals). */
  cmd: Cmd = zeroCmd();
  nozzleLevels: number[] = NOZZLES.map(() => 0);

  /** Pull mass/inertia from tuning; call each step so panel changes apply live. */
  syncTuning(): void {
    this.mass = tuning.ship.mass;
    this.inertia = this.mass * tuning.ship.inertiaK;
  }
}
