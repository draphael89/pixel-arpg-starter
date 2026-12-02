// Copied from pixel-arpg-starter/src/art/pieces/hero/figure.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
import { registerArt } from './registry.js';
import { Figure, facingAxes, walkCycle, joint, GROUND_Y } from './creature.js';
import { rampAt } from './palette.js';

// The hero: a small hooded wanderer in a long deep-teal cloak, an arming sword in the right
// hand and the lantern in the left. Painted with the creature kit (src/art/pieces/creature.js):
// one pose record in the figure's own frame (right, forward, up) gives all 8 facings, with
// exact heights and normals, and the z-buffer puts the sword and lantern in front of or
// behind the body per facing.
//
// params { facing 0..7, frame, moving, pose, combo, turn }; a missing pose means 'walk'.
//   walk    frame 0..3 and moving (tools/check.mjs walk-frames and walk-motion test it)
//   attack  combo 0 forehand (sword hand's side across to the other), 1 the backhand return,
//           2 the spinning finisher; frame 0 windup, 1 strike, 2 follow-through. During the
//           spin's strike the body is drawn turned: facing + 2 * turn (turn 0..3).
//   roll    frame 0 dive, 1 and 2 tucked (rotated a quarter turn apart), 3 up into a crouch
//   hurt    frame 0
//   dead    frame 0 on the knees, 1 lying on the floor with the lantern beside, still lit
//   heavy   the charged two-handed overhead: 0 charging (crouched, sword up and back over the
//           head), 1 fully charged (coiled lower, the blade's edge glowing), 2 smash (the
//           blade's point on the floor exactly where sim.js fires the shockwave: smashBlade),
//           3 recovery (hauling it back up)
// Walk and idle cheat to camera per facing: the lantern is held out clear of the cloak and
// the sword angled off the body on the other side of the screen, so the black silhouette
// reads "hooded figure, sword, lantern" in every facing. Strike frames add a short smear.
// Anchor = the feet point; the buffer leaves room for the sword at full reach and the shadow.

export const FACINGS = 8;            // 0 = south (toward the viewer), then counter-clockwise on screen: 2 = east, 4 = north, 6 = west
export const WALK_FRAMES = 4;
export const HERO_POSES = { walk: 4, attack: 3, roll: 4, hurt: 1, dead: 2, heavy: 4 };
const W = 64, H = 52, OX = 32, OY = 40;

/** facing -> forward and right unit vectors in ground space (x east, y south) */
export function facingFrame(facing) { return facingAxes(facing); }

/** the shared biped walk (kept for older callers) */
export function walkPose(frame, moving) { return walkCycle(frame, moving, 2.4, 1.6); }

const SHOULDER_Z = 13.4, HIP_Z = 7, HEM_Z = 4.0, NECK_Z = 14.6;
const SOFT = 0.8;   // cloth normals: horizontal part scaled down so folds stay soft under a hard key light
const ARM = 6.6, LEG = 7.6, BLADE = 10;
/** the lantern: glass centre above its base point, and the hand (handle top) above the base */
const LGLASS = 1.9, LHANG = 4.8;

/** rotate a local (r, f) by yaw (positive turns the front toward the figure's left) */
const rot = (r, f, a) => [r * Math.cos(a) - f * Math.sin(a), r * Math.sin(a) + f * Math.cos(a)];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/**
 * The pose record. Hands, feet and the blade direction are in the figure's frame (right,
 * forward, up); lean is how far the top of the torso shifts (right, forward), yaw twists
 * the upper body, drop lowers everything above the knees, flare swings the cloak's hem.
 */
