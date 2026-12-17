// Vector renderer: glowing lines on black, phosphor persistence, cheap bloom.
// Reads game state only; never changes the simulation (except reading/decaying nothing).

import { type V, add, clamp, clampLen, len, rotate, scale, sub, vec, fromAngle } from '../core/vec';
import { MINERALS } from '../data/minerals';
import { type ColorRole, SHIP_SCALE } from '../data/shipDef';
import { WEAPONS, ammoKind } from '../data/weapons';
import { CARGO } from '../data/cargo';
import { SCANS } from '../data/anomalies';
import { type Asteroid, type Game, POD_SCALE } from '../sim/game';
import type { Pilot } from '../sim/pilots';
import type { Ship } from '../sim/ship';
import { type Station } from '../sim/station';
import type { StrokeRole } from '../sim/stationParts';
import type { Anomaly } from '../sim/anomalies';
import type { Cargo } from '../sim/cargo';
import { tuning } from '../sim/tuning';
import { REPS, REP_KINDS } from '../data/reputation';

export const PALETTE: Record<ColorRole, string> & Record<string, string> = {
  hull: '#39f6ff',
  cockpit: '#ffffff',
  engine: '#5cc8ff',
  system: '#c8fff4',
  weapon: '#e8f0ff',
  wing: '#7fe9ff',
  rock: '#ffb020',
  flameMain: '#ff9a2e',
  flameCore: '#fff4b0',
  rcs: '#aef6ff',
  vel: '#2aa8c8',
  shield: '#4a8cff',
  grid: '#0a1c3f',
  gridMajor: '#123064',
  hud: '#39f6ff',
  hudDim: '#1f7f99',
  warn: '#ff3d6e',
  gold: '#ffd25a',
};

/**
 * Other pilots' ships (DESIGN §7.7): **always white** [DECIDED, standing rule]: police, posse, pirates, everyone.
 * Sides and roles show in marks round or on them (brackets, tags, police lights), never in the ship's own colour.
 */
const NPC_PALETTE: Record<ColorRole, string> = {
  hull: '#ffffff',
  cockpit: '#ffffff',
  engine: '#ffffff',
  weapon: '#ffffff',
};
/** Bounty tags and the pirate area. */
const BOUNTY_RED = '#ff4656';
/** Posse tags (DESIGN §8.6). */
const POSSE_GREEN = '#46ff6e';
/** Sides in a battle (§7.7): aggressors red, the defender's side green, police blue (always, so they read as police). */
const TEAM_PALETTES: Record<'aggressor' | 'defender' | 'police', Record<ColorRole, string>> = {
  aggressor: { hull: '#ff2a3c', cockpit: '#ff7a86', engine: '#ff4656', weapon: '#ff8c96' },
  defender: { hull: '#2aff5a', cockpit: '#8cffa6', engine: '#46ff6e', weapon: '#96ffae' },
  police: { hull: '#2a70ff', cockpit: '#7aa8ff', engine: '#3c80ff', weapon: '#8cb4ff' },
};

export interface UiState {
  /** Dev build: a hint for the dev panel's key. */
  dev: boolean;
  /** The dev panel is open. */
  devOpen: boolean;
  /** Recording the highlights reel (dev builds, ?reel): hide the dev hint, and the HUD or the world when a shot asks. */
  hideHint?: boolean;
  hideHud?: boolean;
  hideWorld?: boolean;
  /** Reel: hide the HUD's game title (while the title itself flies past, so it isn't on screen twice). */
  hideTitle?: boolean;
  /** The camera watches this point instead of your ship (the start menu's station; recording, in dev builds). */
  camAt?: V;
}

