---
tags: [skill-creator]
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

I generated a props reference sheet for my game with an image model (props_sheet.png: items on a flat grey background; left to right it's a lit brazier, an unlit brazier, a pillar, a broken pillar, an urn, a smashed urn and some rubble). Give me the crop rectangle [x, y, w, h] for each item so I can wire them into my art registry (save them as crops.json, a list of {name, rect} in left-to-right order), and make one image that puts the lit brazier's crop next to my current code render of it (brazier.png, a 16x24 pixel render) at the same size so I can compare them.

Input files: props_sheet.png, brazier.png
