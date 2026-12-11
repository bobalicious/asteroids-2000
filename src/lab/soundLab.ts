// The sound lab (docs/SOUND.md; dev server only, /sound-lab.html): every event in the catalogue, its candidate
// sounds, and an editor for them. Play them (at a size, a distance, a side), compare, tweak, make variants, choose
// one per event, and SAVE TO GAME (writes src/audio/sounds.json; the game reloads with it).

import { formatBank } from '../audio/bankFormat';
import { CATALOGUE, ENTRY, GROUPS, type CatalogueEntry } from '../audio/catalogue';
import { Sfx, chosen, type Candidate, type SoundBank } from '../audio/sfx';
import { Synth, type Layer, type Shape, type SoundDef, type Voice, type Wave } from '../audio/synth';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]) => {
  const e = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  e.append(...kids);
  return e;
};
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

const bank: SoundBank = await (await fetch('/__sound-lab/bank')).json();
const SCREEN = 1000;
const sfx = new Sfx(bank, (at) => at, () => SCREEN);
const start = () => sfx.start();
window.addEventListener('pointerdown', start, { capture: true });
window.addEventListener('keydown', start, { capture: true });

let selId = CATALOGUE.find((e) => bank[e.id])?.id ?? CATALOGUE[0].id;
let selCand = Math.max(0, bank[selId]?.pick ?? 0);
let dirty = false;
let loopVoice: Voice | null = null;
let loopOf: Candidate | null = null;
const loopCtl = { level: 1, pitch: 0 };
let autoplay = true;

// ---------- header ----------
const vol = $<HTMLInputElement>('vol');
vol.value = String(sfx.volume);
vol.oninput = () => (sfx.volume = Number(vol.value));
const kIn = $<HTMLInputElement>('k');
const distIn = $<HTMLInputElement>('dist');
const sideIn = $<HTMLInputElement>('side');
kIn.oninput = () => ($('kv').textContent = Number(kIn.value).toFixed(1));
distIn.oninput = () => {
  $('dv').textContent = `${Math.round(Number(distIn.value) * 100)}%`;
  updateLoop();
};
sideIn.oninput = updateLoop;
$('save').onclick = save;
const fallIn = $<HTMLInputElement>('falloff');
fallIn.value = String(sfx.falloff);
$('fv').textContent = sfx.falloff.toFixed(1);
fallIn.oninput = () => {
  sfx.setFalloff(Number(fallIn.value));
  $('fv').textContent = sfx.falloff.toFixed(1);
  updateLoop();
};
const cabIn = $<HTMLInputElement>('cab');
cabIn.checked = sfx.cabinet;
cabIn.onchange = () => (sfx.cabinet = cabIn.checked);
$('battle').onclick = battle;
window.addEventListener('beforeunload', (e) => dirty && e.preventDefault());
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
  if (e.code === 'Space') {
    e.preventDefault();
    const c = cand();
    if (c) play(c);
  }
  if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
    e.preventDefault();
    const ids = visibleIds();
    const i = ids.indexOf(selId) + (e.code === 'ArrowDown' ? 1 : -1);
    if (ids[i]) select(ids[i]);
  }
});

function setDirty(d: boolean, msg = d ? 'UNSAVED CHANGES' : '') {
  dirty = d;
  const s = $('status');
  s.textContent = msg;
  s.classList.toggle('dirty', d);
}

async function save() {
  const r = await fetch('/__sound-lab/bank', { method: 'POST', body: formatBank(bank) });
  setDirty(!r.ok, r.ok ? 'SAVED: THE GAME HAS THEM' : `SAVE FAILED: ${await r.text()}`);
}

// ---------- playing ----------
/** Where the test position puts a sound (only matters for sounds out in the world). */
function testAt(e: CatalogueEntry | undefined) {
  if (!e || e.hear === 'ui') return undefined;
  const range = e.hear * SCREEN;
  const d = Number(distIn.value) * range * 0.999;
  const side = Number(sideIn.value);
  return { x: d * side + side * SCREEN * 0.3, y: d * Math.sqrt(1 - side * side) };
}

