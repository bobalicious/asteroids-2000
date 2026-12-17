// The simulation. No rendering knowledge here (DESIGN §11.3 #1).

import { convexHull, insideConvex, polygonArea, satCollide } from '../core/geom';
import type { Input } from '../core/input';
import { Space } from '../core/space';
import { type V, add, clamp, cross, dot, len, norm, rotate, scale, sub, vec } from '../core/vec';
import { type Body, boundingRadius, worldVerts } from './body';
import { updateFlight } from './flight';
import { Reputation } from './reputation';
import { Achievements } from './achievements';
import { MINERALS, type MineralType, mineralShape } from '../data/minerals';
import { HULLS, STARTER_HULL } from '../data/hulls';
import { WEAPONS, type WeaponKind } from '../data/weapons';
import { HOME_STATION, STATIONS } from '../data/stations';
import { Loadout } from './loadout';
import { CargoSystem, isCargo } from './cargo';
import { AnomalySystem } from './anomalies';
import { CARGO } from '../data/cargo';
import { Missions } from './missions';
import { Ship, stormOn, zeroCmd } from './ship';
import { Pilots } from './pilots';
import { SHIP_SCALE } from '../data/shipDef';
import { Weapons } from './weapons';
import { Station, shieldK } from './station';
import { tuning } from './tuning';
import type { GameMode } from './saves';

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
  damage: number;
  kind: 'pea' | 'rapid';
  /** Another pilot's ship that fired it (none: you). */
  owner?: Ship;
  /** Ships it has already flown close past (each counts once as being shot at). */
  passed?: Set<Ship>;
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
  /** A piece of a ship (a bit of its outline): an open line in its colour, not a burning chunk of rock. */
  bit?: string;
}

/** The 'whoomp' of a ship going up: a flash and a shock ring racing out, as big as the ship was. */
export interface Whoomp {
  pos: V;
  vel: V;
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
  /** Seconds since it broke off: it goes after tuning.fragments.life. */
  age: number;
}

/**
 * Text that grows across the screen from the ship and fades: a part of the ship destroyed (DESIGN §5.10),
 * and job events (grapple attached, delivered, failed...). Tone sets the colour.
 */
