import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { rampAt } from '../../../engine/palette.js';
import { facingFrame, walkPose, FACINGS } from '../hero/figure.js';

// Crypt Shieldbearer: armored undead skeleton knight with crisp ivory skull, faint cyan
// eye glints, crested forged-iron helm & pauldrons, visible ribcage over dark tattered
// surcoat, towering iron-rimmed kite shield (blocks frontal light attacks!), and broadsword.
// Matched to refs/locked/enemies_sheet.png #2.

const W = 26, H = 34, OX = 13, OY = 30, GROUND_Y = 0.55;
const project = (fr, r, f, z) => {
  const gx = fr.R[0] * r + fr.F[0] * f, gy = fr.R[1] * r + fr.F[1] * f;
  return { x: OX + gx, y: OY + gy * GROUND_Y - z, depth: gy };
};

registerArt({
  id: 'enemy.skeleton',
  kind: 'actor',
  size: { w: W, h: H },
  anchor: { x: OX, y: OY },
  params: { facing: 0, frame: 0, moving: false, action: 'none' },
  variants: [
    ...Array.from({ length: FACINGS }, (_, f) => ({ facing: f, frame: 1, moving: true })),
    { facing: 0, frame: 0, moving: false, action: 'windup' },
    { facing: 0, frame: 0, moving: false, action: 'attack' },
    { facing: 0, frame: 0, moving: false, action: 'guard' },
  ],
  ref: 'refs/locked/enemies_sheet.png',
  refRect: [332, 286, 219, 380],
  notes: 'Armored skeleton vanguard with ivory skull, iron crested helm & pauldrons, ribcage over dark surcoat, tall iron-rimmed kite shield, and notched broadsword.',
  bake(p) {
    const b = new PixelBuf(W, H);
    const fr = facingFrame(p.facing);
    const w = walkPose(p.frame, p.moving);
    const act = p.action ?? 'none';
    const windup = act === 'windup', atk = act === 'attack', guard = act === 'guard';
    const swing = atk ? 2.5 : w.swing;
    const bob = guard ? -0.6 : atk ? -0.8 : w.bob;

    const solid = (z0, z1, a, bb, color, offF = 0, offR = 0) => {
      for (let z = z0; z <= z1; z += 0.5) {
        const ra = a(z), rb = bb(z);
        if (ra <= 0.1 || rb <= 0.1) continue;
        const c = project(fr, offR, offF, z + bob);
        for (let y = Math.floor(c.y - 4); y <= Math.ceil(c.y + 4); y++) {
          for (let x = Math.floor(c.x - ra - 2); x <= Math.ceil(c.x + ra + 2); x++) {
            const gx = x + 0.5 - OX, gy = (y + 0.5 - OY + z + bob) / GROUND_Y;
            const r = gx * fr.R[0] + gy * fr.R[1] - offR;
            const f = gx * fr.F[0] + gy * fr.F[1] - offF;
            if ((r / ra) ** 2 + (f / rb) ** 2 > 1) continue;
            const col = color(r, f, z);
            if (col == null) continue;
            let nr = r / (ra * ra), nf = f / (rb * rb);
            const nl = Math.hypot(nr, nf) || 1; nr /= nl; nf /= nl;
            const nx = fr.R[0] * nr + fr.F[0] * nf, ny = fr.R[1] * nr + fr.F[1] * nf;
            const k = z + 0.5 > z1 ? 0.3 : 0.85;
            b.put(x, y, { c: col, h: z + bob, n: [nx * k, ny * k] });
          }
        }
      }
    };

    // 1. Iron-greaved skeletal legs (strong white-bone knees + steel greaves contrast against dark stone!)
    for (const side of [-1, 1]) {
      const f = side * swing;
      const lift = w.lift(side);
      const foot = project(fr, side * 2.4, f, lift);
      const knee = project(fr, side * 2.2, f * 0.45, 5.2 + lift * 0.4 + bob);
      const hip = project(fr, side * 1.9, 0, 9.2 + bob);
      b.line(Math.round(knee.x), Math.round(knee.y), Math.round(hip.x), Math.round(hip.y), { c: rampAt('bone', 2), h: 6.5 });
      b.line(Math.round(knee.x) + 1, Math.round(knee.y), Math.round(hip.x) + 1, Math.round(hip.y), { c: rampAt('bone', 1), h: 6.0 });
      b.line(Math.round(foot.x), Math.round(foot.y), Math.round(knee.x), Math.round(knee.y), { c: rampAt('iron', 3), h: 4.0 });
      b.line(Math.round(foot.x) + 1, Math.round(foot.y), Math.round(knee.x) + 1, Math.round(knee.y), { c: rampAt('iron', 2), h: 3.5 });
      b.ellipse(foot.x + 0.3, foot.y, 1.9, 1.2, { c: rampAt('iron', 2), h: 1.6 + lift });
    }
    b.deriveNormals({ strength: 0.65 });

    // Tower shield on right-side of frame (hero-facing left: r = -4.6) & broadsword on r = +4.8
    const shieldPos = guard
      ? { r: -2.4, f: 4.2, z: 11.2 }
      : { r: -4.8, f: 2.2 + swing * 0.35, z: 10.6 };
    const swordPos = windup
      ? { r: 4.8, f: -1.4, z: 18.5 }
      : atk
      ? { r: 1.5, f: 5.5, z: 9.5 }
      : { r: 4.8, f: -swing * 0.5 + 1.0, z: 10.0 };

    const gear = [
      { kind: 'shield', ...shieldPos, depth: project(fr, shieldPos.r, shieldPos.f, 0).depth },
      { kind: 'sword', ...swordPos, depth: project(fr, swordPos.r, swordPos.f, 0).depth },
    ];

    const drawGear = (g) => {
      if (g.kind === 'shield') {
        const c = project(fr, g.r, g.f, g.z + bob);
        // Tall tapered iron-rimmed kite tower shield (6x11 bold iconic silhouette!)
        const sx = Math.round(c.x), sy = Math.round(c.y);
        b.poly([
          [sx - 3.2, sy - 5.2], [sx + 3.2, sy - 5.2],
          [sx + 3.0, sy + 1.5], [sx, sy + 6.0], [sx - 3.0, sy + 1.5],
        ], (x, y, u, v) => {
          const rim = u < 0.22 || u > 0.78 || v < 0.14 || v > 0.85;
          const boss = Math.abs(u - 0.5) < 0.16 && Math.abs(v - 0.4) < 0.14;
          const col = boss ? rampAt('bone', 2) : rim ? rampAt('iron', guard ? 4 : 3) : rampAt('stone', 1);
          return { c: col, h: 12.5 + (boss ? 1.0 : 0) };
        });
      } else {
        const sh = project(fr, 3.8, 0, 15.2 + bob);
        const h = project(fr, g.r, g.f, g.z + bob);
        b.line(Math.round(sh.x), Math.round(sh.y), Math.round(h.x), Math.round(h.y), { c: rampAt('bone', 2), h: 12 });
        b.ellipse(h.x, h.y, 1.4, 1.3, { c: rampAt('iron', 3), h: 11.5 });
        const tipR = windup ? g.r + 1.5 : atk ? -2.8 : g.r + 2.8;
        const tipF = windup ? g.f - 2.0 : atk ? 9.5 : g.f + 4.8;
        const tipZ = windup ? g.z + 7.0 : atk ? g.z - 2.0 : g.z - 3.0;
        const tip = project(fr, tipR, tipF, tipZ + bob);
        const bladeCol = windup ? rampAt('blood', 4) : rampAt('iron', 4);
        b.line(Math.round(h.x), Math.round(h.y), Math.round(tip.x), Math.round(tip.y), { c: bladeCol, h: 13, e: windup ? 0.7 : 0.08 });
        b.line(Math.round(h.x) + 1, Math.round(h.y), Math.round(tip.x) + 1, Math.round(tip.y), { c: rampAt('iron', 2), h: 12.2 });
        b.rect(Math.round(h.x - 1), Math.round(h.y - 1), 3, 2, { c: rampAt('iron', 3), h: 12.5 });
      }
    };

    gear.filter((g) => g.depth < 0).forEach(drawGear);

    // 2. Dark tattered surcoat & visible ivory ribcage (z = 7.5..16.5)
    solid(7.5, 16.5,
      (z) => 3.6 + (z > 13.5 ? 0.6 : 0),
      (z) => 2.5,
      (r, f, z) => {
        if (z < 10.0) return rampAt('stone', 1);               // tattered dark surcoat hem
        if (z >= 10.0 && z <= 11.0) return rampAt('earth', 2); // leather belt
        // Visible bleached ivory ribs on front torso!
        if (f > 1.0 && z > 11.5 && z < 15.6 && Math.abs(r) < 2.2) {
          const rib = Math.floor(z * 1.1) % 2 === 0;
          return rib ? rampAt('bone', 2) : rampAt('void', 0);
        }
        return rampAt('stone', z > 14 ? 2 : 1);
      },
    );

    // Heavy iron shoulder pauldrons (z = 14.5..17.5)
    for (const side of [-1, 1]) {
      const sp = project(fr, side * 4.0, 0, 15.8 + bob);
      b.ellipse(sp.x, sp.y, 2.3, 1.9, (x, y, u, v) => ({ c: rampAt('iron', v < 0.4 ? 4 : 2), h: 16.2 + bob }));
    }

    gear.filter((g) => g.depth >= 0).forEach(drawGear);

    // 3. Ivory skull + forged-iron crested knight helm (z = 16.8..24.5)
    solid(16.8, 23.2,
      (z) => 3.1 * Math.sqrt(Math.max(0, 1 - ((z - 19.8) / 3.5) ** 2)),
      (z) => 3.0 * Math.sqrt(Math.max(0, 1 - ((z - 19.8) / 3.5) ** 2)),
      (r, f, z) => {
        // Upper half & back covered by dark steel helmet; front face is gleaming ivory skull!
        const face = f > 0.7 && z < 20.6 && Math.abs(r) < 2.3;
        if (face) return rampAt('bone', z > 18.4 ? 3 : 2);
        if (z > 20.4) return rampAt('iron', z > 22.0 ? 4 : 3);
        return rampAt('iron', 2);
      },
    );
    // Iconic vertical iron helmet crest (reads from EVERY facing!)
    for (let z = 21.5; z <= 25.2; z += 0.6) {
      const cr = project(fr, 0, -0.5, z + bob);
      b.rect(Math.round(cr.x - 0.5), Math.round(cr.y), 2, 2, { c: rampAt('iron', z > 23.5 ? 4 : 3), h: z + bob });
    }

    // Hollow dark eye sockets + faint eerie arcane glints (front facings only!)
    if (fr.F[1] > -0.15) {
      const sp = fr.F[1] < 0.3 ? 0.65 : 1.15;
      for (const side of [-1, 1]) {
        const e = project(fr, side * sp, 2.7, 19.4 + bob);
        const ex = Math.floor(e.x), ey = Math.floor(e.y);
        if (b.inside(ex, ey)) {
          b.put(ex, ey, { c: rampAt('arcane', windup ? 5 : 4), h: 20.5, e: 0.9, n: [0, 0] });
        }
      }
      if (fr.F[1] > 0.2) {
        const jaw = project(fr, 0, 2.7, 17.6 + bob);
        b.rect(Math.round(jaw.x - 1), Math.round(jaw.y), 3, 1, { c: rampAt('void', 0), h: 18 });
      }
    }

    b.outline(rampAt('void', 0));
    b.shadow(OX, OY + 1.4, 7.6, 2.3, rampAt('stone', 0));
    return b;
  },
});
