// The simulation. No rendering knowledge here (DESIGN §11.3 #1).

import { convexHull, insideConvex, polygonArea, satCollide } from '../core/geom';
import type { Input } from '../core/input';
import { Space } from '../core/space';
import { type V, add, clamp, cross, dot, len, norm, rotate, scale, sub, vec } from '../core/vec';
import { type Body, boundingRadius, worldVerts } from './body';
import { updateFlight } from './flight';
import { MINERALS, type MineralType, mineralShape } from '../data/minerals';
import { HULLS, STARTER_HULL } from '../data/hulls';
import { Ship } from './ship';
import { PORT_DIST, Station } from './station';
import { tuning } from './tuning';

/** 0 = large, 1 = medium, 2 = small. Large splits into 2 medium, medium into 2 small, small is destroyed. */
export type RockSize = 0 | 1 | 2;

export interface Asteroid extends Body {
  size: RockSize;
  /** Damage it can still take before it splits / is destroyed. */
  hp: number;
  /** Visual flash after a hit that didn't break it, 1 -> 0. */
  hitFlash: number;
}

export interface Bullet {
  pos: V;
  vel: V;
  life: number;
}

export interface Particle {
  pos: V;
  vel: V;
  life: number;
  maxLife: number;
  color: string;
  /** Streak length factor; 0 = dot. */
  streak: number;
  /** Pixel size multiplier. */
  size: number;
  /** Burning: colour runs white -> yellow -> orange -> red as it dies. */
  burn: boolean;
}

/** A mini asteroid thrown out by an explosion. Visual only: it trails fire and disintegrates. */
export interface Debris {
  pos: V;
  vel: V;
  angle: number;
  angVel: number;
  shape: V[];
  radius: number;
  life: number;
  maxLife: number;
}

/** A mineral fragment: fly into it to collect it, or shoot it like a small asteroid. Bounces off rocks and other fragments. */
export interface Fragment extends Body {
  type: MineralType;
  /** Rock outline in units of \`size\` (the collider is its convex hull). */
  shape: [number, number][];
  size: number;
  /** Tractor beam strength on this fragment, 0..1 (for the beam visual). */
  tractor: number;
}

/** A part of the ship was destroyed: its name grows across the screen and fades (DESIGN §5.10). */
export interface LossAlert {
  text: string;
  life: number;
  maxLife: number;
}

/** Short-lived collection effects: an expanding ring and a floating value. */
export interface Pickup {
  pos: V;
  vel: V;
  life: number;
  maxLife: number;
  color: string;
  text: string;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function sizeRadius(size: RockSize): number {
  const a = tuning.asteroids;
  return [a.radiusLarge, a.radiusMedium, a.radiusSmall][size] * rand(0.85, 1.15);
}

function sizeSpeed(size: RockSize): number {
  const a = tuning.asteroids;
  const [lo, hi] = [
    [a.speedLargeMin, a.speedLargeMax],
    [a.speedMediumMin, a.speedMediumMax],
    [a.speedSmallMin, a.speedSmallMax],
  ][size];
  return rand(lo, Math.max(lo, hi));
}

function makeAsteroid(pos: V, size: RockSize, vel: V): Asteroid {
  const radius = sizeRadius(size);
  const n = 9 + Math.floor(Math.random() * 5);
  const pts: V[] = [];
  for (let i = 0; i < n; i++) {
    const ang = ((i + rand(-0.3, 0.3)) / n) * Math.PI * 2;
    pts.push(rotate(vec(radius * rand(0.6, 1), 0), ang));
  }
  const collider = convexHull(pts);
  const mass = polygonArea(collider) * 0.004;
  const t = tuning.asteroids;
  return {
    size,
    hp: [t.hpLarge, t.hpMedium, t.hpSmall][size],
    hitFlash: 0,
    pos,
    vel,
    angle: rand(0, Math.PI * 2),
    angVel: rand(-0.6, 0.6),
    mass,
    inertia: mass * radius * radius * 0.4,
    collider,
    radius: boundingRadius(collider),
  };
}

export class Game {
  space: Space;
  ship = new Ship();
  asteroids: Asteroid[] = [];
  bullets: Bullet[] = [];
  particles: Particle[] = [];
  debris: Debris[] = [];
  fragments: Fragment[] = [];
  pickups: Pickup[] = [];
  lossAlerts: LossAlert[] = [];
  credits = 0;
  /** Fragments collected, per type. */
  collected = [0, 0, 0];
  station = new Station(vec(), 0);
  /** True while the ship is latched to the station's docking port. */
  docked = false;
  /** The ship must back away from the port before it can dock again. */
  private dockArmed = true;
  /** Auto-docking: 0 = off, 1 = lining up on the approach, 2 = drawing in to the port. The station flies the ship. */
  private autoDock: 0 | 1 | 2 = 0;
  get autoDocking(): boolean {
    return this.autoDock > 0;
  }
  /** Flashes when you try to fire with no ammo, 1 → 0. */
  noAmmoFlash = 0;
  /** "Approach slowly" warning strength, 0..1: heading for the station's shield too fast to pass through. */
  approachWarning = 0;
  /** Whether the ship is inside the station's shield (it can always leave; entering needs a slow approach). */
  private insideShield = false;
  time = 0;
  /** Camera shake energy, consumed by the renderer. */
  shake = 0;
  /** Bodies touching the ship last step / this step, so a long scrape counts as one collision. */
  private touching = new Set<Body>();
  private touchingNow = new Set<Body>();

