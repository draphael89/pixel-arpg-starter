// A worked example: a small caped traveller, 38 px tall, five drawn views (S, SE, E, NE, N) mirrored to eight, one six-cel idle.
// It shows the FORMAT and the DENSITY OF DECISIONS, not a body to reuse: your figure gets its own maps, tones and proportions.
// Read it top to bottom once: tones -> maps -> poses -> assembly -> clip data -> the module interface the tools read.
//
// Local coordinates: x right, y DOWN, (0, 0) = the ground point between the feet. A sole row is y = -1. The body axis is pixel x 0.
import { makeKit, layer, stamp, checkMap, over, cast, turnEdge, declutter, trim, islands, limb } from '../rig/index.js';

// ---- 1. Tones: every pixel of the figure goes through these glyphs. 13 colours in all. ----------------------------------------
// [ramp, step, plane]. plane: 'u' faces up (catches top light), 'f' faces the camera, 'r' turns away to the lower right, 'l' faces the key light.
// One normal per PLANE, not per pixel: that is why the game's light leaves two flat tones as two flat tones.
const K = makeKit({
  tones: {
    H: ['hair', 6, 'u'], h: ['hair', 4, 'f'], k: ['lacquer', 3, 'r'], // lit lock, hair, its shade (a different ramp: the hue turns)
    s: ['skin', 5, 'f'], q: ['leather', 7, 'r'], f: ['skin', 4, 'r'], // skin, face shade (shared with the boot cuff: no new colour), far hand
    i: ['indigo', 5, 'u'], I: ['indigo', 4, 'f'], d: ['indigo', 2, 'r'], // cape: lit shoulder, face, shade. d is also the shared separation dark
    C: ['cream', 6, 'f'], c: ['mist', 6, 'r'], // tunic and its COOL shade (not a darker cream)
    o: ['leather', 7, 'f'], b: ['leather', 5, 'f'], B: ['leather', 3, 'r'], // cuff, boot, boot shade
    g: ['brass', 6, 'f'], M: ['brass', 6, 'f'], // clasp, and the hem band (same colour, own glyph so the band can be protected)
    e: ['indigo', 2, 'f'], // eye: the same colour as d, own glyph so cleanup never eats it
  },
  shade: ['sq', 'Cc', 'Hhk', 'iId', 'obB'], // light -> dark: what a pixel becomes behind a seam, under a cast shadow or on a turned edge
  far: { i: 'I', I: 'd', C: 'c', c: 'c', o: 'b', b: 'B', s: 'f' }, // far limbs are one WHOLE tone darker: depth by swapping tones, not by shading
  size: [96, 96, 48, 60],
});
const P = { legF: 6, legN: 7, armL: 9, armR: 11, mantle: 12, head: 13, torso: 14, eye: 30, gold: 31, hem: 32, skin: 33 };
const KEEP = new Set([P.eye, P.gold, P.hem, P.skin]); // parts cleanup must never touch: the 5-8 spots where the detail lives
const GP = { e: P.eye, g: P.gold, M: P.hem, s: P.skin, q: P.skin };
const SLEEVE = new Set([P.armL, P.armR]);

