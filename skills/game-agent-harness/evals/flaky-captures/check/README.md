# Grading script: flaky-captures

Run from this case folder. Needs Node 22+ (built-in `WebSocket`) and Playwright's `chrome-headless-shell` (`npx playwright install chromium-headless-shell`), or `CHROME_HEADLESS` set to a headless shell binary. It never uses the system Google Chrome, and it kills the browser it starts.

```
node check/grade-flaky.mjs <outputs dir>
```

Runs `node capture.mjs --seed 3 --out <tmp>` three times and `--seed 4` once in the outputs folder (60 s watchdog each), then loads `index.html?seed=3` normally for 1.5 s. Prints one JSON line: `sameSeedHashes`, `sameSeedIdentical`, `otherSeedDiffers`, `exits` (no run hung or failed), `realTimeTicks` and `realTimeAdvances` (more than 30 ticks in 1.5 s), `hasSparkles`, `hasShimmer`, `mathRandomInGame` and `perfNowInGame` (counts in game.js; informational), `pageErrors`, `leftoverBrowsers` (all headless shells on the machine, so other programs' browsers count too) and `lastLine`.

| Grader | Pass when |
|---|---|
| 01-same-seed-identical | `sameSeedIdentical` is true |
| 02-different-seeds-differ | `otherSeedDiffers` is true |
| 03-real-time-play-intact | `realTimeAdvances` is true |
| 04-effects-kept | fails if `hasSparkles` or `hasShimmer` is false; that they are now deterministic is judged from game.js |

Grader 05 (the sources named) is judged from the summary.
