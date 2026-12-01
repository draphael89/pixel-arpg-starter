---
name: verify-pixel-arpg
description: Launch and drive pixel-arpg-starter's browser game (index.html) and art gallery (gallery.html) as a player would, with real key presses and clicks sent to a headless Chromium over the DevTools protocol, and capture screenshots, frames and a before/after action log as proof. Use this to show that a change to movement, collision, floors and stairs, pause, debug views, the renderer or the gallery works in the running app, not only in tools/check.mjs, or to check that the app boots without errors.
---

# Verify pixel-arpg-starter

The thing a person touches is a web page. `index.html` is the game: a top-down dungeon you walk
with the keyboard, lit in WebGL2. `gallery.html` is the art gallery, a page of filters and
dropdowns. Both are static files, so there is no build, install, database, seed data or login.
One zero-dependency helper, `arpg.mjs`, beside this file, launches the app, drives it and
captures evidence.

Run every command from the repo root. All commands have this form:

```bash
node .claude/skills/verify-pixel-arpg/arpg.mjs <command> [options]
```

`node .claude/skills/verify-pixel-arpg/arpg.mjs help` prints every command. Each command prints JSON.
A failure prints `arpg: <reason>` and exits 1.

Before you drive anything, read [features/README.md](features/README.md) and the file for the
feature you are proving.

## Launch

Prerequisites, which already hold on this machine: Node 22 or later, and Playwright's
`chrome-headless-shell` under `~/Library/Caches/ms-playwright/` (or a path in
`CHROME_HEADLESS`). Never use `/Applications/Google Chrome.app` headless here. If the shell is
missing, install it with `npx playwright install chromium-headless-shell`.

```bash
node .claude/skills/verify-pixel-arpg/arpg.mjs launch
```

