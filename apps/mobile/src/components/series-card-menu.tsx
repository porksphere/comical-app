import { type RefObject, useCallback, useMemo, useRef, useState } from 'react';
import { View, type GestureResponderEvent, type ViewInstance } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS, useSharedValue } from 'react-native-reanimated';
import type { MenuRowSpec } from '@/components/context-menu-material';

import type { SeriesEntry } from '@/data/types';
import { measureZoomRect, type ZoomSourceKey } from '@/lib/series-zoom';
import {
  commitHoveredRow,
  HOLD_ARM_DISTANCE,
  holdActive,
  holdArmed,
  holdX,
  holdY,
  hoveredRow,
  openSeriesCardMenu,
} from '@/lib/series-card-menu';

/**
 * Android per-card quick-actions menu; iOS has the system's (`series-card-menu.ios.tsx`), typed by
 * the props here. A long-press anywhere on the card opens the hold-down menu — a dimmed backdrop,
 * the cover grown into a preview, and a rounded menu springing in (rendered by the root
 * `SeriesCardContextMenuHost`, driven by `openSeriesCardMenu`). Web has its own affordance (a hover
 * 3-dot button), in the `.web.tsx` file.
 *
 * The long-press is detected with `react-native-gesture-handler` (not a `Pressable`'s `onLongPress`):
 * inside a scrolling list on iOS the Pressable's `onLongPress` doesn't fire reliably — the touch is
 * routed to the scroll view — so the card reacted to the press (held state) but nothing opened. A GH
 * `LongPress` gesture recognizes the hold at the native layer and coexists with the card's tap
 * (navigation) and the list's scroll: a quick tap still navigates; moving the finger cancels it.
 *
 * Scrolling cards cost nothing; the menu is built on demand, once, on press.
 */
export type SeriesCardMenuProps = {
  /** When false (no `bridgeId` — e.g. mock mode), the card renders with no menu. */
  enabled: boolean;
  bridgeId?: string;
  /** Bridge display name, for the rows that open the series or its reader. */
  bridge?: string;
  entry: SeriesEntry;
  /** Whether the bridge serves direct (page-thumbnail) series — the rows' queries ask accordingly. */
  direct?: boolean;
  /** Cover aspect ratio, so the preview is the cover's own shape. */
  coverAspect?: number;
  /** Corner radius the lifted preview STARTS at, to match the source it lifts from (a thumbnail with a
   *  smaller radius than a card cover). Defaults to 10 — see `SeriesCardMenuRequest.startRadius`. */
  startRadius?: number;
  /** Measure THIS element for the lifted-preview rect instead of the wrapped content. For a row whose
   *  tappable area is wide but whose "card" is a small thumbnail (History), point it at the thumbnail so
   *  the preview lifts from there — otherwise the wide row rect makes the flying cover start huge. */
  measureRef?: RefObject<ViewInstance | null>;
  /** This card's zoom-source key — forwarded so a navigating row's zoom blanks this card alone
   *  (see `SeriesCardMenuRequest.zoomSource`). Omitted on web, which has no zoom entrance. */
  zoomSource?: ZoomSourceKey;
  /** The held item's own actions, when it is a row of a list rather than a card: History's Remove,
   *  New chapters' Mark read and Clear. They also sit behind the row's swipe (hover on web); here
   *  they are a hold or a right-click away too. */
  rowActions?: readonly MenuRowSpec[];
  /** How far below the card's top its cover starts, as a fraction of its width (a cover on a
   *  shelf). Where web's hover button sits; unused here. */
  coverTop?: number;
  /** What tapping the item does. iOS's lifted preview does the same when tapped; unused here. */
  onOpen?: () => void;
  /** `hidden` is true while THIS card's menu is open — the child should hide just its COVER/thumbnail
   *  (so the lifted preview isn't doubled), NOT the whole item; the rest stays visible under the dim.
   *  `menuOpen` is the same moment under the name web reads it by, where nothing is hidden. */
  children: (api: {
    onLongPress?: (e: GestureResponderEvent) => void;
    hidden: boolean;
    menuOpen: boolean;
  }) => React.ReactNode;
};

