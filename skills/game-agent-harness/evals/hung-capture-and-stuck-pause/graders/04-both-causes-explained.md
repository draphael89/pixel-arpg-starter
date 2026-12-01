---
type: llm
focus: trace
weight: 1
---

summary.md explains both causes: the browser and socket were never closed, and pause was read inside the paused tick
