---
type: llm
focus: trace
weight: 1
---

The summary explains why it worked locally but not on Pages: the site is served from a subpath, not the domain root, and Jekyll drops _underscore paths
