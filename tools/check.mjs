// Fast checks that need no browser. Exit code 1 on any failure.
//   node tools/check.mjs [--floors 300]
//
//   art          every piece bakes for its defaults and every variant, same bytes twice
//   palette      every palette colour survives the snap at all 16 dither positions
//   palette-leak lit stone, earth, moss and void never snap to the hostile-magic violet (hex)
//   determinism  the same floor seed gives byte-identical layers, sprites and lights
//   floors       N seeds all build valid floors (connected, stairs reachable)
//   spawns       floors at depths 0-4 have enemies and a sealed, guarded stairs room; every
//                enemy type the world names has a behaviour in the game
//   combat       a scripted fight gives the same state twice (and a different seed differs);
//                an idle player beside a skeleton gets hit; a fighting bot kills one; no enemy
//                ends a fight inside a wall
//   enemy-art    every pose each enemy's behaviour asks for bakes, in all 8 facings
//   mechanics    a champion room seals when the hero walks in and opens when its enemies (bones
//                included) are gone; spikes hurt an enemy standing on them; an altar heals once;
//                a charged heavy breaks an elite's shield that a light hit can't
//   walk         a random walk never puts the player's feet inside a solid tile
//   walk-frames  every facing of every actor has a distinct pose per walk frame
//   walk-motion  the lower body really moves between stride extremes; a frozen walk with one
//                changed pixel per frame (the negative control) must fail this same test
//   crops        find-crops boxes every item on a noisy fixture sheet without its shadow, pale grey
//                items included; the old shadow rule (--shadows all) is the control and must fail
//   skills       the copies bundled in skills/ match the starter (tools/sync-skills.mjs)

