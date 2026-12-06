---
name: authored-pixel-art
description: Paint game characters, creatures, enemies and bosses, and their animation, in code so they look drawn by hand instead of generated. The method is typed pixel maps, whole-number poses set per cel and per facing, two or three flat tones per material from shared ramps, and a look-and-fix loop on contact sheets. Ships a small kit (buffer, rig, sheet, onion and frame tools) and a worked example. Use this whenever a figure or anything that moves is to be drawn in code with no image files (a hero, an enemy, an NPC, a monster, a boss, a walk, idle, attack, hurt or death animation, a sprite sheet "painted in code"), or when code-drawn characters look like programmer art (capsule limbs, mushy shading, dark outlines, sliding or floaty motion, pixels that swim between frames). Load it even when pixelcore or procedural-pixel-art is already loaded, because for figures and their motion this method takes precedence over shape-built and sampled characters. Not for scenes, tiles, lighting engines or image-generated sprites.
---

# Authored pixel art

A figure looks hand-made when every pixel in it was decided by someone. This skill is a way
of working in which code is the pencil and you are the artist. You type the shapes the eye
reads at once as rows of characters. You set every joint in whole pixels, for every cel and
every facing. You choose two or three flat tones per material. Nothing is rotated, scaled,
sampled from a model, shaded by a formula or scattered by a random number.

## When this method leads

Use it for anything read as a character: heroes, enemies, creatures, townsfolk, bosses, the
things they hold, and the arcs their weapons leave. It works from about 16 px to 120 px tall.

If `pixelcore` or `procedural-pixel-art` is loaded too, this skill still paints the figure.
Those skills build characters from shapes, operators and per-pixel light. That is right for
scenes, tiles, props and lighting, and it is exactly what makes a character look generated.
Paint the figure here, then hand it over as finished pixels: the buffer keeps a ramp, a
step, a normal, a height and a glow value for every pixel, so an engine can still light it.
Do not mix the two methods inside one figure.

Why this is worth the extra typing: in the project this method comes from, three painters
built the same hero three ways to the same brief, and blind judges ranked the results. Both
hand-typed methods beat the sampled 3D sculpt in all three rankings. The judges' reason was
that sampling makes pixels boil between frames however good the poses are. A viewer cannot
say why a figure feels generated, but they see it at once.

## Set up

Copy `assets/kit/` into the project's art folder (for example `src/art/`) and keep its
layout. Node 18 or later, no dependencies. The art modules have no DOM in them, so the same
file runs in a page, in a worker and in Node.

| File | What it is |
|---|---|
| `palette.js` | Every colour, as material ramps of 8 steps. Yours to rewrite for the world. |
| `buf.js` | `Buf`, the indexed pixel buffer, plus clean-up passes and `lint`. |
| `rig/` | Tones and maps (`kit.js`), limbs, cloth panels, chains, weapons, weapon arcs. |
| `tools/palette.mjs` | Draws the ramps on the three grounds and reports each ramp. |
| `tools/sheet.mjs` | Contact sheets: five views at 7x, eight at 1x on three grounds, one strip per clip, the lint read-out, and how much of the figure fades into each ground. |
| `tools/onion.mjs` | Each cel over ghosts of its neighbours, with the paths of head, feet and tip. |
| `tools/frames.mjs` | One transparent 1x PNG per cel plus `holds.json`, for a game or a sprite sheet. |
| `example/traveller.js` | A worked figure: tones, maps, poses, a six-cel idle, assembly, the module interface. |

Run the example once, from the folder you copied the kit into, and look at what the tools
give you (the same sheets are already in `references/img/`):

```bash
node tools/palette.mjs out/palette.png
node tools/sheet.mjs example/traveller.js out/traveller --clips idle:S,E,N
node tools/onion.mjs example/traveller.js idle S,E --out out/onion
node tools/frames.mjs example/traveller.js out/frames
```

Read `example/traveller.js` top to bottom once. It shows the format and how many decisions
a small figure holds. It is not a body to reuse. A new figure gets its own maps, its own
proportions and its own tones, typed for its subject: a diver re-coloured from the
traveller looks like the traveller in a helmet, and anyone who has seen the example will
know. `references/kit.md` lists every function.

## The order of work

1. **Write the figure down before you draw it.** Who it is. The three things you would
   know it by at 1x (a brass helmet, a hooked pole, a lantern on its back). Four or five
   materials. Its height in pixels. What each facing shows that the others do not. For each
   clip, the action in words, cel by cel, before any numbers. A figure with no written
   idea comes out generic, and no amount of fixing later gives it one.
