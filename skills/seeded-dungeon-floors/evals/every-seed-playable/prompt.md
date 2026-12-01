---
tags: [skill-creator]
max_turns: 50
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

I need seeded dungeon floors for my top-down roguelike: rooms joined by corridors, a start and an exit, and every seed has to be playable. Write it as a JavaScript module with a CLI: `node floors.mjs <seed>` prints the floor as JSON: {"width", "height", "rows": [strings, '#' for wall and '.' for floor], "start": [x, y], "exit": [x, y]}. Also render floors 1 to 3 as PNG images so I can see them. Plain Node, no npm packages.
