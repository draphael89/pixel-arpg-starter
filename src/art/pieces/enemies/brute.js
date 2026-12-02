import { registerArt } from '../../registry.js';
import { Figure, shade, walkCycle, joint, FACINGS, GROUND_Y } from '../creature.js';
import { rampAt } from '../../../engine/palette.js';

// The brute: a hulking grave-ogre with an iron-banded club. Green-grey hide, a small head sunk
// between massive shoulders, an underbite with two tusks, ember pinpoint eyes, a leather
// loincloth and belt, a broken shackle on the left wrist. Elites wear a horned iron helmet,
// blood-red war paint and burn violet in the eyes. Painted with the creature kit
// (src/art/pieces/creature.js): one pose description in the figure's own frame gives all 8
// facings. Actor contract as in skeleton.js; src/game/enemies.js (thinkBrute) maps
// slam -> windup, smash -> attack, paw, charge, stunned -> stun, recover. poseSimple shows
// frame 0 for a state's first 8 ticks and holds frame 1 after that, so frame 0 is the
// transition and frame 1 the held read: windup 1 is the 32-tick telegraph, attack 0 is the
// impact (the quake lands on tick 2), recover 0 still has the club in the floor.
//
// BigFigure below is an in-file variant of the kit's Figure (creature.js is untouched): the
// ogre is modelled in hero-sized units and scaled by K, so its poses stay legible numbers.

export const BRUTE_POSES = { walk: 4, windup: 2, attack: 2, paw: 2, charge: 2, stun: 2, recover: 2, hurt: 1 };
const W = 60, H = 78, OX = 30, OY = 63;

const HIP = 10;          // hip height; the upper body bends about this axis
const CLUB = 12.5;       // club length (local units; x K on screen)
const K = 1.16;          // the whole figure is modelled at hero scale, then scaled up

/** the creature kit at K times scale: positions and radii grow, the projection stays the same */
class BigFigure extends Figure {
  g(r, f, z) { return super.g(r * K, f * K, z * K); }
  ellipsoid(c, rad, paint, part) { return super.ellipsoid(c, rad.map((v) => v * K), paint, part); }
}

