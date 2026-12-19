// The game's canvas text in the Delta-V font (docs/FONT.md): a stand-in for ctx.fillText with the old
// `bold Npx "Courier New"`. `px` is that old font size: the characters take up the same width as Courier's did
// (0.6 × px each), so layouts that were made for it still fit. In flight the text is drawn as outlines; in the
// menus, filled. The colour and glow are whatever the context has (fillStyle, shadow); outlines take the
// fillStyle as their stroke colour.

import fontJson from './font.json';
import { advance, drawText, type FontData } from './segFont';

export const FONT_DATA = fontJson as unknown as FontData;

/** A capital's height for old font size `px` (the same width per character as Courier New's 0.6 em). */
const capOf = (px: number) => (0.6 * px * FONT_DATA.grid.h) / advance(FONT_DATA);

/** How wide `str` is at old font size `px` (as measureText(str).width was). */
export function textWidth(str: string, px: number): number {
  return [...str].length * 0.6 * px;
}

export interface TextOpts {
  /** Outlines (in flight) or filled (menus). */
  mode: 'outline' | 'fill';
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  /** Outline width (px). */
  lineWidth?: number;
  /** Squeezed to fit this width, as fillText's maxWidth. */
  maxWidth?: number;
}

/** `str` at (x, y), placed as fillText would place it (align, baseline), at old font size `px`. */
export function gameText(ctx: CanvasRenderingContext2D, str: string, x: number, y: number, px: number, o: TextOpts): void {
  let size = capOf(px);
  const w = textWidth(str, px);
  if (o.maxWidth && w > o.maxWidth) size *= o.maxWidth / w;
  // Where the capitals' top goes, for each baseline (Courier's capitals sit about here in its em box).
  const b = o.baseline ?? 'alphabetic';
  const top =
    b === 'top' || b === 'hanging'
      ? y + px * 0.2
      : b === 'middle'
        ? y - size / 2
        : b === 'bottom' || b === 'ideographic'
          ? y - px * 0.2 - size
          : y - size;
  const color = typeof ctx.fillStyle === 'string' ? ctx.fillStyle : '#ffffff';
  drawText(ctx, FONT_DATA, str, x, top, size, { mode: o.mode, color, align: o.align ?? 'left', lineWidth: o.lineWidth });
}

/** The HTML text's font (the menus, toasts): the font file first, then the old font for anything it hasn't got. */
export const CSS_FONT = '"Delta-V", "Courier New", ui-monospace, monospace';

/** Loads the font file for the HTML text (public/fonts/delta-v.otf, made by the font lab). */
export function loadFontFace(): void {
  const face = new FontFace('Delta-V', `url(${import.meta.env.BASE_URL}fonts/delta-v.otf)`);
  face.load().then((f) => document.fonts.add(f)).catch((e) => console.warn('Delta-V font not loaded', e));
}
