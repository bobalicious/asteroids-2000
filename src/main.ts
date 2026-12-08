/// <reference types="vite/client" />
import { Input } from './core/input';
import { HULLS } from './data/hulls';
import { Renderer, type UiState } from './render/renderer';
import { Game } from './sim/game';
import { tuning } from './sim/tuning';
import { DockMenu } from './ui/dockMenu';
import { AchievementToasts } from './ui/achievementToast';
import { PauseMenu } from './ui/pauseMenu';

const STEP = 1 / 120; // fixed simulation timestep

const canvas = document.getElementById('game') as HTMLCanvasElement;
const input = new Input(window);
const game = new Game();
const renderer = new Renderer(canvas);
const ui: UiState = { showHelp: true, dev: import.meta.env.DEV, devOpen: false };
// Recording the highlights reel (docs/HIGHLIGHTS-REEL.md): dev builds with ?reel start with the help shut and
// no help hint, and the recorder can hide the HUD or the world (window.reelUi), snap the camera (window.reelRenderer) and stage with the live tuning (window.reelTuning) and the hulls (window.reelHulls).
const reel = import.meta.env.DEV && new URLSearchParams(location.search).has('reel');
if (reel) Object.assign(ui, { showHelp: false, hideHint: true });

// The dev tuning panel only exists in dev builds (npm run dev); the live game doesn't have it.
let panel: { toggle(): void; readonly isOpen: boolean } | undefined;
if (import.meta.env.DEV) import('./ui/devPanel').then(({ DevPanel }) => (panel = new DevPanel(game)));
// Dev builds: J opens a window to build any kind of job and take it straight away.
let jobs: { toggle(): void } | undefined;
if (import.meta.env.DEV) import('./ui/devJobs').then(({ DevJobs }) => (jobs = new DevJobs(game)));

input.onPress = (a) => {
  if (a === 'help') ui.showHelp = !ui.showHelp;
  if (a === 'panel') panel?.toggle();
  if (a === 'devJob') jobs?.toggle();
  // Dev shortcuts: only with the dev panel open.
  if (panel?.isOpen && a === 'resetMotion') game.devZeroMotion();
  if (panel?.isOpen && a === 'devTeleport') game.devTeleportToStation();
  if (panel?.isOpen && a === 'devCreds') game.credits += 100;
  if (panel?.isOpen && a === 'devBreakEngine') game.devDestroyRandomEngine();
};
canvas.addEventListener('pointerdown', () => canvas.focus());

// Game over: offer a restart.
const restart = document.getElementById('restart') as HTMLButtonElement;
restart.addEventListener('click', () => {
  game.resetWorld();
  restart.hidden = true;
  canvas.focus();
});
canvas.focus();

const dockMenu = new DockMenu(game, () => canvas.focus());
const toasts = new AchievementToasts(game);
// ESC or P in flight: the game stops until you resume (not while docked: ESC is the station menu's).
const pause = new PauseMenu(
  game,
  () => !game.docked && !game.gameOver,
  () => input.clear(),
  () => canvas.focus(),
);
const fade = document.getElementById('fade') as HTMLDivElement;

let last = performance.now();
let acc = 0;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  // Paused: nothing moves (drawn with no time passing).
  acc = pause.open ? 0 : acc + dt;
  while (acc >= STEP) {
    game.step(STEP, input);
    input.endStep();
    acc -= STEP;
  }
  ui.devOpen = !!panel?.isOpen;
  game.devView = ui.devOpen;
  renderer.render(game, pause.open ? 0 : dt, ui);
  dockMenu.update();
  toasts.update(dt);
  fade.style.opacity = String(game.fade);
  if (game.gameOver && restart.hidden) {
    restart.hidden = false;
    restart.focus();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Dev builds only: expose the game for console poking and automated screenshots.
if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;
if (reel) Object.assign(window, { reelUi: ui, reelRenderer: renderer, reelTuning: tuning, reelHulls: HULLS });
