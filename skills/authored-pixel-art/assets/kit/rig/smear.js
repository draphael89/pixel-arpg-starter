// Slash smear built from the weapon's own path: keys = [{grip:[x,y], tip:[x,y]}] for the cels it spans, oldest first.
// Angle and radius are interpolated about the moving grip, so the arc follows the blade and ends exactly at the last tip.
import { NRM } from './kit.js';
const TAU = Math.PI * 2;
/** dir +1 = clockwise on screen, -1 = counter-clockwise. Returns n+1 samples {gx, gy, a, r, u}. */
export function sweep(keys, dir, n = 96) {
  const K = keys.map((q) => ({ g: q.grip, a: Math.atan2(q.tip[1] - q.grip[1], q.tip[0] - q.grip[0]), r: Math.hypot(q.tip[0] - q.grip[0], q.tip[1] - q.grip[1]) }));
  for (let i = 1; i < K.length; i++) { let d = (K[i].a - K[i - 1].a) % TAU; if (d * dir < 0) d += TAU * dir; K[i].a = K[i - 1].a + d; }
  const tot = Math.abs(K[K.length - 1].a - K[0].a) || 1, out = [];
  for (let i = 0; i <= n; i++) {
    const a = K[0].a + dir * tot * (i / n); let s = 1; while (s < K.length - 1 && (K[s].a - a) * dir < 0) s++;
    const p = K[s - 1], q = K[s], d = q.a - p.a, t = d ? Math.max(0, Math.min(1, (a - p.a) / d)) : 1;
    out.push({ gx: p.g[0] + (q.g[0] - p.g[0]) * t, gy: p.g[1] + (q.g[1] - p.g[1]) * t, a, r: p.r + (q.r - p.r) * t, u: i / n });
  }
  return out;
}
/** stage 0 full two-tone, 1 hollow, 2 shards. w = peak thickness, teeth = inner saw cuts [start, length, depth], raked towards the blade */
export function smear(k, b, keys, dir, stage = 0, { w = 13, teeth = [[0.22, 0.12, 0.35], [0.42, 0.13, 0.5], [0.62, 0.1, 0.4], [0.78, 0.12, 0.55]], tones = [['steel', 7], ['glim', 6]], part = 20, em = 90 } = {}) {
  const S = sweep(keys, dir), W = (u) => (1 + (w - 1) * Math.pow(Math.min(1, u / 0.88), 1.4)) * (u > 0.88 ? 1 - ((u - 0.88) / 0.12) * 0.75 : 1);
  const bite = (u) => { for (const [u0, l, d] of teeth) if (u >= u0 && u < u0 + l) return 1 - d * (1 - (u - u0) / l); return 1; };
  const pt = (s, d) => [k.OX + s.gx + 0.5 + Math.cos(s.a) * (s.r - d), k.OY + s.gy + 0.5 + Math.sin(s.a) * (s.r - d)];
  const band = (u0, u1, d0, d1, t) => {
    const q = S.filter((s) => s.u >= u0 && s.u <= u1); if (q.length < 2) return; b.set(t[0], t[1], { n: NRM.u, part, z: -1, em });
    b.poly([...q.map((s) => pt(s, d0(s.u))), ...q.reverse().map((s) => pt(s, d1(s.u)))]);
  };
  const zero = () => -0.4, rimW = (f) => (u) => Math.max(0.9, W(u) * f), lens = (a, z, f) => (u) => Math.max(0.2, W(u) * f * Math.sin((Math.PI * (u - a)) / (z - a)));
  if (stage === 0) { band(0.03, 1, zero, (u) => W(u) * bite(u), tones[1]); band(0.03, 1, zero, rimW(0.46), tones[0]); } else if (stage === 1) {
    band(0.74, 0.97, (u) => W(u) * (0.5 + 0.25 * ((u - 0.74) / 0.23)), (u) => W(u) * 0.85, tones[1]);
    band(0.24, 0.42, zero, rimW(0.2), tones[0]); band(0.46, 0.57, zero, rimW(0.24), tones[0]); band(0.6, 1, zero, rimW(0.3), tones[0]);
  } else { band(0.46, 0.55, zero, lens(0.46, 0.55, 0.16), tones[1]); band(0.66, 0.78, zero, lens(0.66, 0.78, 0.26), tones[0]); band(0.84, 0.98, zero, lens(0.84, 0.98, 0.3), tones[0]); }
  const kill = []; // no nibs
  for (let y = 1; y < b.h - 1; y++) for (let x = 1; x < b.w - 1; x++) { if (!b.at(x, y) || b.part[y * b.w + x] !== part) continue; let c = 0; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (b.at(x + i, y + j)) c++; if (!c) kill.push([x, y]); }
  for (const [x, y] of kill) b.erase(x, y); return b;
}

