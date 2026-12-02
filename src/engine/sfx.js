// Procedural sound effects. DOM-free: renders a named sound to mono Float32 samples,
// deterministically from (name, variant). Runs in the page (through audio.js) and in Node
// (tools/sfx.mjs writes every sound to WAV and measures it).
//
// Each sound layers a few sfxr-style voices: an oscillator or noise source, an
// attack/hold/decay envelope, a pitch slide or drop, vibrato and tremolo, a state-variable
// filter with a sweep, and a little drive. A post chain then removes DC, sets the sound's
// loudness from its category table, soft-limits peaks under -1 dBFS and fades the last 5 ms.
//
// Variation: each variant seed nudges pitch by up to +-4 % and filter cutoffs by up to
// +-12 %, and reshuffles any random grains (debris, coins, rattles), so repeats differ.

import { createRng, hashInts, hashString } from './rng.js';

const TAU = Math.PI * 2;
const CEIL = 0.89;          // -1 dBFS
const KNEE = 0.5;           // soft limiter starts here
const FADE = 0.005;         // forced fade at the end, seconds

// sine lookup table with linear interpolation (far faster than Math.sin, error ~3e-7)
const SIN_N = 4096;
const SIN = new Float32Array(SIN_N + 1);
for (let i = 0; i <= SIN_N; i++) SIN[i] = Math.sin(TAU * i / SIN_N);
/** sin(2 pi p) for p in [0, 1) */
function sin01(p) {
  const x = p * SIN_N, i = x | 0;
  return SIN[i] + (SIN[i + 1] - SIN[i]) * (x - i);
}

/**
 * @typedef {Object} VoiceOpts
 * @property {number} [t0]      start time, s
 * @property {number} dur       length, s
 * @property {'sine'|'tri'|'saw'|'square'|'noise'} [wave]
 * @property {number} [f]       start frequency, Hz (oscillators)
 * @property {number} [f1]      end frequency, Hz (exponential slide over dur, or towards it with ft)
 * @property {number} [ft]      pitch drop time constant, s: f -> f1 as exp(-t/ft) (kick-drum style)
 * @property {number} [duty]    square duty
 * @property {number} [vib]     vibrato depth, fraction of frequency
 * @property {number} [vibHz]
 * @property {number} [am]      tremolo depth 0..1
 * @property {number} [amHz]
 * @property {number} [a]       attack, s
 * @property {number} [hold]    hold at full level, s
 * @property {number} [tau]     exponential decay time constant, s (else a power-curve decay to dur)
 * @property {number} [curve]   power-curve decay exponent
 * @property {'lp'|'bp'|'hp'} [filt]
 * @property {number} [fc]      filter cutoff, Hz
 * @property {number} [fc1]     filter cutoff at the end, Hz (exponential sweep)
 * @property {number} [q]       filter resonance (0.5 = gentle, 4+ = ringing)
 * @property {number} [hp]      extra one-pole high-pass, Hz
 * @property {number} [drive]   tanh drive amount, 0 = clean
 * @property {number} [g]       gain
 */

/**
 * Adds one voice into `out`.
 * @param {Float32Array} out
 * @param {number} sr
 * @param {VoiceOpts} o
 * @param {number} seed noise seed
 */
