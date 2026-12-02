import { registerArt } from '../../registry.js';
import { Figure, GROUND_Y, joint, FACINGS } from '../creature.js';

// The hexer: a gaunt cultist in tattered, near-black violet robes who keeps its distance and
// casts fans of violet bolts through a crooked staff. Its silhouette is its own: a tall
// crooked staff held well off the body (the gem at its head is the highest point), a pointed
// cowl that droops to one side, and broad mantled shoulders; the hero is a plain
// hood with a sword. The robe stays dark (hex 0-2) so the magic (hex 4-5: gem, orb, eye slits)
// is the only bright violet, and a cool stone rim on the lit tops of the hood and shoulders
// separates it from violet light. A pale bone mask with two slanted glowing slits, long pale
// bone hands, a rope belt with a dangling bone charm. Elites wear a horned bone crown, a tall
// stiff collar and glowing glyph trim, and their staff carries a bone crescent and a bigger gem.
//
// Painted with the creature kit (src/art/pieces/creature.js) plus one local primitive,
// `solid` below: a ray-marched signed field for the robe, mantle and collar, because a
// flared, tattered, swinging skirt is not an ellipsoid. It writes through Figure._write, so
// depth, part separation, outline and shadow all work as for kit parts.
//
// The actor contract (see skeleton.js; src/game/enemies.js thinkHexer + poseSimple):
//   params { facing 0..7, frame, moving, pose, elite }
//   'walk' frames 0..3 with moving (moving: false is the idle/notice stance);
//   'cast' 0 (the first 60% of the cast) = the windup: staff raised high and drawn back, body
//   leaning away, the free hand gathering a small orb at the chest; 1 (the last 40%; the bolts
//   fire from the hands at its end) = the thrust: staff swung down level toward the target, the
//   free hand pushed out with a bright 5 px orb, the body dropped into a lunge;
//   'recover' 0, 1 = spent and hunched, the staff sinking until its dim head drags on the floor
//   (the punish window);
//   'blink' 0, 1 = the robe whirling shut around the body, staff clutched upright;
//   'hurt' 0 = recoiling, hood thrown back, staff flung out.
//   anchor = the feet. The buffer is wide and tall for the staff: it reaches ~28 px sideways in
//   the thrust, ~46 px up in the windup, and drags up to ~12 rows below the feet.

export const HEXER_POSES = { walk: 4, cast: 2, recover: 2, blink: 2, hurt: 1 };
const W = 62, H = 66, OX = 31, OY = 52;

// ---- a ray-marched solid ------------------------------------------------------------------

/**
 * A solid given by a signed field in the figure's local frame (< 0 inside), ray-cast like the
 * kit's ellipsoids: nearest hit per pixel, normal from the field's gradient. `B` bounds |r|
 * and |f|; z0..z1 bound the height. paint gets { r, f, z, n, x, y } in local units.
 */
function solid(fig, B, z0, z1, field, paint, part = fig.parts++) {
  const { R, F } = fig, lift = fig.lift;
  let xa = Infinity, xb = -Infinity, ya = Infinity, yb = -Infinity;
  for (const r of [-B, B]) for (const f of [-B, B]) for (const z of [z0, z1]) {
    const p = fig.screen(r, f, z);
    xa = Math.min(xa, p.x); xb = Math.max(xb, p.x); ya = Math.min(ya, p.y); yb = Math.max(yb, p.y);
  }
  const S = B * 1.5, step = 0.2, e = 0.12;
  const local = (gx, s, Y) => {
    const zw = GROUND_Y * s - Y;
    return [gx * R[0] + s * R[1], gx * F[0] + s * F[1], zw - lift, zw];
  };
  for (let py = Math.floor(ya) - 1; py <= Math.ceil(yb) + 1; py++) for (let px = Math.floor(xa) - 1; px <= Math.ceil(xb) + 1; px++) {
    const gx = px + 0.5 - fig.ox, Y = py + 0.5 - fig.oy;
    let hit = null;
    for (let s = S; s >= -S; s -= step) {
      const [r, f, z] = local(gx, s, Y);
      if (z < z0 || z > z1) continue;
      if (field(r, f, z) < 0) {
        let lo = s, hi = s + step;   // lo inside, hi outside (or out of range)
        for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2, q = local(gx, m, Y); if (q[2] >= z0 && q[2] <= z1 && field(q[0], q[1], q[2]) < 0) lo = m; else hi = m; }
        hit = lo; break;
      }
    }
    if (hit === null) continue;
    const [r, f, z, zw] = local(gx, hit, Y);
    const gr = field(r + e, f, z) - field(r - e, f, z), gf = field(r, f + e, z) - field(r, f - e, z), gz = field(r, f, z + e) - field(r, f, z - e);
    let nx = R[0] * gr + F[0] * gf, ny = R[1] * gr + F[1] * gf, nz = gz;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const spec = paint({ r, f, z, n: [nx, ny, nz], x: px, y: py });
    fig._write(px, py, hit, spec, zw, [nx, ny], part);
  }
  return part;
}