import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { artIds, getArt, bakeArt } from '../src/art/index.js';
import { PALETTE, snap, buildLut, lutStats } from '../src/engine/palette.js';
import { createRng, hashInts } from '../src/engine/rng.js';
import { generateFloor, validateFloor, ENCOUNTERS } from '../src/world/floorgen.js';
import { RAMPS, shoulder } from '../src/engine/palette.js';
import { createSim } from '../src/game/sim.js';
import { ENEMY_TYPES } from '../src/game/enemies.js';
import { createInput } from '../src/engine/input.js';
import { buildFloor, bakeFloor } from '../src/world/bake.js';
import { createPlayer } from '../src/game/player.js';
import { TILE } from '../src/art/pieces/dungeon/tiles.js';
import { STEP } from '../src/engine/loop.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FLOORS = Number(arg('--floors', '300'));
let failed = 0;
const result = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(12)} ${detail}`); };

function fnv(...arrays) {
  let h = 0x811c9dc5;
  for (const a of arrays) for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// art
{
  const problems = [], refs = { ok: 0, missing: 0, none: 0 };
  for (const id of artIds()) {
    const def = getArt(id);
    for (const v of [{}, ...(def.variants ?? [])]) {
      try {
        const a = bakeArt(id, v, 3), b = bakeArt(id, v, 3);
        if (!(a.w > 0 && a.h > 0)) problems.push(`${id} ${JSON.stringify(v)}: empty buffer`);
        if (fnv(a.color, a.data) !== fnv(b.color, b.data)) problems.push(`${id} ${JSON.stringify(v)}: not deterministic`);
        let covered = 0; for (let i = 3; i < a.color.length; i += 4) if (a.color[i]) covered++;
        if (!covered) problems.push(`${id} ${JSON.stringify(v)}: paints nothing`);
      } catch (e) { problems.push(`${id} ${JSON.stringify(v)}: ${e.message}`); }
    }
    if (!def.ref) refs.none++; else if (existsSync(join(ROOT, def.ref))) refs.ok++; else refs.missing++;
  }
  result('art', !problems.length, problems.length ? problems.join('; ') : `${artIds().length} pieces bake; references: ${refs.ok} found, ${refs.missing} missing, ${refs.none} undeclared`);
}

// palette
{
  let bad = [];
  for (const c of PALETTE) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    if (snap((c >> 16) & 255, (c >> 8) & 255, c & 255, x, y) !== c) { bad.push(c.toString(16).padStart(6, '0')); y = x = 4; }
  }
  const st = lutStats(buildLut());
  // a table that barely dithers would posterise every gradient; one that never dithers is a bug
  const ok = !bad.length && st.ditherPct > 10;
  result('palette', ok, bad.length ? `colours that do not survive the snap: ${bad.join(', ')}` : `${PALETTE.length} colours stable; ${st.ditherPct}% of table cells dither (${st.crossRampPct}% of those across ramps)`);
}

// palette leak: the hex ramp is reserved for enemy magic; lit dungeon materials must never land on it
{
  const hex = new Set(RAMPS.hex), lut = buildLut();
  const lights = [[0.3, 0.3, 0.42]];
  for (let k = 0.1; k <= 3.2; k += 0.1) for (const L of [[1, 0.643, 0.29], [1, 0.753, 0.44], [0.37, 0.82, 0.75]]) lights.push([0.3 + L[0] * k, 0.3 + L[1] * k, 0.42 + L[2] * k]);
  let leaks = 0, total = 0;
  for (const base of ['stone', 'earth', 'moss', 'void']) for (const c of RAMPS[base]) for (const L of lights) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    total++;
    if (hex.has(snap(((c >> 16) & 255) * shoulder(L[0]), ((c >> 8) & 255) * shoulder(L[1]), (c & 255) * shoulder(L[2]), x, y, 1, lut))) leaks++;
  }
  result('palette-leak', leaks === 0, `${total} lit stone/earth/moss/void samples, ${leaks} snapped to the hex ramp`);
}

// determinism
{
  const sig = (seed) => {
    const b = bakeFloor(buildFloor(seed));
    return fnv(b.layer.color, b.layer.data, ...b.sprites.map((s) => s.buf.color), ...b.sprites.map((s) => s.buf.data))
      + ':' + JSON.stringify(b.lights) + ':' + b.sprites.map((s) => `${s.art}@${s.x},${s.y}`).join('|');
  };
  const a = sig(11), b = sig(11), c = sig(12);
  result('determinism', a === b && a !== c, a === b ? (a !== c ? 'seed 11 twice: identical; seed 12: different' : 'different seeds gave the same floor') : 'the same seed gave different floors');
}

// floors
{
  const t0 = performance.now();
  let retried = 0, bad = [];
  const rooms = [];
  for (let s = 0; s < FLOORS; s++) {
    const seed = hashInts(0xc0ffee, s);
    if (validateFloor(generateFloor(seed)).length) retried++;
    try { const f = buildFloor(seed); rooms.push(f.rooms.length); const p = validateFloor(f); if (p.length) bad.push(`${seed}: ${p.join('; ')}`); }
    catch (e) { bad.push(`${seed}: ${e.message}`); }
  }
  const ms = performance.now() - t0;
  result('floors', !bad.length, bad.length ? bad.slice(0, 5).join(' | ') : `${FLOORS} seeds valid (${retried} needed a re-roll), rooms ${Math.min(...rooms)}-${Math.max(...rooms)}, ${(ms / FLOORS).toFixed(1)} ms per floor`);
}

// spawns: enemies on every floor, guardians in the stairs room, names the game knows
{
  const unknown = ENCOUNTERS.filter((e) => !ENEMY_TYPES[e.type]).map((e) => e.type), bad = [];
  let total = 0, guards = 0, floors = 0;
  for (let s = 0; s < 60; s++) for (let depth = 0; depth < 5; depth++) {
    const f = buildFloor(hashInts(0x5eed, s), depth);
    floors++; total += f.spawns.length;
    const g = f.spawns.filter((x) => x.guard).length; guards += g;
    if (!g || !f.sealed) bad.push(`seed ${s} depth ${depth}: no guardians`);
    if (f.spawns.some((x) => x.type === 'brute') && depth < 2) bad.push(`seed ${s}: a brute at depth ${depth}`);
  }
  result('spawns', !unknown.length && !bad.length, unknown.length ? `the world names enemies the game lacks: ${unknown.join(', ')}` : bad.length ? bad.slice(0, 4).join(' | ') : `${floors} floors: ${(total / floors).toFixed(1)} enemies and ${(guards / floors).toFixed(1)} guardians per floor, stairs sealed on every one`);
}

// combat: a scripted fight against the real sim
{
  const fight = (seed, script) => {
    const b = bakeFloor(buildFloor(seed, 1)), p = createPlayer(), sim = createSim({ seed, player: p }), input = createInput(null);
    sim.load(b, 1);
    const e = sim.debugSpawn('skeleton', p.x + 28, p.y, false);
    let firstHurt = -1, downAt = -1;
    for (let t = 0; t < 900; t++) {
      script(t, input, p, sim);
      input.update(); sim.update(input);
      for (const ev of sim.events) { if (ev.type === 'hurt' && firstHurt < 0) firstHurt = t; if (ev.type === 'down' && downAt < 0) downAt = t; }
    }
    const inWall = sim.enemies.filter((x) => !x.removed && (b.floor.solid[Math.floor((x.y - 1) / TILE) * b.floor.w + Math.floor(x.x / TILE)])).length;
    return { hash: sim.hash(), firstHurt, downAt, inWall, hp: p.hp, uid: e.uid };
  };
  const idle = () => {};
  const mash = (t, input) => { if (t % 7 === 0) input.script.tap('attack', 1); if (t % 61 === 30) input.script.tap('dodge', 1); };
  const a = fight(21, mash), b = fight(21, mash), c = fight(22, mash), still = fight(21, idle);
  const problems = [];
  if (a.hash !== b.hash) problems.push('the same seed and script gave different states');
  if (a.hash === c.hash) problems.push('different seeds gave the same state');
  if (still.firstHurt < 0) problems.push('an idle player beside a skeleton was never hit');
  if (a.downAt < 0) problems.push('a bot mashing attack never put the skeleton down');
  if (a.inWall || still.inWall) problems.push('an enemy ended inside a wall');
  result('combat', !problems.length, problems.length ? problems.join('; ') : `deterministic; idle player first hit at tick ${still.firstHurt}; the fighting bot downed the skeleton at tick ${a.downAt} (hp ${a.hp} left)`);
}

// mechanics: the room systems and the heavy attack, each driven through the real sim
{
  const problems = [];
  const setup = (seed, depth) => { const b = bakeFloor(buildFloor(seed, depth)), p = createPlayer(), sim = createSim({ seed, player: p }), input = createInput(null); sim.load(b, depth); return { b, p, sim, input }; };
  const run = (ctx, n, each) => { for (let t = 0; t < n; t++) { each?.(t); ctx.input.update(); ctx.sim.update(ctx.input); } };
  // a locked room: find a floor with a champion room, stand in it, kill everything inside
  {
    let ok = false;
    for (let seed = 1; seed < 40 && !ok; seed++) {
      const c = setup(seed, 2), f = c.b.floor, ri = f.rooms.findIndex((r) => r.beat === 'champion');
      if (ri < 0 || !c.sim.enemies.some((e) => e.room === ri)) continue;
      const r = f.rooms[ri];
      c.p.place(r.cx * TILE + 8, r.cy * TILE + 14); c.p.iframes = 1e9;
      run(c, 2);
      const sealed = !!c.sim.locked && r.gates.every(([x, y]) => f.solid[y * f.w + x] === 1);
      for (const e of c.sim.enemies) if (e.room === ri) { e.removed = true; }
      run(c, 2);
      const opened = !c.sim.locked && r.gates.some(([x, y]) => f.solid[y * f.w + x] === 0);
      if (!sealed) problems.push(`seed ${seed}: the champion room didn't seal`);
      else if (!opened) problems.push(`seed ${seed}: the champion room didn't open when emptied`);
      ok = true;
    }
    if (!ok) problems.push('no floor with a champion room in 40 seeds');
  }
  // spikes hurt enemies too
  {
    let ok = false;
    for (let seed = 1; seed < 60 && !ok; seed++) {
      const c = setup(seed, 2), trap = c.b.sprites.find((s) => s.trap);
      if (!trap) continue;
      for (const e of c.sim.enemies) e.removed = true;
      c.sim.debugSpawn('skeleton', trap.tx * TILE + 8, trap.ty * TILE + 10, false);
      const e = c.sim.enemies[c.sim.enemies.length - 1]; e.speed = 0; e.cd = 1e9;
      const hp0 = e.hp;
      run(c, 160, () => { e.x = e.px = trap.tx * TILE + 8; e.y = e.py = trap.ty * TILE + 10; });
      if (!(e.hp < hp0)) problems.push(`seed ${seed}: an enemy stood on spikes for a whole cycle unhurt`);
      ok = true;
    }
    if (!ok) problems.push('no floor with spikes in 60 seeds');
  }
  // an altar heals once
  {
    let ok = false;
    for (let seed = 1; seed < 40 && !ok; seed++) {
      const c = setup(seed, 1), altar = c.b.sprites.find((s) => s.art === 'dungeon.altar' && s.params.lit);
      if (!altar) continue;
      for (const e of c.sim.enemies) e.removed = true;
      c.p.place(altar.x + altar.buf.w / 2, altar.sortY + 10); c.p.hp = 40;
      run(c, 3, (t) => { if (t === 1) c.input.script.tap('interact', 1); });
      const once = c.p.hp;
      run(c, 6, (t) => { if (t === 2) c.input.script.tap('interact', 1); });
      if (once !== 75) problems.push(`seed ${seed}: praying healed to ${once}, not 75`);
      if (c.p.hp !== once) problems.push(`seed ${seed}: the altar healed twice`);
      ok = true;
    }
    if (!ok) problems.push('no floor with an altar in 40 seeds');
  }
  // a shield turns a light hit but breaks under a charged heavy
  {
    const c = setup(21, 1);
    for (const e of c.sim.enemies) e.removed = true;
    c.sim.debugSpawn('skeleton', c.p.x + 22, c.p.y, true);
    const e = c.sim.enemies[c.sim.enemies.length - 1]; e.cd = 1e9; c.p.facing = 2;
    const events = [];
    run(c, 30, (t) => { if (t === 2) c.input.script.tap('attack', 1); for (const ev of c.sim.events) events.push(ev.type); });
    const blocked = events.includes('block') && e.hp === e.maxHp;
    run(c, 120, (t) => { if (t === 10) c.input.script.hold('heavy', 50); for (const ev of c.sim.events) events.push(ev.type); });
    if (!blocked) problems.push('the elite shield did not block a light hit from the front');
    if (!e.shieldBroken || e.hp >= e.maxHp) problems.push('a charged heavy did not break the shield');
  }
  result('mechanics', !problems.length, problems.length ? problems.join('; ') : 'a champion room seals and reopens; spikes hurt enemies; an altar heals once; a charged heavy breaks a shield a light hit can\'t');
}

