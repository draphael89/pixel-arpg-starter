# Worked cases: how the starter's look settings were decided

Each case gives what was compared, who judged, the result and its confidence, and what the
result does and doesn't support. Read the scope before you copy a number. Each verdict holds
for the starter's frames, its 35-colour palette and its art, and for nothing else until
someone tests it.

## The common method (the starter's look experiments)

- **Frames:** seeds 7 and 3, the default capture script, 480×270 shown at 2×. Every pair
  used the same frames.
- **One setting changed per pair.** Each candidate sat behind a URL option, so everything
  else stayed fixed.
- **Labels randomised per pair,** with the key kept in a separate file.
- **Judges:** fresh Claude workers that saw only the two images, all from one model family.

| # | Pair (one variable) | Winner | Confidence | The judge's main reason |
|---|---|---|---|---|
| 1 | tone: per-channel vs hue roll-off | hue | low | a warm cast makes the brazier read as the light source; per-channel gave a cold blue-grey cast |
| 2 | light gain 1 vs 1.5 (hue tone) | 1.5 | low | clearer surfaces and props; gain 1 had better falloff but denser dither |
| 3 | dead zone 0.12 vs 0.35 | 0.35 | high | 0.12 stamps a dot grid over lit floors |
| 4 | dead zone 0.25 vs 0.35 | 0.35 | high | 0.25 adds scattered speckle that reads as grit |
| 5 | dead zone 0.35 vs 0.45 | 0.45 | medium | 0.35 adds a checkerboard where the light fades; 2× the isolated pixels |
| 6 | falloff even (gain 1.5) vs focused (gain 2.2), dead zone 0.35 | even | medium | focused put dither speckle over much of the floor |
| 7 | falloff even vs focused, dead zone 0.45 | even | low | focused pushes the blue transition into the room, though it is moodier |
| 8 | wall flecks and moss: per-pixel vs clustered | clustered | low | flatter bricks, fewer flecks; barely visible at play size |

Pair 6 isn't one variable: falloff and gain changed together, so read it as a pair verdict.

## Case 1: the 0.45 dither dead zone

**How it was found.**
- The starter began at 0.12.
- Pairs 3 and 4 moved it to 0.35 with high confidence. Pair 5 moved it to 0.45 with medium
  confidence. Each step was one variable on the same two frames.
- The judges' complaints were about dither itself: "a dot grid over lit floors", speckle
  that "reads as grit", "a checkerboard where the light fades".
- `src/engine/palette.js` records one more complaint from these comparisons: dither on the
  player's cloak read as dirt.

**What the numbers did.**
- After all the shipped changes together (hue tone, gain ×1.5, dead zone 0.45, clustered
  texture), seed 7's `frame-stats` moved:
  - isolated pixels from 37.6% to about 4%;
  - checker from 14.3% to 1.1%;
  - warm share from 25.2% to 51.8%;
  - pool warmth from 0.031 to 0.11.
- Those totals mix four changes, so they don't measure the dead zone alone.
- The share of lookup-table cells that dither is 15% at 0.45 (`lutStats().ditherPct`). A
  later review measured 74% before the change.

**What it supports.**
- On this palette and this art, judges preferred much less dither. They preferred it with
  high confidence up to 0.35, and with medium confidence from there to 0.45.
- It does not show that 0.45 is right for another palette, another art style, or a game
  whose look depends on dithered gradients.
  - One test run fixing speckle on a 16-colour palette kept 0.12, because its user asked
    to keep the dithered gradients. That was the right call: the user's stated look
    outranks a verdict made on someone else's frames.
- **Not fixed:** a faint brown ring can show in the dark outside rooms, where the light's
  last tint steps from dark stone to dark earth. It showed in both arms of pair 7.

**An untested alternative: Emberwick's snap.**
- Emberwick ships a dead zone of 0.08. Two other things make that work there:
  - **Pair gating:** OKLab with chroma weighted ×4 decides which pairs of colours may
    dither together. It does not change the nearest-colour match.
  - **Swatch pinning:** a 3×3×3 swatch of lookup-table cells is pinned around each palette
    colour.
- A review proposed that the starter needed 0.45 only because it lacks these. That is
  unproven: the starter's judges disliked dither itself, same-ramp checkers included.
- To test it:
  1. Build the gating and pinning behind a URL option.
  2. A/B the bundle at 0.08 against the starter's 0.45, on the same frames.
  3. If the bundle wins, A/B each part against the bundle, to learn which part mattered.

## Case 2: the 136 px brazier radius

Read this as a warning. The number came from a whole-scene comparison, not from the locked
practice, and the evidence for it is weak.

**What happened.**
1. The starter's brazier uses radius 136, intensity 2.85 and z 34. Its intensity went from
   1.9 to 2.85 after pair 2 above (low confidence). Its radius has no recorded one-variable
   verdict. Frames for a radius ×0.7 pair (and an ambient pair) were captured once, but no
   verdict was written down.
2. **Round 3.** An agent building a test room with these skills raised the radius to 200,
   so the light reached the side walls. A blind judge compared the whole room against a
   room built without the skills.
   - The skill room lost with medium confidence: "lit almost evenly and its brazier barely
     glows", "small inside wide dark margins".
   - A second judge from another model family (Gemini) saw both A/B orders and agreed with
     high confidence.
   - The second judge suggested: shrink the falloff radius by about 35%, add a hotspot two
     warm palette steps brighter near the fire, and drop the corners two or three steps.
   - It also saw the light leak as arcs outside the walls, because lights have no
     occlusion.
3. 136 is about a third smaller than 200, so the skill then advised the starter's 136.
4. **Round 4.** The rerun room used radius 136 and intensity 2.85, and filled its frame with
   the fire at the centre. It still lost, with medium-high confidence: "the brazier barely
   changes the floor colour".
   - Its light pool's near/far brightness ratio was 1.49, against a pass bar of 1.5 set
     before measuring. The room it lost to scored 2.29.

**What it supports.**
- Little about the radius itself. Both rooms differed from their opponents in many ways at
  once: frame fill, margins, floor texture, the player's colour, the pool's strength.
- The judges' words point at the pool's contrast: a bright, warm hotspot falling off into
  dark corners. A radius is one way to get that. Intensity, falloff and ambient are others.
- "About the room's half-width" was an observation about one room, not a rule.

**What to do instead.** Run the one-variable A/B this case skipped:
1. Capture the same seeds with `?lightradius=` at 1 and at 0.7 (it scales level lights, not
   the lantern).
2. A/B them blind.
3. Then do the same with `?lightgain=` and with falloff.
4. Use `frame-stats`' pool ratio and warmth to describe each candidate, and let the judges
   decide.

## Recording a verdict

Write each verdict beside its setting, the way `src/engine/palette.js` and the brazier's
`light` do in the starter. Give the comparison, the frames, the judge, the winner and the
confidence. A setting with no recorded verdict is a guess, and should say so.
