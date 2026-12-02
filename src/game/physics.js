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

/**
 * A charge lane: where a body is about to run, as an origin, a heading, and how far each step
 * drifts sideways off the heading (a corner slide moves it a pixel or two), `w` px either side
 * of that centre line, `len` px long. The floor marking and the charge's damage both read the
 * lane, so the marking is exactly where it hurts.
 * @typedef {{ x: number, y: number, ang: number, w: number, len: number, along: number[], side: number[] }} Lane
 */

/** a lane from the planned path's points (one a tick), `front` px past the last for the body's leading edge */
export function laneFrom(pts, ang, w, front) {
  const c = Math.cos(ang), s = Math.sin(ang), o = pts[0], along = [], side = [];
  for (const p of pts) { const dx = p.x - o.x, dy = p.y - o.y; along.push(dx * c + dy * s); side.push(-dx * s + dy * c); }
  return { x: o.x, y: o.y, ang, w, len: Math.max(...along) + front, along, side };
}

/** the centre line's sideways offset `q` px along the lane */
export function laneSide(lane, q) {
  const { along, side } = lane;
  if (q <= along[0]) return side[0];
  for (let i = 1; i < along.length; i++) if (q <= along[i]) { const t = (q - along[i - 1]) / Math.max(1e-6, along[i] - along[i - 1]); return side[i - 1] + (side[i] - side[i - 1]) * t; }
  return side[side.length - 1];
}

/** where (x, y) sits on the lane: how far along it, and how far off its centre line; null past either end */
export function onLane(lane, x, y) {
  const c = Math.cos(lane.ang), s = Math.sin(lane.ang), dx = x - lane.x, dy = y - lane.y;
  const q = dx * c + dy * s;
  if (q < 0 || q > lane.len) return null;
  return { q, off: Math.abs(-dx * s + dy * c - laneSide(lane, q)) };
}
