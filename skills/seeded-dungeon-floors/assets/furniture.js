// Copied from pixel-arpg-starter/src/art/pieces/dungeon/furniture.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf, bulge } from './pixelbuf.js';
import { rampAt } from './palette.js';
import { rand01, fbm } from './rng.js';

// Dungeon furniture: chest, sarcophagus, altar, statue and floor candles.
//
// Box forms (chest, sarcophagus, altar) paint their top face at one constant height (the box
// height), so derived normals face up there, and their front face at up(y), so it faces the
// viewer; neither gets bulge(). Round parts (the statue's limbs and helm) do. Light comes from
// the upper left: the normals already shade the right side, so painted tones only add lit
// edges and a one-step shade. Wood = earth, iron = stone, gold = ember 4/5, wax = bone.
// A contact shadow goes on empty pixels after the outline (as hero.figure does).

const REF = 'refs/locked/dungeon_furniture.png';
const VOID = () => rampAt('void', 0);

/** dark-stone ellipse under the base, on empty pixels only */
function groundShadow(b, cx, cy, rx, ry) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    if (dx * dx + dy * dy <= 1 && b.inside(x, y) && !b.covered(x, y)) b.put(x, y, { c: rampAt('stone', 0), h: 0, n: [0, 0] });
  }
}

/** stone tone stepped in clusters (fbm thresholded, so patches are several px across) */
const stoneAt = (s, x, y, t, scale = 3) => {
  const n = fbm(s, x, y, scale);
  return rampAt('stone', t + (n > 0.7 ? 1 : n < 0.26 ? -1 : 0));
};

/**
 * One candle, base at (x, base), `tall` px of wax, 2 px wide. Wax is lit on the left, a drip
 * runs down one side, the wick and flame sit on top. The flame is emissive with a flat normal.
 */
/** wax tones [top lit, top shade, body lit, body shade]: bright on the altar, old and dim on the floor */
const WAX = { bright: [rampAt('bone', 2), rampAt('bone', 1), rampAt('bone', 1), rampAt('bone', 0)], old: [rampAt('bone', 1), rampAt('bone', 0), rampAt('bone', 0), rampAt('stone', 4)] };

function candle(b, x, base, tall, lit, drip, floorH = 0, wax = WAX.bright) {
  const top = base - tall + 1;
  // explicit normals: a 2 px stick would otherwise bevel hard and its shaded column would fall
  // between the bone ramp's three steps once lit
  for (let y = top; y <= base; y++) {
    const h = floorH + base - y + 1;
    b.put(x, y, { c: wax[y === top ? 0 : 2], h, n: [-0.25, y === top ? -0.5 : 0.2] });
    b.put(x + 1, y, { c: wax[y === top ? 1 : 3], h, n: [0.2, y === top ? -0.5 : 0.2] });
  }
  if (drip >= 0 && top + drip <= base) b.put(x + 1, top + drip, { c: wax[2], h: floorH + base - top - drip + 1, n: [0.2, 0.2] });
  b.put(x, top - 1, { c: VOID(), h: floorH + tall + 1 });                                     // wick
  if (lit) candleFlame(b, x, top, tall, floorH);
}

/** a 1 px flame over the wick: pale core at the bottom, gold, then an orange tip on taller candles */
function candleFlame(b, x, top, tall, floorH = 0) {
  b.put(x, top - 2, { c: rampAt('ember', 6), h: floorH + tall + 2, e: 1, n: [0, 0] });
  b.put(x, top - 3, { c: rampAt('ember', 5), h: floorH + tall + 3, e: 1, n: [0, 0] });
  if (tall > 3) b.put(x, top - 4, { c: rampAt('ember', 4), h: floorH + tall + 4, e: 1, n: [0, 0] });
}

// ---- chest ------------------------------------------------------------------------------

