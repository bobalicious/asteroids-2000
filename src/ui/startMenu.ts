// The start menu: the first thing you see. The game's name, START, ACHIEVEMENTS and SETTINGS (the same as the pause
// menu's, and drawn by the same code, ui/menu.ts, so the two always look alike). Behind it the world goes about its
// business round a random station (main.ts): ships and rocks, no sound.
// Game modes come later: one option per mode in place of START, or a screen of them (`options`).

import type { Game } from '../sim/game';
import { Menu, type MenuItem, type MenuSettings, achievementsScreen, settingsScreen } from './menu';

export class StartMenu {
  private menu: Menu;

  /** `onStart`: start a game. */
  constructor(game: Game, private onStart: () => void, settings: MenuSettings) {
    const options = (): MenuItem[] => [
      { label: () => 'START GAME', run: () => this.start() },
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

  private start(): void {
    this.menu.hide();
    this.onStart();
  }
}
