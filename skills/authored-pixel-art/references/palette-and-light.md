# Palette and light

Contents: ramps, writing a ramp, choosing a figure's tones, the value plan, grounds,
reserved colours, light and normals, what to bake.

## Ramps

Art never stores a colour. It stores a ramp and a step, and `palette.js` turns that into
RGB. A ramp is one material (skin, brass, wet canvas, shell) in 8 steps from darkest to
lightest.

- Steps 2 to 5 are for form, 6 for lit edges, 7 for glints, 1 for creases. Steps 0 to 1
  and 6 to 7 are also the room the game's light needs to push a pixel darker or brighter.
- **Hue turns along the ramp**, 8 to 35 degrees end to end and more on skin and plants.
  Shadows drift towards cool violet, lights towards warm cream.
- **All dark ends meet in one ink** and light ends lean to one cream. This shared ink is
  what makes separately painted figures look like they belong to one world.
- 12 to 20 ramps is plenty for a game's first slice.

## Writing a ramp

A ramp is a few anchors in OKLCH: `[step, lightness 0..1, chroma, hue in degrees]`. The
steps between anchors are interpolated along the hue path you wrote.

```js
const INK = [0.155, 0.045, 305];
brass: [[0, ...INK], [2, 0.36, 0.065, 50], [4, 0.55, 0.1, 75], [6, 0.76, 0.12, 88], [7, 0.9, 0.09, 95]],
```

Then print the sheet and read the report:

```bash
node tools/palette.mjs out/palette.png
```

The report tells you, for each ramp, how far its hue turns and how far apart its steps
are. It also says whether to paint that material on neighbouring steps (pale ramps) or on
every second step (dark ramps, whose steps are finer). The sheet shows each ramp beside
the three grounds. If a material's middle step vanishes into a ground, change one of them
now.

## Choosing a figure's tones

- Four or five ramps per figure and at most 16 colours, of which 9 to 13 each cover more
  than 1 % of the body. A boss may have up to 30.
- Cloth gets two or three tones, skin three or four, metal up to six. Do not give every
  material three: equal counts are a mark of generated art.
- The tones of one material sit about 0.09 to 0.2 apart in lightness. Closer than 0.07
  and they melt into one at 1x. If two tones look the same, pick steps further apart. Do
  not add a tone between them.
- **Shade can come from another ramp.** The shade of a cream tunic is a cool grey, not a
  darker cream. The shade of hair can be a dark red from the lacquer ramp. This is where
  the hue turn becomes visible.
- Reuse colours across materials to keep the count down, and give a reused colour its
  own glyph where it needs protecting.

## The value plan

Decide the big masses before anything else: one light, one middle, one dark. A diver might
be a light helmet, a middle suit and dark boots and gloves. The masses should read at 1x
in greyscale. The sheet tool prints a greyscale strip for this.

Then set the figure against its world. A body must not share the floor's hue and value: a
teal creature on a teal floor disappears however well it is drawn. Enemies need to
separate from the floor, from the darkest ground, from the brightest, and from the hero.

## Grounds

`GROUNDS` in `palette.js` names the usual floor, the darkest place the figure will stand
and the brightest. The sheet tools draw every figure on all three. Set them to the game's
real floors before judging anything. A figure that reads on only one of them is not
finished.

Without an outline, a dark part on the darkest ground (a hood, a lower leg, a boot) or a
pale part on the brightest one disappears at 1x, and the silhouette breaks into pieces.
`tools/sheet.mjs` prints, for each ground and each view, the share of the figure that
fades into it: pixels close in colour to the ground whose neighbours inside the figure are
close too. Figures that read sit at 10 % or less. Above that, on a ground the figure will
really stand on, fix the parts that vanish:

- move the part one or two steps up its ramp, or into a ramp with a different hue, or
- give it a lit edge (one step lighter) along the side that turns towards the light, as
  a shape, not a line all the way round.

Do not answer with a full dark outline. It hides the problem on light floors and keeps it
on dark ones.

## Reserved colours

Keep one hue for one meaning. In the starter palette `danger` is for enemy warnings and
hostile shots, and `glim` is for the player's own light. A reserved colour appears in a
few pixels and only when it means its meaning. If a coat is the danger red, the warning
is lost.

## Light and normals

The light comes from the upper left, and that is decided once for the whole game.

Each tone names a plane, and a plane has one normal:

| Plane | Faces | Typical use |
|---|---|---|
| `u` | up | tops of heads, shoulders, shell tops: the lit tone |
| `f` | the camera | the middle tone of most surfaces |
| `l` | the light | a lit side face |
| `r` | away, to the lower right | the shade tone |

One normal per plane means the engine lights a whole plane at once. A flat tone stays
flat and moves up or down a step together. A normal per pixel, computed from a shape,
breaks two flat tones into nine, and that is the look of generated art.

The buffer also keeps a height (`z`, taken from the pixel's row above the ground unless
you set it) and a glow value (`em`). An engine that lights sprites can use all three. See
`pixel-lighting-pipeline` if the game has one.

## What to bake

- The lit and shade tones of each material, as shapes you chose.
- Far-side limbs one whole tone darker.
- At most one row of cast shadow where a part overlaps another.

Do not bake gradients, a rim of light all round, ambient occlusion in every crease, or
any shading computed from an angle. If the game has no lighting pass, the figure is
finished as painted. Flat, well-chosen tones are the style.
