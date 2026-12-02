// Copied from pixel-arpg-starter/src/art/pieces/dungeon/tiles.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf } from './pixelbuf.js';
import { rampAt } from './palette.js';
import { rand01, fbm, hashInts } from './rng.js';

// Floor and wall tiles, 16x16. The bake seeds each tile from the floor seed and its
// grid position, so neighbouring tiles differ but a seed always rebuilds the same floor.
//
// Three-quarter-view walls: a wall cell with floor to its south shows its FACE (an
// upright wall, normals toward the viewer); every other wall cell shows its CAP (the top
// of the wall, seen from above), with a lit trim on edges that meet open floor.
//
// Styles that must run on across tiles (crypt slabs span 2x2 tiles, cave earth, shrine
// inlay, cave walls) paint from WORLD coordinates: the bake passes the tile's own tx, ty
// and a region number, and every noise is sampled at (tx*16 + x, ty*16 + y) with a seed
// from the region, never from the per-tile rng. Their normals are derived on an 18x18
// buffer that includes one pixel of each neighbour, so the bevels at a tile edge match
// the tile next to it exactly and no seam shows.

export const TILE = 16;

const stone = (i) => rampAt('stone', i);
const earth = (i) => rampAt('earth', i);
/** seed for world-anchored noise: the same for every tile of one region */
const regionSeed = (region, salt) => hashInts(0x7e6109, region | 0, salt);
/**
 * World origin of this tile in pixels. When the bake passes no tx / ty, fall back to an
 * offset drawn from the tile's own seed: every tile then differs (no repeated stamp), at
 * the cost of seams, so the world-anchored styles want tx, ty passed. `stamp` instead
 * falls back to tile (0, 0) everywhere: crypt slabs cut at random read as broken
 * fragments, while the same top-left quadrant on every tile still reads as a slab grid.
 */
const origin = (p, s, stamp = false) => (p.tx == null || p.ty == null
  ? (stamp ? [0, 0] : [(4096 + (s & 0xfff)) * TILE, (4096 + ((s >>> 12) & 0xfff)) * TILE])
  : [(p.tx | 0) * TILE, (p.ty | 0) * TILE]);

/**
 * Paint a 16x16 tile from a world-space function, with normals that agree across tiles.
 * `at(wx, wy, x, y)` returns a spec for world pixel (wx, wy); x, y are tile-local and may
 * be -1 or 16 for the one-pixel margin. `local(P)` may paint extra tile-local detail
 * (cracks) onto the padded buffer, offset by one, before normals are derived.
 */
function worldTile(ox, oy, at, strength, local) {
  const P = new PixelBuf(TILE + 2, TILE + 2);
  for (let y = -1; y <= TILE; y++) for (let x = -1; x <= TILE; x++) P.put(x + 1, y + 1, at(ox + x, oy + y, x, y));
  if (local) local(P);
  P.deriveNormals({ strength, edgeDrop: 0 });
  const b = new PixelBuf(TILE, TILE);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const si = (y + 1) * P.w + x + 1, ti = y * TILE + x;
    for (let k = 0; k < 4; k++) { b.color[ti * 4 + k] = P.color[si * 4 + k]; b.data[ti * 4 + k] = P.data[si * 4 + k]; }
    b.hf[ti] = P.hf[si]; b.nlock[ti] = 1;
  }
  return b;
}

/** a jagged random-walk crack from the top edge down, painted before normals so they bevel into it */
function paintCrack(put, rng, depthH) {
  let x = rng.int(4, 11), y = 0;
  while (y < TILE) {
    put(x, y, { c: stone(0), h: depthH });   // a crack is a dark joint, not a hole: floors carry no void black
    y++;
    if (rng.chance(0.45)) x += rng.chance(0.5) ? 1 : -1;
  }
}

// ---- floor styles -------------------------------------------------------------------

