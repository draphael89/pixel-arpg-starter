# pixel-arpg-starter: notes for agents

Top-down pixel ARPG on the web. All art is painted in code and matched against locked
reference images; WebGL2 lights it and snaps it to a palette. Read README.md for the
architecture and docs/WORKFLOW.md for the art loop.

## Rules

- **No build step and no dependencies.** Plain ES modules with JSDoc types, served as is.
- **Keep `src/engine/rng.js`, `pixelbuf.js`, `palette.js`, `src/art/**` and `src/world/**`
  DOM-free.** They run in the page, in the bake worker and in Node (the tools import them).
  Only `renderer.js`, `input.js`, `loop.js`, `src/game/game.js`, `main.js` and `gallery.js`
  may touch the DOM or WebGL.
- **Every random choice goes through `src/engine/rng.js`.** No `Math.random` in art or world
  code. Art is seeded by its id plus the caller's seed, never by list position.
- **Painters pick colours from `RAMPS`**, not raw hex.
- **New art:**
  - add it under `src/art/pieces/<family>/`;
  - import it in `src/art/index.js`;
  - give it `ref`, `refRect`, `notes` and gallery `variants`.
- **Never edit `refs/locked/*`.** `refs/fixtures/` is a pipeline test, not art.

## Verify your own work

- After changing a painter, run `node tools/sheets.mjs --only <id>` and look at
  `out/sheets/<id>.png`: REF beside SNAPPED.
- After changing lighting, the renderer or the bake, run `node tools/capture.mjs --seed 7`
  and look at `out/captures/`.
- To prove a change works in the running game or gallery (input, floors, pause, views,
  gallery controls), follow `.claude/skills/verify-pixel-arpg/SKILL.md`. It drives the page
  with real key presses and keeps evidence in `out/verify/<run>/`.
- Before calling anything done, run `node tools/check.mjs`. It must pass.

`tools/capture.mjs` drives Playwright's `chrome-headless-shell` and always kills it. Never
run the system Google Chrome headless on this machine.

## Debug handle

In the page, `window.__game` provides:
- `step(n)`, `pause(on)`, `capture(view)` (a PNG data URL), `setView(v)`, `descend()`,
  `teleport(x, y)` and `info()`;
- scripted input through `input.hold/release/tap/releaseAll`, with the actions up, down,
  left, right, interact, view and newFloor. Pause with `pause(on)`, not an action.
