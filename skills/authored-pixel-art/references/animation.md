# Animation

Contents: timing, writing a clip in words, clip data, recipes (idle, walk and run, attack,
warning, hurt, death), parts that follow late, weapon arcs, front and back views, the onion
sheet, what the game needs from a clip.

## Timing

Hold each cel for a time from a small set. Measured on professional sprites:

| Hold | Used for |
|---|---|
| 30 ms | fast travel |
| 50 ms | dashes, airborne cels, shakes |
| 60 to 70 ms | strikes |
| 80 ms | runs |
| 100 ms | wind-ups and recoveries |
| 120 ms | idles and walks |
| 200 to 500 ms | held poses, the last cel of a death |

Typical lengths: idle 5 to 8 cels, walk 8 or 9, run 8, sprint 6, a light attack 10 to 13,
a hit reaction 3, a death 10 to 14 with a last hold of 400 ms or more. A clip that does
not loop uses at least two different holds. The eye reads time, not frame count: 100, 100,
70, 70 and a long hold is an attack, and six cels at 100 is a slide show.

Walk, run and sprint differ in posture as well as speed: upright, leaning 4 to 5 px,
leaning 6 to 7 px.

## Write the clip in words first

Before any numbers, write one line per cel: the hold, the name of the beat, and what each
mass does. This is where the motion is designed. The numbers only carry it out.

```
attack, E view, 6 cels
0   80  settle   weight even, pole carried low
1  120  coil     torso turns away from the target, hips drop 2 px, rear shoulder back,
                 weight on the rear foot, cloth and lamp lag towards the target
2   60  strike   body has already travelled 5 px, front foot planted, arm fully out,
                 weapon arc at full size
3  200  hold     overshoot: head, shoulder and rear leg each differ from cel 2 by 3 px or
                 more; the body is still, the cloth keeps arriving; arc hollow
4   80  recover  the weapon continues low past the body (it never reverses); arc in shards
5  120  settle   cloth still arriving, back to the idle stance
```

If two neighbouring lines read the same, one of the cels is not needed.

## Clip data

A pose is a plain object of whole numbers per view: where the head sits, the hip, each
joint. A clip is an array of poses per view.

- For small motion (idle, a flinch), keep one standing pose per view and add small offset
  tables, one row per body part, as the example does:

  ```js
  const BREATH = { chest: [0, 0, 1, 1, 0, 0], head: [0, 0, 0, 1, 1, 0], hand: [0, 0, 0, 1, 2, 1] };
  ```

  Each part has its own row, and the rows do not peak on the same cel.
- For large motion (attack, hurt, death), set a whole pose per cel by hand. Do not
  interpolate between two poses in code: an in-between you did not draw is a rotated copy
  of its neighbours, and it shows.
- Swap maps between cels when a part changes shape (an open claw, a turned head, a fist).
  A different map is often better than a moved one.

## Recipes

### Idle

A breath over five to eight cels. The chest sinks first. The head follows a cel later.
Hands and anything hanging follow a cel after that and dip deepest. The feet never move.
Body parts shift by one pixel. Hanging things (a cape end, a tail, a feeler, a lamp on a
chain) swing by two pixels or more. An idle is on screen more than any other clip, so give
it one thing worth watching: a blink, a flick of a feeler, a lamp that flares.

### Walk and run

Four key poses per step, twice: contact, down, passing, up.

- **Contact:** legs at full stretch, shoulders tilted 1 to 2 px against the hips, the
  opposite hand forward.
- **Down:** the front knee bends, the head drops 2 px.
- **Passing:** the legs cross, the garment closes.
- **Up:** the head is at its highest. In a run both feet are off the ground.

The head bobs 1 to 2 px. In the front and back views the near foot is lower on screen and
larger, and you can see the sole of the rear foot. A garment's hem swings a cel late.
A walker with many legs moves two alternating groups, with the body level.

### Attack

Four beats: a slow wind-up, one huge jump, a pose held almost still, a recovery that dips.

- Wind-up: 2 to 4 cels, the body moves 0 to 2 px, the weapon goes far back.
- Strike: 1 to 3 cels. The body's centre jumps 3 to 7 px in one cel, or its width grows
  by a third. Stretch is posed by hand, never scaled.
- Hold: 1 to 4 cels in which the body barely changes. Cloth and hair are what is alive.
- Recovery: about 3 cels, through a low dip of 2 to 4 px, an overshoot up, then the
  stance.

