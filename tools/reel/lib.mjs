// Highlights reel recorder: harness. Drives the dev build (?reel) in headless Chrome on virtual time,
// so every frame is captured exactly, however slowly the machine renders.
import { chromium } from 'playwright-core';
import { mkdirSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';

export const FPS = 30;
const SUB = 4; // sim/control sub-ticks per video frame (each runs the game's frame callback)

export async function open(url = 'http://localhost:5173/?reel') {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--force-device-scale-factor=1'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => {
    // Seeded randomness, so every recording of a shot plays out the same (window.__seed(n) restarts it).
    let seed = 1;
    window.__seed = (n) => (seed = n >>> 0 || 1);
    Math.random = () => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let now = 0;
    let q = [];
    window.requestAnimationFrame = (cb) => (q.push(cb), q.length);
    performance.now = () => now;
    window.__ctl = null;
    window.__tick = (ms) => {
      if (window.__ctl) window.__ctl(ms / 1000);
      now += ms;
      const cbs = q;
      q = [];
      for (const cb of cbs) cb(now);
    };
  });
  await page.goto(url);
  await page.waitForFunction(() => window.game && window.reelUi && window.reelTuning);
  await page.evaluate(installLib);
  return { browser, page, errs };
}

/** Advance `seconds` of game time without capturing (staging, settling, clearing trails). */
export async function preroll(page, seconds) {
  await page.evaluate(
    ([n, sub]) => {
      for (let i = 0; i < n; i++) window.__tick(1000 / (30 * sub));
    },
    [Math.round(seconds * FPS * SUB), SUB],
  );
}

