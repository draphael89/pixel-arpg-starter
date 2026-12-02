// Enemy types and their behaviour. Each type is a state machine with a readable telegraph
// before every attack, a punish window after it, and one trait that changes how you fight it:
//
//   skeleton  sword lunge; falls into a bone pile that rises again unless you smash it;
//             elites carry a shield that blocks hits from the front
//   gnawer    fast pack rats that circle, take turns darting in, and back off
//   hexer     keeps its distance, casts fans of violet bolts (slash a bolt to send it back),
//             blinks away when you close in
//   brute     slow and heavy, shrugs off light hits; a telegraphed ground slam, and a charge
//             that leaves it stunned if it hits a wall
//
// The tells share one language (docs/COMBAT.md): through every windup the attacker wears a
// crimson rim, its inside turning hot amber through the second half (the game draws both from
// `tell`, the windup length per state); a glint flashes on the weapon about 10 ticks before it
// lands; and the brute's big attacks also mark the floor (a ring for the slam, a lane for the
// charge). Hit flashes are white and the hero's trail is teal, so red and amber on an enemy
// only ever mean "this is about to hurt you".
//
// DOM-free: the sim (src/game/sim.js) runs these in the page and in Node checks. `c` is the
// sim's context (see makeContext in sim.js).

export const ENEMY_TYPES = {
  skeleton: {
    art: 'enemy.skeleton', hp: 30, speed: 42, dmg: 17, feet: { hw: 4, up: 3, down: 1 }, radius: 6, mass: 1, poise: 24, armorAt: 8,
    aggro: 128, height: 22, gore: 'bone', shield: true,
    tell: { windup: (e) => (e.elite ? 18 : 26) },
    think: thinkSkeleton, pose: poseSkeleton,
  },
  gnawer: {
    art: 'enemy.gnawer', hp: 9, speed: 86, dmg: 6, feet: { hw: 4, up: 2, down: 1 }, radius: 6, mass: 0.6, poise: 0, armorAt: 99,
    aggro: 150, height: 11, gore: 'blood',
    tell: { crouch: (e) => (e.elite ? 7 : 11) },
    think: thinkGnawer, pose: poseSimple({ crouch: 'windup', dart: 'attack', retreat: 'walk' }),
  },
  hexer: {
    art: 'enemy.hexer', hp: 22, speed: 36, dmg: 12, feet: { hw: 4, up: 3, down: 1 }, radius: 5, mass: 0.9, poise: 8, armorAt: 99,
    aggro: 170, height: 22, gore: 'hex',
    tell: { cast: (e) => (e.elite ? 26 : 36) },
    think: thinkHexer, pose: poseSimple({ cast: 'cast', recover: 'recover', blink: 'blink' }, { cast: (e) => (e.elite ? 26 : 36), recover: 20, blink: 20 }),
  },
  brute: {
    art: 'enemy.brute', hp: 80, speed: 28, dmg: 26, feet: { hw: 6, up: 4, down: 1 }, radius: 9, mass: 3, poise: 42, armorAt: 16,
    aggro: 140, height: 30, gore: 'blood',
    tell: { slam: (e) => (e.elite ? 30 : 40), paw: (e) => (e.elite ? 22 : 30) },
    think: thinkBrute, pose: poseSimple({ slam: 'windup', smash: 'attack', paw: 'paw', charge: 'charge', stunned: 'stun', recover: 'recover' },
      { slam: (e) => (e.elite ? 30 : 40), smash: 6, paw: 10, charge: 7, stunned: 28, recover: (e) => (e.elite ? 26 : 38) }, { paw: true, charge: true, stunned: true }),
  },
};

const ELITE = { hp: 1.6, dmg: 1.25, speed: 1.12 };

/** how far into its current tell an enemy is, 0..1, or -1 when it isn't telling (the game tints it by this) */
export function tellProgress(e) {
  const f = e.def.tell?.[e.state];
  if (!f) return -1;
  return Math.min(1, e.st / f(e));
}

/** states in which an enemy can be hit and staggered like a living thing */
/** the brute's charge: how long it runs, how fast at tick t (it gathers speed over 6 ticks), and
 * its lane's half-width, the body's own (the hit test and the floor marking both use it) */
export const CHARGE_TICKS = 70, LANE_W = 12;
export const chargeSpeed = (elite, t) => (elite ? 190 : 165) * Math.min(1, 0.4 + t / 10);
export const ALIVE = (e) => !['die', 'dead', 'pile', 'rise', 'blinkout'].includes(e.state);
/** still in the fight: alive, or bones that will rise again. Sealed stairs and locked rooms
 * stay shut while any of theirs is present, and the HUD counts by the same rule */
