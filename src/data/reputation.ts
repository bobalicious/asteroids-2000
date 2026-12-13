// The kinds of reputation (DESIGN §8.6). Hidden from the player (shown only with the dev panel open).
// General goes up with everything good you do and down with everything bad; each of the others goes up and
// down only with its own kind of work. Add a new kind here, and give it work in JOB_REP (or its own hooks).

import type { JobKind } from '../sim/missions';

export type RepKind = 'general' | 'courier' | 'researcher' | 'rescuer' | 'hunter';

/** `short`: for the dev HUD line. */
export const REPS: Record<RepKind, { name: string; short: string }> = {
  general: { name: 'GENERAL', short: 'GEN' },
  courier: { name: 'COURIER', short: 'COUR' },
  researcher: { name: 'RESEARCHER', short: 'RSCH' },
  rescuer: { name: 'RESCUER', short: 'RESC' },
  // Pirates (bounty and posse jobs, DESIGN §8.6) and aliens (none yet).
  hunter: { name: 'HUNTER', short: 'HUNT' },
};

export const REP_KINDS = Object.keys(REPS) as RepKind[];

/** The reputation each kind of job counts towards (as well as general). */
export const JOB_REP: Record<JobKind, RepKind> = {
  deliver: 'courier',
  capture: 'rescuer',
  scan: 'researcher',
  bounty: 'hunter',
  posse: 'hunter',
};
