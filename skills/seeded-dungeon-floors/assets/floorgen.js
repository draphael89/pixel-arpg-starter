// Copied from pixel-arpg-starter/src/world/floorgen.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Seeded floor layout: shaped, themed rooms joined by a spanning tree of wide corridors
// (plus a few loops), a start room, sealed stairs in the room farthest from it, props by
// theme and enemies by a danger budget. DOM-free. validateFloor() runs on every floor the
// game builds, not just in tests.
//
// Rooms get a theme (what fills them) and a shape (how their walls run):
//   hall     slate floor, braziers, banners, torches, pillars, urns          rect | octagon | ring
//   crypt    dark dressed slabs, rows of sarcophagi, candles, bones, webs     rect | cross
//   cave     packed earth and rough rock walls, puddles, rubble, no fire      cave (eroded edges)
//   shrine   inlaid floor, an altar, statues, a rune circle                   octagon
//   storage  barrels, crates and urns along the walls (they break), a chest   rect
// A ring room keeps a solid block in its middle to fight around. Every blocking prop is
// placed only if the floor stays connected.

import { createRng, hashInts, fbm } from './rng.js';

export const FLOOR_DEFAULTS = {
  w: 72, h: 54,
  rooms: [9, 13], roomW: [7, 15], roomH: [6, 11],
  margin: 3, corridor: 3, extraLinks: 0.2,
};

export const ROCK = 0, OPEN = 1;

/** each theme's floor tile style; the bake reads this */
export const THEME_FLOOR = { hall: 'slate', crypt: 'crypt', cave: 'cave', shrine: 'shrine', storage: 'planks' };

/** what each enemy costs from a room's danger budget. The world only names enemy types; src/game/enemies.js gives them behaviour */
export const ENEMY_COST = { skeleton: 2, gnawer: 1, hexer: 3, brute: 5 };

/**
 * Squads: who fights together. Each mixes roles so a fight asks the player to choose a
 * target: a shield of melee in front of a caster, rats that flank while skeletons press, a
 * brute soaking hits while a hexer fires from behind it. `min` is the first depth a squad
 * appears at; members are [type, min, max]; `likes` are the themes where it is three times
 * as likely.
 */
export const SQUADS = [
  { name: 'patrol', min: 0, members: [['skeleton', 2, 3]], likes: ['crypt', 'hall'] },
  { name: 'pack', min: 0, members: [['gnawer', 3, 5]], likes: ['cave', 'storage'] },
  { name: 'mixed', min: 1, members: [['skeleton', 1, 2], ['gnawer', 2, 3]], likes: ['hall', 'cave', 'storage'] },
  { name: 'coven', min: 1, members: [['hexer', 1, 2], ['skeleton', 1, 2]], likes: ['shrine', 'crypt'] },
  { name: 'siege', min: 2, members: [['brute', 1, 1], ['hexer', 1, 1]], likes: ['hall', 'cave'] },
  { name: 'warband', min: 3, members: [['brute', 1, 1], ['skeleton', 1, 2], ['gnawer', 2, 3]], likes: ['hall', 'cave'] },
];
/** every enemy type a floor can name (tools/check.mjs checks the game knows each) */
export const ENCOUNTERS = [...new Set(SQUADS.flatMap((q) => q.members.map((m) => m[0])))].map((type) => ({ type }));

/**
 * The beat a room plays on its floor, by its place on the path from the start to the stairs:
 * intro rooms are light, build rooms full, one champion room mid-way locks behind you around an
 * elite squad and pays out a chest, the rest room before the stairs is quiet with a healing
 * altar, and the climax is the stairs arena, locked until the guardians fall. Rooms off the
 * path are side rooms. Budgets scale by `budget`.
 */
export const BEATS = { start: 0, intro: 0.7, build: 1, champion: 1.5, rest: 0, climax: 1.5, side: 0.85 };
const TRAP = { period: 150, warn: 90, up: 114 };
/** a prop that lights its room */
const LIGHTS_UP = (p) => ((p.art === 'dungeon.brazier' || p.art === 'dungeon.torch') && p.params?.lit) || p.art === 'dungeon.candles';
export { TRAP };

/**
 * @typedef {{ x: number, y: number, w: number, h: number, cx: number, cy: number, theme: string, shape: string,
 *   beat?: string, lock?: boolean, gates?: Array<[number, number]> }} Room
 *   lock: the room seals its entrances while its enemies live; gates: the open cells just outside it that seal
 * @typedef {{ art: string, params: Record<string, any>, tx: number, ty: number, blocks: boolean, wall?: boolean, fw?: number, flat?: boolean, trap?: { phase: number } }} Placement
 *   wall: hangs on the wall face at (tx, ty); fw: footprint width in tiles (the anchor sits at the footprint's bottom centre);
 *   flat: lies on the floor, drawn under anyone standing on its tile; trap: a spike trap and its phase in the TRAP cycle
 * @typedef {{ type: string, tx: number, ty: number, elite: boolean, guard: boolean, room: number, ambush?: boolean }} Spawn
 * @typedef {{ seed: number, depth: number, w: number, h: number, grid: Uint8Array, solid: Uint8Array, region: Int16Array, rooms: Room[],
 *   start: { tx: number, ty: number }, stairs: { tx: number, ty: number }, props: Placement[], spawns: Spawn[], sealed: boolean }} Floor
 *   region: the room index of every open cell inside a room, -1 in corridors and rock
 */

