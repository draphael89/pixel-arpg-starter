// Movement shared by the player and every enemy: a feet box against the tile grid, moved one
// axis at a time in steps of at most 1 px so nothing tunnels. DOM-free.

import { TILE } from '../art/pieces/dungeon/tiles.js';

/** @typedef {{ hw: number, up: number, down: number }} Feet  half-width, and how far the box reaches above and below the feet point */

/** @param {number} x @param {number} y @param {Feet} feet @param {(tx: number, ty: number) => boolean} solidAt */
export function blockedAt(x, y, feet, solidAt) {
  const x0 = Math.floor((x - feet.hw) / TILE), x1 = Math.floor((x + feet.hw - 0.01) / TILE);
  const y0 = Math.floor((y - feet.up) / TILE), y1 = Math.floor((y + feet.down - 0.01) / TILE);
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (solidAt(i, j)) return true;
  return false;
}

/** how far a body is nudged sideways around a corner it only clips (corner correction), px */
export const SLIP = 5;

/**
 * Move a body by (dx, dy), each axis in steps of at most 1 px. A step blocked only because the
 * feet box clips a corner by up to SLIP px slides the body 1 px sideways around it instead
 * (corner correction: no snagging on doorframes and corridor mouths); otherwise the axis
 * stops at the first blocked step. A slide never goes against the body's motion on the other
 * axis: holding a diagonal into a doorway already slides along the jamb, and a slide back
 * against it would jiggle the body in place forever.
 * @param {{ x: number, y: number }} a @param {number} dx @param {number} dy @param {Feet} feet
 * @param {(tx: number, ty: number) => boolean} solidAt
 * @returns {{ hitX: boolean, hitY: boolean }}
 */
export function moveBody(a, dx, dy, feet, solidAt) {
  const axis = (d, isX, other) => {
    const n = Math.ceil(Math.abs(d));
    for (let k = 0; k < n; k++) {
      const s = d / n, nx = isX ? a.x + s : a.x, ny = isX ? a.y : a.y + s;
      if (blockedAt(nx, ny, feet, solidAt)) {
        // the nearest sideways offset that clears the way, if the slide there is itself clear
        let slid = false;
        for (let o = 1; o <= SLIP && !slid; o++) for (const sg of [-1, 1]) {
          if (sg * other < 0) continue;
          const ox = isX ? 0 : sg * o, oy = isX ? sg * o : 0;
          if (blockedAt(nx + ox, ny + oy, feet, solidAt) || blockedAt(a.x + Math.sign(ox), a.y + Math.sign(oy), feet, solidAt)) continue;
          a.x += Math.sign(ox); a.y += Math.sign(oy);
          slid = true; break;
        }
        if (!slid) return true;
        continue;
      }
      a.x = nx; a.y = ny;
    }
    return false;
  };
  return { hitX: axis(dx, true, dy), hitY: axis(dy, false, dx) };
}

/** ground angle (0 = east, pi/2 = south) -> one of 8 facings (0 = south, 2 = east, 4 = north, 6 = west) */
export const facingOf = (ang) => ((Math.round((Math.PI / 2 - ang) / (Math.PI / 4)) % 8) + 8) % 8;
/** facing -> ground angle */
export const angleOf = (facing) => Math.PI / 2 - facing * (Math.PI / 4);
/** smallest signed difference a - b, in -pi..pi */
export const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