export const PRESENT = (e) => !e.removed && (ALIVE(e) || e.state === 'pile' || e.state === 'rise' || e.state === 'die');

// ---- skeleton ---------------------------------------------------------------------------

function thinkSkeleton(e, c) {
  const P = c.player, d = c.dist(e, P), a = c.angleTo(e, P), el = e.elite;
  switch (e.state) {
    case 'idle': c.wander(e); if (c.notices(e)) c.go(e, 'notice'); break;
    case 'notice': c.stop(e); e.ang = a; if (e.st >= 16) c.go(e, 'chase'); break;
    case 'chase':
      // without an attack token, hold off at the edge of reach and wait for a turn
      if (d < 44 && !c.hasToken(e) && !c.takeToken(e)) { c.circle(e, 40, e.speed * 0.6); break; }
      c.chase(e, e.speed, 12);
      if (d < 34 && e.cd <= 0 && c.los(e, P) && c.takeToken(e)) c.go(e, 'windup');
      break;
    case 'windup': {
      const dur = el ? 18 : 26;
      c.stop(e);
      if (e.st < dur * 0.6) e.ang = a;          // track, then commit to the swing
      // a sword lunge needs no floor mark: the tint and the glint carry it (a skeleton crowd would bury the floor in arcs)
      if (e.st === dur - 10) c.glint(e);
      if (e.st >= dur) { e.swung = false; c.go(e, 'attack'); c.event('lunge', e); }
      break;
    }
    case 'attack': {
      const k = Math.max(0, 1 - e.st / 7);
      c.drive(e, e.ang, 175 * k);                // the lunge
      if (e.st === 2) c.fx.slash({ x: e.x, y: e.y, z: 11, from: e.ang - 1.2, to: e.ang + 1.1, r: 17, dur: 4, ramp: 'blood', hi: 2, edge: 0xece4cf, width: 3, linger: 3 });
      if (e.st >= 2 && e.st <= 6 && !e.swung && c.strike(e, { reach: 22, arc: 1.15, dmg: e.dmg, knock: 130 })) e.swung = true;
      if (e.st >= 12) c.go(e, 'recover');
      break;
    }
    case 'recover': c.stop(e); if (e.st >= (el ? 22 : 34)) { e.cd = 36 + c.rng.int(0, 36); c.dropToken(e); c.go(e, 'chase'); } break;
    case 'hurt': c.stop(e); c.dropToken(e); if (e.ring) { e.ring.done = true; e.ring = null; } if (e.st >= 14) c.go(e, 'chase'); break;
    case 'die': c.stop(e); c.dropToken(e); if (e.st >= 24) c.go(e, 'pile'); break;
    case 'pile': {
      c.stop(e);
      // an ambush lies still until the player comes close; a fallen skeleton rises on a timer.
      // Either way the bones rattle and a violet glint shows before they stand.
      const riseAt = e.ambush ? (e.woke ?? Infinity) : el ? 220 : 310;
      if (e.ambush && e.woke === undefined && c.dist(e, P) < 70 && c.los(e, P)) { e.woke = e.st + 24; c.event('rattle', e); }
      if (e.st === riseAt - 20) c.glint(e, { ramp: 'hex', hi: 4, z: 4 });
      if (e.st >= riseAt - 20 && e.st % 4 === 0) c.fx.burst(e.x, e.y, 2, { n: 2, ramp: 'bone', i: [0, 1], speed: [0.2, 0.6], up: [0.6, 1.2], life: [8, 12] });
      if (e.st >= riseAt) { c.go(e, 'rise'); c.event('rise', e); }
      break;
    }
    case 'rise':
      c.stop(e);
      // an ambusher rises whole; a skeleton put down once comes back at half health
      if (e.st >= 24) { e.hp = e.ambush && !e.downed ? e.maxHp : Math.ceil(e.maxHp * 0.5); e.ambush = false; e.alerted = true; e.poiseLeft = e.def.poise; e.cd = 30; c.go(e, 'chase'); }
      break;
  }
}

