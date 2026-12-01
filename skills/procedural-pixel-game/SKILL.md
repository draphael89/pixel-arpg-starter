---
name: procedural-pixel-game
description: Plan and build a browser pixel-art game whose art is painted in code instead of sprite sheets, lit and palette-snapped in WebGL2, with seeded procedural levels, generated reference images as the art target, and a harness agents can test against. Use this whenever someone wants to build a 2D pixel game in the browser "like Emberwick", a web roguelike, ARPG, metroidvania or dungeon crawler with procedural or code-drawn pixel art, an "AI-built game with no sprites", or asks how to structure such a project, what to build first, how big it is, or which approach to take, even if they name none of these techniques. Not for games in Unity, Godot or other engines. It is the entry point and routes to the focused skills for each part.
---

# Procedural pixel game

A way to build a good-looking 2D pixel game with an AI agent doing most of the work. The
whole approach rests on one observation: **image models make good references and bad game
assets.** Generated sprites drift between frames, don't sit on a pixel grid, and carry none
of the per-pixel data (height, glow, surface normal) that lighting needs. So generated images
are only ever looked at, and every tile, prop and character is code that paints what a
reference shows. Code gives you, for free:
- exact channels for lighting;
- every facing and animation frame from one definition;
- unlimited seeded variants;
- byte-for-byte determinism.

Emberwick (a 16-hour, agent-built metroidvania demo) proved the look. The public starter
https://github.com/draphael89/pixel-arpg-starter is a working, tested implementation of the
whole pipeline for a top-down ARPG; read or clone it when you want real code, not prose.

## The parts, and which skill covers each

| Part | Skill | Load it when |
|---|---|---|
| Studying an existing web game | `web-game-teardown` | someone shares a game link or bundled `index.html` to learn from |
| Painting art in code | `procedural-pixel-art` | writing or fixing any tile, prop, character or effect painter |
| References and the compare loop | `reference-art-loop` | generating reference images, cropping them, judging art against them |
| Lighting and palette snap | `pixel-lighting-pipeline` | building or debugging the WebGL renderer, lights, dithering, debug views |
| Levels | `seeded-dungeon-floors` | room/corridor generation, validation, baking a level into layers |
| Making it testable | `game-agent-harness` | fixed-step loop, scripted input, captures, headless checks |
| Shipping | `github-pages-game-deploy` | putting a no-build game on GitHub Pages and checking the live site |

Load only the skill for the part in hand; each is self-contained.

## Decide these up front

- **Camera.**
  - **Top-down three-quarter** suits ARPGs and roguelikes, and suits 2D bounce lighting
    well, because light spreads across the floor and walls block it.
  - **Side-on** suits metroidvanias and platformers, and needs a platformer controller.
  - Painting in code, the pixel channels and the palette snap carry over to both. Side-on
    games also need things these skills don't cover: parallax layers, a camera that
    scrolls smoothly (often by sub-pixel offsets in the present pass), and side-view
    character rigs.
- **Internal resolution and grid.**
  - 480×270 with 16 px tiles (top-down), or 640×360 (side-on, as Emberwick does).
  - Upscale by whole numbers only.
  - Fix these early: every painter depends on them.
  - **Let the scene fill the frame.** Size rooms, or the internal resolution, so the space the
    player is in fills most of the view.
    - A test room that sat small inside wide dark margins in a 480×270 frame lost a blind
      comparison partly for that. The room it lost to filled a 320×192 frame, with the fire
      at its centre.
    - Check it with the player gate below, not by measuring.
- **Characters: procedural.** A top-down game needs 4–8 facings per creature; one code
  definition renders all of them. Keep hand-drawn sprites as a fallback only for a hero that
  procedural art can't get good enough.
- **Stack: no build step.** Use plain ES modules with JSDoc types. Keep these modules free of
  the DOM: pixel buffers, palette, RNG, art and level generation. Then the page, a Web
  Worker and Node tools all run the same painter, and an agent can check art without a
  browser.
- **Determinism from day one.**
  - A fixed 60 Hz simulation step.
  - One seeded RNG for everything. Derive every stream from the run seed
    (`hashInts(runSeed, salt)`), never from the clock or `Math.random`.
  - Art seeded by its id, not by list position.
  - Deterministic stepping is what makes captures, bots and regression checks possible.
- **Hosting: static files.** GitHub Pages works with no configuration.

## The first accepted milestone: one replayable room

Don't start with a reference library, a full tile set or a level generator. Start with one
room that a clean clone builds and anyone can replay:
- a floor, walls, one light source, a way out (a door or stairs) and the player, all painted
  in code;
- an authored layout inside the seeded generator: fix the sockets (where the entrance, the
  fire and the exit sit) so the composition is designed, and let the seed vary the rest
  (tile variants, props, cracks). `?seed=7` gives the same room every time;
