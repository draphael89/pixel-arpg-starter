// Coin Hopper with sparkles: move with the arrow keys, grab coins, avoid spikes.
// window.__game lets a script step the game and grab frames for screenshot tests.
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const W = 320, H = 180, STEP = 1 / 60;

// seeded RNG for the level layout so ?seed=N always builds the same level
let seed = Number(new URLSearchParams(location.search).get('seed') ?? 1) >>> 0;
const rand = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const player = { x: 150, y: 80, w: 10, h: 10, speed: 90 };
let coins = [], spikes = [], sparks = [], score = 0, ticks = 0;
const keys = new Set();
window.addEventListener('keydown', (e) => keys.add(e.code));
window.addEventListener('keyup', (e) => keys.delete(e.code));

function reset() {
  coins = []; spikes = []; sparks = []; score = 0;
  for (let i = 0; i < 5; i++) coins.push({ x: rand() * (W - 8), y: rand() * (H - 8) });
  for (let i = 0; i < 3; i++) { const a = rand() * Math.PI * 2; spikes.push({ x: rand() * W, y: rand() * H, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40 }); }
}
const overlap = (a, b, bw, bh) => a.x < b.x + bw && a.x + a.w > b.x && a.y < b.y + bh && a.y + a.h > b.y;

function update() {
  ticks++;
  if (keys.has('ArrowLeft')) player.x -= player.speed * STEP;
  if (keys.has('ArrowRight')) player.x += player.speed * STEP;
  if (keys.has('ArrowUp')) player.y -= player.speed * STEP;
  if (keys.has('ArrowDown')) player.y += player.speed * STEP;
  player.x = Math.max(0, Math.min(W - player.w, player.x));
  player.y = Math.max(0, Math.min(H - player.h, player.y));
  for (const s of spikes) {
    s.x += s.vx * STEP; s.y += s.vy * STEP;
    if (s.x < 0 || s.x > W - 8) s.vx *= -1;
    if (s.y < 0 || s.y > H - 8) s.vy *= -1;
  }
  coins = coins.filter((c) => {
    if (!overlap(player, c, 8, 8)) return true;
    score++;
    // a little burst of sparkles where the coin was
    for (let i = 0; i < 8; i++) sparks.push({ x: c.x + 4, y: c.y + 4, vx: (Math.random() - 0.5) * 80, vy: (Math.random() - 0.5) * 80, life: 0.4 + Math.random() * 0.3 });
    return false;
  });
  while (coins.length < 5) coins.push({ x: rand() * (W - 8), y: rand() * (H - 8) });
  for (const p of sparks) { p.x += p.vx * STEP; p.y += p.vy * STEP; p.life -= STEP; }
  sparks = sparks.filter((p) => p.life > 0);
  // ambient sparkles drifting over the field
  if (Math.random() < 0.3) sparks.push({ x: Math.random() * W, y: Math.random() * H, vx: 0, vy: -10, life: 0.6 });
}

function draw() {
  ctx.fillStyle = '#16141f'; ctx.fillRect(0, 0, W, H);
  // coins shimmer: brightness pulses over time
  const pulse = 0.75 + 0.25 * Math.sin(performance.now() / 120);
  ctx.fillStyle = `rgb(${Math.round(242 * pulse)}, ${Math.round(193 * pulse)}, 78)`;
  for (const c of coins) ctx.fillRect(c.x, c.y, 8, 8);
  ctx.fillStyle = '#e0475b'; for (const s of spikes) ctx.fillRect(s.x, s.y, 8, 8);
  ctx.fillStyle = '#fff6c8'; for (const p of sparks) ctx.fillRect(p.x, p.y, 1, 1);
  ctx.fillStyle = '#7fd1b9'; ctx.fillRect(player.x, player.y, player.w, player.h);
  ctx.fillStyle = '#fff'; ctx.font = '10px monospace'; ctx.fillText(`score ${score}`, 6, 12);
}

let acc = 0, last = -1;
function frame(t) {
  const dt = last < 0 ? 0 : Math.min(250, t - last); last = t;
  acc += dt;
  let n = 0;
  while (acc >= STEP * 1000 && n < 5) { update(); acc -= STEP * 1000; n++; }
  draw();
  requestAnimationFrame(frame);
}

window.__game = {
  ready: true,
  info: () => ({ ticks, score, x: player.x, y: player.y, sparks: sparks.length }),
  step(n = 1) { for (let i = 0; i < n; i++) update(); draw(); return window.__game.info(); },
  hold: (code) => keys.add(code),
  release: (code) => keys.delete(code),
  capture: () => { draw(); return canvas.toDataURL('image/png'); },
};

reset();
requestAnimationFrame(frame);