const isLoop = (id: string) => !!ENTRY[id]?.loop;

function play(c: Candidate, id = selId) {
  sfx.start();
  if (isLoop(id)) {
    const same = loopOf === c;
    stopLoop();
    if (same) return renderCands();
    loopVoice = sfx.preview(id, { ...c.def, loop: true }, testAt(ENTRY[id]), Number(kIn.value));
    loopOf = c;
    updateLoop();
    renderCands();
    return;
  }
  sfx.preview(id, c.def, testAt(ENTRY[id]), Number(kIn.value));
}

function stopLoop() {
  loopVoice?.stop();
  loopVoice = null;
  loopOf = null;
}

function updateLoop() {
  if (!loopVoice) return;
  const p = sfx.place(selId, testAt(ENTRY[selId])) ?? { gain: 0, pan: 0, far: 1 };
  loopVoice.set(loopCtl.level * p.gain, loopCtl.pitch, p.pan, p.far);
}

function playVariations(c: Candidate) {
  if (isLoop(selId)) return play(c);
  const gap = Math.min(0.9, Synth.length(c.def) * Math.pow(Number(kIn.value), c.def.size?.time ?? 0) + 0.12);
  for (let i = 0; i < 5; i++) setTimeout(() => play(c), i * gap * 1000);
}

// ---------- the battle test ----------
let battling = false;
function battle() {
  if (battling) return;
  sfx.start();
  battling = true;
  const T = 8000;
  const pos = (r = 1.4) => ({ x: rnd(-r, r) * SCREEN, y: rnd(-r, r) * SCREEN });
  const at = (ms: number, f: () => void) => setTimeout(f, ms);
  const loops: Voice[] = [];
  const hold = (id: string, level: number, where?: { x: number; y: number }) => {
    const d = chosen(bank, id);
    if (!d) return;
    const v = sfx.preview(id, { ...d, loop: true }, where);
    if (v) {
      v.set(level);
      loops.push(v);
    }
  };
  hold('npc.siren', 1, { x: 900, y: -500 });
  at(600, () => hold('ship.thrust', 0.8));
  // Gunfire: a few ships firing bursts.
  for (let ship = 0; ship < 4; ship++) {
    const p = pos(1.2);
    for (let t = rnd(0, 800); t < T - 500; t += rnd(700, 1800)) {
      const rapid = ship % 2 === 0;
      const n = rapid ? 6 + Math.floor(rnd(0, 8)) : 1 + Math.floor(rnd(0, 3));
      for (let i = 0; i < n; i++) at(t + i * (rapid ? 80 : 300), () => sfx.play(rapid ? 'weapon.rapid' : 'weapon.cannon', p));
    }
  }
  // Hits, rocks, missiles.
  for (let t = 200; t < T - 300; t += rnd(120, 420)) {
    const r = Math.random();
    const p = pos();
    if (r < 0.35) at(t, () => sfx.play('hit.ship', p));
    else if (r < 0.6) at(t, () => sfx.play('hit.rock', p));
    else if (r < 0.75) at(t, () => sfx.play('boom.rock', p, rnd(0.8, 2)));
    else if (r < 0.85) {
      at(t, () => sfx.play('weapon.missile', p));
      at(t + 700, () => sfx.play('boom.missile', pos()));
    } else if (r < 0.95) at(t, () => sfx.play('hit.shield', undefined, rnd(0.6, 1.5)));
    else at(t, () => sfx.play('bump', undefined, rnd(0.5, 1.5)));
  }
  at(2600, () => sfx.play('boom.ship', pos(0.8), 1));
  at(5400, () => sfx.play('boom.ship', pos(1), 1.5));
  at(6200, () => sfx.play('hit.shieldDown'));
  at(T, () => {
    for (const v of loops) v.stop();
    battling = false;
  });
}

