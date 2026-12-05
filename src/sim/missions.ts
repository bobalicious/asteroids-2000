// Delivery jobs from the Job Centre (DESIGN §8.3).
//
// A job is a base, "carry this cargo from a station to its stops", plus traits: small rules bolted on.
// Today: package size (small only) and a time limit. Built so more slot in alongside:
//   - a new package size (e.g. large): add it to PACKAGES;
//   - a new trait (e.g. volatile): add its type to Trait, its rules to TRAITS, and a roll in rollTraits();
//   - multiple stops: `stops` is already a list, delivered in order (the board only makes one-stop jobs for now).
// You hold one job at a time.

import { len } from '../core/vec';
import type { Game } from './game';
import type { Station } from './station';
import { tuning } from './tuning';

// ---------- cargo ----------
export type PackageSize = 'small';

export const PACKAGES: Record<PackageSize, { name: string; payFactor: number }> = {
  small: { name: 'SMALL PACKAGE', payFactor: 1 },
};

// ---------- traits ----------
/** What happens when a timed job's counter runs out. */
export type Expiry = 'late' | 'fail' | 'fine';

export interface TimeLimit {
  kind: 'timed';
  /** Seconds allowed from accepting the job. */
  limit: number;
  onExpire: Expiry;
  /** The counter has run out (only matters for 'late': the job carries on). */
  expired: boolean;
}

/** Every trait a job can carry. Add new ones to this union. */
export type Trait = TimeLimit;

export interface Job {
  id: number;
  /** Station ids. */
  from: number;
  stops: number[];
  /** Index into stops of the next delivery. */
  next: number;
  cargo: PackageSize;
  traits: Trait[];
  /** Pay on delivery, as quoted on the board (traits may change what you actually get). */
  pay: number;
  /** Total distance of the route (wu). */
  distance: number;
  /** Job clock (Missions.clock) when it was accepted. */
  acceptedAt: number;
}

/** How a trait reads, pays and behaves. */
interface TraitRules<T extends Trait> {
  /** Board text, e.g. "WITHIN 1:05 · FAILS IF LATE". */
  describe(t: T, job: Job): string;
  /** Pay multiplier for the risk it adds. */
  payFactor(t: T): number;
  /** Flight / menu status, e.g. the countdown. */
  status?(t: T, job: Job, game: Game): { text: string; warn: boolean } | null;
  /** Before the player takes the job: return a reason they can't, or null. */
  canTake?(t: T, job: Job, game: Game): string | null;
  /** Every step while held. Return a message to end the job as failed. */
  update?(t: T, job: Job, game: Game): string | null;
  /** On final delivery: adjust the pay, with a note for the message. */
  settle?(t: T, job: Job, pay: number): { pay: number; note?: string };
  /** The player gives the job up. Return a note (e.g. a fine charged). */
  abandon?(t: T, job: Job, game: Game): string | null;
}

const m = () => tuning.missions;
const fine = (job: Job) => Math.round(job.pay * m().fine);
const timeLeft = (t: TimeLimit, job: Job, game: Game) => t.limit - (game.missions.clock - job.acceptedAt);

