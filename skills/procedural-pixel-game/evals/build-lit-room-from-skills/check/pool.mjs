// "A warm pool of light is visible": find the flame (brightest warm cluster), then compare the mean
// brightness of non-void pixels 12-48 px from it with those 96+ px away (scaled by the frame's
// internal resolution). Pre-registered bar: ratio >= 1.5 and the pool's mean r - b > 0.
// usage: node check/pool.mjs frame.png [more.png ...]
import { readFileSync } from 'node:fs';
import { decodePng } from './png.mjs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { detectScale } from './noise.mjs';
export function pool(img) {
  const k = detectScale(img), { w, h, rgba } = img;
  let fx = 0, fy = 0, fn = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; if (rgba[o] > 225 && rgba[o + 1] > 140 && rgba[o + 2] < 160) { fx += x; fy += y; fn++; } }
  if (!fn) return { flame: null };
  fx /= fn; fy /= fn;
  let ln = 0, ls = 0, lw = 0, fnn = 0, fs = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, r = rgba[o], g = rgba[o + 1], b = rgba[o + 2]; if (r + g + b < 48) continue;
    const d = Math.hypot(x - fx, y - fy) / k, L = (r + g + b) / 765;
    if (d >= 12 && d <= 48) { ln++; ls += L; lw += (r - b) / 255; } else if (d >= 96) { fnn++; fs += L; } }
  const near = ls / Math.max(1, ln), far = fs / Math.max(1, fnn);
  return { scale: k, flame: [Math.round(fx / k), Math.round(fy / k)], near: +near.toFixed(3), far: +far.toFixed(3), ratio: +(near / Math.max(1e-6, far)).toFixed(2), poolWarm: +(lw / Math.max(1, ln)).toFixed(3) };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]) && process.argv[2]) for (const f of process.argv.slice(2)) console.log(f.split('/').slice(-1)[0].padEnd(28), JSON.stringify(pool(decodePng(readFileSync(f)))));
