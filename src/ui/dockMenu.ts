// The full-screen station menu shown while docked (DESIGN §7.6).
// Sections: Armoury, Repair Bay, Shipyard, Job Centre, plus Undock. Keyboard first:
//   W/S or arrows move, Enter/Space (or D/→) chooses, Esc (or A/←) goes back.

import { CARGO } from '../data/cargo';
import { SCANS } from '../data/anomalies';
import { HULLS, type HullDef } from '../data/hulls';
import { SHIP_SCALE } from '../data/shipDef';
import { WEAPON_ORDER, WEAPONS, ammoKind, type WeaponKind } from '../data/weapons';
import type { Game } from '../sim/game';
import { hullGeometry, type Nozzle, type ShapeLine } from '../sim/ship';
import { tuning } from '../sim/tuning';

interface Item {
  /** Label, worked out fresh each frame (prices change). */
  label: () => string;
  enabled: () => boolean;
  /** Does the thing; returns the message to show. */
  run: () => string;
  /** Which part of the ship this item is about, for the repair bay diagram. */
  part?: Part;
  /** Which hull this item sells, for the shipyard preview. */
  hull?: HullDef;
  /** Show it in the warning colour (e.g. a job too heavy for your ship). */
  warn?: () => boolean;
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
  /** Show a diagram: the ship being repaired, or the hull for sale. */
  diagram?: 'repair' | 'shipyard' | 'armoury';
  /** Sections whose items depend on the ship (its engines) rebuild them each time they're opened. */
  build?: () => Item[];
}

export class DockMenu {
  private el: HTMLDivElement;
  private nav: HTMLDivElement;
  private title: HTMLDivElement;
  private blurb: HTMLDivElement;
  private list: HTMLDivElement;
  private note: HTMLDivElement;
  private status: HTMLDivElement;
  private heading: HTMLDivElement;
  private diagram: HTMLCanvasElement;
  private sections: Section[];
  private sec = 0;
  private item = 0;
  /** 'nav' = choosing a section; 'items' = inside a section. */
  private focus: 'nav' | 'items' = 'nav';
  private open = false;
  /** When the mouse last really moved: hover only selects after real movement, so a resting pointer can't steal the keyboard selection. */
  private lastMouseMove = 0;
  private hovering = () => performance.now() - this.lastMouseMove < 150;

