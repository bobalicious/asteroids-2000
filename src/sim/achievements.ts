// Achievements (DESIGN §9.3): unlocked once, for good (kept in the browser, across games), like Steam's.
// The counts they need (rocks destroyed, jobs done, stations visited...) are for one game only: they start
// again with each new game.
// Each unlock is queued in `unlocked` for the pop-up (ui/achievementToast.ts) to show.
// When the game moves to Steam: unlock() becomes a call to Steam's achievements.

import { type V, add, cross, dot, len, rotate, scale, sub } from '../core/vec';
import { insideConvex } from '../core/geom';
import { ACHIEVEMENTS, ACHIEVEMENT_IDS, type AchievementId } from '../data/achievements';
import type { ScanKind } from '../data/anomalies';
import { CARGO } from '../data/cargo';
import { JOB_REP } from '../data/reputation';
import { WEAPONS, type WeaponKind } from '../data/weapons';
import type { Cargo } from './cargo';
import type { Game } from './game';
import type { Job } from './missions';
import type { Pilot } from './pilots';
import type { Ship } from './ship';
import { tuning } from './tuning';

const STORAGE_KEY = 'asteroids-2000.achievements';

interface Saved {
  have: AchievementId[];
}

/** The four kinds of job the board shows (DELIVERY, HEAVY HAUL, CAPTURE, SCAN). */
const boardType = (job: Job) => (job.kind === 'deliver' && CARGO[job.cargo].towed ? 'heavy' : job.kind);
/**
 * Every type of job the board offers (Jack of all Trades): each kind of job (JOB_REP lists them all, so a new
 * kind is counted without touching this), with deliveries split into small and heavy.
 */
const BOARD_TYPES = new Set<string>([...Object.keys(JOB_REP), 'heavy']);
const DIAMOND = 2;
const DART = 1;
const GUNSHIP = 4;
/** Most Wanted: the top tier of bounty, a gang this big (the most the board offers, PROPOSED). */
const TOP_GANG = 5;
/** Every weapon (equipment, such as the tractor beam, isn't one). */
const WEAPON_KINDS = (Object.keys(WEAPONS) as WeaponKind[]).filter((k) => WEAPONS[k].weapon);

const t = () => tuning.achievements;

export class Achievements {
  have = new Set<AchievementId>();
  /** Just unlocked, waiting to be shown (the pop-up takes them). */
  unlocked: AchievementId[] = [];

  // ---- This game's counts (newGame clears them) ----
  /** Rocks destroyed. */
  rocks = 0;
  /** Station ids docked at. */
  visitedIds = new Set<number>();
  /** Seconds played. */
  alive = 0;
  /** Mineral fragments collected. */
  minerals = 0;
  /** Jobs completed: all, captures, scans; in a row without a failure; and how many have failed. */
  jobs = 0;
  captures = 0;
  scans = 0;
  jobStreak = 0;
  /** Jobs taken and failed this game (YTS: only the first job, failed before any's been completed or failed). */
  jobsTaken = 0;
  jobsFailed = 0;
  /** Board types completed, and the stations packages have been delivered to. */
  jobTypes = new Set<string>();
  deliveredTo = new Set<number>();
  /** Diamonds collected in a row, none lost in between. */
  diamonds = 0;
  /** Job boards looked at and left without taking a job, in a row. */
  boardsLeft = 0;
  /** This visit: looked at the Job Centre with no job held, and took a job. */
  private boardSeen = false;
  private tookJob = false;
  /** When the last rocks were destroyed (game time), for Demolition Man. */
  private rockTimes: number[] = [];
  /** How long the ship has been over Rocket Man's speed. */
  private fast = 0;
  /** The held job's volatile cargo: the most strain it's been under, and its strain when the station took over docking. */
  private strainJob = -1;
  private peakStrain = 0;
  private dockStrain = 0;
  private wasAutoDocking = false;
  /** Capture targets, and when the tractor beam or the grapple last let go of them (game time). */
  private flung = new Map<Cargo, number>();
  /** The held job, if a part of the ship was destroyed while you had it. */
  private woundedJob = -1;
  /** Moonwalker: the station you undocked from, while you haven't used forward thrust since (-1: no). */
  private moonFrom = -1;
  /** Thread the Needle: when the ship last touched anything, and a pass waiting to see it stays clear (game time). */
  private lastContact = -99;
  private needleAt = -1;
  /** Ships destroyed by you: police, pirates; posse jobs paid. */
  copKills = 0;
  pirateKills = 0;
  posseJobs = 0;
  /** Neighbourhood Watch: pirates you've hit while they were attacking a bystander (not on a job to destroy them), and that bystander. */
  private watch = new Map<Pilot, Ship>();