export interface LossAlert {
  text: string;
  life: number;
  maxLife: number;
  tone: AlertTone;
  /** Its line in the stack, kept until it's gone, so the others don't jump when one ends before them. */
  slot: number;
}
/** warn: red (losses, failures); good: gold (delivered, grappled); info: cyan. */
export type AlertTone = 'warn' | 'good' | 'info';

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
  /** Hidden reputation scores (DESIGN §8.6): a new game starts again from nothing. */
  rep = new Reputation();
  /** Kept across games (in the browser). */
  achievements = new Achievements(this);
  /** Other pilots (DESIGN §7.7). */
  pilots = new Pilots(this);
  /** When you last touched each thing (shot it, shoved it, hit it): what it then hits counts as you (§7.7). */
  private blame = new WeakMap<object, number>();
  /** When "PORT BUSY" was last shown. */
  private portBusyAt = -99;
  /** Dev: the dev panel is open (reputation and job numbers shown). */
  devView = false;
  asteroids: Asteroid[] = [];
  bullets: Bullet[] = [];
  particles: Particle[] = [];
  debris: Debris[] = [];
  whoomps: Whoomp[] = [];
  fragments: Fragment[] = [];
  pickups: Pickup[] = [];
  lossAlerts: LossAlert[] = [];
  /** Sound events since main.ts last played them (docs/SOUND.md): an event id, where (none: yours or the interface's), and its size. */
  sounds: { id: string; at?: V; k: number }[] = [];
  /** What you own and have fitted (DESIGN §5.11). */
  loadout = new Loadout();
  /** Firing, missiles, shockwaves, the tractor beam. */
  weapons = new Weapons(this);
  credits = 0;
  /** Fragments collected, per type. */
  collected = [0, 0, 0];
  /** Every station, in STATIONS order (DESIGN §7.6). */
  stations: Station[] = [];
  /** The station you're docked at, or the nearest one: the one the docking and shield rules act on for the ship. */
  station!: Station;
  /** Delivery jobs (DESIGN §8.3). */
  /** Job cargo out in the world, and what's on the grapple. */
  cargo = new CargoSystem(this);
  /** Things to scan out in space (black holes, rifts...), and what they do. */
  anomalies = new AnomalySystem(this);
  missions = new Missions(this);
  /** True while the ship is latched to the station's docking port. */
  docked = false;
  /** Seconds after undocking before a station will take the ship in again. */
  private dockGrace = 0;
  /** Seconds the station has been pulling the ship in (it finishes the job if this runs long). */
  private autoDockTime = 0;
  /** Auto-docking: 0 = off, 1 = lining up on the approach, 2 = drawing in to the port. The station flies the ship. */
  private autoDock: 0 | 1 | 2 = 0;
  get autoDocking(): boolean {
    return this.autoDock > 0;
  }
  /** Behind the start menu (showcase): the world runs, but nothing counts for you (achievements). */
  showcasing = false;
  /** How this game saves (DESIGN §10, §11.4), and its slot (-1: none; behind the start menu, the reel). */
  mode: GameMode | null = null;
  slot = -1;
  /** Seconds played in this game (not counting pauses or the start menu). */
  playTime = 0;
  /** Seconds the station has been drawing you in (0 while lining up). */
  get autoDockFor(): number {
    return this.autoDockTime;
  }
  /** When the "clear to dock" beeps last played. */
  private beckonAt = -99;
  /** "Approach slowly" warning strength, 0..1: heading for the station's shield too fast to pass through. */
  approachWarning = 0;
  /** Whether the ship is inside the station's shield (it can always leave; entering needs a slow approach). No weapons in there. */
  insideShield = false;
  time = 0;
  /** Camera shake energy, consumed by the renderer. */
  shake = 0;
  /** Bodies touching the ship last step / this step, so a long scrape counts as one collision. */
  private touching = new Set<Body>();
  private touchingNow = new Set<Body>();
  /** Is anything touching the ship this step (a rock, a station, cargo, another ship)? */
  get shipTouching(): boolean {
    return this.touchingNow.size > 0;
  }

  /**
   * The escape pod (DESIGN §5.10), from the moment the ship is destroyed until you wake up at a station:
   * it drifts away (a body like any other: it bounces off rocks and pushes them), the screen fades to black,
   * and you're docked at the station nearest the pod. `t` is the time since it ejected.
   */
  escape: (Body & { t: number; orbiting: number }) | null = null;
  /** Fading back in after an escape, 1 → 0. */
  private wake = 0;
  /** Bumped when the view should cut rather than pan (waking up at a station). */
  cuts = 0;

  /** True once the ship has been destroyed, with no escape pod. */
  get gameOver(): boolean {
    return !this.ship.alive && !this.escape;
  }

  /** How dark the screen is, 0..1: fading out after the escape, and back in at the station. */
  get fade(): number {
    const p = tuning.weapons.pod;
    if (this.escape) return clamp((this.escape.t - p.drift) / p.fadeOut, 0, 1);
    return this.wake;
  }

  constructor() {
    this.space = new Space(tuning.world.size, tuning.world.size);
    this.resetWorld();
  }

  stationById(id: number): Station {
    return this.stations.find((s) => s.id === id) ?? this.stations[0];
  }

  /** The station nearest a point. */
  nearestStation(p: V): Station {
    let best = this.stations[0];
    let bestD = Infinity;
    for (const st of this.stations) {
      const d = len(this.space.delta(p, st.pos));
      if (d < bestD) [best, bestD] = [st, d];
    }
    return best;
  }

  resetWorld(): void {
    const s = tuning.world.size;
    this.space = new Space(s, s);
    const ship = this.ship;
    // The stations: fixed places, the same every game.
    this.stations = STATIONS.map((d) => new Station(vec(d.at[0] * s, d.at[1] * s), (d.turnDeg * Math.PI) / 180, d));
    this.station = this.stationById(HOME_STATION);
    // Start just outside the home station's shield, in front of its first docking port and facing it.
    const home = this.station;
    home.port = 0;
    ship.setHull(STARTER_HULL);
    ship.pos = add(home.pos, scale(home.portDir, home.shieldRadius + 700));
    this.space.wrap(ship.pos);
    ship.vel = vec();
    ship.angVel = 0;
    ship.angle = Math.atan2(-home.portDir.y, -home.portDir.x);
    ship.repair();
    this.loadout.reset(ship.hardpoints.length);
    this.weapons.reset();
    ship.nozzleLevels.fill(0);
    this.touching.clear();
    this.shake = 0;
    this.asteroids = [];
    this.bullets = [];
    this.particles = [];
    this.debris = [];
    this.whoomps = [];
    this.fragments = [];
    this.pickups = [];
    this.lossAlerts = [];
    this.credits = 0;
    this.playTime = 0;
    this.showcasing = false;
    this.rep.reset();
    this.achievements.newGame();
    this.collected = [0, 0, 0];
    this.docked = false;
    this.dockGrace = 0;
    this.autoDock = 0;
    this.insideShield = false;
    this.escape = null;
    this.wake = 0;
    this.cuts++;
    this.cargo.reset();
    this.anomalies.reset();
    this.missions.reset();
    this.spawnField();
    this.pilots.reset();
  }

  /**
   * Behind the start menu: a new world going about its business, your ship parked out of the way (docked at the
   * home station, out of sight, nothing to do with you). Returns a station to watch (any but the home one).
   * Starting a game resets the world again (resetWorld).
   */
  showcase(): Station {
    this.resetWorld();
    this.showcasing = true;
    this.mode = null;
    this.slot = -1;
    const home = this.station;
    const ship = this.ship;
    home.port = 0;
    ship.pos = add(home.portMouth, scale(home.portDir, ship.noseDist));
    this.space.wrap(ship.pos);
    ship.angle = Math.atan2(-home.portDir.y, -home.portDir.x);
    this.insideShield = true;
    this.docked = true;
    const others = this.stations.filter((st) => st !== home);
    return others[Math.floor(Math.random() * others.length)] ?? home;
  }

  /** A mixed field of all three sizes, kept clear of the ship. */
  private spawnField(): void {
    const total = tuning.asteroids.count;
    for (let i = 0; i < total; i++) {
      const size: RockSize = i < total * 0.35 ? 0 : i < total * 0.7 ? 1 : 2;
      this.spawnRock(size, 500);
    }
  }

  /** A new rock somewhere clear: at least `fromShip` wu from the ship, outside every shield, not on another rock. */
  private spawnRock(size: RockSize, fromShip: number): void {
    const s = this.space.w;
    const r = sizeRadius(size);
    let p = vec();
    for (let tries = 0; tries < 200; tries++) {
      p = vec(rand(0, s), rand(0, s));
      if (
        len(this.space.delta(this.ship.pos, p)) > fromShip + r &&
        this.stations.every((st) => len(this.space.delta(st.pos, p)) > st.shieldRadius + r + 60) &&
        this.asteroids.every((a) => len(this.space.delta(a.pos, p)) > a.radius + r + 30)) break;
    }
    this.asteroids.push(makeAsteroid(p, size, rotate(vec(sizeSpeed(size), 0), rand(0, Math.PI * 2))));
  }

  /** Sometimes a destroyed rock is replaced by a new one off screen (size mix tuned to keep the field steady). */
  private maybeRespawnRock(): void {
    const t = tuning.asteroids;
    // Steered towards the field's starting count: more likely with too few rocks, less with too many.
    const chance = clamp(t.respawnChance + t.respawnGain * ((t.count - this.asteroids.length) / t.count), 0, 1);
    if (Math.random() >= chance) return;
    const x = Math.random();
    const size: RockSize = x < t.respawnLarge ? 0 : x < t.respawnLarge + t.respawnMedium ? 1 : 2;
    // Off screen: past the corner of a wide view, plus room for the camera's offset from the ship.
    this.spawnRock(size, tuning.camera.viewHeight * 1.6);
  }

  step(dt: number, input: Input): void {
    this.time += dt;
    if (!this.showcasing && !this.gameOver) this.playTime += dt;
    this.updateEscape(dt);
    const ship = this.ship;
    const free = ship.alive && !this.docked;
    if (free && !this.autoDock) {
      updateFlight(ship, input, dt);
      this.weapons.updateControls(input, dt);
      if (input.pressed('release') && this.cargo.towed) {
        this.achievements.cargoFlung(this.cargo.towed);
        this.cargo.release();
        this.sound('grapple.off');
        this.announce('GRAPPLE RELEASED', 'info');
      }
    } else if (free) this.autopilot(dt);
    this.pilots.control(dt);
    if (!ship.alive && this.cargo.towed) this.cargo.release();
    this.anomalies.update(dt, free && !this.autoDock);

    // While the station pulls the ship in, it holds it: nothing can knock it off course (nor what it's towing).
    const towed = this.cargo.towed;
    const towHeld = !!towed && (this.autoDock > 0 || this.docked);
    const bodies: Body[] = [
      ...(free && !this.autoDock ? [ship] : []),
      ...(this.escape ? [this.escape] : []),
      ...this.pilots.flyingShips(),
      ...this.asteroids,
      ...this.fragments,
      ...this.cargo.items.filter((c) => !(towHeld && c === towed)),
    ];
    if (free && this.autoDock) {
      for (const b of towHeld ? [ship, towed!] : [ship]) {
        b.pos.x += b.vel.x * dt;
        b.pos.y += b.vel.y * dt;
        b.angle += b.angVel * dt;
        this.space.wrap(b.pos);
      }
    }
    const frags = new Set<Body>(this.fragments);
    for (const b of bodies) {
      b.pos.x += b.vel.x * dt;
      b.pos.y += b.vel.y * dt;
      b.angle += b.angVel * dt;
      this.space.wrap(b.pos);
    }
    this.forEachNearPair(bodies, (a, b) => {
      // Ships collect fragments rather than bouncing off them (yours in updateFragments, others' in Pilots).
      if ((a instanceof Ship && frags.has(b)) || (b instanceof Ship && frags.has(a))) return;
      // The bar keeps the ship and what it's towing apart.
      if ((a === ship && b === towed) || (b === ship && a === towed)) return;
      this.collide(a, b);
    });
    // Station hulls: solid, immovable.
    for (const st of this.stations) {
      for (const b of bodies) {
        if (len(this.space.delta(st.pos, b.pos)) > st.extent + b.radius) continue;
        for (const part of st.parts) this.collide(part, b);
      }
    }
    // The ship's docking and shield rules follow the nearest station (they're far apart).
    if (free && !this.autoDock) {
      const near = this.nearestStation(ship.pos);
      if (near !== this.station) {
        this.station = near;
        this.insideShield = len(this.space.delta(near.pos, ship.pos)) < near.shieldRadius;
      }
    }
    // The grapple's bar (the station holds the ship still against it while docking).
    if (free) this.cargo.constrain(this.autoDock > 0);
    this.updateStation(dt, free);
    this.pilots.afterMove(dt);
    if (this.docked) this.cargo.holdAtPort();
    this.cargo.update(dt, this.docked || this.autoDock > 0);
    this.missions.update(dt);
    if (!this.gameOver && !this.showcasing) this.achievements.tick(dt);
    [this.touching, this.touchingNow] = [this.touchingNow, this.touching];
    this.touchingNow.clear();

    for (const a of this.asteroids) a.hitFlash = Math.max(0, a.hitFlash - dt * 4);
    this.updateBullets(dt);
    this.weapons.update(dt);
    this.updateFragments(dt);

    // Shields regenerate after a pause.
    ship.sinceHit += dt;
    ship.shieldFlash = Math.max(0, ship.shieldFlash - dt * 3);
    ship.shieldStorm = Math.max(0, ship.shieldStorm - (dt * 2) / Math.sqrt(ship.stormSize));
    ship.damageCooldown = Math.max(0, ship.damageCooldown - dt);
    if (this.docked) ship.shield = Math.min(tuning.shield.max, ship.shield + tuning.station.restoreRate * dt);
    else if (ship.sinceHit > tuning.shield.regenDelay) ship.shield = Math.min(tuning.shield.max, ship.shield + tuning.shield.regenRate * dt);

    // Field cleared: bring in a new one.
    if (this.asteroids.length === 0) this.spawnField();

    this.spawnExhaust(dt);
    this.updateDebris(dt);
    this.updateParticles(dt);
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  /**
   * Calls `fn` once for every pair of bodies close enough that they might touch. Bodies are binned into a
   * grid (cells at least as wide as the two largest bodies) and only neighbouring cells are compared, so a
   * world with thousands of rocks costs about the same per rock as a small one. Handles the wrap seam.
   */
  private forEachNearPair(bodies: Body[], fn: (a: Body, b: Body) => void): void {
    const n = bodies.length;
    let maxR = 1;
    for (const b of bodies) maxR = Math.max(maxR, b.radius);
    const { w, h } = this.space;
    const nx = Math.max(1, Math.floor(w / (2 * maxR + 1)));
    const ny = Math.max(1, Math.floor(h / (2 * maxR + 1)));
    const cw = w / nx;
    const ch = h / ny;
    // Counting sort of body indexes by cell: start[c]..start[c+1] in `order` are the bodies in cell c.
    const cellOf = new Int32Array(n);
    const start = new Int32Array(nx * ny + 1);
    for (let i = 0; i < n; i++) {
      const p = bodies[i].pos;
      const cx = Math.min(nx - 1, Math.max(0, Math.floor(p.x / cw)));
      const cy = Math.min(ny - 1, Math.max(0, Math.floor(p.y / ch)));
      cellOf[i] = cy * nx + cx;
      start[cellOf[i] + 1]++;
    }
    for (let c = 0; c < nx * ny; c++) start[c + 1] += start[c];
    const fill = start.slice(0, nx * ny);
    const order = new Int32Array(n);
    for (let i = 0; i < n; i++) order[fill[cellOf[i]]++] = i;
    const hw = w / 2;
    const hh = h / 2;
    const test = (a: Body, b: Body) => {
      // Quick bounding-circle test (across the wrap seam) before the full check.
      let ddx = b.pos.x - a.pos.x;
      let ddy = b.pos.y - a.pos.y;
      if (ddx > hw) ddx -= w;
      else if (ddx < -hw) ddx += w;
      if (ddy > hh) ddy -= h;
      else if (ddy < -hh) ddy += h;
      const r = a.radius + b.radius;
      if (ddx * ddx + ddy * ddy <= r * r) fn(a, b);
    };
    // Each cell against itself and its forward neighbours, so each pair of cells is visited once.
    // (Tiny grids, where neighbours wrap onto each other, fall back to checking everything.)
    if (nx < 3 || ny < 3) {
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) test(bodies[i], bodies[j]);
      return;
    }
    const fwd = [
      [1, 0],
      [-1, 1],
      [0, 1],
      [1, 1],
    ];
    for (let cy = 0; cy < ny; cy++) {
      for (let cx = 0; cx < nx; cx++) {
        const c = cy * nx + cx;
        const c0 = start[c];
        const c1 = start[c + 1];
        if (c0 === c1) continue;
        for (let p = c0; p < c1; p++) for (let q = p + 1; q < c1; q++) test(bodies[order[p]], bodies[order[q]]);
        for (const [dx, dy] of fwd) {
          const k = ((cy + dy) % ny) * nx + ((cx + dx + nx) % nx);
          for (let p = c0; p < c1; p++) for (let q = start[k]; q < start[k + 1]; q++) test(bodies[order[p]], bodies[order[q]]);
        }
      }
    }
  }

  // ---------- projectiles ----------
  /**
   * A projectile moving from `before` to `after`: the station's shield stops it (either way through,
   * with the shield's reaction), and so does the station's structure. Returns where it stopped, or null.
   */
  projectileBlocked(before: V, after: V, force = 0.3): V | null {
    const st = this.nearestStation(after);
    const d0 = len(this.space.delta(st.pos, before));
    const d = this.space.delta(st.pos, after);
    const d1 = len(d);
    const R = st.shieldRadius;
    if (d0 >= R !== d1 >= R) {
      const n = scale(d, 1 / Math.max(1e-6, d1));
      const at = add(st.pos, scale(n, R));
      this.space.wrap(at);
      const k = shieldK(force * 4000);
      st.react(n, k);
      this.burst(at, Math.round(6 + 8 * k), 160 * Math.sqrt(k), ['#e8b0ff', '#ffffff'], 1.1, false);
      this.sound('shield.station', at, k);
      return at;
    }
    if (d1 < st.extent) {
      for (const part of st.parts) {
        if (insideConvex(part.collider, rotate(d, -st.angle))) {
          this.burst(after, 10, 140, ['#ffffff', '#ffd25a'], 1, false);
          this.sound('hit.rock', after);
          return vec(after.x, after.y);
        }
      }
    }
    return null;
  }

  /** Is world point `p` inside body `b`'s outline (grown by `pad` wu)? */
  pointInBody(b: Body, p: V, pad = 0): boolean {
    const d = this.space.delta(b.pos, p);
    const dist = len(d);
    if (dist > b.radius + pad) return false;
    if (dist < pad) return true;
    const local = rotate(d, -b.angle);
    return insideConvex(b.collider, pad > 0 ? scale(local, Math.max(0, dist - pad) / dist) : local);
  }

  /** Are two points on the same side of the station's shield? (Blasts and waves don't cross it.) */
  sameSideOfShield(a: V, b: V): boolean {
    return this.stations.every((st) => {
      const R = st.shieldRadius;
      return len(this.space.delta(st.pos, a)) < R === len(this.space.delta(st.pos, b)) < R;
    });
  }

  private updateBullets(dt: number): void {
    const bs = this.bullets;
    for (let i = bs.length - 1; i >= 0; i--) {
      const b = bs[i];
      b.life -= dt;
      const before = vec(b.pos.x, b.pos.y);
      b.pos.x += b.vel.x * dt;
      b.pos.y += b.vel.y * dt;
      this.space.wrap(b.pos);
      if (b.life <= 0) {
        // Out of range: it visibly ends, in a small fizzle of sparks carried on a little way.
        this.fizzle(b);
        bs.splice(i, 1);
        continue;
      }
      let hit = this.projectileBlocked(before, b.pos, b.damage * 0.3) !== null;
      const yours = !b.owner;
      const by = b.owner ?? this.ship;
      if (!hit) {
        for (const a of this.asteroids) {
          if (!this.pointInBody(a, b.pos)) continue;
          this.hitAsteroid(a, b.damage, b.vel, b.pos, yours);
          hit = true;
          break;
        }
      }
      if (!hit) {
        // Other pilots' ships (not the one that fired it): hit, or a near miss (it saw the shot go by).
        for (const s of this.pilots.flyingShips()) {
          if (s === b.owner) continue;
          const d = len(this.space.delta(s.pos, b.pos));
          if (this.pointInBody(s, b.pos)) {
            this.pilots.damage(this.pilots.pilotOf(s)!, b.damage * tuning.pilots.shotDamage * tuning.pilots.weaponShips, rotate(this.space.delta(s.pos, b.pos), -s.angle), true, by);
            this.burst(b.pos, 12, 200, ['#ffffff', '#4a8cff'], 1, false);
            this.sound('hit.ship', b.pos);
            hit = true;
            break;
          }
          if (d < s.radius + tuning.pilots.nearMiss && !b.passed?.has(s)) {
            (b.passed ??= new Set()).add(s);
            this.pilots.shotAt(this.pilots.pilotOf(s)!, by);
          }
        }
      }
      // Another pilot's shot can hit you.
      if (!hit && b.owner && this.ship.alive && !this.docked && this.pointInBody(this.ship, b.pos)) {
        this.damageShip(b.damage * tuning.pilots.shotDamage * tuning.pilots.weaponShips, rotate(this.space.delta(this.ship.pos, b.pos), -this.ship.angle), true);
        this.pilots.hit(b.owner, this.ship);
        this.burst(b.pos, 12, 200, ['#ffffff', '#4a8cff'], 1, false);
        hit = true;
      }
      if (!hit) {
        for (const f of this.fragments) {
          if (len(this.space.delta(f.pos, b.pos)) > f.radius) continue;
          this.breakFragment(f, yours);
          hit = true;
          break;
        }
      }
      if (hit) bs.splice(i, 1);
    }
  }

  /** You touched `b` (shot it, shoved it, hit it): for a while, what it hits counts as you (DESIGN §7.7). */
  blameOn(b: object): void {
    this.blame.set(b, this.time);
  }

  /** Was this you, or something you set moving? */
  byPlayer(b: object): boolean {
    return b === this.ship || this.time - (this.blame.get(b) ?? -1e9) < tuning.pilots.blameTime;
  }

  /** Damage a rock: it splits / is destroyed once its hit points run out, otherwise it flashes and sparks. */
  hitAsteroid(a: Asteroid, damage: number, hitVel: V, at: V, yours = true): void {
    const i = this.asteroids.indexOf(a);
    if (i < 0 || damage <= 0) return;
    if (yours) this.blameOn(a);
    a.hp -= damage;
    if (a.hp <= 1e-6) this.destroyAsteroid(i, hitVel, yours, damage);
    else {
      a.hitFlash = 1;
      this.burst(at, 16, 220, ['#ffffff', '#fff4b0', '#ffd25a'], 1, false);
      this.sound('hit.rock', at);
    }
  }

  /** A fragment shot or blown up directly: it's destroyed (no creds). */
  breakFragment(f: Fragment, yours = true): void {
    const i = this.fragments.indexOf(f);
    if (i < 0) return;
    this.fragments.splice(i, 1);
    this.achievements.fragmentLost(f.type, yours);
    this.explode(f.pos, f.vel, f.radius, 2);
    this.sound('boom.fragment', f.pos);
  }

  /** `yours`: you destroyed it (reputation, achievements); otherwise another pilot did. */
  private destroyAsteroid(index: number, hitVel: V, yours = true, damage = 1): void {
    const a = this.asteroids[index];
    this.asteroids.splice(index, 1);
    if (yours) {
      this.rep.gain(tuning.missions.repRock);
      this.achievements.rockDestroyed();
    }
    this.explode(a.pos, a.vel, a.radius, a.size);
    // Its size and how hard it was hit (a cannon shot is 1): a small rock chipped apart is light and high.
    this.sound('boom.rock', a.pos, [2, 1.3, 0.75][a.size] * clamp(Math.sqrt(damage), 0.6, 1.6));
    if (Math.random() < tuning.fragments.dropChance) this.dropFragment(a.pos, a.vel);
    this.maybeRespawnRock();
    if (a.size === 2) return;

    const next = (a.size + 1) as RockSize;
    const push = scale(hitVel, 0.04 / Math.max(1, len(hitVel) / 750)); // a nudge in the direction of the shot
    const side = rotate(vec(1, 0), Math.atan2(hitVel.y, hitVel.x) + Math.PI / 2);
    for (const sign of [1, -1]) {
      const kick = scale(rotate(side, rand(-0.5, 0.5)), sign * tuning.asteroids.splitKick * rand(0.7, 1.3));
      const pos = add(a.pos, scale(side, sign * a.radius * 0.35));
      this.space.wrap(pos);
      const piece = makeAsteroid(pos, next, add(add(a.vel, push), kick));
      if (this.byPlayer(a)) this.blameOn(piece);
      this.asteroids.push(piece);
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
    const e = tuning.physics.restitution;
    // Rocks and fragments bounce off every station's shield.
    const loose = [...this.asteroids, ...this.fragments];
    for (const st of this.stations) {
      const R = st.shieldRadius;
      for (const b of loose) {
        // Cheap reject for anything nowhere near this station.
        if (Math.abs(b.pos.x - st.pos.x) % this.space.w > R + 300 && Math.abs(b.pos.x - st.pos.x) % this.space.w < this.space.w - R - 300) continue;
        if (Math.abs(b.pos.y - st.pos.y) % this.space.h > R + 300 && Math.abs(b.pos.y - st.pos.y) % this.space.h < this.space.h - R - 300) continue;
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
          const k = shieldK(-vn * b.mass);
          st.react(n, k);
          this.burst(add(st.pos, scale(n, R)), clamp(Math.round(-vn / 6), 4, 30), -vn * 0.6, ['#e8b0ff', '#ffffff'], 1.2, false);
          this.sound('shield.station', add(st.pos, scale(n, R)), k);
        }
      }
    }
    const st = this.station;
    const R = st.shieldRadius;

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
          const k = shieldK(-vn * ship.mass);
          st.react(n, k);
          this.sound('shield.station', add(st.pos, scale(n, R)), k);
          const at = add(st.pos, scale(n, R));
          // The station is immovable, so the ship's jolt is the whole bounce.
          this.onImpact(ship, st.parts[0], at, -vn, (1 + e) * -vn, rotate(sub(at, ship.pos), -ship.angle));
        } else if (vn < 0) {
          this.insideShield = true;
          this.sound('shield.pass');
        }
      }

      // Too fast for the shield and closing on it: warn.
      {
        const dir = scale(d, -1 / Math.max(1e-6, dist)); // towards the station
        const closing = dot(ship.vel, dir);
        const tooFast = !this.insideShield && len(ship.vel) > tuning.station.passSpeed && closing > 0 && (dist - R) / closing < tuning.station.warnTime;
        this.approachWarning = clamp(this.approachWarning + (tooFast ? dt * 6 : -dt * 3), 0, 1);
      }

      // Docking: the port in use is the one nearest the ship (until the station takes you in).
      if (!this.docked && !this.autoDock) {
        let best = Infinity;
        st.layout.ports.forEach((_, i) => {
          const d = len(this.space.delta(st.portMouthOf(i), ship.pos));
          if (d < best) [best, st.port] = [d, i];
        });
      }
      // Come in slowly, in front of the port, and the station takes control and guides you in.
      const fromPort = this.space.delta(st.portMouth, ship.pos);
      const portDist = len(fromPort);
      const cap = tuning.station.captureDist;
      this.dockGrace = Math.max(0, this.dockGrace - dt);
      const inFront = portDist > 1e-6 && dot(fromPort, st.portDir) / portDist > 0.5;
      // ...and only with the nose pointing at the port, within the capture arc.
      const nose = vec(Math.cos(ship.angle), Math.sin(ship.angle));
      const facing = portDist > 1e-6 && -dot(fromPort, nose) / portDist >= Math.cos(((tuning.station.captureArc / 2) * Math.PI) / 180);
      const ready = !this.docked && !this.autoDock && this.dockGrace <= 0 && this.insideShield && portDist < cap && inFront && facing && len(ship.vel) < tuning.station.dockSpeed;
      const busy = ready && this.pilots.portBusy(st, st.port, ship);
      // The docking lights green for you (slow enough, inside the shield): beep-beep-beep, beckoning you in, over
      // and over with no pause (the three beeps take 0.8 s; on the beat, unless it's just started).
      if (!this.docked && !this.autoDock && this.dockGrace <= 0 && this.insideShield && len(ship.vel) < tuning.station.dockSpeed && this.time - this.beckonAt >= 0.8) {
        this.beckonAt = this.time - this.beckonAt < 0.9 ? this.beckonAt + 0.8 : this.time;
        this.sound('dock.beckon');
      }
      if (busy && this.time - this.portBusyAt > 3) {
        this.portBusyAt = this.time;
        this.announce('PORT BUSY', 'warn', 2);
        this.sound('dock.busy');
      }
      if (ready && !busy) {
        this.autoDock = 1;
        this.autoDockTime = 0;
        this.sound('dock.capture');
        ship.cmd = { fwd: 0, rev: 0, strafe: 0, rot: 0 };
      }
    }
    if (!free) this.approachWarning = Math.max(0, this.approachWarning - dt * 3);
    if (this.docked) {
      // Held in the port: nose in, motionless.
      ship.angle = Math.atan2(-st.portDir.y, -st.portDir.x);
      ship.pos = add(st.portMouth, scale(st.portDir, ship.noseDist));
      this.space.wrap(ship.pos);
      ship.vel = vec();
      ship.angVel = 0;
    }
    for (const s of this.stations) {
      s.update(dt);
      // Station thruster exhaust.
      s.thrust.forEach((lvl, i) => {
        if (lvl < 0.1 || Math.random() > 60 * lvl * dt) return;
        const { at, dir } = s.thruster(i);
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
    this.autoDockTime += dt;
    if (this.autoDock === 1 && dist < 6 && Math.abs(da) < 0.06) this.autoDock = 2;
    else if ((this.autoDock === 2 && dist < 2.5) || this.autoDockTime > tuning.station.autoDockMax) this.dock();
  }

  private dock(): void {
    this.autoDock = 0;
    this.docked = true;
    this.insideShield = true;
    const ship = this.ship;
    ship.nozzleLevels.fill(0);
    this.burst(this.station.portMouth, 40, 200, ['#e8b0ff', '#ffffff', '#39f6ff'], 1.2, false);
    this.sound('dock.clamp');
    this.missions.onDock(this.station);
  }

  /** Dev: destroy one of the ship's working engines at random. */
  /** Dev: stop the ship dead. */
  devZeroMotion(): void {
    this.ship.vel = { x: 0, y: 0 };
    this.ship.angVel = 0;
  }

  /**
   * Dev: switch to the Hulk with the rapid cannon, homing missiles and shockwave fitted (first, in that order; the
   * other hardpoints empty, what was on them kept in storage), all ammo at its maximum, fully repaired.
   */
  devHulk(): void {
    if (!this.ship.alive || this.gameOver) return;
    const hulk = HULLS.find((h) => h.id === 5)!;
    if (this.ship.hullDef !== hulk) {
      this.ship.setHull(hulk);
      if (this.docked) this.ship.pos = add(this.station.portMouth, scale(this.station.portDir, this.ship.noseDist));
      this.space.wrap(this.ship.pos);
    }
    const lo = this.loadout;
    lo.fitted = this.ship.hardpoints.map(() => null);
    (['rapid', 'homing', 'shockwave'] as WeaponKind[]).forEach((k, i) => {
      if (i < lo.fitted.length) lo.fitted[i] = (lo.stored().find((it) => it.kind === k) ?? lo.add(k)).id;
    });
    lo.selected = 0;
    for (const [kind, max] of Object.entries(tuning.station.ammoMax)) lo.ammo[kind as WeaponKind] = max;
    this.ship.repair();
    this.ship.shield = this.ship.shieldMax;
    this.weapons.lock = null;
  }

  devDestroyRandomEngine(): void {
    const ship = this.ship;
    if (!ship.alive || this.docked) return;
    const working = ship.nozzles.map((_, i) => i).filter((i) => ship.engineAlive[i]);
    if (working.length === 0) return;
    const i = working[Math.floor(Math.random() * working.length)];
    this.destroyEngineNear(ship.nozzles[i].at, 0.01);
  }

  /** Dev: put the ship, stopped, in front of a docking port and facing it, so the station takes it in: the job's destination if you have one, else the nearest. */
  devTeleportToStation(): void {
    if (this.docked || this.gameOver) return;
    const st = this.missions.destination() ?? this.station;
    this.station = st;
    const ship = this.ship;
    ship.pos = add(st.portMouth, scale(st.portDir, ship.noseDist + 120));
    this.space.wrap(ship.pos);
    ship.vel = vec();
    ship.angVel = 0;
    ship.angle = Math.atan2(-st.portDir.y, -st.portDir.x);
    ship.cmd = { fwd: 0, rev: 0, strafe: 0, rot: 0 };
    const c = this.cargo.towed;
    if (c) {
      c.pos = add(ship.pos, scale(st.portDir, this.cargo.barLength(c)));
      this.space.wrap(c.pos);
      c.vel = vec();
    }
    this.cargo.settle();
    this.insideShield = true;
    this.dockGrace = 0;
    this.autoDock = 0;
  }

  // ---------- station services ----------
  /** Armoury: price and pack size of a weapon's ammo (the rapid cannon's is the cannon's: see ammoKind). */
  ammoOffer(kind: WeaponKind): { price: number; pack: number } | null {
    const w = tuning.weapons;
    if (kind === 'pea') return { price: tuning.station.ammoPrice, pack: tuning.station.ammoPack };
    if (kind === 'missile' || kind === 'homing') return { price: w[kind].ammoPrice, pack: w[kind].ammoPack };
    return null;
  }

  /** The most ammo of `kind` the ship can carry (Infinity if there's no limit). */
  ammoMax(kind: WeaponKind): number {
    return tuning.station.ammoMax[kind] ?? Infinity;
  }

  /**
   * Armoury: a pack of ammo for `kind`, topped up to the most the ship can carry. Near the limit you get (and pay
   * for) only what fits, the price rounded up. Returns false if it's full or you can't afford it.
   */
  buyAmmo(kind: WeaponKind = 'pea'): boolean {
    const o = this.ammoOffer(kind);
    if (!o) return false;
    const n = Math.min(o.pack, this.ammoMax(kind) - this.loadout.ammo[kind]);
    if (n <= 0) return false;
    const price = Math.ceil((o.price * n) / o.pack);
    if (this.credits < price) return false;
    this.credits -= price;
    this.loadout.ammo[kind] += n;
    return true;
  }

  weaponPrice(kind: WeaponKind): number {
    return kind === 'pea' ? tuning.weapons.peaPrice : tuning.weapons[kind].price;
  }

  /** Armoury: buy a weapon or equipment; it goes into storage, ready to fit. */
  buyWeapon(kind: WeaponKind): boolean {
    const price = this.weaponPrice(kind);
    if (this.credits < price) return false;
    this.credits -= price;
    this.loadout.add(kind);
    this.achievements.bought(kind);
    return true;
  }

  /** Repair bay: rebuild destroyed hardpoint i. */
  repairHardpoint(i: number): boolean {
    const cost = tuning.station.hardpointRepairCost;
    if (this.ship.hardpointAlive[i] || this.credits < cost) return false;
    this.credits -= cost;
    this.ship.hardpointAlive[i] = true;
    return true;
  }

  /** Shipyard: buy hull `id` and fly it from now on (it comes fully repaired; the old hull isn't traded in). */
  buyHull(id: number): boolean {
    const def = HULLS.find((h) => h.id === id);
    if (!def || def === this.ship.hullDef || this.credits < def.price) return false;
    this.credits -= def.price;
    this.ship.setHull(def);
    this.achievements.unlock('forecourt');
    this.loadout.setHardpointCount(this.ship.hardpoints.length);
    this.ship.shield = tuning.shield.max;
    if (this.docked) this.ship.pos = add(this.station.portMouth, scale(this.station.portDir, this.ship.noseDist));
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
  /** A space rift's lightning jumps the ship by `offset` (and what it's towing with it). */
  riftJump(offset: V): void {
    const ship = this.ship;
    this.burst(ship.pos, 40, 260, ['#ff6ad5', '#ffffff', '#b080ff'], 1.3, false);
    ship.pos = add(ship.pos, offset);
    this.space.wrap(ship.pos);
    const c = this.cargo.towed;
    if (c) {
      c.pos = add(c.pos, offset);
      this.space.wrap(c.pos);
    }
    this.cargo.settle();
    this.burst(ship.pos, 40, 260, ['#ff6ad5', '#ffffff', '#b080ff'], 1.3, false);
    this.shake = Math.min(1.5, this.shake + 0.5);
    this.announce('RIFT JUMP', 'info', 1.4);
    this.sound('rift.jump');
  }

  /** Make a sound (docs/SOUND.md, src/audio/catalogue.ts): at a place in the world, or (no `at`) your own or the interface's. */
  sound(id: string, at?: V, k = 1): void {
    if (this.sounds.length < 128) this.sounds.push({ id, at: at && vec(at.x, at.y), k });
  }

  /** Grow a message across the screen (not while docked: the station menu is up). */
  announce(text: string, tone: AlertTone = 'warn', life = 2): void {
    if (this.docked) return;
    this.pushAlert(text, tone, life);
  }

  /** Add a growing message on the lowest line that no live message is using. */
  private pushAlert(text: string, tone: AlertTone, life: number): void {
    const used = new Set(this.lossAlerts.map((a) => a.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    this.lossAlerts.push({ text, life, maxLife: life, tone, slot });
  }

  undock(): void {
    if (!this.docked) return;
    this.docked = false;
    this.autoDock = 0;
    this.dockGrace = tuning.station.redockDelay;
    this.ship.vel = scale(this.station.portDir, tuning.station.undockSpeed);
    this.achievements.undocked();
    this.sound('dock.undock');
    const c = this.cargo.towed;
    if (c) this.announce(`${CARGO[c.type].name} ON THE GRAPPLE`, 'info');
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
      age: 0,
    });
  }

  private updateFragments(dt: number): void {
    const ship = this.ship;
    const t = tuning.fragments;
    const fs = this.fragments;
    for (let i = fs.length - 1; i >= 0; i--) {
      const f = fs[i];
      // Fragments don't last: they fade away after a while (so the screen doesn't fill up with their arrows).
      f.age += dt;
      if (f.age > t.life) {
        fs.splice(i, 1);
        this.achievements.fragmentLost(f.type, false);
        this.burst(f.pos, 12, 90, [MINERALS[f.type].color], 0.8, false);
        continue;
      }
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
      this.achievements.fragmentCollected(f.type);
      this.sound('money.mineral', undefined, f.type + 1);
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
    if (A instanceof Ship && A.npc) this.pilots.touch(A, B);
    if (B instanceof Ship && B.npc) this.pilots.touch(B, A);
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
      // The damage: not by the mass of what's hit (tuning.shield.refMass): the jolt a thing of the reference mass
      // would take in this knock, from what hit it (its mass) and how hard.
      const ref = tuning.shield.refMass;
      const hitA = ((1 + tuning.physics.restitution) * -vn) / (1 + ref * invB);
      const hitB = ((1 + tuning.physics.restitution) * -vn) / (1 + ref * invA);
      const jolt = A === ship ? hitA : B === ship ? hitB : 0;
      // Cargo takes damage from knocks the same way.
      if (isCargo(A)) this.cargo.hit(A, hitA);
      if (isCargo(B)) this.cargo.hit(B, hitB);
      this.onImpact(A, B, c.point, -vn, jolt, shipLocal);
      // Other pilots' ships take the knock by the same rules as yours.
      if (A instanceof Ship && A.npc) this.pilots.impact(A, B, hitA, rotate(ra, -A.angle));
      if (B instanceof Ship && B.npc) this.pilots.impact(B, A, hitB, rotate(rb, -B.angle));
      // Whatever you hit is now moving because of you.
      if (A === ship) this.blameOn(B);
      if (B === ship) this.blameOn(A);
    }

    // Push apart so bodies never sink into each other.
    const corr = (Math.max(c.depth - 0.3, 0) * 0.8) / (invA + invB);
    A.pos = sub(A.pos, scale(n, corr * invA));
    B.pos = add(B.pos, scale(n, corr * invB));
    this.space.wrap(A.pos);
    this.space.wrap(B.pos);
  }

  /** `speed` is the closing speed (for effects); `jolt` sets the damage: the knock as a ship of the reference mass would take it (DESIGN §5.10). */
  private onImpact(A: Body, B: Body, point: V, speed: number, jolt: number, shipLocal: V): void {
    const p = vec(point.x, point.y);
    this.space.wrap(p);
    if (A === this.ship || B === this.ship) {
      const ship = this.ship;
      const other = A === ship ? B : A;
      const dmg = Math.max(0, jolt - tuning.shield.threshold) * tuning.shield.damageScale;
      this.burst(p, clamp(Math.round(speed / 4), 6, 90), speed, ['#ffd25a', '#ffffff', '#4a8cff'], 1.4, false);
      if (!this.touching.has(other) && speed > 15) this.sound('bump', undefined, clamp(speed / 150, 0.2, 3));
      this.damageShip(dmg, shipLocal, !this.touching.has(other));
    } else if (speed > 30) {
      this.burst(p, clamp(Math.round(speed / 8), 3, 30), speed * 0.6, ['#ffb020', '#ffd25a'], 1.2, false);
      // (Only a real knock: rocks resting against each other nudge all the time.)
      if (speed > 60) this.sound('knock', p, clamp(speed / 150, 0.2, 3));
    }
  }

  // ---------- ship damage ----------
  /**
   * Damage the ship (DESIGN §5.10): the shield soaks what it can and the rest goes into the hull, once
   * per damage cooldown. A new hit with the shield already out destroys the part nearest `shipLocal`.
   */
  damageShip(dmg: number, shipLocal: V, newHit: boolean): void {
    const ship = this.ship;
    if (dmg <= 0 || ship.damageCooldown > 0 || !ship.alive) return;
    ship.damageCooldown = tuning.shield.hitCooldown;
    const shieldWasOut = ship.shield <= 0;
    const absorbed = Math.min(ship.shield, dmg);
    ship.shield -= absorbed;
    // How big the hit was (the damage is the jolt: momentum): small hits a small, short storm and sound.
    const k = clamp(Math.pow(dmg / 20, 0.6), 0.3, 3);
    if (absorbed > 0) stormOn(ship, k);
    const overflow = dmg - absorbed;
    if (overflow > 0) ship.hull = Math.max(0, ship.hull - overflow);
    if (absorbed > 0) this.sound('hit.shield', undefined, k);
    if (overflow > 0) this.sound('hit.hull', undefined, clamp(0.5 + overflow / 20, 0.5, 3));
    if (!shieldWasOut && ship.shield <= 0) this.sound('hit.shieldDown');
    // (Not on the hit that destroys the ship: the escape pod, if fitted, still gets you out.)
    if (shieldWasOut && newHit && ship.hull > 0) this.destroyEngineNear(shipLocal);
    ship.sinceHit = 0;
    ship.shieldFlash = clamp(0.35 + 0.35 * k, 0.4, 1);
    this.shake = Math.min(1.5, this.shake + dmg / 25);
    if (ship.hull <= 0) this.destroyShip();
  }

  /** Destroys the working engine or hardpoint nearest `local` (ship frame), if one is within `reach`. */
  private destroyEngineNear(local: V, reach = Infinity): boolean {
    const ship = this.ship;
    let best = -1;
    let bestD = Infinity;
    let bestHp = false;
    ship.nozzles.forEach((n, i) => {
      if (!ship.engineAlive[i]) return;
      const d = len(sub(n.at, local));
      if (d < bestD && d <= reach) [best, bestD, bestHp] = [i, d, false];
    });
    ship.hardpoints.forEach((h, i) => {
      if (!ship.hardpointAlive[i]) return;
      const d = len(sub(h, local));
      if (d < bestD && d <= reach) [best, bestD, bestHp] = [i, d, true];
    });
    if (best < 0) return false;
    let partAt: V;
    this.achievements.partLost();
    if (bestHp) {
      ship.hardpointAlive[best] = false;
      const kind = this.loadout.kindOn(best);
      this.pushAlert(`HARDPOINT ${best + 1}${kind ? ` (${WEAPONS[kind].name})` : ''} DESTROYED`, 'warn', 2);
      partAt = ship.hardpoints[best];
    } else {
      ship.engineAlive[best] = false;
      ship.nozzleLevels[best] = 0;
      this.pushAlert(`${ship.nozzles[best].name} DESTROYED`, 'warn', 2);
      partAt = ship.nozzles[best].at;
    }
    const at = add(ship.pos, rotate(partAt, ship.angle));
    this.space.wrap(at);
    this.burst(at, 40, 300, ['#ffffff', '#aef6ff', '#39f6ff'], 1.4, false);
    this.burst(at, 30, 220, ['#ff9a2e'], 2, true);
    this.sound('ship.partLost');
    this.shake = Math.min(1.5, this.shake + 0.4);
    return true;
  }

  private destroyShip(): void {
    const ship = this.ship;
    if (!ship.alive) return;
    const podHp = this.loadout.podOn(ship.hardpointAlive);
    ship.alive = false;
    ship.nozzleLevels.fill(0);
    ship.shieldFlash = 0;
    ship.shieldStorm = 0;
    this.shipExplosion(ship, 1, '#39f6ff');
    this.sound('ship.destroyed', undefined, Math.cbrt(ship.mass / 7));
    if (podHp === undefined) this.sound('ship.gameOver');
    this.shake = 1.5;
    this.pushAlert('SHIP DESTROYED', 'warn', 3);
    if (podHp !== undefined) this.eject(podHp);
  }

  /**
   * A ship blowing up, as big as the ship (by its mass): a flash and a shock ring (the whoomp), bursts of sparks,
   * burning chunks, and bits of the ship itself (pieces of its outline, in `color`) spinning away. `k`: × the lot.
   */
  shipExplosion(ship: Ship, k = 1, color = '#c8d0e0'): void {
    ship.nozzleLevels.fill(0);
    const size = Math.cbrt(ship.mass / 7) * k; // (a Standard: 1)
    const life = 0.6 + 0.35 * size;
    this.whoomps.push({ pos: vec(ship.pos.x, ship.pos.y), vel: vec(ship.vel.x, ship.vel.y), radius: ship.radius * 5 * size, life, maxLife: life });
    this.burst(ship.pos, Math.round(160 * size), 600 * Math.sqrt(size), ['#ffffff', '#aef6ff', '#39f6ff', '#fff4b0'], 1.6, false);
    this.burst(ship.pos, Math.round(120 * size), 450 * Math.sqrt(size), ['#ff9a2e'], 2.2, true);
    for (let i = 0; i < Math.round(8 * size); i++) {
      const r = ship.radius * rand(0.15, 0.3);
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
    // Bits of the ship: its outline broken into short pieces, each flying out from where it was, tumbling.
    for (const line of ship.shapes) {
      const pts = line.closed ? [...line.pts, line.pts[0]] : line.pts;
      for (let i = 0; i + 1 < pts.length; i += 2) {
        if (Math.random() < 0.35) continue;
        const piece = pts.slice(i, Math.min(pts.length, i + 3));
        const mid = scale(piece.reduce((a, p) => add(a, p), vec()), 1 / piece.length);
        const at = add(ship.pos, rotate(mid, ship.angle));
        this.space.wrap(at);
        const out = len(mid) > 1 ? norm(rotate(mid, ship.angle)) : rotate(vec(1, 0), rand(0, Math.PI * 2));
        const life = rand(1.2, 2.6);
        this.debris.push({
          pos: at,
          vel: add(ship.vel, scale(rotate(out, rand(-0.5, 0.5)), rand(60, 260) * Math.sqrt(size))),
          angle: ship.angle,
          angVel: rand(-6, 6),
          shape: piece.map((p) => sub(p, mid)),
          radius: len(sub(piece[0], piece[piece.length - 1])) / 2,
          life,
          maxLife: life,
          bit: color,
        });
      }
    }
  }

  /** The escape pod leaves from its hardpoint, in the clearest direction it can find, with a puff of its jet. */
  private eject(hp: number): void {
    const ship = this.ship;
    const local = ship.hardpoints[hp];
    const out = len(local) > 1 ? norm(rotate(local, ship.angle)) : rotate(vec(-1, 0), ship.angle);
    const pos = add(ship.pos, rotate(local, ship.angle));
    this.space.wrap(pos);
    const dir = this.clearestDirection(pos, out);
    const collider = podCollider();
    const radius = boundingRadius(collider);
    const mass = tuning.weapons.pod.mass;
    this.escape = {
      pos,
      vel: add(ship.vel, scale(dir, tuning.weapons.pod.ejectSpeed)),
      angle: Math.atan2(dir.y, dir.x),
      angVel: rand(-0.8, 0.8),
      mass,
      inertia: mass * radius * radius * 0.4,
      collider,
      radius,
      t: 0,
      orbiting: 0,
    };
    this.podPuff(this.escape, 22);
    this.sound('ship.pod');
    this.pushAlert('ESCAPE POD LAUNCHED', 'info', 2.4);
    // Losing the ship costs you reputation, on a job or not.
    this.rep.lose(tuning.missions.repEscape);
    // Nothing goes with you: the job is over.
    this.missions.shipLost();
  }

  /**
   * Which way to launch the pod: of 32 directions, the one with the longest clear run before it would meet a rock,
   * fragment, piece of cargo or station hull (up to 900 wu), leaning towards `prefer` (outwards from its hardpoint).
   */
  private clearestDirection(from: V, prefer: V): V {
    const reach = 900;
    const podR = boundingRadius(podCollider());
    const near = [...this.asteroids, ...this.fragments, ...this.cargo.items]
      .map((b) => ({ d: this.space.delta(from, b.pos), r: b.radius }))
      .filter((o) => len(o.d) < reach + o.r);
    for (const st of this.stations) {
      const d = this.space.delta(from, st.pos);
      if (len(d) < reach + st.extent) near.push({ d, r: st.extent });
    }
    let best = prefer;
    let bestScore = -Infinity;
    for (let i = 0; i < 32; i++) {
      const dir = rotate(vec(1, 0), (i / 32) * Math.PI * 2);
      let clear = reach;
      for (const o of near) {
        const along = dot(o.d, dir);
        if (along < -o.r) continue;
        if (Math.abs(cross(dir, o.d)) > o.r + podR + 20) continue;
        clear = Math.min(clear, Math.max(0, along - o.r));
      }
      const score = clear + 120 * dot(dir, prefer);
      if (score > bestScore) [best, bestScore] = [dir, score];
    }
    return best;
  }

  /** The pod's jet: a short burst of flame out of its back. */
  private podPuff(e: NonNullable<Game['escape']>, count: number): void {
    const back = rotate(vec(-1, 0), e.angle);
    const at = add(e.pos, scale(back, e.radius * 0.8));
    for (let i = 0; i < count; i++) {
      const life = rand(0.2, 0.55);
      this.particles.push({
        pos: vec(at.x, at.y),
        vel: add(e.vel, scale(rotate(back, rand(-0.22, 0.22)), rand(120, 340))),
        life,
        maxLife: life,
        color: ['#ffffff', '#ffd25a', '#ff9a2e'][i % 3],
        streak: i % 2,
        size: rand(0.8, 1.5),
        burn: false,
      });
    }
  }

  /** The pod drifts off (moved and bounced with the other bodies); once the screen is black you wake up docked. Then the fade back in. */
  private updateEscape(dt: number): void {
    const p = tuning.weapons.pod;
    if (this.wake > 0) this.wake = Math.max(0, this.wake - dt / p.fadeIn);
    const e = this.escape;
    if (!e) return;
    // In a black hole's grip it doesn't fade out yet: you watch until it gets away or falls in. Caught in
    // an orbit that misses the core, only for so long: then it counts as saved.
    const grip = this.anomalies.holding(e);
    if (grip === 'orbiting') e.orbiting += dt;
    const held = grip === 'falling' || (grip === 'orbiting' && e.orbiting < p.orbitLimit);
    e.t = held ? Math.min(e.t + dt, Math.max(p.puff, p.drift)) : e.t + dt;
    // The puff of the jet as it launches.
    if (e.t < p.puff && Math.random() < dt * 60) this.podPuff(e, 2);
    if (e.t >= p.drift + p.fadeOut) this.wakeUpDocked();
  }

  /** The escape pod fell into a black hole: game over after all. */
  podLost(): void {
    this.escape = null;
  }

  /** After the escape: the same ship, repaired, docked at the station nearest where the pod went; what was fitted is gone. */
  private wakeUpDocked(): void {
    const e = this.escape!;
    this.escape = null;
    this.achievements.unlock('dieAnotherDay');
    const ship = this.ship;
    const st = this.nearestStation(e.pos);
    this.loadout.loseFitted(tuning.weapons.pod.minCannonAmmo);
    this.weapons.reset();
    ship.repair();
    ship.shieldFlash = 0;
    ship.shieldStorm = 0;
    ship.nozzleLevels.fill(0);
    ship.cmd = zeroCmd();
    this.station = st;
    ship.pos = add(st.portMouth, scale(st.portDir, ship.noseDist));
    this.space.wrap(ship.pos);
    ship.vel = vec();
    ship.angVel = 0;
    ship.angle = Math.atan2(-st.portDir.y, -st.portDir.x);
    this.lossAlerts = [];
    this.shake = 0;
    this.autoDock = 0;
    this.dockGrace = 0;
    this.insideShield = true;
    this.docked = true;
    // Any event left from the job the escape cost you is gone.
    this.anomalies.items = this.anomalies.items.filter((a) => a.jobId === this.missions.active?.id);
    this.missions.onDock(st);
    this.missions.addNotice('THE ESCAPE POD SAVED YOUR LIFE...', true, 10);
    this.wake = 1;
    this.cuts++;
    this.sound('ship.wake');
  }

  // ---------- particles ----------
  /** A shot at the end of its range: a few slow sparks carried on along its way, fading fast. */
  private fizzle(b: Bullet): void {
    const color = b.kind === 'rapid' ? '#46ff9a' : '#ffffff';
    for (let i = 0; i < 5; i++) {
      const life = rand(0.15, 0.35);
      this.particles.push({
        pos: vec(b.pos.x, b.pos.y),
        vel: add(scale(b.vel, rand(0.05, 0.2)), rotate(vec(rand(20, 70), 0), rand(0, Math.PI * 2))),
        life,
        maxLife: life,
        color: i % 2 ? color : '#ffffff',
        streak: 0,
        size: rand(0.5, 0.9),
        burn: false,
      });
    }
  }

  burst(at: V, count: number, speed: number, colors: string[], size = 1, burn = false): void {
    // Nowhere near the screen (rocks knocking together across the field): nobody would see it.
    const d = this.space.delta(this.ship.pos, at);
    if (Math.abs(d.x) > tuning.camera.viewHeight * 2.5 || Math.abs(d.y) > tuning.camera.viewHeight * 2.5) return;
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
    const ws = this.whoomps;
    for (let i = ws.length - 1; i >= 0; i--) {
      const w = ws[i];
      w.life -= dt;
      if (w.life <= 0) {
        ws.splice(i, 1);
        continue;
      }
      w.pos.x += w.vel.x * dt;
      w.pos.y += w.vel.y * dt;
    }
    const ds = this.debris;
    for (let i = ds.length - 1; i >= 0; i--) {
      const d = ds[i];
      d.life -= dt;
      if (d.life <= 0) {
        // Disintegrate into a final puff of embers (a bit of ship: a few sparks).
        if (d.bit) this.burst(d.pos, 3, 80, [d.bit], 1, false);
        else this.burst(d.pos, 8, 120, ['#ffb020'], 1.6, true);
        ds[i] = ds[ds.length - 1];
        ds.pop();
        continue;
      }
      d.pos.x += d.vel.x * dt;
      d.pos.y += d.vel.y * dt;
      d.angle += d.angVel * dt;
      d.vel = scale(d.vel, 1 - dt * 0.6);
      this.space.wrap(d.pos);
      if (d.bit) continue;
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

/** How much bigger than its fitted outline the escape pod is drawn (and collides) once it's out. */
export const POD_SCALE = SHIP_SCALE * 4.5;

/** The escape pod's collider: its outline (from the weapon's shape) at POD_SCALE. */
function podCollider(): V[] {
  return convexHull(WEAPONS.pod.shape[0].pts.map(([x, y]) => vec(x * POD_SCALE, y * POD_SCALE)));
}
