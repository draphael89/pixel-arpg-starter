// Writes refs/fixtures/testcard.png: the fixture piece drawn at 6x on a busy card, so the
// reference crop in the gallery and the contact sheets can be checked against a known
// answer. This is a pipeline test only; real references go in refs/locked/.

import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bakeArt } from '../src/art/index.js';
import { renderPreview } from '../src/art/preview.js';
import { FIXTURE } from '../src/art/pieces/fixture/testcard.js';
import { PALETTE } from '../src/engine/palette.js';
import { encodePng } from './png.mjs';
import { Img } from './image.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const card = new Img(256, 160, 0x2a2836);
PALETTE.forEach((c, i) => card.fill(130 + (i % 8) * 15, 20 + ((i / 8) | 0) * 15, 13, 13, c));
card.text('FIXTURE TESTCARD', 130, 140, 0xd8d4c8);
const buf = bakeArt('fixture.testcard', {}, 1);
card.blit(renderPreview(buf, 'albedo'), buf.w, buf.h, FIXTURE.at[0], FIXTURE.at[1], FIXTURE.scale);
mkdirSync(join(ROOT, 'refs', 'fixtures'), { recursive: true });
const file = join(ROOT, 'refs', 'fixtures', 'testcard.png');
writeFileSync(file, encodePng(card.w, card.h, card.rgba));
console.log(`wrote ${file}`);