registerArt({
  id: 'dungeon.chest',
  kind: 'prop',
  size: { w: 16, h: 17 },
  anchor: { x: 8, y: 14 },
  params: { open: false },
  variants: [{ open: false }, { open: true }],
  ref: REF,
  refRect: [192, 0, 112, 112],
  notes: 'Placeholder until the furniture sheet is locked. Match: lid dome against body height, strap width and spacing, lock plate size, how far the open lid leans back and how much gold shows.',
  light: (p) => (p.open ? { dx: 0, dy: -7, z: 10, radius: 40, color: 0xffc070, intensity: 0.8, flicker: 0.05 } : null),
  bake(p, rng) {
    const W = 16, BASE = 13, b = new PixelBuf(W, 16);
    const s = rng.next(), up = (y) => BASE - y, X0 = 1, X1 = 14, BODY = 8;
    const grain = (x, y) => (fbm(s ^ 0x2c, x * 0.5, y * 2, 3) < 0.25 ? -1 : 0);
    const STRAPS = [3, 11];
    const strap = (x) => STRAPS.find((sx) => x === sx || x === sx + 1);
    /** iron strap pixel: left column lit, right column shaded, a rivet glint where asked */
    const iron = (x, y, h, rivet) => ({ c: rampAt('stone', rivet ? 5 : STRAPS.includes(x) ? 3 : 2), h: h + 0.5 });

    // body: two horizontal planks, the top one in the lid's shadow
    for (let y = BODY; y <= BASE; y++) for (let x = X0; x <= X1; x++) {
      if (strap(x) !== undefined) { b.put(x, y, iron(x, y, up(y), y === BASE - 1 && STRAPS.includes(x))); continue; }
      const seam = y === 10 || y === BASE;
      const t = seam ? 1 : (y === BODY ? 1 : x === X0 ? 3 : 2) + grain(x, y);
      b.put(x, y, { c: rampAt('earth', Math.max(0, t)), h: up(y) });
    }

    if (!p.open) {
      // domed lid: rows 2-7; height rises to a crown then rolls toward the viewer
      const LH = [0, 0, 9.8, 10.6, 10.6, 10.1, 9.2, 7.6];
      const LT = [0, 0, 3, 4, 3, 3, 2, 1];
      for (let y = 2; y <= 7; y++) for (let x = X0; x <= X1; x++) {
        if (y === 2 && (x === X0 || x === X1)) continue;                 // rounded ends of the dome
        const h = LH[y];
        if (strap(x) !== undefined) { b.put(x, y, iron(x, y, h, y === 3 && STRAPS.includes(x))); continue; }
        const t = LT[y] + (x === X0 && y > 2 ? 1 : 0) - (x === X1 ? 1 : 0);
        b.put(x, y, { c: rampAt('earth', Math.max(0, Math.min(4, t + (y > 3 && y < 7 ? grain(x, y) : 0)))), h });
      }
      for (let x = X0; x <= X1; x++) if (strap(x) === undefined) b.put(x, 7, { c: rampAt('stone', x < 8 ? 3 : 2), h: LH[7] + 0.4 });   // iron rim on the lid's edge
      // gold lock plate straddling lid and body: lit top left, brown-gold shade bottom right, keyhole
      b.rect(6, 6, 4, 4, (x, y) => ({ c: x === 9 || y === 9 ? rampAt('earth', 3) : x === 6 && y === 6 ? rampAt('ember', 5) : rampAt('ember', 4), h: up(y) + 1.2 }));
      b.put(7, 7, { c: rampAt('ember', 5), h: up(7) + 1.2 });
      b.put(8, 8, { c: VOID(), h: up(8) + 0.6 });
    } else {
      // open: the box's inner walls and a heap of coins; the lid stands tilted back behind
      for (let y = 4; y <= 7; y++) for (let x = X0; x <= X1; x++) {
        const rim = x === X0 || x === X1 || y === 7;
        if (rim) { b.put(x, y, { c: rampAt('earth', y === 7 ? 4 : x === X0 ? 3 : 2), h: up(BODY) + 0.5 }); continue; }
        b.put(x, y, { c: y === 4 ? rampAt('earth', 0) : VOID(), h: 3 });
      }
      // coins: a low mound in gold, a few glints that glow faintly
      b.ellipse(8, 6.4, 3.8, 1.2, (x, y) => {
        const n = rand01(s, x, y), glint = n > 0.82;
        return { c: glint ? rampAt('ember', 5) : y === 6 ? rampAt('ember', 4) : rampAt('earth', 4), h: 5, e: glint ? 0.55 : 0 };
      });
      // lid, tipped back past upright: we see its dark inner face, the straps and the lit back edge
      for (let y = 0; y <= 3; y++) for (let x = X0; x <= X1; x++) {
        const h = up(BODY) + 2 + (3 - y) * 1.2;
        if (strap(x) !== undefined) { b.put(x, y, iron(x, y, h, false)); continue; }
        b.put(x, y, { c: rampAt('earth', y === 0 ? 3 : y === 3 ? 0 : 1 + grain(x, y)), h });
      }
    }
    // body hardware: iron corner caps
    for (const x of [X0, X1]) { b.put(x, BASE, { c: rampAt('stone', x === X0 ? 3 : 1), h: 0.5 }); b.put(x, BODY, { c: rampAt('stone', x === X0 ? 4 : 2), h: up(BODY) + 0.5 }); }

    b.deriveNormals({ strength: 0.9 });
    // one spare row on top, so the open lid's top edge keeps its outline
    const out = new PixelBuf(W, 17);
    out.blit(b, 0, 1);
    out.outline(VOID());
    groundShadow(out, 8, BASE + 2.2, 8, 1.6);
    return out;
  },
});

