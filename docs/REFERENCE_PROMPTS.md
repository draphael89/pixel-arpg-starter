# Reference prompts

Paste-ready prompts for the reference sheets. They cover every piece the starter paints:
- floor, wall and stairs tiles, in every style;
- the props, the furniture, the wall mounts, the decals and the spike trap;
- the hero and the four enemies.

Each prompt is self-contained; the shared style is already written into it.

The references set the target and the code follows. When a sheet you like disagrees with the
current placeholder art, the sheet wins.

## How to run them

1. **Generate 3–4 candidates per sheet** with any image model. Use the aspect ratio given
   with each prompt. If the model takes a negative prompt, paste the one at the bottom.
2. **Pick one per sheet** with this checklist:
   - every item is fully inside the frame, with empty background around it;
   - the background is one flat colour (light grey);
   - items are drawn at a consistent scale (the pillar about twice the brazier's height);
   - silhouettes read clearly at a glance;
   - there is no text, no labels and no watermark.
3. **Lock it.** Save it as a non-interlaced PNG under `refs/locked/` with the file name given
   below. On macOS, `sips` converts a JPEG or WebP:

   ```bash
   sips -s format png candidate.webp --out refs/locked/dungeon_props.png
   ```

   Never edit a locked file. A new version gets a new name.
4. **Set the crops.** Open the sheet, find each item's box, and replace that piece's
   placeholder `refRect` with `[x, y, w, h]`. Then run
   `node tools/sheets.mjs --only <id>` and compare REF with SNAPPED.
5. **Tune the palette** to the locked sheets. Sample the stone, ember, cloak, bone and moss
   colours and adjust `RAMPS` in `src/engine/palette.js`. Keep each ramp running dark to
   light, then run `node tools/check.mjs`.

Image models can't count pixels. The sizes in the prompts set relative proportions; the code
sets the exact sizes.

---

## 1. `dungeon_tiles.png`: floor, wall and stairs tiles

Aspect ratio **4:3**. Pieces: `dungeon.floor` (4 layouts, mossy, cracked), `dungeon.wall`
(face, top, top with lit trim), `dungeon.stairs`.

```text
Pixel art tile reference sheet for a dark top-down action RPG, three-quarter overhead view (like a classic top-down dungeon crawler), clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, no gradients, limited palette. Twelve separate square tiles arranged in a neat grid of 4 columns and 3 rows, each tile isolated with generous empty space around it, on a solid flat light grey background (#d4d4d4) with no texture, no vignette and no floor plane. Even, neutral lighting from the upper left; no cast shadows; no dramatic light.
Row 1: four dungeon floor tiles of cold slate-blue flagstones in dark grout: (a) one large square slab, (b) two long slabs stacked, (c) four small slabs in an offset pattern, (d) two tall slabs side by side. Subtle chipped edges, faint mineral speckle, each slab slightly bevelled.
Row 2: (e) the same flagstone floor with dark green moss creeping along the grout lines, (f) a flagstone floor tile with one long jagged black crack, (g) a dungeon wall face seen from the front: four courses of rough grey-blue bricks with dark mortar, a pale stone lip along the very top edge and a dark shadowed base, (h) the top of a thick dungeon wall seen from above: near-black stone with faint texture and a thin pale stone rim along the top and left edges.
Row 3: (i) a square stairwell descending into darkness, drawn as a 2 by 2 tile area: stone steps stepping down toward the top of the image, each step darker than the one before, the far steps lost in black; a ring of small glowing teal runes set into the stone rim around the opening. (j) (k) (l) leave empty.
Palette: slate stone #1f1e2b #2c2b3c #3b3b50 #4f5266 #6a7080 #8e95a0, moss #2f4128 #4a5e33 #6f8445, teal rune glow #39948a #7fd1b9, near-black #0b0a10. No text, no labels, no numbers, no watermark.
```

## 2. `dungeon_props.png`: standing props

Aspect ratio **16:9**. Pieces: `dungeon.brazier` (lit, unlit), `dungeon.pillar` (intact,
broken), `dungeon.urn` (intact, broken), `dungeon.rubble`.

```text
Pixel art prop reference sheet for a dark top-down action RPG, three-quarter overhead view, clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, limited palette, each object outlined with a thin near-black outline. Seven separate objects standing in one row from left to right, evenly spaced with generous empty space between them, all at the same pixel scale, on a solid flat light grey background (#d4d4d4) with no texture and no floor plane, only a tiny dark contact shadow under each object. Even, neutral lighting from the upper left; no glow halos except the fire itself.
1. A lit stone brazier: a wide shallow carved stone bowl on a short round pedestal and a squat stepped foot, filled with glowing ember coals, a tall teardrop flame in orange and gold with a pale yellow-white core. About as tall as a person's waist.
2. The same brazier unlit: dark ash and cold charcoal in the bowl, no flame.
3. A tall stone pillar about twice the height of the brazier: square stepped plinth, a fluted round shaft with vertical grooves, a carved square capital on top.
4. The same pillar broken: the shaft snapped off at about half height with a jagged sheared top, the capital missing.
5. A clay urn about half the brazier's height: round belly, narrow neck, flared lip, a pale bone-coloured glazed band around the shoulder.
6. The same urn smashed: a ring of broken base and two or three curved shards lying beside it.
7. A small low pile of loose grey rubble stones of mixed sizes.
Palette: slate stone #2c2b3c #3b3b50 #4f5266 #6a7080 #8e95a0 #b9bec4, ember and fire #6b1f12 #a3341a #d9601f #f29b38 #ffd36b #fff1c2, fired clay #3d2b25 #57402f #75573c #95744d, bone glaze #cfc3a5 #ece4cf, near-black outline #0b0a10. No text, no labels, no numbers, no watermark.
```

## 3. `hero_turnaround.png` and `hero_combat.png`: the hero

Piece: `hero.figure`. Its `refRect` gives one 64×128 cell per facing, in facing order: front,
front-right, right, back-right, back, back-left, left, front-left. The combat sheet shows the
poses the game uses for the combo, the roll, hurt and death.

```text
Pixel-art character turnaround sheet for a top-down 3/4-view dark-fantasy ARPG, one row of 8 cells, each 64x128, in this facing order: front (toward viewer), front-right, right, back-right, back, back-left, left, front-left. Same character in every cell: a small hooded wanderer about 24 px tall, in a long deep-teal cloak that flares at the hem, with a thin bone-white trim along the hem. Over the shoulders is a shorter, lighter teal mantle with a dark lower edge. A rounded teal cowl hood whose tip falls back over the shoulders. On the front and front-3/4 views the hood opening is pitch black with two small ember-orange glowing eyes and no visible face; on back views no face shows. Leather gloves, dark trousers and brown boots peek out below the hem. Right hand: a straight steel arming sword held low and angled out, about 10 px long, with a bright edge highlight, a small brass crossguard and pommel, and a dark leather grip. Left hand: a small iron lantern with a warm glowing amber core, hung clear of the cloak. Limited palette: teal ramp for cloth, cool greys for steel, warm browns for leather, amber/ember for the lantern and eyes, near-black outline. Crisp single-pixel black outline, hue-shifted shading, lit from the top-left, no anti-aliasing, no dithering noise, flat neutral grey background, no text, no ground shadow.
```

```text
Pixel-art combat animation sheet for the same character (small hooded wanderer, long deep-teal cloak with bone-white hem trim, lighter teal shoulder mantle, black hood opening with two ember eyes, steel arming sword with brass guard in the right hand, small glowing iron lantern in the left), top-down 3/4 view, all cells facing front-right, 64x64 cells, flat neutral grey background, crisp black outline, no anti-aliasing, no text.
Row 1, forehand slash: windup with the shoulders coiled and the sword raised back over the right shoulder; the strike, lunging forward with the arm fully extended and the blade sweeping horizontally across the front; the follow-through, body turned through and the blade low on the far left side.
Row 2, the backhand return mirrored: sword carried across to the left shoulder; a backhand strike stepping in on the right foot; the follow-through low on the right side.
Row 3, finisher: a deep crouched windup with the sword held low behind; four cells of a full spin, body turning a quarter each cell, sword arm straight out to the side at full reach and the cloak flaring outward; recovery in a wide stance with the sword out low.
Row 4, dodge roll: a low dive forward; two cells tucked into a tight ball wrapped in the cloak, visibly rotated a quarter turn apart (the hem trim stripe and the sword angle show the turn); coming up into a crouch with one knee down.
Row 5: hurt, recoiling backward with the sword arm flung up and out and the lantern arm thrown back; collapsing to the knees, slumped over the sword planted point-down, lantern set on the floor; lying face down on the floor with the sword flung out beside the body and the lantern standing upright on the floor beside it, still glowing.
Row 6, heavy attack: crouched with the sword raised overhead in both hands, the blade's edge glowing; then slamming it down two-handed so the point strikes the floor well ahead, body bent over it, cloak flaring.
Exaggerated, readable key poses, as in classic 16-bit action RPGs.
```

## 4. `dungeon_mood.png`: the lit look (optional, recommended)

Aspect ratio **16:9**. No piece points here. This is the target for `tools/capture.mjs`: what a
lit room should feel like under the game's lights, so you judge the final frame against it,
not only the flat-lit sheets.

```text
In-game screenshot of a dark top-down pixel art action RPG, three-quarter overhead view, low resolution pixel art upscaled with crisp square pixels, limited palette with visible ordered dithering in the gradients. A sunken slate-stone dungeon room seen from above: blue-grey flagstone floor with moss in the grout, thick brick walls along the top edge with dark wall tops, two lit stone braziers against the back wall throwing warm orange pools of light across the floor, two fluted stone pillars, a few clay urns in the corners, a small hooded wanderer in a teal cloak in the middle of the room holding a lantern that casts a small warm circle of light, and in the far corner a square stairwell descending into blackness ringed with faint glowing teal runes. Everything outside the light falls off into cool deep blue-black shadow. Moody, quiet, readable. No user interface, no text, no watermark.
```

## 5. Animation concepts (image-to-video, optional)

Run these on a cropped single view from the locked turnaround (front view for the walk, the
lit brazier from the props sheet for the flame). They're for timing only: watch them, don't
trace them.

```text
Hero walk: the hooded wanderer walks steadily toward the camera in place, a calm looping walk cycle, the cloak hem swinging with each step, the sword held low in the right hand, the lantern in the left hand swaying gently and its flame flickering, the hood bobbing slightly; static camera, flat light grey background, no camera movement, no other motion.
```

```text
Brazier flame: the flame in the stone brazier flickers and sways in a slow seamless loop, embers in the bowl pulsing brighter and dimmer, a few sparks rising; the stone bowl and pedestal stay perfectly still; static camera, flat light grey background.
```

## 6. More tile styles (extends sheet 1)

Aspect ratio **16:9**. Pieces: `dungeon.floor` styles `crypt`, `cave` and `shrine`, `dungeon.wall`
style `cave`, and `dungeon.stairs` `{ sealed }`. One piece points at one sheet, so these tiles
belong on `dungeon_tiles.png` too: generate them with sheet 1 as one image if your model
holds that many tiles. Otherwise lock this as `dungeon_tiles_b.png` and point the new styles'
`refRect` at it in `src/art/pieces/dungeon/tiles.js`.

```text
Pixel art tile reference sheet for a dark top-down action RPG, three-quarter overhead view (like a classic top-down dungeon crawler), clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, no gradients, limited palette. Ten separate square tiles arranged in a neat grid of 5 columns and 2 rows, each tile isolated with generous empty space around it, on a solid flat light grey background (#d4d4d4) with no texture, no vignette and no floor plane. Even, neutral lighting from the upper left; no cast shadows; no dramatic light.
Row 1: (a) a crypt floor drawn as a 2 by 2 tile area: one large dark dressed stone slab in near-black grout, a thin engraved line inset just inside its border, a small worn engraved diamond at its centre, cold damp darker patches. (b) the same crypt slab with an engraved ring at its centre instead. (c) a rough cave floor drawn as a 2 by 2 tile area: packed brown earth in broad soft patches, a few small grey and sandy pebbles each with a tiny dark shadow, a flat grey rock shelf showing through, darker damp hollows, no grid and no tiles. (d) a shrine floor drawn as a 2 by 2 tile area: a polished diamond checkerboard of two slate-grey tones, thin dull teal inlay lines along every diamond edge, a tiny bone-coloured stud in the centre of every other diamond. (e) a cave wall face seen from the front: rounded irregular grey boulders with dark cracks between them, a band of brown earth strata through the lower half, a ragged pale rock lip along the top and a dark rubble foot.
Row 2: (f) the top of a cave wall seen from above: rough lumpy near-black rock with a few brown earth patches and a jagged pale rim along its top edge. (g) a square stairwell drawn as a 2 by 2 tile area, open: dressed stone rim with small glowing teal runes carved into a groove around it, stone steps descending toward the top of the image, each step darker than the last, the far steps and the back wall lost in black, the side walls of the well widening with depth. (h) the same stairwell sealed: identical rim and steps, but a dark iron grating covers the opening, a round stone seal plate sits at its centre carved with a dim violet sigil, and the rim runes are dull dark violet with only a faint glow. (i) (j) leave empty.
Palette: slate stone #1f1e2b #2c2b3c #3b3b50 #4f5266 #6a7080 #8e95a0, earth #2a1e1c #3d2b25 #57402f #75573c #95744d, teal rune glow #1f5c5e #39948a #5db5a2, violet seal #2b0f45 #4a1a6e #7a2b9c, bone #a89a80, near-black #0b0a10. No text, no labels, no numbers, no watermark.
```

## 7. `dungeon_decals.png`: floor decals

Aspect ratio **16:9**. Pieces: `dungeon.bones`, `dungeon.cobweb`, `dungeon.bloodstain`,
`dungeon.runecircle`, `dungeon.grate`, `dungeon.puddle`.

```text
Pixel art floor decal reference sheet for a dark top-down action RPG, three-quarter overhead view, clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, limited palette. Each decal lies flat on a small square patch of plain dark slate floor so it is shown in place; the patches are arranged in two rows with generous empty space between them, all at the same pixel scale, on a solid flat light grey background (#d4d4d4). Even, neutral lighting from the upper left.
Row 1, left to right: 1. a small scatter of old bones: two or three long bones with knobbed ends, a few curved ribs and a small skull, pale bone with thin dark shadows. 2. a sparse dusty cobweb strung in the top-left corner of its patch: four thin straight strands fanning out from the corner joined by a few sagging threads, pale grey, mostly gaps. 3. the same cobweb in the top-right corner. 4. three old dried bloodstains, small, medium and large: dark red blobs with a darker brown dried rim and a few splatter dots, flat and dull, no shine.
Row 2, left to right: 5. a summoning circle drawn in three-quarter view as an ellipse about one and a half times as wide as it is tall, three tiles wide: two thin outer rings with small rune glyphs between them, a pentagram inside, a tiny ring at the centre, thin glowing violet lines only, the floor showing through everywhere else. 6. the same circle glowing teal, with two crossed triangles in place of the pentagram. 7. a square iron floor drain grate set into a stone slab: a pale stone frame, dark iron slats over a black drain, one crossbar, small rust stains. 8. three shallow dark water puddles, small, medium and large: still near-black water, a pale highlight along the far edge, a faint teal reflection streak.
Palette: slate stone #1f1e2b #2c2b3c #3b3b50 #4f5266 #6a7080 #8e95a0, bone #a89a80 #cfc3a5 #ece4cf, blood #5a1424 #8c2a35, dried brown #2a1e1c, rust #3d2b25 #57402f, violet glow #4a1a6e #7a2b9c #b04fd0 #e08cf2, teal glow #163c41 #1f5c5e #39948a #5db5a2, near-black #0b0a10. No text, no labels, no numbers, no watermark.
```

## 8. `dungeon_furniture.png`: furniture and breakables

Aspect ratio **21:9** or the widest available. Pieces: `dungeon.barrel`, `dungeon.crate`,
`dungeon.chest`, `dungeon.sarcophagus`, `dungeon.altar`, `dungeon.statue`, `dungeon.candles`.

```text
Pixel art furniture reference sheet for a dark top-down action RPG, three-quarter overhead view, clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, limited palette, each object outlined with a thin near-black outline. Fourteen separate objects in two rows, evenly spaced with generous empty space between them, all at the same pixel scale as a waist-high stone brazier, on a solid flat light grey background (#d4d4d4) with no texture and no floor plane, only a tiny dark contact shadow under each object. Even, neutral lighting from the upper left; no glow halos except flames and magic.
Top row, left to right: (1) a banded wooden barrel with a bulging belly, vertical staves with dark seams, two iron hoops, a round wooden lid; (2) a square plank crate showing its top and front, a lighter wooden frame, a diagonal brace across the front, small iron corner brackets; (3) a wooden treasure chest with a rounded domed lid, two iron straps and a small gold lock plate; (4) a long stone sarcophagus two floor tiles wide, long axis horizontal, a lid carved with the relief of a lying knight holding a sword, three recessed panels on the front; (5) a stone altar two tiles wide with an overhanging slab, a deep red cloth with gold border and bone fringe hanging down the front, a glowing violet rune sewn on the cloth, a small skull on top and clusters of white candles at both ends; (6) a stone statue of an armoured knight in a great helm on a square plinth, both hands resting on the pommel of a sword held point-down, as tall as a stone pillar; (7) a small cluster of four white floor candles of different heights with wax drips and tiny flames.
Bottom row, the same objects in their other state: (8) the barrel burst: a low ring of the base, two splintered staves still standing, others flung outward, a dark wine puddle; (9) the crate smashed: the bottom rail and two snapped posts, the brace hanging loose, a plank on the floor; (10) the chest open: lid tipped back, a small heap of gold coins glinting inside; (11) the sarcophagus open: the lid pushed off and leaning diagonally against the front, the dark inside showing a skeleton; (12) the altar unlit: cold candles, the rune dull; (13) the statue broken: head and left arm gone, rubble and the fallen helm at its feet; (14) leave empty.
Palette: slate stone #2c2b3c #3b3b50 #4f5266 #6a7080 #8e95a0 #b9bec4, wood and leather #2a1e1c #3d2b25 #57402f #75573c #95744d, gold #f29b38 #ffd36b, bone and wax #a89a80 #cfc3a5 #ece4cf, cloth red #5a1424 #8c2a35 #c23b3b, violet magic #7a2b9c #b04fd0 #e08cf2, moss #2f4128 #4a5e33, flame #d9601f #f29b38 #ffd36b #fff1c2, near-black outline #0b0a10. No text, no labels, no numbers, no watermark.
```

## 9. `dungeon_wallmounts.png`: torches and banners

Aspect ratio **16:9**. Pieces: `dungeon.torch`, `dungeon.banner`.

```text
Pixel art reference sheet of wall-mounted dungeon decorations for a dark top-down action RPG, three-quarter overhead view, clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, limited palette, each object outlined with a thin near-black outline. Eight separate objects in one row, evenly spaced with generous empty space between them, all at the same pixel scale, each shown flat against an invisible wall, on a solid flat light grey background (#d4d4d4) with no texture and no wall drawn. Even, neutral lighting from the upper left; no glow halos except the flame.
Left to right: (1) a lit wall torch: a small iron wall plate with two rivets, an iron ring holding a wooden torch shaft, a head of dark pitch-soaked wrappings, a tall orange teardrop flame with a pale yellow core; (2) the same torch unlit, its head charred black with grey ash; (3) a narrow hanging banner of deep red cloth on a wooden rod with small gold finials, hung by a cord from a nail, a bone-white skull emblem, gold trim down the sides and a pointed hem; (4) a violet banner of the same shape with a bone-white eye emblem; (5) a teal banner of the same shape with a bone-white downward chevron; (6) (7) (8) the same three banners torn: ragged shredded bottoms, a hole and a diagonal rip, frayed darker edges, no hem trim.
Palette: iron #2c2b3c #3b3b50 #4f5266 #6a7080 #b9bec4, wood #3d2b25 #57402f #75573c #95744d, gold #f29b38 #ffd36b, flame #a3341a #d9601f #f29b38 #ffd36b #fff1c2, banner red #5a1424 #8c2a35 #c23b3b, banner violet #4a1a6e #7a2b9c #b04fd0, banner teal #1f5c5e #2a7973 #39948a, bone #a89a80 #cfc3a5 #ece4cf, near-black outline #0b0a10. No text, no labels, no numbers, no watermark.
```

## 10. `enemy_skeleton.png`: the skeleton

Aspect ratio **16:9** or wider. Piece: `enemy.skeleton`, compared one facing per cell
(`refRect` gives one 64×128 cell per facing; change it to match the locked sheet).

```text
Pixel art enemy reference sheet for a dark top-down action RPG, three-quarter overhead view, clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, limited palette, thin near-black outline. Two rows, every figure the same size, design and proportions, evenly spaced with generous empty space between them, on a solid flat light grey background (#d4d4d4) with no texture and no floor plane, only a tiny dark contact shadow under each figure. Even, neutral lighting from the upper left; no glow halos except the eyes.
The character: a hunched skeleton warrior about the height of a small hooded adventurer, a big skull with two round black eye sockets each holding a tiny ember-orange point of light, a jaw with a row of teeth, a ribcage of separate curved ribs with dark brown gaps between them over a bare spine and a winged pelvis, thin limbs with knobbed knees and elbows, holding a notched, rust-flecked short sword in its right hand. Weathered bone, cream only on the top of the skull and shoulders, cool grey in the shadows.
Row 1, a turnaround in a guarded stance: (1) facing the viewer, (2) turned three-quarters toward the viewer's right, (3) side profile facing right, the skull and jaw jutting forward, (4) turned three-quarters away toward the upper right, (5) facing directly away, spine and shoulder blades only, no face.
Row 2, facing three-quarters toward the viewer's right: (6) attack windup: sword drawn back over the right shoulder, weight on the back foot; (7) the lunge: sword swept across the front, leaning hard forward; (8) collapsed into a heap of bones with the skull resting on top and the sword lying beside it; (9) the elite version facing the viewer: a spiked iron helm, a ragged dark-red cloak with a torn hem, a round wooden shield with an iron rim and boss on the left arm, eye sockets burning violet instead of orange.
Palette: bone #a89a80 #cfc3a5 #ece4cf, bone shadow and crevices #2c2b3c #3b3b50, sword iron #4f5266 #8e95a0 #b9bec4, rust and grip #3d2b25 #57402f, shield wood #57402f #75573c, eye glow #f29b38 #ffd36b, elite eye glow #b04fd0 #e08cf2, near-black #0b0a10. No text, no labels, no numbers, no watermark.
```

## 11. `enemy_hexer.png`: the hexer

Aspect ratio **16:9** or wider. Piece: `enemy.hexer` (one 64×128 cell per facing until the
sheet is locked).

```text
Pixel art enemy reference sheet for a dark top-down action RPG, three-quarter overhead view, clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, limited palette, thin near-black outline. Two rows, every figure the same size, design and proportions, evenly spaced with generous empty space between them, on a solid flat light grey background (#d4d4d4) with no texture and no floor plane, only a tiny dark contact shadow under each figure. Even, neutral lighting from the upper left; no glow halos except the magic itself.
The character: a gaunt hunched cultist about the height of a small hooded adventurer, in long tattered very dark violet robes that flare toward a ragged, notched hem, a short tattered mantle that widens the shoulders, wide bell sleeves, a tall pointed cowl that droops to one side, its opening black shadow framing a pale bone mask with two narrow slanted glowing violet eye slits, a crooked wooden staff taller than the cultist held out from the body with a glowing violet gem cradled in its forked crook, long thin pale bone-white hands with hooked fingers, a brown rope belt with a knot and a small dangling bone charm, dark leather-wrapped feet just visible under the hem.
Row 1, a turnaround in a relaxed standing pose, hands hanging at the sides: (1) facing the viewer, (2) turned three-quarters toward the viewer's right, (3) side profile facing right, (4) turned three-quarters away toward the upper right, (5) facing directly away, the back of the hood and robe only, no mask visible.
Row 2, facing three-quarters toward the viewer's right: (6) casting windup: leaning back, the staff hoisted straight up overhead, the free hand cupping a small glowing orb at the chest; (7) casting release: lunging forward, the staff levelled at the right like a spear and the free hand thrust out holding a blazing violet-white orb; (8) the elite version standing facing the viewer: the same cultist with two curved bone horns rising from the hood and a small bone spike on the brow, a tall stiff collar standing up behind the head, and thin glowing violet glyph marks along the hem, cuffs and capelet edge.
Palette: robe violet #2b0f45 #4a1a6e #7a2b9c #b04fd0, magic glow #e08cf2 #fcd2ff, bone mask and hands #a89a80 #cfc3a5 #ece4cf, rope and leather #3d2b25 #57402f #75573c #95744d, near-black #0b0a10. No text, no labels, no numbers, no watermark.
```

## 12. `enemy_gnawer.png`: the gnawer

Aspect ratio **16:9** or wider. Piece: `enemy.gnawer` (one 64×64 cell per facing until the sheet
is locked).

```text
Pixel art creature turnaround reference for a dark top-down action RPG, three-quarter overhead view (like a classic top-down dungeon crawler), clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, limited palette, thin near-black outline on the outer silhouette only. The same single creature shown seven times in one row, evenly spaced with generous empty space between them, identical size, design and proportions in every view, on a solid flat light grey background (#d4d4d4) with no texture and no floor plane, only a small dark oval contact shadow under each. Even, neutral lighting from the upper left.
The creature: a dog-sized plague rat, low and hunched, its round haunches higher than its shoulders, mangy dark brown fur on the flanks and legs with a pale grey stripe along its back and shoulders, a small pointed head with a long tapering muzzle and a pink nose tip, two big round thin-skinned ears that stick out past the sides of the head (pale greyish-tan on the back, pink inside), tiny beady glowing ember-orange eyes, two yellowed incisors visible under the nose, short dark legs with pale pinkish paws, and a long naked scaly tail, thick at the root and pale at the tip, swept off to one side in a loose curve.
Views, left to right: (1) front, facing the viewer; (2) front three-quarter; (3) side profile facing right; (4) back three-quarter; (5) back, facing away (ears and tail still clearly visible); (6) the crouch before a lunge, side view facing right: haunches pressed low, head low and level, ears flattened back, lips peeled off the yellow incisors, tail held stiff and raised behind; (7) the lunge, side view facing right: body stretched long and low and leaving the ground, forepaws reaching ahead under the chin, hind legs kicked out straight behind, jaws wide open showing dark red mouth and yellow incisors, tail streaming back.
Palette: fur #2a1e1c #3d2b25 #57402f #75573c #95744d, cool shadow #2c2b3c, bare skin and tail #a89a80 #95744d, inner ear and nose #8c2a35 #c23b3b, incisors #cfc3a5 #ece4cf, eye glow #ffd36b, near-black outline #0b0a10. No text, no labels, no numbers, no watermark.
```

## 13. `enemy_brute.png`: the brute

Aspect ratio **16:9**. Piece: `enemy.brute`: five views in facing order 0–4, then the slam
and the charge.

```text
Pixel art character reference sheet for a dark top-down action RPG, three-quarter overhead view, clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, limited palette, thin near-black outline on the outer silhouette only. The same single creature shown seven times in one row, evenly spaced with generous empty space between them, identical size, design and proportions in every view, on a solid flat light grey background (#d4d4d4) with no texture and no floor plane, only a dark oval contact shadow under each figure. Even, neutral lighting from the upper left.
The creature: a hulking grave-ogre about one and a half times the height of a human, hunched forward, with a huge barrel chest, a sagging belly, a hump of muscle behind the neck, enormous shoulders and long thick arms whose fists hang to its knees, and short thick bowed legs on big flat feet. A small bald head pushed forward and sunk between the shoulders, a heavy brow over two tiny glowing ember-orange eyes, a jutting underbite with two short ivory tusks pointing up. Green-grey hide, darker on the trunk and lighter on the arms and shoulders. A dark brown leather loincloth with a belt and a small bronze buckle. A broken iron shackle with two dangling chain links on its left wrist. In its right hand a crude club made from a tree limb, thick and knotted at the head, bound with two iron bands, about as long as the ogre's arm.
Views 1 to 5, standing in a heavy neutral stance with the club hanging at its side: front, front three-quarter, side (facing right), back three-quarter, back. View 6: the slam windup seen from the front three-quarter, body arched back, the club hauled up overhead in both hands, straining. View 7: the charge seen from the side, bent almost horizontal, head and shoulder down, legs in a long running stride, club trailing behind.
Palette: hide #1f2a1d #2f4128 #4a5e33 #6f8445, leather and wood #2a1e1c #3d2b25 #57402f #75573c #95744d, iron #2c2b3c #4f5266 #6a7080 #8e95a0, tusks #cfc3a5 #ece4cf, eye glow #f29b38 #ffd36b, near-black outline #0b0a10. No text, no labels, no numbers, no watermark.
```

For the elite, add to the same prompt or run as a second sheet: "an open-faced iron helmet
with two curved bone horns, two blood-red war-paint stripes across the chest (#8c2a35), and
eyes glowing violet (#e08cf2) instead of orange."

## 14. `dungeon_traps.png`: the spike trap

Aspect ratio **16:9**. Piece: `dungeon.spikes` `{ state }`: down, warn, up.

```text
Pixel art reference sheet of a floor spike trap for a dark top-down action RPG, three-quarter overhead view, clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, limited palette. Three square floor tiles in one row, evenly spaced with generous empty space between them, each the same iron plate set into a dark slate flagstone, on a solid flat light grey background (#d4d4d4). Even, neutral lighting from the upper left.
(1) Down: a dark iron plate flush with the floor, a three-by-three grid of small dark square holes and four rivets; calm, easy to overlook. (2) Warning: the same plate with the steel tips just peeking out of every hole and a bright glint on two of them. (3) Up: nine sharp steel spikes standing straight up out of the holes, each a little taller than a boot, bright tips catching the light.
Palette: slate stone #1f1e2b #2c2b3c #3b3b50 #4f5266, iron and steel #6a7080 #8e95a0 #b9bec4, near-black #0b0a10. No text, no labels, no numbers, no watermark.
```

## Negative prompt (for models that take one)

```text
text, letters, numbers, labels, watermark, signature, logo, UI, frame, border, photo, 3D render, realistic, smooth shading, soft airbrushed gradients, blurry, anti-aliasing, painterly, isometric diamond grid, perspective camera, multiple characters in one view, inconsistent scale, cropped objects, busy background, textured background, vignette
```
