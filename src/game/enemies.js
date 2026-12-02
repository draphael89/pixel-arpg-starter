// Challenging, distinct ARPG enemy AI & combat state machines for all 5 dungeon archetypes:
//   goblin   — fast pack flanker; circles/strafes and executes telegraphed piercing spear lunges
//   skeleton — disciplined shieldbearer; blocks frontal light attacks (CLANG!), weak to flanks & heavy guard-break
//   acolyte  — backline void caster; blinks away when rushed, fires 3-bolt spread or delayed void blast rune
//   brute    — towering super-armored executioner; seismic hammer slam + bull-rush charge that stuns on wall crash!
//   wraith   — spectral phase assassin; fades translucent to flank behind you, then strikes with twin-claw slash

import { bakeArt, artLight, getArt } from '../art/registry.js';
import { WALK_FRAMES } from '../art/pieces/hero/figure.js';
import { angleToFacing, facingVec } from './player.js';
import { TILE } from '../art/pieces/dungeon/tiles.js';
import { createRng, hashInts } from '../engine/rng.js';

export const ENEMY_SPECS = {
  goblin:   { art: 'enemy.goblin',   name: 'Cinder Goblin',       hp: 5,  speed: 78, radius: 6,  score: 15, dmg: 1, aggro: 148 },
  skeleton: { art: 'enemy.skeleton', name: 'Crypt Shieldbearer',  hp: 10, speed: 50, radius: 7,  score: 25, dmg: 2, aggro: 140 },
  acolyte:  { art: 'enemy.acolyte',  name: 'Void Acolyte',        hp: 7,  speed: 54, radius: 7,  score: 30, dmg: 1, aggro: 168 },
  brute:    { art: 'enemy.brute',    name: 'Iron Executioner',    hp: 22, speed: 42, radius: 10, score: 65, dmg: 2, aggro: 158 },
  wraith:   { art: 'enemy.wraith',   name: 'Lantern Wraith',      hp: 8,  speed: 72, radius: 7,  score: 35, dmg: 2, aggro: 155 },
};

const artCache = new Map();

function cachedPose(art, params) {
  const key = `${art}:${params.facing}:${params.frame}:${params.moving ? 1 : 0}:${params.action ?? 'none'}`;
  let buf = artCache.get(key);
  if (!buf) { buf = bakeArt(art, params, 1); artCache.set(key, buf); }
  return { key, buf, anchor: getArt(art).anchor };
}

/** Check tile line-of-sight between two world points (walls block LOS). */
export function hasLineOfSight(floor, x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(2, Math.ceil(d / 8));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tx = Math.floor((x0 + (x1 - x0) * t) / TILE);
    const ty = Math.floor((y0 + (y1 - y0) * t) / TILE);
    if (tx < 0 || ty < 0 || tx >= floor.w || ty >= floor.h || floor.grid[ty * floor.w + tx] === 0) return false;
  }
  return true;
}