function poseSkeleton(e) {
  switch (e.state) {
    case 'windup': return { pose: 'windup', frame: e.st < (e.elite ? 9 : 13) ? 0 : 1 };
    case 'attack': return { pose: 'attack', frame: e.st < 5 ? 0 : 1 };
    case 'recover': return { pose: 'recover', frame: 0 };
    case 'hurt': return { pose: 'hurt', frame: 0 };
    case 'die': return { pose: 'die', frame: Math.min(2, (e.st / 8) | 0) };
    case 'pile': return { pose: 'pile', frame: 0 };
    case 'rise': return { pose: 'die', frame: Math.max(0, 2 - ((e.st / 8) | 0)) };
    default: return { pose: 'walk', frame: e.frame, moving: e.moving };
  }
}

// ---- gnawer -----------------------------------------------------------------------------

function thinkGnawer(e, c) {
  const P = c.player, d = c.dist(e, P), a = c.angleTo(e, P);
  switch (e.state) {
    case 'idle': c.wander(e, 0.5); if (c.notices(e)) { c.go(e, 'circle'); c.event('squeak', e); } break;
    case 'circle': {
      // orbit at a jittered radius, drifting in; only two dart at once
      if (!c.los(e, P) || d > 90) { c.chase(e, e.speed, 0); break; }
      const want = 36 + 8 * Math.sin((c.tick + e.uid * 37) / 23);
      const radial = (d - want) / 12;
      const tang = a + e.spin * (Math.PI / 2);
      c.driveXY(e, Math.cos(tang) * 0.9 + Math.cos(a) * radial, Math.sin(tang) * 0.9 + Math.sin(a) * radial, e.speed * 0.85);
      // they prefer to bite from behind: a rat in front of the hero waits longer for its turn
      const behind = Math.abs(c.angDiff(c.playerFacingAng(), c.angleTo(P, e))) > 1.7;
      if (e.cd <= (behind ? 0 : -50) && d < 60 && c.count((o) => o.type === 'gnawer' && (o.state === 'crouch' || o.state === 'dart')) < 2) { e.ang = a; c.go(e, 'crouch'); }
      e.cd--;
      break;
    }
    case 'crouch': {
      const dur = e.elite ? 7 : 11;
      c.stop(e); e.ang = a;
      // a rat's bite is short and fast: its tint and glint carry it, with no mark on the floor (a pack would litter it)
      if (e.st === 1) c.glint(e, { size: 3, z: 6 });
      if (e.st >= dur) { if (e.ring) e.ring.done = true; e.ring = null; e.swung = false; c.go(e, 'dart'); c.event('bite', e); }
      break;
    }
    case 'dart':
      c.drive(e, e.ang, 215 * Math.max(0.2, 1 - e.st / 12));
      if (!e.swung && e.st >= 1 && c.strike(e, { reach: 14, arc: 1.4, dmg: e.dmg, knock: 70 })) e.swung = true;
      if (e.st >= 12 || e.wallHit) { e.spin = c.rng.chance(0.5) ? 1 : -1; c.go(e, 'retreat'); }
      break;
    case 'retreat':
      c.drive(e, a + Math.PI + e.spin * 0.6, e.speed * 0.9);
      if (e.st >= 22) { e.cd = 40 + c.rng.int(0, 50); c.go(e, 'circle'); }
      break;
    case 'hurt': c.stop(e); if (e.ring) { e.ring.done = true; e.ring = null; } if (e.st >= 10) c.go(e, 'retreat'); break;
  }
}

// ---- hexer ------------------------------------------------------------------------------

