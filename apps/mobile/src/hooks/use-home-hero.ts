import { use$, useSelector } from '@legendapp/state/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { coalesceActivity, type SeriesActivity } from '@/data/activity/feed-rows';
import { activityQuery, historyQuery, libraryQuery, queryKeys } from '@/data/queries';
import { useDataSource, useMockActive } from '@/data/source';
import type { HistoryEntry, SeriesDetail } from '@/data/types';
import { useVisibleByBridge } from '@/hooks/use-visible-by-bridge';
import type { CoverForm, ReadingDirection } from '@/lib/book-cover';
import { arrangeHeroSeries, pickHeroSeries } from '@/lib/home-hero';
import { persisted$ } from '@/lib/observable';
import { PROFILING_ENABLED } from '@/lib/profiling';

/** Persisted as an OBJECT, not a bare boolean — see lib/dev-profiler-flag for why a bare `false`
 *  breaks Legend State's persistence. The key is the one the bookshelf kept these under, so a
 *  choice made then carries over. */
const homeHero$ = persisted$<{ on: boolean; seriesSticker?: boolean }>('comical:homeBookshelf', { on: true });

/** Whether Comical Home opens on the poster of what you are reading (Settings → General; on unless
 *  turned off). A `use`-prefixed wrapper, never a bare `use$` at a call site — see
 *  `sidebar-bridges.tsx`. */
export function useHomeHero(): boolean {
  return use$(homeHero$.on) ?? true;
}

export function setHomeHero(on: boolean): void {
  homeHero$.on.set(on);
}

/** A trial (Settings → Developer): the series page's Read as a sticker hung on the cover. Only in
 *  a build that has that screen: the choice is kept on the device, and a release installed over a
 *  PR build would show it with no switch to turn it off. */
export function useSeriesStickerRead(): boolean {
  return useSelector(() => PROFILING_ENABLED && (homeHero$.seriesSticker.get() ?? false));
}

export function setSeriesStickerRead(on: boolean): void {
  homeHero$.seriesSticker.set(on);
}

/** As many series as the poster holds; the tabs hold the rest. Only those near the front are
 *  drawn, so the number costs a cover's picture each and little else. */
const HERO_SERIES = 30;

export type HomeHeroEntry = {
  /** `bridgeId:seriesId`. */
  key: string;
  bridgeId: string;
  seriesId: string;
  title: string;
  thumbnailUrl?: string;
  /** Where the series was left: its History row, hidden or not. None for one never opened. */
  history?: HistoryEntry;
  /** Its Activity row, while it has chapters waiting. */
  news?: SeriesActivity;
  /** New chapters not yet read, as the Activity tab counts them. */
  unread: number;
  /** Chapters known, for a collected series. */
  chapters: number | undefined;
  /** What the series says it is as an object, and how it reads: its card's own hints. */
  coverForm?: CoverForm;
  readingDirection?: ReadingDirection;
};

/**
 * The poster's series: half what was read last (the History tab's rows) and half what has new
 * chapters waiting (the Activity tab's unread rows), each making up the number where the other runs
 * short (`pickHeroSeries`), stood with what matters most in the middle (`arrangeHeroSeries`). The
 * same queries those tabs read, so the poster cannot say something they don't.
 *
 * A History row says what its series is as an object (`coverForm`), written with the read that
 * made it. Without that a CG set from a bridge of doujinshi stood as a doujinshi: the details that
 * knew are not kept past the session. A row older than the hints, and an Activity row, are asked
 * of the library, then of the details where they have been read.
 */
export function useHomeHeroEntries(enabled: boolean): HomeHeroEntry[] {
  const ds = useDataSource();
  const mock = useMockActive();
  const { data: history } = useQuery({ ...historyQuery(ds, mock), enabled });
  const { data: activity } = useQuery({ ...activityQuery(ds, mock), enabled });
  const { data: collected } = useQuery({ ...libraryQuery(ds, mock, '', 'lastRead'), enabled });
  const read = useVisibleByBridge(history);
  const news = useVisibleByBridge(activity);
  const cache = useQueryClient();
  return useMemo(() => {
    const keyOf = (s: { bridgeId: string; seriesId: string }) => `${s.bridgeId}:${s.seriesId}`;
    const left = new Map<string, HistoryEntry>(read.map((h) => [keyOf(h), h]));
    const waiting = new Map<string, SeriesActivity>(
      coalesceActivity(news)
        .filter((g) => g.newCount > 0)
        .map((g) => [keyOf(g), g]),
    );
    const kept = new Map((collected ?? []).map((e) => [keyOf(e), e]));
    const shown = read.filter((h) => !h.hidden).map(keyOf);
    return arrangeHeroSeries(pickHeroSeries(shown, [...waiting.keys()], HERO_SERIES)).map((key) => {
      const h = left.get(key);
      const g = waiting.get(key);
      const { bridgeId, seriesId, title, thumbnailUrl } = (h ?? g)!;
      // Its history row says since rows kept it; a row older than that is asked of the library,
      // then of the details where they have been read this session.
      const says =
        (h?.coverForm !== undefined || h?.readingDirection !== undefined ? h : undefined) ??
        kept.get(key) ??
        [true, false].map((direct) => cache.getQueryData<SeriesDetail>(queryKeys.seriesDetail(mock, bridgeId, seriesId, direct))).find(Boolean);
      return {
        key,
        bridgeId,
        seriesId,
        title,
        thumbnailUrl,
        history: h,
        news: g,
        unread: g?.newCount ?? 0,
        chapters: kept.get(key)?.known || undefined,
        coverForm: says?.coverForm,
        readingDirection: says?.readingDirection,
      };
    });
  }, [read, news, collected, cache, mock]);
}
