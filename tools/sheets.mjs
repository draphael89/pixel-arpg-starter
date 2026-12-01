// Contact sheets: every registered piece, every variant, laid out as
//   REF | SNAPPED | LIT | ALBEDO | NORMAL | HEIGHT | EMISSIVE
// written to out/sheets/<id>.png, plus out/sheets/_overview.png. No browser needed, so an
// agent can regenerate and look at these after every change to a painter.
//
//   node tools/sheets.mjs [--only id,id] [--out dir]

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { artIds, getArt, bakeArt, refRectFor } from '../src/art/index.js';
import { renderPreview, PREVIEW_MODES } from '../src/art/preview.js';
import { decodePng, encodePng } from './png.mjs';
import { Img, textWidth } from './image.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const OUT = arg('--out') ?? join(ROOT, 'out', 'sheets');
const ONLY = arg('--only')?.split(',');

const BG = 0x14131a, INK = 0xd8d4c8, DIM = 0x8a8696, WARN = 0xf29b38, PAD = 8, GAP = 6;
const COLS = ['ref', ...PREVIEW_MODES];

const refCache = new Map();
/** @returns {{ status: 'ok' | 'missing' | 'none' | 'error', img?: { w: number, h: number, rgba: Uint8Array }, msg?: string }} */
function loadRef(def) {
  if (!def.ref) return { status: 'none' };
  if (refCache.has(def.ref)) return refCache.get(def.ref);
  const p = join(ROOT, def.ref);
  let r;
  if (!existsSync(p)) r = { status: 'missing' };
  else { try { r = { status: 'ok', img: decodePng(readFileSync(p)) }; } catch (e) { r = { status: 'error', msg: String(e.message || e) }; } }
  refCache.set(def.ref, r);
  return r;
}

const paramLabel = (v) => Object.entries(v).map(([k, x]) => `${k}=${typeof x === 'object' ? JSON.stringify(x) : x}`).join(' ') || 'default';

function sheetFor(id) {
  const def = getArt(id);
  const variants = def.variants?.length ? def.variants : [{}];
  const bakes = variants.map((v) => ({ v, buf: bakeArt(id, v, 1) }));
  const pw = Math.max(...bakes.map((b) => b.buf.w)), ph = Math.max(...bakes.map((b) => b.buf.h));
  const S = def.sheetScale ?? Math.max(2, Math.min(8, Math.round(112 / Math.max(ph, pw * 0.75))));
  const cw = Math.max(pw * S, textWidth('EMISSIVE') + 4), ch = ph * S;
  const ref = loadRef(def);
  const head = 34, rowH = 14 + ch + GAP;
  const W = PAD * 2 + COLS.length * cw + (COLS.length - 1) * GAP, H = head + bakes.length * rowH + PAD;
  const img = new Img(W, Math.max(H, 60), BG);

  img.text(id, PAD, PAD, INK);
  const refNote = ref.status === 'ok' ? `${def.ref} [${typeof def.refRect === 'function' ? 'a cell per variant' : def.refRect ?? 'full'}]` : ref.status === 'none' ? 'no reference declared' : ref.status === 'missing' ? `missing ${def.ref}` : `unreadable ${def.ref}: ${ref.msg}`;
  img.text(refNote, PAD + textWidth(id) + 12, PAD, ref.status === 'ok' ? DIM : WARN);
  COLS.forEach((c, i) => img.text(c, PAD + i * (cw + GAP), PAD + 14, DIM));

  bakes.forEach(({ v, buf }, r) => {
    const y0 = head + r * rowH;
    img.text(paramLabel(v), PAD, y0, DIM);
    COLS.forEach((c, i) => {
      const x0 = PAD + i * (cw + GAP), cy = y0 + 12;
      img.checker(x0, cy, cw, ch);
      if (c === 'ref') {
        if (ref.status === 'ok') {
          const crop = refRectFor(def, v) ?? [0, 0, ref.img.w, ref.img.h];
          img.blitFit(ref.img.rgba, ref.img.w, crop, x0, cy, cw, ch);
        } else {
          img.text(ref.status === 'none' ? 'NONE' : 'MISSING', x0 + 4, cy + 4, WARN);
        }
        return;
      }
      const px = renderPreview(buf, c);
      img.blit(px, buf.w, buf.h, x0 + ((cw - buf.w * S) >> 1), cy + ((ch - buf.h * S) >> 1), S);
    });
  });
  return { img, ref: ref.status, size: `${pw}x${ph}`, variants: bakes.length };
}

function overview(ids) {
  const cells = ids.map((id) => {
    const def = getArt(id), buf = bakeArt(id, def.variants?.[0] ?? {}, 1);
    const S = Math.max(2, Math.min(6, Math.round(72 / Math.max(buf.h, buf.w))));
    return { id, buf, S, w: Math.max(buf.w * S, textWidth(id)), h: buf.h * S };
  });
  const perRow = 6, colW = Math.max(...cells.map((c) => c.w)), rowH = Math.max(...cells.map((c) => c.h)) + 18;
  const rows = Math.ceil(cells.length / perRow);
  const img = new Img(PAD * 2 + Math.min(perRow, cells.length) * (colW + GAP), PAD * 2 + rows * rowH, BG);
  cells.forEach((c, i) => {
    const x = PAD + (i % perRow) * (colW + GAP), y = PAD + ((i / perRow) | 0) * rowH;
    img.text(c.id, x, y, DIM);
    img.blit(renderPreview(c.buf, 'snapped'), c.buf.w, c.buf.h, x, y + 14, c.S);
  });
  return img;
}

mkdirSync(OUT, { recursive: true });
const ids = artIds().filter((id) => !ONLY || ONLY.includes(id));
if (!ids.length) { console.error('no art matched'); process.exit(1); }
const rows = [];
for (const id of ids) {
  const { img, ref, size, variants } = sheetFor(id);
  const file = join(OUT, `${id}.png`);
  writeFileSync(file, encodePng(img.w, img.h, img.rgba));
  rows.push(`${id.padEnd(24)} ${size.padEnd(7)} ${String(variants).padStart(2)} variant(s)  ref: ${ref}`);
}
const ov = overview(ids);
writeFileSync(join(OUT, '_overview.png'), encodePng(ov.w, ov.h, ov.rgba));
console.log(rows.join('\n'));
console.log(`\n${ids.length} sheet(s) + _overview.png -> ${OUT}`);
