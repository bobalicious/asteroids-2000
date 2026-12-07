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
    title: 'Undock: zoom out from the docked ship, reverse out, title (Standard)',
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
        let t = 0, heading = null, lastLook = 0, nextShot = 0, targets = null;
        const out = Math.atan2(st.portDir.y, st.portDir.x);
        window.__ctl = (dt) => {
          t += dt;
          // Zoom out from the ship into the game's view, and the HUD comes up as it arrives.
          const z = Math.min(1, t / 3.2);
          R.view(260 + (1250 - 260) * (1 - Math.pow(1 - z, 3)));
          if (t > 2.9) R.ui.hideHud = false;
          if (t > 1.0 && R.g.docked) R.g.undock();
          if (t > 1.0 && t < 3.4) R.hold('KeyS', true); // back out of the port
          else if (t >= 3.4) {
            R.hold('KeyS', false);
            // Burn away, looking for the clear way through every second, and settle at a cruise.
            if (heading === null) heading = R.clearHeading(out, 1.9, [out + Math.PI]);
            else if (t - lastLook > 1 && !targets) heading = R.clearHeading(heading, 0.5);
            // Small rocks ahead on its line (off screen as they're placed, drifting in), for the shots to hit: they burst into shrapnel.
            if (!targets) {
              const c = Math.cos(heading), sn = Math.sin(heading), s = R.g.ship;
              targets = [[1350, 12], [1650, -18], [1950, 15], [2250, -10]].map(([d, v]) =>
                R.rock(2, { x: s.pos.x + c * d - sn * v, y: s.pos.y + sn * d + c * v }, { x: -c * 40, y: -sn * 40 }, 0.6));
            }
            if (t - lastLook > 1) lastLook = t;
            const v = { x: Math.cos(heading) * 380, y: Math.sin(heading) * 380 };
            // Once firing, the nose stays on the nearest target still there (the course holds on the thrusters).
            const left = targets.filter((a) => R.g.asteroids.includes(a));
            const near = t > 4.0 && left.sort((a, b) => R.dist(R.g.ship.pos, a.pos) - R.dist(R.g.ship.pos, b.pos))[0];
            if (near) {
              R.aim(R.angleTo(near.pos));
              R.translate(v);
            } else R.chase(v);
            // Once it's moving, it opens fire.
            if (t > 4.2 && t > nextShot) {
              R.tap('Space');
              nextShot = t + 0.28;
            }
          }
        };
      }, SHIELD_HITS.toString());
      await film(5.2);
      await ctl(page, () => R.say('DELTA-V', 'info', 2.6));
      await film(4.8);
      await ctl(page, () => (document.getElementById('dock').style.visibility = ''));
    },
  },
  {
    id: '02',
    title: 'Near miss: threading rocks at speed (Dart)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(1, ['pea']);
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
        Object.assign(R.tuning.fragments, { dropChance: 0.5, weightTritium: 1, weightPlatinum: 0, weightDiamond: 0 });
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
        window.__ctl = (dt) => {
          t += dt;
          const s = R.g.ship;
          const f = t > 1.8 && R.g.fragments.filter((x) => R.dist(x.pos, s.pos) < 900).sort((a, b) => R.dist(a.pos, s.pos) - R.dist(b.pos, s.pos))[0];
          if (f) {
            // Fly through it: aim a little ahead of where it's drifting, closing at a steady speed.
            const lead = { x: f.pos.x + f.vel.x * 0.5, y: f.pos.y + f.vel.y * 0.5 };
            const off = R.aim(R.angleTo(lead));
            const d = R.d(s.pos, f.pos);
            const dd = Math.hypot(d.x, d.y);
            const closing = ((s.vel.x - f.vel.x) * d.x + (s.vel.y - f.vel.y) * d.y) / dd;
            R.hold(['KeyS', 'KeyQ', 'KeyE'], false);
            return R.hold('KeyW', off < 0.3 && closing < 260);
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
    id: '07-08',
    title: 'Docking: sliding in sideways on the jets, then the Job Centre (Hulk)',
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
      // 11. the board: a mix (a heavy package, a capture, a scan, a volatile job, one with a fine), of which this
      // ship can take just one. That's the one picked.
      const pick = await ctl(page, () => {
        const ms = R.g.missions;
        const st = R.g.station;
        for (let i = 0; i < 5000; i++) {
          ms.refreshBoard(st);
          const b = ms.board(st);
          const has = (f) => b.some(f);
          const open = b.filter((j) => !ms.blocker(j));
          if (open.length === 1 && has((j) => j.cargo === 'heavy') && has((j) => j.kind === 'capture') && has((j) => j.kind === 'scan') && has((j) => j.traits.some((t) => t.kind === 'volatile')) && has((j) => j.traits.some((t) => t.onExpire === 'fine'))) return b.indexOf(open[0]);
        }
        return -1;
      });
      console.log('    available job at:', pick);
      await page.click('#dock .nav button:has-text("JOB CENTRE")');
      await page.mouse.move(960, 1060);
      await film(1.6);
      const row = page.locator('#dock .jlist .it').nth(pick);
      const box = await row.boundingBox();
      await page.mouse.move(box.x + 60, box.y + box.height / 2, { steps: 8 });
      await film(0.5);
      await row.click();
      await film(2);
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
      await film(4.5);
    },
  },
  {
    id: '10',
    title: 'Rescue: closing in, GRAPPLE ATTACHED: ASTRONAUT (Corvette)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(3, ['tractor']);
        const p = R.openSpace(6000, 900);
        const j = R.findJob(R.g.station, (j) => j.cargo === 'astronaut' && !j.traits.length);
        R.g.missions.accept(R.g.station, j);
        const c = R.g.cargo.forJob(j.id);
        // Up the screen to the astronaut, braking in, then away with them.
        const th = -1.95;
        c.pos = R.off(p, th, 720);
        c.vel = { x: 10, y: -7 }; // drifting a little (and turning slowly, as it spawned)
        R.place(p, th, { x: 140 * Math.cos(th), y: 140 * Math.sin(th) });
        R.g.cargo.settle();
        R.snap();
        window.__ctl = () => {
          const s = R.g.ship;
          const d = R.d(s.pos, c.pos);
          const dist = Math.hypot(d.x, d.y);
          if (j.grappled) {
            R.aim(th - 1.2);
            return R.chase({ x: Math.cos(th - 1.2) * 110, y: Math.sin(th - 1.2) * 110 });
          }
          R.aim(Math.atan2(d.y, d.x));
          const want = Math.max(25, Math.min(140, (dist - 300) * 0.6));
          R.translate({ x: (d.x / dist) * want, y: (d.y / dist) * want });
          R.hold('Space', dist < 650);
        };
      });
      await film(3.6);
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
    title: 'The black hole: scanning, rocks falling in; at 2 it collapses, then the title (Standard)',
    async run(page, film, pre) {
      await ctl(page, () => {
        R.reset(2, ['scanner']);
        // A timed scan: the clock runs out as the countdown reaches 2.
        const j = R.findJob(R.g.station, (j) => j.kind === 'scan' && j.scan === 'blackhole' && j.traits.length === 1 && j.traits[0].kind === 'timed' && j.traits[0].onExpire === 'fail');
        R.g.missions.accept(R.g.station, j);
        const timer = j.traits[0];
        const a = R.g.anomalies.forJob(j.id);
        window.__job = j;
        R.clearRocks(a.pos, 2400); // the field's rocks would fall in on it during the shot
        // Rocks in orbit round it: circular speed for its pull, strength * 1200² / d².
        const k = R.tuning.anomalies.blackholePull * 1200 * 1200;
        [[200, 0.3, 2], [260, 2.4, 2], [330, 4.4, 1], [400, 1.2, 2], [440, 3.4, 2], [300, 5.6, 2]].forEach(([r, ang, sz]) => {
          const v = Math.sqrt(k / r);
          R.rock(sz, R.off(a.pos, ang, r), { x: -Math.sin(ang) * v, y: Math.cos(ang) * v }, 0.6);
        });
        // And some falling in from the far side, at different times, each going in with a pulse of energy.
        [[3.0, 620, 50, 25, 2], [3.5, 950, 70, 45, 2], [2.5, 1150, 95, -35, 1], [4.4, 1350, 105, 40, 2], [2.0, 1550, 120, 10, 1], [3.9, 1750, 125, -20, 2]].forEach(([ang, r, vin, vt, sz]) => {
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
          if (R.g.weapons.scanCalled === 2 && !timer.expired) j.acceptedAt = R.g.missions.clock - timer.limit - 0.01;
          if (timer.expired) {
            // Collapsed: the scan's gone; hold off on the jets.
            R.hold(['Space', 'KeyS', 'KeyE', 'KeyQ', 'KeyW'], false);
            R.aim(Math.atan2(d.y, d.x));
            R.translate({ x: 0, y: 0 });
          } else if (!j.scanned) {
            R.aim(Math.atan2(d.y, d.x));
            R.hold('Space', t > 2.4);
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
      // The title comes up as BLACK HOLE COLLAPSED clears: alone, so it's in the middle.
      for (let i = 0; i < 30 && (await page.evaluate(() => R.g.lossAlerts.some((a) => a.life / a.maxLife > 0.12))); i++) await film(0.1);
      await ctl(page, () => {
        R.ui.hideTitle = true; // the title flies past: not also in the HUD's corner
        R.say('DELTA-V', 'info', 3.4);
      });
      await film(4.2);
      console.log('    swallowed at:', await page.evaluate(() => window.__flashes.map((t) => (t - window.__t0).toFixed(1)).join(' ')));
      console.log('    black hole:', await page.evaluate(() => JSON.stringify({ scanned: R.g.missions.active?.scanned, alive: R.g.ship.alive, rocks: R.g.asteroids.length, log: window.__bh.filter((_, i) => i % 4 === 0) })));
    },
  },
];