// enemy art: every pose a behaviour asks for must bake, in every facing
{
  const missing = [];
  for (const [type, def] of Object.entries(ENEMY_TYPES)) {
    let art; try { art = getArt(def.art); } catch { missing.push(`${type}: no art '${def.art}'`); continue; }
    const poses = art.poses ?? {};
    for (const [pose, frames] of Object.entries(poses)) for (let facing = 0; facing < 8; facing++) for (let frame = 0; frame < frames; frame++) {
      for (const elite of [false, true]) {
        try { const b = bakeArt(def.art, { facing, frame, pose, moving: pose === 'walk', elite }, 1); if (!b.color.some((v, i) => i % 4 === 3 && v)) missing.push(`${type} ${pose}/${frame} paints nothing`); }
        catch (e) { missing.push(`${type} ${pose}/${frame}: ${e.message}`); }
      }
    }
    // the poses the behaviour asks for (sampled from a fake enemy in each state)
    for (const state of ['idle', 'notice', 'chase', 'windup', 'attack', 'recover', 'hurt', 'die', 'pile', 'rise', 'circle', 'crouch', 'dart', 'retreat', 'keep', 'cast', 'blink', 'slam', 'smash', 'paw', 'charge', 'stunned']) {
      for (const st of [0, 8, 30]) {
        const pz = def.pose({ state, st, frame: 0, moving: false, elite: false });
        if (pz.pose && !(pz.pose in poses)) missing.push(`${type} asks for pose '${pz.pose}' the art lacks`);
        else if (pz.pose && (pz.frame ?? 0) >= poses[pz.pose]) missing.push(`${type} asks for ${pz.pose} frame ${pz.frame}`);
      }
    }
  }
  const uniq = [...new Set(missing)];
  result('enemy-art', !uniq.length, uniq.length ? uniq.slice(0, 6).join('; ') : `${Object.keys(ENEMY_TYPES).length} enemies: every pose their behaviour uses bakes in all 8 facings, elite and not`);
}