/** @param {number} seed @param {Partial<typeof FLOOR_DEFAULTS> & { depth?: number }} [o] @returns {Floor} */
export function generateFloor(seed, o = {}) {
  const cfg = { ...FLOOR_DEFAULTS, ...o };
  const depth = o.depth ?? 0;
  const rng = createRng(hashInts(seed, 0xf100));
  const { w, h } = cfg;
  const grid = new Uint8Array(w * h);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? ROCK : grid[y * w + x]);
  const open = (x, y) => { if (x > 1 && y > 2 && x < w - 2 && y < h - 2) grid[y * w + x] = OPEN; };
  const rock = (x, y) => { if (x >= 0 && y >= 0 && x < w && y < h) grid[y * w + x] = ROCK; };

  // rooms: one great hall first, then random placement, rejecting overlaps (the margin keeps
  // walls at least face + cap thick)
  /** @type {Room[]} */ const rooms = [];
  const want = rng.int(cfg.rooms[0], cfg.rooms[1]);
  for (let tries = 0; tries < 400 && rooms.length < want; tries++) {
    const great = rooms.length === 0 && tries < 60;
    const rw = great ? rng.int(16, 19) : rng.int(cfg.roomW[0], cfg.roomW[1]), rh = great ? rng.int(11, 13) : rng.int(cfg.roomH[0], cfg.roomH[1]);
    const x = rng.int(2, w - rw - 3), y = rng.int(3, h - rh - 3);
    const m = cfg.margin;
    if (rooms.some((r) => x < r.x + r.w + m && x + rw + m > r.x && y < r.y + r.h + m && y + rh + m > r.y)) continue;
    rooms.push({ x, y, w: rw, h: rh, cx: x + (rw >> 1), cy: y + (rh >> 1), theme: 'hall', shape: 'rect' });
  }
  rooms.sort((a, b) => a.cx - b.cx || a.cy - b.cy);

  // theme and shape, from each room's own rng (room 0 is the start: a plain hall)
  let shrines = 0;
  rooms.forEach((r, ri) => {
    if (ri === 0) return;
    const rr = createRng(hashInts(seed, 0x7e3a, ri));
    const area = r.w * r.h, big = r.w >= 11 && r.h >= 9;
    const pool = [['hall', 3], ['crypt', depth >= 1 ? 3 : 2], ['cave', 2], ['storage', area < 90 ? 2 : 1], ['shrine', big && shrines < 1 ? 2 : 0]];
    let k = rr.range(0, pool.reduce((s, [, wt]) => s + wt, 0));
    for (const [t, wt] of pool) { if ((k -= wt) < 0) { r.theme = t; break; } }
    if (r.theme === 'shrine') shrines++;
    r.shape = r.theme === 'cave' ? 'cave' : r.theme === 'shrine' ? 'octagon'
      : r.theme === 'crypt' ? (rr.chance(0.5) && r.w >= 9 && r.h >= 8 ? 'cross' : 'rect')
      : r.theme === 'hall' ? (big && rr.chance(0.45) ? 'ring' : rr.chance(0.35) && r.w >= 8 && r.h >= 7 ? 'octagon' : 'rect') : 'rect';
  });

  for (const r of rooms) carveRoom(r);
  function carveRoom(r) {
    const { x: X, y: Y, w: W, h: H } = r;
    const c = Math.max(2, Math.floor(Math.min(W, H) / 4));
    const cw = Math.floor(W / 4), ch = Math.floor(H / 4);
    for (let y = Y; y < Y + H; y++) for (let x = X; x < X + W; x++) {
      const dx = Math.min(x - X, X + W - 1 - x), dy = Math.min(y - Y, Y + H - 1 - y);
      if (r.shape === 'octagon' && dx + dy < c) continue;
      if (r.shape === 'cross' && dx < cw && dy < ch) continue;
      open(x, y);
    }
    if (r.shape === 'cave') {
      // erode the edges with noise, then smooth once so no single cells stick out
      const ns = hashInts(seed, 0xca7e, r.x, r.y);
      for (let y = Y; y < Y + H; y++) for (let x = X; x < X + W; x++) {
        const d = Math.min(x - X, X + W - 1 - x, y - Y, Y + H - 1 - y);
        if (d < 3 && fbm(ns, x, y, 2.5) > 0.4 + d * 0.15) rock(x, y);
      }
      for (let y = Y; y < Y + H; y++) for (let x = X; x < X + W; x++) {
        let n = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ((i || j) && at(x + i, y + j) === OPEN) n++;
        if (at(x, y) === ROCK && n >= 6) open(x, y); else if (at(x, y) === OPEN && n <= 2) rock(x, y);
      }
      open(r.cx, r.cy);
    }
  }

  // connect: Prim's spanning tree on room centres, plus a few extra short links for loops
  const d2 = (a, b) => (a.cx - b.cx) ** 2 + (a.cy - b.cy) ** 2;
  const links = [], inTree = new Set([0]);
  while (inTree.size < rooms.length) {
    let best = null;
    for (const i of inTree) for (let j = 0; j < rooms.length; j++) {
      if (inTree.has(j)) continue;
      const d = d2(rooms[i], rooms[j]);
      if (!best || d < best.d) best = { i, j, d };
    }
    inTree.add(best.j); links.push([best.i, best.j]);
  }
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
    if (links.some(([a, b]) => (a === i && b === j) || (a === j && b === i))) continue;
    if (d2(rooms[i], rooms[j]) < 26 * 26 && rng.chance(cfg.extraLinks)) links.push([i, j]);
  }
  const half = cfg.corridor >> 1;
  for (const [i, j] of links) {
    const a = rooms[i], b = rooms[j], hFirst = rng.chance(0.5);
    const cx = hFirst ? b.cx : a.cx, cy = hFirst ? a.cy : b.cy;
    const carve = (x0, y0, x1, y1) => {
      for (let x = Math.min(x0, x1) - half; x <= Math.max(x0, x1) + half; x++) for (let y = Math.min(y0, y1) - half; y <= Math.max(y0, y1) + half; y++) open(x, y);
    };
    carve(a.cx, a.cy, cx, cy); carve(cx, cy, b.cx, b.cy);
  }

  // ring halls get their solid core back after the corridors cut through it
  for (const r of rooms) if (r.shape === 'ring') {
    for (let y = r.y + 3; y <= r.y + r.h - 4; y++) for (let x = r.x + 3; x <= r.x + r.w - 4; x++) rock(x, y);
  }

  // anything the corridors and erosion left cut off from room 0 goes back to rock
  {
    const reach = bfs(grid, w, h, rooms[0].cx, rooms[0].cy);
    for (let i = 0; i < w * h; i++) if (grid[i] === OPEN && reach[i] < 0) grid[i] = ROCK;
  }

  // start in the first room; stairs in the room farthest from it by walking distance (not a ring: its centre is rock)
  const start = { tx: rooms[0].cx, ty: rooms[0].cy };
  const dist = bfs(grid, w, h, start.tx, start.ty);
  let far = rooms[rooms.length - 1], farD = -1;
  for (const r of rooms) {
    if (r.shape === 'ring' || r === rooms[0]) continue;
    const d = dist[r.cy * w + r.cx];
    if (d > farD && at(r.cx - 1, r.cy - 1) === OPEN && at(r.cx, r.cy - 1) === OPEN && at(r.cx - 1, r.cy) === OPEN) { farD = d; far = r; }
  }
  const stairs = { tx: far.cx - 1, ty: far.cy - 1 };
  for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) open(stairs.tx + dx, stairs.ty + dy);

  // which room each open cell belongs to
  const region = new Int16Array(w * h).fill(-1);
  rooms.forEach((r, ri) => { for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (at(x, y) === OPEN) region[y * w + x] = ri; });

  // the critical path: walk down the walking distances from the stairs back to the start
  const onPath = [];
  {
    let x = stairs.tx, y = stairs.ty;
    const d0 = bfs(grid, w, h, start.tx, start.ty);
    for (let guard = 0; guard < w * h && d0[y * w + x] > 0; guard++) {
      const ri = region[y * w + x];
      if (ri >= 0 && !onPath.includes(ri)) onPath.unshift(ri);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (y + dy) * w + x + dx; if (d0[j] === d0[y * w + x] - 1) { x += dx; y += dy; break; } }
    }
  }
  const farIndex = rooms.indexOf(far);
  const mid = onPath.filter((ri) => ri !== 0 && ri !== farIndex);
  rooms.forEach((r, ri) => { r.beat = ri === 0 ? 'start' : r === far ? 'climax' : mid.includes(ri) ? 'build' : 'side'; });
  if (mid.length >= 2) rooms[mid[mid.length - 1]].beat = 'rest';
  mid.slice(0, Math.max(1, Math.round(mid.length * 0.4))).forEach((ri) => { if (rooms[ri].beat === 'build') rooms[ri].beat = 'intro'; });
  // the first floor teaches before it tests: the first room on the path is a lit duel with one
  // skeleton (watch it fall, rattle and rise; smash the bones), the next adds a rat, a second
  // attacker arriving while the bones are down
  if (depth === 0 && mid.length) {
    rooms[mid[0]].lesson = 'duel';
    if (mid.length >= 3 && rooms[mid[1]].beat !== 'rest') rooms[mid[1]].lesson = 'pair';
  }
  if (depth >= 1) {
    const cands = mid.filter((ri) => rooms[ri].beat !== 'rest' && rooms[ri].shape !== 'ring' && rooms[ri].w * rooms[ri].h >= 63);
    const pick = cands.length ? cands.reduce((a, b) => (Math.abs(mid.indexOf(a) / mid.length - 0.6) <= Math.abs(mid.indexOf(b) / mid.length - 0.6) ? a : b)) : -1;
    if (pick >= 0) rooms[pick].beat = 'champion';
  }
  // locking rooms: their gates are the open cells just outside, next to the room
  for (const r of rooms) {
    if (r.beat !== 'champion' && r.beat !== 'climax') continue;
    r.lock = true; r.gates = [];
    for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) {
      const inside = x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
      if (inside || at(x, y) !== OPEN) continue;
      const touches = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const nx = x + dx, ny = y + dy; return nx >= r.x && ny >= r.y && nx < r.x + r.w && ny < r.y + r.h && at(nx, ny) === OPEN; });
      if (touches) r.gates.push([x, y]);
    }
  }

  // props
  /** @type {Placement[]} */ const props = [];
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) solid[i] = grid[i] === OPEN ? 0 : 1;
  const reserved = new Set();
  const reserve = (x, y, r = 1) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) reserved.add((y + dy) * w + (x + dx)); };
  reserve(start.tx, start.ty, 2);
  for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) reserve(stairs.tx + dx, stairs.ty + dy, 1);
  // corridor mouths stay clear: a room cell whose neighbour outside the room is open
  rooms.forEach((r) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (at(x, y) !== OPEN) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        const outside = nx < r.x || ny < r.y || nx >= r.x + r.w || ny >= r.y + r.h;
        if (outside && at(nx, ny) === OPEN) reserve(x, y, 1);
      }
    }
  });
  const free = (x, y) => at(x, y) === OPEN && !solid[y * w + x] && !reserved.has(y * w + x);
  let walkable = 0;
  for (let i = 0; i < w * h; i++) if (!solid[i]) walkable++;
  /** block cells only if every walkable cell stays reachable from the start */
  const tryBlock = (cells) => {
    for (const [x, y] of cells) solid[y * w + x] = 1;
    const reach = bfs(solid, w, h, start.tx, start.ty, (v) => v === 0);
    let n = 0; for (let i = 0; i < w * h; i++) if (reach[i] >= 0) n++;
    if (n === walkable - cells.length) { walkable -= cells.length; return true; }
    for (const [x, y] of cells) solid[y * w + x] = 0;
    return false;
  };
  /** the stairs room is the guardians' arena: wall hangings, braziers and decals only, its floor kept clear */
  let arena = false;
  const place = (art, x, y, params, blocks, extra = {}) => {
    if (arena && blocks && !extra.wall && art !== 'dungeon.brazier') return false;
    const fw = extra.fw ?? 1;
    const cells = []; for (let i = 0; i < fw; i++) cells.push([x + i, y]);
    if (blocks && !extra.wall) {
      if (!cells.every(([cx, cy]) => free(cx, cy)) || !tryBlock(cells)) return false;
    } else if (!extra.wall && !free(x, y)) return false;
    props.push({ art, params, tx: x, ty: y, blocks: blocks && !extra.wall, ...extra });
    for (const [cx, cy] of cells) reserve(cx, cy, blocks && !extra.wall ? 1 : 0);
    return true;
  };
  /** wall-face cells above a room's top row: solid rock, with rock to each side (not a corridor mouth) */
  const northWall = (r) => {
    const xs = [];
    for (let x = r.x + 1; x < r.x + r.w - 1; x++) if (at(x, r.y - 1) === ROCK && at(x, r.y) === OPEN && at(x - 1, r.y - 1) === ROCK && at(x + 1, r.y - 1) === ROCK) xs.push(x);
    return xs;
  };
  const corners = (r) => [[r.x, r.y], [r.x + r.w - 1, r.y], [r.x, r.y + r.h - 1], [r.x + r.w - 1, r.y + r.h - 1]]
    .filter(([x, y]) => at(x, y) === OPEN && (at(x - 1, y) === ROCK) + (at(x + 1, y) === ROCK) + (at(x, y - 1) === ROCK) + (at(x, y + 1) === ROCK) >= 2);
  const scatter = (pr, r, n, art, params) => {
    for (let k = 0; k < n; k++) {
      const x = pr.int(r.x, r.x + r.w - 1), y = pr.int(r.y, r.y + r.h - 1);
      if (free(x, y)) place(art, x, y, typeof params === 'function' ? params() : params, false);
    }
  };

  rooms.forEach((r, ri) => {
    const pr = createRng(hashInts(seed, 0x9a0b, ri));
    arena = r === far || r.beat === 'champion' || !!r.lesson;   // fight rooms keep their floor clear
    const north = northWall(r);
    const takeNorth = () => (north.length ? north.splice(pr.int(0, north.length - 1), 1)[0] : null);
    if (r.theme === 'hall') {
      // braziers against the north wall face; torches and banners on it
      // the start room is the first thing a player sees: always lit, by a brazier and torches
      const first = ri === 0;
      const nb = first ? 2 : r.w >= 8 ? pr.int(1, 2) : pr.int(0, 1);
      for (let k = 0; k < nb; k++) { const x = takeNorth(); if (x !== null && free(x, r.y)) place('dungeon.brazier', x, r.y, { lit: first || pr.chance(0.85) }, true); }
      for (let k = pr.int(0, 2); k > 0; k--) { const x = takeNorth(); if (x !== null) place('dungeon.banner', x, r.y - 1, { tone: 'blood', torn: pr.chance(0.4) }, false, { wall: true }); }
      for (let k = first ? 2 : pr.chance(0.5) ? 1 : 0; k > 0; k--) { const x = takeNorth(); if (x !== null) place('dungeon.torch', x, r.y - 1, { lit: true }, false, { wall: true }); }
      if (first && !props.some((p) => (p.art === 'dungeon.brazier' || p.art === 'dungeon.torch') && p.tx >= r.x - 1 && p.tx <= r.x + r.w && p.ty >= r.y - 1 && p.ty < r.y + r.h)) {
        // no wall to hang a light on: a brazier in a corner, or candles, so the first room is never dark
        const spot = [...corners(r), [r.x + 1, r.y + 1], [r.x + r.w - 2, r.y + 1]].find(([x, y]) => free(x, y) && Math.hypot(x - start.tx, y - start.ty) >= 2);
        if (!(spot && place('dungeon.brazier', spot[0], spot[1], { lit: true }, true))) {
          for (const [x, y] of [[start.tx - 2, start.ty - 2], [start.tx + 2, start.ty - 2], [start.tx - 3, start.ty]]) if (at(x, y) === OPEN && !solid[y * w + x]) { props.push({ art: 'dungeon.candles', params: { count: 4 }, tx: x, ty: y, blocks: false }); break; }
        }
      }
      // pillars in big rooms, as a symmetric set
      if (r.shape !== 'ring' && r.w >= 10 && r.h >= 8 && pr.chance(0.7)) {
        const xs = [r.x + 2, r.x + r.w - 3], ys = [r.y + 2, r.y + r.h - 3];
        for (const y of ys) for (const x of xs) place('dungeon.pillar', x, y, { broken: pr.chance(0.25) }, true);
      }
      for (const [x, y] of corners(r)) if (pr.chance(0.45)) place('dungeon.urn', x, y, { broken: pr.chance(0.2) }, true);
      scatter(pr, r, pr.int(0, 2), 'dungeon.rubble', () => ({ count: pr.int(3, 6) }));
    } else if (r.theme === 'crypt') {
      // rows of sarcophagi either side of a clear aisle down the middle
      for (let y = r.y + 2; y <= r.y + r.h - 3; y += 3) {
        for (const x of [r.x + 1, r.x + 4, r.x + r.w - 6, r.x + r.w - 3]) {
          if (Math.abs(x + 1 - r.cx) < 3 || x < r.x + 1 || x + 1 > r.x + r.w - 2 || !pr.chance(0.7)) continue;
          if (place('dungeon.sarcophagus', x, y, { open: pr.chance(0.3) }, true, { fw: 2 }) && pr.chance(0.5)) place('dungeon.candles', x + (pr.chance(0.5) ? 0 : 1), y + 1, { count: pr.int(2, 4) }, false);
        }
      }
      if (r.h >= 8) { const x = r.cx; if (free(x, r.y)) place('dungeon.statue', x, r.y, { broken: pr.chance(0.3) }, true); }
      if (pr.chance(0.4)) { const x = takeNorth(); if (x !== null && free(x, r.y)) place('dungeon.brazier', x, r.y, { lit: pr.chance(0.5) }, true); }
      for (const [x, y] of corners(r)) if (y === r.y && pr.chance(0.7)) place('dungeon.cobweb', x, y, { corner: x === r.x ? 'nw' : 'ne' }, false);
      scatter(pr, r, pr.int(1, 3), 'dungeon.bones', () => ({ count: pr.int(2, 5), skull: pr.chance(0.5) }));
      scatter(pr, r, pr.int(0, 1), 'dungeon.bloodstain', () => ({ size: pr.int(1, 3) }));
    } else if (r.theme === 'cave') {
      // no fire: the lantern is the only light, maybe one torch
      if (pr.chance(0.3)) { const x = takeNorth(); if (x !== null) place('dungeon.torch', x, r.y - 1, { lit: true }, false, { wall: true }); }
      scatter(pr, r, pr.int(2, 4), 'dungeon.rubble', () => ({ count: pr.int(3, 6) }));
      scatter(pr, r, pr.int(1, 3), 'dungeon.puddle', () => ({ size: pr.int(1, 3) }));
      scatter(pr, r, pr.int(0, 2), 'dungeon.bones', () => ({ count: pr.int(2, 4), skull: pr.chance(0.3) }));
    } else if (r.theme === 'shrine') {
      // an altar centred on the north wall between two statues; a rune circle with candles in the middle
      if (place('dungeon.altar', r.cx - 1, r.y + 1, { lit: true }, true, { fw: 2 })) {
        place('dungeon.statue', r.cx - 3, r.y + 1, { broken: pr.chance(0.25) }, true);
        place('dungeon.statue', r.cx + 2, r.y + 1, { broken: pr.chance(0.25) }, true);
      }
      place('dungeon.runecircle', r.cx, r.cy + 1, { tone: 'hex' }, false);
      for (const [dx, dy] of [[-3, 0], [3, 0], [-2, 2], [2, 2]]) if (pr.chance(0.75)) place('dungeon.candles', r.cx + dx, r.cy + dy, { count: pr.int(2, 5) }, false);
      for (let k = 0; k < 2; k++) { const x = takeNorth(); if (x !== null) place('dungeon.banner', x, r.y - 1, { tone: 'hex', torn: pr.chance(0.3) }, false, { wall: true }); }
    } else if (r.theme === 'storage') {
      // breakables in runs along the walls, a chest in a corner
      const edge = [];
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
        if (at(x, y) !== OPEN) continue;
        const wallN = (at(x - 1, y) === ROCK) + (at(x + 1, y) === ROCK) + (at(x, y - 1) === ROCK) + (at(x, y + 1) === ROCK);
        if (wallN >= 1) edge.push([x, y]);
      }
      const cs = corners(r);
      if (cs.length && pr.chance(0.7)) { const [x, y] = cs[pr.int(0, cs.length - 1)]; place('dungeon.chest', x, y, { open: false }, true); }
      // stacked in a few irregular clusters along the walls, not evenly spaced runs
      for (let k = pr.int(2, 4); k > 0 && edge.length; k--) {
        const [sx, sy] = edge[pr.int(0, edge.length - 1)];
        const kind = pr.chance(0.5) ? 'dungeon.barrel' : 'dungeon.crate';
        for (let n = pr.int(2, 4), tries = 0; n > 0 && tries < 12; tries++) {
          const [dx, dy] = pr.pick([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]]);
          if (edge.some(([ex, ey]) => ex === sx + dx && ey === sy + dy) || pr.chance(0.25)) {
            if (place(pr.chance(0.75) ? kind : pr.pick(['dungeon.barrel', 'dungeon.crate', 'dungeon.urn']), sx + dx, sy + dy, { broken: false }, true)) n--;
          }
        }
      }
      if (pr.chance(0.6)) { const x = takeNorth(); if (x !== null) place('dungeon.torch', x, r.y - 1, { lit: true }, false, { wall: true }); }
      scatter(pr, r, pr.int(0, 2), 'dungeon.rubble', () => ({ count: pr.int(3, 5) }));
    }

    // beats: the rest room gets a healing altar, the champion room a chest for whoever survives it
    if (r.beat === 'rest' && !props.some((p) => p.art === 'dungeon.altar' && p.tx >= r.x && p.tx < r.x + r.w && p.ty >= r.y && p.ty < r.y + r.h)) {
      place('dungeon.altar', r.cx - 1, r.y + 1, { lit: true }, true, { fw: 2 }) || place('dungeon.altar', r.cx - 1, r.cy, { lit: true }, true, { fw: 2 });
    }
    if (r.beat === 'champion') {
      arena = false;
      const cs = corners(r).filter(([x, y]) => free(x, y));
      if (cs.length) { const [x, y] = cs[pr.int(0, cs.length - 1)]; place('dungeon.chest', x, y, { open: false }, true); }
    }
    // spike traps in a few halls and crypts from the second floor: rows that fire in waves, or a checker that alternates
    if (depth >= 1 && (r.theme === 'hall' || r.theme === 'crypt') && r.beat !== 'rest' && r.beat !== 'start' && r.w >= 9 && r.h >= 7 && pr.chance(0.35)) {
      const checker = pr.chance(0.5), cells = [];
      for (let y = r.y + 2; y < r.y + r.h - 2; y++) for (let x = r.x + 2; x < r.x + r.w - 2; x++) {
        if (Math.abs(x - r.cx) <= 0 || !free(x, y)) continue;   // a safe aisle down the middle
        if (checker ? (x + y) % 2 === 0 : (y - r.y) % 2 === 0) cells.push([x, y]);
      }
      for (const [x, y] of cells.slice(0, 28)) place('dungeon.spikes', x, y, { state: 'down' }, false, { flat: true, trap: { phase: checker ? ((x + y) % 4 === 0 ? 0 : 75) : ((y - r.y) >> 1) * 22 } });
    }
  });
  arena = false;

  // corridors: a torch every so often on a north wall, so long halls have a rhythm of light to
  // walk toward rather than one dark stretch
  {
    const cr = createRng(hashInts(seed, 0xc0bb));
    let since = 99;
    for (let y = 3; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      if (region[y * w + x] >= 0 || at(x, y) !== OPEN || reserved.has(y * w + x)) { continue; }
      const wallAbove = at(x, y - 1) === ROCK && at(x - 1, y - 1) === ROCK && at(x + 1, y - 1) === ROCK && at(x, y - 2) === ROCK;
      if (!wallAbove || ++since < 9 || !cr.chance(0.5)) continue;
      if (props.some((p) => Math.abs(p.tx - x) + Math.abs(p.ty - y) < 6 && p.wall)) continue;
      place('dungeon.torch', x, y - 1, { lit: cr.chance(0.8) }, false, { wall: true });
      since = 0;
    }
  }
  // the lesson rooms are lit where the fight happens (near the middle, where their skeleton
  // stands), so the first fight is one you can read. Placed last, from its own seed, so no other
  // prop moves
  rooms.forEach((r, ri) => {
    if (!r.lesson || props.some((p) => LIGHTS_UP(p) && Math.hypot(p.tx - r.cx, p.ty - r.cy) <= 4)) return;
    const lr = createRng(hashInts(seed, 0x1e55, ri)), ring = [];
    for (let y = r.y + 1; y < r.y + r.h - 1; y++) for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
      const d = Math.hypot(x - r.cx, y - r.cy);
      if (d >= 1.4 && d <= 4 && free(x, y)) ring.push([x, y, Math.abs(d - 2.5) + lr.range(0, 0.5)]);
    }
    ring.sort((a, b) => a[2] - b[2]);
    for (const [x, y] of ring) if (place('dungeon.brazier', x, y, { lit: true }, true)) return;
    // no room for a brazier (an eroded cave): candles on the floor near the middle
    for (const [x, y] of ring) if (place('dungeon.candles', x, y, { count: 4 }, false)) return;
  });

  // how far each room is from the start on foot, so the first floor's lessons come first
  const dStart = bfs(grid, w, h, start.tx, start.ty);
  const roomDist = rooms.map((r) => { let m = Infinity; for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { const d = dStart[y * w + x]; if (d >= 0 && d < m) m = d; } return m; });
  const spawns = placeSpawns(seed, depth, rooms, far, start, at, solid, reserved, w, roomDist, dStart);
  return { seed, depth, w, h, grid, solid, region, rooms, start, stairs, props, spawns, sealed: spawns.some((sp) => sp.guard) };
}

