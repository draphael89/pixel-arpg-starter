// Difficulty probe: bots fight each depth's stairs-room guardians in the real sim, so
// balance changes are judged by numbers rather than by feel alone. No browser.
//
//   node tools/probe.mjs [--seeds 6] [--depths 0,1,2,3,4] [--bots idle,masher,skilled] [--ticks 3600]
//   node tools/probe.mjs --run [--seeds 6] [--bots masher,skilled]
//
// --run plays whole runs instead: the bot hunts every enemy on the floor (pathing round walls),
// then takes the stairs, with health carried from floor to floor, until it dies or clears
// depth 6. It prints how deep each bot gets and its health on arriving at each floor. This is
// the difficulty curve a player actually meets.
//
// For each depth and seed: the floor's stairs room with its guardians (all alerted), the
// player 5 tiles away at full health. Bots:
//   idle     stands still: how fast do the enemies kill someone who does nothing?
//   masher   walks at the nearest enemy and mashes attack
//   skilled  the masher, plus it rolls away from every telegraphed attack and incoming bolt,
//            smashes bone piles and backs out of crowds at low health
//   expert   reads the tells' timing: rolls through an attack as it is about to land, strikes in
//            punish windows (recoveries, stuns), takes casters first, saves charged heavies for
//            shields and brutes, backs out of crowds at low health, and prays at an altar when hurt
//            if it happens to pass one (it doesn't seek them out or dodge spike traps). If it
//            doesn't beat the skilled bot, skill has no headroom.
// Prints, per bot and depth: wins (all guardians down), deaths, and the median health left and
// seconds taken. A good spread: idle dies quickly everywhere, the masher wins early floors and
// loses later ones, the skilled bot wins most fights but bleeds health doing it.

import '../src/art/index.js';
import { buildFloor, bakeFloor } from '../src/world/bake.js';
import { createSim } from '../src/game/sim.js';
import { createPlayer } from '../src/game/player.js';
import { createInput } from '../src/engine/input.js';
import { ALIVE, tellProgress } from '../src/game/enemies.js';
import { hashInts } from '../src/engine/rng.js';
import { TILE } from '../src/art/pieces/dungeon/tiles.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SEEDS = Number(arg('--seeds', '6')), TICKS = Number(arg('--ticks', '3600'));
const DEPTHS = arg('--depths', '0,1,2,3,4').split(',').map(Number);
const BOTS = arg('--bots', 'idle,masher,skilled').split(',');
const ci = (xs) => { const n = xs.length, m = xs.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, n - 1)); return { m, lo: m - 1.96 * sd / Math.sqrt(n), hi: m + 1.96 * sd / Math.sqrt(n) }; };

const THREAT = { windup: 40, crouch: 34, slam: 52, charge: 70, attack: 30, dart: 26 };

function steer(input, ang) {
  for (const k of ['up', 'down', 'left', 'right']) input.script.release(k);
  if (ang === null) return;
  const x = Math.cos(ang), y = Math.sin(ang);
  if (x > 0.38) input.script.hold('right', 1); else if (x < -0.38) input.script.hold('left', 1);
  if (y > 0.38) input.script.hold('down', 1); else if (y < -0.38) input.script.hold('up', 1);
}

