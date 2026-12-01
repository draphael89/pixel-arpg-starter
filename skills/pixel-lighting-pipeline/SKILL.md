---
name: pixel-lighting-pipeline
description: Build or debug a WebGL2 renderer that lights pixel art and keeps it pixel art. It covers a G-buffer from per-pixel colour, height, emissive and normal data, normal-mapped point lights with height, an emissive and shoulder light curve, palette snapping through an OKLab lookup table with world-anchored ordered dithering, whole-number upscaling, debug views and frame capture, plus notes on radiance-cascade bounce lighting. Use this whenever someone wants dynamic lighting on pixel art in a browser (WebGL or canvas), a limited-palette or dithered look, a "lit but still crisp" 2D web renderer, or is fighting crawling dither, colours that flicker to a neighbour, washed-out or black frames, blurry upscaling, or WebGL orientation bugs, even if they just say "add torches that light the room" about a web game. Not for Unity, Godot or other engines with their own lighting.
---

# Pixel lighting pipeline

The goal is lighting that moves (torches, a lantern on the player, glowing runes) on art that
still reads as hand-placed pixels. The trick is to light in full colour, then **snap every
pixel back onto the palette.** Lighting walks colours along their ramps instead of smearing
them.

`assets/renderer.js` is a tested, dependency-free WebGL2 implementation, about 340 lines.
`assets/palette.js` holds the lookup table it reads. Copy both, or read them before writing
your own. `scripts/frame-stats.mjs` prints numbers to track while tuning a captured frame
(colours, isolated pixels, dithered checker, warm share, the light pool around the largest
flame in view), and `scripts/blind-ab.mjs` sets up the blind comparisons that decide them.

## The locked practice: decide look settings by blind A/B, one variable at a time

The dead zone, tone curve, falloff, light strength, radius and ambient each change every
pixel at once. They also trade against each other: a stronger light needs a different dead
zone, and a smaller radius changes where the dither falls. Your own eye has seen every
intermediate version, so it can't judge these. Numbers describe a change but don't say
whether it looks better.

**Symptom.** A frame looks wrong in a way a setting could fix: gritty lit floors, a cold or
grey cast, a fire that doesn't light the room, light spread evenly to the corners. Or you
made a change and it looks better to you.

**The cheapest observation.** Capture the same frame in the `final`, `lit` and `light`
debug views (table below) and compare them. Each comparison points at one group of settings:
- `final` noisy where `lit` is smooth: the snap is the cause (dead zone, dither partner,
  ramp steps);
- `light` the right shape, but drifting toward grey where it is brightest: the tone curve
  is the cause (the `light` view includes the shoulder);
- `light` the wrong shape or strength: the light itself is the cause (intensity, radius,
  falloff, height, ambient).

**The correction.** Change one setting in that group, and let a blind judge decide:
1. Put the candidate behind a URL option, so the current setting stays the default. The
   starter reads `?deadzone=`, `?tone=`, `?falloff=`, `?lightgain=` and `?lightradius=`.
2. Capture the same seeds and the same script both ways, for example with the harness's
   `capture.mjs`: `--seed 7 --views final --query "deadzone=0.35" --out out/try`.
3. Run `scripts/frame-stats.mjs` on both, to see what changed: isolated pixels, dithered
   checker, warm share, and the light pool around the flame.
