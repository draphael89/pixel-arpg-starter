import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { rampAt } from '../../../engine/palette.js';

// PIPELINE FIXTURE, not game art. tools/make-fixture.mjs draws this same shape at 6x into
// refs/fixtures/testcard.png, and this entry points back at that crop. If the gallery and
// the contact sheet show the two cells matching, reference loading, cropping and fitting
// work. Real pieces point at refs/locked/ instead.

export const FIXTURE = { scale: 6, at: [24, 16], w: 12, h: 16 };

registerArt({
  id: 'fixture.testcard',
  kind: 'fixture',
  size: { w: FIXTURE.w, h: FIXTURE.h },
  anchor: { x: 6, y: 15 },
  ref: 'refs/fixtures/testcard.png',
  refRect: [FIXTURE.at[0], FIXTURE.at[1], FIXTURE.w * FIXTURE.scale, FIXTURE.h * FIXTURE.scale],
  notes: 'Pipeline fixture: the reference crop is generated from this piece, so the two cells must match exactly.',
  bake() {
    const b = new PixelBuf(FIXTURE.w, FIXTURE.h);
    b.rect(2, 10, 8, 6, { c: rampAt('stone', 3), h: 4 });
    b.ellipse(6, 6, 5, 5, (x, y, u, v) => ({ c: rampAt('arcane', v < 0.4 ? 5 : 3), h: 10 }));
    b.rect(5, 3, 2, 2, { c: rampAt('bone', 2), h: 12, e: 0.6 });
    b.deriveNormals({ strength: 0.6 });
    b.outline(rampAt('void', 0));
    return b;
  },
});
