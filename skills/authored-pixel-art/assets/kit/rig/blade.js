// Tapered weapons, re-rasterised per angle (never rotated pixels). Stepped along the major axis so every slope has ordered runs.
import { put } from './kit.js';
/**
 * One straight piece from local pixel (x, y) at angle deg (screen, y down), from a to b px along it.
 * width(u) -> 0..4 px across at u (0 at a, 1 at b). tones(u) -> [lit, dark]: the facet facing up / left is lit.
 * Returns the last core pixel: a true tip socket.
 */
export function piece(k, buf, x, y, deg, a, b, width, tones, part = 0) {
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180), maj = Math.abs(c) >= Math.abs(s), m = maj ? c : s, sl = maj ? s / c : c / s, sg = Math.sign(m);
  const n0 = Math.round(a * Math.abs(m)), n1 = Math.round(b * Math.abs(m)), p0 = maj ? x : y, q0 = maj ? y : x; let last = [x, y];
  for (let n = n0; n <= n1; n++) {
    const K = n * sg, u = n1 === n0 ? 1 : (n - n0) / (n1 - n0), w = Math.round(width(u)); const core = Math.floor(q0 + K * sl + 0.5); last = maj ? [p0 + K, core] : [core, p0 + K];
    if (w <= 0) continue; const lo = core - (w >> 1) + (w === 2 ? 1 : 0), [lit, dark] = tones(u);
    for (let j = 0; j < w; j++) put(k, buf, w === 1 || j < (w + 1) >> 1 ? lit : dark, maj ? p0 + K : lo + j, maj ? lo + j : p0 + K, part);
  }
  return last;
}

// ---- stout blades on clean slopes. A slope is 1 px across per q px along (q = 0: straight), so every edge steps in equal runs, and the whole
// blade hangs on ONE line from the grip to the point: a width drop is taken from alternate edges, so the middle never bends. A drop on the leading
// edge (the side the line steps towards) waits for a step and rests there; a drop on the trailing edge falls in the middle of a run. Neither edge
// ever backtracks and no step is taller than 1 px (45 degrees: a resting run on one edge, its mirror image on the other).
const SLOPES = [0, 6, 4, 3, 2, 1], PHASE = { 0: 0, 6: 3, 4: 1, 3: 0, 2: 1, 1: 0 }; // phase: how much of a run is used up at the point, so the last 3 px still step
const ang = (q) => (q ? (Math.atan(1 / q) * 180) / Math.PI : 0);
const pick = (deg) => {
  const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), maj = Math.abs(c) >= Math.abs(s), a = (Math.atan2(Math.min(Math.abs(c), Math.abs(s)), Math.max(Math.abs(c), Math.abs(s))) * 180) / Math.PI;
  let q = 0; const far = (v) => Math.abs(ang(v) - a) + (v === 1 ? 6 : 0); for (const v of SLOPES) if (far(v) < far(q) - 1e-6) q = v; // the diagonal takes over at 38 degrees, so a low carry stays low
  const M = maj ? c : s, m = maj ? s : c; return { maj, sM: M < 0 ? -1 : 1, sm: m < 0 ? -1 : 1, q, cos: Math.cos((ang(q) * Math.PI) / 180) };
};
/** nearest drawable angle, in degrees */
export function snapDeg(deg) { const p = pick(deg), k = p.q ? 1 / p.q : 0, x = p.maj ? p.sM : p.sm * k, y = p.maj ? p.sm * k : p.sM; return (Math.round(((Math.atan2(y, x) * 180) / Math.PI) * 1e6) / 1e6 + 360) % 360; }
/** what is drawn at deg: { maj: along x?, sM, sm: signs along and across, q: run length } */
export const slopeOf = pick;
const back = (p, m) => (p.q ? Math.floor((m + PHASE[p.q]) / p.q) : 0); // steps between the point and m px before it
const core = (p, N, n) => back(p, N) - back(p, N - n);
// rows across for a width class 4 3 2 1, in step direction. Picked so the light row of the last 2 px lies on the core line and runs straight into the point.
// LEAD (dark edge towards the step): drops are leading, trailing, leading. TRAIL: the other way round. DIAG: 45 degrees.
const LEAD = [null, [0, 0], [0, 1], [-1, 1], [-1, 2]], TRAIL = [null, [0, 0], [-1, 0], [-1, 1], [-2, 1]], DIAG = [null, [0, 0], [-1, 1], [-1, 2], [-2, 2]];
export function bladeTip(x, y, deg, R) { const p = pick(deg), N = Math.round(R * p.cos), v = p.sm * core(p, N, N); return p.maj ? [x + p.sM * N, y + v] : [x + v, y + p.sM * N]; }
/** where the three drops fall, in px before the point along the major axis: first m that has width class 2, 3, 4 */
function drops(p, N, at) {
  const want = at.map((v) => Math.max(1, Math.round(v * p.cos))), lead = p.sm > 0; if (!p.q || p.q === 1) return want;
  const fit = (w, step) => { let b = w, bd = 99; for (let m = 1; m < N; m++) { const st = back(p, m) !== back(p, m - 1); if (st === step && Math.abs(m - w) < bd) { bd = Math.abs(m - w); b = m; } } return b; };
  return want.map((w, i) => fit(w, (i % 2 === 0) === lead));
}
/**
 * at = [a2, a3, a4]: px from the point where the width becomes 2, 3 and 4. tones(left) -> [light, dark, run?] by distance from the point; run = tone of the first row (up / left) where the blade is 3 px or more. The dark edge is one
 * unbroken line on the lower / right pixel row. sep = { left }: within `left` px of the point the blade has no dark edge
 * (contact cel: the smear's head is the same white and covers the steel). Returns { tip, ux, uy } (unit direction drawn).
 */
