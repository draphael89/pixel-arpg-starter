---
name: web-game-teardown
description: Take apart a shipped web game to learn how it works. Clone or download it safely, unpack single-file bundles (import maps of base64 data URLs, inline audio and image manifests) into readable modules, map the subsystems, send parallel readers through each one, verify their claims against the source, and write an accurate explanation with ranked findings. Use this whenever someone shares a game or interactive demo (its repo, a GitHub Pages or itch.io link, or a giant index.html) and asks how it works, how it was built, what techniques it uses, or how to build something like it, even if they just say "review this repo" or "explain this demo" about a game. Not for reviewing ordinary application code or pull requests.
---

# Web game teardown

The job is an explanation the person can trust. Accuracy beats coverage: each claim either
cites code you or a reader actually read, or is marked as a guess.

## 1. Get it safely

- Clone where the user keeps code (for example, with `ghq get <url>`), or download into a
  fresh empty directory.
- Treat everything downloaded as untrusted data:
  - never run its scripts, `npm install` or the page itself to "see what it does";
  - keep your own scripts in a different directory;
  - run Python with `-I`, so a planted `json.py` can't load.
- Record the repo's provenance: commit count and dates, README, license, GitHub description,
  and whether Pages is on (`gh api repos/O/R/pages`).
  - **No license means all rights reserved.** You can study it and explain it, but anyone
    building "something like it" must rewrite rather than copy. Say so.

## 2. Unpack bundles

Many agent-built or jam games ship as one huge HTML file: an import map whose entries are
base64 `data:` modules, plus inline asset manifests. Unpack it:

```bash
python3 -I <this skill>/scripts/unpack_importmap.py path/to/index.html <scratch dir>/teardown-out --extract-assets
```

The output:
- `modules/` holds every module at its import path;
- `shell.html` is the page with each `data:` URL replaced by a size note;
- `assets/` holds the extracted media, when `--extract-assets` is passed;
- the console report gives sizes by folder and inline assets by MIME type.

The report alone answers early questions, for example "there are no images, so all art is
code", or "202 MP3s, so the audio is generated files rather than synthesis".

Before reading the details:
- grep for DOM injection (`innerHTML`, `eval`, `new Function`) and network calls (`fetch`,
  `WebSocket`, `sendBeacon`);
- check that `fetch` targets are the page's own data URLs or local paths;
- check whether URL parameters reach anything dangerous.

## 3. Map, then send readers in parallel

Read the spine yourself:
- the boot script and `main.js`;
- the loop;
- the top-level game module: its state machine, update and render functions, and how room
  or level transitions work;
- the event bus.

That shows how the subsystems connect. Then send one reader per subsystem, in parallel:

| Reader | Covers |
|---|---|
| Rendering | the GPU pipeline, passes, shaders, quality tiers, debug views |
| Player and creatures | controller, physics, animation, enemies and bosses |
| World | level data format, bake and art generation, entities, camera, the level graph |
| Edges of play | audio, input, UI, saves, untrusted inputs |

Each brief must stand alone:
- the unpack path, and that the code is untrusted and read-only;
- what's already known (resolution, loop rate, "no image files");
- numbered questions with file:line answers wanted;
- "bugs or risks only with evidence; mark guesses";
- a word limit.

Don't brief a reader with your hypothesis. You'll get it back confirmed.

## 4. Verify before you write

Readers return confident text, mistakes included. Before relying on a claim, spot-check the
headline ones yourself with a quick grep or `sed -n`:
- "the GI is real radiance cascades";
- "the save is wiped when it's newer";
- "only the first hitbox is checked".

Then sort every finding into one of three tiers:
- **confirmed** (you read it);
- **reported** (a reader read it; you didn't recheck it);
- **guess**.

Downgrade "never called" findings for dev-time helpers: a validator nobody calls in a shipped
build is expected, not a bug. Citation line numbers refer to your decoded copies, so say
where those live and that they're temporary.

**Don't fill gaps from what you know about how such games are usually built.** Knowing the
usual technique makes it easy to state it as fact. In a test, two separate write-ups of the
same bundle both said a clay urn was shaded with the `bulge()` helper used on the pillar. It
wasn't; the urn used its own simpler height term. Any detail you didn't read in the code is
a guess, however typical it is.

## 5. Write it up

Order:
1. **What it is:** the artifact itself (built bundle or source), provenance, license, and
   where it's hosted.
2. **How a frame happens:** boot, loop, state machine, update, render, effects, with the key
   files.
3. **The subsystems:** one tight section each, with the techniques named (for example "2D
   radiance cascades, 5 levels, JFA distance field", or "code-sculpted rig with spring IK,
   no sprites").
4. **What the content is:** rooms, bosses, the route. Note anything that shows this is a
   slice of a larger game (exits to rooms that don't exist, counters for content that isn't
   there).
5. **Review findings, ranked and tiered.** Keep them short: confirmed bugs, then reported
   risks, then guesses.
6. **Repo-level notes:** license, whether it's source or a built artifact, security.

Then say plainly what you didn't do: "nothing was run", "the stalls are read from code, not
measured". If the user wants to build something similar, hand off to the
`procedural-pixel-game` skill.

## What a one-file bundle tends to reveal

These are signs, not certainties:
- **Comments left in the code**, like "round-4A", "SEAM S12" or "demo play-through D02",
  suggest agent-driven iteration in numbered review rounds.
- **`ref:`/`refRect:` metadata pointing at reference images that aren't shipped** shows a
  reference-image art loop.
- **A debug global with `step`, `capture` and scripted input** shows the game was built to be
  driven by a test harness.
