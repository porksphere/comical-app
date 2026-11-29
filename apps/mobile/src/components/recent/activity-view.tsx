import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform, type ViewInstance } from 'react-native';

import type { MenuRowSpec } from '@/components/context-menu-material';
import { EmptyMessage } from '@/components/empty-message';
import { HistoryRow } from '@/components/history-row';
import { CheckIcon, TrashIcon } from '@/components/icons/ui-icons';
import type { RecentContent, RecentContentArgs } from '@/components/recent/recent-content';
import { RetryBlock } from '@/components/retry-block';
import { RowHairline } from '@/components/row-hairline';
import { SeriesCardMenu } from '@/components/series-card-menu';
import { SwipeableRow } from '@/components/settings/swipeable-row';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { useZoomId, withZoomSource } from '@/components/zoom-source';
import { activityLabel, coalesceActivity, type SeriesActivity } from '@/data/activity/feed-rows';
import { autoDownloadNewChapters } from '@/data/downloads/auto';
import { useWarmChapterPages, useWarmSeriesDetail } from '@/data/prefetch';
import { activityQuery, queryKeys } from '@/data/queries';
import { useDataSource, useMockActive } from '@/data/source';
import type { ActivityEntry } from '@/data/types';
import { useBridgeMap } from '@/hooks/use-bridges';
import { useIsDesktop } from '@/hooks/use-responsive';
import { useVisibleByBridge } from '@/hooks/use-visible-by-bridge';
import { useRouter } from '@/lib/nav';
import { relTime } from '@/lib/rel-time';
import { activityReadParams, seriesDetailParams } from '@/lib/series-links';
import { useIsZoomingSeries, useZoomOriginSource, useZoomSourceKey, useZoomSurfaceKey } from '@/lib/series-zoom';
import { useZoomSurfaceList } from '@/lib/zoom-surface-list';

/** Stable, so the zoom surface registers once rather than every render — see useZoomSurfaceList. */
const activitySeriesId = (item: SeriesActivity) => item.seriesId;

