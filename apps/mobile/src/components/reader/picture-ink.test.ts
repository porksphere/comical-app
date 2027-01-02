import { describe, expect, test } from 'bun:test';

import { BLANK_INK, inkShare } from '@/components/reader/picture-ink';

function picture(count: number, pixel: (i: number) => [number, number, number, number]): Uint8Array {
  const out = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) out.set(pixel(i), i * 4);
  return out;
}

describe('inkShare', () => {
  test('a white page and a clear one hold no ink', () => {
    expect(inkShare(picture(1000, () => [255, 255, 255, 255]))).toBe(0);
    expect(inkShare(picture(1000, () => [0, 0, 0, 0]))).toBe(0);
  });

  test('dark opaque pixels count, by their share', () => {
    expect(inkShare(picture(1000, (i) => (i < 100 ? [20, 20, 24, 255] : [255, 255, 255, 255])), 1)).toBeCloseTo(0.1);
  });

  test('a page of text clears the blank line and an empty picture does not', () => {
    const text = picture(7000, (i) => (i % 20 === 0 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
    expect(inkShare(text)).toBeGreaterThan(BLANK_INK);
    expect(inkShare(new Uint8Array(0))).toBe(0);
  });
});
