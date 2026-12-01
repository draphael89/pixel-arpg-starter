# WebGL2 pitfalls for this pipeline

## Orientation (the most common bug)
- **Framebuffers are bottom-up.** `gl_FragCoord.y = 0` is the *bottom* row. Game logic is
  top-down, so compute `screenY = targetHeight − 1 − int(gl_FragCoord.y)` before using
  world coordinates.
- **Texture rows are uploaded as given.** `texImage2D` with a top-down pixel array puts the
  array's row 0 at texel row 0. Using `texelFetch(tex, ivec2(x, yTopDown))` with top-down
  coordinates is therefore consistent and needs no flip.
- **Reading back a pass written in the previous pass** at `ivec2(gl_FragCoord.xy)` stays
  consistent, because both are in GL orientation. Only convert when you move into or out of
  world space.
- **Present pass:** take the canvas y top-down, map it into the source rect, then flip it to
  the source texture's GL row.
- **`readPixels` returns rows bottom-up.** Flip them before encoding a PNG.

## Quads with no vertex buffer
Use `gl_VertexID` with a constant array of 6 corners, and keep one empty VAO bound. Pass the
rect in target pixels (top-left origin) and convert to clip space with the y flip:
`(x/w·2 − 1, 1 − y/h·2)`. Clip the rect to the screen, but compute the texel lookup from the
world coordinate, not from the clipped rect's origin.

## Multiple render targets
- Call `gl.drawBuffers([COLOR_ATTACHMENT0, COLOR_ATTACHMENT1])` while the framebuffer is
  bound; the state is stored per framebuffer.
- Declare `layout(location = N) out vec4` in the shader.
- Clear each attachment with `gl.clearBufferfv(gl.COLOR, i, …)`, using a distinct clear
  value for each.

## The lookup table as a 3D texture
- Upload with `texImage3D(TEXTURE_3D, 0, RGBA8, 64, 64, 64, …)`.
- Data index `((r·64 + g)·64 + b)` means width = b, height = g, depth = r, so fetch with
  `texelFetch(lut, ivec3(b, g, r), 0)`.
- Declare `precision highp sampler3D`.
- Use NEAREST filtering: the table stores indices, and interpolating indices is meaningless.

## Integer and precision details
- Index values stored in RGBA8 come back as `v/255`, so recover them with
  `int(round(v·255.0))`.
- Bitwise AND on negative ints: add a large positive offset (`+ivec2(4096)`) before `& 3`.
- Set `gl.pixelStorei(UNPACK_ALIGNMENT, 1)` for odd-width uploads.

## Float targets
- Rendering to RGBA16F needs `EXT_color_buffer_float`, which may be missing.
- Fallback: an RGBA8 lit target that stores value ÷ 2, multiplied by 2 when read.

## Re-uploading changed art
- Use `texSubImage2D` when the size is unchanged (an animated figure, for example).
- Recreate the texture only when the size changes.
- Delete textures when a level is replaced, or GPU memory grows on every floor.

## Captures and hidden panes
- `preserveDrawingBuffer: false` (the default, and faster) means the canvas content is gone
  after compositing. Read pixels either inside the same requestAnimationFrame callback that
  rendered, or from your own internal target (`readFrame()`).
- An in-app browser pane that is hidden can screenshot a WebGL canvas as black while the game
  renders fine. Verify by reading pixels, or by capturing headlessly.
- Headless Chromium runs WebGL2 under SwiftShader:
  `--use-angle=swiftshader --enable-unsafe-swiftshader`. Use Playwright's
  `chrome-headless-shell`, never the system Chrome.

## Context loss
The bundled `renderer.js` doesn't handle this yet. To add it, handle
`webglcontextlost` / `webglcontextrestored` by rebuilding every GL resource, and
re-upload the current level from its CPU pixel buffers. Keep those buffers (or the seed) for
exactly this. If rebuilding throws, show an error instead of staying silently lost.
