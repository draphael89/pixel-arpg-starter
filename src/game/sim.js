// The combat simulation: the player's moves (a three-hit combo ending in a spin, and a
// dodge roll with invulnerable frames), enemies, projectiles, pickups, breakable props and
// the sealed stairs. One update() is one fixed 60 Hz tick. Everything random comes from a
// seeded rng and every effect advances inside update(), so a seed plus a scripted input
// gives the same run every time, in the page and in Node (tools/check.mjs plays it).
// DOM-free.

import { bakeArt, getArt } from '../art/registry.js';
import { createRng, hashInts } from '../engine/rng.js';
import { STEP } from '../engine/loop.js';
import { TILE } from '../art/pieces/dungeon/tiles.js';
import { createFx } from './fx.js';
import { ENEMY_TYPES, ALIVE, PRESENT, eliteScale } from './enemies.js';
import { moveBody, facingOf, angleOf, angDiff, laneFrom, onLane } from './physics.js';
import { GROUND_Y } from '../art/pieces/creature.js';
import { TRAP } from '../world/floorgen.js';

const OPEN = 1;
/** the hit area's vertical reach, relative to its horizontal reach (between flat ground and the squashed drawing) */
const HIT_Y = 0.8;

/**
 * The combo. Ticks: startup until act[0], hits from act[0] to act[1], then recovery until
 * dur. A press from act[0] on queues the next hit, which starts at `chain`; a roll can
 * cancel the recovery from `cancel`. sweep: where the trail starts and ends, relative to the
 * aim (+ is the sword hand's side).
 */
export const ATTACKS = [
  { dur: 19, act: [5, 8], chain: 11, cancel: 9, reach: 25, arc: 1.4, dmg: 9, knock: 100, sweep: [1.5, -1.4], lunge: 1.5, hitstop: 3, trauma: 0.16 },
  { dur: 19, act: [5, 8], chain: 11, cancel: 9, reach: 25, arc: 1.4, dmg: 10, knock: 100, sweep: [-1.5, 1.4], lunge: 1.5, hitstop: 3, trauma: 0.16 },
  { dur: 30, act: [8, 14], chain: 99, cancel: 16, reach: 29, arc: Math.PI, dmg: 17, knock: 230, sweep: [1.6, 1.6 - Math.PI * 2], lunge: 0.7, hitstop: 6, trauma: 0.32, spin: true },
];
export const ROLL = { dur: 17, iframes: 12, speed: [230, 70], cooldown: 12 };
/**
 * The heavy attack: hold to charge (level 1 at 18 ticks, level 2 at 42), release to smash.
 * It breaks elite shields for good, chips poise three times as hard, and its shockwave hits
 * anything within `aoe` px of where the blade lands. Charging walks at a third of full speed,
 * and a roll cancels it.
 */
export const HEAVY = {
  levels: [18, 42], dmg: [13, 22, 34], dur: 30, act: [5, 8], cancel: 15, reach: 31, arc: 1.0, aoe: 15, land: 16, landY: 0.8,
  knock: [180, 240, 320], hitstop: [5, 7, 9], trauma: [0.22, 0.32, 0.45], poise: 3, crawl: 0.33,
};
export const PLAYER_HP = 100;
/**
 * Boons: what a champion's chest offers, one of two, kept for the rest of the run. Each builds
 * on a move you already have, so the next mixed squad becomes a chance to use it.
 */
export const BOONS = [
  { id: 'pierce', name: 'PIERCING PARRY', blurb: 'PARRIED BOLTS FLY ON', ramp: 'arcane', hi: 4, light: 0x5fd0c0 },
  { id: 'quake', name: 'WIDE SMASH', blurb: 'FULL HEAVIES STAGGER ALL', ramp: 'moss', hi: 3, light: 0x9fd060 },
];
/** a full-charge heavy's shockwave with the wide smash boon, px */
export const QUAKE_AOE = 30;
const PFEET = { hw: 4, up: 4, down: 1 };
/** props a hit breaks (or opens), and the param that records it */
const BREAKABLE = { 'dungeon.urn': 'broken', 'dungeon.barrel': 'broken', 'dungeon.crate': 'broken', 'dungeon.chest': 'open' };
const FACE_ANG = new Set(['notice', 'windup', 'attack', 'recover', 'hurt', 'crouch', 'dart', 'keep', 'cast', 'slam', 'smash', 'paw', 'charge', 'stunned']);

const hasArt = (id) => { try { getArt(id); return true; } catch { return false; } };

/**
 * @param {{ seed: number, player: ReturnType<typeof import('./player.js').createPlayer> }} o
 */
