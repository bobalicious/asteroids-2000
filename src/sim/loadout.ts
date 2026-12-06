// What the player owns and has fitted (DESIGN §5.11): items bought at the Armoury are kept in storage;
// any of them can be fitted to the hull's hardpoints at a station. In flight you cycle between the fitted hardpoints.

import { ammoKind, type WeaponKind } from '../data/weapons';
import { tuning } from './tuning';

export interface Item {
  id: number;
  kind: WeaponKind;
}

export class Loadout {
  /** Everything owned, fitted or in storage. */
  items: Item[] = [];
  /** Item id fitted on each hardpoint (null = empty). */
  fitted: (number | null)[] = [];
  /** Ammo by weapon, keyed by ammoKind (the rapid cannon draws on 'pea'). */
  ammo: Record<WeaponKind, number> = { pea: 0, rapid: 0, missile: 0, homing: 0, shockwave: 0, tractor: 0, scanner: 0, pod: 0 };
  /** Index into usable(): the hardpoint FIRE uses. */
  selected = 0;
  private nextId = 1;

  /** A new game: one cannon, fitted to the first hardpoint, with the starting ammo. */
  reset(hardpoints: number): void {
    this.items = [];
    this.nextId = 1;
    this.fitted = Array.from({ length: hardpoints }, () => null);
    const pea = this.add('pea');
    this.fitted[0] = pea.id;
    this.ammo = { pea: tuning.gun.ammoStart, rapid: 0, missile: 0, homing: 0, shockwave: 0, tractor: 0, scanner: 0, pod: 0 };
    this.selected = 0;
  }

  add(kind: WeaponKind): Item {
    const it = { id: this.nextId++, kind };
    this.items.push(it);
    return it;
  }

  /** A new hull: keep what fits (from the first hardpoint on); the rest goes back into storage. */
  setHardpointCount(n: number): void {
    this.fitted = Array.from({ length: n }, (_, i) => this.fitted[i] ?? null);
    this.selected = 0;
  }

  item(id: number | null): Item | undefined {
    return id === null ? undefined : this.items.find((it) => it.id === id);
  }

  kindOn(hp: number): WeaponKind | undefined {
    return this.item(this.fitted[hp] ?? null)?.kind;
  }

  owned(kind: WeaponKind): number {
    return this.items.filter((it) => it.kind === kind).length;
  }

  /** Items in storage (not fitted anywhere). */
  stored(): Item[] {
    return this.items.filter((it) => !this.fitted.includes(it.id));
  }

  /** What hardpoint `hp` can be switched to, in order: empty, then one of each kind you have in storage. */
  private options(hp: number): (number | null)[] {
    const out: (number | null)[] = [null];
    const seen = new Set<WeaponKind>();
    const cur = this.item(this.fitted[hp] ?? null);
    for (const it of [...(cur ? [cur] : []), ...this.stored()].sort((a, b) => order(a.kind) - order(b.kind))) {
      if (seen.has(it.kind)) continue;
      seen.add(it.kind);
      out.push(it === cur ? cur.id : it.id);
    }
    return out;
  }

  /** Station: switch hardpoint `hp` to the next thing you own (or empty). */
  cycleFit(hp: number): void {
    const opts = this.options(hp);
    const cur = this.fitted[hp] ?? null;
    const i = opts.indexOf(cur);
    this.fitted[hp] = opts[(i + 1) % opts.length];
    this.selected = 0;
  }

  /** Station: fit item `id` to hardpoint `hp` (whatever was there goes back into storage). Returns what came off. */
  fit(hp: number, id: number): Item | undefined {
    const old = this.item(this.fitted[hp] ?? null);
    this.fitted = this.fitted.map((f) => (f === id ? null : f));
    this.fitted[hp] = id;
    this.selected = 0;
    return old;
  }

  /** Fitted hardpoints, in order. */
  active(): number[] {
    return this.fitted.flatMap((id, i) => (id === null ? [] : [i]));
  }

  /** Fitted hardpoints FIRE can use: what TAB cycles between (an escape pod just sits there). */
  usable(): number[] {
    return this.active().filter((hp) => this.kindOn(hp) !== 'pod');
  }

  /** An escape pod fitted to one of these working hardpoints, if any: its hardpoint. */
  podOn(alive: boolean[]): number | undefined {
    return this.active().find((hp) => alive[hp] && this.kindOn(hp) === 'pod');
  }

  /**
   * The ship was destroyed and you escaped in the pod: everything fitted is lost (the pod too), and the ammo for
   * what was fitted. You always keep at least one cannon, fitted to the first hardpoint, and `minAmmo` cannon ammo.
   */
  loseFitted(minAmmo: number): void {
    const gone = new Set(this.fitted.filter((id): id is number => id !== null));
    for (const id of gone) this.ammo[ammoKind(this.item(id)!.kind)] = 0;
    this.items = this.items.filter((it) => !gone.has(it.id));
    this.fitted = this.fitted.map(() => null);
    const cannon = this.items.find((it) => it.kind === 'pea') ?? this.add('pea');
    if (this.fitted.length) this.fitted[0] = cannon.id;
    this.ammo.pea = Math.max(this.ammo.pea, minAmmo);
    this.selected = 0;
  }

  /** The selected hardpoint, or undefined if nothing is fitted. */
  current(): number | undefined {
    const a = this.usable();
    if (a.length === 0) return undefined;
    if (this.selected >= a.length) this.selected = 0;
    return a[this.selected];
  }

  cycleSelected(): void {
    const n = this.usable().length;
    this.selected = n ? (this.selected + 1) % n : 0;
  }
}

const order = (k: WeaponKind) => ['pea', 'rapid', 'missile', 'homing', 'shockwave', 'tractor', 'scanner', 'pod'].indexOf(k);
