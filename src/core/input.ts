// Raw keys -> abstract actions (mirrors Godot's InputMap). Keyboard only, by design.

export type Action = 'thrust' | 'reverse' | 'rotL' | 'rotR' | 'strafeL' | 'strafeR' | 'fire' | 'resetMotion' | 'panel' | 'cycleWeapon' | 'cycleTarget' | 'release' | 'devTeleport' | 'devCreds' | 'devBreakEngine' | 'devHulk' | 'devJob' | 'mute';

export const BINDINGS: Record<string, Action> = {
  KeyW: 'thrust',
  ArrowUp: 'thrust',
  KeyS: 'reverse',
  ArrowDown: 'reverse',
  KeyA: 'rotL',
  ArrowLeft: 'rotL',
  KeyD: 'rotR',
  ArrowRight: 'rotR',
  KeyQ: 'strafeL',
  KeyE: 'strafeR',
  Space: 'fire',
  Tab: 'cycleWeapon',
  ShiftLeft: 'cycleTarget',
  KeyR: 'release',
  KeyZ: 'resetMotion',
  KeyM: 'mute',
  Backquote: 'panel',
  // Dev build, dev panel open only:
  KeyT: 'devTeleport',
  KeyC: 'devCreds',
  KeyX: 'devBreakEngine',
  KeyH: 'devHulk',
  // Dev build only: the job window.
  KeyJ: 'devJob',
};

const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;

export class Input {
  private held = new Set<Action>();
  private pressedQueue = new Set<Action>();
  /** Called immediately on key press, for UI-level actions (panel, help). */
  onPress?: (a: Action) => void;

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (isTyping(e.target)) return;
      const a = BINDINGS[e.code];
      if (!a) return;
      e.preventDefault();
      if (!e.repeat) {
        this.pressedQueue.add(a);
        this.onPress?.(a);
      }
      this.held.add(a);
    });
    target.addEventListener('keyup', (e) => {
      const a = BINDINGS[e.code];
      if (a) this.held.delete(a);
    });
    target.addEventListener('blur', () => this.held.clear());
  }

  down(a: Action): boolean {
    return this.held.has(a);
  }

  /** True on the first simulation step after the key went down. */
  pressed(a: Action): boolean {
    return this.pressedQueue.has(a);
  }

  /** Forget every key (e.g. on pausing, so nothing held carries on when play resumes). */
  clear(): void {
    this.held.clear();
    this.pressedQueue.clear();
  }

  /** Call after each simulation step. */
  endStep(): void {
    this.pressedQueue.clear();
  }
}
