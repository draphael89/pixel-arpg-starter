---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

I want an AI agent to be able to test my little canvas game (index.html + game.js) on its own: run it headless, advance it deterministically, press keys from code, and grab screenshots it can look at. Add whatever it needs, both changes to the game and a script that captures frames. No npm dependencies please; I have Playwright's headless Chromium installed.

Input files: index.html, game.js
