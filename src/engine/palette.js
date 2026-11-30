// The palette, its ramps, and the snap that forces every lit pixel back onto it.
// Painters pick albedo from RAMPS; lighting then moves colours off the palette and the
// final pass snaps them back with ordered dithering. The GPU pass and the CPU preview
// (src/art/preview.js) both read the same lookup table built here, so they agree.
//
// This palette is a placeholder for the art bible: replace the hex values (keep the ramp
// names or update the painters) once the locked references set the real colours.

/** @type {Record<string, number[]>} each ramp runs dark -> light */
export const RAMPS = {
  void:   [0x0b0a10],
  stone:  [0x1f1e2b, 0x2c2b3c, 0x3b3b50, 0x4f5266, 0x6a7080, 0x8e95a0, 0xb9bec4],
  earth:  [0x2a1e1c, 0x3d2b25, 0x57402f, 0x75573c, 0x95744d],
  moss:   [0x1f2a1d, 0x2f4128, 0x4a5e33, 0x6f8445],
  ember:  [0x3a1210, 0x6b1f12, 0xa3341a, 0xd9601f, 0xf29b38, 0xffd36b, 0xfff1c2],
  bone:   [0xa89a80, 0xcfc3a5, 0xece4cf],
  arcane: [0x1f5c5e, 0x39948a, 0x7fd1b9],
  blood:  [0x5a1424, 0x8c2a35],
};

/** Flat list of every palette colour (index order is stable: ramp order, then within ramp). */
export const PALETTE = Object.values(RAMPS).flat();

/** Colour from a ramp at t in 0..1 (dark -> light). */
export function ramp(name, t) {
  const r = RAMPS[name];
  if (!r) throw new Error(`unknown ramp '${name}'`);
  const i = Math.round(Math.max(0, Math.min(1, t)) * (r.length - 1));
  return r[i];
}

/** Colour by ramp index, clamped. */
export function rampAt(name, i) {
  const r = RAMPS[name];
  return r[Math.max(0, Math.min(r.length - 1, i | 0))];
}

// ---- OKLab -------------------------------------------------------------------------

const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

/** sRGB 0..255 -> OKLab [L, a, b] */
export function oklab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

// ---- Lookup table -------------------------------------------------------------------

/** cells per axis; input is quantised to 6 bits per channel */
export const LUT_SIZE = 64;
/** OKLab distance beyond which two palette colours are never dithered together */
const MAX_DITHER_DIST = 0.22;
/**
 * Weights below this (on the 0..0.5 scale) become 0. Quantising the input to 64 levels
 * moves an exact palette colour slightly toward its neighbour; without the dead zone the
 * dither would then flip some of the pixels a painter set on purpose.
 */
const DITHER_DEAD_ZONE = 0.12;

/** 4x4 Bayer thresholds in (0, 1) */
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

let cached = null;

/**
 * 64^3 RGBA8 table. Cell (r>>2, g>>2, b>>2) at index ((r*64 + g)*64 + b) holds
 * [nearest palette index, second nearest, dither weight 0..255, 255].
 * As a WebGL 3D texture this is width = b, height = g, depth = r.
 * @param {number[]} [palette]
 */
export function buildLut(palette = PALETTE) {
  if (palette === PALETTE && cached) return cached;
  const N = LUT_SIZE, P = palette.length;
  const lab = new Float64Array(P * 3);
  for (let i = 0; i < P; i++) {
    const c = palette[i], v = oklab((c >> 16) & 255, (c >> 8) & 255, c & 255);
    lab[i * 3] = v[0]; lab[i * 3 + 1] = v[1]; lab[i * 3 + 2] = v[2];
  }
  const out = new Uint8Array(N * N * N * 4);
  const step = 255 / (N - 1);
  for (let ri = 0; ri < N; ri++) for (let gi = 0; gi < N; gi++) for (let bi = 0; bi < N; bi++) {
    const [L, A, B] = oklab(ri * step, gi * step, bi * step);
    let i1 = 0, d1 = Infinity, i2 = 0, d2 = Infinity;
    for (let p = 0; p < P; p++) {
      const dl = L - lab[p * 3], da = A - lab[p * 3 + 1], db = B - lab[p * 3 + 2];
      const d = dl * dl + da * da + db * db;
      if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = p; } else if (d < d2) { d2 = d; i2 = p; }
    }
    // weight = how far the colour sits from p1 toward p2, projected onto the segment
    const ex = lab[i2 * 3] - lab[i1 * 3], ey = lab[i2 * 3 + 1] - lab[i1 * 3 + 1], ez = lab[i2 * 3 + 2] - lab[i1 * 3 + 2];
    const e2 = ex * ex + ey * ey + ez * ez;
    let w = 0;
    if (e2 > 0 && Math.sqrt(e2) <= MAX_DITHER_DIST) {
      w = ((L - lab[i1 * 3]) * ex + (A - lab[i1 * 3 + 1]) * ey + (B - lab[i1 * 3 + 2]) * ez) / e2;
      w = Math.max(0, Math.min(0.5, w));
      w = w <= DITHER_DEAD_ZONE ? 0 : ((w - DITHER_DEAD_ZONE) / (0.5 - DITHER_DEAD_ZONE)) * 0.5;
    }
    const o = ((ri * N + gi) * N + bi) * 4;
    out[o] = i1; out[o + 1] = i2; out[o + 2] = Math.round(w * 2 * 255); out[o + 3] = 255;
  }
  if (palette === PALETTE) cached = out;
  return out;
}

/**
 * Snap one colour to the palette with ordered dither (the CPU twin of the GPU pass).
 * Weight is stored doubled (0..0.5 -> 0..255) so the threshold compares against w/2.
 * @returns {number} 0xRRGGBB
 */
export function snap(r, g, b, x, y, strength = 1, lut = buildLut(), palette = PALETTE) {
  const N = LUT_SIZE, q = (v) => Math.round((Math.max(0, Math.min(255, v)) / 255) * (N - 1));
  const o = ((q(r) * N + q(g)) * N + q(b)) * 4;
  const w = (lut[o + 2] / 255) * 0.5 * strength;
  return palette[w > BAYER4[(y & 3) * 4 + (x & 3)] ? lut[o + 1] : lut[o]];
}

// ---- Shared lighting constants ------------------------------------------------------
// The preview (CPU) and the game (GPU) use the same response curve, so a piece that
// reads well in the gallery reads the same way under the game's lights.

export const LIGHTING = {
  /** light added by a fully emissive pixel */
  EMISSIVE: 2.2,
  /** above 1, light rolls off toward 1 + SHOULDER (brightens along the ramp, never blows out) */
  SHOULDER: 0.6,
  /** point lights: how far past 90 degrees a surface still catches light (0 = hard Lambert) */
  WRAP: 0.35,
  /** height of a light above the floor when its definition gives none */
  LIGHT_Z: 30,
  /** gallery preview: ambient level and a key light from the upper left, above the floor */
  PREVIEW_AMBIENT: 0.45,
  PREVIEW_KEY: [-0.45, -0.55, 0.7],
  PREVIEW_KEY_GAIN: 0.75,
};

/**
 * Light amount -> colour multiplier. Linear up to 1 (a pixel under full light shows its
 * albedo exactly, so it snaps back to the colour it was painted with), then a soft
 * shoulder so bright light walks up the ramp instead of clipping to white.
 */
export function shoulder(L) {
  return L <= 1 ? L : 1 + LIGHTING.SHOULDER * (1 - Math.exp(-(L - 1) * 1.5));
}