  constructor(private game: Game) {
    this.load();
  }

  unlock(id: AchievementId): void {
    if (this.have.has(id) || !ACHIEVEMENTS[id]) return;
    this.have.add(id);
    this.unlocked.push(id);
    this.game.sound('achievement');
    this.save();
  }

  /** A new game: every count starts again (what you've unlocked stays). */
  newGame(): void {
    this.rocks = 0;
    this.visitedIds.clear();
    this.alive = 0;
    this.minerals = 0;
    this.jobs = this.captures = this.scans = this.jobStreak = this.jobsTaken = this.jobsFailed = 0;
    this.jobTypes.clear();
    this.deliveredTo.clear();
    this.diamonds = 0;
    this.boardsLeft = 0;
    this.boardSeen = this.tookJob = false;
    this.rockTimes = [];
    this.fast = 0;
    this.strainJob = -1;
    this.peakStrain = this.dockStrain = 0;
    this.wasAutoDocking = false;
    this.flung.clear();
    this.woundedJob = this.moonFrom = -1;
    this.lastContact = -99;
    this.needleAt = -1;
    this.copKills = this.pirateKills = this.posseJobs = 0;
    this.watch.clear();
  }

  /** Each step (not after game over): time alive, speed, the volatile cargo, threading the needle. */
  tick(dt: number): void {
    const g = this.game;
    this.alive += dt;
    if (this.alive >= t().oldTimerMin * 60) this.unlock('oldTimer');

    const ship = g.ship;
    const flying = ship.alive && !g.docked;
    this.fast = flying && len(ship.vel) > t().rocketSpeed ? this.fast + dt : 0;
    if (this.fast >= t().rocketTime) this.unlock('rocketMan');

    if (g.credits >= t().bigDogCreds) this.unlock('bigDog');
    // Moonwalker: any forward thrust of your own (not the station's docking) spoils it; so does losing the ship.
    if (!ship.alive || (flying && !g.autoDocking && ship.cmd.fwd > 0)) this.moonFrom = -1;

    this.trackStrain();
    // (Not every step: it looks at every rock. 30 times a second still catches any pass at speed.)
    const quarter = Math.floor(g.time * 30) !== Math.floor((g.time - dt) * 30);
    if (quarter && !this.have.has('threadNeedle') && flying && !g.autoDocking && len(ship.vel) >= t().needleSpeed) this.checkNeedle();
    // A collision spoils it: nothing touched for a moment before the pass (checkNeedle), or for a moment after.
    if (g.shipTouching) {
      this.lastContact = g.time;
      this.needleAt = -1;
    }
    if (this.needleAt >= 0 && g.time - this.needleAt >= t().needleClear) {
      this.needleAt = -1;
      this.unlock('threadNeedle');
    }
  }

  /** The held job's volatile cargo (on the grapple or in the hold): its peak strain, and its strain as docking starts. */
  private trackStrain(): void {
    const g = this.game;
    const job = g.missions.active;
    const c = job && g.cargo.forJob(job.id);
    const h = job && g.cargo.hold?.jobId === job.id ? g.cargo.hold : null;
    const strain = c?.volatile ? c.strain : h?.volatile ? h.strain : null;
    if (!job || strain === null) {
      this.strainJob = -1;
      this.wasAutoDocking = g.autoDocking;
      return;
    }
    if (this.strainJob !== job.id) {
      this.strainJob = job.id;
      this.peakStrain = this.dockStrain = 0;
    }
    this.peakStrain = Math.max(this.peakStrain, strain);
    if (g.autoDocking && !this.wasAutoDocking) this.dockStrain = strain;
    this.wasAutoDocking = g.autoDocking;
  }

