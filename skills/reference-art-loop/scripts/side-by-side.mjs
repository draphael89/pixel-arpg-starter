// Copied from pixel-arpg-starter/tools/side-by-side.mjs by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Put a reference crop next to one or more renders of the code-painted piece, at the same
// display size, with labels. Works with any engine: export the piece as a PNG first.
//
//   node side-by-side.mjs --ref sheet.png --rect x,y,w,h --piece snapped.png [--piece lit.png ...]
//                         [--label REF,SNAPPED,LIT] [--scale 8] [--diff] [--out compare.png]
//
// The reference is fitted into the same box as the scaled piece (area-averaged when
// shrinking), because references are rarely on the pixel grid and the piece is.
//
// --diff adds a DIFF panel and prints two numbers that make "does it match?" checkable:
//   silhouette IoU  overlap of the piece's covered pixels with the reference's non-background
//                   pixels, both at the piece's size (1.0 = same shape)
//   colour ΔE       mean OKLab distance over pixels both cover (0 = identical; about 0.02 is
//                   the smallest step people notice, 0.1 a clearly different shade), and the
//                   share of those pixels past 0.1
// The panel shows magenta where the colours differ and cyan or yellow where only one side
// has a pixel. Read the numbers as a trend between iterations, not as a pass mark: a
// reference drawn with soft shading will never reach zero.

import { readFileSync, writeFileSync } from 'node:fs';
import { decodePng, encodePng } from './png.mjs';
import { Img, textWidth } from './image.mjs';

/** sRGB bytes to OKLab (Björn Ottosson), so colour distance tracks what people see */
function oklab(r8, g8, b8) {
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const r = lin(r8), g = lin(g8), b = lin(b8);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

const args = process.argv.slice(2);
const all = (k) => args.flatMap((a, i) => (a === k ? [args[i + 1]] : []));
const one = (k, d) => all(k)[0] ?? d;
const refPath = one('--ref'), pieces = all('--piece'), DIFF = args.includes('--diff');
if (!refPath || !pieces.length) { console.error('usage: node side-by-side.mjs --ref sheet.png --rect x,y,w,h --piece piece.png [--piece ...] [--label A,B] [--scale N] [--diff] [--out out.png]'); process.exit(2); }

const ref = decodePng(readFileSync(refPath));
const rect = (one('--rect') ?? `0,0,${ref.w},${ref.h}`).split(',').map(Number);
// Trim each piece to its covered pixels: find-crops gives a tight reference box, so a
// piece's empty canvas margins would otherwise stretch it and sink the IoU of a perfect match.
function trim(img) {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (img.rgba[(y * img.w + x) * 4 + 3] > 127) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (x1 < 0 || (x0 === 0 && y0 === 0 && x1 === img.w - 1 && y1 === img.h - 1)) return img;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) rgba.set(img.rgba.subarray(((y0 + y) * img.w + x0) * 4, ((y0 + y) * img.w + x1 + 1) * 4), y * w * 4);
  return { w, h, rgba };
}
const imgs = pieces.map((p) => trim(decodePng(readFileSync(p))));
const pw = Math.max(...imgs.map((i) => i.w)), ph = Math.max(...imgs.map((i) => i.h));
// big enough to judge by eye: about 360 px tall by default
const S = Number(one('--scale', Math.max(2, Math.min(16, Math.round(360 / Math.max(pw, ph))))));
const labels = (one('--label') ?? ['REF', ...pieces.map((p) => p.split('/').pop().replace(/\.png$/i, ''))].join(',')).split(',');
if (DIFF) labels[1 + imgs.length] = labels[1 + imgs.length] ?? 'DIFF';
const cw = Math.max(pw * S, ...labels.map((l) => textWidth(l) + 4)), ch = ph * S, PAD = 12, GAP = 10, HEAD = 18;
const cols = 1 + imgs.length + (DIFF ? 1 : 0);
const out = new Img(PAD * 2 + cols * cw + (cols - 1) * GAP, PAD * 2 + HEAD + ch + (DIFF ? 22 : 0), 0x14131a);

