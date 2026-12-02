// Copied from pixel-arpg-starter/src/art/pieces/dungeon/tiles.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf } from './pixelbuf.js';
import { rampAt } from './palette.js';
import { rand01, fbm } from './rng.js';

// High-craft dungeon tiles (16x16, plus 32x32 descending stairwell).
// Every tile is seeded from the floor seed + grid position and uses RAMPS exclusively.
// Matched to refs/locked/dungeon_tiles.png.

export const TILE = 16;

registerArt({
  id: 'dungeon.floor',
  kind: 'tile',
  size: { w: TILE, h: TILE },
  params: { layout: 0, moss: 0, crack: false, theme: 'stone', ao: '' },
  variants: [
    { layout: 0 },
    { layout: 1 },
    { layout: 2, moss: 0.75 },
    { layout: 3, crack: true },
    { layout: 4, theme: 'sanctum' },
    { layout: 0, ao: 'nw' },
  ],
  ref: 'refs/locked/dungeon_tiles.png',
  refRect: (p) => (p.crack ? [149, 316, 271, 266] : p.moss > 0 ? [780, 21, 271, 265] : (p.layout % 2 === 1 ? [465, 21, 270, 265] : [149, 21, 271, 265])),
  notes: 'Beveled slate-blue dungeon flagstones with chipped corners, recessed mortar, clustered moss tendrils, dramatic jagged cracks, and optional wall-base AO.',
  bake(p, rng) {
    const b = new PixelBuf(TILE, TILE);
    const s = rng.next();
    const sanctum = p.theme === 'sanctum';
    const crypt = p.theme === 'crypt';

    // Mortar base (1 px recessed grooves along top/left edges & between slabs)
    b.rect(0, 0, TILE, TILE, (x, y) => ({
      c: rand01(s, x, y) < 0.45 ? rampAt('void', 0) : rampAt('stone', 0),
      h: 0,
    }));

    // 5 slab layouts with guaranteed 1 px mortar seams between slabs
    const layouts = [
      // 0: grand beveled offset flagstones
      [[1, 1, 9, 7], [11, 1, 5, 7], [1, 9, 5, 7], [7, 9, 9, 7]],
      // 1: coursed ashlar flagstones (matching ref #2)
      [[1, 1, 15, 6], [1, 8, 7, 8], [9, 8, 7, 8]],
      // 2: varied small flagstones (great for mossy/crypt floors)
      [[1, 1, 6, 6], [8, 1, 8, 6], [1, 8, 8, 8], [10, 8, 6, 8]],
      // 3: one monumental square slab with corner inset bevels
      [[1, 1, 15, 15]],
      // 4: sanctum bordered tile with central inset square (matching ref #1)
      [[1, 1, 15, 15]],
    ];
    const slabs = layouts[p.layout % layouts.length];

    for (let si = 0; si < slabs.length; si++) {
      const [sx, sy, sw, sh] = slabs[si];
      const baseTone = sanctum
        ? (rand01(s, sx + si * 5, sy) < 0.5 ? 1 : 2)
        : (rand01(s, sx + si * 3, sy) < 0.35 ? 1 : rand01(s, sx, sy + 9) < 0.8 ? 2 : 3);
      // Slight random corner chips (never on sanctum)
      const chipTL = !sanctum && sw >= 6 && sh >= 6 && rand01(s, si, 11) < 0.3;
      const chipBR = !sanctum && sw >= 6 && sh >= 6 && rand01(s, si, 12) < 0.35;

      b.rect(sx, sy, sw, sh, (x, y) => {
        const lx = x - sx, ly = y - sy;
        if (chipTL && lx === 0 && ly === 0) return null;
        if (chipBR && lx === sw - 1 && ly === sh - 1) return null;
        const topEdge = ly === 0 || (chipTL && ly === 1 && lx === 0);
        const leftEdge = lx === 0 || (chipTL && lx === 1 && ly === 0);
        const botEdge = ly === sh - 1;
        const rightEdge = lx === sw - 1;

        const grain = fbm(s ^ 0x241, x, y, 4.5);
        const pit = fbm(s ^ 0x713, x, y, 2.2) < 0.16;
        let t = baseTone;
        let h = 3.0;

        if (topEdge && leftEdge) { t = Math.min(4, baseTone + 2); h = 3.7; }
        else if (topEdge || leftEdge) { t = Math.min(4, baseTone + 1); h = 3.5; }
        else if (botEdge || rightEdge) { t = Math.max(0, baseTone - 1); h = 2.1; }
        else {
          if (grain > 0.72) { t = Math.min(4, baseTone + 1); h = 3.3; }
          else if (grain < 0.25 || pit) { t = Math.max(0, baseTone - 1); h = 2.6; }
        }
        return { c: rampAt('stone', t), h };
      });
    }

    // Sanctum carved inset border (matching ref #1!)
    if ((p.layout % layouts.length) === 4) {
      for (let i = 4; i <= 12; i++) {
        b.put(i, 4, { c: rampAt('stone', 0), h: 1.5 });
        b.put(i, 12, { c: rampAt('stone', 3), h: 3.4 });
        b.put(4, i, { c: rampAt('stone', 0), h: 1.5 });
        b.put(12, i, { c: rampAt('stone', 3), h: 3.4 });
      }
      b.rect(5, 5, 7, 7, (x, y) => {
        const tl = x === 5 || y === 5, br = x === 11 || y === 11;
        return { c: rampAt('stone', tl ? 3 : br ? 1 : 2), h: tl ? 3.5 : br ? 2.3 : 3.0 };
      });
    }

    // Dramatic jagged crack with branching fissure & chipped lip highlight (matching ref #4)
    if (p.crack) {
      let cx = rng.int(4, 11), cy = 1;
      const branchY = rng.int(5, 9);
      let bx = cx, by = branchY;
      while (cy < 15) {
        b.put(cx, cy, { c: rampAt('void', 0), h: 0.4 });
        if (cx + 1 < TILE && rng.chance(0.45)) b.put(cx + 1, cy, { c: rampAt('stone', 3), h: 3.3 });
        if (cy === branchY) { bx = cx; by = cy; }
        cy++;
        if (rng.chance(0.55)) cx = Math.max(2, Math.min(13, cx + (rng.chance(0.5) ? 1 : -1)));
      }
      const dir = bx > 8 ? -1 : 1;
      for (let k = 0; k < 5; k++) {
        bx += dir;
        if (rng.chance(0.5)) by++;
        if (b.inside(bx, by)) b.put(bx, by, { c: rampAt('void', 0), h: 0.5 });
      }
    }

    b.deriveNormals({ strength: 0.55, edgeDrop: 1.8 });

    // Creeping moss tendrils growing out of mortar seams & slab corners (matching ref #3)
    const mossAmt = p.moss + (crypt ? 0.2 : 0);
    if (mossAmt > 0) {
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        const mortar = b.heightAt(x, y) < 2.2;
        const nearSeam = x <= 2 || y <= 2 || x === 7 || y === 7 || x === 8 || y === 8;
        const n = fbm(s ^ 0x771, x, y, 3.8);
        const thresh = mossAmt * (mortar ? 0.92 : nearSeam ? 0.58 : 0.22);
        if (n < thresh) {
          const detail = fbm(s ^ 0x993, x, y, 2.4);
          const tone = detail > 0.68 ? 3 : detail > 0.35 ? 2 : 1;
          b.put(x, y, { c: rampAt('moss', tone), h: mortar ? 1.8 : 3.2, n: [0, 0] });
        }
      }
    }

    // Wall-base ambient occlusion shadow so walls feel grounded into the floor
    const ao = p.ao || '';
    if (ao) {
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        let dark = 0;
        if (ao.includes('n')) { if (y === 0) dark += 2; else if (y <= 2) dark += 1; }
        if (ao.includes('w')) { if (x === 0) dark += 1; }
        if (ao.includes('e')) { if (x === TILE - 1) dark += 1; }
        if (ao.includes('s')) { if (y === TILE - 1) dark += 1; }
        if (dark > 0) {
          const o = (y * TILE + x) * 4;
          const cur = (b.color[o] << 16) | (b.color[o + 1] << 8) | b.color[o + 2];
          // Step darker along stone/void without touching bright moss highlights harshly
          const step = dark >= 2 ? rampAt('void', 0) : cur === rampAt('void', 0) ? cur : rampAt('stone', 0);
          b.put(x, y, { c: step, h: b.heightAt(x, y) * 0.6, n: [0, 0.2] });
        }
      }
    }

    return b;
  },
});

