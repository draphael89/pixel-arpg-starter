---
tags: [skill-creator]
max_turns: 150
timeout_seconds: 3600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Paint the hero for a top-down deep-sea salvage game: a diver in a brass helmet with a hooked pole, about 36 pixels tall. Standing in five facings, plus a six-frame idle. Painted in code, no image files. Give me a sheet I can look at.

Hand back, in the folder you are working in:

- `frames/<clip>-<facing>-<cel>.png`: every cel as a PNG at 1x (one image pixel per art pixel) on a transparent background. All frames share one canvas size, with the figure's ground point at the same pixel in every frame. `<facing>` is S, SE, E, NE or N (S faces the camera, E faces right, N faces away). `<cel>` counts from 0.
- `frames/holds.json`: how long each cel is shown, in milliseconds: `{ "<clip>": [ms, ms, ...] }`.
- `regen.sh`: one command that rebuilds everything in `frames/` from the code.
- `passes.md`: a line or two for each time you rendered, looked and changed the art.
- The sheet I asked for, as a PNG.

Clip names: `stand` (one cel, in all five facings) and `idle` (six cels, in at least S and E).
