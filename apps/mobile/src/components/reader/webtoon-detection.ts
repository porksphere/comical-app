// Whether a series is a webtoon, told from nothing but the shapes of the pages it has shown.
//
// Sources rarely say (`series.type` is free text where it exists at all), and the reader has no
// pixels on native — but it does learn every page's real dimensions as it loads them, and a strip
// of panels is a shape no page has. A series is a webtoon when most of what was seen is taller
// than a page gets, so a chapter with one tall credits page stays a chapter.

import type { Size } from '@/components/reader/page-geometry';

/** Fewest page shapes a verdict needs — fewer, and a cover plus a strip could decide a series. */
export const DETECT_MIN_PAGES = 3;
/** Shapes seen without a webtoon verdict before a series is left as it is for the session. */
export const DETECT_MAX_PAGES = 6;

/** Height over width past which a picture is no page: print formats stop near 1.5, and a 16:9
 *  screen on its side is 1.78. Slices cut near a page's own shape (800x1280) are not told apart. */
const TALLEST_PAGE = 2;

/** True when most of these pages are strips rather than pages. Never true for fewer than
 *  `DETECT_MIN_PAGES`. */
export function looksLikeWebtoon(sizes: readonly Size[]): boolean {
  const pages = sizes.filter((s) => s.width > 0 && s.height > 0);
  if (pages.length < DETECT_MIN_PAGES) return false;
  const strips = pages.filter((s) => s.height > s.width * TALLEST_PAGE).length;
  return strips * 2 > pages.length;
}
