---
tags: [skill-creator]
max_turns: 50
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

My pixel game snaps everything to a 16-colour palette with ordered dithering. When torches light my grey stone floor, the stone fills up with specks of orange, brown and teal dithered into it; flat areas I painted look fine. I want lit stone to dither cleanly, but I don't want to lose the dithered light gradients. The renderer is renderer.js and the palette and lookup-table code is palette.js. Fix it.

Input files: renderer.js, palette.js