/** cold slate flagstones in dark grout, one of four slab layouts per tile */
function floorSlate(p, rng, s) {
  const b = new PixelBuf(TILE, TILE);
  // slabs as rectangles inside the tile; grout runs along the top and left edges so tiles grid up cleanly
  // every slab leaves a 1 px grout gap to its neighbours (row 7, columns 7 / 9)
  const slabs = [
    [[1, 1, 15, 15]],
    [[1, 1, 15, 6], [1, 8, 15, 8]],
    [[1, 1, 6, 6], [8, 1, 8, 6], [1, 8, 8, 8], [10, 8, 6, 8]],
    [[1, 1, 8, 15], [10, 1, 6, 15]],
  ][((p.layout | 0) % 4 + 4) % 4];
  // grout: one solid dark line, a shade lighter than void so it reads as a joint, not a hole
  b.rect(0, 0, TILE, TILE, { c: stone(0), h: 0, n: [0, 0] });   // flat, so lighting never breaks the line into dither
  slabs.forEach(([sx, sy, sw, sh], k) => {
    const tone = rand01(s, sx, sy) < 0.5 ? 1 : 2;
    // one chipped corner on some slabs breaks the ruled-grid look
    const chip = rand01(s, k, 9) < 0.45 ? Math.floor(rand01(s, k, 10) * 4) : -1;
    b.rect(sx, sy, sw, sh, (x, y) => {
      const cx = x === sx ? 0 : x === sx + sw - 1 ? 1 : -1, cy = y === sy ? 0 : y === sy + sh - 1 ? 1 : -1;
      if (chip >= 0 && cx >= 0 && cy >= 0 && cx + cy * 2 === chip) return { c: stone(0), h: 1, n: [0, 0] };
      // texture in clusters: a broad light patch and a broad dark patch per slab, nothing smaller than ~3 px
      const n = fbm(s, x, y, 6), d = fbm(s ^ 0x2f, x, y, 4);
      let t = tone + (n > 0.66 ? 1 : 0) - (d < 0.26 ? 1 : 0);
      // a worn, slightly paler band along the slab's lit (top) edge; never more than one step over the slab
      if (y === sy && x > sx && t <= tone) t = tone + 1;
      return { c: stone(t), h: 3 };
    });
  });
  if (p.crack) paintCrack((x, y, spec) => { if (b.inside(x, y) && b.hf[y * TILE + x] > 2) b.put(x, y, spec); }, rng, 1);
  b.deriveNormals({ strength: 0.4, edgeDrop: 1.5 });
  return b;
}

/** big dressed crypt slabs, 32x32 (2x2 tiles), with an engraved border and a worn central inlay */
function floorCrypt(p, rng, s, ox, oy) {
  const rs = regionSeed(p.region, 1);
  const at = (wx, wy) => {
    const sx = Math.floor(wx / 32), sy = Math.floor(wy / 32);
    const u = wx - sx * 32, v = wy - sy * 32;
    // joints between slabs: the darkest stone, one step under the slab (never void: floors stay calm)
    if (u === 0 || v === 0) return { c: stone(0), h: 1, n: [0, 0] };
    const tone = rand01(rs, sx, sy) < 0.7 ? 1 : 2;   // darker than slate: mostly the second-darkest stone
    const motif = Math.floor(rand01(rs ^ 0x11, sx, sy) * 3);   // 0 plain border, 1 border + diamond, 2 border + ring
    // engraved border, inset 3 px, and the motif: a shallow cut one step under the slab
    const cut = { c: stone(tone - 1), h: 2.4, n: [0, 0] };
    const bu = u === 3 || u === 29, bv = v === 3 || v === 29;
    if ((bu && v >= 3 && v <= 29) || (bv && u >= 3 && u <= 29)) return cut;
    const du = Math.abs(u - 16), dv = Math.abs(v - 16);
    if (motif === 1 && du + dv === 6) return cut;
    if (motif === 2 && Math.abs(Math.hypot(u - 16, v - 16) - 5.5) < 0.6) return cut;
    // wear: the middle of the slab is polished a step paler, in one soft patch
    const wear = fbm(rs ^ 0x33, wx, wy, 7);
    const damp = fbm(rs ^ 0x44, wx, wy, 9);
    let t = tone;
    if (wear > 0.72 && du < 9 && dv < 9 && t < 2) t++;
    else if (damp < 0.34) t--;   // cold damp patches sink one step
    return { c: stone(t), h: 3 };
  };
  return worldTile(ox, oy, at, 0.4, p.crack ? (P) => paintCrack((x, y, spec) => {
    if (P.inside(x + 1, y + 1) && P.hf[(y + 1) * P.w + x + 1] > 2) P.put(x + 1, y + 1, spec);
  }, rng, 1) : null);
}

