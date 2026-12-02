// Copied from pixel-arpg-starter/src/world/floorgen.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Seeded floor layout: varied architectural rooms (octagonal halls, cruciform sanctums,
// pillared colonnades, courtyard rings, mossy crypts, spike gauntlets, shrines, treasure
// vaults), wide looping corridors, wall/floor setpieces, hazards, and tactical enemy squads.
// DOM-free. validateFloor() runs on every floor the game builds, not just in tests.

import { createRng, hashInts } from './rng.js';

export const FLOOR_DEFAULTS = {
  w: 78, h: 58,
  rooms: [9, 13], roomW: [8, 16], roomH: [7, 12],
  margin: 3, corridor: 3, extraLinks: 0.28,
  depth: 0,
};

export const ROCK = 0, OPEN = 1;

/**
 * @typedef {{ x: number, y: number, w: number, h: number, cx: number, cy: number, shape: string, archetype: string }} Room
 * @typedef {{ art: string, params: Record<string, any>, tx: number, ty: number, blocks: boolean, destructible?: boolean, interactive?: string, wallMount?: boolean, roomIndex?: number }} Placement
 * @typedef {{ art: string, params: Record<string, any>, tx: number, ty: number }} DecalPlacement
 * @typedef {{ type: 'spikes', tx: number, ty: number, phaseOffset: number, roomIndex: number }} TrapPlacement
 * @typedef {{ id: number, type: 'goblin' | 'skeleton' | 'acolyte' | 'brute' | 'wraith', tx: number, ty: number, roomIndex: number, elite: boolean }} EnemySpawn
 * @typedef {{ seed: number, depth: number, w: number, h: number, grid: Uint8Array, solid: Uint8Array, roomOf: Int16Array, rooms: Room[],
 *   start: { tx: number, ty: number }, stairs: { tx: number, ty: number }, props: Placement[], decals: DecalPlacement[], traps: TrapPlacement[], enemies: EnemySpawn[] }} Floor
 */

