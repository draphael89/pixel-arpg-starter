// Copied from pixel-arpg-starter/src/art/pieces/dungeon/decor.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf, bulge } from './pixelbuf.js';
import { rampAt } from './palette.js';
import { rand01, fbm } from './rng.js';

// Architectural wall & floor dressing: flickering iron wall sconces, tattered heraldic
// banners, skeletal bone piles, and glowing inlaid arcane floor summoning circles.

registerArt({
  id: 'dungeon.torch',
  kind: 'prop',
  size: { w: 12, h: 16 },
  anchor: { x: 6, y: 15 },
  params: { frame: 0 },
  variants: [{ frame: 0 }, { frame: 1 }, { frame: 2 }, { frame: 3 }],
  ref: 'refs/locked/dungeon_mood.png',
  refRect: [460, 75, 55, 110],
  notes: 'Wall-mounted wrought-iron torch sconce sized cleanly to fit inside the 16 px brick wall face with a 4-frame flickering teardrop flame.',
  light: () => ({ dx: 0, dy: -6, z: 24, radius: 92, color: 0xffa84c, intensity: 2.15, flicker: 0.16 }),
  bake(p) {
    const b = new PixelBuf(12, 16), up = (y) => 15 - y;
    // Wrought-iron wall bracket & iron cup
    b.rect(5, 9, 2, 5, (x, y) => ({ c: rampAt('earth', x === 5 ? 2 : 1), h: up(y) + 6 }));
    b.rect(4, 11, 4, 1, { c: rampAt('iron', 3), h: up(11) + 7 });
    b.rect(4, 8, 4, 2, (x, y, u) => ({ c: rampAt('iron', y === 8 ? 3 : 2), h: up(y) + 7 + bulge(u, 1.5) }));
    b.put(5, 14, { c: rampAt('iron', 2), h: up(14) + 5 });
    b.put(6, 14, { c: rampAt('iron', 1), h: up(14) + 5 });
    b.deriveNormals({ strength: 0.85 });

    // 4-frame lively dancing flame
    const f = ((p.frame | 0) % 4 + 4) % 4;
    const sway = [-0.7, 0.4, 0.8, -0.3][f];
    const topY = [1.5, 2.2, 1.2, 2.4][f];
    b.poly([[6 + sway, topY], [8.4, 5.2], [8.0, 8.2], [4.0, 8.2], [3.6, 5.2]], (x, y, u, v) => {
      const core = Math.abs(u - 0.5) < 0.24 && v > 0.45;
      return {
        c: core ? rampAt('ember', 6) : rampAt('ember', v < 0.3 ? 3 : Math.abs(u - 0.5) < 0.35 ? 5 : 4),
        h: up(y) + 8, e: 1.0, n: [0, 0],
      };
    });
    b.put(6, 6, { c: rampAt('ember', 6), h: up(6) + 9, e: 1.0, n: [0, 0] });
    b.outline(rampAt('void', 0));
    return b;
  },
});

registerArt({
  id: 'dungeon.banner',
  kind: 'prop',
  size: { w: 14, h: 16 },
  anchor: { x: 7, y: 15 },
  params: { color: 'blood' },
  variants: [{ color: 'blood' }, { color: 'violet' }, { color: 'arcane' }],
  ref: 'refs/locked/dungeon_mood.png',
  refRect: [345, 22, 95, 180],
  notes: 'Tattered heraldic dungeon wall tapestry sized cleanly for the 16 px north brick face, with gold-tipped iron rod, cloth folds, embroidered gold crest, and torn swallowtail hem.',
  bake(p, rng) {
    const b = new PixelBuf(14, 16), up = (y) => 15 - y;
    const s = rng.next();
    const cloth = p.color === 'violet' ? 'violet' : p.color === 'arcane' ? 'arcane' : 'blood';

    // Iron rod with golden finials sitting neatly beneath the wall cornice (y = 2)
    b.rect(2, 2, 10, 1, { c: rampAt('iron', 3), h: up(2) + 6 });
    b.put(1, 2, { c: rampAt('gold', 2), h: up(2) + 7 });
    b.put(12, 2, { c: rampAt('gold', 2), h: up(2) + 7 });

    // Draped banner body (x = 3..10, y = 3..14) with jagged swallowtail torn hem
    const hemY = [13, 14, 14, 12, 11, 13, 14, 13];
    for (let x = 3; x <= 10; x++) {
      const col = x - 3;
      const fold = col === 2 || col === 5 ? -1 : col === 1 || col === 6 ? 1 : 0;
      const maxY = hemY[col] - (rand01(s, col, 4) < 0.25 ? 1 : 0);
      for (let y = 3; y <= maxY; y++) {
        const edge = x === 3 || x === 10 || y === 3;
        const base = cloth === 'arcane' ? 2 : 1;
        let c = rampAt(cloth, Math.max(0, Math.min(4, base + fold + (y < 5 ? -1 : 0))));
        if (edge) c = rampAt('gold', y === 3 ? 2 : 1);
        b.put(x, y, { c, h: up(y) + 5 + fold * 0.4, n: [fold * 0.25, 0.7] });
      }
    }
    // Embroidered heraldic gold diamond crest
    b.stamp(5, 5, [
      '.##.',
      '#..#',
      '#..#',
      '.##.',
    ], { '#': { c: rampAt('gold', 2), h: up(7) + 5.5, n: [0, 0.7] } });

    b.outline(rampAt('void', 0));
    return b;
  },
});