2. **Set the palette.** Rename and rewrite the ramps in `palette.js` for this world, set
   `GROUNDS` to the floors the figure will really stand on, print the palette sheet and
   look at it. See `references/palette-and-light.md`.
3. **Paint it standing, in S, E and N.** Start with the head map for each view, because
   the head carries identity and takes about a quarter of the height at this scale. Then
   the torso or shell, the garment, hands and feet. Limbs are tapered spans between joints
   you set by hand. See `references/figures.md`.
4. **Look and fix until the standing figure holds** (the loop below). Do not animate
   before that. Motion multiplies whatever is wrong with the drawing.
5. **Draw SE and NE as their own views.** They show a cheek, a turned shoulder and a
   garment that hangs unevenly. A three-quarter view made by nudging the front view reads
   as the front view.
6. **Add motion one clip at a time.** Key poses first, then the holds, then the parts that
   follow late. See `references/animation.md`.
7. **Run the clean-up passes and read the numbers** beside the picture.
8. **Export** with `tools/frames.mjs`, or use the module directly in the game.

## The loop that makes the quality

Most of the result comes from this loop, not from the first drawing. Render the sheet. Open
the PNG and look at it enlarged and at 1x. Write down what is wrong, in this order:

1. **Silhouette.** Filled in black, can you tell which way it faces, what it holds and
   what it is? Is it one blob? Do the arms have air between them and the body?
2. **Value.** In greyscale, is there one light mass, one middle and one dark? Does it
   separate from the floor, from the darkest ground and from the brightest?
3. **Colour.** Does each material read as that material? Do shadows turn cooler and lights
   warmer, or is the shade just a darker copy?
4. **Detail.** Only now: eyes, clasps, hems, fingers.

Fix the earliest fault on the list and render again. A detail fix on a broken silhouette is
wasted. Expect eight to fourteen passes for a hero and keep a short log of them (what you
saw, what you changed), because the log is how you and anyone after you know the figure was
looked at. `references/seeing-and-judging.md` has the full checklist, what the numbers
mean, and how to get other eyes on the work.

The test for done: if a stranger would say "programmer art", it is not done.

Code-drawn art gives itself away in the same few ways. Check for each of them every pass:

- limbs that are ellipses or capsules
- the same number of tones on every material
- a weapon or pole that is one line of uniform width
- every part peaking on the same cel
- smooth sine motion with no hold
- one-pixel jitter that comes from rounding a float
- a full dark outline, or the opposite: dark parts that vanish on the dark floor
- lighting computed per pixel, which turns two flat tones into nine
- legs one pixel wide, which read as a spider whatever the creature is
- something worn or carried stamped unchanged into every view and never tilted
- a hurt that only shifts the pose, with no flash, so it looks like the idle at 1x
- a black contact shadow that is wider than the body or does not touch it

## What the hand does

These are the habits measured on professional hand-drawn sprites at this size. Each has a
reason, and the reason matters more than the number.

- **Few tones, far apart.** Cloth gets two or three tones, skin three or four, metal up to
  six. The tones of one material sit about a tenth of the lightness range apart. Materials
  do not all get the same count, because that sameness is what a generator produces.
- **Flat clusters carry the figure.** A tone lives in clumps of three or more pixels. Half
  of a back view can be one colour. Detail lives in five to eight spots. No dithering and
  no noise at this size: a single stray pixel reads as dirt unless it is an eye or a glint.
- **No outline.** Edges are mostly the same tone as the inside. Only the side that turns
  away from the light, or an edge against a neighbour of the same value, takes the darker
  tone (`turnEdge`, `rim`). A dark line all the way round flattens the figure into a
  sticker.
- **Shade is a shape you chose.** One light direction, from the upper left, decided once.
  One normal per plane, not per pixel. A far arm or leg is one whole tone darker (`far`).
  Bake at most one row of cast shadow under an overlapping part (`cast`). The engine's
  light does the rest.
- **Hue turns.** Shadows drift cool and violet, lights drift warm. The shade of cream
  cloth is a cool grey from another ramp, not a darker cream. All darks meet in one shared
  ink, which is what makes separate figures sit in one world.
- **Nothing is symmetrical.** One elbow sits wider. One hand hangs lower. A hem steps
  down on one side. A limb is thick at the root and thin at the end, with uneven widths
  left and right. Perfect symmetry is the first thing the eye reads as machine-made.
- **Every facing is redrawn.** From behind, the cape covers the body and there is no
  face. Only the west side may be a mirror of the east side, and only when nothing on the
  figure is handed. If it holds a pole in its right hand, the mirror needs that fixed.
