# Building a figure

Contents: proportions, the tone table, typing a map, heads, bodies and cloth, limbs, hands
and feet, layering, what each facing must show, things it holds, creatures and other
bodies, glow, contact shadow.

## The camera

Most action games look down at the floor at about 30 to 45 degrees (top-down three-quarter).
Draw for that camera, not for a side-on elevation:

- Show the tops of things. The crown of a head or helmet, the top of the shoulders, the
  top of a shell, a lid or a lantern's cap is a plane of its own, facing up (`u`), and it
  is the largest light mass.
- Heights shorten a little and depths show. A body is a little deeper than it would be in
  profile, and the near side sits lower on screen than the far side.
- The feet or the body's underside sit on one ground line, with the contact shadow under
  them. A figure drawn as a pure side view looks pasted onto the floor.

If the game really is side-on, say so in the written idea and skip this.

## Proportions at game scale

Sizes measured on professional top-down sprites, standing, weapon excluded:

| Figure | Height | Notes |
|---|---|---|
| Hero | 32 to 38 px | 14 to 18 wide, head 9 to 11 px with hair or helmet |
| Common enemy | 35 to 48 px | may be busier than the hero |
| Boss | 55 to 65 px and up | built from several parts |
| Weapon | 20 to 35 px | drawn apart from the body |

A hero is about three and a half heads tall. Real proportions (seven heads) leave a 5 px
head with no room for a face, so small figures have big heads, big hands and big feet.
Choose the size from the smallest thing that must be recognised: it needs two or three
pixels of its own.

## The tone table

Every pixel of a figure goes through a short table of glyphs, made once with `makeKit`:

```js
const K = makeKit({
  tones: {            // glyph: [ramp, step, plane]
    H: ['brass', 6, 'u'], h: ['brass', 4, 'f'], k: ['brass', 2, 'r'],
    C: ['cream', 5, 'f'], c: ['mist', 4, 'r'],
    e: ['deep', 1, 'f'],
  },                              // ramp names are whatever your palette.js defines
  shade: ['Hhk', 'Cc'],          // light to dark: what a pixel becomes on a turned edge, under a cast shadow, behind a seam
  far: { C: 'c', h: 'k' },       // the tone a far-side limb uses instead
  size: [96, 96, 48, 60],        // buffer width, height, and where the ground point sits in it
});
```

- **Plane** is which way the surface faces: `u` up, `f` towards the camera, `r` turned away
  to the lower right, `l` towards the light. It sets one normal for every pixel of that
  tone. That is why the game's light leaves two flat tones as two flat tones.
- Keep the table short. A hero uses four or five ramps and at most 16 colours. Share a
  colour between materials when you can (the shade of a face can be the cuff of a boot).
- Give protected details their own glyph even when the colour repeats (`e` for the eye),
  so they can carry their own part id and clean-up never eats them.
- `tools/sheet.mjs` prints the lightness gap between neighbouring tones in each `shade`
  row when the module exports `kit`. Gaps under about 0.07 melt together at 1x.

Tag regions with part ids (plain numbers you choose) as you paint. Clean-up, edges and
shadows all select by part: `const P = { legFar: 6, legNear: 7, arm: 9, shell: 12, head: 13, eye: 30 }`.

## Typing a map

A map is an array of equal-length strings, one character per pixel, `.` for empty. Type a
map for anything the eye reads at once: heads, helmets, shells, torsos, garments, hands,
feet, claws.

```js
const HEAD_S = [
  '....hhhhhh....',
  '..hhHHHHhhhh..',
  '.hhHHhhhhhkhh.',
  '.hHhheeeehhkh.',
  '.hhheeeGeehkk.',
  '.hhhheeeehhkk.',
  '..hhhhhhhhkk..',
  '...kkhhhkkk...',
];
checkMap(K, 'HEAD_S', HEAD_S);   // throws on ragged rows and unknown glyphs
```

How to type one well:

