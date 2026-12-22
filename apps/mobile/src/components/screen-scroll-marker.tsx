import { createContext, use, type ComponentProps, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet } from 'react-native';
import { ScrollViewMarker } from 'react-native-screens';

import { BAR_SCROLLED_AT, useBarManaged, useReportBarScrolled } from '@/components/bar-scrolled';
import { useScreenPullTouch } from '@/components/screen-pull';
import { useUnderMaterialBar } from '@/lib/material-stack';
import { HIDDEN_TOP_EDGE } from '@/lib/native-bar';

import { ContentScrollAnchor } from '../../modules/content-scroll-view';

/**
 * True inside a tab's ROOT screen (the tab's own stack provides it — see `tab-stack`), false under
 * every page the tab pushes and outside the tabs.
 */
export const TabRootScrollContext = createContext(false);

/**
 * False under a layer another layer covers: layers on one route share its screen, and only the top
 * one's list is the screen's.
 */
export const ScreenScrollActiveContext = createContext(true);

/**
 * Marks a screen's main list on iOS, for the two things the system moves with it. Every screen's
 * goes through here; a page that is one ScrollView takes `ScreenScrollView`. The child must hold
 * the scroll view first in line, each first subview down.
 *
 * - The navigation bar sliding away (iOS 27 minimization, `SLIDE_AWAY_BAR`). The screen's view
 *   controller is told by `ContentScrollAnchor`, since UIKit left to find the list for itself
 *   stops at a wrapper or two, and the bar never moves.
 * - The system tab bar (the status bar's tap-to-top; the bar itself never minimizes), tab roots only:
 *   react-native-screens' `ScrollViewMarker`, whose ONE child must itself be the scroll view (a
 *   LegendList's root is its Animated.ScrollView). The registration is a strong hand-off to UIKit
 *   that nothing takes back, so a pushed page's list registered and then popped would leave the tab
 *   following a dead scroll view. The root's list lives as long as the tab.
 *
 * `markerKey` must change whenever the child list remounts (RecyclerList's `listKey`): both register
 * once per attach, so a new scroll view under an old marker would go unregistered.
 *
 * `ScrollViewMarker` reaches the TAB screen only. The stack screen holding the navigation bar still
 * walks to the list by itself, each first subview down, to put its scroll-edge effect on it. Nothing
 * may be laid in ahead of the list there: Browse draws its colour backdrop inside the list's content
 * on iOS for that reason (see `ContentFeed`). The marker sets an edge effect too, its default
 * (`automatic`, soft under a bar with a custom title), and the last one set on the scroll view wins,
 * so every tab root sets it hidden there: its bar's material is the backing.
 *
 * On Android it is the anchor for two things: the list's crossings, for the Material bar over it
 * (`BarSurface`), which takes its container colour once content is under it, and the finger's
 * travel for pull to refresh (`screen-pull`). Under a native Material bar it also hands the list to
 * that bar, which lifts and scrolls away by it. On web it renders the child alone.
 */
export function ScreenScrollMarker({
  markerKey,
  children,
}: {
  markerKey?: string;
  children: NonNullable<ReactNode>;
}) {
  const tabRoot = use(TabRootScrollContext);
  const active = use(ScreenScrollActiveContext);
  const report = useReportBarScrolled();
  const managed = useBarManaged();
  const pullTouch = useScreenPullTouch();
  const materialBar = useUnderMaterialBar();
  if (Platform.OS === 'android') {
    // Under a native Material bar (`material-stack`) the bar lifts by the list it is told of; left
    // to look for itself it takes the first scroll view down from the screen, and can miss.
    const list =
      materialBar && active ? (
        <ScrollViewMarker key={markerKey} style={styles.fill}>
          {children}
        </ScrollViewMarker>
      ) : (
        children
      );
    if (!ContentScrollAnchor) return list;
    const listens = report && managed === 'list' && active;
    return (
      <ContentScrollAnchor
        key={markerKey}
        style={styles.fill}
        scrolledPast={listens ? BAR_SCROLLED_AT : undefined}
        onScrolledPast={listens ? (e) => report(e.nativeEvent.past) : undefined}
        tracksPull={!!pullTouch && active}
        onPullTouch={pullTouch ? (e) => pullTouch(e.nativeEvent.phase, e.nativeEvent.y) : undefined}>
        {list}
      </ContentScrollAnchor>
    );
  }
  if (Platform.OS !== 'ios') return children;
  // A tab root's edge is off: its bar's material is the backing, switched by UIKit on the large
  // title's scroll edge, and the system's soft edge fading in under it would half-back the bar.
  const list = tabRoot ? (
    <ScrollViewMarker key={markerKey} style={styles.fill} scrollEdgeEffects={HIDDEN_TOP_EDGE}>
      {children}
    </ScrollViewMarker>
  ) : (
    children
  );
  if (!ContentScrollAnchor) return list;
  return (
    <ContentScrollAnchor
      key={markerKey}
      active={active}
      style={styles.fill}
      scrolledPast={report && managed === 'list' ? BAR_SCROLLED_AT : undefined}
      onScrolledPast={report && managed === 'list' ? (e) => report(e.nativeEvent.past) : undefined}
      // Where the bar switches its own backing, the list's edge is its: hidden, so the system's soft
      // edge never half-backs the bar. The screen's own edge option reaches a list first in line;
      // one under wrappers gets it here.
      topEdge={managed ? 'hidden' : undefined}>
      {list}
    </ContentScrollAnchor>
  );
}

/** A ScrollView that is its screen's main list. */
export function ScreenScrollView(props: ComponentProps<typeof ScrollView>) {
  // A native Material bar scrolls away with the list only through Android's nested scrolling.
  const materialBar = useUnderMaterialBar();
  return (
    <ScreenScrollMarker>
      <ScrollView nestedScrollEnabled={materialBar || undefined} {...props} />
    </ScreenScrollMarker>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
