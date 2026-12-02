import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { rampAt } from '../../../engine/palette.js';

// Combat VFX & pickup pieces — all painted into PixelBuf with RAMPS and emissives so
// slash arcs, enemy telegraphs, glowing orbs, hearts, and gold relics pass cleanly through
// the WebGL2 lighting and palette-snap pipeline!

registerArt({
  id: 'fx.heart',
  kind: 'prop',
  size: { w: 10, h: 10 },
  anchor: { x: 5, y: 9 },
  params: {},
  variants: [{}],
  notes: 'Glowing ruby vitality crystal / heart pickup dropped by smashed urns and fallen enemies.',
  light: () => ({ dx: 0, dy: -4, z: 12, radius: 42, color: 0xff455a, intensity: 1.15, flicker: 0.1 }),
  bake() {
    const b = new PixelBuf(10, 10);
    b.stamp(1, 1, [
      '.##.##.',
      '#**#**#',
      '#*###*#',
      '#######',
      '.#####.',
      '..###..',
      '...#...',
    ], {
      '#': { c: rampAt('blood', 3), h: 6, e: 0.55, n: [0, 0] },
      '*': { c: rampAt('blood', 4), h: 7, e: 0.72, n: [0, 0] },
    });
    b.put(3, 2, { c: rampAt('ember', 6), h: 7.5, e: 0.85, n: [0, 0] });
    b.outline(rampAt('void', 0));
    return b;
  },
});

registerArt({
  id: 'fx.gold',
  kind: 'prop',
  size: { w: 10, h: 10 },
  anchor: { x: 5, y: 9 },
  params: {},
  variants: [{}],
  notes: 'Gleaming dungeon gold relic coin dropped from defeated enemies and broken crates.',
  light: () => ({ dx: 0, dy: -4, z: 10, radius: 34, color: 0xffd566, intensity: 0.85, flicker: 0.08 }),
  bake() {
    const b = new PixelBuf(10, 10);
    b.ellipse(5, 5, 3.2, 3.2, (x, y, u, v) => {
      const rim = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2) > 0.65;
      return { c: rampAt('gold', rim ? 1 : v < 0.45 ? 3 : 2), h: 5, e: v < 0.4 ? 0.55 : 0.25, n: [0, 0] };
    });
    b.put(4, 3, { c: rampAt('ember', 6), h: 6, e: 0.8, n: [0, 0] });
    b.outline(rampAt('void', 0));
    return b;
  },
});

registerArt({
  id: 'fx.orb',
  kind: 'prop',
  size: { w: 12, h: 12 },
  anchor: { x: 6, y: 6 },
  params: { kind: 'void' },
  variants: [{ kind: 'void' }, { kind: 'arcane' }, { kind: 'ember' }],
  notes: 'Glowing magic projectile orb (void bolt, player arcane lance, or ember fireball).',
  light: (p) => {
    const col = p.kind === 'arcane' ? 0x56f0dc : p.kind === 'ember' ? 0xff9a38 : 0xd26eff;
    return { dx: 0, dy: 0, z: 16, radius: 68, color: col, intensity: 1.7, flicker: 0.1 };
  },
  bake(p) {
    const b = new PixelBuf(12, 12);
    const r = p.kind === 'arcane' ? 'arcane' : p.kind === 'ember' ? 'ember' : 'violet';
    const outer = r === 'arcane' ? 2 : r === 'ember' ? 3 : 2;
    const mid = r === 'arcane' ? 4 : r === 'ember' ? 5 : 3;
    const core = r === 'arcane' ? 5 : r === 'ember' ? 6 : 4;
    b.ellipse(6, 6, 4.4, 4.4, { c: rampAt(r, outer), h: 10, e: 0.55, n: [0, 0] });
    b.ellipse(6, 6, 3.0, 3.0, { c: rampAt(r, mid), h: 11, e: 0.78, n: [0, 0] });
    b.ellipse(5.5, 5.5, 1.6, 1.6, { c: rampAt(r, core), h: 12, e: 0.95, n: [0, 0] });
    return b;
  },
});

