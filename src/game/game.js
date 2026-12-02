// Ties the pieces together: builds floors (in a worker when running live, on the main
// thread when stepped), runs the combat sim, descends at the stairs, and draws. Exposes
// window.__game so tools and bots can step, capture and drive input deterministically.

import '../art/index.js';
import { createRenderer, VIEW_W, VIEW_H, VIEWS } from '../engine/renderer.js';
import { createInput } from '../engine/input.js';
import { createLoop, STEP } from '../engine/loop.js';
import { hashInts } from '../engine/rng.js';
import { PixelBuf } from '../engine/pixelbuf.js';
import { bakeArt, getArt } from '../art/registry.js';
import { buildFloor, bakeFloor, bakedFromTransfer } from '../world/bake.js';
import { createPlayer } from './player.js';
import { createSim } from './sim.js';
import { paintHud } from './hud.js';
import { paintOrb, paintHalo } from './fx.js';
import { ENEMY_TYPES, tellProgress } from './enemies.js';
import { rampAt } from '../engine/palette.js';
import { createAudio } from '../engine/audio.js';
import { TILE } from '../art/pieces/dungeon/tiles.js';

const FADE_TICKS = 18;
/** cool, dim base light so unlit rooms still read; lamps and braziers do the rest */
const AMBIENT = [0.3, 0.3, 0.42];
/** the tell: a crimson rim on the outline from the first tick of a windup, and an inner tint that
 * deepens toward the strike. Both unlit, so they are exact palette reds whatever lights the sprite. */
const hex3 = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
const RIM = hex3(rampAt('blood', 2)), TINT = hex3(rampAt('blood', 1)), HOT = hex3(rampAt('ember', 4)), WHITE = hex3(rampAt('bone', 2));
/** the tell's inside: a faint red early, then hot amber building through the second half, so the last beat pops in peripheral vision while the pose stays readable */
const tellFill = (tp) => (tp < 0.4 ? [...TINT, 0.08 + 0.25 * tp] : [...HOT, 0.6 + 0.25 * ((tp - 0.4) / 0.6)]);

/**
 * @param {{ canvas: HTMLCanvasElement, seed: number, view?: string, paused?: boolean, worker?: boolean, scale?: number, lightGain?: number, lightRadius?: number, lanternGain?: number, ambient?: number[], hud?: boolean,
 *   onStatus?: (s: { depth: number, seed: number, floorSeed: number, state: string }) => void }} o
 */