/** @param {import('../world/floorgen.js').EnemySpawn} spawn @param {number} floorSeed @param {number} depth */
export function createEnemy(spawn, floorSeed, depth = 0) {
  const spec = ENEMY_SPECS[spawn.type] ?? ENEMY_SPECS.goblin;
  const rng = createRng(hashInts(floorSeed, spawn.id, 0xe4e1));
  const hpScale = 1 + depth * 0.22 + (spawn.elite ? 0.45 : 0);
  const maxHp = Math.max(spec.hp, Math.round(spec.hp * hpScale));
  const sx = spawn.tx * TILE + TILE / 2;
  const sy = spawn.ty * TILE + TILE - 2;

  return {
    id: spawn.id,
    type: spawn.type,
    name: (spawn.elite ? 'Elite ' : '') + spec.name,
    art: spec.art,
    elite: !!spawn.elite,
    roomIndex: spawn.roomIndex,
    x: sx, y: sy, px: sx, py: sy, vx: 0, vy: 0, kx: 0, ky: 0,
    homeX: sx, homeY: sy,
    hp: maxHp, maxHp,
    speed: spec.speed * (spawn.elite ? 1.1 : 1.0),
    radius: spec.radius,
    dmg: spec.dmg + (spawn.elite && depth >= 1 ? 1 : 0),
    aggroRange: spec.aggro,
    facing: rng.int(0, 7),
    frame: 0, walked: 0, moving: false,
    alive: true, alert: false, alertTimer: 0,
    state: 'idle', // 'idle' | 'chase' | 'windup' | 'attack' | 'recover' | 'stun' | 'phase'
    subAttack: 'primary',
    timer: rng.int(10, 40),
    cooldown: rng.int(15, 45),
    blinkCd: 0,
    phaseCd: rng.int(40, 90),
    strafeDir: rng.chance(0.5) ? 1 : -1,
    aimAngle: 0,
    targetX: sx, targetY: sy,
    flashTimer: 0,
    alpha: 1,
    guardBroken: false,
    hitDone: false,
    rng,
    poseKey: '',
    sprite: null,

    pose() {
      const act = this.state === 'windup' ? 'windup'
        : this.state === 'attack' ? (this.type === 'brute' && this.subAttack === 'charge' ? 'charge' : 'attack')
        : (this.type === 'skeleton' && this.state === 'chase' && !this.guardBroken) ? 'guard'
        : 'none';
      return cachedPose(this.art, { facing: this.facing, frame: this.frame, moving: this.moving, action: act });
    },

    light(alpha = 1) {
      const act = this.state === 'windup' ? 'windup' : this.state === 'attack' ? 'attack' : 'none';
      const L = artLight(this.art, { facing: this.facing, frame: this.frame, moving: this.moving, action: act });
      if (!L) return null;
      const x = this.px + (this.x - this.px) * alpha, y = this.py + (this.y - this.py) * alpha;
      return { x: x + L.dx, y: y + L.dy, z: L.z ?? 24, radius: L.radius, color: L.color, intensity: L.intensity * (this.alpha < 0.5 ? 0.5 : 1), flicker: L.flicker ?? 0 };
    },
  };
}

/**
 * Hit an enemy from an attack. Handles Skeleton directional shield blocking, Executioner
 * super-armor, guard break, knockback, and death.
 * @returns {'hit' | 'crit' | 'blocked' | 'guard_break' | 'kill' | 'immune'}
 */
export function damageEnemy(e, dmg, fromX, fromY, opts = {}) {
  if (!e.alive) return 'immune';
  if (e.state === 'phase') return 'immune'; // Lantern Wraith phased out!

  const dx = e.x - fromX, dy = e.y - fromY, l = Math.hypot(dx, dy) || 1;
  const nx = dx / l, ny = dy / l;

  // Crypt Shieldbearer blocks frontal light attacks when guarding!
  if (e.type === 'skeleton' && e.state === 'chase' && !e.guardBroken && !opts.pierceShield) {
    const fv = facingVec(e.facing);
    // Attack coming from the skeleton's front (player is in front of skeleton)
    const frontDot = fv.x * (-nx) + fv.y * (-ny);
    if (frontDot > 0.25) {
      if (opts.heavy) {
        // Heavy finisher / combo 3 shatters its guard!
        e.guardBroken = true;
        e.state = 'stun';
        e.timer = 78;
        e.flashTimer = 8;
        e.hp = Math.max(0, e.hp - dmg);
        e.kx += nx * 165; e.ky += ny * 165;
        if (e.hp <= 0) { e.alive = false; return 'kill'; }
        return 'guard_break';
      }
      // Light frontal strike CLANGS off the tower shield!
      e.kx += nx * 55; e.ky += ny * 55;
      e.flashTimer = 3;
      e.cooldown = Math.min(e.cooldown, 14); // counter-attacks sooner!
      return 'blocked';
    }
  }

  // Bonus crit damage if stunned (guard broken or Executioner wall-crashed!)
  const crit = !!opts.crit || e.state === 'stun';
  const finalDmg = crit ? Math.ceil(dmg * 1.5) : dmg;
  e.hp = Math.max(0, e.hp - finalDmg);
  e.flashTimer = 7;
  e.alert = true;

  // Knockback (Iron Executioner resists knockback during windup/attack super-armor)
  const kbResist = e.type === 'brute' ? (e.state === 'windup' || e.state === 'attack' ? 0.12 : 0.45) : 1.0;
  const kb = (opts.knockback ?? 145) * kbResist;
  e.kx += nx * kb; e.ky += ny * kb;

  if (e.hp <= 0) {
    e.alive = false;
    return 'kill';
  }

  // Interruptible soft-stagger for lighter enemies (never interrupts Brute super-armor or Wraith mid-slash)
  if (e.type !== 'brute' && (opts.heavy || e.state === 'chase' || e.state === 'idle' || (e.type === 'acolyte' && opts.pierceShield))) {
    if (e.state === 'windup' && (opts.heavy || opts.pierceShield)) {
      e.state = 'recover';
      e.timer = 18;
    }
  }
  return crit ? 'crit' : 'hit';
}

