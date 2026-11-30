# Reference prompts

Paste-ready prompts for the first locked reference sheets. They cover every piece the starter
paints today: floor, wall and stairs tiles; the brazier, pillar, urn and rubble props; the
hero. Each prompt is self-contained; the shared style is already written into it.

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

## 3. `hero_turnaround.png`: the hero

Aspect ratio **16:9** (or the widest the model offers). Piece: `hero.figure`.

The code draws 8 facings, and facings 5–7 mirror 1–3, so five views cover all of them, in
this order: front (facing 0), front three-quarter (1), side (2), back three-quarter (3),
back (4).

```text
Pixel art character turnaround reference for a dark top-down action RPG, three-quarter overhead view, clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, limited palette, thin near-black outline. The same single character shown five times in one row, evenly spaced with generous empty space between them, identical size, design and proportions in every view, standing in a relaxed neutral pose, on a solid flat light grey background (#d4d4d4) with no texture and no floor plane, only a tiny dark contact shadow under each figure. Even, neutral lighting from the upper left.
The character: a small hooded wanderer, about two and a half heads tall, wrapped in a long deep teal cloak that falls to the ankles and flares slightly at the hem, a thin bone-white trim along the cloak's hem, a deep rounded hood whose opening is a solid black void with two tiny glowing ember-orange eyes, dark boots just visible under the hem, small leather-gloved hands, and a small brass lantern with a warm glowing flame held low in the character's right hand.
Views left to right: (1) facing the viewer, (2) turned three-quarters toward the viewer's right, (3) side profile facing right, (4) turned three-quarters away toward the upper right, showing mostly the back, (5) facing directly away, the back of the hood and cloak only, the lantern peeking out at the side.
Palette: cloak teal #1f5c5e #39948a #7fd1b9, bone trim #a89a80 #cfc3a5, leather #3d2b25 #57402f #75573c, lantern brass and flame #95744d #f29b38 #ffd36b #fff1c2, near-black #0b0a10. No text, no labels, no numbers, no watermark.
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
Hero walk: the hooded wanderer walks steadily toward the camera in place, a calm looping walk cycle, the cloak hem swinging with each step, the lantern in the right hand swaying gently and its flame flickering, the hood bobbing slightly; static camera, flat light grey background, no camera movement, no other motion.
```

```text
Brazier flame: the flame in the stone brazier flickers and sways in a slow seamless loop, embers in the bowl pulsing brighter and dimmer, a few sparks rising; the stone bowl and pedestal stay perfectly still; static camera, flat light grey background.
```

## Negative prompt (for models that take one)

```text
text, letters, numbers, labels, watermark, signature, logo, UI, frame, border, photo, 3D render, realistic, smooth shading, soft airbrushed gradients, blurry, anti-aliasing, painterly, isometric diamond grid, perspective camera, multiple characters in one view, inconsistent scale, cropped objects, busy background, textured background, vignette
```
