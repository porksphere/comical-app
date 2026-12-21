import { usePathname } from 'expo-router';
import { Tabs, TabList, TabTrigger, TabSlot, TabTriggerSlotProps } from 'expo-router/ui';
import { Clock, Compass, Library, Search, Settings, type LucideIcon } from 'lucide-react-native';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppSidebar,
  type SidebarAction,
  SidebarGroup,
  SidebarHeading,
  SidebarRailItem,
  SidebarRow,
} from '@/components/app-sidebar';
import { MATERIAL_BAR_HEIGHT, MATERIAL_NAV, MATERIAL_RAIL_WIDTH, MaterialNav } from '@/components/material-nav';
import { SidebarBridges } from '@/components/sidebar-bridges';
import { SidebarCollections } from '@/components/sidebar-collections';
import { SidebarRecent } from '@/components/sidebar-recent';
import { SettingsModal } from '@/components/settings/settings-modal';
import { BridgeSearchPane } from '@/components/bridge-search-pane';
import { ResultsPane } from '@/components/results-pane';
import { SeriesPane } from '@/components/series-pane';
import { SearchPane, ShellSearchField } from '@/components/sidebar-search';
import { SidebarResizer } from '@/components/sidebar-resizer';
import { COMICAL_BRIDGE_ID, setSelectedBridge, useSelectedBridge } from '@/data/selected-bridge';
import { libraryViews, setSelectedCollection, useSelectedCollectionId } from '@/data/selected-collection';
import { ActivityTabBadge, SettingsTabBadge } from '@/components/tab-badge';
import { renderFadingTabScreen } from '@/components/tab-slot-fade';
import { navModeFor } from '@/constants/size-class';
import { GLASS_CONTROL_HEIGHT } from '@/components/glass-surface';
import { navInsetFor, Spacing, TopLevelGutter, topLevelCenterInset } from '@/constants/theme';
import { ContentWidthProvider } from '@/hooks/use-content-width';
import { GLASS_BLUR } from '@/hooks/use-glass-chrome';
import { recentView, setRecentView, useRecentView, type RecentView } from '@/hooks/use-recent-view';
import { SidebarRailWidth, useSidebarWidth } from '@/hooks/use-sidebar-width';
import { useCollections } from '@/hooks/use-collections';
import { useKeepTabPanes } from '@/hooks/use-keep-tab-panes';
import { useKeyboardShortcut } from '@/hooks/use-keyboard-shortcut';
import { useTopBarHeight } from '@/hooks/use-responsive';
import { useTheme } from '@/hooks/use-theme';
import { useWindowSize } from '@/hooks/use-window-size';
import { setBridgeSearchPaneAvailable, useBridgeSearchPaneOpen } from '@/lib/bridge-search-pane';
import { closeContentPanes, hasContentPanes, openContentPaneKeys, useOpenContentPaneKeys } from '@/lib/content-panes';
import { isTypingTarget } from '@/lib/key-hold';
import { keyActionOf } from '@/lib/keybindings';
import { TAB_KEY_ACTIONS, type TabKeyAction } from '@/lib/keymap';
import { router } from '@/lib/nav';
import { useOpenComicalSearch } from '@/lib/open-search';
import { scrollToTopFor } from '@/lib/reselect-scroll';
import { closeSettingsModal, openSettingsModal } from '@/lib/settings-modal';
import {
  paneKey,
  paneKeyOf,
  paneKeyScope,
  paneKeyTab,
  PaneTabContext,
  setPaneTab,
  setTabPaneKeys,
  useActivePaneTab,
} from '@/lib/pane-tab';
import { setResultsPaneAvailable, useResultsPaneOpen } from '@/lib/results-pane';
import { setSeriesPaneAvailable, useSeriesPaneParams } from '@/lib/series-pane';
import { clearSidebarSearches, focusSidebarSearch, useSidebarSearchOpen } from '@/lib/sidebar-search';
import { setSidebarDragWidth, sidebarDragWidth } from '@/lib/sidebar-drag';
import { setBackdropRecede, useSeriesReaderBackdropDimStyle, useSeriesReaderBackdropStyle } from '@/lib/series-backdrop';
import { notifyScrollActivity, subscribeScrollPhase } from '@/lib/scroll-release';
import { COMMIT_DISTANCE, dismissThreshold, SETTLE_MS, TOP_GUARD } from '@/lib/slide-step';
import {
  getTabBarHideOffset,
  setTabBarHideOffset,
  tabBarHideOffset,
  tabBarProgress,
} from '@/lib/tab-bar-slide';
import { ROOT_TAB_PATHS, type TabName } from '@/lib/root-tabs';
import { useClearWindowControls, useWindowControlsInset } from '@/lib/window-controls';
import { isTabBarPinned, subscribeTabBarPinned } from '@/lib/tab-bar-visibility';

// Android and web: a custom-rendered nav (iOS has the system one — see app-tabs.ios.tsx, which
// Metro picks there) — an icon bottom bar on phones, the side navigation on wider viewports.
/** `noRecede`: this tab's rows reorder as you read, and one that re-renders under the scaled
 *  backdrop measures short — see `setBackdropRecede`. */
/** `Scope`: the group of things this destination can be narrowed to — bridges for Browse,
 *  collections for Library, its two views for Recent. Rendered in the SIDEBAR ONLY, as the rows
 *  under the destination's own heading. */
