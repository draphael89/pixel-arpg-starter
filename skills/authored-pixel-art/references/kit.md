# Kit reference

Everything in `assets/kit/`. The source is short (about 1,100 lines) and commented: open a
file when you need the detail.

Contents: coordinates, `palette.js`, `buf.js`, `rig/` (kit, shape, limb, chain, blade,
smear), tools, a minimal module.

## Coordinates

- **Local** coordinates, used by everything in `rig/`: x to the right, y down, (0, 0) at
  the ground point between the feet. A sole row is y = -1. A head 30 px up is y = -30.
- **Buffer** coordinates, used by `Buf` methods directly: (0, 0) is the top-left pixel.
  The ground point sits at `(buf.ox, buf.oy)`. Local (x, y) is buffer (ox + x, oy + y).
- `poly`, `shape` and `panel` take pixel-corner points: (0, 0) is the corner of a pixel.
  `stroke`, `put` and map stamps take pixels.

## palette.js

| Export | What it is |
|---|---|
| `DEF` (edit in the file) | `name: [[step, L, C, h], ...]` anchors per ramp |
| `R` | ramp name to id |
| `RAMP_NAMES`, `RAMP_LCH`, `RAMP_RGB` | names, and 8 steps per ramp id in OKLCH and RGB |
| `rgb(ramp, step)`, `css(ramp, step)` | a colour as bytes or a CSS string |
| `GROUNDS` | `{ floor, dark, light }`: the three grounds the sheets use |
| `RESERVED` | ramps that are signals, not materials |
| `rampReport()`, `lightness(ramp, step)` | ramp health, and L of one tone |
| `oklch`, `oklab`, `toOklab` | colour conversion |

## buf.js

`new Buf(w, h, ox, oy)` holds, per pixel: `ramp` (0 is empty), `step` 0 to 7, `n` (normal
id), `z` (height), `em` (glow 0 to 255), `part` (a tag you choose).

| Method | Use |
|---|---|
| `set(ramp, step, { n, z, em, part })` | set the pen |
| `px(x, y)`, `erase(x, y)`, `at(x, y)`, `stepAt(x, y)`, `nudge(x, y, d)` | single pixels |
| `hline`, `vline`, `rect(x, y, w, h)` | straight fills |
| `line(x0, y0, x1, y1)`, `path(pts)` | pixel lines with no doubled corners |
| `poly(pts)`, `ellipse(cx, cy, rx, ry)` | filled shapes |
| `span(pts, widths)` | a strip of varying width along a path |
| `Buf.curve(pts, closed, seg)` | smooth points through control points |
| `stamp(rows, legend, x, y, { mirror, shade })` | a typed map with its own legend |
| `blit(src, x, y, { mirror, shade, dz, under, remap })` | copy another buffer in |
| `mirror()`, `clone()`, `bounds()` | whole-buffer helpers |

Set `buf.clip = (x, y, i) => bool` to mask painting, and `buf.tag = 'smear'` or
`'shadow'` to keep a layer out of onion ghosts.

Finishing passes, each taking a buffer:

| Function | Effect |
|---|---|
| `fixOrphans(b, keep)` | single stray pixels take the colour around them |
| `fixSilhouette(b, { spurs, notches, keep })` | removes spurs, fills one-pixel notches |
| `seam(b, rank)` | darkens the rear part where two parts of one colour meet |
| `outline(b, { sides, step, ramp, skip })` | a selective outside edge. Rarely wanted: prefer `turnEdge` |
| `lint(b)` | the numbers in `seeing-and-judging.md` |

Also exported: `NORMALS`, `nid(x, y, z)`, `MIRROR_N`, `N_UP`, `N_SOUTH`, `N_BILL`.

## rig/kit.js

| Function | Use |
|---|---|
| `makeKit({ tones, shade, far, size })` | the figure's tone table: see `figures.md` |
| `layer(k)` | a new empty buffer of the kit's size |
| `tone(k, b, glyph, part, em)` | set the pen to a tone, returns the buffer |
| `put(k, b, glyph, x, y, part)` | one pixel, local coordinates |
| `checkMap(k, name, rows)` | validate a typed map at load |
| `stamp(k, b, rows, x, y, { mirror, far, part, swap, parts })` | paint a map with its top-left at local (x, y). `swap` replaces glyphs, `parts` gives glyphs their own part id |
| `over(k, dst, src, { seam })` | composite a layer, darkening the seam where one material meets itself |
| `rim(k, dst, src, glyph, sides)` | hard separation: pixels of dst touching src take a tone |
| `cast(k, dst, src, rows, skip)` | shadow under a part about to be laid on top |
| `turnEdge(k, b, parts, { below })` | the edge turned from the light takes the shade tone |
| `trim(b, parts, passes)` | remove spurs from the listed parts |
| `islands(b, min)` | erase detached specks |
| `declutter(k, b, { max, keep, passes })` | tiny clusters join a neighbour, except parts in `keep` |
| `clusters(b)` | label same-colour patches |
| `toneGaps(k)` | lightness gaps within each shade row |
| `NRM` | the plane normals `l`, `f`, `r`, `u` |

## rig/shape.js

| Function | Use |
|---|---|
| `poly(k, b, glyph, pts, part)` | hard polygon |
| `shape(k, b, glyph, pts, part)` | smooth outline. A point `[x, y, 1]` stays a hard corner |
| `stroke(k, b, glyph, pts, part, w)` | a pixel line through local pixels, `w` wide |
| `panel(k, b, { p, g, smooth, f }, part)` | cloth: outline `p` in tone `g`, with folds `f: [[tone, outline], ...]` clipped to it |

