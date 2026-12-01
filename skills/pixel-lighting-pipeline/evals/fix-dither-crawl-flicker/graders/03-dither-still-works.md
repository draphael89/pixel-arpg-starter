---
type: llm
focus: trace
weight: 1
---

Colours between palette entries still dither (the fix does not switch dithering off)

Decided by `node check/grade-dither.mjs <outputs dir>`: pass when ditherCellsPct is above 0 (dithering not switched off).