export const fmtTime = (s: number): string => {
  const a = Math.max(0, Math.ceil(s));
  return `${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
};

const TRAITS: { [K in Trait['kind']]: TraitRules<Extract<Trait, { kind: K }>> } = {
  timed: {
    describe: (t, job) =>
      `WITHIN ${fmtTime(t.limit)}  ·  ` +
      { late: `LATE PAYS ${Math.round(m().latePay * 100)}%`, fail: 'FAILS IF LATE', fine: `FAILS + ${fine(job)} CREDS FINE IF LATE` }[t.onExpire],
    canTake: (t, job, game) => (t.onExpire === 'fine' && game.credits < fine(job) ? `NEEDS ${fine(job)} CREDS TO COVER THE FINE` : null),
    payFactor: (t) => ({ late: m().riskLate, fail: m().riskFail, fine: m().riskFine })[t.onExpire],
    status: (t, job, game) => {
      const left = timeLeft(t, job, game);
      if (left > 0) return { text: fmtTime(left), warn: left < 15 };
      return { text: `LATE ${fmtTime(-left)}`, warn: true };
    },
    update: (t, job, game) => {
      if (t.expired || timeLeft(t, job, game) > 0) return null;
      t.expired = true;
      if (t.onExpire === 'late') return null;
      if (t.onExpire === 'fine') {
        game.credits = Math.max(0, game.credits - fine(job));
        return `OUT OF TIME: DELIVERY FAILED, FINED ${fine(job)} CREDS`;
      }
      return 'OUT OF TIME: DELIVERY FAILED';
    },
    settle: (t, _job, pay) => (t.expired && t.onExpire === 'late' ? { pay: Math.round(pay * m().latePay), note: 'LATE' } : { pay }),
    abandon: (t, job, game) => {
      if (t.onExpire !== 'fine' || t.expired) return null;
      game.credits = Math.max(0, game.credits - fine(job));
      return `FINED ${fine(job)} CREDS`;
    },
  },
};

/** The rules for a trait, whatever its kind. */
const rules = (t: Trait) => TRAITS[t.kind] as TraitRules<Trait>;

/** Traits for a new job on the board, given its route length (wu). */
function rollTraits(distance: number): Trait[] {
  const out: Trait[] = [];
  if (Math.random() < m().timedChance) {
    const kinds: Expiry[] = ['late', 'fail', 'fine'];
    out.push({ kind: 'timed', limit: Math.round(distance / m().timeSpeed + m().timeSlack), onExpire: kinds[Math.floor(Math.random() * kinds.length)], expired: false });
  }
  return out;
}

// ---------- the jobs you can take, and the one you hold ----------
export interface MissionNotice {
  text: string;
  good: boolean;
  life: number;
}

export class Missions {
  /** Each station's board, by station id. Refreshed every time you dock there (placeholder). */
  private boards = new Map<number, Job[]>();
  /** The job you're doing (one at a time). */
  active: Job | null = null;
  /** The last thing that happened to a job (delivered, failed...), shown in flight and at the station. */
  notice: MissionNotice | null = null;
  /** Seconds of play for job timers: stops at game over, so a held job's countdown freezes. */
  clock = 0;
  private nextId = 1;

  constructor(private game: Game) {}

  reset(): void {
    this.boards.clear();
    this.active = null;
    this.notice = null;
    this.clock = 0;
    this.nextId = 1;
  }

  private say(text: string, good: boolean): void {
    this.notice = { text, good, life: 4 };
  }

  board(station: Station): Job[] {
    if (!this.boards.has(station.id)) this.refreshBoard(station);
    return this.boards.get(station.id)!;
  }

  refreshBoard(station: Station): void {
    const others = this.game.stations.filter((s) => s !== station);
    const jobs: Job[] = [];
    for (let i = 0; i < m().boardSize && others.length; i++) {
      const to = others[Math.floor(Math.random() * others.length)];
      jobs.push(this.makeJob(station, [to]));
    }
    this.boards.set(station.id, jobs);
  }

  private makeJob(from: Station, stops: Station[]): Job {
    let distance = 0;
    let at = from;
    for (const s of stops) {
      distance += len(this.game.space.delta(at.pos, s.pos));
      at = s;
    }
    const cargo: PackageSize = 'small';
    const traits = rollTraits(distance);
    const base = m().payBase + (m().payPer1000 * distance) / 1000;
    const pay = Math.round(traits.reduce((p, t) => p * rules(t).payFactor(t), base * PACKAGES[cargo].payFactor));
    return { id: this.nextId++, from: from.id, stops: stops.map((s) => s.id), next: 0, cargo, traits, pay, distance, acceptedAt: 0 };
  }

  /** "SMALL PACKAGE → HALCYON" */
  title(job: Job): string {
    return `${PACKAGES[job.cargo].name} → ${job.stops.map((id) => this.game.stationById(id).name).join(' → ')}`;
  }

  /** Board text for the traits, e.g. "WITHIN 1:05 · FAILS IF LATE" (empty for a plain job). */
  terms(job: Job): string {
    return job.traits.map((t) => rules(t).describe(t, job)).join('  ·  ');
  }

  /** Live status of the held job (e.g. its countdown), or null. */
  status(job: Job): { text: string; warn: boolean } | null {
    for (const t of job.traits) {
      const s = rules(t).status?.(t, job, this.game);
      if (s) return s;
    }
    return null;
  }

  /** The station the held job goes to next. */
  destination(): Station | null {
    return this.active ? this.game.stationById(this.active.stops[this.active.next]) : null;
  }

  /** Why the player can't take this job right now (a trait's condition), or null if they can. */
  blocker(job: Job): string | null {
    for (const t of job.traits) {
      const why = rules(t).canTake?.(t, job, this.game);
      if (why) return why;
    }
    return null;
  }

  accept(station: Station, job: Job): boolean {
    if (this.active || this.blocker(job)) return false;
    const board = this.board(station);
    const i = board.indexOf(job);
    if (i < 0) return false;
    board.splice(i, 1);
    job.acceptedAt = this.clock;
    this.active = job;
    return true;
  }

  abandon(): string {
    const job = this.active;
    if (!job) return '';
    this.active = null;
    const notes = job.traits.map((t) => rules(t).abandon?.(t, job, this.game)).filter(Boolean);
    const text = ['JOB ABANDONED', ...notes].join(': ');
    this.say(text, false);
    return text;
  }

  /** Docked at `station`: deliver if it's the held job's next stop, then refresh this station's board. */
  onDock(station: Station): void {
    const job = this.active;
    if (job && job.stops[job.next] === station.id) {
      job.next++;
      if (job.next >= job.stops.length) {
        let pay = job.pay;
        const notes: string[] = [];
        for (const t of job.traits) {
          const r = rules(t).settle?.(t, job, pay);
          if (!r) continue;
          pay = r.pay;
          if (r.note) notes.push(r.note);
        }
        this.game.credits += pay;
        this.active = null;
        this.say(`DELIVERED${notes.length ? ` (${notes.join(', ')})` : ''}: +${pay} CREDS`, true);
      } else this.say(`DROPPED AT ${station.name}: NEXT ${this.game.stationById(job.stops[job.next]).name}`, true);
    }
    this.refreshBoard(station);
  }

  update(dt: number): void {
    if (this.notice && (this.notice.life -= dt) <= 0) this.notice = null;
    if (this.game.gameOver) return; // the clock stops: nothing expires after game over
    this.clock += dt;
    const job = this.active;
    if (!job) return;
    for (const t of job.traits) {
      const end = rules(t).update?.(t, job, this.game);
      if (end) {
        this.active = null;
        this.say(end, false);
        return;
      }
    }
  }
}
