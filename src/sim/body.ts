import { type V, add, rotate } from '../core/vec';

/** A 2D rigid body with a convex collider in local space. */
export interface Body {
  pos: V;
  vel: V;
  angle: number;
  angVel: number;
  mass: number;
  inertia: number;
  collider: V[];
  /** Bounding radius of the collider. */
  radius: number;
}

export function worldVerts(b: Body, at: V): V[] {
  return b.collider.map((p) => add(at, rotate(p, b.angle)));
}

export function boundingRadius(pts: V[]): number {
  return pts.reduce((m, p) => Math.max(m, Math.hypot(p.x, p.y)), 0);
}
