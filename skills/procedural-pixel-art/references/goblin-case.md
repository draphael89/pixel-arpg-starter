# Worked case: the goblin that lost three blind rounds

The test case asked for a small goblin with a spear, in 8 facings with a 4-frame walk, from
one definition. Agents built it with these skills and without them. A blind judge then
compared the two contact sheets, and the version built with the skills lost every round.
The judges' words are the useful part: each one names a fault. The judges saw only contact
sheets, never the albedo, so the layer given for each fault below is inferred from their
words. Treat it as a reading of the evidence, not an observation.

## How the verdicts were found

- **What was compared:** two whole goblins, built with and without the skills. This was
  not a one-variable A/B. Each pair differed in many ways at once, so a verdict tells you
  which goblin read better, not which single change made it better.
- **Who judged:** a fresh Claude worker that saw only the two images. Labels were
  randomised per pair, and both sheets had the same background and pixel scale. In round
  3, a second judge from another model family (Gemini) saw the pair in both A/B orders.
- **What the judges couldn't see:** which side used the skills, or the code.

## Round 2: one material from head to feet

- **Result:** the baseline won with high confidence.
- **The judge's words:** the skill goblin was "a mottled green blob with the head merged
  into the torso". Red dots on the north-facing backs "read as eyes or wounds". Its legs
  were "lost in dark-green noise".
- **Likely layer: albedo.**
  - Head and torso were painted in one material with no value step between them.
  - The red inner ear was drawn on every facing, so on back views it read as eyes.
- **Checked afterwards, not blind:** the round's saved channel sheet has a labelled albedo
  column. In it, head and torso are already one green, the red dots already show on the
  back-facing rows, and much of the mottling is already painted in. The lit and snapped
  columns look much the same.

## Round 3: too narrow, ears too thin, a walk that didn't read

- **Result:** the baseline won with medium-high confidence. The Gemini judge agreed in both
  orders, with high confidence.
- **The judges' words:**
  - "spindly";
  - "1-pixel ears";
  - "legs barely articulate", against the baseline's "walk clearly visible with ground
    shadows";
  - "speckled green noise on legs and torso";
  - from the second judge: "a narrow black-outlined stick figure".
- **Measured:** the skill goblin's silhouette averaged about 14×26 px, against the
  baseline's 19×27 px.
- **Likely layer: albedo, proportions and pose.**
  - The figure was too narrow for its height, and its 1 px ears and black interior lines
    vanished at 1×.
  - The second judge suggested 2–3 px ears, and inner shades one or two steps darker than
    each part instead of black lines.
  - The walk complaint came from stills too. The judge's defect list says "little leg
    separation in the walk", and the second judge saw the passing frames "tangle into a
    single peg". Feet that don't separate in a still are a pose fault, not a timing fault.
- **Possible layer: snapped frame.** The speckle on legs and torso. No one checked whether it
  was painted or added by the light.
- **Not judged: timing.** The second judge said walk timing and foot sliding can't be judged
  from a contact sheet. Nobody played the walk in motion.

## Round 4: wider, but still not a goblin

- **The change:** the skill was updated after round 3, and the rerun goblin was wider:
  about 17.3×29.1 px.
- **Result:** the baseline still won, with medium confidence.
- **The judge's words:**
  - the skill goblin read as "a dull olive bald dome" on a brown barrel body, "a generic
    stub";
  - its "arms vanish into the torso";
  - it had "tiny ears in back views";
  - its "olive skin [is] low-contrast against the brown tunic";
  - against that, the baseline's "saturated green, big-eared head reads as a goblin at play
    size in all 8 facings".
- **Likely layer: albedo, identity.**
  - Width fixed the proportions complaint, but the creature still didn't say "goblin".
  - Its identity colour was dull and too close in value to its clothing.
  - Its signature feature, the ears, disappeared from behind.
- **What improved:** the judge did note that the skill goblin's stride was "slightly more
  visible".

## What to take from it

- **Most named faults point at the albedo.** Values, accents, proportions, thin ears,
  separation of the legs and identity colour are all painting choices. Where the albedo was
  checked afterwards (round 2), the faults were already there. That's why the locked
  practice starts with the albedo: it's the cheapest place to see them.
- **Fixing one fault exposed the next.** Round 2's fault was values, round 3's was
  proportions, and round 4's was identity. Check all of them every pass. A wider goblin with
  a dull colour is still a stub.
- **Each round compared whole goblins.** So no single change is proven to have helped. A
  one-variable blind A/B on your own creature is what settles a change.
- **The numbers belong to this creature.** 19×27 px beat 14×26 px for a squat goblin seen
  at 480×270. Don't use them as a rule for other creatures. They show how far apart two
  readings were, not where the line falls. The starter's hero (`example-figure.js`, 14×25
  px) is a slim cloaked human, and that suits it.
- **What's still untested.** After round 4, the skill gained the identity-colour and
  big-ears advice. No later round has tested whether a goblin built that way wins. Treat
  that advice as the judges' suggestion, and test your own creature with a blind A/B.

## A related one-variable test: the ground shadow

The starter's hero was captured with and without a ground shadow, in the same frames. Labels
were randomised, and a blind judge preferred the shadow; its confidence wasn't recorded. The
goblin judges also mentioned the baseline's ground shadows unprompted, in rounds 2 and 3.
