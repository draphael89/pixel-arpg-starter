# Debug views

The player presses `V` to switch the whole game screen between the final lit picture and six
debug views of the lighting pipeline, in a fixed order that wraps around. A `?view=` URL option
starts the game in a chosen view.

## Sub-features

- `views-cycle` changes the view on each `V` press: `final` → `lit` → `albedo` → `normal` →
  `height` → `emissive` → `light` → `final`.
- `views-start` boots straight into a named view with `?view=<name>`; an unknown name gives
  `final`.
- `views-persist` keeps the chosen view while the hero walks and across floors.

## How to get to it (user POV)

- Press `V` on the game page. The help bar lists it as "V cycle debug view".
- Open `index.html?view=normal`, or any other view name.

## Driving it with arpg.mjs

Preconditions:

- A healthy run at the baseline, in real time: `node .claude/skills/verify-pixel-arpg/arpg.mjs open game`
  shows view `final` in `state`.

- **Before.** Capture the final view. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs frame views-final` and `node .claude/skills/verify-pixel-arpg/arpg.mjs shot views-final-page`. The frame is the lit, palette-snapped dungeon.
- **Cycle once.** Press `V`. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs key KeyV`. The view goes from `final` to `lit`.
- **Capture what is on screen.** Capture the current view, with no `--view`. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs frame views-after-v`. The JSON says `"view": "lit"`, and the PNG shows the lighting before the palette snap: smooth shading, no dither.
- **Cycle all the way round.** Press `V` six more times, running `node .claude/skills/verify-pixel-arpg/arpg.mjs key KeyV` once per press. The views go `albedo`, `normal`, `height`, `emissive`, `light`, then `final`. Capture any of them with `node .claude/skills/verify-pixel-arpg/arpg.mjs shot views-<name>`.
- **The view survives a new floor.** Reset, press `V`, then `N`. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs open game`, `node .claude/skills/verify-pixel-arpg/arpg.mjs key KeyV` and `node .claude/skills/verify-pixel-arpg/arpg.mjs key KeyN`, then `node .claude/skills/verify-pixel-arpg/arpg.mjs state` a second later. The HUD reads `depth 1  ·  run seed 7  ·  play` and `game.view` is still `lit`.
- **Start in a view.** Reload with the URL option. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs open game --query view=normal`. `after.game.view` is `normal`. `node .claude/skills/verify-pixel-arpg/arpg.mjs frame views-normal-start` shows the normal map: flat floor in lavender, the edges of walls and props in green and cyan, and unlit void in black.
- **Unknown view.** Run `node .claude/skills/verify-pixel-arpg/arpg.mjs open game --query view=bogus`. `after.game.view` is `final` and the page shows no errors.

## Gotchas

- `frame <name> --view X` renders view X no matter what is on screen. It is for looking at a
  view, never for proving that `V` changed the view. Prove that with `frame` without `--view`,
  or with `shot`.
- `V` is read inside a simulation tick. Pressed while the game is paused, it doesn't change the
  view until a tick runs: `key KeyV --ticks 1` while paused changes it, `key KeyV` alone does
  not.
- The HUD doesn't name the view. The page proof is the screenshot, and the number is
  `game.view` from `state`.
- `capture.mjs` captures every view with `__game.capture(view)`. That is a rendering check, not
  a check of the `V` key.