## rig/limb.js

`limb(k, b, pts, wl, wr, lit, shade, part, thr)`: a tapered limb along joints `pts`, with
half-widths left and right of the direction of travel, one per joint. Pixels on the side
away from the light take `shade` (pass `null` for one tone). `thr` is how far from the
centre line the shade begins.

## rig/chain.js

`chain(k, b, pts, { part, w0, w1, pitch, tuft, tones: { main, dark, tie } })`: a tapering
strand along control points, for braids, tails, ropes and ribbons, with a crease every
`pitch` pixels and a tuft at the end. `arcSamples(pts, ds)` gives evenly spaced points
along the same curve for your own use.

## rig/blade.js

Thin, straight things, re-drawn at each angle on clean slopes.

| Function | Use |
|---|---|
| `blade(k, b, x, y, deg, a, R, at, tones, part, sep)` | a tapering blade from `a` to `R` px along `deg`, widening at the distances `at = [a2, a3, a4]` from the point. `tones(left)` returns `[light, dark, run?]`. Returns `{ tip, ux, uy }` |
| `shaft(k, b, x, y, deg, a, b2, w, glyph, part)` | a handle or pole of constant width |
| `piece(k, b, x, y, deg, a, b2, width, tones, part)` | a free taper: `width(u)` and `tones(u)` along its length. Returns the tip pixel |
| `snapDeg(deg)`, `slopeOf(deg)`, `bladeTip(x, y, deg, R)` | the angle actually drawn, and where the point lands |

Angles are screen degrees with y down: 0 points right, 90 points down.

## rig/smear.js

Weapon arcs: see `animation.md`. `keys` is `[{ grip: [x, y], tip: [x, y] }, ...]` for the
cels the swing covers, oldest first. `dir` is +1 for clockwise on screen.

| Function | Use |
|---|---|
| `smear(k, b, keys, dir, stage, { w, teeth, tones, part, em })` | a toothed slash arc |
| `crescent(k, b, keys, dir, stage, { w, R, reach, tones, ... })` | a cleaner crescent with a wedge head |
| `sweep(keys, dir, n)` | the sampled path, for your own arcs |

Both default to the tones `['steel', 7]` and `['glim', 6]`. Pass `tones` if your palette
has no such ramps.

## Tools

```bash
node tools/palette.mjs <out.png>
node tools/sheet.mjs <module.js> <outPrefix> [--clips idle:S,E attack:E,S,N] [--k 5]
node tools/onion.mjs <module.js> <clip> <facing,facing> [--k 4] [--out prefix]
node tools/onion.mjs <module.js> --gate <prefix>
node tools/frames.mjs <module.js> <outDir> [--facings S,SE,E,NE,N] [--clips idle,attack]
```

- `sheet.mjs` uses the clip named `idle` (or the first clip) for the standing views. It
  also exports `flatten(layers)`, `strip(frames, k, bg, view)` and `stack(images)` for
  building your own sheets, and `groundLoss(buf)`, which returns `{ floor, dark, light }`:
  the percentage of the figure that fades into each ground at 1x (10 or less reads).
- A cel may carry `flash: true` (`{ hold: 50, flash: true }`) to mark the hurt's flash
  cel, so a game that flashes on hit itself can skip it.
- `onion.mjs --gate` writes the sheets with the contact shadow included.
- `frames.mjs` writes `<clip>-<facing>-<cel>.png` at 1x on a transparent canvas of one
  size, `holds.json` (`{ clip: [ms, ...] }`) and `frames.json` (canvas size and ground
  point).
- `png.mjs` exports `Img` (`new Img(w, h, bg)`, where a `null` background is transparent,
  `rect`, `buf(b, x, y, k, view)`, `save(path)`) and `encodePng`. Views: `albedo`,
  `value`, `normal`, `z`, `sil`, `em`, `part`.

## A minimal module

```js
import { makeKit, layer, stamp, checkMap, over, limb, turnEdge, trim, islands, declutter } from '../rig/index.js';

const K = makeKit({
  tones: { A: ['brass', 6, 'u'], a: ['brass', 4, 'f'], b: ['brass', 2, 'r'], e: ['deep', 1, 'f'] },
  shade: ['Aab'], far: { a: 'b' }, size: [64, 64, 32, 48],
});
const P = { body: 1, leg: 2, eye: 30 }, KEEP = new Set([P.eye]);
const BODY = { S: checkMap(K, 'BODY.S', ['.AAaa.', 'Aaeaeb', 'aaaabb', '.abbb.']) };
const STAND = { S: { body: [0, -9], legs: [[[-2, -5], [-3, -1]], [[2, -5], [3, -1]]] } };

function draw(p, view) {
  const b = layer(K);
  for (const pts of p.legs) { const t = layer(K); limb(K, t, pts, [1.4, 1], [1.4, 1], 'a', 'b', P.leg); over(K, b, t); }
  const t = layer(K); stamp(K, t, BODY[view], p.body[0] - 3, p.body[1], { part: P.body, parts: { e: P.eye } }); over(K, b, t, { seam: false });
  turnEdge(K, b, new Set([P.body])); trim(b, new Set([P.leg])); islands(b); declutter(K, b, { max: 1, keep: KEEP });
  return b;
}

export const id = 'bug', kit = K;
export const clips = { idle: { loop: true, cels: [{ hold: 120 }] } };
export function frame(clip, cel, facing) { return [draw(STAND.S, 'S')]; }
export function sockets() { return { head: [0, -9], feet: [[-3, -1], [3, -1]], tip: [0, -9] }; }
```

Grow it from there: one map and one pose per view, then clips.
