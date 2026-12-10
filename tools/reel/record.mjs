// Record the highlights reel (docs/HIGHLIGHTS-REEL.md). Usage: node tools/reel/record.mjs [shot-id ...] [join]   (no ids: all shots, then join)
// Needs the dev server on :5173 (npm run dev), ffmpeg, Chrome and playwright-core. Output: tools/reel/out/ (not committed).
import { execFileSync } from 'child_process';
import { existsSync, writeFileSync } from 'fs';
import { encode, film, finishAudio, freshDir, FPS, open, preroll, startAudio } from './lib.mjs';
import { SHOTS } from './shots.mjs';

const OUT = new URL('./out/', import.meta.url).pathname;
const args = process.argv.slice(2);
const join = args.includes('join'); // re-record the shots named, then join everything
const only = args.filter((a) => a !== 'join');
const { browser, page, errs } = await open();
// No left-right-left-right in ordinary flying (HIGHLIGHTS-REEL.md, "No oscillating in ordinary flying"): every turn
// key press is logged, and any run of 4 or more alternating presses (each within 0.6 s of the last) is reported for
// the shot, unless the shot allows it (`oscillationOk`: dogfighting, or holding steady to scan).
await page.evaluate(() => {
  window.__turns = [];
  addEventListener('keydown', (e) => (e.code === 'KeyA' || e.code === 'KeyD') && window.__turns.push([window.game.time, e.code]));
});
const oscillation = () =>
  page.evaluate(() => {
    const k = window.__turns;
    const runs = [];
    let start = 0;
    for (let i = 1; i <= k.length; i++) {
      if (i < k.length && k[i][1] !== k[i - 1][1] && k[i][0] - k[i - 1][0] < 0.6) continue;
      if (i - start >= 4) runs.push(`${i - start} presses over ${(k[i - 1][0] - k[start][0]).toFixed(1)} s`);
      start = i;
    }
    window.__turns = [];
    return runs;
  });
for (const shot of SHOTS) {
  if (only.length && !only.includes(shot.id)) continue;
  await oscillation(); // (clear the log)
  const dir = `${OUT}frames-${shot.id}`;
  freshDir(dir);
  const state = { frame: 0 };
  const t0 = Date.now();
  // The shot's sound is rendered alongside it (docs/SOUND.md): every sound at its frame's time.
  await startAudio(page);
  await shot.run(page, (s) => film(page, dir, s, state), (s) => preroll(page, s));
  const wav = `${OUT}${shot.id}.wav`;
  await finishAudio(page, state.frame / FPS, wav);
  if (!process.env.DRY) encode(dir, `${OUT}${shot.id}.mp4`, wav);
  const osc = await oscillation();
  if (osc.length && !shot.oscillationOk) console.log(`    WARNING: oscillating (left-right-left-right): ${osc.join('; ')}`);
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
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${OUT}joined.mp4`, '-vf', `fade=t=in:st=0:d=1.2,fade=t=out:st=${(dur - 1.2).toFixed(2)}:d=1.2`, '-af', `afade=t=in:st=0:d=1.2,afade=t=out:st=${(dur - 1.2).toFixed(2)}:d=1.2`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', `${OUT}delta-v-reel.mp4`]);
  console.log('reel:', `${OUT}delta-v-reel.mp4`, dur.toFixed(1) + 's', existsSync(`${OUT}delta-v-reel.mp4`));
}
