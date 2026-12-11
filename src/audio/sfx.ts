// The game's sound engine (docs/SOUND.md): plays the chosen sound for each event in the catalogue, by where it is.
// Out in the world a sound fades, dulls and pans with its distance and side from your ship, and stops at its range
// (CATALOGUE `hear`). Loops (engines, beams, alarms) are held each frame with `hold` and stop when they aren't.
// Everything goes through a limiter, so a battle can be as loud and busy as it gets without breaking up.

import { CATALOGUE, ENTRY } from './catalogue';
import bankJson from './sounds.json';
import { Synth, driveCurve, type SoundDef, type Voice } from './synth';

export interface Candidate {
  name: string;
  def: SoundDef;
}
export interface SoundEntry {
  /** Which candidate the game uses (-1: none yet, silent). */
  pick: number;
  candidates: Candidate[];
}
export type SoundBank = Record<string, SoundEntry>;

export const BANK = bankJson as unknown as SoundBank;

/** The sound the game uses for an event, if one has been chosen. */
export function chosen(bank: SoundBank, id: string): SoundDef | undefined {
  const e = bank[id];
  return e && e.pick >= 0 ? e.candidates[e.pick]?.def : undefined;
}

interface Pos {
  x: number;
  y: number;
}

/** Where a sound is from the listener: dx, dy in world units (handles the wrap). */
export type Locate = (at: Pos) => Pos;

const MAX_VOICES = 64;
/** Within this many screen heights, a sound is at full volume. */
const NEAR = 0.15;
const VOLUME_KEY = 'deltav.volume';
const CABINET_KEY = 'deltav.cabinet';
const FALLOFF_KEY = 'deltav.falloff2';

export class Sfx {
  ctx: AudioContext | null = null;
  private synth: Synth | null = null;
  private master: GainNode | null = null;
  private voices = new Map<string, Voice[]>();
  private all: Voice[] = [];
  private loops = new Map<string, { id: string; voice: Voice; held: boolean }>();
  /** Master volume 0..1 (kept in the browser). */
  private vol = Number(localStorage.getItem(VOLUME_KEY) ?? 0.7);
  muted = false;
  /**
   * How steeply a sound fades with distance [PROPOSED]: full volume close by (within NEAR screens), then
   * (1 - how far out it is towards its range)^falloff. Higher is steeper: 1 is a straight fade, 5 drops away fast.
   * (Raised from 3 on 2026-12-11, "the drop off over distance should be greater"; a new key, so the old saved
   * setting doesn't hold it back.)
   */
  falloff = Number(localStorage.getItem(FALLOFF_KEY) ?? 5);
  /** The arcade cabinet (see start): on, and how hard it's driven (0..1). */
  private cab = { on: localStorage.getItem(CABINET_KEY) !== 'off', dry: null as GainNode | null, wet: null as GainNode | null };
  /** Recording the highlights reel (startOffline). */
  private offline: { ctx: OfflineAudioContext; clock: () => number | null; last: number } | null = null;

  constructor(
    public bank: SoundBank,
    /** Where things are from the listener. */
    public locate: Locate | null = null,
    /** A screen height in world units (CATALOGUE ranges are in screens). */
    public screen = () => 1250,
  ) {}

  get volume(): number {
    return this.vol;
  }
  set volume(v: number) {
    this.vol = Math.max(0, Math.min(1, v));
    localStorage.setItem(VOLUME_KEY, String(this.vol));
    this.applyVolume();
  }

