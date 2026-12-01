// Coin Hopper: move the square with the arrow keys, grab coins, avoid the drifting spikes.
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const W = 320, H = 180;

const player = { x: 150, y: 80, w: 10, h: 10, speed: 90 };
let coins = [], spikes = [], score = 0, alive = true;
const keys = {};

window.addEventListener('keydown', (e) => { keys[e.key] = true; if (e.key === 'r' && !alive) reset(); });
window.addEventListener('keyup', (e) => { keys[e.key] = false; });

function reset() {
  player.x = 150; player.y = 80; score = 0; alive = true;
  coins = []; spikes = [];
  for (let i = 0; i < 5; i++) spawnCoin();
  for (let i = 0; i < 3; i++) spawnSpike();
}

function spawnCoin() { coins.push({ x: Math.random() * (W - 8), y: Math.random() * (H - 8) }); }
function spawnSpike() {
  const a = Math.random() * Math.PI * 2;
  spikes.push({ x: Math.random() * W, y: Math.random() * H, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40 });
}

function overlap(a, b, bw, bh) { return a.x < b.x + bw && a.x + a.w > b.x && a.y < b.y + bh && a.y + a.h > b.y; }

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (alive) {
    if (keys.ArrowLeft) player.x -= player.speed * dt;
    if (keys.ArrowRight) player.x += player.speed * dt;
    if (keys.ArrowUp) player.y -= player.speed * dt;
    if (keys.ArrowDown) player.y += player.speed * dt;
    player.x = Math.max(0, Math.min(W - player.w, player.x));
    player.y = Math.max(0, Math.min(H - player.h, player.y));
    for (const s of spikes) {
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.x < 0 || s.x > W - 8) s.vx *= -1;
      if (s.y < 0 || s.y > H - 8) s.vy *= -1;
      if (overlap(player, s, 8, 8)) alive = false;
    }
    coins = coins.filter((c) => { if (overlap(player, c, 8, 8)) { score++; return false; } return true; });
    while (coins.length < 5) spawnCoin();
  }
  draw();
  requestAnimationFrame(frame);
}

function draw() {
  ctx.fillStyle = '#16141f'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f2c14e'; for (const c of coins) ctx.fillRect(c.x, c.y, 8, 8);
  ctx.fillStyle = '#e0475b'; for (const s of spikes) ctx.fillRect(s.x, s.y, 8, 8);
  ctx.fillStyle = alive ? '#7fd1b9' : '#555'; ctx.fillRect(player.x, player.y, player.w, player.h);
  ctx.fillStyle = '#fff'; ctx.font = '10px monospace'; ctx.fillText(`score ${score}${alive ? '' : '  (R to restart)'}`, 6, 12);
}

reset();
requestAnimationFrame(frame);
