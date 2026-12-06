# Seeing and judging

Contents: how to look, the sheets, the order of faults, the still checklist, the motion
checklist, what the lint numbers mean, the pass log, other eyes, comparing against a bar,
when to stop.

## How to look

Render to PNG and open the PNG. Do not judge from the code or from the map text: a map
that looks right as characters is often wrong as pixels, because characters are taller
than they are wide.

Look twice every time. Enlarged (5x to 8x) you find the fault. At 1x you find out whether
it matters, and whether the figure reads at all. Most decisions should be made at 1x,
because that is what the player sees. If a sheet is large, crop the part you are working
on and enlarge that.

## The sheets

`node tools/sheet.mjs figure.js out/figure --clips idle:S,E,N attack:E,S` writes:

- `-static.png`: the five authored views at 7x, and under them the same views coloured by
  normal. Use the normal row to check that each plane is one flat colour.
- `-eight.png`: all eight facings at 1x on the floor, on the darkest ground, on the
  brightest and on grey, then in greyscale, then as silhouettes, then at 3x.
- one strip per clip, each cel side by side, with the holds printed.

`node tools/onion.mjs` writes the motion sheets (see `animation.md`).
`references/img/` shows each of these for the example figure.

## The order of faults

Write the faults down in this order and fix from the top. A lower fault is not worth
fixing while a higher one stands.

1. **Silhouette.** In the black row: which way does it face? What is it holding, and in
   which hand? Is there air between the arms and the body, between the legs? Is any view
   a single blob?
2. **Value.** In the greyscale row: one light mass, one middle, one dark? Does the figure
   separate from all three grounds?
3. **Colour.** Does each material read as itself? Do shades turn cooler? Is any reserved
   colour used where it does not belong?
4. **Detail.** Eyes, clasps, hems, fingers, glints.

## Still checklist

- [ ] It reads at 1x on all three grounds and in greyscale. The sheet tool's "lost into
      each ground" read-out is 10 % or less on every floor the figure stands on.
- [ ] Legs are 2 px or more until the last joint.
- [ ] Anything worn or carried is redrawn in every view and tilts with the body.
- [ ] The contact shadow is the floor's own shade, touching the body, no wider than
      the footprint.
- [ ] As a flat silhouette it shows facing, what it holds and what it is, in all eight
      facings.
- [ ] 9 to 13 colours above 1 % of the body, 16 at most, no two colours nearly alike.
- [ ] Two or three tones on cloth, three or four on skin, up to six on metal, and not the
      same count everywhere.
- [ ] The largest flat cluster is 12 % of the body or more from the front, and far more
      from behind when a garment covers the back.
- [ ] No continuous dark outline. Most edge pixels are the same tone as the inside.
- [ ] No single stray pixels except eyes and glints. No one-pixel bumps on curves or
      limbs.
- [ ] Limbs taper and are not capsules. Nothing is mirror-symmetrical.
- [ ] Far arm and leg are one tone darker. The back views are redrawn.
- [ ] In the normal row, each plane is one flat colour.

## Motion checklist

- [ ] The clip was written in words before it was posed.
- [ ] Clips that do not loop use at least two different holds.
- [ ] Parts peak on different cels. Cloth and hair lag by one to four cels and keep moving
      through holds.
- [ ] An attack has a wind-up, one jump of 3 px or more of the whole body, a hold that
      barely changes, and a recovery through a dip.
- [ ] No strike cel looks like a rotated copy of its neighbour.
- [ ] Feet are planted where they should be (the foot row does not change in an idle).
- [ ] No one-pixel jitter anywhere. Step through the strip looking only at one edge.
- [ ] A hurt opens on a flash cel and snaps. A death moves, lands lower and flatter
      than it stood, and ends on a long hold.
- [ ] An enemy's warning is one clear change of silhouette, held.
- [ ] The paths on the onion sheet are arcs, not zigzags.
- [ ] The clip reads in the 1x row.

## What the lint numbers mean

`lint(buf)` returns numbers to read beside the picture. They are pressure, not a pass
mark. A figure can match every one and be lifeless, and a textured creature can
reasonably break one. Typical values for hand-drawn figures of 30 to 60 px:

| Field | Meaning | Hand-drawn work |
|---|---|---|
| `colours`, `colours1pct` | colours used, and those covering 1 % or more | at most 16, and 9 to 13 |
| `meanCluster` | mean size of a same-colour patch, in pixels | 8 to 15 |
| `biggestPct` | largest patch as a share of the body | 12 % and up |
| `orphanPct` | pixels with no same-colour neighbour | under 2.5 % (a textured enemy up to 6 %) |
| `spurPct` | edge pixels sticking out alone | under 5 % |
| `notchPct` | one-pixel dents in the edge | under 9 % |

High `orphanPct` or a low `meanCluster` means speckle: merge small patches into shapes, do
not blur them. High `spurPct` means ragged limb ends or cloth corners.

The spur figure was measured on people. Feelers and the tips of thin legs raise it on a
creature without anything being wrong. Before acting on a high `spurPct`, look at where the
spurs are: on legs and feelers it is the drawing, on the body's own edge it is a fault.

For reference, the worked example reads 10 to 16 mean cluster, 0.2 to 1.5 % stray pixels
and 0.6 to 4 % spurs across its five views.

## The pass log

Keep a few lines per pass in a file beside the art:

```
pass 4  S view: helmet reads as a ball, no window. Arms merge with the suit at 1x.
        Changed: retyped HEAD_S with a dark window and one glint; moved elbows out 1 px;
        far arm to the far tones.
```

The log shows the loop happened, stops you undoing an earlier fix, and tells the next
person what is still weak. End it with what you know is not right yet.

## Other eyes

The person who painted a figure is its worst judge: you know what every pixel is meant to
be, so you see it. Before calling a figure finished, get a look from someone or something
that did not paint it, if the session allows.

- **Show pictures, not descriptions.** The 1x strip and an enlarged strip, on the real
  floor.
- **Ask for faults, each with a place and a fix,** not a score. "The left hand in cel 3
  floats off the pole; move it 1 px right" can be acted on. "7 out of 10" cannot.
- **Compare blind.** When choosing between versions, show them unlabelled and shuffled,
  and ask which is better and why. Ask again with the order swapped.
- **Include a control.** Judges are noisy: in one panel the identical image was ranked
  second and seventh of eight. Put an unchanged copy in every comparison. If the judge
  splits the two copies with confidence, discount that judge.
- **A judge who knows which one is yours is primed.** Say so when you report its opinion.
- Do not average opinions into a number. Read them, and fix what several of them point
  at.

## Comparing against a bar

If there is art to aim at (a locked reference, the game's existing figures, the example
sheets), put the new figure beside it at the same scale on the same ground and look at
both at 1x. Look for how the bar handles cluster size, the strength of poses and the size
of arcs.

Reference art that belongs to someone else is looked at for craft only. Never trace it,
sample its colours, read its pixels into data or copy a design or a pose pixel for pixel.

## When to stop

Stop when the top three items in the fault order are clean in every view, the checklists
hold, and a fresh look at 1x gives no "programmer art" reaction. If you have used the
passes you were given and it is not there, say what is still weak instead of calling it
done.