  /**
   * Thread the Needle: flying between two rocks (one each side of the way you're heading, both alongside you),
   * clear of both, with less than the ship's width to spare on each side. Gaps are measured between the
   * outlines (not the rocks' bounding circles, which reach well past their jagged edges).
   */
  private checkNeedle(): void {
    const g = this.game;
    const ship = g.ship;
    const ys = ship.collider.map((p) => p.y);
    const width = Math.max(...ys) - Math.min(...ys);
    const heading = scale(ship.vel, 1 / len(ship.vel));
    const shipPts = ship.collider.map((p) => rotate(p, ship.angle));
    let left = false;
    let right = false;
    for (const a of g.asteroids) {
      const d = g.space.delta(ship.pos, a.pos);
      if (len(d) > ship.radius + a.radius + width) continue;
      if (Math.abs(dot(d, heading)) > a.radius) continue; // not alongside
      const gap = polyGap(shipPts, a.collider.map((p) => add(d, rotate(p, a.angle))));
      if (gap <= 0 || gap >= width) continue;
      if (cross(heading, d) > 0) left = true;
      else right = true;
    }
    // (Pending from the last moment it's still between them: it must stay clear for a moment after it's through.)
    if (left && right && g.time - this.lastContact > t().needleClear) this.needleAt = g.time;
  }

  /** A rock destroyed. */
  rockDestroyed(): void {
    this.rocks++;
    if (this.rocks >= 100) this.unlock('rockMyWorld');
    const now = this.game.time;
    this.rockTimes.push(now);
    this.rockTimes = this.rockTimes.filter((x) => now - x <= t().demolitionTime);
    if (this.rockTimes.length >= t().demolitionRocks) this.unlock('demolition');
  }

  /** A mineral fragment collected. */
  fragmentCollected(type: number): void {
    this.minerals++;
    if (this.minerals >= 100) this.unlock('hiHo');
    if (type === DIAMOND && ++this.diamonds >= 5) this.unlock('myPrecious');
  }

  /** A fragment gone without being collected: faded away, swallowed, or `shot` to pieces. */
  fragmentLost(type: number, shot: boolean): void {
    if (type === DIAMOND) this.diamonds = 0;
    if (shot) this.unlock('easyCome');
  }

  /** Docked at a station (flown in, or waking up there after the escape pod). */
  visited(stationId: number): void {
    if (this.moonFrom >= 0 && this.moonFrom !== stationId) this.unlock('moonwalker');
    this.moonFrom = -1;
    this.boardSeen = this.tookJob = false;
    if (this.visitedIds.has(stationId)) return;
    this.visitedIds.add(stationId);
    if (this.game.stations.every((s) => this.visitedIds.has(s.id))) this.unlock('rollingStone');
  }

  /** The Job Centre opened while docked (counted only when a job could be taken: none held). */
  boardLooked(): void {
    if (!this.game.missions.active) this.boardSeen = true;
  }

  jobTaken(job: Job): void {
    if (job.kind === 'bounty') this.unlock('gunForHire');
    if (job.kind === 'posse') this.unlock('saddleUp');
    this.jobsTaken++;
    this.tookJob = true;
    this.boardsLeft = 0;
  }

  undocked(): void {
    if (this.boardSeen && !this.tookJob && ++this.boardsLeft >= 5) this.unlock('understudy');
    this.boardSeen = this.tookJob = false;
    this.dockStrain = 0;
    this.moonFrom = this.game.station.id;
  }