registerArt({
  id: 'dungeon.bones',
  kind: 'decal',
  size: { w: 18, h: 14 },
  anchor: { x: 9, y: 12 },
  params: { blade: true },
  variants: [{ blade: true }, { blade: false }],
  notes: 'Bleached skeletal remains decal: skull with dark hollow eyes, scattered ribs, femur, and optional rusted iron blade.',
  bake(p, rng) {
    const b = new PixelBuf(18, 14);
    // Bleached skull (left-center)
    b.ellipse(5.5, 6.5, 2.7, 2.5, (x, y, u, v) => ({ c: rampAt('bone', v < 0.45 ? 3 : 2), h: 3.5 - v * 1.5 }));
    b.rect(4, 8, 3, 2, { c: rampAt('bone', 1), h: 2.2 });
    b.put(4, 6, { c: rampAt('void', 0), h: 2.5, n: [0, 0] });
    b.put(6, 6, { c: rampAt('void', 0), h: 2.5, n: [0, 0] });
    b.put(5, 7, { c: rampAt('void', 0), h: 2.5, n: [0, 0] });

    // Curved ribcage fragments & crossed femur
    b.line(9, 5, 13, 4, { c: rampAt('bone', 2), h: 2.2 });
    b.line(9, 7, 14, 6, { c: rampAt('bone', 2), h: 2.2 });
    b.line(10, 9, 13, 9, { c: rampAt('bone', 1), h: 2.0 });
    b.line(7, 11, 14, 10, { c: rampAt('bone', 2), h: 2.3 });
    b.put(7, 10, { c: rampAt('bone', 3), h: 2.5 });
    b.put(14, 11, { c: rampAt('bone', 3), h: 2.5 });

    // Optional rusted broken blade beside the bones
    if (p.blade) {
      b.line(11, 12, 16, 7, { c: rampAt('iron', 3), h: 2.4 });
      b.put(12, 11, { c: rampAt('iron', 4), h: 2.6 });
      b.put(10, 11, { c: rampAt('earth', 2), h: 2.4 });
      b.put(11, 13, { c: rampAt('gold', 1), h: 2.4 });
    }
    b.deriveNormals({ strength: 0.7 });
    b.outline(rampAt('void', 0), { sides: 'blr' });
    return b;
  },
});

registerArt({
  id: 'dungeon.rune_circle',
  kind: 'decal',
  size: { w: 48, h: 48 },
  anchor: { x: 24, y: 24 },
  params: { color: 'arcane' },
  variants: [{ color: 'arcane' }, { color: 'violet' }, { color: 'blood' }],
  notes: 'Grand inlaid summoning circle & arcane floor mosaic (48x48) with concentric rings and 8 glowing cardinal rune glyphs.',
  bake(p) {
    const b = new PixelBuf(48, 48);
    const rampName = p.color === 'violet' ? 'violet' : p.color === 'blood' ? 'blood' : 'arcane';
    const hiIdx = rampName === 'arcane' ? 5 : 4;
    const midIdx = rampName === 'arcane' ? 3 : 3;
    const dimIdx = rampName === 'arcane' ? 1 : 1;
    const cx = 24, cy = 24;

    // Outer recessed stone ring & glowing rune circle
    b.arc(cx, cy, 20.5, 22.8, 0, Math.PI * 2, { c: rampAt('stone', 0), h: 2.2, n: [0, 0] });
    b.arc(cx, cy, 19.2, 20.5, 0, Math.PI * 2, (x, y, u) => {
      const dash = Math.floor(u * 32) % 2 === 0;
      return { c: rampAt(rampName, dash ? midIdx : dimIdx), h: 3.1, e: dash ? 0.65 : 0.25, n: [0, 0] };
    });
    // Inner arcane ring
    b.arc(cx, cy, 12.2, 13.4, 0, Math.PI * 2, { c: rampAt(rampName, midIdx), h: 3.1, e: 0.55, n: [0, 0] });

    // Inscribed star / octagon lines
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const a2 = ((k + 3) / 8) * Math.PI * 2;
      b.line(Math.round(cx + Math.cos(a) * 12), Math.round(cy + Math.sin(a) * 12),
        Math.round(cx + Math.cos(a2) * 12), Math.round(cy + Math.sin(a2) * 12),
        { c: rampAt(rampName, dimIdx), h: 3.0, e: 0.3, n: [0, 0] });
      // 8 glowing rune nodes between inner and outer rings
      const rx = Math.round(cx + Math.cos(a) * 16.5);
      const ry = Math.round(cy + Math.sin(a) * 16.5);
      b.rect(rx - 1, ry - 1, 2, 2, { c: rampAt(rampName, hiIdx), h: 3.3, e: 0.88, n: [0, 0] });
    }
    return b;
  },
});
