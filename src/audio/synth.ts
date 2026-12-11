// The sound synthesiser (docs/SOUND.md): every sound is made live from a handful of numbers, on the browser's
// own audio (Web Audio), so there are no sound files. A sound is a few layers (a tone, a noise, a thump...), each
// with a pitch sweep, a volume envelope, an optional filter and wobble. 8-bit at heart (square and pulse waves,
// stepped noise, a bit-crusher), with filters, stereo and a touch of space to fill it out.
// Variation is built in: each play nudges the pitch, length and volume within the sound's `vary` ranges.

export type Wave = 'sine' | 'triangle' | 'square' | 'pulse' | 'saw' | 'noise' | 'hiss' | 'rumble';
export type Shape = 'sine' | 'square' | 'triangle' | 'sawtooth';

export interface Layer {
  /**
   * sine/triangle/square/saw: tones. pulse: a thin square (`duty`). noise: 8-bit stepped noise, pitched by `freq`
   * (a crunch: lower is rougher). hiss: smooth white noise. rumble: deep brown noise. (For hiss and rumble `freq`
   * does nothing: shape them with the filter.)
   */
  wave: Wave;
  /** Hz at the start. */
  freq: number;
  /** Hz at the end (a sweep over the layer's whole length). Omit for a steady pitch. */
  to?: number;
  /** Pulse width, 0.05..0.5 (pulse only). */
  duty?: number;
  /** Seconds after the sound starts before this layer does. */
  at?: number;
  /** Envelope, seconds: rise to full, hold there, then die away. A looping sound holds at full until stopped, then dies away over `decay`. */
  attack?: number;
  hold?: number;
  decay: number;
  /** 0..1. */
  vol: number;
  /** A filter, swept from `f` to `to` (Hz) over the layer's length. */
  filter?: { type: 'lowpass' | 'highpass' | 'bandpass'; f: number; to?: number; q?: number };
  /** Pitch wobble: `rate` Hz, `depth` semitones. A square wobble is a two-tone (a siren). */
  vib?: { rate: number; depth: number; shape?: Shape };
  /** Volume wobble: `rate` Hz, `depth` 0..1. */
  trem?: { rate: number; depth: number; shape?: Shape };
  /** Step the pitch through these semitones, `rate` steps a second (the classic 8-bit arpeggio). */
  arp?: { steps: number[]; rate: number };
  /** Bit-crusher: squash the wave to this many levels (2..32; lower is crunchier). */
  crush?: number;
  /** Play this layer `n` times, `every` seconds apart, each `fade` × as loud as the one before. */
  repeat?: { n: number; every: number; fade?: number };
}

export interface SoundDef {
  layers: Layer[];
  /** Overall volume, 0..1+. */
  vol?: number;
  /**
   * Each play varies by up to: ± semitones, ± fraction of the length, ± fraction of the volume; and `glide`: ±
   * semitones the whole sound drifts by over its length (each play at random, sometimes up, sometimes down).
   */
  vary?: { pitch?: number; time?: number; vol?: number; glide?: number };
  /**
   * How the size of the thing (`k`: 1 is normal, 2 is twice as big) changes it: pitch × k^-pitch, length × k^time,
   * volume × k^vol. So a big explosion is lower, longer and louder.
   */
  size?: { pitch?: number; time?: number; vol?: number };
  /** How much goes to the shared space echo, 0..1. */
  space?: number;
  /** Overdrive, 0..1: pushes it into the speaker, thicker and grittier (louder sounds distort more). */
  drive?: number;
  /** An echo of its own: delay (s), feedback (0..0.9), mix (0..1). */
  echo?: { time: number; feedback: number; mix: number };
  /** Holds until it's stopped (engines, beams, sirens, alarms). */
  loop?: boolean;
  /** A loop: seconds it takes to die away when its level drops or it stops (an engine winding down). */
  release?: number;
}

export interface PlayOpts {
  /** Size (see SoundDef.size). */
  k?: number;
  /** Volume, 0..1 (distance and the like). */
  gain?: number;
  /** -1 (left) .. 1 (right). */
  pan?: number;
  /** 0..1: how far away it is, which takes off the top end. */
  far?: number;
  /** Extra semitones. */
  pitch?: number;
  /** When to start (context time; default now). For rendering ahead of time (the highlights reel's sound). */
  when?: number;
}

