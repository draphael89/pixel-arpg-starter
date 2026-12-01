// Pre-registered bar for "warm light visible" (set before measuring any arm):
// at least 5% of the frame's non-void pixels are warm-tinted (r >= g >= b and r - b >= 24).
// The flame alone is about 0.1% of a 480x270 frame, so passing needs a lit pool, not just the fire.
// usage: node check/warm.mjs frame.png [more.png ...]
import { readFileSync } from 'node:fs';
import { decodePng } from './png.mjs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
export function warmShare({ w, h, rgba }) {
  let n = 0, warm = 0, lum = 0;
  for (let i = 0; i < w * h; i++) { const o = i * 4, r = rgba[o], g = rgba[o + 1], b = rgba[o + 2]; if (r + g + b < 48) continue; n++; lum += r + g + b; if (r >= g && g >= b && r - b >= 24) warm++; }
  return { nonVoid: n, warmPct: +(100 * warm / Math.max(1, n)).toFixed(1), litMean: +(lum / Math.max(1, n) / 765).toFixed(3) };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]) && process.argv[2]) for (const f of process.argv.slice(2)) console.log(f.split('/').slice(-1)[0].padEnd(28), JSON.stringify(warmShare(decodePng(readFileSync(f)))));
