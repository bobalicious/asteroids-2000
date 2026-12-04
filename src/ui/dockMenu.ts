// The full-screen station menu shown while docked (DESIGN §7.6).
// Sections: Armoury, Repair Bay, Shipyard, Job Centre, plus Undock. Keyboard first:
//   W/S or arrows move, Enter/Space (or D/→) chooses, Esc (or A/←) goes back.

import { HULLS, type HullDef } from '../data/hulls';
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
  part?: 'hull' | number;
  /** Which hull this item sells, for the shipyard preview. */
  hull?: HullDef;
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
  diagram?: 'repair' | 'shipyard';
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
    this.diagram = this.el.querySelector('canvas.diagram') as HTMLCanvasElement;

    const t = tuning.station;
    this.sections = [
      {
        name: 'ARMOURY',
        blurb: 'Weapons and ammunition.',
        items: [
          {
            label: () => `AMMO  ×${t.ammoPack}  —  ${t.ammoPrice} CREDS`,
            enabled: () => this.game.credits >= t.ammoPrice,
            run: () => (this.game.buyAmmo() ? `BOUGHT ${t.ammoPack} SHOTS` : 'NOT ENOUGH CREDS'),
          },
        ],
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
      { name: 'JOB CENTRE', blurb: 'Missions and contracts.', items: [], empty: 'NO JOBS AVAILABLE YET' },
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
      } else this.onClose();
    }
    if (!docked) return;
    const s = this.game.ship;
    const shield = Math.floor((s.shield / tuning.shield.max) * 100);
    const hull = Math.floor((s.hull / tuning.hull.max) * 100);
    this.status.innerHTML =
      `<span class="creds">CREDS ${this.game.credits}</span>` +
      `<span>AMMO ${s.ammo}</span>` +
      `<span class="shield">SHIELD ${shield}%${shield < 100 ? ' (RESTORING)' : ''}</span>` +
      `<span class="hull">HULL ${hull}%</span>`;
    const items = this.sections[this.sec].items;
    [...this.list.children].forEach((b, i) => {
      const it = items[i];
      if (!it) return;
      b.textContent = it.label();
      b.classList.toggle('disabled', !it.enabled());
    });
    const sec = this.sections[this.sec];
    if (sec.diagram === 'repair') this.drawRepair();
    if (sec.diagram === 'shipyard') this.drawShipyard();
  }

  /** The repair bay: the ship you're flying, fitted to the panel, every part coloured by its condition. */
  private drawRepair(): void {
    const ship = this.game.ship;
    const sel = this.focus === 'items' ? this.sections[this.sec].items[this.item]?.part : undefined;
    this.drawShip(ship.shapes, ship.nozzles, ship.engineAlive, ship.hull / tuning.hull.max, sel, extentOf(ship.shapes) * 1.25);
  }

  /** The shipyard: the hull under the cursor (or the one you fly), all at the same scale so sizes compare, with its numbers. */
  private drawShipyard(): void {
    const items = this.sections[this.sec].items;
    const def = (this.focus === 'items' ? items[this.item]?.hull : undefined) ?? this.game.ship.hullDef;
    const g = hullGeometry(def);
    const largest = Math.max(...HULLS.map((h) => extentOf(hullGeometry(h).shapes)));
    const { w, h, ctx } = this.drawShip(g.shapes, g.nozzles, g.nozzles.map(() => true), 1, undefined, largest * 1.3, -0.12);
    const mains = def.nozzles.filter((n) => n.kind === 'main').length;
    const lines = [
      def.name.replace(/\s+/g, ' ') + (def === this.game.ship.hullDef ? '  (CURRENT)' : `  ${def.price} CREDS`),
      def.blurb,
      `MASS ${def.mass} · HULL ${def.hullMax} · ENGINES ${def.nozzles.length} (${mains} MAIN)`,
      `THRUST ${def.accel.fwd} · REVERSE ${def.accel.rev} · STRAFE ${def.accel.strafe} · TURN ${def.accel.turn}°/S²`,
    ];
    ctx.font = 'bold 12px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8d0ff';
    lines.forEach((t, i) => ctx.fillText(t, w / 2, h - 14 - (lines.length - 1 - i) * 18, w - 16));
  }

  /** Draw a ship nose-up in the diagram panel; `extent` (wu) is the radius that fits the panel. */
  private drawShip(shapes: ShapeLine[], nozzles: Nozzle[], alive: boolean[], hullFrac: number, sel: 'hull' | number | undefined, extent: number, shiftY = 0) {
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
    const it = this.sections[this.sec].items[i];
    if (!it) return;
    this.selectItem(i);
    this.note.textContent = it.run();
  }
}

/** Furthest point of a ship's drawing from its centre (wu). */
function extentOf(shapes: ShapeLine[]): number {
  return Math.max(...shapes.flatMap((sh) => sh.pts.map((p) => Math.hypot(p.x, p.y))));
}
