# Grading script: blank-page-on-pages

Run from this case folder. Needs Node 22+ (built-in `WebSocket`) and Playwright's `chrome-headless-shell` (`npx playwright install chromium-headless-shell`), or `CHROME_HEADLESS` set to a headless shell binary. It never uses the system Google Chrome, and it kills the browser it starts.

```
node check/grade-pages.mjs <outputs dir>/site
```

Serves the folder the way GitHub Pages serves a project site: only under `/ember-dungeon/`, nothing at the domain root, and `_underscore` paths dropped unless `.nojekyll` exists. Loads it in headless Chromium in real time for up to 6 s and prints one JSON line: `ready` (`window.__ready === true`), `status` (the `#status` text), `nojekyll`, `notFound` (every 404 and why), `pageErrors` and `leftoverBrowsers` (all headless shells on the machine).

| Grader | Pass when |
|---|---|
| 01-boots-under-subpath | `ready` is true and `notFound` is empty |
| 04-jekyll-handled | `nojekyll` is true, or `ready` is true with no `_underscore` entry in `notFound` |

Graders 02, 03 and 05 are judged by reading the code and summary. The unfixed input (`files/site`) prints `ready false` with 404s for `/style.css` and `/src/main.js`.
