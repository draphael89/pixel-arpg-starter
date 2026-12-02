// Copied from pixel-arpg-starter/src/art/pieces/dungeon/props.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf, bulge } from './pixelbuf.js';
import { rampAt } from './palette.js';
import { rand01, fbm } from './rng.js';

// Standing dungeon props & interactive setpieces: gothic fluted pillar, clay amphora urn,
// iron-banded supply crate, treasure chest, arcane/blood shrine altar, and rubble decal.
// Matched to refs/locked/dungeon_props.png.

registerArt({
  id: 'dungeon.pillar',
  kind: 'prop',
  size: { w: 18, h: 38 },
  anchor: { x: 9, y: 36 },
  params: { broken: false, mossy: true },
  variants: [{ broken: false, mossy: true }, { broken: false, mossy: false }, { broken: true, mossy: true }],
  ref: 'refs/locked/dungeon_props.png',
  refRect: (p) => (p.broken ? [670, 320, 136, 320] : [490, 111, 155, 525]),
  notes: 'Monumental fluted gothic stone column with stepped plinth, forged iron mid-ring, creeping moss, and ornate carved capital; broken variant snaps raggedly at half height.',
  bake(p, rng) {
    const W = 18, H = 38, BASE = 36, b = new PixelBuf(W, H);
    const s = rng.next(), up = (y) => BASE - y;
    const top = p.broken ? rng.int(11, 14) : 5;
    const stone = (x, y, t) => {
      const n = fbm(s, x, y, 3.5);
      return rampAt('stone', Math.max(0, Math.min(6, t + (n > 0.72 ? 1 : 0) - (n < 0.22 ? 1 : 0))));
    };

    // Stepped square plinth (y = 30..36)
    b.rect(2, 33, 14, 4, (x, y, u) => ({ c: stone(x, y, y === 33 ? 4 : y === 36 ? 1 : 2), h: up(y) + bulge(u, 2.2) }));
    b.rect(3, 30, 12, 3, (x, y, u) => ({ c: stone(x, y, y === 30 ? 4 : 3), h: up(y) + bulge(u, 2.4) }));

    // Deeply fluted cylindrical shaft (x = 4..13, 10 px wide)
    const shaftY0 = top + 3;
    b.rect(4, shaftY0, 10, 30 - shaftY0, (x, y, u) => {
      const col = x - 4;
      const flute = col === 2 || col === 5 || col === 8;
      const ridge = col === 1 || col === 4 || col === 7;
      const joint = (y === 16 || y === 23) && !p.broken;
      const t = joint ? 1 : flute ? 2 : ridge ? 4 : 3;
      return { c: stone(x, y, t), h: up(y) + bulge(u, 4.2) + (flute ? -0.6 : ridge ? 0.4 : 0) };
    });

    // Forged iron-and-bronze binding ring around mid-shaft (matching ref #3 & #4)
    const ringY = 24;
    if (ringY > shaftY0 + 2) {
      b.rect(3, ringY, 12, 2, (x, y, u) => ({
        c: rampAt(y === ringY ? 'gold' : 'iron', y === ringY ? 1 : 1),
        h: up(y) + 0.9 + bulge(u, 4.4),
      }));
    }

    if (p.broken) {
      // Jagged sheared angled break at top (higher on left, lower on right, matching ref #4)
      for (let x = 4; x < 14; x++) {
        const slope = Math.floor(((x - 4) / 10) * 4);
        const cut = shaftY0 + slope + Math.floor(rand01(s, x, 7) * 2);
        for (let y = shaftY0; y < cut; y++) b.clear(x, y);
        b.put(x, cut, { c: rampAt('stone', 4), h: up(cut) + 2, n: [0.1, -0.5] });
        if (cut + 1 < 30) b.put(x, cut + 1, { c: rampAt('stone', 2), h: up(cut + 1) + 1.5 });
      }
    } else {
      // Carved gothic capital (y = 1..8)
      b.rect(2, 1, 14, 3, (x, y, u) => ({ c: stone(x, y, y === 1 ? 5 : y === 2 ? 4 : 2), h: up(y) + bulge(u, 2.2) }));
      b.rect(3, 4, 12, 3, (x, y, u) => {
        const carve = (x === 5 || x === 8 || x === 9 || x === 12) && y >= 5;
        return { c: stone(x, y, carve ? 2 : 3), h: up(y) + bulge(u, 2.8) };
      });
      b.rect(4, 7, 10, 1, (x, y, u) => ({ c: stone(x, y, 2), h: up(y) + bulge(u, 3.2) }));
    }

    b.deriveNormals({ strength: 0.88 });

    // Creeping dungeon moss on plinth & flutes (matching ref #3)
    if (p.mossy) {
      for (let y = shaftY0 + 1; y <= 35; y++) for (let x = 3; x <= 14; x++) {
        if (!b.covered(x, y)) continue;
        const nearBase = y >= 28 ? 0.5 : (y <= shaftY0 + 6 && !p.broken ? 0.35 : 0.14);
        if (fbm(s ^ 0x612, x, y, 2.8) < nearBase) {
          b.put(x, y, { c: rampAt('moss', rand01(s, x, y) > 0.55 ? 3 : 2), h: b.heightAt(x, y) + 0.3, n: [0, 0.4] });
        }
      }
    }

    b.outline(rampAt('void', 0));
    b.shadow(9, BASE + 1.2, 8.0, 2.2, rampAt('stone', 0));
    return b;
  },
});