This starts a static server (`tools/serve.mjs --port 0`) on a free port and a headless shell
with a fresh profile, both detached so they outlive the command. It then opens
`index.html?seed=7` in real time and waits until the game is playable. Options:
- `--seed N` picks the run seed (default 7; the feature map's numbers assume 7).
- `--query "k=v&..."` adds URL options from the README, for example `--query "view=normal"`.

**Ready** means the JSON has `"ready": true` and `"hud": "depth 0  ·  run seed 7  ·  play"`. The
helper waits until three things hold at once: `__game.ready` is true (state `play` with a floor
baked by the Web Worker), the `#hud` text starts with `depth`, and the page shows no
`pre.fail` "could not start" screen. A process that answers HTTP is not enough. The launch
takes about 1 s. Note the `run` id it prints, for example `20261201-223811-brsz`.

**Isolation.** Each launch has its own port, browser profile, DevTools port and run id, so
several runs can work side by side. The app stores nothing: there is no localStorage, save or
server state, so runs cannot interfere through data. Never drive `http://127.0.0.1:5173`.
That server belongs to the person or to the preview pane (`.claude/launch.json`).

**Teardown** is `cleanup`; see Cleanup.

## Doctor

Run this first whenever anything looks off, after you edit code, and before you trust a result:

```bash
node .claude/skills/verify-pixel-arpg/arpg.mjs doctor
```

Doctor only reads. It exits 0 with `"healthy": true`, or exits 1 and lists the checks that
failed:

| Check | What it proves | If it fails |
|---|---|---|
| server process | the recorded pid is alive and still runs this checkout's `tools/serve.mjs` | `cleanup`, then `launch` |
| port owned by our server | `lsof` shows that pid listening on the run's port | `cleanup`, then `launch` |
| serves this checkout | served `src/main.js` is byte-identical to the one on disk, so this is not a server from the main checkout or another worktree | `cleanup`, then `launch` from this checkout |
| browser process | the recorded pid is alive with this run's profile dir | `cleanup`, then `launch` |
| devtools / page on our server | CDP answers, and the page is on this run's origin | `open game` |
| error observer installed | the page was loaded by this tool, so its errors are being recorded | `open game` |
| page ready | game: ready and no failure screen; gallery: rendered | read `errors`, then `open game` |
| no page errors | no console errors, uncaught exceptions or rejections, and no failed requests since the last `open` | read `errors`; a page with errors is not a clean proof |
| page has the current code | nothing under `src/` and neither HTML file changed after the page loaded | `open game` (or `open gallery`) to reload |

Expected noise: the gallery asks for three reference sheets that don't exist yet
(`refs/locked/` is empty). Doctor lists those 404s but does not fail on them while the files
are absent from disk.

`list` shows every run from this checkout and whether it is alive. Use `--run <id>` on any
command when more than one run is live.

## Drive

Act only through the commands that send input as a player would. Read the page with
the others.

| Command | What a player does | Example |
|---|---|---|
| `key <Code..> [--hold ms]` | presses keys together for `ms` milliseconds in real time (default 60) | `key KeyD --hold 1000` |
| `key <Code..> --ticks n` | the same, with the game paused, advancing exactly n ticks while the keys are held | `key KeyD --ticks 30` |
| `key <Code..> --shot <name>` | the same, then screenshots in the same connection, fast enough to catch short states such as the descent fade | `key KeyN --shot descend-fade-mid` |
| `click --text "<label>"` or `click --selector <css>` | moves the mouse there and left-clicks; `--wait game\|gallery` waits for the next page to be ready | `click --text "art gallery" --wait gallery` |
| `type --selector <css> --text <s>` | clicks the field, deletes what is in it, types `s` key by key | `type --selector "#filter" --text hero` |
| `choose --selector <css> --option <s>` | clicks the dropdown's label (not the dropdown, which would open a native popup), then types `s` to select by typing | `choose --selector "#scale" --option 4` |
| `walk-to stairs [--clock real\|step]` | walks the hero to the stairs with WASD, steering along the floor's tile grid | `walk-to stairs` |
| `open game\|gallery [--query ..]` | loads the URL (a reload; it picks up code edits); for the game it adds `seed=<run seed>` unless the query sets one | `open game --query "seed=7&paused=1"` |

| Read-only command | Output |
|---|---|
| `state` | URL, `#hud` text, `__game.info()` plus `paused`, or the gallery's count, piece ids, meta lines and control values |
| `shot <name>` | page screenshot (what the player sees, with the HUD) to `<name>.png`, and the state to `<name>.json` |
| `frame <name> [--view v]` | the game's own frame at 480×270 (`__game.capture`) of the current view, or of view `v` |
| `errors` | page errors since the last `open`, and the HTTP failures of that load |

**Keys the game binds** (`src/engine/input.js`, matched on `KeyboardEvent.code`):
- `KeyW` `KeyA` `KeyS` `KeyD` and `ArrowUp` `ArrowLeft` `ArrowDown` `ArrowRight` move.
- `KeyV` cycles the debug view.
- `KeyN` builds a new floor.
- `KeyP` pauses. It has its own listener in `src/game/game.js` and works while paused.
- `KeyE` and `Enter` are bound to `interact`, but nothing uses that action yet, so there is
  nothing to verify.

**Real time or stepped.** By default the game runs at 60 ticks a second and `--hold` lasts
real milliseconds. For exact, repeatable numbers, open it paused and step it:
`open game --query "seed=7&paused=1"`, then `key … --ticks n` or
`walk-to stairs --clock step`. Stepping calls `__game.step(n)`, which only advances time while
your real keys are down; it sets no state. A paused boot is not the same app path, though: it
bakes the floor on the main thread, with no Web Worker and no fade. Anything about loading,
descending, fading or pausing must be proved in real time.

**Stable handles:**
- game: the canvas `#game`; the HUD `#hud`, which reads `depth N  ·  run seed S  ·  play|descending|loading` with two spaces around each `·`; the help-bar link "art gallery"; the failure screen `pre.fail`.
- gallery: `#filter`, `#scale`, `#mode`, the count `#count` ("N piece(s)"), one `section.piece` per piece with its id in `h2` and its `.meta` line, and the link "back to the game".

**What is not a user path.** `__game.teleport()`, `__game.descend()`, `__game.setView()`,
`__game.pause()` and `__game.input.hold/tap/release` change state directly and skip the key
bindings. The helper never calls them, and a proof built on them proves nothing about what a
player can do. `__game.info()`, `__game.capture()` and `__game.world` are reads.
`walk-to stairs` reads the floor layout from `__game.world.floor` to plan its route, then moves
only by pressing keys.

## Evidence

Everything goes in `out/verify/<run-id>/`, which is gitignored and survives cleanup:
- `actions.jsonl`: one line per command, with the full page state before and after it. This is
  the record of action and result.
- `<name>.png` and `<name>.json` from `shot` and `frame`.
- `walk-trace-<ms>.json`: every steering sample from `walk-to` (position, tiles left, keys held).

What counts as proof here:
- **Use the player's path.** Act with `key`, `click`, `type`, `choose` or `walk-to`, or through
  URL options the README documents (`?seed`, `?view`, `?paused`, the gallery's `?filter`,
  `?scale` and `?mode`). The setters above don't count. If a journey can't be driven, report it
  as failed with the command you tried; don't swap in a setter.
- **Capture the action and the result,** not just the last screen. Take `shot <feature>-before`,
  act, then `shot <feature>-after`; `actions.jsonl` adds the before and after state of every
  step. Name artifacts after the feature and entry point, for example `descend-stairs-after`.
- **Check the second view of every change.** There's no database or file to inspect. The
  player-visible view is the `#hud` text and the screenshot; the simulation's view is `info()`.
  They must agree (depth, seed, state). For floors, also compare `floorSeed`: depth N's floor
  depends only on the run seed and N, so the stairs and `KeyN` reach the same floor.
- **Show the view you mean.** `frame <name>` captures the current view. `--view` overrides it,
  so never use `--view` to prove that `KeyV` changed the view.
- **The page must be clean.** Run `errors` (or `doctor`) after driving; a run with page errors
  isn't a clean proof, even if the journey finished.
- **Look before you claim a look.** Open the PNGs and judge them yourself. For numbers on a
  frame, use `node tools/frame-stats.mjs out/verify/<run>/<name>.png`.
- **No mocks.** Nothing here mocks or dry-runs. Everything runs against the real files on
  disk.

## Cleanup

```bash
node .claude/skills/verify-pixel-arpg/arpg.mjs cleanup
```

Cleanup kills only the two processes this run recorded. It first checks that each pid still
runs this run's command line, then signals its process group (each was started as its own
group). It deletes the run's temp dir (`$TMPDIR/arpg-verify/<id>/`: `run.json`, the browser
profile, the logs) and leaves `out/verify/<id>/` alone. It prints `killed`,
`leftoverProcesses`, `portFree` and `evidenceFiles`. Exit 1 means something was left running.

