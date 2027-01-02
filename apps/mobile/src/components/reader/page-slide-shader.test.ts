import { beforeAll, describe, expect, test } from 'bun:test';
import CanvasKitInit, { type CanvasKit, type RuntimeEffect } from 'canvaskit-wasm/bin/full/canvaskit.js';

import { makeLeaf, type Radii } from './page-curl-geometry';
import { SLIDE_SKSL, slideUniformArray, slideUniforms } from './page-slide-shader';

// Skia's own compiler and rasterizer, through CanvasKit, as the curl's effect is tested.

const W = 200;
const H = 120;
const viewport = { width: W, height: H };
let CK: CanvasKit;
let effect: RuntimeEffect;

beforeAll(async () => {
  const dir = require.resolve('canvaskit-wasm/bin/full/canvaskit.js').replace(/canvaskit\.js$/, '');
  CK = await CanvasKitInit({ locateFile: (file: string) => dir + file });
  const errors: string[] = [];
  const made = CK.RuntimeEffect.Make(SLIDE_SKSL, (e) => errors.push(e));
  if (!made) throw new Error(errors.join('\n'));
  effect = made;
});

type Rgb = [number, number, number];
/** A page: `paper`, with a column of `ink` two points wide at each x in `marks`. */
function page(paper: Rgb, ink: Rgb = paper, marks: number[] = []) {
  const px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) px.set([...(marks.some((m) => x >= m && x < m + 2) ? ink : paper), 255], (y * W + x) * 4);
  const info = { width: W, height: H, alphaType: CK.AlphaType.Unpremul, colorType: CK.ColorType.RGBA_8888, colorSpace: CK.ColorSpace.SRGB };
  return CK.MakeImage(info, px, W * 4)!;
}

function draw(t: number, sheet: ReturnType<typeof page>, beneath: ReturnType<typeof page>, o: { mirrored?: boolean; corners?: Radii } = {}) {
  const mirrored = o.mirrored ?? false;
  const leaf = makeLeaf({ x: 0, y: 0, ...viewport }, viewport, o.corners ?? [0, 0, 0, 0], false, mirrored);
  const surface = CK.MakeSurface(W, H)!;
  const sampler = (img: ReturnType<typeof page>) => img.makeShaderOptions(CK.TileMode.Clamp, CK.TileMode.Clamp, CK.FilterMode.Nearest, CK.MipmapMode.None);
  const shader = effect.makeShaderWithChildren(slideUniformArray(slideUniforms(viewport, mirrored, leaf, t, 1)), [sampler(sheet), sampler(beneath)]);
  const paint = new CK.Paint();
  paint.setShader(shader);
  surface.getCanvas().drawPaint(paint);
  const pixels = surface.makeImageSnapshot().readPixels(0, 0, { width: W, height: H, alphaType: CK.AlphaType.Unpremul, colorType: CK.ColorType.RGBA_8888, colorSpace: CK.ColorSpace.SRGB }) as Uint8Array;
  return (x: number, y: number): Rgb => {
    const i = (Math.round(y) * W + Math.round(x)) * 4;
    return [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
  };
}

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];
const PAPER: Rgb = [250, 249, 245];

