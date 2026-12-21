/**
 * Comical Home's poster: which series it holds and in what order, how tall it stands, where a book
 * of its row sits for a place along it, and where a drag comes to rest. Pure — no react-native
 * imports — so the rules can be tested; `components/home-hero` draws them.
 *
 * Lengths are points. A place along a hero is counted in series: 0 is the first, and a place
 * between two whole numbers is part way from one to the next.
 */

/** The feed width from which a hero lays its words beside its picture instead of under it. */
export const HERO_WIDE_FROM = 700;

export const heroIsWide = (width: number): boolean => width >= HERO_WIDE_FROM;

/**
 * How a hero is laid out. A `phone`'s book stands in the middle with its words under it. A wide
 * feed's is `beside`, its words beside the book and the row running on from it, wherever the
 * window is a device's: a phone on its side or an open Duo, wide and short, the nav an icon column.
 * Beside the labelled sidebar the window is a desktop's, with the height for the phone's own
 * arrangement at a desktop's size: `centred`, the row running both ways from the middle.
 */
export type HeroLayout = 'phone' | 'beside' | 'centred';

export const heroLayout = (width: number, labelledSidebar: boolean): HeroLayout =>
  !heroIsWide(width) ? 'phone' : labelledSidebar ? 'centred' : 'beside';

/** A volume's cover, width over height: what a hero is sized for before any picture has loaded. */
export const HERO_COVER_ASPECT = 2 / 3;

const clamp = (v: number, lo: number, hi: number) => {
  'worklet';
  return Math.min(hi, Math.max(lo, v));
};

/** A wide hero's height: about half the window, within what its book and its words both need. */
export function wideHeroHeight(windowHeight: number): number {
  return clamp(Math.round(windowHeight * 0.52), 340, 480);
}

/** Room over and under a wide hero's book. */
export const WIDE_BOOK_MARGIN = 40;

/** The box a poster's cover is fitted in: on a phone a little over half the stage, in a wide hero
 *  what its height leaves. */
export function posterBookBox(width: number, wideHeight?: number): { width: number; height: number } {
  if (wideHeight !== undefined) {
    const height = wideHeight - 2 * WIDE_BOOK_MARGIN;
    return { width: Math.round(height * HERO_COVER_ASPECT), height };
  }
  const bookWidth = clamp(Math.round(width * 0.55), 150, 240);
  return { width: bookWidth, height: Math.round(bookWidth / HERO_COVER_ASPECT) };
}

/** The box a centred hero's cover is fitted in: about a third of the window's height, so the words
 *  under it and the first rail's heading are on screen with it. */
export function centredBookBox(windowHeight: number): { width: number; height: number } {
  const height = clamp(Math.round(windowHeight * 0.34), 240, 380);
  return { width: Math.round(height * HERO_COVER_ASPECT), height };
}

/** A cover of this shape as large as fits in `box`. */
export function fitCover(aspect: number, box: { width: number; height: number }): { width: number; height: number } {
  const width = Math.min(box.width, box.height * aspect);
  return { width: Math.round(width), height: Math.round(width / aspect) };
}

/** `y` for `x` along a line through the points (`xs[i]`, `ys[i]`), held at its ends. */
function along(x: number, xs: readonly number[], ys: readonly number[]): number {
  'worklet';
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
  }
  return ys[ys.length - 1];
}

/** How small a book of the poster's row is drawn when it is not the one in front. */
export const POSTER_SIDE_SCALE = 0.8;

/** The clear space between the front book and the one beside it, in points. A share of the book's
 *  width was less than nothing on a phone: the side books stood a little way in behind the front
 *  one, and on a narrow screen the row read as covers lying over each other. */
const POSTER_GAP = 15;

/**
 * How far the book beside the front one stands from it, middle to middle, in book widths: half the
 * front book, half a side one, and the gap between them. It is also a finger's travel for one book.
 */
export function posterStep(bookWidth: number): number {
  return (1 + POSTER_SIDE_SCALE) / 2 + POSTER_GAP / bookWidth;
}

/**
 * Where a book of the poster's row sits, `away` places from the one in front (negative before
 * it): `x` in book widths from the front book's place, its scale and its opacity. `step` is
 * `posterStep`, which the first book either side stands at; those past it are between two small
 * books and stand closer, a third of the gap apart. On a phone and in a centred hero the row runs
 * both ways from the middle of the stage, further in the centred one, which has the width. Beside
 * its words the front book has the row run on to the right of it only, and a book that has been
 * passed is gone by the time it would reach them.
 */
