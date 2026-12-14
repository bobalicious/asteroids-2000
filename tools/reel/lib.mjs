// Highlights reel recorder: harness. Drives the dev build (?reel) in headless Chrome on virtual time,
// so every frame is captured exactly, however slowly the machine renders.
import { chromium } from 'playwright-core';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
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
      if (window.__pump) window.__pump();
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
      window.__audioT = null; // (nothing is heard while skipping ahead)
      for (let i = 0; i < n; i++) window.__tick(1000 / (30 * sub));
    },
    [Math.round(seconds * FPS * SUB), SUB],
  );
}

/** Capture `seconds` of footage into `dir`, continuing its frame numbering. */
export async function film(page, dir, seconds, state) {
  const n = Math.round(seconds * FPS);
  for (let i = 0; i < n; i++) {
    const zoom = await page.evaluate(
      ([sub, frame, fps]) => {
        for (let k = 0; k < sub; k++) {
          window.__audioT = (frame + k / sub) / fps; // the sound's clock: this frame's time in the shot
          window.__tick(1000 / (30 * sub));
        }
        return window.reelRenderer.zoom;
      },
      [SUB, state.frame, FPS],
    );
    state.zooms = state.zooms ?? new Set();
    state.zooms.add(Math.round(zoom * 1000) / 1000);
    if (process.env.DRY) state.frame++;
    else await page.screenshot({ path: `${dir}/${String(state.frame++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 92 });
  }
}

/** The shot's sound: from now on, every sound is scheduled at its time in the shot's video (see Sfx.startOffline). */
export async function startAudio(page, maxSeconds = 120) {
  await page.evaluate((max) => {
    window.__audioT = null;
    window.reelSounds.startOffline(max, () => window.__audioT ?? null);
  }, maxSeconds);
}

/** Render the shot's sound, `seconds` long, to a WAV file (16-bit stereo, 44.1 kHz). */
export async function finishAudio(page, seconds, wav) {
  const b64 = await page.evaluate(async (secs) => {
    const [l, r] = await window.reelSounds.finishOffline(secs);
    const pcm = new Int16Array(l.length * 2);
    for (let i = 0; i < l.length; i++) {
      pcm[2 * i] = Math.max(-1, Math.min(1, l[i])) * 32767;
      pcm[2 * i + 1] = Math.max(-1, Math.min(1, r[i])) * 32767;
    }
    const bytes = new Uint8Array(pcm.buffer);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }, seconds);
  const data = Buffer.from(b64, 'base64');
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(2, 22); // stereo
  h.writeUInt32LE(44100, 24);
  h.writeUInt32LE(44100 * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  writeFileSync(wav, Buffer.concat([h, data]));
}

export function freshDir(dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

/** Frames (and the shot's sound, if given) to an mp4. */
export function encode(dir, out, wav) {
  const audio = wav ? ['-i', wav, '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2', '-shortest'] : [];
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${dir}/%05d.jpg`, ...audio, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', out]);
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
  // No achievements in the reel: nothing unlocks, so no pop-ups.
  g.achievements.unlock = () => {};
  const DEG = Math.PI / 180;
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const held = new Set();
  const press = (code, down) => {
    if (down === held.has(code)) return;
    if (down) held.add(code);
    else held.delete(code);
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  };
  // ---- The human pilot ----
  // Not a wobble: a person mostly flies cleanly, but isn't instant or exact. Each change of a key comes after a
  // reaction time (now and then a slow one), and every so often they overdo it: a turn held a moment too long, so
  // the nose swings past and is brought back, or a burn that runs on and has to be trimmed. Its own random
  // numbers, so the game's (rocks, jobs) play out as staged.
  const H = { on: 1, rng: () => 0.5, phase: [], slipAt: 0, burstAt: 0, t0: 0, turnAt: -99 };
  const seedHuman = (n) => {
    let x = (n * 2654435761) >>> 0 || 1;
    H.rng = () => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return (x >>> 0) / 4294967296;
    };
    H.phase = Array.from({ length: 12 }, () => H.rng() * Math.PI * 2);
    // (The game's clock runs on from shot to shot: everything here counts from now, so a shot plays the same
    // whichever shots were recorded before it.)
    H.t0 = g.time;
    H.turnAt = -99;
    H.aimAt = undefined;
    H.slipAt = g.time + 0.8 + H.rng() * 1.5;
    H.burstAt = g.time + 1 + H.rng() * 2;
  };
  seedHuman(1);
  const hr = (lo, hi) => lo + (hi - lo) * H.rng();
  const TURN = new Set(['KeyA', 'KeyD']);
  /** Per key: what the pilot wants, since when, and what they've actually got and since when. */
  const ks = new Map();
  const ksOf = (code) => {
    if (!ks.has(code)) ks.set(code, { want: false, wantAt: 0, react: 0, at: -1, hold: 0 });
    return ks.get(code);
  };
  const key = (code, down) => {
    if (!H.on) return press(code, down);
    const k = ksOf(code);
    if (k.want !== down) {
      k.want = down;
      k.wantAt = g.time;
      const turn = TURN.has(code);
      // Usually quick; sometimes caught looking elsewhere, slow to start something (never slow to let go: that,
      // on top of an over-turn, swings the nose right round, and the corrections start the back-and-forth).
      // (Not when it's correcting a turn: only a turn begun with the turn keys quiet a while can be slow or overdone.
      // A correction that's slow or overdone too is what starts left-right-left-right.)
      const calm = !turn || g.time - H.turnAt > 1.5;
      const slow = down && calm && H.rng() < 0.12 * H.on;
      k.react = H.on * (slow ? hr(0.22, 0.38) : turn ? hr(0.04, 0.09) : hr(0.06, 0.14));
    }
  };
  window.__pump = () => {
    for (const [code, k] of ks) {
      if (k.want === held.has(code)) continue;
      if (g.time - k.wantAt < k.react || g.time - k.at < k.hold) continue;
      const turn = TURN.has(code);
      // Never both turn keys at once (they cancel, and the ship coasts on at full spin): the other comes up first.
      if (turn && k.want && held.has(code === 'KeyA' ? 'KeyD' : 'KeyA')) continue;
      // Overdoing it, every few seconds: the key that should come up stays down a little longer.
      if (!k.want && !k.over) {
        if (turn && k.calm && g.time > H.slipAt) {
          k.over = true;
          // Enough to swing about 10–20° past (so it depends on how quickly the hull turns).
          const alpha = g.ship.hullDef.accel.turn * DEG;
          k.hold = g.time - k.at + H.on * Math.min(0.2, hr(0.35, 0.6) / alpha);
          H.slipAt = g.time + hr(1.6, 4) / Math.max(0.2, H.on);
          continue;
        }
        if (!turn && g.time > H.burstAt) {
          k.over = true;
          k.hold = g.time - k.at + H.on * hr(0.12, 0.28);
          H.burstAt = g.time + hr(1.5, 3.5) / Math.max(0.2, H.on);
          continue;
        }
      }
      k.over = false;
      press(code, k.want);
      k.at = g.time;
      if (turn && k.want) {
        k.calm = g.time - H.turnAt > 1.5;
        H.turnAt = g.time;
      }
      // A key, once pressed or let go, stays that way a moment (fingers, not a computer).
      k.hold = H.on * (turn ? hr(0.025, 0.05) : k.want ? hr(0.06, 0.12) : hr(0.04, 0.08));
    }
  };
  /** A slow, smooth wander (about -1..1), different for each `ch`annel: where a person's aim drifts. */
  const wander = (ch) => {
    const t = g.time - H.t0;
    const p = H.phase;
    return (Math.sin(t * 0.9 + p[ch * 3]) + Math.sin(t * 1.7 + p[ch * 3 + 1]) * 0.6 + Math.sin(t * 3.1 + p[ch * 3 + 2]) * 0.3) / 1.9;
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
      for (const c of [...held]) press(c, false);
      ks.clear();
    },
    /** A different human take (their own random numbers: reaction times, taps, wander). */
    humanSeed(n) {
      seedHuman(n);
    },
    /** How human the pilot is: 1 (default) to 0 (exact, as the computer flies). */
    human(h) {
      H.on = h;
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
    /** A fresh world, then the shot's hull and what it has fitted (with a believable amount of ammo). */
    reset(hullId, kinds = ['pea'], seed = 1) {
      window.__seed(seed);
      window.__ctl = null;
      R.release();
      seedHuman(seed);
      H.on = Number(window.__human ?? 1);
      restore(tuning, defaults);
      delete g.pilots.respond; // undo any shot's staging of how a pilot responds
      tuning.pilots.count = 0; // no other pilots but those a shot puts in (R.pilot) (set before the world, so the seeded rolls match)
      tuning.pilots.police = 0; // (nor police, nor pirates)
      tuning.pilots.pirates = 0;
      tuning.pilots.strayMax = 0; // (nor stray pirates)
      g.resetWorld();
      window.reelOver?.hide(); // (the game-over menu, if the last shot ended with you destroyed)
      const rr = window.reelRenderer;
      rr.sctx.clearRect(0, 0, rr.W, rr.H); // no afterglow carried over from the last shot
      Object.assign(ui, { hideHud: false, hideWorld: false, hideTitle: false });
      g.credits = 0;
      // A seasoned pilot: reputation enough for any job, so what a ship can take is down to the ship.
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
      // A believable amount of ammo, as a player out on a run would have (it shows in the station menu and the HUD).
      Object.assign(lo.ammo, { pea: 87, missile: 12, homing: 7 });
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
      // The eye smooths out a target's little jumps (a lead point twitching as the target thrusts); a new target,
      // well away from the last, is taken at once.
      const jump = H.aimAt === undefined || g.time - H.aimT > 0.1 || Math.abs(wrapA(target - H.aimAt)) > 0.5;
      H.aimAt = jump ? target : H.aimAt + wrapA(target - H.aimAt) * Math.min(1, (g.time - H.aimT) / 0.1);
      H.aimT = g.time;
      const da = wrapA(H.aimAt + H.on * 0.025 * wander(0) - s.angle);
      const a = s.hullDef.accel.turn * DEG;
      // The finest change of spin a tap can make (a press and a quick release, with a reaction): holding the spin
      // any closer than this is what turns into left-right-left-right. So it settles for about that.
      const tol = 0.04 + 0.05 * a;
      // Near enough and steady: leave the keys alone (a person doesn't chase the last degree).
      if (Math.abs(da) < 0.012 + 0.03 * H.on && Math.abs(s.angVel) < tol) {
        key('KeyD', false);
        key('KeyA', false);
        return Math.abs(da);
      }
      // The spin it wants: enough to get there and stop in time, easing off (in proportion) as it closes, so the
      // wanted direction doesn't flip from one side to the other right on the target.
      const want = Math.sign(da) * Math.min(Math.sqrt(2 * 0.6 * a * Math.abs(da)), 2.5 * Math.abs(da), 6);
      // Turning the way it wants to go: keep it up readily. Checking a turn (the other key) only once it's
      // clearly running too fast: a person lets a slight excess ride rather than flicking back and forth.
      // (Only mid-turn: coming in to stop, it checks as promptly as ever.)
      const ride = tol + 0.3 * H.on * Math.min(1, Math.max(0, (Math.abs(want) - 0.8) / 1.5));
      const tolD = want > 0 ? tol : ride;
      const tolA = want < 0 ? tol : ride;
      key('KeyD', s.angVel < want - tolD);
      key('KeyA', s.angVel > want + tolA);
      return Math.abs(da);
    },
    /**
     * Thrusters only (the nose is left alone): burn W/S/Q/E towards velocity `v` (world), with a small dead
     * band, so the ship is always making little corrections, as a player does.
     */
    translate(v, band = 5) {
      const s = g.ship;
      band += H.on * 6;
      const ex = v.x + H.on * 8 * wander(1) - s.vel.x;
      const ey = v.y + H.on * 8 * wander(2) - s.vel.y;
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
    /**
     * Staging: rocks (other than `except`) on course to hit the ship in the next `horizon` s are eased off it,
     * a little each step (`dt`), so the change of course doesn't show.
     */
    deflect(dt, except = [], horizon = 1.6, margin = 50) {
      const s = g.ship;
      for (const a of g.asteroids) {
        if (except.includes(a)) continue;
        const d = g.space.delta(s.pos, a.pos);
        const rv = { x: a.vel.x - s.vel.x, y: a.vel.y - s.vel.y };
        const v2 = rv.x * rv.x + rv.y * rv.y;
        if (v2 < 1) continue;
        const tc = Math.max(0, Math.min(horizon, -(d.x * rv.x + d.y * rv.y) / v2));
        const cx = d.x + rv.x * tc, cy = d.y + rv.y * tc;
        const miss = Math.hypot(cx, cy);
        if (miss > a.radius + s.radius + margin) continue;
        const n = miss > 1e-3 ? { x: cx / miss, y: cy / miss } : { x: -rv.y / Math.sqrt(v2), y: rv.x / Math.sqrt(v2) };
        a.vel.x += n.x * 400 * dt;
        a.vel.y += n.y * 400 * dt;
      }
    },
    /**
     * Another pilot's ship (DESIGN §7.7), flown by the game's own pilot code: this hull (Shipyard id) with these
     * weapons on its hardpoints, at full strength. Then set it going with the pilots' own modes (dockedAt, mining,
     * travelTo, attacking). Nerve 0..1: how brave it is.
     */
    /**
     * A bounty job, held, on these pilots (made with R.pilot): the game's own job (makePirateJob, taken as from the
     * Job Centre), with the pilots as its wanted pirates: a gang (one group), prowling round `area` until they find
     * someone, tagged BOUNTY, and the PIRATE AREA drawn round `area`. No "job taken" sound or message (staging).
     */
    bounty(pilots, area, skill = 0.5) {
      const M = g.missions;
      M.endJob();
      const job = M.makePirateJob('bounty', g.station, pilots.length, area);
      M.board(g.station).push(job);
      M.accept(g.station, job, true);
      const group = g.pilots.nextGroup++;
      job.wanted.forEach((w, i) => {
        const p = pilots[i];
        Object.assign(w, { hull: p.ship.hullDef, skill, pilot: p, done: false });
        Object.assign(p, { role: 'pirate', jobId: job.id, group, lair: { x: area.x, y: area.y }, skill });
      });
      job.spawned = true;
      g.sounds = [];
      g.lossAlerts = [];
      return job;
    },
    pilot(hullId, kinds = ['pea'], nerve = 0.5) {
      const P = g.pilots;
      const p = P.make();
      p.ship.setHull(window.reelHulls.find((h) => h.id === hullId));
      p.fitted = p.ship.hardpoints.map((_, i) => kinds[i] ?? null);
      p.gunHp = p.fitted.findIndex((k) => k === 'pea' || k === 'rapid');
      p.gun = p.gunHp >= 0 ? p.fitted[p.gunHp] : null;
      p.temperament = nerve;
      p.pace = 1;
      P.list.push(p);
      const api = {
        p,
        /** Docked at `st`'s port `port`, leaving in `leaveIn` s. */
        dockedAt(st, port, leaveIn = 30) {
          p.station = st;
          p.port = port;
          P.setMode(p, 'docked');
          p.timer = leaveIn;
          P.holdInPort(p);
          return api;
        },
        /** Out in space here, heading for `st` (it picks its port). */
        travelTo(st, pos, angle, vel = { x: 0, y: 0 }) {
          api.place(pos, angle, vel);
          P.goTo(p, st);
          return api;
        },
        /** Here, mining the rocks round `at`. */
        mining(pos, angle, at = pos) {
          api.place(pos, angle);
          p.station = g.nearestStation(pos);
          P.startMining(p, at);
          return api;
        },
        /** Attacking `who` (in the given style: 'tentative' holds off and strafes; 'fast' makes runs). */
        attacking(who, style = 'tentative') {
          p.resume = { mode: 'travel', station: p.station ?? g.nearestStation(p.ship.pos), at: p.ship.pos };
          p.threat = who;
          p.threatAt = g.time;
          p.alarm = 1;
          P.startAttack(p);
          p.style = style;
          return api;
        },
        place(pos, angle, vel = { x: 0, y: 0 }) {
          const s = p.ship;
          s.pos = { x: pos.x, y: pos.y };
          g.space.wrap(s.pos);
          s.vel = { ...vel };
          s.angle = angle;
          s.angVel = 0;
          return api;
        },
      };
      return api;
    },
    /**
     * Bend a wanted velocity round rocks, as a pilot steers round what's in the way: any rock it would pass within
     * `margin` of in the next 1.2 s pushes the wanted velocity sideways, away from it.
     */
    avoid(want, margin = 60) {
      const s = g.ship;
      let out = { ...want };
      for (const a of g.asteroids) {
        const d = g.space.delta(s.pos, a.pos);
        if (Math.hypot(d.x, d.y) > 600) continue;
        const rv = { x: out.x - a.vel.x, y: out.y - a.vel.y };
        const v2 = rv.x * rv.x + rv.y * rv.y;
        if (v2 < 1) continue;
        const tc = Math.max(0, Math.min(1.2, (d.x * rv.x + d.y * rv.y) / v2));
        const cx = d.x - rv.x * tc, cy = d.y - rv.y * tc; // the rock relative to the ship at closest approach
        const miss = Math.hypot(cx, cy);
        const need = a.radius + s.radius + margin;
        if (miss >= need) continue;
        // Sideways, away from the rock's side of the line (either way if it's dead ahead).
        const side = miss > 1 ? { x: -cx / miss, y: -cy / miss } : { x: -rv.y / Math.sqrt(v2), y: rv.x / Math.sqrt(v2) };
        const k = ((need - miss) / need) * Math.sqrt(v2) * 0.9;
        out = { x: out.x + side.x * k, y: out.y + side.y * k };
      }
      return out;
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