1. **Silhouette first.** Fill the whole shape with one glyph and look at it as text. If
   the shape is not recognisable in one glyph, tones will not save it.
2. **Then the light.** Put the light tone on the planes that face up and left, as one
   connected shape. Put the shade tone on the planes that face down and right. Leave the
   rest.
3. **Shade is a shape, not a border.** A wedge under a brim, a band down the side that
   turns away, a fold that runs to the hem. Never a line that follows the outline one
   pixel in (pillow shading), and never stripes parallel to the edge (banding).
4. **Curves step in order.** Run lengths along a curve go 4, 3, 2, 1, 1, 2, 3, not
   3, 1, 2, 1. A single-pixel bump on an arc is the commonest flaw in typed maps.
5. **Break the symmetry.** Shift the highlight off centre, drop one corner of a hem, lean
   a tuft back. Then check that left and right halves are not mirror images.
6. **One map per view.** Never derive a view from another by shifting columns.

Call `checkMap` on every map when the module loads. A map nobody checks is a map with a
ragged row waiting to shear the figure.

## Heads

The head is identity. Spend the most time here.

- Hair is layered locks, never a bowl: a tuft that leans, a notch in the crown, a flick at
  the temple, locks split by darker tapers, and one lit cluster that follows the crown on
  the lit side.
- A face at this size is a few pixels: two eyes in the shared dark, sometimes a shade
  pixel under a brow. A three-quarter face is narrower still and shows a cheek.
- A helmet's window is its face. Paint the glass as one dark shape with a single glint,
  and let the rim catch the light on its upper left.
- The back of the head is redrawn. There is no face and the hair or helmet has its own
  shape from behind.

## Bodies and cloth

- Small garments (a tunic, a breastplate, a shell) are typed maps, one per view, two tones
  and one fold that leans with the view.
- Cloth that moves (a cape, a coat tail, a banner) is a `panel`: an outline polygon you
  set per cel, plus fold planes. Folds are whole planes that end at the hem. They are
  never lines that hug the edge.
- Step a hem by hand. Scallops, points or a torn corner are where the character is.
- Where a garment overlaps the body, cast one row of shadow under it with `cast`. That is
  the only shadow you bake.

## Limbs

A limb is a tapered span along joints you place by hand:

```js
limb(K, layer, [shoulder, elbow, wrist], [1.9, 1.8, 1.6], [1.9, 1.7, 1.6], 'C', 'c', P.arm, 0.9);
//                 joints                 half-width left  half-width right  lit  shade part  how soon the shade side starts
```

- Give uneven widths: thick at the root, thin at the end, and not the same on both sides.
  Equal widths make a capsule.
- Offset the middle joint. An arm with a straight elbow is a post.
- A profile leg is two limbs (thigh, shin) and a typed foot. A front or back leg is a
  short limb and a typed boot or foot.
- Run `turnEdge` on the limb's part, so the edge that turns from the light takes the shade
  tone.
- Paint far-side limbs first, with `far` tones. One whole tone darker is how depth is
  shown, not shading.

## Hands and feet

Type them. A hand is a 2 by 2 or 3 by 2 block with one shade pixel. A fist on a grip is
its own map. Feet differ by view: from the front a toe, from behind a heel block, in
profile a wedge pointing forward. The sole row sits on y = -1.

## Layering

Paint each part on its own layer and composite back to front with `over`. A usual order
from the front: far arm, legs, torso, near arms, garment (with its cast shadow), head.
From behind the order changes: the near arm hangs over the cape, the cape covers the
torso. `over` darkens the rear pixel where two parts of one material meet, so they do not
merge. Use `rim` where a hard separation is needed, such as a braid over hair or a hand
over a coat.

## What each facing must show

| View | Must show | Common fault |
|---|---|---|
| S (towards the camera) | the face, both arms with air between arm and body, the widest stance | one bell-shaped blob |
| SE | a cheek, the near shoulder larger, the far foot 1 px higher | the front view shifted sideways |
| E (profile) | a stance with the legs apart, the far arm and leg darker and half hidden, something leading (nose, visor, claw) | two parallel posts |
| NE | the back of the head with a sliver of cheek, the garment's back hanging unevenly | the back view shifted sideways |
| N (away) | no face, the garment covering the body, heels | the front view with the face removed |

