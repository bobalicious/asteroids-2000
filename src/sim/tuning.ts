// Every feel-related constant lives here so the dev panel can tweak it live (DESIGN §11.3 #6).

export const tuning = {
  ship: {
    mass: 13.5,
    /** Moment of inertia = mass * inertiaK. Bigger = slower to start/stop turning. */
    inertiaK: 350,
    thrustForward: 4000,
    thrustReverse: 1400,
    thrustStrafe: 1000,
    turnTorque: 19500,
  },
  gun: {
    /** 'tap' = one shot per key press; 'auto' = hold to fire at autoRate. */
    fireMode: 'tap' as 'tap' | 'auto',
    autoRate: 8,
    bulletSpeed: 750,
    /** Seconds before a bullet fizzles out (range = speed × life). */
    bulletLife: 1.1,
    maxBullets: 4,
    /** Bullets start with the ship's velocity added. */
    inheritShipVelocity: true,
  },
  asteroids: {
    count: 80,
    /** Approximate radius of each size class (large, medium, small). */
    radiusLarge: 100,
    radiusMedium: 52,
    radiusSmall: 26,
    /** Speed ranges (wu/s) per size class: wide ranges so some rocks are fast. */
    speedLargeMin: 10,
    speedLargeMax: 60,
    speedMediumMin: 20,
    speedMediumMax: 110,
    speedSmallMin: 30,
    speedSmallMax: 180,
    /** Extra speed each piece gets when a rock splits. */
    splitKick: 60,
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
    regenRate: 15,
    /** Impacts slower than this (wu/s, along the normal) do no damage. */
    threshold: 40,
    damageScale: 0.12,
  },
  camera: {
    /** World units visible vertically. */
    viewHeight: 1250,
    /** Ship may roam this fraction of the half-screen before the camera is dragged along. */
    deadzone: 0.35,
    /** Seconds of velocity the camera looks ahead. */
    lead: 0.6,
    maxLead: 350,
    /** Camera follow speed (higher = snappier). */
    smoothing: 3,
    shake: 1,
  },
  visual: {
    /** Phosphor afterglow, 0 = off. */
    persistence: 0.3,
    bloom: 0.6,
    grid: true,
    stars: true,
    velocityArrow: true,
    exhaust: true,
    /** Multiplier on the number of mini-asteroid chunks thrown out by an explosion. */
    explosionDebris: 1,
    /** Multiplier on the number of pixel particles in explosions and impacts. */
    explosionParticles: 1,
  },
  world: {
    size: 6000,
  },
};

export type Tuning = typeof tuning;
export const TUNING_DEFAULTS: Tuning = structuredClone(tuning);