  private applyVolume(): void {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol, this.ctx.currentTime, 0.02);
  }

  /** Through the arcade cabinet's speaker, or clean. */
  get cabinet(): boolean {
    return this.cab.on;
  }
  set cabinet(on: boolean) {
    this.cab.on = on;
    localStorage.setItem(CABINET_KEY, on ? 'on' : 'off');
    if (this.cab.wet && this.cab.dry) {
      this.cab.wet.gain.value = on ? 1 : 0;
      this.cab.dry.gain.value = on ? 0 : 1;
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.applyVolume();
  }

  /** Browsers only allow sound after a key press or click: call this from one. */
  start(): void {
    if (!this.ctx) {
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      this.ctx = ctx;
      this.synth = new Synth(ctx, this.speaker(ctx));
      this.applyVolume();
      this.cabinet = this.cab.on;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /**
   * The output stage: the master volume, the arcade cabinet (or clean), and a limiter. Returns where sounds go in.
   * The arcade cabinet: everything through a boxy little speaker. A boomy low end (the cabinet's resonance), a bump
   * of grit in the upper mids, the top end rolled off, and a gentle overdrive.
   */
  private speaker(ctx: BaseAudioContext): GainNode {
    // A safety limiter: it only catches peaks. (The browser's compressor adds make-up gain by how hard it
    // compresses, so a low threshold lifts every quiet sound and flattens the mix: distance and dynamics lost.)
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.15;
    limiter.connect(ctx.destination);
    const master = ctx.createGain();
    const filter = (type: BiquadFilterType, f: number, q: number, gain = 0) => {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      b.gain.value = gain;
      return b;
    };
    const push = ctx.createGain();
    push.gain.value = 1.6;
    const clip = ctx.createWaveShaper();
    clip.curve = driveCurve(0.25) as Float32Array<ArrayBuffer>;
    clip.oversample = '2x';
    const back = ctx.createGain();
    back.gain.value = 0.7;
    this.cab.wet = ctx.createGain();
    this.cab.dry = ctx.createGain();
    master
      .connect(filter('highpass', 32, 0.7))
      .connect(filter('peaking', 95, 0.9, 6))
      .connect(filter('peaking', 450, 1.2, 2))
      .connect(filter('peaking', 2600, 1, 2.5))
      .connect(push)
      .connect(clip)
      .connect(filter('lowpass', 7500, 0.6))
      .connect(back)
      .connect(this.cab.wet)
      .connect(limiter);
    master.connect(this.cab.dry).connect(limiter);
    this.master = master;
    return master;
  }

  /**
   * Recording the highlights reel: from now on every sound is scheduled into an offline render instead of played,
   * at `clock()` seconds (the video's time; null while the recorder skips ahead, when nothing is heard). Up to
   * `seconds` long. `finishOffline` renders it.
   */
  startOffline(seconds: number, clock: () => number | null): void {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * 44100), 44100);
    this.offline = { ctx, clock, last: 0 };
    this.voices.clear();
    this.all = [];
    this.loops.clear();
    this.synth = new Synth(ctx, this.speaker(ctx), true);
    this.master!.gain.value = 0.8;
    this.cabinet = this.cab.on;
  }

  /** Renders the recording: its left and right channels, `seconds` long. */
  async finishOffline(seconds: number): Promise<[Float32Array, Float32Array]> {
    const o = this.offline!;
    for (const l of this.loops.values()) l.voice.stop(o.last);
    this.loops.clear();
    const buf = await o.ctx.startRendering();
    this.offline = null;
    this.synth = null;
    const n = Math.min(buf.length, Math.round(seconds * 44100));
    return [buf.getChannelData(0).slice(0, n), buf.getChannelData(1).slice(0, n)];
  }

  /** The time sounds are scheduled at: now, or (recording) the video's time; null while recording skips ahead. */
  private now(): number | null {
    if (!this.offline) return this.ctx?.currentTime ?? 0;
    const t = this.offline.clock();
    if (t !== null) this.offline.last = t;
    return t;
  }

  get running(): boolean {
    return !!this.offline || this.ctx?.state === 'running';
  }

  setFalloff(f: number): void {
    this.falloff = f;
    localStorage.setItem(FALLOFF_KEY, String(f));
  }

  /** Gain, pan and distance (0..1) for event `id` at `at`; null if it's out of earshot. */
  place(id: string, at?: Pos): { gain: number; pan: number; far: number } | null {
    const e = ENTRY[id];
    if (!at || !e || e.hear === 'ui' || !this.locate) return { gain: 1, pan: 0, far: 0 };
    const d = this.locate(at);
    const dist = Math.hypot(d.x, d.y);
    const screen = this.screen();
    const range = e.hear * screen;
    if (dist >= range) return null;
    const near = Math.min(range * 0.5, screen * NEAR);
    const gain = dist <= near ? 1 : Math.pow((range - dist) / (range - near), this.falloff);
    const pan = Math.max(-1, Math.min(1, d.x / (screen * 0.9))) * 0.85;
    return { gain, pan, far: dist / range };
  }

  /** Play an event's sound (if it has one) at `at` (world position; omit for your own and the interface's), `k` its size. */
  play(id: string, at?: Pos, k = 1, def = chosen(this.bank, id)): void {
    if (!this.synth || !def || !this.running) return;
    const now = this.now();
    if (now === null) return;
    const p = this.place(id, at);
    if (!p || p.gain < 0.01) return;
    this.prune(now);
    // Too many of this sound (or of everything) at once: the oldest goes.
    const mine = this.voices.get(id) ?? [];
    const cap = ENTRY[id]?.voices ?? 6;
    while (mine.length >= cap) mine.shift()!.stop(now);
    while (this.all.length >= MAX_VOICES) this.all.shift()!.stop(now);
    const v = this.synth.play(def, { k, gain: p.gain, pan: p.pan, far: p.far, when: this.offline ? now : undefined });
    mine.push(v);
    this.voices.set(id, mine);
    this.all.push(v);
  }

  /**
   * The sound lab: play `def` as event `id` would be (placed at `at`, size `k`), whatever's chosen for it. A loop keeps
   * going until its voice is stopped (set its level with `voice.set`).
   */
  preview(id: string, def: SoundDef, at?: Pos, k = 1): Voice | null {
    if (!this.synth) return null;
    const p = this.place(id, at);
    if (!p) return null;
    const v = this.synth.play(def, { k, gain: p.gain, pan: p.pan, far: p.far });
    if (def.loop) v.set(1, 0, p.pan, p.far);
    else this.all.push(v);
    return v;
  }

  private prune(now: number): void {
    this.all = this.all.filter((v) => v.end > now);
    for (const [id, vs] of this.voices) this.voices.set(id, vs.filter((v) => v.end > now));
  }

  /**
   * Keep a loop going this frame (`key` tells apart several of the same sound), at `level` (0 is silent but kept),
   * `pitch` semitones, at `at`. Loops not held in a frame stop at `endFrame`.
   */
  hold(key: string, id: string, level: number, at?: Pos, pitch = 0): void {
    if (!this.synth || !this.running) return;
    const now = this.now();
    if (now === null) return;
    const when = this.offline ? now : undefined;
    const def = chosen(this.bank, id);
    let l = this.loops.get(key);
    if (l && l.id !== id) {
      l.voice.stop(when);
      l = undefined;
    }
    if (!def) return;
    const p = this.place(id, at);
    if (!l) {
      if (!p || level <= 0.001) return;
      l = { id, voice: this.synth.play({ ...def, loop: true }, { when }), held: true };
      this.loops.set(key, l);
    }
    l.held = true;
    l.voice.set(p ? level * p.gain : 0, pitch, p?.pan, p?.far, when);
  }

  /** Stops the loops that weren't held this frame. */
  endFrame(): void {
    for (const [key, l] of this.loops) {
      if (l.held) l.held = false;
      else {
        l.voice.stop(this.offline ? this.offline.last : undefined);
        this.loops.delete(key);
      }
    }
  }

  /** Stop every loop now (paused, or the sounds changed). */
  silence(): void {
    for (const l of this.loops.values()) l.voice.stop(this.offline ? this.offline.last : undefined);
    this.loops.clear();
  }
}

/** Every event the catalogue lists (for checks). */
export const EVENT_IDS = CATALOGUE.map((e) => e.id);