function voice(out, sr, o, seed) {
  const t0 = o.t0 || 0, dur = o.dur;
  const start = Math.floor(t0 * sr);
  const n = Math.min(out.length - start, Math.floor(dur * sr));
  if (n <= 0) return;
  const wave = o.wave || 'sine';
  const f0 = o.f || 440, f1 = o.f1 ?? f0, ft = o.ft || 0;
  const ratio = f1 / f0;
  const duty = o.duty ?? 0.5;
  const vib = o.vib || 0, vibHz = o.vibHz || 6;
  const am = o.am || 0, amHz = o.amHz || 20;
  const a = Math.max(o.a ?? 0.001, 1 / sr), hold = o.hold || 0;
  const tau = o.tau || 0, curve = o.curve || 2;
  const filt = o.filt, fcA = o.fc || 1000, fcB = o.fc1 ?? fcA, q = o.q || 0.7;
  const drive = o.drive || 0, dnorm = drive ? 1 / Math.tanh(1 + drive) : 1;
  const g = o.g ?? 1;
  const hpA = o.hp ? Math.exp(-TAU * o.hp / sr) : 0;
  const rng = createRng(seed);
  const decayLen = Math.max(dur - a - hold, 1 / sr);
  let phase = 0, ic1 = 0, ic2 = 0, hpX = 0, hpY = 0;
  let gC = 0, kC = 0, a1 = 0, a2 = 0, a3 = 0;
  // incremental pitch slide / drop and exponential decay (no pow or exp per sample)
  const slideStep = Math.pow(ratio, 1 / n), dropStep = ft ? Math.exp(-1 / (ft * sr)) : 1;
  const tauStep = tau ? Math.exp(-1 / (tau * sr)) : 1;
  let fSlide = f0, fDrop = f0 - f1, eTau = 1;
  const holdEnd = a + hold;
  for (let i = 0; i < n; i++) {
    const t = i / sr, x = i / n;
    // frequency
    let f;
    if (ft) { f = f1 + fDrop; fDrop *= dropStep; } else { f = fSlide; fSlide *= slideStep; }
    if (vib) { const vp = vibHz * t; f *= 1 + vib * sin01(vp - Math.floor(vp)); }
    phase += f / sr;
    phase -= Math.floor(phase);
    let s;
    switch (wave) {
      case 'sine': s = sin01(phase); break;
      case 'tri': s = 1 - 4 * Math.abs(phase - 0.5); break;
      case 'saw': s = 2 * phase - 1; break;
      case 'square': s = phase < duty ? 1 : -1; break;
      default: s = rng.float() * 2 - 1;
    }
    // filter (TPT state-variable), coefficients refreshed every 16 samples
    if (filt) {
      if ((i & 15) === 0) {
        const fc = Math.min(fcA * Math.pow(fcB / fcA, x), sr * 0.45);
        gC = Math.tan(Math.PI * fc / sr); kC = 1 / q;
        a1 = 1 / (1 + gC * (gC + kC)); a2 = gC * a1; a3 = gC * a2;
      }
      const v3 = s - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
      s = filt === 'lp' ? v2 : filt === 'bp' ? v1 * kC : s - kC * v1 - v2;
    }
    if (hpA) { const y = hpA * (hpY + s - hpX); hpX = s; hpY = y; s = y; }
    if (drive) s = Math.tanh(s * (1 + drive)) * dnorm;
    // envelope
    let e;
    if (t < a) e = t / a;
    else if (t < holdEnd) e = 1;
    else if (tau) { e = eTau; eTau *= tauStep; }
    else {
      const u = Math.max(0, 1 - (t - holdEnd) / decayLen);
      e = curve === 2 ? u * u : curve === 3 ? u * u * u : curve === 1 ? u : Math.pow(u, curve);
    }
    // short release so exponential tails never end on a step
    const left = n - i;
    if (left < 64) e *= left / 64;
    if (am) { const ap = amHz * t; e *= 1 - am * 0.5 * (1 - sin01((ap + 0.25) - Math.floor(ap + 0.25))); }
    out[start + i] += s * e * g;
  }
}

/**
 * The sound context a definition paints with.
 * @param {Float32Array} out
 * @param {number} sr
 * @param {number} seed
 */
function makeCtx(out, sr, seed) {
  const r = createRng(hashInts(seed, 1));
  const p = 1 + r.range(-0.04, 0.04);          // pitch variation
  const fv = 1 + r.range(-0.12, 0.12);         // filter variation
  let k = 0;
  /** @param {VoiceOpts} o */
  const v = (o) => {
    const salt = ++k;
    const o2 = { ...o };
    if (o2.f) o2.f *= p;
    if (o2.f1) o2.f1 *= p;
    if (o2.fc) o2.fc *= fv;
    if (o2.fc1) o2.fc1 *= fv;
    voice(out, sr, o2, hashInts(seed, 100 + salt));
  };
  /** inharmonic partials with their own decays: metal, bells, chimes */
  const ring = (o) => {
    const { f, ratios, taus, gains, t0 = 0, dur, a = 0.0005, vib = 0, vibHz = 5 } = o;
    for (let i = 0; i < ratios.length; i++) {
      const tau = taus[i] ?? taus[taus.length - 1];
      // a partial is inaudible after ~7 time constants (-60 dB); stop rendering it there
      v({ t0, dur: Math.min(dur, a + tau * 7), wave: 'sine', f: f * ratios[i], a, tau,
        g: (gains?.[i] ?? 1 / (i + 1)) * (o.g ?? 1), vib, vibHz });
    }
  };
  /** a punchy low thump: sine with a fast pitch drop */
  const thump = (o) => v({ wave: 'sine', a: 0.0008, ...o });
  return { r, p, fv, v, ring, thump };
}

/** @typedef {ReturnType<typeof makeCtx>} SfxCtx */

/**
 * Sound table. `len` is seconds, `db` the target loudness (loudest 50 ms window RMS, dBFS),
 * `cat` the category used for level balance.
 * @type {Record<string, {cat: string, len: number, db: number, paint: (c: SfxCtx) => void}>}
 */