/** rough packed earth with embedded pebbles, darker damp patches and flat rock outcrops; no grid */
function floorCave(p, rng, s, ox, oy) {
  const rs = regionSeed(p.region, 2);
  // pebbles live on a 6 px world grid; each cell may hold one, so they cross tile edges cleanly
  const pebble = (wx, wy) => {
    const cx0 = Math.floor(wx / 6), cy0 = Math.floor(wy / 6);
    let hit = null, shade = false;
    for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
      if (rand01(rs ^ 0x51, cx, cy) > 0.075) continue;
      const px = cx * 6 + 1 + rand01(rs ^ 0x52, cx, cy) * 4, py = cy * 6 + 1 + rand01(rs ^ 0x53, cx, cy) * 4;
      const rx = 1.3 + rand01(rs ^ 0x54, cx, cy) * 1.0, ry = rx * 0.72;
      const dx = (wx + 0.5 - px) / rx, dy = (wy + 0.5 - py) / ry;
      const d = dx * dx + dy * dy;
      if (d <= 1) hit = { top: dy < -0.2, rim: d > 0.55, t: rand01(rs ^ 0x55, cx, cy) < 0.6 ? 1 : 2, warm: rand01(rs ^ 0x56, cx, cy) < 0.4, dome: 1 - d };
      else {
        // shadow just below-right of the pebble (light comes from the upper left)
        const sx = (wx - 0.5 - px) / rx, sy = (wy - 0.5 - py) / ry;
        if (sx * sx + sy * sy <= 1) shade = true;
      }
    }
    return hit ?? (shade ? 'shade' : null);
  };
  const at = (wx, wy) => {
    const lump = fbm(rs ^ 0x61, wx, wy, 8);
    const base = 2 + lump * 1.4;
    const peb = pebble(wx, wy);
    if (peb && peb !== 'shade') {
      // most pebbles are cold grey stone; some are the same sandstone as the earth, a step paler.
      // Kept to stone 0-3 / earth 1-2 so the scatter never competes with a rat in the dirt.
      const t = peb.t + (peb.top ? 1 : 0) - (peb.rim && !peb.top ? 1 : 0);
      return { c: peb.warm ? earth(Math.min(2, Math.max(1, t))) : stone(t), h: base + 1 + peb.dome * 1.5 };
    }
    // flat rock showing through the earth: cold stone in large patches
    // its upper edge catches the light and its lower edge drops into a dark seam
    const rock = fbm(rs ^ 0x62, wx, wy, 9);
    if (rock > 0.79) {
      const above = fbm(rs ^ 0x62, wx, wy - 1, 9) <= 0.79, below = fbm(rs ^ 0x62, wx, wy + 1, 9) <= 0.79;
      return { c: below ? stone(0) : above ? stone(2) : stone(1), h: base + 0.8 };
    }
    if (peb === 'shade') return { c: earth(0), h: base };
    // two tones carry the floor in broad patches: dark earth and a cold grey-brown silt (stone 1),
    // a step below where it used to sit so the rats and the brute stand clear of it; dry dust is
    // the rare light extreme, damp hollows the dark one
    const tone = fbm(rs ^ 0x63, wx, wy, 14), damp = fbm(rs ^ 0x64, wx, wy, 16);
    if (damp < 0.2) return { c: earth(0), h: base };
    if (tone > 0.82) return { c: earth(2), h: base };
    const silt = fbm(rs ^ 0x65, wx, wy, 12) < 0.3;
    return { c: silt ? stone(1) : earth(1), h: base };
  };
  return worldTile(ox, oy, at, 0.6, p.crack ? (P) => paintCrack((x, y, spec) => P.put(x + 1, y + 1, { ...spec, c: earth(0) }), rng, 1) : null);
}

/** a polished shrine floor: a diamond checker of two stone tones parted by thin cool-grey inlay lines */
function floorShrine(p, rng, s, ox, oy) {
  const rs = regionSeed(p.region, 3);
  const at = (wx, wy) => {
    const lx = ((wx % 16) + 16) % 16, ly = ((wy % 16) + 16) % 16;
    const d = Math.abs(lx - 7.5) + Math.abs(ly - 7.5);   // 1..15 in whole steps; 8 is the diamond's edge
    // inlay: worn pewter, one step over the paler diamond (teal belongs to the hero, not the floor)
    if (d === 8) return { c: stone(3), h: 3, n: [0, 0] };
    const inner = d < 8;
    // every other inner diamond carries a small dull brass stud: a 32 px rhythm over the 16 px checker
    if (inner && d <= 1 && ((Math.floor(wx / 16) + Math.floor(wy / 16)) & 1) === 0) return { c: earth(3), h: 3, n: [0, 0] };
    const wear = fbm(rs ^ 0x71, wx, wy, 8);
    // the checker sits at stone 1-2 like the other floors, so actors stand a step or two above it
    let t = inner ? 2 : 1;
    if (wear < 0.27) t--;
    return { c: stone(t), h: 3 };
  };
  return worldTile(ox, oy, at, 0.5, p.crack ? (P) => paintCrack((x, y, spec) => P.put(x + 1, y + 1, spec), rng, 1.5) : null);
}

/**
 * storeroom boards: dark wooden planks laid east-west in long runs across tiles, 4 px wide
 * (3 px of wood and a 1 px seam one step under the board), each board its own tone, with end joints staggered row to
 * row, a few iron nail heads at the joints and paler worn patches where feet go
 */
