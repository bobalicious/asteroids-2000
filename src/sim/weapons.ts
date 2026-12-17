// Firing whatever is fitted to the hardpoints (DESIGN §6): cannon, rapid cannon, missiles,
// homing missiles, the shockwave, and the tractor beam (equipment). TAB cycles the fitted hardpoints;
// LEFT SHIFT switches homing targets.

import { WEAPONS, ammoKind, type WeaponKind } from '../data/weapons';
import { SHIP_SCALE } from '../data/shipDef';
import type { Input } from '../core/input';
import { type V, add, clamp, dot, len, rotate, scale, sub, vec } from '../core/vec';
import type { Asteroid, Fragment, Game } from './game';
import { Ship } from './ship';

/** What a homing missile can lock on to: a rock, or another pilot's ship (DESIGN §7.7). */
export type HomingTarget = Asteroid | Ship;
import type { Cargo } from './cargo';
import type { Anomaly } from './anomalies';
import { SCANS } from '../data/anomalies';
import { tuning } from './tuning';

export interface Missile {
  kind: 'missile' | 'homing';
  pos: V;
  vel: V;
  angle: number;
  angVel: number;
  age: number;
  target: HomingTarget | null;
  /** It lost its first target and went for another (I Used to Be Indecisive). */
  retargeted?: boolean;
  /** Engine firing this step (for the flame). */
  thrusting: boolean;
}

/** The shockwave's front: an arc growing out from where it was fired. */
export interface Wave {
  origin: V;
  angle: number;
  r: number;
  hit: Set<object>;
  /** Phase of its ripple, so pulses in a row don't look identical. */
  phase: number;
}