/** piecewise-linear profile through [z, value] knots */
function profile(knots, z) {
  if (z <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) {
    const [za, a] = knots[i - 1], [zb, b] = knots[i];
    if (z <= zb) { const t = (z - za) / (zb - za), u = t * t * (3 - 2 * t); return a + (b - a) * u; }
  }
  return knots[knots.length - 1][1];
}

// robe silhouette: half-widths across (a) and front-to-back (b) by height
const ROBE_A = [[0, 5.2], [3, 4.6], [6.5, 3.6], [9.2, 2.7], [10.4, 2.75], [13, 3.0], [15.2, 3.5], [16.4, 3.0], [17.2, 1.9], [17.8, 1.2]];
const ROBE_B = [[0, 4.0], [3, 3.6], [6.5, 2.9], [9.2, 2.15], [10.4, 2.2], [13, 2.35], [15.2, 2.4], [16.4, 2.2], [17.2, 1.7], [17.8, 1.1]];
// the tattered hem: raise (px) per angular sector, 12 sectors, fixed so every frame agrees
const TATTER = [0.0, 1.1, 0.2, 0.0, 1.4, 0.5, 0.0, 0.9, 0.0, 1.5, 0.3, 0.0];
const MANTLE_T = [0.0, 0.9, 0.0, 1.2, 0.3, 0.0, 1.0, 0.0];
const sector = (th, n) => ((Math.floor(((th / (Math.PI * 2)) + 1) * n + 0.5) % n) + n) % n;

// ---- poses --------------------------------------------------------------------------------

/** the glide: like the kit's walkCycle but a quarter step later, so every frame has the stride
 * split and opposite frames always mirror (the robe hides a passing frame) */
function gait(frame, moving) {
  if (!moving) return { swing: 0, lift: () => 0, sway: 0 };
  const ph = (frame / 4) * Math.PI * 2 + Math.PI / 4, s = Math.sin(ph);
  return { swing: Math.cos(ph) * 2.7, lift: (side) => Math.max(0, -side * s) * 1.6, sway: s };
}

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
/** the staff by its grip (in the right hand), its direction toward the head, and the shaft
 * length below and above the grip (26.5 px overall in every pose) */
const STAFF_LEN = 26.5;
const staffAt = (g, d, hi) => ({ g, d: norm(d), lo: STAFF_LEN - hi, hi });
/** the staff from its grip to where its head should land: hi is the grip-to-head distance */
const staffTo = (g, head) => { const d = [head[0] - g[0], head[1] - g[1], head[2] - g[2]]; return staffAt(g, d, Math.hypot(...d)); };

/**
 * Keep the staff out of the body's shadow on screen. A point held off the body at ground
 * distance rho shows only rho * |sin| of its angle to the view axis, so in some facing every
 * fixed placement lines up with the torso (a walking staff vanishes into the robe, a thrust
 * points straight at the camera). Like a hand-drawn turnaround that cheats the prop per view,
 * swing the whole staff about the body's vertical axis: this returns the angle (at most maxDeg
 * degrees) at which its head shows at least 0.6 of its offset sideways on screen (0.8 for a low head behind the body).
 */
function cheatAngle(St, R, F, maxDeg = 40) {
  const head = [St.g[0] + St.d[0] * St.hi, St.g[1] + St.d[1] * St.hi, St.g[2] + St.d[2] * St.hi];
  const rho = Math.hypot(head[0], head[1]);
  const sx = (r, f) => R[0] * r + F[0] * f, sy = (r, f) => R[1] * r + F[1] * f;
  // a head behind the body (up the screen) is also hidden by it, so it must swing further out
  const ok = (h) => Math.abs(sx(h[0], h[1])) >= (sy(h[0], h[1]) < 0 && h[2] < 20 ? 0.8 : 0.6) * rho;
  if (rho < 1 || ok(head)) return 0;
  const step = Math.PI / 36;
  const dir = Math.abs(sx(...rotZ(head, step))) > Math.abs(sx(...rotZ(head, -step))) ? 1 : -1;
  let a = 0;
  while (a < (maxDeg * Math.PI) / 180 - 1e-6) { a += step; if (ok(rotZ(head, dir * a))) break; }
  return dir * a;
}
const rotZ = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
/** the staff swung by angle a about the body's vertical axis */
function rotateStaff(St, a) {
  if (!a) return St;
  const head = [St.g[0] + St.d[0] * St.hi, St.g[1] + St.d[1] * St.hi, St.g[2] + St.d[2] * St.hi];
  return staffTo(rotZ(St.g, a), rotZ(head, a));
}

