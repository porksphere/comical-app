import { describe, expect, test } from 'bun:test';

import { makeLeaf } from './page-curl-geometry';
import { slideDrag, slideProgress, slidePull, slideSettle } from './page-slide';

const viewport = { width: 400, height: 600 };
const leaf = makeLeaf({ x: 0, y: 0, ...viewport }, viewport, [0, 0, 0, 0], false, false);

describe('a slide', () => {
  test('carries the free edge across by the width of the sheet, level', () => {
    expect(slidePull(leaf, 300, 0)).toEqual({ x: 400, y: 300 });
    expect(slidePull(leaf, 300, 0.25)).toEqual({ x: 300, y: 300 });
    expect(slidePull(leaf, 300, 1)).toEqual({ x: 0, y: 300 });
  });

  test('is as far through as the edge has come, and no further than gone', () => {
    expect(slideProgress(leaf, 400)).toBe(0);
    expect(slideProgress(leaf, 100)).toBe(0.75);
    expect(slideProgress(leaf, -200)).toBe(1);
    expect(slideProgress(leaf, 500)).toBe(0);
    for (const t of [0, 0.3, 1]) expect(slideProgress(leaf, slidePull(leaf, 0, t).x)).toBeCloseTo(t);
  });

  test('follows the finger one for one, between lying over the page and gone', () => {
    expect(slideDrag(leaf, 300, 400, -120)).toEqual({ x: 280, y: 300 });
    expect(slideDrag(leaf, 300, 400, 50)).toEqual({ x: 400, y: 300 });
    expect(slideDrag(leaf, 300, 0, 90)).toEqual({ x: 90, y: 300 });
    expect(slideDrag(leaf, 300, 400, -900)).toEqual({ x: 0, y: 300 });
  });
});

describe('a slide coming to rest', () => {
  const samples = Array.from({ length: 101 }, (_, i) => i / 100);

  test('starts where it is and ends at its end', () => {
    for (const speed of [0, 2, 6.5, 40]) {
      const ease = slideSettle(speed);
      expect(ease(0)).toBe(0);
      expect(ease(1)).toBe(1);
    }
  });

  test('never passes its end or turns back, however fast it was let go', () => {
    for (const speed of [0, 1, 3, 6.5, 40, -5]) {
      const ease = slideSettle(speed);
      let last = 0;
      for (const t of samples) {
        const v = ease(t);
        expect(v).toBeGreaterThanOrEqual(last);
        expect(v).toBeLessThanOrEqual(1);
        last = v;
      }
    }
  });

  test('from a tap it gathers way; let go moving, it carries on at that pace', () => {
    const rest = slideSettle(0);
    const moving = slideSettle(3);
    expect(rest(0.01)).toBeLessThan(0.003);
    // Three whole distances over the time it takes: three hundredths in the first hundredth.
    expect(moving(0.01)).toBeCloseTo(0.03, 2);
  });

  test('closes on its end by about a tenth of a second at a time', () => {
    // What is left falls by e every 1/6.5 of 620 ms: 95 ms.
    const ease = slideSettle(6.5);
    const left = (t: number) => 1 - ease(t);
    expect(left(0.5) / left(0.5 - 1 / 6.5)).toBeCloseTo(Math.exp(-1), 1);
  });
});
