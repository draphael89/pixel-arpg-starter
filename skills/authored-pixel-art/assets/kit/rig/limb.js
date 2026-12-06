// Limb on a joint path with a non-symmetric profile. wl/wr: half widths left/right of travel, one per joint.
// A pixel takes `shade` when it lies on the side away from the upper-left key by more than thr px.
import { put } from './kit.js';
export function limb(k, b, pts, wl, wr, lit, shade, part = 0, thr = 0.8) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  for (let y = Math.floor(y0 - 4); y <= y1 + 4; y++) for (let x = Math.floor(x0 - 4); x <= x1 + 4; x++) {
    const px = x + 0.5, py = y + 0.5; let best = 1e9, off = null;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = ((px - ax) * dx + (py - ay) * dy) / l2, ct = Math.max(0, Math.min(1, t));
      if ((i === 0 && t < -0.12) || (i === pts.length - 2 && t > 1.08)) continue;
      const ox = px - ax - dx * ct, oy = py - ay - dy * ct, d = Math.hypot(ox, oy), w = dx * oy - dy * ox > 0 ? wr[i] + (wr[i + 1] - wr[i]) * ct : wl[i] + (wl[i + 1] - wl[i]) * ct;
      if (d <= w && d < best) { best = d; off = [ox, oy]; }
    }
    if (off) put(k, b, shade && off[0] * 0.62 + off[1] * 0.78 > thr ? shade : lit, x, y, part);
  }
  return b;
}
