import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { dlGetSeries } from '@/data/api';
import { keptChapterIds } from '@/data/downloads/derive';
import { queryKeys } from '@/data/queries';

const NONE: ReadonlySet<string> = new Set();

/**
 * The ids of a series' fully downloaded chapters, off the manifest query the series page's download
 * indicators already keep (same key, so one fetch). `loading` is true only while the first answer
 * is on its way.
 */
export function useKeptChapters(bridgeId: string | undefined, seriesId: string | undefined, enabled = true) {
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.seriesDownloads(bridgeId ?? '', seriesId ?? ''),
    queryFn: () => dlGetSeries(bridgeId ?? '', seriesId ?? '').catch(() => null),
    enabled: enabled && !!bridgeId && !!seriesId,
  });
  const kept = useMemo(() => (data ? keptChapterIds(data.chapters) : NONE), [data]);
  return { kept, loading: isLoading };
}
