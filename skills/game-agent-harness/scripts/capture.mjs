// Copied from pixel-arpg-starter/tools/capture.mjs by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Headless captures of the real WebGL pipeline, for people and agents to look at.
// Starts its own server, drives Playwright's headless Chromium over the DevTools
// protocol, steps the game deterministically, and writes PNGs. Always closes the
// browser and the server, even on failure.
//
//   node tools/capture.mjs [--seed 7] [--views final,lit,albedo,normal,height,emissive,light]
//                          [--script right:40,down:24] [--gallery] [--out out/captures]
//                          [--eval "__game.spawn('skeleton', 40, 0)"] [--strip 12 --strip-step 1]
//
// --script holds each action for N ticks in turn (any input action: up, down, left, right, attack, dodge, ...).
// --eval runs page JavaScript after the script (spawn enemies, press keys) and before the captures.
// --strip N also captures N final frames, --strip-step ticks apart, tiled left to right into
//   game-seed<seed>-strip.png: the way to check hit flashes, hitstop and shake, which a still can't show.
//   --strip-eval runs page JavaScript before each step (e.g. "__game.input.tap('attack')" to mash).
// --name sets the file prefix (default game-seed<seed>).
// --strict makes page errors (exceptions, console errors and warnings) fail the run with exit 1.
// Set CHROME_HEADLESS to use a different headless browser binary.

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { decodePng, encodePng } from './png.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(k);
const SEED = Number(arg('--seed', '7'));
const VIEWS = arg('--views', 'final,lit,albedo,normal,height,emissive,light').split(',');
const SCRIPT = arg('--script', 'right:40,down:24');
const OUT = arg('--out', join(ROOT, 'out', 'captures'));
const QUERY = arg('--query', '');
const EVAL = arg('--eval', '');
const STRIP = Number(arg('--strip', '0')), STRIP_STEP = Number(arg('--strip-step', '1')), STRIP_EVAL = arg('--strip-eval', '');
const NAME = arg('--name', `game-seed${SEED}`);   // extra URL options, e.g. "dither=nearest"

