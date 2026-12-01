// Copied from pixel-arpg-starter/src/world/bake.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Floor layout + seed -> pixels. Tiles and flat decals go into one big layer; standing
// props become sprites, y-sorted with the actors at draw time; anything that glows
// contributes a light. DOM-free: runs in the bake worker, on the main thread when the
// game is stepped, and in Node for tools/check.mjs.

import { PixelBuf } from './pixelbuf.js';
import { hashInts, rand01, fbm } from './rng.js';
import { bakeArt, artLight, getArt } from './registry.js';
import { generateFloor, validateFloor, OPEN } from './floorgen.js';
import { LIGHTING } from './palette.js';
import { TILE } from './tiles.js';

/**
 * @typedef {{ art: string, params: Record<string, any>, x: number, y: number, sortY: number, buf: PixelBuf }} Sprite  x, y = top-left in world pixels
 * @typedef {{ x: number, y: number, z: number, radius: number, color: number, intensity: number, flicker: number }} Light
 * @typedef {{ floor: import('./floorgen.js').Floor, layer: PixelBuf, sprites: Sprite[], lights: Light[], ms: number }} BakedFloor
 */

/** Generate a floor, retrying with a salted seed if validation fails (rare). */
export function buildFloor(seed) {
  for (let salt = 0; salt < 8; salt++) {
    const f = generateFloor(salt ? hashInts(seed, salt) : seed);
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

  for (let ty = 0; ty < f.h; ty++) for (let tx = 0; tx < f.w; tx++) {
    const seed = hashInts(f.seed, tx, ty);
    if (at(tx, ty) === OPEN) {
      const moss = fbm(hashInts(f.seed, 0x3055), tx * 16, ty * 16, 90);
      layer.blit(bakeArt('dungeon.floor', {
        layout: Math.floor(rand01(seed, 1) * 4),
        moss: moss > 0.6 ? (moss - 0.6) * 2.5 : 0,
        crack: rand01(seed, 2) < 0.07,
      }, seed), tx * TILE, ty * TILE);
    } else if (at(tx, ty + 1) === OPEN) {
      layer.blit(bakeArt('dungeon.wall', { face: true }, seed), tx * TILE, ty * TILE);
    } else if (nearOpen(tx, ty) || at(tx, ty + 2) === OPEN) {
      // wall top; deep rock with no open floor nearby stays empty (renders as void)
      const trim = (at(tx, ty - 1) === OPEN ? 'n' : '') + (at(tx + 1, ty) === OPEN ? 'e' : '') + (at(tx - 1, ty) === OPEN ? 'w' : '');
      layer.blit(bakeArt('dungeon.wall', { face: false, trim }, seed), tx * TILE, ty * TILE);
    }
  }

  /** @type {Light[]} */ const lights = [];
  const addLight = (art, params, ox, oy) => {
    const L = artLight(art, params);
    if (L) lights.push({ x: ox + L.dx, y: oy + L.dy, z: L.z ?? LIGHTING.LIGHT_Z, radius: L.radius, color: L.color, intensity: L.intensity, flicker: L.flicker ?? 0 });
  };

  const st = bakeArt('dungeon.stairs', {}, hashInts(f.seed, f.stairs.tx, f.stairs.ty));
  layer.blit(st, f.stairs.tx * TILE, f.stairs.ty * TILE);
  addLight('dungeon.stairs', {}, f.stairs.tx * TILE, f.stairs.ty * TILE);

  /** @type {Sprite[]} */ const sprites = [];
  for (const p of f.props) {
    const def = getArt(p.art), buf = bakeArt(p.art, p.params, hashInts(f.seed, p.tx, p.ty));
    const a = def.anchor ?? { x: buf.w >> 1, y: buf.h - 1 };
    // anchor sits at the bottom centre of the prop's tile
    const ax = p.tx * TILE + (TILE >> 1), ay = p.ty * TILE + TILE - 2;
    if (def.kind === 'decal') layer.blit(buf, ax - a.x, ay - a.y);
    else sprites.push({ art: p.art, params: p.params, x: ax - a.x, y: ay - a.y, sortY: ay, buf });
    addLight(p.art, p.params, ax, ay);
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { floor: f, layer, sprites, lights, ms: t1 - t0 };
}

/** Plain-object form for postMessage, and the list of buffers to transfer. */
export function bakedToTransfer(b) {
  const transfer = [b.layer.color.buffer, b.layer.data.buffer, b.floor.grid.buffer, b.floor.solid.buffer];
  const sprites = b.sprites.map((s) => { transfer.push(s.buf.color.buffer, s.buf.data.buffer); return { ...s, buf: s.buf.toTransfer() }; });
  return { msg: { floor: b.floor, layer: b.layer.toTransfer(), sprites, lights: b.lights, ms: b.ms }, transfer };
}

export function bakedFromTransfer(m) {
  return { floor: m.floor, layer: PixelBuf.fromTransfer(m.layer), sprites: m.sprites.map((s) => ({ ...s, buf: PixelBuf.fromTransfer(s.buf) })), lights: m.lights, ms: m.ms };
}