// the reference at the first piece's own size, for the diff
let metrics = null, diffRgba = null;
if (DIFF) {
  const p = imgs[0], small = new Img(p.w, p.h, 0, 0);
  small.blitFit(ref.rgba, ref.w, rect, 0, 0, p.w, p.h);
  // background colour: most common colour along the crop's border in the full-size sheet
  const counts = new Map();
  const [rx, ry, rw, rh] = rect;
  const add = (x, y) => { const o = (y * ref.w + x) * 4; const k = ((ref.rgba[o] >> 3) << 10) | ((ref.rgba[o + 1] >> 3) << 5) | (ref.rgba[o + 2] >> 3); counts.set(k, (counts.get(k) ?? 0) + 1); };
  for (let x = rx; x < rx + rw; x++) { add(x, ry); add(x, ry + rh - 1); }
  for (let y = ry; y < ry + rh; y++) { add(rx, y); add(rx + rw - 1, y); }
  const k = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const bg = [((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4];
  let inter = 0, uni = 0, dsum = 0, dn = 0, dfar = 0;
  diffRgba = new Uint8Array(p.w * p.h * 4);
  for (let i = 0; i < p.w * p.h; i++) {
    const o = i * 4, inPiece = p.rgba[o + 3] > 127;
    const inRef = small.rgba[o + 3] > 127 && Math.max(Math.abs(small.rgba[o] - bg[0]), Math.abs(small.rgba[o + 1] - bg[1]), Math.abs(small.rgba[o + 2] - bg[2])) > 24;
    if (inPiece || inRef) uni++;
    if (inPiece && inRef) {
      inter++;
      const a = oklab(p.rgba[o], p.rgba[o + 1], p.rgba[o + 2]), b = oklab(small.rgba[o], small.rgba[o + 1], small.rgba[o + 2]);
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      dsum += d; dn++; if (d > 0.1) dfar++;
      const v = Math.round(40 + 215 * Math.min(1, d / 0.2));
      diffRgba.set([v, 0, v, 255], o);
    } else if (inPiece) diffRgba.set([0, 200, 220, 255], o);       // piece only: cyan
    else if (inRef) diffRgba.set([230, 200, 0, 255], o);           // reference only: yellow
  }
  metrics = { iou: uni ? inter / uni : 0, colour: dn ? dsum / dn : 0, far: dn ? dfar / dn : 0 };
}

for (let c = 0; c < cols; c++) {
  const x = PAD + c * (cw + GAP), y = PAD + HEAD;
  out.text(labels[c] ?? '', x, PAD, 0x8a8696);
  out.checker(x, y, cw, ch);
  if (c === 0) out.blitFit(ref.rgba, ref.w, rect, x, y, cw, ch);
  else if (c <= imgs.length) { const im = imgs[c - 1]; out.blit(im.rgba, im.w, im.h, x + ((cw - im.w * S) >> 1), y + ((ch - im.h * S) >> 1), S); }
  else { const p = imgs[0]; out.blit(diffRgba, p.w, p.h, x + ((cw - p.w * S) >> 1), y + ((ch - p.h * S) >> 1), S); }
}
if (metrics) out.text(`SILHOUETTE IOU ${metrics.iou.toFixed(2)}   COLOUR DIFF ${(metrics.colour * 100).toFixed(0)}%`, PAD, PAD + HEAD + ch + 8, 0xd8d4c8);
const file = one('--out', 'compare.png');
writeFileSync(file, encodePng(out.w, out.h, out.rgba));
console.log(`wrote ${file} (${out.w}x${out.h}, piece x${S}, ref crop [${rect.join(', ')}])`);
if (metrics) console.log(`silhouette IoU ${metrics.iou.toFixed(3)}, colour ΔE ${metrics.colour.toFixed(3)} mean, ${Math.round(metrics.far * 100)}% of shared pixels past 0.1 (vs ${pieces[0].split('/').pop()})`);
