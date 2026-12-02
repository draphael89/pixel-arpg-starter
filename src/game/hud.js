// The HUD, painted into the unlit overlay in palette colours: health with a trail that
// shows the last hit, depth and kills, the stairs seal, enemy health bars, damage numbers,
// low-health and hurt vignettes, and the death screen. DOM-free; reads the sim, never
// changes it.

import { rampAt } from '../engine/palette.js';
import { drawText, textWidth } from './font.js';
import { ALIVE, PRESENT } from './enemies.js';
import { BOONS } from './sim.js';
import { BAYER4 as BAYER } from '../engine/palette.js';

const C = {
  void: rampAt('void', 0), dark: rampAt('stone', 0), frame: rampAt('stone', 3), dim: rampAt('stone', 5), ink: rampAt('bone', 1), bright: rampAt('bone', 2),
  blood0: rampAt('blood', 0), blood1: rampAt('blood', 1), blood2: rampAt('blood', 2), trail: rampAt('ember', 4),
  hex: rampAt('hex', 4), hexDim: rampAt('hex', 2), arcane: rampAt('arcane', 5),
};

/**
 * @param {import('../engine/pixelbuf.js').PixelBuf} ui a VIEW_W x VIEW_H buffer
 * @param {ReturnType<typeof import('./sim.js').createSim>} sim
 * @param {{ x: number, y: number }} cam
 */