registerArt({
  id: 'dungeon.urn',
  kind: 'prop',
  size: { w: 14, h: 18 },
  anchor: { x: 7, y: 16 },
  params: { broken: false },
  variants: [{ broken: false }, { broken: true }],
  ref: 'refs/locked/dungeon_props.png',
  refRect: [825, 447, 110, 181],
  notes: 'Ancient terracotta amphora urn with twin curved ear handles, narrowed neck, flared lip, and geometric bone-ivory shoulder band; smashable in combat.',
  bake(p, rng) {
    const b = new PixelBuf(14, 18), s = rng.next(), up = (y) => 16 - y;
    if (p.broken) {
      // Shattered amphora base ring + curved ceramic shards & bone-glazed fragments
      b.ellipse(7, 13.5, 5.2, 2.2, (x, y) => ({ c: rampAt('earth', fbm(s ^ 0x3c, x, y, 2) < 0.45 ? 1 : 2), h: 1.5 }));
      b.poly([[2, 14], [5, 9], [8, 12], [6, 15]], (x, y) => ({ c: rampAt('earth', y === 11 ? 4 : 3), h: up(y) * 0.5 }));
      b.put(5, 11, { c: rampAt('bone', 2), h: 3 });
      b.put(6, 12, { c: rampAt('bone', 1), h: 2.5 });
      b.poly([[9, 15], [11, 10], [12.5, 14]], (x, y) => ({ c: rampAt('earth', 2), h: up(y) * 0.4 }));
      b.deriveNormals({ strength: 0.8 });
      b.outline(rampAt('void', 0), { sides: 'blr' });
      return b;
    }

    // Twin symmetrical curved amphora handles flanking the neck
    for (const [hx0, hx1] of [[2, 1], [11, 12]]) {
      b.put(hx0, 6, { c: rampAt('earth', 3), h: up(6) + 1 });
      b.put(hx1, 7, { c: rampAt('earth', 2), h: up(7) + 1 });
      b.put(hx1, 8, { c: rampAt('earth', 2), h: up(8) + 1 });
      b.put(hx0, 9, { c: rampAt('earth', 1), h: up(9) + 1 });
    }
    // Amphora tapered foot + round shoulder belly
    b.rect(5, 14, 4, 2, (x, y, u) => ({ c: rampAt('earth', 1), h: up(y) + bulge(u, 1.8) }));
    b.ellipse(7, 10.5, 4.4, 4.7, (x, y, u, v) => {
      const t = v > 0.78 ? 1 : v < 0.25 ? 4 : 3;
      return { c: rampAt('earth', t), h: up(y) + bulge(u, 3.8) };
    });
    // Neck & flared lip
    b.rect(5, 4, 4, 3, (x, y, u) => ({ c: rampAt('earth', y === 6 ? 2 : 3), h: up(y) + bulge(u, 1.8) }));
    b.rect(4, 3, 6, 1, (x, y, u) => ({ c: rampAt('earth', 4), h: up(3) + bulge(u, 2.0) }));
    b.rect(5, 3, 4, 1, { c: rampAt('void', 0), h: up(3) - 0.5, n: [0, 0] });

    // Geometric chevron bone-glaze band around belly (matching ref #5)
    for (let x = 3; x <= 10; x++) {
      if (b.covered(x, 9)) b.put(x, 9, { c: rampAt('bone', (x & 1) ? 2 : 1), h: b.heightAt(x, 9) + 0.2 });
      if (b.covered(x, 10)) b.put(x, 10, { c: rampAt('bone', (x & 1) ? 1 : 3), h: b.heightAt(x, 10) + 0.2 });
    }

    b.deriveNormals({ strength: 0.9 });
    b.outline(rampAt('void', 0));
    b.shadow(7, 16.5, 5.2, 1.7, rampAt('stone', 0));
    return b;
  },
});