function floorPlanks(p, rng, s, ox, oy) {
  const rs = regionSeed(p.region, 5);
  const board = (wx, wy) => {
    const row = Math.floor(wy / 4);
    const len = 24 + Math.floor(rand01(rs, row, 1) * 3) * 8;   // 24, 32 or 40 px
    const off = Math.floor(rand01(rs, row, 2) * len);
    const k = Math.floor((wx + off) / len), u = wx + off - k * len;
    return { row, k, u, len, v: wy - row * 4 };
  };
  const at = (wx, wy) => {
    const B = board(wx, wy);
    // dark boards 62% of the time (was 55%): that holds the floor's average value where it was
    // before the seams were lifted
    const tone = rand01(rs ^ 0x21, B.row, B.k) < 0.62 ? 1 : 2;
    // seams: exactly one step under their own board, never two. A flat earth 0 grid on every
    // board drew dark lines at the value of a gnawer's shadow side and outline, so rats walking
    // over the boards broke up; one step keeps the boards reading as boards and stays quiet
    if (B.v === 3 || B.u === 0) return { c: earth(tone - 1), h: 2, n: [0, 0] };
    // grain: long thin streaks along the board, in clusters several px long, kept off the
    // board's bottom row so a streak never merges into the seam under it
    const grain = tone === 2 && B.v < 2 && fbm(rs ^ 0x22, wx * 0.3, wy * 2, 3) < 0.3 ? -1 : 0;
    // worn: broad paler patches, at most one step over the board
    const worn = fbm(rs ^ 0x23, wx, wy, 11) > 0.74 && tone === 1 ? 1 : 0;
    // nails: a pair of iron heads 1 px in from some end joints, on the board's two wood rows
    if ((B.u === 1 || B.u === B.len - 1) && B.v === 1 && rand01(rs ^ 0x24, B.row, B.k + (B.u === 1 ? 0 : 1)) < 0.6) return { c: stone(2), h: 3.4 };
    return { c: earth(Math.max(0, tone + grain + worn)), h: 3 };
  };
  return worldTile(ox, oy, at, 0.45, p.crack ? (P) => paintCrack((x, y, spec) => P.put(x + 1, y + 1, { ...spec, c: earth(0) }), rng, 1) : null);
}

const FLOOR = { slate: floorSlate, crypt: floorCrypt, cave: floorCave, shrine: floorShrine, planks: floorPlanks };

registerArt({
  id: 'dungeon.floor',
  kind: 'tile',
  size: { w: TILE, h: TILE },
  params: { style: 'slate', layout: 0, moss: 0, crack: false, tx: null, ty: null, region: 0 },
  variants: [
    { layout: 0 }, { layout: 1 }, { layout: 2, moss: 0.6 }, { layout: 3, crack: true },
    { style: 'crypt', tx: 0, ty: 0 }, { style: 'crypt', tx: 1, ty: 1, crack: true },
    { style: 'cave', tx: 0, ty: 0 }, { style: 'cave', tx: 1, ty: 0, moss: 0.6 },
    { style: 'shrine', tx: 0, ty: 0 }, { style: 'shrine', tx: 1, ty: 0, crack: true, moss: 0.4 },
    { style: 'planks', tx: 0, ty: 0 }, { style: 'planks', tx: 1, ty: 0, crack: true },
  ],
  ref: 'refs/locked/dungeon_tiles.png',
  refRect: (p) => ({ slate: [0, 0, 64, 64], crypt: [128, 0, 64, 64], cave: [192, 0, 64, 64], shrine: [256, 0, 64, 64], planks: [320, 0, 64, 64] })[p.style] ?? [0, 0, 64, 64],
  notes: 'Placeholder until the dungeon tile sheet is locked. Match per style: slab size and rhythm (slate 1-4 slabs per tile; crypt one 2x2-tile slab with an engraved border), grout darkness, how much texture a slab carries, where moss gathers; cave: pebble size and density, how much rock shows through; shrine: diamond size, inlay line colour; planks: board width, run length, seam darkness, nail spacing. tx, ty, region anchor crypt/cave/shrine/planks to the world so they run on across tiles.',
  bake(p, rng) {
    const s = rng.next();
    const [wx0, wy0] = origin(p, s, p.style === 'crypt');
    const b = (FLOOR[p.style] ?? floorSlate)(p, rng, s, wx0, wy0);
    if (p.moss > 0) {
      // slate tiles are self-contained; the other styles run on across tiles, so their moss does too
      const world = p.style !== 'slate';
      const ms = world ? regionSeed(p.region, 9) : s;
      const ox = world ? wx0 : 0, oy = world ? wy0 : 0;
      // decide every pixel first (grout, grooves and cracks hold moss first), then paint
      const grow = new Uint8Array(TILE * TILE);
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        const low = b.hf[y * TILE + x] < 2.5;
        grow[y * TILE + x] = fbm(ms ^ 0x77, ox + x, oy + y, 4) < p.moss * (low ? 0.85 : 0.45) ? 1 : 0;
      }
      const g = (x, y) => x >= 0 && y >= 0 && x < TILE && y < TILE && grow[y * TILE + x];
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        // a moss pixel needs a neighbour that grows too: patches, never lone 1 px dots
        if (g(x, y) && (g(x - 1, y) || g(x + 1, y) || g(x, y - 1) || g(x, y + 1))) {
          b.put(x, y, { c: rampAt('moss', fbm(ms ^ 0x99, ox + x, oy + y, 3) < 0.5 ? 1 : 2), h: 2 });
        }
      }
    }
    return b;
  },
});