export function SeriesCardMenu({
  enabled,
  bridgeId,
  bridge,
  entry,
  direct,
  coverAspect,
  startRadius,
  measureRef,
  zoomSource,
  rowActions,
  children,
}: SeriesCardMenuProps) {
  const anchorRef = useRef<ViewInstance>(null);
  // Where the hold began — the arming distance is measured from here (see `holdArmed`). Shared values,
  // because the gesture's worklets are the only thing that reads or writes them.
  const holdOriginX = useSharedValue(0);
  const holdOriginY = useSharedValue(0);
  // Hide THIS card while its menu is open so it doesn't show in the grid behind the lifted preview.
  // Local state → only this card re-renders (twice: open, close); no global store, nothing added to
  // any other card's scroll path. The menu carries `onClose` to flip it back.
  const [hidden, setHidden] = useState(false);
  // Open immediately from the long-press point so the menu ALWAYS appears, then best-effort refine to
  // the card's measured rect (host re-renders in place, same entry key → preview snaps to the card).
  const openMenuAt = useCallback(
    (absoluteX: number, absoluteY: number) => {
      if (!bridgeId) return;
      setHidden(true);
      const onClose = () => setHidden(false);
      openSeriesCardMenu({
        entry,
        bridgeId,
        bridge,
        direct,
        coverAspect,
        startRadius,
        zoomSource,
        rowActions,
        rect: { x: absoluteX - 80, y: absoluteY - 110, width: 160, height: 220 },
        onClose,
      });
      // Prefer an explicit `measureRef` (e.g. History's thumbnail) so the preview lifts from a small
      // portrait rect, not the wide row that wraps the gesture.
      const target = measureRef?.current ?? anchorRef.current;
      if (target) {
        measureZoomRect(target, (rect) => {
          if (rect.width > 0 && rect.height > 0) {
            openSeriesCardMenu({ entry, bridgeId, bridge, direct, coverAspect, startRadius, zoomSource, rowActions, rect, onClose });
          }
        });
      }
    },
    [bridgeId, bridge, entry, direct, coverAspect, startRadius, zoomSource, rowActions, measureRef],
  );

  // A PAN that only activates after a hold — not a LongPress. The difference is the whole peek-and-
  // commit behaviour: a LongPress with `maxDistance(20)` cancels itself the moment the finger travels,
  // which is exactly what you do next when you slide onto a menu row. `activateAfterLongPress` gives
  // the same "hold, don't scroll" contract (movement before the hold elapses loses to the list's
  // scroll, so it still never fires mid-scroll) while keeping the finger AFTER it fires — so the same
  // uninterrupted touch that opened the menu can then pick from it.
  //
  // The touch can only ever belong to this gesture: the popup is a root overlay that mounts mid-touch,
  // and no touch system hands an in-flight gesture to a view that didn't exist when it began. So this
  // card reports the finger, and the popup reads it (see `holdActive`/`holdX`/`holdY`).
  const longPress = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(350)
        .enabled(enabled && !!bridgeId)
        // eslint-disable-next-line react-hooks/refs -- the handler reads refs (via openMenuAt) only when a real hold fires, long after this render commits; the compiler can't see that a gesture callback isn't called during render.
        .onStart((e) => {
          holdActive.set(true);
          // Dormant until the finger travels — see `holdArmed`. A hold you never moved selects nothing,
          // so opening the menu just to look at it and letting go can't run an action by accident.
          holdArmed.set(false);
          holdOriginX.set(e.absoluteX);
          holdOriginY.set(e.absoluteY);
          holdX.set(e.absoluteX);
          holdY.set(e.absoluteY);
          hoveredRow.set(-1);
          runOnJS(openMenuAt)(e.absoluteX, e.absoluteY);
        })
        .onUpdate((e) => {
          // Keep reporting while the finger is still down; the popup hit-tests its rows against this.
          holdX.set(e.absoluteX);
          holdY.set(e.absoluteY);
          if (!holdArmed.value) {
            const dx = e.absoluteX - holdOriginX.value;
            const dy = e.absoluteY - holdOriginY.value;
            // Latches on: past this point jitter can't disarm you mid-pick.
            if (Math.hypot(dx, dy) > HOLD_ARM_DISTANCE) holdArmed.set(true);
          }
        })
        .onEnd(() => {
          // Lift = commit whatever the finger was over. Nothing under it (you never moved, or you slid
          // off) simply leaves the menu open, which is what the iOS one does.
          const row = hoveredRow.value;
          holdActive.set(false);
          holdArmed.set(false);
          hoveredRow.set(-1);
          if (row >= 0) runOnJS(commitHoveredRow)(row);
        })
        .onFinalize(() => {
          // Cancelled rather than ended (an interrupting touch, a navigation): drop the hold, don't
          // run anything.
          holdActive.set(false);
          holdArmed.set(false);
          hoveredRow.set(-1);
        }),
    [enabled, bridgeId, openMenuAt, holdOriginX, holdOriginY],
  );

  return (
    <GestureDetector gesture={longPress}>
      {/* collapsable={false} so the view stays measurable (for refining to the card's rect). We DON'T
          hide the whole wrapper any more — the child hides just its cover via the `hidden` flag, so the
          rest of the item (title, and a History row's text) stays put under the dim. */}
      <View ref={anchorRef} collapsable={false}>
        {children({ onLongPress: undefined, hidden, menuOpen: hidden })}
      </View>
    </GestureDetector>
  );
}
