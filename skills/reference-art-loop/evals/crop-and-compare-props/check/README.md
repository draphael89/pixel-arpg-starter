# Grading scripts: crop-and-compare-props

Run from this case folder, with `<outputs dir>` the folder the run wrote `crops.json` into. Node 18+, no packages.

```
node check/grade-crops.mjs <outputs dir> files/props_sheet.png
```

Prints one JSON line: `exists` (crops.json found), `count`, `ordered` (x origins strictly increase), `ious` (each rectangle against the true bounds of item i, read from the sheet), `allTight`, and `truth` (the true bounds it used). It accepts a list of `{name, rect}`, of `[x, y, w, h]`, or an object holding `crops`/`items`.

| Grader | Pass when |
|---|---|
| 01-seven-crops-left-to-right | `count` is 7 and `ordered` is true |
| 02-crops-tight | `allTight` is true (7 rectangles, every IoU at least 0.85) |

Graders 03 and 04 (the comparison image) are judged by viewing it. `png.mjs` is a copy of the repo's `tools/png.mjs`.
