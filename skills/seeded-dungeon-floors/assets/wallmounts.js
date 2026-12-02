// Copied from pixel-arpg-starter/src/art/pieces/dungeon/wallmounts.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf, bulge } from './pixelbuf.js';
import { rampAt } from './palette.js';
import { rand01 } from './rng.js';

// Things hung on the upright face of a wall: the wall tile directly north of a floor tile,
// which tiles.js paints as brick courses with a 2 px lip on top and a dark foot row at y=15.
//
// Anchoring: the buffer's bottom row lines up with the wall's foot row. The game places the
// anchor (bottom centre) at world (tileX*16 + 8, tileY*16 + 15), tileY being the wall-face
// tile, so buffer row y sits (H - 1 - y) px above the floor. Height is painted as exactly
// that, like the wall face itself (whose height is its distance above the floor), so the
// lighting reads these as hanging on the wall at the right height. The face spans the bottom
// 16 rows; rows above that reach over the wall's lip onto the cap. Each piece paints into a
// working buffer and is then copied into one with a spare border, so the outline never clips.

const REF = 'refs/locked/dungeon_wallmounts.png';
const VOID = () => rampAt('void', 0);

// ---- torch ------------------------------------------------------------------------------

registerArt({
  id: 'dungeon.torch',
  kind: 'prop',
  size: { w: 10, h: 19 },
  anchor: { x: 5, y: 18 },
  params: { lit: true },
  variants: [{ lit: true }, { lit: false }],
  ref: REF,
  refRect: [0, 0, 80, 144],
  notes: 'Placeholder until the wallmounts sheet is locked. Hangs on a wall face; the bottom row is the wall foot. Match: plate and bracket size, how high the cup sits (about 8 px above the floor), the wrapped head, flame shape.',
  // flame centre about 14 px above the anchor; z is its height over the floor in light units
  // intensity 1.9 (was 2.4): at 2.4 the bricks round the torch blew out to cream
  light: (p) => (p.lit ? { dx: 0, dy: -14, z: 26, radius: 120, color: 0xffa44a, intensity: 1.9, flicker: 0.18 } : null),
  bake(p, rng) {
    const W = 10, H = 18, b = new PixelBuf(W, H);
    const up = (y) => H - 1 - y;

    // wall plate: a small iron plate with two rivets, lit down its left edge
    b.rect(3, 11, 4, 5, (x, y) => ({ c: rampAt('stone', y === 11 || x === 3 ? 3 : x === 6 ? 1 : 2), h: up(y) + 0.5 }));
    b.put(3, 12, { c: rampAt('stone', 5), h: up(12) + 1 });
    b.put(6, 14, { c: rampAt('stone', 3), h: up(14) + 1 });
    // torch shaft: wood, lit left, held out from the plate and through the ring
    b.rect(4, 8, 2, 7, (x, y, u) => ({ c: rampAt('earth', x === 4 ? 3 : 1), h: up(y) + 2 + bulge(u, 0.6) }));
    b.put(4, 14, { c: rampAt('earth', 2), h: up(14) + 2 });
    // the cup ring that holds it: lit top edge, a glint, the right side turned away
    b.rect(3, 9, 4, 1, (x) => ({ c: rampAt('stone', x === 3 ? 6 : x === 6 ? 2 : 4), h: up(9) + 2.6 }));
    b.rect(3, 10, 4, 1, (x) => ({ c: rampAt('stone', x === 6 ? 1 : 2), h: up(10) + 2.6 }));
    // head: pitch-soaked wrappings in diagonal bands
    b.rect(3, 5, 4, 4, (x, y, u) => {
      const band = (x + y) % 3 === 0;
      const t = (band ? 2 : 1) + (x === 3 ? 1 : 0) - (x === 6 ? 1 : 0) - (p.lit ? 0 : 1);
      return { c: rampAt('earth', Math.max(0, t)), h: up(y) + 2.4 + bulge(u, 1) };
    });
    if (!p.lit) for (let x = 3; x <= 6; x++) b.put(x, 5, { c: rampAt('stone', x === 3 ? 2 : 1), h: up(5) + 2.4 });   // cold ash

    b.deriveNormals({ strength: 0.9 });

    if (p.lit) {
      // the head's top smoulders under the flame
      for (let x = 3; x <= 6; x++) b.put(x, 6, { c: rampAt('ember', x === 6 ? 1 : 2), h: up(6) + 2.4, e: 0.45, n: [0, -0.3] });
      // flame: a teardrop with a pale core low in the middle, emissive with a flat normal
      const flick = rng.range(-0.5, 0.5);
      b.poly([[5 + flick, -0.4], [7.7, 3.4], [7.6, 5.2], [6.6, 6.4], [3.4, 6.4], [2.4, 5.2], [2.3, 3.4]], (x, y, u, v) => {
        const core = Math.abs(u - 0.5) < 0.26 && v > 0.5;
        const edge = Math.abs(u - 0.5) > 0.34 || v < 0.22;
        return { c: rampAt('ember', core ? 6 : edge ? 4 : 5), h: up(y) + 2, e: 1, n: [0, 0] };
      });
      b.put(3, 1, { c: rampAt('ember', 4), h: up(1) + 2, e: 1, n: [0, 0] });     // a tongue licking off to the side
    }
    // one spare row on top for the flame's outline; the bottom row stays the wall's foot
    const out = new PixelBuf(W, H + 1);
    out.blit(b, 0, 1);
    out.outline(VOID());
    return out;
  },
});

// ---- banner -----------------------------------------------------------------------------

