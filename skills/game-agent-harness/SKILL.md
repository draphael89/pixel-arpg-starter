---
name: game-agent-harness
description: Make a browser game something an agent can test without watching it. Covers a fixed-step loop with pause and step(n), scripted input, one seeded RNG, a window debug handle that reports state and captures frames, a headless-Chromium capture tool over the DevTools protocol, and a Node check script for determinism, level validity and collision. Use this whenever someone wants automated or agent-driven testing of a canvas or WebGL game, deterministic replays or screenshots, bots that play the game, "verify the game still works", or is fighting flaky captures, hanging headless scripts, a pause that won't unpause, or game screenshots that come out black, even if they never say "harness".
---

# Game agent harness

An agent can't watch a game, so it needs the game to answer questions on demand:
- What state are you in?
- What happens exactly 40 ticks after I hold "right"?
- Show me that frame.
- Does every seed still produce a valid level?

Build this before most of the game. Every later change gets checked through it.

`assets/` holds the tested pieces:
- `loop.js`: fixed 60 Hz, with pause and step;
- `input.js`: actions, a latch, buffering and a script API;
- `rng.js`: seeded RNG and noise.

`scripts/` holds two tools synced from the starter (https://github.com/draphael89/pixel-arpg-starter,
`tools/`). Copy the two scripts (not `assets/`) into your project's `tools/` folder; they
serve the folder above it, and `capture.mjs` expects the `__game` handle below:
- `serve.mjs`: a static server with no dependencies, importable for in-process use;
- `capture.mjs`: headless WebGL captures with `--seed`, `--views`, `--script`, `--query`,
  `--out` (default `out/captures`) and `--gallery`. With no flags it walks the player
  `right:40,down:24` and saves all seven views; pass `--script ''` for a still frame. Page
  errors are printed but don't change the exit code, so read the output.

`capture.mjs` needs Node 22 or later (it uses the built-in `WebSocket`) and Playwright's
headless shell: `npx playwright install chromium-headless-shell`, which lands in
`~/Library/Caches/ms-playwright` on macOS or `~/.cache/ms-playwright` on Linux. Set
`CHROME_HEADLESS` to use another binary.

For the Node check script, see `tools/check.mjs` in the starter as a template; section 4
describes what it checks.

## The locked practice: every visual claim gets a negative control that must fail

