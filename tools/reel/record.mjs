// Record the highlights reel (docs/HIGHLIGHTS-REEL.md). Usage: node tools/reel/record.mjs [shot-id ...] [join]   (no ids: all shots, then join)
// Needs the dev server on :5173 (npm run dev), ffmpeg, Chrome and playwright-core. Output: tools/reel/out/ (not committed).
import { execFileSync } from 'child_process';
import { existsSync, writeFileSync } from 'fs';
import { encode, film, freshDir, open, preroll } from './lib.mjs';
import { SHOTS } from './shots.mjs';

const OUT = new URL('./out/', import.meta.url).pathname;
const args = process.argv.slice(2);
const join = args.includes('join'); // re-record the shots named, then join everything
const only = args.filter((a) => a !== 'join');
const { browser, page, errs } = await open();
for (const shot of SHOTS) {
  if (only.length && !only.includes(shot.id)) continue;
  const dir = `${OUT}frames-${shot.id}`;
  freshDir(dir);
  const state = { frame: 0 };
  const t0 = Date.now();
  await shot.run(page, (s) => film(page, dir, s, state), (s) => preroll(page, s));
  if (!process.env.DRY) encode(dir, `${OUT}${shot.id}.mp4`);
  console.log(`${shot.id}  zoom ${[...(state.zooms ?? [])].length > 3 ? 'varies' : [...(state.zooms ?? [])].join(',')}  ${state.frame} frames  ${((Date.now() - t0) / 1000).toFixed(0)}s  ${shot.title}`);
}
await browser.close();
if (errs.length) console.log('page errors:', errs);

if (!process.env.DRY && (!only.length || join)) {
  // Join, with a fade up from black at the start and a fade out at the end.
  const list = SHOTS.map((s) => `file '${OUT}${s.id}.mp4'`).join('\n');
  writeFileSync(`${OUT}list.txt`, list);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${OUT}list.txt`, '-c', 'copy', `${OUT}joined.mp4`]);
  const dur = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `${OUT}joined.mp4`]).toString());
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${OUT}joined.mp4`, '-vf', `fade=t=in:st=0:d=1.2,fade=t=out:st=${(dur - 1.2).toFixed(2)}:d=1.2`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', `${OUT}delta-v-reel.mp4`]);
  console.log('reel:', `${OUT}delta-v-reel.mp4`, dur.toFixed(1) + 's', existsSync(`${OUT}delta-v-reel.mp4`));
}
