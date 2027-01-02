// The slide: the page leaves as a flat sheet and uncovers the next, in place of curling over. It
// shares the curl's turn — the leaf, the pull, the pictures, which page is moved under it and when
// (`use-text-curl`) — and differs in how far a pull is through a turn, and in how a turn let go of
// comes to rest. Its look is `page-slide-shader`.

import type { Leaf } from '@/components/reader/page-curl-geometry';

/** How long a slide takes to come to rest by itself, and how stiffly: `SETTLE_K` is the rate it
 *  closes on its end, over the whole of `SLIDE_MS`. Together a sheet let go of covers what is left
 *  of its way by a tenth of a second's worth each time, as the system's own book reader does. */
export const SLIDE_MS = 620;
const SETTLE_K = 6.5;

/** Where the sheet's free edge is, `t` of the way through a slide: across by its own width, level. */
export function slidePull(leaf: Leaf, grabY: number, t: number): { x: number; y: number } {
  'worklet';
  const { box } = leaf;
  return { x: box.x + box.width * (1 - Math.min(1, Math.max(0, t))), y: grabY };
}

/** How far through a slide a pull at `x` is: 0 with the sheet over the page, 1 with it gone. */
export function slideProgress(leaf: Leaf, x: number): number {
  'worklet';
  const { box } = leaf;
  return Math.min(1, Math.max(0, (box.x + box.width - x) / Math.max(1, box.width)));
}

/** Where a drag puts the sheet's edge: across with the finger's sideways travel `tx` from where the
 *  turn starts (`fromX`), held between lying over the page and gone. It neither lifts nor leans. */
export function slideDrag(leaf: Leaf, grabY: number, fromX: number, tx: number): { x: number; y: number } {
  'worklet';
  const { box } = leaf;
  return { x: Math.min(box.x + box.width, Math.max(box.x, fromX + tx)), y: grabY };
}

/**
 * The easing a slide comes to rest by: a spring with no bounce in it, which closes on its end at a
 * steady rate and never passes it. `speed` is how fast the sheet was already going toward that end,
 * in whole remaining distances per `SLIDE_MS`: let go mid-flick it carries on at the finger's pace
 * and slows from there; from a tap (0) it gathers way first.
 */
export function slideSettle(speed: number): (t: number) => number {
  'worklet';
  // No faster than the spring would pull by itself: past that it would overshoot and come back.
  const v = Math.min(SETTLE_K, Math.max(0, speed));
  const at = (t: number) => {
    'worklet';
    return 1 - (1 + (SETTLE_K - v) * t) * Math.exp(-SETTLE_K * t);
  };
  const whole = at(1);
  return (t: number) => {
    'worklet';
    return t >= 1 ? 1 : at(Math.max(0, t)) / whole;
  };
}
