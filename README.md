# pixel-arpg-starter

**Play:** https://draphael89.github.io/pixel-arpg-starter/ · **Art gallery:** https://draphael89.github.io/pixel-arpg-starter/gallery.html

A starter for a top-down pixel-art roguelike ARPG on the web. There are no sprite sheets: every
tile, prop and character is painted in code, matched against locked reference images, then lit
with normal-mapped point lights and snapped back to a fixed palette in WebGL2.

Each run descends through seeded floors of themed rooms (halls, crypts, caves, shrines,
storerooms). Four kinds of enemy hold them, fighting in mixed squads; each has a readable tell
and a trait that changes how you fight it. Every floor follows a shape:
- easy rooms first;
- a champion room that locks behind you;
- a quiet room with a healing altar;
- the stairs arena, sealed until its guardians fall.

The point of the starter is the loop that makes that workable. An agent (or a person) paints a
piece in code, compares it to its reference crop, and repeats, with tools that make each
comparison a single command. See [docs/WORKFLOW.md](docs/WORKFLOW.md).

**Status:** the pipeline, combat and floors work end to end and pass their checks. The art is
unmatched: no real references are locked yet, so every piece follows the prompts in
`docs/REFERENCE_PROMPTS.md` rather than a sheet. The palette is a placeholder too.

## Run it

Needs Node 22 or later. No install, no build step.

```bash
node tools/serve.mjs
```

Then open http://127.0.0.1:5173/ for the game and http://127.0.0.1:5173/gallery.html for the art gallery.

Controls:
- WASD or arrows move. You slide round a corner you only clip (by up to 5 px), so doorways and
  corridor mouths don't snag you; the same holds for every enemy.
- J, Space or Z attacks; press again in rhythm for a three-hit combo that ends in a spin.
- Hold L or C to charge a heavy attack and release it. It breaks elite shields and poise; the
  charge is slow, and a roll cancels it.
- K, Shift or X rolls. The roll is invulnerable for its first frames; roll through an attack to
  slow time for a moment.
- E prays at a lit altar (a one-time heal), or takes the relic you stand on.
- M mutes the sound.
- V cycles the debug views, N builds a new floor, P pauses.

Kill the guardians in the stairs room to unseal the stairs, then walk onto them to go down.
Each floor down restores 30 health.

## Combat

The rules, colour language and measured frame data for every move are in
[docs/COMBAT.md](docs/COMBAT.md), generated from the sim by `node tools/framedata.mjs`.

- **Readable tells.** Every enemy attack shows its cues:
  - a crimson rim from the first tick of its windup, with the inside turning hot amber through
    the second half;
  - a glint on the weapon about 10 ticks before it lands;
  - for the brute's big attacks, a mark on the floor showing where they land: a ring for the slam,
    a lane for the charge. It is dashed at first and goes solid as the strike nears. The lane is
    the charge played ahead, at the brute's body width, along the exact path it will run and up to
    the wall it will hit: feet inside the rails get hit, feet outside don't, so you can bait the
    wall stun by inches.
- **Hitstop where you can see it.** The game freezes and the camera kicks only for blows you land
  or take on screen. A spike kill across the room freezes just its victim. A broken shield and
  a heavy that finishes an enemy get the longest freezes.

  White means you hit it, teal is yours, and violet is enemy magic. The tells are unlit overlays
  mixed in after lighting, so they stay the same palette colours in any light.
- **The combo:** two slashes and a spin.
  - Each hit lands with hitstop, a white flash, teal spark streaks, knockback, a damage number,
    and a camera kick in the hit's direction. Light hits leave a slash-cross. Heavy hits (crits,
    the spin, the heavy attack, kills) burst an impact ring, and the victim shakes while the hit
    holds.
  - Crits (12%) hit harder and show bigger. Kills freeze the frame longer.
  - Aim assist turns the swing toward the nearest enemy in the direction you push, or the
    nearest one at all when you stand still.
- **Poise:** light hits chip it, and when it breaks the enemy staggers. Once an enemy commits to
  an attack (late in its windup, or mid-swing) hits still hurt but no longer interrupt it, so
  mashing into a telegraph trades blows.
- **Breakables:** barrels, crates and urns break; chests open. Both can drop health orbs, and
  so do kills. The hit-streak counter resets when you take a hit.
- **Boons:** a champion room's chest drops a heal and offers two relics; stand on one and press E
  to keep it for the run (the other crumbles). The **piercing parry** carries a slashed-back bolt
  through its first enemy into a second; the **wide smash** doubles a full heavy's shockwave and
  staggers everything it catches mid-windup, armour or not. A later chest offers the one you lack.