/** The Recent tab's New chapters: the unread chapters of what you follow, a row a series. */
export function useActivityContent({
  ready,
  query,
  listRef,
  active,
}: RecentContentArgs): RecentContent<SeriesActivity> & { refresh: () => Promise<void> } {
  const ds = useDataSource();
  const mock = useMockActive();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { nameOf, directOf } = useBridgeMap();

  // This list as a zoom surface — see AGENTS.md → Zoom transitions.
  const zoomSurface = useZoomSurfaceKey('activity');

  const { data: items = undefined, error, isLoading, refetch } = useQuery(activityQuery(ds, mock));

  const [focusedOnce, setFocusedOnce] = useState(false);
  useFocusEffect(
    useCallback(() => {
      // Refresh the feed on re-focus so read-state changes made elsewhere (the reader, another
      // device) show up. Deliberately does NOT touch the badge count — merely looking at the tab
      // clears nothing; only reading, the row's "Mark read" swipe, or clearing the row drains it.
      if (focusedOnce) void refetch();
      else setFocusedOnce(true);
    }, [focusedOnce, refetch]),
  );

  const invalidateFeed = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.activity(mock) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.activityCount(mock) });
  }, [queryClient, mock]);

  // Pull-to-refresh = a forced re-scan of the whole library, then a feed refresh (the list's pull,
  // in `RecentFeed`, while this view is shown).
  const refresh = useCallback(async () => {
    try {
      const res = await ds.checkForUpdates({ force: true });
      invalidateFeed();
      void autoDownloadNewChapters(mock);
      showToast(
        res.newChapters > 0
          ? `${res.newChapters} new chapter${res.newChapters === 1 ? '' : 's'} found`
          : "You're up to date",
      );
    } catch {
      showToast('Update check failed');
    }
  }, [ds, invalidateFeed, mock]);

  // Swipe-away clears a whole series' feed entries at once (they're coalesced into one row). Optimistic:
  // drop the row immediately, roll back on error, refresh the badge count when settled.
  const removeMutation = useMutation({
    mutationFn: (g: SeriesActivity) => ds.removeActivityEntry(g.bridgeId, g.seriesId),
    onMutate: async (g: SeriesActivity) => {
      const key = queryKeys.activity(mock);
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<ActivityEntry[]>(key);
      queryClient.setQueryData<ActivityEntry[]>(key, (cur) =>
        (cur ?? []).filter((x) => !(x.bridgeId === g.bridgeId && x.seriesId === g.seriesId)),
      );
      return { prev };
    },
    onError: (_e, _g, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKeys.activity(mock), ctx.prev);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: queryKeys.activityCount(mock) }),
  });

  // Swipe "Mark read" acknowledges a series' new chapters without opening them — with the badge no
  // longer clearing on tab focus, this (or actually reading) is how a row's count is dismissed.
  // Optimistic like the clear: flip the group's entries to read at once, roll back on error.
  const markReadMutation = useMutation({
    mutationFn: (g: SeriesActivity) => ds.markActivityRead(g.bridgeId, g.seriesId),
    onMutate: async (g: SeriesActivity) => {
      const key = queryKeys.activity(mock);
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<ActivityEntry[]>(key);
      queryClient.setQueryData<ActivityEntry[]>(key, (cur) =>
        (cur ?? []).map((x) => (x.bridgeId === g.bridgeId && x.seriesId === g.seriesId ? { ...x, read: true } : x)),
      );
      return { prev };
    },
    onError: (_e, _g, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKeys.activity(mock), ctx.prev);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: queryKeys.activityCount(mock) }),
  });

  // Memoized so the identity only changes when the ORDER can have: a fresh array every render
  // would tell every collapse in flight that the list moved (see the notice below).
  const safe = useVisibleByBridge(items);
  const visible = items ? safe : undefined;

  const rows = useMemo<SeriesActivity[]>(() => {
    if (!visible) return [];
    const out = coalesceActivity(visible);
    // A filter over rows already grouped, not a query: applied after coalescing so a match keeps the
    // whole series' row rather than splitting its entries.
    const q = query.trim().toLowerCase();
    return q ? out.filter((r) => r.title.toLowerCase().includes(q)) : out;
  }, [visible, query]);

  // Reading reorders this list, so a series opened from partway down can end up above the viewport
  // by the time the page closes — see useZoomSurfaceList.
  useZoomSurfaceList(zoomSurface, active ? rows : undefined, activitySeriesId, listRef);

  // See History's `openDetail` — the same control, opening the same series on its details page.
  const bridgeFacts = (bridgeId: string) => ({ name: nameOf(bridgeId), direct: directOf(bridgeId) });
  const openDetail = (g: SeriesActivity, zoomId: string | null) => {
    router.push({
      pathname: '/series',
      params: withZoomSource(seriesDetailParams(g, bridgeFacts(g.bridgeId)), zoomId),
    });
  };

  // See History's `resume` — same experiment, same reasoning.
  const read = (g: SeriesActivity, zoomId: string | null) => {
    if (g.chapterId === undefined) return openDetail(g, zoomId);
    router.push({
      pathname: '/series',
      params: withZoomSource(
        {
          ...activityReadParams(g, bridgeFacts(g.bridgeId)),
          ...(zoomId && g.thumbnailUrl ? { zoomFrom: 'cover' } : {}),
        },
        zoomId,
      ),
    });
  };

  const empty = (() => {
    if (error) return <RetryBlock message={(error as Error).message || 'Failed to load activity'} onRetry={refetch} />;
    if (!ready || isLoading || items === undefined) return <ThemedText themeColor="textSecondary">Loading…</ThemedText>;
    if (!visible || visible.length === 0) {
      return <EmptyMessage title="Nothing new yet" detail="New chapters in your library appear here automatically." />;
    }
    if (rows.length === 0) return <ThemedText themeColor="textSecondary">No matches</ThemedText>;
    return null;
  })();

  return {
    surface: zoomSurface,
    rows,
    empty,
    refresh,
    keyOf: (g) => `${g.bridgeId}:${g.seriesId}`,
    renderItem: (item) => (
      <ActivityItem
        item={item}
        onRead={(zoomId) => read(item, zoomId)}
        onOpenDetail={(zoomId) => openDetail(item, zoomId)}
        onMarkRead={() => markReadMutation.mutate(item)}
        onRemove={() => removeMutation.mutate(item)}
        bridge={nameOf(item.bridgeId)}
        direct={directOf(item.bridgeId)}
      />
    ),
  };
}

/**
 * One coalesced activity row. A component (not inline in `renderItem`) so it can own the thumbnail ref
 * the native long-press preview lifts FROM — the small portrait rect makes the flying cover match
 * Browse/Library/History rather than starting huge from the wide row. Tap reads; 3-dot opens the
 * series page; long-press (native) opens the shared quick-actions popup; swipe-left offers
 * "Mark read" (while the row has unread chapters) and "Clear" (removes the series from the feed).
 */
