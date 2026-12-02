// Copied from pixel-arpg-starter/src/engine/input.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Actions, not keys. Sampled once per simulation tick; a tap shorter than a tick is
// latched so it is never lost. `script` drives the same actions from code (bots, captures).

export const BINDINGS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  interact: ['KeyE', 'Enter'],
  attack: ['KeyJ', 'Space', 'KeyZ'],
  heavy: ['KeyL', 'KeyC'],
  dodge: ['KeyK', 'ShiftLeft', 'ShiftRight', 'KeyX'],
  view: ['KeyV'],
  newFloor: ['KeyN'],
  mute: ['KeyM'],
};
// Pause is not an action: actions are sampled inside the tick, and a paused game runs no
// ticks, so it could never be unpaused. src/game/game.js listens for KeyP directly.

/** @param {Window | null} [target] */
export function createInput(target = typeof window !== 'undefined' ? window : null) {
  const actions = Object.keys(BINDINGS);
  const codeToAction = new Map();
  for (const a of actions) for (const c of BINDINGS[a]) codeToAction.set(c, a);
  const keys = new Set(), latched = new Set(), scripted = new Map();
  const cur = new Set(), prev = new Set();
  const age = Object.fromEntries(actions.map((a) => [a, Infinity]));

  if (target) {
    target.addEventListener('keydown', (e) => {
      const a = codeToAction.get(e.code);
      // Cmd/Ctrl/Alt+key is a browser or OS shortcut, not a move
      if (!a || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      if (!e.repeat) { keys.add(e.code); latched.add(a); }
    });
    // macOS sends no keyup for keys released while Cmd is held, so drop them all when Cmd lifts
    target.addEventListener('keyup', (e) => { if (e.key === 'Meta') keys.clear(); else keys.delete(e.code); });
    target.addEventListener('blur', () => keys.clear());
  }

  const held = (a) => BINDINGS[a].some((c) => keys.has(c)) || (scripted.get(a) ?? 0) !== 0;

  const input = {
    /** call once at the start of every tick */
    update() {
      prev.clear(); for (const a of cur) prev.add(a);
      cur.clear();
      for (const a of actions) {
        if (held(a) || latched.has(a)) cur.add(a);
        const s = scripted.get(a);
        if (s > 0) scripted.set(a, s - 1 === 0 ? 0 : s - 1);
      }
      latched.clear();
      for (const a of actions) age[a] = cur.has(a) && !prev.has(a) ? 0 : age[a] + 1;
    },
    down: (a) => cur.has(a),
    pressed: (a) => cur.has(a) && !prev.has(a),
    /** pressed within the last `ticks` ticks and not consumed */
    buffered: (a, ticks = 6) => age[a] <= ticks,
    consume: (a) => { age[a] = Infinity; },
    /** movement as a unit-or-zero vector */
    axis() {
      let x = (cur.has('right') ? 1 : 0) - (cur.has('left') ? 1 : 0), y = (cur.has('down') ? 1 : 0) - (cur.has('up') ? 1 : 0);
      const l = Math.hypot(x, y);
      if (l > 0) { x /= l; y /= l; }
      return { x, y };
    },
    script: {
      /** hold until released (-1), or for n ticks */
      hold: (a, ticks = -1) => { if (!(a in BINDINGS)) throw new Error(`unknown action '${a}'`); scripted.set(a, ticks < 0 ? -1 : Math.ceil(ticks)); },
      release: (a) => scripted.set(a, 0),
      tap: (a, ticks = 1) => input.script.hold(a, ticks),
      releaseAll: () => scripted.clear(),
    },
  };
  return input;
}