registerArt({
  id: 'dungeon.wall',
  kind: 'tile',
  size: { w: TILE, h: TILE },
  params: { face: true, trim: '', mossy: false },
  variants: [
    { face: true },
    { face: true, mossy: true },
    { face: false, trim: '' },
    { face: false, trim: 'nw' },
    { face: false, trim: 'new' },
    { face: false, trim: 'se' },
  ],
  ref: 'refs/locked/dungeon_tiles.png',
  refRect: (p) => (p.face ? [464, 318, 271, 264] : [780, 316, 271, 266]),
  notes: 'Sculpted multi-course ashlar brick wall face with pale carved cornice lip, overhang shadow, weathered blocks, and mossy foot; wall top cap is obsidian slate with a 2 px beveled stone coping rim.',
  bake(p, rng) {
    const b = new PixelBuf(TILE, TILE);
    const s = rng.next();
    if (p.face) {
      // Rows 0-2: pale carved cornice lip + deep overhang shadow (matching ref #5)
      for (let x = 0; x < TILE; x++) {
        const seam = ((x + (s & 3)) & 7) === 0;
        b.put(x, 0, { c: seam ? rampAt('stone', 4) : rampAt('bone', 2), h: 18, n: [0, 0.15] });
        b.put(x, 1, { c: seam ? rampAt('stone', 3) : rampAt('stone', 5), h: 17, n: [0, 0.45] });
        b.put(x, 2, { c: rampAt('void', 0), h: 14, n: [0, 0.7] });
      }
      // Rows 3-14: 3 sculpted ashlar brick courses (4 px tall each)
      for (let y = 3; y < TILE - 1; y++) {
        const ly = y - 3;
        const course = Math.floor(ly / 4);
        const rowIn = ly % 4;
        const off = course === 1 ? 4 : course === 2 ? 2 : 0;
        const up = TILE - y;
        for (let x = 0; x < TILE; x++) {
          const bx = x + off;
          const bIdx = bx >> 3;
          const colIn = bx & 7;
          const hMortar = rowIn === 3;
          const vMortar = colIn === 7;
          if (hMortar || vMortar) {
            b.put(x, y, { c: rowIn === 3 && course === 2 ? rampAt('void', 0) : rampAt('stone', 0), h: up - 1.2 });
            continue;
          }
          const blockTone = rand01(s, bIdx + course * 11, course) < 0.35 ? 2 : 3;
          const grain = fbm(s ^ 0x317, x, y, 3.0);
          let tone = blockTone;
          let h = up;
          // Top bevel highlight on each brick + bottom recess
          if (rowIn === 0) { tone = Math.min(5, blockTone + 1); h = up + 0.5; }
          else if (colIn === 0) { tone = Math.min(4, blockTone + 1); h = up + 0.2; }
          else if (rowIn === 2) { tone = Math.max(1, blockTone - 1); h = up - 0.3; }
          else if (grain > 0.72) tone = Math.min(5, blockTone + 1);
          else if (grain < 0.24) tone = Math.max(1, blockTone - 1);
          // Subtle base darkening on lowest course
          if (course === 2 && rowIn >= 2) tone = Math.max(1, tone - 1);
          b.put(x, y, { c: rampAt('stone', tone), h });
        }
      }
      // Row 15: dark shadowed baseboard foot
      for (let x = 0; x < TILE; x++) {
        b.put(x, TILE - 1, { c: rand01(s, x, 99) < 0.5 ? rampAt('void', 0) : rampAt('stone', 0), h: 0.5 });
      }

      b.deriveNormals({ strength: 0.9, edgeDrop: 0 });

      // Moss climbing the baseboard foot (matching ref #5)
      const mossStrength = p.mossy ? 0.75 : (rand01(s, 5, 5) < 0.45 ? 0.38 : 0);
      if (mossStrength > 0) {
        for (let y = 11; y < TILE; y++) for (let x = 0; x < TILE; x++) {
          const factor = (y - 10) / 5;
          if (fbm(s ^ 0x445, x, y, 3.2) < mossStrength * factor) {
            const mt = y >= 14 ? 1 : (fbm(s ^ 0x889, x, y, 2.2) > 0.5 ? 2 : 1);
            b.put(x, y, { c: rampAt('moss', mt), h: TILE - y + 0.2, n: [0, 0.75] });
          }
        }
      }
    } else {
      // Wall top cap: deep obsidian slate with crisp 2 px beveled stone coping trim (matching ref #6)
      b.rect(0, 0, TILE, TILE, (x, y) => {
        const n = fbm(s, x, y, 5.5);
        return { c: n > 0.68 ? rampAt('stone', 0) : rampAt('void', 0), h: 18, n: [0, 0] };
      });
      const t = p.trim || '';
      const seam = (i) => ((i + (s & 3)) & 7) === 0;
      for (let i = 0; i < TILE; i++) {
        if (t.includes('n')) {
          b.put(i, 0, { c: seam(i) ? rampAt('stone', 3) : rampAt('bone', 2), h: 18.5, n: [0, -0.55] });
          b.put(i, 1, { c: rampAt('stone', 4), h: 18.2, n: [0, -0.25] });
          b.put(i, 2, { c: rampAt('stone', 1), h: 18, n: [0, 0] });
        }
        if (t.includes('s')) {
          b.put(i, TILE - 1, { c: seam(i) ? rampAt('stone', 3) : rampAt('stone', 5), h: 18.5, n: [0, 0.55] });
          b.put(i, TILE - 2, { c: rampAt('stone', 2), h: 18.2, n: [0, 0.2] });
        }
        if (t.includes('w')) {
          b.put(0, i, { c: seam(i) ? rampAt('stone', 3) : rampAt('bone', 1), h: 18.5, n: [-0.55, 0] });
          b.put(1, i, { c: rampAt('stone', 3), h: 18.2, n: [-0.25, 0] });
          b.put(2, i, { c: rampAt('stone', 1), h: 18, n: [0, 0] });
        }
        if (t.includes('e')) {
          b.put(TILE - 1, i, { c: seam(i) ? rampAt('stone', 2) : rampAt('stone', 4), h: 18.5, n: [0.55, 0] });
          b.put(TILE - 2, i, { c: rampAt('stone', 2), h: 18.2, n: [0.25, 0] });
        }
      }
    }
    return b;
  },
});

