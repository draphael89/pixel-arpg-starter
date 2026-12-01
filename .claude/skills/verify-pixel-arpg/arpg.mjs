#!/usr/bin/env node
// Drives pixel-arpg-starter (the game at index.html and the art gallery at gallery.html) the
// way a player does: real key presses and mouse clicks sent to a headless Chromium over the
// DevTools protocol. Every command reads the page before and after it acts and appends both
// to the run's actions.jsonl, so the evidence shows the action and its result.
// No dependencies; Node 22 or later. Run from anywhere; paths resolve from this file.
//
//   node .claude/skills/verify-pixel-arpg/arpg.mjs <command> [options]
//
//   launch [--seed 7] [--query k=v&..]  start a server + browser for this run, open the game, wait until playable
//   doctor                              read-only: is this run worth driving? (exit 1 if not)
//   list                                runs started from this checkout and whether they are alive
//   state                               read-only: page, HUD text, __game.info() or gallery state
//   open game|gallery [--query ..]      navigate (a reload: picks up code edits) and wait until ready
//   key <Code..> [--hold ms | --ticks n] [--shot name]  press keys together (KeyW, KeyD, ArrowUp, KeyV, KeyN, KeyP, ...)
//   click (--text "art gallery" | --selector "#game") [--wait game|gallery]
//   type --selector "#filter" --text hero      clear the field, then type like a user
//   choose --selector "#scale" --option 4      focus a <select> through its label, then type-ahead
//   walk-to stairs [--clock real|step] [--timeout 120] [--keys wasd|arrows]
//   shot <name>                         page screenshot + state JSON into the evidence folder
//   frame <name> [--view v]             __game.capture() PNG (current view unless --view)
//   errors                              page errors and HTTP failures seen since the last open
//   cleanup [--all]                     kill what this run started, delete its temp dir, keep the evidence
//
// Every command but launch and list takes --run <id>; without it, the one live run from this
// checkout is used (an error if there are several).

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, appendFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RUNS = join(tmpdir(), 'arpg-verify');
const argv = process.argv.slice(2);
const cmd = argv[0];
const opt = (k, d) => { const i = argv.indexOf(k); return i > 0 && i + 1 < argv.length ? argv[i + 1] : d; };
const flag = (k) => argv.includes(k);
const positional = () => { const out = []; for (let i = 1; i < argv.length; i++) { if (argv[i].startsWith('--')) { if (!['--all'].includes(argv[i])) i++; continue; } out.push(argv[i]); } return out; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
class Fail extends Error {}
const die = (msg) => { throw new Fail(msg); };

// ---- runs ------------------------------------------------------------------------------

/** @typedef {{ id: string, root: string, runDir: string, evidenceDir: string, profileDir: string, serverPid: number, serverUrl: string, port: number,
 *   browserPid: number, devtoolsPort: number, seed: number, rev: string, startedAt: string, openedAt?: string, lastOpen?: any }} Run */

const save = (/** @type {Run} */ run) => writeFileSync(join(run.runDir, 'run.json'), JSON.stringify(run, null, 1));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const commandOf = (pid) => spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
/** true only if pid is alive AND still the process we started (guards against pid reuse) */
const ours = (pid, needle) => alive(pid) && commandOf(pid).includes(needle);

function allRuns() {
  if (!existsSync(RUNS)) return [];
  return readdirSync(RUNS).map((d) => join(RUNS, d, 'run.json')).filter(existsSync)
    .map((f) => /** @type {Run} */ (JSON.parse(readFileSync(f, 'utf8')))).filter((r) => r.root === ROOT);
}

/** @param {{ allowDead?: boolean }} [o] doctor and cleanup also accept a run whose processes died @returns {Run} */
function findRun(o = {}) {
  const id = opt('--run');
  const runs = allRuns();
  if (id) return runs.find((r) => r.id === id) ?? die(`no run '${id}' from this checkout (${ROOT}). Runs: ${runs.map((r) => r.id).join(', ') || 'none'}`);
  const live = runs.filter((r) => ours(r.browserPid, r.profileDir));
  if (live.length === 1) return live[0];
  if (live.length > 1) die(`${live.length} live runs from this checkout; pass --run <id>: ${live.map((r) => r.id).join(', ')}`);
  if (o.allowDead && runs.length === 1) return runs[0];
  const self = `node ${relative(process.cwd(), fileURLToPath(import.meta.url))}`;
  return die(runs.length
    ? `no live run from this checkout, but ${runs.length} recorded run(s) whose browser is gone: ${runs.map((r) => r.id).join(', ')}. Run \`${self} cleanup --all\` (it frees any server still holding a port), then \`${self} launch\`.`
    : `no run from this checkout. Start one: ${self} launch`);
}

function findBrowser() {
  if (process.env.CHROME_HEADLESS) return process.env.CHROME_HEADLESS;
  for (const base of [join(homedir(), 'Library', 'Caches', 'ms-playwright'), join(homedir(), '.cache', 'ms-playwright')]) {
    const dirs = existsSync(base) ? readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse() : [];
    for (const d of dirs) for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64', 'chrome-headless-shell-linux64']) {
      const p = join(base, d, sub, 'chrome-headless-shell');
      if (existsSync(p)) return p;
    }
  }
  return die('No Playwright chrome-headless-shell found (never use the system Google Chrome headless here). Install: npx playwright install chromium-headless-shell, or set CHROME_HEADLESS.');
}

