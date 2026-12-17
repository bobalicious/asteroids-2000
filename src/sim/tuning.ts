// Every feel-related constant lives here so the dev panel can tweak it live (DESIGN §11.3 #6).

export const tuning = {
  ship: {
    mass: 7,
    /** Moment of inertia = mass * inertiaK. Bigger = slower to start/stop turning. */
    inertiaK: 350,
    thrustForward: 2075,
    thrustReverse: 725,
    thrustStrafe: 520,
    turnTorque: 10100,
  },
  gun: {
    /** Damage per cannon shot. */
    damage: 1,
    bulletSpeed: 750,
    /** Seconds before a bullet fizzles out (range = speed × life). */
    bulletLife: 1.1,
    maxBullets: 4,
    /** Bullets start with the ship's velocity added. */
    inheritShipVelocity: true,
    /** Shots you start with. Each shot uses one; buy more at a station's armoury. */
    ammoStart: 100,
  },
  /**
   * The other hardpoint items (DESIGN §6). All numbers are placeholders. Damage is against asteroid
   * hit points (a large rock has 3); impulses are mass × wu/s, so light things fly and heavy ones barely move.
   * Prices are creds at a station's Armoury; ammo is bought in packs.
   */
  weapons: {
    /** A spare cannon (e.g. for a second hardpoint). The cannon itself is tuned under `gun`. */
    peaPrice: 60,
    /** (Damage 0.75: three-quarters of the cannon's, from you, 2026-12-11; it was 0.5.) */
    rapid: { price: 250, damage: 0.75, rate: 10, bulletSpeed: 900, bulletLife: 0.8, spreadDeg: 2 },
    missile: {
      price: 300,
      /** Fired at this speed on top of the ship's velocity, then its own engine accelerates it. */
      launchSpeed: 80,
      accel: 700,
      burnTime: 1.5,
      life: 4,
      /** Damage to the rock it hits, on top of the blast. */
      directDamage: 4,
      /** (Was 170; 220 from you, 2026-12-17: "a good start".) */
      blastRadius: 220,
      /** Damage (to rocks) and push at the centre of the blast, falling to 0 at the edge. Hurts your ship too. */
      blastDamage: 5,
      blastImpulse: 1500,
      /**
       * Damage to a ship (yours too) at the centre of the blast, falling to 0 at the edge: the same whatever the
       * ship's mass (the push still depends on it). From you, 2026-12-17: it was the jolt, so heavy ships barely
       * felt it (a Standard 71, a Hulk 15).
       */
      shipDamage: 150,
      /** Kick back on the ship per launch (an impulse: lighter ships get kicked harder). */
      recoil: 300,
      cooldown: 0.6,
      ammoPack: 5,
      ammoPrice: 25,
    },
    homing: {
      price: 500,
      launchSpeed: 60,
      accel: 600,
      /** Turning works like the ship's: the missile spins up and down under its own thrusters (deg/s², deg/s). */
      turnAccel: 1400,
      maxTurn: 360,
      /** Seconds of guidance (and engine) before it loses its lock and coasts. */
      lockTime: 3.5,
      life: 6,
      directDamage: 2,
      /** (Was 90.) */
      blastRadius: 130,
      blastDamage: 3,
      blastImpulse: 600,
      /** As the missile's (it was the jolt: a Standard 28, a Hulk 6). */
      shipDamage: 100,
      recoil: 150,
      cooldown: 0.5,
      /** Targets can be picked inside this cone ahead of the nose (degrees, total) and range (wu). */
      coneDeg: 30,
      range: 1800,
      /** The lock drops once its target is outside this wider cone (degrees, total) or further than this (wu). */
      lockOffDeg: 60,
      lockOffRange: 2200,
      ammoPack: 4,
      ammoPrice: 40,
    },
    shockwave: {
      price: 400,
      /** Cone (degrees, total) and reach (wu) of each wave. */
      coneDeg: 60,
      range: 700,
      /** How fast a wave front travels (wu/s). */
      speed: 1400,
      /** Waves per second while FIRE is held. */
      pulseRate: 8,
      /** Damage and push of each wave at point-blank, falling to 0 at full range. */
      damage: 0.5,
      impulse: 700,
      /** Energy: drains while held (per s); runs dry → locked out for `cooldown` s; refills (per s) once it's been off `rechargeDelay` s. */
      energyMax: 100,
      drainRate: 60,
      rechargeRate: 20,
      rechargeDelay: 0.4,
      cooldown: 3,
    },
    scanner: {
      price: 150,
      /** Scanning: the target must be within this half-angle of the nose (degrees) and this far away (wu, to its edge). */
      coneDeg: 10,
      range: 1200,
      /** When the scan is interrupted, its progress falls back at this share of the scan rate. */
      fallBack: 0.5,
    },
    pod: {
      price: 500,
      /** Ejection speed (wu/s), on top of the ship's velocity. */
      ejectSpeed: 140,
      /** Seconds of jet puffing as it launches. */
      puff: 0.45,
      /** Its mass once it's out (the Standard hull is 7): what it bounces off and pushes about. */
      mass: 1,
      /** Seconds watching it drift away, then the fade to black (s), then the fade in at the station (s). */
      drift: 3.2,
      fadeOut: 1.2,
      fadeIn: 1,
      /** After the escape: you always have at least one cannon and this much cannon ammo. */
      minCannonAmmo: 50,
      /** Caught in an orbit round a black hole that misses the core: watched this long (s), then it counts as saved. */
      orbitLimit: 8,
    },
    tractor: {
      price: 200,
      /** Narrow beam: half-width (degrees) and reach (wu). */
      beamDeg: 8,
      range: 900,
      /** Pull on a fragment at point-blank (wu/s²); fades to nothing at the beam's reach. */
      pull: 1400,
      /** Pull between a rock and the ship at point-blank; fades to nothing at the beam's reach. Each is moved by force ÷ its mass. */
      force: 1000,
    },
  },
  asteroids: {
    /** Same density as the original 99 rocks in a 6000-wide world: 99 × 25 for the 30000-wide one. */
    count: 2475,
    /** Approximate radius of each size class (large, medium, small). */
    radiusLarge: 177,
    radiusMedium: 79,
    radiusSmall: 26,
    /** Speed ranges (wu/s) per size class: wide ranges so some rocks are fast. */
    speedLargeMin: 10,
    speedLargeMax: 60,
    speedMediumMin: 20,
    speedMediumMax: 110,
    speedSmallMin: 30,
    speedSmallMax: 295,
    /** Extra speed each piece gets when a rock splits. */
    splitKick: 130,
    /** Damage each size can take before it splits / is destroyed (large, medium, small). */
    hpLarge: 3,
    hpMedium: 2,
    hpSmall: 1,
    /** Chance that destroying a rock (a split or a final break-up) spawns a new rock somewhere off screen. */
    respawnChance: 0.2,
    /** Size mix of respawned rocks (the rest are small). 60/20/20 keeps the total amount of rock steady at a 1 in 5 chance. */
    respawnLarge: 0.6,
    respawnMedium: 0.2,
    /**
     * Keeping the count steady: the respawn chance is raised when there are fewer rocks than the field started with
     * (`count`) and lowered when there are more, by `respawnGain` × the shortfall as a share of `count` (so at 5, 4%
     * too many rocks takes 0.2 off the chance). Kept between 0 and 1.
     */
    respawnGain: 5,
  },
  fragments: {
    /** No edge arrow for a fragment further than this many screens from the ship (across or up and down). */
    arrowScreens: 1.5,
    /** Chance an asteroid destruction (split or final) drops a mineral fragment. */
    dropChance: 0.4,
    /** Credits per type: tritium, platinum, diamond. */
    valueTritium: 10,
    valuePlatinum: 25,
    valueDiamond: 50,
    /** Relative drop weights per type (equal for now). */
    weightTritium: 1,
    weightPlatinum: 1,
    weightDiamond: 1,
    radius: 16,
    /** Fragments last this long (s), flickering over the last few seconds before they go. */
    life: 20,
    /** Tractor beam reach, in ship lengths (gap between ship and fragment). */
    tractorRange: 1,
    /** Tractor beam pull (wu/s²). */
    tractorPull: 900,
  },
  station: {
    /** Each station's shield is sized to fit it: this far beyond its structure... */
    shieldMargin: 45,
    /** ...and at least this far beyond its furthest docking port, to leave room to line up and dock. */
    portRoom: 172,
    /** The ship passes through the shield only below this speed (wu/s); faster and it bounces off. */
    passSpeed: 120,
    /** Max speed (wu/s) to latch on to the docking port. */
    dockSpeed: 60,
    /** The station only takes over when the ship's nose points at the port within this arc (degrees, total). */
    captureArc: 60,
    /** Auto-docking: inside the shield, slow, and within this distance (wu) in front of the port, the station takes over. */
    captureDist: 200,
    /** Shield restored per second while docked. */
    restoreRate: 25,
    /** Speed the ship is pushed backwards at when undocking (wu/s). */
    undockSpeed: 40,
    /** After undocking, no station will take the ship in again for this long (s). */
    redockDelay: 5,
    /** Fail-safe: if the station's pull-in takes longer than this (s), it completes the docking. */
    autoDockMax: 10,
    /** Show the "approach slowly" warning when the shield is this many seconds away at the current closing speed. */
    warnTime: 3,
    /** Armoury: creds for a pack of shots, and shots per pack. */
    ammoPrice: 5,
    ammoPack: 50,
    /** The most ammo a ship can carry, by kind (the rapid cannon shares the cannon's). */
    ammoMax: { pea: 150, missile: 24, homing: 24 } as Record<string, number>,
    /** Repair bay: rebuilding a destroyed hardpoint (placeholder). */
    hardpointRepairCost: 15,
    /** Repair bay: creds per point of hull damage repaired (2 keeps a Class 2 full rebuild at 100). */
    hullRepairPerPoint: 2,
    /** Repair bay: rebuilding a destroyed main engine / manoeuvring jet (retros and side jets). */
    mainEngineRepairCost: 20,
    jetRepairCost: 10,
  },
  physics: {
    /** Soft speed cap (wu/s): thrust fades out as you approach it. */
    speedCap: 900,
    /** Soft angular speed cap (deg/s). */
    spinCap: 240,
    restitution: 0.5,
    friction: 0.2,
  },
  shield: {
    max: 100,
    regenDelay: 2,
    regenRate: 0,
    /** Jolts smaller than this (the change in velocity, wu/s) do no damage. */
    threshold: 0,
    /**
     * Damage never depends on the mass of what's hit (DESIGN §5.10; from you, 2026-12-17: "I never intended for
     * the damage to be based on mass, just the transfer of speed"; a heavy ship's durability is its hull). The
     * physics moves everything by its real mass; the damage is the jolt something of this mass (a Class 2 ship's)
     * would take in the same knock: what hit it, and how hard, still count (a big rock more than a small one).
     * Ships and cargo alike. (Missile blasts have their own set damage to ships.)
     */
    refMass: 7,
    /**
     * Damage per wu/s of jolt. 0.33 keeps a Class 2 ship hitting a big rock at about the damage it took
     * before jolt (0.5 per wu/s of impact speed); smaller rocks take less.
     */
    damageScale: 0.33,
    /** Yellow alert when the shield falls below this fraction of max (red alert when it's out). */
    lowAlert: 0.3,
    /** After a damaging hit, no more damage for this long (s): a chance to get clear. */
    hitCooldown: 0.75,
  },
  hull: {
    /** A quarter of the shield's capacity. Damage overflows into the hull once the shield is gone. */
    max: 50,
    /** While scraping along a rock with the shield out, an engine this close (wu) to the contact point is destroyed. */
    scrapeReach: 14,
  },
  camera: {
    /** World units visible vertically. */
    viewHeight: 1250,
    /** Ship may roam this fraction of the half-screen before the camera is dragged along. */
    deadzone: 0.35,
    /** Seconds of velocity the camera looks ahead. Negative = lag: the camera trails, so the ship drifts towards the edge it's heading for. */
    lead: -0.4,
    maxLead: 350,
    /** Camera follow speed (higher = snappier). */
    smoothing: 3,
    shake: 1,
  },
  visual: {
    /** Phosphor afterglow, 0 = off. */
    persistence: 0.65,
    bloom: 0.25,
    grid: true,
    stars: true,
    velocityArrow: false,
    exhaust: true,
    /** Multiplier on the number of mini-asteroid chunks thrown out by an explosion. */
    explosionDebris: 1,
    /** Multiplier on the number of pixel particles in explosions and impacts. */
    explosionParticles: 2,
    /**
     * How a ship's side in a battle shows (§7.7) — options to choose from (dev): 'ring', 'brackets', 'pip' (a marker
     * above it), 'glow' (a soft glow under it). (Never by colouring the ship: other ships are always white.)
     */
    teamMark: 'brackets' as 'ring' | 'brackets' | 'pip' | 'glow',
    /**
     * How other ships' damage shows — options to choose from (dev): 'bars' (two thin bars under it), 'arc' (rings
     * round it that empty as it's hurt), 'pips' (blocks under it), 'wear' (on the ship: shield shimmer, sparks and
     * smoke as the hull goes), 'percent' (figures under it).
     */
    damageLook: 'pips' as 'bars' | 'arc' | 'pips' | 'wear' | 'percent',
    /** When other ships' damage shows [PROPOSED]: 'combat' (while it's in a fight), or 'always'. */
    damageWhen: 'combat' as 'combat' | 'always',
    /** The homing missile's lock on its target — options (dev): 'box' (corner brackets), 'diamond', 'reticle', 'chevrons'. */
    homingLook: 'chevrons' as 'box' | 'diamond' | 'reticle' | 'chevrons',
  },
  world: {
    /** Width and height (it wraps). 5× the original 6000 each way. */
    size: 30000,
  },
  /**
   * Delivery jobs at the Job Centre (DESIGN §8.3). All numbers are placeholders.
   * Pay = (payBase + payPer1000 × distance in thousands of wu) × the package's factor × each trait's factor.
   */
  missions: {
    /** Jobs offered on a station's board. */
    boardSize: 6,
    payBase: 30,
    payPer1000: 10,
    /** Chance a job on the board is timed. */
    timedChance: 0.5,
    /** Time allowed = distance / timeSpeed + timeSlack (s). */
    timeSpeed: 300,
    timeSlack: 30,
    /** Pay factors for the risk taken on a timed job: late still pays (less), late fails, late fails and fines you. */
    riskLate: 1.3,
    riskFail: 1.6,
    riskFine: 1.9,
    /** Delivered late on a "late pays less" job: this fraction of the pay. */
    latePay: 0.5,
    /** Out of time on a "fail + fine" job: fined this fraction of the pay. */
    fine: 0.5,
    /** What the board offers: small package, heavy package, else a capture. */
    smallChance: 0.3,
    heavyChance: 0.25,
    scanChance: 0.2,
    /** Chance a job's cargo is volatile, and its pay factor. */
    volatileChance: 0.3,
    riskVolatile: 1.5,
    /** Pay grows with the cargo's weight: × (1 + mass × this). */
    payPerMass: 0.1,
    /** Timed deliveries on the grapple get longer: they're timed at this fraction of timeSpeed. */
    towTimeFactor: 0.6,
    /** Grapple jobs (heavy packages and captures): their whole time limit × this. */
    grappleTimeFactor: 3,
    /** Warn on the board when towing it would leave your ship less than this share of its acceleration. */
    heavyWarn: 0.67,
    /** A capture's object is this far from the station (wu). */
    captureMin: 2500,
    captureMax: 8000,
    /** Timed scan jobs: time allowed also covers the scan, × this (room for lining up and holding still). */
    scanTimeFactor: 3,
    /** After scanning a strange artifact: the chance of a bonus for recovering it on the grapple, and what that multiplies the pay by. */
    artifactBonusChance: 1 / 3,
    artifactBonusPay: 2,
    /**
     * Reputation (DESIGN §8.6). A job's risk is its risk to life, on the creds scale: pay without what
     * failing costs (a time limit counts the same whatever happens when it runs out, × repTimed).
     * Reputation for doing it: risk × repPerRisk, from repMin to repMax. Failing it loses repFail of that.
     */
    repPerRisk: 0.03,
    repMin: 5,
    repMax: 50,
    repTimed: 1.2,
    repFail: 1 / 3,
    /**
     * Reputation needed to take a job: (its reputation − repOpen) × repNeed, 0 at least. Checked against all your
     * reputation added together, with the job's own kind (courier for a delivery...) counted × repMatch.
     */
    repOpen: 10,
    repNeed: 12,
    repMatch: 3,
    /** Reputation (general) lost when the escape pod launches (the ship is lost, job or no job). */
    repEscape: 15,
    /** Reputation (general) for each rock destroyed. */
    repRock: 1,
    /**
     * Pirate jobs (DESIGN §8.6; numbers PROPOSED). Board shares: bounties, and (once open) posses. Half the
     * bounties are one pirate; a gang is 2 to gangMax.
     */
    bountyChance: 0.2,
    posseChance: 0.12,
    singleChance: 0.5,
    gangMax: 5,
    /** The area: its radius (wu). The pirates appear (out of sight, in it) once you're within bountyAppear of its edge. */
    bountyArea: 1500,
    bountyAppear: 300,
    /** A bounty's pirates open fire on a bystander only with you within this many screens (widths) of them. */
    bountyNear: 0.8,
    /** Bystanders that appear with them, min to max. */
    bystandersMin: 1,
    bystandersMax: 3,
    /** Bounty per pirate: bountyBase × hull class × (1 + bountySkillPay × skill) × (1 + gangBonus × (gang − 1)). */
    bountyBase: 180,
    bountySkillPay: 2,
    gangBonus: 0.15,
    /** Pirates' skill (0–1): drawn from a bell curve round this, this spread (low to start, so you stand a chance). */
    bountySkill: 0.15,
    bountySkillSpread: 0.1,
    /** Hunter reputation for destroying any pirate yourself; posse jobs open at this much hunter reputation. */
    pirateRep: 8,
    posseOpen: 5,
    /** Posse: how many ships (min to max), their skill (min to max). */
    posseMin: 1,
    posseMax: 4,
    posseSkillMin: 0.2,
    posseSkillMax: 0.8,
    /** Posse pay: the gang's bounty × this, shared equally between the posse and you. */
    posseCut: 0.8,
    /** Involved in a posse's fight: you fired within this many screens (widths) of a pirate. */
    posseNear: 1,
  },
  anomalies: {
    /**
     * Gravity: the acceleration (wu/s²) at 1,200 wu from its centre, the black hole pulling, the anomaly pushing.
     * Stronger closer in (with the square of the distance), capped, out to the reach (wu).
     */
    blackholePull: 20,
    antigravPush: 12,
    gravityMax: 1500,
    gravityReach: 4000,
    /** Black hole: inside its core the ship is crushed (damage per hit, every damage cooldown); rocks and fragments are swallowed. */
    coreDamage: 25,
    /** Black hole: rocks are swallowed once their centre is inside this share of the core... */
    swallowCore: 0.7,
    /** ...plus this share of their own radius for medium and large rocks (so a big rock goes when it's well over the core). */
    swallowRock: 0.45,
    /** "GRAVITY WELL DETECTED" and suchlike: said when the ship comes within this of an event (wu); again once it's been this × 1.4 away. */
    warnDist: 1800,
    /** Space rift: a lightning bolt every so often (s). It may strike (this chance) something within reach: the ship, a rock, a fragment, cargo, a shot or a missile, picked at random, which jumps a short way. */
    boltEvery: 2.5,
    boltReach: 900,
    boltHitChance: 0.5,
    jumpMin: 150,
    jumpMax: 400,
    /** A timed scan's event ending (out of time): how long it takes to collapse and flash out (s). */
    endTime: 1.4,
  },
  cargo: {
    /** Gap between the ship and towed cargo: the bar is ship radius + cargo radius + this (wu). */
    barGap: 30,
    /** Capture objects (and a recovered artifact) drift this fast (wu/s) and turn this fast (rad/s), each picked at random between the two. */
    driftMin: 6,
    driftMax: 18,
    spinMin: 0.1,
    spinMax: 0.45,
    /** A comet flies in a straight line at this speed (wu/s), without turning. */
    cometSpeed: 150,
    /** The tractor locks an object on to the grapple once it's within this of the bar's length (wu). */
    grabSlack: 40,
    /** Towed cargo: knocks below this change in speed (wu/s) do no damage; above it, damage = excess × scale. */
    damageThreshold: 25,
    damageScale: 0.3,
    /** Volatile: acceleration it can take indefinitely (wu/s²). Above it strain builds at strainRate × (over the limit, as a fraction)², per s. */
    gLimit: 150,
    strainRate: 0.15,
    /** Strain lost per second while under the limit. */
    recoverRate: 0.2,
    /** Acceleration is smoothed over about this long (s), so a knock counts as a short, sharp burst. */
    gSmoothing: 0.1,
    /** A volatile explosion. */
    blastRadius: 180,
    blastDamage: 4,
    blastImpulse: 2500,
  },
  /** Achievement triggers (DESIGN §9.3). Numbers the design hasn't set are placeholders. */
  /** Other pilots (DESIGN §7.7). All placeholders. */
  pilots: {
    /** How many ships there are (OPEN: to decide by trying it). Replacements turn up as ships are lost. */
    count: 20,
    /** Cruising speed (wu/s; each pilot flies at 0.8–1.2 of it). */
    cruise: 240,
    /** Seconds docked, from min to max (random). */
    dockMin: 10,
    dockMax: 30,
    /** Seconds before a lost ship (a bystander or police) is replaced, out of sight, min to max [PROPOSED: "a short time"]. */
    respawnMin: 5,
    respawnMax: 12,
    /** Steering: how far ahead it looks (s), and the room it leaves round things (wu). */
    lookAhead: 2.5,
    margin: 60,
    /** Lining up on a port for longer than this (s), it gives up and waits (so a stuck ship doesn't hold the port). */
    approachMax: 45,
    /** Room it gives a black hole or an anomaly (wu). */
    wellBerth: 1800,
    /** Damage to a ship per unit of a shot's damage to a rock (a cannon shot does 1). */
    shotDamage: 35,
    /** Weapons against ships (cannon shots, missile blasts, the shockwave; yours and theirs): × this (from you, 2026-12-10: tried 1.5, too brutal: back to 1). */
    weaponShips: 1,
    /** A bystander whose shield's just gone: this chance it flees (from you: high; the number PROPOSED). */
    shieldGoneFlee: 0.8,
    /** Reputation lost for destroying a whole ship (shield and hull), in proportion to the damage done. */
    repPerShip: 100,
    /** Something you set moving (a rock you shot or shoved) counts as you for this long (s). */
    blameTime: 3,
    /** On the radar within this many screens (widths) of you. */
    radarScreens: 1.5,
    /** Off a station: chance it mines nearby, or goes to mine somewhere else (the rest travel on). Only if it has a gun. */
    mineHere: 0.3,
    mineAway: 0.25,
    /** Mining: about how long it stays (s; the chance it moves on grows the longer it's been). */
    mineTime: 60,
    /** Mining: rocks it'll go for within (wu), fragments it'll fetch within (wu), and how far it keeps off a rock. */
    rockReach: 1400,
    fragReach: 900,
    standoff: 250,
    /** Travelling or looking for somewhere to mine: it goes out of its way for a fragment within this (wu) [PROPOSED]. */
    fragDetour: 500,
    /** Its guns: lined up within this many degrees to fire; seconds between cannon shots. */
    aimDeg: 5,
    /**
     * How good a shot [DECIDED: bystanders worst, then pirates, then police, overlapping; numbers PROPOSED]: each
     * pilot's accuracy (0..1) is its role's average plus its own draw (a bell curve) × the spread. Each shot is off by
     * a random amount: typically aimErrWorst degrees at accuracy 0, aimErrBest at 1.
     */
    accBystander: 0.3,
    accPirate: 0.55,
    accPolice: 0.75,
    accSpread: 0.15,
    aimErrWorst: 8,
    aimErrBest: 0.5,
    fireEvery: 0.45,
    /** Hit by a rock: turns and shoots it unless more than this many rocks are within this reach (wu). */
    crowdRocks: 4,
    crowdReach: 700,
    /** A shot passing this close (wu, beyond its hull) counts as being shot at, with this weight (a hit is 1). */
    nearMiss: 120,
    nearMissWeight: 0.35,
    /** Each hit (or near miss) adds to its alarm; the chance it responds is 1 − e^(−react × alarm). The alarm fades over this many seconds. */
    react: 0.5,
    alarmFade: 30,
    /** Mining, it's slower to respond (× this); between ships, a much smaller chance (× this). */
    miningCalm: 0.4,
    shipsFight: 0.25,
    /** Attacking: the tentative style's distance and strafing speed; the fast style's speed (× cruise). */
    standOffAttack: 550,
    strafeSpeed: 110,
    runSpeed: 1.6,
    /** It stops following beyond this (wu); once the target is getting away and not attacking, the chance per second it gives up grows by this each second. */
    followMax: 4000,
    giveUp: 0.05,
    /** Escape: far enough (wu). Defensive: left alone this long (s) before it may go back to work. */
    escapeDist: 2500,
    calmDown: 8,
    /** Reflexes: once it's decided to do something about being hit or shot at, it takes this long to react (s). */
    reflexMin: 0.4,
    reflexMax: 0.9,
    /** Pressed against a station's structure this long (s): pushed out. */
    wedgeTime: 1.5,
    /** Sat still (below this speed, wu/s) this long (s), not docked, waiting for a port or firing: it moves on. */
    stillSpeed: 5,
    stillTime: 3,
    /** Crowding: this many others within this reach (wu) and one moves on. */
    clusterReach: 400,
    /**
     * Trapped among rocks (DESIGN §7.7; from you: it switches to mining to get out): travelling, prospecting, on patrol
     * or prowling, it's moved less than trapMove wu in trapCheck s with trapRocks or more rocks within trapNear wu of
     * its hull. It shoots its way out (the nearest rock, even by a station) until no rock's within clearReach wu, or
     * clearMax s, then goes back to what it was doing. Police don't collect the fragments. PROPOSED numbers.
     */
    trapCheck: 6,
    trapMove: 300,
    trapRocks: 4,
    trapNear: 250,
    clearReach: 400,
    clearMax: 40,
    /**
     * Rock clusters draw miners (DESIGN §7.7; from you: to even them out): the field's counted in cells clusterCell wu
     * across, each scored with its 8 neighbours; a block with clusterDense × the average or more is a cluster. Off to
     * mine somewhere: clusterPull of the time it picks a cluster (likelier the denser, less likely the more miners are
     * already there), the rest a random spot. PROPOSED numbers.
     */
    clusterCell: 2000,
    clusterDense: 2,
    clusterPull: 0.6,
    /** Police ships per station (each guards its own, on patrol round it outside the shield, this far out: wu). */
    police: 1,
    patrolGap: 600,
    /** Pirates at the start of a game (for testing, on the dev panel). They attack anyone within a screen. */
    pirates: 0,
    /**
     * Stray pirates (DESIGN §7.7; from you: every 1:30–3:30, at most 2 at once): one turns up out of sight every
     * strayMin–strayMax minutes (0: none), unless there are strayCap at once already. Each roams: round a spot in the
     * field, moving on every roamMin–roamMax s (PROPOSED).
     */
    strayMin: 1.5,
    strayMax: 3.5,
    strayCap: 2,
    roamMin: 60,
    roamMax: 120,
    /** Battles: who hit whom first, remembered this long (s), decides the aggressor; you stay in one until you've left it alone this long (s). */
    hitMemory: 15,
    battleCalm: 8,
    /** Joining a battle: from within this many screens (widths) of a ship in it, timid (0) to brave (1). */
    joinNear: 0.5,
    joinFar: 1,
    /** A bystander joins with this chance × (0.5 + its bravery), on the defender's side with this chance. */
    joinChance: 0.3,
    joinDefender: 0.8,
    /** Police joining: the chance they decide everyone's in the wrong (and take on both sides). */
    policeBoth: 0.25,
    /** Police and pirates gang up: every few seconds (this) they look again, counting each of theirs already on a ship as this much nearer (wu). */
    gangEvery: 1.5,
    gangPull: 1500,
    /**
     * Pirates go for ships that have split off from their group [PROPOSED]: a ship over strayFrom wu from its nearest
     * friend in the battle starts to count, fully at strayFull; fully split off, it's strayPull wu "nearer". Not while
     * the pirate is under fire (shot at in the last underFireFor s). They don't give up on one either.
     */
    strayFrom: 450,
    strayFull: 1400,
    strayPull: 1800,
    underFireFor: 1.5,
    /** Bystanders are erratic: at random times (1.5–5 s) this chance they switch to another of the nearer enemies (and a new way of attacking). */
    erratic: 0.5,
    /** Out of a fight: a pause (s, min to max) before going about its business; then this chance at least of making for the nearest station (more if its shield's down). */
    pauseMin: 1.5,
    pauseMax: 3.5,
    stationAfter: 0.6,
    /** Fleeing, it weaves: jinking every weaveMin–weaveMax s up to this many degrees either side of straight away. */
    weaveMin: 0.35,
    weaveMax: 1.1,
    weaveAngle: 55,
    /** Shot at (a hit or a near miss) by 2 or more different ships within this many seconds, it evades at once (PROPOSED: 2, from the request). */
    multiWindow: 2,
    /**
     * Pirates' nerve (PROPOSED): below this share of shield + hull, each second this chance (× 1.5 − temperament) it
     * breaks off and runs; and when its side loses a ship, this chance (× 1.5 − temperament) each pirate on it runs.
     */
    pirateBreak: 0.5,
    /** Police ships' shields: this × the standard (DECIDED, from you: +50%). */
    policeShield: 1.5,
    /** Police not having fired for this many s count as free to go after a pirate attacking a colleague (PROPOSED). */
    policeBusy: 1,
    /**
     * Police warn before opening fire on a fight they join (from you; the numbers PROPOSED): short siren bursts for
     * policeWarn s, holding fire (unless fired on). A bystander attacking backs down with policeBackDown; a pirate flees
     * with policeFlee (and the police chase it). They decide warnReact s into the warning.
     */
    policeWarn: 3,
    policeBackDown: 0.6,
    policeFlee: 0.4,
    warnReact: 1,
    pirateBreakRate: 0.5,
    pirateRout: 0.35,
    /**
     * A posse on its way to the area keeps pace with you (DESIGN §8.6, PROPOSED): it holds a place this far (wu) nearer
     * the area than you, makes up any gap at this rate (per second), and goes no faster than this × its cruise.
     */
    posseLead: 300,
    posseCatchUp: 0.5,
    posseFast: 1.3,
    /** Pirates on a bounty (DESIGN §8.6): their chances of breaking off or running × this (less likely to flee; PROPOSED). */
    gangFlee: 0.3,
    /**
     * Skill (bounty pirates and posses, 0–1) to accuracy: skillAccMin at 0 to skillAccMax at 1 (PROPOSED: from a
     * bystander's worst to better than the police).
     */
    skillAccMin: 0.1,
    skillAccMax: 0.95,
    /** Evading: not fired on by more than one ship for this many s, it gets back to it (PROPOSED). */
    evadeCalm: 1.5,
    /** Fleeing: this chance it goes for cover behind a rock (not a small one) whose far side is within this reach (wu) and away from the shooter; it leaves cover if the shooter comes this close (wu), and once left alone this long (s), it's done. */
    coverChance: 0.5,
    coverReach: 900,
    coverAbandon: 350,
    coverCalm: 4,
    /** Police formations: police within this reach (wu) of each other, not under fire for this long (s), form up this far apart (wu); one further than this from its leader drops out. */
    formReach: 900,
    formQuiet: 3,
    formSpacing: 170,
    formBreak: 1600,
    /** The formation's heading swings round no faster than this (°/s) (PROPOSED). */
    formTurn: 60,
  },
  achievements: {
    /** Old Timer: minutes in one game. */
    oldTimerMin: 100,
    /** Rocket Man: faster than this (wu/s; the cap is 900) for this long (s). */
    rocketSpeed: 750,
    rocketTime: 3,
    /** Demolition Man: this many rocks in this many seconds. */
    demolitionRocks: 10,
    demolitionTime: 5,
    /** Volatile strain (0..1) where it turns red (Safe Hands: never this high), and where it's sparking hard (Trust Me: this high when the station takes over docking). */
    redStrain: 0.4,
    sparkStrain: 0.6,
    /** Thread the Needle: only counts when flying at least this fast (wu/s). */
    needleSpeed: 100,
    /** ...and only without touching anything for this long (s) before and after the pass. */
    needleClear: 0.5,
    /** Big Dog: this many creds at once. */
    bigDogCreds: 10000,
    /** Catapult: the capture target destroyed within this many seconds of the tractor beam or grapple letting it go. */
    catapultTime: 3,
  },
};

export type Tuning = typeof tuning;
export const TUNING_DEFAULTS: Tuning = structuredClone(tuning);