registerArt({
  id: 'dungeon.crate',
  kind: 'prop',
  size: { w: 16, h: 18 },
  anchor: { x: 8, y: 16 },
  params: { broken: false },
  variants: [{ broken: false }, { broken: true }],
  notes: 'Iron-banded dark-wood dungeon supply crate with three-quarter top, planks, diagonal brace, and corner rivets; destructible in combat.',
  bake(p, rng) {
    const b = new PixelBuf(16, 18), s = rng.next(), up = (y) => 16 - y;
    if (p.broken) {
      b.poly([[2, 14], [12, 12], [13, 15], [3, 16]], { c: rampAt('earth', 2), h: 1.8 });
      b.poly([[4, 11], [10, 14], [9, 16], [3, 13]], { c: rampAt('earth', 3), h: 2.5 });
      b.line(3, 14, 11, 13, { c: rampAt('iron', 2), h: 3 });
      b.deriveNormals({ strength: 0.7 });
      b.outline(rampAt('void', 0), { sides: 'blr' });
      return b;
    }
    // Top face (y = 3..7, flat height so it faces upward)
    b.rect(2, 3, 12, 5, (x, y) => {
      const border = x === 2 || x === 13 || y === 3 || y === 7;
      const seam = y === 5;
      return { c: rampAt('earth', border ? 2 : seam ? 1 : 4), h: 13.5 };
    });
    // Front face (y = 8..15, rising height toward top)
    b.rect(2, 8, 12, 8, (x, y) => {
      const border = x === 2 || x === 13 || y === 8 || y === 15;
      const plank = y === 11 || y === 13;
      const grain = fbm(s, x, y, 3) > 0.65 ? 1 : 0;
      return { c: rampAt('earth', border ? 1 : plank ? 1 : 2 + grain), h: up(y) };
    });
    // Diagonal timber brace across front
    for (let i = 0; i < 8; i++) {
      b.put(3 + i, 9 + Math.floor(i * 0.75), { c: rampAt('earth', 3), h: up(9 + i * 0.75) + 0.6 });
      b.put(4 + i, 9 + Math.floor(i * 0.75), { c: rampAt('earth', 2), h: up(9 + i * 0.75) + 0.4 });
    }
    // Forged iron corner brackets + silver rivets
    for (const [cx, cy] of [[2, 3], [12, 3], [2, 8], [12, 8], [2, 14], [12, 14]]) {
      b.rect(cx, cy, 2, 2, { c: rampAt('iron', 2), h: up(cy) + 0.8 });
      b.put(cx + (cx > 8 ? 0 : 1), cy, { c: rampAt('iron', 4), h: up(cy) + 1.1 });
    }
    b.deriveNormals({ strength: 0.85 });
    b.outline(rampAt('void', 0));
    b.shadow(8, 16.5, 6.8, 1.8, rampAt('stone', 0));
    return b;
  },
});

