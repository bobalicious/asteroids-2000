// Achievements (DESIGN §9.3). Ranked like Steam's, by how rare they are: Steam works that out from how many
// players have each one; until the game is on Steam, each has a fixed rarity here.
// Hidden ones (hidden: true) show their icon and name, but not how to get them, until you have them.
// Icons: vector lines in a box from -1 to 1 (y down), drawn in the rarity's colour inside a rounded square.

export type Rarity = 'common' | 'uncommon' | 'rare' | 'veryRare' | 'ultraRare';

export const RARITIES: Record<Rarity, { name: string; color: string }> = {
  common: { name: 'COMMON', color: '#c8d0e0' },
  uncommon: { name: 'UNCOMMON', color: '#46ff9a' },
  rare: { name: 'RARE', color: '#4aa8ff' },
  veryRare: { name: 'VERY RARE', color: '#c070ff' },
  ultraRare: { name: 'ULTRA RARE', color: '#ffd25a' },
};

export interface IconLine {
  closed: boolean;
  pts: [number, number][];
}

export interface AchievementDef {
  name: string;
  /** How to get it. */
  description: string;
  rarity: Rarity;
  icon: IconLine[];
  /** Hidden: until you have it, the list shows its icon and name but not how to get it. */
  hidden?: boolean;
}

/** Points round a circle (or an arc from a0 to a1, radians). */
const arc = (cx: number, cy: number, r: number, a0 = 0, a1 = Math.PI * 2, n = 24): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
const ring = (cx: number, cy: number, r: number, n = 24): IconLine => ({ closed: true, pts: arc(cx, cy, r, 0, Math.PI * 2, n).slice(0, n) });
const line = (...pts: [number, number][]): IconLine => ({ closed: false, pts });
const shape = (...pts: [number, number][]): IconLine => ({ closed: true, pts });
/** A star or burst: `n` points, alternating between radius `r1` and `r0`. */
const star = (n: number, r1: number, r0: number, a0 = -Math.PI / 2): IconLine => ({
  closed: true,
  pts: Array.from({ length: n * 2 }, (_, i) => {
    const a = a0 + (i * Math.PI) / n;
    const r = i % 2 ? r0 : r1;
    return [Math.cos(a) * r, Math.sin(a) * r] as [number, number];
  }),
});