// ---- sarcophagus (2x1) ------------------------------------------------------------------

registerArt({
  id: 'dungeon.sarcophagus',
  kind: 'prop',
  size: { w: 34, h: 24 },
  anchor: { x: 17, y: 21 },
  params: { open: false },
  variants: [{ open: false }, { open: true }],
  ref: REF,
  refRect: [304, 0, 224, 160],
  notes: 'Placeholder until the furniture sheet is locked. Blocks a 2x1 footprint. Match: lid overhang and thickness, the effigy relief (head left, sword down the body), the carved front panels, how far the open lid slides and what shows inside.',
  bake(p, rng) {
    const W = 34, BASE = 21, b = new PixelBuf(W, 24);
    const s = rng.next(), up = (y) => BASE - y;
    const BX0 = 3, BX1 = 30, FTOP = 11, TOPH = 11;

    // plinth: a low step, its top edge lit
    for (let y = 19; y <= BASE; y++) for (let x = 2; x <= 31; x++) {
      const moss = fbm(s ^ 0x6d, x, y, 2) < 0.2 && (x < 8 || x > 25);
      b.put(x, y, { c: moss ? rampAt('moss', y === 19 ? 2 : 1) : y === 19 ? stoneAt(s, x, y, 4) : stoneAt(s, x, y, 2), h: up(y) });
    }
    // the box's front: three recessed panels, each with a shadowed top-left inner edge and a lit bottom-right lip
    const PANELS = [[5, 11], [13, 20], [22, 28]];
    for (let y = FTOP; y <= 18; y++) for (let x = BX0; x <= BX1; x++) {
      const pan = PANELS.find(([a, c]) => x >= a && x <= c) && y >= 13 && y <= 17;
      let c, h = up(y);
      if (pan) {
        const [a, cc] = PANELS.find(([q, r]) => x >= q && x <= r);
        c = y === 13 || x === a ? rampAt('stone', 1) : y === 17 || x === cc ? rampAt('stone', 4) : stoneAt(s, x, y, 2);
        h -= 0.7;
      } else c = x === BX0 ? stoneAt(s, x, y, 4) : y === FTOP ? rampAt('stone', 2) : stoneAt(s, x, y, 3);
      b.put(x, y, { c, h });
    }

    // lid in its own frame: lx along its length (0..LL), ld across its depth on the ground (0..LD).
    // The effigy is carved in that frame, so it turns with the lid when the lid is shoved aside.
    const LL = 30, LD = 12.4, GY = 0.55;
    const inEffigy = (lx, ld) => {
      const dy = ld - LD / 2;
      if (Math.hypot((lx - 5) / 2.1, dy / 3) < 1) return 'head';
      if (Math.abs(dy) < 0.9 && lx >= 9.5 && lx <= 24.5) return 'sword';
      if (lx >= 10 && lx <= 11 && Math.abs(dy) < 2.6) return 'sword';
      const bw = lx >= 7.4 && lx <= 26.6 ? 4.4 - Math.max(0, lx - 9) * 0.13 : 0;
      if (Math.abs(dy) < bw) return 'body';
      if (lx > 26.6 && lx <= 28 && Math.abs(dy) < 2.6 && Math.abs(dy) > 0.6) return 'body';   // feet
      return null;
    };
    // relief lit on its upper-left rim, a carved shadow groove below and to the right of it
    const lidTop = (lx, ld) => {
      const e = inEffigy(lx, ld), nb = inEffigy(lx - 0.9, ld - 1.8);
      if (e === 'sword') return { c: rampAt('stone', 6), rel: 2 };
      if (e) return { c: rampAt('stone', nb ? 4 : 5), rel: 1.4 };
      if (nb) return { c: rampAt('stone', 1), rel: -0.4 };
      if (lx < 1) return { c: rampAt('stone', 5), rel: 0 };
      if (ld < 1.4) return { c: rampAt('stone', 4), rel: 0 };
      if (lx > LL - 1) return { c: rampAt('stone', 2), rel: 0 };
      return { c: rampAt('stone', fbm(s ^ 0x1d, lx, ld, 6) > 0.72 ? 2 : 3), rel: 0 };
    };
    // the closed lid, forward-mapped from its own frame: a 2 px front edge (its thickness, lit
    // along the top), then the top face with the relief
    const paintLid = (ox, oy) => {
      for (let lx = 0; lx < LL; lx += 0.25) {
        const px = Math.floor(ox + lx), py = Math.floor(oy + (LD - 0.01) * GY);
        b.put(px, py + 1, { c: rampAt('stone', lx < 1.5 ? 5 : 4), h: TOPH });
        b.put(px, py + 2, { c: rampAt('stone', lx > LL - 1.5 ? 2 : 3), h: TOPH - 1 });
      }
      for (let lx = 0; lx < LL; lx += 0.25) for (let ld = 0; ld < LD; ld += 0.25) {
        const r = lidTop(lx, ld);
        b.put(Math.floor(ox + lx), Math.floor(oy + ld * GY), { c: r.c, h: TOPH + 1.5 + r.rel });
      }
    };

    if (!p.open) {
      paintLid(2, 1.4);
    } else {
      // the open box seen from above: lit wall tops around a dark hollow, a skeleton inside
      for (let y = 3; y <= 10; y++) for (let x = BX0; x <= BX1; x++) {
        const rim = y === 3 || y === 10 || x === BX0 || x === BX1;
        b.put(x, y, rim ? { c: rampAt('stone', y === 10 ? 5 : x === BX0 ? 4 : 3), h: TOPH } : { c: y === 4 ? rampAt('stone', 0) : VOID(), h: 3 });
      }
      // skull, then ribs and an arm bone, in bone tones; the sockets stay dark
      b.rect(5, 4, 3, 3, (x, y) => ({ c: rampAt('bone', y === 4 ? 2 : x === 7 ? 0 : 1), h: 6 - (y - 4) }));
      b.put(5, 5, { c: VOID(), h: 5 });
      b.put(7, 5, { c: VOID(), h: 5 });
      b.put(6, 7, { c: rampAt('bone', 0), h: 4 });
      b.line(9, 5, 16, 5, { c: rampAt('bone', 1), h: 4.4 });                       // spine
      for (const x of [10, 12, 14]) { b.put(x, 4, { c: rampAt('bone', 2), h: 4 }); b.put(x, 6, { c: rampAt('bone', 0), h: 4 }); }   // ribs
      b.line(17, 4, 19, 5, { c: rampAt('bone', 1), h: 4 });                         // pelvis and a thigh bone
      b.line(20, 5, 25, 5, { c: rampAt('bone', 0), h: 4 });
      b.put(26, 4, { c: rampAt('bone', 1), h: 4 });
      // the lid, shoved off the front: it leans on a slant against the box, right end propped on
      // the front rim, left end down on the floor, its carved face turned toward the viewer
      const RT = 9.6, SL = 0.16, FY = 0.6;
      for (let lx = 0; lx < LL; lx += 0.25) for (let ld = -1.6; ld < LD; ld += 0.25) {
        const x = Math.floor(2 + lx), y = Math.floor(RT + (LL - lx) * SL + ld * FY);
        const edge = ld < 0;
        const r = edge ? { c: rampAt('stone', lx < 1.5 ? 6 : 5), rel: 0 } : lidTop(lx, ld);
        b.put(x, y, { c: r.c, h: up(y) + 3 + r.rel * 0.6 });
      }
    }

    b.deriveNormals({ strength: 0.9 });
    b.outline(VOID());
    groundShadow(b, 17, BASE + 1.3, 16.5, 1.7);
    return b;
  },
});