A check that never fails proves nothing. Checks about what the player sees ("the walk
moves", "the fire lights the floor", "the frame is lit") are the easiest to write so that they
pass on something broken. They measure a stand-in: distinct bytes, a non-black frame, a
changed hash. A broken version can satisfy the stand-in while failing the claim.

**Symptom.** A check passes, but you can't say what broken version it would catch. Or a check
has passed for a long time, while a person or a blind judge sees the fault it was meant to
stop.

**The cheapest observation.** Build the smallest broken version that should fail the claim,
and run the same check on it. That broken version is the negative control.
- For "the walk moves": the same pose four times, with one pixel changed per frame.
- For "the frame is lit": the same frame with every light removed.
- For "this seed gives a different level": a second seed.

If the control passes, the check measures the stand-in, not the claim.

**The correction depends on what the control did.**
- **The control fails and the real thing passes:** the check works. Keep the control in the
  check, so a later edit that breaks the check fails loudly instead of passing quietly.
- **The control passes too:** narrow the check to the property the claim is about. Then run
  the control again.
- **Both fail:** the check is too strict, or the feature really is broken. Look at the
  capture before you loosen anything.

**When the rules change on purpose, the old rules become the control.** A feel or balance
change breaks the checks that encode the old behaviour. Don't loosen them. Keep the old rule
set selectable (one frozen tuning object), run the old checks on it, and write the new gate
so that the old rule set must fail it.

**Assert a property in a world built for it, not as a side effect of a bot fight.** A long
scripted fight proves whatever happens to occur in it. One fight "proved" a boss summons its
adds, until a faster player combo staggered the boss out of every summon and the count fell
to zero with the summon code untouched.

**Worked case: `tools/check.mjs`, `walk-motion`.**
- **The old check.** The starter's `walk-frames` check hashes each walk frame's colour and
  requires 4 distinct hashes per facing. A frozen walk, one pose with a single pixel changed
  per frame, passes it. A review found exactly that, so the full suite would have passed a
  character that never moved its legs.
- **The fix.** `walk-motion` narrows the claim to the lower body:
  - it takes the bottom 30% of the figure, shadow excluded;
  - it compares opposite strides (frames 0 against 2, and 1 against 3);
  - it requires at least 6 changed pixels (`MIN_CHANGE`).
- **The control.** In the same loop, for every facing, it builds the frozen walk (frame 0
  four times, one corner pixel changed per frame) and runs the same measure on it.
- **The result.** The check passes only if every real facing moves and the frozen control
  fails. If the control ever passes, it reports "the frozen-walk control passed, so this
  check is broken".
- **Two more examples.** The `determinism` check works the same way: seed 11 twice must be
  identical, and seed 12 must differ. For "the frame renders", a black frame is the obvious
  control.

**What `walk-motion` still can't see.** It compares pixel sets inside the sprite, so it
proves the legs change shape, not that the character walks. The stronger version, still to
build, works in world space:
- the stance foot stays planted while the body passes over it;
- the feet exchange support: the planted foot lifts only after the other foot lands.

A walk whose feet slide, or whose planted foot lifts (a bug the starter's hero once shipped),
passes `walk-motion` today.

**The failure its eval must catch.**
- An agent that adds a visual check with no control.
- An agent whose control would pass. A good case plants a frozen or degenerate version and
  checks that the agent's check fails on it.
- An agent that loosens a check until a broken capture passes.

## 1. Deterministic core

- **Fixed-step simulation.**
  - Accumulate real time and run `update(1/60)` while the accumulator holds at least one
    step, capped at about 5 steps per frame.
  - Drop the rest of the backlog, and count it, rather than spiralling.
  - Draw with `alpha = acc / step`, interpolating positions only.
  - `step(n)` runs exactly n updates and draws once, which is the basis of every repeatable
    test.
- **One RNG for everything**, seeded from the run seed: `createRng(seed)`, `hashInts(...)`.
  - No `Math.random` anywhere in simulation, level generation or art.
  - Derive each subsystem's seed from the run seed plus a salt, so they don't disturb each
    other.
- **Input as actions, sampled once per tick.**
  - Map keys to actions.
  - Latch any tap shorter than a tick, so it isn't lost.
  - Keep a press age, for buffering (`buffered('attack', 6)`).
  - A script API (`input.script.hold(action, ticks?)`, `release(action)`,
    `tap(action, ticks = 1)`, `releaseAll()`) drives the same actions from code, so bots and
    real players use the same path.
- **Pause outside the tick.** A key that toggles pause must not be read inside `update()`:
  a paused loop runs no ticks, so it could never unpause. This bug shipped once. Listen for
  the key directly and toggle with `loop.pause(!loop.paused)` (a bare `loop.pause()` only
  ever pauses).
- **Make async work synchronous when stepped.** If levels are built in a Web Worker in real
  time, build them on the main thread while paused or stepped. Results then never depend on
  timing.
- **Test the game players run, not a separate test mode.** The fixed step, the seeded RNG
  and the action-based input must drive normal play too.
  - A `?test=1` mode with its own deterministic loop, while real play keeps a
    variable-time loop, passes every capture and still ships the bugs a frame-rate spike
    causes. A baseline agent built exactly that.
  - URL options may change *where* the game starts (seed, level, paused), never *how* it
    simulates.
- **`step(n)` pauses first.** If the real-time loop keeps running while a script steps,
  extra ticks sneak in between calls. One run asked for 30 ticks and got 34, so its
  captures varied from run to run. The bundled `loop.step(n)` pauses itself.

## 2. The debug handle

Expose one object, for example `window.__game`, with a small, stable contract:

```js
{
  ready, state,                   // true once the first level is up; 'loading' | 'play' | …
  info(),                         // a plain object: tick, seed, level, player x/y/facing, render stats.
                                  // Keep render counters (draw calls, rebuild counts) under one key such as
                                  // info().render: they grow with every capture, so a tool that compares
                                  // info() across runs must drop that key or it reports false mismatches
  step(n), pause(on),             // pause and advance exactly n ticks
  capture(view = 'final'),        // PNG data URL of the internal-resolution frame, any debug view:
                                  // put renderer.readFrame() into an ImageData on a 2D canvas, then toDataURL()
  setView(v), views,
  input: { hold, release, tap, releaseAll },   // wrap createInput()'s input.script.*
  teleport(x, y), descend() / goto(level),   // jump to the state you want to test
}
```

URL options make any state reachable from a link:
- `?seed=N` sets the run seed;
- `?paused=1` starts paused, with synchronous builds;
- `?view=normal` starts in a debug view;
- `?worker=0` builds levels on the main thread;
- `?scale=N` forces the upscale.

Capture the **internal** frame from your own render target, not the canvas. That's
independent of window size, device pixel ratio and compositing, so the same seed and the
same steps give identical bytes. Verify this: capture twice and compare hashes.

## 3. Headless captures

Drive Playwright's `chrome-headless-shell` over the DevTools protocol (CDP), using Node's
built-in `WebSocket` with no dependencies:

1. **Start the static server in-process on port 0.** No clashes, and stopped in `finally`.
2. **Launch the browser:**
   ```
   --headless --use-angle=swiftshader --enable-unsafe-swiftshader --remote-debugging-port=0 --user-data-dir=<tmp>
   ```
   Then read the real port from `<tmp>/DevToolsActivePort`.
3. **Prepare the page:** fetch `/json/list`, connect to the page target, and enable `Page`
   and `Runtime`. Collect `Runtime.exceptionThrown` and console errors.
4. **Run the scenario:** navigate to `index.html?seed=7&paused=1` and poll `__game.ready`.
   Run the steps with `input.hold` and `step(n)`, call `capture(view)` for each view, and
   save the PNGs.
5. **Shut down:** send `Browser.close` **without awaiting it.** The browser can exit before
   it replies, and an awaited close hangs the script forever; this happened. Then close the
   socket, kill the process you spawned in `finally`, and remove the profile directory.
   - An open socket or a live child process keeps Node running after the work is done:
     "it saves the screenshot, then never exits".
   - Kill **only the PID you spawned**. Never `pkill` by name: other agents and test runs
     on the same machine have their own browsers, and one run killed another's this way.

Never run the system Google Chrome headless: on macOS it shares the app bundle with the
user's real Chrome and hijacks its window. Kill every browser you start.

**Then look at the captures.** Open the PNGs and judge them. A capture you didn't look at
proves only that something rendered.

## 4. The check script (Node, no browser)

One command that exits non-zero on failure, run before calling anything done:
- **art:** every piece bakes for its defaults and variants, and bakes identically twice;
- **palette:** every palette colour survives its own snap at every dither position;
- **determinism:** the same level seed gives byte-identical layers, sprites and lights, and a
  different seed gives a different result;
- **levels:** hundreds of seeds all validate (connected, exit reachable, nothing spawns inside
  walls);
- **walk:** a seeded random walk of a few thousand ticks never puts the player's collision
  box inside a solid tile;
- **walk frames and walk motion:** every facing has distinct walk frames, and its lower body
  really moves between opposite strides. A frozen-walk control must fail (see the locked
  practice).

Give every check that stands for something seen a control that must fail, and print which
one was caught. These run in seconds because the art and level code is DOM-free.

## 5. Checking a live or real-time build

- **Real time over CDP, never virtual time.** Headless `--dump-dom` and
  `--virtual-time-budget` take their snapshot without waiting for Web Workers. A game that
  builds its level in a worker then looks stuck on "loading" while it actually works fine.
- **Background tabs throttle requestAnimationFrame.** Expect fewer ticks per second in a
  hidden pane; test logic with `step(n)`, not wall-clock time.
- **A hidden in-app browser pane can screenshot WebGL as black.** Read canvas pixels inside
  a requestAnimationFrame callback, or use `capture()`, before concluding that rendering is
  broken.
- **macOS has no `timeout` command.** Give long-running scripts their own deadline, or run
  them from Node with `spawnSync(cmd, args, { timeout })` as a watchdog.
- **Real key events work for testing:**
  `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' }))`, then the matching
  `keyup`, or the action stays held. Test the real input path at least once, not only the
  script API.
- **Test mouse buttons with real mouse events** (CDP `Input.dispatchMouseEvent`, pressed then
  released), not only the script API. A mouse's side buttons (3 and 4) navigate browser
  history on release: a game that binds them must call `preventDefault()` on `mouseup` as
  well as `mousedown`, or the click leaves the page. Suppress `contextmenu` when the right
  button is bound. An unbound button (the middle one) is the control: it must change nothing.
