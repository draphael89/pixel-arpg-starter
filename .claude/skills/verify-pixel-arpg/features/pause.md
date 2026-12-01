# Pause

The player presses `P` to freeze the game and `P` again to resume. While paused, simulated
time stops: the hero, the flickering lights and the tick counter all hold still. The
`?paused=1` URL option boots the game already paused, which tools and agents use to step it
one tick at a time.

## Sub-features

- `pause-toggle` freezes the simulation on `P` and resumes it on the next `P`.
- `pause-boot` starts the game paused at tick 0 with `?paused=1`, baking on the main thread.
- `pause-step` advances exactly n ticks while paused, with keys held, via `--ticks`.

## How to get to it (user POV)

- Press `P` on the game page. The help bar lists it as "P pause".
- Open `index.html?paused=1`.

## Driving it with arpg.mjs

Preconditions:

- A healthy run at the baseline, in real time: `node .claude/skills/verify-pixel-arpg/arpg.mjs open game`,
  with `"paused": false` in `state`.

- **Running.** Show the clock moving. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs state` twice, about a second apart. `game.tick` goes up by about 60 a second.
- **Pause.** Press `P`. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs key KeyP`. `after.paused` is true.
- **Stays paused.** Read the state twice, a second or more apart. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs state` twice. `game.tick` is identical both times and `"paused": true`. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs shot pause-paused` for the frozen screen.
- **Walk keys do nothing in real time.** Hold `D` while paused. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs key KeyD --hold 500`. `x` and `tick` are unchanged.
- **Resume.** Press `P` again. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs key KeyP`, then `node .claude/skills/verify-pixel-arpg/arpg.mjs state` a second later. `"paused": false`, and `game.tick` has moved on by about 60.
- **Boot paused.** Reload with the URL option. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs open game --query "seed=7&paused=1"`. `after.game.paused` is true and `tick` is 0, and the HUD still reads `depth 0  ·  run seed 7  ·  play`.
- **Step while paused.** Hold `D` for exactly 30 ticks. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs key KeyD --ticks 30`. `tick` goes from 0 to 31 (30 held, then 1 after release), `x` from 200 to exactly 239.84, and the game is still paused.

## Gotchas

- Nothing on screen says the game is paused; the HUD still reads `play`. Prove a pause with
  `tick` frozen across two `state` reads, plus `"paused": true`.
- `P` has its own key listener and works while paused. `V`, `N` and movement are read inside
  ticks, so while paused they wait for the next tick: a tap is remembered, a hold does
  nothing.
- After a pause in real time, the held key is still remembered (the tap latch). The first tick
  after resuming can move the hero by one step.
- A paused boot doesn't take the normal path: it bakes the first floor on the main thread, not
  in the Web Worker, and skips the fade-in. Don't use `?paused=1` to prove boot, descent or
  fade behavior.
- A hidden tab stops the loop (`visibilitychange`). The headless page stays visible, so this
  never triggers here, and it can't be verified with this harness.
- `__game.pause()` and `__game.step()` without held keys are API calls, not the player's
  pause. Prove `pause-toggle` with `key KeyP`.
