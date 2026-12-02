---
name: procedural-pixel-art
description: Paint game pixel art in code (tiles, props, characters, effects) as pixel buffers that carry colour, height, glow and surface normals for lighting, with every facing and variant from one seeded definition. Use this whenever you need to create, fix or restyle any code-drawn game art (a "no sprites" game, a procedural prop or tile, a character drawn in 8 directions, a painter that should match a reference image), or when art painted in code looks flat, noisy, mis-lit or wrong-sized, even if the user only says "make a chest", "draw an enemy" or "the wall looks off" about a game whose art is drawn in code.
---

# Procedural pixel art

Each piece of art is a function `bake(params, rng) -> PixelBuf`. Code instead of image files
gives every pixel the data a lighting pass needs, makes every facing and variant free, and
keeps a seed reproducible to the byte. The function paints what a locked reference image
shows (see `reference-art-loop` for references and judging).

`assets/` holds a tested, dependency-free implementation, kept in sync with
https://github.com/draphael89/pixel-arpg-starter; copy it into the project.

| File | What it is |
|---|---|
| `pixelbuf.js` | The buffer, its painting tools, and `bulge()` for round parts |
| `rng.js` | Seeded RNG, hashes, value noise |
| `palette.js` | Palette ramps, OKLab lookup table, snap |
| `registry.js` | Registers pieces and bakes them with the right seed |
| `preview.js` | CPU renders of each channel, plus lit and snapped previews |
| `png.mjs` | A dependency-free PNG encoder and decoder, for writing previews |
| `example-brazier.js` | A complete prop |
| `example-figure.js` | A character drawn in all 8 facings from one definition |
| `creature.js` | A 3D creature kit for characters with many poses. Parts are ellipsoids, sphere-chain limbs and 1 px segments, ray-cast into a z-buffer, so overlaps are right in every facing and a part in front darkens the edge behind it. The starter's skeleton, hexer, gnawer and brute use it. |

All of these are DOM-free on purpose: the same painter runs in the page, in a bake worker and
in Node tools.

## The locked practice: judge the read at 1× in albedo before you touch light

When a piece doesn't read in the game, the cause is one of three faults, and each lives in a
different layer. Lighting, the palette snap and dither can hide all three or fake any of
them. So find out which one you have before you change anything.

**Symptom.** At game scale the piece doesn't read. Its parts merge into a blob, a creature
doesn't look like what it is, or a walk doesn't look like walking.

**The cheapest observation.** Render three things at 1× (no upscale), on the colour of the
floor it will stand on, and look at them together:
1. `renderPreview(buf, 'albedo')` for every facing;
2. `renderPreview(buf, 'snapped')` for the same facings, or the piece in a captured frame;
3. one facing's walk frames in a row, each frame shifted sideways by the distance the body
   travels in one frame, so the strip shows the feet in world space.

For each part that has to read (head, torso, legs, held item, the feature that says what it
is), ask two questions: can you point to it in the albedo? Can you point to it in the
snapped render? In the walk strip, ask: does each foot land and then stay at the same world
position while it carries the body? A 4× copy helps you count pixels, but judge at 1×.
Detail that needs the zoom doesn't exist for the player. (The shifted strip is a suggested
observation; no blind round has tested it yet.)

**The correction depends on what you saw.**

| What you saw | Where the fault is | Change this | Leave this alone |
|---|---|---|---|
| Parts merge **in albedo** | the painting: values, proportions, pose | values, proportions or pose (list below) | light, dither, palette mapping: they can't separate what the albedo merged |
| Parts read in albedo but merge **in the snapped frame** | the light or the palette mapping | normals, ramp steps, dither (list below) | the albedo, which already works |
| Each still reads, but **the feet slide or the wrong foot lifts** in the shifted strip | timing and contact | which foot is planted on each frame, stride length against speed, holds (list below) | the albedo and the light |

Parts merge in albedo:
- Give head, torso, legs and any held item their own ramp, or keep them at least two ramp
  steps apart where they meet. One garment can share a ramp: `example-figure.js`'s hood and
  cloak are one cloth, and its dark face opening separates head from body instead.
- Make legs and feet contrast with the floor they stand on.
- Make limbs and ears at least 2 px thick. Only thin held things, such as a spear shaft,
  stay 1 px.
- Separate the feet clearly at the ends of the stride: a few pixels, not one. A walk whose
  legs merge in every still fails here, not in timing.
