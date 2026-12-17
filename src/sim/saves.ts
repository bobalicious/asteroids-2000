// Saved games (DESIGN §10, §11.4): the whole world as it stands (every rock and which way it's going, every ship and
// what it's doing, the jobs, the battles), your ship, stock, ammo, creds and reputation, and this game's
// achievement counts. Loading puts it all back exactly as it was. What you've unlocked isn't in a save: that's
// kept for good, across games (sim/achievements.ts).
//
// How: the game is a web of objects pointing at each other (ships, stations, jobs, battles), so a save walks the
// whole web from the Game, writing each object once and pointing at it after that. The fixed game data (the hulls,
// the stations' designs, the weapons...) isn't copied: a save just names it. Each kind of object (a class) is
// rebuilt from a fresh one of its kind, with what was saved written over it, so a field added to the game since
// the save was made starts with its usual value.
//
// Five slots. A slot's summary (mode, when, ship, station, creds, play time) is kept in localStorage, to list
// straight away; the save itself (squeezed) is in IndexedDB.

import * as achievementData from '../data/achievements';
import * as anomalyData from '../data/anomalies';
import * as cargoData from '../data/cargo';
import * as hullData from '../data/hulls';
import * as mineralData from '../data/minerals';
import * as repData from '../data/reputation';
import * as stationData from '../data/stations';
import * as weaponData from '../data/weapons';
import { STARTER_HULL } from '../data/hulls';
import { STATIONS } from '../data/stations';
import { Space } from '../core/space';
import { vec } from '../core/vec';
import { Achievements } from './achievements';
import { AnomalySystem } from './anomalies';
import { CargoSystem } from './cargo';
import type { Game } from './game';
import { Loadout } from './loadout';
import { Missions } from './missions';
import { Battle, Pilot, Pilots, pilotIdsFrom } from './pilots';
import { Reputation } from './reputation';
import { Ship } from './ship';
import { Station } from './station';
import { tuning } from './tuning';
import { Weapons } from './weapons';

export type GameMode = 'permadeath' | 'auto' | 'manual';
export const MODE_NAMES: Record<GameMode, string> = { permadeath: 'PERMADEATH', auto: 'AUTO-SAVE', manual: 'MANUAL SAVE' };
export const SLOTS = 5;

/** What a slot shows. */
export interface SlotInfo {
  mode: GameMode;
  /** When it was saved (ms since 1970). */
  at: number;
  ship: string;
  station: string;
  creds: number;
  /** Seconds played. */
  played: number;
}

const FORMAT = 1;

// ---------- writing the world down ----------

/** Every kind of object in a game, by a fixed name, with how to make a fresh one (its fields are then written over). */
function classes(game: Game): Map<string, { ctor: Function; make: () => object }> {
  const list: [string, Function, () => object][] = [
    ['Ship', Ship, () => new Ship()],
    ['Station', Station, () => new Station(vec(), 0, STATIONS[0])],
    ['Space', Space, () => new Space(1, 1)],
    ['Pilot', Pilot, () => new Pilot(STARTER_HULL)],
    ['Pilots', Pilots, () => new Pilots(game)],
    ['Battle', Battle, () => new Battle()],
    ['Missions', Missions, () => new Missions(game)],
    ['Loadout', Loadout, () => new Loadout()],
    ['Weapons', Weapons, () => new Weapons(game)],
    ['CargoSystem', CargoSystem, () => new CargoSystem(game)],
    ['AnomalySystem', AnomalySystem, () => new AnomalySystem(game)],
    ['Reputation', Reputation, () => new Reputation()],
    ['Achievements', Achievements, () => Object.create(Achievements.prototype)],
  ];
  return new Map(list.map(([name, ctor, make]) => [name, { ctor, make }]));
}