/**
 * Enemies by room. The start room stays quiet; a few rooms are empty for pacing; the rest
 * spend a danger budget that grows with depth and room size, on the types the room's theme
 * favours. The stairs room always holds guardians, and the stairs stay sealed until they fall.
 */
function placeSpawns(seed, depth, rooms, stairsRoom, start, at, solid, reserved, w, roomDist, dStart) {
  /** @type {Spawn[]} */ const out = [];
  const taken = new Set();
  const duel = rooms.findIndex((r) => r.lesson === 'duel');
  /** a lesson room's open cells, nearest its centre first */
  const lessonCells = (r) => {
    const cells = [];
    for (let y = r.y + 1; y < r.y + r.h - 1; y++) for (let x = r.x + 1; x < r.x + r.w - 1; x++) if (at(x, y) === OPEN && !solid[y * w + x] && !reserved.has(y * w + x)) cells.push([x, y]);
    return cells.sort((a, b) => Math.hypot(a[0] - r.cx, a[1] - r.cy) - Math.hypot(b[0] - r.cx, b[1] - r.cy));
  };
  // how far the duel's skeleton stands from the start: no other room that close holds anyone
  const duelCell = duel >= 0 ? lessonCells(rooms[duel])[0] : null;
  const duelDist = duelCell ? dStart[duelCell[1] * w + duelCell[0]] : -1;
  rooms.forEach((r, ri) => {
    if (start.tx >= r.x && start.tx < r.x + r.w && start.ty >= r.y && start.ty < r.y + r.h) return;
    const rng = createRng(hashInts(seed, 0xe7e, ri));
    const guard = r === stairsRoom, beat = r.beat ?? 'build';
    // nothing waits nearer the start than the first lesson's skeleton
    if (duelCell && !guard && !r.lesson && roomDist[ri] <= duelDist) return;
    if (r.lesson) {
      // a lesson: a fixed cast, standing (not bones), placed toward the middle of the room
      const cast = r.lesson === 'duel' ? ['skeleton'] : ['skeleton', 'gnawer'];
      // the second lesson's cast stands farther from the start than the first's skeleton
      const cells = lessonCells(r).filter(([x, y]) => !taken.has(y * w + x) && (r.lesson === 'duel' || dStart[y * w + x] > duelDist));
      cast.forEach((type, k) => {
        // the rat waits at the far side of the room from the skeleton, so it arrives a beat later
        const cell = k === 0 ? cells[0] : cells.reduce((best, c) => (Math.hypot(c[0] - cells[0][0], c[1] - cells[0][1]) > Math.hypot(best[0] - cells[0][0], best[1] - cells[0][1]) ? c : best), cells[cells.length - 1]);
        if (!cell) return;
        taken.add(cell[1] * w + cell[0]);
        out.push({ type, tx: cell[0], ty: cell[1], elite: false, guard: false, room: ri, ambush: false });
      });
      return;
    }
    if (!guard && beat !== 'champion' && rng.chance(depth === 0 ? 0.25 : 0.12)) return;
    let budget = (2.6 + depth * 1.4 + (r.w * r.h) / 50 + rng.range(-1, 1)) * (BEATS[beat] ?? 1);
    if (guard) budget += 2;
    if (budget < 2) return;
    const open = [];
    for (let y = r.y + 1; y < r.y + r.h - 1; y++) for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
      if (at(x, y) === OPEN && !solid[y * w + x] && !reserved.has(y * w + x)) open.push([x, y]);
    }
    // a squad keeps together: members pick cells near the squad's anchor cell
    const pickCell = (near) => {
      for (let k = 0; k < 40 && open.length; k++) {
        const [x, y] = open[rng.int(0, open.length - 1)];
        if (taken.has(y * w + x) || Math.hypot(x - start.tx, y - start.ty) < 7) continue;
        if (near && k < 30 && Math.hypot(x - near[0], y - near[1]) > 3.5) continue;
        taken.add(y * w + x);
        return [x, y];
      }
      return null;
    };
    const table = SQUADS.filter((q) => q.min <= depth);
    const eliteChance = Math.min(0.45, depth * 0.08 + (guard ? 0.1 : 0) + (beat === 'champion' ? 0.6 : 0));
    let elites = 0;
    for (let rail = 0; rail < 6 && budget >= 2; rail++) {
      const fits = table.filter((q) => q.members.reduce((c, [t, lo]) => c + ENEMY_COST[t] * lo, 0) <= budget);
      if (!fits.length) break;
      const weights = fits.map((q) => (q.likes.includes(r.theme) ? 3 : 1));
      let k = rng.range(0, weights.reduce((x, y) => x + y, 0)), squad = fits[0];
      for (let i = 0; i < fits.length; i++) { if ((k -= weights[i]) < 0) { squad = fits[i]; break; } }
      const anchor = pickCell(null);
      if (!anchor) break;
      taken.delete(anchor[1] * w + anchor[0]);
      for (const [type, lo, hi] of squad.members) {
        const n = rng.int(lo, hi);
        for (let i = 0; i < n && budget >= ENEMY_COST[type]; i++) {
          // the champion room's squad always brings an elite; elites cost double
          const elite = (beat === 'champion' && elites === 0) || (rng.chance(eliteChance) && budget >= ENEMY_COST[type] * 2);
          const cell = pickCell(anchor);
          if (!cell) break;
          budget -= ENEMY_COST[type] * (elite ? 2 : 1);
          if (elite) elites++;
          // in crypts, skeletons wait as bone piles that rise when you come near
          const ambush = type === 'skeleton' && r.theme === 'crypt' && !guard && rng.chance(0.6);
          out.push({ type, tx: cell[0], ty: cell[1], elite, guard, room: ri, ambush });
        }
      }
    }
  });
  return out;
}

