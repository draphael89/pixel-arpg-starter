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
flame in view).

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
- **Make the fire strong enough to warm the floor.**
  - A blind judge picked a plainer room over one built with these skills, because its
    brazier "barely lights the floor".
  - The starter's brazier went from intensity 1.9 to 2.85 (radius 136, z 34), and a blind
    side-by-side preferred the stronger light (low confidence).
  - `scripts/frame-stats.mjs` prints each frame's light pool: brightness near the flame
    against far away, and its warmth. Use it to see what a change did; decide blind.
- **But keep the corners dark: size a light to its room, not past it.**
  - A test room raised its brazier's radius from 136 to 200 so the light reached the side
    walls. Two judges from different model families, in both A/B orders, preferred a plainer
    room whose fire made a bright pool that fell off into dark corners. Their words: "lit
    almost evenly", "the fire doesn't drive the scene".
  - Both suggested a radius about a third smaller, a hotspot a couple of palette steps
    brighter near the fire, and corners two or three steps darker.
  - A light's radius around the room's half-width did that here: 136 px for a room about
    290 px wide.
  - `LIGHTING.FALLOFF = 'focused'` (`(1 − d/r)²`, brightest at the source) is the other
    lever. The starter keeps `'even'`, because at its dead zone the focused curve pushed the
    dithered falloff into the middle of the room (blind A/B, low to medium confidence).
  - Lights here have no occlusion, so an oversized radius also lights wall tops and floor
    outside the room. That shows up as rings in the dark beyond the walls.
- **Ambient light is part of the look.**
  - A cool, dim ambient (around [0.3, 0.3, 0.42]) keeps unlit rooms readable.
  - Warm light from the lamps against it gives the dithered warm/cool boundary its character.
  - An ambient that's too low makes the whole frame read as void.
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
  - **Dither much less than seems right: use a wide dead zone.**
    - A dead zone zeroes small dither weights (`DITHER_PARTNER.deadZone`, on the 0–0.5
      weight scale). Colours near a palette entry then snap cleanly, and only those near the
      midpoint between two entries dither.
    - Blind side-by-sides of the same frames preferred 0.35 over 0.12 and 0.25 (high
      confidence), then 0.45 over 0.35 (medium). The starter ships 0.45.
    - Dither over lit floors read as grit, and dither on the player's cloak as dirt. Those
      complaints outweighed every lighting difference the judges saw.
    - At 0.45 the seed-7 frame has 4% isolated pixels (a pixel unlike all four neighbours);
      at 0.12 it had 38%.
    - Some dead zone is needed anyway: quantising to 64 levels moves an exact palette colour
      slightly toward its neighbour, and without one the dither flips pixels the painter
      set on purpose.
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
| Lit floors look gritty, sprites look dirty | `final` against `lit` | dither over whole surfaces; widen the dead zone (0.45) |
| A stronger warm light makes the floor greyer | `light` | per-channel roll-off; roll off by hue |
| The fire barely lights the room | `light`, `frame-stats` pool | intensity too low for the radius; raise it |
| Dither crawls when walking | | Bayer index uses screen coordinates |
| Painted colours flicker | | no dither dead zone |
| Image upside down or offset | | orientation; see `references/gl-pitfalls.md` |
| Sprites cut off at the edges | | the quad rect was clipped without offsetting the texel lookup |

## Further reading

- `references/gl-pitfalls.md`: the WebGL2 details that break this pipeline (orientation,
  multiple render targets, 3D textures, integer coordinates, float targets, a hidden pane
  capturing black).
- `references/radiance-cascades.md`: how Emberwick added bounce lighting as a high quality
  tier (jump-flood distance field, five cascades, bilinear merge, staggered updates), and
  where it slots into these four passes. Add it last: the game must already look right
  without it.
