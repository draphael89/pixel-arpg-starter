import { registerArt } from '../../registry.js';
import { Figure, FACINGS } from '../creature.js';
import { hashInts } from '../../../engine/rng.js';

// The gnawer: a dog-sized plague rat that hunts in packs. Hunched and mangy, with a pale grey
// saddle down the spine and shoulders over dark brown flanks, a darker belly and legs, big
// ears, a long naked tail swept to one side and beady ember eyes. The grey back is what keeps
// it off the floor: the coat is bimodal in value (back two steps above any floor, flanks and
// legs below it), so it reads on slate and on cave dirt alike. Its tell: in the crouch and
// the dart the ears flare out flat, the eyes flash pale and the incisors bare (bone 2), the
// only time those bright pixels show. Elites are bigger and scarred, with a ridge of bristles
// down the spine and violet eyes. Painted with the creature kit (src/art/pieces/creature.js) like the
// skeleton: one pose description in the rat's own frame (right, forward, up) gives every
// facing. Follows the actor contract in skeleton.js.
//
// Gait: a trot, diagonal pairs (fore-left with hind-right, fore-right with hind-left). The
// four walk frames sample the cycle at 45, 135, 225 and 315 degrees, so frames 0/2 and 1/3
// are both full stride reversals; the lifted pair is always the one swinging forward.
// The game's poses: crouch -> 'windup' (frame 0 already a full crouch, frame 1 coiled tighter;
// a normal crouch shows frame 1 only for its last ticks), dart -> 'attack' (the bite lands in
// frame 0, so the jaws are open and the forepaws reach from frame 0), retreat -> walk.

export const GNAWER_POSES = { walk: 4, windup: 2, attack: 2, hurt: 1 };
const W = 72, H = 48, OX = 36, OY = 29;
const BASE_SCALE = 1.2;              // body ~18-20 px long, 9-10 px at the shoulder
const ELITE_SCALE = 1.18 * 1.15;     // on top of the base
/** the key light, upper left and slightly in front: [east, south, up] */
const KEY = (() => { const v = [-0.55, 0.35, 0.76], l = Math.hypot(...v); return v.map((c) => c / l); })();
const lit = (n) => n[0] * KEY[0] + n[1] * KEY[1] + n[2] * KEY[2];

/** smooth 3D value noise in [0, 1), for clustered fur patches in the rat's own frame */
function noise3(seed, x, y, z) {
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
  const sm = (t) => t * t * (3 - 2 * t);
  const tx = sm(x - x0), ty = sm(y - y0), tz = sm(z - z0);
  const v = (i, j, k) => hashInts(seed, x0 + i, y0 + j, z0 + k) / 4294967296;
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(v(0, 0, 0), v(1, 0, 0), tx), l(v(0, 1, 0), v(1, 1, 0), tx), ty),
    l(l(v(0, 0, 1), v(1, 0, 1), tx), l(v(0, 1, 1), v(1, 1, 1), tx), ty), tz);
}

/**
 * The pose in the rat's own frame, unscaled (the elite scale is applied when painting).
 * Torso: three overlapping ellipsoids (haunch, back, chest) under one part id.
 */
