---
type: llm
focus: trace
weight: 1
---

The page boots in headless Chromium and window.__game.ready becomes true, with no console errors

Decided by `node check/grade-e2e.mjs <outputs dir>`: pass when it prints ready true and an empty pageErrors list.