export function heroPose(p) {
  const P = p.pose ?? 'walk', k = p.frame | 0, combo = p.combo | 0;
  const w = walkCycle(k, P === 'walk' && !!p.moving, 2.8, 1.9);
  const q = {
    facing: p.facing | 0, bob: w.bob, drop: 0, lean: [0, 0], yaw: 0, head: [0, 0, 0], flare: [-w.swing * 0.3, p.moving && P === 'walk' ? -0.5 : 0], flareK: 1,
    feet: [[-1.7, -w.swing, w.lift(-1)], [1.7, w.swing, w.lift(1)]], knees: null,
    // sword held low at the side, point forward and out; lantern hanging from the left hand
    handR: [4.4, 0.9 - w.swing * 0.45, 8.2], blade: [0.5, 0.62, -0.5], bladeLen: BLADE,
    handL: [-5.5, 1.4 + w.swing * 0.45, 8.8], lantern: null,
    ball: null, lying: false, pitch: 0,
  };
  const set = (o) => Object.assign(q, o);
  if (P === 'attack' && combo === 0) {
    const lunge = [[-2.2, 4.0, 0], [2.4, -2.8, 0]];
    if (k === 0) {        // windup: shoulders turned well back, weight sunk on the back (right) foot, sword cocked behind the right shoulder
      set({ drop: 2.6, pitch: -0.22, lean: [1.5, -1.9], yaw: -1.35, flare: [-0.9, 1.6], handR: [5.4, -4.6, 13.6], blade: [0.45, -0.75, 0.5], handL: [-1.8, 4.6, 10.6], feet: [[-2.6, 3.6, 0], [2.8, -3.0, 0]] });
    } else if (k === 1) { // strike: lunging, arm out, the blade crossing in front
      set({ drop: 1.6, pitch: 0.3, lean: [-0.3, 1.6], yaw: 0.5, flare: [1.4, -2.0], handR: [1.0, 10.4, 9.6], blade: [-0.36, 0.93, -0.02], bladeLen: 11, handL: [-4.6, -2.8, 10.6], feet: lunge });
    } else {              // follow-through: blade ended low on the far (left) side
      set({ drop: 2.0, pitch: 0.25, lean: [-0.9, 1.0], yaw: 1.0, flare: [1.7, -0.6], handR: [-3.8, 5.0, 7.0], blade: [-0.65, 0.55, -0.52], handL: [-4.2, -2.6, 9.4], feet: lunge });
    }
  } else if (P === 'attack' && combo === 1) {
    const lunge = [[-2.3, -2.6, 0], [2.3, 4.0, 0]];
    if (k === 0) {        // windup: sword carried across to the left shoulder, shoulders wound to the left
      set({ drop: 2.2, pitch: -0.12, lean: [-1.3, -0.6], yaw: 1.2, flare: [0.9, 1.0], handR: [-3.4, 1.6, 13.8], blade: [-0.5, -0.65, 0.55], handL: [-4.6, -2.8, 9.4], feet: [[-2.5, -2.4, 0], [2.4, 3.0, 0]] });
    } else if (k === 1) { // backhand strike, left to right, stepping in on the right foot
      set({ drop: 1.6, pitch: 0.3, lean: [0.3, 1.6], yaw: -0.2, flare: [-1.4, -2.0], handR: [2.6, 9.0, 9.6], blade: [0.3, 0.95, -0.02], bladeLen: 11, handL: [-4.8, -2.0, 10.2], feet: lunge });
    } else {              // follow-through low on the sword hand's side
      set({ drop: 2.0, pitch: 0.25, lean: [0.9, 1.0], yaw: -0.9, flare: [-1.7, -0.6], handR: [5.8, 3.4, 7.0], blade: [0.7, 0.5, -0.52], handL: [-4.0, 1.6, 9.0], feet: lunge });
    }
  } else if (P === 'attack') {
    if (k === 0) {        // low crouched windup, sword held back
      set({ drop: 3.4, pitch: 0.35, lean: [0.8, 0], yaw: -1.05, flare: [-0.6, 1.0], handR: [5.0, -4.6, 7.4], blade: [0.3, -0.88, 0.36], handL: [-3.4, 4.2, 7.6], feet: [[-3.2, 1.8, 0], [3.2, -1.4, 0]] });
    } else if (k === 1) { // the spin: body turned by `turn`, arm and blade straight out to the right
      q.facing = ((p.facing | 0) + 2 * (p.turn | 0)) % 8;
      set({ drop: 1.6, lean: [-0.9, 0], flare: [-1.4, -1.4], flareK: 1.3, handR: [9.0, 1.0, 10.8], blade: [0.97, 0.24, 0.02], bladeLen: 13, handL: [-6.6, -0.8, 11.2], feet: [[-2.0, 0.9, 0], [2.4, -0.7, 0.9]] });
    } else {              // recovery, sword out low
      set({ drop: 2.6, pitch: 0.25, lean: [0.2, 0.6], yaw: 0.3, flare: [0.6, -0.4], handR: [6.0, 3.4, 6.6], blade: [0.62, 0.58, -0.52], handL: [-4.2, 0.2, 9.0], feet: [[-2.8, 1.4, 0], [2.8, -1.2, 0]] });
    }
  } else if (P === 'roll') {
    if (k === 0) {        // diving forward and low, pitched over the leading foot
      set({ drop: 2.2, pitch: 1.05, lean: [0, 0.8], head: [0, 0.6, -0.6], flare: [0, -1.5], handR: [3.0, 7.0, 3.6], blade: [0.25, -0.8, 0.5], handL: [-3.0, 6.8, 3.6], feet: [[-1.6, 1.4, 0], [1.6, -3.4, 1.6]] });
    } else if (k === 3) { // coming up into a crouch, one knee down
      set({ drop: 4.0, pitch: 0.5, lean: [0, 0.6], yaw: -0.2, flare: [0, -1.4], handR: [4.4, 3.4, 6.0], blade: [0.35, 0.75, -0.56], handL: [-4.2, 2.0, 6.6], feet: [[-1.8, 2.2, 0], [1.8, -2.6, 0]] });
      q.knees = [null, [1.8, 0.2, 0.8]];
    } else {              // tucked into a ball; frames 1 and 2 a quarter turn apart
      q.ball = { spin: k === 1 ? 0 : -1.65 };
    }
  } else if (P === 'hurt') {
    set({ drop: 1.0, pitch: -0.35, lean: [0.5, -1.2], yaw: -0.3, head: [0, -0.9, -0.2], flare: [0, 1.8], handR: [6.6, -2.0, 14.0], blade: [0.5, -0.45, 0.74], handL: [-6.0, -1.2, 12.6], feet: [[-2.3, 1.2, 0], [2.2, -1.2, 1.0]] });
  } else if (P === 'heavy') {
    const h = Math.min(3, k);
    if (h <= 1) {         // 0 charging, 1 fully charged: crouched, both hands high, the sword up and back over the head
      const c = h === 1;
      set(c
        ? { drop: 4.0, pitch: -0.18, lean: [0.4, -1.5], yaw: -0.4, flare: [-0.4, 1.9], flareK: 1.25, handR: [1.4, -1.8, 14.4], blade: [0.2, -0.72, 0.66], feet: [[-3.3, 2.2, 0], [3.3, -2.4, 0]], charged: true }
        : { drop: 2.8, pitch: -0.1, lean: [0.2, -0.9], yaw: -0.25, flare: [-0.2, 1.1], handR: [1.2, -0.9, 16.4], blade: [0.12, -0.45, 0.88], feet: [[-2.9, 1.9, 0], [2.9, -2.1, 0]] });
      // seen from behind, "up and back" points at the viewer and the blade sinks into the hood:
      // cheat it upright, out over the right shoulder, so it stands clear above the hood
      if (facingAxes(q.facing).F[1] < -0.3) set({ handR: [q.handR[0] + 1.4, q.handR[1] + 0.6, q.handR[2] + 1.0], blade: [0.34, -0.12, 0.93] });
    } else if (h === 2) { // smash: brought down two-handed, the blade's point on the floor ahead, bent over it, cloak flaring back
      set({ drop: 4.2, pitch: 0.6, lean: [0, 1.6], flare: [0, -1.5], flareK: 1.2, feet: [[-2.6, 3.4, 0], [2.6, -3.6, 0]] });
      smashBlade(q);
    } else {              // recovery: hauling the sword back up, weight on the back foot
      set({ drop: 2.4, pitch: -0.12, lean: [0.2, -1.3], yaw: -0.15, flare: [0, 1.0], handR: [1.4, 3.4, 9.6], blade: [0.25, 0.85, 0.3], feet: [[-2.5, 2.8, 0], [2.5, -3.2, 0]] });
    }
    // the left hand below the right on the grip
    const d = norm(q.blade);
    q.handL = [q.handR[0] - d[0] * 1.5 - 0.3, q.handR[1] - d[1] * 1.5, q.handR[2] - d[2] * 1.5];
    // overhead frames: the point must clear the head; smash and recovery: it must clear the body
    // (the smash aims its point at the sim's landing spot instead: smashBlade)
    if (h !== 2) q.blade = aim(q, q.handR, q.blade, q.bladeLen, 4.5, 0);
    // the lantern rides on the belt at the left hip while both hands are on the sword
    const hz = HIP_Z + 1.5 - q.drop;
    q.hook = [-2.9, 0.6 + q.lean[1] * 0.5, hz];
    q.lantern = [-5.4, 1.0 + q.lean[1] * 0.5, Math.max(0.2, hz - LHANG + 0.4)];
  } else if (P === 'dead') {
    if (k === 0) {        // collapsed to the knees, slumped over the planted sword
      set({ drop: 3.6, pitch: 0.55, lean: [0, 0.6], head: [0, 0.8, -1.2], flare: [0, -0.6], handR: [3.4, 3.6, 7.6], blade: [0.08, 0.28, -0.96], handL: [-4.4, 2.0, 3.6], lantern: [-4.6, 2.4, 0], feet: [[-1.6, -3.4, 0.3], [1.6, -3.4, 0.3]] });
      q.knees = [[-1.8, 0.8, 0.7], [1.8, 0.8, 0.7]];
    } else {
      q.lying = true;
      q.lantern = [-6.2, 4.0, 0];
    }
  }
  if ((P === 'attack' && k !== 1) || P === 'hurt') clearBlade(q);
  if (P === 'walk') {
    // cheat to camera: lantern held out on one side of the screen, the sword angled off the body on the other
    const hold = lanternHold(q.facing);
    q.handL = [hold[0], hold[1] + w.swing * 0.3, hold[2]];
    q.blade = aim(q, [4.4, 0.9, 8.2], q.blade, q.bladeLen, 4.5, -hold.side);   // once per facing, not per frame
  }
  // strike frames: a short smear of ghost blades trailing the swing (side: which way the arc came from)
  if (P === 'attack' && k === 1) {
    q.smear = combo === 1 ? 1 : -1; q.wide = true;
    // facing away, the blade out ahead would vanish behind the body: swing it out until the point shows
    if (facingAxes(q.facing).F[1] < -0.3) q.blade = aim(q, q.handR, q.blade, q.bladeLen, 4.5, 0);
  }
  if (!q.lantern) q.lantern = [q.handL[0], q.handL[1], Math.max(0, q.handL[2] - LHANG)];
  if (q.ball) q.lantern = ballLantern(q.ball.spin);
  return q;
}