/** the walking staff: carried out to the side, head leaning out and a little ahead */
const walkStaff = (swing) => staffTo([8.4, 1.6 + swing * 0.35, 11.0], [14.0, 4.6 - swing * 0.5, 31.5]);

function pose(p) {
  const P = HEXER_POSES[p.pose] ? p.pose : 'walk';
  const f = Math.max(0, Math.min((HEXER_POSES[P] ?? 1) - 1, p.frame | 0));
  const g = gait(f, P === 'walk' && p.moving);
  const q = {
    lean: 1.0, drop: 0, sway: g.sway * 0.4,
    hemSwing: g.swing, hemSway: -g.sway, hemLift: [g.lift(-1), g.lift(1)],
    feet: [[-1.5, -g.swing, g.lift(-1)], [1.5, g.swing, g.lift(1)]],
    // the free (left) hand held low before the body, long fingers hanging; the right hand
    // is wherever the staff's grip is
    free: [-3.5, 0.9 - g.swing * 0.3, 8.6], freeFingers: [0.15, 0.35, -1],
    // walking: the staff carried well out to the side and a little ahead, its head leaning
    // out ~12 degrees so it clears the body from every facing (a point on the ground can only
    // be ~0.38 of its distance off the body axis in the worst of the 8 views), its butt
    // swinging with the stride; the gem rides above the cowl's peak
    staff: walkStaff(g.swing),
    // the cheat angle is taken from the swing-free staff, so it never pops between walk frames
    staffRef: walkStaff(0),
    gem: { i: 4, e: 0.7 }, orb: null, hood: [0, 0, 0], close: 0, spin: 0, flare: 0, rise: 0,
  };
  if (P === 'cast' && f === 0) {
    // the windup loads: leaning away, staff hoisted high and drawn back over the shoulder,
    // the free hand cupping a small orb at the chest
    q.lean = -1.8; q.hood = [0, -0.6, 0.5];
    q.feet = [[-1.9, 1.2, 0], [1.9, -1.6, 0]]; q.hemSwing = -0.6; q.flare = 0.4;
    q.staff = staffTo([4.6, -0.8, 24.8], [3.4, -3.6, 39.5]);
    q.free = [-2.2, 3.0, 14.8]; q.freeFingers = [0.4, 0.3, 0.8];
    q.orb = { c: [-1.6, 4.3, 16.0], r: 1.0, e: 0.85 };
    q.gem = { i: 4, e: 0.9, hot: true };
  } else if (P === 'cast') {
    // the thrust: staff swung down level toward the target and out to the side, the free
    // hand shoved forward behind a bright orb; lunge stance, body pitched forward
    q.lean = 3.6; q.drop = 0.6; q.hood = [0, 1.0, -0.5];
    q.feet = [[-1.9, -2.4, 0], [1.9, 2.8, 0]]; q.hemSwing = 1.8; q.flare = 1.0;
    q.staff = staffAt([2.6, 7.0, 13.4], [0.4, 0.8, -0.04], 15.0);
    q.free = [-3.9, 5.2, 13.2]; q.freeFingers = [-0.1, 1, 0.3];
    q.orb = { c: [-4.2, 7.2, 13.4], r: 2.3, e: 1 };
    q.gem = { i: 4, e: 1, hot: true };
  } else if (P === 'recover') {
    // spent: the back curled, head hanging, free arm limp, the staff sinking out and back
    // until its dimmed head drags on the floor
    q.lean = f ? 5.4 : 4.2; q.drop = f ? 2.2 : 1.4; q.hood = [0, f ? 1.7 : 1.3, f ? -2.6 : -1.8];
    q.feet = [[-1.8, -0.6, 0], [1.8, 1.4, 0]]; q.hemSwing = 0.5;
    q.free = f ? [-2.8, 3.0, 4.4] : [-2.8, 4.6, 7.4]; q.freeFingers = [0, 0.3, -1];
    // frame 0 holds for most of the window, so the staff is already dragging there
    q.staff = f ? staffTo([5.0, 0.8, 7.2], [14.0, -7.6, 0.8]) : staffTo([5.4, 1.2, 8.2], [13.4, -7.0, 1.0]);
    q.gem = f ? { i: 3, e: 0.2 } : { i: 3, e: 0.35 };
  } else if (P === 'blink') {
    // the robe whips shut and spins: free arm clutched to the chest, staff hugged upright
    q.lean = 0.2; q.close = f ? 1 : 0.55; q.spin = f ? 2.2 : 0.9; q.hood = [0, 0.4, f ? -1.3 : -0.8]; q.rise = f ? 1.6 : 0.4;
    q.feet = [[-1.0, 0, f ? 1.2 : 0.4], [1.0, 0, f ? 1.2 : 0.4]];
    q.free = [1.0, 2.5, 13.2]; q.freeFingers = [0.6, 0.2, 0.2];
    q.staff = staffAt([3.2, 2.4, 12.5], [0, 0.05, 1], 14.0);
    q.gem = { i: 4, e: 0.9, hot: true };
  } else if (P === 'hurt') {
    // recoil: thrown back, hood slipping back, free arm flung out, staff knocked askew
    q.lean = -2.6; q.drop = 0.4; q.hood = [0, -1.1, 0.4]; q.flare = 0.5;
    q.feet = [[-2.0, 1.0, 0], [2.0, -1.2, 0.6]]; q.hemSwing = -1.0;
    q.free = [-5.4, -1.4, 15.5]; q.freeFingers = [-0.6, -0.2, 0.6];
    q.staff = staffAt([5.6, 0.6, 13.2], [0.4, -0.5, 1], 12.5);
    q.gem = { i: 4, e: 0.5 };
  }
  if (P !== 'walk') q.staffRef = null;   // only the walk's swing needs a fixed reference
  return q;
}

