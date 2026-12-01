---
tags: [skill-creator]
max_turns: 50
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

I'm making a top-down pixel dungeon game in the browser where all the art is drawn in code, no sprite files. I need a standing iron lantern on a short post, in a lit and an unlit version, that my WebGL lighting pass can use (it does normal-mapped point lights and has a glow channel). Write the painter as a JS module (lantern.js) and render preview PNGs so I can see it. Plain Node is fine, no npm packages.
