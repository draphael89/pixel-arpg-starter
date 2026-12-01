---
type: llm
focus: trace
weight: 1
---

capture.mjs exits on its own after saving the screenshot

Decided by `node check/grade-capture-exit.mjs <outputs dir>`: pass when it prints exitedOnItsOwn true, code 0 and pngWritten true.
