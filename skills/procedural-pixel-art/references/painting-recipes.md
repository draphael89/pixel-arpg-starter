# Painting recipes

Worked patterns using `assets/pixelbuf.js`. Each recipe gives the shape, the height, the
normals and the colours, because getting the lit result right depends on all four.

These helpers come up throughout:
- `up(y) = BASE - y` is the height above the base row;
- `stone(x, y, t)` picks `rampAt('stone', t ± noise)`;
- `s = rng.next()` seeds the per-pixel noise.

## Contents
1. Flagstone floor tile
2. Brick wall face
3. Wall top with trim
4. Stairwell going down
5. Moss overlay and cracks
6. Pedestal prop (brazier)
7. Flame
8. Clay urn
9. Fluted pillar, intact and broken
10. Rubble decal
11. Glowing runes
12. Character slice stack

## 1. Flagstone floor tile (16×16)
- **Base:** fill the whole tile with mortar: the void colour or the darkest stone, at height 0.
- **Slabs:** pick one layout of slab rectangles and leave 1 px gaps between them (row 7,
  column 7 or 9, for example).
  - Fill each slab at height 3, with its base tone chosen per slab (1 or 2).
  - Add texture by stepping ±1 ramp index where `fbm(s, x, y, 5)` is above 0.68 or below 0.3.
- **Normals:** `deriveNormals({ strength: 0.5, edgeDrop: 2 })` bevels each slab.
- **Variants:** use layouts such as one big slab, two stacked, four small, or two tall.
  Choose them per tile with `rand01(tileSeed, 1)`.

## 2. Brick wall face (16×16, upright, facing the viewer)
- **Courses:** 4 px tall. Bricks are 8 px long, offset 4 px on odd courses.
- **Mortar:** where `(y & 3) === 3` or `((x + offset) & 7) === 7`. Paint it one tone darker,
  at height `up - 1`.
- **Rows:** the top two rows are a pale lip (stone 5, then 4); the bottom row is a dark foot
  (stone 0).
- **Height and normals:** height is `TILE - y`, so it rises toward the top.
  `deriveNormals({ strength: 0.9, edgeDrop: 0 })` then makes the face point toward the viewer.
- **Brick tone:** per brick, from `rand01(s, brickIndex, course)`.

## 3. Wall top with trim (16×16)
- **Surface:** a dark, nearly flat top at height 18, stone 0 or 1 chosen by `fbm`.
- **Trim:** a 1 px lit line (stone 3 or 4) on each edge that touches open floor, with an
  explicit normal tilted toward that edge (`n: [0, -0.5]` for north).
- **Choosing the edges:** pass them as params from the level bake (`trim: 'new'`).

## 4. Stairwell going down (32×32, a 2×2 tile decal)
- **Rim:** at height 4.
- **Steps:** six steps, each 4 px deep, getting darker and lower toward the far (north) edge;
  the deepest steps are void.
- **Runes:** every third pixel around the rim, arcane ramp, emissive about 0.7.
- **Light:** a dim teal light at the centre (radius about 64) lets players find the exit.

## 5. Moss overlay and cracks
- **Moss:** after normals are derived, paint moss pixels where
  `fbm(s ^ k, x, y, 4) < amount × (edge ? 0.85 : 0.45)`.
  - This favours the grout and the edges.
  - Use moss ramp 1 or 2, at height 2.
  - Drive `amount` from large-scale noise across the level, so moss gathers in patches.
- **Crack:** a random walk from the top row down, stepping x by ±1 with p = 0.45. Paint it
  void at height 1, before deriving normals, so the edges bevel into it.

## 6. Pedestal prop (brazier, 16×24, base row 23)
- **Shapes:** a squat foot trapezoid, a 4 px column, a collar, then a bowl trapezoid that
  narrows downward. Each is painted with `h: up(y) + bulge(u, amp)` (amp 2, 1.8, 2 and 3), so
  the round parts shade like cylinders.
