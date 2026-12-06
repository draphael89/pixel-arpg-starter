// Buf: the indexed pixel buffer every painter writes. No RGB, no alpha, no anti-aliasing. DOM-free.
// Channels per pixel: ramp (0 = empty), step 0..7, n (normal id), z (height above the ground, px), em (emissive 0..255), part (free tag).
import { R } from './palette.js';

// ---- normals: world axes x east, y south, z up ----
export const N_UP = 0, N_SOUTH = 1, N_BILL = 2; // floor, south face, upright billboard
export const NORMALS = [[0, 0, 1], [0, 1, 0], [0, 0.7071, 0.7071]];
const TILT = [0.35, 0.7, 0.95]; // horizontal length of the normal for tilt 0,1,2
for (let t = 0; t < 3; t++) for (let a = 0; a < 16; a++) {
  const th = (a / 16) * Math.PI * 2, h = TILT[t]; NORMALS.push([Math.cos(th) * h, Math.sin(th) * h, Math.sqrt(1 - h * h)]);
}
/** nearest normal id for a vector (x east, y south, z up) */
export function nid(x, y, z) {
  const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
  let b = 0, bd = -2; for (let i = 0; i < NORMALS.length; i++) { const n = NORMALS[i], d = n[0] * x + n[1] * y + n[2] * z; if (d > bd + 1e-6) { bd = d; b = i; } }
  return b;
}
/** normal id of the horizontally mirrored normal */
export const MIRROR_N = NORMALS.map(([x, y, z]) => nid(-x, y, z));

const rid = (r) => { const v = typeof r === 'string' ? R[r] : r; if (!v) throw new Error('unknown ramp ' + r); return v; };

