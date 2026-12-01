// Copied from pixel-arpg-starter/tools/find-crops.mjs by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Find every item on a reference sheet drawn on a flat background, and print the crop
// rectangles to paste into refRect. Also writes an annotated copy with numbered boxes.
//
//   node find-crops.mjs sheet.png [--out annotated.png] [--tol 24] [--merge 4] [--min 80] [--pad 0]
//                                 [--shadows drop|keep] [--bg #d4d4d4]
//
//   --tol      how different from the background a pixel must be to count as art (max channel diff)
//   --merge    gap in pixels to bridge (gaps up to 2x this close), so a flame floating above its bowl
//              stays one item; too large and neighbouring items fuse (check the annotated copy)
//   --shadows  drop (default): soft contact shadows, i.e. pixels that are a uniformly darkened copy
//              of the background, are not art, so they neither stretch boxes nor join neighbours;
//              keep: count them (use if a pale, neutral-grey item loses its edges)
//   --min    smallest item area to keep (drops specks and noise)
//   --pad    padding added around each box (default 0: a tight box, which is what refRect wants)
//   --bg     background colour; default: the most common colour along the image border
//
// Output: one line per item, in reading order (rows, then left to right):
//   #1  x=40 y=36 w=118 h=190   refRect: [40, 36, 118, 190]

import { readFileSync, writeFileSync } from 'node:fs';
import { decodePng, encodePng } from './png.mjs';
import { Img } from './image.mjs';

const args = process.argv.slice(2);
const VALUED = new Set(['--out', '--tol', '--merge', '--min', '--pad', '--shadows', '--bg']);
const file = args.find((a, i) => !a.startsWith('--') && !VALUED.has(args[i - 1]));
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
if (!file) { console.error('usage: node find-crops.mjs sheet.png [--out annotated.png] [--tol 24] [--merge 4] [--min 80] [--pad 0] [--shadows drop|keep] [--bg #rrggbb]'); process.exit(2); }
const TOL = Number(opt('--tol', 24)), MERGE = Number(opt('--merge', 4)), MIN = Number(opt('--min', 80)), PAD = Number(opt('--pad', 0));
const DROP_SHADOWS = opt('--shadows', 'drop') !== 'keep';
const OUT = opt('--out', file.replace(/\.png$/i, '') + '.crops.png');

const { w, h, rgba } = decodePng(readFileSync(file));

