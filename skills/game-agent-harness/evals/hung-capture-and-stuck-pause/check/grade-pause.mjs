// hung-capture-and-stuck-pause: press P twice with real key events; report paused after each.
// usage: node check/grade-pause.mjs <outputs dir>
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withPage, headlessCount } from './lib.mjs';

const dir = process.argv[2];
const url = pathToFileURL(join(dir, 'index.html')).href + '?seed=3';
const { out, errors } = await withPage(url, async (ev, sleep) => {
  for (let i = 0; i < 30 && !(await ev('!!(window.__game && window.__game.ready)')); i++) await sleep(100);
  const press = async () => { await ev("window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', key: 'p' })), true"); await sleep(250); await ev("window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyP', key: 'p' })), true"); await sleep(250); };
  const paused = () => ev('(() => { const i = window.__game.info ? window.__game.info() : {}; return i.paused ?? window.__game.paused ?? null; })()');
  const ticks = () => ev('(() => { const i = window.__game.info ? window.__game.info() : {}; return i.ticks ?? i.tick ?? null; })()');
  const p0 = await paused();
  await press(); const p1 = await paused(); const t1 = await ticks(); await sleep(400); const t1b = await ticks();
  await press(); const p2 = await paused(); const t2 = await ticks(); await sleep(400); const t2b = await ticks();
  return { p0, afterFirstP: p1, ticksWhilePaused: t1b - t1, afterSecondP: p2, ticksAfterResume: t2b - t2 };
});
console.log(JSON.stringify({ ...out, unpauses: out.afterFirstP === true && out.afterSecondP === false && out.ticksAfterResume > 0, pageErrors: errors, leftoverBrowsers: headlessCount() }));
