// Combat effects: particles, slash trails, telegraph rings, damage numbers, short-lived
// lights and screen shake. Everything advances in update() (inside the fixed tick, from the
// sim's seeded rng), and paint() only draws the current state, so a seed and a script give
// the same frames every time. DOM-free.

import { RAMPS, rampAt } from '../engine/palette.js';
import { rand01 } from '../engine/rng.js';
import { GROUND_Y } from '../art/pieces/creature.js';
import { laneSide } from './physics.js';
import { drawText, textWidth } from './font.js';

const step = (ramp, i) => { const r = RAMPS[ramp]; return r[Math.max(0, Math.min(r.length - 1, Math.round(i)))]; };

/**
 * @typedef {{ x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, max: number,
 *   ramp: string, i0: number, i1: number, e: number, g: number, drag: number, stain: boolean, size: number, bounce: number, streak: number }} Particle
 *   streak: draw a line this many ticks of travel long behind the particle (a spark streak), 0 for a dot
 */

/** @param {ReturnType<typeof import('../engine/rng.js').createRng>} rng @param {number} seed */
export function createFx(rng, seed) {
  const fx = {
    /** @type {Particle[]} */ particles: [],
    numbers: [], lights: [], slashes: [], rings: [], impacts: [], crosses: [], glints: [],
    /** a directional camera push (a swing leans the view into it, a hit knocks it back), decaying */
    kick: { x: 0, y: 0 },
    /** floor stains waiting to be painted into the layer: { x, y, c } */
    stains: [],
    trauma: 0, shake: { x: 0, y: 0 }, tick: 0,

    clear() { fx.particles.length = 0; fx.numbers.length = 0; fx.lights.length = 0; fx.slashes.length = 0; fx.rings.length = 0; fx.impacts.length = 0; fx.crosses.length = 0; fx.glints.length = 0; fx.stains.length = 0; fx.trauma = 0; fx.shake.x = fx.shake.y = 0; fx.kick.x = fx.kick.y = 0; },

    /** a heavy impact: a ring that bursts out from the hit and fades through the ramp (kills, crits, finishers) */
    impact(x, y, z, o = {}) { fx.impacts.push({ x, y, z, t: 0, dur: o.dur ?? 6, r: o.r ?? 9, ramp: o.ramp ?? 'ember', hi: o.hi ?? 6, core: o.core ?? null }); },
    /** a light hit: a short slash-cross along the blow's direction, gone in a few ticks */
    cross(x, y, z, ang, o = {}) { fx.crosses.push({ x, y, z, ang, t: 0, dur: o.dur ?? 4, len: o.len ?? 6, ramp: o.ramp ?? 'arcane', hi: o.hi ?? 5 }); },
    /** a tell: a four-point star that blooms and fades (an enemy's weapon about to strike) */
    glint(x, y, z, o = {}) { fx.glints.push({ x, y, z, t: 0, dur: o.dur ?? 9, size: o.size ?? 4, ramp: o.ramp ?? 'blood', hi: o.hi ?? 2 }); },
    /** push the camera `px` pixels toward angle `ang` */
    push(ang, px) { fx.kick.x += Math.cos(ang) * px; fx.kick.y += Math.sin(ang) * px * 0.7; },

    /**
     * A burst of particles from (x, y) at height z.
     * @param {{ n: number, ramp: string, i: [number, number], fade?: number, speed?: [number, number], up?: [number, number],
     *   life?: [number, number], e?: number, g?: number, drag?: number, stain?: boolean, ang?: number, spread?: number, size?: number, bounce?: number, streak?: number }} o
     *   i: the ramp steps to pick from; fade: steps lost over the particle's life; ang/spread: a cone (radians) instead of all directions;
     *   streak: draw each particle as a line streak, ticks of travel long
     */
    burst(x, y, z, o) {
      for (let k = 0; k < o.n; k++) {
        const a = o.ang === undefined ? rng.range(0, Math.PI * 2) : o.ang + rng.range(-(o.spread ?? 0.8), o.spread ?? 0.8);
        const sp = rng.range(...(o.speed ?? [0.6, 2]));
        const life = rng.int(...(o.life ?? [14, 26]));
        const i0 = rng.range(o.i[0], o.i[1] + 0.99);
        fx.particles.push({
          x, y, z, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * GROUND_Y, vz: rng.range(...(o.up ?? [0.6, 2.2])),
          life, max: life, ramp: o.ramp, i0, i1: i0 - (o.fade ?? 0), e: o.e ?? 0, g: o.g ?? 0.16, drag: o.drag ?? 0.94,
          stain: !!o.stain, size: o.size ?? 1, bounce: o.bounce ?? 0.35, streak: o.streak ?? 0,
        });
      }
    },

    /** a damage or status number rising from (x, y, z). kind: hit | crit | player | heal | block | info */
    number(x, y, z, text, kind = 'hit') {
      // above the health bar, nudged sideways so a burst of hits doesn't stack into one smudge
      fx.numbers.push({ x: x + rng.range(-2, 2), y, z: z + 11, vz: kind === 'crit' ? 1.5 : 1.1, text: String(text), kind, life: kind === 'crit' ? 46 : 36, max: kind === 'crit' ? 46 : 36 });
    },

    /** a light that fades out over `life` ticks */
    light(x, y, z, radius, color, intensity, life) { fx.lights.push({ x, y, z, radius, color, intensity, life, max: life, flicker: 0 }); },

    /**
     * A weapon trail: an arc around (x, y) at height z from angle `from` to `to` (ground
     * angles, 0 = east), swept over `dur` ticks, lingering `linger` more.
     */
    slash(o) { fx.slashes.push({ linger: 4, width: 3, t: 0, ...o }); },

    /** a telegraph on the floor: an ellipse of radius r that fills as `p` (0..1) rises; the owner updates p and ends it */
    ring(o) { const r = { t: 0, p: 0, done: false, ...o }; fx.rings.push(r); return r; },

    addTrauma(t) { fx.trauma = Math.min(1, fx.trauma + t); },

    /** advance one tick. `frozen` (hitstop) holds particles and trails but lets the shake run */
    update(frozen = false) {
      fx.tick++;
      fx.trauma = Math.max(0, fx.trauma - 0.022);
      const m = 6 * fx.trauma * fx.trauma;
      fx.kick.x *= 0.72; fx.kick.y *= 0.72;
      fx.shake.x = Math.round(m * (rand01(seed, fx.tick, 1) * 2 - 1) + fx.kick.x);
      fx.shake.y = Math.round(m * (rand01(seed, fx.tick, 2) * 2 - 1) + fx.kick.y);
      for (const l of fx.lights) l.life--;
      fx.lights = fx.lights.filter((l) => l.life > 0);
      if (frozen) return;
      for (const p of fx.particles) {
        p.vz -= p.g; p.x += p.vx; p.y += p.vy; p.z += p.vz;
        p.vx *= p.drag; p.vy *= p.drag;
        if (p.z <= 0) {
          p.z = 0;
          if (p.stain) { fx.stains.push({ x: Math.round(p.x), y: Math.round(p.y), c: step(p.ramp, Math.min(p.i0, 1)) }); p.life = 0; continue; }
          p.vz = -p.vz * p.bounce; p.vx *= 0.55; p.vy *= 0.55;
        }
        p.life--;
      }
      fx.particles = fx.particles.filter((p) => p.life > 0);
      for (const n of fx.numbers) { n.z += n.vz; n.vz = Math.max(0, n.vz - 0.07); n.life--; }
      fx.numbers = fx.numbers.filter((n) => n.life > 0);
      for (const s of fx.slashes) s.t++;
      fx.slashes = fx.slashes.filter((s) => s.t <= s.dur + s.linger);
      for (const r of fx.rings) { r.t++; if (r.ttl !== undefined && r.t >= r.ttl) r.done = true; }
      for (const k of fx.impacts) k.t++;
      fx.impacts = fx.impacts.filter((k) => k.t <= k.dur);
      for (const k of fx.crosses) k.t++;
      fx.crosses = fx.crosses.filter((k) => k.t <= k.dur);
      for (const k of fx.glints) k.t++;
      fx.glints = fx.glints.filter((k) => k.t <= k.dur);
      fx.rings = fx.rings.filter((r) => !r.done);
    },

    /** lights for the renderer */
    activeLights() {
      return fx.lights.map((l) => ({ x: l.x, y: l.y, z: l.z, radius: l.radius, color: l.color, intensity: l.intensity * (l.life / l.max), flicker: 0 }));
    },

    /**
     * Draw into two view-sized buffers whose top-left sits at `cam`: `ground` goes under the
     * sprites (rings, resting debris), `air` over them (sparks, trails).
     * @param {import('../engine/pixelbuf.js').PixelBuf} ground @param {import('../engine/pixelbuf.js').PixelBuf} air
     */
    paint(ground, air, cam) {
      ground.color.fill(0); air.color.fill(0);
      const put = (buf, x, y, c, h, e) => { x = Math.round(x - cam.x); y = Math.round(y - cam.y); if (x >= 0 && y >= 0 && x < buf.w && y < buf.h) buf.put(x, y, { c, h, e, n: [0, 0] }); };
      for (const r of fx.rings) {
        const rad = r.r, n = Math.max(24, Math.round(rad * 5));
        const pulse = r.steady ? 0 : (r.t >> 2) & 1;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          if (r.lane) break;
          // an arc ring draws only the sector it threatens: dashed at first, solid once the strike is near
          if (r.half !== undefined) { const d = Math.atan2(Math.sin(a - r.ang), Math.cos(a - r.ang)); if (Math.abs(d) > r.half || ((k & 1) && (r.p ?? 0) < 0.6)) continue; }
          put(ground, r.x + Math.cos(a) * rad, r.y + Math.sin(a) * rad * GROUND_Y, step(r.ramp, r.i + pulse), 0, r.e ?? 0.6);
          if (r.p > 0 && k % 2 === 0) put(ground, r.x + Math.cos(a) * rad * r.p, r.y + Math.sin(a) * rad * r.p * GROUND_Y, step(r.ramp, r.i - 1), 0, (r.e ?? 0.6) * 0.8);
        }
      }
      for (const r of fx.rings) {
        if (!r.lane || !r.geo) continue;
        // a charge lane: two rails at the lane's own half-width either side of the path the charge
        // will run (src/game/physics.js), in plain world pixels like the movement itself, so a foot
        // inside the rails is hit and a foot outside is not. Dashed at first, solid as it nears;
        // once the charge runs, only the stretch still ahead of the body is drawn
        const L = r.geo, c0 = Math.cos(L.ang), s0 = Math.sin(L.ang);
        for (let q = Math.max(2, Math.ceil(r.from ?? 0)); q <= L.len; q += 1) {
          if (((q >> 1) & 1) && (r.p ?? 0) < 0.6) continue;
          const lit = q / L.len <= (r.p ?? 0) + 0.15, c = step(r.ramp, r.i + (lit ? 1 : 0)), side = laneSide(L, q);
          for (const k of [-1, 1]) {
            const off = side + k * L.w;
            put(ground, L.x + c0 * q - s0 * off, L.y + s0 * q + c0 * off, c, 0, (r.e ?? 0.4) * (lit ? 1.4 : 1));
          }
        }
      }
      for (const p of fx.particles) {
        const t = 1 - p.life / p.max, c = step(p.ramp, p.i0 + (p.i1 - p.i0) * t);
        const buf = p.z > 0.5 ? air : ground;
        if (p.streak && p.z > 0.5) {
          // a spark streak: a line back along its travel, brightest at the head, shrinking as it dies
          const L = p.streak * (1 - t * 0.7), n = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vy - p.vz) * L));
          for (let k = 0; k <= n; k++) {
            const u = k / n, cc = u < 0.34 ? c : step(p.ramp, p.i0 + (p.i1 - p.i0) * t - 1 - (u > 0.7 ? 1 : 0));
            put(buf, p.x - p.vx * L * u, p.y - p.z - (p.vy - p.vz) * L * u, cc, p.z, p.e * (1 - u * 0.5));
          }
          continue;
        }
        for (let dy = 0; dy < p.size; dy++) for (let dx = 0; dx < p.size; dx++) put(buf, p.x + dx, p.y - p.z + dy, c, p.z, p.e * (1 - t * 0.6));
      }
      for (const k of fx.crosses) {
        // two short strokes, one along the blow and one across it, white-hot then cooling
        const u = k.t / k.dur, len = k.len * (0.6 + 0.4 * Math.min(1, k.t / 2)), c = step(k.ramp, k.hi - Math.round(u * 2));
        for (const da of [Math.PI / 4, -Math.PI / 4]) {
          const a = k.ang + da, cx = Math.cos(a), cy = Math.sin(a) * 0.8;
          for (let q = -len; q <= len; q += 0.5) {
            const edge = Math.abs(q) > len * 0.6;
            if (u > 0.5 && edge) continue;
            put(air, k.x + cx * q, k.y - k.z + cy * q, k.t === 0 && !edge ? rampAt('bone', 2) : c, k.z, 1);
          }
        }
      }
      for (const g of fx.glints) {
        // bloom for the first third, hold, then shrink to a point
        const u = g.t / g.dur, arm = Math.round(g.size * (u < 0.33 ? u / 0.33 : u < 0.7 ? 1 : (1 - u) / 0.3));
        put(air, g.x, g.y - g.z, rampAt('bone', 2), g.z, 1);
        for (let q = 1; q <= arm; q++) {
          const c = q <= 1 ? rampAt('bone', 2) : step(g.ramp, g.hi - (q > arm - 1 ? 1 : 0));
          put(air, g.x + q, g.y - g.z, c, g.z, 1); put(air, g.x - q, g.y - g.z, c, g.z, 1);
          put(air, g.x, g.y - g.z + q, c, g.z, 1); put(air, g.x, g.y - g.z - q, c, g.z, 1);
        }
        if (arm >= 3) for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) put(air, g.x + dx, g.y - g.z + dy, step(g.ramp, g.hi), g.z, 1);
      }
      for (const k of fx.impacts) {
        // a ring that expands and thins: solid white-hot on the first tick, broken and cooler after
        const u = k.t / k.dur, rad = 2 + (k.r - 2) * Math.sqrt(u), n = Math.max(10, Math.round(rad * 6));
        const c = step(k.ramp, k.hi - Math.round(u * 3));
        if (k.t === 0) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (i * i + j * j <= 5) put(air, k.x + i, k.y - k.z + j, k.core ?? step(k.ramp, k.hi), k.z, 1);
        for (let q = 0; q < n; q++) {
          if (u > 0.5 && q % 3 === 0) continue;
          const a = (q / n) * Math.PI * 2;
          put(air, k.x + Math.cos(a) * rad, k.y - k.z + Math.sin(a) * rad * 0.8, c, k.z, 1);
        }
      }
      for (const s of fx.slashes) {
        const head = Math.min(1, s.t / s.dur), tail = Math.max(0, Math.min(1, (s.t - s.dur * 0.55) / (s.dur * 0.45 + s.linger)));
        if (head <= tail) continue;
        const span = Math.abs(s.to - s.from) * s.r, n = Math.max(8, Math.ceil(span * 1.6));
        for (let k = 0; k <= n; k++) {
          const u = tail + (head - tail) * (k / n), a = s.from + (s.to - s.from) * u;
          const near = (k / n);   // 0 at the tail, 1 at the head
          const w = Math.max(1, Math.round(s.width * (0.35 + 0.65 * near)));
          for (let j = 0; j < w; j++) {
            const rr = s.r - j * 0.9;
            // the outer rim at the head burns the edge colour (white-hot), the body runs down the ramp to the tail
            // the body stays in the ramp's top two steps (s.floor), so a teal trail never matches the teal cloak it leaves
            const lo = s.floor ?? 0;
            const c = j === 0 ? (near >= 0.6 && s.edge ? s.edge : step(s.ramp, Math.max(lo, s.hi - (near < 0.35 ? 1 : 0)))) : step(s.ramp, Math.max(lo, s.hi - Math.min(j, 1) - (near < 0.5 ? 1 : 0)));
            put(air, s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr * GROUND_Y - s.z, c, s.z, near > 0.3 ? 1 : 0.7);
          }
        }
      }
    },

    /** damage numbers into the unlit overlay (screen pixels) */
    paintNumbers(ui, cam) {
      for (const n of fx.numbers) {
        const crit = n.kind === 'crit', scale = crit ? 2 : 1;
        const col = { hit: rampAt('bone', 2), crit: rampAt('ember', 5), player: rampAt('blood', 2), heal: rampAt('moss', 3), block: rampAt('stone', 5), info: rampAt('arcane', 5) }[n.kind] ?? rampAt('bone', 2);
        // blink out over the last few ticks
        if (n.life < 8 && (n.life & 1)) continue;
        const x = Math.round(n.x - cam.x - textWidth(n.text, scale) / 2), y = Math.round(n.y - cam.y - n.z - 5 * scale);
        drawText(ui, n.text, x, y, col, { scale, shadow: rampAt('void', 0) });
      }
    },
  };
  return fx;
}