  constructor(private game: Game, private onClose: () => void) {
    this.el = document.getElementById('dock') as HTMLDivElement;
    this.nav = this.el.querySelector('.nav') as HTMLDivElement;
    this.title = this.el.querySelector('.section-title') as HTMLDivElement;
    this.blurb = this.el.querySelector('.blurb') as HTMLDivElement;
    this.list = this.el.querySelector('.items') as HTMLDivElement;
    this.note = this.el.querySelector('.note') as HTMLDivElement;
    this.status = this.el.querySelector('.status') as HTMLDivElement;
    this.heading = this.el.querySelector('.title') as HTMLDivElement;
    this.diagram = this.el.querySelector('canvas.diagram') as HTMLCanvasElement;

    const t = tuning.station;
    this.sections = [
      {
        name: 'ARMOURY',
        blurb: 'Fit weapons and equipment to your hardpoints (ENTER cycles what you own), buy new ones and ammo. Everything you buy is kept here in storage.',
        diagram: 'armoury',
        items: [],
        build: () => this.armouryItems(),
      },
      {
        name: 'REPAIR BAY',
        blurb: `Hull: ${t.hullRepairPerPoint} creds per point of damage repaired, so bigger hulls cost more to rebuild. Main engine ${t.mainEngineRepairCost} creds; manoeuvring jets ${t.jetRepairCost} creds each.`,
        diagram: 'repair',
        items: [],
        build: () => [
          {
            part: 'hull',
            label: () => {
              const q = this.game.hullRepairQuote();
              const now = Math.floor((this.game.ship.hull / tuning.hull.max) * 100);
              if (q.damage <= 0) return `HULL ${now}%  —  OK`;
              if (q.amount >= q.damage) return `HULL ${now}%  —  REPAIR ${q.cost} CREDS`;
              if (q.amount <= 0) return `HULL ${now}%  —  REPAIR ${q.fullCost} CREDS`;
              const pct = Math.round((q.amount / tuning.hull.max) * 100);
              return `HULL ${now}%  —  REPAIR +${pct}% ${q.cost} CREDS  (FULL: ${q.fullCost})`;
            },
            enabled: () => this.game.hullRepairQuote().amount > 0,
            run: () => {
              const q = this.game.hullRepairQuote();
              if (q.damage <= 0) return 'HULL IS UNDAMAGED';
              if (q.amount <= 0) return 'NOT ENOUGH CREDS';
              const full = q.amount >= q.damage;
              this.game.repairHull();
              return full ? 'HULL FULLY REPAIRED' : 'HULL PARTLY REPAIRED';
            },
          },
          ...this.game.ship.hardpoints.map((_, i) => ({
            part: `hp${i}` as const,
            label: () => {
              const kind = this.game.loadout.kindOn(i);
              const what = kind ? WEAPONS[kind].name : 'EMPTY';
              return this.game.ship.hardpointAlive[i]
                ? `HARDPOINT ${i + 1} (${what})  —  OK`
                : `HARDPOINT ${i + 1} (${what})  —  DESTROYED  —  REPAIR ${t.hardpointRepairCost} CREDS`;
            },
            enabled: () => !this.game.ship.hardpointAlive[i] && this.game.credits >= t.hardpointRepairCost,
            run: () => {
              if (this.game.ship.hardpointAlive[i]) return `HARDPOINT ${i + 1} IS WORKING`;
              return this.game.repairHardpoint(i) ? `HARDPOINT ${i + 1} REPAIRED` : 'NOT ENOUGH CREDS';
            },
          })),
          ...this.game.ship.nozzles.map((n, i) => ({
            part: i,
            label: () =>
              this.game.ship.engineAlive[i] ? `${n.name}  —  OK` : `${n.name}  —  DESTROYED  —  REPAIR ${this.game.engineRepairCost(i)} CREDS`,
            enabled: () => !this.game.ship.engineAlive[i] && this.game.credits >= this.game.engineRepairCost(i),
            run: () => {
              if (this.game.ship.engineAlive[i]) return `${n.name} IS WORKING`;
              return this.game.repairEngine(i) ? `${n.name} REPAIRED` : 'NOT ENOUGH CREDS';
            },
          })),
        ],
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
        blurb: 'Delivery jobs. You can hold one at a time; it is delivered when you dock at its destination. Timed jobs pay more the more you risk if you are late.',
        items: [],
        empty: 'NO JOBS RIGHT NOW',
        build: () => this.jobItems(),
      },
      { name: 'UNDOCK', blurb: '', items: [], action: () => this.game.undock() },
    ];

    this.sections.forEach((s, i) => {
      const b = document.createElement('button');
      b.textContent = s.name;
      b.addEventListener('mouseenter', () => this.focus === 'nav' && this.hovering() && this.selectSection(i));
      b.addEventListener('click', () => {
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
        if (!this.open) return;
        const k = e.code;
        const up = k === 'KeyW' || k === 'ArrowUp';
        const down = k === 'KeyS' || k === 'ArrowDown';
        const go = k === 'Enter' || k === 'Space' || k === 'KeyD' || k === 'ArrowRight';
        const back = k === 'Escape' || k === 'KeyA' || k === 'ArrowLeft';
        if (!(up || down || go || back)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.focus === 'nav') {
          if (up) this.selectSection((this.sec + this.sections.length - 1) % this.sections.length);
          if (down) this.selectSection((this.sec + 1) % this.sections.length);
          if (go && !e.repeat) this.enter();
        } else {
          const n = this.sections[this.sec].items.length;
          if (up) this.selectItem((this.item + n - 1) % n);
          if (down) this.selectItem((this.item + 1) % n);
          if ((k === 'Enter' || k === 'Space') && !e.repeat) this.choose(this.item);
          if (back) this.leaveItems();
        }
      },
      { capture: true },
    );
  }

  /** Call every frame: shows/hides with the docked state and refreshes prices and status. */
  update(): void {
    const docked = this.game.docked && !this.game.gameOver;
    if (docked !== this.open) {
      this.open = docked;
      this.el.hidden = !docked;
      if (docked) {
        this.focus = 'nav';
        this.selectSection(0);
        this.heading.textContent = `${this.game.station.name} // DOCKED`;
        // Just delivered (or failed) a job? Say so.
        const n = this.game.missions.notice;
        this.note.textContent = n ? n.text : '';
      } else this.onClose();
    }
    if (!docked) return;
    const s = this.game.ship;
    const shield = Math.floor((s.shield / tuning.shield.max) * 100);
    const hull = Math.floor((s.hull / tuning.hull.max) * 100);
    this.status.innerHTML =
      `<span class="creds">CREDS ${this.game.credits}</span>` +

      `<span class="shield">SHIELD ${shield}%${shield < 100 ? ' (RESTORING)' : ''}</span>` +
      `<span class="hull">HULL ${hull}%</span>`;
    const items = this.sections[this.sec].items;
    [...this.list.children].forEach((b, i) => {
      const it = items[i];
      if (!it) return;
      b.textContent = it.label();
      b.classList.toggle('disabled', !it.enabled());
      b.classList.toggle('warn', !!it.warn?.());
    });
    const sec = this.sections[this.sec];
    if (sec.diagram === 'repair' || sec.diagram === 'armoury') this.drawRepair();
    if (sec.diagram === 'shipyard') this.drawShipyard();
  }

  /** The Armoury's list: hardpoints (fit), weapons to buy, ammo for what you own. */
  private armouryItems(): Item[] {
    const game = this.game;
    const lo = game.loadout;
    const ship = game.ship;
    const items: Item[] = ship.hardpoints.map((_, i) => ({
      part: `hp${i}` as const,
      label: () => {
        const kind = lo.kindOn(i);
        return `HARDPOINT ${i + 1}  —  ${kind ? WEAPONS[kind].name : 'EMPTY'}${ship.hardpointAlive[i] ? '' : '  (DESTROYED)'}`;
      },
      enabled: () => true,
      run: () => {
        lo.cycleFit(i);
        const kind = lo.kindOn(i);
        return `HARDPOINT ${i + 1}: ${kind ? WEAPONS[kind].name : 'EMPTY'}`;
      },
    }));
    for (const kind of WEAPON_ORDER) {
      const def = WEAPONS[kind];
      items.push({
        label: () => `BUY ${def.name}  —  ${game.weaponPrice(kind)} CREDS${lo.owned(kind) ? `  (OWN ${lo.owned(kind)})` : ''}`,
        enabled: () => game.credits >= game.weaponPrice(kind),
        run: () => (game.buyWeapon(kind) ? `${def.name} BOUGHT: IN STORAGE, READY TO FIT` : 'NOT ENOUGH CREDS'),
      });
    }
    for (const kind of WEAPON_ORDER) {
      // One ammo line per kind of ammo, if you own anything that uses it (pea ammo also feeds the rapid pea shooter).
      const offer = game.ammoOffer(kind);
      if (!offer || ammoKind(kind) !== kind || !WEAPON_ORDER.some((k) => ammoKind(k) === kind && lo.owned(k))) continue;
      const def = WEAPONS[kind];
      items.push({
        label: () => `${def.short} AMMO  ×${offer.pack}  —  ${offer.price} CREDS  (HAVE ${lo.ammo[kind]})`,
        enabled: () => game.credits >= offer.price,
        run: () => (game.buyAmmo(kind) ? `BOUGHT ${offer.pack} ${def.short} AMMO` : 'NOT ENOUGH CREDS'),
      });
    }
    return items;
  }

  /** The Job Centre's list: the job you hold (and giving it up), then this station's board. */
  private jobItems(): Item[] {
    const game = this.game;
    const ms = game.missions;
    const km = (d: number) => `${(d / 1000).toFixed(1)}K wu`;
    const items: Item[] = [];
    const job = ms.active;
    if (job) {
      items.push({
        label: () => {
          const st = ms.status(job);
          return `YOUR JOB: ${ms.title(job)}  —  ${job.pay} CREDS${st ? `  ·  ${st.text}` : ''}`;
        },
        enabled: () => false,
        run: () => (job.kind === 'scan' && !job.scanned ? `SCAN THE ${SCANS[job.scan!].name}, THEN DOCK AT ${ms.destination()?.name ?? ''}` : ms.waypoint()?.cargo ? `GRAPPLE THE ${CARGO[job.cargo].name}, THEN DOCK AT ${ms.destination()?.name ?? ''}` : `DELIVER TO ${ms.destination()?.name ?? ''}`),
      });
      items.push({
        label: () => `ABANDON JOB${job.traits.some((t) => t.kind === 'timed' && t.onExpire === 'fine' && !t.expired) ? '  (YOU WILL BE FINED)' : ''}`,
        enabled: () => true,
        run: () => ms.abandon(),
      });
    }
    for (const j of ms.board(game.station)) {
      items.push({
        label: () => {
          const terms = ms.terms(j);
          const why = ms.blocker(j);
          return `${ms.title(j)}  ·  ${km(j.distance)}  —  ${j.pay} CREDS${terms ? `  ·  ${terms}` : ''}${why ? `  (${why})` : ''}`;
        },
        enabled: () => !ms.active && !ms.blocker(j),
        warn: () => !!ms.weight(j)?.warn,
        run: () => {
          if (ms.active) return 'FINISH OR ABANDON YOUR CURRENT JOB FIRST';
          const why = ms.blocker(j);
          if (why) return `CAN'T TAKE THIS JOB: ${why}`;
          if (!ms.accept(game.station, j)) return 'JOB NO LONGER AVAILABLE';
          const to = ms.destination()?.name;
          const name = CARGO[j.cargo].name;
          if (j.kind === 'scan') return `JOB TAKEN: FIND THE ${SCANS[j.scan!].name}, POINT THE SCANNER AT IT, HOLD STILL AND SCAN. THEN DOCK AT ${to}`;
          if (j.kind === 'capture') return `JOB TAKEN: FIND THE ${name}, GRAPPLE IT WITH THE TRACTOR BEAM, DOCK AT ${to} WITH IT`;
          if (CARGO[j.cargo].towed) return `JOB TAKEN: THE ${name} IS ON YOUR GRAPPLE. DOCK AT ${to} WITH IT`;
          return `JOB TAKEN: DELIVER TO ${to}`;
        },
      });
    }
    return items;
  }

  /** The hardpoints of the ship you're flying, as the diagram draws them. */
  private hardpointViews(): HardpointView[] {
    const ship = this.game.ship;
    return ship.hardpoints.map((at, i) => ({ at, kind: this.game.loadout.kindOn(i), alive: ship.hardpointAlive[i] }));
  }

  /** The repair bay: the ship you're flying, fitted to the panel, every part coloured by its condition. */
  private drawRepair(): void {
    const ship = this.game.ship;
    const sel = this.focus === 'items' ? this.sections[this.sec].items[this.item]?.part : undefined;
    this.drawShip(ship.shapes, ship.nozzles, ship.engineAlive, ship.hull / tuning.hull.max, sel, extentOf(ship.shapes) * 1.25, 0, this.hardpointViews());
  }

  /** The shipyard: the hull under the cursor (or the one you fly), all at the same scale so sizes compare, with its numbers. */
  private drawShipyard(): void {
    const items = this.sections[this.sec].items;
    const def = (this.focus === 'items' ? items[this.item]?.hull : undefined) ?? this.game.ship.hullDef;
    const g = hullGeometry(def);
    const largest = Math.max(...HULLS.map((h) => extentOf(hullGeometry(h).shapes)));
    const hps = g.hardpoints.map((at) => ({ at, alive: true }));
    const { w, h, ctx } = this.drawShip(g.shapes, g.nozzles, g.nozzles.map(() => true), 1, undefined, largest * 1.3, -0.12, hps);
    const mains = def.nozzles.filter((n) => n.kind === 'main').length;
    const lines = [
      def.name.replace(/\s+/g, ' ') + (def === this.game.ship.hullDef ? '  (CURRENT)' : `  ${def.price} CREDS`),
      def.blurb,
      `MASS ${def.mass} · HULL ${def.hullMax} · ENGINES ${def.nozzles.length} (${mains} MAIN) · HARDPOINTS ${def.hardpoints.length}`,
      `THRUST ${def.accel.fwd} · REVERSE ${def.accel.rev} · STRAFE ${def.accel.strafe} · TURN ${def.accel.turn}°/S²`,
    ];
    ctx.font = 'bold 12px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8d0ff';
    lines.forEach((t, i) => ctx.fillText(t, w / 2, h - 14 - (lines.length - 1 - i) * 18, w - 16));
  }

  /** Draw a ship nose-up in the diagram panel; `extent` (wu) is the radius that fits the panel. */
  private drawShip(shapes: ShapeLine[], nozzles: Nozzle[], alive: boolean[], hullFrac: number, sel: Part | undefined, extent: number, shiftY = 0, hardpoints: HardpointView[] = []) {
    const c = this.diagram;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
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
    // Destroyed engines get a red cross; the selected part gets a ring.
    nozzles.forEach((n, i) => {
      const [x, y] = toPx(n.at);
      if (!alive[i]) {
        ctx.strokeStyle = '#ff3d6e';
        ctx.shadowColor = '#ff3d6e';
        ctx.lineWidth = 2;
        const r = 7;
        ctx.beginPath();
        ctx.moveTo(x - r, y - r);
        ctx.lineTo(x + r, y + r);
        ctx.moveTo(x + r, y - r);
        ctx.lineTo(x - r, y + r);
        ctx.stroke();
      }
      if (sel === i) {
        ctx.strokeStyle = '#ffffff';
        ctx.shadowColor = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 16 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
    // Hardpoints: what's fitted (or an empty mount), red and crossed out when destroyed.
    hardpoints.forEach((hp, i) => {
      const selected = sel === `hp${i}`;
      const color = !hp.alive ? '#ff3d6e' : selected ? '#ffffff' : hp.kind ? '#e8f0ff' : '#8a6a9a';
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = selected ? 18 : 8;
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
      if (!hp.alive) {
        const r = 7;
        ctx.beginPath();
        ctx.moveTo(x - r, y - r);
        ctx.lineTo(x + r, y + r);
        ctx.moveTo(x + r, y - r);
        ctx.lineTo(x - r, y + r);
        ctx.stroke();
      }
      if (selected) {
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 16 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Number each hardpoint so the list and the picture match.
      ctx.font = 'bold 11px "Courier New", monospace';
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.fillText(`${i + 1}`, x + (hp.at.y >= 0 ? 22 : -22), y + 4);
    });
    ctx.shadowBlur = 0;
    return { w, h, ctx };
  }

  private selectSection(i: number): void {
    this.sec = i;
    const s = this.sections[i];
    if (s.build) s.items = s.build();
    [...this.nav.children].forEach((b, j) => b.classList.toggle('sel', j === i));
    this.title.textContent = s.action ? '' : s.name;
    this.blurb.textContent = s.blurb;
    this.note.textContent = s.items.length === 0 ? (s.empty ?? '') : '';
    this.diagram.hidden = !s.diagram;
    this.list.replaceChildren(
      ...s.items.map((it, j) => {
        const b = document.createElement('button');
        b.textContent = it.label();
        b.addEventListener('mouseenter', () => this.focus === 'items' && this.hovering() && this.selectItem(j));
        b.addEventListener('click', () => {
          this.focus = 'items';
          this.choose(j);
        });
        return b;
      }),
    );
    this.el.classList.toggle('in-items', false);
  }

  /** Enter the selected section (or undock). */
  private enter(): void {
    const s = this.sections[this.sec];
    if (s.action) {
      s.action();
      return;
    }
    if (s.items.length === 0) return;
    this.focus = 'items';
    this.el.classList.toggle('in-items', true);
    this.selectItem(0);
  }

  private leaveItems(): void {
    this.focus = 'nav';
    this.el.classList.toggle('in-items', false);
    [...this.list.children].forEach((b) => b.classList.remove('sel'));
  }

  private selectItem(i: number): void {
    this.item = i;
    [...this.list.children].forEach((b, j) => b.classList.toggle('sel', j === i));
    this.list.children[i]?.scrollIntoView({ block: 'nearest' });
  }

  private choose(i: number): void {
    const s = this.sections[this.sec];
    const it = s.items[i];
    if (!it) return;
    this.selectItem(i);
    const msg = it.run();
    // Sections built from the ship and loadout can change shape (a new hardpoint fitting, ammo for a new weapon): rebuild, keeping the place.
    if (s.build) {
      const focus = this.focus;
      this.selectSection(this.sec);
      this.focus = focus;
      this.el.classList.toggle('in-items', focus === 'items');
      this.selectItem(Math.min(i, s.items.length - 1));
    }
    this.note.textContent = msg;
  }
}

/** Furthest point of a ship's drawing from its centre (wu). */
function extentOf(shapes: ShapeLine[]): number {
  return Math.max(...shapes.flatMap((sh) => sh.pts.map((p) => Math.hypot(p.x, p.y))));
}
