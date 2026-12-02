// Copied from pixel-arpg-starter/src/world/bake.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Floor layout + seed -> pixels. Tiles and flat decals go into one big layer; standing
// props become sprites, y-sorted with the actors at draw time; anything that glows
// contributes a light; walls and pillars populate a per-tile light occlusion map.
// DOM-free: runs in the bake worker, on the main thread when stepped, and in Node checks.

import { PixelBuf } from './pixelbuf.js';
import { hashInts, rand01, fbm } from './rng.js';
import { bakeArt, artLight, getArt } from './registry.js';
import { generateFloor, validateFloor, OPEN, ROCK } from './floorgen.js';
import { LIGHTING } from './palette.js';
import { TILE } from './tiles.js';

/**
 * @typedef {{ id: number, art: string, params: Record<string, any>, tx: number, ty: number, x: number, y: number, sortY: number, buf: PixelBuf, blocks: boolean, destructible?: boolean, interactive?: string, wallMount?: boolean, roomIndex?: number }} Sprite
 * @typedef {{ x: number, y: number, z: number, radius: number, color: number, intensity: number, flicker: number, propId?: number }} Light
 * @typedef {{ floor: import('./floorgen.js').Floor, layer: PixelBuf, occ: Uint8Array, sprites: Sprite[], lights: Light[], ms: number }} BakedFloor
 */

/** Generate a floor, retrying with a salted seed if validation fails (rare). */
export function buildFloor(seed, opts = {}) {
  for (let salt = 0; salt < 12; salt++) {
    const f = generateFloor(salt ? hashInts(seed, salt) : seed, opts);
    const problems = validateFloor(f);
    if (!problems.length) { f.seed = seed; return f; }
    if (salt === 11) throw new Error(`floor ${seed} failed validation: ${problems.join('; ')}`);
  }
  throw new Error('unreachable');
}

