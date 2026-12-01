// Shared helpers for scripted grading: run a command with a watchdog, count leftover
// headless browsers, drive a page over CDP in real time. Needs Node 22+ (built-in WebSocket) and
// Playwright's chrome-headless-shell (npx playwright install chromium-headless-shell), or set
// CHROME_HEADLESS to a headless shell binary. Never point it at the system Google Chrome.
import { spawn, spawnSync, execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function headlessCount() {
  try { return execSync("pgrep -f chrome-headless-shell | wc -l", { encoding: 'utf8' }).trim() | 0; } catch { return 0; }
}

/** run a command; returns { code, signal, stdout, stderr, hung, ms } */
export function runWithWatchdog(cmd, args, cwd, ms = 45000) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd, timeout: ms, encoding: 'utf8', env: process.env });
  return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '', hung: r.signal === 'SIGTERM', ms: Date.now() - t0 };
}

export function browserPath() {
  if (process.env.CHROME_HEADLESS) return process.env.CHROME_HEADLESS;
  const base = join(homedir(), 'Library', 'Caches', 'ms-playwright');
  for (const d of (existsSync(base) ? readdirSync(base) : []).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) {
    for (const plat of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64']) {
      const p = join(base, d, plat, 'chrome-headless-shell');
      if (existsSync(p)) return p;
    }
  }
  throw new Error('no chrome-headless-shell: run npx playwright install chromium-headless-shell, or set CHROME_HEADLESS');
}

/** open a URL in headless Chromium (real time) and hand back an evaluate function; always cleans up */
export async function withPage(url, fn) {
  const profile = mkdtempSync(join(tmpdir(), 'grader-'));
  const br = spawn(browserPath(), ['--headless', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });
  const errors = [];
  try {
    let port = 0;
    for (let i = 0; i < 100 && !port; i++) { try { port = Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch { await sleep(100); } }
    const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 1; const pending = new Map();
    ws.onmessage = (m) => {
      const msg = JSON.parse(String(m.data));
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
      else if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
    };
    const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
    await send('Runtime.enable');
    await send('Page.navigate', { url });
    await sleep(800);
    const out = await fn(ev, sleep);
    send('Browser.close'); await sleep(100); ws.onmessage = null; ws.close();
    return { out, errors };
  } finally {
    br.kill('SIGKILL');
    rmSync(profile, { recursive: true, force: true });
  }
}
