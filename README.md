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

URL options:
- `?seed=7` fixes the run;
- `?view=normal` starts in a debug view;
- `?paused=1` starts paused (step it from the console);
- `?worker=0` bakes floors on the main thread;
- `?scale=3` forces the upscale;
- `?dither=ramp` and `?crossperp=0.04` try the other dither-partner rule (see `DITHER_PARTNER`
  in `src/engine/palette.js`).

Tuning options, for side-by-side comparisons (the defaults won blind comparisons; see the
comments on `LIGHTING` and `DITHER_PARTNER` in `src/engine/palette.js`):
- `?deadzone=0.45` sets how much of the frame dithers (0.12 dithers most surfaces; 0.49 almost none);
- `?tone=hue|channel` sets how bright coloured light rolls off;
- `?falloff=even|focused` sets the point-light falloff;
- `?lightgain=1` multiplies every point light;
- `?lightradius=1` multiplies the radius of the level's lights, `?lantern=1` the player's
  lantern, and `?ambient=0.3,0.3,0.42` sets the ambient light.

## Tools

| Command | What it does |
|---|---|
| `node tools/check.mjs` | Every piece bakes the same twice, the palette survives its own snap, the same seed gives identical bytes, 300 floors validate, a random walk never enters a wall, every walk frame differs, and the skill copies are in sync. |
| `node tools/sheets.mjs [--only id]` | Contact sheets in `out/sheets/`: reference crop beside the snapped, lit and per-channel renders of every piece and variant. No browser. |
| `node tools/capture.mjs [--seed 7] [--gallery]` | Real WebGL frames in `out/captures/` from headless Chromium: the final frame and every debug view, plus a page screenshot. |
| `node tools/find-crops.mjs sheet.png` | Finds every item on a flat-background reference sheet and prints tight `refRect`s, plus an annotated copy. Leaves out soft shadows and keeps pale grey items. |
| `node tools/side-by-side.mjs --ref … --rect … --piece … --diff` | A reference crop beside your render, with a difference panel, silhouette IoU and colour difference (OKLab ΔE). |
| `node tools/blind-ab.mjs make --a A.png --b B.png --out dir` | Sets up a blind A/B: each pair in both orders under random names, plus a key; `score` tallies a judge's answers and flags answers that follow the side. |
| `node tools/frame-stats.mjs frame.png` | Numbers to track while tuning a captured frame: colours, isolated pixels, dithered checker, warm share, and the light pool around the largest flame in view. Decide look changes blind; these show what a change did. |
| `node tools/live-check.mjs <url>` | Boots the deployed game in real time and reports HTTP errors, console errors and `info()`, plus a captured frame. |
| `node tools/sync-skills.mjs [--check]` | Copies the starter's modules into `skills/` (the starter is the single source); `--check` reports drift. |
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
tools/         serve, check, sheets, capture, find-crops, side-by-side, blind-ab, frame-stats, live-check, sync-skills, PNG codec
skills/        eight agent skills built from this starter (see below)
```

## Skills for agents

`skills/` holds eight agent skills that teach this approach, with tested assets and test
cases:

| Skill | Covers |
|---|---|
| `procedural-pixel-game` | the entry point |
| `web-game-teardown` | studying another game |
| `procedural-pixel-art` | painting art in code |
| `reference-art-loop` | references, crops, comparison |
| `pixel-lighting-pipeline` | the renderer |
| `seeded-dungeon-floors` | levels |
| `game-agent-harness` | determinism, captures, checks |
| `github-pages-game-deploy` | shipping |

How they were tested:
- **The cases:** 16 eval cases, each run by fresh agents with and without the skills, and
  graded by scripts or by blind graders.
- **Correctness:** in round 3, the last round to rerun several cases (8 of the 16), the runs
  with skills passed every assertion against 85% for the baselines they were compared with.
  Round 4 reran only the goblin and the room: 90% with skills against 91.5% without (the
  skill room missed a light-pool bar by 0.01). Round 5 reran both with the rewritten skills:
  the goblin passed its own checks, and the room passed 4 of its 5 graders, missing the same
  light-pool bar (ratio 1.36 against 1.5).
- **Look,** in blind side-by-sides against art made without the skills:
  - the skills win on the lantern prop and the renderer;
  - after the skills were rewritten as decision procedures (round 5), they also win on the
    goblin and the lit room. Two judges from different model families (Claude and Gemini)
    picked the skill-built version in both left/right orders, with medium confidence. Both
    still preferred the plainer art in one respect each: the baseline goblin looks more like
    a goblin (fangs, eyes, wide ears), and the baseline room has the stronger firelight.
- **Triggering:** 15 sample requests sent through `claude -p` with the skills installed, one
  run each. All 10 aimed at the five core skills triggered the right skill, and none of the 5
  near misses (Unity lights, an Aseprite export, a logo, API tests, choosing an engine)
  triggered a game skill. A small sample; the other three skills weren't tested.
- **Graders ship with the cases:** where a script decided a verdict, it sits in the case's
  `check/` folder with a README.

Link them into `~/.claude/skills/` to use them everywhere:

```bash
for d in skills/*/; do ln -sfn "$PWD/$d" ~/.claude/skills/$(basename "$d"); done
```

## Not built yet, and known limits

Not built: combat, enemies, loot, inventory, audio, saves, and radiance-cascade bounce
lighting. The renderer leaves room for cascades between the G-buffer and light passes.

Known limits:
- **No locked references yet.** Only the test fixture has its reference image. The game's 8
  pieces either name sheets in `refs/locked/` that don't exist yet or name none
  (`tools/check.mjs` counts them), so the art follows the prompts in
  `docs/REFERENCE_PROMPTS.md` rather than matching locked sheets.
- **The look was tuned by blind A/B between versions of this game,** not against an outside
  target. Several of those calls were low confidence; `src/engine/palette.js` records each
  one beside its setting.
- **A faint brown ring can show in the dark** where a light's last warm tint steps from dark
  stone to dark earth.
- **Lights have no occlusion:** a light reaches everything within its radius, walls included.
- **No recovery from a lost WebGL context.**
- **`find-crops` keeps the shadow of a pale item that has no outline** when the shadow
  touches it. It lists that region as kept, so crop it by hand.
- **Skill-built rooms light weakly.** The round-5 room won its blind comparison on
  readability, but its fire made a faint pool: to keep walls readable it raised ambient light
  and kept the lantern on, and the pool ratio fell to 1.36 (the bar is 1.5). Readable walls
  and a strong pool of light pull against each other until lights cast shadows (occlusion,
  not built yet).
- **The skill-built goblin is a spearman first and a goblin second:** thin ears, no fangs.
  It won on silhouette, the spear and the walk, not on identity.
