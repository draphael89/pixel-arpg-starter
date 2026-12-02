import { registerArt } from '../../registry.js';
import { Figure, walkCycle, joint, FACINGS } from '../creature.js';
import { rampAt } from '../../../engine/palette.js';

// A skeleton warrior with a notched sword; elites wear a spiked iron helm and a ragged red
// cloak, carry a round shield (until a heavy blow breaks it: shield false) and burn violet
// in the sockets. Painted with the creature kit (src/art/pieces/creature.js): one pose
// description in the figure's own frame gives all 8 facings.
//
// The actor contract every enemy follows (src/game/enemies.js reads `poses`):
//   params { facing 0..7, frame, moving, pose, elite, shield (elites only; false = broken) }
//   pose 'walk' (the default) uses frame 0..3 and moving, like hero.figure, so
//   tools/check.mjs can test the walk; every other pose uses frame 0..poses[pose]-1.
//   anchor = the feet; two spare rows under them for the ground shadow.
//
// Values: the bone sits a step below peak. One key light from the upper left and a little in
// front shades the whole figure as one mass (lit upper left, cool stone shadow lower right);
// bone 2 is kept for a few top-lit highlights (the crown, the shoulder knobs). Gaps inside
// the body are dark warm brown, and a part behind a nearer one gets a dark stone edge, so
// only the outer silhouette is outlined in black.

export const SKELETON_POSES = { walk: 4, windup: 2, attack: 2, recover: 1, hurt: 1, die: 3, pile: 1 };
const W = 34, H = 38, OX = 17, OY = 33;

// the key light, in world (east, south, up)
const L = (() => { const v = [-0.55, 0.45, 0.7], l = Math.hypot(...v); return v.map((c) => c / l); })();
// the bone ladder, dark to light: cool stone shadow under warm bone
const LADDER = [['stone', 4], ['stone', 5], ['bone', 0], ['bone', 1], ['bone', 2]];
const GAP = { ramp: 'earth', i: 0 };        // holes and gaps inside the body
const GAP_LIT = { ramp: 'earth', i: 1 };

/** how much a surface faces the key light, plus a figure-wide term: upper left lit, lower right shaded */
function light(s, cx = OX) {
  const d = s.n[0] * L[0] + s.n[1] * L[1] + s.n[2] * L[2];
  return 0.55 * d - 0.22 * ((s.x + 0.5 - cx) / 7) + 0.22 * ((s.z - 13) / 12);
}
/**
 * Bone shaded by the key light. o.bias shifts the whole part (a far limb is darker), o.hi
 * allows the peak bone 2 (a few top-lit spots only), o.max caps the step.
 */
const boneAt = (o = {}) => (s) => {
  const v = light(s, o.cx) + (o.bias ?? 0);
  let k = v > 0.62 ? 4 : v > 0.34 ? 3 : v > 0.06 ? 2 : v > -0.22 ? 1 : 0;
  if (k === 4 && !(o.hi && s.n[2] > 0.55)) k = 3;
  if (o.max !== undefined) k = Math.min(k, o.max);
  const [ramp, i] = LADDER[k];
  return { ramp, i };
};

// separation: a part behind a nearer one darkens to dark stone or brown, never void
const SEP_DOWN = { bone: (i) => ['stone', [3, 4, 5][i]], stone: (i) => ['stone', Math.max(0, i - 2)], earth: (i) => ['earth', Math.max(0, i - 1)], blood: (i) => ['blood', Math.max(0, i - 1)] };
function separate(fig) {
  const { w, h } = fig, mark = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (fig.part[i] < 0 || fig.em[i]) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = yy * w + xx;
      if (fig.part[j] >= 0 && fig.part[j] !== fig.part[i] && fig.depth[j] > fig.depth[i] + 1.2) { mark.push(i); break; }
    }
  }
  for (const i of mark) {
    const down = SEP_DOWN[fig.ramp[i]];
    if (!down) continue;
    const [r, k] = down(fig.idx[i]);
    fig.ramp[i] = r; fig.idx[i] = k;
  }
}

