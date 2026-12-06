// Filled shapes in local pixel-corner space: hard polygons, smooth outlines with flagged corners, cloth panels, 1 px lines.
import { Buf } from '../buf.js';
import { tone } from './kit.js';

export function poly(k, b, g, pts, part = 0) { tone(k, b, g, part).poly(pts.map(([x, y]) => [x + k.OX, y + k.OY])); return b; }
/** smooth closed outline; points with a third value 1 stay hard corners */
export function outlinePts(pts) {
  const s = pts.findIndex((p) => p[2]); if (s < 0) return Buf.curve(pts, true, 6);
  const out = [], n = pts.length; let run = [];
  for (let q = 0; q <= n; q++) { const p = pts[(s + q) % n]; run.push(p); if (p[2] && run.length > 1) { out.push(...Buf.curve(run, false, 6)); run = [p]; } }
  return out;
}
export const shape = (k, b, g, pts, part = 0) => poly(k, b, g, outlinePts(pts), part);
/** pixel line through local pixels (not corners), w px wide (w grows to the right) */
export function stroke(k, b, g, pts, part = 0, w = 1) {
  tone(k, b, g, part);
  for (let q = 0; q < w; q++) for (let i = 1; i < pts.length; i++) b.line(pts[i - 1][0] + k.OX + q, pts[i - 1][1] + k.OY, pts[i][0] + k.OX + q, pts[i][1] + k.OY);
  return b;
}
/**
 * Cloth panel: { p: outline, g: tone, smooth: curve the outline, f: [[tone, outline], ...] folds clipped to the panel }.
 * Folds are whole planes that end at the hem, never lines hugging the edge.
 */
export function panel(k, b, c, part = 0) {
  const pt = c.part ?? part; (c.smooth ? shape : poly)(k, b, c.g || 'C', c.p, pt);
  if (c.f) { const seen = b.ramp.slice(); b.clip = (x, y, i) => seen[i] && b.part[i] === pt; for (const [g, p] of c.f) poly(k, b, g, p, pt); b.clip = null; }
  return b;
}