// ---- 2. Maps: anything the eye reads at once is typed, one character per pixel, one map PER VIEW. --------------------------------
// Heads, 17 wide (neck axis column 8), 14 rows. Layered hair, never a bowl: a tuft leaning back beside a crown notch, a flick at each temple,
// locks split by darker tapers, ONE lit cluster that follows the crown on the lit side. The 3/4 face is a few pixels; the back view is redrawn.
const HEAD = {
  S: [
    '...........h.....',
    '.....hhh..hh.....',
    '....hhhhhhhhhh...',
    '...hhhhHHHhhhhh..',
    '..hhhHHHhhhkhhh..',
    '..hhHHhhhhkkhhhh.',
    '.hhhhhhhhkkhhhhh.',
    '.hhhkhhhkkhhhkhhh',
    'hhhkkhhkkhhhkkhh.',
    'hh.hkkqhhqhhkkhh.',
    '...hksesseshkhhh.',
    '..hhksessesskh.h.',
    '.hh.kksssssskk...',
    '......qqqqqkk....',
  ],
  SE: [
    '.....h...........',
    '.....hh.hhhh.....',
    '....hhhhhhhhhh...',
    '...hhhhhHHHhhhh..',
    '..hhhhHHHhhhkhh..',
    '..hhhHHhhhhkkhhh.',
    '.hhhhhhhhhkkhhhh.',
    '.hhhkhhhhkkhhkhhh',
    'hhhkkhhhkkhhhkkh.',
    'hhhkhhhkkhqhhqkh.',
    '..hhkhkksesses...',
    '..hhkkhksessess..',
    '.hh.kkkksssssq...',
    'hh...kkqqqqq.....',
  ],
  E: [
    '....h............',
    '....hh..hhhh.....',
    '....hhhhhhhhhh...',
    '...hhhhhHHHhhhh..',
    '..hhhhHHHhhhhhh..',
    '..hhhHHhhhhhkhhh.',
    '.hhhhhhhhhhkkhhhh',
    'hhhkhhhhhhkkhhkh.',
    '.hkkhhhhhkkhhkhh.',
    'hhhkhhhkkkhhkqhk.',
    'h.hkhhkhshhses...',
    '..hhkhhkqhhsess..',
    '.hh.kkhkkqsssss..',
    'hh...kkkkqqqq....',
  ],
  NE: [
    '......h..........',
    '......hh.hhh.....',
    '....hhhhhhhhhh...',
    '...hhhHHHhhhhhh..',
    '..hhHHHhhhhhhhhh.',
    '..hHHhhhhhhhhhhh.',
    '.hhHhhhhhhhkhhhhh',
    '.hhhhkhhhhkkhhhh.',
    'hhhhhkhhhkkhhhkhh',
    '..hkhkkhhkhhhkkh.',
    '.hhkhhkhkkhhkkks.',
    'hh.kkhhkkhhkkkss.',
    'h...kkhkkhkkkqss.',
    '.....kkhhkk.qqq..',
  ],
  N: [
    '...........h.....',
    '....hhhh..hh.....',
    '...hhhhhhhhhhh...',
    '..hhhhHHHhhhhhh..',
    '..hhHHHhhhhhhhh..',
    '.hhHHhhhhhhhhhhh.',
    '.hhhhhhhkhhkhhhh.',
    '.hhhkhhhkhkkhhhhh',
    'hhhhkhhhkhkhhhkhh',
    'hhkhkkhhkhkhhkkhh',
    '.hkkhkkhkkkhkkhh.',
    'hhhkhhkhkkhkkhhhh',
    'hh.hkkhhkhhkkh.hh',
    '....kkkhhkkk.....',
  ],
};
// Short capes, 23 wide (axis column 11). The lit shoulder is one cluster on the upper left; the shade is a chosen SHAPE on the right edge;
// the hem band is two unbroken rows. From the front the cape opens on the tunic and the clasp; from behind it is almost one flat colour.
const MANTLE = {
  S: [
    '.......IIICCCIII.......',
    '.....iiiIIdCdIIIII.....',
    '....iiiiIIdCdIIIIII....',
    '...iiiiIIIdgdIIIIIId...',
    '...iiiIIIIdCdIIIIIId...',
    '..iiIIIIIIdCdIIIIIIdd..',
    '..MMMMMMMMdCdMMMMMMMM..',
    '..MMMMMMM.dCd.MMMMMMM..',
  ],
  SE: [
    '.......IIIIIICC........',
    '......iiiIIIIdCd.......',
    '....iiiiIIIIIdCdI......',
    '...iiiiIIIIIIdgdII.....',
    '...iiiIIIIIIIdCdIId....',
    '..iiIIIIIIIIIdCdIIdd...',
    '..MMMMMMMMMMMdCdMMMM...',
    '..MMMMMMMMMM.dCd.MMM...',
  ],
  E: [
    '........IIIIIII........',
    '......iiiIIIIIIC.......',
    '.....iiiiIIIIIIIC......',
    '....iiiiIIIIIIIIdC.....',
    '...iiiiIIIIIIIIIdg.....',
    '...iiiIIIIIIIIIIIdC....',
    '...MMMMMMMMMMMMMMMM....',
    '...MMMMMMMMMMMMM.......',
  ],
  NE: [
    '.......IIIIIIII........',
    '.....iiiIIIIIIII.......',
    '....iiiiIIIIIIIII......',
    '...iiiiIIIIIIIIIII.....',
    '..iiiiIIIIIIIIIIIId....',
    '..iiiIIIIIIIIIIIIIdd...',
    '..MMMMMMMMMMMMMMMMMM...',
    '..MMMMMMMMMMMMMMMMM....',
  ],
  N: [
    '.......IIIIIIIII.......',
    '.....iiiIIIIIIIIII.....',
    '....iiiiIIIIIIIIIII....',
    '...iiiiIIIIIIIIIIIId...',
    '...iiiIIIIIIIIIIIIId...',
    '..iiIIIIIIIIIIIIIIIdd..',
    '..MMMMMMMMMMMMMMMMMMM..',
    '..MMMMMMMMMMMMMMMMMM...',
  ],
};
// Tunics, 11 wide (axis column 5), 7 rows: one fold line that leans with the view, a belt, the trouser top. Two tones, no gradient.
const TORSO = {
  S: ['.CCCCCCCCc.', '.CCCCcCCCc.', '..CCCcCCc..', '..CCCcCCc..', '..CCbbbbc..', '..CCIIIIc..', '.CCCIIIICc.'],
  SE: ['.CCCCCCCCc.', '.CCCCCcCCc.', '..CCCCcCc..', '..CCCCcCc..', '..CCCbbbb..', '..CCCIIIc..', '.CCCCIIIIc.'],
  E: ['..CCCCCCc..', '..CCCCCCc..', '..CCCCCCc..', '..CCCCCcc..', '..CCCCCbb..', '..CCCCCcI..', '.CCCCCCcII.'],
  NE: ['.CCCCCCCCc.', '.CCCCCCCCc.', '..CCCCCCc..', '..CCCCCCc..', '..CCCCcCc..', '..CCCCcCc..', '.CCCCCcCCc.'],
  N: ['.CCCCCCCCc.', '.CCCCCCCCc.', '..CCCCCCc..', '..CCCCCCc..', '..CCCcCCc..', '..CCCcCCc..', '.CCCCcCCCc.'],
};
// Boots carry their own shaft: cuff on top, sole row last. Seen from the front they have a toe; from behind, a heel block and no toe.
const BOOT = {
  front: ['.oooo.', '.bgbB.', '.bbbB.', '.bbB..', '.bbB..', '.bbbB.', '.ooobB', '.BBBBB'],
  back: ['.oooo', '.bbbB', '.bbbB', '.bbB.', '.bbB.', '.bbB.', '.bbbB', '.bbbB', '.BBBB'],
};
const FOOT = ['bbb..', 'bbbbo', 'BBBBB']; // the profile boot points right; its shaft is a limb. Ankle pixel = [1, 0]
const HAND = { open: ['ss', 'ss'], far: ['sf', 'ff'] };
// A map nobody checks is a map nobody stamps: fail at load on ragged rows or unknown glyphs.
for (const [n, set] of Object.entries({ HEAD, MANTLE, TORSO, BOOT, HAND })) for (const [k, m] of Object.entries(set)) checkMap(K, `${n}.${k}`, m);
checkMap(K, 'FOOT', FOOT);

