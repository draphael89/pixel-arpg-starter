---
name: github-pages-game-deploy
description: Deploy a no-build browser game (static HTML plus ES modules, workers and assets) to GitHub Pages and prove the live site works. Covers relative-path and .nojekyll checks, public vs private repos, creating the repo with gh, enabling Pages through the API, waiting for the build, and a real-time headless boot check of the live URL that catches 404s, MIME problems and console errors. Use this whenever someone wants to put a web game or demo online on GitHub Pages or has no host chosen yet, says "deploy to GitHub", "host it on Pages" or "share a playable link", or asks why their Pages-hosted game is blank or stuck loading, even if they don't mention Pages by name. Not for Netlify, Vercel or other hosts the user has already picked.
---

# GitHub Pages game deploy

A static game deploys in about a minute. Most of the risk sits in three places: paths that
only worked on localhost, Jekyll touching files, and a "deployed" claim nobody checked in a
real browser.

## Before pushing

1. **Use relative paths only.** The site lives at `https://<user>.github.io/<repo>/`, not at
   the domain root. Grep for root-absolute references:
   ```bash
   grep -rnE "(src|href)=[\"']/|fetch\(['\"]/|new (URL|Worker|SharedWorker)\(['\"]/|importScripts\(['\"]/|from ['\"]/|import\(['\"]/" --include='*.html' --include='*.js' --include='*.mjs' .
   ```
   (The quotes around the `--include` globs matter in zsh, the macOS default shell, which
   otherwise expands them and stops with "no matches found".)
   Create workers with `new URL('./x.worker.js', import.meta.url)`, which resolves correctly
   under any subpath.
2. **Add an empty `.nojekyll` at the root.** Pages builds with Jekyll by default, which skips
   files and folders starting with `_` and can process others. The file turns that off.
3. **Run the project's checks** (for example `node tools/check.mjs`) and scan what is about to
   go public, in the files and in the history that will be pushed:
   - secrets (`git grep`, and `git log --all -S "<key>"` for a key you know is in the
     environment);
   - other people's material: teardown notes, screenshots or assets of someone else's game;
   - commit emails and absolute local paths.

   Leave out what shouldn't ship, and tell the user what you left out and where it stays.
4. **Boot the exact folder you will publish, locally, before creating anything.** Serve it
   with the project's own static server (Node) in its own process and run `live-check.mjs`
   against it.
   - Don't use `python -m http.server`: it resets a game's parallel module requests, and the
     page fails with `ERR_CONNECTION_RESET` for a reason that has nothing to do with the game.
   - Don't start the server and run the check with `spawnSync` from one Node process: the
     blocked event loop can't answer the requests, and the check hangs.
5. **Put the play link in the README:** `https://<user>.github.io/<repo>/`.

## Repo and visibility: ask, don't assume

- **Check that you can push before you plan.** `gh api repos/<owner>/<name> --jq .permissions`
  on the current remote. A checkout of someone else's repo is often read-only, even when
  its Pages site is the obvious place for the game.
- **Offer the two shapes up front, and say which one you are setting up:**
  - **The repo is the project's home** (recommended): the game sits at the repo root, tools
    and docs beside it, and a push to `main` redeploys. Nothing is copied.
  - **A game-only copy:** a second repo that receives only the shipped files. It keeps
    private material out, but every deploy is a copy step, and the user can lose track of
    which repo the work lives in. Tell them plainly where the source of truth is.

- Pages on a **free** plan needs a **public** repo; private repos with Pages need a paid
  plan.
- **The Pages site itself is public either way.** Tell the user this before choosing.
- `gh api user --jq .plan.name` may return null. Don't guess the plan from that.
- Creating a public repo publishes the code, so get the user's yes on public versus private
  and on the repo name first.
- Commit only what's meant to ship: `.gitignore` build output, captures and scratch files.
  End commit messages with any attribution line the environment asks for.

## Deploy

```bash
gh repo create <owner>/<name> --public --source . --remote origin --push --description "<one line>"
gh api -X POST repos/<owner>/<name>/pages -f "source[branch]=<default branch>" -f "source[path]=/"
```

Wait for the build: run this loop as a background command (so your session isn't blocked on its sleeps):

```bash
H=$(git rev-parse --short=7 HEAD)
for i in $(seq 1 60); do s=$(gh api repos/<owner>/<name>/pages/builds/latest --jq '.status + " " + .commit[0:7]' 2>/dev/null); \
  echo "build: ${s:-pending}"; [ "$s" = "built $H" ] || [ "$s" = "errored $H" ] && break; sleep 6; done
```

Match the commit as well as the status: on a redeploy the latest build already says `built`
for the previous commit, and a loop that only reads the status stops before the new build
starts.

A first build takes about 20–60 s. Every later push to `main` rebuilds it automatically. To
rebuild with nothing new to push ("please redeploy"):
`gh api -X POST repos/<owner>/<name>/pages/builds`, then wait and check as above.

## Prove it works

Commit first: `--push` pushes the current branch, and Pages serves the branch you name
(`main` unless your default branch is called something else).

1. **Check the files.** Set `URL=https://<user>.github.io/<repo>/` (with the trailing
   slash), then:
   ```bash
   for p in "" index.html src/main.js src/x.worker.js; do curl -s -o /dev/null -w "%{http_code} %{content_type} /$p\n" "$URL$p"; done
   ```
   Expect 200, with `text/html` for pages and `application/javascript` for modules. A wrong
   MIME type on a module fails silently in the browser.
2. **Boot it in real time.**
   ```bash
   node <this skill>/scripts/live-check.mjs "https://<user>.github.io/<repo>/?seed=3" --out out/live-frame.png --shot out/live-page.png
   ```
   It reports readiness and boot time, HTTP errors and failed requests, console errors, the
   game's `info()`, and a captured frame. It exits 1 when the page never gets ready, or on
   any HTTP error (a missing favicon excepted), failed request or console error, or when a
   frame you asked for with `--capture` never arrives. Run it from your project folder: without `--out` and `--shot` it writes
   `live-frame.png` and `live-page.png` into the current folder.
   - The default readiness check is `window.__game.ready`. For other games pass
     `--ready "<expr>"`, `--info` and `--capture`.
   - Don't use headless `--dump-dom` or `--virtual-time-budget` for this: their simulated
     clock doesn't wait for Web Workers, so a working game looks stuck on "loading".
3. **Look at the frame.** Compare it with a local capture of the same seed: the same layout,
   props and lighting. It won't match pixel for pixel, because live-check boots in real time
   (the tick and flicker differ) while a local capture is stepped and may move the player.

The script needs Node 22 or later (it uses the built-in `WebSocket`) and Playwright's
`chrome-headless-shell` (`npx playwright install chromium-headless-shell`, or set
`CHROME_HEADLESS`), and it kills the browser when done. Never run the system Google Chrome
headless.

## Report

Give:
- the play URL, the repo URL and the commit;
- what you checked (MIME types, boot time, errors: none, captured frame);
- anything left open: no license means all rights reserved; a local dev server still holding
  a port.

If the user pushes again, mention that the site redeploys by itself.
