// Copied from pixel-arpg-starter/src/art/pieces/creature.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// A small 3D kit for painting creatures: every part is an ellipsoid, a chain of spheres or a
// thin segment placed in the creature's own frame (right, forward, up), ray-cast into a
// z-buffer through the game's three-quarter projection. One pose description gives every
// facing, exact heights and normals for the lighting, correct overlaps (an arm in front of
// or behind the body, per facing) and a darker edge where one part passes in front of
// another, so parts stay separate without black interior lines.
//
// Projection, shared with hero.figure: screen x = ox + ground x, screen y = oy + ground y *
// GROUND_Y - z. Ground x points east, ground y south (toward the viewer), z up. A pixel's
// ray runs (0, 1, GROUND_Y) in (x, y, z), so along a ray the larger y is nearer the viewer.
// DOM-free: runs in the page, the bake worker and Node.

import { PixelBuf } from './pixelbuf.js';
import { RAMPS, rampAt } from './palette.js';

export const GROUND_Y = 0.55;
export const FACINGS = 8;

/** facing (0 = south, counter-clockwise on screen: 2 = east, 4 = north, 6 = west) -> forward and right in ground space */
export function facingAxes(facing) {
  const a = (((facing % FACINGS) + FACINGS) % FACINGS) * (Math.PI / 4);
  const F = [Math.sin(a), Math.cos(a)];
  return { F, R: [-F[1], F[0]] };
}

/**
 * A spec a part's paint callback returns: a palette ramp and step, plus optional emissive.
 * @typedef {{ ramp: string, i: number, e?: number }} PartSpec
 * @typedef {{ lr: number, lf: number, lz: number, n: number[], z: number, t: number, x: number, y: number }} Surface
 *   lr, lf, lz: the hit point on the part in its own unit coordinates (-1..1 across right,
 *   forward, up; for limbs lr/lf/lz describe the sphere at t). n: world normal [east, south,
 *   up]. z: height above the floor. t: 0..1 along a limb or segment. x, y: the pixel.
 * @typedef {PartSpec | ((s: Surface) => PartSpec | null)} PartPaint
 */

const SEP = 1.2;   // depth gap (along the view ray, px) at which a nearer part darkens the edge behind it

export class Figure {
  /**
   * @param {{ w: number, h: number, ox: number, oy: number, facing: number, lift?: number }} o
   *   ox, oy: where the feet point (local origin at z = 0) lands in the buffer. lift raises
   *   the whole figure (a hop or a bob) without moving its shadow.
   */
  constructor(o) {
    this.w = o.w; this.h = o.h; this.ox = o.ox; this.oy = o.oy; this.lift = o.lift ?? 0;
    const { F, R } = facingAxes(o.facing);
    this.F = F; this.R = R; this.facing = o.facing;
    /** facing toward the viewer (south half): show faces, eyes, chest details */
    this.front = F[1] > -0.2;
    const n = this.w * this.h;
    this.depth = new Float32Array(n).fill(-Infinity);
    this.part = new Int16Array(n).fill(-1);
    this.ramp = new Array(n);
    this.idx = new Int8Array(n);
    this.em = new Float32Array(n);
    this.hz = new Float32Array(n);
    this.nx = new Float32Array(n);
    this.ny = new Float32Array(n);
    this.parts = 0;
  }

  /** local (right, forward, up) -> ground [x, y, z] */
  g(r, f, z) { return [this.R[0] * r + this.F[0] * f, this.R[1] * r + this.F[1] * f, z + this.lift]; }
  /** local -> screen pixel (fractional) */
  screen(r, f, z) { const [x, y, zz] = this.g(r, f, z); return { x: this.ox + x, y: this.oy + y * GROUND_Y - zz, depth: y }; }

  _write(px, py, s, spec, z, n, part) {
    if (!spec || px < 0 || py < 0 || px >= this.w || py >= this.h) return;
    const i = py * this.w + px;
    if (s <= this.depth[i]) return;
    this.depth[i] = s; this.part[i] = part; this.ramp[i] = spec.ramp; this.idx[i] = spec.i; this.em[i] = spec.e ?? 0;
    this.hz[i] = Math.max(0, z); this.nx[i] = n[0]; this.ny[i] = n[1];
  }

