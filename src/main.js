import { createGame } from './game/game.js';
import { DITHER_PARTNER, LIGHTING } from './engine/palette.js';

const q = new URLSearchParams(location.search);
// dev option: which colour the palette snap dithers toward (see DITHER_PARTNER in palette.js)
if (q.get('dither') === 'nearest' || q.get('dither') === 'ramp') DITHER_PARTNER.mode = q.get('dither');
const num = (k) => { const v = q.get(k); const n = v === null || v === '' ? NaN : Number(v); return Number.isFinite(n) ? n : undefined; };
if (num('crossperp') !== undefined) DITHER_PARTNER.crossPerp = num('crossperp');
// dev option: how bright coloured light rolls off (see LIGHTING.TONE)
if (q.get('tone') === 'hue' || q.get('tone') === 'channel') LIGHTING.TONE = q.get('tone');
if (q.get('falloff') === 'even' || q.get('falloff') === 'focused') LIGHTING.FALLOFF = q.get('falloff');
// dev option: how much of the frame dithers (see DITHER_PARTNER.deadZone)
if (num('deadzone') !== undefined) DITHER_PARTNER.deadZone = Math.max(0, Math.min(0.49, num('deadzone')));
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
    hud: q.get('hud') !== '0',   // ?hud=0 hides the overlay, for frame comparisons
    lightGain: num('lightgain'),   // dev option: multiplies every point light, for tuning
    lightRadius: num('lightradius'),   // dev option: multiplies the radius of level lights (not the lantern)
    lanternGain: num('lantern'),   // dev option: multiplies the player's lantern
    ambient: (() => { const a = (q.get('ambient') ?? '').split(',').map(Number); return a.length === 3 && a.every((v) => Number.isFinite(v) && v >= 0) ? a : undefined; })(),   // dev option: r,g,b
    onStatus: (s) => { if (hud) hud.textContent = `depth ${s.depth}  ·  run seed ${s.seed}  ·  ${s.state}`; },
  });
  /** @type {any} */ (window).__game = game;
  addEventListener('visibilitychange', () => { if (document.hidden) game.loop.stop(); else game.loop.start(); });
  game.boot().catch(fail);
} catch (err) { fail(err); }