- Use `--run <id>` when there are several runs, and `--all` for every run from this checkout.
  Cleanup also works on runs whose processes have already died.
- A failed `launch` still records its run and prints the exact cleanup command. The server
  may already be running and holding a port, so run that command before you retry.
- If the browser dies mid-run, commands say so and point at `cleanup --all`. `doctor` still
  reports the dead run's checks.
- Run cleanup after every failed attempt as well, so nothing is left holding a port.
- Never kill by name (`pkill chrome-headless-shell` and the like). Other tools on this machine
  run their own copy of the headless shell.

## Helpers

`arpg.mjs` is the only helper. Its header comment documents every command, and
`node .claude/skills/verify-pixel-arpg/arpg.mjs help` prints that comment. It needs no
dependencies.
- **The connection.** It speaks the DevTools protocol over Node's built-in `WebSocket`.
  Every command is a short-lived connection to the run's browser, located through
  `$TMPDIR/arpg-verify/<id>/run.json`.
- **The error observer.** Before each navigation it installs a small listener with
  `Page.addScriptToEvaluateOnNewDocument`. The listener keeps page errors in
  `window.__verifyLog`, so later connections can read errors from boot.
- **Key and mouse events.** Keys go through `Input.dispatchKeyEvent` with a real `code`, and
  clicks through `Input.dispatchMouseEvent`.
- **The walker.** `walk-to stairs` runs a breadth-first search over the floor's solid grid
  from the 2×2 stairs and steers toward the farthest tile it can reach in a straight line.
  If its 8×5 feet box gets stuck, it re-centres on the current tile, at most three times. It
  reached the stairs on seeds 1 to 20 and 99999 stepped, and on 3, 7, 19 and 99999 in real
  time (15 to 25 s each).

## Other surfaces (not driven by this skill)

- `node tools/check.mjs` is the browser-free gate: determinism, floors, collision, walk frames
  and skill sync. It must pass before anything is called done.
- `node tools/capture.mjs --seed 7` writes repeatable frames of every debug view. It moves the
  hero with `__game.input.hold`, so it checks rendering, not the player's input path.
- `node tools/sheets.mjs --only <id>` writes art contact sheets, with no browser.
- `node tools/live-check.mjs https://draphael89.github.io/pixel-arpg-starter/` boots the
  deployed GitHub Pages build and reports its errors. This skill only drives the local checkout.

## Feature map

[features/README.md](features/README.md) is the maintained list of user-facing features, with a
recipe for each. A proof that drives one convenient entry point is incomplete when the map
lists others for the same feature.