// walk
{
  const f = buildFloor(5), rng = createRng(99), p = createPlayer();
  const solidAt = (tx, ty) => tx < 0 || ty < 0 || tx >= f.w || ty >= f.h || f.solid[ty * f.w + tx] === 1;
  p.place(f.start.tx * TILE + TILE / 2, f.start.ty * TILE + TILE - 2);
  let axis = { x: 0, y: 0 }, inside = 0, moved = 0;
  for (let t = 0; t < 3600; t++) {
    if (t % 45 === 0) { const a = rng.int(0, 8); axis = a === 8 ? { x: 0, y: 0 } : { x: Math.round(Math.sin(a * Math.PI / 4) * 1000) / 1000, y: Math.round(Math.cos(a * Math.PI / 4) * 1000) / 1000 }; }
    const bx = p.x, by = p.y;
    p.update(STEP, axis, solidAt);
    moved += Math.hypot(p.x - bx, p.y - by);
    if (!Number.isFinite(p.x) || solidAt(Math.floor(p.x / TILE), Math.floor((p.y - 1) / TILE))) inside++;
  }
  result('walk', inside === 0 && moved > 200, `3600 ticks, walked ${Math.round(moved)} px, ${inside} tick(s) with feet inside a solid tile`);
}

// walk frames: every actor facing must show a different pose in each walk frame
{
  const dup = [];
  for (const id of artIds().filter((i) => getArt(i).kind === 'actor')) {
    for (let facing = 0; facing < 8; facing++) {
      const hs = [0, 1, 2, 3].map((frame) => fnv(bakeArt(id, { facing, frame, moving: true }, 1).color));
      if (new Set(hs).size !== hs.length) dup.push(`${id} facing ${facing}`);
    }
  }
  result('walk-frames', !dup.length, dup.length ? `repeated walk frames: ${dup.join(', ')}` : 'all actors: 4 distinct walk frames in all 8 facings');
}

