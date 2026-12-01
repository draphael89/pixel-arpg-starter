// Copied from pixel-arpg-starter/src/art/pieces/dungeon/tiles.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf } from './pixelbuf.js';
import { rampAt } from './palette.js';
import { rand01, fbm } from './rng.js';

// Floor and wall tiles, 16x16. The bake seeds each tile from the floor seed and its
// grid position, so neighbouring tiles differ but a seed always rebuilds the same floor.
//
// Three-quarter-view walls: a wall cell with floor to its south shows its FACE (an
// upright brick wall, normals toward the viewer); every other wall cell shows its CAP
// (the top of the wall, seen from above), with a lit trim on edges that meet open floor.

export const TILE = 16;

registerArt({
  id: 'dungeon.floor',
  kind: 'tile',
  size: { w: TILE, h: TILE },
  params: { layout: 0, moss: 0, crack: false },
  variants: [{ layout: 0 }, { layout: 1 }, { layout: 2, moss: 0.6 }, { layout: 3, crack: true }],
  ref: 'refs/locked/dungeon_tiles.png',
  refRect: [0, 0, 64, 64],
  notes: 'Placeholder until the dungeon tile sheet is locked. Match: slab size and rhythm, mortar darkness, how much texture a slab carries, where moss gathers.',
  bake(p, rng) {
    const b = new PixelBuf(TILE, TILE);
    const s = rng.next();
    // slabs as rectangles inside the tile; mortar runs along the top and left edges so tiles grid up cleanly
    // every slab leaves a 1 px mortar gap to its neighbours (row 7, columns 7 / 9)
    const slabs = [
      [[1, 1, 15, 15]],
      [[1, 1, 15, 6], [1, 8, 15, 8]],
      [[1, 1, 6, 6], [8, 1, 8, 6], [1, 8, 8, 8], [10, 8, 6, 8]],
      [[1, 1, 8, 15], [10, 1, 6, 15]],
    ][p.layout % 4];
    b.rect(0, 0, TILE, TILE, (x, y) => ({ c: rand01(s, x, y) < 0.3 ? rampAt('void', 0) : rampAt('stone', 0), h: 0 }));
    for (const [sx, sy, sw, sh] of slabs) {
      const tone = rand01(s, sx, sy) < 0.5 ? 1 : 2;
      b.rect(sx, sy, sw, sh, (x, y) => {
        const n = fbm(s, x, y, 5);
        return { c: rampAt('stone', tone + (n > 0.68 ? 1 : n < 0.3 ? -1 : 0)), h: 3 };
      });
    }
    if (p.crack) {
      let x = rng.int(4, 11), y = 1;
      while (y < 15) { b.put(x, y, { c: rampAt('void', 0), h: 1 }); y++; if (rng.chance(0.45)) x += rng.chance(0.5) ? 1 : -1; }
    }
    b.deriveNormals({ strength: 0.5, edgeDrop: 2 });
    if (p.moss > 0) {
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        const edge = x <= 1 || y <= 1;
        if (fbm(s ^ 0x77, x, y, 4) < p.moss * (edge ? 0.85 : 0.45)) b.put(x, y, { c: rampAt('moss', fbm(s ^ 0x99, x, y, 3) < 0.5 ? 1 : 2), h: 2 });
      }
    }
    return b;
  },
});

registerArt({
  id: 'dungeon.wall',
  kind: 'tile',
  size: { w: TILE, h: TILE },
  params: { face: true, trim: '' },
  variants: [{ face: true }, { face: false, trim: '' }, { face: false, trim: 'nw' }, { face: false, trim: 'new' }],
  ref: 'refs/locked/dungeon_tiles.png',
  refRect: [64, 0, 64, 64],
  notes: 'Placeholder until the dungeon tile sheet is locked. Match: brick course height, how the wall top reads against the face, trim brightness.',
  bake(p, rng) {
    const b = new PixelBuf(TILE, TILE);
    const s = rng.next();
    if (p.face) {
      // brick courses 4 px tall, bricks 8 px long, offset each course
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        const course = y >> 2, off = course & 1 ? 4 : 0;
        const mortar = (y & 3) === 3 || ((x + off) & 7) === 7;
        const up = TILE - y;
        if (y < 2) { b.put(x, y, { c: rampAt('stone', y === 0 ? 5 : 4), h: up + 1 }); continue; }   // lip of the wall top
        if (y === TILE - 1) { b.put(x, y, { c: rampAt('stone', 0), h: 0 }); continue; }               // dark foot
        if (mortar) { b.put(x, y, { c: rampAt('stone', 1), h: up - 1 }); continue; }
        const n = rand01(s, ((x + off) >> 3) + course * 7, course);
        const grain = fbm(s ^ 0x31, x, y, 3);   // flecks in small clusters, not single pixels
        b.put(x, y, { c: rampAt('stone', (n < 0.3 ? 2 : 3) + (grain > 0.7 ? 1 : 0)), h: up });
      }
      b.deriveNormals({ strength: 0.9, edgeDrop: 0 });
    } else {
      // wall top: dark, nearly flat, faint texture; lit trim where it meets open floor
      b.rect(0, 0, TILE, TILE, (x, y) => ({ c: rampAt('stone', fbm(s, x, y, 6) > 0.62 ? 1 : 0), h: 18 }));
      const t = p.trim || '';
      for (let i = 0; i < TILE; i++) {
        if (t.includes('n')) b.put(i, 0, { c: rampAt('stone', 4), h: 18, n: [0, -0.5] });
        if (t.includes('w')) b.put(0, i, { c: rampAt('stone', 3), h: 18, n: [-0.5, 0] });
        if (t.includes('e')) b.put(TILE - 1, i, { c: rampAt('stone', 3), h: 18, n: [0.5, 0] });
      }
    }
    return b;
  },
});

registerArt({
  id: 'dungeon.stairs',
  kind: 'tile',
  size: { w: 32, h: 32 },
  notes: 'Exit to the next floor. Placeholder until locked: match step count, the depth falloff into darkness, the rune glow.',
  ref: 'refs/locked/dungeon_tiles.png',
  refRect: [0, 64, 64, 64],
  bake(p, rng) {
    const b = new PixelBuf(32, 32);
    const s = rng.next();
    // a square well with steps descending north into the dark
    b.rect(0, 0, 32, 32, (x, y) => ({ c: rampAt('stone', 3), h: 4 }));
    for (let i = 0; i < 6; i++) {
      const y0 = 4 + i * 4, depth = 6 - i;
      b.rect(4, y0, 24, 4, (x, y) => ({
        c: (y - y0) === 0 ? rampAt('stone', Math.max(0, 4 - depth)) : rampAt(depth > 3 ? 'void' : 'stone', depth > 3 ? 0 : Math.max(0, 3 - depth)),
        h: 4 - (6 - i) * 0.5,
      }));
    }
    b.deriveNormals({ strength: 0.6 });
    // rune ring around the rim: faint arcane glow
    for (let i = 0; i < 32; i += 3) {
      const g = { c: rampAt('arcane', rand01(s, i, 0) < 0.5 ? 3 : 5), h: 4, e: 0.7 };
      b.put(i + 1, 1, g); b.put(i + 1, 30, g); b.put(1, i + 1, g); b.put(30, i + 1, g);
    }
    return b;
  },
  light: () => ({ dx: 16, dy: 16, radius: 64, color: 0x5fd0c0, intensity: 1.05, flicker: 0.05 }),
});
