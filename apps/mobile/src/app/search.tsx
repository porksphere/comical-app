import type { LegendListRef } from '@legendapp/list/react-native';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Stack, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import type { LegacyComposedGesture as ComposedGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SearchBarCommands } from 'react-native-screens';

import { FilterBar, SortControl } from '@/components/filters/filter-demo';
import { FiltersIcon } from '@/components/filters/filter-icons';
import { Selector } from '@/components/selector';
import { useHideTabBarOnScroll } from '@/hooks/use-hide-tab-bar-on-scroll';
import { useReselectScrollToTop } from '@/hooks/use-scroll-to-top-on-reselect';
import { resolveMetaIntent, resolveTagIntent, type MetaIntent, type TagIntent } from '@/components/filters/filter-intents';
import { filterValueToApi } from '@/components/filters/filter-types';
import { SHELL_SEARCH_RESERVE } from '@/components/glass-surface';
import { ContentFeed } from '@/components/content-feed';
import { GridSkeleton } from '@/components/grid-skeleton';
import { ChevronLeftIcon } from '@/components/icons/chevron-left';
import { ArrowLeftIcon, ClearIcon } from '@/components/icons/ui-icons';
import { BarSurface, MATERIAL_BARS } from '@/components/bar-surface';
import { BridgeThumb } from '@/components/bridge-thumb';
import { PullIndicator } from '@/components/pull-indicator';
import { SeriesGrid } from '@/components/series-grid';
import { RetryBlock } from '@/components/retry-block';
import { SearchField } from '@/components/search-field';
import { MATERIAL_MARK, MaterialMark, materialMarkStyles } from '@/components/material-mark';
import { MaterialTabHeader } from '@/components/material-tab-header';
import { NativeTabHeader } from '@/components/native-tab-header';
import { NavBarLeadingMenu, navBarLeadingMenuItem, useMenuLeads } from '@/components/nav-bar-leading-menu';
import { useSearchSourceMenu } from '@/components/search-source-menu';
import { SearchSources } from '@/components/search-sources';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BarContentGap, BottomTabInset, MaxTopLevelWidth, Spacing, TopLevelGutter, topLevelCenterInset } from '@/constants/theme';
import { useComicalExcludedIds } from '@/data/comical-home';
import type { ContentRow } from '@/data/content-rows';
import { useDedupedPages } from '@/data/grid-pages';
import { toLibraryCard } from '@/data/library-card';
import { fetchBrowseScope, libraryQuery, nextGridCursor, NO_CURSOR, queryKeys, type BrowseScope } from '@/data/queries';
import { closeFilterSheetSession, openFilterSheetSession, updateFilterSheetSession } from '@/data/filter-sheet';
import { clearSearchIntent, peekSearchIntent, subscribeSearchIntent, takeSearchIntent } from '@/data/search-intent';
import { COMICAL_BRIDGE_ID, isComicalBridge, useInheritedBridge } from '@/data/selected-bridge';
import { useDataSource, useMockActive } from '@/data/source';
import type { Bridge } from '@/data/types';
import { friendlyError } from '@/lib/friendly-error';
import { useBridgeFilters } from '@/hooks/use-bridge-filters';
import { useBridgeMap } from '@/hooks/use-bridges';
import { useContentWidth } from '@/hooks/use-content-width';
import { useCrossBridgeRails } from '@/hooks/use-cross-bridge-rails';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useDeferredMount } from '@/hooks/use-deferred-mount';
import { useGridLayout } from '@/hooks/use-grid-layout';
import { NATIVE_HEADER, useTopChromeHeight } from '@/hooks/use-native-header';
import { useOpenLink } from '@/hooks/use-open-link';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useRevealDim } from '@/hooks/use-reveal-dim';
import { useSlidingBar } from '@/hooks/use-sliding-bar';
import { useIsDesktop, useTopBarHeight } from '@/hooks/use-responsive';
import { useRipple } from '@/hooks/use-ripple';
import { useTheme } from '@/hooks/use-theme';
import { useVisibleByBridge } from '@/hooks/use-visible-by-bridge';
import { hapticImpactLight } from '@/lib/haptics';
import { useUnderMaterialBar } from '@/lib/material-stack';
import { testId } from '@/lib/test-id';
import { useRouter } from '@/lib/nav';
import { isPaneTabLive, PaneTabContext } from '@/lib/pane-tab';
import { isSeriesPaneOpen } from '@/lib/series-pane';
import { useWindowControlsClearance } from '@/lib/window-controls';

// Stable, never-fetched key for the results infinite query while it's disabled (no active search).
const DISABLED_RESULTS_KEY = ['browseGrid', 'disabled', 'search'] as const;
// Stable empty array so `useCrossBridgeRails` runs zero queries in single-bridge mode.
const NO_BRIDGES: Bridge[] = [];
/** Library rows above the sources: two on a wide screen, one on a phone, where two were the whole
 *  first screen and a search of the sources opened on results you already had. */
const libraryRows = (desktop: boolean) => (desktop ? 2 : 1);
/** The library answers almost as you type: one local lookup. */
const LIBRARY_DELAY_MS = 150;
/** The sources wait for typing to pause, far longer than the library: each pause is a request to
 *  every source you have. Submitting doesn't wait. */
const SOURCES_DELAY_MS = 1000;
/** Nor is one letter worth asking every source about until it's submitted. */
const SOURCES_MIN_CHARS = 2;
/** ChevronLeftIcon's width: what the field leaves clear for the edge chevron. */
const BackSlotWidth = 26;
/** Beside the desktop's shell field, where the sources wait for Enter. */
const SUBMIT_HINT = 'Press Enter to search every bridge';

/**
 * The dedicated Search screen, pushed over the tabs. Its top bar holds the search
 * field; a secondary bar directly below holds the filters and closes over them as
 * the results scroll down (reopening on scroll up). It inherits the Browse-selected
 * bridge (`useInheritedBridge`) — filters are per-bridge — and owns the free-text
 * query + filter/sort state (`useBridgeFilters`). A Series→Search tag/meta intent
 * (see search-intent.ts) is consumed on mount and applied against the intent's bridge.
 *
 * On iOS the top bar is the system's (`nativeBar`): the field is the bar's own search field,
 * centred between the back chevron and the filters button + sort menu, and the filters open from
 * that button as a system form sheet (`/search-filters`, fed through data/filter-sheet.ts) instead
 * of hanging under the bar as the shutter. The field there is UNCONTROLLED — told the committed
 * query when it changes under it,
 * asked to focus on the same terms the custom field focuses itself on — where the custom field is
 * driven by `query` directly.
 */
/** EXPERIMENTAL series page embedding (see SearchLayer in app/series page/index.tsx): the
 *  same screen mounted as an in-screen LAYER instead of a pushed route — `onBack` replaces the
 *  router pop (the layer slides itself out). Remove with the experiment (the route path passes
 *  nothing). */