/**
 * A glowing orb (a bolt or a health pickup) into an fx buffer: a bright core, a ramp-shaded
 * body and a 1 px halo, fully emissive.
 * @param {import('../engine/pixelbuf.js').PixelBuf} buf
 */
/** a halo on the floor round something to take: a dashed ellipse that turns slowly */
export function paintHalo(buf, cam, x, y, r, ramp, hi, t) {
  const n = Math.round(r * 6);
  for (let k = 0; k < n; k++) {
    if (((k + (t >> 3)) % 4) === 3) continue;
    const a = (k / n) * Math.PI * 2, X = Math.round(x - cam.x + Math.cos(a) * r), Y = Math.round(y - cam.y + Math.sin(a) * r * GROUND_Y);
    if (X >= 0 && Y >= 0 && X < buf.w && Y < buf.h) buf.put(X, Y, { c: step(ramp, hi - ((k + (t >> 3)) % 4 === 0 ? 0 : 1)), h: 0, e: 0.8, n: [0, 0] });
  }
}

export function paintOrb(buf, cam, x, y, z, r, ramp, hi) {
  const cx = x - cam.x, cy = y - cam.y - z;
  for (let j = -r - 1; j <= r + 1; j++) for (let i = -r - 1; i <= r + 1; i++) {
    const d = Math.hypot(i, j);
    if (d > r + 0.6) continue;
    const X = Math.round(cx + i), Y = Math.round(cy + j);
    if (X < 0 || Y < 0 || X >= buf.w || Y >= buf.h) continue;
    const k = d < r * 0.35 ? hi : d < r * 0.75 ? hi - 1 : hi - 2;
    buf.put(X, Y, { c: step(ramp, k), h: z, e: 1, n: [0, 0] });
  }
}