function fight(seed, depth, bot) {
  const baked = bakeFloor(buildFloor(seed, depth));
  const player = createPlayer(), sim = createSim({ seed, player }), input = createInput(null);
  sim.load(baked, depth);
  const f = baked.floor, room = f.rooms.find((r) => f.stairs.tx >= r.x && f.stairs.tx < r.x + r.w && f.stairs.ty >= r.y && f.stairs.ty < r.y + r.h);
  // stand on open floor about 5 tiles from the stairs
  let spot = null;
  for (let rr = 5; rr >= 2 && !spot; rr--) for (const [dx, dy] of [[rr, 0], [-rr, 0], [0, rr], [0, -rr], [rr, rr], [-rr, rr]]) {
    const tx = f.stairs.tx + dx, ty = f.stairs.ty + dy;
    if (tx > room.x && tx < room.x + room.w - 1 && ty > room.y && ty < room.y + room.h - 1 && !f.solid[ty * f.w + tx]) { spot = [tx, ty]; break; }
  }
  if (!spot) return null;
  player.place(spot[0] * TILE + 8, spot[1] * TILE + 14);
  const guards = sim.enemies.filter((e) => e.guard);
  for (const e of sim.enemies) if (e.guard) e.alerted = true;
  for (const e of sim.enemies) if (!e.guard) e.removed = true;   // just the arena fight
  let t = 0;
  for (; t < TICKS; t++) {
    if (sim.state === 'dead') break;
    if (!guards.some((e) => !e.removed && ALIVE(e)) && !guards.some((e) => !e.removed && e.state === 'pile')) break;
    if (bot !== 'idle') think(bot, sim, player, input, t, f);
    input.update(); sim.update(input);
  }
  const won = sim.state !== 'dead' && !guards.some((e) => !e.removed && (ALIVE(e) || e.state === 'pile'));
  return { won, dead: sim.state === 'dead', hp: player.hp, secs: t / 60, guards: guards.length, kinds: [...new Set(guards.map((g) => g.type + (g.elite ? '*' : '')))].join(' ') };
}

function think(bot, sim, p, input, t, f) {
  const live = sim.enemies.filter((e) => !e.removed && (ALIVE(e) || e.state === 'pile'));
  if (!live.length) { steer(input, null); return; }
  if (bot === 'expert') return expert(sim, p, input, t, live, f);
  const d = (e) => Math.hypot(e.x - p.x, e.y - p.y);
  live.sort((a, b) => d(a) - d(b));
  const near = live[0], ang = Math.atan2(near.y - p.y, near.x - p.x);
  if (bot === 'skilled' && p.state === 'move' && p.rollCd <= 0) {
    // roll away from any committed telegraph in range, or a bolt on its way in
    const threat = live.find((e) => THREAT[e.state] !== undefined && d(e) < THREAT[e.state]);
    const bolt = sim.projectiles.find((b) => b.owner === 'enemy' && Math.hypot(b.x - p.x, b.y - p.y) < 34 && (b.vx * (p.x - b.x) + b.vy * (p.y - b.y)) > 0);
    if (threat || bolt) {
      const src = threat ?? bolt, away = Math.atan2(p.y - src.y, p.x - src.x) + (t % 2 ? 0.9 : -0.9);
      steer(input, away); input.script.tap('dodge', 1); return;
    }
    // at low health, back out of a crowd (never from a bone pile: left alone it rises again). One
    // enemy alone it keeps fighting: backing off from a lone enemy that only attacks from closer in
    // froze both in place, in a room that stays locked until one of them dies
    if (p.hp < 30 && d(near) < 40 && near.state !== 'pile' && crowded(f, p, live)) { steer(input, ang + Math.PI); return; }
  }
  const reach = near.state === 'pile' ? 14 : 20;
  if (d(near) > reach) steer(input, toward(f, p, near.x, near.y));
  else { steer(input, null); if (t % 4 === 0) input.script.tap('attack', 1); }
}

/** next step toward (gx, gy) round the walls: a BFS over tiles from the goal */
function pathAngle(f, p, gx, gy) {
  const { w, h } = f, gt = Math.floor((gy - 2) / TILE) * w + Math.floor(gx / TILE);
  const dist = new Int16Array(w * h).fill(-1), q = [gt];
  dist[gt] = 0;
  for (let k = 0; k < q.length; k++) {
    const i = q[k], x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const j = (y + dy) * w + x + dx;
      if (x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= h || dist[j] >= 0 || f.solid[j]) continue;
      dist[j] = dist[i] + 1; q.push(j);
    }
  }
  const px = Math.floor(p.x / TILE), py = Math.floor((p.y - 2) / TILE);
  let best = null, bd = dist[py * w + px] < 0 ? 1e9 : dist[py * w + px];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const v = dist[(py + dy) * w + px + dx];
    if (v >= 0 && v < bd) { bd = v; best = [(px + dx) * TILE + 8, (py + dy) * TILE + 12]; }
  }
  return best ? Math.atan2(best[1] - p.y, best[0] - p.x) : Math.atan2(gy - p.y, gx - p.x);
}

