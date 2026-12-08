import { describe, expect, test } from 'bun:test';

import {
  HERO_WIDE_FROM,
  arrangeHeroSeries,
  centredBookBox,
  draggedPosition,
  fitCover,
  heroIsWide,
  heroLayout,
  heroMiddle,
  keptFront,
  layerOpacity,
  pickHeroSeries,
  posterBookBox,
  posterPlace,
  posterStep,
  posterReach,
  restingPosition,
  wideHeroHeight,
  type HeroLayout,
} from '@/lib/home-hero';

describe('wide heroes', () => {
  test('the wide layout starts at its width', () => {
    expect(heroIsWide(HERO_WIDE_FROM - 1)).toBe(false);
    expect(heroIsWide(HERO_WIDE_FROM)).toBe(true);
  });

  test('words beside the book on a device, the row centred beside the labelled sidebar', () => {
    expect(heroLayout(HERO_WIDE_FROM - 1, false)).toBe('phone');
    expect(heroLayout(HERO_WIDE_FROM - 1, true)).toBe('phone');
    expect(heroLayout(900, false)).toBe('beside');
    expect(heroLayout(900, true)).toBe('centred');
  });

  test('about half the window, within its bounds', () => {
    expect(wideHeroHeight(800)).toBe(416);
    expect(wideHeroHeight(400)).toBe(340);
    expect(wideHeroHeight(1600)).toBe(480);
  });
});

describe('posterBookBox', () => {
  test('a little over half a phone, at a volume’s shape', () => {
    expect(posterBookBox(390)).toEqual({ width: 215, height: 323 });
  });

  test('capped on a wide phone and floored on a narrow one', () => {
    expect(posterBookBox(680).width).toBe(240);
    expect(posterBookBox(200).width).toBe(150);
  });

  test('in a wide hero it is what the height leaves', () => {
    expect(posterBookBox(1025, 460)).toEqual({ width: 253, height: 380 });
  });
});

describe('fitCover', () => {
  const box = { width: 216, height: 324 };

  test('a taller cover takes the height', () => {
    expect(fitCover(0.6, box)).toEqual({ width: 194, height: 324 });
  });

  test('a wider cover takes the width', () => {
    expect(fitCover(1, box)).toEqual({ width: 216, height: 216 });
  });
});

describe('centredBookBox', () => {
  test('about a third of the window, a volume’s shape, within its bounds', () => {
    expect(centredBookBox(900)).toEqual({ width: 204, height: 306 });
    expect(centredBookBox(500).height).toBe(240);
    expect(centredBookBox(1600)).toEqual({ width: 253, height: 380 });
  });
});

describe('posterStep', () => {
  test('half the front book, half a side one, and the gap in points', () => {
    expect(posterStep(150)).toBeCloseTo(1);
    expect(posterStep(250)).toBeCloseTo(0.96);
  });

  test('the side book stands clear of the front one at every width', () => {
    for (const bookWidth of [150, 176, 215, 240, 253]) {
      const { x, scale } = posterPlace(1, 'phone', posterStep(bookWidth));
      // The side book's near edge, less the front book's far one, in points.
      expect((x - scale / 2 - 0.5) * bookWidth).toBeCloseTo(15);
    }
  });
});

describe('posterPlace', () => {
  const step = posterStep(250);
  const LAYOUTS: HeroLayout[] = ['phone', 'beside', 'centred'];

  test('the front book is whole and where it stands', () => {
    for (const layout of LAYOUTS) expect(posterPlace(0, layout, step)).toEqual({ x: 0, scale: 1, opacity: 1 });
  });

  test('on a phone the row is the same either way', () => {
    const before = posterPlace(-1, 'phone', step);
    const after = posterPlace(1, 'phone', step);
    expect(before.x).toBe(-after.x);
    expect(before.opacity).toBe(after.opacity);
    expect(after.x).toBeCloseTo(0.96);
    expect(after.scale).toBeCloseTo(0.8);
    expect(after.opacity).toBeCloseTo(0.55);
  });

  test('the books past the first stand closer, between two small ones', () => {
    expect(posterPlace(2, 'phone', step).x).toBeCloseTo(1.78);
    expect(posterPlace(-2, 'phone', step).x).toBeCloseTo(-1.78);
  });

  test('a centred hero’s row is the same either way, and runs a book further', () => {
    for (const away of [1, 2, 3]) {
      const before = posterPlace(-away, 'centred', step);
      const after = posterPlace(away, 'centred', step);
      expect(before.x).toBe(-after.x);
      expect(before.opacity).toBe(after.opacity);
    }
    expect(posterPlace(1, 'centred', step).opacity).toBeCloseTo(0.6);
    expect(posterPlace(3, 'centred', step).opacity).toBeCloseTo(0.16);
    expect(posterPlace(3, 'phone', step).opacity).toBe(0);
  });

  test('a wide hero’s row runs on to the right and a passed book is gone', () => {
    expect(posterPlace(-1, 'beside', step).opacity).toBe(0);
    expect(posterPlace(-0.5, 'beside', step).opacity).toBeCloseTo(0.5);
    expect(posterPlace(1, 'beside', step).x).toBeCloseTo(0.96);
    expect(posterPlace(2, 'beside', step).x).toBeCloseTo(1.78);
    expect(posterPlace(2, 'beside', step).opacity).toBeCloseTo(0.36);
  });

  test('nothing past its reach is drawn', () => {
    for (const layout of LAYOUTS) {
      expect(posterPlace(posterReach(layout), layout, step).opacity).toBe(0);
      expect(posterPlace(posterReach(layout) + 2, layout, step).opacity).toBe(0);
    }
  });
});

