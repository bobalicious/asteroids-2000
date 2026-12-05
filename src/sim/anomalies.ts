// Things out in space for scan jobs (DESIGN §8.4), and what they do to whatever's near them.
//   Black hole: pulls everything in (gravity: stronger the closer). Its core crushes the ship and swallows rocks.
//   Anomaly: the opposite, pushes everything away.
//   Space rift: throws out lightning; a bolt that strikes the ship jumps it a short way.
//   Strange artifact: does nothing; it just has to be scanned.
// A timed scan that runs out of time ends the event: it collapses and flashes out (see `end`).
// Gravity accelerates everything the same, whatever its mass. It doesn't bend bullets or missiles.

import { type V, add, fromAngle, len, scale, vec } from '../core/vec';
import { SCANS, type ScanKind } from '../data/anomalies';
import type { Body } from './body';
import type { Game } from './game';
import { tuning } from './tuning';

export interface Anomaly {
  kind: ScanKind;
  pos: V;
  jobId: number;
  radius: number;
  /** Space rift: time to the next bolt. */
  boltIn: number;
  /** Visual phase. */
  phase: number;
}

/** An event that's over (a timed scan ran out of time): collapsing, then gone in a flash. */
export interface Ending {
  a: Anomaly;
  /** Seconds since it began to end. */
  t: number;
}

/** A rift's lightning bolt, for drawing: from the rift to where it struck. */
export interface Bolt {
  from: V;
  to: V;
  life: number;
  hitShip: boolean;
}

/** The flash when an event ends. */
const END_COLORS: Record<ScanKind, string[]> = {
  artifact: ['#ffd25a', '#ffffff'],
  blackhole: ['#b080ff', '#ff9a2e', '#ffffff'],
  antigrav: ['#9af6ff', '#ffffff'],
  rift: ['#ff6ad5', '#ffffff'],
};

export class AnomalySystem {
  items: Anomaly[] = [];
  bolts: Bolt[] = [];
  ending: Ending[] = [];

  constructor(private game: Game) {}

  reset(): void {
    this.items = [];
    this.bolts = [];
    this.ending = [];
  }

  spawn(kind: ScanKind, pos: V, jobId: number): Anomaly {
    const a: Anomaly = { kind, pos: vec(pos.x, pos.y), jobId, radius: SCANS[kind].radius, boltIn: 1, phase: Math.random() * 10 };
    this.items.push(a);
    return a;
  }

  forJob(jobId: number): Anomaly | undefined {
    return this.items.find((a) => a.jobId === jobId);
  }

  remove(a: Anomaly): void {
    this.items = this.items.filter((x) => x !== a);
  }

  /** The event is over: it stops acting on things, collapses and flashes out. */
  end(a: Anomaly): void {
    this.remove(a);
    this.ending.push({ a, t: 0 });
  }

  /** Before the bodies move: gravity, the black hole's core, rift lightning. `shipFree`: the ship is flying itself. */
  update(dt: number, shipFree: boolean): void {
    const g = this.game;
    const t = tuning.anomalies;
    for (const b of this.bolts) b.life -= dt;
    this.bolts = this.bolts.filter((b) => b.life > 0);
    for (const e of this.ending) {
      e.t += dt;
      e.a.phase += dt * (1 + 6 * (e.t / t.endTime)); // spins up as it goes
      if (e.t >= t.endTime) g.burst(e.a.pos, 50, 320, END_COLORS[e.a.kind], 1.4, false);
    }
    this.ending = this.ending.filter((e) => e.t < t.endTime);
    for (const a of this.items) {
      a.phase += dt;
      if (a.kind === 'blackhole' || a.kind === 'antigrav') {
        const sign = a.kind === 'blackhole' ? -1 : 1;
        const strength = a.kind === 'blackhole' ? t.blackholePull : t.antigravPush;
        const pull = (b: Body) => {
          const d = g.space.delta(a.pos, b.pos);
          const dist = len(d);
          if (dist > t.gravityReach || dist < 1e-6) return dist;
          const acc = Math.min(t.gravityMax, (strength * 1200 * 1200) / (dist * dist));
          b.vel = add(b.vel, scale(d, (sign * acc * dt) / dist));
          return dist;
        };
        if (shipFree) {
          const dist = pull(g.ship);
          if (a.kind === 'blackhole' && dist < a.radius) g.damageShip(t.coreDamage, vec(), true);
        }
        for (const c of g.cargo.items) {
          if (pull(c) < a.radius && a.kind === 'blackhole') g.cargo.destroy(c, 'WAS SWALLOWED');
        }
        g.asteroids = g.asteroids.filter((r) => !(pull(r) < a.radius * 0.8 && a.kind === 'blackhole'));
        g.fragments = g.fragments.filter((f) => !(pull(f) < a.radius && a.kind === 'blackhole'));
      } else if (a.kind === 'rift') {
        a.boltIn -= dt;
        if (a.boltIn > 0) continue;
        a.boltIn = t.boltEvery * (0.6 + Math.random() * 0.8);
        const ship = g.ship;
        const toShip = len(g.space.delta(a.pos, ship.pos));
        if (shipFree && toShip < t.boltReach && Math.random() < t.boltHitChance) {
          this.bolts.push({ from: a.pos, to: vec(ship.pos.x, ship.pos.y), life: 0.35, hitShip: true });
          g.riftJump(fromAngle(Math.random() * Math.PI * 2, t.jumpMin + Math.random() * (t.jumpMax - t.jumpMin)));
        } else {
          const to = add(a.pos, fromAngle(Math.random() * Math.PI * 2, t.boltReach * (0.3 + 0.7 * Math.random())));
          this.bolts.push({ from: a.pos, to, life: 0.3, hitShip: false });
        }
      }
    }
  }
}
