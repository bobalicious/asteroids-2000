import type { V } from './vec';

/**
 * The play space. For the sandbox it is a large-scale wrapping torus (see DESIGN §7.1).
 * Everything that measures distance between two things must go through delta(),
 * so the seam is invisible.
 */
export class Space {
  constructor(
    public w: number,
    public h: number,
  ) {}

  wrap(p: V): void {
    p.x = ((p.x % this.w) + this.w) % this.w;
    p.y = ((p.y % this.h) + this.h) % this.h;
  }

  /** Shortest vector from `from` to `to`, taking wrapping into account. */
  delta(from: V, to: V): V {
    let dx = to.x - from.x;
    let dy = to.y - from.y;
    dx -= Math.round(dx / this.w) * this.w;
    dy -= Math.round(dy / this.h) * this.h;
    return { x: dx, y: dy };
  }
}
