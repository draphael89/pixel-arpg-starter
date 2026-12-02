// Ties the ARPG together: builds floors (worker live, sync when stepped), real-time
// shadow-occluded WebGL2 rendering, 3-hit melee combo + Shadow Dash + Arcane Lance,
// 5 challenging enemy archetypes, destructible props, traps, shrines/chests, VFX, audio,
// and deterministic window.__game debug handle.

import '../art/index.js';
import { createRenderer, VIEW_W, VIEW_H, VIEWS } from '../engine/renderer.js';
import { createInput } from '../engine/input.js';
import { createLoop, STEP } from '../engine/loop.js';
import { createAudio } from '../engine/audio.js';
import { createRng, hashInts } from '../engine/rng.js';
import { rampAt } from '../engine/palette.js';
import { bakeArt, getArt } from '../art/registry.js';
import { buildFloor, bakeFloor, bakedFromTransfer } from '../world/bake.js';
import { createPlayer, angleToFacing } from './player.js';
import { createEnemy, updateEnemies, damageEnemy } from './enemies.js';
import { createVfx } from './vfx.js';
import { TILE } from '../art/pieces/dungeon/tiles.js';

const FADE_TICKS = 18;
/** Cool moody ambient base; wall-occluded braziers, torches & lantern provide dramatic warm light pools */
const AMBIENT = [0.24, 0.25, 0.38];

const ARCH_LABELS = {
  start: 'Entry Antechamber',
  hall: 'Grand Colonnade',
  crypt: 'Sunken Ossuary',
  shrine: 'Arcane Sanctum',
  vault: 'Iron Vault',
  gauntlet: 'Spike Gauntlet',
  sanctum: 'Guardian Sanctum',
};

/**
 * @param {{ canvas: HTMLCanvasElement, seed: number, view?: string, paused?: boolean, worker?: boolean, scale?: number, occlusion?: boolean, lightGain?: number, lightRadius?: number, lanternGain?: number, ambient?: number[],
 *   onStatus?: (s: any) => void }} o
 */
