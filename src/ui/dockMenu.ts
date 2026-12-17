// The full-screen station menu shown while docked (DESIGN §7.6).
// Sections: Armoury, Repair Bay, Shipyard, Job Centre, plus Undock. Keyboard first:
//   W/S or arrows move, A/D (←/→) jump between groups, Enter/Space chooses, Esc goes back.
// The Armoury and the Repair Bay put the ship in the middle with a box for each part pointing at it; the
// Job Centre lists the board on the left with the selected job in full on the right; the Shipyard is a list.

import { len } from '../core/vec';
import { JOB_REP, REPS } from '../data/reputation';
import { CARGO } from '../data/cargo';
import { SCANS } from '../data/anomalies';
import { HULLS, type HullDef } from '../data/hulls';
import { SHIP_SCALE } from '../data/shipDef';
import { WEAPON_ORDER, WEAPONS, ammoKind, type WeaponKind } from '../data/weapons';
import type { Game } from '../sim/game';
import type { Job } from '../sim/missions';
import { hullGeometry, type Nozzle, type ShapeLine } from '../sim/ship';
import { tuning } from '../sim/tuning';

/**
 * The job icons, drawn as line icons all the same size (the text symbols came from different fonts: the clock was
 * bigger than the others, and they sat at different heights). They take the colour of what they're in.
 */