export class Buf {
  constructor(w, h, ox = 0, oy = 0) {
    this.w = w; this.h = h; this.ox = ox; this.oy = oy; // (ox, oy) = anchor: ground point of the sprite, in buffer px
    const n = w * h;
    this.ramp = new Uint8Array(n); this.step = new Uint8Array(n); this.n = new Uint8Array(n); this.z = new Uint8Array(n);
    this.em = new Uint8Array(n); this.part = new Uint8Array(n);
    this.pen = { ramp: 1, step: 4, n: N_BILL, z: -1, em: 0, part: 0 }; // z -1 = derive from the row (oy - y)
    this.clip = null; // optional (x,y,i)=>bool
  }
  /** set the pen: pen('slate', 4, {n, z, em, part}) */
  set(r, step, o) { const p = this.pen; p.ramp = rid(r); p.step = step; if (o) Object.assign(p, o); return this; }
  px(x, y) {
    x |= 0; y |= 0; if (x < 0 || y < 0 || x >= this.w || y >= this.h) return this;
    const i = y * this.w + x, p = this.pen; if (this.clip && !this.clip(x, y, i)) return this;
    this.ramp[i] = p.ramp; this.step[i] = p.step < 0 ? 0 : p.step > 7 ? 7 : p.step; this.n[i] = p.n; this.em[i] = p.em; this.part[i] = p.part;
    this.z[i] = p.z >= 0 ? p.z : Math.max(0, Math.min(255, this.oy - y)); return this;
  }
  erase(x, y) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.ramp[(y | 0) * this.w + (x | 0)] = 0; return this; }
  at(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.ramp[y * this.w + x]; }
  stepAt(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.step[y * this.w + x]; }
  /** shift the step of an existing pixel */
  nudge(x, y, d) { if (this.at(x, y)) { const i = y * this.w + x; this.step[i] = Math.max(0, Math.min(7, this.step[i] + d)); } return this; }
  hline(x0, x1, y) { if (x1 < x0) [x0, x1] = [x1, x0]; for (let x = x0; x <= x1; x++) this.px(x, y); return this; }
  vline(x, y0, y1) { if (y1 < y0) [y0, y1] = [y1, y0]; for (let y = y0; y <= y1; y++) this.px(x, y); return this; }
  rect(x, y, w, h) { for (let j = 0; j < h; j++) this.hline(x, x + w - 1, y + j); return this; }
  /** Bresenham with L-corners removed by construction */
  line(x0, y0, x1, y1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx - dy;
    for (;;) { this.px(x0, y0); if (x0 === x1 && y0 === y1) break; const e2 = e * 2; if (e2 > -dy) { e -= dy; x0 += sx; } if (e2 < dx) { e += dx; y0 += sy; } }
    return this;
  }
  /** polyline through points, no doubled corners */
  path(pts) { for (let i = 1; i < pts.length; i++) this.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]); return this; }
  /** filled polygon, pixel-centre sampling, even-odd. Points are in pixel space; (0,0) is the corner of pixel 0,0. */
  poly(pts) {
    let y0 = Infinity, y1 = -Infinity; for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.h - 1, Math.ceil(y1)); y++) {
      const yc = y + 0.5, xs = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + ((yc - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.ceil(xs[i] - 0.5); x + 0.5 < xs[i + 1]; x++) this.px(x, y);
    }
    return this;
  }
  /** filled ellipse centred on (cx, cy) with radii rx, ry (pixel-centre sampling; use .5 centres for even widths) */
  ellipse(cx, cy, rx, ry) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry; if (u * u + v * v <= 1) this.px(x, y);
    }
    return this;
  }
  /** span of varying width along a polyline; widths = one per point (full width in px). Not a capsule: give uneven widths. */
  span(pts, widths) {
    const L = []; for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      L.push([-dy / l, dx / l]);
    }
    const A = pts.map((p, i) => [p[0] + (L[i][0] * widths[i]) / 2, p[1] + (L[i][1] * widths[i]) / 2]);
    const B = pts.map((p, i) => [p[0] - (L[i][0] * widths[i]) / 2, p[1] - (L[i][1] * widths[i]) / 2]).reverse();
    return this.poly(A.concat(B));
  }
  /** Catmull-Rom sampled polygon or open curve points: helper for organic outlines */
  static curve(pts, closed = false, seg = 6) {
    const o = [], n = pts.length, g = (i) => (closed ? pts[(i + n * 4) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < seg; k++) {
      const t = k / seg, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      o.push([f(0), f(1)]);
    }
    if (!closed) o.push(pts[n - 1]); return o;
  }
  /**
   * Stamp an authored pixel map. rows: array of equal-length strings. legend: glyph -> [ramp, step, opts?] or null (leave) or 'erase'.
   * (x, y) = top-left. opts.mirror flips horizontally; opts.shade adds to every step.
   */
  stamp(rows, legend, x, y, opts = {}) {
    const w = rows[0].length, save = { ...this.pen };
    rows.forEach((row, j) => {
      if (row.length !== w) throw new Error(`ragged map row ${j}: ${row}`);
      for (let i = 0; i < w; i++) {
        const c = row[opts.mirror ? w - 1 - i : i]; if (c === '.' || c === ' ') continue;
        const l = legend[c]; if (l === undefined) throw new Error(`unknown glyph "${c}"`); if (l === null) continue;
        if (l === 'erase') { this.erase(x + i, y + j); continue; }
        Object.assign(this.pen, save, l[2] || {}); this.set(l[0], l[1] + (opts.shade || 0));
        if (opts.mirror) this.pen.n = MIRROR_N[this.pen.n];
        this.px(x + i, y + j);
      }
    });
    this.pen = save; return this;
  }
  /** copy non-empty pixels of src so that src's anchor lands on (x, y). opts: mirror, shade, dz, under (only where empty), remap {fromRampId: toRampId} */
  blit(src, x, y, opts = {}) {
    for (let j = 0; j < src.h; j++) for (let i = 0; i < src.w; i++) {
      const s = j * src.w + i; if (!src.ramp[s]) continue;
      const tx = (opts.mirror ? x - (i - src.ox) : x + (i - src.ox)) | 0, ty = (y + (j - src.oy)) | 0;
      if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) continue; const d = ty * this.w + tx;
      if (opts.under && this.ramp[d]) continue; if (this.clip && !this.clip(tx, ty, d)) continue;
      this.ramp[d] = opts.remap?.[src.ramp[s]] ?? src.ramp[s]; this.step[d] = Math.max(0, Math.min(7, src.step[s] + (opts.shade || 0)));
      this.n[d] = opts.mirror ? MIRROR_N[src.n[s]] : src.n[s]; this.z[d] = Math.max(0, Math.min(255, src.z[s] + (opts.dz || 0))); this.em[d] = src.em[s]; this.part[d] = src.part[s];
    }
    return this;
  }
  mirror() { const o = new Buf(this.w, this.h, this.w - 1 - this.ox, this.oy); o.blit(this, o.ox, o.oy, { mirror: true }); return o; }
  clone() { const o = new Buf(this.w, this.h, this.ox, this.oy); for (const k of ['ramp', 'step', 'n', 'z', 'em', 'part']) o[k].set(this[k]); return o; }
  /** tight bounds of non-empty pixels, or null */
  bounds() {
    let x0 = this.w, y0 = this.h, x1 = -1, y1 = -1;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.ramp[y * this.w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
}

// ---- cleanup and finishing passes (each runs once, skips pixels whose part tag is in opts.keep) ----
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]], N8 = [...N4, [1, 1], [-1, 1], [1, -1], [-1, -1]];
/** single stray pixels become the majority colour around them */
export function fixOrphans(b, keep = new Set()) {
  const o = b.clone();
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const i = y * b.w + x; if (!b.ramp[i] || keep.has(b.part[i])) continue;
    let same = false; const cnt = new Map();
    for (const [dx, dy] of N8) { const X = x + dx, Y = y + dy, r = b.at(X, Y); if (!r) continue; const j = Y * b.w + X, k = r * 8 + b.step[j]; if (k === b.ramp[i] * 8 + b.step[i]) { same = true; break; } cnt.set(k, (cnt.get(k) || 0) + 1); }
    if (same || !cnt.size) continue; const [k, c] = [...cnt].sort((p, q) => q[1] - p[1])[0]; if (c >= 4) { o.ramp[i] = k >> 3; o.step[i] = k & 7; }
  }
  for (const k of ['ramp', 'step']) b[k].set(o[k]); return b;
}
/** silhouette spurs: opaque pixels with <=1 opaque 4-neighbour are erased; 1px notches with >=3 are filled (sealed sprites only) */
export function fixSilhouette(b, { spurs = true, notches = true, keep = new Set() } = {}) {
  const o = b.clone();
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const i = y * b.w + x; let c = 0, last = -1; for (const [dx, dy] of N4) if (b.at(x + dx, y + dy)) { c++; last = (y + dy) * b.w + x + dx; }
    if (b.ramp[i]) { if (spurs && c <= 1 && !keep.has(b.part[i])) o.ramp[i] = 0; }
    else if (notches && c >= 3 && !keep.has(b.part[last])) for (const k of ['ramp', 'step', 'n', 'z', 'em', 'part']) o[k][i] = b[k][last];
  }
  for (const k of ['ramp', 'step', 'n', 'z', 'em', 'part']) b[k].set(o[k]); return b;
}
/**
 * Selective outline: 1 px outside the silhouette in the neighbour material's dark step (default 1).
 * opts.sides: which neighbours count ('all' | 'below': skip the lit top-left edge). opts.step, opts.ramp override.
 */
