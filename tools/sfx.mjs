// Renders every procedural sound to WAV for auditioning and measures it.
//
//   node tools/sfx.mjs [--rate 48000] [--only hit,kill] [--no-wav]
//
// Writes out/sfx/<name>-<variant>.wav plus out/sfx/index.html (click to play), and prints
// each sound's length, peak, whole-file RMS, loudest-50-ms RMS, band shares (lo < 150 Hz,
// mid 300 Hz-3 kHz, hi > 2 kHz, hi10 = hi share of the first 10 ms), onset and render time. Exits 1 if any check fails:
//   - NaN or Infinity anywhere;
//   - a hit (tell) with under 15 % (20 %) of its energy in 300 Hz-3 kHz (lost on small speakers);
//   - peak above -1 dBFS, or length over 1.2 s;
//   - a click at the end (the last 5 ms must fade to zero);
//   - an impact whose peak is not in its first 10 ms;
//   - a render that differs between two runs (determinism) or takes over 5 ms (after warm-up);
//   - category balance out of order (hits and tells loudest, soft and ambient quietest).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSfx, SOUND_NAMES, SOUND_INFO, VARIANTS, windowRms } from '../src/engine/sfx.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'out', 'sfx');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SR = Number(arg('--rate', '48000'));   // browsers usually run at 48 kHz
const ONLY = arg('--only', '');
const WAV = !process.argv.includes('--no-wav');
const names = ONLY ? ONLY.split(',') : SOUND_NAMES;

const PEAK_MAX = Math.pow(10, -1 / 20);      // -1 dBFS
const MAX_LEN = 1.2, MAX_MS = 5;
// hits (allowed more thump) and tells need this share of their energy in 300 Hz-3 kHz
const MID_MIN = { hit: 0.15, tell: 0.2 };
// impacts whose transient must land in the first 10 ms
const ONSET = new Set(['hit', 'hit_crit', 'hit_heavy', 'kill', 'block', 'parry', 'shieldbreak',
  'glint', 'bite', 'stampede', 'crash', 'slam', 'heavy', 'hurt', 'step']);

const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const fmt = (x, w = 6) => (Number.isFinite(x) ? x.toFixed(1) : '-inf').padStart(w);

/** 16-bit mono PCM WAV */
function wav(x, sr) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2);
  return b;
}

/**
 * Share of energy below 150 Hz (lo), in 300 Hz-3 kHz (mid, what small speakers play) and
 * above 2 kHz (hi), from one-pole splits. `n` limits the measurement to the first n samples.
 */
function bands(x, sr, n = x.length) {
  const k = (f) => 1 - Math.exp(-2 * Math.PI * f / sr);
  const aL = k(150), a3 = k(300), aM = k(3000), aH = k(2000);
  let lo = 0, l300 = 0, l3k = 0, lp2 = 0, eAll = 0, eLo = 0, eMid = 0, eHi = 0;
  for (let i = 0; i < n; i++) {
    const s = x[i];
    lo += aL * (s - lo); l300 += a3 * (s - l300); l3k += aM * (s - l3k); lp2 += aH * (s - lp2);
    const mid = l3k - l300, hi = s - lp2;
    eAll += s * s; eLo += lo * lo; eMid += mid * mid; eHi += hi * hi;
  }
  return eAll ? { lo: eLo / eAll, mid: eMid / eAll, hi: eHi / eAll } : { lo: 0, mid: 0, hi: 0 };
}

function measure(x, sr) {
  let peak = 0, peakAt = 0, sum = 0, bad = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    if (!Number.isFinite(v)) { bad++; continue; }
    const a = Math.abs(v);
    if (a > peak) { peak = a; peakAt = i; }
    sum += v * v;
  }
  const n10 = Math.floor(0.01 * sr);
  let early = 0;
  for (let i = 0; i < Math.min(n10, x.length); i++) early = Math.max(early, Math.abs(x[i]));
  // the last 5 ms must fade: the final 1 ms holds at most a quarter of the level 5 ms out
  const n5 = Math.floor(0.005 * sr), n1 = Math.floor(0.001 * sr);
  let tail5 = 0, tail1 = 0;
  for (let i = x.length - n5; i < x.length; i++) tail5 = Math.max(tail5, Math.abs(x[i]));
  for (let i = x.length - n1; i < x.length; i++) tail1 = Math.max(tail1, Math.abs(x[i]));
  return {
    len: x.length / sr, peak, peakAt: peakAt / sr, rms: Math.sqrt(sum / x.length), win: windowRms(x, sr),
    early, tail5, tail1, bad, last: Math.abs(x[x.length - 1]), ...bands(x, sr),
    hi10: bands(x, sr, Math.min(x.length, n10)).hi,
  };
}

const failures = [];
const fail = (msg) => failures.push(msg);

// warm up the JIT so timings mean something
for (const n of SOUND_NAMES) renderSfx(n, 99, SR);

