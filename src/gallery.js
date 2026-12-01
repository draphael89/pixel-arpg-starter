// The reference-compare page. Same bake and preview code as tools/sheets.mjs, drawn
// into canvases: reference crop beside the snapped, lit and per-channel renders.

import { artIds, getArt, bakeArt, refRectFor } from './art/index.js';
import { renderPreview, PREVIEW_MODES } from './art/preview.js';

const list = document.getElementById('list');
const $filter = /** @type {HTMLInputElement} */ (document.getElementById('filter'));
const $scale = /** @type {HTMLSelectElement} */ (document.getElementById('scale'));
const $mode = /** @type {HTMLSelectElement} */ (document.getElementById('mode'));
const q = new URLSearchParams(location.search);
if (q.get('filter')) $filter.value = q.get('filter');
if (q.get('scale')) $scale.value = q.get('scale');
if (q.get('mode')) $mode.value = q.get('mode');

/** @type {Map<string, Promise<HTMLImageElement | null>>} */
const refs = new Map();
function loadRef(path) {
  if (!refs.has(path)) refs.set(path, new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = path; }));
  return refs.get(path);
}

function pixelCanvas(buf, mode, S) {
  const c = document.createElement('canvas');
  c.width = buf.w; c.height = buf.h;
  c.style.width = `${buf.w * S}px`; c.style.height = `${buf.h * S}px`;
  c.getContext('2d').putImageData(new ImageData(renderPreview(buf, mode), buf.w, buf.h), 0, 0);
  return c;
}

function cell(title, el, cls = '') {
  const d = document.createElement('div');
  d.className = `cell ${cls}`;
  const s = document.createElement('span'); s.textContent = title;
  d.append(s, el);
  return d;
}

/** reference crop fitted into a box, smoothed (references are not on the pixel grid) */
function refCanvas(img, rect, bw, bh, under) {
  const [x, y, w, h] = rect ?? [0, 0, img.naturalWidth, img.naturalHeight];
  const k = Math.min(bw / w, bh / h), dpr = devicePixelRatio || 1;
  const c = document.createElement('canvas');
  c.width = Math.round(bw * dpr); c.height = Math.round(bh * dpr);
  c.style.width = `${bw}px`; c.style.height = `${bh}px`;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.drawImage(img, x, y, w, h, ((bw - w * k) / 2) * dpr, ((bh - h * k) / 2) * dpr, w * k * dpr, h * k * dpr);
  if (under) { g.globalAlpha = 0.55; g.imageSmoothingEnabled = false; g.drawImage(under, 0, 0, c.width, c.height); }
  return c;
}

async function render() {
  const f = $filter.value.trim().toLowerCase();
  const ids = artIds().filter((id) => !f || id.toLowerCase().includes(f));
  document.getElementById('count').textContent = `${ids.length} piece(s)`;
  list.replaceChildren();
  for (const id of ids) {
    const def = getArt(id);
    const sec = document.createElement('section');
    sec.className = 'piece';
    const variants = def.variants?.length ? def.variants : [{}];
    let bakes;
    try { bakes = variants.map((v) => ({ v, buf: bakeArt(id, v, 1) })); }
    catch (e) { sec.textContent = `${id}: bake failed — ${e.message}`; list.append(sec); continue; }
    const pw = Math.max(...bakes.map((b) => b.buf.w)), ph = Math.max(...bakes.map((b) => b.buf.h));
    const S = $scale.value === 'auto' ? Math.max(2, Math.min(8, Math.round(112 / Math.max(ph, pw * 0.75)))) : Number($scale.value);
    const img = def.ref ? await loadRef(def.ref) : null;

    const h2 = document.createElement('h2'); h2.textContent = id;
    const meta = document.createElement('p'); meta.className = 'meta';
    const refState = document.createElement('span');
    refState.className = def.ref ? (img ? 'ok' : 'warn') : 'warn';
    refState.textContent = def.ref ? `${img ? 'ref' : 'missing ref'} ${def.ref}${typeof def.refRect === 'function' ? ' [a cell per variant]' : def.refRect ? ` [${def.refRect.join(', ')}]` : ''}` : 'no reference declared';
    meta.append(`${def.kind} · ${pw}×${ph} · ×${S} · `, refState);
    const notes = document.createElement('p'); notes.className = 'notes'; notes.textContent = def.notes ?? '';
    sec.append(h2, meta, notes);

    for (const { v, buf } of bakes) {
      const row = document.createElement('div'); row.className = 'row';
      const label = document.createElement('div'); label.className = 'label';
      label.textContent = Object.entries(v).map(([k, x]) => `${k}=${x}`).join(' ') || 'default';
      row.append(label);
      const snapped = pixelCanvas(buf, 'snapped', S);
      if (img) row.append(cell('ref', refCanvas(img, refRectFor(def, v), pw * S, ph * S, $mode.value === 'onion' ? snapped : null), 'ref'));
      else {
        const m = document.createElement('div'); m.className = 'missing';
        m.style.width = `${pw * S}px`; m.style.height = `${ph * S}px`;
        m.textContent = def.ref ? 'missing' : 'no ref';
        row.append(cell('ref', m));
      }
      for (const mode of PREVIEW_MODES) row.append(cell(mode, mode === 'snapped' ? snapped : pixelCanvas(buf, mode, S)));
      sec.append(row);
    }
    list.append(sec);
  }
  /** @type {any} */ (window).__gallery = { ready: true, pieces: ids.length };
}

for (const el of [$filter, $scale, $mode]) el.addEventListener('input', () => render());
render();