For a creature, read the table by its parts: what leads in profile (a claw, a snout, a
lure), what the back view hides. Anything worn or carried changes with the view exactly as
the body does.

Mirror E, SE and NE for the west side only when nothing on the figure is handed. If it
carries something in one hand, wears a bag on one hip or has one big claw, the west views
need that side redrawn, or the object switches hands as the figure turns.

## Things it holds

- Draw blades and poles with `blade`, `shaft` and `piece`. They snap to a small set of
  clean slopes and re-draw the weapon at each angle, so edges step in even runs.
- The hand sits on the grip in every cel of every clip, with a drawn forearm from the
  shoulder to the grip. A weapon that floats a pixel off the fist reads as broken.
- Keep the apparent length constant within a view and shorten it deliberately in views
  where it points towards or away from the camera.
- In each cel the weapon is in front of the body or behind it, never half of each.
- A hook, an axe head or a lantern on the end is a tiny typed map. Type one per angle
  class you use (three or four), and stamp it at the tip the tools return.

## Creatures and other bodies

The method does not change for bodies that are not people. The parts do.

- **Main mass** (shell, carapace, trunk, blob): a typed map per view. It is the largest
  shape and carries the identity, so it gets the care a head gets.
- **Legs:** limbs with hand-set joints, each leg set on its own, at least 2 px wide from
  the body to the last joint and 1 px only at the tip. One-pixel legs read as a spider or
  an insect at 1x, whatever the body is meant to be, and they vanish on a dark floor. Legs
  on the far side are darker and painted first. A walker with many legs moves them in
  groups, never all at once.
- **Claws, jaws, beaks:** typed maps for each state (open, closed, striking).
- **Tails, tentacles, feelers, stalks:** `chain` or `stroke` along control points you set
  per cel, arriving a cel late.
- **Something worn or carried** (a shell that is a lantern, a house on a back, a
  banner): treat it as the body's garment. Type a new map for every view, never the
  front map stamped into the side view, and seat it on the body so the two overlap and
  touch. It tilts with the body: when the body rears, lunges or falls, the worn thing
  takes a tilted map of its own (typed, not rotated) and moves on its own clock, a cel
  behind. A worn thing that stays upright while the body moves under it reads as a
  separate sprite pasted on.
- **Low, wide bodies:** the light comes from above, so the top plane (`u`) is the largest
  light mass and the underside is dark. The contact shadow does much of the work.
- **Decide what a facing is.** For a crab the views differ by where the eyes and the big
  claw are, not by a face.
- **Large bodies** (60 px and up): several typed parts, each with its own offsets per
  cel. There is room for more tones, and the rule still holds: two or three per material.

## Glow

A lamp, an eye or a hot blade is painted in two tones and a glint, with an `em` value so
an engine knows it emits light: `tone(K, b, 'G', P.lamp, 200)`. What the light does to its
surroundings is the engine's job. If no engine will light the figure, you may lift the two
or three planes nearest the lamp by one step, and that is the limit. Do not paint a
gradient halo.

## Contact shadow

Export `shadow(clip, cel, facing)`: one flat tone, a low ellipse or a typed map under the
feet or the body.

- Its tone is the floor's own shade, one or two steps darker than the floor it lies on,
  never the shared ink or near-black. A black shadow on a mid floor reads as a hole the
  figure stands beside.
- It is no wider than the footprint plus a pixel each side, two or three pixels tall for
  a figure of this size, and it touches the feet or the body. A gap between body and
  shadow makes the figure float.
- It changes with the pose: it shrinks and stays on the ground when the figure leaves it,
  stretches under a lunge, and lies under a fallen body.

Keep it on its own layer so the game can draw it under everything.
