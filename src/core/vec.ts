// Minimal 2D vector maths. Plain objects + functions so it ports easily (Godot has Vector2).
// Coordinate convention: x right, y DOWN (screen space). Positive angles rotate clockwise on screen.

export interface V {
  x: number;
  y: number;
}

export const vec = (x = 0, y = 0): V => ({ x, y });
export const add = (a: V, b: V): V => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: V, s: number): V => ({ x: a.x * s, y: a.y * s });
export const dot = (a: V, b: V): number => a.x * b.x + a.y * b.y;
export const cross = (a: V, b: V): number => a.x * b.y - a.y * b.x;
export const len = (a: V): number => Math.hypot(a.x, a.y);
export const perp = (a: V): V => ({ x: -a.y, y: a.x }); // +90° (clockwise on screen)

export const norm = (a: V): V => {
  const l = len(a);
  return l > 1e-9 ? { x: a.x / l, y: a.y / l } : { x: 0, y: 0 };
};

export const rotate = (a: V, ang: number): V => {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
};

export const fromAngle = (ang: number, length = 1): V => ({
  x: Math.cos(ang) * length,
  y: Math.sin(ang) * length,
});

export const clampLen = (a: V, max: number): V => {
  const l = len(a);
  return l > max ? scale(a, max / l) : a;
};

export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

/** Wrap an angle into (-PI, PI]. */
export const wrapAngle = (a: number): number => {
  const TAU = Math.PI * 2;
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};
