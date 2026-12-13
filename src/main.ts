/// <reference types="vite/client" />
import { Input } from './core/input';
import { HULLS } from './data/hulls';
import { Renderer, type UiState } from './render/renderer';
import { Game } from './sim/game';
import { tuning } from './sim/tuning';
import { DockMenu } from './ui/dockMenu';
import { AchievementToasts } from './ui/achievementToast';
import { PauseMenu } from './ui/pauseMenu';
import { StartMenu } from './ui/startMenu';
import type { MenuSettings } from './ui/menu';
import { GameSounds } from './audio/gameSounds';

const STEP = 1 / 120; // fixed simulation timestep

const canvas = document.getElementById('game') as HTMLCanvasElement;
const input = new Input(window);
const game = new Game();
const renderer = new Renderer(canvas);
const ui: UiState = { dev: import.meta.env.DEV, devOpen: false };
// Recording the highlights reel (docs/HIGHLIGHTS-REEL.md): dev builds with ?reel start straight in the game (no
// start menu) with no dev hint, and the recorder can hide the HUD or the world (window.reelUi), snap the camera (window.reelRenderer) and stage with the live tuning (window.reelTuning) and the hulls (window.reelHulls).
const reel = import.meta.env.DEV && new URLSearchParams(location.search).has('reel');
if (reel) Object.assign(ui, { hideHint: true });
const sounds = new GameSounds(game, !!reel);

// The dev tuning panel only exists in dev builds (npm run dev); the live game doesn't have it.
let panel: { toggle(): void; readonly isOpen: boolean } | undefined;
if (import.meta.env.DEV)
  import('./ui/devPanel').then(({ DevPanel }) => {
    const p = new DevPanel(game);
    panel = p;
    // Sound (docs/SOUND.md): the volume, and the sound lab to make and choose the sounds.
    const f = p.gui.addFolder('Sound').close();
    f.add(sounds.sfx, 'volume', 0, 1, 0.05).name('Volume');
    f.add(sounds.sfx, 'cabinet').name('Arcade cabinet');
    f.add(sounds.sfx, 'falloff', 1, 10, 0.1).name('Distance falloff').onChange((v: number) => sounds.sfx.setFalloff(v));
    f.add({ lab: () => window.open('./sound-lab.html', 'sound-lab') }, 'lab').name('Open the sound lab');
  });
// Dev builds: J opens a window to build any kind of job and take it straight away.
let jobs: { toggle(): void } | undefined;
if (import.meta.env.DEV) import('./ui/devJobs').then(({ DevJobs }) => (jobs = new DevJobs(game)));

input.onPress = (a) => {
  if (a === 'mute') sounds.sfx.setMuted(!sounds.sfx.muted);
  if (a === 'panel') panel?.toggle();
  if (a === 'devJob') jobs?.toggle();
  // Dev shortcuts: only with the dev panel open.
  if (panel?.isOpen && a === 'resetMotion') game.devZeroMotion();
  if (panel?.isOpen && a === 'devTeleport') game.devTeleportToStation();
  if (panel?.isOpen && a === 'devCreds') game.credits += 100;
  if (panel?.isOpen && a === 'devBreakEngine') game.devDestroyRandomEngine();
  if (panel?.isOpen && a === 'devHulk') game.devHulk();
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
// The settings, the same in the start menu and the pause menu.
const settings: MenuSettings = { volume: { get: () => sounds.sfx.volume, set: (v) => (sounds.sfx.volume = v) } };
// The start menu: the world goes about its business round a random station behind it (no HUD, no world sound).
// START: a new game, as ever.
const start = new StartMenu(
  game,
  () => {
    game.resetWorld();
    ui.camAt = undefined;
    ui.hideHud = false;
    input.clear();
    canvas.focus();
  },
  settings,
);
function startMenu(): void {
  ui.camAt = game.showcase().pos;
  ui.hideHud = true;
  input.clear();
  start.show();
}
if (!reel) startMenu();
// ESC or P in flight: the game stops until you resume (not while docked: ESC is the station menu's).
const pause = new PauseMenu(
  game,
  () => !start.open && !game.docked && !game.gameOver,
  () => input.clear(),
  () => canvas.focus(),
  settings,
  () => startMenu(),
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
  sounds.update(pause.open, start.open);
  dockMenu.update(!start.open);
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
if (import.meta.env.DEV) Object.assign(window, { game, sounds: sounds.sfx });
if (reel) Object.assign(window, { reelUi: ui, reelRenderer: renderer, reelTuning: tuning, reelHulls: HULLS, reelSounds: sounds.sfx, reelGameSounds: sounds });
