---
name: procedural-pixel-game
description: Plan and build a browser pixel-art game whose art is painted in code instead of sprite sheets, lit and palette-snapped in WebGL2, with seeded procedural levels, generated reference images as the art target, and a harness agents can test against. Use this whenever someone wants to build a 2D pixel game in the browser "like Emberwick", a web roguelike, ARPG, metroidvania or dungeon crawler with procedural or code-drawn pixel art, an "AI-built game with no sprites", or asks how to structure such a project, what to build first, how big it is, or which approach to take, even if they name none of these techniques. Not for games in Unity, Godot or other engines. It is the entry point and routes to the focused skills for each part.
---

# Procedural pixel game

A way to build a good-looking 2D pixel game with an AI agent doing most of the work. The
whole approach rests on one observation: **image models make good references and bad game
assets.** Generated sprites drift between frames, don't sit on a pixel grid, and carry none
of the per-pixel data (height, glow, surface normal) that lighting needs. So generated images
are only ever looked at, and every tile, prop and character is code that paints what a
reference shows. Code gives you, for free:
- exact channels for lighting;
- every facing and animation frame from one definition;
- unlimited seeded variants;
- byte-for-byte determinism.

Emberwick (a 16-hour, agent-built metroidvania demo) proved the look. The public starter
https://github.com/draphael89/pixel-arpg-starter is a working, tested implementation of the
whole pipeline for a top-down ARPG; read or clone it when you want real code, not prose.

## The parts, and which skill covers each

| Part | Skill | Load it when |
|---|---|---|
| Studying an existing web game | `web-game-teardown` | someone shares a game link or bundled `index.html` to learn from |
| Painting art in code | `procedural-pixel-art` | writing or fixing any tile, prop, character or effect painter |
| References and the compare loop | `reference-art-loop` | generating reference images, cropping them, judging art against them |
| Lighting and palette snap | `pixel-lighting-pipeline` | building or debugging the WebGL renderer, lights, dithering, debug views |
| Levels | `seeded-dungeon-floors` | room/corridor generation, validation, baking a level into layers |
| Making it testable | `game-agent-harness` | fixed-step loop, scripted input, captures, headless checks |
| Shipping | `github-pages-game-deploy` | putting a no-build game on GitHub Pages and checking the live site |

Load only the skill for the part in hand; each is self-contained.

## Decide these up front

- **Camera.**
  - **Top-down three-quarter** suits ARPGs and roguelikes, and suits 2D bounce lighting
    well, because light spreads across the floor and walls block it.
  - **Side-on** suits metroidvanias and platformers, and needs a platformer controller.
  - Painting in code, the pixel channels and the palette snap carry over to both. Side-on
    games also need things these skills don't cover: parallax layers, a camera that
    scrolls smoothly (often by sub-pixel offsets in the present pass), and side-view
    character rigs.
- **Internal resolution and grid.**
  - 480×270 with 16 px tiles (top-down), or 640×360 (side-on, as Emberwick does).
  - Upscale by whole numbers only.
  - Fix these early: every painter depends on them.
  - **Let the scene fill the frame.** Size rooms, or the internal resolution, so the space the
    player is in fills most of the view.
    - A test room of 18×10 tiles sat small inside wide dark margins in a 480×270 frame and
      lost a blind comparison partly for that.
    - The room it lost to filled a 320×192 frame, with the fire at its centre.
- **Characters: procedural.** A top-down game needs 4–8 facings per creature; one code
  definition renders all of them. Keep hand-drawn sprites as a fallback only for a hero that
  procedural art can't get good enough.
- **Stack: no build step.** Use plain ES modules with JSDoc types. Keep these modules free of
  the DOM: pixel buffers, palette, RNG, art and level generation. Then the page, a Web
  Worker and Node tools all run the same painter, and an agent can check art without a
  browser.
- **Determinism from day one.**
  - A fixed 60 Hz simulation step.
  - One seeded RNG for everything. Derive every stream from the run seed
    (`hashInts(runSeed, salt)`), never from the clock or `Math.random`.
  - Art seeded by its id, not by list position.
  - Deterministic stepping is what makes captures, bots and regression checks possible.
- **Hosting: static files.** GitHub Pages works with no configuration.

## Build order

Every step ends in a gate an agent can run without a person.
- **Machine gates** are commands that pass or fail.
- **Eye gates** are for art, which no number fully judges. Give a fresh agent (or a vision
  model) the candidate and the reference as unlabelled A and B, ask which matches better
  and why, and record the verdict.
  - Never grade art you just made by looking at it yourself: you'll see what you meant.
  - A blind verdict here once overturned a change the author was sure of.