/**
 * The outline also fills 1 px gaps between an arm and the ribs or between the legs; those
 * enclosed outline pixels become dark warm brown, so black stays on the outer silhouette.
 */
function closeGaps(b, fig) {
  const { w, h } = b, c = rampAt('earth', 0), VOID = rampAt('void', 0);
  const isVoid = (i) => ((b.color[i * 4] << 16) | (b.color[i * 4 + 1] << 8) | b.color[i * 4 + 2]) === VOID;
  const fill = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (fig.part[i] >= 0 || !b.covered(x, y)) continue;
    // every neighbour is the figure itself or more outline: no open floor or shadow next to it
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => { const j = (y + dy) * w + x + dx; return b.covered(x + dx, y + dy) && (fig.part[j] >= 0 || isVoid(j)); })) fill.push(i);
  }
  for (const i of fill) { b.color[i * 4] = (c >> 16) & 255; b.color[i * 4 + 1] = (c >> 8) & 255; b.color[i * 4 + 2] = c & 255; }
  return b;
}

function pose(p) {
  const P = p.pose ?? 'walk', f = p.frame | 0;
  const w = walkCycle(f, P === 'walk' && p.moving, 2.6, 1.8);
  // defaults: standing guard, sword held low and forward
  const q = {
    bob: w.bob, lean: 1.1, drop: 0, twist: 0, headR: 0,
    feet: [[-1.9, w.swing * -1, w.lift(-1)], [1.9, w.swing, w.lift(1)]],
    handR: [3.9, 2.2 - w.swing * 0.9, 10], handL: [-3.9, 0.8 + w.swing * 0.9, 10.5],
    elbowR: [0.6, -0.7, -0.4],
    blade: [0.25, 0.75, -0.6], bladeLen: 9, edge: false, glint: false,
    collapsed: 0,
  };
  if (P === 'windup') {
    // coiled: weight sunk on the back foot, torso and head tipped back, the sword arm cocked
    // up behind the shoulder with the elbow pulled back and out, the blade raised and catching light
    const k = f === 0 ? 0.6 : 1;
    q.lean = -3.4 * k; q.twist = 0.9 * k; q.drop = 1.2 * k; q.headR = -1.3 * k;   // the head ducks away from the blade
    q.feet = [[-2.4, 1.8, 0], [2.4, -2.2, 0]];
    q.handR = [4.6 + 1 * k, -2.2 - 1.4 * k, 15.5 + 3 * k]; q.elbowR = [1, -0.7, 0];
    q.blade = [0.36, -0.25, 0.9]; q.bladeLen = 9.5;   // steep, so it never points along the view ray
    q.clear = 5.8;   // turnToView keeps the cocked hand this many px beside the spine on screen
    q.handL = [-3.4, 3.2, 12.5];
    q.edge = true; q.glint = f === 1;
  } else if (P === 'attack') {
    // frame 0: the lunge, body thrown forward, the arm and blade driven out past the body
    // line; frame 1: follow-through low across to the left
    q.feet = [[-2.3, -3.2, 0], [2.3, 4.2, 0]];
    if (f === 0) {
      q.lean = 3.8; q.drop = 0.8; q.twist = -0.7;
      q.handR = [3.0, 6.4, 13.5]; q.elbowR = [0.8, 0.1, 0.3]; q.blade = [-0.12, 0.95, 0.24]; q.bladeLen = 9; q.edge = true;
      q.handL = [-4.2, -2.4, 11.5];
    } else {
      q.lean = 2.8; q.drop = 0.6; q.twist = -1;
      q.handR = [-2.2, 5, 8]; q.blade = [-0.78, 0.35, -0.5];
      q.handL = [-4.4, -1.8, 10.5];
    }
  } else if (P === 'recover') {
    // the cost: slumped forward, sword tip dragging on the floor
    q.lean = 2.2; q.drop = 1.4; q.handR = [2.8, 2.8, 7]; q.blade = [0.3, 0.5, -0.5]; q.bladeLen = 7; q.handL = [-3.6, 1.6, 8.5];
    q.feet = [[-2.1, -0.8, 0], [2.1, 1.8, 0]];
  } else if (P === 'hurt') {
    q.lean = -2.4; q.drop = 0.5; q.handR = [5.2, -0.6, 13]; q.blade = [0.6, -0.2, 0.75]; q.handL = [-5.2, -0.4, 13.5];
    q.feet = [[-2.2, 0.8, 0], [2.2, -0.4, 0]];
  } else if (P === 'die' || P === 'pile') {
    q.collapsed = P === 'pile' ? 3 : f + 1;   // 1 buckling, 2 falling, 3 a heap
    q.blade = [0.45, 0.45, -0.45]; q.bladeLen = 7.5;
  }
  return q;
}

