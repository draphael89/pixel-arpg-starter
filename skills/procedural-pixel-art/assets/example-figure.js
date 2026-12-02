// Copied from pixel-arpg-starter/src/art/pieces/hero/figure.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf } from './pixelbuf.js';
import { rampAt } from './palette.js';

// The hooded spellblade hero, painted from a sculpted 3D slice-stack + articulated limbs,
// layered shoulder mantle, leather cross-belt, filigree cloak hem, runic shortsword, and
// ornate brass lantern. Supports all 8 facings, 4-frame stride, and combat poses.
// Matched to refs/locked/hero_turnaround.png.

export const FACINGS = 8; // 0 = south (viewer), counter-clockwise: 2 = east, 4 = north, 6 = west
export const WALK_FRAMES = 4;
const W = 24, H = 32, OX = 12, OY = 28, GROUND_Y = 0.55;

const TURNAROUND_RECTS = [
  [28, 220, 254, 339],   // 0: front
  [343, 220, 214, 345],  // 1: front 3/4
  [602, 220, 224, 339],  // 2: side
  [842, 223, 233, 342],  // 3: back 3/4
  [1092, 220, 250, 342], // 4: back
];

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

/**
 * Walk cycle: frame 0 right foot forward, 1 left foot lifted swinging through,
 * 2 left foot forward, 3 right foot lifted.
 */
export function walkPose(frame, moving) {
  if (!moving) return { swing: 0, bob: 0, lift: () => 0 };
  const phase = (frame / WALK_FRAMES) * Math.PI * 2, s = Math.sin(phase);
  return { swing: Math.cos(phase) * 2.9, bob: Math.abs(s) * 0.9, lift: (side) => Math.max(0, -side * s) * 2.0 };
}

/** where the brass lantern hangs relative to anchor (hero's left hand, side = +1 in facingFrame) */
export function lanternOffset(facing, frame = 0, moving = false) {
  const fr = facingFrame(facing), w = walkPose(frame, moving);
  const p = project(fr, 4.8, -w.swing * 0.55 + 2.8, 9.2 + w.bob);
  return { dx: p.x - OX, dy: p.y - OY };
}

