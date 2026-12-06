// Rig kit: what every code-authored actor shares. DOM-free.
// Local coordinates: x right, y DOWN, (0,0) = the pixel just right of / below the ground point. A sole row is y = -1.
// A kit = one actor's tone table + buffer size. All raster helpers take the kit first and write tones (glyphs), never RGB.
import { Buf, N_BILL, nid } from '../buf.js';
import { R, lightness } from '../palette.js';

// One normal per plane family: lit (left/up), front, right/down shade, up.
export const NRM = { l: nid(-0.45, 0.6, 0.65), f: N_BILL, r: nid(0.5, 0.65, 0.45), u: nid(-0.2, 0.35, 0.9) };

/**
 * tones: glyph -> [ramp, step, normal key 'l'|'f'|'r'|'u'].  shade: strings light->dark ('Hhk'): the tone a pixel takes behind a seam or
 * on a turned edge.  far: glyph -> glyph used for limbs on the far side.  size: [w, h, ox, oy].
 */
export function makeKit({ tones, shade, far = {}, size = [160, 144, 80, 92] }) {
  const T = {}, next = new Map(), key = (r, s) => R[r] * 8 + s;
  for (const [g, [r, s, n]] of Object.entries(tones)) { if (!R[r]) throw new Error('tone ' + g + ': ramp ' + r); T[g] = [r, s, NRM[n || 'f']]; }
  for (const row of shade) for (let i = 0; i < row.length; i++) { const a = T[row[i]], b = T[row[Math.min(i + 1, row.length - 1)]]; next.set(key(a[0], a[1]), [R[b[0]], b[1]]); }
  const [W, H, OX, OY] = size;
  return { T, far, shade, W, H, OX, OY, shadeOf: (r, s) => next.get(r * 8 + s) };
}
/**
 * The L gap between neighbouring tones of each shade row: [{ row: 'Hhk', gaps: [0.12, 0.25] }]. Tones of one material that sit under about
 * 0.07 apart melt into one at 1x; over about 0.3 they stop reading as one material. tools/sheet.mjs prints this when the module exports `kit`.
 */
export function toneGaps(k) {
  return k.shade.map((row) => ({ row, gaps: [...row].slice(1).map((g, i) => +(lightness(k.T[row[i]][0], k.T[row[i]][1]) - lightness(k.T[g][0], k.T[g][1])).toFixed(2)) }));
}
export const layer = (k) => new Buf(k.W, k.H, k.OX, k.OY);
/** set the pen to a tone */
export function tone(k, b, g, part = 0, em = 0) { const t = k.T[g]; if (!t) throw new Error('unknown tone "' + g + '"'); return b.set(t[0], t[1], { n: t[2], part, z: -1, em }); }
export const put = (k, b, g, x, y, part = 0) => tone(k, b, g, part).px(k.OX + Math.floor(x), k.OY + Math.floor(y));

/** throws on ragged rows or unknown glyphs. Call on every exported map at load: a map nobody stamps is a map nobody checked. */
export function checkMap(k, name, rows) {
  rows.forEach((r, j) => {
    if (r.length !== rows[0].length) throw new Error(`${name}: ragged row ${j} "${r}" (${r.length} vs ${rows[0].length})`);
    for (const c of r) if (c !== '.' && c !== ' ' && !k.T[c]) throw new Error(`${name}: glyph "${c}" row ${j}`);
  });
  return rows;
}
/** stamp an authored map with its top-left at local (x, y). opts: mirror, far, part, swap {glyph: glyph}, parts {glyph: part} */
export function stamp(k, b, rows, x, y, { mirror = false, far = false, part = 0, swap = null, parts = null } = {}) {
  const w = rows[0].length;
  rows.forEach((row, j) => {
    for (let i = 0; i < w; i++) {
      let g = row[mirror ? w - 1 - i : i]; if (g === '.' || g === ' ') continue;
      if (swap && swap[g]) g = swap[g]; const pt = (parts && parts[g]) ?? part; if (far) g = k.far[g] || g; put(k, b, g, x + i, y + j, pt);
    }
  });
  return b;
}