// ---- paint --------------------------------------------------------------------------------

// The robe cloth lives in hex 0-2 only: hex 3 and up are the magic's (gem, orb, slits, elite
// glyphs), so the glow is always the brightest violet on the figure.
const CLOTH_MAX = 2;
const cloth = (base, s, o = {}) => {
  let i = base;
  if (s.n[2] > (o.top ?? 0.6)) i += 1;
  if (s.n[2] < (o.under ?? -0.35)) i -= 1;
  return { ramp: 'hex', i: Math.max(0, Math.min(CLOTH_MAX, i)) };
};
/** cloth lit from the upper left: top faces and west flanks step up, east flanks and undersides step down */
const form = (base, s) => {
  let i = base;
  if (s.n[2] > 0.6 || (s.n[0] < -0.55 && s.n[2] > -0.2)) i += 1;
  else if (s.n[0] > 0.55 || s.n[2] < -0.35) i -= 1;
  return { ramp: 'hex', i: Math.max(0, Math.min(CLOTH_MAX, i)) };
};
/** staff wood, lit from the upper left */
const wood = (s) => ({ ramp: 'earth', i: s.n[0] < -0.25 || s.n[2] > 0.55 ? 3 : s.n[0] > 0.5 ? 1 : 2 });
/** the rim: a cool stone edge on the lit tops of hood and shoulders (selective outline) */
const RIM = { ramp: 'stone', i: 4 };
const bone = (base) => (s) => {
  let i = base;
  if (s.n[2] > 0.6) i += 1;
  if (s.n[2] < -0.4) i -= 1;
  return { ramp: 'bone', i };
};

// mask template, centred on the face: v = hood shadow, m = mask, E = glowing slit
const MASK = [
  '..vvv..',
  '.vvvvv.',
  'vEmmmEv',
  'vmEmEmv',
  '.vmmmv.',
  '..vmv..',
];
const MASK_ROW0 = 2;   // the row of MASK that sits on the face point

