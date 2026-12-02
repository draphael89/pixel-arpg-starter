// Copied from pixel-arpg-starter/src/world/bake.worker.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Builds and bakes floors off the main thread. The game falls back to baking on the
// main thread when stepped (paused captures) so results never depend on timing.
import './art-index.js';
import { buildFloor, bakeFloor, bakedToTransfer } from './bake.js';

self.onmessage = (e) => {
  const { id, seed, depth } = e.data;
  try {
    const { msg, transfer } = bakedToTransfer(bakeFloor(buildFloor(seed, { depth: depth ?? 0 })));
    self.postMessage({ id, ok: true, baked: msg }, transfer);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.stack) || err) });
  }
};