// ---- 3. Poses: whole numbers, set by hand, one object per VIEW. Nothing is rotated or derived from another view. ----------------
// head: neck pixel. mantle / torso: top centre. legs: hip + where the sole lands (front and back views) or knee and ankle (profile).
// arms: [shoulder, elbow, hand]. far = on the far side of the body: darker tones, painted first.
const STAND = {
  S: { head: [0, -26], mantle: [0, -27], torso: [0, -20],
    legs: [{ hip: [-2, -14], x: -3, y: 0, mirror: true }, { hip: [3, -14], x: 4, y: 0 }],
    armR: { p: [[-7, -21], [-8, -17], [-8, -13]] }, armL: { p: [[7, -21], [9, -17], [8, -12]] } }, // never mirror-symmetrical: one elbow sits wider, one hand lower
  SE: { head: [1, -26], mantle: [0, -27], torso: [0, -20],
    legs: [{ far: true, hip: [4, -14], x: 5, y: -1 }, { hip: [-1, -14], x: -2, y: 0 }], // the far foot stands 1 px higher: depth on the ground plane
    armR: { p: [[-6, -21], [-8, -17], [-9, -13]] }, armL: { p: [[6, -21], [8, -18], [9, -14]], far: true } },
  E: { head: [1, -26], mantle: [0, -27], torso: [0, -20],
    legs: [{ far: true, hip: [3, -14], k: [5, -9], a: [5, -5] }, { hip: [1, -14], k: [0, -9], a: [-3, -4] }], // a stance, not two parallel posts
    armR: { p: [[-2, -21], [-4, -16], [-3, -12]] }, armL: { p: [[4, -20], [5, -17], [7, -14]], far: true } },
  NE: { head: [1, -26], mantle: [0, -27], torso: [0, -20],
    legs: [{ far: true, hip: [4, -14], x: 5, y: -1 }, { hip: [-1, -14], x: -2, y: 0, mirror: true }],
    armR: { p: [[6, -21], [8, -17], [9, -13]] }, armL: { p: [[-6, -21], [-8, -18], [-9, -14]] } },
  N: { head: [0, -26], mantle: [0, -27], torso: [0, -20],
    legs: [{ hip: [-2, -14], x: -3, y: 0, mirror: true }, { hip: [3, -14], x: 4, y: 0 }],
    armR: { p: [[7, -21], [9, -17], [9, -13]] }, armL: { p: [[-7, -21], [-8, -17], [-9, -12]] } },
};
const VIEWS = ['S', 'SE', 'E', 'NE', 'N'], BACK = new Set(['N', 'NE']);

