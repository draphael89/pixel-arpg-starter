// Master palette: every colour in the game's art comes from here. Art never stores RGB, only (ramp, step).
// THIS FILE IS YOURS. Rename, delete and add ramps for your world; keep the rules below, they are what makes separate pieces sit together.
//
// A ramp is one MATERIAL (skin, brass, wet stone), 8 steps, 0 darkest .. 7 lightest.
//   Painters use 2..5 for form, 6 for lit edges, 7 for glints, 1 for creases. Steps 0-1 and 6-7 are foot room and head room for the game's light.
//   Hue TURNS along a ramp (8-35 degrees end to end, more on skin and foliage): shadows drift to the cool violet end, lights to the warm cream end.
//   Dark ends converge on one shared ink and light ends on one shared cream. That sharing is the palette glue.
//   The TONES you paint one material with sit about 0.09-0.14 apart in L. On a pale ramp that is neighbouring steps; on a dark ramp (wall, black
//   cloth, leather) the steps are finer, so tones are two or three steps apart (2, 4, 6). tools/palette.mjs prints which. If two tones of one
//   material look the same at 1x, pick steps further apart: do not add a third tone between them.
// Reserve hues for meaning. Here `danger` is for enemy warnings and hostile shots only, and `glim` is the player's own light. Nothing else uses them.
// rig/smear.js paints weapon arcs in ['steel', 7] and ['glim', 6] unless you pass `tones`: keep those two ramps, or pass your own.
// DOM-free: runs in the page, a worker, and Node.

export const STEPS = 8;

/** OKLCH -> sRGB bytes. L 0..1, C 0...4, h degrees. */
export function oklch(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180);
  return oklab(L, a, b);
}
export function oklab(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return lin.map((v) => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)); });
}
export function toOklab(rgb) {
  const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}

const INK = [0.155, 0.045, 305]; // the shared violet near-black. Pick your own once, then let most ramps start on it.
// name: [[step, L, C, h], ...] anchors; between anchors the ramp is interpolated in OKLCH along the hue path you wrote.
// A starter set of plain materials. Replace it with your world's: 12-20 ramps is plenty for a slice, and a figure uses 4-5 of them.
const DEF = {
  // ---- grounds (what figures stand on: the sheets test against these) ----
  stone: [[0, ...INK], [2, 0.265, 0.035, 220], [4, 0.385, 0.042, 195], [6, 0.53, 0.045, 178], [7, 0.64, 0.045, 160]], // cool flagstone, the usual floor
  deep: [[0, 0.135, 0.04, 300], [2, 0.2, 0.045, 275], [4, 0.27, 0.05, 250], [6, 0.36, 0.05, 225], [7, 0.44, 0.05, 210]], // wall faces, shade
  sand: [[0, 0.2, 0.06, 310], [2, 0.35, 0.065, 335], [4, 0.52, 0.075, 20], [6, 0.71, 0.085, 55], [7, 0.84, 0.075, 75]], // warm bright ground
  moss: [[0, ...INK], [2, 0.29, 0.05, 165], [4, 0.42, 0.08, 135], [6, 0.58, 0.11, 115], [7, 0.69, 0.12, 105]],
  bark: [[0, ...INK], [2, 0.21, 0.04, 330], [4, 0.295, 0.05, 10], [6, 0.41, 0.055, 35], [7, 0.5, 0.06, 45]],
  // ---- figures ----
  skin: [[0, 0.2, 0.06, 340], [2, 0.44, 0.08, 25], [4, 0.71, 0.075, 50], [6, 0.88, 0.05, 72], [7, 0.95, 0.03, 85]],
  hair: [[0, 0.19, 0.07, 350], [2, 0.36, 0.13, 22], [4, 0.59, 0.195, 33.5], [6, 0.71, 0.17, 46], [7, 0.8, 0.13, 63]], // hot vermilion
  cream: [[0, 0.22, 0.05, 315], [2, 0.47, 0.045, 25], [4, 0.7, 0.05, 70], [6, 0.9, 0.04, 88], [7, 0.97, 0.02, 95]], // pale cloth
  indigo: [[0, 0.155, 0.055, 295], [2, 0.23, 0.075, 280], [4, 0.335, 0.095, 268], [6, 0.48, 0.1, 258], [7, 0.6, 0.09, 250]], // dark cloth
  leather: [[0, ...INK], [2, 0.25, 0.045, 10], [4, 0.36, 0.06, 35], [6, 0.51, 0.075, 55], [7, 0.63, 0.08, 68]],
  steel: [[0, ...INK], [2, 0.38, 0.03, 275], [4, 0.6, 0.025, 255], [6, 0.84, 0.02, 230], [7, 0.97, 0.01, 110]],
  brass: [[0, ...INK], [2, 0.36, 0.065, 50], [4, 0.55, 0.1, 75], [6, 0.76, 0.12, 88], [7, 0.9, 0.09, 95]],
  lacquer: [[0, 0.18, 0.06, 345], [2, 0.34, 0.13, 18], [4, 0.5, 0.17, 25], [6, 0.63, 0.17, 33], [7, 0.76, 0.13, 45]], // deep red
  bone: [[0, 0.24, 0.05, 305], [2, 0.5, 0.04, 320], [4, 0.74, 0.035, 60], [6, 0.92, 0.025, 88], [7, 0.98, 0.012, 95]], // paper, bone, shell
  umbra: [[0, 0.13, 0.03, 300], [2, 0.18, 0.04, 290], [4, 0.25, 0.045, 280], [6, 0.35, 0.05, 270], [7, 0.45, 0.05, 260]], // black cloth
  mist: [[0, 0.22, 0.05, 285], [2, 0.34, 0.05, 275], [4, 0.48, 0.05, 280], [6, 0.64, 0.04, 285], [7, 0.78, 0.03, 290]], // cool greys: the shade of pale things
  // ---- reserved: enemy warnings and hostile shots only ----
  danger: [[0, 0.3, 0.14, 350], [2, 0.45, 0.2, 355], [4, 0.64, 0.25, 358], [6, 0.82, 0.15, 352], [7, 0.97, 0.04, 350]],
  // ---- reserved: the player's own light (weapon arcs, friendly magic) ----
  glim: [[0, 0.3, 0.06, 285], [2, 0.5, 0.07, 265], [4, 0.74, 0.07, 235], [6, 0.92, 0.04, 200], [7, 0.99, 0.01, 180]],
};