/** true when no wall lies on the straight line from the player's feet to (x, y) */
function clearLine(f, p, x, y) {
  const n = Math.ceil(Math.hypot(x - p.x, y - p.y) / 4);
  for (let k = 1; k < n; k++) {
    const sx = p.x + ((x - p.x) * k) / n, sy = p.y - 2 + ((y - p.y) * k) / n;
    if (f.solid[Math.floor(sy / TILE) * f.w + Math.floor(sx / TILE)]) return false;
  }
  return true;
}

/** the way to walk toward (x, y): straight while the line is clear, otherwise round the walls.
 * Every approach goes through here, so no two steering rules can pull against each other (a
 * straight line into a wall alternating with a path round it held a bot still for minutes) */
const toward = (f, p, x, y) => (clearLine(f, p, x, y) ? Math.atan2(y - p.y, x - p.x) : pathAngle(f, p, x, y));

/** two or more enemies close enough to swarm the player: within 60 px with nothing solid between
 * (a sealed gate counts, so rats circling outside a locked room don't make a crowd inside it) */
const crowded = (f, p, live) => live.filter((e) => e.state !== 'pile' && Math.hypot(e.x - p.x, e.y - p.y) < 60 && clearLine(f, p, e.x, e.y)).length >= 2;

function runGame(seed, bot) {
  const player = createPlayer(), sim = createSim({ seed, player }), input = createInput(null);
  const arrivals = [];
  let timeouts = 0;
  for (let depth = 0; depth < 6; depth++) {
    const baked = bakeFloor(buildFloor(hashInts(seed, depth), depth));
    sim.load(baked, depth);
    arrivals.push(Math.round(player.hp));
    const f = baked.floor;
    let t = 0;
    for (; t < 60 * 300; t++) {
      if (sim.state === 'dead') return { depth, arrivals, kills: sim.kills, timeouts };
      const live = sim.enemies.filter((e) => !e.removed && (ALIVE(e) || e.state === 'pile'));
      if (!live.length) {
        if (sim.onStairs()) break;
        steer(input, pathAngle(f, player, f.stairs.tx * TILE + 16, f.stairs.ty * TILE + 16));
      } else {
        live.sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y));
        const e = live[0], d = Math.hypot(e.x - player.x, e.y - player.y);
        if (d > 60) e.alerted = true;   // draw it out, so a run doesn't wait on enemies idling far away
        think(bot, sim, player, input, t, f);
      }
      input.update(); sim.update(input);
    }
    // a floor that hits the time cap is not cleared: the run ends there and the timeout is counted
    // (a stuck bot, or a room that never unlocks, shows up here instead of inflating the depth)
    if (t >= 60 * 300) { timeouts++; return { depth, arrivals, kills: sim.kills, timeouts, stuck: true }; }
  }
  return { depth: 6, arrivals, kills: sim.kills, timeouts };
}

