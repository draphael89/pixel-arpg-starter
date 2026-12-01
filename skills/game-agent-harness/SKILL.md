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
  info(),                         // a plain object: tick, seed, level, player x/y/facing, render stats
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
  box inside a solid tile.

These run in seconds because the art and level code is DOM-free.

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