/**
 * A sword cocked back over the right shoulder points along the view ray at some facings (at
 * northeast the back-right quadrant lies straight toward the viewer, at southwest straight
 * away) and vanishes against the torso and skull. Turn the cocked arm and blade about the
 * vertical axis by the smallest angle (at most 45 degrees) that puts the hand q.clear px
 * beside the spine on screen, so the raised blade always shows beside the head.
 */
function turnToView(fig, q) {
  const turn = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
  const side = (d) => Math.abs(fig.g(...turn(q.handR, d * Math.PI / 180))[0]);
  const tries = [0]; for (let d = 5; d <= 45; d += 5) tries.push(d, -d);
  const d = tries.find((e) => side(e) >= q.clear) ?? tries.reduce((a, b) => (side(b) > side(a) ? b : a));
  const a = d * Math.PI / 180;
  q.handR = turn(q.handR, a); q.blade = turn(q.blade, a); q.elbowR = turn(q.elbowR, a);
}

function bake(p) {
  const fig = new Figure({ w: W, h: H, ox: OX, oy: OY, facing: p.facing });
  const q = pose(p);
  if (q.clear) turnToView(fig, q);
  const eye = p.elite ? { ramp: 'hex', i: 5, e: 1 } : { ramp: 'ember', i: 5, e: 1 };
  if (q.collapsed >= 2) return heap(fig, p, q.collapsed === 2);

  const sink = q.collapsed === 1 ? 3 : 0;               // buckling: everything drops
  const up = (z) => z + q.bob - q.drop - sink;
  const lean = (z) => q.lean * (z / 20) + (q.collapsed === 1 ? 1.5 * (z / 20) : 0);
  const at = (r, f, z) => [r, f + lean(z), up(z)];
  // which side of the body is nearer the viewer (south is nearer): the far limbs go darker
  const nearness = (side) => fig.g(side, 0, 0)[1];
  const limbBias = (side) => (nearness(side) < -0.3 ? -0.28 : 0);
  // the torso turns with twist: the right shoulder goes back, the left forward
  const tw = (side) => -side * q.twist * 1.6;

  // elite cloak: a ragged red cloth hanging from the shoulders behind the back
  if (p.elite) {
    fig.ellipsoid(at(0, -2.6, 12.2), [5.4, 0.9, 6.6], (s) => {
      // a torn hem in 2 px teeth, the top tucked under the collarbones
      const tooth = Math.floor((s.lr + 1) * 5.4) % 3;
      if (s.lz < -0.62 + [0, 0.26, 0.12][tooth]) return null;
      const v = light(s);
      return { ramp: 'blood', i: v > 0.32 ? 2 : v > -0.05 ? 1 : 0 };
    });
  }

  // legs: hip -> knee (bent forward) -> foot; thin bones with knobbed joints
  const hipZ = 9.5;
  for (const side of [-1, 1]) {
    const foot = q.feet[side < 0 ? 0 : 1];
    const hip = at(side * 1.8, 0, hipZ);
    const footP = [foot[0], foot[1], foot[2]];
    const knee = joint(hip, footP, 10.2, [side * 0.15, 1, 0.1]);
    const paint = boneAt({ bias: limbBias(side) + 0.05 });
    fig.limb(hip, knee, 0.62, 0.55, paint);
    fig.limb(knee, footP, 0.55, 0.5, paint);
    fig.sphere(knee, 0.8, boneAt({ bias: limbBias(side) + 0.15 }));
    fig.ellipsoid([footP[0], footP[1] + 0.9, footP[2] + 0.5], [0.85, 1.5, 0.55], boneAt({ bias: limbBias(side) - 0.05, max: 2 }));
  }
  // pelvis (a winged bowl with a dark hollow), the spine, then the ribcage
  fig.ellipsoid(at(0, 0, hipZ + 0.7), [3.0, 1.9, 1.25], (s) => (fig.front && s.lf > 0.45 && Math.abs(s.lr) < 0.34 && s.lz < 0.35 ? GAP : boneAt()(s)));
  fig.limb(at(0, -0.6, hipZ + 1.2), at(0, -0.7, 14), 0.6, 0.6, (s) => (Math.floor(s.z * 1.2) % 2 ? { ramp: 'stone', i: 5 } : { ramp: 'bone', i: 0 }));
  fig.ellipsoid(at(0, 0.3, 15.9), [3.9, 2.8, 3.1], (s) => {
    // a cage of two thick rib bands under a solid upper chest, warm dark gaps between them;
    // the sternum down the front and the spine down the back stay solid
    const midline = Math.abs(s.lr) < 0.18 && Math.abs(s.lf) > 0.55;
    if (s.lz < -0.8 && Math.abs(s.lr) < 0.55) return null;   // the open bottom of the cage
    const gap = (s.lz > 0.12 && s.lz < 0.34) || (s.lz > -0.52 && s.lz < -0.3);
    if (gap && !midline && Math.abs(s.lr) < 0.86) return s.lz > 0 ? GAP_LIT : GAP;
    return boneAt({ hi: s.lz > 0.5 })(s);
  });
  // collarbones and shoulder knobs (top-lit: one of the few places bone 2 is allowed)
  const shoulders = [-1, 1].map((side) => at(side * 4.1, tw(side), 17.4));
  fig.limb(shoulders[0], shoulders[1], 0.6, 0.6, boneAt());
  for (const sh of shoulders) fig.sphere(sh, 0.9, boneAt({ hi: true, bias: 0.1 }));

  // arms
  const hands = [q.handL, q.handR].map((h) => [h[0], h[1], up(h[2])]);
  for (const k of [0, 1]) {
    const side = k ? 1 : -1;
    const bend = k ? [q.elbowR[0], q.elbowR[1], q.elbowR[2]] : [-0.6, -0.7, -0.4];
    const elbow = joint(shoulders[k], hands[k], 9, bend);
    const paint = boneAt({ bias: limbBias(side) + 0.05 });
    fig.limb(shoulders[k], elbow, 0.55, 0.5, paint);
    fig.limb(elbow, hands[k], 0.5, 0.48, paint);
    fig.sphere(elbow, 0.7, paint);
    fig.sphere(hands[k], 0.8, paint);
  }

  sword(fig, hands[1], q);

  // elite: a round wooden shield with an iron rim and boss on the left forearm; once a heavy
  // blow has broken it (shield: false) only a splintered stub of rim stays on the strap
  if (p.elite && p.shield === false) {
    const sh = hands[0];
    fig.segment([sh[0] + 0.2, sh[1] + 0.9, sh[2] - 0.6], [sh[0] + 0.2, sh[1] + 0.9, sh[2] + 1.4], { ramp: 'earth', i: 1 });
    fig.segment([sh[0] + 1.3, sh[1] + 1.2, sh[2] + 0.2], [sh[0] + 1.3, sh[1] + 1.2, sh[2] + 2.0], (s) => ({ ramp: s.t > 0.6 ? 'earth' : 'stone', i: s.t > 0.6 ? 2 : 3 }));
  } else if (p.elite) {
    const sh = hands[0];
    fig.ellipsoid([sh[0] + 0.4, sh[1] + 1.6, sh[2] + 2], [3.4, 0.9, 3.8], (s) => {
      const rr = Math.hypot(s.lr, s.lz);
      if (rr < 0.26 && s.lf > 0) return { ramp: 'stone', i: 5 };
      if (rr > 0.76) return { ramp: 'stone', i: light(s) > 0.2 ? 4 : 3 };
      return { ramp: 'earth', i: light(s) > 0.2 ? 3 : 2 };
    });
  }

  // skull and jaw; sockets and the eye glow only on facings that show the face. Top-lit crown
  // in bone 2, the lower half of the skull a step down, the underside in cool stone.
  const skullC = at(q.headR, 0.7, 21.4);
  const skullTone = boneAt({ hi: true, bias: 0.12 });
  fig.ellipsoid(skullC, [3.2, 3.5, 3.0], (s) => {
    if (fig.front && s.lf > 0.35) {
      const ex = Math.abs(s.lr);
      // two round sockets with a bone bridge between them, a pinpoint of glow in each
      const sx = (ex - 0.46) / 0.26, sz = (s.lz + 0.06) / 0.34;
      if (sx * sx + sz * sz < 1) return sx * sx + sz * sz < 0.3 ? eye : { ramp: 'void', i: 0 };
      if (s.lz < -0.55 && ex < 0.16) return GAP;   // nose hole
    }
    const t = skullTone(s);
    // the lower half of the skull sits a step under the crown
    if (s.lz < -0.1 && t.ramp === 'bone') return t.i > 0 ? { ramp: 'bone', i: t.i - 1 } : { ramp: 'stone', i: 5 };
    return t;
  });
  // jaw with a row of teeth
  fig.ellipsoid(at(q.headR, 2.0, 18.8), [2.1, 1.9, 0.95], (s) => (fig.front && s.lf > 0.55 && s.lz > -0.2
    ? ((Math.floor(s.x) & 1) ? { ramp: 'bone', i: 1 } : GAP)
    : boneAt({ max: 2 })(s)));

  // elite: a spiked iron helm over the crown
  if (p.elite) {
    const hc = [skullC[0], skullC[1] - 0.1, skullC[2] + 0.9];
    fig.ellipsoid(hc, [3.5, 3.8, 2.5], (s) => {
      if (s.lz < 0.02) return null;
      if (s.lz < 0.3) return { ramp: 'stone', i: light(s) > 0.25 ? 3 : 2 };   // the brow band
      const v = light(s);
      return { ramp: 'stone', i: v > 0.5 ? 5 : v > 0.15 ? 4 : 3 };
    });
    for (const r of [-2, 0, 2]) {
      const base = [hc[0] + r, hc[1], hc[2] + (r ? 1.6 : 2.2)];
      fig.segment(base, [base[0] + r * 0.35, base[1], base[2] + (r ? 2.4 : 3.2)], (s) => ({ ramp: 'stone', i: s.t > 0.6 ? 5 : 3 }));
    }
  }

  separate(fig);
  return closeGaps(fig.finish({ shadow: { rx: 6.5, ry: 2.2 }, sep: false }), fig);
}

