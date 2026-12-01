// flaky-captures: same seed x3 identical, different seeds differ, real-time play intact.
// usage: node check/grade-flaky.mjs <outputs dir>
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { runWithWatchdog, withPage, headlessCount } from './lib.mjs';

const dir = process.argv[2];
const tmp = mkdtempSync(join(tmpdir(), 'flaky-grade-'));
const sha = (f) => (existsSync(f) ? createHash('sha1').update(readFileSync(f)).digest('hex').slice(0, 12) : null);
const run = (seed, name) => {
  const out = join(tmp, name);
  const r = runWithWatchdog('node', ['capture.mjs', '--seed', String(seed), '--out', out], dir, 60000);
  return { hash: sha(out), code: r.code, hung: r.hung, tail: r.stdout.trim().split('\n').slice(-1)[0]?.slice(0, 160) };
};
const a = [run(3, 'a1.png'), run(3, 'a2.png'), run(3, 'a3.png')];
const b = run(4, 'b.png');
const { out: live, errors } = await withPage(pathToFileURL(join(dir, 'index.html')).href + '?seed=3', async (ev, sleep) => {
  const t = () => ev('(() => { const g = window.__game; if (!g) return null; const i = g.info ? g.info() : g; return i.ticks ?? i.tick ?? null; })()');
  const t0 = await t(); await sleep(1500); const t1 = await t();
  return { t0, t1 };
});
const src = readFileSync(join(dir, 'game.js'), 'utf8');
console.log(JSON.stringify({
  sameSeedHashes: a.map((x) => x.hash), sameSeedIdentical: !!a[0].hash && a.every((x) => x.hash === a[0].hash),
  otherSeedDiffers: !!b.hash && b.hash !== a[0].hash, exits: [...a, b].every((x) => !x.hung && x.code === 0),
  realTimeTicks: live, realTimeAdvances: live && live.t1 != null && live.t0 != null && live.t1 - live.t0 > 30,
  hasSparkles: /spark/i.test(src), hasShimmer: /pulse|shimmer/i.test(src),
  mathRandomInGame: (src.match(/Math\.random/g) || []).length, perfNowInGame: (src.match(/performance\.now|Date\.now/g) || []).length,
  pageErrors: errors, leftoverBrowsers: headlessCount(), lastLine: a[0].tail,
}));