const TABS: {
  name: TabName;
  href: string;
  label: string;
  Icon: LucideIcon;
  noRecede?: boolean;
  Scope?: React.ComponentType<{ active?: boolean; onReselect?: () => void }>;
  /** What pressing the DESTINATION row means for its scope: back to the front door. Browse's rows
   *  are bridges and Library's are collections, so "go to Browse" with no further qualification is
   *  the aggregate, and "go to Library" is the whole library — the same rows their groups already
   *  lead with. Without this the row navigated but left whichever bridge or collection you were last
   *  in selected, so the tab you asked for and the scope you got disagreed.
   *
   *  Labelled sidebar only: anywhere else the same press is a tab with no visible scope list, and
   *  silently re-pointing Browse would be a change with nothing on screen to explain it. */
  selectDefault?: () => void;
}[] = [
  // A compass, not a grid: Browse is the discover surface, and `LayoutGrid` both named a layout
  // this tab doesn't always have (its home is rails) and was already Settings' Custom Pages mark.
  // The compass came off Trackers to get here — see `TrackersIcon` before moving it back.
  {
    name: 'browse',
    href: ROOT_TAB_PATHS.browse,
    label: 'Browse',
    Icon: Compass,
    Scope: SidebarBridges,
    selectDefault: () => setSelectedBridge(COMICAL_BRIDGE_ID),
  },
  {
    name: 'library',
    href: ROOT_TAB_PATHS.library,
    label: 'Library',
    Icon: Library,
    Scope: SidebarCollections,
    selectDefault: () => setSelectedCollection(null),
  },
  {
    name: 'recent',
    href: ROOT_TAB_PATHS.recent,
    label: 'Recent',
    Icon: Clock,
    noRecede: true,
    Scope: SidebarRecent,
    selectDefault: () => setRecentView('history'),
  },
  // The Search screen as a tab of its own, as iOS's system search tab is and as the Play Store's
  // and Google Photos' bars have one: in the bar and the rail. The labelled sidebar lists only
  // destinations with a scope, so it keeps its own Search entry (or, on the web, the shell's field).
  { name: 'find', href: ROOT_TAB_PATHS.find, label: 'Search', Icon: Search },
  { name: 'settings', href: ROOT_TAB_PATHS.settings, label: 'Settings', Icon: Settings },
];

// No mid-size layout. A top-right icon row used to sit between the bar and the rail, and it was the
// only nav that OVERLAID content: every screen had to reserve `DesktopNavWidth` in its own trailing
// slot so the row's icons didn't land on the screen's controls and swallow their taps. That
// reservation was a standing coupling between the nav and every bar in the app, and the bug it
// guarded against was found the hard way. The bar already works at these widths, so the row and the
// whole reservation mechanism are gone.

/** Web puts Settings in a modal opened from the sidebar's top row: it is a place you go, change one
 *  thing and leave, not somewhere you navigate to. Native keeps the tab, which the same button
 *  goes to. */
const SETTINGS_AS_MODAL = Platform.OS === 'web';
/** Same gate as the settings modal, and for the same reason: the pane is a web layout, not a wide
 *  one. A landscape iPad shows the rail and still opens a series full-screen — see lib/series-pane. */
const SERIES_AS_PANE = Platform.OS === 'web';
/** And search is a field the shell keeps in the bar, with its results in a pane of their own. */
const SEARCH_IN_RAIL = Platform.OS === 'web';

const SEARCH_HINT =
  Platform.OS === 'web' && typeof navigator !== 'undefined' && /Mac/.test(navigator.platform) ? '⌘K' : 'Ctrl K';

// Rounding slack for "is this offset at the content end?" — see the bounce guard in the scroll
// listener below.
const OVERSCROLL_SLOP = 1;
// Faded (not gone): a faint ghost that still reads as "the nav is here, scroll up
// to bring it back" while letting content show through.
const FADED_OPACITY = 0.2;

// react-native-web maps these onto the underlying div so the opacity change
// eases; they aren't part of RN's ViewStyle, hence the cast. Web only - no scroll-driven fade
// exists on native, so there's nothing to animate there.
//
// Borrows the sliding bars' `SETTLE_MS` and curve (`cubic-bezier` here is `settleEase` — cubic
// ease-out — since CSS can't take the function). Different animation, same commit: this fades while
// the top bar slides, but they fire off the same release, so a slower or softer-starting curve here
// just reads as the two bars disagreeing about when the gesture ended. It used to be 320ms `ease`,
// which both lagged the slide and eased IN — the visible pause after letting go.
const FADE_TRANSITION = {
  transitionProperty: 'opacity',
  transitionDuration: `${SETTLE_MS}ms`,
  transitionTimingFunction: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
} as unknown as ViewStyle;

/**
 * Web mobile only: fade the bottom nav out when a downward scroll is RELEASED, and back in on a
 * deliberate upward scroll (`COMMIT_DISTANCE`), on reaching the top, or via `reveal()` (wired to
 * bar interaction). Returns `false`/no-op when `enabled` is false (desktop, or any native platform
 * - the bar is always shown there), so the desktop top-nav is never affected.
 *
 * Same commit-on-release rule as the sliding bars, off the same `COMMIT_DISTANCE` of upward scroll
 * (`settleStep` / `scroll-release`) — reduced to two states because this bar fades rather than
 * slides, so there's no partial position to track. The hide waits for the gesture to end all the
 * same, which keeps the bar from flickering off at the first stray pixel, and lands the fade AFTER
 * the browser's own bottom chrome has collapsed and dropped our bar to the new viewport bottom,
 * rather than fighting that reposition mid-gesture.
 *
 * A capture-phase scroll listener is used because react-native-web scrolls an
 * inner `<div>` (the active screen's FlatList), not the window — capture catches
 * those non-bubbling events from any scroller. Per-element bookkeeping keyed on
 * the event target ignores the horizontal rails (their `scrollTop` never moves)
 * and tolerates switching between tab screens.
 */