export const ACHIEVEMENTS = {
  neeNaw: {
    name: 'NEE-NAW NEE-NAW',
    description: 'RESCUE AN ASTRONAUT AGAINST THE CLOCK',
    rarity: 'uncommon',
    icon: [
      // A helmet, its visor, and the siren's waves either side.
      ring(0, 0.15, 0.48),
      shape([-0.3, 0.05], [0.3, 0.05], [0.3, 0.32], [-0.3, 0.32]),
      { closed: false, pts: arc(0, 0.15, 0.75, -Math.PI * 0.85, -Math.PI * 0.6, 6) },
      { closed: false, pts: arc(0, 0.15, 0.75, -Math.PI * 0.4, -Math.PI * 0.15, 6) },
      { closed: false, pts: arc(0, 0.15, 0.95, -Math.PI * 0.85, -Math.PI * 0.6, 6) },
      { closed: false, pts: arc(0, 0.15, 0.95, -Math.PI * 0.4, -Math.PI * 0.15, 6) },
    ],
  },
  justInTime: {
    name: 'JUST IN TIME',
    description: 'DELIVER A PACKAGE WITH LESS THAN 5 SECONDS TO GO',
    rarity: 'rare',
    icon: [
      // A stopwatch, its hand a moment from the top.
      ring(0, 0.12, 0.68, 28),
      line([-0.14, -0.72], [0.14, -0.72]),
      line([0, -0.72], [0, -0.56]),
      line([0, 0.12], [-0.12, -0.42]),
      line([0, -0.46], [0, -0.38]),
      line([0.6, 0.12], [0.52, 0.12]),
      line([-0.6, 0.12], [-0.52, 0.12]),
    ],
  },
  biggerBoat: {
    name: "WE'RE GOING TO NEED A BIGGER BOAT",
    description: 'DELIVER A PACKAGE AT LEAST TWICE YOUR SHIP\'S WEIGHT',
    rarity: 'uncommon',
    hidden: true,
    icon: [
      // A little ship towing a great crate.
      shape([-0.92, -0.12], [-0.56, 0], [-0.92, 0.12], [-0.84, 0]),
      line([-0.56, 0], [-0.12, 0]),
      shape([-0.12, -0.62], [0.88, -0.62], [0.88, 0.62], [-0.12, 0.62]),
      line([-0.12, -0.62], [0.88, 0.62]),
      line([0.88, -0.62], [-0.12, 0.62]),
    ],
  },
  rockMyWorld: {
    name: 'ROCK MY WORLD',
    description: 'DESTROY 100 ROCKS',
    rarity: 'common',
    icon: [
      // A rock, cracked through, with bits flying off.
      shape([-0.5, -0.38], [-0.08, -0.6], [0.42, -0.42], [0.58, 0.06], [0.32, 0.5], [-0.2, 0.56], [-0.58, 0.2]),
      line([-0.08, -0.6], [0.02, -0.18], [-0.22, 0.08], [-0.06, 0.32], [-0.2, 0.56]),
      line([0.02, -0.18], [0.3, -0.02]),
      line([0.72, -0.62], [0.86, -0.76]),
      line([0.8, 0.4], [0.96, 0.48]),
      line([-0.78, -0.66], [-0.9, -0.8]),
    ],
  },
  rollingStone: {
    name: 'LIKE A ROLLING STONE',
    description: 'VISIT ALL THE STATIONS',
    rarity: 'uncommon',
    icon: [
      // Five stations round a loop, joined by the route.
      ...[0, 1, 2, 3, 4].map((i) => {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        return ring(Math.cos(a) * 0.66, Math.sin(a) * 0.66, 0.16, 12);
      }),
      { closed: false, pts: arc(0, 0, 0.66, -Math.PI / 2 + 0.26, -Math.PI / 2 + (Math.PI * 8) / 5 - 0.26, 30) },
    ],
  },
  halley: {
    name: 'HAIL THEE, HALLEY',
    description: 'CAPTURE AND DELIVER A COMET',
    rarity: 'rare',
    icon: [
      // A comet: its head, and its tails streaming back.
      ring(0.42, -0.42, 0.22, 16),
      line([0.26, -0.26], [-0.86, 0.86]),
      line([0.2, -0.36], [-0.7, 0.42]),
      line([0.36, -0.2], [-0.42, 0.7]),
    ],
  },
  abyss: {
    name: 'GAZE INTO THE ABYSS',
    description: 'SCAN A BLACK HOLE',
    rarity: 'veryRare',
    icon: [
      // A spiral falling into the core.
      ring(0, 0, 0.14, 12),
      {
        closed: false,
        pts: Array.from({ length: 49 }, (_, i) => {
          const t = i / 48;
          const a = t * Math.PI * 4;
          const r = 0.86 - 0.66 * t;
          return [Math.cos(a) * r, Math.sin(a) * r] as [number, number];
        }),
      },
    ],
  },
  adRift: {
    name: 'SET AD-RIFT',
    description: 'SCAN A RIFT',
    rarity: 'uncommon',
    icon: [
      // A jagged tear, with a bolt off it.
      shape([0.1, -0.88], [-0.18, -0.36], [0.08, -0.18], [-0.24, 0.34], [-0.04, 0.42], [-0.16, 0.9], [0.2, 0.36], [0, 0.28], [0.3, -0.22], [0.04, -0.32]),
      line([0.3, -0.22], [0.58, -0.36], [0.5, -0.06], [0.84, -0.18]),
    ],
  },
  oldTimer: {
    name: 'OLD TIMER',
    description: 'LIVE FOR 100 MINUTES',
    rarity: 'veryRare',
    icon: [
      // An hourglass, the sand nearly through.
      line([-0.62, -0.82], [0.62, -0.82]),
      line([-0.62, 0.82], [0.62, 0.82]),
      shape([-0.48, -0.82], [0.48, -0.82], [0.08, 0], [0.48, 0.82], [-0.48, 0.82], [-0.08, 0]),
      shape([-0.3, 0.82], [0.3, 0.82], [0, 0.42]),
      line([0, 0], [0, 0.42]),
    ],
  },
  hiHo: {
    name: 'HI HO, HI HO',
    description: 'MINE 100 MINERALS',
    rarity: 'uncommon',
    icon: [
      // A pickaxe over a crystal.
      { closed: false, pts: arc(0.1, 0.25, 0.85, -Math.PI * 0.86, -Math.PI * 0.18, 14) },
      line([0.1, -0.6], [-0.55, 0.85]),
      shape([0.45, 0.45], [0.62, 0.22], [0.8, 0.45], [0.62, 0.85]),
    ],
  },
  rocketMan: {
    name: 'ROCKET MAN',
    description: 'TRAVEL AT NEAR TOP SPEED FOR 3 SECONDS',
    rarity: 'rare',
    icon: [
      // A rocket, flame and speed lines.
      shape([0, -0.88], [0.22, -0.52], [0.22, 0.35], [-0.22, 0.35], [-0.22, -0.52]),
      shape([-0.22, 0.02], [-0.46, 0.45], [-0.22, 0.35]),
      shape([0.22, 0.02], [0.46, 0.45], [0.22, 0.35]),
      ring(0, -0.3, 0.09, 10),
      line([-0.11, 0.45], [0, 0.88], [0.11, 0.45]),
      line([-0.7, -0.45], [-0.7, 0.15]),
      line([0.7, -0.45], [0.7, 0.15]),
      line([-0.86, -0.1], [-0.86, 0.5]),
      line([0.86, -0.1], [0.86, 0.5]),
    ],
  },
  workExperience: {
    name: 'WORK EXPERIENCE',
    description: 'COMPLETE YOUR FIRST JOB',
    rarity: 'common',
    icon: [
      // A clipboard with a tick.
      shape([-0.55, -0.7], [0.55, -0.7], [0.55, 0.85], [-0.55, 0.85]),
      shape([-0.2, -0.86], [0.2, -0.86], [0.2, -0.58], [-0.2, -0.58]),
      line([-0.3, 0.1], [-0.08, 0.36], [0.32, -0.2]),
    ],
  },
  seasonedPro: {
    name: 'SEASONED PROFESSIONAL',
    description: 'COMPLETE 50 JOBS',
    rarity: 'rare',
    icon: [
      // A briefcase.
      shape([-0.8, -0.35], [0.8, -0.35], [0.8, 0.65], [-0.8, 0.65]),
      line([-0.28, -0.35], [-0.28, -0.62], [0.28, -0.62], [0.28, -0.35]),
      line([-0.8, 0.05], [-0.1, 0.05]),
      line([0.1, 0.05], [0.8, 0.05]),
      shape([-0.1, -0.04], [0.1, -0.04], [0.1, 0.16], [-0.1, 0.16]),
    ],
  },
  fisher: {
    name: 'FISHER OF SPACE',
    description: 'COMPLETE 10 CAPTURE JOBS',
    rarity: 'rare',
    icon: [
      // A hook on its line.
      ring(0.2, -0.74, 0.1, 10),
      line([0.2, -0.64], [0.2, 0.3]),
      { closed: false, pts: arc(-0.1, 0.3, 0.3, 0, Math.PI, 12) },
      line([-0.4, 0.3], [-0.4, 0.02], [-0.26, 0.2]),
      line([0.2, -0.84], [0.2, -0.98]),
    ],
  },
  interested: {
    name: 'INTERESTED PARTY',
    description: 'COMPLETE 10 SCAN JOBS',
    rarity: 'rare',
    icon: [
      // A magnifying glass, something glinting in it.
      ring(-0.15, -0.15, 0.5, 24),
      line([0.22, 0.22], [0.8, 0.8]),
      line([-0.15, -0.38], [-0.15, 0.08]),
      line([-0.38, -0.15], [0.08, -0.15]),
    ],
  },
  santa: {
    name: "SANTA'S LITTLE HELPER",
    description: 'DELIVER A PACKAGE TO EVERY STATION',
    rarity: 'rare',
    icon: [
      // A present, ribbon and bow.
      shape([-0.62, -0.15], [0.62, -0.15], [0.62, 0.82], [-0.62, 0.82]),
      shape([-0.75, -0.4], [0.75, -0.4], [0.75, -0.15], [-0.75, -0.15]),
      line([0, -0.4], [0, 0.82]),
      shape([0, -0.4], [-0.42, -0.82], [-0.52, -0.46]),
      shape([0, -0.4], [0.42, -0.82], [0.52, -0.46]),
    ],
  },
  jackOfAllTrades: {
    name: 'JACK OF ALL TRADES',
    description: 'COMPLETE ONE OF EACH TYPE OF JOB',
    rarity: 'rare',
    icon: [
      // The four kinds of job: a package, a heavy crate, something to capture, a scan.
      shape([-0.8, -0.8], [-0.15, -0.8], [-0.15, -0.15], [-0.8, -0.15]),
      shape([0.15, -0.8], [0.8, -0.8], [0.8, -0.15], [0.15, -0.15]),
      line([0.15, -0.8], [0.8, -0.15]),
      line([0.8, -0.8], [0.15, -0.15]),
      ring(-0.475, 0.475, 0.32, 16),
      shape([0.18, 0.82], [0.62, 0.16], [0.84, 0.38]),
    ],
  },
  reliableJoe: {
    name: 'RELIABLE JOE',
    description: 'COMPLETE 5 JOBS IN A ROW WITHOUT A FAILURE',
    rarity: 'uncommon',
    icon: [
      // Five, in tally marks.
      ...[-0.54, -0.18, 0.18, 0.54].map((x) => line([x, -0.6], [x, 0.6])),
      line([-0.85, 0.45], [0.85, -0.45]),
    ],
  },
  brucey: {
    name: 'BRUCEY BONUS',
    description: 'COMPLETE A JOB WITH A BONUS',
    rarity: 'uncommon',
    icon: [
      // A star, twinkling.
      star(5, 0.72, 0.3, -Math.PI / 2),
      line([0.72, -0.78], [0.72, -0.5]),
      line([0.58, -0.64], [0.86, -0.64]),
      line([-0.74, 0.5], [-0.74, 0.76]),
      line([-0.87, 0.63], [-0.61, 0.63]),
    ],
  },
  safeHands: {
    name: 'SAFE HANDS',
    description: 'DELIVER A VOLATILE PACKAGE WITHOUT IT EVER REACHING RED',
    rarity: 'rare',
    icon: [
      // A shield with a tick.
      shape([0, -0.86], [0.7, -0.6], [0.6, 0.25], [0, 0.86], [-0.6, 0.25], [-0.7, -0.6]),
      line([-0.3, 0], [-0.06, 0.28], [0.35, -0.25]),
    ],
  },
  trustMe: {
    name: "TRUST ME, IT'S FINE",
    description: "DELIVER A VOLATILE PACKAGE THAT'S SPARKING",
    rarity: 'veryRare',
    hidden: true,
    icon: [
      // A package, sparks flying off it.
      shape([-0.5, -0.25], [0.5, -0.25], [0.5, 0.75], [-0.5, 0.75]),
      line([0, -0.25], [0, 0.75]),
      line([-0.58, -0.42], [-0.84, -0.74]),
      line([0.58, -0.42], [0.84, -0.74]),
      line([-0.66, 0.15], [-0.95, 0.08]),
      line([0.66, 0.15], [0.95, 0.08]),
      line([0.05, -0.38], [0.22, -0.56], [0.08, -0.64], [0.28, -0.92]),
    ],
  },
  speedDemon: {
    name: 'SPEED DEMON',
    description: 'DELIVER A TIMED JOB WITH MORE THAN HALF THE TIME LEFT',
    rarity: 'veryRare',
    icon: [
      // A package at speed.
      shape([-0.1, -0.42], [0.78, -0.42], [0.78, 0.42], [-0.1, 0.42]),
      line([-0.1, 0], [0.78, 0]),
      line([-0.92, -0.26], [-0.3, -0.26]),
      line([-0.76, 0], [-0.3, 0]),
      line([-0.92, 0.26], [-0.3, 0.26]),
    ],
  },
  yts: {
    name: 'YTS, YEAH?',
    description: 'FAIL YOUR FIRST JOB',
    rarity: 'common',
    icon: [
      // Failed: a cross in a ring.
      ring(0, 0, 0.78, 24),
      line([-0.4, -0.4], [0.4, 0.4]),
      line([0.4, -0.4], [-0.4, 0.4]),
    ],
  },
  hereASecondAgo: {
    name: 'IT WAS HERE A SECOND AGO!',
    description: "WATCH A BLACK HOLE COLLAPSE WHILE YOU'RE SCANNING IT",
    rarity: 'veryRare',
    hidden: true,
    icon: [
      // Everything rushing in to a point.
      ring(0, 0, 0.1, 10),
      ...[1, 3, 5, 7].flatMap((k) => {
        const a = (k * Math.PI) / 4;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const head = 0.28;
        return [
          line([c * 0.9, s * 0.9], [c * head, s * head]),
          line([c * (head + 0.24) - s * 0.14, s * (head + 0.24) + c * 0.14], [c * head, s * head], [c * (head + 0.24) + s * 0.14, s * (head + 0.24) - c * 0.14]),
        ];
      }),
      ...[0, 2, 4, 6].map((k) => ({ closed: false, pts: arc(0, 0, 0.62, (k * Math.PI) / 4 - 0.4, (k * Math.PI) / 4 + 0.4, 6) })),
    ],
  },
  deadJim: {
    name: "HE'S DEAD JIM",
    description: 'LOSE AN ASTRONAUT',
    rarity: 'uncommon',
    icon: [
      // A heartbeat, then the flat line.
      line([-0.9, 0.1], [-0.5, 0.1], [-0.36, -0.5], [-0.18, 0.55], [-0.04, 0.1], [0.9, 0.1]),
    ],
  },
  outMyPay: {
    name: 'TAKE IT OUT MY PAY...',
    description: 'GET FINED',
    rarity: 'common',
    icon: [
      // A cred coin, and the money going down.
      ring(-0.2, 0.05, 0.6, 24),
      line([-0.48, 0.05], [0.08, 0.05]),
      line([0.72, -0.62], [0.72, 0.5]),
      line([0.52, 0.3], [0.72, 0.5], [0.92, 0.3]),
    ],
  },
  demolition: {
    name: 'DEMOLITION MAN',
    description: 'DESTROY 10 ROCKS IN 5 SECONDS',
    rarity: 'uncommon',
    icon: [
      // A blast.
      star(8, 0.9, 0.46, -Math.PI / 2),
      star(6, 0.4, 0.18, 0),
    ],
  },
  myPrecious: {
    name: 'MY PRECIOUS',
    description: 'COLLECT 5 DIAMOND FRAGMENTS IN A ROW WITHOUT LETTING ANY ESCAPE',
    rarity: 'uncommon',
    icon: [
      // A cut diamond.
      shape([-0.72, -0.25], [-0.4, -0.62], [0.4, -0.62], [0.72, -0.25], [0, 0.78]),
      line([-0.72, -0.25], [0.72, -0.25]),
      line([-0.4, -0.62], [-0.2, -0.25], [0, 0.78]),
      line([0.4, -0.62], [0.2, -0.25], [0, 0.78]),
      line([-0.2, -0.25], [0, -0.62], [0.2, -0.25]),
    ],
  },
  easyCome: {
    name: 'EASY COME, EASY GO',
    description: 'SHOOT A FRAGMENT TO PIECES',
    rarity: 'common',
    icon: [
      // A shot, and the fragment in pieces.
      line([-0.92, -0.78], [-0.5, -0.42]),
      shape([-0.1, -0.2], [0.14, -0.6], [0.34, -0.12]),
      shape([-0.5, 0.18], [-0.18, 0.04], [-0.28, 0.46]),
      shape([0.18, 0.14], [0.6, 0.2], [0.34, 0.52]),
      line([0.5, -0.5], [0.72, -0.72]),
      line([-0.02, 0.62], [0.02, 0.9]),
    ],
  },
  understudy: {
    name: 'UNDERSTUDY CONSTANTINE?',
    description: 'LEAVE 5 JOB BOARDS IN A ROW WITHOUT TAKING A JOB',
    rarity: 'uncommon',
    hidden: true,
    icon: [
      // The board, and out the door.
      shape([-0.85, -0.7], [0.3, -0.7], [0.3, 0.7], [-0.85, 0.7]),
      line([-0.65, -0.4], [0.1, -0.4]),
      line([-0.65, -0.1], [0.1, -0.1]),
      line([-0.65, 0.2], [-0.2, 0.2]),
      line([-0.05, 0.45], [0.88, 0.45]),
      line([0.66, 0.25], [0.88, 0.45], [0.66, 0.65]),
    ],
  },
  threadNeedle: {
    name: 'THREAD THE NEEDLE',
    description: "FLY BETWEEN TWO ROCKS WITH LESS THAN A SHIP'S WIDTH EITHER SIDE",
    rarity: 'veryRare',
    icon: [
      // Through the gap between two rocks.
      shape([-0.58, -0.9], [0.08, -0.96], [0.6, -0.76], [0.52, -0.36], [-0.08, -0.24], [-0.62, -0.44]),
      shape([-0.62, 0.42], [0, 0.26], [0.56, 0.36], [0.66, 0.76], [0.1, 0.96], [-0.52, 0.86]),
      shape([0.36, 0], [-0.12, -0.15], [-0.02, 0], [-0.12, 0.15]),
      line([-0.9, 0], [-0.62, 0]),
      line([-0.5, 0], [-0.3, 0]),
      line([0.5, 0], [0.9, 0]),
    ],
  },
  lateNever: {
    name: 'BETTER LATE THAN NEVER',
    description: 'DELIVER A PACKAGE LATE',
    rarity: 'common',
    icon: [
      // A package, and a clock past its time.
      shape([-0.9, -0.1], [0.1, -0.1], [0.1, 0.8], [-0.9, 0.8]),
      line([-0.9, 0.25], [0.1, 0.25]),
      ring(0.42, -0.4, 0.45),
      line([0.42, -0.4], [0.42, -0.72]),
      line([0.42, -0.4], [0.66, -0.22]),
    ],
  },
  pimpMyRide: {
    name: 'PIMP MY RIDE!',
    description: 'BUY YOUR FIRST WEAPON',
    rarity: 'common',
    icon: [
      // A ship with a new gun, and a sparkle.
      shape([0.5, 0.2], [-0.7, -0.35], [-0.45, 0.2], [-0.7, 0.75]),
      line([-0.1, 0.2], [0.85, 0.2]),
      line([0.85, 0.05], [0.85, 0.35]),
      line([0.2, -0.85], [0.2, -0.35]),
      line([-0.05, -0.6], [0.45, -0.6]),
    ],
  },
  forecourt: {
    name: 'FRESH OFF THE FORECOURT',
    description: 'BUY A NEW HULL',
    rarity: 'common',
    icon: [
      // A new hull with its price tag.
      shape([0.7, 0.15], [-0.75, -0.55], [-0.45, 0.15], [-0.75, 0.85]),
      line([0.15, -0.12], [0.45, -0.7]),
      shape([0.3, -0.7], [0.6, -0.7], [0.9, -0.95], [0.9, -0.45], [0.6, -0.45], [0.3, -0.45]),
    ],
  },
  justWhatYouSee: {
    name: 'JUST WHAT YOU SEE PAL...',
    description: 'OWN EVERY WEAPON',
    rarity: 'rare',
    icon: [
      // The rack: five weapons side by side.
      line([-0.8, 0.8], [0.8, 0.8]),
      line([-0.7, 0.8], [-0.7, -0.4]),
      line([-0.35, 0.8], [-0.35, -0.7]),
      shape([-0.1, 0.8], [0.1, 0.8], [0.1, -0.3], [0, -0.55], [-0.1, -0.3]),
      line([0.35, 0.8], [0.35, -0.5]),
      { closed: false, pts: arc(0.7, -0.1, 0.25, -Math.PI * 0.75, -Math.PI * 0.25, 6) },
      line([0.7, 0.8], [0.7, -0.1]),
    ],
  },
  lightweight: {
    name: 'LIGHTWEIGHT!',
    description: 'FLY THE DART WITH NOTHING BUT A TRACTOR BEAM AND FINISH A RETRIEVAL JOB',
    rarity: 'rare',
    hidden: true,
    icon: [
      // A small dart, its beam reaching out to a satellite.
      shape([-0.3, 0], [-0.9, -0.3], [-0.75, 0], [-0.9, 0.3]),
      line([-0.25, -0.08], [0.45, -0.35]),
      line([-0.25, 0.08], [0.45, 0.35]),
      shape([0.5, -0.15], [0.8, -0.15], [0.8, 0.15], [0.5, 0.15]),
      line([0.65, -0.15], [0.65, -0.5]),
    ],
  },
  bigDog: {
    name: 'BIG DOG',
    description: 'HAVE 10,000 CREDS AT ONCE',
    rarity: 'uncommon',
    icon: [
      // A stack of coins.
      ring(0, -0.55, 0.32),
      shape([-0.75, 0.05], [0.75, 0.05], [0.75, 0.3], [-0.75, 0.3]),
      shape([-0.75, 0.3], [0.75, 0.3], [0.75, 0.55], [-0.75, 0.55]),
      shape([-0.75, 0.55], [0.75, 0.55], [0.75, 0.8], [-0.75, 0.8]),
    ],
  },
  indecisive: {
    name: 'I USED TO BE INDECISIVE',
    description: 'DESTROY A TARGET WITH A HOMING MISSILE THAT CHANGED TARGET',
    rarity: 'uncommon',
    icon: [
      // A missile's path, swerving from one rock to another.
      line([-0.9, 0.7], [-0.3, 0.1], [0.05, -0.45]),
      line([-0.3, 0.1], [0.45, 0.35]),
      ring(0.25, -0.65, 0.22, 7),
      star(6, 0.3, 0.13, 0),
    ].map((l, i) => (i === 3 ? { ...l, pts: l.pts.map(([x, y]) => [x + 0.62, y + 0.42] as [number, number]) } : l)),
  },
  catapult: {
    name: 'CATAPULT',
    description: 'DESTROY A CAPTURE TARGET BY FLINGING IT WITH THE TRACTOR BEAM',
    rarity: 'rare',
    hidden: true,
    icon: [
      // Flung on an arc, smashing into a rock.
      { closed: false, pts: arc(0, 0.75, 0.85, -Math.PI, -Math.PI * 0.3, 10) },
      shape([-0.95, 0.55], [-0.65, 0.55], [-0.65, 0.85], [-0.95, 0.85]),
      shape([0.4, -0.15], [0.85, -0.05], [0.95, 0.4], [0.55, 0.7], [0.25, 0.35]),
      line([0.15, -0.35], [0.0, -0.55]),
      line([0.3, -0.45], [0.35, -0.7]),
    ],
  },
  blueOnBlue: {
    name: 'BLUE ON BLUE!',
    description: 'KILL YOURSELF WITH YOUR OWN MISSILE BLAST',
    rarity: 'common',
    icon: [
      // A missile turning back on its ship.
      shape([-0.2, 0.45], [-0.85, 0.15], [-0.7, 0.45], [-0.85, 0.75]),
      { closed: false, pts: arc(0.1, -0.05, 0.55, Math.PI * 0.6, Math.PI * 2.1, 14) },
      star(8, 0.32, 0.14),
    ].map((l, i) => (i === 2 ? { ...l, pts: l.pts.map(([x, y]) => [x - 0.25, y + 0.42] as [number, number]) } : l)),
  },
  dieAnotherDay: {
    name: 'DIE ANOTHER DAY',
    description: 'LAUNCH THE ESCAPE POD AND SURVIVE',
    rarity: 'common',
    icon: [
      // The pod, flying clear of the wreck.
      shape([-0.1, -0.35], [0.5, -0.35], [0.8, -0.1], [0.5, 0.15], [-0.1, 0.15]),
      line([0.15, -0.35], [0.15, 0.15]),
      line([-0.25, -0.1], [-0.55, -0.1]),
      line([-0.8, 0.45], [-0.55, 0.7]),
      line([-0.45, 0.4], [-0.35, 0.75]),
      line([-0.95, 0.75], [-0.7, 0.9]),
    ],
  },
  fleshWound: {
    name: "IT'S JUST A FLESH WOUND!",
    description: 'LOSE A PART TO DAMAGE AND FINISH THE JOB ANYWAY',
    rarity: 'uncommon',
    icon: [
      // A ship missing a wing, and a tick.
      shape([0.4, 0], [-0.7, -0.55], [-0.45, 0], [-0.1, 0.18]),
      line([-0.35, 0.35], [-0.6, 0.6]),
      line([-0.15, 0.45], [-0.2, 0.75]),
      line([0.2, 0.55], [0.45, 0.8], [0.9, 0.25]),
    ],
  },
  moonwalker: {
    name: 'MOONWALKER',
    description: 'FLY BACKWARDS ALL THE WAY BETWEEN TWO STATIONS (NO FORWARD THRUST)',
    rarity: 'veryRare',
    hidden: true,
    icon: [
      // A ship heading right, tail first, between two stations.
      ring(-0.75, 0, 0.18, 8),
      ring(0.75, 0, 0.18, 8),
      shape([-0.3, 0], [0.25, -0.28], [0.12, 0], [0.25, 0.28]),
      line([0.3, -0.5], [0.55, -0.5]),
      line([0.45, -0.6], [0.55, -0.5], [0.45, -0.4]),
    ],
  },
  // ---- Ships (DESIGN §9.3, from you, 2026-12-14). Rarities PROPOSED. ----
  copKilla: {
    name: 'COP KILLA',
    description: 'DESTROY 5 POLICE SHIPS',
    rarity: 'uncommon',
    icon: [
      // A police badge (a six-pointed star in a ring), cracked across.
      ring(0, 0, 0.82, 28),
      star(6, 0.6, 0.32),
      line([-0.75, -0.35], [-0.2, -0.05], [0.05, -0.3], [0.35, 0.05], [0.78, -0.1]),
    ],
  },
  neighbourhoodWatch: {
    name: 'NEIGHBOURHOOD WATCH',
    description: "HELP AN INNOCENT BYSTANDER WHEN YOU HAVEN'T BEEN HIRED TO",
    rarity: 'uncommon',
    icon: [
      // An eye, watching.
      { closed: false, pts: arc(0, 0.75, 1.15, -Math.PI * 0.82, -Math.PI * 0.18, 14) },
      { closed: false, pts: arc(0, -0.75, 1.15, Math.PI * 0.18, Math.PI * 0.82, 14) },
      ring(0, 0, 0.32, 16),
      ring(0, 0, 0.1, 8),
    ],
  },
  gunForHire: {
    name: 'GUN FOR HIRE',
    description: 'TAKE A JOB TO DESTROY A PIRATE',
    rarity: 'common',
    icon: [
      // A contract with a crosshair on it.
      shape([-0.6, -0.85], [0.6, -0.85], [0.6, 0.85], [-0.6, 0.85]),
      ring(0, -0.1, 0.32, 16),
      line([0, -0.55], [0, 0.35]),
      line([-0.45, -0.1], [0.45, -0.1]),
      line([-0.4, 0.6], [0.4, 0.6]),
    ],
  },
  firstBlood: {
    name: 'FIRST BLOOD',
    description: 'DESTROY YOUR FIRST PIRATE',
    rarity: 'common',
    icon: [
      // A drop.
      { closed: true, pts: [[0, -0.85], ...arc(0, 0.25, 0.5, -Math.PI * 0.15, Math.PI * 1.15, 18)] },
      line([-0.2, 0.15], [-0.25, 0.35]),
    ],
  },
  rambo: {
    name: 'RAMBO',
    description: 'DESTROY 10 PIRATES',
    rarity: 'uncommon',
    icon: [
      // A belt of rounds.
      line([-0.95, 0.35], [0.95, -0.15]),
      ...[-0.6, -0.1, 0.4].map((x): IconLine => {
        const y = 0.2 - (x + 0.6) * 0.26;
        return shape([x - 0.14, y], [x - 0.14, y - 0.55], [x, y - 0.8], [x + 0.14, y - 0.55], [x + 0.14, y]);
      }),
    ],
  },
  deadOrAlive: {
    name: 'DEAD OR ALIVE',
    description: 'GET A FULL BOUNTY',
    rarity: 'common',
    icon: [
      // A wanted poster: a face, and the reward.
      shape([-0.65, -0.9], [0.65, -0.9], [0.65, 0.9], [-0.65, 0.9]),
      line([-0.4, -0.65], [0.4, -0.65]),
      ring(0, -0.1, 0.28, 14),
      line([-0.35, 0.4], [0.35, 0.4]),
      line([-0.25, 0.62], [0.25, 0.62]),
    ],
  },
  saddleUp: {
    name: 'SADDLE UP...',
    description: 'JOIN A POSSE',
    rarity: 'uncommon',
    hidden: true,
    icon: [
      // A horseshoe, with its nail holes.
      { closed: false, pts: arc(0, 0, 0.72, Math.PI * 0.7, Math.PI * 2.3, 22) },
      { closed: false, pts: arc(0, 0, 0.42, Math.PI * 0.75, Math.PI * 2.25, 22) },
      ring(-0.55, 0.05, 0.06, 6),
      ring(0.55, 0.05, 0.06, 6),
      ring(-0.4, -0.42, 0.06, 6),
      ring(0.4, -0.42, 0.06, 6),
    ],
  },
  mostWanted: {
    name: 'MOST WANTED',
    description: 'COMPLETE A TOP-TIER BOUNTY',
    rarity: 'veryRare',
    icon: [
      // A star in the crosshairs.
      ring(0, 0, 0.8, 28),
      line([0, -0.95], [0, -0.6]),
      line([0, 0.6], [0, 0.95]),
      line([-0.95, 0], [-0.6, 0]),
      line([0.6, 0], [0.95, 0]),
      star(5, 0.42, 0.18),
    ],
  },
  oneManArmy: {
    name: 'ONE MAN ARMY',
    description: 'DESTROY ALL 5 OF A GANG YOURSELF',
    rarity: 'veryRare',
    hidden: true,
    icon: [
      // One ship, five crosses round it.
      shape([0.3, 0], [-0.22, -0.22], [-0.1, 0], [-0.22, 0.22]),
      ...[0, 1, 2, 3, 4].flatMap((i): IconLine[] => {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        const x = Math.cos(a) * 0.72;
        const y = Math.sin(a) * 0.72;
        const k = 0.13;
        return [line([x - k, y - k], [x + k, y + k]), line([x + k, y - k], [x - k, y + k])];
      }),
    ],
  },
  hiredMuscle: {
    name: 'HIRED MUSCLE',
    description: 'COMPLETE 10 POSSE JOBS',
    rarity: 'rare',
    icon: [
      // A dumbbell.
      line([-0.5, 0], [0.5, 0]),
      shape([-0.8, -0.45], [-0.5, -0.45], [-0.5, 0.45], [-0.8, 0.45]),
      shape([0.5, -0.45], [0.8, -0.45], [0.8, 0.45], [0.5, 0.45]),
      line([-0.92, -0.25], [-0.92, 0.25]),
      line([0.92, -0.25], [0.92, 0.25]),
    ],
  },
  davidGoliath: {
    name: 'DAVID AND GOLIATH',
    description: 'DESTROY A GUNSHIP OR HULK WHILE FLYING THE DART',
    rarity: 'rare',
    hidden: true,
    icon: [
      // A little dart facing a big hulk, cracked.
      shape([-0.45, 0.45], [-0.85, 0.3], [-0.75, 0.45], [-0.85, 0.6]),
      shape([0.95, -0.2], [0.55, -0.75], [-0.1, -0.7], [-0.25, -0.2], [-0.1, 0.25], [0.55, 0.3]),
      line([0.3, -0.72], [0.2, -0.45], [0.35, -0.3], [0.25, -0.05]),
      line([-0.4, 0.45], [-0.15, 0.3]),
    ],
  },
} satisfies Record<string, AchievementDef>;

export type AchievementId = keyof typeof ACHIEVEMENTS;
export const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENTS) as AchievementId[];
