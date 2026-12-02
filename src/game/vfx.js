// Crisp 480x270 pixel-art VFX buffers (ground telegraphs + air particles, floating pixel
// damage numbers, callouts, enemy HP bars, shockwaves) rendered directly through the
// WebGL2 lighting and palette-snap pipeline in just 2 draw calls!

import { PixelBuf } from '../engine/pixelbuf.js';
import { rampAt } from '../engine/palette.js';
import { VIEW_W, VIEW_H } from '../engine/renderer.js';

// Compact 3x5 pixel bitmap font for floating damage numbers & combat callouts (-3, CRIT, CLANG, BREAK, STUN, DODGE)
const GLYPHS = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  '+': ['000', '010', '111', '010', '000'],
  '-': ['000', '000', '111', '000', '000'],
  '!': ['010', '010', '010', '000', '010'],
  'A': ['010', '101', '111', '101', '101'],
  'B': ['110', '101', '110', '101', '110'],
  'C': ['111', '100', '100', '100', '111'],
  'D': ['110', '101', '101', '101', '110'],
  'E': ['111', '100', '110', '100', '111'],
  'G': ['111', '100', '101', '101', '111'],
  'H': ['101', '101', '111', '101', '101'],
  'I': ['111', '010', '010', '010', '111'],
  'K': ['101', '101', '110', '101', '101'],
  'L': ['100', '100', '100', '100', '111'],
  'M': ['101', '111', '101', '101', '101'],
  'N': ['111', '101', '101', '101', '101'],
  'O': ['111', '101', '101', '101', '111'],
  'P': ['111', '101', '111', '100', '100'],
  'R': ['110', '101', '110', '101', '101'],
  'S': ['111', '100', '111', '001', '111'],
  'T': ['111', '010', '010', '010', '010'],
  'U': ['101', '101', '101', '101', '111'],
  'V': ['101', '101', '101', '101', '010'],
  ' ': ['000', '000', '000', '000', '000'],
};

function drawPixelText(buf, text, cx, cy, col, emissive = 0.9) {
  const s = String(text).toUpperCase();
  const totalW = s.length * 4 - 1;
  let ox = Math.round(cx - totalW / 2);
  const oy = Math.round(cy);
  const shadow = rampAt('void', 0);
  for (let idx = 0; idx < s.length; idx++) {
    const g = GLYPHS[s[idx]];
    if (g) {
      for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
        if (g[r][c] !== '1') continue;
        // 1 px drop-shadow outline for ultra-crisp legibility over any floor!
        buf.put(ox + c + 1, oy + r + 1, { c: shadow, h: 32, e: 0, n: [0, 0] });
        buf.put(ox + c, oy + r + 1, { c: shadow, h: 32, e: 0, n: [0, 0] });
      }
      for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
        if (g[r][c] === '1') buf.put(ox + c, oy + r, { c: col, h: 34, e: emissive, n: [0, 0] });
      }
    }
    ox += 4;
  }
}

