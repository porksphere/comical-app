/**
 * Which copy of a chapter opens. The regression pinned here: a chapter's row says it is downloaded
 * when ANY scanlation group's copy is, so the copy that opens has to be that one. Opening the
 * preferred group's instead was a chapter marked as kept that asked the network for its pages, and
 * in airplane mode failed.
 */
import { describe, expect, test } from 'bun:test';

import type { Chapter } from '@/data/types';
import { chaptersAsRead, firstChapterInReadingOrder, getAdjacentChapter, groupChapters, keptCopy, pickVersion } from './chapter-order';

function chapter(id: string, number: number | undefined, group: string, date = 0): Chapter {
  return { id, name: `Chapter ${number ?? id}`, number, group, date, languageCode: 'en' } as Chapter;
}

// Chapter 1 and 2 each scanlated twice; `fresh` is newer, so it is each group's default copy.
const CHAPTERS = [
  chapter('1-fresh', 1, 'Fresh', 20),
  chapter('1-old', 1, 'Old', 10),
  chapter('2-fresh', 2, 'Fresh', 40),
  chapter('2-old', 2, 'Old', 30),
  chapter('3-fresh', 3, 'Fresh', 50),
];
const [one, two] = groupChapters(CHAPTERS);

describe('pickVersion', () => {
  test('with nothing downloaded: the preferred group, else the freshest copy', () => {
    expect(pickVersion(one!, 'Old').id).toBe('1-old');
    expect(pickVersion(one!, 'Nobody').id).toBe('1-fresh');
    expect(pickVersion(one!).id).toBe('1-fresh');
    expect(pickVersion(one!, 'Old', new Set()).id).toBe('1-old');
  });

  test('a downloaded copy goes before the preferred group and the freshest', () => {
    expect(pickVersion(one!, 'Fresh', new Set(['1-old'])).id).toBe('1-old');
    expect(pickVersion(one!, undefined, new Set(['1-old'])).id).toBe('1-old');
  });

  test('the preferred copy stays when it is downloaded too', () => {
    expect(pickVersion(one!, 'Old', new Set(['1-old', '1-fresh'])).id).toBe('1-old');
  });

  test("another chapter's download changes nothing", () => {
    expect(pickVersion(two!, 'Fresh', new Set(['1-old'])).id).toBe('2-fresh');
  });
});

describe('keptCopy', () => {
  test('the downloaded copy of the same chapter, when the one asked for is not', () => {
    expect(keptCopy(CHAPTERS, '1-fresh', new Set(['1-old']))?.id).toBe('1-old');
  });

  test('nothing when the chapter asked for is itself downloaded', () => {
    expect(keptCopy(CHAPTERS, '1-old', new Set(['1-old', '1-fresh']))).toBeNull();
  });

  test('nothing when no copy of that chapter is downloaded, or the chapter is unknown', () => {
    expect(keptCopy(CHAPTERS, '2-fresh', new Set(['1-old']))).toBeNull();
    expect(keptCopy(CHAPTERS, 'gone', new Set(['1-old']))).toBeNull();
    expect(keptCopy(CHAPTERS, '1-fresh', new Set())).toBeNull();
  });

  test('a numberless chapter never stands in for another', () => {
    const extras = [chapter('x', undefined, 'Fresh'), chapter('y', undefined, 'Old')];
    expect(keptCopy(extras, 'x', new Set(['y']))).toBeNull();
  });
});

describe('reading on through downloads', () => {
  const reading = CHAPTERS[0]!;

  test('the next chapter is its downloaded copy, though the reader is on another group', () => {
    expect(getAdjacentChapter(CHAPTERS, reading, 1, undefined, new Set(['2-old']))?.id).toBe('2-old');
  });

  test('without a downloaded copy the reader stays with its group', () => {
    expect(getAdjacentChapter(CHAPTERS, reading, 1)?.id).toBe('2-fresh');
    expect(getAdjacentChapter(CHAPTERS, reading, 1, undefined, new Set(['3-fresh']))?.id).toBe('2-fresh');
  });

  test('the first chapter to read is its downloaded copy', () => {
    expect(firstChapterInReadingOrder(CHAPTERS, 'Fresh', new Set(['1-old']))?.id).toBe('1-old');
    expect(firstChapterInReadingOrder(CHAPTERS, 'Fresh')?.id).toBe('1-fresh');
  });
});

describe('chaptersAsRead', () => {
  test('lists the chapters in the order they are read, whatever order they came in', () => {
    const list = chaptersAsRead([chapter('c', 3, 'one'), chapter('a', 1, 'one'), chapter('b', 2, 'one')], null);
    expect(list.map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });

  test('lists one copy of each chapter: the one being read, and its group\'s of the others', () => {
    const chapters = [chapter('a1', 1, 'one'), chapter('a2', 1, 'two'), chapter('b1', 2, 'one'), chapter('b2', 2, 'two')];
    expect(chaptersAsRead(chapters, chapters[1]!).map((c) => c.id)).toEqual(['a2', 'b2']);
  });

  test('walks the chapters getAdjacentChapter steps through', () => {
    const chapters = [chapter('a1', 1, 'one'), chapter('b1', 2, 'one'), chapter('b2', 2, 'two'), chapter('c2', 3, 'two')];
    const list = chaptersAsRead(chapters, chapters[0]!);
    expect(list[1]).toEqual(getAdjacentChapter(chapters, chapters[0]!, 1)!);
  });

  test('keeps to the language being read', () => {
    const en = { ...chapter('en1', 1, 'one'), languageCode: 'en' };
    const ja = [
      { ...chapter('ja1', 1, 'one'), languageCode: 'ja' },
      { ...chapter('ja2', 2, 'one'), languageCode: 'ja' },
    ];
    expect(chaptersAsRead([en, ...ja], ja[0]!).map((c) => c.id)).toEqual(['ja1', 'ja2']);
  });
});