/** @param {number} seed @param {Partial<typeof FLOOR_DEFAULTS>} [o] @returns {Floor} */
export function generateFloor(seed, o = {}) {
  const cfg = { ...FLOOR_DEFAULTS, ...o };
  const depth = cfg.depth | 0;
  const rng = createRng(hashInts(seed, 0xf100, depth));
  const { w, h } = cfg;
  const grid = new Uint8Array(w * h);
  const roomOf = new Int16Array(w * h).fill(-1);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? ROCK : grid[y * w + x]);
  const open = (x, y, ri = -1) => {
    if (x > 1 && y > 2 && x < w - 2 && y < h - 2) {
      grid[y * w + x] = OPEN;
      if (ri >= 0 && roomOf[y * w + x] < 0) roomOf[y * w + x] = ri;
    }
  };

  // 1. Place non-overlapping room bounding boxes
  /** @type {Room[]} */ const rooms = [];
  const want = rng.int(cfg.rooms[0], cfg.rooms[1]);
  for (let tries = 0; tries < 500 && rooms.length < want; tries++) {
    const rw = rng.int(cfg.roomW[0], cfg.roomW[1]), rh = rng.int(cfg.roomH[0], cfg.roomH[1]);
    const x = rng.int(2, w - rw - 3), y = rng.int(3, h - rh - 3);
    const m = cfg.margin;
    if (rooms.some((r) => x < r.x + r.w + m && x + rw + m > r.x && y < r.y + r.h + m && y + rh + m > r.y)) continue;
    rooms.push({ x, y, w: rw, h: rh, cx: x + (rw >> 1), cy: y + (rh >> 1), shape: 'rect', archetype: 'hall' });
  }
  rooms.sort((a, b) => a.cx - b.cx || a.cy - b.cy);

  // 2. Assign varied architectural room shapes before carving
  rooms.forEach((r, ri) => {
    if (ri === 0) { r.shape = r.w >= 11 && r.h >= 9 ? 'chamfer' : 'rect'; return; }
    const roll = rng.float();
    if (r.w >= 12 && r.h >= 10 && roll < 0.28) r.shape = 'cross';
    else if (r.w >= 12 && r.h >= 9 && roll < 0.52) r.shape = 'courtyard';
    else if (r.w >= 10 && r.h >= 8 && roll < 0.76) r.shape = 'chamfer';
    else r.shape = 'rect';
  });

  // Carve rooms into grid
  rooms.forEach((r, ri) => {
    const cutX = r.shape === 'cross' ? 2 : r.shape === 'chamfer' ? 2 : 0;
    const cutY = r.shape === 'cross' ? 2 : r.shape === 'chamfer' ? 2 : 0;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const lx = x - r.x, ly = y - r.y;
      const rx = r.x + r.w - 1 - x, ry = r.y + r.h - 1 - y;
      if (r.shape === 'chamfer') {
        if ((lx + ly < 2) || (rx + ly < 2) || (lx + ry < 2) || (rx + ry < 2)) continue;
      } else if (r.shape === 'cross') {
        if ((lx < cutX && ly < cutY) || (rx < cutX && ly < cutY) || (lx < cutX && ry < cutY) || (rx < cutX && ry < cutY)) continue;
      }
      open(x, y, ri);
    }
    // Courtyard rooms leave a central carved masonry island (forces circular kiting!)
    if (r.shape === 'courtyard') {
      const iw = r.w >= 14 ? 3 : 2, ih = r.h >= 11 ? 3 : 2;
      const ix0 = r.cx - (iw >> 1), iy0 = r.cy - (ih >> 1);
      for (let y = iy0; y < iy0 + ih; y++) for (let x = ix0; x < ix0 + iw; x++) {
        grid[y * w + x] = ROCK;
        roomOf[y * w + x] = -1;
      }
    }
  });

  // Anchor point inside a room that is guaranteed OPEN (for corridors & BFS)
  const roomAnchor = (r) => {
    if (at(r.cx, r.cy) === OPEN) return { x: r.cx, y: r.cy };
    for (let rad = 1; rad <= 4; rad++) {
      for (const [dx, dy] of [[0, -rad], [0, rad], [-rad, 0], [rad, 0]]) {
        if (at(r.cx + dx, r.cy + dy) === OPEN) return { x: r.cx + dx, y: r.cy + dy };
      }
    }
    return { x: r.x + 2, y: r.y + 2 };
  };

  // 3. Connect rooms with Prim's spanning tree + extra short loops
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
    if (d2(rooms[i], rooms[j]) < 28 * 28 && rng.chance(cfg.extraLinks)) links.push([i, j]);
  }
  const half = cfg.corridor >> 1;
  for (const [i, j] of links) {
    const a = roomAnchor(rooms[i]), b = roomAnchor(rooms[j]), hFirst = rng.chance(0.5);
    const cx = hFirst ? b.x : a.x, cy = hFirst ? a.y : b.y;
    const carve = (x0, y0, x1, y1) => {
      for (let x = Math.min(x0, x1) - half; x <= Math.max(x0, x1) + half; x++) {
        for (let y = Math.min(y0, y1) - half; y <= Math.max(y0, y1) + half; y++) open(x, y);
      }
    };
    carve(a.x, a.y, cx, cy); carve(cx, cy, b.x, b.y);
  }

  // 4. Pick start room (0) and farthest room (sanctum / stairs) by walking distance
  const startA = roomAnchor(rooms[0]);
  const start = { tx: startA.x, ty: startA.y };
  const dist = bfs(grid, w, h, start.tx, start.ty);
  let farIdx = rooms.length - 1, farD = -1;
  rooms.forEach((r, ri) => {
    const a = roomAnchor(r);
    const d = dist[a.y * w + a.x];
    if (d > farD) { farD = d; farIdx = ri; }
  });
  const far = rooms[farIdx];
  // If farthest room was a courtyard, clear its center so the 2x2 stairwell sits grandly in the middle!
  if (far.shape === 'courtyard') {
    far.shape = 'chamfer';
    for (let y = far.cy - 2; y <= far.cy + 2; y++) for (let x = far.cx - 2; x <= far.cx + 2; x++) open(x, y, farIdx);
  }
  const stairs = { tx: far.cx - 1, ty: far.cy - 1 };

  // 5. Assign distinct narrative & tactical room archetypes
  rooms[0].archetype = 'start';
  rooms[farIdx].archetype = 'sanctum';
  const middle = rooms
    .map((r, i) => ({ r, i, d: dist[roomAnchor(r).y * w + roomAnchor(r).x] }))
    .filter((e) => e.i !== 0 && e.i !== farIdx)
    .sort((a, b) => a.d - b.d);

  // Pick 1 shrine, 1 treasure vault, 1-2 spike gauntlets, and mix of halls & crypts
  let shrineIdx = -1, vaultIdx = -1;
  if (middle.length >= 2) {
    const shrineCand = middle[Math.floor(middle.length * 0.45)];
    shrineIdx = shrineCand.i;
    rooms[shrineIdx].archetype = 'shrine';
    // Clear courtyard island if shrine picked it so the altar + rune circle shine at center
    if (rooms[shrineIdx].shape === 'courtyard') {
      rooms[shrineIdx].shape = 'cross';
      const sr = rooms[shrineIdx];
      for (let y = sr.cy - 2; y <= sr.cy + 2; y++) for (let x = sr.cx - 2; x <= sr.cx + 2; x++) open(x, y, shrineIdx);
    }
  }
  if (middle.length >= 3) {
    const vaultCand = middle[middle.length - 1];
    vaultIdx = vaultCand.i;
    rooms[vaultIdx].archetype = 'vault';
  }
  let gauntlets = 0;
  for (const e of middle) {
    if (e.i === shrineIdx || e.i === vaultIdx) continue;
    const roll = rng.float();
    if (gauntlets < 2 && e.r.w >= 10 && e.r.h >= 8 && roll < 0.32) {
      e.r.archetype = 'gauntlet';
      gauntlets++;
    } else if (roll < 0.65) {
      e.r.archetype = 'hall';
    } else {
      e.r.archetype = 'crypt';
    }
  }

  // 6. Props, floor decals, wall mounts, traps, and enemy squads
  /** @type {Placement[]} */ const props = [];
  /** @type {DecalPlacement[]} */ const decals = [];
  /** @type {TrapPlacement[]} */ const traps = [];
  /** @type {EnemySpawn[]} */ const enemies = [];
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) solid[i] = grid[i] === OPEN ? 0 : 1;

  const reserved = new Set();
  const reserve = (x, y, rad = 1) => {
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) reserved.add((y + dy) * w + (x + dx));
  };
  reserve(start.tx, start.ty, 2);
  for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) reserve(stairs.tx + dx, stairs.ty + dy, 1);

  const isDoorMouth = (x, y) => {
    // Avoid blocking narrow corridor entrances into rooms
    let openN = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (at(x + dx, y + dy) === OPEN) openN++;
    if (openN <= 2) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (at(nx, ny) === OPEN && roomOf[ny * w + nx] < 0) return true;
    }
    return false;
  };
  const free = (x, y, allowDoor = false) => at(x, y) === OPEN && !reserved.has(y * w + x) && (allowDoor || !isDoorMouth(x, y));
  const placeProp = (art, x, y, params, blocks, extra = {}) => {
    props.push({ art, params, tx: x, ty: y, blocks, ...extra });
    reserve(x, y, blocks ? 1 : 0);
    if (blocks) solid[y * w + x] = 1;
  };
  const wallUsed = new Set();
  const placeWallMount = (art, x, y, params, roomIndex) => {
    // Wall mount sits on the north brick face tile (x, y) where (x, y) is ROCK and (x, y+1) is OPEN
    const key = y * w + x;
    if (wallUsed.has(key) || wallUsed.has(key - 1) || wallUsed.has(key + 1)) return false;
    if (at(x, y) !== ROCK || at(x, y + 1) !== OPEN) return false;
    wallUsed.add(key);
    props.push({ art, params, tx: x, ty: y, blocks: false, wallMount: true, roomIndex });
    return true;
  };

  let nextEnemyId = 1;

  rooms.forEach((r, ri) => {
    const pr = createRng(hashInts(seed, 0x9a0b, ri, depth));
    const arch = r.archetype;

    // Collect valid north brick wall face positions inside this room
    const northFaces = [];
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
        if (at(x, y) === OPEN && at(x, y - 1) === ROCK && at(x - 1, y - 1) === ROCK && at(x + 1, y - 1) === ROCK) {
          northFaces.push({ x, y });
        }
      }
    }
    // Prefer top-row north wall faces
    const topNorth = northFaces.filter((p) => p.y === r.y);
    const northCandidates = topNorth.length ? topNorth : northFaces;

    // A. Wall-mounted torches & heraldic banners
    const bannerColor = arch === 'shrine' ? 'arcane' : arch === 'crypt' ? 'violet' : 'blood';
    if (northCandidates.length >= 3) {
      const midN = northCandidates[northCandidates.length >> 1];
      if (arch === 'start' || arch === 'sanctum' || arch === 'hall' || arch === 'vault') {
        placeWallMount('dungeon.banner', midN.x, midN.y - 1, { color: bannerColor }, ri);
      }
      // Flanking wall torches
      const leftN = northCandidates[0], rightN = northCandidates[northCandidates.length - 1];
      if (arch !== 'crypt' || pr.chance(0.5)) {
        placeWallMount('dungeon.torch', leftN.x, leftN.y - 1, { frame: pr.int(0, 3) }, ri);
      }
      if (rightN.x - leftN.x >= 4 && pr.chance(0.8)) {
        placeWallMount('dungeon.torch', rightN.x, rightN.y - 1, { frame: pr.int(0, 3) }, ri);
      }
    }

    // B. Standing braziers (lit warm fire pools!)
    const brazierSpots = northCandidates.filter((p) => !wallUsed.has((p.y - 1) * w + p.x) && free(p.x, p.y));
    const wantBraziers = arch === 'sanctum' || arch === 'start' ? 2 : arch === 'crypt' ? pr.int(0, 1) : r.w >= 10 ? pr.int(1, 2) : 1;
    for (let k = 0; k < wantBraziers && brazierSpots.length; k++) {
      const idx = k === 0 ? 0 : brazierSpots.length - 1;
      const sp = brazierSpots.splice(idx, 1)[0];
      if (free(sp.x, sp.y)) {
        placeProp('dungeon.brazier', sp.x, sp.y, { lit: arch === 'start' || arch === 'sanctum' || pr.chance(0.88), frame: pr.int(0, 3) }, true, { roomIndex: ri });
      }
    }

    // C. Archetype-specific architectural centerpieces & floor decals
    if (arch === 'sanctum') {
      // Ceremonial 2-tile-wide crimson carpet centered on the 2x2 descending stairwell + glowing rune circle!
      decals.push({ art: 'dungeon.rune_circle', params: { color: 'arcane' }, tx: stairs.tx + 1, ty: stairs.ty + 1, ox: -8, oy: -8 });
      for (let y = r.y + 1; y < r.y + r.h - 1; y++) {
        if (y >= stairs.ty && y <= stairs.ty + 1) continue;
        const tb = (y === r.y + 1 ? 't' : '') + (y === r.y + r.h - 2 ? 'b' : '');
        if (at(stairs.tx, y) === OPEN) decals.push({ art: 'dungeon.carpet', params: { edges: 'l' + tb, medallion: false }, tx: stairs.tx, ty: y });
        if (at(stairs.tx + 1, y) === OPEN) decals.push({ art: 'dungeon.carpet', params: { edges: 'r' + tb, medallion: false }, tx: stairs.tx + 1, ty: y });
      }
      // Flanking guardian pillars
      const pxs = [r.x + 2, r.x + r.w - 3], pys = [r.y + 2, r.y + r.h - 3];
      for (const py of pys) for (const px of pxs) {
        if (free(px, py)) placeProp('dungeon.pillar', px, py, { broken: pr.chance(0.15), mossy: pr.chance(0.6) }, true, { roomIndex: ri });
      }
    } else if (arch === 'shrine') {
      const kind = pr.chance(0.65) ? 'arcane' : 'blood';
      decals.push({ art: 'dungeon.rune_circle', params: { color: kind }, tx: r.cx, ty: r.cy });
      if (free(r.cx, r.cy, true)) {
        placeProp('dungeon.altar', r.cx, r.cy, { kind, used: false, frame: 0 }, true, { interactive: 'altar', roomIndex: ri });
      }
      // Corner bone offerings
      for (const [bx, by] of [[r.x + 1, r.y + r.h - 2], [r.x + r.w - 2, r.y + r.h - 2]]) {
        if (at(bx, by) === OPEN) decals.push({ art: 'dungeon.bones', params: { blade: pr.chance(0.5) }, tx: bx, ty: by });
      }
    } else if (arch === 'vault') {
      // Treasure chest centerpiece + crates & carpet
      const anchor = roomAnchor(r);
      if (free(anchor.x, anchor.y, true)) {
        placeProp('dungeon.chest', anchor.x, anchor.y, { open: false }, true, { interactive: 'chest', roomIndex: ri });
      }
      for (let k = 0; k < 4; k++) {
        const cx = pr.int(r.x + 1, r.x + r.w - 2), cy = pr.int(r.y + 1, r.y + r.h - 2);
        if (free(cx, cy)) placeProp('dungeon.crate', cx, cy, { broken: false }, true, { destructible: true, roomIndex: ri });
      }
    } else if (arch === 'hall') {
      // Grand colonnade: woven crimson carpet runner + symmetric fluted pillars
      const horiz = r.w > r.h + 2;
      if (horiz && r.shape !== 'courtyard') {
        for (let x = r.x + 2; x <= r.x + r.w - 3; x++) {
          if (at(x, r.cy) === OPEN) {
            const edges = 'tb' + (x === r.x + 2 ? 'l' : '') + (x === r.x + r.w - 3 ? 'r' : '');
            decals.push({ art: 'dungeon.carpet', params: { edges, medallion: (x & 1) === 0 }, tx: x, ty: r.cy });
          }
        }
      } else if (r.shape !== 'courtyard') {
        for (let y = r.y + 1; y <= r.y + r.h - 2; y++) {
          if (at(r.cx, y) === OPEN) {
            const edges = 'lr' + (y === r.y + 1 ? 't' : '') + (y === r.y + r.h - 2 ? 'b' : '');
            decals.push({ art: 'dungeon.carpet', params: { edges, medallion: (y & 1) === 0 }, tx: r.cx, ty: y });
          }
        }
      }
      if (r.w >= 10 && r.h >= 8 && r.shape !== 'courtyard') {
        const pxs = [r.x + 2, r.x + r.w - 3], pys = [r.y + 2, r.y + r.h - 3];
        for (const py of pys) for (const px of pxs) {
          if (free(px, py)) placeProp('dungeon.pillar', px, py, { broken: pr.chance(0.28), mossy: pr.chance(0.7) }, true, { roomIndex: ri });
        }
      }
    } else if (arch === 'gauntlet') {
      // Tactical spike-trap lanes around pillars (always leaves wide walkable bypass!)
      const spots = [
        [r.cx - 2, r.cy], [r.cx + 2, r.cy],
        [r.cx, r.cy - 2], [r.cx, r.cy + 2],
        [r.cx - 2, r.cy - 1], [r.cx + 2, r.cy + 1],
      ];
      spots.forEach(([tx, ty], ti) => {
        if (at(tx, ty) === OPEN && !reserved.has(ty * w + tx) && !isDoorMouth(tx, ty)) {
          traps.push({ type: 'spikes', tx, ty, phaseOffset: (ti % 2) * 90, roomIndex: ri });
          reserve(tx, ty, 0);
        }
      });
      if (free(r.cx, r.cy)) placeProp('dungeon.pillar', r.cx, r.cy, { broken: true, mossy: true }, true, { roomIndex: ri });
    } else if (arch === 'crypt') {
      // Ossuary: iron grates, scattered bones, broken pillars
      if (at(r.cx, r.cy) === OPEN) decals.push({ art: 'dungeon.grate', params: { mossy: true }, tx: r.cx, ty: r.cy });
      for (let k = 0; k < 2; k++) {
        const bx = pr.int(r.x + 1, r.x + r.w - 2), by = pr.int(r.y + 1, r.y + r.h - 2);
        if (at(bx, by) === OPEN) decals.push({ art: 'dungeon.bones', params: { blade: pr.chance(0.55) }, tx: bx, ty: by });
      }
      if (r.w >= 10 && r.h >= 8 && r.shape !== 'courtyard') {
        const pxs = [r.x + 2, r.x + r.w - 3], pys = [r.y + 2, r.y + r.h - 3];
        for (const py of pys) for (const px of pxs) {
          if (free(px, py) && pr.chance(0.7)) placeProp('dungeon.pillar', px, py, { broken: pr.chance(0.55), mossy: true }, true, { roomIndex: ri });
        }
      }
    }

    // D. Smashable clay urns & supply crates tucked into room corners/edges
    const edgeCorners = [
      [r.x, r.y], [r.x + r.w - 1, r.y], [r.x, r.y + r.h - 1], [r.x + r.w - 1, r.y + r.h - 1],
      [r.x + 1, r.y + 1], [r.x + r.w - 2, r.y + 1], [r.x + 1, r.y + r.h - 2], [r.x + r.w - 2, r.y + r.h - 2],
    ];
    let placedBreakables = 0;
    const maxBreakables = arch === 'start' ? 2 : 3;
    for (const [x, y] of edgeCorners) {
      if (placedBreakables >= maxBreakables) break;
      const walls = (at(x - 1, y) === ROCK) + (at(x + 1, y) === ROCK) + (at(x, y - 1) === ROCK) + (at(x, y + 1) === ROCK);
      if (walls >= 1 && free(x, y) && pr.chance(0.55)) {
        const isCrate = arch === 'vault' || (arch !== 'start' && pr.chance(0.35));
        placeProp(isCrate ? 'dungeon.crate' : 'dungeon.urn', x, y, { broken: false }, true, { destructible: true, roomIndex: ri });
        placedBreakables++;
      }
    }

    // E. Loose stone rubble decals (never blocking)
    for (let k = pr.int(1, 3); k > 0; k--) {
      const rx = pr.int(r.x + 1, r.x + r.w - 2), ry = pr.int(r.y + 1, r.y + r.h - 2);
      if (at(rx, ry) === OPEN && !reserved.has(ry * w + rx)) {
        decals.push({ art: 'dungeon.rubble', params: { count: pr.int(3, 6) }, tx: rx, ty: ry });
      }
    }

    // F. Tactical Enemy Squad Spawns (every room except 'start'!)
    if (arch !== 'start') {
      const squad = buildSquad(arch, depth, pr);
      const usedEnemyTile = new Set();
      for (const spec of squad) {
        let placed = null;
        for (let attempt = 0; attempt < 36; attempt++) {
          const ex = pr.int(r.x + 1, r.x + r.w - 2);
          const ey = pr.int(r.y + 1, r.y + r.h - 2);
          const k = ey * w + ex;
          if (at(ex, ey) !== OPEN || solid[k] !== 0 || usedEnemyTile.has(k)) continue;
          if (Math.hypot(ex - start.tx, ey - start.ty) < 6) continue;
          // Keep enemies off stairs 2x2 footprint
          if (ex >= stairs.tx && ex <= stairs.tx + 1 && ey >= stairs.ty && ey <= stairs.ty + 1) continue;
          placed = { tx: ex, ty: ey };
          usedEnemyTile.add(k);
          break;
        }
        if (placed) {
          enemies.push({ id: nextEnemyId++, type: spec.type, tx: placed.tx, ty: placed.ty, roomIndex: ri, elite: !!spec.elite });
        }
      }
    }
  });

  return { seed, depth, w, h, grid, solid, roomOf, rooms, start, stairs, props, decals, traps, enemies };
}