export function createVfx() {
  const groundBuf = new PixelBuf(VIEW_W, VIEW_H);
  const airBuf = new PixelBuf(VIEW_W, VIEW_H);
  /** @type {Array<{ x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, maxLife: number, c: number, e: number, size: number, grav: number }>} */
  const particles = [];
  /** @type {Array<{ x: number, y: number, text: string, col: number, life: number, maxLife: number }>} */
  const popups = [];
  /** @type {Array<{ x: number, y: number, r: number, maxR: number, life: number, maxLife: number, col: number }>} */
  const rings = [];
  /** @type {Array<any>} */
  let telegraphs = [];
  /** @type {Array<{ x: number, y: number, col: number }>} */
  const decals = []; // persistent room combat marks (blood drops / scorch dots)

  const clearBuf = (b) => { b.color.fill(0); b.data.fill(0); };

  return {
    groundBuf,
    airBuf,
    clear() {
      particles.length = 0;
      popups.length = 0;
      rings.length = 0;
      telegraphs.length = 0;
      decals.length = 0;
    },
    addTelegraph(t) { telegraphs.push(t); },
    addRing(x, y, maxR, col, life = 16) { rings.push({ x, y, r: 4, maxR, life, maxLife: life, col }); },
    addPopup(x, y, text, col = rampAt('ember', 6), life = 34) {
      popups.push({ x, y, text, col, life, maxLife: life });
    },
    addBloodMark(x, y, rng) {
      if (decals.length > 180) decals.shift();
      decals.push({ x: Math.round(x + rng.range(-5, 5)), y: Math.round(y + rng.range(-3, 3)), col: rampAt('blood', rng.chance(0.5) ? 0 : 1) });
    },
    burst(x, y, z, count, opts, rng) {
      const rampName = opts.ramp ?? 'ember';
      const idxLo = opts.idxLo ?? 3, idxHi = opts.idxHi ?? 6;
      const spdLo = opts.spdLo ?? 25, spdHi = opts.spdHi ?? 95;
      for (let i = 0; i < count; i++) {
        if (particles.length >= 240) particles.shift();
        const ang = opts.angle != null ? opts.angle + rng.range(-(opts.spread ?? 0.9), opts.spread ?? 0.9) : rng.range(0, Math.PI * 2);
        const sp = rng.range(spdLo, spdHi);
        const life = rng.int(opts.lifeLo ?? 12, opts.lifeHi ?? 28);
        particles.push({
          x, y, z,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp,
          vz: rng.range(opts.vzLo ?? 20, opts.vzHi ?? 85),
          life, maxLife: life,
          c: rampAt(rampName, rng.int(idxLo, idxHi)),
          e: opts.e ?? 0.65,
          size: opts.size ?? (rng.chance(0.35) ? 2 : 1),
          grav: opts.grav ?? 260,
        });
      }
    },

    update(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life--;
        if (pt.life <= 0) { particles.splice(i, 1); continue; }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        pt.vz -= pt.grav * dt;
        if (pt.z < 0) { pt.z = 0; pt.vz *= -0.35; pt.vx *= 0.65; pt.vy *= 0.65; }
      }
      for (let i = popups.length - 1; i >= 0; i--) {
        const pp = popups[i];
        pp.life--;
        pp.y -= 18 * dt;
        if (pp.life <= 0) popups.splice(i, 1);
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const rg = rings[i];
        rg.life--;
        const t = 1 - rg.life / rg.maxLife;
        rg.r = 4 + (rg.maxR - 4) * (1 - (1 - t) * (1 - t));
        if (rg.life <= 0) rings.splice(i, 1);
      }
    },

    /** Paint current frame's ground & air VFX into their 480x270 PixelBufs, then clear telegraphs for next tick. */
    rasterize(cam, enemies, player, tick) {
      clearBuf(groundBuf);
      clearBuf(airBuf);
      const cx = Math.round(cam.x), cy = Math.round(cam.y);

      // 1. Ground decals (battle blood/scorch splatters)
      for (const d of decals) {
        const sx = d.x - cx, sy = d.y - cy;
        if (sx < 1 || sy < 1 || sx >= VIEW_W - 1 || sy >= VIEW_H - 1) continue;
        groundBuf.put(sx, sy, { c: d.col, h: 3.2, n: [0, 0] });
        groundBuf.put(sx + 1, sy, { c: d.col, h: 3.2, n: [0, 0] });
      }

      // 2. Ground enemy attack telegraphs (crisp readable pixel danger zones!)
      for (const tg of telegraphs) {
        const rName = tg.color === 'violet' ? 'violet' : tg.color === 'ember' ? 'ember' : 'blood';
        const hi = rampAt(rName, rName === 'ember' ? 5 : 4);
        const mid = rampAt(rName, 3);
        const pulse = (tick >> 2) & 1;
        if (tg.kind === 'ring') {
          const sx = Math.round(tg.x - cx), sy = Math.round(tg.y - cy);
          const R = Math.round(tg.radius);
          if (sx + R < 0 || sy + R < 0 || sx - R >= VIEW_W || sy - R >= VIEW_H) continue;
          // Outer danger boundary ring
          groundBuf.arc(sx, sy, R - 1.5, R, 0, Math.PI * 2, { c: pulse ? hi : mid, h: 4.5, e: 0.85, n: [0, 0] });
          // Expanding inner charge fill matching attack progress!
          const fillR = Math.max(2, Math.round(R * (tg.progress ?? 0.5)));
          const x0 = Math.max(0, sx - fillR), x1 = Math.min(VIEW_W - 1, sx + fillR);
          const y0 = Math.max(0, sy - fillR), y1 = Math.min(VIEW_H - 1, sy + fillR);
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const d = Math.hypot(x - sx, y - sy);
            if (d <= fillR && ((x + y) & 1) === 0 && ((x & 1) === pulse)) {
              groundBuf.put(x, y, { c: mid, h: 4.0, e: 0.52, n: [0, 0] });
            }
          }
        } else if (tg.kind === 'line') {
          const x0 = Math.round(tg.x0 - cx), y0 = Math.round(tg.y0 - cy);
          const x1 = Math.round(tg.x1 - cx), y1 = Math.round(tg.y1 - cy);
          groundBuf.line(x0, y0, x1, y1, (x, y, u) => {
            if (u > (tg.progress ?? 1) + 0.15 && ((x + y) & 1)) return null;
            return { c: u < (tg.progress ?? 0.5) ? hi : mid, h: 4.5, e: 0.82, n: [0, 0] };
          });
        }
      }
      telegraphs = [];

      // 3. Expanding shockwave rings on ground
      for (const rg of rings) {
        const sx = Math.round(rg.x - cx), sy = Math.round(rg.y - cy);
        const R = Math.round(rg.r);
        if (sx + R < 0 || sy + R < 0 || sx - R >= VIEW_W || sy - R >= VIEW_H) continue;
        groundBuf.arc(sx, sy, Math.max(1, R - 2), R, 0, Math.PI * 2, { c: rg.col, h: 5, e: 0.9, n: [0, 0] });
      }

      // 4. Air particles (sparks, embers, blood droplets, shards, dust)
      for (const pt of particles) {
        const sx = Math.round(pt.x - cx), sy = Math.round(pt.y - pt.z * 0.8 - cy);
        if (sx < 0 || sy < 0 || sx >= VIEW_W - 1 || sy >= VIEW_H - 1) continue;
        const spec = { c: pt.c, h: 16 + pt.z, e: pt.e, n: [0, 0] };
        airBuf.put(sx, sy, spec);
        if (pt.size >= 2) {
          airBuf.put(sx + 1, sy, spec);
          airBuf.put(sx, sy + 1, spec);
          airBuf.put(sx + 1, sy + 1, spec);
        }
      }

      // 5. Crisp floating pixel HP bars & status indicators above alerted/damaged enemies
      for (const e of enemies) {
        if (!e.alive) continue;
        const sx = Math.round(e.x - cx), sy = Math.round(e.y - cy) - (e.type === 'brute' ? 40 : 30);
        if (sx < -24 || sy < -10 || sx >= VIEW_W + 24 || sy >= VIEW_H + 10) continue;
        if (e.alertTimer > 0) {
          drawPixelText(airBuf, '!', sx, sy - 7, rampAt('ember', 5), 0.95);
        } else if (e.state === 'stun') {
          drawPixelText(airBuf, 'STUN', sx, sy - 7, rampAt('gold', 3), 0.95);
        }
        if (e.hp < e.maxHp || e.elite) {
          const bw = e.type === 'brute' ? 24 : 14;
          const bx = Math.round(sx - bw / 2);
          const fill = Math.max(1, Math.round((e.hp / e.maxHp) * bw));
          // 1 px void border + crimson/gold health fill
          airBuf.rect(bx - 1, sy - 1, bw + 2, 4, { c: rampAt('void', 0), h: 30, n: [0, 0] });
          airBuf.rect(bx, sy, bw, 2, { c: rampAt('stone', 0), h: 31, n: [0, 0] });
          const barCol = e.elite ? rampAt('gold', 2) : rampAt('blood', 3);
          const barHi = e.elite ? rampAt('gold', 3) : rampAt('blood', 4);
          airBuf.rect(bx, sy, fill, 1, { c: barHi, h: 32, e: 0.55, n: [0, 0] });
          airBuf.rect(bx, sy + 1, fill, 1, { c: barCol, h: 32, e: 0.35, n: [0, 0] });
        }
      }

      // Empowered indicator glint above hero after Perfect Dodge!
      if (player.empowered && player.action !== 'dead') {
        const px = Math.round(player.x - cx), py = Math.round(player.y - cy) - 34;
        if (px > 10 && py > 8 && px < VIEW_W - 10 && py < VIEW_H - 8) {
          drawPixelText(airBuf, 'CRIT', px, py, rampAt('gold', 3), 0.95);
        }
      }

      // 6. Floating pixel damage numbers & callouts
      for (const pp of popups) {
        const sx = Math.round(pp.x - cx), sy = Math.round(pp.y - cy);
        if (sx < -20 || sy < -10 || sx >= VIEW_W + 20 || sy >= VIEW_H + 10) continue;
        drawPixelText(airBuf, pp.text, sx, sy, pp.col, 0.95);
      }
    },
  };
}