/** a notched, rust-flecked blade with a dark crossguard and grip; edge = a third, bright row; glint = a lit point at the tip */
function sword(fig, hand, q) {
  const [hx, hy, hz] = hand;
  const d = q.blade, dl = Math.hypot(d[0], d[1], d[2]);
  const dir = [d[0] / dl, d[1] / dl, d[2] / dl];
  const pt = (t, o = [0, 0, 0]) => [hx + dir[0] * t + o[0], hy + dir[1] * t + o[1], hz + dir[2] * t + o[2]];
  const len = q.bladeLen, tip = pt(len);
  // thickness offsets of 1 px on screen: sideways for an upright blade, up/down for a flat one
  const A = fig.screen(...pt(1.5)), B = fig.screen(...tip);
  const upright = Math.abs(B.x - A.x) < Math.abs(B.y - A.y);
  const east = [fig.R[0], fig.F[0], 0];               // local offset that moves 1 px east on screen
  const lit = upright ? east.map((c) => -c) : [0, 0, 1];   // toward the key light: west or up
  const back = lit.map((c) => -c);

  fig.segment(pt(-1.4), pt(0), { ramp: 'earth', i: 1 });
  const g1 = [dir[0] * 1.2 - dir[1] * 1.6, dir[1] * 1.2 + dir[0] * 1.6, dir[2] * 1.2];
  const g2 = [dir[0] * 1.2 + dir[1] * 1.6, dir[1] * 1.2 - dir[0] * 1.6, dir[2] * 1.2];
  fig.segment([hx + g1[0], hy + g1[1], hz + g1[2]], [hx + g2[0], hy + g2[1], hz + g2[2]], { ramp: 'earth', i: 2 });
  // the back of the blade (dark, a rust fleck), the body (notched), and the lit edge
  fig.segment(pt(1.5, back), pt(len * 0.86, back), (s) => (s.t > 0.3 && s.t < 0.45 ? { ramp: 'earth', i: 2 } : { ramp: 'stone', i: 3 }));
  fig.segment(pt(1.5), tip, (s) => ({ ramp: 'stone', i: s.t > 0.55 && s.t < 0.68 ? 3 : 5 }));
  if (q.edge) fig.segment(pt(1.8, lit), pt(len - 0.6, lit), (s) => ({ ramp: 'stone', i: s.t > 0.5 && s.t < 0.62 ? 4 : 6 }));
  if (q.glint) fig.segment(pt(len - 0.2), pt(len + 0.4), { ramp: 'bone', i: 2, e: 0.9 });
}