function findBrowser() {
  if (process.env.CHROME_HEADLESS) return process.env.CHROME_HEADLESS;
  // Playwright's cache: ~/Library/Caches on macOS, ~/.cache on Linux
  for (const base of [join(homedir(), 'Library', 'Caches', 'ms-playwright'), join(homedir(), '.cache', 'ms-playwright')]) {
    const dirs = existsSync(base) ? readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse() : [];
    for (const d of dirs) for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64', 'chrome-headless-shell-linux64']) {
      const p = join(base, d, sub, 'chrome-headless-shell');
      if (existsSync(p)) return p;
    }
  }
  throw new Error('No headless Chromium found. Install one with `npx playwright install chromium-headless-shell`, or set CHROME_HEADLESS.');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  mkdirSync(OUT, { recursive: true });
  const server = await startServer({ quiet: true });
  const profile = mkdtempSync(join(tmpdir(), 'arpg-capture-'));
  const browser = spawn(findBrowser(), [
    '--headless', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--mute-audio',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank',
  ], { stdio: 'ignore' });
  const errors = [];
  try {
    let port = 0;
    for (let i = 0; i < 100 && !port; i++) {
      try { port = Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch { await sleep(100); }
    }
    if (!port) throw new Error('headless browser did not start');
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = targets.find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let nextId = 1;
    const pending = new Map();
    ws.onmessage = (m) => {
      const msg = JSON.parse(String(m.data));
      if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.j(new Error(msg.error.message)) : p.r(msg.result); }
      else if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
      else if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    };
    const send = (method, params = {}) => new Promise((r, j) => { const id = nextId++; pending.set(id, { r, j }); ws.send(JSON.stringify({ id, method, params })); });
    const evaluate = async (expr) => {
      const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text);
      return res.result.value;
    };
    const waitFor = async (expr, what, ms = 20000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { if (await evaluate(expr).catch(() => false)) return; await sleep(100); }
      throw new Error(`timed out waiting for ${what}${errors.length ? `\npage errors:\n  ${errors.join('\n  ')}` : ''}`);
    };
    // a full-page shot of a very tall page (the gallery, once it holds dozens of pieces) can
    // stall the software renderer for minutes, so it is clipped to the first `maxH` pixels
    const shot = async (file, maxH = 4000) => {
      const h = Math.min(maxH, await evaluate('Math.ceil(document.documentElement.scrollHeight)').catch(() => 900));
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1440, height: Math.max(900, h), scale: 1 } });
      writeFileSync(file, Buffer.from(data, 'base64'));
    };
    const saveDataUrl = (url, file) => writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));

    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

    // the game, stepped
    await send('Page.navigate', { url: `${server.url}index.html?seed=${SEED}&paused=1${QUERY ? `&${QUERY}` : ''}` });
    await waitFor('window.__game && window.__game.ready', 'the game to boot');
    for (const part of SCRIPT.split(',').filter(Boolean)) {
      const [action, ticks] = part.split(':');
      await evaluate(`(__game.input.hold(${JSON.stringify(action)}), __game.step(${Number(ticks) || 1}), __game.input.release(${JSON.stringify(action)}), __game.step(1), true)`);
    }
    if (EVAL) console.log('eval:', JSON.stringify(await evaluate(`(async () => { const r = await (${EVAL}); return r === undefined ? null : r; })()`)));
    const info = await evaluate('__game.info()');
    for (const v of VIEWS) saveDataUrl(await evaluate(`__game.capture(${JSON.stringify(v)})`), join(OUT, `${NAME}-${v}.png`));
    await shot(join(OUT, `${NAME}-page.png`));
    console.log(JSON.stringify(info));
    console.log(`game: ${VIEWS.length} view(s) + page screenshot`);
    if (STRIP > 0) {
      const frames = [];
      for (let k = 0; k < STRIP; k++) {
        if (k) await evaluate(`(${STRIP_EVAL ? `(${STRIP_EVAL}), ` : ''}__game.step(${STRIP_STEP}), true)`);
        frames.push(decodePng(Buffer.from((await evaluate('__game.capture("final")')).split(',')[1], 'base64')));
      }
      const { w, h } = frames[0], cols = Math.min(STRIP, 4), rows = Math.ceil(STRIP / cols), gap = 4;
      const W = cols * w + (cols - 1) * gap, H = rows * h + (rows - 1) * gap, rgba = new Uint8Array(W * H * 4);
      frames.forEach((f, k) => {
        const ox = (k % cols) * (w + gap), oy = ((k / cols) | 0) * (h + gap);
        for (let y = 0; y < h; y++) rgba.set(f.rgba.subarray(y * w * 4, (y + 1) * w * 4), ((oy + y) * W + ox) * 4);
      });
      writeFileSync(join(OUT, `${NAME}-strip.png`), encodePng(W, H, rgba));
      console.log(`strip: ${STRIP} frames, ${STRIP_STEP} tick(s) apart`);
    }

    if (has('--gallery')) {
      await send('Page.navigate', { url: `${server.url}gallery.html` });
      await waitFor('window.__gallery && window.__gallery.ready', 'the gallery');
      await sleep(300);
      await shot(join(OUT, 'gallery.png'));
      console.log('gallery: full-page screenshot');
    }
    if (errors.length) console.log(`page reported:\n  ${errors.join('\n  ')}`);
    if (errors.length && process.argv.includes('--strict')) process.exitCode = 1;   // opt in: page errors fail the run
    // Browser.close may never answer (the browser is gone); don't wait on it
    send('Browser.close').catch(() => {});
    await sleep(150);
    ws.onmessage = null;
    ws.close();
    console.log(`-> ${OUT}`);
  } finally {
    browser.kill('SIGKILL');
    await server.close();
    rmSync(profile, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(String(e.stack || e)); process.exitCode = 1; });