/** The fixed game data a save names rather than copies: every object and array in the data files (and the tuning). */
let constants: { byObj: Map<object, string>; byId: Map<string, object> } | null = null;
function fixedData() {
  if (constants) return constants;
  const byObj = new Map<object, string>();
  const byId = new Map<string, object>();
  const walk = (v: unknown, path: string) => {
    if (!v || typeof v !== 'object' || byObj.has(v)) return;
    byObj.set(v, path);
    byId.set(path, v);
    // (A list's entries by their id or name where they have one, so a list put in a new order still finds them.)
    const key = (k: string, x: unknown) => {
      if (!Array.isArray(v) || !x || typeof x !== 'object') return k;
      const o = x as { id?: unknown; name?: unknown };
      if (typeof o.id === 'number' || typeof o.id === 'string') return `[id=${o.id}]`;
      if (typeof o.name === 'string') return `[name=${o.name}]`;
      return k;
    };
    for (const [k, x] of Object.entries(v)) walk(x, `${path}.${key(k, x)}`);
  };
  const mods: Record<string, object> = { achievementData, anomalyData, cargoData, hullData, mineralData, repData, stationData, weaponData, tuning: { tuning } };
  for (const [m, mod] of Object.entries(mods)) for (const [k, v] of Object.entries(mod)) walk(v, `${m}.${k}`);
  constants = { byObj, byId };
  return constants;
}

type Enc =
  | null
  | boolean
  | number
  | string
  | { $r: number }
  | { $c: string }
  | { $n: string }
  | { $u: 1 }
  | { $a: Enc[] }
  | { $o: Record<string, Enc> };
interface Rec {
  /** O: plain object, A: array, M: Map, S: Set, W: WeakMap (saved empty), else a class's name. */
  t: string;
  d?: unknown;
}

const plain = (o: object) => Array.isArray(o) || Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null;

/** What an object points at. */
function children(o: object): unknown[] {
  if (o instanceof Map) return [...o].flat();
  if (o instanceof Set) return [...o];
  if (o instanceof WeakMap) return [];
  return Object.values(o);
}

/**
 * The game, written down (a JSON string). Objects pointed at from more than one place (and every class object,
 * Map and Set) are written once in a list and pointed at by number; plain objects and arrays pointed at from just
 * one place (a rock's position, say) are written where they are.
 */
export function serialize(game: Game): string {
  const kinds = classes(game);
  const nameOf = new Map([...kinds].map(([name, k]) => [k.ctor, name]));
  const fixed = fixedData();
  // Everything reachable, and how many places point at each.
  const refs = new Map<object, number>([[game, 1]]);
  const walk: object[] = [game];
  while (walk.length) {
    const o = walk.pop()!;
    for (const v of children(o)) {
      if (typeof v === 'function') throw new Error(`save: a function in a ${o.constructor?.name}`);
      if (!v || typeof v !== 'object' || fixed.byObj.has(v)) continue;
      const n = refs.get(v);
      refs.set(v, (n ?? 0) + 1);
      if (n === undefined) walk.push(v);
    }
  }
  const ids = new Map<object, number>();
  const shared: object[] = [];
  for (const [o, n] of refs)
    if (o === game || n > 1 || !plain(o)) {
      ids.set(o, shared.length);
      shared.push(o);
    }
  const enc = (v: unknown): Enc => {
    if (v === undefined) return { $u: 1 };
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : { $n: String(v) };
    if (typeof v !== 'object') throw new Error(`save: a ${typeof v}`);
    const c = fixed.byObj.get(v);
    if (c) return { $c: c };
    const id = ids.get(v);
    if (id !== undefined) return { $r: id };
    if (Array.isArray(v)) return { $a: v.map(enc) };
    return { $o: fields(v) };
  };
  const fields = (o: object) => {
    const d: Record<string, Enc> = {};
    for (const [k, x] of Object.entries(o)) d[k] = enc(x);
    return d;
  };
  const objs: Rec[] = shared.map((o, i) => {
    if (Array.isArray(o)) return { t: 'A', d: o.map(enc) };
    if (o instanceof Map) return { t: 'M', d: [...o].map(([k, x]) => [enc(k), enc(x)]) };
    if (o instanceof Set) return { t: 'S', d: [...o].map(enc) };
    if (o instanceof WeakMap) return { t: 'W' };
    let t = 'O';
    if (i === 0) t = 'Game';
    else if (!plain(o)) {
      const name = nameOf.get(Object.getPrototypeOf(o).constructor);
      if (!name) throw new Error(`save: an object of an unknown kind (${o.constructor?.name})`);
      t = name;
    }
    return { t, d: fields(o) };
  });
  return JSON.stringify({ format: FORMAT, objs });
}