/** the collapse: a heap of bones with the skull on top (falling = mid-collapse, the heap still tall) */
function heap(fig, p, falling) {
  const t = falling ? 1 : 0;
  const eye = p.elite ? { ramp: 'hex', i: 3, e: 0.6 } : { ramp: 'ember', i: 2, e: 0.4 };
  // the heap sits low, so lift the light's height term; scattered bones stay a step under the
  // ribcage, which stays a step under the skull on top
  const low = boneAt({ bias: 0.12, max: 2 });
  // the sword and the elite's gear go down first, under everything
  fig.segment([2, -4, 0.4], [-6.2, 3.6, 0.4], (s) => ({ ramp: 'stone', i: s.t < 0.15 ? 1 : s.t > 0.55 && s.t < 0.65 ? 3 : 5 }));
  if (p.elite) {
    // the torn cloak spread under the bones, the helm rolled off to one side
    fig.ellipsoid([0.5, -0.5, 0.3], [6.2, 3.6, 0.5], (s) => (Math.floor((Math.atan2(s.lf, s.lr) + 4) * 2.2) % 3 === 0 && Math.hypot(s.lr, s.lf) > 0.8 ? null : { ramp: 'blood', i: light(s) > 0 ? 1 : 0 }));
    fig.ellipsoid([5.4, 2.2, 1.2], [1.9, 1.9, 1.3], (s) => ({ ramp: 'stone', i: light(s) > 0.2 ? 4 : 3 }));
    fig.segment([5.4, 2.2, 2.4], [5.6, 2.2, 4.2], { ramp: 'stone', i: 5 });
  }
  // scattered long bones on the floor
  const bones = [[-5.4, 1.6, 3.6, -1], [-1, 3.2, 5.2, 2.8], [2.2, -2.4, 6.6, 0.2], [-4.6, -1.6, -1.6, -3.4], [2.6, 1.4, 5.6, 3.4]];
  for (const [r0, f0, r1, f1] of bones) {
    // a long bone: a shaft with a knob at each end, the knobs catching a little more light
    fig.limb([r0, f0, 0.6], [r1, f1, 0.6], 0.6, 0.6, low);
    fig.sphere([r0, f0, 0.8], 0.95, boneAt({ bias: 0.2, max: 3 }));
    fig.sphere([r1, f1, 0.8], 0.95, boneAt({ bias: 0.2, max: 3 }));
  }
  fig.ellipsoid([-1.2, -0.6, 1], [2.4, 1.5, 1.1], low);   // pelvis
  // the fallen ribcage, on its side: two thick bands with dark gaps
  fig.ellipsoid([1.8, -0.6, 1.7 + t * 2.5], [3.4, 2.6, 1.8 + t], (s) => {
    const band = Math.floor((s.lf + 1) * 2.5);
    if (s.lz > 0.1 && band % 2 && Math.abs(s.lr) < 0.8) return GAP;
    return boneAt({ bias: 0.18, max: 3 })(s);
  });
  // the skull resting on top, the brightest thing in the pile
  fig.ellipsoid([-1.0, 1.2, 4.4 + t * 4], [2.6, 2.7, 2.4], (s) => {
    if (fig.front && s.lf > 0.5 && s.lz > -0.3 && s.lz < 0.35 && Math.abs(s.lr) > 0.18 && Math.abs(s.lr) < 0.7) {
      return Math.abs(s.lr) > 0.3 && Math.abs(s.lr) < 0.6 && Math.abs(s.lz - 0.02) < 0.24 ? eye : { ramp: 'void', i: 0 };
    }
    const v = boneAt({ hi: true, bias: 0.3 })(s);
    return s.lz < -0.25 && v.ramp === 'bone' && v.i > 0 ? { ramp: 'bone', i: v.i - 1 } : v;
  });
  separate(fig);
  return closeGaps(fig.finish({ shadow: { rx: 8, ry: 2.6 }, sep: false }), fig);
}

