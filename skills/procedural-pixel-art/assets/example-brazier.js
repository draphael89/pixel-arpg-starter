// Copied from pixel-arpg-starter/src/art/pieces/dungeon/brazier.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf, bulge } from './pixelbuf.js';
import { rampAt, ramp } from './palette.js';
import { rand01, fbm } from './rng.js';

// A stone fire bowl on a short pedestal. Height rises toward the top of the object
// (h = distance above its base), so derived normals face the viewer on the upright
// parts and face up on the bowl's rim and coals.

const W = 16, H = 24, BASE = 23;

registerArt({
  id: 'dungeon.brazier',
  kind: 'prop',
  size: { w: W, h: H },
  anchor: { x: 8, y: BASE },
  params: { lit: true },
  variants: [{ lit: true }, { lit: false }],
  ref: 'refs/locked/dungeon_props.png',
  refRect: [0, 0, 128, 192],
  notes: 'Placeholder until the dungeon props sheet is locked. Match: bowl silhouette, pedestal proportions, flame shape and how far the glow spills onto the rim.',
  // intensity 1.9 -> 2.85 (x1.5) after a blind side-by-side preferred the stronger light (low confidence)
  light: (p) => (p.lit ? { dx: 0, dy: -14, z: 34, radius: 136, color: 0xffa44a, intensity: 2.85, flicker: 0.16 } : null),
  bake(p, rng) {
    const b = new PixelBuf(W, H);
    const s = rng.next();
    // tone steps in small clusters, not single-pixel flecks
    const stone = (x, y, base) => {
      const n = fbm(s, x, y, 2);
      return rampAt('stone', base + (n < 0.32 ? -1 : n > 0.72 ? 1 : 0));
    };
    const up = (y) => (BASE - y) * 1.0;

    // pedestal foot: a squat trapezoid
    b.poly([[3, 19.5], [13, 19.5], [14, 24], [2, 24]], (x, y, u) => ({ c: stone(x, y, y > 21 ? 2 : 3), h: up(y) + bulge(u, 2) }));
    // column
    b.rect(6, 13, 4, 7, (x, y, u) => ({ c: stone(x, y, 3), h: up(y) + bulge(u, 1.8) }));
    // collar under the bowl
    b.rect(5, 13, 6, 1, (x, y, u) => ({ c: stone(x, y, 2), h: up(y) + bulge(u, 2) }));
    // bowl body: wide at the rim, narrowing to the collar
    b.poly([[1.5, 9.5], [14.5, 9.5], [11.5, 13.5], [4.5, 13.5]], (x, y, u) => ({ c: stone(x, y, y === 13 ? 2 : 3), h: up(y) + bulge(u, 3) }));
    // rim: a flat ellipse (constant height, so it faces up)
    b.ellipse(8, 9.5, 7, 2.2, (x, y) => ({ c: stone(x, y, 4), h: up(9) }));
    // coals inside the rim
    b.ellipse(8, 9.3, 5, 1.4, (x, y) => {
      const n = rand01(s ^ 0xc0a1, x, y);
      const hot = p.lit ? (n > 0.55 ? 3 : n > 0.25 ? 2 : 1) : (n > 0.7 ? 1 : 0);
      return { c: rampAt(p.lit ? 'ember' : 'earth', hot), h: up(9) + 1, e: p.lit ? 0.25 + 0.15 * hot : 0 };
    });

    b.deriveNormals({ strength: 0.9 });

    if (p.lit) {
      // flame: a teardrop with a hot core; fully emissive, so lighting never darkens it
      const flick = rng.range(-0.6, 0.6);
      b.poly([[8 + flick, 0.5], [11.5, 6], [11, 9], [5, 9], [4.5, 6]], (x, y, u, v) => {
        const core = Math.abs(u - 0.5) < 0.22 && v > 0.35;
        return { c: core ? ramp('ember', 1) : rampAt('ember', v < 0.35 ? 4 : 5 - (Math.abs(u - 0.5) > 0.3 ? 1 : 0)), h: up(y), e: 1, n: [0, 0] };
      });
      b.rect(7, 6, 2, 3, { c: rampAt('ember', 6), h: up(7), e: 1, n: [0, 0] });
    }

    b.outline(rampAt('void', 0));
    return b;
  },
});
