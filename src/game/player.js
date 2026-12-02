// Top-down movement with acceleration, 8-way facing and tile collision on a feet box.
// The figure is re-baked from hero.figure only when its facing or walk frame changes.

import { bakeArt, artLight, getArt } from '../art/registry.js';
import { WALK_FRAMES } from '../art/pieces/hero/figure.js';
import { moveBody } from './physics.js';

export const MOVE = { speed: 84, accel: 900, friction: 1100, stride: 7 };
const FEET = { hw: 4, up: 4, down: 1 };   // collision box around the feet point

export function createPlayer() {
  const cache = new Map();
  const p = {
    x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0,
    facing: 0, frame: 0, moving: false, walked: 0,
    art: 'hero.figure',

    place(x, y) { p.x = p.px = x; p.y = p.py = y; p.vx = p.vy = 0; },

    /** @param {number} dt @param {{ x: number, y: number }} axis @param {(tx: number, ty: number) => boolean} solidAt */
    update(dt, axis, solidAt) {
      p.px = p.x; p.py = p.y;
      const tx = axis.x * MOVE.speed, ty = axis.y * MOVE.speed;
      const approach = (v, t) => { const a = (t !== 0 ? MOVE.accel : MOVE.friction) * dt; return v < t ? Math.min(t, v + a) : Math.max(t, v - a); };
      p.vx = approach(p.vx, tx); p.vy = approach(p.vy, ty);

      const hit = moveBody(p, p.vx * dt, p.vy * dt, FEET, solidAt);
      if (hit.hitX) p.vx = 0;
      if (hit.hitY) p.vy = 0;

      const sp = Math.hypot(p.vx, p.vy);
      p.moving = sp > 12;
      if (p.moving) {
        // 0 = south, then counter-clockwise on screen: east (2), north (4), west (6)
        const a = Math.atan2(p.vx, p.vy);
        p.facing = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
        p.walked += sp * dt;
        p.frame = Math.floor(p.walked / MOVE.stride) % WALK_FRAMES;
      } else { p.frame = 0; p.walked = 0; }
    },

    /** art params for the current pose: the walk, or whatever the sim set in p.anim (attack, roll, hurt, dead) */
    params() {
      const a = p.anim;
      if (!a || a.pose === 'walk') return { facing: p.facing, frame: p.frame, moving: p.moving };
      return { facing: p.facing, frame: a.frame ?? 0, moving: false, pose: a.pose, combo: a.combo ?? 0, turn: a.turn ?? 0 };
    },

    /** baked figure for the current pose (cached per facing, frame and pose) */
    pose() {
      const pr = p.params();
      const key = `${pr.facing}:${pr.frame}:${pr.moving ? 1 : 0}:${pr.pose ?? 'walk'}:${pr.combo ?? 0}:${pr.turn ?? 0}`;
      let buf = cache.get(key);
      if (!buf) { buf = bakeArt(p.art, pr, 1); cache.set(key, buf); }
      return { key, buf, anchor: getArt(p.art).anchor };
    },

    light(alpha = 1) {
      const L = artLight(p.art, p.params());
      const x = p.px + (p.x - p.px) * alpha, y = p.py + (p.y - p.py) * alpha;
      return L && { x: x + L.dx, y: y + L.dy, z: L.z ?? 24, radius: L.radius, color: L.color, intensity: L.intensity, flicker: L.flicker ?? 0 };
    },
  };
  return p;
}