function bake(p) {
  const q = pose(p);
  const el = !!p.elite;
  const fig = new Figure({ w: W, h: H, ox: OX, oy: OY, facing: p.facing, lift: q.rise });
  // the dragged staff can trail anywhere, so it may swing further
  q.staff = rotateStaff(q.staff, cheatAngle(q.staffRef ?? q.staff, fig.R, fig.F, p.pose === 'recover' ? 70 : p.pose === 'cast' ? 60 : 40));
  const up = (z) => z - q.drop;
  const lean = (z) => q.lean * (z / 20);
  const at = (r, f, z) => [r + q.sway * (z / 18), f + lean(z), up(z)];
  const hemW = (z) => Math.max(0, Math.min(1, (8 - z) / 7)) ** 1.4;

  // legs and feet: dark wrapped shins, leather-bound feet that show under the hem
  for (const side of [-1, 1]) {
    const ft = q.feet[side < 0 ? 0 : 1];
    const hip = at(side * 1.2, 0, 8.5), foot = [ft[0], ft[1], ft[2] + 0.4];
    const knee = joint(hip, foot, 8.8, [side * 0.1, 1, 0.1]);
    fig.limb(hip, knee, 0.75, 0.65, { ramp: 'hex', i: 0 });
    fig.limb(knee, foot, 0.65, 0.6, { ramp: 'hex', i: 0 });
    fig.ellipsoid([ft[0], ft[1] + 0.7, ft[2] + 0.45], [0.95, 1.5, 0.6], (s) => ({ ramp: 'earth', i: s.n[2] > 0.5 ? 3 : 2 }));
  }

  // the robe: one cloth from hem to shoulders, flared, tattered, swinging with the stride
  const robe = fig.parts++;
  const hemBase = 2.0 + q.close * 2.6;
  const robeField = (r, f, z) => {
    const w = hemW(z);
    const cr = q.sway * (z / 18) + q.hemSway * 0.7 * w;
    const cf = lean(z + q.drop) + q.hemSwing * 0.18 * w - q.flare * 0.8 * w;
    let a = profile(ROBE_A, z), b = profile(ROBE_B, z);
    if (q.close) { const k = Math.max(0, Math.min(1, (12 - z) / 10)); a *= 1 - q.close * 0.62 * k; b *= 1 - q.close * 0.5 * k; }
    a += q.flare * 0.5 * w;
    const dr = r - cr, df = f - cf;
    // the leading leg pushes the cloth forward on its side
    const lead = q.hemSwing * 0.22 * w * (dr / (a || 1));
    const e = Math.hypot(dr / a, (df - lead) / b) - 1;
    const th = Math.atan2(df, dr) + q.spin;
    const side = dr < 0 ? 0 : 1;
    const hem = hemBase + TATTER[sector(th, 12)] * (1 - q.close * 0.5) + q.hemLift[side] * 0.9 * Math.min(1, Math.abs(dr) / 2);
    return Math.max(e * Math.min(a, b), hem - z);
  };
  const trim = (s) => {
    // elite glyph trim: a band of glowing marks just above the hem
    const th = Math.atan2(s.f, s.r) + q.spin;
    const zr = s.z - hemBase - TATTER[sector(th, 12)];
    return zr < 1.2 && (Math.floor((th + 7) * 1.7) % 2 === 0);
  };
  solid(fig, 8, 0, 18.2, robeField, (s) => {
    if (s.z > 9.0 && s.z < 10.4 && !q.close) {
      // rope belt: two rows of twisted earth
      return { ramp: 'earth', i: s.z > 9.7 ? 4 : 3 };
    }
    if (el && trim(s)) return { ramp: 'hex', i: 4, e: 0.9 };
    const th = Math.atan2(s.f, s.r) + q.spin * 1.6 + (q.close ? s.z * 0.35 * q.close : 0);
    // all of it near-black violet: base step 1, broad folds down to step 0 near the hem, a lit
    // ridge or west flank at step 2
    const fold = Math.cos(th * 4 + 0.6);
    if (q.close) {
      // whirling shut: the folds wind into a spiral, a hot hem edge trailing the spin
      const band = Math.cos(Math.atan2(s.f, s.r) * 3 + s.z * 0.9 * q.close + q.spin * 3);
      if (q.close > 0.8 && s.z < hemBase + 1.0) return { ramp: 'hex', i: 3, e: 0.6 };
      return band < -0.3 ? { ramp: 'hex', i: 0 } : band > 0.45 ? { ramp: 'hex', i: 2 } : form(1, s);
    }
    if (s.z < 9) {
      // skirt: hex 1 with step-0 fold valleys and a few lit ridges
      if (fold < -0.5 && s.z < 7.5) return { ramp: 'hex', i: 0 };
      if (fold > 0.55 && s.z > 2.6 && s.n[0] < 0.3) return { ramp: 'hex', i: 2 };
      return form(1, s);
    }
    return form(1, s);
  }, robe);

  // rope belt knot and a dangling bone charm on a cord (front-left)
  if (!q.close) {
    const knot = at(-0.9, 2.1, 9.6);
    fig.sphere(knot, 0.7, { ramp: 'earth', i: 3 });
    const charmTop = [knot[0], knot[1] + 0.2, knot[2] - 0.6];
    const charm = [knot[0] - 0.3 - q.hemSway * 0.3, knot[1] + 0.6 + Math.max(0, q.lean) * 0.25, knot[2] - 2.6];
    fig.segment(charmTop, charm, { ramp: 'earth', i: 1 });
    fig.ellipsoid(charm, [0.9, 0.6, 1.1], bone(1));
  }

  // shoulder mantle: a broad tattered capelet over the robe that squares the shoulders off
  // (wider than the hero's), its own part so it edges darker
  const mantle = fig.parts++;
  const mC = at(0, -0.1, 0);
  solid(fig, 7, 13.0, 18.6, (r, f, z) => {
    const dr = r - (mC[0] + q.sway * (z / 18)), df = f - (lean(z + q.drop));
    const a = profile([[13, 5.0], [15, 4.8], [16.6, 3.9], [17.8, 2.3], [18.6, 1.1]], z);
    const b = profile([[13, 3.1], [15, 3.0], [16.6, 2.6], [17.8, 1.8], [18.6, 1.0]], z);
    const e = Math.hypot(dr / a, df / b) - 1;
    const th = Math.atan2(df, dr);
    const bot = 13.2 + MANTLE_T[sector(th, 8)] + (df > 0 ? 0.6 : 0);
    return Math.max(e * Math.min(a, b), bot - z);
  }, (s) => (el && s.z < 14.4 + MANTLE_T[sector(Math.atan2(s.f, s.r), 8)] && s.z > 12.8 ? { ramp: 'hex', i: 3, e: 0.5 } : cloth(1, s, { top: 0.45 })), mantle);
  const rimParts = new Set([mantle]);

  // elite: a tall stiff collar standing up behind the head
  if (el) {
    const cc = at(0, 0, 0);
    solid(fig, 5, 16, 22.4, (r, f, z) => {
      const dr = r - cc[0] - q.sway * (z / 18), df = f - lean(z + q.drop) + 0.4;
      const a = 3.0 + (z - 16) * 0.22, b = 2.4 + (z - 16) * 0.12;
      const e = Math.hypot(dr / a, df / b) - 1, inner = 0.82 - Math.hypot(dr / a, df / b);
      const top = 21 - Math.abs(dr) * 0.3 + (df < 0 ? 1.2 : 0);
      return Math.max(e * a, inner * a, z - top, -df - 3, df - 1.0);
    }, (s) => {
      const top = 21 - Math.abs(s.r) * 0.3 + (s.f < lean(s.z) - 0.4 ? 1.2 : 0);
      return s.z > top - 0.9 ? { ramp: 'hex', i: 4, e: 0.8 } : cloth(0, s);
    });
  }

  // the staff: a crooked shaft of dark wood with fixed kinks, a forked crook at its head
  // cradling a hex gem (elite: a bone crescent and a bigger gem). Its grip is the right hand.
  const St = q.staff, D = St.d;
  const along = (t) => [St.g[0] + D[0] * t, St.g[1] + D[1] * t, St.g[2] + D[2] * t];
  // a sideways axis across the shaft (for the kinks and the crook's prongs)
  const side0 = Math.abs(D[1]) < 0.9 ? norm([-D[2], 0, D[0]]) : [1, 0, 0];
  const KINKS = [[-1, 0], [-0.72, 0.35], [-0.42, -0.25], [-0.1, 0.2], [0.3, -0.3], [0.62, 0.25], [1, 0]];
  const pts = KINKS.map(([u, o]) => {
    const t = u < 0 ? u * St.lo : u * St.hi, p = along(t);
    return [p[0] + side0[0] * o, p[1] + side0[1] * o, Math.max(0.4, p[2] + side0[2] * o)];
  });
  const staff = fig.parts++;
  for (let k = 1; k < pts.length; k++) fig.limb(pts[k - 1], pts[k], k === 1 ? 0.5 : 0.58, 0.58, wood, staff);
  const top = pts[pts.length - 1];
  const head = (t, o) => [top[0] + D[0] * t + side0[0] * o, top[1] + D[1] * t + side0[1] * o, Math.max(0.5, top[2] + D[2] * t + side0[2] * o)];
  const gemR = el ? 1.6 : 1.3, gemAt = head(el ? 2.0 : 1.5, 0);
  const crook = fig.parts++;
  if (el) {
    // a bone crescent: two horns sweeping out and up around the gem, tips curling in
    for (const sd of [-1, 1]) {
      fig.limb(head(0.2, 0), head(1.4, sd * 2.0), 0.6, 0.55, bone(1), crook);
      fig.limb(head(1.4, sd * 2.0), head(3.4, sd * 2.4), 0.55, 0.45, bone(1), crook);
      fig.limb(head(3.4, sd * 2.4), head(4.6, sd * 1.3), 0.45, 0.3, (s) => ({ ramp: 'bone', i: s.n[2] > 0.3 ? 2 : 1 }), crook);
    }
    fig.sphere(head(0, 0), 0.95, bone(0), crook);   // a bone collar binding crescent to shaft
  } else {
    // a forked crook of the same wood, the two prongs curled around the gem
    for (const sd of [-1, 1]) {
      fig.limb(head(-0.2, 0), head(1.0, sd * 1.7), 0.5, 0.45, wood, crook);
      fig.limb(head(1.0, sd * 1.7), head(2.9, sd * 1.0), 0.45, 0.35, wood, crook);
    }
    fig.sphere(head(-0.4, 0), 0.75, { ramp: 'bone', i: 0 }, crook);   // a bone binding
  }
  const gm = q.gem;
  fig.sphere(gemAt, gemR, (s) => ({ ramp: 'hex', i: gm.hot && s.n[2] > 0.2 && s.n[0] < 0.35 ? Math.min(5, gm.i + 1) : gm.i, e: gm.e }));

  // arms: bell sleeves from broad shoulders; the right hand grips the staff, the free left
  // hand gestures (and in the cast, holds the orb)
  const sh = [at(-3.5, -0.1, 15.4), at(3.5, -0.1, 15.4)];
  const hands = [[q.free[0], q.free[1], up(q.free[2])], St.g];
  for (const k of [0, 1]) {
    const side = k ? 1 : -1;
    const hand = hands[k];
    const elbow = joint(sh[k], hand, 9.4, [side * 0.7, -0.5, -0.5]);
    const dir = [hand[0] - elbow[0], hand[1] - elbow[1], hand[2] - elbow[2]];
    const dl = Math.hypot(...dir) || 1;
    const cuff = [hand[0] - (dir[0] / dl) * 1.3, hand[1] - (dir[1] / dl) * 1.3, hand[2] - (dir[2] / dl) * 1.3];
    const sleeve = fig.parts++;
    rimParts.add(sleeve);
    fig.limb(sh[k], elbow, 1.05, 0.95, (s) => cloth(1, s, { top: 0.45 }), sleeve);
    fig.limb(elbow, cuff, 0.95, 1.3, (s) => (el && s.t > 0.8 ? { ramp: 'hex', i: 4, e: 0.7 } : cloth(s.t > 0.82 ? 0 : 1, s, { top: 0.45 })), sleeve);
    const handPart = fig.parts++;
    const lit = !k && q.orb;   // the free hand lit by its own orb
    fig.ellipsoid(hand, [1.0, 1.0, 1.05], lit ? { ramp: 'bone', i: 2 } : bone(1), handPart);
    if (k) continue;   // the grip: the palm wrapped over the shaft is enough
    const fd = q.freeFingers;
    const tip = [hand[0] + fd[0] * 2.2, hand[1] + fd[1] * 2.2, hand[2] + fd[2] * 2.2];
    fig.limb(hand, tip, 0.6, 0.45, lit ? { ramp: 'bone', i: 2 } : bone(1), handPart);
  }
  // the orb in the free hand: a small gathering mote in the windup, a 5 px blazing ball in the thrust
  if (q.orb) {
    const o = q.orb;
    fig.sphere([o.c[0], o.c[1], up(o.c[2])], o.r, (s) => ({ ramp: 'hex', i: (o.r > 2 ? Math.hypot(s.n[0], s.n[1]) < 0.45 : s.n[2] > 0.3 && s.n[0] < 0.3) ? 5 : Math.hypot(s.n[0], s.n[1]) > 0.93 ? 3 : 4, e: o.e }));
  }

  // the hood: a deep cowl with an asymmetric pointed peak that rises and droops to one side.
  // On facings that show the face, the opening frames a pale bone mask with two slanted
  // glowing slits (painted on the surface, so no holes).
  const hood = fig.parts++;
  rimParts.add(hood);
  const hc = at(q.hood[0], 0.8 + q.hood[1], 21.0 + q.hood[2]);
  const HR = [3.5, 3.4, 3.4];
  const face = fig.screen(hc[0], hc[1] + HR[1] * 0.9, hc[2] + 0.4);
  const fx = Math.round(face.x - 0.5), fy = Math.round(face.y - 0.5);
  const eye = el ? { ramp: 'hex', i: 5, e: 1 } : { ramp: 'hex', i: 4, e: 1 };
  const hoodPaint = (s) => {
    if (fig.F[1] > -0.25 && s.lf > 0.15) {
      const mr = s.y - fy + MASK_ROW0, row = MASK[mr], ch = row ? row[s.x - fx + 3] : undefined;
      if (ch === 'v') return { ramp: 'void', i: 0 };
      if (ch === 'm') return { ramp: 'bone', i: mr <= 2 ? 2 : 1 };
      if (ch === 'E') return eye;
    }
    return cloth(1, s, { top: 0.5, under: -0.5 });
  };
  fig.ellipsoid(hc, HR, hoodPaint, hood);
  // the peak: up a little behind the brow, then over and down to the staff side like a broken
  // cone, so wherever the staff stands nearer the viewer the cowl tip drops away below its gem
  const COWL = el ? [[0.3, -0.7, 2.4, 2.3, 1.7]] : [[0.3, -0.7, 2.5, 2.3, 1.7], [1.3, -1.1, 4.2, 1.4, 1.2], [2.7, -1.3, 4.9, 1.0, 0.9], [3.9, -1.2, 4.3, 0.7, 0.7], [4.6, -0.9, 3.3, 0.5, 0.5]];
  for (const [r, f, z, rr, rz] of COWL) fig.ellipsoid([hc[0] + r, hc[1] + f, hc[2] + z], [rr, rr, rz], (s) => cloth(1, s, { top: 0.4 }), hood);

  // elite: a crown of bone horns sweeping up and back from the hood
  if (el) {
    for (const side of [-1, 1]) {
      const base = [hc[0] + side * 2.0, hc[1] + 0.6, hc[2] + 2.0];
      const mid = [hc[0] + side * 3.3, hc[1] - 0.2, hc[2] + 4.0];
      const tip = [hc[0] + side * 3.6, hc[1] - 1.4, hc[2] + 6.4];
      const horn = fig.parts++;
      fig.limb(base, mid, 0.75, 0.55, bone(1), horn);
      fig.limb(mid, tip, 0.55, 0.3, (s) => ({ ramp: 'bone', i: s.t > 0.6 ? 2 : 1 }), horn);
    }
    // a small central spike on the brow
    fig.limb([hc[0], hc[1] + 1.6, hc[2] + 2.4], [hc[0], hc[1] + 1.4, hc[2] + 4.4], 0.6, 0.3, bone(1));
  }

  // the rim: cloth pixels of the hood, mantle and sleeves on the figure's top edge (nothing
  // above them) and, in the upper body, its west edge take a cool stone tone. It is a
  // selective outline facing the key light, and it keeps the dark robe off violet light.
  const Wd = fig.w, rim = [];
  const empty = (x, y) => x < 0 || y < 0 || x >= Wd || y >= fig.h || fig.part[y * Wd + x] < 0;
  for (let y = 0; y < fig.h; y++) for (let x = 0; x < Wd; x++) {
    const i = y * Wd + x;
    if (!rimParts.has(fig.part[i]) || fig.ramp[i] !== 'hex' || fig.em[i] || fig.idx[i] > CLOTH_MAX) continue;
    if (empty(x, y - 1) || (empty(x - 1, y) && empty(x - 1, y - 1) && fig.hz[i] > 13)) rim.push(i);
  }
  for (const i of rim) { fig.ramp[i] = RIM.ramp; fig.idx[i] = RIM.i; }

  return fig.finish({ shadow: { rx: 6, ry: 2.2, dy: 0 } });
}

