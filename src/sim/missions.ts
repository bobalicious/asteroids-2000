// Jobs from the Job Centre (DESIGN §8.3).
//
// A job is a base plus traits: small rules bolted on.
//   Bases: 'deliver' carries cargo from a station to its stops; 'capture' goes out to an object in space,
//   grapples it with the tractor beam, and brings it to a station; 'scan' goes out to something strange
//   (sim/anomalies.ts), scans it with the scanner, and takes the data to a station.
//   Cargo (data/cargo.ts): a small package rides in the hold; heavy packages and captured objects hang off
//   the grapple (sim/cargo.ts). You dock with towed cargo still on the grapple to deliver it.
//   Traits: a time limit, and volatile. Add more by adding a type to Trait, rules to TRAITS, and a roll in rollTraits().
//   Multiple stops: `stops` is already a list, delivered in order (the board only makes one-stop jobs for now).
//   Pirate jobs (DESIGN §8.6): 'bounty' goes after a pirate or a gang in an area (`pickup`); 'posse' goes with
//   a posse after a gang. Nothing to carry and no station to go to (`stops` is empty): paid on the spot.
// You hold one job at a time.

import { type V, add, clamp, fromAngle, len } from '../core/vec';
import { CAPTURE_KINDS, CARGO, type CargoType, type TowKind } from '../data/cargo';
import { HULLS, type HullDef } from '../data/hulls';
import { SCAN_KINDS, SCANS, type ScanKind } from '../data/anomalies';
import { JOB_REP } from '../data/reputation';
import type { Cargo } from './cargo';
import type { Game } from './game';
import type { Pilot } from './pilots';
import type { Station } from './station';
import { tuning } from './tuning';

export type JobKind = 'deliver' | 'capture' | 'scan' | 'bounty' | 'posse';

/** A pirate a job's after: its ship and skill, its share of the bounty, and (once it's out there) its pilot. */
export interface Wanted {
  hull: HullDef;
  skill: number;
  share: number;
  pilot?: Pilot;
  /** Gone (destroyed, by anyone); and whether you fired the killing shot. */
  done: boolean;
  byYou?: boolean;
}

/** One of a posse. */
export interface Hand {
  hull: HullDef;
  skill: number;
}

const isPirateJob = (job: Job) => job.kind === 'bounty' || job.kind === 'posse';

// ---------- traits ----------
/**
 * What happens when a timed job's counter runs out. 'lost': a capture's object is gone before you grapple it.
 * Scan jobs: the clock is to finish the scan, and when it runs out the event is over (it ends, and so does the
 * job), so a scan is only ever 'fail' (nothing) or 'fine'.
 */
export type Expiry = 'late' | 'fail' | 'fine' | 'lost';

export interface TimeLimit {
  kind: 'timed';
  /** Seconds allowed from accepting the job (to deliver it; for a capture, to grapple its object; for a scan, to scan it). */
  limit: number;
  onExpire: Expiry;
  /** The counter has run out (only matters for 'late': the job carries on). */
  expired: boolean;
}

/** The cargo is volatile: it explodes if knocked to nothing or strained too hard by g-force. */
export interface Volatile {
  kind: 'volatile';
}

/** Every trait a job can carry. Add new ones to this union. */
export type Trait = TimeLimit | Volatile;

export interface Job {
  id: number;
  kind: JobKind;
  /** Station ids. */
  from: number;
  stops: number[];
  /** Index into stops of the next delivery. */
  next: number;
  cargo: CargoType;
  /** Capture: where the object waits. */
  pickup?: V;
  /** Capture: the object has been grappled (its time limit no longer applies). */
  grappled: boolean;
  /** Scan: what's to be scanned (it waits at `pickup`), and whether it's been done. */
  scan?: ScanKind;
  scanned: boolean;
  /** Scan: a strange artifact that turned out to be worth recovering: bring it in on the grapple for extra pay. */
  bonus: boolean;
  traits: Trait[];
  /** Pay on delivery, as quoted on the board (traits may change what you actually get). */
  pay: number;
  /** Total distance of the route (wu). */
  distance: number;
  /** Reputation for doing it (general, and its kind's: JOB_REP); failing it loses a share (DESIGN §8.6). */
  rep: number;
  /** Reputation (of its kind) needed to be offered it. */
  minRep: number;
  /** Job clock (Missions.clock) when it was accepted. */
  acceptedAt: number;
  /**
   * Pirate jobs: the pirates (`pickup` is the middle of their area), and the posse; whether the pirates are out
   * there yet; whether you've been in the posse's fight; the bounty earned so far.
   */
  wanted?: Wanted[];
  posse?: Hand[];
  spawned?: boolean;
  involved?: boolean;
  earned?: number;
}

/** How a trait reads, pays and behaves. */
interface TraitRules<T extends Trait> {
  /** Board text, e.g. "WITHIN 1:05 · FAILS IF LATE". */
  describe(t: T, job: Job): string;
  /** Pay multiplier for the risk it adds. */
  payFactor(t: T): number;
  /** The board's slots for it: time limit, what happens if late, fine, warnings. */
  parts(t: T, job: Job): Partial<JobParts>;
  /** Before the player takes the job: return a reason they can't, or null. */
  canTake?(t: T, job: Job, game: Game): string | null;
  /** Flight / menu status, e.g. the countdown. */
  status?(t: T, job: Job, game: Game): { text: string; warn: boolean } | null;
  /** Every step while held. Return a message to end the job as failed (`headline`: what's grown across the screen, if not the whole text). */
  update?(t: T, job: Job, game: Game): { text: string; headline?: string } | null;
  /** On final delivery: adjust the pay, with a note for the message. */
  settle?(t: T, job: Job, pay: number): { pay: number; note?: string };
  /** The player gives the job up. Return a note (e.g. a fine charged). */
  abandon?(t: T, job: Job, game: Game): string | null;
}

