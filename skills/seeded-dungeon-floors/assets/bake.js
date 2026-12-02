// Copied from pixel-arpg-starter/src/world/bake.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Floor layout + seed -> pixels. Tiles and flat decals go into one big layer; standing
// props become sprites, y-sorted with the actors at draw time; anything that glows
// contributes a light. DOM-free: runs in the bake worker, on the main thread when the
// game is stepped, and in Node for tools/check.mjs.

import { PixelBuf } from './pixelbuf.js';
import { hashInts, rand01, fbm } from './rng.js';
import { bakeArt, artLight, getArt } from './registry.js';
import { generateFloor, validateFloor, OPEN, THEME_FLOOR } from './floorgen.js';
import { LIGHTING } from './palette.js';
import { TILE } from './tiles.js';

/**
 * @typedef {{ art: string, params: Record<string, any>, x: number, y: number, sortY: number, buf: PixelBuf, tx: number, ty: number, blocks: boolean }} Sprite  x, y = top-left in world pixels
 * @typedef {{ x: number, y: number, z: number, radius: number, color: number, intensity: number, flicker: number, tag?: string }} Light
 * @typedef {{ floor: import('./floorgen.js').Floor, layer: PixelBuf, sprites: Sprite[], lights: Light[], ms: number }} BakedFloor
 */

const hasArt = (id) => { try { getArt(id); return true; } catch { return false; } };

/** Generate a floor, retrying with a salted seed if validation fails (rare). Depth scales its enemies. */
export function buildFloor(seed, depth = 0) {
  for (let salt = 0; salt < 8; salt++) {
    const f = generateFloor(salt ? hashInts(seed, salt) : seed, { depth });
    const problems = validateFloor(f);
    if (!problems.length) { f.seed = seed; return f; }
    if (salt === 7) throw new Error(`floor ${seed} failed validation: ${problems.join('; ')}`);
  }
  throw new Error('unreachable');
}

