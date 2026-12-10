// Cargo out in the world, and the grapple (DESIGN §8.3).
//
// Towed cargo is a body with its own mass. On the grapple it's held at the end of a solid bar from the
// ship's centre: the bar neither stretches nor compresses, so the ship and the cargo swing each other
// about. Towed cargo takes damage when it hits things and is destroyed at zero.
//
// Volatile cargo (towed, or a small package in the hold) also reacts to g-force. Above a limit, strain
// builds, faster the harder it's accelerated (with the square of how far over the limit it is); below the
// limit it recovers. Full strain, or a volatile thing knocked to zero, and it explodes, damaging the ship.

import { type V, add, fromAngle, len, rotate, scale, sub, vec } from '../core/vec';
import { CARGO, type TowKind } from '../data/cargo';
import type { Body } from './body';
import type { Game } from './game';
import { tuning } from './tuning';

export interface Cargo extends Body {
  type: TowKind;
  /** The job it belongs to. */
  jobId: number;
  hp: number;
  volatile: boolean;
  /** Volatile strain, 0..1: explodes at 1. */
  strain: number;
  /** Smoothed acceleration (wu/s²), what the strain reacts to. */
  accel: number;
  /** Velocity last step, to measure acceleration. */
  lastVel: V;
  /** Flash after a knock, 1 → 0. */
  flash: number;
  /** The "critical" warning has been shown (until it cools off again). */
  warned: boolean;
}

/** A small package in the hold: only volatility matters (knocks don't reach it). */
export interface HoldItem {
  jobId: number;
  volatile: boolean;
  strain: number;
  accel: number;
  warned?: boolean;
}

export const isCargo = (b: Body): b is Cargo => 'jobId' in b;

export class CargoSystem {
  /** Cargo out in the world, free or on the grapple. */
  items: Cargo[] = [];
  /** What's on the grapple. */
  towed: Cargo | null = null;
  /** A small package in the hold. */
  hold: HoldItem | null = null;
  private lastShipVel = vec();

  constructor(private game: Game) {}

  reset(): void {
    this.items = [];
    this.towed = null;
    this.hold = null;
  }

  /** Length of the bar for this cargo: from the ship's centre to the cargo's, with a gap between them. */
  barLength(c: Cargo): number {
    return this.game.ship.radius + c.radius + tuning.cargo.barGap;
  }

  /**
   * `adrift`: out in space (a capture, a recovered artifact): it drifts and turns slowly, each by a random
   * amount, while a comet flies straight on without turning. Otherwise (a heavy package) it starts still.
   */
  spawn(type: TowKind, pos: V, volatile: boolean, jobId: number, adrift = false): Cargo {
    const def = CARGO[type];
    const r = def.radius;
    const t = tuning.cargo;
    const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
    const heading = Math.random() * Math.PI * 2;
    const comet = adrift && type === 'comet';
    const collider = Array.from({ length: 8 }, (_, i) => rotate(vec(r, 0), (i / 8) * Math.PI * 2));
    const c: Cargo = {
      type,
      jobId,
      pos: vec(pos.x, pos.y),
      vel: !adrift ? vec() : fromAngle(heading, comet ? t.cometSpeed : rand(t.driftMin, t.driftMax)),
      angle: comet ? heading : Math.random() * Math.PI * 2,
      angVel: comet ? 0 : adrift ? rand(t.spinMin, t.spinMax) * (Math.random() < 0.5 ? -1 : 1) : (Math.random() - 0.5) * 0.6,
      mass: def.mass,
      inertia: def.mass * r * r * 0.5,
      collider,
      radius: r,
      hp: def.hp,
      volatile,
      strain: 0,
      accel: 0,
      lastVel: vec(),
      flash: 0,
      warned: false,
    };
    this.game.space.wrap(c.pos);
    this.items.push(c);
    return c;
  }

  /** Put cargo on the grapple. */
  attach(c: Cargo): void {
    this.towed = c;
    this.game.sound('grapple.on');
    this.game.missions.onGrapple(c);
  }

  /** Let go of what's on the grapple: it drifts on as it was moving. */
  release(): void {
    this.towed = null;
  }

  remove(c: Cargo): void {
    this.items = this.items.filter((x) => x !== c);
    if (this.towed === c) this.towed = null;
  }

  forJob(jobId: number): Cargo | undefined {
    return this.items.find((c) => c.jobId === jobId);
  }

  /**
   * The bar: hold the cargo at exactly the bar's length from the ship, and take out any motion along the
   * bar, sharing both between them by mass. `shipHeld`: the ship isn't moved (the station is flying it).
   */
  constrain(shipHeld: boolean): void {
    const c = this.towed;
    const ship = this.game.ship;
    if (!c) return;
    const d = this.game.space.delta(ship.pos, c.pos);
    const dist = len(d);
    if (dist < 1e-6) return;
    const n = scale(d, 1 / dist);
    const wS = shipHeld ? 0 : 1 / ship.mass;
    const wC = 1 / c.mass;
    const w = wS + wC;
    const err = dist - this.barLength(c);
    ship.pos = add(ship.pos, scale(n, (err * wS) / w));
    c.pos = sub(c.pos, scale(n, (err * wC) / w));
    const along = (c.vel.x - ship.vel.x) * n.x + (c.vel.y - ship.vel.y) * n.y;
    ship.vel = add(ship.vel, scale(n, (along * wS) / w));
    c.vel = sub(c.vel, scale(n, (along * wC) / w));
    this.game.space.wrap(ship.pos);
    this.game.space.wrap(c.pos);
  }

