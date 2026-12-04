// The full-screen station menu shown while docked (DESIGN §7.6).
// Sections: Armoury, Repair Bay, Shipyard, Job Centre, plus Undock. Keyboard first:
//   W/S or arrows move, Enter/Space (or D/→) chooses, Esc (or A/←) goes back.

import type { Game } from '../sim/game';
import { tuning } from '../sim/tuning';

interface Item {
  /** Label, worked out fresh each frame (prices change). */
  label: () => string;
  enabled: () => boolean;
  /** Does the thing; returns the message to show. */
  run: () => string;
}

interface Section {
  name: string;
  blurb: string;
  items: Item[];
  /** Shown when the section has nothing in it yet. */
  empty?: string;
  /** Undock is a section-list entry that acts straight away. */
  action?: () => void;
}

export class DockMenu {
  private el: HTMLDivElement;
  private nav: HTMLDivElement;
  private title: HTMLDivElement;
  private blurb: HTMLDivElement;
  private list: HTMLDivElement;
  private note: HTMLDivElement;
  private status: HTMLDivElement;
  private sections: Section[];
  private sec = 0;
  private item = 0;
  /** 'nav' = choosing a section; 'items' = inside a section. */
  private focus: 'nav' | 'items' = 'nav';
  private open = false;

  constructor(private game: Game, private onClose: () => void) {
    this.el = document.getElementById('dock') as HTMLDivElement;
    this.nav = this.el.querySelector('.nav') as HTMLDivElement;
    this.title = this.el.querySelector('.section-title') as HTMLDivElement;
    this.blurb = this.el.querySelector('.blurb') as HTMLDivElement;
    this.list = this.el.querySelector('.items') as HTMLDivElement;
    this.note = this.el.querySelector('.note') as HTMLDivElement;
    this.status = this.el.querySelector('.status') as HTMLDivElement;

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
        blurb: `Hull repairs. A full rebuild costs ${t.hullRepairCost} creds; you pay for the share of damage repaired.`,
        items: [
          {
            label: () => {
              const q = this.game.hullRepairQuote();
              if (q.damage <= 0) return 'HULL  —  NO DAMAGE';
              if (q.amount >= q.damage) return `REPAIR HULL  —  ${q.cost} CREDS`;
              if (q.amount <= 0) return `REPAIR HULL  —  ${q.fullCost} CREDS`;
              const pct = Math.round((q.amount / tuning.hull.max) * 100);
              return `REPAIR HULL +${pct}%  —  ${q.cost} CREDS  (FULL: ${q.fullCost})`;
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
        ],
      },
      { name: 'SHIPYARD', blurb: 'Ships and parts.', items: [], empty: 'NOTHING HERE YET' },
      { name: 'JOB CENTRE', blurb: 'Missions and contracts.', items: [], empty: 'NO JOBS AVAILABLE YET' },
      { name: 'UNDOCK', blurb: '', items: [], action: () => this.game.undock() },
    ];

    this.sections.forEach((s, i) => {
      const b = document.createElement('button');
      b.textContent = s.name;
      b.addEventListener('mouseenter', () => this.focus === 'nav' && this.selectSection(i));
      b.addEventListener('click', () => {
        this.selectSection(i);
        this.enter();
      });
      this.nav.appendChild(b);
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
  }

  private selectSection(i: number): void {
    this.sec = i;
    const s = this.sections[i];
    [...this.nav.children].forEach((b, j) => b.classList.toggle('sel', j === i));
    this.title.textContent = s.action ? '' : s.name;
    this.blurb.textContent = s.blurb;
    this.note.textContent = s.items.length === 0 ? (s.empty ?? '') : '';
    this.list.replaceChildren(
      ...s.items.map((it, j) => {
        const b = document.createElement('button');
        b.textContent = it.label();
        b.addEventListener('mouseenter', () => this.focus === 'items' && this.selectItem(j));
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
  }

  private choose(i: number): void {
    const it = this.sections[this.sec].items[i];
    if (!it) return;
    this.selectItem(i);
    this.note.textContent = it.run();
  }
}
