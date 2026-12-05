// The stations (DESIGN §7.6). Fixed places, so every game's map is the same. Add more by adding rows.
// `at` is a fraction of the world's size (0..1 on each axis), so the map scales with the world.
// `portDeg` is the direction the docking port faces (0 = +x / right, 90 = down the screen).
// Names and positions are placeholders.

export interface StationDef {
  id: number;
  name: string;
  at: [number, number];
  portDeg: number;
}

export const STATIONS: StationDef[] = [
  { id: 0, name: 'KESTREL', at: [0.5, 0.55], portDeg: 90 },
  { id: 1, name: 'HALCYON', at: [0.64, 0.45], portDeg: 200 },
  { id: 2, name: 'MERIDIAN', at: [0.28, 0.3], portDeg: 30 },
  { id: 3, name: 'TALOS', at: [0.88, 0.86], portDeg: 300 },
  { id: 4, name: 'VESPER', at: [0.1, 0.7], portDeg: 140 },
];

/** Where a new game starts: just outside this station's shield, facing its docking port. */
export const HOME_STATION = 0;
