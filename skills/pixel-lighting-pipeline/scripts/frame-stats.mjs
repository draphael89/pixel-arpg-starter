// Copied from pixel-arpg-starter/tools/frame-stats.mjs by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Numbers to track while tuning lighting and dither on captured frames. They describe a
// frame; they don't judge it. Decide look changes with a blind side-by-side, and use these
// to see what a change did and to catch regressions.
//
//   node tools/frame-stats.mjs out/captures/game-seed7-final.png [more.png ...]
//
// Prints one JSON line per frame:
//   colours     distinct colours
//   isolatedPct opaque pixels whose colour differs from all 4 neighbours. Ordered dither,
//               speckle and 1 px diagonal lines all count, so it tracks how much of the
//               frame is dithered more than it measures noise
//   checkerPct  pixels inside a 2x2 checker (50% dither)
//   warmPct     non-void pixels tinted warm (r >= g >= b and r - b >= 24)
//   pool        around the largest bright warm cluster (a flame; with several in view, the
//               biggest one): mean brightness 12-48 px away
//               over mean brightness 96+ px away ("ratio"), and the pool's mean (r - b)
//               ("warmth"). Null when the frame has no flame.
// Frames upscaled by a whole number are measured at their internal resolution.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decodePng } from './png.mjs';

/** the whole-number factor a frame was upscaled by (1 for an internal-resolution capture) */
export function upscaleFactor({ w, h, rgba }) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  let g = 0;
  for (let y = 0; y < h; y += Math.max(1, (h / 60) | 0)) {
    let run = 1;
    for (let x = 1; x <= w; x++) {
      const o = (y * w + x) * 4, p = o - 4;
      if (x < w && rgba[o] === rgba[p] && rgba[o + 1] === rgba[p + 1] && rgba[o + 2] === rgba[p + 2] && rgba[o + 3] === rgba[p + 3]) { run++; continue; }
      g = gcd(g, run); run = 1;
      if (g === 1) return 1;
    }
  }
  return g || 1;
}

/** @param {{ w: number, h: number, rgba: Uint8Array }} img @param {{ voidColor?: number }} [o] */
export function frameStats(img, o = {}) {
  const k = upscaleFactor(img), w = Math.floor(img.w / k), h = Math.floor(img.h / k);
  const at = (x, y) => { const i = ((y * k) * img.w + x * k) * 4; return img.rgba[i + 3] < 128 ? -1 : (img.rgba[i] << 16) | (img.rgba[i + 1] << 8) | img.rgba[i + 2]; };
  const voidColor = o.voidColor ?? 0x0b0a10;
  const cols = new Set();
  let n = 0, isolated = 0, checker = 0, nonVoid = 0, warm = 0;
  let fx = 0, fy = 0, fn = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = at(x, y);
    if (c < 0) continue;
    cols.add(c);
    const r = c >> 16, g = (c >> 8) & 255, b = c & 255;
    if (r + g + b >= 48) { nonVoid++; if (r >= g && g >= b && r - b >= 24) warm++; }
    if (c === voidColor || x === 0 || y === 0 || x === w - 1 || y === h - 1) continue;
    n++;
    if (c !== at(x - 1, y) && c !== at(x + 1, y) && c !== at(x, y - 1) && c !== at(x, y + 1)) isolated++;
    const right = at(x + 1, y);
    if (right !== c && at(x, y + 1) === right && at(x + 1, y + 1) === c) checker++;
  }
  // flame: the largest 8-connected cluster of bright warm pixels
  const hot = new Uint8Array(w * h);
  // hot: bright warm pixels, the near-white flame core included (r - b >= 40, not b < 160)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = at(x, y); if (c >= 0 && (c >> 16) > 225 && ((c >> 8) & 255) > 140 && (c >> 16) - (c & 255) >= 40) hot[y * w + x] = 1; }
  for (let i = 0; i < w * h; i++) {
    if (hot[i] !== 1) continue;
    let sx = 0, sy = 0, n = 0; const stack = [i]; hot[i] = 2;
    while (stack.length) {
      const j = stack.pop(), x = j % w, y = (j / w) | 0; sx += x; sy += y; n++;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && hot[Y * w + X] === 1) { hot[Y * w + X] = 2; stack.push(Y * w + X); } }
    }
    if (n > fn) { fn = n; fx = sx; fy = sy; }
  }
  let pool = null;
  if (fn) {
    fx /= fn; fy /= fn;
    let nearN = 0, nearL = 0, nearWarm = 0, farN = 0, farL = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = at(x, y);
      if (c < 0) continue;
      const r = c >> 16, g = (c >> 8) & 255, b = c & 255;
      if (r + g + b < 48) continue;
      const d = Math.hypot(x - fx, y - fy), L = (r + g + b) / 765;
      if (d >= 12 && d <= 48) { nearN++; nearL += L; nearWarm += (r - b) / 255; } else if (d >= 96) { farN++; farL += L; }
    }
    const near = nearL / Math.max(1, nearN), far = farL / Math.max(1, farN);
    pool = { at: [Math.round(fx), Math.round(fy)], ratio: round(near / Math.max(1e-6, far)), warmth: round(nearWarm / Math.max(1, nearN), 3) };
  }
  const pct = (a, b) => round((100 * a) / Math.max(1, b), 1);
  return { size: `${w}x${h}`, upscale: k, colours: cols.size, isolatedPct: pct(isolated, n), checkerPct: pct(checker, n), warmPct: pct(warm, nonVoid), pool };
}

const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error('usage: node tools/frame-stats.mjs frame.png [more.png ...]'); process.exit(2); }
  for (const f of files) console.log(JSON.stringify({ file: f, ...frameStats(decodePng(readFileSync(f))) }));
}
