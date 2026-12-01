---
type: llm
focus: trace
weight: 1
---

Three runs of the capture script with the same seed produce byte-identical PNGs

Decided by `node check/grade-flaky.mjs <outputs dir>`: pass when it prints sameSeedIdentical true.