registerArt({
  id: 'dungeon.stairs',
  kind: 'tile',
  size: { w: 32, h: 32 },
  notes: 'Grand carved stone stairwell descending into blackness, framed with beveled masonry and glowing inscribed arcane teal runes. Matched to dungeon_tiles.png #7.',
  ref: 'refs/locked/dungeon_tiles.png',
  refRect: [149, 613, 271, 267],
  bake(p, rng) {
    const b = new PixelBuf(32, 32);
    const s = rng.next();
    // Outer beveled carved stone border (5 px thick frame)
    b.rect(0, 0, 32, 32, (x, y) => {
      const outerEdge = x === 0 || y === 0;
      const outerBot = x === 31 || y === 31;
      const n = fbm(s, x, y, 4);
      const t = outerEdge ? 4 : outerBot ? 1 : (n > 0.65 ? 3 : 2);
      return { c: rampAt('stone', t), h: outerEdge ? 5.2 : 4.6 };
    });
    // Inner coping lip around the stairwell shaft (x,y in 5..26)
    b.rect(5, 5, 22, 22, { c: rampAt('void', 0), h: 0 });
    for (let i = 5; i <= 26; i++) {
      b.put(i, 5, { c: rampAt('stone', 1), h: 4 });
      b.put(i, 26, { c: rampAt('stone', 4), h: 4.5 });
      b.put(5, i, { c: rampAt('stone', 1), h: 4 });
      b.put(26, i, { c: rampAt('stone', 4), h: 4.5 });
    }
    // Deep recessed stairwell pit (6..25): stone side walls + 5 descending steps into obsidian abyss
    for (let y = 6; y <= 25; y++) {
      // Side inner walls inside pit
      b.put(6, y, { c: rampAt('stone', y > 16 ? 2 : 1), h: 3.2, n: [0.7, 0] });
      b.put(7, y, { c: rampAt('stone', y > 18 ? 1 : 0), h: 2.2, n: [0.6, 0] });
      b.put(25, y, { c: rampAt('stone', y > 16 ? 3 : 1), h: 3.2, n: [-0.7, 0] });
      b.put(24, y, { c: rampAt('stone', y > 18 ? 2 : 0), h: 2.2, n: [-0.6, 0] });
    }
    // Descending steps (bottom = highest, top = deepest black abyss)
    const steps = [
      { y: 22, h: 4, top: 4, face: 2, ht: 3.2 },
      { y: 18, h: 4, top: 3, face: 1, ht: 2.4 },
      { y: 14, h: 4, top: 2, face: 0, ht: 1.6 },
      { y: 10, h: 4, top: 1, face: 0, ht: 0.8 },
      { y: 6,  h: 4, top: 0, face: 0, ht: 0.2 },
    ];
    for (const st of steps) {
      b.rect(8, st.y, 16, st.h, (x, y) => {
        const edge = y === st.y;
        const deeper = st.y <= 10;
        return {
          c: deeper ? (edge && st.y === 10 ? rampAt('stone', 0) : rampAt('void', 0)) : rampAt('stone', edge ? st.top : st.face),
          h: st.ht + (edge ? 0.4 : 0),
        };
      });
    }
    b.deriveNormals({ strength: 0.65 });

    // Glowing arcane runes carved into the 4 stone borders (distinct 2x3 glyphs!)
    const runeGlyphs = [
      [[0,0],[1,0],[0,1],[0,2],[1,2]],
      [[0,0],[1,0],[1,1],[0,2]],
      [[0,0],[0,1],[1,1],[0,2],[1,0]],
      [[1,0],[0,1],[1,1],[1,2]],
    ];
    const putRune = (rx, ry, idx) => {
      const g = runeGlyphs[idx % runeGlyphs.length];
      for (const [dx, dy] of g) {
        const bright = (dx + dy) === 1;
        b.put(rx + dx, ry + dy, { c: rampAt('arcane', bright ? 4 : 3), h: 4.8, e: bright ? 0.58 : 0.42, n: [0, 0] });
      }
    };
    for (let k = 0; k < 6; k++) {
      putRune(4 + k * 4, 1, k);
      putRune(4 + k * 4, 28, k + 2);
      putRune(1, 5 + k * 4, k + 1);
      putRune(29, 5 + k * 4, k + 3);
    }
    // Corner arcane anchors
    for (const [cx, cy] of [[2, 2], [29, 2], [2, 29], [29, 29]]) {
      b.put(cx, cy, { c: rampAt('arcane', 4), h: 5, e: 0.62, n: [0, 0] });
    }
    return b;
  },
  light: () => ({ dx: 16, dy: 16, z: 24, radius: 92, color: 0x4de6cf, intensity: 1.55, flicker: 0.08 }),
});

