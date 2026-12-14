// Game over (DESIGN §10, §11.4): your ship destroyed with no escape pod. A game that saves (auto-save, manual save)
// offers RETURN TO LAST SAVE, if it has one, and RETURN TO MENU. Permadeath: its save is gone (main.ts wipes it),
// so only RETURN TO MENU. Drawn like the other menus (ui/menu.ts).

import type { Game } from '../sim/game';
import { slots } from '../sim/saves';
import { Menu, type MenuItem } from './menu';

export class GameOverMenu {
  private menu: Menu;

  /** `onReload`: back to the last save. `onMenu`: to the start menu. */
  constructor(
    private game: Game,
    private onReload: () => Promise<boolean>,
    private onMenu: () => void,
  ) {
    this.menu = new Menu(game, 'gameover', () => this.screen(), null);
  }

  get open(): boolean {
    return this.menu.open;
  }

  show(): void {
    this.menu.show();
  }

  hide(): void {
    this.menu.hide();
  }

  private screen() {
    const g = this.game;
    const saved = g.mode !== 'permadeath' && g.slot >= 0 && !!slots()[g.slot];
    const items: MenuItem[] = [];
    if (saved)
      items.push({
        label: () => 'RETURN TO LAST SAVE',
        run: () => {
          this.onReload().then((ok) => ok && this.menu.hide());
        },
      });
    items.push({
      label: () => 'RETURN TO MENU',
      run: () => {
        this.menu.hide();
        this.onMenu();
      },
    });
    const note = g.mode === 'permadeath' ? 'PERMADEATH: THIS GAME IS OVER FOR GOOD.' : saved ? undefined : 'THIS GAME WAS NEVER SAVED.';
    return { title: 'SHIP DESTROYED', note, items };
  }
}
