import { describe, expect, test } from 'bun:test';

import { collectionItemId, passageRange } from '@comical/library';

import type { ApiCollectionPassageItem } from '@/data/api';

import { applyChange, inReadingOrder, marksOf, notesOf, passageId, rangeOf } from './text-marks';

const of = { bridgeId: 'b', seriesId: 's:1', chapterId: 'c/1', seriesTitle: 'A Novel', chapterName: 'One', now: 50 };

function passage(fromBlock: number, fromOffset: number, toBlock: number, toOffset: number, over: Partial<ApiCollectionPassageItem> = {}): ApiCollectionPassageItem {
  const from = { block: fromBlock, offset: fromOffset };
  const to = { block: toBlock, offset: toOffset };
  return {
    type: 'passage',
    id: passageId(of.bridgeId, of.seriesId, of.chapterId, rangeOf(from, to)),
    bridgeId: of.bridgeId,
    seriesId: of.seriesId,
    chapterId: of.chapterId,
    from,
    to,
    collectedAt: 1,
    collectionIds: [],
    seriesTitle: of.seriesTitle,
    text: 'words',
    ...over,
  };
}

describe('a passage as the library names it', () => {
  const from = { block: 3, offset: 12 };
  const to = { block: 4, offset: 7 };

  test('its range is the library\'s own token', () => {
    expect(rangeOf(from, to)).toBe(passageRange(from, to));
  });

  test('its id is the one the library derives', () => {
    expect(passageId('b', 's:1', 'c/1', rangeOf(from, to))).toBe(
      collectionItemId({ type: 'passage', bridgeId: 'b', seriesId: 's:1', chapterId: 'c/1', from, to }),
    );
  });
});

describe('what the page paints', () => {
  test('each passage by its range, with whether a note is kept', () => {
    expect(marksOf([passage(0, 1, 0, 5), passage(2, 0, 3, 4, { note: 'n' })])).toEqual([
      { key: '0.1-0.5', from: { block: 0, offset: 1 }, to: { block: 0, offset: 5 }, text: 'words', note: false },
      { key: '2.0-3.4', from: { block: 2, offset: 0 }, to: { block: 3, offset: 4 }, text: 'words', note: true },
    ]);
  });
});

describe('the notes a passage takes over', () => {
  test('are each one\'s, once, in order', () => {
    expect(notesOf([passage(0, 0, 0, 1, { note: ' first ' }), passage(1, 0, 1, 1), passage(2, 0, 2, 1, { note: 'second' }), passage(3, 0, 3, 1, { note: 'first' })])).toBe('first\n\nsecond');
  });

  test('are none where none was kept', () => {
    expect(notesOf([passage(0, 0, 0, 1), passage(1, 0, 1, 1, { note: '  ' })])).toBeUndefined();
  });
});

describe("a book's passages, listed", () => {
  test('by chapter as the chapters are listed, then by where each begins', () => {
    const at = (chapterId: string, block: number, offset: number) => ({ chapterId, from: { block, offset } });
    const listed = inReadingOrder(
      [at('c2', 0, 4), at('gone', 1, 0), at('c1', 3, 9), at('c1', 3, 2), at('c2', 0, 0), at('c1', 0, 50)],
      ['c1', 'c2'],
    );
    expect(listed).toEqual([at('c1', 0, 50), at('c1', 3, 2), at('c1', 3, 9), at('c2', 0, 0), at('c2', 0, 4), at('gone', 1, 0)]);
  });
});

describe('a change, shown before the library answers', () => {
  test('a new passage takes its place in reading order', () => {
    const next = applyChange([passage(0, 1, 0, 5), passage(4, 0, 4, 9)], { put: { from: { block: 2, offset: 3 }, to: { block: 2, offset: 8 }, text: 'fresh' }, remove: [] }, of);
    expect(next.map((p) => rangeOf(p.from, p.to))).toEqual(['0.1-0.5', '2.3-2.8', '4.0-4.9']);
    expect(next[1]).toMatchObject({ id: 'passage:b:s%3A1:c%2F1:2.3-2.8', text: 'fresh', collectedAt: 50, collectionIds: [], chapterName: 'One' });
    expect('note' in next[1]!).toBe(false);
  });

  test('a passage grown over others takes their place', () => {
    const next = applyChange(
      [passage(0, 1, 0, 5), passage(0, 9, 0, 14), passage(4, 0, 4, 9)],
      { put: { from: { block: 0, offset: 1 }, to: { block: 0, offset: 14 }, text: 'both', note: 'kept' }, remove: ['0.1-0.5', '0.9-0.14'] },
      of,
    );
    expect(next.map((p) => rangeOf(p.from, p.to))).toEqual(['0.1-0.14', '4.0-4.9']);
    expect(next[0]).toMatchObject({ text: 'both', note: 'kept' });
  });

  test('a note is kept when left out, replaced when given, and gone when given empty', () => {
    const marked = passage(1, 0, 1, 4, { note: 'old', collectionIds: ['shelf'], collectedAt: 7 });
    const put = { from: marked.from, to: marked.to, text: marked.text };
    expect(applyChange([marked], { put, remove: [] }, of)[0]).toMatchObject({ note: 'old', collectionIds: ['shelf'], collectedAt: 7 });
    expect(applyChange([marked], { put: { ...put, note: 'new' }, remove: [] }, of)[0]!.note).toBe('new');
    expect('note' in applyChange([marked], { put: { ...put, note: '' }, remove: [] }, of)[0]!).toBe(false);
  });

  test('unmarking takes a passage away and leaves the rest', () => {
    expect(applyChange([passage(0, 1, 0, 5), passage(4, 0, 4, 9)], { remove: ['0.1-0.5'] }, of).map((p) => rangeOf(p.from, p.to))).toEqual(['4.0-4.9']);
  });
});
