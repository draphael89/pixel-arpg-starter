// Copied from pixel-arpg-starter/src/engine/palette.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// The palette, its ramps, and the snap that forces every lit pixel back onto it.
// Painters pick albedo from RAMPS; lighting then moves colours off the palette and the
// final pass snaps them back with ordered dithering. The GPU pass and the CPU preview
// (src/art/preview.js) both read the same lookup table built here, so they agree.
//
// This palette is a placeholder for the art bible: replace the hex values (keep the ramp
// names or update the painters) once the locked references set the real colours.

/**
 * Each ramp runs dark -> light.
 * Firelit stone snaps to the earth ramp for about half its pixels. A blind A/B tried a
 * warm-grey ramp between them (0x4f433b, 0x6a5b4e, 0x887865: earth at half chroma) on seeds
 * 7, 21 and 42, both orders: one judge preferred it as "reads as stone", one preferred the
 * current ramps as "more firelit", and a judge from another model family saw no difference.
 * No win, so the ramps stayed as they are.
 * @type {Record<string, number[]>}
 */
export const RAMPS = {
  void:      [0x0a0910],
  stone:     [0x181825, 0x242638, 0x33364f, 0x464d68, 0x606a85, 0x8390ab, 0xb0bccf],
  warmstone: [0x382e34, 0x524241, 0x70584e, 0x947663, 0xbfa084],
  earth:     [0x271917, 0x3e261f, 0x5c3a29, 0x7e5338, 0xa6734d],
  iron:      [0x1a1e29, 0x2f3647, 0x4d586e, 0x7c8aa3, 0xc7d4e6],
  moss:      [0x15241c, 0x213b27, 0x355936, 0x527d44, 0x80a658],
  goblin:    [0x1b331d, 0x2b5927, 0x448533, 0x6cb346, 0xa6d96c],
  ember:     [0x3d1014, 0x731d17, 0xb3361b, 0xe36420, 0xf59e38, 0xffd566, 0xfff4c7],
  bone:      [0x786e62, 0xa49984, 0xcfc3aa, 0xefe7d4],
  arcane:    [0x102d3d, 0x17485c, 0x1e6b7c, 0x2c929e, 0x55bfb8, 0x9cf0e4],
  blood:     [0x3d0d1c, 0x6e172a, 0xa62637, 0xdb3d4b, 0xff7575],
  violet:    [0x241338, 0x412161, 0x693494, 0x9c55cc, 0xd994ff],
  gold:      [0x6b4b1e, 0xa3762a, 0xdba93b, 0xffe27a],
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
 * `DITHER_PARTNER.deadZone`: weights below this (on the 0..0.5 scale) become 0.
 *  - Any dead zone keeps exact palette colours stable: quantising the input to 64 levels
 *    nudges a colour toward its neighbour, and the dither would flip some of the pixels a
 *    painter set on purpose.
 *  - A wide one also dithers far less of the frame: colours near a palette entry snap
 *    cleanly, and only those near the midpoint between two entries dither.
 *  - Blind side-by-sides of the same frames preferred 0.35 over 0.12 and 0.25 (high
 *    confidence), then 0.45 over 0.35 (medium). Dither on lit floors read as grit, and on
 *    the player's cloak as dirt. At 0.45 the seed-7 frame has 4% isolated pixels; before
 *    this and three other look changes it had 38%. Set by ?deadzone=.
 */

/** 4x4 Bayer thresholds in (0, 1) */
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/**
 * Which colour a pixel dithers toward.
 *  'nearest' (default) the second-nearest palette colour of any ramp. Light that shifts a
 *            colour between materials (warm light on slate) blends smoothly through the
 *            dither.
 *  'ramp'    the next step up or down the nearest colour's own ramp; another ramp only
 *            when the colour lies within `crossPerp` of the line between the two. No
 *            speckle from unrelated hues, but where the nearest colour itself changes
 *            material (dark slate -> dark earth) whole areas flip with nothing to blend
 *            them, which reads as blotchy. Worth it for small palettes (around 16
 *            colours) whose second-nearest colour is often an unrelated hue.
 * A blind side-by-side of seed 7 preferred 'nearest' for this 35-colour palette (medium
 * confidence): judge on captures before switching. Set before the first buildLut()
 * (the game reads ?dither=nearest|ramp and ?crossperp=).
 */
export const DITHER_PARTNER = { mode: 'nearest', crossPerp: 0.04, deadZone: 0.45 };
/** same-ramp partners: max OKLab step between them, and max distance off that segment */
const SAME_RAMP_MAX = 0.3, SAME_RAMP_PERP = 0.08;

/** palette index -> ramp number, for the PALETTE built from RAMPS */
const RAMP_OF = Object.values(RAMPS).flatMap((r, k) => r.map(() => k));

const cache = new Map();

/**
 * 64^3 RGBA8 table. Cell (r>>2, g>>2, b>>2) at index ((r*64 + g)*64 + b) holds
 * [nearest palette index, dither partner index, dither weight 0..255, 255].
 * As a WebGL 3D texture this is width = b, height = g, depth = r.
 * @param {number[]} [palette] a custom palette has no ramp information, so it uses 'nearest'
 * @param {'ramp' | 'nearest'} [mode]
 */
export function buildLut(palette = PALETTE, mode = DITHER_PARTNER.mode) {
  const ramps = palette === PALETTE ? RAMP_OF : null;
  if (!ramps) mode = 'nearest';
  const dz = DITHER_PARTNER.deadZone;
  const key = palette === PALETTE ? `${mode}:${DITHER_PARTNER.crossPerp}:${dz}` : null;
  if (key && cache.has(key)) return cache.get(key);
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
    // project the colour onto the segment from i1 toward a candidate partner j
    const along = (j) => {
      const ex = lab[j * 3] - lab[i1 * 3], ey = lab[j * 3 + 1] - lab[i1 * 3 + 1], ez = lab[j * 3 + 2] - lab[i1 * 3 + 2];
      const e2 = ex * ex + ey * ey + ez * ez;
      if (!(e2 > 0)) return null;
      const t = ((L - lab[i1 * 3]) * ex + (A - lab[i1 * 3 + 1]) * ey + (B - lab[i1 * 3 + 2]) * ez) / e2;
      const tc = Math.max(0, Math.min(1, t));
      const px = L - (lab[i1 * 3] + tc * ex), py = A - (lab[i1 * 3 + 1] + tc * ey), pz = B - (lab[i1 * 3 + 2] + tc * ez);
      return { j, t, len: Math.sqrt(e2), perp: Math.hypot(px, py, pz) };
    };
    let best = null;
    if (mode === 'ramp') {
      for (const j of [i1 - 1, i1 + 1]) {
        if (j < 0 || j >= P || ramps[j] !== ramps[i1]) continue;
        const s = along(j);
        if (s && s.t > 0 && s.len <= SAME_RAMP_MAX && s.perp <= SAME_RAMP_PERP && (!best || s.perp < best.perp)) best = s;
      }
      if (!best && ramps[i2] !== ramps[i1]) {
        const s = along(i2);
        if (s && s.t > 0 && s.len <= MAX_DITHER_DIST && s.perp <= DITHER_PARTNER.crossPerp) best = s;
      }
    } else {
      const s = along(i2);
      if (s && s.len <= MAX_DITHER_DIST) best = s;
    }
    let w = 0, partner = i1;
    if (best) {
      w = Math.max(0, Math.min(0.5, best.t));
      w = w <= dz ? 0 : ((w - dz) / (0.5 - dz)) * 0.5;
      partner = best.j;
    }
    const o = ((ri * N + gi) * N + bi) * 4;
    out[o] = i1; out[o + 1] = partner; out[o + 2] = Math.round(w * 2 * 255); out[o + 3] = 255;
  }
  if (key) cache.set(key, out);
  return out;
}