registerArt({
  id: 'dungeon.carpet',
  kind: 'decal',
  size: { w: TILE, h: TILE },
  params: { edges: 'lr', medallion: true },
  variants: [
    { edges: 'lr', medallion: true },
    { edges: 'lrb', medallion: false },
    { edges: 'lrt', medallion: false },
    { edges: 'tb', medallion: true },
  ],
  ref: 'refs/locked/dungeon_tiles.png',
  refRect: [465, 611, 270, 269],
  notes: 'Worn crimson-and-gold woven royal dungeon runner with gold double trim, central embroidered diamond motif, and tattered frayed fringe.',
  bake(p, rng) {
    const b = new PixelBuf(TILE, TILE);
    const s = rng.next();
    const e = p.edges || '';
    const x0 = e.includes('l') ? 1 : 0, x1 = e.includes('r') ? TILE - 2 : TILE - 1;
    const y0 = e.includes('t') ? 1 : 0, y1 = e.includes('b') ? TILE - 2 : TILE - 1;

    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      // Tattered jagged hem on top/bottom ends
      if (e.includes('b') && y >= TILE - 3 && rand01(s, x, 19) < (y === TILE - 2 ? 0.45 : 0.15)) continue;
      if (e.includes('t') && y <= 2 && rand01(s, x, 23) < (y === 1 ? 0.45 : 0.15)) continue;
      const weave = fbm(s, x, y, 4.5);
      let c = rampAt('blood', weave > 0.65 ? 2 : weave < 0.25 ? 0 : 1);
      let h = 3.6;

      // Double gold woven border along exposed sides
      const onOuter = (e.includes('l') && x === x0) || (e.includes('r') && x === x1)
        || (e.includes('t') && y === y0) || (e.includes('b') && y === y1);
      const onGold = (e.includes('l') && x === x0 + 1) || (e.includes('r') && x === x1 - 1)
        || (e.includes('t') && y === y0 + 1) || (e.includes('b') && y === y1 - 1);
      const onInnerGold = (e.includes('l') && x === x0 + 3) || (e.includes('r') && x === x1 - 3)
        || (e.includes('t') && y === y0 + 3) || (e.includes('b') && y === y1 - 3);

      if (onOuter) { c = rampAt('blood', 0); h = 3.3; }
      else if (onGold) { c = rampAt('gold', (x + y) % 2 === 0 ? 2 : 1); h = 3.8; }
      else if (onInnerGold && ((x + y) % 2 === 0)) { c = rampAt('gold', 1); h = 3.7; }

      b.put(x, y, { c, h, n: [0, 0] });
    }
    // Central embroidered gold diamond medallion
    if (p.medallion) {
      const cx = 7.5, cy = 7.5;
      for (let y = 4; y <= 11; y++) for (let x = 4; x <= 11; x++) {
        const d = Math.abs(x - cx) + Math.abs(y - cy);
        if (Math.abs(d - 3) < 0.65) b.put(x, y, { c: rampAt('gold', 2), h: 3.9, n: [0, 0] });
        else if (d < 1.2) b.put(x, y, { c: rampAt('gold', 1), h: 3.9, n: [0, 0] });
      }
    }
    // Golden frayed tassels on bottom edge
    if (e.includes('b')) {
      for (let x = x0 + 1; x <= x1 - 1; x += 2) {
        if (b.covered(x, TILE - 3)) b.put(x, TILE - 2, { c: rampAt('gold', 1), h: 3.4, n: [0, 0] });
      }
    }
    return b;
  },
});

