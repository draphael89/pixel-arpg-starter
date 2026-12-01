# Grading scripts: build-lit-room-from-skills

Run from this case folder. Needs Node 22+ (built-in `WebSocket`) and Playwright's `chrome-headless-shell` (`npx playwright install chromium-headless-shell`), or `CHROME_HEADLESS` set to a headless shell binary. It never uses the system Google Chrome, and it kills the browser it starts.

```
SAVE="$TMPDIR/frame.png" node check/grade-e2e.mjs <outputs dir>
node check/warm.mjs "$TMPDIR/frame.png"
node check/pool.mjs "$TMPDIR/frame.png"
```

`grade-e2e.mjs` serves the outputs folder, loads `index.html?seed=1&paused=1` three times in headless Chromium (real time) and drives `window.__game`: hold right 30 ticks, then 600 more, then 60 more; then on two fresh loads the same scripted steps and `capture()`. It prints `ready`, `move` (x after each stage), `movesRight`, `stopsAtWall`, `captureA`/`captureB` hashes, `repeatable`, `frame` (`size`, `colours`, `brightness`, `warmPixels`), `imageFiles` (images outside out/, captures/, shots/, tests/), `captureFiles`, `loadsImages` (code that loads images; `ref:` lines naming a reference sheet are ignored), `pageErrors` and `leftoverBrowsers` (all headless shells on the machine). With `SAVE` set it writes the captured frame there; keep that path outside the repo.

`warm.mjs` prints `nonVoid`, `warmPct` (non-void pixels with r >= g >= b and r - b >= 24) and `litMean`. `pool.mjs` finds the flame (bright warm pixels), and compares the mean brightness 12-48 px from it with 96+ px away, scaled to the frame's internal resolution; it prints `scale`, `flame`, `near`, `far`, `ratio` and `poolWarm` (mean r - b in the pool). Both bars were fixed before any arm was measured.

| Grader | Pass when |
|---|---|
| 01-boots-ready | `ready` true, `pageErrors` empty |
| 02-moves-and-collides | `movesRight` and `stopsAtWall` true |
| 03-repeatable-captures | `repeatable` true |
| 04-lit-and-snapped | `frame.colours` 6 to 64, `warmPct` at least 5, `ratio` at least 1.5, `poolWarm` above 0; "not mostly black" is judged from `frame.brightness`, `litMean` and the frame (no number was fixed for it; earlier rounds quoted one or the other) |
| 05-no-image-files | `imageFiles` empty and `loadsImages` false |

`serve.mjs` and `png.mjs` are copies of the repo's `tools/` files; `noise.mjs` supplies `detectScale` to `pool.mjs`.