// ---------- the event list ----------
const list = $('list');
const search = el('input', { type: 'text', placeholder: 'search...' });
search.oninput = renderList;
const listBody = el('div');
list.append(search, listBody);

function visibleIds(): string[] {
  const q = search.value.toLowerCase();
  return CATALOGUE.filter((e) => !q || `${e.id} ${e.name} ${e.when}`.toLowerCase().includes(q)).map((e) => e.id);
}

function renderList() {
  const ids = new Set(visibleIds());
  listBody.replaceChildren();
  for (const g of GROUPS) {
    const es = CATALOGUE.filter((e) => e.group === g && ids.has(e.id));
    if (!es.length) continue;
    listBody.append(el('h2', {}, g));
    for (const e of es) {
      const b = bank[e.id];
      const n = b?.candidates.length ?? 0;
      const c = el('span', { cls: `c ${n === 0 ? 'none' : b.pick >= 0 ? 'picked' : ''}` }, n === 0 ? 'no sound' : `${n} · ${b.pick >= 0 ? `★${b.pick + 1}` : 'none chosen'}`);
      const row = el('div', { cls: `ev${e.id === selId ? ' sel' : ''}${e.wired ? '' : ' unwired'}`, title: `${e.id}: ${e.when}${e.wired ? '' : ' (not in the game yet)'}` }, el('span', { cls: 'n' }, e.name), e.loop ? el('span', { cls: 'l' }, 'LOOP') : '', c);
      row.onclick = () => select(e.id);
      listBody.append(row);
    }
  }
}

function select(id: string) {
  stopLoop();
  selId = id;
  selCand = Math.max(0, bank[id]?.pick ?? 0);
  renderAll();
  listBody.querySelector('.ev.sel')?.scrollIntoView({ block: 'nearest' });
}

// ---------- the candidates ----------
const cands = $('cands');
const entry = () => (bank[selId] ??= { pick: -1, candidates: [] });
const cand = (): Candidate | undefined => bank[selId]?.candidates[selCand];

function changed(redraw = true) {
  setDirty(true);
  if (redraw) renderCands();
  renderList();
}