  /** While docked: the cargo waits at the end of the bar, straight out from the port. */
  holdAtPort(): void {
    const c = this.towed;
    if (!c) return;
    const st = this.game.station;
    c.pos = add(this.game.ship.pos, scale(st.portDir, this.barLength(c)));
    this.game.space.wrap(c.pos);
    c.vel = vec();
    c.angVel = 0;
  }

  /** Forget the last velocities measured (after a teleport, or a job taken), so the jump doesn't read as g-force. */
  settle(): void {
    const v = this.game.ship.vel;
    this.lastShipVel = vec(v.x, v.y);
    for (const c of this.items) c.lastVel = vec(c.vel.x, c.vel.y);
  }

  /** A knock: `jolt` is how much it changed the cargo's velocity. */
  hit(c: Cargo, jolt: number): void {
    const t = tuning.cargo;
    const dmg = Math.max(0, jolt - t.damageThreshold) * t.damageScale;
    if (dmg <= 0 || !this.items.includes(c)) return;
    c.hp -= dmg;
    c.flash = 1;
    if (c.hp <= 0) {
      this.game.achievements.cargoSmashed(c);
      this.destroy(c, c.volatile ? 'EXPLODED' : 'DESTROYED');
    }
    else if (dmg >= 3) this.game.sound('cargo.hit');
    if (c.hp > 0 && dmg >= 3) this.game.announce(`${CARGO[c.type].name} HIT: ${Math.round((100 * c.hp) / CARGO[c.type].hp)}%`, 'warn', 1.6);
  }

  /** Each step: volatile strain, knock flashes. `quiet`: the ship is docked or being docked (nothing strains). */
  update(dt: number, quiet: boolean): void {
    const t = tuning.cargo;
    const ship = this.game.ship;
    const k = Math.min(1, dt / t.gSmoothing);
    const strain = (item: { strain: number; accel: number; warned?: boolean }, a: number) => {
      item.accel += (a - item.accel) * k;
      const over = item.accel / t.gLimit - 1;
      item.strain = over > 0 ? item.strain + t.strainRate * over * over * dt : Math.max(0, item.strain - t.recoverRate * dt);
      // Warn once as it nears critical; again only after it has cooled right off.
      if (item.strain > 0.6 && !item.warned) {
        item.warned = true;
        this.game.announce('VOLATILE: EASE OFF', 'warn', 1.8);
      } else if (item.strain < 0.25) item.warned = false;
    };
    for (const c of [...this.items]) {
      c.flash = Math.max(0, c.flash - dt * 3);
      // A comet out on its own never turns: it keeps its nose along its path (even after a knock).
      if (c.type === 'comet' && c !== this.towed) {
        c.angVel = 0;
        if (len(c.vel) > 1) c.angle = Math.atan2(c.vel.y, c.vel.x);
      }
      const a = len(sub(c.vel, c.lastVel)) / dt;
      c.lastVel = vec(c.vel.x, c.vel.y);
      if (!c.volatile) continue;
      strain(c, quiet && c === this.towed ? 0 : a);
      if (c.strain >= 1) this.destroy(c, 'WENT CRITICAL');
    }
    const shipA = len(sub(ship.vel, this.lastShipVel)) / dt;
    this.lastShipVel = vec(ship.vel.x, ship.vel.y);
    const h = this.hold;
    if (h?.volatile && ship.alive) {
      strain(h, quiet ? 0 : shipA);
      if (h.strain >= 1) {
        this.hold = null;
        this.game.weapons.explode(ship.pos, t.blastRadius, t.blastDamage, t.blastImpulse, '#ff5050');
        this.game.missions.cargoLost(h.jobId, `${CARGO.small.name} WENT CRITICAL`);
      }
    }
  }

  /**
   * Cargo destroyed. Volatile cargo (or something that explodes when its time runs out) explodes, damaging
   * whatever's near, the ship included; anything else breaks up. `notify`: tell the job it's lost.
   */
  destroy(c: Cargo, how: string, notify = true, explode = c.volatile): void {
    this.remove(c);
    if (c.type === 'astronaut') this.game.achievements.astronautLost();
    const t = tuning.cargo;
    if (explode) this.game.weapons.explode(c.pos, t.blastRadius, t.blastDamage, t.blastImpulse, '#ff5050');
    else {
      this.game.burst(c.pos, 40, 220, ['#5cff8a', '#ffffff', '#b0ffc8'], 1.3, false);
      this.game.sound('cargo.lost', c.pos);
    }
    if (notify) this.game.missions.cargoLost(c.jobId, `${CARGO[c.type].name} ${how}`);
  }
}
