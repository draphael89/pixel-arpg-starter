// Coin Hopper, with a fixed-step loop and a small debug handle for automated captures.
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const W = 320, H = 180, STEP = 1 / 60;

// seeded RNG (mulberry32) so captures repeat
let seed = Number(new URLSearchParams(location.search).get('seed') ?? 1) >>> 0;
const rand = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const player = { x: 150, y: 80, w: 10, h: 10, speed: 90 };
let coins = [], spikes = [], score = 0, alive = true, ticks = 0, paused = false;

// input: keys held right now, sampled once per tick into `cur`; edges compare with `prev`
const held = new Set(), cur = new Set(), prev = new Set();
window.addEventListener('keydown', (e) => held.add(e.code));
window.addEventListener('keyup', (e) => held.delete(e.code));
const pressed = (code) => cur.has(code) && !prev.has(code);

function reset() {
  player.x = 150; player.y = 80; score = 0; alive = true;
  coins = []; spikes = [];
  for (let i = 0; i < 5; i++) coins.push({ x: rand() * (W - 8), y: rand() * (H - 8) });
  for (let i = 0; i < 3; i++) { const a = rand() * Math.PI * 2; spikes.push({ x: rand() * W, y: rand() * H, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40 }); }
}
const overlap = (a, b, bw, bh) => a.x < b.x + bw && a.x + a.w > b.x && a.y < b.y + bh && a.y + a.h > b.y;

function update() {
  prev.clear(); for (const c of cur) prev.add(c);
  cur.clear(); for (const c of held) cur.add(c);
  if (pressed('KeyP')) paused = !paused;          // toggle pause
  if (paused) return;
  ticks++;
  if (!alive) { if (pressed('KeyR')) reset(); return; }
  if (cur.has('ArrowLeft')) player.x -= player.speed * STEP;
  if (cur.has('ArrowRight')) player.x += player.speed * STEP;
  if (cur.has('ArrowUp')) player.y -= player.speed * STEP;
  if (cur.has('ArrowDown')) player.y += player.speed * STEP;
  player.x = Math.max(0, Math.min(W - player.w, player.x));
  player.y = Math.max(0, Math.min(H - player.h, player.y));
  for (const s of spikes) {
    s.x += s.vx * STEP; s.y += s.vy * STEP;
    if (s.x < 0 || s.x > W - 8) s.vx *= -1;
    if (s.y < 0 || s.y > H - 8) s.vy *= -1;
    if (overlap(player, s, 8, 8)) alive = false;
  }
  coins = coins.filter((c) => { if (overlap(player, c, 8, 8)) { score++; return false; } return true; });
  while (coins.length < 5) coins.push({ x: rand() * (W - 8), y: rand() * (H - 8) });
}

function draw() {
  ctx.fillStyle = '#16141f'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f2c14e'; for (const c of coins) ctx.fillRect(c.x, c.y, 8, 8);
  ctx.fillStyle = '#e0475b'; for (const s of spikes) ctx.fillRect(s.x, s.y, 8, 8);
  ctx.fillStyle = alive ? '#7fd1b9' : '#555'; ctx.fillRect(player.x, player.y, player.w, player.h);
  ctx.fillStyle = '#fff'; ctx.font = '10px monospace'; ctx.fillText(`score ${score}${paused ? '  PAUSED' : ''}`, 6, 12);
}

// fixed-step loop: only advance the simulation while not paused
let acc = 0, last = -1;
function frame(t) {
  const dt = last < 0 ? 0 : Math.min(250, t - last); last = t;
  if (!paused) {
    acc += dt;
    let n = 0;
    while (acc >= STEP * 1000 && n < 5) { update(); acc -= STEP * 1000; n++; }
  }
  draw();
  requestAnimationFrame(frame);
}

window.__game = {
  ready: true,
  info: () => ({ ticks, score, alive, paused, x: player.x, y: player.y }),
  step(n = 1) { for (let i = 0; i < n; i++) update(); draw(); return window.__game.info(); },
  hold: (code) => held.add(code),
  release: (code) => held.delete(code),
  capture: () => { draw(); return canvas.toDataURL('image/png'); },
};

reset();
requestAnimationFrame(frame);