- If the creature doesn't say what it is in albedo, look at its identity colour against its
  clothing and at its signature feature from behind. The goblin case shows a creature that
  lost on exactly this; the fix the judges suggested (a saturated colour, big ears from
  every facing) is still untested.
- Outline the silhouette, not the inside. Keep the near-black `outline()` on the outer edge.
  Where parts overlap inside the sprite (an arm over the body), separate them with a shade
  one or two steps darker than the part, not black.
- Draw accents (eyes, mouths, inner ears, gems, wounds) only on facings where they face the
  viewer. Check every back facing for stray accent colours.
- If the pose hides a part (a spear across the face), change the pose, not the colours.

Parts read in albedo but merge once lit and snapped:
- Smooth the normals across each part. Neighbouring pixels whose normals differ are lit
  differently, snap to different colours, and read as mottling.
- Give the material its own ramp with enough steps (see "Pick colours from palette ramps"
  below), so lit values don't fall between distant entries.
- Reduce dither. Dither settings are a look decision for the whole frame: make it with a
  blind A/B in `pixel-lighting-pipeline`, not on this one piece.

Each still reads, but the contact doesn't:
- Check which foot is planted on each frame. The planted foot stays still on the ground
  while the body passes over it; the lifted foot is the one swinging forward. The starter's
  hero once lifted the planted foot instead.
- Match the stride to the movement speed, so the planted foot doesn't slide.
- Then look at frame timing, such as holding the contact frame longer, before you add frames.
- A ground shadow, a dark ellipse under the feet, helps a step read as landing. A blind A/B
  of the starter's hero preferred it (its confidence wasn't recorded). `example-figure.js`
  draws it after the outline pass, only on empty pixels, so it gets no outline and never
  covers the figure. Leave two spare rows below the feet for it.

**The failure its eval must catch.** An agent that fixes the wrong layer: one that tunes
light or dither for a creature whose parts already merge in albedo, repaints a piece whose
albedo already reads, or adds frames to a walk whose contact is wrong. A good case hands over
a piece with exactly one of the three faults. It checks that the change lands in the matching
layer, and that the albedo, snapped and walk-strip renders were made and looked at. The
shipped `goblin-eight-facings` case checks structure (facings, hands, channels), not this
split.

**Worked case:** `references/goblin-case.md` traces a goblin through three blind rounds:
what each judge saw, which layer each fault most likely sat in, the sizes involved, and what
is still untested. Read it before you paint a creature, or when a judge says a character "reads as a
blob" or doesn't look like what it is.

## The pixel contract

Every pixel has two RGBA8 values:
- **colour:** RGB albedo, and A for coverage (0 empty, 255 solid);
- **data:** R height (0–255, roughly pixels above the floor), G emissive (0–255), B normal x,
  A normal y (128 = flat; x points right, y down the screen, z out of the floor).

Why each channel exists:
- **Height:** normals are derived from it, and later shadows and sun passes can use it.
- **Emissive:** marks pixels that glow regardless of the lights (flames, runes, eyes).
- **Normal:** decides which way a pixel faces, so point lights shade it.

Without these the lighting pass has nothing to work with, and the art looks flat once lit.

## Registering a piece

```js
registerArt({
  id: 'dungeon.brazier',             // family.name; also seeds the RNG
  kind: 'prop',                       // 'tile' | 'prop' | 'actor' | 'decal' | 'fixture'
  size: { w: 16, h: 24 },             // nominal; for gallery layout
  anchor: { x: 8, y: 23 },            // the base point: placement and y-sorting use it
  params: { lit: true },              // defaults
  variants: [{ lit: true }, { lit: false }],        // what the gallery and contact sheets show
  ref: 'refs/locked/dungeon_props.png', refRect: [x, y, w, h],   // the crop it must match
  notes: 'Match: bowl silhouette, flame shape, how far the glow spills onto the rim.',
  light: (p) => p.lit ? { dx: 0, dy: -14, z: 34, radius: 136, color: 0xffa44a, intensity: 2.85, flicker: 0.16 } : null,
  bake(p, rng) { const b = new PixelBuf(16, 24); /* paint */ return b; },
});
```

Seed every piece from a hash of its id combined with the caller's seed
(`hashInts(hashString(id), seed)`), never from its position in a list. Otherwise
adding one piece silently changes every piece after it. (Emberwick hashes each prop's
position, or a room's id; its only order-dependent seeds are inside one material's run.)
`bakeArt(id, params, seed)` in `registry.js` already does this.