registerArt({
  id: 'dungeon.chest',
  kind: 'prop',
  size: { w: 18, h: 18 },
  anchor: { x: 9, y: 16 },
  params: { open: false },
  variants: [{ open: false }, { open: true }],
  ref: 'refs/locked/dungeon_props.png',
  refRect: [957, 461, 167, 175],
  notes: 'Arched wood-and-brass dungeon treasure chest with golden iron straps and keyhole clasp; open variant spills golden treasure gleam.',
  light: (p) => (p.open ? { dx: 0, dy: -6, z: 18, radius: 58, color: 0xffd86b, intensity: 1.35, flicker: 0.08 } : { dx: 0, dy: -6, z: 16, radius: 36, color: 0xffcc55, intensity: 0.55, flicker: 0.04 }),
  bake(p, rng) {
    const b = new PixelBuf(18, 18), up = (y) => 16 - y;
    const s = rng.next();
    if (p.open) {
      // Hinged arched lid thrown open behind chest (y = 2..7)
      b.rect(2, 2, 14, 5, (x, y) => {
        const strap = x === 3 || x === 14 || y === 2;
        return { c: strap ? rampAt('gold', 1) : rampAt('earth', 1), h: up(y) + 1 };
      });
      // Glowing golden treasure inside cavity (y = 6..9)
      b.rect(3, 6, 12, 4, (x, y) => {
        const glint = rand01(s, x, y) > 0.65;
        return { c: rampAt('gold', glint ? 3 : 2), h: up(y) + 0.5, e: glint ? 0.9 : 0.45, n: [0, 0] };
      });
    } else {
      // Curved closed arched lid (y = 4..9)
      b.rect(2, 4, 14, 6, (x, y, u, v) => {
        const strap = x === 2 || x === 3 || x === 14 || x === 15 || x === 8 || x === 9;
        const crest = y === 4 || y === 5;
        return {
          c: strap ? rampAt('gold', crest ? 3 : 2) : rampAt('earth', crest ? 4 : y === 9 ? 1 : 3),
          h: up(y) + bulge(v, 3.0),
        };
      });
    }
    // Lower chest body (y = 10..15)
    b.rect(2, 10, 14, 6, (x, y) => {
      const strap = x === 2 || x === 3 || x === 14 || x === 15 || y === 15;
      const seam = y === 10 || y === 13;
      return {
        c: strap ? rampAt('gold', y === 15 ? 1 : 2) : rampAt('earth', seam ? 1 : 2),
        h: up(y) + (strap ? 0.5 : 0),
      };
    });
    // Ornate central brass lockplate + keyhole
    b.rect(7, 9, 4, 4, { c: rampAt('gold', 3), h: up(9) + 1.4 });
    b.put(8, 10, { c: rampAt('void', 0), h: up(10) + 1 });
    b.put(9, 10, { c: rampAt('void', 0), h: up(10) + 1 });
    b.put(8, 11, { c: rampAt('void', 0), h: up(11) + 1 });

    b.deriveNormals({ strength: 0.85 });
    b.outline(rampAt('void', 0));
    b.shadow(9, 16.5, 7.6, 2.0, rampAt('stone', 0));
    return b;
  },
});

