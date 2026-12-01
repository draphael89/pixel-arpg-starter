# Prompt templates for reference sheets

Fill in the angle-bracket slots and keep the rest word for word: each line is there because
leaving it out made sheets harder to use. Each finished prompt must stand alone, so paste
the style block into every one.

## Contents
- Style block
- Tile sheet
- Prop sheet
- Character turnaround
- Walk phase strip
- Creature sheet (several enemies)
- Lit mood shot
- Image-to-video: walk cycle, looping effect
- Negative prompt
- Worked example (a dungeon biome)

## Style block (put into every element sheet)

```text
Pixel art <tile|prop|character> reference sheet for a <dark|bright|…> <top-down action RPG|side-scrolling platformer>, <three-quarter overhead view|side view>, clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, no gradients, limited palette, each object outlined with a thin near-black outline. <N> separate <items> arranged <in one row|in a grid of C columns and R rows>, evenly spaced with generous empty space around each, all at the same pixel scale, on a solid flat light grey background (#d4d4d4) with no texture, no vignette and no floor plane, only a tiny dark contact shadow under each object. Even, neutral lighting from the upper left; no cast shadows; no glow halos except <light sources>.
```

## Tile sheet

Aspect ratio 4:3. Ask for a grid, and name each cell in reading order:

```text
<style block, tile wording, grid of 4 columns and 3 rows>
Row 1: <four floor variants: what differs in each>.
Row 2: <floor with overlay (moss, water, cracks)>, <damaged floor>, <wall face seen from the front: courses, lip on top, dark base>, <wall top seen from above with a pale rim on the edges that meet floor>.
Row 3: <special tile, e.g. stairwell, spanning a 2 by 2 area>, leave the rest empty.
Palette: <material ramp names with hex, dark to light>. No text, no labels, no numbers, no watermark.
```

## Prop sheet

Aspect ratio 16:9, one row. Say **"the same X"** for variants, so the model keeps the
design and changes only the state:

```text
<style block, prop wording, one row of N objects>
1. <object>: <silhouette, parts, material, state>. About <relative size>.
2. The same <object> <other state>: <what changed>.
3. …
Palette: <ramps with hex>. No text, no labels, no numbers, no watermark.
```

## Character turnaround

Aspect ratio 16:9, or the widest available. Five views in a row:

```text
<style block, character wording>
The same single character shown five times in one row, evenly spaced, identical size, design and proportions in every view, standing in a relaxed neutral pose.
The character: <build and height in heads>, <clothing with colours>, <head/face treatment>, <held item and which hand>, <one memorable silhouette feature>.
Views left to right: (1) facing the viewer, (2) turned three-quarters toward the viewer's right, (3) side profile facing right, (4) turned three-quarters away toward the upper right, showing mostly the back, (5) facing directly away.
Palette: <ramps with hex>. No text, no labels, no numbers, no watermark.
```

The held item's hand matters: the code keeps it on the same hand in every facing.

## Walk phase strip

Aspect ratio 16:9. One facing, four poses of one stride, so each walk frame has its own pose
to match (see the locked practice in `SKILL.md`):

```text
<style block, character wording>
The same single character shown four times in one row, evenly spaced, identical size, all side profile facing right, feet on one shared ground line.
The character: <same description as the turnaround>.
Poses left to right, one walking stride: (1) contact, right foot forward and planted, left foot back; (2) passing, standing on the right foot, left foot lifted as it swings forward; (3) contact, left foot forward and planted, right foot back; (4) passing, standing on the left foot, right foot lifted as it swings forward.
Palette: <ramps with hex>. No text, no labels, no numbers, no watermark.
```

The planted foot stays where it landed while the body passes over it. Code that lifts the
planted foot instead of the swinging one is a common walk bug.

## Creature sheet (several enemies)

Put one creature per row, each in a front view and a three-quarter view. Make a separate
turnaround later for any creature that becomes important.

## Lit mood shot

Aspect ratio 16:9. This is the target for final frames, not for painting pieces:

```text
In-game screenshot of a <dark> <top-down pixel art action RPG>, <three-quarter overhead view>, low resolution pixel art upscaled with crisp square pixels, limited palette with visible ordered dithering in the gradients. <The room: floor, walls, light sources and where their light pools fall, props, the hero with their light, the exit>. Everything outside the light falls off into <cool deep blue-black> shadow. <Mood words>. No user interface, no text, no watermark.
```

## Image-to-video

Feed it a single crop from a locked sheet:

```text
Walk cycle: the <character> walks steadily toward the camera in place, a calm looping walk cycle, <cloth> swinging with each step, <held item> swaying gently; static camera, flat light grey background, no camera movement, no other motion.
```

```text
Looping effect: the <flame|crystal|water> in the <object> <flickers|pulses|ripples> in a slow seamless loop; the <object> itself stays perfectly still; static camera, flat light grey background.
```

## Negative prompt

```text
text, letters, numbers, labels, watermark, signature, logo, UI, frame, border, photo, 3D render, realistic, smooth shading, soft airbrushed gradients, blurry, anti-aliasing, painterly, isometric diamond grid, perspective camera, multiple characters in one view, inconsistent scale, cropped objects, busy background, textured background, vignette
```

## Worked example: a dungeon biome

These are the prompts written for the pixel-arpg-starter: a tile sheet, a prop sheet, a hero
turnaround, a mood shot and two video prompts. See `docs/REFERENCE_PROMPTS.md` in
https://github.com/draphael89/pixel-arpg-starter. The prop prompt:

```text
Pixel art prop reference sheet for a dark top-down action RPG, three-quarter overhead view, clean hand-placed pixel art with large crisp square pixels, no anti-aliasing, no blur, no gradients, limited palette, each object outlined with a thin near-black outline. Seven separate objects standing in one row from left to right, evenly spaced with generous empty space between them, all at the same pixel scale, on a solid flat light grey background (#d4d4d4) with no texture, no vignette and no floor plane, only a tiny dark contact shadow under each object. Even, neutral lighting from the upper left; no cast shadows; no glow halos except the fire itself.
1. A lit stone brazier: a wide shallow carved stone bowl on a short round pedestal and a squat stepped foot, filled with glowing ember coals, a tall teardrop flame in orange and gold with a pale yellow-white core. About as tall as a person's waist.
2. The same brazier unlit: dark ash and cold charcoal in the bowl, no flame.
3. A tall stone pillar about twice the height of the brazier: square stepped plinth, a fluted round shaft with vertical grooves, a carved square capital on top.
4. The same pillar broken: the shaft snapped off at about half height with a jagged sheared top, the capital missing.
5. A clay urn about half the brazier's height: round belly, narrow neck, flared lip, a pale bone-coloured glazed band around the shoulder.
6. The same urn smashed: a ring of broken base and two or three curved shards lying beside it.
7. A small low pile of loose grey rubble stones of mixed sizes.
Palette: slate stone #2c2b3c #3b3b50 #4f5266 #6a7080 #8e95a0 #b9bec4, ember and fire #6b1f12 #a3341a #d9601f #f29b38 #ffd36b #fff1c2, fired clay #3d2b25 #57402f #75573c #95744d, bone glaze #cfc3a5 #ece4cf, near-black outline #0b0a10. No text, no labels, no numbers, no watermark.
```