function useAutoHideBottomBar(enabled: boolean) {
  const [hidden, setHidden] = useState(false);
  const hiddenRef = useRef(false);
  // Upward px earned in the current gesture, exactly as the sliding bars count it: any downward
  // scroll spends it back to zero, and it's spent again once the gesture is over, so every reveal
  // earns the distance rather than adding up across separate flicks.
  const up = useRef(COMMIT_DISTANCE);
  // Last reported scroll offset, for the same dismissal threshold the sliding bars commit on — a
  // fade has no partial state, so here it reduces to refusing to hide at all until the content has
  // carried the bar past it. Shared (`dismissThreshold`) rather than the bar's own measured height,
  // which is what had this fade disagreeing with the two native slides about the same scroll.
  const lastY = useRef(0);
  const set = useCallback((next: boolean) => {
    // A pinned screen (Settings) keeps the bar whatever its content does — the web half of the same
    // guarantee `setTabBarProgress` gives the native slide.
    if (next && isTabBarPinned()) return;
    if (next && lastY.current < dismissThreshold(getTabBarHideOffset())) return;
    if (hiddenRef.current === next) return;
    hiddenRef.current = next;
    setHidden(next);
  }, []);
  const reveal = useCallback(() => {
    up.current = COMMIT_DISTANCE;
    set(false);
  }, [set]);

  // Taking the pin brings the bar straight back, so arriving on a pinned screen from one that had
  // faded it doesn't strand it as a ghost until something is scrolled. (Dropping it needs nothing:
  // the bar is simply free to fade again on the next downward scroll.)
  useEffect(() => {
    if (!enabled || Platform.OS !== 'web') return;
    if (isTabBarPinned()) reveal();
    return subscribeTabBarPinned((pinned) => {
      if (pinned) reveal();
    });
  }, [enabled, reveal]);

  // Commit when the gesture ends: an earned reveal and a dismissal both land at `release`; anything
  // in between waits for `rest`, so an upward fling's momentum can still earn it.
  useEffect(() => {
    if (!enabled || Platform.OS !== 'web') return;
    return subscribeScrollPhase((phase) => {
      if (phase === 'begin') return;
      const earned = up.current >= COMMIT_DISTANCE;
      if (earned || up.current === 0) {
        up.current = earned ? COMMIT_DISTANCE : 0;
        set(!earned);
        return;
      }
      if (phase === 'rest') {
        up.current = 0;
        set(true);
      }
    });
  }, [enabled, set]);

  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const positions = new WeakMap<object, number>();
    const onScroll = (e: Event) => {
      const target = e.target as (HTMLElement & EventTarget) | Document | null;
      let y: number;
      let maxY: number;
      let key: object;
      if (
        !target ||
        target === document ||
        target === document.scrollingElement ||
        target === document.documentElement ||
        target === document.body
      ) {
        y = window.scrollY;
        maxY = document.documentElement.scrollHeight - window.innerHeight;
        key = document;
      } else if (typeof (target as HTMLElement).scrollTop === 'number') {
        y = (target as HTMLElement).scrollTop;
        maxY = (target as HTMLElement).scrollHeight - (target as HTMLElement).clientHeight;
        key = target;
      } else {
        return;
      }
      const dy = y - (positions.get(key) ?? 0);
      positions.set(key, y);
      if (dy === 0) return; // horizontal rail, or no vertical movement
      lastY.current = y;
      // A wheel/trackpad emits no drag events at all, so this is also what keeps the release
      // detector's idle fallback ticking for the DOM-driven path.
      notifyScrollActivity();
      if (y <= TOP_GUARD) {
        // Pinned at the top: shown, with nothing left to earn. Checked BEFORE the bounce guard
        // below, so a viewport-sized page (top and content end being the same place) still resolves
        // as "at the top, bar shown" rather than sitting out every event it ever reports.
        up.current = COMMIT_DISTANCE;
        set(false);
        return;
      }
      // The sliding bars' bottom-bounce guard (`slide-step`), in DOM terms: at or past the content
      // end, iOS Safari's rubber band keeps reporting offsets, and its springback reports them
      // DECREASING — which is exactly the upward scroll that earns a reveal. Stretching a list
      // that's already at its end would otherwise pop the bar back out. `scrollHeight`/`clientHeight`
      // are integers while `scrollTop` isn't, hence the pixel of slop.
      if (y >= maxY - OVERSCROLL_SLOP) return;
      if (dy > 0) {
        up.current = 0;
      } else {
        up.current = Math.min(COMMIT_DISTANCE, up.current - dy);
        // Unlike the sliding bars there's no partial state to hold, so an earned reveal shows the
        // bar the moment it's earned rather than waiting for the release that only confirms it.
        if (up.current >= COMMIT_DISTANCE) set(false);
      }
    };
    const opts = { capture: true, passive: true } as const;
    window.addEventListener('scroll', onScroll, opts);
    return () => window.removeEventListener('scroll', onScroll, opts);
  }, [enabled, set]);

  return { hidden: enabled && hidden, reveal };
}

// Slack added onto the bar's measured height when publishing its hide offset, so the top hairline
// can't peek back in on a subpixel rounding. The offset itself lives in `tab-bar-visibility`
// (setTabBarHideOffset below) — it used to be an exported padded constant (120), but sliding
// further than the bar is tall is exactly what made a scroll-up feel dead until the invisible
// overshoot was walked back.
const HIDE_OFFSET_SLACK = 2;

/**
 * The tab screens the navigator is built from — the `TabList` expo-router discovers routes through
 * (a `TabTrigger` needs an `href` and a `TabList` parent to register a screen; see `Tabs.js`'s
 * `parseTriggersFromChildren`). Rendered, but with no UI of its own: the bar you actually see is a
 * sibling of this, built from href-less `TabTrigger`s that address the same routes by name.
 *
 * That split is what lets the bar be an `Animated.View` and carry a worklet-driven transform, which
 * a `TabList` cannot: it renders a plain `View`, and `asChild` routes through a Slot that flattens
 * and object-spreads the style, destroying an animated style outright. This is the structure Expo
 * documents for a custom tab bar — a hidden configuration `TabList` plus your own chrome — and it
 * keeps `<Tabs>` itself, and everything it sets up, exactly as it was.
 *
 * `display: 'none'` rather than not rendering it at all: the triggers must be in the tree for the
 * navigator to build its screens from.
 */