  /** True once the ship has been destroyed. */
  get gameOver(): boolean {
    return !this.ship.alive;
  }

  constructor() {
    this.space = new Space(tuning.world.size, tuning.world.size);
    this.resetWorld();
  }

  resetWorld(): void {
    const s = tuning.world.size;
    this.space = new Space(s, s);
    const ship = this.ship;
    ship.setHull(STARTER_HULL);
    ship.pos = vec(s / 2, s / 2);
    ship.vel = vec();
    ship.angVel = 0;
    ship.angle = -Math.PI / 2;
    ship.repair();
    ship.ammo = tuning.gun.ammoStart;
    ship.nozzleLevels.fill(0);
    this.touching.clear();
    this.shake = 0;
    this.asteroids = [];
    this.bullets = [];
    this.particles = [];
    this.debris = [];
    this.fragments = [];
    this.pickups = [];
    this.lossAlerts = [];
    this.credits = 0;
    this.collected = [0, 0, 0];
    this.docked = false;
    this.dockArmed = true;
    this.autoDock = 0;
    // One station, somewhere random but not on top of the start.
    let sp = vec();
    for (let tries = 0; tries < 100; tries++) {
      sp = vec(rand(0, s), rand(0, s));
      if (len(this.space.delta(ship.pos, sp)) > tuning.station.shieldRadius + 900) break;
    }
    this.station = new Station(sp, rand(0, Math.PI * 2));
    this.insideShield = false;
    this.spawnField();
  }

  /** A mixed field of all three sizes, kept clear of the ship. */
  private spawnField(): void {
    const s = this.space.w;
    const total = tuning.asteroids.count;
    for (let i = 0; i < total; i++) {
      const size: RockSize = i < total * 0.35 ? 0 : i < total * 0.7 ? 1 : 2;
      const r = sizeRadius(size);
      let p = vec();
      for (let tries = 0; tries < 200; tries++) {
        p = vec(rand(0, s), rand(0, s));
        if (
          len(this.space.delta(this.ship.pos, p)) > 500 + r &&
          len(this.space.delta(this.station.pos, p)) > this.station.shieldRadius + r + 60 &&
          this.asteroids.every((a) => len(this.space.delta(a.pos, p)) > a.radius + r + 30)) break;
      }
      this.asteroids.push(makeAsteroid(p, size, rotate(vec(sizeSpeed(size), 0), rand(0, Math.PI * 2))));
    }
  }

  step(dt: number, input: Input): void {
    this.time += dt;
    const ship = this.ship;
    const free = ship.alive && !this.docked;
    if (free && !this.autoDock) {
      updateFlight(ship, input, dt);
      this.updateGun(input, dt);
    } else if (free) this.autopilot(dt);

    const bodies: Body[] = [...(free ? [ship] : []), ...this.asteroids, ...this.fragments];
    const frags = new Set<Body>(this.fragments);
    for (const b of bodies) {
      b.pos.x += b.vel.x * dt;
      b.pos.y += b.vel.y * dt;
      b.angle += b.angVel * dt;
      this.space.wrap(b.pos);
    }
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        // The ship collects fragments rather than bouncing off them (handled in updateFragments).
        if (bodies[i] === ship && frags.has(bodies[j])) continue;
        this.collide(bodies[i], bodies[j]);
      }
    }
    // The station hull: solid, immovable.
    for (const part of this.station.parts) for (const b of bodies) this.collide(part, b);
    this.updateStation(dt, free);
    [this.touching, this.touchingNow] = [this.touchingNow, this.touching];
    this.touchingNow.clear();

    for (const a of this.asteroids) a.hitFlash = Math.max(0, a.hitFlash - dt * 4);
    this.updateBullets(dt);
    this.updateFragments(dt);

    // Shields regenerate after a pause.
    ship.sinceHit += dt;
    ship.shieldFlash = Math.max(0, ship.shieldFlash - dt * 3);
    ship.shieldStorm = Math.max(0, ship.shieldStorm - dt * 2);
    ship.damageCooldown = Math.max(0, ship.damageCooldown - dt);
    if (this.docked) ship.shield = Math.min(tuning.shield.max, ship.shield + tuning.station.restoreRate * dt);
    else if (ship.sinceHit > tuning.shield.regenDelay) ship.shield = Math.min(tuning.shield.max, ship.shield + tuning.shield.regenRate * dt);

    // Field cleared: bring in a new one.
    if (this.asteroids.length === 0) this.spawnField();

