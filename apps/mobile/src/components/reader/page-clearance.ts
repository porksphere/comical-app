/** A rectangle of the page, in its points. */
export type PageRegion = { x: number; y: number; width: number; height: number };

/** The bands the folios are set in: how far over the rows the head starts and how far under them
 *  the foot does, and the height of each. The document draws them by the same numbers. */
export const FOLIO = { above: 21, below: 18, height: 18 } as const;

type Margins = { marginX: number; marginTop: number; marginBottom: number };

/**
 * A page's margins, let out by just what keeps its type from under the parts of the screen the
 * device covers (`regions`, as the system gives them: each already holds the room kept around the
 * hardware). What has to clear one is the type, not the box its lines are set in: the first and
 * last line's leading is empty, so half of it may lie under. Of the ways to clear a region (down
 * from the top, up from the bottom, in from the sides) the least is taken, so a camera in a corner
 * moves one edge by a little and not the other by a lot.
 *
 * The folios stay where they were set, by the margins as they came (`headLift` and `footDrop` are
 * how far the rows moved from them): a head or a foot is short and centred, and gives up
 * `headInset` or `footInset` at each side where a region lies in its band.
 */
export function clearOf(
  page: { width: number; height: number } & Margins,
  regions: readonly PageRegion[],
  type: { vertical: boolean; fontSize: number; lineHeight: number },
): Margins & { headLift: number; footDrop: number; headInset: number; footInset: number } {
  const lead = Math.max(0, (type.lineHeight - type.fontSize) / 2);
  const across = type.vertical ? lead : 0;
  const along = type.vertical ? 0 : lead;
  let { marginX, marginTop, marginBottom } = page;
  for (const r of regions) {
    const left = marginX + across;
    const right = page.width - marginX - across;
    const top = marginTop + along;
    const bottom = page.height - marginBottom - along;
    if (r.x >= right || r.x + r.width <= left || r.y >= bottom || r.y + r.height <= top) continue;
    const down = r.y + r.height - top;
    const up = bottom - r.y;
    const inward = Math.min(r.x + r.width - left, right - r.x);
    if (down <= up && down <= inward) marginTop += Math.ceil(down);
    else if (up <= inward) marginBottom += Math.ceil(up);
    else marginX += Math.ceil(inward);
  }
  const inset = (bandTop: number) => {
    let most = 0;
    for (const r of regions) {
      if (r.y >= bandTop + FOLIO.height || r.y + r.height <= bandTop) continue;
      most = Math.max(most, Math.min(r.x + r.width - marginX, page.width - marginX - r.x));
    }
    return Math.ceil(most);
  };
  return {
    marginX,
    marginTop,
    marginBottom,
    headLift: marginTop - page.marginTop,
    footDrop: marginBottom - page.marginBottom,
    headInset: inset(page.marginTop - FOLIO.above),
    footInset: inset(page.height - page.marginBottom + FOLIO.below),
  };
}
