# The Delta-V font

An LCD-style font for **all the game's text** (from you, 2026-12-19). It's built from **one catalogue of parts**: every character is a list of parts, so they all share the same pieces. Change a part, or the style, and every character that uses it changes.

Icons that the LCD style can't easily draw (▶ ❚ ✓ ★ ✕) keep their own look, as they have now. Any character the font doesn't have is drawn in the old font.

## How it looks

- **Outlined segments**, with angled (pointed) ends like an LCD's.
- **In flight** it's drawn as **outlines** that glow like the ships.
- **In the menus** (the station, start and pause menus) the same segments are **filled in**, keeping the angled ends.
- **Parts may cross or overlap.** A real LCD couldn't do this, but this font can: for example, the A's slanted legs, the V, and full-height diagonals.
- **New parts are fine** where a character needs them (`=`, `,`, `.` and so on), as long as they're in keeping with the LCD feel.
- **No overlaps within a character [from you, 2026-12-19]:** the catalogue can have parts that overlap (a full bar and its halves, say), but each character is made of parts that don't. Where two would, the character uses a **variant**: the part trimmed back at the end where they meet. For example, `ab_0.5_0.5` is `ab` trimmed 0.5 at both ends, as the A's crossbar is where it meets the legs. A variant moves with the part it's made from.
  - **The fixer's variants** (named `part_trimA_trimB`) are worked out again whenever the style or a part changes.
  - **Designed variants** (`al.top`, say) are made in the lab and kept as they are.
- **Uprights between the uprights [from you, 2026-12-19]:** `ilu`, `ill`, `iru` and `irl`, halfway between the sides and the middle. B and D use the left-hand pair for their upright, and B's middle bar (`mq`) runs from there.
- **Bars meet uprights with their angled ends [from you, 2026-12-19]:** where an upright's end lands on a bar, partway along it, the bar is split there into two pieces rather than the upright stopping short. Each piece's angled end fits against the upright's, as an LCD's segments meet. B and D's top and bottom bars do this at their upright, leaving a short piece to the left of it. T, I and $ do it at their stem.
- **Cut ends [from you, 2026-12-19]:** a segment's end can be cut straight across at an angle instead of pointed (90° is a vertical slice), with half the gap left either side of the cut. A cut end at the top or bottom of the box is held to it, so the character keeps its full height. The A's legs (`al.top`, `ar.top`) are cut vertically where they meet at the top, and the V's (`vl.bot`, `vr.bot`) where they meet at the bottom.

## The files

| File | What it is |
|---|---|
| `src/font/font.json` | **The font:** the grid (6 × 10 units, the box a capital fills); the style (thickness, gap at the ends, pointed ends, slant, spacing, dot size); the **parts** (segments, dots, triangles, each on the grid); and the **characters** (each a list of part names). |
| `src/font/segFont.ts` | Turns the data into shapes, and draws text on a canvas, filled or as outlines (`drawText`). Used by the lab and the game. |
| `src/font/overlap.ts` | Keeps characters free of overlaps: finds parts that overlap (closer than 0.06) and makes the variants that part them. It splits a bar where an upright lands on it. Otherwise it trims the least it can, trims the frame only as a last resort, and trims two parts that meet the same way evenly (an X's centre). |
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
  - **ENDS (A / B):** set a picked segment's (or designed variant's) **trims** and **cuts**. **MAKE A VARIANT** makes a designed variant of the picked part to change instead.
- **STYLE:** sliders for the whole font.
- **Overlaps are fixed as you go:** switch a part on, drag a part, or change the style, and the variants are worked out again. Any overlap it can't fix is outlined in red, and the character's label in the list turns red. **FIX OVERLAPS** works them all out again from scratch.
- **FILLED / OUTLINES:** switches how the lab shows the font.
- **SAMPLE:** your text, drawn on a canvas both ways, and in the font file as the menus would show it. The font file is remade as you edit.
- **UNDO:** the UNDO button or Ctrl/Cmd+Z.
- **SAVE + MAKE FONT FILE:** writes `src/font/font.json` and `public/fonts/delta-v.otf`.

## In the game

All the game's text uses it (from you, 2026-12-19), apart from the dev panel:
- **Canvas text** (`src/font/gameText.ts`, `gameText`): works like `fillText` with the old `bold Npx "Courier New"`, with each character the same width as Courier's (0.6 × the old size), so layouts made for it still fit. Text in flight (the HUD, the messages, the labels, the DANGER warning) is drawn as **outlines**, and the station menu's pictures (the job map, the ship diagrams) **filled**.
- **HTML text** (the station, start, pause and game-over menus, and the achievement pop-ups): the font file, loaded at start (`loadFontFace`), with Courier New after it for the icons it hasn't got. Its characters are 0.595 em wide against Courier's 0.6, so the menus' layout hasn't moved. It isn't made bold (`font-synthesis: none`): it's drawn as designed.