const m = () => tuning.missions;
const fine = (job: Job) => Math.round(job.pay * m().fine);
const timeLeft = (t: TimeLimit, job: Job, game: Game) => t.limit - (game.missions.clock - job.acceptedAt);
const isVolatile = (job: Job) => job.traits.some((t) => t.kind === 'volatile');

export const fmtTime = (s: number): string => {
  const a = Math.max(0, Math.ceil(s));
  return `${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
};

/** A job broken into the board's slots (the Job Centre shows each in its own place). */
export interface JobParts {
  /** DELIVERY, HEAVY HAUL, CAPTURE or SCAN. */
  type: string;
  /** What's carried, captured or scanned. */
  what: string;
  /** The time limit, e.g. "1:14" or "GRAPPLE IN 2:31" (null: none). */
  time: string | null;
  /** What happens when the time runs out, e.g. "PAYS 50%", "FAILS + 154 CREDS FINE". */
  ifLate: string | null;
  /** Running out of time costs you the job (or a fine), not just some pay. */
  lateFails: boolean;
  /** Fine charged if late or abandoned (0: none). */
  fine: number;
  /** Things to watch out for, each with an optional explanation. */
  warnings: { text: string; detail: string }[];
  /** Equipment it needs fitted. */
  needs: string | null;
}

const TRAITS: { [K in Trait['kind']]: TraitRules<Extract<Trait, { kind: K }>> } = {
  timed: {
    describe: (t, job) => {
      const late = { late: `LATE PAYS ${Math.round(m().latePay * 100)}%`, fail: 'FAILS IF LATE', fine: `FAILS + ${fine(job)} CREDS FINE IF LATE`, lost: '' }[t.onExpire];
      if (job.kind === 'scan') return `SCAN WITHIN ${fmtTime(t.limit)} OR IT ${SCANS[job.scan!].ends}  ·  ${late}`;
      if (t.onExpire === 'lost') return `GRAPPLE WITHIN ${fmtTime(t.limit)} OR ${CARGO[job.cargo].fate}`;
      return `WITHIN ${fmtTime(t.limit)}  ·  ${late}`;
    },
    parts: (t, job) => {
      const time = (job.kind === 'scan' ? 'SCAN IN ' : t.onExpire === 'lost' ? 'GRAPPLE IN ' : '') + fmtTime(t.limit);
      if (t.onExpire === 'late') return { time, ifLate: `PAYS ${Math.round(m().latePay * 100)}%`, lateFails: false };
      if (t.onExpire === 'fine') return { time, ifLate: `FAILS + ${fine(job)} CREDS FINE`, lateFails: true, fine: fine(job) };
      if (t.onExpire === 'lost') return { time, ifLate: `${CARGO[job.cargo].fate} · JOB FAILS`, lateFails: true };
      return { time, ifLate: job.kind === 'scan' ? `IT ${SCANS[job.scan!].ends} · JOB FAILS` : 'JOB FAILS', lateFails: true };
    },
    canTake: (t, job, game) => (t.onExpire === 'fine' && game.credits < fine(job) ? `NEEDS ${fine(job)} CREDS TO COVER THE FINE` : null),
    payFactor: (t) => ({ late: m().riskLate, fail: m().riskFail, fine: m().riskFine, lost: m().riskFail })[t.onExpire],
    status: (t, job, game) => {
      if ((t.onExpire === 'lost' && job.grappled) || (job.kind === 'scan' && job.scanned)) return null;
      const left = timeLeft(t, job, game);
      const label = t.onExpire === 'lost' ? 'GRAPPLE IN ' : job.kind === 'scan' ? 'SCAN IN ' : '';
      if (left > 0) return { text: label + fmtTime(left), warn: left < 15 };
      return { text: `LATE ${fmtTime(-left)}`, warn: true };
    },
    update: (t, job, game) => {
      if (t.expired || timeLeft(t, job, game) > 0) return null;
      const fined = () => {
        game.credits = Math.max(0, game.credits - fine(job));
        game.achievements.fined();
        return `, FINED ${fine(job)} CREDS`;
      };
      if (t.onExpire === 'lost') {
        if (job.grappled) return null;
        t.expired = true;
        const c = game.cargo.forJob(job.id);
        if (c) game.cargo.destroy(c, '', false, c.volatile || CARGO[c.type].explodesOnFate);
        const headline = `${CARGO[job.cargo].name} ${CARGO[job.cargo].dead}`;
        return { text: `OUT OF TIME: ${headline}: JOB FAILED`, headline };
      }
      if (job.kind === 'scan') {
        // The clock stops once it's scanned. Otherwise, the event is over.
        if (job.scanned) return null;
        t.expired = true;
        const a = game.anomalies.forJob(job.id);
        // Gone while you were scanning it.
        if (a && job.scan === 'blackhole' && game.weapons.scanOn && game.weapons.scanTarget === a && !game.weapons.scanWhy) game.achievements.collapsedWhileScanning();
        if (a) game.anomalies.end(a);
        const headline = `${SCANS[job.scan!].name} ${SCANS[job.scan!].ended}`;
        return { text: `OUT OF TIME: ${headline}: JOB FAILED${t.onExpire === 'fine' ? fined() : ''}`, headline };
      }
      t.expired = true;
      if (t.onExpire === 'late') return null;
      return { text: `OUT OF TIME: DELIVERY FAILED${t.onExpire === 'fine' ? fined() : ''}`, headline: 'DELIVERY FAILED' };
    },
    settle: (t, _job, pay) => (t.expired && t.onExpire === 'late' ? { pay: Math.round(pay * m().latePay), note: 'LATE' } : { pay }),
    abandon: (t, job, game) => {
      if (t.onExpire !== 'fine' || t.expired) return null;
      game.credits = Math.max(0, game.credits - fine(job));
      game.achievements.fined();
      return `FINED ${fine(job)} CREDS`;
    },
  },
  volatile: {
    describe: () => 'VOLATILE',
    parts: () => ({ warnings: [{ text: 'VOLATILE', detail: 'EXPLODES IF KNOCKED OR PULLED TOO HARD' }] }),
    payFactor: () => m().riskVolatile,
  },
};

/** The rules for a trait, whatever its kind. */
const rules = (t: Trait) => TRAITS[t.kind] as TraitRules<Trait>;

/** Traits for a new job on the board. `grabDistance`: for a capture, how far it is to its object. */
function rollTraits(kind: JobKind, cargo: CargoType, distance: number, grabDistance: number, scan?: ScanKind): Trait[] {
  const out: Trait[] = [];
  if (kind === 'scan') {
    if (Math.random() < m().timedChance) {
      // Time to get there and scan it (no 'late': the event is over when the time's up).
      const kinds: Expiry[] = ['fail', 'fine'];
      const limit = Math.round(grabDistance / m().timeSpeed + m().timeSlack + SCANS[scan!].scanTime * m().scanTimeFactor);
      out.push({ kind: 'timed', limit, onExpire: kinds[Math.floor(Math.random() * kinds.length)], expired: false });
    }
    return out;
  }
  if (Math.random() < m().timedChance) {
    // Grapple jobs (anything towed, captures included) get extra time.
    const extra = CARGO[cargo].towed ? m().grappleTimeFactor : 1;
    if (kind === 'capture') {
      out.push({ kind: 'timed', limit: Math.round((grabDistance / m().timeSpeed + m().timeSlack) * extra), onExpire: 'lost', expired: false });
    } else {
      const kinds: Expiry[] = ['late', 'fail', 'fine'];
      const speed = m().timeSpeed * (CARGO[cargo].towed ? m().towTimeFactor : 1);
      out.push({ kind: 'timed', limit: Math.round((distance / speed + m().timeSlack) * extra), onExpire: kinds[Math.floor(Math.random() * kinds.length)], expired: false });
    }
  }
  if (Math.random() < m().volatileChance) out.push({ kind: 'volatile' });
  return out;
}

// ---------- the jobs you can take, and the one you hold ----------
export interface MissionNotice {
  text: string;
  good: boolean;
  life: number;
}

/** A scan kind for the board, by each kind's weight (the black hole is rare). */
function pickScan(): ScanKind {
  let r = Math.random() * SCAN_KINDS.reduce((sum, k) => sum + SCANS[k].weight, 0);
  for (const k of SCAN_KINDS) if ((r -= SCANS[k].weight) < 0) return k;
  return SCAN_KINDS[0];
}

/** The most job notices on the HUD at once. */
const MAX_NOTICES = 4;

export class Missions {
  /** Each station's board, by station id. Refreshed every time you dock there (placeholder). */
  private boards = new Map<number, Job[]>();
  /** The job you're doing (one at a time). */
  active: Job | null = null;
  /** What's just happened to jobs (delivered, failed...), oldest first, shown in flight and at the station. */
  notices: MissionNotice[] = [];
  /** Seconds of play for job timers: stops at game over, so a held job's countdown freezes. */
  clock = 0;
  private nextId = 1;

  constructor(private game: Game) {}

  reset(): void {
    this.boards.clear();
    this.active = null;
    this.notices = [];
    this.clock = 0;
    this.nextId = 1;
  }

  /** A job event: on the HUD (and the station menu), and grown across the screen in flight. */
  private say(text: string, good: boolean, headline = text): void {
    this.addNotice(text, good, 4);
    this.game.announce(headline, good ? 'good' : 'warn', 2.4);
  }

  board(station: Station): Job[] {
    if (!this.boards.has(station.id)) this.refreshBoard(station);
    return this.boards.get(station.id)!;
  }

  refreshBoard(station: Station): void {
    const others = this.game.stations.filter((s) => s !== station);
    const jobs: Job[] = [];
    // Jobs you haven't the reputation for are on the board too, locked (see blocker).
    for (let i = 0; i < m().boardSize && others.length; i++) jobs.push(this.rollJob(station, others));
    this.boards.set(station.id, jobs);
  }

  /** Posse jobs are on the boards once you've destroyed a pirate (by hunter reputation, so once per game). */
  posseOpen(): boolean {
    return this.game.rep.of('hunter') >= m().posseOpen;
  }

  /** A random job from `station` (any reputation). */
  private rollJob(station: Station, others: Station[]): Job {
    const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
    if (this.posseOpen() && Math.random() < m().posseChance) return this.makePirateJob('posse', station, this.gangSize());
    if (Math.random() < m().bountyChance) return this.makePirateJob('bounty', station, Math.random() < m().singleChance ? 1 : this.gangSize());
    const r = Math.random();
    if (r < m().smallChance) return this.makeJob('deliver', 'small', station, [pick(others)]);
    if (r < m().smallChance + m().heavyChance) return this.makeJob('deliver', 'heavy', station, [pick(others)]);
    if (r < m().smallChance + m().heavyChance + m().scanChance) {
      const kind = pickScan();
      const gravity = kind === 'blackhole' || kind === 'antigrav';
      return this.makeJob('scan', 'data', station, [pick(this.game.stations)], this.pickupNear(station, gravity ? tuning.anomalies.gravityReach : 0), kind);
    }
    return this.makeJob('capture', pick(CAPTURE_KINDS), station, [pick(this.game.stations)], this.pickupNear(station));
  }

  /** Somewhere out in the field for a capture or scan: a fair way from the station, clear of every shield (by `reach` more, for gravity). */
  private pickupNear(station: Station, reach = 0): V {
    const g = this.game;
    let p = station.pos;
    for (let tries = 0; tries < 80; tries++) {
      const d = Math.max(reach + station.shieldRadius + 400, m().captureMin) + Math.random() * (m().captureMax - m().captureMin);
      p = add(station.pos, fromAngle(Math.random() * Math.PI * 2, d));
      g.space.wrap(p);
      if (g.stations.every((s) => len(g.space.delta(s.pos, p)) > s.shieldRadius + 400 + reach)) break;
    }
    return p;
  }

  /** A job from `from` to its stops; its traits are rolled unless given (`traits`: the dev job window). */
  private makeJob(kind: JobKind, cargo: CargoType, from: Station, stops: Station[], pickup?: V, scan?: ScanKind, given?: Trait[]): Job {
    const space = this.game.space;
    let distance = 0;
    let at = from.pos;
    let grab = 0;
    if (pickup) {
      grab = len(space.delta(at, pickup));
      distance += grab;
      at = pickup;
    }
    for (const s of stops) {
      distance += len(space.delta(at, s.pos));
      at = s.pos;
    }
    const traits = given ?? rollTraits(kind, cargo, distance, grab, scan);
    const base = (m().payBase + (m().payPer1000 * distance) / 1000) * (1 + CARGO[cargo].mass * m().payPerMass) * CARGO[cargo].payFactor * (scan ? SCANS[scan].payFactor : 1);
    const pay = Math.round(traits.reduce((p, t) => p * rules(t).payFactor(t), base));
    // Risk to life: the pay without what failing would cost you (any time limit counts the same).
    const risk = traits.reduce((r, t) => r * (t.kind === 'timed' ? m().repTimed : rules(t).payFactor(t)), base);
    const rep = Math.round(clamp(risk * m().repPerRisk, m().repMin, m().repMax));
    const minRep = Math.round(Math.max(0, rep - m().repOpen) * m().repNeed);
    return { id: this.nextId++, kind, from: from.id, stops: stops.map((s) => s.id), next: 0, cargo, pickup, grappled: false, scan, scanned: false, bonus: false, traits, pay, distance, rep, minRep, acceptedAt: 0 };
  }

  /** A gang: 2 to gangMax. */
  private gangSize(): number {
    return 2 + Math.floor(Math.random() * (Math.max(2, Math.round(m().gangMax)) - 1));
  }

  /**
   * A pirate job from `from` (DESIGN §8.6): `n` pirates in an area out in the field. Each pirate's bounty is by its
   * hull's class, its skill and the size of the gang; split equally. A posse's pay is the gang's bounty × posseCut,
   * shared equally between the posse and you.
   */
  private makePirateJob(kind: 'bounty' | 'posse', from: Station, n: number, pickup?: V, posseSize?: number): Job {
    const area = pickup ?? this.pickupNear(from);
    const hull = () => {
      const total = HULLS.reduce((t, h) => t + 1 / h.price, 0);
      let r = Math.random() * total;
      for (const h of HULLS) if ((r -= 1 / h.price) <= 0) return h;
      return HULLS[0];
    };
    const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
    const cheapest = Math.min(...HULLS.map((h) => h.price));
    const value = (h: HullDef, skill: number) => m().bountyBase * Math.max(1, Math.sqrt(h.price / cheapest)) * (1 + m().bountySkillPay * skill) * (1 + m().gangBonus * (n - 1));
    const wanted: Wanted[] = Array.from({ length: n }, () => {
      const h = hull();
      const skill = clamp(m().bountySkill + gauss() * m().bountySkillSpread, 0, 1);
      return { hull: h, skill, share: value(h, skill), done: false };
    });
    // Split equally.
    const bounty = wanted.reduce((t, w) => t + w.share, 0);
    for (const w of wanted) w.share = Math.round(bounty / n);
    let posse: Hand[] | undefined;
    let pay = wanted.reduce((t, w) => t + w.share, 0);
    if (kind === 'posse') {
      const size = posseSize ?? Math.round(m().posseMin + Math.random() * (m().posseMax - m().posseMin));
      posse = Array.from({ length: Math.max(1, size) }, () => ({ hull: hull(), skill: m().posseSkillMin + Math.random() * (m().posseSkillMax - m().posseSkillMin) }));
      pay = Math.round((pay * m().posseCut) / (posse.length + 1));
    }
    const distance = len(this.game.space.delta(from.pos, area));
    const rep = Math.round(clamp(pay * m().repPerRisk, m().repMin, m().repMax));
    const minRep = Math.round(Math.max(0, rep - m().repOpen) * m().repNeed);
    // (Nothing to carry: `cargo` is unused.)
    return { id: this.nextId++, kind, from: from.id, stops: [], next: 0, cargo: 'small', pickup: area, grappled: false, scanned: false, bonus: false, traits: [], pay, distance, rep, minRep, acceptedAt: 0, wanted, posse, spawned: false, involved: false, earned: 0 };
  }

  /** "A PIRATE", "A GANG OF 3 PIRATES". */
  private pirates(job: Job): string {
    const n = job.wanted!.length;
    return n === 1 ? 'A PIRATE' : `A GANG OF ${n} PIRATES`;
  }

  /** "SMALL PACKAGE → HALCYON", "CAPTURE SATELLITE → TALOS" */
  title(job: Job): string {
    if (job.kind === 'bounty') return `BOUNTY: ${this.pirates(job)}`;
    if (job.kind === 'posse') return `POSSE: ${this.pirates(job)}`;
    const to = job.stops.map((id) => this.game.stationById(id).name).join(' → ');
    if (job.kind === 'scan') return `SCAN ${SCANS[job.scan!].name} → ${to}`;
    return `${job.kind === 'capture' ? 'CAPTURE ' : ''}${CARGO[job.cargo].name} → ${to}`;
  }

  /** Board text for the job's needs and traits, e.g. "ON THE GRAPPLE · VOLATILE · WITHIN 1:05 · FAILS IF LATE". */
  terms(job: Job): string {
    if (isPirateJob(job)) return this.parts(job).what;
    const base = job.kind === 'scan' ? ['NEEDS A SCANNER', ...(SCANS[job.scan!].effect ? [SCANS[job.scan!].effect] : [])] : job.kind === 'capture' ? ['NEEDS A TRACTOR BEAM'] : CARGO[job.cargo].towed ? ['ON THE GRAPPLE'] : [];
    const w = this.weight(job);
    if (w) base.push(w.warn ? `WEIGHT ${w.mass} (YOUR SHIP ${w.ship}): !! HEAVY FOR YOUR SHIP, ${w.accelPct}% ACCELERATION` : `WEIGHT ${w.mass} (YOUR SHIP ${w.ship})`);
    return [...base, ...job.traits.map((t) => rules(t).describe(t, job))].join('  ·  ');
  }

  /** The job in the board's slots (see JobParts). */
  parts(job: Job): JobParts {
    if (isPirateJob(job)) {
      const n = job.wanted!.length;
      const what = n === 1 ? `1 PIRATE · ${job.wanted![0].hull.name.replace(/^CLASS \d+\s+/, '')}` : `GANG OF ${n} PIRATES`;
      return {
        type: job.kind === 'bounty' ? 'BOUNTY' : 'POSSE',
        what: job.kind === 'posse' ? `${what} · POSSE OF ${job.posse!.length}` : what,
        time: null,
        ifLate: null,
        lateFails: false,
        fine: 0,
        warnings: [],
        needs: null,
      };
    }
    const towed = CARGO[job.cargo].towed;
    const p: JobParts = {
      type: job.kind === 'scan' ? 'SCAN' : job.kind === 'capture' ? 'CAPTURE' : towed ? 'HEAVY HAUL' : 'DELIVERY',
      what: job.kind === 'scan' ? SCANS[job.scan!].name : CARGO[job.cargo].name,
      time: null,
      ifLate: null,
      lateFails: false,
      fine: 0,
      warnings: [],
      needs: job.kind === 'scan' ? 'SCANNER' : job.kind === 'capture' ? 'TRACTOR BEAM' : null,
    };
    const w = this.weight(job);
    if (w?.warn) p.warnings.push({ text: `HEAVY · ${w.accelPct}% THRUST`, detail: `WEIGHT ${w.mass}, YOUR SHIP ${w.ship}` });
    if (job.kind === 'scan' && SCANS[job.scan!].effect) p.warnings.push({ text: SCANS[job.scan!].effect, detail: '' });
    for (const t of job.traits) {
      const q = rules(t).parts(t, job);
      Object.assign(p, { ...q, warnings: [...p.warnings, ...(q.warnings ?? [])] });
    }
    return p;
  }

  /**
   * A towed job's weight against the ship you're flying: how much of its acceleration you'd keep with it on
   * the bar, and whether that's enough to warn about. Null for cargo in the hold.
   */
  weight(job: Job): { mass: number; ship: number; accelPct: number; warn: boolean } | null {
    if (isPirateJob(job)) return null;
    const mass = CARGO[job.cargo].mass;
    if (!CARGO[job.cargo].towed || !mass) return null;
    const ship = this.game.ship.mass;
    const keep = ship / (ship + mass);
    return { mass, ship: +ship.toFixed(1), accelPct: Math.round(keep * 100), warn: keep < m().heavyWarn };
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
    return this.active && this.active.stops.length ? this.game.stationById(this.active.stops[this.active.next]) : null;
  }

  /** Where to head now: the job's cargo while it's out there and not on the grapple (or its scan target until scanned), otherwise the station. */
  waypoint(): { pos: V; name: string; cargo: boolean } | null {
    const job = this.active;
    if (!job) return null;
    if (isPirateJob(job)) {
      // The area until they're out there; then the nearest of them.
      const g = this.game;
      let best: Pilot | null = null;
      let bestD = Infinity;
      for (const w of job.wanted!) {
        if (w.done || !w.pilot) continue;
        const d = len(g.space.delta(g.ship.pos, w.pilot.ship.pos));
        if (d < bestD) [best, bestD] = [w.pilot, d];
      }
      if (best) return { pos: best.ship.pos, name: 'PIRATE', cargo: true };
      return { pos: job.pickup!, name: 'PIRATE AREA', cargo: true };
    }
    const a = !job.scanned ? this.game.anomalies.forJob(job.id) : undefined;
    if (a) return { pos: a.pos, name: SCANS[a.kind].name, cargo: true };
    // (A scan job's cargo is a recovery bonus: optional, so it isn't where to head.)
    const c = job.kind === 'scan' ? undefined : this.game.cargo.forJob(job.id);
    if (c && this.game.cargo.towed !== c) return { pos: c.pos, name: CARGO[c.type].name, cargo: true };
    const st = this.destination()!;
    return { pos: st.pos, name: st.name, cargo: false };
  }

  /** Your standing for this job's kind of work (what its minimum reputation is checked against). */
  standing(job: Job): number {
    return this.game.rep.standing(JOB_REP[job.kind], m().repMatch);
  }

  /** Why the player can't take this job right now, or null if they can. */
  blocker(job: Job): string | null {
    const lo = this.game.loadout;
    if (job.kind === 'capture' && !lo.active().some((hp) => lo.kindOn(hp) === 'tractor')) return 'NEEDS A TRACTOR BEAM FITTED';
    if (job.kind === 'scan' && !lo.active().some((hp) => lo.kindOn(hp) === 'scanner')) return 'NEEDS A SCANNER FITTED';
    for (const t of job.traits) {
      const why = rules(t).canTake?.(t, job, this.game);
      if (why) return why;
    }
    // Last, so what's missing from the ship shows first. (Reputation is hidden: no numbers.)
    if (this.standing(job) < job.minRep) return 'NEEDS MORE REPUTATION';
    return null;
  }

  /** Take a job off `station`'s board. `force` (dev): take it even if something would block it. */
  accept(station: Station, job: Job, force = false): boolean {
    if (this.active || (!force && this.blocker(job))) return false;
    const board = this.board(station);
    const i = board.indexOf(job);
    if (i < 0) return false;
    board.splice(i, 1);
    job.acceptedAt = this.clock;
    this.active = job;
    this.game.achievements.jobTaken(job);
    this.game.sound('job.taken');
    const g = this.game;
    if (job.kind === 'posse') g.pilots.spawnPosse(job.id, station, job.pickup!, job.posse!);
    if (isPirateJob(job)) return true;
    if (job.kind === 'scan') g.anomalies.spawn(job.scan!, job.pickup!, job.id);
    else if (job.kind === 'capture') g.cargo.spawn(job.cargo as TowKind, job.pickup!, isVolatile(job), job.id, true);
    else if (CARGO[job.cargo].towed) {
      // A heavy package leaves the station already on the grapple.
      g.cargo.towed = g.cargo.spawn(job.cargo as TowKind, g.ship.pos, isVolatile(job), job.id);
      if (g.docked) g.cargo.holdAtPort();
    } else g.cargo.hold = { jobId: job.id, volatile: isVolatile(job), strain: 0, accel: 0 };
    g.cargo.settle();
    return true;
  }

  /** The tractor has put a job's object on the grapple. */
  onGrapple(c: Cargo): void {
    const job = this.active;
    if (!job || job.id !== c.jobId) return;
    this.say(`GRAPPLE ATTACHED: ${CARGO[c.type].name}`, true);
    job.grappled = true;
  }

  /** The scanner has finished scanning the held job's target. */
  onScanned(job: Job): void {
    if (this.active !== job || job.scanned) return;
    job.scanned = true;
    this.game.sound('weapon.scanDone');
    this.game.achievements.scanned(job.scan!);
    const dest = this.destination()!.name;
    const a = this.game.anomalies.forJob(job.id);
    if (a?.kind === 'artifact' && Math.random() < m().artifactBonusChance) {
      // Worth recovering: the artifact stops its strange turning and drifts, and can be grappled, for extra pay on delivery.
      this.game.anomalies.remove(a);
      this.game.cargo.spawn('artifact', a.pos, false, job.id, true);
      job.bonus = true;
      this.say(`SCAN COMPLETE: TAKE THE DATA TO ${dest}. BONUS: BRING THE ARTIFACT ON THE GRAPPLE FOR ×${m().artifactBonusPay} PAY`, true, 'SCAN COMPLETE');
      this.game.announce(`BONUS: ×${m().artifactBonusPay} FOR RECOVERY`, 'good', 3);
      this.game.sound('job.bonus');
      return;
    }
    this.say(`SCAN COMPLETE: TAKE THE DATA TO ${dest}`, true);
  }

  /** The job's cargo was destroyed: the job fails. */
  cargoLost(jobId: number, text: string): void {
    if (this.active?.id !== jobId) return;
    if (this.active.kind === 'scan') {
      // The recovery bonus is gone, but the data's still good.
      this.active.bonus = false;
      this.say(`${text}: BONUS LOST`, false);
      return;
    }
    this.failed(this.active);
    this.endJob();
    this.say(`${text}: JOB FAILED`, false);
  }

  /** The ship was destroyed and you got away in the escape pod: the held job fails (no fine). */
  shipLost(): void {
    if (!this.active) return;
    // A scan's event stays out there for now: the pod may yet fall into the black hole (gone on waking up).
    this.failed(this.active);
    this.endJob(true);
    this.addNotice('SHIP DESTROYED: JOB FAILED', false, 10);
  }

  /** A job failed (or given up): it costs a share of the reputation it would have earned. */
  private failed(job: Job): void {
    this.game.rep.lose(Math.round(job.rep * m().repFail), JOB_REP[job.kind]);
    this.game.sound('job.failed');
    this.game.achievements.failed();
  }

  /** Several can be up at once; the oldest goes if there are too many. */
  addNotice(text: string, good: boolean, life: number): void {
    this.notices.push({ text, good, life });
    if (this.notices.length > MAX_NOTICES) this.notices.shift();
  }

  /** Clear the held job and anything of it still out in the world. */
  private endJob(keepEvent = false): void {
    const job = this.active;
    this.active = null;
    if (!job) return;
    this.game.pilots.dismiss(job.id);
    const c = this.game.cargo.forJob(job.id);
    if (c) this.game.cargo.remove(c);
    if (this.game.cargo.hold?.jobId === job.id) this.game.cargo.hold = null;
    const a = this.game.anomalies.forJob(job.id);
    if (a && !keepEvent) this.game.anomalies.remove(a);
  }

  // ---------- pirate jobs ----------

  /** Close enough to the area: the pirates appear (just out of sight), with some bystanders. */
  private spawnPirates(job: Job): void {
    const g = this.game;
    if (job.spawned || g.docked || !g.ship.alive) return;
    const near = m().bountyArea + m().bountyAppear;
    if (len(g.space.delta(g.ship.pos, job.pickup!)) > near) return;
    job.spawned = true;
    const ps = g.pilots.spawnGang(job.id, job.pickup!, m().bountyArea, job.wanted!);
    job.wanted!.forEach((w, i) => (w.pilot = ps[i]));
    const lo = Math.round(m().bystandersMin);
    g.pilots.spawnBystanders(job.pickup!, m().bountyArea * 1.5, lo + Math.floor(Math.random() * (Math.round(m().bystandersMax) - lo + 1)));
    const n = job.wanted!.length;
    this.say(n === 1 ? 'THE PIRATE IS NEARBY' : `THE ${n} PIRATES ARE NEARBY`, true);
  }

  /** You fired a weapon: near one of a posse job's pirates, you're in the fight. */
  playerFired(): void {
    const job = this.active;
    if (job?.kind !== 'posse' || job.involved || !job.spawned) return;
    const g = this.game;
    const reach = tuning.camera.viewHeight * (16 / 9) * m().posseNear;
    if (job.wanted!.some((w) => !w.done && w.pilot && len(g.space.delta(g.ship.pos, w.pilot.ship.pos)) < reach)) job.involved = true;
  }

  /**
   * A ship's been destroyed (`byYou`: your killing shot). Any pirate you destroy earns hunter reputation (the first
   * opens posse jobs). The held job's pirate: its bounty (the killing shot, the whole share; over half the damage, half).
   */
  shipDown(p: Pilot, byYou: boolean): void {
    const g = this.game;
    g.achievements.shipDown(p, byYou);
    if (p.role === 'pirate' && byYou) {
      const was = this.posseOpen();
      g.rep.gain(m().pirateRep, 'hunter');
      if (!was && this.posseOpen()) this.addNotice('POSSE JOBS ARE NOW ON THE JOB BOARDS', true, 6);
    }
    const job = this.active;
    const w = job?.wanted?.find((x) => x.pilot === p);
    if (!job || !w || w.done) return;
    w.done = true;
    w.byYou = byYou;
    if (job.kind === 'bounty') {
      const yours = p.dmgAll > 0 ? p.dmgYou / p.dmgAll : 0;
      let pay = 0;
      if (byYou) {
        pay = w.share;
        this.say(`BOUNTY: +${pay} CREDS`, true);
        g.achievements.fullBounty();
      } else if (yours > 0.5) {
        pay = Math.round(w.share / 2);
        this.say(`HALF BOUNTY (${Math.round(yours * 100)}% OF THE DAMAGE): +${pay} CREDS`, true, 'HALF BOUNTY');
      } else this.say('PIRATE DESTROYED BY SOMEONE ELSE: NO BOUNTY', false, 'NO BOUNTY');
      if (pay) {
        g.credits += pay;
        job.earned! += pay;
        g.sound('money.paid');
      }
    }
    if (job.wanted!.some((x) => !x.done)) return;
    // The last of them.
    const allYours = job.wanted!.every((x) => x.byYou);
    if (job.kind === 'posse') {
      if (!job.involved) {
        g.achievements.pirateJobOver(job, false, allYours);
        this.failed(job);
        this.endJob();
        this.say('THE POSSE GOT THEM WITHOUT YOU: JOB FAILED', false, 'JOB FAILED');
        return;
      }
      job.earned = job.pay;
      g.credits += job.pay;
      g.sound('money.paid');
    }
    const earned = job.earned!;
    g.achievements.pirateJobOver(job, earned > 0, allYours);
    if (earned <= 0) {
      this.endJob();
      this.say('THE BOUNTY WENT TO OTHERS: JOB OVER', false, 'JOB OVER');
      return;
    }
    const total = job.kind === 'posse' ? job.pay : job.wanted!.reduce((t, x) => t + x.share, 0);
    g.rep.gain(Math.round((job.rep * earned) / total), JOB_REP[job.kind]);
    g.achievements.delivered(job, false);
    this.endJob();
    this.say(job.kind === 'posse' ? `POSSE JOB DONE: +${earned} CREDS` : `BOUNTY JOB DONE: ${earned} CREDS IN ALL`, true, 'JOB DONE');
  }

  /**
   * Dev (the job window, J): build a pirate job to order (`n` pirates, `posse` ships for a posse; the area
   * `pickup`) and take it straight away, replacing any held job (no fine).
   */
  devPirates(kind: 'bounty' | 'posse', n: number, posse: number, pickup: V): Job {
    this.endJob();
    const g = this.game;
    const job = this.makePirateJob(kind, g.station, n, pickup, posse);
    this.board(g.station).push(job);
    this.accept(g.station, job, true);
    this.say(`DEV JOB: ${this.title(job)}`, true);
    return job;
  }

  /**
   * Dev (the job window, J): build a job to order from the current station and take it straight away,
   * replacing any held job (no fine). Captures and scans wait at `pickup`.
   */
  devStart(o: { kind: JobKind; cargo: CargoType; scan?: ScanKind; to: Station; pickup?: V; time?: { limit: number; onExpire: Expiry }; volatile: boolean }): Job {
    this.endJob();
    const traits: Trait[] = [];
    if (o.time) traits.push({ kind: 'timed', limit: o.time.limit, onExpire: o.time.onExpire, expired: false });
    if (o.volatile) traits.push({ kind: 'volatile' });
    const g = this.game;
    const job = this.makeJob(o.kind, o.cargo, g.station, [o.to], o.pickup, o.scan, traits);
    this.board(g.station).push(job);
    this.accept(g.station, job, true);
    this.say(`DEV JOB: ${this.title(job)}`, true);
    return job;
  }

  /** Dev: drop the held job, with no fine. */
  devDrop(): void {
    if (!this.active) return;
    this.endJob();
    this.say('DEV: JOB DROPPED', false);
  }

  abandon(): string {
    const job = this.active;
    if (!job) return '';
    const notes = job.traits.map((t) => rules(t).abandon?.(t, job, this.game)).filter(Boolean);
    this.failed(job);
    this.endJob();
    const text = ['JOB ABANDONED', ...notes].join(': ');
    this.say(text, false);
    return text;
  }

  /** Docked at `station`: deliver if it's the held job's next stop (towed cargo must be on the grapple), then refresh the board. */
  onDock(station: Station): void {
    this.game.achievements.visited(station.id);
    const job = this.active;
    if (job && job.stops[job.next] === station.id) {
      const c = this.game.cargo.towed;
      if (job.kind === 'scan' && !job.scanned) {
        this.say(`SCAN THE ${SCANS[job.scan!].name} FIRST`, false);
      } else if (CARGO[job.cargo].towed && (!c || c.jobId !== job.id)) {
        this.say(`BRING THE ${CARGO[job.cargo].name} ON THE GRAPPLE`, false);
      } else if (job.next + 1 < job.stops.length) {
        job.next++;
        this.game.sound('job.stop');
        this.say(`DROPPED AT ${station.name}: NEXT ${this.game.stationById(job.stops[job.next]).name}`, true);
      } else {
        let pay = job.pay;
        const notes: string[] = [];
        for (const t of job.traits) {
          const r = rules(t).settle?.(t, job, pay);
          if (!r) continue;
          pay = r.pay;
          if (r.note) notes.push(r.note);
        }
        const bonus = job.bonus && c?.jobId === job.id;
        if (bonus) {
          pay = Math.round(pay * m().artifactBonusPay);
          notes.push(`ARTIFACT RECOVERED ×${m().artifactBonusPay}`);
        }
        this.game.credits += pay;
        this.game.sound('money.paid');
        this.game.rep.gain(job.rep, JOB_REP[job.kind]);
        this.game.achievements.delivered(job, bonus);
        this.endJob();
        this.say(`DELIVERED${notes.length ? ` (${notes.join(', ')})` : ''}: +${pay} CREDS`, true);
      }
    }
    this.refreshBoard(station);
  }

  update(dt: number): void {
    for (const n of this.notices) n.life -= dt;
    this.notices = this.notices.filter((n) => n.life > 0);
    if (this.game.gameOver) return; // the clock stops: nothing expires after game over
    this.clock += dt;
    const job = this.active;
    if (!job) return;
    if (isPirateJob(job)) this.spawnPirates(job);
    for (const t of job.traits) {
      const end = rules(t).update?.(t, job, this.game);
      if (end) {
        this.failed(job);
        this.endJob();
        this.say(end.text, false, end.headline);
        return;
      }
    }
  }
}