export function outline(b, opts = {}) {
  const o = b.clone();
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const i = y * b.w + x; if (b.ramp[i]) continue;
    for (const [dx, dy] of N4) {
      const r = b.at(x + dx, y + dy); if (!r) continue; const j = (y + dy) * b.w + x + dx; if (opts.skip?.has(b.part[j])) continue;
      if (opts.sides === 'below' && (dy > 0 || dx > 0) && !(dy < 0 || dx < 0)) continue;
      o.ramp[i] = opts.ramp ? rid(opts.ramp) : r; o.step[i] = opts.step ?? 0; o.n[i] = b.n[j]; o.z[i] = b.z[j]; o.em[i] = 0; o.part[i] = 255; break;
    }
  }
  for (const k of ['ramp', 'step', 'n', 'z', 'em', 'part']) b[k].set(o[k]); return b;
}
/** where two parts meet with < 2 steps of contrast in the same ramp, darken the rear part's border by one (z-order by `rank[part]`) */
export function seam(b, rank) {
  const o = b.clone();
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const i = y * b.w + x; if (!b.ramp[i]) continue;
    for (const [dx, dy] of N4) {
      const X = x + dx, Y = y + dy; if (!b.at(X, Y)) continue; const j = Y * b.w + X; if (b.part[i] === b.part[j]) continue;
      if ((rank[b.part[i]] ?? 0) < (rank[b.part[j]] ?? 0) && b.ramp[i] === b.ramp[j] && Math.abs(b.step[i] - b.step[j]) < 2) { o.step[i] = Math.max(0, b.step[i] - 1); break; }
    }
  }
  b.step.set(o.step); return b;
}

// ---- lint: numbers to read beside the picture. They are pressure, not a pass mark: see references/seeing-and-judging.md ----
export function lint(b) {
  let n = 0, orphan8 = 0, spur = 0, notch = 0, edge = 0; const cols = new Map(), seen = new Uint8Array(b.w * b.h); const clusters = [];
  const key = (i) => b.ramp[i] * 8 + b.step[i];
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const i = y * b.w + x; let c4 = 0; for (const [dx, dy] of N4) if (b.at(x + dx, y + dy)) c4++;
    if (!b.ramp[i]) { if (c4 >= 3) notch++; continue; }
    n++; cols.set(key(i), (cols.get(key(i)) || 0) + 1); if (c4 < 4) { edge++; if (c4 <= 1) spur++; }
    if (!N8.some(([dx, dy]) => b.at(x + dx, y + dy) && key((y + dy) * b.w + x + dx) === key(i))) orphan8++;
    if (!seen[i]) { // 4-connected flood
      let size = 0; const st = [i]; seen[i] = 1;
      while (st.length) { const j = st.pop(); size++; const jx = j % b.w, jy = (j / b.w) | 0; for (const [dx, dy] of N4) if (b.at(jx + dx, jy + dy)) { const k = (jy + dy) * b.w + jx + dx; if (!seen[k] && key(k) === key(i)) { seen[k] = 1; st.push(k); } } }
      clusters.push(size);
    }
  }
  const big = Math.max(0, ...clusters);
  return { px: n, colours: cols.size, colours1pct: [...cols.values()].filter((v) => v >= n * 0.01).length, clusters: clusters.length, meanCluster: +(n / (clusters.length || 1)).toFixed(1),
    awm: +(clusters.reduce((s, c) => s + c * c, 0) / (n || 1)).toFixed(1), biggestPct: +((100 * big) / (n || 1)).toFixed(1), orphanPct: +((100 * orphan8) / (n || 1)).toFixed(2),
    spurPct: +((100 * spur) / (edge || 1)).toFixed(1), notchPct: +((100 * notch) / (edge || 1)).toFixed(1), bounds: b.bounds() };
}