describe('the slide effect', () => {
  test('compiles with the uniforms the app sets', () => {
    const leaf = makeLeaf({ x: 0, y: 0, ...viewport }, viewport, [0, 0, 0, 0], false, false);
    expect(effect.getUniformFloatCount()).toBe(slideUniformArray(slideUniforms(viewport, false, leaf, 0, 1)).length);
  });

  test('at rest it is the sheet, exactly, on dark paper and on light', () => {
    for (const paper of [BLACK, PAPER]) {
      const at = draw(0, page(paper, [120, 120, 120], [50]), page([0, 0, 200]), { corners: [0, 30, 30, 0] });
      expect(at(100, 60)).toEqual(paper);
      expect(at(50, 60)).toEqual([120, 120, 120]);
      // The trailing edge, and a rounded corner of it: still the sheet's page.
      expect(at(199, 60)).toEqual(paper);
      expect(at(197, 117)).toEqual(paper);
    }
  });

  test('gone, it is the page beneath, exactly, where the pager has it', () => {
    const at = draw(1, page(BLACK), page([0, 0, 200], WHITE, [0, 120]));
    expect(at(0, 60)).toEqual(WHITE);
    expect(at(60, 60)).toEqual([0, 0, 200]);
    expect(at(120, 60)).toEqual(WHITE);
    expect(at(122, 60)).toEqual([0, 0, 200]);
  });

  test('the sheet moves across whole, its page with it', () => {
    // Half way: the sheet's mark at 150 is drawn at 50, and its trailing edge stands at 100.
    const at = draw(0.5, page(PAPER, [10, 10, 10], [150]), page([0, 0, 200]));
    expect(at(50, 60)).toEqual([10, 10, 10]);
    expect(at(90, 60)[0]).toBeGreaterThan(200);
    expect(at(110, 60)[2]).toBeGreaterThan(at(110, 60)[0]);
  });

  test('the page beneath lies set back, and dimmed, and draws level as the sheet goes', () => {
    const beneath = page(BLACK, WHITE, [150, 170]);
    // A tenth of the way: set back by the most it ever is, 0.093 of the width, and at its dimmest.
    const early = draw(0.1, page(BLACK), beneath);
    const shift = Math.round(W * 0.093);
    expect(early(170 + shift, 60)[0]).toBeGreaterThan(150);
    expect(early(170 + shift, 60)[0]).toBeLessThan(200);
    expect(early(170 + shift + 4, 60)[0]).toBe(0);
    // Three quarters: 0.146 of what the sheet still covers, and all but full strength.
    const late = draw(0.75, page(BLACK), beneath);
    const less = Math.round(W * 0.25 * 0.146);
    expect(late(150 + less, 60)[0]).toBeGreaterThan(240);
    expect(late(150, 60)[0]).toBeLessThan(40);
  });

  test('on black the sheet is lifted off the page, with a hairline of light inside its edge', () => {
    const at = draw(0.5, page(BLACK), page(BLACK));
    const ground = at(40, 60)[0];
    expect(ground).toBeGreaterThan(24);
    expect(ground).toBeLessThan(40);
    expect(at(99, 60)[0]).toBeGreaterThan(ground + 10);
    // Beside it, the page beneath: black.
    expect(at(104, 60)[0]).toBe(0);
    // And white type on the sheet stays white.
    expect(draw(0.5, page(BLACK, WHITE, [150]), page(BLACK))(50, 60)).toEqual(WHITE);
  });

  test('on light paper the sheet is the paper as it is, and casts a soft shadow', () => {
    const at = draw(0.5, page(PAPER), page(PAPER));
    expect(at(40, 60)).toEqual(PAPER);
    const near = at(103, 60)[0];
    const far = at(140, 60)[0];
    expect(near).toBeLessThan(far);
    expect(far).toBeGreaterThan(220);
  });

  test("the trailing corners are round: the page beneath shows in them", () => {
    const at = draw(0.5, page(PAPER), page([0, 0, 200]), { corners: [0, 30, 30, 0] });
    expect(at(98, 2)[2]).toBeGreaterThan(at(98, 2)[0]);
    expect(at(98, 117)[2]).toBeGreaterThan(at(98, 117)[0]);
    expect(at(80, 60)[0]).toBeGreaterThan(200);
    // Square, they are the sheet to the corner.
    expect(draw(0.5, page(PAPER), page([0, 0, 200]))(98, 2)[0]).toBeGreaterThan(200);
  });

  test('a turn the other way is the same slide mirrored', () => {
    const sheet = page(PAPER);
    const beneath = page([0, 0, 200]);
    const ltr = draw(0.4, sheet, beneath);
    const rtl = draw(0.4, sheet, beneath, { mirrored: true });
    // The sheet leaves to the right: its trailing edge on the left, at 0.4 of the way across.
    expect(rtl(60, 60)[2]).toBeGreaterThan(rtl(60, 60)[0]);
    expect(rtl(100, 60)[0]).toBeGreaterThan(200);
    expect(ltr(140, 60)[2]).toBeGreaterThan(ltr(140, 60)[0]);
    // Point for point: what one draws at x, the other draws across from it.
    for (const x of [10, 70, 118, 150, 190]) expect(rtl(W - 1 - x, 60)).toEqual(ltr(x, 60));
    // The sheet's own page is not flipped: it is carried the way the sheet goes, a mark at 50 to 130.
    expect(draw(0.4, page(PAPER, [10, 10, 10], [50]), beneath, { mirrored: true })(130, 60)).toEqual([10, 10, 10]);
  });
});
