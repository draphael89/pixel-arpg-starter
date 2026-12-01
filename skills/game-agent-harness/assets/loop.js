// Copied from pixel-arpg-starter/src/engine/loop.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Fixed 60 Hz simulation with interpolated drawing. Pausing stops simulated time;
// step(n) advances exactly n ticks, which is what makes captures and bots repeatable.

export const STEP = 1 / 60;

/**
 * @param {{ update: (dt: number) => void, render: (alpha: number) => void, maxSteps?: number }} o
 */
export function createLoop(o) {
  const stepMs = STEP * 1000, maxSteps = o.maxSteps ?? 5;
  let acc = 0, last = -1, handle = 0;

  const loop = {
    running: false,
    paused: false,
    tick: 0,
    /** milliseconds dropped because the machine could not keep up */
    droppedMs: 0,

    start() {
      if (loop.running) return;
      loop.running = true; last = -1;
      handle = requestAnimationFrame(frame);
    },
    stop() { loop.running = false; cancelAnimationFrame(handle); },
    pause(on = true) { loop.paused = on; acc = 0; },
    /** pause, then advance n ticks right now and draw once, showing the state after the last tick */
    step(n = 1) {
      // a running real-time loop would add ticks between two step() calls
      if (!loop.paused) loop.pause(true);
      for (let i = 0; i < n; i++) { o.update(STEP); loop.tick++; }
      acc = 0;
      o.render(1);
    },
  };

  function frame(t) {
    if (!loop.running) return;
    handle = requestAnimationFrame(frame);
    const dt = last < 0 ? stepMs : Math.min(250, Math.max(0, t - last));
    last = t;
    if (!loop.paused) {
      acc += dt;
      let n = 0;
      while (acc >= stepMs && n < maxSteps) { o.update(STEP); loop.tick++; acc -= stepMs; n++; }
      if (acc >= stepMs) { loop.droppedMs += acc - (acc % stepMs); acc %= stepMs; }
    }
    // alpha blends the previous tick into the current one; paused, show the current state as is
    o.render(loop.paused ? 1 : acc / stepMs);
  }

  return loop;
}
