// The starter is the single source of truth for the code the skills bundle. This copies
// each module into its skill folder, rewriting imports so every skill's assets/ or
// scripts/ folder runs on its own (flat, no starter layout needed).
//
//   node tools/sync-skills.mjs          write the copies
//   node tools/sync-skills.mjs --check  report drift, change nothing (exit 1 on drift)
//
// Files under skills/*/evals/ are test inputs (some with planted bugs) and are never touched.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const S = 'skills';

/** flatten relative imports of known modules to './<file>' */
function flatten(src, map = {}) {
  const local = (p) => { const base = p.split('/').pop(); return `./${map[base] ?? base}`; };
  return src
    .replace(/from '((?:\.\.?\/)+[^']+)'/g, (m, p) => `from '${local(p)}'`)
    .replace(/^import '((?:\.\.?\/)+[^']+)';/gm, (m, p) => `import '${local(p)}';`)
    .replace(/new URL\('((?:\.\.?\/)+[^']+)'/g, (m, p) => `new URL('${local(p)}'`)
    .replace(/import\('((?:\.\.?\/)+[^']+)'\)/g, (m, p) => `import('${local(p)}')`);   // JSDoc type imports
}

const banner = (from) => `// Copied from pixel-arpg-starter/${from} by tools/sync-skills.mjs. Edit the starter, then re-sync.\n`;
const withBanner = (from, text) => (text.startsWith('#!') ? text.replace(/\n/, `\n${banner(from)}`) : banner(from) + text);

/** [source in starter, destination in skills, import renames] */
const ART = `${S}/procedural-pixel-art/assets`, LIGHT = `${S}/pixel-lighting-pipeline/assets`, HARN = `${S}/game-agent-harness`,
  FLOOR = `${S}/seeded-dungeon-floors/assets`, REF = `${S}/reference-art-loop/scripts`, DEPLOY = `${S}/github-pages-game-deploy/scripts`;
const COPIES = [
  ['src/engine/pixelbuf.js', `${ART}/pixelbuf.js`],
  ['src/engine/rng.js', `${ART}/rng.js`],
  ['src/engine/palette.js', `${ART}/palette.js`],
  ['src/art/registry.js', `${ART}/registry.js`],
  ['src/art/preview.js', `${ART}/preview.js`],
  ['tools/png.mjs', `${ART}/png.mjs`],
  ['src/art/pieces/hero/figure.js', `${ART}/example-figure.js`],
  ['src/art/pieces/creature.js', `${ART}/creature.js`],
  ['src/art/pieces/dungeon/brazier.js', `${ART}/example-brazier.js`],
  ['src/engine/palette.js', `${LIGHT}/palette.js`],
  ['src/engine/renderer.js', `${LIGHT}/renderer.js`],
  ['tools/frame-stats.mjs', `${S}/pixel-lighting-pipeline/scripts/frame-stats.mjs`],
  ['tools/blind-ab.mjs', `${S}/pixel-lighting-pipeline/scripts/blind-ab.mjs`],
  ['tools/image.mjs', `${S}/pixel-lighting-pipeline/scripts/image.mjs`],
  ['tools/png.mjs', `${S}/pixel-lighting-pipeline/scripts/png.mjs`],
  ['src/engine/loop.js', `${HARN}/assets/loop.js`],
  ['src/engine/input.js', `${HARN}/assets/input.js`],
  ['src/engine/rng.js', `${HARN}/assets/rng.js`],
  ['tools/serve.mjs', `${HARN}/scripts/serve.mjs`],
  ['tools/capture.mjs', `${HARN}/scripts/capture.mjs`],
  ['tools/png.mjs', `${HARN}/scripts/png.mjs`],
  // the floors kit runs on its own: generator, bake, and the art it bakes
  ['src/engine/rng.js', `${FLOOR}/rng.js`],
  ['src/engine/pixelbuf.js', `${FLOOR}/pixelbuf.js`],
  ['src/engine/palette.js', `${FLOOR}/palette.js`],
  ['src/art/registry.js', `${FLOOR}/registry.js`],
  ['src/art/pieces/dungeon/tiles.js', `${FLOOR}/tiles.js`],
  ['src/art/pieces/dungeon/props.js', `${FLOOR}/props.js`],
  ['src/art/pieces/dungeon/brazier.js', `${FLOOR}/brazier.js`],
  ['src/art/pieces/dungeon/furniture.js', `${FLOOR}/furniture.js`],
  ['src/art/pieces/dungeon/wallmounts.js', `${FLOOR}/wallmounts.js`],
  ['src/art/pieces/dungeon/decals.js', `${FLOOR}/decals.js`],
  ['src/art/pieces/dungeon/traps.js', `${FLOOR}/traps.js`],
  ['src/world/floorgen.js', `${FLOOR}/floorgen.js`],
  ['src/world/bake.js', `${FLOOR}/bake.js`],
  ['src/world/bake.worker.js', `${FLOOR}/bake.worker.js`, { 'index.js': 'art-index.js' }],
  ['tools/png.mjs', `${REF}/png.mjs`],
  ['tools/image.mjs', `${REF}/image.mjs`],
  ['tools/find-crops.mjs', `${REF}/find-crops.mjs`],
  ['tools/side-by-side.mjs', `${REF}/side-by-side.mjs`],
  ['tools/blind-ab.mjs', `${REF}/blind-ab.mjs`],
  ['tools/live-check.mjs', `${DEPLOY}/live-check.mjs`],
  // helpers copied into eval graders, so a case's check/ folder runs on its own
  ['tools/png.mjs', `${S}/reference-art-loop/evals/crop-and-compare-props/check/png.mjs`],
  ['tools/png.mjs', `${S}/procedural-pixel-game/evals/build-lit-room-from-skills/check/png.mjs`],
  ['tools/serve.mjs', `${S}/procedural-pixel-game/evals/build-lit-room-from-skills/check/serve.mjs`],
];
/** generated files with no single source */
const GENERATED = {
  [`${FLOOR}/art-index.js`]: "// Registers the art the floor bake uses. Replace with your own pieces.\nimport './tiles.js';\nimport './props.js';\nimport './brazier.js';\nimport './furniture.js';\nimport './wallmounts.js';\nimport './decals.js';\nimport './traps.js';\n\nexport { getArt, artIds, bakeArt, artLight } from './registry.js';\n",
};

const check = process.argv.includes('--check');
const drift = [];
const want = new Map();
for (const [src, dest, map] of COPIES) want.set(dest, withBanner(src, flatten(readFileSync(join(ROOT, src), 'utf8'), map)));
for (const [dest, text] of Object.entries(GENERATED)) want.set(dest, text);

for (const [dest, text] of want) {
  const p = join(ROOT, dest);
  const have = existsSync(p) ? readFileSync(p, 'utf8') : null;
  if (have === text) continue;
  drift.push(dest);
  if (!check) { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); }
}

if (check) {
  if (drift.length) { console.log(`skill copies out of date (${drift.length}):\n  ${drift.join('\n  ')}\nrun: node tools/sync-skills.mjs`); process.exit(1); }
  console.log(`skill copies in sync (${want.size} files)`);
} else {
  console.log(drift.length ? `updated ${drift.length} file(s):\n  ${drift.join('\n  ')}` : `already in sync (${want.size} files)`);
}
