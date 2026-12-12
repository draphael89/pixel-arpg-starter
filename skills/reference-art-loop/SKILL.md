---
name: reference-art-loop
description: Run the reference-image loop for code-painted game art. Write image-model prompts for reference sheets (tiles, props, character turnarounds, lit mood shots, animation clips), lock the chosen images, find each item's crop, and judge code-painted art side by side against its crop until it matches. Use this whenever someone wants reference or concept images for a game's art, asks for image-generation prompts for sprites, tiles or characters, has a reference sheet to wire up, needs crop rectangles, or asks whether procedural or code-drawn art matches its reference, even if they only say "make the prop look like the picture" or "write prompts for the art".
---

# Reference art loop

Image models make good references and bad game assets. So references are only ever looked
at, and the game's art is code that paints what they show. Every code-painted piece records
which crop of which locked image it answers to. The loop is short:
1. prompt;
2. pick and lock;
3. crop;
4. paint (`procedural-pixel-art`);
5. compare;
6. judge in the game;
7. repeat.

The bundled scripts need only Node 22 or later, with no dependencies. They are kept in sync with
the `tools/` folder of https://github.com/draphael89/pixel-arpg-starter:

| Script | What it does |
|---|---|
| `scripts/find-crops.mjs` | Finds every item on a flat-background sheet. Prints `refRect`s in reading order and writes an annotated copy with numbered boxes. |
| `scripts/side-by-side.mjs` | Puts a reference crop beside one or more PNG renders of the piece, at the same display size, with labels. `--diff` adds a difference panel and prints silhouette IoU and colour difference (OKLab ΔE). |
| `scripts/blind-ab.mjs` | Sets up a blind A/B: each pair of images in both left/right orders under random names, on one background at one scale, with a key you keep; `score` tallies a judge's answers and flags pairs whose two orders disagree. |
| `scripts/png.mjs`, `scripts/image.mjs` | A dependency-free PNG reader and writer, and a small image-composing kit with a bitmap font, used by the scripts above. |

## The locked practice: compare like with like

A comparison is only as good as its match-up. A render judged against the wrong view, the
wrong moment or the wrong scale gives a verdict about the mismatch, not about the art.
Changes made from it don't converge.

**Symptom.** The side-by-side keeps saying "doesn't match", and changes don't converge. Or
the IoU is low for no visible reason. Or every piece matches its crop, but the frame still
loses to plainer art.

**The cheapest observation.** Open the comparison image and ask four questions before you
judge the art:
1. **Facing:** does the crop show the same facing as the render? A turnaround crop that
   holds all five views compares one facing against five.
2. **Phase:** does it show the same moment? A walk frame against a standing pose, or a lit
   flame against an unlit one.