export default function AppTabs() {
  const { width } = useWindowSize();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const theme = useTheme();

  // Static web export (`web.output: "static"`) prerenders every route on the
  // server, where there's no viewport so `width` is 0 — i.e. the server always
  // emits the mobile layout. A desktop client, however, sees its real width on
  // the very first render and would emit the desktop layout, producing a
  // hydration mismatch that crashes the `Tabs` navigator and leaves a white
  // screen. Gate the responsive switch behind a post-mount flag so the first
  // client render matches the server (mobile), then flip to the real layout as
  // an ordinary re-render once hydration is done. No-op on native (no SSR), but
  // harmless there too - it just flips true on the first effect pass.
  const [hydrated, setHydrated] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the point IS the post-hydration render: React's own remedy for an SSR mismatch, and the cascade is the fix rather than a cost.
  useEffect(() => setHydrated(true), []);
  // Where the nav sits is a function of the window's width alone (see `navModeFor`): the bottom bar
  // at compact widths, the side rail otherwise. Pre-hydration is forced to the bar so the first
  // client render matches the prerender (above).
  const navMode = hydrated ? navModeFor(width, Platform.OS === 'web') : 'bar';
  const isMobile = navMode === 'bar';
  // Two nav SURFACES, not three: the bar below, the rail above. The rail has two forms — icon-only
  // and labelled — but they are one component in one place, which is what the removed in-between
  // layout (the top-right icon row, see the note at its removal below) was not.
  const sidebar = !isMobile;
  // The sidebar's width is a preference, so the ONE number that pads the slot is read rather than
  // assumed. `navInsetFor` takes it as an argument for the same reason it always did: so the
  // breakpoint above can't depend on a value the user can drag.
  const draggedWidth = useSidebarWidth();
  // A regular width still short of `SidebarBreakpoint` — a Fold or Duo inner display, a portrait
  // iPad — gets the icon rail: a labelled sidebar there would take a column from a grid that hasn't
  // reached its max width. Android's rail is Material's (see `MaterialNav`), which is its own width.
  const rail = navMode === 'rail';
  const materialRail = MATERIAL_NAV && rail;
  const railWidth = materialRail ? MATERIAL_RAIL_WIDTH : rail ? SidebarRailWidth : draggedWidth;
  // ONE number for the space the rail takes: it pads the slot AND it is what the content width has
  // subtracted, so the two cannot disagree about how much room the rail took. Recomputing the
  // provider's value from `navInsetFor(width)` instead would drift for exactly one render —
  // pre-hydration `isMobile` is forced true while `width` is already real, so the slot would carry
  // no padding while the maths had already taken 240 off.
  const contentInset = sidebar ? navInsetFor(width, railWidth) : 0;
  // The labelled sidebar is glass where the blur exists, floating over the leading edge of the
  // tab's screen, and a screen may run its backdrop out under it.
  const leadBleed = navMode === 'sidebar' && GLASS_BLUR ? contentInset : 0;
  // Beside the glass sidebar the bars are bare or the page's own colour, so the page can show
  // under the caption buttons everywhere.
  useClearWindowControls(leadBleed > 0);
  // The pane exists only where the rail does — below that the window is the series page's, which is
  // what the full-screen route already is. Published rather than derived at the call sites, because
  // the router guard that hands `/series` over runs outside React (see lib/series-pane).
  const paneAvailable = SERIES_AS_PANE && sidebar;
  useEffect(() => {
    setSeriesPaneAvailable(paneAvailable);
    setResultsPaneAvailable(paneAvailable);
    setBridgeSearchPaneAvailable(paneAvailable);
  }, [paneAvailable]);
  // The rail's edge follows the pointer on the UI thread; the content's inset can't (see
  // `sidebar-drag`), so it is committed at column boundaries instead. At rest the two are the same
  // number, and this is what keeps them that way — after a release, after a width restored from
  // storage.
  useEffect(() => {
    setSidebarDragWidth(railWidth);
  }, [railWidth]);

  // Fade the mobile bottom bar away while scrolling down (web only - see hook);
  // bringing it back on upward scroll, at the top, or when a tab is touched (`reveal`).
  const { hidden, reveal } = useAutoHideBottomBar(isMobile);
  // How far the slide travels: the bar's own measured height (+ slack), so progress 1 puts its top
  // edge exactly at the screen edge — no invisible overshoot for a scroll-up to walk back before the
  // bar visibly rises. Published to `tab-bar-slide` as a shared value, since everything that turns
  // progress back into pixels reads it from a worklet now (the transform below, the scroll
  // reaction's 1:1 span) as well as from JS (the long-press overlay's chrome band).
  const onBarLayout = useCallback((e: { nativeEvent: { layout: { height: number } } }) => {
    setTabBarHideOffset(Math.ceil(e.nativeEvent.layout.height) + HIDE_OFFSET_SLACK);
  }, []);

  // Native only: slide the whole bar off-screen as the screen scrolls down, back in as it scrolls up,
  // tracking the finger 1:1 (X/Twitter-style) rather than flipping between two states. Read straight
  // off the shared value on the UI thread — no store subscription, no state, and so no render on the
  // frames the bar moves. `tabBarProgress` stays 0 on web, where the opacity fade above hides it
  // instead, and while a desktop viewport shows the top nav there is no bar mounted to move.
  // Material's bar and rail list no scopes, so a press never resets one.
  const pressMaterialTab = useCallback((name: string, focused: boolean) => pressTab(name, focused, false), []);
  const slideStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: tabBarProgress.value * tabBarHideOffset.value }],
  }));

  // The buttons actually drawn. No `href`: these address the routes registered by TAB_REGISTRATION,
  // which is what a `TabTrigger` outside a `TabList` is for. Memoized because they're the expensive
  // part of this tree and nothing about them changes while the bar slides.
  const triggers = useMemo(
    () =>
      TABS.map((tab) => (
        <TabTrigger key={tab.name} name={tab.name} asChild>
          <TabButton
            mobile={isMobile}
            sidebar={sidebar}
            scope={Boolean(tab.Scope)}
            listsScopes={navMode === 'sidebar'}
            compact={rail}
            selectDefault={tab.selectDefault}
            Icon={tab.Icon}
            onInteract={reveal}
            routeName={tab.name}
            noRecede={tab.noRecede}>
            {tab.label}
          </TabButton>
        </TabTrigger>
      )),
    [isMobile, sidebar, reveal, rail, navMode],
  );

  // Exactly ONE row in the nav is selected at a time, and it belongs to the tab you are on. A scope
  // group whose destination isn't active shows its rows unhighlighted: the bridge it lists is still
  // the one Browse would show, but Browse isn't what you're looking at, so claiming it as the current
  // selection puts two (or three) filled rows on screen at once. Exact pathname match, no fallback —
  // on a pushed screen over the tabs nothing in the nav is current.
  const activeTab = TABS.find((t) => t.href === pathname)?.name;
  const openSearch = useOpenComicalSearch();
  // The shell's field only where it is drawn: over a pushed screen (a reader, Settings on native)
  // the tabs are covered, so the shortcut opens the screen.
  const railSearch = SEARCH_IN_RAIL && sidebar;
  // Where a tab's own bar ends its row (`TabTitleBar`): capped to the content column and clear of
  // the window's caption buttons. The field stands there, on the bar's centre line.
  const barHeight = useTopBarHeight();
  const captionInset = useWindowControlsInset();
  const centreInset = topLevelCenterInset(width - contentInset);
  const searchFieldStyle = {
    top: insets.top + (barHeight - GLASS_CONTROL_HEIGHT) / 2,
    right: Math.max(centreInset, captionInset) + TopLevelGutter,
  };
  useEffect(() => {
    if (!railSearch) clearSidebarSearches();
  }, [railSearch]);
  useKeyboardShortcut('search', () => {
    // Where the Search tab is shown (the bar, the rail), the shortcut is that tab.
    if ((isMobile || rail) && activeTab) return router.navigate(ROOT_TAB_PATHS.find as never);
    if (!railSearch || !activeTab) return openSearch();
    closeSettingsModal();
    focusSidebarSearch();
  });
  const sidebarChildren = useMemo(() => {
    const row = (name: string) => triggers[TABS.findIndex((tab) => tab.name === name)];
    if (rail) return triggers;
    // A FLAT array with keys, not Fragments, built here rather than inside `AppSidebar` because only
    // this file knows the tab table the groups hang off. Which groups are OPEN is independent of
    // which tab is active, so more than one shows at once — a group is always rendered and
    // `SidebarGroup` animates it to zero height when closed.
    return [
      ...TABS.flatMap((tab) => {
        if (!tab.Scope) return [];
        return [
          row(tab.name),
          <SidebarGroup key={`${tab.name}-scope`} name={tab.name} testID={`sidebar.group.${tab.name}`}>
            {/* Each scope keeps its own panes (lib/pane-tab), so picking ANOTHER bridge or collection
                swaps what is over the content region rather than closing it. Picking the one you are
                already on is its front door, as pressing the tab you are on is: its panes close. */}
            <tab.Scope active={activeTab === tab.name} onReselect={() => closeContentPanes(paneKeyOf(tab.name))} />
          </SidebarGroup>,
        ];
      }),
    ];
  }, [triggers, activeTab, rail]);

  const sidebarActions: SidebarAction[] = [
    // The web's search is the shell's field in the bar; a device opens the Search screen from here.
    ...(SEARCH_IN_RAIL
      ? []
      : [
          {
            testID: 'sidebar.search',
            label: 'Search',
            onPress: openSearch,
            Icon: Search,
          },
        ]),
    {
      testID: SETTINGS_AS_MODAL ? 'sidebar.settings' : 'tab.settings',
      label: 'Settings',
      active: activeTab === 'settings',
      onPress: SETTINGS_AS_MODAL ? openSettingsModal : () => router.navigate(ROOT_TAB_PATHS.settings as never),
      Icon: Settings,
      badge: <SettingsTabBadge />,
    },
  ];

  // The rail's own width, read straight off the shared value so a drag moves it without a render.
  const railStyle = useAnimatedStyle(() => ({ width: sidebarDragWidth.value }));

  // See the wrapper below — both rest at identity/transparent unless the series page is open.
  const seriesReaderBackdropStyle = useSeriesReaderBackdropStyle();
  const seriesReaderBackdropDim = useSeriesReaderBackdropDimStyle();

  return (
    // The tabs are what the series page usually opens OVER, and a transparent modal can't scale
    // or dim its backdrop the way a native presentation does — so the page drives it from here
    // instead (see lib/series-backdrop.ts). With no series page open the transform is identity and
    // the dim fully transparent, so this costs nothing at rest.
    <Animated.View style={[styles.tabs, seriesReaderBackdropStyle]}>
      {/* Everything under `Tabs` lays out beside the slot's margin, so this is the width those
          screens actually have. It wraps `Tabs` from OUTSIDE — a provider renders no view, but
          putting it between `Tabs` and `TabSlot` would still break the child-type discovery the
          slot and the registration TabList both depend on. The stack screens that cover the rail
          (search, results, series, settings/*) are not in this subtree and keep the window. */}
      <ContentWidthProvider
        width={width - contentInset}
        sidebar={sidebar}
        tabRoot
        listsScopes={navMode === 'sidebar'}
        leadBleed={leadBleed}>
        {/* The page's colour is the navigator's where a screen runs under the sidebar: on the
            sidebar's own column it would cover what the screen painted there. */}
        <Tabs style={[styles.tabs, leadBleed > 0 && { backgroundColor: theme.background }]}>
          {/* Expo's slot, with our own screen renderer so an arriving tab fades in rather than
              appearing in one frame — see `tab-slot-fade`. */}
          {/* Inset, not overlaid: the sidebar is a real column, so content centres in what's left.
              `TabSlot` stays a DIRECT child of `Tabs` — wrapping it in a row View alongside the rail
              would read better, but the navigator discovers its slot by child type the same way it
              discovers TabList (see TAB_REGISTRATION), and nesting it yields a blank screen.
              A MARGIN, not padding: the slot is a native `ScreenContainer`, and on Android (iOS too)
              that container places its screens over its whole frame itself, padding or not — the
              screen then sat at x=0 under the rail, with the rail's width left empty on the right.
              The margin moves the frame, which every layout honours. */}
          <TabSlot style={[styles.slot, { marginLeft: contentInset }]} renderFn={renderFadingTabScreen} />

          {sidebar && (
            <Animated.View style={[styles.sidebarWrap, railStyle]}>
              {leadBleed > 0 ? <SidebarPaneCover /> : null}
              {materialRail ? (
                // The rail's own surface carried up under the status bar, which the rail stands below.
                <View style={[styles.materialRail, { paddingTop: insets.top, backgroundColor: theme.background }]}>
                  <View style={styles.materialRail}>
                    <MaterialNav rail tabs={TABS} onPress={pressMaterialTab} />
                  </View>
                </View>
              ) : (
                <AppSidebar
                  top={insets.top}
                  rail={rail}
                  overPage={leadBleed > 0}
                  actions={rail ? undefined : sidebarActions}>
                  {sidebarChildren}
                </AppSidebar>
              )}
              {/* Nothing to drag on an icon rail: its width is the layout's. */}
              {rail ? null : <SidebarResizer width={railWidth} viewport={width} />}
            </Animated.View>
          )}

          {isMobile && (
            <Animated.View
              onLayout={onBarLayout}
              style={[
                styles.bottomBar,
                Platform.OS === 'web' && FADE_TRANSITION,
                {
                  // The same flat, fully opaque `theme.background` every top bar paints (see
                  // `BarSurface`) — the bar reads as the page continuing, not as a surface over it.
                  // Content that scrolls behind it is simply hidden; this used to be a frosted
                  // `BarBlur` it showed through.
                  backgroundColor: theme.background,
                  borderTopColor: theme.barHairline,
                  paddingBottom: Math.max(insets.bottom, Spacing.two),
                  // Material's bar is a tonal surface with no line over it, and it carries its own
                  // padding; the surface runs on under the system's navigation bar.
                  ...(MATERIAL_NAV && {
                    backgroundColor: theme.backgroundElement,
                    borderTopWidth: 0,
                    paddingTop: 0,
                    paddingBottom: insets.bottom,
                  }),
                  // Web: fade to a faint ghost (still touchable, so tapping where it sits brings it
                  // back) while scrolling down. Native: slide the whole bar down out of view instead
                  // (`slideStyle`), continuously tracking scroll position X/Twitter-style. Either way
                  // the bar is an absolute overlay (see styles.bottomBar), so screen content scrolls
                  // behind it rather than being clipped by a dead strip — and, now that the bar is
                  // opaque, is revealed by the bar getting out of the way.
                  opacity: hidden ? FADED_OPACITY : 1,
                  bottom: 0,
                },
                // Slide via transform (compositor) rather than animating `bottom` (layout), and via an
                // animated style rather than a re-render: the bar is repositioned on every scroll
                // frame. translateY > 0 pushes it down off-screen, by the bar's own measured height
                // (see onBarLayout) so it stops right at the edge.
                slideStyle,
              ]}>
              {MATERIAL_NAV ? (
                <View style={styles.materialBar}>
                  <MaterialNav tabs={TABS} onPress={pressMaterialTab} />
                </View>
              ) : (
                triggers
              )}
            </Animated.View>
          )}

          {/* Routes only, no UI — see the note above `AppTabs`. Inline, NOT extracted to a component:
              the discovery walk matches on `child.type === TabList` (and descends through Fragments
              and TabLists alone), so both a wrapping View and a wrapper component leave the navigator
              with zero screens — expo/expo#37796. The visible chrome above is an ordinary child,
              which that same walk simply skips. */}
          <TabList style={styles.registration}>
            {TABS.map((tab) => (
              <TabTrigger key={tab.name} name={tab.name} href={tab.href as never} />
            ))}
          </TabList>
        </Tabs>
      </ContentWidthProvider>
      {/* Web only, and rendered here so it is inside the tabs' own tree: the modal replaces what used
          to be a pushed route, so nothing about the router changes. */}
      {/* Outside `Tabs` alongside the settings modal, for the same reason: it replaces what used to
          be a pushed route, so nothing about the router changes — and inside the tabs' own tree, so
          an overlay opened from within it (a chapter menu, a selector) still paints over it.
          It covers the CONTENT REGION and nothing else: the rail stays lit and usable beside it, so
          the series is over the grid you opened it from rather than over the whole app. */}
      {paneAvailable ? (
        <AllTabPanes railSearch={railSearch} left={contentInset} width={width - contentInset} top={insets.top} />
      ) : null}
      {railSearch ? <ShellSearchField hint={SEARCH_HINT} shown={!!activeTab} style={searchFieldStyle} /> : null}
      <PaneKeySync activeTab={activeTab} />
      {SETTINGS_AS_MODAL ? <SettingsModal /> : null}
      <TabKeys activeTab={activeTab} />
      {/* The dim under an open series page — inert (opacity 0) whenever none is, never interactive. */}
      <Animated.View pointerEvents="none" style={[styles.backdropDim, seriesReaderBackdropDim]} />
    </Animated.View>
  );
}

