// Copied from pixel-arpg-starter/src/art/pieces/dungeon/decals.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf } from './pixelbuf.js';
import { rampAt } from './palette.js';
import { rand01, fbm } from './rng.js';

// Floor decals: baked flat into the floor layer at their anchor (the bottom centre of the
// buffer), so they cost nothing at draw time. They sit IN the floor: low contrast and no
// heavy outline. Bones stay two steps under a living skeleton (bone 0 lit, stone 4-3 in
// shade) so a pile on the floor never reads as an enemy. Variable-size
// decals keep one buffer size and paint smaller inside it, so the anchor never moves.

const stone = (i) => rampAt('stone', i);
const FLAT = [0, 0];

/** an irregular blob: inside when the ellipse distance is under 1 plus an fbm wobble */
function blobDist(s, x, y, cx, cy, rx, ry, wobble) {
  const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
  return Math.hypot(dx, dy) - (fbm(s, x, y, 3) - 0.5) * wobble;
}

// ---- bones ---------------------------------------------------------------------------

/** old bone, by step: [shade, body, lit]: the darkest bone for anything in the light, cool stone 4 in shade */
const BONE = [() => stone(4), () => rampAt('bone', 0), () => rampAt('bone', 0)];

registerArt({
  id: 'dungeon.bones',
  kind: 'decal',
  size: { w: 16, h: 12 },
  anchor: { x: 8, y: 11 },
  params: { count: 4, skull: true },
  variants: [{ count: 2, skull: false }, { count: 4, skull: true }, { count: 6, skull: true }, { count: 6, skull: false }],
  ref: 'refs/locked/dungeon_decals.png',
  refRect: [0, 0, 64, 48],
  notes: 'Placeholder until the decal sheet is locked. Match: long bones with knobbed ends, rib arcs, the skull\'s size against the bones, how far the scatter spreads.',
  bake(p, rng) {
    const b = new PixelBuf(16, 12);
    const count = Math.max(2, Math.min(6, p.count | 0));
    // a pixel is free when it and its four neighbours are empty, so pieces never touch and merge
    const free = (x, y) => x >= 1 && y >= 1 && x < 15 && y < 11 && [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => !b.covered(x + dx, y + dy));
    // the skull first, so the scatter lies around it
    if (p.skull) {
      const sx = rng.int(2, 9), sy = rng.int(1, 6);
      ['.###.', '#####', '#o#o#', '.#.#.'].forEach((row, j) => [...row].forEach((ch, i) => {
        if (ch === '.') return;
        const x = sx + i, y = sy + j;
        if (ch === 'o') b.put(x, y, { c: stone(0), h: 2 });
        else b.put(x, y, { c: j === 3 ? stone(3) : BONE[j === 0 || (j === 1 && i < 3) ? 2 : i === 4 ? 0 : 1](), h: 4.5 - j * 0.6 });   // the jaw and the right side sink into shade
      }));
    }
    // long bones lie across or along the view (a one-pixel diagonal reads as a dotted chain, not a
    // bone); each has a split knob at both ends, across the shaft
    const DIRS = [[1, 0], [1, 0], [0, 1]];
    for (let k = 0; k < count; k++) {
      const rib = k % 3 === 2;
      for (let tries = 0; tries < 30; tries++) {
        if (rib) {
          // a rib: a short curved arc, one pixel thick
          const cx = rng.range(3, 13), cy = rng.range(3, 8), r = rng.range(2.5, 3.5), a0 = rng.range(0, Math.PI * 2);
          const pts = [];
          for (let t = 0; t <= 5; t++) { const a = a0 + t * 0.42; pts.push([Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * 0.7)]); }
          if (!pts.every(([x, y]) => free(x, y))) continue;
          pts.forEach(([x, y], i) => b.put(x, y, { c: BONE[i < 2 ? 1 : 0](), h: 2 }));
          break;
        }
        const [dx, dy] = rng.pick(DIRS), len = dy ? rng.int(4, 6) : rng.int(5, 8);
        const x0 = rng.int(1, 14), y0 = rng.int(1, 10), x1 = x0 + dx * len, y1 = y0 + dy * len;
        const px = -dy, py = dx;   // across the shaft
        const cells = [];
        for (let i = 1; i < len; i++) cells.push([x0 + dx * i, y0 + dy * i, 'shaft']);
        for (const [ex, ey] of [[x0, y0], [x1, y1]]) cells.push([ex + px, ey + py, 'knobA'], [ex - px, ey - py, 'knobB']);
        if (!cells.every(([x, y]) => free(x, y))) continue;
        for (const [x, y, part] of cells) {
          const lit = part === 'knobA' ? (py < 0 || px < 0) : part === 'knobB' ? !(py < 0 || px < 0) : false;
          b.put(x, y, { c: BONE[part === 'shaft' ? 1 : lit ? 2 : 0](), h: part === 'shaft' ? 2 : 2.6 });
        }
        break;
      }
    }
    b.deriveNormals({ strength: 0.8 });
    // a soft stone shadow on the lower and side edges lifts them off the floor
    b.outline(stone(0), { sides: 'blr', h: 1 });
    return b;
  },
});

