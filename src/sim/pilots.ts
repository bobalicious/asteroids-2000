// Other pilots (DESIGN §7.7): ships going about their business. Each flies a real ship (the same flight model
// and damage as yours) with its own controls: it turns and thrusts to match a velocity it wants, which leads it
// to where it's going and steers it round things.
//
// Getting about: travel (to a point outside the station's shield, in front of a port), approach (in through
// the shield, slowly, lining up on the port), waiting (the port is busy), docking (the station flies it in, as
// it does you), docked (10–30 s), leaving (drifting out of the port). Then it decides: mine here, go and mine
// somewhere else (prospect), or travel to another station.
// Mining: shoot nearby rocks and collect the fragments; after a while, move on.
// Trouble (being hit, or shot at): maybe nothing (accidents happen), maybe defensive (rocks between it and the
// threat), escape (get well away), or attack (tentative: keep off and strafe; fast: run in, past, round again).

import { type V, add, clamp, dot, fromAngle, len, norm, perp, rotate, scale, sub, vec, wrapAngle } from '../core/vec';
import { HULLS, type HullDef } from '../data/hulls';
import { MINERALS } from '../data/minerals';
import { SHIP_SCALE } from '../data/shipDef';
import { WEAPONS, type WeaponKind } from '../data/weapons';
import type { Body } from './body';
import { flyCmd } from './flight';
import type { Asteroid, Fragment, Game } from './game';
import { type Cmd, Ship, stormOn, zeroCmd } from './ship';
import { type Station, shieldK } from './station';
import { tuning } from './tuning';

export type PilotMode =
  | 'travel'
  | 'approach'
  | 'waiting'
  | 'docking'
  | 'docked'
  | 'leaving'
  | 'prospect'
  | 'mining'
  | 'defensive'
  | 'escape'
  | 'evade'
  | 'attack'
  | 'patrol'
  | 'pause'
  /** A bounty's pirates, and a posse that's got there: round the middle of the area (`lair`), a gang in formation. */
  | 'prowl'
  /** A posse waiting outside the station's shield for you to launch. */
  | 'muster';

/**
 * Who a pilot is (DESIGN §7.7, "Roles and sides"): it's fixed for the ship, and it decides which side it takes in
 * a battle. Bystanders are the miners and couriers; police guard a station; pirates attack on sight (bounty jobs'
 * targets; the dev panel can add more); the posse is hired, like you, to go after a bounty's pirates (DESIGN §8.6);
 * invaders are for the incursion missions to come.
 */
export type Role = 'bystander' | 'police' | 'pirate' | 'posse' | 'invader';

/**
 * A battle: any ship-to-ship fight. Each ship in it is on a side: 0 the aggressor's, 1 the defender's, 2 and up a
 * side against everyone else (police who decide everyone's in the wrong). Ships on different sides are enemies.
 * It ends when only one side is left (the others fled, gone back to what they were doing, or destroyed).
 */
export class Battle {
  sides = new Map<Ship, number>();
  nextSide = 2;
  /** Pilots who've already decided whether to join (each decides once). */
  considered = new Set<Pilot>();
  /** When you last hit a ship in it (you stay in it until you've let it be for a while). */
  youHitAt = -99;
  /** The police decide together: the side the first of them took, which the rest follow. */
  policeSide: number | null = null;
  /** How many each side had at the last look (a side losing a ship can rout the pirates on it). */
  counts = new Map<number, number>();
  /** Ships in it that have actually fired on someone (only these show their side). */
  fired = new Set<Ship>();
  /**
   * The police's warning, when they join a fight (they didn't start): when it ends (they hold fire till then), and
   * when the ships they're against decide whether to heed it (back down, or flee); -1: none.
   */
  warnUntil = -1;
  heedAt = -1;
}

/** What it was doing before trouble, to go back to. */
interface Activity {
  mode: 'travel' | 'mining' | 'prospect';
  station: Station;
  at: V;
}

const DEG = Math.PI / 180;
const isRock = (b: Body): b is Asteroid => 'size' in b && 'hp' in b && !('jobId' in b);

const t = () => tuning.pilots;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** A normal (bell-curve) random number: mean 0, spread 1. */
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
/** Pick from `items` with the given weights. */
function pick<T>(items: T[], weight: (x: T) => number): T {
  const total = items.reduce((s, x) => s + weight(x), 0);
  let r = Math.random() * total;
  for (const x of items) {
    r -= weight(x);
    if (r <= 0) return x;
  }
  return items[items.length - 1];
}

let nextPilotId = 0;
/** (Loading a saved game: new ships are numbered from here.) */
export function pilotIdsFrom(n: number): void {
  nextPilotId = Math.max(nextPilotId, n);
}

export class Pilot {
  readonly ship = new Ship(true);
  /** What's fitted on each hardpoint. */
  fitted: (WeaponKind | null)[] = [];
  mode: PilotMode = 'travel';
  /** The station it's going to, or docked at, and which of its ports. */
  station!: Station;
  port = 0;
  /** Docked: seconds until it leaves. Leaving: seconds since it undocked. */
  timer = 0;
  /** Docking: 1 lining up in front of the port, 2 being drawn in. */
  dockStage = 1;
  dockTime = 0;
  /** Inside the nearest station's shield (it passes through only slowly). */
  insideShield = false;
  /** How fast it likes to fly (a share of the cruise speed). */
  pace = 1;
  /** Brave (1) or timid (0): fight or flee, how far off it'll join a battle, how soon it backs down (§7.7). */
  temperament = Math.random();
  /**
   * How good a shot it is, drawn when the ship is made: where it falls in its role's spread (a bell curve; see
   * `accuracy`). Bystanders are the worst shots, then pirates, then police, with overlap.
   */
  aimZ = gauss();
  /** Who it is (fixed), and for police, the station it guards. */
  private _role: Role = 'bystander';
  get role(): Role {
    return this._role;
  }
  /** (Police ships' shields are stronger: policeShield × the standard.) */
  set role(r: Role) {
    this._role = r;
    const s = this.ship;
    const full = s.shield >= s.shieldMax - 0.01;
    s.shieldMul = r === 'police' ? t().policeShield : 1;
    s.shield = full ? s.shieldMax : Math.min(s.shield, s.shieldMax);
  }
  home: Station | null = null;
  /**
   * Bounty pirates and posses (DESIGN §8.6): skill 0–1 (sets its aim, in place of its role's), the job it's part of,
   * its group (a gang or a posse: they keep together in formation), and the middle of the area it prowls round.
   */
  skill: number | null = null;
  jobId: number | null = null;
  group: number | null = null;
  lair: V | null = null;
  /** The job's over: taken away once out of sight. */
  dismissed = false;
  /** A stray pirate (no job): it roams, moving on to a new spot to prowl round at this game time. */
  stray = false;
  roamAt = 0;
  /** A bounty's pirate: you've fired on it or its gang (until then, a bystander it attacks only evades it). */
  provoked = false;
  /** Damage it's taken (shield and hull), and how much of that was yours: a bounty's share goes by these. */
  dmgAll = 0;
  dmgYou = 0;
  /** Things near it, looked up now and then (to steer round). */
  near: Body[] = [];
  senseIn = 0;
  /** Bodies touching it last step and this one (a new contact is a new hit, as for you). */
  touching = new Set<Body>();
  touchingNow = new Set<Body>();
  /** The velocity it's steering for (re-planned a few times a second), and what it wanted then. */
  planned = vec();
  lastWant = vec(1e9, 0);
  planIn = 0;
  /** Travel: it has chosen which port to use (on the way in). */
  portPicked = false;
  /** When it went into its present mode (game time). */
  since = 0;
  /** Where it waits while the port is busy. */
  waitAt = vec();

  /** The gun it mines and fights with (the first cannon or rapid cannon fitted), and its hardpoint. */
  gun: 'pea' | 'rapid' | null = null;
  gunHp = 0;
  fireIn = 0;
  /** Mining: round here; the rock it's working on. Prospect: going to `mineAt`. */
  mineAt = vec();
  rock: Asteroid | null = null;
  /** Hit by a rock: turn and shoot it, until then. */
  reflexRock: Asteroid | null = null;
  reflexUntil = 0;
  /** Trouble: who, how alarmed it is (each hit adds; it fades), and when they last hit or shot at it. */
  threat: Ship | null = null;
  alarm = 0;
  threatAt = -99;
  /** What to go back to once the trouble's over. */
  resume: Activity | null = null;
  /** Reflexes: what it's decided to do about the trouble (fight or flee, or take cover), and when it gets to it. */
  reacting: 'respond' | 'defensive' | null = null;
  reactBy: Ship | null = null;
  reactAt = 0;
  /** Attacking: the style for this run, the fast attack's phase, and which way the tentative one strafes. */
  style: 'tentative' | 'fast' = 'tentative';
  runIn = true;
  runAt = 0;
  strafe = 1;
  strafeAt = 0;
  /** In a battle: when it next looks again at who to go for. */
  retargetAt = 0;
  /** Out of a fight: a moment's pause (until this game time) before it goes about its business. */
  pauseUntil = 0;
  /** Fleeing: how far off straight away it's veering (−1..1), and when it jinks next. */
  weave = 0;
  weaveAt = 0;
  /** Fleeing: the rock it's hiding behind, if it went for cover. */
  cover: Asteroid | null = null;
  /** Who's shot at it lately (hits and near misses), when it was last under fire, and when from more than one ship. */
  firedOn: { by: Ship; at: number }[] = [];
  underFireAt = -99;
  multiFireAt = -99;
  /** Police formations: the ship it's keeping station on (null: none, or it leads), its place, and (leaders) the shape. */
  formLeader: Pilot | null = null;
  formSlot = 0;
  formShape: 'line' | 'v' | 'vback' = 'line';
  /** (As a leader: the formation's heading, swinging round smoothly.) */
  formDir = 0;
  formDirAt = -99;
  readonly id = nextPilotId++;
  /** Seconds pressed against a station's structure (stuck in a crevice: pushed out). */
  wedged = 0;
  wedgedNow = false;
  /** Not to be moved on by the crowding rule again before this (game time). */
  clusterCool = 0;
  /** Seconds sat still (not docked, not waiting for a port, not firing): too long and it moves on. Last shot fired (game time). */
  still = 0;
  firedAt = -99;
  /** When it last fired on you (for the under-attack warning). */
  firedOnYouAt?: number;
  /** (Police: when next to look for someone attacking a colleague.) */
  coverAt = 0;
  /** Trapped among rocks: where it was at the last look, and when (null: not watching). */
  trapFrom: V | null = null;
  trapAt = 0;
  /** Shooting its way out of rocks: what to go back to after (null: not). */
  clearing: { mode: PilotMode; at: V } | null = null;

  constructor(hull: HullDef) {
    this.ship.setHull(hull);
  }

  get flying(): boolean {
    return this.ship.alive && this.mode !== 'docked' && this.mode !== 'docking';
  }
}

export class Pilots {
  list: Pilot[] = [];
  /** Seconds until the next replacement ship appears (when there are fewer than the count). */
  private spawnIn = 0;
  /**
   * The rocks, bucketed into a grid (rebuilt every 0.1 s and shared by every pilot), so looking round for rocks
   * near one ship doesn't mean looking at all 2,500 of them.
   */
  private grid = new Map<number, Asteroid[]>();
  private gridN = 1;
  private gridCell = 1;
  private gridAt = -1;
  /** The battles going on, and recent ship-on-ship hits (who hit whom first decides the aggressor). */
  battles: Battle[] = [];
  private hits: { from: Ship; to: Ship; at: number }[] = [];
  /** Police: when each station's next one turns up (after one is lost). */
  private policeDue = new Map<Station, number>();
  private battleIn = 0;
  /** Seconds until the next stray pirate turns up. */
  private strayIn = 0;

  /** The rocks within about `r` of `pos` (a little more: whole grid cells; filter by distance yourself). */
  private rocksNear(pos: V, r: number): Asteroid[] {
    const g = this.game;
    if (g.time - this.gridAt > 0.1 || g.time < this.gridAt) {
      this.gridAt = g.time;
      this.gridN = Math.max(1, Math.floor(g.space.w / 600));
      this.gridCell = g.space.w / this.gridN;
      this.grid.clear();
      for (const a of g.asteroids) {
        const k = (Math.floor(a.pos.x / this.gridCell) % this.gridN) * this.gridN + (Math.floor(a.pos.y / this.gridCell) % this.gridN);
        let b = this.grid.get(k);
        if (!b) this.grid.set(k, (b = []));
        b.push(a);
      }
    }
    const n = this.gridN;
    const c = this.gridCell;
    const span = Math.min(Math.floor(n / 2), Math.ceil(r / c));
    const cx = Math.floor(pos.x / c);
    const cy = Math.floor(pos.y / c);
    const out: Asteroid[] = [];
    for (let dx = -span; dx <= span; dx++)
      for (let dy = -span; dy <= span; dy++) {
        const b = this.grid.get(((((cx + dx) % n) + n) % n) * n + ((((cy + dy) % n) + n) % n));
        if (b) for (const a of b) out.push(a);
      }
    // (A rock destroyed since the grid was built is still listed until it's rebuilt: skip those.)
    return out.filter((a) => a.hp > 0);
  }

  constructor(private game: Game) {}

  /** A new game: a fresh set, some docked, the rest on their way somewhere. */
  reset(): void {
    this.list = [];
    this.spawnIn = 0;
    this.battles = [];
    this.hits = [];
    this.policeDue.clear();
    this.strayIn = this.strayDelay();
    const n = Math.round(t().count);
    for (let i = 0; i < n; i++) this.spawn(i % 3 === 0 ? 'docked' : 'flying');
    for (const st of this.game.stations) for (let i = 0; i < Math.round(t().police); i++) this.spawnPolice(st, 'flying');
    for (let i = 0; i < Math.round(t().pirates); i++) this.spawn('flying', 'pirate');
  }

  /** The ships out in space, moved and collided like everything else. */
  flyingShips(): Ship[] {
    return this.list.filter((p) => p.flying).map((p) => p.ship);
  }

  pilotOf(ship: Body): Pilot | undefined {
    return this.list.find((p) => p.ship === ship);
  }

  /** A new pilot: a hull and loadout from what you could buy (cheaper ones more often). */
  private make(role: Role = 'bystander', hull?: HullDef): Pilot {
    const g = this.game;
    const p = new Pilot(hull ?? pick(HULLS, (h) => 1 / h.price));
    p.role = role;
    // Hardpoint 1 always has a weapon; the rest may be empty. Cheaper things more often. Pirates always have a gun
    // on it (they're there to fight); police always the rapid-fire cannon (at least: it's the best gun a pilot uses).
    const kinds = Object.keys(WEAPONS) as WeaponKind[];
    const weapons = role === 'bystander' ? kinds.filter((k) => WEAPONS[k].weapon) : role === 'police' ? (['rapid'] as WeaponKind[]) : (['pea', 'rapid'] as WeaponKind[]); // (pirates, posses)
    p.fitted = p.ship.hardpoints.map((_, i) => (i === 0 ? pick(weapons, (k) => 1 / g.weaponPrice(k)) : Math.random() < 0.4 ? null : pick(kinds, (k) => 1 / g.weaponPrice(k))));
    p.pace = rand(0.8, 1.2);
    p.gunHp = p.fitted.findIndex((k) => k === 'pea' || k === 'rapid');
    p.gun = p.gunHp >= 0 ? (p.fitted[p.gunHp] as 'pea' | 'rapid') : null;
    return p;
  }