const SOUNDS = {
  // ---------------------------------------------------------------- player
  swing0: { cat: 'player', len: 0.2, db: -17, paint: ({ v }) => {
    v({ wave: 'noise', dur: 0.19, a: 0.045, curve: 2.2, filt: 'bp', fc: 700, fc1: 2600, q: 1.4, g: 1 });
    v({ wave: 'noise', t0: 0.02, dur: 0.12, a: 0.03, curve: 2, filt: 'bp', fc: 2400, fc1: 4200, q: 2, g: 0.3 });
  } },
  swing1: { cat: 'player', len: 0.2, db: -17, paint: ({ v }) => {
    v({ wave: 'noise', dur: 0.18, a: 0.04, curve: 2.2, filt: 'bp', fc: 820, fc1: 3100, q: 1.5, g: 1 });
    v({ wave: 'noise', t0: 0.02, dur: 0.12, a: 0.03, curve: 2, filt: 'bp', fc: 2800, fc1: 5000, q: 2, g: 0.3 });
  } },
  swing2: { cat: 'player', len: 0.42, db: -16, paint: ({ v }) => {
    v({ wave: 'noise', dur: 0.4, a: 0.12, curve: 1.6, filt: 'bp', fc: 450, fc1: 3400, q: 1.6, am: 0.55, amHz: 14, g: 1 });
    v({ wave: 'noise', t0: 0.05, dur: 0.33, a: 0.1, curve: 1.8, filt: 'bp', fc: 1800, fc1: 6000, q: 2.5, am: 0.5, amHz: 14, g: 0.35 });
    v({ wave: 'sine', dur: 0.38, a: 0.1, f: 180, f1: 420, curve: 2, g: 0.15 });
  } },
  heavy_charge: { cat: 'player', len: 0.62, db: -18, paint: ({ v }) => {
    v({ wave: 'saw', dur: 0.62, a: 0.2, hold: 0.36, curve: 1, f: 75, f1: 150, filt: 'lp', fc: 350, fc1: 1600, q: 3, vib: 0.02, vibHz: 7, g: 0.8 });
    v({ wave: 'sine', dur: 0.62, a: 0.25, hold: 0.3, curve: 1, f: 150, f1: 300, vib: 0.015, vibHz: 7, g: 0.5 });
    v({ wave: 'noise', dur: 0.62, a: 0.4, hold: 0.15, curve: 1, filt: 'bp', fc: 900, fc1: 4200, q: 5, am: 0.4, amHz: 18, g: 0.35 });
  } },
  heavy: { cat: 'player', len: 0.6, db: -10, paint: ({ v, thump }) => {
    v({ wave: 'noise', dur: 0.015, a: 0.0003, curve: 3, filt: 'bp', fc: 2200, q: 1, g: 0.9 });
    thump({ dur: 0.5, f: 110, f1: 36, ft: 0.06, tau: 0.16, drive: 1.5, g: 0.7 });
    v({ wave: 'noise', dur: 0.2, a: 0.001, tau: 0.05, filt: 'bp', fc: 900, fc1: 400, q: 1.2, drive: 1.5, g: 0.8 });
    v({ wave: 'tri', dur: 0.25, a: 0.0008, tau: 0.06, f: 320, f1: 140, ft: 0.04, drive: 1.5, g: 0.9 });
    v({ wave: 'noise', t0: 0.01, dur: 0.55, a: 0.005, tau: 0.14, filt: 'lp', fc: 700, fc1: 120, g: 0.45 });
  } },
  roll: { cat: 'player', len: 0.24, db: -21, paint: ({ v }) => {
    v({ wave: 'noise', dur: 0.23, a: 0.05, curve: 2, filt: 'bp', fc: 500, fc1: 1000, q: 0.8, am: 0.35, amHz: 24, g: 1 });
    v({ wave: 'noise', t0: 0.03, dur: 0.15, a: 0.04, curve: 2, filt: 'lp', fc: 300, g: 0.4 });
  } },
  hurt: { cat: 'player', len: 0.3, db: -11, paint: ({ v, thump, r }) => {
    thump({ dur: 0.28, f: 100, f1: 40, ft: 0.05, tau: 0.08, drive: 0.6, g: 0.9 });
    v({ wave: 'square', dur: 0.2, a: 0.002, tau: 0.06, f: 190, f1: 95, filt: 'lp', fc: 900, fc1: 400, q: 1.5, g: 0.5 });
    for (let i = 0; i < 5; i++) {
      v({ wave: 'noise', t0: 0.003 + i * 0.014 + r.range(0, 0.006), dur: 0.035, a: 0.001, tau: 0.009,
        filt: 'bp', fc: 650 + r.range(0, 600), q: 2.5, drive: 3, g: 1 - i * 0.15 });
    }
  } },
  death: { cat: 'player', len: 1.15, db: -12, paint: ({ v, thump }) => {
    thump({ dur: 0.7, f: 90, f1: 30, ft: 0.1, tau: 0.25, drive: 1, g: 1 });
    v({ wave: 'saw', t0: 0.02, dur: 1.1, a: 0.02, tau: 0.38, f: 120, f1: 42, filt: 'lp', fc: 900, fc1: 140, q: 1.5, vib: 0.03, vibHz: 4, g: 0.6 });
    v({ wave: 'saw', t0: 0.02, dur: 1.1, a: 0.02, tau: 0.38, f: 143, f1: 50, filt: 'lp', fc: 800, fc1: 120, q: 1.5, g: 0.35 });
    v({ wave: 'noise', dur: 0.9, a: 0.005, tau: 0.3, filt: 'lp', fc: 400, fc1: 80, g: 0.5 });
    v({ wave: 'saw', t0: 0.02, dur: 1.1, a: 0.03, tau: 0.3, f: 120, f1: 42, filt: 'bp', fc: 700, fc1: 300, q: 3, g: 0.9 });
  } },
  pickup: { cat: 'soft', len: 0.4, db: -22, paint: ({ ring }) => {
    ring({ f: 880, ratios: [1, 2, 3], taus: [0.12, 0.07, 0.04], gains: [1, 0.25, 0.08], dur: 0.2, a: 0.002 });
    ring({ t0: 0.07, f: 1320, ratios: [1, 2, 3], taus: [0.16, 0.08, 0.04], gains: [1, 0.25, 0.08], dur: 0.32, a: 0.002 });
  } },
  heal: { cat: 'soft', len: 0.6, db: -19, paint: ({ v }) => {
    v({ wave: 'sine', dur: 0.58, a: 0.08, hold: 0.1, curve: 2, f: 392, f1: 784, vib: 0.01, vibHz: 6, g: 1 });
    v({ wave: 'tri', dur: 0.58, a: 0.1, hold: 0.05, curve: 2, f: 588, f1: 1176, vib: 0.01, vibHz: 6, g: 0.3 });
    v({ wave: 'noise', t0: 0.1, dur: 0.45, a: 0.15, curve: 2, filt: 'bp', fc: 3000, fc1: 6500, q: 6, g: 0.12 });
  } },

  // ------------------------------------------------------------------ hits
  hit: { cat: 'hit', len: 0.2, db: -12, paint: ({ v, thump }) => {
    v({ wave: 'noise', dur: 0.012, a: 0.0002, curve: 3, filt: 'bp', fc: 3600, q: 0.8, g: 2 });
    thump({ dur: 0.16, f: 170, f1: 55, ft: 0.025, tau: 0.045, drive: 0.8, g: 0.75 });
    v({ wave: 'tri', dur: 0.05, a: 0.0005, tau: 0.015, f: 520, f1: 260, g: 0.5 });
    v({ wave: 'noise', t0: 0.002, dur: 0.14, a: 0.001, tau: 0.03, filt: 'bp', fc: 1400, fc1: 600, q: 0.8, g: 0.8 });
  } },
  hit_crit: { cat: 'hit', len: 0.32, db: -11, paint: ({ v, thump, ring }) => {
    v({ wave: 'noise', dur: 0.012, a: 0.0002, curve: 3, filt: 'bp', fc: 5200, q: 0.8, g: 2 });
    thump({ dur: 0.18, f: 180, f1: 55, ft: 0.025, tau: 0.05, drive: 1, g: 0.75 });
    v({ wave: 'tri', dur: 0.05, a: 0.0005, tau: 0.015, f: 600, f1: 300, g: 0.45 });
    v({ wave: 'noise', t0: 0.002, dur: 0.16, a: 0.001, tau: 0.035, filt: 'bp', fc: 2000, fc1: 800, q: 0.8, g: 0.8 });
    ring({ t0: 0.001, f: 1850, ratios: [1, 2.76, 5.4], taus: [0.09, 0.05, 0.025], gains: [0.3, 0.16, 0.08], dur: 0.3 });
  } },
  hit_heavy: { cat: 'hit', len: 0.38, db: -10, paint: ({ v, thump }) => {
    v({ wave: 'noise', dur: 0.014, a: 0.0002, curve: 3, filt: 'bp', fc: 2600, q: 0.8, g: 1.8 });
    thump({ dur: 0.32, f: 130, f1: 42, ft: 0.05, tau: 0.09, drive: 1.3, g: 0.65 });
    v({ wave: 'tri', dur: 0.12, a: 0.0005, tau: 0.035, f: 400, f1: 190, drive: 1, g: 0.6 });
    v({ wave: 'noise', t0: 0.003, dur: 0.3, a: 0.002, tau: 0.07, filt: 'bp', fc: 1100, fc1: 400, q: 0.8, g: 0.9 });
  } },
  kill: { cat: 'hit', len: 0.42, db: -10, paint: ({ v, thump, r }) => {
    v({ wave: 'noise', dur: 0.014, a: 0.0002, curve: 3, filt: 'bp', fc: 3000, q: 0.8, g: 1.8 });
    thump({ dur: 0.36, f: 150, f1: 44, ft: 0.045, tau: 0.09, drive: 1.2, g: 0.65 });
    for (let i = 0; i < 5; i++) {
      v({ wave: 'noise', t0: 0.008 + i * 0.022 + r.range(0, 0.01), dur: 0.04, a: 0.0005, tau: 0.01,
        filt: 'bp', fc: 1000 + r.range(0, 900), q: 1.6, drive: 2, g: 1 - i * 0.14 });
    }
    v({ wave: 'noise', t0: 0.01, dur: 0.35, a: 0.005, tau: 0.08, filt: 'bp', fc: 900, fc1: 350, q: 0.8, g: 0.6 });
  } },
  shatter: { cat: 'hit', len: 0.45, db: -13, paint: ({ v, thump, r }) => {
    thump({ dur: 0.12, f: 200, f1: 80, ft: 0.02, tau: 0.03, g: 0.5 });
    let t = 0;
    for (let i = 0; i < 8; i++) {
      const g = 1 - i * 0.09, f = r.range(1400, 3600);
      v({ wave: 'noise', t0: t, dur: 0.012, a: 0.0002, curve: 3, filt: 'bp', fc: r.range(3000, 6000), q: 1.5, g: g * 0.8 });
      v({ wave: 'tri', t0: t, dur: 0.05, a: 0.0003, tau: 0.012, f, f1: f * 0.92, g: g * 0.35 });
      v({ wave: 'sine', t0: t, dur: 0.05, a: 0.0003, tau: 0.015, f: f * 0.37, g: g * 0.3 });
      t += r.range(0.018, 0.05);
    }
  } },
  block: { cat: 'hit', len: 0.48, db: -12, paint: ({ v, thump, ring }) => {
    v({ wave: 'noise', dur: 0.012, a: 0.0002, curve: 3, filt: 'bp', fc: 3200, q: 1, g: 0.9 });
    thump({ dur: 0.12, f: 200, f1: 95, ft: 0.02, tau: 0.03, g: 0.55 });
    ring({ f: 640, ratios: [1, 2.32, 3.91, 5.33], taus: [0.18, 0.12, 0.07, 0.04], gains: [0.6, 0.45, 0.3, 0.2], dur: 0.46, vib: 0.004, vibHz: 9 });
  } },
  parry: { cat: 'hit', len: 0.5, db: -12, paint: ({ v, ring }) => {
    v({ wave: 'noise', dur: 0.008, a: 0.0002, curve: 3, filt: 'hp', fc: 4000, q: 0.7, g: 0.8 });
    ring({ f: 1760, ratios: [1, 2.01, 3.02, 4.17], taus: [0.25, 0.12, 0.06, 0.03], gains: [0.8, 0.3, 0.15, 0.08], dur: 0.48 });
    v({ wave: 'sine', dur: 0.06, a: 0.0005, tau: 0.02, f: 2600, f1: 3300, g: 0.3 });
  } },
  shieldbreak: { cat: 'hit', len: 0.7, db: -10, paint: ({ v, thump, ring, r }) => {
    v({ wave: 'noise', dur: 0.05, a: 0.0002, tau: 0.012, filt: 'bp', fc: 2000, q: 0.9, drive: 2.5, g: 1 });
    thump({ dur: 0.35, f: 120, f1: 45, ft: 0.04, tau: 0.09, drive: 1.2, g: 0.9 });
    ring({ f: 380, ratios: [1, 1.47, 2.53, 3.9, 5.1], taus: [0.25, 0.18, 0.12, 0.07, 0.05], gains: [0.45, 0.4, 0.3, 0.2, 0.12], dur: 0.66, vib: 0.012, vibHz: 13 });
    for (let i = 0; i < 4; i++) {
      v({ wave: 'noise', t0: 0.05 + i * 0.05 + r.range(0, 0.03), dur: 0.02, a: 0.0002, tau: 0.006,
        filt: 'bp', fc: r.range(2500, 5000), q: 2, g: 0.35 - i * 0.06 });
    }
  } },
  break: { cat: 'hit', len: 0.4, db: -13, paint: ({ v, thump, r }) => {
    thump({ dur: 0.12, f: 230, f1: 100, ft: 0.02, tau: 0.035, g: 0.7 });
    v({ wave: 'tri', dur: 0.08, a: 0.0005, tau: 0.025, f: 300, f1: 240, g: 0.4 });
    let t = 0;
    for (let i = 0; i < 9; i++) {
      v({ wave: 'noise', t0: t, dur: 0.03, a: 0.0003, tau: 0.007, filt: 'bp', fc: r.range(700, 1900), q: 3.5, drive: 1, g: 1 - i * 0.08 });
      t += r.range(0.008, 0.035) * (1 + i * 0.15);
    }
  } },
  chest: { cat: 'hit', len: 0.8, db: -16, paint: ({ v, ring, r }) => {
    v({ wave: 'saw', dur: 0.32, a: 0.05, curve: 1.5, f: 160, f1: 210, vib: 0.06, vibHz: 23, filt: 'bp', fc: 900, q: 4, g: 0.8 });
    v({ wave: 'saw', dur: 0.32, a: 0.08, curve: 1.5, f: 323, f1: 400, vib: 0.05, vibHz: 31, filt: 'bp', fc: 1400, q: 4, g: 0.3 });
    v({ wave: 'sine', t0: 0.3, dur: 0.1, a: 0.001, tau: 0.03, f: 140, f1: 80, g: 0.6 });
    let t = 0.33;
    for (let i = 0; i < 6; i++) {
      ring({ t0: t, f: r.range(3000, 4600), ratios: [1, 1.34, 2.7], taus: [0.06, 0.04, 0.02], gains: [0.4, 0.25, 0.12], dur: 0.15 });
      t += r.range(0.03, 0.07);
    }
  } },

  // ----------------------------------------------------------- enemy tells
  glint: { cat: 'tell', len: 0.22, db: -11, paint: ({ v, ring }) => {
    v({ wave: 'noise', dur: 0.006, a: 0.0002, curve: 3, filt: 'hp', fc: 5000, g: 0.6 });
    ring({ f: 2900, ratios: [1, 2.41, 3.73], taus: [0.07, 0.04, 0.02], gains: [1, 0.35, 0.15], dur: 0.21 });
  } },
  cast: { cat: 'tell', len: 0.5, db: -12, paint: ({ v }) => {
    v({ wave: 'sine', dur: 0.48, a: 0.04, hold: 0.2, curve: 2, f: 620, f1: 1300, vib: 0.03, vibHz: 9, am: 0.5, amHz: 22, g: 0.7 });
    v({ wave: 'sine', dur: 0.48, a: 0.04, hold: 0.2, curve: 2, f: 930, f1: 1950, vib: 0.03, vibHz: 11, am: 0.5, amHz: 22, g: 0.4 });
    v({ wave: 'tri', dur: 0.48, a: 0.06, hold: 0.15, curve: 2, f: 1240, f1: 2600, vib: 0.02, vibHz: 13, g: 0.2 });
    v({ wave: 'noise', dur: 0.48, a: 0.08, hold: 0.15, curve: 2, filt: 'bp', fc: 1500, fc1: 5500, q: 6, g: 0.4 });
  } },
  bolt: { cat: 'tell', len: 0.2, db: -13, paint: ({ v }) => {
    v({ wave: 'square', dur: 0.18, a: 0.003, curve: 2, f: 1100, f1: 650, duty: 0.25, vib: 0.05, vibHz: 45, filt: 'lp', fc: 3000, q: 1, g: 0.5 });
    v({ wave: 'noise', dur: 0.16, a: 0.003, curve: 2, filt: 'bp', fc: 3400, fc1: 2200, q: 3, g: 0.6 });
  } },
  blink: { cat: 'tell', len: 0.26, db: -13, paint: ({ v }) => {
    v({ wave: 'noise', dur: 0.25, a: 0.2, curve: 3, filt: 'bp', fc: 600, fc1: 4200, q: 2, g: 1 });
    v({ wave: 'sine', dur: 0.25, a: 0.19, curve: 3, f: 400, f1: 1500, g: 0.35 });
  } },
  bite: { cat: 'tell', len: 0.14, db: -12, paint: ({ v }) => {
    for (const t0 of [0, 0.04]) {
      v({ t0, wave: 'noise', dur: 0.02, a: 0.0002, curve: 3, filt: 'bp', fc: 2600, q: 1.8, g: 1 });
      v({ t0, wave: 'tri', dur: 0.04, a: 0.0003, tau: 0.01, f: 700, f1: 220, ft: 0.008, g: 0.55 });
    }
  } },
  squeak: { cat: 'tell', len: 0.16, db: -13, paint: ({ v }) => {
    v({ wave: 'tri', dur: 0.15, a: 0.006, hold: 0.04, curve: 2, f: 2300, f1: 3100, vib: 0.04, vibHz: 32, g: 1 });
    v({ wave: 'sine', dur: 0.15, a: 0.006, hold: 0.04, curve: 2, f: 4600, f1: 6200, vib: 0.04, vibHz: 32, g: 0.2 });
  } },
  roar: { cat: 'tell', len: 0.8, db: -11, paint: ({ v }) => {
    v({ wave: 'saw', dur: 0.78, a: 0.07, hold: 0.25, curve: 1.5, f: 88, f1: 66, vib: 0.04, vibHz: 6, am: 0.45, amHz: 27, filt: 'lp', fc: 800, fc1: 400, q: 1.6, drive: 1.6, g: 0.55 });
    v({ wave: 'saw', dur: 0.78, a: 0.08, hold: 0.2, curve: 1.5, f: 133, f1: 101, vib: 0.03, vibHz: 5, filt: 'lp', fc: 1200, fc1: 500, q: 2, g: 0.45 });
    v({ wave: 'noise', dur: 0.75, a: 0.05, hold: 0.2, curve: 2, filt: 'bp', fc: 700, fc1: 450, q: 1, am: 0.4, amHz: 27, g: 0.9 });
    v({ wave: 'saw', dur: 0.78, a: 0.07, hold: 0.25, curve: 1.5, f: 88, f1: 66, vib: 0.04, vibHz: 6, am: 0.45, amHz: 27, filt: 'bp', fc: 750, fc1: 520, q: 3, drive: 1, g: 1.3 });
  } },
  stampede: { cat: 'tell', len: 0.38, db: -11, paint: ({ v, thump }) => {
    for (const [t0, g] of [[0, 1], [0.17, 0.6]]) {
      v({ t0, wave: 'noise', dur: 0.015, a: 0.0002, curve: 3, filt: 'bp', fc: 1500, q: 1, g: g * 0.6 });
      thump({ t0, dur: 0.18, f: 105, f1: 45, ft: 0.025, tau: 0.045, drive: 1.3, g: g * 0.55 });
      v({ t0, wave: 'noise', dur: 0.15, a: 0.001, tau: 0.04, filt: 'lp', fc: 600, g: g * 0.45 });
      v({ t0, wave: 'tri', dur: 0.12, a: 0.0008, tau: 0.035, f: 260, f1: 120, ft: 0.02, drive: 1.2, g: g * 1.2 });
      v({ t0, wave: 'noise', dur: 0.08, a: 0.0005, tau: 0.02, filt: 'bp', fc: 750, q: 1.2, drive: 1, g: g * 1.1 });
    }
  } },
  crash: { cat: 'tell', len: 0.85, db: -9, paint: ({ v, thump, r }) => {
    v({ wave: 'noise', dur: 0.03, a: 0.0002, tau: 0.008, filt: 'bp', fc: 1800, q: 0.8, drive: 2, g: 1 });
    thump({ dur: 0.6, f: 82, f1: 30, ft: 0.06, tau: 0.18, drive: 2, g: 0.6 });
    v({ wave: 'noise', dur: 0.3, a: 0.001, tau: 0.08, filt: 'bp', fc: 1100, fc1: 400, q: 1.2, drive: 1.5, g: 1.2 });
    v({ wave: 'square', dur: 0.25, a: 0.0008, tau: 0.07, f: 240, f1: 110, ft: 0.03, filt: 'lp', fc: 1400, q: 1, drive: 1, g: 1 });
    let t = 0.05;
    for (let i = 0; i < 7; i++) {
      v({ wave: 'noise', t0: t, dur: 0.04, a: 0.0005, tau: 0.01, filt: 'bp', fc: r.range(600, 1800), q: 2, g: 0.4 - i * 0.04 });
      t += r.range(0.03, 0.09);
    }
  } },
  slam: { cat: 'tell', len: 0.95, db: -9, paint: ({ v, thump }) => {
    v({ wave: 'noise', dur: 0.02, a: 0.0002, curve: 3, filt: 'bp', fc: 1000, q: 0.8, g: 0.7 });
    thump({ dur: 0.9, f: 70, f1: 30, ft: 0.07, tau: 0.2, drive: 1.2, g: 0.3 });
    v({ wave: 'tri', dur: 0.5, a: 0.0008, tau: 0.13, f: 240, f1: 110, ft: 0.05, drive: 1.5, g: 1.8 });
    v({ wave: 'noise', dur: 0.2, a: 0.0005, tau: 0.05, filt: 'bp', fc: 650, fc1: 400, q: 1.2, drive: 1, g: 1.6 });
    v({ wave: 'noise', t0: 0.02, dur: 0.6, a: 0.01, tau: 0.16, filt: 'bp', fc: 520, fc1: 320, q: 1, g: 1.1 });
  } },
  rise: { cat: 'tell', len: 0.6, db: -13, paint: ({ v, r }) => {
    let t = 0;
    for (let i = 0; i < 11; i++) {
      const f = r.range(1300, 2800), g = 0.5 + 0.5 * (i / 10);
      v({ wave: 'noise', t0: t, dur: 0.01, a: 0.0002, curve: 3, filt: 'bp', fc: r.range(2500, 4500), q: 1.8, g: g * 0.8 });
      v({ wave: 'tri', t0: t, dur: 0.04, a: 0.0003, tau: 0.01, f, f1: f * 0.9, g: g * 0.3 });
      v({ wave: 'sine', t0: t, dur: 0.05, a: 0.0003, tau: 0.015, f: f * 0.3, g: g * 0.35 });
      t += r.range(0.03, 0.065) * (1 - i * 0.05);
    }
  } },

  // ----------------------------------------------------------------- world
  spikes: { cat: 'world', len: 0.28, db: -14, paint: ({ v, ring }) => {
    v({ wave: 'noise', dur: 0.14, a: 0.006, curve: 2.5, filt: 'bp', fc: 4800, fc1: 7500, q: 3, g: 0.8 });
    ring({ f: 2200, ratios: [1, 2.71, 4.1], taus: [0.08, 0.05, 0.03], gains: [0.5, 0.3, 0.15], dur: 0.26, a: 0.004 });
  } },
  lock: { cat: 'world', len: 0.85, db: -13, paint: ({ v, thump, ring }) => {
    v({ wave: 'noise', dur: 0.1, a: 0.08, curve: 2, filt: 'bp', fc: 3000, fc1: 700, q: 2, g: 0.5 });
    thump({ t0: 0.08, dur: 0.4, f: 95, f1: 44, ft: 0.04, tau: 0.12, drive: 1, g: 1 });
    ring({ t0: 0.08, f: 220, ratios: [1, 1.5, 2.0, 3.01], taus: [0.35, 0.3, 0.2, 0.12], gains: [0.45, 0.3, 0.25, 0.12], dur: 0.76, vib: 0.006, vibHz: 5 });
    v({ wave: 'noise', t0: 0.08, dur: 0.015, a: 0.0002, curve: 3, filt: 'bp', fc: 2000, q: 1, g: 0.6 });
  } },
  unlock: { cat: 'world', len: 0.75, db: -16, paint: ({ v, ring }) => {
    v({ wave: 'noise', dur: 0.01, a: 0.0002, curve: 3, filt: 'bp', fc: 3000, q: 1, g: 0.5 });
    [523.3, 659.3, 784].forEach((f, i) =>
      ring({ t0: 0.01 + i * 0.045, f, ratios: [1, 2, 3], taus: [0.25, 0.1, 0.05], gains: [0.6, 0.15, 0.05], dur: 0.6, a: 0.003 }));
  } },
  unseal: { cat: 'world', len: 1.15, db: -17, paint: ({ v }) => {
    [261.6, 329.6, 392, 523.3].forEach((f, i) => {
      v({ t0: i * 0.08, wave: 'sine', dur: 1.1 - i * 0.12, a: 0.07, tau: 0.34, f, f1: f * 1.03, vib: 0.005, vibHz: 5, g: 0.5 });
      v({ t0: i * 0.08, wave: 'tri', dur: 0.6, a: 0.07, tau: 0.2, f: f * 2, f1: f * 2.06, g: 0.08 });
    });
    v({ wave: 'noise', dur: 0.9, a: 0.3, curve: 2, filt: 'bp', fc: 2500, fc1: 6000, q: 6, g: 0.12 });
  } },
  altar: { cat: 'world', len: 1.15, db: -18, paint: ({ ring }) => {
    ring({ f: 1046.5, ratios: [1, 2, 3.01, 4.2], taus: [0.45, 0.25, 0.12, 0.07], gains: [0.6, 0.25, 0.12, 0.06], dur: 1.14, a: 0.002, vib: 0.003, vibHz: 4 });
    ring({ t0: 0.06, f: 1568, ratios: [1, 2, 3.01], taus: [0.3, 0.15, 0.08], gains: [0.4, 0.15, 0.06], dur: 1.0, a: 0.002 });
    ring({ t0: 0.12, f: 523.3, ratios: [1, 2], taus: [0.4, 0.2], gains: [0.3, 0.1], dur: 0.9, a: 0.01 });
  } },
  step: { cat: 'ambient', len: 0.09, db: -30, paint: ({ v, thump }) => {
    thump({ dur: 0.08, f: 150, f1: 80, ft: 0.01, tau: 0.018, g: 1 });
    v({ wave: 'noise', dur: 0.06, a: 0.001, tau: 0.012, filt: 'lp', fc: 1400, g: 0.5 });
  } },
};

