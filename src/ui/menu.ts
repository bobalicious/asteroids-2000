// The game's menus (the start menu and the pause menu): one look and one set of screens, so they're always the
// same. A menu is a stack of screens: each has a title, a list of options (things to choose, or settings to change
// with A / D), and anything else it shows under them (the controls list, the achievements). ESC goes back a screen.
// The settings screens (Controls, Sound) are built here, once, for both menus.
// Keyboard-driven like the station menu: W/S or the arrows to move, ENTER or SPACE to choose, A/D or the arrows to
// change a setting, ESC to go back. The mouse works too.

import { ACHIEVEMENTS, ACHIEVEMENT_IDS, RARITIES, type AchievementDef } from '../data/achievements';
import { CONTROLS, DEV_CONTROLS } from '../data/controls';
import { drawAchievementBadge } from '../render/achievementBadge';
import type { Game } from '../sim/game';

const BADGE = 72;
/** What a hidden achievement shows in place of how to get it, until you have it. */
const HIDDEN_HOW = '??? KEEP PLAYING TO FIND IT';

const CSS = `
.gmenu { position: fixed; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center;
  background: rgba(4, 0, 12, 0.72); font: bold 16px "Delta-V", "Courier New", ui-monospace, monospace; font-synthesis: none; letter-spacing: 2px;
  color: #ff9ae0; text-shadow: 0 0 6px #ff6ad5; }
.gmenu[hidden] { display: none; }
.gmenu .panel { min-width: 420px; max-width: min(1000px, 92vw); max-height: 88vh; display: flex; flex-direction: column;
  padding: 28px 40px; background: rgba(8, 0, 16, 0.94); border: 1px solid #ff6ad5; box-shadow: 0 0 18px #ff6ad566; }
.gmenu .title { font-size: 26px; border-bottom: 2px solid #ff6ad5; box-shadow: 0 6px 10px -8px #ff6ad5; padding-bottom: 12px;
  margin-bottom: 22px; display: flex; justify-content: space-between; align-items: baseline; gap: 40px; }
.gmenu .title .count { font-size: 14px; color: #ffd25a; text-shadow: 0 0 6px #ffd25a; }
.gmenu .title.hero { font-size: 44px; letter-spacing: 8px; justify-content: center; color: #39f6ff;
  text-shadow: 0 0 10px #39f6ff, 0 0 24px #39f6ff88; }
.gmenu .sub { margin: -14px 0 22px; text-align: center; font-size: 12px; color: #b06aa0; text-shadow: none; }
.gmenu .note { margin-bottom: 20px; color: #e8d0ff; text-shadow: none; }
.gmenu .options { display: flex; flex-direction: column; gap: 10px; }
.gmenu button { all: unset; cursor: pointer; padding: 10px 16px; border: 1px solid transparent; color: #e8d0ff;
  display: flex; justify-content: space-between; align-items: center; gap: 30px; }
.gmenu button.sel { border-color: #39f6ff; background: rgba(57, 246, 255, 0.1); color: #fff; text-shadow: 0 0 6px #39f6ff; }
.gmenu .val { display: flex; align-items: center; gap: 12px; color: #ffd25a; text-shadow: 0 0 6px #ffd25a; }
.gmenu .bar { display: flex; gap: 3px; }
.gmenu .bar i { width: 10px; height: 16px; border: 1px solid #ffd25a88; }
.gmenu .pct { width: 4ch; text-align: right; } /* (always as wide as 100%, so the bar doesn't shift) */
.gmenu .bar i.on { background: #ffd25a; box-shadow: 0 0 6px #ffd25a; }
.gmenu .body { overflow-y: auto; padding-right: 8px; scrollbar-color: #6a2a5a transparent; }
.gmenu .options + .body { margin-top: 18px; }
.gmenu .ctl { display: grid; grid-template-columns: max-content 1fr; gap: 9px 40px; font-size: 14px; }
.gmenu .ctl .k { color: #39f6ff; text-shadow: 0 0 6px #39f6ff; }
.gmenu .ctl .w { color: #e8d0ff; text-shadow: none; }
.gmenu .ctl .dev { grid-column: 1 / -1; margin-top: 12px; font-size: 12px; color: #b06aa0; text-shadow: none; }
.gmenu .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 28px; }
.gmenu .ach { display: flex; align-items: center; gap: 14px; padding: 8px 10px; border: 1px solid #2a1a34; border-radius: 10px; }
.gmenu .ach canvas { width: ${BADGE}px; height: ${BADGE}px; flex: none; }
.gmenu .ach .name { font-size: 15px; margin: 3px 0 5px; }
.gmenu .ach .how { font-size: 12px; color: #e8d0ff; text-shadow: none; letter-spacing: 1px; }
.gmenu .ach .rar { font-size: 11px; }
.gmenu .ach.locked .name, .gmenu .ach.locked .rar { color: #6a6080 !important; text-shadow: none !important; }
.gmenu .ach.locked .how { color: #8a7a9a; }
.gmenu .keys { margin-top: 22px; font-size: 12px; color: #b06aa0; text-shadow: none; }
`;

