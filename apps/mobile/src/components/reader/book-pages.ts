import type { TextBook } from '@/components/reader/text-chapter-html';

/**
 * The pages each chapter of a book comes to, as one screen sets them at one size: counted by the
 * reader a chapter at a time (`TextPager.count`), and kept for as long as the app runs, so a book
 * counted once is counted, and a screen turned back to its first shape finds its count again.
 * Nothing is kept of a count that another screen or size would not share.
 */
const counted = new Map<string, Map<string, number>>();

/** The counts of one book as one layout sets it. */
export function bookCounts(book: string, layout: string): Map<string, number> {
  const key = `${book}\n${layout}`;
  let counts = counted.get(key);
  if (!counts) counted.set(key, (counts = new Map()));
  return counts;
}

/** Where `chapterId` lies among the book's pages, or null until every chapter of it is counted. */
export function bookPlace(chapters: readonly string[], chapterId: string, counts: ReadonlyMap<string, number>): TextBook | null {
  let start: number | null = null;
  let total = 0;
  for (const id of chapters) {
    const pages = counts.get(id);
    if (pages === undefined) return null;
    if (id === chapterId) start = total;
    total += pages;
  }
  return start === null ? null : { start, total };
}

/** The next chapter of the book to count: the nearest to the one being read, forward first. */
export function nextToCount(chapters: readonly string[], chapterId: string, counts: ReadonlyMap<string, number>): string | null {
  const at = chapters.indexOf(chapterId);
  if (at === -1) return null;
  for (let step = 1; step < chapters.length; step++) {
    for (const i of [at + step, at - step]) {
      const id = chapters[i];
      if (id !== undefined && !counts.has(id)) return id;
    }
  }
  return null;
}

/** For the tests: as the app starts. */
export function forgetBookCounts(): void {
  counted.clear();
}