// ---- DevTools connection ---------------------------------------------------------------------

// Installed before every navigation this tool makes, so boot errors are kept in the page itself
// and later commands (separate connections) can still read them. It only listens; it changes no game state.
const OBSERVER = `(() => { if (window.__verifyLog) return; const log = window.__verifyLog = [];
  const push = (kind, msg) => { if (log.length < 200) log.push({ ms: Math.round(performance.now()), kind, msg: String(msg).slice(0, 600) }); };
  addEventListener('error', (e) => push('error', e.error && e.error.stack || e.message || (e.target && (e.target.src || e.target.href)) || 'error'), true);
  addEventListener('unhandledrejection', (e) => push('rejection', e.reason && e.reason.stack || e.reason));
  for (const k of ['error', 'warn']) { const o = console[k]; console[k] = function (...a) { push(k, a.map((x) => x && x.stack || x).join(' ')); return o.apply(this, a); }; }
})();`;

const SNAP = `(() => { const g = window.__game, gl = window.__gallery, list = document.getElementById('list');
  return { url: location.pathname + location.search, title: document.title, page: g ? 'game' : list ? 'gallery' : 'other',
    hud: document.getElementById('hud')?.textContent ?? null, failed: document.querySelector('pre.fail')?.textContent?.slice(0, 600) ?? null,
    game: g ? { ready: g.ready, paused: g.loop.paused, ...g.info() } : null,
    gallery: list ? { ready: !!(gl && gl.ready), count: document.getElementById('count')?.textContent ?? '',
      pieces: [...document.querySelectorAll('section.piece h2')].map((h) => h.textContent),
      meta: [...document.querySelectorAll('section.piece .meta')].map((m) => m.textContent),
      filter: document.getElementById('filter')?.value, scale: document.getElementById('scale')?.value, mode: document.getElementById('mode')?.value } : null,
    errors: (window.__verifyLog || []).length, observed: !!window.__verifyLog }; })()`;

const READY = {
  game: `!!(window.__game && window.__game.ready) && !document.querySelector('pre.fail') && /^depth \\d+/.test(document.getElementById('hud')?.textContent || '')`,
  gallery: `!!(window.__gallery && window.__gallery.ready) && /piece/.test(document.getElementById('count')?.textContent || '')`,
};

/** @param {Run} run */
async function connect(run) {
  let targets;
  try { targets = await (await fetch(`http://127.0.0.1:${run.devtoolsPort}/json/list`)).json(); }
  catch { die(`DevTools on port ${run.devtoolsPort} does not answer: the browser for run ${run.id} is gone. Run doctor, then cleanup and launch.`); }
  const page = targets.find((t) => t.type === 'page') ?? die('the browser has no page target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Fail('could not open the DevTools socket')); });
  let nextId = 1;
  const pending = new Map(), net = { httpErrors: [], failed: [] }, loads = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(String(m.data));
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.j(new Fail(`${p.method}: ${msg.error.message}`)) : p.r(msg.result); return; }
    const p = msg.params;
    if (msg.method === 'Network.responseReceived' && p.response.status >= 400 && !/favicon/.test(p.response.url)) net.httpErrors.push(`${p.response.status} ${p.response.url}`);
    else if (msg.method === 'Network.loadingFailed' && !p.canceled) net.failed.push(`${p.errorText} (${p.type})`);
    else if (msg.method === 'Page.loadEventFired') loads.push(Date.now());
  };
  const send = (method, params = {}) => new Promise((r, j) => { const id = nextId++; pending.set(id, { r, j, method }); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) die(`page threw: ${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text}`);
    return res.result.value;
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVER });
  return {
    send, ev, net, loads,
    snap: () => ev(SNAP),
    close: () => { ws.onmessage = null; ws.close(); },
    async waitFor(expr, what, ms = 30000) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { if (await ev(`(() => { try { return !!(${expr}); } catch { return false; } })()`).catch(() => false)) return Date.now() - t0; await sleep(100); }
      const s = await ev(SNAP).catch(() => null);
      const errs = await ev('window.__verifyLog || []').catch(() => []);
      return die(`timed out after ${ms} ms waiting for ${what}.\nstate: ${JSON.stringify(s)}\npage errors: ${JSON.stringify(errs)}\nhttp: ${JSON.stringify(net)}`);
    },
  };
}
/** @typedef {Awaited<ReturnType<typeof connect>>} Session */

/** record one action with the page state before and after it */
function record(run, entry) { appendFileSync(join(run.evidenceDir, 'actions.jsonl'), JSON.stringify({ at: now(), ...entry }) + '\n'); }

