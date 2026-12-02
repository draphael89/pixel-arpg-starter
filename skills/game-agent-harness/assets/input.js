// Copied from pixel-arpg-starter/src/engine/input.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Actions, not keys. Sampled once per simulation tick; a tap shorter than a tick is
// latched so it is never lost. `script` drives the same actions from code (bots, captures).

export const BINDINGS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  attack: ['KeyJ', 'KeyZ'],
  dash: ['Space', 'ShiftLeft', 'ShiftRight'],
  cast: ['KeyK', 'KeyX', 'KeyQ'],
  interact: ['KeyE', 'Enter'],
  restart: ['KeyR'],
  view: ['KeyV'],
  newFloor: ['KeyN'],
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
  const pointer = { x: 0, y: 0, active: false, buttons: new Set() };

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
    target.addEventListener('blur', () => { keys.clear(); pointer.buttons.clear(); });
    target.addEventListener('mousemove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true; });
    target.addEventListener('mousedown', (e) => {
      if (e.target && /** @type {HTMLElement} */ (e.target).tagName === 'A') return;
      pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true;
      if (e.button === 0) { pointer.buttons.add('attack'); latched.add('attack'); }
      else if (e.button === 2) { pointer.buttons.add('dash'); latched.add('dash'); }
    });
    target.addEventListener('mouseup', (e) => {
      if (e.button === 0) pointer.buttons.delete('attack');
      else if (e.button === 2) pointer.buttons.delete('dash');
    });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  const held = (a) => BINDINGS[a].some((c) => keys.has(c)) || pointer.buttons.has(a) || (scripted.get(a) ?? 0) !== 0;

  const input = {
    pointer,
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
    buffered: (a, ticks = 8) => age[a] <= ticks,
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