/** composite src over dst; where two parts of one ramp meet with < 2 steps between them the rear pixel takes its shade tone (inner seam) */
export function over(k, dst, src, { seam = true } = {}) {
  const w = dst.w, hit = [];
  if (seam) for (let i = w; i < dst.ramp.length - w; i++) {
    if (src.ramp[i] || !dst.ramp[i]) continue;
    for (const j of [i - 1, i + 1, i - w, i + w]) if (src.ramp[j] && src.ramp[j] === dst.ramp[i] && Math.abs(src.step[j] - dst.step[i]) < 2) { hit.push(i); break; }
  }
  for (const i of hit) { const s = k.shadeOf(dst.ramp[i], dst.step[i]); if (s) { dst.ramp[i] = s[0]; dst.step[i] = s[1]; } }
  dst.blit(src, k.OX, k.OY); return dst;
}
/** hard separation: dst pixels touching src become tone g (braid over hair, hand over coat). sides 'all' | 'right' (right of / below src) */
export function rim(k, dst, src, g, sides = 'all') {
  const w = dst.w, t = k.T[g], hit = [], N = sides === 'all' ? [-1, 1, -w, w] : [-1, -w];
  for (let i = w; i < dst.ramp.length - w; i++) if (dst.ramp[i] && !src.ramp[i] && N.some((d) => src.ramp[i + d])) hit.push(i);
  for (const i of hit) { dst.ramp[i] = R[t[0]]; dst.step[i] = t[1]; }
  return dst;
}
/** cast shadow `rows` px deep under a part about to be stamped (mantle over coat); parts in skip stay lit */
export function cast(k, dst, src, rows = 1, skip = null) {
  const w = dst.w, hit = [];
  for (let i = w * rows; i < dst.ramp.length; i++) { if (!dst.ramp[i] || src.ramp[i] || (skip && skip.has(dst.part[i]))) continue; for (let r = 1; r <= rows; r++) if (src.ramp[i - w * r]) { hit.push(i); break; } }
  for (const i of hit) { const s = k.shadeOf(dst.ramp[i], dst.step[i]); if (s) { dst.ramp[i] = s[0]; dst.step[i] = s[1]; } }
  return dst;
}
/** selective dark edge: silhouette pixels with an empty right (or lower) neighbour take the shade tone. Lit edges stay clean, nothing grows. */
export function turnEdge(k, b, parts = null, { below = false } = {}) {
  const w = b.w, hit = [];
  for (let i = w; i < b.ramp.length - w; i++) { if (!b.ramp[i] || (parts && !parts.has(b.part[i]))) continue; if (!b.ramp[i + 1] || (below && !b.ramp[i + w])) hit.push(i); }
  for (const i of hit) { const s = k.shadeOf(b.ramp[i], b.step[i]); if (s) { b.ramp[i] = s[0]; b.step[i] = s[1]; } }
  return b;
}
/** label 4-connected same-colour clusters: { id per pixel, px: [indices] per cluster } */
export function clusters(b) {
  const w = b.w, N4 = [1, -1, w, -w], key = (i) => b.ramp[i] * 8 + b.step[i], id = new Int32Array(b.ramp.length).fill(-1), px = [];
  for (let i = 0; i < b.ramp.length; i++) {
    if (!b.ramp[i] || id[i] >= 0) continue; const n = px.length, st = [i]; id[i] = n; px.push([]);
    while (st.length) { const j = st.pop(); px[n].push(j); for (const d of N4) if (id[j + d] < 0 && b.ramp[j + d] && key(j + d) === key(i)) { id[j + d] = n; st.push(j + d); } }
  }
  return { id, px };
}
/** clusters of <= max px join the biggest neighbouring colour (same ramp first). Parts in keep are never touched: eyes, clasps, hems. */
export function declutter(k, b, { max = 1, keep = new Set(), passes = 2 } = {}) {
  const N4 = [1, -1, b.w, -b.w];
  for (let p = 0; p < passes; p++) {
    const { id, px } = clusters(b); let any = false;
    for (let n = 0; n < px.length; n++) {
      if (px[n].length > max || px[n].some((i) => keep.has(b.part[i]))) continue;
      const cand = new Map(); for (const i of px[n]) for (const d of N4) if (b.ramp[i + d] && id[i + d] !== n && !keep.has(b.part[i + d])) cand.set(id[i + d], i + d);
      let best = null, bs = -1; for (const [c, i] of cand) { const s = px[c].length + (b.ramp[i] === b.ramp[px[n][0]] ? 1000 : 0); if (s > bs) { bs = s; best = i; } }
      if (best !== null && bs > px[n].length) { for (const i of px[n]) { b.ramp[i] = b.ramp[best]; b.step[i] = b.step[best]; b.n[i] = b.n[best]; } any = true; }
    }
    if (!any) break;
  }
  return b;
}
/** erase detached specks smaller than `min` px */
export function islands(b, min = 6) {
  const w = b.w, seen = new Uint8Array(b.ramp.length);
  for (let i = 0; i < seen.length; i++) {
    if (!b.ramp[i] || seen[i]) continue; const q = [i]; seen[i] = 1;
    for (let j = 0; j < q.length; j++) for (const d of [1, -1, w, -w, w + 1, w - 1, 1 - w, -1 - w]) { const n = q[j] + d; if (n >= 0 && n < seen.length && b.ramp[n] && !seen[n]) { seen[n] = 1; q.push(n); } }
    if (q.length < min) for (const j of q) b.ramp[j] = 0;
  }
  return b;
}
/** silhouette spurs of the listed parts (cloth corners, limb ends): erase opaque pixels with <= 1 opaque 4-neighbour */
export function trim(b, parts, passes = 1) {
  const w = b.w;
  for (let p = 0; p < passes; p++) {
    const kill = [];
    for (let i = w; i < b.ramp.length - w; i++) { if (!b.ramp[i] || !parts.has(b.part[i])) continue; let c = 0; for (const d of [1, -1, w, -w]) if (b.ramp[i + d]) c++; if (c <= 1) kill.push(i); }
    for (const i of kill) b.ramp[i] = 0;
  }
  return b;
}