/** Every sound name, in table order. */
export const SOUND_NAMES = Object.keys(SOUNDS);

/** Category, length (s) and target loudness (dBFS) of each sound. */
export const SOUND_INFO = Object.fromEntries(
  SOUND_NAMES.map((n) => [n, { cat: SOUNDS[n].cat, len: SOUNDS[n].len, db: SOUNDS[n].db }]));

/** How many variants each sound has. */
export const VARIANTS = 4;

/**
 * Loudest RMS over 50 ms windows (hop 10 ms).
 * @param {Float32Array} x @param {number} sr
 */
export function windowRms(x, sr) {
  const w = Math.max(1, Math.floor(0.05 * sr)), hop = Math.max(1, Math.floor(0.01 * sr));
  if (x.length <= w) {
    let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i];
    return Math.sqrt(s / Math.max(1, x.length));
  }
  let best = 0;
  for (let i = 0; i + w <= x.length; i += hop) {
    let s = 0; for (let j = i; j < i + w; j++) s += x[j] * x[j];
    if (s > best) best = s;
  }
  return Math.sqrt(best / w);
}

/**
 * Renders one sound.
 * @param {string} name
 * @param {number} [variant] any integer; the same (name, variant, sampleRate) always gives the same samples
 * @param {number} [sampleRate]
 * @returns {Float32Array}
 */