describe('layerOpacity', () => {
  test('the cover at the position and those under it are whole', () => {
    expect(layerOpacity(2, 2)).toBe(1);
    expect(layerOpacity(1, 2)).toBe(1);
  });

  test('the next one fades in over it as the position moves on', () => {
    expect(layerOpacity(3, 2)).toBe(0);
    expect(layerOpacity(3, 2.25)).toBeCloseTo(0.25);
    expect(layerOpacity(3, 3)).toBe(1);
  });
});

describe('draggedPosition', () => {
  test('as asked between the ends', () => {
    expect(draggedPosition(1.4, 5)).toBe(1.4);
  });

  test('held back past them', () => {
    expect(draggedPosition(-1, 5)).toBeCloseTo(-0.3);
    expect(draggedPosition(5, 5)).toBeCloseTo(4.3);
  });
});

describe('restingPosition', () => {
  const rest = (position: number, velocity: number, reach = 1) => restingPosition({ from: 2, position, velocity, count: 5, reach });

  test('a slow drag rests on the nearest series', () => {
    expect(rest(2.3, 0)).toBe(2);
    expect(rest(2.6, 0)).toBe(3);
  });

  test('a flick carries on to the next', () => {
    expect(rest(2.2, 3)).toBe(3);
    expect(rest(1.9, -3)).toBe(1);
  });

  test('no further than its reach from where it began', () => {
    expect(rest(2.4, 40)).toBe(3);
    expect(rest(2.4, 40, 3)).toBe(4);
  });

  test('never past an end', () => {
    expect(restingPosition({ from: 4, position: 4.2, velocity: 9, count: 5, reach: 1 })).toBe(4);
    expect(restingPosition({ from: 0, position: -0.2, velocity: -9, count: 5, reach: 1 })).toBe(0);
    expect(restingPosition({ from: 0, position: 0, velocity: 0, count: 0, reach: 1 })).toBe(0);
  });
});

describe('keptFront', () => {
  test('until the reader has moved it, a new set opens where it opens', () => {
    expect(keptFront({ keys: ['a', 'b', 'c'], index: 1, moved: false }, ['x', 'b', 'c'], 0)).toEqual({ index: 0, moved: false });
  });

  test('a series the reader brought forward is kept wherever it now stands', () => {
    expect(keptFront({ keys: ['a', 'b', 'c'], index: 1, moved: true }, ['c', 'x', 'b'], 0)).toEqual({ index: 2, moved: true });
  });

  test('one that has gone gives way to where the set opens', () => {
    expect(keptFront({ keys: ['a', 'b', 'c'], index: 1, moved: true }, ['a', 'c'], 0)).toEqual({ index: 0, moved: false });
  });

  test('where it opens is inside the set', () => {
    expect(keptFront({ keys: [], index: 0, moved: false }, ['a', 'b'], 7)).toEqual({ index: 1, moved: false });
    expect(keptFront({ keys: ['a'], index: 0, moved: false }, [], 3)).toEqual({ index: 0, moved: false });
  });
});

describe('pickHeroSeries', () => {
  const read = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8'];
  const news = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8'];

  test('half from each, alternating behind the series read last', () => {
    expect(pickHeroSeries(read, news, 6)).toEqual(['r1', 'n1', 'n2', 'r2', 'n3', 'r3']);
  });

  test('one that runs short is made up from the other', () => {
    expect(pickHeroSeries(read, ['n1'], 6)).toEqual(['r1', 'n1', 'r2', 'r3', 'r4', 'r5']);
    expect(pickHeroSeries(['r1'], news, 6)).toEqual(['r1', 'n1', 'n2', 'n3', 'n4', 'n5']);
    expect(pickHeroSeries([], news, 4)).toEqual(['n1', 'n2', 'n3', 'n4']);
    expect(pickHeroSeries(['r1', 'r2'], ['n1'], 6)).toEqual(['r1', 'n1', 'r2']);
  });

  test('a series in both is one, and still in front when it was read last', () => {
    const picked = pickHeroSeries(['x', 'r2', 'r3', 'r4'], ['n1', 'x', 'n3'], 6);
    expect(picked[0]).toBe('x');
    expect(picked.filter((key) => key === 'x')).toHaveLength(1);
    expect(picked).toHaveLength(6);
  });
});

test('what matters most stands in the middle, and less to either side by turns', () => {
  expect(arrangeHeroSeries(['a'])).toEqual(['a']);
  expect(arrangeHeroSeries(['a', 'b'])).toEqual(['a', 'b']);
  expect(arrangeHeroSeries(['a', 'b', 'c', 'd', 'e', 'f'])).toEqual(['e', 'c', 'a', 'b', 'd', 'f']);
  for (const count of [1, 2, 3, 6, 7, 30]) {
    const ranked = Array.from({ length: count }, (_, i) => i);
    expect(arrangeHeroSeries(ranked)[heroMiddle(count)]).toBe(0);
  }
  expect(heroMiddle(0)).toBe(0);
});
