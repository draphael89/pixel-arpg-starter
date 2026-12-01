// crop-soft-model-sheet: crops.json -> 7 rects in order, IoU >= 0.85 vs generated truth
// (soft-sheet-truth.json beside this script: the generator's true item bounds for files/props_sheet.png).
// usage: node check/grade-soft-crops.mjs <outputs dir>
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = process.argv[2];
const truth = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'soft-sheet-truth.json'), 'utf8')).map((t) => t.rect);
const iou = (p, q) => { const ix = Math.max(0, Math.min(p[0] + p[2], q[0] + q[2]) - Math.max(p[0], q[0])), iy = Math.max(0, Math.min(p[1] + p[3], q[1] + q[3]) - Math.max(p[1], q[1])); const i = ix * iy; return i / (p[2] * p[3] + q[2] * q[3] - i); };
const f = join(dir, 'crops.json');
let j = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : [];
if (!Array.isArray(j)) j = j.crops ?? j.items ?? Object.values(j);
const rects = j.map((e) => (Array.isArray(e) ? e : e.rect ?? e.refRect ?? [e.x, e.y, e.w, e.h]));
const ious = truth.map((t, i) => (rects[i] ? Math.round(iou(t, rects[i]) * 1000) / 1000 : 0));
console.log(JSON.stringify({ count: rects.length, names: j.map((e) => e.name), ious, allTight: rects.length === 7 && ious.every((v) => v >= 0.85) }));