/** walking distance in tiles from (sx, sy) over open cells; -1 where unreachable */
export function bfs(grid, w, h, sx, sy, passable = (v) => v === OPEN) {
  const dist = new Int32Array(w * h).fill(-1);
  const q = new Int32Array(w * h);
  let head = 0, tail = 0;
  dist[sy * w + sx] = 0; q[tail++] = sy * w + sx;
  while (head < tail) {
    const i = q[head++], x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (dist[j] >= 0 || !passable(grid[j])) continue;
      dist[j] = dist[i] + 1; q[tail++] = j;
    }
  }
  return dist;
}

/**
 * Every open cell reachable from the start, stairs reachable, nothing solid on the start,
 * and blocking props never cut the floor in two.
 * @param {Floor} f @returns {string[]} problems (empty when the floor is good)
 */
export function validateFloor(f) {
  const problems = [];
  if (f.rooms.length < 3) problems.push(`only ${f.rooms.length} rooms`);
  const idx = (x, y) => y * f.w + x;
  if (f.grid[idx(f.start.tx, f.start.ty)] !== OPEN || f.solid[idx(f.start.tx, f.start.ty)]) problems.push('start is not open floor');
  for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (f.grid[idx(f.stairs.tx + dx, f.stairs.ty + dy)] !== OPEN) problems.push('stairs not on open floor');
  const walk = bfs(f.solid, f.w, f.h, f.start.tx, f.start.ty, (v) => v === 0);
  let unreachable = 0;
  for (let i = 0; i < f.w * f.h; i++) if (f.solid[i] === 0 && walk[i] < 0) unreachable++;
  if (unreachable) problems.push(`${unreachable} walkable cells cut off from the start`);
  if (walk[idx(f.stairs.tx, f.stairs.ty)] < 0) problems.push('stairs unreachable');
  for (const sp of f.spawns ?? []) if (f.solid[idx(sp.tx, sp.ty)] || walk[idx(sp.tx, sp.ty)] < 0) problems.push(`${sp.type} spawned off the walkable floor at ${sp.tx},${sp.ty}`);
  return problems;
}