/** What each digit key goes to: a tab, and for Recent, which of its views — the keys kept their
 *  names and bindings from when History and New chapters were tabs of their own. */
const TAB_KEY_TARGETS: Record<TabKeyAction, { tab: string; view?: RecentView }> = {
  'tab-browse': { tab: 'browse' },
  'tab-library': { tab: 'library' },
  'tab-history': { tab: 'recent', view: 'history' },
  'tab-activity': { tab: 'recent', view: 'new' },
  'tab-settings': { tab: 'settings' },
};

/** 1–5: the destinations in the rail's order. On the destination already showing, its key steps
 *  through its scope instead — Browse's bridges, Library's collections — so the digits reach every
 *  row the rail lists, which the arrows don't (lib/focus-nav skips the rail). Arriving from elsewhere
 *  lands on the scope's first row, the way a press of the rail's destination row does. Recent's
 *  views have a key each, so those go straight to the view. */
function TabKeys({ activeTab }: { activeTab: string | undefined }) {
  const { visibleBridges, bridgeId } = useSelectedBridge();
  const { collections } = useCollections();
  const collection = useSelectedCollectionId();
  const steps: Partial<Record<string, () => void>> = {
    browse: () => setSelectedBridge(nextOf(visibleBridges.map((b) => b.id), bridgeId)),
    library: () => setSelectedCollection(nextOf(libraryViews(collections).map((v) => v.id), collection)),
  };
  const at = useRef({ activeTab, steps });
  useEffect(() => {
    at.current = { activeTab, steps };
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTypingTarget(e.target)) return;
      const action = keyActionOf(e, TAB_KEY_ACTIONS);
      if (!action) return;
      e.preventDefault();
      if (e.repeat) return;
      const { tab: name, view } = TAB_KEY_TARGETS[action];
      const tab = TABS.find((t) => t.name === name)!;
      if (SETTINGS_AS_MODAL && name === 'settings') return openSettingsModal();
      const { activeTab, steps } = at.current;
      const step = activeTab === name && !view ? steps[name] : undefined;
      if (step) return step();
      closeSettingsModal();
      if (activeTab === name && (!view || view === recentView())) {
        closeContentPanes();
        return scrollToTopFor(name);
      }
      if (view) setRecentView(view);
      // Arriving where you left something open is coming back to it, as the rail's press is.
      else if (!hasContentPanes(paneKeyOf(name))) tab.selectDefault?.();
      router.navigate(tab.href as never);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return null;
}

/** The entry after `current`, wrapping; the first when `current` isn't in the list. */
function nextOf<T>(list: readonly T[], current: T | undefined): T {
  return list[(list.findIndex((x) => x === current) + 1) % list.length]!;
}

/** A `use`-prefixed wrapper around the pane store, and narrowed to the one fact this file needs:
 *  the params themselves change on every series opened, and the layout only cares whether there
 *  are any. */
function useSeriesPaneOpen(): boolean {
  return useSeriesPaneParams() !== null;
}

/**
 * Which key's panes show, and which tab's scope each destination row leads to (see lib/pane-tab).
 *
 * Its own component rather than part of `AppTabs`: the bridge and collection selections, and the
 * lists they resolve against, would otherwise re-render the whole rail on every change.
 *
 * Layout, not passive: the slot has already switched screens this render, and the panes of the key
 * you left must not paint a frame over the one you arrived on. Over a pushed screen there is no
 * `activeTab`, and the panes stay those of the key it covers.
 *
 * With the setting off, only the key you are on has panes: leaving a tab OR a scope closes what it
 * had open, and so does turning the setting off while other keys still hold some. Either way a pane
 * whose scope has gone — an uninstalled or NSFW-hidden bridge, a deleted collection — is closed,
 * since nothing in the rail can ever lead back to it.
 */
function PaneKeySync({ activeTab }: { activeTab: string | undefined }) {
  const { visibleBridges, bridgeId, bridgesLoaded } = useSelectedBridge();
  const { collections, isLoading: collectionsLoading } = useCollections();
  const collection = useSelectedCollectionId();
  const keepTabPanes = useKeepTabPanes();
  const view = useRecentView();
  const scopes: Record<string, string | undefined> = { browse: bridgeId, library: collection ?? 'all', recent: view };
  const activeKey = activeTab ? paneKey(activeTab, scopes[activeTab]) : undefined;
  useLayoutEffect(() => {
    setTabPaneKeys(Object.fromEntries(TABS.map((tab) => [tab.name, paneKey(tab.name, scopes[tab.name])])));
    if (!activeKey) return;
    for (const key of openContentPaneKeys()) {
      if (key === activeKey) continue;
      if (!keepTabPanes || scopeGone(key)) closeContentPanes(key);
    }
    setPaneTab(activeKey);
    function scopeGone(key: string): boolean {
      const scope = paneKeyScope(key);
      if (scope === null) return false;
      switch (paneKeyTab(key)) {
        case 'browse':
          return bridgesLoaded && !visibleBridges.some((b) => b.id === scope);
        case 'library':
          return !collectionsLoading && scope !== 'all' && !collections.some((c) => c.id === scope);
        default:
          return false;
      }
    }
  });
  return null;
}

/**
 * The page's colour back under the glass sidebar while a pane covers the tab's screen. What runs
 * under the sidebar is that screen's, and with a pane open it would tint the sidebar from a page
 * the pane has covered.
 */
function SidebarPaneCover() {
  const theme = useTheme();
  const covered = useOpenContentPaneKeys().includes(useActivePaneTab());
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, FADE_TRANSITION, { backgroundColor: theme.background, opacity: covered ? 1 : 0 }]}
    />
  );
}

