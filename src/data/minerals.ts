// Mineral fragments dropped by destroyed asteroids (DESIGN §9.1). Look only; values live in sim/tuning.ts.
// Fragments are little rocks: each type has its own colour and its own kind of rock outline.

export type MineralType = 0 | 1 | 2;

export interface MineralDef {
  name: string;
  /** Bright colour for text, radar and particles. */
  color: string;
  /** Deeper colour for lines in the play field: additive glow and phosphor trails brighten it towards \`color\`. */
  line: string;
  /** Rock outline recipe: number of points and how much each point's radius varies (0..1). */
  points: [number, number];
  jitter: number;
}

export const MINERALS: Record<MineralType, MineralDef> = {
  // Type 1: tritium, a green lumpy rock.
  0: { name: 'TRITIUM', color: '#5cff7a', line: '#18b030', points: [7, 9], jitter: 0.35 },
  // Type 2: platinum, a silver rounded nugget.
  1: { name: 'PLATINUM', color: '#dfe6f2', line: '#8a93a6', points: [10, 12], jitter: 0.15 },
  // Type 3: diamond, a pale violet sharp, spiky crystal rock.
  2: { name: 'DIAMOND', color: '#c8a8ff', line: '#7a3ae0', points: [5, 6], jitter: 0.5 },
};

/** A fresh random outline for a fragment of this type, in units of its radius. */
export function mineralShape(type: MineralType): [number, number][] {
  const m = MINERALS[type];
  const n = m.points[0] + Math.floor(Math.random() * (m.points[1] - m.points[0] + 1));
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + (Math.random() - 0.5) * 0.5) / n) * Math.PI * 2;
    const r = 1 - m.jitter * Math.random();
    return [Math.cos(a) * r, Math.sin(a) * r] as [number, number];
  });
}