// ---- cobweb --------------------------------------------------------------------------

registerArt({
  id: 'dungeon.cobweb',
  kind: 'decal',
  size: { w: 16, h: 16 },
  anchor: { x: 8, y: 15 },
  params: { corner: 'nw' },
  variants: [{ corner: 'nw' }, { corner: 'ne' }],
  ref: 'refs/locked/dungeon_decals.png',
  refRect: (p) => (p.corner === 'ne' ? [128, 0, 64, 64] : [64, 0, 64, 64]),
  notes: 'Placeholder until the decal sheet is locked. A web strung in a room corner; its root sits at the top corner of the buffer, over the foot of the wall. Match: strand count, spiral spacing, how faint it is.',
  bake(p, rng) {
    const b = new PixelBuf(16, 16);
    const flip = p.corner === 'ne';
    const put = (x, y, c) => { const px = flip ? 15 - x : x; if (b.inside(px, y)) b.put(px, y, { c, h: 1, n: FLAT }); };
    // radial strands fan out from the corner
    const angles = [0.1, 0.55, 1.02, 1.47].map((a) => a + rng.range(-0.06, 0.06));
    const lens = angles.map(() => rng.range(11, 15.5));
    // Bresenham, so every strand stays exactly one pixel wide
    const seg = (x0, y0, x1, y1, c) => {
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy, x = x0, y = y0;
      for (;;) { put(x, y, c); if (x === x1 && y === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x += sx; } if (e2 <= dx) { err += dx; y += sy; } }
    };
    angles.forEach((a, i) => seg(0, 0, Math.round(Math.cos(a) * lens[i]), Math.round(Math.sin(a) * lens[i]), stone(4)));
    // the spiral: threads between neighbouring strands, sagging a little toward the corner;
    // a few are broken, so the web looks old
    for (const rr of [6, 11]) {
      for (let i = 0; i + 1 < angles.length; i++) {
        if (rr > Math.min(lens[i], lens[i + 1]) - 0.5 || rng.chance(0.2)) continue;
        const ax = Math.cos(angles[i]) * rr, ay = Math.sin(angles[i]) * rr;
        const bx = Math.cos(angles[i + 1]) * rr, by = Math.sin(angles[i + 1]) * rr;
        // two straight runs through a sagging midpoint: a thread hangs, it does not arc
        const mid = (angles[i] + angles[i + 1]) / 2, sag = rr * 0.12;
        const mx = Math.round((ax + bx) / 2 - Math.cos(mid) * sag), my = Math.round((ay + by) / 2 - Math.sin(mid) * sag);
        seg(Math.round(ax), Math.round(ay), mx, my, stone(3));   // spiral threads fainter than the strands
        seg(mx, my, Math.round(bx), Math.round(by), stone(3));
      }
    }
    // dust caught where the strands meet the corner
    put(0, 0, rampAt('bone', 0)); put(1, 1, stone(5));
    return b;
  },
});