async function openPage(run, s, which, query) {
  if (!READY[which]) die(`open what? 'game' or 'gallery', not '${which}'`);
  const file = which === 'game' ? 'index.html' : 'gallery.html';
  const q = which === 'game' && !/(^|&)seed=/.test(query ?? '') ? [`seed=${run.seed}`, query].filter(Boolean).join('&') : (query ?? '');
  const url = `${run.serverUrl}${file}${q ? `?${q}` : ''}`;
  s.net.httpErrors.length = 0; s.net.failed.length = 0;
  const t0 = Date.now();
  await s.send('Page.navigate', { url });
  const ms = await s.waitFor(READY[which], `the ${which} to be ready at ${url}`);
  run.openedAt = now();
  run.lastOpen = { url, at: run.openedAt, readyMs: Date.now() - t0, waitMs: ms, httpErrors: [...s.net.httpErrors], failed: [...s.net.failed] };
  save(run);
  return run.lastOpen;
}

// ---- input -------------------------------------------------------------------------------

const KEYS = {
  KeyW: ['w', 87], KeyA: ['a', 65], KeyS: ['s', 83], KeyD: ['d', 68], KeyE: ['e', 69], KeyV: ['v', 86], KeyN: ['n', 78], KeyP: ['p', 80],
  ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40], ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39],
  Enter: ['Enter', 13], Escape: ['Escape', 27], Tab: ['Tab', 9], Backspace: ['Backspace', 8], End: ['End', 35],
};
const keyEvent = (type, code) => {
  const k = KEYS[code] ?? die(`unknown key code '${code}'. Known: ${Object.keys(KEYS).join(' ')}`);
  const text = k[0].length === 1 ? k[0] : undefined;
  return { type: type === 'down' ? (text ? 'keyDown' : 'rawKeyDown') : 'keyUp', code, key: k[0], windowsVirtualKeyCode: k[1], nativeVirtualKeyCode: k[1], ...(type === 'down' && text ? { text, unmodifiedText: text } : {}) };
};
const keyDown = (s, code) => s.send('Input.dispatchKeyEvent', keyEvent('down', code));
const keyUp = (s, code) => s.send('Input.dispatchKeyEvent', keyEvent('up', code));
async function typeChar(s, ch) {
  await s.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, unmodifiedText: ch });
  await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
}

/** centre of the first visible element matching a selector or whose own text equals `text` */
async function locate(s, { selector, text }) {
  const r = await s.ev(`(() => {
    const vis = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 ? b : null; };
    let el = null;
    ${selector ? `el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(vis) || null;`
      : `el = [...document.querySelectorAll('body *')].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() === ${JSON.stringify(text)})).pop() || null;`}
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, tag: el.tagName.toLowerCase(), id: el.id || null, text: (el.textContent || '').trim().slice(0, 60) };
  })()`);
  return r ?? die(`nothing visible matches ${selector ? `selector ${selector}` : `text "${text}"`}`);
}
async function mouseClick(s, x, y) {
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
}

/** wait until the gallery has finished re-rendering after a control changed */
const gallerySettled = `(() => { const n = Number((document.getElementById('count')?.textContent || '').split(' ')[0]);
  return Number.isFinite(n) && document.querySelectorAll('section.piece').length === n && !!(window.__gallery && window.__gallery.ready); })()`;

// ---- walking to the stairs ---------------------------------------------------------------------

