// Copied from pixel-arpg-starter/src/art/pieces/dungeon/props.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf, bulge } from './pixelbuf.js';
import { rampAt } from './palette.js';
import { rand01, fbm } from './rng.js';

// Standing props. Each paints height as distance above its own base, so derived normals
// face the viewer on upright surfaces and face up on tops. Round parts add bulge() across
// their width so their normals wrap from left to right like a real cylinder.

registerArt({
  id: 'dungeon.pillar',
  kind: 'prop',
  size: { w: 16, h: 34 },
  anchor: { x: 8, y: 33 },
  params: { broken: false },
  variants: [{ broken: false }, { broken: true }],
  ref: 'refs/locked/dungeon_props.png',
  refRect: [128, 0, 128, 272],
  notes: 'Placeholder until the dungeon props sheet is locked. Match: shaft width to height, capital and base profile, how the break reads.',
  bake(p, rng) {
    const W = 16, H = 34, BASE = 33, b = new PixelBuf(W, H);
    const s = rng.next(), up = (y) => BASE - y;
    const top = p.broken ? rng.int(12, 17) : 4;
    const stone = (x, y, t) => rampAt('stone', t + (fbm(s, x, y, 4) > 0.66 ? 1 : 0) - (fbm(s ^ 0x5a, x, y, 2) < 0.2 ? 1 : 0));   // dark flecks in small clusters
    // plinth
    b.rect(2, 29, 12, 5, (x, y, u) => ({ c: stone(x, y, y === 29 ? 4 : 3), h: up(y) + bulge(u, 2.5) }));
    // shaft with fluting: alternate tones in vertical bands
    b.rect(4, top + 3, 8, 29 - (top + 3), (x, y, u) => ({ c: stone(x, y, (x - 4) % 3 === 2 ? 2 : 3), h: up(y) + bulge(u, 3.5) }));
    if (p.broken) {
      // jagged top, darker where the stone sheared
      for (let x = 4; x < 12; x++) {
        const cut = top + 3 + Math.floor(rand01(s, x, 7) * 3);
        for (let y = top + 1; y < cut; y++) b.clear(x, y);
        b.put(x, cut, { c: rampAt('stone', 2), h: up(cut), n: [0, -0.3] });
      }
    } else {
      // capital
      b.rect(2, 1, 12, 3, (x, y, u) => ({ c: stone(x, y, y === 1 ? 5 : 4), h: up(y) + bulge(u, 2.5) }));
      b.rect(3, 4, 10, 2, (x, y, u) => ({ c: stone(x, y, 3), h: up(y) + bulge(u, 2.5) }));
    }
    b.deriveNormals({ strength: 0.9 });
    b.outline(rampAt('void', 0));
    return b;
  },
});

registerArt({
  id: 'dungeon.urn',
  kind: 'prop',
  size: { w: 12, h: 14 },
  anchor: { x: 6, y: 13 },
  params: { broken: false },
  variants: [{ broken: false }, { broken: true }],
  ref: 'refs/locked/dungeon_props.png',
  refRect: [256, 0, 96, 112],
  notes: 'Placeholder until the dungeon props sheet is locked. Match: belly shape, neck, glaze bands.',
  bake(p, rng) {
    const b = new PixelBuf(12, 14), s = rng.next(), up = (y) => 13 - y;
    if (p.broken) {
      b.ellipse(6, 10.5, 5, 2.5, (x, y) => ({ c: rampAt('earth', fbm(s ^ 0x3c, x, y, 2) < 0.45 ? 1 : 2), h: 2 }));
      b.poly([[2, 11], [5, 6], [7, 9], [6, 12]], (x, y) => ({ c: rampAt('earth', 3), h: up(y) }));
      b.poly([[8, 12], [10, 8], [11, 11]], (x, y) => ({ c: rampAt('earth', 2), h: up(y) }));
    } else {
      b.ellipse(6, 8.5, 5, 4.6, (x, y, u, v) => ({ c: rampAt('earth', v > 0.75 ? 1 : 2 + (Math.abs(v - 0.45) < 0.08 ? 1 : 0)), h: up(y) + bulge(u, 2.5) }));
      b.rect(4, 2, 4, 3, (x, y) => ({ c: rampAt('earth', 2), h: up(y) }));
      b.rect(3, 1, 6, 1, { c: rampAt('earth', 3), h: up(1) });
      b.ellipse(6, 1.5, 2, 0.6, { c: rampAt('void', 0), h: up(1) });
      // glaze band
      for (let x = 2; x < 11; x++) if (b.covered(x, 7)) b.put(x, 7, { c: rampAt('bone', rand01(s, x, 1) < 0.2 ? 0 : 1), h: up(7) });
    }
    b.deriveNormals({ strength: 0.9 });
    b.outline(rampAt('void', 0));
    return b;
  },
});

registerArt({
  id: 'dungeon.rubble',
  kind: 'decal',
  size: { w: 16, h: 12 },
  anchor: { x: 8, y: 11 },
  params: { count: 5 },
  variants: [{ count: 3 }, { count: 6 }],
  notes: 'Loose stones baked flat into the floor layer. Placeholder until locked: stone size spread and scatter density.',
  bake(p, rng) {
    const b = new PixelBuf(16, 12);
    for (let i = 0; i < p.count; i++) {
      const cx = rng.range(3, 13), cy = rng.range(3, 9), r = rng.range(1.2, 2.6), tone = rng.int(1, 3);
      b.ellipse(cx, cy, r, r * 0.75, (x, y, u, v) => ({ c: rampAt('stone', tone + (v < 0.4 ? 1 : 0)), h: 2 + r * (1 - v) }));
    }
    b.deriveNormals({ strength: 0.8 });
    b.outline(rampAt('void', 0), { sides: 'blr' });
    return b;
  },
});
