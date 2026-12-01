---
tags: [skill-creator]
max_turns: 120
timeout_seconds: 3600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Build a small playable proof of concept for my browser game: one dungeon room (stone floor and walls drawn in code, no image files), a brazier that lights the room, and a player you can walk around with WASD or the arrow keys, rendered in WebGL2 with the colours snapped to a fixed palette. No build step, no npm packages. Make it testable without a person: expose window.__game with `ready` (true once the room is up), `step(n)` (advance n fixed ticks), `input.hold(action)` and `input.release(action)` for 'left', 'right', 'up' and 'down', `info()` returning at least {x, y} for the player, and `capture()` returning a PNG data URL of the frame. Loading index.html with `?paused=1` must start the game paused, so `step(n)` alone advances time and identical steps give identical frames. Put everything in this folder with an index.html.