1. **References and art direction** (`reference-art-loop`).
   - Do: palette ramps, scale, one locked sheet per category.
   - Machine gate: every planned piece names a `ref` file that exists and a `refRect`
     (the starter's `tools/sheets.mjs` prints `ref: missing` or `none` per piece; zero gaps).
2. **The judging setup** (`reference-art-loop`, `game-agent-harness`).
   - Do: a gallery, Node contact sheets, headless captures, the debug handle.
   - Machine gate: `side-by-side.mjs --diff` prints silhouette IoU for a real piece, and the
     contact-sheet command (the starter's `tools/sheets.mjs`, which needs no browser) exits 0
     for every piece.
3. **Loop, input, palette snap** (`game-agent-harness`, `pixel-lighting-pipeline`).
   - Machine gate: every palette colour snaps to itself at all 16 dither positions, and two
     captures of `?seed=7&paused=1` after `step(120)` hash identically.
4. **Minimal lighting** (`pixel-lighting-pipeline`): G-buffer, point lights with height,
   emissive. Bring it in early so pieces are judged under the game's own light, not only
   the preview light.
   - Machine gate: the final frame uses only palette colours, and the normal view isn't flat
     on upright props.
5. **One biome's tiles and props** (`procedural-pixel-art`).
   - Machine gate: each piece's silhouette IoU against its crop is at least 0.85, or higher
     than on each of the previous two passes. That only shows the shape is converging; the
     eye gate decides whether it matches.
   - Eye gate: a blind A/B against the crop, in the contact sheet and in a captured frame.
6. **One procedural creature in every facing** (`procedural-pixel-art`).
   - Machine gate: all facings × walk frames (`moving: true`) hash differently, and the held
     item stays in the same hand (check the item's side relative to the body's right vector).
     Idle poses are allowed to repeat.
   - Eye gate: blind A/B against the turnaround, for each facing.
7. **Level generator and bake** (`seeded-dungeon-floors`).
   - Machine gate: 300 or more seeds validate, and the same seed gives identical bytes.
8. **Game systems.** Combat, enemies, loot, audio and saves; the skills above don't cover
   these. Give each one a scripted check through the debug handle.
   - Don't hold all play until the art is done, or you can end up with a polished room and
     no game. Steps 5–8 can interleave: once one biome's tiles and the player exist, add
     movement, one enemy and one way to die, then keep the game playable while art improves.
9. **Ship** (`github-pages-game-deploy`).
   - Machine gate: `live-check.mjs` on the live URL exits 0 (ready, no HTTP or console
     errors).
10. **Optional: bounce lighting.** Radiance cascades as the top quality tier
    (`pixel-lighting-pipeline` has the notes). Last, because the game must look right
    without it.
    - Machine gate: the frame stays on-palette within the frame-time budget.
    - Eye gate: a blind A/B against the plain-lit frame.

**Types without a build step:** JSDoc annotations can be checked with
`tsc --noEmit --allowJs --checkJs` if TypeScript is available. That's optional, and it never
becomes a build step.

## Where the effort goes

In Emberwick's code:

| Part | Share |
|---|---|
| Renderer | ~13% |
| Other engine code | ~10% |
| Code-painted environment art | ~26% |
| Creatures (player rig, enemies, bosses) | ~25% |
| Objects and rooms | ~15% |
| Everything else | ~11% |

An agent writes code volume fast, so the real cost is **judging whether each piece matches
its reference.** That's why the judging setup comes second, before most game code. Budget
the art iterations, not the lines.

## Lessons that cost time to learn

- **Exact palette colours can flicker.** Rounding input colours to 64 levels nudges an exact
  palette colour toward a neighbour, and the ordered dither then flips it. A dead zone on the
  dither weight fixes it; make it wide (0.45), as the next lessons explain.
- **Anchor dithering to world pixels, not screen pixels**, or it crawls when the camera moves.
- **A pause key read inside the simulation tick can never unpause**, because a paused loop
  runs no ticks. Listen for it outside the tick.
- **Headless snapshot modes don't wait for Web Workers.** The `--dump-dom` and
  virtual-time modes take their snapshot before a worker finishes, so a page that builds its
  level in a worker looks stuck on "loading". Check live pages in real time over the
  DevTools protocol.
- **Don't wait on CDP `Browser.close`.** The browser can exit before it answers. Send it and
  move on, or the script hangs.
- **A hidden browser pane screenshots WebGL as black.** Read the canvas pixels or capture
  headlessly instead of trusting that screenshot.
- **Never run the system Google Chrome headless.** Use Playwright's `chrome-headless-shell`,
  and kill every browser you start.
- **The preview light must sit in front of the viewer.** A key light from the north leaves
  every viewer-facing face at about 56% light, so every art comparison looks darker than
  its reference.
- **Round parts need a sideways bulge in height**, or cylinders read as slabs.
- **A material without its own ramp speckles.** Give each material 4–6 steps.
- **A `sin` stride makes walk frames 0 and 2 identical.** Use `cos` plus a lifted foot.
- **Small palettes need a same-ramp dither partner; larger ones may not.** Decide on blind
  side-by-sides of real captures, not on numbers.
- **Passing every check doesn't mean it looks good.**
  - In one test round, art built with these skills passed every assertion, yet lost all
    four blind look comparisons to plainer art built without them.
  - The fixes came from the judges' words: a much wider dither dead zone, coloured light
    rolled off by hue, a stronger fire, and character parts separated by material.
  - Keep the eye gates in the build order.
- **Dither far less than seems right.** Dither over lit floors read as grit, and on
  sprites as dirt. A dead zone of 0.45 beat 0.35, 0.25 and 0.12 in blind side-by-sides.
- **Roll off coloured light by hue.** Rolled off per channel, a stronger warm light turned
  the floor greyer, not warmer.
- **Determinism must hold in real play.** A separate test mode passes its tests while the
  shipped loop stays frame-rate dependent.
- **Keep one source of truth for shared code.** The starter syncs its modules into these
  skills and fails its checks when a copy drifts.
- **Studying someone else's game is fine; copying it isn't.** If its repo has no license,
  rebuild the techniques with your own code, palettes and characters.