// ---- walls --------------------------------------------------------------------------

/**
 * A wall face's vertical extent. `tier` stacks two face tiles into one taller wall:
 * 'single' (one tile: lip on top, dark foot at the bottom), 'upper' (the top tile of a two-tile
 * wall: lip, no foot) and 'lower' (the bottom tile: no lip, foot). Y is the row counted from the
 * top of the whole wall, wallH its height, so the bricks and the height field run on from the
 * upper tile into the lower one with no seam.
 */
const faceRows = (tier) => (tier === 'upper' ? { dy: 0, wallH: 2 * TILE, lip: true, foot: false }
  : tier === 'lower' ? { dy: TILE, wallH: 2 * TILE, lip: false, foot: true }
  : { dy: 0, wallH: TILE, lip: true, foot: true });

/**
 * Wall top (cap): a solid mid-dark stone mass, so a wall reads as a thick block rather than a
 * hairline floating in the void. Where it meets open floor (trim n / e / w) the rim gets a 2 px
 * bevel (the outer pixel catches the light) and, 4-6 px in, a 1 px darker line: the edge of the
 * wall's top course, so a side wall shows a band of solid top along the room.
 * `rim(i, side)` may jitter the inner line (cave rock) by returning 0 or 1.
 */
function capTrim(b, trim, rim) {
  const t = trim || '';
  const sides = [...t].filter((c) => 'new'.includes(c));
  // where each side's band sits: d = distance in from that edge
  const at = (side, i, d) => (side === 'n' ? [i, d] : side === 'w' ? [d, i] : [TILE - 1 - d, i]);
  const nrm = { n: [0, -0.5], w: [-0.5, 0], e: [0.5, 0] };
  // the top course's band (stone 2), then its inner line; bands and lines first, so the
  // bevels of a neighbouring side win at the corners
  for (const side of sides) for (let i = 0; i < TILE; i++) {
    const d = 5 + rim(side, i);
    for (let k = 2; k < d; k++) { const [x, y] = at(side, i, k); b.put(x, y, { c: stone(2), h: 18, n: [0, 0] }); }
  }
  for (const side of sides) for (let i = 0; i < TILE; i++) {
    const [x, y] = at(side, i, 5 + rim(side, i));
    // where another side's band already crosses this line (a corner), keep the band
    if (sides.some((o) => o !== side && (o === 'n' ? y : o === 'w' ? x : TILE - 1 - x) < 5)) continue;
    b.put(x, y, { c: stone(0), h: 17.5, n: [0, 0] });
  }
  for (const side of sides) for (let i = 0; i < TILE; i++) {
    // the outer pixel faces the open floor; the west and north rims face the key light, the east rim turns from it
    const lit = side === 'n' ? 4 : side === 'w' ? 4 : 3;
    let [x, y] = at(side, i, 0);
    b.put(x, y, { c: stone(lit), h: 18, n: nrm[side] });
    [x, y] = at(side, i, 1);
    b.put(x, y, { c: stone(lit - 1), h: 18, n: nrm[side].map((v) => v * 0.5) });
  }
}

function wallBrick(p, rng, s) {
  const b = new PixelBuf(TILE, TILE);
  const [ox, oy] = origin(p, s);
  if (p.face) {
    // brick courses 4 px tall, bricks 8 px long, offset each course; world-anchored, so bricks
    // run on across tiles and a lower tier continues the upper one's courses
    const { dy, wallH, lip, foot } = faceRows(p.tier);
    const bs = regionSeed(p.region, 6);
    const wx0 = ox, wallTop = oy - dy;   // world row of the wall's top edge, shared by both tiers
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const Y = y + dy, wx = wx0 + x;
      const course = Y >> 2, off = course & 1 ? 4 : 0;
      const bx = (wx + off) & 7, by = Y & 3;
      const mortar = by === 3 || bx === 7;
      const up = wallH - Y;
      if (lip && Y < 2) { b.put(x, y, { c: stone(Y === 0 ? 5 : 4), h: up + 1 }); continue; }   // lip of the wall top
      if (foot && Y === wallH - 1) { b.put(x, y, { c: stone(0), h: 0 }); continue; }              // dark foot
      if (mortar) { b.put(x, y, { c: stone(1), h: up - 1 }); continue; }
      const bxId = (wx + off) >> 3;
      const n = rand01(bs, bxId, wallTop + course);
      const grain = fbm(bs ^ 0x31, wx, wallTop + Y, 3);   // flecks in small clusters, not single pixels
      let t = (n < 0.3 ? 2 : 3) + (grain > 0.7 ? 1 : 0);
      // each brick's top row catches the light from above
      if (by === 0 && bx < 6) t = Math.min(t + 1, 4);
      // a few bricks lost a corner
      if (rand01(bs ^ 0x3c, bxId, wallTop + course) < 0.2 && by === 0 && bx === (rand01(bs, bxId, 1) < 0.5 ? 0 : 6)) { b.put(x, y, { c: stone(1), h: up - 1 }); continue; }
      b.put(x, y, { c: stone(t), h: up });
    }
    b.deriveNormals({ strength: 0.9, edgeDrop: 0 });
  } else {
    // wall top: one solid mass of stone 1 with a few broad, soft stone 2 patches; no joints, so
    // it never reads as more floor. The rim (capTrim) gives it its edge and a band of top course.
    const cs = regionSeed(p.region, 7);
    b.rect(0, 0, TILE, TILE, (x, y) => ({ c: stone(fbm(cs ^ 0x41, ox + x, oy + y, 9) > 0.66 ? 2 : 1), h: 18 }));
    capTrim(b, p.trim, () => 0);
  }
  return b;
}

