// fix-dither-crawl-flicker: parse, self-snap at all 16 positions, dithering still alive,
// Bayer index uses the camera, LUT fetch order unchanged.
// usage: node check/grade-dither.mjs <outputs dir>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];
const res = {};
for (const f of ['renderer.js', 'palette.js']) res[`parse_${f}`] = spawnSync('node', ['--check', join(dir, f)]).status === 0;
const r = readFileSync(join(dir, 'renderer.js'), 'utf8');
const snap = r.slice(r.indexOf('FS_SNAP'), r.indexOf('FS_PRESENT'));
const bayerLines = snap.split('\n').filter((l) => /BAYER|& *3|thr/.test(l));
res.bayerUsesCamera = /u_cam|cam/i.test(snap.split('\n').filter((l) => /ivec2 w|world|& *3/.test(l)).join('\n')) || /u_cam/.test(bayerLines.join('\n'));
res.lutFetchOrder = /texelFetch\(u_lut, *ivec3\(cell\.b, *cell\.g, *cell\.r\)/.test(snap);
res.cameraUniformSet = /P\.snap\.u\.u_cam/.test(r);
const m = await import(pathToFileURL(join(dir, 'palette.js')).href);
let stable = 0;
for (const c of m.PALETTE) { let ok = true; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (m.snap((c >> 16) & 255, (c >> 8) & 255, c & 255, x, y) !== c) ok = false; if (ok) stable++; }
res.selfSnap = `${stable}/${m.PALETTE.length}`;
const lut = m.buildLut();
let dithering = 0; for (let i = 2; i < lut.length; i += 4) if (lut[i] > 0) dithering++;
res.ditherCellsPct = Math.round((dithering / (lut.length / 4)) * 1000) / 10;
console.log(JSON.stringify(res));
