# Bounce lighting with radiance cascades (optional top tier)

Emberwick's renderer used genuine 2D radiance cascades on its high quality tier; this is a
reading of that unlicensed code. Treat these notes as a description of the technique to
reimplement in your own code, not code to copy. Add it **last**. The low tier (analytic
point lights, below) must already look right, because many machines will run that tier.

## Where it slots in
Between the G-buffer and the light pass:
1. **Extract.** Write emitted radiance, `albedo · emissive · k`, plus an occluder mask, into
   an "emission" target. Inject analytic lights as small emitting discs.
2. **Distance field.** Use jump flooding (JFA) over the occluder mask. Emberwick packed the
   seed offsets into RGBA8UI, which saturates the distance at about 64 px. Rays that run out
   of steps count as blocked, which darkens light grazing along walls; widen the format if
   that shows.
3. **Cascades.**
   - Five cascades. Probe spacing doubles per level; rays per probe grow 4× per level
     (4^(c+1)).
   - Each cascade sphere-traces its own distance interval against the distance field, and
     the intervals overlap about 1.5×.
   - Merge from the top cascade down. The plain merge (bilinearly interpolating the four
     nearest upper-level probes' radiance for each direction) leaks light through thin
     walls: the lower probe's ray is checked for occlusion only along its own short
     interval, not on the way to the upper probes whose radiance it borrows.
   - The **bilinear fix** closes that gap. For each of the four nearest upper probes, trace
     from where the lower probe's interval starts to where that upper probe's interval
     starts (the upper probe's position plus the direction times the upper interval's start
     distance). Merge that segment with that probe's radiance in that direction, and only
     then weight the four merged values bilinearly. It costs four traces per direction
     instead of one. Emberwick does exactly this (`gi-glsl.js`, the `BFIX` path).
4. **Gather.** Cascade 0 gives the incoming light per pixel. Weight it by the surface normal,
   and add it in the light pass next to ambient and the analytic lights.

## Making it affordable
- **Stagger updates:** refresh cascades every `[1, 1, 2, 4, 4]` frames, at different phases.
  Upper cascades change slowly.
- **Freeze when static:** after about 12 frames with no scene change (hash the batch
  instances), reuse the last result.
- **Guard band:** render the G-buffer and extract about 48 px past the screen edge, so lights
  just off-screen still bounce in.
- **Medium tier:** probes on 2 px cells and no guard band.
- **Low tier:** no cascades. Up to 32 analytic lights plus a mip-mapped emission glow. The
  bundled renderer has the analytic lights and per-pixel emissive, but no glow pass; that
  would have to be added.
- **Sky term:** bake the sky's contribution once per room into a sky map instead of tracing
  it every frame.

## A governor for quality tiers
- Measure CPU time between frames.
- Step down one tier after two windows in which more than 10% of frames exceed about 18.5 ms.
- If a step down didn't cut frame time by about 15%, step back up. That's a vsync-capped
  display, not a slow GPU.
- Probe upward only on a room change, after a stretch of good frames.
- Calibrate once at startup against a budget of about 13 ms.

## Precision limits to expect
- The RGBA8 fallback for cascades clips bright light and bands it; prefer float targets.
- Emissive is capped (Emberwick used 4× albedo).
- The palette snap afterwards hides a lot of banding, but not clipping.