Encounters are squads, not single picks. Each mixes roles so a fight asks you to choose a
target:
- a patrol of skeletons;
- a pack of rats;
- rats flanking skeletons;
- a coven of hexers behind skeletons;
- a siege: a brute soaking hits for a hexer behind it;
- a warband.

Attack tokens let only a few skeletons wind up at once, rats prefer to bite from behind, and
hexers stand behind a tank when one is near.

Rooms are part of the fight:
- **Lessons:** the first floor teaches before it tests. The first fight is always one skeleton
  in a lit room (watch it fall, rattle and rise, and smash the bones); the next room adds a rat,
  a second attacker arriving while the bones are down. Nothing waits nearer the start.
- **Locks:** champion rooms and the stairs arena seal their doorways with a violet field while
  their enemies live. Bone piles count, so smash them; the HUD's counters count them too.
- **Ambushes:** crypts hide skeletons as bone piles that rise when you come near. Smashing one
  first ends it in a hit.
- **Spike traps:** they fire in waves or checkers, glint before they rise, and hurt enemies too,
  so you can lure enemies across them.
- **Cover:** pillars, statues and crates stop hexer bolts, and a charging brute that hits one is
  stunned.
- **Altars:** one in the rest room before the stairs, and in shrines. Each heals once.

**Sound** is synthesized: 37 sounds, layered and varied per play, with the tells mixed loudest.
`node tools/sfx.mjs` renders them to `out/sfx/` with a page to audition them and checks their
levels.

| Enemy | First floor | How it fights | The trait |
|---|---|---|---|
| Skeleton | 1 | Closes in, flashes, then lunges with a sword arc. | Falls into a bone pile that rises at half health unless you smash it. Elites carry a shield that blocks hits from the front. |
| Gnawer | 1 | Packs of 3–5 circle you at speed; two at most crouch, then dart in to bite, preferring your back. | Faster than you, so you can't outrun them. |
| Hexer | 2 | Keeps 90–130 px away and casts fans of violet bolts after a glowing windup. | Blinks away when you close in. Slash a bolt to send it back at the caster. |
| Brute | 3 | Its slam marks a ring on the floor before it lands. | Shrugs off light hits. From range it paws the ground and charges; a charge into a wall stuns it, and it takes 1.5× damage while stunned. |

Elites hit harder and have more health. A faint violet arc at their feet marks them, and they
have their own art: a spiked helm and cloak, horns and a grander staff, a war-painted helmet.

`node tools/probe.mjs` measures difficulty with bots in the real sim, per-depth guardian fights
or whole runs (`--run`, with health carried between floors):
- **idle** stands still;
- **masher** walks at the nearest enemy and mashes attack;
- **skilled** also rolls away from every tell and bolt, and backs out of crowds at low health;
- **expert** reads tell timing: it rolls through attacks as they land, punishes recoveries,
  takes casters first, saves charged heavies for shields and brutes, backs out of crowds at
  low health, and prays at an altar when hurt if it passes one (it doesn't seek altars out
  or dodge spikes).

Every bot walks round walls to its target. A floor still unfinished after five minutes ends
the run there and is counted as a timeout, so a stuck bot can't pass for a cleared floor.

At the time of writing, over 60 whole runs each, the deepest floor reached was:

| Bot | Mean (95% CI) | Floor 1 cleared | Timeouts |
|---|---|---|---|
| Masher | 1.95 (1.77–2.13) | 77% | 0 |
| Skilled | 2.90 (2.65–3.15) | 97% | 1 (run 19, floor 3) |
| Expert | 3.37 (3.13–3.60) | 98% | 0 |

Rolling away from tells clearly beats mashing. Reading their timing is ahead on average, and the
expert's interval now only just touches the skilled bot's, but that gap isn't established yet.

URL options:
- `?seed=7` fixes the run;
- `?view=normal` starts in a debug view;
- `?paused=1` starts paused (step it from the console);
- `?worker=0` bakes floors on the main thread;
- `?scale=3` forces the upscale;
- `?hud=0` hides the HUD overlay (use it for frame comparisons);
- `?dither=ramp` and `?crossperp=0.04` try the other dither-partner rule (see `DITHER_PARTNER`
  in `src/engine/palette.js`).

Tuning options, for side-by-side comparisons (the defaults won blind comparisons; see the
comments on `LIGHTING` and `DITHER_PARTNER` in `src/engine/palette.js`):
- `?deadzone=0.45` sets how much of the frame dithers (0.12 dithers most surfaces; 0.49 almost none);
- `?tone=hue|channel` sets how bright coloured light rolls off;
- `?falloff=even|focused` sets the point-light falloff;
- `?lightgain=1` multiplies every point light;
- `?lightradius=1` multiplies the radius of the level's lights, `?lantern=1` the player's
  lantern, and `?ambient=0.3,0.3,0.42` sets the ambient light.