// cloth tones per ramp: [shade, base, highlight]
const CLOTH = { blood: [0, 1, 2], hex: [1, 2, 3], arcane: [1, 2, 3] };
// emblems in bone: '#' bone, '+' lit bone, '-' bone shade, 'o' dark (socket, pupil)
const EMBLEM = {
  blood: ['.++#.', '+o#o-', '####-', '.#o#.', '.-.-.'],            // skull
  hex: ['..++..', '.+##-.', '+#oo#-', '.###-.', '..--..'],         // eye
  arcane: ['+....-', '##..--', '.##--.', '..#-..'],                // chevron
};

registerArt({
  id: 'dungeon.banner',
  kind: 'prop',
  size: { w: 14, h: 23 },
  anchor: { x: 7, y: 22 },
  params: { tone: 'blood', torn: false },
  variants: [
    { tone: 'blood', torn: false }, { tone: 'blood', torn: true },
    { tone: 'hex', torn: false }, { tone: 'hex', torn: true },
    { tone: 'arcane', torn: false }, { tone: 'arcane', torn: true },
  ],
  ref: REF,
  refRect: (p) => [80 + ['blood', 'hex', 'arcane'].indexOf(p.tone) * 64 + (p.torn ? 192 : 0), 0, 64, 176],
  notes: 'Placeholder until the wallmounts sheet is locked. Hangs on a wall face; the bottom row is the wall foot, the rod and cords reach over the lip. Match: rod length and finials, cloth width and length, the emblem per tone (skull on blood, eye on hex, chevron on arcane), the pointed hem with gold trim, how ragged the torn one is.',
  bake(p, rng) {
    const W = 12, H = 22, b = new PixelBuf(W, H);
    const s = rng.next(), up = (y) => H - 1 - y;
    const tone = CLOTH[p.tone] ? p.tone : 'blood';
    const [SH, BA, HI] = CLOTH[tone];
    const X0 = 2, X1 = 9, TOP = 5, HEM = 17;

    // the hem: a point in the middle when whole, a ragged per-column cut when torn
    const bottom = (x) => {
      if (!p.torn) return HEM + Math.max(0, 2 - Math.round(Math.abs(x + 0.5 - 6)));
      return 12 + Math.floor(rand01(s, x, 9) * 5) + (x === 6 ? -2 : 0);
    };
    const hole = (x, y) => p.torn && ((x === 7 && (y === 11 || y === 12)) || (x === 6 && y === 12));

    // cords up from the rod ends to a nail on the wall's lip
    b.line(1, 3, 5, 0, { c: rampAt('earth', 2), h: up(1) + 1 });
    b.line(10, 3, 6, 0, { c: rampAt('earth', 1), h: up(1) + 1 });
    b.rect(5, 0, 2, 1, (x) => ({ c: rampAt('stone', x === 5 ? 5 : 3), h: up(0) + 1 }));

    // cloth: vertical folds (height wave, so the normals ripple), rod shadow along the top
    for (let y = TOP; y <= HEM + 2; y++) for (let x = X0; x <= X1; x++) {
      const bot = bottom(x);
      if (y > bot || hole(x, y)) continue;
      const fold = x === 5 || x === 8;
      let t = x === X0 ? HI : x === X1 || fold ? SH : BA;
      if (y === TOP) t = SH;
      if (p.torn && y >= bot - 1) t = SH;                                             // frayed, darker edge
      const isTrim = !p.torn && y >= bot;
      const c = isTrim ? (x < 5 ? rampAt('ember', 4) : rampAt('earth', x < 8 ? 4 : 3)) : rampAt(tone, t);
      b.put(x, y, { c, h: up(y) + 1 + (fold ? -0.35 : 0.2) + (x === X0 ? -0.2 : 0) });
    }
    // gold trim along the sides when whole
    if (!p.torn) for (let y = TOP + 1; y <= HEM; y++) { b.put(X0, y, { c: y < TOP + 4 ? rampAt('ember', 4) : rampAt('earth', 4), h: up(y) + 0.9 }); b.put(X1, y, { c: rampAt('earth', 3), h: up(y) + 0.9 }); }
    // a diagonal tear and a hanging shred on the torn one
    if (p.torn) {
      for (const [x, y] of [[4, 13], [5, 14], [5, 15]]) if (b.covered(x, y)) b.clear(x, y);
      b.put(3, bottom(3) + 1, { c: rampAt(tone, SH), h: up(bottom(3) + 1) + 1 });
    }

    // emblem in bone, centred on the cloth
    const rows = EMBLEM[tone];
    const ex = Math.round(6 - rows[0].length / 2), ey = 8;
    rows.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch === '.') return;
      const x = ex + i, y = ey + j;
      if (!b.covered(x, y)) return;
      const c = ch === 'o' ? VOID() : rampAt('bone', ch === '+' ? 2 : ch === '-' ? 0 : 1);
      b.put(x, y, { c, h: up(y) + 1.3 });
    }));

    // rod: wood, lit on top, gold finials at each end
    for (let x = 1; x <= 10; x++) b.put(x, 4, { c: rampAt('earth', x <= 2 ? 4 : x >= 9 ? 2 : 3), h: up(4) + 2 });
    b.put(0, 4, { c: rampAt('ember', 5), h: up(4) + 2 });
    b.put(0, 3, { c: rampAt('ember', 4), h: up(3) + 2 });
    b.put(11, 4, { c: rampAt('ember', 4), h: up(4) + 2 });
    b.put(11, 3, { c: rampAt('earth', 4), h: up(3) + 2 });

    b.deriveNormals({ strength: 0.7 });
    // a spare column each side and a row on top, for the finials' and the nail's outline
    const out = new PixelBuf(W + 2, H + 1);
    out.blit(b, 1, 1);
    out.outline(VOID());
    return out;
  },
});