/** cave walls: a face of irregular boulders on earthy strata, and a rough rock cap */
function wallCave(p, rng, s) {
  const [ox, oy] = origin(p, s);
  const rs = regionSeed(p.region, 4);
  if (p.face) {
    const { dy, wallH, lip, foot } = faceRows(p.tier);
    const top = oy - dy;   // world row of the wall's top: both tiers of one wall share its boulders
    const fs = hashInts(rs, top);
    // boulders: nearest of jittered points on a 7x5 grid (worley), cracks where two cells meet
    const cell = (wx, y) => {
      const cx0 = Math.floor(wx / 7), cy0 = Math.floor(y / 5);
      let f1 = Infinity, f2 = Infinity, id = null;
      for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
        const px = cx * 7 + 1 + rand01(fs ^ 0x81, cx, cy) * 5, py = cy * 5 + 1 + rand01(fs ^ 0x82, cx, cy) * 3;
        const d = Math.hypot((wx + 0.5 - px) / 1.25, y + 0.5 - py);
        if (d < f1) { f2 = f1; f1 = d; id = [cx, cy]; } else if (d < f2) f2 = d;
      }
      return { f1, f2, id };
    };
    const lipRows = (wx) => (rand01(fs ^ 0x83, wx >> 1) < 0.35 ? 1 : 2);
    const footTop = (wx) => wallH - (rand01(fs ^ 0x84, wx >> 1) < 0.4 ? 2 : 1);
    const at = (wx, wy, x, yy) => {
      const Y = Math.max(0, Math.min(TILE - 1, yy)) + dy, up = wallH - Y;
      if (lip && Y < lipRows(wx)) return { c: stone(Y === 0 ? 4 : 3), h: up + 1 };
      if (foot && Y >= footTop(wx)) return { c: Y === wallH - 1 ? stone(0) : earth(0), h: Y === wallH - 1 ? 0 : 1 };
      const { f1, f2, id } = cell(wx, Y);
      if (f2 - f1 < 0.8) return { c: stone(0), h: up - 2 };
      // strata: a band of earth runs through the lower half, wobbling along the wall
      const band = wallH - 7 + Math.round(fbm(fs ^ 0x85, wx, 0, 10) * 3 - 1.5);
      const earthy = Math.abs(Y - band) <= 1 && rand01(fs ^ 0x86, id[0], id[1]) < 0.75;
      const tone = rand01(fs ^ 0x87, id[0], id[1]) < 0.5 ? 2 : 3;
      const dome = Math.max(0, 1.6 - f1 * 0.55);   // each boulder bulges, so the key light rounds it
      const lit = fbm(fs ^ 0x88, wx, Y, 3) > 0.72 ? 1 : 0;
      return { c: earthy ? earth(tone - 1 + lit) : stone(tone + lit - (f1 > 2.6 ? 1 : 0)), h: up + dome };
    };
    return worldTile(ox, oy, at, 0.9);
  }
  // cap: rough rock at stone 1-2 with earthy patches and a low lumpy height field
  const at = (wx, wy) => {
    const n = fbm(rs ^ 0x91, wx, wy, 5), e = fbm(rs ^ 0x92, wx, wy, 9);
    return { c: e < 0.28 ? earth(1) : stone(n > 0.58 ? 2 : 1), h: 18 + n * 2 };
  };
  const b = worldTile(ox, oy, at, 0.6);
  // jagged rim: the inner line wanders by a pixel along the rock
  capTrim(b, p.trim, (side, i) => (rand01(rs ^ 0x93, side.charCodeAt(0), side === 'n' ? ox + i : oy + i) < 0.4 ? 1 : 0));
  return b;
}

