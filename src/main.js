import { createGame } from './game/game.js';
import { DITHER_PARTNER, LIGHTING } from './engine/palette.js';

const q = new URLSearchParams(location.search);
if (q.get('dither') === 'nearest' || q.get('dither') === 'ramp') DITHER_PARTNER.mode = q.get('dither');
const num = (k) => { const v = q.get(k); const n = v === null || v === '' ? NaN : Number(v); return Number.isFinite(n) ? n : undefined; };
if (num('crossperp') !== undefined) DITHER_PARTNER.crossPerp = num('crossperp');
if (q.get('tone') === 'hue' || q.get('tone') === 'channel') LIGHTING.TONE = q.get('tone');
if (q.get('falloff') === 'even' || q.get('falloff') === 'focused') LIGHTING.FALLOFF = q.get('falloff');
if (num('deadzone') !== undefined) DITHER_PARTNER.deadZone = Math.max(0, Math.min(0.49, num('deadzone')));
const flag = (k) => { const v = q.get(k); return v !== null && v !== '0' && v !== 'false'; };

const seed = num('seed') ?? (crypto.getRandomValues(new Uint32Array(1))[0] >>> 0);
const $hearts = document.getElementById('hud-hearts');
const $arcane = document.getElementById('hud-arcane');
const $stamina = document.getElementById('hud-stamina-fill');
const $stats = document.getElementById('hud-stats');
const $toast = document.getElementById('hud-toast');
const $prompt = document.getElementById('hud-prompt');
const $death = document.getElementById('hud-death');
const $minimap = /** @type {HTMLCanvasElement | null} */ (document.getElementById('minimap'));
const mmCtx = $minimap ? $minimap.getContext('2d') : null;

function drawMinimap(mm) {
  if (!mm || !mmCtx || !$minimap) return;
  const W = mm.w, H = mm.h;
  if ($minimap.width !== W || $minimap.height !== H) { $minimap.width = W; $minimap.height = H; }
  mmCtx.clearRect(0, 0, W, H);
  // Subtle explored corridors & rooms
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (mm.grid[y * W + x] === 1) {
      mmCtx.fillStyle = 'rgba(70, 77, 104, 0.32)';
      mmCtx.fillRect(x, y, 1, 1);
    }
  }
  const archColors = {
    start: '#464d68',
    hall: '#5d6782',
    crypt: '#4f7d44',
    gauntlet: '#a6734d',
    shrine: '#329c94',
    vault: '#dba93b',
    sanctum: '#9c55cc',
  };
  mm.rooms.forEach((r, idx) => {
    const seen = mm.discovered.has(idx);
    mmCtx.fillStyle = seen ? (archColors[r.archetype] ?? '#606a85') : 'rgba(51, 54, 79, 0.25)';
    mmCtx.fillRect(r.x, r.y, r.w, r.h);
  });
  // Stairs marker (bright glowing cyan)
  mmCtx.fillStyle = '#a2f2e1';
  mmCtx.fillRect(mm.stairs.tx, mm.stairs.ty, 2, 2);
  // Live enemies in discovered rooms
  for (const e of mm.enemies) {
    mmCtx.fillStyle = e.elite ? '#ffe27a' : '#db3d4b';
    mmCtx.fillRect(Math.round(e.tx) - 1, Math.round(e.ty) - 1, 2, 2);
  }
  // Player marker (bright white-gold)
  mmCtx.fillStyle = '#fff4c7';
  mmCtx.fillRect(Math.round(mm.playerTx) - 1, Math.round(mm.playerTy) - 1, 2, 2);
}

function updateHud(s) {
  if ($hearts) {
    const total = Math.ceil(s.maxHp / 2);
    let html = '';
    for (let i = 0; i < total; i++) {
      const val = s.hp - i * 2;
      const cls = val >= 2 ? 'heart full' : val === 1 ? 'heart half' : 'heart empty';
      html += `<span class="${cls}"></span>`;
    }
    $hearts.innerHTML = html;
  }
  if ($arcane) {
    let html = '';
    for (let i = 0; i < s.maxArcane; i++) {
      html += `<span class="orb ${i < s.arcane ? 'lit' : ''}"></span>`;
    }
    $arcane.innerHTML = html;
  }
  if ($stamina) {
    $stamina.style.width = `${Math.round((s.stamina / s.maxStamina) * 100)}%`;
  }
  if ($stats) {
    const combo = s.combo >= 2 ? ` · <span class="combo">${s.combo}× COMBO</span>` : '';
    const buff = s.buffTimer > 0 ? ` · <span class="buff">RUNIC BLADE</span>` : '';
    $stats.innerHTML = `DEPTH <b>${s.depth + 1}</b> · ${s.roomName} · FOES <b>${s.enemiesAlive}/${s.enemiesTotal}</b> · GOLD <b class="gold">${s.gold}</b> · DMG <b>${s.damage}</b>${combo}${buff}`;
  }
  if ($toast) {
    $toast.textContent = s.toast || '';
    $toast.style.opacity = s.toast ? '1' : '0';
  }
  if ($prompt) {
    $prompt.textContent = s.prompt || '';
    $prompt.style.opacity = s.prompt ? '1' : '0';
  }
  if ($death) {
    $death.style.display = s.dead ? 'flex' : 'none';
  }
  drawMinimap(s.minimap);
}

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
    seed,
    view: q.get('view') ?? undefined,
    paused: flag('paused'),
    worker: q.get('worker') !== '0',
    occlusion: q.get('occlusion') !== '0',
    scale: num('scale'),
    lightGain: num('lightgain'),
    lightRadius: num('lightradius'),
    lanternGain: num('lantern'),
    ambient: (() => { const a = (q.get('ambient') ?? '').split(',').map(Number); return a.length === 3 && a.every((v) => Number.isFinite(v) && v >= 0) ? a : undefined; })(),
    onStatus: updateHud,
  });
  /** @type {any} */ (window).__game = game;
  addEventListener('visibilitychange', () => { if (document.hidden) game.loop.stop(); else game.loop.start(); });
  game.boot().catch(fail);
} catch (err) { fail(err); }