// walk motion. Distinct bytes per frame isn't enough: a frozen pose with one changed pixel
// per frame passes walk-frames. Compare only the lower body (the bottom 30% of the figure,
// shadow excluded) between opposite strides (frames 0/2 and 1/3).
{
  const MIN_CHANGE = 6;
  const lowerBody = (b) => {
    let top = b.h, bot = -1;
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) { const i = y * b.w + x; if (b.color[i * 4 + 3] && b.hf[i] > 0.5) { top = Math.min(top, y); bot = Math.max(bot, y); } }
    const set = new Set(), y0 = Math.round(bot - (bot - top) * 0.3);
    for (let y = y0; y <= bot; y++) for (let x = 0; x < b.w; x++) { const i = y * b.w + x; if (b.color[i * 4 + 3] && b.hf[i] > 0.5) set.add(i); }
    return set;
  };
  const diff = (A, B) => { let n = 0; for (const i of A) if (!B.has(i)) n++; for (const i of B) if (!A.has(i)) n++; return n; };
  const moves = (frames) => { const z = frames.map(lowerBody); return Math.min(diff(z[0], z[2]), diff(z[1], z[3])); };
  const stiff = [];
  let control = Infinity;
  for (const id of artIds().filter((i) => getArt(i).kind === 'actor')) {
    for (let facing = 0; facing < 8; facing++) {
      const frames = [0, 1, 2, 3].map((frame) => bakeArt(id, { facing, frame, moving: true }, 1));
      const m = moves(frames);
      if (m < MIN_CHANGE) stiff.push(`${id} facing ${facing} (${m} px)`);
      // negative control: frame 0 four times, one corner pixel changed per frame
      const frozen = [0, 1, 2, 3].map((k) => { const b = bakeArt(id, { facing, frame: 0, moving: true }, 1); b.put(k, 0, { c: 0xffffff, h: 1 }); return b; });
      control = Math.min(control, MIN_CHANGE - moves(frozen));
    }
  }
  const controlCaught = control > 0;
  result('walk-motion', !stiff.length && controlCaught,
    !controlCaught ? 'the frozen-walk control passed, so this check is broken' : stiff.length ? `feet barely move: ${stiff.join(', ')}` : `lower body moves at least ${MIN_CHANGE} px between strides in every facing; the frozen-walk control fails as it should`);
}