const FONT = '"Courier New", ui-monospace, monospace';

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private scene = document.createElement('canvas');
  /** Drawn over the scene once it's on the display (out of the bloom): ships' side marks and damage gauges. */
  private overlay: (() => void)[] = [];
  private sctx: CanvasRenderingContext2D;
  private b1 = document.createElement('canvas');
  private b2 = document.createElement('canvas');
  private W = 0;
  private H = 0;
  private dpr = 1;
  private zoom = 1;
  /** Camera position (wrapped world coords) and an unwrapped twin for parallax. */
  private cam = vec();
  private camTravel = vec();
  private camInit = false;
  /** Seconds since the last frame drawn. */
  private frameDt = 0;
  /** Each comet's tail direction (unit, pointing back), eased round as its path changes. */
  private cometTails = new WeakMap<Cargo, V>();
  /** Particles shed from comets' tails (world positions). */
  private cometDust: { pos: V; vel: V; life: number; max: number; ice: boolean }[] = [];
  private shakeOff = vec();
  private stars: { x: number; y: number; b: number }[][] = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.sctx = this.scene.getContext('2d')!;
    for (let layer = 0; layer < 3; layer++) {
      this.stars.push(Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), b: 0.3 + Math.random() * 0.7 })));
    }
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = Math.floor(window.innerWidth * this.dpr);
    this.H = Math.floor(window.innerHeight * this.dpr);
    for (const c of [this.canvas, this.scene]) {
      c.width = this.W;
      c.height = this.H;
    }
    this.b1.width = Math.max(1, this.W >> 2);
    this.b1.height = Math.max(1, this.H >> 2);
    this.b2.width = Math.max(1, this.W >> 3);
    this.b2.height = Math.max(1, this.H >> 3);
  }

  // ---------- camera ----------
  private cuts = -1;
  private updateCamera(game: Game, dt: number, camAt?: V): void {
    const { space } = game;
    // (Watching a point instead of the ship: it stands in for a still ship there.)
    const ship = camAt ? { pos: camAt, vel: vec() } : game.ship;
    const cfg = tuning.camera;
    this.zoom = this.H / cfg.viewHeight;
    if (!this.camInit) {
      this.cam = vec(ship.pos.x, ship.pos.y);
      this.camInit = true;
    }
    const target = add(ship.pos, clampLen(scale(ship.vel, cfg.lead), cfg.maxLead));
    const d = space.delta(this.cam, target);
    const k = 1 - Math.exp(-cfg.smoothing * dt);
    let move = scale(d, k);

    // Deadzone: never let the ship leave the central box.
    const hw = (this.W / this.zoom / 2) * cfg.deadzone;
    const hh = (this.H / this.zoom / 2) * cfg.deadzone;
    const o = space.delta(add(this.cam, move), ship.pos);
    if (o.x > hw) move.x += o.x - hw;
    if (o.x < -hw) move.x += o.x + hw;
    if (o.y > hh) move.y += o.y - hh;
    if (o.y < -hh) move.y += o.y + hh;

    this.cam = add(this.cam, move);
    this.camTravel = add(this.camTravel, move);
    space.wrap(this.cam);

    const s = game.shake * cfg.shake * 12 * this.dpr;
    this.shakeOff = vec((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }

  private toScreen(game: Game, p: V): V {
    const d = game.space.delta(this.cam, p);
    return vec(this.W / 2 + d.x * this.zoom + this.shakeOff.x, this.H / 2 + d.y * this.zoom + this.shakeOff.y);
  }

  private onScreen(s: V, r: number): boolean {
    const m = r * this.zoom + 50;
    return s.x > -m && s.y > -m && s.x < this.W + m && s.y < this.H + m;
  }

  // ---------- primitives ----------
  private stroke(ctx: CanvasRenderingContext2D, pts: V[], closed: boolean, color: string, width = 1.6, alpha = 1): void {
    if (pts.length < 2) return;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width * this.dpr;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    if (closed) ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private bodyPts(center: V, local: V[], angle: number, scaleBy = 1): V[] {
    return local.map((p) => add(center, scale(rotate(p, angle), this.zoom * scaleBy)));
  }

  // ---------- frame ----------
  render(game: Game, dt: number, ui: UiState): void {
    this.frameDt = dt;
    // A cut (waking up at a station, a new game): jump there rather than pan across the map.
    if (game.cuts !== this.cuts) {
      this.cuts = game.cuts;
      this.camInit = false;
      this.sctx.clearRect(0, 0, this.W, this.H);
    }
    this.updateCamera(game, dt, ui.camAt);
    const { ctx, sctx, W, H } = this;

    // Scene layer: fade previous frame (phosphor persistence), then draw additive lines.
    sctx.globalCompositeOperation = 'destination-out';
    sctx.fillStyle = `rgba(0,0,0,${1 - tuning.visual.persistence})`;
    sctx.fillRect(0, 0, W, H);
    sctx.globalCompositeOperation = 'lighter';
    sctx.lineCap = 'round';
    sctx.lineJoin = 'round';
    this.drawWorld(game);

    // Display: background, scene, bloom, HUD.
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (!ui.hideWorld) this.drawScene(game);
    ctx.globalCompositeOperation = 'source-over';
    // Marks and gauges on ships: over the scene, out of the glow (so they stay crisp and their colours true).
    if (!ui.hideWorld) for (const f of this.overlay) f();
    this.overlay.length = 0;
    if (!ui.hideHud) {
      this.drawHud(game, ui);
      this.drawScanTag(game);
    }
    this.drawPickupText(game);
    this.drawLossAlerts(game);
  }

  /** The world on the display: background, alerts behind the play field, the scene and its bloom. */
  private drawScene(game: Game): void {
    const { ctx, W, H } = this;
    this.drawBackground();
    this.drawAlert(game);
    this.drawApproachWarning(game);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.scene, 0, 0);
    if (tuning.visual.bloom > 0) {
      const c1 = this.b1.getContext('2d')!;
      const c2 = this.b2.getContext('2d')!;
      c1.clearRect(0, 0, this.b1.width, this.b1.height);
      c1.drawImage(this.scene, 0, 0, this.b1.width, this.b1.height);
      c2.clearRect(0, 0, this.b2.width, this.b2.height);
      c2.drawImage(this.b1, 0, 0, this.b2.width, this.b2.height);
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = tuning.visual.bloom;
      ctx.drawImage(this.b1, 0, 0, W, H);
      ctx.drawImage(this.b2, 0, 0, W, H);
      ctx.drawImage(this.b2, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  /** "X DESTROYED": starts small and red at the ship, then grows across the screen, lightening and fading. */
  private drawLossAlerts(game: Game): void {
    const { ctx, W, H, dpr } = this;
    const ship = this.toScreen(game, game.ship.pos);
    for (const a of game.lossAlerts) {
      const t = 1 - a.life / a.maxLife; // 0 -> 1
      // Hold small for a moment so it can be read, then grow out smoothly.
      const u = Math.max(0, (t - 0.15) / 0.85);
      const grow = u * u * (3 - 2 * u);
      const base = 14 * dpr;
      ctx.font = `bold ${base}px ${FONT}`;
      const fullScale = (W * 0.9) / Math.max(1, ctx.measureText(a.text).width);
      const scale = 1 + (fullScale - 1) * grow;
      // Its tone's colour, lightening as it grows; full strength at first, then fading out.
      const mix = Math.min(1, t * 1.3);
      const [c0, c1] = { warn: [[255, 61, 110], [255, 220, 230]], good: [[255, 205, 80], [255, 245, 205]], info: [[57, 246, 255], [215, 255, 255]] }[a.tone];
      const ch = (k: number) => Math.round(c0[k] + (c1[k] - c0[k]) * mix);
      const color = `rgb(${ch(0)},${ch(1)},${ch(2)})`;
      ctx.globalAlpha = t < 0.25 ? 1 : Math.max(0, 1 - (t - 0.25) / 0.75) ** 1.3;
      // From just above the ship towards the middle of the screen; stacked if several at once.
      // Each keeps its own line (below the ones before it), the gap growing with the text, but only so far
      // (about a tenth of the screen) so that a burst of them stays on screen.
      const gap = 20 * dpr * Math.min(scale, (H * 0.09) / (20 * dpr));
      const y = ship.y - 40 * dpr + (H * 0.42 - (ship.y - 40 * dpr)) * grow + a.slot * gap;
      const x = ship.x + (W / 2 - ship.x) * grow;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.font = `bold ${base}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = color;
      ctx.shadowBlur = 8 * dpr;
      ctx.fillStyle = color;
      ctx.fillText(a.text, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** Just under the ship while scanning: a progress bar and the time left (or why it isn't scanning). HUD layer. */
  private drawScanTag(game: Game): void {
    const w = game.weapons;
    const tg = w.scanTarget;
    if (!tg || !(w.scanOn || w.scanProgress > 0) || !game.ship.alive) return;
    const { ctx, dpr } = this;
    const p = this.toScreen(game, game.ship.pos);
    const ok = w.scanOn && !w.scanWhy;
    const col = ok ? '#d080ff' : '#9a7ab0';
    const bw = 90 * dpr;
    const bh = 6 * dpr;
    const by = p.y + (game.ship.radius + 22) * this.zoom;
    ctx.strokeStyle = col;
    ctx.lineWidth = dpr;
    ctx.strokeRect(p.x - bw / 2, by, bw, bh);
    ctx.fillStyle = col;
    ctx.fillRect(p.x - bw / 2, by, bw * Math.min(1, w.scanProgress), bh);
    const left = (1 - w.scanProgress) * SCANS[tg.kind].scanTime;
    this.text(w.scanOn && w.scanWhy ? w.scanWhy : `SCAN ${left.toFixed(1)}s`, p.x, by + bh + 6 * dpr, w.scanOn && w.scanWhy ? PALETTE.warn : col, 12, 'center');
  }

  /** Floating "+value" text where a fragment was collected. */
  private drawPickupText(game: Game): void {
    for (const p of game.pickups) {
      const s = this.toScreen(game, p.pos);
      const f = p.life / p.maxLife;
      this.ctx.globalAlpha = Math.min(1, f * 2);
      this.text(p.text, s.x, s.y - 30 * this.dpr, p.color, 20, 'center');
      this.ctx.globalAlpha = 1;
    }
  }

  private drawBackground(): void {
    const { ctx, W, H, zoom } = this;
    if (tuning.visual.stars) {
      this.stars.forEach((layer, li) => {
        const par = [0.08, 0.18, 0.32][li];
        ctx.fillStyle = ['#2a3a66', '#4a6aa0', '#9ab8ff'][li];
        for (const s of layer) {
          const x = (((s.x * W - this.camTravel.x * zoom * par) % W) + W) % W;
          const y = (((s.y * H - this.camTravel.y * zoom * par) % H) + H) % H;
          ctx.globalAlpha = s.b;
          const sz = (li + 1) * this.dpr;
          ctx.fillRect(x, y, sz, sz);
        }
      });
      ctx.globalAlpha = 1;
    }
    if (tuning.visual.grid) {
      const step = 200;
      const halfW = W / zoom / 2;
      const halfH = H / zoom / 2;
      ctx.lineWidth = this.dpr;
      const x0 = Math.floor((this.cam.x - halfW) / step) * step;
      const y0 = Math.floor((this.cam.y - halfH) / step) * step;
      for (let x = x0; x <= this.cam.x + halfW; x += step) {
        const sx = W / 2 + (x - this.cam.x) * zoom + this.shakeOff.x;
        ctx.strokeStyle = Math.round(x / step) % 5 === 0 ? PALETTE.gridMajor : PALETTE.grid;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, H);
        ctx.stroke();
      }
      for (let y = y0; y <= this.cam.y + halfH; y += step) {
        const sy = H / 2 + (y - this.cam.y) * zoom + this.shakeOff.y;
        ctx.strokeStyle = Math.round(y / step) % 5 === 0 ? PALETTE.gridMajor : PALETTE.grid;
        ctx.beginPath();
        ctx.moveTo(0, sy);
        ctx.lineTo(W, sy);
        ctx.stroke();
      }
    }
  }

  private drawWorld(game: Game): void {
    const ctx = this.sctx;
    const ship = game.ship;

    for (const st of game.stations) this.drawStation(game, st);
    for (const a of game.asteroids) this.drawRock(game, a);

    // Mineral fragments: their own colour and shape, with a soft pulse so they stand out from rocks.
    for (const f of game.fragments) {
      const s = this.toScreen(game, f.pos);
      if (!this.onScreen(s, f.radius * 2)) continue;
      const m = MINERALS[f.type];
      // About to go: it flickers, faster towards the end.
      const left = tuning.fragments.life - f.age;
      if (left < 3 && Math.sin(game.time * (10 + (3 - left) * 8)) < -0.2) continue;
      // A strong throb: size and brightness pulse together, plus a halo that swells out.
      const beat = 0.5 + 0.5 * Math.sin(game.time * 7 + f.pos.x * 0.01);
      const pts = (k: number) => this.bodyPts(s, f.shape.map(([x, y]) => vec(x * f.size, y * f.size)), f.angle, k);
      const size = 0.85 + 0.35 * beat;
      this.stroke(ctx, pts(size * 1.9), true, m.line, 1.2, 0.35 * beat);
      this.stroke(ctx, pts(size), true, m.line, 4, 0.3 + 0.3 * beat);
      this.stroke(ctx, pts(size), true, m.line, 1.8, 0.7 + 0.3 * beat);
      this.stroke(ctx, pts(size * 0.45), true, m.color, 1, 0.3 + 0.4 * beat);
      if (m.sparkle) {
        // Star glints flicker on the crystal's points, now and then flashing rainbow.
        const tips = pts(size);
        tips.forEach((p, i) => {
          const g = Math.sin(game.time * (9 + i * 2.3) + i * 1.7 + f.pos.x * 0.03);
          if (g < 0.55) return;
          const k = (g - 0.55) / 0.45;
          const r = (3 + 7 * k) * this.dpr;
          const rainbow = Math.sin(game.time * 2.1 + i) > 0.6;
          const c = rainbow ? `hsl(${(game.time * 240 + i * 70) % 360}, 100%, 72%)` : '#ffffff';
          this.stroke(ctx, [vec(p.x - r, p.y), vec(p.x + r, p.y)], false, c, 1.2, k);
          this.stroke(ctx, [vec(p.x, p.y - r), vec(p.x, p.y + r)], false, c, 1.2, k);
        });
      }
    }

    // Collection rings.
    for (const p of game.pickups) {
      const s = this.toScreen(game, p.pos);
      const f = p.life / p.maxLife;
      const r = (12 + 90 * (1 - f) ** 0.5) * this.zoom;
      const ring = Array.from({ length: 28 }, (_, i) => add(s, scale(vec(Math.cos((i / 28) * Math.PI * 2), Math.sin((i / 28) * Math.PI * 2)), r)));
      this.stroke(ctx, ring, true, p.color, 2.2 * f + 0.5, f);
    }

    // Particles.
    for (const p of game.particles) {
      const s = this.toScreen(game, p.pos);
      if (!this.onScreen(s, 0)) continue;
      const f = p.life / p.maxLife;
      const color = p.burn ? (f > 0.75 ? '#fff4b0' : f > 0.5 ? '#ffd25a' : f > 0.25 ? '#ff7a1a' : '#d0281a') : p.color;
      if (p.streak > 0) {
        const tail = add(s, scale(p.vel, -0.03 * this.zoom));
        this.stroke(ctx, [s, tail], false, color, Math.min(1.8, 0.9 * p.size), f);
      } else {
        ctx.globalAlpha = p.burn ? Math.min(1, f * 1.6) : f;
        ctx.fillStyle = color;
        const sz = Math.min(2.6, 1.1 * p.size) * this.dpr;
        ctx.fillRect(s.x - sz / 2, s.y - sz / 2, sz, sz);
        ctx.globalAlpha = 1;
      }
    }

    // Explosion debris: mini asteroids that shrink and fade as they burn up.
    // Ships going up: the whoomp, a flash then a shock ring racing out and thinning as it fades.
    for (const w of game.whoomps) {
      const s = this.toScreen(game, w.pos);
      const R = w.radius * this.zoom;
      if (!this.onScreen(s, R)) continue;
      const u = 1 - w.life / w.maxLife; // 0 → 1
      const out = 1 - (1 - u) ** 3; // (fast, then slowing)
      if (u < 0.35) {
        const k = 1 - u / 0.35;
        const fr = R * (0.25 + 0.45 * out);
        const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, fr);
        grad.addColorStop(0, `rgba(255,250,230,${0.9 * k})`);
        grad.addColorStop(0.4, `rgba(255,170,70,${0.55 * k})`);
        grad.addColorStop(1, 'rgba(255,90,30,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(s.x, s.y, fr, 0, Math.PI * 2);
        ctx.fill();
      }
      const ring = Array.from({ length: 48 }, (_, i) => add(s, scale(fromAngle((i / 48) * Math.PI * 2), R * out)));
      this.stroke(ctx, ring, true, '#ffd8a0', 1 + 5 * (1 - u), (1 - u) ** 1.5);
      this.stroke(ctx, ring.map((p) => add(s, scale(sub(p, s), 0.8))), true, '#ff9a2e', 1.2, 0.5 * (1 - u) ** 2);
    }
    for (const d of game.debris) {
      const s = this.toScreen(game, d.pos);
      if (!this.onScreen(s, 30)) continue;
      const f = d.life / d.maxLife;
      // A bit of a ship: a piece of its outline, in its colour, dimming (and glowing hot at first).
      if (d.bit) {
        const pts = this.bodyPts(s, d.shape, d.angle);
        if (f > 0.75) this.stroke(ctx, pts, false, '#fff4b0', 3, (f - 0.75) * 3);
        this.stroke(ctx, pts, false, d.bit, 1.8, Math.min(1, f * 1.6));
        continue;
      }
      this.stroke(ctx, this.bodyPts(s, d.shape, d.angle, 0.4 + 0.6 * f), true, f > 0.5 ? PALETTE.rock : '#ff7a1a', 1.8, Math.min(1, f * 2));
    }

    // Bullets: short bright streaks (the rapid cannon's are thinner and greener).
    for (const b of game.bullets) {
      const p = this.toScreen(game, b.pos);
      if (!this.onScreen(p, 0)) continue;
      const rapid = b.kind === 'rapid';
      // Near the end of its range it dims and shortens, then fizzles out (Game.fizzle).
      const end = Math.min(1, b.life / 0.18);
      const tail = add(p, scale(b.vel, (rapid ? -0.012 : -0.018) * this.zoom * (0.3 + 0.7 * end)));
      this.stroke(ctx, [p, tail], false, '#ffffff', rapid ? 1.5 : 2.2, 0.35 + 0.65 * end);
      this.stroke(ctx, [p, tail], false, rapid ? '#46ff9a' : PALETTE.hull, rapid ? 3 : 4, 0.35 * end);
    }

    this.drawAnomalies(game);
    this.drawCargo(game);
    this.drawWeaponEffects(game);

    this.drawPirateArea(game);
    const job = game.missions.active;
    for (const p of game.pilots.visible()) {
      const s = this.toScreen(game, p.ship.pos);
      if (!this.onScreen(s, p.ship.radius * 3)) continue;
      // A bounty's pirates, and your posse: tagged (in place of a side's mark).
      const wanted = job?.wanted?.find((w) => w.pilot === p && !w.done);
      const posse = p.role === 'posse' && job && p.jobId === job.id;
      if (wanted) this.overlay.push(() => this.drawTag(game, s, p.ship.radius * this.zoom, job!.kind === 'bounty' ? `BOUNTY ${wanted.share}` : 'WANTED', BOUNTY_RED));
      if (posse) this.overlay.push(() => this.drawTag(game, s, p.ship.radius * this.zoom, 'POSSE', POSSE_GREEN));
      const r = p.ship.radius * this.zoom;
      const mark = tuning.visual.teamMark;
      const team = this.teamColor(game, p);
      if (team && mark === 'glow') this.glowUnder(s, r, team);
      this.drawShip(game, p.ship, (i) => p.fitted[i] ?? undefined, this.teamPalette(game, p));
      if (team && !wanted && !posse && mark !== 'glow') this.overlay.push(() => this.drawTeamMark(s, r, team, mark));
      if (p.role === 'police') this.drawPoliceLights(game, p, s, r);
      // How much shield and hull it has left: always, or (the default) while it's in a fight, from the moment the
      // fight starts (whether it has fired or been hit yet or not).
      const sh = p.ship.shield / p.ship.shieldMax;
      const hu = p.ship.hull / p.ship.hullMax;
      if (tuning.visual.damageWhen === 'always' || game.pilots.battleOf(p.ship)) {
        const ds = this.drawDamage.bind(this, game, p, s, r, Math.max(0, sh), Math.max(0, hu));
        // (Wear is on the ship, so in the glowing scene; gauges over it, crisp.)
        if (tuning.visual.damageLook === 'wear') ds(this.sctx);
        else this.overlay.push(() => ds(this.ctx));
      }
    }
    if (ship.alive) {
      this.drawTractor(game);
      this.drawShip(game, ship);
    }
    if (game.escape) this.drawPod(game, game.escape);
  }

  /** The escape pod drifting away from the wreck, its beacon blinking. */
  private drawPod(game: Game, e: NonNullable<Game['escape']>): void {
    const ctx = this.sctx;
    const s = this.toScreen(game, e.pos);
    if (!this.onScreen(s, 40)) return;
    const k = POD_SCALE;
    for (const part of WEAPONS.pod.shape) {
      const pts = part.pts.map(([x, y]) => vec(x * k, y * k));
      this.stroke(ctx, this.bodyPts(s, pts, e.angle), !!part.closed, PALETTE.weapon, 1.6);
      this.stroke(ctx, this.bodyPts(s, pts, e.angle), !!part.closed, PALETTE.hull, 3.5, 0.3);
    }
    // The jet's flame while it launches.
    const puff = tuning.weapons.pod.puff;
    if (e.t < puff) {
      const back = rotate(vec(-1, 0), e.angle);
      const side = vec(-back.y, back.x);
      const p0 = add(s, scale(back, 2.2 * k * this.zoom));
      const L = (1 - e.t / puff) * 9 * k * this.zoom * (0.75 + Math.random() * 0.5);
      const w = 0.9 * k * this.zoom;
      this.stroke(ctx, [add(p0, scale(side, w)), add(p0, scale(back, L)), add(p0, scale(side, -w))], false, PALETTE.flameMain, 1.6);
      this.stroke(ctx, [p0, add(p0, scale(back, L * 0.55))], false, PALETTE.flameCore, 1.4);
    }
    if (Math.floor(e.t * 3) % 2 === 0) {
      const b = add(s, scale(rotate(vec(-1.3 * k, 0), e.angle), this.zoom));
      this.stroke(ctx, [b, add(b, vec(0.5, 0.5))], false, PALETTE.warn, 6);
    }
  }

  /** The station: segmented circular shield with impact ripples, hull, docking port with guide lights, thrusters. */
  private drawStation(game: Game, st: Station): void {
    const ctx = this.sctx;
    // Docking lights and the guidance beam only follow the ship at the station it's using.
    const here = st === game.station;
    const docked = here && game.docked;
    const autoDocking = here && game.autoDocking;
    const R = st.shieldRadius;
    const s = this.toScreen(game, add(st.pos, st.wobble));
    if (!this.onScreen(s, R + 40)) return;
    const z = this.zoom;
    const circle = (r: number, a0: number, a1: number, n: number) =>
      Array.from({ length: n + 1 }, (_, i) => add(s, scale(vec(Math.cos(a0 + ((a1 - a0) * i) / n), Math.sin(a0 + ((a1 - a0) * i) / n)), r * z)));

    // Shield: slowly turning dashed ring, brightening where it has just been hit.
    const segs = 36;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2 + game.time * 0.05;
      const a1 = a0 + (Math.PI * 2) / segs * 0.7;
      let hit = 0;
      for (const rp of st.ripples) {
        let da = Math.abs((((a0 - rp.angle) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
        const w = 0.6 * Math.sqrt(rp.size); // how much of the shield lights up
        if (da < w) hit = Math.max(hit, Math.min(1, rp.life * (0.4 + 0.4 * rp.size)) * (1 - da / w));
      }
      const glow = Math.max(hit, st.pulse * 0.7);
      this.stroke(ctx, circle(R, a0, a1, 3), false, glow > 0.05 ? '#e8b0ff' : '#5a2a90', 1.2 + 2 * glow, 0.35 + 0.65 * glow);
    }
    // The whole shield pulses after a hit: a bright ring swelling out and fading.
    if (st.pulse > 0.02) this.stroke(ctx, circle(R * (1 + 0.04 * (1 - st.pulse)), 0, Math.PI * 2, 72), true, '#c890ff', 1 + 3 * st.pulse, 0.5 * st.pulse);
    // Electrical arcs crackling over the shield around each fresh impact.
    for (const rp of st.ripples) {
      if (rp.life < 0.3) continue;
      const k = (rp.life - 0.3) / 0.7;
      // Bigger hits: more arcs, longer and wilder (a light shot a couple of small ones).
      const big = Math.sqrt(rp.size);
      for (let b = 0; b < 1 + Math.round((1 + 4 * k) * rp.size); b++) {
        const a0 = rp.angle + (Math.random() - 0.5) * 0.5 * big;
        const span = (0.08 + Math.random() * 0.25) * big * (Math.random() < 0.5 ? -1 : 1);
        const n = 6;
        const pts: V[] = [];
        for (let i = 0; i <= n; i++) {
          const ang = a0 + (span * i) / n;
          const off = i === 0 || i === n ? 0 : (Math.random() - 0.5) * 26 * big;
          pts.push(add(s, scale(vec(Math.cos(ang), Math.sin(ang)), (R + off) * z)));
        }
        this.stroke(ctx, pts, false, '#b080ff', 1.4 + big, 0.7 * k);
        this.stroke(ctx, pts, false, '#ffffff', 1, k);
      }
    }
    for (const rp of st.ripples) {
      // A ripple spreading along the shield from the impact.
      const big = Math.sqrt(rp.size);
      const spread = ((1 - rp.life) * 0.9 + 0.1) * big;
      this.stroke(ctx, circle(R + 6 * rp.life * big, rp.angle - spread, rp.angle + spread, 10), false, '#ffffff', 0.8 + 0.6 * big, Math.min(1, rp.life * 0.8 * big));
    }

    // Structure: whatever parts the station is built from (sim/stationParts.ts).
    const P = (x: number, y: number) => add(s, scale(rotate(vec(x, y), st.angle), z));
    const PV = (p: V) => P(p.x, p.y);
    const pulse = 0.6 + 0.4 * Math.sin(game.time * 2);
    const STYLE: Record<StrokeRole, { color: string; alpha: number }> = {
      frame: { color: '#c04aa0', alpha: 1 },
      light: { color: '#ff9ae0', alpha: 1 },
      panel: { color: '#3a5ae0', alpha: 1 },
      grid: { color: '#2a3aa8', alpha: 0.8 },
      radiator: { color: '#8a8aa8', alpha: 0.8 },
      glow: { color: '#ff9ae0', alpha: pulse },
    };
    for (const k of st.layout.strokes) this.stroke(ctx, k.pts.map(PV), k.closed, STYLE[k.role].color, k.width, STYLE[k.role].alpha);
    // Lit windows twinkle; navigation beacons blink, red on one side of the station and green on the other.
    const blinkOn = Math.floor(game.time * 1.5) % 2 === 0;
    for (const l of st.layout.lamps) {
      const p = PV(l.at);
      if (l.kind === 'window') {
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(game.time * 1.3 + l.at.x + l.at.y);
        ctx.fillStyle = '#ffe9a0';
      } else {
        ctx.globalAlpha = blinkOn ? 1 : 0.15;
        ctx.fillStyle = l.at.y < 0 ? '#ff3030' : '#30ff60';
      }
      const sz = (l.kind === 'window' ? 2 : 3) * this.dpr;
      ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
    }
    ctx.globalAlpha = 1;

    // Guide lights that run towards each docking port. The port in use shows whether you're slow enough; the others idle.
    const ship = game.ship;
    const ready = docked || autoDocking || (here && len(ship.vel) < tuning.station.dockSpeed);
    // Coming in too fast (the collision warning): every landing light pulses bright red, all together.
    const danger = here ? game.approachWarning : 0;
    const redPulse = 0.5 + 0.5 * Math.sin(game.time * 9);
    st.layout.ports.forEach((port, pi) => {
      const live = here && pi === st.port;
      const light = !live ? '#ffb020' : docked || autoDocking ? '#39f6ff' : ready ? '#40ff70' : '#ffb020';
      const Q = (x: number, y: number) => PV(add(port.at, rotate(vec(x, y), port.angle)));
      for (let k = 0; k < 4; k++) {
        const on = live ? docked || Math.floor(game.time * 6) % 4 === 3 - k : Math.floor(game.time * 2) % 4 === 3 - k;
        for (const y of [-24, 24]) {
          const p = Q(30 + k * 28, y);
          const sz = 3 * this.dpr;
          ctx.globalAlpha = (on ? (live ? 1 : 0.5) : live ? 0.25 : 0.12) * (1 - danger);
          ctx.fillStyle = light;
          ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
          if (danger > 0.01) {
            const rs = sz * (1.6 + 0.8 * redPulse);
            ctx.globalAlpha = danger * (0.35 + 0.65 * redPulse);
            ctx.fillStyle = '#ff2a3a';
            ctx.fillRect(p.x - rs / 2, p.y - rs / 2, rs, rs);
            ctx.globalAlpha = danger * 0.25 * redPulse;
            ctx.fillRect(p.x - rs * 1.5, p.y - rs * 1.5, rs * 3, rs * 3);
          }
        }
      }
    });
    ctx.globalAlpha = 1;

    // Auto-docking: a guidance beam from the port mouth holding the ship as the station draws it in.
    if (autoDocking) {
      const port = st.layout.ports[st.port];
      const Q = (x: number, y: number) => PV(add(port.at, rotate(vec(x, y), port.angle)));
      const sp = this.toScreen(game, ship.pos);
      const nose = add(sp, scale(rotate(vec(ship.noseDist, 0), ship.angle), z));
      const side = scale(rotate(vec(0, 1), ship.angle), 12 * z);
      for (const sgn of [-1, 1]) this.stroke(ctx, [Q(0, sgn * 11), add(nose, scale(side, sgn))], false, '#39f6ff', 1.2, 0.6);
      for (let k = 0; k < 4; k++) {
        const t = (game.time * 1.8 + k / 4) % 1;
        const a = add(Q(0, -11), scale(sub(sub(nose, side), Q(0, -11)), t));
        const b = add(Q(0, 11), scale(sub(add(nose, side), Q(0, 11)), t));
        this.stroke(ctx, [a, b], false, '#39f6ff', 1.2, 0.3 + 0.5 * (1 - t));
      }
    }

    // Station-keeping thrusters.
    for (let i = 0; i < st.thrust.length; i++) {
      const lvl = st.thrust[i];
      if (lvl < 0.03) continue;
      const { at, dir: d } = st.thruster(i);
      const side = vec(-d.y, d.x);
      const p = add(s, scale(sub(at, st.pos), z));
      const L = 26 * lvl * (0.75 + Math.random() * 0.5) * z;
      const w = 5 * z;
      this.stroke(ctx, [add(p, scale(side, w)), add(p, scale(d, L)), sub(p, scale(side, w))], false, '#ff9ae0', 1.6);
      this.stroke(ctx, [p, add(p, scale(d, L * 0.55))], false, '#ffffff', 1.2);
    }
  }

  /** Missiles, explosion rings, shockwave fronts, the fitted tractor beam, and homing target boxes. */
  private drawWeaponEffects(game: Game): void {
    const ctx = this.sctx;
    const w = game.weapons;
    const z = this.zoom;
    // Missiles: a small dart with a visible engine flame while it's burning.
    for (const m of w.missiles) {
      const s = this.toScreen(game, m.pos);
      if (!this.onScreen(s, 20)) continue;
      const homing = m.kind === 'homing';
      const L = homing ? 7 : 9;
      const body = [vec(L, 0), vec(-L * 0.6, -L * 0.35), vec(-L * 0.4, 0), vec(-L * 0.6, L * 0.35)];
      this.stroke(ctx, this.bodyPts(s, body, m.angle), true, homing ? '#ff9ae0' : '#ffffff', 1.4);
      if (m.thrusting) {
        const back = rotate(vec(-L * 0.5, 0), m.angle);
        const tip = rotate(vec(-L * (1.6 + Math.random() * 0.8), 0), m.angle);
        this.stroke(ctx, [add(s, scale(back, z)), add(s, scale(tip, z))], false, homing ? '#ff6ad5' : '#ff9a2e', 3, 0.8);
        this.stroke(ctx, [add(s, scale(back, z)), add(s, scale(tip, z * 0.6))], false, '#fff4b0', 1.4, 0.9);
      }
    }
    // Explosion rings.
    for (const b of w.blasts) {
      const s = this.toScreen(game, b.pos);
      const f = b.life / b.maxLife;
      const r = b.radius * (1 - f * f) * z;
      const ring = Array.from({ length: 36 }, (_, i) => add(s, scale(vec(Math.cos((i / 36) * Math.PI * 2), Math.sin((i / 36) * Math.PI * 2)), r)));
      this.stroke(ctx, ring, true, b.color, 1 + 3 * f, f);
      this.stroke(ctx, ring.map((p) => add(s, scale(sub(p, s), 0.8))), true, '#ffffff', 1, f * 0.6);
    }
    // Shockwave fronts: rippling arcs that grow out across the cone, wobbling more and fading towards full range.
    const sw = tuning.weapons.shockwave;
    for (const wave of w.waves) {
      const s = this.toScreen(game, wave.origin);
      const f = Math.max(0, 1 - wave.r / sw.range);
      const half = (sw.coneDeg / 2) * (Math.PI / 180);
      const N = 40;
      for (const [k, a, col] of [[1, 1, '#9fe8ff'], [0.9, 0.55, '#ffffff'], [0.78, 0.3, '#5fb8ff']] as const) {
        const r0 = wave.r * k;
        const amp = (4 + wave.r * 0.04) * (0.4 + 0.6 * (1 - f));
        const arc = Array.from({ length: N + 1 }, (_, i) => {
          const u = i / N;
          // Taper the ripple to nothing at the cone's edges so the arc ends softly.
          const ripple = amp * Math.sin(u * Math.PI) * Math.sin(u * 14 + wave.phase + game.time * 18 + k * 3);
          return add(s, scale(rotate(vec(1, 0), wave.angle - half + 2 * half * u), (r0 + ripple) * z));
        });
        this.stroke(ctx, arc, false, col, 2.5 * f + 0.5, f * a);
      }
    }
    if (!game.ship.alive || game.docked) return;
    const kind = w.selectedKind();
    // Tractor beam, while held: a narrow cone with rings sweeping in towards the emitter, fading with distance,
    // and a tether reeling in whatever it has hold of.
    if (w.tractorOn) {
      const t = tuning.weapons.tractor;
      const hp = game.loadout.current();
      if (hp !== undefined) {
        const { pos, dir } = w.muzzle(hp);
        const s = this.toScreen(game, pos);
        const a = Math.atan2(dir.y, dir.x);
        const half = t.beamDeg * (Math.PI / 180);
        const COL = '#7fe9ff';
        const at = (r: number, off: number) => add(s, scale(rotate(vec(1, 0), a + off), r * z));
        // Edges: in short pieces, each fainter than the last.
        const n = 10;
        for (let i = 0; i < n; i++) {
          const fade = 1 - (i + 0.5) / n;
          for (const sgn of [-1, 1]) this.stroke(ctx, [at((t.range * i) / n, sgn * half), at((t.range * (i + 1)) / n, sgn * half)], false, COL, 1, 0.4 * fade);
        }
        // Rings travelling inwards: each starts faint at the far end and brightens as it nears the ship.
        const rings = 7;
        for (let k = 0; k < rings; k++) {
          const f = 1 - ((game.time * 0.9 + k / rings) % 1); // 1 = far end, 0 = emitter
          const r = t.range * f;
          if (r < 8) continue;
          const fade = 1 - f;
          const arc = Array.from({ length: 7 }, (_, i) => at(r, -half + (2 * half * i) / 6));
          this.stroke(ctx, arc, false, COL, 1 + 1.2 * fade, 0.1 + 0.6 * fade * fade);
        }
        // The tether: converging lines to the target with rungs reeling in, as strong as the pull.
        const tg = w.tractorTarget;
        if (tg) {
          const k = w.tractorStrength;
          const p = add(s, scale(game.space.delta(pos, tg.pos), z));
          const d = sub(p, s);
          const L = len(d);
          if (L > 1) {
            const u = scale(d, 1 / L);
            const side = vec(-u.y, u.x);
            const wTarget = tg.radius * 0.9 * z;
            const w0 = 3 * this.dpr;
            for (const sgn of [-1, 1]) this.stroke(ctx, [add(s, scale(side, sgn * w0)), add(p, scale(side, sgn * wTarget))], false, COL, 1.2, 0.25 + 0.5 * k);
            for (let i = 0; i < 6; i++) {
              const f = 1 - ((game.time * 2.2 + i / 6) % 1);
              const c = add(s, scale(d, f));
              const hw = w0 + (wTarget - w0) * f;
              this.stroke(ctx, [add(c, scale(side, hw)), sub(c, scale(side, hw))], false, COL, 1.3, (0.2 + 0.8 * k) * (0.3 + 0.7 * (1 - f)));
            }
            // A ring gripping the target.
            const grip = (tg.radius + 6) * z * (1 + 0.08 * Math.sin(game.time * 14));
            const ring = Array.from({ length: 25 }, (_, i) => add(p, scale(rotate(vec(1, 0), (i / 24) * Math.PI * 2), grip)));
            this.stroke(ctx, ring, false, COL, 1.2, 0.2 + 0.6 * k);
          }
        }
      }
    }
    // Scanner, while held: a sweeping fan from the emitter; on the target, brackets that close in as the scan runs.
    if (w.scanOn) {
      const t = tuning.weapons.scanner;
      const hp = game.loadout.current();
      if (hp !== undefined) {
        const { pos, dir } = w.muzzle(hp);
        const s = this.toScreen(game, pos);
        const a = Math.atan2(dir.y, dir.x);
        const half = t.coneDeg * (Math.PI / 180);
        const sweep = a + half * Math.sin(game.time * 6);
        const COL = '#d080ff';
        const at = (ang: number, r: number) => add(s, scale(rotate(vec(1, 0), ang), r * z));
        for (const sgn of [-1, 1]) this.stroke(ctx, [s, at(a + sgn * half, t.range)], false, COL, 1, 0.25);
        this.stroke(ctx, [s, at(sweep, t.range)], false, COL, 1.4, 0.6);
      }
    }
    if (w.scanTarget && (w.scanOn || w.scanProgress > 0)) {
      const tg = w.scanTarget;
      const p = this.toScreen(game, tg.pos);
      const ok = w.scanOn && !w.scanWhy;
      const r = (tg.radius + 30) * z * (1.6 - 0.6 * w.scanProgress);
      const c = r * 0.35;
      const col = ok ? '#d080ff' : '#7a5a90';
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const corner = add(p, vec(sx * r, sy * r));
        this.stroke(ctx, [add(corner, vec(-sx * c, 0)), corner, add(corner, vec(0, -sy * c))], false, col, 2, ok ? 0.7 + 0.3 * Math.sin(game.time * 12) : 0.7);
      }

    }
    // Homing: a box on the locked target.
    const target = kind === 'homing' ? w.homingTarget() : null;
    if (target) {
      const p = this.toScreen(game, target.pos);
      const r = (target.radius + 14) * z;
      const c = r * 0.35;
      const pulse = 0.7 + 0.3 * Math.sin(game.time * 10);
      const COL = '#ff6ad5';
      const look = tuning.visual.homingLook;
      if (look === 'box') {
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const corner = add(p, vec(sx * r, sy * r));
          this.stroke(ctx, [add(corner, vec(-sx * c, 0)), corner, add(corner, vec(0, -sy * c))], false, COL, 2.2, pulse);
        }
      } else if (look === 'diamond') {
        // Corners of a diamond, turning slowly.
        const rr = r * 1.35;
        for (let i = 0; i < 4; i++) {
          const a = game.time * 1.5 + (i * Math.PI) / 2;
          const tip = add(p, scale(fromAngle(a), rr));
          const l = rr * 0.4;
          this.stroke(ctx, [add(tip, scale(fromAngle(a + Math.PI * 0.75), l)), tip, add(tip, scale(fromAngle(a - Math.PI * 0.75), l))], false, COL, 2.2, pulse);
        }
      } else if (look === 'reticle') {
        // A gunsight: a ring with four ticks pointing in, and a dot on it.
        const rr = r * 1.25;
        this.stroke(ctx, Array.from({ length: 36 }, (_, i) => add(p, scale(fromAngle((i / 36) * Math.PI * 2), rr))), true, COL, 1.6, pulse);
        for (let i = 0; i < 4; i++) {
          const u = fromAngle((i * Math.PI) / 2 + Math.PI / 4);
          this.stroke(ctx, [add(p, scale(u, rr * 1.25)), add(p, scale(u, rr * 0.7))], false, COL, 2.2, pulse);
        }
        ctx.globalAlpha = pulse;
        ctx.fillStyle = COL;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5 * this.dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        // Chevrons: four arrowheads moving in a little on it, then back out to go again (fading in out there, so
        // the reset doesn't jump).
        const k = (game.time * 1.2) % 1;
        const rr = r * (1.6 - 0.4 * k);
        const fade = Math.min(1, k / 0.2);
        for (let i = 0; i < 4; i++) {
          const u = fromAngle((i * Math.PI) / 2);
          const tip = add(p, scale(u, rr));
          const sd = vec(-u.y, u.x);
          const l = r * 0.3;
          this.stroke(ctx, [add(add(tip, scale(u, l)), scale(sd, l)), tip, add(add(tip, scale(u, l)), scale(sd, -l))], false, COL, 2.4, fade);
        }
      }
    }
  }

  /** Tractor beam: a shimmering cone from the ship to each fragment being pulled in. */
  private drawTractor(game: Game): void {
    const ctx = this.sctx;
    const ship = game.ship;
    const s = this.toScreen(game, ship.pos);
    for (const f of game.fragments) {
      if (f.tractor <= 0) continue;
      const p = add(s, scale(game.space.delta(ship.pos, f.pos), this.zoom));
      const d = sub(p, s);
      const L = len(d);
      if (L < 1) continue;
      const u = scale(d, 1 / L);
      const side = vec(-u.y, u.x);
      const w = f.size * 1.2 * this.zoom;
      const a = f.tractor;
      const color = '#7fe9ff';
      this.stroke(ctx, [add(s, scale(side, 3 * this.dpr)), add(p, scale(side, w))], false, color, 1, 0.5 * a);
      this.stroke(ctx, [sub(s, scale(side, 3 * this.dpr)), sub(p, scale(side, w))], false, color, 1, 0.5 * a);
      // Rungs drifting towards the ship.
      for (let k = 0; k < 4; k++) {
        const t = 1 - ((game.time * 2.5 + k / 4) % 1);
        const c = add(s, scale(d, t));
        const hw = (3 * this.dpr + (w - 3 * this.dpr) * t) * (0.8 + 0.2 * Math.sin(game.time * 20 + k));
        this.stroke(ctx, [add(c, scale(side, hw)), sub(c, scale(side, hw))], false, color, 1.2, a * (0.3 + 0.5 * t));
      }
    }
  }

  /**
   * A comet's glowing coma and its two tails, streaming back from the way it's going: a straight, narrow blue
   * ion tail and a broader, curving dust tail, with motes of dust drifting back along it, glinting.
   */
  private drawComet(game: Game, at: V, c: Cargo): void {
    const ctx = this.sctx;
    const z = this.zoom;
    // The tails swing round to trail its path smoothly, rather than whipping about with every tug.
    const sp = len(c.vel);
    const want = sp > 5 ? scale(c.vel, -1 / sp) : rotate(vec(-1, 0), c.angle);
    const was = this.cometTails.get(c) ?? want;
    const k = Math.min(1, this.frameDt * 2.5);
    const mixed = add(scale(was, 1 - k), scale(want, k));
    const back = len(mixed) > 1e-3 ? scale(mixed, 1 / len(mixed)) : want;
    this.cometTails.set(c, back);
    const side = vec(-back.y, back.x);
    // Particles come off the tail: shed along it, they fall behind and drift out to the side, fading.
    for (let n = this.frameDt * 45 + Math.random(); n >= 1; n--) {
      const u = Math.random();
      const across = (Math.random() - 0.5) * c.radius * (1.5 + 5 * u);
      const at0 = add(c.pos, add(scale(back, 520 * 0.85 * u), scale(side, 520 * 0.22 * u * u + across)));
      const life = 1 + Math.random() * 1.4;
      this.cometDust.push({
        pos: at0,
        vel: add(scale(c.vel, 0.8), add(scale(back, 20 + Math.random() * 40), scale(side, (Math.random() - 0.3) * 70))),
        life,
        max: life,
        ice: Math.random() < 0.35,
      });
    }
    const r = c.radius * z;
    const L = 520 * z;
    const flick = 0.85 + 0.15 * Math.sin(game.time * 9 + c.jobId);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fillTail = (pts: V[], end: V, rgb: string, alpha: number) => {
      const g = ctx.createLinearGradient(at.x, at.y, end.x, end.y);
      g.addColorStop(0, `rgba(${rgb},${alpha})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.fill();
    };
    // The dust tail: broad, curving off to one side, gold-white.
    const curve = (u: number) => add(at, add(scale(back, L * 0.85 * u), scale(side, L * 0.22 * u * u)));
    const dust: V[] = [];
    for (let i = 0; i <= 12; i++) dust.push(add(curve(i / 12), scale(side, r * (0.7 + 3.2 * (i / 12)))));
    for (let i = 12; i >= 0; i--) dust.push(sub(curve(i / 12), scale(side, r * (0.7 + 2.2 * (i / 12)))));
    fillTail(dust, curve(1), '255,225,160', 0.16 * flick);
    // The ion tail: straight back, narrow, blue.
    const ionEnd = add(at, scale(back, L));
    fillTail([add(at, scale(side, r * 0.55)), add(ionEnd, scale(side, r * 1.1)), sub(ionEnd, scale(side, r * 1.1)), sub(at, scale(side, r * 0.55))], ionEnd, '120,190,255', 0.22 * flick);
    // Motes of dust drifting back along the tail, glinting as they go.
    for (let i = 0; i < 36; i++) {
      const u = (i * 0.6180339 + game.time * 0.22) % 1;
      const off = (((i * 7919) % 100) / 100 - 0.5) * (0.6 + 2.6 * u) * 2;
      const p = add(curve(u), scale(side, r * off));
      const glint = 0.5 + 0.5 * Math.sin(game.time * 13 + i * 2.3);
      ctx.fillStyle = `rgba(255,${235 + Math.round(20 * glint)},${200 + Math.round(55 * glint)},${(1 - u) * (0.35 + 0.65 * glint)})`;
      const sz = (1 + 1.5 * (1 - u)) * this.dpr;
      ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
    }
    // The coma: a soft glow round the nucleus.
    const g = ctx.createRadialGradient(at.x, at.y, r * 0.3, at.x, at.y, r * 3.4);
    g.addColorStop(0, `rgba(225,250,255,${0.26 * flick})`);
    g.addColorStop(0.35, 'rgba(130,215,255,0.1)');
    g.addColorStop(1, 'rgba(80,150,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(at.x, at.y, r * 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** The particles shed from comets' tails: moved here (they're only for show), fading as they go. */
  private drawCometDust(game: Game): void {
    const ctx = this.sctx;
    const dt = this.frameDt;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const d of this.cometDust) {
      d.life -= dt;
      d.pos = add(d.pos, scale(d.vel, dt));
      const f = Math.max(0, d.life / d.max);
      const p = this.toScreen(game, d.pos);
      if (!this.onScreen(p, 4)) continue;
      ctx.fillStyle = d.ice ? `rgba(170,215,255,${0.7 * f})` : `rgba(255,225,170,${0.7 * f})`;
      const sz = (0.8 + 1.4 * f) * this.dpr;
      ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
    }
    ctx.restore();
    this.cometDust = this.cometDust.filter((d) => d.life > 0);
  }

  /** Job cargo: its outline (green: protected), the grapple's bar, knock flashes and volatile strain. */
  private drawCargo(game: Game): void {
    const ctx = this.sctx;
    const z = this.zoom;
    const GREEN = '#5cff8a';
    const towed = game.cargo.towed;
    // The bar: a solid double rail from the ship's centre to the cargo, with a joint at each end.
    if (towed && game.ship.alive) {
      const a = this.toScreen(game, game.ship.pos);
      const b = add(a, scale(game.space.delta(game.ship.pos, towed.pos), z));
      const d = sub(b, a);
      const L = len(d);
      if (L > 1) {
        const u = scale(d, 1 / L);
        const side = scale(vec(-u.y, u.x), 2.2 * this.dpr);
        const from = add(a, scale(u, game.ship.radius * 0.55 * z));
        const to = sub(b, scale(u, towed.radius * z));
        this.stroke(ctx, [add(from, side), add(to, side)], false, '#c8ffd8', 1.4);
        this.stroke(ctx, [sub(from, side), sub(to, side)], false, '#c8ffd8', 1.4);
        for (const p of [from, to]) this.stroke(ctx, this.ring(p, 3.5 * this.dpr, 10), true, '#ffffff', 1.4);
      }
    }
    for (const c of game.cargo.items) {
      const s = this.toScreen(game, c.pos);
      if (!this.onScreen(s, c.radius + 40)) continue;
      const def = CARGO[c.type];
      // Volatile strain shakes it, the harder the closer it is to going critical.
      const jit = c.volatile && c.strain > 0.5 ? (c.strain - 0.5) * 6 * this.dpr : 0;
      const at = add(s, vec((Math.random() - 0.5) * jit, (Math.random() - 0.5) * jit));
      const hurt = 1 - Math.max(0, c.hp) / def.hp;
      if (c.type === 'comet') this.drawComet(game, at, c);
      const shapes = def.lines.map((l) => ({ closed: l.closed, pts: l.pts.map(([x, y]) => add(at, scale(rotate(vec(x, y), c.angle), z))) }));
      for (const l of shapes) {
        this.stroke(ctx, l.pts, l.closed, hurt > 0.66 && Math.floor(game.time * 6) % 2 === 0 ? '#ffb020' : GREEN, 1.6);
        if (c.flash > 0) this.stroke(ctx, l.pts, l.closed, '#ffffff', 1.6 + 2 * c.flash, c.flash);
      }
      if (c.volatile) this.drawStrain(game, at, c.radius, c.strain, shapes);
    }
    // A volatile small package in the hold: the strain crackles off the ship.
    this.drawCometDust(game);
    const h = game.cargo.hold;
    if (h?.volatile && game.ship.alive) this.drawStrain(game, this.toScreen(game, game.ship.pos), game.ship.radius * 0.6, h.strain, []);
  }

  /**
   * Scan targets. Black hole: a dark core with an accretion swirl spiralling in. Anomaly: rays streaming
   * outwards. Space rift: a jagged glowing tear, with its lightning bolts. Strange artifact: nested shapes
   * turning against each other.
   */
  private drawAnomalies(game: Game): void {
    const ctx = this.sctx;
    const z = this.zoom;
    for (const a of game.anomalies.items) this.drawAnomaly(game, a, 1);
    // Events ending (out of time): spinning up and collapsing to a point, a ring rushing in, then a flash
    // (the burst comes from the sim as it goes).
    const endTime = tuning.anomalies.endTime;
    for (const e of game.anomalies.ending) {
      const f = Math.min(1, e.t / endTime);
      const s = this.toScreen(game, e.a.pos);
      if (!this.onScreen(s, 600)) continue;
      this.drawAnomaly(game, e.a, (1 - f) * (1 - f) * (1 + 0.3 * Math.sin(e.t * 30)));
      const col = { artifact: '#ffd25a', blackhole: '#b080ff', antigrav: '#9af6ff', rift: '#ff6ad5' }[e.a.kind];
      this.stroke(ctx, this.ring(s, e.a.radius * z * 6 * (1 - f), 40), true, col, 2.5, 0.3 + 0.7 * f);
      if (f > 0.85) this.stroke(ctx, this.ring(s, e.a.radius * z * 3 * (f - 0.85) * 6, 24), true, '#ffffff', 3, 1);
    }
    // Something fell into a black hole: a pulse of energy swells out of the core, a soft glowing shell
    // that thins and fades as it goes, with the core flaring as it leaves.
    for (const fl of game.anomalies.flashes) {
      const s = this.toScreen(game, fl.pos);
      if (!this.onScreen(s, 1100)) continue;
      const f = fl.t; // 0..1 over its 1 s life
      const ease = 1 - (1 - f) * (1 - f);
      const R = (120 + 360 * fl.size) * z * ease;
      const band = Math.max(4, R * (0.45 - 0.3 * f));
      const fade = (1 - f) * (1 - f);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(s.x, s.y, Math.max(0, R - band), s.x, s.y, R + band * 0.25);
      g.addColorStop(0, 'rgba(176,128,255,0)');
      g.addColorStop(0.6, `rgba(176,128,255,${0.22 * fade})`);
      g.addColorStop(0.85, `rgba(255,255,255,${0.38 * fade})`);
      g.addColorStop(1, 'rgba(176,128,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, R + band * 0.25, 0, Math.PI * 2);
      ctx.fill();
      const core = (24 + 44 * fl.size) * z * (1 + f);
      const c = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, core);
      c.addColorStop(0, `rgba(255,240,255,${0.5 * fade})`);
      c.addColorStop(1, 'rgba(176,128,255,0)');
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(s.x, s.y, core, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Rift lightning: a jagged bolt, brighter if it struck the ship.
    for (const b of game.anomalies.bolts) {
      const a = this.toScreen(game, b.from);
      const e = add(a, scale(game.space.delta(b.from, b.to), z));
      const d = sub(e, a);
      const side = vec(-d.y, d.x);
      const pts: V[] = [a];
      for (let i = 1; i < 8; i++) pts.push(add(add(a, scale(d, i / 8)), scale(side, (Math.random() - 0.5) * 0.12)));
      pts.push(e);
      this.stroke(ctx, pts, false, '#ff6ad5', b.hitShip ? 4 : 2.5, b.life * 2);
      this.stroke(ctx, pts, false, '#ffffff', b.hitShip ? 2 : 1, b.life * 3);
    }
  }

  /** One scan target. `k`: its size (1 = as it is). */
  private drawAnomaly(game: Game, a: Anomaly, k: number): void {
    const ctx = this.sctx;
    const s = this.toScreen(game, a.pos);
    if (!this.onScreen(s, 600) || k <= 0.001) return;
    const r = a.radius * this.zoom * k;
    const t = a.phase;
    if (a.kind === 'blackhole') {
      // Swirl: three arms spiralling in, about a turn and a half each.
      for (let arm = 0; arm < 3; arm++) {
        const pts: V[] = [];
        for (let i = 0; i <= 48; i++) {
          const f = i / 48;
          const rr = r * (1 + 4.5 * (1 - f));
          const ang = arm * ((Math.PI * 2) / 3) + t * 1.2 + f * 9;
          pts.push(add(s, vec(Math.cos(ang) * rr, Math.sin(ang) * rr)));
        }
        this.stroke(ctx, pts, false, arm === 1 ? '#ff9a2e' : '#b080ff', 1.2, 0.5);
      }
      // The core: black, so it blots out what's behind it, with a hot rim.
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
      this.stroke(ctx, this.ring(s, r, 32), true, '#ffd25a', 2, 0.6 + 0.4 * Math.sin(t * 5));
    } else if (a.kind === 'antigrav') {
      // Rays streaming out from a bright core.
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + 0.3 * Math.sin(t + i);
        const f = (t * 0.6 + i * 0.37) % 1;
        const r0 = r * (1.2 + 6 * f);
        const r1 = r0 + r * 1.5;
        this.stroke(ctx, [add(s, vec(Math.cos(ang) * r0, Math.sin(ang) * r0)), add(s, vec(Math.cos(ang) * r1, Math.sin(ang) * r1))], false, '#9af6ff', 1.4, 0.8 * (1 - f));
      }
      const core = Array.from({ length: 6 }, (_, i) => add(s, vec(Math.cos(i * (Math.PI / 3) + t) * r * 0.6, Math.sin(i * (Math.PI / 3) + t) * r * 0.6)));
      this.stroke(ctx, core, true, '#ffffff', 2, 0.8);
    } else if (a.kind === 'rift') {
      // Ripples spreading out from it, like heat haze.
      for (let i = 0; i < 3; i++) {
        const f = (t * 0.45 + i / 3) % 1;
        const ripple = this.ring(s, r * (1.5 + 6 * f), 36).map((p, j) => add(p, vec(0, Math.sin(j * 1.3 + t * 4) * r * 0.06)));
        this.stroke(ctx, ripple, true, '#b080ff', 1, 0.35 * (1 - f));
      }
      // Motes drawn in, spiralling down into the tear.
      for (let i = 0; i < 18; i++) {
        const f = 1 - ((t * 0.35 + i * 0.137) % 1);
        const ang = i * 2.4 + f * 3 + t * 0.5;
        const p = add(s, vec(Math.cos(ang) * r * (0.4 + 4 * f), Math.sin(ang) * r * (0.4 + 4 * f) * 1.3));
        const tail = add(s, vec(Math.cos(ang - 0.25) * r * (0.45 + 4.3 * f), Math.sin(ang - 0.25) * r * (0.45 + 4.3 * f) * 1.3));
        this.stroke(ctx, [tail, p], false, i % 3 ? '#ff6ad5' : '#ffffff', 1.2, 0.3 + 0.6 * (1 - f));
      }
      // A jagged tear, flickering, in a glow.
      const pts: V[] = [];
      for (let i = 0; i <= 10; i++) {
        const f = i / 10 - 0.5;
        const jag = (i % 2 ? 1 : -1) * r * 0.25 * (0.6 + 0.4 * Math.sin(t * 9 + i));
        pts.push(add(s, vec(jag, f * r * 3)));
      }
      this.stroke(ctx, pts, false, '#b080ff', 14, 0.12 + 0.06 * Math.sin(t * 3));
      this.stroke(ctx, pts, false, '#ff6ad5', 4, 0.35);
      this.stroke(ctx, pts, false, '#ffffff', 1.5, 0.7 + 0.3 * Math.sin(t * 13));
      // Little arcs crackling off the tear, all the time.
      const arcs = 2 + Math.floor(Math.random() * 3);
      for (let k = 0; k < arcs; k++) {
        const from = pts[1 + Math.floor(Math.random() * (pts.length - 2))];
        const ang = Math.random() * Math.PI * 2;
        const reach = r * (0.6 + Math.random() * 1.4);
        const arc: V[] = [from];
        for (let j = 1; j <= 4; j++) {
          const aa = ang + (Math.random() - 0.5) * 0.9;
          arc.push(add(from, vec(Math.cos(aa) * (reach * j) / 4, Math.sin(aa) * (reach * j) / 4)));
        }
        this.stroke(ctx, arc, false, Math.random() < 0.4 ? '#ffffff' : '#ff6ad5', 1, 0.5 + 0.5 * Math.random());
      }
    } else {
      // The artifact: a square and a triangle turning against each other, and a slow pulse.
      const sq = Array.from({ length: 4 }, (_, i) => add(s, vec(Math.cos(i * (Math.PI / 2) + t * 0.7) * r, Math.sin(i * (Math.PI / 2) + t * 0.7) * r)));
      const tri = Array.from({ length: 3 }, (_, i) => add(s, vec(Math.cos(i * ((Math.PI * 2) / 3) - t) * r * 0.75, Math.sin(i * ((Math.PI * 2) / 3) - t) * r * 0.75)));
      this.stroke(ctx, sq, true, '#ffd25a', 1.6, 0.9);
      this.stroke(ctx, tri, true, '#ffffff', 1.4, 0.6 + 0.4 * Math.sin(t * 2));
    }
  }

  /** A circle of n points around p (screen space). */
  private ring(p: V, r: number, n: number): V[] {
    return Array.from({ length: n }, (_, i) => add(p, scale(vec(Math.cos((i / n) * Math.PI * 2), Math.sin((i / n) * Math.PI * 2)), r)));
  }

  /**
   * Volatile strain, 0..1. Nothing while it's calm. As strain builds, the thing's own outline glows and
   * throbs, faster and brighter, amber to red to flashing white; past about a third, sparks crackle out
   * of it, more and longer the closer it is to going critical. (No ring: it would read as a shield.)
   */
  private drawStrain(game: Game, s: V, radius: number, strain: number, shapes: { closed: boolean; pts: V[] }[]): void {
    if (strain < 0.04) return;
    const ctx = this.sctx;
    const z = this.zoom;
    const rate = 1.5 + 14 * strain * strain;
    const beat = 0.5 + 0.5 * Math.sin(game.time * rate * Math.PI * 2);
    const color = strain < 0.4 ? '#ffb020' : strain < 0.8 ? '#ff4030' : beat > 0.5 ? '#ffffff' : '#ff4030';
    for (const l of shapes) this.stroke(ctx, l.pts, l.closed, color, 2 + 3 * strain * beat, Math.min(1, 0.35 + strain * 1.5) * (0.4 + 0.6 * beat));
    if (strain > 0.33) {
      const sparks = Math.round(1 + strain * 7);
      for (let i = 0; i < sparks; i++) {
        const a = Math.random() * Math.PI * 2;
        const r0 = radius * (0.6 + Math.random() * 0.4) * z;
        const reach = (8 + 30 * strain * Math.random()) * z;
        const pts: V[] = [];
        for (let k = 0; k <= 3; k++) {
          const rr = r0 + (reach * k) / 3;
          const aa = a + (Math.random() - 0.5) * 0.5;
          pts.push(add(s, vec(Math.cos(aa) * rr, Math.sin(aa) * rr)));
        }
        this.stroke(ctx, pts, false, Math.random() < 0.5 ? '#ffffff' : color, 1.1, 0.4 + 0.6 * strain);
      }
    }
  }

  private drawRock(game: Game, a: Asteroid): void {
    const s = this.toScreen(game, a.pos);
    if (!this.onScreen(s, a.radius)) return;
    const pts = this.bodyPts(s, a.collider, a.angle);
    this.stroke(this.sctx, pts, true, PALETTE.rock, 1.6);
    // A hit that didn't break it: the outline flashes white.
    if (a.hitFlash > 0) this.stroke(this.sctx, pts, true, '#ffffff', 1.6 + 2.5 * a.hitFlash, a.hitFlash);
  }

  /** A ship: yours, or (with `kindOn` for what's fitted, and its own colours) another pilot's. */
  private drawShip(game: Game, ship: Ship, kindOn = (i: number) => game.loadout.kindOn(i), colors: Record<ColorRole, string> = PALETTE): void {
    const ctx = this.sctx;
    const s = this.toScreen(game, ship.pos);

    if (!ship.npc && tuning.visual.velocityArrow && len(ship.vel) > 5) {
      const v = clampLen(scale(ship.vel, 0.3), 220);
      const tip = add(s, scale(v, this.zoom));
      const dir = scale(v, 1 / len(v));
      const back = scale(dir, -8 * this.dpr);
      const side = scale(vec(-dir.y, dir.x), 5 * this.dpr);
      this.stroke(ctx, [s, tip], false, PALETTE.vel, 1.2, 0.7);
      this.stroke(ctx, [add(add(tip, back), side), tip, add(add(tip, back), scale(side, -1))], false, PALETTE.vel, 1.2, 0.7);
    }

    // Thruster flames.
    ship.nozzles.forEach((n, i) => {
      const lvl = ship.nozzleLevels[i];
      if (lvl < 0.03) return;
      const p = add(s, scale(rotate(n.at, ship.angle), this.zoom));
      const dir = rotate(n.dir, ship.angle);
      const side = vec(-dir.y, dir.x);
      const main = n.kind === 'main';
      const L = (main ? 18 : 6) * n.size * lvl * (0.75 + Math.random() * 0.5) * this.zoom;
      const w = (main ? 2.4 : 1) * n.size * this.zoom;
      const tip = add(p, scale(dir, L));
      this.stroke(ctx, [add(p, scale(side, w)), tip, add(p, scale(side, -w))], false, main ? PALETTE.flameMain : PALETTE.rcs, 1.5);
      this.stroke(ctx, [p, add(p, scale(dir, L * 0.55))], false, main ? PALETTE.flameCore : '#ffffff', 1.4);
    });

    for (const sh of ship.shapes) {
      if (sh.engine !== undefined && !ship.engineAlive[sh.engine]) continue;
      this.stroke(ctx, this.bodyPts(s, sh.pts, ship.angle), sh.closed, colors[sh.color], 1.3);
    }
    // Whatever is fitted on each working hardpoint.
    ship.hardpoints.forEach((h, i) => {
      const kind = kindOn(i);
      if (!kind || !ship.hardpointAlive[i]) return;
      for (const part of WEAPONS[kind].shape) {
        const pts = part.pts.map(([x, y]) => add(h, vec(x * SHIP_SCALE, y * SHIP_SCALE)));
        this.stroke(ctx, this.bodyPts(s, pts, ship.angle), !!part.closed, colors.weapon, 1.2);
      }
    });

    if (ship.shieldStorm > 0) this.drawStorm(ship, s);

    if (ship.shieldFlash > 0) {
      this.stroke(ctx, this.bodyPts(s, ship.collider, ship.angle, 1.5), true, PALETTE.shield, 2, ship.shieldFlash);
    }
  }

  /**
   * "Approach slowly": heading for the station's shield too fast to get through. Same ethos as the
   * alerts: faint behind the play field, fading in and out with the danger. One justified block, every
   * line exactly the same width (by the letters' own edges): a band of hazard stripes running sideways,
   * DANGER, STATION COLLISION WARNING, another band. No outlines. The whole thing pulses.
   */
  private drawApproachWarning(game: Game): void {
    const k = game.approachWarning;
    if (k <= 0.01 || !game.ship.alive) return;
    const { ctx, W, H, dpr } = this;
    const color = '#ff2a3a';
    const pulse = 0.5 + 0.5 * Math.sin(game.time * 9);
    const a = k * (0.1 + 0.08 * pulse);
    // A line of text sized so its letters span exactly `width`: its font size, and its ink's left edge, top and bottom.
    const fit = (text: string, width: number) => {
      ctx.font = `bold 100px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic'; // as drawn (ascent and descent are measured from the baseline)
      const m = ctx.measureText(text);
      const f = width / Math.max(1, m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
      return { size: 100 * f, left: m.actualBoundingBoxLeft * f, up: m.actualBoundingBoxAscent * f, down: m.actualBoundingBoxDescent * f };
    };
    // About 40% of the screen across (narrower if DANGER would be too tall).
    let w = W * 0.4;
    const tall = fit('DANGER', w);
    if (tall.up + tall.down > H * 0.13) w *= (H * 0.13) / (tall.up + tall.down);
    const big = fit('DANGER', w);
    const small = fit('STATION COLLISION WARNING', w);
    const bigH = big.up + big.down;
    const smallH = small.up + small.down;
    const bandH = Math.max(8 * dpr, bigH * 0.16);
    const gap = bigH * 0.22;
    const total = bandH + gap + bigH + gap * 1.6 + smallH + gap + bandH;
    let y = -total / 2;
    const top = y;
    const bigTop = (y += bandH + gap);
    const smallTop = (y += bigH + gap * 1.6);
    const bottom = (y += smallH + gap);

    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 30 * dpr;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.globalAlpha = a;
    ctx.font = `bold ${big.size}px ${FONT}`;
    ctx.fillText('DANGER', -w / 2 + big.left, bigTop + big.up);
    ctx.globalAlpha = a * 1.2;
    ctx.font = `bold ${small.size}px ${FONT}`;
    ctx.fillText('STATION COLLISION WARNING', -w / 2 + small.left, smallTop + small.up);
    // Hazard stripes, clipped to the block's width.
    const step = bandH * 1.6;
    const run = (game.time * 3 * step) % (step * 2);
    ctx.globalAlpha = a * 0.9;
    for (const by of [top, bottom]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-w / 2, by, w, bandH);
      ctx.clip();
      for (let x = -w / 2 - step * 2 + run; x < w / 2 + step; x += step * 2) {
        ctx.beginPath();
        ctx.moveTo(x, by + bandH);
        ctx.lineTo(x + step, by + bandH);
        ctx.lineTo(x + step + bandH, by);
        ctx.lineTo(x + bandH, by);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /** Lightning crackling off the shield after a hit: jagged bolts out to about twice the ship's size. */
  private drawStorm(ship: Ship, s: V): void {
    const ctx = this.sctx;
    const k = ship.shieldStorm;
    const shell = ship.collider.map((p) => scale(p, 1.5)); // the shield outline
    const toS = (p: V) => add(s, scale(rotate(p, ship.angle), this.zoom));
    const bolt = (from: V, to: V, segs: number, jag: number): V[] => {
      const d = sub(to, from);
      const n = scale(vec(-d.y, d.x), 1 / Math.max(1e-6, len(d)));
      const pts = [from];
      for (let i = 1; i < segs; i++) pts.push(add(add(from, scale(d, i / segs)), scale(n, (Math.random() - 0.5) * 2 * jag)));
      pts.push(to);
      return pts;
    };
    // Its size (the hit's): a small knock a few short sparks, a big one a storm of long bolts.
    const size = ship.stormSize;
    const count = Math.max(1, Math.round((1 + 6 * k) * Math.min(2, size)));
    for (let b = 0; b < count; b++) {
      // Start somewhere on the shield outline, then arc outwards.
      const e = Math.floor(Math.random() * shell.length);
      const p0 = add(shell[e], scale(sub(shell[(e + 1) % shell.length], shell[e]), Math.random()));
      const dir = rotate(scale(p0, 1 / Math.max(1e-6, len(p0))), (Math.random() - 0.5) * 1.2);
      const reach = ship.radius * (1.8 + Math.random() * 0.9) * (0.7 + 0.3 * k) * clamp(0.45 + 0.45 * size, 0.55, 1.8);
      const p1 = scale(dir, reach);
      const main = bolt(p0, p1, 6, ship.radius * 0.18).map(toS);
      this.stroke(ctx, main, false, PALETTE.shield, 2.2, k * 0.8);
      this.stroke(ctx, main, false, '#e8f4ff', 1, k);
      if (Math.random() < 0.6) {
        // A fork off part-way along.
        const mid = bolt(p0, p1, 6, 0)[2 + Math.floor(Math.random() * 3)];
        const fork = add(mid, scale(rotate(dir, (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.6)), reach * 0.4));
        this.stroke(ctx, bolt(mid, fork, 3, ship.radius * 0.12).map(toS), false, PALETTE.shield, 1.4, k * 0.7);
      }
    }
  }

  /** Yellow alert (shield low) / red alert (shield out): a big pulsing cross behind the play field. */
  private drawAlert(game: Game): void {
    const ship = game.ship;
    if (!ship.alive) return;
    const frac = ship.shield / tuning.shield.max;
    const red = ship.shield <= 0;
    if (!red && frac >= tuning.shield.lowAlert) return;
    const { ctx, W, H } = this;
    const color = red ? '#ff3030' : '#ffd02a';
    const rate = red ? 2.2 : 1.1; // pulses per second
    const pulse = 0.5 + 0.5 * Math.sin(game.time * rate * Math.PI * 2);
    const R = Math.min(W, H) * 0.42; // arm length of the emblem
    const cx = W / 2;
    const cy = H / 2;

    ctx.save();
    ctx.globalAlpha = 0.06 + 0.08 * pulse;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 30 * this.dpr;
    ctx.translate(cx, cy);
    // A cross: each arm is a run of bars across it, getting shorter and thinner towards the tip.
    const bars = 6;
    for (let arm = 0; arm < 4; arm++) {
      ctx.save();
      ctx.rotate((arm * Math.PI) / 2);
      for (let i = 0; i < bars; i++) {
        const f = 1 - i / bars; // 1 at the centre end, shrinking outwards
        const thick = R * 0.07 * f;
        const length = R * (0.08 + 0.3 * f);
        const at = R * 0.26 + R * 0.74 * (i / bars);
        ctx.fillRect(at, -length / 2, thick, length);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Its side in a battle, once it's actually fired on someone in it (until then, none shows, even if it's on a
   * side): aggressors, the defender's side, or police (police always police).
   */
  private teamOf(game: Game, p: Pilot): 'aggressor' | 'defender' | 'police' | null {
    const b = game.pilots.battleOf(p.ship);
    if (!b || !b.fired.has(p.ship)) return null;
    if (p.role === 'police') return 'police';
    const side = b.sides.get(p.ship)!;
    return side === 0 ? 'aggressor' : side === 1 ? 'defender' : 'police';
  }

  private teamColor(game: Game, p: Pilot): string | null {
    const team = this.teamOf(game, p);
    return team ? TEAM_PALETTES[team].hull : null;
  }

  /** Other pilots' colours: always white (the standing rule: see NPC_PALETTE). */
  private teamPalette(_game: Game, _p: Pilot): Record<ColorRole, string> {
    return NPC_PALETTE;
  }

  /** The held pirate job's area (DESIGN §8.6): a dashed circle round it, named, until you reach it (the pirates appear). */
  private drawPirateArea(game: Game): void {
    const job = game.missions.active;
    if (!job?.wanted || !job.pickup || job.spawned) return;
    const s = this.toScreen(game, job.pickup);
    const r = tuning.missions.bountyArea * this.zoom;
    if (!this.onScreen(s, r + 40)) return;
    this.overlay.push(() => {
      const ctx = this.ctx;
      ctx.save();
      ctx.setLineDash([14 * this.dpr, 10 * this.dpr]);
      ctx.lineDashOffset = -game.time * 20 * this.dpr;
      ctx.strokeStyle = ctx.shadowColor = BOUNTY_RED;
      ctx.shadowBlur = 8 * this.dpr;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1.6 * this.dpr;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      this.text('PIRATE AREA', s.x, s.y - r - 18 * this.dpr, BOUNTY_RED, 12, 'center');
    });
  }

  /** A tag: corner brackets round the ship and a label over it (its bounty, POSSE), blinking gently. */
  private drawTag(game: Game, s: V, r: number, label: string, color: string): void {
    const ctx = this.ctx;
    const d = this.dpr;
    const R = Math.max(r * 1.6, 20 * d);
    const k = R * 0.35;
    const a = 0.75 + 0.25 * Math.sin(game.time * 6);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = ctx.shadowColor = color;
    ctx.shadowBlur = 8 * d;
    ctx.lineWidth = 1.8 * d;
    ctx.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.moveTo(s.x + sx * R, s.y + sy * (R - k));
      ctx.lineTo(s.x + sx * R, s.y + sy * R);
      ctx.lineTo(s.x + sx * (R - k), s.y + sy * R);
    }
    ctx.stroke();
    ctx.restore();
    this.text(label, s.x, s.y - R - 16 * d, color, 11, 'center');
  }

  /** A side's mark round a ship (teamMark): a ring, corner brackets, or a pip above it. */
  private drawTeamMark(s: V, r: number, color: string, mark: 'ring' | 'brackets' | 'pip'): void {
    const ctx = this.ctx;
    const d = this.dpr;
    if (mark === 'ring') {
      const rr = Math.max(r * 1.7, 22 * d);
      const pts = Array.from({ length: 40 }, (_, i) => add(s, scale(fromAngle((i / 40) * Math.PI * 2), rr)));
      this.stroke(ctx, pts, true, color, 1.6, 0.85);
    } else if (mark === 'brackets') {
      const h = Math.max(r * 1.5, 20 * d);
      const l = h * 0.4;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const c = vec(s.x + sx * h, s.y + sy * h);
        this.stroke(ctx, [vec(c.x - sx * l, c.y), c, vec(c.x, c.y - sy * l)], false, color, 2, 0.9);
      }
    } else {
      const y = s.y - Math.max(r * 1.5, 20 * d) - 6 * d;
      const w = 7 * d;
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(s.x - w, y - w * 1.2);
      ctx.lineTo(s.x + w, y - w * 1.2);
      ctx.lineTo(s.x, y);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  /** A soft glow of its side's colour under the ship (teamMark 'glow'). */
  private glowUnder(s: V, r: number, color: string): void {
    const ctx = this.sctx;
    const rr = Math.max(r * 2.4, 30 * this.dpr);
    const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, rr);
    g.addColorStop(0, color + 'a0');
    g.addColorStop(0.45, color + '50');
    g.addColorStop(1, color + '00');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(s.x, s.y, rr, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Another ship's shield and hull left (damageLook): bars, arcs round it, pips, figures, or wear on the ship. */
  private drawDamage(game: Game, p: Pilot, s: V, r: number, sh: number, hu: number, ctx: CanvasRenderingContext2D): void {
    const d = this.dpr;
    const HULL = hu < 0.3 ? '#ff3a2a' : hu < 0.6 ? '#ffb020' : '#7dff7a';
    const look = tuning.visual.damageLook;
    const below = s.y + Math.max(r * 1.25, 16 * d) + 6 * d;
    if (look === 'bars') {
      const w = Math.max(28 * d, r * 1.6);
      const x = s.x - w / 2;
      const h = 3 * d;
      const bar = (yy: number, f: number, color: string) => {
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = color;
        ctx.fillRect(x, yy, w, h);
        ctx.globalAlpha = 0.95;
        ctx.fillRect(x, yy, w * f, h);
        ctx.globalAlpha = 1;
      };
      bar(below, sh, PALETTE.shield);
      bar(below + h + 2 * d, hu, PALETTE.hull);
    } else if (look === 'arc') {
      // Two arcs from the top, clockwise: the shield outside, the hull inside, over faint full tracks.
      const arc = (rr: number, f: number, color: string, w: number) => {
        ctx.lineCap = 'round';
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.globalAlpha = 0.18;
        ctx.beginPath();
        ctx.arc(s.x, s.y, rr, 0, Math.PI * 2);
        ctx.stroke();
        if (f > 0.005) {
          ctx.globalAlpha = 0.95;
          ctx.beginPath();
          ctx.arc(s.x, s.y, rr, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.lineCap = 'butt';
      };
      const base = Math.max(r * 1.35, 18 * d);
      arc(base + 5 * d, sh, PALETTE.shield, 2.5 * d);
      arc(base, hu, HULL, 2.5 * d);
    } else if (look === 'pips') {
      // Five blocks each: shield then hull; a part-full one dimmer.
      const n = 5;
      const w = 8 * d;
      const gap = 2 * d;
      const x0 = s.x - (n * w + (n - 1) * gap) / 2;
      const row = (yy: number, f: number, color: string) => {
        for (let i = 0; i < n; i++) {
          const fill = Math.max(0, Math.min(1, f * n - i));
          ctx.fillStyle = color;
          ctx.globalAlpha = 0.2;
          ctx.fillRect(x0 + i * (w + gap), yy, w, w * 0.6);
          if (fill > 0) {
            ctx.globalAlpha = 0.35 + 0.6 * fill;
            ctx.fillRect(x0 + i * (w + gap), yy, w, w * 0.6);
          }
        }
        ctx.globalAlpha = 1;
      };
      row(below, sh, PALETTE.shield);
      row(below + w * 0.6 + gap, hu, HULL);
    } else if (look === 'percent') {
      ctx.font = `bold ${Math.round(14 * d)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.globalAlpha = 0.95;
      const a = `${Math.round(sh * 100)}`;
      const b = `${Math.round(hu * 100)}`;
      const wa = ctx.measureText(a).width;
      const sp = ctx.measureText('  ').width;
      const wb = ctx.measureText(b).width;
      const x = s.x - (wa + sp + wb) / 2;
      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.shield;
      ctx.fillText(a, x, below);
      ctx.fillStyle = HULL;
      ctx.fillText(b, x + wa + sp, below);
      ctx.globalAlpha = 1;
    } else {
      // Wear: the shield a shimmering outline as strong as it is; the hull, as it goes, sparks and smoke off it.
      const ship = p.ship;
      if (sh > 0.01) this.stroke(ctx, this.bodyPts(s, ship.collider, ship.angle, 1.45), true, PALETTE.shield, 1.4, 0.15 + 0.5 * sh * (0.8 + 0.2 * Math.sin(game.time * 9 + p.id)));
      const hurt = 1 - hu;
      if (hurt > 0.05) {
        const n = Math.ceil(hurt * 9);
        for (let i = 0; i < n; i++) {
          // (Each spot fixed on the ship, puffing and sparking on its own beat.)
          const seed = p.id * 7.13 + i * 2.39;
          const on = rotate(vec(Math.cos(seed * 3.1) * r * 0.6, Math.sin(seed * 1.7) * r * 0.5), ship.angle);
          const ph = (game.time * (1.3 + (i % 3) * 0.4) + seed) % 1;
          const at = add(s, on);
          const back = scale(fromAngle(ship.angle + Math.PI), r * 0.9 * ph);
          // Smoke: a grey puff drifting back and fading.
          ctx.globalAlpha = 0.45 * (1 - ph) * Math.min(1, hurt * 2);
          ctx.fillStyle = '#8a8f99';
          ctx.beginPath();
          ctx.arc(at.x + back.x, at.y + back.y, (3 + 9 * ph) * d * (0.6 + hurt), 0, Math.PI * 2);
          ctx.fill();
          // Sparks: short bright flecks now and then.
          if (ph < 0.18 + hurt * 0.25) {
            const dir = fromAngle(seed * 5 + game.time * 11);
            this.stroke(ctx, [at, add(at, scale(dir, (6 + 10 * hurt) * d))], false, hurt > 0.6 ? '#ff6a2a' : '#ffd27a', 2, 1);
          }
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  /**
   * Police lights: a bar of two across the middle of the ship, with a big soft glow. On patrol, both a steady blue
   * (breathing a little); in a battle, flashing: blue one side and red the other, swapping, in quick double flashes.
   */
  private drawPoliceLights(game: Game, p: Pilot, s: V, r: number): void {
    const ctx = this.sctx; // (the world's canvas: so they glow with the bloom)
    const fighting = !!game.pilots.battleOf(p.ship);
    const across = rotate(vec(0, Math.max(8 * this.dpr, r * 0.6)), p.ship.angle);
    const back = rotate(vec(-r * 0.12, 0), p.ship.angle);
    const t = game.time;
    const phase = Math.floor(t * 3) % 2; // which side is lit
    const strobe = (t * 3) % 1 < 0.18 || ((t * 3) % 1 > 0.3 && (t * 3) % 1 < 0.48); // a double flash
    const lights = [
      { at: add(add(s, back), across), color: '#3a7dff', on: !fighting || (phase === 0 && strobe) },
      { at: sub(add(s, back), across), color: fighting ? '#ff2a3a' : '#3a7dff', on: !fighting || (phase === 1 && strobe) },
    ];
    // (Between flashes a light glows only faintly.)
    const size = Math.max(4 * this.dpr, r * 0.2);
    // (On patrol: quieter, with little bloom; in a battle, the full glare.)
    const glow = fighting ? 1 : 0.45 + 0.1 * Math.sin(t * 2.5 + p.ship.mass);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      const lit = l.on ? 1 : 0.15;
      // The glow: a wide soft halo, then a tighter bright one, then the hot core.
      for (const [k, a] of (fighting ? [[9, 0.4], [3.8, 0.7], [1.8, 1]] : [[3.2, 0.5], [1.7, 0.9]]) as [number, number][]) {
        const g = ctx.createRadialGradient(l.at.x, l.at.y, 0, l.at.x, l.at.y, size * k);
        g.addColorStop(0, l.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = Math.min(1, a * glow * lit);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(l.at.x, l.at.y, size * k, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = glow * lit;
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = l.color;
      ctx.shadowBlur = (fighting ? 24 : 8) * this.dpr;
      ctx.beginPath();
      ctx.arc(l.at.x, l.at.y, size * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Arrows at the edge of the screen pointing to things of interest that are off screen (fragments and
   * the stations), each labelled with what it points to. The longer the arrow, the further away it is.
   * Stations show their name and distance. The next thing your job needs you to go to (the cargo to grapple,
   * the thing to scan, or the station to deliver to) is gold, and its arrow flashes. On-screen stations get
   * their name under the shield instead.
   */
  private drawEdgeArrows(game: Game): void {
    const { ctx, W, H, dpr } = this;
    const m = 34 * dpr; // inset from the screen edge
    const c = vec(W / 2, H / 2);
    const dest = game.missions.destination();
    const next = game.missions.waypoint()?.pos;
    const flash = Math.floor(game.time * 5) % 2 === 0 ? 1 : 0.3;
    const km = (st: Station) => `${(len(game.space.delta(game.ship.pos, st.pos)) / 1000).toFixed(1)}K`;
    for (const st of game.stations) {
      const p = this.toScreen(game, st.pos);
      const r = (st.shieldRadius + 40) * this.zoom;
      if (p.x < -r || p.y < -r || p.x > W + r || p.y > H + r) continue;
      const color = st.pos === next ? PALETTE.gold : '#ff9ae0';
      this.text(st === dest ? `${st.name}  ·  DELIVER HERE` : st.name, p.x, p.y + r, color, 12, 'center');
    }
    const targets = [
      ...game.stations.map((st) => ({
        pos: st.pos,
        r: st.shieldRadius,
        name: st === dest ? `${st.name} ${km(st)} · DELIVER` : `${st.name} ${km(st)}`,
        color: '#ff9ae0',
      })),
      // Fragments only near by (not every one from other pilots' mining across the field).
      ...game.fragments
        .filter((f) => {
          const d = game.space.delta(game.ship.pos, f.pos);
          const k = tuning.fragments.arrowScreens;
          return Math.abs(d.x) * this.zoom <= W * k && Math.abs(d.y) * this.zoom <= H * k;
        })
        .map((f) => ({ pos: f.pos, r: f.size * 1.5, name: MINERALS[f.type].name, color: MINERALS[f.type].color })),
      ...game.anomalies.items.map((a) => ({ pos: a.pos, r: a.radius * 3, name: `${SCANS[a.kind].name} ${(len(game.space.delta(game.ship.pos, a.pos)) / 1000).toFixed(1)}K · SCAN`, color: '#d080ff' })),
      ...game.cargo.items
        .filter((c) => c !== game.cargo.towed)
        .map((c) => ({ pos: c.pos, r: c.radius, name: `${CARGO[c.type].name} ${(len(game.space.delta(game.ship.pos, c.pos)) / 1000).toFixed(1)}K · ${c.type === 'artifact' ? 'BONUS' : 'GRAPPLE'}`, color: '#5cff8a' })),
      // A pirate job: its area until they're out there, then each of them.
      ...this.pirateMarks(game),
    ];
    for (const f of targets) {
      const isNext = f.pos === next;
      if (isNext) f.color = PALETTE.gold;
      const p = this.toScreen(game, f.pos);
      const r = f.r * this.zoom;
      if (p.x > -r && p.y > -r && p.x < W + r && p.y < H + r) continue; // on screen: no arrow
      const d = sub(p, c);
      const u = scale(d, 1 / len(d));
      const t = Math.min((W / 2 - m) / Math.max(1e-6, Math.abs(u.x)), (H / 2 - m) / Math.max(1e-6, Math.abs(u.y)));
      const tip = add(c, scale(u, t));
      const dist = len(game.space.delta(game.ship.pos, f.pos));
      const L = clamp(16 + dist * 0.025, 22, 110) * dpr;
      const tail = sub(tip, scale(u, L));
      const side = vec(-u.y, u.x);
      const head = 8 * dpr;
      ctx.save();
      ctx.globalAlpha = isNext ? flash : 1;
      ctx.strokeStyle = f.color;
      ctx.shadowColor = f.color;
      ctx.shadowBlur = 8 * dpr;
      ctx.lineWidth = (isNext ? 2.4 : 1.6) * dpr;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.moveTo(tip.x - u.x * head + side.x * head * 0.6, tip.y - u.y * head + side.y * head * 0.6);
      ctx.lineTo(tip.x, tip.y);
      ctx.lineTo(tip.x - u.x * head - side.x * head * 0.6, tip.y - u.y * head - side.y * head * 0.6);
      ctx.stroke();
      ctx.restore();
      // The name, just inside the tail.
      const lp = sub(tail, scale(u, 14 * dpr));
      this.text(f.name, lp.x, lp.y - 6 * dpr, f.color, 10, u.x > 0.5 ? 'right' : u.x < -0.5 ? 'left' : 'center');
    }
  }

  /** Edge arrows for the held pirate job: the area until the pirates appear, then each one still wanted. */
  private pirateMarks(game: Game): { pos: V; r: number; name: string; color: string }[] {
    const job = game.missions.active;
    if (!job?.wanted) return [];
    const km = (pos: V) => `${(len(game.space.delta(game.ship.pos, pos)) / 1000).toFixed(1)}K`;
    if (!job.spawned) return [{ pos: job.pickup!, r: tuning.missions.bountyArea, name: `PIRATE AREA ${km(job.pickup!)}`, color: BOUNTY_RED }];
    return job.wanted.filter((w) => !w.done && w.pilot).map((w) => ({ pos: w.pilot!.ship.pos, r: w.pilot!.ship.radius, name: `PIRATE ${km(w.pilot!.ship.pos)}`, color: BOUNTY_RED }));
  }

  // ---------- HUD ----------
  private text(str: string, x: number, y: number, color: string, size = 13, align: CanvasTextAlign = 'left'): void {
    const ctx = this.ctx;
    ctx.font = `bold ${size * this.dpr}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    ctx.shadowColor = color;
    ctx.shadowBlur = 8 * this.dpr;
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
    ctx.shadowBlur = 0;
  }

  private drawHud(game: Game, ui: UiState): void {
    const { dpr, W, H } = this;
    const ship = game.ship;
    const pad = 16 * dpr;
    const lh = 17 * dpr;
    let y = pad;
    const line = (s: string, color: string = PALETTE.hud) => {
      this.text(s, pad, y, color);
      y += lh;
    };
    const fmt = (n: number, w = 5) => Math.round(n).toString().padStart(w);

    if (!ui.hideTitle) this.text('DELTA-V', pad, y, PALETTE.hud, 18);
    y += lh * 1.3;
    line(`CREDS  ${fmt(game.credits)}`, PALETTE.gold);
    // Dev: the hidden reputation scores.
    if (ui.devOpen) line(`REP    ${REP_KINDS.map((k) => `${REPS[k].short} ${Math.round(game.rep.of(k))}`).join('  ')}  (DEV)`, PALETTE.hudDim);
    // The job you hold: what, where to, how far, and its countdown if it has one.
    const ms = game.missions;
    const job = ms.active;
    if (job) {
      y += lh * 0.3;
      const wp = ms.waypoint()!;
      line(`JOB    ${ms.title(job)}`, PALETTE.gold);
      const st = ms.status(job);
      const dist = `${wp.cargo ? `${wp.name} ` : ''}${(len(game.space.delta(ship.pos, wp.pos)) / 1000).toFixed(1)}K wu`;
      const lineY = y;
      line(`       ${dist}`, PALETTE.gold); // the next thing to go to
      if (st) this.text(st.text, pad + 300 * dpr, lineY, st.warn && Math.floor(game.time * 4) % 2 === 0 ? PALETTE.warn : st.warn ? '#ffffff' : PALETTE.gold, 13);
      // The cargo's condition, and a volatile thing's strain.
      const c = game.cargo.forJob(job.id);
      const meter = (label: string, f: number, color: string) => {
        this.text(label, pad, y, color, 13);
        const bx = pad + 105 * dpr;
        const bw = 120 * dpr;
        this.ctx.fillStyle = color;
        this.ctx.globalAlpha = 0.25;
        this.ctx.fillRect(bx, y - 5 * dpr, bw, 8 * dpr);
        this.ctx.globalAlpha = 1;
        this.ctx.fillRect(bx, y - 5 * dpr, bw * clamp(f, 0, 1), 8 * dpr);
        y += lh;
      };
      if (c) meter('CARGO', c.hp / CARGO[c.type].hp, '#5cff8a');
      const strain = c?.volatile ? c.strain : game.cargo.hold?.jobId === job.id && game.cargo.hold.volatile ? game.cargo.hold.strain : null;
      if (strain !== null) {
        const hot = strain > 0.66 && Math.floor(game.time * 8) % 2 === 0;
        meter('VOLATILE', strain, hot ? '#ffffff' : strain > 0.4 ? PALETTE.warn : '#ffb020');
      }
    }
    for (const n of ms.notices) {
      this.ctx.globalAlpha = Math.min(1, n.life);
      line(`  ${n.text}`, n.good ? PALETTE.gold : PALETTE.warn);
      this.ctx.globalAlpha = 1;
    }
    // Weapons: one line per fitted hardpoint; > marks the one FIRE uses.
    y += lh * 0.3;
    const lo = game.loadout;
    const active = lo.active();
    if (active.length === 0) line('NO WEAPONS FITTED', PALETTE.hudDim);
    const cur = lo.current();
    active.forEach((hp) => {
      const kind = lo.kindOn(hp)!;
      const def = WEAPONS[kind];
      const sel = hp === cur;
      const dead = !ship.hardpointAlive[hp];
      const ammo = lo.ammo[ammoKind(kind)];
      const wp = game.weapons;
      let status = '';
      if (dead) status = 'DESTROYED';
      else if (def.ammo) status = `${ammo}`;
      else if (kind === 'pod') status = 'READY';
      else if (kind === 'shockwave' && wp.shockCooldown > 0) status = `LOCKED ${Math.ceil(wp.shockCooldown)}`;
      const low = def.ammo && ammo === 0;
      const color = dead || low ? PALETTE.warn : sel ? '#ffffff' : PALETTE.hudDim;
      const lineY = y;
      const text = `${sel ? '>' : ' '} ${def.short.padEnd(12)} ${status}`;
      line(text, color);
      // The shockwave's energy bar, after its name.
      if (kind === 'shockwave' && !dead) {
        const sw = tuning.weapons.shockwave;
        const frac = Math.max(0, wp.shockEnergy / sw.energyMax);
        const bx = pad + this.ctx.measureText(text.trimEnd()).width + 8 * dpr; // font still set by line()
        const bwid = 80 * dpr;
        const bh = 6 * dpr;
        const by = lineY + 4 * dpr;
        const c = wp.shockCooldown > 0 ? PALETTE.warn : '#9fe8ff';
        this.ctx.strokeStyle = c;
        this.ctx.lineWidth = dpr;
        this.ctx.globalAlpha = sel ? 1 : 0.6;
        this.ctx.strokeRect(bx, by, bwid, bh);
        this.ctx.fillStyle = c;
        this.ctx.fillRect(bx, by, bwid * frac, bh);
        this.ctx.globalAlpha = 1;
      }
    });
    if (game.weapons.msgLife > 0) {
      const on = Math.floor(game.time * 8) % 2 === 0 || game.weapons.msgLife < 0.5;
      this.ctx.globalAlpha = Math.min(1, game.weapons.msgLife * 2);
      line(`  ${game.weapons.msg}`, on ? '#ffffff' : PALETTE.warn);
      this.ctx.globalAlpha = 1;
    }

    // Shield and hull bars. The hull bar is a quarter the length: it holds a quarter as much.
    y += lh * 0.3;
    const bw = 180 * dpr;
    const bar = (label: string, value: number, max: number, width: number, color: string) => {
      const frac = Math.max(0, value / max);
      const bh = 8 * dpr;
      const bx = pad + 80 * dpr;
      this.text(label, pad, y, PALETTE.hud);
      this.ctx.strokeStyle = color;
      this.ctx.lineWidth = dpr;
      this.ctx.strokeRect(bx, y + 3 * dpr, width, bh);
      this.ctx.fillStyle = frac > 0.3 ? color : PALETTE.warn;
      this.ctx.shadowColor = this.ctx.fillStyle;
      this.ctx.shadowBlur = 10 * dpr;
      this.ctx.fillRect(bx, y + 3 * dpr, width * frac, bh);
      this.ctx.shadowBlur = 0;
      y += lh * 1.2;
    };
    bar('SHIELD', ship.shield, tuning.shield.max, bw, PALETTE.shield);
    bar('HULL', ship.hull, tuning.hull.max, bw * (tuning.hull.max / tuning.shield.max), PALETTE.hull);
    const lost = ship.engineAlive.filter((a) => !a).length;
    if (lost > 0) line(`ENGINES LOST  ${lost}/${ship.engineAlive.length}`, PALETTE.warn);
    y += lh * 0.4;

    if (game.autoDocking) {
      const on = Math.floor(game.time * 3) % 2 === 0;
      this.text('STATION CONTROL  //  DOCKING', W / 2, 24 * dpr, on ? '#39f6ff' : PALETTE.hudDim, 16, 'center');
    }

    if (game.gameOver) {
      this.text('GAME OVER', W / 2, H / 2 - 60 * dpr, PALETTE.warn, 44, 'center');
    }

    // (The controls are in the menus now: Settings → Controls, from the start menu or the pause menu.)
    if (ui.dev && !ui.hideHint) this.text('`  DEV PANEL', pad, H - pad - lh, PALETTE.hudDim, 12);

    this.drawScanner(game, W - pad - 90 * dpr, H - pad - 90 * dpr, 90 * dpr);
    if (game.ship.alive && !game.docked) this.drawEdgeArrows(game);
  }

  private drawScanner(game: Game, cx: number, cy: number, r: number): void {
    const ctx = this.ctx;
    const range = 3000;
    const k = r / range;
    const ship = game.ship;
    ctx.strokeStyle = PALETTE.hudDim;
    ctx.lineWidth = this.dpr;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r / 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (const a of game.asteroids) {
      const d = game.space.delta(ship.pos, a.pos);
      if (len(d) > range) continue;
      const sz = clamp(a.radius * k * 2, 1.5 * this.dpr, 6 * this.dpr);
      ctx.fillStyle = PALETTE.rock;
      ctx.fillRect(cx + d.x * k - sz / 2, cy + d.y * k - sz / 2, sz, sz);
    }
    // Fragments: big blinking blips with a ring, in their mineral colour. Out of range ones sit on the rim.
    const blink = 0.55 + 0.45 * Math.sin(game.time * 7);
    for (const f of game.fragments) {
      let d = game.space.delta(ship.pos, f.pos);
      const dl = len(d);
      if (dl > range) d = scale(d, range / dl);
      const x = cx + d.x * k;
      const y = cy + d.y * k;
      const color = MINERALS[f.type].color;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8 * this.dpr;
      const sz = 6 * this.dpr;
      ctx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
      ctx.globalAlpha = blink;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5 * this.dpr;
      ctx.beginPath();
      ctx.arc(x, y, 8 * this.dpr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
    }
    // The next thing the job needs you to go to is gold, on the radar as on the edge arrows.
    const next = game.missions.waypoint()?.pos;
    // Scan targets: a violet cross, pinned to the rim if out of range.
    for (const a of game.anomalies.items) {
      let d = game.space.delta(ship.pos, a.pos);
      const dl = len(d);
      if (dl > range) d = scale(d, range / dl);
      const x = cx + d.x * k;
      const y = cy + d.y * k;
      const r = 5 * this.dpr;
      ctx.strokeStyle = a.pos === next ? PALETTE.gold : '#d080ff';
      ctx.lineWidth = 1.8 * this.dpr;
      ctx.globalAlpha = blink;
      ctx.beginPath();
      ctx.moveTo(x - r, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.moveTo(x + r, y - r);
      ctx.lineTo(x - r, y + r);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // Job cargo out in space: a green diamond, pinned to the rim if out of range.
    for (const c of game.cargo.items) {
      if (c === game.cargo.towed) continue;
      let d = game.space.delta(ship.pos, c.pos);
      const dl = len(d);
      if (dl > range) d = scale(d, range / dl);
      const x = cx + d.x * k;
      const y = cy + d.y * k;
      const r = 5 * this.dpr;
      ctx.strokeStyle = c.pos === next ? PALETTE.gold : '#5cff8a';
      ctx.lineWidth = 1.6 * this.dpr;
      ctx.globalAlpha = blink;
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // Stations: a ring the size of the shield, pinned to the rim if out of range (gold: where the job goes next).
    for (const st of game.stations) {
      let d = game.space.delta(ship.pos, st.pos);
      const dl = len(d);
      if (dl > range) d = scale(d, range / dl);
      ctx.strokeStyle = st.pos === next ? PALETTE.gold : '#ff9ae0';
      ctx.lineWidth = 1.5 * this.dpr;
      ctx.beginPath();
      ctx.arc(cx + d.x * k, cy + d.y * k, Math.max(4 * this.dpr, st.shieldRadius * k), 0, Math.PI * 2);
      ctx.stroke();
    }
    // A pirate job's area, until the pirates are out there (pinned to the rim if out of range).
    const pj = game.missions.active;
    if (pj?.wanted && !pj.spawned && pj.pickup) {
      let d = game.space.delta(ship.pos, pj.pickup);
      const dl = len(d);
      if (dl > range) d = scale(d, range / dl);
      ctx.strokeStyle = BOUNTY_RED;
      ctx.lineWidth = 1.5 * this.dpr;
      ctx.setLineDash([3 * this.dpr, 3 * this.dpr]);
      ctx.beginPath();
      ctx.arc(cx + d.x * k, cy + d.y * k, Math.max(5 * this.dpr, tuning.missions.bountyArea * k), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Other pilots: a small arrowhead pointing the way they face, only within the fog of war (1.5 screens).
    const fog = tuning.pilots.radarScreens * tuning.camera.viewHeight * (this.W / this.H);
    for (const p of game.pilots.visible()) {
      const d = game.space.delta(ship.pos, p.ship.pos);
      if (len(d) > Math.min(fog, range)) continue;
      const at = vec(cx + d.x * k, cy + d.y * k);
      const f = rotate(vec(5 * this.dpr, 0), p.ship.angle);
      const sd = rotate(vec(-3 * this.dpr, 3.5 * this.dpr), p.ship.angle);
      const sd2 = rotate(vec(-3 * this.dpr, -3.5 * this.dpr), p.ship.angle);
      // (On the radar: pirates wanted red, your posse green, police blue, a side's colour in a battle; otherwise white.)
      const wanted = game.missions.active?.wanted?.some((w) => w.pilot === p && !w.done);
      const posse = p.role === 'posse' && p.jobId === game.missions.active?.id;
      ctx.strokeStyle = wanted ? BOUNTY_RED : posse ? POSSE_GREEN : p.role === 'police' ? TEAM_PALETTES.police.hull : (this.teamColor(game, p) ?? NPC_PALETTE.hull);
      ctx.lineWidth = (wanted ? 2 : 1.4) * this.dpr;
      ctx.beginPath();
      ctx.moveTo(at.x + f.x, at.y + f.y);
      ctx.lineTo(at.x + sd.x, at.y + sd.y);
      ctx.lineTo(at.x + sd2.x, at.y + sd2.y);
      ctx.closePath();
      ctx.stroke();
    }
    if (!ship.alive) return;
    const h = rotate(vec(10 * this.dpr, 0), ship.angle);
    ctx.strokeStyle = PALETTE.hull;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + h.x, cy + h.y);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillRect(cx - 1.5 * this.dpr, cy - 1.5 * this.dpr, 3 * this.dpr, 3 * this.dpr);
  }
}