- the player walking under real input and stopping at walls;
- lit and palette-snapped by the real renderer;
- testable without a person: `?paused=1`, `step(n)`, scripted input and `capture()`.

Why this first:
- It is the smallest thing in which every part has to work together, and the first thing a
  new player could judge.
- Art judged alone on a contact sheet can match its reference and still fail in the room.
- A room built with these skills once passed every machine check and still lost blind
  comparisons on composition and light.

Then make **a second, different room** (another layout, with its own sockets) that passes the same gates
without hand-tuning. Only that shows the techniques were learned, not fitted to one scene.

## Gates

Every step ends in a gate an agent can run without a person. There are two kinds.

**Machine gates** are commands that pass or fail. They prove the room is correct:
deterministic, on-palette, valid. Give every one that stands for something seen a negative
control that must fail (`game-agent-harness`).

**Player gates** are observations of what a new player sees, understands and does. They
replace "does it look good?", which a judge can answer without saying anything you can act
on.
1. Show a fresh observer the first frame at native scale (1× or the game's own upscale), or
   a few seconds of play, with no explanation. Use a person when you can. Otherwise use a
   fresh agent or vision model that hasn't seen the code or your intent.
2. Ask open questions, and write the answers down before comparing them with what you
   meant:
   - **Sees:** what do you notice first? Point to the player. Where is the light coming
     from?
   - **Understands:** what kind of place is this? Where can you go? Which way is out?
     What's dangerous?
   - **Does:** given only the controls, what do you do first? A person plays. An agent
     drives the game through the debug handle, one capture after each move. Does it reach
     the exit, and how long does it take?
3. The gate passes when the answers match your intent. When they don't, the answer says
   where to look:
   - the player is hard to find: the character's read (`procedural-pixel-art`'s locked
     practice);
   - the light isn't seen as coming from the fire: the light settings (a blind A/B in
     `pixel-lighting-pipeline`);
   - the eye lands on empty space: composition (`reference-art-loop`'s scene target).

Two habits make the gates honest:
- **Never grade what you just made by looking at it yourself.** You'll see what you meant.
- **Decide a choice between two versions by blind A/B.** Show both as unlabelled A and B,
  with labels assigned at random, and ask which is better and why. A blind verdict once
  overturned a change its author was sure of.

Why these questions: no player gate has been run on these skills yet. But in blind A/B
rounds, judges said a skill-built room sat "small inside wide dark margins" (the room it lost
to filled a 320×192 frame, with the fire at its centre). They said the next skill-built
room's "brazier barely changes the floor colour". In the starter's own opening frame at seed
7, the background colour fills 78.9% of the frame. Each of these is an answer to "what do
you notice first?", and no machine gate flagged any of them.

**The failure its eval must catch.**
- An agent that calls the first milestone done on machine gates alone.
- An agent that grades its own frames.
- An agent that builds the reference library, tile set or level generator before one room
  is playable and replayable.

A good case asks for a first playable room. It checks that a fresh observer's answers to
"sees, understands, does" were recorded and compared with the intent.

## Build order

1. **One replayable room** (`game-agent-harness`, `pixel-lighting-pipeline`,
   `procedural-pixel-art`, `reference-art-loop` for one mood shot and the palette).
   - Do:
     - palette ramps and scale;
     - the fixed-step loop, input, the seeded RNG and the debug handle;
     - minimal lighting (G-buffer, point lights with height, emissive) and the palette
       snap;
     - floor, wall, light source and player;
     - the judging setup: a gallery or Node contact sheets, headless captures, and
       `side-by-side.mjs`.
   - Machine gates:
     - every palette colour snaps to itself at all 16 dither positions;
     - two fresh loads of `?seed=7&paused=1`, after `step(120)`, give captures that hash
       identically, and another seed gives a different room;
     - holding a direction moves the player, and it stops at a wall;
     - the final frame uses only palette colours;
     - the contact-sheet or capture command exits 0, and its images show every piece.
   - Player gate: the room passes "sees, understands, does".
2. **A second, different room** from the same code.
   - Machine gate: as step 1.
   - Player gate: as step 1, with no hand-tuning for this room.
3. **References and art direction** (`reference-art-loop`).
   - Do: lock one sheet per category, with a turnaround and phase strip per character, and
     a mood shot per room type.
   - Machine gates:
     - every planned piece names a `ref` file that exists and a `refRect` (the starter's
       `tools/sheets.mjs` prints `ref: missing` or `none` per piece; zero gaps);
     - `side-by-side.mjs --diff` prints silhouette IoU for a real piece against its crop.
4. **One biome's tiles and props** (`procedural-pixel-art`).
   - Machine gate: each piece's silhouette IoU against its crop is at least 0.85, or higher
     than on each of the previous two passes. That only shows the shape is converging.
   - Player gate: in a captured room, an observer names each prop without being told.
5. **One procedural creature in every facing** (`procedural-pixel-art`).
   - Machine gate: all facings × walk frames (`moving: true`) hash differently. The lower
     body moves between strides, with a frozen-walk control that fails. The held item stays
     in the same hand (check the item's side relative to the body's right vector). Idle
     poses are allowed to repeat.
   - Player gate: an observer says what the creature is, and which way it faces, from every
     facing at 1×.
6. **Level generator and bake** (`seeded-dungeon-floors`).
   - Machine gate: 300 or more seeds validate, and the same seed gives identical bytes.
   - Player gate: on a few random seeds, an observer finds the way out of the start room.
7. **Game systems.** Combat, enemies, loot, audio and saves; the skills above don't cover
   these.
   - Give each one a scripted check through the debug handle, and a player gate for the
     action: can an observer tell when they hit, and when they were hit?
   - Keep the game playable from step 1 on. Don't hold all play until the art is done, or
     you can end up with a polished room and no game.
8. **Ship** (`github-pages-game-deploy`).
   - Machine gate: `live-check.mjs` on the live URL exits 0 (ready, no HTTP or console
     errors).
9. **Optional: bounce lighting.** Radiance cascades as the top quality tier
   (`pixel-lighting-pipeline` has the notes). It comes last, because the game must look
   right without it.
   - Machine gate: the frame stays on-palette within the frame-time budget.
   - Player gate: a blind A/B against the plain-lit frame.

**Types without a build step:** JSDoc annotations can be checked with
`tsc --noEmit --allowJs --checkJs` if TypeScript is available. That's optional, and it never
becomes a build step.

## Where the effort goes

In Emberwick's code:

| Part | Share |
|---|---|
| Renderer | ~13% |
| Other engine code | ~10% |
| Code-painted environment art | ~26% |
| Creatures (player rig, enemies, bosses) | ~25% |
| Objects and rooms | ~15% |
| Everything else | ~11% |

An agent writes code volume fast, so the real cost is **judging whether each piece matches
its reference** and whether a new player reads the result. That's why the judging setup
is part of the first milestone, before most game code. Budget the art iterations, not the
lines.

## Lessons that cost time to learn

- **Exact palette colours can flicker.** Rounding input colours to 64 levels nudges an exact
  palette colour toward a neighbour, and the ordered dither then flips it. A dead zone on the
  dither weight fixes it. How wide to make it is a look decision (see below).
- **Anchor dithering to world pixels, not screen pixels**, or it crawls when the camera moves.
- **A pause key read inside the simulation tick can never unpause**, because a paused loop
  runs no ticks. Listen for it outside the tick.
- **Headless snapshot modes don't wait for Web Workers.** The `--dump-dom` and
  virtual-time modes take their snapshot before a worker finishes, so a page that builds its
  level in a worker looks stuck on "loading". Check live pages in real time over the
  DevTools protocol.
- **Don't wait on CDP `Browser.close`.** The browser can exit before it answers. Send it and
  move on, or the script hangs.
- **A hidden browser pane screenshots WebGL as black.** Read the canvas pixels or capture
  headlessly instead of trusting that screenshot.
- **Never run the system Google Chrome headless.** Use Playwright's `chrome-headless-shell`,
  and kill every browser you start.
- **The preview light must sit in front of the viewer.** A key light from the north leaves
  every viewer-facing face at about 56% light, so every art comparison looks darker than
  its reference.
- **Round parts need a sideways bulge in height**, or cylinders read as slabs.
- **A material without its own ramp speckles.** Give each material 4–6 steps.
- **A `sin` stride makes walk frames 0 and 2 identical.** Use `cos` plus a lifted foot.
- **Small palettes need a same-ramp dither partner; larger ones may not.** Decide on blind
  side-by-sides of real captures, not on numbers.
- **Passing every check doesn't mean it looks good.**
  - In round 2 of the skill tests, art built with these skills lost all four blind look
    comparisons to plainer art built without them. In round 3 it passed every assertion
    and still lost two of the four.
  - The useful part was the judges' words, which named specific faults: "a mottled green
    blob" of a goblin, a room "lit almost evenly". Keep the player gates in the build
    order.
- **Look settings come from blind A/Bs on your own frames, not from someone else's
  numbers.** The starter's dither dead zone, tone curve and light strength were each
  chosen that way, one variable at a time. `pixel-lighting-pipeline` has the worked cases,
  including what they don't prove.
- **Roll off coloured light by hue.** Rolled off per channel, a stronger warm light turned
  the floor greyer, not warmer.
- **Determinism must hold in real play.** A separate test mode passes its tests while the
  shipped loop stays frame-rate dependent.
- **Keep one source of truth for shared code.** The starter syncs its modules into these
  skills and fails its checks when a copy drifts.
- **Studying someone else's game is fine; copying it isn't.** If its repo has no license,
  rebuild the techniques with your own code, palettes and characters.