// ---- bloodstain ----------------------------------------------------------------------

const STAIN = { 1: [3.4, 2.4], 2: [5.2, 3.4], 3: [8, 5] };

registerArt({
  id: 'dungeon.bloodstain',
  kind: 'decal',
  size: { w: 20, h: 14 },
  anchor: { x: 10, y: 13 },
  params: { size: 2 },
  variants: [{ size: 1 }, { size: 2 }, { size: 3 }],
  ref: 'refs/locked/dungeon_decals.png',
  refRect: (p) => [192 + ((p.size | 0) - 1) * 48, 0, 48, 40],
  notes: 'Placeholder until the decal sheet is locked. An old dried stain, flat in the floor (height 0, no outline); also stamped at runtime, so it stays a single cheap pass. Match: blob shape, the darker dried rim, splatter spread.',
  bake(p, rng) {
    const W = 20, H = 14, b = new PixelBuf(W, H);
    const [rx, ry] = STAIN[Math.max(1, Math.min(3, p.size | 0))];
    const s = rng.next(), cx = 10 + rng.range(-0.5, 0.5), cy = 7 + rng.range(-0.5, 0.5);
    // a second lobe that runs off to one side, as poured blood does
    const la = rng.range(0, Math.PI * 2), lx = cx + Math.cos(la) * rx * 0.55, ly = cy + Math.sin(la) * ry * 0.55;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = Math.min(blobDist(s, x, y, cx, cy, rx, ry, 0.5), blobDist(s ^ 0x1, x, y, lx, ly, rx * 0.55, ry * 0.55, 0.5));
      if (d >= 1) continue;
      // dried: a darker brown rim, a dark red body, a few slightly wetter clusters in the middle
      const c = d > 0.72 ? rampAt('earth', 0) : d < 0.35 && fbm(s ^ 0x2, x, y, 3) > 0.62 ? rampAt('blood', 1) : rampAt('blood', 0);
      b.put(x, y, { c, h: 0, n: FLAT });
    }
    // splatter: a few dots past the rim, some two pixels long
    const dots = 2 + (p.size | 0) * 2;
    for (let i = 0; i < dots; i++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(1.2, 1.7);
      const x = Math.round(cx + Math.cos(a) * rx * r - 0.5), y = Math.round(cy + Math.sin(a) * ry * r - 0.5);
      if (!b.inside(x, y)) continue;
      b.put(x, y, { c: rampAt('blood', 0), h: 0, n: FLAT });
      if (rng.chance(0.5)) b.put(x + (Math.cos(a) > 0 ? 1 : -1), y, { c: rampAt('earth', 0), h: 0, n: FLAT });
    }
    return b;
  },
});

// ---- rune circle ---------------------------------------------------------------------

/** pixels within half a pixel of an ellipse outline, by its gradient (so the line stays 1 px wide) */
function onEllipse(x, y, cx, cy, rx, ry) {
  const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
  const f = Math.hypot(dx / rx, dy / ry);
  if (f === 0) return false;
  const g = Math.hypot(dx / (rx * rx), dy / (ry * ry)) / f;
  return Math.abs((f - 1) / g) < 0.5;
}

