import type { LegendListRef } from '@legendapp/list/react-native';
import type { ReactElement, ReactNode, RefObject } from 'react';

import type { ZoomSourceKey } from '@/lib/series-zoom';

/** What a Recent view hands the tab's one list (`RecentFeed`): its rows, or what stands in for them. */
export type RecentContent<T> = {
  /** The view's zoom surface, which its rows are keyed to. */
  surface: ZoomSourceKey;
  rows: readonly T[];
  /** Loading, an error, nothing yet or no matches, under the switch; null while there are rows. */
  empty: ReactNode | null;
  // Methods, not arrow properties: a view's content then stands in for `RecentContent<unknown>`.
  keyOf(row: T): string;
  renderItem(row: T): ReactElement;
};

export type RecentContentArgs = {
  ready: boolean;
  /** What the tab's filter narrows the rows to. */
  query: string;
  listRef: RefObject<LegendListRef | null>;
  /** Whether the list is showing this view: only then are its rows the list's, for the zoom. */
  active: boolean;
};
