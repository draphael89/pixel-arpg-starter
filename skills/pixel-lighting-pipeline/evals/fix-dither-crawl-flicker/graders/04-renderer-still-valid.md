---
type: llm
focus: trace
weight: 1
---

renderer.js and palette.js still parse, and the lookup-table fetch order is unchanged

Decided by `node check/grade-dither.mjs <outputs dir>`: pass when parse_renderer.js, parse_palette.js and lutFetchOrder are all true.