registerArt({
  id: 'dungeon.runecircle',
  kind: 'decal',
  size: { w: 48, h: 32 },
  anchor: { x: 24, y: 31 },
  params: { tone: 'hex' },
  variants: [{ tone: 'hex' }, { tone: 'arcane' }],
  ref: 'refs/locked/dungeon_decals.png',
  refRect: (p) => (p.tone === 'arcane' ? [96, 64, 96, 64] : [0, 64, 96, 64]),
  notes: 'Placeholder until the decal sheet is locked. A summoning circle seen in three-quarter view (1.5:1 ellipse): two outer rings with glyphs between, a star inside, a small ring at the heart. Only the lines glow. Match: ring spacing, glyph density, star shape.',
  bake(p, rng) {
    const W = 48, H = 32, b = new PixelBuf(W, H);
    const s = rng.next();
    const hex = p.tone !== 'arcane';
    const R = hex ? 'hex' : 'arcane';
    const line = { c: rampAt(R, 2), h: 3, e: 0.7, n: FLAT };
    const faint = { c: rampAt(R, hex ? 1 : 1), h: 3, e: 0.6, n: FLAT };
    const glyphC = { c: rampAt(R, 3), h: 3, e: 0.78, n: FLAT };
    const cx = 24, cy = 15.5, RX = 22.5, RY = 15;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      // outer ring with a few worn breaks, inner ring whole, heart ring small
      if (onEllipse(x, y, cx, cy, RX, RY) && fbm(s, x, y, 4) > 0.18) b.put(x, y, line);
      else if (onEllipse(x, y, cx, cy, RX * 0.78, RY * 0.78)) b.put(x, y, line);
      else if (onEllipse(x, y, cx, cy, RX * 0.2, RY * 0.2)) b.put(x, y, faint);
    }
    // the star: a pentagram (hex) or two crossed triangles (arcane) on the inner ring
    const pts = (n, rot, k) => Array.from({ length: n }, (_, i) => {
      const a = rot + (i / n) * Math.PI * 2;
      return [cx - 0.5 + Math.cos(a) * RX * k, cy - 0.5 + Math.sin(a) * RY * k];
    });
    const seg = (a, c) => b.line(Math.round(a[0]), Math.round(a[1]), Math.round(c[0]), Math.round(c[1]), faint);
    if (hex) {
      const v = pts(5, -Math.PI / 2, 0.78);
      for (let i = 0; i < 5; i++) seg(v[i], v[(i + 2) % 5]);
    } else {
      const a = pts(3, -Math.PI / 2, 0.78), c = pts(3, Math.PI / 2, 0.78);
      for (let i = 0; i < 3; i++) { seg(a[i], a[(i + 1) % 3]); seg(c[i], c[(i + 1) % 3]); }
    }
    // glyphs in the band between the rings: small marks, each one of a handful of shapes
    const G = [[[0, 0], [1, 0], [0, 1]], [[0, 0], [0, 1], [1, 1]], [[0, 0], [1, 1]], [[1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0]], [[0, 0], [0, 1]]];
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * Math.PI * 2;
      const gx = Math.round(cx - 1 + Math.cos(a) * RX * 0.89), gy = Math.round(cy - 1 + Math.sin(a) * RY * 0.89);
      for (const [dx, dy] of G[Math.floor(rand01(s, i, 3) * G.length)]) b.put(gx + dx, gy + dy, glyphC);
    }
    // a bright point at each star tip, where the summoning draws its power
    const tips = hex ? pts(5, -Math.PI / 2, 0.78) : [...pts(3, -Math.PI / 2, 0.78), ...pts(3, Math.PI / 2, 0.78)];
    for (const [x, y] of tips) b.put(Math.round(x), Math.round(y), { ...glyphC, c: rampAt(R, 4), e: 0.8 });
    return b;
  },
  light: (p) => ({ dx: 0, dy: -16, z: 8, radius: 72, color: p.tone === 'hex' ? 0xb04fd0 : 0x5fd0c0, intensity: 0.9, flicker: 0.06 }),
});

// ---- grate ---------------------------------------------------------------------------