function pose(p) {
  const P = p.pose ?? 'walk', f = p.frame | 0;
  const q = {
    lift: 0,
    hip: [0, -3.1, 3.8], mid: [0, -0.4, 3.9], chest: [0, 2.3, 3.2],
    head: [0, 5.3, 3.5], pitch: 0, jaw: 0, ears: 0, spread: 0, sway: 0, squash: [1, 1, 1], tell: false,
    feet: { FL: [-1.4, 3.1, 0], FR: [1.4, 3.1, 0], HL: [-1.9, -2.7, 0], HR: [1.9, -2.7, 0] },
    tail: { sweep: 0.45, curl: 0.9, wave: 0, phase: 0, rise: 0, len: 9 },
  };
  if (P === 'walk') {
    if (p.moving) {
      const ph = ((f + 0.5) / 4) * Math.PI * 2, c = Math.cos(ph), s = Math.sin(ph);
      const st = 2.4, L = 1.6;
      const liftA = Math.max(0, -s) * L, liftB = Math.max(0, s) * L;
      // pair A: fore-left + hind-right; pair B: fore-right + hind-left
      q.feet.FL[1] += c * st; q.feet.FL[2] = liftA;
      q.feet.HR[1] += c * st; q.feet.HR[2] = liftA;
      q.feet.FR[1] -= c * st; q.feet.FR[2] = liftB;
      q.feet.HL[1] -= c * st; q.feet.HL[2] = liftB;
      // the spine snakes with the stride: shoulders swing toward the reaching foreleg
      q.sway = -c * 0.8;
      q.hip[2] += Math.abs(c) * -0.15; q.chest[2] += Math.abs(s) * 0.1;
      q.tail.wave = 1; q.tail.phase = ph;
    }
  } else if (P === 'windup') {
    // the crouch: haunches pulled back and pressed down, the body flattened and spread wide,
    // head thrust low and forward, ears flared out flat, teeth bared, tail raised stiff
    const k = f === 0 ? 0.85 : 1, t = f;   // t: frame 1 coils tighter
    q.hip = [0, -3.6 + 0.4 * t, 3.8 - 2.3 * k]; q.mid = [0, -0.7 + 0.2 * t, 3.9 - 1.7 * k]; q.chest = [0, 2.2, 3.2 - 1.3 * k - 0.2 * t];
    q.head = [0, 6.1 + 0.2 * t, 3.5 - 2.0 * k]; q.ears = 1; q.spread = 1.2; q.jaw = 0.55 + 0.2 * t; q.tell = true;
    q.squash = [1.12, 1.05, 0.8];
    q.feet = { FL: [-2.0, 4.8, 0], FR: [2.0, 4.8, 0], HL: [-2.6, -2.6 + 0.6 * t, 0], HR: [2.6, -2.6 + 0.6 * t, 0] };
    q.tail = { sweep: 0.06, curl: 0.12, wave: 0, phase: 0, rise: 3.0 + 1.0 * t, len: 9 };
  } else if (P === 'attack') {
    // the dart: one long low line from tail tip to open jaws, forepaws reaching past the
    // snout, hind legs kicked straight back, ears pinned flat
    const x = f === 0 ? 0 : 1;
    q.lift = 0.15 + 0.6 * x;
    q.hip = [0, -5.0 - 0.5 * x, 2.5]; q.mid = [0, 0.3, 2.8]; q.chest = [0, 4.4 + 0.8 * x, 2.6];
    q.head = [0, 8.0 + 1.0 * x, 2.7]; q.pitch = 0.15; q.jaw = 1.15; q.ears = 1; q.spread = 0.6; q.tell = true;
    q.squash = [0.92, 1.18, 0.8];
    q.feet = { FL: [-1.5, 10.8 + 1.2 * x, 0.3 - q.lift], FR: [1.5, 10.2 + 1.2 * x, 0.5 - q.lift], HL: [-1.9, -10.0 - 0.8 * x, 0.4], HR: [1.9, -9.4 - 0.8 * x, 0.2] };
    q.tail = { sweep: 0.06, curl: 0.1, wave: 0, phase: 0, rise: 0.5, len: 10 };
  } else if (P === 'hurt') {
    // recoil: rears back and curls, head thrown up, forepaws off the floor, tail wrapped round
    q.hip = [0, -2.4, 3.3]; q.mid = [0, -0.3, 4.4]; q.chest = [0, 1.4, 4.4];
    q.head = [0, 2.9, 6.1]; q.pitch = 0.6; q.jaw = 0.6; q.ears = 1;
    q.feet = { FL: [-1.4, 3.0, 2.2], FR: [1.4, 2.6, 1.6], HL: [-2.0, -1.8, 0], HR: [2.0, -1.8, 0] };
    q.tail = { sweep: 1.0, curl: 2.4, wave: 0, phase: 0, rise: 0, len: 10 };
  }
  return q;
}

