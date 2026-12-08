// The flight model (DESIGN §5.1): Newtonian, no drag, four control axes.

import type { Input } from '../core/input';
import { add, clamp, dot, len, rotate, scale, sub, vec } from '../core/vec';
import type { Cmd, Ship } from './ship';
import { tuning } from './tuning';

const DEG = Math.PI / 180;

/** Reads input and applies thrust to the ship's velocities. */
export function updateFlight(ship: Ship, input: Input, dt: number): void {
  ship.syncTuning();
  const cmd: Cmd = {
    fwd: input.down('thrust') ? 1 : 0,
    rev: input.down('reverse') ? 1 : 0,
    strafe: (input.down('strafeR') ? 1 : 0) - (input.down('strafeL') ? 1 : 0),
    rot: (input.down('rotR') ? 1 : 0) - (input.down('rotL') ? 1 : 0),
  };
  applyThrust(ship, cmd, dt);
  updateNozzles(ship, cmd, dt);
}

/** Flies the ship by a command (another pilot's controls). */
export function flyCmd(ship: Ship, cmd: Cmd, dt: number): void {
  ship.syncTuning();
  applyThrust(ship, cmd, dt);
  updateNozzles(ship, cmd, dt);
}

function applyThrust(ship: Ship, cmd: Cmd, dt: number): void {
  ship.cmd = cmd;
  const t = ship.handling;
  // Destroyed engines take their share of a channel's thrust with them.
  const fl = cmd.fwd * t.thrustForward * ship.channelPower('fwd') - cmd.rev * t.thrustReverse * ship.channelPower('rev');
  const fs = cmd.strafe * t.thrustStrafe * ship.channelPower(cmd.strafe > 0 ? 'strafeR' : 'strafeL');
  let a = scale(rotate(vec(fl, fs), ship.angle), 1 / ship.mass);

  // Soft speed cap: thrust along the direction of travel fades out near the cap.
  const cap = tuning.physics.speedCap;
  const sp = len(ship.vel);
  if (sp > cap * 0.85) {
    const u = scale(ship.vel, 1 / sp);
    const along = dot(a, u);
    if (along > 0) {
      const f = clamp((cap - sp) / (cap * 0.15), 0, 1);
      a = sub(a, scale(u, along * (1 - f)));
    }
  }
  ship.vel = add(ship.vel, scale(a, dt));

  let alpha = (cmd.rot * t.turnTorque * ship.channelPower(cmd.rot > 0 ? 'rotR' : 'rotL')) / ship.inertia;
  const spinCap = tuning.physics.spinCap * DEG;
  if (Math.abs(ship.angVel) > spinCap * 0.85 && Math.sign(alpha) === Math.sign(ship.angVel)) {
    alpha *= clamp((spinCap - Math.abs(ship.angVel)) / (spinCap * 0.15), 0, 1);
  }
  ship.angVel += alpha * dt;
}

function updateNozzles(ship: Ship, cmd: Cmd, dt: number): void {
  const ch = {
    fwd: cmd.fwd,
    rev: cmd.rev,
    strafeR: Math.max(0, cmd.strafe),
    strafeL: Math.max(0, -cmd.strafe),
    rotR: Math.max(0, cmd.rot),
    rotL: Math.max(0, -cmd.rot),
  };
  const k = Math.min(1, dt * 30);
  ship.nozzles.forEach((n, i) => {
    const target = ship.engineAlive[i] ? Math.min(1, Math.max(...n.channels.map((c) => ch[c]))) : 0;
    ship.nozzleLevels[i] += (target - ship.nozzleLevels[i]) * k;
  });
}
