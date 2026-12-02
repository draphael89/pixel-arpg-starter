import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { rampAt } from '../../../engine/palette.js';
import { facingFrame, walkPose, FACINGS } from '../hero/figure.js';

// Ironbound Executioner: massive towering dark-iron armored juggernaut & floor mini-boss.
// Heavy plate pauldrons, curved horned executioner helm with burning ember visor slits,
// tattered crimson battle tabard, and a colossal molten-ember warhammer!
// Matched to refs/locked/enemies_sheet.png #4.

const W = 34, H = 44, OX = 17, OY = 40, GROUND_Y = 0.55;
const project = (fr, r, f, z) => {
  const gx = fr.R[0] * r + fr.F[0] * f, gy = fr.R[1] * r + fr.F[1] * f;
  return { x: OX + gx, y: OY + gy * GROUND_Y - z, depth: gy };
};

registerArt({
  id: 'enemy.brute',
  kind: 'actor',
  size: { w: W, h: H },
  anchor: { x: OX, y: OY },
  params: { facing: 0, frame: 0, moving: false, action: 'none' },
  variants: [
    ...Array.from({ length: FACINGS }, (_, f) => ({ facing: f, frame: 1, moving: true })),
    { facing: 0, frame: 0, moving: false, action: 'windup' },
    { facing: 0, frame: 0, moving: false, action: 'attack' },
    { facing: 0, frame: 0, moving: false, action: 'charge' },
  ],
  ref: 'refs/locked/enemies_sheet.png',
  refRect: [795, 206, 292, 460],
  notes: 'Massive dark-iron armored executioner with curved bull horns, burning ember visor, tattered crimson tabard, broad plate pauldrons, and a colossal glowing ember-forged warhammer.',
  light: (p) => {
    const hot = p.action === 'windup' || p.action === 'attack' || p.action === 'charge';
    return { dx: 0, dy: -14, z: 24, radius: hot ? 104 : 62, color: 0xff6a24, intensity: hot ? 2.2 : 0.95, flicker: 0.14 };
  },
  bake(p) {
    const b = new PixelBuf(W, H);
    const fr = facingFrame(p.facing);
    const w = walkPose(p.frame, p.moving);
    const act = p.action ?? 'none';
    const windup = act === 'windup', atk = act === 'attack', charge = act === 'charge';
    const swing = charge ? 3.5 : atk ? 2.8 : w.swing * 1.25;
    const bob = charge ? -1.8 : windup ? 1.5 : atk ? -1.2 : w.bob;
    const leanF = charge ? 3.2 : atk ? 2.0 : windup ? -1.0 : 0.4;

    const solid = (z0, z1, a, bb, color, offF = 0, offR = 0) => {
      for (let z = z0; z <= z1; z += 0.5) {
        const ra = a(z), rb = bb(z);
        if (ra <= 0.1 || rb <= 0.1) continue;
        const fO = typeof offF === 'function' ? offF(z) : offF;
        const rO = typeof offR === 'function' ? offR(z) : offR;
        const c = project(fr, rO, fO, z + bob);
        for (let y = Math.floor(c.y - 5); y <= Math.ceil(c.y + 5); y++) {
          for (let x = Math.floor(c.x - ra - 2); x <= Math.ceil(c.x + ra + 2); x++) {
            const gx = x + 0.5 - OX, gy = (y + 0.5 - OY + z + bob) / GROUND_Y;
            const r = gx * fr.R[0] + gy * fr.R[1] - rO;
            const f = gx * fr.F[0] + gy * fr.F[1] - fO;
            if ((r / ra) ** 2 + (f / rb) ** 2 > 1) continue;
            const col = color(r, f, z);
            if (col == null) continue;
            let nr = r / (ra * ra), nf = f / (rb * rb);
            const nl = Math.hypot(nr, nf) || 1; nr /= nl; nf /= nl;
            const nx = fr.R[0] * nr + fr.F[0] * nf, ny = fr.R[1] * nr + fr.F[1] * nf;
            const k = z + 0.5 > z1 ? 0.28 : 0.85;
            b.put(x, y, { c: col, h: z + bob, n: [nx * k, ny * k] });
          }
        }
      }
    };

    // 1. Massive armored steel legs & heavy iron boots (3-4 px thick, bold wide stance!)
    for (const side of [-1, 1]) {
      const f = side * swing;
      const lift = w.lift(side) * 1.1;
      const foot = project(fr, side * 3.8, f, lift);
      const knee = project(fr, side * 3.6, f * 0.45, 6.2 + lift * 0.4 + bob);
      const hip = project(fr, side * 3.0, 0, 11.2 + bob);
      for (const dx of [-1, 0, 1]) {
        b.line(Math.round(knee.x) + dx, Math.round(knee.y), Math.round(hip.x) + dx, Math.round(hip.y), { c: rampAt('iron', dx === -1 ? 3 : 1), h: 7.5 });
        b.line(Math.round(foot.x) + dx, Math.round(foot.y), Math.round(knee.x) + dx, Math.round(knee.y), { c: rampAt('iron', dx === -1 ? 3 : 2), h: 4.5 });
      }
      // Knee armor guard & heavy iron sabaton boot
      b.ellipse(knee.x, knee.y, 2.2, 1.6, { c: rampAt('iron', 3), h: 6.8 + lift * 0.4 });
      b.ellipse(foot.x, foot.y, 2.6, 1.5, { c: rampAt('iron', 2), h: 2.0 + lift });
    }
    b.deriveNormals({ strength: 0.7 });

    // Colossal Ember Warhammer (two-handed grip across body, lifts high overhead during windup, slams forward on attack!)
    const hammerHand = windup
      ? { r: -3.5, f: -1.5, z: 26.0 }
      : atk
      ? { r: -1.5, f: 6.5, z: 10.5 }
      : charge
      ? { r: -5.2, f: 3.8, z: 13.5 }
      : { r: -5.4, f: 2.2 + swing * 0.35, z: 13.0 };
    const hammerHeadPos = windup
      ? { r: -5.0, f: -3.2, z: 31.5 }
      : atk
      ? { r: 0.0, f: 11.0, z: 5.5 }
      : charge
      ? { r: -6.5, f: 7.5, z: 14.5 }
      : { r: -9.2, f: 3.4 + swing * 0.35, z: 13.5 };
    const hDepth = project(fr, hammerHeadPos.r, hammerHeadPos.f, 0).depth;

    const drawHammer = () => {
      const shL = project(fr, -5.8, leanF * 0.4, 20.0 + bob);
      const shR = project(fr, 5.8, leanF * 0.4, 20.0 + bob);
      const grip1 = project(fr, hammerHand.r, hammerHand.f, hammerHand.z + bob);
      const grip2 = project(fr, hammerHand.r + 7.5, hammerHand.f - 0.5, hammerHand.z - 1.5 + bob);
      // Heavy iron-armored arms gripping haft
      for (const dx of [-1, 0, 1]) {
        b.line(Math.round(shL.x) + dx, Math.round(shL.y), Math.round(grip1.x) + dx, Math.round(grip1.y), { c: rampAt('iron', dx < 0 ? 3 : 2), h: 15 });
        b.line(Math.round(shR.x) + dx, Math.round(shR.y), Math.round(grip2.x) + dx, Math.round(grip2.y), { c: rampAt('iron', dx < 0 ? 3 : 2), h: 15 });
      }
      const head = project(fr, hammerHeadPos.r, hammerHeadPos.f, hammerHeadPos.z + bob);
      const tail = project(fr, hammerHand.r + 10.0, hammerHand.f - 1.2, hammerHand.z - 2.2 + bob);
      // Thick timber-and-iron warhammer haft
      b.line(Math.round(tail.x), Math.round(tail.y), Math.round(head.x), Math.round(head.y), { c: rampAt('earth', 2), h: 16 });
      b.line(Math.round(tail.x), Math.round(tail.y) + 1, Math.round(head.x), Math.round(head.y) + 1, { c: rampAt('earth', 1), h: 15.5 });
      // Colossal molten-ember forged warhammer head (6x8 block with glowing furnace edges!)
      const hx = Math.round(head.x), hy = Math.round(head.y);
      const hotE = (windup || atk || charge) ? 0.95 : 0.65;
      b.rect(hx - 3, hy - 4, 6, 8, (x, y, u, v) => {
        const edge = u < 0.25 || u > 0.75 || v < 0.22 || v > 0.78;
        const crack = (x + y) % 3 === 0;
        if (edge) return { c: rampAt('ember', (windup || atk) ? 5 : 4), h: 18, e: hotE, n: [0, 0] };
        if (crack) return { c: rampAt('ember', 3), h: 17.5, e: hotE * 0.85, n: [0, 0] };
        return { c: rampAt('iron', 1), h: 17.2 };
      });
      b.put(hx - 2, hy - 3, { c: rampAt('ember', 6), h: 18.5, e: 1.0, n: [0, 0] });
    };

    if (hDepth < 0) drawHammer();

    // 2. Massive plated cuirass + tattered crimson battle tabard (z = 8.5..22.5)
    solid(8.5, 22.5,
      (z) => 5.6 + (z > 16 ? (z - 16) * 0.2 : 0),
      (z) => 4.7,
      (r, f, z) => {
        // Hanging tattered crimson tabard down center front & back!
        const inTabard = Math.abs(r) < (z < 12 ? 2.4 : 3.0) && (f > 1.2 || f < -1.4);
        if (inTabard) {
          if (z < 10.2 && Math.abs(r) < 0.7) return null; // tattered V-split hem
          if (z >= 13.8 && z <= 15.2) return rampAt('earth', 2); // thick war belt
          return rampAt('blood', z > 18 ? 2 : 1);
        }
        if (z < 11.2) return null; // lower tabard hangs below armored waist
        if (z >= 13.8 && z <= 15.2) return rampAt('earth', 2);
        return rampAt('iron', z > 19.5 ? 3 : 2);
      },
      leanF * 0.5,
    );

    // Massive layered iron shoulder pauldrons (z = 18.5..23.5)
    for (const side of [-1, 1]) {
      const sp = project(fr, side * 6.0, leanF * 0.5, 21.0 + bob);
      b.ellipse(sp.x, sp.y, 3.6, 2.8, (x, y, u, v) => ({
        c: rampAt('iron', v < 0.32 ? 4 : v > 0.75 ? 1 : 2),
        h: 22.5 + bob,
      }));
    }

    if (hDepth >= 0) drawHammer();

    // 3. Great horned iron executioner helm (z = 22.0..29.5)
    solid(22.0, 29.5,
      (z) => 3.8 * Math.sqrt(Math.max(0, 1 - ((z - 25.5) / 4.2) ** 2)),
      (z) => 3.6 * Math.sqrt(Math.max(0, 1 - ((z - 25.5) / 4.2) ** 2)),
      (r, f, z) => {
        if (z > 27.5) return rampAt('iron', 3);
        if (Math.abs(r) < 0.8 && f > 1.0) return rampAt('iron', 3); // nasal guard ridge
        return rampAt('iron', f > 0.5 ? 2 : 1);
      },
      leanF,
    );

    // Twin iconic curved bull horns rising from helm (readable from ALL 8 facings!)
    for (const side of [-1, 1]) {
      const h0 = project(fr, side * 3.2, leanF, 27.6 + bob);
      const h1 = project(fr, side * 6.0, leanF - 0.3, 29.4 + bob);
      const h2 = project(fr, side * 6.5, leanF - 0.4, 33.0 + bob);
      b.line(Math.round(h0.x), Math.round(h0.y), Math.round(h1.x), Math.round(h1.y), { c: rampAt('iron', 2), h: 28 });
      b.line(Math.round(h0.x), Math.round(h0.y) - 1, Math.round(h1.x), Math.round(h1.y) - 1, { c: rampAt('iron', 3), h: 28.5 });
      b.line(Math.round(h1.x), Math.round(h1.y), Math.round(h2.x), Math.round(h2.y), { c: rampAt('iron', 3), h: 30 });
      b.line(Math.round(h1.x) - side, Math.round(h1.y), Math.round(h2.x) - side, Math.round(h2.y), { c: rampAt('iron', 4), h: 30.5 });
    }

    // Burning molten-ember T-visor slits inside helm (front & 3/4 facings ONLY!)
    if (fr.F[1] > -0.15) {
      const sp = fr.F[1] < 0.3 ? 0.8 : 1.5;
      for (const side of [-1, 1]) {
        const e = project(fr, side * sp, 3.3 + leanF, 26.0 + bob);
        b.rect(Math.floor(e.x), Math.floor(e.y), 2, 1, { c: rampAt('ember', 5), h: 27, e: 1.0, n: [0, 0] });
      }
      if (fr.F[1] > 0.15) {
        const slit = project(fr, 0, 3.4 + leanF, 24.4 + bob);
        b.rect(Math.round(slit.x), Math.round(slit.y - 1), 1, 3, { c: rampAt('ember', 4), h: 26, e: 0.9, n: [0, 0] });
      }
    }

    b.outline(rampAt('void', 0));
    b.shadow(OX, OY + 1.6, 10.2, 3.0, rampAt('stone', 0));
    return b;
  },
});
