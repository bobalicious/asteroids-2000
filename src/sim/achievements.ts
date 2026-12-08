// Achievements (DESIGN §9.3): unlocked once, for good (kept in the browser, across games), like Steam's.
// The counts they need (rocks destroyed, jobs done, stations visited...) are for one game only: they start
// again with each new game.
// Each unlock is queued in `unlocked` for the pop-up (ui/achievementToast.ts) to show.
// When the game moves to Steam: unlock() becomes a call to Steam's achievements.

import { type V, dot, len, rotate, scale, sub } from '../core/vec';
import { ACHIEVEMENTS, ACHIEVEMENT_IDS, type AchievementId } from '../data/achievements';
import type { ScanKind } from '../data/anomalies';
import { CARGO } from '../data/cargo';
import type { Game } from './game';
import type { Job } from './missions';
import { tuning } from './tuning';

const STORAGE_KEY = 'asteroids-2000.achievements';

interface Saved {
  have: AchievementId[];
}

/** The four kinds of job the board shows (DELIVERY, HEAVY HAUL, CAPTURE, SCAN). */
const boardType = (job: Job) => (job.kind === 'deliver' && CARGO[job.cargo].towed ? 'heavy' : job.kind);
const BOARD_TYPES = 4;
const DIAMOND = 2;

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

  constructor(private game: Game) {
    this.load();
  }

  unlock(id: AchievementId): void {
    if (this.have.has(id) || !ACHIEVEMENTS[id]) return;
    this.have.add(id);
    this.unlocked.push(id);
    this.save();
  }

  /** A new game: every count starts again (what you've unlocked stays). */
  newGame(): void {
    this.rocks = 0;
    this.visitedIds.clear();
    this.alive = 0;
    this.minerals = 0;
    this.jobs = this.captures = this.scans = this.jobStreak = 0;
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

    this.trackStrain();
    if (flying && !g.autoDocking && len(ship.vel) >= t().needleSpeed) this.checkNeedle();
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
   * Thread the Needle: the ship between two rocks (on the line between them, inside the gap), clear of both
   * but with less than its own width to spare on each side.
   */
  private checkNeedle(): void {
    const g = this.game;
    const ship = g.ship;
    const pts = ship.collider.map((p) => rotate(p, ship.angle));
    const ys = ship.collider.map((p) => p.y);
    const width = Math.max(...ys) - Math.min(...ys);
    const near = g.asteroids
      .map((a) => ({ a, d: g.space.delta(ship.pos, a.pos) }))
      .filter(({ a, d }) => len(d) < ship.radius + a.radius + width + 40);
    for (let i = 0; i < near.length; i++) {
      for (let j = i + 1; j < near.length; j++) {
        const A = near[i];
        const B = near[j];
        const ab = sub(B.d, A.d);
        const L = len(ab);
        if (L < 1e-6) continue;
        const u = scale(ab, 1 / L);
        const rel: V = scale(A.d, -1); // the ship, from rock A's centre
        const along = dot(rel, u);
        const off = Math.abs(rel.x * u.y - rel.y * u.x);
        if (off > width / 2) continue; // not on the line between them
        const ext = pts.map((p) => dot(p, u));
        const clearA = along + Math.min(...ext) - A.a.radius;
        const clearB = L - B.a.radius - (along + Math.max(...ext));
        if (clearA > 0 && clearB > 0 && clearA < width && clearB < width) {
          this.unlock('threadNeedle');
          return;
        }
      }
    }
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
    this.boardSeen = this.tookJob = false;
    if (this.visitedIds.has(stationId)) return;
    this.visitedIds.add(stationId);
    if (this.game.stations.every((s) => this.visitedIds.has(s.id))) this.unlock('rollingStone');
  }

  /** The Job Centre opened while docked (counted only when a job could be taken: none held). */
  boardLooked(): void {
    if (!this.game.missions.active) this.boardSeen = true;
  }

  jobTaken(): void {
    this.tookJob = true;
    this.boardsLeft = 0;
  }

  undocked(): void {
    if (this.boardSeen && !this.tookJob && ++this.boardsLeft >= 5) this.unlock('understudy');
    this.boardSeen = this.tookJob = false;
    this.dockStrain = 0;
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
      if (timed && left > timed.limit / 2) this.unlock('speedDemon');
      if (CARGO[job.cargo].mass >= 2 * g.ship.mass) this.unlock('biggerBoat');
      if (volatile && this.strainJob === job.id) {
        if (this.peakStrain < t().redStrain) this.unlock('safeHands');
        if (this.dockStrain >= t().sparkStrain) this.unlock('trustMe');
      }
    }
    if (bonus) this.unlock('brucey');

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
    if (this.jobTypes.size >= BOARD_TYPES) this.unlock('jackOfAllTrades');
    if (g.stations.every((s) => this.deliveredTo.has(s.id))) this.unlock('santa');
  }

  /** A job failed (or was given up). */
  failed(): void {
    this.jobStreak = 0;
    this.unlock('yts');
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