function thinkHexer(e, c) {
  const P = c.player, d = c.dist(e, P), a = c.angleTo(e, P), el = e.elite;
  switch (e.state) {
    case 'idle': c.wander(e, 0.3); if (c.notices(e)) c.go(e, 'notice'); break;
    case 'notice': c.stop(e); e.ang = a; if (e.st >= 14) c.go(e, 'keep'); break;
    case 'keep': {
      e.ang = a;
      if (d < 34 && e.blinkCd <= 0) { c.go(e, 'blink'); c.event('blink', e); break; }
      if (!c.los(e, P)) { c.chase(e, e.speed, 0); break; }
      // with a brute or skeleton nearby, cast from behind it: the tank takes the hits
      const tank = c.nearestAlly(e, (o) => o.type === 'brute' || o.type === 'skeleton', 110);
      if (tank) {
        const ta = c.angleTo(P, tank), gx = tank.x + Math.cos(ta) * 34, gy = tank.y + Math.sin(ta) * 26;
        if (Math.hypot(gx - e.x, gy - e.y) > 8) c.driveXY(e, gx - e.x, gy - e.y, e.speed); else c.stop(e);
      } else {
        // hold 90-130 px away, sidestepping
        const radial = d < 90 ? -1 : d > 130 ? 0.8 : 0;
        const side = Math.sin((c.tick + e.uid * 53) / 40) > 0 ? 1 : -1;
        c.driveXY(e, Math.cos(a) * radial + Math.cos(a + side * Math.PI / 2) * 0.5, Math.sin(a) * radial + Math.sin(a + side * Math.PI / 2) * 0.5, e.speed);
      }
      if (e.cd <= 0 && d < 180) c.go(e, 'cast');
      break;
    }
    case 'cast': {
      const dur = el ? 26 : 36;
      c.stop(e); e.ang = a;
      // hands gather light over the cast: the light is the telegraph
      if (e.st % 3 === 0) c.fx.light(e.x, e.y - 12, 18, 30 + e.st, 0xb04fd0, 0.6 + e.st / dur, 4);
      if (e.st % 4 === 0) c.fx.burst(e.x + Math.cos(a) * 5, e.y + Math.sin(a) * 3, 13, { n: 2, ramp: 'hex', i: [3, 5], speed: [0.2, 0.6], up: [0.1, 0.5], life: [8, 14], e: 1, g: -0.02 });
      if (e.st === dur - 10) c.glint(e, { ramp: 'hex', hi: 5, z: 14 });
      if (e.st >= dur) {
        const n = el ? 5 : 3, spread = el ? 0.32 : 0.26;
        for (let k = 0; k < n; k++) c.shoot(e, a + (k - (n - 1) / 2) * spread, { speed: el ? 1.9 : 1.6, dmg: e.dmg });
        c.event('cast', e);
        c.go(e, 'recover');
      }
      break;
    }
    case 'recover': c.stop(e); if (e.st >= 20) { e.cd = 90 + c.rng.int(0, 50); c.go(e, 'keep'); } break;
    case 'blink':
      c.stop(e);
      if (e.st === 10) { c.blinkAway(e); }
      if (e.st >= 20) { e.blinkCd = 170; e.cd = Math.min(e.cd, 30); c.go(e, 'keep'); }
      break;
    case 'hurt': c.stop(e); if (e.st >= 12) c.go(e, e.blinkCd <= 0 ? 'blink' : 'keep'); break;
  }
}

// ---- brute ------------------------------------------------------------------------------

