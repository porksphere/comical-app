import { use$ } from '@legendapp/state/react';

import type { CollectedItemsQuery } from '@/data/api';
import type { SavedKind } from '@/data/selected-collection';
import { dealShuffle } from '@/hooks/use-library-sort';
import { persisted$ } from '@/lib/observable';
import { shuffleBy } from '@/lib/shuffle';

/** Server-side ordering for a collected listing — maps 1:1 to `/library/collected?sort=`. */
export type CollectedSort = 'added' | 'series' | 'chapter';
/** The view's sort choices: the server's orders plus `'random'`, which the app applies itself over
 *  the `added` listing, as the series views do (`shuffleBy`). */
export type CollectedViewSort = CollectedSort | 'random';
/** Direction, a SEPARATE param from `sort` (there is no "oldest" key). */
export type CollectedDir = 'asc' | 'desc';
/** Client-side sectioning applied over whatever order the server returned. */
export type CollectedGrouping = 'none' | 'series' | 'date';

export type CollectedViewPrefs = {
  sort: CollectedViewSort;
  dir: CollectedDir;
  grouping: CollectedGrouping;
};

/** Newest-first, ungrouped — the ordering people expect from a "things I saved" surface. */
const DEFAULTS: CollectedViewPrefs = { sort: 'added', dir: 'desc', grouping: 'none' };

/**
 * How a saved chapters/pages view is ordered and sectioned. Device-local UI preference, so Legend
 * State — it is not a copy of anything on the server, even though `sort`/`dir` are sent to it.
 *
 * Remembered per VIEW (the same treatment the library sort gets): a reading queue browses
 * oldest-first, a favorites album newest-first, and switching between them restores each one's
 * last-used axes rather than dragging one habit across all of them.
 */
const prefsByCollection$ = persisted$<Record<string, CollectedViewPrefs>>('comical:collectedViewByCollection', {});

// All's views keep the `@chapters` / `@pages` keys they had when they were views of their own.
const prefsKey = (collection: string | null, kind: SavedKind) => `${collection ?? ''}@${kind}s`;

export function useCollectedView(
  collection: string | null,
  kind: SavedKind,
): [CollectedViewPrefs, (patch: Partial<CollectedViewPrefs>) => void] {
  const map = use$(prefsByCollection$);
  const key = prefsKey(collection, kind);
  // Spread over the defaults so a stored value written before a field existed still reads complete.
  const value = { ...DEFAULTS, ...map[key] };
  // Writes REPLACE the whole record (new reference) so `use$` subscribers re-render — a nested
  // `store$[key].set()` can leave the root snapshot's identity unchanged.
  const set = (patch: Partial<CollectedViewPrefs>) => {
    if (patch.sort === 'random') dealShuffle();
    const current = prefsByCollection$.peek();
    prefsByCollection$.set({ ...current, [key]: { ...DEFAULTS, ...current[key], ...patch } });
  };
  return [value, set];
}

/**
 * THE listing behind a saved view. The grid and the reader's page sequence both build their query
 * here, so a page opened from the grid pages through exactly the grid's order — and hits the query
 * the grid already warmed.
 */
export function collectedListing(
  collection: string | null,
  kind: SavedKind,
  { sort, dir }: Pick<CollectedViewPrefs, 'sort' | 'dir'>,
  q: string,
): CollectedItemsQuery {
  // Random fetches one fixed order, so every shuffle shares a single cached query.
  const server = sort === 'random' ? { sort: 'added' as const, dir: 'desc' as const } : { sort, dir };
  return { type: kind, ...(collection ? { collection } : {}), ...server, ...(q ? { q } : {}) };
}

/** `items` as the view orders them: the listing's own order, or shuffled by `seed` under Random. */
export function collectedOrder<T extends { id: string }>(items: T[], sort: CollectedViewSort, seed: number): T[] {
  return sort === 'random' ? shuffleBy(items, seed, (i) => i.id) : items;
}

/** The direction a given sort defaults to, matching the runtime: newest-first for `added`,
 *  ascending for the positional ones. Used when switching sort so the result reads sensibly
 *  without the user also having to flip direction. */
export function defaultDirFor(sort: CollectedViewSort): CollectedDir {
  return sort === 'added' ? 'desc' : 'asc';
}