// ---- altar (2x1) ------------------------------------------------------------------------

registerArt({
  id: 'dungeon.altar',
  kind: 'prop',
  size: { w: 34, h: 30 },
  anchor: { x: 17, y: 27 },
  params: { lit: true },
  variants: [{ lit: true }, { lit: false }],
  ref: REF,
  refRect: [528, 0, 224, 192],
  notes: 'Placeholder until the furniture sheet is locked. Blocks a 2x1 footprint. Match: slab overhang, block coursing, cloth width and fringe, the rune\'s shape and glow, candle count and heights.',
  // centred on the rune sewn on the hanging cloth
  light: (p) => (p.lit ? { dx: 0, dy: -9, z: 24, radius: 96, color: 0xb04fd0, intensity: 1.6, flicker: 0.1 } : null),
  bake(p, rng) {
    const W = 34, BASE = 26, b = new PixelBuf(W, 29);
    const s = rng.next(), up = (y) => BASE - y, TOPH = 14;

    // plinth step
    for (let y = 24; y <= BASE; y++) for (let x = 3; x <= 30; x++) b.put(x, y, { c: y === 24 ? stoneAt(s, x, y, 4) : stoneAt(s, x, y, 2), h: up(y) });
    // body: two courses of big ashlar blocks with darker joints
    for (let y = 14; y <= 23; y++) for (let x = 5; x <= 28; x++) {
      const course = y < 19 ? 0 : 1, off = course ? 6 : 0;
      const joint = y === 18 || y === 23 || ((x - 5 + off) % 12 === 11);
      const blk = Math.floor((x - 5 + off) / 12) + course * 5;
      const t = joint ? 1 : (rand01(s, blk, 2) < 0.5 ? 3 : 2) + (x === 5 ? 1 : 0);
      b.put(x, y, { c: joint ? rampAt('stone', 1) : stoneAt(s ^ blk, x, y, t), h: up(y) - (joint ? 0.5 : 0) });
    }
    // top slab: overhangs the body; front lip lit along its top, its top face flat
    for (let y = 12; y <= 13; y++) for (let x = 2; x <= 31; x++) b.put(x, y, { c: rampAt('stone', y === 12 ? 5 : 3), h: TOPH - (y - 12) });
    for (let y = 7; y <= 11; y++) for (let x = 2; x <= 31; x++) b.put(x, y, { c: x === 2 ? rampAt('stone', 5) : stoneAt(s, x, y, 4), h: TOPH + 0.5 });
    // the shadow the slab casts on the body's top row
    for (let x = 5; x <= 28; x++) b.put(x, 14, { c: rampAt('stone', 1), h: up(14) });

    // cloth: laid over the slab and hanging down the front, blood-red with bone fringe
    const CL = 11, CR = 22;
    for (let y = 7; y <= 22; y++) for (let x = CL; x <= CR; x++) {
      const onTop = y <= 11, lip = y === 12 || y === 13;
      const fold = !onTop && (x === 14 || x === 19);
      const t = onTop ? (y === 7 || x === CR ? 0 : 1) : lip ? (y === 12 ? 2 : 1) : fold ? 0 : x === CL ? 2 : x === CR ? 0 : 1;
      b.put(x, y, { c: rampAt('blood', t), h: onTop ? TOPH + 0.8 : up(y) + 0.8 + (fold ? -0.4 : 0) });
    }
    // gold border stitched along the hanging edges and fringe tassels at the bottom
    for (let y = 14; y <= 21; y++) { b.put(CL, y, { c: rampAt(y < 16 ? 'ember' : 'earth', 4), h: up(y) + 1 }); b.put(CR, y, { c: rampAt('earth', 3), h: up(y) + 1 }); }
    for (let x = CL; x <= CR; x++) {
      b.put(x, 22, { c: x < CL + 3 ? rampAt('ember', 4) : rampAt('earth', x === CR ? 3 : 4), h: up(22) + 1 });
      if ((x - CL) % 2 === 0) b.put(x, 23, { c: rampAt('bone', x < 17 ? 1 : 0), h: up(23) + 1 });
    }

    // rune sewn on the hanging cloth: a hex sigil (diamond, eye and down-stroke); glows when lit
    const RUNE = ['..#..', '.#.#.', '#.#.#', '.#.#.', '..#..', '..#..'];
    RUNE.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch !== '#') return;
      const x = 14 + i, y = 15 + j;
      b.put(x, y, p.lit
        ? { c: rampAt('hex', j === 2 && i === 2 ? 5 : 4), h: up(y) + 1, e: j === 2 && i === 2 ? 1 : 0.8, n: [0, 0] }
        : { c: rampAt('hex', 1), h: up(y) + 1 });
    }));

    // candles on the slab: two clusters at the ends, tallest at the back
    for (const [x, base, tall, drip] of [[4, 9, 6, 2], [7, 10, 4, 1], [24, 10, 4, -1], [27, 9, 6, 3], [29, 11, 3, 1]]) {
      candle(b, x, base, tall, p.lit, drip, TOPH);
    }
    // a skull offered on the cloth, its sockets lit violet when the rune burns
    b.rect(15, 7, 4, 3, (x, y) => ({ c: rampAt('bone', y === 7 ? 2 : x === 18 ? 0 : 1), h: TOPH + 3 - (y - 7) }));
    b.rect(16, 10, 2, 1, { c: rampAt('bone', 0), h: TOPH + 1 });
    for (const x of [15, 17]) b.put(x + (x === 15 ? 1 : 0), 8, p.lit ? { c: rampAt('hex', 4), h: TOPH + 2, e: 0.8, n: [0, 0] } : { c: VOID(), h: TOPH + 2 });

    b.deriveNormals({ strength: 0.9 });
    // one spare row on top, so the tallest flames keep their outline
    const out = new PixelBuf(W, 30);
    out.blit(b, 0, 1);
    out.outline(VOID());
    groundShadow(out, 17, BASE + 2.3, 15.5, 1.7);
    return out;
  },
});

