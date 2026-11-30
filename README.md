# pixel-arpg-starter

**Play:** https://draphael89.github.io/pixel-arpg-starter/ · **Art gallery:** https://draphael89.github.io/pixel-arpg-starter/gallery.html

A starter for a top-down pixel-art roguelike ARPG on the web. There are no sprite sheets: every
tile, prop and character is painted in code, matched against locked reference images, then lit
with normal-mapped point lights and snapped back to a fixed palette in WebGL2.

The point of the starter is the loop that makes that workable. An agent (or a person) paints a
piece in code, compares it to its reference crop, and repeats, with tools that make each
comparison a single command. See [docs/WORKFLOW.md](docs/WORKFLOW.md).

**Status:** the pipeline works end to end and passes its checks. The art is placeholder work:
no real references exist yet, so no piece has been matched to anything. The palette is a
placeholder too.

## Run it

Needs Node 22 or later. No install, no build step.

```bash
node tools/serve.mjs
```

Then open http://127.0.0.1:5173/ for the game and http://127.0.0.1:5173/gallery.html for the art gallery.

Controls: WASD or arrows to move. V cycles the debug views, N builds a new floor, P pauses.
Walk onto the glowing stairs to go down a floor.

URL options: `?seed=7` fixes the run, `?view=normal` starts in a debug view, `?paused=1`
starts paused (step it from the console), `?worker=0` bakes floors on the main thread,
`?scale=3` forces the upscale.

## Tools

| Command | What it does |
|---|---|
| `node tools/check.mjs` | Every piece bakes, the palette survives its own snap, same seed gives identical bytes, 300 floors validate, a random walk never enters a wall. |
| `node tools/sheets.mjs [--only id]` | Contact sheets in `out/sheets/`: reference crop beside the snapped, lit and per-channel renders of every piece and variant. No browser. |
| `node tools/capture.mjs [--seed 7] [--gallery]` | Real WebGL frames in `out/captures/` from headless Chromium: the final frame and every debug view, plus a page screenshot. |
| `node tools/make-fixture.mjs` | Regenerates the pipeline fixture in `refs/fixtures/`. |

`capture.mjs` uses Playwright's `chrome-headless-shell` from `~/Library/Caches/ms-playwright`
(or `CHROME_HEADLESS`). It starts its own server and always closes the browser.

## How a frame is made

1. **Bake** (CPU, in a Web Worker): the floor generator lays out rooms, corridors, stairs and
   props from a seed, and every tile and prop is painted into pixel buffers. Each pixel
   carries colour, coverage, height, glow and a surface normal.
2. **G-buffer**: the floor layer plus the props and the hero, sorted by their base y.
3. **Light**: ambient plus up to 32 point lights, each with its own height. Normals shade
   them, and glowing pixels light themselves.
4. **Snap**: every lit colour goes back onto the palette through a 64³ lookup table, with
   4×4 ordered dithering anchored to world pixels, so the pattern moves with the floor
   rather than with the screen.
5. **Present**: the largest whole-number upscale that fits, letterboxed.

The simulation runs at a fixed 60 Hz. `window.__game` exposes `step(n)`, `capture(view)`,
`descend()`, `info()` and scripted input (`input.hold('right')`), so bots and tools get the
same result for the same seed every time.

## Layout

```
src/engine/    rng, pixel buffers, palette + lookup table, loop, input, WebGL2 renderer
src/art/       registry, CPU previews, and the pieces (dungeon tiles and props, hero, fixture)
src/world/     floor generator + validation, bake, bake worker
src/game/      player movement and the game itself
refs/locked/   approved reference images (empty until you add them; see its README)
refs/fixtures/ the pipeline test card, not game art
tools/         serve, check, sheets, capture, PNG codec
```

## Not built yet

Combat, enemies, loot, inventory, audio, saves, and radiance-cascade bounce lighting. The
renderer leaves room for cascades between the G-buffer and light passes.