registerArt({
  id: 'enemy.skeleton',
  kind: 'actor',
  size: { w: W, h: H },
  anchor: { x: OX, y: OY },
  params: { facing: 0, frame: 0, moving: false, pose: 'walk', elite: false, shield: true },
  poses: SKELETON_POSES,
  variants: [
    ...Array.from({ length: FACINGS }, (_, f) => ({ facing: f, frame: 1, moving: true })),
    { facing: 1, pose: 'windup', frame: 1 }, { facing: 1, pose: 'attack', frame: 0 }, { facing: 1, pose: 'attack', frame: 1 },
    { facing: 1, pose: 'recover' }, { facing: 1, pose: 'hurt' }, { facing: 1, pose: 'die', frame: 0 }, { facing: 1, pose: 'die', frame: 1 },
    { facing: 1, pose: 'pile' }, { facing: 0, elite: true, frame: 1, moving: true }, { facing: 3, elite: true, pose: 'windup', frame: 1 },
    { facing: 1, elite: true, pose: 'pile' }, { facing: 1, elite: true, shield: false, frame: 1, moving: true },
  ],
  ref: 'refs/locked/enemy_skeleton.png',
  refRect: (p) => [p.facing * 64, 0, 64, 128],
  notes: 'Placeholder until the skeleton turnaround is locked. Match: skull size against the ribcage, how the ribs read (bands, not a blob), sword length, the socket glow, and that the heap reads as the same bones. Bone stays a step under peak; bone 2 only on the crown and shoulder knobs. Elite = spiked helm + ragged red cloak + shield.',
  bake,
});