  /**
   * Ellipsoid centred at local c = [r, f, z] with radii [right, forward, up], axes along the
   * figure's frame. Returns its part id.
   * @param {number[]} c @param {number[]} rad @param {PartPaint} paint @param {number} [part]
   */
  ellipsoid(c, rad, paint, part = this.parts++) {
    const [cx, cy, cz] = this.g(c[0], c[1], c[2]);
    const [ra, rb, rz] = rad, R = this.R, F = this.F;
    const reach = Math.max(ra, rb);
    const x0 = Math.floor(this.ox + cx - reach - 1), x1 = Math.ceil(this.ox + cx + reach + 1);
    const y0 = Math.floor(this.oy + cy * GROUND_Y - cz - rz - reach), y1 = Math.ceil(this.oy + cy * GROUND_Y - cz + rz + reach);
    // ray: (gx, s, GROUND_Y * s - Y) with Y = py + 0.5 - oy
    const DR = R[1] / ra, DF = F[1] / rb, DZ = GROUND_Y / rz;   // ray direction in unit coordinates (D = (0, 1, GROUND_Y))
    const a = DR * DR + DF * DF + DZ * DZ;
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const gx = px + 0.5 - this.ox, Y = py + 0.5 - this.oy;
      const q0 = [gx - cx, -cy, -Y - cz];
      const L0r = (q0[0] * R[0] + q0[1] * R[1]) / ra, L0f = (q0[0] * F[0] + q0[1] * F[1]) / rb, L0z = q0[2] / rz;
      const b = 2 * (L0r * DR + L0f * DF + L0z * DZ), cc = L0r * L0r + L0f * L0f + L0z * L0z - 1;
      const disc = b * b - 4 * a * cc;
      if (disc < 0) continue;
      const s = (-b + Math.sqrt(disc)) / (2 * a);
      const lr = L0r + s * DR, lf = L0f + s * DF, lz = L0z + s * DZ;
      // gradient in local axes -> world
      const gr = lr / ra, gf = lf / rb, gz = lz / rz;
      let nx = R[0] * gr + F[0] * gf, ny = R[1] * gr + F[1] * gf, nz = gz;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      const z = GROUND_Y * s - Y;
      const spec = typeof paint === 'function' ? paint({ lr, lf, lz, n: [nx, ny, nz], z, t: 0.5, x: px, y: py }) : paint;
      this._write(px, py, s, spec, z, [nx, ny], part);
    }
    return part;
  }

  sphere(c, r, paint, part) { return this.ellipsoid(c, [r, r, r], paint, part); }

  /**
   * A limb: spheres swept from a to b, radius ra at a to rb at b. One part id for the whole limb.
   * @param {number[]} a @param {number[]} b @param {number} ra @param {number} rb @param {PartPaint} paint @param {number} [part]
   */
  limb(a, b, ra, rb, paint, part = this.parts++) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(2, Math.ceil(len / 0.35));
    for (let k = 0; k <= n; k++) {
      const t = k / n, r = ra + (rb - ra) * t;
      const c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const p = typeof paint === 'function' ? (s) => paint({ ...s, t }) : paint;
      this.ellipsoid(c, [r, r, r], p, part);
    }
    return part;
  }

  /**
   * A 1 px line in 3D (a blade, a shaft, a bone), depth-tested. Normal faces up-and-toward
   * the viewer unless the paint returns its own.
   * @param {number[]} a @param {number[]} b @param {PartPaint} paint @param {number} [part]
   */
  segment(a, b, paint, part = this.parts++) {
    const A = this.screen(a[0], a[1], a[2]), B = this.screen(b[0], b[1], b[2]);
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(B.x - A.x), Math.abs(B.y - A.y)) * 2));
    let last = '';
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const x = Math.floor(A.x + (B.x - A.x) * t), y = Math.floor(A.y + (B.y - A.y) * t);
      const key = `${x},${y}`;
      if (key === last) continue;
      last = key;
      const z = a[2] + (b[2] - a[2]) * t + this.lift, depth = A.depth + (B.depth - A.depth) * t;
      // along the ray the depth parameter s equals the ground y; nudge thin things forward a little
      const spec = typeof paint === 'function' ? paint({ lr: 0, lf: 0, lz: 0, n: [0, 0.5, 0.86], z, t, x, y }) : paint;
      this._write(x, y, depth + 0.6, spec, z, [0, 0.35], part);
    }
    return part;
  }

  /**
   * Bake the z-buffer into a PixelBuf: a darker shade where a part sits behind a nearer one,
   * the outline, and a ground shadow under the feet (on empty pixels only, so it never
   * covers the figure and gets no outline).
   * @param {{ outline?: boolean, shadow?: { rx: number, ry: number, dx?: number, dy?: number } | null, sep?: boolean }} [o]
   */
  finish(o = {}) {
    const b = new PixelBuf(this.w, this.h), W = this.w;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (this.part[i] < 0) continue;
      let k = this.idx[i];
      if (o.sep !== false && !this.em[i]) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= this.h) continue;
          const j = yy * W + xx;
          if (this.part[j] >= 0 && this.part[j] !== this.part[i] && this.depth[j] > this.depth[i] + SEP) { k -= 1; break; }
        }
      }
      const r = RAMPS[this.ramp[i]];
      b.put(x, y, { c: r ? r[Math.max(0, Math.min(r.length - 1, k))] : rampAt('void', 0), h: this.hz[i], e: this.em[i], n: [this.nx[i], this.ny[i]] });
    }
    if (o.outline !== false) b.outline(rampAt('void', 0));
    const sh = o.shadow === undefined ? { rx: 6, ry: 2 } : o.shadow;
    if (sh) {
      const cx = this.ox + (sh.dx ?? 0), cy = this.oy + 1 + (sh.dy ?? 0);
      for (let y = Math.floor(cy - sh.ry - 1); y <= Math.ceil(cy + sh.ry + 1); y++) for (let x = Math.floor(cx - sh.rx - 1); x <= Math.ceil(cx + sh.rx + 1); x++) {
        const dx = (x + 0.5 - cx) / sh.rx, dy = (y + 0.5 - cy) / sh.ry;
        if (dx * dx + dy * dy <= 1 && !b.covered(x, y)) b.put(x, y, { c: rampAt('stone', 0), h: 0, n: [0, 0] });
      }
    }
    return b;
  }
}

