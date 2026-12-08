/**
 * The download action for a series' quick-actions menu (the long-press popover / web right-click menu),
 * shared by the native popup and the web `SeriesCardMenuRows`. The download-status query is gated on
 * `enabled` so it runs ONLY while a menu is actually open — never once per card in the grid (the whole
 * point of the lazy, open-only menu). Reports a label/active state for the row and an `onPress` that:
 *   - not downloaded, chaptered → opens the chapter-selection screen (`/download-select`, which
 *     fetches the chapter list itself),
 *   - not downloaded, direct → enqueues the series' single page set immediately,
 *   - already downloading / downloaded → opens the per-series chapter roster, or — for a direct
 *     (chapterless) series, which has no roster — the Downloads screen focused on its own row.
 * A series its source has removed can't download anything new, so with nothing tracked the row is
 * greyed; what is tracked stays reachable to manage.
 */
import { useQuery } from '@tanstack/react-query';

import { deriveSeriesState, wholeChapters } from '@/data/downloads/derive';
import { enqueueChapter } from '@/data/downloads/engine';
import { downloadsScreenRoute } from '@/data/downloads/nav';
import { dlGetSeries } from '@/data/api';
import { queryKeys } from '@/data/queries';
import { useRouter } from '@/lib/nav';

export interface SeriesDownloadAction {
  label: string;
  /** Downloaded or in-progress — tints the row like the other active actions. */
  active: boolean;
  /** Status still resolving. */
  loading: boolean;
  /** Removed from its source with nothing downloaded — nothing to start, nothing to manage. */
  disabled: boolean;
  onPress: () => void;
}

export function useSeriesDownloadAction(
  bridgeId: string | undefined,
  seriesId: string,
  direct: boolean,
  snapshot: { title: string; cover?: string },
  enabled: boolean,
  removed = false,
): SeriesDownloadAction {
  const router = useRouter();

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.seriesDownloads(bridgeId ?? '', seriesId),
    queryFn: () => dlGetSeries(bridgeId ?? '', seriesId).catch(() => null),
    enabled: enabled && !!bridgeId,
  });

  // Manifest-driven (the events pipe patches this query per page), so the row stays in sync.
  const chapters = wholeChapters(data?.chapters ?? []);
  const state = chapters.length > 0 ? deriveSeriesState(chapters) : undefined;
  const inProgress = state !== undefined && state !== 'complete';
  const label = inProgress ? 'Downloading' : state === 'complete' ? 'Downloaded' : 'Download';

  const disabled = removed && state === undefined;

  const onPress = () => {
    if (!bridgeId || disabled) return;
    // Already tracked → somewhere to watch/manage it: the Downloads screen's own row for a direct
    // (chapterless) series, the per-series chapter roster for a chaptered one.
    if (state !== undefined) {
      if (direct) {
        router.push(downloadsScreenRoute(bridgeId, seriesId));
        return;
      }
      router.push({
        pathname: '/series-downloads',
        params: {
          bridgeId,
          id: seriesId,
          title: snapshot.title,
          all: '1',
          ...(removed ? { removed: '1' } : {}),
          ...(snapshot.cover ? { cover: snapshot.cover } : {}),
        },
      });
      return;
    }
    if (direct) {
      void enqueueChapter({
        bridgeId,
        seriesId,
        chapterId: seriesId,
        direct: true,
        title: snapshot.title,
        ...(snapshot.cover ? { thumbnailUrl: snapshot.cover } : {}),
      });
      return;
    }
    // Chaptered → the per-series download screen in select mode (fetches the chapter list itself).
    router.push({
      pathname: '/series-downloads',
      params: {
        bridgeId,
        id: seriesId,
        title: snapshot.title,
        all: '1',
        select: '1',
        ...(snapshot.cover ? { cover: snapshot.cover } : {}),
      },
    });
  };

  return { label, active: state !== undefined, loading: isLoading && enabled, disabled, onPress };
}