export interface MenuItem {
  label: () => string;
  /** Choose it (ENTER, SPACE, a click). */
  run?: () => void;
  /** A setting: A / D (or the arrows) change it by `step`, between 0 and 1; shown as a bar of ten. */
  value?: { get(): number; set(v: number): void; step: number };
}

export interface MenuScreen {
  title: string;
  /** The title in large (the start menu's game name). */
  hero?: boolean;
  /** A line under a hero title. */
  sub?: string;
  /** A line of text above the options (a question). */
  note?: string;
  /** Right of the title (a count, say). */
  aside?: () => string;
  items?: MenuItem[];
  /** Anything shown under the options (a list, a grid); scrolled with W / S when there are no options. */
  body?: (into: HTMLElement) => void;
}

/** What the shared settings screens need: the sound's volume (0..1). */
export interface MenuSettings {
  volume: { get(): number; set(v: number): void };
}

let styled = false;

export class Menu {
  open = false;
  private el: HTMLDivElement;
  private stack: { screen: MenuScreen; sel: number }[] = [];
  /** Other keys that do what ESC does on the first screen (the pause menu: P too). */
  rootKeys: string[] = [];

  /**
   * `root`: its first screen, built each time it opens. `onRootEscape`: ESC on the first screen (null: it stays
   * open), and what the keys line calls it.
   */
  constructor(
    private game: Game,
    id: string,
    private root: () => MenuScreen,
    private onRootEscape: { label: string; run: () => void } | null,
  ) {
    if (!styled) {
      styled = true;
      const style = document.createElement('style');
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    this.el = document.createElement('div');
    this.el.id = id;
    this.el.className = 'gmenu';
    this.el.hidden = true;
    document.body.appendChild(this.el);
    // Capture phase, so these keys never reach the flight controls while it's open.
    window.addEventListener('keydown', (e) => this.key(e), true);
  }

  show(): void {
    this.open = true;
    this.el.hidden = false;
    this.stack = [{ screen: this.root(), sel: 0 }];
    this.draw();
  }

  hide(): void {
    this.open = false;
    this.el.hidden = true;
  }

  /** Into another screen (ESC comes back). */
  push(screen: MenuScreen): void {
    this.stack.push({ screen, sel: 0 });
    this.draw();
  }

  private get top() {
    return this.stack[this.stack.length - 1];
  }

  /** Back a screen (ESC); on the first screen, what ESC does there. */
  back(): void {
    if (this.stack.length > 1) {
      this.game.sound('ui.back');
      this.stack.pop();
      this.draw();
    } else this.onRootEscape?.run();
  }

  private key(e: KeyboardEvent): void {
    if (!this.open) return;
    e.preventDefault();
    // (Nothing else hears it: not the flight controls, nor whatever opens the menu.)
    e.stopImmediatePropagation();
    const k = e.code;
    const items = this.top.screen.items ?? [];
    const up = k === 'KeyW' || k === 'ArrowUp';
    const down = k === 'KeyS' || k === 'ArrowDown';
    const left = k === 'KeyA' || k === 'ArrowLeft';
    const right = k === 'KeyD' || k === 'ArrowRight';
    if (e.repeat && !(up || down || left || right)) return;
    if (k === 'Escape' || (this.stack.length === 1 && this.rootKeys.includes(k))) return this.back();
    if (!items.length) {
      // Nothing to choose: W / S scroll, ENTER goes back.
      if (up || down) this.el.querySelector('.body')?.scrollBy({ top: (up ? -1 : 1) * 120 });
      else if (k === 'Enter' || k === 'Space') this.back();
      return;
    }
    if (up) this.select((this.top.sel + items.length - 1) % items.length);
    else if (down) this.select((this.top.sel + 1) % items.length);
    else if ((left || right) && items[this.top.sel].value) this.change(items[this.top.sel], left ? -1 : 1);
    else if (k === 'Enter' || k === 'Space') this.choose(items[this.top.sel]);
  }

  private choose(it: MenuItem): void {
    if (!it.run) return;
    this.game.sound('ui.choose');
    it.run();
  }

  private change(it: MenuItem, dir: number): void {
    const v = it.value!;
    const was = v.get();
    v.set(Math.max(0, Math.min(1, +(Math.round((was + dir * v.step) / v.step) * v.step).toFixed(4))));
    if (v.get() !== was) this.game.sound('ui.move');
    this.draw();
  }

  private select(i: number): void {
    if (i !== this.top.sel) this.game.sound('ui.move');
    this.top.sel = i;
    this.el.querySelectorAll('.options button').forEach((b, j) => b.classList.toggle('sel', j === i));
  }

  private draw(): void {
    const { screen, sel } = this.top;
    const items = screen.items ?? [];
    const esc = this.stack.length > 1 ? 'BACK' : this.onRootEscape?.label;
    const keys = items.length
      ? ['W / S SELECT', items.some((it) => it.value) ? 'A / D CHANGE' : '', items.some((it) => it.run) ? 'ENTER CHOOSE' : '', esc ? `ESC ${esc}` : '']
      : ['W / S SCROLL', esc ? `ESC ${esc}` : ''];
    this.el.innerHTML =
      `<div class="panel"><div class="title${screen.hero ? ' hero' : ''}"><span>${screen.title}</span>${screen.aside ? `<span class="count">${screen.aside()}</span>` : ''}</div>` +
      (screen.sub ? `<div class="sub">${screen.sub}</div>` : '') +
      (screen.note ? `<div class="note">${screen.note}</div>` : '') +
      (items.length ? '<div class="options"></div>' : '') +
      (screen.body ? '<div class="body"></div>' : '') +
      `<div class="keys">${keys.filter(Boolean).join('  ·  ')}</div></div>`;
    const list = this.el.querySelector('.options');
    items.forEach((it, i) => {
      const b = document.createElement('button');
      b.innerHTML = `<span>${it.label()}</span>`;
      if (it.value) {
        const v = it.value.get();
        const n = Math.round(v * 10);
        const val = document.createElement('span');
        val.className = 'val';
        val.innerHTML = `<span class="bar">${Array.from({ length: 10 }, (_, j) => `<i${j < n ? ' class="on"' : ''}></i>`).join('')}</span><span class="pct">${Math.round(v * 100)}%</span>`;
        // Click along the bar to set it.
        val.querySelector('.bar')!.addEventListener('click', (e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          it.value!.set(Math.max(0, Math.min(1, Math.ceil(((e as MouseEvent).clientX - r.left) / (r.width / 10)) / 10)));
          this.game.sound('ui.move');
          this.draw();
        });
        b.appendChild(val);
      }
      b.addEventListener('mouseenter', () => this.select(i));
      b.addEventListener('click', () => this.choose(it));
      list!.appendChild(b);
    });
    if (screen.body) screen.body(this.el.querySelector('.body')!);
    this.select(Math.min(sel, Math.max(0, items.length - 1)));
  }
}

// ---------- the screens both menus share ----------

/** Settings: the same in the start menu and the pause menu. */
export function settingsScreen(menu: Menu, s: MenuSettings): MenuScreen {
  return {
    title: 'SETTINGS',
    items: [
      { label: () => 'CONTROLS', run: () => menu.push(controlsScreen()) },
      { label: () => 'SOUND', run: () => menu.push(soundScreen(s)) },
    ],
  };
}

/** The controls (remapping them comes later). */
export function controlsScreen(): MenuScreen {
  return {
    title: 'CONTROLS',
    body: (into) => {
      const row = (c: { keys: string; what: string }) => `<span class="k">${c.keys}</span><span class="w">${c.what}</span>`;
      into.innerHTML =
        `<div class="ctl">${CONTROLS.map(row).join('')}` +
        (import.meta.env.DEV ? `<div class="dev">DEV BUILD</div>${DEV_CONTROLS.map(row).join('')}` : '') +
        `</div>`;
    },
  };
}

/** Sound: the volume (more options later). */
export function soundScreen(s: MenuSettings): MenuScreen {
  return { title: 'SOUND', items: [{ label: () => 'VOLUME', value: { ...s.volume, step: 0.1 } }] };
}

/** Every achievement, in colour if you have it, greyed out if not (how to get it, unless it's a hidden one). */
export function achievementsScreen(game: Game): MenuScreen {
  const a = game.achievements;
  return {
    title: 'ACHIEVEMENTS',
    aside: () => `${a.have.size} / ${ACHIEVEMENT_IDS.length} UNLOCKED`,
    body: (into) => {
      const grid = document.createElement('div');
      grid.className = 'grid';
      into.appendChild(grid);
      const dpr = window.devicePixelRatio || 1;
      // Most common first (in the order RARITIES lists them); within each, the hidden ones last; then alphabetically.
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
    },
  };
}
