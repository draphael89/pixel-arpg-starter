---
tags: [skill-creator]
max_turns: 50
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

My screenshot test is flaky: running `node capture.mjs` twice with the same seed gives different PNGs (the hashes differ), so I can't diff screenshots. Make the captures repeatable without breaking normal play.

Input files: index.html, game.js, capture.mjs
