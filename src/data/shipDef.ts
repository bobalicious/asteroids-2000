// Ship geometry types. The hulls themselves are in data/hulls.ts.
//
// Ship-local coordinates: +x = forward (nose), +y = right (screen y is down).

export type Channel = 'fwd' | 'rev' | 'strafeL' | 'strafeR' | 'rotL' | 'rotR';
export type ColorRole = 'hull' | 'cockpit' | 'engine' | 'weapon';
export type Pt = [number, number];

export interface ShapeDef {
  pts: Pt[];
  closed?: boolean;
  color: ColorRole;
  /** Index into SHIP_NOZZLES: this part belongs to that engine and vanishes when it is destroyed. */
  engine?: number;
}

export interface NozzleDef {
  /** Name shown in the station's repair bay. */
  name: string;
  at: Pt;
  /** Exhaust direction (where the flame points). */
  dir: Pt;
  /** Control channels that make this nozzle fire. */
  channels: Channel[];
  size: number;
  kind: 'main' | 'rcs';
}

/** Drawing/collision scale applied to every hull (data/hulls.ts). */
export const SHIP_SCALE = 1.6;
