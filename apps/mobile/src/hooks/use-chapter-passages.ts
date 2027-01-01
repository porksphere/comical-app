import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { TextPicked } from '@/components/reader/text-pager';
import {
  applyChange,
  notesOf,
  PASSAGE_NOTE_MAX,
  PASSAGE_TEXT_MAX,
  rangeOf,
  type PassageChange,
} from '@/components/reader/text-marks';
import type { ApiCollectionPassageItem } from '@/data/api';
import { chapterPassagesQuery, queryKeys } from '@/data/queries';
import { useDataSource, useMockActive } from '@/data/source';
import { hapticSelection } from '@/lib/haptics';

const NONE: ApiCollectionPassageItem[] = [];

/**
 * The passages of one chapter's text the reader marked, and the three things done to them: marking
 * one, changing the note kept with one, and unmarking one. One query per chapter open; a change is
 * shown at once and the library told after, as a saved page is.
 */
export function useChapterPassages(of: {
  bridgeId?: string;
  seriesId?: string;
  chapterId: string;
  seriesTitle: string;
  chapterName?: string;
}) {
  const { bridgeId, seriesId, chapterId, seriesTitle, chapterName } = of;
  const ds = useDataSource();
  const mock = useMockActive();
  const queryClient = useQueryClient();
  const enabled = !!bridgeId && !!seriesId;
  const key = queryKeys.chapterPassages(mock, bridgeId ?? '', seriesId ?? '', chapterId);

  const { data } = useQuery({
    ...chapterPassagesQuery(ds, mock, bridgeId ?? '', seriesId ?? '', chapterId),
    enabled,
    // A server with no library has no passages: nothing marked, not a retry behind the page.
    retry: false,
  });

  const { mutate } = useMutation({
    mutationFn: async (change: PassageChange) => {
      const { put } = change;
      if (put) {
        await ds.collectPassage(bridgeId!, seriesId!, chapterId, rangeOf(put.from, put.to), {
          seriesTitle,
          ...(chapterName !== undefined && { chapterName }),
          text: put.text,
          ...(put.note !== undefined && { note: put.note }),
        });
      }
      for (const range of change.remove) await ds.uncollectPassage(bridgeId!, seriesId!, chapterId, range);
    },
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<ApiCollectionPassageItem[]>(key);
      queryClient.setQueryData(
        key,
        applyChange(prev ?? NONE, change, {
          bridgeId: bridgeId!,
          seriesId: seriesId!,
          chapterId,
          seriesTitle,
          ...(chapterName !== undefined && { chapterName }),
          now: Date.now(),
        }),
      );
      return { prev };
    },
    onError: (_e, _change, ctx) => {
      queryClient.setQueryData(key, ctx?.prev ?? NONE);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: queryKeys.collectionItemsAll(mock) });
    },
  });

  const passages = data ?? NONE;

  /** Mark what the menu over a selection was picked for. It takes the place, and the notes, of
   *  any marked passage it grew over. Returns the note it is kept with, or null where nothing can
   *  be kept. */
  const mark = useCallback(
    (pick: TextPicked): { note: string } | null => {
      if (!enabled) return null;
      const range = rangeOf(pick.from, pick.to);
      const absorbed = passages.filter((p) => pick.absorbed.includes(rangeOf(p.from, p.to)));
      const note = notesOf(absorbed);
      hapticSelection();
      mutate({
        put: { from: pick.from, to: pick.to, text: pick.text.slice(0, PASSAGE_TEXT_MAX), ...(note !== undefined && { note }) },
        remove: pick.absorbed.filter((r) => r !== range),
      });
      return { note: note ?? '' };
    },
    [enabled, passages, mutate],
  );

  /** Keep `note` with a passage; empty takes the note away and leaves the passage marked. */
  const setNote = useCallback(
    (passage: Pick<ApiCollectionPassageItem, 'from' | 'to' | 'text'>, note: string) => {
      if (!enabled) return;
      mutate({
        put: {
          from: passage.from,
          to: passage.to,
          text: passage.text.slice(0, PASSAGE_TEXT_MAX),
          note: note.trim().slice(0, PASSAGE_NOTE_MAX),
        },
        remove: [],
      });
    },
    [enabled, mutate],
  );

  const remove = useCallback(
    (range: string) => {
      if (enabled) mutate({ remove: [range] });
    },
    [enabled, mutate],
  );

  return { passages, mark, setNote, remove };
}
