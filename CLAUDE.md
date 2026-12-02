# pixel-arpg-starter: notes for agents

Top-down pixel ARPG on the web. All art is painted in code and matched against locked
reference images; WebGL2 lights it and snaps it to a palette. Read README.md for the
architecture and docs/WORKFLOW.md for the art loop.

## Rules

- **No build step and no dependencies.** Plain ES modules with JSDoc types, served as is.
- **Keep `src/engine/rng.js`, `pixelbuf.js`, `palette.js`, `src/art/**`, `src/world/**` and
  `src/game/*` (except `game.js`) DOM-free.** They run in the page, in the bake worker and in
  Node: `tools/check.mjs` and `tools/probe.mjs` play the combat sim headless. Only
  `renderer.js`, `input.js`, `loop.js`, `audio.js`, `src/game/game.js`, `main.js` and `gallery.js`
  may touch the DOM, WebGL or WebAudio. Sound synthesis (`src/engine/sfx.js`) is DOM-free.
- **Everything that changes during play advances in the sim's `update()`, inside the fixed
  tick.** That covers combat, particles, shake, hitstop and slow motion. `render()` only draws.
  A seed and a scripted input must give the same `sim.hash()`; `check` tests this.
- **`src/world` never imports `src/game`.** Floors name enemy types as strings
  (`ENCOUNTERS` in floorgen.js); `ENEMY_TYPES` in `src/game/enemies.js` gives them behaviour,
  and `check` fails if the two disagree.
- **Every random choice goes through `src/engine/rng.js`.** No `Math.random` in art or world
  code. Art is seeded by its id plus the caller's seed, never by list position.
- **Painters pick colours from `RAMPS`**, not raw hex.
- **New art:**
  - add it under `src/art/pieces/<family>/`;
  - import it in `src/art/index.js`;
  - give it `ref`, `refRect`, `notes` and gallery `variants`.
- **Creatures use the creature kit** (`src/art/pieces/creature.js`). Parts are ellipsoids,
  sphere-chain limbs and 1 px segments in the creature's own frame, ray-cast into a z-buffer.
  `enemies/skeleton.js` is the model. Every enemy registers `poses` (pose name to frame count)
  and takes `{ facing, frame, moving, pose, elite }`. `check` bakes every pose its behaviour asks
  for.
- **Any art the floor bake places must also go into the floors kit:** add it to `COPIES` and
  the generated `art-index.js` in `tools/sync-skills.mjs`. Otherwise
  `skills/seeded-dungeon-floors` stops baking on its own.
- **Never edit `refs/locked/*`.** `refs/fixtures/` is a pipeline test, not art.

## Verify your own work

- After changing a painter, run `node tools/sheets.mjs --only <id>` and look at
  `out/sheets/<id>.png`: REF beside SNAPPED.
- After changing lighting, the renderer or the bake, run `node tools/capture.mjs --seed 7`
  and look at `out/captures/`.
- After changing combat or effects, capture a strip and look at the frames one by one:
  `node tools/capture.mjs --seed 7 --views final --script up:20 --eval "(__game.spawn('skeleton', -24, -6), __game.step(24), true)" --strip 16 --strip-step 2 --strip-eval "__game.input.tap('attack', 1)"`.
- After changing enemy stats, encounters or player moves, run `node tools/probe.mjs` and
  `node tools/probe.mjs --run`, and compare them with the numbers in the README.
- After changing any attack timing, run `node tools/framedata.mjs` to regenerate
  `docs/COMBAT.md`. Keep the tell language in it true: red only ever means "about to hurt you".
- After changing sounds, run `node tools/sfx.mjs`. It must pass.
- To prove a change works in the running game or gallery (input, floors, pause, views,
  gallery controls), follow `.claude/skills/verify-pixel-arpg/SKILL.md`. It drives the page
  with real key presses and keeps evidence in `out/verify/<run>/`.
- Before calling anything done, run `node tools/check.mjs`. It must pass.

`tools/capture.mjs` drives Playwright's `chrome-headless-shell` and always kills it. Never
run the system Google Chrome headless on this machine.

## Debug handle

In the page, `window.__game` provides:
- `step(n)`, `pause(on)`, `capture(view)` (a PNG data URL), `setView(v)`, `descend()`,
  `restart()`, `teleport(x, y)`, `hud(on)` and `info()` (which includes `sim.summary()`);
- `spawn(type, dx, dy, elite)` drops an alerted enemy near the player; `sim` is the combat sim
  itself;
- scripted input through `input.hold/release/tap/releaseAll`, with the actions up, down,
  left, right, attack, heavy (hold it to charge), dodge, interact, mute, view and newFloor.
  Pause with `pause(on)`, not an action.
