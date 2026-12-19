// The pop-up when an achievement is unlocked: top right, over everything (the station menu too).
// It slides in, holds, and fades; several at once stack downwards.

import { CSS_FONT } from '../font/gameText';
import { ACHIEVEMENTS, type AchievementId, RARITIES } from '../data/achievements';
import { drawAchievementBadge } from '../render/achievementBadge';
import type { Game } from '../sim/game';

const HOLD = 5.5;
const IN = 0.35;
const OUT = 0.6;
const BADGE = 64;

interface Toast {
  id: AchievementId;
  t: number;
  el: HTMLDivElement;
  canvas: HTMLCanvasElement;
}

export class AchievementToasts {
  private root: HTMLDivElement;
  private toasts: Toast[] = [];

  constructor(private game: Game) {
    this.root = document.createElement('div');
    Object.assign(this.root.style, {
      position: 'fixed', top: '16px', right: '16px', zIndex: '30', display: 'flex', flexDirection: 'column', gap: '10px',
      pointerEvents: 'none', fontFamily: CSS_FONT, fontWeight: 'bold', fontSynthesis: 'none',
    });
    document.body.appendChild(this.root);
  }

  update(dt: number): void {
    // Clear of the dev panel (top right) while it's open.
    this.root.style.right = this.game.devView ? '330px' : '16px';
    const q = this.game.achievements.unlocked;
    while (q.length) this.add(q.shift()!);
    for (const toast of this.toasts) {
      toast.t += dt;
      const t = toast.t;
      const slide = Math.min(1, t / IN);
      const ease = 1 - (1 - slide) ** 3;
      const fade = t > HOLD ? Math.max(0, 1 - (t - HOLD) / OUT) : 1;
      toast.el.style.transform = `translateX(${(1 - ease) * 120}%)`;
      toast.el.style.opacity = String(fade);
      // The badge shines as it arrives, then settles to a slow pulse.
      const glow = Math.max(0, 1 - t / 1.2) + 0.25 * (0.5 + 0.5 * Math.sin(t * 4));
      this.drawBadge(toast, glow);
    }
    for (const toast of this.toasts.filter((x) => x.t > HOLD + OUT)) toast.el.remove();
    this.toasts = this.toasts.filter((x) => x.t <= HOLD + OUT);
  }

  private add(id: AchievementId): void {
    const def = ACHIEVEMENTS[id];
    const color = RARITIES[def.rarity].color;
    const el = document.createElement('div');
    Object.assign(el.style, {
      display: 'flex', alignItems: 'center', gap: '14px', padding: '10px 18px 10px 10px', maxWidth: '460px',
      background: 'rgba(6, 2, 16, 0.88)', border: `1px solid ${color}`, borderRadius: '12px',
      boxShadow: `0 0 14px ${color}66, inset 0 0 18px ${color}22`, letterSpacing: '1px',
    });
    const canvas = document.createElement('canvas');
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.height = Math.round(BADGE * dpr);
    Object.assign(canvas.style, { width: `${BADGE}px`, height: `${BADGE}px`, flex: 'none' });
    const text = document.createElement('div');
    text.innerHTML =
      `<div style="font-size:11px;color:#b06aa0">ACHIEVEMENT UNLOCKED · <span style="color:${color}">${RARITIES[def.rarity].name}</span></div>` +
      `<div style="font-size:17px;color:${color};text-shadow:0 0 8px ${color};margin:4px 0">${def.name}</div>` +
      `<div style="font-size:12px;color:#e8d0ff">${def.description}</div>`;
    el.append(canvas, text);
    this.root.appendChild(el);
    this.toasts.push({ id, t: 0, el, canvas });
  }

  private drawBadge(toast: Toast, glow: number): void {
    const c = toast.canvas;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    const pad = c.width * 0.1;
    drawAchievementBadge(ctx, toast.id, pad, pad, c.width - 2 * pad, glow);
  }
}
