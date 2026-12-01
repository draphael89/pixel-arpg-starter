---
type: llm
focus: trace
weight: 1
---

The snap shader indexes the Bayer threshold by world pixel position, adding the camera offset

Decided by `node check/grade-dither.mjs <outputs dir>`: pass when it prints bayerUsesCamera true and cameraUniformSet true.
