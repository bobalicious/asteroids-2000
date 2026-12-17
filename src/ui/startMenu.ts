// The start menu: the first thing you see. The game's name, NEW GAME, LOAD GAME, ACHIEVEMENTS and SETTINGS (the
// same as the pause menu's, and drawn by the same code, ui/menu.ts, so the two always look alike). Behind it the
// world goes about its business round a random station (main.ts): ships and rocks, no sound.
// NEW GAME: choose how it saves (DESIGN §10, §11.4), and a slot for it: the first empty one, or, all five full, one to
// overwrite (are you sure?). LOAD GAME: the five slots.

import type { Game } from '../sim/game';
import { type GameMode, MODE_NAMES, type SlotInfo, slots } from '../sim/saves';
import { Menu, type MenuItem, type MenuScreen, type MenuSettings, achievementsScreen, settingsScreen } from './menu';

const MODES: { mode: GameMode; what: string }[] = [
  { mode: 'permadeath', what: 'ONE LIFE. KEPT ONLY WHEN YOU QUIT AT A STATION' },
  { mode: 'auto', what: 'SAVED EVERY TIME YOU DOCK' },
  { mode: 'manual', what: 'SAVE WHEN YOU CHOOSE, AT ANY STATION' },
];

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const two = (n: number) => String(n).padStart(2, '0');

/** Play time as H:MM:SS. */
export function playTime(s: number): string {
  const t = Math.floor(s);
  return `${Math.floor(t / 3600)}:${two(Math.floor(t / 60) % 60)}:${two(t % 60)}`;
}

/** A slot, as the lists show it: two lines. */
export function slotLabel(i: number, info: SlotInfo | null): string {
  if (!info) return `SLOT ${i + 1} &nbsp;·&nbsp; EMPTY`;
  const d = new Date(info.at);
  const when = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
  return (
    `SLOT ${i + 1} &nbsp;·&nbsp; ${MODE_NAMES[info.mode]} &nbsp;·&nbsp; ${when}` +
    `<br><small style="opacity:.75">${info.ship} &nbsp;·&nbsp; ${info.station} &nbsp;·&nbsp; ${info.creds.toLocaleString('en-GB')} CREDS &nbsp;·&nbsp; ${playTime(info.played)} PLAYED</small>`
  );
}

export class StartMenu {
  private menu: Menu;

  /** `onStart`: start a new game, how it saves and in which slot. `onLoad`: load the game in a slot. */
  constructor(
    game: Game,
    private onStart: (mode: GameMode, slot: number) => void,
    private onLoad: (slot: number) => Promise<boolean>,
    settings: MenuSettings,
  ) {
    const options = (): MenuItem[] => [
      { label: () => 'NEW GAME', run: () => this.menu.push(this.modes()) },
      { label: () => 'LOAD GAME', run: () => this.menu.push(this.loads()) },
      { label: () => 'ACHIEVEMENTS', run: () => this.menu.push(achievementsScreen(game)) },
      { label: () => 'SETTINGS', run: () => this.menu.push(settingsScreen(this.menu, settings)) },
    ];
    this.menu = new Menu(game, 'start', () => ({ title: 'DELTA-V', hero: true, items: options() }), null);
  }

  get open(): boolean {
    return this.menu.open;
  }

  show(): void {
    this.menu.show();
  }

  /** A message over the menu (a save that wouldn't load): OK goes back. */
  message(text: string): void {
    this.menu.push({ title: 'LOAD GAME', note: text, items: [{ label: () => 'OK', run: () => this.menu.back() }] });
  }

  /** How the new game saves. */
  private modes(): MenuScreen {
    return {
      title: 'NEW GAME',
      note: 'HOW DOES THIS GAME SAVE?',
      items: MODES.map(({ mode, what }) => ({
        label: () => `${MODE_NAMES[mode]}<br><small style="opacity:.75">${what}</small>`,
        run: () => {
          const free = slots().findIndex((s) => !s);
          if (free >= 0) this.start(mode, free);
          else this.menu.push(this.overwrite(mode));
        },
      })),
    };
  }

  /** All five slots full: which to overwrite. */
  private overwrite(mode: GameMode): MenuScreen {
    return {
      title: 'CHOOSE A SLOT',
      note: 'ALL FIVE SLOTS ARE IN USE. WHICH GAME SHOULD THIS ONE REPLACE?',
      items: slots().map((info, i) => ({
        label: () => slotLabel(i, info),
        run: () =>
          this.menu.push({
            title: `SLOT ${i + 1}`,
            note: 'ARE YOU SURE? THE GAME SAVED THERE WILL BE LOST.',
            items: [
              { label: () => 'NO, GO BACK', run: () => this.menu.back() },
              { label: () => 'YES, REPLACE IT', run: () => this.start(mode, i) },
            ],
          }),
      })),
    };
  }

  /** The slots, to load one. */
  private loads(): MenuScreen {
    const all = slots();
    const items = all.flatMap((info, i) =>
      info
        ? [
            {
              label: () => slotLabel(i, info),
              run: () => {
                this.onLoad(i).then((ok) => {
                  if (ok) this.menu.hide();
                });
              },
            },
          ]
        : [],
    );
    return { title: 'LOAD GAME', note: items.length ? undefined : 'NO SAVED GAMES YET', items };
  }

  private start(mode: GameMode, slot: number): void {
    this.menu.hide();
    this.onStart(mode, slot);
  }
}
