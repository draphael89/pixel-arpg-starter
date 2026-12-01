# Descend to a new floor

The player goes down a floor by walking onto the glowing 2×2 stairs, which are placed in the
room farthest from the start, or by pressing `N`. The screen fades out while the next floor
bakes in a Web Worker, then fades in on the new floor. The HUD's depth goes up by one. Depth N
of a run is always the same floor, whichever way the player gets there.

## Sub-features

- `descend-stairs` takes the player down a floor upon reaching the stairs.
- `descend-key` builds and enters the next floor when `N` is pressed.
- `descend-fade` shows `descending` in the HUD and fades the old floor out, then fades in on
  the new floor at its start.
- `descend-deterministic` gives depth N of a run seed the same floor seed, layout and start
  position every time.

## How to get to it (user POV)

- Walk the hero onto the glowing stairs; the help bar says "find the glowing stairs".
- Press `N`. The help bar lists it as "N new floor".

## Driving it with arpg.mjs

Preconditions:

- A healthy run at the baseline: `node .claude/skills/verify-pixel-arpg/arpg.mjs open game`
  shows `depth 0  ·  run seed 7  ·  play`, with `floorSeed 3590315223`.
- Real time, not paused (`"paused": false`). The worker bake and the fade happen only in real
  time.

- **Before.** Capture depth 0. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs shot descend-stairs-before`. The HUD reads `depth 0  ·  run seed 7  ·  play`.
- **Walk to the stairs.** Steer with WASD to the stairs. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs walk-to stairs`. It prints `"reached": true` after about 16 s of real time. `start.pathTiles` is 90, `end.depth` is 1, `end.floorSeed` is 748811360, `end.state` is `play`, and `recentres` is 0. A `walk-trace-*.json` records the route.
- **After.** Capture depth 1. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs shot descend-stairs-after`. The HUD reads `depth 1  ·  run seed 7  ·  play`, and the screenshot shows a different room with the hero at the new start.
- **New floor key, mid-fade.** Reset, wait for the boot fade-in to end, then press `N` and capture the screen in the same command. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs open game`, then `node .claude/skills/verify-pixel-arpg/arpg.mjs shot descend-key-before`, then `node .claude/skills/verify-pixel-arpg/arpg.mjs key KeyN --shot descend-fade-mid`. `after.depth` is 1, `after.floorSeed` is 748811360 and `after.state` is `descending`. The HUD reads `depth 1  ·  run seed 7  ·  descending`. `descend-fade-mid.png` shows the depth-0 start room dimmed under that HUD; the old floor is fading out. This held 5 times out of 5 when `N` came a second or more after `open`.
- **New floor arrives.** Read the state a moment later. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs state`, then `node .claude/skills/verify-pixel-arpg/arpg.mjs shot descend-key-after`. The HUD reads `depth 1  ·  run seed 7  ·  play` and `game.floorSeed` is 748811360, the same floor the stairs led to.
- **Clean page.** Check for errors. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs errors`. `page` is `[]`: no worker failure (`[game] bake worker failed`) and no `could not build floor`.
- **Stepped, for exact repeats.** Reopen paused and walk on the stepped clock. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs open game --query "seed=7&paused=1"`, then `node .claude/skills/verify-pixel-arpg/arpg.mjs walk-to stairs --clock step`. It reaches depth 1 in under a second of wall time with the same `floorSeed`. This path bakes on the main thread and skips the fade, so it does not prove `descend-fade`.

## Gotchas

- The fade-out starts from wherever the fade is. In the first 0.3 s after `open game` the
  boot fade-in is still running, so an early `N` finishes in a few ticks and `after.state`
  may already read `play`. Wait a second after `open` (taking the `before` shot is enough)
  before proving `descend-fade`.
- The descent lasts about 0.3 s: the fade-out, then the worker bake. A separate `shot` command
  usually connects too late to see it. Capture it with `key KeyN --shot <name>`, which
  screenshots in the same connection. The fade-in on the new floor is not captured; report
  that half as unverified if it matters.
- Wait for `play` (`state`) before capturing the new floor; `walk-to` waits on its own.
- `N` only works while the state is `play`. A second `N` during a descent is ignored.
- The HUD shows the run seed, not the floor seed. Read `game.floorSeed` from `state` to compare
  floors.
- `walk-to stairs` reads the layout from `__game.world.floor` to plan, then presses only WASD.
  If it prints `stuck at (x, y)`, read the newest `walk-trace-*.json`. The fault is either a
  steering limit or a real collision bug. Report it; never replace it with `__game.descend()`.
- The stairs fire when the feet point enters any of the four stairs tiles. Standing beside
  them does nothing.
- Back on the game after the gallery's "back to the game" link, there's no `?seed`, so the
  run seed is random. Use `open game` to return to seed 7.