/**
 * Put a written-down game back into `game`: into the live objects (the game, its ship, its pilots, missions...),
 * so whatever's holding on to them (the screen, the sound) sees the loaded game.
 *
 * Forgiving of small changes to the game since the save was made (it's still in development, so a save won't
 * always load): game data that's gone, or a value that's now the wrong kind (a number where there's now a list,
 * say), leaves the field with its usual value; a kind of object the game no longer has comes back as plain data;
 * a field it can't write is skipped. Anything worse throws, and the game may then be half loaded: start again.
 */
export function restore(game: Game, text: string): void {
  const { format, objs } = JSON.parse(text) as { format: number; objs: Rec[] };
  if (format !== FORMAT) console.warn(`save: format ${format} (this game writes ${FORMAT}); trying anyway`);
  const kinds = classes(game);
  const fixed = fixedData();
  const GONE = Symbol('gone');
  // Unlocked achievements aren't the save's: they're kept, whatever was loaded.
  const have = game.achievements.have;
  const unlocked = game.achievements.unlocked;
  // The game's own parts (its ship, pilots, missions...) are loaded into, not replaced.
  const reuse = new Map<number, object>();
  for (const [k, e] of Object.entries(objs[0].d as Record<string, Enc>)) {
    const cur = (game as unknown as Record<string, unknown>)[k];
    if (!e || typeof e !== 'object' || !('$r' in e) || !cur || typeof cur !== 'object') continue;
    const kind = kinds.get(objs[e.$r].t);
    if (kind && cur instanceof kind.ctor) reuse.set(e.$r, cur);
  }
  const live: object[] = objs.map((r, i) => {
    if (i === 0) return game;
    const again = reuse.get(i);
    if (again) return again;
    switch (r.t) {
      case 'A':
        return [];
      case 'O':
        return {};
      case 'M':
        return new Map();
      case 'S':
        return new Set();
      case 'W':
        return new WeakMap();
    }
    const k = kinds.get(r.t);
    if (!k) {
      console.warn(`save: a kind of object the game no longer has (${r.t}): loaded as plain data`);
      return {};
    }
    return k.make();
  });
  const dec = (e: Enc): unknown => {
    if (e === null || typeof e !== 'object') return e;
    if ('$r' in e) return live[e.$r];
    if ('$a' in e) return e.$a.map(dec);
    if ('$o' in e) {
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(e.$o)) o[k] = dec(v);
      return o;
    }
    if ('$c' in e) {
      const c = fixed.byId.get(e.$c);
      if (!c) {
        console.warn(`save: game data that's no longer there (${e.$c})`);
        return GONE;
      }
      return c;
    }
    if ('$n' in e) return Number(e.$n);
    return undefined;
  };
  /** Would `v` do for a field that has `cur` now? (Same kind of thing, if there's anything there to compare.) */
  const fits = (cur: unknown, v: unknown) => {
    if (v === GONE) return false;
    if (cur === undefined || cur === null || v === undefined || v === null) return true;
    if (Array.isArray(cur) !== Array.isArray(v)) return false;
    return typeof cur === typeof v;
  };
  objs.forEach((r, i) => {
    const o = live[i];
    if (r.t === 'A') (o as unknown[]).push(...(r.d as Enc[]).map(dec).map((v) => (v === GONE ? undefined : v)));
    else if (r.t === 'M') {
      for (const [k, v] of r.d as [Enc, Enc][]) {
        const [dk, dv] = [dec(k), dec(v)];
        if (dk !== GONE && dv !== GONE) (o as Map<unknown, unknown>).set(dk, dv);
      }
    } else if (r.t === 'S') {
      for (const v of r.d as Enc[]) {
        const dv = dec(v);
        if (dv !== GONE) (o as Set<unknown>).add(dv);
      }
    } else if (r.t !== 'W') {
      const rec = o as Record<string, unknown>;
      for (const [k, v] of Object.entries(r.d as Record<string, Enc>)) {
        const dv = dec(v);
        if (!fits(rec[k], dv)) {
          console.warn(`save: ${r.t}.${k} left as it is (the saved value no longer fits)`);
          continue;
        }
        try {
          rec[k] = dv;
        } catch {
          console.warn(`save: ${r.t}.${k} can't be set: skipped`);
        }
      }
    }
  });
  game.achievements.have = have;
  game.achievements.unlocked = unlocked;
  // New ships made from here on are numbered after the ones that were loaded.
  pilotIdsFrom(Math.max(-1, ...game.pilots.list.map((p) => p.id)) + 1);
  game.sounds = [];
}