/** share of table cells that dither, and of those, how many cross ramps (for checks and A/B) */
export function lutStats(lut = buildLut()) {
  let dither = 0, cross = 0;
  for (let o = 0; o < lut.length; o += 4) {
    if (!lut[o + 2]) continue;
    dither++;
    if (RAMP_OF[lut[o]] !== RAMP_OF[lut[o + 1]]) cross++;
  }
  const cells = lut.length / 4;
  return { ditherPct: Math.round((dither / cells) * 1000) / 10, crossRampPct: dither ? Math.round((cross / dither) * 1000) / 10 : 0 };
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
  /**
   * How coloured light rolls off above 1 (GPU light pass):
   *  'channel' each channel on its own. Bright warm light drifts toward neutral grey: on
   *            cool stone, a stronger brazier made the floor brighter but cooler.
   *  'hue'     the brightest channel sets the roll-off and the others scale with it, so a
   *            warm light still tints the floor warm at full strength. A blind
   *            side-by-side preferred it (low confidence). Set by ?tone=.
   */
  TONE: 'hue',
  /**
   * Point-light falloff (GPU light pass): 'even' is (1 - d²/r²)², a nearly evenly lit disc
   * with a soft rim; 'focused' is (1 - d/r)², brightest at the source, so each light makes
   * a visible pool. Blind side-by-sides kept 'even' (medium confidence at dead zone 0.35,
   * low at 0.45): 'focused' pushed the dithered falloff into the middle of the room.
   * Set by ?falloff=.
   */
  FALLOFF: 'focused',
  /** point lights: how far past 90 degrees a surface still catches light (0 = hard Lambert) */
  WRAP: 0.35,
  /** height of a light above the floor when its definition gives none */
  LIGHT_Z: 30,
  /**
   * Gallery preview: ambient plus a key light from the upper left of the image and in front
   * of the viewer (y is down the screen, toward the viewer; z is up out of the floor).
   * Tuned so floors and viewer-facing upright faces both land at ~1.0 (they show exactly
   * their painted colour, like an evenly lit reference sheet), left faces brighten and
   * right faces shade. A key from the north instead lights back faces that never show in
   * a three-quarter view and leaves front faces at ~0.56, biasing every preview dark.
   */
  PREVIEW_AMBIENT: 0.52,
  PREVIEW_KEY: [-0.5, 0.35, 0.8],
  PREVIEW_KEY_GAIN: 0.6,
};

/**
 * Light amount -> colour multiplier. Linear up to 1 (a pixel under full light shows its
 * albedo exactly, so it snaps back to the colour it was painted with), then a soft
 * shoulder so bright light walks up the ramp instead of clipping to white.
 */
export function shoulder(L) {
  return L <= 1 ? L : 1 + LIGHTING.SHOULDER * (1 - Math.exp(-(L - 1) * 1.5));
}
