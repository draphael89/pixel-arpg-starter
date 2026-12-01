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
| `scripts/side-by-side.mjs` | Puts a reference crop beside one or more PNG renders of the piece, at the same display size, with labels. `--diff` adds a difference panel and prints silhouette IoU and colour difference. |
| `scripts/png.mjs`, `scripts/image.mjs` | A dependency-free PNG reader and writer, and a small image-composing kit with a bitmap font, used by both scripts above. |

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
  three-quarter, back. In an 8-facing system, facings 5, 6, 7 mirror 3, 2, 1.
- **An optional lit mood shot:** an in-game-style screenshot that sets the target for the
  final lit frame.
- **Optional image-to-video clips** for walk cycles and flames. These are for timing only;
  never trace them.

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
  default, so they neither stretch boxes downward nor join neighbouring items. If a pale,
  neutral-grey item loses its edges, pass `--shadows keep`.

Defaults were checked on a synthetic sheet made to look like model output: uneven noisy
background, soft edges, shadows, a floating flame and two items 12 px apart. All seven
items were found with IoU of at least 0.96. No real model-generated sheet has been tested
yet, so treat the annotated copy as the authority.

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
- **Colour difference** is the mean colour distance where both have pixels.

Use them as a floor and a trend, not a verdict:
- IoU of at least 0.85, or rising pass over pass, means the shape is converging (the build
  order in `procedural-pixel-game` uses exactly that as a machine gate);
- colour difference only trends: a softly shaded reference never reaches 0%;
- a high IoU says nothing about whether the details read, so the blind eye gate decides.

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
against the mood shot. Check every facing for characters.
