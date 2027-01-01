import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type RefObject } from 'react';

import { bookCounts, bookPlace, nextToCount } from '@/components/reader/book-pages';
import type { TextBook } from '@/components/reader/text-chapter-html';
import type { TextPagerHandle } from '@/components/reader/text-pager';
import { chapterTextQuery } from '@/data/queries';
import { useDataSource, useMockActive } from '@/data/source';

/** Between one chapter counted and the next asked for: the page being read is turned in the gaps. */
const COUNT_GAP_MS = 40;

/** The chapters of one book published whole, in reading order, and a name for the book that no
 *  other book of the series shares. */
export type BookChapters = { key: string; chapters: readonly string[] };

/**
 * Where the chapter being read lies among the pages of the book it is of, for its pages to be
 * numbered as the book's. A book's pages are only known by setting every chapter of it on this
 * screen at this size, so the pager is handed the others' text one at a time, nearest first, and
 * until the last is counted there is no answer and the chapter's pages carry their own numbers.
 * A count is kept for as long as the app runs (`bookCounts`): the next chapter of the book opens
 * numbered.
 *
 * `own` is this chapter's count and `stamp` the layout it was made on; a count from before a
 * change of layout is of another book of pages, and is not used.
 */
export function useBookPlace({
  book,
  bridgeId,
  seriesId,
  chapterId,
  stamp,
  own,
  pager,
}: {
  book?: BookChapters | null;
  bridgeId?: string;
  seriesId?: string;
  chapterId: string;
  stamp: string;
  own: { columns: number; stamp: string } | null;
  pager: RefObject<TextPagerHandle | null>;
}): TextBook | null {
  const ds = useDataSource();
  const mock = useMockActive();
  const client = useQueryClient();
  const columns = own && own.stamp === stamp ? own.columns : null;
  const scope = book && bridgeId && seriesId ? `${bridgeId}\n${seriesId}\n${book.key}` : null;
  const asked = scope ? `${scope}\n${stamp}\n${chapterId}\n${columns}` : null;
  const [found, setFound] = useState<{ asked: string; place: TextBook } | null>(null);
  // A book counted before this chapter was opened: its pages are numbered as the chapter opens,
  // not a moment after, which would be its own count showing first.
  const [opened] = useState(() => (scope && book ? { stamp, place: bookPlace(book.chapters, chapterId, bookCounts(scope, stamp)) } : null));

  useEffect(() => {
    if (!scope || !asked || !book || !bridgeId || !seriesId || columns === null) return;
    const counts = bookCounts(scope, stamp);
    counts.set(chapterId, columns);
    let live = true;
    void (async () => {
      for (;;) {
        const place = bookPlace(book.chapters, chapterId, counts);
        if (place) return setFound({ asked, place });
        const next = nextToCount(book.chapters, chapterId, counts);
        if (!next) return;
        const text = await client.fetchQuery({ ...chapterTextQuery(ds, mock, bridgeId, seriesId, next), staleTime: Infinity }).catch(() => null);
        if (!live || !text) return;
        const counted = (await pager.current?.count(text.blocks)) ?? null;
        if (!live || counted === null) return;
        counts.set(next, counted);
        await new Promise((done) => setTimeout(done, COUNT_GAP_MS));
        if (!live) return;
      }
    })();
    return () => {
      live = false;
    };
  }, [scope, asked, book, bridgeId, seriesId, chapterId, stamp, columns, client, ds, mock, pager]);

  if (found && found.asked === asked) return found.place;
  return opened && opened.stamp === stamp ? opened.place : null;
}