## Painting conventions, and why

- **Height is the distance above the piece's own base.** On an upright part, height rises
  toward the top of the sprite, so derived normals face the viewer; on a lid or rim, height
  is constant, so it faces up. That single rule gives correct three-quarter-view shading
  without hand-painting normals.
- **Round parts need a sideways bulge.** Height alone makes a column face the viewer from
  edge to edge, so a cylinder reads as a slab. Add `bulge(u, amp)` (in `pixelbuf.js`;
  `amp` ≈ half the part's width) across each round part's width:
  `h: up(y) + bulge(u, 3.5)`. Normals then wrap from facing left to facing right, and the
  key light picks out one side. This applies to columns, pots, barrels, bowls, limbs and
  tree trunks. Leave flat-faced parts (crates, bricks, tops) without it.
- **Call `deriveNormals({ strength })` after painting the solid shapes.** Use 0.5 for floors
  and about 0.9 for upright props. It bevels silhouette edges outward.
- **Set explicit normals with `n: [x, y]` only where you want control:**
  - flames and glow, with `n: [0, 0]`;
  - flat wall faces;
  - trim lines.
- **Use emissive only for things that light themselves.** Emissive adds light on top of the
  ambient and point lights a pixel already gets (`L = ambient + e·k + Σ lights` in the light
  pass); it doesn't replace them. A large or too-strong emissive area flattens the shading
  under it and reads as a hole in the lighting.
- **Pick colours from palette ramps** (`ramp('stone', t)`, `rampAt('ember', i)`), never raw
  hex. The palette snap pulls everything back to the palette anyway; painting off-palette
  only adds dither noise.
  - Texture comes from stepping one ramp index up or down **in clusters**: threshold `fbm`
    so patches are 3 px or more across, or pick one tone per brick or slab with
    `rand01(seed, brickIndex)`. Avoid stepping by `rand01` per pixel: single-pixel flecks
    read as noise at 1×, before lighting and dither add their own.
  - **If the palette has no ramp for a material (iron, skin, foliage), add one** of 4–6
    steps, dark to light. Don't borrow another material's ramp.
    - With too few steps, lit colours fall between distant entries. They then snap to an
      unrelated ramp and the shaded side speckles grey or olive.
    - This happened: expanding the teal ramp from 3 steps to 6 removed the speckle on the
      hero's cloak, and a blind judge preferred it with high confidence.
    - Keep the old colours at their positions and remap the indices painters use.
- **Finish with `outline(voidColour)`.** For ground decals, pass `sides: 'blr'` so the top
  edge stays open.
- **Take every random choice from `rng`** or from `rand01` / `fbm` seeded with
  `rng.next()`. `Math.random` makes captures and checks meaningless.

## Recipes

`references/painting-recipes.md` has worked recipes:
- tiles: flagstone floor, brick wall face, wall top with trim, stairwell;
- details: moss overlay, cracks;
- props: a pedestal prop, a clay urn, a fluted pillar with a broken variant;
- effects: flames and glowing runes;
- the character technique, in full.

Read the recipe closest to what you're painting before you start.

### Tiles that grid cleanly

- Put mortar or grout on only two edges (top and left), so neighbouring tiles join without
  doubled lines.
- Separate multi-slab layouts by a 1 px gap. Slabs that touch merge into one, and the
  layouts then look identical; this happened.
- Seed each tile from the level seed and its grid position.

### Three-quarter-view walls

- A wall cell with open floor to its south shows its **face**: courses of brick, height
  rising toward the top, normals toward the viewer, a pale lip on top and a dark foot.
- Every other wall cell shows its **cap**: a dark, near-flat top with a lit trim on edges
  that meet open floor.
- Deep rock with no floor nearby stays empty and renders as void, which also saves bake time.

### Characters in every facing: the slice stack

Describe the figure once in its own 3D frame, then project it:
- **The frame.** Use right, forward, up. Facing `f` runs 0–7 from south (toward the viewer),
  counter-clockwise on screen: 0 south, 2 east, 4 north, 6 west. `F = (sin a, cos a)` and
  `R = (-F.y, F.x)`, where `a = f·45°` and y points down the screen.
- **Projection.** Screen x is the ground x. Screen y is ground y × 0.55, minus height.
- **Body and head** are stacks of elliptical slices, with radii along R and F as functions of
  height.
  - For each screen pixel, invert the projection, test the ellipse, and write height and the
    ellipse's outward normal analytically.
  - Higher slices overwrite lower ones.
- **Feet, hands and held items** are points in the frame.
  - Draw the parts behind the body (negative depth) before it, and the rest after.
  - A walk frame changes the stride (forward offset), the bob and which foot is lifted.
    - Use `cos` for the stride, and lift one foot on each passing frame: 0 right foot
      forward, 1 left foot lifted as it swings through, 2 left foot forward, 3 right foot
      lifted. Lift the foot that is swinging forward, never the planted one sliding back.
    - With `sin` for the stride, frames 0 and 2 are both zero and identical. That bug
      shipped in the example once; `walkPose()` in `example-figure.js` is the fixed
      version.
- **Facings 5, 6, 7 mirror 3, 2, 1**, but render them anyway, because the hand that holds an item
  must stay on the correct side.
- **Cache bakes** by `(facing, frame, moving)`, and re-upload only when that key changes.

`assets/example-figure.js` is the complete implementation, about 130 lines. Its light hook
reuses the same projection to place the lantern's light.

## Checking your work

To write a piece to a PNG (for `side-by-side.mjs`, a contact sheet or a blind A/B), with the
`assets/` files copied beside your script:

```js
import { writeFileSync } from 'node:fs';
import './my-pieces.js';                      // whatever module registers your pieces
import { bakeArt } from './registry.js';
import { renderPreview } from './preview.js';
import { encodePng } from './png.mjs';
const buf = bakeArt('dungeon.brazier', { lit: true }, 1);
writeFileSync('brazier.png', encodePng(buf.w, buf.h, renderPreview(buf, 'snapped')));
```

Look at every channel, not just the colour. Use `renderPreview(buf, mode)` with these modes:

| Mode | What it shows | Look for |
|---|---|---|
| `albedo` | colour only | parts that merge: judge this first, at 1× (see the locked practice) |
| `snapped` | the game's final palette | parts that read in albedo but merge here |
| `lit` | lit with a fixed key light | |
| `normal` | surface direction as colour | colours that flip on upright parts: height was painted wrong |
| `height` | height as grey | |
| `emissive` | the glow mask | glow where none should be |

Once the albedo reads, compare the `snapped` render to the reference crop at the same
display size (see `reference-art-loop`).

**The preview light must come from in front of the viewer.** In `palette.js`,
`LIGHTING.PREVIEW_KEY` is a key light from the upper left of the image, between the viewer
and the scene (y is down the screen, toward the viewer). Floors and viewer-facing faces
then sit at full light and show exactly their painted colour, like an evenly lit
reference sheet.

A key from the north (`[-0.45, -0.55, 0.7]`, an easy mistake) lights back faces that never
show in a three-quarter view. It leaves every viewer-facing face at about 56% light, so
every comparison looks darker than its reference. If previews are darker than the albedo
for no reason, check this first.

| Symptom | Usual cause | Fix |
|---|---|---|
| Flat and lifeless once lit | height painted constant, so there are no normals | paint height as distance above the base, then derive normals |
| A column or pot reads as a flat slab | no sideways curvature | add `bulge(u, amp)` across round parts |
| Shaded side speckles grey, olive or brown | the material's ramp has too few steps | add 2–3 steps to that ramp |
| Every preview darker than its albedo | preview key light behind the objects | check `LIGHTING.PREVIEW_KEY` (see above) |
| Walk looks like it skips a frame | two frames identical (`sin` stride) | `cos` stride plus a lifted foot on passing frames |
| Speckled dithering on a large area | the ramp is too short, so lit values fall between distant colours | add ramp steps, or keep that area's albedo on one ramp |
| A character reads as a blob | look at the albedo at 1× first: the locked practice tells the three causes apart | the fix for the layer the fault is in |
| Marks on the back view read as eyes | an accent colour drawn on every facing | draw accents only on facings that show them |
| Clean albedo, mottled once lit | neighbouring normals differ, and dither covers whole surfaces | smooth the normals across each part; A/B less dither (`pixel-lighting-pipeline`) |
| Outline glows or looks dark-haloed | the outline took a high height | pass `outline(c, { h })` |
| Variants look identical | shapes overlap or touch, or `params` aren't read | check the 1 px gaps, and log the params passed |
| A piece changes when an unrelated piece is added | seeded by list position | seed by id plus position |
| A prop sorts wrongly against the player | wrong anchor | the anchor must be the foot of the prop |