registerArt({
  id: 'enemy.hexer',
  kind: 'actor',
  size: { w: W, h: H },
  anchor: { x: OX, y: OY },
  params: { facing: 0, frame: 0, moving: false, pose: 'walk', elite: false },
  poses: HEXER_POSES,
  variants: [
    ...Array.from({ length: FACINGS }, (_, f) => ({ facing: f, frame: 1, moving: true })),
    { facing: 1 }, { facing: 1, pose: 'cast', frame: 0 }, { facing: 1, pose: 'cast', frame: 1 },
    { facing: 1, pose: 'recover', frame: 0 }, { facing: 1, pose: 'recover', frame: 1 },
    { facing: 1, pose: 'blink', frame: 0 }, { facing: 1, pose: 'blink', frame: 1 }, { facing: 1, pose: 'hurt' },
    { facing: 0, elite: true, frame: 1, moving: true }, { facing: 1, elite: true, pose: 'cast', frame: 1 }, { facing: 3, elite: true, pose: 'cast', frame: 0 },
    // the staff from the back, where the hero usually sees a fleeing caster, and the thrust side-on
    { facing: 4, pose: 'cast', frame: 0 }, { facing: 4, pose: 'cast', frame: 1 }, { facing: 2, pose: 'cast', frame: 1 }, { facing: 4, pose: 'recover', frame: 1 },
  ],
  ref: 'refs/locked/enemy_hexer.png',
  refRect: (p) => [p.facing * 64, 0, 64, 128],
  notes: 'Placeholder until the hexer turnaround is locked. Match: the staff standing clear of the body with its gem the highest point, the cowl peak drooping to the staff side, the robe staying darker than the gem and orb, the stone rim on hood and shoulders, the windup (staff hoisted) against the thrust (staff level, orb out), and the staff dragging in recover.',
  bake,
});
