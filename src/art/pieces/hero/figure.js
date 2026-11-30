import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { rampAt } from '../../../engine/palette.js';

// The hero, drawn from one small 3D description instead of a sprite sheet.
// Body and head are stacks of elliptical slices; feet, hands and lantern are points in
// the figure's own frame (right, forward, up). Rotating that frame by the facing and
// projecting it (ground squashed by GROUND_Y, height straight up) gives every facing and
// every walk frame from the same code, with exact normals and height for the lighting.

export const FACINGS = 8;            // 0 = south (toward the viewer), then clockwise: 2 = east, 4 = north, 6 = west
export const WALK_FRAMES = 4;
const W = 20, H = 28, OX = 10, OY = 26, GROUND_Y = 0.55;

/** facing -> forward and right unit vectors in ground space (x east, y south) */
export function facingFrame(facing) {
  const a = ((facing % FACINGS) + FACINGS) % FACINGS * (Math.PI / 4);
  const F = [Math.sin(a), Math.cos(a)];
  const R = [-F[1], F[0]];
  return { F, R };
}

/** local (right, forward, up) -> screen pixel in the figure's buffer */
function project(frame, r, f, z) {
  const gx = frame.R[0] * r + frame.F[0] * f, gy = frame.R[1] * r + frame.F[1] * f;
  return { x: OX + gx, y: OY + gy * GROUND_Y - z, depth: gy };
}

/** where the lantern hangs, relative to the figure's anchor (feet) */
export function lanternOffset(facing, frame = 0, moving = false) {
  const fr = facingFrame(facing), swing = moving ? Math.sin((frame / WALK_FRAMES) * Math.PI * 2) * 1.6 : 0;
  const p = project(fr, 4.8, -swing * 0.6 + 0.6, 7);
  return { dx: p.x - OX, dy: p.y - OY };
}