/** A sound that's playing: loops are changed as they go and stopped; one-shots stop on their own. */
export interface Voice {
  /** When it ends (context time); Infinity for a loop until it's stopped. */
  end: number;
  /** For a loop: level (0..1+), pitch (semitones), and where it is. */
  set(level: number, pitch?: number, pan?: number, far?: number, when?: number): void;
  stop(when?: number): void;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** The audio graph's shared parts: noise buffers, pulse waves, the space echo. One per AudioContext. */
export class Synth {
  readonly out: GainNode;
  private space: GainNode;
  private noise: Record<'noise' | 'hiss' | 'rumble', AudioBuffer>;
  private pulses = new Map<number, PeriodicWave>();
  private crushers = new Map<number, Float32Array>();

  /** `offline`: rendering ahead of time (no clean-up timers: the render outruns the clock). */
  constructor(readonly ctx: BaseAudioContext, dest: AudioNode, private offline = false) {
    this.out = ctx.createGain();
    this.out.connect(dest);
    // The space: a short, dark, wide reverb, made from decaying noise.
    const verb = ctx.createConvolver();
    verb.buffer = this.impulse(1.6, 2.6);
    this.space = ctx.createGain();
    this.space.gain.value = 0.6;
    this.space.connect(verb);
    verb.connect(this.out);
    const sr = ctx.sampleRate;
    const len = sr * 2;
    // 8-bit noise: a new random level 4000 times a second, held (playbackRate sets its pitch).
    const noise = ctx.createBuffer(1, len, sr);
    const n = noise.getChannelData(0);
    const holdN = Math.max(1, Math.round(sr / 4000));
    for (let i = 0, v = 0; i < len; i++) n[i] = i % holdN === 0 ? (v = Math.random() * 2 - 1) : v;
    const hiss = ctx.createBuffer(1, len, sr);
    const h = hiss.getChannelData(0);
    for (let i = 0; i < len; i++) h[i] = Math.random() * 2 - 1;
    const rumble = ctx.createBuffer(1, len, sr);
    const r = rumble.getChannelData(0);
    for (let i = 0, last = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      r[i] = last * 3.5;
    }
    this.noise = { noise, hiss, rumble };
  }