registerArt({
  id: 'dungeon.altar',
  kind: 'prop',
  size: { w: 24, h: 30 },
  anchor: { x: 12, y: 28 },
  params: { kind: 'arcane', used: false, frame: 0 },
  variants: [
    { kind: 'arcane', used: false, frame: 0 },
    { kind: 'arcane', used: false, frame: 2 },
    { kind: 'blood', used: false, frame: 1 },
    { kind: 'arcane', used: true, frame: 0 },
  ],
  ref: 'refs/locked/dungeon_props.png',
  refRect: [1149, 365, 164, 272],
  notes: 'Carved dark obsidian-stone shrine dais inscribed with glowing arcane/blood runes, topped with a levitating bobbing crystal that grants a blessing.',
  light: (p) => {
    if (p.used) return null;
    return p.kind === 'blood'
      ? { dx: 0, dy: -16, z: 32, radius: 112, color: 0xff405a, intensity: 1.9, flicker: 0.12 }
      : { dx: 0, dy: -16, z: 32, radius: 118, color: 0x4ee8d4, intensity: 2.0, flicker: 0.08 };
  },
  bake(p, rng) {
    const b = new PixelBuf(24, 30), up = (y) => 28 - y;
    const s = rng.next();
    const glowRamp = p.kind === 'blood' ? 'blood' : 'arcane';
    const stone = (x, y, t) => rampAt('stone', Math.max(0, Math.min(5, t + (fbm(s, x, y, 3) > 0.7 ? 1 : 0))));

    // Stepped stone dais base (y = 24..27)
    b.rect(2, 24, 20, 4, (x, y) => ({ c: stone(x, y, y === 24 ? 3 : y === 27 ? 0 : 1), h: up(y) + 1 }));
    // Pedestal body (y = 16..23)
    b.rect(4, 16, 16, 8, (x, y) => {
      const panel = x >= 6 && x <= 17 && y >= 17 && y <= 22;
      return { c: stone(x, y, panel ? 1 : 2), h: up(y) + (panel ? 0.5 : 1.5) };
    });
    // Flat carved altar top (y = 12..15)
    b.rect(4, 12, 16, 4, (x, y) => {
      const edge = x === 4 || x === 19 || y === 12 || y === 15;
      return { c: stone(x, y, edge ? 4 : 3), h: up(12) };
    });
    // Recessed basin socket on top
    b.ellipse(12, 13.8, 3.2, 1.1, { c: rampAt('void', 0), h: up(12) - 1, n: [0, 0] });

    b.deriveNormals({ strength: 0.85 });

    // Glowing carved runes on front panel & lower step (matching ref #7)
    if (!p.used) {
      const runeSpec = { c: rampAt(glowRamp, p.kind === 'blood' ? 3 : 3), h: up(18) + 1.5, e: 0.55, n: [0, 0] };
      const hiSpec = { c: rampAt(glowRamp, p.kind === 'blood' ? 4 : 4), h: up(18) + 1.5, e: 0.65, n: [0, 0] };
      // Left & right carved glyphs on pedestal front
      b.stamp(6, 18, [
        '##...##',
        '#.#..#.',
        '##...##',
        '#.#..#.',
      ], { '#': runeSpec });
      b.put(16, 18, hiSpec); b.put(16, 19, runeSpec); b.put(17, 19, runeSpec); b.put(16, 20, runeSpec); b.put(16, 21, hiSpec);
      // Lower step rune dots
      for (let x = 4; x <= 19; x += 3) b.put(x, 25, runeSpec);

      // Floating faceted crystal bobbing smoothly (y = 2..10, matching ref #8!)
      const bob = [0, -1, 0, 1][((p.frame | 0) % 4 + 4) % 4];
      const cy = 6 + bob;
      b.poly([[12, cy - 4], [15, cy], [12, cy + 4], [9, cy]], (x, y, u, v) => {
        const leftFacet = u < 0.5;
        const tip = v < 0.35;
        const idx = p.kind === 'blood'
          ? (leftFacet && tip ? 4 : leftFacet ? 3 : 2)
          : (leftFacet && tip ? 4 : leftFacet ? 3 : 2);
        return { c: rampAt(glowRamp, idx), h: up(y) + 4, e: leftFacet ? 0.65 : 0.45, n: [0, 0] };
      });
      b.put(11, cy - 1, { c: rampAt(glowRamp, p.kind === 'blood' ? 4 : 5), h: up(cy) + 5, e: 0.68, n: [0, 0] });
    }

    b.outline(rampAt('void', 0));
    b.shadow(12, 28.5, 10.2, 2.5, rampAt('stone', 0));
    return b;
  },
});

registerArt({
  id: 'dungeon.rubble',
  kind: 'decal',
  size: { w: 18, h: 14 },
  anchor: { x: 9, y: 12 },
  params: { count: 5 },
  variants: [{ count: 3 }, { count: 6 }],
  notes: 'Angular shattered masonry chunks and pebbles with crisp upper-left bevel catches and moss flecks baked onto the floor.',
  bake(p, rng) {
    const b = new PixelBuf(18, 14);
    for (let i = 0; i < p.count; i++) {
      const cx = rng.range(3.5, 14.5), cy = rng.range(3.5, 10.5);
      const rx = rng.range(1.5, 3.0), ry = rx * rng.range(0.65, 0.85);
      const tone = rng.int(1, 3);
      // Angular rock polygon instead of soft circle
      const pts = [
        [cx - rx, cy],
        [cx - rx * 0.4, cy - ry],
        [cx + rx * 0.6, cy - ry * 0.8],
        [cx + rx, cy + ry * 0.2],
        [cx + rx * 0.3, cy + ry],
        [cx - rx * 0.6, cy + ry * 0.7],
      ];
      b.poly(pts, (x, y, u, v) => ({
        c: rampAt('stone', tone + (v < 0.38 ? 1 : v > 0.75 ? -1 : 0)),
        h: 2 + rx * (1 - v * 0.7),
      }));
    }
    b.deriveNormals({ strength: 0.8 });
    b.outline(rampAt('void', 0), { sides: 'blr' });
    return b;
  },
});
