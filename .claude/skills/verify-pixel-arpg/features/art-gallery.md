# Art gallery

The art gallery shows every code-painted piece with its reference crop beside the snapped,
lit, albedo, normal, height and emissive renders of each variant. A person filters pieces by
id, changes the pixel scale, switches the reference cell between side by side and an onion
skin under the snapped render, and links back to the game.

## Sub-features

- `gallery-open` lists all 9 pieces, with a header count of `9 piece(s)`.
- `gallery-filter` keeps only the pieces whose id contains the typed text, ignoring case.
- `gallery-scale` redraws every cell at the chosen scale (`auto`, 2, 3, 4, 6, 8); each piece's
  meta line shows `×N`.
- `gallery-compare` switches between `side` and `onion` (the reference drawn under the snapped
  render). It is only visible on pieces whose reference image exists.
- `gallery-url` presets the filter, scale and mode with `?filter=`, `?scale=` and `?mode=`.
- `gallery-back` returns to the game through the "back to the game" link.

## How to get to it (user POV)

- Choose the "art gallery" link in the game's help bar, bottom left.
- Open `gallery.html` directly, with or without `?filter=…&scale=…&mode=…`.

## Driving it with arpg.mjs

Preconditions:

- A healthy run on the game page: `node .claude/skills/verify-pixel-arpg/arpg.mjs open game`.
- The repo's 9 art pieces are registered: `fixture.testcard`, `dungeon.floor`, `dungeon.wall`,
  `dungeon.stairs`, `dungeon.pillar`, `dungeon.urn`, `dungeon.rubble`, `dungeon.brazier`,
  `hero.figure`.

- **Open from the game.** Choose the help-bar link. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs click --text "art gallery" --wait gallery`. `after.url` is `/gallery.html`, `after.gallery.count` is `9 piece(s)`, and `pieces` lists all 9 ids. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs shot gallery-link-after`.
- **Filter by family.** Type into the filter. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs type --selector "#filter" --text dungeon`. `count` is `7 piece(s)`, and every listed id starts with `dungeon.`.
- **Filter to one piece.** Replace the text. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs type --selector "#filter" --text hero`. `count` is `1 piece(s)` and `pieces` is `["hero.figure"]`.
- **Scale.** Choose scale 4. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs choose --selector "#scale" --option 4`. `chose.value` is `4`, and the hero's meta line reads `actor · 20×30 · ×4 · missing ref refs/locked/hero_turnaround.png [a cell per variant]`.
- **Compare mode.** Choose the onion skin. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs choose --selector "#mode" --option onion`. `chose.text` is `onion: ref under snapped`. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs shot gallery-hero-onion`. The reference cells still read "missing", because the hero has no locked reference yet.
- **Onion on a piece with a reference (URL entry).** Open with presets. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs open gallery --query "filter=fixture&mode=onion"`. `pieces` is `["fixture.testcard"]` and `mode` is `onion`. The meta line reads `fixture · 12×16 · ×7 · ref refs/fixtures/testcard.png [24, 16, 72, 96]`. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs shot gallery-fixture-onion`: the REF cell shows the test card with the snapped render laid over it.
- **Scale from the URL.** Run `node .claude/skills/verify-pixel-arpg/arpg.mjs open gallery --query scale=2`. `scale` is `2` and the meta lines read `×2`. Then `node .claude/skills/verify-pixel-arpg/arpg.mjs choose --selector "#scale" --option 6` switches them to `×6`.
- **Back to the game.** Choose the header link. Run `node .claude/skills/verify-pixel-arpg/arpg.mjs click --text "back to the game" --wait game`. `after.url` is `/index.html` and the HUD reads `depth 0  ·  run seed <random>  ·  play`.

## Gotchas

- Three declared reference sheets don't exist yet (`refs/locked/dungeon_tiles.png`,
  `dungeon_props.png`, `hero_turnaround.png`), so the gallery's load logs three 404s and those
  pieces show "missing ref". That is the repo's current state; `doctor` lists them without
  failing. Any other 404 is a real fault.
- The compare mode has nothing visible to compare on pieces without a reference; today only
  `fixture.testcard` has one. Prove `onion` on `fixture.testcard`.
- Changing a control doesn't update the URL. Re-opening `gallery.html` without a query resets
  the filter, scale and mode.
- Clicking a `<select>` itself opens a native popup that headless Chromium can't drive.
  `choose` clicks the label text and types the option instead, the way a keyboard user would.
  Don't fall back to setting `.value`; that skips the `input` event the gallery listens for.
- "back to the game" links to `index.html` without a seed, so the run seed afterwards is
  random. Run `open game` to get back to the seed-7 baseline.
- The gallery redraws asynchronously. `type` and `choose` wait until `#count` matches the
  number of rendered pieces before reading the result.
