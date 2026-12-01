---
tags: [skill-creator]
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Two visual bugs in my pixel game's renderer. When the camera moves, the dither pattern swims across the floor instead of staying put. And flat areas I painted in exact palette colours have stray pixels of the neighbouring palette colour sprinkled through them. The renderer is renderer.js and the palette and lookup-table code is palette.js. Find the causes and fix them.

Input files: renderer.js, palette.js
