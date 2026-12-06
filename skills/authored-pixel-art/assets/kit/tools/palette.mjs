// Palette sheet: every ramp as 8 swatches, with its hue turn and smallest working gap. Node only.
//   node tools/palette.mjs <out.png>
// Look at it before painting. Two steps you cannot tell apart at this size will not separate in a sprite either.
import { Img } from './png.mjs';
import { RAMP_NAMES, RAMP_RGB, rampReport, GROUNDS } from '../palette.js';

const S = 22, pad = 6, out = process.argv[2] || 'out/palette.png';
const im = new Img(pad * 2 + S * 8 + 60, pad * 2 + RAMP_NAMES.length * (S + 2), [24, 22, 30]);
RAMP_NAMES.forEach((_, i) => {
  const y = pad + i * (S + 2);
  for (let s = 0; s < 8; s++) im.rect(pad + s * S, y, S, S, RAMP_RGB[i + 1][s]);
  // the three grounds beside each ramp: does the material separate from what it will stand on?
  [GROUNDS.floor, GROUNDS.dark, GROUNDS.light].forEach((g, k) => { im.rect(pad + 8 * S + 4 + k * 18, y, 16, S, g); im.rect(pad + 8 * S + 8 + k * 18, y + 6, 8, S - 12, RAMP_RGB[i + 1][4]); });
});
console.log(im.save(out));
for (const r of rampReport()) {
  const use = r.every === 1 ? 'neighbouring steps (3 4 5)' : r.every === 2 ? 'every second step (2 4 6)' : `steps ${r.every} apart`;
  const flag = r.every > 3 ? '   <- too flat: three tones will not fit between ink and cream' : !r.reserved && r.hueTurn < 8 ? '   <- hue does not turn' : '';
  console.log(`${r.name.padEnd(10)} hue turn ${String(r.hueTurn).padStart(3)} deg   step gap ${r.gap.toFixed(3)} L   paint its tones on ${use}${r.reserved ? '   (reserved: a signal, not a material)' : ''}${flag}`);
}