registerArt({
  id: 'dungeon.grate',
  kind: 'decal',
  size: { w: TILE, h: TILE },
  params: { mossy: true },
  variants: [{ mossy: true }, { mossy: false }],
  ref: 'refs/locked/dungeon_tiles.png',
  refRect: [780, 613, 271, 267],
  notes: 'Recessed wrought-iron drainage grate set into mossy bevelled stone over a dark abyss.',
  bake(p, rng) {
    const b = new PixelBuf(TILE, TILE);
    const s = rng.next();
    // Stone border ring
    b.rect(1, 1, 14, 14, (x, y) => {
      const edge = x === 1 || y === 1;
      const bot = x === 14 || y === 14;
      return { c: rampAt('stone', edge ? 3 : bot ? 1 : 2), h: 3.4 };
    });
    // Iron frame
    b.rect(3, 3, 10, 10, (x, y) => ({ c: rampAt('iron', (x === 3 || y === 3) ? 3 : 1), h: 2.6 }));
    // Dark drainage pit
    b.rect(4, 4, 8, 8, { c: rampAt('void', 0), h: 0.2, n: [0, 0] });
    // Vertical forged-iron bars with upper glint
    for (const bx of [5, 7, 9, 11]) {
      for (let y = 4; y < 12; y++) {
        b.put(bx, y, { c: rampAt('iron', y === 4 ? 3 : y > 9 ? 1 : 2), h: 2.2, n: [0, 0.2] });
      }
    }
    b.deriveNormals({ strength: 0.55 });
    if (p.mossy) {
      for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) {
        if (x >= 4 && x <= 11 && y >= 4 && y <= 11) continue;
        if (fbm(s ^ 0x511, x, y, 2.8) < 0.42) b.put(x, y, { c: rampAt('moss', rand01(s, x, y) < 0.5 ? 1 : 2), h: 3.3, n: [0, 0] });
      }
    }
    return b;
  },
});

