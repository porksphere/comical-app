import { AnimatedLegendList } from '@legendapp/list/reanimated';
import type { LegendListRef } from '@legendapp/list/react-native';
import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PullIndicator } from '@/components/pull-indicator';
import { useActivityContent } from '@/components/recent/activity-view';
import { RecentBar } from '@/components/recent/recent-bar';
import type { RecentContent } from '@/components/recent/recent-content';
import { RecentSwitch } from '@/components/recent/recent-switch';
import { useHistoryContent } from '@/components/recent/history-view';
import { ScreenScrollMarker } from '@/components/screen-scroll-marker';
import { useTabFilter } from '@/components/tab-filter';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, listPaddingTop, Spacing } from '@/constants/theme';
import { useCenterInset, useSideInsets } from '@/hooks/use-content-width';
import { useHideTabBarOnScroll } from '@/hooks/use-hide-tab-bar-on-scroll';
import { useTopChromeHeight } from '@/hooks/use-native-header';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import type { RecentView } from '@/hooks/use-recent-view';
import { useScrollToTopOnReselect } from '@/hooks/use-scroll-to-top-on-reselect';
import { useUnderMaterialBar } from '@/lib/material-stack';
import { ROW_REORDER_TRANSITION, useRowTransition } from '@/lib/row-motion';
import { notifyScrollBeginDrag, notifyScrollEndDrag, notifyScrollRest } from '@/lib/scroll-release';
import { ZoomSurfaceContext } from '@/lib/series-zoom';
import { scrollbarInset } from '@/lib/scrollbar-inset';

/**
 * The Recent tab's one list, the switch its first row and History's or New chapters' rows under it.
 * One list rather than one a view: with a list each, each drew its own switch, so a pick replaced
 * the control under the finger with one already on the other side and the thumb never slid. Both
 * views' data is asked for while the tab is open, so a switch shows rows at once.
 */
export function RecentFeed({ view, ready }: { view: RecentView; ready: boolean }) {
  const insets = useSafeAreaInsets();
  const filter = useTabFilter('recent');
  const listRef = useRef<LegendListRef>(null);
  const rowTransition = useRowTransition(ROW_REORDER_TRANSITION);
  useScrollToTopOnReselect('recent', listRef);

  const history = useHistoryContent({ ready, query: filter.query, listRef, active: view === 'history' });
  const activity = useActivityContent({ ready, query: filter.query, listRef, active: view === 'new' });
  const content: RecentContent<unknown> = view === 'new' ? activity : history;

  // A switch shows the other view from its top, as a segmented control's views do.
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [view]);

  // The tab bar's slide and New chapters' pull-to-refresh both run off this one offset.
  const scrollY = useSharedValue(0);
  const { onScroll } = useHideTabBarOnScroll({ scrollY });
  const refreshable = view === 'new';
  const pull = usePullToRefresh(scrollY, activity.refresh, refreshable);

  const headerHeight = useTopChromeHeight();
  const materialBar = useUnderMaterialBar();
  // Center the rows in a full-width scroller (scrollbar at the window edge) via symmetric side
  // padding — LegendList drops paddingHorizontal / ignores alignSelf on its content container, so
  // explicit paddingLeft/Right is the reliable lever. Only the centring inset (web); the row owns its
  // own horizontal gutter so a row's swipe reaches the edge, but inside the safe area's sides.
  const sides = useSideInsets();
  const sidePad = useCenterInset(sides);

  return (
    // Rows and list must share one surface key, or each row falls back to a key of its own.
    <ZoomSurfaceContext.Provider value={content.surface}>
      <ThemedView style={styles.container} {...(refreshable ? pull.touchHandlers : null)}>
        <Animated.View style={[styles.list, refreshable && pull.listStyle]}>
          <ScreenScrollMarker>
            <AnimatedLegendList
              ref={listRef}
              // Full-width scroller so the scrollbar sits at the window edge; rows centered via sidePad.
              style={[styles.list, scrollbarInset(listPaddingTop(headerHeight))]}
              data={content.empty ? NO_ROWS : content.rows}
              // The switch stays the first child through every change under it, so it is never remounted.
              ListHeaderComponent={
                <View>
                  <RecentSwitch />
                  {content.empty ? <View style={styles.empty}>{content.empty}</View> : null}
                </View>
              }
              // By view as well: a series in both lists is two rows, and one key would carry the
              // row's reorder transition from one list's place to the other's.
              keyExtractor={(row) => `${view}:${content.keyOf(row)}`}
              recycleItems={false}
              itemLayoutAnimation={rowTransition}
              // Don't retro-correct offsets from measurements — a visible jitter while flinging New
              // chapters otherwise. History's rows reorder under you as you read, and keep it.
              maintainVisibleContentPosition={refreshable ? { data: false, size: false } : undefined}
              // Live UI-thread scroll offset the pull-to-refresh and the tab bar read.
              sharedValues={{ scrollOffset: scrollY }}
              // WEB ONLY: routes the reanimated scroll bridge through scrollEventThrottle:1 so onScroll
              // fires mid-drag (see recycler-list.tsx for the full root-cause note). Without it the list
              // only hears the wheel at gesture start and after it stops.
              renderScrollComponent={Platform.OS === 'web' ? (scrollProps) => <Animated.ScrollView {...scrollProps} /> : undefined}
              contentContainerStyle={{
                // Fill the viewport even with few rows, so the empty space below them is still part of
                // the scroller and a drag (pull-to-refresh) can be started there.
                flexGrow: 1,
                // Start flush under the top bar (like a settings list): the first row begins at the
                // bar's bottom edge and its own top padding is all the separation it needs.
                paddingTop: listPaddingTop(headerHeight),
                paddingBottom: BottomTabInset + insets.bottom + Spacing.five,
                paddingLeft: sidePad + sides.left,
                paddingRight: sidePad + sides.right,
              }}
              renderItem={({ item }) => content.renderItem(item)}
              showsVerticalScrollIndicator={Platform.OS === 'web'}
              // Suppress Android's edge glow so it doesn't fight the custom pull; iOS keeps its bounce
              // (that's what sources the pull there) and fires the refresh via onScrollEndDrag.
              overScrollMode={Platform.OS === 'android' && refreshable ? 'never' : undefined}
              // A native Material bar scrolls away with the list only through Android's nested scrolling.
              nestedScrollEnabled={materialBar || undefined}
              onScroll={onScroll}
              // Gesture phases for the tab bar (it commits to shown/hidden on release). Composed by
              // hand rather than spreading `scrollPhaseHandlers`: the pull owns `onScrollEndDrag` too.
              onScrollBeginDrag={notifyScrollBeginDrag}
              onMomentumScrollEnd={notifyScrollRest}
              onScrollEndDrag={() => {
                notifyScrollEndDrag();
                if (refreshable) pull.onScrollEndDrag?.();
              }}
            />
          </ScreenScrollMarker>
        </Animated.View>

        {refreshable && <PullIndicator {...pull.indicator} top={headerHeight} />}
        <RecentBar view={view} filter={filter} />
      </ThemedView>
    </ZoomSurfaceContext.Provider>
  );
}

const NO_ROWS: readonly unknown[] = [];

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  // Loading, an error or nothing yet, under the switch: the list's header, so the switch above it is
  // the same control whatever stands under it. A height rather than the rest of the screen, which a
  // header can't take.
  empty: {
    minHeight: 360,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
  },
});
