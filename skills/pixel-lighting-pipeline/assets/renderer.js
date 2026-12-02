// Copied from pixel-arpg-starter/src/engine/renderer.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// WebGL2 renderer. Four passes at a fixed internal resolution, then a whole-number upscale:
//   1. gbuffer  baked layer + y-sorted sprites -> albedo/coverage and height/emissive/normal
//   2. light    ambient + point lights (normal-mapped, with height) + emissive -> lit colour
//   3. snap     lit colour -> palette through the 64^3 lookup table, Bayer dither anchored
//               to world pixels so it never crawls when the camera moves
//   4. present  integer scale to the canvas, letterboxed, with a fade
// Debug views swap what pass 2 writes and skip the snap. Radiance cascades would slot in
// between 1 and 2 later; nothing here assumes they exist.

import { PALETTE, buildLut, LUT_SIZE, LIGHTING, RAMPS } from './palette.js';

export const VIEW_W = 480, VIEW_H = 270;
export const VIEWS = ['final', 'lit', 'albedo', 'normal', 'height', 'emissive', 'light'];
export const MAX_LIGHTS = 32;
const VIEW_CODE = { final: 0, lit: 0, albedo: 1, normal: 2, height: 3, emissive: 4, light: 5 };

const VS = `#version 300 es
uniform vec4 u_rect;    // x, y, w, h in target pixels, origin top-left
uniform vec2 u_target;
void main() {
  vec2 c[6] = vec2[6](vec2(0,0), vec2(1,0), vec2(0,1), vec2(0,1), vec2(1,0), vec2(1,1));
  vec2 p = u_rect.xy + c[gl_VertexID] * u_rect.zw;
  gl_Position = vec4(p.x / u_target.x * 2.0 - 1.0, 1.0 - p.y / u_target.y * 2.0, 0.0, 1.0);
}`;

const FS_GBUFFER = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D u_color, u_data;
uniform ivec2 u_origin, u_size, u_cam;
uniform int u_th;
uniform vec4 u_flash;      // rgb, amount: an unlit colour mixed over the sprite's inside after lighting (a hit flash, a tell's tint)
uniform vec4 u_rim;        // rgb, amount: an unlit colour for the sprite's outline (a tell's red rim)
uniform float u_dissolve;  // 0..1 of the sprite's pixels dropped, in a fixed per-pixel order
layout(location = 0) out vec4 o_color;
layout(location = 1) out vec4 o_data;
layout(location = 2) out vec4 o_over;   // unlit overlay: rgb, amount (the light pass mixes it in after lighting)
void main() {
  ivec2 screen = ivec2(int(gl_FragCoord.x), u_th - 1 - int(gl_FragCoord.y));
  ivec2 local = screen + u_cam - u_origin;
  if (any(lessThan(local, ivec2(0))) || any(greaterThanEqual(local, u_size))) discard;
  vec4 c = texelFetch(u_color, local, 0);
  if (c.a < 0.5) discard;
  if (u_dissolve > 0.0) {
    // integer hash of the sprite-local pixel, so the crumble is the same every frame
    uint h = uint(local.x) * 374761393u + uint(local.y) * 668265263u;
    h = (h ^ (h >> 13u)) * 1274126177u;
    if (float(h & 1023u) / 1024.0 < u_dissolve) discard;
  }
  // outline pixels (near-black) take the rim colour; everything inside takes the flash. Both are
  // unlit, so they land on exact palette colours whatever light falls on the sprite.
  float rim = step(dot(c.rgb, vec3(0.299, 0.587, 0.114)), 0.075);
  o_color = c;
  o_data = texelFetch(u_data, local, 0);
  o_over = rim > 0.5 ? vec4(u_rim.rgb, u_rim.a) : vec4(u_flash.rgb, u_flash.a);
}`;

const FS_LIGHT = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D u_color, u_data, u_over;
uniform int u_th, u_view, u_n;
uniform vec3 u_ambient, u_void;
uniform vec4 u_lpos[${MAX_LIGHTS}];   // screen x, y, height, radius
uniform vec3 u_lcol[${MAX_LIGHTS}];   // colour * intensity
uniform float u_emissive, u_shoulder, u_store, u_wrap;
uniform int u_tone, u_falloff;
out vec4 o;
vec3 shoulder(vec3 L) {
  if (u_tone == 1) {   // 'hue': roll off the brightest channel and scale the rest with it, so warm light stays warm
    float m = max(max(L.r, L.g), L.b);
    return m <= 1.0 ? L : L * ((1.0 + u_shoulder * (1.0 - exp(-(m - 1.0) * 1.5))) / m);
  }
  return mix(L, 1.0 + u_shoulder * (1.0 - exp(-(L - 1.0) * 1.5)), step(1.0, L));   // 'channel'
}
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(u_color, q, 0), d = texelFetch(u_data, q, 0);
  if (c.a < 0.5) { o = vec4(u_view == 0 ? u_void : vec3(0.0), 1.0) * vec4(vec3(u_store), 1.0); return; }
  vec2 p = vec2(float(q.x), float(u_th - 1 - q.y)) + 0.5;
  float h = d.r * 255.0, e = d.g;
  vec2 nxy = (d.ba * 255.0 - 128.0) / 127.0;
  vec3 N = vec3(nxy, sqrt(max(0.0, 1.0 - dot(nxy, nxy))));
  vec3 L = u_ambient + vec3(e * u_emissive);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= u_n) break;
    vec4 lp = u_lpos[i];
    vec3 dv = vec3(lp.xy - p, lp.z - h);
    float r2 = lp.w * lp.w, d2 = dot(dv.xy, dv.xy);
    if (d2 >= r2) continue;
    // 'even': (1 - d²/r²)², a nearly even disc with a soft rim; 'focused': (1 - d/r)², bright at the source
    float att = u_falloff == 1 ? 1.0 - sqrt(d2 / r2) : 1.0 - d2 / r2;
    // wrap lighting: surfaces turned slightly away still catch some light (softer, more readable)
    float ndl = max((dot(N, dv / max(length(dv), 1e-4)) + u_wrap) / (1.0 + u_wrap), 0.0);   // no NaN when a pixel sits on the light
    L += u_lcol[i] * att * att * ndl;
  }
  vec3 col = c.rgb * shoulder(L);
  vec4 ov = texelFetch(u_over, q, 0);
  col = mix(col, ov.rgb, ov.a);
  if (u_view == 1) col = c.rgb;
  else if (u_view == 2) col = vec3(N.xy * 0.5 + 0.5, N.z);
  else if (u_view == 3) col = vec3(h / 48.0);
  else if (u_view == 4) col = c.rgb * e;
  else if (u_view == 5) col = shoulder(L) * 0.5;
  o = vec4(col * u_store, 1.0);
}`;