/** @param {import('./floorgen.js').Floor} f @returns {BakedFloor} */
export function bakeFloor(f) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const layer = new PixelBuf(f.w * TILE, f.h * TILE);
  const at = (x, y) => (x < 0 || y < 0 || x >= f.w || y >= f.h ? 0 : f.grid[y * f.w + x]);
  const nearOpen = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy) === OPEN) return true; return false; };

  // each room's theme picks its floor style; corridors are slate. Styles that run across
  // tiles (crypt slabs, cave earth, shrine inlay) take the tile's position and the room as region.
  /** rock inside a room's bounds (a ring hall's core): painted as wall top, not left as void */
  const inRoomBox = (x, y) => f.rooms.some((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h);
  const regionAt = (x, y) => (x < 0 || y < 0 || x >= f.w || y >= f.h || !f.region ? -1 : f.region[y * f.w + x]);
  const themeAt = (x, y) => { const r = regionAt(x, y); return r >= 0 ? f.rooms[r].theme : 'corridor'; };
  /** a wall takes the style of the room it faces: rough rock beside caves, brick elsewhere */
  const wallStyle = (x, y) => {
    for (const [dx, dy] of [[0, 1], [0, 2], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1]]) if (at(x + dx, y + dy) === OPEN) return themeAt(x + dx, y + dy) === 'cave' ? 'cave' : 'brick';
    return 'brick';
  };
  for (let ty = 0; ty < f.h; ty++) for (let tx = 0; tx < f.w; tx++) {
    const seed = hashInts(f.seed, tx, ty);
    if (at(tx, ty) === OPEN) {
      const theme = themeAt(tx, ty), style = THEME_FLOOR[theme] ?? 'slate';
      const mossy = fbm(hashInts(f.seed, 0x3055), tx * 16, ty * 16, 90) + (theme === 'cave' ? 0.18 : theme === 'crypt' ? 0.06 : 0);
      layer.blit(bakeArt('dungeon.floor', {
        style, tx, ty, region: regionAt(tx, ty) + 1,
        layout: Math.floor(rand01(seed, 1) * 4),
        moss: mossy > 0.6 ? Math.min(1, (mossy - 0.6) * 2.5) : 0,
        crack: rand01(seed, 2) < 0.07,
      }, seed), tx * TILE, ty * TILE);
    } else if (at(tx, ty + 1) === OPEN) {
      // a north wall two tiles tall where there is rock above for its top: lower face here, upper face above
      const tall = at(tx, ty - 1) !== OPEN && at(tx, ty - 2) !== OPEN && at(tx - 1, ty - 1) !== OPEN && at(tx + 1, ty - 1) !== OPEN;
      layer.blit(bakeArt('dungeon.wall', { face: true, tier: tall ? 'lower' : 'single', style: wallStyle(tx, ty), tx, ty, region: regionAt(tx, ty + 1) + 1 }, seed), tx * TILE, ty * TILE);
    } else if (at(tx, ty + 2) === OPEN && at(tx, ty + 1) !== OPEN && at(tx, ty - 1) !== OPEN && at(tx - 1, ty) !== OPEN && at(tx + 1, ty) !== OPEN) {
      layer.blit(bakeArt('dungeon.wall', { face: true, tier: 'upper', style: wallStyle(tx, ty + 1), tx, ty, region: regionAt(tx, ty + 2) + 1 }, seed), tx * TILE, ty * TILE);
    } else if (nearOpen(tx, ty) || at(tx, ty + 2) === OPEN || at(tx, ty + 3) === OPEN || inRoomBox(tx, ty)) {
      // wall top; deep rock with no open floor nearby stays empty (renders as void)
      const trim = (at(tx, ty - 1) === OPEN ? 'n' : '') + (at(tx + 1, ty) === OPEN ? 'e' : '') + (at(tx - 1, ty) === OPEN ? 'w' : '');
      layer.blit(bakeArt('dungeon.wall', { face: false, trim, style: wallStyle(tx, ty), tx, ty, region: 0 }, seed), tx * TILE, ty * TILE);
    }
  }

  /** @type {Light[]} */ const lights = [];
  const addLight = (art, params, ox, oy, tag) => {
    const L = artLight(art, params);
    if (L) lights.push({ x: ox + L.dx, y: oy + L.dy, z: L.z ?? LIGHTING.LIGHT_Z, radius: L.radius, color: L.color, intensity: L.intensity, flicker: L.flicker ?? 0, ...(tag ? { tag } : {}) });
  };

  const stairs = { sealed: !!f.sealed };
  const st = bakeArt('dungeon.stairs', stairs, hashInts(f.seed, f.stairs.tx, f.stairs.ty));
  layer.blit(st, f.stairs.tx * TILE, f.stairs.ty * TILE);
  addLight('dungeon.stairs', stairs, f.stairs.tx * TILE, f.stairs.ty * TILE);
  if (lights.length) lights[lights.length - 1].tag = 'stairs';   // the game swaps it when the stairs unseal

  /** @type {Sprite[]} */ const sprites = [];
  for (const p of f.props) {
    if (!hasArt(p.art)) continue;   // a piece not painted yet: leave its spot empty rather than fail the floor
    const def = getArt(p.art), buf = bakeArt(p.art, p.params, hashInts(f.seed, p.tx, p.ty));
    const a = def.anchor ?? { x: buf.w >> 1, y: buf.h - 1 };
    // the anchor sits at the bottom centre of the prop's footprint; a wall mount's at the foot of its wall face
    const ax = p.tx * TILE + ((p.fw ?? 1) * TILE >> 1), ay = p.ty * TILE + (p.wall ? TILE - 1 : TILE - 2);
    if (def.kind === 'decal') layer.blit(buf, ax - a.x, ay - a.y);
    // flat pieces (spike plates) sort with their tile's top edge, so anyone standing on them draws over them
    else sprites.push({ art: p.art, params: p.params, x: ax - a.x, y: ay - a.y, sortY: p.flat ? p.ty * TILE : ay, buf, tx: p.tx, ty: p.ty, blocks: p.blocks, trap: p.trap });
    addLight(p.art, p.params, ax, ay, `${p.art}@${p.tx},${p.ty}`);
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { floor: f, layer, sprites, lights, ms: t1 - t0 };
}

/** Plain-object form for postMessage, and the list of buffers to transfer. */
export function bakedToTransfer(b) {
  const transfer = [b.layer.color.buffer, b.layer.data.buffer, b.floor.grid.buffer, b.floor.solid.buffer, b.floor.region.buffer];
  const sprites = b.sprites.map((s) => { transfer.push(s.buf.color.buffer, s.buf.data.buffer); return { ...s, buf: s.buf.toTransfer() }; });
  return { msg: { floor: b.floor, layer: b.layer.toTransfer(), sprites, lights: b.lights, ms: b.ms }, transfer };
}

export function bakedFromTransfer(m) {
  return { floor: m.floor, layer: PixelBuf.fromTransfer(m.layer), sprites: m.sprites.map((s) => ({ ...s, buf: PixelBuf.fromTransfer(s.buf) })), lights: m.lights, ms: m.ms };
}
