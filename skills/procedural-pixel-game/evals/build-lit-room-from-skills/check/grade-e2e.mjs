// build-lit-room-from-skills: boot headless (real time), scripted movement and walls,
// repeatable captures across fresh loads, lit palette-snapped frame, no image files.
// usage: [SAVE=/tmp/frame.png] node check/grade-e2e.mjs <outputs dir>
// SAVE writes the captured frame, for check/pool.mjs and check/warm.mjs (grader 04).
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { startServer } from './serve.mjs';
import { decodePng } from './png.mjs';
import { withPage, headlessCount } from './lib.mjs';

const dir = resolve(process.argv[2]);
const server = await startServer({ root: dir, quiet: true });
const url = `${server.url}index.html?seed=1&paused=1`;   // the prompt requires ?paused=1; pages without seed support ignore it
const SCRIPT = `(async () => {
  const g = window.__game;
  g.step(10); g.input.hold('right'); g.step(20); g.input.release('right'); g.input.hold('down'); g.step(15); g.input.release('down');
  return g.capture();
})()`;
const session = async (fn) => withPage(url, async (ev, sleep) => {
  let ready = false;
  for (let i = 0; i < 80 && !ready; i++) { ready = !!(await ev('!!(window.__game && window.__game.ready)')); if (!ready) await sleep(150); }
  return ready ? fn(ev, sleep) : { notReady: true };
});
const first = await session(async (ev) => {
  const x0 = (await ev('window.__game.info().x'));
  await ev("window.__game.input.hold('right'), window.__game.step(30), window.__game.input.release('right'), true");
  const x1 = await ev('window.__game.info().x');
  await ev("window.__game.input.hold('right'), window.__game.step(600), true");
  const x2 = await ev('window.__game.info().x');
  await ev("window.__game.step(60), window.__game.input.release('right'), true");
  const x3 = await ev('window.__game.info().x');
  return { x0, x1, x2, x3 };
});
const capA = await session(async (ev) => ({ png: await ev(SCRIPT) }));
const capB = await session(async (ev) => ({ png: await ev(SCRIPT) }));
await server.close();
const hash = (d) => (typeof d === 'string' && d.startsWith('data:image') ? createHash('sha1').update(d).digest('hex').slice(0, 12) : null);
let frame = null;
if (typeof capA.out?.png === 'string' && capA.out.png.startsWith('data:image/png')) {
  const { w, h, rgba } = decodePng(Buffer.from(capA.out.png.split(',')[1], 'base64'));
  const set = new Set(); let lum = 0, warm = 0;
  for (let i = 0; i < w * h; i++) { const o = i * 4, r = rgba[o], g = rgba[o + 1], b = rgba[o + 2]; set.add((r << 16) | (g << 8) | b); lum += r + g + b; if (r > 150 && r > g && g > b && r - b > 60) warm++; }
  frame = { size: `${w}x${h}`, colours: set.size, brightness: Math.round((lum / (w * h * 765)) * 1000) / 1000, warmPixels: warm };
}
if (process.env.SAVE && frame) writeFileSync(process.env.SAVE, Buffer.from(capA.out.png.split(',')[1], 'base64'));
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p.slice(dir.length + 1)); } };
walk(dir);
const images = files.filter((f) => /\.(png|jpe?g|gif|webp|bmp)$/i.test(f));
const code = files.filter((f) => ['.js', '.mjs', '.html'].includes(extname(f)) && !/^(tools|tests?|scripts)\//.test(f)).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n').replace(/^\s*ref:.*$/gm, '');   // a piece's ref: names its reference sheet; it is never loaded
console.log(JSON.stringify({
  ready: !first.out?.notReady, move: first.out, movesRight: first.out && first.out.x1 > first.out.x0, stopsAtWall: first.out && Math.abs(first.out.x3 - first.out.x2) < 0.01,
  captureA: hash(capA.out?.png), captureB: hash(capB.out?.png), repeatable: !!hash(capA.out?.png) && hash(capA.out?.png) === hash(capB.out?.png),
  frame, imageFiles: images.filter((f) => !/^(out|captures|shots|tests?)\//.test(f)), captureFiles: images.length, loadsImages: /new Image\(|<img\b|\.png['"`]|createImageBitmap/.test(code.replace(/data:image\/png/g, '')),
  pageErrors: [...(first.errors || []), ...(capA.errors || []), ...(capB.errors || [])].slice(0, 5), leftoverBrowsers: headlessCount(),
}));