export function createSim(o) {
  const rng = createRng(hashInts(o.seed, 0x51b));
  const fx = createFx(rng, hashInts(o.seed, 0xf00));
  const player = o.player;
  Object.assign(player, { hp: PLAYER_HP, maxHp: PLAYER_HP, state: 'move', st: 0, iframes: 0, flash: 0, rollCd: 0, combo: 0, ang: Math.PI / 2, kvx: 0, kvy: 0, queued: false, swing: 0, hitList: new Set(), anim: { pose: 'walk', frame: 0, moving: false }, perfect: false });

  let uid = 1, swingIds = 1;
  const tokens = new Set();
  /** @type {any[]} */ let enemies = [], projectiles = [], pickups = [], relics = [];
  let floor = null, layer = null, props = [], lights = [], traps = [], altars = [];
  let flow = null, flowTile = -1;

  const sim = {
    rng, fx, player,
    tick: 0, depth: 0, hitstop: 0, kills: 0, state: 'play',
    /** hits landed in a row without taking one, and ticks since the last */
    streak: 0, streakT: 0, best: 0,
    /** after a perfect dodge, enemies and bolts run at half speed for this many ticks */
    slowmo: 0,
    sealed: false, sealMsg: 0,
    /** a big centred message for a moment: { text, t, tone } (the HUD draws it) */
    banner: null,
    /** the locked room, if any: { room, gates } */
    locked: null,
    /** the lit altar the hero stands at, if any (the HUD shows a prompt) */
    nearAltar: null,
    /** events since the last update: { type, x, y } (for sound and the HUD) */
    events: [],
    /** world-pixel rectangle of the floor layer painted since the game last uploaded it */
    dirty: null,
    get enemies() { return enemies; },
    get projectiles() { return projectiles; },
    get pickups() { return pickups; },
    get relics() { return relics; },
    get floor() { return floor; },

    /** take over a baked floor: spawn its enemies, place the player at the start */
    load(baked, depth) {
      floor = baked.floor; layer = baked.layer; props = baked.sprites; lights = baked.lights;
      traps = props.filter((s) => s.trap); altars = props.filter((s) => s.art === 'dungeon.altar');
      sim.depth = depth; sim.state = 'play'; sim.hitstop = 0; sim.dirty = null; sim.sealMsg = 0; sim.banner = null; sim.locked = null; sim.slowmo = 0;
      tokens.clear();
      enemies = []; projectiles = []; pickups = []; relics = []; sim.nearRelic = null;
      player.boons ??= {};
      fx.clear();
      for (const s of floor.spawns ?? []) {
        const def = ENEMY_TYPES[s.type];
        if (!def || !hasArt(def.art)) continue;
        const e = spawn(s.type, s.tx * TILE + 8, s.ty * TILE + 10, s);
        // an ambush lies in wait as a bone pile
        if (s.ambush) { e.state = 'pile'; e.st = 0; e.ambush = true; }
      }
      sim.sealed = enemies.some((e) => e.guard);
      if (floor.sealed !== sim.sealed) setStairs(sim.sealed);
      const st = floor.start;
      player.place(st.tx * TILE + TILE / 2, st.ty * TILE + TILE - 2);
      // the stairs are a breather: each floor down restores some health
      if (depth > 0 && player.hp > 0) { const got = Math.min(30, player.maxHp - player.hp); player.hp += got; if (got) fx.number(player.x, player.y, 24, `+${got}`, 'heal'); }
      Object.assign(player, { state: 'move', st: 0, iframes: 30, kvx: 0, kvy: 0, queued: false, rollCd: 0 });
      flowTile = -1;
    },

    /** one tick */
    update(input) {
      sim.tick++;
      sim.events.length = 0;
      // during hitstop only the victims' shake and the camera run
      for (const e of enemies) if (e.shakeT > 0) e.shakeT--;
      if (sim.hitstop > 0) { sim.hitstop--; fx.update(true); return; }
      for (const id of tokens) { const e = enemies.find((x) => x.uid === id); if (!e || e.removed || !['chase', 'windup', 'attack', 'recover'].includes(e.state)) tokens.delete(id); }
      if (sim.streakT > 0 && --sim.streakT === 0) sim.streak = 0;
      updatePlayer(input);
      updateFlow();
      // slow motion: the world skips every other tick, the player doesn't
      const worldTicks = sim.slowmo > 0 ? (sim.slowmo-- & 1) === 0 : true;
      if (worldTicks) for (const e of enemies) updateEnemy(e);
      separate();
      if (worldTicks) updateProjectiles();
      updatePickups();
      updateTraps();
      updateLocks();
      updateRelics(input);
      updateAltars(input);
      updateStairs();
      if (sim.banner && ++sim.banner.t > 150) sim.banner = null;
      fx.update(false);
      for (const s of fx.stains) stain(s.x, s.y, s.c);
      fx.stains.length = 0;
      enemies = enemies.filter((e) => !e.removed);
    },

    /** the stairs are open and the player stands on them */
    onStairs() {
      if (!floor || sim.sealed) return false;
      const { tx, ty } = floor.stairs;
      const fx0 = Math.floor(player.x / TILE), fy = Math.floor((player.y - 2) / TILE);
      return fx0 >= tx && fx0 <= tx + 1 && fy >= ty && fy <= ty + 1;
    },

    /** debug and checks: an enemy at (x, y), already aware of the player */
    debugSpawn(type, x, y, elite = false) {
      // snap to the nearest open tile, spiralling out
      let tx = Math.floor(x / TILE), ty = Math.floor((y - 2) / TILE);
      for (let r = 0; r < 8 && solidAt(tx, ty); r++) {
        const ring = [];
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && !solidAt(tx + dx, ty + dy)) ring.push([tx + dx, ty + dy]);
        if (ring.length) { ring.sort((a, b) => Math.hypot(a[0] * TILE + 8 - x, a[1] * TILE + 10 - y) - Math.hypot(b[0] * TILE + 8 - x, b[1] * TILE + 10 - y)); [tx, ty] = ring[0]; x = tx * TILE + 8; y = ty * TILE + 10; }
      }
      const e = spawn(type, x, y, { elite });
      e.alerted = true; e.st = 0;
      return { uid: e.uid, type, hp: e.hp };
    },

    /** stats for checks and the debug handle */
    summary() {
      const by = {};
      for (const e of enemies) by[e.type] = (by[e.type] ?? 0) + 1;
      return { hp: player.hp, state: player.state, enemies: enemies.length, alive: enemies.filter(ALIVE).length, by, kills: sim.kills, sealed: sim.sealed, projectiles: projectiles.length, particles: fx.particles.length };
    },
    /** a hash of the whole sim state, for determinism checks */
    hash() {
      let h = 0x811c9dc5;
      const mix = (v) => { h ^= Math.round(v * 100) | 0; h = Math.imul(h, 0x01000193); };
      mix(player.x); mix(player.y); mix(player.hp); mix(sim.kills); mix(fx.particles.length);
      for (const e of enemies) { mix(e.x); mix(e.y); mix(e.hp); mix(e.st); }
      for (const p of projectiles) { mix(p.x); mix(p.y); }
      return (h >>> 0).toString(16);
    },
  };

  // ---- world helpers ---------------------------------------------------------------------
  const solidAt = (tx, ty) => !floor || tx < 0 || ty < 0 || tx >= floor.w || ty >= floor.h || floor.solid[ty * floor.w + tx] === 1;
  const wallAt = (tx, ty) => !floor || tx < 0 || ty < 0 || tx >= floor.w || ty >= floor.h || floor.grid[ty * floor.w + tx] !== OPEN;
  const event = (type, a, extra) => sim.events.push({ type, x: a?.x ?? 0, y: a?.y ?? 0, ...extra });
  const dist = (a, b) => Math.hypot(b.x - a.x, (b.y - a.y) / HIT_Y);
  const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

  // what the camera shows (game.js cameraTarget on a 480x270 view: centred 12 px above the
  // hero's feet, clamped to the floor). A global freeze or camera shake is spent only on what
  // the player can see: a freeze they can't account for reads as input lag.
  const VIEW_W = 480, VIEW_H = 270;
  function seen(x, y, pad = 8) {
    const W = floor ? floor.w * TILE : VIEW_W, H = floor ? floor.h * TILE : VIEW_H;
    const cx = Math.max(0, Math.min(W - VIEW_W, Math.round(player.x - VIEW_W / 2)));
    const cy = Math.max(0, Math.min(H - VIEW_H, Math.round(player.y - 12 - VIEW_H / 2)));
    return x >= cx - pad && x < cx + VIEW_W + pad && y >= cy - pad && y < cy + VIEW_H + pad;
  }

  /** sight: walls block it, props don't */
  function los(a, b) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 5);
    for (let k = 1; k < n; k++) {
      const x = a.x + (b.x - a.x) * (k / n), y = a.y - 4 + (b.y - a.y) * (k / n);
      if (wallAt(Math.floor(x / TILE), Math.floor(y / TILE))) return false;
    }
    return true;
  }
  /** a straight walk is clear for a body this wide */
  function clearPath(a, b, hw = 4) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4);
    const nx = -(b.y - a.y), ny = b.x - a.x, nl = Math.hypot(nx, ny) || 1;
    for (let k = 1; k <= n; k++) for (const s of [-1, 0, 1]) {
      const x = a.x + (b.x - a.x) * (k / n) + (nx / nl) * hw * s, y = a.y - 2 + (b.y - a.y) * (k / n) + (ny / nl) * hw * s;
      if (solidAt(Math.floor(x / TILE), Math.floor(y / TILE))) return false;
    }
    return true;
  }

  function markDirty(x0, y0, x1, y1) {
    const d = sim.dirty;
    sim.dirty = d ? { x0: Math.min(d.x0, x0), y0: Math.min(d.y0, y0), x1: Math.max(d.x1, x1), y1: Math.max(d.y1, y1) } : { x0, y0, x1, y1 };
  }
  /** paint one blood or dust pixel into the floor, on open floor only */
  function stain(x, y, c) {
    if (!layer || wallAt(Math.floor(x / TILE), Math.floor(y / TILE))) return;
    const o = (y * layer.w + x) * 4;
    if (x < 0 || y < 0 || x >= layer.w || y >= layer.h || !layer.color[o + 3]) return;
    layer.color[o] = (c >> 16) & 255; layer.color[o + 1] = (c >> 8) & 255; layer.color[o + 2] = c & 255;
    markDirty(x, y, x + 1, y + 1);
  }
  /** bake a decal and press it into the floor around (x, y), over open floor only */
  function stamp(art, params, x, y) {
    if (!layer || !hasArt(art)) return;
    const buf = bakeArt(art, params, hashInts(floor.seed, x | 0, y | 0, sim.tick));
    const a = getArt(art).anchor ?? { x: buf.w >> 1, y: buf.h - 1 };
    const ox = Math.round(x - a.x), oy = Math.round(y - a.y);
    for (let j = 0; j < buf.h; j++) for (let i = 0; i < buf.w; i++) {
      const si = j * buf.w + i, wx = ox + i, wy = oy + j;
      if (!buf.color[si * 4 + 3] || wx < 0 || wy < 0 || wx >= layer.w || wy >= layer.h) continue;
      if (wallAt(Math.floor(wx / TILE), Math.floor(wy / TILE))) continue;
      const ti = wy * layer.w + wx;
      for (let k = 0; k < 4; k++) { layer.color[ti * 4 + k] = buf.color[si * 4 + k]; layer.data[ti * 4 + k] = buf.data[si * 4 + k]; }
    }
    markDirty(ox, oy, ox + buf.w, oy + buf.h);
  }
  function setStairs(sealed) {
    floor.sealed = sealed;
    if (!layer || !hasArt('dungeon.stairs')) return;
    const { tx, ty } = floor.stairs;
    const buf = bakeArt('dungeon.stairs', { sealed }, hashInts(floor.seed, tx, ty));
    layer.blit(buf, tx * TILE, ty * TILE);
    markDirty(tx * TILE, ty * TILE, tx * TILE + buf.w, ty * TILE + buf.h);
    const def = getArt('dungeon.stairs'), L = def.light?.({ ...def.params, sealed });
    const i = lights.findIndex((l) => l.tag === 'stairs');
    if (L && i >= 0) lights[i] = { ...lights[i], x: tx * TILE + L.dx, y: ty * TILE + L.dy, radius: L.radius, color: L.color, intensity: L.intensity, flicker: L.flicker ?? 0 };
  }

  // ---- flow field toward the player --------------------------------------------------------
  function updateFlow() {
    const tx = Math.floor(player.x / TILE), ty = Math.floor((player.y - 2) / TILE);
    const t = ty * floor.w + tx;
    if (t === flowTile && sim.tick % 30) return;
    flowTile = t;
    const { w, h } = floor;
    flow = new Int16Array(w * h).fill(-1);
    const q = new Int32Array(w * h);
    let head = 0, tail = 0;
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return;
    flow[t] = 0; q[tail++] = t;
    while (head < tail) {
      const i = q[head++], x = i % w, y = (i / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (flow[j] >= 0 || floor.solid[j]) continue;
        if (dx && dy && (floor.solid[y * w + nx] || floor.solid[ny * w + x])) continue;   // no cutting corners
        flow[j] = flow[i] + 1; q[tail++] = j;
      }
    }
  }
  /** direction one step down the flow field from (x, y), or null */
  function flowStep(x, y) {
    if (!flow) return null;
    const { w, h } = floor, tx = Math.floor(x / TILE), ty = Math.floor((y - 2) / TILE);
    const here = tx >= 0 && ty >= 0 && tx < w && ty < h ? flow[ty * w + tx] : -1;
    let best = null, bd = here < 0 ? 1e9 : here;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = tx + dx, ny = ty + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const v = flow[ny * w + nx];
      if (v < 0 || v >= bd) continue;
      if (dx && dy && (floor.solid[ty * w + nx] || floor.solid[ny * w + tx])) continue;
      bd = v; best = [nx * TILE + 8 - x, ny * TILE + 11 - y];
    }
    return best;
  }

  // ---- the context enemy behaviours see ---------------------------------------------------
  const c = {
    player, rng, fx, seen,
    get tick() { return sim.tick; },
    dist, angleTo, los, clearPath,
    go(e, state) { e.state = state; e.st = 0; e.direct = false; },
    event,
    count: (fn) => enemies.reduce((n, e) => n + (!e.removed && fn(e) ? 1 : 0), 0),
    notices(e) {
      if (player.state === 'dead') return false;
      if (e.alerted) return true;
      const near = dist(e, player) < e.def.aggro * (e.elite ? 1.2 : 1) && los(e, player);
      if (near) alertAround(e);
      return near;
    },
    stop(e) { e.tvx = 0; e.tvy = 0; e.direct = false; },
    drive(e, ang, speed) { e.tvx = Math.cos(ang) * speed; e.tvy = Math.sin(ang) * speed; e.direct = true; },
    /**
     * The lane a charge will run from where e stands: the charge's own movement played ahead
     * (`speedAt(tick)` px/s for up to `ticks` ticks, sliding round clipped corners, stopping
     * where it crashes), `w` px either side of its path
     */
    planLane(e, ang, speedAt, ticks, w) {
      const b = { x: e.x, y: e.y }, pts = [{ x: b.x, y: b.y }];
      for (let t = 1; t <= ticks; t++) {
        const sp = speedAt(t), r = moveBody(b, Math.cos(ang) * sp * STEP, Math.sin(ang) * sp * STEP, e.def.feet, solidAt);
        pts.push({ x: b.x, y: b.y });
        if ((r.hitX || r.hitY) && sp > 60) break;
      }
      return laneFrom(pts, ang, w, e.def.radius + 4);
    },
    /** the charge's blow: lands while the hero stands inside the lane, level with the charger's body */
    laneStrike(e, lane, o) {
      if (player.state === 'dead') return false;
      const me = onLane(lane, e.x, e.y), h = onLane(lane, player.x, player.y);
      if (!me || !h || h.off > lane.w || h.q < me.q - lane.w || h.q > me.q + e.def.radius + 4) return false;
      return hurtPlayer(o.dmg, angleTo(e, player), o.knock, e);
    },
    driveXY(e, dx, dy, speed) { const l = Math.hypot(dx, dy) || 1; e.tvx = (dx / l) * speed; e.tvy = (dy / l) * speed; e.direct = false; },
    /** walk toward the player, flanking `flank` px off to one side when close */
    chase(e, speed, flank) {
      let tx = player.x, ty = player.y;
      if (flank) { tx += Math.cos(e.flank) * flank; ty += Math.sin(e.flank) * flank * 0.6; }
      const goal = { x: tx, y: ty };
      if (Math.hypot(tx - e.x, ty - e.y) < 60 && clearPath(e, goal, e.def.feet.hw)) { c.driveXY(e, tx - e.x, ty - e.y, speed); return; }
      const s = flowStep(e.x, e.y);
      if (s) c.driveXY(e, s[0], s[1], speed); else c.driveXY(e, tx - e.x, ty - e.y, speed);
    },
    wander(e, k = 0.4) {
      if (e.st % 80 === 0) e.wanderAng = rng.chance(0.4) ? null : rng.range(0, Math.PI * 2);
      const home = Math.hypot(e.home.x - e.x, e.home.y - e.y);
      if (home > 36) c.driveXY(e, e.home.x - e.x, e.home.y - e.y, e.speed * k);
      else if (e.wanderAng == null) c.stop(e);
      else c.drive(e, e.wanderAng, e.speed * k), (e.direct = false);
    },
    /** the tell's last beat: a glint on the weapon about 10 ticks before the attack lands */
    glint(e, o = {}) {
      const z = o.z ?? e.def.height * 0.8;
      fx.glint(e.x + Math.cos(e.ang) * 6, e.y + Math.sin(e.ang) * 4, z, { ramp: o.ramp ?? 'blood', hi: o.hi ?? 2, size: o.size ?? 4 });
      event('glint', e);
    },
    angDiff,
    /** the direction the hero is facing (or attacking), as a ground angle */
    playerFacingAng: () => (player.state === 'attack' || player.state === 'heavy' || player.state === 'charge' ? player.ang : angleOf(player.facing)),
    nearestAlly(e, fn, r) {
      let best = null, bd = r;
      for (const o of enemies) { if (o === e || o.removed || !ALIVE(o) || !fn(o)) continue; const d = Math.hypot(o.x - e.x, o.y - e.y); if (d < bd) { bd = d; best = o; } }
      return best;
    },
    /** orbit the player at radius r (holding off while others take their turn) */
    circle(e, r, speed) {
      const a = angleTo(e, player), d = dist(e, player), tang = a + e.spin * (Math.PI / 2), radial = (d - r) / 10;
      c.driveXY(e, Math.cos(tang) * 0.7 + Math.cos(a) * radial, Math.sin(tang) * 0.7 + Math.sin(a) * radial, speed);
    },
    /** attack tokens: only a few melee enemies may wind up at once, so a crowd attacks in turns */
    hasToken: (e) => tokens.has(e.uid),
    takeToken(e) { if (tokens.has(e.uid)) return true; if (tokens.size >= 2 + (sim.depth >= 3 ? 1 : 0)) return false; tokens.add(e.uid); return true; },
    dropToken: (e) => { tokens.delete(e.uid); },
    /** an enemy's melee hit: lands if the player is inside the reach and arc */
    strike(e, o) {
      if (player.state === 'dead') return false;
      const d = dist(e, player), a = angleTo(e, player);
      if (d > o.reach + 4 || Math.abs(angDiff(a, e.ang)) > o.arc) return false;
      return hurtPlayer(o.dmg, a, o.knock, e);
    },
    /** a bolt from e's hands */
    shoot(e, ang, o) {
      projectiles.push({ x: e.x + Math.cos(ang) * 6, y: e.y + Math.sin(ang) * 4, z: 12, vx: Math.cos(ang) * o.speed, vy: Math.sin(ang) * o.speed, owner: 'enemy', src: e.uid, dmg: o.dmg, life: 260, r: 3, t: 0 });
    },
    /** the brute's slam: hurts everything inside the ring drawn on the floor */
    quake(x, y, r, dmg, knock, e) {
      fx.burst(x, y, 1, { n: 26, ramp: 'stone', i: [2, 5], speed: [0.8, 2.6], up: [0.6, 2.4], life: [18, 34], g: 0.12 });
      fx.burst(x, y, 1, { n: 10, ramp: 'earth', i: [1, 3], speed: [1.5, 3], up: [0.2, 0.8], life: [10, 20], stain: true });
      fx.light(x, y, 8, 70, 0xffb070, 1.4, 10);
      const pd = Math.hypot(player.x - x, player.y - y);
      if (seen(x, y)) fx.addTrauma(Math.max(0.2, 0.65 - pd / 300));
      event('slam', { x, y });
      const dx = (player.x - x) / r, dy = (player.y - y) / (r * GROUND_Y);
      if (dx * dx + dy * dy <= 1) hurtPlayer(dmg, Math.atan2(player.y - y, player.x - x), knock, e);
    },
    /** the hexer's blink: reappear on open floor 80-120 px from the player, in sight of them */
    blinkAway(e) {
      fx.burst(e.x, e.y, 10, { n: 16, ramp: 'hex', i: [2, 5], speed: [0.6, 1.8], up: [0.2, 1.4], life: [12, 24], e: 1, g: 0.02 });
      for (let k = 0; k < 40; k++) {
        const a = rng.range(0, Math.PI * 2), r = rng.range(80, 120);
        const x = player.x + Math.cos(a) * r, y = player.y + Math.sin(a) * r;
        const tx = Math.floor(x / TILE), ty = Math.floor((y - 2) / TILE);
        if (solidAt(tx, ty) || solidAt(tx - 1, ty) || solidAt(tx + 1, ty) || !los({ x, y }, player)) continue;
        if (e.lockedIn && floor.region[ty * floor.w + tx] !== e.room) continue;   // never blink out of a sealed room
        e.x = e.px = tx * TILE + 8; e.y = e.py = ty * TILE + 10;
        break;
      }
      fx.burst(e.x, e.y, 10, { n: 16, ramp: 'hex', i: [2, 5], speed: [0.6, 1.8], up: [0.2, 1.4], life: [12, 24], e: 1, g: 0.02 });
      fx.light(e.x, e.y, 14, 60, 0xb04fd0, 1.5, 12);
    },
  };

  function alertAround(src) {
    for (const e of enemies) if (e !== src && !e.alerted && Math.hypot(e.x - src.x, e.y - src.y) < 120 && los(e, src)) e.alerted = true;
  }

  function spawn(type, x, y, s = {}) {
    const def = ENEMY_TYPES[type], el = !!s.elite, sc = eliteScale(def, el);
    const e = {
      uid: uid++, type, def, elite: el, guard: !!s.guard, x, y, px: x, py: y, home: { x, y },
      vx: 0, vy: 0, tvx: 0, tvy: 0, kvx: 0, kvy: 0, direct: false,
      hp: sc.hp, maxHp: sc.hp, dmg: sc.dmg, speed: sc.speed, poiseLeft: def.poise,
      state: 'idle', st: rng.int(0, 79), ang: rng.range(0, Math.PI * 2), facing: rng.int(0, 7), frame: 0, walked: 0, moving: false,
      flash: 0, flashColor: [1, 1, 1], cd: rng.int(20, 60), blinkCd: 0, chargeCd: 90, spin: rng.chance(0.5) ? 1 : -1, flank: rng.range(0, Math.PI * 2),
      hurtT: 0, freeze: 0, wallHit: false, swung: false, ring: null, alerted: false, removed: false, dissolve: 0, lastSwing: 0,
      room: s.room ?? -1, trapHit: -1,
    };
    enemies.push(e);
    return e;
  }

  // ---- the player ----------------------------------------------------------------------
  /**
   * Aim assist. Pushing a direction: the nearest enemy within 64 px and 55 degrees of it.
   * Standing still: the nearest enemy within 44 px, any direction. Otherwise where you face.
   */
  function aim(ang, steering) {
    let best = null, bd = 1e9;
    for (const e of enemies) {
      if (e.removed || !(ALIVE(e) || e.state === 'pile')) continue;
      const d = dist(player, e), da = Math.abs(angDiff(angleTo(player, e), ang));
      const ok = steering ? (d < 64 && da < 0.96) || d < 18 : d < 44;
      if (ok) { const score = d + (steering ? da * 24 : 0); if (score < bd) { bd = score; best = e; } }
    }
    return best ? angleTo(player, best) : ang;
  }

  function startAttack(combo, input) {
    const ax = input.axis();
    const steering = !!(ax.x || ax.y);
    const want = steering ? Math.atan2(ax.y, ax.x) : angleOf(player.facing);
    const ang = aim(want, steering);
    Object.assign(player, { state: 'attack', st: 0, combo, ang, facing: facingOf(ang), swing: swingIds++, queued: false, vx: 0, vy: 0 });
    player.hitList = new Set();
    input.consume('attack');
    event('swing', player, { combo });
  }

  function startCharge() {
    Object.assign(player, { state: 'charge', st: 0, chargeLv: 0, queued: false, ang: angleOf(player.facing) });
    event('charging', player, { level: 0 });
  }

  function startHeavy() {
    const ang = aim(player.ang, true);
    Object.assign(player, { state: 'heavy', st: 0, ang, facing: facingOf(ang), swing: swingIds++ });
    player.hitList = new Set();
    event('swing', player, { combo: 3, level: player.chargeLv });
  }

  function startRoll(input) {
    const ax = input.axis();
    const ang = ax.x || ax.y ? Math.atan2(ax.y, ax.x) : angleOf(player.facing);
    Object.assign(player, { state: 'roll', st: 0, ang, facing: facingOf(ang), iframes: Math.max(player.iframes, ROLL.iframes), perfect: false, queued: false });
    input.consume('dodge');
    fx.burst(player.x, player.y, 0, { n: 5, ramp: 'stone', i: [2, 4], speed: [0.3, 0.9], up: [0.3, 0.9], life: [10, 16], ang: ang + Math.PI, spread: 0.7 });
    event('roll', player);
  }

  function updatePlayer(input) {
    const p = player;
    p.px = p.x; p.py = p.y;
    if (p.iframes > 0) p.iframes--;
    if (p.flash > 0) p.flash--;
    if (p.rollCd > 0) p.rollCd--;
    p.st++;
    // the health bar's trail: holds after a hit, then drains to the real value
    if (p.hpGhost === undefined || p.hpGhost < p.hp) p.hpGhost = p.hp;
    else if (sim.tick - (p.lastHurt ?? 0) > 24) p.hpGhost = Math.max(p.hp, p.hpGhost - 0.7);
    const kick = () => { if (Math.abs(p.kvx) + Math.abs(p.kvy) > 1) { moveBody(p, p.kvx * STEP, p.kvy * STEP, PFEET, solidAt); p.kvx *= 0.8; p.kvy *= 0.8; } };

    switch (p.state) {
      case 'move': {
        if (input.buffered('dodge', 8) && p.rollCd <= 0) { startRoll(input); break; }
        if (input.down('heavy')) { startCharge(); break; }
        if (input.buffered('attack', 8)) { startAttack(0, input); break; }
        p.update(STEP, input.axis(), solidAt);
        kick();
        p.anim = { pose: 'walk', frame: p.frame, moving: p.moving };
        break;
      }
      case 'attack': {
        const A = ATTACKS[p.combo];
        if (p.st >= 2 && p.st <= A.act[1] && !nearestWithin(13)) moveBody(p, Math.cos(p.ang) * A.lunge, Math.sin(p.ang) * A.lunge, PFEET, solidAt);
        kick();
        if (p.st === A.act[0]) {
          fx.push(p.ang, A.spin ? 2 : 3);
          const from = p.ang + A.sweep[0], to = p.ang + A.sweep[1];
          fx.slash({ x: p.x, y: p.y, z: 10, from, to, r: A.reach - 3, dur: A.act[1] - A.act[0] + 1, ramp: 'arcane', hi: 5, floor: 4, edge: 0xece4cf, width: A.spin ? 6 : 5, linger: A.spin ? 5 : 4 });
          fx.light(p.x + Math.cos(p.ang) * 10, p.y + Math.sin(p.ang) * 8, 14, 52, 0x9fe8dc, 0.8, 6);
        }
        if (p.st >= A.act[0] && p.st <= A.act[1]) resolveHits(A);
        if (p.st >= A.act[0] - 2 && p.combo < 2 && input.buffered('attack', 10)) { p.queued = true; input.consume('attack'); }
        if (p.queued && p.st >= A.chain) { startAttack(p.combo + 1, input); break; }
        if (p.st >= A.cancel && input.buffered('dodge', 8) && p.rollCd <= 0) { startRoll(input); break; }
        if (p.st >= A.cancel && input.pressed('heavy')) { startCharge(); break; }
        // the spin turns the body all the way round across its hits
        const spinK = A.spin && p.st >= A.act[0] && p.st <= A.act[1] ? Math.floor(((p.st - A.act[0]) / (A.act[1] - A.act[0] + 1)) * 4) : 0;
        p.anim = { pose: 'attack', combo: p.combo, frame: p.st < A.act[0] ? 0 : p.st <= A.act[1] ? 1 : 2, turn: spinK };
        if (p.st >= A.dur) { p.state = 'move'; p.st = 0; }
        break;
      }
      case 'charge': {
        // walk slowly, aim with the stick; the blade gathers light as the levels fill
        const ax = input.axis();
        p.update(STEP, { x: ax.x * HEAVY.crawl, y: ax.y * HEAVY.crawl }, solidAt);
        if (ax.x || ax.y) p.ang = Math.atan2(ax.y, ax.x);
        kick();
        const lv = p.st >= HEAVY.levels[1] ? 2 : p.st >= HEAVY.levels[0] ? 1 : 0;
        if (lv > p.chargeLv) {
          p.chargeLv = lv; p.flash = 2; p.flashColor = lv === 2 ? [1, 0.95, 0.8] : [0.6, 0.95, 0.9];
          fx.glint(p.x + Math.cos(p.ang) * 4, p.y + Math.sin(p.ang) * 3, 22, { ramp: 'arcane', hi: 5, size: lv === 2 ? 6 : 4 });
          event('charging', p, { level: lv });
        }
        if (p.st % 3 === 0) {
          const a = rng.range(0, Math.PI * 2), r = rng.range(10, 16);
          fx.particles.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r * 0.55, z: 14, vx: -Math.cos(a) * r / 10, vy: -Math.sin(a) * r * 0.55 / 10, vz: 0.6, life: 10, max: 10, ramp: 'arcane', i0: 3 + p.chargeLv, i1: 3, e: 1, g: 0, drag: 1, stain: false, size: 1, bounce: 0, streak: 0 });
        }
        p.anim = { pose: 'heavy', frame: p.chargeLv === 2 ? 1 : 0 };
        if (input.buffered('dodge', 4) && p.rollCd <= 0) { startRoll(input); break; }
        if (!input.down('heavy')) startHeavy();
        break;
      }
      case 'heavy': {
        // the wide smash boon: a full charge throws its shockwave twice as far and staggers all it catches
        const lv = p.chargeLv, wide = lv === 2 && !!player.boons?.quake;
        const H = { ...HEAVY, dmg: HEAVY.dmg[lv], knock: HEAVY.knock[lv], hitstop: HEAVY.hitstop[lv], trauma: HEAVY.trauma[lv], heavy: true, shieldBreak: lv > 0, aoe: wide ? QUAKE_AOE : HEAVY.aoe, stagger: wide };
        if (p.st >= 1 && p.st <= H.act[0] && !nearestWithin(12)) moveBody(p, Math.cos(p.ang) * 1.6, Math.sin(p.ang) * 1.6, PFEET, solidAt);
        kick();
        if (p.st === H.act[0]) {
          // the blade lands: a shockwave, a dust ring and a crack in the floor
          const lx = p.x + Math.cos(p.ang) * H.land, ly = p.y + Math.sin(p.ang) * H.land * H.landY;
          fx.burst(lx, ly, 1, { n: 16 + lv * 8, ramp: 'stone', i: [2, 5], speed: [0.8, 2.4], up: [0.6, 2], life: [16, 30], g: 0.12 });
          fx.burst(lx, ly, 2, { n: 8 + lv * 4, ramp: 'arcane', i: [4, 5], speed: [1.8, 3.4], up: [0.2, 1], life: [5, 9], e: 1, streak: 2.6, g: 0.06 });
          fx.impact(lx, ly, 2, { r: 14 + lv * 4, dur: 8, ramp: 'arcane', hi: 5, core: 0xece4cf });
          fx.ring({ x: lx, y: ly, r: H.aoe + 4, ramp: wide ? 'moss' : 'arcane', i: wide ? 3 : 4, e: 0.8, steady: true, ttl: wide ? 10 : 6 });
          fx.light(lx, ly, 6, 60 + lv * 20, 0x9fe8dc, 1.2 + lv * 0.4, 8);
          fx.addTrauma(H.trauma); fx.push(p.ang, 3 + lv);
          if (lv > 0) stamp('dungeon.rubble', { count: 2 + lv }, lx, ly + 4);
          event('heavy', p, { level: lv });
          p.landAt = [lx, ly];
        }
        if (p.st >= H.act[0] && p.st <= H.act[1]) resolveHits(H);
        p.anim = { pose: 'heavy', frame: p.st < 3 ? 1 : p.st < 14 ? 2 : 3 };
        if (p.st >= H.cancel && input.buffered('dodge', 8) && p.rollCd <= 0) { startRoll(input); break; }
        if (p.st >= H.dur) { p.state = 'move'; p.st = 0; }
        break;
      }
      case 'roll': {
        const t = p.st / ROLL.dur, sp = ROLL.speed[0] + (ROLL.speed[1] - ROLL.speed[0]) * t;
        moveBody(p, Math.cos(p.ang) * sp * STEP, Math.sin(p.ang) * sp * STEP, PFEET, solidAt);
        if (p.st % 4 === 0) fx.burst(p.x, p.y, 0, { n: 1, ramp: 'stone', i: [2, 3], speed: [0.1, 0.3], up: [0.2, 0.5], life: [8, 12] });
        p.anim = { pose: 'roll', frame: Math.min(3, Math.floor(t * 4)) };
        if (p.st >= ROLL.dur) { p.state = 'move'; p.st = 0; p.rollCd = ROLL.cooldown; p.vx = Math.cos(p.ang) * 50; p.vy = Math.sin(p.ang) * 50; }
        break;
      }
      case 'hurt':
        kick();
        p.anim = { pose: 'hurt', frame: 0 };
        if (p.st >= 14) { p.state = 'move'; p.st = 0; }
        break;
      case 'dead':
        kick();
        p.anim = { pose: 'dead', frame: p.st < 10 ? 0 : 1 };
        break;
    }
  }

  function nearestWithin(r) { return enemies.some((e) => ALIVE(e) && Math.hypot(e.x - player.x, e.y - player.y) < r + e.def.radius); }

  function inArc(A, x, y, radius) {
    if (A.heavy && player.landAt && Math.hypot(x - player.landAt[0], (y - player.landAt[1]) / HIT_Y) <= A.aoe + radius) return true;
    const dx = x - player.x, dy = (y - player.y) / HIT_Y, d = Math.hypot(dx, dy);
    if (d > A.reach + radius) return false;
    if (A.spin || d < radius + 3) return true;
    return Math.abs(angDiff(Math.atan2(dy, dx), player.ang)) <= A.arc + Math.atan2(radius, Math.max(1, d));
  }

  function resolveHits(A) {
    for (const e of enemies) {
      if (e.removed || player.hitList.has(e.uid)) continue;
      if (!(ALIVE(e) || e.state === 'pile' || e.state === 'rise')) continue;
      if (!inArc(A, e.x, e.y, e.def.radius)) continue;
      player.hitList.add(e.uid);
      hitEnemy(e, A);
    }
    for (const s of props) {
      const key = BREAKABLE[s.art];
      if (!key || s.params[key] || player.hitList.has(s)) continue;
      if (!inArc(A, s.x + s.buf.w / 2, s.sortY, 6)) continue;
      player.hitList.add(s);
      breakProp(s);
    }
    for (const b of projectiles) {
      if (b.owner !== 'enemy' || !inArc(A, b.x, b.y, 6)) continue;
      // parry: the bolt flies back at whoever cast it, harder
      const src = enemies.find((e) => e.uid === b.src && ALIVE(e));
      const ang = src ? Math.atan2(src.y - b.y, src.x - b.x) : Math.atan2(b.y - player.y, b.x - player.x);
      const sp = Math.hypot(b.vx, b.vy) * 1.6;
      Object.assign(b, { owner: 'player', vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, dmg: 16, life: 200 });
      fx.burst(b.x, b.y, b.z, { n: 10, ramp: 'ember', i: [4, 6], speed: [0.8, 2], life: [8, 14], e: 1 });
      fx.number(b.x, b.y, 16, 'PARRY', 'info');
      sim.hitstop = Math.max(sim.hitstop, 4); fx.addTrauma(0.15);
      event('parry', b);
    }
  }

  /**
   * A blow on an enemy. Only the hero's own blows, landed where the player can see them, freeze
   * the game and kick the camera; anything else (a spike, a blow off-screen) freezes and shakes
   * the victim alone.
   */
  function hitEnemy(e, A) {
    const ang = angleTo(player, e), hx = (e.x + player.x * 0.4) / 1.4, hy = (e.y + player.y * 0.4) / 1.4, hz = e.def.height * 0.55;
    const felt = !A.trap && seen(e.x, e.y);
    const freeze = (n, trauma) => { if (felt) { sim.hitstop = Math.max(sim.hitstop, n); fx.addTrauma(trauma); } else e.freeze = Math.max(e.freeze ?? 0, n); };
    if (e.state === 'pile' || e.state === 'rise') {
      // smashing the bones before they rise puts the skeleton down for good
      fx.burst(e.x, e.y, 3, { n: 24, ramp: 'bone', i: [0, 2], speed: [0.8, 2.6], up: [1, 2.6], life: [22, 40], g: 0.14, size: 1 });
      fx.burst(e.x, e.y, 3, { n: 6, ramp: 'ember', i: [4, 6], speed: [0.6, 1.6], life: [8, 14], e: 1 });
      stamp('dungeon.bones', { count: 4, skull: true }, e.x, e.y + 2);
      e.state = 'dead'; e.st = 0; e.removedAt = 1;
      sim.kills++; freeze(5, 0.28);
      fx.number(e.x, e.y, 14, 'SHATTER', 'info');
      event('shatter', e); dropHeal(e.x, e.y, 0.3);
      return;
    }
    // an elite skeleton's shield turns blows from the front aside
    const facing = ['idle', 'notice', 'chase', 'windup'].includes(e.state) && Math.abs(angDiff(e.ang, angleTo(e, player))) < 1.0;
    if (e.def.shield && e.elite && facing && !e.shieldBroken && A.shieldBreak) {
      // a charged heavy splits the shield: no more blocks from this one
      e.shieldBroken = true;
      fx.burst(hx, hy, hz, { n: 18, ramp: 'earth', i: [1, 3], speed: [1, 2.6], up: [0.6, 1.8], life: [16, 30], ang, spread: 1.2 });
      fx.burst(hx, hy, hz, { n: 10, ramp: 'stone', i: [4, 6], speed: [1.6, 3.2], up: [0.3, 1], life: [5, 9], e: 1, ang, spread: 0.9, streak: 3 });
      fx.number(e.x, e.y, e.def.height + 4, 'SHIELD BROKEN', 'info');
      freeze(10, 0.4);   // the full freeze: a shield breaking is a moment worth stopping for
      event('shieldbreak', e);
    } else if (e.def.shield && e.elite && facing && !e.shieldBroken) {
      fx.burst(hx, hy, hz, { n: 9, ramp: 'ember', i: [4, 6], speed: [0.8, 2.2], life: [6, 12], e: 1, ang: ang + Math.PI, spread: 1 });
      fx.number(e.x, e.y, e.def.height, 'BLOCK', 'block');
      player.kvx = -Math.cos(ang) * 120; player.kvy = -Math.sin(ang) * 120;
      e.flash = 3; e.flashColor = [0.8, 0.85, 1]; e.cd = Math.min(e.cd, 6); e.ang = angleTo(e, player);
      freeze(4, 0.12);
      event('block', e);
      return;
    }
    const crit = rng.chance(0.12);
    const stunned = e.state === 'stunned';
    const dmg = Math.max(1, Math.round(A.dmg * rng.range(0.9, 1.1) * (crit ? 1.7 : 1) * (stunned ? 1.5 : 1)));
    e.hp -= dmg; e.flash = 3; e.flashColor = [1, 1, 1]; e.hurtT = 150;
    fx.number(e.x, e.y, e.def.height, dmg, crit || A.heavy ? 'crit' : 'hit');
    const kv = (A.knock * (crit ? 1.3 : 1)) / e.def.mass;
    e.kvx += Math.cos(ang) * kv; e.kvy += Math.sin(ang) * kv;
    if (!e.alerted) { e.alerted = true; alertAround(e); }
    // poise: light hits chip it away; when it breaks the enemy staggers (and drops its attack)
    e.poiseLeft -= dmg * (A.spin ? 1.6 : 1) * (crit ? 1.5 : 1) * (A.heavy ? HEAVY.poise : 1);
    // hyper-armour: once an attack is committed (the late windup and the swing itself) hits
    // still hurt but don't interrupt it, so trading blows with a winding-up enemy costs you
    const committed = ['attack', 'dart', 'charge', 'smash', 'blink'].includes(e.state)
      || ((e.state === 'windup' || e.state === 'crouch' || e.state === 'slam' || e.state === 'cast') && e.st >= (e.def.armorAt ?? 10));
    const canStagger = !committed;
    if (committed && e.hp - 0 > 0) {
      // armour: the hit lands but can't stop the attack; a steel clink says why
      fx.glint(e.x, e.y, e.def.height * 0.6, { ramp: 'stone', hi: 6, size: 3, dur: 6 });
      event('armor', e);
    }
    // the wide smash staggers anything not already mid-swing, armoured windups included; a swing
    // already under way (a lunge, a bite, a charge) still goes through
    const wideStagger = A.stagger && !['attack', 'dart', 'charge', 'smash', 'blink'].includes(e.state);
    if (wideStagger) e.poiseLeft = 0;
    if (e.poiseLeft <= 0 && (canStagger || wideStagger) && e.hp > 0) {
      if (e.ring) { e.ring.done = true; e.ring = null; }
      e.state = 'hurt'; e.st = 0; e.direct = false; e.poiseLeft = e.def.poise;
    }
    // sparks where the blade lands, and the creature's own debris
    // sparks streak away from the blade (cool white: the hero's colour), longer on heavy blows
    const big = crit || A.spin || A.heavy;
    fx.burst(hx, hy, hz, { n: big ? 8 : 4, ramp: 'arcane', i: [4, 5], fade: 2, speed: big ? [1.8, 3.6] : [1.4, 2.8], up: [0.3, 1.2], life: [5, 9], e: 1, ang, spread: 0.55, streak: big ? 3.2 : 2, g: 0.08 });
    if (big) fx.impact(hx, hy, hz, { r: A.heavy ? 16 : crit ? 13 : 11, dur: crit || A.heavy ? 8 : 6, ramp: 'arcane', hi: 5, core: 0xece4cf });
    else fx.cross(hx, hy, hz, ang, { len: 6 });
    if (felt) fx.push(ang, big ? 3 : 2);
    e.shakeT = A.hitstop + (crit ? 2 : 0); e.shakeDir = ang;
    if (!A.trap) { sim.streak++; sim.streakT = 110; sim.best = Math.max(sim.best, sim.streak); }
    gore(e, hx, hy, hz, ang, crit ? 10 : 6);
    fx.light(hx, hy, hz + 4, big ? 36 : 26, 0x9fe8dc, big ? 1.3 : 0.9, 5);
    freeze(A.hitstop + (crit ? 2 : 0), A.trauma + (crit ? 0.12 : 0));
    event('hit', e, { crit, heavy: !!A.heavy, trap: !!A.trap });
    if (e.hp <= 0) kill(e, ang, A, felt);
  }

  function gore(e, x, y, z, ang, n) {
    const g = e.def.gore;
    if (g === 'bone') fx.burst(x, y, z, { n, ramp: 'bone', i: [0, 2], speed: [0.6, 2], up: [0.6, 2], life: [16, 30], ang, spread: 1.2 });
    else if (g === 'hex') fx.burst(x, y, z, { n, ramp: 'hex', i: [2, 5], speed: [0.6, 2], up: [0.3, 1.5], life: [12, 22], e: 0.8, g: 0.05, ang, spread: 1.2 });
    else fx.burst(x, y, z, { n, ramp: 'blood', i: [0, 2], speed: [0.8, 2.2], up: [0.6, 1.8], life: [20, 40], ang, spread: 1, stain: true });
  }

  function kill(e, ang, A, felt) {
    // a heavy that finishes an enemy gets the longest freeze; an unseen death freezes only itself
    if (felt) { sim.hitstop = Math.max(sim.hitstop, A.heavy ? 11 : 8); fx.addTrauma(A.heavy ? 0.5 : 0.36); }
    else e.freeze = Math.max(e.freeze ?? 0, 8);
    fx.impact(e.x, e.y, e.def.height * 0.5, { r: 18, dur: 9, ramp: e.def.gore === 'hex' ? 'hex' : 'blood', hi: e.def.gore === 'hex' ? 5 : 2, core: 0xece4cf });
    fx.burst(e.x, e.y, e.def.height * 0.5, { n: 8, ramp: 'arcane', i: [4, 5], speed: [2, 3.8], up: [0.3, 1.4], life: [6, 10], e: 1, ang, spread: 0.8, streak: 3.5, g: 0.08 });
    e.shakeT = 8; e.shakeDir = ang;
    if (e.ring) { e.ring.done = true; e.ring = null; }
    if (e.type === 'skeleton') {
      e.state = 'die'; e.st = 0; e.direct = false; e.downed = true; tokens.delete(e.uid);
      fx.number(e.x, e.y, 20, 'DOWN', 'info');
      event('down', e);
      return;
    }
    e.state = 'dead'; e.st = 0;
    gore(e, e.x, e.y, e.def.height * 0.5, ang, 18);
    fx.burst(e.x, e.y, e.def.height * 0.5, { n: 10, ramp: e.def.gore === 'hex' ? 'hex' : 'ember', i: [3, 6], speed: [0.6, 2], life: [10, 20], e: 1 });
    if (e.def.gore === 'blood') stamp('dungeon.bloodstain', { size: e.def.mass > 2 ? 3 : e.def.mass > 0.8 ? 2 : 1 }, e.x, e.y + 2);
    else if (e.def.gore === 'hex') stamp('dungeon.runecircle', { tone: 'hex' }, e.x, e.y + 6);
    sim.kills++;
    event('kill', e);
    dropHeal(e.x, e.y, e.type === 'brute' ? 1 : e.elite ? 0.6 : 0.24);
  }

  function hurtPlayer(dmg, ang, knock, src) {
    const p = player;
    if (p.state === 'dead') return false;
    if (p.iframes > 0) {
      if (p.state === 'roll' && !p.perfect) {
        p.perfect = true;
        sim.slowmo = 48;
        fx.number(p.x, p.y, 22, 'DODGE', 'info');
        fx.burst(p.x, p.y, 10, { n: 8, ramp: 'arcane', i: [3, 5], speed: [0.4, 1.2], up: [0.2, 0.8], life: [10, 18], e: 1, g: 0.02 });
        event('dodge', p);
      }
      return true;
    }
    p.hp = Math.max(0, p.hp - dmg);
    p.lastHurt = sim.tick;
    Object.assign(p, { iframes: 50, flash: 3, flashColor: [1, 1, 1], state: 'hurt', st: 0, kvx: Math.cos(ang) * knock, kvy: Math.sin(ang) * knock, queued: false });
    fx.number(p.x, p.y, 24, dmg, 'player');
    fx.push(ang, 4);
    sim.streak = 0; sim.streakT = 0;
    fx.burst(p.x, p.y, 12, { n: 10, ramp: 'blood', i: [0, 2], speed: [0.8, 2], up: [0.6, 1.8], life: [20, 36], ang, spread: 1, stain: true });
    fx.burst(p.x, p.y, 12, { n: 6, ramp: 'blood', i: [2, 2], speed: [1.6, 3], up: [0.3, 1], life: [5, 8], e: 0.8, ang, spread: 0.7, streak: 2.5 });
    fx.light(p.x, p.y, 16, 40, 0xff3040, 1.2, 8);
    fx.addTrauma(0.5);
    sim.hitstop = Math.max(sim.hitstop, 6);
    event('hurt', p, { dmg });
    if (p.hp <= 0) {
      p.state = 'dead'; p.st = 0; sim.state = 'dead';
      fx.addTrauma(0.8); sim.hitstop = 14;
      fx.burst(p.x, p.y, 12, { n: 24, ramp: 'blood', i: [0, 2], speed: [0.6, 2.2], up: [0.8, 2.4], life: [24, 44], stain: true });
      event('death', p);
    }
    return true;
  }

  function breakProp(s) {
    const def = getArt(s.art), chest = s.art === 'dungeon.chest';
    s.params = { ...s.params, [BREAKABLE[s.art]]: true };
    s.buf = bakeArt(s.art, s.params, hashInts(floor.seed, s.tx, s.ty));
    const a = def.anchor ?? { x: s.buf.w >> 1, y: s.buf.h - 1 };
    s.x = s.tx * TILE + 8 - a.x; s.y = s.ty * TILE + TILE - 2 - a.y; s.dirty = true;
    const cx = s.tx * TILE + 8, cy = s.ty * TILE + 12;
    if (chest) {
      // a chest stays put and spills its loot: health, and a burst of gold
      fx.burst(cx, cy - 4, 8, { n: 18, ramp: 'ember', i: [4, 6], speed: [0.4, 1.4], up: [1.4, 2.8], life: [22, 36], e: 0.9, g: 0.12 });
      fx.light(cx, cy - 6, 12, 70, 0xffc070, 1.6, 30);
      // a heal, and a choice: one of the boons you don't have yet, the other crumbling when you
      // take it. With both already yours the chest pays out healing instead
      const offer = BOONS.filter((b) => !player.boons?.[b.id]);
      for (let k = 0; k < (offer.length ? 1 : 3); k++) dropHeal(cx, cy, 1);
      placeRelics(s.tx, s.ty, offer);
      const L = def.light?.(s.params);
      if (L) lights.push({ x: cx + L.dx, y: s.ty * TILE + 14 + L.dy, z: L.z ?? 20, radius: L.radius, color: L.color, intensity: L.intensity, flicker: L.flicker ?? 0 });
      event('chest', { x: cx, y: cy });
      return;
    }
    if (s.blocks) { floor.solid[s.ty * floor.w + s.tx] = 0; flowTile = -1; }
    fx.burst(cx, cy, 6, { n: 16, ramp: 'earth', i: [1, 4], speed: [0.8, 2.4], up: [0.8, 2.2], life: [18, 34], g: 0.15 });
    fx.burst(cx, cy, 6, { n: 6, ramp: 'stone', i: [1, 3], speed: [0.4, 1], up: [0.4, 1], life: [14, 24] });
    sim.hitstop = Math.max(sim.hitstop, 2); fx.addTrauma(0.1);
    event('break', { x: cx, y: cy });
    dropHeal(cx, cy, 0.28);
  }

  function dropHeal(x, y, chance) {
    if (!rng.chance(chance)) return;
    const a = rng.range(0, Math.PI * 2);
    pickups.push({ x, y, z: 6, vx: Math.cos(a) * 0.8, vy: Math.sin(a) * 0.5, vz: 2.2, amount: 14, life: 1200, t: 0 });
  }

  // ---- enemies ---------------------------------------------------------------------------
  function updateEnemy(e) {
    if (e.removed) return;
    e.px = e.x; e.py = e.y;
    // a local hitstop: this enemy alone holds still (a blow the player didn't land, or can't see)
    if (e.freeze > 0) { e.freeze--; return; }
    e.st++;
    if (e.flash > 0) e.flash--;
    if (e.cd > 0) e.cd--;
    if (e.blinkCd > 0) e.blinkCd--;
    if (e.chargeCd > 0) e.chargeCd--;
    if (e.hurtT > 0) e.hurtT--;
    if (e.hpGhost === undefined || e.hpGhost < e.hp) e.hpGhost = e.hp;
    else if (e.hurtT < 130) e.hpGhost = Math.max(e.hp, e.hpGhost - e.maxHp / 40);
    if (e.state === 'dead') { e.dissolve = Math.min(1, e.st / 20); if (e.st >= 20) e.removed = true; return; }
    // far away and unaware: asleep
    if (!e.alerted && e.state === 'idle' && Math.hypot(e.x - player.x, e.y - player.y) > 360) return;
    if (player.state === 'dead' && ALIVE(e)) { c.stop(e); if (e.ring) { e.ring.done = true; e.ring = null; } }
    else e.def.think(e, c);
    if (ALIVE(e) && e.poiseLeft < e.def.poise && sim.tick % 6 === 0) e.poiseLeft = Math.min(e.def.poise, e.poiseLeft + 1);

    if (e.direct) { e.vx = e.tvx; e.vy = e.tvy; }
    else {
      const acc = 700 * STEP;
      const ap = (v, t) => (v < t ? Math.min(t, v + acc) : Math.max(t, v - acc));
      e.vx = ap(e.vx, e.tvx); e.vy = ap(e.vy, e.tvy);
    }
    const r = moveBody(e, (e.vx + e.kvx) * STEP, (e.vy + e.kvy) * STEP, e.def.feet, solidAt);
    e.wallHit = (r.hitX || r.hitY) && Math.hypot(e.vx, e.vy) > 60;
    e.kvx *= 0.8; e.kvy *= 0.8;
    const sp = Math.hypot(e.x - e.px, e.y - e.py) / STEP;
    e.moving = sp > 8;
    if (FACE_ANG.has(e.state)) e.facing = facingOf(e.ang);
    else if (e.moving) { e.ang = Math.atan2(e.y - e.py, e.x - e.px); e.facing = facingOf(e.ang); }
    if (e.moving) { e.walked += sp * STEP; e.frame = Math.floor(e.walked / (e.def.stride ?? 7)) % 4; } else { e.frame = 0; e.walked = 0; }
  }

  /** bodies push apart: enemies from each other, and the player from enemies unless rolling */
  function separate() {
    const live = enemies.filter((e) => !e.removed && ALIVE(e));
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = (a.def.radius + b.def.radius) * 0.8;
      if (d >= min || d === 0) continue;
      const push = (min - d) / 2, ux = dx / d, uy = dy / d, wa = b.def.mass / (a.def.mass + b.def.mass);
      moveBody(a, -ux * push * wa * 2, -uy * push * wa * 2, a.def.feet, solidAt);
      moveBody(b, ux * push * (1 - wa) * 2, uy * push * (1 - wa) * 2, b.def.feet, solidAt);
    }
    if (player.state === 'roll' || player.state === 'dead') return;
    for (const e of live) {
      const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy), min = e.def.radius + 3;
      if (d >= min || d === 0) continue;
      const push = min - d, w = e.def.mass / (1 + e.def.mass);
      moveBody(player, (dx / d) * push * w, (dy / d) * push * w, PFEET, solidAt);
      moveBody(e, -(dx / d) * push * (1 - w), -(dy / d) * push * (1 - w), e.def.feet, solidAt);
    }
  }

  // ---- bolts and pickups -------------------------------------------------------------------
  function updateProjectiles() {
    for (const b of projectiles) {
      b.t++; b.life--;
      b.x += b.vx; b.y += b.vy;
      if (b.t % 2 === 0) fx.burst(b.x, b.y, b.z, { n: 1, ramp: b.owner === 'player' ? 'ember' : 'hex', i: [2, 4], speed: [0, 0.2], up: [0, 0.2], life: [8, 14], e: 1, g: 0 });
      const pop = () => { b.life = 0; b.popped = true; fx.burst(b.x, b.y, b.z, { n: 10, ramp: b.owner === 'player' ? 'ember' : 'hex', i: [3, 5], speed: [0.5, 1.6], life: [8, 16], e: 1, g: 0.03 }); fx.light(b.x, b.y, b.z, 40, 0xb04fd0, 1, 6); };
      // anything solid stops a bolt: walls, and pillars, statues and crates (cover against hexers)
      if (solidAt(Math.floor(b.x / TILE), Math.floor((b.y - 2) / TILE))) { pop(); continue; }
      if (b.owner === 'enemy') {
        if (Math.hypot(player.x - b.x, (player.y - b.y) / HIT_Y) < b.r + 5 && player.state !== 'dead') {
          const landed = hurtPlayer(b.dmg, Math.atan2(b.vy, b.vx), 90, null);
          if (landed && player.state !== 'roll') pop();
        }
      } else {
        for (const e of enemies) {
          if (e.removed || !ALIVE(e) || b.hit === e.uid || Math.hypot(e.x - b.x, (e.y - b.y) / HIT_Y) > b.r + e.def.radius) continue;
          hitEnemy(e, { dmg: b.dmg, knock: 140, hitstop: 4, trauma: 0.2 });
          // the piercing parry: the first enemy doesn't stop it
          if (player.boons?.pierce && b.hit === undefined) { b.hit = e.uid; fx.burst(b.x, b.y, b.z, { n: 6, ramp: 'arcane', i: [4, 5], speed: [0.6, 1.4], life: [6, 10], e: 1 }); break; }
          pop(); break;
        }
      }
      if (b.life <= 0 && !b.popped) pop();
    }
    projectiles = projectiles.filter((b) => b.life > 0);
  }

  /** a chest's offer: one relic per boon on open floor beside the chest, at least two tiles apart */
  function placeRelics(tx, ty, offer) {
    const cells = [];
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = tx + dx, y = ty + dy, d = Math.hypot(dx, dy);
      if (d < 1.5 || d > 3.2 || solidAt(x, y) || props.some((p) => p.tx === x && p.ty === y && (p.blocks || p.trap))) continue;
      if (floor.region && floor.region[y * floor.w + x] !== floor.region[ty * floor.w + tx]) continue;   // in the chest's own room
      cells.push([x, y, d]);
    }
    cells.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
    const group = tx * 1000 + ty, took = [];
    for (const b of offer) {
      const c = cells.find(([x, y]) => took.every(([u, v]) => Math.hypot(x - u, y - v) >= 2));
      if (!c) break;
      took.push(c);
      relics.push({ x: c[0] * TILE + 8, y: c[1] * TILE + 12, kind: b.id, boon: b, group, t: 0 });
      fx.burst(c[0] * TILE + 8, c[1] * TILE + 12, 6, { n: 10, ramp: b.ramp, i: [b.hi - 2, b.hi], speed: [0.3, 1], up: [0.6, 1.6], life: [14, 26], e: 1, g: 0.02 });
    }
  }

  /** relics wait to be taken: stand by one and press interact; the rest of its chest's offer crumbles */
  function updateRelics(input) {
    sim.nearRelic = null;
    let best = 16;
    for (const r of relics) { r.t++; const d = Math.hypot(player.x - r.x, player.y - r.y); if (d < best) { best = d; sim.nearRelic = r; } }
    const r = sim.nearRelic;
    if (!r || player.state === 'dead' || !input.pressed('interact')) return;
    player.boons[r.kind] = true;
    for (const o of relics) if (o.group === r.group && o !== r) fx.burst(o.x, o.y, 4, { n: 14, ramp: 'stone', i: [1, 3], speed: [0.3, 1.2], up: [0.4, 1.4], life: [16, 30], g: 0.1 });
    relics = relics.filter((o) => o.group !== r.group);
    sim.nearRelic = null;
    fx.burst(player.x, player.y, 10, { n: 22, ramp: r.boon.ramp, i: [r.boon.hi - 2, r.boon.hi], speed: [0.4, 1.4], up: [0.8, 2.2], life: [18, 32], e: 1, g: -0.01 });
    fx.light(player.x, player.y, 16, 90, r.boon.light, 1.8, 30);
    sim.banner = { text: r.boon.name, t: 0, tone: 'arcane' };
    event('boon', player, { kind: r.kind });
  }

  function updatePickups() {
    for (const h of pickups) {
      h.t++; h.life--;
      h.vz -= 0.15; h.z = Math.max(0, h.z + h.vz); if (h.z === 0) { h.vz = Math.abs(h.vz) > 0.6 ? -h.vz * 0.45 : 0; h.vx *= 0.8; h.vy *= 0.8; }
      const d = Math.hypot(player.x - h.x, player.y - h.y);
      if (d < 52 && h.t > 20 && player.state !== 'dead') { const k = Math.min(3.2, 60 / Math.max(8, d)); h.vx = ((player.x - h.x) / d) * k; h.vy = ((player.y - h.y) / d) * k; }
      moveBody(h, h.vx, h.vy, { hw: 1, up: 1, down: 0 }, solidAt);
      if (d < 7 && h.t > 20 && player.state !== 'dead') {
        const got = Math.min(h.amount, player.maxHp - player.hp);
        player.hp += got; h.life = 0;
        fx.number(player.x, player.y, 24, `+${h.amount}`, 'heal');
        fx.burst(player.x, player.y, 10, { n: 10, ramp: 'blood', i: [1, 2], speed: [0.3, 1], up: [0.6, 1.6], life: [12, 20], e: 1, g: 0.03 });
        event('pickup', player, { got });
      }
    }
    pickups = pickups.filter((h) => h.life > 0);
  }

  // ---- room mechanics -------------------------------------------------------------------
  const present = PRESENT;

  /** spike traps: down, a warning, then up for a moment, in waves; they hurt anything standing on them */
  function updateTraps() {
    for (const s of traps) {
      const k = (sim.tick + s.trap.phase) % TRAP.period, cycle = Math.floor((sim.tick + s.trap.phase) / TRAP.period);
      const state = k >= TRAP.up ? 'up' : k >= TRAP.warn ? 'warn' : 'down';
      if (state !== s.params.state) {
        s.params = { ...s.params, state };
        s.buf = bakeArt(s.art, s.params, hashInts(floor.seed, s.tx, s.ty)); s.dirty = true;
        if (state === 'up' && Math.hypot(s.tx * TILE + 8 - player.x, s.ty * TILE + 8 - player.y) < 140) event('spikes', { x: s.tx * TILE + 8, y: s.ty * TILE + 8 });
      }
      if (state !== 'up') continue;
      const id = cycle * 10000 + s.tx * 100 + s.ty;
      const onTile = (a) => Math.floor(a.x / TILE) === s.tx && Math.floor((a.y - 2) / TILE) === s.ty;
      if (onTile(player) && player.trapHit !== id && player.state !== 'dead') {
        player.trapHit = id;
        hurtPlayer(10, rng.range(0, Math.PI * 2), 60, null);
      }
      for (const e of enemies) {
        if (e.removed || !ALIVE(e) || !onTile(e) || e.trapHit === id) continue;
        e.trapHit = id;
        // traps don't care whose side you're on: lure enemies across them
        hitEnemy(e, { dmg: 12, knock: 40, hitstop: 1, trauma: 0.05, trap: true });
      }
    }
  }

  /** rooms that seal behind you: the gates close while the room's enemies live, and open when the last falls (bones included) */
  function updateLocks() {
    if (!floor.rooms || !floor.region) return;
    if (sim.locked) {
      const L = sim.locked;
      if (!enemies.some((e) => e.lockedIn && present(e))) {
        for (const [x, y] of L.gates) floor.solid[y * floor.w + x] = L.was.get(y * floor.w + x) ?? 0;
        flowTile = -1; sim.locked = null;
        const r = floor.rooms[L.room];
        r.cleared = true;
        fx.burst(r.cx * TILE + 8, r.cy * TILE + 8, 8, { n: 24, ramp: 'arcane', i: [3, 5], speed: [0.6, 1.8], up: [0.6, 2], life: [18, 34], e: 1, g: 0.03 });
        sim.banner = { text: 'THE WAY OPENS', t: 0, tone: 'arcane' };
        event('unlock', { x: r.cx * TILE, y: r.cy * TILE });
      }
      return;
    }
    const tx = Math.floor(player.x / TILE), ty = Math.floor((player.y - 2) / TILE);
    const ri = floor.region[ty * floor.w + tx];
    if (ri < 0) return;
    const r = floor.rooms[ri];
    if (!r.lock || r.cleared || tx <= r.x || ty <= r.y || tx >= r.x + r.w - 1 || ty >= r.y + r.h - 1) return;
    const mine = enemies.filter((e) => e.room === ri && present(e));
    if (!mine.length) { r.cleared = true; return; }
    // seal only when every enemy of this room is inside it (an arena with nobody locked out)
    const inside = (e) => floor.region[Math.floor((e.y - 2) / TILE) * floor.w + Math.floor(e.x / TILE)] === ri;
    if (!mine.every(inside)) return;
    const was = new Map();
    for (const [x, y] of r.gates) { was.set(y * floor.w + x, floor.solid[y * floor.w + x]); floor.solid[y * floor.w + x] = 1; }
    for (const e of mine) { e.lockedIn = true; e.alerted = true; }
    sim.locked = { room: ri, gates: r.gates, was };
    flowTile = -1;
    fx.addTrauma(0.2);
    sim.banner = { text: r.beat === 'climax' ? 'THE GUARDIANS WAKE' : 'SEALED IN', t: 0, tone: 'hex' };
    event('lock', player);
  }

  /** a lit altar heals once when you pray at it (interact) */
  function updateAltars(input) {
    sim.nearAltar = null;
    if (sim.nearRelic) return;
    for (const s of altars) {
      if (!s.params.lit) continue;
      const cx = s.x + s.buf.w / 2, cy = s.sortY;
      if (Math.hypot(player.x - cx, (player.y - cy) / 0.8) > 30) continue;
      sim.nearAltar = s;
      if (!input.pressed('interact') || player.state === 'dead') continue;
      const got = Math.min(35, player.maxHp - player.hp);
      player.hp += got;
      s.params = { ...s.params, lit: false };
      s.buf = bakeArt(s.art, s.params, hashInts(floor.seed, s.tx, s.ty)); s.dirty = true;
      const i = lights.findIndex((l) => l.tag === `${s.art}@${s.tx},${s.ty}`);
      if (i >= 0) lights.splice(i, 1);
      fx.burst(cx, cy - 10, 10, { n: 26, ramp: 'hex', i: [3, 5], speed: [0.3, 1.2], up: [0.8, 2.2], life: [24, 40], e: 1, g: -0.02 });
      fx.burst(player.x, player.y, 10, { n: 14, ramp: 'blood', i: [1, 2], speed: [0.3, 1], up: [0.6, 1.6], life: [14, 24], e: 1, g: 0.03 });
      fx.light(cx, cy - 10, 20, 90, 0xe08cf2, 2, 30);
      fx.number(player.x, player.y, 24, `+${got}`, 'heal');
      sim.banner = { text: 'BLESSED', t: 0, tone: 'hex' };
      event('altar', player, { got });
    }
  }

  function updateStairs() {
    if (sim.sealMsg > 0) sim.sealMsg--;
    if (sim.sealed && !enemies.some((e) => e.guard && present(e))) {
      sim.sealed = false;
      setStairs(false);
      const { tx, ty } = floor.stairs, x = tx * TILE + 16, y = ty * TILE + 16;
      fx.burst(x, y, 2, { n: 30, ramp: 'arcane', i: [2, 5], speed: [0.4, 1.4], up: [1, 2.6], life: [24, 44], e: 1, g: 0.03 });
      fx.light(x, y, 20, 120, 0x5fd0c0, 2, 40);
      if (seen(x, y)) fx.addTrauma(0.2);
      sim.sealMsg = 150;
      event('unseal', { x, y });
    }
  }

  return sim;
}