registerArt({
  id: 'fx.slash',
  kind: 'prop',
  size: { w: 56, h: 56 },
  anchor: { x: 28, y: 28 },
  params: { dir: 0, heavy: false, style: 'hero', phase: 0 },
  variants: [
    { dir: 2, heavy: false, style: 'hero', phase: 0 },
    { dir: 2, heavy: true, style: 'hero', phase: 0 },
    { dir: 0, heavy: true, style: 'enemy', phase: 0 },
  ],
  notes: 'Crisp curved pixel-art sword smear arc with glowing leading blade edge and trailing wake.',
  bake(p) {
    const b = new PixelBuf(56, 56);
    const cx = 28, cy = 28;
    // dir 0 = south (+PI/2), counter-clockwise: 2 = east (0), 4 = north (-PI/2), 6 = west (PI)
    const centerA = Math.PI / 2 - (p.dir * Math.PI) / 4;
    const span = p.heavy ? 2.55 : 1.95;
    const rOut = p.heavy ? 25 : 20;
    const rIn = p.heavy ? 13 : 11;
    const flip = (p.phase & 1) ? -1 : 1;
    const a0 = centerA - span * 0.5;
    const a1 = centerA + span * 0.5;

    const rName = p.style === 'enemy' ? 'blood' : p.heavy ? 'ember' : 'arcane';
    const hiIdx = rName === 'arcane' ? 5 : rName === 'ember' ? 6 : 4;
    const midIdx = rName === 'arcane' ? 4 : rName === 'ember' ? 5 : 3;
    const tailIdx = rName === 'arcane' ? 2 : rName === 'ember' ? 3 : 2;

    b.arc(cx, cy, rIn, rOut, a0, a1, (x, y, u, v) => {
      const prog = flip > 0 ? u : 1 - u;
      // Taper crescent smoothly toward trailing end
      const minV = 1 - Math.pow(prog, 0.72) * 0.92;
      if (v < minV) return null;
      const edge = v > 0.78 && prog > 0.25;
      const mid = v > 0.45 && prog > 0.18;
      const c = edge ? rampAt(rName, hiIdx) : mid ? rampAt(rName, midIdx) : rampAt(rName, tailIdx);
      const e = edge ? 0.95 : mid ? 0.68 : 0.42;
      return { c, h: 14, e, n: [0, 0] };
    });
    return b;
  },
});

registerArt({
  id: 'fx.telegraph',
  kind: 'decal',
  size: { w: 64, h: 64 },
  anchor: { x: 32, y: 32 },
  params: { shape: 'ring', color: 'blood', radius: 22 },
  variants: [
    { shape: 'ring', color: 'blood', radius: 22 },
    { shape: 'ring', color: 'violet', radius: 18 },
    { shape: 'ring', color: 'ember', radius: 28 },
  ],
  notes: 'Readable ground danger telegraph ring rendered with crisp pixel borders and Bayer stipple fill.',
  bake(p) {
    const b = new PixelBuf(64, 64);
    const cx = 32, cy = 32, R = Math.max(8, Math.min(30, p.radius ?? 22));
    const rName = p.color === 'violet' ? 'violet' : p.color === 'ember' ? 'ember' : 'blood';
    const hi = rName === 'ember' ? 5 : 4;
    const mid = rName === 'ember' ? 3 : 3;
    const dark = rName === 'ember' ? 2 : 2;
    // Outer warning ring
    b.arc(cx, cy, R - 2.0, R, 0, Math.PI * 2, { c: rampAt(rName, hi), h: 4, e: 0.75, n: [0, 0] });
    // Subtle checkerboard interior fill
    for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d < R - 2.0 && ((x + y) & 1) === 0 && ((x & 1) === 0)) {
        b.put(x, y, { c: rampAt(rName, d > R * 0.55 ? mid : dark), h: 3.5, e: 0.45, n: [0, 0] });
      }
    }
    return b;
  },
});
