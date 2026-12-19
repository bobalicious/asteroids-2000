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
import { GameOverMenu } from './ui/gameOverMenu';
import * as saves from './sim/saves';
import type { MenuSettings } from './ui/menu';
import { GameSounds } from './audio/gameSounds';
import { loadFontFace } from './font/gameText';

const STEP = 1 / 120; // fixed simulation timestep

loadFontFace();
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

canvas.focus();

// Saved games (DESIGN §10, §11.4). Saving and loading take a moment (the save's stored in the browser's database).
async function saveNow(): Promise<boolean> {
  try {
    await saves.save(game);
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
}
async function loadSlot(slot: number): Promise<boolean> {
  try {
    if (!(await saves.load(game, slot))) return false;
    // Permadeath: a save is used up by loading it; only quitting at a station again keeps the game.
    if (game.mode === 'permadeath') await saves.clear(slot);
  } catch (e) {
    // (It may be half loaded: back to the start menu, which starts the world afresh behind it.)
    console.error(e);
    startMenu();
    start.message('THAT GAME COULD NOT BE LOADED. THE GAME HAS CHANGED SINCE IT WAS SAVED (IT IS STILL IN DEVELOPMENT).');
    return false;
  }
  enterGame();
  return true;
}
/** Into the game (started or loaded): no start menu, the HUD on, the camera straight to the ship. */
let wasDocked = false;
let overSeen = false;
function enterGame(): void {
  ui.camAt = undefined;
  ui.hideHud = false;
  game.cuts++;
  input.clear();
  canvas.focus();
  wasDocked = game.docked;
  overSeen = false;
}

const dockMenu = new DockMenu(game, () => canvas.focus(), saveNow);
const toasts = new AchievementToasts(game);
// The settings, the same in the start menu and the pause menu.
const settings: MenuSettings = { volume: { get: () => sounds.sfx.volume, set: (v) => (sounds.sfx.volume = v) } };
// The start menu: the world goes about its business round a random station behind it (no HUD, no world sound).
// NEW GAME: a new game, how it saves and its slot (emptied: it was empty, or you chose to replace what was there).
// LOAD GAME: a slot.
const start = new StartMenu(
  game,
  (mode, slot) => {
    game.resetWorld();
    game.mode = mode;
    game.slot = slot;
    saves.clear(slot).catch((e) => console.error(e));
    enterGame();
  },
  loadSlot,
  settings,
);
function startMenu(): void {
  ui.camAt = game.showcase().pos;
  ui.hideHud = true;
  input.clear();
  start.show();
}
if (!reel) startMenu();
// ESC or P: the game stops until you resume, in flight or docked (there, ESC on the station's section list).
// Quitting a permadeath game at a station saves it.
const pause = new PauseMenu(
  game,
  () => !start.open && !game.gameOver,
  () => input.clear(),
  () => canvas.focus(),
  settings,
  () => {
    if (game.mode === 'permadeath' && game.docked) saveNow().then(() => startMenu());
    else startMenu();
  },
);
// Game over: back to the last save, or to the start menu. Permadeath: the save's wiped.
const over = new GameOverMenu(game, () => loadSlot(game.slot), () => startMenu());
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
  dockMenu.covered = pause.open;
  dockMenu.update(!start.open);
  // Auto-save: every time you dock (not when a game's loaded or started docked).
  if (!start.open && game.docked && !wasDocked && game.mode === 'auto' && !game.gameOver) saveNow().then((ok) => ok && dockMenu.notice('GAME SAVED'));
  wasDocked = game.docked;
  toasts.update(dt);
  fade.style.opacity = String(game.fade);
  if (game.gameOver && !overSeen && !start.open) {
    overSeen = true;
    if (game.mode === 'permadeath' && game.slot >= 0) saves.clear(game.slot).catch((e) => console.error(e));
    input.clear();
    over.show();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Dev builds only: expose the game for console poking and automated screenshots.
if (import.meta.env.DEV) Object.assign(window, { game, sounds: sounds.sfx });
if (reel) Object.assign(window, { reelOver: over, reelUi: ui, reelRenderer: renderer, reelTuning: tuning, reelHulls: HULLS, reelSounds: sounds.sfx, reelGameSounds: sounds });