registerArt({
  id: 'dungeon.grate',
  kind: 'decal',
  size: { w: 16, h: 16 },
  // the bake puts a decal's anchor at (tile x + 8, tile y + 14); y 14 lands this buffer exactly on its tile,
  // so the grate fills the slab inside the tile's grout instead of sitting one row high
  anchor: { x: 8, y: 14 },
  params: {},
  variants: [{}],
  ref: 'refs/locked/dungeon_decals.png',
  refRect: [192, 64, 48, 48],
  notes: 'Placeholder until the decal sheet is locked. An iron drain grate set into a slab: a dark seam, a stone frame, iron slats over a black drain, rust stains. Match: slat count, frame width, how dark the gaps are.',
  bake(p, rng) {
    const b = new PixelBuf(16, 16);
    const s = rng.next();
    // the seam where the grate's frame meets the slab around it
    b.rect(1, 1, 15, 15, { c: stone(0), h: 1, n: FLAT });
    // the frame, two pixels wide
    b.rect(2, 2, 13, 13, (x, y) => ({ c: stone(fbm(s, x, y, 3) > 0.68 ? 4 : 3), h: 3 }));
    // the drain: black, with iron slats across it and one crossbar
    b.rect(4, 4, 9, 9, { c: rampAt('void', 0), h: 0 });
    for (let y = 4; y <= 12; y++) for (let x = 5; x <= 11; x += 2) {
      const rust = fbm(s ^ 0x5, x, y, 3) > 0.66;
      b.put(x, y, { c: rust ? rampAt('earth', 2) : stone(y === 4 ? 3 : 2), h: 2.5 });
    }
    for (let x = 4; x <= 12; x++) b.put(x, 8, { c: fbm(s ^ 0x5, x, 8, 3) > 0.66 ? rampAt('earth', 2) : stone(2), h: 2.6 });
    b.deriveNormals({ strength: 0.6, edgeDrop: 1 });
    // a rust streak that has run from the grate onto its frame
    for (let y = 13; y <= 14; y++) b.put(9, y, { c: rampAt('earth', 1), h: 3 });
    return b;
  },
});

// ---- puddle --------------------------------------------------------------------------

const PUDDLE = { 1: [4, 2.4], 2: [6.4, 3.4], 3: [9, 4.8] };

registerArt({
  id: 'dungeon.puddle',
  kind: 'decal',
  size: { w: 20, h: 12 },
  anchor: { x: 10, y: 11 },
  params: { size: 2 },
  variants: [{ size: 1 }, { size: 2 }, { size: 3 }],
  ref: 'refs/locked/dungeon_decals.png',
  refRect: (p) => [240 + ((p.size | 0) - 1) * 40, 64, 40, 32],
  notes: 'Placeholder until the decal sheet is locked. A shallow dark puddle: flat still water with a pale rim on its far edge and a faint teal reflection. Match: outline wobble, rim brightness, reflection size.',
  bake(p, rng) {
    const W = 20, H = 12, b = new PixelBuf(W, H);
    const [rx, ry] = PUDDLE[Math.max(1, Math.min(3, p.size | 0))];
    const s = rng.next(), cx = 10, cy = 6;
    const inside = (x, y) => blobDist(s, x, y, cx, cy, rx, ry, 0.45) < 1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!inside(x, y)) continue;
      const far = !inside(x, y - 1), near = !inside(x, y + 1);
      // the far bank's edge catches the light; the near edge is wet stone; the middle is deep and dark
      // deep water is the darkest stone; the band just under the far bank mirrors a little teal light
      let c = far ? stone(3) : near || !inside(x - 1, y) || !inside(x + 1, y) ? stone(1) : stone(0);
      if (!far && !near && inside(x, y - 1) && !inside(x, y - 2)) c = rampAt('arcane', 0);
      b.put(x, y, { c, h: 2.5, n: FLAT });
    }
    // a short reflection streak in the upper left of the water
    const ry0 = Math.round(cy - ry * 0.35), rx0 = Math.round(cx - rx * 0.45);
    for (let i = 0; i < Math.max(2, Math.round(rx * 0.5)); i++) if (inside(rx0 + i, ry0) && inside(rx0 + i, ry0 - 1)) b.put(rx0 + i, ry0, { c: rampAt('arcane', i === 0 ? 1 : 0), h: 2.5, n: FLAT });
    return b;
  },
});
