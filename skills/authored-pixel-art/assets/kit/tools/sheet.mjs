// Contact sheets + lint for an actor module. Node only.
//   node tools/sheet.mjs <module.js> <outPrefix> [--clips run:E,S attack:E,S ...] [--k 5]
// The module exports: id, clips {name:{loop,cels:[{hold}]}}, frame(clip, cel, facing) -> Buf[] (layers, drawn in order, same anchor).
// Facings 0..7 = S SE E NE N NW W SW.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Img } from './png.mjs';
import { NORMALS, lint, Buf } from '../buf.js';
import { toneGaps } from '../rig/kit.js';
import { GROUNDS, rgb, toOklab } from '../palette.js';

export const FACINGS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];
/** flatten layers into one Buf with a common anchor */
export function flatten(layers) {
  let l = 1, t = 1, r = 1, b = 1; for (const s of layers) { l = Math.max(l, s.ox); t = Math.max(t, s.oy); r = Math.max(r, s.w - s.ox); b = Math.max(b, s.h - s.oy); }
  const o = new Buf(l + r, t + b, l, t); for (const s of layers) o.blit(s, l, t); return o;
}
const { floor: FLOOR, dark: DARK, light: LIGHT } = GROUNDS, GREY = [0xd4, 0xd4, 0xd4]; // the grounds your game really has: set them in palette.js
export function strip(frames, k, bg, view = 'albedo', pad = 4) {
  const bs = frames.map((f) => flatten(Array.isArray(f) ? f : [f])); let l = 0, r = 0, t = 0, b = 0;
  for (const s of bs) { const q = s.bounds(); if (!q) continue; l = Math.max(l, s.ox - q.x); r = Math.max(r, q.x + q.w - s.ox); t = Math.max(t, s.oy - q.y); b = Math.max(b, q.y + q.h - s.oy); }
  const cw = l + r + pad * 2, ch = t + b + pad * 2, im = new Img(cw * bs.length * k, ch * k, bg);
  bs.forEach((s, i) => im.buf(s, (i * cw + pad + l) * k, (pad + t) * k, k, view, NORMALS)); return im;
}
/** For each ground, the percentage of the figure that melts into it at 1x: pixels within `near` (OKLab distance) of the
 *  ground whose neighbours inside the figure are as close too, so a whole part fades rather than a one-pixel rim.
 *  Measured on the phase 1 test figures: parts the judges said vanished scored 16 to 25 on the dark ground; everything
 *  that read scored 10 or less. */
export function groundLoss(b, near = 0.08) {
  const lab = (c) => toOklab(c), far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) >= near;
  const G = { floor: lab(FLOOR), dark: lab(DARK), light: lab(LIGHT) }, out = {}; let px = 0; const col = new Map();
  for (let i = 0; i < b.w * b.h; i++) if (b.ramp[i]) { px++; col.set(i, lab(rgb(b.ramp[i], b.step[i]))); }
  for (const [k, g] of Object.entries(G)) {
    const near1 = (i) => col.has(i) && !far(col.get(i), g); let lost = 0;
    for (const i of col.keys()) {
      if (!near1(i)) continue; const x = i % b.w, y = (i / b.w) | 0;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => !b.at(x + dx, y + dy) || near1((y + dy) * b.w + x + dx))) lost++;
    }
    out[k] = +((100 * lost) / (px || 1)).toFixed(1);
  }
  return out;
}
/** stack images vertically */
export function stack(ims, bg = [20, 18, 26], gap = 6) {
  const w = Math.max(...ims.map((i) => i.w)), h = ims.reduce((s, i) => s + i.h + gap, 0), o = new Img(w, h, bg); let y = 0;
  for (const m of ims) { for (let j = 0; j < m.h; j++) o.d.set(m.d.subarray(j * m.w * 4, (j + 1) * m.w * 4), ((y + j) * w) * 4); y += m.h + gap; }
  return o;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {   // only when run as a command, so the helpers can be imported
  const [, , mod, out, ...rest] = process.argv; const M = await import('file://' + path.resolve(mod));
  const kArg = rest.indexOf('--k'), K = kArg >= 0 ? +rest[kArg + 1] : 5;
  const ci = rest.indexOf('--clips'); const want = ci >= 0 ? rest.slice(ci + 1).filter((s) => !s.startsWith('--') && s.includes(':')) : Object.keys(M.clips).map((c) => c + ':S,E');
  const F = (c, i, f) => M.frame(c, i, f), idle = M.clips.idle ? 'idle' : Object.keys(M.clips)[0];
  const five = [0, 1, 2, 3, 4].map((f) => F(idle, 0, f)), eight = [0, 1, 2, 3, 4, 5, 6, 7].map((f) => F(idle, 0, f));
  console.log(stack([strip(five, 7, FLOOR), strip(five, 7, FLOOR, 'normal')]).save(`${out}-static.png`));
  console.log(stack([strip(eight, 1, FLOOR), strip(eight, 1, DARK), strip(eight, 1, LIGHT), strip(eight, 1, GREY), strip(eight, 1, GREY, 'value'), strip(eight, 1, FLOOR, 'sil'), strip(eight, 3, FLOOR), strip(eight, 3, FLOOR, 'sil')]).save(`${out}-eight.png`));
  for (const w of want) {
    const [c, fs] = w.split(':'); if (!M.clips[c]) { console.log('no clip', c); continue; }
    const ims = fs.split(',').map((f) => strip(M.clips[c].cels.map((_, i) => F(c, i, FACINGS.indexOf(f))), K, FLOOR)); console.log(stack(ims).save(`${out}-${c}.png`), M.clips[c].cels.map((x) => x.hold).join('/'));
  }
  for (const f of [0, 1, 2, 3, 4]) console.log(FACINGS[f], JSON.stringify(lint(flatten(F(idle, 0, f)))));
  console.log('lost into each ground (% of the figure that fades into it at 1x; above about 10 on a floor it stands on, a part is vanishing):',
    [0, 1, 2, 3, 4].map((f) => `${FACINGS[f]} ${Object.entries(groundLoss(flatten(F(idle, 0, f)))).map(([k, v]) => `${k} ${v}`).join(' ')}`).join('   '));
  if (M.kit) console.log('tone gaps (L between neighbouring tones of a material; about 0.09-0.2 reads as planes):', toneGaps(M.kit).map((r) => `${r.row} ${r.gaps.join(' ')}`).join('   '));
}
