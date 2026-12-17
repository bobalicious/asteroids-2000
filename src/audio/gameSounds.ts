// The game's sound, each frame (docs/SOUND.md): plays the sound events the simulation made since the last frame
// (Game.sound), and holds the loops that follow what's going on (engines, beams, scraping, alarms, sirens).

import type { Game } from '../sim/game';
import { tuning } from '../sim/tuning';
import { ENTRY } from './catalogue';
import { BANK, Sfx } from './sfx';

export class GameSounds {
  readonly sfx: Sfx;
  private shieldWasOut = false;
  /**
   * Recording a reel that watches others (you docked far away): hear the world from here (the camera) instead of
   * from your ship, docked or not. Null in the game.
   */
  listenAt: (() => { x: number; y: number }) | null = null;

  /** `silent`: never starts (recording the highlights reel). */
  constructor(private game: Game, silent = false) {
    this.sfx = new Sfx(
      BANK,
      (at) => game.space.delta(this.listener(), at),
      () => tuning.camera.viewHeight,
    );
    // Browsers only allow sound after a key press or a click.
    const start = () => !silent && this.sfx.start();
    window.addEventListener('keydown', start, { capture: true });
    window.addEventListener('pointerdown', start, { capture: true });
  }

  /** Where you hear from: your ship, or the escape pod. */
  private listener() {
    return this.listenAt?.() ?? this.game.escape?.pos ?? this.game.ship.pos;
  }

  /** `paused`: everything holds its breath. `menuOnly`: the start menu: only the menu's own sounds, none from the world. */
  update(paused: boolean, menuOnly = false): void {
    const g = this.game;
    const sfx = this.sfx;
    const events = g.sounds;
    g.sounds = [];
    if (menuOnly) {
      for (const e of events) if (e.id.startsWith('ui.')) sfx.play(e.id);
      sfx.silence();
      return;
    }
    // (Paused, nothing moves: only the menu makes sounds.) Docked, you're inside the station: nothing from out in
    // the world (rocks, gunfire, explosions, sirens, events), only your own and the station's.
    const inside = g.docked && !this.listenAt;
    for (const e of events) if (!inside || ENTRY[e.id]?.hear === 'ui') sfx.play(e.id, e.at, e.k);
    if (paused) {
      sfx.silence();
      return;
    }
    this.loops();
    sfx.endFrame();
  }

  private loops(): void {
    const g = this.game;
    const sfx = this.sfx;
    const ship = g.ship;
    const flying = ship.alive && !g.docked;
    if (flying) {
      // Engines: the main engines and the jets, by how hard they're firing.
      let main = 0;
      let rcs = 0;
      ship.nozzles.forEach((n, i) => {
        if (!ship.engineAlive[i]) return;
        if (n.kind === 'main') main = Math.max(main, ship.nozzleLevels[i]);
        else rcs = Math.max(rcs, ship.nozzleLevels[i]);
      });
      sfx.hold('thrust', 'ship.thrust', main, undefined, main * 2);
      sfx.hold('jets', 'ship.jets', rcs);
      const w = g.weapons;
      if (w.tractorOn) sfx.hold('tractor', 'weapon.tractor', 1, undefined, w.tractorTarget ? 3 + w.tractorStrength * 5 : 0);
      if (w.scanOn) sfx.hold('scanner', 'weapon.scanner', 1, undefined, w.scanWhy ? -5 : w.scanProgress * 7);
      if (g.shipTouching) sfx.hold('scrape', 'scrape', Math.min(1, 0.3 + Math.hypot(ship.vel.x, ship.vel.y) / 200 + Math.abs(ship.angVel) / 3));
      // (Rising a little as it draws you in.)
      if (g.autoDocking) sfx.hold('pull', 'dock.pull', 1, undefined, Math.min(3, g.autoDockFor * 1.5) - 1);
      // Alarms.
      const frac = ship.shield / tuning.shield.max;
      if (ship.shield <= 0) sfx.hold('alert', 'warn.shieldOut', 1);
      else if (frac < tuning.shield.lowAlert) sfx.hold('alert', 'warn.shieldLow', 1);
      if (g.approachWarning > 0.05) sfx.hold('approach', 'warn.approach', g.approachWarning);
      const strain = Math.max(g.cargo.hold?.strain ?? 0, ...g.cargo.items.filter((c) => c.volatile).map((c) => c.strain));
      if (strain > 0.3) sfx.hold('volatile', 'warn.volatile', Math.min(1, (strain - 0.3) / 0.4), undefined, strain * 12);
    }
    // The shield back up after being knocked out.
    if (ship.shield <= 0) this.shieldWasOut = true;
    else if (this.shieldWasOut && ship.shield >= tuning.shield.max - 1e-6) {
      this.shieldWasOut = false;
      if (flying) sfx.play('hit.shieldUp');
    }
    if (g.docked && !this.listenAt) return;
    // The nearest police ship in a fight: its siren.
    let cop = null;
    let best = Infinity;
    for (const p of g.pilots.list) {
      if (p.role !== 'police' || !p.ship.alive || (p.mode !== 'attack' && p.mode !== 'evade')) continue;
      const d = g.space.delta(this.listener(), p.ship.pos);
      const dist = Math.hypot(d.x, d.y);
      if (dist < best) [cop, best] = [p, dist];
    }
    // (Warning: short bursts; then it's on.)
    if (cop && (!g.pilots.warningAt(cop) || g.time % 0.7 < 0.4)) sfx.hold('siren', 'npc.siren', 1, cop.ship.pos);
    // Space events: black holes and rifts.
    g.anomalies.items.forEach((a, i) => {
      if (a.kind === 'blackhole') sfx.hold(`bh${i}`, 'blackhole.hum', 1, a.pos);
      if (a.kind === 'rift') sfx.hold(`rift${i}`, 'rift.hum', 1, a.pos);
    });
  }
}