/**
 * Step all enemies on the floor, emitting combat events (telegraphs, melee swings,
 * projectiles, blinks, wall slams) for game.js to resolve with full audio & VFX.
 */
export function updateEnemies(enemies, player, floor, solidAt, dt, events) {
  const playerDead = player.action === 'dead';
  const playerRoom = floor.roomOf[Math.floor((player.y - 2) / TILE) * floor.w + Math.floor(player.x / TILE)];

  for (const e of enemies) {
    if (!e.alive) continue;
    e.px = e.x; e.py = e.y;
    if (e.flashTimer > 0) e.flashTimer--;
    if (e.cooldown > 0) e.cooldown--;
    if (e.blinkCd > 0) e.blinkCd--;
    if (e.phaseCd > 0) e.phaseCd--;
    if (e.alertTimer > 0) e.alertTimer--;

    e.kx *= Math.pow(0.001, dt);
    e.ky *= Math.pow(0.001, dt);
    if (Math.hypot(e.kx, e.ky) < 3) { e.kx = 0; e.ky = 0; }

    const dx = player.x - e.x, dy = player.y - e.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    const toPlayer = Math.atan2(dy, dx);

    // Wake up on entering room or clear line-of-sight
    if (!e.alert && !playerDead) {
      if ((playerRoom >= 0 && playerRoom === e.roomIndex) || (dist < e.aggroRange && hasLineOfSight(floor, e.x, e.y - 6, player.x, player.y - 6))) {
        e.alert = true;
        e.alertTimer = 28;
        e.state = 'chase';
        events.onAlert?.(e);
        // Alert squadmates in the same room!
        for (const ally of enemies) {
          if (ally.alive && !ally.alert && ally.roomIndex === e.roomIndex) {
            ally.alert = true; ally.alertTimer = 24; ally.state = 'chase';
          }
        }
      }
    }

    let moveX = 0, moveY = 0;
    e.alpha = 1;

    if (e.state === 'stun') {
      e.timer--;
      e.vx *= 0.8; e.vy *= 0.8;
      if (e.timer <= 0) {
        e.state = 'chase';
        e.guardBroken = false;
      }
    } else if (!e.alert || playerDead) {
      // Gentle idle patrol around home position
      e.timer--;
      if (e.timer <= 0) {
        e.timer = e.rng.int(45, 110);
        if (e.rng.chance(0.55)) {
          const ang = e.rng.range(0, Math.PI * 2);
          const rad = e.rng.range(8, 22);
          e.targetX = e.homeX + Math.cos(ang) * rad;
          e.targetY = e.homeY + Math.sin(ang) * rad;
        } else {
          e.targetX = e.x; e.targetY = e.y;
        }
      }
      const pdx = e.targetX - e.x, pdy = e.targetY - e.y, pd = Math.hypot(pdx, pdy);
      if (pd > 3) { moveX = (pdx / pd) * e.speed * 0.35; moveY = (pdy / pd) * e.speed * 0.35; }
    } else {
      // ---- ACTIVE COMBAT AI PER ARCHETYPE ----
      if (e.type === 'goblin') {
        if (e.state === 'chase') {
          e.facing = angleToFacing(toPlayer);
          // Strafe-circle at skirmish range, darting in when cooldown ready!
          if (e.cooldown <= 0 && dist < 74 && dist > 18 && hasLineOfSight(floor, e.x, e.y - 4, player.x, player.y - 4)) {
            e.state = 'windup';
            e.timer = 22;
            e.aimAngle = toPlayer;
            e.hitDone = false;
            events.onWindup?.(e, 'lunge');
          } else {
            const ideal = 48;
            const radial = dist > ideal + 12 ? 0.85 : dist < ideal - 14 ? -0.75 : 0.1;
            const tx = -dy / dist * e.strafeDir, ty = dx / dist * e.strafeDir;
            moveX = ((dx / dist) * radial + tx * 0.72) * e.speed;
            moveY = ((dy / dist) * radial + ty * 0.72) * e.speed;
            if (e.rng.chance(0.015)) e.strafeDir *= -1;
          }
        } else if (e.state === 'windup') {
          e.timer--;
          e.facing = angleToFacing(e.aimAngle);
          // Draw crisp crimson spear-lunge line telegraph on ground
          events.onTelegraph?.({ kind: 'line', x0: e.x, y0: e.y - 2, x1: e.x + Math.cos(e.aimAngle) * 58, y1: e.y - 2 + Math.sin(e.aimAngle) * 58, color: 'blood', progress: 1 - e.timer / 22 });
          if (e.timer <= 0) {
            e.state = 'attack';
            e.timer = 14;
            events.onEnemyAttack?.(e, 'lunge');
          }
        } else if (e.state === 'attack') {
          e.timer--;
          const dashSpd = 195 * (e.timer / 14 + 0.25);
          moveX = Math.cos(e.aimAngle) * dashSpd;
          moveY = Math.sin(e.aimAngle) * dashSpd;
          if (!e.hitDone && dist < 17) {
            e.hitDone = true;
            events.onHitPlayer?.(e, e.dmg);
          }
          if (e.timer <= 0) {
            e.state = 'recover';
            e.timer = 20;
            e.cooldown = e.rng.int(42, 66);
            e.strafeDir *= -1;
          }
        } else if (e.state === 'recover') {
          e.timer--;
          // Nimble back-step after lunging
          moveX = -(dx / dist) * e.speed * 0.55;
          moveY = -(dy / dist) * e.speed * 0.55;
          if (e.timer <= 0) e.state = 'chase';
        }
      } else if (e.type === 'skeleton') {
        if (e.state === 'chase') {
          e.facing = angleToFacing(toPlayer);
          if (e.cooldown <= 0 && dist < 34) {
            e.state = 'windup';
            e.timer = 30;
            e.aimAngle = toPlayer;
            e.hitDone = false;
            events.onWindup?.(e, 'cleave');
          } else {
            // Steady disciplined advance with shield raised
            moveX = (dx / dist) * e.speed;
            moveY = (dy / dist) * e.speed;
          }
        } else if (e.state === 'windup') {
          e.timer--;
          e.facing = angleToFacing(e.aimAngle);
          events.onTelegraph?.({ kind: 'ring', x: e.x + Math.cos(e.aimAngle) * 14, y: e.y + Math.sin(e.aimAngle) * 14, radius: 19, color: 'blood', progress: 1 - e.timer / 30 });
          if (e.timer <= 0) {
            e.state = 'attack';
            e.timer = 12;
            events.onEnemyAttack?.(e, 'cleave');
          }
        } else if (e.state === 'attack') {
          e.timer--;
          moveX = Math.cos(e.aimAngle) * 65;
          moveY = Math.sin(e.aimAngle) * 65;
          if (!e.hitDone && e.timer <= 9 && e.timer >= 4) {
            const hx = e.x + Math.cos(e.aimAngle) * 14, hy = e.y + Math.sin(e.aimAngle) * 14;
            if (Math.hypot(player.x - hx, player.y - hy) < 22) {
              e.hitDone = true;
              events.onHitPlayer?.(e, e.dmg);
            }
          }
          if (e.timer <= 0) {
            e.state = 'recover';
            e.timer = 24;
            e.cooldown = e.rng.int(44, 68);
          }
        } else if (e.state === 'recover') {
          e.timer--;
          if (e.timer <= 0) e.state = 'chase';
        }
      } else if (e.type === 'acolyte') {
        if (e.state === 'chase') {
          e.facing = angleToFacing(toPlayer);
          // Blink away if cornered by player!
          if (dist < 44 && e.blinkCd <= 0) {
            const oldX = e.x, oldY = e.y;
            let best = null, bestScore = -1;
            for (let k = 0; k < 14; k++) {
              const ang = e.rng.range(0, Math.PI * 2);
              const r = e.rng.range(68, 108);
              const nx = e.x + Math.cos(ang) * r, ny = e.y + Math.sin(ang) * r;
              const tx = Math.floor(nx / TILE), ty = Math.floor(ny / TILE);
              if (tx <= 1 || ty <= 1 || tx >= floor.w - 2 || ty >= floor.h - 2 || solidAt(tx, ty)) continue;
              const dp = Math.hypot(nx - player.x, ny - player.y);
              if (dp > bestScore && dp < 155) { bestScore = dp; best = { x: nx, y: ny }; }
            }
            if (best) {
              e.x = e.px = best.x; e.y = e.py = best.y;
              e.blinkCd = 190;
              e.cooldown = 28;
              events.onBlink?.(e, oldX, oldY, best.x, best.y);
              continue;
            }
          }
          if (e.cooldown <= 0 && dist < 165 && hasLineOfSight(floor, e.x, e.y - 6, player.x, player.y - 6)) {
            e.state = 'windup';
            e.subAttack = e.rng.chance(0.52) ? 'volley' : 'voidrune';
            e.timer = e.subAttack === 'volley' ? 34 : 44;
            e.aimAngle = toPlayer;
            e.targetX = player.x; e.targetY = player.y;
            e.hitDone = false;
            events.onWindup?.(e, e.subAttack);
          } else if (dist < 76) {
            moveX = -(dx / dist) * e.speed;
            moveY = -(dy / dist) * e.speed;
          } else if (dist > 125) {
            moveX = (dx / dist) * e.speed * 0.85;
            moveY = (dy / dist) * e.speed * 0.85;
          } else {
            moveX = (-dy / dist) * e.strafeDir * e.speed * 0.65;
            moveY = (dx / dist) * e.strafeDir * e.speed * 0.65;
          }
        } else if (e.state === 'windup') {
          e.timer--;
          e.facing = angleToFacing(toPlayer);
          if (e.subAttack === 'voidrune') {
            events.onTelegraph?.({ kind: 'ring', x: e.targetX, y: e.targetY, radius: 24, color: 'violet', progress: 1 - e.timer / 44 });
          } else {
            e.aimAngle = toPlayer;
            events.onTelegraph?.({ kind: 'line', x0: e.x, y0: e.y - 4, x1: e.x + Math.cos(e.aimAngle) * 70, y1: e.y - 4 + Math.sin(e.aimAngle) * 70, color: 'violet', progress: 1 - e.timer / 34 });
          }
          if (e.timer <= 0) {
            e.state = 'attack';
            e.timer = 14;
            if (e.subAttack === 'volley') {
              for (const spread of [-0.26, 0, 0.26]) {
                events.onSpawnProjectile?.({ x: e.x, y: e.y - 8, angle: e.aimAngle + spread, speed: 125, kind: 'void', dmg: e.dmg, owner: 'enemy' });
              }
            } else {
              events.onVoidBurst?.(e.targetX, e.targetY, 24, e.dmg, e);
            }
          }
        } else if (e.state === 'attack') {
          e.timer--;
          if (e.timer <= 0) {
            e.state = 'recover';
            e.timer = 24;
            e.cooldown = e.rng.int(75, 110);
          }
        } else if (e.state === 'recover') {
          e.timer--;
          if (e.timer <= 0) e.state = 'chase';
        }
      } else if (e.type === 'brute') {
        if (e.state === 'chase') {
          e.facing = angleToFacing(toPlayer);
          if (e.cooldown <= 0 && dist < 48) {
            // Seismic Hammer Slam!
            e.state = 'windup';
            e.subAttack = 'slam';
            e.timer = 40;
            e.aimAngle = toPlayer;
            e.hitDone = false;
            events.onWindup?.(e, 'slam');
          } else if (e.cooldown <= 0 && dist >= 56 && dist < 138 && hasLineOfSight(floor, e.x, e.y - 6, player.x, player.y - 6)) {
            // Bull-Rush Charge (baiting into a wall/pillar stuns the Executioner!)
            e.state = 'windup';
            e.subAttack = 'charge';
            e.timer = 34;
            e.aimAngle = toPlayer;
            e.hitDone = false;
            events.onWindup?.(e, 'charge');
          } else {
            moveX = (dx / dist) * e.speed;
            moveY = (dy / dist) * e.speed;
          }
        } else if (e.state === 'windup') {
          e.timer--;
          e.facing = angleToFacing(e.aimAngle);
          if (e.subAttack === 'slam') {
            const sx = e.x + Math.cos(e.aimAngle) * 14, sy = e.y + Math.sin(e.aimAngle) * 14;
            events.onTelegraph?.({ kind: 'ring', x: sx, y: sy, radius: 34, color: 'ember', progress: 1 - e.timer / 40 });
          } else {
            events.onTelegraph?.({ kind: 'line', x0: e.x, y0: e.y - 2, x1: e.x + Math.cos(e.aimAngle) * 96, y1: e.y - 2 + Math.sin(e.aimAngle) * 96, color: 'ember', progress: 1 - e.timer / 34 });
          }
          if (e.timer <= 0) {
            e.state = 'attack';
            e.timer = e.subAttack === 'charge' ? 32 : 16;
            if (e.subAttack === 'slam') {
              const sx = e.x + Math.cos(e.aimAngle) * 14, sy = e.y + Math.sin(e.aimAngle) * 14;
              events.onBruteSlam?.(e, sx, sy, 36);
            } else {
              events.onEnemyAttack?.(e, 'charge');
            }
          }
        } else if (e.state === 'attack') {
          e.timer--;
          if (e.subAttack === 'charge') {
            moveX = Math.cos(e.aimAngle) * 172;
            moveY = Math.sin(e.aimAngle) * 172;
            if (!e.hitDone && dist < 21) {
              e.hitDone = true;
              events.onHitPlayer?.(e, e.dmg);
            }
          }
          if (e.timer <= 0) {
            e.state = 'recover';
            e.timer = 30;
            e.cooldown = e.rng.int(58, 86);
          }
        } else if (e.state === 'recover') {
          e.timer--;
          if (e.timer <= 0) e.state = 'chase';
        }
      } else if (e.type === 'wraith') {
        if (e.state === 'chase') {
          e.facing = angleToFacing(toPlayer);
          if (e.phaseCd <= 0 && dist > 32 && dist < 135) {
            // Phase into translucent invulnerable flank dash!
            e.state = 'phase';
            e.timer = 26;
            const flankAngle = toPlayer + (e.strafeDir * 0.9);
            e.targetX = player.x + Math.cos(flankAngle) * 26;
            e.targetY = player.y + Math.sin(flankAngle) * 26;
            e.strafeDir *= -1;
            events.onPhase?.(e);
          } else if (e.cooldown <= 0 && dist < 40) {
            e.state = 'windup';
            e.timer = 20;
            e.aimAngle = toPlayer;
            e.hitDone = false;
            events.onWindup?.(e, 'claw');
          } else {
            moveX = (dx / dist) * e.speed;
            moveY = (dy / dist) * e.speed;
          }
        } else if (e.state === 'phase') {
          e.timer--;
          e.alpha = 0.34;
          const tdx = e.targetX - e.x, tdy = e.targetY - e.y, td = Math.hypot(tdx, tdy) || 1;
          moveX = (tdx / td) * 165;
          moveY = (tdy / td) * 165;
          e.facing = angleToFacing(Math.atan2(moveY, moveX));
          if (e.timer <= 0 || td < 10) {
            e.state = 'windup';
            e.timer = 18;
            e.aimAngle = Math.atan2(player.y - e.y, player.x - e.x);
            e.hitDone = false;
            e.phaseCd = e.rng.int(120, 175);
            events.onWindup?.(e, 'claw');
          }
        } else if (e.state === 'windup') {
          e.timer--;
          e.facing = angleToFacing(e.aimAngle);
          events.onTelegraph?.({ kind: 'ring', x: e.x + Math.cos(e.aimAngle) * 14, y: e.y + Math.sin(e.aimAngle) * 14, radius: 18, color: 'violet', progress: 1 - e.timer / 18 });
          if (e.timer <= 0) {
            e.state = 'attack';
            e.timer = 11;
            events.onEnemyAttack?.(e, 'claw');
          }
        } else if (e.state === 'attack') {
          e.timer--;
          moveX = Math.cos(e.aimAngle) * 155;
          moveY = Math.sin(e.aimAngle) * 155;
          if (!e.hitDone && dist < 20) {
            e.hitDone = true;
            events.onHitPlayer?.(e, e.dmg);
          }
          if (e.timer <= 0) {
            e.state = 'recover';
            e.timer = 18;
            e.cooldown = e.rng.int(34, 54);
          }
        } else if (e.state === 'recover') {
          e.timer--;
          if (e.timer <= 0) e.state = 'chase';
        }
      }
    }

    // Soft squad separation so enemies never stack on top of each other
    if (e.state !== 'phase') {
      for (const other of enemies) {
        if (other === e || !other.alive || other.state === 'phase') continue;
        const sx = e.x - other.x, sy = e.y - other.y;
        const sd = Math.hypot(sx, sy);
        const minD = e.radius + other.radius + 3;
        if (sd > 0.01 && sd < minD) {
          const push = ((minD - sd) / minD) * 55;
          moveX += (sx / sd) * push;
          moveY += (sy / sd) * push;
        }
      }
    }

    e.vx = moveX; e.vy = moveY;

    // Tile collision + Executioner wall-crash stun detection!
    const hw = Math.min(6, e.radius * 0.65);
    const blocked = (x, y) => {
      const x0 = Math.floor((x - hw) / TILE), x1 = Math.floor((x + hw - 0.01) / TILE);
      const y0 = Math.floor((y - 4) / TILE), y1 = Math.floor((y + 1) / TILE);
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        // Phasing wraith ignores props but still stays inside walls
        if (e.state === 'phase') {
          if (i < 0 || j < 0 || i >= floor.w || j >= floor.h || floor.grid[j * floor.w + i] === 0) return true;
        } else if (solidAt(i, j)) return true;
      }
      return false;
    };

    let hitWall = false;
    const moveAxis = (d, isX) => {
      const n = Math.ceil(Math.abs(d));
      for (let k = 0; k < n; k++) {
        const s = d / n, nx = isX ? e.x + s : e.x, ny = isX ? e.y : e.y + s;
        if (blocked(nx, ny)) {
          hitWall = true;
          if (isX) { e.vx = 0; e.kx = 0; } else { e.vy = 0; e.ky = 0; }
          return;
        }
        e.x = nx; e.y = ny;
      }
    };
    moveAxis((e.vx + e.kx) * dt, true);
    moveAxis((e.vy + e.ky) * dt, false);

    // Tactical payoff: if Iron Executioner bull-rushes straight into a wall or stone pillar, CRASH & STUN!
    if (hitWall && e.type === 'brute' && e.state === 'attack' && e.subAttack === 'charge') {
      e.state = 'stun';
      e.timer = 90;
      e.cooldown = 60;
      events.onBruteWallCrash?.(e);
    }

    const sp = Math.hypot(e.x - e.px, e.y - e.py) / Math.max(dt, 1 / 120);
    e.moving = sp > 10 && e.state !== 'windup' && e.state !== 'stun';
    if (e.moving) {
      e.walked += sp * dt;
      e.frame = Math.floor(e.walked / 7.5) % WALK_FRAMES;
    } else if (e.state !== 'windup' && e.state !== 'attack') {
      e.frame = 0;
    }
  }
}