export type SearchEmbedded = {
  onBack: () => void;
  /** The layer's back-swipe pan composed with a `Gesture.Native()` (`Gesture.Simultaneous`), to
   *  mount on the results scroller: on iOS the scroll view's own recognizer force-fails a foreign
   *  pan before its activation distance, so the pan must ride the scroller's own detector — see
   *  the series page's makeBackSwipePan. */
  scrollGesture?: ComposedGesture;
  /** Whether this embedded copy is the TOP layer. Layers are sibling views on ONE route, so
   *  react-navigation reports every one of them focused — the host has to say which is live.
   *  See the intent subscription below, which is what this exists for. */
  isTop?: boolean;
  /** False while this layer's back-swipe owns the touch — the results list stops scrolling under
   *  a page that is being dragged away. See RecyclerList's `scrollEnabled`. */
  scrollEnabled?: boolean;
};

/** The shell's search on desktop (see lib/sidebar-search). The field is the shell's, so this shows only
 *  the results: always across every bridge, and deaf to search intents, which belong to the screen. */
export type SearchDocked = { query: string; typed: string; onClose: () => void };

/**
 * `tab`: the Search tab (`app-tabs.ios`, and `app-tabs` off iOS), the screen as the root of a tab
 * rather than a page pushed over one. It starts on every bridge and has nothing to go back to, so
 * the field's cancel clears it, and the bar chooses what to search — a menu in iOS's, the source's
 * picture beside the field elsewhere: every bridge, or one source with its filters.
 */