    this.spawnExhaust(dt);
    this.updateDebris(dt);
    this.updateParticles(dt);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.noAmmoFlash = Math.max(0, this.noAmmoFlash - dt * 1.5);
  }

  // ---------- gun ----------
  private updateGun(input: Input, dt: number): void {
    const g = tuning.gun;
    const ship = this.ship;
    ship.fireCooldown = Math.max(0, ship.fireCooldown - dt);
    const wantsFire = g.fireMode === 'tap' ? input.pressed('fire') : input.down('fire') && ship.fireCooldown === 0;
    if (!wantsFire || this.bullets.length >= g.maxBullets) return;
    ship.fireCooldown = 1 / g.autoRate;
    if (ship.ammo <= 0) {
      this.noAmmoFlash = 1;
      return;
    }
    ship.ammo--;
    const dir = rotate(vec(1, 0), ship.angle);
    const pos = add(ship.pos, rotate(ship.muzzle, ship.angle));
    this.space.wrap(pos);
    const vel = add(scale(dir, g.bulletSpeed), g.inheritShipVelocity ? ship.vel : vec());
    this.bullets.push({ pos, vel, life: g.bulletLife });
  }

  private updateBullets(dt: number): void {
    const bs = this.bullets;
    for (let i = bs.length - 1; i >= 0; i--) {
      const b = bs[i];
      b.life -= dt;
      const st = this.station;
      const before = len(this.space.delta(st.pos, b.pos));
      b.pos.x += b.vel.x * dt;
      b.pos.y += b.vel.y * dt;
      this.space.wrap(b.pos);
      let hit = b.life <= 0;
      if (!hit) {
        // The station's shield stops bullets, either way through, and reacts like any other hit.
        const d = this.space.delta(st.pos, b.pos);
        const after = len(d);
        const R = st.shieldRadius;
        if (before >= R !== after >= R) {
          const n = scale(d, 1 / Math.max(1e-6, after));
          const at = add(st.pos, scale(n, R));
          st.react(n, 0.3);
          this.burst(at, 14, 160, ['#e8b0ff', '#ffffff'], 1.1, false);
          hit = true;
        } else if (after < st.extent) {
          // ...and the structure stops them too.
          for (const part of st.parts) {
            if (insideConvex(part.collider, rotate(d, -st.angle))) {
              this.burst(b.pos, 10, 140, ['#ffffff', '#ffd25a'], 1, false);
              hit = true;
              break;
            }
          }
        }
      }
      if (!hit) {
        for (let j = 0; j < this.asteroids.length; j++) {
          const a = this.asteroids[j];
          const d = this.space.delta(a.pos, b.pos);
          if (len(d) > a.radius) continue;
          if (!insideConvex(a.collider, rotate(d, -a.angle))) continue;
          a.hp -= tuning.gun.damage;
          if (a.hp <= 0) this.destroyAsteroid(j, b.vel);
          else {
            // Chipped, not broken: sparks off the surface and a flash.
            a.hitFlash = 1;
            this.burst(b.pos, 16, 220, ['#ffffff', '#fff4b0', '#ffd25a'], 1, false);
          }
          hit = true;
          break;
        }
        if (!hit) {
          for (let j = 0; j < this.fragments.length; j++) {
            const f = this.fragments[j];
            if (len(this.space.delta(f.pos, b.pos)) > f.radius) continue;
            this.fragments.splice(j, 1);
            this.explode(f.pos, f.vel, f.radius, 2);
            hit = true;
            break;
          }
        }
      }
      if (hit) bs.splice(i, 1);
    }
  }

  private destroyAsteroid(index: number, hitVel: V): void {
    const a = this.asteroids[index];
    this.asteroids.splice(index, 1);
    this.explode(a.pos, a.vel, a.radius, a.size);
    if (Math.random() < tuning.fragments.dropChance) this.dropFragment(a.pos, a.vel);
    if (a.size === 2) return;

    const next = (a.size + 1) as RockSize;
    const push = scale(hitVel, 0.04 / Math.max(1, len(hitVel) / 750)); // a nudge in the direction of the shot
    const side = rotate(vec(1, 0), Math.atan2(hitVel.y, hitVel.x) + Math.PI / 2);
    for (const sign of [1, -1]) {
      const kick = scale(rotate(side, rand(-0.5, 0.5)), sign * tuning.asteroids.splitKick * rand(0.7, 1.3));
      const pos = add(a.pos, scale(side, sign * a.radius * 0.35));
      this.space.wrap(pos);
      this.asteroids.push(makeAsteroid(pos, next, add(add(a.vel, push), kick)));
    }
  }

  /** The asteroid explosion: pixel bursts, burning mini-asteroid chunks and shake. */
  private explode(pos: V, vel: V, radius: number, size: RockSize): void {
    const a = { pos, vel, radius, size };
    const big = [1, 0.6, 0.35][a.size];
    // Big pixel burst: a hot white/yellow core plus burning embers.
    this.burst(a.pos, Math.round(90 * big + 20), 500 * big + 200, ['#ffffff', '#fff4b0', '#ffd25a', '#ffb020'], 1.6, false);
    this.burst(a.pos, Math.round(70 * big + 15), 380 * big + 150, ['#ff9a2e'], 2.2, true);
    // Mini asteroids that fly off trailing fire and disintegrate.
    const chunks = Math.round([12, 7, 4][a.size] * tuning.visual.explosionDebris);
    for (let i = 0; i < chunks; i++) {
      const r = a.radius * rand(0.15, 0.3);
      const n = 5 + Math.floor(Math.random() * 3);
      const shape = convexHull(Array.from({ length: n }, (_, k) => rotate(vec(r * rand(0.5, 1), 0), ((k + rand(-0.3, 0.3)) / n) * Math.PI * 2)));
      const life = rand(0.7, 1.6);
      this.debris.push({
        pos: add(a.pos, rotate(vec(a.radius * rand(0, 0.5), 0), rand(0, Math.PI * 2))),
        vel: add(a.vel, rotate(vec(rand(120, 420) * (0.7 + big * 0.5), 0), rand(0, Math.PI * 2))),
        angle: rand(0, Math.PI * 2),
        angVel: rand(-8, 8),
        shape,
        radius: r,
        life,
        maxLife: life,
      });
    }
    this.shake = Math.min(1.5, this.shake + 0.35 * big);
  }

  // ---------- station ----------
  private updateStation(dt: number, free: boolean): void {
    const st = this.station;
    const R = st.shieldRadius;
    const e = tuning.physics.restitution;
    // Rocks and fragments bounce off the shield.
    for (const b of [...this.asteroids, ...this.fragments]) {
      const d = this.space.delta(st.pos, b.pos);
      const dist = len(d);
      const r = b.radius * 0.85;
      if (dist > R + r || dist < R - r) continue; // only things arriving at the shield from outside
      const n = scale(d, 1 / dist);
      const vn = dot(b.vel, n);
      b.pos = add(st.pos, scale(n, R + r));
      this.space.wrap(b.pos);
      if (vn < 0) {
        b.vel = sub(b.vel, scale(n, (1 + e) * vn));
        st.react(n, Math.min(1.5, (-vn * b.mass) / 4000));
        this.burst(add(st.pos, scale(n, R)), clamp(Math.round(-vn / 6), 4, 30), -vn * 0.6, ['#e8b0ff', '#ffffff'], 1.2, false);
      }
    }

    const ship = this.ship;
    if (free) {
      // The ship: through the shield only when moving slowly; faster, it bounces like anything else.
      const d = this.space.delta(st.pos, ship.pos);
      const dist = len(d);
      const r = ship.radius * 0.8;
      if (dist < R - r) this.insideShield = true;
      else if (dist > R + r) this.insideShield = false;
      else if (!this.insideShield) {
        const n = scale(d, 1 / dist);
        const vn = dot(ship.vel, n);
        if (vn < 0 && len(ship.vel) > tuning.station.passSpeed) {
          ship.vel = sub(ship.vel, scale(n, (1 + e) * vn));
          ship.pos = add(st.pos, scale(n, R + r));
          this.space.wrap(ship.pos);
          st.react(n, Math.min(1.5, (-vn * ship.mass) / 4000));
          const at = add(st.pos, scale(n, R));
          // The station is immovable, so the ship's jolt is the whole bounce.
          this.onImpact(ship, st.parts[0], at, -vn, (1 + e) * -vn, rotate(sub(at, ship.pos), -ship.angle));
        } else if (vn < 0) {
          this.insideShield = true;
        }
      }

      // Too fast for the shield and closing on it: warn.
      {
        const dir = scale(d, -1 / Math.max(1e-6, dist)); // towards the station
        const closing = dot(ship.vel, dir);
        const tooFast = !this.insideShield && len(ship.vel) > tuning.station.passSpeed && closing > 0 && (dist - R) / closing < tuning.station.warnTime;
        this.approachWarning = clamp(this.approachWarning + (tooFast ? dt * 6 : -dt * 3), 0, 1);
      }

      // Docking: come in slowly, in front of the port, and the station takes control and guides you in.
      const fromPort = this.space.delta(st.portMouth, ship.pos);
      const portDist = len(fromPort);
      const cap = tuning.station.captureDist;
      if (!this.dockArmed && portDist > cap + 40) this.dockArmed = true;
      const inFront = portDist > 1e-6 && dot(fromPort, st.portDir) / portDist > 0.5;
      // ...and only with the nose pointing at the port, within the capture arc.
      const nose = vec(Math.cos(ship.angle), Math.sin(ship.angle));
      const facing = portDist > 1e-6 && -dot(fromPort, nose) / portDist >= Math.cos(((tuning.station.captureArc / 2) * Math.PI) / 180);
      if (!this.autoDock && this.dockArmed && this.insideShield && portDist < cap && inFront && facing && len(ship.vel) < tuning.station.dockSpeed) {
        this.autoDock = 1;
        ship.cmd = { fwd: 0, rev: 0, strafe: 0, rot: 0 };
      }
    }
    if (!free) this.approachWarning = Math.max(0, this.approachWarning - dt * 3);
    if (this.docked) {
      // Held in the port: nose in, motionless.
      ship.angle = Math.atan2(-st.portDir.y, -st.portDir.x);
      ship.pos = add(st.pos, scale(st.portDir, PORT_DIST + ship.noseDist));
      this.space.wrap(ship.pos);
      ship.vel = vec();
      ship.angVel = 0;
    }
    st.update(dt);
    // Station thruster exhaust.
    st.thrust.forEach((lvl, i) => {
      if (lvl < 0.1 || Math.random() > 60 * lvl * dt) return;
      const { at, dir } = st.thruster(i);
      const life = rand(0.2, 0.5);
      this.particles.push({
        pos: vec(at.x, at.y),
        vel: scale(rotate(dir, rand(-0.2, 0.2)), rand(120, 260)),
        life,
        maxLife: life,
        color: '#ffd0f4',
        streak: 0,
        size: 1.2,
        burn: false,
      });
    });
  }

  /** The station flies the ship: turn nose-first to the port, line up on the approach, then draw it in. */
  private autopilot(dt: number): void {
    const ship = this.ship;
    const st = this.station;
    const want = Math.atan2(-st.portDir.y, -st.portDir.x);
    let da = want - ship.angle;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    ship.angVel = clamp(da * 4, -2.5, 2.5);
    const approach = add(st.portMouth, scale(st.portDir, ship.noseDist + (this.autoDock === 1 ? 70 : 0)));
    const d = this.space.delta(ship.pos, approach);
    const dist = len(d);
    const speed = Math.min(this.autoDock === 1 ? 90 : 45, dist * 2.5);
    const want_v = dist > 1e-6 ? scale(d, speed / dist) : vec();
    ship.vel = add(ship.vel, scale(sub(want_v, ship.vel), Math.min(1, dt * 6)));
    ship.nozzleLevels.forEach((l, i) => (ship.nozzleLevels[i] = l * (1 - Math.min(1, dt * 8))));
    if (this.autoDock === 1 && dist < 6 && Math.abs(da) < 0.06) this.autoDock = 2;
    else if (this.autoDock === 2 && dist < 2.5) this.dock();
  }

  private dock(): void {
    this.autoDock = 0;
    this.docked = true;
    this.dockArmed = false;
    this.insideShield = true;
    const ship = this.ship;
    ship.nozzleLevels.fill(0);
    this.burst(this.station.portMouth, 40, 200, ['#e8b0ff', '#ffffff', '#39f6ff'], 1.2, false);
  }

  /** Dev: destroy one of the ship's working engines at random. */
  devDestroyRandomEngine(): void {
    const ship = this.ship;
    if (!ship.alive || this.docked) return;
    const working = ship.nozzles.map((_, i) => i).filter((i) => ship.engineAlive[i]);
    if (working.length === 0) return;
    const i = working[Math.floor(Math.random() * working.length)];
    this.destroyEngineNear(ship.nozzles[i].at, 0.01);
  }

  /** Dev: put the ship, stopped, in front of the docking port and facing it, so the station takes it in. */
  devTeleportToStation(): void {
    if (this.docked || this.gameOver) return;
    const st = this.station;
    const ship = this.ship;
    ship.pos = add(st.portMouth, scale(st.portDir, ship.noseDist + 120));
    this.space.wrap(ship.pos);
    ship.vel = vec();
    ship.angVel = 0;
    ship.angle = Math.atan2(-st.portDir.y, -st.portDir.x);
    ship.cmd = { fwd: 0, rev: 0, strafe: 0, rot: 0 };
    this.insideShield = true;
    this.dockArmed = true;
    this.autoDock = 0;
  }

  // ---------- station services ----------
  /** Armoury: buy a pack of shots. Returns false if you can't afford it. */
  buyAmmo(): boolean {
    const t = tuning.station;
    if (this.credits < t.ammoPrice) return false;
    this.credits -= t.ammoPrice;
    this.ship.ammo += t.ammoPack;
    return true;
  }

  /** Shipyard: buy hull `id` and fly it from now on (it comes fully repaired; the old hull isn't traded in). */
  buyHull(id: number): boolean {
    const def = HULLS.find((h) => h.id === id);
    if (!def || def === this.ship.hullDef || this.credits < def.price) return false;
    this.credits -= def.price;
    this.ship.setHull(def);
    this.ship.shield = tuning.shield.max;
    if (this.docked) this.ship.pos = add(this.station.pos, scale(this.station.portDir, PORT_DIST + this.ship.noseDist));
    this.space.wrap(this.ship.pos);
    return true;
  }

  /** Repair bay: what a hull repair costs now, and how much hull it would restore with the creds you have. */
  hullRepairQuote(): { damage: number; fullCost: number; cost: number; amount: number } {
    const max = tuning.hull.max;
    const damage = Math.max(0, max - this.ship.hull);
    const perPoint = tuning.station.hullRepairPerPoint;
    const fullCost = Math.ceil(damage * perPoint);
    if (this.credits >= fullCost) return { damage, fullCost, cost: fullCost, amount: damage };
    const amount = Math.floor(this.credits / perPoint);
    return { damage, fullCost, cost: Math.ceil(amount * perPoint), amount };
  }

  /** Repair bay: repair the hull (fully, or as far as your creds go). Returns hull points restored. */
  repairHull(): number {
    const q = this.hullRepairQuote();
    if (q.amount <= 0) return 0;
    this.credits -= q.cost;
    this.ship.hull = Math.min(tuning.hull.max, this.ship.hull + q.amount);
    return q.amount;
  }

  /** Repair bay: what rebuilding engine i costs. */
  engineRepairCost(i: number): number {
    return this.ship.nozzles[i].kind === 'main' ? tuning.station.mainEngineRepairCost : tuning.station.jetRepairCost;
  }

  /** Repair bay: rebuild destroyed engine i. Returns false if it isn't destroyed or you can't afford it. */
  repairEngine(i: number): boolean {
    const cost = this.engineRepairCost(i);
    if (this.ship.engineAlive[i] || this.credits < cost) return false;
    this.credits -= cost;
    this.ship.engineAlive[i] = true;
    return true;
  }

  /** Leave the port: the ship is pushed slowly backwards. */
  undock(): void {
    if (!this.docked) return;
    this.docked = false;
    this.ship.vel = scale(this.station.portDir, tuning.station.undockSpeed);
  }

  // ---------- mineral fragments ----------
  private dropFragment(pos: V, vel: V): void {
    const t = tuning.fragments;
    const w = [t.weightTritium, t.weightPlatinum, t.weightDiamond];
    const total = w[0] + w[1] + w[2];
    if (total <= 0) return;
    let r = Math.random() * total;
    let type: MineralType = 0;
    if ((r -= w[0]) >= 0) type = (r - w[1] < 0 ? 1 : 2) as MineralType;
    const shape = mineralShape(type);
    const collider = convexHull(shape.map(([x, y]) => vec(x * t.radius, y * t.radius)));
    const mass = polygonArea(collider) * 0.004; // same density as the asteroids
    this.fragments.push({
      pos: vec(pos.x, pos.y),
      vel: add(vel, rotate(vec(rand(20, 60), 0), rand(0, Math.PI * 2))),
      angle: rand(0, Math.PI * 2),
      angVel: rand(-1.5, 1.5),
      mass,
      inertia: mass * t.radius * t.radius * 0.4,
      collider,
      type,
      radius: boundingRadius(collider),
      shape,
      size: t.radius,
      tractor: 0,
    });
  }

  private updateFragments(dt: number): void {
    const ship = this.ship;
    const t = tuning.fragments;
    const fs = this.fragments;
    for (let i = fs.length - 1; i >= 0; i--) {
      const f = fs[i];
      if (!ship.alive || this.docked) {
        f.tractor = Math.max(0, f.tractor - dt * 4);
        continue;
      }
      const d = this.space.delta(ship.pos, f.pos);
      const dist = len(d);
      // Tractor beam: within a ship's length, the fragment is pulled in.
      const gap = dist - ship.radius - f.radius;
      if (gap < t.tractorRange * ship.length && dist > 1e-6) {
        f.tractor = Math.min(1, f.tractor + dt * 6);
        const toShip = scale(d, -1 / dist);
        const rel = sub(f.vel, ship.vel);
        const sideways = sub(rel, scale(toShip, dot(rel, toShip)));
        f.vel = add(f.vel, scale(toShip, t.tractorPull * dt));
        f.vel = sub(f.vel, scale(sideways, Math.min(1, dt * 6))); // damp orbiting so it comes straight in
      } else {
        f.tractor = Math.max(0, f.tractor - dt * 4);
      }
      // Collected on contact: no effect on the ship.
      if (dist > ship.radius + f.radius) continue;
      const local = rotate(d, -ship.angle);
      if (dist > ship.radius * 0.6 + f.radius && !insideConvex(ship.collider.map((p) => scale(p, 1 + f.radius / ship.radius)), local)) continue;
      fs.splice(i, 1);
      const value = [t.valueTritium, t.valuePlatinum, t.valueDiamond][f.type];
      this.credits += value;
      this.collected[f.type]++;
      const color = MINERALS[f.type].color;
      this.burst(f.pos, 70, 420, [color, '#ffffff', color], 1.4, false);
      this.burst(f.pos, 30, 260, [color], 1.8, false);
      this.pickups.push({ pos: vec(f.pos.x, f.pos.y), vel: add(scale(ship.vel, 0.5), vec(0, -40)), life: 1.2, maxLife: 1.2, color, text: `${MINERALS[f.type].name}  +${value} CREDS` });
    }
    for (const a of this.lossAlerts) a.life -= dt;
    this.lossAlerts = this.lossAlerts.filter((a) => a.life > 0);
    const ps = this.pickups;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) {
        ps.splice(i, 1);
        continue;
      }
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
      this.space.wrap(p.pos);
    }
  }

  // ---------- collisions ----------
  private collide(A: Body, B: Body): void {
    const d = this.space.delta(A.pos, B.pos);
    if (len(d) > A.radius + B.radius) return;
    const bPos = add(A.pos, d); // B's position in A's frame (handles the wrap seam)
    const c = satCollide(worldVerts(A, A.pos), worldVerts(B, bPos));
    if (!c) return;
    const ship = this.ship;
    if (A === ship || B === ship) {
      const other = A === ship ? B : A;
      this.touchingNow.add(other);
      // Scraping with the shield out grinds off any engine the contact passes close to.
      if (ship.shield <= 0 && this.touching.has(other)) {
        const local = rotate(sub(c.point, A === ship ? A.pos : bPos), -ship.angle);
        if (ship.damageCooldown <= 0 && this.destroyEngineNear(local, tuning.hull.scrapeReach)) ship.damageCooldown = tuning.shield.hitCooldown;
      }
    }
    const n = c.normal;
    const ra = sub(c.point, A.pos);
    const rb = sub(c.point, bPos);
    const invA = 1 / A.mass;
    const invB = 1 / B.mass;
    const invIA = 1 / A.inertia;
    const invIB = 1 / B.inertia;

    const velAt = (b: Body, r: V): V => add(b.vel, vec(-b.angVel * r.y, b.angVel * r.x));
    const vrel = sub(velAt(B, rb), velAt(A, ra));
    const vn = dot(vrel, n);

    if (vn < 0) {
      const raN = cross(ra, n);
      const rbN = cross(rb, n);
      const j = (-(1 + tuning.physics.restitution) * vn) / (invA + invB + raN * raN * invIA + rbN * rbN * invIB);
      const imp = scale(n, j);
      A.vel = sub(A.vel, scale(imp, invA));
      A.angVel -= cross(ra, imp) * invIA;
      B.vel = add(B.vel, scale(imp, invB));
      B.angVel += cross(rb, imp) * invIB;

      // Friction: this is what makes glancing blows spin you.
      const tv = sub(vrel, scale(n, vn));
      const tl = len(tv);
      if (tl > 1e-6) {
        const t = scale(tv, 1 / tl);
        const raT = cross(ra, t);
        const rbT = cross(rb, t);
        let jt = -dot(vrel, t) / (invA + invB + raT * raT * invIA + rbT * rbT * invIB);
        jt = clamp(jt, -j * tuning.physics.friction, j * tuning.physics.friction);
        const ti = scale(t, jt);
        A.vel = sub(A.vel, scale(ti, invA));
        A.angVel -= cross(ra, ti) * invIA;
        B.vel = add(B.vel, scale(ti, invB));
        B.angVel += cross(rb, ti) * invIB;
      }
      // Contact point in the ship's own frame, for finding the nearest engine.
      const shipLocal = A === ship ? rotate(ra, -ship.angle) : rotate(rb, -ship.angle);
      // The ship's jolt: how much the impact changed its velocity (impulse / ship mass).
      const jolt = A === ship ? j * invA : B === ship ? j * invB : 0;
      this.onImpact(A, B, c.point, -vn, jolt, shipLocal);
    }

    // Push apart so bodies never sink into each other.
    const corr = (Math.max(c.depth - 0.3, 0) * 0.8) / (invA + invB);
    A.pos = sub(A.pos, scale(n, corr * invA));
    B.pos = add(B.pos, scale(n, corr * invB));
    this.space.wrap(A.pos);
    this.space.wrap(B.pos);
  }

  /** `speed` is the closing speed (for effects); `jolt` is the ship's change in velocity, which sets the damage (DESIGN §5.10). */
  private onImpact(A: Body, B: Body, point: V, speed: number, jolt: number, shipLocal: V): void {
    const p = vec(point.x, point.y);
    this.space.wrap(p);
    if (A === this.ship || B === this.ship) {
      const ship = this.ship;
      const other = A === ship ? B : A;
      const dmg = Math.max(0, jolt - tuning.shield.threshold) * tuning.shield.damageScale;
      this.burst(p, clamp(Math.round(speed / 4), 6, 90), speed, ['#ffd25a', '#ffffff', '#4a8cff'], 1.4, false);
      // Damage can only land once per cooldown, so there's a chance to escape after a hit.
      if (dmg > 0 && ship.damageCooldown <= 0) {
        ship.damageCooldown = tuning.shield.hitCooldown;
        const shieldWasOut = ship.shield <= 0;
        // The shield soaks what it can; the rest goes into the hull (both can happen in one hit).
        const absorbed = Math.min(ship.shield, dmg);
        ship.shield -= absorbed;
        if (absorbed > 0) ship.shieldStorm = 1;
        const overflow = dmg - absorbed;
        if (overflow > 0) ship.hull = Math.max(0, ship.hull - overflow);
        // A new collision with the shield already out knocks out the engine nearest the contact.
        if (shieldWasOut && !this.touching.has(other)) this.destroyEngineNear(shipLocal);
        ship.sinceHit = 0;
        ship.shieldFlash = 1;
        this.shake = Math.min(1.5, this.shake + dmg / 25);
        if (ship.hull <= 0) this.destroyShip();
      }
    } else if (speed > 30) {
      this.burst(p, clamp(Math.round(speed / 8), 3, 30), speed * 0.6, ['#ffb020', '#ffd25a'], 1.2, false);
    }
  }

  // ---------- ship damage ----------
  /** Destroys the working engine nearest `local` (ship frame), if one is within `reach`. */
  private destroyEngineNear(local: V, reach = Infinity): boolean {
    const ship = this.ship;
    let best = -1;
    let bestD = Infinity;
    ship.nozzles.forEach((n, i) => {
      if (!ship.engineAlive[i]) return;
      const d = len(sub(n.at, local));
      if (d < bestD && d <= reach) [best, bestD] = [i, d];
    });
    if (best < 0) return false;
    ship.engineAlive[best] = false;
    ship.nozzleLevels[best] = 0;
    this.lossAlerts.push({ text: `${ship.nozzles[best].name} DESTROYED`, life: 2, maxLife: 2 });
    const at = add(ship.pos, rotate(ship.nozzles[best].at, ship.angle));
    this.space.wrap(at);
    this.burst(at, 40, 300, ['#ffffff', '#aef6ff', '#39f6ff'], 1.4, false);
    this.burst(at, 30, 220, ['#ff9a2e'], 2, true);
    this.shake = Math.min(1.5, this.shake + 0.4);
    return true;
  }

  private destroyShip(): void {
    const ship = this.ship;
    if (!ship.alive) return;
    ship.alive = false;
    ship.nozzleLevels.fill(0);
    ship.shieldFlash = 0;
    ship.shieldStorm = 0;
    this.burst(ship.pos, 160, 600, ['#ffffff', '#aef6ff', '#39f6ff', '#fff4b0'], 1.6, false);
    this.burst(ship.pos, 120, 450, ['#ff9a2e'], 2.2, true);
    for (let i = 0; i < 10; i++) {
      const r = ship.radius * rand(0.2, 0.4);
      const n = 4 + Math.floor(Math.random() * 3);
      const shape = convexHull(Array.from({ length: n }, (_, k) => rotate(vec(r * rand(0.5, 1), 0), ((k + rand(-0.3, 0.3)) / n) * Math.PI * 2)));
      const life = rand(0.9, 2);
      this.debris.push({
        pos: vec(ship.pos.x, ship.pos.y),
        vel: add(ship.vel, rotate(vec(rand(100, 380), 0), rand(0, Math.PI * 2))),
        angle: rand(0, Math.PI * 2),
        angVel: rand(-8, 8),
        shape,
        radius: r,
        life,
        maxLife: life,
      });
    }
    this.shake = 1.5;
  }

  // ---------- particles ----------
  burst(at: V, count: number, speed: number, colors: string[], size = 1, burn = false): void {
    count = Math.round(count * tuning.visual.explosionParticles);
    for (let i = 0; i < count; i++) {
      const life = rand(0.35, 1.3);
      this.particles.push({
        pos: vec(at.x, at.y),
        vel: rotate(vec(rand(0.15, 1) * Math.min(900, 120 + speed * 1.8), 0), rand(0, Math.PI * 2)),
        life,
        maxLife: life,
        color: colors[i % colors.length],
        streak: burn || Math.random() < 0.5 ? 0 : 1,
        size: size * rand(0.7, 1.4),
        burn,
      });
    }
  }

  private updateDebris(dt: number): void {
    const ds = this.debris;
    for (let i = ds.length - 1; i >= 0; i--) {
      const d = ds[i];
      d.life -= dt;
      if (d.life <= 0) {
        // Disintegrate into a final puff of embers.
        this.burst(d.pos, 8, 120, ['#ffb020'], 1.6, true);
        ds[i] = ds[ds.length - 1];
        ds.pop();
        continue;
      }
      d.pos.x += d.vel.x * dt;
      d.pos.y += d.vel.y * dt;
      d.angle += d.angVel * dt;
      d.vel = scale(d.vel, 1 - dt * 0.6);
      this.space.wrap(d.pos);
      // Burning tail of pixel particles.
      const f = d.life / d.maxLife;
      const emit = 90 * dt * (0.4 + f);
      const behind = scale(norm(d.vel), -d.radius * (0.4 + 0.6 * f));
      for (let k = 0; k < Math.floor(emit) + (Math.random() < emit % 1 ? 1 : 0); k++) {
        const life = rand(0.25, 0.7);
        this.particles.push({
          pos: vec(d.pos.x + behind.x + rand(-3, 3), d.pos.y + behind.y + rand(-3, 3)),
          vel: add(scale(d.vel, rand(0.05, 0.25)), rotate(vec(rand(5, 40), 0), rand(0, Math.PI * 2))),
          life,
          maxLife: life,
          color: '#ff9a2e',
          streak: 0,
          size: rand(1, 2.2),
          burn: true,
        });
      }
    }
  }

  private spawnExhaust(dt: number): void {
    if (!tuning.visual.exhaust || !this.ship.alive) return;
    const ship = this.ship;
    ship.nozzles.forEach((n, i) => {
      const lvl = ship.nozzleLevels[i];
      if (lvl < 0.15) return;
      const rate = (n.kind === 'main' ? 70 : 25) * lvl * n.size;
      if (Math.random() > rate * dt) return;
      const dir = rotate(n.dir, ship.angle);
      const at = add(ship.pos, rotate(n.at, ship.angle));
      const life = rand(0.2, 0.5);
      this.particles.push({
        pos: at,
        vel: add(ship.vel, scale(rotate(dir, rand(-0.25, 0.25)), rand(150, 320) * (n.kind === 'main' ? 1 : 0.5))),
        life,
        maxLife: life,
        color: n.kind === 'main' ? '#ff9a2e' : '#aef6ff',
        streak: 0,
        size: 1,
        burn: false,
      });
    });
  }

  private updateParticles(dt: number): void {
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) {
        ps[i] = ps[ps.length - 1];
        ps.pop();
        continue;
      }
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
      p.vel = scale(p.vel, 1 - dt * 1.5);
      this.space.wrap(p.pos);
    }
  }
}