const svg = (body: string) => `<svg class="jicon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const JOB_ICON = {
  time: svg('<circle cx="10" cy="11" r="7"/><path d="M10 7.5V11l2.5 2"/><path d="M8 2.5h4"/>'),
  // (The triangle and the cross as big as the clock's face, and on the same middle, so all three look one size.)
  warn: svg('<path d="M10 1.6 19.2 18.4H0.8Z"/><path d="M10 7.6v5.2"/><circle cx="10" cy="15.5" r="0.5"/>'),
  cant: svg('<path d="M3.5 4.5l13 13M16.5 4.5l-13 13"/>'),
};

interface Item {
  /** Plain text (list sections), worked out fresh each frame (prices change). */
  label: () => string;
  /** Markup for laid-out sections (refreshed each frame when it changes). */
  html?: () => string;
  enabled: () => boolean;
  /** Does the thing; returns the message to show. */
  run: () => string;
  /** Which part of the ship this item is about: highlighted on the diagram, and its box points at it. */
  part?: Part;
  /** Which hull this item sells, for the shipyard preview. */
  hull?: HullDef;
  /** Warning colour (a job too heavy for your ship; something broken). */
  warn?: () => boolean;
  /** A/D jump between groups (e.g. hardpoints, weapons, tools, ammo). */
  group?: string;
  /** Hidden and passed over (e.g. "keep in storage" when there's nothing to fit). */
  skip?: () => boolean;
  /** Shown in the note while it's selected. */
  info?: () => string;
  /** Which side of the ship diagram its box goes on. */
  side?: 'l' | 'r';
  /** Job Centre: the job it's about. */
  job?: Job;
  /** Job Centre: the job you hold (or giving it up). */
  held?: boolean;
}

/** A part of the ship picked out on the diagram: the hull, engine i, or hardpoint i. */
type Part = 'hull' | number | `hp${number}`;

/** A hardpoint as the diagram draws it. */
interface HardpointView {
  at: { x: number; y: number };
  kind?: WeaponKind;
  alive: boolean;
}

interface Section {
  name: string;
  blurb: string;
  items: Item[];
  /** Shown when the section has nothing in it yet. */
  empty?: string;
  /** Undock is a section-list entry that acts straight away. */
  action?: () => void;
  /** Only there sometimes (SAVE GAME: in a game that saves, manual or auto). */
  shown?: () => boolean;
  /** List sections: the shipyard's hull preview. */
  diagram?: 'shipyard';
  /** Laid-out sections. */
  layout?: 'armoury' | 'repair' | 'jobs';
  /**
   * Move by position on screen: up/down stay in a column, left/right go between columns (in this order),
   * and up/down off the end of a column go to the column above/below it, if any. Without it, up/down run through every item.
   */
  grid?: { order: string[]; below: Record<string, string>; above: Record<string, string> };
  /** Sections whose items depend on the ship rebuild them each time they're opened (and after each choice). */
  build?: () => Item[];
}

const KIND_COLORS: Record<string, string> = { DELIVERY: '#ff9ae0', 'HEAVY HAUL': '#ffb020', CAPTURE: '#46ff9a', SCAN: '#b080ff', BOUNTY: '#ff4656', POSSE: '#ffa040' };
const isPirateJob = (j: Job) => j.kind === 'bounty' || j.kind === 'posse';
const kindTag = (type: string) => `<span class="tag ktag" style="color:${KIND_COLORS[type]};text-shadow:0 0 6px ${KIND_COLORS[type]}">${type}</span>`;
const km = (d: number) => `${(d / 1000).toFixed(1)}K wu`;
/** The menu's design size: it's scaled to fit the window from this. */
const DESIGN_W = 1600;
const DESIGN_H = 900;

export class DockMenu {
  private el: HTMLDivElement;
  private nav: HTMLDivElement;
  private title: HTMLDivElement;
  private blurb: HTMLDivElement;
  private list: HTMLDivElement;
  private content: HTMLDivElement;
  private layout: HTMLDivElement;
  private note: HTMLDivElement;
  private status: HTMLDivElement;
  private heading: HTMLDivElement;
  private keys: HTMLDivElement;
  private diagram: HTMLCanvasElement;
  private sections: Section[];
  private sec = 0;
  private item = 0;
  /** The element for each item of the open section. */
  private els: HTMLElement[] = [];
  /** 'nav' = choosing a section; 'items' = inside a section. */
  private focus: 'nav' | 'items' = 'nav';
  private open = false;
  /** Armoury: just bought something, now choosing a hardpoint for it (`back`: the item to return to). */
  private fitting: { id: number; kind: WeaponKind; back: number; stored?: boolean } | null = null;
  /** Set by an item's run() to choose where the selection goes after the section rebuilds. */
  private nextSelect: number | null = null;
  /** When the mouse last really moved: hover only selects after real movement, so a resting pointer can't steal the keyboard selection. */
  private lastMouseMove = 0;
  private hovering = () => performance.now() - this.lastMouseMove < 150;

  /** True while a menu over it (the pause menu) has the keys. */
  covered = false;

  /** `onSave`: save the game (SAVE GAME: in a manual-save game, and an auto-save one, to save again before leaving). */
  constructor(private game: Game, private onClose: () => void, private onSave: () => Promise<boolean>) {
    this.el = document.getElementById('dock') as HTMLDivElement;
    const q = <T extends Element>(s: string) => this.el.querySelector(s) as T;
    this.nav = q('.nav');
    this.title = q('.section-title');
    this.blurb = q('.blurb');
    this.list = q('.items');
    this.content = q('.content');
    this.layout = q('.layout');
    this.note = q('.note');
    this.status = q('.status');
    this.heading = q('.title');
    this.keys = q('.keys');
    this.diagram = q('canvas.diagram');

    this.sections = [
      {
        name: 'ARMOURY',
        blurb: 'Your hardpoints and what is on each (ENTER swaps in what you own). Anything you buy can be fitted straight away, or kept in storage.',
        layout: 'armoury',
        // The left hardpoints sit over the weapons shelf, the right ones over the ammo; the tools shelf is under the ship.
        grid: { order: ['hp-l', 'hp-r', 'weapons', 'tools', 'ammo'], below: { 'hp-l': 'weapons', 'hp-r': 'ammo' }, above: { weapons: 'hp-l', tools: 'hp-r', ammo: 'hp-r' } },
        items: [],
        build: () => this.armouryItems(),
      },
      {
        name: 'REPAIR BAY',
        blurb: 'Everything that needs fixing, and where it is on the ship. The shield restores on its own while you are docked.',
        layout: 'repair',
        items: [],
        empty: 'ALL SYSTEMS OK: NOTHING TO REPAIR',
        build: () => this.repairItems(),
      },
      {
        name: 'SHIPYARD',
        blurb: 'New hulls, drawn to scale. A new hull comes fully repaired; your old one is not traded in.',
        diagram: 'shipyard',
        items: HULLS.map((h) => ({
          hull: h,
          label: () => `${h.name}  —  ${this.game.ship.hullDef === h ? 'CURRENT' : `${h.price} CREDS`}`,
          enabled: () => this.game.ship.hullDef !== h && this.game.credits >= h.price,
          run: () => {
            if (this.game.ship.hullDef === h) return 'YOU ARE FLYING THIS HULL';
            return this.game.buyHull(h.id) ? `NOW FLYING ${h.name.replace(/\s+/g, ' ')}` : 'NOT ENOUGH CREDS';
          },
        })),
      },
      {
        name: 'JOB CENTRE',
        blurb: 'You can hold one job at a time. It is delivered when you dock at its destination.',
        layout: 'jobs',
        items: [],
        empty: 'NO JOBS RIGHT NOW',
        build: () => this.jobItems(),
      },
      { name: 'SAVE GAME', blurb: '', items: [], shown: () => this.game.mode === 'manual' || this.game.mode === 'auto', action: () => this.saveGame() },
      { name: 'UNDOCK', blurb: '', items: [], action: () => this.game.undock() },
    ];

    this.sections.forEach((s, i) => {
      const b = document.createElement('button');
      b.textContent = s.name;
      b.addEventListener('mouseenter', () => this.focus === 'nav' && !this.fitting && this.hovering() && this.selectSection(i));
      b.addEventListener('click', () => {
        if (this.fitting) return;
        this.selectSection(i);
        this.enter();
      });
      this.nav.appendChild(b);
    });

    window.addEventListener('pointermove', (e) => {
      if (e.movementX || e.movementY) this.lastMouseMove = performance.now();
    });

    // Capture phase, so menu keys never reach the flight controls while it's open.
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.open || this.covered) return;
        const k = e.code;
        const up = k === 'KeyW' || k === 'ArrowUp';
        const down = k === 'KeyS' || k === 'ArrowDown';
        const left = k === 'KeyA' || k === 'ArrowLeft';
        const right = k === 'KeyD' || k === 'ArrowRight';
        const go = k === 'Enter' || k === 'Space';
        const esc = k === 'Escape';
        if (!(up || down || left || right || go || esc)) return;
        // ESC on the section list: the pause menu's (main.ts).
        if (esc && this.focus === 'nav' && !this.fitting) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.focus === 'nav') {
          if (up) this.selectSection(this.nextShown(-1));
          if (down) this.selectSection(this.nextShown(1));
          if ((go || right) && !e.repeat) this.enter();
          return;
        }
        if (up) this.step(-1);
        if (down) this.step(1);
        if (go && !e.repeat) this.choose(this.item);
        if (this.fitting) {
          if (right) this.jumpGroup(1);
          if (left) this.jumpGroup(-1);
          if (esc && !e.repeat) this.keepInStorage();
          return;
        }
        if (right) this.jumpGroup(1);
        if (left && !this.jumpGroup(-1)) this.leaveItems();
        if (esc) this.leaveItems();
      },
      { capture: true },
    );
  }

  /** The next section up or down the list that's there. */
  private nextShown(d: number): number {
    const n = this.sections.length;
    let i = this.sec;
    do i = (i + d + n) % n;
    while (this.sections[i].shown && !this.sections[i].shown!() && i !== this.sec);
    return i;
  }

  /** A line in the station's message list (GAME SAVED). */
  notice(text: string): void {
    if (this.open) this.note.appendChild(Object.assign(document.createElement('div'), { textContent: text }));
  }

  private saveGame(): void {
    this.onSave().then((ok) => this.notice(ok ? 'GAME SAVED' : 'THE GAME COULD NOT BE SAVED'));
  }

  /** Scale the menu (laid out for DESIGN_W × DESIGN_H) to fit the window, filling it: the layout stretches to the window's shape. */
  private fit(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w === this.fitW && h === this.fitH) return;
    this.fitW = w;
    this.fitH = h;
    const z = Math.min(1.35, Math.max(0.5, Math.min(w / DESIGN_W, h / DESIGN_H)));
    Object.assign(this.el.style, { width: `${w / z}px`, height: `${h / z}px`, transform: `scale(${z})` });
  }
  private fitW = 0;
  private seenJob: Job | null = null;
  private fitH = 0;

  /** Call every frame: shows/hides with the docked state and refreshes prices, status and diagrams. */
  /** `allowed`: false while the start menu is up (your ship is parked in a port then, but you're not there). */
  update(allowed = true): void {
    const docked = allowed && this.game.docked && !this.game.gameOver;
    if (docked !== this.open) {
      this.open = docked;
      this.el.hidden = !docked;
      if (docked) {
        this.focus = 'nav';
        this.fitting = null;
        this.selectSection(0);
        this.heading.textContent = `${this.game.station.name} // DOCKED`;
        // Just delivered (or failed) a job? Say so.
        this.note.replaceChildren(
          ...this.game.missions.notices.map((n) => Object.assign(document.createElement('div'), { textContent: n.text })),
        );
      } else this.onClose();
    }
    if (!docked) return;
    this.fit();
    this.sections.forEach((sec, i) => ((this.nav.children[i] as HTMLElement).hidden = !!sec.shown && !sec.shown()));
    const s = this.game.ship;
    const shield = Math.floor((s.shield / tuning.shield.max) * 100);
    const hull = Math.floor((s.hull / tuning.hull.max) * 100);
    this.status.innerHTML =
      `<span class="creds">CREDS ${this.game.credits}</span>` +
      `<span class="shield">SHIELD ${shield}%${shield < 100 ? ' (RESTORING)' : ''}</span>` +
      `<span class="hull">HULL ${hull}%</span>`;
    const sec = this.sections[this.sec];
    // The held job changed from outside the menu (the dev job window): show it.
    if (this.game.missions.active !== this.seenJob) {
      this.seenJob = this.game.missions.active;
      if (sec.layout === 'jobs') this.rebuild(this.item);
    }
    sec.items.forEach((it, i) => {
      const el = this.els[i];
      if (!el) return;
      if (it.html) {
        const h = it.html();
        if (el.dataset.html !== h) {
          el.dataset.html = h;
          el.innerHTML = h;
        }
      } else el.textContent = it.label();
      el.classList.toggle('disabled', !it.enabled());
      el.classList.toggle('warn', !!it.warn?.());
      el.classList.toggle('skip', !!it.skip?.());
    });
    this.layout.classList.toggle('fitting', !!this.fitting);
    this.keys.innerHTML = this.keyHelp().join(' &nbsp;·&nbsp; ');
    if (sec.diagram === 'shipyard') this.drawShipyard();
    if (sec.layout === 'armoury' || sec.layout === 'repair') this.drawShipLayout();
    if (sec.layout === 'jobs') this.drawJobDetail();
  }

  private keyHelp(): string[] {
    const sec = this.sections[this.sec];
    if (this.focus === 'nav') return ['W / S SELECT', 'ENTER CHOOSE', 'ESC PAUSE'];
    if (this.fitting) return ['W / S / A / D CHOOSE A HARDPOINT', 'ENTER FIT', `ESC ${this.fitting.stored ? 'LEAVE' : 'KEEP'} IN STORAGE`];
    if (sec.layout === 'armoury') return ['W / S UP AND DOWN', 'A / D LEFT AND RIGHT', 'ENTER BUY OR SWAP', 'ESC BACK'];
    if (sec.layout === 'repair') return ['W / S SELECT', 'ENTER REPAIR', 'ESC BACK'];
    if (sec.layout === 'jobs') return ['W / S SELECT', 'ENTER TAKE JOB', 'ESC BACK'];
    return ['W / S SELECT', 'ENTER CHOOSE', 'ESC BACK'];
  }

  // ---------- Armoury ----------

  /** Hardpoint boxes (with "keep in storage"), then the weapons, tools and ammo shelves. */
  private armouryItems(): Item[] {
    const game = this.game;
    const lo = game.loadout;
    const ship = game.ship;
    const sides = sidesOf(ship.hardpoints.map((p) => p.y));
    const items: Item[] = ship.hardpoints.map((_, i) => ({
      group: 'hp',
      part: `hp${i}` as const,
      side: sides[i],
      label: () => '',
      warn: () => !ship.hardpointAlive[i],
      html: () => {
        const kind = lo.kindOn(i);
        const def = kind && WEAPONS[kind];
        const head = `<div class="hd"><span class="num">${i + 1}</span>${kind ? weaponIcon(kind) : ''}<span class="grow ${kind ? 'white' : 'mute'}">${def ? def.name : '— EMPTY —'}</span></div>`;
        if (this.fitting) {
          const what = kind ? ` · ${def!.name} → STORAGE` : '';
          return `${head}<div class="ft gold"><span>FIT HERE${what}</span></div>`;
        }
        const ak = def && def.ammo ? ammoKind(kind!) : null;
        const ammo = ak ? lo.ammo[ak] : null;
        const state = !ship.hardpointAlive[i]
          ? '<span class="red">DESTROYED: REPAIR BAY</span>'
          : ammo === null
            ? `<span class="mute">${kind ? 'NO AMMO NEEDED' : ''}</span>`
            : ammo === 0
              ? '<span class="red">NO AMMO</span>'
              : `<span class="cyan">AMMO ${ammo}</span>`;
        const pack = ak && game.ammoOffer(ak);
        const bar = ammo !== null && pack ? `<div class="bar ${ammo === 0 ? 'red' : ''}"><i style="width:${Math.min(100, (ammo / (pack.pack * 3)) * 100)}%"></i></div>` : '';
        return `${head}<div class="ft">${state}<span class="mute">ENTER: SWAP</span></div>${bar}`;
      },
      enabled: () => true,
      run: () => {
        if (this.fitting) {
          const f = this.fitting;
          const old = lo.fit(i, f.id);
          this.fitting = null;
          this.nextSelect = f.back;
          return `${WEAPONS[f.kind].name} FITTED TO HARDPOINT ${i + 1}${old ? `; ${WEAPONS[old.kind].name} TO STORAGE` : ''}`;
        }
        lo.cycleFit(i);
        const kind = lo.kindOn(i);
        return `HARDPOINT ${i + 1}: ${kind ? WEAPONS[kind].name : 'EMPTY'}`;
      },
    }));
    // Storage: a box under the right-hand hardpoints, a row for each kind of thing in it. Choose one, then where to put it.
    const counts = new Map<WeaponKind, number>();
    for (const it of lo.stored()) counts.set(it.kind, (counts.get(it.kind) ?? 0) + 1);
    for (const [kind, n] of [...counts].sort((x, y) => WEAPON_ORDER.indexOf(x[0]) - WEAPON_ORDER.indexOf(y[0]))) {
      items.push({
        group: 'store',
        side: 'r',
        label: () => '',
        html: () => `${weaponIcon(kind, 22)}<span class="grow small">${WEAPONS[kind].name}${n > 1 ? ` ×${n}` : ''}</span><span class="tiny mute">ENTER: FIT</span>`,
        info: () => `${WEAPONS[kind].name}: CHOOSE IT, THEN WHICH HARDPOINT TO PUT IT ON`,
        enabled: () => true,
        run: () => {
          const it = lo.stored().find((x) => x.kind === kind);
          if (!it) return '';
          this.fitting = { id: it.id, kind, back: this.item, stored: true };
          this.nextSelect = 0;
          return `CHOOSE WHERE TO PUT THE ${WEAPONS[kind].name}`;
        },
      });
    }
    // While fitting: leave it (or keep the new one) in storage.
    items.push({
      group: 'hp',
      side: 'r',
      label: () => '',
      html: () => `<span class="small gold">${this.fitting?.stored ? 'LEAVE IT IN STORAGE' : 'KEEP IT IN STORAGE'} (ESC)</span>`,
      skip: () => !this.fitting,
      enabled: () => true,
      run: () => this.keepInStorage(true),
    });
    const shopItem = (kind: WeaponKind, group: string): Item => {
      const def = WEAPONS[kind];
      return {
        group,
        label: () => '',
        html: () => `${weaponIcon(kind, 22)}<span class="grow small">${def.name}</span><span class="tiny mute">${lo.owned(kind) ? `OWN ${lo.owned(kind)}` : ''}</span><span class="small gold">${game.weaponPrice(kind)}</span>`,
        info: () => `${def.name}: ${def.blurb.toUpperCase()}`,
        enabled: () => game.credits >= game.weaponPrice(kind),
        run: () => {
          if (!game.buyWeapon(kind)) return 'NOT ENOUGH CREDS';
          const it = lo.items[lo.items.length - 1];
          this.fitting = { id: it.id, kind, back: this.item };
          this.nextSelect = 0;
          return `${def.name} BOUGHT: CHOOSE A HARDPOINT TO FIT IT TO`;
        },
      };
    };
    for (const k of WEAPON_ORDER) if (WEAPONS[k].weapon) items.push(shopItem(k, 'weapons'));
    for (const k of WEAPON_ORDER) if (!WEAPONS[k].weapon) items.push(shopItem(k, 'tools'));
    for (const kind of WEAPON_ORDER) {
      // One line per kind of ammo (the cannon's also feeds the rapid cannon).
      const offer = game.ammoOffer(kind);
      if (!offer || ammoKind(kind) !== kind) continue;
      const users = WEAPON_ORDER.filter((k) => WEAPONS[k].ammo && ammoKind(k) === kind);
      const owned = () => users.some((k) => lo.owned(k));
      const def = WEAPONS[kind];
      items.push({
        group: 'ammo',
        label: () => '',
        html: () => {
          const have = lo.ammo[kind];
          const max = game.ammoMax(kind);
          const line = owned() ? `<span class="${have === 0 ? 'red' : 'cyan'}">YOU HAVE ${have}${max < Infinity ? ` OF ${max}` : ''}${have >= max ? ' (FULL)' : ''}</span>` : 'NOTHING YOU OWN USES THESE';
          return `<div class="grow"><div class="hd"><span class="grow small">${def.short} AMMO <span class="mute">+${offer.pack}</span></span><span class="small gold">${offer.price}</span></div><div class="tiny" style="margin-top:3px">${line}</div></div>`;
        },
        info: () => `${def.short} AMMO: FOR ${users.map((k) => WEAPONS[k].name).join(' AND ')}`,
        enabled: () => owned() && lo.ammo[kind] < game.ammoMax(kind) && game.credits >= Math.ceil((offer.price * Math.min(offer.pack, game.ammoMax(kind) - lo.ammo[kind])) / offer.pack),
        run: () => {
          const before = lo.ammo[kind];
          if (game.buyAmmo(kind)) return `BOUGHT ${lo.ammo[kind] - before} ${def.short} AMMO`;
          if (!owned()) return 'YOU OWN NOTHING THAT USES THESE';
          return lo.ammo[kind] >= game.ammoMax(kind) ? `${def.short} AMMO FULL` : 'NOT ENOUGH CREDS';
        },
      });
    }
    return items;
  }

  /** Not fitting it after all: the new item stays in storage. */
  private keepInStorage(fromRun = false): string {
    const f = this.fitting;
    if (!f) return '';
    this.fitting = null;
    const msg = `${WEAPONS[f.kind].name} ${f.stored ? 'LEFT' : 'KEPT'} IN STORAGE`;
    if (fromRun) {
      this.nextSelect = f.back;
      return msg;
    }
    this.rebuild(f.back);
    this.note.textContent = msg;
    return msg;
  }

  // ---------- Repair Bay ----------

  /** A box for each thing that needs repairing, on the side of the ship it's on. */
  private repairItems(): Item[] {
    const game = this.game;
    const ship = game.ship;
    const t = tuning.station;
    const items: Item[] = [];
    const card = (name: string, state: string, body: string, cost: string) =>
      `<div class="hd"><span class="grow">${name}</span>${state}</div>${body}<div class="ft"><span class="mute">ENTER: REPAIR</span><span class="gold">${cost}</span></div>`;
    if (ship.hull < tuning.hull.max) {
      items.push({
        part: 'hull',
        side: 'r',
        label: () => '',
        warn: () => true,
        html: () => {
          const q = game.hullRepairQuote();
          const pct = Math.floor((ship.hull / tuning.hull.max) * 100);
          const col = pct > 60 ? '' : pct > 30 ? 'amber' : 'red';
          const cost = q.amount >= q.damage ? `${q.cost} CREDS` : q.amount <= 0 ? `${q.fullCost} CREDS` : `+${Math.round((q.amount / tuning.hull.max) * 100)}% FOR ${q.cost} (FULL ${q.fullCost})`;
          return card('HULL', `<span class="${col || 'cyan'}">${pct}%</span>`, `<div class="bar ${col}"><i style="width:${pct}%"></i></div><div class="tiny mute" style="margin-top:6px">${t.hullRepairPerPoint} CREDS PER POINT</div>`, cost);
        },
        enabled: () => game.hullRepairQuote().amount > 0,
        run: () => {
          const q = game.hullRepairQuote();
          if (q.damage <= 0) return 'HULL IS UNDAMAGED';
          if (q.amount <= 0) return 'NOT ENOUGH CREDS';
          const full = q.amount >= q.damage;
          game.repairHull();
          return full ? 'HULL FULLY REPAIRED' : 'HULL PARTLY REPAIRED';
        },
      });
    }
    const hpSides = sidesOf(ship.hardpoints.map((p) => p.y));
    ship.hardpoints.forEach((_, i) => {
      if (ship.hardpointAlive[i]) return;
      items.push({
        part: `hp${i}`,
        side: hpSides[i],
        label: () => '',
        warn: () => true,
        html: () => {
          const kind = game.loadout.kindOn(i);
          return card(`HARDPOINT ${i + 1}`, '<span class="red">DESTROYED</span>', `<div class="tiny mute" style="margin-top:5px">${kind ? `${WEAPONS[kind].name} OFFLINE` : 'EMPTY'}</div>`, `${t.hardpointRepairCost} CREDS`);
        },
        enabled: () => game.credits >= t.hardpointRepairCost,
        run: () => (game.repairHardpoint(i) ? `HARDPOINT ${i + 1} REPAIRED` : 'NOT ENOUGH CREDS'),
      });
    });
    const engSides = sidesOf(ship.nozzles.map((n) => n.at.y));
    ship.nozzles.forEach((n, i) => {
      if (ship.engineAlive[i]) return;
      items.push({
        part: i,
        side: engSides[i],
        label: () => '',
        warn: () => true,
        html: () => card(n.name, '<span class="red">DESTROYED</span>', '', `${game.engineRepairCost(i)} CREDS`),
        enabled: () => game.credits >= game.engineRepairCost(i),
        run: () => (game.repairEngine(i) ? `${n.name} REPAIRED` : 'NOT ENOUGH CREDS'),
      });
    });
    // Balance the two columns: centre-line parts (sidesOf) already go to the shorter side; even them up further if one side is much longer.
    const L = items.filter((it) => it.side === 'l');
    const R = items.filter((it) => it.side === 'r');
    while (R.length > L.length + 2) L.push(Object.assign(R.pop()!, { side: 'l' as const }));
    while (L.length > R.length + 2) R.push(Object.assign(L.pop()!, { side: 'r' as const }));
    return items;
  }

  // ---------- Job Centre ----------

  /** The job you hold (and giving it up), then this station's board. */
  private jobItems(): Item[] {
    const game = this.game;
    const ms = game.missions;
    const items: Item[] = [];
    const job = ms.active;
    if (job) {
      items.push({
        group: 'held',
        job,
        held: true,
        label: () => '',
        html: () => {
          const p = ms.parts(job);
          const st = ms.status(job);
          return `<span class="tag gold" style="width:96px;text-align:center">YOUR JOB</span><div class="grow jtext"><div>${isPirateJob(job) ? ms.title(job) : (ms.destination()?.name ?? '')}</div><div class="tiny mute" style="margin-top:3px">${p.what}</div></div>${st ? `<span class="small ${st.warn ? 'red' : 'white'}">${st.text}</span>` : ''}<span class="gold jpay">${job.pay}</span>`;
        },
        enabled: () => true,
        run: () => `${this.nextStep(job)}`,
      });
      const fines = () => job.traits.some((t) => t.kind === 'timed' && t.onExpire === 'fine' && !t.expired);
      items.push({
        group: 'held',
        job,
        held: true,
        label: () => '',
        warn: fines,
        html: () => `<span style="width:96px"></span><span class="grow">ABANDON JOB</span>${fines() ? `<span class="small red">${ms.parts(job).fine} CREDS FINE</span>` : '<span class="small mute">NO FINE</span>'}`,
        enabled: () => true,
        run: () => ms.abandon(),
      });
    }
    for (const j of ms.board(game.station)) {
      items.push({
        group: 'board',
        job: j,
        label: () => '',
        html: () => {
          const p = ms.parts(j);
          // One fixed slot each, so they line up down the list (\ufe0e: drawn as text, not as an emoji).
          const slot = (on: boolean, cls: string, icon: string) => `<span class="${on ? cls : ''}">${on ? icon : ''}</span>`;
          const icons = slot(!!p.time, 'white', JOB_ICON.time) + slot(p.warnings.length > 0, 'amber', JOB_ICON.warn) + slot(!!ms.blocker(j), 'red', JOB_ICON.cant);
          return `${kindTag(p.type)}<div class="grow jtext"><div>${isPirateJob(j) ? km(len(game.space.delta(game.station.pos, j.pickup!))) : j.stops.map((id) => game.stationById(id).name).join(' → ')}</div><div class="tiny mute" style="margin-top:3px">${p.what}</div></div><span class="jicons">${icons}</span><span class="gold jpay">${j.pay}</span>`;
        },
        enabled: () => !ms.active && !ms.blocker(j),
        warn: () => !!ms.weight(j)?.warn,
        run: () => {
          if (ms.active) return 'FINISH OR ABANDON YOUR CURRENT JOB FIRST';
          const why = ms.blocker(j);
          if (why) return `CAN'T TAKE THIS JOB: ${why}`;
          if (!ms.accept(game.station, j)) return 'JOB NO LONGER AVAILABLE';
          this.nextSelect = 0;
          return `JOB TAKEN: ${this.nextStep(j)}`;
        },
      });
    }
    return items;
  }

  /** What to do next on a held job, in words. */
  private nextStep(j: Job): string {
    const to = this.game.missions.destination()?.name ?? '';
    const name = CARGO[j.cargo].name;
    if (j.kind === 'bounty') return 'FIND THE PIRATES IN THE MARKED AREA AND DESTROY THEM. THE KILLING SHOT GETS THE BOUNTY; MORE THAN HALF THE DAMAGE, HALF OF IT';
    if (j.kind === 'posse') return 'YOUR POSSE WAITS OUTSIDE. GO WITH THEM TO THE MARKED AREA AND JOIN THE FIGHT: BEING IN IT PAYS';
    if (j.kind === 'scan' && !j.scanned) return `FIND THE ${SCANS[j.scan!].name}, KEEP THE SCANNER POINTED AT IT AND SCAN. THEN DOCK AT ${to}`;
    if (j.kind === 'capture' && !j.grappled) return `FIND THE ${name}, GRAPPLE IT WITH THE TRACTOR BEAM, DOCK AT ${to} WITH IT`;
    if (CARGO[j.cargo].towed && j.kind !== 'scan') return `THE ${name} IS ON YOUR GRAPPLE. DOCK AT ${to} WITH IT`;
    return `DELIVER TO ${to}`;
  }

  /** The right-hand panel: everything about the selected job. */
  private drawJobDetail(): void {
    const panel = this.layout.querySelector('.jdetail') as HTMLDivElement | null;
    if (!panel) return;
    const items = this.sections[this.sec].items;
    const it = this.focus === 'items' ? items[this.item] : items[0];
    const job = it?.job;
    const set = (sel: string, h: string) => {
      const el = panel.querySelector(sel) as HTMLElement;
      if (el.dataset.html !== h) {
        el.dataset.html = h;
        el.innerHTML = h;
      }
    };
    panel.style.visibility = job ? '' : 'hidden';
    if (!job) return;
    const g = this.game;
    const ms = g.missions;
    const p = ms.parts(job);
    const held = !!it.held;
    const to = job.stops.map((id) => g.stationById(id).name).join(' → ');
    const dev = g.devView ? `<span class="small mute" style="margin-right:16px">DEV: REP +${job.rep} · NEEDS ${job.minRep} (HAVE ${Math.round(ms.standing(job))}, ${REPS[JOB_REP[job.kind]].name} ×${tuning.missions.repMatch})</span>` : '';
    set('.jhead', `${held ? '<span class="tag gold">YOUR JOB</span>' : ''}${kindTag(p.type)}<span class="white big grow">${isPirateJob(job) ? p.what : `${p.what} → ${to}`}</span>${dev}<span class="gold big">${job.pay} CREDS</span>`);
    // Route: each step, ticked off once done (for the job you hold).
    const from = g.stationById(job.from);
    const steps: [string, boolean][] = [];
    if (job.pickup) {
      const done = job.kind === 'scan' ? job.scanned : job.grappled;
      const out = `<span class="mute">· ${km(Math.hypot(g.space.delta(from.pos, job.pickup).x, g.space.delta(from.pos, job.pickup).y))} OUT</span>`;
      if (isPirateJob(job)) {
        const left = job.wanted!.filter((w) => !w.done).length;
        if (job.kind === 'posse') steps.push([`LAUNCH: YOUR POSSE OF ${job.posse!.length} WAITS OUTSIDE`, held]);
        steps.push([`GO TO THE PIRATE AREA ${out}`, held && !!job.spawned]);
        steps.push([job.kind === 'posse' ? 'JOIN THE FIGHT (FIRE ON THEM, CLOSE BY)' : `DESTROY ${job.wanted!.length === 1 ? 'IT' : 'THEM'}${held && left < job.wanted!.length ? ` <span class="mute">· ${left} LEFT</span>` : ''}`, held && (job.kind === 'posse' ? !!job.involved : left === 0)]);
      } else {
        steps.push([`GO TO THE ${p.what} ${out}`, held && done]);
        steps.push([job.kind === 'scan' ? 'SCAN IT' : 'GRAPPLE IT', held && done]);
      }
    }
    job.stops.forEach((id, i) => {
      const verb = job.pickup ? 'DOCK AT' : CARGO[job.cargo].towed ? 'TOW IT TO' : 'CARRY IT TO';
      steps.push([`${verb} ${g.stationById(id).name}`, held && i < job.next]);
    });
    const w = ms.weight(job);
    set(
      '.jroute',
      `<div class="sec">ROUTE</div>${steps.map(([s, done], i) => `<div class="small" style="margin-bottom:8px">${done ? '<span class="green">✓</span>' : i + 1} &nbsp;${s}</div>`).join('')}` +
        `<div class="small mute" style="margin-top:4px">TOTAL ${km(job.distance)}${w && !w.warn ? ` · WEIGHT ${w.mass} (YOUR SHIP ${w.ship})` : ''}</div>`,
    );
    const st = held ? ms.status(job) : null;
    const time = p.time
      ? `<div style="display:flex;gap:40px"><div class="kv"><span class="k">${held ? 'TIME LEFT' : 'LIMIT'}</span><span class="white big">${held ? (st ? `<span class="${st.warn ? 'red' : 'white'}">${st.text}</span>` : '<span class="green">DONE</span>') : p.time}</span></div><div class="kv"><span class="k">IF YOU RUN OUT</span><span class="${p.lateFails ? 'red' : 'amber'}">${p.ifLate}</span></div></div>`
      : '<span class="small mute">NONE</span>';
    const cover = !held && p.fine && g.credits < p.fine;
    const share = job.wanted?.[0]?.share ?? 0;
    const contract = job.kind === 'bounty'
      ? `<div class="small white">PAID ON THE SPOT, FOR EACH PIRATE: ${share} CREDS FOR THE KILLING SHOT, ${Math.round(share / 2)} FOR MORE THAN HALF ITS DAMAGE.</div><div class="small mute" style="margin-top:6px">NO TIME LIMIT. NO FINE.</div>`
      : job.kind === 'posse'
        ? `<div class="small white">${job.pay} CREDS WHEN THE LAST PIRATE GOES, IF YOU WERE IN THE FIGHT (FIRED ON THEM, CLOSE BY).</div><div class="small mute" style="margin-top:6px">NO TIME LIMIT. NO FINE.</div>`
        : p.fine
      ? `<div class="small red">FINED ${p.fine} CREDS IF LATE, OR IF YOU ABANDON IT.</div><div class="small ${cover ? 'red' : 'mute'}" style="margin-top:6px">YOU NEED ${p.fine} CREDS TO TAKE IT.</div>`
      : `<div class="small mute">NO FINE.${p.time ? (p.lateFails ? ' OUT OF TIME: NO PAY.' : ` LATE: ${p.ifLate}.`) : ''}</div>`;
    const warns = p.warnings.length ? p.warnings.map((x) => `<div class="small amber" style="margin-bottom:5px">⚠ ${x.text}${x.detail ? `<span class="mute"> · ${x.detail}</span>` : ''}</div>`).join('') : '<span class="small mute">NONE</span>';
    const blocked = ms.blocker(job);
    const kit = p.needs ? `<div class="small ${!held && blocked?.includes(p.needs) ? 'red' : 'green'}">${!held && blocked?.includes(p.needs) ? `✕ ${p.needs}: NOT FITTED` : `✓ ${p.needs} FITTED`}</div>` : '';
    // Locked: not enough reputation for it yet (the amounts are hidden).
    const rep = !held && ms.standing(job) < job.minRep ? '<div class="small red" style="margin-top:5px">✕ MORE REPUTATION</div>' : '';
    const needs = kit || rep ? kit + rep : '<span class="small mute">NOTHING SPECIAL</span>';
    set('.jtime', `<div class="sec">TIME LIMIT</div>${time}`);
    set('.jcontract', `<div class="sec">CONTRACT</div>${contract}`);
    set('.jwarn', `<div class="sec">WARNINGS</div>${warns}`);
    set('.jneeds', `<div class="sec">NEEDS</div>${needs}`);
    const foot = held
      ? `<span class="small gold grow">NEXT: ${this.nextStep(job)}</span>`
      : `<span class="grow"></span><span class="btn ${ms.active || blocked ? 'off' : ''}">${ms.active ? 'FINISH YOUR JOB FIRST' : blocked ? "CAN'T TAKE IT YET" : 'ENTER  TAKE JOB'}</span>`;
    set('.jfoot', foot);
    this.drawRouteMap(panel.querySelector('canvas.map') as HTMLCanvasElement, job, held);
  }

  /** A little map: this station, the job's pickup and stops, and the way between them. */
  private drawRouteMap(c: HTMLCanvasElement, job: Job, held: boolean): void {
    const g = this.game;
    const { w, h, ctx } = fitCanvas(c);
    const here = g.station.pos;
    const pickupLeft = job.pickup && !(isPirateJob(job) ? false : job.kind === 'scan' ? job.scanned : job.grappled);
    const way = [here, ...(job.pickup && (!held || pickupLeft) ? [job.pickup] : []), ...job.stops.slice(held ? job.next : 0).map((id) => g.stationById(id).pos)];
    const rel = way.map((p) => g.space.delta(here, p));
    const xs = rel.map((p) => p.x);
    const ys = rel.map((p) => p.y);
    const ext = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 2000) * 0.65;
    const S = Math.min(w, h) / 2 / ext;
    const mx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const my = (Math.min(...ys) + Math.max(...ys)) / 2;
    const P = (p: { x: number; y: number }) => [w / 2 + (p.x - mx) * S, h / 2 + (p.y - my) * S] as const;
    ctx.strokeStyle = '#1a2a4a';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 30) ctx.strokeRect(x, -1, 0, h + 2);
    for (let y = 0; y < h; y += 30) ctx.strokeRect(-1, y, w + 2, 0);
    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.textAlign = 'center';
    for (const s of g.stations) {
      const [x, y] = P(g.space.delta(here, s.pos));
      if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
      const on = s === g.station || job.stops.includes(s.id);
      const col = s === g.station ? '#39f6ff' : on ? '#ffd25a' : '#6a2a5a';
      ctx.strokeStyle = ctx.fillStyle = ctx.shadowColor = col;
      ctx.shadowBlur = on ? 8 : 0;
      ctx.beginPath();
      ctx.arc(x, y, on ? 6 : 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillText(s === g.station ? `${s.name} (HERE)` : s.name, x, y - 11);
    }
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = ctx.shadowColor = '#ffd25a';
    ctx.shadowBlur = 6;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    rel.forEach((p, i) => (i ? ctx.lineTo(...P(p)) : ctx.moveTo(...P(p))));
    ctx.stroke();
    ctx.setLineDash([]);
    // Chevrons along each leg (two short lines), pointing the way to go.
    ctx.lineWidth = 1.5;
    for (let i = 1; i < rel.length; i++) {
      const [ax, ay] = P(rel[i - 1]);
      const [bx, by] = P(rel[i]);
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 30) continue;
      const ux = (bx - ax) / len;
      const uy = (by - ay) / len;
      for (const t of len > 140 ? [0.35, 0.7] : [0.55]) {
        const x = ax + (bx - ax) * t;
        const y = ay + (by - ay) * t;
        ctx.beginPath();
        ctx.moveTo(x - ux * 4 - uy * 5, y - uy * 4 + ux * 5);
        ctx.lineTo(x + ux * 3, y + uy * 3);
        ctx.lineTo(x - ux * 4 + uy * 5, y - uy * 4 - ux * 5);
        ctx.stroke();
      }
    }
    if (job.pickup && (!held || pickupLeft)) {
      const [x, y] = P(rel[1]);
      ctx.strokeStyle = ctx.fillStyle = ctx.shadowColor = isPirateJob(job) ? KIND_COLORS.BOUNTY : '#46ff9a';
      ctx.beginPath();
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x + 7, y);
      ctx.lineTo(x, y + 7);
      ctx.lineTo(x - 7, y);
      ctx.closePath();
      ctx.stroke();
      ctx.fillText(isPirateJob(job) ? 'PIRATES' : job.kind === 'scan' ? SCANS[job.scan!].name : CARGO[job.cargo].name, x, y + 20);
    }
    ctx.shadowBlur = 0;
  }

  // ---------- layouts ----------

  /** Build a laid-out section's page; returns the element for each item. */
  private buildLayout(s: Section): HTMLElement[] {
    const slot = (_it: Item, i: number, cls: string) => `<div class="it ${cls}" data-i="${i}"></div>`;
    const ix = (f: (it: Item) => boolean) => s.items.map((it, i) => [it, i] as const).filter(([it]) => f(it));
    let html = '';
    if (s.layout === 'armoury') {
      const hp = (side: 'l' | 'r') => ix((it) => it.group === 'hp' && !!it.part && it.side === side).map(([it, i]) => slot(it, i, 'hp')).join('');
      const stored = ix((it) => it.group === 'store').map(([it, i]) => slot(it, i, 'row store')).join('');
      const keep = ix((it) => it.group === 'hp' && !it.part).map(([it, i]) => slot(it, i, 'hp keep')).join('');
      const storeBox = `<div class="panel storebox"><div class="sec">IN STORAGE</div>${stored || '<div class="small mute" style="padding:4px 10px">NOTHING</div>'}${keep}</div>`;
      const shelf = (title: string, group: string) => `<div class="panel shelf"><div class="ptitle">${title}<span>CREDS</span></div><div class="list">${ix((it) => it.group === group).map(([it, i]) => slot(it, i, 'row')).join('')}</div></div>`;
      html = `<div class="sides" style="height:300px"><div class="side l">${hp('l')}</div><canvas class="ship" style="height:300px"></canvas><div class="side r">${hp('r')}${storeBox}</div></div>
        <div class="shelves">${shelf('WEAPONS', 'weapons')}${shelf('TOOLS', 'tools')}${shelf('AMMO', 'ammo')}</div>`;
    } else if (s.layout === 'repair') {
      const side = (sd: 'l' | 'r') => ix((it) => it.side === sd).map(([it, i]) => slot(it, i, 'bad')).join('');
      html = `<div class="sides" style="flex:1;min-height:0"><div class="side l">${side('l')}</div><canvas class="ship" style="height:100%"></canvas><div class="side r">${side('r')}</div></div>
        <div class="foot"><span class="green repok"></span></div>`;
    } else if (s.layout === 'jobs') {
      html = `<div class="jobs"><div class="jlist">${s.items.length ? '' : '<div class="small mute">NO JOBS RIGHT NOW</div>'}${s.items
        .map((it, i) => (i === 0 || it.group !== s.items[i - 1].group ? `<div class="sec" style="margin-top:${i ? 14 : 0}px">${it.group === 'held' ? 'YOUR JOB' : `ON THE BOARD · ${ix((x) => x.group === 'board').length}`}</div>` : '') + slot(it, i, 'row'))
        .join('')}<div class="tiny mute" style="margin-top:12px;line-height:1.8"><span class="jkey white">${JOB_ICON.time}</span> TIME LIMIT &nbsp; <span class="jkey amber">${JOB_ICON.warn}</span> WARNING &nbsp; <span class="jkey red">${JOB_ICON.cant}</span> CAN'T TAKE YET</div></div>
        <div class="panel jdetail"><div class="jd jhead hd" style="gap:14px"></div><div class="jmid"><canvas class="map"></canvas><div class="jd jroute grow" style="border-top:none"></div></div>
        <div class="jd jtime"></div><div class="jd jcontract"></div><div class="jd jwarn"></div><div class="jd jneeds"></div><div class="grow"></div><div class="jd jfoot hd"></div></div></div>`;
    }
    this.layout.innerHTML = html + '<svg class="leaders"></svg>';
    return s.items.map((_, i) => this.layout.querySelector(`[data-i="${i}"]`) as HTMLElement);
  }

  /** The Armoury's and Repair Bay's ship, with a line from each box to its part. */
  private drawShipLayout(): void {
    const c = this.layout.querySelector('canvas.ship') as HTMLCanvasElement | null;
    if (!c) return;
    const ship = this.game.ship;
    const sec = this.sections[this.sec];
    const items = sec.items;
    const sel = this.focus === 'items' ? items[this.item]?.part : undefined;
    const hi = this.fitting ? ship.hardpoints.map((_, i) => i) : [];
    const { pos } = this.drawShip(c, ship.shapes, ship.nozzles, ship.engineAlive, ship.hull / tuning.hull.max, sel, extentOf(ship.shapes) * (sec.layout === 'repair' ? 1.08 : 1.15), 0, this.hardpointViews(), hi);
    if (sec.layout === 'repair') {
      const ok = ship.engineAlive.filter(Boolean).length + ship.hardpointAlive.filter(Boolean).length + (ship.hull >= tuning.hull.max ? 1 : 0);
      const t = items.length ? `✓ ${ok} OTHER SYSTEMS OK` : '✓ ALL SYSTEMS OK: NOTHING TO REPAIR';
      const el = this.layout.querySelector('.repok') as HTMLElement;
      if (el.textContent !== t) el.textContent = t;
    }
    // Leader lines.
    const svg = this.layout.querySelector('svg.leaders') as SVGElement;
    const R0 = this.layout.getBoundingClientRect();
    const C = c.getBoundingClientRect();
    const f = R0.width / (this.layout.offsetWidth || 1); // the menu's scale: screen px per layout px
    let out = '';
    items.forEach((it, i) => {
      const el = this.els[i];
      if (it.part === undefined || !el || el.classList.contains('skip')) return;
      const p = pos.get(String(it.part));
      if (!p) return;
      const B = el.getBoundingClientRect();
      const box = el.parentElement!.getBoundingClientRect();
      if (B.bottom < box.top || B.top > box.bottom) return; // scrolled out of its column
      const px = (C.left - R0.left) / f + p.x;
      const py = (C.top - R0.top) / f + p.y;
      const right = B.left + B.width / 2 < C.left + p.x * f; // the box is left of its part: leave from its right edge
      const bx = ((right ? B.right : B.left) - R0.left) / f;
      const by = (Math.min(Math.max(B.top + B.height / 2, box.top), box.bottom) - R0.top) / f;
      const selected = i === this.item && this.focus === 'items';
      const col = this.fitting ? '#ffd25a' : selected ? '#39f6ff' : it.warn?.() ? '#ff3d6e' : '#ff6ad5';
      const kx = px + (right ? -22 : 22);
      out += `<polyline points="${bx},${by} ${kx},${by} ${px},${py}" fill="none" stroke="${col}" stroke-width="${selected ? 2 : 1.2}" style="filter:drop-shadow(0 0 3px ${col})"/>`;
      out += `<circle cx="${px}" cy="${py}" r="3.5" fill="${col}"/><circle cx="${bx}" cy="${by}" r="2.5" fill="${col}"/>`;
    });
    if (svg.innerHTML !== out) svg.innerHTML = out;
  }

  /** The hardpoints of the ship you're flying, as the diagram draws them. */
  private hardpointViews(): HardpointView[] {
    const ship = this.game.ship;
    return ship.hardpoints.map((at, i) => ({ at, kind: this.game.loadout.kindOn(i), alive: ship.hardpointAlive[i] }));
  }

  /** The shipyard: the hull under the cursor (or the one you fly), all at the same scale so sizes compare, with its numbers. */
  private drawShipyard(): void {
    const items = this.sections[this.sec].items;
    const def = (this.focus === 'items' ? items[this.item]?.hull : undefined) ?? this.game.ship.hullDef;
    const g = hullGeometry(def);
    const largest = Math.max(...HULLS.map((h) => extentOf(hullGeometry(h).shapes)));
    const hps = g.hardpoints.map((at) => ({ at, alive: true }));
    const { w, h, ctx } = this.drawShip(this.diagram, g.shapes, g.nozzles, g.nozzles.map(() => true), 1, undefined, largest * 1.3, -0.12, hps);
    const mains = def.nozzles.filter((n) => n.kind === 'main').length;
    const lines = [
      def.name.replace(/\s+/g, ' ') + (def === this.game.ship.hullDef ? '  (CURRENT)' : `  ${def.price} CREDS`),
      def.blurb,
      `MASS ${def.mass} · SHIELD ${def.shieldMax} · HULL ${def.hullMax} · ENGINES ${def.nozzles.length} (${mains} MAIN) · HARDPOINTS ${def.hardpoints.length}`,
      `THRUST ${def.accel.fwd} · REVERSE ${def.accel.rev} · STRAFE ${def.accel.strafe} · TURN ${def.accel.turn}°/S²`,
    ];
    ctx.font = 'bold 12px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8d0ff';
    lines.forEach((t, i) => ctx.fillText(t, w / 2, h - 14 - (lines.length - 1 - i) * 18, w - 16));
  }

  /**
   * Draw a ship nose-up on canvas `c`; `extent` (wu) is the radius that fits. `hi`: hardpoints to light up gold.
   * Returns where each part landed (canvas px), keyed 'hull', 'hpN' and the engine index.
   */
  private drawShip(c: HTMLCanvasElement, shapes: ShapeLine[], nozzles: Nozzle[], alive: boolean[], hullFrac: number, sel: Part | undefined, extent: number, shiftY = 0, hardpoints: HardpointView[] = [], hi: number[] = []) {
    const { w, h, ctx } = fitCanvas(c);
    const pos = new Map<string, { x: number; y: number }>();
    const S = Math.min(w, h) / (2 * extent); // ship-local wu -> px (ship pointing up)
    const cx = w / 2;
    const cy = h / 2 + h * shiftY;
    const toPx = (p: { x: number; y: number }) => [cx + p.y * S, cy - p.x * S] as const;
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 160);
    const hullColor = hullFrac > 0.6 ? '#39f6ff' : hullFrac > 0.3 ? '#ffb020' : '#ff3d6e';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const sh of shapes) {
      let color = sh.color === 'cockpit' ? '#ffffff' : sh.color === 'weapon' ? '#8aa0b8' : hullColor;
      let width = 2;
      let dash: number[] = [];
      let selected = sel === 'hull' && sh.color === 'hull';
      if (sh.engine !== undefined) {
        const ok = alive[sh.engine];
        color = ok ? '#5cc8ff' : '#ff3d6e';
        if (!ok) dash = [4, 4];
        selected = sel === sh.engine;
      }
      if (selected) {
        color = '#ffffff';
        width = 3 + pulse * 1.5;
      }
      ctx.setLineDash(dash);
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = selected ? 18 : 8;
      ctx.lineWidth = width;
      ctx.beginPath();
      sh.pts.forEach((p, i) => {
        const [x, y] = toPx(p);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      if (sh.closed) ctx.closePath();
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // The hull's callout point: its widest point on the right, a little forward of the middle.
    const hullPts = shapes.filter((sh) => sh.color === 'hull' && sh.engine === undefined).flatMap((sh) => sh.pts);
    if (hullPts.length) {
      const side = hullPts.reduce((a, b) => (b.y > a.y ? b : a));
      const [x, y] = toPx({ x: side.x * 0.6, y: side.y * 0.97 });
      pos.set('hull', { x, y });
    }
    // Destroyed engines get a red cross; the selected part gets a ring.
    nozzles.forEach((n, i) => {
      const [x, y] = toPx(n.at);
      pos.set(String(i), { x, y });
      if (!alive[i]) cross(ctx, x, y, '#ff3d6e');
      if (sel === i) ring(ctx, x, y, 16 + pulse * 4, '#ffffff');
    });
    // Hardpoints: what's fitted (or an empty mount), red and crossed out when destroyed.
    hardpoints.forEach((hp, i) => {
      const selected = sel === `hp${i}`;
      const lit = hi.includes(i);
      const color = !hp.alive ? '#ff3d6e' : lit ? '#ffd25a' : selected ? '#ffffff' : hp.kind ? '#e8f0ff' : '#8a6a9a';
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = selected || lit ? 18 : 8;
      ctx.lineWidth = selected ? 2.5 + pulse : 1.8;
      ctx.setLineDash(hp.alive ? [] : [3, 3]);
      const parts = hp.kind ? WEAPONS[hp.kind].shape : [{ pts: [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]] as [number, number][], closed: true }];
      for (const part of parts) {
        ctx.beginPath();
        part.pts.forEach(([x, y], k) => {
          const [px, py] = toPx({ x: hp.at.x + x * SHIP_SCALE, y: hp.at.y + y * SHIP_SCALE });
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        if (part.closed) ctx.closePath();
        ctx.stroke();
      }
      ctx.setLineDash([]);
      const [x, y] = toPx(hp.at);
      pos.set(`hp${i}`, { x, y });
      if (!hp.alive) cross(ctx, x, y, color);
      if (selected || lit) ring(ctx, x, y, 16 + (selected ? pulse * 4 : 0), color);
      // Number each hardpoint so the boxes and the picture match.
      ctx.font = 'bold 12px "Courier New", monospace';
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.fillText(`${i + 1}`, x + (hp.at.y >= 0 ? 24 : -24), y + 4);
    });
    ctx.shadowBlur = 0;
    return { w, h, ctx, pos };
  }

  // ---------- selection and keys ----------

  private selectSection(i: number): void {
    if (i !== this.sec) this.game.sound('ui.move');
    this.sec = i;
    const s = this.sections[i];
    if (s.build) s.items = s.build();
    [...this.nav.children].forEach((b, j) => b.classList.toggle('sel', j === i));
    this.title.textContent = s.action ? '' : s.name;
    this.blurb.textContent = s.blurb;
    this.note.textContent = s.items.length === 0 && !s.layout ? (s.empty ?? '') : '';
    this.diagram.hidden = !s.diagram;
    this.content.hidden = !!s.layout;
    this.layout.hidden = !s.layout;
    if (s.layout) {
      this.list.replaceChildren();
      this.els = this.buildLayout(s);
    } else {
      this.layout.replaceChildren();
      this.els = s.items.map(() => document.createElement('button'));
      this.list.replaceChildren(...this.els);
    }
    this.els.forEach((el, j) => {
      el.addEventListener('mouseenter', () => this.focus === 'items' && this.hovering() && this.navigable(j) && this.selectItem(j));
      el.addEventListener('click', () => {
        if (!this.navigable(j)) return;
        this.focus = 'items';
        this.el.classList.toggle('in-items', true);
        this.choose(j);
      });
    });
    this.el.classList.toggle('in-items', false);
  }

  /** Enter the selected section (or undock). */
  private enter(): void {
    const s = this.sections[this.sec];
    if (s.action) {
      s.action();
      return;
    }
    if (s.layout === 'jobs') this.game.achievements.boardLooked();
    const first = s.items.findIndex((_, i) => this.navigable(i));
    if (first < 0) return;
    this.game.sound('ui.choose');
    this.focus = 'items';
    this.el.classList.toggle('in-items', true);
    this.selectItem(first);
  }

  private leaveItems(): void {
    if (this.focus === 'items') this.game.sound('ui.back');
    this.focus = 'nav';
    this.el.classList.toggle('in-items', false);
    this.els.forEach((b) => b.classList.remove('sel'));
  }

  /** Can the selection land on item i? (Not on hidden ones; while fitting, only on the hardpoints and storage.) */
  private navigable(i: number): boolean {
    const it = this.sections[this.sec].items[i];
    if (!it || it.skip?.()) return false;
    if (this.fitting) return it.group === 'hp';
    return it.group !== 'hp' || !!it.part; // storage is only a choice while fitting
  }

  /** The column item i is in, for grid movement: the hardpoints are split by side of the ship. */
  private column(i: number): string | undefined {
    const it = this.sections[this.sec].items[i];
    return it?.group === 'hp' || it?.group === 'store' ? `hp-${it.side}` : it?.group;
  }

  /** The navigable items in a column, in order. */
  private inColumn(col: string | undefined): number[] {
    return this.sections[this.sec].items.flatMap((_, i) => (this.column(i) === col && this.navigable(i) ? [i] : []));
  }

  private step(d: number): void {
    const grid = this.sections[this.sec].grid;
    if (grid) {
      const col = this.column(this.item);
      const here = this.inColumn(col);
      const k = here.indexOf(this.item) + d;
      if (k >= 0 && k < here.length) return this.selectItem(here[k]);
      const next = this.inColumn((d > 0 ? grid.below : grid.above)[col ?? '']);
      if (next.length) this.selectItem(d > 0 ? next[0] : next[next.length - 1]);
      return;
    }
    const n = this.sections[this.sec].items.length;
    for (let k = 1; k <= n; k++) {
      const j = (this.item + d * k + n * k) % n;
      if (this.navigable(j)) return this.selectItem(j);
    }
  }

  /** Move to the first item of the next/previous group. Returns false if there isn't one. */
  private jumpGroup(d: number): boolean {
    const grid = this.sections[this.sec].grid;
    if (grid) {
      // To the next column that has something to land on, keeping the row where it can.
      const row = Math.max(0, this.inColumn(this.column(this.item)).indexOf(this.item));
      for (let ci = grid.order.indexOf(this.column(this.item) ?? '') + d; ci >= 0 && ci < grid.order.length; ci += d) {
        const there = this.inColumn(grid.order[ci]);
        if (there.length) {
          this.selectItem(there[Math.min(row, there.length - 1)]);
          return true;
        }
      }
      return false;
    }
    const items = this.sections[this.sec].items;
    const groups = [...new Set(items.map((it) => it.group))];
    const gi = groups.indexOf(items[this.item]?.group) + d;
    if (gi < 0 || gi >= groups.length) return false;
    const j = items.findIndex((it, i) => it.group === groups[gi] && this.navigable(i));
    if (j < 0) return false;
    this.selectItem(j);
    return true;
  }

  private selectItem(i: number): void {
    if (i !== this.item) this.game.sound('ui.move');
    this.item = i;
    this.els.forEach((b, j) => b.classList.toggle('sel', j === i));
    this.els[i]?.scrollIntoView({ block: 'nearest' });
    const info = this.sections[this.sec].items[i]?.info;
    if (info && !this.fitting) this.note.textContent = info();
  }

  /** Rebuild the open section (after a choice changed what's in it), keeping the place. */
  private rebuild(select: number): void {
    const focus = this.focus;
    this.selectSection(this.sec);
    this.focus = focus;
    const n = this.sections[this.sec].items.length;
    if (n === 0 || focus === 'nav') return this.leaveItems();
    this.el.classList.toggle('in-items', true);
    let j = Math.min(select, n - 1);
    if (!this.navigable(j)) j = this.sections[this.sec].items.findIndex((_, k) => this.navigable(k));
    this.item = j;
    this.els.forEach((b, k) => b.classList.toggle('sel', k === j));
  }

  private choose(i: number): void {
    const s = this.sections[this.sec];
    const it = s.items[i];
    if (!it || !this.navigable(i)) return;
    this.selectItem(i);
    this.nextSelect = null;
    // Its sound: bought, fitted, taken (the job's own), refused, or just chosen.
    const g = this.game;
    const was = { creds: g.credits, fitted: g.loadout.fitted.join(), job: g.missions.active, ok: it.enabled() };
    const msg = it.run();
    if (g.credits < was.creds) g.sound('ui.buy');
    else if (g.loadout.fitted.join() !== was.fitted) g.sound('ui.fit');
    else if (g.missions.active !== was.job) {
      // (The job's own sound.)
    } else if (!was.ok) g.sound('ui.denied');
    else g.sound('ui.choose');
    // Sections built from the ship and loadout can change shape (a new hardpoint fitting, a repaired part): rebuild.
    if (s.build) this.rebuild(this.nextSelect ?? i);
    this.note.textContent = msg;
  }
}

/** Furthest point of a ship's drawing from its centre (wu). */
function extentOf(shapes: ShapeLine[]): number {
  return Math.max(...shapes.flatMap((sh) => sh.pts.map((p) => Math.hypot(p.x, p.y))));
}

/** Which side of the diagram each part's box goes on, from its ship-local y (left is negative); centre-line parts even up the sides. */
function sidesOf(ys: number[]): ('l' | 'r')[] {
  let l = ys.filter((y) => y < -1e-6).length;
  let r = ys.filter((y) => y > 1e-6).length;
  return ys.map((y) => {
    if (y < -1e-6) return 'l';
    if (y > 1e-6) return 'r';
    return l <= r ? (l++, 'l') : (r++, 'r');
  });
}

/** Size a canvas's backing store to its laid-out size (and the screen's pixel ratio), and clear it. */
function fitCanvas(c: HTMLCanvasElement) {
  const w = c.clientWidth;
  const h = c.clientHeight;
  const dpr = (window.devicePixelRatio || 1) * (c.getBoundingClientRect().width / (w || 1) || 1); // and the menu's scale
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const ctx = c.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { w, h, ctx };
}

function cross(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  const r = 7;
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - r, y - r);
  ctx.lineTo(x + r, y + r);
  ctx.moveTo(x + r, y - r);
  ctx.lineTo(x - r, y + r);
  ctx.stroke();
}

function ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}

/** A weapon's outline as a small nose-up icon (inline SVG, so it can sit in a box's markup). */
function weaponIcon(kind: WeaponKind, size = 26): string {
  const shape = WEAPONS[kind].shape;
  const pts = shape.flatMap((s) => s.pts);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const S = (size * 0.78) / span;
  const lines = shape
    .map((s) => {
      const p = s.pts.map(([x, y]) => `${(size / 2 + (y - my) * S).toFixed(1)},${(size / 2 - (x - mx) * S).toFixed(1)}`).join(' ');
      return s.closed ? `<polygon points="${p}"/>` : `<polyline points="${p}"/>`;
    })
    .join('');
  return `<svg width="${size}" height="${size}" style="flex:none;overflow:visible" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${lines}</svg>`;
}