/** unit vector */
const unit = (d) => { const l = Math.hypot(d[0], d[1], d[2]) || 1; return [d[0] / l, d[1] / l, d[2] / l]; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

// One key light over the whole figure, from the upper left and a little in front: a pixel's
// light is its surface normal against that light plus where it sits on the figure (high and
// to the left is lit, low and to the right is in shadow). The second term is what keeps the
// shading in two big masses, a lit upper-left and a shadowed lower-right, instead of every
// shoulder, belly and thigh ringing dark around its own centre (pillow shading).
const KEY = unit([-0.62, 0.42, 0.66]);
const light = (s, bias = 0) => {
  const d = s.n[0] * KEY[0] + s.n[1] * KEY[1] + s.n[2] * KEY[2];
  const gz = Math.max(-1, Math.min(1, (s.z - 16) / 15));
  const gx = Math.max(-1, Math.min(1, (OX - s.x) / 13));
  return d * 0.55 + gz * 0.34 + gx * 0.2 + bias;
};
/**
 * Hide by that light, hue-shifted along the way: warm moss 3 in the light (a bone glint where
 * the light hits head-on), moss 2 and 1 through the half-tones, cool moss 0 and blue-grey
 * stone 0 in the deepest shadow under the belly and between the legs.
 */
const hideAt = (v) => {
  if (v > 0.56) return { ramp: 'moss', i: 3 };
  if (v > 0.26) return { ramp: 'moss', i: 2 };
  if (v > -0.12) return { ramp: 'moss', i: 1 };
  if (v > -0.5) return { ramp: 'moss', i: 0 };
  return { ramp: 'stone', i: 0 };
};
/** head, legs, feet */
const hide = (s) => hideAt(light(s));
/** arms sit a touch brighter than the trunk behind them, so they read in front of it in every facing */
const limbHide = (s) => hideAt(light(s, 0.1));
/** deltoids: a small bone-pale glint where the top of the shoulder faces the light square on */
const shoulderHide = (s) => {
  const d = s.n[0] * KEY[0] + s.n[1] * KEY[1] + s.n[2] * KEY[2];
  return d > 0.955 && light(s) > 0.8 && s.x < OX + 2 ? { ramp: 'bone', i: 0 } : limbHide(s);
};
/** the trunk a touch darker: the limbs read in front of it at 1x */
const trunk = (s) => hideAt(light(s, -0.1));
const leather = (s, base = 2) => { const v = light(s); return { ramp: 'earth', i: base + (v > 0.5 ? 1 : v < -0.25 ? -1 : 0) }; };
const iron = (s, base = 4) => { const v = light(s); return { ramp: 'stone', i: base + (v > 0.55 ? 1 : v < -0.2 ? -1 : 0) }; };

/**
 * Pose table. Hands and feet are in the figure's local frame (right, forward, up) before the
 * bob/drop; the upper body bends forward by `bend` radians about the hips, twists by `twist`
 * and rolls sideways by `roll` (px of sideways lean per px above the hips).
 */
function pose(p) {
  const P = p.pose ?? 'walk', f = p.frame | 0;
  const w = walkCycle(f, P === 'walk' && p.moving, 3.2, 2.6);
  const s = Math.sin(w.phase);
  const moving = P === 'walk' && p.moving;
  const q = {
    bob: moving ? w.bob * 1.4 - 0.6 : 0, drop: 0,
    bend: 0.28, twist: moving ? -w.swing * 0.05 : 0, roll: moving ? s * 0.05 : 0, shift: moving ? s * 0.7 : 0,
    feet: [[-4.2, -w.swing, w.lift(-1)], [4.2, w.swing, w.lift(1)]],
    handL: [-9.6, 3.6 + w.swing * 1.1, 10.5 + Math.abs(w.swing) * 0.3],
    handR: [9.4, 4.2 - w.swing * 0.5, 10.5],
    club: [0.12, 0.62, -0.78], twoHand: false,
    head: [0, 0, 0],          // extra head offset (lolling, lowering)
  };
  if (P === 'windup') {
    // haul the club up over the head in both hands; frame 1 at the top, arched back, straining
    if (f === 0) {
      q.bend = -0.05; q.drop = 0.5; q.feet = [[-5, 1.4, 0], [5, -0.8, 0]];
      q.handR = [4.6, 0.4, 30]; q.club = [0.25, -0.45, 0.86]; q.twoHand = true; q.head = [0, 0.3, 0.2]; q.elbow = [1, -0.1, -0.2];
    } else {
      q.bend = -0.3; q.drop = 1; q.feet = [[-5.6, 1.6, 0], [5.6, -1.2, 0]];
      q.handR = [3.4, -4.2, 38.5]; q.club = [0.25, -0.86, 0.45]; q.twoHand = true; q.head = [0, 2.4, 1.7]; q.elbow = [1, 0.2, 0.1];   // chin thrust up and out: the face clears the raised forearms
    }
  } else if (P === 'attack') {
    if (f === 0) {
      // impact (the quake lands on tick 2, inside this frame): the club head hits the floor
      // about 16 px ahead, the body folding over it onto the lunging foot
      q.bend = 0.62; q.drop = 2.6; q.feet = [[-5.2, 3.8, 0], [5.2, -2.4, 0]];
      q.handR = [0.8, 8.4, 9.6]; q.club = [-0.48, 0.76, -0.44]; q.twoHand = true; q.head = [0, 0.6, -1]; q.elbow = [1, -0.3, 0.2];
    } else {
      // follow-through: the club buried in the floor, bent right over it, knees sunk
      q.bend = 0.86; q.drop = 3.8; q.feet = [[-5.6, 4, 0], [5.6, -2.8, 0]];
      q.handR = [0.7, 7.8, 7.2]; q.club = [-0.5, 0.8, -0.34]; q.twoHand = true; q.head = [0, 0.4, -1]; q.elbow = [1, -0.3, 0.3];
    }
  } else if (P === 'paw') {
    // head down, glaring; one foot scraping back like a bull, alternating
    const a = f === 0 ? 1 : -1;      // which foot scrapes: frame 0 right (kicked up behind), frame 1 left
    q.bend = 0.55; q.drop = 1.6; q.head = [0, 1, -1.6]; q.shift = -0.8 * a; q.roll = -0.03 * a;
    q.feet = a > 0 ? [[-4.4, 2.4, 0], [4.6, -6, 3.6]] : [[-4.6, -6, 3.6], [4.4, 2.4, 0]];
    q.handL = [-9.2, 5 + a, 10.5 - a]; q.handR = [9.4, 5 - a, 10.5 + a]; q.club = [0.2, 0.72, -0.66];
  } else if (P === 'charge') {
    // running hunched, shoulder and head down, club trailing behind
    const a = f === 0 ? 1 : -1;
    q.bend = 0.85; q.drop = 1.6; q.bob = f === 0 ? 0.6 : 1.2; q.twist = 0.18 * a; q.head = [0, 1.2, -1.6];
    q.feet = [[-4.2, 5.6 * a, a < 0 ? 3.2 : 0], [4.2, -5.6 * a, a > 0 ? 2.4 : 0]];
    q.handL = [-8, 10 - 3 * a, 15]; q.handR = [10, -3 + 2 * a, 13]; q.club = [0.18, -0.92, -0.35];
  } else if (P === 'stun') {
    // slumped after the wall: knees giving, head lolling side to side, club dragging
    const a = f === 0 ? 1 : -1;
    q.bend = 0.5; q.drop = 3.4; q.roll = 0.1 * a; q.shift = 0.8 * a; q.head = [2.4 * a, 0.2, -2.6]; q.dazed = true;
    q.feet = [[-4.8, 1, 0], [4.8, -0.6, 0]];
    q.handL = [-9.2, 3.2, 8.6]; q.handR = [9.4, 3.6, 8.2]; q.club = [0.4, 0.68, -0.6];
  } else if (P === 'recover') {
    // winded, hauling the club back up off the floor onto the shoulder
    if (f === 0) {
      q.bend = 0.62; q.drop = 2.4; q.head = [0, 0.6, -1.4]; q.feet = [[-5, 2.4, 0], [5, -1.6, 0]];
      q.handR = [1.2, 7.6, 10.8]; q.club = [-0.46, 0.76, -0.46]; q.twoHand = true; q.elbow = [1, -0.3, 0.2];
    } else {
      q.bend = 0.36; q.drop = 1.2; q.head = [0, 0.4, -0.8]; q.feet = [[-4.6, 1.4, 0], [4.6, -1, 0]];
      q.handR = [6.8, 5, 21]; q.club = [0.12, -0.42, 0.9]; q.handL = [-9.4, 3.4, 13];
    }
  } else if (P === 'hurt') {
    // a flinch: rocked back, head snapped back, arms flung out
    q.bend = -0.22; q.drop = 0.8; q.head = [0, -0.8, 0.4]; q.roll = -0.04;
    q.feet = [[-4.6, 1.2, 0], [4.6, -1.4, 0]];
    q.handL = [-11.4, 1, 20]; q.handR = [11, 0.6, 18.5]; q.club = [0.45, -0.3, 0.84];
  }
  return q;
}

function bake(p) {
  const fig = new BigFigure({ w: W, h: H, ox: OX, oy: OY, facing: p.facing });
  const q = pose(p);
  const el = !!p.elite;
  // stunned: the eyes dim to a dull glow
  const eye = el ? { ramp: 'hex', i: q.dazed ? 3 : 4, e: q.dazed ? 0.5 : 1 } : { ramp: 'ember', i: q.dazed ? 3 : 5, e: q.dazed ? 0.5 : 1 };
  const lift = q.bob - q.drop;
  const cb = Math.cos(q.bend), sb = Math.sin(q.bend);

  /** upper-body transform: twist and bend about the hips, roll sideways, then bob/drop */
  const T = (r, f, z) => {
    const dz = z - HIP, k = Math.max(0, Math.min(1, dz / 12)), a = q.twist * k;
    const r1 = r * Math.cos(a) - f * Math.sin(a), f1 = r * Math.sin(a) + f * Math.cos(a);
    const f2 = f1 * cb + dz * sb, z2 = HIP + dz * cb - f1 * sb;
    return [r1 + q.roll * Math.max(0, dz) + q.shift, f2, z2 + lift];
  };
  const W_ = (h) => [h[0], h[1], h[2] + lift];   // a hand target in the world

  // ---- legs: short, thick and bowed outward; big flat feet
  for (const side of [-1, 1]) {
    const foot = q.feet[side < 0 ? 0 : 1];
    const hip = T(side * 3.3, -0.2, HIP + 0.4);
    const ankle = [foot[0], foot[1], foot[2] + 1.2];
    const knee = joint(hip, ankle, 11.6, [side * 1.3, 0.5, 0]);
    fig.limb(hip, knee, 2.7, 2.3, hide);
    fig.limb(knee, ankle, 2.3, 1.9, hide);
    fig.ellipsoid([ankle[0] + side * 0.2, ankle[1] + 1.1, foot[2] + 0.9], [2.0, 2.9, 1.1], (s) => {
      // dark horn toenails along the front
      if (s.lf > 0.7 && s.lz < 0.4) return { ramp: 'moss', i: 0 };
      return hide(s);
    });
  }

  // ---- hips: hide loincloth with a belt and an iron buckle; a flap front and back
  fig.ellipsoid(T(0, 0, HIP + 1.4), [5.0, 3.9, 2.7], (s) => {
    if (s.lz > 0.45) return { ramp: 'earth', i: (fig.front && s.lf > 0.82 && Math.abs(s.lr) < 0.25) ? 4 : 1 };   // belt, buckle
    return leather(s, 2);
  });
  fig.ellipsoid(T(0, 3.4, HIP - 1.8), [2.4, 0.8, 3.0], (s) => leather(s, s.lz < -0.6 ? 1 : 3));
  fig.ellipsoid(T(0, -3.5, HIP - 1.4), [2.6, 0.8, 2.8], (s) => leather(s, 2));

  // ---- torso: a sagging belly, a barrel chest, a hump of trapezius behind the head
  const paint = (s) => {
    if (el && fig.front && s.lf > 0.2 && s.lz > -0.5 && s.lz < 0.55) {
      // two stripes of war paint across the chest
      if (Math.abs(s.lr) < 0.62 && ((s.lz > -0.12 && s.lz < 0.08) || (s.lz > 0.3 && s.lz < 0.48))) return { ramp: 'blood', i: 1 };
    }
    return trunk(s);
  };
  fig.ellipsoid(T(0, 2.8, HIP + 6.2), [5.8, 6.2, 4.8], trunk);
  fig.ellipsoid(T(0, 0.6, HIP + 13), [8.0, 6.0, 4.6], paint);
  fig.ellipsoid(T(0, -3.2, HIP + 14.4), [5.4, 4.4, 3.4], trunk);
  fig.ellipsoid(T(0, 0.2, HIP + 18.4), [4.0, 2.8, 2.6], trunk);   // bull neck behind the head
  // deltoids: their own parts, so the overlap shade rings each one
  const shoulders = [T(-7.6, 0.2, HIP + 15.6), T(7.6, 0.2, HIP + 15.6)];
  for (const sh of shoulders) fig.sphere(sh, 3.5, shoulderHide);

  // ---- the club: a tree limb thickening to a knotted head, two iron bands
  const dir = unit(q.club);
  const gripR = W_(q.handR);
  const butt = add(gripR, dir, -2.2), headEnd = add(gripR, dir, CLUB - 2.2);
  fig.limb(butt, headEnd, 0.95, 1.9, (s) => {
    const t = s.t;
    const v = light(s);
    // iron bands 2 px wide, a bright edge where they catch the key light
    if ((t > 0.47 && t < 0.6) || (t > 0.79 && t < 0.92)) return { ramp: 'stone', i: v > 0.6 ? 6 : v > 0.05 ? 4 : 3 };
    // pale weathered wood (earth 3, lit 4, shadow 2) so the club stays off the dark floors
    return { ramp: 'earth', i: v > 0.6 ? 4 : v > -0.15 ? 3 : 2 };
  });

  // ---- arms: massive upper arms, bigger forearms, fists like boulders
  const handL = q.twoHand ? add(gripR, dir, -2.4) : W_(q.handL);
  const hands = [handL, gripR];
  for (const k of [0, 1]) {
    const side = k ? 1 : -1;
    const sh = shoulders[k];
    const eb = q.elbow ?? [0.7, -0.6, -0.4];
    const elbow = joint(sh, hands[k], 17.5, [side * eb[0], eb[1], eb[2]]);
    const wrist = add(hands[k], unit([elbow[0] - hands[k][0], elbow[1] - hands[k][1], elbow[2] - hands[k][2]]), 1.4);
    fig.limb(sh, elbow, 2.8, 2.3, (s) => (el && s.t > 0.35 && s.t < 0.55 && s.n[2] > -0.2 ? { ramp: 'blood', i: 1 } : limbHide(s)));
    fig.limb(elbow, wrist, 2.4, 2.8, limbHide);
    fig.sphere(hands[k], 2.4, limbHide);
    if (k === 0) {
      // the broken shackle on the left wrist and two links of chain
      const cuffA = add(wrist, unit([elbow[0] - wrist[0], elbow[1] - wrist[1], elbow[2] - wrist[2]]), 1.6);
      const cuffB = add(wrist, unit([elbow[0] - wrist[0], elbow[1] - wrist[1], elbow[2] - wrist[2]]), 2.6);
      fig.limb(cuffA, cuffB, 2.95, 2.95, (s) => iron(s, s.n[2] > 0.3 ? 5 : 3));
      fig.segment(add(cuffA, [0, 0.6, -2.2]), add(cuffA, [0.4, 0.8, -4.6]), (s) => ({ ramp: 'stone', i: s.t < 0.5 ? 4 : 3 }));
    }
  }

  // ---- head: small, sunk forward between the shoulders; brow, underbite, tusks, ember eyes
  const hc = add(T(0, 2.8, HIP + 21.8), q.head);
  // The face is placed by pixel: each feature is a point on the head, projected to screen and
  // drawn only if that side of the head faces the viewer. A shadowed band under a lit brow,
  // a pinpoint eye in each socket, tusks rising from the corners of the jaw.
  const face = new Map();
  const mark = (local, spec) => {
    const [r, f, z] = local, n = [fig.R[0] * r + fig.F[0] * f, fig.R[1] * r + fig.F[1] * f, z];
    if (n[1] + n[2] * GROUND_Y < 0.15) return;
    const sp = fig.screen(...add(hc, local)), k = `${Math.floor(sp.x)},${Math.floor(sp.y)}`;
    if (!face.has(k)) face.set(k, spec);
  };
  if (fig.front) {
    for (const side of [-1, 1]) {
      mark([side * 1.25, 2.4, -1.9], { ramp: 'bone', i: 2 });      // tusk tips
      mark([side * 1.3, 2.6, -2.8], { ramp: 'bone', i: 1 });       // tusk roots
      mark([side * 1.15, 2.3, 0.2], eye);
      mark([side * 2.05, 1.8, 0.2], { ramp: 'moss', i: 0 });       // outer socket
      mark([side * 1.2, 2.2, 1.1], { ramp: 'moss', i: 3 });        // brow over each eye
      mark([side * 2.0, 1.7, 1.1], { ramp: 'moss', i: 3 });
    }
    mark([0, 2.7, 0.2], { ramp: 'moss', i: 0 });                     // bridge between the eyes
    for (const side of [-1, 1]) mark([side * 0.55, 2.6, 0.2], { ramp: 'moss', i: 0 });
    mark([0, 2.7, 1.1], { ramp: 'moss', i: 3 });
    mark([0, 2.8, -0.8], { ramp: 'moss', i: 1 });                    // snout
  }
  const faced = (s) => (s.n[1] + s.n[2] * GROUND_Y > 0 ? face.get(`${s.x},${s.y}`) : undefined);
  fig.ellipsoid(hc, [3.1, 2.8, 2.8], (s) => {
    const fp = faced(s);
    if (fp) return fp;
    if (el && s.lz > 0.2) return iron(s, 4);
    return hide(s);
  });
  // the jaw juts forward past the upper lip: an underbite
  const jaw = add(hc, [0, 1.1, -2.1]);
  fig.ellipsoid(jaw, [2.9, 2.0, 1.4], (s) => faced(s) ?? hide(s));
  // elite: horned iron helmet
  if (el) {
    // an open-faced helm: its front is cut away below the brow so the eyes still burn through
    fig.ellipsoid(add(hc, [0, -0.2, 1.3]), [3.2, 3.0, 2.0], (s) => {
      if (fig.front && s.lf > 0.25 && s.lz < 0.1) return null;
      return s.lz < -0.25 ? iron(s, 3) : iron(s, 4);
    });
    for (const side of [-1, 1]) {
      const base = add(hc, [side * 2.8, 0, 1.2]);
      const mid = add(hc, [side * 4.6, 0.4, 2.4]);
      const tip = add(hc, [side * 5.0, 1.2, 5.0]);
      fig.limb(base, mid, 0.95, 0.75, (s) => shade('bone', 1, s, { top: 0.5 }));
      fig.limb(mid, tip, 0.75, 0.4, (s) => ({ ramp: 'bone', i: s.t > 0.6 ? 2 : 1 }));
    }
  }

  // Selective outline: void around the silhouette, except over a lit top (shoulders, head,
  // the raised arms), where a dark olive edge lets the light read instead of a heavy black cap.
  // Then the ground shadow, on empty pixels only, as the kit's finish would draw it.
  const b = fig.finish({ outline: false, shadow: null });
  const VOID = rampAt('void', 0), EDGE = rampAt('moss', 0);
  const LIT = new Set([rampAt('moss', 3), rampAt('moss', 2), rampAt('bone', 0)]);
  const rgb = (x, y) => { const o = (y * b.w + x) * 4; return (b.color[o] << 16) | (b.color[o + 1] << 8) | b.color[o + 2]; };
  const edge = [];
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (b.covered(x, y)) continue;
    let hit = -1;
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (b.covered(x + dx, y + dy)) hit = Math.max(hit, b.heightAt(x + dx, y + dy));
    if (hit < 0) continue;
    const top = b.covered(x, y + 1) && LIT.has(rgb(x, y + 1)) && b.heightAt(x, y + 1) > 8;
    edge.push(x, y, hit, top);
  }
  for (let j = 0; j < edge.length; j += 4) b.put(edge[j], edge[j + 1], { c: edge[j + 3] ? EDGE : VOID, h: edge[j + 2] });
  const rx = 11.5, ry = 3.4, cx = OX, cy = OY + 1;
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    if (dx * dx + dy * dy <= 1 && !b.covered(x, y)) b.put(x, y, { c: rampAt('stone', 0), h: 0, n: [0, 0] });
  }
  return b;
}