export function blade(k, buf, x, y, deg, a, R, at, tones, part = 0, sep = null) {
  const p = pick(deg), N = Math.round(R * p.cos), nA = Math.round(a * p.cos), pos = (n, v) => (p.maj ? [x + p.sM * n, y + p.sm * v] : [x + p.sm * v, y + p.sM * n]), t = (snapDeg(deg) * Math.PI) / 180, ux = Math.cos(t), uy = Math.sin(t);
  const D = drops(p, N, at), set = p.q === 1 ? DIAG : p.sm > 0 ? LEAD : TRAIL;
  for (let n = nA; n <= N; n++) {
    const m = N - n, w = m < D[0] ? 1 : m < D[1] ? 2 : m < D[2] ? 3 : 4, c = core(p, N, n), [r0, r1] = set[w], left = m / p.cos, [lit, dark, run] = tones(left), here = [];
    for (let v = c + r0; v <= c + r1; v++) here.push(pos(n, v));
    here.sort((A, B) => (p.maj ? A[1] - B[1] : A[0] - B[0])); // up / left first
    const hot = sep && left < sep.left, d = here.length - 1; // the steel under a smear is one white, the smear's head lies on it
    here.forEach(([X, Y], i) => put(k, buf, !hot && here.length > 1 && i === d ? dark : run && i === 0 && here.length > 2 ? run : lit, X, Y, part));
  }
  return { tip: bladeTip(x, y, deg, R), ux, uy };
}
/** w rows of one tone from a to b px along the same line (a handle: negative = behind the fist) */
export function shaft(k, buf, x, y, deg, a, b, w, g, part = 0) {
  const p = pick(deg); for (let n = Math.round(a * p.cos); n <= Math.round(b * p.cos); n++) for (let j = 0; j < w; j++) { const v = (p.q ? Math.round(n / p.q) : 0) + j - (w >> 1) + (w === 2 ? 1 : 0); if (p.maj) put(k, buf, g, x + p.sM * n, y + p.sm * v, part); else put(k, buf, g, x + p.sm * v, y + p.sM * n, part); }
  return buf;
}