  /** Bring in a ship: docked at a free port, or (`flying`) somewhere out in space heading for a station. */
  private spawn(how: 'docked' | 'flying', role: Role = 'bystander'): boolean {
    const g = this.game;
    const p = this.make(role);
    // Docked: at a free port of a station well out of sight (a ship never pops into view at a port). None: flying.
    const free = g.stations
      .filter((st) => !this.inSight(st.pos, st.extent))
      .flatMap((st) => st.layout.ports.map((_, i) => ({ st, i })))
      .filter(({ st, i }) => !this.portBusy(st, i, p.ship));
    if (how === 'docked' && free.length) {
      const { st, i } = free[Math.floor(Math.random() * free.length)];
      p.station = st;
      p.port = i;
      this.setMode(p, 'docked');
      p.timer = rand(t().dockMin, t().dockMax);
      this.holdInPort(p);
    } else {
      // Somewhere clear of rocks and stations, at least two screens from you.
      let pos = vec();
      for (let k = 0; k < 40; k++) {
        pos = vec(Math.random() * g.space.w, Math.random() * g.space.h);
        if (len(g.space.delta(g.ship.pos, pos)) < tuning.camera.viewHeight * 2) continue;
        if (g.stations.some((st) => len(g.space.delta(st.pos, pos)) < st.shieldRadius + 300)) continue;
        if (g.asteroids.some((a) => len(g.space.delta(a.pos, pos)) < a.radius + p.ship.radius + 80)) continue;
        break;
      }
      p.ship.pos = pos;
      p.ship.angle = Math.random() * Math.PI * 2;
      p.ship.vel = fromAngle(p.ship.angle, rand(100, 250));
      this.goTo(p, g.stations[Math.floor(Math.random() * g.stations.length)]);
    }
    this.list.push(p);
    return true;
  }

  /** Could you see something at `pos` (within `r`)? With a margin: "out of sight" is some way off the screen. */
  inSight(pos: V, r = 0): boolean {
    return len(this.game.space.delta(this.game.ship.pos, pos)) - r < tuning.camera.viewHeight * 1.6;
  }

  // ---------- pirate jobs (DESIGN §8.6) ----------

  private nextGroup = 1;

  /**
   * Somewhere out of sight within `spread` of `centre` (clear of rocks). None of it out of sight: straight out
   * from you through the centre, until it is.
   */
  private outOfSight(centre: V, spread: number, r: number): V {
    const g = this.game;
    for (let k = 0; k < 60; k++) {
      const q = add(centre, fromAngle(Math.random() * Math.PI * 2, spread * Math.sqrt(Math.random())));
      g.space.wrap(q);
      if (this.inSight(q, r + 150)) continue;
      if (g.asteroids.some((a) => len(g.space.delta(a.pos, q)) < a.radius + r + 60)) continue;
      return q;
    }
    const out = norm(g.space.delta(g.ship.pos, centre));
    const q = add(g.ship.pos, scale(len(out) ? out : vec(1, 0), tuning.camera.viewHeight * 1.6 + r + 200));
    g.space.wrap(q);
    return q;
  }

  /** A bounty's pirates: together, just out of sight, round the middle of its area (`lair`), which they prowl as a gang. */
  spawnGang(jobId: number, lair: V, spread: number, crew: { hull: HullDef; skill: number }[]): Pilot[] {
    const g = this.game;
    const group = this.nextGroup++;
    const out: Pilot[] = [];
    let first: V | null = null;
    for (const c of crew) {
      const p = this.make('pirate', c.hull);
      p.skill = c.skill;
      p.jobId = jobId;
      p.group = group;
      p.lair = vec(lair.x, lair.y);
      // (The first anywhere out of sight in the area; the rest near it.)
      p.ship.pos = first ? this.outOfSight(first, 350, p.ship.radius) : this.outOfSight(lair, spread, p.ship.radius);
      first ??= p.ship.pos;
      p.ship.angle = Math.random() * Math.PI * 2;
      p.ship.vel = fromAngle(p.ship.angle, rand(40, 100));
      p.station = g.nearestStation(p.ship.pos);
      this.setMode(p, 'prowl');
      this.list.push(p);
      out.push(p);
    }
    return out;
  }

  /** Minutes to the next stray pirate, in seconds (strayMin–strayMax minutes). */
  private strayDelay(): number {
    return rand(t().strayMin, Math.max(t().strayMin, t().strayMax)) * 60;
  }

  /** A stray pirate: out of sight (two screens or more from you), clear of the stations, roaming. */
  private spawnStray(): void {
    const g = this.game;
    const p = this.make('pirate');
    let pos = vec();
    for (let k = 0; k < 60; k++) {
      pos = vec(Math.random() * g.space.w, Math.random() * g.space.h);
      if (len(g.space.delta(g.ship.pos, pos)) < tuning.camera.viewHeight * 2) continue;
      if (g.stations.some((st) => len(g.space.delta(st.pos, pos)) < st.shieldRadius + 1500)) continue;
      if (g.asteroids.some((a) => len(g.space.delta(a.pos, pos)) < a.radius + p.ship.radius + 80)) continue;
      break;
    }
    p.ship.pos = pos;
    p.ship.angle = Math.random() * Math.PI * 2;
    p.ship.vel = fromAngle(p.ship.angle, rand(60, 150));
    p.station = g.nearestStation(pos);
    p.stray = true;
    p.lair = vec(pos.x, pos.y);
    p.roamAt = g.time + rand(t().roamMin, t().roamMax);
    this.setMode(p, 'prowl');
    this.list.push(p);
  }

  /** A stray pirate moves on: a new spot to prowl round, 2,500–6,000 wu off, clear of the stations. */
  private roam(p: Pilot): void {
    const g = this.game;
    p.roamAt = g.time + rand(t().roamMin, t().roamMax);
    for (let k = 0; k < 30; k++) {
      const at = add(p.ship.pos, fromAngle(Math.random() * Math.PI * 2, rand(2500, 6000)));
      g.space.wrap(at);
      if (g.stations.some((st) => len(g.space.delta(st.pos, at)) < st.shieldRadius + 1500)) continue;
      p.lair = at;
      return;
    }
  }

  /** Bystanders about their business (mining) just out of sight, near `at`. */
  spawnBystanders(at: V, spread: number, n: number): void {
    const g = this.game;
    for (let i = 0; i < n; i++) {
      const p = this.make('bystander');
      p.ship.pos = this.outOfSight(at, spread, p.ship.radius);
      p.ship.angle = Math.random() * Math.PI * 2;
      p.ship.vel = fromAngle(p.ship.angle, rand(20, 60));
      p.station = g.nearestStation(p.ship.pos);
      this.startMining(p, p.ship.pos);
      this.list.push(p);
    }
  }

  /**
   * A posse: waiting just outside `st`'s shield, either side of the way out of your port (mustering), until you're out of the shield,
   * then off to `lair` together.
   */
  spawnPosse(jobId: number, st: Station, lair: V, crew: { hull: HullDef; skill: number }[]): void {
    const g = this.game;
    const group = this.nextGroup++;
    const dir = st.portDir;
    crew.forEach((c, i) => {
      const p = this.make('posse', c.hull);
      p.skill = c.skill;
      p.jobId = jobId;
      p.group = group;
      p.lair = vec(lair.x, lair.y);
      p.home = p.station = st;
      // (Either side of the way out, leaving it clear for you.)
      const off = (i % 2 ? 1 : -1) * (380 + Math.floor(i / 2) * 170);
      p.waitAt = add(add(st.pos, scale(dir, st.shieldRadius + 300 + Math.floor(i / 2) * 60)), scale(perp(dir), off));
      g.space.wrap(p.waitAt);
      p.ship.pos = vec(p.waitAt.x, p.waitAt.y);
      p.ship.angle = Math.atan2(dir.y, dir.x);
      p.ship.vel = vec();
      this.setMode(p, 'muster');
      this.list.push(p);
    });
  }

  /** A job's over: its pirates and posse go about their business, and are taken away once out of sight. */
  dismiss(jobId: number): void {
    for (const p of this.list) {
      if (p.jobId !== jobId) continue;
      p.jobId = null;
      p.dismissed = true;
      if (p.role === 'posse') {
        p.lair = null;
        if (p.mode === 'prowl' || p.mode === 'muster') this.goTo(p, this.game.nearestStation(p.ship.pos));
      }
    }
  }

  /** A job's pirates still out there. */
  targets(jobId: number): Pilot[] {
    return this.list.filter((p) => p.jobId === jobId && p.role === 'pirate' && p.ship.alive);
  }

  /** A job's posse still out there. */
  posse(jobId: number): Pilot[] {
    return this.list.filter((p) => p.jobId === jobId && p.role === 'posse' && p.ship.alive);
  }

  /**
   * A police ship for `st`: on patrol round it (`flying`), or undocking from it. A replacement (`arriving`) turns up
   * on its patrol out of sight; if all of its patrol is in sight, it comes in from out of sight.
   */
  private spawnPolice(st: Station, how: 'docked' | 'flying' | 'arriving'): void {
    const g = this.game;
    const p = this.make('police');
    const port = st.layout.ports.findIndex((_, i) => !this.portBusy(st, i, p.ship));
    if (how === 'arriving') {
      p.home = p.station = st;
      const ring = st.shieldRadius + t().patrolGap;
      const a0 = Math.random() * Math.PI * 2;
      let at: V | null = null;
      for (let k = 0; k < 16 && !at; k++) {
        const q = add(st.pos, fromAngle(a0 + (k * Math.PI * 2) / 16, ring));
        g.space.wrap(q);
        if (!this.inSight(q, p.ship.radius)) at = q;
      }
      if (!at) {
        // (You're right by the station: it comes in from beyond the edge of the screen, out from the station.)
        const out = g.space.delta(st.pos, g.ship.pos);
        const dir = len(out) > 1 ? Math.atan2(out.y, out.x) : Math.random() * Math.PI * 2;
        at = add(g.ship.pos, fromAngle(dir + rand(-0.6, 0.6), tuning.camera.viewHeight * 2));
        g.space.wrap(at);
      }
      p.ship.pos = at;
      const toward = g.space.delta(at, st.pos);
      p.ship.angle = Math.atan2(toward.y, toward.x);
      p.ship.vel = fromAngle(p.ship.angle, 120);
      this.setMode(p, 'patrol');
      this.list.push(p);
      return;
    }
    if (how === 'docked' && port >= 0) {
      p.home = p.station = st;
      p.port = port;
      this.setMode(p, 'docked');
      p.timer = rand(0, 3);
      this.holdInPort(p);
      this.list.push(p);
      return;
    }
    // (Or no port free: it turns up on patrol.)
    p.home = st;
    p.station = st;
    const a = Math.random() * Math.PI * 2;
    p.ship.pos = add(st.pos, fromAngle(a, st.shieldRadius + t().patrolGap));
    g.space.wrap(p.ship.pos);
    p.ship.angle = a + Math.PI / 2;
    p.ship.vel = fromAngle(p.ship.angle, 80);
    this.setMode(p, 'patrol');
    this.list.push(p);
  }

  /** Off to station `st` (the port nearest where it is now). */
  private goTo(p: Pilot, st: Station): void {
    p.station = st;
    p.portPicked = false;
    this.setMode(p, 'travel');
    let best = Infinity;
    st.layout.ports.forEach((_, i) => {
      const d = len(this.game.space.delta(p.ship.pos, st.portMouthOf(i)));
      if (d < best) [best, p.port] = [d, i];
    });
  }

  private portDir(st: Station, i: number): V {
    return fromAngle(st.angle + st.layout.ports[i].angle);
  }

  /** Outside the shield, straight out in front of the port: where a ship heads before going in. */
  private outerPoint(st: Station, i: number): V {
    return add(st.pos, scale(this.portDir(st, i), st.shieldRadius + 250));
  }

  /** In front of the port, inside the shield: where the station takes over. */
  private approachPoint(p: Pilot): V {
    return add(p.station.portMouthOf(p.port), scale(this.portDir(p.station, p.port), p.ship.noseDist + 120));
  }

  /**
   * Is port `i` of `st` in use (for `who`)? Taken by a ship docked or docking there, one lining up on it (the
   * first to start lining up has it), or one just leaving it, or with any ship right at its mouth.
   */
  portBusy(st: Station, i: number, who: Ship): boolean {
    const g = this.game;
    if (who !== g.ship && g.station === st && st.port === i && (g.docked || g.autoDocking)) return true;
    for (const p of this.list) {
      if (p.ship === who || p.station !== st || p.port !== i) continue;
      if (p.mode === 'docked' || p.mode === 'docking' || (p.mode === 'leaving' && p.timer < 3)) return true;
      // Coming in: only once its lights would be green (inside the shield and slow enough to dock), as yours.
      if (p.mode === 'approach' && p.insideShield && len(p.ship.vel) < tuning.station.dockSpeed) return true;
    }
    const mouth = st.portMouthOf(i);
    const ships = [...(g.ship.alive && !g.docked ? [g.ship] : []), ...this.flyingShips()];
    return ships.some((s) => s !== who && len(g.space.delta(mouth, s.pos)) < s.radius + 110);
  }

