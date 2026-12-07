// Reputation (DESIGN §8.6): hidden scores that go up with what you do and down when you fail.
// Every change counts towards general as well as its own kind. Never below 0 (so the easiest jobs are
// always open to you).

import { REP_KINDS, type RepKind } from '../data/reputation';

export class Reputation {
  values = {} as Record<RepKind, number>;

  constructor() {
    this.reset();
  }

  reset(): void {
    for (const k of REP_KINDS) this.values[k] = 0;
  }

  of(kind: RepKind): number {
    return this.values[kind];
  }

  /**
   * Your standing for work of one kind, which is what a job's minimum is checked against: all your
   * reputation added together, with the matching kind's counted `match` times.
   */
  standing(kind: RepKind, match: number): number {
    return REP_KINDS.reduce((sum, k) => sum + this.values[k] * (k === kind ? match : 1), 0);
  }

  /** Something good: `n` points to general, and to `kind` if it's for a particular kind of work. */
  gain(n: number, kind?: RepKind): void {
    this.change(n, kind);
  }

  /** Something bad: `n` points off general, and off `kind`. */
  lose(n: number, kind?: RepKind): void {
    this.change(-n, kind);
  }

  private change(n: number, kind?: RepKind): void {
    this.values.general = Math.max(0, this.values.general + n);
    if (kind && kind !== 'general') this.values[kind] = Math.max(0, this.values[kind] + n);
  }
}
