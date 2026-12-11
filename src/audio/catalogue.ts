// Every sound the game might make (docs/SOUND.md): what it's for, when it plays and how far it carries.
// The sounds themselves are in sounds.json (made and chosen in the sound lab, /sound-lab.html, dev builds).
// An event with no sound chosen is silent. Everything here is PROPOSED until it's decided.

/**
 * How far it carries, in screen heights (the camera's view height) from your ship: beyond that it's silent, and it
 * fades and dulls on the way. 'ui': not in the world (menus, and things that happen to you).
 */
export type Hear = 'ui' | number;

export interface CatalogueEntry {
  id: string;
  group: string;
  name: string;
  /** When it plays. */
  when: string;
  hear: Hear;
  /** Holds while something goes on (an engine, a beam, an alarm), rather than playing once. */
  loop?: boolean;
  /** What `k` (the size) means for it, if anything. */
  k?: string;
  /** Wired into the game: it plays when its sound is chosen. */
  wired?: boolean;
  /** At most this many at once (more steal the oldest). */
  voices?: number;
}

export const GROUPS = ['Your ship', 'Weapons', 'Hits and collisions', 'Explosions', 'Other ships', 'Station', 'Jobs and money', 'Space events', 'Warnings', 'Interface'] as const;

// Ranges, in screen heights.
const CLOSE = 0.8;
const NEAR = 1.4;
const FAR = 2.5;
const VERY_FAR = 4;

