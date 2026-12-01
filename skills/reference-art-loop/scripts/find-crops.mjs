// Copied from pixel-arpg-starter/tools/find-crops.mjs by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Find every item on a reference sheet drawn on a flat background, and print the crop
// rectangles to paste into refRect. Also writes an annotated copy with numbered boxes.
//
//   node find-crops.mjs sheet.png [--out annotated.png] [--tol 24] [--merge 4] [--min 80] [--pad 0]
//                                 [--shadows drop|all|keep] [--bg #d4d4d4]
//
//   --tol      how different from the background a pixel must be to count as art (max channel diff)
//   --merge    gap in pixels to bridge (gaps up to 2x this close), so a flame floating above its bowl
//              stays one item; too large and neighbouring items fuse (check the annotated copy)
//   --shadows  drop (default): soft contact shadows are not art, so they neither stretch boxes nor
//              join neighbours. A shadow is a region that is a uniformly darkened copy of the
//              background AND touches an object that casts it AND does not enclose any of that
//              object's details. So a pale neutral-grey item (stone, steel, bone) stays art when it
//              stands alone, holds details, or is mostly ringed by an outline.
//              all: drop every uniformly darkened region (the old rule; loses pale grey items)
//              keep: count shadows as art (boxes then include them)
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
if (!file) { console.error('usage: node find-crops.mjs sheet.png [--out annotated.png] [--tol 24] [--merge 4] [--min 80] [--pad 0] [--shadows drop|all|keep] [--bg #rrggbb]'); process.exit(2); }
const TOL = Number(opt('--tol', 24)), MERGE = Number(opt('--merge', 4)), MIN = Number(opt('--min', 80)), PAD = Number(opt('--pad', 0));
const SHADOWS = opt('--shadows', 'drop');
if (!['drop', 'all', 'keep'].includes(SHADOWS)) { console.error('--shadows takes drop, all or keep'); process.exit(2); }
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

// art mask. Each pixel is background (within --tol of it), a shadow candidate (the background
// darkened evenly in all three channels: same hue, lower value) or art (differs in hue, or is
// much darker, like outlines, or lighter).
const N = w * h, BG = 0, CAND = 1, ART = 2;
// the darkest a shadow gets, as a fraction of the background (model shadows reach about 0.55);
// darker neutral pixels (outlines, eyes) are always art
const SHADOW_DARKEST = 0.45;
const cls = new Uint8Array(N);
const isBg = (o) => rgba[o + 3] < 32 || Math.max(Math.abs(rgba[o] - bg[0]), Math.abs(rgba[o + 1] - bg[1]), Math.abs(rgba[o + 2] - bg[2])) <= TOL;
for (let i = 0; i < N; i++) {
  if (isBg(i * 4)) { cls[i] = BG; continue; }
  // judge hue on the 3x3 average of the non-background pixels around this one, so pixel noise
  // does not speckle a pale item or a shadow into art, and edges never blend with the background
  const x = i % w, y = (i / w) | 0; let r = 0, g = 0, b = 0, n = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    const o = (ny * w + nx) * 4; if (isBg(o)) continue;
    r += rgba[o]; g += rgba[o + 1]; b += rgba[o + 2]; n++;
  }
  const r0 = r / n / Math.max(1, bg[0]), r1 = g / n / Math.max(1, bg[1]), r2 = b / n / Math.max(1, bg[2]);
  const m = (r0 + r1 + r2) / 3, spread = Math.max(Math.abs(r0 - m), Math.abs(r1 - m), Math.abs(r2 - m));
  cls[i] = m >= SHADOW_DARKEST && m < 0.97 && spread <= 0.04 ? CAND : ART;
}

/** 8-connected labels of the pixels where keep(i) holds; returns { lab, size } */
function components(keep) {
  const lab = new Int32Array(N).fill(-1), size = [], st = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (lab[s] >= 0 || !keep(s)) continue;
    const id = size.length; let n = 0, top = 0; st[top++] = s; lab[s] = id;
    while (top) {
      const i = st[--top], x = i % w, y = (i / w) | 0; n++;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, j = ny * w + nx;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && lab[j] < 0 && keep(j)) { lab[j] = id; st[top++] = j; }
      }
    }
    size.push(n);
  }
  return { lab, size };
}

