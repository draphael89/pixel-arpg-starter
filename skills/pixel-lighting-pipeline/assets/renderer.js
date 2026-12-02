// Copied from pixel-arpg-starter/src/engine/renderer.js by tools/sync-skills.mjs. Edit the starter, then re-sync.
// WebGL2 renderer. Four passes at a fixed internal resolution, then a whole-number upscale:
//   1. gbuffer  baked layer + y-sorted sprites (with hit-flash, tint, Bayer stipple alpha) -> albedo/coverage and height/emissive/normal
//   2. light    ambient + point lights (normal-mapped, height-aware, 2D tile/pillar shadow occlusion) + emissive -> lit colour
//   3. snap     lit colour -> palette through the 64^3 lookup table, Bayer dither anchored
//               to world pixels so it never crawls when the camera moves
//   4. present  integer scale to the canvas, letterboxed, with fade and optional damage pulse
// Debug views swap what pass 2 writes and skip the snap.

import { PALETTE, buildLut, LUT_SIZE, LIGHTING, RAMPS } from './palette.js';

export const VIEW_W = 480, VIEW_H = 270;
export const VIEWS = ['final', 'lit', 'albedo', 'normal', 'height', 'emissive', 'light'];
export const MAX_LIGHTS = 48;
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
uniform int u_th, u_flipX;
uniform float u_flash, u_alpha;
uniform vec3 u_tint;
layout(location = 0) out vec4 o_color;
layout(location = 1) out vec4 o_data;
const float BAYER[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
void main() {
  ivec2 screen = ivec2(int(gl_FragCoord.x), u_th - 1 - int(gl_FragCoord.y));
  ivec2 local = screen + u_cam - u_origin;
  if (any(lessThan(local, ivec2(0))) || any(greaterThanEqual(local, u_size))) discard;
  ivec2 samplePos = u_flipX != 0 ? ivec2(u_size.x - 1 - local.x, local.y) : local;
  vec4 c = texelFetch(u_color, samplePos, 0);
  if (c.a < 0.5) discard;
  if (u_alpha < 0.99) {
    ivec2 w = screen + u_cam + ivec2(4096);
    float thr = (BAYER[(w.y & 3) * 4 + (w.x & 3)] + 0.5) / 16.0;
    if (u_alpha <= thr) discard;
  }
  vec4 d = texelFetch(u_data, samplePos, 0);
  if (u_flipX != 0) d.b = 1.0 - d.b;
  vec3 col = c.rgb * u_tint;
  if (u_flash > 0.001) {
    col = mix(col, vec3(1.0, 0.96, 0.88), u_flash);
    d.g = max(d.g, u_flash * 0.9);
  }
  o_color = vec4(col, 1.0);
  o_data = d;
}`;

const FS_LIGHT = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D u_color, u_data, u_occ;
uniform int u_th, u_view, u_n, u_useOcc;
uniform ivec2 u_cam, u_occSize;
uniform float u_tile;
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

float occAt(ivec2 t) {
  if (t.x < 0 || t.y < 0 || t.x >= u_occSize.x || t.y >= u_occSize.y) return 1.0;
  return texelFetch(u_occ, t, 0).r;
}

float marchVis(vec2 startPos, vec2 lPos, ivec2 ignoreA, ivec2 ignoreB) {
  vec2 delta = lPos - startPos;
  float dist = length(delta);
  if (dist < 2.0) return 1.0;
  int steps = clamp(int(ceil(dist / 4.5)), 4, 32);
  float vis = 1.0;
  for (int s = 1; s < steps; s++) {
    float t = float(s) / float(steps);
    ivec2 st = ivec2(floor((startPos + delta * t) / u_tile));
    if (st == ignoreA || st == ignoreB) continue;
    float o = occAt(st);
    if (o > 0.9) return 0.0;
    if (o > 0.45) vis = min(vis, 0.34);
  }
  return vis;
}

float lightOcclusion(vec2 wPos, vec2 lPos, float h) {
  if (u_useOcc == 0) return 1.0;
  ivec2 pt = ivec2(floor(wPos / u_tile));
  ivec2 lt = ivec2(floor(lPos / u_tile));
  float selfO = occAt(pt);
  // Tall sprite (e.g. hero/boss head) poking visually over a wall tile: trace from its base tile
  if (selfO > 0.9 && h > 19.5) {
    vec2 basePos = vec2(wPos.x, wPos.y + (h - 14.0) * 0.75);
    ivec2 bt = ivec2(floor(basePos / u_tile));
    if (occAt(bt) <= 0.9) return marchVis(basePos, lPos, bt, lt);
  }
  if (selfO > 0.9) {
    // South-facing wall face (open floor immediately south): receives light from the room side only
    if (occAt(pt + ivec2(0, 1)) <= 0.9) {
      float wallBaseY = float(pt.y + 1) * u_tile;
      if (lPos.y < wallBaseY - 4.0) return 0.0;
      vec2 foot = vec2(wPos.x, wallBaseY + 1.5);
      return marchVis(foot, lPos, ivec2(floor(foot / u_tile)), lt);
    }
    // Wall cap: only allow subtle rim catch on the 2-3 px trim bordering open space or a wall face lip
    vec2 local = wPos - vec2(pt) * u_tile;
    if (local.y >= u_tile - 2.5 && occAt(pt + ivec2(0, 2)) <= 0.9) {
      float wallBaseY = float(pt.y + 2) * u_tile;
      if (lPos.y < wallBaseY - 2.0) return 0.0;
      vec2 foot = vec2(wPos.x, wallBaseY + 1.5);
      return 0.42 * marchVis(foot, lPos, ivec2(floor(foot / u_tile)), lt);
    }
    if (local.y < 2.5 && occAt(pt + ivec2(0, -1)) <= 0.9) {
      vec2 edge = vec2(wPos.x, float(pt.y) * u_tile - 1.5);
      return 0.45 * marchVis(edge, lPos, ivec2(floor(edge / u_tile)), lt);
    }
    if (local.x < 2.5 && occAt(pt + ivec2(-1, 0)) <= 0.9) {
      vec2 edge = vec2(float(pt.x) * u_tile - 1.5, wPos.y);
      return 0.45 * marchVis(edge, lPos, ivec2(floor(edge / u_tile)), lt);
    }
    if (local.x >= u_tile - 2.5 && occAt(pt + ivec2(1, 0)) <= 0.9) {
      vec2 edge = vec2(float(pt.x + 1) * u_tile + 1.5, wPos.y);
      return 0.45 * marchVis(edge, lPos, ivec2(floor(edge / u_tile)), lt);
    }
    return 0.0;
  }
  // Open floor or standing pillar/prop: ignore own base tile for tall objects so pillars light on their front side
  ivec2 baseTile = h > 10.0 ? ivec2(floor(vec2(wPos.x, wPos.y + h * 0.45) / u_tile)) : pt;
  return marchVis(wPos, lPos, baseTile, lt);
}

void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(u_color, q, 0), d = texelFetch(u_data, q, 0);
  if (c.a < 0.5) { o = vec4(u_view == 0 ? u_void : vec3(0.0), 1.0) * vec4(vec3(u_store), 1.0); return; }
  vec2 p = vec2(float(q.x), float(u_th - 1 - q.y)) + 0.5;
  vec2 wPos = p + vec2(u_cam);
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
    float occ = lightOcclusion(wPos, lp.xy + vec2(u_cam), h);
    if (occ <= 0.001) continue;
    // 'even': (1 - d²/r²)², a nearly even disc with a soft rim; 'focused': (1 - d/r)², bright at the source
    float att = u_falloff == 1 ? 1.0 - sqrt(d2 / r2) : 1.0 - d2 / r2;
    // wrap lighting: surfaces turned slightly away still catch some light (softer, more readable)
    float ndl = max((dot(N, dv / max(length(dv), 1e-4)) + u_wrap) / (1.0 + u_wrap), 0.0);
    L += u_lcol[i] * att * att * ndl * occ;
  }
  vec3 col = c.rgb * shoulder(L);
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

const FS_PRESENT = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D u_src;
uniform vec4 u_dst;
uniform ivec2 u_srcSize;
uniform int u_ch;
uniform float u_fade, u_hurt;
out vec4 o;
void main() {
  vec2 pc = vec2(gl_FragCoord.x, float(u_ch) - gl_FragCoord.y);
  vec2 uv = (pc - u_dst.xy) / u_dst.zw;
  ivec2 s = ivec2(floor(uv * vec2(u_srcSize)));
  s = clamp(s, ivec2(0), u_srcSize - 1);
  s.y = u_srcSize.y - 1 - s.y;
  vec3 col = texelFetch(u_src, s, 0).rgb;
  if (u_hurt > 0.001) {
    vec2 d = (uv - 0.5) * 2.0;
    float edge = smoothstep(0.62, 1.38, length(d));
    col = mix(col, vec3(0.75, 0.08, 0.14), edge * u_hurt * 0.34);
  }
  o = vec4(col * (1.0 - u_fade), 1.0);
}`;

const hex3 = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ scale?: number, occlusion?: boolean }} [opts] scale: force a whole-number upscale (0 = fit)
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
  const P = { gbuffer: program(FS_GBUFFER, 'gbuffer'), light: program(FS_LIGHT, 'light'), snap: program(FS_SNAP, 'snap'), present: program(FS_PRESENT, 'present') };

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
  const fbG = target([gAlbedo, gData]);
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

  /** 1x1 dummy occlusion texture until setOcclusion() uploads the floor map */
  let occTex = tex2d(1, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
  let occW = 1, occH = 1, occTile = 16, hasOcc = false;
  let useOcclusion = opts.occlusion !== false;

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

  let layer = null;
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
    set occlusion(v) { useOcclusion = !!v; },

    /** the floor's baked layer (world origin at 0, 0) */
    setLayer(buf) { layer = upload(buf, layer); },

    /**
     * Upload a per-tile light occlusion map: 0 = open, 160 = tall pillar shadow, 255 = solid wall.
     * @param {Uint8Array} data @param {number} w @param {number} h @param {number} [tileSize]
     */
    setOcclusion(data, w, h, tileSize = 16) {
      if (occTex) gl.deleteTexture(occTex);
      occTex = tex2d(w, h, gl.R8, gl.RED, gl.UNSIGNED_BYTE, data);
      occW = w; occH = h; occTile = tileSize; hasOcc = true;
    },

    /** a sprite's texture pair; call update() when its pixels change */
    createSprite(buf) {
      const s = { tex: upload(buf, null), update(b) { s.tex = upload(b, s.tex); }, dispose() { gl.deleteTexture(s.tex.color); gl.deleteTexture(s.tex.data); live.delete(s); } };
      live.add(s);
      return s;
    },
    disposeSprites() { for (const s of [...live]) s.dispose(); },

    /**
     * @param {{ cam: { x: number, y: number }, sprites: Array<{ sprite: any, x: number, y: number, flash?: number, alpha?: number, tint?: [number, number, number], flipX?: boolean }>,
     *   lights: Array<{ x: number, y: number, z: number, radius: number, color: number, intensity: number }>,
     *   ambient: [number, number, number], view?: string, fade?: number, hurt?: number, dither?: number }} f
     *   sprites in draw order (back to front); positions in world pixels (top-left)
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
      gl.useProgram(P.gbuffer.p);
      gl.uniform2i(P.gbuffer.u.u_cam, cam.x, cam.y);
      gl.uniform1i(P.gbuffer.u.u_th, VIEW_H);
      const draw = (tex, x, y, flash = 0, alpha = 1, tint = null, flipX = false) => {
        const sx = x - cam.x, sy = y - cam.y;
        if (sx >= VIEW_W || sy >= VIEW_H || sx + tex.w <= 0 || sy + tex.h <= 0) return;
        bind(P.gbuffer, 0, 'u_color', tex.color); bind(P.gbuffer, 1, 'u_data', tex.data);
        gl.uniform2i(P.gbuffer.u.u_origin, x, y); gl.uniform2i(P.gbuffer.u.u_size, tex.w, tex.h);
        gl.uniform1f(P.gbuffer.u.u_flash, flash);
        gl.uniform1f(P.gbuffer.u.u_alpha, alpha);
        gl.uniform3f(P.gbuffer.u.u_tint, tint ? tint[0] : 1, tint ? tint[1] : 1, tint ? tint[2] : 1);
        gl.uniform1i(P.gbuffer.u.u_flipX, flipX ? 1 : 0);
        setRect(P.gbuffer, Math.max(0, sx), Math.max(0, sy), Math.min(VIEW_W, sx + tex.w) - Math.max(0, sx), Math.min(VIEW_H, sy + tex.h) - Math.max(0, sy), VIEW_W, VIEW_H);
        gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;
      };
      if (layer) draw(layer, 0, 0);
      stats.sprites = 0;
      for (const s of f.sprites) {
        draw(s.sprite.tex, Math.round(s.x), Math.round(s.y), s.flash ?? 0, s.alpha ?? 1, s.tint ?? null, !!s.flipX);
        stats.sprites++;
      }

      // 2. light
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbLit);
      gl.useProgram(P.light.p);
      bind(P.light, 0, 'u_color', gAlbedo); bind(P.light, 1, 'u_data', gData); bind(P.light, 2, 'u_occ', occTex);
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
      gl.uniform2i(P.light.u.u_cam, cam.x, cam.y);
      gl.uniform2i(P.light.u.u_occSize, occW, occH);
      gl.uniform1f(P.light.u.u_tile, occTile);
      gl.uniform1i(P.light.u.u_useOcc, useOcclusion && hasOcc ? 1 : 0);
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
      gl.uniform1f(P.present.u.u_hurt, view === 'final' ? Math.max(0, Math.min(1, f.hurt ?? 0)) : 0);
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