export const RAMP_NAMES = Object.keys(DEF);
/** name -> ramp id (1-based; 0 means empty) */
export const R = Object.freeze(Object.fromEntries(RAMP_NAMES.map((n, i) => [n, i + 1])));

function expand(keys) {
  const out = [];
  for (let s = 0; s < STEPS; s++) {
    let i = 0; while (i < keys.length - 2 && s > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1], t = (s - a[0]) / (b[0] - a[0]);
    let dh = b[3] - a[3]; if (dh > 180) dh -= 360; if (dh < -180) dh += 360;
    out.push([a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + dh * t]);
  }
  return out;
}
/** RAMP_LCH[id] = 8 x [L,C,h]; RAMP_RGB[id] = 8 x [r,g,b]. Index 0 unused. */
export const RAMP_LCH = [null, ...RAMP_NAMES.map((n) => expand(DEF[n]))];
export const RAMP_RGB = [null, ...RAMP_LCH.slice(1).map((r) => r.map((c) => oklch(...c)))];
export const rgb = (ramp, step) => RAMP_RGB[typeof ramp === 'string' ? R[ramp] : ramp][Math.max(0, Math.min(7, step))];
export const css = (ramp, step) => `rgb(${rgb(ramp, step).join(',')})`;

/**
 * The grounds the review sheets put every figure on: the usual floor, the darkest place it will stand and the brightest.
 * Set these to your game's real floors. A figure that only reads on one of them is not finished.
 */
export const GROUNDS = { floor: rgb('stone', 4), dark: rgb('deep', 3), light: rgb('sand', 6) };

/** Ramps that carry a meaning instead of a material. Their hue is held on purpose, so the palette report does not ask it to turn. */
export const RESERVED = ['danger', 'glim'];
/**
 * Ramp health, printed by tools/palette.mjs: hue turn across the working steps (2..6), the mean L gap between neighbouring working steps,
 * and `every`: how many steps apart two tones of this material must be to sit about 0.09 apart (1 = neighbouring steps).
 */
export function rampReport() {
  return RAMP_NAMES.map((name, i) => {
    const r = RAMP_LCH[i + 1]; let turn = r[6][2] - r[2][2]; if (turn > 180) turn -= 360; if (turn < -180) turn += 360;
    const gap = (r[6][0] - r[2][0]) / 4;
    return { name, hueTurn: Math.round(Math.abs(turn)), gap: +gap.toFixed(3), every: Math.max(1, Math.round(0.09 / gap)), reserved: RESERVED.includes(name) };
  });
}
/** L of a tone: for checking that the tones of one material are far enough apart to read as planes */
export const lightness = (ramp, step) => RAMP_LCH[typeof ramp === 'string' ? R[ramp] : ramp][Math.max(0, Math.min(7, step))][0];