// ---- statue -----------------------------------------------------------------------------

registerArt({
  id: 'dungeon.statue',
  kind: 'prop',
  size: { w: 16, h: 36 },
  anchor: { x: 8, y: 33 },
  params: { broken: false },
  variants: [{ broken: false }, { broken: true }],
  ref: REF,
  refRect: [752, 0, 112, 272],
  notes: 'Placeholder until the furniture sheet is locked. Same height as the pillar. Match: plinth proportions, helm shape, pauldrons, both hands on the pommel of a sword point-down, how the broken one reads (head and left arm gone, rubble at the foot).',
  bake(p, rng) {
    const W = 16, BASE = 33, b = new PixelBuf(W, 36);
    const s = rng.next(), up = (y) => BASE - y, PT = 28;
    // the figure is one stone a step lighter than the plinth, each part in flat tones (lit
    // left edge, shaded right edge) so the parts read by shape, not by texture
    const part = (x0, x1, t = 4) => (x, y, u) => ({ c: rampAt('stone', x === x0 ? t + 1 : x === x1 ? t - 1 : t), h: up(y) + bulge(u, (x1 - x0) / 2) });

    // plinth: flat top, a lit lip, a dark carved band, moss creeping up from the floor
    for (let y = PT; y <= BASE; y++) for (let x = 2; x <= 13; x++) {
      const top = y === PT;
      const t = top ? 3 : y === PT + 1 ? 4 : y === 31 ? 1 : x === 2 ? 3 : 2;
      const moss = y >= BASE - 1 && x < 7 && fbm(s ^ 0x6d, x, y, 3) < 0.45;
      b.put(x, y, { c: moss ? rampAt('moss', y === 33 ? 1 : 2) : stoneAt(s, x, y, t, 2.5), h: top ? up(PT + 1) + 0.5 : up(y) });
    }
    // legs (greaves) and sabatons
    b.rect(5, 22, 2, PT - 22, part(5, 6));
    b.rect(9, 22, 2, PT - 22, part(9, 10));
    b.rect(4, PT - 1, 3, 1, { c: rampAt('stone', 3), h: up(PT - 1) + 0.6 });
    b.rect(9, PT - 1, 3, 1, { c: rampAt('stone', 3), h: up(PT - 1) + 0.6 });
    // tassets: an armoured skirt in horizontal lames
    b.poly([[4.6, 18], [11.4, 18], [12, 22], [4, 22]], (x, y, u) => ({ c: rampAt('stone', (y & 1 ? 4 : 3) + (u < 0.2 ? 1 : 0) - (u > 0.85 ? 1 : 0)), h: up(y) + bulge(u, 3) }));
    // breastplate with a lit ridge, then the belt
    b.rect(5, 10, 6, 8, (x, y, u) => ({ c: rampAt('stone', x === 5 ? 5 : x === 7 ? 5 : x === 10 ? 3 : 4), h: up(y) + bulge(u, 3) }));
    for (let x = 5; x <= 10; x++) b.put(x, 17, { c: rampAt('stone', 2), h: up(17) + 1 });
    // sword point-down: the statue's brightest part, so it reads first
    for (let y = 18; y <= PT - 1; y++) { b.put(7, y, { c: rampAt('stone', y === PT - 1 ? 5 : 6), h: up(y) + 2.5 }); b.put(8, y, { c: rampAt('stone', 4), h: up(y) + 2.5 }); }
    b.rect(5, 17, 6, 1, (x) => ({ c: rampAt('stone', x === 5 ? 6 : x === 10 ? 4 : 5), h: up(17) + 3 }));
    b.put(7, 14, { c: rampAt('stone', 6), h: up(14) + 4 });     // pommel above the hands
    b.put(8, 14, { c: rampAt('stone', 4), h: up(14) + 4 });

    const arm = (side) => {
      // upper arm hanging free of the body (a gap shows between), forearm angled in to the pommel
      const ux = side < 0 ? 2 : 12, hx = side < 0 ? 5 : 9;
      b.rect(ux, 11, 2, 4, part(ux, ux + 1));
      b.rect(ux + (side < 0 ? 1 : -1), 15, 2, 1, { c: rampAt('stone', side < 0 ? 4 : 3), h: up(15) + 2 });
      b.rect(hx, 15, 2, 2, (x, y) => ({ c: rampAt('stone', y === 15 && side < 0 ? 5 : 4 - (side > 0 && x === hx + 1 ? 1 : 0)), h: up(15) + 3.5 }));   // gauntlet
      // pauldron: a rounded plate over the shoulder, lit on top
      b.ellipse(side < 0 ? 3.4 : 12.6, 10.4, 2.4, 1.7, (x, y, u, v) => ({ c: rampAt('stone', v < 0.4 ? 5 : side > 0 && u > 0.6 ? 3 : 4), h: up(10) + 1.5 + bulge(u, 1.5) }));
    };

    if (!p.broken) {
      arm(-1); arm(1);
      // great helm: a flat-topped bucket with a lit crown ridge, a dark eye slit and breathing holes
      b.rect(6, 3, 4, 6, (x, y, u) => ({ c: rampAt('stone', y === 3 ? 5 : x === 6 ? 5 : x === 9 ? 3 : 4), h: up(y) + bulge(u, 2) }));
      b.rect(7, 2, 2, 1, (x) => ({ c: rampAt('stone', x === 7 ? 6 : 5), h: up(2) + 1 }));
      for (let x = 6; x <= 9; x++) b.put(x, 5, { c: rampAt('stone', x === 9 ? 0 : 1), h: up(5) + 1 });
      b.put(8, 7, { c: rampAt('stone', 2), h: up(7) + 1 });
      b.rect(7, 9, 2, 1, { c: rampAt('stone', 2), h: up(9) });                        // gorget shadow under the helm
      // moss on the left pauldron, where damp gathers
      b.put(2, 10, { c: rampAt('moss', 2), h: up(10) + 1.5 });
      b.put(3, 10, { c: rampAt('moss', 3), h: up(10) + 1.5 });
      b.put(2, 11, { c: rampAt('moss', 1), h: up(11) + 1.5 });
    } else {
      arm(1);
      // the left shoulder sheared away: a raw diagonal break across the breastplate's corner
      b.poly([[4.6, 9.6], [6.6, 9.6], [5, 12.6]], () => null);
      for (const [x, y] of [[5, 10], [5, 11], [6, 10]]) b.clear(x, y);
      for (const [x, y] of [[5, 12], [6, 11], [7, 10]]) b.put(x, y, { c: rampAt('stone', 2), h: up(y) + 0.5, n: [-0.3, -0.4] });
      // neck stump, cut flat, darker on its broken face
      b.rect(7, 8, 3, 2, (x, y) => ({ c: rampAt('stone', y === 8 ? (x === 7 ? 3 : 2) : 4), h: up(y) + 0.5 }));
      // a crack down the breastplate
      for (const [x, y] of [[6, 12], [6, 13], [5, 14], [6, 15]]) b.put(x, y, { c: rampAt('stone', 1), h: up(y) + 0.5 });
      // rubble at the foot: chunks by the plinth, the fallen helm on its side at the right, the arm at the left
      for (const [cx, cy, r, t] of [[2.4, 33.6, 1.3, 3], [6.4, 34.3, 1, 3], [10.4, 34.4, 0.9, 2]]) {
        b.ellipse(cx, cy, r, r * 0.8, (x, y, u, v) => ({ c: rampAt('stone', t + (v < 0.45 ? 1 : 0)), h: 1 + r * (1 - v) }));
      }
      b.rect(1, 30, 2, 2, (x, y) => ({ c: rampAt('stone', y === 30 ? 5 : 3), h: 3 - (y - 30) }));                // the arm's pauldron
      b.rect(11, 31, 4, 3, (x, y) => ({ c: rampAt('stone', y === 31 ? 5 : x === 14 ? 3 : 4), h: 3.5 - (y - 31) }));   // helm on its side
      b.put(12, 32, { c: rampAt('stone', 1), h: 2.6 });
      b.put(13, 32, { c: rampAt('stone', 1), h: 2.6 });
    }

    b.deriveNormals({ strength: 0.9 });
    b.outline(VOID());
    groundShadow(b, 8, BASE + 1.1, 7.2, 1.5);
    return b;
  },
});

