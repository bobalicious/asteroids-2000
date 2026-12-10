// Things out in space for scan jobs (DESIGN §8.4), and what they do to whatever's near them.
//   Black hole: pulls everything in (gravity: stronger the closer). Its core crushes the ship and swallows rocks.
//   Anomaly: the opposite, pushes everything away.
//   Space rift: throws out lightning; a bolt strikes something near it (the ship, a rock, a shot...) and jumps it a short way.
//   Strange artifact: does nothing; it just has to be scanned.
// A timed scan that runs out of time ends the event: it collapses and flashes out (see `end`).
// Gravity accelerates everything the same, whatever its mass. It doesn't bend bullets or missiles.
// Whatever falls into a black hole goes in a burst of radiation. Coming near one, the ship is warned.

import { type V, add, dot, fromAngle, len, scale, vec } from '../core/vec';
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
  /** The ship has been warned it's near ("GRAVITY WELL DETECTED"), until it's well away again. */
  warned: boolean;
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
/** Something falling into a black hole goes in a burst of radiation from the core, bigger for bigger things. */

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
  /** Radiation flashes from the black hole's core (for drawing): something just fell in. */
  flashes: { pos: V; t: number; size: number }[] = [];

  constructor(private game: Game) {}

  reset(): void {
    this.items = [];
    this.bolts = [];
    this.ending = [];
    this.flashes = [];
  }

  spawn(kind: ScanKind, pos: V, jobId: number): Anomaly {
    const a: Anomaly = { kind, pos: vec(pos.x, pos.y), jobId, radius: SCANS[kind].radius, boltIn: 1, phase: Math.random() * 10, warned: false };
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

  /** Something fell into the black hole: a pulse of radiation out of the core, sized to what went in (drawn by the renderer). */
  private swallowed(a: Anomaly, size: number): void {
    const k = Math.min(1, size / 90);
    this.flashes.push({ pos: a.pos, t: 0, size: k });
  }

  /**
   * Has a black hole got `b`? 'falling': inside its reach on a path (its orbit, near enough) into the core.
   * 'orbiting': it misses the core but can't climb out of the reach. null: it's getting away (or no hole).
   * (The escape pod: the fade to the station waits for these; see Game.updateEscape.)
   */
  holding(b: Body): 'falling' | 'orbiting' | null {
    const t = tuning.anomalies;
    const mu = t.blackholePull * 1200 * 1200;
    let held: 'falling' | 'orbiting' | null = null;
    for (const a of this.items) {
      if (a.kind !== 'blackhole') continue;
      const d = this.game.space.delta(a.pos, b.pos);
      const r = len(d);
      if (r >= t.gravityReach) continue;
      if (r <= a.radius) return 'falling';
      const v = b.vel;
      const energy = dot(v, v) / 2 - mu / r;
      const escaping = energy + mu / t.gravityReach >= 0;
      if (dot(v, d) > 0 && escaping) continue; // heading out, fast enough to leave
      const h = d.x * v.y - d.y * v.x;
      const ecc = Math.sqrt(Math.max(0, 1 + (2 * energy * h * h) / (mu * mu)));
      const periapsis = (h * h) / mu / (1 + ecc);
      if (periapsis < a.radius) return 'falling';
      if (!escaping) held = 'orbiting';
    }
    return held;
  }

  /** A rift's bolt jumps something other than the ship a short way. */
  private jump(b: { pos: V }, off: V): void {
    const g = this.game;
    g.burst(b.pos, 14, 160, ['#ff6ad5', '#ffffff'], 0.9, false);
    b.pos.x += off.x;
    b.pos.y += off.y;
    g.space.wrap(b.pos);
    g.burst(b.pos, 14, 160, ['#ff6ad5', '#ffffff'], 0.9, false);
  }

  /** Coming near an event the ship is warned, once, until it's been well away again. */
  private warn(a: Anomaly, shipFree: boolean): void {
    const text = SCANS[a.kind].nearby;
    if (!text) return;
    const t = tuning.anomalies;
    const dist = len(this.game.space.delta(a.pos, this.game.ship.pos));
    if (!a.warned && shipFree && dist < t.warnDist) {
      a.warned = true;
      this.game.announce(text, 'warn', 2.4);
      this.game.sound('event.near');
    } else if (a.warned && dist > t.warnDist * 1.4) a.warned = false;
  }

  /** Before the bodies move: gravity, the black hole's core, rift lightning. `shipFree`: the ship is flying itself. */
  update(dt: number, shipFree: boolean): void {
    const g = this.game;
    const t = tuning.anomalies;
    for (const f of this.flashes) f.t += dt;
    this.flashes = this.flashes.filter((f) => f.t < 1);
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
      this.warn(a, shipFree);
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
        const hole = a.kind === 'blackhole';
        // Other pilots' ships: pulled, and crushed by the core, as yours is.
        for (const s of g.pilots.flyingShips()) {
          if (pull(s) < a.radius && hole) g.pilots.damage(g.pilots.pilotOf(s)!, t.coreDamage, vec(), true, null);
        }
        for (const c of g.cargo.items) {
          if (pull(c) < a.radius && hole) {
            this.swallowed(a, c.radius);
            g.cargo.destroy(c, 'WAS SWALLOWED');
          }
        }
        // The escape pod is pulled like everything else; if it falls in, there's no escape after all.
        const pod = g.escape;
        if (pod && pull(pod) < a.radius && hole) {
          this.swallowed(a, pod.radius);
          g.podLost();
        }
        g.asteroids = g.asteroids.filter((r) => {
          const dist = pull(r);
          // Medium and large rocks go once they're well over the core, not only when their centre reaches it.
          const reach = a.radius * t.swallowCore + (r.size < 2 ? r.radius * t.swallowRock : 0);
          if (!hole || dist >= reach) return true;
          this.swallowed(a, r.radius);
          return false;
        });
        g.fragments = g.fragments.filter((f) => {
          if (!hole || pull(f) >= a.radius) return true;
          this.swallowed(a, f.radius);
          g.achievements.fragmentLost(f.type, false);
          return false;
        });
      } else if (a.kind === 'rift') {
        a.boltIn -= dt;
        if (a.boltIn > 0) continue;
        a.boltIn = t.boltEvery * (0.6 + Math.random() * 0.8);
        // Anything within reach may be struck: the ship is just one of the things there.
        const near = (p: V) => len(g.space.delta(a.pos, p)) < t.boltReach;
        const towed = g.cargo.towed;
        const targets: { pos: V; jump: (off: V) => void; ship?: boolean }[] = [
          ...(shipFree && near(g.ship.pos) ? [{ pos: g.ship.pos, jump: (off: V) => g.riftJump(off), ship: true }] : []),
          ...[...g.asteroids, ...g.fragments, ...g.cargo.items.filter((c) => c !== towed), ...g.bullets, ...g.weapons.missiles, ...g.pilots.flyingShips()]
            .filter((b) => near(b.pos))
            .map((b) => ({ pos: b.pos, jump: (off: V) => this.jump(b, off) })),
        ];
        if (targets.length && Math.random() < t.boltHitChance) {
          const hit = targets[Math.floor(Math.random() * targets.length)];
          this.bolts.push({ from: a.pos, to: vec(hit.pos.x, hit.pos.y), life: 0.35, hitShip: !!hit.ship });
          hit.jump(fromAngle(Math.random() * Math.PI * 2, t.jumpMin + Math.random() * (t.jumpMax - t.jumpMin)));
        } else {
          const to = add(a.pos, fromAngle(Math.random() * Math.PI * 2, t.boltReach * (0.3 + 0.7 * Math.random())));
          this.bolts.push({ from: a.pos, to, life: 0.3, hitShip: false });
        }
      }
    }
  }
}