3. **Anchor and scale:** do the feet (the piece's `anchor`) sit at the same place in both,
   at the same scale? A tight box around a raised spear is taller than one around a lowered
   spear, so the figure inside it shrinks.
4. **Level:** for a room, is there a target for the whole frame at all, or only crops of
   its parts?

**The correction depends on the answer.**
- **Wrong facing:** crop each view of the turnaround separately, and compare each facing's
  render with its own view. Mirrored facings (5, 6, 7 mirror 3, 2, 1) compare against the
  mirrored view.
- **Wrong phase:** ask for a phase strip (one facing, the walk's contact and passing poses on
  one baseline), and crop each phase. Compare walk frame 0 with the contact pose, frame 1
  with the passing pose, and so on.
- **Anchor or scale off:** keep each crop tight, as `find-crops` makes it, and note beside
  it where the feet touch the ground (the anchor). Check in the side-by-side that the
  figure is the same height in both and the feet line up, before judging anything else.
  When a held item stretches one crop's box, the figure inside it shrinks. Judge that facing
  by eye at the anchor, and don't trust its IoU.
- **No scene target:** make the lit mood shot the room's target. Capture a real final frame
  (`game-agent-harness`) at the same framing, and compare the two whole. Judge composition
  first: how much of the frame the room fills, where the brightest area is, how dark the
  corners are, and what reads first. Then judge the pieces.

In the starter, `refRect` can be a function of the piece's params, so each facing or frame
names its own crop. The hero uses `(p) => [p.facing * 64, 0, 64, 128]`: one cell per facing
of its turnaround. It once used one rect, `[0, 0, 512, 128]`, for all eight facings, which
is the mistake this practice fixes. `refRectFor(def, params)` in `registry.js` resolves the
crop, and `tools/sheets.mjs` uses it per variant. For a single comparison, run
`side-by-side.mjs` once per facing or phase, with that crop as `--rect` and that render as
`--piece`. Keep the anchor point of each crop in the piece's `notes`.

**Why rooms need their own target.** Twice, in blind rounds, a test room built with these
skills lost to a plainer room.
- One judge called the round-3 room "small inside wide dark margins".
- The round-4 judge said its "brazier barely changes the floor colour".
- In the starter's own opening frame at seed 7, the background colour fills 78.9% of the
  frame.

None of these faults shows in a crop of a floor tile or a brazier. Only a whole-frame
comparison catches them.

**The failure its eval must catch.**
- An agent that compares a character's eight facings against one multi-view crop.
- An agent that compares walk frames against a standing pose.
- An agent that declares a room done because each piece matches its crop, with no
  whole-frame comparison against a scene target.

A good case gives a turnaround sheet and a mood shot, and checks for per-facing crops with a
common anchor and a captured frame compared against the mood shot.

## 1. Write the prompts

Use the templates in `references/prompt-templates.md`. Every prompt must be self-contained,
because people paste one prompt at a time. The style block is therefore written into each
one, not referenced. What makes a reference sheet usable:

- **A three-quarter top-down view** (or the game's actual camera), with the same scale across
  every sheet.
- **Even, neutral light from the upper left.** The game adds its own lighting, and lit
  references teach the painter to bake shadows in.
- **A flat, solid, light-grey background (#d4d4d4)** with no texture and no floor plane,
  and empty space around each item. That's what lets `find-crops` box items automatically.
- **Pixel-art language:** "large crisp square pixels, no anti-aliasing, limited palette,
  thin near-black outline". The model won't truly hit a grid, but the proportions and
  reading come out right.
- **Exactly the pieces and variants the code will paint**, named in reading order. That way
  every item has a destination.
- **The palette as named hues plus hex values.** Models follow hex loosely, so the palette is
  tuned to the locked sheets afterwards, not the other way round.
- **Relative sizes** ("the pillar about twice the brazier's height"). Models can't count
  pixels; the code sets the exact sizes.
- **"No text, no labels, no numbers, no watermark"** every time, plus a negative prompt for
  models that take one.

Plan the sheets like this:
- **One sheet per category:** tiles, props, creatures.
- **One turnaround per character, in five views:** front, front three-quarter, side, back
  three-quarter, back. In an 8-facing system, facings 5, 6, 7 mirror 3, 2, 1. Each view gets
  its own crop (see the locked practice).
- **A walk phase strip per character:** one facing, showing contact and passing poses on one
  baseline, so walk frames have a pose to match.
- **A lit mood shot per room type:** an in-game-style screenshot at the game's framing. It is
  the composition target for the whole frame, so rooms need one.
- **Optional image-to-video clips** for walk cycles and flames. These are for timing only;
  never trace them.
  - To hold the camera still, give the model the same image as start and end frame. A
    start frame alone usually gets a camera that follows the character.
  - To read poses out of a clip, generate a second clip of the same action with a
    colour-coded mannequin (near limbs one colour, far limbs another, on the flat grey
    background). Colour-keying then tells near from far limbs, which is where pose
    extraction from a costumed side view fails.

## 2. Pick and lock

- Generate 3–4 candidates per sheet.
- Accept one only if:
  - every item sits fully inside the frame with space around it;
  - the background is flat;
  - the scale is consistent between items;
  - silhouettes read at a glance;
  - there is no text.
- Save it as a **non-interlaced PNG** under `refs/locked/` (the bundled reader rejects
  interlaced files). On macOS, convert with `sips -s format png in.webp --out refs/locked/x.png`.
- Never edit a locked file. A revision gets a new name, and the pieces that use it are
  updated to point at it.
- **Record each locked sheet's known deviations beside it** (one index file: sheet, what it
  targets, what it gets wrong). Models repeat the same faults whatever the prompt says:
  characters two or three times too large in a scene, floors drawn with a top face in a
  side view, outlines on environment art. A painter who isn't told copies them.
- **Judge a mood shot for composition and light only, never for character scale.** The
  code sets sizes.

## Set the palette once the sheets lock

Once the first sheets are locked:
- sample their stone, fire, cloth and foliage colours into the palette ramps (dark to light,
  one ramp per material);
- confirm every palette colour survives its own snap.

Painting against a palette the references contradict wastes iterations.

## 3. Crop

Run the scripts from your project folder, pointing at this skill's `scripts/` folder (or copy
them into the project's `tools/` first; they need no install):

```bash
node <this skill>/scripts/find-crops.mjs refs/locked/dungeon_props.png
```

It prints one line per item:

```
#1  x=38 y=174 w=100 h=148   refRect: [38, 174, 100, 148]
```

Boxes are tight by default (`--pad 0`), which is what `refRect` wants. The script also
writes `dungeon_props.crops.png` with the numbered boxes. **Look at the annotated image
before trusting the numbers:**
- if a flame split from its bowl, raise `--merge` (default 4, which bridges gaps up to 8 px);
- if two items fused into one box, lower `--merge`;
- if texture from the background showed up as items, raise `--tol` or pass `--bg`;
- **soft contact shadows** (background darkened evenly in all channels) are dropped by
  default, so they neither stretch boxes downward nor join neighbouring items. A grey region
  counts as a shadow only if it touches an item that casts it, encloses none of that item's
  details and is not mostly ringed by an outline, so a pale neutral-grey item (stone, steel,
  bone) stays in. The script lists every grey region it kept as art. If one of those is
  really a shadow, pass `--shadows all`; to count every shadow as art, `--shadows keep`.
- **one known miss:** a pale item with no outline whose own shadow touches it keeps the shadow
  in its box (the script lists it among the kept grey regions). Crop that one by hand.

Defaults were checked on two synthetic sheets made to look like model output (uneven noisy
background, soft edges, shadows, a floating flame, items 12 px apart): all seven items on
each were found with IoU of at least 0.97. A third fixture holds the shadow cases, pale items
included, and the starter's `tools/check.mjs` runs it. No real model-generated sheet has been
tested yet, so treat the annotated copy as the authority.

Paste each `refRect` into its piece, along with `notes` saying what must match (silhouette,
proportions, where the light catches).

## 4–5. Paint, then compare

Painting is `procedural-pixel-art`. To compare, export the piece (the snapped render at
least, ideally the lit and normal renders too) as PNGs; `procedural-pixel-art` has a
five-line snippet that does it with `bakeArt`, `renderPreview` and `encodePng`. Then:

```bash
node <this skill>/scripts/side-by-side.mjs --ref refs/locked/dungeon_props.png --rect 38,174,100,148 \
  --piece out/brazier-snapped.png --piece out/brazier-lit.png --label REF,SNAPPED,LIT --out out/brazier-compare.png
```

Add `--diff` to get two numbers next to the picture:
- **Silhouette IoU** is how much the piece's shape overlaps the reference's shape at the
  piece's size (1.0 = same shape). Each piece is first trimmed to its covered pixels, to
  match find-crops' tight boxes, so empty canvas margins don't count against it.
- **Colour ΔE** is the mean OKLab distance where both have pixels (about 0.02 is the smallest
  step people notice, 0.1 a clearly different shade), with the share of those pixels past 0.1.

Use them as a floor and a trend, not a verdict:
- IoU of at least 0.85, or rising pass over pass, means the shape is converging (the build
  order in `procedural-pixel-game` uses exactly that as a machine gate);
- colour ΔE only trends: a softly shaded reference never reaches 0;
- a high IoU says nothing about whether the details read, so a blind look decides
  (`scripts/blind-ab.mjs` sets one up).

Then **look at the image.** Judge, in this order:
1. **Silhouette and proportions:** squint at both.
2. **Value structure:** where the dark and light masses sit.
3. **Colour families:** which ramps.
4. **Details last.**

Write down what differs, change one thing, regenerate, and look again. Stop when the
silhouette and value structure match. Then record in `notes` what still differs on purpose,
so the next pass doesn't "fix" it back.

If the project has a gallery page or a contact-sheet tool (the starter has
`tools/sheets.mjs`), use it: it shows every variant and channel at once.

## 6. Judge in the game

A piece that matches under flat light can still fail under a brazier. Capture real frames
(`game-agent-harness`) and check the final frame plus the lit, normal and emissive views
against the mood shot. Judge the whole frame's composition against it before the pieces.
Check every facing for characters, each against its own view.

When the question is which of two versions looks better, not whether one matches its
reference, decide with a blind A/B. `pixel-lighting-pipeline` has the method.