/** Visual ring for an explosion. */
export interface Blast {
  pos: V;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

const DEG = Math.PI / 180;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Weapons {
  missiles: Missile[] = [];
  waves: Wave[] = [];
  blasts: Blast[] = [];
  /** Homing lock: taken automatically (nearest in the cone), switched with LEFT SHIFT; holds until the target is destroyed or leaves the lock-off cone or range. */
  lock: HomingTarget | null = null;
  /** Per-hardpoint refire timers. */
  cooldown: number[] = [];
  /** Shockwave energy (0..energyMax): drains while held, refills once it's switched off. */
  shockEnergy: number = tuning.weapons.shockwave.energyMax;
  /** Seconds left of the lock-out after the energy runs dry. */
  shockCooldown = 0;
  /** Seconds since the shockwave was last running (refill starts after rechargeDelay). */
  shockIdle = 0;
  /** Time to the next wave while held. */
  private shockPulse = 0;
  /** True while the shockwave is running this step. */
  shockOn = false;
  /** True while the tractor beam is held on (for the beam visual). */
  tractorOn = false;
  /** What the tractor beam has hold of this step, and how hard it's pulling (0..1, fading with distance). */
  tractorTarget: Asteroid | Fragment | Cargo | null = null;
  tractorStrength = 0;
  /** Scanner: held on this step; progress on the job's target (0..1); why it isn't scanning (empty when it is). */
  scanOn = false;
  scanProgress = 0;
  scanWhy = '';
  scanTarget: Anomaly | null = null;
  /** The whole second the countdown last called out. */
  private scanCalled = 0;
  /** Short HUD message after a failed fire: NO AMMO, NO TARGET, RECHARGING... */
  msg = '';
  msgLife = 0;

  constructor(private game: Game) {}

  reset(): void {
    this.missiles = [];
    this.waves = [];
    this.blasts = [];
    this.lock = null;
    this.cooldown = [];
    this.shockEnergy = tuning.weapons.shockwave.energyMax;
    this.shockCooldown = 0;
    this.shockIdle = 0;
    this.shockPulse = 0;
    this.shockOn = false;
    this.tractorOn = false;
    this.tractorTarget = null;
    this.tractorStrength = 0;
    this.scanOn = false;
    this.scanProgress = 0;
    this.scanCalled = 0;
    this.scanWhy = '';
    this.scanTarget = null;
    this.msg = '';
    this.msgLife = 0;
  }

  /** A short HUD message; `denied`: it's a can't-fire (with its sound). */
  private say(text: string, denied = true): void {
    this.msg = text;
    this.msgLife = 1;
    if (denied) this.game.sound('weapon.denied');
  }

  /** The kind on the selected hardpoint (what FIRE uses), if any. */
  selectedKind(): WeaponKind | undefined {
    const hp = this.game.loadout.current();
    return hp === undefined ? undefined : this.game.loadout.kindOn(hp);
  }

  /** World position and direction a hardpoint's item fires from. */
  muzzle(hp: number): { pos: V; dir: V } {
    const ship = this.game.ship;
    const kind = this.game.loadout.kindOn(hp);
    const at = add(ship.hardpoints[hp], vec((kind ? WEAPONS[kind].muzzle : 0) * SHIP_SCALE, 0));
    const pos = add(ship.pos, rotate(at, ship.angle));
    this.game.space.wrap(pos);
    return { pos, dir: rotate(vec(1, 0), ship.angle) };
  }

  // ---------- input (flying only) ----------
  updateControls(input: Input, dt: number): void {
    const game = this.game;
    const lo = game.loadout;
    for (let i = 0; i < this.cooldown.length; i++) this.cooldown[i] = Math.max(0, this.cooldown[i] - dt);
    while (this.cooldown.length < game.ship.hardpoints.length) this.cooldown.push(0);
    if (input.pressed('cycleWeapon')) {
      lo.cycleSelected();
      const k = this.selectedKind();
      this.game.sound('weapon.select');
      if (k) this.say(WEAPONS[k].name, false);
    }
    const kind = this.selectedKind();
    if (kind === 'homing') {
      // Homing selected: always locked on the nearest thing in the cone unless the player has switched.
      const had = this.lock;
      this.checkLock();
      if (!this.lock) this.lock = this.coneTargets()[0] ?? null;
      if (input.pressed('cycleTarget')) this.cycleTarget();
      if (this.lock && this.lock !== had) game.sound('weapon.lock');
    }

    this.tractorOn = false;
    this.tractorTarget = null;
    this.tractorStrength = 0;
    this.scanOn = false;
    this.shockOn = false;
    const hp = lo.current();
    if (!kind || hp === undefined) {
      if (input.pressed('fire')) this.say('NOTHING FITTED');
      return;
    }
    const tap = input.pressed('fire');
    const hold = input.down('fire');
    if (!game.ship.hardpointAlive[hp]) {
      if (tap) this.say('HARDPOINT DESTROYED');
      return;
    }
    // No weapons inside a station's shield (the tractor beam and scanner still work).
    if (WEAPONS[kind].weapon && game.insideShield) {
      if (tap) this.say('WEAPONS OFFLINE INSIDE THE SHIELD');
      return;
    }
    switch (kind) {
      case 'pea':
        if (tap) this.firePea(hp);
        break;
      case 'rapid':
        if (hold) this.fireRapid(hp);
        break;
      case 'missile':
      case 'homing':
        if (tap) this.fireMissile(kind, hp);
        break;
      case 'shockwave':
        if (hold || tap) this.runShockwave(hp, tap, dt);
        break;
      case 'scanner':
        if (hold || tap) this.runScanner(hp, dt);
        break;
      case 'tractor':
        if (hold) this.runTractor(hp, dt);
        break;
    }
  }

  /** Uses one shot of ammo; false (and a message) if there's none. */
  private useAmmo(weapon: WeaponKind): boolean {
    const lo = this.game.loadout;
    const kind = ammoKind(weapon);
    if (lo.ammo[kind] <= 0) {
      this.say('NO AMMO');
      return false;
    }
    lo.ammo[kind]--;
    return true;
  }

  private firePea(hp: number): void {
    const g = tuning.gun;
    const ship = this.game.ship;
    const inFlight = this.game.bullets.filter((b) => b.kind === 'pea' && !b.owner).length;
    if (inFlight >= g.maxBullets || !this.useAmmo('pea')) return;
    const { pos, dir } = this.muzzle(hp);
    const vel = add(scale(dir, g.bulletSpeed), g.inheritShipVelocity ? ship.vel : vec());
    this.game.bullets.push({ pos, vel, life: g.bulletLife, damage: g.damage, kind: 'pea' });
    this.game.sound('weapon.cannon', pos);
    this.game.missions.playerFired();
  }

  private fireRapid(hp: number): void {
    const r = tuning.weapons.rapid;
    const ship = this.game.ship;
    if (this.cooldown[hp] > 0 || !this.useAmmo('rapid')) return;
    this.cooldown[hp] = 1 / r.rate;
    const { pos, dir } = this.muzzle(hp);
    const d = rotate(dir, rand(-r.spreadDeg, r.spreadDeg) * DEG);
    const vel = add(scale(d, r.bulletSpeed), tuning.gun.inheritShipVelocity ? ship.vel : vec());
    this.game.bullets.push({ pos, vel, life: r.bulletLife, damage: r.damage, kind: 'rapid' });
    this.game.sound('weapon.rapid', pos);
    this.game.missions.playerFired();
  }

  private fireMissile(kind: 'missile' | 'homing', hp: number): void {
    const t = tuning.weapons[kind];
    const ship = this.game.ship;
    if (this.cooldown[hp] > 0) return;
    const target = kind === 'homing' ? this.homingTarget() : null;
    if (kind === 'homing' && !target) {
      this.say('NO TARGET');
      return;
    }
    if (!this.useAmmo(kind)) return;
    this.cooldown[hp] = t.cooldown;
    const { pos, dir } = this.muzzle(hp);
    this.missiles.push({
      kind,
      pos,
      vel: add(ship.vel, scale(dir, t.launchSpeed)),
      angle: ship.angle,
      angVel: 0,
      age: 0,
      target,
      thrusting: false,
    });
    // Recoil: the launch kicks the ship back (an impulse, so light hulls feel it more).
    ship.vel = sub(ship.vel, scale(dir, t.recoil / ship.mass));
    this.game.burst(pos, 10, 120, ['#ffffff', '#ffd25a'], 1, false);
    this.game.sound(kind === 'homing' ? 'weapon.homing' : 'weapon.missile', pos);
    this.game.missions.playerFired();
  }

  /** Shockwave, while FIRE is held: a stream of waves, draining energy. Run it dry and it locks out for a cooldown. */
  private runShockwave(hp: number, tap: boolean, dt: number): void {
    const s = tuning.weapons.shockwave;
    if (this.shockCooldown > 0 || this.shockEnergy <= 0) {
      if (tap) this.say('RECHARGING');
      return;
    }
    this.shockOn = true;
    this.shockIdle = 0;
    this.shockEnergy = Math.max(0, this.shockEnergy - s.drainRate * dt);
    if (this.shockEnergy <= 0) {
      this.shockCooldown = s.cooldown;
      this.say('SHOCKWAVE DRAINED', false);
      this.game.sound('weapon.drained');
    }
    this.shockPulse -= dt;
    if (this.shockPulse > 0) return;
    this.shockPulse = 1 / s.pulseRate;
    const { pos, dir } = this.muzzle(hp);
    this.waves.push({ origin: pos, angle: Math.atan2(dir.y, dir.x), r: 0, hit: new Set(), phase: rand(0, Math.PI * 2) });
    this.game.sound('weapon.shockwave', pos);
    this.game.missions.playerFired();
  }

  /**
   * Tractor beam: takes hold of the nearest rock or fragment in the narrow beam. The pull fades with distance.
   * A rock and the ship pull on each other equally, so a light rock comes to you and a heavy one drags you to it.
   * Fragments are too light to tug the ship: they're just reeled in.
   */
  private runTractor(hp: number, dt: number): void {
    const t = tuning.weapons.tractor;
    const game = this.game;
    const ship = game.ship;
    this.tractorOn = true;
    const { pos, dir } = this.muzzle(hp);
    let best: Asteroid | Fragment | Cargo | null = null;
    let bestGap = Infinity;
    const free = game.cargo.items.filter((c) => c !== game.cargo.towed);
    for (const b of [...free, ...game.fragments, ...game.asteroids]) {
      const d = game.space.delta(pos, b.pos);
      const dist = len(d);
      const gap = Math.max(0, dist - b.radius);
      if (gap > t.range || gap >= bestGap || dist < 1e-6) continue;
      // In the beam if any of it is: widen the beam by the angle the body takes up.
      const spread = t.beamDeg * DEG + Math.asin(Math.min(1, b.radius / dist));
      if (dot(d, dir) / dist < Math.cos(spread)) continue;
      [best, bestGap] = [b, gap];
    }
    if (!best) return;
    const target = best;
    const k = clamp(1 - bestGap / t.range, 0, 1);
    this.tractorTarget = target;
    this.tractorStrength = k;
    const d = game.space.delta(ship.pos, target.pos);
    const dist = len(d);
    if (dist < 1e-6) return;
    const toShip = scale(d, -1 / dist);
    // Job cargo: reeled in close enough, it locks on to the grapple.
    if ('jobId' in target && !game.cargo.towed && dist <= game.cargo.barLength(target) + tuning.cargo.grabSlack) {
      game.cargo.attach(target);
      return;
    }
    if ('jobId' in target) game.achievements.cargoFlung(target);
    game.blameOn(target);
    if ('hp' in target) {
      const force = t.force * k;
      target.vel = add(target.vel, scale(toShip, (force / target.mass) * dt));
      ship.vel = sub(ship.vel, scale(toShip, (force / ship.mass) * dt));
    } else {
      const rel = sub(target.vel, ship.vel);
      const sideways = sub(rel, scale(toShip, dot(rel, toShip)));
      target.vel = add(target.vel, scale(toShip, t.pull * k * dt));
      target.vel = sub(target.vel, scale(sideways, Math.min(1, dt * 6 * k)));
    }
  }

  /**
   * Scanner: on the held job's target, if it's in range and dead ahead (within the cone), however the ship
   * is moving. Progress builds while that holds; interrupted, it falls back (see update).
   */
  private runScanner(hp: number, dt: number): void {
    const game = this.game;
    const t = tuning.weapons.scanner;
    this.scanOn = true;
    const job = game.missions.active;
    const a = job?.kind === 'scan' && !job.scanned ? game.anomalies.forJob(job.id) : undefined;
    this.scanTarget = a ?? null;
    if (!job || !a) {
      this.scanWhy = 'NOTHING TO SCAN';
      return;
    }
    const { pos, dir } = this.muzzle(hp);
    const d = game.space.delta(pos, a.pos);
    const dist = len(d);
    if (dist - a.radius > t.range) this.scanWhy = 'OUT OF RANGE';
    else if (dist > 1e-6 && dot(d, dir) / dist < Math.cos(t.coneDeg * DEG)) this.scanWhy = 'POINT AT IT';
    else this.scanWhy = '';
    const time = SCANS[a.kind].scanTime;
    if (this.scanWhy) {
      this.scanProgress = Math.max(0, this.scanProgress - (t.fallBack * dt) / time);
      this.scanCalled = 0; // picks the count up again from where it is when scanning resumes
      return;
    }
    this.scanProgress += dt / time;
    // Count the seconds down out loud: 5, 4, 3, 2, 1 grow out from the ship.
    const left = Math.ceil((1 - this.scanProgress) * time - 1e-6);
    if (left > 0 && left !== this.scanCalled) {
      this.scanCalled = left;
      game.announce(String(left), 'info', 0.9);
      game.sound('weapon.scanCount', undefined, left);
    }
    if (this.scanProgress >= 1) {
      this.scanProgress = 0;
      this.scanCalled = 0;
      game.missions.onScanned(job);
    }
  }

  // ---------- homing targets ----------
  /** Rocks inside the targeting cone and range, nearest first. */
  coneTargets(): HomingTarget[] {
    const game = this.game;
    const ship = game.ship;
    const t = tuning.weapons.homing;
    const nose = rotate(vec(1, 0), ship.angle);
    const cos = Math.cos((t.coneDeg / 2) * DEG);
    return [...game.asteroids, ...game.pilots.flyingShips()]
      .map((a) => ({ a, d: game.space.delta(ship.pos, a.pos) }))
      .filter(({ d }) => {
        const dist = len(d);
        return dist > 1e-6 && dist <= t.range && dot(d, nose) / dist >= cos;
      })
      .sort((p, q) => len(p.d) - len(q.d))
      .map(({ a }) => a);
  }

  /**
   * Next target. Enemy ships first: with any in the cone, it goes to the nearest of them (whatever's locked now),
   * then round the rest of them; rocks and other ships only once there's no enemy in the cone.
   */
  private cycleTarget(): void {
    const all = this.coneTargets();
    const enemies = all.filter((a) => a instanceof Ship && this.game.pilots.enemyOfYou(a));
    const list = enemies.length ? enemies : all;
    if (list.length === 0) return; // the current lock (if any) holds
    const i = this.lock ? list.indexOf(this.lock) : -1;
    this.lock = list[(i + 1) % list.length];
  }

  /** The locked target, if it still exists. */
  homingTarget(): HomingTarget | null {
    if (this.lock && !this.exists(this.lock)) this.lock = null;
    return this.lock;
  }

  /** Is a homing target still there (a rock not destroyed; a ship still out flying)? */
  exists(x: HomingTarget): boolean {
    return x instanceof Ship ? x.alive && this.game.pilots.flyingShips().includes(x) : this.game.asteroids.includes(x);
  }

  /** Is `a` inside the cone (total degrees) ahead of `from`, pointing `angle`, and within `range`? */
  private inCone(from: V, angle: number, a: HomingTarget, coneDeg: number, range: number): boolean {
    const d = this.game.space.delta(from, a.pos);
    const dist = len(d);
    return dist > 1e-6 && dist <= range && dot(d, rotate(vec(1, 0), angle)) / dist >= Math.cos((coneDeg / 2) * DEG);
  }

  /** The lock holds outside the targeting cone, but drops once the target leaves the wider lock-off cone or range. */
  private checkLock(): void {
    const t = tuning.weapons.homing;
    const ship = this.game.ship;
    if (this.lock && !this.inCone(ship.pos, ship.angle, this.lock, t.lockOffDeg, t.lockOffRange)) this.lock = null;
  }

  /**
   * A homing missile whose target is gone takes the nearest enemy ship ahead of it (in the lock-off cone and
   * range), or if there's none, the nearest rock.
   */
  private retarget(m: Missile): HomingTarget | null {
    const t = tuning.weapons.homing;
    let best: HomingTarget | null = null;
    let bestD = Infinity;
    const g = this.game;
    for (const s of g.pilots.flyingShips()) {
      if (!g.pilots.enemyOfYou(s) || !this.inCone(m.pos, m.angle, s, t.lockOffDeg, t.lockOffRange)) continue;
      const d = len(g.space.delta(m.pos, s.pos));
      if (d < bestD) [best, bestD] = [s, d];
    }
    if (best) return best;
    for (const a of this.game.asteroids) {
      if (!this.inCone(m.pos, m.angle, a, t.lockOffDeg, t.lockOffRange)) continue;
      const d = len(this.game.space.delta(m.pos, a.pos));
      if (d < bestD) [best, bestD] = [a, d];
    }
    return best;
  }

  // ---------- simulation (always runs) ----------
  update(dt: number): void {
    // The scan target is gone (the event ended, or the job did): nothing to come back to.
    if (this.scanTarget && !this.game.anomalies.items.includes(this.scanTarget)) {
      this.scanTarget = null;
      this.scanProgress = 0;
    }
    // Scanner let go: the scan falls back.
    if (!this.scanOn) {
      this.scanCalled = 0;
      this.scanProgress = Math.max(0, this.scanProgress - (tuning.weapons.scanner.fallBack * dt) / 5);
      if (this.scanProgress === 0) this.scanTarget = null;
    }
    // Shockwave energy: after a lock-out, or once it's been off a moment, it fills back up.
    const s = tuning.weapons.shockwave;
    this.shockCooldown = Math.max(0, this.shockCooldown - dt);
    if (!this.shockOn) {
      this.shockPulse = 0; // the first wave goes out the moment FIRE is pressed
      this.shockIdle += dt;
      if (this.shockCooldown <= 0 && this.shockIdle >= s.rechargeDelay)
        this.shockEnergy = Math.min(s.energyMax, this.shockEnergy + s.rechargeRate * dt);
    }
    this.shockOn = false; // set again by updateControls each step it's held
    this.msgLife = Math.max(0, this.msgLife - dt * 0.8);
    if (this.lock && !this.exists(this.lock)) this.lock = null;
    this.updateMissiles(dt);
    this.updateWaves(dt);
    for (const b of this.blasts) b.life -= dt;
    this.blasts = this.blasts.filter((b) => b.life > 0);
  }

  private updateMissiles(dt: number): void {
    const game = this.game;
    const ms = this.missiles;
    for (let i = ms.length - 1; i >= 0; i--) {
      const m = ms[i];
      const t = tuning.weapons[m.kind];
      m.age += dt;
      const nose = rotate(vec(1, 0), m.angle);
      if (m.kind === 'homing') {
        const h = tuning.weapons.homing;
        // Its target destroyed, it goes for the next thing ahead of it (while it still has guidance).
        if (m.target && !this.exists(m.target)) {
          m.target = m.age < h.lockTime ? this.retarget(m) : null;
          if (m.target) m.retargeted = true;
        }
        const guiding = m.target && m.age < h.lockTime;
        if (guiding && m.target) {
          // Steer like a ship: turn the nose to where it needs to accelerate, and burn when it's pointing there.
          const r = game.space.delta(m.pos, m.target.pos);
          const rl = Math.max(1e-6, len(r));
          const rh = scale(r, 1 / rl);
          const vrel = sub(m.target.vel, m.vel);
          const vperp = sub(vrel, scale(rh, dot(vrel, rh)));
          const want = add(scale(rh, h.accel), scale(vperp, 4));
          const err = wrapAngle(Math.atan2(want.y, want.x) - m.angle);
          const wantW = clamp(err * 10, -h.maxTurn * DEG, h.maxTurn * DEG);
          m.angVel += clamp(wantW - m.angVel, -h.turnAccel * DEG * dt, h.turnAccel * DEG * dt);
          m.thrusting = Math.abs(err) < 35 * DEG;
        } else m.thrusting = false;
      } else {
        m.thrusting = m.age < tuning.weapons.missile.burnTime;
      }
      if (m.thrusting) m.vel = add(m.vel, scale(nose, t.accel * dt));
      m.angle += m.angVel * dt;
      const before = vec(m.pos.x, m.pos.y);
      m.pos = add(m.pos, scale(m.vel, dt));
      game.space.wrap(m.pos);
      // Exhaust.
      if (m.thrusting && Math.random() < 50 * dt) {
        const life = rand(0.2, 0.45);
        game.particles.push({
          pos: sub(m.pos, scale(nose, 6)),
          vel: add(m.vel, scale(rotate(nose, rand(-0.3, 0.3)), -rand(120, 240))),
          life,
          maxLife: life,
          color: m.kind === 'homing' ? '#ff6ad5' : '#ff9a2e',
          streak: 0,
          size: 1,
          burn: false,
        });
      }
      if (m.age >= t.life) {
        // Out of time: fizzles out harmlessly.
        game.burst(m.pos, 8, 80, ['#8a8a8a', '#ffd25a'], 1, false);
        game.sound('weapon.missileOut', m.pos);
        ms.splice(i, 1);
        continue;
      }
      // What it hit, if anything: the station's shield or structure, a rock, a fragment, or your ship.
      const stop = game.projectileBlocked(before, m.pos, t.directDamage * 0.3);
      let hit = stop !== null;
      if (!hit) {
        for (const a of game.asteroids) {
          if (!game.pointInBody(a, m.pos, 4)) continue;
          game.hitAsteroid(a, t.directDamage, m.vel, m.pos);
          hit = true;
          break;
        }
      }
      if (!hit) {
        for (const f of game.fragments) {
          if (len(game.space.delta(f.pos, m.pos)) > f.radius + 4) continue;
          game.breakFragment(f);
          hit = true;
          break;
        }
      }
      if (!hit && game.pilots.flyingShips().some((s) => game.pointInBody(s, m.pos, 4))) hit = true;
      if (!hit && m.age > 0.5 && game.ship.alive && !game.docked && game.pointInBody(game.ship, m.pos, 4)) hit = true;
      if (hit) {
        ms.splice(i, 1);
        const shipWasAlive = game.ship.alive;
        this.explode(stop ?? m.pos, t.blastRadius, t.blastDamage, t.blastImpulse, m.kind === 'homing' ? '#ff6ad5' : '#ffb020', tuning.pilots.weaponShips, t.shipDamage);
        if (shipWasAlive && !game.ship.alive) game.achievements.unlock('blueOnBlue');
        if (m.retargeted && m.target && !this.exists(m.target)) game.achievements.unlock('indecisive');
      }
    }
  }

  /** An explosion: damages and shoves rocks, shoves fragments, and jolts (and so damages) your ship. */
  /**
   * `vsShips`: × the damage to ships (a weapon's blast: weaponShips; anything else's: 1). `shipDamage`: a ship
   * takes this at the centre (missiles); without it, the push as a thing of the reference mass would feel it. Never by
   * the mass of what's hit (that only sets how far it's pushed).
   */
  explode(at: V, radius: number, damage: number, impulse: number, color: string, vsShips = 1, shipDamage?: number): void {
    const game = this.game;
    this.blasts.push({ pos: vec(at.x, at.y), radius, life: 0.5, maxLife: 0.5, color });
    game.sound('boom.missile', at, radius / 170); // (as loud as the missile's blast was, at its old size)
    game.burst(at, 50, radius * 2.5, ['#ffffff', '#fff4b0', color], 1.5, false);
    game.burst(at, 30, radius * 1.8, ['#ff9a2e'], 2, true);
    game.shake = Math.min(1.5, game.shake + radius / 400);
    const reach = (b: { pos: V; radius: number }) => {
      if (!game.sameSideOfShield(at, b.pos)) return null;
      const d = game.space.delta(at, b.pos);
      const dist = len(d);
      const f = 1 - Math.max(0, dist - b.radius * 0.5) / radius;
      if (f <= 0) return null;
      return { dir: dist > 1e-6 ? scale(d, 1 / dist) : rotate(vec(1, 0), rand(0, Math.PI * 2)), f };
    };
    for (const a of [...game.asteroids]) {
      const r = reach(a);
      if (!r) continue;
      a.vel = add(a.vel, scale(r.dir, (impulse * r.f) / a.mass));
      game.hitAsteroid(a, damage * r.f, scale(r.dir, 300), a.pos);
    }
    for (const f of game.fragments) {
      const r = reach(f);
      if (!r) continue;
      f.vel = add(f.vel, scale(r.dir, (impulse * r.f) / f.mass));
      game.blameOn(f);
    }
    // Other pilots' ships: jolted and damaged as yours is (your missiles and your cargo's blasts are yours).
    for (const s of game.pilots.flyingShips()) {
      const r = reach(s);
      if (!r) continue;
      const jolt = (impulse * r.f) / s.mass;
      s.vel = add(s.vel, scale(r.dir, jolt));
      const hurt = shipDamage !== undefined ? shipDamage * r.f : ((impulse * r.f) / tuning.shield.refMass) * tuning.shield.damageScale;
      game.pilots.damage(game.pilots.pilotOf(s)!, hurt * vsShips, rotate(scale(r.dir, -s.radius), -s.angle), true, game.ship);
    }
    for (const c of [...game.cargo.items]) {
      const r = reach(c);
      if (!r) continue;
      const jolt = (impulse * r.f) / c.mass;
      c.vel = add(c.vel, scale(r.dir, jolt));
      game.blameOn(c);
      game.cargo.hit(c, (impulse * r.f) / tuning.shield.refMass);
    }
    const ship = game.ship;
    if (ship.alive && !game.docked) {
      const r = reach(ship);
      if (r) {
        const jolt = (impulse * r.f) / ship.mass;
        ship.vel = add(ship.vel, scale(r.dir, jolt));
        const hurt = shipDamage !== undefined ? shipDamage * r.f : ((impulse * r.f) / tuning.shield.refMass) * tuning.shield.damageScale;
        game.damageShip(hurt * vsShips, rotate(scale(r.dir, -ship.radius), -ship.angle), true);
      }
    }
  }

  private updateWaves(dt: number): void {
    const game = this.game;
    const s = tuning.weapons.shockwave;
    const cos = Math.cos((s.coneDeg / 2) * DEG);
    for (const w of this.waves) {
      w.r += s.speed * dt;
      const dir = rotate(vec(1, 0), w.angle);
      const touch = (b: { pos: V; radius: number; vel: V; mass: number }) => {
        if (w.hit.has(b) || !game.sameSideOfShield(w.origin, b.pos)) return 0;
        const d = game.space.delta(w.origin, b.pos);
        const dist = len(d);
        if (dist > 1e-6 && dot(d, dir) / dist < cos) return 0;
        const front = Math.max(0, dist - b.radius * 0.6);
        if (front > w.r || front > s.range) return 0;
        w.hit.add(b);
        const f = 1 - front / s.range;
        const push = dist > 1e-6 ? scale(d, 1 / dist) : dir;
        b.vel = add(b.vel, scale(push, (s.impulse * f) / b.mass));
        return f;
      };
      for (const a of [...game.asteroids]) {
        const f = touch(a);
        // The sparks come from a random point on the side facing the wave, so they move about over that face.
        if (f > 0) {
          const back = game.space.delta(a.pos, w.origin);
          const face = len(back) > 1e-6 ? scale(back, 1 / len(back)) : scale(dir, -1);
          const at = add(a.pos, scale(rotate(face, rand(-1.2, 1.2)), a.radius * rand(0.7, 1)));
          game.hitAsteroid(a, s.damage * f, scale(dir, 300), at);
        }
      }
      for (const fr of game.fragments) if (touch(fr) > 0) game.blameOn(fr);
      // Other pilots' ships: shoved, and jolted by it as by anything else.
      for (const sh of game.pilots.flyingShips()) {
        const f = touch(sh);
        if (f > 0) game.pilots.damage(game.pilots.pilotOf(sh)!, ((s.impulse * f) / tuning.shield.refMass) * tuning.shield.damageScale * tuning.pilots.weaponShips, vec(sh.radius, 0), true, game.ship);
      }
    }
    this.waves = this.waves.filter((w) => w.r < s.range);
  }
}