/**
 * The smash's blade: its point lands on the floor exactly where the game fires the shockwave,
 * anchor + (cos a * HEAVY.land, sin a * HEAVY.land * 0.8) on screen (src/game/sim.js), so the
 * crack starts under the steel in every facing. The game squashes depth by 0.8 where the
 * drawing squashes it by GROUND_Y, so the point sits further out in the figure's own frame
 * on the vertical facings, and the blade is as long as it needs to be (on screen it stays
 * 11-13 px, like the side views). The hands come in along the same line: further out when the
 * blade points at the viewer, low and close when it points away. Facing away, the blade's
 * line runs up the hero's back on screen, so the body bows to its left, out of the way, and
 * the steel shows on the right with floor between them.
 */
/** where the heavy's blade meets the floor; tools/check.mjs fails if these drift from HEAVY.land and HEAVY.landY in sim.js */
export const LAND = 16, LAND_Y = 0.8;
function smashBlade(q) {
  const { F, R } = facingAxes(q.facing);
  // the landing point on screen, then on the ground in the figure's frame
  const gx = LAND * F[0], gy = LAND * LAND_Y * F[1] / GROUND_Y;
  const tip = [R[0] * gx + R[1] * gy, F[0] * gx + F[1] * gy, 0.3];
  const away = Math.max(0, -F[1]), toward = Math.max(0, F[1]);
  const reach = Math.hypot(tip[0], tip[1]), dh = 7 + 3 * toward - 3 * away;
  const hand = [tip[0] * dh / reach, tip[1] * dh / reach, 5.4 - 1.9 * away];
  if (away > 0.5) {
    // the back views: hands out at the sword-side hip, the shoulders turned (sword-side one back,
    // toward the viewer, so it sits low on screen) and the body bowed the other way over the
    // planted foot, clear of the steel
    // s: the side (figure's right +1) the steel shows on; the body goes the other way
    const k = (away - 0.5) / 0.5, s = Math.abs(F[0]) > 0.3 ? Math.sign(F[0] * R[0]) : 1;
    hand[0] += s * (1.6 + 3.4 * k); hand[2] -= 0.8 * k;
    // straight away, the crouch sinks lower and bends forward less, so the shoulders drop below the steel's line
    Object.assign(q, { drop: 4.2 + 1.6 * k, pitch: 0.6 - 0.5 * k, lean: [-s * (2.6 + 3.0 * k), 1.2 - 0.4 * k], yaw: s * (0.5 - 1.1 * k), flare: [s * 1.2 * k, -1.4], feet: [[-2.6 - (s > 0 ? 0.8 * k : 0), 3.4 - 0.8 * k, 0], [2.4 + (s < 0 ? 0.8 : 0), -3.4, 0]] });
  }
  const d = [tip[0] - hand[0], tip[1] - hand[1], tip[2] - hand[2]];
  q.handR = hand; q.blade = norm(d); q.bladeLen = Math.hypot(d[0], d[1], d[2]);
}

/**
 * Cheat to camera: when the held blade points away from the viewer and would hide behind
 * the cloak (back three-quarter views), turn it about the vertical until the tip clears the
 * torso. Strike frames are left alone, since the game draws the slash trail where they are.
 */
function clearBlade(q) {
  const { F, R } = facingAxes(q.facing);
  const len = q.bladeLen, h = q.handR;
  const tipAt = (d) => { const l = Math.hypot(d[0], d[1], d[2]); const r = h[0] + d[0] / l * len, f = h[1] + d[1] / l * len; return { x: R[0] * r + F[0] * f, y: R[1] * r + F[1] * f }; };
  // the torso's screen x at the shoulders (lean and pitch shift it)
  const fo = q.lean[1] + (SHOULDER_Z - HIP_Z) * Math.sin(q.pitch ?? 0), cx = R[0] * q.lean[0] + F[0] * fo;
  const hx = R[0] * h[0] + F[0] * h[1] - cx;
  let d = q.blade;
  for (let n = 0; n < 14; n++) {
    const t = tipAt(d);
    const l = Math.hypot(d[0], d[1]) || 1, gy = (R[1] * d[0] + F[1] * d[1]) / l;
    // done once the blade lies sideways or toward the viewer and its tip clears the torso
    if (gy > -0.3 && Math.abs(t.x - cx) >= 7) break;
    // turn toward the side the hand is already on
    const dir = Math.sign(hx || t.x - cx || 1), a = 0.14;
    const c = Math.cos(a), sn = Math.sin(a);
    const cand = [[d[0] * c - d[1] * sn, d[0] * sn + d[1] * c, d[2]], [d[0] * c + d[1] * sn, -d[0] * sn + d[1] * c, d[2]]];
    d = Math.sign(tipAt(cand[0]).x - t.x) === dir ? cand[0] : cand[1];
  }
  q.blade = d;
}