registerArt({
  id: 'dungeon.wall',
  kind: 'tile',
  size: { w: TILE, h: TILE },
  params: { style: 'brick', face: true, trim: '', tier: 'single', tx: null, ty: null, region: 0 },
  variants: [
    { face: true }, { face: true, tier: 'upper' }, { face: true, tier: 'lower' }, { face: false, trim: '' }, { face: false, trim: 'nw' }, { face: false, trim: 'new' },
    { style: 'cave', face: true, tier: 'upper', tx: 0, ty: 0 }, { style: 'cave', face: true, tier: 'lower', tx: 0, ty: 1 },
    { style: 'cave', face: true, tx: 0, ty: 0 }, { style: 'cave', face: true, tx: 1, ty: 0 }, { style: 'cave', face: false, trim: '', tx: 0, ty: 0 }, { style: 'cave', face: false, trim: 'new', tx: 1, ty: 0 },
  ],
  ref: 'refs/locked/dungeon_tiles.png',
  refRect: (p) => (p.style === 'cave' ? [64, 64, 64, 64] : [64, 0, 64, 64]),
  notes: 'Placeholder until the dungeon tile sheet is locked. Match: brick course height (cave: boulder size and the earth strata), how the wall top reads against the face, trim brightness, how wide the solid top band is. tier stacks two faces into a taller wall: upper (lip, no foot) directly over lower (no lip, foot). Walls read tx, ty, region so bricks and boulders run on across tiles and tiers.',
  bake(p, rng) {
    const s = rng.next();
    return p.style === 'cave' ? wallCave(p, rng, s) : wallBrick(p, rng, s);
  },
});

// ---- stairs -------------------------------------------------------------------------

