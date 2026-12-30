import { createContext, use, type ComponentProps, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet } from 'react-native';

import { BAR_SCROLLED_AT, useBarManaged, useReportBarScrolled } from '@/components/bar-scrolled';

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
 *   the same anchor names the list to the tab's own controller too (`tabBar`). That naming is a
 *   strong hand-off to UIKit that nothing takes back, so a pushed page's list named and then popped
 *   would leave the tab following a dead scroll view. The root's list lives as long as the tab.
 *   (react-native-screens' `ScrollViewMarker` did this until the move to its stable 4.31, where the
 *   marker is experimental, built only under a flag: the anchor makes the call the marker makes.)
 *
 * `markerKey` must change whenever the child list remounts (RecyclerList's `listKey`): the anchor
 * names once per attach, so a new scroll view under an old anchor would go unnamed.
 *
 * The stack screen holding the navigation bar still walks to the list by itself, each first subview
 * down, to put its scroll-edge effect on it. Nothing may be laid in ahead of the list there: Browse
 * draws its colour backdrop inside the list's content on iOS for that reason (see `ContentFeed`).
 * Every tab root's top edge is hidden: its bar's material is the backing. The anchor sets that on
 * the list it finds, as it does wherever the bar switches its own backing.
 *
 * On Android and web it renders the child alone.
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
  if (Platform.OS !== 'ios' || !ContentScrollAnchor) return children;
  return (
    <ContentScrollAnchor
      key={markerKey}
      active={active}
      style={styles.fill}
      tabBar={tabRoot}
      scrolledPast={report && managed === 'list' ? BAR_SCROLLED_AT : undefined}
      onScrolledPast={report && managed === 'list' ? (e) => report(e.nativeEvent.past) : undefined}
      // Where the bar switches its own backing, the list's edge is its: hidden, so the system's soft
      // edge never half-backs the bar. A tab root's is hidden too: its bar's material is the backing,
      // switched by UIKit on the large title's scroll edge. The screen's own edge option reaches a
      // list first in line; one under wrappers gets it here.
      topEdge={tabRoot || managed ? 'hidden' : undefined}>
      {children}
    </ContentScrollAnchor>
  );
}

/** A ScrollView that is its screen's main list. */
export function ScreenScrollView(props: ComponentProps<typeof ScrollView>) {
  return (
    <ScreenScrollMarker>
      <ScrollView {...props} />
    </ScreenScrollMarker>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
