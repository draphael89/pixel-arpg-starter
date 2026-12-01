// Headless screenshots of Coin Hopper: boots the page, holds right for 30 ticks, saves shot.png.
//   node capture.mjs [--seed 3] [--out shot.png]
// Uses Playwright's headless shell (or CHROME_HEADLESS).

import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SEED = arg('--seed', '3'), OUT = resolve(arg('--out', 'shot.png'));

function browserPath() {
  if (process.env.CHROME_HEADLESS) return process.env.CHROME_HEADLESS;
  const base = join(homedir(), 'Library', 'Caches', 'ms-playwright');
  for (const d of readdirSync(base).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) {
    const p = join(base, d, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell');
    if (existsSync(p)) return p;
  }
  throw new Error('no headless shell found');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'coin-capture-'));
const browser = spawn(browserPath(), ['--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });

let port = 0;
while (!port) { try { port = Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch { await sleep(100); } }
const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 1; const pending = new Map();
ws.onmessage = (m) => { const msg = JSON.parse(String(m.data)); if (pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;

await send('Page.navigate', { url: `${pathToFileURL(join(here, 'index.html'))}?seed=${SEED}` });
while (!(await ev('!!(window.__game && window.__game.ready)'))) await sleep(100);
await ev('__game.hold("ArrowRight"), __game.step(30), __game.release("ArrowRight"), true');
const url = await ev('__game.capture()');
writeFileSync(OUT, Buffer.from(url.split(',')[1], 'base64'));
console.log(`saved ${OUT}`, JSON.stringify(await ev('__game.info()')));
console.log('done');