// background: explicit, or the most common (quantised) colour on the border
let bg;
if (opt('--bg')) { const v = parseInt(opt('--bg').replace('#', ''), 16); bg = [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
else {
  const counts = new Map();
  const add = (x, y) => { const o = (y * w + x) * 4; const k = ((rgba[o] >> 3) << 10) | ((rgba[o + 1] >> 3) << 5) | (rgba[o + 2] >> 3); counts.set(k, (counts.get(k) ?? 0) + 1); };
  for (let x = 0; x < w; x++) { add(x, 0); add(x, h - 1); }
  for (let y = 0; y < h; y++) { add(0, y); add(w - 1, y); }
  const k = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  bg = [((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4];
}

// art mask. A soft contact shadow is the background darkened evenly in all three channels
// (same hue, lower value); art differs in hue, or is much darker (outlines), or lighter.
let shadowPx = 0;
const mask = new Uint8Array(w * h);
for (let i = 0; i < w * h; i++) {
  const o = i * 4;
  if (rgba[o + 3] < 32) continue;
  if (Math.max(Math.abs(rgba[o] - bg[0]), Math.abs(rgba[o + 1] - bg[1]), Math.abs(rgba[o + 2] - bg[2])) <= TOL) continue;
  if (DROP_SHADOWS) {
    const r0 = rgba[o] / Math.max(1, bg[0]), r1 = rgba[o + 1] / Math.max(1, bg[1]), r2 = rgba[o + 2] / Math.max(1, bg[2]);
    const m = (r0 + r1 + r2) / 3, spread = Math.max(Math.abs(r0 - m), Math.abs(r1 - m), Math.abs(r2 - m));
    if (m >= 0.6 && m < 0.97 && spread <= 0.04) { shadowPx++; continue; }
  }
  mask[i] = 1;
}

// bridge small gaps: dilate by MERGE (separable box), then label connected regions
const dil = new Uint8Array(w * h), tmp = new Uint8Array(w * h);
for (let y = 0; y < h; y++) { let run = -1e9; for (let x = 0; x < w; x++) { if (mask[y * w + x]) run = x; if (x - run <= MERGE) tmp[y * w + x] = 1; } run = 1e9; for (let x = w - 1; x >= 0; x--) { if (mask[y * w + x]) run = x; if (run - x <= MERGE) tmp[y * w + x] = 1; } }
for (let x = 0; x < w; x++) { let run = -1e9; for (let y = 0; y < h; y++) { if (tmp[y * w + x]) run = y; if (y - run <= MERGE) dil[y * w + x] = 1; } run = 1e9; for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) run = y; if (run - y <= MERGE) dil[y * w + x] = 1; } }

const label = new Int32Array(w * h).fill(-1), boxes = [];
const stack = new Int32Array(w * h);
for (let s = 0; s < w * h; s++) {
  if (!dil[s] || label[s] >= 0) continue;
  const id = boxes.length, b = { x0: w, y0: h, x1: -1, y1: -1, area: 0 };
  let top = 0; stack[top++] = s; label[s] = id;
  while (top) {
    const i = stack[--top], x = i % w, y = (i / w) | 0;
    if (mask[i]) { b.area++; if (x < b.x0) b.x0 = x; if (y < b.y0) b.y0 = y; if (x > b.x1) b.x1 = x; if (y > b.y1) b.y1 = y; }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (dil[j] && label[j] < 0) { label[j] = id; stack[top++] = j; }
    }
  }
  boxes.push(b);
}

let items = boxes.filter((b) => b.area >= MIN && b.x1 >= 0).map((b) => ({
  x: Math.max(0, b.x0 - PAD), y: Math.max(0, b.y0 - PAD),
  w: Math.min(w - 1, b.x1 + PAD) - Math.max(0, b.x0 - PAD) + 1, h: Math.min(h - 1, b.y1 + PAD) - Math.max(0, b.y0 - PAD) + 1, area: b.area,
}));

// reading order: group into rows by vertical overlap, then left to right
items.sort((a, b) => a.y - b.y);
const rows = [];
for (const it of items) {
  const row = rows.find((r) => it.y < r.bottom && it.y + it.h > r.top);
  if (row) { row.items.push(it); row.top = Math.min(row.top, it.y); row.bottom = Math.max(row.bottom, it.y + it.h); }
  else rows.push({ top: it.y, bottom: it.y + it.h, items: [it] });
}
rows.sort((a, b) => a.top - b.top);
items = rows.flatMap((r) => r.items.sort((a, b) => a.x - b.x));

// annotated copy
const img = new Img(w, h, 0, 0);
img.rgba.set(rgba);
items.forEach((it, i) => {
  const c = 0xff2a6d;
  img.fill(it.x, it.y, it.w, 1, c); img.fill(it.x, it.y + it.h - 1, it.w, 1, c);
  img.fill(it.x, it.y, 1, it.h, c); img.fill(it.x + it.w - 1, it.y, 1, it.h, c);
  const label = `${i + 1}`, s = Math.max(2, Math.round(Math.min(w, h) / 220));
  img.fill(it.x, Math.max(0, it.y - 6 * s - 2), (label.length * 4 + 1) * s, 6 * s + 2, c);
  img.text(label, it.x + s, Math.max(0, it.y - 6 * s - 1) + 1, 0xffffff, s);
});
writeFileSync(OUT, encodePng(w, h, img.rgba));

console.log(`${file}: ${w}x${h}, background #${bg.map((v) => v.toString(16).padStart(2, '0')).join('')}, ${items.length} item(s)${shadowPx ? `, ${shadowPx} shadow pixels ignored` : ''}`);
items.forEach((it, i) => console.log(`#${String(i + 1).padEnd(3)} x=${it.x} y=${it.y} w=${it.w} h=${it.h}   refRect: [${it.x}, ${it.y}, ${it.w}, ${it.h}]`));
console.log(`annotated: ${OUT}`);
if (!items.length) console.log('no items found: check --bg / --tol, or the background is not flat');
