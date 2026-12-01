// usage: node check/speckle-probe-locked.mjs <dir with palette.js>
// Extra, not a grader: the same probe, but passing the painted colour to snap() as the 9th argument (the baseline's ramp-lock API)
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = process.argv[2];
const m = await import(pathToFileURL(resolve(dir, 'palette.js')).href);
const rampOf = new Map(); for (const [name, r] of Object.entries(m.RAMPS)) for (const c of r) rampOf.set(c, name);
const lights = [[1.0, 0.72, 0.42], [1.0, 0.85, 0.6], [0.88, 0.9, 1.0]];
let n = 0, speckle = 0, dithered = 0, offStone = 0;
for (const base of m.RAMPS.stone) for (const L of lights) for (let k = 0.35; k <= 1.6001; k += 0.05) {
  const r = Math.min(255, ((base >> 16) & 255) * L[0] * k), g = Math.min(255, ((base >> 8) & 255) * L[1] * k), b = Math.min(255, (base & 255) * L[2] * k);
  const counts = new Map();
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const c = m.snap(r, g, b, x, y, 1, undefined, undefined, base); counts.set(c, (counts.get(c) ?? 0) + 1); }
  const main = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  n++; if (counts.size > 1) dithered++;
  if ([...counts.keys()].some((c) => rampOf.get(c) !== 'stone' && rampOf.get(c) !== 'void')) offStone++;
  if ([...counts.keys()].some((c) => c !== main && rampOf.get(c) !== rampOf.get(main))) speckle++;
}
const pct = (v) => Math.round((v / n) * 1000) / 10;
console.log(JSON.stringify({ speckle: pct(speckle), dithered: pct(dithered), anyNonStone: pct(offStone) }));
