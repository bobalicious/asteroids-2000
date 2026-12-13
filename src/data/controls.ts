// The controls, as the menus list them (Settings → Controls). Remapping comes later (docs/DESIGN.md §5.3).

export interface Control {
  keys: string;
  what: string;
}

export const CONTROLS: Control[] = [
  { keys: 'W / S', what: 'THRUST / REVERSE' },
  { keys: 'A / D', what: 'ROTATE' },
  { keys: 'Q / E', what: 'STRAFE' },
  { keys: 'SPACE', what: 'FIRE' },
  { keys: 'TAB', what: 'NEXT WEAPON' },
  { keys: 'L-SHIFT', what: 'NEXT TARGET (HOMING)' },
  { keys: 'R', what: 'RELEASE GRAPPLE' },
  { keys: 'M', what: 'MUTE' },
  { keys: 'ESC / P', what: 'PAUSE' },
];

/** Dev builds only. */
export const DEV_CONTROLS: Control[] = [
  { keys: '`', what: 'DEV PANEL: TUNING' },
  { keys: 'J', what: 'BUILD A JOB' },
  { keys: 'Z', what: 'ZERO MOTION (PANEL OPEN)' },
  { keys: 'T', what: 'TELEPORT TO STATION (PANEL OPEN)' },
  { keys: 'C', what: '+100 CREDS (PANEL OPEN)' },
  { keys: 'X', what: 'DESTROY A RANDOM ENGINE (PANEL OPEN)' },
  { keys: 'H', what: 'HULK: RAPID, HOMING, SHOCKWAVE, FULL AMMO (PANEL OPEN)' },
];