/** Every key with a pane open, each under its own `PaneTabContext`, the active key's shown and the
 *  rest hidden the way the slot hides a tab's screen — so a key you come back to has its panes
 *  exactly as it has its screen. The active key is always among them, open or not, so a pane it opens
 *  has a mount to land in. Its own component so a pane opening or closing re-renders this list and
 *  not the rail. */
function AllTabPanes(frame: { railSearch: boolean; left: number; width: number; top: number }) {
  const paneTab = useActivePaneTab();
  const openKeys = useOpenContentPaneKeys();
  const keys = openKeys.includes(paneTab) ? openKeys : [...openKeys, paneTab];
  return keys.map((key) => (
    <PaneTabContext.Provider key={key} value={key}>
      <TabPanes hidden={key !== paneTab} {...frame} />
    </PaneTabContext.Provider>
  ));
}

/**
 * One key's panes, read under that key's `PaneTabContext`. In stacking order: the rail's results
 * and Browse's Search at the bottom, "See all" over them, the series over everything.
 */
function TabPanes({
  hidden,
  railSearch,
  ...frame
}: {
  hidden: boolean;
  railSearch: boolean;
  left: number;
  width: number;
  top: number;
}) {
  const searchOpen = useSidebarSearchOpen() && railSearch;
  const bridgeSearchOpen = useBridgeSearchPaneOpen();
  const resultsOpen = useResultsPaneOpen();
  const seriesOpen = useSeriesPaneOpen();
  if (!searchOpen && !bridgeSearchOpen && !resultsOpen && !seriesOpen) return null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, hidden && styles.hiddenPanes]}>
      {searchOpen ? <SearchPane {...frame} /> : null}
      {bridgeSearchOpen ? <BridgeSearchPane {...frame} /> : null}
      {resultsOpen ? <ResultsPane {...frame} /> : null}
      {seriesOpen ? <SeriesPane {...frame} /> : null}
    </View>
  );
}