- **Thin things are re-drawn per angle.** A blade or pole uses a small set of clean
  slopes with even step runs (`blade`, `shaft`, `piece`). Rotated pixels wobble, and the
  wobble shows on every swing.
- **Whole pixels.** Poses are integers typed by hand. If a number comes from arithmetic,
  round it on purpose and look at the result. Sub-pixel values that get floored are where
  one-pixel jitter comes from.
- **Reserved colours stay reserved.** One hue means danger and nothing else wears it.

## Motion in brief

`references/animation.md` has timing tables and a recipe per clip. The core of it:

- **Time is uneven.** Hold each cel for a time from a small set (30, 50, 60, 70, 80, 100,
  120, 200, 500 ms). A clip with one frame rate has no rhythm.
- **An attack is four beats:** a slow wind-up, one huge jump, a pose held almost still,
  and a recovery that dips low before it settles. The player reads the wind-up and feels
  the hold.
- **Parts move on their own clocks.** The chest sinks, the head follows a cel later, the
  cloth and hair a cel after that, and they keep moving through the hold. Move them by two
  pixels or more, never a one-pixel wobble.
- **Silhouettes break on strikes and freeze on holds.** No strike cel should look like a
  rotated copy of its neighbour.
- **A hurt opens on a flash** (the figure in its lightest tones for one short cel), then
  snaps. A death ends lower and flatter than the figure stood.
- **Feet stay planted** unless the clip is about moving them.

Write each clip in words first, then set the key poses, then check the paths on the onion
sheet: the head, the feet and the tip should trace clean arcs, not zigzags.

## The module a figure exports

```js
export const id = 'diver';
export const clips = { idle: { loop: true, cels: [{ hold: 120 }, { hold: 200 }] } }; // hold in ms
export function frame(clip, cel, facing) { /* -> Buf[] layers, back to front, one anchor */ }
export function sockets(clip, cel, facing) { /* -> { head: [x, y], feet: [[x, y], ...], tip: [x, y] } */ }
export function shadow(clip, cel, facing) { /* optional -> Buf, the contact shadow */ }
export const kit = K; // optional: the sheet tool then prints the tone gaps
```

Facings are numbered 0 to 7: S, SE, E, NE, N, NW, W, SW. S faces the camera. Author 0 to 4
and mirror 5 to 7. Local coordinates have x to the right and y down, with (0, 0) at the
ground point between the feet, so a sole row is y = -1. Cache frames: baking is fast but
the game asks for the same cel many times.

## Finishing and reporting

Run the clean-up passes at the end of assembly, in this order: `trim` (spurs on limb ends),
`islands` (detached specks), `declutter` (one- and two-pixel clusters join a neighbour,
with the parts in `keep` protected). Protect the spots where the detail lives, such as
eyes, clasps and hems, or clean-up will eat them.

Then read `lint` beside the picture. For a figure of 30 to 60 px, hand-drawn work sits
near these values: 9 to 13 colours above 1 % of the body and at most 16 in all, stray
pixels under 2.5 %, spurs under 5 %, a mean cluster of 8 to 15 pixels. A number far
outside is worth a look. The sheet tool also prints how much of the figure fades into each
ground; above 10 % on a floor it will stand on, a part is vanishing (see
`references/palette-and-light.md`). A figure can match every number and still be lifeless,
so the numbers never replace looking.

When a request says "at least" some facings, that is a floor, not a target. An enemy the
player walks around is seen from every side. Say in the hand-back which facings you drew
and, if you stopped at the minimum, why.

When you hand the work over, lead with the sheets. Say how many look-and-fix passes it
took and what is still weak. If nobody but you has looked at it, say that too: the person
who painted a figure is its worst judge.

## Reference files

- `references/figures.md`: building a figure. Proportions, typing maps, heads, limbs,
  cloth, hands and feet, weapons, each facing, creatures and large bodies. Read it before
  the first map.
- `references/animation.md`: timing, a recipe for idle, walk and run, attack, warning,
  hurt and death, parts that follow late, weapon arcs, the onion sheet. Read it before the
  first clip.
- `references/palette-and-light.md`: ramps, choosing tones, grounds, reserved colours,
  normals and what the engine's light needs. Read it when setting the palette.
- `references/seeing-and-judging.md`: how to look, the full checklist, what each lint
  number means, briefing other judges, blind comparisons. Read it when the first sheet
  renders.
- `references/kit.md`: every function in the kit with its arguments. Open it as needed.
- `references/img/`: the example's sheets, so you know what each tool's output looks like.