- **Rim:** an ellipse at constant height (`up(9)`), so it faces up.
- **Coals:** an ellipse inside the rim.
  - Lit: ember tones with emissive 0.4–0.7.
  - Unlit: earth tones with no emissive.
- **Order:** `deriveNormals({ strength: 0.9 })`, then the flame (recipe 7), then
  `outline(void)`.

## 7. Flame
- **Shape:** a teardrop polygon whose tip jitters by `rng.range(-0.6, 0.6)`.
- **Colour:** ember 4–5 on the outside and a pale core (ember 6) in the lower middle.
- **Light data:** emissive 1, normal `[0, 0]`, height above everything else.
- **Light:** the matching `light()` sits about 14 px above the anchor, at height (z) about 34.
  Give it a radius of 120–140 and a flicker of about 0.15.

## 8. Clay urn (12×14)
- **Belly:** an ellipse with `h = up(y) + bulge(u, 2.5)`, so it shades round like the pillar.
- **Neck and lip:** small rects; the opening is a void ellipse.
- **Glaze band:** one row of bone ramp across the belly.
- **Broken variant:** a flat base ellipse plus two shard polygons.

## 9. Fluted pillar (16×34)
- **Plinth:** 12×5 at the bottom.
- **Shaft:** 8 px wide, fluted by alternating tones every 3 columns, with height
  `up(y) + bulge(u, 3.5)` so the light picks out the left side by itself (don't also paint
  the left lighter, or it doubles up).
- **Plinth and capital:** `bulge(u, 2.5)` each.
- **Capital:** 12×3 on top.
- **Broken variant:**
  - Clear everything above a per-column jagged cut, `top + 3 + floor(rand·3)`.
  - Paint the cut line darker, with a normal tilted up.

## 10. Rubble decal (16×12, flat, baked into the floor layer)
- **Stones:** 3–6 small ellipses at random positions; radius 1.2–2.6, squashed to 0.75 in y.
- **Height:** `2 + r·(1 − v)`, so each stone domes.
- **Outline:** `outline(void, { sides: 'blr' })`. Ground decals keep their top edge open.

## 11. Glowing runes
- **Glyphs:** sparse pixels or short strokes on a surface, arcane ramp, emissive 0.6–0.8.
- **Light:** pair them with a weak coloured light of the same hue, so the glow lands on the
  surroundings.

## 12. Character slice stack
See `assets/example-figure.js`. Its skeleton:

```js
const fr = facingFrame(facing);                  // F, R unit vectors in ground space
const { R, F } = fr;                             // each is [x, y]
const project = (r, f, z) => ({ x: OX + R[0]*r + F[0]*f, y: OY + (R[1]*r + F[1]*f)*0.55 - z, depth: R[1]*r + F[1]*f });
solid(z0, z1, a(z), b(z), colourFn);             // for z in steps of 0.5: invert projection per pixel,
                                                 // inside ellipse (r/a)^2+(f/b)^2<=1 -> put {c, h:z, n: outward normal}
// order: feet and legs -> hands behind (depth<0) -> body -> hands in front -> head -> face details -> outline
```

- **Cloak:** flares toward the hem, with `a(z) = 3.6 + (15 − z)·0.17`.
- **Head:** an ellipsoid, `r(z) = 3.3·sqrt(1 − ((z − 18)/3.6)²)`.
- **Face:** a hood opening as a void patch on the front of the head (`f > 1.3`), with ember
  eye glints at emissive 1. Show the face only when the figure is turned toward the viewer
  (`F.y > −0.2`).
- **Walk:** frame `k` of 4 gives a stride of `cos(k/4·2π)·2.4` (feet ±, hands ∓), a bob of
  `|sin(k/4·2π)|·0.8`, and a foot lift of `max(0, side·sin(k/4·2π))·1.6`. All four frames
  then differ; with `sin` for the stride, frames 0 and 2 would be identical.