function renderCands() {
  const e = ENTRY[selId];
  const b = bank[selId];
  cands.replaceChildren();
  const hear = e.hear === 'ui' ? 'yours / the interface (not placed)' : `out to ${e.hear} screens`;
  cands.append(
    el('h2', {}, e.name),
    el(
      'div',
      { cls: 'meta' },
      el('b', {}, e.id),
      el('br'),
      `${e.when}.`,
      el('br'),
      `Heard: ${hear}${e.loop ? ' · LOOP' : ''}${e.k ? ` · size k: ${e.k}` : ''}`,
      el('br'),
      e.wired ? '' : el('span', { cls: 'unhooked' }, 'Not hooked into the game yet.'),
    ),
  );
  b?.candidates.forEach((c, i) => {
    const pick = el('span', { cls: `pick${b.pick === i ? ' on' : ''}`, title: 'The one the game uses', textContent: b.pick === i ? '★' : '☆' });
    pick.onclick = (ev) => {
      ev.stopPropagation();
      b.pick = b.pick === i ? -1 : i;
      changed();
    };
    const name = el('input', { type: 'text', value: c.name });
    name.onchange = () => {
      c.name = name.value;
      changed(false);
    };
    const playing = loopOf === c;
    const bPlay = el('button', { textContent: isLoop(selId) ? (playing ? '■' : '▶ hold') : '▶', title: isLoop(selId) ? 'Start / stop the loop' : 'Play (SPACE)' });
    bPlay.onclick = (ev) => {
      ev.stopPropagation();
      selCand = i;
      play(c);
      renderEdit();
    };
    const bVar = el('button', { textContent: '×5', title: 'Play it 5 times, to hear the variation' });
    bVar.onclick = (ev) => {
      ev.stopPropagation();
      playVariations(c);
    };
    const bDup = el('button', { textContent: '⧉', title: 'Duplicate' });
    bDup.onclick = (ev) => {
      ev.stopPropagation();
      b.candidates.splice(i + 1, 0, { name: `${c.name} 2`, def: clone(c.def) });
      selCand = i + 1;
      changed();
      renderEdit();
    };
    const bDel = el('button', { textContent: '✕', title: 'Delete' });
    bDel.onclick = (ev) => {
      ev.stopPropagation();
      if (!confirm(`Delete "${c.name}"?`)) return;
      if (loopOf === c) stopLoop();
      b.candidates.splice(i, 1);
      if (b.pick === i) b.pick = -1;
      else if (b.pick > i) b.pick--;
      selCand = Math.min(selCand, b.candidates.length - 1);
      changed();
      renderEdit();
    };
    const wave = el('canvas');
    wave.onclick = () => play(c);
    drawWave(wave, c.def, isLoop(selId));
    const box = el('div', { cls: `cand${i === selCand ? ' sel' : ''}` }, el('div', { cls: 'row' }, pick, el('span', {}, `${i + 1}.`), name, bPlay, bVar, bDup, bDel), wave);
    box.onclick = () => {
      if (selCand === i) return;
      selCand = i;
      renderCands();
      renderEdit();
    };
    cands.append(box);
  });
  if (!b?.candidates.length) cands.append(el('p', { cls: 'help' }, 'No sounds yet: start one from blank, or from any other sound.'));

  // Making more.
  const tools = el('div', { cls: 'tools' });
  const bNew = el('button', { textContent: '+ blank' });
  bNew.onclick = () => addCand({ name: 'New', def: { layers: [{ wave: 'square', freq: 440, decay: 0.2, vol: 0.3 }] } });
  const bMut = el('button', { textContent: '+ mutate', title: 'A random variation on the selected sound' });
  bMut.onclick = () => {
    const c = cand();
    if (c) addCand({ name: `${c.name} ~`, def: mutate(c.def) }, true);
  };
  const from = el('select');
  from.append(el('option', { value: '', textContent: '+ copy from...' }));
  for (const ev of CATALOGUE) {
    for (const [i, c] of (bank[ev.id]?.candidates ?? []).entries()) from.append(el('option', { value: `${ev.id}|${i}`, textContent: `${ev.name}: ${c.name}` }));
  }
  from.onchange = () => {
    const [id, i] = from.value.split('|');
    const c = bank[id]?.candidates[Number(i)];
    if (c) addCand({ name: c.name, def: clone(c.def) }, true);
  };
  tools.append(bNew, bMut, from);
  cands.append(tools);

  if (isLoop(selId)) {
    cands.append(el('h2', {}, 'Loop test'));
    cands.append(field('level', 0, 1.5, 0.05, () => loopCtl.level, (v) => ((loopCtl.level = v), updateLoop())));
    cands.append(field('pitch (st)', -12, 12, 0.5, () => loopCtl.pitch, (v) => ((loopCtl.pitch = v), updateLoop())));
    cands.append(el('p', { cls: 'hint' }, 'The game sets the level (and for some, the pitch) as it goes: thrust, beam strength, strain...'));
  }
  const auto = el('input', { type: 'checkbox', checked: autoplay });
  auto.onchange = () => (autoplay = auto.checked);
  cands.append(el('h2', {}, 'Options'), el('label', { cls: 'hint' }, auto, ' play on every change'));
  cands.append(
    el(
      'p',
      { cls: 'help' },
      'SPACE plays the selected sound, UP / DOWN moves through the events. ★ marks the one the game uses (none: silent). ' +
        'SIZE, DISTANCE and SIDE (top) play it as the game would: a bigger rock, a fight across the screen. SAVE TO GAME writes them all into the game.',
    ),
  );
}

function addCand(c: Candidate, play_ = false) {
  const b = entry();
  b.candidates.push(c);
  selCand = b.candidates.length - 1;
  if (b.pick < 0) b.pick = selCand;
  changed();
  renderEdit();
  if (play_) play(c);
}

