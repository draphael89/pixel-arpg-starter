// Copied from pixel-arpg-starter/src/art/registry.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Every piece of art is registered here with the reference it is meant to match.
// The gallery (gallery.html), the Node contact sheets (tools/sheets.mjs) and the
// checks (tools/check.mjs) all walk this registry, so a new piece shows up everywhere
// the moment it is registered.

import { createRng, hashInts, hashString } from './rng.js';
import { PixelBuf } from './pixelbuf.js';

/**
 * @typedef {Object} ArtDef
 * @property {string} id               'family.name', e.g. 'dungeon.brazier'
 * @property {string} [kind]           'tile' | 'prop' | 'actor' | 'decal' | 'fixture'
 * @property {{ w: number, h: number }} size   nominal size, for gallery layout
 * @property {{ x: number, y: number }} [anchor]  base point (feet) for placement and y-sorting
 * @property {Record<string, any>} [params]       defaults merged under every bake
 * @property {Array<Record<string, any>>} [variants]  param sets the gallery and sheets show
 * @property {string} [ref]            path to the locked reference image, from the repo root
 * @property {[number, number, number, number] | ((params: Record<string, any>) => [number, number, number, number])} [refRect]
 *   crop of that image: x, y, w, h; or a function of the params, so each facing or frame is compared
 *   with its own cell of a turnaround or animation sheet (like with like)
 * @property {string} [notes]          what to match in the reference (read by people and agents)
 * @property {(params: Record<string, any>) => ({ dx: number, dy: number, z?: number, radius: number, color: number, intensity: number, flicker?: number } | null)} [light]
 * @property {(params: Record<string, any>, rng: ReturnType<typeof createRng>) => PixelBuf} bake
 */

/** @type {Map<string, ArtDef>} */
const ART = new Map();

/** @param {ArtDef} def */
export function registerArt(def) {
  if (!def || typeof def.id !== 'string' || typeof def.bake !== 'function') throw new Error('registerArt needs { id, bake }');
  if (ART.has(def.id)) throw new Error(`art '${def.id}' registered twice`);
  ART.set(def.id, { kind: 'prop', params: {}, variants: [{}], ...def });
}

/** @returns {ArtDef} */
export function getArt(id) {
  const a = ART.get(id);
  if (!a) throw new Error(`unknown art '${id}'`);
  return a;
}

export const artIds = () => [...ART.keys()];

/**
 * Bake a piece. The RNG is seeded from the art id plus the caller's seed (for a placed
 * prop: the floor seed and its tile position), never from list order, so adding or
 * removing other pieces never changes this one.
 * @param {string} id @param {Record<string, any>} [params] @param {number} [seed]
 */
export function bakeArt(id, params = {}, seed = 1) {
  const def = getArt(id);
  const p = { ...def.params, ...params };
  const buf = def.bake(p, createRng(hashInts(hashString(id), seed)));
  if (!(buf instanceof PixelBuf)) throw new Error(`art '${id}' bake() must return a PixelBuf`);
  return buf;
}

/** The light a placed piece emits, or null. */
/** the reference crop for one set of params (refRect may depend on facing, frame, variant) */
export function refRectFor(def, params = {}) {
  if (typeof def.refRect !== 'function') return def.refRect;
  return def.refRect({ ...def.params, ...params });
}

export function artLight(id, params = {}) {
  const def = getArt(id);
  return def.light ? def.light({ ...def.params, ...params }) : null;
}