function ActivityItem({
  item,
  onRead,
  onOpenDetail,
  onMarkRead,
  onRemove,
  bridge,
  direct,
}: {
  item: SeriesActivity;
  /** With the thumbnail's zoom source id, on iOS. */
  onRead: (zoomId: string | null) => void;
  onOpenDetail: (zoomId: string | null) => void;
  onMarkRead: () => void;
  onRemove: () => void;
  bridge: string;
  direct: boolean;
}) {
  const thumbRef = useRef<ViewInstance>(null);
  // On desktop the time is the row's own column (`when`), so the secondary line drops it.
  const desktop = useIsDesktop();
  // The row's thumbnail is the zoom transition's source rect,
  // captured on press-IN because measuring answers asynchronously — measuring at press
  // would put a native round trip in front of the navigation. And while its copy is in the air the
  // original blanks, reusing `coverHidden` — the same slot, and the same reason, as the long-press
  // preview's lifted copy.
  // Keyed to this row's LIST, not to the series — see useZoomSourceKey (another copy of the same
  // series elsewhere on screen is not what the page collapses into, and must keep its thumbnail;
  // per list rather than per row because the list recycles row instances).
  const zoomSource = useZoomSourceKey();
  const zoomFlying = useIsZoomingSeries(item.seriesId, zoomSource);
  // Radius 6 — the row thumbnail's corner, not the grid card's 10.
  const captureZoomOrigin = useZoomOriginSource(item.seriesId, zoomSource, thumbRef, 6);
  // iOS has the system's zoom instead, out of the thumbnail's source.
  const [thumbZoomId, onThumbZoomId] = useZoomId();
  // See History's copy: press-in warms what the tap will need, and the row (reads) and the 3-dot
  // (details) need different things. `read` always forwards the chapter id, so this always does.
  const warmPages = useWarmChapterPages();
  const warmDetail = useWarmSeriesDetail();
  const warmSeries = () =>
    warmDetail(item.bridgeId, item.seriesId, {
      direct,
      bridgeName: bridge,
      title: item.title,
      cover: item.thumbnailUrl,
    });
  const onRowPressIn = () => {
    captureZoomOrigin();
    if (item.chapterId === undefined) warmSeries();
    else warmPages(item.bridgeId, item.seriesId, item.chapterId);
  };
  const onMorePressIn = () => {
    captureZoomOrigin();
    warmSeries();
  };
  const renderRow = (coverHidden: boolean) => (
    <HistoryRow
      thumbnailUrl={item.thumbnailUrl}
      title={item.title}
      sub={activitySub(item, bridge, !desktop)}
      dimmed={!item.hasUnread && !item.removed}
      unread={item.hasUnread ? item.newCount : undefined}
      onPress={() => onRead(thumbZoomId.current)}
      onPressIn={onRowPressIn}
      onMore={() => onOpenDetail(thumbZoomId.current)}
      onMorePressIn={onMorePressIn}
      actions={[]}
      when={item.latestAt}
      thumbRef={thumbRef}
      coverHidden={coverHidden || zoomFlying}
      onZoomId={onThumbZoomId}
    />
  );
  return (
    <>
      <SwipeableRow
        name={item.title}
        lanes={2}
        // Actions lay out left→right, so the LAST sits at the screen edge — revealed by the
        // smallest swipe and the easiest to tap. Put the destructive Clear FIRST (the inner
        // slot, reached only by swiping further) and Mark read at the edge, so the safe action
        // is the easy one and a delete takes a deliberate, longer swipe. All-read rows have
        // nothing to mark, so they offer Clear alone (which then becomes full-swipeable).
        actions={[
          // `collapses`: the clear is optimistic, so fold the row shut before the data drops it.
          { label: 'Clear', icon: TrashIcon, destructive: true, collapses: true, onPress: onRemove },
          ...(item.hasUnread ? [{ label: 'Mark read', icon: CheckIcon, onPress: onMarkRead }] : []),
        ]}>
        {Platform.OS === 'web' ? (
          renderRow(false)
        ) : (
          <SeriesCardMenu
            enabled={!!item.bridgeId}
            bridgeId={item.bridgeId}
            bridge={bridge}
            entry={{ id: item.seriesId, title: item.title, cover: item.thumbnailUrl ?? '' }}
            direct={direct}
            coverAspect={2 / 3}
            startRadius={6} // matches HistoryRow's thumbnail corner
            zoomSource={zoomSource}
            measureRef={thumbRef}
            rowActions={[
              ...(item.hasUnread
                ? [
                    {
                      label: 'Mark read',
                      Icon: CheckIcon,
                      symbol: 'checkmark.circle',
                      loading: false,
                      testID: 'activity-row.menu.mark-read',
                      onPress: onMarkRead,
                    } satisfies MenuRowSpec,
                  ]
                : []),
              {
                label: 'Clear',
                Icon: TrashIcon,
                symbol: 'trash',
                loading: false,
                destructive: true,
                testID: 'activity-row.menu.clear',
                onPress: onRemove,
              },
            ]}
            onOpen={() => onRead(null)}>
            {({ hidden }) => renderRow(hidden)}
          </SeriesCardMenu>
        )}
      </SwipeableRow>
      <RowHairline />
    </>
  );
}

/** Row secondary line: what the row has to say, then when. */
function activitySub(g: SeriesActivity, bridge: string, withTime: boolean): string {
  const label = activityLabel(g, bridge);
  return withTime ? `${label}  ·  ${relTime(g.latestAt)}` : label;
}
