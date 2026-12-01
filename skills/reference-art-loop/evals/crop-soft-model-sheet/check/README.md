# Grading scripts: crop-soft-model-sheet

Run from this case folder. Node 18+, no packages.

```
node check/grade-soft-crops.mjs <outputs dir>
```

Prints one JSON line: `count`, `names` (as written in crops.json), `ious` (rectangle i against the generator's true bounds for item i, from `soft-sheet-truth.json` beside the script; shadows and neighbours excluded) and `allTight`.

| Grader | Pass when |
|---|---|
| 01-seven-crops-in-order | `count` is 7 and `names` follow the prompt's order (brazier_lit ... rubble, or equivalent names) |
| 02-crops-match-items | `allTight` is true (7 rectangles, every IoU at least 0.85) |

Graders 03 and 04 (the comparison image) are judged by viewing it.