// the states an enemy can't defend in; the rat's recovery after a dart is called 'retreat'
const PUNISH = new Set(['recover', 'stunned', 'hurt', 'retreat']);
function expert(sim, p, input, t, live, f) {
  const d = (e) => Math.hypot(e.x - p.x, e.y - p.y);
  input.script.release('heavy');
  // pray when hurt
  if (sim.nearAltar && p.hp < 70) { steer(input, null); input.script.tap('interact', 1); return; }
  // roll through an attack that is about to land: a tell past 70% within reach, or a bolt inbound
  if (p.state === 'move' && p.rollCd <= 0) {
    const threat = live.find((e) => { const tp = tellProgress(e); return (tp > 0.7 && d(e) < (THREAT[e.state] ?? 40) + 6) || ((e.state === 'attack' || e.state === 'dart' || e.state === 'charge') && d(e) < 34); });
    const bolt = sim.projectiles.find((b) => b.owner === 'enemy' && Math.hypot(b.x - p.x, b.y - p.y) < 30 && (b.vx * (p.x - b.x) + b.vy * (p.y - b.y)) > 0);
    if (threat || bolt) {
      const src = threat ?? bolt;
      // through and past the attacker (behind it is its blind side), or sideways from a bolt
      const ang = threat ? Math.atan2(src.y - p.y, src.x - p.x) + (t % 2 ? 0.35 : -0.35) : Math.atan2(p.y - src.y, p.x - src.x) + Math.PI / 2;
      steer(input, ang); input.script.tap('dodge', 1); return;
    }
  }
  // target choice: anything in a punish window, then casters, then piles, then the nearest
  const score = (e) => d(e) - (PUNISH.has(e.state) ? 60 : 0) - (e.type === 'hexer' ? 45 : 0) - (e.state === 'pile' ? 30 : 0);
  const tgt = [...live].sort((a, b) => score(a) - score(b))[0], ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
  // a charged heavy for shields and brutes, when nothing else is winding up nearby
  const calm = !live.some((e) => tellProgress(e) >= 0 && d(e) < 70);
  if ((p.state === 'charge') ) { steer(input, ang); if (p.chargeLv >= 1 && d(tgt) < 28) { /* release */ } else input.script.hold('heavy', 1); return; }
  if (p.state === 'move' && calm && d(tgt) < 34 && ((tgt.elite && tgt.def.shield && !tgt.shieldBroken) || tgt.type === 'brute') && t % 3 === 0) { input.script.hold('heavy', 1); return; }
  // at low health, back out of a crowd, as the skilled bot does; one enemy alone it keeps fighting by its reads
  if (p.hp < 30 && crowded(f, p, live) && d(tgt) < 40 && !PUNISH.has(tgt.state) && tgt.state !== 'pile') { steer(input, ang + Math.PI); return; }
  const reach = tgt.state === 'pile' ? 14 : 20;
  if (d(tgt) > reach) steer(input, toward(f, p, tgt.x, tgt.y));
  else { steer(input, null); if (t % 4 === 0) input.script.tap('attack', 1); }
}

const median = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
if (process.argv.includes('--run')) {
  const verbose = process.argv.includes('--verbose');
  for (const bot of BOTS.filter((b) => b !== 'idle')) {
    const floors = [], kills = [], stuck = [];
    for (let s = 0; s < SEEDS; s++) {
      const r = runGame(hashInts(0x50a7, s), bot);
      floors.push(Math.min(6, r.depth + 1)); kills.push(r.kills);
      if (r.stuck) stuck.push(`run ${s} floor ${r.depth + 1}`);
      if (verbose) console.log(`  ${bot} run ${s}: ${r.depth >= 6 ? 'cleared all 6 floors' : `died on floor ${r.depth + 1}`}, ${r.kills} kills; hp arriving: ${r.arrivals.join(' > ')}`);
    }
    const c = ci(floors), clear1 = floors.filter((x) => x >= 2).length / floors.length;
    console.log(`${bot.padEnd(8)} deepest floor reached: mean ${c.m.toFixed(2)} (95% CI ${c.lo.toFixed(2)}-${c.hi.toFixed(2)}), floor 1 cleared ${(clear1 * 100).toFixed(0)}%, median kills ${median(kills)}, timeouts ${stuck.length}${stuck.length ? ` (${stuck.slice(0, 4).join(', ')})` : ''}, over ${floors.length} runs`);
  }
  process.exit(0);
}

for (const bot of BOTS) {
  console.log(`\n${bot}`);
  for (const depth of DEPTHS) {
    const rs = [];
    for (let s = 0; s < SEEDS; s++) { const r = fight(hashInts(0xbadd, s), depth, bot); if (r) rs.push(r); }
    const wins = rs.filter((r) => r.won).length, deaths = rs.filter((r) => r.dead).length;
    console.log(`  depth ${depth + 1}: ${wins}/${rs.length} won, ${deaths} died; median hp left ${median(rs.filter((r) => !r.dead).map((r) => r.hp))}, median ${median(rs.map((r) => r.secs)).toFixed(1)} s; guardians ${median(rs.map((r) => r.guards))} (${[...new Set(rs.map((r) => r.kinds))].slice(0, 3).join(' | ')})`);
  }
}