/** A random variation: pitches, lengths, filters and volumes nudged. */
function mutate(d: SoundDef): SoundDef {
  const m = clone(d);
  const st = () => Math.pow(2, rnd(-4, 4) / 12);
  for (const l of m.layers) {
    const p = st();
    l.freq = Math.round(l.freq * p);
    if (l.to !== undefined) l.to = Math.round(l.to * p * st());
    l.decay = +(l.decay * rnd(0.7, 1.4)).toFixed(3);
    if (l.hold) l.hold = +(l.hold * rnd(0.7, 1.4)).toFixed(3);
    l.vol = +(l.vol * rnd(0.8, 1.2)).toFixed(3);
    if (l.filter) l.filter.f = Math.round(l.filter.f * st());
    if (l.vib) l.vib.rate = +(l.vib.rate * rnd(0.7, 1.4)).toFixed(2);
    if (l.trem) l.trem.rate = +(l.trem.rate * rnd(0.7, 1.4)).toFixed(2);
    if (Math.random() < 0.2) {
      const fam: Wave[][] = [
        ['sine', 'triangle'],
        ['square', 'pulse', 'saw'],
        ['noise', 'hiss'],
      ];
      const f = fam.find((x) => x.includes(l.wave));
      if (f) l.wave = f[Math.floor(Math.random() * f.length)];
      if (l.wave === 'pulse') l.duty ??= 0.25;
    }
  }
  return m;
}

// ---------- the waveform ----------
const waves = new Map<string, Promise<Float32Array>>();
function drawWave(c: HTMLCanvasElement, def: SoundDef, loop: boolean) {
  const key = JSON.stringify(def) + loop;
  let p = waves.get(key);
  if (!p) {
    p = render(def, loop);
    waves.set(key, p);
  }
  void p.then((data) => {
    const w = (c.width = c.clientWidth * devicePixelRatio || 300);
    const h = (c.height = 34 * devicePixelRatio);
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#39f6ff';
    const per = data.length / w;
    for (let x = 0; x < w; x++) {
      let lo = 0;
      let hi = 0;
      for (let i = Math.floor(x * per); i < Math.floor((x + 1) * per); i++) {
        lo = Math.min(lo, data[i]);
        hi = Math.max(hi, data[i]);
      }
      g.fillRect(x, h / 2 - hi * h * 0.48, 1, Math.max(1, (hi - lo) * h * 0.48));
    }
  });
}

async function render(def: SoundDef, loop: boolean): Promise<Float32Array> {
  const secs = loop ? 1.5 : Math.min(4, Synth.length(def) + 0.2);
  const ctx = new OfflineAudioContext(1, Math.ceil(secs * 22050), 22050);
  const s = new Synth(ctx, ctx.destination);
  const v = s.play(loop ? { ...def, loop: true, vary: {} } : { ...def, vary: {} });
  if (loop) v.set(1);
  const buf = await ctx.startRendering();
  return buf.getChannelData(0);
}

// ---------- the editor ----------
const edit = $('edit');
let auditionTimer = 0;

function edited() {
  setDirty(true);
  const c = cand();
  if (!c) return;
  // Redraw this one's waveform; play it (a moment after the last change).
  const box = cands.querySelectorAll('.cand')[selCand];
  const canvas = box?.querySelector('canvas');
  if (canvas) drawWave(canvas, c.def, isLoop(selId));
  if (isLoop(selId) && loopOf === c) {
    clearTimeout(auditionTimer);
    auditionTimer = window.setTimeout(() => {
      stopLoop();
      play(c);
    }, 250);
    return;
  }
  if (!autoplay || isLoop(selId)) return;
  clearTimeout(auditionTimer);
  auditionTimer = window.setTimeout(() => play(c), 250);
}

