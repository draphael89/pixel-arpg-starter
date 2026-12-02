// Copied from pixel-arpg-starter/src/art/pieces/dungeon/props.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf, bulge } from './pixelbuf.js';
import { rampAt } from './palette.js';
import { rand01, fbm } from './rng.js';

// Standing props. Each paints height as distance above its own base, so derived normals
// face the viewer on upright surfaces and face up on tops. Round parts add bulge() across
// their width so their normals wrap from left to right like a real cylinder.

registerArt({
  id: 'dungeon.pillar',
  kind: 'prop',
  size: { w: 16, h: 34 },
  anchor: { x: 8, y: 33 },
  params: { broken: false },
  variants: [{ broken: false }, { broken: true }],
  ref: 'refs/locked/dungeon_props.png',
  refRect: [128, 0, 128, 272],
  notes: 'Placeholder until the dungeon props sheet is locked. Match: shaft width to height, capital and base profile, how the break reads.',
  bake(p, rng) {
    const W = 16, H = 34, BASE = 33, b = new PixelBuf(W, H);
    const s = rng.next(), up = (y) => BASE - y;
    const top = p.broken ? rng.int(12, 17) : 4;
    const stone = (x, y, t) => rampAt('stone', t + (fbm(s, x, y, 4) > 0.66 ? 1 : 0) - (fbm(s ^ 0x5a, x, y, 2) < 0.2 ? 1 : 0));   // dark flecks in small clusters
    // plinth
    b.rect(2, 29, 12, 5, (x, y, u) => ({ c: stone(x, y, y === 29 ? 4 : 3), h: up(y) + bulge(u, 2.5) }));
    // shaft with fluting: alternate tones in vertical bands
    b.rect(4, top + 3, 8, 29 - (top + 3), (x, y, u) => ({ c: stone(x, y, (x - 4) % 3 === 2 ? 2 : 3), h: up(y) + bulge(u, 3.5) }));
    if (p.broken) {
      // jagged top, darker where the stone sheared
      for (let x = 4; x < 12; x++) {
        const cut = top + 3 + Math.floor(rand01(s, x, 7) * 3);
        for (let y = top + 1; y < cut; y++) b.clear(x, y);
        b.put(x, cut, { c: rampAt('stone', 2), h: up(cut), n: [0, -0.3] });
      }
    } else {
      // capital
      b.rect(2, 1, 12, 3, (x, y, u) => ({ c: stone(x, y, y === 1 ? 5 : 4), h: up(y) + bulge(u, 2.5) }));
      b.rect(3, 4, 10, 2, (x, y, u) => ({ c: stone(x, y, 3), h: up(y) + bulge(u, 2.5) }));
    }
    b.deriveNormals({ strength: 0.9 });
    b.outline(rampAt('void', 0));
    return b;
  },
});

registerArt({
  id: 'dungeon.urn',
  kind: 'prop',
  size: { w: 12, h: 14 },
  anchor: { x: 6, y: 13 },
  params: { broken: false },
  variants: [{ broken: false }, { broken: true }],
  ref: 'refs/locked/dungeon_props.png',
  refRect: [256, 0, 96, 112],
  notes: 'Placeholder until the dungeon props sheet is locked. Match: belly shape, neck, glaze bands.',
  bake(p, rng) {
    const b = new PixelBuf(12, 14), s = rng.next(), up = (y) => 13 - y;
    if (p.broken) {
      b.ellipse(6, 10.5, 5, 2.5, (x, y) => ({ c: rampAt('earth', fbm(s ^ 0x3c, x, y, 2) < 0.45 ? 1 : 2), h: 2 }));
      b.poly([[2, 11], [5, 6], [7, 9], [6, 12]], (x, y) => ({ c: rampAt('earth', 3), h: up(y) }));
      b.poly([[8, 12], [10, 8], [11, 11]], (x, y) => ({ c: rampAt('earth', 2), h: up(y) }));
    } else {
      b.ellipse(6, 8.5, 5, 4.6, (x, y, u, v) => ({ c: rampAt('earth', v > 0.75 ? 1 : 2 + (Math.abs(v - 0.45) < 0.08 ? 1 : 0)), h: up(y) + bulge(u, 2.5) }));
      b.rect(4, 2, 4, 3, (x, y) => ({ c: rampAt('earth', 2), h: up(y) }));
      b.rect(3, 1, 6, 1, { c: rampAt('earth', 3), h: up(1) });
      b.ellipse(6, 1.5, 2, 0.6, { c: rampAt('void', 0), h: up(1) });
      // glaze band
      for (let x = 2; x < 11; x++) if (b.covered(x, 7)) b.put(x, 7, { c: rampAt('bone', rand01(s, x, 1) < 0.2 ? 0 : 1), h: up(7) });
    }
    b.deriveNormals({ strength: 0.9 });
    b.outline(rampAt('void', 0));
    return b;
  },
});