No strike cel may look like a rotated copy of the one before it. Change the torso, the
feet and the head, not just the arm.

### Warning (the cels before an enemy's attack)

One unmistakable change of silhouette, held long enough to react to: it rears, opens,
swells or lifts something high. Put the reserved danger colour on it in two to six pixels
and only in the last cels of the warning. The reach you draw in the strike must equal the
reach the game uses for the hit, or the player is hit by air.

### Hurt

It snaps on the first cel with no easing in, and that cel is a flash: the whole figure in
its one or two lightest tones (the cream, or the top lit step of each material), already
thrown 2 px or more away from the hit, held 50 to 60 ms. Then the thrown pose in its true
colours, with three or four large masses pushed away from the blow, a clean silhouette
edge and detail only at the fringe. The following cels settle by a tenth as much.

The flash is what makes a hurt read at 1x. A pose change alone is a few pixels, and on a
sheet or in a game without a hit effect it looks like the idle. Mark the cel
(`{ hold: 50, flash: true }`) so a game whose engine already flashes on hit can drop it.

### Death

A death is moved, not posed. A burst away from the blow, a stretched cel in the air or in
the fall, a landing that squashes and bounces by a pixel or two, then a small, readable
remnant held for 400 ms or more. No single cel drops the body more than about 7 px. A
death from a blow may open on the same flash as the hurt. The body must end lower and
flatter than it stood: a figure that dims in place reads as asleep, not dead.
Let the death be in character: the shell rolls off, the lamp goes out last, the banner
falls a cel after the body. Anything worn or carried tips and lands with the body or
comes off and falls on its own; it never stays upright while the body drops.

## Parts that follow late

Cloth, hair, tails, feelers, straps and anything on a chain peak one to four cels after
the body and keep moving through the body's hold. While the body is frozen in a strike,
the cape is what is alive. Move these parts by two pixels or more per cel. A one-pixel
wobble reads as noise. A long trailing part passes a smooth travelling wave, never a
zigzag.

## Weapon arcs

A swing leaves an arc for two or three cels. Measured arcs have these properties:

- two flat opaque colours, no transparency and no fade
- area falls roughly 100 : 45 to 98 : 15 to 25 across the cels
- it decays hollow first (the inner colour goes, the rim stays), then into short shards
- thickest near the blade's current end, 1 px at the oldest end
- the outer edge is a clean curve, the inner edge has two to four ragged teeth

`smear` and `crescent` build these from the weapon's own path. Pass the grip and tip of
the cels the swing covers, so the arc ends exactly at the tip:

```js
smear(K, arcLayer, [{ grip: [2, -18], tip: [-9, -30] }, { grip: [5, -17], tip: [22, -14] }], +1, stage);
arcLayer.tag = 'smear';   // the onion sheet leaves tagged layers out of ghosts
```

`stage` is 0 for the full arc, 1 for hollow, 2 for shards. Put the arc on its own layer.

## Front and back views

Motion towards or away from the camera cannot be shown by travel across the screen. Show
it by size, overlap and height: the leading hand or foot is larger and lower on screen,
the garment's opening shifts 3 to 4 px as the body turns, and the far shoulder
disappears. A weapon swung in the back view passes beside the head, never behind it.

## The onion sheet

```bash
node tools/onion.mjs figure.js attack E,S --out out/onion
```

- Row 1: each cel over ghosts of the cel before (blue) and after (amber), with the paths
  of the tip (yellow), head (cyan) and feet (green, pink). The paths should be clean arcs.
  A zigzag in a path is a pose out of place.
- Row 2: all cels stacked. This is the space the clip sweeps. If it is barely larger than
  the standing figure, the clip is timid.
- Row 3: silhouettes. Strikes should break the standing silhouette and holds should match
  each other.
- Row 4: the clip at 1x, which is what the player sees.

The tool needs `sockets(clip, cel, facing)` from the module to draw paths.

## What the game needs from a clip

- **Holds** are the only source of timing. If the game's data also lists durations, one
  of the two must be generated from the other.
- **Sockets:** the weapon tip for hits and effects, the head for text and marks, the feet
  for dust.
- **Reach:** the pixel distance of the strike, the same number the game uses.
- A clip that can be interrupted needs its first cel to read as the start of the action.