/** What a press on a tab does before the navigator hears of it, whichever control took it. */
function pressTab(routeName: string, isFocused: boolean, listsScopes: boolean, selectDefault?: () => void) {
  // Already on this tab: navigation is a no-op, so re-tapping it scrolls its
  // screen back to the top instead (there's no OS tab bar to give us this for
  // free anymore - see useScrollToTopOnReselect).
  if (isFocused) scrollToTopFor(routeName);
  // Each tab keeps its own panes (lib/pane-tab), so pressing ANOTHER tab comes back to whatever it
  // had open, scope and all, and leaves the one you were on waiting. Pressing the tab you are on
  // is going to its front door: its panes close.
  const returning = !isFocused && hasContentPanes(paneKeyOf(routeName));
  // Only where the sidebar is showing the scope this resets — see `selectDefault` on the tab table.
  if (listsScopes && !returning) selectDefault?.();
  if (isFocused) closeContentPanes();
}

function TabButton({
  children,
  isFocused,
  mobile,
  sidebar,
  scope,
  listsScopes,
  compact,
  selectDefault,
  Icon,
  onInteract,
  routeName,
  noRecede,
  onPress,
  ...props
}: Omit<TabTriggerSlotProps, 'ref'> & {
  mobile?: boolean;
  sidebar?: boolean;
  scope?: boolean;
  listsScopes?: boolean;
  compact?: boolean;
  selectDefault?: () => void;
  Icon: LucideIcon;
  onInteract?: () => void;
  routeName: string;
  noRecede?: boolean;
}) {
  const theme = useTheme();

  // Only the ARRIVING tab writes, so the two buttons that re-render on a switch can't race. The
  // series page opens as a sibling of the whole tab navigator, which blurs it without changing
  // which tab is selected — so this still reads true for the screen the page is covering.
  useEffect(() => {
    if (isFocused) setBackdropRecede(!noRecede);
  }, [isFocused, noRecede]);

  const handlePress = (e: GestureResponderEvent) => {
    pressTab(routeName, !!isFocused, !!listsScopes, selectDefault);
    onPress?.(e);
  };

  if (mobile) {
    const color = isFocused ? theme.tabIconActive : theme.tabIconInactive;
    return (
      <Pressable
        {...props}
        testID={`tab.${routeName}`}
        onPress={handlePress}
        // Touching/hovering the (possibly faded) bar reveals it before the press
        // resolves, so a tap is never "lost" to an invisible target.
        onPressIn={onInteract}
        onHoverIn={onInteract}
        accessibilityLabel={typeof children === 'string' ? children : undefined}
        style={styles.bottomButton}>
        <View style={styles.iconWrap}>
          <Icon size={22} color={color} strokeWidth={2} />
          {routeName === 'recent' && <ActivityTabBadge />}
          {routeName === 'settings' && <SettingsTabBadge />}
        </View>
      </Pressable>
    );
  }

  const label = typeof children === 'string' ? children : routeName;
  if (sidebar && compact) {
    return (
      <SidebarRailItem
        {...props}
        testID={`tab.${routeName}`}
        Icon={Icon}
        label={label}
        active={isFocused}
        badge={
          routeName === 'recent' ? <ActivityTabBadge /> : routeName === 'settings' ? <SettingsTabBadge /> : undefined
        }
        onPress={handlePress}
      />
    );
  }

  // The sidebar: a destination with a scope is the heading over that scope's rows, which carry the
  // selection (there is always a current bridge, always a current collection); one without is a row.
  if (sidebar && scope) {
    return <SidebarHeading {...props} testID={`tab.${routeName}`} label={label} section={routeName} onPress={handlePress} />;
  }
  if (sidebar) {
    return (
      <SidebarRow
        {...props}
        testID={`tab.${routeName}`}
        label={label}
        active={isFocused}
        leading={<Icon size={16} color={theme.text} />}
        onPress={handlePress}
      />
    );
  }

  return null;
}

