// Fast checks that need no browser. Exit code 1 on any failure.
//   node tools/check.mjs [--floors 300]
//
//   art          every piece bakes for its defaults and every variant, same bytes twice
//   palette      every palette colour survives the snap at all 16 dither positions
//   determinism  the same floor seed gives byte-identical layers, sprites and lights
//   floors       N seeds all build valid floors (connected, stairs reachable)
//   walk         a random walk never puts the player's feet inside a solid tile

import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { artIds, getArt, bakeArt } from '../src/art/index.js';
import { PALETTE, snap } from '../src/engine/palette.js';
import { createRng, hashInts } from '../src/engine/rng.js';
import { generateFloor, validateFloor } from '../src/world/floorgen.js';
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
  result('palette', !bad.length, bad.length ? `colours that do not survive the snap: ${bad.join(', ')}` : `${PALETTE.length} colours stable`);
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

if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
console.log('\nall checks passed');
