// Sprite frames for an actor module: one transparent 1x PNG per cel, all on one canvas so they stack. Node only.
//   node tools/frames.mjs <module.js> <outDir> [--facings S,SE,E,NE,N] [--clips idle,attack]
// Writes <outDir>/<clip>-<facing>-<cel>.png (cel counts from 0), holds.json { clip: [ms per cel] } and
// frames.json { canvas: [w, h], ground: [x, y], frames: [...] }: the ground point is the same pixel in every frame.
import fs from 'node:fs';
import path from 'node:path';
import { Img } from './png.mjs';
import { FACINGS, flatten } from './sheet.mjs';

const a = process.argv.slice(2), opt = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; };
const M = await import('file://' + path.resolve(a[0])), out = a[1] || 'out/frames';
const clips = opt('clips', Object.keys(M.clips).join(',')).split(','), facings = opt('facings', 'S,SE,E,NE,N').split(',');
const all = [];
for (const c of clips) for (const f of facings) M.clips[c].cels.forEach((_, i) => {
  const layers = [...(M.shadow ? [M.shadow(c, i, FACINGS.indexOf(f))] : []), ...M.frame(c, i, FACINGS.indexOf(f))];
  all.push({ name: `${c}-${f}-${i}`, b: flatten(layers) });
});
let l = 0, r = 0, t = 0, d = 0;
for (const { b } of all) { const q = b.bounds(); if (!q) continue; l = Math.max(l, b.ox - q.x); r = Math.max(r, q.x + q.w - b.ox); t = Math.max(t, b.oy - q.y); d = Math.max(d, q.y + q.h - b.oy); }
const pad = 2, W = l + r + pad * 2, H = t + d + pad * 2;
for (const { name, b } of all) { const im = new Img(W, H, null); im.buf(b, l + pad, t + pad, 1); im.save(path.join(out, name + '.png')); }
fs.writeFileSync(path.join(out, 'holds.json'), JSON.stringify(Object.fromEntries(clips.map((c) => [c, M.clips[c].cels.map((x) => x.hold)]))) + '\n');
fs.writeFileSync(path.join(out, 'frames.json'), JSON.stringify({ canvas: [W, H], ground: [l + pad, t + pad], frames: all.map((x) => x.name) }) + '\n');
console.log(`${all.length} frames, ${W}x${H}, ground point ${l + pad},${t + pad} -> ${out}`);
