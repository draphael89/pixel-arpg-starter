// Chains: braids, tails, ribbons. A tapering strand along authored control points (Catmull-Rom), with creases, a tie and a leaf-shaped tuft.
import { Buf } from '../buf.js';
import { put } from './kit.js';
/** [x, y, tx, ty, arc length] every ds px along the curve */
export function arcSamples(pts, ds = 0.5) {
  const c = Buf.curve(pts, false, 14), out = []; let acc = 0, next = 0;
  for (let i = 0; i + 1 < c.length; i++) {
    const dx = c[i + 1][0] - c[i][0], dy = c[i + 1][1] - c[i][1], l = Math.hypot(dx, dy); if (!l) continue;
    while (next <= acc + l) { const t = (next - acc) / l; out.push([c[i][0] + dx * t, c[i][1] + dy * t, dx / l, dy / l, next]); next += ds; } acc += l;
  }
  return out;
}
/**
 * opts: part, tiePart, w0/w1 half widths root/tie, pitch px between creases, tuft px, tones {main, dark, tie}, tieLen, tuftW.
 * One dark crease per pitch, leaning to alternate sides, so the plait reads as beads without speckle.
 */
export function chain(k, b, pts, { part = 2, tiePart = part, w0 = 1.8, w1 = 1.5, pitch = 5, tuft = 6, tieLen = 1.6, tuftW = 2.3, tones = {} } = {}) {
  const { main = 'h', dark = 'k', tie: tieTone = 'g' } = tones, S = arcSamples(pts, 0.5), len = S[S.length - 1][4], tie = len - tuft - tieLen;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const s of S) { x0 = Math.min(x0, s[0]); x1 = Math.max(x1, s[0]); y0 = Math.min(y0, s[1]); y1 = Math.max(y1, s[1]); }
  for (let y = Math.floor(y0 - 4); y <= y1 + 4; y++) for (let x = Math.floor(x0 - 4); x <= x1 + 4; x++) {
    let d2 = 1e9, s = null; for (const q of S) { const e = (q[0] - x - 0.5) ** 2 + (q[1] - y - 0.5) ** 2; if (e < d2) { d2 = e; s = q; } }
    if (d2 > 12) continue;
    const d = Math.sqrt(d2), u = s[4], off = (x + 0.5 - s[0]) * -s[3] + (y + 0.5 - s[1]) * s[2], light = (x + 0.5 - s[0]) * 0.62 + (y + 0.5 - s[1]) * 0.78; let w, g, pt = part;
    if (u < tie) {
      const ph = u / pitch, f = ph - Math.floor(ph); w = w0 + (w1 - w0) * (u / tie); if (f > 0.78) w -= 0.35;
      g = (f > 0.76 && (Math.floor(ph) % 2 ? off < 0.9 : off > -0.9)) || light > w * 0.62 ? dark : main;
    } else if (u < tie + tieLen) { w = 1.3; g = tieTone; pt = tiePart; } else {
      const t = (u - tie - tieLen) / tuft; w = t < 0.35 ? 1.4 + (t / 0.35) * (tuftW - 1.4) : tuftW * (1 - (t - 0.35) / 0.65) + 0.45; g = light > 0.9 ? dark : main;
    }
    if (u >= len && d > 0.8) continue; if (d <= w) put(k, b, g, x, y, pt);
  }
  return b;
}
