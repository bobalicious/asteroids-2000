// The pause menu: ESC (or P) in flight. The game stops underneath until you resume.
// RESUME, and ACHIEVEMENTS: every achievement, in colour if you have it, greyed out if not (with how to get it,
// unless it's a hidden one: then its icon and name, but not how to get it).
// Keyboard-driven like the station menu: W/S or the arrows to move, ENTER or SPACE to choose, ESC to go back.

import { ACHIEVEMENTS, ACHIEVEMENT_IDS, RARITIES, type AchievementDef } from '../data/achievements';
import { drawAchievementBadge } from '../render/achievementBadge';
import type { Game } from '../sim/game';

const BADGE = 72;
/** What a hidden achievement shows in place of how to get it, until you have it. */
const HIDDEN_HOW = '??? KEEP PLAYING TO FIND IT';

const CSS = `
#pause { position: fixed; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center;
  background: rgba(4, 0, 12, 0.72); font: bold 16px "Courier New", ui-monospace, monospace; letter-spacing: 2px;
  color: #ff9ae0; text-shadow: 0 0 6px #ff6ad5; }
#pause[hidden] { display: none; }
#pause .panel { min-width: 420px; max-width: min(1000px, 92vw); max-height: 88vh; display: flex; flex-direction: column;
  padding: 28px 40px; background: rgba(8, 0, 16, 0.94); border: 1px solid #ff6ad5; box-shadow: 0 0 18px #ff6ad566; }
#pause .title { font-size: 26px; border-bottom: 2px solid #ff6ad5; box-shadow: 0 6px 10px -8px #ff6ad5; padding-bottom: 12px;
  margin-bottom: 22px; display: flex; justify-content: space-between; align-items: baseline; gap: 40px; }
#pause .title .count { font-size: 14px; color: #ffd25a; text-shadow: 0 0 6px #ffd25a; }
#pause .options { display: flex; flex-direction: column; gap: 10px; }
#pause button { all: unset; cursor: pointer; padding: 10px 16px; border: 1px solid transparent; color: #e8d0ff; }
#pause button.sel { border-color: #39f6ff; background: rgba(57, 246, 255, 0.1); color: #fff; text-shadow: 0 0 6px #39f6ff; }
#pause .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 28px; overflow-y: auto; padding-right: 8px;
  scrollbar-color: #6a2a5a transparent; }
#pause .ach { display: flex; align-items: center; gap: 14px; padding: 8px 10px; border: 1px solid #2a1a34; border-radius: 10px; }
#pause .ach canvas { width: ${BADGE}px; height: ${BADGE}px; flex: none; }
#pause .ach .name { font-size: 15px; margin: 3px 0 5px; }
#pause .ach .how { font-size: 12px; color: #e8d0ff; text-shadow: none; letter-spacing: 1px; }
#pause .ach .rar { font-size: 11px; }
#pause .ach.locked .name, #pause .ach.locked .rar { color: #6a6080 !important; text-shadow: none !important; }
#pause .ach.locked .how { color: #8a7a9a; }
#pause .keys { margin-top: 22px; font-size: 12px; color: #b06aa0; text-shadow: none; }
`;

type Screen = 'main' | 'achievements';

export class PauseMenu {
  open = false;
  private el: HTMLDivElement;
  private screen: Screen = 'main';
  private sel = 0;
  private readonly options: { label: () => string; run: () => void }[] = [
    { label: () => 'RESUME', run: () => this.close() },
    { label: () => `ACHIEVEMENTS  ${this.game.achievements.have.size} / ${ACHIEVEMENT_IDS.length}`, run: () => this.show('achievements') },
  ];

  /** `canPause`: whether the game can be paused right now (flying, not docked or over). `onClose`: back to the game. */
  constructor(private game: Game, private canPause: () => boolean, private onOpen: () => void, private onClose: () => void) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    this.el = document.createElement('div');
    this.el.id = 'pause';
    this.el.hidden = true;
    document.body.appendChild(this.el);

