// A 3x5 pixel font for the HUD and damage numbers, drawn into a PixelBuf. DOM-free.

const GLYPHS = {
  0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001',
  5: '111100111001111', 6: '111100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001111',
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', '/': '001001010100100', '-': '000000111000000', '+': '000010111010000', '!': '010010010000010',
  '.': '000000000000010', ':': '000010000010000', "'": '010010000000000', '·': '000000010000000', ' ': '000000000000000',
};

/** width in pixels of `text` at `scale` (glyphs 3 wide, 1 apart) */
export const textWidth = (text, scale = 1) => Math.max(0, String(text).length * 4 - 1) * scale;

/**
 * Draw text with its top-left at (x, y). `shadow` draws a 1 px drop shadow in that colour.
 * @param {import('../engine/pixelbuf.js').PixelBuf} buf
 */
export function drawText(buf, text, x, y, color, o = {}) {
  const s = o.scale ?? 1, put = (px, py, c) => buf.put(px, py, { c, h: 0 });
  const str = String(text).toUpperCase();
  for (let k = 0; k < str.length; k++) {
    const g = GLYPHS[str[k]] ?? GLYPHS[' '];
    for (let i = 0; i < 15; i++) {
      if (g[i] !== '1') continue;
      const gx = x + k * 4 * s + (i % 3) * s, gy = y + ((i / 3) | 0) * s;
      for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) {
        if (o.shadow !== undefined) put(gx + dx + s, gy + dy + s, o.shadow);
      }
    }
    for (let i = 0; i < 15; i++) {
      if (g[i] !== '1') continue;
      const gx = x + k * 4 * s + (i % 3) * s, gy = y + ((i / 3) | 0) * s;
      for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) put(gx + dx, gy + dy, color);
    }
  }
}
