// Minimal PNG writer/reader and an RGBA canvas for contact sheets. Node only, no dependencies.
import zlib from 'node:zlib';
import fs from 'node:fs';
import { RAMP_RGB } from '../palette.js';

const T = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = T[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(t, 4, 'latin1'); d.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + d.length)), 8 + d.length); return o; };
export function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export class Img {
  /** bg = [r, g, b], or null for a transparent canvas (sprite frames) */
  constructor(w, h, bg = [0x8a, 0x8a, 0x92]) { this.w = w; this.h = h; this.d = new Uint8ClampedArray(w * h * 4); if (bg) this.rect(0, 0, w, h, bg); }
  rect(x, y, w, h, c) { for (let j = Math.max(0, y); j < Math.min(this.h, y + h); j++) for (let i = Math.max(0, x); i < Math.min(this.w, x + w); i++) { const p = (j * this.w + i) * 4; this.d[p] = c[0]; this.d[p + 1] = c[1]; this.d[p + 2] = c[2]; this.d[p + 3] = 255; } }
  /** draw a Buf with its anchor at (x, y), integer scale k. view: 'albedo' | 'value' (greyscale) | 'normal' | 'z' | 'sil' | 'em' | 'part' */
  buf(b, x, y, k = 1, view = 'albedo', normals = null) {
    for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
      const p = j * b.w + i; if (!b.ramp[p]) continue; let c = RAMP_RGB[b.ramp[p]][b.step[p]];
      if (view === 'value') { const l = Math.round(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]); c = [l, l, l]; }
      if (view === 'normal') c = normals[b.n[p]].map((v) => 127 + v * 127); else if (view === 'z') c = [b.z[p], b.z[p], b.z[p]]; else if (view === 'sil') c = [10, 8, 14];
      else if (view === 'em') c = [b.em[p], b.em[p], b.em[p]]; else if (view === 'part') c = [(b.part[p] * 73) & 255, (b.part[p] * 151) & 255, (b.part[p] * 199) & 255];
      this.rect(x + (i - b.ox) * k, y + (j - b.oy) * k, k, k, c);
    }
  }
  save(path) { fs.mkdirSync(path.replace(/[^/]*$/, '') || '.', { recursive: true }); fs.writeFileSync(path, encodePng(this.w, this.h, this.d)); return path; }
}