registerArt({
  id: 'dungeon.rubble',
  kind: 'decal',
  size: { w: 16, h: 12 },
  anchor: { x: 8, y: 11 },
  params: { count: 5 },
  variants: [{ count: 3 }, { count: 6 }],
  notes: 'Loose stones baked flat into the floor layer. Placeholder until locked: stone size spread and scatter density.',
  bake(p, rng) {
    const b = new PixelBuf(16, 12);
    for (let i = 0; i < p.count; i++) {
      const cx = rng.range(3, 13), cy = rng.range(3, 9), r = rng.range(1.2, 2.6), tone = rng.int(1, 3);
      b.ellipse(cx, cy, r, r * 0.75, (x, y, u, v) => ({ c: rampAt('stone', tone + (v < 0.4 ? 1 : 0)), h: 2 + r * (1 - v) }));
    }
    b.deriveNormals({ strength: 0.8 });
    b.outline(rampAt('void', 0), { sides: 'blr' });
    return b;
  },
});

// ---- Breakable wooden props -------------------------------------------------------------
// Wood is the earth ramp, iron bands the stone ramp. Light comes from the upper left: the
// normals already shade the right side, so the painted tones only add edge highlights and a
// one-step shade where a part turns away. Both variants of each piece sit on the same anchor,
// so breaking one swaps its sprite in place. A contact shadow is drawn after the outline, on
// empty pixels only (like hero.figure's).

/** dark-stone ellipse under the base, on empty pixels only (no outline, never covers the prop) */
function groundShadow(b, cx, cy, rx, ry) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    if (dx * dx + dy * dy <= 1 && b.inside(x, y) && !b.covered(x, y)) b.put(x, y, { c: rampAt('stone', 0), h: 0, n: [0, 0] });
  }
}