// Decide each grey region. Real art nearby counts only in clumps of DETAIL+ pixels, so noise
// specks inside a shadow neither cast it nor count as details it encloses.
const DETAIL = 12;
let shadowPx = 0, greyKept = [];
if (SHADOWS !== 'keep') {
  const art = components((i) => cls[i] === ART), cand = components((i) => cls[i] === CAND);
  const nc = cand.size.length;
  const caster = new Uint8Array(nc), edge = new Int32Array(nc), edgeOnArt = new Int32Array(nc);
  // which grey region (or -2 for background / the image edge) surrounds each art clump; -3 if several
  const around = new Int32Array(art.size.length).fill(-1);
  const meet = (a, v) => { around[a] = around[a] === -1 || around[a] === v ? v : -3; };
  for (let i = 0; i < N; i++) {
    const x = i % w, y = (i / w) | 0;
    if (cls[i] === ART) {
      if (art.size[art.lab[i]] < DETAIL) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) { meet(art.lab[i], -2); continue; }
        const j = ny * w + nx;
        if (cls[j] === CAND) meet(art.lab[i], cand.lab[j]); else if (cls[j] === BG) meet(art.lab[i], -2);
      }
    } else if (cls[i] === CAND) {
      const c = cand.lab[i]; let onEdge = false, onArt = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) { onEdge = true; continue; }
        const j = ny * w + nx;
        if (cls[j] === CAND) continue;
        onEdge = true;
        if (cls[j] === ART && art.size[art.lab[j]] >= DETAIL) { onArt = true; caster[c] = 1; }
      }
      if (onEdge) { edge[c]++; if (onArt) edgeOnArt[c]++; }
    }
  }
  const encloses = new Uint8Array(nc);
  around.forEach((v) => { if (v >= 0) encloses[v] = 1; });
  const isShadow = new Uint8Array(nc);
  // shadow: cast by something, encloses none of its details, not mostly ringed by an outline.
  // A small grey speck with nothing casting it is noise, so it counts as background too.
  for (let c = 0; c < nc; c++) isShadow[c] = SHADOWS === 'all' || (caster[c] && !encloses[c] && edgeOnArt[c] < 0.6 * edge[c]) || (!caster[c] && cand.size[c] < MIN) ? 1 : 0;
  const box = new Map();
  for (let i = 0; i < N; i++) {
    if (cls[i] !== CAND) continue;
    const c = cand.lab[i];
    if (isShadow[c]) { cls[i] = BG; shadowPx++; continue; }
    cls[i] = ART;
    if (cand.size[c] >= MIN) { const x = i % w, y = (i / w) | 0, b = box.get(c) ?? { x0: x, y0: y, x1: x, y1: y }; b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y); box.set(c, b); }
  }
  greyKept = [...box.values()];
  // noise leaves specks inside shadows (a pixel whose channels drift apart reads as art); without
  // this, bridging gaps glues them to the item and stretches its box
  const near = new Uint8Array(art.size.length);
  for (let i = 0; i < N; i++) {
    if (cls[i] !== ART || art.lab[i] < 0 || art.size[art.lab[i]] >= DETAIL) continue;
    const x = i % w, y = (i / w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && cand.lab[ny * w + nx] >= 0 && isShadow[cand.lab[ny * w + nx]]) near[art.lab[i]] = 1;
    }
  }
  for (let i = 0; i < N; i++) if (cls[i] === ART && art.lab[i] >= 0 && near[art.lab[i]]) cls[i] = BG;
} else for (let i = 0; i < N; i++) if (cls[i] === CAND) cls[i] = ART;
const mask = new Uint8Array(N);
for (let i = 0; i < N; i++) mask[i] = cls[i] === ART ? 1 : 0;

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
if (greyKept.length && SHADOWS === 'drop') console.log(`kept ${greyKept.length} grey region(s) as art (a pale item, not a shadow: alone, holding details or outlined): ${greyKept.map((b) => `[${b.x0}, ${b.y0}, ${b.x1 - b.x0 + 1}, ${b.y1 - b.y0 + 1}]`).join(' ')}; if one is really a shadow, try --shadows all`);
items.forEach((it, i) => console.log(`#${String(i + 1).padEnd(3)} x=${it.x} y=${it.y} w=${it.w} h=${it.h}   refRect: [${it.x}, ${it.y}, ${it.w}, ${it.h}]`));
console.log(`annotated: ${OUT}`);
if (!items.length) console.log('no items found: check --bg / --tol, or the background is not flat');