registerArt({
  id: 'hero.figure',
  kind: 'actor',
  size: { w: W, h: H },
  anchor: { x: OX, y: OY },
  params: { facing: 0, frame: 0, moving: false, action: 'none' },
  variants: [
    ...Array.from({ length: FACINGS }, (_, f) => ({ facing: f, frame: 1, moving: true })),
    { facing: 0, frame: 0, moving: false, action: 'slash1' },
    { facing: 2, frame: 0, moving: false, action: 'slash3' },
    { facing: 1, frame: 0, moving: false, action: 'dash' },
  ],
  ref: 'refs/locked/hero_turnaround.png',
  refRect: (p) => TURNAROUND_RECTS[p.facing <= 4 ? p.facing : 8 - p.facing],
  notes: 'Hooded teal spellblade wanderer with structured shoulder mantle, dark leather cross-belt, gold-and-bone filigree hem, forged runic shortsword, and ornate glowing brass lantern.',
  light: (p) => { const o = lanternOffset(p.facing, p.frame, p.moving); return { dx: o.dx, dy: o.dy, z: 26, radius: 108, color: 0xffd28c, intensity: 2.35, flicker: 0.08 }; },
  bake(p) {
    const b = new PixelBuf(W, H);
    const fr = facingFrame(p.facing);
    const walk = walkPose(p.frame, p.moving);
    const act = p.action ?? 'none';
    const isSlash = act === 'slash1' || act === 'slash2' || act === 'slash3';
    const isDash = act === 'dash';
    const isHurt = act === 'hurt';
    const swing = isDash ? 2.8 : walk.swing;
    const bob = isDash ? -1.4 : isHurt ? 0.6 : walk.bob;
    const leanF = isDash ? 2.4 : isSlash ? 1.4 : isHurt ? -1.4 : 0;

    // Slice-stack 3D solid with analytic outward ellipse normals
    const solid = (z0, z1, a, bb, color, offsetF = 0, offsetR = 0) => {
      for (let z = z0; z <= z1; z += 0.5) {
        const ra = a(z), rb = bb(z);
        if (ra <= 0.1 || rb <= 0.1) continue;
        const fOff = typeof offsetF === 'function' ? offsetF(z) : offsetF;
        const rOff = typeof offsetR === 'function' ? offsetR(z) : offsetR;
        const c = project(fr, rOff, fOff, z + bob);
        for (let y = Math.floor(c.y - 4); y <= Math.ceil(c.y + 4); y++) {
          for (let x = Math.floor(c.x - ra - 2); x <= Math.ceil(c.x + ra + 2); x++) {
            const gx = x + 0.5 - OX, gy = (y + 0.5 - OY + z + bob) / GROUND_Y;
            const r = gx * fr.R[0] + gy * fr.R[1] - rOff;
            const f = gx * fr.F[0] + gy * fr.F[1] - fOff;
            const q = (r / ra) ** 2 + (f / rb) ** 2;
            if (q > 1) continue;
            const col = color(r, f, z, q);
            if (col == null) continue;
            const top = z + 0.5 > z1;
            let nr = r / (ra * ra), nf = f / (rb * rb);
            const nl = Math.hypot(nr, nf) || 1; nr /= nl; nf /= nl;
            const nx = fr.R[0] * nr + fr.F[0] * nf, ny = fr.R[1] * nr + fr.F[1] * nf;
            const k = top ? 0.28 : 0.85;
            b.put(x, y, { c: col, h: z + bob, n: [nx * k, ny * k] });
          }
        }
      }
    };

    const seg = (p0, p1, thick, spec) => {
      b.line(Math.round(p0.x), Math.round(p0.y), Math.round(p1.x), Math.round(p1.y), spec);
      if (thick >= 2) b.line(Math.round(p0.x) + 1, Math.round(p0.y), Math.round(p1.x) + 1, Math.round(p1.y), spec);
    };

    // 1. Articulated dark leather boots and legs (high contrast vs dark stone floor, bold walk stride!)
    for (const side of [-1, 1]) {
      const f = side * swing;
      const lift = isDash ? (side === 1 ? 1.8 : 0.2) : walk.lift(side);
      const foot = project(fr, side * 2.2, f + (isDash ? -1.0 : 0), lift);
      const knee = project(fr, side * 2.0, f * 0.5, 4.2 + lift * 0.4 + bob);
      const hip = project(fr, side * 1.7, 0, 7.5 + bob);
      seg(knee, hip, 2, { c: rampAt('stone', 1), h: 4.5 });
      seg(foot, knee, 2, { c: rampAt('earth', 1), h: 3.0 });
      // Buckled leather boot + subtle gold cuff
      b.ellipse(foot.x + 0.3, foot.y, 1.9, 1.3, { c: rampAt('earth', 2), h: 1.8 + lift });
      b.put(Math.round(foot.x), Math.round(foot.y - 1.5), { c: rampAt('gold', 1), h: 2.8 + lift });
    }
    b.deriveNormals({ strength: 0.6 });

    // Arms + weapons: side -1 = sword hand (hero's right), side +1 = lantern hand (hero's left)
    const swordPos = isSlash
      ? (act === 'slash2' ? { r: 2.2, f: 4.8, z: 10.5 } : act === 'slash3' ? { r: 3.6, f: 5.2, z: 9.5 } : { r: -4.2, f: 4.6, z: 10.5 })
      : isDash
      ? { r: -5.2, f: -2.2, z: 9.5 }
      : { r: -4.6, f: swing * 0.55 + 1.8, z: 9.2 };
    const lanternPos = isSlash
      ? { r: 5.0, f: -1.4, z: 9.5 }
      : isDash
      ? { r: 5.2, f: -1.2, z: 9.0 }
      : { r: 4.8, f: -swing * 0.55 + 2.8, z: 10.2 };

    const items = [
      { kind: 'sword', ...swordPos, depth: project(fr, swordPos.r, swordPos.f, 0).depth },
      { kind: 'lantern', ...lanternPos, depth: project(fr, lanternPos.r, lanternPos.f, 0).depth },
    ];

    const drawSword = (it) => {
      const sh = project(fr, -3.6, leanF * 0.3, 13.5 + bob);
      const hand = project(fr, it.r, it.f, it.z + bob);
      // Sleeved arm + leather gauntlet
      seg(sh, hand, 2, { c: rampAt('arcane', 1), h: 11 });
      b.ellipse(hand.x, hand.y, 1.5, 1.3, { c: rampAt('earth', 2), h: 10 });
      // Runic steel shortsword projecting from hand
      const tipR = isSlash ? (act === 'slash2' ? 6.5 : act === 'slash3' ? 7.8 : -2.5) : it.r - 3.4;
      const tipF = isSlash ? 8.8 : it.f + 5.6;
      const tipZ = isSlash ? it.z - 0.5 : it.z - 2.4;
      const guard = project(fr, it.r + (tipR - it.r) * 0.16, it.f + (tipF - it.f) * 0.16, it.z + (tipZ - it.z) * 0.16 + bob);
      const tip = project(fr, tipR, tipF, tipZ + bob);
      // Blade edge + steel spine + arcane rune sheen
      b.line(Math.round(guard.x), Math.round(guard.y), Math.round(tip.x), Math.round(tip.y), { c: rampAt('iron', 4), h: 11, e: isSlash ? 0.55 : 0.12 });
      b.line(Math.round(guard.x), Math.round(guard.y) + 1, Math.round(tip.x), Math.round(tip.y) + 1, { c: rampAt('iron', 2), h: 10.5 });
      if (isSlash) {
        b.put(Math.round((guard.x + tip.x) * 0.5), Math.round((guard.y + tip.y) * 0.5), { c: rampAt('arcane', 5), h: 11.5, e: 0.85, n: [0, 0] });
      }
      // Crossguard (brass/iron)
      b.rect(Math.round(guard.x - 1), Math.round(guard.y - 1), 3, 2, { c: rampAt('gold', 2), h: 11.2 });
    };

    const drawLantern = (it) => {
      const sh = project(fr, 3.6, leanF * 0.3, 13.5 + bob);
      const hand = project(fr, it.r, it.f, it.z + bob);
      seg(sh, hand, 2, { c: rampAt('arcane', 1), h: 11 });
      b.ellipse(hand.x, hand.y, 1.4, 1.2, { c: rampAt('earth', 2), h: 10 });
      // Ornate brass lantern hanging just below the hand (matching hero_turnaround.png!)
      const lx = Math.round(hand.x), ly = Math.round(hand.y + 1);
      // Brass cap & ring
      b.rect(lx - 1, ly, 3, 1, { c: rampAt('gold', 2), h: 9.5 });
      // Glowing glass chamber (3x3 amber-gold core)
      b.rect(lx - 1, ly + 1, 3, 3, { c: rampAt('ember', 4), h: 8.5, e: 0.95, n: [0, 0] });
      b.put(lx, ly + 2, { c: rampAt('ember', 6), h: 9.0, e: 1.0, n: [0, 0] });
      b.put(lx - 1, ly + 2, { c: rampAt('gold', 1), h: 8.8 });
      b.put(lx + 1, ly + 2, { c: rampAt('gold', 1), h: 8.8 });
      // Brass lantern base
      b.rect(lx - 1, ly + 4, 3, 1, { c: rampAt('gold', 1), h: 7.5 });
    };

    const drawItem = (it) => (it.kind === 'sword' ? drawSword(it) : drawLantern(it));
    items.filter((it) => it.depth < 0).forEach(drawItem);

    // 2. Flowing split teal cloak & tunic body (z = 3.5..15.5) with gold filigree hem + leather belt
    solid(3.5, 15.5,
      (z) => 3.7 + (15.5 - z) * 0.16,
      (z) => 3.1 + (15.5 - z) * 0.17,
      (r, f, z) => {
        // Front cloak split near bottom reveals dark breeches between legs
        if (z < 6.8 && f > 1.2 && Math.abs(r) < 1.25) return rampAt('stone', 0);
        // Gold-and-bone embroidered filigree trim along the bottom hem
        if (z < 4.7) return (Math.round(r * 2) & 1) ? rampAt('gold', 2) : rampAt('bone', 2);
        if (z < 5.4 && Math.abs(r) < 1.2 && f < -1.0) return rampAt('gold', 2); // back filigree flourish!
        // Dark leather waist belt + silver buckle (z = 8.4..9.6)
        if (z >= 8.4 && z <= 9.6 && f > -0.6) {
          if (f > 1.6 && Math.abs(r) < 1.0) return rampAt('iron', 4);
          return rampAt('earth', 1);
        }
        // Diagonal leather cross-strap across chest (front only)
        if (f > 1.0 && z > 9.6 && z < 14.5 && Math.abs(r - (z - 12.0) * 0.65) < 0.75) {
          return rampAt('earth', 2);
        }
        // Layered vertical cloth folds in the deep teal cloak
        const fold = Math.sin(r * 1.45 + (f < 0 ? 0.5 : 0));
        if (z < 7.5) return rampAt('arcane', fold > 0.35 ? 2 : 1);
        return rampAt('arcane', fold > 0.4 ? 3 : fold < -0.5 ? 1 : 2);
      },
      (z) => leanF * ((z - 4) / 12) - (15.5 - z) * 0.11,
    );

    // 3. Structured shoulder mantle / capelet draping over upper torso (z = 12.5..16.5)
    solid(12.5, 16.2,
      (z) => 4.8 - Math.max(0, z - 14.2) * 0.75,
      (z) => 3.7 - Math.max(0, z - 14.2) * 0.5,
      (r, f, z) => {
        if (z < 13.1) return rampAt('arcane', 0); // dark rim under mantle for sharp separation!
        if (z > 15.2) return rampAt('arcane', 3);
        return rampAt('arcane', Math.abs(r) > 2.8 ? 1 : 2);
      },
      leanF * 0.75,
    );

    items.filter((it) => it.depth >= 0).forEach(drawItem);

    // 4. Deep overhanging pointed hood & shadowed void face (z = 15.5..23.5)
    solid(15.5, 23.5,
      (z) => 3.7 * Math.sqrt(Math.max(0, 1 - ((z - 19.2) / 4.4) ** 2)),
      (z) => 3.6 * Math.sqrt(Math.max(0, 1 - ((z - 19.2) / 4.4) ** 2)) + (z > 20.5 ? 0.4 : 0),
      (r, f, z) => {
        // Deep shadowed void hood opening on the front
        if (f > 1.1 && z > 16.2 && z < 21.0 && Math.abs(r) < 2.2) return rampAt('void', 0);
        // Sculpted hood brim highlight + deep teal crown folds
        if (f > 0.6 && z >= 20.8 && z <= 22.0 && Math.abs(r) < 2.6) return rampAt('arcane', 3);
        if (z > 21.8) return rampAt('arcane', 4);
        return rampAt('arcane', z < 17.2 ? 1 : 2);
      },
      (z) => leanF - (z > 21.5 ? 0.5 : 0), // hood peak sweeps slightly back
    );

    // Twin glowing ember-gold eyes inside the shadowed hood (front & side facings ONLY!)
    if (fr.F[1] > -0.25) {
      const eyeSpread = fr.F[1] < 0.25 ? 0.55 : 1.05;
      for (const side of [-1, 1]) {
        const e = project(fr, side * eyeSpread, 2.7 + leanF, 18.7 + bob);
        const ex = Math.floor(e.x), ey = Math.floor(e.y);
        if (b.covered(ex, ey)) b.put(ex, ey, { c: rampAt('ember', 5), h: 19.5, e: 1.0, n: [0, 0] });
      }
    }

    b.outline(rampAt('void', 0));
    b.shadow(OX, OY + 1.4, 7.6, 2.3, rampAt('stone', 0));
    return b;
  },
});
