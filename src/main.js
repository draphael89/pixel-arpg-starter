import { createGame } from './game/game.js';

const q = new URLSearchParams(location.search);
const num = (k) => { const v = q.get(k); const n = v === null || v === '' ? NaN : Number(v); return Number.isFinite(n) ? n : undefined; };
const flag = (k) => { const v = q.get(k); return v !== null && v !== '0' && v !== 'false'; };

const seed = num('seed') ?? (crypto.getRandomValues(new Uint32Array(1))[0] >>> 0);
const hud = document.getElementById('hud');

function fail(err) {
  console.error(err);
  const pre = document.createElement('pre');
  pre.className = 'fail';
  pre.textContent = `The game could not start.\n\n${err && err.stack ? err.stack : err}`;
  document.body.appendChild(pre);
}

try {
  const game = createGame({
    canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('game')),
    seed, view: q.get('view') ?? undefined, paused: flag('paused'), worker: q.get('worker') !== '0', scale: num('scale'),
    onStatus: (s) => { if (hud) hud.textContent = `depth ${s.depth}  ·  run seed ${s.seed}  ·  ${s.state}`; },
  });
  /** @type {any} */ (window).__game = game;
  addEventListener('visibilitychange', () => { if (document.hidden) game.loop.stop(); else game.loop.start(); });
  game.boot().catch(fail);
} catch (err) { fail(err); }