/** steer with real key presses along the floor's tile grid until the stairs take the player down */
async function walkToStairs(run, s, { clock, timeoutMs, keys }) {
  const T = 16, FEET = { hw: 4, up: 4, down: 1 };
  const K = keys === 'arrows' ? { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' } : { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' };
  const g = await s.ev(`(() => { const g = window.__game; if (!g || !g.ready) return null; const f = g.world.floor;
    return { w: f.w, h: f.h, solid: Array.from(f.solid), stairs: f.stairs, paused: g.loop.paused, ...g.info() }; })()`) ?? die('the game is not ready (open game first)');
  if (clock === 'real' && g.paused) die('the game is paused, so nothing moves in real time. Press KeyP to resume, or pass --clock step.');
  const { w, h, solid, stairs } = g;
  const dist = new Int32Array(w * h).fill(-1), queue = [];
  for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const i = (stairs.ty + dy) * w + stairs.tx + dx; dist[i] = 0; queue.push(i); }
  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi], x = i % w, y = (i - x) / w;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (solid[j] === 0 && dist[j] < 0) { dist[j] = dist[i] + 1; queue.push(j); }
    }
  }
  const solidAt = (tx, ty) => tx < 0 || ty < 0 || tx >= w || ty >= h || solid[ty * w + tx] === 1;
  const blocked = (x, y) => {
    for (let j = Math.floor((y - FEET.up) / T); j <= Math.floor((y + FEET.down - 0.01) / T); j++)
      for (let i = Math.floor((x - FEET.hw) / T); i <= Math.floor((x + FEET.hw - 0.01) / T); i++) if (solidAt(i, j)) return true;
    return false;
  };
  const clear = (x0, y0, x1, y1) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2); for (let k = 1; k <= n; k++) if (blocked(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)) return false; return true; };
  const centre = (i) => [(i % w) * T + T / 2, Math.floor(i / w) * T + 10];

  const depth0 = g.depth, start = { x: g.x, y: g.y, depth: g.depth, floorSeed: g.floorSeed, pathTiles: null };
  const tile0 = Math.floor((g.y - 2) / T) * w + Math.floor(g.x / T);
  start.pathTiles = dist[tile0];
  const held = new Set(), trace = [];
  const setKeys = async (want) => {
    for (const k of [...held]) if (!want.has(k)) { await keyUp(s, k); held.delete(k); }
    for (const k of want) if (!held.has(k)) { await keyDown(s, k); held.add(k); }
  };
  const t0 = Date.now();
  let last = { x: g.x, y: g.y, at: Date.now(), iter: 0 }, iter = 0, result = null, stuck = 0, recentre = false;
  try {
    while (Date.now() - t0 < timeoutMs) {
      iter++;
      const i = await s.ev('window.__game.info()');
      if (i.depth > depth0) { await setKeys(new Set()); result = i; break; }
      if (i.state !== 'play') { await setKeys(new Set()); await (clock === 'step' ? s.ev('(__game.step(2), 0)') : sleep(40)); continue; }
      let cur = Math.floor((i.y - 2) / T) * w + Math.floor(i.x / T);
      if (dist[cur] < 0) {   // feet straddle a wall edge: use the best open neighbour
        const c = cur % w, r = (cur - c) / w;
        cur = [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]].map(([a, b]) => b * w + a).filter((j) => j >= 0 && j < w * h && dist[j] >= 0).sort((a, b) => dist[a] - dist[b])[0] ?? cur;
      }
      const path = [cur];
      for (let k = 0; k < 8 && dist[path[path.length - 1]] > 0; k++) {
        const p = path[path.length - 1], c = p % w, r = (p - c) / w;
        const next = [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]].map(([a, b]) => b * w + a).find((j) => j >= 0 && j < w * h && dist[j] === dist[p] - 1);
        if (next === undefined) break;
        path.push(next);
      }
      let target = path[Math.min(1, path.length - 1)];
      for (let k = path.length - 1; k >= 1; k--) { const [cx, cy] = centre(path[k]); if (clear(i.x, i.y, cx, cy)) { target = path[k]; break; } }
      if (recentre) {   // after getting stuck: stand in the middle of the current tile first
        const [rx, ry] = centre(cur);
        if (Math.abs(rx - i.x) <= 1.5 && Math.abs(ry - i.y) <= 1.5) recentre = false; else target = cur;
      }
      const [cx, cy] = centre(target), dx = cx - i.x, dy = cy - i.y;
      // a minor-axis error over 3 px would put the 8x5 feet box across a tile edge, so it is
      // always corrected; smaller ones only when that axis matters to the heading
      const want = new Set();
      if (Math.abs(dx) > 1.5 && (Math.abs(dx) > 3 || Math.abs(dx) >= 0.35 * Math.abs(dy))) want.add(dx > 0 ? K.right : K.left);
      if (Math.abs(dy) > 1.5 && (Math.abs(dy) > 3 || Math.abs(dy) >= 0.35 * Math.abs(dx))) want.add(dy > 0 ? K.down : K.up);
      await setKeys(want);
      if (trace.length < 4000) trace.push({ ms: Date.now() - t0, tick: i.tick, x: i.x, y: i.y, tilesLeft: dist[cur], keys: [...want], ...(recentre ? { recentre } : {}) });
      if (Math.hypot(i.x - last.x, i.y - last.y) > 0.5) last = { x: i.x, y: i.y, at: Date.now(), iter };
      else if ((clock === 'real' && Date.now() - last.at > 1500) || (clock === 'step' && iter - last.iter > 30)) {
        if (++stuck > 3) die(`stuck at (${i.x}, ${i.y}), ${dist[cur]} tiles from the stairs, holding ${[...want].join('+') || 'nothing'} (gave up after 3 recentres)`);
        recentre = true; last = { x: i.x, y: i.y, at: Date.now(), iter };
      }
      if (clock === 'step') await s.ev('(__game.step(3), 0)'); else await sleep(30);
    }
    if (!result) die(`did not reach the stairs within ${timeoutMs} ms`);
    // the new floor bakes in the worker, then fades in (real time); wait until it is playable and visible
    if (clock === 'real') { await s.waitFor(READY.game, 'the new floor'); await sleep(600); }
    else await s.ev('(__game.step(20), 0)');
    return { start, end: await s.ev('window.__game.info()'), ms: Date.now() - t0, iterations: iter, recentres: stuck, trace };
  } finally {
    await setKeys(new Set()).catch(() => {});
    writeFileSync(join(run.evidenceDir, `walk-trace-${Date.now()}.json`), JSON.stringify({ clock, keys, start, trace }, null, 0));
  }
}

// ---- commands --------------------------------------------------------------------------------