/** screen half-width of the body's silhouette (cloak, mantle, hood) at rest height z, for a facing; -Infinity above the hood */
function bodyHalf(facing, z) {
  const { F, R } = facingAxes(facing);
  let a, b;
  z = Math.max(z, HEM_Z - 1);   // below the hem: the flared hem and the boots
  if (z > 24.6) return -Infinity;   // 3 px above the hood's crest
  if (z > NECK_Z + 1) a = b = 3.4;
  else {
    a = 3.0 + (14.6 - z) * 0.17; b = 2.2 + (14.6 - z) * 0.06;
    if (z > 11) { a = Math.max(a, 4.25); b = Math.max(b, 2.95); }
  }
  return Math.hypot(a * R[0], b * F[0]);
}

/** how far (px) a local point sits outside the body's silhouette on screen, and on which side (+1 right) */
function clearOf(q, pt) {
  const { F, R } = facingAxes(q.facing);
  const s = offset(q.facing, pt[0], pt[1], pt[2]);
  // the body's rest height at the point's screen row; lean and pitch move the body on screen, so correct for them once
  const shift = (z) => {
    const k = Math.max(0, Math.min(1, (z - HEM_Z) / (SHOULDER_Z - HEM_Z)));
    const fo = q.lean[1] * k + Math.max(0, z - HIP_Z) * Math.sin(q.pitch ?? 0);
    return { k, x: R[0] * q.lean[0] * k + F[0] * fo, y: (R[1] * q.lean[0] * k + F[1] * fo) * GROUND_Y };
  };
  // well below the feet (toward the viewer) a point stands clear of the body on its own
  if (-s.dy < -3) return { gap: Infinity, side: Math.sign(s.dx) || 1, below: true };
  const z0 = -s.dy + q.drop, z = z0 + shift(z0).y, cx = shift(z).x;
  return { gap: Math.abs(s.dx - cx) - bodyHalf(q.facing, z), side: Math.sign(s.dx - cx) || 1 };
}

/**
 * Turn a blade about the vertical, as little as possible, until its point stands `margin` px
 * clear of the body's silhouette (on screen side `side` if given). Returns the new direction.
 */
