import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { queryKeys } from '@/data/queries';
import { useDataSource, useMockActive } from '@/data/source';
import { DIRECT_CHAPTER_ID, type HistoryEntry } from '@/data/types';

/** Where a read stands in its chapter: the page, from 0, of how many. */
export type ReadSpot = { lastPage: number; pageCount: number };

/**
 * Writes where a reader stands: the chapter's progress, and outside the library the reading log's
 * row first (see the reader pane's note on what a read is). `spot` answers null while there is
 * nothing to record: no read yet, or a pane that never records.
 *
 * A page turn changes ONE history row, so the cached history list is patched in place rather than
 * refetched: on-device every library-store call waits in one queue, and a full history read is a
 * scan of every series plus a progress read per read series. Invalidating it (and the activity
 * feed) after every settle queued hundreds of reads per page turn, behind which the next progress
 * write sat for 10s+. The full refresh still happens where the shape of things changes — a chapter
 * finished (feed items leave it), a chapter left (`flush`) — and when the row isn't cached yet, so
 * the host decides whether this bridge's reads belong in history at all.
 */
export function useReadProgress({
  spot,
  bridgeId,
  seriesId,
  seriesTitle,
  seriesCover,
  seriesCoverForm,
  seriesReadingDirection,
  chapterId,
  chapterName,
  inLibrary,
}: {
  spot: () => ReadSpot | null;
  bridgeId?: string;
  seriesId?: string;
  seriesTitle: string;
  seriesCover?: string;
  seriesCoverForm?: HistoryEntry['coverForm'];
  seriesReadingDirection?: HistoryEntry['readingDirection'];
  chapterId?: string;
  chapterName?: string;
  inLibrary?: boolean;
}): {
  /** Write it. `flush`: the reader is leaving the chapter, so the lists that show it refresh. */
  record: (flush?: boolean) => void;
  /** Put it into the cached history now, ahead of any write. */
  showProgress: () => void;
} {
  const ds = useDataSource();
  const mock = useMockActive();
  const queryClient = useQueryClient();
  const progressEntry = useCallback(() => {
    const at = spot();
    if (!at || !bridgeId || !seriesId) return null;
    return {
      bridgeId,
      seriesId,
      title: seriesTitle,
      ...(seriesCover ? { thumbnailUrl: seriesCover } : {}),
      ...(seriesCoverForm ? { coverForm: seriesCoverForm } : {}),
      ...(seriesReadingDirection ? { readingDirection: seriesReadingDirection } : {}),
      chapterId: chapterId ?? DIRECT_CHAPTER_ID,
      ...(chapterName ? { chapterName } : {}),
      lastPage: at.lastPage,
      pageCount: at.pageCount,
    };
  }, [spot, bridgeId, seriesId, chapterId, chapterName, seriesTitle, seriesCover, seriesCoverForm, seriesReadingDirection]);
  // Patched ahead of the write as well as after it: the series page's strip reads this row, and on a
  // closing reader it has to move before the zoom lands, not once the queue gets round to the write.
  // The patch after the write stays, so a refetch that raced the write can't leave the row behind.
  const showRow = useCallback(
    (row: HistoryEntry) => {
      const key = queryKeys.history(mock);
      const same = (h: HistoryEntry) => h.bridgeId === row.bridgeId && h.seriesId === row.seriesId;
      const known = queryClient.getQueryData<HistoryEntry[]>(key)?.some(same) ?? false;
      if (known) queryClient.setQueryData<HistoryEntry[]>(key, (cur) => (cur ? [row, ...cur.filter((h) => !same(h))] : cur));
      return known;
    },
    [mock, queryClient],
  );
  const showProgress = useCallback(() => {
    const entry = progressEntry();
    if (entry) showRow({ ...entry, lastReadAt: Date.now() });
  }, [progressEntry, showRow]);
  const record = useCallback((flush = false) => {
    const entry = progressEntry();
    if (!entry) return;
    const { bridgeId, seriesId, lastPage, pageCount } = entry;
    const reachedEnd = lastPage >= pageCount - 1;
    const row: HistoryEntry = { ...entry, lastReadAt: Date.now() };
    showRow(row);
    const invalidateHistory = () => {
      const key = queryKeys.history(mock);
      const known = showRow(row);
      if (!known || flush || reachedEnd) {
        void queryClient.invalidateQueries({ queryKey: key });
        void queryClient.invalidateQueries({ queryKey: queryKeys.activity(mock) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.activityCount(mock) });
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.chapterProgress(mock, bridgeId, seriesId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.librarySeries(mock, bridgeId, seriesId) });
    };
    const recordChapter = (id: string) =>
      ds.recordChapterProgress(bridgeId, seriesId, id, {
        lastPage,
        pageCount,
        ...(chapterName ? { chapterName } : {}),
      });
    // A direct series' page goes through chapter progress too, under the sentinel: the log write is
    // ignored once the series is collected, and progress is the only thing that moves its resume point.
    const progressId = entry.chapterId;
    if (inLibrary) {
      void recordChapter(progressId).then(invalidateHistory).catch(() => {});
      return;
    }
    void ds
      .recordReadingHistory(entry)
      .catch(() => {})
      .then(() => recordChapter(progressId))
      .then(invalidateHistory)
      .catch(() => {});
  }, [progressEntry, showRow, inLibrary, chapterName, ds, mock, queryClient]);
  return { record, showProgress };
}
