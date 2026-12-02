// Copied from pixel-arpg-starter/src/art/pieces/dungeon/brazier.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf, bulge } from './pixelbuf.js';
import { rampAt } from './palette.js';
import { rand01, fbm } from './rng.js';

// Ornate gothic carved stone and riveted iron fire cauldron on a stepped plinth,
// with 4-frame animated S-curving flame and glowing coals. Matched to dungeon_props.png #1 & #2.

const W = 18, H = 28, BASE = 25;

registerArt({
  id: 'dungeon.brazier',
  kind: 'prop',
  size: { w: W, h: H },
  anchor: { x: 9, y: BASE },
  params: { lit: true, frame: 0 },
  variants: [{ lit: true, frame: 0 }, { lit: true, frame: 1 }, { lit: true, frame: 2 }, { lit: true, frame: 3 }, { lit: false }],
  ref: 'refs/locked/dungeon_props.png',
  refRect: (p) => (p.lit ? [63, 215, 190, 421] : [280, 337, 190, 299]),
  notes: 'Ornate gothic stone pedestal with carved panel, wrought-iron claw brackets and riveted iron rim holding glowing coals and a curling animated golden-orange flame.',
  light: (p) => (p.lit ? { dx: 0, dy: -14, z: 32, radius: 126, color: 0xffa042, intensity: 3.15, flicker: 0.14 } : null),
  bake(p, rng) {
    const b = new PixelBuf(W, H);
    const s = rng.next();
    const stone = (x, y, base) => {
      const n = fbm(s, x, y, 2.5);
      return rampAt('stone', Math.max(0, Math.min(6, base + (n < 0.28 ? -1 : n > 0.75 ? 1 : 0))));
    };
    const up = (y) => BASE - y;

    // Stepped gothic pedestal base (y = 22..25)
    b.rect(3, 23, 12, 3, (x, y, u) => ({
      c: stone(x, y, y === 23 ? 4 : y === 25 ? 1 : 2),
      h: up(y) + bulge(u, 1.5),
    }));
    b.rect(4, 21, 10, 2, (x, y, u) => ({ c: stone(x, y, y === 21 ? 4 : 3), h: up(y) + bulge(u, 1.6) }));

    // Carved pedestal shaft with recessed gothic arch panel (y = 16..21)
    b.rect(5, 16, 8, 5, (x, y, u) => {
      const arch = x >= 7 && x <= 10 && y >= 17 && y <= 20;
      const sideEdge = x === 5 || x === 12;
      return { c: stone(x, y, arch ? 1 : sideEdge ? 4 : 3), h: up(y) + (arch ? 0.5 : 2.0) + bulge(u, 1.2) };
    });
    // Pedestal cornice ledge
    b.rect(4, 15, 10, 1, (x, y, u) => ({ c: stone(x, y, 4), h: up(y) + bulge(u, 2.0) }));

    // Stone cauldron bowl (y = 10..15)
    b.poly([[2.2, 10], [15.8, 10], [13.5, 14.5], [4.5, 14.5]], (x, y, u) => ({
      c: stone(x, y, y >= 14 ? 2 : 3),
      h: up(y) + bulge(u, 3.6),
    }));
    // Riveted wrought-iron rim band around the cauldron (y = 10..11)
    b.rect(2, 10, 14, 2, (x, y, u) => {
      const rivet = y === 11 && (x === 4 || x === 7 || x === 10 || x === 13);
      return { c: rampAt('iron', rivet ? 4 : y === 10 ? 3 : 2), h: up(y) + 0.6 + bulge(u, 3.6) };
    });
    // Curved iron claw brackets hugging the bowl down to the pedestal
    for (const bx of [4, 13]) {
      b.put(bx, 12, { c: rampAt('iron', 3), h: up(12) + 3 });
      b.put(bx, 13, { c: rampAt('iron', 2), h: up(13) + 3 });
      b.put(bx + (bx < 9 ? 1 : -1), 14, { c: rampAt('iron', 2), h: up(14) + 2.5 });
      b.put(bx + (bx < 9 ? 1 : -1), 15, { c: rampAt('iron', 1), h: up(15) + 2 });
    }

    // Bowl top stone lip (flat ellipse, faces up)
    b.ellipse(9, 9.8, 7.2, 2.1, (x, y) => ({ c: rampAt('iron', y <= 8 ? 3 : 2), h: up(9.5) }));

    // Coals or cold ash inside the rim
    b.ellipse(9, 9.5, 5.4, 1.5, (x, y) => {
      const n = rand01(s ^ 0xc0a1, x, y);
      if (p.lit) {
        const hot = n > 0.62 ? 4 : n > 0.3 ? 3 : 1;
        return { c: rampAt('ember', hot), h: up(9.5) + 1.2, e: 0.35 + 0.14 * hot };
      }
      const ash = n > 0.72 ? 4 : n > 0.35 ? 2 : 0;
      return { c: rampAt('stone', ash), h: up(9.5) + 0.8 };
    });

    b.deriveNormals({ strength: 0.85 });

    // 4-frame animated curling S-flame (matching dungeon_props.png #1!)
    if (p.lit) {
      const f = ((p.frame | 0) % 4 + 4) % 4;
      const sway = [-1.1, 0.3, 1.2, -0.3][f];
      const tipX = 9 + sway * 1.4;
      const midX = 9 - sway * 0.7;
      const topY = [0.6, 1.2, 0.4, 1.4][f];

      // Outer orange flame body
      b.poly([
        [tipX, topY],
        [midX + 2.8, 4.2],
        [12.6, 7.5],
        [12.2, 9.6],
        [5.8, 9.6],
        [5.4, 7.5],
        [midX - 2.6, 4.4],
      ], (x, y, u, v) => {
        const distC = Math.abs(u - 0.5);
        const col = v < 0.25 ? rampAt('ember', 3)
          : distC < 0.24 && v > 0.42 ? rampAt('ember', 6)
          : distC < 0.36 && v > 0.25 ? rampAt('ember', 5)
          : rampAt('ember', 4);
        return { c: col, h: up(y) + 2, e: 1, n: [0, 0] };
      });
      // Incandescent white-gold core
      b.ellipse(9 - sway * 0.2, 8.0, 2.0, 1.6, { c: rampAt('ember', 6), h: up(8) + 3, e: 1, n: [0, 0] });
      // Rising floating spark pixel that travels upward across frames
      const spX = Math.round(9 + sway * 1.8);
      const spY = Math.max(0, 3 - f);
      if (b.inside(spX, spY) && !b.covered(spX, spY)) {
        b.put(spX, spY, { c: rampAt('ember', 5), h: up(spY) + 2, e: 0.9, n: [0, 0] });
      }
    }

    b.outline(rampAt('void', 0));
    b.shadow(9, BASE + 1.2, 7.5, 2.2, rampAt('stone', 0));
    return b;
  },
});