/** Shade a material by its surface: top-lit steps up, undersides step down (ambient occlusion, not the key light). */
export function shade(ramp, base, s, o = {}) {
  let i = base;
  if (s.n[2] > (o.top ?? 0.55)) i += 1;
  if (s.n[2] < (o.under ?? -0.45)) i -= 1;
  return { ramp, i, e: o.e };
}

/**
 * The walk cycle every biped shares (hero.figure's): frame 0 right foot forward, 1 left foot
 * lifted as it swings through, 2 left forward, 3 right lifted. The lifted foot is always the
 * one swinging forward. `stride` is the foot's forward reach, `lift` its raise.
 */
export function walkCycle(frame, moving, stride = 2.4, lift = 1.6) {
  if (!moving) return { swing: 0, bob: 0, lift: () => 0, phase: 0 };
  const phase = (frame / 4) * Math.PI * 2, s = Math.sin(phase);
  return { swing: Math.cos(phase) * stride, bob: Math.abs(s) * 0.8, lift: (side) => Math.max(0, -side * s) * lift, phase };
}

/** a bent leg or arm: the middle joint pushed out along `bend` (local vector) by enough to keep the limb's length */
export function joint(a, b, len, bend) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, mz = (a[2] + b[2]) / 2;
  const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const out = Math.sqrt(Math.max(0, (len / 2) ** 2 - (d / 2) ** 2));
  const bl = Math.hypot(bend[0], bend[1], bend[2]) || 1;
  return [mx + (bend[0] / bl) * out, my + (bend[1] / bl) * out, mz + (bend[2] / bl) * out];
}