// ---- crescents: every edge is one smooth function of the arc length behind the blade, so runs only grow or only shrink along a quadrant.
const arcFill = (k, b, C, dir, a1, span, R, rim, t, band, o) => {
  // pixels at angle a1 - dir * phi (phi 0 at the blade, span at the oldest end), from rim(phi) px inside the circle R, t(phi) px deep; band(phi, depth) -> tone or null
  const N = Math.ceil(R) + 2; for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) {
    const X = C[0] + i, Y = C[1] + j, dx = X - C[0], dy = Y - C[1], r = Math.hypot(dx, dy); if (r > R + 0.35) continue;
    let phi = ((a1 - Math.atan2(dy, dx)) * dir) % TAU; if (phi < -0.03) phi += TAU; if (phi > span) continue; phi = Math.max(0, phi);
    const d = R + 0.35 - r - rim(phi), w = t(phi); if (d < 0 || d > w) continue; const g = band(phi, d, w); if (!g) continue;
    b.set(g[0], g[1], { n: NRM.u, part: o.part, z: -1, em: o.em }).px(k.OX + X, k.OY + Y);
  }
};
/** tone clusters under 3 px (8 neighbours) go: the ends of streaks break up on the diagonals */
const crumbs = (b, part) => {
  const seen = new Uint8Array(b.w * b.h), W = b.w; for (let s = 0; s < seen.length; s++) {
    if (seen[s] || !b.ramp[s] || b.part[s] !== part) continue; const q = [s]; seen[s] = 1;
    for (let n = 0; n < q.length; n++) for (const d of [1, -1, W, -W, W + 1, W - 1, 1 - W, -1 - W]) { const i = q[n] + d; if (!seen[i] && b.ramp[i] === b.ramp[s] && b.step[i] === b.step[s] && b.part[i] === part) { seen[i] = 1; q.push(i); } }
    if (q.length < 3) for (const i of q) b.erase(i % W, (i / W) | 0);
  }
};
/**
 * crescent(kit, buf, keys, dir, stage): keys as in smear(), oldest first, the last one = the CONTACT cel (also for stages 1 and 2: the trail decays where it was
 * struck, it never follows the blade). The weapon's own pixels should be cut out of it (index.js does); on the contact cel blade() paints the steel in the smear's white.
 * 0 full: the head is a wedge along the blade. Its apex is the point; the outer edge runs back `drop` px inside the point's circle over `nose` px of arc, the inner edge
 * leaves the blade `head` px from the point, tangent to it, and bends into the crescent (w px, tapering to 1 px at the oldest end). Nothing lies outside the point's circle.
 * 1 hollow: the same arc eaten from its tail and its inner edge: a 2 px rim with two gaps. 2 three short flecks on the rim. Stages 1 and 2 are subsets of 0.
 * R = radius of the point's circle; default: the blade's own length + 2, so that after the drop the arc lies 5 px inside the blade's reach. A wider one (round the body, S)
 * keeps the line it asked for: small drop. reach = the longest the arc may be, in radians. aim = screen degrees of the radius through the point when the blow falls off the blade's
 * own line (default: the blade); keep = px of arc behind the point that stages 1 and 2 may use. Both default to nothing.
 */
export function crescent(k, b, keys, dir, stage = 0, { w = 5, R = 0, drop, reach = 2.5, aim, keep = 1e9, nose = 16, head = 8, fillet = 12, tones = [['steel', 7], ['glim', 6]], part = 20, em = 90 } = {}) {
  const A = keys[keys.length - 1], T = A.tip, o = { part, em }, ang = (q) => Math.atan2(q.tip[1] - q.grip[1], q.tip[0] - q.grip[0]); let C, span;
  const L = Math.hypot(T[0] - A.grip[0], T[1] - A.grip[1]), wide = R > L + 4; drop ??= wide ? 3 : 7; R = wide ? R + 1 : R || L + 2; const px = (n) => n / R;
  const P = keys[keys.length - 2], a = aim === undefined ? ang(A) : (aim * Math.PI) / 180; C = [T[0] - Math.cos(a) * R, T[1] - Math.sin(a) * R]; span = Math.min(reach, Math.max(1.6, ((a - ang(P)) * dir + TAU * 2) % TAU));
  C = C.map(Math.round); R = Math.hypot(T[0] - C[0], T[1] - C[1]); // whole-pixel centre, and the circle still goes through the point
  const a1 = Math.atan2(T[1] - C[1], T[0] - C[0]), [white, pale] = tones, lens = (p, a, z, m) => (p < a || p > z ? 0 : m * Math.sin((Math.PI * (p - a)) / (z - a)) ** 0.7);
  const rim = (p) => { const q = Math.min(1, p / px(nose)); return drop * (1 - (1 - q) ** 2); }; if (stage > 0) span = Math.min(span, px(keep)); const fill = (r, t, band) => arcFill(k, b, C, dir, a1, span, R, r, t, band, o);
  if (stage === 0) {
    const f0 = px(nose * 0.6), tail = (p) => { const q = Math.max(0, (p - f0) / (span - f0)); return 0.9 + (w - 0.9) * (1 - q ** 1.6); }; // 1 px at the oldest end
    const inner = (p) => { const q = Math.min(1, p / px(fillet)), z = rim(p) + tail(p); return z + Math.max(0, head - z) * (1 - Math.sqrt(1 - (1 - q) ** 2)); };
    fill(rim, (p) => inner(p) - rim(p), (p, e, t) => { const m = p - px(10), g = w * 0.55; if (m > 0 && t > 3 && e > g && e < g + 1.05) return null; return (m > 0 ? e > g : t > 3.2 && e > t - Math.min(2, t - 2.6) && p > px(4)) ? pale : white; });
    for (const [s, l, e0] of [[fillet + 4, 14, w + 1.4]]) // streaks on circles of their own, 2 px where they leave the blade, 1 px at the tail
      fill(rim, (p) => (p < px(s) || p > px(s + l) ? 0 : e0 + 2.4 - (1.4 * (p - px(s))) / px(l)), (p, e) => (e > e0 ? pale : null));
  } else if (stage === 1) {
    const edge = (a, z, m) => fill(rim, (p) => lens(p, px(a), px(z), m), () => white);
    fill(rim, (p) => lens(p, px(7), px(19), 3.6), (p, e) => (e > 1 && p > px(9) && p < px(17) ? pale : null));
    edge(0, 21, 2.3); edge(24, 32, 1.7); edge(34, 39, 1.2);
  } else for (const [a, z, t] of [[8, 13, white], [21, 26, pale], [32, 36, pale]]) fill(rim, (p) => (p >= px(a) && p <= px(z) ? 1.1 : 0), () => t);
  crumbs(b, part); return b;
}