## Tools

| Command | What it does |
|---|---|
| `node tools/check.mjs` | Every piece bakes the same twice, the palette survives its own snap, the same seed gives identical bytes, 300 floors validate, a random walk never enters a wall, every walk frame differs, and the skill copies are in sync. |
| `node tools/sheets.mjs [--only id]` | Contact sheets in `out/sheets/`: reference crop beside the snapped, lit and per-channel renders of every piece and variant. No browser. |
| `node tools/capture.mjs [--seed 7] [--gallery]` | Real WebGL frames in `out/captures/` from headless Chromium: the final frame and every debug view, plus a page screenshot. `--eval "<js>"` runs page code first (for example `__game.spawn('brute', 40, 0)`). `--strip 16 --strip-step 2` tiles consecutive ticks into one image, the way to see hit flashes, hitstop and shake. `--strip-eval "__game.input.tap('attack')"` presses keys between those frames. |
| `node tools/probe.mjs [--run]` | Difficulty by bots in the real sim: guardian fights per depth, or whole runs with health carried between floors, with 95% confidence intervals. |
| `node tools/framedata.mjs` | Measures every enemy attack in the sim (windup, active, recovery, first hit, damage) and writes `docs/COMBAT.md` with the hero's move table and the tell language. |
| `node tools/sfx.mjs` | Renders every synthesized sound to `out/sfx/` (WAVs and a page to audition them) and checks levels, transients, end fades and category balance. |
| `node tools/find-crops.mjs sheet.png` | Finds every item on a flat-background reference sheet and prints tight `refRect`s, plus an annotated copy. Leaves out soft shadows and keeps pale grey items. |
| `node tools/side-by-side.mjs --ref … --rect … --piece … --diff` | A reference crop beside your render, with a difference panel, silhouette IoU and colour difference (OKLab ΔE). |
| `node tools/blind-ab.mjs make --a A.png --b B.png --out dir` | Sets up a blind A/B: each pair in both orders under random names, plus a key; `score` tallies a judge's answers and flags answers that follow the side. |
| `node tools/frame-stats.mjs frame.png` | Numbers to track while tuning a captured frame: colours, isolated pixels, dithered checker, warm share, and the light pool around the largest flame in view. Decide look changes blind; these show what a change did. |
| `node tools/live-check.mjs <url>` | Boots the deployed game in real time and reports HTTP errors, console errors and `info()`, plus a captured frame. |
| `node tools/sync-skills.mjs [--check]` | Copies the starter's modules into `skills/` (the starter is the single source); `--check` reports drift. |
| `node tools/make-fixture.mjs` | Regenerates the pipeline fixture in `refs/fixtures/`. |

`capture.mjs` uses Playwright's `chrome-headless-shell` from `~/Library/Caches/ms-playwright`
(or `CHROME_HEADLESS`). It starts its own server and always closes the browser.

## How a frame is made

1. **Bake** (CPU, in a Web Worker): the floor generator lays out rooms, corridors, stairs and
   props from a seed, and every tile and prop is painted into pixel buffers. Each pixel
   carries colour, coverage, height, glow and a surface normal.
2. **G-buffer**: the floor layer plus the props and the hero, sorted by their base y.
3. **Light**: ambient plus up to 32 point lights, each with its own height. Normals shade
   them, and glowing pixels light themselves.
4. **Snap**: every lit colour goes back onto the palette through a 64³ lookup table, with
   4×4 ordered dithering anchored to world pixels, so the pattern moves with the floor
   rather than with the screen.
5. **Overlay**: the HUD and damage numbers, already in palette colours, are copied over the
   snapped frame (final view only).
6. **Present**: the largest whole-number upscale that fits, letterboxed.

Combat effects are ordinary pixels in this pipeline:
- sparks, trails and bolts are emissive pixels in a view-sized buffer drawn over the sprites;
- telegraph rings sit in a second buffer under them;
- blood and debris that land are painted into the floor layer, and only that patch is
  uploaded again;
- hit flashes and death dissolves are per-sprite uniforms in the G-buffer pass;
- hits, bolts and pickups add short-lived point lights.

The simulation runs at a fixed 60 Hz. `window.__game` exposes `step(n)`, `capture(view)`,
`descend()`, `info()` and scripted input (`input.hold('right')`), so bots and tools get the
same result for the same seed every time.

## Layout

