// crop-and-compare-props: crops.json -> 7 rects, left to right, IoU >= 0.85 vs true item bounds.
// usage: node check/grade-crops.mjs <outputs dir> files/props_sheet.png
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng } from './png.mjs';

const [dir, sheetPath] = process.argv.slice(2);
const { w, h, rgba } = decodePng(readFileSync(sheetPath));
// true bounds: the known cells, tightened to non-background pixels
const cells = [[40, 96], [192, 96], [344, 96], [496, 96], [648, 72], [776, 72], [904, 96]];
const isArt = (x, y) => { const o = (y * w + x) * 4; return Math.max(Math.abs(rgba[o] - 212), Math.abs(rgba[o + 1] - 212), Math.abs(rgba[o + 2] - 212)) > 24; };
const truth = cells.map(([x0, cw]) => {
  let a = w, b = h, c = -1, d = -1;
  for (let y = 0; y < h; y++) for (let x = x0; x < x0 + cw; x++) if (isArt(x, y)) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return [a, b, c - a + 1, d - b + 1];
});
const iou = (p, q) => {
  const ix = Math.max(0, Math.min(p[0] + p[2], q[0] + q[2]) - Math.max(p[0], q[0])), iy = Math.max(0, Math.min(p[1] + p[3], q[1] + q[3]) - Math.max(p[1], q[1]));
  const inter = ix * iy; return inter / (p[2] * p[3] + q[2] * q[3] - inter);
};
const f = join(dir, 'crops.json');
const res = { exists: existsSync(f), count: 0, ordered: false, ious: [], allTight: false, truth };
if (res.exists) {
  let j = JSON.parse(readFileSync(f, 'utf8'));
  if (!Array.isArray(j)) j = j.crops ?? j.items ?? Object.values(j);
  const rects = j.map((e) => (Array.isArray(e) ? e : e.rect ?? e.refRect ?? [e.x, e.y, e.w, e.h]));
  res.count = rects.length;
  res.ordered = rects.every((r, i) => i === 0 || r[0] > rects[i - 1][0]);
  res.ious = truth.map((t, i) => (rects[i] ? Math.round(iou(t, rects[i]) * 1000) / 1000 : 0));
  res.allTight = res.count === 7 && res.ious.every((v) => v >= 0.85);
}
console.log(JSON.stringify(res));
