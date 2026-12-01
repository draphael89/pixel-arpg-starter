// Copied from pixel-arpg-starter/src/art/preview.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// CPU renderings of a baked piece, one per channel, plus a lit and palette-snapped
// preview. DOM-free: the gallery page and tools/sheets.mjs produce identical pixels.
// The lit preview uses a fixed key light (LIGHTING.PREVIEW_*), not the game's lights.

import { buildLut, snap, shoulder, LIGHTING } from './palette.js';

export const PREVIEW_MODES = ['snapped', 'lit', 'albedo', 'normal', 'height', 'emissive'];

/**
 * @param {import('./pixelbuf.js').PixelBuf} buf
 * @param {string} mode one of PREVIEW_MODES
 * @returns {Uint8ClampedArray} RGBA, alpha 0 where the piece has no coverage
 */
export function renderPreview(buf, mode) {
  const { w, h, color, data } = buf;
  const out = new Uint8ClampedArray(w * h * 4);
  const lut = mode === 'snapped' ? buildLut() : null;
  const [kx, ky, kz] = LIGHTING.PREVIEW_KEY, kl = Math.hypot(kx, ky, kz);
  let maxH = 1;
  if (mode === 'height') for (let i = 0; i < w * h; i++) if (color[i * 4 + 3]) maxH = Math.max(maxH, data[i * 4]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4;
    if (!color[o + 3]) continue;
    let r = color[o], g = color[o + 1], b = color[o + 2];
    if (mode === 'normal') {
      r = data[o + 2]; g = data[o + 3]; b = 255;
      const nx = (data[o + 2] - 128) / 127, ny = (data[o + 3] - 128) / 127;
      b = Math.round(128 + 127 * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)));
    } else if (mode === 'height') {
      r = g = b = Math.round(40 + 215 * (data[o] / maxH));
    } else if (mode === 'emissive') {
      const e = data[o + 1] / 255;
      r = Math.round(color[o] * e); g = Math.round(color[o + 1] * e); b = Math.round(color[o + 2] * e);
    } else if (mode === 'lit' || mode === 'snapped') {
      const L = litAmount(data[o + 1] / 255, (data[o + 2] - 128) / 127, (data[o + 3] - 128) / 127, kx / kl, ky / kl, kz / kl);
      const m = shoulder(L);
      r *= m; g *= m; b *= m;
      if (mode === 'snapped') {
        const c = snap(r, g, b, x, y, 1, lut);
        r = (c >> 16) & 255; g = (c >> 8) & 255; b = c & 255;
      }
    }
    out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255;
  }
  return out;
}

/** ambient + key diffuse + emissive, the same sum the game's light pass makes */
function litAmount(e, nx, ny, lx, ly, lz) {
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
  const d = Math.max(0, nx * lx + ny * ly + nz * lz);
  return LIGHTING.PREVIEW_AMBIENT + LIGHTING.PREVIEW_KEY_GAIN * d + e * LIGHTING.EMISSIVE;
}