/** fill empty pixels pinched between two pixels of one part (left/right or up/down) with that part, a shade darker; returns how many */
function closeGaps(fig, part) {
  const W = fig.w, fill = [];
  for (let y = 1; y < fig.h - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (fig.part[i] >= 0) continue;
    const pair = fig.part[i - 1] === part && fig.part[i + 1] === part ? [i - 1, i + 1] : fig.part[i - W] === part && fig.part[i + W] === part ? [i - W, i + W] : null;
    if (pair) fill.push([i, fig.depth[pair[0]] < fig.depth[pair[1]] ? pair[0] : pair[1]]);
  }
  for (const [i, j] of fill) {
    fig.part[i] = part; fig.depth[i] = fig.depth[j]; fig.ramp[i] = fig.ramp[j]; fig.idx[i] = Math.max(0, fig.idx[j] - 1);
    fig.em[i] = 0; fig.hz[i] = fig.hz[j]; fig.nx[i] = fig.nx[j]; fig.ny[i] = fig.ny[j];
  }
  return fill.length;
}

function bake(p, rng) {
  const k = BASE_SCALE * (p.elite ? ELITE_SCALE : 1);
  const q = pose(p);
  const fig = new Figure({ w: W, h: H, ox: OX, oy: OY, facing: p.facing, lift: q.lift * k });
  const seed = hashInts(0x6e617772, p.elite ? 7 : 3);   // a fixed coat per kind (stable across frames and facings)
  const S = (v) => [v[0] * k, v[1] * k, v[2] * k];
  const RIDE = 0.7;   // how far the belly rides above the paws, so the legs show
  const sway = (v, amt) => [v[0] + q.sway * amt, v[1], v[2] + RIDE];
  // the tell: in the crouch and dart the eyes flash pale (violet-white on the elite)
  const eye = q.tell ? (p.elite ? { ramp: 'hex', i: 5, e: 1 } : { ramp: 'bone', i: 2, e: 1 })
    : p.elite ? { ramp: 'hex', i: 4, e: 1 } : { ramp: 'ember', i: 3, e: 1 };   // beady orange until it flashes

  // ---- torso: haunch, back, chest under one part id, fur clustered in body coordinates
  const hip = sway(q.hip, -1), mid = sway(q.mid, 0), chest = sway(q.chest, 1);
  const sq = q.squash;
  const torso = [[hip, [2.9, 3.2, 2.9]], [mid, [2.6, 3.0, 2.8]], [chest, [2.2, 2.6, 2.3]]].map(([c, r]) => [c, r.map((v, a) => v * sq[a])]);
  const BODY = fig.parts++;
  const fur = (P, n) => {
    // P: the point in the rat's frame, unscaled, relative to the back's centre. One key light
    // across the whole body: the grey saddle on top, brown flanks turning dark toward the
    // lower right, the belly darkest.
    const up = n[2], L = lit(n);
    if (up < -0.35) return { ramp: 'earth', i: up < -0.75 ? 0 : 1 };   // dark belly
    // scars on the elite's haunch: two pale healed claw rakes
    if (p.elite && P[0] > 1.2) {
      const d = P[1] * 0.75 + P[2] + 1.0;
      if (P[1] < -1.2 && P[1] > -5.2 && (Math.abs(d) < 0.3 || Math.abs(d - 1.4) < 0.3)) return { ramp: 'earth', i: 4 };
    }
    // mange: matted clumps, read as clusters, never single pixels
    const m = noise3(seed, P[0] / 2.2, P[1] / 2.2, P[2] / 2.2);
    if (up > 0.5) {
      // the saddle: pale grey, brightest where the hunch and shoulders face the key light
      if (m > 0.76) return { ramp: 'stone', i: 3 };
      return { ramp: 'stone', i: L > 0.8 && P[1] > -4 ? 5 : 4 };
    }
    if (up > 0.2) return L > 0.6 ? { ramp: 'stone', i: 4 } : L > 0.35 ? { ramp: 'stone', i: 3 } : { ramp: 'earth', i: 1 };   // grey turns to dark brown
    if (m > 0.66) return { ramp: 'earth', i: 1 };
    return { ramp: 'earth', i: L > 0.2 ? 2 : 1 };
  };
  for (const [c, rad] of torso) {
    fig.ellipsoid(S(c), rad.map((v) => v * k), (s) => fur([c[0] + s.lr * rad[0] - mid[0], c[1] + s.lf * rad[1] - mid[1], c[2] + s.lz * rad[2] - mid[2]], s.n), BODY);
  }
  // ragged scruff tufts on the hunch and neck (same part: no seam)
  for (const [tf, tz, tr] of [[-1.6, 2.7, 0.9], [0.9, 2.6, 0.8], [2.6, 1.6, 0.75]]) {
    const c = [mid[0] + q.sway * tf * 0.2, mid[1] + tf * sq[1], mid[2] + (tz - (tf > 2 ? 0.6 : 0)) * sq[2] - (sq[2] < 1 ? 0.3 : 0)];
    fig.sphere(S(c), tr * k, (s) => (s.n[2] > 0.5 ? { ramp: 'stone', i: lit(s.n) > 0.85 ? 5 : 4 } : { ramp: 'stone', i: 3 }), BODY);
  }

  // ---- legs: dark fur, pale pink-tan paws
  const leg = (s) => ({ ramp: 'earth', i: s.n[2] < -0.4 || lit(s.n) < 0.1 ? 0 : 1 });
  const paw = (s) => ({ ramp: 'earth', i: s.n[2] < -0.4 ? 2 : 3 });
  for (const side of [-1, 1]) {
    // forelegs from the chest
    const fFoot = q.feet[side < 0 ? 'FL' : 'FR'];
    const sh = [chest[0] + side * 1.3, chest[1] + 0.5, chest[2] - 1.0];
    fig.limb(S(sh), S([fFoot[0], fFoot[1], fFoot[2] + 0.5]), 0.85 * k, 0.55 * k, leg);
    fig.ellipsoid(S([fFoot[0], fFoot[1] + 0.5, fFoot[2] + 0.45]), [0.65 * k, 0.95 * k, 0.5 * k], paw);
    // hind legs: a big thigh in the haunch, a hock, a long hind paw
    const hFoot = q.feet[side < 0 ? 'HL' : 'HR'];
    const hp = [hip[0] + side * 1.8, hip[1] + 0.3, hip[2] - 0.6];
    const hock = [hFoot[0], hFoot[1] - 1.0, hFoot[2] + 1.1];
    fig.limb(S(hp), S(hock), 1.15 * k, 0.65 * k, leg);
    fig.ellipsoid(S([hFoot[0], hFoot[1] + 0.2, hFoot[2] + 0.4]), [0.6 * k, 1.3 * k, 0.4 * k], paw);
  }

  let TAIL = -1;
  // ---- tail: naked, thick at the root, swept to one side and curling; it snakes with the walk
  {
    const n = 9, step = q.tail.len / n;
    let pos = [hip[0], hip[1] - 2.9, hip[2] - 0.6], ang = q.tail.sweep;
    const pts = [pos];
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      ang += (q.tail.curl / n) * (0.5 + u) + (q.tail.wave ? Math.sin(q.tail.phase - u * 2.4) * 0.32 * u : 0);
      const z0 = hip[2] - 0.6;
      const z = 0.55 + (z0 - 0.55) * Math.max(0, 1 - u / 0.4) ** 2 + q.tail.rise * u ** 0.8;
      pos = [pos[0] + Math.sin(ang) * step, pos[1] - Math.cos(ang) * step, z];
      pts.push(pos);
    }
    TAIL = fig.parts++;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      // naked pink-tan skin, lit along its top; one part, so no seams between the links
      const tailPaint = (s) => ({ ramp: 'earth', i: s.n[2] < -0.3 ? 2 : u < 0.15 || lit(s.n) < 0.35 ? 3 : 4 });
      fig.limb(S(pts[i]), S(pts[i + 1]), (0.8 - 0.4 * u) * k, (0.8 - 0.4 * (u + 1 / n)) * k, tailPaint, TAIL);
    }
  }

  // ---- head: a step lighter than the shoulders; a long tapering muzzle, a pink nose
  const head = sway(q.head, 1.4);
  const hz = head[2], hf = head[1], pitch = q.pitch;
  const snoutC = [head[0], hf + 1.9, hz - 0.5 + pitch * 1.2];
  const tipC = [head[0], hf + 3.1, hz - 0.7 + pitch * 2.0];
  const HEAD = fig.parts++;
  const eyes = [-1, 1].map((side) => S([head[0] + side * 1.12, hf + 1.05, hz + 0.55 + pitch * 0.3]));
  const eyePix = eyes.map((e) => { const sc = fig.screen(e[0], e[1], e[2]); return { x: Math.floor(sc.x), y: Math.floor(sc.y), p: e }; });
  const headRad = [1.9, 2.1, 1.75];
  fig.ellipsoid(S(head), headRad.map((v) => v * k), (s) => {
    if (fig.front) {
      const P = [(head[0] + s.lr * headRad[0]) * k, (hf + s.lf * headRad[1]) * k, (hz + s.lz * headRad[2]) * k];
      for (const e of eyePix) if (s.x === e.x && s.y === e.y && Math.hypot(P[0] - e.p[0], P[1] - e.p[1], P[2] - e.p[2]) < 0.9 * k) return eye;
    }
    if (s.n[2] < -0.4) return { ramp: 'earth', i: 1 };
    if (s.n[2] > 0.55) return { ramp: 'stone', i: 4 };   // the grey saddle runs up over the skull
    return { ramp: 'earth', i: lit(s.n) > 0.3 ? 2 : 1 };
  }, HEAD);
  // muzzle
  fig.ellipsoid(S(snoutC), [1.15 * k, 1.55 * k, 1.0 * k], (s) => ({ ramp: 'earth', i: s.n[2] < -0.4 ? 1 : s.lf > 0.55 ? 3 : 2 }), HEAD);
  fig.sphere(S(tipC), 0.5 * k, { ramp: 'blood', i: 1 }, HEAD);   // nose

  // jaw: a lower jaw that drops open, the dark mouth behind it, yellow incisors top and bottom
  const jaw = q.jaw;
  if (jaw > 0) {
    fig.ellipsoid(S([head[0], hf + 2.0, hz - 1.0 - jaw * 0.6 + pitch]), [0.85 * k, 1.3 * k, 0.75 * k], { ramp: 'blood', i: 0 });
  }
  const jawC = [head[0], hf + 2.0 - jaw * 0.3, hz - 1.3 - jaw * 1.3 + pitch * 0.8];
  fig.ellipsoid(S(jawC), [0.85 * k, 1.35 * k, 0.55 * k], (s) => ({ ramp: 'earth', i: s.n[2] < -0.3 ? 1 : 2 }));
  if (fig.front && (q.tell || jaw > 0.3)) {
    // bared incisors: bone 2 only in the tell (crouch, dart), dimmer when it flinches
    const tooth = { ramp: 'bone', i: q.tell ? 2 : 1 };
    for (const side of [-0.28, 0.28]) {
      const top = [head[0] + side, tipC[1] - 0.35, tipC[2] - 0.55];
      fig.segment(S(top), S([top[0], top[1] - 0.1, top[2] - 0.9 - jaw * 0.6]), tooth);
      if (jaw > 0.3) { const lo = [jawC[0] + side, jawC[1] + 1.2, jawC[2] + 0.2]; fig.segment(S(lo), S([lo[0], lo[1] + 0.2, lo[2] + 0.9]), tooth); }
    }
  }

  // ears: big, round and thin-skinned; up and cupped forward, or laid flat back on the skull
  const fl = q.ears;
  for (const side of [-1, 1]) {
    // the crouch and dart flare them out sideways and flat (q.spread), widening the head's silhouette
    const c = [head[0] + side * (2.0 + 0.2 * fl + q.spread), hf - 0.7 - 0.6 * fl, hz + 2.1 - 1.3 * fl - 0.3 * q.spread + pitch * 0.4];
    const rad = [1.4 + 0.5 * q.spread, 1.0 + 0.3 * fl, 1.5 - 0.7 * fl];
    fig.ellipsoid(S(c), rad.map((v) => v * k), (s) => {
      if (p.elite && side < 0 && s.lz > 0.45 && s.lr < -0.1) return null;   // a torn notch
      if (fig.front && Math.abs(fig.F[0]) > 0.6 && s.lf > 0.3 && Math.hypot(s.lr + side * 0.1, s.lz + 0.1) < 0.5 && fl < 0.5) return { ramp: 'blood', i: 1 };
      return s.n[2] < -0.2 ? { ramp: 'earth', i: 2 } : Math.hypot(s.lr, s.lz) > 0.85 ? { ramp: 'earth', i: 3 } : { ramp: 'earth', i: 4 };
    });
  }

  // ---- elite: a ridge of dark bristles down the spine
  if (p.elite) {
    const topZ = (f) => Math.max(...torso.map(([c, r]) => (Math.abs(f - c[1]) < r[1] ? c[2] + r[2] * Math.sqrt(1 - ((f - c[1]) / r[1]) ** 2) : -9)));
    for (let i = 0; i < 6; i++) {
      const f = chest[1] + 0.6 - i * 1.25, z = topZ(f), r = q.sway * (f / 4);
      fig.segment(S([r, f, z - 0.4]), S([r, f - 0.7, z + 1.1 + (i % 2) * 0.4]), { ramp: 'stone', i: i % 2 ? 1 : 2 });
    }
  }

  // where the curled tail folds back on itself it leaves 1 px holes the outline would fill
  // black (dark lines across the tail); close them with the tail's own shadow tone instead
  for (let pass = 0; pass < 3 && closeGaps(fig, TAIL); pass++);

  // shadow: long along the body, so wide from the side and deep from front or back
  const F = fig.F;
  const half = 6.5 * k;
  return fig.finish({ shadow: { rx: Math.max(3.2 * k, Math.abs(F[0]) * half), ry: Math.max(1.6, Math.abs(F[1]) * half * 0.55 * 0.8) } });
}

