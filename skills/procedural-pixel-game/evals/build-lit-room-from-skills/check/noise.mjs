// Pixel-noise metrics for pixel art. Detects the integer upscale, downsamples, then reports:
//  orphan%: opaque pixels whose colour differs from all 4 neighbours (salt-and-pepper speckle)
//  checker%: pixels in a 2x2 checker (a b / b a) pattern (50% ordered dither)
//  colours per 100 px: colour count relative to area
import { readFileSync } from 'node:fs';
import { decodePng } from './png.mjs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
export function detectScale({ w, h, rgba }) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a); let g = 0;
  for (let y = 0; y < h; y += Math.max(1, (h / 60) | 0)) { let run = 1; for (let x = 1; x <= w; x++) { const same = x < w && [0, 1, 2, 3].every((c) => rgba[(y * w + x) * 4 + c] === rgba[(y * w + x - 1) * 4 + c]); if (same) run++; else { g = gcd(g, run); run = 1; if (g === 1) return 1; } } }
  return g || 1;
}
export function metrics(img, { bg = null, region = null } = {}) {
  const k = detectScale(img), w = Math.floor(img.w / k), h = Math.floor(img.h / k);
  const px = (x, y) => { const o = ((y * k) * img.w + x * k) * 4; return (img.rgba[o] << 16) | (img.rgba[o + 1] << 8) | img.rgba[o + 2] | (img.rgba[o + 3] < 128 ? -1 : 0); };
  const bgc = bg ?? px(0, 0);
  let n = 0, orphan = 0, checker = 0; const cols = new Set();
  const [x0, y0, x1, y1] = region ? region.map((v) => Math.floor(v / k)) : [0, 0, w, h];
  for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y++) for (let x = Math.max(1, x0); x < Math.min(w - 1, x1); x++) {
    const c = px(x, y); if (c === bgc || c < 0) continue; n++; cols.add(c);
    const nb = [px(x - 1, y), px(x + 1, y), px(x, y - 1), px(x, y + 1)];
    if (nb.every((v) => v !== c)) orphan++;
    const r = px(x + 1, y), d = px(x, y + 1), rd = px(x + 1, y + 1);
    if (r !== c && d === r && rd === c) checker++;
  }
  return { scale: k, px: n, orphanPct: +(100 * orphan / Math.max(1, n)).toFixed(1), checkerPct: +(100 * checker / Math.max(1, n)).toFixed(1), colours: cols.size };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]) && process.argv[2]) for (const f of process.argv.slice(2)) console.log(f.split('/').slice(-2).join('/').padEnd(34), JSON.stringify(metrics(decodePng(readFileSync(f)))));