  /** Bought at the Armoury. */
  bought(kind: WeaponKind): void {
    if (!WEAPONS[kind].weapon) return;
    this.unlock('pimpMyRide');
    if (WEAPON_KINDS.every((k) => this.game.loadout.owned(k) > 0)) this.unlock('justWhatYouSee');
  }

  /** A part of the ship (an engine or a hardpoint) destroyed. */
  partLost(): void {
    const job = this.game.missions.active;
    if (job) this.woundedJob = job.id;
  }

  /** A capture target let go by the grapple, or pulled by the tractor beam. */
  cargoFlung(c: Cargo): void {
    if (this.game.missions.active?.id === c.jobId && this.game.missions.active.kind === 'capture') this.flung.set(c, this.game.time);
  }

  /** Cargo knocked to nothing. */
  cargoSmashed(c: Cargo): void {
    const at = this.flung.get(c);
    if (at !== undefined && this.game.time - at <= t().catapultTime) this.unlock('catapult');
    this.flung.delete(c);
  }

  /** The scanner finished a scan. */
  scanned(kind: ScanKind): void {
    if (kind === 'blackhole') this.unlock('abyss');
    if (kind === 'rift') this.unlock('adRift');
  }

  /** A black hole collapsed while the scanner was on it. */
  collapsedWhileScanning(): void {
    this.unlock('hereASecondAgo');
  }

  /** A job's final delivery (before it's cleared). `bonus`: it earned a bonus. */
  delivered(job: Job, bonus: boolean): void {
    const g = this.game;
    const timed = job.traits.find((x) => x.kind === 'timed');
    const volatile = job.traits.some((x) => x.kind === 'volatile');
    if (job.kind === 'capture' && job.cargo === 'astronaut' && timed) this.unlock('neeNaw');
    if (job.kind === 'capture' && job.cargo === 'comet') this.unlock('halley');
    if (job.kind === 'deliver') {
      const left = timed && !timed.expired ? timed.limit - (g.missions.clock - job.acceptedAt) : Infinity;
      if (left < 5) this.unlock('justInTime');
      if (timed && !timed.expired && left > timed.limit / 2) this.unlock('speedDemon');
      if (timed?.expired && timed.onExpire === 'late') this.unlock('lateNever');
      if (CARGO[job.cargo].mass >= 2 * g.ship.mass) this.unlock('biggerBoat');
      if (volatile && this.strainJob === job.id) {
        if (this.peakStrain < t().redStrain) this.unlock('safeHands');
        if (this.dockStrain >= t().sparkStrain) this.unlock('trustMe');
      }
    }
    if (bonus) this.unlock('brucey');
    if (this.woundedJob === job.id) this.unlock('fleshWound');
    if (job.kind === 'capture' && g.ship.hullDef.id === DART && g.loadout.items.every((it) => it.kind === 'tractor' || !g.loadout.fitted.includes(it.id))) {
      if (g.loadout.fitted.some((id) => id !== null && g.loadout.item(id)?.kind === 'tractor')) this.unlock('lightweight');
    }

    this.jobs++;
    if (job.kind === 'capture') this.captures++;
    if (job.kind === 'scan') this.scans++;
    this.jobStreak++;
    this.jobTypes.add(boardType(job));
    if (job.kind === 'deliver') this.deliveredTo.add(job.stops[job.stops.length - 1]);
    if (this.jobs >= 1) this.unlock('workExperience');
    if (this.jobs >= 50) this.unlock('seasonedPro');
    if (this.captures >= 10) this.unlock('fisher');
    if (this.scans >= 10) this.unlock('interested');
    if (this.jobStreak >= 5) this.unlock('reliableJoe');
    if ([...BOARD_TYPES].every((k) => this.jobTypes.has(k))) this.unlock('jackOfAllTrades');
    if (g.stations.every((s) => this.deliveredTo.has(s.id))) this.unlock('santa');
  }

  // ---------- ships (DESIGN §9.3) ----------

