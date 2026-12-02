import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { rampAt } from '../../../engine/palette.js';
import { facingFrame, FACINGS, WALK_FRAMES } from '../hero/figure.js';

// Lantern Wraith: eerie floating spectral assassin draped in tattered abyssal-teal &
// obsidian shrouds with a luminous glowing cyan skull-visage, spectral clawed hands,
// and undulating ethereal tendrils that whip cleanly across walk frames.
// Matched to refs/locked/enemies_sheet.png #5.

const W = 26, H = 34, OX = 13, OY = 30, GROUND_Y = 0.55;
const project = (fr, r, f, z) => {
  const gx = fr.R[0] * r + fr.F[0] * f, gy = fr.R[1] * r + fr.F[1] * f;
  return { x: OX + gx, y: OY + gy * GROUND_Y - z, depth: gy };
};

registerArt({
  id: 'enemy.wraith',
  kind: 'actor',
  size: { w: W, h: H },
  anchor: { x: OX, y: OY },
  params: { facing: 0, frame: 0, moving: false, action: 'none' },
  variants: [
    ...Array.from({ length: FACINGS }, (_, f) => ({ facing: f, frame: 1, moving: true })),
    { facing: 0, frame: 0, moving: false, action: 'windup' },
    { facing: 0, frame: 0, moving: false, action: 'attack' },
  ],
  ref: 'refs/locked/enemies_sheet.png',
  refRect: [1109, 275, 201, 393],
  notes: 'Floating spectral phantom in tattered abyssal-teal shrouds with glowing cyan skull-face, spectral clawed hands, and billowing ragged ethereal tendrils.',
  light: (p) => {
    const atk = p.action === 'windup' || p.action === 'attack';
    return { dx: 0, dy: -16, z: 24, radius: atk ? 98 : 66, color: 0x4ef5e2, intensity: atk ? 1.95 : 1.05, flicker: 0.18 };
  },
  bake(p) {
    const b = new PixelBuf(W, H);
    const fr = facingFrame(p.facing);
    const act = p.action ?? 'none';
    const windup = act === 'windup', atk = act === 'attack';
    const phase = p.moving ? (p.frame / WALK_FRAMES) * Math.PI * 2 : 0;
    const sway = p.moving ? Math.cos(phase) * 3.2 : 0;
    const sway2 = p.moving ? Math.sin(phase) * 2.6 : 0;
    const floatZ = 2.6 + Math.sin(phase) * 1.4 + (windup ? 1.5 : 0);

    const solid = (z0, z1, a, bb, color, offF = 0, offR = 0) => {
      for (let z = z0; z <= z1; z += 0.5) {
        const ra = a(z), rb = bb(z);
        if (ra <= 0.1 || rb <= 0.1) continue;
        const fO = typeof offF === 'function' ? offF(z) : offF;
        const rO = typeof offR === 'function' ? offR(z) : offR;
        const c = project(fr, rO, fO, z + floatZ);
        for (let y = Math.floor(c.y - 4); y <= Math.ceil(c.y + 4); y++) {
          for (let x = Math.floor(c.x - ra - 2); x <= Math.ceil(c.x + ra + 2); x++) {
            const gx = x + 0.5 - OX, gy = (y + 0.5 - OY + z + floatZ) / GROUND_Y;
            const r = gx * fr.R[0] + gy * fr.R[1] - rO;
            const f = gx * fr.F[0] + gy * fr.F[1] - fO;
            if ((r / ra) ** 2 + (f / rb) ** 2 > 1) continue;
            const col = color(r, f, z);
            if (col == null) continue;
            let nr = r / (ra * ra), nf = f / (rb * rb);
            const nl = Math.hypot(nr, nf) || 1; nr /= nl; nf /= nl;
            const nx = fr.R[0] * nr + fr.F[0] * nf, ny = fr.R[1] * nr + fr.F[1] * nf;
            const k = z + 0.5 > z1 ? 0.3 : 0.85;
            b.put(x, y, { c: col, h: z + floatZ, n: [nx * k, ny * k] });
          }
        }
      }
    };

    // 1. Undulating ragged spectral lower shroud tendrils (z = 0.5..9, bold sweeping motion across all 4 frames & 8 facings!)
    const tendrils = [
      { r0: -3.2, f0: 0.4, dr: sway * 0.9, df: -1.4 + sway2 * 0.9, len: 6.5 },
      { r0: 0.0,  f0: -0.6, dr: -sway * 1.1, df: -2.0 - sway * 0.8, len: 8.0 },
      { r0: 3.2,  f0: 0.4, dr: sway2 * 1.0, df: -1.4 - sway2 * 0.8, len: 6.5 },
    ];
    for (const td of tendrils) {
      const top = project(fr, td.r0, td.f0, 8.5 + floatZ);
      const mid = project(fr, td.r0 + td.dr * 0.55, td.f0 + td.df * 0.55, 4.5 + floatZ * 0.7);
      const tip = project(fr, td.r0 + td.dr, td.f0 + td.df, 1.4 + Math.max(0, sway2 * 0.4));
      b.poly([
        [top.x - 1.8, top.y], [top.x + 1.8, top.y],
        [mid.x + 1.3, mid.y], [tip.x, tip.y], [mid.x - 1.3, mid.y],
      ], (x, y, u, v) => ({
        c: rampAt('arcane', v > 0.72 ? 3 : v > 0.4 ? 1 : 0),
        h: Math.max(2.0, (1 - v) * 8.0 + 2.0),
        e: v > 0.78 ? 0.45 : 0,
      }));
    }

    // Spectral clawed arms reaching forward
    const claws = [-1, 1].map((side) => {
      const r = side * (windup ? 6.4 : atk ? 3.2 : 5.4);
      const f = windup ? -1.0 : atk ? 6.4 : 2.2 + side * sway * 0.35;
      const z = windup ? 15.5 : atk ? 13.0 : 11.5;
      return { side, r, f, z, depth: project(fr, r, f, 0).depth };
    });

    const drawClaw = (cl) => {
      const sh = project(fr, cl.side * 4.0, 0, 15.0 + floatZ);
      const hand = project(fr, cl.r, cl.f, cl.z + floatZ);
      // Draped tattered sleeve
      b.line(Math.round(sh.x), Math.round(sh.y), Math.round(hand.x), Math.round(hand.y), { c: rampAt('arcane', 1), h: 12 });
      b.line(Math.round(sh.x), Math.round(sh.y) + 1, Math.round(hand.x), Math.round(hand.y) + 1, { c: rampAt('stone', 1), h: 11.5 });
      b.line(Math.round(sh.x), Math.round(sh.y) + 2, Math.round(hand.x), Math.round(hand.y) + 2, { c: rampAt('arcane', 0), h: 11 });
      // Luminous spectral clawed hand!
      const hx = Math.round(hand.x), hy = Math.round(hand.y);
      b.ellipse(hx, hy, 1.7, 1.5, { c: rampAt('arcane', 4), h: 13, e: 0.62, n: [0, 0] });
      b.put(hx - 1, hy + 2, { c: rampAt('arcane', 5), h: 12.5, e: 0.72, n: [0, 0] });
      b.put(hx + 1, hy + 2, { c: rampAt('arcane', 5), h: 12.5, e: 0.72, n: [0, 0] });
    };

    claws.filter((c) => c.depth < 0).forEach(drawClaw);

    // 2. Draped ghostly tattered torso shroud (z = 7.0..17.5)
    solid(7.0, 17.5,
      (z) => 3.8 + (17.5 - z) * 0.14,
      (z) => 2.6 + (17.5 - z) * 0.08,
      (r, f, z) => {
        const fold = Math.sin(r * 1.45);
        if (z > 14.5) return rampAt('arcane', fold > 0.3 ? 2 : 1);
        return fold > 0.35 ? rampAt('arcane', 1) : rampAt('stone', 0);
      },
      (z) => (z < 10 ? -sway * 0.25 : 0),
    );

    claws.filter((c) => c.depth >= 0).forEach(drawClaw);

    // 3. Deep spectral hood & glowing cyan skull visage (z = 16.5..24.5)
    solid(16.5, 24.5,
      (z) => 3.8 * Math.sqrt(Math.max(0, 1 - ((z - 20.3) / 4.4) ** 2)),
      (z) => 3.6 * Math.sqrt(Math.max(0, 1 - ((z - 20.3) / 4.4) ** 2)),
      (r, f, z) => {
        if (f > 1.0 && z > 17.2 && z < 22.0 && Math.abs(r) < 2.2) return rampAt('void', 0);
        if (z > 22.5) return rampAt('arcane', 3);
        return rampAt('arcane', z < 18.5 ? 1 : 2);
      },
    );

    // Glowing ethereal cyan skull face inside the hood (front & 3/4 views ONLY!)
    if (fr.F[1] > -0.2) {
      const face = project(fr, 0, 2.5, 19.8 + floatZ);
      const fx = Math.round(face.x), fy = Math.round(face.y);
      b.ellipse(fx, fy, 2.0, 2.2, { c: rampAt('arcane', 4), h: 21, e: 0.65, n: [0, 0] });
      b.put(fx, fy - 1, { c: rampAt('arcane', 5), h: 21.5, e: 0.72, n: [0, 0] });
      // Hollow black skull eyes
      const sp = fr.F[1] < 0.3 ? 0.6 : 1.0;
      for (const side of [-1, 1]) {
        const e = project(fr, side * sp, 2.9, 20.1 + floatZ);
        b.put(Math.round(e.x), Math.round(e.y), { c: rampAt('void', 0), h: 22, n: [0, 0] });
      }
      if (fr.F[1] > 0.2) {
        b.put(fx, fy + 1, { c: rampAt('void', 0), h: 21.5, n: [0, 0] });
      }
    }

    b.outline(rampAt('void', 0));
    b.shadow(OX, OY + 1.4, 6.4, 1.9, rampAt('stone', 0));
    return b;
  },
});
