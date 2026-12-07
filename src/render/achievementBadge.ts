// An achievement's badge: a rounded square in its rarity's colour with its vector icon inside (data/achievements.ts).

import { ACHIEVEMENTS, type AchievementId, RARITIES } from '../data/achievements';

/**
 * Draw the badge for `id` with its top-left at (x, y), `size` across (canvas pixels). `glow`: 0..1, extra shine.
 * `locked`: not got yet, drawn grey and dim.
 */
export function drawAchievementBadge(ctx: CanvasRenderingContext2D, id: AchievementId, x: number, y: number, size: number, glow = 0, locked = false): void {
  const def = ACHIEVEMENTS[id];
  const color = locked ? '#5a5470' : RARITIES[def.rarity].color;
  const r = size * 0.2;
  const inset = size * 0.06;
  const box = (k: number) => {
    const a = x + k;
    const b = y + k;
    const s = size - 2 * k;
    ctx.beginPath();
    ctx.roundRect(a, b, s, s, Math.max(1, r - k));
  };
  ctx.save();
  if (locked) ctx.globalAlpha = 0.6;
  const base = ctx.globalAlpha;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // A dark tinted face, its edge glowing in the rarity's colour, and a fine inner rim.
  box(inset);
  ctx.fillStyle = 'rgba(8, 4, 20, 0.92)';
  ctx.fill();
  ctx.globalAlpha = base * (0.14 + 0.1 * glow);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha = base;
  ctx.shadowColor = color;
  ctx.shadowBlur = size * (0.12 + 0.18 * glow);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, size * 0.045);
  box(inset);
  ctx.stroke();
  ctx.globalAlpha = base * 0.45;
  ctx.lineWidth = Math.max(1, size * 0.015);
  box(inset + size * 0.07);
  ctx.stroke();
  ctx.globalAlpha = base;
  // The icon: its lines in the middle of the box, a white core over a coloured glow.
  const cx = x + size / 2;
  const cy = y + size / 2;
  const k = size * 0.34;
  const path = () => {
    ctx.beginPath();
    for (const l of def.icon) {
      l.pts.forEach(([px, py], i) => (i ? ctx.lineTo(cx + px * k, cy + py * k) : ctx.moveTo(cx + px * k, cy + py * k)));
      if (l.closed) ctx.closePath();
    }
  };
  path();
  ctx.lineWidth = Math.max(2, size * 0.06);
  ctx.globalAlpha = base * 0.5;
  ctx.stroke();
  ctx.globalAlpha = base;
  path();
  ctx.shadowBlur = size * 0.08;
  ctx.strokeStyle = locked ? '#8a84a0' : '#ffffff';
  ctx.lineWidth = Math.max(1, size * 0.022);
  ctx.stroke();
  ctx.restore();
}