export default function SearchScreen({
  embedded,
  docked,
  tab = false,
}: { embedded?: SearchEmbedded; docked?: SearchDocked; tab?: boolean } = {}) {
  const ds = useDataSource();
  const mock = useMockActive();
  const theme = useTheme();
  const barRipple = useRipple({ borderless: true, radius: 20 });
  const router = useRouter();
  const openLink = useOpenLink();
  const insets = useSafeAreaInsets();
  const barHeight = useTopBarHeight();
  const topChrome = useTopChromeHeight();
  const clearance = useWindowControlsClearance(MaxTopLevelWidth);
  const listRef = useRef<LegendListRef>(null);
  const navigation = useNavigation();
  // The system bar, for the pushed route only: the docked pane and the embedded layer sit inside
  // another screen's bar.
  const nativeBar = NATIVE_HEADER && !docked && !embedded;
  const materialBar = useUnderMaterialBar();
  const searchBarRef = useRef<SearchBarCommands>(null);
  // Paint the top/filter bars first, then mount the heavy grid `runAfterInteractions` so the push
  // transition plays immediately instead of stuttering behind the list's first render (native only).
  const ready = useDeferredMount();

  // Take the one-shot Series→Search intent exactly once (lazy initializer), before the first render
  // reads it. `query` seeds directly from a `query` intent; `tag`/`meta` are stashed and applied
  // once this bridge's filter defs settle (below), mirroring the old Browse focus-effect flow.
  const [initialIntent] = useState(() => (docked || tab ? null : peekSearchIntent()));
  // Consume it AFTER mount: a consuming read in the initializer loses the intent under
  // StrictMode's double invocation (see peekSearchIntent).
  useEffect(() => {
    clearSearchIntent(initialIntent);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialIntent is mount-stable
  }, []);

  const {
    currentBridge,
    bridgeId,
    directBridge,
    setBridge,
    bridgesError,
    bridgesLoaded,
    bridges,
    visibleBridges,
    bridgeThumbnails,
    refetchBridges,
  } = useInheritedBridge(docked || tab ? COMICAL_BRIDGE_ID : undefined);

  // Cross-bridge mode: when the synthetic "Comical" bridge is selected, search fans out over every
  // real bridge and shows one rail of results per bridge (no filters/sort — Comical has no capabilities,
  // so useBridgeFilters below yields empty defs and the filter bar auto-hides).
  const isComical = isComicalBridge(bridgeId);
  const comicalExcluded = useComicalExcludedIds();
  const realBridges = useMemo(
    () => visibleBridges.filter((b) => b.id !== COMICAL_BRIDGE_ID && !comicalExcluded[b.id]),
    [visibleBridges, comicalExcluded],
  );

  // Point Search at the intent's bridge (may differ from the one inherited from Browse) on mount.
  // `setBridge` moves THIS screen's selection only — see useInheritedBridge for what writing the
  // shared one did to the Browse tab (and to a series page's collapse) underneath.
  useEffect(() => {
    if (initialIntent) setBridge(initialIntent.bridgeId);
    // Once, on mount — `setBridge`/`initialIntent` are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [ownQuery, setQuery] = useState(initialIntent?.kind === 'query' ? initialIntent.query : '');
  // What was submitted, or set under the field (an intent, the clear button): what the field is told.
  const query = docked ? docked.query : ownQuery;

  // What is in the field right now, ahead of `query`, which only moves on submit. Reset whenever the
  // committed query moves on its own, which the field itself does in the same render.
  const [ownTyped, setTyped] = useState(query);
  const [prevQuery, setPrevQuery] = useState(query);
  if (prevQuery !== query) {
    setPrevQuery(query);
    setTyped(query);
  }
  const typed = docked ? docked.typed : ownTyped;
  // What the sources are asked: the field once typing pauses (`SOURCES_DELAY_MS`), or at once when it
  // is submitted. Never written back into the field, which would eat a space typed mid-word. Beside
  // the desktop's shell field the sources wait for Enter, since typing there narrows the tab under it.
  const typedTerm = typed.trim();
  const pausedTerm = useDebouncedValue(docked ? '' : typedTerm, SOURCES_DELAY_MS);
  const searched =
    docked || typedTerm === query.trim()
      ? query
      : typedTerm.length < SOURCES_MIN_CHARS || pausedTerm.length < SOURCES_MIN_CHARS
        ? ''
        : pausedTerm;

  // The cross-bridge search rows (one rail per bridge). Runs zero queries in single-bridge mode.
  const comicalSearch = useCrossBridgeRails(isComical ? realBridges : NO_BRIDGES, { mode: 'search', query: searched });
  const desktop = useIsDesktop();
  // Desktop: the field starts where the filters do once the capped row's gutter can hold the edge
  // chevron, and is pushed only as far as it can't.
  const contentWidth = useContentWidth();
  const fieldIndent = Math.max(0, BackSlotWidth + Spacing.two - topLevelCenterInset(contentWidth));
  const libraryTerm = useDebouncedValue(typedTerm, LIBRARY_DELAY_MS);
  const libraryMatches = useQuery({
    ...libraryQuery(ds, mock, libraryTerm, 'lastRead', null),
    enabled: isComical && !!libraryTerm,
    placeholderData: keepPreviousData,
  });
  const visibleLibrary = useVisibleByBridge(libraryTerm ? (libraryMatches.data ?? undefined) : undefined);
  const { knownById: bridgeById } = useBridgeMap();

  const {
    filterDefs,
    sortOptions,
    filtersSettled,
    resolvedValues,
    setFilterValue,
    setFilterValues,
    setLabelHints,
    sortValue,
    setSortValue,
    committedFilters,
    committedSort,
    committedSortExplicit,
  } = useBridgeFilters(bridgeId, currentBridge);

  // Pending tag/meta intent, resolved once this bridge's filter defs have loaded (`filtersSettled`) —
  // seeded from the mount intent, then cleared. Reuses the pure resolvers + their tests.
  //
  // Each pending intent CARRIES ITS TARGET BRIDGE, and the resolve effects below wait for the
  // resolved `bridgeId` to actually BE that bridge. Without the guard, the mount-pass effects run
  // with the pre-`setBridge` selection still resolved — and when that's a bridge whose filters are
  // already "settled", the intent is consumed against the WRONG bridge's defs and lost. The
  // deterministic case: first tag tap after a relaunch, when the in-memory selection is still null
  // and resolves to the capability-less Comical aggregate, whose empty filter defs settle
  // instantly — the search mounted blank.
  const [pendingTag, setPendingTag] = useState<(TagIntent & { bridgeId: string }) | null>(
    initialIntent?.kind === 'tag'
      ? {
          bridgeId: initialIntent.bridgeId,
          filterKey: initialIntent.filterKey,
          tagId: initialIntent.tagId,
          label: initialIntent.label,
        }
      : null,
  );
  const [pendingMeta, setPendingMeta] = useState<(MetaIntent & { bridgeId: string }) | null>(
    initialIntent?.kind === 'meta'
      ? { bridgeId: initialIntent.bridgeId, metaKey: initialIntent.metaKey, value: initialIntent.value }
      : null,
  );

  // An intent can also arrive while Search is ALREADY mounted: cards in the results grid below carry
  // the long-press preview, and tapping one of its tag rows sets an intent without changing the route
  // (see series-card-context-menu), so the mount-only read above would never see it.
  //
  // Only consume it while FOCUSED. This screen can also sit BACKGROUNDED in the stack (Search → tap a
  // card → Series), and a tag tapped up on that Series pushes a NEW Search for it — if this
  // backgrounded instance answered the subscription it would swallow the intent, leaving the pushed
  // screen to mount on an empty `takeSearchIntent()`. Unfocused, we ignore it and let the push consume
  // it on mount.
  //
  // Focus alone is not enough INSIDE the series page, and that is a real bug this fixes rather than
  // a hypothetical: the page's layers (search, drilled series, another search…) are sibling views on
  // ONE route, so react-navigation calls every one of them focused. Browse → series → search →
  // series → tag chip therefore had the BURIED search — still mounted two layers down — answer the
  // subscription and quietly re-search itself, while the search layer the chip opened mounted on an
  // empty intent and showed nothing. `isTop` is the host telling us which layer is actually live.
  //
  // The desktop's bridge-search pane is the same trap one level out. It is neither embedded nor
  // unfocused, but a series opened from its results opens in the series PANE over it, and a tag or
  // author tapped there opens a search layer inside that pane. Answering would re-search the buried
  // pane and leave the layer blank, so this screen is covered whenever the series pane is open.
  //
  // Seed the same three paths as mount — but clear the existing query and FILTERS first, so the tap
  // lands on a clean slate exactly as it would on a freshly-pushed Search. Without that, the new tag
  // would MERGE into whatever refinement is already on screen (the filters hook only self-resets on a
  // bridge CHANGE, and this intent is usually for the same bridge), silently ANDing the tag with the
  // previous search's filters — not what "search this tag" means.
  //
  // The sort is deliberately NOT cleared with them, and that is the difference between the two: a
  // filter narrows WHICH series come back, so carrying one over answers a question the user didn't
  // ask, while a sort only orders whatever did — and it is now a remembered per-bridge preference
  // (see useSearchSort), so clearing it here would quietly discard a setting rather than reset a
  // refinement.
  const focusedRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      return () => {
        focusedRef.current = false;
      };
    }, []),
  );
  // Mirrored into a ref rather than read from the closure: the subscription is set up once (its
  // deps are all stable setters), so a captured `embedded` would freeze at whatever was true when
  // this screen mounted — which is exactly "I am on top", the wrong answer forever after.
  const topRef = useRef(true);
  useEffect(() => {
    topRef.current = embedded ? !!embedded.isTop : true;
  });
  const isEmbedded = !!embedded;
  const isDocked = !!docked;
  // Null outside a pane. Inside one, its tab's — and another tab's pane is hidden, not gone.
  const paneTab = useContext(PaneTabContext);
  const [focusRequest, setFocusRequest] = useState(0);

  // The native field's half of the custom field's contract (see SearchField): the committed query
  // is put into it whenever that changes under it — an intent, a meta filter resolving to a query,
  // a clear — and it focuses after the push settles, then on every open request. The transition
  // event rather than a defer, for the reason SearchField gives: the native push runs natively,
  // and a keyboard raised mid-push jitters it. The timeout covers a host that never emits it.
  useEffect(() => {
    if (nativeBar) searchBarRef.current?.setText(query);
  }, [nativeBar, query]);
  // The search tab's field is activated by the system as the tab is chosen.
  const autoFocus = !tab && (!initialIntent || initialIntent.kind === 'open');
  useEffect(() => {
    if (!nativeBar || !autoFocus) return;
    let done = false;
    const focus = () => {
      if (done) return;
      done = true;
      searchBarRef.current?.focus();
    };
    const unsubscribe = (navigation.addListener as (type: string, cb: () => void) => () => void)('transitionEnd', focus);
    const fallback = setTimeout(focus, 800);
    return () => {
      done = true;
      unsubscribe();
      clearTimeout(fallback);
    };
  }, [nativeBar, autoFocus, navigation]);
  useEffect(() => {
    if (nativeBar && focusRequest > 0) searchBarRef.current?.focus();
  }, [nativeBar, focusRequest]);
  useEffect(
    () =>
      subscribeSearchIntent(() => {
        if (isDocked || tab || !focusedRef.current || !topRef.current || !isPaneTabLive(paneTab)) return;
        if (!isEmbedded && isSeriesPaneOpen(paneTab ?? undefined)) return;
        // The desktop's Search entry opens the app's Search screen. A layer in the series pane is
        // still mounted while the pane closes, and would otherwise take it from the screen it pushes.
        if (isEmbedded && peekSearchIntent()?.kind === 'open') return;
        const intent = takeSearchIntent();
        if (!intent) return;
        if (intent.kind === 'open') setFocusRequest((n) => n + 1);
        setBridge(intent.bridgeId);
        setFilterValues({});
        setQuery(intent.kind === 'query' ? intent.query : '');
        setTyped(intent.kind === 'query' ? intent.query : '');
        setPendingTag(
          intent.kind === 'tag'
            ? { bridgeId: intent.bridgeId, filterKey: intent.filterKey, tagId: intent.tagId, label: intent.label }
            : null,
        );
        setPendingMeta(
          intent.kind === 'meta' ? { bridgeId: intent.bridgeId, metaKey: intent.metaKey, value: intent.value } : null,
        );
      }),
    [setBridge, setFilterValues, isEmbedded, isDocked, tab, paneTab],
  );

  useEffect(() => {
    // The bridge match is what makes the mount-time race safe — see the pending state above.
    if (!pendingTag || bridgeId !== pendingTag.bridgeId || !filtersSettled) return;
    const res = resolveTagIntent(filterDefs, pendingTag);
    if (res) {
      // Seed the id→label hint so the trigger/editor show the tag's name (a live-search filter has no
      // static options to look it up in), and select it.
      setLabelHints((prev) => ({ ...prev, [res.defId]: { ...(prev[res.defId] ?? {}), ...res.labelHint } }));
      setFilterValues((prev) => ({ ...prev, [res.defId]: res.value }));
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- draining a one-shot navigation intent: it can only be applied once the bridge's filters have settled, so the wait is the whole mechanism, and clearing it is what stops a re-apply.
    setPendingTag(null);
  }, [pendingTag, filterDefs, filtersSettled, bridgeId, setLabelHints, setFilterValues]);

  useEffect(() => {
    if (!pendingMeta || bridgeId !== pendingMeta.bridgeId || !filtersSettled) return;
    // Prefer the bridge's own field for that meta key, else fall back to a free-text search.
    const res = resolveMetaIntent(filterDefs, pendingMeta);
    if (res.kind === 'filter') setFilterValues((prev) => ({ ...prev, [res.defId]: res.value }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- draining a one-shot navigation intent: it can only be applied once the bridge's filters have settled, so the wait is the whole mechanism.
    else setQuery(res.query);
    setPendingMeta(null);
  }, [pendingMeta, filterDefs, filtersSettled, bridgeId, setFilterValues]);

  // Filter ordering: default is the bridge's own order; once a filter has an edit (a non-default
  // value that actually contributes to the query), move it to the FRONT. A stable partition — edited
  // filters keep their relative bridge order, then the untouched ones in bridge order — so the list
  // never shuffles unpredictably, and the filters you've set are the ones most likely to stay
  // visible before the "+N" overflow.
  const { orderedDefs, activeFilterCount } = useMemo(() => {
    const edited: typeof filterDefs = [];
    const rest: typeof filterDefs = [];
    for (const d of filterDefs) {
      (filterValueToApi(d, resolvedValues[d.id]) !== null ? edited : rest).push(d);
    }
    return { orderedDefs: edited.length ? [...edited, ...rest] : filterDefs, activeFilterCount: edited.length };
  }, [filterDefs, resolvedValues]);

  const hasFilters = filterDefs.length > 0;
  // The shutter is the web's home for the filters; under the system bar and on Android they live in
  // a sheet instead (iOS's form sheet, Android's bottom sheet), so the shutter's height drops out of
  // every offset below.
  const filterSheet = nativeBar || Platform.OS === 'android';
  const hasFilterBar = hasFilters && !filterSheet;
  // The filter bar is exactly the top bar's height, so the two read as one stacked unit. No floor is
  // needed here any more: `TopBarHeight` is itself derived as CONTROL_HEIGHT + BarVerticalPad * 2
  // (see constants/theme.ts), so the bar can never be too short to hold its own 44pt chips without
  // squashing them. Its horizontal insets match the top bar too, so the "+N" overflow chip lines up
  // with the sort button above.
  const filtersBarH = hasFilterBar ? barHeight : 0;
  // Full height the (overlaid) top bar occupies — status bar + the bar itself, or the system bar
  // with its field. Everything below it positions from here: the filter bar's clip window, the
  // grid's top padding, the pull spinner.
  const topBarTotal = nativeBar || materialBar ? topChrome : insets.top + barHeight;
  // The search tab's large title collapses into its bar on scroll, which follows the finger only
  // over a list the system insets by the bars itself (`systemInsets`); padded for the bar by hand,
  // as every other screen's list is, the title snapped between its sizes and the list jumped with
  // the bar's height. So there the padding is only what sits inside the bars.
  const systemInsets = tab && nativeBar;
  const listTop = (systemInsets ? 0 : topBarTotal) + filtersBarH + BarContentGap;
  // A tab off iOS stands over the app's own bottom bar.
  const listBottom = (systemInsets ? 0 : insets.bottom) + (tab && !nativeBar ? BottomTabInset : 0) + Spacing.five;

  // The filters sheet reads this screen's filters through data/filter-sheet.ts (it cannot reach
  // them any other way — see there). Republished on every change while this screen owns the
  // slot, so the sheet's rows follow edits made here (an intent applying a tag, a reset); the
  // sheet shows the bridge's own order, not `orderedDefs`, so its rows never reshuffle under a tap.
  const [sheetOwner] = useState(() => ({}));
  const filterSession = useMemo(
    () => ({
      defs: filterDefs,
      values: resolvedValues,
      onChange: setFilterValue,
      onReset: () => setFilterValues({}),
    }),
    [filterDefs, resolvedValues, setFilterValue, setFilterValues],
  );
  useEffect(() => {
    if (filterSheet) updateFilterSheetSession(sheetOwner, filterSession);
  }, [filterSheet, sheetOwner, filterSession]);
  useEffect(() => () => closeFilterSheetSession(sheetOwner), [sheetOwner]);
  const openFilters = () => {
    hapticImpactLight();
    openFilterSheetSession(sheetOwner, filterSession);
    router.push(nativeBar ? '/search-filters' : '/filter-sheet');
  };

  // A search runs once there's a query, or a committed filter/sort. Until then the page is a blank
  // landing (the desktop entry opens straight here). Both the query key and the fetch derive from
  // this one value (see BrowseScope).
  const scope = useMemo<BrowseScope | null>(() => {
    if (!bridgeId) return null;
    // A RESTORED per-bridge sort orders a search but never starts one — see committedSortExplicit.
    const active = !!searched || (committedFilters?.length ?? 0) > 0 || committedSortExplicit;
    if (!active) return null;
    return { kind: 'search', query: searched, opts: { filters: committedFilters, sort: committedSort } };
  }, [bridgeId, searched, committedFilters, committedSort, committedSortExplicit]);

  const resultsQuery = useInfiniteQuery({
    queryKey: scope ? queryKeys.browseGrid(mock, bridgeId ?? '', scope) : DISABLED_RESULTS_KEY,
    queryFn: ({ pageParam, signal }) => fetchBrowseScope(ds, bridgeId ?? '', scope!, pageParam, signal),
    // Comical has no single-bridge results — its rows come from the cross-bridge fan-out instead.
    enabled: !!scope && !isComical,
    initialPageParam: NO_CURSOR,
    getNextPageParam: nextGridCursor,
    placeholderData: keepPreviousData,
  });

  // Re-search dim: while a NEW scope (query / filter / sort change) loads, keepPreviousData holds the
  // previous results on screen — ease them to a dim and back rather than letting them sit there
  // looking live, or flashing to a skeleton. `isPlaceholderData` is true exactly for that case and
  // NOT for a plain refetch, so a pull-to-refresh doesn't dim (it has the spinner below instead).
  // Same hook the Browse grid uses. See useRevealDim for why a refinement dims where a bridge/page
  // switch crossfades.
  // Applied to the list wrapper (below), not per cell, so every result cell is a plain View.
  const { style: listDimStyle } = useRevealDim(resultsQuery.isPlaceholderData);

  // De-duplicate by series id while flattening the infinite pages — a live-reordering search feed can
  // return the same series on two adjacent pages, colliding on the list `keyExtractor`. Same helper
  // the Browse grid uses.
  const gridItems = useDedupedPages(resultsQuery.data);
  const gridError =
    scope && resultsQuery.isError && (!resultsQuery.data || resultsQuery.isPlaceholderData)
      ? friendlyError(resultsQuery.error, "Couldn't load results. Try again.")
      : null;

  // Column count for the loading skeleton below; the grid itself derives its own layout.
  const { numColumns } = useGridLayout();

  // Grid rows rather than a rail: a rail belongs to one bridge, and a library spans all of them.
  const comicalRows = useMemo<ContentRow[]>(() => {
    const cards = visibleLibrary.slice(0, numColumns * libraryRows(desktop)).map((e) => toLibraryCard(e, bridgeById.get(e.bridgeId)));
    if (cards.length === 0) return comicalSearch.rows;
    const rows: ContentRow[] = [{ type: 'sectionHead', key: 'head:library', title: 'In your library' }];
    for (let i = 0; i < cards.length; i += numColumns) {
      rows.push({ type: 'gridRow', key: `library:${i}`, items: cards.slice(i, i + numColumns) });
    }
    return [...rows, ...comicalSearch.rows];
  }, [visibleLibrary, numColumns, desktop, bridgeById, comicalSearch.rows]);

  // Identifies the current search. SeriesGrid folds it into the list key and the cards' recycle
  // cohort, so a new search resets recycled card state rather than flashing the previous result's cover.
  const scopeKey = scope ? `${bridgeId}|${searched}|${committedSort?.key ?? ''}|${JSON.stringify(committedFilters ?? {})}` : 'blank';

  // ── Sliding filter bar ─────────────────────────────────────────────────────
  // The filter bar sits just below the (fixed) search bar and closes as the results scroll down,
  // back open as they scroll up — the offset is the bar's own slide, which `filterBar` turns into a
  // wipe over chips that hold still. Same shared helper the Browse bar uses (so the motion can't
  // drift); a new search (`scopeKey` change) snaps it back open and the list to the top.
  const {
    scrollY,
    maxScrollY,
    offset: filtersOffsetY,
    barStyle: filtersStyle,
    contentStyle: filtersFadeStyle,
    sharedValues,
    scrollRef,
    onScroll: onListScroll,
  } = useSlidingBar(filtersBarH, {
    resetKey: scopeKey,
    listRef,
    // The two opt-ins, and this is the only bar that takes them. It is one you MANIPULATE — the
    // chips are the point, and pulling it half open only to have it shut again reads as the drag
    // being ignored — and it moves alone, so it is free to answer a release differently from the
    // top/tab bar pair that hide together. See `settleTarget` and `settleScrollDelta`.
    settle: 'nearest',
    lockstepScroll: true,
  });
  // The top bar YIELDS ITS RULE while any of the filter bar is showing. Both bars are the same flat
  // colour and the filter bar sits flush beneath, carrying the edge for the pair — the same trade
  // StickySectionHeader makes with the Browse bar, and BarSurface's `borderBottomColor` is
  // overridable from an animated style for exactly this.
  //
  // It used to stay on, on the grounds that the seam was real: two bars, one sliding up BEHIND the
  // other, and a divider is what says so. The shutter ended that. Nothing slides behind anything
  // now — the filter bar closes in place — so the only edge there is is the one it closes to, and a
  // second line above it was drawing a join that no longer happens.
  //
  // The handoff at the end is invisible rather than merely quick: the filter bar's own hairline is
  // its bottom border, so as it finishes closing that line arrives at exactly `topBarTotal` and
  // disappears behind the top bar on the same pixel the top bar's own line appears. No cross-fade
  // needed, and none would help — a partly-faded rule above a fully-drawn one is two lines, not one.
  //
  // `t` is 1 when there is no filter bar at all, which is the same "nothing is covering the seam"
  // state as fully closed. A 0 there would have left the rule permanently transparent on a bridge
  // with no filters.
  // The dep array carries `filtersBarH` as well as the colour, and has to: it is 0 on the first
  // renders (the bridge's filter defs have not arrived yet) and only then becomes the bar's height,
  // and an explicit dep array REPLACES the ones Reanimated's plugin would otherwise infer from the
  // worklet's own closure. Without it the worklet keeps the captured 0, `t` is pinned at 1 by the
  // guard above, and the rule never yields at all — which is exactly what it did.
  const topBarRuleStyle = useAnimatedStyle(() => {
    const t = filtersBarH > 0 ? Math.min(1, Math.max(0, -filtersOffsetY.value / filtersBarH)) : 1;
    return { borderBottomColor: t >= 1 ? theme.barHairline : 'transparent' };
  }, [theme.barHairline, filtersBarH]);

  // Pull-to-refresh: the whole thing (gesture per platform, spinner, min-visible window, content
  // shift) lives in the shared hook — same one the Browse grid uses. Refetches the CURRENT search;
  // guarded on `scope` because the blank landing has nothing to refresh, and refetching a disabled
  // query would resolve instantly and just flash the spinner.
  // Off iOS the tab is the app's own bar's: re-tapping it goes to the top and to the field, as the
  // Play Store's does, and the bar slides away with the list as every tab's does (`TabBarFollow`).
  useReselectScrollToTop(tab && !nativeBar ? 'find' : undefined, () => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    setFocusRequest((n) => n + 1);
  });
  const pull = usePullToRefresh(scrollY, () =>
    isComical ? comicalSearch.refetch() : scope ? resultsQuery.refetch() : Promise.resolve(),
  );
  // Not over the search tab's system-inset list: its top rests at minus the bars' height, which the
  // pull reads as a pull held for good, the spinner never leaving and the list pinned under it.
  const refreshable = !systemInsets;

  const loadMore = () => {
    if (!scope || !resultsQuery.hasNextPage || resultsQuery.isFetchingNextPage) return;
    void resultsQuery.fetchNextPage();
  };

  const goBack = () => {
    hapticImpactLight();
    if (docked) docked.onClose();
    else if (embedded) embedded.onBack();
    else router.back();
  };

  const submit = (q: string) => {
    if (!openLink(q)) setQuery(q.trim());
  };
  const currentSortKey = sortValue?.key ?? sortOptions[0]?.key;

  // The system bar's items. The filters button and the sort menu share the bar's trailing slot,
  // like the Library's bottom-toolbar menus; the chevron is the stack's own. The field is centred
  // in the bar on iOS 26 (older systems fall back to the inline placement) and left in place by a
  // scroll, with the system's search dimming off, since the results under the field are the thing
  // being typed at. The route has no title: the field IS the bar's middle, on the chevron's row,
  // and a "Search" over it only said what the field already shows.
  // The search tab is Apple's standard search tab, the App Store's and TV's: a landing page (the
  // sources) under the large title, with the field stacked under it at the top and the keyboard
  // only on a tap (the trigger's `disableAutomaticSearchActivation`, which also keeps the tab in
  // the bar with the others on iOS 27). Its large title is the tabs' `inline` one, on the bar's own
  // row beside the items, as the App Store's is; the standard one, on a row of its own under the
  // items, stood under the bar where no other tab's does, and stays as a trial (Settings →
  // Developer). The scope menu leads the items.
  const sources = visibleBridges.filter((b) => b.id !== COMICAL_BRIDGE_ID);
  const sourceLabels = Object.fromEntries([[COMICAL_BRIDGE_ID, 'Everything'], ...sources.map((b) => [b.id, b.name])]);
  const sourceMenu = useSearchSourceMenu({
    enabled: tab && nativeBar,
    sources,
    thumbnails: bridgeThumbnails,
    bridgeId,
    onSelect: setBridge,
  });
  const clear = () => {
    setTyped('');
    setQuery('');
  };
  // Whether the field is in use: from its first focus to its ✕, the system's own active search,
  // which outlasts the keyboard. While it is, the bar goes where its items stand in a side column,
  // which stays when the bar goes, and stays, titled, where it runs along the top: gone, it took
  // the source, filters and sort with it, and no scroll brings it back during a search. Where the
  // bar runs is read once, as the search begins, and held to its end, so a turn of the phone
  // mid-search doesn't hide or bring back the bar under the field being typed into.
  const menuLeads = useMenuLeads();
  const [searching, setSearching] = useState(false);
  const [searchAlongTop, setSearchAlongTop] = useState<boolean | null>(null);
  const barAlongTop = searchAlongTop ?? menuLeads;
  const barHides = tab && !barAlongTop;
  const nativeItems = nativeBar ? (
    <>
      {tab ? (
        <NativeTabHeader title="Search" barTitle={barAlongTop && searching} />
      ) : (
        <Stack.Screen options={{ title: '' }} />
      )}
      <Stack.SearchBar
        ref={searchBarRef}
        placeholder={!isComical && currentBridge ? `Search ${currentBridge.name}` : EVERYTHING_PLACEHOLDER}
        placement={tab ? 'stacked' : 'integratedCentered'}
        hideWhenScrolling={false}
        // The system's default on the tab. Held through a search elsewhere, since a pushed search's
        // bar holds its back button.
        hideNavigationBar={barHides}
        obscureBackground={false}
        autoCapitalize="none"
        onChangeText={(e) => setTyped(e.nativeEvent.text)}
        onSearchButtonPress={(e) => submit(e.nativeEvent.text)}
        onFocus={() => {
          if (searching) return;
          setSearching(true);
          setSearchAlongTop(menuLeads);
        }}
        onCancelButtonPress={() => {
          setSearching(false);
          setSearchAlongTop(null);
          if (tab) clear();
          else goBack();
        }}
      />
      {(tab || hasFilters || sortOptions.length > 0) && (
        <Stack.Toolbar placement="right">
          {tab && navBarLeadingMenuItem(sourceMenu)}
          {hasFilters && (
            <Stack.Toolbar.Button
              icon={activeFilterCount > 0 ? 'line.3.horizontal.decrease.circle.fill' : 'line.3.horizontal.decrease.circle'}
              accessibilityLabel={activeFilterCount > 0 ? `Filters, ${activeFilterCount} set` : 'Filters'}
              onPress={openFilters}
            />
          )}
          {sortOptions.length > 0 && (
            <Stack.Toolbar.Menu icon="arrow.up.arrow.down" accessibilityLabel="Sort results">
              <Stack.Toolbar.Menu inline title="Sort by">
                {sortOptions.map((o) => (
                  <Stack.Toolbar.MenuAction
                    key={o.key}
                    isOn={o.key === currentSortKey}
                    onPress={() => setSortValue({ key: o.key, ascending: true })}>
                    {o.label}
                  </Stack.Toolbar.MenuAction>
                ))}
              </Stack.Toolbar.Menu>
            </Stack.Toolbar.Menu>
          )}
        </Stack.Toolbar>
      )}
      {tab && <NavBarLeadingMenu {...sourceMenu} />}
    </>
  ) : null;

  // Empty-state body shown when the grid has no items: a retry on error, a first-load skeleton, or
  // "no results". The blank landing (no query/filter yet) shows nothing. Folded into the list header
  // to match the Browse/Library grids.
  // The tab's landing before anything is typed, whichever source it is on: the cards, the one being
  // searched outlined, so picking a source never leaves the page blank.
  const landing = tab && !typedTerm ? <SearchSources bridges={sources} selectedId={bridgeId ?? COMICAL_BRIDGE_ID} onSelect={setBridge} /> : null;
  const showEmpty = gridItems.length === 0 && (bridgesLoaded || bridges.length > 0);
  const emptyBody = !showEmpty ? null : gridError ? (
    <RetryBlock message={gridError} error={resultsQuery.error} onRetry={() => resultsQuery.refetch()} />
  ) : !scope ? (
    // The grid pads its rows by the gutter the cards also keep: given back, so they stand where they
    // do over Everything's feed.
    landing && <View style={styles.gridBleed}>{landing}</View>
  ) : resultsQuery.isLoading ? (
    <GridSkeleton numColumns={numColumns} />
  ) : (
    <View style={styles.hint}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.hintText}>
        No results
      </ThemedText>
    </View>
  );

  // The chips' counter-translate. Exactly cancels the shutter's own transform, so the filters hold
  // still in WINDOW coordinates while the bar closes over them — see `filterBar`. Their FADE is the
  // hook's own `contentStyle`, the same one Browse's bar fades its selectors with: a chip cut in
  // half by the closing edge is a hard edge through a word, and fading it out over the same travel
  // turns that into the chips receding as the bar takes their room back.
  const filtersHoldStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -filtersOffsetY.value }] }));

  const filterBar = hasFilterBar ? (
    // THE SHUTTER. The bar is the thing that moves; the filters inside it do not.
    //
    // It used to be the other way round — a fixed window with the bar sliding up inside it — and the
    // chips travelled with it, so hiding the filters carried them off the top of the screen. Now the
    // BAR's own box slides up behind the top bar and its `overflow: hidden` takes the chips with it
    // from the BOTTOM edge: the filters stay exactly where they are and the bar closes over them,
    // wiped away under its own bottom hairline. Same `filtersStyle`, same distance, same settle —
    // only what the motion is applied to changed.
    //
    // Three things fall out of moving the box rather than its contents, and all three are why it is
    // built this way rather than by animating the window's HEIGHT:
    //  · The hairline rides the closing edge for free. It is BarSurface's own bottom border, so it
    //    is always exactly where the bar currently ends. An animated-height window would have left
    //    its border clipped off and the chips cut at nothing.
    //  · Fully closed, the box has slid a full `filtersBarH` up, which puts that hairline at the top
    //    bar's own bottom edge — BEHIND it (zIndex 20 vs 10), so it can't double up with it.
    //  · It stays a transform. Height is a layout property: animating it would run Yoga over the
    //    chip row every frame, and this animation plays while a grid is being scrolled.
    //
    // The overshoot above `topBarTotal` never shows — the top bar is opaque and sits over it. The
    // chips are hit-tested against this box too, so the wiped-away half stops taking taps.
    <BarSurface
      safeAreaTop={false}
      style={[styles.filtersClip, { top: topBarTotal, height: filtersBarH }, filtersStyle]}>
      <Animated.View style={[styles.filtersRow, { height: filtersBarH }, filtersHoldStyle, filtersFadeStyle]}>
        <View style={styles.filtersInner}>
          <FilterBar defs={orderedDefs} values={resolvedValues} onValueChange={setFilterValue} />
        </View>
      </Animated.View>
    </BarSurface>
  ) : null;

  const comicalHint =
    landing ? (
      landing
    ) : docked && typedTerm && typedTerm !== query ? (
      <View style={styles.submitHint}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.hintText}>
          {SUBMIT_HINT}
        </ThemedText>
      </View>
    ) : searched.trim() && comicalRows.length === 0 && !comicalSearch.anyLoading ? (
      <View style={styles.hint}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.hintText}>
          No results
        </ThemedText>
      </View>
    ) : null;

  const sourceSelector = (
    <Selector
      testID="search.source"
      title="Search"
      value={bridgeId ?? COMICAL_BRIDGE_ID}
      options={[COMICAL_BRIDGE_ID, ...sources.map((b) => b.id)]}
      onChange={setBridge}
      thumbnails={bridgeThumbnails}
      all={COMICAL_BRIDGE_ID}
      labels={sourceLabels}
      thumbOnly
    />
  );
  const searchField = (
    <SearchField
      // Remounted per open request: the field holds unsubmitted text of its own, which a
      // committed query that was already empty has no way to clear.
      key={tab ? undefined : focusRequest}
      testID="search.field"
      value={query}
      placeholder={!isComical && currentBridge ? `Search ${currentBridge.name}` : EVERYTHING_PLACEHOLDER}
      onSubmit={submit}
      onClear={() => setQuery('')}
      onChangeText={setTyped}
      autoFocus={autoFocus}
      focusRequest={focusRequest}
    />
  );
  const filtersButton =
    filterSheet && hasFilters ? (
      <Pressable
        testID="search.filters"
        onPress={openFilters}
        hitSlop={8}
        android_ripple={barRipple}
        accessibilityRole="button"
        accessibilityLabel={activeFilterCount > 0 ? `Filters, ${activeFilterCount} set` : 'Filters'}
        style={styles.filtersButton}>
        <FiltersIcon color={activeFilterCount > 0 ? theme.accent : theme.text} size={22} />
        {activeFilterCount > 0 && (
          <ThemedText type="small" style={[styles.filtersCount, { color: theme.accent }]}>
            {activeFilterCount}
          </ThemedText>
        )}
      </Pressable>
    ) : null;
  const sortControl =
    sortOptions.length > 0 ? <SortControl sortOptions={sortOptions} sort={sortValue} onSortChange={setSortValue} /> : null;

  return (
    // Touch-driven pull-to-refresh for web + Android is caught here on the outer view, so it works
    // regardless of what's under the finger (iOS sources its pull from the native bounce instead).
    <ThemedView style={styles.container} {...pull.touchHandlers}>
      {nativeItems}
      {tab && !nativeBar && <TabBarFollow scrollY={scrollY} maxScrollY={maxScrollY} />}
      {/* The Play Store's search tab: the field is the bar, the source's picture at its end where
          an account's picture stands. */}
      {materialBar && (
        <MaterialTabHeader
          field={<View style={styles.searchWrap}>{searchField}</View>}
          pinned
          trailing={
            <>
              {filtersButton}
              {sortControl}
              <MaterialMark
                testID="search.source"
                accessibilityLabel={`Search, ${sourceLabels[bridgeId ?? COMICAL_BRIDGE_ID] ?? ''}`}
                sections={[
                  {
                    rows: [COMICAL_BRIDGE_ID, ...sources.map((b) => b.id)].map((id) => ({
                      testID: testId('search.source', 'option', id),
                      label: sourceLabels[id] ?? id,
                      selected: id === (bridgeId ?? COMICAL_BRIDGE_ID),
                      onPress: () => setBridge(id),
                    })),
                  },
                ]}>
                <BridgeThumb
                  uri={bridgeThumbnails[bridgeId ?? COMICAL_BRIDGE_ID]}
                  label={sourceLabels[bridgeId ?? COMICAL_BRIDGE_ID] ?? ''}
                  all={isComical}
                  size={MATERIAL_MARK}
                  style={materialMarkStyles.picture}
                />
              </MaterialMark>
            </>
          }
        />
      )}
      {/* Overlaid top bar: back button + search field (autofocused after the push settles) + sort.
          Opaque, like every other bar (BarSurface): the results scroll behind it. */}
      {!nativeBar && !materialBar && (
      <BarSurface style={[styles.topBar, topBarRuleStyle]}>
        <View
          style={[
            styles.topBarRow,
            { height: barHeight },
            clearance > 0 && { paddingRight: Spacing.three + clearance },
            // The field these results answer stands over this row's end (`ShellSearchField`).
            docked && { paddingRight: Spacing.three + clearance + SHELL_SEARCH_RESERVE },
          ]}>
          {docked ? (
            <>
              <ThemedText testID="search.pane-title" numberOfLines={1} style={styles.paneTitle}>
                {docked.query ? `Results for “${docked.query}”` : 'Search'}
              </ThemedText>
              <Pressable
                testID="search.pane-close"
                onPress={goBack}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Close search"
                style={styles.backButton}>
                <ClearIcon color={theme.text} size={20} />
              </Pressable>
            </>
          ) : (
            <>
          {tab ? (
            <View style={styles.sourceSlot}>{sourceSelector}</View>
          ) : (
            !desktop && <View style={styles.backSlot} />
          )}
          <View style={[styles.searchWrap, desktop && { marginLeft: fieldIndent }]}>{searchField}</View>
          {filtersButton}
          {sortControl}
            </>
          )}
        </View>
        {/* Outside the capped row, at the window edge like TopBar's: inside it, a window wider than
            MaxTopLevelWidth carried the chevron in to the column, away from every other screen's. */}
        {!docked && !tab && (
          <Pressable
            testID="search.back"
            onPress={goBack}
            hitSlop={12}
            android_ripple={barRipple}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={[styles.edgeBack, { height: barHeight }]}>
            {MATERIAL_BARS ? <ArrowLeftIcon color={theme.text} size={24} /> : <ChevronLeftIcon color={theme.text} />}
          </Pressable>
        )}
      </BarSurface>
      )}

      {bridgesError && bridges.length === 0 ? (
        <View style={[styles.container, styles.centerFill]}>
          <RetryBlock message={bridgesError} onRetry={refetchBridges} />
        </View>
      ) : (
        <View style={styles.listHost}>
          {ready &&
            (isComical ? (
              // Cross-bridge: one rail of results per bridge (each rail carries its own bridge so its
              // cards open the right bridge). No filters, no single-bridge pagination — page 1 per rail;
              // a rail's "See all" (ContentFeed → /results) is where you infinite-scroll one bridge.
              <ContentFeed
                rows={comicalRows}
                scopeKey={searched || 'blank'}
                listRef={listRef}
                header={comicalHint}
                paddingTop={listTop}
                paddingBottom={listBottom}
                sharedValues={sharedValues}
                scrollRef={scrollRef}
                onScroll={onListScroll}
                onScrollEndDrag={refreshable ? pull.onScrollEndDrag : undefined}
                wrapperStyle={refreshable ? pull.listStyle : undefined}
                scrollGesture={embedded?.scrollGesture}
                scrollEnabled={embedded?.scrollEnabled}
                keyboardInsets
                systemInsets={systemInsets}
              />
            ) : (
              <SeriesGrid
                items={gridItems}
                scopeKey={scopeKey}
                listRef={listRef}
                header={emptyBody}
                // The top bar OVERLAYS the list (results scroll behind it), so reserve it as well
                // as the filter bar beneath it, plus a little breathing room.
                paddingTop={listTop}
                paddingBottom={listBottom}
                bridge={currentBridge?.name ?? undefined}
                bridgeId={bridgeId}
                direct={directBridge}
                sharedValues={sharedValues}
                scrollRef={scrollRef}
                onScroll={onListScroll}
                onEndReached={loadMore}
                onScrollEndDrag={refreshable ? pull.onScrollEndDrag : undefined}
                // The pull-to-refresh content shift and the re-search dim both ride the list wrapper.
                wrapperStyle={[refreshable ? pull.listStyle : null, listDimStyle]}
                scrollGesture={embedded?.scrollGesture}
                scrollEnabled={embedded?.scrollEnabled}
                keyboardInsets
                systemInsets={systemInsets}
              />
            ))}
          {ready && filterBar}
          {/* Settles just below the bars, in the gap the pull opens. */}
          {refreshable && <PullIndicator {...pull.indicator} top={topBarTotal + filtersBarH} />}
        </View>
      )}
    </ThemedView>
  );
}