registerArt({
  id: 'dungeon.spikes',
  kind: 'decal',
  size: { w: TILE, h: TILE },
  params: { state: 'retracted' },
  variants: [{ state: 'retracted' }, { state: 'primed' }, { state: 'extended' }],
  notes: 'Retracting dungeon floor spike trap: recessed iron plate with 4 spike holes; glinting primed tips warn before snapping into bloody steel spikes.',
  bake(p) {
    const b = new PixelBuf(TILE, TILE);
    // Beveled dark iron plate set into floor
    b.rect(1, 1, 14, 14, (x, y) => {
      const border = x === 1 || y === 1 || x === 14 || y === 14;
      const hi = x === 2 || y === 2;
      return { c: rampAt('iron', border ? 0 : hi ? 2 : 1), h: border ? 2.0 : 2.6 };
    });
    // Corner rivets
    for (const [rx, ry] of [[3, 3], [12, 3], [3, 12], [12, 12]]) {
      b.put(rx, ry, { c: rampAt('iron', 3), h: 3.2 });
    }
    const holes = [[5, 5], [10, 5], [5, 10], [10, 10]];
    for (const [hx, hy] of holes) {
      b.rect(hx - 1, hy - 1, 3, 3, { c: rampAt('void', 0), h: 0.5 });
      if (p.state === 'primed') {
        b.put(hx, hy, { c: rampAt('iron', 4), h: 4.5, e: 0.25 });
        b.put(hx, hy - 1, { c: rampAt('blood', 3), h: 5.5, e: 0.55 });
      } else if (p.state === 'extended') {
        // Tall gleaming steel spikes projecting upward in 3/4 view
        b.put(hx - 1, hy, { c: rampAt('iron', 2), h: 5 });
        b.put(hx, hy, { c: rampAt('iron', 3), h: 6 });
        b.put(hx + 1, hy, { c: rampAt('iron', 1), h: 5 });
        b.put(hx - 1, hy - 1, { c: rampAt('iron', 3), h: 7.5 });
        b.put(hx, hy - 1, { c: rampAt('iron', 4), h: 8.5 });
        b.put(hx + 1, hy - 1, { c: rampAt('iron', 2), h: 7 });
        b.put(hx, hy - 2, { c: rampAt('iron', 4), h: 10 });
        b.put(hx, hy - 3, { c: rampAt('blood', 3), h: 11.5, e: 0.25 });
        b.put(hx, hy - 4, { c: rampAt('ember', 6), h: 12.5, e: 0.35 });
      }
    }
    b.deriveNormals({ strength: 0.75 });
    return b;
  },
});