  /** Each step, before things move: every pilot decides what to do and works its controls. */
  control(dt: number): void {
    const g = this.game;
    // Keep the numbers up: a replacement now and then undocks from a station.
    const traffic = this.list.filter((p) => p.role === 'bystander' && p.ship.alive);
    if (traffic.length < Math.round(t().count)) {
      // (A short while after each loss, a replacement turns up out of sight, flying in to a station.)
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) {
        this.spawnIn = rand(t().respawnMin, t().respawnMax);
        this.spawn('flying');
      }
    } else if (traffic.length > Math.round(t().count)) {
      // Fewer wanted (the dev panel): the ones out of sight go first.
      const far = traffic.find((p) => len(g.space.delta(g.ship.pos, p.ship.pos)) > tuning.camera.viewHeight * 3);
      if (far) this.list.splice(this.list.indexOf(far), 1);
      this.spawnIn = 0;
    } else this.spawnIn = 0;
    // Police: each station keeps its own (a lost one is replaced a short while later, on its patrol out of sight).
    for (const st of g.stations) {
      const have = this.list.filter((p) => p.role === 'police' && p.home === st && p.ship.alive).length;
      if (have >= Math.round(t().police)) {
        this.policeDue.delete(st);
        continue;
      }
      if (!this.policeDue.has(st)) this.policeDue.set(st, g.time + rand(t().respawnMin, t().respawnMax));
      else if (g.time >= this.policeDue.get(st)!) {
        this.policeDue.delete(st);
        this.spawnPolice(st, 'arriving');
      }
    }
    // Now and then, a stray pirate (not behind the start menu).
    if (t().strayMax > 0 && !g.showcasing) {
      this.strayIn -= dt;
      if (this.strayIn <= 0) {
        this.strayIn = this.strayDelay();
        if (this.list.filter((p) => p.stray && p.ship.alive).length < Math.round(t().strayCap)) this.spawnStray();
      }
    }
    for (const p of this.list) if (p.stray && p.mode === 'prowl' && g.time > p.roamAt) this.roam(p);
    // Pirates and posses whose job's over: gone once out of sight.
    this.list = this.list.filter((p) => !p.dismissed || this.inSight(p.ship.pos, p.ship.radius));
    this.battleIn -= dt;
    if (this.battleIn <= 0) {
      this.battleIn = 0.25;
      this.updateBattles();
      this.updateFormations();
    }
    // Crowding: four or more ships close together, one of them goes somewhere else.
    if (Math.floor(g.time) !== Math.floor(g.time - dt)) this.uncrowd();
    for (const p of this.list) {
      const s = p.ship;
      if (!s.alive) continue;
      switch (p.mode) {
        case 'docked':
          this.holdInPort(p);
          p.timer -= dt;
          if (p.timer <= 0 && !this.mouthCrowded(p)) this.undock(p);
          continue;
        case 'docking':
          this.stationFlies(p, dt);
          continue;
        case 'leaving':
          p.timer += dt;
          // Drift straight out; once clear, off to another station.
          flyCmd(s, this.turnOnly(s, Math.atan2(-this.portDir(p.station, p.port).y, -this.portDir(p.station, p.port).x)), dt);
          if (p.timer > 2.5) this.nextActivity(p, p.station);
          continue;
      }
      p.senseIn -= dt;
      if (p.senseIn <= 0) this.sense(p);
      if (p.role === 'pirate' || p.role === 'invader') this.hunt(p, dt);
      if (p.role === 'posse') this.posseHunt(p);
      this.reflexes(p);
      this.trapped(p);
      this.unstick(p, dt);
      flyCmd(s, this.decide(p), dt);
    }
  }

  /** Each step, after things have moved and collided: the shields, docking, damage over time. */
  afterMove(dt: number): void {
    for (const p of this.list) {
      const s = p.ship;
      [p.touching, p.touchingNow] = [p.touchingNow, p.touching];
      p.touchingNow.clear();
      s.damageCooldown = Math.max(0, s.damageCooldown - dt);
      s.shieldFlash = Math.max(0, s.shieldFlash - dt * 3);
      s.shieldStorm = Math.max(0, s.shieldStorm - (dt * 2) / Math.sqrt(s.stormSize));
      s.sinceHit += dt;
      if (p.mode === 'docked') s.shield = Math.min(s.shieldMax, s.shield + tuning.station.restoreRate * dt);
      if (p.flying) this.shieldPass(p);
      if (p.flying && p.role !== 'police') this.collect(p);
      p.alarm = Math.max(0, p.alarm - dt / t().alarmFade);
      // Stuck in a crevice of a station: pushed out, away from its centre.
      p.wedged = p.wedgedNow ? p.wedged + dt : Math.max(0, p.wedged - dt * 2);
      p.wedgedNow = false;
      if (p.flying && p.wedged > t().wedgeTime) {
        const st = this.game.nearestStation(s.pos);
        const out = norm(this.game.space.delta(st.pos, s.pos));
        s.pos = add(s.pos, scale(out, 4));
        this.game.space.wrap(s.pos);
        s.vel = scale(out, 80);
        if (p.mode === 'approach') this.setMode(p, 'waiting');
      }
      if (p.mode === 'approach' && this.captured(p)) {
        this.setMode(p, 'docking');
        p.dockStage = 1;
        p.dockTime = 0;
      }
    }
    this.list = this.list.filter((p) => p.ship.alive);
  }

  /** What it wants to do now: a velocity to match, and (when slow) which way to face. */
  private decide(p: Pilot): Cmd {
    const g = this.game;
    const s = p.ship;
    const st = p.station;
    const pass = tuning.station.passSpeed;
    // Trouble first, then the rock-hit reflex, then whatever it's about.
    if (p.mode === 'attack') return this.attack(p);
    if (p.mode === 'escape') return this.escape(p);
    if (p.mode === 'evade') return this.evade(p);
    if (p.mode === 'defensive') return this.defensive(p);
    if (p.mode === 'patrol') return this.patrol(p);
    if (p.mode === 'prowl') return this.prowl(p);
    if (p.mode === 'muster') return this.muster(p);
    if (p.mode === 'pause') {
      // A moment's contemplation: easing off to a slow drift.
      if (g.time >= p.pauseUntil) this.afterPause(p);
      return this.aimFly(p, scale(s.vel, 0.25), null);
    }
    if (p.reflexRock && g.time < p.reflexUntil && ['travel', 'mining', 'prospect', 'waiting'].includes(p.mode)) {
      if (g.asteroids.includes(p.reflexRock)) return this.shootRock(p, p.reflexRock);
      p.reflexRock = null;
    }
    // On its way somewhere (not yet at the station): a fragment close by is worth a detour.
    if ((p.mode === 'prospect' || (p.mode === 'travel' && !p.insideShield)) && p.role !== 'police' && g.fragments.length) {
      const f = this.nearestFragment(p, t().fragDetour);
      if (f) return this.fetch(p, f);
    }
    if (p.mode === 'prospect') {
      if (len(g.space.delta(s.pos, p.mineAt)) < 300) this.startMining(p, p.mineAt);
      return this.steer(p, p.mineAt, 60, null, null);
    }
    if (p.mode === 'mining') return this.mine(p);
    if (p.mode === 'travel') {
      // Coming in: the nearest free port to where it's arriving from (so it doesn't go round the station).
      if (!p.portPicked && len(g.space.delta(s.pos, st.pos)) < st.shieldRadius + 2500) {
        p.portPicked = true;
        const free = this.freePort(p);
        if (free >= 0) p.port = free;
      }
      const goal = this.outerPoint(st, p.port);
      if (len(g.space.delta(s.pos, goal)) < 250) {
        // Arrived outside its port: in if it's free; otherwise round to another free one, or wait. Someone
        // already waiting here: it goes somewhere else instead.
        if (this.list.some((q) => q !== p && q.station === st && q.mode === 'waiting')) this.goTo(p, this.nextStation(st));
        else if (!this.portBusy(st, p.port, s)) this.setMode(p, 'approach');
        else {
          const other = this.freePort(p);
          if (other >= 0) p.port = other;
          else this.setMode(p, 'waiting');
        }
      }
      return this.steer(p, goal, pass * 0.5, null, st);
    }
    if (p.mode === 'waiting') {
      // Off to one side of the way in, until a port is free (round to it, if it's another).
      const dir = this.portDir(st, p.port);
      p.waitAt = add(add(st.pos, scale(dir, st.shieldRadius + 350)), scale(perp(dir), 350));
      const free = this.portBusy(st, p.port, s) ? this.freePort(p) : p.port;
      if (free === p.port) this.setMode(p, 'approach');
      else if (free >= 0) {
        p.port = free;
        this.setMode(p, 'travel');
      }
      return this.steer(p, p.waitAt, 0, null, st);
    }
    // Approach: in through the shield, slowly, nose to the port. Taken meanwhile, or too long about it: wait.
    if (this.portBusy(st, p.port, s) || g.time - p.since > t().approachMax) {
      this.setMode(p, 'waiting');
      return this.steer(p, this.outerPoint(st, p.port), 0, null, st);
    }
    const dir = this.portDir(st, p.port);
    return this.steer(p, this.approachPoint(p), 0, Math.atan2(-dir.y, -dir.x), st, pass * 0.6);
  }

  // ---------- what next, and mining ----------

  /** Off a station (or done mining): mine nearby, go and mine somewhere else, or travel to another station. */
  private nextActivity(p: Pilot, from: Station): void {
    if (p.role === 'police') {
      this.setMode(p, 'patrol');
      return;
    }
    if (p.lair) {
      this.setMode(p, 'prowl');
      return;
    }
    const r = Math.random();
    if (p.gun && r < t().mineHere) this.startMining(p, p.ship.pos);
    else if (p.gun && r < t().mineHere + t().mineAway) this.prospect(p);
    else this.goTo(p, this.nextStation(from));
  }

  /** Off to somewhere out in space (away from the stations) to mine: often a cluster of rocks, if there is one. */
  private prospect(p: Pilot): void {
    const g = this.game;
    let at = p.ship.pos;
    const cluster = Math.random() < t().clusterPull ? this.clusterSpot() : null;
    if (cluster) at = cluster;
    else for (let k = 0; k < 20; k++) {
      at = add(p.ship.pos, fromAngle(Math.random() * Math.PI * 2, rand(2000, 5000)));
      g.space.wrap(at);
      if (g.stations.every((st) => len(g.space.delta(st.pos, at)) > st.shieldRadius + 1500)) break;
    }
    p.mineAt = at;
    this.setMode(p, 'prospect');
  }

  /**
   * A dense cluster of rocks to go and mine (null: none): the field counted in cells, each scored with its
   * neighbours; a block with clusterDense × the average is a cluster. Picked weighted by how far over that it is,
   * less the more miners are already there or on their way; the spot is the middle of the rocks in its centre cell.
   */
  private clusterSpot(): V | null {
    const g = this.game;
    const n = Math.max(3, Math.round(g.space.w / t().clusterCell));
    const c = g.space.w / n;
    const cell = (v: V) => (((Math.floor(v.x / c) % n) + n) % n) * n + (((Math.floor(v.y / c) % n) + n) % n);
    const count = new Array<number>(n * n).fill(0);
    for (const a of g.asteroids) if (a.hp > 0) count[cell(a.pos)]++;
    const avg = (g.asteroids.length * 9) / (n * n);
    const need = Math.max(4, avg * t().clusterDense);
    const found: { i: number; j: number; over: number }[] = [];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        let sum = 0;
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) sum += count[((i + di + n) % n) * n + ((j + dj + n) % n)];
        if (sum < need) continue;
        const mid = vec((i + 0.5) * c, (j + 0.5) * c);
        if (g.stations.some((st) => len(g.space.delta(st.pos, mid)) < st.shieldRadius + 1500)) continue;
        const miners = this.list.filter((q) => q.ship.alive && (q.mode === 'mining' || q.mode === 'prospect') && len(g.space.delta(q.mineAt, mid)) < c * 1.5).length;
        found.push({ i, j, over: (sum - need + 1) / (1 + miners) });
      }
    if (!found.length) return null;
    const { i, j } = pick(found, (f) => f.over);
    const mid = vec((i + 0.5) * c, (j + 0.5) * c);
    let sx = 0;
    let sy = 0;
    let k = 0;
    for (const a of this.rocksNear(mid, c)) {
      const d = g.space.delta(mid, a.pos);
      if (Math.abs(d.x) > c / 2 || Math.abs(d.y) > c / 2) continue;
      sx += d.x;
      sy += d.y;
      k++;
    }
    const at = k ? add(mid, vec(sx / k, sy / k)) : mid;
    g.space.wrap(at);
    return at;
  }

  /**
   * Trapped among rocks (travelling, prospecting, on patrol or prowling, hardly moved in a while, rocks close all
   * round): it switches to mining to shoot its way out (DESIGN §7.7).
   */
  private trapped(p: Pilot): void {
    const g = this.game;
    const s = p.ship;
    const watch = (p.mode === 'travel' && !p.insideShield) || p.mode === 'prospect' || p.mode === 'patrol' || p.mode === 'prowl';
    if (!watch || !p.gun || !s.hardpointAlive[p.gunHp]) {
      p.trapFrom = null;
      return;
    }
    if (!p.trapFrom) {
      [p.trapFrom, p.trapAt] = [vec(s.pos.x, s.pos.y), g.time];
      return;
    }
    if (g.time - p.trapAt < t().trapCheck) return;
    const moved = len(g.space.delta(p.trapFrom, s.pos));
    [p.trapFrom, p.trapAt] = [vec(s.pos.x, s.pos.y), g.time];
    if (moved >= t().trapMove) return;
    const near = this.rocksNear(s.pos, t().trapNear + 300).filter((a) => len(g.space.delta(s.pos, a.pos)) - a.radius - s.radius < t().trapNear).length;
    if (near < t().trapRocks) return;
    const back = { mode: p.mode, at: vec(p.mineAt.x, p.mineAt.y) };
    this.startMining(p, s.pos);
    p.clearing = back;
    p.trapFrom = null;
  }

  /** Clearing its way out: the nearest rock (even by a station) until there's none close; then back to what it was doing. */
  private clear(p: Pilot): Cmd {
    const g = this.game;
    const s = p.ship;
    const close = (a: Asteroid, r: number) => len(g.space.delta(s.pos, a.pos)) - a.radius - s.radius < r;
    const rocks = this.rocksNear(s.pos, t().clearReach + 300);
    if (!rocks.some((a) => close(a, t().clearReach)) || g.time - p.since > t().clearMax) {
      const back = p.clearing!;
      p.clearing = null;
      p.rock = null;
      if (back.mode === 'travel') this.goTo(p, p.station);
      else {
        p.mineAt = back.at;
        this.setMode(p, back.mode);
      }
      return zeroCmd();
    }
    // (Miners pick up what they break off on the way; police leave it.)
    if (p.role !== 'police') {
      const frag = this.nearestFragment(p, t().clearReach);
      if (frag) return this.fetch(p, frag);
    }
    if (!p.rock || p.rock.hp <= 0 || !g.asteroids.includes(p.rock) || !close(p.rock, t().clearReach + 200)) {
      p.rock = null;
      let best = Infinity;
      for (const a of rocks) {
        const d = len(g.space.delta(s.pos, a.pos)) - a.radius;
        if (d < best) [p.rock, best] = [a, d];
      }
    }
    return p.rock ? this.shootRock(p, p.rock) : zeroCmd();
  }

  private startMining(p: Pilot, at: V): void {
    p.mineAt = vec(at.x, at.y);
    p.rock = null;
    this.setMode(p, 'mining');
  }

  /**
   * Mining: collect any fragment close by; otherwise shoot the nearest rock (keeping off it, nose on it). No
   * rocks left round here: off somewhere else. Now and then (more likely the longer it's been) it moves on.
   */
  private mine(p: Pilot): Cmd {
    const g = this.game;
    const s = p.ship;
    const mining = g.time - p.since;
    if (p.clearing) return this.clear(p);
    // (Police only mine to clear their way.)
    if (p.role === 'police') {
      this.setMode(p, 'patrol');
      return zeroCmd();
    }
    // Fragments first: it fetches them (and doesn't move on while there are any about).
    const frag = this.nearestFragment(p, t().fragReach);
    if (frag) return this.fetch(p, frag);
    if (Math.random() < (1 / 120) * (1 + mining / t().mineTime) / t().mineTime) {
      if (Math.random() < 0.6) this.goTo(p, this.nextStation(g.nearestStation(s.pos)));
      else this.prospect(p);
      return zeroCmd();
    }
    if (!p.rock || !g.asteroids.includes(p.rock) || len(g.space.delta(s.pos, p.rock.pos)) > t().rockReach * 1.3) {
      p.rock = null;
      let best = t().rockReach;
      for (const a of this.rocksNear(s.pos, best + 200)) {
        const d = len(g.space.delta(s.pos, a.pos));
        if (d >= best) continue;
        // Not right by a station (its shield bounces the shots and the rocks about).
        if (g.stations.some((st) => len(g.space.delta(st.pos, a.pos)) < st.shieldRadius + 300)) continue;
        [p.rock, best] = [a, d];
      }
    }
    if (!p.rock) {
      this.prospect(p);
      return zeroCmd();
    }
    return this.shootRock(p, p.rock);
  }

  /** Hold off a rock (a few hundred wu), nose on it, and fire when lined up. */
  private shootRock(p: Pilot, a: Asteroid): Cmd {
    const g = this.game;
    const s = p.ship;
    const d = g.space.delta(s.pos, a.pos);
    const dist = len(d);
    const stand = a.radius + s.radius + t().standoff;
    const spot = sub(a.pos, scale(d, stand / Math.max(1, dist)));
    const to = g.space.delta(s.pos, spot);
    const off = len(to);
    const speed = Math.min(t().cruise * 0.6, Math.sqrt(2 * this.brakeAccel(s) * Math.max(0, off - 20)));
    const want = add(a.vel, off > 1 ? scale(to, speed / off) : vec());
    const aim = this.lead(p, a.pos, a.vel);
    this.fireWhenAimed(p, aim, dist - a.radius, true);
    return this.aimFly(p, want, aim);
  }

  /** The nearest mineral fragment within `reach` (not inside a station's shield, where it won't go for one). */
  private nearestFragment(p: Pilot, reach: number): Fragment | null {
    const g = this.game;
    let best: Fragment | null = null;
    for (const f of g.fragments) {
      const d = len(g.space.delta(p.ship.pos, f.pos));
      if (d >= reach) continue;
      if (g.stations.some((st) => len(g.space.delta(st.pos, f.pos)) < st.shieldRadius + 100)) continue;
      [best, reach] = [f, d];
    }
    return best;
  }

  /** Fly to meet a fragment (allowing for its drift), arriving still moving a little, to fly through it. */
  private fetch(p: Pilot, f: Fragment): Cmd {
    const g = this.game;
    const s = p.ship;
    const d = g.space.delta(s.pos, f.pos);
    const dist = len(d);
    const speed = Math.min(t().cruise * 0.7, 60 + Math.sqrt(2 * this.brakeAccel(s) * Math.max(0, dist - 20)));
    const want = add(f.vel, dist > 1 ? scale(d, speed / dist) : vec());
    return this.aimFly(p, want, null);
  }

  /** A fragment on the line of fire, within `range` (it would break it up). */
  private fragmentInLine(p: Pilot, range: number): boolean {
    const g = this.game;
    const s = p.ship;
    const nose = fromAngle(s.angle);
    return g.fragments.some((f) => {
      const d = g.space.delta(s.pos, f.pos);
      const along = dot(d, nose);
      return along > 0 && along < range && Math.abs(d.x * nose.y - d.y * nose.x) < f.radius + 14;
    });
  }

  /** Flying through a fragment collects it (no creds: they're theirs). */
  private collect(p: Pilot): void {
    const g = this.game;
    const s = p.ship;
    g.fragments = g.fragments.filter((f) => {
      if (len(g.space.delta(s.pos, f.pos)) > s.radius + f.radius) return true; // (as near as you collect one)
      g.achievements.fragmentLost(f.type, false);
      g.burst(f.pos, 24, 200, [MINERALS[f.type].color, '#ffffff'], 1, false);
      return false;
    });
  }

  // ---------- guns ----------

  /** Which way to point to hit something at `pos` moving at `vel` (leading it by the shot's flight time). */
  private lead(p: Pilot, pos: V, vel: V): number {
    const g = this.game;
    const s = p.ship;
    const speed = p.gun === 'rapid' ? tuning.weapons.rapid.bulletSpeed : tuning.gun.bulletSpeed;
    const d = g.space.delta(s.pos, pos);
    const tFly = len(d) / speed;
    const at = add(d, scale(sub(vel, s.vel), tFly));
    return Math.atan2(at.y, at.x);
  }

  /** How good a shot it is, 0 (worst) .. 1 (best): its role's average, and its place in the spread (DESIGN §7.7). */
  accuracy(p: Pilot): number {
    if (p.skill !== null) return clamp(t().skillAccMin + p.skill * (t().skillAccMax - t().skillAccMin), 0, 1);
    const mean = p.role === 'police' ? t().accPolice : p.role === 'pirate' || p.role === 'invader' ? t().accPirate : t().accBystander;
    return clamp(mean + p.aimZ * t().accSpread, 0, 1);
  }

  /**
   * Fire if the nose is on `aim` and the target (`gap` wu off) is in range. `spare`: not with a mineral fragment
   * in the way (mining: it doesn't shoot what it's after).
   */
  private fireWhenAimed(p: Pilot, aim: number, gap: number, spare = false): void {
    const s = p.ship;
    if (!p.gun || !s.hardpointAlive[p.gunHp] || p.insideShield) return; // no weapons inside a station's shield
    if (p.threat && this.holdsFire(p, p.threat)) return;
    if (this.evadesOnly(p)) return; // (not firing back)
    if (this.warning(p)) return;
    if (spare && this.fragmentInLine(p, gap + 150)) return;
    const rapid = p.gun === 'rapid';
    const range = rapid ? tuning.weapons.rapid.bulletSpeed * tuning.weapons.rapid.bulletLife : tuning.gun.bulletSpeed * tuning.gun.bulletLife;
    if (gap > range * 0.85 || Math.abs(wrapAngle(aim - s.angle)) > t().aimDeg * DEG) return;
    p.fireIn -= 1 / 120;
    if (p.fireIn > 0) return;
    p.fireIn = rapid ? 1 / tuning.weapons.rapid.rate : t().fireEvery * rand(0.8, 1.3);
    const g = this.game;
    const kind = p.gun;
    // Its aim: each shot off by a little (a good shot) or a lot (a poor one); the rapid cannon's spread on top.
    const err = gauss() * (t().aimErrWorst + (t().aimErrBest - t().aimErrWorst) * this.accuracy(p)) * DEG;
    const dir = fromAngle(s.angle + err + (rapid ? rand(-1, 1) * tuning.weapons.rapid.spreadDeg * DEG : 0));
    const pos = add(s.pos, rotate(add(s.hardpoints[p.gunHp], vec(WEAPONS[kind].muzzle * SHIP_SCALE, 0)), s.angle));
    g.space.wrap(pos);
    const w = rapid ? tuning.weapons.rapid : tuning.gun;
    g.bullets.push({ pos, vel: add(scale(dir, w.bulletSpeed), s.vel), life: w.bulletLife, damage: w.damage, kind, owner: s });
    g.sound(rapid ? 'weapon.rapid' : 'weapon.cannon', pos);
    // Opening fire on you (not since a while): the warning.
    if (p.threat === g.ship && g.time - (p.firedOnYouAt ?? -99) > 10) g.sound('npc.underAttack');
    if (p.threat === g.ship) p.firedOnYouAt = g.time;
    p.firedAt = g.time;
    // Firing on someone in a battle: from now on its side shows.
    if (p.threat && (p.mode === 'attack' || p.mode === 'evade' || p.mode === 'escape')) this.battleOf(s)?.fired.add(s);
  }

  /**
   * Stuck: sat still (not docked or docking, not waiting for a port) for a while and not firing. It gives up on
   * what it was doing (trouble included) and heads for another station.
   */
  private unstick(p: Pilot, dt: number): void {
    const g = this.game;
    const s = p.ship;
    const firing = g.time - p.firedAt < 1.5;
    if (p.mode === 'waiting' || p.mode === 'pause' || p.mode === 'muster' || firing || len(s.vel) > t().stillSpeed) {
      p.still = 0;
      return;
    }
    p.still += dt;
    if (p.still < t().stillTime) return;
    p.still = 0;
    p.threat = null;
    p.resume = null;
    p.reacting = null;
    p.rock = p.reflexRock = null;
    if (p.lair) this.setMode(p, 'prowl');
    else this.goTo(p, this.nextStation(g.nearestStation(s.pos)));
  }

  /**
   * Fly for velocity `want` (bent round things in the way) with the nose kept on `aim`: the jets do the moving
   * unless there's a lot to change, when it turns and burns.
   */
  private aimFly(p: Pilot, want: V, aim: number | null): Cmd {
    const s = p.ship;
    p.planIn -= 1 / 120;
    if (p.planIn <= 0 || len(sub(want, p.lastWant)) > 60) {
      p.planIn = 0.05;
      p.lastWant = want;
      p.planned = this.plan(p, want, null);
    }
    const dv = sub(p.planned, s.vel);
    if (aim === null || len(dv) > 160) return this.toward(s, dv, aim);
    const cmd = this.turnOnly(s, aim);
    const local = rotate(dv, -s.angle);
    if (local.x > 6) cmd.fwd = clamp(local.x / 40, 0, 1);
    if (local.x < -6) cmd.rev = clamp(-local.x / 40, 0, 1);
    if (Math.abs(local.y) > 6) cmd.strafe = clamp(local.y / 40, -1, 1);
    return cmd;
  }

  // ---------- trouble ----------

  /** A shot flew close past it. */
  shotAt(p: Pilot, by: Ship): void {
    this.incident(p, by, t().nearMissWeight);
  }

  /**
   * Hit or shot at by `by`. Each one raises its alarm, and with it the chance it does something about it (less
   * at first if it's busy mining, when it may go defensive instead). Ships among themselves: a much smaller chance.
   */
  private incident(p: Pilot, by: Ship | null, weight: number): void {
    const g = this.game;
    if (!by || by === p.ship || !p.flying || p.mode === 'approach') return;
    if (by !== g.ship && !this.pilotOf(by)?.flying) return;
    // You've fired on a bounty's pirate: the bystanders it (or its gang) attack can fight back now.
    if (by === g.ship && p.role === 'pirate' && p.jobId !== null && !p.provoked) for (const q of this.list) if (q === p || (p.group !== null && q.group === p.group)) q.provoked = true;
    // Under fire: from more than one ship at once (within a couple of seconds), it doesn't stop to think: it evades
    // (jinking across the fire, or ducking behind a rock), then gets back to it. (Not counting its own side.)
    const bb = this.battleOf(p.ship);
    const ownSide = bb && bb.sides.has(by) && bb.sides.get(by) === bb.sides.get(p.ship);
    // A stray: another pilot's shot meant for someone else (it's going for another ship), and this one not in a
    // battle against it. It can make a ship get out of the way, but it doesn't make it part of the fight. (Yours
    // always count: you're answerable for where your shots go.)
    const sp = by === g.ship ? null : this.pilotOf(by);
    const stray = !!sp && (sp.mode === 'attack' || sp.mode === 'evade' || sp.mode === 'escape') && sp.threat !== p.ship && !(bb && bb.sides.has(by));
    if (!ownSide && !(p.role === 'police' && this.pilotOf(by)?.role === 'police')) {
      p.underFireAt = g.time;
      p.firedOn = p.firedOn.filter((f) => g.time - f.at < t().multiWindow && f.by !== by);
      p.firedOn.push({ by, at: g.time });
      if (p.firedOn.length >= 2 && p.mode !== 'docking' && p.mode !== 'leaving') {
        p.multiFireAt = g.time;
        if (p.mode !== 'escape' && p.mode !== 'evade') {
          if (p.mode !== 'attack') this.remember(p);
          p.rock = p.reflexRock = null;
          p.reacting = null;
          p.threat = by;
          p.threatAt = g.time;
          if (!stray) this.engage(by, p.ship);
          this.startEvade(p);
        } else if (p.threat !== by) p.threatAt = g.time;
        return;
      }
    }
    // Caught by a stray: no reason to fight anyone.
    if (stray) return;
    // Police never turn on police (the damage still counts: this is only whether it reacts).
    if (p.role === 'police' && this.pilotOf(by)?.role === 'police') return;
    // On the same side in a battle: forgiven.
    const b = this.battleOf(p.ship);
    if (b && b.sides.has(by) && b.sides.get(by) === b.sides.get(p.ship)) return;
    if (p.mode === 'attack' || p.mode === 'escape' || p.mode === 'evade') {
      if (p.threat === by) p.threatAt = g.time;
      return;
    }
    p.threat = by;
    p.threatAt = g.time;
    p.alarm += weight;
    let chance = 1 - Math.exp(-t().react * p.alarm * (p.mode === 'mining' ? t().miningCalm : 1));
    // (Between ships, a stray shot is mostly let go; a ship that's deliberately attacking it isn't.)
    const deliberate = this.pilotOf(by)?.mode === 'attack' && this.pilotOf(by)?.threat === p.ship;
    if (by !== g.ship && !deliberate) chance *= t().shipsFight;
    // Police don't let it go: shot at, they always respond (fight or flee).
    if (p.role === 'police') chance = 1;
    // Not on the instant: it reacts after a moment (its reflexes). Deciding to fight or flee outranks taking cover.
    if (Math.random() < chance) this.react(p, by, 'respond');
    else if (p.mode === 'mining' && Math.random() < 0.5 * weight) this.react(p, by, 'defensive');
  }

  /** It's decided what to do about `by`: it does it once its reflexes catch up (see reflexes()). */
  private react(p: Pilot, by: Ship, how: 'respond' | 'defensive'): void {
    if (!p.reacting) p.reactAt = this.game.time + rand(t().reflexMin, Math.max(t().reflexMin, t().reflexMax));
    if (p.reacting !== 'respond') p.reacting = how;
    p.reactBy = by;
  }

  /** The moment comes: it acts on what it decided (unless that's no longer the thing to do). */
  private reflexes(p: Pilot): void {
    if (!p.reacting || this.game.time < p.reactAt) return;
    const how = p.reacting;
    const by = p.reactBy;
    p.reacting = null;
    p.reactBy = null;
    // (Stale: it was docking or docked when the moment came, and the trouble's long past.)
    if (this.game.time - p.reactAt > 2) return;
    if (!by || !by.alive || p.mode === 'attack' || p.mode === 'escape' || p.mode === 'evade' || p.mode === 'approach') return;
    if (how === 'respond') this.respond(p, by);
    else if (p.mode === 'mining') {
      this.remember(p);
      this.setMode(p, 'defensive');
    }
  }

  /** What it was doing, to go back to later. */
  private remember(p: Pilot): void {
    if (p.mode === 'mining' || p.mode === 'prospect') p.resume = { mode: p.mode, station: p.station, at: p.mineAt };
    else if (p.mode !== 'defensive' && p.mode !== 'attack' && p.mode !== 'escape' && p.mode !== 'evade') p.resume = { mode: 'travel', station: p.station, at: p.mineAt };
  }

  /** Fight or flee: by its gun, its ship against theirs, how it's holding up, and its nerve. */
  private respond(p: Pilot, by: Ship): void {
    const s = p.ship;
    this.remember(p);
    p.rock = p.reflexRock = null;
    // Fight or flee, it's a battle now (or it's in the one already going).
    this.engage(by, s);
    if (this.heldBack(p, by)) {
      p.threat = by;
      p.threatAt = this.game.time;
      this.startEvade(p);
      return;
    }
    if (!p.gun || !s.hardpointAlive[p.gunHp]) {
      this.startEscape(p);
      return;
    }
    // Police with other police in the fight: they stand with them.
    if (this.withColleagues(p)) {
      this.startAttack(p);
      return;
    }
    const size = Math.log2(s.mass / by.mass); // heavier than them: braver
    const health = (s.shield + s.hull) / (s.shieldMax + s.hullMax);
    const nerve = (p.temperament - 0.5) * 2;
    const fight = 1 / (1 + Math.exp(-(0.6 * size + 2 * (health - 0.6) + 1.2 * nerve + rand(-0.5, 0.5))));
    if (Math.random() < 1 - (1 - fight) * this.nerve(p)) this.startAttack(p);
    else this.startEscape(p);
  }

  private startAttack(p: Pilot): void {
    const s = p.ship;
    // Light, nimble ships (and bold pilots) more often make fast attacks; heavy ones hang back.
    const fast = 1 / (1 + Math.exp(-((7 - s.mass) / 5 + (p.temperament - 0.5) * 2)));
    p.retargetAt = this.game.time + (p.role === 'bystander' ? rand(1.5, 5) : t().gangEvery);
    p.style = Math.random() < fast ? 'fast' : 'tentative';
    p.runIn = true;
    p.runAt = this.game.time;
    this.setMode(p, 'attack');
  }

  /** The trouble's over: back to what it was doing. */
  private endTrouble(p: Pilot): void {
    p.threat = null;
    this.leaveBattle(p.ship);
    this.setMode(p, 'pause');
    p.pauseUntil = this.game.time + rand(t().pauseMin, t().pauseMax);
  }

  /**
   * After the pause: police back to their patrol; others more likely than not to make for the nearest station
   * (likelier still the more their shield's down), or else back to what they were doing.
   */
  private afterPause(p: Pilot): void {
    const g = this.game;
    const r = p.resume;
    p.resume = null;
    const toStation = Math.max(t().stationAfter, 1 - p.ship.shield / p.ship.shieldMax);
    if (p.role === 'police') this.setMode(p, 'patrol');
    else if (p.lair) this.setMode(p, 'prowl');
    else if (Math.random() < toStation) this.goTo(p, g.nearestStation(p.ship.pos));
    else if (r?.mode === 'mining') this.startMining(p, r.at);
    else if (r?.mode === 'prospect') {
      p.mineAt = r.at;
      this.setMode(p, 'prospect');
    } else this.goTo(p, r?.station ?? this.nextStation(this.game.nearestStation(p.ship.pos)));
  }

  /** Is the threat still there to deal with? */
  private threatGone(p: Pilot): boolean {
    const g = this.game;
    const th = p.threat;
    if (!th || !th.alive) return true;
    if (th === g.ship) return g.docked || !!g.escape;
    return !this.pilotOf(th)?.flying;
  }

  /**
   * Attacking. Tentative: hold off at a distance, strafing from side to side, nose on the target. Fast: run in
   * shooting, fly on past, come round, run in again. It follows; but once the target is clearly getting away
   * and not attacking, there's a growing chance each second it gives up.
   */
  private attack(p: Pilot): Cmd {
    const g = this.game;
    const s = p.ship;
    if (this.threatGone(p)) {
      // In a battle: on to another enemy left in it.
      const next = this.nearestEnemy(p);
      if (!next) {
        this.endTrouble(p);
        return zeroCmd();
      }
      p.threat = next;
      p.threatAt = g.time;
    }
    // Still going at someone, but the battle's broken up around it (the rest paused or gone): it's a battle again
    // (the aggressor whoever hit first, as ever).
    if (!this.battleOf(s) && !this.bothPolice(p, p.threat!)) this.engage(s, p.threat!);
    // Police (not following another's lead) not busy firing at anyone: after whoever's attacking a colleague.
    if (p.role === 'police' && !p.formLeader && g.time > p.coverAt) {
      p.coverAt = g.time + 0.3;
      if (g.time - p.firedAt > t().policeBusy) {
        const help = this.attackingColleague(p);
        if (help && help !== p.threat) {
          p.threat = help;
          p.threatAt = g.time;
          p.retargetAt = g.time + t().gangEvery;
        }
      }
    }
    if (g.time > p.retargetAt && this.battleOf(s)) {
      // Now and then, a look round: police and pirates close in on the ship the rest of them are on; bystanders
      // are erratic, switching at random to someone else and changing how they go about it.
      const organised = p.role !== 'bystander';
      p.retargetAt = g.time + (organised ? t().gangEvery : rand(1.5, 5));
      if (organised || Math.random() < t().erratic) {
        const next = this.nearestEnemy(p);
        if (next && next !== p.threat) {
          p.threat = next;
          p.threatAt = g.time;
          if (!organised) this.startAttack(p);
        }
      }
    }
    const th = p.threat!;
    const d = g.space.delta(s.pos, th.pos);
    const dist = len(d);
    const dir = scale(d, 1 / Math.max(1, dist));
    const calm = g.time - p.threatAt;
    const leaving = dot(sub(th.vel, s.vel), dir) > 30;
    // (Brave pilots are slower to back down.)
    // (Pirates don't let a ship that's split off from its group get away, unless they're under fire themselves.)
    // (Police don't let a pirate that's run from them get away either.)
    const hunting = (p.role === 'pirate' && !this.underFire(p) && this.straggler(th) > 0.5) || (p.role === 'police' && this.pilotOf(th)?.role === 'pirate' && this.pilotOf(th)?.mode === 'escape');
    if (dist > t().followMax || (leaving && !hunting && calm > 3 && Math.random() < (t().giveUp * (calm - 3) * (1.5 - p.temperament)) / 120)) {
      // Police and pirates in a battle stay in it: on to someone else, if there's anyone. (Police with other police
      // in it don't give up at all: if there's nobody else, they stay on this one.)
      const other = p.role !== 'bystander' ? this.otherEnemy(p, th) : null;
      if (!other && this.withColleagues(p)) return this.aimFly(p, scale(dir, t().cruise * p.pace), this.lead(p, th.pos, th.vel));
      if (!other) {
        this.endTrouble(p);
        return zeroCmd();
      }
      p.threat = other;
      p.threatAt = g.time;
      return zeroCmd();
    }
    // Badly hurt: it may break off and run.
    const health = (s.shield + s.hull) / (s.shieldMax + s.hullMax);
    if (health < 0.3 && !this.withColleagues(p) && Math.random() < (((1 - p.temperament) * 0.4) / 120) * this.nerve(p)) {
      this.startEscape(p);
      return zeroCmd();
    }
    // Pirates: in it for themselves, they're quicker to break off when it's going badly for them.
    if (p.role === 'pirate' && health < t().pirateBreak && Math.random() < ((t().pirateBreakRate * (1.5 - p.temperament)) / 120) * this.nerve(p)) {
      this.startEscape(p);
      return zeroCmd();
    }
    // In formation: keeping its place on the leader, firing at whoever the leader's after.
    const L = p.formLeader;
    if (L && L.mode === 'attack' && L.threat && this.inPlay(L.threat) && !this.bothPolice(p, L.threat)) {
      p.threat = L.threat;
      const lt = L.threat;
      const aim = this.lead(p, lt.pos, lt.vel);
      this.fireWhenAimed(p, aim, len(g.space.delta(s.pos, lt.pos)) - lt.radius);
      // (Well off its place, it flies there nose first; near it, it points at the target and holds.)
      const off = len(g.space.delta(s.pos, this.slotPos(p, L)));
      return this.aimFly(p, this.formationWant(p, L), off < 200 ? aim : null);
    }
    const aim = this.lead(p, th.pos, th.vel);
    this.fireWhenAimed(p, aim, dist - th.radius);
    const cruise = t().cruise * p.pace;
    if (p.style === 'tentative') {
      if (g.time > p.strafeAt) {
        p.strafe = -p.strafe;
        p.strafeAt = g.time + rand(2.5, 5);
      }
      const spot = sub(th.pos, scale(dir, t().standOffAttack));
      const to = g.space.delta(s.pos, spot);
      const off = len(to);
      const speed = Math.min(cruise, Math.sqrt(2 * this.brakeAccel(s) * Math.max(0, off - 30)));
      const want = add(add(th.vel, off > 1 ? scale(to, speed / off) : vec()), scale(perp(dir), p.strafe * t().strafeSpeed));
      return this.aimFly(p, want, aim);
    }
    // Fast attack.
    if (p.runIn) {
      if (dist < th.radius + s.radius + 150 || (dist < 500 && dot(sub(th.vel, s.vel), dir) > 0)) {
        p.runIn = false;
        p.runAt = g.time;
      }
      return this.aimFly(p, add(scale(dir, cruise * t().runSpeed), scale(th.vel, 0.5)), aim);
    }
    // Past: carry on out, then come round for another run (perhaps the other way of attacking).
    if (g.time - p.runAt > rand(1.5, 2.5) && dist > 600) {
      if (Math.random() < 0.3) this.startAttack(p);
      else p.runIn = true;
    }
    const out = len(s.vel) > 30 ? scale(s.vel, (cruise * t().runSpeed) / len(s.vel)) : scale(dir, -cruise);
    return this.aimFly(p, out, null);
  }

  /** Escape: away from the threat until well clear and left alone; then a station if hurt, or back to work. */
  private escape(p: Pilot): Cmd {
    const g = this.game;
    const s = p.ship;
    if (this.threatGone(p)) {
      this.endTrouble(p);
      return zeroCmd();
    }
    // Police: other police in the fight, it turns back and stands with them (if it can still fight) once it's no
    // longer under fire from more than one ship.
    if (this.withColleagues(p) && p.gun && s.hardpointAlive[p.gunHp] && g.time - p.multiFireAt > t().multiWindow) {
      p.cover = null;
      this.startAttack(p);
      return zeroCmd();
    }
    const d = g.space.delta(this.fireFrom(p), s.pos);
    const dist = len(d);
    // In cover: behind its rock (from the one shooting at it), until it's been left alone a while; the rock gone,
    // or the threat close, it runs instead.
    if (p.cover && !this.coverOk(p, dist)) p.cover = null;
    if (p.cover) {
      if (g.time - p.threatAt > t().coverCalm) {
        p.cover = null;
        this.endTrouble(p);
        return zeroCmd();
      }
      return this.hide(p);
    }
    if (dist > t().escapeDist && g.time - p.threatAt > 3) {
      // Far enough: a pause, then (the more its shield's down, the likelier) a station (see afterPause).
      this.endTrouble(p);
      return zeroCmd();
    }
    // Away, weaving: every fraction of a second it jinks off at a random angle either side of straight away (and
    // often the other side from the last), so it's hard to hit.
    if (g.time > p.weaveAt) {
      p.weaveAt = g.time + rand(t().weaveMin, t().weaveMax);
      const flip = p.weave === 0 || Math.random() < 0.7 ? -Math.sign(p.weave || 1) : Math.sign(p.weave);
      p.weave = flip * rand(0.35, 1);
    }
    const away = dist > 1 ? scale(d, 1 / dist) : fromAngle(s.angle);
    const dir = rotate(away, p.weave * t().weaveAngle * DEG);
    return this.aimFly(p, scale(dir, t().cruise * p.pace * t().runSpeed), null);
  }

  /**
   * Fleeing: weaving away, or (a chance, if there's a rock it can get behind before the shooter) into cover behind a
   * rock, keeping it between itself and the one shooting at it.
   */
  private startEscape(p: Pilot): void {
    this.setMode(p, 'escape');
    this.pickCover(p);
  }

  /**
   * Evade (under fire from more than one ship): not running, getting out of the line of fire: jinking across it,
   * this way and that, or (a chance, if there's one handy) ducking behind a rock. Not fired on by more than one for
   * evadeCalm s, it gets back to it (fight or flee, as it would; police with colleagues back to the fight).
   */
  private startEvade(p: Pilot): void {
    this.setMode(p, 'evade');
    this.pickCover(p);
  }

  private evade(p: Pilot): Cmd {
    const g = this.game;
    const s = p.ship;
    if (this.threatGone(p)) {
      this.endTrouble(p);
      return zeroCmd();
    }
    if (g.time - p.multiFireAt > t().evadeCalm && !this.heldBack(p, p.threat)) {
      p.cover = null;
      // Out of a fight it was never part of (only strays came its way): a pause, then back to what it was doing.
      if (!this.battleOf(p.ship)) this.endTrouble(p);
      else this.respond(p, p.threat!);
      return zeroCmd();
    }
    const d = g.space.delta(this.fireFrom(p), s.pos);
    const dist = len(d);
    if (p.cover && !this.coverOk(p, dist)) p.cover = null;
    if (p.cover) return this.hide(p);
    // Across the line of fire (a little away), switching sides every fraction of a second, keeping its nose on the
    // one it's after and firing back.
    if (g.time > p.weaveAt) {
      p.weaveAt = g.time + rand(t().weaveMin, t().weaveMax);
      p.weave = (p.weave === 0 ? (Math.random() < 0.5 ? 1 : -1) : -Math.sign(p.weave)) * rand(0.6, 1);
    }
    const away = dist > 1 ? scale(d, 1 / dist) : fromAngle(s.angle);
    const dir = norm(add(scale(perp(away), p.weave), scale(away, 0.35)));
    const th = p.threat!;
    if (p.gun && s.hardpointAlive[p.gunHp]) {
      const aim = this.lead(p, th.pos, th.vel);
      this.fireWhenAimed(p, aim, len(g.space.delta(s.pos, th.pos)) - th.radius);
      return this.aimFly(p, scale(dir, t().cruise * p.pace), aim);
    }
    return this.aimFly(p, scale(dir, t().cruise * p.pace), null);
  }

  /** Its cover still worth hiding behind: the rock's there, and the shooter's not on top of it. */
  private coverOk(p: Pilot, dist: number): boolean {
    const rock = p.cover!;
    return rock.hp > 0 && this.game.asteroids.includes(rock) && dist >= t().coverAbandon;
  }

  /** Behind its rock, from the one shooting at it. */
  private hide(p: Pilot): Cmd {
    const g = this.game;
    const s = p.ship;
    const rock = p.cover!;
    const from = norm(g.space.delta(p.threat!.pos, rock.pos));
    const spot = add(rock.pos, scale(from, rock.radius + s.radius + 60));
    return this.steer(p, spot, 0, Math.atan2(-from.y, -from.x), null);
  }

  /** A chance, if there's a rock it can get behind before the shooter, of making for cover behind it. */
  private pickCover(p: Pilot): void {
    const g = this.game;
    const s = p.ship;
    p.cover = null;
    if (!p.threat || Math.random() >= t().coverChance) return;
    const th = p.threat.pos;
    const toTh = len(g.space.delta(s.pos, th));
    let best = t().coverReach;
    for (const a of this.rocksNear(s.pos, t().coverReach + 200)) {
      if (a.size === 2) continue; // (too small to hide behind)
      const from = norm(g.space.delta(th, a.pos));
      const spot = add(a.pos, scale(from, a.radius + s.radius + 60));
      const d = len(g.space.delta(s.pos, spot));
      // Feasible: close enough, and the spot is further from the shooter than it is now (it's not running at them).
      if (d >= best || len(g.space.delta(th, spot)) < toTh) continue;
      [p.cover, best] = [a, d];
    }
  }

  /** Where the fire's coming from: the middle of those shooting at it lately, or its threat. */
  private fireFrom(p: Pilot): V {
    const g = this.game;
    const recent = p.firedOn.filter((f) => g.time - f.at < 3 && f.by.alive);
    if (recent.length < 2) return p.threat!.pos;
    const base = p.ship.pos;
    let x = 0, y = 0;
    for (const f of recent) {
      const d = g.space.delta(base, f.by.pos);
      x += d.x;
      y += d.y;
    }
    return add(base, vec(x / recent.length, y / recent.length));
  }

  /** Defensive: keep a rock between itself and the threat. Left alone a while, back to work. */
  private defensive(p: Pilot): Cmd {
    const g = this.game;
    const s = p.ship;
    if (this.threatGone(p) || (g.time - p.threatAt > t().calmDown && Math.random() < 0.3 / 120)) {
      this.endTrouble(p);
      return zeroCmd();
    }
    const th = p.threat!;
    // The nearest rock that could hide it, and the spot behind it.
    let spot: V | null = null;
    let best = 1500;
    for (const a of this.rocksNear(s.pos, best + 200)) {
      if (a.size === 2) continue;
      const d = len(g.space.delta(s.pos, a.pos));
      if (d >= best) continue;
      const from = norm(g.space.delta(th.pos, a.pos));
      [spot, best] = [add(a.pos, scale(from, a.radius + s.radius + 70)), d];
    }
    const away = norm(g.space.delta(th.pos, s.pos));
    const goal = spot ?? add(s.pos, scale(away, 600));
    const face = Math.atan2(-away.y, -away.x);
    return this.steer(p, goal, 0, face, null);
  }

  // ---------- roles and sides (§7.7) ----------

  battleOf(s: Ship): Battle | null {
    return this.battles.find((b) => b.sides.has(s)) ?? null;
  }

  /**
   * Is `s` your enemy (for homing locks)? Pirates and invaders always; any ship attacking you; and any ship on
   * another side from you in a battle you're in.
   */
  enemyOfYou(s: Ship): boolean {
    const g = this.game;
    const p = this.pilotOf(s);
    if (!p || !p.flying) return false;
    if (p.role === 'pirate' || p.role === 'invader') return true;
    if (p.threat === g.ship && (p.mode === 'attack' || p.mode === 'evade')) return true;
    const b = this.battleOf(g.ship);
    return !!b && b.sides.has(s) && b.sides.get(s) !== b.sides.get(g.ship);
  }

  /** A ship's weapon hit another ship (you included). If you hit a ship in a battle you're not in, you're in it. */
  hit(from: Ship, to: Ship): void {
    const g = this.game;
    this.hits.push({ from, to, at: g.time });
    this.battleOf(from)?.fired.add(from);
    if (from !== g.ship) return;
    const b = this.battleOf(to);
    if (!b) return;
    if (!b.sides.has(from)) this.join(b, from, b.sides.get(to) === 0 ? 1 : 0);
    b.youHitAt = g.time;
  }

  /**
   * `a` is fighting `b` (attacking it, or it's fleeing from it): a battle. A new one if neither is in one, with
   * whichever hit the other first (lately) as the aggressor; otherwise the one not yet in it joins against the other.
   */
  private engage(a: Ship, b: Ship): void {
    if (this.pilotOf(a)?.role === 'police' && this.pilotOf(b)?.role === 'police') return;
    const ba = this.battleOf(a);
    const bb = this.battleOf(b);
    if (ba && ba === bb) return;
    if (!ba && !bb) {
      const g = this.game;
      const first = this.hits.find((h) => g.time - h.at < t().hitMemory && ((h.from === a && h.to === b) || (h.from === b && h.to === a)));
      const aggressor = first ? first.from : a;
      const battle = new Battle();
      this.battles.push(battle);
      this.join(battle, aggressor, 0);
      this.join(battle, aggressor === a ? b : a, 1);
      return;
    }
    if (ba && !bb) this.join(ba, b, ba.sides.get(a) === 0 ? 1 : 0);
    else if (bb && !ba) this.join(bb, a, bb.sides.get(b) === 0 ? 1 : 0);
  }

  private join(b: Battle, s: Ship, side: number): void {
    // The police are all on one side (whichever the first of them took).
    if (this.pilotOf(s)?.role === 'police') side = b.policeSide ??= side;
    b.sides.set(s, side);
    if (s === this.game.ship) b.youHitAt = this.game.time;
    const p = this.pilotOf(s);
    if (p) b.considered.add(p);
  }

  private leaveBattle(s: Ship): void {
    this.battleOf(s)?.sides.delete(s);
  }

  /** Can `s` still fight (alive, and out in space)? */
  private inPlay(s: Ship): boolean {
    const g = this.game;
    if (!s.alive) return false;
    if (s === g.ship) return !g.docked && !g.escape;
    return !!this.pilotOf(s)?.flying;
  }

  /** A police ship in a battle with other police (still fighting) in it: it won't leave. */
  private withColleagues(p: Pilot): boolean {
    if (p.role !== 'police') return false;
    const b = this.battleOf(p.ship);
    if (!b) return false;
    for (const s of b.sides.keys()) if (s !== p.ship && this.inPlay(s) && this.pilotOf(s)?.role === 'police') return true;
    return false;
  }

  /** The side the pirates (or invaders) are on in a battle, if there are any in it. */
  private pirateSide(b: Battle): number | null {
    for (const [s, side] of b.sides) {
      const r = this.pilotOf(s)?.role;
      if (r === 'pirate' || r === 'invader') return side;
    }
    return null;
  }

  /** A bounty's pirate doesn't open fire on a bystander unless you're close (DESIGN §8.6). */
  holdsFire(p: Pilot, target: Ship): boolean {
    if (p.role !== 'pirate' || p.jobId === null || this.pilotOf(target)?.role !== 'bystander') return false;
    const g = this.game;
    const near = tuning.camera.viewHeight * (16 / 9) * tuning.missions.bountyNear;
    return !g.ship.alive || g.docked || len(g.space.delta(g.ship.pos, p.ship.pos)) > near;
  }

  /**
   * A bystander a bounty's pirate is after, before you've fired on its gang: it only evades (no fighting back, no
   * running off), until you open fire (DESIGN §8.6).
   */
  private heldBack(p: Pilot, by: Ship | null): boolean {
    const q = by ? this.pilotOf(by) : undefined;
    return p.role === 'bystander' && !!q && q.role === 'pirate' && q.jobId !== null && !q.provoked && q.ship.alive;
  }

  private evadesOnly(p: Pilot): boolean {
    return p.mode === 'evade' && this.heldBack(p, p.threat);
  }

  /** A bounty's pirate: less likely to flee (its chances of running × gangFlee). */
  private nerve(p: Pilot): number {
    return p.role === 'pirate' && p.jobId !== null ? t().gangFlee : 1;
  }

  /**
   * Which side the police take in a battle (all of them, together): against the pirates (or invaders) if there are
   * any in it; otherwise usually the defender's, but sometimes (policeBoth) one of their own, against everyone
   * (a fight between bystanders, or you and a bystander: everyone's in the wrong).
   */
  private policeChoice(b: Battle): number {
    for (const [s, side] of b.sides) {
      const r = this.pilotOf(s)?.role;
      if (r === 'pirate' || r === 'invader') return side === 0 ? 1 : 0;
    }
    return Math.random() < t().policeBoth ? b.nextSide++ : 1;
  }

  /**
   * An enemy in its battle that's attacking another police ship (null if none): the nearest, counting each other
   * police ship already on it as gangPull nearer (so they still gang up on one).
   */
  private attackingColleague(p: Pilot): Ship | null {
    const g = this.game;
    const b = this.battleOf(p.ship);
    if (!b) return null;
    const mine = b.sides.get(p.ship);
    let best: Ship | null = null;
    let bestD = Infinity;
    const on = (s: Ship) => this.list.filter((q) => q !== p && q.role === 'police' && q.ship.alive && q.mode === 'attack' && q.threat === s).length;
    for (const [s, side] of b.sides) {
      if (side === mine || !this.inPlay(s)) continue;
      const q = this.pilotOf(s);
      if (!q || q.role === 'police' || q.mode !== 'attack' || !q.threat || q.threat === p.ship) continue;
      if (this.pilotOf(q.threat)?.role !== 'police') continue;
      const d = len(g.space.delta(p.ship.pos, s.pos)) - on(s) * t().gangPull;
      if (d < bestD) [best, bestD] = [s, d];
    }
    return best;
  }

  /**
   * The police join a fight: a warning first (short siren bursts; DESIGN §7.7). They hold fire for policeWarn s,
   * and warnReact s in, the ships they're against decide whether to heed it. You hear it, and see it.
   */
  private warn(b: Battle, now: number): void {
    if (t().policeWarn <= 0) return;
    b.warnUntil = now + t().policeWarn;
    b.heedAt = now + Math.min(t().warnReact, t().policeWarn);
  }

  /** Holding fire: its fight's warning is still going, and it's not been fired on since it started. */
  warning(p: Pilot): boolean {
    if (p.role !== 'police') return false;
    const b = this.battleOf(p.ship);
    return !!b && this.game.time < b.warnUntil && p.underFireAt < b.warnUntil - t().policeWarn;
  }

  /** The police's warning: is there a fight with one going (for the siren's bursts)? */
  warningAt(p: Pilot): boolean {
    const b = this.battleOf(p.ship);
    return !!b && this.game.time < b.warnUntil;
  }

  /**
   * The ships the police are against decide: a bystander attacking backs down (policeBackDown), and whoever it was
   * fighting lets it be; a pirate runs (policeFlee), from the police, who go after it. You: a warning on the screen.
   */
  private heed(b: Battle): void {
    const g = this.game;
    b.heedAt = -1;
    const police = b.policeSide;
    if (police === null) return;
    const cops = [...b.sides].filter(([s, sd]) => sd === police && this.pilotOf(s)?.role === 'police').map(([s]) => s);
    for (const [s, side] of [...b.sides]) {
      if (side === police) continue;
      if (s === g.ship) {
        g.missions.addNotice('POLICE: CEASE FIRE', false, 4);
        continue;
      }
      const q = this.pilotOf(s);
      if (!q || !this.inPlay(s)) continue;
      if (q.role === 'bystander' && q.mode === 'attack' && Math.random() < t().policeBackDown) {
        // (Out of the fight; those that were on it go on to anyone else in it, or let it be.)
        this.endTrouble(q);
        for (const r of this.list) {
          if (r === q || r.role === 'pirate' || r.threat !== s || r.mode !== 'attack') continue;
          const next = this.nearestEnemy(r);
          if (next) {
            r.threat = next;
            r.threatAt = g.time;
          } else this.endTrouble(r);
        }
      } else if (q.role === 'pirate' && (q.mode === 'attack' || q.mode === 'prowl') && Math.random() < t().policeFlee) {
        const cop = cops.sort((a, c) => len(g.space.delta(s.pos, a.pos)) - len(g.space.delta(s.pos, c.pos)))[0];
        if (cop) {
          q.threat = cop;
          q.threatAt = g.time;
          for (const r of this.list) if (r.role === 'police' && cops.includes(r.ship)) {
            r.threat = s;
            r.threatAt = g.time;
          }
        }
        this.startEscape(q);
      }
    }
  }

  /** Police never target police. */
  private bothPolice(p: Pilot, s: Ship): boolean {
    return p.role === 'police' && this.pilotOf(s)?.role === 'police';
  }

  /** Another enemy in its battle (not `not`), within following range. */
  private otherEnemy(p: Pilot, not: Ship): Ship | null {
    const b = this.battleOf(p.ship);
    if (!b) return null;
    const mine = b.sides.get(p.ship);
    let best: Ship | null = null;
    let bestD = t().followMax;
    for (const [s, side] of b.sides) {
      if (s === not || side === mine || !this.inPlay(s) || this.bothPolice(p, s) || this.holdsFire(p, s)) continue;
      const d = len(this.game.space.delta(p.ship.pos, s.pos));
      if (d < bestD) [best, bestD] = [s, d];
    }
    return best;
  }

  /** Is it being shot at right now (fired on in the last moment, by a ship still flying)? */
  private underFire(p: Pilot): boolean {
    const g = this.game;
    return p.firedOn.some((f) => g.time - f.at < t().underFireFor && f.by.alive);
  }

  /**
   * How far `s` has split off from its group in its battle, 0..1: 0 within strayFrom of the nearest ship on its side
   * (or with nobody on its side at all: it never had a group), 1 at strayFull or more.
   */
  private straggler(s: Ship): number {
    const b = this.battleOf(s);
    if (!b) return 0;
    const side = b.sides.get(s);
    let nearest = Infinity;
    for (const [o, os] of b.sides) {
      if (o === s || os !== side || !this.inPlay(o)) continue;
      nearest = Math.min(nearest, len(this.game.space.delta(s.pos, o.pos)));
    }
    if (nearest === Infinity) return 0;
    return clamp((nearest - t().strayFrom) / Math.max(1, t().strayFull - t().strayFrom), 0, 1);
  }

  /** The nearest ship on another side of its battle, if any. */
  private nearestEnemy(p: Pilot): Ship | null {
    const b = this.battleOf(p.ship);
    if (!b) return null;
    const mine = b.sides.get(p.ship);
    const enemies: { s: Ship; d: number }[] = [];
    for (const [s, side] of b.sides) {
      if (side === mine || !this.inPlay(s) || this.bothPolice(p, s) || this.holdsFire(p, s)) continue;
      enemies.push({ s, d: len(this.game.space.delta(p.ship.pos, s.pos)) });
    }
    if (!enemies.length) return null;
    if (p.role === 'bystander') {
      // Bystanders: any of the nearer ones, at random.
      const nearest = Math.min(...enemies.map((e) => e.d));
      const near = enemies.filter((e) => e.d <= nearest * 1.6 + 300);
      return near[Math.floor(Math.random() * near.length)].s;
    }
    // Police and pirates gang up: each of their side already on a ship makes it that much "nearer". Pirates (not under
    // fire themselves) also go for a ship that's split off from its group: the further from its nearest friend, the nearer.
    const on = (s: Ship) => this.list.filter((q) => q !== p && q.role === p.role && q.mode === 'attack' && q.threat === s && b.sides.get(q.ship) === mine).length;
    const hunt = p.role === 'pirate' && !this.underFire(p);
    let best: Ship | null = null;
    let bestScore = Infinity;
    for (const e of enemies) {
      const score = e.d - on(e.s) * t().gangPull - (hunt ? this.straggler(e.s) * t().strayPull : 0);
      if (score < bestScore) [best, bestScore] = [e.s, score];
    }
    return best;
  }

  /**
   * A few times a second: ships that are out of it leave their battles (destroyed, docked, fled and back to work,
   * or you, having docked or let it be a while); a battle with one side left is over (and forgotten). Pilots near
   * one decide whether to join, once each: police always (usually against the aggressor, sometimes against
   * everyone), pirates and invaders with the aggressor, bystanders sometimes (brave ones more often), mostly with
   * the defender. How near: within a screen for the timid, up to further for the brave.
   */
  private updateBattles(): void {
    const g = this.game;
    this.hits = this.hits.filter((h) => g.time - h.at < t().hitMemory);
    const attacking = (s: Ship) => this.list.some((q) => q.mode === 'attack' && q.threat === s && q.ship.alive);
    for (const b of this.battles) {
      for (const s of [...b.sides.keys()]) {
        if (!this.inPlay(s)) b.sides.delete(s);
        else if (s === g.ship) {
          if (g.time - b.youHitAt > t().battleCalm && !attacking(s)) b.sides.delete(s);
        } else {
          const p = this.pilotOf(s)!;
          if (p.mode !== 'attack' && p.mode !== 'escape' && p.mode !== 'evade' && !p.reacting && !attacking(s)) b.sides.delete(s);
        }
      }
    }
    this.battles = this.battles.filter((b) => new Set(b.sides.values()).size >= 2);
    for (const b of this.battles) if (b.heedAt >= 0 && g.time >= b.heedAt) this.heed(b);
    // A side that's just lost a ship: its pirates may scatter.
    for (const b of this.battles) {
      const now = new Map<number, number>();
      for (const side of b.sides.values()) now.set(side, (now.get(side) ?? 0) + 1);
      for (const [side, n] of now) {
        if (n >= (b.counts.get(side) ?? 0)) continue;
        for (const [s, sd] of b.sides) {
          const q = sd === side ? this.pilotOf(s) : null;
          if (q?.role === 'pirate' && q.mode === 'attack' && Math.random() < t().pirateRout * (1.5 - q.temperament) * this.nerve(q)) this.startEscape(q);
        }
      }
      b.counts = now;
    }
    const screen = tuning.camera.viewHeight * (16 / 9);
    for (const p of this.list) {
      if (!p.flying || !['travel', 'mining', 'prospect', 'waiting', 'patrol', 'prowl'].includes(p.mode) || p.reacting) continue;
      if (!p.gun || !p.ship.hardpointAlive[p.gunHp] || this.battleOf(p.ship)) continue;
      const reach = screen * (t().joinNear + (t().joinFar - t().joinNear) * p.temperament);
      for (const b of this.battles) {
        if (b.considered.has(p)) continue;
        if (![...b.sides.keys()].some((s) => len(g.space.delta(p.ship.pos, s.pos)) < reach)) continue;
        // (Pirates side with pirates; a posse, and bystanders who join in, against them. A posse only fights pirates.)
        const ps = this.pirateSide(b);
        const against = ps === null ? null : ps === 0 ? 1 : 0;
        if (p.role === 'posse' && against === null) continue;
        b.considered.add(p);
        let side: number;
        // (The first of the police to join a fight warns everyone first.)
        if (p.role === 'police' && b.policeSide === null) this.warn(b, g.time);
        if (p.role === 'police') side = b.policeSide ??= this.policeChoice(b);
        else if (p.role === 'pirate' || p.role === 'invader') side = ps ?? 0;
        else if (p.role === 'posse') side = against!;
        else if (Math.random() < t().joinChance * (0.5 + p.temperament)) side = against ?? (Math.random() < t().joinDefender ? 1 : 0);
        else continue;
        this.remember(p);
        this.join(b, p.ship, side);
        const target = this.nearestEnemy(p);
        if (!target) {
          b.sides.delete(p.ship);
          continue;
        }
        p.rock = p.reflexRock = null;
        p.threat = target;
        p.threatAt = g.time;
        this.startAttack(p);
        break;
      }
    }
  }

  /** Pirates (and invaders): now and then, look for someone to attack within a screen (not inside a station's shield). */
  private hunt(p: Pilot, dt: number): void {
    const g = this.game;
    if (!['travel', 'mining', 'prospect', 'waiting', 'prowl'].includes(p.mode) || p.insideShield || Math.random() > dt) return;
    if (!p.gun || !p.ship.hardpointAlive[p.gunHp]) return;
    const reach = tuning.camera.viewHeight * (16 / 9);
    const prey = [...(g.ship.alive && !g.docked && !g.escape && !g.insideShield ? [g.ship] : []), ...this.list.filter((q) => q.flying && q.role !== p.role && !q.insideShield && !this.holdsFire(p, q.ship)).map((q) => q.ship)];
    const near = prey.map((s) => ({ s, d: len(g.space.delta(p.ship.pos, s.pos)) })).filter((x) => x.d < reach);
    // The nearest; the police only if there's nobody else.
    const police = (s: Ship) => this.pilotOf(s)?.role === 'police';
    near.sort((a, b) => Number(police(a.s)) - Number(police(b.s)) || a.d - b.d);
    const best = near[0]?.s;
    if (!best) return;
    this.remember(p);
    p.rock = p.reflexRock = null;
    p.threat = best;
    p.threatAt = g.time;
    this.engage(p.ship, best);
    this.startAttack(p);
  }

  /** Police on patrol: round their station, outside its shield. */
  private patrol(p: Pilot): Cmd {
    const g = this.game;
    // Its side in a battle (someone's gone for it, or for another police ship): straight in, no waiting to be hit.
    const foe = p.gun && p.ship.hardpointAlive[p.gunHp] ? (this.attackingColleague(p) ?? this.nearestEnemy(p)) : null;
    if (foe) {
      p.threat = foe;
      p.threatAt = g.time;
      this.startAttack(p);
      return zeroCmd();
    }
    // In formation: on its leader (facing the way it's going, once in place).
    const L = p.formLeader;
    if (L) {
      const want = this.formationWant(p, L);
      const inPlace = len(g.space.delta(p.ship.pos, this.slotPos(p, L))) < 80;
      return this.aimFly(p, want, inPlace ? this.formHeading(L) : null);
    }
    const st = p.home ?? p.station;
    const d = g.space.delta(st.pos, p.ship.pos);
    const goal = add(st.pos, fromAngle(Math.atan2(d.y, d.x) + 0.6, st.shieldRadius + t().patrolGap));
    return this.steer(p, goal, t().cruise * 0.5 * p.pace, null, st);
  }

  /**
   * Prowling (a bounty's pirates; a posse once it's out there): to the middle of the area, then round it, a gang in
   * formation on its leader. (Pirates look for someone to attack meanwhile: hunt.)
   */
  private prowl(p: Pilot): Cmd {
    const g = this.game;
    const L = p.formLeader;
    if (L) {
      const want = this.formationWant(p, L);
      const inPlace = len(g.space.delta(p.ship.pos, this.slotPos(p, L))) < 80;
      return this.aimFly(p, want, inPlace ? this.formHeading(L) : null);
    }
    const lair = p.lair ?? p.ship.pos;
    const d = g.space.delta(lair, p.ship.pos);
    const r = tuning.missions.bountyArea * 0.5;
    if (len(d) > r * 2.5) {
      if (p.role === 'posse' && p.jobId !== null) return this.steer(p, lair, 0, null, null, this.posseSpeed(p, lair));
      return this.steer(p, lair, t().cruise * 0.6 * p.pace, null, null);
    }
    const goal = add(lair, fromAngle(Math.atan2(d.y, d.x) + 0.5, r));
    return this.steer(p, goal, t().cruise * 0.4 * p.pace, null, null);
  }

  /**
   * A posse on its way to the area keeps pace with you (PROPOSED): it holds a place posseLead wu nearer the area than
   * you are, going as fast as you're closing on it, plus a bit to make up any gap. You going ahead, it speeds up
   * (to posseFast × its cruise at most); you not getting any closer, it eases off and waits for you.
   */
  private posseSpeed(p: Pilot, lair: V): number {
    const g = this.game;
    if (!g.ship.alive || g.docked) return 0;
    const toLair = g.space.delta(g.ship.pos, lair);
    const yourDist = len(toLair);
    const closing = yourDist > 1 ? dot(g.ship.vel, scale(toLair, 1 / yourDist)) : 0;
    const behind = len(g.space.delta(p.ship.pos, lair)) - (yourDist - t().posseLead);
    return clamp(closing + behind * t().posseCatchUp, 0, t().cruise * t().posseFast * p.pace);
  }

  /** A posse waiting for you outside the shield: once you're out of it, off to the area. */
  private muster(p: Pilot): Cmd {
    const g = this.game;
    if (!g.docked && !g.insideShield && !g.autoDocking) this.setMode(p, 'prowl');
    const dir = p.station.portDir;
    return this.steer(p, p.waitAt, 0, Math.atan2(dir.y, dir.x), p.station);
  }

  /** A posse out there: after its job's pirates, once one's within a screen. */
  private posseHunt(p: Pilot): void {
    const g = this.game;
    if (p.mode !== 'prowl' || p.jobId === null || !p.gun || !p.ship.hardpointAlive[p.gunHp]) return;
    const reach = tuning.camera.viewHeight * (16 / 9);
    let best: Pilot | null = null;
    let bestD = reach;
    for (const q of this.targets(p.jobId)) {
      if (!q.flying) continue;
      const d = len(g.space.delta(p.ship.pos, q.ship.pos));
      if (d < bestD) [best, bestD] = [q, d];
    }
    if (!best) return;
    this.remember(p);
    p.threat = best.ship;
    p.threatAt = g.time;
    this.engage(p.ship, best.ship);
    this.startAttack(p);
  }

  // ---------- formations (police; a bounty's gang; a posse) ----------

  /**
   * Twice a second: police close together and not under fire form up on a leader (the one that's been about longest,
   * by id): a line abreast, a V, or a V the other way (picked at random when it forms). It's loose: a ship that's
   * fleeing, or too far from its leader, drops out; on patrol and when attacking, they try to keep it.
   */
  private formIn = 0;
  private updateFormations(): void {
    const g = this.game;
    this.formIn -= 0.25;
    if (this.formIn > 0) return;
    this.formIn = 0.5;
    // Who forms up with whom: police with police; a gang or a posse among themselves.
    const key = (p: Pilot) => (p.role === 'police' ? 'police' : p.group !== null && !p.dismissed ? `g${p.group}` : null);
    const police = this.list.filter((p) => key(p) && p.flying && (p.mode === 'patrol' || p.mode === 'attack' || p.mode === 'pause' || p.mode === 'prowl'));
    const dist = (a: Pilot, b: Pilot) => len(g.space.delta(a.ship.pos, b.ship.pos));
    // Out of it: gone, fleeing, too far, or its leader's following someone else now.
    for (const p of this.list) {
      const L = p.formLeader;
      if (L && (!police.includes(p) || !police.includes(L) || L.formLeader || dist(p, L) > t().formBreak)) p.formLeader = null;
    }
    const quiet = (p: Pilot) => g.time - p.underFireAt > t().formQuiet;
    const leads = (p: Pilot) => police.some((q) => q.formLeader === p);
    for (const me of police) {
      let p = me;
      if (p.formLeader || leads(p) || !quiet(p)) continue;
      let lead: Pilot | null = null;
      let best = t().formReach;
      for (const q of police) {
        if (q === p || key(q) !== key(p)) continue;
        const L = q.formLeader ?? q;
        if (L === p || !quiet(L)) continue;
        const d = dist(p, q);
        if (d < best) [lead, best] = [L, d];
      }
      if (!lead) continue;
      // (Two on their own: the older one leads.)
      if (p.id < lead.id && !leads(lead)) [p, lead] = [lead, p];
      if (!leads(lead)) lead.formShape = (['line', 'v', 'vback'] as const)[Math.floor(Math.random() * 3)];
      p.formLeader = lead;
    }
    // Places: in order of id, alternating sides.
    for (const L of police) {
      if (L.formLeader) continue;
      police
        .filter((q) => q.formLeader === L)
        .sort((a, b) => a.id - b.id)
        .forEach((q, i) => (q.formSlot = i + 1));
    }
  }

  /**
   * The way a formation faces: the leader's nose when it's attacking, otherwise the way it's going; swinging round
   * no faster than formTurn °/s, so the places out on the wings don't whip about as the leader turns.
   */
  private formHeading(L: Pilot): number {
    const g = this.game;
    if (L.formDirAt !== g.time) {
      const v = L.ship.vel;
      const want = L.mode === 'attack' || len(v) < 40 ? L.ship.angle : Math.atan2(v.y, v.x);
      const dt = Math.min(0.5, g.time - L.formDirAt);
      const step = t().formTurn * DEG * dt;
      L.formDir = dt >= 0.5 ? want : L.formDir + clamp(wrapAngle(want - L.formDir), -step, step);
      L.formDirAt = g.time;
    }
    return L.formDir;
  }

  /** Where `p`'s place in `L`'s formation is. */
  private slotPos(p: Pilot, L: Pilot): V {
    const j = Math.ceil(p.formSlot / 2);
    const side = p.formSlot % 2 ? 1 : -1;
    const sp = t().formSpacing;
    const back = L.formShape === 'line' ? 0 : L.formShape === 'v' ? -0.8 * sp * j : 0.8 * sp * j;
    return add(L.ship.pos, rotate(vec(back, side * sp * j), this.formHeading(L)));
  }

  /** The velocity to hold its place: the leader's, plus closing on the place (faster the further off it is). */
  private formationWant(p: Pilot, L: Pilot): V {
    const to = this.game.space.delta(p.ship.pos, this.slotPos(p, L));
    const off = len(to);
    // (Closing no faster than it can stop in, with what it has to brake with: about its strafe.)
    const close = Math.min(t().cruise * p.pace * 1.3, Math.sqrt(2 * 60 * off), off * 2);
    return add(L.ship.vel, off > 1 ? scale(to, close / off) : vec());
  }

  private setMode(p: Pilot, mode: PilotMode): void {
    if (mode !== 'mining') p.clearing = null;
    p.mode = mode;
    p.since = this.game.time;
  }

  /** A free port at its station, the nearest to it (-1: none). */
  private freePort(p: Pilot): number {
    let best = -1;
    let bestD = Infinity;
    p.station.layout.ports.forEach((_, i) => {
      if (this.portBusy(p.station, i, p.ship)) return;
      const d = len(this.game.space.delta(p.ship.pos, this.outerPoint(p.station, i)));
      if (d < bestD) [best, bestD] = [i, d];
    });
    return best;
  }

  /** The station takes it in when it's in front of the port, slow, and pointing at it (as for you). */
  private captured(p: Pilot): boolean {
    const g = this.game;
    const s = p.ship;
    const st = p.station;
    if (!p.insideShield || this.portBusy(st, p.port, s)) return false;
    const mouth = st.portMouthOf(p.port);
    const from = g.space.delta(mouth, s.pos);
    const dist = len(from);
    const dir = this.portDir(st, p.port);
    const inFront = dist > 1e-6 && dot(from, dir) / dist > 0.5;
    const facing = dist > 1e-6 && -dot(from, fromAngle(s.angle)) / dist >= Math.cos(((tuning.station.captureArc / 2) * Math.PI) / 180);
    return dist < tuning.station.captureDist && inFront && facing && len(s.vel) < tuning.station.dockSpeed;
  }

  /** The station flies it in: the same as it does for you (Game.autopilot). */
  private stationFlies(p: Pilot, dt: number): void {
    const g = this.game;
    const s = p.ship;
    const st = p.station;
    const dir = this.portDir(st, p.port);
    let da = wrapAngle(Math.atan2(-dir.y, -dir.x) - s.angle);
    s.angVel = clamp(da * 4, -2.5, 2.5);
    const approach = add(st.portMouthOf(p.port), scale(dir, s.noseDist + (p.dockStage === 1 ? 70 : 0)));
    const d = g.space.delta(s.pos, approach);
    const dist = len(d);
    const speed = Math.min(p.dockStage === 1 ? 90 : 45, dist * 2.5);
    const wantV = dist > 1e-6 ? scale(d, speed / dist) : vec();
    s.vel = add(s.vel, scale(sub(wantV, s.vel), Math.min(1, dt * 6)));
    s.nozzleLevels.forEach((l, i) => (s.nozzleLevels[i] = l * (1 - Math.min(1, dt * 8))));
    s.pos = add(s.pos, scale(s.vel, dt));
    s.angle += s.angVel * dt;
    g.space.wrap(s.pos);
    p.dockTime += dt;
    da = wrapAngle(Math.atan2(-dir.y, -dir.x) - s.angle);
    if (p.dockStage === 1 && dist < 6 && Math.abs(da) < 0.06) p.dockStage = 2;
    else if ((p.dockStage === 2 && dist < 2.5) || p.dockTime > tuning.station.autoDockMax) {
      this.setMode(p, 'docked');
      p.timer = rand(t().dockMin, t().dockMax);
      s.nozzleLevels.fill(0);
      g.burst(st.portMouthOf(p.port), 30, 160, ['#e8b0ff', '#ffffff', '#c8d0e0'], 1.1, false);
    }
  }

  private holdInPort(p: Pilot): void {
    const s = p.ship;
    const dir = this.portDir(p.station, p.port);
    s.angle = Math.atan2(-dir.y, -dir.x);
    s.pos = add(p.station.portMouthOf(p.port), scale(dir, s.noseDist));
    this.game.space.wrap(s.pos);
    s.vel = vec();
    s.angVel = 0;
  }

  /** More than three ships close together: one of them (one that isn't docking or in trouble) picks another station. */
  private uncrowd(): void {
    const g = this.game;
    const flying = this.list.filter((p) => p.flying);
    for (const p of flying) {
      if (g.time < p.clusterCool || !['travel', 'waiting', 'mining', 'prospect'].includes(p.mode)) continue;
      const close = flying.filter((q) => q !== p && len(g.space.delta(p.ship.pos, q.ship.pos)) < t().clusterReach).length;
      if (close < 3) continue;
      p.clusterCool = g.time + 20;
      this.goTo(p, this.nextStation(p.station));
      return;
    }
  }

  /** Something (you, another ship) right in front of the port: wait before pushing out. */
  private mouthCrowded(p: Pilot): boolean {
    const g = this.game;
    const out = add(p.station.portMouthOf(p.port), scale(this.portDir(p.station, p.port), p.ship.length + 120));
    const ships = [...(g.ship.alive && !g.docked ? [g.ship] : []), ...this.flyingShips()];
    return ships.some((s) => s !== p.ship && len(g.space.delta(out, s.pos)) < s.radius + p.ship.radius + 60);
  }

  private undock(p: Pilot): void {
    this.setMode(p, 'leaving');
    p.timer = 0;
    p.insideShield = true;
    p.ship.vel = scale(this.portDir(p.station, p.port), tuning.station.undockSpeed);
  }

  private nextStation(from: Station): Station {
    const others = this.game.stations.filter((s) => s !== from);
    return others[Math.floor(Math.random() * others.length)] ?? from;
  }

  /** Look round for what to steer clear of: rocks, ships, loose cargo, the escape pod. */
  private sense(p: Pilot): void {
    const g = this.game;
    const s = p.ship;
    p.senseIn = 0.1 + Math.random() * 0.05;
    const reach = len(s.vel) * t().lookAhead + 500;
    const near = (b: Body) => b !== s && len(g.space.delta(s.pos, b.pos)) < reach + b.radius;
    p.near = [...this.rocksNear(s.pos, reach + 200).filter(near), ...this.flyingShips().filter(near), ...(g.ship.alive && !g.docked && near(g.ship) ? [g.ship] : []), ...g.cargo.items.filter(near)];
  }

  /**
   * Fly to `goal`, arriving at `arrive` speed: the velocity it wants (towards the goal, braking in time, slowing
   * for a station's shield, bent round anything in the way), and the controls to get there. `face`: which way to
   * point once there's little to correct. `shieldOf`: a station whose shield it mustn't hit at speed (and must
   * go round, not through). `cap`: a top speed for this leg (its cruise speed if not given; it may be above it).
   */
  private steer(p: Pilot, goal: V, arrive: number, face: number | null, shieldOf: Station | null, cap = Infinity): Cmd {
    const g = this.game;
    const s = p.ship;
    const aBrake = this.brakeAccel(s);
    const d = g.space.delta(s.pos, goal);
    const dist = len(d);
    let vmax = Math.min(cap === Infinity ? t().cruise * p.pace : cap, Math.sqrt(arrive * arrive + 2 * aBrake * Math.max(0, dist - 20)));
    // (Shields: it steers round them (plan), and goes in only to line up on a port, under `cap`.)
    const want = dist > 1 ? scale(d, vmax / dist) : vec();
    p.planIn -= 1 / 120;
    if (p.planIn <= 0 || len(sub(want, p.lastWant)) > 60) {
      p.planIn = 0.05;
      p.lastWant = want;
      p.planned = this.plan(p, want, shieldOf);
    }
    const dv = sub(p.planned, s.vel);
    return this.toward(s, dv, face);
  }

  /** How hard it can count on braking: flipping round and burning, with time to turn, and a margin, as people do. */
  private brakeAccel(s: Ship): number {
    return Math.max(20, (s.handling.thrustForward / s.mass) * s.channelPower('fwd') * 0.35);
  }

  /**
   * Steering round things: it tries velocities in a fan round the one it wants (turned up to 100° either way,
   * at full, two-thirds and a third of the speed, or stopped), and takes the one that keeps it clear of
   * everything longest for the least change. "Clear" is checked for the next few seconds against rocks, ships
   * and cargo (moving), stations' shields and the gravity wells (the destination's shield only until it's
   * lined up in front of the port). Worked out a few times a second; in between it keeps to the plan.
   */
  private plan(p: Pilot, want: V, dest: Station | null): V {
    const g = this.game;
    const s = p.ship;
    const horizon = t().lookAhead;
    const obstacles: { rel: V; vel: V; R: number }[] = [];
    // (Others in its formation: it gives them only a little room, or it couldn't hold its place.)
    const crew = p.formLeader ?? p;
    for (const b of p.near) {
      const q = b instanceof Ship ? this.pilotOf(b) : null;
      const mate = q && q !== p && (q === crew || q.formLeader === crew);
      obstacles.push({ rel: g.space.delta(s.pos, b.pos), vel: b.vel, R: s.radius + b.radius + (mate ? 15 : t().margin) });
    }
    for (const st of g.stations) {
      if (p.insideShield && st === p.station) continue;
      if (st === dest && p.mode !== 'travel' && p.mode !== 'waiting') continue;
      obstacles.push({ rel: g.space.delta(s.pos, st.pos), vel: vec(), R: st.shieldRadius + s.radius + 40 });
    }
    for (const a of g.anomalies.items) {
      if (a.kind === 'blackhole' || a.kind === 'antigrav') obstacles.push({ rel: g.space.delta(s.pos, a.pos), vel: vec(), R: t().wellBerth });
    }
    // Time until velocity `v` would bring it within reach of something (horizon if never; 0 if it's already
    // inside something's reach and not moving out of it).
    // How far ahead matters depends on the speed: at a crawl it can stop or turn in time, so only what's close counts.
    const aBrake = this.brakeAccel(s);
    const clearFor = (v: V): number => {
      let tMin = Math.min(horizon, len(v) / aBrake + 0.8);
      for (const o of obstacles) {
        const w = sub(v, o.vel);
        const rr = dot(o.rel, o.rel);
        const R2 = o.R * o.R;
        const rw = dot(o.rel, w);
        if (rr < R2) {
          if (rw > 0) return 0; // inside its reach and closing
          continue;
        }
        const ww = dot(w, w);
        if (ww < 1e-6 || rw <= 0) continue;
        const disc = rw * rw - ww * (rr - R2);
        if (disc < 0) continue;
        const tc = (rw - Math.sqrt(disc)) / ww;
        if (tc < tMin) tMin = tc;
      }
      return tMin;
    };
    const speed = len(want);
    if (speed < 1) return want;
    const full = (v: V) => Math.min(horizon, len(v) / aBrake + 0.8);
    if (clearFor(want) >= full(want)) return want;
    const base = Math.atan2(want.y, want.x);
    let best = vec();
    let bestCost = Infinity;
    for (const k of [1, 0.66, 0.33, 0.15]) {
      for (let i = -10; i <= 10; i++) {
        const v = fromAngle(base + (i * 10 * Math.PI) / 180, speed * k);
        // Clear for as long as it needs to be matters most; then going the way it wants; then keeping its speed.
        const short = full(v) - clearFor(v);
        const cost = short * 4 + Math.abs(i) * 0.06 + (1 - k) * 0.5 + len(sub(v, s.vel)) / 2000;
        if (cost < bestCost) [best, bestCost] = [v, cost];
      }
    }
    // Stopping (relative to nothing) is the last resort.
    if ((full(vec()) - clearFor(vec())) * 4 + 1.2 < bestCost) best = vec();
    return best;
  }

  /**
   * The controls for a change in velocity `dv`: a big change, turn the nose along it and burn; anything left,
   * the reverse and side jets (without turning). `face`: which way to point when there's little to do.
   */
  private toward(s: Ship, dv: V, face: number | null): Cmd {
    const big = len(dv) > 45;
    const want = big ? Math.atan2(dv.y, dv.x) : face ?? (len(s.vel) > 40 ? Math.atan2(s.vel.y, s.vel.x) : s.angle);
    const cmd = this.turnOnly(s, want);
    const local = rotate(dv, -s.angle);
    const err = Math.abs(wrapAngle(want - s.angle));
    if (local.x > 6 && (err < 0.5 || !big)) cmd.fwd = clamp(local.x / 40, 0, 1);
    if (local.x < -6) cmd.rev = clamp(-local.x / 40, 0, 1);
    if (Math.abs(local.y) > 6) cmd.strafe = clamp(local.y / 40, -1, 1);
    return cmd;
  }

  /** Turn to `angle`: as fast as it can, and slowing the turn in time to stop there. */
  private turnOnly(s: Ship, angle: number): Cmd {
    const cmd = zeroCmd();
    const err = wrapAngle(angle - s.angle);
    const alpha = Math.max(0.1, ((s.handling.turnTorque / s.inertia) * (s.channelPower('rotR') + s.channelPower('rotL'))) / 2);
    const wantW = Math.sign(err) * Math.min(3, Math.sqrt(2 * alpha * Math.abs(err)) * 0.8);
    cmd.rot = clamp((wantW - s.angVel) / (alpha * 0.08), -1, 1);
    if (Math.abs(cmd.rot) < 0.15) cmd.rot = 0;
    return cmd;
  }

  /** Through a station's shield only slowly, as for you; faster, it bounces off (and takes the jolt). */
  private shieldPass(p: Pilot): void {
    const g = this.game;
    const s = p.ship;
    const st = g.nearestStation(s.pos);
    const R = st.shieldRadius;
    const d = g.space.delta(st.pos, s.pos);
    const dist = len(d);
    const r = s.radius * 0.8;
    if (dist < R - r) p.insideShield = true;
    else if (dist > R + r) p.insideShield = false;
    else if (!p.insideShield) {
      const n = scale(d, 1 / dist);
      const vn = dot(s.vel, n);
      if (vn < 0 && len(s.vel) > tuning.station.passSpeed) {
        const e = tuning.physics.restitution;
        s.vel = sub(s.vel, scale(n, (1 + e) * vn));
        s.pos = add(st.pos, scale(n, R + r));
        g.space.wrap(s.pos);
        const k = shieldK(-vn * s.mass);
        st.react(n, k);
        g.sound('shield.station', add(st.pos, scale(n, R)), k);
        const at = add(st.pos, scale(n, R));
        this.damage(p, Math.max(0, (1 + e) * -vn - tuning.shield.threshold) * tuning.shield.damageScale, rotate(sub(at, s.pos), -s.angle), true, null);
      } else if (vn < 0) p.insideShield = true;
    }
  }

  /** In contact with `other` this step (a station's structure: it may be wedged in a crevice). */
  touch(ship: Ship, other: Body): void {
    const p = this.pilotOf(ship);
    if (!p) return;
    p.touchingNow.add(other);
    if (other.mass >= 1e8) p.wedgedNow = true;
  }

  /**
   * A collision: `other` hit it with jolt `jolt` at `local` (ship frame). You, or anything you set moving, count
   * as you; another ship counts as that ship. A rock that hits it: it turns and shoots it, unless there are lots
   * of rocks about (then it's busy steering clear).
   */
  impact(ship: Ship, other: Body, jolt: number, local: V): void {
    const g = this.game;
    const p = this.pilotOf(ship);
    if (!p) return;
    const dmg = Math.max(0, jolt - tuning.shield.threshold) * tuning.shield.damageScale;
    const by = g.byPlayer(other) ? g.ship : other instanceof Ship ? other : null;
    this.damage(p, dmg, local, !p.touching.has(other), by);
    if (dmg > 0 && isRock(other) && p.gun && ['travel', 'mining', 'prospect', 'waiting'].includes(p.mode)) {
      const crowd = this.rocksNear(p.ship.pos, t().crowdReach).filter((a) => len(g.space.delta(p.ship.pos, a.pos)) < t().crowdReach).length;
      if (crowd <= t().crowdRocks) {
        p.reflexRock = other;
        p.reflexUntil = g.time + 6;
      }
    }
  }

  /**
   * Damage, by the same rules as yours (DESIGN §5.10): the shield takes it first, then the hull; a new hit
   * with the shield out destroys the part nearest it; a short cooldown after each hit. `by`: the ship that did
   * it (you: it costs reputation for the damage done), if any; it may react (§7.7).
   */
  damage(p: Pilot, dmg: number, local: V, newHit: boolean, by: Ship | null): void {
    const g = this.game;
    const s = p.ship;
    if (dmg > 0 && by && by !== s) this.hit(by, s);
    if (dmg > 0 && by) this.incident(p, by, 1);
    if (dmg <= 0 || s.damageCooldown > 0 || !s.alive) return;
    const byPlayer = by === g.ship;
    if (byPlayer) g.achievements.hitShip(p);
    s.damageCooldown = tuning.shield.hitCooldown;
    const shieldWasOut = s.shield <= 0;
    const absorbed = Math.min(s.shield, dmg);
    s.shield -= absorbed;
    if (absorbed > 0) stormOn(s, clamp(Math.pow(dmg / 20, 0.6), 0.3, 3));
    const toHull = Math.min(s.hull, dmg - absorbed);
    s.hull -= toHull;
    p.dmgAll += absorbed + toHull;
    if (byPlayer) p.dmgYou += absorbed + toHull;
    if (shieldWasOut && newHit && s.hull > 0) this.destroyPartNear(p, local);
    // A bystander whose shield's just gone: most likely, it gets out of there.
    if (!shieldWasOut && s.shield <= 0 && s.hull > 0 && p.role === 'bystander' && p.flying && by && p.mode !== 'escape' && !this.heldBack(p, by) && Math.random() < t().shieldGoneFlee) {
      p.threat = by;
      p.threatAt = g.time;
      p.reacting = null;
      if (p.mode !== 'attack' && p.mode !== 'evade' && p.mode !== 'defensive') this.remember(p);
      // (Only a fight if they were shooting at it: a stray just sends it on its way.)
      if (by === g.ship || this.pilotOf(by)?.threat === s) this.engage(by, s);
      this.startEscape(p);
    }
    s.sinceHit = 0;
    s.shieldFlash = 1;
    // (Pirates are fair game.)
    if (byPlayer && p.role !== 'pirate' && p.role !== 'invader') g.rep.lose(((absorbed + toHull) * t().repPerShip) / (s.shieldMax + s.hullMax));
    if (s.hull <= 0) this.destroy(p, byPlayer);
  }

  private destroyPartNear(p: Pilot, local: V): void {
    const g = this.game;
    const s = p.ship;
    let best = -1;
    let bestD = Infinity;
    let hp = false;
    s.nozzles.forEach((n, i) => {
      const d = len(sub(n.at, local));
      if (s.engineAlive[i] && d < bestD) [best, bestD, hp] = [i, d, false];
    });
    s.hardpoints.forEach((h, i) => {
      const d = len(sub(h, local));
      if (s.hardpointAlive[i] && d < bestD) [best, bestD, hp] = [i, d, true];
    });
    if (best < 0) return;
    if (hp) s.hardpointAlive[best] = false;
    else {
      s.engineAlive[best] = false;
      s.nozzleLevels[best] = 0;
    }
    const at = add(s.pos, rotate(hp ? s.hardpoints[best] : s.nozzles[best].at, s.angle));
    g.space.wrap(at);
    g.burst(at, 30, 260, ['#ffffff', '#c8d0e0'], 1.3, false);
    g.burst(at, 20, 200, ['#ff9a2e'], 2, true);
  }

  /** Destroyed: it goes up like yours, and leaves nothing behind. `byYou`: you fired the killing shot (or rammed it). */
  private destroy(p: Pilot, byYou: boolean): void {
    const s = p.ship;
    s.alive = false;
    this.game.missions.shipDown(p, byYou);
    this.game.shipExplosion(s, 1, p.role === 'police' ? '#2a70ff' : '#c8d0e0');
    this.game.sound('boom.ship', s.pos, Math.cbrt(s.mass / 7));
    // A replacement turns up a short while later, out of sight (police: see control).
    const r = rand(t().respawnMin, t().respawnMax);
    if (p.role === 'bystander') this.spawnIn = this.spawnIn > 0 ? Math.min(this.spawnIn, r) : r;
  }

  /** On the radar (within the fog of war) and drawn: the ships in flight or at a port. */
  visible(): Pilot[] {
    return this.list.filter((p) => p.ship.alive);
  }
}
