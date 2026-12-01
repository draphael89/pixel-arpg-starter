# The reference loop

Image models make good references and bad game assets: frames drift, nothing sits on a pixel
grid, and there is no height, glow or normal data for the lighting. So references are only
ever looked at. The game's art is code that paints what a reference shows, and every piece
records which crop of which reference it answers to.

## 1. Set the art bible first

- **Palette:** edit `RAMPS` in `src/engine/palette.js`. Each ramp runs dark to light, and
  painters pick colours from ramps, never raw hex. `node tools/check.mjs` fails if a palette
  colour would not survive its own snap.
- **Scale:** the internal view is 480×270, tiles are 16 px, and the hero is about 20×28.
- **Light:** `LIGHTING` in the same file sets the emissive strength, shoulder, wrap and
  default light height. The gallery preview and the game share these values.

## 2. Make the references

Paste-ready prompts for the first sheets are in [REFERENCE_PROMPTS.md](REFERENCE_PROMPTS.md).

Generate one sheet per category: `dungeon_tiles.png`, `dungeon_props.png`,
`hero_turnaround.png`, and so on. Ask for:
- a top-down three-quarter view;
- even, flat lighting, because the game adds its own;
- a plain background;
- pieces separated with space around them;
- the palette's mood.

For characters, ask for a turnaround: the same figure from the front, three-quarter, side and
back.

Short image-to-video clips are useful for timing attacks and walk cycles. They're for
looking at, never for tracing.

## 3. Lock them

Copy approved sheets into `refs/locked/` as non-interlaced PNGs. Never edit a locked file; a
new version gets a new name. `refs/fixtures/` holds only the pipeline test card.

## 4. Point the piece at its crop

Find the crops with `node tools/find-crops.mjs refs/locked/<sheet>.png`. It prints tight boxes
in reading order and writes an annotated copy; check the numbered boxes before trusting them.
Soft contact shadows are left out. A pale grey item (stone, steel, bone) stays in when it stands
alone, holds details or has an outline; the tool lists the grey regions it kept. One known miss:
a pale item with no outline whose shadow touches it keeps the shadow in its box, so crop that one
by hand (`refs/fixtures/crop-cases.png` shows each case, and `tools/check.mjs` runs them).

In the piece's `registerArt({...})`:
- `ref`: the sheet's path from the repo root.
- `refRect`: `[x, y, w, h]`, the crop that shows this piece.
- `notes`: what has to match (silhouette, proportions, where the light catches), and later,
  what differs on purpose.

## 5. Paint

The usual habits, which the existing pieces follow:
- Height is the distance above the piece's own base. Derived normals then face the viewer
  on upright parts and face up on tops.
- Call `deriveNormals()` after painting the solid shapes. Use explicit `n: [x, y]` where you
  want control, for example on flames or the faces of walls.
- Use emissive only for things that glow; they ignore lighting.
- Finish with `outline()` in the void colour.
- Take every random choice from the `rng` passed to `bake`, or the `rand01` / `fbm` helpers
  seeded from it.

## 6. Compare

```bash
node tools/sheets.mjs --only dungeon.brazier
```

Then open `out/sheets/dungeon.brazier.png`. **REF** and **SNAPPED** sit side by side at the
same size; the other columns show what the lighting sees.

For a single piece with numbers, `node tools/side-by-side.mjs --ref <sheet> --rect x,y,w,h
--piece <render.png> --diff` adds a difference panel, silhouette IoU and the colour
difference in OKLab ΔE (about 0.02 is the smallest step people notice). Watch them trend
between iterations rather than chasing zero.

The gallery page (`gallery.html`) shows the same comparison live. Its onion mode lays the
snapped piece over the reference crop.

## 7. Judge it in the game

```bash
node tools/capture.mjs --seed 7
```

This writes real WebGL frames: the final image plus the `lit`, `albedo`, `normal`, `height`,
`emissive` and `light` views. A piece that matches its reference under flat light can still
fail under a brazier, so look at both. For characters, check every facing.

## 8. Check, then repeat

```bash
node tools/check.mjs
```

Change one piece at a time and repeat from step 6 until it matches. Then write in `notes`
what still differs on purpose.

## Tuning the whole frame

Lighting and dither settings change every piece at once, so judge them on whole frames:

1. Put the candidate behind a URL option (`?deadzone=`, `?tone=`, `?falloff=` and
   `?lightgain=` already exist), so the current setting stays the default.
2. Capture the same seeds both ways:
   `node tools/capture.mjs --seed 7 --views final --query "deadzone=0.35" --out out/try`.
3. Run `node tools/frame-stats.mjs` on both to see what changed: isolated pixels, dithered
   checker, warm share and the light pool. These describe the change; they don't decide it.
4. Decide with a blind A/B, one setting per comparison:
   `node tools/blind-ab.mjs make --a out/base/game-seed7-final.png --b out/try/game-seed7-final.png --out out/ab`
   shows each pair in both left/right orders under random names, on one background at one
   scale. Give a fresh agent (or a vision model) the images and one question, collect
   `{"<file>": "left" | "right" | "same"}`, then `node tools/blind-ab.mjs score out/ab/key.json
   answers.json`. Count a win only when both orders agree, and prefer two judges from
   different model families.

The starter's defaults were chosen this way: dither, tone and falloff in
`src/engine/palette.js`, light strength in the art's light definitions (the brazier's
`light`). The comment beside each setting records the verdict and its confidence.
