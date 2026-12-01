// Copied from pixel-arpg-starter/src/world/floorgen.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Seeded floor layout: rooms joined by a spanning tree of wide corridors (plus a few
// loops), a start room, stairs in the room farthest from it, and prop placements.
// DOM-free. validateFloor() runs on every floor the game builds, not just in tests.

import { createRng, hashInts } from './rng.js';

export const FLOOR_DEFAULTS = {
  w: 72, h: 54,
  rooms: [9, 13], roomW: [7, 15], roomH: [6, 11],
  margin: 3, corridor: 3, extraLinks: 0.2,
};

export const ROCK = 0, OPEN = 1;

/**
 * @typedef {{ x: number, y: number, w: number, h: number, cx: number, cy: number }} Room
 * @typedef {{ art: string, params: Record<string, any>, tx: number, ty: number, blocks: boolean }} Placement
 * @typedef {{ seed: number, w: number, h: number, grid: Uint8Array, solid: Uint8Array, rooms: Room[],
 *   start: { tx: number, ty: number }, stairs: { tx: number, ty: number }, props: Placement[] }} Floor
 */

/** @param {number} seed @param {Partial<typeof FLOOR_DEFAULTS>} [o] @returns {Floor} */
export function generateFloor(seed, o = {}) {
  const cfg = { ...FLOOR_DEFAULTS, ...o };
  const rng = createRng(hashInts(seed, 0xf100));
  const { w, h } = cfg;
  const grid = new Uint8Array(w * h);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? ROCK : grid[y * w + x]);
  const open = (x, y) => { if (x > 1 && y > 2 && x < w - 2 && y < h - 2) grid[y * w + x] = OPEN; };

  // rooms: random placement, rejecting overlaps (margin keeps walls at least face + cap thick)
  /** @type {Room[]} */ const rooms = [];
  const want = rng.int(cfg.rooms[0], cfg.rooms[1]);
  for (let tries = 0; tries < 400 && rooms.length < want; tries++) {
    const rw = rng.int(cfg.roomW[0], cfg.roomW[1]), rh = rng.int(cfg.roomH[0], cfg.roomH[1]);
    const x = rng.int(2, w - rw - 3), y = rng.int(3, h - rh - 3);
    const m = cfg.margin;
    if (rooms.some((r) => x < r.x + r.w + m && x + rw + m > r.x && y < r.y + r.h + m && y + rh + m > r.y)) continue;
    rooms.push({ x, y, w: rw, h: rh, cx: x + (rw >> 1), cy: y + (rh >> 1) });
  }
  rooms.sort((a, b) => a.cx - b.cx || a.cy - b.cy);
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) open(x, y);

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

  // start in the first room; stairs in the room farthest from it by walking distance
  const start = { tx: rooms[0].cx, ty: rooms[0].cy };
  const dist = bfs(grid, w, h, start.tx, start.ty);
  let far = rooms[rooms.length - 1], farD = -1;
  for (const r of rooms) { const d = dist[r.cy * w + r.cx]; if (d > farD) { farD = d; far = r; } }
  const stairs = { tx: far.cx - 1, ty: far.cy - 1 };

  // props
  /** @type {Placement[]} */ const props = [];
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) solid[i] = grid[i] === OPEN ? 0 : 1;
  const reserved = new Set();
  const reserve = (x, y, r = 1) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) reserved.add((y + dy) * w + (x + dx)); };
  reserve(start.tx, start.ty, 2);
  for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) reserve(stairs.tx + dx, stairs.ty + dy, 1);
  const free = (x, y) => at(x, y) === OPEN && !reserved.has(y * w + x);
  const place = (art, x, y, params, blocks) => {
    props.push({ art, params, tx: x, ty: y, blocks });
    reserve(x, y, blocks ? 1 : 0);
    if (blocks) solid[y * w + x] = 1;
  };

  rooms.forEach((r, ri) => {
    const pr = createRng(hashInts(seed, 0x9a0b, ri));
    // braziers against the north wall face, where the wall is solid rock (not a corridor mouth)
    const north = [];
    for (let x = r.x + 1; x < r.x + r.w - 1; x++) if (at(x, r.y - 1) === ROCK && at(x - 1, r.y - 1) === ROCK && at(x + 1, r.y - 1) === ROCK) north.push(x);
    const nb = r.w >= 8 ? pr.int(1, 2) : pr.int(0, 1);
    for (let k = 0; k < nb && north.length; k++) {
      const x = north.splice(pr.int(0, north.length - 1), 1)[0];
      if (free(x, r.y)) place('dungeon.brazier', x, r.y, { lit: pr.chance(0.85) }, true);
    }
    // pillars in big rooms, as a symmetric set
    if (r.w >= 10 && r.h >= 8 && pr.chance(0.7)) {
      const xs = [r.x + 2, r.x + r.w - 3], ys = [r.y + 2, r.y + r.h - 3];
      for (const y of ys) for (const x of xs) if (free(x, y)) place('dungeon.pillar', x, y, { broken: pr.chance(0.25) }, true);
    }
    // urns in corners that touch solid wall on two sides
    const corners = [[r.x, r.y], [r.x + r.w - 1, r.y], [r.x, r.y + r.h - 1], [r.x + r.w - 1, r.y + r.h - 1]];
    for (const [x, y] of corners) {
      const walls = (at(x - 1, y) === ROCK) + (at(x + 1, y) === ROCK) + (at(x, y - 1) === ROCK) + (at(x, y + 1) === ROCK);
      if (walls >= 2 && free(x, y) && pr.chance(0.45)) place('dungeon.urn', x, y, { broken: pr.chance(0.3) }, true);
    }
    // rubble decals, never blocking
    for (let k = pr.int(0, 2); k > 0; k--) {
      const x = pr.int(r.x, r.x + r.w - 1), y = pr.int(r.y, r.y + r.h - 1);
      if (free(x, y)) place('dungeon.rubble', x, y, { count: pr.int(3, 6) }, false);
    }
  });

  return { seed, w, h, grid, solid, rooms, start, stairs, props };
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
  return problems;
}