export function paintHud(ui, sim, cam) {
  ui.color.fill(0);
  const W = ui.w, H = ui.h, p = sim.player, t = sim.tick;
  const px = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) ui.put(x, y, { c, h: 0 }); };
  const rect = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x + i, y + j, c); };

  // death: the world drops behind a dithered veil, under everything else the HUD draws
  const dying = sim.state === 'dead' && p.st > 20;
  if (dying) {
    const k = Math.min(1, (p.st - 20) / 40);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (((x + y) & 1) === 0 && ((x * 7 + y * 3) % 8) / 8 < k) px(x, y, C.void);
  }

  // vignettes first, so everything else draws over them: soft crimson corners, dithered, for a
  // few ticks after a hit (and as a slow pulse at low health)
  const low = p.hp > 0 && p.hp / p.maxHp < 0.3;
  const since = t - (p.lastHurt ?? -999);
  const k = since < 14 ? 1 - since / 14 : low ? 0.45 * Math.max(0, Math.sin((t % 70) / 70 * Math.PI)) : 0;
  if (k > 0.02) {
    const R = 46;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = Math.max(0, R - Math.min(x, W - 1 - x)), dy = Math.max(0, R - Math.min(y, H - 1 - y));
      if (!dx && !dy) continue;
      const v = Math.min(1, Math.hypot(dx, dy) / R) ** 2 * k;
      if (v > BAYER[(y & 3) * 4 + (x & 3)]) px(x, y, v > 0.55 ? C.blood1 : C.blood0);
    }
  }

  // enemy health bars, over anything hurt recently
  for (const e of sim.enemies) {
    if (e.removed || !ALIVE(e) || e.hurtT <= 0) continue;
    const bw = e.def.mass > 2 ? 22 : 14, x = Math.round(e.x - cam.x - bw / 2), y = Math.round(e.y - cam.y - e.def.height - 8);
    rect(x - 1, y - 1, bw + 2, 4, C.void);
    rect(x, y, bw, 2, C.dark);
    const f = Math.max(1, Math.round((bw * e.hp) / e.maxHp)), g = Math.round((bw * (e.hpGhost ?? e.hp)) / e.maxHp);
    if (g > f) rect(x + f, y, g - f, 2, C.trail);
    rect(x, y, f, 2, e.elite ? C.hex : C.blood2);
    rect(x, y, f, 1, e.elite ? rampAt('hex', 5) : rampAt('ember', 3));
  }
  sim.fx.paintNumbers(ui, cam);

  // health: a heart, a bar with a trail of the last hit, the number
  const hx = 8, hy = 8, bw = 84;
  const heart = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'];
  heart.forEach((row, j) => [...row].forEach((v, i) => { if (v === '1') px(hx + i, hy + j, j === 0 || (j === 1 && i < 2) ? C.blood2 : C.blood1); }));
  const bx = hx + 10;
  rect(bx - 1, hy - 1, bw + 2, 8, C.void);
  rect(bx, hy, bw, 6, C.dark);
  const fill = Math.round((bw * p.hp) / p.maxHp), ghost = Math.round((bw * (p.hpGhost ?? p.hp)) / p.maxHp);
  if (ghost > fill) rect(bx + fill, hy, ghost - fill, 6, C.trail);
  rect(bx, hy, fill, 6, C.blood1);
  rect(bx, hy, fill, 1, C.blood2);
  rect(bx, hy + 5, fill, 1, C.blood0);
  drawText(ui, `${Math.ceil(p.hp)}`, bx + bw + 4, hy, low && (t % 20) < 10 ? C.blood2 : C.ink, { shadow: C.void });
  drawText(ui, `DEPTH ${sim.depth + 1}`, hx, hy + 11, C.dim, { shadow: C.void });
  drawText(ui, `KILLS ${sim.kills}`, hx + 40, hy + 11, C.dim, { shadow: C.void });
  // boons taken this run
  const owned = BOONS.filter((b) => p.boons?.[b.id]).map((b) => b.name).join('  ');
  if (owned) drawText(ui, owned, hx, hy + 20, C.arcane, { shadow: C.void });

  // the stairs: sealed until the guardians fall
  if (sim.sealed) {
    const left = sim.enemies.filter((e) => e.guard && PRESENT(e)).length;   // bones that will rise count, as at the gate
    const msg = `STAIRS SEALED · ${left}`;
    drawText(ui, msg, W - 8 - textWidth(msg), hy, (t >> 4) & 1 ? C.hex : C.hexDim, { shadow: C.void });
  }
  if (sim.sealMsg > 0 && (sim.sealMsg > 30 || (t & 4))) {
    const msg = 'THE STAIRS OPEN';
    drawText(ui, msg, Math.round((W - textWidth(msg, 2)) / 2), 34, C.arcane, { scale: 2, shadow: C.void });
  } else if (sim.banner && (sim.banner.t < 120 || (t & 4))) {
    // a room event: sealed in, the way opens, blessed
    const b = sim.banner, col = b.tone === 'arcane' ? C.arcane : C.hex;
    drawText(ui, b.text, Math.round((W - textWidth(b.text, 2)) / 2), 34, col, { scale: 2, shadow: C.void });
  }
  if (sim.locked) {
    const left = sim.enemies.filter((e) => e.lockedIn && PRESENT(e)).length, msg = `SEALED · ${left}`;
    drawText(ui, msg, W - 8 - textWidth(msg), hy + 9, (t >> 4) & 1 ? C.hex : C.hexDim, { shadow: C.void });
  }
  if (sim.nearRelic && sim.state !== 'dead') {
    // a relic under your feet: what it is, what it does, and the key that takes it
    const r = sim.nearRelic, a = `E  ${r.boon.name}`, b = r.boon.blurb;
    drawText(ui, a, Math.round(r.x - cam.x - textWidth(a) / 2), Math.round(r.y - cam.y - 44), (t >> 3) & 1 ? C.bright : C.ink, { shadow: C.void });
    drawText(ui, b, Math.round(r.x - cam.x - textWidth(b) / 2), Math.round(r.y - cam.y - 37), C.ink, { shadow: C.void });
  }
  if (sim.nearAltar && sim.state !== 'dead') {
    const a = sim.nearAltar, msg = 'E  PRAY';
    drawText(ui, msg, Math.round(a.x + a.buf.w / 2 - cam.x - textWidth(msg) / 2), Math.round(a.y - cam.y - 8), (t >> 3) & 1 ? C.bright : C.ink, { shadow: C.void });
  }

  // the hit streak: a counter that pops when it grows
  if (sim.streak >= 3 && sim.state !== 'dead') {
    const big = sim.streakT > 104 ? 3 : 2, n = `${sim.streak}`;
    const col = sim.streak >= 20 ? C.hex : sim.streak >= 10 ? rampAt('ember', 5) : rampAt('ember', 4);
    const x = W - 10 - textWidth(n, big), y = 26;
    if (sim.streakT > 24 || (t & 4)) {
      drawText(ui, n, x, y, col, { scale: big, shadow: C.void });
      drawText(ui, 'HITS', W - 10 - textWidth('HITS'), y + 5 * big + 2, C.dim, { shadow: C.void });
    }
  }
  // slow motion after a perfect dodge: the frame's edge goes arcane
  if (sim.slowmo > 0) {
    const c = C.arcane;
    for (let x = 0; x < W; x += 2) { px(x, 0, c); px(x + 1, H - 1, c); }
    for (let y = 0; y < H; y += 2) { px(0, y, c); px(W - 1, y + 1, c); }
  }

  if (dying) {
    if (p.st > 50) {
      const title = 'YOU DIED';
      drawText(ui, title, Math.round((W - textWidth(title, 4)) / 2), 96, C.blood2, { scale: 4, shadow: C.void });
      const sub = `DEPTH ${sim.depth + 1}  ·  ${sim.kills} KILLS  ·  BEST STREAK ${sim.best}`;
      drawText(ui, sub, Math.round((W - textWidth(sub)) / 2), 128, C.ink, { shadow: C.void });
      if (p.st > 80 && (t & 32)) {
        const go = 'PRESS SPACE TO RISE AGAIN';
        drawText(ui, go, Math.round((W - textWidth(go)) / 2), 150, C.dim, { shadow: C.void });
      }
    }
  }
}
