// Onion sheets for an actor module. Node only.
//   node tools/onion.mjs <actor module> <clip> <facing>[,facing...] [--k 4] [--out out/onion]
//   node tools/onion.mjs <actor module> --gate <prefix>      gate sheets with the contact shadow: eight, static, and one per clip
// Row 1: each cel over ghosts of the cel before (blue) and after (amber), with the weapon-tip path (yellow), head path (cyan), foot paths (green, pink);
//        the filled mark is this cel, the ring marks are the others. Row 2: all cels of the clip stacked, paths over. Row 3: silhouettes. Row 4: 1x.
// Reads layer tags ('shadow', 'smear' are left out of ghosts and silhouettes) and sockets(clip, cel, facing) when the module has them.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Img } from './png.mjs';
import { FACINGS, flatten, stack, strip } from './sheet.mjs';
import { GROUNDS } from '../palette.js';

const { floor: FLOOR, dark: DARK, light: LIGHT } = GROUNDS;
const C = { prev: [52, 92, 170], next: [196, 132, 52], tip: [255, 226, 70], head: [70, 230, 255], feet: [[120, 240, 110], [255, 120, 210]] };
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const solid = (l) => l.filter((b) => b.tag !== 'smear' && b.tag !== 'shadow');

function bounds(bufs, pts) {
  let l = 0, r = 0, t = 0, b = 0;
  for (const s of bufs) { const q = s.bounds(); if (!q) continue; l = Math.max(l, s.ox - q.x); r = Math.max(r, q.x + q.w - s.ox); t = Math.max(t, s.oy - q.y); b = Math.max(b, q.y + q.h - s.oy); }
  for (const [x, y] of pts) { l = Math.max(l, -x); r = Math.max(r, x + 1); t = Math.max(t, -y); b = Math.max(b, y + 1); }
  return { l: l + 4, r: r + 4, t: t + 4, b: b + 4 };
}
const ghost = (im, b, x, y, k, c) => { for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) if (b.ramp[j * b.w + i]) im.rect(x + (i - b.ox) * k, y + (j - b.oy) * k, k, k, c); };
function line(im, a, b, c) { const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1); for (let i = 0; i <= n; i++) im.rect(Math.round(a[0] + ((b[0] - a[0]) * i) / n), Math.round(a[1] + ((b[1] - a[1]) * i) / n), 1, 1, c); }
function pathOver(im, pts, x, y, k, c, now, loop) {
  const at = (p) => [x + p[0] * k + (k >> 1), y + p[1] * k + (k >> 1)];
  for (let i = loop ? 0 : 1; i < pts.length; i++) line(im, at(pts[(i + pts.length - 1) % pts.length]), at(pts[i]), c);
  pts.forEach((p, i) => { const q = at(p); if (i === now || now === -1) im.rect(q[0] - 2, q[1] - 2, 5, 5, c); else { im.rect(q[0] - 1, q[1] - 1, 3, 3, c); im.rect(q[0], q[1], 1, 1, [0, 0, 0]); } });
}
export function onion(M, clip, facing, k = 4) {
  const f = typeof facing === 'number' ? facing : FACINGS.indexOf(facing), meta = M.clips[clip], N = meta.cels.length, loop = !!meta.loop;
  const all = meta.cels.map((_, i) => M.frame(clip, i, f)), body = all.map((l) => flatten(solid(l))), full = all.map((l) => flatten(l));
  const S = M.sockets ? meta.cels.map((_, i) => M.sockets(clip, i, f)) : null;
  const tracks = S ? [[S.map((s) => s.head), C.head], ...S[0].feet.map((_, j) => [S.map((s) => s.feet[j]), C.feet[j % 2]]), [S.map((s) => s.tip), C.tip]] : [];
  const B = bounds(full, tracks.flatMap((t) => t[0])), cw = B.l + B.r, ch = B.t + B.b, r1 = new Img(cw * N * k, ch * k, FLOOR);
  const ov = (im, x, y, now) => tracks.forEach(([p, c]) => pathOver(im, p, x, y, k, c, now, loop));
  for (let i = 0; i < N; i++) {
    const x = (i * cw + B.l) * k, y = B.t * k; r1.rect(i * cw * k, 0, 1, ch * k, DARK); r1.rect(i * cw * k, y, cw * k, 1, mix(FLOOR, DARK, 0.5)); // ground line
    if (loop || i > 0) ghost(r1, body[(i + N - 1) % N], x, y, k, mix(FLOOR, C.prev, 0.55)); if (loop || i < N - 1) ghost(r1, body[(i + 1) % N], x, y, k, mix(FLOOR, C.next, 0.5));
    r1.buf(full[i], x, y, k); ov(r1, x, y, i);
  }
  const r2 = new Img(cw * k, ch * k, FLOOR); body.forEach((b, i) => ghost(r2, b, B.l * k, B.t * k, k, mix(FLOOR, i < N / 2 ? C.prev : C.next, 0.25 + (0.35 * (i % (N / 2))) / (N / 2)))); ov(r2, B.l * k, B.t * k, -1);
  return stack([r1, r2, strip(body, Math.max(2, k - 1), LIGHT, 'sil'), strip(full, 1, FLOOR)]);
}
export function gate(M, out, k = 5) {
  const idle = M.clips.idle ? 'idle' : Object.keys(M.clips)[0], F = (c, i, f) => [...(M.shadow ? [M.shadow(c, i, f)] : []), ...M.frame(c, i, f)], B = (f) => solid(M.frame(idle, 0, f));
  const five = [0, 1, 2, 3, 4], eight = [0, 1, 2, 3, 4, 5, 6, 7], E = eight.map((f) => F(idle, 0, f)), files = [];
  files.push(stack([strip(five.map((f) => F(idle, 0, f)), 7, FLOOR), strip(five.map(B), 7, FLOOR, 'normal')]).save(`${out}-static.png`));
  files.push(stack([strip(E, 1, FLOOR), strip(E, 1, DARK), strip(E, 1, LIGHT), strip(E, 1, [0xd4, 0xd4, 0xd4]), strip(eight.map(B), 1, FLOOR, 'sil'), strip(E, 3, FLOOR), strip(eight.map(B), 3, FLOOR, 'sil')]).save(`${out}-eight.png`));
  for (const c of Object.keys(M.clips)) files.push(stack(five.flatMap((f) => { const q = M.clips[c].cels.map((_, i) => F(c, i, f)); return [strip(q, k, FLOOR), strip(q, 1, FLOOR)]; })).save(`${out}-${c}.png`));
  return files;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {   // only when run as a command, so the helpers can be imported
  const a = process.argv.slice(2), opt = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; }, X = await import('file://' + path.resolve(a[0])), M = X.default ?? X;
  if (a.includes('--gate')) console.log(gate(M, opt('gate')).join('\n'));
  else {
    const [, clip, facing] = a; if (!M.clips[clip]) throw new Error(`no clip ${clip}: ${Object.keys(M.clips)}`);
    for (const f of facing.split(',')) { if (!FACINGS.includes(f)) throw new Error(`facing ${f}: ${FACINGS}`); console.log(onion(M, clip, f, +opt('k', 4)).save(`${opt('out', 'out/onion')}-${clip}-${f}.png`)); }
  }
}
