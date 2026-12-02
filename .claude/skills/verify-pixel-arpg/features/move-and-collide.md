# Move and collide

The player walks the hero around the dungeon with WASD or the arrow keys. The hero speeds up
and slows down smoothly, turns to face any of eight directions, plays a walk cycle while
moving, and stops against walls instead of passing through them.

## Sub-features

- `move-wasd` moves the hero with `W` `A` `S` `D`.
- `move-arrows` moves the hero with the arrow keys.
- `move-diagonal` moves diagonally when two direction keys are held, at the same speed.
- `move-facing` turns the figure toward the direction of travel: `facing` 0 is south, 2 east,
  4 north and 6 west, with the odd numbers between them.
- `move-animate` advances the walk frame (`frame` 0 to 3) while moving and returns it to 0 at
  rest.
- `move-collide` stops the hero's feet at a wall, so holding the key longer gains nothing.

## How to get to it (user POV)

- Press and hold `W`, `A`, `S` or `D` on the game page.
- Press and hold the arrow keys on the game page.
- Hold two keys at once to move diagonally.

## Driving it with arpg.mjs

Preconditions:

- A healthy run at the baseline: `node .claude/skills/verify-pixel-arpg/arpg.mjs open game`
  shows `depth 0  ·  run seed 7  ·  play`, with the hero at `x 200, y 734`, `facing 0`.
- The game is running, not paused (`state` shows `"paused": false`).

- **Before.** Capture the start. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs shot move-before`. The hero stands at the start in the first room, facing south.
- **Walk east (WASD).** Hold `D` for a second. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs key KeyD --hold 1000`. `after.x` is about 268 (from 200), `y` stays 734, and `facing` goes from 0 to 2.
- **Walk west into the wall (arrows).** Hold the left arrow for two seconds. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs key ArrowLeft --hold 2000`. `after.x` is exactly 148 and `facing` is 6. That is where the feet box meets the room's west wall (column 8), well short of the roughly 168 px of travel two seconds would allow.
- **Push against the wall.** Hold left again. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs key ArrowLeft --hold 500`. `x` stays exactly 148 while the tick advances by about 30.
- **Diagonal.** Hold up and right together. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs key ArrowUp ArrowRight --hold 300`. Both `x` and `y` change (about 148 to 165, and 734 to 717), and `facing` is 3 (north-east).
- **After.** Capture the result. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs shot move-after`. The hero is near the room's west wall and has turned.
- **Exact stride (stepped).** Reopen paused and step while holding `D`. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs open game --query "seed=7&paused=1"`, then `node .claude/skills/verify-pixel-arpg/arpg.mjs key KeyD --ticks 30`. `tick` goes from 0 to 31, `x` from 200 to exactly 239.84, `facing` to 2, and `frame` is 1 (mid-stride). Run `node .claude/skills/verify-pixel-arpg/arpg.mjs frame move-stride` to capture the pose.

## Gotchas

- `after` is read 80 ms after the keys go up, so the hero has usually stopped and `frame` is
  back to 0. Prove the walk cycle with the stepped recipe, which reads one tick after release.
  `node tools/check.mjs` (walk-frames, walk-motion) checks that the poses really differ.
- Real-time distances depend on how many ticks fit in the hold, so allow a pixel or two.
  Collision stops (`148`) and stepped values are exact.
- The hero accelerates (900 px/s²) to 84 px/s, so short holds cover less than 84 px per
  second.
- Keys pressed while the game is paused don't move anything until a tick runs, though a tap
  is remembered for the next tick. `--ticks` refuses to run unless the game is paused.
- `KeyE` and `Enter` are bound to `interact`, which nothing uses yet. Pressing them changes
  nothing.
- Never prove movement with `__game.teleport()` or `__game.input.hold()`: they skip the key
  bindings.