const FS_SNAP = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
uniform sampler2D u_lit, u_pal;
uniform sampler3D u_lut;
uniform ivec2 u_cam;
uniform int u_th, u_snap;
uniform float u_load, u_dither;
out vec4 o;
const float BAYER[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec3 c = clamp(texelFetch(u_lit, q, 0).rgb * u_load, 0.0, 1.0);
  if (u_snap == 0) { o = vec4(c, 1.0); return; }
  ivec3 cell = ivec3(round(c * ${(LUT_SIZE - 1).toFixed(1)}));
  vec4 l = texelFetch(u_lut, ivec3(cell.b, cell.g, cell.r), 0);
  ivec2 w = ivec2(q.x, u_th - 1 - q.y) + u_cam + ivec2(4096);
  float thr = (BAYER[(w.y & 3) * 4 + (w.x & 3)] + 0.5) / 16.0;
  float wt = l.b * 0.5 * u_dither;
  int idx = int(round((wt > thr ? l.g : l.r) * 255.0));
  o = vec4(texelFetch(u_pal, ivec2(idx, 0), 0).rgb, 1.0);
}`;

// unlit overlay (HUD, damage numbers): already palette colours, copied over the snapped frame
const FS_UI = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D u_ui;
uniform int u_th;
out vec4 o;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(u_ui, ivec2(q.x, u_th - 1 - q.y), 0);
  if (c.a < 0.5) discard;
  o = vec4(c.rgb, 1.0);
}`;

