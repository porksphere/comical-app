import { describe, expect, test } from 'bun:test';

import { readPicture } from '@/components/reader/text-curl-picture';

function picture(width: number, height: number, paint: (x: number, y: number) => number): Uint8Array {
  const bytes = new Uint8Array(12 + width * height * 4);
  const header = new DataView(bytes.buffer);
  header.setInt32(0, width, true);
  header.setInt32(4, height, true);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const grey = paint(x, y);
      bytes.set([grey, grey, grey, 255], 12 + (y * width + x) * 4);
    }
  return bytes;
}

describe('readPicture', () => {
  test('a page with type on it is read, at its size', () => {
    // Lines of type: a dark row every twenty, broken into words.
    const page = picture(300, 600, (x, y) => (y % 20 < 8 && x % 40 < 30 && x > 20 && x < 280 ? 30 : 255));
    expect(readPicture(page)).toMatchObject({ width: 300, height: 600 });
  });

  test('a sheet of one colour is no picture of a page', () => {
    expect(readPicture(picture(300, 600, () => 255))).toBeNull();
    expect(readPicture(picture(300, 600, () => 0))).toBeNull();
  });

  test('a single short line is still a page', () => {
    const page = picture(300, 600, (x, y) => (y >= 40 && y < 52 && x >= 30 && x < 120 && x % 9 < 6 ? 30 : 255));
    expect(readPicture(page)).not.toBeNull();
  });

  test('nothing, or less than it says it holds, is not read', () => {
    expect(readPicture(null)).toBeNull();
    expect(readPicture(new Uint8Array(12))).toBeNull();
    expect(readPicture(picture(300, 600, (x) => x).subarray(0, 5000))).toBeNull();
  });
});