// ---- floor candles ----------------------------------------------------------------------

// Each candle has its own slot, so adding one (count 3 -> 4) never moves the others.
// Burnt down to stubs 2-3 px tall in old wax, with a 2 px flame: they stand in the fight area
// of shrines and crypts, so they must sit under the actors in value, not outshine them.
const CANDLE_SLOTS = [[4, 10, 3], [8, 9, 3], [1, 11, 2], [10, 12, 2], [6, 12, 2]];

/** a floor candle's flame: one gold pixel over the wick and an orange tip; only these two glow */
function stubFlame(b, x, top, tall) {
  b.put(x, top - 2, { c: rampAt('ember', 5), h: tall + 2, e: 1, n: [0, 0] });
  b.put(x, top - 3, { c: rampAt('ember', 3), h: tall + 3, e: 0.5, n: [0, 0] });
}

registerArt({
  id: 'dungeon.candles',
  kind: 'prop',
  size: { w: 16, h: 15 },
  anchor: { x: 8, y: 11 },
  params: { count: 3 },
  variants: [{ count: 2 }, { count: 3 }, { count: 4 }, { count: 5 }],
  ref: REF,
  refRect: [864, 0, 96, 96],
  notes: 'Placeholder until the furniture sheet is locked. Non-blocking floor dressing. Match: candle widths and spread of heights, wax drips and puddles, flame size.',
  light: () => ({ dx: 0, dy: -4, z: 10, radius: 44, color: 0xffb060, intensity: 0.8, flicker: 0.22 }),
  bake(p, rng) {
    const b = new PixelBuf(14, 14), s = rng.next();
    const n = Math.max(1, Math.min(CANDLE_SLOTS.length, p.count | 0));
    const placed = CANDLE_SLOTS.slice(0, n).map(([x, base, tall], i) => ({ x, base, tall: Math.max(2, tall + (rand01(s, i, 1) < 0.5 ? 0 : -1)), drip: Math.floor(rand01(s, i, 2) * 3) - 1 }));
    // wax puddles under each, flat on the floor
    for (const c of placed) for (let x = c.x - 1; x <= c.x + 1; x++) b.put(x, c.base + 1, { c: x < c.x ? rampAt('bone', 0) : rampAt('stone', 4), h: 0.4 });
    // back to front, so nearer candles overlap farther ones
    for (const c of [...placed].sort((a, q) => a.base - q.base)) candle(b, c.x, c.base, c.tall, false, c.drip, 0, WAX.old);
    b.deriveNormals({ strength: 0.8 });
    for (const c of placed) stubFlame(b, c.x, c.base - c.tall + 1, c.tall);
    // a spare column on the left and a spare row below, so every candle keeps its outline
    const out = new PixelBuf(16, 15);
    out.blit(b, 1, 0);
    out.outline(VOID());
    return out;
  },
});