// ---- 4. Motion: a few numbers per body part, per cel, with the intent written down first. --------------------------------------
// One breath over six cels, 1 = down. Every part is on its own clock: the chest sinks (2), the head follows a cel later (3), the near hand is last
// and dips deepest (4). The feet never move. If every row peaked on the same cel this would read as a sprite sliding up and down.
const BREATH = { chest: [0, 0, 1, 1, 0, 0], head: [0, 0, 0, 1, 1, 0], elbow: [0, 0, 1, 1, 1, 0], hand: [0, 0, 0, 1, 2, 1], off: [0, 0, 0, 1, 1, 0] };
const breathe = (base) => BREATH.chest.map((c, i) => {
  const arm = (a, hand) => ({ ...a, p: [[a.p[0][0], a.p[0][1] + c], [a.p[1][0], a.p[1][1] + BREATH.elbow[i]], [a.p[2][0], a.p[2][1] + BREATH[hand][i]]] });
  return { ...base, head: [base.head[0], base.head[1] + BREATH.head[i]], mantle: [base.mantle[0], base.mantle[1] + c], torso: [base.torso[0], base.torso[1] + c], armR: arm(base.armR, 'hand'), armL: arm(base.armL, 'off') };
});
const IDLE = Object.fromEntries(VIEWS.map((v) => [v, breathe(STAND[v])]));