registerArt({
  id: 'dungeon.barrel',
  kind: 'prop',
  size: { w: 16, h: 19 },
  anchor: { x: 8, y: 15 },
  params: { broken: false },
  variants: [{ broken: false }, { broken: true }],
  ref: 'refs/locked/dungeon_furniture.png',
  refRect: [0, 0, 96, 128],
  notes: 'Placeholder until the furniture sheet is locked. Match: belly bulge against the lid width, hoop count and placement, stave count, how the burst staves splay and how much of the base ring survives.',
  bake(p, rng) {
    const W = 16, BASE = 15, b = new PixelBuf(W, 19);
    const s = rng.next(), up = (y) => BASE - y, CX = 8, TOP = 4;
    const halfW = (y) => 5 + Math.sin(Math.PI * Math.min(1, Math.max(0, (y - TOP) / (BASE - TOP)))) - (y === BASE ? 1 : 0);
    const STAVES = 7, staveOf = (ux) => Math.min(STAVES - 1, Math.floor(((Math.asin(Math.max(-1, Math.min(1, ux))) / Math.PI) + 0.5) * STAVES));
    const HOOPS = [6, 13];
    // one pixel of the barrel body: staves with dark seams, hoops in iron, the side away from the light one step down
    const body = (x, y) => {
      const hw = halfW(y), ux = (x + 0.5 - CX) / hw;
      if (Math.abs(ux) > 1) return null;
      const u = (ux + 1) / 2, h = up(y) + bulge(u, 3);
      if (HOOPS.includes(y)) {
        const t = ux < -0.62 ? 3 : ux < -0.2 ? 4 : ux > 0.55 ? 1 : 2;
        const glint = Math.abs(ux + 0.42) < 0.12;
        return { c: rampAt('stone', glint ? 6 : t), h: h + 0.6 };
      }
      const st = staveOf(ux), seam = staveOf((x + 1.5 - CX) / hw) !== st && ux < 0.9;
      let t = rand01(s, st, 1) < 0.4 ? 3 : 2;
      if (ux > 0.5) t--;
      else if (ux > -0.72 && ux < -0.3) t++;
      if (HOOPS.includes(y - 1)) t--;                                     // shadow under each hoop
      if (fbm(s ^ 0x77, x * 2, y * 0.5, 3) < 0.24) t--;                    // grain streaks, a few px long
      return { c: rampAt('earth', seam ? Math.min(t, 1) : t), h };
    };

    if (!p.broken) {
      for (let y = TOP; y <= BASE; y++) for (let x = 0; x < W; x++) { const q = body(x, y); if (q) b.put(x, y, q); }
      // lid: a flat ellipse (constant height, so it faces up), chime rim lit along the top left
      b.ellipse(CX, TOP + 0.2, 5.2, 2.3, (x, y, u, v) => {
        const d = Math.hypot(u * 2 - 1, v * 2 - 1);
        if (d > 0.62) return { c: rampAt('earth', u < 0.45 && v < 0.6 ? 4 : v > 0.6 ? 2 : 3), h: up(TOP) + 1 };
        return { c: rampAt('earth', y === TOP ? 1 : 2), h: up(TOP) + 0.6 };
      });
      b.deriveNormals({ strength: 0.9 });
      b.outline(rampAt('void', 0));
      groundShadow(b, CX, BASE + 1.3, 6.4, 1.6);
      return b;
    }

    // broken: the bottom ring of staves with the dark hollow inside, two front staves still
    // standing to splintered points, two burst outward and one flat on the floor
    const RIM = 11;
    for (let y = RIM; y <= BASE; y++) for (let x = 0; x < W; x++) { const q = body(x, y); if (q) b.put(x, y, q); }
    // the rim seen from above: back staves' inner face, then the hollow, the cut edge lit
    b.ellipse(CX, RIM + 0.4, 5.6, 2.1, (x, y, u, v) => {
      const d = Math.hypot(u * 2 - 1, v * 2 - 1);
      if (d > 0.72) return { c: rampAt('earth', v > 0.5 ? 3 : u < 0.4 ? 3 : 2), h: up(RIM) + 0.5 };
      return { c: v < 0.42 ? rampAt('earth', 0) : rampAt('void', 0), h: up(RIM) - 2 };
    });
    // two front staves still standing, snapped to splintered points, in front of the hollow
    for (const [x0, top] of [[4, 7], [5, 8], [10, 9], [11, 10]]) {
      for (let y = top; y <= RIM + 1; y++) { const q = body(x0, y); if (q) b.put(x0, y, y === top ? { ...q, c: rampAt('earth', 4) } : q); }
    }
    // a stave burst outward to the right, leaning away, a hoop fragment still nailed on
    b.poly([[12.6, 15.4], [14.8, 15.4], [15, 10.6], [14.4, 8.2], [13.4, 10.8]], (x, y, u) => ({ c: rampAt('earth', y < 10 ? 4 : u < 0.5 ? 3 : 1), h: up(y) * 0.7 }));
    b.put(13, 12, { c: rampAt('stone', 4), h: 3 });
    b.put(14, 12, { c: rampAt('stone', 2), h: 3 });
    // another flung out flat onto the floor at the front left
    b.poly([[1, 15.8], [1.8, 14.4], [6.6, 16.4], [5.8, 17.8]], (x, y, u, v) => ({ c: rampAt('earth', v < 0.45 ? 3 : 2), h: 1.2 }));
    b.put(2, 15, { c: rampAt('earth', 4), h: 1.4 });
    b.put(3, 16, { c: rampAt('stone', 3), h: 1.4 });
    b.deriveNormals({ strength: 0.9 });
    b.outline(rampAt('void', 0));
    // spilled wine pooling out in front, flat and unoutlined, with one lit lick
    b.ellipse(10, 17.3, 5.2, 1.5, (x, y) => (b.covered(x, y) ? null : { c: rampAt('blood', (x === 8 || x === 9) && y === 17 ? 1 : 0), h: 0.2, n: [0, 0] }));
    groundShadow(b, CX, BASE + 1.2, 6.8, 1.5);
    return b;
  },
});