export const CATALOGUE: CatalogueEntry[] = [
  // ---------- your ship ----------
  { id: 'ship.thrust', group: 'Your ship', name: 'Main engines', when: 'While the main engines fire; louder with more thrust', hear: 'ui', loop: true, wired: true },
  { id: 'ship.jets', group: 'Your ship', name: 'Manoeuvring jets', when: 'While the side jets fire (turning, strafing)', hear: 'ui', loop: true, wired: true },
  { id: 'ship.partLost', group: 'Your ship', name: 'Engine or hardpoint destroyed', when: 'A part is knocked off (shield out)', hear: 'ui', wired: true },
  { id: 'ship.destroyed', group: 'Your ship', name: 'Your ship destroyed', when: 'Your ship blows up', hear: 'ui', k: 'hull size', wired: true },
  { id: 'ship.pod', group: 'Your ship', name: 'Escape pod launched', when: 'The pod fires clear of the wreck', hear: 'ui', wired: true },
  { id: 'ship.wake', group: 'Your ship', name: 'Waking up docked', when: 'Fading back in at a station after the escape', hear: 'ui', wired: true },
  { id: 'ship.gameOver', group: 'Your ship', name: 'Game over', when: 'Destroyed with no escape pod', hear: 'ui', wired: true },

  // ---------- weapons (yours, and other pilots' where they have them) ----------
  { id: 'weapon.cannon', group: 'Weapons', name: 'Cannon shot', when: 'A cannon fires (yours or another ship\'s)', hear: NEAR, wired: true, voices: 8 },
  { id: 'weapon.rapid', group: 'Weapons', name: 'Rapid cannon shot', when: 'Each rapid-cannon round (they come fast: variation matters)', hear: NEAR, wired: true, voices: 10 },
  { id: 'weapon.missile', group: 'Weapons', name: 'Missile launch', when: 'A missile leaves the launcher', hear: FAR, wired: true },
  { id: 'weapon.homing', group: 'Weapons', name: 'Homing missile launch', when: 'A homing missile leaves the launcher', hear: FAR, wired: true },
  { id: 'weapon.missileOut', group: 'Weapons', name: 'Missile fizzles out', when: 'A missile runs out of fuel without hitting anything', hear: CLOSE, wired: true },
  { id: 'weapon.shockwave', group: 'Weapons', name: 'Shockwave pulse', when: 'Each wave while the shockwave is held', hear: NEAR, wired: true },
  { id: 'weapon.drained', group: 'Weapons', name: 'Shockwave drained', when: 'The shockwave runs dry and locks out', hear: 'ui', wired: true },
  { id: 'weapon.tractor', group: 'Weapons', name: 'Tractor beam', when: 'While the beam is on; changes when it has hold of something', hear: 'ui', loop: true, wired: true },
  { id: 'weapon.scanner', group: 'Weapons', name: 'Scanner', when: 'While the scanner is on', hear: 'ui', loop: true, wired: true },
  { id: 'weapon.scanCount', group: 'Weapons', name: 'Scan countdown', when: 'Each second of the scan countdown (5, 4, 3...)', hear: 'ui', k: 'seconds left', wired: true },
  { id: 'weapon.scanDone', group: 'Weapons', name: 'Scan complete', when: 'The scan finishes', hear: 'ui', wired: true },
  { id: 'weapon.lock', group: 'Weapons', name: 'Homing lock', when: 'The homing launcher locks on, or LEFT SHIFT switches target', hear: 'ui', wired: true },
  { id: 'weapon.select', group: 'Weapons', name: 'Weapon selected', when: 'TAB to the next hardpoint', hear: 'ui', wired: true },
  { id: 'weapon.denied', group: 'Weapons', name: 'Can\'t fire', when: 'No ammo, nothing fitted, no target, weapons offline in the shield, recharging', hear: 'ui', wired: true },

  // ---------- hits and collisions ----------
  { id: 'hit.rock', group: 'Hits and collisions', name: 'Shot hits a rock', when: 'A shot chips a rock without breaking it', hear: NEAR, wired: true, voices: 8 },
  { id: 'hit.ship', group: 'Hits and collisions', name: 'Shot hits a ship', when: 'A shot hits another ship', hear: NEAR, wired: true, voices: 8 },
  { id: 'hit.shield', group: 'Hits and collisions', name: 'Your shield hit', when: 'You take damage and the shield soaks it', hear: 'ui', k: 'how hard (the jolt or shot)', wired: true },
  { id: 'hit.hull', group: 'Hits and collisions', name: 'Your hull hit', when: 'Damage gets through to the hull', hear: 'ui', k: 'damage', wired: true },
  { id: 'hit.shieldDown', group: 'Hits and collisions', name: 'Your shield gone', when: 'The shield is knocked out', hear: 'ui', wired: true },
  { id: 'hit.shieldUp', group: 'Hits and collisions', name: 'Your shield back', when: 'The shield has fully recharged after being out', hear: 'ui', wired: true },
  { id: 'bump', group: 'Hits and collisions', name: 'You hit something', when: 'Your ship hits a rock, a ship, cargo or a station', hear: 'ui', k: 'how hard', wired: true },
  { id: 'scrape', group: 'Hits and collisions', name: 'Scraping', when: 'While your ship grinds along something', hear: 'ui', loop: true, wired: true },
  { id: 'knock', group: 'Hits and collisions', name: 'Rocks knocking', when: 'Rocks (and other ships) hitting each other', hear: NEAR, k: 'how hard', wired: true, voices: 6 },
  { id: 'shield.station', group: 'Hits and collisions', name: 'Station shield struck', when: 'Something bounces off a station\'s shield, or a shot is stopped by it', hear: FAR, k: 'how hard', wired: true },
  { id: 'shield.pass', group: 'Hits and collisions', name: 'Through the station shield', when: 'You pass slowly in through a station\'s shield', hear: 'ui', wired: true },

  // ---------- explosions ----------
  { id: 'boom.rock', group: 'Explosions', name: 'Rock destroyed', when: 'A rock breaks up', hear: FAR, k: 'rock size and how hard it was hit', wired: true, voices: 8 },
  { id: 'boom.fragment', group: 'Explosions', name: 'Mineral shot to bits', when: 'A mineral fragment is destroyed', hear: NEAR, wired: true },
  { id: 'boom.missile', group: 'Explosions', name: 'Missile blast', when: 'A missile (or volatile cargo) goes off', hear: VERY_FAR, k: 'blast size', wired: true },
  { id: 'boom.ship', group: 'Explosions', name: 'Ship destroyed', when: 'Another pilot\'s ship blows up', hear: VERY_FAR, k: 'hull size', wired: true },

  // ---------- other ships ----------
  { id: 'npc.engines', group: 'Other ships', name: 'Other ships\' engines', when: 'Ships flying close by', hear: CLOSE, loop: true },
  { id: 'npc.siren', group: 'Other ships', name: 'Police siren', when: 'While police are fighting', hear: VERY_FAR, loop: true, wired: true },
  { id: 'npc.underAttack', group: 'Other ships', name: 'Under attack', when: 'A ship opens fire on you', hear: 'ui', wired: true },
  { id: 'npc.dock', group: 'Other ships', name: 'Ship docks or leaves', when: 'Another ship docks at a station, or undocks', hear: NEAR },

  // ---------- station ----------
  { id: 'dock.capture', group: 'Station', name: 'Station takes control', when: 'The station locks on and starts flying you in', hear: 'ui', wired: true },
  { id: 'dock.pull', group: 'Station', name: 'Drawn in', when: 'While the station draws you in to the port', hear: 'ui', loop: true, wired: true },
  { id: 'dock.clamp', group: 'Station', name: 'Docked', when: 'Latched to the port', hear: 'ui', wired: true },
  { id: 'dock.undock', group: 'Station', name: 'Undocked', when: 'Released from the port', hear: 'ui', wired: true },
  { id: 'dock.beckon', group: 'Station', name: 'Clear to dock', when: 'Every 0.8 s (one after another) while the docking lights are green for you (inside the shield, slow enough)', hear: 'ui', wired: true },
  { id: 'dock.busy', group: 'Station', name: 'Port busy', when: 'The port you\'re at is in use', hear: 'ui', wired: true },

  // ---------- jobs and money ----------
  { id: 'money.mineral', group: 'Jobs and money', name: 'Mineral collected', when: 'You pick up a fragment (+creds)', hear: 'ui', k: 'mineral (1 tritium, 2 platinum, 3 diamond)', wired: true },
  { id: 'money.paid', group: 'Jobs and money', name: 'Job paid', when: 'A job is delivered and paid', hear: 'ui', wired: true },
  { id: 'job.taken', group: 'Jobs and money', name: 'Job taken', when: 'You take a job at the Job Centre', hear: 'ui', wired: true },
  { id: 'job.stop', group: 'Jobs and money', name: 'Drop made', when: 'A stop on a multi-drop job', hear: 'ui', wired: true },
  { id: 'job.failed', group: 'Jobs and money', name: 'Job failed', when: 'A job is failed, lost or abandoned', hear: 'ui', wired: true },
  { id: 'job.bonus', group: 'Jobs and money', name: 'Bonus offered', when: 'A scanned artifact turns out to be worth recovering', hear: 'ui', wired: true },
  { id: 'grapple.on', group: 'Jobs and money', name: 'Grapple attached', when: 'Cargo locks on to the grapple', hear: 'ui', wired: true },
  { id: 'grapple.off', group: 'Jobs and money', name: 'Grapple released', when: 'You let go of the cargo', hear: 'ui', wired: true },
  { id: 'cargo.hit', group: 'Jobs and money', name: 'Cargo damaged', when: 'Job cargo takes a knock', hear: 'ui', wired: true },
  { id: 'cargo.lost', group: 'Jobs and money', name: 'Cargo destroyed', when: 'Job cargo breaks up (not volatile: that\'s a blast)', hear: NEAR, wired: true },
  { id: 'achievement', group: 'Jobs and money', name: 'Achievement', when: 'An achievement unlocks', hear: 'ui', wired: true },

  // ---------- space events ----------
  { id: 'blackhole.hum', group: 'Space events', name: 'Black hole', when: 'Near a black hole', hear: VERY_FAR, loop: true, wired: true },
  { id: 'rift.hum', group: 'Space events', name: 'Rift', when: 'Near a rift', hear: FAR, loop: true, wired: true },
  { id: 'rift.bolt', group: 'Space events', name: 'Rift lightning', when: 'A rift throws a bolt', hear: FAR },
  { id: 'rift.jump', group: 'Space events', name: 'Rift jump', when: 'A rift jumps your ship', hear: 'ui', wired: true },
  { id: 'event.end', group: 'Space events', name: 'Event ends', when: 'A black hole collapses, a rift closes...', hear: VERY_FAR },
  { id: 'event.near', group: 'Space events', name: 'Coming near an event', when: 'The warning as you come near one', hear: 'ui', wired: true },

  // ---------- warnings ----------
  { id: 'warn.shieldLow', group: 'Warnings', name: 'Shield low', when: 'While the shield is low (yellow alert)', hear: 'ui', loop: true, wired: true },
  { id: 'warn.shieldOut', group: 'Warnings', name: 'Shield out', when: 'While the shield is out (red alert)', hear: 'ui', loop: true, wired: true },
  { id: 'warn.approach', group: 'Warnings', name: 'Approach slowly', when: 'Heading for a station\'s shield too fast to get through', hear: 'ui', loop: true, wired: true },
  { id: 'warn.volatile', group: 'Warnings', name: 'Volatile cargo straining', when: 'While volatile cargo is straining; faster as it nears critical', hear: 'ui', loop: true, wired: true },
  { id: 'warn.timer', group: 'Warnings', name: 'Job running out of time', when: 'Each of a job\'s last 10 seconds', hear: 'ui', k: 'seconds left' },
  { id: 'warn.message', group: 'Warnings', name: 'Message', when: 'A message grows across the screen (by tone: warning, good, info)', hear: 'ui', k: '1 warning, 2 good, 3 info' },

  // ---------- interface ----------
  { id: 'ui.move', group: 'Interface', name: 'Selection moves', when: 'Up and down a menu', hear: 'ui', wired: true },
  { id: 'ui.choose', group: 'Interface', name: 'Choose', when: 'Choosing a menu item, opening a section', hear: 'ui', wired: true },
  { id: 'ui.back', group: 'Interface', name: 'Back', when: 'Out of a section, closing a menu', hear: 'ui', wired: true },
  { id: 'ui.denied', group: 'Interface', name: 'Can\'t do that', when: 'Not enough creds, not allowed', hear: 'ui', wired: true },
  { id: 'ui.buy', group: 'Interface', name: 'Bought', when: 'Buying ammo, weapons, a hull, a repair', hear: 'ui', wired: true },
  { id: 'ui.fit', group: 'Interface', name: 'Fitted', when: 'Fitting an item to a hardpoint', hear: 'ui', wired: true },
  { id: 'ui.pause', group: 'Interface', name: 'Pause', when: 'The game pauses', hear: 'ui', wired: true },
  { id: 'ui.resume', group: 'Interface', name: 'Resume', when: 'The game carries on', hear: 'ui', wired: true },
];

export const ENTRY: Record<string, CatalogueEntry> = Object.fromEntries(CATALOGUE.map((e) => [e.id, e]));
