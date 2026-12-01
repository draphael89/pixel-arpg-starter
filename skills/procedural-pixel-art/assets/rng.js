// Copied from pixel-arpg-starter/src/engine/rng.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Seeded randomness. Every random choice in the game goes through here, so a seed
// always rebuilds the same floor, the same art and the same run.

/** FNV-1a hash of a string to a uint32. */
export function hashString(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mix any number of integers into one uint32 (order matters). */
export function hashInts(...v) {
  let h = 0x9e3779b9;
  for (let i = 0; i < v.length; i++) {
    h ^= Math.imul((v[i] | 0) ^ (v[i] >>> 16), 0x85ebca6b);
    h = Math.imul((h << 13) | (h >>> 19), 5) + 0xe6546b64;
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Uniform float in [0, 1) from integer coordinates. */
export function rand01(seed, x, y = 0) {
  return hashInts(seed, x, y) / 4294967296;
}

/** Smooth value noise in [0, 1). `scale` is the feature size in pixels. */
export function vnoise(seed, x, y, scale = 8) {
  const fx = x / scale, fy = y / scale;
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = rand01(seed, x0, y0), b = rand01(seed, x0 + 1, y0);
  const c = rand01(seed, x0, y0 + 1), d = rand01(seed, x0 + 1, y0 + 1);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}

/** Two octaves of value noise, in [0, 1). */
export function fbm(seed, x, y, scale = 8) {
  return vnoise(seed, x, y, scale) * 0.65 + vnoise(seed ^ 0x5bd1e995, x, y, scale / 2) * 0.35;
}

/**
 * sfc32 generator.
 * @param {number} seed
 */
export function createRng(seed) {
  let a = 0x9e3779b9, b = 0x243f6a88, c = 0xb7e15162, d = seed >>> 0;
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    const r = (t + d) | 0;
    c = (c + r) | 0;
    return r >>> 0;
  };
  for (let i = 0; i < 12; i++) next();
  const rng = {
    next,
    float: () => next() / 4294967296,
    /** float in [lo, hi) */
    range: (lo, hi) => lo + (hi - lo) * rng.float(),
    /** integer in [lo, hi] inclusive */
    int: (lo, hi) => lo + Math.floor(rng.float() * (hi - lo + 1)),
    chance: (p) => rng.float() < p,
    /** @template T @param {T[]} arr @returns {T} */
    pick: (arr) => arr[Math.floor(rng.float() * arr.length)],
    /** a child generator that does not disturb this one's sequence beyond one draw */
    fork: (salt = 0) => createRng(hashInts(next(), salt)),
  };
  return rng;
}
