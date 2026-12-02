---
name: seeded-dungeon-floors
description: Generate and bake seeded procedural levels for a pixel game. Places rooms joined by a spanning tree of wide corridors with a few loops, puts the start and exit by walking distance, places props by rules, validates every level, and bakes the level into a big pixel layer plus y-sorted sprites and lights, in a Web Worker with transferable buffers. Use this whenever someone building a browser game (JavaScript, canvas or WebGL) needs roguelike or dungeon floors, procedural rooms and corridors, level validation, "every seed must be playable", level baking or loading hitches, or worker-based level building, even if they just say "make each run's map different". Not for Unity, Godot or other engines.
---

# Seeded dungeon floors

A floor is a pure function of its seed: `buildFloor(seed) -> layout`, then
`bakeFloor(layout) -> pixels + sprites + lights`. Purity is the point. A seed reproduces a
bug, a bot can play thousands of floors, and the art on each floor stays stable.

`assets/` is a runnable kit, synced from the pixel-arpg-starter, with flat imports:
- `floorgen.js`: layout, props, validation, BFS;
- `bake.js`: layers, sprites, lights, and transfer packing;
- `bake.worker.js`;
- the art it bakes (`tiles.js`, `props.js`, `brazier.js`, `furniture.js`, `wallmounts.js`,
  `decals.js`, registered by `art-index.js`);
- the shared `pixelbuf.js`, `palette.js`, `rng.js` and `registry.js`.

Try it, from this skill's `assets/` folder:

```bash
cd <this skill>/assets
node --input-type=module -e "import './art-index.js'; import { buildFloor, bakeFloor } from './bake.js'; const b = bakeFloor(buildFloor(7)); console.log(b.floor.rooms.length, 'rooms', b.sprites.length, 'sprites')"
```

Replace the art pieces with your own, keeping the ids and params the code asks for or
changing them there:
- in `bake.js`:
  - `dungeon.floor` `{ style, layout, moss, crack, tx, ty, region }`;
  - `dungeon.wall` `{ style, face, trim, tx, ty, region }`, where `trim` is a string of `n`,
    `e`, `w`;
  - `dungeon.stairs` `{ sealed }`.

  Each room's theme picks the floor style (`THEME_FLOOR` in floorgen.js), and walls beside a
  cave go rough. `bake.js` also imports the tile size `TILE` from `tiles.js`.
- in `floorgen.js`, by room theme:
  - hall: `dungeon.brazier` `{ lit }`, `dungeon.pillar` `{ broken }`, `dungeon.urn`
    `{ broken }`, `dungeon.rubble` `{ count }`;
  - crypt: `dungeon.sarcophagus` `{ open }` (two tiles wide), `dungeon.statue` `{ broken }`,
    `dungeon.candles` `{ count }`, `dungeon.bones`, `dungeon.cobweb` `{ corner }`,
    `dungeon.bloodstain`;
  - shrine: `dungeon.altar` `{ lit }`, `dungeon.runecircle` `{ tone }`;
  - storage: `dungeon.barrel`, `dungeon.crate` and `dungeon.chest` `{ open }`;
  - cave: `dungeon.puddle`;
  - on walls: `dungeon.torch` `{ lit }` and `dungeon.banner` `{ tone, torn }`, hung on wall
    faces (`wall: true`).

  `bake.js` skips any id that isn't registered, so a missing piece leaves a gap rather than
  failing the floor.

## Layout

1. **Rooms.** Place them at random positions, rejecting overlaps within a margin. A margin of
   3 or more tiles keeps a wall face plus wall top between rooms in three-quarter view. Sort
   the rooms (by x, then y) so room 0 is stable.
2. **Connections.**
   - Build a minimum spanning tree over room centres (Prim's algorithm) to guarantee
     connectivity.
   - Add a few short extra links (for example, pairs under 26 tiles apart, with p ≈ 0.2) so
     the floor has loops. Pure trees feel like corridors to dead ends.
3. **Corridors.**
   - L-shaped, with the horizontal-first or vertical-first order chosen by the RNG.
   - **Three tiles wide.** ARPG combat and crowds need room; single-tile halls feel like a
     roguelike from 1985.
4. **Start and exit.**
   - Start at room 0's centre.
   - Put the exit in the room whose centre is **farthest by walking distance** (BFS over open
     cells), not by straight-line distance.
   - Reserve a margin around both.
5. **Props by rule.**
   - Each room gets its own RNG, `hashInts(seed, salt, roomIndex)`, so editing one room's
     rules doesn't reshuffle the others.
   - Light sources go against the north wall, and only where the wall above is solid rock,
     never in a corridor mouth.
   - Pillars come in symmetric sets in big rooms.
   - Breakables sit in corners with two solid neighbours.
   - Decals go anywhere free.
   - Blocking props mark their cell solid in a separate `solid` grid.

## Validate every floor, in the game too

`validateFloor` returns a list of problems; an empty list means the floor is good. It checks:
- at least 3 rooms;
- the start is open and not solid;
- the exit cells are open;
- every walkable cell is reachable from the start, with blocking props counted;
- the exit is reachable.

`buildFloor` retries with a salted seed when validation fails, and keeps the caller's seed as
the floor's identity. Don't skip validation in production: a test pass over 300 seeds means
nothing for seed 301. (Emberwick had a validator that nothing called.)

## Bake

- **One layer for the whole floor** (W·16 × H·16 pixels).
  - Floor tiles are seeded by `hashInts(seed, tx, ty)`, with variant, moss and crack chosen
    from that seed and large-scale noise.
  - A wall cell with open floor directly south shows its brick face; every other wall cell
    shows its top, with a lit trim on the edges that meet open floor (`bake.js`; the art is
    in `procedural-pixel-art`).
  - Deep rock stays empty unless open floor lies within one tile, or two tiles below (where
    the wall face shows). That saves time and renders as void.
- **Decals** (rubble, stairs) are blitted into the layer.
- **Standing props become sprites.** Each sorts by its base y together with the actors.
  Place it so its anchor sits at the bottom centre of its tile.
- **Lights.** Each piece's `light()` hook contributes a light positioned relative to its
  anchor, with a default height when it gives none.
- **Timing.** A 72×54 floor generates in about 0.4 ms and bakes in about 60–100 ms in Node.

## Worker and loading

- **Bake in a module worker:**
  `new Worker(new URL('./bake.worker.js', import.meta.url), { type: 'module' })`.
- **Transfer the typed arrays, don't copy them.** Pack the layer's colour and data, the
  floor's grids, and each sprite's buffers into the transfer list, then rebuild the buffer
  objects on the other side (`bakedFromTransfer`).
- **Fade out, then commit.** Start the bake during the fade-out and swap in the new floor
  when both are done. Every visit builds a fresh floor.
- **Emberwick does it on the main thread instead:** its room bake is a generator stepped in
  about 8 ms slices between frames (`bakeRoomAsync`), with no worker. It still bakes
  synchronously on death respawn, on return to the title, and when stepped. A worker keeps
  the whole bake off the main thread; slicing avoids the transfer and works anywhere.
- **Handle failure.** If the bake rejects, log it, stay on the current floor and fade back
  in. Never leave the player under a black fade with no message.
- **Build synchronously when stepped or paused**, so tests are deterministic.

## Tests worth having

- The same seed gives byte-identical layers, sprite buffers and lights; a different seed
  differs.
- 300 or more seeds validate. Report how many needed a re-roll, the room-count range and the
  time per floor.
- A seeded random walk never puts the player inside a solid tile.
