// usage: node check/speckle-probe.mjs <dir with palette.js>
// Lights each stone colour with warm, pale-warm and cool light at many strengths, snaps a 4x4
// block, and reports:
//   speckle   % of samples whose dither mixes in a colour from another ramp than the block's
//             main colour (the "teal/orange specks in my grey stone" complaint)
//   flips     % of samples whose main colour is not stone at all (nearest colour left the ramp)
//   dithered  % of samples that dither at all (a fix must not just switch dithering off)
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = process.argv[2];
const m = await import(pathToFileURL(resolve(dir, 'palette.js')).href);
const rampOf = new Map(); for (const [name, r] of Object.entries(m.RAMPS)) for (const c of r) rampOf.set(c, name);
const lights = [[1.0, 0.72, 0.42], [1.0, 0.85, 0.6], [0.88, 0.9, 1.0]];
let n = 0, speckle = 0, flips = 0, dithered = 0;
for (const base of m.RAMPS.stone) for (const L of lights) for (let k = 0.35; k <= 1.6001; k += 0.05) {
  const r = Math.min(255, ((base >> 16) & 255) * L[0] * k), g = Math.min(255, ((base >> 8) & 255) * L[1] * k), b = Math.min(255, (base & 255) * L[2] * k);
  const counts = new Map();
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const c = m.snap(r, g, b, x, y); counts.set(c, (counts.get(c) ?? 0) + 1); }
  const main = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  n++;
  if (counts.size > 1) dithered++;
  if (rampOf.get(main) !== 'stone') flips++;
  if ([...counts.keys()].some((c) => c !== main && rampOf.get(c) !== rampOf.get(main))) speckle++;
}
let stable = 0; for (const c of m.PALETTE) { let ok = true; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (m.snap((c >> 16) & 255, (c >> 8) & 255, c & 255, x, y) !== c) ok = false; if (ok) stable++; }
const pct = (v) => Math.round((v / n) * 1000) / 10;
console.log(JSON.stringify({ palette: m.PALETTE.length, speckle: pct(speckle), flips: pct(flips), dithered: pct(dithered), stable: `${stable}/${m.PALETTE.length}` }));