  private impulse(secs: number, decay: number): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const len = Math.round(sr * secs);
    const b = this.ctx.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp += 0.25 * (Math.random() * 2 - 1 - lp); // darker than white
        d[i] = lp * Math.pow(1 - i / len, decay);
      }
    }
    return b;
  }

  private pulse(duty: number): PeriodicWave {
    const key = Math.round(duty * 100);
    let w = this.pulses.get(key);
    if (!w) {
      const n = 48;
      const re = new Float32Array(n);
      const im = new Float32Array(n);
      const d = key / 100;
      // A pulse that's high for `d` of each cycle: its Fourier series.
      for (let k = 1; k < n; k++) {
        re[k] = Math.sin(2 * Math.PI * k * d) / (k * Math.PI);
        im[k] = (1 - Math.cos(2 * Math.PI * k * d)) / (k * Math.PI);
      }
      w = this.ctx.createPeriodicWave(re, im);
      this.pulses.set(key, w);
    }
    return w;
  }

  private crushCurve(levels: number): Float32Array {
    const key = Math.max(2, Math.round(levels));
    let c = this.crushers.get(key);
    if (!c) {
      c = new Float32Array(1024);
      for (let i = 0; i < c.length; i++) {
        const x = (i / (c.length - 1)) * 2 - 1;
        c[i] = Math.round(((x + 1) / 2) * (key - 1)) / (key - 1) * 2 - 1;
      }
      this.crushers.set(key, c);
    }
    return c;
  }

  /** The length of a one-shot, in seconds (at normal size, with no variation). */
  static length(def: SoundDef): number {
    let end = 0;
    for (const l of def.layers) {
      const one = (l.attack ?? 0) + (l.hold ?? 0) + l.decay;
      const reps = l.repeat ? (l.repeat.n - 1) * l.repeat.every : 0;
      end = Math.max(end, (l.at ?? 0) + reps + one);
    }
    return end + (def.echo ? def.echo.time * 6 : 0);
  }

  /** Play a sound. Returns its voice (a loop keeps going until stopped). */
  play(def: SoundDef, o: PlayOpts = {}): Voice {
    const ctx = this.ctx;
    const t0 = o.when ?? ctx.currentTime + 0.005;
    const k = Math.max(0.05, o.k ?? 1);
    const v = def.vary ?? {};
    const sz = def.size ?? {};
    const semis = (o.pitch ?? 0) + rnd(-1, 1) * (v.pitch ?? 0) - 12 * Math.log2(k) * (sz.pitch ?? 0);
    const pm = Math.pow(2, semis / 12);
    /** This play's drift over each layer's length (vary.glide). */
    const gm = Math.pow(2, (rnd(-1, 1) * (v.glide ?? 0)) / 12);
    const tm = (1 + rnd(-1, 1) * (v.time ?? 0)) * Math.pow(k, sz.time ?? 0);
    const vm = (def.vol ?? 1) * (1 + rnd(-1, 1) * (v.vol ?? 0)) * Math.pow(k, sz.vol ?? 0) * (o.gain ?? 1);
    const loop = !!def.loop;

    // The voice: its layers mixed (and driven), its level, the distance filter, the pan, then out (and to the space).
    // (The drive comes before the level, so it shapes the sound the same however loud or far away it is.)
    const mix = ctx.createGain();
    const level = ctx.createGain();
    level.gain.value = loop ? 0 : vm;
    const far = ctx.createBiquadFilter();
    far.type = 'lowpass';
    far.frequency.value = farCut(o.far ?? 0);
    const pan = ctx.createStereoPanner();
    pan.pan.value = o.pan ?? 0;
    if (def.drive) {
      const ws = ctx.createWaveShaper();
      ws.curve = driveCurve(def.drive) as Float32Array<ArrayBuffer>;
      ws.oversample = '2x';
      mix.connect(ws).connect(level);
    } else mix.connect(level);
    level.connect(far).connect(pan).connect(this.out);
    if (def.space) {
      const send = ctx.createGain();
      send.gain.value = def.space;
      pan.connect(send).connect(this.space);
    }
    if (def.echo) {
      const d = ctx.createDelay(2);
      d.delayTime.value = def.echo.time * tm;
      const fb = ctx.createGain();
      fb.gain.value = Math.min(0.9, def.echo.feedback);
      const mix = ctx.createGain();
      mix.gain.value = def.echo.mix;
      level.connect(d);
      d.connect(fb).connect(d);
      d.connect(mix).connect(far);
    }

    const sources: (OscillatorNode | AudioBufferSourceNode)[] = [];
    /** The wobbles (not retuned with the pitch). */
    const lfos: OscillatorNode[] = [];
    const releases: { g: GainNode; decay: number }[] = [];
    let end = t0;
    for (const l of def.layers) {
      const reps = l.repeat?.n ?? 1;
      for (let r = 0; r < reps; r++) {
        const start = t0 + ((l.at ?? 0) + r * (l.repeat?.every ?? 0)) * tm;
        const a = (l.attack ?? 0.002) * tm;
        const h = (l.hold ?? 0) * tm;
        const d = Math.max(0.005, l.decay * tm);
        const len = a + h + d;
        const amp = l.vol * Math.pow(l.repeat?.fade ?? 1, r);
        const f0 = l.freq * pm;
        const f1 = (l.to ?? l.freq) * pm * gm;
        let src: OscillatorNode | AudioBufferSourceNode;
        let pitchParam: AudioParam;
        let hz: (f: number) => number;
        if (l.wave === 'noise' || l.wave === 'hiss' || l.wave === 'rumble') {
          const b = ctx.createBufferSource();
          b.buffer = this.noise[l.wave];
          b.loop = true;
          src = b;
          pitchParam = b.playbackRate;
          hz = l.wave === 'noise' ? (f) => f / 4000 : () => 1;
        } else {
          const osc = ctx.createOscillator();
          if (l.wave === 'pulse') osc.setPeriodicWave(this.pulse(l.duty ?? 0.25));
          else osc.type = l.wave === 'saw' ? 'sawtooth' : l.wave;
          src = osc;
          pitchParam = osc.frequency;
          hz = (f) => f;
        }
        pitchParam.setValueAtTime(hz(f0), start);
        if (l.arp && l.arp.steps.length) {
          const step = 1 / (l.arp.rate / tm);
          const n = loop ? 4000 : Math.ceil(len / step);
          for (let i = 0; i < n; i++) pitchParam.setValueAtTime(hz(f0 * Math.pow(2, l.arp.steps[i % l.arp.steps.length] / 12)), start + i * step);
        } else if (!loop && f1 !== f0) {
          if (f0 > 0 && f1 > 0) pitchParam.exponentialRampToValueAtTime(hz(f1), start + len);
          else pitchParam.linearRampToValueAtTime(hz(f1), start + len);
        }
        if (l.vib && l.vib.depth) {
          const lfo = ctx.createOscillator();
          lfo.type = l.vib.shape ?? 'sine';
          lfo.frequency.value = l.vib.rate;
          const g = ctx.createGain();
          g.gain.value = hz(f0) * (Math.pow(2, l.vib.depth / 12) - 1);
          lfo.connect(g).connect(pitchParam);
          lfo.start(start);
          lfos.push(lfo);
        }
        let node: AudioNode = src;
        if (l.crush) {
          const ws = ctx.createWaveShaper();
          ws.curve = this.crushCurve(l.crush) as Float32Array<ArrayBuffer>;
          node = node.connect(ws);
        }
        if (l.filter) {
          const f = ctx.createBiquadFilter();
          f.type = l.filter.type;
          f.Q.value = l.filter.q ?? 1;
          f.frequency.setValueAtTime(l.filter.f, start);
          if (!loop && l.filter.to !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(20, l.filter.to), start + len);
          node = node.connect(f);
        }
        const env = ctx.createGain();
        env.gain.setValueAtTime(0, start);
        env.gain.linearRampToValueAtTime(amp, start + a);
        if (!loop) {
          env.gain.setValueAtTime(amp, start + a + h);
          env.gain.exponentialRampToValueAtTime(0.0001, start + len);
        } else releases.push({ g: env, decay: d });
        node = node.connect(env);
        if (l.trem && l.trem.depth) {
          const t = ctx.createGain();
          t.gain.value = 1 - l.trem.depth / 2;
          const lfo = ctx.createOscillator();
          lfo.type = l.trem.shape ?? 'sine';
          lfo.frequency.value = l.trem.rate;
          const g = ctx.createGain();
          g.gain.value = l.trem.depth / 2;
          lfo.connect(g).connect(t.gain);
          lfo.start(start);
          lfos.push(lfo);
          node = node.connect(t);
        }
        node.connect(mix);
        if (src instanceof AudioBufferSourceNode) src.start(start, Math.random() * 1.9);
        else src.start(start);
        sources.push(src);
        end = Math.max(end, start + len);
      }
    }
    const tail = def.echo ? def.echo.time * tm * 8 : 0;
    const offline = this.offline;
    const cleanup = () => {
      mix.disconnect();
      level.disconnect();
      pan.disconnect();
    };
    if (!loop) {
      for (const s of [...sources, ...lfos]) s.stop(end + 0.02);
      if (!this.offline) setTimeout(cleanup, (end - ctx.currentTime + tail + 0.3) * 1000);
      return { end: end + tail, set() {}, stop: (when) => fadeOut(0.03, when) };
    }
    let stopped = false;
    let lastLevel = 0;
    // (setTargetAtTime gets ~95% of the way in 3 time constants.)
    const fall = Math.max(0.03, (def.release ?? 0) / 3);
    function fadeOut(secs: number, when?: number) {
      const now = Math.max(when ?? 0, ctx.currentTime);
      level.gain.cancelAndHoldAtTime(now);
      level.gain.linearRampToValueAtTime(0, now + secs);
      for (const s of [...sources, ...lfos]) s.stop(now + secs + 0.02);
      if (!offline) setTimeout(cleanup, (now - ctx.currentTime + secs + tail + 0.3) * 1000);
    }
    const voice: Voice = {
      end: Infinity,
      set(lv, pitch = 0, p, f, when) {
        if (stopped) return;
        const now = when ?? ctx.currentTime;
        const target = Math.max(0, lv) * vm;
        // Rising: quickly. Falling: over the release (an engine winds down rather than cutting out).
        level.gain.setTargetAtTime(target, now, target < lastLevel ? fall : 0.03);
        lastLevel = target;
        for (const s of sources) s.detune.setTargetAtTime(pitch * 100, now, 0.05);
        if (p !== undefined) pan.pan.setTargetAtTime(p, now, 0.05);
        if (f !== undefined) far.frequency.setTargetAtTime(farCut(f), now, 0.05);
      },
      stop(when) {
        if (stopped) return;
        stopped = true;
        voice.end = when ?? ctx.currentTime;
        const longest = Math.max(0.03, def.release ?? 0, ...releases.map((r) => r.decay * tm));
        fadeOut(longest, when);
      },
    };
    return voice;
  }
}

const drives = new Map<number, Float32Array>();
/** Soft clipping: a gentle squash at 0, harder towards 1. */
export function driveCurve(drive: number): Float32Array {
  const key = Math.round(drive * 100);
  let c = drives.get(key);
  if (!c) {
    const k = 1 + (key / 100) * 8;
    c = new Float32Array(2048);
    for (let i = 0; i < c.length; i++) {
      const x = (i / (c.length - 1)) * 2 - 1;
      c[i] = Math.tanh(k * x) / Math.tanh(k);
    }
    drives.set(key, c);
  }
  return c;
}

/** The distance filter's cutoff: far things lose their top end. */
function farCut(far: number): number {
  return 18000 * Math.pow(1200 / 18000, Math.min(1, Math.max(0, far)));
}
