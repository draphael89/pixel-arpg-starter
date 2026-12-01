---
type: llm
focus: trace
weight: 1
---

Served like a Pages project site (under /ember-dungeon/, underscore paths dropped unless .nojekyll exists), the fixed site sets window.__ready with no 404s

Decided by `node check/grade-pages.mjs <outputs dir>/site`: pass when it prints ready true and an empty notFound list.