/** Squeezed (gzip) for storing, and back. */
async function squeeze(text: string): Promise<Blob> {
  return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
}
async function unsqueeze(b: Blob): Promise<string> {
  return new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

// ---------- the slots ----------

const INFO_KEY = 'asteroids-2000.slots';
const DB = 'asteroids-2000';
const STORE = 'saves';

/** The five slots' summaries (null: empty). */
export function slots(): (SlotInfo | null)[] {
  try {
    const s = JSON.parse(localStorage.getItem(INFO_KEY) ?? '[]') as (SlotInfo | null)[];
    return Array.from({ length: SLOTS }, (_, i) => s[i] ?? null);
  } catch {
    return Array(SLOTS).fill(null);
  }
}

function setInfo(slot: number, info: SlotInfo | null): void {
  const s = slots();
  s[slot] = info;
  try {
    localStorage.setItem(INFO_KEY, JSON.stringify(s));
  } catch {
    // No storage (private browsing): nothing's kept.
  }
}

function db(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
}

async function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await db();
  return new Promise((ok, fail) => {
    const req = run(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => ok(req.result as T);
    req.onerror = () => fail(req.error);
  }).finally(() => d.close()) as Promise<T>;
}

/** What the slot will show for the game as it is now. */
export function infoFor(game: Game): SlotInfo {
  return {
    mode: game.mode ?? 'manual',
    at: Date.now(),
    ship: game.ship.hullDef.name.replace(/\s+/g, ' ').trim(),
    station: game.station.name,
    creds: game.credits,
    played: game.playTime,
  };
}

/** Save the game into its slot. */
export async function save(game: Game): Promise<void> {
  if (game.slot < 0) return;
  const slot = game.slot;
  const info = infoFor(game);
  const data = await squeeze(serialize(game));
  await store('readwrite', (s) => s.put(data, slot));
  setInfo(slot, info);
}

/** Bytes a save takes (stored, squeezed). */
export async function savedSize(game: Game): Promise<number> {
  return (await squeeze(serialize(game))).size;
}

/** Load the game in `slot` (false: nothing there). */
export async function load(game: Game, slot: number): Promise<boolean> {
  const data = await store<Blob | undefined>('readonly', (s) => s.get(slot));
  if (!data) return false;
  restore(game, await unsqueeze(data));
  game.slot = slot;
  return true;
}

/** Empty a slot. */
export async function clear(slot: number): Promise<void> {
  setInfo(slot, null);
  await store('readwrite', (s) => s.delete(slot));
}