/** Capture `seconds` of footage into `dir`, continuing its frame numbering. */
export async function film(page, dir, seconds, state) {
  const n = Math.round(seconds * FPS);
  for (let i = 0; i < n; i++) {
    await page.evaluate((sub) => {
      for (let k = 0; k < sub; k++) window.__tick(1000 / (30 * sub));
    }, SUB);
    await page.screenshot({ path: `${dir}/${String(state.frame++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 92 });
  }
}

export function freshDir(dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

export function encode(dir, out) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${dir}/%05d.jpg`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', out]);
}

// ---------- page-side helpers (window.R) ----------
async function installLib() {
  // The game's own tuning (importing it here could get a separate copy of the module from the dev server).
  const tuning = window.reelTuning;
  const g = window.game;
  const ui = window.reelUi;
  const defaults = JSON.parse(JSON.stringify(tuning));
  const restore = (dst, src) => {
    for (const k of Object.keys(src)) {
      if (src[k] && typeof src[k] === 'object') restore(dst[k], src[k]);
      else dst[k] = src[k];
    }
  };
  const DEG = Math.PI / 180;
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const held = new Set();
  const key = (code, down) => {
    if (down === held.has(code)) return;
    if (down) held.add(code);
    else held.delete(code);
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  };
  const R = {
    g,
    ui,
    tuning,
    key,
    tap(code) {
      window.dispatchEvent(new KeyboardEvent('keydown', { code }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    },
    release() {
      for (const c of [...held]) key(c, false);
    },
    d(a, b) {
      return g.space.delta(a, b);
    },
    dist(a, b) {
      const d = g.space.delta(a, b);
      return Math.hypot(d.x, d.y);
    },
    angleTo(p) {
      const d = g.space.delta(g.ship.pos, p);
      return Math.atan2(d.y, d.x);
    },
    /** A fresh world, then the shot's hull and what it has fitted (with plenty of ammo). */
    reset(hullId, kinds = ['pea'], seed = 1) {
      window.__seed(seed);
      window.__ctl = null;
      R.release();
      restore(tuning, defaults);
      g.resetWorld();
      document.getElementById('restart').hidden = true;
      const rr = window.reelRenderer;
      rr.sctx.clearRect(0, 0, rr.W, rr.H); // no afterglow carried over from the last shot
      Object.assign(ui, { hideHud: false, hideWorld: false, hideTitle: false });
      g.credits = 0;
      // A seasoned pilot: reputation enough for any job, so what a ship can take is down to the ship. And no
      // achievement pop-ups carried in from the shots before (no stats building up across the reel).
      for (const k of Object.keys(g.rep.values)) g.rep.values[k] = 1000;
      g.achievements.devReset();
      if (g.ship.hullDef.id !== hullId) {
        g.credits = 1e6;
        g.buyHull(hullId);
        g.credits = 0;
      }
      const lo = g.loadout;
      lo.items = [];
      lo.fitted = g.ship.hardpoints.map(() => null);
      kinds.forEach((k, i) => (lo.fitted[i] = lo.add(k).id));
      for (const k of Object.keys(lo.ammo)) lo.ammo[k] = 999;
      lo.selected = 0;
      g.ship.repair();
      g.ship.shield = tuning.shield.max;
    },
    /** Camera: how many wu fit top to bottom (the game's default is 1250). */
    view(h) {
      tuning.camera.viewHeight = h;
    },
    /** Jump the camera straight to the ship (no pan from wherever it was). */
    snap() {
      window.reelRenderer.camInit = false;
    },
    /** Docked at `st`, at its first port, as if just latched. */
    dockAt(st) {
      const s = g.ship;
      g.station = st;
      st.port = 0;
      s.pos = { x: st.portMouth.x + st.portDir.x * s.noseDist, y: st.portMouth.y + st.portDir.y * s.noseDist };
      g.space.wrap(s.pos);
      s.vel = { x: 0, y: 0 };
      s.angVel = 0;
      s.angle = Math.atan2(-st.portDir.y, -st.portDir.x);
      g.insideShield = true;
      g.docked = true;
      g.missions.onDock(st);
    },
    /** Put the ship somewhere (wrapped), stopped unless told otherwise. */
    place(pos, angle, vel = { x: 0, y: 0 }, angVel = 0) {
      const s = g.ship;
      s.pos = { x: pos.x, y: pos.y };
      g.space.wrap(s.pos);
      s.vel = { ...vel };
      s.angle = angle;
      s.angVel = angVel;
      g.station = g.nearestStation(s.pos);
      g.cargo.settle();
    },
    /** Somewhere in the field, at least `clear` wu from every station, with only the rocks right on top of it cleared. */
    openSpace(clear = 6000, rocks = 450) {
      const w = g.space.w;
      let p = { x: w / 2, y: w / 2 };
      for (let i = 0; i < 500; i++) {
        p = { x: Math.random() * w, y: Math.random() * w };
        if (g.stations.every((st) => R.dist(st.pos, p) > clear)) break;
      }
      R.clearRocks(p, rocks);
      return p;
    },
    clearRocks(p, r) {
      g.asteroids = g.asteroids.filter((a) => R.dist(a.pos, p) > r);
      g.fragments = g.fragments.filter((f) => R.dist(f.pos, p) > r);
    },
    /** A rock of `size` (0 large, 1 medium, 2 small) at pos, moving at vel. */
    rock(size, pos, vel = { x: 0, y: 0 }, angVel) {
      g.spawnRock(size, 0);
      const a = g.asteroids[g.asteroids.length - 1];
      a.pos = { x: pos.x, y: pos.y };
      g.space.wrap(a.pos);
      a.vel = { ...vel };
      if (angVel !== undefined) a.angVel = angVel;
      return a;
    },
    /**
     * Axes for laying a shot out along any heading: u along `th` from `p`, v across it. w(u, v) is a world point,
     * vec(u, v) a world vector; l(pos) and lv(vel) go back (unwrapped, so a run may cross the world's edge).
     */
    axes(p, th) {
      const c = Math.cos(th), s = Math.sin(th);
      return {
        w: (u, v) => ({ x: p.x + u * c - v * s, y: p.y + u * s + v * c }),
        vec: (u, v) => ({ x: u * c - v * s, y: u * s + v * c }),
        l: (pos) => {
          const d = g.space.delta(p, pos);
          return { u: d.x * c + d.y * s, v: -d.x * s + d.y * c };
        },
        lv: (vel) => ({ u: vel.x * c + vel.y * s, v: -vel.x * s + vel.y * c }),
      };
    },
    off(p, ang, d) {
      const q = { x: p.x + Math.cos(ang) * d, y: p.y + Math.sin(ang) * d };
      return q;
    },
    /** One control step: turn the nose towards `target` angle with the rotation keys (braking in time). */
    aim(target) {
      const s = g.ship;
      const da = wrapA(target - s.angle);
      const alpha = s.hullDef.accel.turn * DEG * 0.7;
      const want = Math.sign(da) * Math.min(Math.sqrt(2 * alpha * Math.abs(da)), 6);
      const tol = 0.08;
      key('KeyD', s.angVel < want - tol);
      key('KeyA', s.angVel > want + tol);
      return Math.abs(da);
    },
    /**
     * Thrusters only (the nose is left alone): burn W/S/Q/E towards velocity `v` (world), with a small dead
     * band, so the ship is always making little corrections, as a player does.
     */
    translate(v, band = 5) {
      const s = g.ship;
      const ex = v.x - s.vel.x;
      const ey = v.y - s.vel.y;
      const f = { x: Math.cos(s.angle), y: Math.sin(s.angle) };
      const ef = ex * f.x + ey * f.y;
      const er = -ex * f.y + ey * f.x;
      key('KeyW', ef > band);
      key('KeyS', ef < -band);
      key('KeyE', er > band);
      key('KeyQ', er < -band);
    },
    /** Steer for velocity `v`: point the nose along the change needed and burn, trimming with the jets. */
    chase(v) {
      const s = g.ship;
      const ex = v.x - s.vel.x;
      const ey = v.y - s.vel.y;
      const e = Math.hypot(ex, ey);
      if (e > 25) {
        const off = R.aim(Math.atan2(ey, ex));
        key('KeyW', off < 0.5);
        key('KeyS', false);
        const f = { x: Math.cos(s.angle), y: Math.sin(s.angle) };
        const er = -ex * f.y + ey * f.x;
        key('KeyE', er > 10);
        key('KeyQ', er < -10);
      } else {
        R.aim(Math.atan2(v.y, v.x));
        R.translate(v);
      }
    },
    /** Velocity to circle `c` at `radius`, `speed` wu/s (dir 1 or -1), plus `base` (the target's own motion). */
    orbitVel(c, radius, speed, dir = 1, base = { x: 0, y: 0 }) {
      const d = g.space.delta(c, g.ship.pos);
      const dist = Math.hypot(d.x, d.y) || 1;
      const u = { x: d.x / dist, y: d.y / dist };
      const k = 0.8 * (radius - dist);
      return { x: base.x + dir * -u.y * speed + u.x * k, y: base.y + dir * u.x * speed + u.y * k };
    },
    /**
     * The clearest way out for a burn: of the headings within `spread` of `around` (avoiding any within 1 rad of
     * `avoid`), the one whose 1,800 wu run has the most room; anything still right in that run is cleared.
     */
    clearHeading(around, spread, avoid = []) {
      const s = g.ship;
      let best = around, bestRoom = -Infinity;
      const room = (h) => {
        let m = Infinity;
        const u = { x: Math.cos(h), y: Math.sin(h) };
        for (const a of g.asteroids) {
          const d = g.space.delta(s.pos, a.pos);
          const along = d.x * u.x + d.y * u.y;
          if (along < 0 || along > 1800) continue;
          m = Math.min(m, Math.abs(-d.x * u.y + d.y * u.x) - a.radius);
        }
        for (const st of g.stations) {
          const d = g.space.delta(s.pos, st.pos);
          const along = d.x * u.x + d.y * u.y;
          if (along > 0 && along < 2500) m = Math.min(m, Math.abs(-d.x * u.y + d.y * u.x) - st.shieldRadius - 100);
        }
        return m;
      };
      for (let k = -8; k <= 8; k++) {
        const h = around + (k / 8) * spread;
        if (avoid.some((a) => Math.abs(Math.atan2(Math.sin(h - a), Math.cos(h - a))) < 1)) continue;
        const r = room(h);
        if (r > bestRoom) [best, bestRoom] = [h, r];
      }
      const u = { x: Math.cos(best), y: Math.sin(best) };
      g.asteroids = g.asteroids.filter((a) => {
        const d = g.space.delta(s.pos, a.pos);
        const along = d.x * u.x + d.y * u.y;
        return along < 0 || along > 1800 || Math.abs(-d.x * u.y + d.y * u.x) - a.radius > 140;
      });
      return best;
    },
    /** Hold or let go of keys by name. */
    hold(codes, on = true) {
      for (const c of [].concat(codes)) key(c, on);
    },
    /** A job of this description from a station's board (regenerating the board until one turns up). */
    findJob(station, pred) {
      const ms = g.missions;
      for (let i = 0; i < 2000; i++) {
        ms.refreshBoard(station);
        const j = ms.board(station).find(pred);
        if (j) return j;
      }
      throw new Error('no job found');
    },
    stationNamed(name) {
      return g.stations.find((s) => s.def.name === name || s.name === name);
    },
    say(text, tone = 'info', life = 2.4) {
      g.announce(text, tone, life);
    },
  };
  window.R = R;
}