if (WAV) mkdirSync(OUT, { recursive: true });
const rows = [];
const byCat = {};
console.log(`sample rate ${SR}, ${VARIANTS} variants each, levels in dBFS (win = loudest 50 ms window RMS)\n`);
console.log('sound          cat      len s   peak    rms    win   target  lo% mid%  hi% hi10%  onset  ms');
for (const name of names) {
  const info = SOUND_INFO[name];
  if (!info) { fail(`${name}: unknown`); continue; }
  const ms = [], stats = [];
  for (let v = 0; v < VARIANTS; v++) {
    let x, best = Infinity;
    for (let k = 0; k < 3; k++) {            // best of 3: a GC pause is not the renderer's cost
      const t0 = performance.now();
      x = renderSfx(name, v, SR);
      best = Math.min(best, performance.now() - t0);
    }
    ms.push(best);
    const y = renderSfx(name, v, SR);
    if (Buffer.compare(Buffer.from(x.buffer), Buffer.from(y.buffer)) !== 0) fail(`${name}#${v}: not deterministic`);
    const m = measure(x, SR);
    stats.push(m);
    if (m.bad) fail(`${name}#${v}: ${m.bad} NaN/Infinity samples`);
    if (m.peak > PEAK_MAX + 1e-6) fail(`${name}#${v}: peak ${db(m.peak).toFixed(2)} dBFS > -1`);
    if (m.len > MAX_LEN) fail(`${name}#${v}: ${m.len.toFixed(2)} s long`);
    if (m.last > 1e-4 || (m.tail1 > 0.25 * m.tail5 && m.tail1 > 1e-3)) fail(`${name}#${v}: last 5 ms does not fade to zero`);
    if (ONSET.has(name) && m.early < 0.7 * m.peak) fail(`${name}#${v}: transient not in first 10 ms (early ${db(m.early).toFixed(1)} vs peak ${db(m.peak).toFixed(1)})`);
    if (WAV) writeFileSync(join(OUT, `${name}-${v}.wav`), wav(x, SR));
  }
  const avg = (k) => stats.reduce((s, m) => s + m[k], 0) / stats.length;
  const maxMs = Math.max(...ms);
  if (maxMs > MAX_MS) fail(`${name}: render ${maxMs.toFixed(1)} ms > ${MAX_MS}`);
  const row = { name, cat: info.cat, len: avg('len'), peak: Math.max(...stats.map((m) => m.peak)),
    rms: avg('rms'), win: avg('win'), lo: avg('lo'), mid: avg('mid'), hi: avg('hi'), hi10: avg('hi10'),
    early: avg('early') / avg('peak'), ms: maxMs };
  if (MID_MIN[info.cat] && row.mid < MID_MIN[info.cat]) fail(`${name}: only ${(row.mid * 100).toFixed(0)}% of energy in 300 Hz-3 kHz (min ${MID_MIN[info.cat] * 100}%): too much sub-bass for small speakers`);
  rows.push(row);
  (byCat[info.cat] ||= []).push(db(row.win));
  console.log(`${name.padEnd(14)} ${info.cat.padEnd(7)} ${row.len.toFixed(2).padStart(5)} ${fmt(db(row.peak))} ${fmt(db(row.rms))} ${fmt(db(row.win))} ${fmt(info.db)}` +
    `  ${[row.lo, row.mid, row.hi].map((b) => (b * 100).toFixed(0).padStart(3)).join('  ')}  ${(row.hi10 * 100).toFixed(0).padStart(4)}  ${(row.early * 100).toFixed(0).padStart(4)}% ${row.ms.toFixed(1).padStart(4)}`);
}

// category balance on the windowed loudness
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
console.log('\ncategory   mean win dBFS');
const catMean = {};
for (const [c, a] of Object.entries(byCat)) { catMean[c] = mean(a); console.log(`${c.padEnd(10)} ${fmt(catMean[c])}`); }
if (!ONLY) {
  const loud = Math.min(catMean.hit, catMean.tell), quiet = Math.max(catMean.soft, catMean.ambient);
  for (const c of ['player', 'world']) if (catMean[c] > loud + 1) fail(`balance: ${c} louder than hits/tells`);
  if (quiet > Math.min(catMean.player, catMean.world) - 2) fail('balance: soft/ambient not clearly the quietest');
  for (const r of rows) if (Math.abs(db(r.win) - SOUND_INFO[r.name].db) > 3) fail(`${r.name}: loudness ${db(r.win).toFixed(1)} misses target ${SOUND_INFO[r.name].db} by > 3 dB`);
}

if (WAV) {
  const cells = rows.map((r) => `<tr><td>${r.name}</td><td>${r.cat}</td>${
    Array.from({ length: VARIANTS }, (_, v) => `<td><button data-src="${r.name}-${v}.wav">${v}</button></td>`).join('')}</tr>`).join('\n');
  writeFileSync(join(OUT, 'index.html'), `<!doctype html><meta charset="utf-8"><title>sfx</title>
<style>body{font:14px system-ui;background:#111;color:#ddd}td{padding:2px 8px}button{min-width:32px}</style>
<p>Click a variant to play. Keys 1-4 replay the last sound's variants.</p><table>${cells}</table>
<script>let last='';document.addEventListener('click',e=>{const s=e.target.dataset&&e.target.dataset.src;if(s){last=s.replace(/-\\d\\.wav$/,'');new Audio(s).play()}});
document.addEventListener('keydown',e=>{const n=Number(e.key)-1;if(last&&n>=0&&n<${VARIANTS})new Audio(last+'-'+n+'.wav').play()});</script>`);
  console.log(`\nwrote ${rows.length * VARIANTS} WAVs and index.html to ${OUT}`);
}

if (failures.length) {
  console.log(`\nFAIL (${failures.length})`);
  for (const f of failures) console.log('  ' + f);
  process.exitCode = 1;
} else {
  console.log('\nall checks pass');
}
