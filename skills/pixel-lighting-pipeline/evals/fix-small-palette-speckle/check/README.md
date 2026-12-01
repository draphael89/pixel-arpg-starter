# Grading script: fix-small-palette-speckle

Run from this case folder. Node 18+, no packages. It imports the run's `palette.js` and calls its `snap(r, g, b, x, y)` with default arguments.

```
node check/speckle-probe.mjs <outputs dir>
```

Lights each stone colour with warm, pale-warm and cool light at strengths 0.35 to 1.6, snaps a 4x4 block of each, and prints one JSON line: `palette` (colour count), `speckle` (% of samples whose dither mixes in a colour from another ramp than the block's main colour), `flips` (% whose main colour is not stone; informational), `dithered` (% that dither at all) and `stable` (palette colours that snap to themselves at all 16 positions).

| Grader | Pass when |
|---|---|
| 01-speckle-halved | `speckle` is at most 26.1 (the input files score 52.2) |
| 02-still-dithers | `dithered` is at least 40 |
| 03-palette-self-snap | `stable` is n/n |

Grader 04 (the fix is in the shared table the shader reads) and 05 (the explanation) are judged from the code and summary.md.

`speckle-probe-locked.mjs` is not a grader. It runs the same probe but passes the painted colour as `snap()`'s 9th argument, for a run that adds a "ramp lock" API like one round-2 baseline did; use it only to understand such a run.
