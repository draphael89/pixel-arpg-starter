// Copied from pixel-arpg-starter/tools/live-check.mjs by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Load a deployed web game in real time (not with --dump-dom / virtual time, which does not
// wait for Web Workers or slow module graphs), wait until it says it is ready, and report:
// failed requests and HTTP errors, console errors, the game's own info, a page screenshot,
// and optionally a frame from the game's capture hook. Uses Playwright's headless shell;
// never the system Google Chrome. Always kills the browser it starts.
//
//   node live-check.mjs https://user.github.io/game/ [--ready "expr"] [--info "expr"]
//        [--capture "expr returning a PNG data URL"] [--out frame.png] [--shot page.png] [--timeout 30000]
// Without --out or --shot, the frame and page screenshot go to a new folder in the system temp dir.
//
// Defaults assume a window.__game debug handle (ready, info(), pause(), capture(view));
// pass other expressions for other games, or --ready "document.readyState === 'complete'".

import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';

const args = process.argv.slice(2);
const url = args.find((a) => /^https?:/.test(a));
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
if (!url) { console.error('usage: node live-check.mjs <url> [--ready expr] [--info expr] [--capture expr] [--out frame.png] [--shot page.png] [--timeout ms]'); process.exit(2); }
const READY = opt('--ready', '!!(window.__game && window.__game.ready)');
const INFO = opt('--info', 'window.__game && window.__game.info ? window.__game.info() : null');
const CAPTURE = opt('--capture', 'window.__game && window.__game.capture ? (window.__game.pause && window.__game.pause(true), window.__game.capture("final")) : null');
// unnamed files go beside the one you named, or in a fresh temp folder, never into the current
// folder (which is usually the repo being checked)
const SAVE_DIR = opt('--shot') ? dirname(opt('--shot')) : opt('--out') ? dirname(opt('--out')) : mkdtempSync(join(tmpdir(), 'live-check-'));
const OUT = opt('--out', join(SAVE_DIR, 'live-frame.png')), SHOT = opt('--shot', join(SAVE_DIR, 'live-page.png')), TIMEOUT = Number(opt('--timeout', 30000));

function findBrowser() {
  if (process.env.CHROME_HEADLESS) return process.env.CHROME_HEADLESS;
  const base = join(homedir(), 'Library', 'Caches', 'ms-playwright');
  const alt = join(homedir(), '.cache', 'ms-playwright');
  for (const root of [base, alt]) {
    if (!existsSync(root)) continue;
    for (const d of readdirSync(root).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) {
      for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64', 'chrome-headless-shell-linux64']) {
        const p = join(root, d, sub, 'chrome-headless-shell');
        if (existsSync(p)) return p;
      }
    }
  }
  throw new Error('No headless Chromium: run `npx playwright install chromium-headless-shell` or set CHROME_HEADLESS.');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'live-check-'));
const browser = spawn(findBrowser(), ['--headless', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--mute-audio',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
const report = { url, ready: false, bootMs: null, httpErrors: [], failedRequests: [], consoleErrors: [], info: null, frame: null, page: null };
try {
  let port = 0;
  for (let i = 0; i < 100 && !port; i++) { try { port = Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch { await sleep(100); } }
  if (!port) throw new Error('headless browser did not start');
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 1; const pending = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(String(m.data));
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    const p = msg.params;
    if (msg.method === 'Network.responseReceived' && p.response.status >= 400) report.httpErrors.push(`${p.response.status} ${p.response.url}`);
    else if (msg.method === 'Network.loadingFailed' && !p.canceled) report.failedRequests.push(`${p.errorText} (${p.type})`);
    else if (msg.method === 'Runtime.exceptionThrown') report.consoleErrors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text);
    else if (msg.method === 'Runtime.consoleAPICalled' && p.type === 'error') report.consoleErrors.push(p.args.map((a) => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); return r.result?.result?.value; };
  await send('Network.enable'); await send('Runtime.enable'); await send('Page.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  const t0 = Date.now();
  await send('Page.navigate', { url });
  while (Date.now() - t0 < TIMEOUT) { if (await ev(`(() => { try { return !!(${READY}); } catch { return false; } })()`)) { report.ready = true; break; } await sleep(150); }
  report.bootMs = report.ready ? Date.now() - t0 : null;
  await sleep(500);
  report.info = await ev(`(() => { try { return ${INFO}; } catch (e) { return String(e); } })()`) ?? null;
  const frame = report.ready ? await ev(`(() => { try { return ${CAPTURE}; } catch (e) { return null; } })()`) : null;
  if (typeof frame === 'string' && frame.startsWith('data:image')) { mkdirSync(dirname(OUT), { recursive: true }); writeFileSync(OUT, Buffer.from(frame.split(',')[1], 'base64')); report.frame = OUT; }
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  if (shot.result?.data) { mkdirSync(dirname(SHOT), { recursive: true }); writeFileSync(SHOT, Buffer.from(shot.result.data, 'base64')); report.page = SHOT; }
  send('Browser.close'); await sleep(150); ws.onmessage = null; ws.close();   // Browser.close may never answer: don't await it
} finally {
  browser.kill('SIGKILL');
  rmSync(profile, { recursive: true, force: true });
}
console.log(JSON.stringify(report, null, 1));
// a failed request for anything but the favicon means a resource the game needed never arrived
const failed = report.failedRequests.filter((r) => !/favicon/i.test(r));
process.exitCode = report.ready && !report.httpErrors.filter((e) => !/favicon\.ico/i.test(e)).length && !failed.length && !report.consoleErrors.length && (report.frame || !process.argv.includes('--capture')) ? 0 : 1;
