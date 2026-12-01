# pixel-arpg-starter verification map

This folder is the maintained source for verifying what a player can do in pixel-arpg-starter.
Read this index before you drive the app, then follow the matching feature file as the recipe.

## Baseline preconditions

- Start a run from the repo root with `node .claude/skills/verify-pixel-arpg/arpg.mjs launch`
  (seed 7, real time). It prints `"ready": true` and the HUD `depth 0  ·  run seed 7  ·  play`.
- On seed 7, depth 0 has floor seed `3590315223` and the hero starts at `x 200, y 734` facing
  south (`facing 0`). Depth 1 has floor seed `748811360`.
- `node .claude/skills/verify-pixel-arpg/arpg.mjs doctor` reports `"healthy": true`.
- Drive only a run this verification started; never `http://127.0.0.1:5173`.

## Driving conventions

- Every command in the feature files is literal and runs from the repo root as
  `node .claude/skills/verify-pixel-arpg/arpg.mjs <command>`. Keep quoted names and flags as
  written.
- Start every recipe from the baseline. `node .claude/skills/verify-pixel-arpg/arpg.mjs open game`
  resets to it: a reload with the run seed, depth 0, the hero at the start.
- Act only with `key`, `click`, `type`, `choose`, `walk-to` and documented URL options. Read
  with `state`, `shot`, `frame` and `errors`.
- Prefer the stable handles: key codes, `#hud` text, the link texts, `#filter`, `#scale`,
  `#mode`, `#count`, `section.piece h2`. Don't use pixel coordinates.
- Real-time numbers (positions after `--hold`) can vary by a pixel or two between machines.
  Stepped numbers (`--ticks`, `--clock step`) are exact.
- The app keeps no data, so nothing needs restoring after a recipe. `open game` is the reset.

## Proof and skip reporting

- Capture the action and the resulting state: a `shot` before, the action, and a `shot` after.
  `actions.jsonl` records before and after state for every command on its own.
- UI proof is a screenshot showing the HUD or the gallery header, plus the state JSON beside it.
- Changed state needs a second view: the `#hud` text and `info()` must agree.
- Name each artifact after the feature and entry point, for example
  `shot descend-stairs-after` or `shot gallery-link-after`.
- Report a path you could not drive with the command you ran and the precondition that was
  missing.
- Don't report a skipped entry point as verified through a different one.
- Evidence lives in `out/verify/<run-id>/` and survives `cleanup`.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the behavior a player
sees. Then come exactly four H2 sections, in this order:

1. `Sub-features`: short IDs, one line per behavior.
2. `How to get to it (user POV)`: every entry point a player has.
3. `Driving it with arpg.mjs`: starts with `Preconditions:`, then labeled bullets, each pairing
   a player action with an exact command and the result you can observe.
4. `Gotchas`: traps that waste or invalidate a run.

Keep implementation details out unless they change how you drive or what you observe.

## Features

- [Move and collide](./move-and-collide.md): walking with WASD or the arrows, eight facings,
  walls that stop the hero.
- [Descend to a new floor](./descend.md): walking onto the stairs, or the `N` key, with the
  worker bake and fade, and the same floor either way.
- [Debug views](./debug-views.md): `V` cycles seven lighting views, and `?view=` starts in one.
- [Pause](./pause.md): `P` freezes and resumes the simulation, `?paused=1` boots paused, and a
  paused game can be stepped.
- [Art gallery](./art-gallery.md): reached from the help-bar link or its URL, with filter,
  scale, compare mode and the link back to the game.

Not mapped, because there is nothing a player can see yet: the `interact` action (`E`,
`Enter`). The README's lighting tuning options (`?deadzone`, `?tone`, `?falloff`,
`?lightgain`, `?lightradius`, `?lantern`, `?ambient`, `?dither`, `?crossperp`, `?scale`,
`?worker=0`) are developer switches. Verify them by `open game --query ...` plus a `frame`
when a change touches them.
