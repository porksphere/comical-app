import type { ApiSavedItem } from '@/data/api';

/** What was saved of one series, as the series is read: by chapter in the chapters' order, a
 *  chapter saved whole before its pages, and its pages in theirs. What is saved of a chapter no
 *  longer listed comes last, oldest first. */
export function savedInReadingOrder<T extends ApiSavedItem>(items: readonly T[], chapterIds: readonly string[]): T[] {
  const at = new Map(chapterIds.map((id, i) => [id, i]));
  const page = (item: ApiSavedItem) => (item.type === 'page' ? item.pageIndex : -1);
  return [...items].sort(
    (a, b) =>
      (at.get(a.chapterId) ?? Infinity) - (at.get(b.chapterId) ?? Infinity) ||
      (a.chapterId === b.chapterId ? page(a) - page(b) : 0) ||
      a.collectedAt - b.collectedAt,
  );
}
