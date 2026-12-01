// Ties the pieces together: builds floors (in a worker when running live, on the main
// thread when stepped), moves the player, descends at the stairs, and draws. Exposes
// window.__game so tools and bots can step, capture and drive input deterministically.

import '../art/index.js';
import { createRenderer, VIEW_W, VIEW_H, VIEWS } from '../engine/renderer.js';
import { createInput } from '../engine/input.js';
import { createLoop, STEP } from '../engine/loop.js';
import { hashInts } from '../engine/rng.js';
import { buildFloor, bakeFloor, bakedFromTransfer } from '../world/bake.js';
import { createPlayer } from './player.js';
import { TILE } from '../art/pieces/dungeon/tiles.js';

const FADE_TICKS = 18;
/** cool, dim base light so unlit rooms still read; lamps and braziers do the rest */
const AMBIENT = [0.3, 0.3, 0.42];

/**
 * @param {{ canvas: HTMLCanvasElement, seed: number, view?: string, paused?: boolean, worker?: boolean, scale?: number, lightGain?: number, lightRadius?: number, lanternGain?: number, ambient?: number[],
 *   onStatus?: (s: { depth: number, seed: number, floorSeed: number, state: string }) => void }} o
 */
export function createGame(o) {
  const renderer = createRenderer(o.canvas, { scale: o.scale });
  const input = createInput();
  const player = createPlayer();
  const runSeed = o.seed >>> 0;
  const lightGain = o.lightGain ?? 1, radiusGain = o.lightRadius ?? 1, lanternGain = o.lanternGain ?? 1;
  const ambient = o.ambient ?? AMBIENT;

  let view = VIEWS.includes(o.view ?? '') ? o.view : 'final';
  let state = 'loading', depth = 0, fade = 1, fadeDir = 0, ticks = 0;
  /** @type {ReturnType<typeof bakeFloor> | null} */ let world = null;
  let propSprites = [], heroSprite = null, heroKey = '';
  let pending = null;

  // ---- floors -------------------------------------------------------------------
  let worker = null, nextId = 1;
  const waiting = new Map();
  if (o.worker !== false && typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('../world/bake.worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        const w = waiting.get(e.data.id); waiting.delete(e.data.id);
        if (w) e.data.ok ? w.resolve(bakedFromTransfer(e.data.baked)) : w.reject(new Error(e.data.error));
      };
      // If the worker cannot load or crashes, finish every pending request on the main
      // thread instead of leaving the game stuck on "loading" forever.
      worker.onerror = (e) => {
        console.warn('[game] bake worker failed; baking on the main thread', e.message);
        worker = null;
        for (const [id, w] of waiting) {
          waiting.delete(id);
          try { w.resolve(bakeFloor(buildFloor(w.seed))); } catch (err) { w.reject(err); }
        }
      };
    } catch (e) { worker = null; }
  }
  const floorSeed = (d) => hashInts(runSeed, d);
  /** @returns {Promise<ReturnType<typeof bakeFloor>>} */
  function requestFloor(seed, sync) {
    if (sync || !worker) return Promise.resolve(bakeFloor(buildFloor(seed)));
    const id = nextId++;
    return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject, seed }); worker.postMessage({ id, seed }); });
  }

  function commit(baked) {
    world = baked;
    renderer.disposeSprites();
    renderer.setLayer(baked.layer);
    propSprites = baked.sprites.map((s) => ({ ...s, sprite: renderer.createSprite(s.buf) }));
    heroSprite = null; heroKey = '';
    const st = baked.floor.start;
    player.place(st.tx * TILE + TILE / 2, st.ty * TILE + TILE - 2);
    snapCamera();
    state = 'play';
    fadeDir = -1;
    status();
  }

  function descend(sync = loop.paused) {
    if (state !== 'play' && state !== 'loading') return Promise.resolve();
    state = 'descending'; fadeDir = 1;
    depth++;
    const seed = floorSeed(depth);
    if (sync) {
      // stepped: build and commit now, inside this tick, so how a script splits its steps can't
      // change the result (a promise would commit only after the whole step() returns)
      try { commit(bakeFloor(buildFloor(seed))); }
      catch (err) { console.error(`[game] could not build floor ${seed}`, err); depth--; state = 'play'; fadeDir = -1; status(); }
      return (pending = Promise.resolve());
    }
    pending = requestFloor(seed, sync).then((b) => {
      // hold until the fade-out finishes (instant when stepped)
      const go = () => { if (fade >= 1 || loop.paused) commit(b); else requestAnimationFrame(go); };
      go();
    }, (err) => {
      // stay on the current floor rather than sit under a black fade
      console.error(`[game] could not build floor ${seed}`, err);
      depth--; state = 'play'; fadeDir = -1;
      status();
    });
    status();
    return pending;
  }

  // ---- camera --------------------------------------------------------------------
  const cam = { x: 0, y: 0 };
  function cameraTarget(alpha) {
    const x = player.px + (player.x - player.px) * alpha, y = player.py + (player.y - player.py) * alpha;
    const W = world ? world.floor.w * TILE : VIEW_W, H = world ? world.floor.h * TILE : VIEW_H;
    return {
      x: Math.max(0, Math.min(W - VIEW_W, Math.round(x - VIEW_W / 2))),
      y: Math.max(0, Math.min(H - VIEW_H, Math.round(y - 12 - VIEW_H / 2))),
    };
  }
  function snapCamera() { const t = cameraTarget(1); cam.x = t.x; cam.y = t.y; }

  // ---- simulation ------------------------------------------------------------------
  const solidAt = (tx, ty) => !world || tx < 0 || ty < 0 || tx >= world.floor.w || ty >= world.floor.h || world.floor.solid[ty * world.floor.w + tx] === 1;

  function update(dt) {
    ticks++;
    input.update();
    if (input.pressed('view')) view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
    if (input.pressed('newFloor') && state === 'play') descend();
    if (fadeDir) { fade = Math.max(0, Math.min(1, fade + fadeDir / FADE_TICKS)); if (fade === 0 || fade === 1) fadeDir = 0; }
    if (state !== 'play' || !world) return;
    player.update(dt, input.axis(), solidAt);
    const { tx, ty } = world.floor.stairs;
    const fx = Math.floor(player.x / TILE), fy = Math.floor((player.y - 2) / TILE);
    if (fx >= tx && fx <= tx + 1 && fy >= ty && fy <= ty + 1) descend();
  }

  // ---- drawing -------------------------------------------------------------------
  function render(alpha) {
    if (!world) return;
    const t = cameraTarget(alpha); cam.x = t.x; cam.y = t.y;
    const pose = player.pose();
    if (!heroSprite) heroSprite = renderer.createSprite(pose.buf);
    else if (pose.key !== heroKey) heroSprite.update(pose.buf);
    heroKey = pose.key;
    const hx = player.px + (player.x - player.px) * alpha, hy = player.py + (player.y - player.py) * alpha;
    const hero = { sprite: heroSprite, x: Math.round(hx) - pose.anchor.x, y: Math.round(hy) - pose.anchor.y, sortY: hy };

    const margin = 48;
    const onScreen = (s) => s.x < cam.x + VIEW_W + margin && s.x + s.buf.w > cam.x - margin && s.y < cam.y + VIEW_H + margin && s.y + s.buf.h > cam.y - margin;
    const sprites = propSprites.filter(onScreen).concat([hero]).sort((a, b) => a.sortY - b.sortY);

    const time = ticks * STEP;
    const cx = cam.x + VIEW_W / 2, cy = cam.y + VIEW_H / 2;
    const lights = world.lights
      .filter((l) => Math.abs(l.x - cx) < VIEW_W / 2 + l.radius && Math.abs(l.y - cy) < VIEW_H / 2 + l.radius)
      .map((l) => ({ ...l, radius: l.radius * radiusGain, intensity: l.intensity * lightGain * (1 + l.flicker * flick(time, l.x * 0.13 + l.y * 0.07)) }));
    const lantern = player.light(alpha);
    if (lantern) lights.unshift({ ...lantern, intensity: lantern.intensity * lightGain * lanternGain * (1 + lantern.flicker * flick(time, 0.5)) });
    lights.sort((a, b) => dist2(a, cx, cy) - dist2(b, cx, cy));

    renderer.render({ cam, sprites, lights, ambient, view, fade });
  }

  const loop = createLoop({ update, render });
  // pause lives outside the tick: a paused loop runs no ticks, so it must hear this directly
  if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => { if (e.code === 'KeyP' && !e.repeat) loop.pause(!loop.paused); });

  // ---- status + debug handle ----------------------------------------------------------
  function status() { o.onStatus?.({ depth, seed: runSeed, floorSeed: floorSeed(depth), state }); }

  const game = {
    get ready() { return state === 'play' && !!world; },
    get state() { return state; },
    get view() { return view; },
    views: VIEWS,
    loop, renderer, player,
    get world() { return world; },

    async boot() {
      depth = 0; state = 'loading';
      commit(await requestFloor(floorSeed(0), !!o.paused));
      fade = o.paused ? 0 : 1;
      if (o.paused) loop.pause(true);
      loop.start();
      render(1);
    },

    info() {
      return {
        state, depth, runSeed, floorSeed: floorSeed(depth), tick: ticks, view,
        x: Math.round(player.x * 100) / 100, y: Math.round(player.y * 100) / 100, facing: player.facing, frame: player.frame,
        rooms: world?.floor.rooms.length ?? 0, sprites: world?.sprites.length ?? 0, lights: world?.lights.length ?? 0, bakeMs: Math.round(world?.ms ?? 0),
        render: { ...renderer.stats },
      };
    },
    /** pause and advance exactly n ticks */
    step(n = 1) { if (!loop.paused) loop.pause(true); loop.step(n); return game.info(); },
    pause(on = true) { loop.pause(on); return loop.paused; },
    setView(v) { if (VIEWS.includes(v)) view = v; return view; },
    /** PNG data URL of the current frame at internal resolution */
    capture(v) {
      const prev = view;
      if (v) view = v;
      render(1);   // the current tick, not an interpolation toward it
      view = prev;
      const f = renderer.readFrame();
      const c = document.createElement('canvas');
      c.width = f.w; c.height = f.h;
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(f.rgba.buffer), f.w, f.h), 0, 0);
      return c.toDataURL('image/png');
    },
    async descend() { await descend(loop.paused); return game.info(); },
    teleport(x, y) { player.place(x, y); snapCamera(); return game.info(); },
    input: {
      hold: (a, t) => input.script.hold(a, t), release: (a) => input.script.release(a),
      tap: (a, t) => input.script.tap(a, t), releaseAll: () => input.script.releaseAll(),
    },
  };
  return game;
}

const dist2 = (l, x, y) => (l.x - x) ** 2 + (l.y - y) ** 2;
/** smooth flicker in -1..1 */
function flick(t, phase) {
  return Math.sin(t * 7.1 + phase * 3.7) * 0.5 + Math.sin(t * 13.3 + phase * 1.9) * 0.3 + Math.sin(t * 2.3 + phase) * 0.2;
}
