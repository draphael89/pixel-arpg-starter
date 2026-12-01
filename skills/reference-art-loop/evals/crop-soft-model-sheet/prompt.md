---
tags: [skill-creator]
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

I generated a props reference sheet with an image model (props_sheet.png). It's a plain light grey background, a bit noisy, and the items have soft shadows under them. Left to right: a lit brazier, an unlit brazier, a pillar, a broken pillar, an urn, a smashed urn and a pile of rubble. Give me the crop rectangle [x, y, w, h] for each item so I can wire them into my art registry (save them as crops.json, a list of {name, rect} in that order), and make one image that puts the lit brazier's crop next to my current code render of it (brazier.png, a 16x24 pixel render) at the same size so I can compare them.

Input files: props_sheet.png, brazier.png