registerArt({
  id: 'enemy.brute',
  kind: 'actor',
  size: { w: W, h: H },
  anchor: { x: OX, y: OY },
  params: { facing: 0, frame: 0, moving: false, pose: 'walk', elite: false },
  poses: BRUTE_POSES,
  variants: [
    ...Array.from({ length: FACINGS }, (_, f) => ({ facing: f, frame: 1, moving: true })),
    { facing: 1, pose: 'windup', frame: 0 }, { facing: 1, pose: 'windup', frame: 1 },
    { facing: 1, pose: 'attack', frame: 0 }, { facing: 1, pose: 'attack', frame: 1 },
    { facing: 1, pose: 'paw', frame: 0 }, { facing: 1, pose: 'paw', frame: 1 },
    { facing: 1, pose: 'charge', frame: 0 }, { facing: 1, pose: 'charge', frame: 1 },
    { facing: 1, pose: 'stun', frame: 0 }, { facing: 1, pose: 'stun', frame: 1 }, { facing: 1, pose: 'recover', frame: 0 }, { facing: 1, pose: 'recover', frame: 1 },
    { facing: 1, pose: 'hurt' },
    { facing: 0, elite: true, frame: 1, moving: true }, { facing: 1, elite: true, pose: 'windup', frame: 1 },
  ],
  ref: 'refs/locked/enemy_brute.png',
  refRect: (p) => [p.facing * 64, 0, 64, 128],
  notes: 'Placeholder until the brute turnaround is locked. Match: head size against the shoulders (small, sunk), arm mass against the short bowed legs, club length and bands, the tusks and the underbite, and how far the slam windup lifts the club.',
  bake,
});