/** What a search of every source finds, as the App Store's field names its kinds ("Games, Apps and
 *  More") rather than saying "Search" over a field that is plainly one. */
const EVERYTHING_PLACEHOLDER = 'Manga, Manhwa, Comics and More';

/** The app's bottom bar following the search tab's list, as it follows every tab's: its own
 *  component, mounted only on that tab, since a pushed search stands over the tabs and their bar. */
function TabBarFollow({ scrollY, maxScrollY }: { scrollY: SharedValue<number>; maxScrollY: SharedValue<number> }) {
  useHideTabBarOnScroll({ scrollY, maxScrollY });
  return null;
}

const styles = StyleSheet.create({
  gridBleed: {
    marginHorizontal: -TopLevelGutter,
  },
  container: {
    flex: 1,
  },
  centerFill: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  // OVERLAYS the list, so the results scroll behind it (the same shape as the Browse bar). The grid
  // reserves `topBarTotal` at the top of its content to compensate.
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
  topBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    width: '100%',
    maxWidth: MaxTopLevelWidth,
    alignSelf: 'center',
  },
  backButton: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  // Holds the field clear of the edge chevron off-desktop.
  backSlot: {
    width: BackSlotWidth,
  },
  filtersButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.two,
    height: 44,
  },
  filtersCount: {
    fontWeight: '700',
  },
  sourceSlot: {
    marginLeft: TopLevelGutter - Spacing.two,
  },
  edgeBack: {
    position: 'absolute',
    left: Spacing.three,
    bottom: 0,
    justifyContent: 'center',
  },
  searchWrap: {
    flex: 1,
  },
  // TabTitleBar's title, since the docked bar sits where every tab's does.
  paneTitle: {
    flex: 1,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    paddingHorizontal: Spacing.two,
  },
  listHost: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  // The bar itself, and the mask. It sits in the gap below the top bar and slides up from there;
  // `overflow: hidden` is what makes that slide a wipe rather than a move, cutting the (held still)
  // chips off at whatever height the bar currently has. See `filterBar`.
  filtersClip: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 10,
    overflow: 'hidden',
  },
  // Absolute rather than in flow, so the row keeps its full height no matter how far the bar above
  // has closed — it is being clipped, not squeezed.
  filtersRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    justifyContent: 'center',
  },
  filtersInner: {
    // Same cap + horizontal padding as the top bar row, so the filter row spans exactly the same
    // width — the "+N" overflow chip ends where the sort button above it ends.
    width: '100%',
    maxWidth: MaxTopLevelWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
  },
  gridCell: {
    flex: 1,
    paddingTop: Spacing.one,
    paddingBottom: Spacing.three - Spacing.one,
  },
  hint: {
    alignItems: 'center',
    paddingTop: Spacing.six,
  },
  hintText: {
    textAlign: 'center',
  },
  submitHint: {
    alignItems: 'center',
    paddingBottom: Spacing.three,
  },
});