export function createGame(o) {
  const renderer = createRenderer(o.canvas, { scale: o.scale, occlusion: o.occlusion });
  const input = createInput();
  const audio = createAudio();
  const player = createPlayer();
  const vfx = createVfx();
  const runSeed = o.seed >>> 0;
  const lightGain = o.lightGain ?? 1, radiusGain = o.lightRadius ?? 1, lanternGain = o.lanternGain ?? 1;
  const ambient = o.ambient ?? AMBIENT;

  let view = VIEWS.includes(o.view ?? '') ? o.view : 'final';
  let state = 'loading', depth = 0, fade = 1, fadeDir = 0, ticks = 0;
  let simRng = createRng(hashInts(runSeed, 0x51a7));
  /** @type {ReturnType<typeof bakeFloor> | null} */ let world = null;

  // Dynamic world entities & GPU sprite handles
  let propSprites = [];
  let heroSprite = null, heroKey = '';
  let groundFxSprite = null, airFxSprite = null;
  let enemies = [];
  let traps = [];
  let projectiles = [];
  let pickups = [];
  let slashes = [];
  let ghosts = [];
  let tempLights = [];
  let discoveredRooms = new Set();
  let lastRoomIdx = -1;
  let pending = null;

  // Combat feel state
  let hitStop = 0;
  let shakeMag = 0;
  let hurtFlash = 0;
  let swingHitSet = new Set();
  let lastSwingKey = '';
  let toastText = '', toastTimer = 0;
  let promptText = '';
  let upgradeCycle = 0;

  // Shared texture caches (recreated per floor commit because commit() calls disposeSprites())
  let sharedSprites = new Map();
  function getSharedSprite(art, params = {}, seed = 1) {
    const key = `${art}:${JSON.stringify(params)}:${seed}`;
    let entry = sharedSprites.get(key);
    if (!entry) {
      const buf = bakeArt(art, params, seed);
      const def = getArt(art);
      entry = { buf, sprite: renderer.createSprite(buf), anchor: def.anchor ?? { x: buf.w >> 1, y: buf.h >> 1 } };
      sharedSprites.set(key, entry);
    }
    return entry;
  }

  function showToast(text, dur = 120) {
    toastText = text;
    toastTimer = dur;
  }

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
      worker.onerror = (e) => {
        console.warn('[game] bake worker failed; baking on the main thread', e.message);
        worker = null;
        for (const [id, w] of waiting) {
          waiting.delete(id);
          try { w.resolve(bakeFloor(buildFloor(w.seed, { depth: w.depth }))); } catch (err) { w.reject(err); }
        }
      };
    } catch { worker = null; }
  }
  const floorSeed = (d) => hashInts(runSeed, d);

  function requestFloor(seed, d, sync) {
    if (sync || !worker) return Promise.resolve(bakeFloor(buildFloor(seed, { depth: d })));
    const id = nextId++;
    return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject, seed, depth: d }); worker.postMessage({ id, seed, depth: d }); });
  }

  function commit(baked) {
    world = baked;
    simRng = createRng(hashInts(baked.floor.seed, depth, 0xc0ab));
    renderer.disposeSprites();
    sharedSprites.clear();
    vfx.clear();

    renderer.setLayer(baked.layer);
    if (baked.occ) renderer.setOcclusion(baked.occ, baked.floor.w, baked.floor.h, TILE);

    propSprites = baked.sprites.map((s) => ({
      ...s,
      broken: !!s.params?.broken,
      used: !!s.params?.used,
      open: !!s.params?.open,
      animSeed: hashInts(baked.floor.seed, s.tx, s.ty),
      sprite: renderer.createSprite(s.buf),
    }));
    heroSprite = null; heroKey = '';
    groundFxSprite = renderer.createSprite(vfx.groundBuf);
    airFxSprite = renderer.createSprite(vfx.airBuf);

    // Spawn enemies deterministically from floor layout
    enemies = (baked.floor.enemies ?? []).map((sp) => createEnemy(sp, baked.floor.seed, depth));

    // Spawn dynamic floor spike traps
    traps = (baked.floor.traps ?? []).map((t) => ({ ...t, state: 'retracted', hitCd: 0 }));

    projectiles = [];
    pickups = [];
    slashes = [];
    ghosts = [];
    tempLights = [];
    discoveredRooms = new Set([0]);
    lastRoomIdx = 0;
    hitStop = 0;
    shakeMag = 0;
    hurtFlash = 0;

    const st = baked.floor.start;
    player.place(st.tx * TILE + TILE / 2, st.ty * TILE + TILE - 2);
    snapCamera();
    state = 'play';
    fadeDir = -1;
    showToast(`DEPTH ${depth + 1} · ${ARCH_LABELS.start.toUpperCase()}`, 130);
    pushStatus(true);
  }

  function descend(sync = loop.paused) {
    if (state !== 'play' && state !== 'loading') return Promise.resolve();
    state = 'descending'; fadeDir = 1;
    audio.descend();
    depth++;
    // Descending heals 2 HP as a floor-clear breather
    player.hp = Math.min(player.maxHp, player.hp + 2);
    const seed = floorSeed(depth);
    if (sync) {
      try { commit(bakeFloor(buildFloor(seed, { depth }))); }
      catch (err) { console.error(`[game] could not build floor ${seed}`, err); depth--; state = 'play'; fadeDir = -1; pushStatus(true); }
      return (pending = Promise.resolve());
    }
    pending = requestFloor(seed, depth, sync).then((b) => {
      const go = () => { if (fade >= 1 || loop.paused) commit(b); else requestAnimationFrame(go); };
      go();
    }, (err) => {
      console.error(`[game] could not build floor ${seed}`, err);
      depth--; state = 'play'; fadeDir = -1;
      pushStatus(true);
    });
    pushStatus(true);
    return pending;
  }

  function restartRun(sync = loop.paused) {
    player.resetRun();
    depth = 0;
    state = 'loading';
    fade = 1; fadeDir = -1;
    if (sync) {
      commit(bakeFloor(buildFloor(floorSeed(0), { depth: 0 })));
      fade = 0;
      return Promise.resolve();
    }
    return requestFloor(floorSeed(0), 0, false).then((b) => commit(b));
  }

  // ---- camera --------------------------------------------------------------------
  const cam = { x: 0, y: 0, sx: 0, sy: 0 };
  function cameraTarget(alpha) {
    const x = player.px + (player.x - player.px) * alpha, y = player.py + (player.y - player.py) * alpha;
    const W = world ? world.floor.w * TILE : VIEW_W, H = world ? world.floor.h * TILE : VIEW_H;
    return {
      x: Math.max(0, Math.min(W - VIEW_W, Math.round(x - VIEW_W / 2))),
      y: Math.max(0, Math.min(H - VIEW_H, Math.round(y - 12 - VIEW_H / 2))),
    };
  }
  function snapCamera() { const t = cameraTarget(1); cam.x = t.x; cam.y = t.y; cam.sx = 0; cam.sy = 0; }

  /** Convert current mouse screen coordinates to world aim angle from hero, or null if not aiming by mouse. */
  function mouseAimAngle() {
    if (!input.pointer.active || !input.pointer.buttons.has('attack')) return null;
    const rect = o.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const dpr = (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1;
    const cw = Math.round(rect.width * dpr), ch = Math.round(rect.height * dpr);
    const k = renderer.stats.scale || 1;
    const dw = VIEW_W * k, dh = VIEW_H * k;
    const dx = Math.floor((cw - dw) / 2), dy = Math.floor((ch - dh) / 2);
    const mx = ((input.pointer.x - rect.left) * dpr - dx) / k + cam.x;
    const my = ((input.pointer.y - rect.top) * dpr - dy) / k + cam.y;
    return Math.atan2(my - (player.y - 8), mx - player.x);
  }

  // ---- combat helpers ------------------------------------------------------------
  const solidAt = (tx, ty) => !world || tx < 0 || ty < 0 || tx >= world.floor.w || ty >= world.floor.h || world.floor.solid[ty * world.floor.w + tx] === 1;

  function addShake(amount) { shakeMag = Math.max(shakeMag, amount); }
  function addFlashLight(x, y, color, radius = 84, intensity = 2.0, life = 7) {
    tempLights.push({ x, y, z: 24, radius, color, intensity, maxIntensity: intensity, life, maxLife: life, flicker: 0 });
  }

  function spawnPickup(kind, x, y) {
    pickups.push({
      kind, x, y,
      vx: simRng.range(-48, 48), vy: simRng.range(-48, 48),
      z: 6, vz: simRng.range(60, 100),
      age: 0,
    });
  }

  function breakProp(prop, hitX, hitY) {
    if (!prop.destructible || prop.broken) return;
    prop.broken = true;
    prop.blocks = false;
    world.floor.solid[prop.ty * world.floor.w + prop.tx] = 0;
    const brokenBuf = bakeArt(prop.art, { ...prop.params, broken: true }, prop.animSeed);
    prop.buf = brokenBuf;
    prop.sprite.update(brokenBuf);
    const px = prop.tx * TILE + TILE / 2, py = prop.ty * TILE + TILE / 2;
    const isCrate = prop.art === 'dungeon.crate';
    audio.breakProp(isCrate ? 'crate' : 'urn');
    vfx.burst(px, py, 6, 12, { ramp: isCrate ? 'earth' : 'bone', idxLo: 1, idxHi: 3, spdLo: 35, spdHi: 95, e: 0.15 }, simRng);
    vfx.burst(px, py, 8, 8, { ramp: 'earth', idxLo: 2, idxHi: 4, spdLo: 30, spdHi: 80, e: 0.1 }, simRng);
    addShake(2.2);
    // Reward exploring & smashing props: hearts when hurt, gold otherwise!
    const needHp = player.hp < player.maxHp;
    if (simRng.chance(needHp ? 0.42 : 0.16)) spawnPickup('heart', px, py);
    else if (simRng.chance(0.65)) spawnPickup('gold', px, py);
  }

  function handleEnemyHit(e, dmg, fromX, fromY, opts = {}) {
    const res = damageEnemy(e, dmg, fromX, fromY, opts);
    if (res === 'immune') return res;
    if (res === 'blocked') {
      audio.clang();
      vfx.burst(e.x, e.y - 8, 10, 10, { ramp: 'iron', idxLo: 3, idxHi: 4, spdLo: 55, spdHi: 120, e: 0.9 }, simRng);
      vfx.burst(e.x, e.y - 8, 10, 6, { ramp: 'ember', idxLo: 5, idxHi: 6, spdLo: 40, spdHi: 95, e: 1.0 }, simRng);
      vfx.addPopup(e.x, e.y - 24, 'CLANG', rampAt('iron', 4), 26);
      hitStop = Math.max(hitStop, 2);
      addShake(2.0);
      return res;
    }

    const heavy = !!opts.heavy || res === 'crit' || res === 'guard_break' || res === 'kill';
    const shownDmg = res === 'crit' ? Math.ceil(dmg * 1.5) : dmg;
    if (!opts.fromTrap) {
      player.comboCount++;
      player.comboDecay = 180;
    }
    if (!opts.fromSpell && !opts.fromTrap) {
      player.arcaneHits++;
      if (player.arcaneHits >= 2 && player.arcane < player.maxArcane) {
        player.arcaneHits = 0;
        player.arcane++;
      }
    }

    // Impact sparks, blood droplets & floor marks
    const impactAng = Math.atan2(e.y - fromY, e.x - fromX);
    const bloodRamp = e.type === 'wraith' ? 'arcane' : e.type === 'skeleton' ? 'bone' : 'blood';
    vfx.burst(e.x, e.y - 8, 8, heavy ? 14 : 8, {
      ramp: bloodRamp, idxLo: bloodRamp === 'bone' ? 1 : 2, idxHi: bloodRamp === 'bone' ? 3 : 4,
      angle: impactAng, spread: 0.9, spdLo: 45, spdHi: 135, e: bloodRamp === 'arcane' ? 0.85 : 0.35,
    }, simRng);
    vfx.burst(e.x, e.y - 8, 10, heavy ? 10 : 5, {
      ramp: 'ember', idxLo: 5, idxHi: 6, angle: impactAng, spread: 1.2, spdLo: 60, spdHi: 145, e: 1.0,
    }, simRng);
    if (e.type !== 'skeleton' && e.type !== 'wraith') vfx.addBloodMark(e.x, e.y, simRng);

    if (res === 'guard_break') {
      audio.shieldBreak();
      vfx.addPopup(e.x, e.y - 28, 'BREAK!', rampAt('gold', 3), 36);
      vfx.addRing(e.x, e.y - 4, 24, rampAt('gold', 3), 14);
      addFlashLight(e.x, e.y - 8, 0xffd566, 92, 2.2, 8);
      hitStop = Math.max(hitStop, 5);
      addShake(4.5);
    } else if (res === 'kill') {
      audio.kill();
      player.kills++;
      vfx.addPopup(e.x, e.y - 26, `-${shownDmg}`, rampAt('ember', 6), 34);
      vfx.burst(e.x, e.y - 10, 10, 22, { ramp: e.type === 'acolyte' ? 'violet' : e.type === 'wraith' ? 'arcane' : 'ember', idxLo: 2, idxHi: 4, spdLo: 35, spdHi: 125, e: 0.9 }, simRng);
      vfx.addRing(e.x, e.y - 2, e.type === 'brute' ? 32 : 20, rampAt('ember', 5), 16);
      addFlashLight(e.x, e.y - 8, e.type === 'acolyte' ? 0xc864ff : 0xffaa44, 96, 2.3, 10);
      hitStop = Math.max(hitStop, e.type === 'brute' ? 7 : 5);
      addShake(e.type === 'brute' ? 6.5 : 4.0);
      // Drop loot!
      const coins = e.elite ? 3 : e.type === 'brute' ? 4 : 1;
      for (let i = 0; i < coins; i++) spawnPickup('gold', e.x, e.y);
      if (e.elite || e.type === 'brute' || (player.hp < player.maxHp && simRng.chance(0.32))) {
        spawnPickup('heart', e.x, e.y);
      }
    } else {
      audio.hit(heavy);
      vfx.addPopup(e.x, e.y - 24, res === 'crit' ? `CRIT ${shownDmg}` : `-${shownDmg}`, res === 'crit' ? rampAt('gold', 3) : rampAt('ember', 6), 30);
      hitStop = Math.max(hitStop, heavy ? 4 : 3);
      addShake(heavy ? 3.5 : 2.0);
    }
    return res;
  }

  function handlePlayerDamage(dmg, fromX, fromY) {
    const res = player.takeDamage(dmg, fromX, fromY);
    if (res === 'perfect_dodge') {
      audio.perfectDodge();
      vfx.addPopup(player.x, player.y - 28, 'DODGE!', rampAt('arcane', 5), 36);
      vfx.addRing(player.x, player.y - 4, 24, rampAt('arcane', 5), 14);
      vfx.burst(player.x, player.y - 8, 8, 12, { ramp: 'arcane', idxLo: 3, idxHi: 5, spdLo: 40, spdHi: 110, e: 1.0 }, simRng);
      addFlashLight(player.x, player.y - 8, 0x5ef2dc, 95, 2.0, 9);
      hitStop = Math.max(hitStop, 3);
      return;
    }
    if (res === 'hit' || res === 'dead') {
      audio.hurt();
      hurtFlash = 1.0;
      addShake(res === 'dead' ? 7.5 : 5.0);
      hitStop = Math.max(hitStop, res === 'dead' ? 8 : 4);
      vfx.burst(player.x, player.y - 8, 8, 14, { ramp: 'blood', idxLo: 2, idxHi: 4, spdLo: 45, spdHi: 120, e: 0.45 }, simRng);
      vfx.addPopup(player.x, player.y - 26, `-${dmg}`, rampAt('blood', 4), 34);
      if (res === 'dead') showToast('FALLEN IN THE DEPTHS · PRESS [R] TO RISE AGAIN', 600);
      pushStatus(true);
    }
  }

  function interactNearby() {
    if (player.action === 'dead') return;
    for (const pr of propSprites) {
      if (!pr.interactive) continue;
      const px = pr.tx * TILE + TILE / 2, py = pr.ty * TILE + TILE / 2;
      if (Math.hypot(player.x - px, player.y - py) > 28) continue;

      if (pr.interactive === 'chest' && !pr.open) {
        pr.open = true;
        const openBuf = bakeArt('dungeon.chest', { open: true }, pr.animSeed);
        pr.buf = openBuf; pr.sprite.update(openBuf);
        audio.pickup('upgrade');
        vfx.burst(px, py - 6, 8, 20, { ramp: 'gold', idxLo: 1, idxHi: 3, spdLo: 40, spdHi: 110, e: 0.95 }, simRng);
        vfx.addRing(px, py, 28, rampAt('gold', 3), 18);
        addFlashLight(px, py - 6, 0xffde70, 120, 2.4, 16);
        for (let i = 0; i < 3; i++) spawnPickup('gold', px, py);
        // Permanent run upgrade!
        const kind = upgradeCycle++ % 3;
        if (kind === 0) {
          player.damage += 1;
          showToast('TREASURE: RUNIC EDGE (+1 SWORD DAMAGE)', 180);
          vfx.addPopup(px, py - 24, '+1 DMG', rampAt('gold', 3), 48);
        } else if (kind === 1) {
          player.maxHp += 2; player.hp = Math.min(player.maxHp, player.hp + 4);
          showToast('TREASURE: VITAL CHALICE (+2 MAX HP)', 180);
          vfx.addPopup(px, py - 24, '+2 HP', rampAt('blood', 4), 48);
        } else {
          player.speedMult = Math.min(1.35, player.speedMult + 0.1);
          player.maxArcane = Math.min(5, player.maxArcane + 1);
          player.arcane = player.maxArcane;
          showToast('TREASURE: WINDSTRIDE (+SPEED & +1 ARCANE)', 180);
          vfx.addPopup(px, py - 24, '+ARCANE', rampAt('arcane', 5), 48);
        }
        pushStatus(true);
        return;
      }

      if (pr.interactive === 'altar' && !pr.used) {
        pr.used = true;
        const usedBuf = bakeArt('dungeon.altar', { kind: pr.params.kind, used: true, frame: 0 }, pr.animSeed);
        pr.buf = usedBuf; pr.sprite.update(usedBuf);
        // Extinguish altar's static light
        world.lights = world.lights.filter((l) => l.propId !== pr.id);
        audio.pickup('upgrade');
        if (pr.params.kind === 'blood') {
          player.damage += 1;
          player.maxHp += 2;
          player.hp = Math.min(player.maxHp, player.hp + 2);
          vfx.burst(px, py - 10, 10, 24, { ramp: 'blood', idxLo: 2, idxHi: 4, spdLo: 45, spdHi: 120, e: 0.9 }, simRng);
          vfx.addRing(px, py, 38, rampAt('blood', 4), 20);
          addFlashLight(px, py - 10, 0xff3b52, 130, 2.5, 18);
          showToast('BLOOD SHRINE: +1 DMG & +2 MAX HP · GUARDIANS AWAKEN!', 200);
          // High-stakes cursed shrine ambush!
          const nextId = enemies.reduce((m, e) => Math.max(m, e.id), 0) + 1;
          for (let k = 0; k < 2; k++) {
            const ox = pr.tx + (k === 0 ? -2 : 2), oy = pr.ty + 1;
            if (!solidAt(ox, oy)) {
              const amb = createEnemy({ id: nextId + k, type: k === 0 ? 'wraith' : 'goblin', tx: ox, ty: oy, roomIndex: pr.roomIndex ?? 0, elite: false }, world.floor.seed, depth);
              amb.alert = true; amb.state = 'chase';
              enemies.push(amb);
              vfx.burst(amb.x, amb.y - 8, 8, 12, { ramp: 'blood', idxLo: 2, idxHi: 4, spdLo: 35, spdHi: 95, e: 0.9 }, simRng);
            }
          }
        } else {
          player.hp = player.maxHp;
          player.arcane = player.maxArcane;
          player.buffTimer = 720; // 12 seconds of glowing runic blade!
          vfx.burst(px, py - 10, 10, 24, { ramp: 'arcane', idxLo: 3, idxHi: 5, spdLo: 45, spdHi: 120, e: 0.95 }, simRng);
          vfx.addRing(px, py, 36, rampAt('arcane', 5), 20);
          addFlashLight(px, py - 10, 0x4ee8d4, 130, 2.5, 18);
          showToast('ARCANE SHRINE: FULL RESTORE & RUNIC BLADE SURGE!', 180);
          vfx.addPopup(px, py - 26, 'BLESSED!', rampAt('arcane', 5), 48);
        }
        pushStatus(true);
        return;
      }
    }
  }

  // ---- simulation ------------------------------------------------------------------
  function update(dt) {
    ticks++;
    input.update();
    if (input.pressed('view')) view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
    if (input.pressed('newFloor') && state === 'play') { descend(); return; }
    if (input.pressed('restart') && (player.action === 'dead' || state === 'play')) { restartRun(); return; }
    if (fadeDir) { fade = Math.max(0, Math.min(1, fade + fadeDir / FADE_TICKS)); if (fade === 0 || fade === 1) fadeDir = 0; }
    if (toastTimer > 0) toastTimer--;
    if (hurtFlash > 0) hurtFlash = Math.max(0, hurtFlash - 0.085);
    if (shakeMag > 0) shakeMag = Math.max(0, shakeMag * 0.82 - 0.12);
    if (state !== 'play' || !world) return;

    // Hit-stop freezes world motion briefly for crisp visceral combat impact
    if (hitStop > 0) {
      hitStop--;
      return;
    }

    // 1. Player inputs (dash, attack combo, arcane lance, interact)
    const axis = input.axis();
    if (player.action !== 'dead') {
      if (input.buffered('dash', 6) && player.tryDash(axis)) {
        input.consume('dash');
        audio.dash();
        vfx.burst(player.x, player.y, 2, 7, { ramp: 'arcane', idxLo: 2, idxHi: 4, spdLo: 15, spdHi: 55, e: 0.65, grav: 80 }, simRng);
      }
      if (input.buffered('attack', 8)) {
        const atk = player.tryAttack(mouseAimAngle());
        if (atk) {
          input.consume('attack');
          audio.slash(atk.step);
          swingHitSet.clear();
          lastSwingKey = `${ticks}:${atk.step}`;
          const dir = angleToFacing(atk.angle);
          const isHeavy = atk.heavy || player.buffTimer > 0;
          slashes.push({
            x: player.x + Math.cos(atk.angle) * 7,
            y: player.y - 6 + Math.sin(atk.angle) * 7,
            dir,
            heavy: isHeavy,
            style: 'hero',
            phase: atk.step,
            life: isHeavy ? 8 : 6,
            maxLife: isHeavy ? 8 : 6,
          });
          addFlashLight(
            player.x + Math.cos(atk.angle) * 14,
            player.y - 8 + Math.sin(atk.angle) * 14,
            isHeavy ? 0xffd36b : 0x5cf2dc,
            isHeavy ? 96 : 74,
            isHeavy ? 2.1 : 1.55,
            6,
          );
        }
      }
      if (input.buffered('cast', 6)) {
        const shot = player.tryCast(mouseAimAngle());
        if (shot) {
          input.consume('cast');
          audio.cast();
          projectiles.push({
            x: shot.x, y: shot.y,
            vx: Math.cos(shot.angle) * 235, vy: Math.sin(shot.angle) * 235,
            kind: 'arcane', dmg: player.damage + 1, owner: 'player', life: 68,
          });
          vfx.burst(shot.x, shot.y, 8, 8, { ramp: 'arcane', idxLo: 3, idxHi: 5, angle: shot.angle, spread: 0.6, spdLo: 40, spdHi: 95, e: 0.95 }, simRng);
          addFlashLight(shot.x, shot.y, 0x5cf2dc, 78, 1.8, 6);
        }
      }
      if (input.pressed('interact')) interactNearby();
    }

    // 2. Move player + drop ghostly Shadow Dash afterimages
    player.update(dt, axis, solidAt);
    if (player.action === 'dash' && player.actionTick % 3 === 1) {
      const pose = player.pose();
      ghosts.push({
        sprite: getSharedSprite('hero.figure', player.params(), 1).sprite,
        x: Math.round(player.x) - pose.anchor.x,
        y: Math.round(player.y) - pose.anchor.y,
        sortY: player.y - 1,
        life: 12, maxLife: 12,
        tint: [0.45, 0.95, 1.0],
      });
    }

    // 3. Resolve player melee sword active hit window (ticks 2..7)
    const inSlash = player.action === 'slash1' || player.action === 'slash2' || player.action === 'slash3';
    if (inSlash && player.actionTick >= 2 && player.actionTick <= 7) {
      const isFinisher = player.action === 'slash3';
      const isCritStrike = player.empowered;
      const heavy = isFinisher || isCritStrike;
      const reach = heavy ? 35 : 29;
      const baseDmg = player.damage + (isFinisher ? 1 : 0) + (player.buffTimer > 0 ? 1 : 0);
      const dmg = isCritStrike ? baseDmg * 2 : baseDmg;
      const fx = Math.cos(player.attackAngle), fy = Math.sin(player.attackAngle);

      for (const e of enemies) {
        if (!e.alive || swingHitSet.has(e.id)) continue;
        const dx = e.x - player.x, dy = (e.y - 4) - (player.y - 4);
        const d = Math.hypot(dx, dy);
        if (d > reach + e.radius) continue;
        const dot = d > 0.01 ? (dx * fx + dy * fy) / d : 1;
        if (dot > (heavy ? -0.25 : -0.05) || d < 14) {
          swingHitSet.add(e.id);
          const r = handleEnemyHit(e, dmg, player.x, player.y, { heavy, crit: isCritStrike, knockback: heavy ? 195 : 135 });
          if (r !== 'blocked' && r !== 'immune' && isCritStrike) player.empowered = false;
        }
      }
      // Smash destructible urns & crates inside slash arc!
      for (const pr of propSprites) {
        if (!pr.destructible || pr.broken) continue;
        const px = pr.tx * TILE + TILE / 2, py = pr.ty * TILE + TILE / 2;
        const dx = px - player.x, dy = py - player.y, d = Math.hypot(dx, dy);
        if (d <= reach + 6 && (d < 16 || (dx * fx + dy * fy) / d > -0.1)) {
          breakProp(pr, player.x, player.y);
        }
      }
    }

    // 4. Update enemies & resolve their attacks, telegraphs, spells & wall crashes
    updateEnemies(enemies, player, world.floor, solidAt, dt, {
      onAlert(e) {
        if (e.elite) showToast(`ENGAGED: ${e.name.toUpperCase()}`, 110);
      },
      onWindup(e) { audio.enemyWindup(e.type); },
      onTelegraph(tg) { vfx.addTelegraph(tg); },
      onEnemyAttack(e, kind) {
        if (kind === 'cleave' || kind === 'claw') {
          slashes.push({
            x: e.x + Math.cos(e.aimAngle) * 8,
            y: e.y - 6 + Math.sin(e.aimAngle) * 8,
            dir: angleToFacing(e.aimAngle),
            heavy: kind === 'cleave',
            style: 'enemy',
            phase: 0,
            life: 7, maxLife: 7,
          });
          audio.slash(kind === 'cleave' ? 2 : 0);
        } else if (kind === 'charge') {
          vfx.burst(e.x, e.y, 4, 10, { ramp: 'ember', idxLo: 3, idxHi: 5, spdLo: 30, spdHi: 80, e: 0.9 }, simRng);
        }
      },
      onHitPlayer(e, dmg) { handlePlayerDamage(dmg, e.x, e.y); },
      onSpawnProjectile(proj) {
        projectiles.push({
          x: proj.x, y: proj.y,
          vx: Math.cos(proj.angle) * proj.speed, vy: Math.sin(proj.angle) * proj.speed,
          kind: proj.kind, dmg: proj.dmg, owner: proj.owner, life: 130,
        });
        audio.cast();
      },
      onBlink(e, ox, oy, nx, ny) {
        vfx.burst(ox, oy - 8, 8, 12, { ramp: 'violet', idxLo: 2, idxHi: 4, spdLo: 30, spdHi: 90, e: 0.9 }, simRng);
        vfx.burst(nx, ny - 8, 8, 12, { ramp: 'violet', idxLo: 2, idxHi: 4, spdLo: 30, spdHi: 90, e: 0.9 }, simRng);
        addFlashLight(nx, ny - 8, 0xc864ff, 84, 2.0, 9);
        audio.dash();
      },
      onPhase(e) {
        vfx.burst(e.x, e.y - 10, 8, 10, { ramp: 'arcane', idxLo: 2, idxHi: 5, spdLo: 25, spdHi: 75, e: 0.85 }, simRng);
        audio.enemyWindup('wraith');
      },
      onVoidBurst(x, y, radius, dmg, e) {
        audio.slam();
        addShake(4.2);
        vfx.addRing(x, y, radius, rampAt('violet', 4), 16);
        vfx.burst(x, y, 6, 18, { ramp: 'violet', idxLo: 2, idxHi: 4, spdLo: 40, spdHi: 120, e: 0.95 }, simRng);
        addFlashLight(x, y, 0xc864ff, 110, 2.4, 12);
        if (Math.hypot(player.x - x, player.y - y) <= radius + 4) handlePlayerDamage(dmg, x, y);
      },
      onBruteSlam(e, x, y, radius) {
        audio.slam();
        addShake(6.5);
        vfx.addRing(x, y, radius, rampAt('ember', 5), 18);
        vfx.burst(x, y, 6, 24, { ramp: 'ember', idxLo: 3, idxHi: 6, spdLo: 50, spdHi: 145, e: 1.0 }, simRng);
        vfx.burst(x, y, 4, 12, { ramp: 'stone', idxLo: 2, idxHi: 4, spdLo: 30, spdHi: 90, e: 0.1 }, simRng);
        addFlashLight(x, y, 0xff8a30, 130, 2.8, 12);
        if (Math.hypot(player.x - x, player.y - y) <= radius) handlePlayerDamage(e.dmg, x, y);
        // Seismic slam shatters nearby urns & crates!
        for (const pr of propSprites) {
          if (!pr.destructible || pr.broken) continue;
          if (Math.hypot(pr.tx * TILE + 8 - x, pr.ty * TILE + 8 - y) <= radius + 6) breakProp(pr, x, y);
        }
      },
      onBruteWallCrash(e) {
        audio.slam();
        addShake(6.0);
        hitStop = Math.max(hitStop, 5);
        vfx.addPopup(e.x, e.y - 34, 'CRASH!', rampAt('gold', 3), 40);
        vfx.burst(e.x, e.y - 12, 10, 18, { ramp: 'stone', idxLo: 2, idxHi: 5, spdLo: 45, spdHi: 120, e: 0.2 }, simRng);
        vfx.burst(e.x, e.y - 12, 10, 12, { ramp: 'ember', idxLo: 4, idxHi: 6, spdLo: 45, spdHi: 110, e: 1.0 }, simRng);
        vfx.addRing(e.x, e.y - 4, 28, rampAt('gold', 3), 16);
      },
    });

    // 5. Update projectiles (player Arcane Lance & enemy Void Bolts)
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pj = projectiles[i];
      pj.life--;
      pj.x += pj.vx * dt;
      pj.y += pj.vy * dt;
      if (ticks % 2 === 0) {
        vfx.burst(pj.x, pj.y, 8, 1, { ramp: pj.kind === 'arcane' ? 'arcane' : 'violet', idxLo: 3, idxHi: 4, spdLo: 5, spdHi: 18, lifeLo: 6, lifeHi: 12, e: 0.85, grav: 20 }, simRng);
      }
      const tx = Math.floor(pj.x / TILE), ty = Math.floor((pj.y + 4) / TILE);
      let remove = pj.life <= 0 || tx < 0 || ty < 0 || tx >= world.floor.w || ty >= world.floor.h || world.floor.grid[ty * world.floor.w + tx] === 0;

      // Collide with blocking solid props (pillars/urns/crates)
      if (!remove) {
        for (const pr of propSprites) {
          if (!pr.blocks) continue;
          if (pr.tx === tx && pr.ty === ty) {
            if (pr.destructible && pj.owner === 'player') breakProp(pr, pj.x, pj.y);
            remove = true;
            break;
          }
        }
      }
      if (!remove && pj.owner === 'player') {
        for (const e of enemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - pj.x, (e.y - 8) - pj.y) <= e.radius + 7) {
            handleEnemyHit(e, pj.dmg, pj.x, pj.y, { pierceShield: true, heavy: false, knockback: 110, fromSpell: true });
            remove = true;
            break;
          }
        }
      } else if (!remove && pj.owner === 'enemy') {
        if (Math.hypot(player.x - pj.x, (player.y - 8) - pj.y) <= 10) {
          handlePlayerDamage(pj.dmg, pj.x, pj.y);
          remove = true;
        }
      }
      if (remove) {
        vfx.burst(pj.x, pj.y, 8, 8, { ramp: pj.kind === 'arcane' ? 'arcane' : 'violet', idxLo: 2, idxHi: 4, spdLo: 25, spdHi: 85, e: 0.9 }, simRng);
        projectiles.splice(i, 1);
      }
    }

    // 6. Update dynamic floor spike traps (hurts both player and enemies!)
    for (const tr of traps) {
      if (tr.hitCd > 0) tr.hitCd--;
      const cyc = (ticks + tr.phaseOffset) % 180;
      tr.state = cyc < 100 ? 'retracted' : cyc < 136 ? 'primed' : 'extended';
      if (tr.state === 'extended' && tr.hitCd <= 0) {
        const tx = tr.tx * TILE + 8, ty = tr.ty * TILE + 10;
        if (Math.hypot(player.x - tx, player.y - ty) < 9) {
          handlePlayerDamage(1, tx, ty);
          tr.hitCd = 20;
        }
        for (const e of enemies) {
          if (!e.alive || e.type === 'wraith') continue;
          if (Math.hypot(e.x - tx, e.y - ty) < e.radius + 6) {
            handleEnemyHit(e, 4, tx, ty, { pierceShield: true, knockback: 75, fromTrap: true });
            tr.hitCd = 22;
            break;
          }
        }
      }
    }

    // 7. Update pickups (magnetized collection!)
    for (let i = pickups.length - 1; i >= 0; i--) {
      const pk = pickups[i];
      pk.age++;
      pk.x += pk.vx * dt; pk.y += pk.vy * dt;
      pk.vx *= 0.86; pk.vy *= 0.86;
      pk.z += pk.vz * dt; pk.vz -= 340 * dt;
      if (pk.z < 0) { pk.z = 0; pk.vz *= -0.35; }
      const d = Math.hypot(player.x - pk.x, player.y - pk.y);
      if (pk.age > 12 && d < 42) {
        pk.x += ((player.x - pk.x) / (d || 1)) * 165 * dt;
        pk.y += ((player.y - pk.y) / (d || 1)) * 165 * dt;
      }
      if (pk.age > 10 && d < 12) {
        if (pk.kind === 'heart') {
          const heal = Math.min(2, player.maxHp - player.hp);
          player.hp = Math.min(player.maxHp, player.hp + 2);
          audio.pickup('heart');
          vfx.addPopup(player.x, player.y - 24, heal > 0 ? `+${heal} HP` : 'FULL', rampAt('blood', 4), 28);
          vfx.burst(pk.x, pk.y, 4, 8, { ramp: 'blood', idxLo: 2, idxHi: 4, spdLo: 20, spdHi: 60, e: 0.7 }, simRng);
        } else {
          player.gold += 5;
          audio.pickup('gold');
          vfx.addPopup(pk.x, pk.y - 16, '+5', rampAt('gold', 3), 24);
          vfx.burst(pk.x, pk.y, 4, 6, { ramp: 'gold', idxLo: 2, idxHi: 3, spdLo: 20, spdHi: 55, e: 0.8 }, simRng);
        }
        pickups.splice(i, 1);
      }
    }

    // 8. Decay temporary combat FX (slash arcs, dash ghosts, combat flash lights) + ambient brazier embers
    for (let i = slashes.length - 1; i >= 0; i--) { slashes[i].life--; if (slashes[i].life <= 0) slashes.splice(i, 1); }
    for (let i = ghosts.length - 1; i >= 0; i--) { ghosts[i].life--; if (ghosts[i].life <= 0) ghosts.splice(i, 1); }
    for (let i = tempLights.length - 1; i >= 0; i--) {
      const tl = tempLights[i];
      tl.life--;
      tl.intensity = tl.maxIntensity * (tl.life / tl.maxLife);
      if (tl.life <= 0) tempLights.splice(i, 1);
    }
    if (ticks % 12 === 0) {
      // Gentle rising ember motes from visible lit braziers!
      for (const pr of propSprites) {
        if (pr.art === 'dungeon.brazier' && pr.params?.lit && simRng.chance(0.35)) {
          const bx = pr.tx * TILE + 8, by = pr.ty * TILE + 4;
          if (Math.abs(bx - player.x) < 260 && Math.abs(by - player.y) < 180) {
            vfx.burst(bx, by, 14, 1, { ramp: 'ember', idxLo: 4, idxHi: 6, spdLo: 3, spdHi: 12, vzLo: 18, vzHi: 35, grav: -6, lifeLo: 24, lifeHi: 44, size: 1, e: 1.0 }, simRng);
          }
        }
      }
    }
    vfx.update(dt);

    // 9. Track room discovery, interactable prompts, and stairwell descent
    const fx = Math.floor(player.x / TILE), fy = Math.floor((player.y - 2) / TILE);
    const curRoom = world.floor.roomOf ? world.floor.roomOf[fy * world.floor.w + fx] : -1;
    if (curRoom >= 0) {
      discoveredRooms.add(curRoom);
      if (curRoom !== lastRoomIdx) {
        lastRoomIdx = curRoom;
        const arch = world.floor.rooms[curRoom]?.archetype;
        if (arch && arch !== 'start') showToast(ARCH_LABELS[arch]?.toUpperCase() ?? '', 95);
      }
    }

    // Check nearby interactive chests / altars for crisp HUD prompt
    promptText = '';
    if (player.action !== 'dead') {
      for (const pr of propSprites) {
        if (!pr.interactive) continue;
        if (pr.interactive === 'chest' && pr.open) continue;
        if (pr.interactive === 'altar' && pr.used) continue;
        if (Math.hypot(player.x - (pr.tx * TILE + 8), player.y - (pr.ty * TILE + 8)) <= 28) {
          promptText = pr.interactive === 'chest'
            ? '[E] Open Treasure Chest'
            : pr.params.kind === 'blood' ? '[E] Claim Blood Shrine (Power & Ambush!)' : '[E] Claim Arcane Shrine (Restore & Surge)';
          break;
        }
      }
    }

    const { tx, ty } = world.floor.stairs;
    if (player.action !== 'dead' && fx >= tx && fx <= tx + 1 && fy >= ty && fy <= ty + 1) descend();

    if (ticks % 4 === 0) pushStatus(false);
  }

  // ---- drawing -------------------------------------------------------------------
  function render(alpha) {
    if (!world) return;
    const t = cameraTarget(alpha);
    const sx = shakeMag > 0.2 ? Math.round((simRng.float() * 2 - 1) * shakeMag) : 0;
    const sy = shakeMag > 0.2 ? Math.round((simRng.float() * 2 - 1) * shakeMag) : 0;
    cam.x = Math.max(0, Math.min(world.floor.w * TILE - VIEW_W, t.x + sx));
    cam.y = Math.max(0, Math.min(world.floor.h * TILE - VIEW_H, t.y + sy));

    // Update hero sprite
    const pose = player.pose();
    if (!heroSprite) heroSprite = renderer.createSprite(pose.buf);
    else if (pose.key !== heroKey) heroSprite.update(pose.buf);
    heroKey = pose.key;
    const hx = player.px + (player.x - player.px) * alpha, hy = player.py + (player.y - player.py) * alpha;
    const heroBlink = player.iframeTimer > 0 && player.action !== 'dash' && ((ticks >> 1) & 1);
    const heroDraw = {
      sprite: heroSprite,
      x: Math.round(hx) - pose.anchor.x,
      y: Math.round(hy) - pose.anchor.y,
      sortY: hy,
      flash: player.flashTimer > 0 ? 0.85 : 0,
      alpha: heroBlink ? 0.45 : 1,
      tint: player.buffTimer > 0 ? [0.95, 1.12, 1.18] : null,
    };

    // Rasterize dynamic pixel VFX buffers & upload once per frame
    vfx.rasterize(cam, enemies, player, ticks);
    groundFxSprite.update(vfx.groundBuf);
    airFxSprite.update(vfx.airBuf);

    const animFrame = (ticks / 9) | 0;
    const margin = 56;
    const onScreen = (x, y, w, h) => x < cam.x + VIEW_W + margin && x + w > cam.x - margin && y < cam.y + VIEW_H + margin && y + h > cam.y - margin;

    /** @type {any[]} */ const sprites = [
      { sprite: groundFxSprite, x: cam.x, y: cam.y, sortY: -1e9 },
    ];

    // Dynamic floor spike traps (below actors)
    for (const tr of traps) {
      const tx = tr.tx * TILE, ty = tr.ty * TILE;
      if (!onScreen(tx, ty, TILE, TILE)) continue;
      const entry = getSharedSprite('dungeon.spikes', { state: tr.state }, 1);
      sprites.push({ sprite: entry.sprite, x: tx, y: ty, sortY: -1e8 });
    }

    // Props (with live 4-frame flickering flames on braziers & torches and bobbing altar crystals!)
    for (const s of propSprites) {
      if (!onScreen(s.x, s.y, s.buf.w, s.buf.h)) continue;
      let sp = s.sprite;
      if (s.art === 'dungeon.brazier' && s.params?.lit) {
        sp = getSharedSprite('dungeon.brazier', { lit: true, frame: (animFrame + (s.id & 3)) & 3 }, 1).sprite;
      } else if (s.art === 'dungeon.torch') {
        sp = getSharedSprite('dungeon.torch', { frame: (animFrame + (s.id & 3)) & 3 }, 1).sprite;
      } else if (s.art === 'dungeon.altar' && !s.used) {
        sp = getSharedSprite('dungeon.altar', { kind: s.params.kind, used: false, frame: animFrame & 3 }, 1).sprite;
      }
      sprites.push({ sprite: sp, x: s.x, y: s.y, sortY: s.sortY });
    }

    // Shadow Dash afterimages
    for (const g of ghosts) {
      sprites.push({ sprite: g.sprite, x: g.x, y: g.y, sortY: g.sortY, alpha: (g.life / g.maxLife) * 0.65, tint: g.tint });
    }

    // Hero
    sprites.push(heroDraw);

    // Enemies
    for (const e of enemies) {
      if (!e.alive) continue;
      const ex = e.px + (e.x - e.px) * alpha, ey = e.py + (e.y - e.py) * alpha;
      const ep = e.pose();
      const dx = Math.round(ex) - ep.anchor.x, dy = Math.round(ey) - ep.anchor.y;
      if (!onScreen(dx, dy, ep.buf.w, ep.buf.h)) continue;
      if (!e.sprite) e.sprite = renderer.createSprite(ep.buf);
      else if (e.poseKey !== ep.key) e.sprite.update(ep.buf);
      e.poseKey = ep.key;
      sprites.push({
        sprite: e.sprite,
        x: dx, y: dy, sortY: ey,
        flash: e.flashTimer > 0 ? 0.9 : (e.state === 'windup' && ((ticks >> 2) & 1) ? 0.25 : 0),
        alpha: e.alpha,
        tint: e.elite ? [1.12, 1.04, 0.92] : null,
      });
    }

    // Pickups (bobbing hearts & gleaming coins)
    for (const pk of pickups) {
      const bob = Math.sin(ticks * 0.14 + pk.x) * 1.5;
      const entry = getSharedSprite(pk.kind === 'heart' ? 'fx.heart' : 'fx.gold', {}, 1);
      sprites.push({
        sprite: entry.sprite,
        x: Math.round(pk.x) - entry.anchor.x,
        y: Math.round(pk.y - pk.z - bob) - entry.anchor.y,
        sortY: pk.y,
      });
    }

    // Sweeping sword slash arcs
    for (const sl of slashes) {
      const entry = getSharedSprite('fx.slash', { dir: sl.dir, heavy: sl.heavy, style: sl.style, phase: sl.phase }, 1);
      sprites.push({
        sprite: entry.sprite,
        x: Math.round(sl.x) - entry.anchor.x,
        y: Math.round(sl.y) - entry.anchor.y,
        sortY: sl.y + 18,
        alpha: Math.min(1, (sl.life / sl.maxLife) * 1.35),
      });
    }

    // Flying magic projectiles
    for (const pj of projectiles) {
      const entry = getSharedSprite('fx.orb', { kind: pj.kind }, 1);
      sprites.push({
        sprite: entry.sprite,
        x: Math.round(pj.x) - entry.anchor.x,
        y: Math.round(pj.y) - entry.anchor.y,
        sortY: pj.y + 12,
      });
    }

    // Topmost air particles, pixel damage numbers & crisp enemy HP bars
    sprites.push({ sprite: airFxSprite, x: cam.x, y: cam.y, sortY: 1e9 });
    sprites.sort((a, b) => a.sortY - b.sortY);

    // Gather dynamic lights (lantern + level braziers/torches/shrines + enemies + projectiles + combat flashes!)
    const time = ticks * STEP;
    const cx = cam.x + VIEW_W / 2, cy = cam.y + VIEW_H / 2;
    const lights = world.lights
      .filter((l) => Math.abs(l.x - cx) < VIEW_W / 2 + l.radius && Math.abs(l.y - cy) < VIEW_H / 2 + l.radius)
      .map((l) => ({ ...l, radius: l.radius * radiusGain, intensity: l.intensity * lightGain * (1 + l.flicker * flick(time, l.x * 0.13 + l.y * 0.07)) }));

    for (const e of enemies) {
      if (!e.alive) continue;
      const el = e.light(alpha);
      if (el && Math.abs(el.x - cx) < VIEW_W / 2 + el.radius && Math.abs(el.y - cy) < VIEW_H / 2 + el.radius) {
        lights.push({ ...el, intensity: el.intensity * lightGain * (1 + el.flicker * flick(time, e.id * 1.7)) });
      }
    }
    for (const pj of projectiles) {
      const col = pj.kind === 'arcane' ? 0x54f0dc : 0xc864ff;
      lights.push({ x: pj.x, y: pj.y, z: 18, radius: 68, color: col, intensity: 1.7 * lightGain, flicker: 0 });
    }
    for (const tl of tempLights) {
      lights.push({ ...tl, intensity: tl.intensity * lightGain });
    }
    const lantern = player.light(alpha);
    if (lantern) lights.unshift({ ...lantern, intensity: lantern.intensity * lightGain * lanternGain * (1 + lantern.flicker * flick(time, 0.5)) });
    lights.sort((a, b) => dist2(a, cx, cy) - dist2(b, cx, cy));

    renderer.render({ cam, sprites, lights, ambient, view, fade, hurt: hurtFlash });
  }

  const loop = createLoop({ update, render });
  if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => { if (e.code === 'KeyP' && !e.repeat) loop.pause(!loop.paused); });

  // ---- status + debug handle ----------------------------------------------------------
  function pushStatus(force = false) {
    if (!o.onStatus) return;
    const alive = enemies.filter((e) => e.alive);
    const curRoom = world && world.floor.roomOf
      ? world.floor.roomOf[Math.max(0, Math.min(world.floor.h - 1, Math.floor((player.y - 2) / TILE))) * world.floor.w + Math.max(0, Math.min(world.floor.w - 1, Math.floor(player.x / TILE)))]
      : -1;
    const arch = curRoom >= 0 ? world.floor.rooms[curRoom]?.archetype : null;
    o.onStatus({
      depth, seed: runSeed, floorSeed: floorSeed(depth), state, view,
      hp: player.hp, maxHp: player.maxHp,
      stamina: Math.round(player.stamina), maxStamina: player.maxStamina,
      arcane: player.arcane, maxArcane: player.maxArcane,
      damage: player.damage, gold: player.gold, kills: player.kills,
      combo: player.comboCount, empowered: player.empowered, buffTimer: player.buffTimer,
      dead: player.action === 'dead',
      enemiesAlive: alive.length, enemiesTotal: enemies.length,
      roomName: arch ? ARCH_LABELS[arch] : 'Corridor',
      toast: toastTimer > 0 ? toastText : '',
      prompt: promptText,
      minimap: world ? {
        w: world.floor.w, h: world.floor.h,
        rooms: world.floor.rooms, discovered: discoveredRooms,
        grid: world.floor.grid,
        stairs: world.floor.stairs,
        playerTx: player.x / TILE, playerTy: player.y / TILE,
        enemies: alive.filter((e) => discoveredRooms.has(e.roomIndex)).map((e) => ({ tx: e.x / TILE, ty: e.y / TILE, elite: e.elite })),
      } : null,
      force,
    });
  }

  const game = {
    get ready() { return state === 'play' && !!world; },
    get state() { return state; },
    get view() { return view; },
    views: VIEWS,
    loop, renderer, player, audio,
    get world() { return world; },
    get enemies() { return enemies; },

    async boot() {
      depth = 0; state = 'loading';
      commit(await requestFloor(floorSeed(0), 0, !!o.paused));
      fade = o.paused ? 0 : 1;
      if (o.paused) loop.pause(true);
      loop.start();
      render(1);
    },

    info() {
      const alive = enemies.filter((e) => e.alive);
      return {
        state, depth, runSeed, floorSeed: floorSeed(depth), tick: ticks, view,
        x: Math.round(player.x * 100) / 100, y: Math.round(player.y * 100) / 100, facing: player.facing, frame: player.frame,
        hp: player.hp, maxHp: player.maxHp, gold: player.gold, kills: player.kills,
        enemiesAlive: alive.length, enemiesTotal: enemies.length,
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
      render(1);
      view = prev;
      const f = renderer.readFrame();
      const c = document.createElement('canvas');
      c.width = f.w; c.height = f.h;
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(f.rgba.buffer), f.w, f.h), 0, 0);
      return c.toDataURL('image/png');
    },
    async descend() { await descend(loop.paused); return game.info(); },
    async restart() { await restartRun(loop.paused); return game.info(); },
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