export function createGame(o) {
  const renderer = createRenderer(o.canvas, { scale: o.scale });
  const input = createInput();
  const audio = createAudio();
  let chargeHum = null, lastStep = -1;
  // browsers start audio only after a gesture: the first key or click unlocks it. Each sound renders
  // on its first play (a few ms); rendering all of them here stalled the first input by ~200 ms.
  if (typeof window !== 'undefined') {
    const unlock = () => { audio.unlock(); window.removeEventListener('keydown', unlock); window.removeEventListener('pointerdown', unlock); };
    window.addEventListener('keydown', unlock); window.addEventListener('pointerdown', unlock);
  }
  const player = createPlayer();
  const runSeed = o.seed >>> 0;
  const lightGain = o.lightGain ?? 1, radiusGain = o.lightRadius ?? 1, lanternGain = o.lanternGain ?? 1;
  const ambient = o.ambient ?? AMBIENT;
  let hudOn = o.hud !== false;

  let view = VIEWS.includes(o.view ?? '') ? o.view : 'final';
  let state = 'loading', depth = 0, fade = 1, fadeDir = 0, ticks = 0, run = 0;
  let sim = createSim({ seed: runSeed, player });
  /** @type {ReturnType<typeof bakeFloor> | null} */ let world = null;
  let heroSprite = null, heroKey = '';
  let pending = null;
  // effects layers (under and over the sprites) and the HUD, all view-sized
  const fxGround = new PixelBuf(VIEW_W, VIEW_H), fxAir = new PixelBuf(VIEW_W, VIEW_H), ui = new PixelBuf(VIEW_W, VIEW_H);
  let fxGroundSprite = null, fxAirSprite = null;
  /** enemy uid -> { sprite, key }; baked poses are shared per type */
  const enemySprites = new Map(), poseCache = new Map();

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
          try { w.resolve(bakeFloor(buildFloor(w.seed, w.depth))); } catch (err) { w.reject(err); }
        }
      };
    } catch (e) { worker = null; }
  }
  // run 0 keeps the original floor seeds; each restart after a death is a new run
  const floorSeed = (d) => (run ? hashInts(runSeed, d, run) : hashInts(runSeed, d));
  /** @returns {Promise<ReturnType<typeof bakeFloor>>} */
  function requestFloor(seed, d, sync) {
    if (sync || !worker) return Promise.resolve(bakeFloor(buildFloor(seed, d)));
    const id = nextId++;
    return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject, seed, depth: d }); worker.postMessage({ id, seed, depth: d }); });
  }

  function commit(baked) {
    world = baked;
    renderer.disposeSprites();
    renderer.setLayer(baked.layer);
    for (const s of baked.sprites) s.sprite = renderer.createSprite(s.buf);
    heroSprite = null; heroKey = '';
    fxGroundSprite = renderer.createSprite(fxGround); fxAirSprite = renderer.createSprite(fxAir);
    enemySprites.clear();
    sim.load(baked, depth);
    snapCamera();
    state = 'play';
    fadeDir = -1;
    status();
  }

  function descend(sync = loop.paused) {
    if (state !== 'play' && state !== 'loading') return Promise.resolve();
    state = 'descending'; fadeDir = 1;
    depth++;
    const seed = floorSeed(depth), d = depth;
    if (sync) {
      // stepped: build and commit now, inside this tick, so how a script splits its steps can't
      // change the result (a promise would commit only after the whole step() returns)
      try { commit(bakeFloor(buildFloor(seed, d))); }
      catch (err) { console.error(`[game] could not build floor ${seed}`, err); depth--; state = 'play'; fadeDir = -1; status(); }
      return (pending = Promise.resolve());
    }
    pending = requestFloor(seed, d, sync).then((b) => {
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

  /** after a death: a new run from the top, on new floors */
  function restart(sync = loop.paused) {
    run++; depth = 0;
    player.boons = {};   // a new run starts without boons
    sim = createSim({ seed: hashInts(runSeed, 0x7e5, run), player });
    state = 'loading'; fadeDir = 1;
    const go = (b) => { commit(b); fade = 1; };
    if (sync) { go(bakeFloor(buildFloor(floorSeed(0), 0))); return Promise.resolve(); }
    return requestFloor(floorSeed(0), 0, false).then(go);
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
  function update(dt) {
    ticks++;
    input.update();
    if (input.pressed('view')) view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
    if (input.pressed('newFloor') && state === 'play') descend();
    if (fadeDir) { fade = Math.max(0, Math.min(1, fade + fadeDir / FADE_TICKS)); if (fade === 0 || fade === 1) fadeDir = 0; }
    if (input.pressed('mute')) audio.setMuted(!audio.muted);
    if (state !== 'play' || !world) return;
    sim.update(input);
    playEvents();
    if (sim.state === 'dead' && player.st > 80 && input.buffered('attack', 4)) { input.consume('attack'); restart(); return; }
    if (sim.onStairs()) descend();
  }

  // ---- sound -------------------------------------------------------------------------
  /** sim event -> [sound, gain, rate]; enemy swings, armour clinks and rattles reuse quieter, shifted voices */
  const SOUND = {
    lunge: ['swing0', 0.6, 0.78], kill: ['kill'], down: ['kill', 0.8, 0.85], shatter: ['shatter'], block: ['block'], armor: ['block', 0.45, 1.35],
    parry: ['parry'], shieldbreak: ['shieldbreak'], roll: ['roll'], dodge: ['parry', 0.7, 0.75], hurt: ['hurt'], death: ['death'],
    pickup: ['pickup'], chest: ['chest'], break: ['break'], unseal: ['unseal'], cast: ['cast'], blink: ['blink'], bite: ['bite'],
    squeak: ['squeak', 0.7], roar: ['roar'], stampede: ['stampede'], crash: ['crash'], slam: ['slam'], rise: ['rise'], rattle: ['rise', 0.55, 1.2],
    glint: ['glint'], spikes: ['spikes', 0.6], lock: ['lock'], unlock: ['unlock'], altar: ['altar'], heavy: ['heavy'], boon: ['altar', 1, 1.25],
  };
  function playEvents() {
    const cx = player.x, cy = player.y;
    const at = (ev, name, gain = 1, rate = 1) => {
      const d = Math.hypot((ev.x ?? cx) - cx, (ev.y ?? cy) - cy);
      if (d > 480) return null;
      const g = gain * (d < 160 ? 1 : Math.max(0.3, 1 - (d - 160) / 400));
      return audio.play(name, { gain: g, pan: Math.max(-1, Math.min(1, ((ev.x ?? cx) - cx) / 240)), rate: rate * (sim.slowmo > 0 ? 0.82 : 1) });
    };
    for (const ev of sim.events) {
      if (ev.type === 'swing') { if (ev.combo < 3) at(ev, `swing${ev.combo}`); continue; }
      if (ev.type === 'hit') { at(ev, ev.heavy ? 'hit_heavy' : ev.crit ? 'hit_crit' : 'hit', ev.trap ? 0.6 : 1); continue; }
      if (ev.type === 'charging') { if (ev.level === 0) { chargeHum?.stop?.(); chargeHum = at(ev, 'heavy_charge', 0.8); } else at(ev, 'glint', 0.5, 1.4 + ev.level * 0.2); continue; }
      const m = SOUND[ev.type];
      if (m) at(ev, m[0], m[1] ?? 1, m[2] ?? 1);
    }
    if (chargeHum && player.state !== 'charge') { chargeHum.stop?.(); chargeHum = null; }
    // footsteps, quietly, on each planted foot
    if (player.state === 'move' && player.moving && (player.frame === 0 || player.frame === 2) && player.frame !== lastStep) audio.play('step', { gain: 0.6 });
    lastStep = player.moving ? player.frame : -1;
  }

  // ---- drawing -------------------------------------------------------------------
  function enemyBuf(e) {
    const pz = e.def.pose(e);
    const params = { facing: e.facing, frame: pz.frame ?? 0, moving: !!pz.moving, pose: pz.pose, elite: e.elite, shield: !e.shieldBroken };
    const key = `${e.type}:${params.facing}:${params.frame}:${params.moving ? 1 : 0}:${params.pose}:${e.elite ? 1 : 0}:${e.shieldBroken ? 0 : 1}`;
    let buf = poseCache.get(key);
    if (!buf) { buf = bakeArt(e.def.art, params, 1); poseCache.set(key, buf); }
    return { key, buf };
  }

  function render(alpha) {
    if (!world) return;
    const t = cameraTarget(alpha);
    cam.x = t.x + sim.fx.shake.x; cam.y = t.y + sim.fx.shake.y;
    if (sim.dirty) { const d = sim.dirty; renderer.patchLayer(world.layer, d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0); sim.dirty = null; }

    const lerp = (a, b) => a + (b - a) * alpha;
    const margin = 48;
    const onScreen = (x, y, w, h) => x < cam.x + VIEW_W + margin && x + w > cam.x - margin && y < cam.y + VIEW_H + margin && y + h > cam.y - margin;
    const sprites = [];
    for (const s of world.sprites) {
      if (s.dirty) { s.sprite.update(s.buf); s.dirty = false; }
      if (onScreen(s.x, s.y, s.buf.w, s.buf.h)) sprites.push(s);
    }

    // the hero: red flash when hit, blinking while invulnerable after a hit
    const pose = player.pose();
    if (!heroSprite) heroSprite = renderer.createSprite(pose.buf);
    else if (pose.key !== heroKey) heroSprite.update(pose.buf);
    heroKey = pose.key;
    const hx = lerp(player.px, player.x), hy = lerp(player.py, player.y);
    // after a hit: a white flash, then the hero flickers half-dissolved while invulnerable (never fully gone)
    const blink = player.iframes > 0 && player.state !== 'roll' && player.state !== 'dead' && player.flash <= 0 && (((sim.tick / 3) | 0) & 1);
    sprites.push({ sprite: heroSprite, x: Math.round(hx) - pose.anchor.x, y: Math.round(hy) - pose.anchor.y, sortY: hy,
      flash: player.flash > 0 ? [...(player.flashColor ?? WHITE), 0.85] : undefined, dissolve: blink ? 0.55 : 0 });

    // enemies
    const seen = new Set();
    for (const e of sim.enemies) {
      if (e.removed) continue;
      const ex = lerp(e.px, e.x), ey = lerp(e.py, e.y);
      const { key, buf } = enemyBuf(e), a = getArt(e.def.art).anchor;
      const x = Math.round(ex) - a.x, y = Math.round(ey) - a.y;
      if (!onScreen(x, y, buf.w, buf.h)) continue;
      seen.add(e.uid);
      let rec = enemySprites.get(e.uid);
      if (!rec) { rec = { sprite: renderer.createSprite(buf), key }; enemySprites.set(e.uid, rec); }
      else if (rec.key !== key) { rec.sprite.update(buf); rec.key = key; }
      let dissolve = e.state === 'dead' ? e.dissolve : 0;
      if (e.state === 'blink') dissolve = e.st < 10 ? e.st / 10 : Math.max(0, (20 - e.st) / 10);
      // a hit flash (white, outline kept) beats the tell tint (crimson, building through the windup)
      const tp = tellProgress(e);
      const flash = e.flash > 0 ? [...(e.flashColor[0] === 1 && e.flashColor[1] === 1 ? WHITE : e.flashColor), 0.88] : tp >= 0 ? tellFill(tp) : undefined;
      const rim = e.flash <= 0 && tp >= 0 ? [...RIM, 1] : undefined;
      // the victim shakes along the blow while the hit holds (Sakurai's hitstop shake)
      const sh = e.shakeT > 0 ? ((sim.tick & 1) ? 1 : -1) * (e.shakeT > 4 ? 2 : 1) : 0;
      const sx = Math.round(Math.cos(e.shakeDir ?? 0) * sh), sy = Math.round(Math.sin(e.shakeDir ?? 0) * sh * 0.5);
      sprites.push({ sprite: rec.sprite, x: x + sx, y: y + sy, sortY: ey, flash, rim, dissolve });
    }
    for (const [uid, rec] of enemySprites) if (!seen.has(uid) && !sim.enemies.some((e) => e.uid === uid && !e.removed)) { rec.sprite.dispose(); enemySprites.delete(uid); }

    // effects: rings and settled debris under the sprites, sparks, trails, bolts and orbs over them
    const camI = { x: Math.round(cam.x), y: Math.round(cam.y) };
    sim.fx.paint(fxGround, fxAir, camI);
    // elites stand in a violet ring that pulses: their mark survives any flash or tint
    for (const e of sim.enemies) {
      if (!e.elite || e.removed || e.state === 'dead') continue;
      const rx = e.def.radius + 4, ry = rx * 0.5, cx = Math.round(lerp(e.px, e.x)) - camI.x, cy = Math.round(lerp(e.py, e.y)) + 1 - camI.y;
      const hi = ((sim.tick / 20) | 0) & 1;
      for (let k = 0; k < 28; k++) {
        // only the arc in front of its feet (the near half), dashed: a mark, not a decoration
        if (k % 3 === 2 || k > 14) continue;
        const a = (k / 28) * Math.PI * 2, X = Math.round(cx + Math.cos(a) * rx), Y = Math.round(cy + Math.sin(a) * ry);
        if (X >= 0 && Y >= 0 && X < fxGround.w && Y < fxGround.h) fxGround.put(X, Y, { c: rampAt('hex', 1 + hi), h: 0, e: 0.35, n: [0, 0] });
      }
    }
    // a sealed room's doorways: a flickering violet force field across each gate cell
    if (sim.locked) {
      for (const [gx, gy] of sim.locked.gates) {
        const x0 = gx * TILE - camI.x, y0 = gy * TILE - camI.y;
        for (let i = 0; i < TILE; i++) {
          const wave = Math.sin((sim.tick + gx * 7 + i * 3) * 0.25);
          if (((i + (sim.tick >> 2)) % 3) === 0) continue;
          for (let j = -8; j < TILE; j++) {
            const X = x0 + i, Y = y0 + j;
            if (X < 0 || Y < 0 || X >= fxAir.w || Y >= fxAir.h) continue;
            const k = (j + i + sim.tick) & 7;
            if (k > 4) continue;
            fxAir.put(X, Y, { c: rampAt('hex', wave > 0.3 ? 4 : 3), h: 16 - j, e: 0.9, n: [0, 0] });
          }
        }
      }
    }
    for (const b of sim.projectiles) paintOrb(fxAir, camI, lerp(b.x - b.vx, b.x), lerp(b.y - b.vy, b.y), b.z, 2, b.owner === 'player' ? 'arcane' : 'hex', 5);
    for (const h of sim.pickups) paintOrb(fxAir, camI, h.x, h.y, h.z + 3 + Math.sin(h.t / 8), 1, 'blood', 2);
    // a chest's relics: a larger orb in the boon's own colour, bobbing over a shadow
    for (const r of sim.relics) { paintHalo(fxGround, camI, r.x, r.y, 9, r.boon.ramp, r.boon.hi, r.t); paintOrb(fxGround, camI, r.x, r.y + 1, 0, 2, 'stone', 1); paintOrb(fxAir, camI, r.x, r.y, 9 + Math.sin(r.t / 10) * 1.5, 3, r.boon.ramp, r.boon.hi); }
    fxGroundSprite.update(fxGround); fxAirSprite.update(fxAir);
    sprites.sort((a, b) => a.sortY - b.sortY);
    sprites.unshift({ sprite: fxGroundSprite, x: camI.x, y: camI.y });
    sprites.push({ sprite: fxAirSprite, x: camI.x, y: camI.y });

    const time = ticks * STEP;
    const cx = cam.x + VIEW_W / 2, cy = cam.y + VIEW_H / 2;
    const lights = world.lights
      .filter((l) => Math.abs(l.x - cx) < VIEW_W / 2 + l.radius && Math.abs(l.y - cy) < VIEW_H / 2 + l.radius)
      .map((l) => ({ ...l, radius: l.radius * radiusGain, intensity: l.intensity * lightGain * (1 + l.flicker * flick(time, l.x * 0.13 + l.y * 0.07)) }));
    for (const l of sim.fx.activeLights()) lights.push(l);
    for (const b of sim.projectiles) lights.push({ x: b.x, y: b.y, z: b.z + 2, radius: 44, color: b.owner === 'player' ? 0xffb050 : 0xb04fd0, intensity: 1.3, flicker: 0 });
    for (const h of sim.pickups) lights.push({ x: h.x, y: h.y, z: h.z + 4, radius: 26, color: 0xff5050, intensity: 0.9, flicker: 0 });
    for (const r of sim.relics) lights.push({ x: r.x, y: r.y, z: 14, radius: 56, color: r.boon.light, intensity: 1.8, flicker: 0 });
    if (sim.locked) {
      // one violet light per sealed doorway (every third gate cell)
      sim.locked.gates.forEach(([gx, gy], i) => { if (i % 3 === 1) lights.push({ x: gx * TILE + 8, y: gy * TILE + 4, z: 14, radius: 56, color: 0xb04fd0, intensity: 1.1 + 0.15 * Math.sin(sim.tick * 0.2 + i), flicker: 0 }); });
    }
    const lantern = player.light(alpha);
    if (lantern) lights.unshift({ ...lantern, intensity: lantern.intensity * lightGain * lanternGain * (1 + lantern.flicker * flick(time, 0.5)) });
    lights.sort((a, b) => dist2(a, cx, cy) - dist2(b, cx, cy));

    if (hudOn) { paintHud(ui, sim, camI); renderer.setUI(ui); } else renderer.setUI(null);
    renderer.render({ cam: camI, sprites, lights, ambient, view, fade, ui: hudOn });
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
    loop, renderer, player, audio,
    get sim() { return sim; },
    get world() { return world; },

    async boot() {
      depth = 0; state = 'loading';
      commit(await requestFloor(floorSeed(0), 0, !!o.paused));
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
        sim: sim.summary(), render: { ...renderer.stats },
      };
    },
    /** pause and advance exactly n ticks */
    step(n = 1) { if (!loop.paused) loop.pause(true); loop.step(n); return game.info(); },
    pause(on = true) { loop.pause(on); return loop.paused; },
    setView(v) { if (VIEWS.includes(v)) view = v; return view; },
    /** show or hide the HUD overlay (frame comparisons should hide it) */
    hud(on = true) { hudOn = !!on; return hudOn; },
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
    async restart() { await restart(loop.paused); return game.info(); },
    teleport(x, y) { player.place(x, y); snapCamera(); return game.info(); },
    /** debug: drop an enemy dx, dy px from the player (for captures and tuning) */
    spawn(type, dx = 40, dy = 0, elite = false) {
      if (!ENEMY_TYPES[type]) throw new Error(`unknown enemy '${type}'`);
      return sim.debugSpawn(type, player.x + dx, player.y + dy, elite);
    },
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