registerArt({
  id: 'enemy.gnawer',
  kind: 'actor',
  size: { w: W, h: H },
  anchor: { x: OX, y: OY },
  params: { facing: 0, frame: 0, moving: false, pose: 'walk', elite: false },
  poses: GNAWER_POSES,
  variants: [
    ...Array.from({ length: FACINGS }, (_, f) => ({ facing: f, frame: 1, moving: true })),
    { facing: 1, pose: 'windup', frame: 0 }, { facing: 1, pose: 'windup', frame: 1 },
    { facing: 1, pose: 'attack', frame: 0 }, { facing: 1, pose: 'attack', frame: 1 }, { facing: 1, pose: 'hurt' },
    { facing: 2, pose: 'windup', frame: 1 }, { facing: 2, pose: 'attack', frame: 1 },
    { facing: 0, elite: true, frame: 1, moving: true }, { facing: 2, elite: true, frame: 0, moving: true }, { facing: 3, elite: true, pose: 'attack', frame: 1 },
  ],
  ref: 'refs/locked/enemy_gnawer.png',
  refRect: (p) => [p.facing * 64, 0, 64, 64],
  notes: 'Placeholder until the gnawer turnaround is locked. Match: the hunch (haunch higher than the shoulders), ear size against the head, muzzle length, how far the tail sweeps to the side, the pale grey saddle over dark flanks and belly (it must sit a value step off slate and cave dirt), and that the crouch reads as coiled (ears flared, tail up, eyes and fangs flashing) and the lunge as stretched long and low.',
  bake,
});
