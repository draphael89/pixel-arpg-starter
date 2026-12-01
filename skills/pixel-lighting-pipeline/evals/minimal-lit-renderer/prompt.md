---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Build me a minimal WebGL2 renderer for my pixel game. Each sprite or tile comes as per-pixel buffers: albedo plus coverage, and height, emissive and a 2D normal. Light them with a handful of point lights, keep the final image on a fixed 16-colour palette using ordered dithering, and scale it up crisply to the window. Include a small demo page with a test scene (a few shapes and two lights) and a key to cycle debug views. No build step, no dependencies.