const FS_PRESENT = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D u_src;
uniform vec4 u_dst;
uniform ivec2 u_srcSize;
uniform int u_ch;
uniform float u_fade;
out vec4 o;
void main() {
  vec2 pc = vec2(gl_FragCoord.x, float(u_ch) - gl_FragCoord.y);
  ivec2 s = ivec2(floor((pc - u_dst.xy) / u_dst.zw * vec2(u_srcSize)));
  s = clamp(s, ivec2(0), u_srcSize - 1);
  s.y = u_srcSize.y - 1 - s.y;
  o = vec4(texelFetch(u_src, s, 0).rgb * (1.0 - u_fade), 1.0);
}`;

const NO_FLASH = [0, 0, 0, 0];
const hex3 = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ scale?: number }} [opts] scale: force a whole-number upscale (0 = fit)
 */
export function createRenderer(canvas, opts = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This browser has no WebGL2.');
  const floatTargets = !!gl.getExtension('EXT_color_buffer_float');
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  function program(fs, name) {
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${name} shader: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name} link: ${gl.getProgramInfoLog(p)}`);
    const u = new Proxy({}, { get: (c, k) => (k in c ? c[k] : (c[k] = gl.getUniformLocation(p, /** @type {string} */ (k)))) });
    return { p, u };
  }
  const P = { gbuffer: program(FS_GBUFFER, 'gbuffer'), light: program(FS_LIGHT, 'light'), snap: program(FS_SNAP, 'snap'), present: program(FS_PRESENT, 'present'), ui: program(FS_UI, 'ui') };

  function tex2d(w, h, internal, format, type, data = null) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  function target(textures) {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`framebuffer incomplete: 0x${st.toString(16)}`);
    return fb;
  }

  const gAlbedo = tex2d(VIEW_W, VIEW_H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
  const gData = tex2d(VIEW_W, VIEW_H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
  const gOver = tex2d(VIEW_W, VIEW_H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
  const fbG = target([gAlbedo, gData, gOver]);
  // lit colour can exceed 1 (the shoulder reaches 1.6); without float targets store it halved
  const litTex = floatTargets ? tex2d(VIEW_W, VIEW_H, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT) : tex2d(VIEW_W, VIEW_H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
  const store = floatTargets ? 1 : 0.5;
  const fbLit = target([litTex]);
  const outTex = tex2d(VIEW_W, VIEW_H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
  const fbOut = target([outTex]);

  const palData = new Uint8Array(PALETTE.length * 4);
  PALETTE.forEach((c, i) => { palData.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255], i * 4); });
  const palTex = tex2d(PALETTE.length, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, palData);
  const lutTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D, lutTex);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, LUT_SIZE, LUT_SIZE, LUT_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildLut());
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  /** texture pair for a PixelBuf */
  function upload(buf, prev) {
    if (prev && prev.w === buf.w && prev.h === buf.h) {
      gl.bindTexture(gl.TEXTURE_2D, prev.color); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, buf.w, buf.h, gl.RGBA, gl.UNSIGNED_BYTE, buf.color);
      gl.bindTexture(gl.TEXTURE_2D, prev.data); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, buf.w, buf.h, gl.RGBA, gl.UNSIGNED_BYTE, buf.data);
      return prev;
    }
    if (prev) { gl.deleteTexture(prev.color); gl.deleteTexture(prev.data); }
    return {
      w: buf.w, h: buf.h,
      color: tex2d(buf.w, buf.h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, buf.color),
      data: tex2d(buf.w, buf.h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, buf.data),
    };
  }

  let layer = null, uiTex = null;
  const live = new Set();
  const voidColor = hex3(RAMPS.void[0]);
  /** light uniforms, reused every frame */
  const pos = new Float32Array(MAX_LIGHTS * 4), col = new Float32Array(MAX_LIGHTS * 3);
  const stats = { drawCalls: 0, lights: 0, sprites: 0, floatTargets, scale: 1 };
  let scaleOverride = opts.scale | 0;

  function setRect(prog, x, y, w, h, tw, th) {
    gl.uniform4f(prog.u.u_rect, x, y, w, h);
    gl.uniform2f(prog.u.u_target, tw, th);
  }
  function bind(prog, unit, name, tex, kind = gl.TEXTURE_2D) {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, tex); gl.uniform1i(prog.u[name], unit);
  }

  const r = {
    VIEW_W, VIEW_H, VIEWS,
    stats,
    set scale(v) { scaleOverride = v | 0; },

    /** the floor's baked layer (world origin at 0, 0) */
    setLayer(buf) { layer = upload(buf, layer); },
    /** re-upload one rectangle of the layer after painting into it (blood, bones, opened stairs) */
    patchLayer(buf, x, y, w, h) {
      if (!layer) return;
      x = Math.max(0, x | 0); y = Math.max(0, y | 0); w = Math.min(buf.w - x, w | 0); h = Math.min(buf.h - y, h | 0);
      if (w <= 0 || h <= 0) return;
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, buf.w); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
      gl.bindTexture(gl.TEXTURE_2D, layer.color); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf.color);
      gl.bindTexture(gl.TEXTURE_2D, layer.data); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf.data);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    },
    /** the unlit overlay, a VIEW_W x VIEW_H PixelBuf (only its colour is used); null hides it */
    setUI(buf) {
      if (!buf) { if (uiTex) uiTex.hidden = true; return; }
      if (!uiTex) uiTex = { tex: tex2d(buf.w, buf.h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, buf.color), hidden: false };
      else { gl.bindTexture(gl.TEXTURE_2D, uiTex.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, buf.w, buf.h, gl.RGBA, gl.UNSIGNED_BYTE, buf.color); uiTex.hidden = false; }
    },

    /** a sprite's texture pair; call update() when its pixels change */
    createSprite(buf) {
      const s = { tex: upload(buf, null), update(b) { s.tex = upload(b, s.tex); }, dispose() { gl.deleteTexture(s.tex.color); gl.deleteTexture(s.tex.data); live.delete(s); } };
      live.add(s);
      return s;
    },
    disposeSprites() { for (const s of [...live]) s.dispose(); },

    /**
     * @param {{ cam: { x: number, y: number }, sprites: Array<{ sprite: any, x: number, y: number }>,
     *   lights: Array<{ x: number, y: number, z: number, radius: number, color: number, intensity: number }>,
     *   ambient: [number, number, number], view?: string, fade?: number, dither?: number, ui?: boolean }} f
     *   sprites in draw order (back to front); positions in world pixels (top-left); a sprite may
     *   carry flash [r, g, b, amount] (an unlit colour mixed over its inside after lighting),
     *   rim [r, g, b, amount] (the same for its outline) and dissolve 0..1. ui: draw the
     *   overlay set by setUI().
     */
    render(f) {
      const cam = { x: Math.round(f.cam.x), y: Math.round(f.cam.y) };
      const view = f.view ?? 'final', code = VIEW_CODE[view] ?? 0;
      stats.drawCalls = 0;
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

      // 1. gbuffer
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbG);
      gl.viewport(0, 0, VIEW_W, VIEW_H);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
      gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0.5, 0.5]);
      gl.clearBufferfv(gl.COLOR, 2, [0, 0, 0, 0]);
      gl.useProgram(P.gbuffer.p);
      gl.uniform2i(P.gbuffer.u.u_cam, cam.x, cam.y);
      gl.uniform1i(P.gbuffer.u.u_th, VIEW_H);
      const draw = (tex, x, y, flash, dissolve, rim) => {
        const sx = x - cam.x, sy = y - cam.y;
        if (sx >= VIEW_W || sy >= VIEW_H || sx + tex.w <= 0 || sy + tex.h <= 0) return;
        bind(P.gbuffer, 0, 'u_color', tex.color); bind(P.gbuffer, 1, 'u_data', tex.data);
        const fl = flash ?? NO_FLASH;
        gl.uniform4f(P.gbuffer.u.u_flash, fl[0], fl[1], fl[2], fl[3]);
        const rm = rim ?? NO_FLASH;
        gl.uniform4f(P.gbuffer.u.u_rim, rm[0], rm[1], rm[2], rm[3]);
        gl.uniform1f(P.gbuffer.u.u_dissolve, dissolve ?? 0);
        gl.uniform2i(P.gbuffer.u.u_origin, x, y); gl.uniform2i(P.gbuffer.u.u_size, tex.w, tex.h);
        setRect(P.gbuffer, Math.max(0, sx), Math.max(0, sy), Math.min(VIEW_W, sx + tex.w) - Math.max(0, sx), Math.min(VIEW_H, sy + tex.h) - Math.max(0, sy), VIEW_W, VIEW_H);
        gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;
      };
      if (layer) draw(layer, 0, 0);
      stats.sprites = 0;
      for (const s of f.sprites) { draw(s.sprite.tex, Math.round(s.x), Math.round(s.y), s.flash, s.dissolve, s.rim); stats.sprites++; }

      // 2. light
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbLit);
      gl.useProgram(P.light.p);
      bind(P.light, 0, 'u_color', gAlbedo); bind(P.light, 1, 'u_data', gData); bind(P.light, 2, 'u_over', gOver);
      pos.fill(0); col.fill(0);
      const lights = f.lights.slice(0, MAX_LIGHTS);
      lights.forEach((l, i) => {
        pos.set([l.x - cam.x, l.y - cam.y, l.z, l.radius], i * 4);
        const c = hex3(l.color);
        col.set([c[0] * l.intensity, c[1] * l.intensity, c[2] * l.intensity], i * 3);
      });
      stats.lights = lights.length;
      gl.uniform4fv(P.light.u['u_lpos[0]'], pos); gl.uniform3fv(P.light.u['u_lcol[0]'], col);
      gl.uniform1i(P.light.u.u_n, lights.length);
      gl.uniform1i(P.light.u.u_th, VIEW_H);
      gl.uniform1i(P.light.u.u_view, code);
      gl.uniform3fv(P.light.u.u_ambient, f.ambient);
      gl.uniform3fv(P.light.u.u_void, voidColor);
      gl.uniform1f(P.light.u.u_emissive, LIGHTING.EMISSIVE);
      gl.uniform1f(P.light.u.u_shoulder, LIGHTING.SHOULDER);
      gl.uniform1i(P.light.u.u_tone, LIGHTING.TONE === 'hue' ? 1 : 0);
      gl.uniform1i(P.light.u.u_falloff, LIGHTING.FALLOFF === 'focused' ? 1 : 0);
      gl.uniform1f(P.light.u.u_store, store);
      gl.uniform1f(P.light.u.u_wrap, LIGHTING.WRAP);
      setRect(P.light, 0, 0, VIEW_W, VIEW_H, VIEW_W, VIEW_H);
      gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;

      // 3. snap to the palette
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbOut);
      gl.useProgram(P.snap.p);
      bind(P.snap, 0, 'u_lit', litTex); bind(P.snap, 1, 'u_pal', palTex); bind(P.snap, 2, 'u_lut', lutTex, gl.TEXTURE_3D);
      gl.uniform2i(P.snap.u.u_cam, cam.x, cam.y);
      gl.uniform1i(P.snap.u.u_th, VIEW_H);
      gl.uniform1i(P.snap.u.u_snap, view === 'final' ? 1 : 0);
      gl.uniform1f(P.snap.u.u_load, 1 / store);
      gl.uniform1f(P.snap.u.u_dither, f.dither ?? 1);
      setRect(P.snap, 0, 0, VIEW_W, VIEW_H, VIEW_W, VIEW_H);
      gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;

      // 3b. the unlit overlay, only on the final view so debug views show the world alone
      if (f.ui && uiTex && !uiTex.hidden && view === 'final') {
        gl.useProgram(P.ui.p);
        bind(P.ui, 0, 'u_ui', uiTex.tex);
        gl.uniform1i(P.ui.u.u_th, VIEW_H);
        setRect(P.ui, 0, 0, VIEW_W, VIEW_H, VIEW_W, VIEW_H);
        gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;
      }

      // 4. present: largest whole-number scale that fits, centred
      const dpr = (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1;
      const cw = Math.max(1, Math.round(canvas.clientWidth * dpr)) || VIEW_W, ch = Math.max(1, Math.round(canvas.clientHeight * dpr)) || VIEW_H;
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      const k = scaleOverride > 0 ? scaleOverride : Math.max(1, Math.floor(Math.min(cw / VIEW_W, ch / VIEW_H)));
      stats.scale = k;
      const dw = VIEW_W * k, dh = VIEW_H * k, dx = Math.floor((cw - dw) / 2), dy = Math.floor((ch - dh) / 2);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(voidColor[0] * 0.5, voidColor[1] * 0.5, voidColor[2] * 0.5, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(P.present.p);
      bind(P.present, 0, 'u_src', outTex);
      gl.uniform4f(P.present.u.u_dst, dx, dy, dw, dh);
      gl.uniform2i(P.present.u.u_srcSize, VIEW_W, VIEW_H);
      gl.uniform1i(P.present.u.u_ch, ch);
      gl.uniform1f(P.present.u.u_fade, Math.max(0, Math.min(1, f.fade ?? 0)));
      setRect(P.present, dx, dy, dw, dh, cw, ch);
      gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;
    },

    /** the last frame at internal resolution, rows top-down, RGBA */
    readFrame() {
      const px = new Uint8Array(VIEW_W * VIEW_H * 4), out = new Uint8Array(VIEW_W * VIEW_H * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbOut);
      gl.readPixels(0, 0, VIEW_W, VIEW_H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (let y = 0; y < VIEW_H; y++) out.set(px.subarray((VIEW_H - 1 - y) * VIEW_W * 4, (VIEW_H - y) * VIEW_W * 4), y * VIEW_W * 4);
      return { w: VIEW_W, h: VIEW_H, rgba: out };
    },

    glError: () => gl.getError(),
  };
  return r;
}
