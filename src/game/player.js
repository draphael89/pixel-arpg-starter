// Top-down ARPG hero controller: snappy 8-way movement, 3-hit melee sword combo with
// directional lunge and input buffering, Shadow Dash with invulnerability frames and
// Perfect Dodge empowerment, Arcane Lance spell, knockback, and hit-flash.
// Backwards-compatible with tools/check.mjs walk check.

import { bakeArt, artLight, getArt } from '../art/registry.js';
import { WALK_FRAMES } from '../art/pieces/hero/figure.js';
import { TILE } from '../art/pieces/dungeon/tiles.js';

export const MOVE = { speed: 92, accel: 1100, friction: 1250, stride: 7.5 };
const FEET = { hw: 4, up: 4, down: 1 }; // collision box around the feet point

/** Angle in radians (0 = +x east, +PI/2 = +y south) -> facing index 0..7 (0 = south, 2 = east, 4 = north, 6 = west) */
export function angleToFacing(ang) {
  const a = Math.atan2(Math.cos(ang), Math.sin(ang));
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}

/** Facing index 0..7 -> screen unit vector { x, y } */
export function facingVec(facing) {
  const a = (((facing % 8) + 8) % 8) * (Math.PI / 4);
  return { x: Math.sin(a), y: Math.cos(a) };
}

