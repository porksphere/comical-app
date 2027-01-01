import { describe, expect, test } from 'bun:test';

import type { ApiSavedItem } from '@/data/api';

import { savedInReadingOrder } from './saved-order';

const base = { bridgeId: 'b', seriesId: 's', seriesTitle: 'S', collectionIds: [] };
const page = (chapterId: string, pageIndex: number, collectedAt = 0): ApiSavedItem => ({
  ...base,
  type: 'page',
  id: `${chapterId}:${pageIndex}`,
  chapterId,
  pageIndex,
  collectedAt,
});
const chapter = (chapterId: string, collectedAt = 0): ApiSavedItem => ({ ...base, type: 'chapter', id: chapterId, chapterId, collectedAt });

describe('savedInReadingOrder', () => {
  test('follows the chapters, and a chapter\'s pages follow each other', () => {
    const items = [page('c2', 4), page('c1', 9), page('c2', 1), page('c1', 0)];
    expect(savedInReadingOrder(items, ['c1', 'c2']).map((i) => i.id)).toEqual(['c1:0', 'c1:9', 'c2:1', 'c2:4']);
  });

  test('puts a chapter saved whole before its pages', () => {
    const items = [page('c1', 0), chapter('c1')];
    expect(savedInReadingOrder(items, ['c1']).map((i) => i.id)).toEqual(['c1', 'c1:0']);
  });

  test('leaves what is saved of an unlisted chapter for last, oldest first', () => {
    const items = [page('gone', 2, 20), page('lost', 0, 10), page('c1', 3, 30)];
    expect(savedInReadingOrder(items, ['c1']).map((i) => i.id)).toEqual(['c1:3', 'lost:0', 'gone:2']);
  });
});