export function posterPlace(away: number, layout: HeroLayout, step: number): { x: number; scale: number; opacity: number } {
  'worklet';
  const far = Math.abs(away);
  const scale = 1 - (1 - POSTER_SIDE_SCALE) * Math.min(1, far);
  const gap = step - (1 + POSTER_SIDE_SCALE) / 2;
  const x = far <= 1 ? away * step : Math.sign(away) * (step + (far - 1) * (POSTER_SIDE_SCALE + gap / 3));
  const opacity =
    layout === 'beside'
      ? along(away, [-1, 0, 1, 2, 3, 4], [0, 1, 0.62, 0.36, 0.18, 0])
      : layout === 'centred'
        ? along(far, [0, 1, 2, 3, 4], [1, 0.6, 0.34, 0.16, 0])
        : along(far, [0, 1, 2, 3], [1, 0.55, 0.28, 0]);
  return { x, scale, opacity };
}

/** How many books either side of the front one the poster draws: those `posterPlace` shows. */
export const posterReach = (layout: HeroLayout) => (layout === 'phone' ? 3 : 4);

/**
 * How opaque the out-of-focus cover behind series `index` is at `position`. The covers lie one over
 * the next in order and each fades in over the one before it, so two part way through a swipe never
 * show the page between them, as two fading against each other would.
 */
export function layerOpacity(index: number, position: number): number {
  'worklet';
  return clamp(position - (index - 1), 0, 1);
}

/** How much of a pull past either end of the row the finger gets. */
const PAST_END = 0.3;

/** Where a drag has the row, for where the finger has it: as asked between the ends, and held back
 *  past them. */
export function draggedPosition(asked: number, count: number): number {
  'worklet';
  const last = Math.max(0, count - 1);
  if (asked < 0) return asked * PAST_END;
  if (asked > last) return last + (asked - last) * PAST_END;
  return asked;
}

/** How long a release's speed is carried for, in seconds. */
const CARRY = 0.18;

/**
 * The series a released drag comes to rest on: the nearest to where its speed would carry it, no
 * more than `reach` series from where the drag began. `velocity` is in series a second.
 */
export function restingPosition({ from, position, velocity, count, reach }: { from: number; position: number; velocity: number; count: number; reach: number }): number {
  'worklet';
  const carried = Math.round(position + velocity * CARRY);
  return clamp(clamp(carried, from - reach, from + reach), 0, Math.max(0, count - 1));
}

/**
 * Which series is in front once the hero's series change. One the reader brought forward is kept by
 * what it is, wherever it now stands; until they have moved the hero, or once that series has gone,
 * a new set opens where it opens (`opens`).
 */
export function keptFront(was: { keys: readonly string[]; index: number; moved: boolean }, keys: readonly string[], opens: number): { index: number; moved: boolean } {
  const kept = was.moved ? keys.indexOf(was.keys[was.index] ?? '') : -1;
  return kept >= 0 ? { index: kept, moved: true } : { index: Math.min(opens, Math.max(0, keys.length - 1)), moved: false };
}

/**
 * Which series the poster holds, and in what order. `read` is what was read, most recent first,
 * and `news` what has chapters waiting, as the Activity tab orders it: half from each, and where
 * one has too few the other makes up the number. A series in both is one book, counted with the
 * news. The answer is in order of how much each matters: the one read most recently, whichever
 * half it came from, then the two halves alternating, news first. `arrangeHeroSeries` stands them.
 */
export function pickHeroSeries(read: readonly string[], news: readonly string[], count: number): string[] {
  const take = (newsCount: number) => {
    const fromNews = news.slice(0, newsCount);
    const taken = new Set(fromNews);
    return { fromNews, fromRead: read.filter((key) => !taken.has(key)).slice(0, count - fromNews.length) };
  };
  let picked = take(Math.min(news.length, Math.floor(count / 2)));
  const short = count - picked.fromNews.length - picked.fromRead.length;
  if (short > 0) picked = take(Math.min(news.length, picked.fromNews.length + short));
  const { fromNews, fromRead } = picked;
  const order: string[] = [];
  for (let i = 0; i < Math.max(fromNews.length, fromRead.length); i++) {
    if (i < fromNews.length) order.push(fromNews[i]);
    if (i < fromRead.length) order.push(fromRead[i]);
  }
  const chosen = new Set(order);
  const last = read.find((key) => chosen.has(key));
  return last === undefined ? order : [last, ...order.filter((key) => key !== last)];
}

/**
 * Series in order of how much they matter, stood along the row: the first in the middle and the
 * rest to either side of it by turns, so what matters least is furthest out whichever way the
 * reader goes. `heroMiddle` is where the first one stands, which is where the poster opens.
 */
export function arrangeHeroSeries<T>(ranked: readonly T[]): T[] {
  const stood: T[] = [];
  ranked.forEach((series, i) => {
    if (i % 2) stood.push(series);
    else stood.unshift(series);
  });
  return stood;
}

export const heroMiddle = (count: number) => Math.max(0, (count - 1) >> 1);
