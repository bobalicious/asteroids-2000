import type { SoundBank } from './sfx';

/** sounds.json as written by the sound lab: one line per candidate, so changes read well in a diff. */
export function formatBank(bank: SoundBank): string {
  const ids = Object.keys(bank).sort();
  const entries = ids.map((id) => {
    const e = bank[id];
    const cands = e.candidates.map((c) => `   ${JSON.stringify(c)}`).join(',\n');
    return ` ${JSON.stringify(id)}: {"pick": ${e.pick}, "candidates": [\n${cands}\n ]}`;
  });
  return `{\n${entries.join(',\n')}\n}\n`;
}
