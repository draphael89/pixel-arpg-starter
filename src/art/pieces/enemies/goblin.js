import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { rampAt } from '../../../engine/palette.js';
import { facingFrame, walkPose, FACINGS } from '../hero/figure.js';

// Cinder Goblin Raider: fast hunched flanker with vivid emerald skin, HUGE wide pointed
// ears readable from all 8 facings (including behind!), glowing amber eyes, bone fangs,
// ragged brown leather harness, jagged iron-tipped spear, and round wooden buckler.
// Matched to refs/locked/enemies_sheet.png #1.

const W = 24, H = 28, OX = 12, OY = 24, GROUND_Y = 0.55;
const project = (fr, r, f, z) => {
  const gx = fr.R[0] * r + fr.F[0] * f, gy = fr.R[1] * r + fr.F[1] * f;
  return { x: OX + gx, y: OY + gy * GROUND_Y - z, depth: gy };
};

registerArt({
  id: 'enemy.goblin',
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
  refRect: [85, 378, 211, 288],
  notes: 'Saturated emerald goblin raider with huge 3px-thick pointed wide ears in every facing, amber eyes and bone fangs on front views, leather harness, jagged spear, and wooden buckler.',
  bake(p) {
    const b = new PixelBuf(W, H);
    const fr = facingFrame(p.facing);
    const w = walkPose(p.frame, p.moving);
    const act = p.action ?? 'none';
    const windup = act === 'windup', atk = act === 'attack';
    const swing = atk ? 2.8 : windup ? -1.8 : w.swing * 1.1;
    const bob = windup ? -1.4 : atk ? 0.5 : w.bob;
    const hunchF = atk ? 2.4 : windup ? -0.6 : 1.0;

    const solid = (z0, z1, a, bb, color, offF = 0, offR = 0) => {
      for (let z = z0; z <= z1; z += 0.5) {
        const ra = a(z), rb = bb(z);
        if (ra <= 0.1 || rb <= 0.1) continue;
        const fO = typeof offF === 'function' ? offF(z) : offF;
        const rO = typeof offR === 'function' ? offR(z) : offR;
        const c = project(fr, rO, fO, z + bob);
        for (let y = Math.floor(c.y - 4); y <= Math.ceil(c.y + 4); y++) {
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
            const k = z + 0.5 > z1 ? 0.3 : 0.85;
            b.put(x, y, { c: col, h: z + bob, n: [nx * k, ny * k] });
          }
        }
      }
    };

    // 1. Wide crouched vivid-green goblin legs (2-3 px thick, strong stride separation!)
    for (const side of [-1, 1]) {
      const f = side * swing;
      const lift = w.lift(side);
      const foot = project(fr, side * 2.8, f, lift);
      const knee = project(fr, side * 3.2, f * 0.5 + 0.8, 3.6 + lift * 0.5 + bob);
      const hip = project(fr, side * 2.1, 0, 6.2 + bob);
      b.line(Math.round(foot.x), Math.round(foot.y), Math.round(knee.x), Math.round(knee.y), { c: rampAt('goblin', 2), h: 3.5 });
      b.line(Math.round(foot.x) + 1, Math.round(foot.y), Math.round(knee.x) + 1, Math.round(knee.y), { c: rampAt('goblin', 1), h: 3.0 });
      b.line(Math.round(knee.x), Math.round(knee.y), Math.round(hip.x), Math.round(hip.y), { c: rampAt('goblin', 2), h: 4.5 });
      b.line(Math.round(knee.x) + 1, Math.round(knee.y), Math.round(hip.x) + 1, Math.round(hip.y), { c: rampAt('goblin', 3), h: 4.8 });
      // Clawed goblin feet
      b.ellipse(foot.x + 0.3, foot.y, 1.8, 1.1, { c: rampAt('goblin', 3), h: 1.5 + lift });
    }
    b.deriveNormals({ strength: 0.6 });

    // Arms & gear: right hand (-1) holds jagged spear, left hand (+1) holds round wooden buckler
    const spearHand = windup
      ? { r: -4.8, f: -2.4, z: 9.2 }
      : atk
      ? { r: -3.2, f: 5.5, z: 8.6 }
      : { r: -4.5, f: swing * 0.5 + 1.0, z: 8.2 };
    const shieldHand = { r: 4.6, f: -swing * 0.5 + 1.6, z: 8.2 };

    const gear = [
      { kind: 'spear', ...spearHand, depth: project(fr, spearHand.r, spearHand.f, 0).depth },
      { kind: 'buckler', ...shieldHand, depth: project(fr, shieldHand.r, shieldHand.f, 0).depth },
    ];

    const drawGear = (g) => {
      if (g.kind === 'spear') {
        const sh = project(fr, -3.5, hunchF * 0.4, 10.6 + bob);
        const h = project(fr, g.r, g.f, g.z + bob);
        b.line(Math.round(sh.x), Math.round(sh.y), Math.round(h.x), Math.round(h.y), { c: rampAt('goblin', 2), h: 9.5 });
        b.line(Math.round(sh.x), Math.round(sh.y) + 1, Math.round(h.x), Math.round(h.y) + 1, { c: rampAt('goblin', 1), h: 9.0 });
        b.ellipse(h.x, h.y, 1.3, 1.2, { c: rampAt('goblin', 3), h: 9.5 });
        // Long wooden spear shaft + jagged forged-iron spearhead
        const butt = project(fr, g.r - 0.6, g.f - (atk ? 5.5 : 1.5), (atk ? g.z + 1 : 2.5) + bob);
        const tip = project(fr, g.r - 0.8, g.f + (atk ? 9.0 : windup ? 2.5 : 1.2), (atk ? g.z - 0.5 : 19.5) + bob);
        b.line(Math.round(butt.x), Math.round(butt.y), Math.round(tip.x), Math.round(tip.y), { c: rampAt('earth', 3), h: 10 });
        // Jagged spearhead (3 px cluster, glows crimson-ember during windup telegraph!)
        const tx = Math.round(tip.x), ty = Math.round(tip.y);
        const headCol = windup ? rampAt('ember', 5) : rampAt('iron', 4);
        const headE = windup ? 0.85 : 0.1;
        b.rect(tx - 1, ty - 1, 2, 3, { c: headCol, h: 12, e: headE });
        b.put(tx, ty - 2, { c: windup ? rampAt('ember', 6) : rampAt('iron', 4), h: 12.5, e: headE });
      } else {
        const sh = project(fr, 3.5, hunchF * 0.4, 10.6 + bob);
        const h = project(fr, g.r, g.f, g.z + bob);
        b.line(Math.round(sh.x), Math.round(sh.y), Math.round(h.x), Math.round(h.y), { c: rampAt('goblin', 2), h: 9.5 });
        // Round iron-rimmed wooden buckler
        b.ellipse(h.x, h.y + 0.5, 2.8, 3.1, (x, y, u, v) => {
          const rim = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2) > 0.72;
          return { c: rim ? rampAt('iron', 3) : rampAt('earth', 2), h: 10.5 };
        });
        b.put(Math.round(h.x), Math.round(h.y), { c: rampAt('iron', 4), h: 11.2 });
      }
    };

    gear.filter((g) => g.depth < 0).forEach(drawGear);

    // 2. Squat hunched torso with ragged brown leather loincloth & cross-strap (contrasts sharply with green skin!)
    solid(5.0, 12.0,
      (z) => 3.5 - Math.abs(z - 8.5) * 0.16,
      (z) => 2.6 - Math.abs(z - 8.5) * 0.1,
      (r, f, z) => {
        if (z < 7.2) return rampAt('earth', z < 6.0 ? 1 : 2); // ragged loincloth
        if (z < 8.0) return rampAt('earth', 1);               // belt
        // Leather cross-harness over green goblin torso
        if (Math.abs(r - (z - 9.8) * 0.8) < 0.75 || Math.abs(r + (z - 9.8) * 0.8) < 0.75) return rampAt('earth', 2);
        return rampAt('goblin', z > 10.5 ? 3 : 2);
      },
      hunchF * 0.5,
    );

    gear.filter((g) => g.depth >= 0).forEach(drawGear);

    // 3. HUGE WIDE POINTED GOBLIN EARS swept slightly back so they read boldly in ALL 8 facings (side profile too!)
    for (const side of [-1, 1]) {
      const root = project(fr, side * 2.6, hunchF - 0.5, 14.6 + bob);
      const midTop = project(fr, side * 5.6, hunchF - 2.0, 16.8 + bob);
      const tip = project(fr, side * 8.2, hunchF - 3.6, 17.6 + bob);
      const midBot = project(fr, side * 5.0, hunchF - 1.6, 13.3 + bob);
      b.poly([[root.x, root.y], [midTop.x, midTop.y], [tip.x, tip.y], [midBot.x, midBot.y]], (x, y, u, v) => ({
        c: rampAt('goblin', v < 0.35 ? 4 : v > 0.72 ? 1 : 3),
        h: 14.8 + bob,
      }));
    }

    // 4. Expressive bulbous goblin head (high-saturation emerald green, clearly distinct from brown harness)
    solid(11.6, 18.2,
      (z) => 3.6 * Math.sqrt(Math.max(0, 1 - ((z - 14.8) / 3.5) ** 2)),
      (z) => 3.4 * Math.sqrt(Math.max(0, 1 - ((z - 14.8) / 3.5) ** 2)),
      (r, f, z) => {
        if (z > 16.6) return rampAt('goblin', 4);
        if (z < 12.6) return rampAt('goblin', 1);
        return rampAt('goblin', f > 1.0 ? 3 : 2);
      },
      hunchF,
    );

    // Front-facing goblin face: glowing amber eyes, hooked nose ridge, jagged ivory fangs (front views ONLY!)
    if (fr.F[1] > -0.15) {
      const eyeSpread = fr.F[1] < 0.3 ? 0.8 : 1.45;
      for (const side of [-1, 1]) {
        const e = project(fr, side * eyeSpread, 2.8 + hunchF, 15.2 + bob);
        const ex = Math.floor(e.x), ey = Math.floor(e.y);
        if (b.inside(ex, ey)) {
          b.put(ex, ey, { c: rampAt('ember', windup ? 6 : 5), h: 16.5, e: 1.0, n: [0, 0] });
        }
      }
      // Snarling dark mouth with two bright ivory fangs
      if (fr.F[1] > 0.15) {
        const mL = project(fr, -1.1, 3.0 + hunchF, 13.0 + bob);
        const mR = project(fr, 1.1, 3.0 + hunchF, 13.0 + bob);
        b.line(Math.round(mL.x), Math.round(mL.y), Math.round(mR.x), Math.round(mR.y), { c: rampAt('void', 0), h: 14 });
        b.put(Math.round(mL.x), Math.round(mL.y), { c: rampAt('bone', 3), h: 14.5, n: [0, 0.8] });
        b.put(Math.round(mR.x), Math.round(mR.y), { c: rampAt('bone', 3), h: 14.5, n: [0, 0.8] });
      }
    }

    b.outline(rampAt('void', 0));
    b.shadow(OX, OY + 1.3, 6.8, 2.1, rampAt('stone', 0));
    return b;
  },
});
