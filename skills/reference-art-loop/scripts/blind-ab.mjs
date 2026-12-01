// Copied from pixel-arpg-starter/tools/blind-ab.mjs by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Set up a blind A/B judgement of two versions of the same frames, then score the answers.
// Each pair is shown twice, once in each left/right order, under random file names, on the
// same background at the same whole-number scale, so the judge sees no labels, no order and
// no size or framing difference. The key stays with you.
//
//   node blind-ab.mjs make --a before.png --b after.png [--a before2.png --b after2.png ...]
//                          --out dir [--scale N] [--bg #101014] [--seed N]
//   node blind-ab.mjs score dir/key.json answers.json|answers.txt
//
// make writes dir/<id>.png for every pair and order, dir/files.txt (the list to hand a judge, in
// shuffled order) and dir/key.json (which side holds A in each file). Give the judge the images
// and one question, e.g. "which floor reads as lit stone, left or right?", and have them answer
// as JSON: { "<id>.png": "left" | "right" | "same", ... }, or paste their text reply into a .txt:
// score then reads lines of the form "<id>.png: left|right|same ..." and takes only the first
// such line per file, because a judge's reasons often mention the files again ("x.png left half").
//
// score prints wins for A and B, and flags pairs whose two orders disagree (the judge followed
// the side, not the image). Treat a win as real only when both orders agree and more than one
// judge, ideally from different model families, agree.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { decodePng, encodePng } from './png.mjs';
import { Img } from './image.mjs';

const args = process.argv.slice(2), cmd = args[0];
const all = (k) => args.flatMap((a, i) => (a === k ? [args[i + 1]] : []));
const one = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const usage = () => { console.error('usage: node blind-ab.mjs make --a A.png --b B.png [...] --out dir [--scale N] [--bg #rrggbb] [--seed N]\n       node blind-ab.mjs score key.json answers.json'); process.exit(2); };

if (cmd === 'make') {
  const A = all('--a'), B = all('--b'), out = one('--out');
  if (!A.length || A.length !== B.length || !out) usage();
  let seed = Number(one('--seed', Date.now() % 1e9)) >>> 0;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const id = () => Math.floor(rnd() * 36 ** 5).toString(36).padStart(5, '0');
  const bgHex = parseInt(one('--bg', '#101014').replace('#', ''), 16);
  const MAX = 640, GAP = 24, PAD = 16;
  mkdirSync(out, { recursive: true });
  const key = {}, files = [];
  A.forEach((aPath, i) => {
    const a = decodePng(readFileSync(aPath)), b = decodePng(readFileSync(B[i]));
    const w = Math.max(a.w, b.w), h = Math.max(a.h, b.h);
    // the same whole-number scale for both sides, so neither looks sharper or bigger
    const S = Number(one('--scale', Math.max(1, Math.floor(MAX / Math.max(w, h)))));
    for (const aLeft of [true, false]) {
      const img = new Img(PAD * 2 + w * S * 2 + GAP, PAD * 2 + h * S, bgHex);
      const [L, R] = aLeft ? [a, b] : [b, a];
      img.blit(L.rgba, L.w, L.h, PAD + ((w - L.w) * S >> 1), PAD + ((h - L.h) * S >> 1), S);
      img.blit(R.rgba, R.w, R.h, PAD + w * S + GAP + ((w - R.w) * S >> 1), PAD + ((h - R.h) * S >> 1), S);
      const name = `${id()}.png`;
      writeFileSync(join(out, name), encodePng(img.w, img.h, img.rgba));
      key[name] = { pair: i + 1, left: aLeft ? 'A' : 'B', a: aPath, b: B[i] };
      files.push(name);
    }
  });
  // shuffle the order a judge sees, so the two orders of one pair are not adjacent
  for (let i = files.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [files[i], files[j]] = [files[j], files[i]]; }
  writeFileSync(join(out, 'files.txt'), files.join('\n') + '\n');
  writeFileSync(join(out, 'key.json'), JSON.stringify(key, null, 1) + '\n');
  console.log(`${files.length} images (${A.length} pair(s), both orders) in ${out}; hand a judge files.txt and the images, keep key.json`);
} else if (cmd === 'score') {
  const [keyPath, ansPath] = args.slice(1);
  if (!keyPath || !ansPath) usage();
  const key = JSON.parse(readFileSync(keyPath, 'utf8')), raw = readFileSync(ansPath, 'utf8');
  let ans;
  try { ans = JSON.parse(raw); }
  catch {
    ans = {};
    for (const line of raw.split('\n')) {
      const m = line.trim().match(/^\S*?(\w+\.png)\W*\s*:\s*\**\s*(left|right|same)\b/i);
      if (m && !(m[1] in ans)) ans[m[1]] = m[2].toLowerCase();
    }
  }
  const pairs = new Map(), tally = { A: 0, B: 0, same: 0, missing: 0 };
  for (const [file, k] of Object.entries(key)) {
    const raw = String(ans[file] ?? ans[basename(file)] ?? '').toLowerCase();
    const pick = raw === 'left' ? k.left : raw === 'right' ? (k.left === 'A' ? 'B' : 'A') : raw === 'same' ? 'same' : 'missing';
    tally[pick]++;
    if (!pairs.has(k.pair)) pairs.set(k.pair, []);
    pairs.get(k.pair).push(pick);
  }
  const split = [...pairs].filter(([, p]) => p.length === 2 && p[0] !== p[1]).map(([n]) => n);
  console.log(`A ${tally.A}, B ${tally.B}, same ${tally.same}${tally.missing ? `, unanswered ${tally.missing}` : ''} (of ${Object.keys(key).length} images, ${pairs.size} pair(s))`);
  for (const [n, p] of pairs) console.log(`pair ${n}: ${p.join(' / ')}${p[0] === p[1] ? '' : '  <- the two orders disagree'}`);
  if (split.length) console.log(`${split.length} pair(s) split across orders: the judge may be following the side, not the image`);
} else usage();
