// Achievements (DESIGN §8.7): unlocked once, for good (kept in the browser, across games), like Steam's.
// The stats they count (rocks destroyed, stations visited) are kept the same way.
// Each unlock is queued in `unlocked` for the pop-up (ui/achievementToast.ts) to show.
// When the game moves to Steam: unlock() and the stats become calls to Steam's achievements and stats.

import { ACHIEVEMENTS, ACHIEVEMENT_IDS, type AchievementId } from '../data/achievements';
import { CARGO } from '../data/cargo';
import type { ScanKind } from '../data/anomalies';
import type { Game } from './game';
import type { Job } from './missions';

const STORAGE_KEY = 'asteroids-2000.achievements';

interface Saved {
  have: AchievementId[];
  rocks: number;
  visited: number[];
}

export class Achievements {
  have = new Set<AchievementId>();
  /** Rocks destroyed, ever. */
  rocks = 0;
  /** Station ids docked at, ever. */
  visitedIds = new Set<number>();
  /** Just unlocked, waiting to be shown (the pop-up takes them). */
  unlocked: AchievementId[] = [];

  constructor(private game: Game) {
    this.load();
  }

  unlock(id: AchievementId): void {
    if (this.have.has(id) || !ACHIEVEMENTS[id]) return;
    this.have.add(id);
    this.unlocked.push(id);
    this.save();
  }

  /** A rock destroyed. */
  rockDestroyed(): void {
    this.rocks++;
    if (this.rocks >= 100) this.unlock('rockMyWorld');
    else if (this.rocks % 10 === 0) this.save();
  }

  /** Docked at a station (flown in, or waking up there after the escape pod). */
  visited(stationId: number): void {
    if (this.visitedIds.has(stationId)) return;
    this.visitedIds.add(stationId);
    this.save();
    if (this.game.stations.every((s) => this.visitedIds.has(s.id))) this.unlock('rollingStone');
  }

  /** The scanner finished a scan. */
  scanned(kind: ScanKind): void {
    if (kind === 'blackhole') this.unlock('abyss');
    if (kind === 'rift') this.unlock('adRift');
  }

  /** A job's final delivery (before it's cleared). */
  delivered(job: Job): void {
    const timed = job.traits.find((t) => t.kind === 'timed');
    if (job.kind === 'capture' && job.cargo === 'astronaut' && timed) this.unlock('neeNaw');
    if (job.kind === 'capture' && job.cargo === 'comet') this.unlock('halley');
    if (job.kind === 'deliver') {
      const left = timed && !timed.expired ? timed.limit - (this.game.missions.clock - job.acceptedAt) : Infinity;
      if (left < 5) this.unlock('justInTime');
      if (CARGO[job.cargo].mass >= 2 * this.game.ship.mass) this.unlock('biggerBoat');
    }
  }

  /** Dev: forget every achievement and stat. */
  devReset(): void {
    this.have.clear();
    this.rocks = 0;
    this.visitedIds.clear();
    this.unlocked = [];
    this.save();
  }

  private save(): void {
    const data: Saved = { have: [...this.have], rocks: this.rocks, visited: [...this.visitedIds] };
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
      this.rocks = d.rocks ?? 0;
      this.visitedIds = new Set(d.visited ?? []);
    } catch {
      // Unreadable: start again.
    }
  }
}