registerArt({
  id: 'dungeon.crate',
  kind: 'prop',
  size: { w: 16, h: 17 },
  anchor: { x: 8, y: 14 },
  params: { broken: false },
  variants: [{ broken: false }, { broken: true }],
  ref: 'refs/locked/dungeon_furniture.png',
  refRect: [96, 0, 96, 128],
  notes: 'Placeholder until the furniture sheet is locked. Match: how much top shows against the front, frame and brace widths, corner irons, how the collapsed planks pile.',
  bake(p, rng) {
    const W = 16, BASE = 14, b = new PixelBuf(W, 17);
    const s = rng.next(), up = (y) => BASE - y, TOPH = 10, X0 = 1, X1 = 14, FY = 5;
    const grain = (x, y) => (fbm(s ^ 0x2c, x * 0.5, y * 2, 3) < 0.25 ? -1 : 0);   // streaks run along each plank
    const front = (x, y) => {
      const post = x <= X0 + 1 || x >= X1 - 1, rail = y === FY || y >= BASE - 1;
      if (post || rail) {
        // the frame stands proud of the panel; the right post turns from the light
        const t = x === X0 ? 4 : x === X1 ? 2 : y === FY ? 4 : 3;
        return { c: rampAt('earth', t + (t < 4 ? grain(x, y) : 0)), h: up(y) + 0.6 };
      }
      const seam = y === 8 || y === 11;
      const plank = y < 8 ? 0 : y < 11 ? 1 : 2;
      const t = seam ? 0 : (rand01(s, plank, 5) < 0.5 ? 2 : 1) + (y === FY + 1 ? -1 : 0) + grain(x, y);
      return { c: rampAt('earth', Math.max(0, t)), h: up(y) - 0.4 };
    };

    if (!p.broken) {
      for (let y = FY; y <= BASE; y++) for (let x = X0; x <= X1; x++) b.put(x, y, front(x, y));
      // diagonal brace, bottom left to top right: 2 px wide per row, lit left pixel, shade cast to its right
      for (let y = FY + 1; y <= BASE - 2; y++) {
        const x = Math.round(X0 + 2 + ((BASE - 2 - y) * (X1 - X0 - 5)) / (BASE - 2 - (FY + 1)));
        b.put(x, y, { c: rampAt('earth', 4), h: up(y) + 0.8 });
        b.put(x + 1, y, { c: rampAt('earth', 3), h: up(y) + 0.8 });
        if (x + 2 <= X1 - 2) b.put(x + 2, y, { c: rampAt('earth', 0), h: up(y) - 0.4 });
      }
      // top: planks running front to back, seams between them, a lit front edge
      for (let y = 1; y < FY; y++) for (let x = X0; x <= X1; x++) {
        const seam = x === 5 || x === 10;
        const t = y === FY - 1 ? 4 : seam ? 1 : (y === 1 ? 2 : 3) + grain(x, y);
        b.put(x, y, { c: rampAt('earth', t), h: TOPH });
      }
      // iron corner brackets with a rivet glint on the lit ones
      for (const [cx, cy, glint] of [[X0, FY, true], [X1 - 1, FY, false], [X0, BASE - 1, false], [X1 - 1, BASE - 1, false]]) {
        b.rect(cx, cy, 2, 2, (x, y) => ({ c: rampAt('stone', glint && x === cx && y === cy ? 5 : x === X1 ? 1 : 2), h: up(y) + 1 }));
      }
      b.put(X0 + 1, 2, { c: rampAt('stone', 4), h: TOPH });
      b.put(X1 - 1, 2, { c: rampAt('stone', 3), h: TOPH });
      b.deriveNormals({ strength: 0.9 });
      b.outline(rampAt('void', 0));
      groundShadow(b, 8, BASE + 1.2, 8, 1.6);
      return b;
    }

    // broken: the bottom rail and two snapped posts still stand around a dark, empty inside;
    // the brace has torn loose and leans across, other planks lie where they fell
    const postTop = (x) => (x === X0 ? 7 : x === X0 + 1 ? 8 : x === X1 ? 11 : x === X1 - 1 ? 10 : 99);
    for (let y = 7; y <= BASE; y++) for (let x = X0; x <= X1; x++) {
      if (y >= BASE - 1 || y >= postTop(x)) b.put(x, y, y === postTop(x) ? { ...front(x, y), c: rampAt('earth', 4) } : front(x, y));
    }
    b.rect(X0 + 2, 10, X1 - X0 - 3, 3, (x, y) => ({ c: rampAt(y === 10 ? 'earth' : 'void', 0), h: 1 }));
    // the brace, torn loose: one end still on the rail at the right, the other propped on the left post
    for (let x = X0 + 1; x <= X1 - 1; x++) {
      const y = Math.round(8 + ((x - (X0 + 1)) * 4) / (X1 - X0 - 2));
      b.put(x, y, { c: rampAt('earth', 4), h: up(y) + 1 });
      b.put(x, y + 1, { c: rampAt('earth', x > 10 ? 2 : 3), h: up(y) + 0.5 });
    }
    // a plank flat on the floor in front
    b.poly([[1, 15.2], [7.5, 14.6], [7.6, 15.8], [1.2, 16.4]], (x, y, u, v) => ({ c: rampAt('earth', v < 0.4 ? 3 : 2), h: 1 }));
    // iron corner brackets still on the rail, a bent nail on the left post
    for (const cx of [X0, X1 - 1]) b.rect(cx, BASE - 1, 2, 2, (x, y) => ({ c: rampAt('stone', x === X1 ? 1 : x === X0 && y === BASE - 1 ? 4 : 2), h: up(y) + 1 }));
    b.put(X0 + 1, 9, { c: rampAt('stone', 4), h: up(9) + 1 });
    // loose straw packing spilling out over the rail
    for (const [x, y] of [[11, 12], [12, 12], [10, 13], [5, 11]]) b.put(x, y, { c: rampAt('bone', 0), h: 2 });
    b.deriveNormals({ strength: 0.9 });
    b.outline(rampAt('void', 0));
    groundShadow(b, 8, BASE + 1.2, 8, 1.5);
    return b;
  },
});