/** A number: a slider and a box. `log`: the slider goes in octaves (for Hz). */
function field(label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void, log = false): HTMLElement {
  const range = el('input', { type: 'range', min: '0', max: '1000', step: '1' });
  const box = el('input', { type: 'number', step: String(step) });
  const toSlider = (v: number) => (log ? (Math.log(Math.max(min, v) / min) / Math.log(max / min)) * 1000 : ((v - min) / (max - min)) * 1000);
  const fromSlider = (s: number) => (log ? min * Math.pow(max / min, s / 1000) : min + ((max - min) * s) / 1000);
  const tidy = (v: number) => Number((Math.round(v / step) * step).toFixed(4));
  const show = () => {
    const v = get();
    range.value = String(toSlider(v));
    box.value = String(v);
  };
  range.oninput = () => {
    const v = tidy(fromSlider(Number(range.value)));
    box.value = String(v);
    set(v);
    edited();
  };
  box.onchange = () => {
    const v = Number(box.value);
    if (!Number.isFinite(v)) return show();
    range.value = String(toSlider(v));
    set(v);
    edited();
  };
  show();
  return el('div', { cls: 'f' }, el('span', {}, label), range, box);
}

function choice<T extends string>(label: string, options: readonly T[], get: () => T, set: (v: T) => void): HTMLElement {
  const s = el('select');
  for (const o of options) s.append(el('option', { value: o, textContent: o }));
  s.value = get();
  s.onchange = () => {
    set(s.value as T);
    edited();
    renderEdit();
  };
  return el('div', { cls: 'f' }, el('span', {}, label), s, el('span'));
}

/** An optional part (a filter, a wobble...): ticked, it's there. */
function optional<T>(label: string, has: () => boolean, make: () => T, drop: () => void, build: (box: HTMLElement) => void): HTMLElement {
  const tick = el('input', { type: 'checkbox', checked: has() });
  const box = el('div', { cls: `opt${has() ? '' : ' off'}` }, el('label', {}, tick, label));
  tick.onchange = () => {
    if (tick.checked) make();
    else drop();
    edited();
    renderEdit();
  };
  if (has()) build(box);
  return box;
}

const WAVES: readonly Wave[] = ['sine', 'triangle', 'square', 'pulse', 'saw', 'noise', 'hiss', 'rumble'];
const SHAPES: readonly Shape[] = ['sine', 'triangle', 'square', 'sawtooth'];

