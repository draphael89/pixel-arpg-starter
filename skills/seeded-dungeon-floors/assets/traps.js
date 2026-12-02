// Copied from pixel-arpg-starter/src/art/pieces/dungeon/traps.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { PixelBuf } from './pixelbuf.js';
import { rampAt } from './palette.js';

// Floor traps. A spike trap is an iron plate set flush into the slab with a 3x3 grid of
// holes; the game cycles it down -> warn (about 0.5 s) -> up (about 0.5 s) -> down.
//
//   down: the plate alone, one value step off the floor around it, so it never draws the eye
//   warn: every hole shows a spike tip 1-2 px proud, two of them with a bright glint: the
//         player's warning, which must read at 1x
//   up:   nine steel spikes 5-7 px tall with bright tips; height is painted as distance above
//         the floor, so the lights treat them as upright points
//
// The buffer is one tile (16x16) with the anchor at (8, 15): its bottom row is the bottom of
// the tile, and the plate fills the tile's lower part, the spikes rising into the upper part.

const stone = (i) => rampAt('stone', i);

// plate: x 2..13, y 5..15; hole rows (one px tall, the plate is seen foreshortened), hole columns (2 px)
const PX0 = 2, PX1 = 13, PY0 = 5, PY1 = 15;
const ROWS = [7, 10, 13], COLS = [4, 7, 10];
// per-spike length for 'up' (5-7 px): the back row shorter, so the front row never hides it
const LEN = [[5, 6, 5], [6, 7, 6], [6, 7, 7]];

/** the plate: iron at stone 1, a lit rim on its top and left edges, the far edges in shadow */
function plate(b) {
  for (let y = PY0; y <= PY1; y++) for (let x = PX0; x <= PX1; x++) {
    const top = y === PY0, left = x === PX0, right = x === PX1, bottom = y === PY1;
    const t = top || left ? 2 : right || bottom ? 0 : 1;
    b.put(x, y, { c: stone(t), h: 0.4, n: top ? [0, -0.3] : left ? [-0.3, 0] : [0, 0] });
  }
  // rivets in the four corners, one step up from the plate
  for (const [x, y] of [[PX0 + 1, PY0 + 1], [PX1 - 1, PY0 + 1], [PX0 + 1, PY1 - 1], [PX1 - 1, PY1 - 1]]) b.put(x, y, { c: stone(2), h: 0.6, n: [-0.2, -0.2] });
  // holes: dark slots with a shadowed lip on the row above (the near lip catches the light)
  for (const y of ROWS) for (const x of COLS) for (let k = 0; k < 2; k++) {
    b.put(x + k, y, { c: rampAt('void', 0), h: 0, n: [0, 0] });
  }
}

/** an upright spike from the hole at (x, y): 2 px shaft lit on the left, a 1 px point on top */
function spike(b, x, y, len) {
  for (let i = 0; i < len; i++) {
    const yy = y - i, h = i + 0.5, tip = i === len - 1, sub = i === len - 2;
    if (tip) { b.put(x, yy, { c: stone(6), h, e: 0.15, n: [-0.3, -0.6] }); continue; }
    b.put(x, yy, { c: stone(sub ? 5 : i < 2 ? 3 : 4), h, n: [-0.5, 0] });
    if (!sub) b.put(x + 1, yy, { c: stone(i < 2 ? 1 : 2), h, n: [0.5, 0] });
  }
  // a cast shadow on the plate, down and right of the foot
  if (b.covered(x + 2, y)) b.put(x + 2, y, { c: stone(0), h: 0.3, n: [0, 0] });
}

registerArt({
  id: 'dungeon.spikes',
  kind: 'prop',
  size: { w: 16, h: 16 },
  anchor: { x: 8, y: 15 },
  params: { state: 'down' },
  variants: [{ state: 'down' }, { state: 'warn' }, { state: 'up' }],
  ref: 'refs/locked/dungeon_traps.png',
  refRect: [0, 0, 64, 64],
  notes: 'Placeholder until the traps sheet is locked. A spike trap in three states the game cycles: down (a calm iron plate with a 3x3 grid of holes), warn (tips peeking from every hole, two glinting), up (nine steel spikes 5-7 px tall). Match: plate size against the tile, hole spacing, spike length and thickness, how bright the warning glints are.',
  bake(p) {
    const b = new PixelBuf(16, 16);
    const state = p.state === 'warn' || p.state === 'up' ? p.state : 'down';
    plate(b);
    if (state === 'warn') {
      // a tip in each hole, 1 px proud (2 px on the two that glint), on the hole's left column
      ROWS.forEach((y, r) => COLS.forEach((x, c) => {
        const glint = (r === 0 && c === 2) || (r === 2 && c === 0);
        b.put(x, y, { c: stone(3), h: 0.6, n: [-0.4, 0] });
        b.put(x + 1, y, { c: stone(1), h: 0.6, n: [0.4, 0] });
        b.put(x, y - 1, { c: glint ? stone(6) : stone(4), h: 1.5, e: glint ? 0.45 : 0, n: [-0.3, -0.6] });
        if (glint) b.put(x, y - 2, { c: stone(5), h: 2.2, e: 0.25, n: [-0.3, -0.6] });
      }));
    } else if (state === 'up') {
      // back row first, so nearer spikes overlap farther ones
      ROWS.forEach((y, r) => COLS.forEach((x, c) => spike(b, x, y, LEN[r][c])));
    }
    return b;
  },
});