    // Capture phase, so these keys never reach the flight controls while it's open.
    window.addEventListener(
      'keydown',
      (e) => {
        const k = e.code;
        if (!this.open) {
          if ((k === 'Escape' || k === 'KeyP') && !e.repeat && this.canPause()) {
            e.preventDefault();
            e.stopPropagation();
            this.openMenu();
          }
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat && !(k.startsWith('Arrow') || k === 'KeyW' || k === 'KeyS')) return;
        if (this.screen === 'achievements') {
          if (k === 'Escape' || k === 'Enter' || k === 'Space') this.show('main');
          else if (k === 'KeyW' || k === 'ArrowUp') this.scroll(-1);
          else if (k === 'KeyS' || k === 'ArrowDown') this.scroll(1);
          return;
        }
        if (k === 'Escape' || k === 'KeyP') this.close();
        else if (k === 'KeyW' || k === 'ArrowUp') this.select((this.sel + this.options.length - 1) % this.options.length);
        else if (k === 'KeyS' || k === 'ArrowDown') this.select((this.sel + 1) % this.options.length);
        else if (k === 'Enter' || k === 'Space') {
          this.game.sound('ui.choose');
          this.options[this.sel].run();
        }
      },
      true,
    );
  }

  private openMenu(): void {
    this.game.sound('ui.pause');
    this.open = true;
    this.el.hidden = false;
    this.sel = 0;
    this.show('main');
    this.onOpen();
  }

  close(): void {
    this.game.sound('ui.resume');
    this.open = false;
    this.el.hidden = true;
    this.onClose();
  }

  private select(i: number): void {
    if (i !== this.sel) this.game.sound('ui.move');
    this.sel = i;
    this.el.querySelectorAll('.options button').forEach((b, j) => b.classList.toggle('sel', j === i));
  }

  private scroll(dir: number): void {
    const grid = this.el.querySelector('.grid');
    grid?.scrollBy({ top: dir * 120 });
  }

  private show(screen: Screen): void {
    this.screen = screen;
    if (screen === 'main') {
      this.el.innerHTML = `<div class="panel"><div class="title"><span>PAUSED</span></div><div class="options"></div><div class="keys">W / S SELECT  ·  ENTER CHOOSE  ·  ESC RESUME</div></div>`;
      const list = this.el.querySelector('.options')!;
      this.options.forEach((o, i) => {
        const b = document.createElement('button');
        b.textContent = o.label();
        b.addEventListener('mouseenter', () => this.select(i));
        b.addEventListener('click', () => {
          this.game.sound('ui.choose');
          o.run();
        });
        list.appendChild(b);
      });
      this.select(this.sel);
      return;
    }
    const a = this.game.achievements;
    this.el.innerHTML = `<div class="panel"><div class="title"><span>ACHIEVEMENTS</span><span class="count">${a.have.size} / ${ACHIEVEMENT_IDS.length} UNLOCKED</span></div><div class="grid"></div><div class="keys">ESC BACK</div></div>`;
    const grid = this.el.querySelector('.grid')!;
    const dpr = window.devicePixelRatio || 1;
    // Most common first (in the order RARITIES lists them); within each, the hidden ones last; then alphabetically by name.
    const rank = Object.keys(RARITIES);
    const ids = [...ACHIEVEMENT_IDS].sort((x, y) => {
      const dx: AchievementDef = ACHIEVEMENTS[x];
      const dy: AchievementDef = ACHIEVEMENTS[y];
      return rank.indexOf(dx.rarity) - rank.indexOf(dy.rarity) || Number(!!dx.hidden) - Number(!!dy.hidden) || dx.name.localeCompare(dy.name);
    });
    for (const id of ids) {
      const def: AchievementDef = ACHIEVEMENTS[id];
      const got = a.have.has(id);
      const secret = !got && !!def.hidden;
      const color = RARITIES[def.rarity].color;
      const card = document.createElement('div');
      card.className = `ach${got ? '' : ' locked'}`;
      if (got) card.style.borderColor = `${color}88`;
      const c = document.createElement('canvas');
      c.width = c.height = Math.round(BADGE * dpr);
      const ctx = c.getContext('2d')!;
      const pad = c.width * 0.1;
      drawAchievementBadge(ctx, id, pad, pad, c.width - 2 * pad, got ? 0.2 : 0, !got);
      const text = document.createElement('div');
      text.innerHTML =
        `<div class="rar" style="color:${color}">${RARITIES[def.rarity].name}${got ? '' : ' · LOCKED'}</div>` +
        `<div class="name" style="color:${color};text-shadow:0 0 8px ${color}">${def.name}</div>` +
        `<div class="how">${secret ? HIDDEN_HOW : def.description}</div>`;
      card.append(c, text);
      grid.appendChild(card);
    }
  }
}
