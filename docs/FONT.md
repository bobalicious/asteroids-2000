# The Delta-V font

An LCD-style font for **all the game's text** (from you, 2026-12-19). It's built from **one catalogue of parts**: every character is a list of parts, so they all share the same pieces. Change a part, or the style, and every character that uses it changes.

Icons that the LCD style can't easily draw (▶ ❚ ✓ ★ ✕) keep their own look, as they have now. Any character the font doesn't have is drawn in the old font.

## How it looks

- **Outlined segments**, with angled (pointed) ends like an LCD's.
- **In flight** it's drawn as **outlines** that glow like the ships.
- **In the menus** (the station, start and pause menus) the same segments are **filled in**, keeping the angled ends.
- **Parts may cross or overlap.** A real LCD couldn't do this, but this font can: for example, the A's slanted legs, the V, and full-height diagonals.
- **New parts are fine** where a character needs them (`=`, `,`, `.` and so on), as long as they're in keeping with the LCD feel.
- **No overlaps within a character [from you, 2026-12-19]:** the catalogue can have parts that overlap (a full bar and its halves, say), but each character is made of parts that don't. Where two would, the character uses a **variant**: the part trimmed back at the end where they meet. For example, `al_0_1.1` is `al` trimmed 1.1 at its second end, as the A's legs are where they meet at the top. A variant moves with the part it's made from.
- **Uprights between the uprights [from you, 2026-12-19]:** `ilu`, `ill`, `iru` and `irl`, halfway between the sides and the middle. B and D use the left-hand pair for their upright, and B's middle bar (`mq`) runs from there.

## The files

| File | What it is |
|---|---|
| `src/font/font.json` | **The font:** the grid (6 × 10 units, the box a capital fills); the style (thickness, gap at the ends, pointed ends, slant, spacing, dot size); the **parts** (segments, dots, triangles, each on the grid); and the **characters** (each a list of part names). |
| `src/font/segFont.ts` | Turns the data into shapes, and draws text on a canvas, filled or as outlines (`drawText`). Used by the lab now, and by the game later. |
| `src/font/overlap.ts` | Keeps characters free of overlaps: finds parts that overlap (closer than 0.06) and makes the variants that part them. It trims the least it can, trims the frame only as a last resort, and trims two parts that meet the same way evenly (an A's legs, an X's centre). |
| `src/font/otf.ts` | Makes the **font file** (OpenType) from the data, for the HTML text. Lower case is drawn as capitals. |
| `public/fonts/delta-v.otf` | The font file, made by the lab. |
| `font-lab.html`, `src/lab/fontLab.ts` | **The font lab** (dev only). |

## The font lab

Run `npm run dev`, then open **http://localhost:5173/font-lab.html**.

- **A character:** click it in the list. The big view shows every part: the ones it doesn't use are faint, like an LCD's unlit segments. **Click a part to switch it on or off.** Where parts are on top of each other, **Tab** picks the next one. The chips below the big view do the same thing.
- **EDIT PARTS:**
  - **Move a part:** pick it, then drag its gold handles. They snap to quarter units; hold **Shift** for finer steps. This changes every character that uses the part, and the panel lists which characters use it.
  - **NEW SEGMENT:** click its two ends.
  - **NEW DOT:** click where it goes.
  - **DELETE PART:** removes it, and takes it out of any character that used it.
- **STYLE:** sliders for the whole font.
- **Overlaps are fixed as you go:** switch a part on, drag a part, or change the style, and the variants are worked out again. Any overlap it can't fix is outlined in red, and the character's label in the list turns red. **FIX OVERLAPS** works them all out again from scratch.
- **FILLED / OUTLINES:** switches how the lab shows the font.
- **SAMPLE:** your text, drawn on a canvas both ways, and in the font file as the menus would show it. The font file is remade as you edit.
- **UNDO:** the UNDO button or Ctrl/Cmd+Z.
- **SAVE + MAKE FONT FILE:** writes `src/font/font.json` and `public/fonts/delta-v.otf`.

## Still to do

Using it in the game. This waits until the font's designed:
- the canvas text (HUD, messages, labels) switches to `drawText`;
- the HTML menus switch to the font file (`@font-face`), with the old font after it in the CSS for the icons.