  /**
   * You hit `p` (another pilot's ship). Neighbourhood Watch: a pirate attacking a bystander, and you're not on a job
   * to destroy it: remembered, to see whether it's destroyed with the bystander still alive.
   */
  hitShip(p: Pilot): void {
    const g = this.game;
    if (p.role !== 'pirate' || p.mode !== 'attack' || !p.threat) return;
    if (g.pilots.pilotOf(p.threat)?.role !== 'bystander' || !p.threat.alive) return;
    const job = g.missions.active;
    if (job && p.jobId === job.id) return;
    this.watch.set(p, p.threat);
  }

  /** A ship's been destroyed (`byYou`: your killing shot). */
  shipDown(p: Pilot, byYou: boolean): void {
    const g = this.game;
    const saved = this.watch.get(p);
    if (saved) {
      this.watch.delete(p);
      if (saved.alive) this.unlock('neighbourhoodWatch');
    }
    if (!byYou) return;
    if (p.role === 'police' && ++this.copKills >= 5) this.unlock('copKilla');
    if (p.role === 'pirate') {
      this.pirateKills++;
      this.unlock('firstBlood');
      if (this.pirateKills >= 10) this.unlock('rambo');
    }
    if (g.ship.hullDef.id === DART && p.ship.hullDef.id >= GUNSHIP) this.unlock('davidGoliath');
  }

  /** A bounty's pirate: you fired the killing shot (its whole share). */
  fullBounty(): void {
    this.unlock('deadOrAlive');
  }

  /**
   * A pirate job's last pirate is gone. `paid`: you were paid for it (a bounty earned, a posse's pay); `allYours`:
   * you fired the killing shot on every one of them.
   */
  pirateJobOver(job: Job, paid: boolean, allYours: boolean): void {
    const n = job.wanted?.length ?? 0;
    if (allYours && n >= 5) this.unlock('oneManArmy');
    if (!paid) return;
    if (job.kind === 'bounty' && n >= TOP_GANG) this.unlock('mostWanted');
    if (job.kind === 'posse' && ++this.posseJobs >= 10) this.unlock('hiredMuscle');
  }

  /**
   * A job failed (or was given up). YTS: only the first job you take in a game, failed: once you've completed a job
   * (or failed one), it can't be had in that game. (The counts are in the save, so loading doesn't start them again.)
   */
  failed(): void {
    this.jobStreak = 0;
    this.jobsFailed++;
    if (this.jobsTaken === 1 && this.jobsFailed === 1 && this.jobs === 0) this.unlock('yts');
  }

  /** Fined (late on a job with a fine, or giving one up). */
  fined(): void {
    this.unlock('outMyPay');
  }

  /** An astronaut died (out of time, or knocked to nothing). */
  astronautLost(): void {
    this.unlock('deadJim');
  }

  /** Dev: forget every achievement and count. */
  devReset(): void {
    this.have.clear();
    this.unlocked = [];
    this.newGame();
    this.save();
  }

  private save(): void {
    const data: Saved = { have: [...this.have] };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // No storage (private browsing, tests): they last as long as the page.
    }
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Partial<Saved>;
      this.have = new Set((d.have ?? []).filter((id) => ACHIEVEMENT_IDS.includes(id)));
    } catch {
      // Unreadable: start again.
    }
  }
}

/** Distance between two convex outlines that don't overlap (0 if they touch or overlap). */
function polyGap(A: V[], B: V[]): number {
  if (A.some((p) => insideConvex(B, p)) || B.some((p) => insideConvex(A, p))) return 0;
  let best = Infinity;
  const edges = (P: V[], Q: V[]) => {
    for (const p of P) {
      for (let i = 0; i < Q.length; i++) best = Math.min(best, segDist(p, Q[i], Q[(i + 1) % Q.length]));
    }
  };
  edges(A, B);
  edges(B, A);
  return best;
}

function segDist(p: V, a: V, b: V): number {
  const ab = sub(b, a);
  const L2 = dot(ab, ab);
  const t = L2 > 1e-9 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2)) : 0;
  return len(sub(p, add(a, scale(ab, t))));
}