```
src/engine/    rng, pixel buffers, palette + lookup table, loop, input, WebGL2 renderer,
               sound (sfx.js synthesis, DOM-free; audio.js playback)
src/art/       registry, CPU previews, the creature kit (creature.js), and the pieces:
               dungeon tiles, props, furniture, wall mounts and decals; hero; enemies; fixture
src/world/     floor generator (themes, shapes, encounters) + validation, bake, bake worker
src/game/      sim (combat, DOM-free), enemies (types and behaviour), fx, hud, font, physics,
               player movement, and the game itself
refs/locked/   approved reference images (empty until you add them; see its README)
refs/fixtures/ the pipeline test card, not game art
tools/         serve, check, sheets, capture, find-crops, side-by-side, blind-ab, frame-stats, live-check, sync-skills, PNG codec
skills/        eight agent skills built from this starter (see below)
```

## Skills for agents

`skills/` holds eight agent skills that teach this approach, with tested assets and test
cases:

| Skill | Covers |
|---|---|
| `procedural-pixel-game` | the entry point |
| `web-game-teardown` | studying another game |
| `procedural-pixel-art` | painting art in code |
| `reference-art-loop` | references, crops, comparison |
| `pixel-lighting-pipeline` | the renderer |
| `seeded-dungeon-floors` | levels |
| `game-agent-harness` | determinism, captures, checks |
| `github-pages-game-deploy` | shipping |

How they were tested:
- **The cases:** 16 eval cases, each run by fresh agents with and without the skills, and
  graded by scripts or by blind graders.
- **Correctness:** in round 3, the last round to rerun several cases (8 of the 16), the runs
  with skills passed every assertion against 85% for the baselines they were compared with.
  Round 4 reran only the goblin and the room: 90% with skills against 91.5% without (the
  skill room missed a light-pool bar by 0.01). Round 5 reran both with the rewritten skills:
  the goblin passed its own checks, and the room passed 4 of its 5 graders, missing the same
  light-pool bar (ratio 1.36 against 1.5).
- **Look,** in blind side-by-sides against art made without the skills:
  - the skills win on the lantern prop and the renderer;
  - after the skills were rewritten as decision procedures (round 5), they also win on the
    goblin and the lit room. Two judges from different model families (Claude and Gemini)
    picked the skill-built version in both left/right orders, with medium confidence. Both
    still preferred the plainer art in one respect each: the baseline goblin looks more like
    a goblin (fangs, eyes, wide ears), and the baseline room has the stronger firelight.
- **Triggering:** 15 sample requests sent through `claude -p` with the skills installed, one
  run each. All 10 aimed at the five core skills triggered the right skill, and none of the 5
  near misses (Unity lights, an Aseprite export, a logo, API tests, choosing an engine)
  triggered a game skill. A small sample; the other three skills weren't tested.
- **Graders ship with the cases:** where a script decided a verdict, it sits in the case's
  `check/` folder with a README.

Link them into `~/.claude/skills/` to use them everywhere:

```bash
for d in skills/*/; do ln -sfn "$PWD/$d" ~/.claude/skills/$(basename "$d"); done
```

## Not built yet, and known limits

Not built: loot beyond health, inventory, music, saves, and radiance-cascade bounce lighting.
The renderer leaves room for cascades between the G-buffer and light passes.

Known limits:
- **No locked references yet.** Only the test fixture has its reference image. The game's 8
  pieces either name sheets in `refs/locked/` that don't exist yet or name none
  (`tools/check.mjs` counts them), so the art follows the prompts in
  `docs/REFERENCE_PROMPTS.md` rather than matching locked sheets.
- **The look was tuned by blind A/B between versions of this game,** not against an outside
  target. Several of those calls were low confidence; `src/engine/palette.js` records each
  one beside its setting.
- **A faint brown ring can show in the dark** where a light's last warm tint steps from dark
  stone to dark earth.
- **Lights have no occlusion:** a light reaches everything within its radius, walls included.
- **No recovery from a lost WebGL context.**
- **`find-crops` keeps the shadow of a pale item that has no outline** when the shadow
  touches it. It lists that region as kept, so crop it by hand.
- **Skill-built rooms light weakly.** The round-5 room won its blind comparison on
  readability, but its fire made a faint pool: to keep walls readable it raised ambient light
  and kept the lantern on, and the pool ratio fell to 1.36 (the bar is 1.5). Readable walls
  and a strong pool of light pull against each other until lights cast shadows (occlusion,
  not built yet).
- **The skill-built goblin is a spearman first and a goblin second:** thin ears, no fangs.
  It won on silhouette, the spear and the walk, not on identity.
