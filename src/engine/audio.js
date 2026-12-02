// Zero-dependency procedural Web Audio SFX synthesizer for crisp, tactile dark-fantasy
// combat feedback. Lazily unlocks on first user gesture and stays safely silent in headless
// or Node environments.

export function createAudio() {
  /** @type {AudioContext | null} */ let ctx = null;
  let noiseBuf = null;
  let muted = false;

  function ensure() {
    if (muted || typeof window === 'undefined') return null;
    const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    if (!AC) return null;
    if (!ctx) {
      try {
        ctx = new AC();
        // Pre-bake 0.5s white noise buffer for blade whooshes, shatters & impacts
        const len = Math.floor(ctx.sampleRate * 0.5);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        let s = 0x51a7b3c9;
        for (let i = 0; i < len; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = (s / 2147483648) - 1; }
      } catch { return null; }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx.state === 'running' ? ctx : null;
  }

  function unlock() { ensure(); }
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', unlock, { once: true });
    window.addEventListener('mousedown', unlock, { once: true });
  }

  function tone(type, f0, f1, dur, vol = 0.16, delay = 0) {
    const c = ensure(); if (!c) return;
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(25, f0), t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(25, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(c.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  function noise(dur, freq, q, vol = 0.15, delay = 0, freqEnd = null) {
    const c = ensure(); if (!c || !noiseBuf) return;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const flt = c.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(freq, t);
    if (freqEnd) flt.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    flt.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt).connect(g).connect(c.destination);
    src.start(t); src.stop(t + dur + 0.02);
  }

  return {
    set muted(v) { muted = !!v; },
    get muted() { return muted; },

    slash(step = 0) {
      const pitch = step === 2 ? 0.82 : step === 1 ? 1.15 : 1.0;
      noise(step === 2 ? 0.16 : 0.11, 1400 * pitch, 1.4, step === 2 ? 0.22 : 0.15, 0, 320 * pitch);
      tone('triangle', 340 * pitch, 120 * pitch, step === 2 ? 0.14 : 0.09, step === 2 ? 0.14 : 0.09);
      if (step === 2) tone('sine', 520, 780, 0.12, 0.08, 0.02); // runic ring on combo 3!
    },
    hit(heavy = false) {
      tone('sine', heavy ? 150 : 190, 42, heavy ? 0.16 : 0.1, heavy ? 0.28 : 0.2);
      noise(heavy ? 0.11 : 0.07, heavy ? 900 : 1200, 1.0, heavy ? 0.22 : 0.14);
      if (heavy) tone('sawtooth', 260, 95, 0.11, 0.1);
    },
    clang() {
      tone('square', 1120, 860, 0.14, 0.12);
      tone('triangle', 1780, 1420, 0.18, 0.12);
      noise(0.06, 3200, 3.0, 0.12);
    },
    shieldBreak() {
      tone('sawtooth', 420, 110, 0.22, 0.2);
      tone('square', 980, 360, 0.18, 0.12, 0.02);
      noise(0.18, 1800, 1.2, 0.22);
    },
    dash() {
      noise(0.12, 900, 1.1, 0.14, 0, 2200);
      tone('sine', 240, 480, 0.1, 0.08);
    },
    perfectDodge() {
      tone('sine', 660, 990, 0.18, 0.14);
      tone('triangle', 990, 1320, 0.24, 0.12, 0.04);
    },
    cast() {
      tone('sine', 380, 920, 0.14, 0.14);
      noise(0.1, 2000, 2.5, 0.1, 0, 900);
    },
    enemyWindup(kind) {
      if (kind === 'brute') tone('sawtooth', 95, 145, 0.24, 0.14);
      else if (kind === 'acolyte') tone('sine', 320, 560, 0.22, 0.1);
      else if (kind === 'wraith') tone('triangle', 740, 440, 0.18, 0.1);
      else tone('triangle', 220, 320, 0.1, 0.08);
    },
    slam() {
      tone('sine', 110, 30, 0.3, 0.34);
      noise(0.24, 380, 0.8, 0.26, 0, 120);
    },
    hurt() {
      tone('sawtooth', 165, 58, 0.18, 0.24);
      noise(0.12, 550, 1.0, 0.2);
    },
    kill() {
      tone('triangle', 280, 95, 0.2, 0.18);
      tone('sine', 520, 220, 0.16, 0.1, 0.04);
      noise(0.14, 1100, 1.0, 0.16);
    },
    breakProp(kind) {
      if (kind === 'crate') {
        noise(0.12, 650, 1.2, 0.18, 0, 240);
        tone('triangle', 170, 65, 0.1, 0.14);
      } else {
        noise(0.14, 2400, 2.2, 0.18, 0, 1200);
        tone('sine', 960, 520, 0.08, 0.1);
        tone('sine', 1340, 740, 0.07, 0.08, 0.03);
      }
    },
    pickup(kind) {
      if (kind === 'upgrade') {
        tone('triangle', 440, 440, 0.12, 0.14, 0);
        tone('triangle', 554, 554, 0.12, 0.14, 0.08);
        tone('triangle', 659, 659, 0.16, 0.16, 0.16);
        tone('sine', 880, 880, 0.3, 0.16, 0.24);
      } else if (kind === 'heart') {
        tone('sine', 520, 780, 0.16, 0.14);
        tone('sine', 780, 1040, 0.16, 0.12, 0.07);
      } else {
        tone('sine', 880, 1180, 0.1, 0.1);
      }
    },
    descend() {
      tone('sine', 260, 130, 0.35, 0.18);
      tone('triangle', 390, 195, 0.35, 0.12, 0.06);
    },
  };
}
