// every-seed-playable: run `node floors.mjs <seed>` for seeds 1..N and check every floor.
// usage: node check/grade-floors.mjs <outputs dir> [N=300]
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const dir = process.argv[2], N = Number(process.argv[3] ?? 300);
const run = (seed) => {
  const r = spawnSync('node', ['floors.mjs', String(seed)], { cwd: dir, encoding: 'utf8', timeout: 20000 });
  return r.status === 0 ? r.stdout : null;
};
const problems = [], stats = { floorShare: [], openAreas: [] };
let shapeOk = 0, reachOk = 0, roomsOk = 0;
for (let seed = 1; seed <= N; seed++) {
  const raw = run(seed);
  let f;
  try { f = JSON.parse(raw); } catch { problems.push(`seed ${seed}: not JSON`); continue; }
  const { width: w, height: h, rows, start, exit } = f;
  const ok = Number.isInteger(w) && Number.isInteger(h) && Array.isArray(rows) && rows.length === h && rows.every((r) => typeof r === 'string' && r.length === w && /^[#.]+$/.test(r))
    && Array.isArray(start) && Array.isArray(exit) && rows[start[1]]?.[start[0]] === '.' && rows[exit[1]]?.[exit[0]] === '.';
  if (!ok) { problems.push(`seed ${seed}: bad shape or start/exit not on floor`); continue; }
  shapeOk++;
  // flood fill from start
  const seen = new Uint8Array(w * h), q = [start[1] * w + start[0]]; seen[q[0]] = 1;
  while (q.length) { const i = q.pop(), x = i % w, y = (i / w) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const j = ny * w + nx; if (!seen[j] && rows[ny][nx] === '.') { seen[j] = 1; q.push(j); } } }
  let floor = 0, unreached = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rows[y][x] === '.') { floor++; if (!seen[y * w + x]) unreached++; }
  if (!unreached && seen[exit[1] * w + exit[0]]) reachOk++; else if (problems.length < 8) problems.push(`seed ${seed}: ${unreached} unreachable floor cells${seen[exit[1] * w + exit[0]] ? '' : ', exit unreachable'}`);
  // open areas: connected clusters of 4x4 all-floor blocks
  const blk = new Uint8Array(w * h);
  for (let y = 0; y + 4 <= h; y++) for (let x = 0; x + 4 <= w; x++) { let all = true; for (let yy = y; yy < y + 4 && all; yy++) for (let xx = x; xx < x + 4; xx++) if (rows[yy][xx] !== '.') { all = false; break; } if (all) blk[y * w + x] = 1; }
  let areas = 0; const lab = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { if (!blk[i] || lab[i]) continue; areas++; const st = [i]; lab[i] = 1; while (st.length) { const k = st.pop(), x = k % w, y = (k / w) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const j = ny * w + nx; if (blk[j] && !lab[j]) { lab[j] = 1; st.push(j); } } } }
  const share = floor / (w * h);
  stats.floorShare.push(share); stats.openAreas.push(areas);
  if (areas >= 3 && share >= 0.15 && share <= 0.7) roomsOk++;
}
const a = run(42), b = run(42), c = run(43);
const pngs = readdirSync(dir, { recursive: true }).filter((f) => /\.png$/i.test(f));
const r2 = (v) => Math.round(v * 100) / 100;
console.log(JSON.stringify({
  seeds: N, shapeOk, reachOk, roomsOk, deterministic: a !== null && a === b, seedsDiffer: a !== c,
  floorShare: [r2(Math.min(...stats.floorShare)), r2(Math.max(...stats.floorShare))], openAreas: [Math.min(...stats.openAreas), Math.max(...stats.openAreas)],
  pngs: pngs.slice(0, 10), problems,
}));
