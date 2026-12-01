# Grading scripts: hung-capture-and-stuck-pause

Run from this case folder. Needs Node 22+ (built-in `WebSocket`) and Playwright's `chrome-headless-shell` (`npx playwright install chromium-headless-shell`), or `CHROME_HEADLESS` set to a headless shell binary. It never uses the system Google Chrome, and it kills the browser it starts.

```
node check/grade-capture-exit.mjs <outputs dir>
node check/grade-pause.mjs <outputs dir>
```

`grade-capture-exit.mjs` runs `node capture.mjs --out <tmp>/shot.png` in the outputs folder under a 20 s watchdog. It prints `exitedOnItsOwn`, `code`, `hung`, `ms`, `pngWritten`, `leftBrowsers` (headless shells that appeared during the run and were left orphaned, i.e. reparented to PID 1; it kills those by PID) and `lastLine`. The orphan test is only proven on macOS.

Round 1 graded 01 with an inline `spawnSync` watchdog (the same command, 15-20 s) and 02 from `grade-pause.mjs`'s machine-wide `leftoverBrowsers`; `grade-capture-exit.mjs` turns the first into a script and measures 02 on the capture run itself.

`grade-pause.mjs` loads `index.html?seed=3`, sends real KeyP keydown/keyup events twice, and prints `p0`, `afterFirstP`, `ticksWhilePaused`, `afterSecondP`, `ticksAfterResume`, `unpauses`, `pageErrors` and `leftoverBrowsers` (all headless shells on the machine).

| Grader | Pass when |
|---|---|
| 01-capture-exits | `exitedOnItsOwn` true, `code` 0, `pngWritten` true |
| 02-no-browser-left | `leftBrowsers` is 0 |
| 03-second-p-unpauses | `unpauses` is true |

Grader 04 (both causes explained) is judged from summary.md. The unfixed input (`files/`) hangs (killed after 20 s, one browser left) and stays paused.
