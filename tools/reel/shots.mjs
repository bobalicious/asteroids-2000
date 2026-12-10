// The shots, in order, as in docs/HIGHLIGHTS-REEL.md. Each is { id, title, run(page, film, pre) }.
// `film(seconds)` captures; `pre(seconds)` advances without capturing. Page-side code uses window.R (lib.mjs).
// Staging may place things, set the hull and fit equipment; the flying is done with the game's own keys.
// The game's camera and the live asteroid field are left as they are, and the ship is never still.

const ctl = (page, fn, arg) => page.evaluate(fn, arg);

/** Rocks on courses into a station's shield, arriving at the given times (s). */
const SHIELD_HITS = (st, times, arc) => {
  times.forEach((t, i) => {
    const ang = arc ? arc[0] + ((i + 0.5) / times.length) * (arc[1] - arc[0]) : i * 2.39 + 0.5;
    const speed = 110 + (i % 3) * 25;
    const size = i % 3 === 0 ? 1 : 2;
    const rr = size === 1 ? 90 : 45;
    const from = R.off(st.pos, ang, st.shieldRadius + rr + speed * t);
    R.rock(size, from, { x: -Math.cos(ang) * speed, y: -Math.sin(ang) * speed });
  });
};

export const SHOTS = [
  {
    id: '01',
    title: 'Undock: zoom out, reverse out, hit by a rock, back under control, shoot it, title (Standard)',
    async run(page, film, pre) {
      await ctl(page, (hits) => {
        R.reset(2, ['pea']);
        const st = R.stationNamed('KESTREL');
        R.clearRocks(st.pos, st.shieldRadius + 100);
        R.dockAt(st);
        document.getElementById('dock').style.visibility = 'hidden'; // the ship in the world, not the menu
        new Function('R', 'st', 'hits', `(${hits})(st, [0.9, 1.7, 2.6, 3.4, 4.6, 5.5])`)(R, st, hits);
        R.view(260);
        R.ui.hideHud = true;
        R.snap();
        const s = R.g.ship;
        const out = Math.atan2(st.portDir.y, st.portDir.x);
        const side = { x: -st.portDir.y, y: st.portDir.x };
        let t = 0, nextShot = 0, hit = null, rock = null, shield0 = 0, clearAt = null, heading = null;
        const state = (window.__s1 = { hitAt: null, rockGone: null });
        window.__ctl = (dt) => {
          t += dt;
          // Zoom out from the ship into the game's view, and the HUD comes up as it arrives.
          const z = Math.min(1, t / 3.2);
          R.view(260 + (1250 - 260) * (1 - Math.pow(1 - z, 3)));
          if (t > 2.9) R.ui.hideHud = false;
          if (t > 1.0 && R.g.docked) R.g.undock();
          // A medium rock comes in from the side, off screen, on course for where the ship will be as it backs out
          // (its course trimmed while it's still off screen).
          if (t > 1.4 && !rock) {
            rock = R.rock(1, { x: s.pos.x + side.x * 900 + st.portDir.x * 200, y: s.pos.y + side.y * 900 + st.portDir.y * 200 }, { x: 0, y: 0 }, 0.8);
            shield0 = s.shield;
          }
          if (rock && !hit && t < 3.1) {
            const d = R.d(rock.pos, s.pos);
            const T = Math.max(0.3, 3.75 - t);
            const aimAt = { x: d.x + s.vel.x * T, y: d.y + s.vel.y * T };
            rock.vel = { x: aimAt.x / T, y: aimAt.y / T };
          }
          if (rock && !hit && s.shield < shield0 - 0.5) {
            hit = state.hitAt = t;
            // Whatever hit it (the nearest rock) is the one to shoot; if that wasn't ours, ours is still far off: gone.
            const nearest = R.g.asteroids.slice().sort((a, b) => R.dist(s.pos, a.pos) - R.dist(s.pos, b.pos))[0];
            if (nearest !== rock && R.dist(s.pos, rock.pos) > 700) R.g.asteroids = R.g.asteroids.filter((a) => a !== rock);
            rock = nearest;
          }
          if (!hit) {
            if (t > 1.0) R.hold('KeyS', t < 3.4); // back out of the port
            return;
          }
          // Knocked about: kill the spin and the drift, nose round on to the rock, then shoot it to pieces.
          // (Staging: none of the other rocks hit it again meanwhile.)
          R.deflect(dt, [rock]);
          R.hold('KeyS', false);
          const alive = R.g.asteroids.includes(rock);
          if (!alive && state.rockGone === null) state.rockGone = t;
          const near = R.g.asteroids.filter((a) => R.dist(a.pos, s.pos) < 650).sort((a, b) => R.dist(s.pos, a.pos) - R.dist(s.pos, b.pos));
          // Then a parting shot or two at the nearest piece, but only one it's already pointing at (not a turn one way
          // and then straight back the other way to burn out).
          const ahead = (a) => Math.abs(Math.atan2(Math.sin(R.angleTo(a.pos) - s.angle), Math.cos(R.angleTo(a.pos) - s.angle))) < 0.35;
          const piece = near.find(ahead);
          const target = alive ? rock : state.rockGone !== null && t - state.rockGone < 0.9 && piece ? piece : null;
          if (target) {
            // Leading it: where it'll be when the shot gets there (cannon shots at 750 wu/s on top of the ship's own speed).
            const tt = R.dist(target.pos, s.pos) / 750;
            const off = R.aim(R.angleTo({ x: target.pos.x + (target.vel.x - s.vel.x) * tt, y: target.pos.y + (target.vel.y - s.vel.y) * tt }));
            R.translate({ x: 0, y: 0 });
            if (t - hit > 0.9 && off < 0.15 && Math.abs(s.angVel) < 1 && t > nextShot) {
              R.tap('Space');
              nextShot = t + 0.26;
            }
          } else {
            // Then away, burning out past the rocks.
            if (heading === null) heading = R.clearHeading(out, 1.9, [out + Math.PI]);
            R.chase({ x: Math.cos(heading) * 380, y: Math.sin(heading) * 380 });
          }
        };
      }, SHIELD_HITS.toString());
      // Until the rock is in pieces (a little after), then the title.
      await film(4);
      for (let i = 0; i < 60 && !(await page.evaluate(() => window.__s1.rockGone !== null)); i++) await film(0.1);
      await film(0.6);
      await ctl(page, () => R.say('DELTA-V', 'info', 2.6));
      await film(4);
      console.log('    hit at:', await page.evaluate(() => JSON.stringify(window.__s1)));
      await ctl(page, () => (document.getElementById('dock').style.visibility = ''));
    },
  },
  {
    id: '02',
    title: 'Near miss: threading rocks at speed (Dart)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(1, ['pea']);
        R.human(0.6); // threading rocks at speed: concentrating, steadier than usual
        const p = R.openSpace(8000, 1400);
        // The line: up and to the left, in an S. Rocks sit just off it on the inside of each bend, and a few cross
        // it just behind the ship. Laid out on axes along the run (u along, v across).
        const th = -2.3, A = 110, WL = 2400, V = 380;
        const X = R.axes(p, th);
        const w = (Math.PI * 2) / WL;
        const lineV = (u) => A * Math.sin(u * w);
        const slope = (u) => A * w * Math.cos(u * w);
        const at = (a, u, v) => {
          a.pos = X.w(u, v);
          R.g.space.wrap(a.pos);
          a.placed = true;
        };
        for (let k = 0; k < 6; k++) {
          const u = WL * 0.25 + (k * WL) / 2;
          const side = k % 2 ? -1 : 1;
          // Placed by their actual size: the inside of the bend, then just across the line further on.
          // Big rocks, close to the line: the ship slides past them near enough to touch.
          const a = R.rock(k % 2 ? 0 : 1, X.w(u, 0), { x: 0, y: 0 }, 0.3);
          at(a, u, lineV(u) - side * (a.radius + 70));
          const b = R.rock(1, X.w(u + 380, 0), { x: 0, y: 0 }, -0.4);
          at(b, u + 380, lineV(u + 380) + side * (b.radius + 70));
        }
        // Crossers: timed to pass the line ~1.3 s after the ship does.
        for (const [du, from] of [[700, 1], [1350, -1], [2050, 1]]) {
          const tCross = (du + 200) / V + 1.3;
          R.rock(1, X.w(du, lineV(du) + from * 160 * tCross), X.vec(0, -from * 160), 0.8).placed = true;
        }
        // Nothing else in the way: the field's own rocks are cleared from the run.
        R.g.asteroids = R.g.asteroids.filter((a) => {
          const l = X.l(a.pos);
          return a.placed || !(l.u > -600 && l.u < 3400 && Math.abs(l.v - lineV(l.u)) < a.radius + 650);
        });
        R.place(X.w(-200, lineV(-200)), th + Math.atan(slope(-200)), X.vec(V, V * slope(-200)));
        R.snap();
        window.__ctl = () => {
          const s = R.g.ship;
          const l = X.l(s.pos), lv = X.lv(s.vel);
          const want = { u: V, v: V * slope(l.u + 60) + 1.2 * (lineV(l.u + 60) - l.v) };
          R.aim(th + Math.atan2(lv.v, lv.u) + 0.5 * Math.atan2(want.v - lv.v, 300));
          R.translate(X.vec(want.u, want.v), 4);
        };
        window.__hull0 = R.g.ship.hull + R.g.ship.shield;
      });
      await pre(0.3);
      await film(6);
      console.log('    hit for:', await page.evaluate(() => (window.__hull0 - R.g.ship.hull - R.g.ship.shield).toFixed(0)));
    },
  },
  {
    id: '03',
    title: 'First contact: circling a big rock (Standard)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(2, ['pea']);
        const p = R.openSpace();
        // The rock down and to the left; the ship swings round it at a good lick, nose on it.
        const rock = R.rock(0, R.off(p, 2.3, 430), { x: -10, y: -15 }, 0.4);
        const t0 = 2.3 + Math.PI / 2;
        R.place(p, 2.3, { x: Math.cos(t0) * 150 - 10, y: Math.sin(t0) * 150 - 15 });
        R.snap();
        let t = 0, next = 0.4;
        window.__ctl = (dt) => {
          t += dt;
          const targets = R.g.asteroids.filter((a) => R.dist(a.pos, rock.pos) < 600 && R.dist(a.pos, R.g.ship.pos) < 800);
          const tgt = targets.sort((a, b) => b.radius - a.radius)[0] ?? rock;
          const off = R.aim(R.angleTo(tgt.pos));
          R.translate(R.orbitVel(rock.pos, 430, 150, 1, rock.vel));
          if (t > next && off < 0.05) {
            R.tap('Space');
            next = t + 0.42;
          }
        };
      });
      await pre(0.2);
      await film(5);
    },
  },
  {
    id: '04',
    title: 'Field clearance, and the tritium picked up (Standard)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(2, ['pea']);
        Object.assign(R.tuning.fragments, { dropChance: 1, weightTritium: 1, weightPlatinum: 0, weightDiamond: 0 });
        const p = R.openSpace();
        // The cluster up and to the left; the ship strafes leftwards across it, firing, then goes for the tritium.
        const c = R.off(p, -1.9, 430);
        const spots = [[-0.9, 120, 1], [0.2, 60, 1], [1.4, 130, 2], [2.4, 90, 2], [3.3, 150, 2], [4.4, 110, 1], [5.4, 70, 2]];
        for (const [a, d, sz] of spots) R.rock(sz, R.off(c, a, d), { x: (Math.random() - 0.5) * 20, y: (Math.random() - 0.5) * 20 });
        const strafe = { x: Math.cos(2.8) * 130, y: Math.sin(2.8) * 130 };
        R.place(p, -1.9, strafe);
        R.snap();
        let t = 0, next = 0.2;
        window.__frag0 = R.g.collected[0];
        window.__through = null;
        window.__ctl = (dt) => {
          t += dt;
          const s = R.g.ship;
          const f = t > 1.8 && R.g.fragments.filter((x) => R.dist(x.pos, s.pos) < 900).sort((a, b) => R.dist(a.pos, s.pos) - R.dist(b.pos, s.pos))[0];
          if (f) {
            // Fly through it: close on where it's drifting at a speed that falls off as it gets near (so it doesn't
            // overshoot and have to come round again).
            // Steering round the rocks and pieces in the way; close in, it just carries on through.
            const d = R.d(s.pos, f.pos);
            const dd = Math.hypot(d.x, d.y) || 1;
            const sp = Math.min(240, 60 + dd * 0.8);
            if (dd > 150 || !window.__through) window.__through = R.avoid({ x: f.vel.x + (d.x / dd) * sp, y: f.vel.y + (d.y / dd) * sp });
            return R.chase(window.__through);
          }
          R.translate(t < 3 ? strafe : { x: -40, y: 110 });
          const live = R.g.asteroids.filter((a) => R.dist(a.pos, c) < 450 && R.dist(a.pos, s.pos) < 900);
          const near = live.sort((a, b) => R.dist(a.pos, s.pos) - R.dist(b.pos, s.pos))[0];
          if (!near) return;
          const off = R.aim(R.angleTo(near.pos));
          if (t > next && off < 0.06) {
            R.tap('Space');
            next = t + 0.2;
          }
        };
      });
      await pre(0.2);
      await film(6);
      // Held until it's picked up (and a beat after).
      for (let i = 0; i < 15 && (await page.evaluate(() => R.g.collected[0] === window.__frag0)); i++) await film(0.1);
      await film(0.4);
      console.log('    tritium collected:', await page.evaluate(() => R.g.collected[0] - window.__frag0));
    },
  },
  {
    id: '05',
    title: 'Missiles on the move (Gunship)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(4, ['missile']);
        const p = R.openSpace();
        // Rocks bunched up and to the left; the ship slides down past them, turning to keep its nose on them.
        const c = R.off(p, -2.5, 600);
        for (let i = 0; i < 5; i++) R.rock(i < 3 ? 1 : 2, R.off(c, i * 1.3, i ? 75 : 0), { x: 0, y: 0 });
        const slide = { x: Math.cos(1.9) * 170, y: Math.sin(1.9) * 170 };
        R.place(p, -2.5, slide);
        R.snap();
        let t = 0, shots = [0.6, 1.7];
        window.__ctl = (dt) => {
          t += dt;
          R.aim(R.angleTo(c));
          R.translate(slide);
          if (shots.length && t > shots[0]) {
            shots.shift();
            R.tap('Space');
          }
        };
      });
      await pre(0.2);
      await film(3.2);
    },
  },
  {
    id: '06',
    title: 'Shockwave, at speed into a cluster (Corvette)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(3, ['shockwave']);
        const p = R.openSpace(6000, 1500);
        // Down and to the right, fast, straight at a crowd of rocks; the waves clear the way.
        const th = 0.8, V = 260;
        const X = R.axes(p, th);
        for (let i = 0; i < 10; i++) R.rock(i % 2 ? 2 : 1, X.w(700 + (i % 4) * 75, (i - 4.5) * 55), { x: 0, y: 0 }, 0.3);
        // And the rest of the field round it: rocks off to the sides and behind, drifting, clear of its path.
        [[-650, -420, 1], [-480, 380, 0], [-260, -620, 2], [-120, 520, 1], [60, -380, 2], [220, 640, 2], [380, -560, 1], [520, 420, 2],
         [-820, 80, 2], [-560, -150, 2], [760, -640, 0], [880, 560, 1], [-300, 260, 2], [1100, -380, 2]].forEach(([u, v, sz], i) =>
          R.rock(sz, X.w(u, v), X.vec(((i * 37) % 30) - 15, ((i * 53) % 24) - 12), 0.25 * (i % 2 ? 1 : -1)));
        R.place(p, th, X.vec(V, 0));
        R.snap();
        let t = 0;
        window.__ctl = (dt) => {
          t += dt;
          R.aim(th + Math.sin(t * 1.8) * 0.12);
          R.translate(X.vec(t < 2.2 ? V : 120, Math.sin(t * 1.8) * 40));
          R.hold('Space', t > 0.7 && t < 2.9);
        };
        window.__hull0 = R.g.ship.hull + R.g.ship.shield;
      });
      await pre(0.1);
      await film(3.5);
      console.log('    hit for:', await page.evaluate(() => (window.__hull0 - R.g.ship.hull - R.g.ship.shield).toFixed(0)));
    },
  },
  {
    id: '06b',
    oscillationOk: true, // slight back-and-forth is fine here (HIGHLIGHTS-REEL.md)
    title: 'Dogfight: a miner shot at turns on you, and the two strafe round the rocks firing (Corvette and a Standard)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(3, ['rapid']);
        const p = R.openSpace(7000, 1600);
        // Up and to the right, among a scatter of rocks: another pilot (a Standard) working a rock with its
        // cannon. The Corvette slides in from the left, opens fire; the miner turns on it and holds off, strafing,
        // and the two trade fire round the rocks between them.
        const th = -0.6;
        const X = R.axes(p, th);
        const ore = R.rock(1, X.w(1000, -120), X.vec(-8, 6), 0.3);
        [[420, -260, 0], [620, 260, 1], [780, -520, 2], [880, 330, 0], [1150, 180, 2], [1250, -380, 1], [300, 300, 2], [1450, 0, 1], [560, -40, 2], [150, -420, 1]].forEach(([u, v, sz], i) =>
          R.rock(sz, X.w(u, v), X.vec(((i * 37) % 24) - 12, ((i * 53) % 20) - 10), 0.3 * (i % 2 ? 1 : -1)));
        // And some in the ring the two will circle in, so they strafe round rocks and shots break on them.
        [[520, 330, 1], [470, -150, 2], [1050, 330, 2], [880, -300, 1]].forEach(([u, v, sz], i) => R.rock(sz, X.w(u, v), X.vec(i % 2 ? 8 : -8, 6), 0.4));
        const miner = R.pilot(2, ['pea'], 0.85).mining(X.w(760, 60), th + 0.2, X.w(1000, -120));
        miner.p.rock = ore;
        // Staged: whether it reacts at all, and whether it fights or flees, are rolls in the game; here it always
        // reacts and always fights (holding off, strafing). It still takes its own reflex time to do it.
        R.tuning.pilots.react = 50;
        R.g.pilots.respond = function (p) {
          this.remember(p);
          p.rock = p.reflexRock = null;
          this.startAttack(p);
          p.style = 'tentative';
        };
        R.place(X.w(0, 120), th, X.vec(120, -40));
        R.snap();
        const s = R.g.ship;
        const m = miner.p;
        let t = 0, dir = 1, flip = 3, turned = false;
        window.__fight = { shotAt: null, turnedAt: null, hp0: s.hull + s.shield };
        window.__ctl = (dt) => {
          t += dt;
          R.deflect(dt, [], 1.2, 40); // staging: no rock blindsides the Corvette while it's busy
          if (!m.ship.alive) return R.release();
          if (!turned && m.mode === 'attack') {
            turned = true;
            window.__fight.turnedAt = t;
          }
          if (m.threat === s && window.__fight.shotAt === null) window.__fight.shotAt = t;
          const d = R.d(s.pos, m.ship.pos);
          const dist = Math.hypot(d.x, d.y);
          // Lead the target (rapid cannon shots at 900 wu/s, on top of the ship's own speed).
          const tt = dist / 900;
          const lead = { x: m.ship.pos.x + (m.ship.vel.x - s.vel.x) * tt, y: m.ship.pos.y + (m.ship.vel.y - s.vel.y) * tt };
          const off = R.aim(R.angleTo(lead));
          if (t > flip) {
            dir = -dir;
            flip = t + 2.2 + ((t * 7) % 1);
          }
          // In to about 560 wu, then circling it on the jets, nose on it, changing direction now and then.
          R.translate(t < 1.6 ? X.vec(120, -40) : R.orbitVel(m.ship.pos, 560, 130, dir, m.ship.vel));
          R.hold('Space', t > 1.4 && off < 0.07); // a moment to see it at work on its rock first
        };
      });
      await pre(0.1);
      await film(8);
      console.log('    fight:', await page.evaluate(() => JSON.stringify({ ...window.__fight, mode: R.g.pilots.list[0]?.mode, pilotHp: Math.round(R.g.pilots.list[0].ship.hull + R.g.pilots.list[0].ship.shield), alive: R.g.pilots.list[0].ship.alive, youLost: Math.round(window.__fight.hp0 - R.g.ship.hull - R.g.ship.shield) })));
    },
  },
  {
    id: '06c',
    title: 'Pirates and police: two pirates jump a miner, a police ship joins in, and they fight it out while you look on (Gunship)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(4, ['pea', 'missile']);
        const p = R.openSpace(7000, 2200);
        // Ahead and to the right: a miner (a Standard) working a rock. Two pirates come in from the far side and
        // open fire on it; a police ship, passing nearer to you, joins in on the miner's side. The Gunship stays
        // out of it, drifting round the fight at a distance, nose on it.
        const th = 0.35;
        const X = R.axes(p, th);
        const ore = R.rock(1, X.w(900, 80), X.vec(4, -3), 0.2);
        [[1300, -420, 2], [600, 520, 2], [1500, 380, 1], [420, -480, 2], [1150, 620, 2]].forEach(([u, v, sz], i) =>
          R.rock(sz, X.w(u, v), X.vec(((i * 37) % 20) - 10, ((i * 53) % 16) - 8), 0.3 * (i % 2 ? 1 : -1)));
        const P = R.g.pilots;
        const miner = R.pilot(2, ['pea'], 0.6).mining(X.w(760, 40), th, X.w(900, 80));
        miner.p.rock = ore;
        const st = R.g.nearestStation(X.w(700, 0));
        const pir = [];
        for (const [u, v] of [[1250, -230], [1300, 200]]) {
          const a = R.pilot(1, ['pea'], 0.7); // (Darts: quick, and light enough to go down in the shot)
          a.p.role = 'pirate';
          a.place(X.w(u, v), th + Math.PI, X.vec(-120, 0));
          a.p.station = st;
          a.attacking(miner.p.ship, 'tentative');
          pir.push(a.p);
        }
        P.engage(pir[0].ship, miner.p.ship);
        P.engage(pir[1].ship, miner.p.ship);
        // The police ship: on patrol, passing between you and the fight; it joins (police always do) when it's near.
        const cop = R.pilot(4, ['rapid'], 0.9); // (a Gunship: the police send something heavy)
        cop.p.role = 'police';
        cop.p.home = cop.p.station = st;
        cop.place(X.w(250, 650), th - 0.6, X.vec(120, -130));
        P.setMode(cop.p, 'patrol');
        // Staged: the miner fights back rather than fleeing (a roll in the game).
        R.g.pilots.respond = function (q, by) {
          this.remember(q);
          q.rock = q.reflexRock = null;
          this.engage(by, q.ship);
          q.threat = by;
          q.threatAt = R.g.time;
          this.startAttack(q);
        };
        R.place(X.w(100, 120), th, X.vec(110, 10));
        R.snap();
        const s = R.g.ship;
        const ships = [miner.p, ...pir, cop.p];
        let t = 0, dir = -1;
        window.__battle = { log: [], hits: '' };
        const hit0 = P.hit.bind(P);
        const tally = {};
        P.hit = (from, to) => {
          const nm = (sh) => ['miner', 'pir1', 'pir2', 'cop'][ships.findIndex((q) => q.ship === sh)] ?? (sh === s ? 'you' : '?');
          const k = nm(from) + '>' + nm(to);
          tally[k] = (tally[k] ?? 0) + 1;
          window.__battle.hits = JSON.stringify(tally);
          return hit0(from, to);
        };
        let sec = 0;
        window.__ctl = (dt) => {
          t += dt;
          R.deflect(dt, [], 1.2, 40); // staging: no rock blindsides you while you watch
          // The middle of the fight (those still in it, not running from it).
          let live = ships.filter((q) => q.ship.alive && q.mode !== 'escape' && P.battleOf(q.ship));
          if (!live.length) live = ships.filter((q) => q.ship.alive);
          let cx = 0, cy = 0;
          for (const q of live) {
            const d = R.d(s.pos, q.ship.pos);
            cx += d.x;
            cy += d.y;
          }
          const mid = live.length ? { x: s.pos.x + cx / live.length, y: s.pos.y + cy / live.length } : X.w(900, 0);
          R.aim(R.angleTo(mid));
          // Drifting in, then round the fight at a respectful distance.
          R.translate(t < 1.5 ? X.vec(110, 10) : R.orbitVel(mid, 620, 60, dir));
          sec += dt;
          if (sec >= 1) {
            sec -= 1;
            const nm = (sh) => ['miner', 'pir1', 'pir2', 'cop'][ships.findIndex((q) => q.ship === sh)] ?? (sh === s ? 'you' : '?');
            window.__battle.log.push(ships.map((q, i) => (q.ship.alive ? nm(q.ship) + ':' + q.mode + '[' + (P.battleOf(q.ship)?.sides.get(q.ship) ?? '-') + ']' + (q.threat ? '>' + nm(q.threat) : '') + ' ' + Math.round(q.ship.hull + q.ship.shield) : 'X')).join(' '));
          }
        };
      });
      await pre(0.1);
      await film(12);
      console.log('    battle:\n      ' + (await page.evaluate(() => window.__battle.log.join('\n      '))));
      console.log('    hits: ' + (await page.evaluate(() => window.__battle.hits)));
    },
  },
  {
    id: '07-08',
    title: 'Docking: sliding in sideways on the jets, then the Armoury (buy and fit a missile launcher) and the Job Centre (Hulk)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(5, ['pea']);
        const st = R.stationNamed('HALCYON');
        R.clearRocks(st.pos, st.shieldRadius + 400);
        R.g.station = st;
        st.port = 0;
        // Already pointing in along the port's axis but well off to one side of it: it slides across sideways on its
        // manoeuvring jets (and creeps in on the main engine), braking into line, and the station takes it.
        const out = Math.atan2(st.portDir.y, st.portDir.x);
        const side = { x: -st.portDir.y, y: st.portDir.x };
        const aim = R.off(st.portMouth, out, 150);
        const start = { x: aim.x + side.x * 480 + st.portDir.x * 120, y: aim.y + side.y * 480 + st.portDir.y * 120 };
        // Its nose starts a little off the port's axis and turns in as it closes, manoeuvring into line.
        const turnIn = (dist) => out + Math.PI + 0.55 * Math.min(1, Math.max(0, (dist - 80) / 420));
        R.place(start, turnIn(1e9), { x: -side.x * 100, y: -side.y * 100 });
        R.g.credits = 2400;
        // Traffic: another pilot docked at the next port along, staying put; a third undocking from the port
        // beside it and heading off.
        R.pilot(4, ['pea', 'missile']).dockedAt(st, 1, 60);
        R.pilot(2, ['pea']).dockedAt(st, 2, 0.6);
        R.snap();
        const s = R.g.ship;
        window.__ctl = () => {
          if (R.g.autoDocking || R.g.docked) return R.release();
          const d = R.d(s.pos, aim);
          const dist = Math.hypot(d.x, d.y);
          R.aim(turnIn(dist));
          const want = Math.min(100, dist * 0.5);
          R.translate({ x: (d.x / dist) * want, y: (d.y / dist) * want }, 3);
        };
      });
      await pre(0.1);
      for (let i = 0; i < 100 && !(await page.evaluate(() => R.g.docked)); i++) await film(0.1); // 10. docking
      console.log('    docked:', await page.evaluate(() => R.g.docked));
      await film(0.3);
      // The board: a mix (a heavy package, a capture, a scan, a volatile job, one with a fine), of which this ship can
      // take just one, a couple of rows down. That's the one taken.
      const pick = await ctl(page, () => {
        const ms = R.g.missions;
        const st = R.g.station;
        for (let i = 0; i < 20000; i++) {
          ms.refreshBoard(st);
          const b = ms.board(st);
          const has = (f) => b.some(f);
          const open = b.filter((j) => !ms.blocker(j));
          if (open.length === 1 && b.indexOf(open[0]) >= 2 && has((j) => j.cargo === 'heavy') && has((j) => j.kind === 'capture') && has((j) => j.kind === 'scan') && has((j) => j.traits.some((t) => t.kind === 'volatile')) && has((j) => j.traits.some((t) => t.onExpire === 'fine'))) return b.indexOf(open[0]);
        }
        return -1;
      });
      console.log('    available job at:', pick);
      await page.mouse.move(960, 1060);
      // Played on the keyboard, at a player's pace: a key, a look, the next.
      const sel = () => page.evaluate(() => [...document.querySelectorAll('#dock .sel')].find((e) => !e.closest('.nav'))?.textContent ?? '');
      let beat = 0;
      const key = async (code, wait) => {
        await page.keyboard.press(code);
        beat++;
        await film(wait ?? 0.38 + ((beat * 7) % 5) * 0.05);
      };
      // The Armoury first: a look round, then in.
      await film(1.2);
      await key('Enter', 0.7);
      // Down past the hardpoints to the weapons shelf, and on to the missile launcher.
      for (let i = 0; i < 8 && !(await sel()).includes('MISSILE LAUNCHER'); i++) await key('ArrowDown');
      await film(0.4);
      await key('Enter', 0.8); // bought: now which hardpoint?
      for (let i = 0; i < 4 && !(await sel()).includes('EMPTY'); i++) await key('ArrowDown');
      await film(0.3);
      await key('Enter', 1.2); // fitted
      // Back out to the sections and down to the Job Centre.
      await key('Escape', 0.5);
      for (let i = 0; i < 3; i++) await key('ArrowDown');
      await film(0.3);
      await key('Enter', 0.9);
      // Down the board a couple of rows, reading, to the job this ship can take.
      for (let i = 0; i < pick; i++) await key('ArrowDown', 0.6);
      await film(0.6);
      await key('Enter', 2);
      console.log('    menu:', await page.evaluate(() => JSON.stringify({ fitted: R.g.loadout.fitted.map((id) => id && R.g.loadout.item(id).kind), job: !!R.g.missions.active })));
    },
  },
  {
    id: '09',
    title: 'Heavy haul (Dart)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(1, ['pea']);
        const st = R.stationNamed('KESTREL');
        R.clearRocks(st.pos, st.shieldRadius + 750);
        R.dockAt(st);
        const j = R.findJob(st, (j) => j.cargo === 'heavy' && !j.traits.length);
        R.g.missions.accept(st, j);
        // Traffic: another pilot coming in through the shield, off to the side, for the station's other port.
        const side = { x: -st.portDir.y, y: st.portDir.x };
        const at = { x: st.pos.x + side.x * (st.shieldRadius + 260), y: st.pos.y + side.y * (st.shieldRadius + 260) };
        R.pilot(3, ['rapid']).travelTo(st, at, Math.atan2(-side.y, -side.x), { x: -side.x * 70, y: -side.y * 70 });
        R.snap();
      });
      await pre(0.3);
      await ctl(page, () => {
        R.g.undock();
        let t = 0;
        const out = Math.atan2(R.g.station.portDir.y, R.g.station.portDir.x);
        window.__ctl = (dt) => {
          t += dt;
          if (t < 0.4) return R.hold('KeyS', true);
          R.hold('KeyS', false);
          const off = R.aim(out + 1.7);
          R.hold('KeyW', off < 0.6);
        };
      });
      await film(5.5);
    },
  },
  {
    id: '10',
    title: 'Rescue: the astronaut drifting and turning, beamed in, GRAPPLE ATTACHED: ASTRONAUT, away (Corvette)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(3, ['tractor']);
        R.human(0.8); // a careful approach to the astronaut
        const p = R.openSpace(6000, 900);
        const j = R.findJob(R.g.station, (j) => j.cargo === 'astronaut' && !j.traits.length);
        R.g.missions.accept(R.g.station, j);
        const c = R.g.cargo.forJob(j.id);
        // Up the screen to the astronaut, close by, drifting and turning; braking in, then beamed in, and away with them.
        const th = -1.95;
        const X = R.axes(p, th);
        c.pos = X.w(430, 0);
        c.vel = X.vec(-6, 14);
        c.angVel = 0.7;
        R.place(p, th, X.vec(70, 0));
        // The field round about: rocks off to the sides, ahead and behind, drifting, clear of the line in.
        [[-450, -420, 1], [-300, 460, 2], [-100, -620, 2], [80, 380, 1], [250, -420, 2], [420, 560, 0], [600, -380, 2], [760, 300, 2],
         [900, -620, 1], [-620, 120, 2], [-200, 760, 2], [1050, 80, 2], [300, -800, 1], [-700, -700, 2]].forEach(([u, v, sz], i) =>
          R.rock(sz, X.w(u, v), X.vec(((i * 37) % 30) - 15, ((i * 53) % 24) - 12), 0.25 * (i % 2 ? 1 : -1)));
        // Off to the side, another pilot mining, firing away from the line in.
        R.rock(1, X.w(250, 880), X.vec(-6, 4), 0.3);
        R.pilot(1, ['pea']).mining(X.w(230, 560), th + Math.PI / 2, X.w(250, 880));
        R.g.cargo.settle();
        R.snap();
        let t = 0;
        window.__ctl = (dt) => {
          t += dt;
          const s = R.g.ship;
          const d = R.d(s.pos, c.pos);
          const dist = Math.hypot(d.x, d.y);
          if (j.grappled) {
            R.hold('Space', false);
            R.aim(th - 1.2);
            return R.chase({ x: Math.cos(th - 1.2) * 110, y: Math.sin(th - 1.2) * 110 });
          }
          R.aim(Math.atan2(d.y, d.x));
          const want = Math.max(0, Math.min(70, (dist - 330) * 0.6));
          R.translate({ x: (d.x / dist) * want, y: (d.y / dist) * want });
          R.hold('Space', t > 1.3);
        };
        window.__job = j;
      });
      await film(1.3);
      for (let i = 0; i < 40 && !(await page.evaluate(() => window.__job.grappled)); i++) await film(0.1);
      await film(2.2);
    },
  },
  {
    id: '11',
    title: 'Comet: chasing it down, GRAPPLE ATTACHED: COMET (Dart)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(1, ['tractor']);
        const p = R.openSpace(6000, 1400);
        const j = R.findJob(R.g.station, (j) => j.cargo === 'comet' && !j.traits.length);
        R.g.missions.accept(R.g.station, j);
        const c = R.g.cargo.forJob(j.id);
        // The comet streaks up and to the right, tails behind it; the Dart comes up from behind and below,
        // matches its speed, and the tractor pulls it on. Then away together, the tails streaming.
        const th = -0.5, V = R.tuning.cargo.cometSpeed;
        const X = R.axes(p, th);
        c.pos = X.w(250, -120);
        c.vel = X.vec(V, 0);
        c.angle = th;
        R.place(X.w(-200, 160), th - 0.5, X.vec(V + 120, -40));
        // The field round about, moving along with the shot: rocks off to the sides and behind, clear of the chase.
        [[-500, -480, 1], [-300, 520, 2], [0, -620, 2], [150, 480, 1], [350, -520, 2], [520, 620, 0], [700, -460, 2], [850, 440, 2],
         [1050, -640, 1], [-700, 60, 2], [1250, 500, 2], [1400, -420, 2], [-150, -900, 1], [1000, 820, 2]].forEach(([u, v, sz], i) =>
          R.rock(sz, X.w(u, v), X.vec(60 + ((i * 37) % 40), ((i * 53) % 24) - 12), 0.25 * (i % 2 ? 1 : -1)));
        R.g.cargo.settle();
        R.snap();
        let t = 0;
        window.__ctl = (dt) => {
          t += dt;
          const s = R.g.ship;
          if (j.grappled) {
            R.hold('Space', false);
            R.aim(th - 0.35 + Math.sin(t * 1.8) * 0.2);
            return R.translate(X.vec(V + 60, -30));
          }
          const d = R.d(s.pos, c.pos);
          const dist = Math.hypot(d.x, d.y);
          R.aim(Math.atan2(d.y, d.x));
          const close = Math.max(-20, Math.min(110, (dist - 120) * 0.5));
          R.translate({ x: c.vel.x + (d.x / dist) * close, y: c.vel.y + (d.y / dist) * close });
          R.hold('Space', dist < 600);
        };
        window.__comet = j;
      });
      await film(4.5);
      console.log('    comet:', await page.evaluate(() => (window.__comet.grappled ? 'grappled' : 'missed')));
    },
  },
  {
    id: '12',
    title: 'Handle with care: volatile (Gunship)',
    async run(page, film, pre) {
      // Staged: towing can't strain it past the limit with these numbers (see the script), so it starts strained
      // (it glows, sparks and warns) and a rock knocks it to pieces.
      await ctl(page, () => {
        R.reset(4, ['pea']);
        const p = R.openSpace(6000, 1200);
        // Heading down and to the left, swinging the nose about, the package on the bar behind.
        const th = 2.2, V = 110;
        const X = R.axes(p, th);
        R.place(p, th, X.vec(V, 0));
        const j = R.findJob(R.g.station, (j) => j.cargo === 'heavy' && j.traits.length === 1 && j.traits[0].kind === 'volatile');
        R.g.missions.accept(R.g.station, j);
        const c = R.g.cargo.towed;
        const L = R.g.cargo.barLength(c);
        c.pos = X.w(-L, 0);
        c.vel = X.vec(V, 0);
        c.strain = 0.8;
        R.g.cargo.settle();
        // A big rock on a collision course with the package from the side, arriving about 2 s in.
        const T = 2.1;
        R.rock(0, X.w(-L + V * T, -230 * T), X.vec(0, 230), 0.5);
        R.snap();
        let t = 0;
        window.__ctl = (dt) => {
          t += dt;
          R.aim(th + Math.sin(t * 2.5) * 0.5);
          R.translate(X.vec(V, 0));
        };
        window.__vol = c;
      });
      await pre(0.05);
      await film(4.5);
      console.log('    volatile:', await page.evaluate(() => (R.g.cargo.items.includes(window.__vol) ? 'survived ' + window.__vol.strain.toFixed(2) + ' hp ' + window.__vol.hp.toFixed(0) : 'exploded')));
    },
  },
  {
    id: '13',
    title: 'Ship destroyed: the escape pod, and waking up docked (Standard)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(2, ['pea']);
        const lo = R.g.loadout;
        lo.fit(lo.fitted.length - 1, lo.add('pod').id);
        lo.add('missile'); // something in storage, to see it kept
        const p = R.openSpace(6000, 1200);
        // Down and to the right, shield gone and the hull on its last point, firing ahead: a big rock comes in from
        // the side and hits it. The pod ejects; the screen fades; docked at the nearest station.
        const th = 0.62, V = 200, T = 1.4;
        const X = R.axes(p, th);
        R.place(p, th, X.vec(V, 0));
        const s = R.g.ship;
        s.shield = 0;
        s.hull = 1;
        R.rock(0, X.w(V * T + 40, 260 * T + 60), X.vec(0, -260), 0.5);
        // The field round about: rocks on the far side, behind and well ahead, drifting along, clear of the ship's line.
        [[-500, -460, 1], [-250, -700, 2], [0, -420, 2], [250, -560, 1], [520, -420, 2], [780, -620, 0], [1000, -380, 2], [-650, 380, 2],
         [-380, 600, 1], [1050, 300, 2], [1250, 620, 2], [-850, -150, 2], [1350, -150, 1], [-150, 900, 2]].forEach(([u, v, sz], i) =>
          R.rock(sz, X.w(u, v), X.vec(70 + ((i * 37) % 50), ((i * 53) % 24) - 12), 0.25 * (i % 2 ? 1 : -1)));
        R.snap();
        let t = 0, next = 0.2;
        window.__ctl = (dt) => {
          t += dt;
          if (!R.g.ship.alive || R.g.docked) return R.release();
          R.aim(th + Math.sin(t * 2.6) * 0.25);
          R.translate(X.vec(V, 0));
          if (t > next) {
            R.tap('Space');
            next = t + 0.3;
          }
        };
      });
      // Cut once the screen has faded to black, before the station comes up.
      await film(2);
      for (let i = 0; i < 80 && (await page.evaluate(() => R.g.fade < 0.97 && !R.g.docked)); i++) await film(0.1);
      console.log('    pod:', await page.evaluate(() => (R.g.docked ? 'docked at ' + R.g.station.name : R.g.escape ? 'still escaping' : R.g.gameOver ? 'GAME OVER' : 'ship alive')));
    },
  },
  {
    id: '14',
    oscillationOk: true, // slight back-and-forth is fine here (HIGHLIGHTS-REEL.md)
    title: 'Space rift: scanning from above and right, RIFT JUMP (Corvette)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(3, ['scanner']);
        const j = R.findJob(R.g.station, (j) => j.kind === 'scan' && j.scan === 'rift' && !j.traits.length);
        R.g.missions.accept(R.g.station, j);
        const a = R.g.anomalies.forJob(j.id);
        R.clearRocks(a.pos, 1100);
        // Above and to the right of the rift, scanner on it, working back and forth across that corner.
        const home = -Math.PI / 4;
        R.place(R.off(a.pos, home - 0.45, 480), home - 0.45 + Math.PI, { x: 0, y: 0 });
        const s = R.g.ship;
        const t0 = home - 0.45 + Math.PI / 2;
        s.vel = { x: Math.cos(t0) * 110, y: Math.sin(t0) * 110 };
        Object.assign(R.tuning.anomalies, { boltHitChance: 0, boltEvery: 0.9 });
        a.boltIn = 0.4;
        R.snap();
        let t = 0, dir = 1;
        window.__ctl = (dt) => {
          t += dt;
          const d = R.d(a.pos, s.pos);
          const ang = Math.atan2(d.y, d.x);
          if (ang > home + 0.45) dir = -1;
          if (ang < home - 0.45) dir = 1;
          R.aim(R.angleTo(a.pos));
          R.translate(R.orbitVel(a.pos, 480, 110, dir));
          R.hold('Space', t > 0.2);
          R.tuning.anomalies.boltHitChance = t > 1.8 && t < 2.8 ? 1 : 0;
        };
      });
      await pre(0.1);
      await film(4.5);
    },
  },
  {
    id: '15',
    oscillationOk: true, // slight back-and-forth is fine here (HIGHLIGHTS-REEL.md)
    title: 'The black hole: rocks orbiting and falling in, 2 s of scanning, it collapses, then the title (Standard)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(2, ['scanner']);
        // A timed scan: the clock runs out as the countdown reaches 2.
        const j = R.findJob(R.g.station, (j) => j.kind === 'scan' && j.scan === 'blackhole' && j.traits.length === 1 && j.traits[0].kind === 'timed' && j.traits[0].onExpire === 'fail');
        R.g.missions.accept(R.g.station, j);
        const timer = j.traits[0];
        const a = R.g.anomalies.forJob(j.id);
        window.__job = j;
        window.__goneAt = undefined;
        window.__outHeading = undefined;
        R.clearRocks(a.pos, 2400); // the field's rocks would fall in on it during the shot
        // Rocks in orbit round it: circular speed for its pull, strength * 1200² / d².
        const k = R.tuning.anomalies.blackholePull * 1200 * 1200;
        [[200, 0.3, 2], [260, 2.4, 2], [330, 4.4, 1], [400, 1.2, 2], [440, 3.4, 2], [300, 5.6, 2]].forEach(([r, ang, sz]) => {
          const v = Math.sqrt(k / r);
          R.rock(sz, R.off(a.pos, ang, r), { x: -Math.sin(ang) * v, y: Math.cos(ang) * v }, 0.6);
        });
        // Some orbiting too slowly to stay up: they swing round and spiral in.
        [[380, 3.9, 0.5, 2], [470, 2.0, 0.45, 2], [560, 5.0, 0.5, 1]].forEach(([r, ang, f, sz]) => {
          const v = Math.sqrt(k / r) * f;
          R.rock(sz, R.off(a.pos, ang, r), { x: -Math.sin(ang) * v, y: Math.cos(ang) * v }, 0.6);
        });
        // And some falling in from the far side, at different times, each going in with a pulse of energy.
        [[3.0, 520, 40, 20, 2], [3.5, 700, 55, 35, 2], [2.5, 900, 80, -30, 1], [4.4, 1050, 90, 35, 2]].forEach(([ang, r, vin, vt, sz]) => {
          const u = { x: Math.cos(ang), y: Math.sin(ang) };
          R.rock(sz, R.off(a.pos, ang, r), { x: -u.x * vin - u.y * vt, y: -u.y * vin + u.x * vt }, 0.8);
        });
        const fl = (window.__flashes = []);
        const sw = R.g.anomalies.swallowed.bind(R.g.anomalies);
        R.g.anomalies.swallowed = (an, size) => (fl.push(+R.g.time.toFixed(1)), sw(an, size));
        window.__t0 = R.g.time;
        // The ship comes in from down and to the right, sliding round it on the jets as it scans.
        const from = 0.6;
        R.place(R.off(a.pos, from, 760), from + Math.PI, { x: -Math.cos(from) * 11, y: -Math.sin(from) * 11 });
        R.snap();
        let t = 0;
        const s = R.g.ship;
        const log = (window.__bh = []);
        window.__ctl = (dt) => {
          t += dt;
          const d = R.d(s.pos, a.pos);
          const dist = Math.hypot(d.x, d.y);
          const u = { x: d.x / dist, y: d.y / dist };
          const vin = s.vel.x * u.x + s.vel.y * u.y;
          const vt = -s.vel.x * u.y + s.vel.y * u.x;
          // Two seconds into the scan (the countdown calling 3), its time runs out.
          if (R.g.weapons.scanCalled === 3 && !timer.expired) {
            j.acceptedAt = R.g.missions.clock - timer.limit - 0.01;
            window.__collapse = +(R.g.time - window.__t0).toFixed(1);
          }
          if (timer.expired) {
            // Collapsed: the scan's gone. Hands off for a moment, drifting where the collapse left it; then it
            // turns away from where the black hole was and flies off.
            if (window.__goneAt === undefined) window.__goneAt = t;
            R.hold(['Space', 'KeyS', 'KeyE', 'KeyQ'], false);
            if (t - window.__goneAt < 0.4) R.hold(['KeyW', 'KeyA', 'KeyD'], false);
            else {
              // The clearest way out, roughly away from it; up to a brisk 350 wu/s (staging: rocks eased off its course).
              if (window.__outHeading === undefined) window.__outHeading = R.clearHeading(Math.atan2(-d.y, -d.x) + 0.4, 0.8);
              R.deflect(dt);
              const off = R.aim(window.__outHeading);
              R.hold('KeyW', off < 0.5 && Math.hypot(s.vel.x, s.vel.y) < 350);
            }
          } else if (!j.scanned) {
            R.aim(Math.atan2(d.y, d.x));
            R.hold('Space', t > 2.2);
            // Feather reverse: creep in towards the core while the scan runs, then hold; drift sideways on the jets,
            // all under the scanner's 20 wu/s.
            const want = dist > 620 ? 11 : 0;
            R.hold('KeyS', vin > want);
            R.hold('KeyE', vt < 6);
            R.hold('KeyQ', vt > 10);
          } else {
            // Scanned: turn and burn away from the edge.
            R.hold(['Space', 'KeyE', 'KeyQ', 'KeyS'], false);
            const off = R.aim(Math.atan2(-d.y, -d.x) + 0.4);
            R.hold('KeyW', off < 0.6);
          }
          if (Math.round(t * 120) % 30 === 0) log.push([+t.toFixed(1), Math.round(dist), Math.round(vin)]);
        };
      });
      await pre(0.1);
      // Until the collapse has landed (about 1.4 s after the countdown's 2).
      await film(4);
      for (let i = 0; i < 100 && !(await page.evaluate(() => window.__job.traits[0].expired)); i++) await film(0.1);
      await film(1.6);
      // The game's big text names the event (BLACK HOLE COLLAPSED) and puts JOB FAILED on the HUD (DESIGN §8.3):
      // in the reel, JOB FAILED grows across the screen too, as BLACK HOLE COLLAPSED clears.
      for (let i = 0; i < 30 && (await page.evaluate(() => R.g.lossAlerts.some((a) => a.life / a.maxLife > 0.12))); i++) await film(0.1);
      await ctl(page, () => R.say('JOB FAILED', 'warn', 2.4));
      await film(0.6);
      // The title comes up as JOB FAILED clears: alone, so it's in the middle.
      for (let i = 0; i < 30 && (await page.evaluate(() => R.g.lossAlerts.some((a) => a.life / a.maxLife > 0.12))); i++) await film(0.1);
      await ctl(page, () => {
        R.ui.hideTitle = true; // the title flies past: not also in the HUD's corner
        R.say('DELTA-V', 'info', 3.4);
      });
      await film(4.2);
      console.log('    collapse at:', await page.evaluate(() => window.__collapse));
      console.log('    swallowed at:', await page.evaluate(() => window.__flashes.map((t) => (t - window.__t0).toFixed(1)).join(' ')));
      console.log('    black hole:', await page.evaluate(() => JSON.stringify({ scanned: R.g.missions.active?.scanned, alive: R.g.ship.alive, rocks: R.g.asteroids.length, log: window.__bh.filter((_, i) => i % 4 === 0) })));
    },
  },
];