/** @param {import('./floorgen.js').Floor} f @returns {BakedFloor} */
export function bakeFloor(f) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const layer = new PixelBuf(f.w * TILE, f.h * TILE);
  const occ = new Uint8Array(f.w * f.h);
  const at = (x, y) => (x < 0 || y < 0 || x >= f.w || y >= f.h ? ROCK : f.grid[y * f.w + x]);
  const nearOpen = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy) === OPEN) return true;
    return false;
  };
  const mossSeed = hashInts(f.seed, 0x3055);

  // 1. Tiles + occlusion base (255 = solid wall, 0 = open floor)
  for (let ty = 0; ty < f.h; ty++) for (let tx = 0; tx < f.w; tx++) {
    const seed = hashInts(f.seed, tx, ty);
    const mossVal = fbm(mossSeed, tx * 16, ty * 16, 84);
    if (at(tx, ty) === OPEN) {
      const ri = f.roomOf ? f.roomOf[ty * f.w + tx] : -1;
      const arch = ri >= 0 && f.rooms[ri] ? f.rooms[ri].archetype : 'corridor';
      const theme = arch === 'sanctum' || arch === 'shrine' ? 'sanctum' : arch === 'crypt' ? 'crypt' : 'stone';
      const ao = (at(tx, ty - 1) === ROCK ? 'n' : '')
        + (at(tx - 1, ty) === ROCK ? 'w' : '')
        + (at(tx + 1, ty) === ROCK ? 'e' : '');
      const layout = theme === 'sanctum' && rand01(seed, 5) < 0.45 ? 4 : Math.floor(rand01(seed, 1) * 4);
      const moss = mossVal > 0.56 ? (mossVal - 0.56) * 2.4 : 0;
      layer.blit(bakeArt('dungeon.floor', {
        layout,
        moss: theme === 'sanctum' ? moss * 0.35 : moss,
        crack: rand01(seed, 2) < (theme === 'crypt' ? 0.14 : 0.08),
        theme,
        ao,
      }, seed), tx * TILE, ty * TILE);
    } else {
      occ[ty * f.w + tx] = 255;
      if (at(tx, ty + 1) === OPEN) {
        layer.blit(bakeArt('dungeon.wall', { face: true, mossy: mossVal > 0.58 }, seed), tx * TILE, ty * TILE);
      } else if (nearOpen(tx, ty) || at(tx, ty + 2) === OPEN) {
        // Wall cap: pale coping trim on edges directly bordering open floor
        const trim = (at(tx, ty - 1) === OPEN ? 'n' : '')
          + (at(tx + 1, ty) === OPEN ? 'e' : '')
          + (at(tx - 1, ty) === OPEN ? 'w' : '');
        layer.blit(bakeArt('dungeon.wall', { face: false, trim }, seed), tx * TILE, ty * TILE);
      }
    }
  }

  /** @type {Light[]} */ const lights = [];
  const addLight = (art, params, ox, oy, propId) => {
    const L = artLight(art, params);
    if (L) lights.push({ x: ox + L.dx, y: oy + L.dy, z: L.z ?? LIGHTING.LIGHT_Z, radius: L.radius, color: L.color, intensity: L.intensity, flicker: L.flicker ?? 0, propId });
  };

  // 2. Bake flat floor decals (carpets, rune circles, grates, bones, rubble) into the floor layer
  for (const d of f.decals ?? []) {
    const def = getArt(d.art);
    const buf = bakeArt(d.art, d.params, hashInts(f.seed, d.tx, d.ty, 0xdca1));
    if (def.size.w === TILE && def.size.h === TILE && !def.anchor) {
      layer.blit(buf, d.tx * TILE, d.ty * TILE);
    } else {
      const a = def.anchor ?? { x: buf.w >> 1, y: buf.h >> 1 };
      const ax = d.tx * TILE + (TILE >> 1) + (d.ox ?? 0), ay = d.ty * TILE + (TILE >> 1) + (d.oy ?? 0);
      layer.blit(buf, ax - a.x, ay - a.y);
    }
  }

  // 3. Bake stairwell on top of floor & decals
  const st = bakeArt('dungeon.stairs', {}, hashInts(f.seed, f.stairs.tx, f.stairs.ty));
  layer.blit(st, f.stairs.tx * TILE, f.stairs.ty * TILE);
  addLight('dungeon.stairs', {}, f.stairs.tx * TILE, f.stairs.ty * TILE);

  // 4. Standing props & wall mounts (y-sorted sprites)
  /** @type {Sprite[]} */ const sprites = [];
  let propId = 1;
  for (const p of f.props) {
    const id = propId++;
    const def = getArt(p.art), buf = bakeArt(p.art, p.params, hashInts(f.seed, p.tx, p.ty));
    const a = def.anchor ?? { x: buf.w >> 1, y: buf.h - 1 };
    let ax, ay, sortY;
    if (p.wallMount) {
      // Mounted directly on the north brick wall face: always sorts behind actors on the floor below
      ax = p.tx * TILE + (TILE >> 1);
      ay = (p.ty + 1) * TILE - 1;
      sortY = p.ty * TILE + 2;
    } else {
      ax = p.tx * TILE + (TILE >> 1);
      ay = p.ty * TILE + TILE - 2;
      sortY = ay;
    }
    if (def.kind === 'decal') {
      layer.blit(buf, ax - a.x, ay - a.y);
    } else {
      sprites.push({
        id, art: p.art, params: p.params, tx: p.tx, ty: p.ty,
        x: ax - a.x, y: ay - a.y, sortY, buf,
        blocks: !!p.blocks, destructible: !!p.destructible, interactive: p.interactive, wallMount: !!p.wallMount, roomIndex: p.roomIndex,
      });
    }
    // Tall intact pillars cast dramatic soft dynamic shadows in WebGL2!
    if (p.art === 'dungeon.pillar' && !p.params?.broken) occ[p.ty * f.w + p.tx] = 160;
    addLight(p.art, p.params, ax, ay, id);
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { floor: f, layer, occ, sprites, lights, ms: t1 - t0 };
}

/** Plain-object form for postMessage, and the list of buffers to transfer. */
export function bakedToTransfer(b) {
  const transfer = [b.layer.color.buffer, b.layer.data.buffer, b.occ.buffer, b.floor.grid.buffer, b.floor.solid.buffer, b.floor.roomOf.buffer];
  const sprites = b.sprites.map((s) => { transfer.push(s.buf.color.buffer, s.buf.data.buffer); return { ...s, buf: s.buf.toTransfer() }; });
  return { msg: { floor: b.floor, layer: b.layer.toTransfer(), occ: b.occ, sprites, lights: b.lights, ms: b.ms }, transfer };
}

export function bakedFromTransfer(m) {
  return { floor: m.floor, layer: PixelBuf.fromTransfer(m.layer), occ: m.occ, sprites: m.sprites.map((s) => ({ ...s, buf: PixelBuf.fromTransfer(s.buf) })), lights: m.lights, ms: m.ms };
}
