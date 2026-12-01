// Copied from pixel-arpg-starter/tools/image.mjs by tools/sync-skills.mjs. Edit the starter, then re-sync.
// Tiny RGBA image helpers for composing contact sheets in Node, plus a 3x5 bitmap font
// so the sheets carry their own labels (useful when a model, not a person, reads them).

const GLYPHS = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111',
  9: '111101111001110', ' ': '000000000000000', '.': '000000000000010', '-': '000000111000000', _: '000000000000111',
  ':': '000010000010000', '/': '001001010100100', '(': '001010010010001', ')': '100010010010100', '=': '000111000111000',
  ',': '000000000010100', '[': '011010010010011', ']': '110010010010110', '{': '011010110010011', '}': '110010011010110',
  "'": '010010000000000', '"': '101101000000000', '!': '010010010000010', '?': '110001010000010', '+': '000010111010000',
  '#': '101111101111101', '%': '101001010100101', '>': '100010001010100', '<': '001010100010001',
};

export class Img {
  constructor(w, h, bg = 0x000000, alpha = 255) {
    this.w = w; this.h = h; this.rgba = new Uint8Array(w * h * 4);
    if (alpha) this.fill(0, 0, w, h, bg, alpha);
  }
  fill(x0, y0, w, h, c, a = 255) {
    for (let y = Math.max(0, y0); y < Math.min(this.h, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(this.w, x0 + w); x++) {
      const o = (y * this.w + x) * 4;
      this.rgba[o] = (c >> 16) & 255; this.rgba[o + 1] = (c >> 8) & 255; this.rgba[o + 2] = c & 255; this.rgba[o + 3] = a;
    }
  }
  /** checkerboard so transparent pixels read as empty */
  checker(x0, y0, w, h, size = 4, a = 0x1c1b24, b = 0x24232e) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) this.fill(x0 + x, y0 + y, 1, 1, ((x / size | 0) + (y / size | 0)) & 1 ? a : b);
  }
  /** nearest-neighbour blit of an RGBA buffer, alpha-over, scaled by an integer */
  blit(src, sw, sh, dx, dy, scale = 1) {
    for (let y = 0; y < sh * scale; y++) for (let x = 0; x < sw * scale; x++) {
      const tx = dx + x, ty = dy + y;
      if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) continue;
      const s = (((y / scale) | 0) * sw + ((x / scale) | 0)) * 4, a = src[s + 3] / 255;
      if (!a) continue;
      const o = (ty * this.w + tx) * 4;
      for (let k = 0; k < 3; k++) this.rgba[o + k] = Math.round(src[s + k] * a + this.rgba[o + k] * (1 - a));
      this.rgba[o + 3] = 255;
    }
  }
  /**
   * Fit a crop of a source image into a box, keeping its aspect: area-averaged when
   * shrinking, nearest when enlarging. Centred in the box.
   */
  blitFit(src, sw, crop, bx, by, bw, bh) {
    const [cx, cy, cw, ch] = crop, k = Math.min(bw / cw, bh / ch);
    const tw = Math.max(1, Math.round(cw * k)), th = Math.max(1, Math.round(ch * k));
    const ox = bx + ((bw - tw) >> 1), oy = by + ((bh - th) >> 1);
    const out = new Uint8Array(tw * th * 4);
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      const sx0 = cx + (x * cw) / tw, sx1 = cx + ((x + 1) * cw) / tw, sy0 = cy + (y * ch) / th, sy1 = cy + ((y + 1) * ch) / th;
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let sy = Math.floor(sy0); sy < Math.max(Math.floor(sy0) + 1, Math.ceil(sy1)); sy++) {
        for (let sx = Math.floor(sx0); sx < Math.max(Math.floor(sx0) + 1, Math.ceil(sx1)); sx++) {
          const s = (sy * sw + sx) * 4;
          r += src[s]; g += src[s + 1]; b += src[s + 2]; a += src[s + 3]; n++;
        }
      }
      const o = (y * tw + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
    }
    this.blit(out, tw, th, ox, oy, 1);
  }
  /** 3x5 font, uppercased; returns the x after the text */
  text(str, x, y, c = 0xd8d4c8, scale = 2) {
    for (const ch of String(str).toUpperCase()) {
      const g = GLYPHS[ch] ?? GLYPHS['?'];
      for (let i = 0; i < 15; i++) if (g[i] === '1') this.fill(x + (i % 3) * scale, y + ((i / 3) | 0) * scale, scale, scale, c);
      x += 4 * scale;
    }
    return x;
  }
}

export const textWidth = (str, scale = 2) => String(str).length * 4 * scale;