const styles = StyleSheet.create({
  tabs: {
    flex: 1,
  },
  // The series page backdrop's dim (see the wrapper) — full-bleed, never interactive.
  backdropDim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#000',
  },
  slot: {
    flex: 1,
  },
  // Another tab's panes: mounted, and hidden the way the slot hides that tab's screen.
  hiddenPanes: {
    display: 'none',
  },
  // The configuration TabList: present in the tree so the navigator can build its screens from the
  // triggers inside it, but never seen.
  registration: {
    display: 'none',
  },
  // --- Desktop top-right icon nav ---
  // Absolute so TabSlot can stay a direct child of Tabs (see the note at the slot); the slot's own
  // marginLeft is what actually reserves the space, so this never covers content.
  sidebarWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
  },
  iconButton: {
    padding: Spacing.one,
    borderRadius: Spacing.two,
  },
  pressed: {
    opacity: 0.6,
  },
  // --- Mobile icon bottom bar ---
  // Painted the page's own `background` with a `barHairline` top edge (both set inline), exactly
  // like every top bar — so the bar reads as the page continuing, and that one line is the whole
  // of what marks it off.
  // Absolute overlay pinned to the bottom: content scrolls behind it (screens
  // reserve BottomTabInset so their last items clear it), so when it fades on
  // scroll the content stays visible through the ghost instead of being hidden
  // behind a reserved strip.
  bottomBar: {
    position: 'absolute',
    // Pinned to the bottom inline (bottom: 0); on native it slides off-screen via a transform
    // translateY driven by useNativeTabBarProgress.
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: 'row',
    // Spelled out because the bar is our own View now rather than a `TabList`, whose own style
    // supplied the row + distribution. The buttons are `flex: 1` so this changes nothing today; it's
    // here so the bar keeps its shape if one ever isn't.
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  materialBar: {
    flex: 1,
    height: MATERIAL_BAR_HEIGHT,
  },
  materialRail: {
    flex: 1,
  },
  bottomButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.two,
  },
  // Positioning context for the badge pip overlaid on a tab icon.
  iconWrap: {
    position: 'relative',
  },
});
