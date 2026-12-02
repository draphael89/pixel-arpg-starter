import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { rampAt } from '../../../engine/palette.js';
import { facingFrame, walkPose, FACINGS } from '../hero/figure.js';

// Void Acolyte: tall occult necromancer in royal violet robes trimmed with gold runes,
// pale bone skull-mask, and a gnarled darkwood staff topped with a levitating glowing
// magenta-violet orb that casts real purple light across the room.
// Matched to refs/locked/enemies_sheet.png #3.

const W = 26, H = 36, OX = 13, OY = 32, GROUND_Y = 0.55;
const project = (fr, r, f, z) => {
  const gx = fr.R[0] * r + fr.F[0] * f, gy = fr.R[1] * r + fr.F[1] * f;
  return { x: OX + gx, y: OY + gy * GROUND_Y - z, depth: gy };
};

registerArt({
  id: 'enemy.acolyte',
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
  refRect: [581, 255, 219, 411],
  notes: 'Tall occult caster in royal violet robes with gold vertical rune stole, pale bone mask, and gnarled staff crowned by a glowing magenta-violet orb.',
  light: (p) => {
    const fr = facingFrame(p.facing);
    const cast = p.action === 'windup' || p.action === 'attack';
    const orb = project(fr, 6.2, cast ? 3.5 : 1.0, (cast ? 24.5 : 22.5));
    return { dx: orb.x - OX, dy: orb.y - OY, z: 28, radius: cast ? 96 : 62, color: 0xc864ff, intensity: cast ? 2.15 : 1.15, flicker: 0.14 };
  },
  bake(p) {
    const b = new PixelBuf(W, H);
    const fr = facingFrame(p.facing);
    const w = walkPose(p.frame, p.moving);
    const act = p.action ?? 'none';
    const windup = act === 'windup', atk = act === 'attack';
    const swing = w.swing * 1.15;
    const bob = windup ? 1.2 : w.bob;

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

    // 1. Striding boots & split lower robe hem so walk motion reads strongly in every facing
    for (const side of [-1, 1]) {
      const f = side * swing;
      const lift = w.lift(side);
      const foot = project(fr, side * 2.4, f, lift);
      const shin = project(fr, side * 2.0, f * 0.5, 4.5 + bob);
      b.line(Math.round(foot.x), Math.round(foot.y), Math.round(shin.x), Math.round(shin.y), { c: rampAt('violet', 0), h: 3.5 });
      b.line(Math.round(foot.x) + 1, Math.round(foot.y), Math.round(shin.x) + 1, Math.round(shin.y), { c: rampAt('violet', 1), h: 3.5 });
      b.ellipse(foot.x + 0.3, foot.y, 2.0, 1.3, { c: rampAt('earth', 1), h: 1.8 + lift });
      b.put(Math.round(foot.x), Math.round(foot.y - 1), { c: rampAt('gold', 1), h: 2.5 + lift });
    }
    b.deriveNormals({ strength: 0.6 });

    // Staff hand (+1 right side of viewer) & casting hand (-1)
    const staffH = windup
      ? { r: 6.0, f: 3.0, z: 16.0 }
      : atk
      ? { r: 5.5, f: 4.5, z: 15.0 }
      : { r: 6.0, f: -swing * 0.4 + 1.0, z: 12.5 };
    const castH = windup
      ? { r: -5.4, f: 3.5, z: 15.5 }
      : atk
      ? { r: -4.2, f: 5.2, z: 14.0 }
      : { r: -4.8, f: swing * 0.4 + 0.6, z: 11.5 };

    const hands = [
      { kind: 'staff', ...staffH, depth: project(fr, staffH.r, staffH.f, 0).depth },
      { kind: 'cast', ...castH, depth: project(fr, castH.r, castH.f, 0).depth },
    ];

    const drawHand = (h) => {
      const sh = project(fr, h.kind === 'staff' ? 3.8 : -3.8, 0, 16.5 + bob);
      const hp = project(fr, h.r, h.f, h.z + bob);
      // Wide draped violet sleeve + pale skeletal/gloved hand
      b.line(Math.round(sh.x), Math.round(sh.y), Math.round(hp.x), Math.round(hp.y), { c: rampAt('violet', 2), h: 13 });
      b.line(Math.round(sh.x), Math.round(sh.y) + 1, Math.round(hp.x), Math.round(hp.y) + 1, { c: rampAt('violet', 1), h: 12.5 });
      b.ellipse(hp.x, hp.y, 1.4, 1.3, { c: rampAt('bone', 2), h: 12.5 });
      if (h.kind === 'cast' && (windup || atk)) {
        // Channeling arcane spark in free hand!
        b.ellipse(hp.x, hp.y - 1, 2.2, 2.0, { c: rampAt('violet', 4), h: 14, e: 0.95, n: [0, 0] });
      }
      if (h.kind === 'staff') {
        const bot = project(fr, h.r, h.f, 1.0 + bob);
        const top = project(fr, h.r + 0.3, h.f + 0.4, (windup ? 25.0 : 22.8) + bob);
        b.line(Math.round(bot.x), Math.round(bot.y), Math.round(top.x), Math.round(top.y), { c: rampAt('earth', 2), h: 13 });
        // Crooked darkwood staff cradle around orb
        const ox = Math.round(top.x), oy = Math.round(top.y);
        b.put(ox - 2, oy, { c: rampAt('earth', 2), h: 22 });
        b.put(ox - 2, oy - 1, { c: rampAt('earth', 3), h: 23 });
        b.put(ox + 2, oy, { c: rampAt('earth', 2), h: 22 });
        // Levitating glowing magenta-violet eldritch orb!
        b.ellipse(ox, oy - 1.5, windup ? 2.6 : 2.1, windup ? 2.6 : 2.1, { c: rampAt('violet', 3), h: 24, e: 0.78, n: [0, 0] });
        b.ellipse(ox - 0.3, oy - 1.8, 1.3, 1.3, { c: rampAt('violet', 4), h: 25, e: 0.95, n: [0, 0] });
      }
    };

    hands.filter((h) => h.depth < 0).forEach(drawHand);

    // 2. Flowing royal violet occult robes with embroidered gold vertical stole (z = 4.5..18.5)
    solid(4.5, 18.5,
      (z) => 3.4 + (18.5 - z) * 0.14,
      (z) => 2.5 + (18.5 - z) * 0.08,
      (r, f, z) => {
        // Gold embroidered hem border
        if (z < 5.6) return rampAt('gold', 2);
        // Vertical central gold rune stole down front & back
        if (Math.abs(r) < 1.15 && (f > 1.2 || f < -1.2)) {
          return (Math.floor(z * 1.2) & 1) ? rampAt('gold', 2) : rampAt('gold', 1);
        }
        // Flowing robe folds
        const fold = Math.sin(r * 1.5);
        return rampAt('violet', fold > 0.35 ? 2 : fold < -0.45 ? 0 : 1);
      },
      (z) => (z < 8 ? -swing * 0.25 : 0),
    );

    // Gilded shoulder collar mantle with central violet gem clasp (z = 15.8..19.2)
    solid(15.8, 19.0,
      (z) => 4.8 - Math.max(0, z - 17.0) * 0.8,
      (z) => 3.2 - Math.max(0, z - 17.0) * 0.5,
      (r, f, z) => {
        if (z < 16.5) return rampAt('gold', 2);
        if (f > 1.4 && Math.abs(r) < 1.0 && z < 17.8) return rampAt('violet', 4);
        return rampAt('violet', 2);
      },
    );

    hands.filter((h) => h.depth >= 0).forEach(drawHand);

    // 3. Tall sinister violet hood + pale bone skull-mask (z = 18.5..26.5)
    solid(18.5, 26.5,
      (z) => 3.5 * Math.sqrt(Math.max(0, 1 - ((z - 22.3) / 4.4) ** 2)),
      (z) => 3.4 * Math.sqrt(Math.max(0, 1 - ((z - 22.3) / 4.4) ** 2)),
      (r, f, z) => {
        // Pale bone mask inside front hood opening!
        if (f > 1.0 && z > 19.5 && z < 24.4 && Math.abs(r) < 2.0) {
          return rampAt('bone', z > 22.0 ? 3 : 2);
        }
        if (z > 24.5) return rampAt('violet', 3);
        return rampAt('violet', z < 20 ? 1 : 2);
      },
    );

    // Dark eye slits + nose crevice on pale bone mask (front facings ONLY!)
    if (fr.F[1] > -0.15) {
      const sp = fr.F[1] < 0.3 ? 0.6 : 1.05;
      for (const side of [-1, 1]) {
        const e = project(fr, side * sp, 2.9, 22.4 + bob);
        const ex = Math.floor(e.x), ey = Math.floor(e.y);
        if (b.inside(ex, ey)) {
          b.put(ex, ey, { c: windup ? rampAt('violet', 4) : rampAt('void', 0), h: 23.2, e: windup ? 0.95 : 0, n: [0, 0] });
        }
      }
      if (fr.F[1] > 0.2) {
        const nose = project(fr, 0, 3.0, 20.8 + bob);
        b.put(Math.round(nose.x), Math.round(nose.y), { c: rampAt('void', 0), h: 21.5 });
      }
    }

    b.outline(rampAt('void', 0));
    b.shadow(OX, OY + 1.4, 7.8, 2.3, rampAt('stone', 0));
    return b;
  },
});
