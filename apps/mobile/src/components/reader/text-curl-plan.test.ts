import { describe, expect, test } from 'bun:test';

import { SQUARE } from '@/components/reader/page-curl-geometry';
import { planTextTurn, stepGoesLeft } from '@/components/reader/text-curl-plan';

const keyOf = (page: number) => `p${page}`;
const one = { width: 400, height: 800, double: false, rtl: false, corners: SQUARE };

describe('planTextTurn', () => {
  test('there is no turn past either end of the chapter', () => {
    expect(planTextTurn(one, 0, 5, -1, keyOf)).toBeNull();
    expect(planTextTurn(one, 4, 5, 1, keyOf)).toBeNull();
  });

  test('forward, the page read turns away over the next', () => {
    const turn = planTextTurn(one, 2, 5, 1, keyOf)!;
    expect(turn).toMatchObject({ target: 3, fromKey: 'p2', toKey: 'p3', startT: 0, endT: 1, mirrored: false });
    expect(turn.leaf.box).toEqual({ x: 0, y: 0, width: 400, height: 800 });
    expect(turn.leaf.dual).toBe(false);
  });

  test('back, the page before comes back over the page read', () => {
    expect(planTextTurn(one, 2, 5, -1, keyOf)).toMatchObject({ target: 1, fromKey: 'p1', toKey: 'p2', startT: 1, endT: 0 });
  });

  test('columns of text turn the other way across the screen', () => {
    const columns = { ...one, rtl: true };
    expect(planTextTurn(columns, 2, 5, 1, keyOf)!.mirrored).toBe(true);
    expect(stepGoesLeft(1, true)).toBe(false);
    expect(stepGoesLeft(1, false)).toBe(true);
  });

  test('two to a screen, the half on the side the turn starts from is carried over the spine', () => {
    const two = { ...one, width: 1000, double: true };
    const on = planTextTurn(two, 1, 5, 1, keyOf)!;
    expect(on).toMatchObject({ fromKey: 'p1', toKey: 'p2', startT: 0, endT: 1, mirrored: false });
    expect(on.leaf).toMatchObject({ dual: true, spine: 500, box: { x: 500, y: 0, width: 500, height: 800 } });
    const back = planTextTurn(two, 1, 5, -1, keyOf)!;
    expect(back).toMatchObject({ fromKey: 'p1', toKey: 'p0', mirrored: true });
    // In turn space, mirrored: the left half of the screen is the leaf to the right of the spine.
    expect(back.leaf.box).toEqual({ x: 500, y: 0, width: 500, height: 800 });
  });
});