/** Compose interesting, synergistic enemy squads per room archetype and dungeon depth. */
function buildSquad(arch, depth, rng) {
  const extra = Math.min(2, Math.floor(depth / 2));
  if (arch === 'sanctum') {
    // Boss/Guardian arena: Executioner juggernaut + Acolyte + escort!
    const list = [
      { type: 'brute', elite: true },
      { type: 'acolyte', elite: depth >= 2 },
      { type: 'skeleton', elite: false },
      { type: depth >= 1 ? 'wraith' : 'goblin', elite: false },
    ];
    for (let i = 0; i < extra; i++) list.push({ type: rng.pick(['goblin', 'skeleton', 'wraith']), elite: false });
    return list;
  }
  if (arch === 'vault') {
    const list = [
      { type: depth >= 1 ? 'brute' : 'skeleton', elite: true },
      { type: 'goblin', elite: false },
      { type: 'acolyte', elite: false },
    ];
    if (extra > 0) list.push({ type: 'wraith', elite: false });
    return list;
  }
  if (arch === 'shrine') {
    return [
      { type: 'acolyte', elite: depth >= 1 },
      { type: 'wraith', elite: false },
      { type: 'skeleton', elite: false },
    ];
  }
  if (arch === 'gauntlet') {
    return [
      { type: 'skeleton', elite: false },
      { type: 'goblin', elite: false },
      { type: 'goblin', elite: false },
      ...(depth >= 1 ? [{ type: 'wraith', elite: false }] : []),
    ];
  }
  if (arch === 'crypt') {
    const templates = [
      [{ type: 'wraith' }, { type: 'skeleton' }, { type: 'goblin' }],
      [{ type: 'goblin' }, { type: 'goblin' }, { type: 'acolyte' }],
      [{ type: 'skeleton' }, { type: 'skeleton' }, { type: 'wraith' }],
    ];
    const sq = rng.pick(templates).map((s) => ({ ...s, elite: false }));
    if (extra > 0) sq.push({ type: rng.pick(['goblin', 'wraith']), elite: false });
    return sq;
  }
  // 'hall': classic synergistic melee + flanker + caster combos
  const templates = [
    [{ type: 'skeleton' }, { type: 'goblin' }, { type: 'goblin' }],
    [{ type: 'skeleton' }, { type: 'acolyte' }, { type: 'goblin' }],
    [{ type: 'brute', elite: false }, { type: 'goblin' }],
    [{ type: 'goblin' }, { type: 'goblin' }, { type: 'wraith' }],
  ];
  const sq = rng.pick(templates).map((s) => ({ ...s, elite: !!s.elite }));
  if (extra > 0) sq.push({ type: rng.pick(['skeleton', 'acolyte', 'goblin']), elite: false });
  return sq;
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
 * blocking props never cut the floor in two, and every enemy spawns on reachable open floor.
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
  for (const e of f.enemies ?? []) {
    const i = idx(e.tx, e.ty);
    if (f.solid[i] !== 0 || walk[i] < 0) { problems.push(`enemy ${e.type} at ${e.tx},${e.ty} not on reachable floor`); break; }
  }
  return problems;
}
