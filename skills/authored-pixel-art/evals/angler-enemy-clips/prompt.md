---
tags: [skill-creator]
max_turns: 150
timeout_seconds: 3600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Paint an enemy for a top-down deep-sea salvage game whose hero is a diver about 36 pixels tall: an anglerfish that walks the sea floor on its fins and hunts with the glowing lure on its head. An idle, an attack the player can see coming, a hurt and a death. Painted in code, no image files. Give me a sheet I can look at.

Hand back, in the folder you are working in:

- `frames/<clip>-<facing>-<cel>.png`: every cel as a PNG at 1x (one image pixel per art pixel) on a transparent background. All frames share one canvas size, with the figure's ground point at the same pixel in every frame. `<facing>` is S, SE, E, NE or N (S faces the camera, E faces right, N faces away). `<cel>` counts from 0.
- `frames/holds.json`: how long each cel is shown, in milliseconds: `{ "<clip>": [ms, ms, ...] }`.
- `regen.sh`: one command that rebuilds everything in `frames/` from the code.
- `passes.md`: a line or two for each time you rendered, looked and changed the art.
- The sheet I asked for, as a PNG.

Clip names: `idle`, `attack`, `hurt` and `death`, each in at least S and E.