function renderEdit() {
  edit.replaceChildren();
  const c = cand();
  if (!c) {
    edit.append(el('p', { cls: 'help' }, 'Pick or make a sound to edit it.'));
    return;
  }
  const d = c.def;
  edit.append(el('h2', {}, `Editing: ${c.name}`));

  // The whole sound.
  const all = el('div', { cls: 'card' }, el('div', { cls: 'top' }, el('span', {}, 'WHOLE SOUND')));
  all.append(field('volume', 0, 2, 0.01, () => d.vol ?? 1, (v) => (d.vol = v)));
  all.append(field('space', 0, 1, 0.01, () => d.space ?? 0, (v) => (d.space = v || undefined)));
  all.append(field('drive', 0, 1, 0.01, () => d.drive ?? 0, (v) => (d.drive = v || undefined)));
  if (isLoop(selId)) all.append(field('fade out s', 0, 3, 0.01, () => d.release ?? 0, (v) => (d.release = v || undefined)));
  all.append(
    optional('variation each play', () => !!d.vary, () => (d.vary = { pitch: 1, time: 0.1, vol: 0.1 }), () => delete d.vary, (box) => {
      const v = d.vary!;
      box.append(field('pitch ±st', 0, 12, 0.1, () => v.pitch ?? 0, (x) => (v.pitch = x)));
      box.append(field('length ±', 0, 0.8, 0.01, () => v.time ?? 0, (x) => (v.time = x)));
      box.append(field('volume ±', 0, 0.8, 0.01, () => v.vol ?? 0, (x) => (v.vol = x)));
      box.append(field('glide ±st', 0, 12, 0.1, () => v.glide ?? 0, (x) => (v.glide = x)));
    }),
  );
  all.append(
    optional('size (k) changes it', () => !!d.size, () => (d.size = { pitch: 0.5, time: 0.5, vol: 0.3 }), () => delete d.size, (box) => {
      const s = d.size!;
      box.append(el('p', { cls: 'hint' }, 'Bigger k: pitch × k^-pitch (so lower), length × k^length, volume × k^volume. Try SIZE k at the top.'));
      box.append(field('pitch', -2, 2, 0.05, () => s.pitch ?? 0, (x) => (s.pitch = x)));
      box.append(field('length', -2, 2, 0.05, () => s.time ?? 0, (x) => (s.time = x)));
      box.append(field('volume', -2, 2, 0.05, () => s.vol ?? 0, (x) => (s.vol = x)));
    }),
  );
  all.append(
    optional('echo', () => !!d.echo, () => (d.echo = { time: 0.1, feedback: 0.35, mix: 0.35 }), () => delete d.echo, (box) => {
      const e = d.echo!;
      box.append(field('delay s', 0.01, 1, 0.005, () => e.time, (x) => (e.time = x)));
      box.append(field('feedback', 0, 0.9, 0.01, () => e.feedback, (x) => (e.feedback = x)));
      box.append(field('mix', 0, 1, 0.01, () => e.mix, (x) => (e.mix = x)));
    }),
  );
  edit.append(all);

  // The layers.
  d.layers.forEach((l, i) => edit.append(layerCard(d, l, i)));
  const add = el('button', { textContent: '+ layer' });
  add.onclick = () => {
    d.layers.push({ wave: 'sine', freq: 220, decay: 0.2, vol: 0.3 });
    edited();
    renderEdit();
  };
  edit.append(el('div', { cls: 'tools' }, add));

  // As text (to copy, or paste one in).
  const ta = el('textarea', { value: JSON.stringify(d, null, 1) });
  const apply = el('button', { textContent: 'apply text' });
  apply.onclick = () => {
    try {
      c.def = JSON.parse(ta.value);
      edited();
      renderEdit();
    } catch (e) {
      alert(String(e));
    }
  };
  edit.append(el('h2', {}, 'As text'), ta, el('div', { cls: 'tools' }, apply));
}