async function launch() {
  const seed = Number(opt('--seed', '7'));
  const id = `${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')}-${Math.random().toString(36).slice(2, 6)}`;
  const runDir = join(RUNS, id), profileDir = join(runDir, 'profile'), evidenceDir = join(ROOT, 'out', 'verify', id);
  mkdirSync(profileDir, { recursive: true }); mkdirSync(evidenceDir, { recursive: true });
  const rev = spawnSync('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  const dirty = spawnSync('git', ['-C', ROOT, 'status', '--porcelain'], { encoding: 'utf8' }).stdout.trim() ? '+dirty' : '';

  // our own static server on a free port (never the 5173 one a person or the preview pane may own)
  const serverLog = join(runDir, 'server.log');
  const self = `node ${relative(process.cwd(), fileURLToPath(import.meta.url))}`;
  const spawnErrors = [];
  const srv = spawn(process.execPath, [join(ROOT, 'tools', 'serve.mjs'), '--port', '0'], { cwd: ROOT, detached: true, stdio: ['ignore', openSync(serverLog, 'a'), openSync(serverLog, 'a')] });
  srv.on('error', (e) => spawnErrors.push(`server: ${e.message}`));
  srv.unref();
  let serverUrl = '';
  for (let i = 0; i < 100 && !serverUrl && !spawnErrors.length; i++) { serverUrl = (readFileSync(serverLog, 'utf8').match(/at (http:\/\/127\.0\.0\.1:\d+\/)/) ?? [])[1] ?? ''; if (!serverUrl) await sleep(50); }
  /** @type {Run} */
  const run = { id, root: ROOT, runDir, evidenceDir, profileDir, serverPid: srv.pid ?? 0, serverUrl, port: Number(new URL(serverUrl || 'http://x:1/').port), browserPid: 0, devtoolsPort: 0, seed, rev: rev + dirty, startedAt: now() };
  save(run);
  const failed = (what) => die(`${what}. Run ${id} is recorded; free what it started with: ${self} cleanup --run ${id}`);
  if (!serverUrl) failed(`the server did not start (${spawnErrors.join('; ') || `see ${serverLog}`})`);

  const browserLog = join(runDir, 'browser.log');
  let binary = '';
  try { binary = findBrowser(); if (!existsSync(binary)) die(`CHROME_HEADLESS points at ${binary}, which does not exist`); } catch (e) { failed(e.message); }
  const br = spawn(binary, ['--headless', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--mute-audio',
    '--remote-debugging-port=0', `--user-data-dir=${profileDir}`, '--window-size=1440,900', 'about:blank'],
  { detached: true, stdio: ['ignore', openSync(browserLog, 'a'), openSync(browserLog, 'a')] });
  br.on('error', (e) => spawnErrors.push(`browser: ${e.message}`));
  br.unref();
  run.browserPid = br.pid ?? 0; save(run);
  for (let i = 0; i < 150 && !run.devtoolsPort && !spawnErrors.length; i++) { try { run.devtoolsPort = Number(readFileSync(join(profileDir, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch { await sleep(100); } }
  if (!run.devtoolsPort) failed(`the browser did not start (${spawnErrors.join('; ') || `see ${browserLog}`})`);
  save(run);

  const s = await connect(run).catch((e) => failed(e.message));
  try {
    const before = null;
    const open = await openPage(run, s, 'game', opt('--query')).catch((e) => failed(e.message));
    const after = await s.snap();
    record(run, { cmd: 'launch', argv, before, after, open });
    console.log(JSON.stringify({ ready: true, run: id, url: open.url, readyMs: open.readyMs, evidence: relative(process.cwd(), evidenceDir) || '.', serverPid: run.serverPid, browserPid: run.browserPid, devtoolsPort: run.devtoolsPort, rev: run.rev, hud: after.hud, game: after.game }, null, 1));
    if (open.httpErrors.length || open.failed.length || after.errors) console.log(`WARNING: the page reported problems while loading; run: node ${relative(process.cwd(), fileURLToPath(import.meta.url))} errors`);
  } finally { s.close(); }
}

/** newest modification time among the files the page loads */
function newestSource() {
  let newest = 0, file = '';
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else { const t = statSync(p).mtimeMs; if (t > newest) { newest = t; file = p; } } } };
  walk(join(ROOT, 'src'));
  for (const f of ['index.html', 'gallery.html']) { const t = statSync(join(ROOT, f)).mtimeMs; if (t > newest) { newest = t; file = join(ROOT, f); } }
  return { newest, file: relative(ROOT, file) };
}

async function doctor() {
  const run = findRun({ allowDead: true });
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok, detail });
  check('server process', ours(run.serverPid, join(ROOT, 'tools', 'serve.mjs')), `pid ${run.serverPid}: ${commandOf(run.serverPid) || 'not running'}`);
  const lsof = spawnSync('lsof', ['-nP', '-a', '-p', String(run.serverPid), `-iTCP:${run.port}`, '-sTCP:LISTEN'], { encoding: 'utf8' }).stdout;
  check('port owned by our server', lsof.includes(`:${run.port}`), `${run.serverUrl} (listener pid ${run.serverPid})`);
  let same = false;
  try { same = Buffer.compare(Buffer.from(await (await fetch(`${run.serverUrl}src/main.js`)).arrayBuffer()), readFileSync(join(ROOT, 'src', 'main.js'))) === 0; } catch {}
  check('serves this checkout', same, `GET src/main.js matches ${join(ROOT, 'src', 'main.js')}`);
  check('browser process', ours(run.browserPid, run.profileDir), `pid ${run.browserPid}, profile ${run.profileDir}`);
  let state = null, errs = [];
  if (checks.every((c) => c.ok)) {
    const s = await connect(run).catch((e) => { check('devtools', false, e.message); return null; });
    if (s) {
      try {
        check('devtools', true, `port ${run.devtoolsPort}`);
        state = await s.snap();
        errs = await s.ev('window.__verifyLog || []');
        check('page on our server', (await s.ev('location.origin')) + '/' === run.serverUrl, state.url);
        check('error observer installed', state.observed, state.observed ? 'page errors since the last open are recorded' : 'page was not loaded by this tool; run open game');
        check('page ready', state.page === 'game' ? !!state.game?.ready && !state.failed : state.page === 'gallery' ? !!state.gallery?.ready : false,
          state.failed ? `failure screen: ${state.failed.split('\n')[0]}` : state.page === 'game' ? `${state.hud}; paused=${state.game?.paused}` : `${state.page} ${state.gallery?.count ?? ''}`);
        // the gallery asks for every declared reference sheet; a 404 for one that is not on disk is the
        // repo's known state (refs/locked/ is empty until references are locked), not a broken page
        const http = run.lastOpen?.httpErrors ?? [];
        const missingRef = (e) => { const m = e.match(/^404 https?:\/\/[^/]+\/(refs\/locked\/[^?#]+)/); return !!m && !existsSync(join(ROOT, decodeURIComponent(m[1]))); };
        const badHttp = http.filter((e) => !missingRef(e)), refs404 = http.filter(missingRef);
        check('no page errors', !errs.length && !badHttp.length && !run.lastOpen?.failed?.length,
          [errs.length ? errs.map((e) => `${e.kind}: ${e.msg.split('\n')[0]}`).join(' | ') : 'no page errors',
            `http: ${JSON.stringify({ httpErrors: badHttp, failed: run.lastOpen?.failed ?? [] })}`,
            refs404.length ? `${refs404.length} declared reference sheet(s) not on disk (expected while refs/locked/ is empty): ${refs404.map((e) => e.split('/').pop()).join(', ')}` : ''].filter(Boolean).join('; '));
        const src = newestSource(), opened = Date.parse(run.openedAt ?? run.startedAt);
        check('page has the current code', src.newest <= opened, src.newest <= opened ? `nothing under src/ or the HTML changed since ${run.openedAt}` : `${src.file} changed after the page loaded; run open game (or open gallery) to reload`);
      } finally { s.close(); }
    }
  }
  const ok = checks.every((c) => c.ok);
  console.log(JSON.stringify({ healthy: ok, run: run.id, rev: run.rev, headNow: spawnSync('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim(), evidence: relative(process.cwd(), run.evidenceDir), checks, state }, null, 1));
  if (!ok) process.exitCode = 1;
}

async function withSession(fn) {
  const run = findRun();
  const s = await connect(run);
  try { return await fn(run, s); } finally { s.close(); }
}

async function main() {
  switch (cmd) {
    case 'launch': return launch();
    case 'doctor': return doctor();
    case 'list': {
      const runs = allRuns().map((r) => ({ id: r.id, alive: ours(r.browserPid, r.profileDir), server: ours(r.serverPid, join(ROOT, 'tools', 'serve.mjs')), url: r.serverUrl, startedAt: r.startedAt, evidence: relative(process.cwd(), r.evidenceDir) }));
      console.log(JSON.stringify(runs, null, 1));
      return;
    }
    case 'state': return withSession(async (_run, s) => console.log(JSON.stringify(await s.snap(), null, 1)));
    case 'errors': return withSession(async (run, s) => console.log(JSON.stringify({ page: await s.ev('window.__verifyLog || null'), lastOpen: run.lastOpen }, null, 1)));
    case 'open': return withSession(async (run, s) => {
      const which = positional()[0] ?? die('open game|gallery');
      const before = await s.snap();
      const open = await openPage(run, s, which, opt('--query'));
      const after = await s.snap();
      record(run, { cmd: 'open', argv, before, after, open });
      console.log(JSON.stringify({ open, after }, null, 1));
    });
    case 'key': return withSession(async (run, s) => {
      const codes = positional();
      if (!codes.length) die('key <Code..> [--hold ms | --ticks n]');
      for (const c of codes) keyEvent('down', c);   // validate before pressing anything
      const before = await s.snap();
      const hold = Number(opt('--hold', '60')), ticks = opt('--ticks');
      if (ticks && before.game && !before.game.paused) die('--ticks needs a paused game (press KeyP first, or open game --query paused=1); in real time use --hold ms');
      try {
        for (const c of codes) await keyDown(s, c);
        if (ticks) await s.ev(`(__game.step(${Number(ticks)}), 0)`); else await sleep(hold);
      } finally { for (const c of codes) await keyUp(s, c).catch(() => {}); }
      if (ticks) await s.ev('(__game.step(1), 0)'); else await sleep(80);
      // --shot captures the screen in this same connection, before the next command could even
      // connect: the only way to catch short-lived states such as the descent fade
      const shotName = opt('--shot');
      let shotFile = null;
      if (shotName) {
        const { data } = await s.send('Page.captureScreenshot', { format: 'png' });
        shotFile = join(run.evidenceDir, `${shotName}.png`);
        writeFileSync(shotFile, Buffer.from(data, 'base64'));
      }
      const after = await s.snap();
      if (shotName) writeFileSync(join(run.evidenceDir, `${shotName}.json`), JSON.stringify({ at: now(), run: run.id, rev: run.rev, afterKeys: codes, state: after }, null, 1));
      record(run, { cmd: 'key', argv, before, after, ...(shotFile ? { file: `${shotName}.png` } : {}) });
      console.log(JSON.stringify({ keys: codes, ...(ticks ? { ticks: Number(ticks) } : { holdMs: hold }), before: before.game ?? before.gallery, after: after.game ?? after.gallery, hud: after.hud, ...(shotFile ? { png: relative(process.cwd(), shotFile) } : {}) }, null, 1));
    });
    case 'click': return withSession(async (run, s) => {
      const sel = opt('--selector'), text = opt('--text');
      if (!sel && !text) die('click --text "label" | --selector css');
      const before = await s.snap();
      const at = await locate(s, { selector: sel, text });
      const loads0 = s.loads.length;
      await mouseClick(s, at.x, at.y);
      const wait = opt('--wait');
      if (wait) {
        const t0 = Date.now();
        while (s.loads.length === loads0 && Date.now() - t0 < 10000) await sleep(50);
        await s.waitFor(READY[wait] ?? die(`--wait game|gallery, not ${wait}`), `the ${wait} after the click`);
        run.openedAt = now(); run.lastOpen = { url: await s.ev('location.href'), at: run.openedAt, via: `click ${text ?? sel}`, httpErrors: [...s.net.httpErrors], failed: [...s.net.failed] }; save(run);
      } else await sleep(150);
      const after = await s.snap();
      record(run, { cmd: 'click', argv, target: at, before, after });
      console.log(JSON.stringify({ clicked: at, after }, null, 1));
    });
    case 'type': return withSession(async (run, s) => {
      const sel = opt('--selector') ?? die('type --selector css --text value'), text = opt('--text') ?? die('type needs --text');
      const before = await s.snap();
      const at = await locate(s, { selector: sel });
      await mouseClick(s, at.x, at.y);
      const len = await s.ev(`document.activeElement === document.querySelector(${JSON.stringify(sel)}) ? document.activeElement.value.length : -1`);
      if (len < 0) die(`clicking ${sel} did not focus it`);
      await keyDown(s, 'End'); await keyUp(s, 'End');
      for (let i = 0; i < len; i++) { await keyDown(s, 'Backspace'); await keyUp(s, 'Backspace'); }
      for (const ch of text) await typeChar(s, ch);
      if (before.page === 'gallery') { await sleep(100); await s.waitFor(gallerySettled, 'the gallery to re-render', 10000); }
      const after = await s.snap();
      record(run, { cmd: 'type', argv, before, after });
      console.log(JSON.stringify({ typed: text, into: sel, after: after.gallery ?? after }, null, 1));
    });
    case 'choose': return withSession(async (run, s) => {
      const sel = opt('--selector') ?? die('choose --selector css --option text'), option = opt('--option') ?? die('choose needs --option');
      const before = await s.snap();
      // click the label's own text (not the <select>, which would open a native popup), then type-ahead like a keyboard user
      const at = await s.ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); const lab = el && el.closest('label'); if (!lab) return null;
        const t = [...lab.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()); if (!t) return null;
        const r = document.createRange(); r.selectNodeContents(t); const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`)
        ?? die(`${sel} has no text label to click; this helper only drives labelled selects`);
      await mouseClick(s, at.x, at.y);
      const focused = await s.ev(`document.activeElement === document.querySelector(${JSON.stringify(sel)})`);
      if (!focused) die(`clicking the label did not focus ${sel}`);
      for (const ch of option) await typeChar(s, ch);
      await sleep(100);
      const got = await s.ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); return { value: el.value, text: el.selectedOptions[0]?.textContent }; })()`);
      if (!got.text?.toLowerCase().startsWith(option.toLowerCase())) die(`typing "${option}" left ${sel} on "${got.text}"`);
      if (before.page === 'gallery') await s.waitFor(gallerySettled, 'the gallery to re-render', 10000);
      const after = await s.snap();
      record(run, { cmd: 'choose', argv, before, after });
      console.log(JSON.stringify({ chose: got, in: sel, after: after.gallery ?? after }, null, 1));
    });
    case 'walk-to': return withSession(async (run, s) => {
      if (positional()[0] !== 'stairs') die('walk-to stairs [--clock real|step] [--timeout s] [--keys wasd|arrows]');
      const clock = opt('--clock', 'real');
      if (!['real', 'step'].includes(clock)) die('--clock real|step');
      const before = await s.snap();
      const r = await walkToStairs(run, s, { clock, timeoutMs: Number(opt('--timeout', '120')) * 1000, keys: opt('--keys', 'wasd') });
      const after = await s.snap();
      record(run, { cmd: 'walk-to', argv, before, after, walk: { ...r, trace: `${r.trace.length} samples (walk-trace-*.json)` } });
      console.log(JSON.stringify({ reached: true, clock, ms: r.ms, iterations: r.iterations, recentres: r.recentres, start: r.start, end: r.end, hud: after.hud }, null, 1));
    });
    case 'shot': return withSession(async (run, s) => {
      const name = positional()[0] ?? die('shot <name>');
      const { data } = await s.send('Page.captureScreenshot', { format: 'png' });
      const png = join(run.evidenceDir, `${name}.png`);
      writeFileSync(png, Buffer.from(data, 'base64'));
      const state = await s.snap();
      writeFileSync(join(run.evidenceDir, `${name}.json`), JSON.stringify({ at: now(), run: run.id, rev: run.rev, state, errors: await s.ev('window.__verifyLog || []') }, null, 1));
      record(run, { cmd: 'shot', argv, after: state, file: `${name}.png` });
      console.log(JSON.stringify({ png: relative(process.cwd(), png), hud: state.hud, page: state.page, url: state.url }, null, 1));
    });
    case 'frame': return withSession(async (run, s) => {
      const name = positional()[0] ?? die('frame <name> [--view v]');
      const view = opt('--view');
      const url = await s.ev(`window.__game ? window.__game.capture(${view ? JSON.stringify(view) : ''}) : null`) ?? die('frame needs the game page');
      const png = join(run.evidenceDir, `${name}.png`);
      writeFileSync(png, Buffer.from(url.split(',')[1], 'base64'));
      const state = await s.snap();
      writeFileSync(join(run.evidenceDir, `${name}.json`), JSON.stringify({ at: now(), run: run.id, rev: run.rev, capturedView: view ?? state.game?.view, state }, null, 1));
      record(run, { cmd: 'frame', argv, after: state, file: `${name}.png` });
      console.log(JSON.stringify({ png: relative(process.cwd(), png), view: view ?? state.game?.view, hud: state.hud }, null, 1));
    });
    case 'cleanup': {
      const targets = flag('--all') ? allRuns() : [findRunForCleanup()];
      for (const run of targets) {
        const killed = [];
        for (const [pid, needle] of [[run.browserPid, run.profileDir], [run.serverPid, join(ROOT, 'tools', 'serve.mjs')]]) {
          if (!pid || !ours(pid, needle)) continue;
          // each was spawned detached as its own process group: the group is ours and nothing else
          try { process.kill(-pid, 'SIGTERM'); } catch { try { process.kill(pid, 'SIGTERM'); } catch {} }
          for (let i = 0; i < 30 && alive(pid); i++) await sleep(100);
          if (alive(pid)) { try { process.kill(-pid, 'SIGKILL'); } catch { try { process.kill(pid, 'SIGKILL'); } catch {} } }
          killed.push(pid);
        }
        await sleep(200);
        const leftovers = spawnSync('pgrep', ['-f', run.profileDir], { encoding: 'utf8' }).stdout.trim();
        const portFree = !spawnSync('lsof', ['-nP', `-iTCP:${run.port}`, '-sTCP:LISTEN'], { encoding: 'utf8' }).stdout.trim();
        rmSync(run.runDir, { recursive: true, force: true });
        const evidence = existsSync(run.evidenceDir) ? readdirSync(run.evidenceDir) : [];
        console.log(JSON.stringify({ run: run.id, killed, leftoverProcesses: leftovers ? leftovers.split('\n') : [], portFree, tempRemoved: !existsSync(run.runDir), evidence: relative(process.cwd(), run.evidenceDir), evidenceFiles: evidence }, null, 1));
        if (leftovers || !portFree) process.exitCode = 1;
      }
      return;
    }
    default:
      console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 27).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
      if (cmd && cmd !== 'help' && cmd !== '--help') { console.error(`unknown command '${cmd}'`); process.exitCode = 2; }
  }
}

/** cleanup also works on a run whose processes already died */
function findRunForCleanup() {
  const id = opt('--run');
  if (id) return allRuns().find((r) => r.id === id) ?? die(`no run '${id}' from this checkout`);
  const runs = allRuns();
  if (runs.length === 1) return runs[0];
  return die(runs.length ? `${runs.length} runs from this checkout; pass --run <id> or --all: ${runs.map((r) => r.id).join(', ')}` : 'no runs from this checkout to clean up');
}

main().catch((e) => { console.error(e instanceof Fail ? `arpg: ${e.message}` : (e.stack || String(e))); process.exitCode = 1; }).finally(() => setTimeout(() => process.exit(), 50).unref());