export function renderSfx(name, variant = 0, sampleRate = 44100) {
  const def = SOUNDS[name];
  if (!def) throw new Error(`unknown sound: ${name}`);
  const sr = sampleRate;
  const out = new Float32Array(Math.ceil(def.len * sr));
  const seed = hashInts(hashString(name), variant | 0);
  def.paint(makeCtx(out, sr, seed));

  // DC blocker at ~25 Hz
  const R = Math.exp(-TAU * 25 / sr);
  let px = 0, py = 0;
  for (let i = 0; i < out.length; i++) { const y = out[i] - px + R * py; px = out[i]; py = y; out[i] = y; }

  // loudness: scale the loudest 50 ms window to the sound's target, but never push the raw
  // peak past 1.8x the ceiling (the limiter below rounds off the rest)
  let peak = 0;
  for (let i = 0; i < out.length; i++) { const a = Math.abs(out[i]); if (a > peak) peak = a; }
  const rms = windowRms(out, sr);
  let gain = rms > 0 ? Math.pow(10, def.db / 20) / rms : 0;
  if (peak * gain > CEIL * 1.8) gain = CEIL * 1.8 / peak;

  // soft limiter: linear under KNEE, tanh knee up to CEIL; then the end fade
  const span = CEIL - KNEE;
  const fadeN = Math.min(out.length, Math.ceil(FADE * sr));
  for (let i = 0; i < out.length; i++) {
    let s = out[i] * gain;
    const a = Math.abs(s);
    if (a > KNEE) s = Math.sign(s) * (KNEE + span * Math.tanh((a - KNEE) / span));
    const left = out.length - 1 - i;
    if (left < fadeN) s *= left / fadeN;
    out[i] = s;
  }
  return out;
}
