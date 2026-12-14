// The pause menu: ESC (or P) in flight, or docked (ESC on the station's section list, or P). The game stops
// underneath until you resume.
// RESUME, ACHIEVEMENTS (every achievement, in colour if you have it), SETTINGS (the same as the start menu's), and
// QUIT TO MENU (are you sure?: this game ends, back to the start menu).
// It looks exactly like the start menu: both are drawn by ui/menu.ts.

import type { Game } from '../sim/game';
import { Menu, type MenuSettings, achievementsScreen, settingsScreen } from './menu';

export class PauseMenu {
  private menu: Menu;

  /**
   * `canPause`: whether the game can be paused right now (not over, not behind the start menu). `onClose`: back to the game.
   * `onQuit`: back to the start menu (this game over).
   */
  constructor(
    private game: Game,
    private canPause: () => boolean,
    private onOpen: () => void,
    private onClose: () => void,
    settings: MenuSettings,
    private onQuit: () => void,
  ) {
    this.menu = new Menu(
      game,
      'pause',
      () => ({
        title: 'PAUSED',
        items: [
          { label: () => 'RESUME', run: () => this.close() },
          { label: () => 'ACHIEVEMENTS', run: () => this.menu.push(achievementsScreen(game)) },
          { label: () => 'SETTINGS', run: () => this.menu.push(settingsScreen(this.menu, settings)) },
          { label: () => 'QUIT TO MENU', run: () => this.menu.push(this.confirmQuit()) },
        ],
      }),
      { label: 'RESUME', run: () => this.close() },
    );
    this.menu.rootKeys = ['KeyP'];
    window.addEventListener(
      'keydown',
      (e) => {
        if (this.menu.open || e.repeat || (e.code !== 'Escape' && e.code !== 'KeyP') || !this.canPause()) return;
        e.preventDefault();
        e.stopPropagation();
        this.game.sound('ui.pause');
        this.menu.show();
        this.onOpen();
      },
      true,
    );
  }

  get open(): boolean {
    return this.menu.open;
  }

  /** Are you sure? NO is chosen to start with. */
  private confirmQuit() {
    return {
      title: 'QUIT TO MENU',
      note: this.quitNote(),
      items: [
        { label: () => 'NO, KEEP PLAYING', run: () => this.close() },
        {
          label: () => 'YES, QUIT TO MENU',
          run: () => {
            this.menu.hide();
            this.onQuit();
          },
        },
      ],
    };
  }

  /** What quitting costs you, by how the game saves (DESIGN §10, §11.4; wording PROPOSED). */
  private quitNote(): string {
    const g = this.game;
    if (g.mode === 'permadeath') return g.docked ? 'YOUR GAME WILL BE SAVED HERE, TO PICK UP LATER.' : 'ARE YOU SURE? ONLY QUITTING AT A STATION SAVES THE GAME: THIS ONE WILL BE LOST.';
    if (g.mode === 'auto') return 'ARE YOU SURE? LOADING THIS GAME TAKES YOU BACK TO THE LAST TIME YOU DOCKED.';
    if (g.mode === 'manual') return 'ARE YOU SURE? ANYTHING SINCE YOU LAST SAVED WILL BE LOST.';
    return 'ARE YOU SURE? THIS GAME WILL END.';
  }

  close(): void {
    this.game.sound('ui.resume');
    this.menu.hide();
    this.onClose();
  }
}
