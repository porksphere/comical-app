/**
 * How much of a picture of a page is drawn on: the share of its pixels, sampled, that are neither
 * clear nor close to white. A picture of a text page that was taken but holds no page reads as
 * nothing here, where the picture itself is all there is to tell it by.
 *
 * `pixels` is RGBA, a row after a row, straight or premultiplied alike: what is counted is dark
 * and opaque either way.
 */
export function inkShare(pixels: Uint8Array, stride = 7): number {
  const count = Math.floor(pixels.length / 4);
  if (count === 0) return 0;
  let seen = 0;
  let ink = 0;
  for (let i = 0; i < count; i += stride) {
    const at = i * 4;
    seen++;
    const light = (pixels[at]! * 299 + pixels[at + 1]! * 587 + pixels[at + 2]! * 114) / 1000;
    if (pixels[at + 3]! > 127 && light < 160) ink++;
  }
  return ink / seen;
}

/** Under this a picture of a page of text has no text in it: a page of prose runs to several
 *  percent, and a blank one to none. */
export const BLANK_INK = 0.002;