export function createPlayer() {
  const cache = new Map();
  const p = {
    x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, kx: 0, ky: 0,
    facing: 0, frame: 0, moving: false, walked: 0,
    art: 'hero.figure',

    // Combat & RPG stats
    hp: 10, maxHp: 10,
    stamina: 100, maxStamina: 100,
    arcane: 2, maxArcane: 3, arcaneHits: 0,
    damage: 2, speedMult: 1,
    gold: 0, kills: 0,
    comboCount: 0, comboDecay: 0,
    empowered: false, // granted by Perfect Dodge! Next strike is a golden 2x crit!
    buffTimer: 0,     // Arcane Shrine blade empowerment!

    // Action state machine
    action: 'none', // 'none' | 'slash1' | 'slash2' | 'slash3' | 'dash' | 'hurt' | 'dead'
    actionTick: 0,
    attackStep: 0,
    attackAngle: Math.PI / 2,
    attackDidHit: false,
    comboChainTimer: 0,
    dashDx: 0, dashDy: 1, dashCooldown: 0,
    castCooldown: 0,
    iframeTimer: 0,
    flashTimer: 0,
    perfectDodgeTriggered: false,

    resetRun() {
      p.maxHp = 10; p.hp = 10;
      p.stamina = 100; p.maxStamina = 100;
      p.arcane = 2; p.maxArcane = 3; p.arcaneHits = 0;
      p.damage = 2; p.speedMult = 1;
      p.gold = 0; p.kills = 0;
      p.comboCount = 0; p.comboDecay = 0;
      p.empowered = false; p.buffTimer = 0;
      p.action = 'none'; p.actionTick = 0;
      p.iframeTimer = 0; p.flashTimer = 0;
      p.kx = p.ky = 0;
    },

    place(x, y) {
      p.x = p.px = x; p.y = p.py = y; p.vx = p.vy = p.kx = p.ky = 0;
      if (p.action === 'dash') p.action = 'none';
    },

    /** Start or chain the 3-hit melee sword combo. Returns { step, angle, heavy } or null. */
    tryAttack(aimAngle) {
      if (p.action === 'dead' || p.action === 'dash') return null;
      const inSlash = p.action === 'slash1' || p.action === 'slash2' || p.action === 'slash3';
      if (inSlash && p.actionTick < (p.action === 'slash3' ? 14 : 9)) return null;
      const step = (p.comboChainTimer > 0 && !inSlash) || inSlash ? (p.attackStep + 1) % 3 : 0;
      p.attackStep = step;
      p.action = step === 0 ? 'slash1' : step === 1 ? 'slash2' : 'slash3';
      p.actionTick = 0;
      p.attackDidHit = false;
      p.comboChainTimer = 28;
      if (aimAngle != null) {
        p.attackAngle = aimAngle;
        p.facing = angleToFacing(aimAngle);
      } else {
        const fv = facingVec(p.facing);
        p.attackAngle = Math.atan2(fv.y, fv.x);
      }
      // Snappy forward lunge impulse into the swing
      const lunge = step === 2 ? 155 : 105;
      p.vx = Math.cos(p.attackAngle) * lunge;
      p.vy = Math.sin(p.attackAngle) * lunge;
      return { step, angle: p.attackAngle, heavy: step === 2 || p.empowered };
    },

    /** Start a Shadow Dash with invulnerability frames. Returns true if started. */
    tryDash(axis) {
      if (p.action === 'dead' || p.action === 'dash' || p.dashCooldown > 0 || p.stamina < 30) return false;
      p.stamina = Math.max(0, p.stamina - 34);
      let dx = axis.x, dy = axis.y;
      if (Math.hypot(dx, dy) < 0.1) { const fv = facingVec(p.facing); dx = fv.x; dy = fv.y; }
      const l = Math.hypot(dx, dy) || 1;
      p.dashDx = dx / l; p.dashDy = dy / l;
      p.facing = angleToFacing(Math.atan2(p.dashDy, p.dashDx));
      p.action = 'dash';
      p.actionTick = 0;
      p.iframeTimer = Math.max(p.iframeTimer, 13);
      p.dashCooldown = 18;
      p.perfectDodgeTriggered = false;
      return true;
    },

    /** Fire an Arcane Lance projectile. Returns { x, y, angle } or null. */
    tryCast(aimAngle) {
      if (p.action === 'dead' || p.action === 'dash' || p.castCooldown > 0 || p.arcane < 1) return null;
      p.arcane--;
      p.castCooldown = 16;
      let ang = aimAngle;
      if (ang == null) { const fv = facingVec(p.facing); ang = Math.atan2(fv.y, fv.x); }
      else p.facing = angleToFacing(ang);
      return { x: p.x + Math.cos(ang) * 8, y: p.y - 8 + Math.sin(ang) * 8, angle: ang };
    },

    /** Apply damage to hero. Returns 'hit' | 'perfect_dodge' | 'immune' | 'dead'. */
    takeDamage(dmg, fromX, fromY) {
      if (p.action === 'dead') return 'immune';
      if (p.action === 'dash' && p.iframeTimer > 0) {
        if (!p.perfectDodgeTriggered) {
          p.perfectDodgeTriggered = true;
          p.stamina = Math.min(p.maxStamina, p.stamina + 40);
          p.empowered = true;
          return 'perfect_dodge';
        }
        return 'immune';
      }
      if (p.iframeTimer > 0) return 'immune';
      p.hp = Math.max(0, p.hp - dmg);
      p.iframeTimer = 36;
      p.flashTimer = 10;
      p.comboCount = 0;
      const dx = p.x - fromX, dy = p.y - fromY, l = Math.hypot(dx, dy) || 1;
      p.kx = (dx / l) * 170;
      p.ky = (dy / l) * 170;
      if (p.hp <= 0) {
        p.action = 'dead';
        p.actionTick = 0;
        return 'dead';
      }
      p.action = 'hurt';
      p.actionTick = 0;
      return 'hit';
    },

    /** @param {number} dt @param {{ x: number, y: number }} axis @param {(tx: number, ty: number) => boolean} solidAt */
    update(dt, axis, solidAt) {
      p.px = p.x; p.py = p.y;
      if (p.iframeTimer > 0) p.iframeTimer--;
      if (p.flashTimer > 0) p.flashTimer--;
      if (p.dashCooldown > 0) p.dashCooldown--;
      if (p.castCooldown > 0) p.castCooldown--;
      if (p.comboChainTimer > 0) p.comboChainTimer--;
      if (p.buffTimer > 0) p.buffTimer--;
      if (p.comboDecay > 0) { p.comboDecay--; if (p.comboDecay === 0) p.comboCount = 0; }
      if (p.action !== 'dash') p.stamina = Math.min(p.maxStamina, p.stamina + 34 * dt);

      // Decay knockback smoothly
      p.kx *= Math.pow(0.001, dt);
      p.ky *= Math.pow(0.001, dt);
      if (Math.hypot(p.kx, p.ky) < 4) { p.kx = 0; p.ky = 0; }

      if (p.action === 'dead') {
        p.vx *= 0.85; p.vy *= 0.85;
        p.moving = false;
        return;
      }

      if (p.action === 'dash') {
        p.actionTick++;
        const dashSpd = 260 * p.speedMult;
        p.vx = p.dashDx * dashSpd;
        p.vy = p.dashDy * dashSpd;
        if (p.actionTick >= 11) {
          p.action = 'none';
          p.vx *= 0.45; p.vy *= 0.45;
        }
      } else if (p.action === 'slash1' || p.action === 'slash2' || p.action === 'slash3') {
        p.actionTick++;
        p.vx *= 0.82; p.vy *= 0.82;
        const dur = p.action === 'slash3' ? 19 : 13;
        if (p.actionTick >= dur) p.action = 'none';
      } else if (p.action === 'hurt') {
        p.actionTick++;
        p.vx *= 0.84; p.vy *= 0.84;
        if (p.actionTick >= 10) p.action = 'none';
      } else {
        const spd = MOVE.speed * p.speedMult;
        const tx = axis.x * spd, ty = axis.y * spd;
        const approach = (v, t) => { const a = (t !== 0 ? MOVE.accel : MOVE.friction) * dt; return v < t ? Math.min(t, v + a) : Math.max(t, v - a); };
        p.vx = approach(p.vx, tx); p.vy = approach(p.vy, ty);
      }

      const blocked = (x, y) => {
        const x0 = Math.floor((x - FEET.hw) / TILE), x1 = Math.floor((x + FEET.hw - 0.01) / TILE);
        const y0 = Math.floor((y - FEET.up) / TILE), y1 = Math.floor((y + FEET.down - 0.01) / TILE);
        for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (solidAt(i, j)) return true;
        return false;
      };
      // Move each axis in sub-steps of at most 1 px so dashes & knockback never tunnel
      const moveAxis = (d, isX) => {
        const n = Math.ceil(Math.abs(d));
        for (let k = 0; k < n; k++) {
          const s = d / n, nx = isX ? p.x + s : p.x, ny = isX ? p.y : p.y + s;
          if (blocked(nx, ny)) {
            if (isX) { p.vx = 0; p.kx = 0; } else { p.vy = 0; p.ky = 0; }
            return;
          }
          p.x = nx; p.y = ny;
        }
      };
      moveAxis((p.vx + p.kx) * dt, true);
      moveAxis((p.vy + p.ky) * dt, false);

      const sp = Math.hypot(p.vx, p.vy);
      p.moving = p.action === 'none' && sp > 12;
      if (p.moving) {
        const a = Math.atan2(p.vx, p.vy);
        p.facing = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
        p.walked += sp * dt;
        p.frame = Math.floor(p.walked / MOVE.stride) % WALK_FRAMES;
      } else if (p.action === 'none') {
        p.frame = 0; p.walked = 0;
      }
    },

    params() {
      const act = p.action === 'dead' ? 'hurt' : p.action;
      return { facing: p.facing, frame: p.frame, moving: p.moving, action: act };
    },

    /** baked figure for the current pose (cached by facing, frame, moving, action) */
    pose() {
      const pr = p.params();
      const key = `${pr.facing}:${pr.frame}:${pr.moving ? 1 : 0}:${pr.action}`;
      let buf = cache.get(key);
      if (!buf) { buf = bakeArt(p.art, pr, 1); cache.set(key, buf); }
      return { key, buf, anchor: getArt(p.art).anchor };
    },

    light(alpha = 1) {
      const L = artLight(p.art, p.params());
      const x = p.px + (p.x - p.px) * alpha, y = p.py + (p.y - p.py) * alpha;
      const boost = p.empowered || p.buffTimer > 0 ? 1.2 : 1.0;
      return L && { x: x + L.dx, y: y + L.dy, z: L.z ?? 26, radius: L.radius * boost, color: p.empowered ? 0xffe27a : L.color, intensity: L.intensity * boost, flicker: L.flicker ?? 0 };
    },
  };
  return p;
}
