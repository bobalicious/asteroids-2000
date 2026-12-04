// The menu shown while docked at a station: Buy, Missions, Undock. Keyboard first (W/S or arrows, Enter/Space).

import type { Game } from '../sim/game';
import { tuning } from '../sim/tuning';

type Item = { label: string; empty?: string; action?: () => void };

export class DockMenu {
  private el: HTMLDivElement;
  private list: HTMLDivElement;
  private note: HTMLDivElement;
  private status: HTMLDivElement;
  private items: Item[];
  private sel = 0;
  private open = false;

  constructor(private game: Game, private onClose: () => void) {
    this.el = document.getElementById('dock') as HTMLDivElement;
    this.list = this.el.querySelector('.items') as HTMLDivElement;
    this.note = this.el.querySelector('.note') as HTMLDivElement;
    this.status = this.el.querySelector('.status') as HTMLDivElement;
    this.items = [
      { label: 'BUY', empty: 'NOTHING FOR SALE YET' },
      { label: 'MISSIONS', empty: 'NO MISSIONS AVAILABLE YET' },
      { label: 'UNDOCK', action: () => this.game.undock() },
    ];
    this.items.forEach((it, i) => {
      const b = document.createElement('button');
      b.textContent = it.label;
      b.addEventListener('mouseenter', () => this.select(i));
      b.addEventListener('click', () => this.choose(i));
      this.list.appendChild(b);
    });
    // Capture phase, so menu keys never reach the flight controls while it's open.
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.open) return;
        const k = e.code;
        if (k === 'KeyW' || k === 'ArrowUp') this.select((this.sel + this.items.length - 1) % this.items.length);
        else if (k === 'KeyS' || k === 'ArrowDown') this.select((this.sel + 1) % this.items.length);
        else if (k === 'Enter' || k === 'Space') {
          if (!e.repeat) this.choose(this.sel);
        } else return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      { capture: true },
    );
  }

  /** Call every frame: shows/hides with the docked state and updates the status line. */
  update(): void {
    const docked = this.game.docked && !this.game.gameOver;
    if (docked !== this.open) {
      this.open = docked;
      this.el.hidden = !docked;
      if (docked) {
        this.note.textContent = '';
        this.select(0);
      } else this.onClose();
    }
    if (docked) {
      const s = this.game.ship;
      const max = tuning.shield.max;
      this.status.textContent = s.shield >= max - 1e-6 ? 'SHIELD FULL' : `SHIELD RESTORING  ${Math.floor((s.shield / max) * 100)}%`;
    }
  }

  private select(i: number): void {
    this.sel = i;
    [...this.list.children].forEach((b, j) => b.classList.toggle('sel', j === i));
  }

  private choose(i: number): void {
    const it = this.items[i];
    this.select(i);
    if (it.action) it.action();
    else this.note.textContent = it.empty ?? '';
  }
}