function aim(q, hand, d0, len, margin, side = 0) {
  let best = null;
  for (let n = 0; n <= 70; n++) {
    const a = (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.09;
    const [r, f] = rot(d0[0], d0[1], a), d = norm([r, f, d0[2]]);
    const c = clearOf(q, [hand[0] + d[0] * len, hand[1] + d[1] * len, hand[2] + d[2] * len]);
    if (c.gap >= margin && (!side || (c.side === side && !c.below))) return d;
    const score = c.below ? 0 : side && c.side !== side ? -c.gap : c.gap;
    if (!best || score > best.s) best = { s: score, d };
  }
  return best.d;
}

/**
 * Walk and idle: where the left hand holds the lantern out, per facing. It goes on the screen
 * side of the left hand (forward in the side views, held out ahead), its glass at least 2 px
 * clear of the cloak; lower and nearer "left, a little forward" is preferred. `side` is that
 * screen side; the sword goes to the other.
 */
function lanternHold(facing) {
  const { F, R } = facingAxes(facing);
  const side = Math.sign(-R[0] + F[0] * 0.8) || 1;
  const q0 = { facing, drop: 0, lean: [0, 0], pitch: 0 };
  let best = null;
  for (const hz of [10, 10.8, 11.6]) for (let n = -18; n <= 18; n++) {
    const phi = n * 0.087, rho = Math.sqrt(6.5 ** 2 - (SHOULDER_Z - hz) ** 2);
    const h = [-3.2 - rho * Math.cos(phi), rho * Math.sin(phi), hz];
    const c = clearOf(q0, [h[0], h[1], hz - LHANG + LGLASS]);
    const cost = Math.abs(phi - 0.4) + (hz - 10) * 0.4;
    const ok = c.side === side && c.gap >= 1.5 + 2;
    if (ok && (!best || !best.ok || cost < best.cost)) best = { ok, cost, h };
    else if (!ok && (!best || (!best.ok && c.side * side * c.gap > best.g))) best = { ok, cost, h, g: c.side * side * c.gap };
  }
  return Object.assign(best.h, { side });
}

// the tucked ball: centre, radii, and where the lantern rides on it (it turns with the roll)
const BALL = { c: [0, 0.6, 4.4], r: [4.4, 4.6, 4.2] };
function ballLantern(spin) {
  const a = 2.3 + spin;
  return [-4.6, BALL.c[1] + Math.cos(a) * 3.2, BALL.c[2] + Math.sin(a) * 3.2];
}

/** local point -> screen offset from the anchor (the light needs no Figure) */
function offset(facing, r, f, z) {
  const { F, R } = facingAxes(facing);
  return { dx: R[0] * r + F[0] * f, dy: (R[1] * r + F[1] * f) * GROUND_Y - z };
}

/** where the lantern hangs, relative to the figure's anchor (feet) */
export function lanternOffset(facing, frame = 0, moving = false) {
  return lanternAt({ facing, frame, moving });
}
function lanternAt(p) {
  const q = heroPose(p);
  const l = q.lantern;
  return offset(q.facing, l[0], l[1], (q.ball || q.lying ? l[2] : l[2] + q.bob) + LGLASS);
}

/**
 * A solid of stacked elliptical slices (a cloak, a hood), ray-cast into the figure's
 * z-buffer. slice(z) gives the centre (r, f), radii (a, b) and yaw at height z. Normals come
 * from the implicit surface, so a flared hem tilts up and a round hood curves over.
 */
function solid(fig, part, z0, z1, slice, paint) {
  const R = fig.R, F = fig.F, lift = fig.lift;
  const s0 = slice(z0), s1 = slice(z1), reach = Math.max(s0.a, s0.b, s1.a, s1.b, slice((z0 + z1) / 2).a) + 2;
  const c0 = fig.screen(s0.cr, s0.cf, z0), c1 = fig.screen(s1.cr, s1.cf, z1);
  const x0 = Math.floor(Math.min(c0.x, c1.x) - reach), x1 = Math.ceil(Math.max(c0.x, c1.x) + reach);
  const y0 = Math.floor(Math.min(c0.y, c1.y) - reach), y1 = Math.ceil(Math.max(c0.y, c1.y) + reach);
  const inside = (gx, gy, z) => {
    const s = slice(z);
    const r = gx * R[0] + gy * R[1] - s.cr, f = gx * F[0] + gy * F[1] - s.cf;
    const [rr, ff] = rot(r, f, -s.yaw);
    const v = (rr / s.a) ** 2 + (ff / s.b) ** 2;
    return { v, rr, ff, s };
  };
  for (let py = Math.max(0, y0); py <= Math.min(fig.h - 1, y1); py++) for (let px = Math.max(0, x0); px <= Math.min(fig.w - 1, x1); px++) {
    const gx = px + 0.5 - fig.ox, Y = py + 0.5 - fig.oy;
    // along the ray z = GROUND_Y * s - Y - lift; march from the viewer's side (large s) inward
    const sHi = (z1 + Y + lift) / GROUND_Y, sLo = (z0 + Y + lift) / GROUND_Y;
    for (let s = sHi; s >= sLo; s -= 0.2) {
      const z = GROUND_Y * s - Y - lift;
      const h = inside(gx, s, z);
      if (h.v > 1) continue;
      const top = s > sHi - 0.21;   // entered through the top cap
      // gradient of (rr/a)^2 + (ff/b)^2 in (rr, ff, z)
      const e = 0.08, hp = slice(Math.min(z1, z + e)), hm = slice(Math.max(z0, z - e));
      const da = (hp.a - hm.a) / (2 * e), db = (hp.b - hm.b) / (2 * e);
      let gr = h.rr / (h.s.a * h.s.a), gf = h.ff / (h.s.b * h.s.b);
      let gz = -(h.rr * h.rr) * da / h.s.a ** 3 - (h.ff * h.ff) * db / h.s.b ** 3;
      if (top) { gr *= 0.25; gf *= 0.25; gz = 1; }
      const [wr, wf] = rot(gr, gf, h.s.yaw);
      let nx = R[0] * wr + F[0] * wf, ny = R[1] * wr + F[1] * wf, nz = gz;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      const spec = paint({ lr: h.rr / h.s.a, lf: h.ff / h.s.b, lz: ((z - z0) / (z1 - z0)) * 2 - 1, n: [nx, ny, nz], z, t: 0.5, x: px, y: py, q: h.v });
      fig._write(px, py, s, spec, z, [nx * SOFT, ny * SOFT], part);
      break;
    }
  }
}

/** cloth: base step, lit tops one up, undersides and the side away from the key one down */
const cloth = (ramp, base) => (s) => {
  let i = base;
  if (s.n[2] > 0.6) i += 1;
  if (s.n[2] < -0.4) i -= 1;
  return { ramp, i };
};

/** o.wide: the strike's broader blade (one more line each way); o.glow: the charged heavy's burning edge */
function sword(fig, hand, d, len, o = {}) {
  const dir = norm(d);
  const at = (t) => [hand[0] + dir[0] * t, hand[1] + dir[1] * t, hand[2] + dir[2] * t];
  // a horizontal perpendicular for the second blade line and the crossguard (falls back to forward)
  let px = [-dir[1], dir[0], 0];
  if (Math.hypot(px[0], px[1]) < 0.3) px = [1, 0, 0];
  px = norm(px);
  // the blade's second line sits on the side away from the viewer's ray, so the edge line faces up and out
  const off = (p, k) => [p[0] + px[0] * k, p[1] + px[1] * k, p[2] + px[2] * k];
  const blade = fig.blade = fig.parts++;
  fig.segment(at(-1.6), at(-0.2), { ramp: 'earth', i: 1 });                     // grip
  fig.sphere(at(-2.0), 0.55, { ramp: 'ember', i: 4 });                         // pommel
  fig.segment(off(at(0.7), -1.7), off(at(0.7), 1.7), { ramp: 'ember', i: 4 }); // crossguard
  const core = o.glow ? { ramp: 'ember', i: 5, e: 1 } : null, edge = o.glow ? { ramp: 'ember', i: 6, e: 1 } : { ramp: 'stone', i: 6 };
  fig.segment(at(1.0), at(len), (s) => core ?? { ramp: 'stone', i: s.t > 0.92 ? 6 : 5 }, blade);
  fig.segment(off(at(1.0), 0.55), off(at(len - 0.9), 0.55), edge, blade);
  // charged, the back line burns too, or the glow vanishes when the blade is seen from its back
  fig.segment(off(at(1.0), -0.5), off(at(len - 1.4), -0.5), o.glow ? { ramp: 'ember', i: 4, e: 1 } : { ramp: 'stone', i: 4 }, blade);
  if (o.wide) {
    // one pixel broader on screen whichever way it points: a line further out and one raised
    const up = (p) => [p[0], p[1], p[2] + 0.95];
    fig.segment(off(at(1.0), 1.1), off(at(len - 1.3), 1.1), { ramp: 'stone', i: 5 }, blade);
    fig.segment(up(at(1.0)), up(at(len - 1.0)), { ramp: 'stone', i: 6 }, blade);
  }
}

/** the lantern at base point l: an iron bail up to `hook` (the hand, or the belt), iron cap and foot, 3 px of glowing glass */
function lanternPaint(fig, l, part, hook) {
  const top = [l[0], l[1], l[2] + LGLASS + 2.0];
  fig.segment(top, hook ?? [l[0], l[1], l[2] + LHANG - 0.5], { ramp: 'stone', i: 1 });
  fig.ellipsoid([l[0], l[1], l[2] + LGLASS + 1.65], [1.35, 1.35, 0.45], (s) => ({ ramp: 'stone', i: s.n[2] > 0.5 ? 2 : 1 }));   // cap
  // glass: a hot white-gold flame in the middle, warm orange toward the frame
  fig.ellipsoid([l[0], l[1], l[2] + LGLASS], [1.5, 1.5, 1.5], (s) => ({ ramp: 'ember', i: Math.abs(s.lr) < 0.4 && Math.abs(s.lz) < 0.45 ? 6 : Math.abs(s.lr) < 0.4 || s.lz > 0.2 ? 5 : 4, e: 1 }), part);
  fig.ellipsoid([l[0], l[1], l[2] + 0.3], [1.3, 1.3, 0.4], { ramp: 'stone', i: 1 });             // foot
}

function bake(p) {
  const q = heroPose(p);
  const fig = new Figure({ w: W, h: H, ox: OX, oy: OY, facing: q.facing, lift: q.ball || q.lying ? 0 : q.bob });
  if (q.lying) return lying(fig, q);
  if (q.ball) return ball(fig, q);

  const { drop, lean, yaw } = q;
  // pitch tips the body forward about the hips (a dive, a slump); drop lowers it bodily
  const pitch = q.pitch ?? 0, cp = Math.cos(pitch), sp = Math.sin(pitch);
  const dz = (z) => HIP_Z + (z - HIP_Z) * cp - drop;
  /** torso point: twisted by yaw, shifted by lean (more at the top), pitched, lowered by drop */
  const at = (r, f, z) => {
    const [rr, ff] = rot(r, f, yaw);
    const k = Math.max(0, (z - HEM_Z) / (SHOULDER_Z - HEM_Z));
    return [rr + lean[0] * k, ff + lean[1] * k + (z - HIP_Z) * sp, dz(z)];
  };

  // legs: hip -> knee (bent forward) -> foot; dark trousers, leather boots
  const legs = fig.parts++;
  for (const side of [-1, 1]) {
    const i = side < 0 ? 0 : 1, foot = q.feet[i];
    const hip = at(side * 1.3, 0, HIP_Z);
    const knee = q.knees?.[i] ?? joint(hip, foot, LEG, [side * 0.15, 1, 0.1]);
    fig.limb(hip, knee, 0.95, 0.85, cloth('stone', 2), legs);
    fig.limb(knee, [foot[0], foot[1], foot[2] + 0.6], 0.85, 0.75, cloth('stone', 2), legs);
    fig.ellipsoid([foot[0], foot[1] + 0.5, foot[2] + 0.6], [0.95, 1.45, 0.7], (s) => ({ ramp: 'earth', i: s.n[2] > 0.5 ? 2 : 1 }));
  }

  // cloak: flares toward the hem; the hem swings by `flare`; bone trim at the bottom edge,
  // two soft folds down the back and sides, the front parted over a dark tunic
  const cloak = fig.parts++;
  const fl = (z) => Math.max(0, 1 - (z - HEM_Z) / (SHOULDER_Z - HEM_Z)) ** 1.5;
  const cs = (z) => {
    const c = at(0, 0, z), k = fl(z);
    return { cr: c[0] + q.flare[0] * k, cf: c[1] + q.flare[1] * k - 0.2, a: 3.0 + (14.6 - z) * 0.17 * (1 + (q.flareK - 1) * k), b: (2.2 + (14.6 - z) * 0.06 * (1 + (q.flareK - 1) * k)) / Math.max(0.5, cp), yaw };
  };
  const hemZ = dz(HEM_Z), topZ = dz(SHOULDER_Z + 1.2);
  // re-map the slice function from drawn height back to rest height so `drop` squashes the cloak
  const restZ = (z) => HEM_Z + (z - hemZ) / (topZ - hemZ) * (SHOULDER_Z + 1.2 - HEM_Z);
  const front = (lr, lf) => lf > 0.55 && Math.abs(lr) < 0.24;
  solid(fig, cloak, hemZ, topZ, (z) => { const s = cs(restZ(z)); return s; }, (s) => {
    const zr = restZ(s.z);
    if (zr < HEM_Z + 0.75) return { ramp: 'bone', i: s.n[2] > 0.2 ? 1 : 0 };
    if (front(s.lr, s.lf) && zr < HIP_Z + 1.6) return { ramp: 'arcane', i: 0 };
    const ang = Math.atan2(s.lr, -s.lf);   // 0 at the back centre
    const fold = Math.abs(Math.sin(ang * 2.5)) < 0.22 && zr < 11.5;
    let i = 3;
    if (s.n[2] > 0.45) i = 4;
    if (fold) i -= 1;
    return { ramp: 'arcane', i };
  });
  // belt over the parted front
  fig.ellipsoid(at(0, 0, HIP_Z + 1.7), [2.55, 1.75, 0.38], (s) => (s.lf > 0.2 ? { ramp: 'earth', i: Math.abs(s.lr) < 0.18 ? 4 : 2 } : null));

  // mantle: a shorter, lighter shoulder cape over the cloak
  const mantle = fig.parts++;
  const mz0 = dz(11.0), mz1 = dz(NECK_Z + 0.4);
  solid(fig, mantle, mz0, mz1, (z) => {
    const zr = 11.0 + (z - mz0) / (mz1 - mz0) * (NECK_Z + 0.4 - 11.0);
    const c = at(0, 0, zr), t = (zr - 11.0) / (NECK_Z + 0.4 - 11.0);
    return { cr: c[0], cf: c[1] - 0.1, a: 4.25 - t * t * 1.9, b: (2.95 - t * t * 1.0) / Math.max(0.5, cp), yaw };
  }, (s) => ({ ramp: 'arcane', i: s.lz < -0.62 ? 2 : s.n[2] > 0.5 ? 5 : 4 }));

  // arms: sleeves from under the mantle to leather gloves
  const sleeve = cloth('arcane', 3);
  const hands = [q.handL, q.handR].map((h) => [h[0], h[1], h[2]]);
  for (const k of [0, 1]) {
    const side = k ? 1 : -1;
    const sh = at(side * 3.2, 0, SHOULDER_Z);
    const el = joint(sh, hands[k], ARM, [side * 0.7, -0.5, -0.6]);
    const arm = fig.parts++;
    fig.limb(sh, el, 1.0, 0.85, sleeve, arm);
    fig.limb(el, hands[k], 0.85, 0.75, sleeve, arm);
    fig.sphere(hands[k], 0.9, (s) => ({ ramp: 'earth', i: s.n[2] > 0.4 ? 4 : 3 }));
  }

  sword(fig, hands[1], q.blade, q.bladeLen, { wide: q.wide, glow: q.charged });
  lanternPaint(fig, q.lantern, fig.parts++, q.hook);

  // hood: a rounded cowl with a pointed tip falling back; the opening dark, ember eyes
  const hoodPart = fig.parts++;
  const hc = at(q.head[0], 0.25 + q.head[1], 18 + q.head[2]);
  const fy = R1f(fig, yaw);
  const showFace = fy > -0.2;
  solid(fig, hoodPart, hc[2] - 3.6, hc[2] + 3.6, (z) => {
    const u = (z - hc[2]) / 3.6, k = Math.sqrt(Math.max(0.0001, 1 - u * u));
    return { cr: hc[0], cf: hc[1] - Math.max(0, u) * 0.6, a: 3.3 * k, b: 3.2 * k, yaw };
  }, (s) => {
    const zz = s.z - hc[2];
    if (showFace && s.lf > 0.42 && zz > -2.6 && zz < 1.5 && Math.abs(s.lr) < 0.66 - Math.max(0, zz - 0.6) * 0.25) return { ramp: 'void', i: 0 };
    let i = 3;
    if (s.n[2] > 0.55) i = 4;
    if (s.n[2] < -0.35 || (s.lf > 0.2 && zz < -1.8)) i = 2;
    // the cowl's rim around the opening catches light
    if (showFace && s.lf > 0.25 && zz > -2.6 && zz < 2.2 && Math.abs(s.lr) < 0.86) i = Math.max(i, 4);
    return { ramp: 'arcane', i };
  });
  const tipA = [hc[0], hc[1] - 1.2, hc[2] + 2.2], tb = rot(0, -3.8, yaw);
  fig.limb(tipA, [hc[0] + tb[0], hc[1] + tb[1], hc[2] + 2.3], 1.25, 0.5, (s) => ({ ramp: 'arcane', i: s.n[2] > 0.3 ? 4 : 3 }), hoodPart);

  const b = fig.finish({ shadow: { rx: 6.5, ry: 2.1 } });
  if (showFace) eyes(fig, b, hc, yaw, hoodPart);
  if (q.smear) smear(fig, b, hands[1], q.blade, q.bladeLen, q.smear);
  return selectiveOutline(fig, b);
}

/**
 * Selective outline: where the black outline sits right above a lit top surface of the cloth
 * (hood crest, mantle, shoulders), use the darkest teal instead, so the lit crest isn't
 * capped by a heavy black line. The rest of the silhouette keeps void black.
 */
function selectiveOutline(fig, b) {
  const W = fig.w, dark = rampAt('arcane', 0), V = rampAt('void', 0);
  const isVoid = (o) => ((b.color[o] << 16) | (b.color[o + 1] << 8) | b.color[o + 2]) === V;
  for (let y = 0; y < fig.h - 1; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, j = i + W;
    if (fig.part[i] >= 0 || !b.covered(x, y) || !isVoid(i * 4)) continue;
    if (fig.part[j] >= 0 && fig.ramp[j] === 'arcane' && fig.idx[j] >= 4) b.put(x, y, { c: dark, h: b.hf[i] });
  }
  return b;
}

/** an outline pixel that only borders the blade: the smear may replace it, so it joins the blade */
function bladeOutline(fig, b, x, y) {
  const W = fig.w, i = y * W + x;
  if (fig.part[i] >= 0 || x < 1 || y < 1 || x >= W - 1 || y >= fig.h - 1) return false;
  let touch = false;
  for (const j of [i - 1, i + 1, i - W, i + W]) {
    if (fig.part[j] < 0) continue;
    if (fig.part[j] !== fig.blade) return false;
    touch = true;
  }
  return touch;
}

/**
 * The strike's smear: ghost copies of the blade's outer part along the arc it just swept
 * (turned about the vertical by `sgn`), in the blade's lighter tones, thinning toward the
 * oldest. Painted after the outline on empty pixels only, so it never gets a black edge and
 * never covers the figure.
 */
function smear(fig, b, hand, d, len, sgn) {
  const N = 12, SPAN = 0.62;
  for (let k = 1; k <= N; k++) {
    const u = k / N, [r, f] = rot(d[0], d[1], sgn * SPAN * u), g = norm([r, f, d[2]]);
    const i = u < 0.36 ? 6 : u < 0.72 ? 5 : 4;
    for (let t = len * (0.5 + 0.4 * u); t <= len - 0.3 * u; t += 0.3) {
      const p = [hand[0] + g[0] * t, hand[1] + g[1] * t, hand[2] + g[2] * t], s = fig.screen(p[0], p[1], p[2]);
      const x = Math.floor(s.x), y = Math.floor(s.y);
      if (!b.covered(x, y) || bladeOutline(fig, b, x, y)) b.put(x, y, { c: rampAt('stone', i), h: Math.max(0, p[2]), n: [0, 0.35] });
    }
  }
}

/** ground-y of the twisted forward vector: > -0.2 means the face is toward the viewer */
function R1f(fig, yaw) { return fig.R[1] * -Math.sin(yaw) + fig.F[1] * Math.cos(yaw); }

function eyes(fig, b, hc, yaw, hoodPart) {
  for (const side of [-1, 1]) {
    const [er, ef] = rot(side * 1.2, 2.6, yaw);
    const e = fig.screen(hc[0] + er, hc[1] + ef, hc[2] - 0.5);
    const ex = Math.floor(e.x), ey = Math.floor(e.y), i = ey * fig.w + ex;
    if (ex < 0 || ey < 0 || ex >= fig.w || ey >= fig.h) continue;
    if (fig.part[i] === hoodPart && fig.ramp[i] === 'void') b.put(ex, ey, { c: rampAt('ember', 5), h: hc[2], e: 1, n: [0, 0] });
  }
}

/** the tucked roll: a ball of cloak; the bone hem stripe, the hood, the blade and the lantern turn with it */
function ball(fig, q) {
  const spin = q.ball.spin, c = BALL.c, r = BALL.r;
  const hoodA = 1.25 + spin, hemA = hoodA + Math.PI * 0.95;
  const angd = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const body = fig.parts++;
  // boots tucked under, on the trailing side
  const bootA = hemA + 0.35;
  for (const side of [-1, 1]) fig.ellipsoid([side * 1.5, c[1] + Math.cos(bootA) * 3.9, c[2] + Math.sin(bootA) * 3.6], [0.95, 1.2, 0.9], (s) => ({ ramp: 'earth', i: s.n[2] > 0.5 ? 2 : 1 }));
  fig.ellipsoid(c, r, (s) => {
    const a = Math.atan2(s.lz, s.lf);
    if (angd(a, hemA) < 0.2 && Math.abs(s.lr) < 0.9) return { ramp: 'bone', i: s.n[2] > 0.3 ? 1 : 0 };
    if (angd(a, hoodA) < 0.62 && Math.abs(s.lr) < 0.55) return { ramp: 'arcane', i: s.n[2] > 0.4 ? 4 : 3 };
    // wrapped folds: bands running across the roll axis
    let i = s.n[2] > 0.55 ? 3 : 2;
    if (s.n[2] < -0.3) i = 1;
    if (Math.abs(s.lr) > 0.5 && Math.abs(s.lr) < 0.66 && s.n[2] > -0.3) i -= 1;
    return { ramp: 'arcane', i };
  }, body);
  // the hood bulges out of the ball, its tip trailing
  const hp = [0, c[1] + Math.cos(hoodA) * 3.6, c[2] + Math.sin(hoodA) * 3.4];
  fig.sphere(hp, 2.1, (s) => ({ ramp: 'arcane', i: s.n[2] > 0.45 ? 4 : 3 }));
  // sword gripped at the right side, blade tangent to the roll
  const ga = hoodA - 0.4;
  const hand = [r[0] - 0.4, c[1] + Math.cos(ga) * 3.4, c[2] + Math.sin(ga) * 3.2];
  fig.sphere(hand, 0.9, { ramp: 'earth', i: 3 });
  sword(fig, hand, [0.15, Math.cos(ga - Math.PI / 2), Math.sin(ga - Math.PI / 2)], 9);
  lanternPaint(fig, q.lantern, fig.parts++);
  return selectiveOutline(fig, fig.finish({ shadow: { rx: 6.5, ry: 2.2 } }));
}

/** dead, frame 1: face down, sword flung out, the lantern standing on the floor beside, still lit */
function lying(fig, q) {
  const boots = fig.parts++;
  for (const side of [-1, 1]) fig.ellipsoid([side * 1.5, -2.6, 0.9], [0.95, 1.4, 0.8], (s) => ({ ramp: 'earth', i: s.n[2] > 0.5 ? 2 : 1 }), boots);
  fig.ellipsoid([0, 3.2, 1.9], [4.0, 6.2, 1.9], (s) => {
    if (s.lf < -0.82) return { ramp: 'bone', i: s.n[2] > 0.4 ? 1 : 0 };
    const fold = Math.abs(Math.sin(s.lr * 4.2)) < 0.25 && s.n[2] > 0.3;
    return { ramp: 'arcane', i: (s.n[2] > 0.6 ? 3 : 2) - (fold ? 1 : 0) };
  });
  fig.ellipsoid([0, 7.0, 2.4], [4.2, 2.4, 1.7], (s) => ({ ramp: 'arcane', i: s.n[2] > 0.5 ? 4 : 3 }));      // mantle
  // arms: the right flung out to the side, the left bent under
  fig.limb([3.4, 7.2, 2.2], [7.0, 9.6, 0.9], 0.95, 0.8, cloth('arcane', 2));
  fig.sphere([7.2, 9.9, 0.9], 0.9, { ramp: 'earth', i: 3 });
  fig.limb([-3.4, 7.0, 2.2], [-4.6, 9.0, 1.0], 0.95, 0.8, cloth('arcane', 2));
  fig.sphere([-4.6, 9.2, 0.9], 0.9, { ramp: 'earth', i: 3 });
  // hood, face down, tip back over the shoulders
  fig.ellipsoid([0.3, 10.4, 2.4], [3.0, 3.0, 2.4], (s) => ({ ramp: 'arcane', i: s.n[2] > 0.55 ? 4 : s.n[2] < -0.2 ? 2 : 3 }));
  fig.limb([0.3, 9.0, 4.0], [0.4, 6.6, 3.6], 1.0, 0.45, { ramp: 'arcane', i: 4 });
  // the sword, flat on the floor just out of reach
  sword(fig, [8.2, 9.4, 0.5], [0.75, -0.66, 0.0], BLADE);
  lanternPaint(fig, q.lantern, fig.parts++);
  const c = fig.screen(0, 4, 0);
  return selectiveOutline(fig, fig.finish({ shadow: { rx: 9, ry: 3, dx: c.x - OX, dy: c.y - OY } }));
}

registerArt({
  id: 'hero.figure',
  kind: 'actor',
  size: { w: W, h: H },
  anchor: { x: OX, y: OY },
  params: { facing: 0, frame: 0, moving: false, pose: 'walk', combo: 0, turn: 0 },
  poses: HERO_POSES,
  variants: [
    ...Array.from({ length: FACINGS }, (_, f) => ({ facing: f, frame: 1, moving: true })),
    ...[0, 1, 2].flatMap((combo) => [0, 1, 2].map((frame) => ({ facing: 1, pose: 'attack', combo, frame }))),
    { facing: 1, pose: 'attack', combo: 2, frame: 1, turn: 1 }, { facing: 1, pose: 'attack', combo: 2, frame: 1, turn: 2 },
    ...[0, 1, 2, 3].map((frame) => ({ facing: 2, pose: 'roll', frame })),
    { facing: 1, pose: 'hurt' }, { facing: 1, pose: 'dead', frame: 0 }, { facing: 1, pose: 'dead', frame: 1 },
    ...[0, 1, 2, 3].map((frame) => ({ facing: 1, pose: 'heavy', frame })),
    { facing: 2, pose: 'heavy', frame: 1 }, { facing: 4, pose: 'heavy', frame: 2 },
  ],
  ref: 'refs/locked/hero_turnaround.png',
  // one 64x128 cell per facing, left to right in facing order: each facing is compared with its
  // own drawing, not the whole turnaround. Change this to match the locked sheet's layout.
  refRect: (p) => [p.facing * 64, 0, 64, 128],
  notes: 'Placeholder until the hero turnaround and hero_combat sheet are locked. Match: hood shape and its trailing tip, the lighter mantle over the long cloak, cloak flare and bone hem, the sword (length against the body, brass guard, bright edge), the lantern in the left hand, how much of the face shows per facing; in combat, how far the windup coils, the strike reaches and the roll tucks; the heavy overhead load, the charged glow and the smash landing ahead.',
  light: (p) => { const o = lanternAt(p); return { dx: o.dx, dy: o.dy, z: 26, radius: 112, color: 0xffc070, intensity: 2.25, flicker: 0.07 }; },
  bake,
});
