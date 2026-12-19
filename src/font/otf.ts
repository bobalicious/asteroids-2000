// The font file (docs/FONT.md): font.json made into an OpenType font, for the text in the HTML menus (the station,
// start and pause menus). The font lab makes it and saves it to public/fonts/delta-v.otf. Lower case is drawn as
// capitals; characters it hasn't got (the icons) fall back to the next font in the CSS.

import opentype from 'opentype.js';
import { advance, glyphPolys, type FontData } from './segFont';

/** Font units per em; a capital is CAP of them tall. */
const EM = 1000;
const CAP = 700;

export function makeOtf(f: FontData): ArrayBuffer {
  const k = CAP / f.grid.h;
  const adv = Math.round(advance(f) * k);
  const glyph = (name: string, unicode: number | undefined, ch: string | null) => {
    const path = new opentype.Path();
    if (ch !== null)
      for (const poly of glyphPolys(f, ch)) {
        poly.forEach(([x, y], i) => {
          const X = Math.round(x * k);
          const Y = Math.round((f.grid.h - y) * k);
          if (i) path.lineTo(X, Y);
          else path.moveTo(X, Y);
        });
        path.close();
      }
    return new opentype.Glyph({ name, unicode, advanceWidth: adv, path });
  };
  const glyphs = [glyph('.notdef', undefined, null)];
  const chars = Object.keys(f.glyphs);
  // (Lower case: the capitals again.)
  for (const ch of chars) if (/[A-Z]/.test(ch) && !(ch.toLowerCase() in f.glyphs)) chars.push(ch.toLowerCase());
  for (const ch of chars) {
    const u = ch.codePointAt(0)!;
    glyphs.push(glyph(`uni${u.toString(16).toUpperCase().padStart(4, '0')}`, u, ch));
  }
  const font = new opentype.Font({
    familyName: 'Delta-V',
    styleName: 'Regular',
    unitsPerEm: EM,
    ascender: 850,
    descender: -250,
    glyphs,
  });
  return font.toArrayBuffer();
}