function layerCard(d: SoundDef, l: Layer, i: number): HTMLElement {
  const tone = !['noise', 'hiss', 'rumble'].includes(l.wave);
  const solo = el('button', { textContent: '▶ solo', title: 'Play just this layer' });
  solo.onclick = () => sfx.preview(selId, { ...d, layers: [{ ...l, at: 0 }] }, testAt(ENTRY[selId]), Number(kIn.value));
  const dup = el('button', { textContent: '⧉' });
  dup.onclick = () => {
    d.layers.splice(i + 1, 0, clone(l));
    edited();
    renderEdit();
  };
  const del = el('button', { textContent: '✕' });
  del.onclick = () => {
    d.layers.splice(i, 1);
    edited();
    renderEdit();
  };
  const card = el('div', { cls: 'card' }, el('div', { cls: 'top' }, el('span', {}, `LAYER ${i + 1}`), el('span', { cls: 'sp' }), solo, dup, del));
  card.append(choice('wave', WAVES, () => l.wave, (v) => (l.wave = v)));
  if (l.wave === 'pulse') card.append(field('duty', 0.05, 0.5, 0.01, () => l.duty ?? 0.25, (v) => (l.duty = v)));
  if (l.wave !== 'hiss' && l.wave !== 'rumble') {
    card.append(field(tone ? 'pitch Hz' : 'grain Hz', 20, 16000, 1, () => l.freq, (v) => (l.freq = v), true));
    card.append(optional('sweep to', () => l.to !== undefined, () => (l.to = l.freq / 2), () => delete l.to, (box) => box.append(field('to Hz', 20, 16000, 1, () => l.to!, (v) => (l.to = v), true))));
  }
  card.append(field('starts at s', 0, 2, 0.005, () => l.at ?? 0, (v) => (l.at = v || undefined)));
  card.append(field('attack s', 0, 2, 0.001, () => l.attack ?? 0, (v) => (l.attack = v || undefined)));
  card.append(field('hold s', 0, 3, 0.005, () => l.hold ?? 0, (v) => (l.hold = v || undefined)));
  card.append(field('decay s', 0.005, 4, 0.005, () => l.decay, (v) => (l.decay = v)));
  card.append(field('volume', 0, 1.5, 0.01, () => l.vol, (v) => (l.vol = v)));
  card.append(
    optional('filter', () => !!l.filter, () => (l.filter = { type: 'lowpass', f: 2000 }), () => delete l.filter, (box) => {
      const f = l.filter!;
      box.append(choice('type', ['lowpass', 'highpass', 'bandpass'] as const, () => f.type, (v) => (f.type = v)));
      box.append(field('Hz', 20, 18000, 1, () => f.f, (v) => (f.f = v), true));
      box.append(optional('sweep to', () => f.to !== undefined, () => (f.to = f.f / 2), () => delete f.to, (b2) => b2.append(field('to Hz', 20, 18000, 1, () => f.to!, (v) => (f.to = v), true))));
      box.append(field('resonance', 0.1, 20, 0.1, () => f.q ?? 1, (v) => (f.q = v)));
    }),
  );
  card.append(
    optional('pitch wobble', () => !!l.vib, () => (l.vib = { rate: 6, depth: 0.5 }), () => delete l.vib, (box) => {
      const v = l.vib!;
      box.append(field('rate Hz', 0.1, 80, 0.1, () => v.rate, (x) => (v.rate = x), true));
      box.append(field('depth st', 0, 12, 0.1, () => v.depth, (x) => (v.depth = x)));
      box.append(choice('shape', SHAPES, () => v.shape ?? 'sine', (x) => (v.shape = x)));
    }),
  );
  card.append(
    optional('volume wobble', () => !!l.trem, () => (l.trem = { rate: 8, depth: 0.5 }), () => delete l.trem, (box) => {
      const v = l.trem!;
      box.append(field('rate Hz', 0.1, 80, 0.1, () => v.rate, (x) => (v.rate = x), true));
      box.append(field('depth', 0, 1, 0.01, () => v.depth, (x) => (v.depth = x)));
      box.append(choice('shape', SHAPES, () => v.shape ?? 'sine', (x) => (v.shape = x)));
    }),
  );
  if (l.wave !== 'hiss' && l.wave !== 'rumble')
    card.append(
      optional('arpeggio', () => !!l.arp, () => (l.arp = { steps: [0, 4, 7, 12], rate: 16 }), () => delete l.arp, (box) => {
        const a = l.arp!;
        const steps = el('input', { type: 'text', value: a.steps.join(' ') });
        steps.onchange = () => {
          a.steps = steps.value.split(/[\s,]+/).filter(Boolean).map(Number).filter(Number.isFinite);
          edited();
        };
        box.append(el('div', { cls: 'f' }, el('span', {}, 'semitones'), steps, el('span')));
        box.append(field('steps / s', 1, 60, 0.5, () => a.rate, (x) => (a.rate = x)));
      }),
    );
  card.append(optional('bit-crush', () => !!l.crush, () => (l.crush = 8), () => delete l.crush, (box) => box.append(field('levels', 2, 32, 1, () => l.crush!, (v) => (l.crush = v)))));
  card.append(
    optional('repeat', () => !!l.repeat, () => (l.repeat = { n: 3, every: 0.1 }), () => delete l.repeat, (box) => {
      const r = l.repeat!;
      box.append(field('times', 1, 16, 1, () => r.n, (v) => (r.n = v)));
      box.append(field('every s', 0.01, 1, 0.005, () => r.every, (v) => (r.every = v)));
      box.append(field('each × vol', 0.1, 1, 0.01, () => r.fade ?? 1, (v) => (r.fade = v)));
    }),
  );
  return card;
}

function renderAll() {
  renderList();
  renderCands();
  renderEdit();
}

renderAll();
