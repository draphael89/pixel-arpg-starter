// Writes refs/fixtures/crop-cases.png and crop-cases.json: a noisy grey sheet (like an image
// model's) with the cases a crop finder must get right, and the true box of each. tools/check.mjs
// runs find-crops on it. Cases marked limit: true are known misses the tool reports instead.
//   node tools/make-crop-cases.mjs
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePng } from './png.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'refs', 'fixtures');
const W = 1000, H = 260, px = new Float32Array(W * H * 3).fill(212);
let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
const put = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const o = (y * W + x) * 3; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; };
const rect = (x, y, w, h, c) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(i, j, c); };
const shadow = (cx, cy, rx, ry, maxD) => { for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++) { const f = 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2; if (f <= 0) continue; const k = 1 - maxD * Math.pow(f, 0.8); const o = (y * W + x) * 3; for (let c = 0; c < 3; c++) px[o + c] *= k; } };
const outlined = (x, y, w, h, fill, line = [42, 36, 34]) => { rect(x, y, w, h, line); rect(x + 2, y + 2, w - 4, h - 4, fill); };
const truth = [];
// A: coloured outlined item + soft shadow
shadow(70, 200, 45, 14, 0.4); outlined(50, 120, 40, 80, [150, 92, 48]); truth.push({ name: 'A coloured + shadow', rect: [50, 120, 40, 80] });
// B: flat pale grey item, alone, hard edge
rect(150, 120, 40, 80, [185, 190, 196]); truth.push({ name: 'B pale alone', rect: [150, 120, 40, 80] });
// C: pale grey outlined item + soft shadow
shadow(270, 200, 45, 14, 0.4); outlined(250, 120, 40, 80, [188, 192, 198]); truth.push({ name: 'C pale outlined + shadow', rect: [250, 120, 40, 80] });
// D: pale body with dark details, no outline, soft shadow touching it
shadow(370, 200, 45, 14, 0.4); rect(350, 120, 40, 80, [180, 184, 190]); rect(358, 135, 5, 5, [40, 40, 50]); rect(377, 135, 5, 5, [40, 40, 50]); rect(360, 170, 20, 4, [60, 50, 50]);
truth.push({ name: 'D pale body + details + shadow', rect: [350, 120, 40, 80], limit: true });
// E: two coloured items whose shadows overlap
shadow(470, 200, 40, 14, 0.45); shadow(530, 200, 40, 14, 0.45);
outlined(455, 130, 30, 70, [70, 110, 160]); outlined(515, 130, 30, 70, [160, 60, 60]);
truth.push({ name: 'E1 left of pair', rect: [455, 130, 30, 70] }, { name: 'E2 right of pair', rect: [515, 130, 30, 70] });
// F: coloured item with a faint shadow
shadow(650, 200, 45, 12, 0.16); outlined(630, 120, 40, 80, [120, 140, 70]); truth.push({ name: 'F faint shadow', rect: [630, 120, 40, 80] });
// G: pale item with a 1 px soft edge, alone
rect(749, 119, 42, 82, [198, 201, 204]); rect(750, 120, 40, 80, [182, 186, 192]); truth.push({ name: 'G pale soft edge', rect: [749, 119, 42, 82] });
// H: pale outlined item, no shadow
outlined(850, 120, 40, 80, [196, 198, 202]); truth.push({ name: 'H pale outlined alone', rect: [850, 120, 40, 80] });
const rgba = new Uint8Array(W * H * 4);
for (let i = 0; i < W * H; i++) { for (let c = 0; c < 3; c++) rgba[i * 4 + c] = Math.max(0, Math.min(255, Math.round(px[i * 3 + c] + gauss() * 3.5))); rgba[i * 4 + 3] = 255; }
writeFileSync(join(OUT, 'crop-cases.png'), encodePng(W, H, rgba));
writeFileSync(join(OUT, 'crop-cases.json'), JSON.stringify(truth, null, 1) + '\n');
console.log(`wrote ${truth.length} cases to ${OUT}`);
