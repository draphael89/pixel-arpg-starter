// WebAudio playback for the procedural sounds in sfx.js. The DOM side: it renders each
// (name, variant) once into an AudioBuffer, caches it, and plays it through a master gain
// and a compressor with per-sound and total voice limits.
//
// Browsers block audio until a user gesture, so the AudioContext is created in unlock(),
// which the game calls on the first key press. Before that, play() is a silent no-op.
// Nothing here throws if WebAudio is missing.

import { createRng, hashString } from './rng.js';
import { renderSfx, SOUND_NAMES, SOUND_INFO, VARIANTS } from './sfx.js';

export { SOUND_NAMES, SOUND_INFO };

const MAX_PER_SOUND = 3;
const MAX_TOTAL = 24;

/**
 * @typedef {Object} PlayOpts
 * @property {number} [gain]  linear gain, default 1
 * @property {number} [pan]   -1 (left) .. 1 (right)
 * @property {number} [rate]  playback rate (pitch), default 1
 * @property {number} [variant] force a variant instead of rotating through them
 */

/**
 * @typedef {Object} SfxHandle
 * @property {() => void} stop  fades the sound out over a few ms (e.g. a released charge)
 */

/**
 * @param {{ volume?: number }} [opts]
 */
export function createAudio(opts = {}) {
  /** @type {any} */
  const AC = typeof globalThis !== 'undefined'
    ? (globalThis.AudioContext || /** @type {any} */ (globalThis).webkitAudioContext) : undefined;
  /** @type {AudioContext | null} */
  let ctx = null;
  /** @type {GainNode | null} */
  let master = null;
  let muted = false;
  const volume = opts.volume ?? 0.8;
  /** @type {Map<string, AudioBuffer>} */
  const cache = new Map();
  /** @type {Map<string, number>} */
  const lastVariant = new Map();
  const rng = createRng(hashString('audio-variants'));
  /** @type {{ name: string, src: AudioBufferSourceNode, gain: GainNode, end: number }[]} */
  let voices = [];

  function init() {
    if (ctx || !AC) return;
    try {
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 8;
      comp.ratio.value = 4;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;
      master = ctx.createGain();
      master.gain.value = muted ? 0 : volume;
      master.connect(comp);
      comp.connect(ctx.destination);
    } catch {
      ctx = null; master = null;
    }
  }

  /** @param {string} name @param {number} v */
  function buffer(name, v) {
    if (!ctx) return null;
    const key = `${name}:${v}:${ctx.sampleRate}`;
    let buf = cache.get(key);
    if (!buf) {
      const data = renderSfx(name, v, ctx.sampleRate);
      buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buf.getChannelData(0).set(data);
      cache.set(key, buf);
    }
    return buf;
  }

  /** a variant different from the last one played */
  function pickVariant(name) {
    const last = lastVariant.get(name);
    let v = last === undefined ? rng.int(0, VARIANTS - 1) : (last + 1 + rng.int(0, VARIANTS - 2)) % VARIANTS;
    lastVariant.set(name, v);
    return v;
  }

  /** @param {{ src: AudioBufferSourceNode, gain: GainNode }} voice */
  function kill(voice) {
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
      voice.gain.gain.linearRampToValueAtTime(0, now + 0.012);
      voice.src.stop(now + 0.015);
    } catch { /* already stopped */ }
  }

  /**
   * Plays a sound. Returns a handle to stop it early, or null if nothing played.
   * @param {string} name
   * @param {PlayOpts} [o]
   * @returns {SfxHandle | null}
   */
  function play(name, o = {}) {
    if (!ctx || !master || muted || !SOUND_INFO[name]) return null;
    try {
      const now = ctx.currentTime;
      // forget voices that have ended (by clock, not onended: a suspended context never ends them)
      voices = voices.filter((x) => x.end > now);
      const same = voices.filter((x) => x.name === name);
      if (same.length >= MAX_PER_SOUND) { kill(same[0]); voices.splice(voices.indexOf(same[0]), 1); }
      if (voices.length >= MAX_TOTAL) { kill(voices[0]); voices.shift(); }

      const v = o.variant !== undefined ? ((o.variant % VARIANTS) + VARIANTS) % VARIANTS : pickVariant(name);
      const buf = buffer(name, v);
      if (!buf) return null;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const rate = Math.max(0.25, Math.min(4, o.rate ?? 1));
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, o.gain ?? 1);
      src.connect(gain);
      let tail = /** @type {AudioNode} */ (gain);
      if (o.pan && typeof ctx.createStereoPanner === 'function') {
        const pan = ctx.createStereoPanner();
        pan.pan.value = Math.max(-1, Math.min(1, o.pan));
        gain.connect(pan);
        tail = pan;
      }
      tail.connect(master);
      src.start(now);
      const voice = { name, src, gain, end: now + buf.duration / rate + 0.05 };
      voices.push(voice);
      src.onended = () => {
        try { tail.disconnect(); } catch { /* ignore */ }
        const i = voices.indexOf(voice);
        if (i >= 0) voices.splice(i, 1);
      };
      return {
        stop() {
          kill(voice);
          const i = voices.indexOf(voice);
          if (i >= 0) voices.splice(i, 1);
        },
      };
    } catch {
      return null;
    }
  }

  /** Creates and resumes the AudioContext. Call from a user gesture (first key press). */
  function unlock() {
    init();
    if (ctx && ctx.state !== 'running') {
      try {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch { /* ignore */ }
    }
  }

  /** @param {boolean} on */
  function setMuted(on) {
    muted = !!on;
    if (master && ctx) {
      try { master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.01); } catch { /* ignore */ }
    }
    if (muted) { for (const x of voices) kill(x); voices = []; }
  }

  /** Renders every buffer now (a few ms each) so the first play of each sound costs nothing. */
  function preload() {
    if (!ctx) return;
    try { for (const n of SOUND_NAMES) for (let v = 0; v < VARIANTS; v++) buffer(n, v); } catch { /* ignore */ }
  }

  return {
    play,
    unlock,
    setMuted,
    preload,
    get muted() { return muted; },
    get ready() { return !!ctx && ctx.state === 'running'; },
  };
}