// A square well with steps descending north into the dark. The sealed form is the same
// well capped by an iron grating and a hexed seal, so the game can swap one for the other.
registerArt({
  id: 'dungeon.stairs',
  kind: 'tile',
  size: { w: 32, h: 32 },
  params: { sealed: false },
  variants: [{ sealed: false }, { sealed: true }],
  notes: 'Exit to the next floor; sealed until the floor is cleared. Placeholder until locked: match step count, the depth falloff into darkness, the rune glow, how the grating and seal read as closed.',
  ref: 'refs/locked/dungeon_tiles.png',
  refRect: (p) => (p.sealed ? [128, 64, 64, 64] : [0, 64, 64, 64]),
  bake(p, rng) {
    const b = new PixelBuf(32, 32);
    const s = rng.next();
    const R0 = 3, R1 = 28;   // the well spans x, y in [R0, R1]
    // rim: dressed stone blocks with a groove that carries the runes
    b.rect(0, 0, 32, 32, (x, y) => {
      const edge = x === 0 || y === 0 || x === 31 || y === 31;
      const n = fbm(s, x, y, 4);
      const t = edge ? 2 : 3 + (n > 0.66 ? 1 : 0) - (n < 0.25 ? 1 : 0);
      return { c: stone(t), h: edge ? 3 : 4 };
    });
    // block joints on the rim
    for (const k of [10, 21]) { for (let i = 0; i < 3; i++) { b.put(k, i, { c: stone(1), h: 3 }); b.put(k, 31 - i, { c: stone(1), h: 3 }); b.put(i, k, { c: stone(1), h: 3 }); b.put(31 - i, k, { c: stone(1), h: 3 }); } }
    // the far (north) inner wall faces the viewer: bricks fading into the dark
    for (let y = R0; y < R0 + 5; y++) for (let x = R0; x <= R1; x++) {
      const mortar = (y - R0) % 3 === 2 || (x + ((y - R0) / 3 | 0) * 3) % 6 === 0;
      const t = y === R0 ? 2 : mortar ? 0 : 1;
      b.put(x, y, { c: y > R0 + 3 ? rampAt('void', 0) : stone(t), h: 4 - (y - R0) * 0.3, n: [0, 0.6] });
    }
    // steps: five treads from the near rim (south) down to the far wall; each nosing catches light,
    // and the tread beyond it lies in its shadow. Depth darkens toward the void.
    const steps = 5, top = R0 + 5, run = (R1 + 1 - top) / steps;
    for (let i = 0; i < steps; i++) {
      const y0 = Math.round(top + i * run), y1 = Math.round(top + (i + 1) * run) - 1;
      const depth = steps - 1 - i;   // 0 = nearest (highest), 4 = deepest
      const lit = [3, 2, 1, 0, -1][depth], h = 3 - depth * 0.6;
      for (let y = y0; y <= y1; y++) for (let x = R0; x <= R1; x++) {
        const nose = y === y1, shade = y === y0;
        const t = lit - (shade ? 1 : 0) + (nose ? 1 : 0);
        const c = t < 0 ? rampAt('void', 0) : stone(t);
        b.put(x, y, { c, h: Math.max(0, h), n: nose ? [0, 0.5] : [0, 0] });
      }
    }
    // the side walls of the well: a wedge on each side that widens with depth
    for (let y = R0; y <= R1; y++) {
      const w = Math.max(0, Math.round((R1 - y) / 8));
      for (let k = 0; k < w; k++) {
        const deep = y < R0 + 10;
        b.put(R0 + k, y, { c: deep ? rampAt('void', 0) : stone(1), h: 3, n: [0.6, 0] });   // faces east, away from the key
        b.put(R1 - k, y, { c: deep ? stone(0) : stone(2), h: 3, n: [-0.6, 0] });           // faces west, toward it
      }
    }
    // the rim's inner lip, lit on the near and left edges
    for (let i = R0 - 1; i <= R1 + 1; i++) { b.put(i, R1 + 1, { c: stone(5), h: 4, n: [0, 0.4] }); b.put(i, R0 - 1, { c: stone(2), h: 4 }); }
    for (let i = R0 - 1; i <= R1 + 1; i++) { b.put(R0 - 1, i, { c: stone(4), h: 4 }); b.put(R1 + 1, i, { c: stone(2), h: 4 }); }
    b.deriveNormals({ strength: 0.6 });

    if (p.sealed) {
      // an iron grating over the well: dark bars with a lit top edge, the stairs dim below
      for (let y = R0; y <= R1; y++) for (let x = R0; x <= R1; x++) {
        const bx = (x - R0) % 5 === 2, by = (y - R0) % 5 === 2;
        if (bx || by) {
          const hi = (by && !bx && (y - R0) % 5 === 2) ? 2 : 1;
          b.put(x, y, { c: stone(bx && by ? 3 : hi), h: 5, n: by && !bx ? [0, -0.3] : bx && !by ? [-0.3, 0] : [0, 0] });
        }
      }
      // the seal: a round plate at the centre, a hex sigil cut into it, faintly alight
      const cx = 16, cy = 16;
      b.ellipse(cx, cy, 6.5, 6.5, (x, y, u, v) => ({ c: stone(v < 0.35 ? 3 : v > 0.75 ? 1 : 2), h: 6 + (1 - Math.hypot(u - 0.5, v - 0.5) * 2) * 1.5 }));
      b.deriveNormals({ strength: 0.6, region: [cx - 7, cy - 7, 14, 14] });
      const glyph = { c: rampAt('hex', 1), h: 6.5, e: 0.2, n: [0, 0] };
      for (let a = 0; a < 24; a++) {
        const t = (a / 24) * Math.PI * 2;
        b.put(Math.floor(cx + Math.cos(t) * 4.5), Math.floor(cy + Math.sin(t) * 4.5), glyph);
      }
      for (let i = -3; i <= 2; i++) { b.put(cx + i, cy - 1, glyph); b.put(cx - 1, cy + i, glyph); }
      b.put(cx - 1, cy - 1, { ...glyph, c: rampAt('hex', 2), e: 0.3 });
    }

    // rune ring: a dark groove runs round the rim and carries small 3x3 glyphs, each picked from
    // a handful of shapes. Sealed: dull violet, barely alight. Open: teal, alive.
    const bright = p.sealed ? { c: rampAt('hex', 1), e: 0.12 } : { c: rampAt('arcane', 3), e: 0.3 };
    const dim = p.sealed ? { c: rampAt('hex', 0), e: 0.06 } : { c: rampAt('arcane', 1), e: 0.18 };
    for (let i = 1; i <= 30; i++) for (const [x, y] of [[i, 1], [i, 30], [1, i], [30, i]]) b.put(x, y, { c: stone(1), h: 3.5, n: [0, 0] });
    const GLYPHS = [0b010111010, 0b101010101, 0b110010011, 0b011110010, 0b111000111, 0b100111001, 0b010101010, 0b001111100];
    const glyph = (gx, gy, k) => {
      const m = GLYPHS[Math.floor(rand01(s, k, 7) * GLYPHS.length)];
      for (let j = 0; j < 9; j++) if (m & (1 << (8 - j))) {
        const spec = (j === 4 || rand01(s, k, j) < 0.6) ? bright : dim;
        b.put(gx + (j % 3) - 1, gy + ((j / 3) | 0) - 1, { c: spec.c, h: 4, e: spec.e, n: [0, 0] });
      }
    };
    let k = 0;
    for (const a of [6, 11, 16, 21, 26]) { glyph(a, 1, k++); glyph(a, 30, k++); glyph(1, a, k++); glyph(30, a, k++); }
    // corner keystones: one brighter rune each
    for (const [x, y] of [[1, 1], [30, 1], [1, 30], [30, 30]]) b.put(x, y, { c: p.sealed ? rampAt('hex', 1) : rampAt('arcane', 4), h: 4, e: p.sealed ? 0.15 : 0.4, n: [0, 0] });
    return b;
  },
  light: (p) => (p.sealed
    ? { dx: 16, dy: 16, radius: 40, color: 0xb04fd0, intensity: 0.6, flicker: 0.05 }
    : { dx: 16, dy: 16, radius: 64, color: 0x5fd0c0, intensity: 1.05, flicker: 0.05 }),
});