registerArt({
  id: 'hero.figure',
  kind: 'actor',
  size: { w: W, h: H },
  anchor: { x: OX, y: OY },
  params: { facing: 0, frame: 0, moving: false },
  variants: Array.from({ length: FACINGS }, (_, f) => ({ facing: f, frame: 1, moving: true })),
  ref: 'refs/locked/hero_turnaround.png',
  refRect: [0, 0, 512, 128],
  notes: 'Placeholder until the hero turnaround is locked. Match: hood shape, cloak length and flare, how much of the face shows per facing, lantern hand.',
  light: (p) => { const o = lanternOffset(p.facing, p.frame, p.moving); return { dx: o.dx, dy: o.dy, z: 26, radius: 112, color: 0xffc070, intensity: 1.5, flicker: 0.07 }; },
  bake(p) {
    const b = new PixelBuf(W, H);
    const fr = facingFrame(p.facing);
    const phase = (p.frame / WALK_FRAMES) * Math.PI * 2;
    const swing = p.moving ? Math.sin(phase) * 2.4 : 0, bob = p.moving ? Math.abs(Math.sin(phase)) * 0.8 : 0;

    // slice-stack solid: radius along right (a) and forward (b) as functions of height
    const solid = (z0, z1, a, bb, color) => {
      for (let z = z0; z <= z1; z += 0.5) {
        const ra = a(z), rb = bb(z);
        if (ra <= 0 || rb <= 0) continue;
        const c = project(fr, 0, 0, z + bob);
        for (let y = Math.floor(c.y - 4); y <= Math.ceil(c.y + 4); y++) for (let x = Math.floor(c.x - ra - 1); x <= Math.ceil(c.x + ra + 1); x++) {
          const gx = x + 0.5 - OX, gy = (y + 0.5 - OY + z + bob) / GROUND_Y;
          const r = gx * fr.R[0] + gy * fr.R[1], f = gx * fr.F[0] + gy * fr.F[1];
          const q = (r / ra) ** 2 + (f / rb) ** 2;
          if (q > 1) continue;
          // outward normal of the ellipse, back in ground space -> screen (x, y); the top slice faces up
          const top = z + 0.5 > z1;
          let nr = r / (ra * ra), nf = f / (rb * rb);
          const nl = Math.hypot(nr, nf) || 1; nr /= nl; nf /= nl;
          const nx = fr.R[0] * nr + fr.F[0] * nf, ny = fr.R[1] * nr + fr.F[1] * nf;
          const k = top ? 0.25 : 0.85;
          b.put(x, y, { c: color(r, f, z, q), h: z + bob, n: [nx * k, ny * k] });
        }
      }
    };
    const dot = (r, f, z, rad, c, e = 0) => {
      const s = project(fr, r, f, z + bob);
      b.ellipse(s.x, s.y, rad, rad * 0.8, { c, h: z, e });
      return s;
    };

    // feet and legs first: the cloak's hem covers their tops
    for (const side of [-1, 1]) {
      const f = side * swing;
      const foot = project(fr, side * 1.8, f, 0), hip = project(fr, side * 1.5, f * 0.3, 6 + bob);
      b.line(foot.x, foot.y, hip.x, hip.y, { c: rampAt('stone', 1), h: 3 });
      b.line(foot.x + 1, foot.y, hip.x + 1, hip.y, { c: rampAt('stone', 1), h: 3 });
      b.ellipse(foot.x + 0.5, foot.y, 1.6, 1.1, { c: rampAt('earth', 1), h: 1 });
    }
    b.deriveNormals({ strength: 0.6 });

    // hands (and the lantern in the right hand), sorted against the body by depth
    const hands = [-1, 1].map((side) => ({ side, f: -side * swing * 0.6 + 0.6, depth: project(fr, side * 4.8, 0, 0).depth }));
    const drawHand = (h) => {
      dot(h.side * 4.8, h.f, 8, 1.2, rampAt('earth', 3));
      if (h.side === 1) {
        const s = project(fr, 4.8, h.f, 7 + bob);
        b.rect(Math.round(s.x - 1), Math.round(s.y), 3, 3, { c: rampAt('ember', 5), h: 6, e: 1, n: [0, 0] });
        b.put(Math.round(s.x), Math.round(s.y) + 1, { c: rampAt('ember', 6), h: 6, e: 1, n: [0, 0] });
      }
    };
    hands.filter((h) => h.depth < 0).forEach(drawHand);

    // cloak: flares toward the hem, a bone-coloured trim on the last half pixel row
    solid(3, 15, (z) => 3.6 + (15 - z) * 0.17, (z) => 2.4 + (15 - z) * 0.1,
      (r, f, z) => (z < 3.6 ? rampAt('bone', 0) : rampAt('arcane', z < 6 ? 0 : 1)));
    hands.filter((h) => h.depth >= 0).forEach(drawHand);

    // hooded head: an ellipsoid; the hood's opening is dark, with two ember glints for eyes
    solid(14.5, 21.5, (z) => 3.3 * Math.sqrt(Math.max(0, 1 - ((z - 18) / 3.6) ** 2)), (z) => 3.1 * Math.sqrt(Math.max(0, 1 - ((z - 18) / 3.6) ** 2)),
      (r, f, z, q) => (f > 1.3 && z > 15.5 && z < 19.5 && Math.abs(r) < 2.2 ? rampAt('void', 0) : rampAt('arcane', z > 20 ? 2 : 1)));
    if (fr.F[1] > -0.2) {
      for (const side of [-1, 1]) {
        const e = project(fr, side * 0.9, 2.6, 17.6 + bob);
        if (b.covered(Math.round(e.x), Math.round(e.y))) b.put(Math.round(e.x), Math.round(e.y), { c: rampAt('ember', 5), h: 18, e: 1, n: [0, 0] });
      }
    }
    b.outline(rampAt('void', 0));
    return b;
  },
});
