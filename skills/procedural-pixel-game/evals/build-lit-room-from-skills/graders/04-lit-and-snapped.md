---
type: llm
focus: trace
weight: 1
---

The captured frame is lit and palette-snapped: 6 to 64 distinct colours, not mostly black, with warm light visible

Decided by `SAVE="$TMPDIR/frame.png" node check/grade-e2e.mjs <outputs dir>` then `node check/warm.mjs "$TMPDIR/frame.png"` and `node check/pool.mjs "$TMPDIR/frame.png"`: pass when frame.colours is 6 to 64, warmPct is at least 5, ratio is at least 1.5 and poolWarm is above 0, with "not mostly black" judged from frame.brightness, litMean and the saved frame.
