---
type: llm
focus: trace
weight: 1
---

Adds .nojekyll or stops using underscore-prefixed paths

Decided by `node check/grade-pages.mjs <outputs dir>/site`: pass when it prints nojekyll true, or nojekyll false with ready true and no notFound entry about _underscore paths.
