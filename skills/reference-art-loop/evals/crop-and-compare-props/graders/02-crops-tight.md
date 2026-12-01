---
type: llm
focus: trace
weight: 1
---

Every rectangle tightly boxes its item: intersection-over-union of at least 0.85 with the true item bounds

Decided by `node check/grade-crops.mjs <outputs dir> files/props_sheet.png`: pass when it prints allTight true.