function thinkBrute(e, c) {
  const P = c.player, d = c.dist(e, P), a = c.angleTo(e, P), el = e.elite;
  switch (e.state) {
    case 'idle': c.wander(e, 0.3); if (c.notices(e)) { c.go(e, 'notice'); c.event('roar', e); if (c.seen(e.x, e.y)) c.fx.addTrauma(0.15); } break;
    case 'notice': c.stop(e); e.ang = a; if (e.st >= 22) c.go(e, 'chase'); break;
    case 'chase':
      c.chase(e, e.speed, 0);
      if (d < 44 && e.cd <= 0) { e.ang = a; c.go(e, 'slam'); }
      else if (d > 76 && d < 190 && e.chargeCd <= 0 && c.clearPath(e, P)) { e.ang = a; c.go(e, 'paw'); }
      break;
    case 'slam': {
      const dur = el ? 30 : 40;
      c.stop(e);
      if (e.st < dur * 0.5) e.ang = a;
      const tx = e.x + Math.cos(e.ang) * 16, ty = e.y + Math.sin(e.ang) * 16 * 0.55 + 2;
      if (!e.ring) e.ring = c.fx.ring({ x: tx, y: ty, r: 28, ramp: 'blood', i: 1, e: 0.7 });
      e.ring.x = tx; e.ring.y = ty; e.ring.p = e.st / dur;
      if (e.st === dur - 10) c.glint(e, { z: 40, size: 5 });
      if (e.st >= dur) { e.ring.done = true; e.ring = null; e.slamAt = [tx, ty]; c.go(e, 'smash'); }
      break;
    }
    case 'smash':
      c.stop(e);
      if (e.st === 2) {
        const [tx, ty] = e.slamAt;
        c.quake(tx, ty, 28, e.dmg, 190, e);
      }
      if (e.st >= 10) c.go(e, 'recover');
      break;
    case 'paw': {
      const dur = el ? 22 : 30;
      c.stop(e);
      // the lane it will run: the charge's own movement played ahead from here, aimed until 8
      // ticks before it goes, and drawn on the floor exactly where it will hit (dashed, then solid)
      if (e.st < dur - 8 || !e.lane) { e.ang = a; e.lane = c.planLane(e, e.ang, (t) => chargeSpeed(el, t), CHARGE_TICKS, LANE_W); }
      if (!e.ring) e.ring = c.fx.ring({ x: e.x, y: e.y, r: 0, ang: e.ang, lane: true, ramp: 'blood', i: 1, e: 0.55, steady: true });
      Object.assign(e.ring, { geo: e.lane, p: e.st / dur, from: 0 });
      if (e.st % 6 === 0) c.fx.burst(e.x, e.y + 2, 0, { n: 3, ramp: 'stone', i: [2, 4], speed: [0.3, 0.9], up: [0.4, 1], life: [10, 18] });
      if (e.st === dur - 10) c.glint(e, { z: 26, size: 5 });
      if (e.st >= dur) { e.swung = false; c.go(e, 'charge'); c.event('stampede', e); }   // the lane stays down, solid, until the charge ends
      break;
    }
    case 'charge':
      c.drive(e, e.ang, chargeSpeed(el, e.st));
      if (e.st % 3 === 0) c.fx.burst(e.x, e.y + 1, 0, { n: 2, ramp: 'stone', i: [2, 3], speed: [0.2, 0.6], up: [0.3, 0.8], life: [8, 14] });
      if (e.ring && e.lane) { e.ring.p = 1; e.ring.from = Math.max(0, (e.x - e.lane.x) * Math.cos(e.lane.ang) + (e.y - e.lane.y) * Math.sin(e.lane.ang)); }
      if (!e.swung && e.lane && c.laneStrike(e, e.lane, { dmg: Math.round(e.dmg * 0.85), knock: 260 })) e.swung = true;
      if ((e.wallHit || e.st >= CHARGE_TICKS) && e.ring) { e.ring.done = true; e.ring = null; }
      if (e.wallHit) { if (c.seen(e.x, e.y)) c.fx.addTrauma(0.45); c.fx.burst(e.x + Math.cos(e.ang) * 8, e.y, 10, { n: 14, ramp: 'stone', i: [2, 5], speed: [0.6, 2], life: [16, 30] }); c.event('crash', e); c.go(e, 'stunned'); }
      else if (e.st >= CHARGE_TICKS) { e.chargeCd = 150; c.go(e, 'recover'); }
      break;
    case 'stunned':
      c.stop(e);
      if (e.st % 10 === 0) c.fx.burst(e.x, e.y, 32, { n: 2, ramp: 'ember', i: [4, 6], speed: [0.4, 0.8], up: [0.2, 0.5], life: [10, 16], e: 1, g: 0.03 });
      if (e.st >= (el ? 55 : 75)) { e.chargeCd = 170; c.go(e, 'chase'); }
      break;
    case 'recover': c.stop(e); if (e.st >= (el ? 26 : 38)) { e.cd = 50 + c.rng.int(0, 30); c.go(e, 'chase'); } break;
    case 'hurt': c.stop(e); if (e.st >= 16) c.go(e, 'chase'); break;
  }
}

/**
 * Pose from state for types with a plain mapping. Each state's two frames split its length
 * (`dur`, ticks, or a function of the enemy): frame 0 for the first 60%, frame 1 after, so a
 * windup holds its loading pose and snaps to the release near the end. States in `loop`
 * alternate frames every `dur` ticks instead (a run, a stamp, a daze). Default: 8 ticks a frame.
 */
function poseSimple(map, dur = {}, loop = {}) {
  return (e) => {
    if (e.state === 'hurt') return { pose: 'hurt', frame: 0 };
    const p = map[e.state];
    if (!p || p === 'walk') return { pose: 'walk', frame: e.frame, moving: e.moving };
    const d = typeof dur[e.state] === 'function' ? dur[e.state](e) : dur[e.state];
    if (!d) return { pose: p, frame: Math.min(1, (e.st / 8) | 0) };
    if (loop[e.state]) return { pose: p, frame: ((e.st / d) | 0) & 1 };
    return { pose: p, frame: e.st < d * 0.6 ? 0 : 1 };
  };
}

export function eliteScale(def, elite) {
  return {
    hp: Math.round(def.hp * (elite ? ELITE.hp : 1)),
    dmg: Math.round(def.dmg * (elite ? ELITE.dmg : 1)),
    speed: def.speed * (elite ? ELITE.speed : 1),
  };
}
