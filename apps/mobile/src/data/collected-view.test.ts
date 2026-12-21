import { describe, expect, mock, test } from 'bun:test';

mock.module('@/lib/observable', () => ({ persisted$: () => ({ peek: () => ({}), set: () => {} }) }));
mock.module('@/hooks/use-library-sort', () => ({ dealShuffle: () => {} }));

const { collectedListing, collectedOrder } = await import('./collected-view');

const items = Array.from({ length: 40 }, (_, i) => ({ id: `page-${i}` }));

describe('collectedOrder', () => {
  test('keeps the listing order for a server sort', () => {
    expect(collectedOrder(items, 'series', 7)).toBe(items);
  });

  test('shuffles under Random, the same way for the same seed', () => {
    const once = collectedOrder(items, 'random', 7);
    expect(once.map((i) => i.id)).not.toEqual(items.map((i) => i.id));
    expect(collectedOrder(items, 'random', 7)).toEqual(once);
    expect(collectedOrder(items, 'random', 8)).not.toEqual(once);
    expect([...once].sort((a, b) => a.id.localeCompare(b.id))).toEqual([...items].sort((a, b) => a.id.localeCompare(b.id)));
  });

  test('an item leaving does not reorder the rest', () => {
    const full = collectedOrder(items, 'random', 3).map((i) => i.id);
    const less = collectedOrder(items.slice(1), 'random', 3).map((i) => i.id);
    expect(less).toEqual(full.filter((id) => id !== 'page-0'));
  });
});

describe('collectedListing', () => {
  test('fetches Random as the newest-first listing, whatever direction is stored', () => {
    expect(collectedListing('c1', 'page', { sort: 'random', dir: 'asc' }, '')).toEqual({
      type: 'page',
      collection: 'c1',
      sort: 'added',
      dir: 'desc',
    });
  });

  test('passes a server sort through', () => {
    expect(collectedListing(null, 'chapter', { sort: 'chapter', dir: 'asc' }, 'x')).toEqual({
      type: 'chapter',
      sort: 'chapter',
      dir: 'asc',
      q: 'x',
    });
  });
});