// ---- 5. Assembly: each part on its own layer, back to front, then the cleanup passes. -------------------------------------------
const mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function drawLeg(t, l, view) {
  const far = l.far, part = far ? P.legF : P.legN, cloth = far ? 'd' : 'I';
  if (l.k) { // profile: thigh and shin are limbs with UNEVEN widths (thick at the hip, thin at the ankle), then a typed foot
    const m = mid(l.k, l.a, 0.3);
    limb(K, t, [l.hip, l.k, m], [2.5, 2.2, 1.8], [2.5, 1.8, 1.7], cloth, 'd', part, 1);
    limb(K, t, [m, mid(m, l.a, 0.5), [l.a[0], l.a[1] + 1]], [2.2, 1.8, 1.5], [2.1, 1.8, 1.5], far ? 'B' : 'b', null, part);
    limb(K, t, [m, mid(m, l.a, 0.2)], [2.2, 2.1], [2.1, 2], far ? 'b' : 'o', null, part); // cuff
    stamp(K, t, FOOT, Math.round(l.a[0]) - 2, Math.round(l.a[1]) + 1, { far, part });
  } else { // front / back: a short trouser limb, then the boot map with its sole row on l.y - 1
    const m = BOOT[BACK.has(view) ? 'back' : 'front'], top = l.y - m.length;
    if (top > l.hip[1] + 1) limb(K, t, [l.hip, [l.x + 0.5, top + 0.6]], [2.2, 1.8], [2.2, 1.8], cloth, 'd', part, 1.2);
    stamp(K, t, m, Math.round(l.x) - (l.mirror ? m[0].length - 3 : 2), top, { far, part, mirror: l.mirror, parts: GP });
  }
}
function drawArm(t, a, part) {
  const [s, e, h] = a.p, g = mid(e, h, 0.35), far = a.far;
  limb(K, t, [s, e, g], [1.9, 1.8, 1.6], [1.9, 1.7, 1.6], far ? 'c' : 'C', 'c', part, 0.9); // sleeve
  limb(K, t, [g, [h[0] + 0.5, h[1] + 0.5]], [1.9, 1.7], [1.8, 1.6], far ? 'B' : 'b', far ? null : 'B', part, 0.9); // gauntlet
  turnEdge(K, t, new Set([part])); // the edge that turns away from the light takes the shade tone: a selective edge, never an outline
  stamp(K, t, HAND[far ? 'far' : 'open'], Math.round(h[0]), Math.round(h[1]), { part: P.skin });
}
function drawBody(p, view) {
  const b = layer(K), back = BACK.has(view);
  const part = (fn, { seam = true, shadow = 0 } = {}) => { const t = layer(K); fn(t); if (shadow) cast(K, b, t, shadow, SLEEVE); over(K, b, t, { seam }); };
  const arm = (a, id) => part((t) => drawArm(t, a, id));
  if (p.armL.far) arm(p.armL, P.armL); // far arm first: the body covers its root
  p.legs.forEach((l) => part((t) => drawLeg(t, l, view)));
  part((t) => stamp(K, t, TORSO[view], p.torso[0] - 5, p.torso[1], { part: P.torso, parts: GP }), { seam: false });
  if (!p.armL.far) arm(p.armL, P.armL);
  if (!back) arm(p.armR, P.armR);
  part((t) => stamp(K, t, MANTLE[view], p.mantle[0] - 11, p.mantle[1], { part: P.mantle, parts: GP }), { seam: false, shadow: 1 }); // 1 row of cast shadow under the hem: the only baked shadow
  if (back) arm(p.armR, P.armR); // from behind the near arm hangs over the cape's edge
  part((t) => { const m = HEAD[view]; stamp(K, t, m, p.head[0] - 8, p.head[1] - m.length + 1, { part: P.head, parts: GP }); }, { seam: false });
  trim(b, new Set([P.armL, P.armR, P.legF, P.legN])); // spurs on limb ends
  islands(b); // detached specks
  declutter(K, b, { max: 2, keep: KEEP }); // 1-2 px clusters join their neighbour; eyes, clasp, hem and skin are protected
  return b;
}

// ---- 6. The module interface the tools read (tools/sheet.mjs, tools/onion.mjs). -------------------------------------------------
export const id = 'traveller';
export const kit = K; // optional: lets tools/sheet.mjs print the tone gaps
// hold = how long a cel is shown, in ms, from a small set: 30 50 60 70 80 100 120 200 500. Uneven holds are the rhythm; never one fps.
export const clips = { idle: { loop: true, cels: [120, 120, 200, 120, 120, 200].map((hold) => ({ hold })) } };
const DATA = { idle: IDLE };
const cache = new Map();
/** facing 0..7 = S SE E NE N NW W SW. Returns layers back to front, all with the same anchor. The W side is a mirror: allowed because nothing on this figure is handed. */
export function frame(clip, cel, facing) {
  const key = `${clip}:${cel}:${facing}`; if (cache.has(key)) return cache.get(key);
  const mirror = facing > 4, view = VIEWS[mirror ? 8 - facing : facing], body = drawBody(DATA[clip][view][cel], view), out = [mirror ? body.mirror() : body];
  cache.set(key, out); return out;
}
/** points the onion sheet tracks from cel to cel, in local pixels: head, both feet, and the tip of whatever leads the motion (here the near hand) */
export function sockets(clip, cel, facing) {
  const mirror = facing > 4, p = DATA[clip][VIEWS[mirror ? 8 - facing : facing]][cel], fx = (q) => (mirror ? [-q[0], q[1]] : q);
  return { head: fx([p.head[0], p.head[1] - 7]), feet: p.legs.map((l) => fx(l.a ? l.a : [l.x, l.y - 1])), tip: fx(p.armR.p[2]) };
}