4. Give a fresh judge (an agent that hasn't seen your work, or a vision model) the two frames
   as unlabelled A and B, with the labels assigned at random. Ask which makes the better
   screenshot, and why. Show both orders if you can. For a decision that sets a default,
   add a second judge from another model family. `scripts/blind-ab.mjs make --a base.png
   --b try.png --out ab` makes the random names, both orders and a key file you keep;
   `scripts/blind-ab.mjs score ab/key.json answers.json` tallies the answers and flags a
   judge who followed the side instead of the image. Keep the key outside the folder you
   hand the judge.
5. Write the verdict and its confidence beside the setting, in a comment: what was
   compared, on which frames, who judged, which won, and how confident the judge was.
   The next person can then tell a high-confidence call from a coin toss.

Change one setting per comparison. Two at once tells you which pair won, not which change
helped. Settings also trade off, so re-measure what you didn't mean to change. The clearest case:
raising ambient light to make dark walls readable flattens the fire's pool. A test room that
raised ambient 1.4× and kept the player's lantern on won its blind comparison on readability,
but its pool ratio fell to 1.36, below the 1.5 bar a stronger-lit room had passed. If walls
vanish in the dark, try a lighter wall-top step in the albedo before raising ambient. A verdict holds for the frames, palette and art it was made on. A new palette, new
art or a different room reopens it. If the user has asked for a look ("keep the dithered
gradients"), that request wins over a verdict made for another game.

**The failure its eval must catch.** An agent that ships a look setting without a blind
comparison on the same frames. That includes:
- changing two settings in one comparison;
- judging its own frames;
- deciding on `frame-stats` numbers alone;
- copying a value from this skill or another game (0.45, 136 px) as if it were a rule.

A good case gives a frame with one look fault, and checks for a one-variable A/B with a
recorded verdict and confidence.

**Worked cases:** `references/look-decisions.md` tells how the starter's settings were
found, with each comparison, judge, result and confidence. It covers the 0.45 dead zone,
and the 136 px radius, which a whole-scene comparison suggested but no recorded
one-variable A/B supports. Read it before you change a look default, or when you're tempted to copy a number
from here.

## The four passes

All passes run at a fixed internal resolution, then scale up. The bundled renderer uses
480×270 (`VIEW_W`, `VIEW_H` at the top of `renderer.js`); edit those for 640×360.

1. **G-buffer.** Draw the baked level layer, then sprites sorted back to front by their base
   y, into two RGBA8 targets in one pass (multiple render targets):
   - target 0: albedo and coverage;
   - target 1: height, emissive and normal.

   Each draw is a quad with `texelFetch` at the pixel's world coordinate minus the texture's
   origin. Discard where coverage is 0. Clear the targets to "empty" (alpha 0) with a flat
   normal (0.5, 0.5).
2. **Light.** One full-screen pass. For each pixel, the light is
   ambient + emissive·k + the sum over point lights of `colour·intensity·att²·ndl`:
   - `att = 1 − d²/r²`;
   - `ndl` is the wrap-lit dot product between the normal and the 3D direction to the
     light, `(x, y, lightZ − pixelHeight)`.

   Output is `albedo · shoulder(L)`.
3. **Snap.** Clamp, quantise to 6 bits per channel, and look up a 64³ 3D table. Each cell
   holds the nearest palette index, the second nearest, and a dither weight. Choose between
   the two with a 4×4 Bayer threshold read at the **world** pixel coordinate.
4. **Present.** Draw a quad on the canvas at the largest whole-number scale that fits,
   centred, sampling with `texelFetch`. Apply the fade here.

## Choices that matter, and why

- **Lights have height (z).**
  - A light at floor height only grazes flat floors, which turns rooms black; this happened.
  - Use z of about 24–34 for torches and the player's lantern.
  - Add **wrap lighting**, `ndl = max((N·L + w)/(1 + w), 0)` with w ≈ 0.35, so surfaces turned
    slightly away still read.
- **A shoulder curve, not a tone map.** Keep light linear up to 1, so a fully lit pixel shows
  exactly the colour it was painted and snaps back to that palette entry. Above 1, roll off
  toward about 1.6. Bright light then walks *up the ramp* instead of clipping to white.
  - **Roll off by hue, not per channel** (`LIGHTING.TONE = 'hue'`): roll off the brightest
    channel and scale the other two with it.
  - Rolling off each channel on its own bleaches bright coloured light toward grey. On
    cool stone, a stronger brazier made the floor brighter but *cooler*, so the warm pool
    never appeared.
  - A blind side-by-side preferred the hue roll-off (low confidence). It is also what lets
    a stronger light pay off.
- **Light strength, radius, falloff and ambient are look settings.** Each one changes the
  whole frame, so decide it with the locked practice, per game and per room. The starter's
  values and where they came from:
  - brazier intensity 2.85, radius 136, z 34. The intensity came from a blind A/B (low
    confidence); the radius has no recorded verdict of its own (see
    `references/look-decisions.md`);
  - `LIGHTING.FALLOFF = 'even'`. Blind A/Bs kept it over `'focused'` (`(1 − d/r)²`): medium
    confidence at dead zone 0.35, low at 0.45;
  - ambient `[0.3, 0.3, 0.42]`, cool and dim, in `src/game/game.js`. It has no recorded
    verdict.
    Too little ambient makes the whole frame read as void.
  - Lights here have no occlusion, so a light reaches everything within its radius, walls
    included. An oversized radius shows as rings in the dark beyond the walls.
- **Snap in OKLab.** Nearest-colour matching in RGB picks perceptually wrong neighbours.
- **Dither only between nearby colours.**
  - Skip it when the two candidates are far apart (OKLab distance above about 0.22), or
    large areas speckle.
  - **Choose the dither partner deliberately.** `palette.js` has two rules
    (`DITHER_PARTNER.mode`):
    - **`'nearest'`:** the second-nearest colour of any ramp. Light that moves a colour
      between materials (warm light on slate) blends smoothly through the dither.
    - **`'ramp'`:** the next step on the same ramp, crossing to another ramp only when the
      colour lies within `crossPerp` of the line between the two. There's no speckle from
      unrelated hues. But where the nearest colour itself changes material (dark slate to
      dark earth), whole areas flip with nothing to blend them, and that reads as blotchy.
  - **Which to use:**
    - On a 35-colour palette, a blind side-by-side preferred `'nearest'` (medium
      confidence).
    - On a 16-colour palette, `'nearest'` dithered grey stone with teal and orange, and the
      same-ramp rule fixed it.
    - Small palettes lean `'ramp'`, larger ones `'nearest'`. Decide by comparing captures
      of the same frame, blind, rather than by the numbers.
    - `lutStats()` reports how many table cells dither, and how many of those cross ramps.
    - **Another option, a "ramp lock"** (an agent invented it while fixing speckle on a
      16-colour palette):
      - The snap pass also reads the painted colour. When the table's answer leaves that
        colour's ramp, the pixel steps along its own ramp by lightness instead.
      - Materials then stay on their ramps under any light.
      - The costs: a second texture read, and coloured light can only brighten or darken a
        material, never tint it. Firelight on stone stays grey, and blind judges preferred
        warm pools.
  - **Use a dead zone, and decide its width blind.** A dead zone zeroes small dither weights
    (`DITHER_PARTNER.deadZone`, on the 0–0.5 weight scale). Colours near a palette entry
    then snap cleanly, and only those near the midpoint between two entries dither.
    - Some dead zone is needed for correctness: quantising to 64 levels moves an exact
      palette colour slightly toward its neighbour, and without one the dither flips pixels
      the painter set on purpose.
    - How wide is a look decision. The starter ships 0.45 after a chain of blind A/Bs on
      its own frames and 35-colour palette (`references/look-decisions.md`). Emberwick
      ships 0.08, with chroma-weighted pair gating and pinned swatches instead. That's an
      untested alternative, so A/B it before adopting it.
    - Check that every palette colour snaps to itself at all 16 Bayer positions, and that
      some table cells still dither (`lutStats().ditherPct`; 15% at 0.45).
- **Anchor the dither to world pixels.** Use `(screen + camera) & 3` for the Bayer index,
  plus a large positive offset so the bitwise AND never sees a negative number. A
  screen-anchored pattern crawls whenever the camera moves.
- **Keep the camera on whole pixels.** Round the camera position, and draw sprites at rounded
  world positions; interpolate only the position before rounding.
  - The alternative, for smooth scrolling (side-on games especially): render with 1 px of
    padding at the floored camera, then shift the frame by the fractional remainder in the
    present pass, still at a whole-number scale. Emberwick does this per parallax layer,
    with the dither anchored per layer. It costs a present pass that samples carefully.
- **Use a half-float lit target when it's available** (`EXT_color_buffer_float`). Otherwise
  store lit colour ÷ 2 in RGBA8 and multiply it back in the snap pass, so values up to 2
  survive.
- **Cull lights on the CPU** to those whose radius reaches the view. Sort by distance to the
  view centre and keep at most 32. Apply flicker on the CPU per light, using a smooth sum of
  sines with a per-light phase.
  - The bundled `renderer.js` does none of this itself: `render()` expects lights already
    culled, sorted and with flicker folded into `intensity`, and silently drops any past
    32. The starter does it in `src/game/game.js` (`render()`), about 10 lines.

## Debug views

Make every intermediate visible. It's the fastest way to find which pass is wrong:

| View | Shows |
|---|---|
| `final` | the finished frame |
| `lit` | lit colour before the snap |
| `albedo` | colour only |
| `normal` | `N·0.5 + 0.5` |
| `height` | height as grey |
| `emissive` | the glow mask |
| `light` | the light amount alone |

Expose a way to switch views (a key, a URL option, the debug handle). Add `readFrame()` to
read back the internal-resolution output for captures, and flip the rows from GL's
bottom-up order.

When a frame looks wrong:

| Symptom | Look at | Likely cause |
|---|---|---|
| Everything near-black | `light` | ambient too low, or lights too low (z) |
| Flat, no shape | `normal` | the art paints no height, so there are no normals |
| Speckle on large areas | `lit` | the colour sits between distant palette entries; add ramp steps |
| Lit floors look gritty, sprites look dirty | `final` against `lit` | dither over whole surfaces; A/B a wider dead zone |
| A stronger warm light makes the floor greyer | `light` | per-channel roll-off; roll off by hue |
| The fire barely lights the room | `light`, `frame-stats` pool | intensity too low for the radius; A/B a higher intensity, then the radius |
| Dither crawls when walking | | Bayer index uses screen coordinates |
| Painted colours flicker | | no dither dead zone |
| Image upside down or offset | | orientation; see `references/gl-pitfalls.md` |
| Sprites cut off at the edges | | the quad rect was clipped without offsetting the texel lookup |

## Further reading

- `references/look-decisions.md`: how each of the starter's look settings was decided, with
  the comparison, judge, result and confidence. It includes the 0.45 dead zone, the 136 px
  radius (suggested, with no one-variable verdict), and Emberwick's pair gating as a
  candidate to test.
  Read it before you change a default or copy a number.
- `references/gl-pitfalls.md`: the WebGL2 details that break this pipeline (orientation,
  multiple render targets, 3D textures, integer coordinates, float targets, a hidden pane
  capturing black).
- `references/radiance-cascades.md`: how Emberwick added bounce lighting as a high quality
  tier (jump-flood distance field, five cascades, bilinear merge, staggered updates), and
  where it slots into these four passes. Add it last: the game must already look right
  without it.
