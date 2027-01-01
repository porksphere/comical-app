import { makeLeaf, type Leaf, type Radii } from '@/components/reader/page-curl-geometry';

/** A turn of a page of text, as the curl draws it: the leaf, and the pictures it runs between. */
export type TextTurn = {
  /** The page (or pair's first page index, as the document counts them) turned to. */
  target: number;
  step: 1 | -1;
  leaf: Leaf;
  mirrored: boolean;
  /** Where the turn starts and where finishing it ends, as turn progress. */
  startT: number;
  endT: number;
  /** The pictures: the leaf that turns, and what lies under it. */
  fromKey: string;
  toKey: string;
};

/**
 * The turn a `step` on from `page`, or null at either end of the chapter.
 *
 * One page to a screen: the page turns about its inner edge and leaves; turning back, the page
 * before comes back over this one from where it lay turned, the forward turn played in reverse.
 * Two to a screen: the page on the side the turn starts from is carried over the spine, printed on
 * both sides. `rtl`: the next page comes from the left, as columns of text read.
 */
export function planTextTurn(
  o: { width: number; height: number; double: boolean; rtl: boolean; corners: Radii },
  page: number,
  pages: number,
  step: 1 | -1,
  keyOf: (page: number) => string,
): TextTurn | null {
  const target = page + step;
  if (target < 0 || target >= pages || o.width <= 0 || o.height <= 0) return null;
  const viewport = { width: o.width, height: o.height };
  if (!o.double) {
    const back = step < 0;
    return {
      target,
      step,
      leaf: makeLeaf({ x: 0, y: 0, ...viewport }, viewport, o.corners, false, o.rtl),
      mirrored: o.rtl,
      startT: back ? 1 : 0,
      endT: back ? 0 : 1,
      fromKey: keyOf(back ? target : page),
      toKey: keyOf(back ? page : target),
    };
  }
  const movingLeft = step > 0 !== o.rtl;
  const half = { x: movingLeft ? o.width / 2 : 0, y: 0, width: o.width / 2, height: o.height };
  return {
    target,
    step,
    leaf: makeLeaf(half, viewport, o.corners, true, !movingLeft),
    mirrored: !movingLeft,
    startT: 0,
    endT: 1,
    fromKey: keyOf(page),
    toKey: keyOf(target),
  };
}

/** Which way across the screen a finger goes to take a `step`: to the left, or not. */
export function stepGoesLeft(step: 1 | -1, rtl: boolean): boolean {
  return step > 0 !== rtl;
}
