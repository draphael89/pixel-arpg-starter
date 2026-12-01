// Fast checks that need no browser. Exit code 1 on any failure.
//   node tools/check.mjs [--floors 300]
//
//   art          every piece bakes for its defaults and every variant, same bytes twice
//   palette      every palette colour survives the snap at all 16 dither positions
//   determinism  the same floor seed gives byte-identical layers, sprites and lights
//   floors       N seeds all build valid floors (connected, stairs reachable)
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
  const st = lutStats(buildLut());
  // a table that barely dithers would posterise every gradient; one that never dithers is a bug
  const ok = !bad.length && st.ditherPct > 10;
  result('palette', ok, bad.length ? `colours that do not survive the snap: ${bad.join(', ')}` : `${PALETTE.length} colours stable; ${st.ditherPct}% of table cells dither (${st.crossRampPct}% of those across ramps)`);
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