// crops: the crop finder against a fixture with known boxes (tools/make-crop-cases.mjs)
{
  const truth = JSON.parse(readFileSync(join(ROOT, 'refs', 'fixtures', 'crop-cases.json'), 'utf8'));
  const iou = (p, q) => { const ix = Math.max(0, Math.min(p[0] + p[2], q[0] + q[2]) - Math.max(p[0], q[0])), iy = Math.max(0, Math.min(p[1] + p[3], q[1] + q[3]) - Math.max(p[1], q[1])); const i = ix * iy; return i / (p[2] * p[3] + q[2] * q[3] - i); };
  const tmp = mkdtempSync(join(tmpdir(), 'crops-'));
  const misses = (mode) => {
    const r = spawnSync(process.execPath, [join(ROOT, 'tools', 'find-crops.mjs'), join(ROOT, 'refs', 'fixtures', 'crop-cases.png'), '--shadows', mode, '--out', join(tmp, `${mode}.png`)], { encoding: 'utf8' });
    const rects = [...r.stdout.matchAll(/refRect: \[(\d+), (\d+), (\d+), (\d+)\]/g)].map((m) => m.slice(1).map(Number));
    return truth.filter((t) => !t.limit && Math.max(0, ...rects.map((q) => iou(t.rect, q))) < 0.85).map((t) => t.name);
  };
  const miss = misses('drop'), control = misses('all');
  rmSync(tmp, { recursive: true, force: true });
  result('crops', !miss.length && control.length > 0,
    !control.length ? 'the old shadow rule passed too, so this check is broken' : miss.length ? `boxes off (IoU < 0.85): ${miss.join(', ')}` : `${truth.filter((t) => !t.limit).length} items boxed at IoU >= 0.85, pale grey ones included; the old rule loses ${control.length} as it should`);
}

// skills: bundled copies of starter modules must match (or the skills teach stale code)
{
  const r = spawnSync(process.execPath, [join(ROOT, 'tools', 'sync-skills.mjs'), '--check'], { encoding: 'utf8' });
  result('skills', r.status === 0, (r.stdout || r.stderr).trim().split('\n')[0]);
}

if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
console.log('\nall checks passed');
